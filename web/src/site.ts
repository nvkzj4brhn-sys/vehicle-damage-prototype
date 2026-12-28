// Building on the maps: how whatever is put there stands on the ground, what is in its way, and what the physics, the picture and the traffic need of it. All three work it out from the same list.
import { build, CONCRETE, railAlong, type BondDef, type LinkDef, type PieceDef } from './breakable.ts';
import { angle, apart, BREAKABLE, breakDef, outline, points, RING, shape, type Auto, type Item, type Shape } from './center.ts';
import { levelAt } from './city.ts';
import { propsOf } from './cityprops.ts';
import { groundAt, HALF, keepIn, LANES, nearestRoad, WATER, type Land } from './land.ts';
import type { Preset } from './presets.ts';
import { roadside } from './roadside.ts';
import { sizeOf, type Build } from './structures.ts';
import type { Thing } from './traffic.ts';
import { buildYard, yardAt } from './yard.ts';

/** Where one can build, and how much there may be. The player's own car is red unless painted, so no other one is. */
export const SITES = ['drive', 'park', 'city', 'track', 'offroad', 'region'], MOST_PUT = 7, MOST_BUILT = 60, MOST_BITS = 1500;
/** Within which numbers all places lie, and which one is the nearest that is on the map. */
export const reachOf = (p: Pick<Preset, 'park' | 'region'>) => (p.region ? 3 * HALF : p.park ? HALF - 20 : 300), keepOn = (p: Pick<Preset, 'park' | 'region'>) => (x: number, y: number) => keepIn(!!p.region, p.park ? HALF - 20 : 300, x, y);
/** The ground at a place, on top of a bridge if there is one; `z`: only what is not above that height. */
export type Height = (x: number, y: number, z?: number) => number;
export function heightOf(p: Pick<Preset, 'park' | 'yard'>, land?: Land): Height {
  if (p.park && land) return land.city ? (x, y, z = 1e6) => levelAt(land, x, y, z) : (x, y) => groundAt(land.height, x, y)[0];
  return p.yard ? (x, y) => yardAt(buildYard(), x, y)[0] : () => 0;
}

/** A block that stands on uneven ground: from `bottom`, below it, to `top`. `plain`: the footing of something else. */
export interface Block { x: number; y: number; halfX: number; halfY: number; yaw: number; bottom: number; top: number; plain?: boolean }
/** A ramp from the ground at (x, y, z), `height` higher at its end; `drop`: how far below its beginning the ground lies there. */
export interface Slope { x: number; y: number; z: number; length: number; halfWidth: number; height: number; yaw: number; drop: number }
export interface Post { x: number; y: number; radius: number; bottom: number; top: number }
/** Something breakable, or a part of it, that stands by itself. */
export interface Stack { pieces: PieceDef[]; bonds: BondDef[]; links: LinkDef[] }
/** A car. `speed`, km/h: once the player is `near`, m, it drives off that fast; 0: it stays parked. `auto`: it drives by itself from the start, see `Auto`; `ring`: how wide its circle is, m. */
export interface Put { x: number; y: number; z: number; heading: number; paint: number; vehicle: string; trailer?: string; speed: number; near: number; rolls: boolean; auto?: Auto; ring: number }
/** What the traffic sees of it: at most a few metres long. `bits`: places in the list of all pieces, `dummy`: in that of the people. */
export interface Foot { x: number; y: number; z: number; hx: number; hy: number; shape: { nose: number; tail: number; side: number }; bits?: number[]; dummy?: number }
export interface Laid { blocks: Block[]; slopes: Slope[]; posts: Post[]; stacks: Stack[]; people: { x: number; y: number; z: number; yaw: number }[]; cars: Put[]; feet: Foot[] }

/** How each car is built, if they differ: what was put there stands around most of the time, so the coarser structure will do for several. `list`: what they are, `first`: the first one that was put there, `extra`: how many, `tows`: who pulls the trailers at the end of the list. */
export function buildsOf(list: string[], as: Build, detail: string, first: number, extra: number, tows: { behind: number }[] = []): Build[] | undefined {
  if (!extra) return; const plainly: Build = as === 'fine' && (detail === 'fine' || extra < 2) ? 'fine' : 'basic'; return list.map((_, k) => (k < first || (k >= first + extra && !tows[k - first - extra].behind) ? as : plainly));
}

