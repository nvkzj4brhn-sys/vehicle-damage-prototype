// What stands in the city: buildings, parking lots, houses with their drives, trees, and everything along the streets.
// Only places and sizes; how it looks is in cityview.ts and cityprops.ts. The same on every run.
import { heightOf, layOut, spot, type CarPark } from './carpark.ts';
import { sightAt, type Hull, type Shape, type Sight } from './citysights.ts';
import { BIRCH, OAK, PINE, SPRUCE } from './land.ts';
import { BED, BRIDGE, CURB, place, type Plan, RAIL_Y, RAMP_HALF, RING_HALF, Squares, TRACKS, type Block } from './cityplan.ts';

/** How a wall looks. The numbers are known to the shader in cityview.ts. */
export const LOOK = { glass: 0, office: 1, brick: 2, plaster: 3, hall: 4, garage: 5, plain: 6, house: 7, siding: 8, store: 9, container: 10, unit: 11, stone: 12 };
/** A box of a building. `z`: the ground it stands on, `low`: where it starts above that, `h`: its top above that. `shop`: with shop windows on the ground floor. */
export interface Part { x: number; y: number; z: number; hx: number; hy: number; low: number; h: number; yaw: number; look: number; color: string; seed: number; shop: boolean; solid: boolean; hollow?: boolean } // hollow: a parking garage, see carpark.ts
/** A roof with two slopes; its ridge runs along its x. `z`: its foot. */
export interface Roof { x: number; y: number; z: number; hx: number; hy: number; h: number; yaw: number; color: string }
export interface Round { x: number; y: number; z: number; r: number; h: number; color: string; low: number; solid: boolean }
/** What the ground is made of. Known to the shader too. */
export const GROUND = { road: 0, joint: 1, curb: 2, verge: 3, walk: 4, lawn: 5, paving: 6, lot: 7, stalls: 8, concrete: 9, gravel: 10, bed: 11, deck: 12, paint: 13, panel: 14, sand: 15, path: 16, side: 17, wall: 18, court: 19 };
/** Something flat on the ground: lines and patterns count from (ox, oy), along (ux, uy). */
export interface Patch { kind: number; poly: number[][]; ox: number; oy: number; ux: number; uy: number; a: number; b: number; lift: number; on: number } // on: how high above the ground of the streets
export interface Fill { kind: number; poly: number[][]; level: number }
export interface Thing { kind: string; x: number; y: number; yaw: number; up: number; a: number; b: number; text?: string } // up: above the ground of the streets
export interface Stall { x: number; y: number; yaw: number; full: boolean; up: number }
export interface Isle { rim: number[][]; base: number; top: number; kind: number }
export interface Tree { x: number; y: number; kind: number; tall: number }
export interface Rect { x0: number; y0: number; x1: number; y1: number }
interface Quad { x: number; y: number; hx: number; hy: number; yaw: number }

const WALLS = ['#b9a58c', '#a8564a', '#c8bca4', '#8d8f92', '#d8d2c4', '#7a4a3c', '#b0683f', '#9aa3a6', '#c9b48a', '#85766a'], GLASS = ['#5f7f92', '#6c8a8a', '#4d6678', '#7b93a4', '#58707a', '#8b8f78'], OFFICE = ['#b7b4ac', '#c9c5ba', '#8f9396', '#a89f90', '#d6d3ca'], HALLS = ['#8fa0a8', '#b8b4a6', '#7d8f7a', '#a0705c', '#c4c8ca', '#6f7f92'];
const HOUSES = ['#e6e0d2', '#d9cdb4', '#c8d0cf', '#e9e6de', '#d8c3a5', '#b9c4b0', '#d3b8a4', '#aebccc', '#efe7cf', '#c4b7a8'], TILES = ['#7b3f2f', '#5d4a42', '#46484c', '#8a4b35', '#6a5a50', '#3c4044'];
const BIG = [0, 5]; // which of the stores' parking lots get a large garage
const STALL = 2.6, DEEP = 5, AISLE = 6.4, MODULE = DEEP * 2 + AISLE;
const HALF_PI = Math.PI / 2;

/** The blocks below the expressway, by their corner: the dice for the blocks after it, their ground, and then what stands where. The last number: which way its front looks, -1 south, 1 north; for parking, on which side the way in is. */
type Plot = ['houses' | 'works' | 'track' | 'store' | 'square' | 'wood' | 'parking' | 'gas', number, number, number, number, number];
const PLOTS: Record<string, [number, number, ...Plot[]]> = {
  '871,-459': [4269902778, 3, ['store', 908, 1045, -314, -193, 1], ['gas', 876, 930, -455, -411, -1], ['wood', 950, 1040, -400, -330, 0], ['wood', 872, 905, -300, -195, 0]],
  '669,-459': [2096060341, 3, ['store', 671, 847, -457, -318, -1], ['wood', 672, 780, -314, -260, 0], ['gas', 806, 834, -219, -193, 1]],
  '-379,-631': [2215950534, 6, ['track', -379, -254, 0, 0, 0], ['track', -184, -15, 0, 0, 0]],
  '-261,-459': [3917711414, 0, ['houses', -261, -228, -459, -379, 0], ['houses', -192, -159, -459, -379, 0]],
  '-649,-789': [2819817397, 5, ['works', -649, -401, -789, -745, -1], ['works', -649, -401, -695, -649, 1]],
  '-379,-789': [4075096736, 5, ['works', -205, -15, -789, -649, -1], ['works', -379, -213, -789, -747, -1], ['works', -379, -322, -678, -649, 1]],
  '-141,-271': [3693641869, 0, ['houses', -141, -15, -213, -191, 1], ['houses', -92, -15, -271, -252, -1], ['parking', -40, -15, -239, -223, 1]],
  '15,-271': [4055627302, 0, ['houses', 15, 121, -216, -191, 1], ['houses', 15, 121, -271, -246, -1], ['parking', 16, 118, -239, -223, -1]],
  '259,-271': [1510958419, 0, ['houses', 259, 379, -216, -191, 1], ['houses', 259, 379, -271, -246, -1], ['parking', 262, 378, -239, -223, 1]],
  '401,-271': [2596650958, 0, ['houses', 401, 452, -211, -191, 1], ['houses', 401, 452, -271, -251, -1], ['square', 454, 511, -209, -191, 0], ['square', 454, 511, -271, -253, 0], ['parking', 403, 500, -239, -223, -1]],
  '-261,-271': [3815716510, 0, ['houses', -261, -194, -271, -191, 0], ['houses', -190, -159, -238, -191, 0]],
  '139,-271': [1000575464, 0, ['houses', 139, 241, -216, -191, 1], ['houses', 139, 241, -271, -246, -1], ['parking', 142, 238, -239, -223, -1]],
  '529,-271': [3271674050, 0, ['houses', 529, 651, -205, -191, 1], ['houses', 529, 651, -271, -257, -1], ['parking', 532, 606, -239, -223, -1]],
  '-261,-361': [2836797657, 0, ['houses', -261, -225, -361, -289, 0], ['houses', -184, -159, -361, -337, -1]],
};

export class Contents {
  parts: Part[] = []; roofs: Roof[] = []; rounds: Round[] = []; patches: Patch[] = []; fills: Fill[] = []; things: Thing[] = []; stalls: Stall[] = []; isles: Isle[] = []; trees: Tree[] = []; columns: { x: number; y: number; r: number; top: number }[] = [];
  carparks: CarPark[] = []; garaged: Stall[] = []; private lots: { r: Rect; up: number }[] = [];
  crossings: { x: number; street: number; s: number; half: number }[] = [];
  private plan: Plan; private ground: (x: number, y: number) => number; private seed = 77;
  private taken = new Squares<Quad>(24); private wood = new Set<number>(); private poles = new Squares<number[]>(6);

  constructor(plan: Plan, ground: (x: number, y: number) => number) {
    this.plan = plan; this.ground = ground;
    this.pillars(); this.rails();
    for (const b of plan.blocks) if (b.area > 0) this.fill(b);
    for (const k of BIG) this.large(this.lots[k]);
    this.homes();
    plan.outline(); // now with all lowered curbs
    this.streets(); this.lights();
  }
  sights: Sight[] = []; shapes: Shape[] = []; hulls: Hull[] = [];
  level(x: number, y: number) { return this.ground(x, y); }
  private rnd() { this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0; return (this.seed >>> 8) / 16777216; }
  private pick<T>(list: readonly T[]): T { return list[Math.floor(this.rnd() * list.length)]; }
  private between(a: number, b: number) { return a + (b - a) * this.rnd(); }

