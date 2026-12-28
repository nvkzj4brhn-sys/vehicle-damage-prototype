// The way through the streets of the city, for the jobs: places by the curb with an address, the shortest way to one of them, and where to turn next. The highway is left out: who takes it gets a new way from
// wherever they leave it.
import { levelAt } from './city.ts';
import { AVENUE, BOULEVARD, HALF_WIDTH, HOME, STREET, type Land } from './land.ts';

/** A place by the right curb of a road: point `i` of road `road`, driven in the direction `dir` (1 or -1). `x, y, z`: the middle of the lane there; `heading`: along it. `walk`: on the pavement beside it. */
export interface Spot { road: number; i: number; dir: number; x: number; y: number; z: number; heading: number; walk: number[]; name: string }
/** `points`: x, y along the middle of the roads, from the car to the goal. `far`: m. `turns`: how far off each turn is, 1 left, -1 right, 2 turn round, and the street one gets into. */
export interface Turn { far: number; turn: number; name: string }
export interface Way { points: number[]; far: number; turns: Turn[] }

/** Where a car is, and which way it points. */
export interface From { x: number; y: number; z: number; hx: number; hy: number }
/** On the way along a road to its next junction. `long`: m of it; `cost`: the same, more where one would rather not drive. `out`: where one can go on from its end, and what turning costs. */
interface Leg { road: number; dir: number; from: number; to: number; long: number; cost: number; heavy: number; out: { leg: number; turn: number }[] }
const LANE: Record<number, number> = { [STREET]: 1.7, [HOME]: 1.9, [AVENUE]: 5.05, [BOULEVARD]: 7.55 }; // m right of the middle, as in `nearestRoad`
const USED = [STREET, HOME, AVENUE, BOULEVARD], ROUND = 350, NEVER = 2500;                                           // ROUND: m that turning round is worth
const SLOW: Record<number, number> = { [STREET]: 1.25, [HOME]: 1.3, [AVENUE]: 1, [BOULEVARD]: 1 }, TIGHT: Record<number, number> = { [STREET]: 2.6, [HOME]: 3.5, [AVENUE]: 1, [BOULEVARD]: 1 }; // for cars, and for buses and trucks

