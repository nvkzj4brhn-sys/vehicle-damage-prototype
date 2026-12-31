// What the player can change on a car, and what that does to its numbers. Only for realistic handling.
// Everything is counted from the car's own standard, so that a value left out changes nothing at all.
import { isHeavy } from './garage/heavy.ts';
import { BARS } from './crashbar.ts';
import type { Vehicle } from './vehicles.ts';
import { cleanDesign, isDesign, OWN, type EngineDesign } from './engine/design.ts';
import { engineFor, fits } from './engine/fit.ts';
import { FORMS } from './garage/forms.ts';

/** Sliders: from, to, step and standard. Percent of the car's own value unless said otherwise. `anew`: the car has to be put together again for it. */
export const SLIDERS = {
  final: { name: 'Final drive', from: 50, to: 200, step: 5, own: 100, unit: '%', about: 'Makes all gears shorter or longer at once. Low is a higher top speed, high is quicker away.' },
  idle: { name: 'Idle speed', from: 0, to: 1500, step: 50, own: 0, unit: ' rpm', about: 'How fast the engine turns while you stand still. High gets away harder and sounds angrier; wild camshafts raise it by themselves.' },
  tail: { name: 'Rear-wheel steering', from: 0, to: 25, step: 1, own: 0, unit: '°', anew: true, about: 'How far the rear wheels can turn as well. 0: not at all. How they do it is chosen while driving.' },
  brakeF: { name: 'Brake force at the front', from: 50, to: 85, step: 1, own: NaN, unit: '%', about: 'Less at the front helps to turn while braking, but the tail may step out.' },
  height: { name: 'Ride height', from: -40, to: 50, step: 5, own: 0, unit: ' mm', anew: true, about: 'Low corners flatter, high clears rough ground.' },
  spring: { name: 'Spring stiffness', from: 60, to: 200, step: 5, own: 100, unit: '%', anew: true, about: 'Stiff leans less, soft keeps the wheels on bumpy ground.' },
  damping: { name: 'Shock absorbers', from: 50, to: 150, step: 5, own: 100, unit: '%', about: 'How soon the body comes to rest after a bump.' },
  barF: { name: 'Anti-roll bar, front', from: 0, to: 250, step: 10, own: 100, unit: '%', about: 'More here makes the car run wide.' },
  barR: { name: 'Anti-roll bar, rear', from: 0, to: 250, step: 10, own: 100, unit: '%', about: 'More here makes the tail come round.' },
  springR: { name: 'Rear springs', from: 70, to: 140, step: 5, own: 100, unit: '%', anew: true, about: 'Against the front ones. Stiffer here lets the tail come round, softer keeps it planted.' },
  camberF: { name: 'Camber, front', from: -5, to: 0.5, step: 0.5, own: NaN, unit: '°', anew: true, about: 'Wheels that lean in stand flat on the road in a bend. Too much costs braking.' },
  camberR: { name: 'Camber, rear', from: -5, to: 0.5, step: 0.5, own: NaN, unit: '°', anew: true, about: 'The same for the rear wheels.' },
  toeR: { name: 'Toe-in, rear', from: -0.4, to: 1.4, step: 0.1, own: NaN, unit: '°', anew: true, about: 'Rear wheels that point inwards keep it straight; outwards they help it turn and make it nervous.' },
  spacers: { name: 'Wheel spacers', from: 0, to: 60, step: 5, own: 0, unit: ' mm', anew: true, about: 'Move every wheel out by this much: it leans less and looks wider.' },
  steerFast: { name: 'Steering speed', from: 60, to: 160, step: 10, own: 100, unit: '%', about: 'How quickly the front wheels follow the keys.' },
  spread: { name: 'Gear spacing', from: 80, to: 120, step: 5, own: 100, unit: '%', about: 'Low keeps the gears close together and the engine at its best, high gives a long top gear.' },
  wing: { name: 'Wing angle', from: 50, to: 200, step: 10, own: 100, unit: '%', about: 'How steeply the wing you have chosen under Body parts stands: more hold, more drag.' },
  weight: { name: 'Weight', from: -12, to: 20, step: 1, own: 0, unit: '%', anew: true, about: 'Light is quicker everywhere, but comes off worse against a heavier car.' },
  tireSize: { name: 'Tire height', from: 88, to: 150, step: 2, own: 100, unit: '%', anew: true, about: 'Tall tires lift the car over rough ground and make every gear longer; low ones are quicker away. The taller the suspension, the larger the tires that fit.' },
  tireWide: { name: 'Tire width', from: 75, to: 150, step: 5, own: 100, unit: '%', anew: true, about: 'Wide grips a little better on dry roads, and hangs on the air. In the wet it floats up sooner.' },
} as const;
export type Slider = keyof typeof SLIDERS;