  // --- Small helpers -----------------------------------------------------------------------------------------------------
  box(r: Rect | Quad, low: number, h: number, look: number, color: string, shop = false, solid = low < 0.5) {
    const q = 'x0' in r ? { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, hx: (r.x1 - r.x0) / 2, hy: (r.y1 - r.y0) / 2, yaw: 0 } : r;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw); let z = -1e9; for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]]) z = Math.max(z, this.ground(q.x + c * q.hx * i - s * q.hy * j, q.y + s * q.hx * i + c * q.hy * j));
    this.parts.push({ ...q, z: z + CURB, low, h, look, color, seed: this.rnd(), shop, solid }); if (low < 3) this.block(q); return this.parts[this.parts.length - 1];
  }
  block(q: Quad) { const r = Math.hypot(q.hx, q.hy); this.taken.put(q.x - r, q.y - r, q.x + r, q.y + r, q); }
  /** Whether nothing stands there, with `room` around it. */
  private free(q: Quad, room = 0) {
    const r = Math.hypot(q.hx, q.hy) + room;
    for (const o of this.taken.around(q.x - r, q.y - r, q.x + r, q.y + r)) if (overlap(q, o, room)) return false;
    return true;
  }
  patch(kind: number, poly: number[][], more: Partial<Patch> = {}) { this.patches.push({ kind, poly, ox: poly[0][0], oy: poly[0][1], ux: 1, uy: 0, a: 0, b: 0, lift: 0.006, on: CURB, ...more }); }
  rect(kind: number, r: Rect, more: Partial<Patch> = {}) { this.patch(kind, [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]], more); }
  thing(kind: string, x: number, y: number, yaw = 0, up = CURB, a = 0, b = 0, text?: string) { this.things.push({ kind, x, y, yaw, up, a, b, text }); this.poles.put(x - 0.1, y - 0.1, x + 0.1, y + 0.1, [x, y]); }
  /** One tree to a square of 6 m: the physics looks for them that way. */
  tree(x: number, y: number, kind = OAK, tall = 9) {
    const key = Math.floor((y + 2048) / 6) * 1000 + Math.floor((x + 2048) / 6); if (this.across(x, y) < 4 || this.wood.has(key) || !this.free({ x, y, hx: 0.6, hy: 0.6, yaw: 0 }, kind === OAK ? 1.6 : 0.9)) return false;
    this.wood.add(key); this.trees.push({ x, y, kind, tall }); return true;
  }
  private overhead(x: number, y: number) { // how far from the middle of the highway or a ramp
    const qx = Math.abs(x) - 880, qy = Math.abs(y + 280) - 480; let best = Math.abs(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(0, Math.max(qx, qy)) - 300) - RING_HALF; // the ring is a rectangle with round corners
    if (best < 60) for (const r of this.plan.ramps) if (!r.way) for (let i = 0; i < r.pts.length; i += 3) best = Math.min(best, Math.hypot(r.pts[i].x - x, r.pts[i].y - y) - RAMP_HALF);
    return best;
  }

  /** How far from the edge of the expressway, its ramps and the lanes that join it to the ring; at most 30 m. */
  private across(x: number, y: number) { if (!this.above) { this.above = new Squares(30); const put = (x: number, y: number, half: number) => this.above!.put(x - half - 30, y - half - 30, x + half + 30, y + half + 30, [x, y, half]); this.plan.ways[1].pts.forEach(([x, y], i) => { if (i % 2) put(x, y, RING_HALF); }); for (const r of [...this.plan.ramps.filter(r => r.way), ...this.plan.joints]) r.pts.forEach((p, i) => { if (i % 2) put(p.x, p.y, RAMP_HALF); }); } let best = 30; for (const [a, b, h] of this.above.at(x, y)) best = Math.min(best, Math.hypot(a - x, b - y) - h); return best; }
  private above?: Squares<[number, number, number]>;

  /** A way in from the street. (x, y): on the edge of the lot, (ox, oy): out of it. Tries to either side if there is no room. */
  drive(x: number, y: number, ox: number, oy: number, half: number, kind = GROUND.lot, range = 14, dry = false): { x: number; y: number } | undefined {
    for (let t = 0; t <= range; t += 3.5) for (const sign of t ? [1, -1] : [1]) {
      const px = x - oy * t * sign, py = y + ox * t * sign, q = this.plan.nearest(px + ox * 6, py + oy * 6, 30); if (!q) continue;
      const st = this.plan.streets[q.street], side = Math.sign(q.off), n = place(st, q.s, 0); if ((n.nx * ox + n.ny * oy) * side > -0.9) continue;
      if (!this.plan.drop(q.street, q.s, side, half, 'drive', dry)) continue; if (dry) return { x: px, y: py };
      const a = place(st, q.s - half, side * (st.sort.half + st.sort.walk - 0.05)), b = place(st, q.s + half, side * (st.sort.half + st.sort.walk - 0.05)), c = [px - oy * half, py + ox * half], d = [px + oy * half, py - ox * half], turn = Math.hypot(b.x - c[0], b.y - c[1]) > Math.hypot(b.x - d[0], b.y - d[1]);
      this.patch(kind, turn ? [[a.x, a.y], [b.x, b.y], d, c] : [[a.x, a.y], [b.x, b.y], c, d], { a: 1 });
      return { x: px, y: py };
    }
    return undefined;
  }

  /** A parking lot. `along`: the way its lanes run. `cross`: with a lane across at both ends. Gives the middles of its lanes. */
  lot(r: Rect, along: 'x' | 'y', cross: boolean, full: number, green = true): number[] {
    const A = along === 'x' ? r.x1 - r.x0 : r.y1 - r.y0, B = along === 'x' ? r.y1 - r.y0 : r.x1 - r.x0, at = (a: number, b: number) => (along === 'x' ? [r.x0 + a, r.y0 + b] : [r.x0 + b, r.y0 + a]), lanes: number[] = [];
    this.rect(GROUND.lot, r);
    const n = Math.floor((B - 0.6) / MODULE), single = !n && B > DEEP + AISLE, m = (B - (single ? DEEP + AISLE : n * MODULE)) / 2, end = cross ? 7.5 : 0.8, room = A - 2 * end, isle = green && room > 30 ? STALL : 0, count = Math.floor((room - 2 * isle) / STALL), from = (A - count * STALL) / 2, u = along === 'x' ? [1, 0] : [0, 1];
    const row = (b: number, out: number, isles: boolean) => {
      const far = b + DEEP, gap = isles && count > 26 ? Math.round(count / 2) : -1;
      this.patch(GROUND.stalls, [at(from, b), at(from + count * STALL, b), at(from + count * STALL, far), at(from, far)], { ox: at(from, out < 0 ? far : b)[0], oy: at(from, out < 0 ? far : b)[1], ux: u[0], uy: u[1], a: DEEP, b: STALL, lift: 0.01 });
      for (let k = 0; k < count; k++) { const [x, y] = at(from + (k + 0.5) * STALL, b + DEEP / 2 + out * 0.1); if (k === gap) continue; if (this.columns.some(c => Math.abs(c.x - x) < 2.6 && Math.abs(c.y - y) < 2.6)) continue; const flip = this.rnd() < 0.25 ? Math.PI : 0; this.stalls.push({ x, y, yaw: (along === 'x' ? HALF_PI : 0) * (1) + (out > 0 ? 0 : Math.PI) + flip, full: this.rnd() < full, up: CURB }); }
      return gap;
    };
    const bed = (a: number, b0: number, b1: number) => { // a raised bed at the end of a row
      const w = STALL / 2 - 0.2, p0 = at(a - w, b0 + 0.35), p1 = at(a + w, b1 - 0.35), rim = roundRect({ x0: Math.min(p0[0], p1[0]), y0: Math.min(p0[1], p1[1]), x1: Math.max(p0[0], p1[0]), y1: Math.max(p0[1], p1[1]) }, 0.9);
      this.isles.push({ rim, base: CURB, top: CURB + 0.11, kind: GROUND.lawn }); const [x, y] = at(a, (b0 + b1) / 2); if (b1 - b0 > 7) { this.tree(x, y - 2.8 * +(along === 'x'), OAK, this.between(5, 7.5)); if (this.rnd() < 0.55) this.thing('lotlamp', x, y, 0, CURB + 0.11); } else this.tree(x, y, BIRCH, this.between(5, 7));
    };
    for (let k = 0; k < Math.max(n, +single); k++) {
      const b = m + k * MODULE; lanes.push(at(0, b + DEEP + AISLE / 2)[along === 'x' ? 1 : 0]); row(b, -1, isle > 0); if (!single) row(b + DEEP + AISLE, 1, isle > 0);
    }
    if (isle) for (const a of [from - STALL / 2, from + count * STALL + STALL / 2]) { // beds: single at the edges, double between two rows that meet
      bed(a, m, m + DEEP); for (let k = 0; k + 1 < n; k++) bed(a, m + k * MODULE + DEEP + AISLE, m + (k + 1) * MODULE + DEEP); if (n) bed(a, m + (n - 1) * MODULE + DEEP + AISLE, m + n * MODULE);
    }
    return lanes;
  }

  // --- Blocks ------------------------------------------------------------------------------------------------------------
  private fill(b: Block) {
    const xs = b.inner.map(p => p[0]), ys = b.inner.map(p => p[1]), r = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2, put = (kind: number) => this.fills.push({ kind, poly: b.inner, level: CURB });
    if (this.beneath(b, r, put)) return; const after = sightAt(this, r, put); if (after !== undefined) { if (x > 670 && y > -480) this.lots.push({ r, up: 1 }); this.seed = after; return; }
    if (y > 430 || x < -670) { put(GROUND.lawn); if (y > 430 && y < 640) this.below(r); return; }
    if (y < -480 && y > -640) { // the railway runs through it
      this.bedded(b); this.track(r); return;
    }
    if (y < -640) { put(GROUND.concrete); this.works(r, b); return; }
    if (x > 670) { put(GROUND.lawn); this.shops(r, b); return; }
    if (x > 130 && x < 390 && y > 185) { put(GROUND.lawn); this.park(r); return; }
    put(GROUND.paving); const far = Math.hypot(x * 0.8, y + 60); this.urban(r, far);
  }
  /** The ground of a block that the railway runs through. */
  private bedded(b: Block) {
      const cut = (keep: (p: number[]) => number) => { const out: number[][] = []; b.inner.forEach((p, i) => { const q = b.inner[(i + 1) % b.inner.length], a = keep(p), c = keep(q); if (a >= 0) out.push(p); if ((a >= 0) !== (c >= 0)) out.push([p[0] + (q[0] - p[0]) * a / (a - c), p[1] + (q[1] - p[1]) * a / (a - c)]); }); return out; };
      this.fills.push({ kind: GROUND.gravel, poly: cut(p => p[1] - RAIL_Y - BED), level: CURB }, { kind: GROUND.gravel, poly: cut(p => RAIL_Y - BED - p[1]), level: CURB });
  }
  /** A block with the expressway above it: what stands beside that, each piece facing its own street, and parking below. The blocks after it are built as if it were an ordinary one. */
  private beneath(b: Block, r: Rect, put: (kind: number) => void): boolean {
    const plot = PLOTS[`${Math.round(r.x0)},${Math.round(r.y0)}`]; if (!plot) return false; const [after, kind, ...parts] = plot, far = Math.hypot((r.x0 + r.x1) * 0.4, (r.y0 + r.y1) / 2 + 60);
    if (kind === GROUND.gravel) this.bedded(b); else put(kind);
    parts.forEach(([what, x0, x1, y0, y1, face], k) => {
      const q = { x0, x1, y0, y1 }; this.seed = after + 7919 * (k + 1); if (what === 'houses') this.urban(q, far, face); else if (what === 'works') this.works(q, b, face); else if (what === 'track') this.track({ ...r, x0, x1 }); else if (what === 'store') this.shops(q, b, face);
      else if (what === 'gas') { if (x1 - x0 > 45) this.fuel(q, face); else this.small(q, face); } else if (what === 'square') this.square(q); else if (what === 'wood') for (let n = 0; n < (x1 - x0) * (y1 - y0) / 45; n++) this.tree(this.between(x0, x1), this.between(y0, y1), this.pick([OAK, BIRCH, PINE]), this.between(5, 9));
      else { this.lot(q, 'x', false, 0.5, false); this.drive(face > 0 ? x1 : x0, (y0 + y1) / 2, face, 0, 3); }
    });
    this.seed = after; return true;
  }
  /** A block of the inner city: two rows of buildings back to back, higher towards the middle of the city. */
  private urban(r: Rect, far: number, front = 0) {
    const d = r.y1 - r.y0, core = far < 230, high = 16 + 125 * Math.exp(-((far / 190) ** 2));
    if (core && !front && this.rnd() < 0.2) { // one tower on an open square
      const cx = (r.x0 + r.x1) / 2 + this.between(-8, 8), cy = (r.y0 + r.y1) / 2, a = this.between(17, 23), c = Math.min(d / 2 - 10, this.between(16, 21)); this.tower({ x0: cx - a, y0: cy - c, x1: cx + a, y1: cy + c }, high * this.between(1, 1.35)); this.square(r); return;
    }
    const rows = d > 58 ? [[r.y0, (r.y0 + r.y1) / 2 - 3.2, -1], [(r.y0 + r.y1) / 2 + 3.2, r.y1, 1]] : [[r.y0, r.y1, front]];
    for (const [y0, y1, face] of rows) for (let x = r.x0; x < r.x1 - 8;) {
      let wide = core ? this.between(27, 44) : this.between(17, 32); if (r.x1 - x - wide < 16) wide = r.x1 - x;
      const p = { x0: x, y0, x1: x + wide, y1 }, luck = this.rnd(), oy = face || (this.rnd() < 0.5 ? 1 : -1); x += wide;
      if (wide > 17 && y1 - y0 > 24 && luck < (core ? 0.09 : 0.2)) { // a small parking lot between the houses
        const all = [this.parts, this.rounds, this.patches, this.things, this.stalls, this.isles, this.trees], had = all.map(a => a.length);
        const q = { x0: p.x0 + 0.5, y0: p.y0 + 0.5, x1: p.x1 - 0.5, y1: p.y1 - 0.5 }, lanes = this.lot(q, 'y', false, 0.72, false);
        if (!front && wide > 23.5 && p.x1 < 560 && this.stations.every(s => Math.hypot(s[0] - x, s[1] - y0) > 330)) { all.forEach((a, k) => { a.length = had[k]; }); const seed = this.seed; this.small(q, oy); this.seed = seed; continue; } // some of them are gas stations; the rest of the city stays as it was
        for (const lane of lanes) this.drive(lane, oy > 0 ? q.y1 : q.y0, 0, oy, 3); continue;
      }
      if (luck > 0.95) { this.square(p); continue; }
      if (core && !front && luck > 0.86 && wide > 27) { this.box({ x0: p.x0 + 0.4, y0: p.y0 + 0.4, x1: p.x1 - 0.4, y1: p.y1 - 0.4 }, 0, 3.1 * Math.round(this.between(4, 7)), LOOK.garage, '#a9a69d'); this.carpark(this.parts[this.parts.length - 1], oy); continue; }
      const h = high * this.between(0.45, 1.1); if (core && h > 55) this.tower(p, h); else this.mid(p, Math.max(7.4, h), oy);
    }
  }
  /** A parking garage with this many floors. */
  garage(r: Rect, floors: number, oy: number) { this.box(r, 0, 3.1 * floors, LOOK.garage, '#a9a69d'); this.carpark(this.parts[this.parts.length - 1], oy); }
  /** Makes a building of this size a parking garage, with its gates towards a street. */
  private carpark(b: Part, oy: number) {
    const r = { x0: b.x - b.hx, y0: b.y - b.hy, x1: b.x + b.hx, y1: b.y + b.hy }, levels = Math.round(b.h / 3.1), way = (p: CarPark, g: CarPark['gates'][number], dry: boolean) => !!this.drive(g.x, p.side > 0 ? r.y1 : r.y0, 0, p.side, g.half, GROUND.lot, 0, dry);
    let p: CarPark | undefined; for (const need of [2, 1]) for (const side of [oy, -oy]) for (const up of [side, -side]) { const q = layOut(`Garage ${this.carparks.length + 1}`, r, b.z, levels, side, up), open = q.gates.filter(g => way(q, g, true)); if (!p && open.length >= need && !open[0].out) { p = q; p.gates = open; } } // the way up on the left, so the turns are to the left
    if (!p) return; // no way in: it stays a closed building
    for (const g of p.gates) way(p, g, false); this.raise(p, b, 0);
  }
  /** A very large one on the parking lot of a store, its gates towards the lane along the street. */
  private large({ r, up }: { r: Rect; up: number }) {
    const cx = (r.x0 + r.x1) / 2, gate = up > 0 ? r.y0 + 8.2 : r.y1 - 8.2, deep = Math.min(52, r.y1 - r.y0 - 17), q = { x0: cx - 30, x1: cx + 30, y0: Math.min(gate, gate + up * deep), y1: Math.max(gate, gate + up * deep) }, clear = { x0: q.x0 - 6, x1: q.x1 + 6, y0: q.y0 - (up > 0 ? 1 : 7), y1: q.y1 + (up > 0 ? 7 : 1) }, out = (x: number, y: number) => !(x > clear.x0 - 1.4 && x < clear.x1 + 1.4 && y > clear.y0 - 1.4 && y < clear.y1 + 1.4);
    this.stalls = this.stalls.filter(s => out(s.x, s.y)); this.things = this.things.filter(t => out(t.x, t.y)); this.trees = this.trees.filter(t => out(t.x, t.y)); this.isles = this.isles.filter(i => i.rim.every(p => out(p[0], p[1])));
    this.rect(GROUND.lot, clear, { lift: 0.014 }); let z = -1e9; for (let x = q.x0; x <= q.x1; x += 5) for (let y = q.y0; y <= q.y1; y += 4) z = Math.max(z, this.ground(x, y) + CURB);
    const part: Part = { x: cx, y: (q.y0 + q.y1) / 2, z, hx: 30, hy: (q.y1 - q.y0) / 2, low: 0, h: 0, yaw: 0, look: LOOK.garage, color: '#a9a69d', seed: 0.37 + this.carparks.length * 0.07, shop: false, solid: true }; this.parts.push(part); this.block(part);
    this.raise(layOut(`Garage ${this.carparks.length + 1}`, q, z, 5, -up, -up), part, 0.012);
  }
  /** `lift`: how high its lines on the ground lie. */
  private raise(p: CarPark, b: Part, lift: number) {
    const r = { x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1 }, foot = (u: number, v: number) => { const [x, y] = spot(p, u, v); return this.ground(x, y) + CURB; };
    b.hollow = true; b.h = heightOf(p, p.levels) - p.z + 1; p.foot = [foot(b.hx - 2.5, p.ramp[1]), foot(2.5 - b.hx, p.ramp[0])]; this.carparks.push(p); this.rect(GROUND.lot, r, { lift: 0.006 + lift }); let seed = Math.floor(b.seed * 1e6); const dice = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
    for (const s of p.bays) { const [a, c] = s.face; this.patch(GROUND.stalls, [[s.x0, s.y0], [s.x1, s.y0], [s.x1, s.y1], [s.x0, s.y1]], { ox: c ? s.x0 : a > 0 ? s.x0 : s.x1, oy: c ? s.y1 : s.y0, ux: c ? 1 : 0, uy: c ? 0 : 1, a: 5, b: 2.6, lift: 0.01 + lift }); }
    for (let k = 0; k <= p.levels; k++) for (const s of p.spaces) if (dice() < (k === p.levels ? 0.12 : 0.6 - k * 0.06)) this.garaged.push({ ...s, yaw: s.yaw + (dice() < 0.3 ? Math.PI : 0), full: true, up: k ? heightOf(p, k) - this.ground(s.x, s.y) : CURB });
  }
  private tower(p: Rect, h: number) {
    const glass = this.rnd() < 0.55, look = glass ? LOOK.glass : this.pick([LOOK.office, LOOK.stone]), color = this.pick(glass ? GLASS : OFFICE), foot = this.between(7, 12), cut = Math.min(5, (p.x1 - p.x0) * 0.13), cut2 = Math.min(4, (p.y1 - p.y0) * 0.12), step = this.rnd() < 0.5 ? h * this.between(0.62, 0.85) : h;
    this.box({ x0: p.x0 + 0.3, y0: p.y0 + 0.3, x1: p.x1 - 0.3, y1: p.y1 - 0.3 }, 0, foot, this.rnd() < 0.5 ? LOOK.stone : look, this.pick(OFFICE), true);
    const q = { x0: p.x0 + cut, y0: p.y0 + cut2, x1: p.x1 - cut, y1: p.y1 - cut2 }, k = { x0: q.x0 + 3, y0: q.y0 + 2.5, x1: q.x1 - 3, y1: q.y1 - 2.5 };
    this.box(q, foot, step, look, color, false, false); if (step < h) this.box(k, step, h, look, color, false, false);
    const t = step < h ? k : q, top = Math.max(step, h), cx = (t.x0 + t.x1) / 2, cy = (t.y0 + t.y1) / 2; this.box({ x0: cx - 5, y0: cy - 3.5, x1: cx + 5, y1: cy + 3.5 }, top, top + 3.6, LOOK.unit, '#9a9c9b', false, false);
    if (h > 95) this.rounds.push({ x: cx, y: cy, z: this.ground(cx, cy), r: 0.28, low: top + 3.4, h: top + this.between(14, 26), color: '#c9cbc8', solid: false });
  }
  private mid(p: Rect, h: number, oy: number) {
    const floors = Math.max(2, Math.round((h - 4.2) / 3.2)), top = 4.2 + floors * 3.2 + 0.9, look = this.pick([LOOK.brick, LOOK.brick, LOOK.plaster, LOOK.plaster, LOOK.office, LOOK.stone]), color = this.pick(look === LOOK.office ? OFFICE : WALLS), back = Math.min(p.y1 - p.y0 - 11, this.between(0, 9)), q = { x0: p.x0 + 0.02, x1: p.x1 - 0.02, y0: p.y0 + 0.3 + (oy > 0 ? back : 0), y1: p.y1 - 0.3 - (oy < 0 ? back : 0) };
    this.box(q, 0, top, look, color, this.rnd() < 0.8);
    for (let k = 0; k < 2; k++) if (this.rnd() < 0.7) { const x = this.between(q.x0 + 2.5, q.x1 - 2.5), y = this.between(q.y0 + 2.5, q.y1 - 2.5), a = this.between(0.8, 1.8); this.box({ x0: x - a, y0: y - 1, x1: x + a, y1: y + 1 }, top - 0.9, top + this.between(0.5, 1.4), LOOK.unit, '#a3a5a2', false, false); }
    if (back > 5 && this.rnd() < 0.5) this.thing('dumpster', this.between(p.x0 + 3, p.x1 - 3), oy > 0 ? p.y0 + 1.6 : p.y1 - 1.6, 0);
  }
  /** An open square with trees and benches. */
  private square(r: Rect) {
    for (let x = r.x0 + 6; x < r.x1 - 4; x += 8.5) for (let y = r.y0 + 6; y < r.y1 - 4; y += 8.5) { if (this.rnd() < 0.72) this.tree(x, y, this.pick([OAK, BIRCH]), this.between(6, 9)); else if (this.free({ x: x + 2, y, hx: 1.5, hy: 1.5, yaw: 0 })) this.thing('bench', x + 2, y + 2, this.pick([0, HALF_PI, Math.PI, -HALF_PI])); }
  }
  private park(r: Rect) {
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, ring = (rad: number, n = 48) => Array.from({ length: n }, (_, k) => [cx + rad * 1.5 * Math.cos(k / n * 6.2832), cy + rad * Math.sin(k / n * 6.2832)]);
    const strip = (a: number[], b: number[], w: number) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * w, ny = (b[0] - a[0]) / l * w; this.patch(GROUND.path, [[a[0] + nx, a[1] + ny], [a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny]]); };
    const o = ring(58), i = ring(54.5); o.forEach((p, k) => { const m = (k + 1) % o.length; this.patch(GROUND.path, [p, o[m], i[m], i[k]]); });
    for (const [x, y] of [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1], [cx, r.y0], [cx, r.y1], [r.x0, cy], [r.x1, cy]]) { const l = Math.hypot((x - cx) / 1.5, y - cy); strip([x, y], [cx + (x - cx) / l * 57, cy + (y - cy) / l * 57], 1.7); strip([cx + (x - cx) / l * 56, cy + (y - cy) / l * 56], [cx + (x - cx) / l * 9, cy + (y - cy) / l * 9], 1.4); }
    this.patch(GROUND.paving, ring(11)); this.isles.push({ rim: Array.from({ length: 28 }, (_, k) => [cx + 5 * Math.cos(k / 28 * 6.2832), cy + 5 * Math.sin(k / 28 * 6.2832)]), base: CURB, top: CURB + 0.11, kind: GROUND.paving }); this.thing('fountain', cx, cy, 0, CURB + 0.11);
    this.rect(GROUND.court, { x0: r.x1 - 52, y0: r.y0 + 12, x1: r.x1 - 24, y1: r.y0 + 27 }, { ux: 1, uy: 0, a: 28, b: 15 }); this.block({ x: r.x1 - 38, y: r.y0 + 19.5, hx: 16, hy: 10, yaw: 0 }); this.thing('hoop', r.x1 - 52.6, r.y0 + 19.5, 0); this.thing('hoop', r.x1 - 23.4, r.y0 + 19.5, Math.PI);
    this.rect(GROUND.sand, { x0: r.x0 + 26, y0: r.y1 - 34, x1: r.x0 + 48, y1: r.y1 - 18 }); this.block({ x: r.x0 + 37, y: r.y1 - 26, hx: 13, hy: 10, yaw: 0 }); this.thing('swing', r.x0 + 33, r.y1 - 26, 0); this.thing('slide', r.x0 + 42, r.y1 - 26, 0);
    for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832 + 0.1; this.thing('bench', cx + 60.4 * 1.5 * Math.cos(a), cy + 60.4 * Math.sin(a), a + Math.PI); if (k % 2) this.thing('parklamp', cx + 52.4 * 1.5 * Math.cos(a + 0.12), cy + 52.4 * Math.sin(a + 0.12)); }
    const onPath = (x: number, y: number) => { const l = Math.hypot((x - cx) / 1.5, y - cy); if (Math.abs(l - 56) < 5 || l < 13) return true; for (const [px, py] of [[r.x0, r.y0], [r.x1, r.y0], [cx, r.y0], [r.x0, cy]]) if (Math.abs((x - cx) * (py - cy) - (y - cy) * (px - cx)) / Math.hypot(px - cx, py - cy) < 3.6) return true; return false; };
    for (let k = 0; k < 330; k++) { const x = this.between(r.x0 + 3, r.x1 - 3), y = this.between(r.y0 + 3, r.y1 - 3); if (!onPath(x, y)) this.tree(x, y, this.pick([OAK, OAK, BIRCH, PINE]), this.between(8, 14)); }
  }
  /** Large stores behind large parking lots. */
  private shops(r: Rect, b: Block, face0 = 0) {
    const inside = (q: Rect) => [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]].every(p => within(b.inner, p[0], p[1])), g = 4, d = r.y1 - r.y0, w = r.x1 - r.x0, up = face0 ? -face0 : this.rnd() < 0.5 ? 1 : -1, deep = Math.min(46, d * 0.3);
    let x0 = r.x0 + g, x1 = r.x1 - g; const y = (v: number) => (up > 0 ? r.y1 - v : r.y0 + v), slab = (a: number, c: number, e: number, f: number): Rect => ({ x0: a, x1: c, y0: Math.min(y(e), y(f)), y1: Math.max(y(e), y(f)) });
    while (!inside(slab(x0, x1, g, d - g)) && x1 - x0 > 60) { if (r.x1 > 1000) x1 -= 4; else x0 += 4; } // a round corner
    // The store at the back, with a yard for deliveries behind it.
    const store = slab(x0 + 3, x1 - 3, 12, 12 + deep), names = this.pick([['MEGA MART', '#b5342b'], ['HOME & DIY', '#d8641c'], ['FRESH FOOD', '#3c7a3e'], ['ELECTRO CITY', '#1f5fa8'], ['SPORTS WORLD', '#274156'], ['FURNITURE LAND', '#c9861c']] as const), high = this.between(7.5, 10);
    this.box(store, 0, high, LOOK.store, this.pick(['#d8d3c6', '#c9ccc9', '#b9b2a2'])); const cx = (store.x0 + store.x1) / 2, front = y(12 + deep), face = up > 0 ? -1 : 1; this.box({ x0: cx - 9, x1: cx + 9, y0: Math.min(front, front + face * 2.4), y1: Math.max(front, front + face * 2.4) }, 0, high + 1.6, LOOK.store, names[1]);
    this.thing('board', cx, front + face * 2.46, face * HALF_PI, CURB + high - 1.2, 15, 2, names[0]); this.rect(GROUND.lot, slab(x0, x1, 2, 12)); for (let k = 0; k < 4; k++) this.box({ x0: cx - 30 + k * 18, x1: cx - 27 + k * 18, y0: store.y0 + 3, y1: store.y0 + 6 }, high, high + 1.5, LOOK.unit, '#a8aaa8', false, false);
    this.rect(GROUND.paving, slab(x0, x1, 12 + deep, 18 + deep));
    // The parking lot in front, one corner of it for something smaller. Two of them get a large garage later.
    const lot = slab(x0, x1, 18 + deep, d - g), pad = w > 150 && d > 150, small = 44; if (pad) { if (up > 0) lot.y0 += small; else lot.y1 -= small; }
    const lanes = this.lot(lot, 'y', true, 0.42), edge = up > 0 ? lot.y0 : lot.y1; void lanes; this.lots.push({ r: { ...lot }, up });
    if (pad) {
      const e0 = up > 0 ? r.y0 + g : r.y1 - g, q = { x0, x1, y0: Math.min(e0, edge), y1: Math.max(e0, edge) }, mid = (x0 + x1) / 2; this.rect(GROUND.lot, { x0: mid - 5, x1: mid + 5, y0: q.y0, y1: q.y1 }); this.drive(mid, e0, 0, -up, 4.6);
      this.fuel({ x0: q.x0, x1: mid - 7, y0: q.y0, y1: q.y1 }, -up); this.diner({ x0: mid + 7, x1: q.x1, y0: q.y0, y1: q.y1 }, -up); this.rect(GROUND.lot, { x0: mid - 7.1, x1: mid + 7.1, y0: edge - 7 * +(up > 0), y1: edge + 7 * +(up < 0) });
    } else { this.drive(x0 + 28, up > 0 ? lot.y0 : lot.y1, 0, -up, 3.8); this.drive(x1 - 28, up > 0 ? lot.y0 : lot.y1, 0, -up, 3.8); }
    this.drive(x0, (lot.y0 + lot.y1) / 2 + 0, -1, 0, 3.8, GROUND.lot, 40); this.drive(x1, (lot.y0 + lot.y1) / 2, 1, 0, 3.8, GROUND.lot, 40); this.drive(x0, y(7), -1, 0, 3.4); this.drive(x1, y(7), 1, 0, 3.4);
    for (let k = 0; k < 3; k++) this.thing('dumpster', store.x0 + 6 + k * 4, y(9.6), 0);
    for (let x = x0 + 5; x < x1 - 4; x += 11) { this.tree(x, up > 0 ? r.y0 + 2 : r.y1 - 2, BIRCH, this.between(6, 8)); this.tree(x, up > 0 ? r.y1 - 0.9 : r.y0 + 0.9, PINE, this.between(7, 10)); }
  }
  private stations: [number, number][] = [];
  /** A gas station that fits between two houses: two isles under a roof, in at one side and out at the other. */
  private small(r: Rect, face: number) {
    this.rect(GROUND.concrete, r, { lift: 0.004 }); const cx = (r.x0 + r.x1) / 2, edge = face > 0 ? r.y1 : r.y0, cy = edge - face * 12; this.stations.push([cx, cy]);
    this.box({ x0: cx - 8.6, x1: cx + 8.6, y0: cy - 5.5, y1: cy + 5.5 }, 5, 5.8, LOOK.store, '#c0392b', false, false); this.block({ x: cx, y: cy, hx: 9, hy: 6, yaw: 0 });
    for (const dx of [-3.6, 3.6]) { this.isles.push({ rim: roundRect({ x0: cx + dx - 0.6, x1: cx + dx + 0.6, y0: cy - 3.6, y1: cy + 3.6 }, 0.5), base: CURB, top: CURB + 0.11, kind: GROUND.concrete }); for (const dy of [-2, 2]) this.thing('pump', cx + dx, cy + dy, 0, CURB + 0.11); this.thing('canopypost', cx + dx, cy, 0, CURB + 0.11); }
    const back = face > 0 ? r.y0 : r.y1, deep = Math.min(7, Math.abs(back - cy) - 11.5); if (deep > 3) this.box({ x0: cx - 7, x1: cx + 7, y0: Math.min(back + face * 0.5, back + face * deep), y1: Math.max(back + face * 0.5, back + face * deep) }, 0, 3.9, LOOK.store, '#dcd6c8');
    this.thing('pricesign', r.x0 + 1.3, edge - face * 1.6, face * HALF_PI); this.drive(cx - 7.4, edge, 0, face, 3); this.drive(cx + 7.4, edge, 0, face, 3);
  }
  /** A larger one, with a shop: 45 m or more along the street. */
  fuel(r: Rect, face: number) {
    this.rect(GROUND.concrete, r, { lift: 0.004 }); const cx = (r.x0 + r.x1) / 2 - 6, cy = (r.y0 + r.y1) / 2 + face * 3, edge = face > 0 ? r.y1 : r.y0;
    this.box({ x0: cx - 13, x1: cx + 13, y0: cy - 6.5, y1: cy + 6.5 }, 5, 5.9, LOOK.store, '#c0392b', false, false); this.block({ x: cx, y: cy, hx: 13, hy: 7, yaw: 0 });
    for (const dx of [-7.5, 0, 7.5]) { this.isles.push({ rim: roundRect({ x0: cx + dx - 0.6, x1: cx + dx + 0.6, y0: cy - 4, y1: cy + 4 }, 0.5), base: CURB, top: CURB + 0.11, kind: GROUND.concrete }); for (const dy of [-2, 2]) this.thing('pump', cx + dx, cy + dy, 0, CURB + 0.11); this.thing('canopypost', cx + dx, cy, 0, CURB + 0.11); }
    this.box({ x0: r.x1 - 15, x1: r.x1 - 3, y0: Math.min(cy - face * 16, cy - face * 8), y1: Math.max(cy - face * 16, cy - face * 8) }, 0, 4.2, LOOK.store, '#dcd6c8'); this.thing('pricesign', r.x0 + 4, edge - face * 2.5, face * HALF_PI);
    this.drive(cx - 9, edge, 0, face, 3.8); this.drive(cx + 16, edge, 0, face, 3.8);
  }
  private diner(r: Rect, face: number) {
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, edge = face > 0 ? r.y1 : r.y0, far = cy - face * 9; this.box({ x0: cx - 10, x1: cx + 8, y0: far - 5.5, y1: far + 5.5 }, 0, 4.4, LOOK.store, '#e3d9c4'); this.box({ x0: cx - 10.4, x1: cx + 8.4, y0: far - 5.9, y1: far + 5.9 }, 4, 5.2, LOOK.unit, '#a8332a', false, false);
    this.thing('board', cx - 1, far + face * 5.95, face * HALF_PI, CURB + 4.05, 8, 1.1, 'BURGER BARN');
    const q = { x0: cx - 22, x1: cx + 20, y0: Math.min(edge - face * 1, cy + face * 1.5), y1: Math.max(edge - face * 1, cy + face * 1.5) }; this.lot(q, 'x', false, 0.6, false); this.rect(GROUND.lot, { x0: q.x0, x1: q.x0 + 7, y0: r.y0, y1: r.y1 }); this.drive(q.x1, (q.y0 + q.y1) / 2, 1, 0, 3); this.drive(q.x0 + 3.5, edge, 0, face, 3.2);
  }
  /** Halls, yards, tanks and containers. */
  private works(r: Rect, b: Block, front = 0) {
    const inside = (q: Rect) => [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]].every(p => within(b.inner, p[0], p[1])), d = r.y1 - r.y0;
    for (let x = r.x0 + 4; x < r.x1 - 40;) {
      const w = Math.min(r.x1 - 4 - x, this.between(62, 100)), luck = this.rnd(), q = { x0: x, x1: x + w - 8, y0: r.y0 + 4, y1: r.y1 - 4 }, up = front ? -front : this.rnd() < 0.5 ? 1 : -1, cx = (q.x0 + q.x1) / 2; x += w;
      if (!inside(q)) continue;
      if (luck < 0.55) { // a hall with a yard for trucks in front
        const deep = Math.min(d * 0.48, this.between(38, 60)), hall = up > 0 ? { ...q, y0: q.y1 - deep } : { ...q, y1: q.y0 + deep }, yard = up > 0 ? { ...q, y1: hall.y0 } : { ...q, y0: hall.y1 }; this.box(hall, 0, this.between(8.5, 13), LOOK.hall, this.pick(HALLS)); this.rect(GROUND.lot, yard);
        for (let k = 0; k < 5; k++) if (this.rnd() < 0.6) this.box({ x0: hall.x0 + 4 + k * 11, x1: hall.x0 + 6.4 + k * 11, y0: hall.y0 + 5, y1: hall.y0 + 8 }, 8, 14, LOOK.unit, '#9fa3a3', false, false);
        const edge = up > 0 ? yard.y0 : yard.y1; this.drive(cx - 14, edge, 0, -up, 4.6); this.drive(cx + 14, edge, 0, -up, 4.6);
        const cars = { x0: q.x0 + 1, x1: q.x0 + 20, y0: yard.y0 + 9, y1: yard.y1 - 9 }; if (cars.y1 - cars.y0 > 18) this.lot(cars, 'y', false, 0.6, false);
      } else if (luck < 0.78) { // containers
        this.rect(GROUND.lot, q); for (let y = q.y0 + 8; y < q.y1 - 12; y += 11) for (let c = q.x0 + 8; c < q.x1 - 18; c += 14) { if (this.rnd() < 0.25) continue; for (let m = 0, n = 1 + Math.floor(this.rnd() * 3); m < n; m++) for (const dy of [0, 2.6]) if (this.rnd() < 0.85 || !m) this.box({ x0: c, x1: c + 12.2, y0: y + dy, y1: y + dy + 2.44 }, m * 2.6, m * 2.6 + 2.58, LOOK.container, this.pick(['#a5432e', '#2f5f86', '#4a7a4c', '#c98a2c', '#8b8f90', '#5b2f3a', '#d5d5cf']), false, !m); }
        const edge = up > 0 ? q.y0 : q.y1; this.drive(cx, edge, 0, -up, 5);
      } else { // tanks
        this.rect(GROUND.gravel, q); for (let c = q.x0 + 13; c < q.x1 - 10; c += 21) for (let y = q.y0 + 13; y < q.y1 - 10; y += 21) { const rad = this.between(6, 8.5), z = this.ground(c, y) + CURB; this.rounds.push({ x: c, y, z, r: rad, low: 0, h: this.between(7, 12), color: this.pick(['#d9dbd8', '#c9ccc8', '#b8a98c']), solid: true }); this.block({ x: c, y, hx: rad, hy: rad, yaw: 0 }); }
        this.drive(cx, up > 0 ? q.y0 : q.y1, 0, -up, 4.4);
      }
    }
  }

  // --- Highway and railway -----------------------------------------------------------------------------------------------
  /** Pillars under the highway and its ramps, never on a street or on the tracks. */
  private pillars() {
    const { ramps, joints, ways } = this.plan, all: { x: number; y: number; z: number; half: number; of: object }[] = []; for (const w of ways) for (const [x, y, z] of w.pts) all.push({ x, y, z, half: RING_HALF, of: w }); for (const r of [...ramps, ...joints]) for (const p of r.pts) all.push({ x: p.x, y: p.y, z: p.z, half: RAMP_HALF, of: r });
    const ok = (x: number, y: number, of?: object, z = 0) => { const q = this.plan.nearest(x, y, 40); return (!q || q.kerb > this.plan.streets[q.street].sort.walk * 0.45 + 0.9) && Math.abs(y - RAIL_Y) > BED + 1.4 && (!of || !all.some(p => p.of !== of && p.z < z - 3 && Math.hypot(p.x - x, p.y - y) < p.half + 1.6)); }; // nor through another one below
    const stand = (x: number, y: number, r: number, top: number) => { this.columns.push({ x, y, r, top }); this.block({ x, y, hx: 0.9, hy: 0.9, yaw: 0 }); };
    for (const w of ways) {
      const n = w.pts.length - 1, own = w.closed ? undefined : w, put = (i: number) => { const k = w.closed ? (i + n) % n : i, [x, y, z] = w.pts[k], [a, b] = w.left[k]; if (w.elev[k] < 3.4 || (own && y < -700 && x > BRIDGE.towers[0] - 9 && x < BRIDGE.towers[1] + 9)) return true; const two = [5.4, -5.4].map(o => [x + a * o, y + b * o]); if (!two.every(p => ok(p[0], p[1], own, z))) return false; for (const [u, v] of two) stand(u, v, 0.8, z - 1.9); this.thing('beam', x, y, Math.atan2(b, a), 0, 8.4, z - 1.1); return true; };
      for (let i = own ? 8 : 0; i < n - 8; i += 15) for (const o of [0, 2, -2, 4, -4, 6, -6]) if (put(i + o)) break;
    }
    for (const r of ramps) for (let i = 10; i < r.pts.length - 10; i += 11) for (const o of [0, 2, -2, 4, -4]) { const p = r.pts[i + o]; if (p.elev < 3.6 || p.off < 15.5) break; if (!ok(p.x, p.y)) continue; stand(p.x, p.y, 0.75, p.z - 0.9); break; }
    for (const j of joints) for (let i = 10; i < j.pts.length - 6; i += 11) for (const o of [0, 2, -2, 4, -4]) { const p = j.pts[i + o]; if (!p || p.elev < 3.6 || (p.by && Math.abs(p.by.off) < 15.5)) break; if (!ok(p.x, p.y, j, p.z)) continue; stand(p.x, p.y, 0.75, p.z - 0.9); break; }
  }
  /** Under and beside the highway: parking between the pillars. */
  private below(r: Rect) {
    if (r.y0 > 480) return;
    for (const [x0, x1, door] of [[12, 116, -1], [-116, -12, 1]] as const) if (r.x0 < x0 && r.x1 > x1) { const q = { x0: x0 + 6 * +(door > 0) - 0, x1, y0: 491.8, y1: 508.2 }; q.x0 = x0; this.lot(q, 'x', false, 0.5, false); this.drive(door < 0 ? q.x0 : q.x1, 500, door, 0, 3); }
    for (let k = 0; k < 320; k++) { const x = this.between(r.x0 + 6, r.x1 - 6), y = this.between(404, 640); if (this.overhead(x, y) > 6 && (this.plan.nearest(x, y, 12)?.kerb ?? 99) > 6 && (y < 470 || y < 560 - 40 * Math.sin(x / 40))) this.tree(x, y, this.pick([OAK, BIRCH, PINE]), this.between(7, 12)); }
  }
  /** Level crossings. */
  private rails() {
    this.plan.streets.forEach((st, street) => {
      for (let i = 0; i + 1 < st.pts.length; i++) if ((st.pts[i][1] - RAIL_Y) * (st.pts[i + 1][1] - RAIL_Y) <= 0 && Math.abs(st.pts[i + 1][1] - st.pts[i][1]) > 1) {
        const s = (i + (RAIL_Y - st.pts[i][1]) / (st.pts[i + 1][1] - st.pts[i][1])) * st.step, half = st.sort.half, x = place(st, s, 0).x; this.crossings.push({ x, street, s, half });
        for (const side of [1, -1]) this.plan.drop(street, s, side, BED + 0.8, 'rail');
        this.patch(GROUND.panel, [[x - half - 1, RAIL_Y - TRACKS - 1.6], [x + half + 1, RAIL_Y - TRACKS - 1.6], [x + half + 1, RAIL_Y + TRACKS + 1.6], [x - half - 1, RAIL_Y + TRACKS + 1.6]], { on: 0 });
        const median = st.sort.id === 0 ? 2.1 : 0.12;
        for (const way of [1, -1]) { // coming from the south, 1, keeps to the right, which is east
          const line = RAIL_Y - way * (BED + 3.4), a = x + way * median, b = x + way * (half - 0.3); this.patch(GROUND.paint, [[Math.min(a, b), line - 0.2], [Math.max(a, b), line - 0.2], [Math.max(a, b), line + 0.2], [Math.min(a, b), line + 0.2]], { on: 0, lift: 0.004 });
          for (let q = 0; q < 2; q++) { const lx = st.sort.id < 2 ? x + way * (half - 1.95 - q * 3.4) : x + way * half / 2, y = RAIL_Y - way * (BED + 14 + 0); if (q && st.sort.id > 1) break; for (const sl of [1, -1]) this.patch(GROUND.paint, [[lx - 1.1, y - 2.1 * sl], [lx - 0.75, y - 2.1 * sl], [lx + 1.1, y + 2.1 * sl], [lx + 0.75, y + 2.1 * sl]].sort(() => 0), { on: 0, lift: 0.004 }); }
          const post = x + way * (half + 0.9), py = RAIL_Y - way * (BED + 1.6), yaw = way > 0 ? -HALF_PI : HALF_PI; this.thing('gate', post, py, yaw, 0, half - median - 0.4, this.crossings.length - 1); this.thing('crossbuck', post + way * 0.75, py - way * 0.5, yaw, 0, this.crossings.length - 1);
          if (st.sort.id === 0) this.thing('crossbuck', x + way * 0.9, py - way * 0.5, yaw, CURB, this.crossings.length - 1);
          this.thing('sign', post, RAIL_Y - way * 62, yaw, CURB, 0, 0, 'rail');
        }
      }
    });
  }
  /** The blocks beside the tracks: the station, a place for freight, and sheds. */
  private track(r: Rect) {
    const n = RAIL_Y + BED, s = RAIL_Y - BED;
    if (r.x0 > 0 && r.x1 < 400) { // the station
      for (const side of [1, -1]) { const y = RAIL_Y + side * (TRACKS + 1.62 + 2.3); this.box({ x0: 70, x1: 190, y0: y - 2.3, y1: y + 2.3 }, -0.6, 0.5, LOOK.plain, '#b5b1a6', false, true); this.box({ x0: 95, x1: 165, y0: y - 1.7, y1: y + 2 }, 3.9, 4.15, LOOK.unit, '#6d7a80', false, false); for (let x = 98; x <= 162; x += 8) this.thing('canopypost', x, y, 0, CURB + 0.5, 3.45); for (const x of [80, 110, 150, 180]) this.thing('bench', x, y + side * 1.2, side > 0 ? -HALF_PI : HALF_PI, CURB + 0.5); for (const x of [76, 184]) this.thing('parklamp', x, y + side * 1.2, 0, CURB + 0.5); this.thing('board', 130, y + side * 1.75, side > 0 ? -HALF_PI : HALF_PI, CURB + 2.6, 7, 0.9, 'CENTRAL STATION'); }
      this.box({ x0: 92, x1: 168, y0: n + 8.5, y1: n + 24 }, 0, 8.4, LOOK.stone, '#c2a77f', true); this.box({ x0: 122, x1: 138, y0: n + 9.5, y1: n + 23 }, 8.4, 19, LOOK.stone, '#c2a77f', false, false); this.thing('clock', 130, n + 23.02, HALF_PI, CURB + 15.6); this.rect(GROUND.paving, { x0: 62, x1: 198, y0: n + 1.2, y1: r.y1 });
      const q = { x0: 206, x1: r.x1 - 4, y0: n + 8, y1: r.y1 - 2 }; this.lot(q, 'x', true, 0.7); this.drive(236, q.y1, 0, 1, 3.6); this.drive(q.x1 - 24, q.y1, 0, 1, 3.6); const t = { x0: r.x0 + 1.5, x1: 58, y0: n + 14, y1: r.y1 - 2 }; this.lot(t, 'x', false, 0.6, false); this.drive(t.x0, (t.y0 + t.y1) / 2, -1, 0, 3); this.drive(52, t.y1, 0, 1, 3);
    } else for (let x = r.x0 + 5; x < r.x1 - 26;) { const w = this.between(24, 46), p = { x0: x, x1: Math.min(r.x1 - 4, x + w), y0: n + 22 + this.between(0, 8), y1: r.y1 - 0.5 }; x += w + this.between(1, 9); if (this.rnd() < 0.3) { p.y0 = n + 12; for (const l of this.lot(p, 'y', false, 0.55, false)) this.drive(l, p.y1, 0, 1, 3); } else this.mid(p, this.between(8, 15), 1); }
    for (let x = r.x0 + 6; x < r.x1 - 30;) { const w = this.between(30, 58), p = { x0: x, x1: Math.min(r.x1 - 5, x + w), y0: r.y0 + 5, y1: s - 9 }; x += w + 11; if (p.x1 - p.x0 < 22) continue; const shed = { ...p, y0: p.y1 - (p.y1 - p.y0) * 0.55 }; this.box(shed, 0, this.between(5.5, 8), LOOK.hall, this.pick(HALLS)); this.rect(GROUND.lot, { ...p, y1: shed.y0 }); this.drive((p.x0 + p.x1) / 2, p.y0, 0, -1, 4.2); }
    for (let x = r.x0 + 4; x < r.x1 - 3; x += 7) { if (this.rnd() < 0.5) this.tree(x, s - 3.4, BIRCH, this.between(5, 8)); if ((x < 60 || x > 200 || r.x1 > 400 || r.x0 < 0) && this.rnd() < 0.5) this.tree(x, n + 3.6, BIRCH, this.between(5, 8)); }
  }

  // --- Houses ------------------------------------------------------------------------------------------------------------
  private homes() {
    const { plan } = this;
    for (const e of plan.edges) {
      const st = plan.streets[e.street], A = plan.nodes[e.a.node].arms[e.a.arm], B = plan.nodes[e.b.node].arms[e.b.arm], mid = place(st, (e.from + e.to) / 2, 0); if (st.sort.id === 4 || !(mid.y > 520 || mid.x < -664) || st.sort.id === 0) continue;
      const { half, walk } = st.sort;
      for (const side of [1, -1]) for (let s = e.from + A.mouth + 9; s < e.to - B.mouth - 9;) {
        const wide = this.between(10, 13.5), garage = this.rnd() < 0.78, front = wide + (garage ? 7 : 2.5) + this.between(2.5, 6), mids = s + front / 2, deep = this.between(8, 10), back = this.between(5.5, 8.5) + (st.sort.id === 1 ? 3 : 0), n = place(st, mids, 0), ox = n.nx * side, oy = n.ny * side, yaw = Math.atan2(oy, ox) + HALF_PI; // its x runs along the street, its -y looks at it
        const turn = this.rnd() < 0.5 ? 1 : -1, off = garage ? 3.5 * turn : 0, D = half + walk + back + deep / 2, ax = Math.cos(yaw), ay = Math.sin(yaw), at = (a: number, d: number) => [n.x + ox * d + ax * a, n.y + oy * d + ay * a];
        const [cx, cy] = at(-off, D), q = { x: cx, y: cy, hx: wide / 2, hy: deep / 2, yaw }, all = { x: at(0, D)[0], y: at(0, D)[1], hx: front / 2 - 0.8, hy: deep / 2 + 1, yaw };
        const clear = [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1.6]].every(([i, j]) => { const x = all.x + ax * all.hx * i - ay * all.hy * j, y = all.y + ay * all.hx * i + ax * all.hy * j, near = plan.nearest(x, y, 30); return (!near || near.kerb > plan.streets[near.street].sort.walk + 1.8) && this.overhead(x, y) > 9; });
        if (!clear || !this.free(all, 1.2)) { s += 5; continue; }
        s += front;
        const floors = this.rnd() < 0.55 ? 2 : 1, h = floors * 2.8 + 0.5, look = this.rnd() < 0.5 ? LOOK.house : LOOK.siding, color = this.pick(HOUSES), tile = this.pick(TILES), body = this.box(q, 0, h, look, color); this.roofs.push({ x: q.x, y: q.y, z: body.z + h, hx: q.hx + 0.5, hy: q.hy + 0.6, h: deep * this.between(0.3, 0.44), yaw, color: tile });
        if (this.rnd() < 0.5) { const [x, y] = at(-off + wide * 0.25, D + 1); this.box({ x, y, hx: 0.42, hy: 0.42, yaw }, h - 0.5, h + deep * 0.42 + 0.9, LOOK.brick, '#8b4a3a', false, false); }
        const [px, py] = at(-off - wide * 0.12, D - deep / 2); const w0 = at(-off - wide * 0.12 - 0.6, half + walk - 0.05), w1 = at(-off - wide * 0.12 + 0.6, half + walk - 0.05), w2 = at(-off - wide * 0.12 + 0.6, D - deep / 2 + 0.1), w3 = at(-off - wide * 0.12 - 0.6, D - deep / 2 + 0.1); this.patch(GROUND.paving, [w0, w1, w2, w3], { ux: ax, uy: ay }); this.thing('porch', px, py, yaw, CURB, this.pick([0, 1, 2]));
        const dg = garage ? -off + (wide / 2 + 3.1) * turn : 0;
        if (garage) {
          const [gx, gy] = at(dg, D - deep / 2 + 2.7), g = this.box({ x: gx, y: gy, hx: 3.05, hy: 3.1, yaw }, 0, 2.7, look, color); this.roofs.push({ x: gx, y: gy, z: g.z + 2.7, hx: 3.5, hy: 3.6, h: 1.5, yaw, color: tile }); const [fx, fy] = at(dg, D - deep / 2 - 0.42); this.thing('garagedoor', fx, fy, yaw, CURB, 0);
          const v = 2.6, near = plan.nearest(...at(dg, half + 1) as [number, number], 20); if (near && near.street === e.street && plan.drop(e.street, near.s, side, v, 'drive')) {
            const a = place(st, near.s - v * side, side * (half + walk - 0.05)), b = place(st, near.s + v * side, side * (half + walk - 0.05)), c = at(dg + v, D - deep / 2 - 0.4), d = at(dg - v, D - deep / 2 - 0.4), swap = Math.hypot(b.x - c[0], b.y - c[1]) > Math.hypot(b.x - d[0], b.y - d[1]);
            this.patch(GROUND.concrete, swap ? [[a.x, a.y], [b.x, b.y], d, c] : [[a.x, a.y], [b.x, b.y], c, d], { ux: ax, uy: ay }); const [sx, sy] = at(dg + this.pick([-1.1, 1.1]), D - deep / 2 - 3.4); this.stalls.push({ x: sx, y: sy, yaw: Math.atan2(oy, ox) + (this.rnd() < 0.3 ? Math.PI : 0), full: this.rnd() < 0.62 && back > 6, up: CURB });
          }
          const m = place(st, near ? near.s + (v + 0.9) * side : mids, side * (half + 0.55)); if (this.rnd() < 0.8) this.thing('mailbox', m.x, m.y, Math.atan2(-oy, -ox));
        }
        for (const a of [-off - wide * 0.38, -off + wide * 0.18, -off + wide * 0.4]) if (this.rnd() < 0.75) { const [x, y] = at(a, D - deep / 2 - 0.8); this.thing('bush', x, y, this.rnd() * 6, CURB, this.between(0.5, 0.85)); }
        if (this.rnd() < 0.6) { const [x, y] = at(-off + this.between(-0.3, 0.3) * wide, half + walk + back * 0.38); this.tree(x, y, this.pick([OAK, BIRCH, BIRCH, PINE]), this.between(5, 9)); }
        if (this.rnd() < 0.8) { const [x, y] = at(this.between(-0.4, 0.4) * front, D + deep / 2 + this.between(4, 8)); if ((plan.nearest(x, y, 20)?.kerb ?? 99) > 6 && this.overhead(x, y) > 5) this.tree(x, y, this.pick([OAK, SPRUCE, BIRCH, PINE, OAK]), this.between(6, 12)); }
        if (this.rnd() < 0.3) for (let k = -front / 2 + 1.25; k < front / 2 - 1; k += 2.5) { const [x, y] = at(k, D + deep / 2 + 9.5); if ((plan.nearest(x, y, 20)?.kerb ?? 99) > 6 && this.overhead(x, y) > 4 && this.free({ x, y, hx: 1.3, hy: 0.3, yaw }, 0.4)) { this.thing('fence', x, y, yaw); this.block({ x, y, hx: 1.25, hy: 0.1, yaw }); } }
      }
    }
  }

  // --- Along the streets -------------------------------------------------------------------------------------------------
  private streets() {
    const { plan } = this, near = (x: number, y: number, r: number) => { for (const p of this.poles.around(x - r, y - r, x + r, y + r)) if (Math.hypot(p[0] - x, p[1] - y) < r) return true; return false; };
    for (const e of plan.edges) {
      const st = plan.streets[e.street], { half, verge, id } = st.sort, A = plan.nodes[e.a.node].arms[e.a.arm], B = plan.nodes[e.b.node].arms[e.b.arm], lo = e.from + A.mouth, hi = e.to - B.mouth, long = hi - lo, m = place(st, (lo + hi) / 2, 0), urban = m.x > -664 && m.y < 400 && m.y > -480 && m.x < 664, home = m.y > 520 || m.x < -664, core = urban && Math.hypot(m.x * 0.8, m.y + 60) < 330, works = m.y < -600; if (id === 4 || long < 8) continue;
      const open = (side: number, s: number, room: number) => s > lo + (A.crossing ? 6 : 3) && s < hi - (B.crossing ? 6 : 3) && !e.drops[side > 0 ? 0 : 1].some(d => s > d.from - room && s < d.to + room);
      const post = (kind: string, s: number, side: number, off: number, a = 0, b = 0, text?: string, room = 1, turn = 0) => { if (!open(side, s, room)) return false; const p = place(st, s, side * (half + off)); if (near(p.x, p.y, 1.1) || ((kind === 'lamp' || kind === 'utility') && (this.overhead(p.x, p.y) < 3 || this.across(p.x, p.y) < (kind === 'lamp' ? 3 : 12)))) return false; this.thing(kind, p.x, p.y, Math.atan2(-p.ny * side, -p.nx * side) + turn, CURB, a, b, text); return true; };
      const gap = id === 0 ? 34 : id === 1 ? 32 : id === 2 ? 30 : 38, n = Math.max(1, Math.round(long / gap));
      for (let k = 0; k < n; k++) for (const side of id <= 1 ? [1, -1] : [k % 2 ? 1 : -1]) { const s = lo + (k + 0.5) * long / n; for (const o of [0, 2, -2, 4, -4, 6, -6]) if (post(id === 3 ? 'homelamp' : 'lamp', s + o, side, 0.7, id <= 1 ? 2.6 : 1.6)) break; }
      // Trees in the strip between curb and pavement.
      if (!works) for (const side of [1, -1]) for (let s = lo + 9; s < hi - 7; s += id === 3 ? 17 : 11.5) { if (this.rnd() < (home ? 0.35 : id === 2 ? 0.45 : 0.2) || !open(side, s, 1.4)) continue; const p = place(st, s, side * (half + verge * 0.55)); if (!near(p.x, p.y, 2.6) && this.overhead(p.x, p.y) > 4) this.tree(p.x, p.y, home && this.rnd() < 0.5 ? OAK : BIRCH, this.between(6, 9.5)); }
      if (id === 0 && long > 40) { // the green strip in the middle
        const from = lo + 6.4, to = hi - 6.4, cut = this.crossings.find(c => c.street === e.street && c.s > from && c.s < to), pieces = cut ? [[from, cut.s - BED - 4], [cut.s + BED + 4, to]] : [[from, to]];
        for (const [a, b] of pieces) if (b - a > 6) { const rim: number[][] = [], w = 2, k = Math.max(1, Math.ceil((b - a - 2 * w) / 10)); for (let i = 0; i <= k; i++) { const p = place(st, a + w + (b - a - 2 * w) * i / k, -w); rim.push([p.x, p.y]); } const end = (s: number, sign: number) => { for (let i = 1; i < 8; i++) { const w2 = i / 8 * Math.PI, p = place(st, s + sign * Math.sin(w2) * w, -sign * Math.cos(w2) * w); rim.push([p.x, p.y]); } }; end(b - w, 1); for (let i = k; i >= 0; i--) { const p = place(st, a + w + (b - a - 2 * w) * i / k, w); rim.push([p.x, p.y]); } end(a + w, -1); this.isles.push({ rim, base: 0, top: CURB, kind: GROUND.lawn }); for (let s = a + 7; s < b - 5; s += 12) { const p = place(st, s, 0); if (this.overhead(p.x, p.y) > 3) this.tree(p.x, p.y, OAK, this.between(7, 9.5)); } }
      }
      for (const side of [1, -1]) {
        const s0 = side < 0 ? lo : hi, way = side < 0 ? 1 : -1; // the end this side's traffic comes from
        if (id === 2 && urban) for (let s = lo + 9; s < hi - 9; s += 6) { // parked along the curb
          if (!open(side, s - 2.6, 1) || !open(side, s + 2.6, 1)) continue; const p = place(st, s, side * (half - 1.1)), dir = Math.atan2(-p.nx, p.ny) + (side > 0 ? Math.PI : 0); this.stalls.push({ x: p.x, y: p.y, yaw: dir, full: this.rnd() < 0.62, up: 0 }); if (core) post('meter', s + 2.7, side, 0.45, 0, 0, undefined, 0.3);
        }
        if (urban || id <= 1) { post('hydrant', s0 + way * (14 + 8 * this.rnd()), side, 0.6); if (this.rnd() < 0.8) post('bin', s0 + way * 8.5, side, 0.55); if (this.rnd() < 0.35) post('cabinet', s0 + way * (20 + 18 * this.rnd()), side, 1.0, 0, 0, undefined, 1.6); }
        else if (this.rnd() < 0.4) post('hydrant', s0 + way * (20 + 40 * this.rnd()), side, 0.6);
        if (core) { for (let k = 0; k < 3; k++) if (this.rnd() < 0.5) post('bench', this.between(lo + 10, hi - 10), side, verge + 0.0, 0, 0, undefined, 1.8, Math.PI); if (this.rnd() < 0.4) post('newsbox', s0 + way * 9.8, side, 0.55); if (this.rnd() < 0.3) post('planter', this.between(lo + 12, hi - 12), side, 0.95, 0, 0, undefined, 2); }
        if (id <= 1 && long > 70 && this.rnd() < 0.5) { const s = s0 + way * (long * 0.62); if (open(side, s, 6) && !near(...xy(place(st, s, side * (half + 1.7))), 3)) { post('shelter', s, side, 1.75, 0, 0, undefined, 4); post('sign', s - way * 3.4, side, 0.5, 0, 0, 'bus', 1, 0); } }
        if ((home || works) && id >= 1 && side > 0) for (let s = lo + 14; s < hi - 10; s += 42) post('utility', s, side, verge + st.sort.walk - 1.2, 0, 0, undefined, 1.6);
      }
    }
  }
  /** Traffic lights and signs at the junctions. */
  private lights() {
    const { plan } = this;
    plan.nodes.forEach((n, node) => {
      n.arms.forEach((a, arm) => {
        const st = plan.streets[a.street], { half, id } = st.sort, e = plan.edges[a.edge], oneway = st.ramp !== undefined, comes = !oneway || a.dir < 0; // whether anybody arrives here: ramps have one direction
        const at = (t: number, off: number) => plan.out(a, t, off), stop = a.mouth + (a.crossing ? 4.9 : 1.6), face = a.angle; // seen from the junction, those who arrive drive on the left of this arm
        if (comes && a.stop === 3) { const p = at(stop + 0.4, half + 0.75); this.thing(id <= 1 ? 'signalarm' : 'signal', p.x, p.y, face, CURB, id <= 1 ? half - (id ? 1.6 : 2.4) : 0, node * 8 + arm); if (id === 0) { const q = at(stop + 1.6 + 0.4, 0.9); this.thing('signal', q.x, q.y, face, CURB, 0, node * 8 + arm); } }
        if (a.stop === 1 || a.stop === 2) { const p = at(stop + 0.6, half + 0.6); this.thing('sign', p.x, p.y, face, CURB, 0, 0, a.stop === 2 ? 'stop' : 'yield'); }
        if (a.stop === 0 && n.arms.length > 2 && id <= 2) { const p = at(stop + 5, half + 0.6); if (e.to - e.from > 40) this.thing('sign', p.x, p.y, face, CURB, 0, 0, 'priority'); }
        if (a.stop === 0 && a.crossing) { const p = at(a.mouth + 4.6, half + 0.55); this.thing('sign', p.x, p.y, face, CURB, 0, 0, 'cross'); }
        if (oneway && a.dir < 0) { const p = at(a.mouth + 5, half * -1 - 0.7), q = at(a.mouth + 5, half + 0.7); this.thing('sign', p.x, p.y, face + Math.PI, CURB, 0, 0, 'noentry'); this.thing('sign', q.x, q.y, face + Math.PI, CURB, 0, 0, 'noentry'); }
        if (oneway && a.dir > 0) { const p = at(a.mouth + 4, -half - 0.7); this.thing('sign', p.x, p.y, face + Math.PI, CURB, 0, 0, 'highway'); }
        if (n.arms.length > 2 && id !== 4 && (arm === 0 || arm === 2 || n.arms.length === 3)) { const c = n.corners[arm], p = c[c.length >> 1]; if (c.length > 1) this.thing('names', p.x + p.nx * 0.9, p.y + p.ny * 0.9, face, CURB, a.street, n.arms[(arm + 1) % n.arms.length].street); }
        if (id === 3 && n.arms.length > 2 && n.arms.some(o => plan.streets[o.street].sort.id <= 1)) { const p = at(a.mouth + 7, -half - 0.6); this.thing('sign', p.x, p.y, face + Math.PI, CURB, 0, 0, 'limit30'); }
      });
    });
  }
}

