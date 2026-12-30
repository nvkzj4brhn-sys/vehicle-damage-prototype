// Body parts and paint the player can choose. They sit on a part of the car and bend and come off with it.
// They only add to the picture and to the air pressing on the car (`airOf`): the structure stays the same.
import { isHeavy } from './heavy.ts';
import type { BodyMesh } from '../skin.ts';
import type { Air } from '../upgrades.ts';
import { FORMS, formOf } from './forms.ts';
import { collect, range, type P } from './mesh.ts';
import { WHEELS } from './wheels.ts';

type Choice = readonly (readonly [string, string, (Air | undefined)?])[];
const air = (front: number, rear: number, drag: number): Air => ({ front, rear, drag });
/** The first one of each is the car as it is. With what they do in the wind, see `Air`. */
export const EXTRAS = {
  wing: { name: 'Rear wing', of: [['none', 'None'], ['lip', 'Lip', air(0, 0.1, 0.01)], ['duck', 'Ducktail', air(0, 0.2, 0.02)], ['whale', 'Whale tail', air(0, 0.3, 0.03)], ['gt', 'Big wing', air(-0.03, 0.6, 0.08)], ['double', 'Double wing', air(-0.05, 0.75, 0.11)], ['swan', 'Swan neck wing', air(-0.03, 0.68, 0.085)], ['sprint', 'Sprint wing on the cage', air(0.1, 0.35, 0.16)], ['gurney', 'Higher edge', air(0, 0.25, 0.04)], ['second', 'Second blade', air(-0.05, 0.45, 0.09)]] as Choice },
  front: { name: 'Front', of: [['none', 'Standard'], ['lip', 'Lip', air(0.12, 0, 0.005)], ['splitter', 'Splitter', air(0.28, 0, 0.02)], ['race', 'Splitter and canards', air(0.42, 0, 0.045)], ['bull', 'Bull bar', air(0, 0, 0.05)], ['lamps', 'Extra lamps', air(0, 0, 0.02)], ['skid', 'Skid plate and winch', air(0, 0, 0.02)], ['dives', 'More dive planes', air(0.2, 0, 0.03)], ['pods', 'Night lamps', air(0, 0, 0.02)]] as Choice },
  rear: { name: 'Rear bumper', of: [['none', 'Standard'], ['diffuser', 'Diffuser', air(0, 0.12, 0)], ['race', 'Race diffuser', air(0, 0.26, 0.01)], ['bar', 'Crash bar', air(0, 0, 0.01)], ['guard', 'Step and tow hooks', air(0, 0, 0.01)]] as Choice },
  hood: { name: 'Hood', of: [['none', 'Standard'], ['scoop', 'Air scoop', air(0, 0, 0.01)], ['vents', 'Vents', air(0.03, 0, 0)], ['duct', 'Race duct', air(0.08, 0, 0.01)], ['dome', 'Power dome'], ['blower', 'Blower', air(0, 0, 0.04)], ['slats', 'Louvres', air(0.05, 0, 0)], ['ram', 'Twin ram air', air(0, 0, 0.01)]] as Choice },
  roof: { name: 'Roof', of: [['none', 'Standard'], ['rack', 'Roof rack', air(0, 0, 0.04)], ['bar', 'Light bar', air(0, 0, 0.03)], ['box', 'Roof box', air(0, 0, 0.07)], ['scoop', 'Roof scoop', air(0, 0, 0.01)], ['fin', 'Shark fin'], ['camp', 'Expedition rack', air(0, 0, 0.09)], ['aerial', 'Two long aerials'], ['sign', 'Taxi sign', air(0, 0, 0.02)]] as Choice },
  back: { name: 'Rear window', of: [['none', 'Standard'], ['louvres', 'Louvres', air(0, 0.02, 0.01)], ['visor', 'Visor', air(0, 0.02, 0.005)]] as Choice },
  sides: { name: 'Side skirts', of: [['none', 'None'], ['skirts', 'Skirts', air(0.04, 0.04, 0)], ['blades', 'Race blades', air(0.07, 0.07, 0.005)], ['steps', 'Side steps', air(0, 0, 0.01)]] as Choice },
  arches: { name: 'Wheel arches', of: [['none', 'Standard'], ['wide', 'Wide edges', air(0, 0, 0.02)], ['bolt', 'Bolted on', air(0, 0, 0.03)], ['box', 'Box flares', air(0.02, 0.02, 0.03)]] as Choice },
  flaps: { name: 'Mud flaps', of: [['none', 'None'], ['flaps', 'Mud flaps', air(0, 0, 0.01)], ['big', 'Rally flaps', air(0, 0, 0.015)]] as Choice },
  grille: { name: 'Grille', of: [['none', 'Standard'], ['bars', 'Metal bars'], ['mesh', 'Racing mesh'], ['line', 'Line of light'], ['big', 'Large and framed', air(0, 0, 0.01)]] as Choice },
  hold: { name: 'Hood locks', of: [['none', 'Standard'], ['pins', 'Pins'], ['straps', 'Straps']] as Choice },
  banner: { name: 'Top of the windscreen', of: [['none', 'Standard'], ['strip', 'Colored strip'], ['visor', 'Sun visor', air(0, 0, 0.02)]] as Choice },
  hooks: { name: 'Tow points', of: [['none', 'Standard'], ['straps', 'Straps'], ['rings', 'Rings']] as Choice },
  whips: { name: 'Light whips', of: [['none', 'None'], ['two', 'Two', air(0, 0, 0.005)], ['flag', 'One with a flag', air(0, 0, 0.005)]] as Choice },
  snorkel: { name: 'Snorkel', of: [['none', 'None'], ['side', 'On the right', air(0, 0, 0.01)], ['both', 'On both sides', air(0, 0, 0.02)]] as Choice },
  cargo: { name: 'On the back', of: [['none', 'Nothing'], ['spare', 'Spare wheel', air(0, 0, 0.01)], ['cans', 'Fuel cans', air(0, 0, 0.01)], ['rack', 'Rack with tools', air(0, 0, 0.02)], ['hoop', 'Roll bar with lamps', air(0, 0, 0.04)], ['cover', 'Bed cover', air(0, 0, -0.02)], ['crates', 'Crates'], ['tools', 'Toolbox']] as Choice },
  nets: { name: 'Sides', of: [['none', 'Open'], ['nets', 'Window nets'], ['bars', 'Extra bars'], ['panels', 'Cloth panels', air(0, 0, 0.01)]] as Choice },
  glow: { name: 'Light under the car', of: [['none', 'None'], ['white', 'White'], ['blue', 'Blue'], ['red', 'Red'], ['green', 'Green'], ['purple', 'Purple'], ['orange', 'Orange']] as Choice },
  exhaust: { name: 'Exhaust tips', of: [['none', 'Standard'], ['two', 'Two'], ['four', 'Four'], ['big', 'Big bore'], ['middle', 'In the middle'], ['side', 'Side pipes']] as Choice },
} as const;
export type Extra = keyof typeof EXTRAS;
export const PAINTWORK = {
  look: { name: 'Color of the added parts', of: [['black', 'Black'], ['body', 'As the car'], ['second', 'Stripe color'], ['carbon', 'Carbon']] as Choice },
  finish: { name: 'Finish', of: [['gloss', 'Gloss'], ['metal', 'Metallic'], ['pearl', 'Turns to the stripe color'], ['satin', 'Satin'], ['matte', 'Matte'], ['chrome', 'Chrome'], ['candy', 'Candy'], ['rust', 'Rusty']] as Choice },
  stripes: { name: 'Stripes', of: [['none', 'None'], ['twin', 'Two over the top'], ['one', 'One at the side'], ['flank', 'Along the doors'], ['roof', 'Roof in this color'], ['low', 'Lower half'], ['fade', 'Fades to the rear'], ['sweep', 'Rally sweep'], ['checker', 'Checkered sides'], ['camo', 'Camouflage'], ['half', 'Left half'], ['three', 'Three thin ones'], ['waves', 'Waves'], ['blocks', 'Digital']] as Choice },
  decals: { name: 'Sponsors on the sides', of: [['none', 'None'], ['few', 'A few'], ['race', 'Full race'], ['retro', 'Old school']] as Choice },
  disc: { name: 'Look of the race number', of: [['none', 'White disc'], ['black', 'Black disc'], ['yellow', 'Yellow square'], ['plain', 'Only the number']] as Choice },
  lamps: { name: 'Headlamps', of: [['none', 'Standard'], ['yellow', 'Yellow'], ['blue', 'Ice blue'], ['smoked', 'Smoked'], ['covered', 'Taped over']] as Choice },
  tails: { name: 'Tail lamps', of: [['none', 'Standard'], ['smoked', 'Smoked'], ['bright', 'Bright']] as Choice },
  plates: { name: 'Look of the number plate', of: [['none', 'White'], ['yellow', 'Yellow'], ['black', 'Black'], ['blue', 'Blue']] as Choice },
  tint: { name: 'Windows', of: [['none', 'Standard'], ['clear', 'Clear'], ['dark', 'Dark'], ['black', 'Black']] as Choice },
  glassy: { name: 'Color of the windows', of: [['none', 'Standard'], ['blue', 'Blue'], ['green', 'Green'], ['bronze', 'Bronze'], ['red', 'Red'], ['gold', 'Gold']] as Choice },
  rims: { name: 'Wheels', of: WHEELS as Choice },
  rims2: { name: 'Other wheels at the rear', of: [['none', 'The same'], ...WHEELS.slice(1)] as unknown as Choice },
  edge: { name: 'Edge of the rim', of: [['none', 'As the wheel'], ['polished', 'Polished'], ['black', 'Black'], ['gold', 'Gold'], ['red', 'Red'], ['blue', 'Blue'], ['yellow', 'Yellow']] as Choice },
  wall: { name: 'Side of the tire', of: [['none', 'Plain'], ['white', 'White ring'], ['wide', 'Broad white'], ['red', 'Red line'], ['yellow', 'Yellow line']] as Choice },
} as const;
export type Paintwork = keyof typeof PAINTWORK;
/** Colors as #rrggbb; one left out is the car's own. */
export const TINTS = { color: { name: 'Car color', own: '#c8160f' }, second: { name: 'Stripe color', own: '#f2f2ee' }, rim: { name: 'Wheel color', own: '#c3c7cb' }, rim2: { name: 'Color of the rear wheels', own: '' }, caliper: { name: 'Brake calipers', own: '' },
  roofColor: { name: 'Roof', own: '' }, hoodColor: { name: 'Hood', own: '' }, trunkColor: { name: 'Trunk lid', own: '' }, doorColor: { name: 'Doors', own: '' }, bumperColor: { name: 'Bumpers', own: '' },
  seatColor: { name: 'Seats', own: '' }, dashColor: { name: 'Dashboard and door panels', own: '' }, cageColor: { name: 'Tubes of the cage', own: '' } } as const;
