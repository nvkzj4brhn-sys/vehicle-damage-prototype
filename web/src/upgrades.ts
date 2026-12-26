// What the player can change on a car, and what that does to its numbers. Only for realistic handling.
// Everything is counted from the car's own standard, so that a value left out changes nothing at all.
import type { Vehicle } from './vehicles.ts';

/** Sliders: from, to, step and standard. Percent of the car's own value unless said otherwise. `anew`: the car has to be put together again for it. */
export const SLIDERS = {
  final: { name: 'Gearing', from: 75, to: 130, step: 5, own: 100, unit: '%', about: 'Low is a higher top speed, high is quicker away.' },
  brakeF: { name: 'Brake force at the front', from: 50, to: 85, step: 1, own: NaN, unit: '%', about: 'Less at the front helps to turn while braking, but the tail may step out.' },
  height: { name: 'Ride height', from: -40, to: 50, step: 5, own: 0, unit: ' mm', anew: true, about: 'Low corners flatter, high clears rough ground.' },
  spring: { name: 'Spring stiffness', from: 60, to: 200, step: 5, own: 100, unit: '%', anew: true, about: 'Stiff leans less, soft keeps the wheels on bumpy ground.' },
  damping: { name: 'Shock absorbers', from: 50, to: 150, step: 5, own: 100, unit: '%', about: 'How soon the body comes to rest after a bump.' },
  barF: { name: 'Anti-roll bar, front', from: 0, to: 250, step: 10, own: 100, unit: '%', about: 'More here makes the car run wide.' },
  barR: { name: 'Anti-roll bar, rear', from: 0, to: 250, step: 10, own: 100, unit: '%', about: 'More here makes the tail come round.' },
  weight: { name: 'Weight', from: -12, to: 20, step: 1, own: 0, unit: '%', anew: true, about: 'Light is quicker everywhere, but comes off worse against a heavier car.' },
  tireSize: { name: 'Tire height', from: 88, to: 116, step: 2, own: 100, unit: '%', anew: true, about: 'Tall tires lift the car over rough ground and make every gear longer; low ones are quicker away.' },
  tireWide: { name: 'Tire width', from: 75, to: 150, step: 5, own: 100, unit: '%', anew: true, about: 'Wide grips a little better on dry roads, and hangs on the air. In the wet it floats up sooner.' },
} as const;
export type Slider = keyof typeof SLIDERS;

/** Parts to choose from; the first one of each is what the car comes with. */
export const PARTS = {
  engine: { name: 'Engine', of: [
    ['stock', 'Standard', 'As built'], ['chip', 'Stage 1', '20% more: new software and air filter'], ['cams', 'Stage 2', '45% more: camshafts, intake and exhaust'], ['turbo', 'Big turbo', 'Up to 85% more, but it wakes up late'],
  ] },
  gearbox: { name: 'Gear changes', of: [['stock', 'Standard', 'As built'], ['quick', 'Sport', 'Twice as quick'], ['race', 'Racing', 'Four times as quick']] },
  diff: { name: 'Differential', of: [['stock', 'Standard', 'As built'], ['open', 'Open', 'Turns easily, spins one wheel'], ['sport', 'Limited slip', 'Both wheels pull out of a bend'], ['locked', 'Locked', 'Both wheels turn as one: for drifting and mud']] },
  tires: { name: 'Tires', of: [
    ['stock', 'Standard', 'As built'], ['sport', 'Sport', '8% more grip on asphalt'], ['slick', 'Slicks', '14% more on dry asphalt, bad in the wet and off the road'], ['rough', 'All-terrain', 'Best on gravel, mud and grass, less on asphalt'], ['drift', 'Drift', 'Less grip at the rear, so it slides early'],
  ] },
} as const;
/** What the engine's parts are called on an electric car. Its gears never change. */
export const MOTORS: typeof PARTS.engine.of = [
  ['stock', 'Standard', 'As built'], ['chip', 'Stage 1', '20% more: new software'], ['cams', 'Stage 2', '45% more: stronger inverters and cables'], ['turbo', 'Racing motors', 'Up to 85% more, most of it at speed'],
] as unknown as typeof PARTS.engine.of;
export const electric = (v: Vehicle) => !!v.electric;
export type Part = keyof typeof PARTS;
export type Upgrades = { [K in Slider]?: number } & { [K in Part]?: string };
/** Wings and lips: how much they press the car down at the front and the rear, and hold it back, N per (m/s)². */
export interface Air { front: number; rear: number; drag: number }

const ENGINES: Record<string, number[]> = { chip: Array(8).fill(1.2), cams: [1, 1.1, 1.3, 1.45, 1.45, 1.47, 1.5, 1.5], turbo: [0.9, 0.95, 1.15, 1.6, 1.85, 1.85, 1.8, 1.7] };
const DRIVES: typeof ENGINES = { chip: Array(8).fill(1.2), cams: [1.25, 1.25, 1.3, 1.45, 1.45, 1.45, 1.45, 1.45], turbo: [1.35, 1.35, 1.45, 1.8, 1.85, 1.85, 1.85, 1.85] };
const engineOf = (v: Vehicle, u: Upgrades) => (electric(v) ? DRIVES : ENGINES)[u.engine ?? ''];
/** Front, rear, off the road (0 to 1; none: as it was), and how badly they do in the wet. */
const TIRES: Record<string, { front: number; rear: number; loose?: number; bald?: number }> = {
  sport: { front: 1.08, rear: 1.08, loose: 0 }, slick: { front: 1.14, rear: 1.14, loose: 0, bald: 1 }, rough: { front: 0.92, rear: 0.92, loose: 1 }, drift: { front: 1, rear: 0.88 },
};
const HP = 7120.9; // N m times rpm in one metric horsepower