const xy = (p: { x: number; y: number }): [number, number] => [p.x, p.y];
/** Whether a place lies inside an outline. */
export function within(poly: number[][], x: number, y: number) { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) on = !on; } return on; }
export function roundRect(r: Rect, radius: number): number[][] {
  const out: number[][] = []; for (const [k, [cx, cy]] of [[r.x1 - radius, r.y0 + radius], [r.x1 - radius, r.y1 - radius], [r.x0 + radius, r.y1 - radius], [r.x0 + radius, r.y0 + radius]].entries()) for (let i = 0; i <= 4; i++) { const w = (k - 1 + i / 4) * HALF_PI; out.push([cx + radius * Math.cos(w), cy + radius * Math.sin(w)]); }
  return out;
}
/** Two boxes seen from above, each turned its own way. */
function overlap(a: Quad, b: Quad, room: number) {
  const dx = b.x - a.x, dy = b.y - a.y, ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw), c = Math.abs(ca * cb + sa * sb), s = Math.abs(sa * cb - ca * sb);
  return Math.abs(dx * ca + dy * sa) < a.hx + room + b.hx * c + b.hy * s && Math.abs(-dx * sa + dy * ca) < a.hy + room + b.hx * s + b.hy * c && Math.abs(dx * cb + dy * sb) < b.hx + room + a.hx * c + a.hy * s && Math.abs(-dx * sb + dy * cb) < b.hy + room + a.hx * s + a.hy * c;
}