/** Where each color is chosen, and what a color without a value of its own means. */
export const PANELS = ['hoodColor', 'trunkColor', 'doorColor', 'bumperColor'] as const, INNER: (keyof typeof TINTS)[] = ['seatColor', 'dashColor', 'cageColor'], ROUND: (keyof typeof TINTS)[] = ['rim', 'rim2', 'caliper'];
/** What can have a color of its own on this vehicle. */
export const colored = (id: string, k: keyof typeof TINTS) => id === 'tank' ? k === 'color' : k === 'cageColor' ? id === 'rally' || id === 'buggy' : isHeavy(id) ? !['rim2', 'caliper', 'hoodColor', 'trunkColor', 'doorColor', 'bumperColor', 'roofColor'].includes(k) : id === 'buggy' ? k !== 'doorColor' && k !== 'roofColor' && k !== 'bumperColor' && k !== 'dashColor' : true;
export type Style = { [K in Extra | Paintwork | 'size' | 'number' | 'plate' | keyof typeof TINTS]?: string };

/** Which of the paintwork is about wheels: a tab of its own. */
export const WHEELWORK: (Paintwork | 'size')[] = ['rims', 'rims2', 'size', 'edge', 'wall'];
export const GLASS: Record<string, string> = { none: '#16232a', blue: '#12407c', green: '#125c33', bronze: '#5a3413', red: '#6d1414', gold: '#8a6a14' };
export const EDGE_COLORS: Record<string, string> = { polished: '#e3e6e8', black: '#17181a', gold: '#b98a3a', red: '#c8160f', blue: '#1f5fa8', yellow: '#f0b90b' };
export const GLOWS: Record<string, string> = { white: '#ffffff', blue: '#2f7bff', red: '#ff2a1c', green: '#2cff5a', purple: '#a63cff', orange: '#ff8a1c' };
export const WALL_COLORS: Record<string, string> = { white: '#e6e5df', wide: '#e6e5df', red: '#c4231b', yellow: '#e2b213' };

/** Ready-made: everything that belongs together, on whatever of it fits the vehicle. The colors stay as they are. */
export const KITS: readonly (readonly [string, string, Style])[] = [
  ['Street', 'Low lips, skirts, a diffuser', { wing: 'lip', front: 'lip', sides: 'skirts', rear: 'diffuser', exhaust: 'two', look: 'body', rims: 'split', size: '112' }],
  ['Track', 'Swan neck wing, splitter, carbon', { wing: 'swan', front: 'race', hood: 'duct', sides: 'blades', rear: 'race', exhaust: 'middle', hold: 'pins', hooks: 'straps', grille: 'mesh', look: 'carbon', rims: 'multi', size: '112' }],
  ['Wide body', 'Box flares and a double wing', { wing: 'double', front: 'race', hood: 'duct', arches: 'box', sides: 'blades', rear: 'race', roof: 'fin', exhaust: 'big', look: 'body', rims: 'deepmesh', size: '118', edge: 'polished' }],
  ['Drift', 'Bolted arches, ducktail, crash bar', { wing: 'duck', front: 'lip', arches: 'bolt', sides: 'skirts', rear: 'bar', hood: 'vents', exhaust: 'big', hold: 'pins', hooks: 'straps', banner: 'strip', rims: 'dish', size: '112', edge: 'polished' }],
  ['Muscle', 'Blower, louvres, side pipes', { wing: 'whale', front: 'lip', hood: 'blower', back: 'louvres', exhaust: 'side', grille: 'bars', rims: 'five', edge: 'polished', wall: 'white' }],
  ['Rally', 'Lamps, roof scoop, flaps', { wing: 'gt', front: 'lamps', hood: 'vents', roof: 'scoop', arches: 'wide', flaps: 'big', rear: 'guard', exhaust: 'big', rims: 'rally', size: '88' }],
  ['Off-road', 'Skid plate, winch, steps', { front: 'skid', hood: 'scoop', roof: 'bar', arches: 'bolt', sides: 'steps', flaps: 'flaps', rear: 'guard', rims: 'bead', size: '88' }],
  ['Expedition', 'Bull bar and a loaded roof', { front: 'bull', roof: 'camp', arches: 'wide', sides: 'steps', flaps: 'flaps', rear: 'guard', rims: 'steel', size: '88' }],
];
/** Everything a kit decides about. */
const KITTED = [...Object.keys(EXTRAS), 'look', ...WHEELWORK] as (keyof Style)[];
export function kitted(id: string, worn: Style, kit: Style): Style { const out = { ...worn }; for (const k of KITTED) delete out[k]; return styled(id, { ...out, ...kit }); }
/** Whether the car wears this one, whatever its colors. */
export const wears = (id: string, worn: Style, kit: Style) => { const k = kitted(id, worn, kit); return KITTED.every(q => k[q] === worn[q]); };

