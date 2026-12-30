// The car trailer: how it stands to be loaded, whether a car is on it as it should be, and how that car rides along. No graphics here.
// To be loaded, the player's own car and the trailer stand still like walls, and the car that is to go onto it is driven up the ramps. After that the car is part of the load:
// its weight lies on the trailer's floor, and its picture moves with it.
import { behind, hanging, hitchOf } from './hitch.ts';
import { shapeOn, type Kept } from './kept.ts';
import { stand, type CarFile, type Place } from './sim.ts';
import type { Block, Height, Slope } from './site.ts';
import { buildsOf } from './garage/index.ts';
import { carOf, CARRIER, sizeOf } from './structures.ts';
import type { Load } from './payload.ts';

/** A place and three directions: something that is at (x, y, z) in the trailer's own numbers is at `o + x X + y Y + z Z`. */
export interface Frame { o: number[]; X: number[]; Y: number[]; Z: number[] }
/** What stands there while a car is driven onto the trailer. `car`, `trailer`: where all their nodes are. `foot`: where the ramps begin, and `start`: where the car that is to be loaded waits. */
export interface Rig { car: number[][]; trailer: number[][]; frame: Frame; slopes: Slope[]; blocks: Block[]; start: Place }
/** A car on the trailer: which one, in which color, and where its nodes are in the trailer's numbers. */
export interface Rider { vehicle: string; color?: string; pos: Float32Array }
/** How long the ramps are: shorter ones are so steep that a low car gets stuck where they meet the floor. */
export const RAMP = 7.5;
const SIDE = 0.12, BEFORE = 5.2;
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

/** Three corners of its floor, by which one sees how it lies: the two at the back, and the two in front as one. */
let corners: { back: number[]; front: number[]; z: number; x: [number, number] } | undefined;
function cornersOf(file: CarFile) {
  if (corners) return corners; const top = Math.max(...file.nodes.filter(n => n.part === 'body' && Math.abs(n.pos[1]) > 0.9 && Math.abs(n.pos[0]) > 2).map(n => n.pos[2])), at = file.nodes.map((n, i) => ({ i, p: n.pos })).filter(({ p }) => Math.abs(p[2] - top) < 0.005 && Math.abs(p[1]) > 0.9), low = Math.min(...at.map(a => a.p[0])), high = Math.max(...at.map(a => a.p[0])), of = (x: number) => at.filter(a => Math.abs(a.p[0] - x) < 0.01).sort((a, b) => a.p[1] - b.p[1]).map(a => a.i);
  return (corners = { back: of(low), front: of(high), z: top, x: [low, high] });
}
/** How the trailer lies. `at`: xyz of one of its nodes after the other. */
export function frameOf(at: ArrayLike<number>, file = carOf(CARRIER.id, 'fine')): Frame {
  const { back, front, z, x: [low, high] } = cornersOf(file), P = (i: number) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]], mid = (l: number[]) => { const [a, b] = l.map(P); return a.map((v, k) => (v + b[k]) / 2); }, a = mid(back), b = mid(front), [r, l] = back.map(P);
  const X = unit(b.map((v, k) => v - a[k])), Z = unit(cross(X, l.map((v, k) => v - r[k]))), Y = cross(Z, X), u = -low / (high - low); return { o: a.map((v, k) => v + (b[k] - v) * u - Z[k] * z), X, Y, Z };
}
const put = (f: Frame, x: number, y: number, z: number) => f.o.map((v, k) => v + f.X[k] * x + f.Y[k] * y + f.Z[k] * z);
const within = (f: Frame, p: ArrayLike<number>, i = 0) => { const d = [p[i] - f.o[0], p[i + 1] - f.o[1], p[i + 2] - f.o[2]]; return [f.X, f.Y, f.Z].map(a => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]); };