/** Parts to choose from; the first one of each is what the car comes with. */
export const PARTS = {
  engine: { name: 'Engine', of: [
    ['stock', 'Standard', 'As built'], ['chip', 'Stage 1', '20% more: new software and air filter'], ['cams', 'Stage 2', '45% more: camshafts, intake and exhaust'], ['blower', 'Supercharger', 'Up to 60% more, and at once: strongest at low and middle revs'], ['turbo', 'Big turbo', 'Up to 85% more, but it wakes up late'],
  ] },
  intake: { name: 'Air intake', of: [['stock', 'Standard', 'As built'], ['cold', 'Cold air', 'Up to 5% more, mostly at high revs'], ['race', 'Racing', 'Up to 10% more at high revs, a little less at low ones']] },
  pipes: { name: 'Exhaust system', of: [['stock', 'Standard', 'As built'], ['sport', 'Sport', 'Up to 4% more, and louder'], ['race', 'Open racing', 'Up to 10% more at high revs, a little less at low ones, and very loud']] },
  camshaft: { name: 'Camshaft', of: [['stock', 'Standard', 'As built'], ['low', 'Torque', '10% more at low revs, less at high ones: for towing and mud'], ['sport', 'Sport', 'Up to 10% more at high revs, a slightly faster idle'], ['race', 'Racing', 'Up to 20% more at high revs, weak at low ones, idles fast']] },
  revs: { name: 'Rev limit', of: [['stock', 'Standard', 'As built'], ['more', 'Stronger springs', 'Turns 8% faster'], ['race', 'Forged inside', 'Turns 16% faster: goes further in every gear']] },
  flywheel: { name: 'Flywheel', of: [['stock', 'Standard', 'As built'], ['light', 'Light', 'A third lighter: revs up sooner'], ['race', 'Racing', 'Less than half: revs up at once, and drops as quickly']] },
  nitro: { name: 'Nitrous oxide', of: [['stock', 'None', 'As built'], ['small', 'Small bottle', '25% more for 8 seconds'], ['large', 'Two bottles', '45% more for 10 seconds']] },
  hybrid: { name: 'Electric motor', of: [['stock', 'Balanced', 'Three quarters by itself, all of it with the boost key'], ['attack', 'Attack', 'Always all of it: empty sooner'], ['save', 'Save', 'A third by itself, all of it with the boost key'], ['endless', 'Unlimited', 'Always all of it, and the battery never runs empty'], ['off', 'Off', 'Only the combustion engine']] },
  kit: { name: 'Suspension type', of: [
    ['stock', 'Standard', 'As built'], ['lift', 'Lift kit', '8 cm higher, a little more travel'], ['travel', 'Long travel', '13 cm higher and wider, twice the travel: for jumps and fast tracks'], ['portal', 'Portal axles', '24 cm higher: the hubs sit below the arms, so the belly clears rocks, and the wheels follow the ground'], ['giant', 'Monster', '42 cm higher and 60 cm wider, for the largest tires'],
  ] },
  arms: { name: 'Suspension strength', of: [['stock', 'Standard', 'As built'], ['weak', 'Worn out', 'Bends and tears off early: hit a curb hard and the wheel is gone'], ['strong', 'Reinforced', 'Bears twice as much before it bends or tears off, 15 kg'], ['heavy', 'Heavy duty', 'Bears four times as much: for curbs, jumps and ramming, 35 kg']] },
  range: { name: 'Low range', of: [['stock', 'None', 'As built'], ['two', '2 : 1', 'Every gear half as long while it is switched on'], ['three', '2.7 : 1', 'As in most off-road cars'], ['four', '4 : 1', 'For crawling over rocks at walking pace']] },
  gearbox: { name: 'Gear changes', of: [['stock', 'Standard', 'As built'], ['quick', 'Sport', 'Twice as quick'], ['race', 'Racing', 'Four times as quick']] },
  diff: { name: 'Differential', of: [['stock', 'Standard', 'As built'], ['open', 'Open', 'Turns easily, spins one wheel'], ['sport', 'Limited slip', 'Both wheels pull out of a bend'], ['locked', 'Locked', 'Both wheels turn as one: for drifting and mud']] },
  discs: { name: 'Brakes', of: [['stock', 'Standard', 'As built'], ['sport', 'Sport', '15% stronger, and they stay cooler'], ['carbon', 'Carbon ceramic', '30% stronger, hardly ever fade, 14 kg lighter']] },
  cage: { name: 'Roll cage', of: [['stock', 'None', 'As built'], ['half', 'Behind the seats', 'The roof holds longer, 25 kg'], ['full', 'Full cage', 'Roof and pillars twice as strong, 55 kg']] },
  guard: { name: 'Crash bar', of: [['stock', 'None', 'As built'], ['push', 'Push bar', 'As on police cars: a stronger nose, the radiator stays whole and the engine on its mounts, 22 kg'], ['ram', 'Heavy ram bar', 'Stronger still, with bars before the lamps, 42 kg']] },
  tires: { name: 'Tires', of: [
    ['stock', 'Standard', 'As built'], ['sport', 'Sport', '8% more grip on asphalt'], ['slick', 'Slicks', '14% more on dry asphalt, bad in the wet and off the road'], ['rough', 'All-terrain', 'Best on gravel, mud and grass, less on asphalt'], ['drift', 'Drift', 'Less grip at the rear, so it slides early'],
  ] },
} as const;
/** What the engine's parts are called on an electric car. Its gears never change. */
export const MOTORS: typeof PARTS.engine.of = [
  ['stock', 'Standard', 'As built'], ['chip', 'Stage 1', '20% more: new software'], ['cams', 'Stage 2', '45% more: stronger inverters and cables'], ['turbo', 'Racing motors', 'Up to 85% more, most of it at speed'],
] as unknown as typeof PARTS.engine.of;
export const electric = (v: Vehicle) => !!v.electric;
/** What can be bolted onto the engine the car comes with. One from the workshop has all of this inside already. */
export const BOLTED = ['intake', 'pipes', 'camshaft', 'revs', 'flywheel'] as const;
export type Part = keyof typeof PARTS;
export type Upgrades = { [K in Slider]?: number } & { [K in Part]?: string } & { own?: EngineDesign; /** The ratio of every gear, first to last, if the driver has set them. */ cogs?: number[] }; // own: an engine from the workshop, instead of any in PARTS
/** Wings and lips: how much they press the car down at the front and the rear, and hold it back, N per (m/s)². */
export interface Air { front: number; rear: number; drag: number }