/** What can be put on this vehicle: the rally car already wears most of it. */
export function extrasFor(id: string): Extra[] { return (Object.keys(EXTRAS) as Extra[]).filter(k => optionsFor(id, k).length > 1); }
/** The choices for one place on it. */
export function optionsFor(id: string, k: Extra): Choice {
  const of = EXTRAS[k].of, only = (...ids: string[]) => of.filter(o => o[0] === 'none' || ids.includes(o[0])), F = FORMS[id];
  if (id === 'truck') return k === 'front' ? only('splitter', 'bull', 'lamps') : k === 'roof' ? only('rack', 'bar', 'box') : [];
  if (!F) return [];
  const special = SPECIAL_PARTS[id]; if (special) return special[k] ? only(...special[k]!) : [];
  if (['sprint', 'gurney', 'second'].some(q => of.some(o => o[0] === q)) || k === 'front') return optionsOfCar(id, k, of.filter(o => !['sprint', 'gurney', 'second', 'dives', 'pods'].includes(o[0])));
  return optionsOfCar(id, k, of);
}
/** All that fits the two that have no ordinary body. */
const SPECIAL_PARTS: Record<string, Partial<Record<Extra, string[]>>> = {
  buggy: { wing: ['sprint'], roof: ['bar'], cargo: ['spare', 'cans', 'rack'], nets: ['nets', 'bars', 'panels'], whips: ['two', 'flag'], glow: ['white', 'blue', 'red', 'green', 'purple', 'orange'] },
  proto: { wing: ['gurney', 'second'], front: ['dives', 'pods'], glow: ['white', 'blue', 'red', 'green', 'purple', 'orange'] },
};
function optionsOfCar(id: string, k: Extra, of: Choice): Choice {
  const F = FORMS[id]; if (k === 'cargo') return F.bed && id !== 'towtruck' ? of.filter(o => o[0] !== 'rack') : []; if (k === 'nets') return []; if (k === 'whips') return of; if (k === 'snorkel') return ['sports', 'limo', 'muscle'].includes(id) ? [] : of;
  if (id === 'rally') return k === 'front' || k === 'sides' ? of : k === 'roof' ? of.filter(o => o[0] !== 'scoop') : k === 'rear' || k === 'hooks' || k === 'glow' || k === 'hold' ? of : [];
  if (F.bed && k === 'wing') return []; // nothing to stand on
  if (k === 'back') return F.lid.kind !== 'trunk' ? [] : of;
  if (id === 'limo') return k === 'exhaust' ? [] : k === 'hood' ? of.filter(o => o[0] !== 'blower') : of; // no engine to feed
  return of;
}
/** Only what exists, fits this vehicle and differs from the standard. */
/** The rim's size in percent of the car's own. The tire stays as tall as it is, so a larger rim leaves less rubber around it. */
export const RIM = { from: 76, to: 130, step: 3 };
const OLD_SIZE: Record<string, string> = { small: '88', large: '112', huge: '118' }; // as saved before there was a slider
export function styled(id: string, from: unknown): Style {
  const out: Style = {}, f = (from ?? {}) as Record<string, unknown>, fits = extrasFor(id) as string[];
  for (const [k, of] of [...fits.map(k => [k, optionsFor(id, k as Extra)] as const), ...Object.entries(PAINTWORK).map(([k, p]) => [k, p.of] as const)]) if (of.findIndex(o => o[0] === f[k]) > 0) out[k as Extra] = f[k] as string;
  for (const [k, c] of Object.entries(TINTS)) if (typeof f[k] === 'string' && /^#[0-9a-f]{6}$/.test(f[k]) && f[k] !== c.own && (id === 'tank' || colored(id, k as 'rim'))) out[k as Extra] = f[k];
  const size = OLD_SIZE[f.size as string] ?? f.size, n = Number(size); if (typeof size === 'string' && n >= RIM.from && n <= RIM.to && n !== 100) out.size = size; if (typeof f.number === 'string' && /^[1-9]\d?$/.test(f.number)) out.number = f.number; // the race number on the doors
  if (typeof f.plate === 'string') { const text = f.plate.toUpperCase().replace(/[^A-Z0-9 -]/g, '').trim().slice(0, 8); if (text) out.plate = text; } if (isHeavy(id) || id === 'tank') { delete out.rims2; delete out.decals; }
  return out;
}
/** What the chosen parts do in the wind; nothing if they do nothing. */
export function airOf(s: Style): Air | undefined {
  const sum = air(0, 0, 0); let any = false;
  for (const [k, p] of Object.entries(EXTRAS)) { const a = p.of.find(o => o[0] === s[k as Extra])?.[2]; if (a) { any = true; sum.front += a.front; sum.rear += a.rear; sum.drag += a.drag; } }
  return any ? sum : undefined;
}

const MADE_OF: Record<string, string> = { body: 'paint', second: 'accent', carbon: 'carbon' };
const made = new Map<string, Worn[]>();
/** `shade`: soft shadow per point, 1 is none. */
export type Worn = BodyMesh & { shade: number[] };
/** The meshes of the chosen parts. `body`: the car they go on. */
export function extrasOf(id: string, s: Style, body: BodyMesh[]): Worn[] {
  return extrasFor(id).filter(k => s[k]).flatMap(k => {
    const look = s.look ?? 'black', key = [id, k, s[k], look].join(); let list = made.get(key);
    if (!list) made.set(key, list = id === 'truck' ? onTruck(k, s[k]!) : onCar(id, k, s[k]!, MADE_OF[look] ?? 'plastic', body));
    return list;
  });
}

type Tools = ReturnType<typeof collect>;
const ring = (n = 16) => range(0, 2 * Math.PI, n);
/** Round, along the car, one on each side. */
const pipe = (g: Tools, r: number, x0: number, x1: number, y: number, z: number, kind: string, part: string) => g.grid(ring().map(a => [x0, x1].map((x): P => [x, y + r * Math.cos(a), z + r * Math.sin(a)])), () => ({ kind, part }));
/** Round, from one point to another, mirrored. */
function rod(g: Tools, r: number, a: P, b: P, kind: string, part: string) {
  const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), u = d.map(v => v / l), t = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const c = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], n = Math.hypot(...c), v = c.map(q => q / n), w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  g.grid(ring(10).map(q => [a, b].map(p => p.map((x, i) => x + r * (Math.cos(q) * v[i] + Math.sin(q) * w[i])) as P)), () => ({ kind, part }));
}
/** A round lamp that looks ahead, one on each side. */
function lamp(g: Tools, r: number, x: number, y: number, z: number, part: string) {
  pipe(g, r, x - 0.06, x, y, z, 'plastic', part);
  g.grid(ring().map(a => [r * 0.35, r].map((q): P => [x - 0.062, y + q * Math.cos(a), z + q * Math.sin(a)])), () => ({ kind: 'plastic', part }));
  g.grid(ring().map(a => [0, r * 0.5, r * 0.9].map((q, i): P => [x - 0.004 + [0.01, 0.007, 0][i], y + q * Math.cos(a), z + q * Math.sin(a)])), () => ({ kind: 'light', part }));
}
/** Row of lamps in one housing. */
function lightBar(g: Tools, x: number, half: number, z: number, part: string, size = 1) {
  g.box(x - 0.05 * size, x + 0.012 * size, 0, half, z, z + 0.075 * size, 0, 'plastic', part);
  const n = Math.max(2, Math.round(half / 0.15 / size)), wide = half / n;
  for (let i = 0; i < n; i++) { const a = i * wide + 0.012, b = (i + 1) * wide - 0.012, at = x + 0.014 * size; g.grid([a, b].map(y => [0.012, 0.063].map((h): P => [at, y, z + h * size])), () => ({ kind: 'light', part })); }
}
/** Gives the meshes what the scene needs: a plain spot of the car's picture where they are painted, and shading. */
function finish(g: Tools, body: BodyMesh[], spot: P): Worn[] {
  let uv = [0, 0], least = Infinity;
  for (const m of body) if (m.kind === 'paint' && m.uv) for (let i = 0; i < m.pos.length; i += 3) { const d = Math.hypot(m.pos[i] - spot[0], m.pos[i + 1] - spot[1], m.pos[i + 2] - spot[2]); if (d < least) { least = d; uv = [m.uv[i / 3 * 2], m.uv[i / 3 * 2 + 1]]; } }
  return [...g.meshes.values()].filter(m => m.idx.length).map(({ kind, part, pane, pos, idx }) => {
    const n = pos.length / 3, z = Array.from({ length: n }, (_, i) => pos[i * 3 + 2]), low = Math.min(...z), high = Math.max(...z);
    return { kind, part, pane, pos, idx, ...(kind === 'paint' ? { uv: Array.from({ length: n }, () => uv).flat() } : kind === 'carbon' ? { uv: Array.from({ length: n }, (_, i) => [(pos[i * 3] + pos[i * 3 + 1] * 0.7) * 9, (pos[i * 3 + 2] + pos[i * 3 + 1] * 0.7) * 9]).flat() } : {}), shade: z.map(v => 0.7 + 0.3 * (v - low) / Math.max(0.01, high - low)) };
  });
}

