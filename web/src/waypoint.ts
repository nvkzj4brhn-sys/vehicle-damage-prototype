// The way to a place the player has picked on the map: over all roads there are, trails included, with the lane to drive in, where to turn next, and a new way for whoever leaves it.
// Not the one of the jobs (route.ts): that knows only the streets of the city, and leads to a curb.
import type { Land } from './land.ts';
import { LONG_ROAD } from './longroad.ts';
import { ASPHALT, AVENUE, BOULEVARD, DIRT, HALF_WIDTH, HIGHWAY, HOME, LANES, RAMP, STREET, TRACK } from './roads.ts';
import { Queue, type From, type Turn } from './route.ts';

/** `line`: x, y, z in the lane, every few metres. `gone`: m from its start to every point. */
export interface Trip { line: number[]; gone: number[]; far: number; turns: Turn[] }
/** Along a road from one junction to the next: `count` points from point `from` on, in the direction `dir`. */
interface Leg { road: number; dir: number; from: number; count: number; long: number; cost: number; out: { leg: number; turn: number; cost: number }[] }
interface On { road: number; i: number; off: number }

/** How much longer a metre feels there. */
const SLOW: Record<number, number> = { [HIGHWAY]: 0.6, [RAMP]: 0.8, [AVENUE]: 1, [BOULEVARD]: 1, [ASPHALT]: 0.85, [STREET]: 1.25, [HOME]: 1.4, [DIRT]: 1.5, [TRACK]: 2.6 };
const ROUND = 350, NEVER = 2500, STRIP = 400; // m that turning round is worth, the same on roads with a strip in the middle, and a turn across such a strip
const wide = (kind: number) => kind === HIGHWAY || kind === AVENUE || kind === BOULEVARD;
const CELL = 64, cell = (x: number, y: number) => Math.floor(x / CELL) * 1000 + Math.floor(y / CELL);