const ENGINES: Record<string, number[]> = { chip: Array(8).fill(1.2), cams: [1, 1.1, 1.3, 1.45, 1.45, 1.47, 1.5, 1.5], blower: [1.35, 1.45, 1.55, 1.6, 1.55, 1.5, 1.42, 1.35], turbo: [0.9, 0.95, 1.15, 1.6, 1.85, 1.85, 1.8, 1.7] };
const DRIVES: typeof ENGINES = { chip: Array(8).fill(1.2), cams: [1.25, 1.25, 1.3, 1.45, 1.45, 1.45, 1.45, 1.45], turbo: [1.35, 1.35, 1.45, 1.8, 1.85, 1.85, 1.85, 1.85] };
/** What the parts do to the torque at eight speeds, evenly from standstill to the standard redline. */
const BOLTS: Record<string, Record<string, number[]>> = {
  intake: { cold: [1.01, 1.01, 1.02, 1.03, 1.04, 1.04, 1.05, 1.05], race: [0.97, 0.98, 1, 1.04, 1.07, 1.09, 1.1, 1.1] },
  pipes: { sport: [1.01, 1.02, 1.03, 1.04, 1.04, 1.04, 1.04, 1.04], race: [0.96, 0.98, 1.02, 1.05, 1.08, 1.1, 1.1, 1.1] },
  camshaft: { low: [1.1, 1.1, 1.08, 1.04, 1, 0.96, 0.92, 0.9], sport: [0.95, 0.97, 1, 1.05, 1.07, 1.08, 1.09, 1.1], race: [0.85, 0.88, 0.94, 1.03, 1.1, 1.15, 1.18, 1.2] },
};
const REVS: Record<string, number> = { more: 1.08, race: 1.16 }, ROUGH: Record<string, number> = { sport: 0.015, race: 0.04 }, FLYWHEELS: Record<string, number> = { light: 0.67, race: 0.45 };
/** Between eight values that are spread evenly from 0 to 1. Beyond the last one an engine runs out of breath. */
const between = (c: ArrayLike<number>, x: number) => { const at = Math.min(6.9999, Math.max(0, x * 7)), i = Math.floor(at); return x > 1 ? c[7] * Math.max(0, 1 - 1.3 * (x - 1)) : c[i] + (at - i) * (c[i + 1] - c[i]); };
/** The most power on such a curve, metric hp. */
const strongest = (torque: number[], redline: number) => { let most = 0; for (let r = 0; r <= 1; r += 0.01) most = Math.max(most, between(torque, r) * r * redline / HP); return most; };
/** The engine the car comes with, with its stage and everything bolted on: N m at eight speeds up to its redline, rpm. */
export function engineWith(v: Vehicle, u: Upgrades): { torque: number[]; redline: number; idle: number } {
  const e = v.engine, stage = engineOf(v, u), more = REVS[u.revs ?? ''] ?? 1, redline = Math.round(e.redline * more), bolts = Object.entries(BOLTS).flatMap(([k, of]) => { const b = of[u[k as Part] ?? '']; return b ? [b] : []; });
  const own = e.torque.map((n, i) => n * (stage?.[i] ?? 1)); let base = own;
  if (more > 1) { base = own.map((_, i) => between(own, i / 7 * more)); const by = Math.max(1, strongest(own, e.redline) / strongest(base, redline)); base = base.map(n => n * by); } // eight other points can miss the best one between them
  const torque = base.map((n, i) => bolts.reduce((m, b) => m * between(b, Math.min(1, i / 7 * more)), n));
  return { torque, redline, idle: Math.min(e.idle + Math.round((ROUGH[u.camshaft ?? ''] ?? 0) * e.redline / 10) * 10, redline * 0.45) };
}
/** Where the red part of the dial begins. */
export const redlineOf = (v: Vehicle, u: Upgrades) => (u.own ? engineFor(v.id, u.own).redline : Math.round(v.engine.redline * (REVS[u.revs ?? ''] ?? 1)));
/** How fast it turns when nobody touches the gas. */
export const idleOf = (v: Vehicle, u: Upgrades) => { const e = u.own ? engineFor(v.id, u.own) : engineWith(v, u); return Math.round(Math.max(e.idle, Math.min(e.idle + (u.idle ?? 0), e.redline * 0.45))); };
/** Whether it has nitrous oxide, from the garage or in its own engine. */
export const bottled = (v: Vehicle, u: Upgrades) => (!!u.nitro && u.nitro !== 'stock') || (!!u.own && engineFor(v.id, u.own).nitro > 0);
/** How much louder the exhaust is, times. */
export const loudness = (u: Upgrades) => (u.own ? 1 : u.pipes === 'race' ? 1.5 : u.pipes === 'sport' ? 1.22 : 1);
const engineOf = (v: Vehicle, u: Upgrades) => (u.own ? undefined : (electric(v) ? DRIVES : ENGINES)[u.engine ?? '']);
/** Front, rear, off the road (0 to 1; none: as it was), and how badly they do in the wet. */
const TIRES: Record<string, { front: number; rear: number; loose?: number; bald?: number }> = {
  sport: { front: 1.08, rear: 1.08, loose: 0 }, slick: { front: 1.14, rear: 1.14, loose: 0, bald: 1 }, rough: { front: 0.92, rear: 0.92, loose: 1 }, drift: { front: 1, rear: 0.88 },
};
/** What the suspension types do. m: `lift` of the body, `portal` of that by hubs below the arms, `travel` of the springs either way, `wide` more track on each side; times as much: springs, their progress, dampers, anti-roll bars; kg, all of it in the axles, so that the middle of the weight rises by half as much as the body; `frame`: the share of it that is in a tubular chassis between the axles instead; largest tires, percent. */
export interface Kit { lift: number; portal: number; travel: number; wide: number; spring: number; progress: number; damping: number; bars: number; mass: number; frame: number; tires: number }
export const KITS: Record<string, Kit> = {
  lift: { lift: 0.08, portal: 0, travel: 0.12, wide: 0.02, spring: 0.95, progress: 0.6, damping: 1, bars: 1, mass: 35, frame: 0, tires: 124 },
  travel: { lift: 0.13, portal: 0.06, travel: 0.19, wide: 0.1, spring: 0.85, progress: 0.25, damping: 1.1, bars: 0.9, mass: 80, frame: 0.4, tires: 130 },
  portal: { lift: 0.24, portal: 0.15, travel: 0.2, wide: 0.12, spring: 0.8, progress: 0.2, damping: 1.1, bars: 0.9, mass: 240, frame: 0.35, tires: 140 },
  giant: { lift: 0.42, portal: 0.2, travel: 0.22, wide: 0.3, spring: 1.1, progress: 0.3, damping: 1.5, bars: 1.6, mass: 500, frame: 0.45, tires: 150 },
};
/** The monster axles would weigh a third of what the buggy does. */
export const carries = (v: Vehicle, kit: string) => kit !== 'giant' || v.body.mass > 1000;
/** What the axles of a suspension type weigh more on this vehicle, kg. */
export const axles = (v: Vehicle, kit?: Kit) => (kit?.mass ?? 0) * Math.max(0.6, v.body.mass / 2000);
/** How many times as much arms, joints and mounts bear before they bend, how many times as far they give before they tear, and what that weighs, kg. */
export const ARMS: Record<string, { bear: number; hold: number; mass: number }> = { weak: { bear: 0.35, hold: 0.4, mass: 0 }, strong: { bear: 2, hold: 2, mass: 15 }, heavy: { bear: 4, hold: 4, mass: 35 } };
const RANGES: Record<string, number> = { two: 2, three: 2.7, four: 4 };
/** The tallest tires that fit under the car as it stands. */
export const tallest = (u: { kit?: string }) => KITS[u.kit ?? '']?.tires ?? 116;
export const GEARS = { least: 2, most: 8 };
/** The gears in order, each at least 4% longer than the one before, and none too short or too long for this car. */
export function cogsOf(v: Vehicle, list: unknown): number[] | undefined {
  if (!Array.isArray(list) || electric(v) || v.id === 'tank' || list.length < GEARS.least || list.length > GEARS.most || !list.every(n => typeof n === 'number' && Number.isFinite(n))) return;
  const own = v.gearbox.gear, [low, high] = cogLimits(v), out: number[] = [];
  for (const [i, n] of (list as number[]).entries()) out.push(Math.round(Math.max(low * 1.05 ** (list.length - 1 - i), Math.min(i ? out[i - 1] / 1.04 : high, n)) * 100) / 100);
  return out.length === own.length && out.every((n, i) => n === own[i]) ? undefined : out;
}
/** The longest and the shortest gear there can be. */
export const cogLimits = (v: Vehicle): [number, number] => { const g = v.gearbox.gear; return [Math.round(g.at(-1)! * 60) / 100, Math.round(g[0] * 160) / 100]; };
/** The gears as they are with everything that has been set, without the final drive. */
export const gearsOf = (v: Vehicle, u: Upgrades) => { const g = u.cogs ?? v.gearbox.gear, by = (u.spread ?? 100) / 100; return g.map((n, i) => (i && by !== 1 ? g[0] * (n / g[0]) ** by : n)); };
/** km/h in each gear at the redline, on the tires that are on it. */
export function gearSpeeds(v: Vehicle, u: Upgrades, radius: number) {
  const engine = u.own ? engineFor(v.id, u.own) : undefined, own = v.gearbox.final * (engine ? engine.redline / v.engine.redline : 1), final = own * (u.final ?? 100) / 100, redline = redlineOf(v, u);
  return { redline, speeds: gearsOf(v, u).map(g => redline / 60 * 2 * Math.PI / (g * final) * radius * (u.tireSize ?? 100) / 100 * 3.6) };
}
const HP = 7120.9; // N m times rpm in one metric horsepower