/** What a car drives over on a trailer that lies like this, and where it waits before that. */
function deckOf(frame: Frame, ground: (x: number, y: number) => number): Pick<Rig, 'slopes' | 'blocks' | 'start'> {
  const yaw = Math.atan2(frame.X[1], frame.X[0]), D = CARRIER.floor, from = put(frame, CARRIER.back, 0, D), foot = put(frame, CARRIER.back - RAMP, 0, D), low = ground(foot[0], foot[1]) - 0.02, slope = (a: number[], b: number[], half: number, drop: number): Slope => ({ x: a[0], y: a[1], z: a[2], length: Math.hypot(b[0] - a[0], b[1] - a[1]), halfWidth: half, height: b[2] - a[2], yaw: Math.atan2(b[1] - a[1], b[0] - a[0]), drop });
  const block = (x: number, y: number, halfX: number, halfY: number, over: number): Block => { const p = put(frame, x, y, D); return { x: p[0], y: p[1], halfX, halfY, yaw, bottom: p[2] - 0.9, top: p[2] + over }; }, start = put(frame, CARRIER.back - RAMP - BEFORE - 2.2, 0, 0);
  return { start: { x: start[0], y: start[1], heading: yaw, z: ground(start[0], start[1]) },
    slopes: [slope([foot[0], foot[1], low], from, 1.05, 0.6)], // the floor in short pieces, each level: a ramp of the physics has no rear end, whatever is below its plane counts as inside
    blocks: [...Array.from({ length: 10 }, (_, k) => block(-2.25 + k * 0.5, 0, 0.26, 1.06, 0)), ...[1, -1].map(q => block(0, q * 1.08, 2.5, 0.04, SIDE)), block(2.44, 0, 0.05, 1.06, 0.17)] }; // for the tires, below the bumpers
}
/** A car that stands there like a wall. */
function parked(car: CarFile, at: Place, ground: (x: number, y: number) => number): Block {
  const xs = car.nodes.map(n => n.pos[0]), a = Math.min(...xs), b = Math.max(...xs), c = Math.cos(at.heading), s = Math.sin(at.heading), z = ground(at.x, at.y), tall = Math.max(...car.nodes.map(n => n.pos[2])); return { x: at.x + c * (a + b) / 2, y: at.y + s * (a + b) / 2, halfX: (b - a) / 2, halfY: 0.9, yaw: at.heading, bottom: z - 0.5, top: z + tall };
}
/** The player's car at `at` with the trailer behind it, ready to be loaded. */
export function rigOf(car: CarFile, height: Height, at: Place): Rig {
  const file = carOf(CARRIER.id, 'fine'), own = stand(car, height, at), ground = (x: number, y: number) => height(x, y, (at.z ?? 1e6) + 1), trailer = behind(car, own, file, ground), frame = frameOf(trailer.flat(), file), deck = deckOf(frame, ground);
  return { car: own, trailer, frame, ...deck, blocks: [...deck.blocks, parked(car, at, ground)] };
}
/** Whether a car stands on the trailer with all four wheels, and what is still missing. `pos`: xyz of its nodes, from `first` on. */
export function onto(rig: Pick<Rig, 'frame'>, file: CarFile, pos: ArrayLike<number>, first = 0): { on: boolean; says: string } {
  const at = new Map(file.nodes.map((n, i) => [n.id, i])), hubs = file.wheels.slice(0, 4).map(w => { const [a, b] = [w.left, w.right].map(id => within(rig.frame, pos, (first + at.get(id)!) * 3)); return a.map((v, k) => (v + b[k]) / 2); }), up = hubs.filter(([x, y, z]) => x > CARRIER.back + 0.05 && x < 2.6 && Math.abs(y) < 1.06 && z > CARRIER.floor + 0.1).length;
  return { on: up === hubs.length, says: up === hubs.length ? 'All four wheels are on it' : up ? 'Go on until all four wheels are on it' : 'Drive up the ramps, slowly and straight' };
}
/** The car as it stands there now, to ride along. */
export function riderOf(rig: Pick<Rig, 'frame'>, file: CarFile, vehicle: string, color: string | undefined, pos: ArrayLike<number>, first = 0): Rider {
  const out = new Float32Array(file.nodes.length * 3); for (let i = 0; i < file.nodes.length; i++) out.set(within(rig.frame, pos, (first + i) * 3), i * 3); return { vehicle, color, pos: out };
}
/** Where its nodes are in the world, on a trailer that lies like this. */
export function carried(f: Frame, r: Rider, out: Float32Array): Float32Array {
  for (let i = 0; i < r.pos.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = f.o[k] + f.X[k] * r.pos[i] + f.Y[k] * r.pos[i + 1] + f.Z[k] * r.pos[i + 2]; return out;
}
/** What it weighs on the trailer, for the physics. */
export function weightOf(file: CarFile, r: Rider): Load {
  let kg = 0, x = 0; file.nodes.forEach((n, i) => { kg += n.mass; x += n.mass * r.pos[i * 3]; }); return { kg: Math.min(CARRIER.most, kg), at: [Math.max(-0.6, Math.min(0.4, x / kg)), 0, CARRIER.floor + 0.35], wide: 1.4 };
}

// --- Trailers that stand somewhere by themselves -----------------------------------------------------------------------------------
/** One that has been unhitched. `at`: the middle of its box, and where it points. Of the car trailer also: whether its ramps are down, the car on it, and the one that has pulled it and still stands in front. */
export interface Stood { kind: string; at: Place; open?: boolean; load?: Rider; front?: { vehicle: string; color?: string; at: Place } }
/** What is put on the map: trailers that stand there, and, while a customer's car is driven onto the player's car trailer, the car in front of that. */
export interface Stage { trailers: Stood[]; load?: { vehicle: string; color?: string; at: Place } }
/** Something that stands still: where all its nodes are. */
export interface Still { vehicle: string; color?: string; pos: Float32Array }
/** Where the coupling of a trailer is that stands somewhere. */
export function couplingOf({ kind, at }: Pick<Stood, 'kind' | 'at'>): { x: number; y: number } { const x = carOf(kind, 'fine').trailer!.at[0]; return { x: at.x + x * Math.cos(at.heading), y: at.y + x * Math.sin(at.heading) }; }
/** Where a car has to stand so that this trailer hangs on it. */
export function before(car: CarFile, t: Pick<Stood, 'kind' | 'at'>): Place { const p = couplingOf(t), x = hitchOf(car).at[0], h = t.at.heading; return { x: p.x - x * Math.cos(h), y: p.y - x * Math.sin(h), heading: h, z: t.at.z }; }
function stood({ kind, at }: Pick<Stood, 'kind' | 'at'>, height: Height): number[][] {
  const file = carOf(kind, 'fine'), h = file.trailer!.at, ground = (x: number, y: number) => height(x, y, (at.z ?? 1e6) + 1), p = couplingOf({ kind, at }); return hanging(file, [p.x, p.y, ground(p.x, p.y) + h[2]], at.heading, ground);
}
/** The car trailer where it stands, with its ramps down. `level`: whether the ground behind it lets the ramps lie as they should. */
export function openRig(t: Pick<Stood, 'kind' | 'at'>, height: Height): Pick<Rig, 'frame' | 'slopes' | 'blocks' | 'start'> & { level: boolean } {
  const frame = frameOf(stood(t, height).flat()), deck = deckOf(frame, (x, y) => height(x, y, (t.at.z ?? 1e6) + 1)), up = deck.slopes[0].height; return { frame, ...deck, level: up > 0.05 && up < 1.5 };
}
/** A car as it stands on the trailer when nobody has driven it there: in the middle, whole or with this harm. */
export function restOn(vehicle: string, color?: string, harm?: Kept): Rider {
  const file = carOf(vehicle, 'fine'), had = harm && buildsOf(vehicle).map(b => carOf(vehicle, b)).find(c => c.nodes.length * 3 === harm.off.length), bent = had && harm && shapeOn(had, harm, file), x = file.wheels.slice(0, 4).reduce((s, w) => s + file.nodes.find(n => n.id === w.left)!.pos[0] / 4, 0), pos = new Float32Array(file.nodes.length * 3); file.nodes.forEach((n, i) => { const p = bent ? bent.subarray(i * 3, i * 3 + 3) : n.pos; pos.set([p[0] - x, p[1], p[2] + CARRIER.floor], i * 3); }); return { vehicle, color, pos };
}
/** A rider of a coarser build, in the finest one: that is what is drawn on a trailer. */
export function finerOf(file: CarFile, r: Rider): Float32Array { return shapeOn(file, { form: '', off: Float32Array.from(file.nodes.flatMap((n, i) => n.pos.map((v, k) => r.pos[i * 3 + k] - v))), harm: new Float32Array((file.beams.length + file.struts.length + 200) * 2) }, carOf(r.vehicle, 'fine')); }
/** The places of its nodes as text, to the millimeter, and back. */
export function inText(pos: Float32Array): string { const b = new Uint8Array(Int16Array.from(pos, v => Math.max(-32000, Math.min(32000, Math.round(v * 1000)))).buffer); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); }
export function outOf(text: string, vehicle: string): Float32Array | undefined { try { const s = atob(text), b = Uint8Array.from(s, c => c.charCodeAt(0)); if (b.length !== carOf(vehicle, 'fine').nodes.length * 6) return; return Float32Array.from(new Int16Array(b.buffer), v => v / 1000); } catch { return; } }
/** All of it: for the picture `stills`, for the physics `slopes` and `blocks`, and for the traffic `feet`, each with half its length and width. */
export function staged(stage: Stage, height: Height): { stills: Still[]; slopes: Slope[]; blocks: Block[]; feet: { x: number; y: number; z: number; heading: number; long: number; wide: number }[]; rig?: Rig } {
  const stills: Still[] = [], blocks: Block[] = [], slopes: Slope[] = [], feet: ReturnType<typeof staged>['feet'] = [], flat = (p: number[][]) => Float32Array.from(p.flat());
  for (const t of [...stage.trailers].sort((a, b) => +!!b.open - +!!a.open)) {
    const file = carOf(t.kind, 'fine'), pos = stood(t, height), xs = file.nodes.map(n => n.pos[0]), zs = pos.map(p => p[2]), b = Math.max(...xs), { long, wide } = sizeOf(t.kind), low = Math.min(...zs), { x, y, heading } = t.at, c = Math.cos(heading), s = Math.sin(heading), ground = (x: number, y: number) => height(x, y, (t.at.z ?? 1e6) + 1);
    stills.push({ vehicle: t.kind, pos: flat(pos) }); if (t.open) { const deck = deckOf(frameOf(pos.flat(), file), ground); slopes.push(...deck.slopes); blocks.push(...deck.blocks); } else blocks.push({ x, y, halfX: long / 2, halfY: wide / 2, yaw: heading, bottom: low - 0.4, top: Math.max(...zs) });
    blocks.push({ x: x + c * (long / 2 + b) / 2, y: y + s * (long / 2 + b) / 2, halfX: (b - long / 2) / 2, halfY: 0.25, yaw: heading, bottom: low - 0.4, top: low + (t.open ? 0.35 : 0.6) }); feet.push({ x: x + c * (b - long / 2) / 2, y: y + s * (b - long / 2) / 2, z: low, heading, long: (long / 2 + b) / 2, wide: wide / 2 });
    if (t.load) { const on = carried(frameOf(pos.flat(), file), t.load, new Float32Array(t.load.pos.length)), size = sizeOf(t.load.vehicle), top = Math.max(...Array.from(on).filter((_, i) => i % 3 === 2)); stills.push({ vehicle: t.load.vehicle, color: t.load.color, pos: on }); blocks.push({ x, y, halfX: size.long / 2, halfY: 0.85, yaw: heading, bottom: low, top }); }
    if (t.front) { const f = carOf(t.front.vehicle, 'fine'), p = stand(f, height, t.front.at); stills.push({ vehicle: t.front.vehicle, color: t.front.color, pos: flat(p) }); blocks.push(parked(f, t.front.at, (x, y) => height(x, y, (t.front!.at.z ?? 1e6) + 1))); feet.push({ x: t.front.at.x, y: t.front.at.y, z: p[0][2] - 0.4, heading: t.front.at.heading, long: 2.4, wide: 0.95 }); }
  }
  if (!stage.load) return { stills, blocks, slopes, feet }; const { vehicle, color, at } = stage.load, rig = rigOf(carOf(vehicle, 'fine'), height, at), yaw = Math.atan2(rig.frame.X[1], rig.frame.X[0]);
  stills.unshift({ vehicle, color, pos: flat(rig.car) }, { vehicle: CARRIER.id, pos: flat(rig.trailer) }); feet.push({ x: at.x, y: at.y, z: rig.car[0][2] - 0.4, heading: at.heading, long: 2.4, wide: 0.95 }, { x: rig.frame.o[0], y: rig.frame.o[1], z: rig.frame.o[2], heading: yaw, long: 2.6, wide: 1.2 });
  return { stills, blocks: [...blocks, ...rig.blocks], slopes: [...slopes, ...rig.slopes], feet, rig };
}