export class Net {
  private roads: Land['roads']; private legs: Leg[] = []; private back: number[][]; private along: Float32Array[]; private round: number[]; private stops: number[][]; private grid = new Map<number, number[]>(); private first = new Map<number, number[]>(); private last?: { key: string; cost: Float64Array };
  constructor(land: Land) {
    const roads = this.roads = land.roads, J = land.joints ?? new Int32Array(0), meet: { i: number; other: number; j: number }[][] = roads.map(() => []);
    this.round = roads.map(r => (r.closed ? r.points.length / 3 - 1 : 0)); const norm = (r: number, i: number) => (this.round[r] ? i % this.round[r] : i);
    for (let k = 0; k < J.length; k += 4) meet[J[k]].push({ i: norm(J[k], J[k + 1]), other: J[k + 2], j: norm(J[k + 2], J[k + 3]) });
    this.along = roads.map(({ points: p }) => { const n = p.length / 3, d = new Float32Array(n); for (let i = 1; i < n; i++) d[i] = d[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]); return d; });
    this.stops = roads.map((r, k) => { const s = new Set(meet[k].map(m => m.i)), n = r.points.length / 3; if (!r.closed) s.add(0).add(n - 1); else if (s.size < 2) s.add(0).add(n >> 1); return [...s].sort((a, b) => a - b); });
    const by = new Map<number, number[]>(), key = (r: number, i: number) => r * 1e5 + i; // the legs that start at a place
    this.stops.forEach((s, road) => {
      const r = roads[road], N = this.round[road], slow = SLOW[r.kind] * (r.name === LONG_ROAD.name ? 3 : 1), n = N ? s.length : s.length - 1;
      for (const dir of r.oneway ? [1] : [1, -1]) for (let k = 0; k < n; k++) { const a = s[k], b = s[(k + 1) % s.length], from = dir > 0 ? a : b, count = b > a ? b - a : b - a + N, long = this.length(road, a, count), leg = this.legs.length; this.legs.push({ road, dir, from, count, long, cost: long * slow, out: [] }); const q = key(road, from), l = by.get(q); if (l) l.push(leg); else by.set(q, [leg]); const f = this.first.get(road * 2 + +(dir > 0)); if (f) f.push(leg); else this.first.set(road * 2 + +(dir > 0), [leg]); }
    });
    this.back = this.legs.map(() => []);
    this.legs.forEach((l, k) => {
      const end = this.at(l.road, l.from + l.dir * l.count), kind = roads[l.road].kind, [bx, by_] = this.ahead(l.road, end, -l.dir), hx = -bx, hy = -by_, go = (leg: number, turn: number, cost: number) => { l.out.push({ leg, turn, cost }); this.back[leg].push(k); };
      for (const n of by.get(key(l.road, end)) ?? []) if (this.legs[n].dir === l.dir) go(n, 0, 0);
      for (const m of meet[l.road]) if (m.i === end) for (const n of by.get(key(m.other, m.j)) ?? []) {
        const [ux, uy] = this.ahead(m.other, m.j, this.legs[n].dir), cross = hx * uy - hy * ux, dot = hx * ux + hy * uy, o = roads[m.other].kind, merge = (kind === HIGHWAY && o === RAMP) || (kind === RAMP && o === HIGHWAY); if (merge ? dot < 0.7 : dot < -0.85) continue;
        const turn = merge ? (o === RAMP ? -1 : 0) : cross > 0.35 ? 1 : cross < -0.35 ? -1 : 0; go(n, turn, turn > 0 ? 34 + (kind === HIGHWAY || o === HIGHWAY ? STRIP : 0) : turn ? 18 : 4);
      }
      if (!l.out.length) for (const n of by.get(key(l.road, end)) ?? []) go(n, 2, 90); // a dead end
    });
    roads.forEach((r, road) => { for (let i = 0; i < r.points.length / 3; i += 3) { const q = cell(r.points[i * 3], r.points[i * 3 + 1]), l = this.grid.get(q); if (l) l.push(road, i); else this.grid.set(q, [road, i]); } });
  }
  private at(road: number, i: number) { const N = this.round[road], n = this.roads[road].points.length / 3; return N ? ((i % N) + N) % N : Math.max(0, Math.min(n - 1, i)); }
  /** m from point `a` on over `count` points, forwards. */
  private length(road: number, a: number, count: number) { const d = this.along[road], N = this.round[road], b = a + count; return N && b > N ? d[N] - d[a] + d[b - N] : d[b] - d[a]; }
  private ahead(road: number, i: number, dir: number): number[] {
    const p = this.roads[road].points, a = this.at(road, i), b = this.at(road, i + dir * 6), x = p[b * 3] - p[a * 3], y = p[b * 3 + 1] - p[a * 3 + 1], l = Math.hypot(x, y); return l > 1e-6 ? [x / l, y / l] : this.ahead(road, i - dir * 6, dir);
  }
  /** The road nearest to a place. Without `z` bridges count like everything else. */
  nearest(x: number, y: number, z?: number): On | undefined {
    let best: On | undefined; const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let ring = 0; ring < 40 && (!best || best.off > (ring - 1) * CELL); ring++) for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b += Math.abs(a) === ring ? 1 : 2 * ring) {
      const l = this.grid.get((cx + a) * 1000 + cy + b); if (l) for (let k = 0; k < l.length; k += 2) { const p = this.roads[l[k]].points, o = l[k + 1] * 3, off = Math.hypot(p[o] - x, p[o + 1] - y) + (z !== undefined && Math.abs(p[o + 2] - z) > 4 ? 40 : 0); if (!best || off < best.off) best = { road: l[k], i: this.at(l[k], l[k + 1]), off }; }
    }
    return best;
  }
  place({ road, i }: On): number[] { return [...this.roads[road].points.subarray(i * 3, i * 3 + 3)]; }
  kind({ road }: On) { return this.roads[road].kind; }
  name({ road }: On) { return this.roads[road].name; }
  /** The leg a point lies on when driven in the direction `dir`, and how many points into it. */
  private on(road: number, i: number, dir: number): [number, number] | undefined {
    const N = this.round[road]; for (const k of this.first.get(road * 2 + +(dir > 0)) ?? []) { const l = this.legs[k]; let d = (i - l.from) * dir; if (N) d = ((d % N) + N) % N; if (d >= 0 && d <= l.count) return [k, d]; }
  }
  private part(leg: number, from: number, to: number) { const l = this.legs[leg]; return this.length(l.road, l.dir > 0 ? this.at(l.road, l.from + from) : this.at(l.road, l.from - to), to - from); }
  /** What it costs to get from the end of every leg to the goal. */
  private costs(goals: [number, number][]): Float64Array {
    const key = goals.join(); if (this.last?.key === key) return this.last.cost; const wait = new Queue(this.legs.length), reach = (leg: number, cost: number) => { for (const p of this.back[leg]) wait.put(p, cost + this.legs[p].out.find(o => o.leg === leg)!.cost); };
    for (const [leg, d] of goals) reach(leg, this.part(leg, 0, d) * this.legs[leg].cost / Math.max(1, this.legs[leg].long)); for (let leg = wait.take(); leg >= 0; leg = wait.take()) reach(leg, wait.cost[leg] + this.legs[leg].cost); this.last = { key, cost: wait.cost }; return wait.cost;
  }
  trip(c: From, goal: On): Trip | undefined {
    const at = this.nearest(c.x, c.y, c.z); if (!at) return; const goals = [1, -1].flatMap(d => { const g = this.on(goal.road, goal.i, d); return g ? [g] : []; }), costs = this.costs(goals), into = new Map(goals), [ax, ay] = this.ahead(at.road, at.i, 1), facing = ax * c.hx + ay * c.hy >= 0 ? 1 : -1;
    let best = Infinity, leg = -1, from = 0, straight = false, turned = false;
    for (const d of [facing, -facing]) { const o = this.on(at.road, at.i, d); if (!o) continue; const [k, i] = o, l = this.legs[k], w = l.cost / Math.max(1, l.long), g = into.get(k), turn = d === facing || at.off > 12 ? 0 : wide(this.roads[at.road].kind) ? NEVER : ROUND, s = g !== undefined && g >= i, cost = (s ? this.part(k, i, g) * w : this.part(k, i, l.count) * w + costs[k]) + turn; if (cost < best) { best = cost; leg = k; from = i; straight = s; turned = d !== facing; } }
    if (best === Infinity) return; const pieces: { road: number; dir: number; from: number; count: number; turn: number }[] = []; let turn = turned ? 2 : 0;
    for (let k = 0; k < 400; k++) {
      const l = this.legs[leg], g = into.get(leg), here = g !== undefined && (k ? true : straight), to = here ? g : l.count, was = pieces.at(-1); if (k && was && turn === 0 && was.road === l.road && was.dir === l.dir) was.count += to - from; else pieces.push({ road: l.road, dir: l.dir, from: this.at(l.road, l.from + l.dir * from), count: to - from, turn }); if (here) return this.draw(pieces);
      let next = -1, least = Infinity; for (const o of l.out) { const g = into.get(o.leg), n = this.legs[o.leg], c = o.cost + Math.min(n.cost + costs[o.leg], g === undefined ? Infinity : this.part(o.leg, 0, g) * n.cost / Math.max(1, n.long)); if (c < least) { least = c; next = o.leg; turn = o.turn; } } if (next < 0) return; leg = next; from = 0;
    }
  }
  /** The lane from piece to piece, round the corners in between. */
  private draw(pieces: { road: number; dir: number; from: number; count: number; turn: number }[]): Trip {
    const line: number[] = [], turns: { at: number; turn: number; name: string }[] = [], lane = (q: { road: number; dir: number; from: number }, k: number) => { const { points: p, kind } = this.roads[q.road], i = this.at(q.road, q.from + q.dir * k) * 3, a = this.at(q.road, q.from + q.dir * (k - 1)) * 3, b = this.at(q.road, q.from + q.dir * (k + 1)) * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], l = Math.hypot(x, y) || 1; return [p[i] + LANES[kind] * y / l, p[i + 1] - LANES[kind] * x / l, p[i + 2], x / l, y / l]; };
    pieces.forEach((q, k) => {
      const kind = this.roads[q.road].kind, before = pieces[k - 1], after = pieces[k + 1], cut = (o?: { road: number }, turn = 0) => { if (!o) return 0; const other = this.roads[o.road].kind; return Math.min(q.count * 0.45, (turn ? HALF_WIDTH[other] + 4 : 4 + 3 * Math.abs(LANES[other] - LANES[kind])) / 2); }, a = Math.ceil(cut(before, q.turn)), b = Math.floor(q.count - cut(after, after?.turn));
      if (before && line.length) {
        const n = line.length, p = [line[n - 3], line[n - 2], line[n - 1]], e = lane(before, before.count - Math.min(before.count, 2)), s = lane(q, a), d = e[3] * s[4] - e[4] * s[3], along = Math.abs(d) > 0.2 ? ((s[0] - p[0]) * s[4] - (s[1] - p[1]) * s[3]) / d : -1, l = Math.hypot(s[0] - p[0], s[1] - p[1]), m = along > 0 && along < l * 1.5 ? [p[0] + e[3] * along, p[1] + e[4] * along] : [(p[0] + s[0]) / 2, (p[1] + s[1]) / 2], steps = Math.max(1, Math.round(l / 3));
        if (q.turn) turns.push({ at: line.length / 3 - 1 + (steps >> 1), turn: q.turn, name: this.roads[q.road].name }); for (let i = 1; i < steps; i++) { const u = i / steps, v = 1 - u; line.push(v * v * p[0] + 2 * u * v * m[0] + u * u * s[0], v * v * p[1] + 2 * u * v * m[1] + u * u * s[1], v * p[2] + u * s[2]); }
      } else if (q.turn) turns.push({ at: 0, turn: q.turn, name: this.roads[q.road].name });
      for (let i = a; ; i = Math.min(b, i + 2)) { line.push(...lane(q, i).slice(0, 3)); if (i >= b) break; }
    });
    const gone = [0]; for (let i = 3; i < line.length; i += 3) gone.push(gone[gone.length - 1] + Math.hypot(line[i] - line[i - 3], line[i + 1] - line[i - 2])); return { line, gone, far: gone[gone.length - 1], turns: turns.map(t => ({ far: gone[Math.min(t.at, gone.length - 1)], turn: t.turn, name: t.name })) };
  }
}