/** The settings that make sense, and only those that differ from the standard. */
export function cleaned(v: Vehicle, u: unknown): Upgrades {
  const out: Record<string, number | string> = {}, from = (u ?? {}) as Record<string, unknown>;
  for (const [k, s] of Object.entries(SLIDERS)) { const x = from[k]; if (typeof x === 'number' && offered(v, k as Slider) && x >= s.from && x <= s.to && x !== ownOf(v, k as Slider)) out[k] = x; }
  for (const [k, p] of Object.entries(PARTS)) { const x = from[k]; if (typeof x === 'string' && offered(v, k as Part) && (k === 'engine' && electric(v) ? MOTORS : p.of as readonly (readonly string[])[]).findIndex(o => o[0] === x) > 0) out[k] = x; }
  if (out.kit && !carries(v, out.kit as string)) delete out.kit;
  if (typeof out.tireSize === 'number' && out.tireSize > tallest(out as Upgrades)) out.tireSize = tallest(out as Upgrades);
  const cogs = cogsOf(v, from.cogs); if (cogs) (out as Upgrades).cogs = cogs;
  if (isDesign(from.own) && OWN[v.id]) { const own = cleanDesign(from.own, OWN[v.id]); if (fits(v.id, own)) { (out as Upgrades).own = own; delete out.engine; for (const k of BOLTED) delete out[k]; } }
  return out as Upgrades;
}
/** Where a slider stands on a car nobody has touched. */
export const ownOf = (v: Vehicle, k: Slider) => (k === 'brakeF' ? Math.round(v.brakes.brakeF * 100) : k === 'camberF' || k === 'camberR' || k === 'toeR' ? v.body[k] : SLIDERS[k].own);
/** Whether there is anything to change on this vehicle: an electric car has one gear, a truck other axles, and the rally car, the buggy and the prototype their own cage. */
export const offered = (v: Vehicle, k: Part | Slider) => !(((k === 'nitro' && (electric(v) || v.id === 'tank')) || (k === 'hybrid' && !v.hybrid) || (k === 'cage' && FORMS[v.id]?.special)) || ((electric(v) || v.id === 'tank') && ['idle', ...BOLTED].includes(k)) || (electric(v) && ['gearbox', 'spread', 'range'].includes(k)) || (v.id === 'tank' && ['kit', 'range', 'tail', 'arms'].includes(k)) || (isHeavy(v.id) && ['camberF', 'camberR', 'toeR', 'spacers', 'springR', 'cage'].includes(k)) || (v.id === 'rally' && k === 'cage') || (k === 'guard' && (isHeavy(v.id) || v.id === 'tank' || v.id === 'proto')));
/** Set up like this it can tip over in a fast bend: high up, and soft or on tires that hold too well. */
export const tippy = (v: Vehicle, u: Upgrades) => v.body.cog > 0.4 && ((u.height ?? 0) + (KITS[u.kit ?? '']?.lift ?? 0) * 1000 - (KITS[u.kit ?? '']?.wide ?? 0) * 500) / 10 + ((u.tireSize ?? 100) - 100) / 3 + (100 - (u.spring ?? 100)) / 20 + (200 - (u.barF ?? 100) - (u.barR ?? 100)) / 100 + (u.tires === 'slick' ? 2 : u.tires === 'sport' ? 1 : 0) >= 5;
/** Whether going from one to the other needs a car put together anew. */
export const anew = (a: Upgrades, b: Upgrades) => (Object.keys(SLIDERS) as Slider[]).some(k => 'anew' in SLIDERS[k] && a[k] !== b[k]) || a.kit !== b.kit || a.guard !== b.guard || a.arms !== b.arms || JSON.stringify(a.own) !== JSON.stringify(b.own);