/** The settings that make sense, and only those that differ from the standard. */
export function cleaned(v: Vehicle, u: unknown): Upgrades {
  const out: Record<string, number | string> = {}, from = (u ?? {}) as Record<string, unknown>;
  for (const [k, s] of Object.entries(SLIDERS)) { const x = from[k]; if (typeof x === 'number' && x >= s.from && x <= s.to && x !== ownOf(v, k as Slider)) out[k] = x; }
  for (const [k, p] of Object.entries(PARTS)) { const x = from[k]; if (typeof x === 'string' && !(k === 'gearbox' && electric(v)) && p.of.findIndex(o => o[0] === x) > 0) out[k] = x; }
  return out as Upgrades;
}
/** Where a slider stands on a car nobody has touched. */
export const ownOf = (v: Vehicle, k: Slider) => (k === 'brakeF' ? Math.round(v.brakes.brakeF * 100) : SLIDERS[k].own);
/** Set up like this it can tip over in a fast bend: high up, and soft or on tires that hold too well. */
export const tippy = (v: Vehicle, u: Upgrades) => v.body.cog > 0.4 && (u.height ?? 0) / 10 + ((u.tireSize ?? 100) - 100) / 3 + (100 - (u.spring ?? 100)) / 20 + (200 - (u.barF ?? 100) - (u.barR ?? 100)) / 100 + (u.tires === 'slick' ? 2 : u.tires === 'sport' ? 1 : 0) >= 5;
/** Whether going from one to the other needs a car put together anew. */
export const anew = (a: Upgrades, b: Upgrades) => (Object.keys(SLIDERS) as Slider[]).some(k => 'anew' in SLIDERS[k] && a[k] !== b[k]);

/** Changes the numbers made from the vehicle's file; see `tuneOf`. */
export function upgrade(v: Vehicle, t: Record<string, number>, u: Upgrades, air?: Air) {
  const times = (by: number | undefined, ...keys: string[]) => { if (by !== undefined) for (const k of keys) t[k] *= by; }, share = (n?: number) => (n === undefined ? n : n / 100);
  const engine = engineOf(v, u);
  if (engine) { engine.forEach((by, i) => { t[`torque${i}`] *= by; }); t.clutch *= Math.max(...engine); }
  times(u.gearbox === 'quick' ? 0.5 : u.gearbox === 'race' ? 0.25 : undefined, 'shiftTime');
  if (u.diff && u.diff !== 'stock') {
    const heavy = v.body.mass / 1400, [pre, ramp] = u.diff === 'open' ? [0, 0] : u.diff === 'sport' ? [80, 0.35] : [1500, 1];
    if (t.driveF > 0) { t.preF = pre * heavy * (t.driveF < 1 ? 0.5 : 1); t.rampF = ramp * (t.driveF < 1 ? 0.5 : 1); }
    if (t.driveF < 1) { t.preR = pre * heavy; t.rampR = ramp; }
    if (t.driveF > 0 && t.driveF < 1) { t.preC = pre * heavy; t.rampC = ramp; }
  }
  const tires = TIRES[u.tires ?? ''];
  if (tires) { t.gripF *= tires.front; t.gripR *= tires.rear; t.loose = tires.loose ?? t.loose; t.bald = tires.bald ?? 0; }
  if (u.tireWide !== undefined) { // half as wide again: 6% more grip, and a bit more to push through the air
    const wide = u.tireWide / 100, hold = wide ** 0.15; t.gripF *= hold; t.gripR *= hold; t.drag *= 1 + 0.12 * (wide - 1); t.bald = Math.max(0, Math.min(1, (t.bald ?? 0) + 0.35 * (wide - 1)));
  }
  times(share(u.final), 'final'); times(share(u.barF), 'barF'); times(share(u.barR), 'barR');
  times(share(u.damping), 'compressF', 'compressR', 'reboundF', 'reboundR');
  if (u.spring !== undefined) times(share(u.spring), 'springF', 'springR', 'progressF', 'progressR');
  if (u.brakeF !== undefined) t.brakeF = u.brakeF / 100;
  if (air) { t.liftF -= air.front; t.liftR -= air.rear; t.drag += air.drag; }
  return t;
}
/** The vehicle with another weight, height and springs: what its structure is made from. The car itself is left as it is. */
export function rebuilt(v: Vehicle, u: Upgrades): Vehicle {
  if (u.weight === undefined && u.height === undefined && u.spring === undefined) return v;
  const lift = (u.height ?? 0) / 1000, k = (u.spring ?? 100) / 100, s = v.suspension;
  return { ...v, body: { ...v.body, mass: v.body.mass * (1 + (u.weight ?? 0) / 100), lift: v.body.lift + lift, cog: v.body.cog + lift }, suspension: { ...s, springF: s.springF * k, springR: s.springR * k } };
}
/** Most power, metric hp. */
export function power(v: Vehicle, u: Upgrades) {
  const curve = v.engine.torque.map((n, i) => n * (engineOf(v, u)?.[i] ?? 1)); let most = 0;
  for (let r = 0; r <= 1; r += 0.01) { const at = Math.min(r * 7, 6.999), i = Math.floor(at); most = Math.max(most, (curve[i] + (at - i) * (curve[i + 1] - curve[i])) * r * v.engine.redline / HP); }
  return Math.round(most / 5) * 5;
}