/** How far from a road a car may stand that is to drive along it, m. */
export const TO_ROAD = 30;
/** The road beside a place, which point of it is the nearest, and which way along it is closer to `heading`. Nothing if none is near. `z`: how high the place is, for bridges. */
export function roadAt(land: Pick<Land, 'roads' | 'city'>, x: number, y: number, heading: number, z?: number): { road: number; i: number; dir: number } | undefined {
  let best = TO_ROAD * TO_ROAD, at: { road: number; i: number; dir: number } | undefined;
  land.roads.forEach((r, road) => {
    const p = r.points, n = p.length / 3, edge = r.closed ? 1 : Math.min(4, (n - 1) >> 1);
    for (let i = edge; i < n - edge; i++) { const d = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2; if (d >= best || (land.city && z !== undefined && Math.abs(p[i * 3 + 2] - z) > 3)) continue; best = d; at = { road, i, dir: r.oneway || (p[i * 3 + 3] - p[i * 3 - 3]) * Math.cos(heading) + (p[i * 3 + 4] - p[i * 3 - 2]) * Math.sin(heading) >= 0 ? 1 : -1 }; }
  });
  return at;
}
/** The first metres of the way it takes from there, for the plan. */
export function wayAlong(land: Pick<Land, 'roads' | 'city'>, x: number, y: number, heading: number, z?: number, far = 60): [number, number][] | undefined {
  const at = roadAt(land, x, y, heading, z); if (!at) return; const r = land.roads[at.road], p = r.points, n = p.length / 3, out: [number, number][] = [[x, y]], off = LANES[r.kind];
  for (let k = 5, i = at.i + 5 * at.dir; k * 2 < far; k++, i += at.dir) {
    const q = r.closed ? (i + n - 1) % (n - 1) : i, a = r.closed ? (q + n - 2) % (n - 1) : q - 1, b = q + 1; if (a < 0 || b > n - 1) break;
    const tx = (p[b * 3] - p[a * 3]) * at.dir, ty = (p[b * 3 + 1] - p[a * 3 + 1]) * at.dir, l = Math.hypot(tx, ty) || 1; out.push([p[q * 3] + off * ty / l, p[q * 3 + 1] - off * tx / l]);
  }
  return out.length > 1 ? out : undefined;
}
const LEVEL = 0.04, DEEPEST = 1.5, CHUNK = 5; // m: ground that differs less counts as level; how far anything reaches down where the ground falls away, as beside a bridge; and what the traffic looks at in one go
interface Cut { x: number; y: number; long: number; low: number; high: number }
/** Cuts something long into parts that each stand on their own bit of ground, unless this is level. It faces along `i.dir` and runs across that. `half`: of its thickness. */
function cut(i: Item, long: number, half: number, step: number, height: Height): Cut[] {
  const a = angle(i.dir), c = Math.cos(a), s = Math.sin(a), part = (from: number, to: number): Cut => {
    let low = Infinity, high = -Infinity; const n = Math.max(1, Math.ceil((to - from) / 0.5));
    for (let k = 0; k <= n; k++) for (const u of [-half, 0, half]) { const v = from + (to - from) * k / n, h = height(i.x + c * u - s * v, i.y + s * u + c * v); low = Math.min(low, h); high = Math.max(high, h); }
    const mid = (from + to) / 2; return { x: i.x - s * mid, y: i.y + c * mid, long: to - from, low: Math.max(low, high - DEEPEST), high };
  }, whole = part(-long / 2, long / 2); if (whole.high - whole.low < LEVEL) return [whole];
  const n = Math.max(1, Math.round(long / step)); return Array.from({ length: n }, (_, k) => part(long * (k / n - 0.5), long * ((k + 1) / n - 0.5)));
}
/** Puts what was built on level ground at height 0 onto the ground there. */
function raise(s: Stack, z: number): Stack {
  for (const p of s.pieces) { p.at[2] += z; p.ground = z; } for (const b of s.bonds) b.at[2] += z; for (const l of s.links) if (l.a < 0) l.onA[2] += z; return s;
}
/** Concrete barriers that follow the ground, end to end. */
function follow(i: Item, long: number, hold: number, height: Height): Stack {
  const a = angle(i.dir), c = Math.cos(a), s = Math.sin(a), n = Math.max(1, Math.round(long / CONCRETE.long)), wide = long / n, at = (v: number) => [i.x - s * v, i.y + c * v], spot = (v: number, u: number) => { const [x, y] = at(v); return height(x + c * u, y + s * u); };
  const z = Array.from({ length: n + 1 }, (_, k) => height(...at((k / n - 0.5) * long) as [number, number]));
  for (let k = 0; k < n; k++) { let up = 0; for (let q = 0; q <= 8; q++) for (const u of [-0.3, 0, 0.3]) up = Math.max(up, spot(((k + q / 8) / n - 0.5) * long, u) - z[k] - (z[k + 1] - z[k]) * q / 8); z[k] += up; z[k + 1] += up; } // no edge inside the ground
  const pieces = Array.from({ length: n }, (_, k): PieceDef => { const [x, y] = at(((k + 0.5) / n - 0.5) * long), ground = (z[k] + z[k + 1]) / 2, l = Math.hypot(wide, z[k + 1] - z[k]); return { at: [x, y, ground + CONCRETE.foot], half: [0.305, l / 2 - 0.004, 0.512], yaw: a, tilt: Math.atan2(z[k + 1] - z[k], wide), ground, mass: CONCRETE.perMetre * l, stuff: 'brick', shape: 'concrete', ends: (k ? 0 : 1) + (k < n - 1 ? 0 : 2) }; });
  return { pieces, bonds: [], links: Array.from({ length: n - 1 }, (_, k) => ({ a: k, b: k + 1, onA: [0, pieces[k].half[1] + 0.004, 0], onB: [0, -pieces[k + 1].half[1] - 0.004, 0], stiff: 1.5e6, yield: 1.5e5 * hold, snap: 0.6, strength: 6e5 * hold, along: 0 })) };
}