/** Changes the numbers made from the vehicle's file; see `tuneOf`. */
export function upgrade(v: Vehicle, t: Record<string, number>, u: Upgrades, air?: Air) {
  const times = (by: number | undefined, ...keys: string[]) => { if (by !== undefined) for (const k of keys) t[k] *= by; }, share = (n?: number) => (n === undefined ? n : n / 100);
  const engine = engineOf(v, u);
  if (u.own) { // everything its own; the gears are made longer or shorter so that they suit its revs
    const e = engineFor(v.id, u.own); e.eight.forEach((n, i) => { t[`torque${i}`] = n; });
    Object.assign(t, { final: t.final * e.redline / t.redline, redline: e.redline, idle: e.idle, flywheel: e.flywheel, engineBrake: e.drag, clutch: Math.max(t.clutch, e.torque * 1.7), blown: e.blown, lag: e.lag, spool: e.spool, warms: e.heat, frail: e.frail });
  }
  if (engine) { engine.forEach((by, i) => { t[`torque${i}`] *= by; }); t.clutch *= Math.max(...engine); }
  if (!u.own && BOLTED.some(k => u[k])) {
    const e = engineWith(v, u), was = Math.max(...v.engine.torque.map((n, i) => n * (engine?.[i] ?? 1))); e.torque.forEach((n, i) => { t[`torque${i}`] = n; });
    t.redline = e.redline; t.idle = e.idle; t.clutch *= Math.max(1, Math.max(...e.torque) / was); t.flywheel *= FLYWHEELS[u.flywheel ?? ''] ?? 1;
  }
  if (u.idle) t.idle = idleOf(v, u);
  if (u.own) { const e = engineFor(v.id, u.own); if (e.nitro) { t.nitro = e.nitro; t.nitroFor = e.nitroFor; t.clutch *= 1 + t.nitro; } }
  if (u.nitro && u.nitro !== 'stock' && !t.nitro) { const large = u.nitro === 'large'; t.nitro = large ? 0.45 : 0.25; t.nitroFor = large ? 10 : 8; t.clutch *= 1 + t.nitro; }
  if (u.hybrid === 'off') t.eMotor = t.eRegen = 0; else if (u.hybrid) t.eShare = u.hybrid === 'attack' || u.hybrid === 'endless' ? 1 : u.hybrid === 'save' ? 1 / 3 : 0;
  if (u.hybrid === 'endless') t.eStore *= 1e6; // so much in the battery that nobody ever gets to the end of it
  times(u.gearbox === 'quick' ? 0.5 : u.gearbox === 'race' ? 0.25 : undefined, 'shiftTime');
  if (u.diff && u.diff !== 'stock') {
    const heavy = v.body.mass / 1400, [pre, ramp] = u.diff === 'open' ? [0, 0] : u.diff === 'sport' ? [80, 0.35] : [1500, 1];
    if (t.driveF > 0) { t.preF = pre * heavy * (t.driveF < 1 ? 0.5 : 1); t.rampF = ramp * (t.driveF < 1 ? 0.5 : 1); }
    if (t.driveF < 1) { t.preR = pre * heavy; t.rampR = ramp; }
    if (t.driveF > 0 && t.driveF < 1) { t.preC = pre * heavy; t.rampC = ramp; }
  }
  const tires = TIRES[u.tires ?? ''];
  if (tires) { t.gripF *= tires.front; t.gripR *= tires.rear; t.loose = tires.loose ?? t.loose; t.bald = tires.bald ?? 0; if (u.tires === 'rough') t.knobs = 1; }
  if (u.tireWide !== undefined) { // half as wide again: 6% more grip, and a bit more to push through the air
    const wide = u.tireWide / 100, hold = wide ** 0.15; t.gripF *= hold; t.gripR *= hold; t.drag *= 1 + 0.12 * (wide - 1); t.bald = Math.max(0, Math.min(1, (t.bald ?? 0) + 0.35 * (wide - 1)));
  }
  if (u.cogs) { u.cogs.forEach((n, i) => { t[`gear${i + 1}`] = n; }); t.gears = u.cogs.length; t.reverse *= u.cogs[0] / v.gearbox.gear[0]; }
  if (u.range && u.range !== 'stock') t.low = RANGES[u.range];
  if (u.tail) t.tailMax = u.tail * Math.PI / 180;
  const kit = KITS[u.kit ?? '']; if (kit) { times(kit.spring, 'springF', 'springR'); times(kit.progress, 'progressF', 'progressR'); times(kit.damping, 'compressF', 'compressR', 'reboundF', 'reboundR'); times(kit.bars, 'barF', 'barR'); t.tall = rebuilt(v, u).body.cog; t.taller = 1 - 100 / Math.max(100, u.tireSize ?? 100); times(1.8 * t.tall / v.body.cog, 'propF', 'propR'); }
  times(share(u.final), 'final'); times(share(u.barF), 'barF'); times(share(u.barR), 'barR');
  times(share(u.damping), 'compressF', 'compressR', 'reboundF', 'reboundR');
  if (u.spring !== undefined) times(share(u.spring), 'springF', 'springR', 'progressF', 'progressR');
  if (u.springR !== undefined) times(share(u.springR), 'springR', 'progressR');
  if (u.steerFast !== undefined) t.steerTime /= u.steerFast / 100;
  if (u.spread !== undefined) for (let i = 2; i <= t.gears; i++) t[`gear${i}`] = t.gear1 * (t[`gear${i}`] / t.gear1) ** (u.spread / 100);
  if (u.discs && u.discs !== 'stock') { times(u.discs === 'sport' ? 1.15 : 1.3, 'brakes'); t.discs = u.discs === 'sport' ? 1.7 : 3.2; }
  if (u.brakeF !== undefined) t.brakeF = u.brakeF / 100;
  if (air) { const wing = (u.wing ?? 100) / 100, up = Math.max(0, air.rear) * (wing - 1); t.liftF -= air.front - up * 0.08; t.liftR -= air.rear + up; t.drag += air.drag + up * 0.16; }
  return t;
}
/** The vehicle with another weight, height and springs: what its structure is made from. The car itself is left as it is. */
export function rebuilt(v: Vehicle, u: Upgrades): Vehicle {
  if (u.weight === undefined && u.height === undefined && u.spring === undefined && !u.own && !KITS[u.kit ?? ''] && ![u.springR, u.camberF, u.camberR, u.toeR, u.spacers, u.cage, u.guard, u.arms, u.discs].some(x => x !== undefined)) return v;
  const kit = KITS[u.kit ?? ''], lift = (u.height ?? 0) / 1000 + (kit?.lift ?? 0), k = (u.spring ?? 100) / 100 * (kit?.spring ?? 1), s = v.suspension;
  const more = u.own ? engineFor(v.id, u.own).mass - engineFor(v.id, OWN[v.id]).mass : 0, plain = v.body.mass * (1 + (u.weight ?? 0) / 100) + (u.cage === 'half' ? 25 : u.cage === 'full' ? 55 : 0) - (u.discs === 'carbon' ? 14 : 0) + axles(v, kit), bar = BARS[u.guard ?? '']?.mass ?? 0, sturdy = ARMS[u.arms ?? '']?.mass ?? 0, mass = plain + more + bar + sturdy * (isHeavy(v.id) ? 5 : 1); // a heavier engine weighs on the wheels next to it
  return { ...v, body: { ...v.body, mass, front: (plain * v.body.front + more * (FORMS[v.id]?.special?.mid ? 0.12 : 0.88) + bar * 1.25) / mass, lift: v.body.lift + lift, cog: v.body.cog + lift - (kit?.lift ?? 0) / 2, track: v.body.track + (u.spacers ?? 0) / 500 + (kit?.wide ?? 0) * 2, camberF: u.camberF ?? v.body.camberF, camberR: u.camberR ?? v.body.camberR, toeR: u.toeR ?? v.body.toeR }, suspension: { ...s, springF: s.springF * k, springR: s.springR * k * (u.springR ?? 100) / 100 } };
}
/** Most power, metric hp. */
export function power(v: Vehicle, u: Upgrades) {
  if (u.own) return Math.round(engineFor(v.id, u.own).hp);
  const { torque, redline } = engineWith(v, u); return Math.round(strongest(torque, redline) / 5) * 5;
}