function onCar(id: string, k: Extra, which: string, kind: string, body: BodyMesh[]): Worn[] {
  if (SPECIAL_PARTS[id]) return onSpecial(id, k, which, kind, body);
  const F = formOf(id), { roof: R, belt, halfLength: L, halfWidth: W, sill, look, axles, wheel } = F, g = collect(0.7), gate = F.lid.kind === 'gate', { grid, box } = g;
  const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, part: string, lean = 0, as = kind) => box(x0, x1, y0, y1, z0, z1, lean, as, part);
  /** A strip across the car whose cross-section follows its outline; `at(y)`: where it begins. */
  const across = (half: number, at: (y: number) => [number, number], section: [number, number][], part: string, as = kind) =>
    grid(range(0, half, 10).map(y => { const [x, z] = at(y); return [...section, section[0]].map(([a, b]): P => [x + a, y, z + b]); }), () => ({ kind: as, part }));
  /** How far ahead or behind the car reaches at this distance from its middle. */
  const end = (y: number) => L * Math.max(0, 1 - Math.min(1, y / W) ** 5) ** 0.2;
  /** As far out as something along the front may reach before it would stand in front of the wheel. */
  let bow = W * 0.96; while (end(bow) < axles[0] + wheel.arch + 0.05) bow -= 0.01;
  /** Height of the hood itself: it is arched, and higher in the middle than at its edges. */
  const lids = body.filter(m => m.kind === 'paint' && m.part === 'hood'), deck = (x: number, y: number) => {
    let z = -1; for (const { pos: p, idx } of lids) for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], d = (p[b + 1] - p[c + 1]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 1] - p[c + 1]); if (Math.abs(d) < 1e-9) continue;
      const u = ((p[b + 1] - p[c + 1]) * (x - p[c]) + (p[c] - p[b]) * (y - p[c + 1])) / d, v = ((p[c + 1] - p[a + 1]) * (x - p[c]) + (p[a] - p[c]) * (y - p[c + 1])) / d; if (u > -1e-3 && v > -1e-3 && u + v < 1.001) z = Math.max(z, u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2]);
    }
    return z < 0 ? belt(x) : z;
  };
  if (k === 'wing') {
    const B = R.back, x = gate ? B - 0.06 : -L + 0.17, z = gate ? R.z : belt(x), half = gate ? R.halfWidth - 0.06 : W * 0.76, edge = (y: number): [number, number] => (gate ? [B - 0.02 + 0.03 * (y / half) ** 2, R.z + 0.004 - 0.03 * (y / half) ** 2] : [-Math.min(L - 0.05, end(y) - 0.05), belt(-L + 0.12) + 0.006]);
    if (which === 'lip') across(half, edge, [[0.09, -0.012], [0.09, 0.004], [-0.0, 0.03], [-0.025, 0.034], [-0.025, 0.018], [0.0, -0.012]], 'trunk');
    if (which === 'duck') across(half, edge, [[0.2, -0.014], [0.16, 0.012], [0.05, 0.05], [-0.05, 0.11], [-0.06, 0.1], [-0.01, 0.0], [0, -0.014]], 'trunk');
    if (which === 'gt') {
      const up = gate ? 0.15 : 0.3, wide = W * 0.84, back = gate ? 0 : 0.02;
      across(wide, () => [x - back, z + up], [[0.12, 0], [0.09, 0.014], [0.0, 0.02], [-0.1, 0.034], [-0.13, 0.05], [-0.13, 0.044], [-0.09, 0.02], [0, 0.002]], 'trunk');
      slab(x - back - 0.16, x - back + 0.14, wide, wide + 0.012, z + up - 0.09, z + up + 0.09, 'trunk');
      slab(x - 0.07, x + 0.05, W * 0.44, W * 0.44 + 0.014, z - 0.04, z + up + 0.012, 'trunk', gate ? 0 : -0.1, 'metal');
    }
    if (which === 'whale') across(half, edge, [[0.26, -0.014], [0.2, 0.03], [0.06, 0.082], [-0.08, 0.112], [-0.09, 0.128], [-0.105, 0.126], [-0.1, 0.096], [0.03, 0.05], [0, -0.014]], 'trunk');
    if (which === 'double' || which === 'swan') {
      const up = gate ? 0.17 : 0.33, wide = W * 0.88, blade: [number, number][] = [[0.13, 0], [0.1, 0.014], [0.0, 0.02], [-0.08, 0.034], [-0.1, 0.044], [-0.1, 0.038], [-0.07, 0.02], [0, 0.002]], low = which === 'double' ? 0.1 : 0.07;
      across(wide, () => [x, z + up], blade, 'trunk'); if (which === 'double') across(wide, () => [x - 0.1, z + up + 0.06], blade.map(([a, b]) => [a * 0.6, b + a * -0.25]), 'trunk');
      slab(x - 0.17, x + 0.15, wide, wide + 0.012, z + up - low, z + up + (which === 'double' ? 0.15 : 0.09), 'trunk');
      if (which === 'double') for (const y of [0.3, 0.52]) slab(x - 0.06, x + 0.05, W * y, W * y + 0.012, z - 0.04, z + up + 0.012, 'trunk', gate ? 0 : -0.1, 'metal');
      else for (const [a, b] of [[[0.2, -0.03], [0.15, up * 0.7]], [[0.15, up * 0.7], [0.07, up + 0.085]], [[0.07, up + 0.085], [-0.03, up + 0.03]]]) rod(g, 0.014, [x + a[0], W * 0.42, z + a[1]], [x + b[0], W * 0.42, z + b[1]], 'metal', 'trunk'); // it hangs from above, so that the air below it stays smooth
    }
  }
  if (k === 'hood') {
    const x = F.hood[0] + (F.hood[1] - F.hood[0]) * 0.45, on = (px: number, y: number, h: number): P => [px, y, deck(px, y) + h];
    if (which === 'scoop') { // an opening to the front that runs out towards the windscreen
      const from = x + 0.24, to = x - 0.3, half = 0.2;
      grid(range(0, 1, 6).map(t => { const px = from + (to - from) * t, h = 0.085 * (1 - t) ** 0.8 + 0.004; return [on(px, 0, h), on(px, half * 0.7, h), on(px, half, h * 0.75), on(px, half + 0.03, -0.02)]; }), () => ({ kind, part: 'hood' }));
      grid([[0, 0.7], [0.7, 1]].map(([a, b]) => [[from - 0.012, half * a, deck(from, 0) - 0.01], [from - 0.012, half * b, deck(from, half) + 0.072]] as P[]), () => ({ kind: 'liner', part: 'hood' }));
    } else if (which === 'dome') grid(range(-1, 1, 12).map(t => { const px = x - 0.02 + t * Math.min(0.38, (F.hood[1] - F.hood[0]) * 0.42), h = 0.055 * Math.max(0, Math.cos(t * Math.PI / 2)) ** 0.7 + 0.003; return [on(px, 0, h), on(px, 0.17, h), on(px, 0.23, h * 0.6), on(px, 0.27, -0.02)]; }), () => ({ kind, part: 'hood' }));
    else if (which === 'duct') { // hot air from the cooler comes out here
      const a = x + 0.2, b = x - 0.14, half = 0.33, ys = range(0, half, 6);
      grid([[a + 0.03, -0.004], [a - 0.03, 0.03], [a - 0.05, 0.034], [a - 0.05, 0.006]].map(([px, h]) => ys.map(y => on(px, y, h))), () => ({ kind, part: 'hood' })); grid(range(b, a - 0.05, 4).map(px => ys.map(y => on(px, y, 0.007))), () => ({ kind: 'liner', part: 'hood' }));
      for (const [y, w] of [[0.1, 0.008], [0.21, 0.008], [half, 0.022]]) grid(range(b - 0.02, a, 5).map(px => { const t = (px - b + 0.02) / (a - b + 0.02), h = 0.012 + 0.024 * t; return [on(px, y, -0.01), on(px, y, h), on(px, y + w, h), on(px, y + w, -0.01)]; }), () => ({ kind, part: 'hood' }));
      const px = F.hood[1] - 0.14, y = W * 0.5; rod(g, 0.02, on(px, y, -0.005), on(px, y, 0.012), 'metal', 'hood'); rod(g, 0.007, on(px, y, 0), on(px, y, 0.035), 'metal', 'hood');
    } else if (which === 'blower') {
      const b = deck(x, 0), top = b + 0.2; slab(x - 0.2, x + 0.16, 0, 0.15, b - 0.04, b + 0.09, 'hood', 0, 'metal'); for (let i = 0; i < 6; i++) slab(x - 0.18 + i * 0.056, x - 0.16 + i * 0.056, 0, 0.156, b, b + 0.097, 'hood', 0, 'metal');
      slab(x - 0.12, x + 0.1, 0, 0.12, b + 0.09, b + 0.12, 'hood', 0, 'plastic'); grid(range(0, 1, 4).map(t => { const px = x + 0.13 - 0.3 * t, h = 0.09 * (1 - 0.55 * t * t); return [[px, 0, b + 0.12], [px, 0.17, b + 0.12], [px, 0.18, b + 0.125 + h * 0.6], [px, 0.15, b + 0.12 + h], [px, 0, b + 0.12 + h]] as P[]; }), () => ({ kind, part: 'hood' }));
      grid([[0, 0.055], [0.058, 0.108], [0.111, 0.16]].flatMap(([y0, y1]) => [[y0, 0], [y1, 1]].map(([y]) => [[x + 0.132, y, b + 0.13], [x + 0.132, y, top - 0.005]] as P[])), i => (i % 2 ? null : { kind: 'liner', part: 'hood' }));
      pipe(g, 0.055, x + 0.16, x + 0.2, 0.06, b + 0.03, 'metal', 'hood');
    } else if (which === 'slats') { for (let i = 0; i < 7; i++) { const px = x + 0.24 - i * 0.07; grid([[px + 0.008, 0.001], [px - 0.034, 0.017], [px - 0.036, 0.001]].map(([q, h]) => range(0.12, 0.4, 3).map(y => on(q, y, h))), () => ({ kind, part: 'hood' })); }
    } else if (which === 'ram') { const from = F.hood[1] - 0.12, to = from - 0.34; grid(range(0, 1, 5).map(t => { const px = from + (to - from) * t, h = 0.06 * (1 - t) ** 0.7 + 0.003; return [on(px, 0.14, -0.01), on(px, 0.15, h), on(px, 0.3, h), on(px, 0.32, -0.01)]; }), () => ({ kind, part: 'hood' })); grid([[0.15, 0.3]].flatMap(([a, b]) => [[on(from - 0.01, a, 0), on(from - 0.01, b, 0)], [on(from - 0.01, a, 0.055), on(from - 0.01, b, 0.055)]]), () => ({ kind: 'liner', part: 'hood' }));
    } else for (let i = 0; i < 4; i++) { const px = x + 0.17 - i * 0.1; grid([[px + 0.012, 0.0], [px - 0.055, 0.026], [px - 0.058, 0.0]].map(([q, h]) => range(0.2, 0.46, 3).map(y => on(q, y, h))), () => ({ kind, part: 'hood' })); }
  }
  if (k === 'roof') {
    const mid = (R.front + R.back) / 2, half = R.halfWidth - 0.06, long = (R.front - R.back) / 2;
    if (which === 'scoop') grid(range(0, 1, 6).map(t => { const px = mid + long * 0.55 - 0.42 * t, h = 0.095 * (1 - t) ** 0.7, b = R.z + 0.002; return [[px, 0, b + h], [px, 0.12, b + h], [px, 0.15, b + h * 0.7], [px, 0.165, b - 0.02]] as P[]; }), () => ({ kind, part: 'body' }));
    if (which === 'scoop') { const px = mid + long * 0.55 - 0.012; grid([[[px, 0, R.z], [px, 0.14, R.z]], [[px, 0, R.z + 0.085], [px, 0.135, R.z + 0.08]]], () => ({ kind: 'liner', part: 'body' })); }
    if (which === 'fin') grid(range(0, 1, 7).map(t => { const px = R.back + 0.28 - 0.2 * t, h = 0.075 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.7)) ** 0.8 * (t > 0.95 ? 0.6 : 1), w = 0.028 * Math.sin(Math.PI * (0.1 + 0.8 * t)); return [[px, 0, R.z + 0.012 + h], [px, w * 0.45, R.z + 0.012 + h * 0.7], [px, w, R.z - 0.012]] as P[]; }), () => ({ kind, part: 'body' }));
    if (which === 'camp') { // things for a long way
      const z = R.z + 0.1, a = mid - long * 0.75; lightBar(g, mid + long * 0.7 + 0.03, half * 0.85, z + 0.05, 'body', 0.9);
      const wheelAt = a + 0.36, r = Math.min(0.3, long * 0.5); g.grid(range(0, 2 * Math.PI, 20).map(q => [[0.0, 0.03], [r * 0.55, 0.03], [r * 0.62, 0.13], [r * 0.95, 0.13], [r, 0.09], [r, 0.03]].map(([d, h]): P => [wheelAt + d * Math.cos(q), d * Math.sin(q), z + h])), () => ({ kind: 'plastic', part: 'body' }), false);
      for (let i = 0; i < 2; i++) { const x0 = mid + long * 0.3 - i * 0.2; if (x0 - 0.15 > wheelAt + r) slab(x0 - 0.15, x0, half - 0.36, half - 0.06, z + 0.01, z + 0.2, 'body', 0, 'metal'); }
    }
    if (which === 'rack' || which === 'camp') {
      const z = R.z + 0.1, a = mid - long * 0.75, b = mid + long * 0.7;
      rod(g, 0.013, [a, half, z], [b, half, z], 'plastic', 'body'); for (const x of range(a, b, 5)) rod(g, 0.011, [x, 0, z], [x, half, z], 'plastic', 'body');
      for (const x of [a + 0.05, b - 0.05]) rod(g, 0.013, [x, half, R.z - 0.01], [x, half, z], 'plastic', 'body');
      rod(g, 0.012, [b, 0, z + 0.05], [b, half, z + 0.05], 'plastic', 'body'); rod(g, 0.012, [b, half, z], [b, half, z + 0.05], 'plastic', 'body');
    }
    if (which === 'bar') lightBar(g, R.front - 0.1, half * 0.92, R.z + 0.035, 'body');
    if (which === 'bar') slab(R.front - 0.14, R.front - 0.11, half * 0.7, half * 0.7 + 0.03, R.z - 0.02, R.z + 0.05, 'body', 0, 'plastic');
    if (which === 'box') {
      const x0 = mid - Math.min(long * 0.9, 0.75), x1 = mid + Math.min(long * 0.9, 0.75), w = 0.34, z = R.z + 0.075;
      grid(range(0, 1, 12).map(t => { const e = Math.min(1, Math.min(t, 1 - t) * 6) ** 0.5, x = x0 + (x1 - x0) * t; return [[0, 0], [w * (0.55 + 0.45 * e), 0], [w * (0.55 + 0.45 * e), 0.1 * e], [w * 0.8 * (0.5 + 0.5 * e), 0.2 * e], [0, 0.23 * e]].map(([y, h]): P => [x, y, z + h]); }), () => ({ kind, part: 'body' }));
      for (const x of [mid - 0.35, mid + 0.35]) { rod(g, 0.014, [x, 0, z - 0.015], [x, half, z - 0.015], 'plastic', 'body'); rod(g, 0.014, [x, half, R.z - 0.02], [x, half, z - 0.015], 'plastic', 'body'); }
    }
  }
  if (k === 'front') {
    if (which === 'splitter') across(W * 0.93, y => [end(y), sill], [[0.028, 0.0], [0.028, 0.014], [-0.16, 0.03], [-0.16, 0.0]], 'frontBumper');
    if (which === 'lip') across(bow, y => [end(y), sill + 0.035 * Math.max(0, y / W - 0.6) ** 2 * 6], [[0.018, -0.012], [0.026, 0.004], [0.006, 0.055], [-0.1, 0.03], [-0.1, -0.012]], 'frontBumper');
    if (which === 'race') {
      across(bow, y => [end(y), sill - 0.012], [[0.055, 0], [0.055, 0.012], [-0.2, 0.03], [-0.2, 0]], 'frontBumper');
      for (const h of [0.14, 0.24]) grid(range(0, 1, 5).map(t => { const x = L - 0.3 + 0.22 * t, w = F.halfWidthAt(x), z = sill + h + 0.05 * (1 - t); return [[x, w - 0.03, z], [x, w + 0.036 - 0.012 * t, z + 0.004], [x, w + 0.038 - 0.012 * t, z + 0.02], [x, w + 0.034 - 0.012 * t, z + 0.02], [x, w - 0.03, z + 0.012]] as P[]; }), () => ({ kind, part: 'frontBumper' }));
      rod(g, 0.007, [L + 0.035, 0.3, sill], [L - 0.005, 0.3, sill + 0.14], 'metal', 'frontBumper');
    }
    if (which === 'skid') {
      const z = sill, x = L + 0.045; grid([[L - 0.42, z - 0.03], [L - 0.2, z - 0.03], [L + 0.02, z + 0.07], [x, z + 0.13]].map(([a, b]) => [[a, 0, b], [a, W * 0.5, b], [a - 0.02, W * 0.62, b + 0.02]] as P[]), () => ({ kind: 'metal', part: 'frontBumper' }));
      slab(L - 0.05, x, 0, W * 0.72, z + 0.13, z + 0.21, 'frontBumper', 0, 'plastic'); g.grid(range(0, 2 * Math.PI, 14).map(a => [0, 0.15].map((y): P => [L + 0.01 + 0.045 * Math.cos(a), y, z + 0.255 + 0.045 * Math.sin(a)])), () => ({ kind: 'metal', part: 'frontBumper' })); slab(L - 0.04, x + 0.012, 0.15, 0.19, z + 0.2, z + 0.31, 'frontBumper', 0, 'plastic');
      rod(g, 0.015, [x + 0.002, W * 0.5, z + 0.145], [x + 0.002, W * 0.5, z + 0.2], 'accent', 'frontBumper'); for (const y of [W * 0.55]) lamp(g, 0.05, x, y, z + 0.27, 'frontBumper');
    }
    if (which === 'bull') {
      const x = L + 0.035, low = sill + 0.1, high = belt(L - 0.1) + 0.03, y = W * 0.34;
      rod(g, 0.022, [x, 0, high], [x, y, high], 'metal', 'frontBumper'); rod(g, 0.022, [x, y, high], [x, y, low], 'metal', 'frontBumper'); rod(g, 0.022, [x, 0, (low + high) / 2], [x, y, (low + high) / 2], 'metal', 'frontBumper');
      rod(g, 0.018, [x, y, (low + high) / 2], [x - 0.09, W * 0.72, (low + high) / 2], 'metal', 'frontBumper'); rod(g, 0.022, [x, y, low], [L - 0.12, y, low - 0.02], 'metal', 'frontBumper');
    }
    if (which === 'lamps') { const z = sill + (belt(L - 0.1) - sill) * (look.split - 0.17); for (const y of [0.17, 0.36]) lamp(g, 0.068, end(y) + 0.035, y, z, 'frontBumper'); }
  }
  if (k === 'rear') {
    if (which === 'diffuser' || which === 'race') {
      const race = which === 'race', half = race ? W * 0.76 : W * 0.6, out = race ? 0.055 : 0.02, low = race ? 0.045 : 0.03, x = -L - out, rise = race ? 0.1 : 0.075;
      grid([[x, rise], [-L + 0.1, 0.03], [-L + 0.36, -0.01]].map(([a, h]) => [[a, 0, sill + h], [a, half, sill + h], [a, half + 0.02, sill + h - 0.02]] as P[]), () => ({ kind, part: 'rearBumper' }));
      for (const y of race ? [0.09, 0.27, 0.45, 0.62] : [0.14, 0.38]) if (y < half) grid([[x, rise], [-L + 0.1, 0.03], [-L + 0.36, -0.01]].map(([a, h]) => [[a, y, sill + h], [a, y, sill - low], [a, y + 0.01, sill - low], [a, y + 0.01, sill + h]] as P[]), () => ({ kind, part: 'rearBumper' }));
      if (race) across(half + 0.02, () => [x, sill + rise], [[0, 0], [0, 0.014], [0.09, 0.02], [0.09, 0]], 'rearBumper');
    }
    if (which === 'bar') { const x = -L - 0.045, a = sill + 0.12, b = sill + (belt(-L + 0.1) - sill) * 0.52, y = W * 0.6; for (const z of [a, b]) { rod(g, 0.02, [x, 0, z], [x, y, z], kind, 'rearBumper'); rod(g, 0.02, [x, y, z], [-L + 0.12, y + 0.06, z], kind, 'rearBumper'); } for (const q of [0.2, y]) rod(g, 0.016, [x, q, a], [x, q, b], kind, 'rearBumper'); }
    if (which === 'guard') { const x = -L - 0.02, z = sill + 0.1; slab(x - 0.035, x + 0.12, 0, W * 0.7, z, z + 0.05, 'rearBumper', 0, 'metal'); for (let i = 0; i < 5; i++) slab(x - 0.03, x + 0.03, 0.06 + i * 0.11, 0.12 + i * 0.11, z + 0.05, z + 0.057, 'rearBumper', 0, 'plastic'); rod(g, 0.014, [x - 0.03, W * 0.5, z - 0.05], [x - 0.03, W * 0.5, z + 0.005], 'accent', 'rearBumper'); rod(g, 0.014, [x - 0.03, W * 0.5 - 0.035, z - 0.04], [x - 0.03, W * 0.5 + 0.035, z - 0.04], 'accent', 'rearBumper'); }
  }
  if (k === 'back') {
    const B = F.base, zb = belt(B.back), at = (t: number) => ({ x: R.back + (B.back - R.back) * t, z: R.z + (zb - R.z) * t, half: R.halfWidth + (B.halfWidth - R.halfWidth) * t - 0.1 }), slats = which === 'visor' ? 1 : 6;
    for (let i = 0; i < slats; i++) { const p = at(i / 6.6 + 0.03), q = at((i + (which === 'visor' ? 1.5 : 0.8)) / 6.6 + 0.03); grid([[p.x, p.z + 0.012, p.half], [q.x - 0.012, q.z + 0.055, q.half], [q.x - 0.014, q.z + 0.047, q.half], [p.x, p.z + 0.0, p.half]].map(([x, z, h]) => range(0, h, 4).map((y): P => [x, y, z])), () => ({ kind, part: 'body' })); }
    if (which === 'louvres') { const a = at(0.02), b = at(0.93); for (const s of [0.45, 0.98]) rod(g, 0.009, [a.x, a.half * s, a.z + 0.022], [b.x, b.half * s, b.z + 0.03], 'plastic', 'body'); }
  }
  if (k === 'sides' && which === 'steps') {
    const a = axles[1] + wheel.arch + 0.08, b = axles[0] - wheel.arch - 0.08, y = W + 0.018, z = sill - 0.045; rod(g, 0.026, [a, y, z], [b, y, z], 'metal', 'body'); for (const [p, q] of [[a, -0.07], [b, 0.07]]) rod(g, 0.026, [p, y, z], [p + q * 0.2, W - 0.14, z + 0.02], 'metal', 'body');
    for (const x of range(a + 0.2, b - 0.2, 2)) rod(g, 0.018, [x, y, z], [x, W - 0.16, z + 0.03], 'plastic', 'body'); for (const x of [a + (b - a) * 0.3, a + (b - a) * 0.72]) slab(x - 0.16, x + 0.16, W - 0.02, W + 0.034, z + 0.02, z + 0.03, 'body', 0, 'plastic');
  }
  if (k === 'sides' && which === 'blades') {
    const a = axles[1] + wheel.arch + 0.04, b = axles[0] - wheel.arch - 0.04;
    grid(range(a, b, 14).map(x => { const w = F.halfWidthAt(x), t = Math.min(1, (b - x) / 0.25), up = 0.075 * Math.max(0, 1 - (x - a) / 0.22) ** 1.6; return [[w - 0.08, 0.0], [w + 0.02 + 0.024 * t, -0.012 + up], [w + 0.022 + 0.024 * t, 0.0 + up], [w - 0.02, 0.022], [w - 0.03, 0.05]].map(([y, z]): P => [x, y, sill - 0.02 + z]); }), () => ({ kind, part: 'body' }));
    grid(range(a, a + 0.2, 4).map(x => { const w = F.halfWidthAt(x) + 0.04, t = Math.min(1, (x - a) / 0.2), z = sill - 0.03 + 0.06 * (1 - t); return [[x, w, z], [x, w, z + 0.12 * (1 - t) ** 0.6 + 0.012], [x, w + 0.006, z + 0.12 * (1 - t) ** 0.6 + 0.012], [x, w + 0.006, z]] as P[]; }), () => ({ kind, part: 'body' }));
  }
  if (k === 'sides' && which === 'skirts') { // between the wheels, below the doors
    const a = axles[1] + wheel.arch + 0.05, b = axles[0] - wheel.arch - 0.05;
    grid(range(a, b, 14).map(x => { const w = F.halfWidthAt(x) - 0.012, t = Math.min(1, (x - a) / 0.12, (b - x) / 0.12); return [[w - 0.05, 0.1], [w + 0.004, 0.1], [w + 0.02 + 0.012 * t, 0.045], [w + 0.022 + 0.014 * t, -0.02], [w - 0.06, -0.025]].map(([y, z]): P => [x, y, sill + z]); }), () => ({ kind, part: 'body' }));
  }
  if (k === 'arches' && which !== 'wide') for (const axle of axles) {
    const box = which === 'box', section = box ? [[-0.004, -0.05], [-0.006, 0.044], [0.075, 0.046], [0.1, 0.03], [0.125, -0.03]] : [[-0.004, -0.05], [-0.008, 0.04], [0.006, 0.047], [0.06, 0.04], [0.088, 0.016], [0.09, -0.03]], from = -0.12;
    grid(range(from, Math.PI - from, 26).map(a => section.map(([r, o]): P => { const q = wheel.arch + r, x = axle + q * Math.cos(a) * (box ? 1 + 0.1 * Math.abs(Math.cos(a)) * (r > 0.05 ? 1 : 0) : 1); return [x, F.halfWidthAt(x) + o, Math.max(sill - 0.02, wheel.radius + q * Math.sin(a))]; })), () => ({ kind, part: 'body' }));
    if (!box) for (const a of range(0.22, Math.PI - 0.22, 8)) { const q = wheel.arch + 0.068, x = axle + q * Math.cos(a), z = wheel.radius + q * Math.sin(a), y = F.halfWidthAt(x) + 0.034; grid(range(0, 2 * Math.PI, 6).map(b => [[0.011, -0.01], [0.009, 0.008], [0, 0.009]].map(([r, o]): P => [x + r * Math.cos(b), y + o, z + r * Math.sin(b)])), () => ({ kind: 'metal', part: 'body' })); }
  }
  if (k === 'arches' && which === 'wide') for (const axle of axles) grid(range(0.02, Math.PI - 0.02, 24).map(a => [[-0.004, -0.05], [-0.006, 0.03], [0.012, 0.036], [0.05, 0.022], [0.062, -0.03]].map(([r, o]): P => { const q = wheel.arch + r, x = axle + q * Math.cos(a); return [x, F.halfWidthAt(x) + o, wheel.radius + q * Math.sin(a)]; })), () => ({ kind, part: 'body' }));
  if (k === 'flaps' && which === 'flaps') for (const axle of axles) { const x = axle - wheel.arch - 0.012; slab(x, x + 0.01, W - wheel.width - 0.06, F.halfWidthAt(x) - 0.012, Math.max(0.07, sill - 0.08), sill + 0.06, 'body', 0, 'plastic'); }
  if (k === 'flaps' && which === 'big') for (const axle of axles) { const x = axle - wheel.arch - 0.026; slab(x, x + 0.008, W - wheel.width - 0.1, F.halfWidthAt(x) + 0.02, Math.max(0.065, sill - 0.1), sill + 0.1, 'body', 0.06, kind === 'plastic' ? 'accent' : kind); }
  if (k === 'exhaust' && which === 'side') { // out below the doors, in front of the rear wheels
    const a = axles[1] + wheel.arch + 0.1, b = axles[0] - wheel.arch - 0.12, y = W - 0.006, z = sill - 0.05; rod(g, 0.03, [a, y, z], [b, y, z], 'metal', 'body'); rod(g, 0.03, [b, y, z], [b + 0.1, W - 0.2, z + 0.05], 'metal', 'body'); rod(g, 0.036, [a - 0.05, y, z], [a + 0.06, y, z], 'metal', 'body');
    for (let i = 0; i < 9; i++) { const x = a + 0.18 + i * (b - a - 0.4) / 8; slab(x, x + 0.05, y - 0.02, y + 0.036, z + 0.02, z + 0.034, 'body', 0, 'plastic'); }
    grid(ring().map(q => [0, 0.03].map((r): P => [a - 0.046, y + r * Math.cos(q), z + r * Math.sin(q)])), () => ({ kind: 'liner', part: 'body' }));
  } else if (k === 'exhaust') for (const [y, r] of ({ two: [[0.44, 0.036]], four: [[0.36, 0.036], [0.5, 0.036]], big: [[0.44, 0.058]], middle: [[0.075, 0.045]] } as Record<string, [number, number][]>)[which]) { pipe(g, r, -L - 0.022, -L + 0.2, y, sill + 0.035, 'metal', 'body'); grid(ring().map(a => [0, r - 0.002].map((q): P => [-L + 0.04, y + q * Math.cos(a), sill + 0.035 + q * Math.sin(a)])), () => ({ kind: 'liner', part: 'body' })); }
  if (k === 'grille') {
    const low = sill + (belt(L - 0.1) - sill) * Math.max(0.3, look.split - 0.3), high = sill + (belt(L - 0.1) - sill) * (look.split + (which === 'big' ? 0.12 : -0.02)), half = W * (which === 'big' ? 0.4 : 0.34), face = (y: number, z: number, h: number): P => [end(y) + h, y, z], ys = range(0, half, 6), tag = (q: string) => () => ({ kind: q, part: 'frontBumper' });
    const bar = (z: number, t: number, h: number, as: string) => across(half, y => [end(y), z], [[h, -t], [h + 0.006, 0], [h, t], [-0.02, t], [-0.02, -t]], 'frontBumper', as);
    if (which === 'line') bar(high + 0.02, 0.008, 0.012, 'light');
    else { grid([low, high].map(z => ys.map(y => face(y, z, 0.008))), tag('liner')); if (which === 'mesh') { for (const z of range(low, high, 5)) bar(z, 0.0025, 0.013, 'plastic'); for (const y of range(0, half, 11)) rod(g, 0.0026, face(y, low, 0.013), face(y, high, 0.013), 'plastic', 'frontBumper'); } else for (const z of range(low + 0.014, high - 0.014, which === 'big' ? 6 : 4)) bar(z, 0.006, 0.016, 'metal'); }
    if (which === 'big') { bar(low, 0.013, 0.022, 'metal'); bar(high, 0.013, 0.022, 'metal'); rod(g, 0.013, face(half, low, 0.012), face(half, high, 0.012), 'metal', 'frontBumper'); }
  }
  if (k === 'hold') {
    const b = F.hood[1], px = b - 0.13, y = W * 0.5; if (which === 'pins') for (const x of [px]) { rod(g, 0.021, [x, y, deck(x, y) - 0.004], [x, y, deck(x, y) + 0.006], 'metal', 'hood'); rod(g, 0.007, [x, y, deck(x, y)], [x, y, deck(x, y) + 0.034], 'metal', 'hood'); rod(g, 0.0035, [x - 0.03, y, deck(x, y) + 0.018], [x + 0.03, y, deck(x, y) + 0.018], 'accent', 'hood'); }
    else grid(range(px - 0.16, b - 0.02, 5).map(x => [y - 0.022, y + 0.022].map((q): P => [x, q, deck(x, q) + 0.008])), () => ({ kind: 'plastic', part: 'hood' })), slab(px - 0.05, px - 0.02, y - 0.03, y + 0.03, deck(px, y), deck(px, y) + 0.016, 'hood', 0, 'metal');
  }
  if (k === 'cargo') { // in the load bed
    const { from, floor, wall } = F.bed!, side = W - 0.085 - wall, rim = belt(from), put = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, as: string) => box(x0, x1, y0, y1, z0, z1, 0, as, 'body');
    if (which === 'spare') g.grid(range(0, 2 * Math.PI, 28).map(q => [[0.02, 0.1], [0.2, 0.09], [0.23, 0.2], [0.355, 0.2], [0.38, 0.15], [0.38, 0.05], [0.355, 0]].map(([d, h]): P => [from - 0.46 + d * Math.cos(q), d * Math.sin(q), floor + 0.02 + h])), () => ({ kind: 'plastic', part: 'body' }), false);
    if (which === 'cans') { put(from - 0.4, from - 0.06, 0.05, 0.22, floor, floor + 0.44, 'accent'); put(from - 0.4, from - 0.06, 0.27, 0.44, floor, floor + 0.44, 'accent'); for (const y of [0.09, 0.31]) put(from - 0.3, from - 0.16, y, y + 0.09, floor + 0.44, floor + 0.49, 'plastic'); }
    if (which === 'tools') { put(from - 0.42, from - 0.05, 0, side - 0.02, floor + 0.12, rim + 0.05, 'metal'); put(from - 0.43, from - 0.04, 0, side, rim + 0.05, rim + 0.075, 'metal'); put(from - 0.445, from - 0.43, 0.3, 0.4, rim - 0.03, rim + 0.03, 'plastic'); }
    if (which === 'crates') { put(from - 0.62, from - 0.06, 0.04, 0.6, floor, floor + 0.42, kind); for (const z of [0.03, 0.36]) put(from - 0.63, from - 0.05, 0.03, 0.61, floor + z, floor + z + 0.03, 'metal'); put(from - 1.62, from - 1.2, 0, 0.36, floor, floor + 0.3, 'accent'); put(from - 1.63, from - 1.19, 0, 0.37, floor + 0.3, floor + 0.33, 'plastic'); }
    if (which === 'hoop') { const x = from - 0.1, y = side + 0.04, z = R.z + 0.03; rod(g, 0.032, [x, 0, z], [x, y - 0.16, z], 'metal', 'body'); rod(g, 0.032, [x, y - 0.16, z], [x, y, z - 0.18], 'metal', 'body'); rod(g, 0.032, [x, y, z - 0.18], [x, y, rim - 0.01], 'metal', 'body'); rod(g, 0.028, [x - 0.02, y - 0.03, z - 0.2], [x - 0.75, y, rim], 'metal', 'body'); for (const q of [0.2, 0.46]) lamp(g, 0.075, x + 0.07, q, z + 0.1, 'body'); }
    if (which === 'cover') { const to = -L + 0.13; g.grid(range(to, from - 0.02, 12).map(x => [0, 0.5, 0.96, 1.02].map((t, i): P => [x, (F.halfWidthAt(Math.max(x, -L + 0.2)) - 0.06) * Math.min(t, 1), belt(x) + (i === 3 ? -0.02 : 0.03 - 0.012 * t)])), () => ({ kind, part: 'body' })); for (const x of [to + (from - to) / 3, to + (from - to) * 2 / 3]) put(x - 0.008, x + 0.008, 0, W - 0.14, belt(x) + 0.024, belt(x) + 0.034, 'metal'); }
  }
  if (k === 'banner') {
    const B = F.base, zb = belt(B.front), at = (t: number) => ({ x: R.front + (B.front - R.front) * t, z: R.z + (zb - R.z) * t, half: R.halfWidth + (B.halfWidth - R.halfWidth) * t - 0.07 });
    if (which === 'strip') grid([0.03, 0.2].map(at).map(p => range(0, p.half, 5).map((y): P => [p.x + 0.012, y, p.z + 0.01])), () => ({ kind: 'accent', part: 'body' })); else { const p = at(0.02); across(p.half, y => [p.x - 0.02 * (y / p.half) ** 2, p.z], [[-0.03, 0.006], [0.07, -0.002], [0.13, -0.022], [0.13, -0.028], [0.06, -0.012]], 'body'); }
  }
  if (k === 'whips') { const x = -L + 0.3, y = F.halfWidthAt(x) - 0.16, z = (gate ? R.z : belt(x)) - 0.02, at = gate ? R.back + 0.1 : x, side = gate ? R.halfWidth - 0.08 : y, tall = gate ? 0.6 : 1.1; if (which === 'two') { rod(g, 0.007, [at, side, z], [at - 0.12, side + 0.02, z + tall], 'glow', 'body'); rod(g, 0.012, [at, side, z - 0.02], [at - 0.012, side, z + 0.08], 'metal', 'body'); }
    else { const f: P = [at - 0.12, side + 0.02, z + tall]; rod(g, 0.005, [at, side, z], f, 'plastic', 'body'); grid([0.01, 1].map(t => [[f[0], f[1], f[2]], [f[0] - 0.24 * t, f[1], f[2] - 0.04], [f[0], f[1], f[2] - 0.16]] as P[]), () => ({ kind: 'accent', part: 'body' })); } }
  if (k === 'snorkel') { const B = F.base, p: P = [B.front - 0.06, B.halfWidth + 0.01, belt(B.front) + 0.03], q: P = [R.front + 0.04, R.halfWidth + 0.05, R.z - 0.02], r: P = [q[0] - 0.01, q[1], R.z + 0.1]; rod(g, 0.03, [p[0] + 0.2, p[1] + 0.02, p[2] - 0.03], p, 'plastic', 'body'); rod(g, 0.026, p, q, 'plastic', 'body'); rod(g, 0.026, q, r, 'plastic', 'body'); slab(r[0] - 0.05, r[0] + 0.07, r[1] - 0.045, r[1] + 0.045, r[2] - 0.01, r[2] + 0.075, 'body', 0, 'plastic');
    if (which === 'side') for (const m of g.meshes.values()) { const idx: number[] = []; for (let i = 0; i < m.idx.length; i += 3) if (m.idx.slice(i, i + 3).every(v => m.pos[v * 3 + 1] < 0)) idx.push(...m.idx.slice(i, i + 3)); m.idx = idx; } }
  if (k === 'hooks') for (const s of [1, -1]) { // on the right in front, on the left behind; both sides are drawn alike
    const part = s > 0 ? 'frontBumper' : 'rearBumper', y = W * 0.44, x = s * end(y), z = sill + 0.1; if (which === 'straps') { slab(Math.min(x, x + s * 0.045), Math.max(x, x + s * 0.045), y - 0.016, y + 0.016, z - 0.09, z + 0.004, part, 0, 'accent'); rod(g, 0.008, [x - s * 0.02, y, z + 0.008], [x + s * 0.03, y, z + 0.008], 'metal', part); }
    else { const c = range(0, 2 * Math.PI, 8).map((q): P => [x + s * 0.025 + 0.024 * Math.cos(q), y, z - 0.01 + 0.024 * Math.sin(q)]); for (let i = 0; i < 8; i++) rod(g, 0.0075, c[i], c[i + 1], 'accent', part); }
  }
  if (k === 'glow') { const z = sill - 0.012, y = W - 0.1; slab(axles[1] + wheel.arch + 0.05, axles[0] - wheel.arch - 0.05, y, y + 0.02, z - 0.012, z, 'body', 0, 'glow'); slab(L - 0.36, L - 0.34, 0, W * 0.55, z - 0.012, z, 'frontBumper', 0, 'glow'); slab(-L + 0.34, -L + 0.36, 0, W * 0.55, z - 0.012, z, 'rearBumper', 0, 'glow'); }
  if (k === 'roof' && which === 'aerial') rod(g, 0.004, [R.back + 0.12, R.halfWidth * 0.5, R.z - 0.01], [R.back - 0.12, R.halfWidth * 0.52, R.z + 0.5], 'plastic', 'body');
  if (k === 'roof' && which === 'sign') { const x = (R.front + R.back) / 2 + 0.12; slab(x - 0.075, x + 0.075, 0, 0.23, R.z, R.z + 0.022, 'body', 0, 'plastic'); grid([[0.066, 0.022], [0.045, 0.13], [-0.045, 0.13], [-0.066, 0.022]].map(([a, h]) => [[x + a, 0, R.z + h], [x + a, 0.21, R.z + h]] as P[]), () => ({ kind: 'light', part: 'body' })); grid([[[x + 0.066, 0.21, R.z + 0.022], [x + 0.045, 0.21, R.z + 0.13]], [[x - 0.066, 0.21, R.z + 0.022], [x - 0.045, 0.21, R.z + 0.13]]], () => ({ kind: 'light', part: 'body' })); }
  return finish(g, body, [(R.front + R.back) / 2, R.halfWidth * 0.75, R.z]);
}
/** What only the dune buggy and the prototype wear. */
function onSpecial(id: string, k: Extra, which: string, kind: string, body: BodyMesh[]): Worn[] {
  const F = formOf(id), { roof: R, belt, halfLength: L, halfWidth: W, sill } = F, g = collect(0.7), top = R.z, w = R.halfWidth, box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, as = kind, part = 'body', lean = 0) => g.box(x0, x1, y0, y1, z0, z1, lean, as, part);
  const blade = (x: number, z: number, half: number, size: number, steep = 1, part = 'body') => g.grid(range(0, half, 6).map(y => [[0.17, 0], [0.12, 0.018], [0, 0.026], [-0.12, 0.05], [-0.17, 0.08], [-0.12, 0.036], [0, 0.004], [0.17, 0]].map(([a, b]): P => [x + a * size, y, z + b * size * steep])), () => ({ kind, part }));
  if (k === 'glow') { const z = sill + 0.02, y = id === 'proto' ? 0.62 : 0.6; box(-0.6, 0.7, y, y + 0.02, z - 0.03, z - 0.015, 'glow'); box(L - 0.6, L - 0.58, 0, 0.4, z - 0.03 + (id === 'buggy' ? 0.05 : 0), z - 0.015 + (id === 'buggy' ? 0.05 : 0), 'glow'); }
  if (id === 'proto') {
    const wx = -L + 0.06, wz = 0.965; // where its own wing is
    if (which === 'gurney') box(wx - 0.292, wx - 0.284, 0, 0.9, wz + 0.13, wz + 0.2);
    if (which === 'second') { blade(wx - 0.08, wz + 0.16, 0.9, 0.62, 1.6); box(wx - 0.26, wx + 0.06, 0.9, 0.912, wz + 0.1, wz + 0.27); }
    if (which === 'dives') for (const z of [0.18, 0.29, 0.39]) g.grid(range(0, 1, 5).map(t => { const x = L - 0.42 + 0.28 * t, y = F.halfWidthAt(x) - 0.03; return [[x, y, z + 0.07 * (1 - t)], [x, y + 0.06, z + 0.075 * (1 - t)], [x, y + 0.062, z + 0.1 * (1 - t) + 0.008]] as P[]; }), () => ({ kind, part: 'frontBumper' }));
    if (which === 'pods') for (const y of [0.16, 0.33]) lamp(g, 0.06, L + 0.03, y, 0.3, 'frontBumper');
    return finish(g, body, [0, 0.4, 0.62]);
  }
  if (which === 'sprint') { const x = -0.3, z = top + 0.42; blade(x, z, 0.72, 1.9, 1.3); box(x - 0.42, x + 0.42, 0.72, 0.735, z - 0.14, z + 0.26); for (const q of [-0.22, 0.26]) rod(g, 0.013, [x + q, 0.4, top - 0.03], [x + q * 0.8, 0.44, z + 0.03], 'metal', 'body'); rod(g, 0.01, [x - 0.22, 0.4, top - 0.03], [x + 0.2, 0.44, z + 0.02], 'metal', 'body'); }
  if (k === 'roof') lightBar(g, R.back + 0.02, w * 0.9, top + 0.02, 'body');
  if (k === 'nets') {
    const at = (t: number, v: number): P => { const x = R.back + 0.05 + (R.front - R.back + 0.25 * (1 - v)) * t, y = w + 0.12 - 0.11 * v; return [x, y, belt(x) + 0.1 + (top - 0.14 - belt(x) - 0.1) * v]; };
    if (which === 'panels') g.grid(range(0, 0.9, 5).map(t => [0, 0.5].map(v => at(t, v))), () => ({ kind, part: 'body' }));
    else if (which === 'bars') { for (const v of [0.25, 0.55]) rod(g, 0.016, at(0, v), at(1, v), 'metal', 'body'); rod(g, 0.016, at(0, 0), at(0.95, 1), 'metal', 'body'); }
    else { for (const t of range(0, 1, 7)) rod(g, 0.006, at(t, 0), at(t, 1), kind, 'body'); for (const v of range(0, 1, 5)) rod(g, 0.006, at(0, v), at(1, v), kind, 'body'); }
  }
  if (k === 'whips') { const x = -1.0, y = 0.52, z = belt(x), tall = which === 'two' ? 0.95 : 1.2; if (which === 'two') { rod(g, 0.008, [x, y, z], [x - 0.12, y + 0.04, z + tall], 'glow', 'body'); rod(g, 0.013, [x, y, z - 0.02], [x - 0.01, y, z + 0.08], 'metal', 'body'); } else { g.grid([[0, 0], [1, 0]].map(([t]) => [[x - 0.14, y - 0.03, z + tall], [x - 0.14 - 0.26 * (t || 0.01), y - 0.03, z + tall - 0.03], [x - 0.14, y - 0.03, z + tall - 0.18]] as P[]), () => ({ kind: 'accent', part: 'body' })); rod(g, 0.006, [x, y, z], [x - 0.14, y - 0.03, z + tall], 'plastic', 'body'); } }
  if (k === 'cargo') {
    const x = R.back - 0.24, z = 1.24; rod(g, 0.014, [R.back, 0.42, z - 0.14], [x - 0.14, 0.36, z - 0.14], 'metal', 'body'); rod(g, 0.014, [x - 0.14, 0, z - 0.14], [x - 0.14, 0.36, z - 0.14], 'metal', 'body');
    if (which === 'spare') g.grid(range(0, 2 * Math.PI, 24).map(a => [[0.02, 0.06], [0.16, 0.05], [0.18, 0.1], [0.31, 0.1], [0.33, 0], [0.31, -0.1], [0.18, -0.1]].map(([d, h]): P => [x - 0.02 + h, d * Math.cos(a), z + 0.18 + d * Math.sin(a)])), () => ({ kind: 'plastic', part: 'body' }), false);
    if (which === 'cans') for (const y of [0.06]) { box(x - 0.13, x + 0.05, y, y + 0.26, z - 0.12, z + 0.24, 'accent'); box(x - 0.06, x - 0.02, y + 0.04, y + 0.2, z + 0.24, z + 0.28, 'plastic'); }
    if (which === 'rack') { box(x - 0.14, x + 0.12, 0, 0.36, z - 0.13, z - 0.115, 'metal'); box(x - 0.1, x + 0.08, 0.04, 0.33, z - 0.11, z + 0.08, 'metal'); rod(g, 0.013, [x, 0.02, z + 0.12], [x, 0.4, z + 0.12], 'accent', 'body'); }
  }
  void W; return finish(g, body, [0.9, 0.2, 0.95]);
}
function onTruck(k: Extra, which: string): Worn[] {
  const g = collect(2.2), top = 3.47;
  if (k === 'roof') {
    if (which === 'bar') { lightBar(g, 2.5, 0.95, top, 'cab', 1.8); g.box(2.42, 2.46, 0.6, 0.64, top - 0.16, top + 0.02, 0, 'plastic', 'cab'); }
    if (which === 'rack') { rod(g, 0.03, [1.25, 0.9, 3.8], [2.35, 0.9, 3.8], 'metal', 'cab'); for (const x of range(1.25, 2.35, 4)) rod(g, 0.022, [x, 0, 3.8], [x, 0.9, 3.8], 'metal', 'cab'); for (const x of [1.3, 2.3]) rod(g, 0.03, [x, 0.9, 3.55], [x, 0.9, 3.8], 'metal', 'cab'); }
    if (which === 'box') { rod(g, 0.055, [1.5, 0.5, 3.74], [2.4, 0.5, 3.74], 'metal', 'cab'); rod(g, 0.085, [2.3, 0.5, 3.74], [2.45, 0.5, 3.74], 'metal', 'cab'); for (const x of [1.6, 2.2]) rod(g, 0.02, [x, 0.5, 3.5], [x, 0.5, 3.74], 'metal', 'cab'); }
  }
  if (k === 'front') {
    const x = 3.31;
    if (which === 'bull') { for (const z of [1.3, 1.6, 1.88]) rod(g, 0.035, [x, 0, z], [x, 0.85, z], 'metal', 'cab'); for (const y of [0.3, 0.85]) rod(g, 0.035, [x, y, 1.25], [x, y, 1.88], 'metal', 'cab'); rod(g, 0.03, [x, 0.85, 1.4], [3.2, 0.85, 1.4], 'metal', 'cab'); }
    if (which === 'lamps') { for (const y of [0.3, 0.62]) lamp(g, 0.12, x + 0.02, y, 1.62, 'cab'); rod(g, 0.025, [x - 0.03, 0, 1.49], [x - 0.03, 0.85, 1.49], 'metal', 'cab'); }
    if (which === 'splitter') g.box(3.2, 3.3, 0, 1.15, 1.14, 1.2, 0, 'plastic', 'cab');
  }
  return finish(g, [], [0, 0, 0]);
}