/** Where everything stands, and how. */
export function lay(items: Item[], height: Height): Laid {
  const out: Laid = { blocks: [], slopes: [], posts: [], stacks: [], people: [], cars: [], feet: [] }; let bits = 0;
  const foot = (x: number, y: number, z: number, yaw: number, a: number, b: number, more: Partial<Foot> = {}) => { // in parts, as drivers only see the middle of anything
    const n = Math.max(1, Math.ceil(b * 2 / CHUNK)); for (let k = 0; k < n; k++) { const v = b * ((2 * k + 1) / n - 1); out.feet.push({ x: x - Math.sin(yaw) * v, y: y + Math.cos(yaw) * v, z, hx: Math.cos(yaw), hy: Math.sin(yaw), shape: { nose: a, tail: a, side: b / n }, ...more }); }
  };
  const stack = (s: Stack, yaw: number) => {
    out.stacks.push(s); const c = Math.cos(yaw), n = Math.sin(yaw), [x, y] = s.pieces[0].at, parts = new Map<number, number[]>(), along = s.pieces.map(p => (p.at[1] - y) * c - (p.at[0] - x) * n), first = Math.min(...along);
    s.pieces.forEach((_, k) => { const at = Math.floor((along[k] - first) / CHUNK), l = parts.get(at); if (l) l.push(k); else parts.set(at, [k]); });
    for (const list of parts.values()) {
      const span = (f: (k: number) => number, h: (k: number) => number) => [Math.min(...list.map(k => f(k) - h(k))), Math.max(...list.map(k => f(k) + h(k)))], [v0, v1] = span(k => along[k], k => s.pieces[k].half[1]), [u0, u1] = span(k => (s.pieces[k].at[0] - x) * c + (s.pieces[k].at[1] - y) * n, k => s.pieces[k].half[0]), u = (u0 + u1) / 2, v = (v0 + v1) / 2;
      out.feet.push({ x: x + c * u - n * v, y: y + n * u + c * v, z: s.pieces[list[0]].ground ?? 0, hx: c, hy: n, shape: { nose: (u1 - u0) / 2, tail: (u1 - u0) / 2, side: (v1 - v0) / 2 }, bits: list.map(k => k + bits) });
    }
    bits += s.pieces.length;
  };
  for (const i of items) {
    const yaw = angle(i.dir), c = Math.cos(yaw), s = Math.sin(yaw);
    if (i.kind === 'wall' || i.kind === 'barrier') for (const p of cut(i, i.long!, i.wide! / 2, 2, height)) { const b = { x: p.x, y: p.y, halfX: i.wide! / 2, halfY: p.long / 2, yaw, bottom: p.low - 0.4, top: (p.low + p.high) / 2 + i.high! }; out.blocks.push(b); foot(b.x, b.y, p.low, yaw, b.halfX, b.halfY); }
    else if (i.kind === 'pole') { const z = height(i.x, i.y), r = i.wide! / 200; out.posts.push({ x: i.x, y: i.y, radius: r, bottom: z - 0.5, top: z + 3 }); foot(i.x, i.y, z, 0, r, r); }
    else if (i.kind === 'ramp') { // it begins at the ground, and ends as high above it as it says
      const x = i.x - i.long! / 2 * c, y = i.y - i.long! / 2 * s, w = i.wide! / 2, z = Math.min(...[-w, 0, w].map(v => height(x - s * v, y + c * v))), end = height(i.x + i.long! / 2 * c, i.y + i.long! / 2 * s), high = Math.max(0.05, end + i.high! - z);
      out.slopes.push({ x, y, z, length: i.long!, halfWidth: w, height: high, yaw, drop: Math.max(0, Math.min(DEEPEST, z - end)) + 0.4 }); foot(i.x, i.y, z, yaw, i.long! / 2, w);
    } else if (i.kind === 'dummy') { const z = Math.max(...[[0, 0], [0.12, 0.12], [-0.12, 0.12], [0.12, -0.12], [-0.12, -0.12]].map(([u, v]) => height(i.x + u, i.y + v))); foot(i.x, i.y, z, yaw, 0.25, 0.3, { dummy: out.people.length }); out.people.push({ x: i.x, y: i.y, z, yaw }); }
    else if (i.kind === 'car') { if (!i.me) out.cars.push({ x: i.x, y: i.y, z: height(i.x, i.y), heading: points(i), paint: i.paint!, vehicle: i.vehicle ?? 'sedan', trailer: i.trailer, speed: i.speed ?? 0, near: i.near ?? 40, rolls: !!i.rolls, auto: i.speed ? i.auto : undefined, ring: i.ring ?? RING }); }
    else if (BREAKABLE.includes(i.kind)) {
      const o = shape(i), d = breakDef(i), half = i.kind === 'rail' ? 0.12 : i.kind === 'light' ? 0.02 : o.a, all = cut(i, o.b * 2, half, { bricks: 2.5, fence: 2, crates: 0.7 }[i.kind as string] ?? 1e9, height), [one] = all, level = one.high - one.low < LEVEL && all.length === 1;
      if (level || i.kind === 'barrel' || i.kind === 'light') stack(raise(build(d), one.high), yaw);
      else if (i.kind === 'rail') { const n = Math.max(2, Math.round(d.long / 2)) * 2; stack(railAlong(Array.from({ length: n + 1 }, (_, k) => { const v = (k / n - 0.5) * d.long, x = i.x - s * v, y = i.y + c * v; return [x, y, height(x, y)]; }), height, d.hold), yaw); }
      else if (i.kind === 'concrete') stack(follow(i, d.long, d.hold, height), yaw);
      else for (const p of all) {
        stack(raise(build({ ...d, x: p.x, y: p.y, long: p.long }), p.high), yaw);
        if (i.kind === 'bricks' && p.high - p.low >= LEVEL) out.blocks.push({ x: p.x, y: p.y, halfX: half + 0.03, halfY: p.long / 2, yaw, bottom: p.low - 0.3, top: p.high, plain: true });
      }
    }
  }
  return out;
}