export class Streets {
  private land: Land; private legs: Leg[] = []; private back: number[][]; private stops: number[][]; private along: Float32Array[]; // stops: the points of each road where it meets others or ends; along: m from its start to every point
  private first = new Map<string, number>(); private known = new Map<string, Float64Array>(); private grid = new Map<number, number[]>();
  constructor(land: Land) {
    this.land = land; const { roads } = land, meet = land.city!.meetings;
    this.along = roads.map(r => { const n = r.points.length / 3, d = new Float32Array(n); for (let i = 1; i < n; i++) d[i] = d[i - 1] + Math.hypot(r.points[i * 3] - r.points[i * 3 - 3], r.points[i * 3 + 1] - r.points[i * 3 - 2]); return d; });
    this.stops = roads.map((r, k) => (USED.includes(r.kind) ? [...new Set([0, ...meet[k].filter(m => USED.includes(roads[m.other].kind)).map(m => m.i), r.points.length / 3 - 1])].sort((a, b) => a - b) : []));
    this.stops.forEach((s, road) => { for (const dir of [1, -1]) for (let k = 0; k + 1 < s.length; k++) { const [from, to] = dir > 0 ? [s[k], s[k + 1]] : [s[k + 1], s[k]], long = Math.abs(this.along[road][to] - this.along[road][from]); this.first.set(`${road},${dir},${k}`, this.legs.length); this.legs.push({ road, dir, from, to, long, cost: long * SLOW[roads[road].kind], heavy: long * TIGHT[roads[road].kind], out: [] }); } });
    this.back = this.legs.map(() => []); const by = new Map<string, number[]>(); this.legs.forEach((l, k) => { const key = `${l.road},${l.from}`; by.set(key, [...(by.get(key) ?? []), k]); });
    this.legs.forEach((l, k) => {
      const go = (leg: number, turn: number) => { l.out.push({ leg, turn }); this.back[leg].push(k); }, [hx, hy] = this.ahead(l.road, l.to, -l.dir).map(v => -v);
      for (const n of by.get(`${l.road},${l.to}`) ?? []) if (this.legs[n].dir === l.dir) go(n, 0);
      for (const m of meet[l.road]) if (m.i === l.to) for (const n of by.get(`${m.other},${m.j}`) ?? []) { const [ux, uy] = this.ahead(m.other, m.j, this.legs[n].dir), cross = hx * uy - hy * ux; if (hx * ux + hy * uy > -0.8) go(n, cross > 0.35 ? 34 : cross < -0.35 ? 18 : 4); }
      if (!l.out.length) for (const n of by.get(`${l.road},${l.to}`) ?? []) go(n, 25); // the end of a cul-de-sac is wide enough to turn
    });
    roads.forEach((r, road) => { if (USED.includes(r.kind)) for (let i = 0; i < r.points.length / 3; i += 4) { const key = this.cell(r.points[i * 3], r.points[i * 3 + 1]), l = this.grid.get(key); if (l) l.push(road, i); else this.grid.set(key, [road, i]); } });
  }
  private cell(x: number, y: number) { return Math.floor(x / 64) * 1000 + Math.floor(y / 64); }
  /** Which way a road runs from point `i` on. */
  private ahead(road: number, i: number, dir: number): number[] {
    const p = this.land.roads[road].points, n = p.length / 3, a = Math.max(0, Math.min(n - 1, i)), b = Math.max(0, Math.min(n - 1, i + dir * 6)), x = p[b * 3] - p[a * 3], y = p[b * 3 + 1] - p[a * 3 + 1], l = Math.hypot(x, y); return l > 1e-6 ? [x / l, y / l] : this.ahead(road, i - dir * 6, dir);
  }
  /** The road nearest to a place, and the point of it. Bridges count only at their own height. */
  nearest(x: number, y: number, z: number): { road: number; i: number; off: number } | undefined {
    let best: { road: number; i: number; off: number } | undefined; const cx = Math.floor(x / 64), cy = Math.floor(y / 64);
    for (let ring = 0; ring < 9 && (!best || best.off > (ring - 1) * 64); ring++) for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue; const l = this.grid.get((cx + a) * 1000 + cy + b); if (!l) continue;
      for (let k = 0; k < l.length; k += 2) { const p = this.land.roads[l[k]].points, o = l[k + 1] * 3, off = Math.hypot(p[o] - x, p[o + 1] - y) + (Math.abs(p[o + 2] - z) > 4 ? 40 : 0); if (!best || off < best.off) best = { road: l[k], i: l[k + 1], off }; }
    }
    return best;
  }
  /** The leg on which point `i` lies when driven in the direction `dir`. */
  private on(road: number, i: number, dir: number) { const s = this.stops[road]; let k = 0; while (k < s.length - 2 && (dir > 0 ? s[k + 1] <= i : s[k + 1] < i)) k++; return this.first.get(`${road},${dir},${k}`)!; }
  /** What it costs to get from the end of every leg to the goal. Worked out once for each goal. */
  private costs(g: Spot, heavy: boolean): Float64Array {
    const key = `${g.road},${g.i},${g.dir},${heavy}`; let all = this.known.get(key); if (all) return all; if (this.known.size > 60) this.known.clear();
    const goal = this.on(g.road, g.i, g.dir), into = Math.abs(this.along[g.road][g.i] - this.along[g.road][this.legs[goal].from]), wait = new Queue(this.legs.length); all = wait.cost;
    const reach = (leg: number, cost: number) => { for (const p of this.back[leg]) wait.put(p, cost + this.legs[p].out.find(o => o.leg === leg)!.turn * (heavy ? 1.6 : 1)); }; reach(goal, into);
    for (let leg = wait.take(); leg >= 0; leg = wait.take()) reach(leg, all[leg] + (heavy ? this.legs[leg].heavy : this.legs[leg].cost));
    this.known.set(key, all); return all;
  }
  /** The way from a car at `x, y, z` that points along `hx, hy`. */
  way(x: number, y: number, z: number, hx: number, hy: number, g: Spot, heavy = false): Way | undefined {
    const at = this.nearest(x, y, z); if (!at) return; const { road, i } = at, [ax, ay] = this.ahead(road, i, 1), facing = ax * hx + ay * hy >= 0 ? 1 : -1, costs = this.costs(g, heavy), w = (l: Leg) => (heavy ? l.heavy : l.cost) / Math.max(1, l.long);
    let best = Infinity, dir = facing, straight = false;
    for (const d of [facing, -facing]) {
      const leg = this.on(road, i, d), l = this.legs[leg], turn = d === facing ? 0 : [AVENUE, BOULEVARD].includes(this.land.roads[road].kind) ? NEVER : ROUND * (heavy ? 3 : 1), here = this.along[road][i]; let c = Math.abs(this.along[road][l.to] - here) * w(l) + costs[leg] + turn, s = false;
      if (road === g.road && d === g.dir && (g.i - i) * d >= -3 && this.on(g.road, g.i, g.dir) === leg) { c = Math.abs(this.along[road][g.i] - here) * w(l) + turn; s = true; } if (c < best) { best = c; dir = d; straight = s; }
    }
    if (best === Infinity) return;
    const points = [x, y], out: Way = { points, far: 0, turns: [] }, goal = this.on(g.road, g.i, g.dir), walk = (r: number, a: number, b: number) => { const p = this.land.roads[r].points, s = Math.sign(b - a) || 1; for (let k = a + s * 2; (b - k) * s > 0; k += s * 5) points.push(p[k * 3], p[k * 3 + 1]); points.push(p[b * 3], p[b * 3 + 1]); out.far += Math.abs(this.along[r][b] - this.along[r][a]); };
    if (dir !== facing) out.turns.push({ far: 0, turn: 2, name: this.land.roads[road].name }); let leg = this.on(road, i, dir), from = i;
    for (let k = 0; k < 90; k++) {
      const l = this.legs[leg]; if (leg === goal && (k > 0 || straight)) { walk(l.road, from, g.i); return out; } walk(l.road, from, l.to);
      let next = -1, least = Infinity, turned = 0; for (const o of l.out) { const c = o.turn * (heavy ? 1.6 : 1) + (o.leg === goal ? Math.abs(this.along[g.road][g.i] - this.along[g.road][this.legs[goal].from]) : (heavy ? this.legs[o.leg].heavy : this.legs[o.leg].cost) + costs[o.leg]); if (c < least) { least = c; next = o.leg; turned = o.turn; } }
      if (next < 0) return; const n = this.legs[next]; if (turned >= 18) { const a = this.ahead(l.road, l.to, -l.dir), b = this.ahead(n.road, n.from, n.dir), cross = -a[0] * b[1] + a[1] * b[0]; out.turns.push({ far: out.far, turn: n.road === l.road ? 2 : cross > 0 ? 1 : -1, name: this.land.roads[n.road].name }); }
      leg = next; from = n.from;
    }
  }
  /** The place by the curb at point `i`. The numbers of the houses count from the start of the street, even ones on its right. */
  spot(road: number, i: number, dir: number): Spot {
    const r = this.land.roads[road], p = r.points, [hx, hy] = this.ahead(road, i, dir), off = LANE[r.kind], out = HALF_WIDTH[r.kind] + 1.25, at = (d: number) => [p[i * 3] + hy * d, p[i * 3 + 1] - hx * d], [x, y] = at(off), [a, b] = at(out), z = levelAt(this.land, x, y, p[i * 3 + 2] + 1);
    return { road, i, dir, x, y, z, heading: Math.atan2(hy, hx), walk: [a, b, levelAt(this.land, a, b, z + 1)], name: `${2 * Math.max(1, Math.round(this.along[road][i] / 7)) + +(dir < 0)} ${r.name}` };
  }
  /** Whether a car can stop there: not at a junction, in a bend, on a level crossing or on a bridge. */
  free(road: number, i: number, room = 15): boolean {
    const { city, roads } = this.land, n = roads[road].points.length / 3; if (i <= 12 || i >= n - 12) return false; const [ax, ay] = this.ahead(road, i - 6, 1), [bx, by] = this.ahead(road, i + 6, 1); return Math.abs(ax * by - ay * bx) < 0.09 && !city!.meetings[road].some(m => Math.abs(m.i - i) < room) && !city!.crossings.some(c => c.road === road && Math.abs(c.i - i) < 26) && !city!.humps.some(h => h.road === road && Math.abs(h.i - i) < 6);
  }
  /** How far it is, in m along the best way, from a car to the start of every leg, and to places ahead of it on its own one. */
  private reachFrom(c: From, heavy: boolean): (road: number, i: number, dir: number) => number {
    const at = this.nearest(c.x, c.y, c.z); if (!at) return () => Infinity; const { road, i } = at, [ax, ay] = this.ahead(road, i, 1), dir = ax * c.hx + ay * c.hy >= 0 ? 1 : -1, wait = new Queue(this.legs.length), far = new Float64Array(this.legs.length).fill(Infinity), here = this.along[road][i], own = this.on(road, i, dir);
    const go = (leg: number, cost: number, long: number) => { for (const o of this.legs[leg].out) if (wait.put(o.leg, cost + o.turn * (heavy ? 1.6 : 1))) far[o.leg] = long; }, rest = (leg: number) => Math.abs(this.along[road][this.legs[leg].to] - here); go(own, rest(own), rest(own)); // nobody is sent to a place for which they would have to turn round first
    for (let leg = wait.take(); leg >= 0; leg = wait.take()) go(leg, wait.cost[leg] + (heavy ? this.legs[leg].heavy : this.legs[leg].cost), far[leg] + this.legs[leg].long);
    return (r, k, d) => { const leg = this.on(r, k, d); return leg === own && r === road && (k - i) * dir > 0 ? Math.abs(this.along[r][k] - here) : far[leg] + Math.abs(this.along[r][k] - this.along[r][this.legs[leg].from]); };
  }
  /** Those of `all` to which the way from a car is `far` meters long, or nearly so. */
  within(from: From, all: Spot[], far: [number, number], heavy = false): { spot: Spot; far: number }[] { const to = this.reachFrom(from, heavy); return all.map(spot => ({ spot, far: to(spot.road, spot.i, spot.dir) })).filter(o => o.far >= far[0] && o.far <= far[1]); }
  /** A free place by the curb whose way from the car is `far` meters long: from, to. `kinds`: of the roads it may be on. */
  pick(from: From, far: [number, number], kinds: number[], dice: () => number, heavy = false): Spot | undefined {
    const roads = this.land.roads.flatMap((r, k) => (kinds.includes(r.kind) ? [k] : [])), all = roads.map(k => this.along[k][this.along[k].length - 1]), sum = all.reduce((a, b) => a + b, 0), want = far[0] + (far[1] - far[0]) * dice(), to = this.reachFrom(from, heavy); let best: [number, number, number] | undefined, off = Infinity;
    for (let t = 0; t < 700 && off > 40; t++) {
      let d = dice() * sum, k = 0; while (k < roads.length - 1 && d > all[k]) d -= all[k++]; const road = roads[k], i = Math.min(this.along[road].length - 1, Math.round(d / 2)), dir = dice() < 0.5 ? 1 : -1, long = to(road, i, dir), p = this.land.roads[road].points; if (Math.hypot(p[i * 3] - from.x, p[i * 3 + 1] - from.y) < Math.min(120, far[0] * 0.6)) continue; // not where one stands, only once around the block
      if (Math.abs(long - want) < off && this.free(road, i)) { off = Math.abs(long - want); best = [road, i, dir]; }
    }
    return best && this.spot(...best);
  }
}
/** Leads a car to its goal. The way stays the same while the car keeps to it, also while it turns at a junction; whoever leaves it gets a new one. */
export class Guide {
  far = 0; next?: Turn; private streets: Streets; private heavy: boolean; private way?: Way; private at = 0; private lost = 0; private goal?: Spot;
  constructor(streets: Streets, heavy: boolean) { this.streets = streets; this.heavy = heavy; }
  drop() { this.way = undefined; this.far = 0; this.next = undefined; }
  /** Called about once a second. Gives what is left of the way: x, y of its points. */
  look(c: From, goal: Spot): number[] {
    if (goal !== this.goal) { this.goal = goal; this.way = undefined; } let p = this.way?.points, on: number[] = [0, 0], best = Infinity, gone = 0, long = 0;
    if (p) for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy) || 1e-6, u = Math.max(0, Math.min(l, ((c.x - p[i]) * dx + (c.y - p[i + 1]) * dy) / l)), d = Math.hypot(p[i] + dx / l * u - c.x, p[i + 1] + dy / l * u - c.y); if (long + u > this.at - 25 && long < this.at + 120 && d < best - 0.01) { best = d; on = [i, u / l]; gone = long + u; } long += l; }
    this.lost = p && best > 17 ? this.lost + 1 : 0; if (!p || best > 45 || this.lost > 1) { this.way = this.streets.way(c.x, c.y, c.z, c.hx, c.hy, goal, this.heavy); this.lost = 0; p = this.way?.points; gone = 0; on = [0, 0]; } if (!p) return []; this.at = gone;
    const w = this.way!, i = on[0], from = [p[i] + (p[i + 2] - p[i]) * on[1], p[i + 1] + (p[i + 3] - p[i + 1]) * on[1]]; this.far = Math.max(0, w.far - gone); const t = w.turns.find(t => t.far > gone - (t.turn === 2 ? 12 : 4)); this.next = t && { ...t, far: Math.max(0, t.far - gone) }; return [...from, ...p.slice(i + 2)].map(v => Math.round(v * 10) / 10);
  }
}
/** What lies open in the search for the shortest way: the cheapest one comes out first, and each only once. */
export class Queue {
  readonly cost: Float64Array; private heap: number[] = []; private worth: number[] = []; private done: Uint8Array;
  constructor(n: number) { this.cost = new Float64Array(n).fill(Infinity); this.done = new Uint8Array(n); }
  /** Says whether that is a better way than those known so far. */
  put(k: number, cost: number): boolean {
    if (cost >= this.cost[k]) return false; this.cost[k] = cost; const { heap, worth } = this; let i = heap.length; heap.push(k); worth.push(cost);
    while (i > 0) { const p = (i - 1) >> 1; if (worth[p] <= cost) break; heap[i] = heap[p]; worth[i] = worth[p]; i = p; } heap[i] = k; worth[i] = cost; return true;
  }
  take(): number {
    const { heap, worth } = this;
    while (heap.length) {
      const k = heap[0], last = heap.pop()!, w = worth.pop()!; let i = 0; const n = heap.length;
      if (n) { for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && worth[c + 1] < worth[c]) c++; if (worth[c] >= w) break; heap[i] = heap[c]; worth[i] = worth[c]; i = c; } heap[i] = last; worth[i] = w; }
      if (!this.done[k]) { this.done[k] = 1; return k; }
    }
    return -1;
  }
}