/** Where the player wants to go. `end`: the point of a road nearest to it. */
export interface Goal { x: number; y: number; name: string; end: On }
/** Follows a car along its way, and finds a new one when it takes another. */
export class Pilot {
  trip?: Trip; at = 0; off = 0; far = 0; next?: Turn; private net: Net; private goal?: Goal; private lost = 0; private wrong = 0;
  constructor(net: Net) { this.net = net; }
  /** Called a few times a second, `dt` s apart. True once it is there. */
  look(c: From & { v: number }, goal: Goal, dt: number): boolean {
    if (goal !== this.goal) { this.goal = goal; this.trip = undefined; this.lost = this.wrong = 0; } let t = this.trip, best = Infinity, i = 0, u = 0;
    const find = () => { best = Infinity; const { line: p, gone } = t!; for (let k = 0; k + 1 < gone.length; k++) { if (gone[k + 1] < this.at - 25 || gone[k] > this.at + 150) continue; const o = k * 3, dx = p[o + 3] - p[o], dy = p[o + 4] - p[o + 1], l = Math.hypot(dx, dy) || 1e-6, w = Math.max(0, Math.min(l, ((c.x - p[o]) * dx + (c.y - p[o + 1]) * dy) / l)), d = Math.hypot(p[o] + dx / l * w - c.x, p[o + 1] + dy / l * w - c.y) + Math.abs(gone[k] + w - this.at) * 0.01; if (d < best) { best = d; i = k; u = w; } } };
    if (t) { find(); const o = i * 3, p = t.line, back = i + 1 < t.gone.length && (p[o + 3] - p[o]) * c.hx + (p[o + 4] - p[o + 1]) * c.hy < -0.4 * (t.gone[i + 1] - t.gone[i]); this.lost = best > 20 && best > this.off + 8 ? this.lost + dt : 0; this.wrong = back && c.v > 4 ? this.wrong + dt : 0; }
    if (!t || this.lost > 0.7 || this.wrong > 2.5) { t = this.trip = this.net.trip(c, goal.end); this.at = this.lost = this.wrong = 0; if (t) { find(); this.off = best; } } else this.off = Math.min(this.off, best);
    const straight = Math.hypot(goal.x - c.x, goal.y - c.y); if (!t) { this.far = straight; this.next = undefined; return straight < 15; } if (t.gone.length > 1) this.at = t.gone[i] + u;
    const p = t.line, n = p.length, rest = Math.hypot(goal.x - p[n - 3], goal.y - p[n - 2]), left = t.far - this.at; this.far = Math.max(0, left) + (rest > 12 ? rest : 0); if (straight < this.far && left < 1) this.far = straight; const turn = t.turns.find(q => q.far > this.at - (q.turn === 2 ? 12 : 3)); this.next = turn && { ...turn, far: Math.max(0, turn.far - this.at) };
    return straight < 15 || (rest < 40 && left < 12 && best < 14);
  }
}