/** What drivers see of it: circles, as of everything else. */
export const thingsOf = (laid: Laid): Thing[] => laid.feet.map((f, k) => {
  const { nose, side } = f.shape, n = Math.max(1, Math.ceil(nose / Math.max(side, 0.5))), rings = Array.from({ length: n }, (_, i) => nose * ((2 * i + 1) / n - 1));
  return { x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, hx: f.hx, hy: f.hy, shape: { ...f.shape, front: 0, rear: 0, track: 1, radius: 0.3, rings }, id: -100 - k };
});
/** Where a car of the traffic must not appear. */
export const spotsOf = (laid: Laid): { x: number; y: number }[] => [...laid.feet, ...laid.cars, ...laid.cars.filter(c => c.trailer).map(c => ({ x: c.x - 6 * Math.cos(c.heading), y: c.y - 6 * Math.sin(c.heading) }))];

// --- What is there already ---------------------------------------------------------------------------------------------
/** x, y, half sizes along and across (0: round), yaw, from which to which height, and what it is: a place in `WHAT`. */
export const EACH_TAKEN = 8, WHAT = ['a building or a wall', 'a tree or a rock', 'something beside the road', 'the lake', 'another car', 'a parked car'];
/** Everything on a map that a car cannot stand in. `trees`: three numbers each, x, y and radius; `parked`: another car stands there from the beginning. */
export function takenOn(land: Land, trees: Float32Array, parked = false): Float32Array {
  const out: number[] = [], put = (x: number, y: number, a: number, b: number, yaw: number, low: number, high: number, what: number) => { out.push(x, y, a, b, yaw, low, high, what); };
  for (const b of [...land.buildings, ...land.walls]) put(b.x, b.y, b.halfX, b.halfY, b.yaw, b.base - 3, b.base + b.height, 0);
  for (const b of land.city?.solids ?? []) put(b.x, b.y, b.hx, b.hy, b.yaw, b.bottom, b.top, 0);
  for (let q = 0; q < trees.length; q += 3) if (trees[q + 2] > 0) put(trees[q], trees[q + 1], trees[q + 2], 0, 0, -1e4, 1e4, 1);
  const fixed = (l: Land) => (l.city ? propsOf(l) : l.race ? [] : roadside(l).fixtures); for (const { land: l, dx, dy } of land.areas ?? []) for (const b of [...l.buildings, ...l.walls]) put(b.x + dx, b.y + dy, b.halfX, b.halfY, b.yaw, b.base - 3, b.base + b.height, 0);
  for (const f of land.areas ? [...fixed(land), ...roadside(land).fixtures] : fixed(land)) for (const p of f.pieces) { const ground = p.ground ?? groundAt(land.height, p.at[0], p.at[1])[0]; if (p.at[2] - p.half[2] < ground + 2.4) put(p.at[0], p.at[1], p.half[0], p.round ? 0 : p.half[1], p.yaw, p.at[2] - p.half[2], p.at[2] + p.half[2], 2); }
  if (parked) { const { x, y, heading } = land.parked, s = shape({ kind: 'car', x, y, dir: 90 - heading * 180 / Math.PI }), z = groundAt(land.height, x, y)[0]; put(s.x, s.y, s.a, s.b, s.yaw, z - 1, z + 2, 4); }
  return Float32Array.from(out);
}
const CELL = 12;
export class Taken {
  private cells = new Map<number, number[]>(); private all: Float32Array; private wet: boolean | 'outside';
  constructor(all: Float32Array, lake: boolean | 'outside' = false) { // outside: only beyond the city
    this.all = all; this.wet = lake; for (let o = 0; o < all.length; o += EACH_TAKEN) { const r = Math.hypot(all[o + 2], all[o + 3]); for (let i = Math.floor((all[o] - r) / CELL); i <= Math.floor((all[o] + r) / CELL); i++) for (let j = Math.floor((all[o + 1] - r) / CELL); j <= Math.floor((all[o + 1] + r) / CELL); j++) { const k = i * 65536 + j, l = this.cells.get(k); if (l) l.push(o); else this.cells.set(k, [o]); } }
  }
  /** What a car or whoever stands there at height `z` would stick in, if anything: a place in `WHAT`. */
  at(s: Shape, z: number): number | undefined {
    if (this.wet && z < WATER - 0.25 && (this.wet !== 'outside' || s.x > HALF || s.y < -HALF)) return 3; const r = Math.hypot(s.a, s.b), { all } = this;
    for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++) for (let j = Math.floor((s.y - r) / CELL); j <= Math.floor((s.y + r) / CELL); j++) for (const o of this.cells.get(i * 65536 + j) ?? [])
      if (all[o + 5] < z + 1.6 && all[o + 6] > z + 0.25 && apart(s, { x: all[o], y: all[o + 1], a: all[o + 2], b: all[o + 3] || all[o + 2], yaw: all[o + 4], round: !all[o + 3] }) < 0.05) return all[o + 7];
  }
}
/** The things of the free drive, in the same form. */
export function takenBy(p: Preset): Float32Array {
  const out: number[] = []; for (const b of p.boxes) out.push(b.x, b.y, b.halfX, b.halfY, b.yaw, -1, b.height, 0); for (const o of p.poles) out.push(o.x, o.y, o.radius, 0, 0, -1, 3, 0);
  for (const r of p.ramps ?? []) out.push(r.x + r.length / 2 * Math.cos(r.yaw), r.y + r.length / 2 * Math.sin(r.yaw), r.length / 2, r.halfWidth, r.yaw, -1, 2, 0);
  for (const d of p.breakables ?? []) for (const q of build(d).pieces) out.push(q.at[0], q.at[1], q.half[0], q.round ? 0 : q.half[1], q.yaw, q.at[2] - q.half[2], q.at[2] + q.half[2], 0);
  if (p.other) { const s = shape({ kind: 'car', x: p.other.x, y: p.other.y, dir: 90 - p.other.heading * 180 / Math.PI }); out.push(s.x, s.y, s.a, s.b, s.yaw, -1, 2, 4); }
  return Float32Array.from(out);
}

/** The parking spaces that something has been put on, of a list of x, y, z and yaw: nobody is parked there then. */
export function spaces(stalls: Float32Array, items: Item[]): number[] {
  const out: number[] = [], all = items.flatMap(outline); if (!all.length) return out;
  for (let k = 0; k * 4 < stalls.length; k++) { const [x, y, , yaw] = stalls.subarray(k * 4, k * 4 + 4), s: Shape = { x, y, a: 2.6, b: 1.05, yaw, round: false }; if (all.some(o => Math.hypot(o.x - x, o.y - y) < Math.hypot(o.a, o.b) + 3 && apart(s, o) < 0.1)) out.push(k); }
  return out;
}
/** The same where there are no roads: the nearest free spot. `taken`: what is there anyway. */
export function clearSpot(at: { x: number; y: number; heading: number; z?: number }, items: Item[], taken: Taken, height: Height, vehicle: string, trailer?: string) {
  const all = items.filter(i => !i.me).flatMap(outline), free = (x: number, y: number) => outline({ kind: 'car', x, y, dir: 90 - at.heading * 180 / Math.PI, vehicle, trailer }).every(s => taken.at(s, height(s.x, s.y)) === undefined && all.every(o => Math.hypot(o.x - s.x, o.y - s.y) > Math.hypot(o.a, o.b) + Math.hypot(s.a, s.b) + 0.6 || apart(s, o) > 0.6));
  for (let k = 0; k < 200; k++) { const r = 1.3 * Math.sqrt(k), a = at.heading + Math.PI / 2 + k * 2.4, x = at.x + r * Math.cos(a), y = at.y + r * Math.sin(a); if (free(x, y)) return k ? { ...at, x, y } : at; }
  return at;
}
/** A place on the road for the repaired car, as near as possible to where it would go, but not on top of anything that was put there. */
export function clearRoad(land: Land, at: { x: number; y: number; heading: number; z?: number }, items: Item[], vehicle: string, trailer?: string) {
  const all = items.filter(i => !i.me).flatMap(outline), long = sizeOf(vehicle).long, z0 = at.z;
  for (let k = 0; k < 40; k++) { // first here, then by turns behind and ahead, farther each time
    const d = Math.ceil(k / 2) * 4 * (k % 2 ? -1 : 1), p = k ? nearestRoad(land, at.x + d * Math.cos(at.heading), at.y + d * Math.sin(at.heading), at.heading, z0) : at;
    const me: Item = { kind: 'car', x: p.x, y: p.y, dir: 90 - p.heading * 180 / Math.PI, vehicle, trailer }; if (outline(me).every(s => all.every(o => Math.hypot(o.x - s.x, o.y - s.y) > Math.hypot(o.a, o.b) + long || apart(s, o) > 0.6))) return p;
  }
  return at;
}
