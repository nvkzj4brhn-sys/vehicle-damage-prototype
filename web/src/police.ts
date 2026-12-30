// Police in the nature park. Patrol cars drive with the traffic until one of them sees the player speeding. Then they chase, by one idea:
// the way the player really drove, plus the road ahead of the player, is a path. Following, drawing level, a PIT, getting in front and boxing in are
// places on that path, so many metres before or behind the player and so many to the side, and they work on any road and off it.
// Whoever is not near that path finds it through the network of roads. All of them are ordinary cars, driven through their pedals.
import { BOULEVARD, CELL, groundAt, HALF, HALF_WIDTH, HIGHWAY, isSoft, SIDE, TRACK, type Land } from './land.ts';
import { fits, PARKED } from './cityways.ts';
import { kindOf, type Shape } from './fleet.ts';
import type { Sim } from './sim.ts';
import type { Driver, Thing, Traffic } from './traffic.ts';

export const LIMITS = [130, 80, 60, 40, 50, 30, 50, 50, 60]; // km/h, by the sort of road
const MIDDLE = [5.9, 1.7, 0, 0, 1.7, 1.9, 3.4, 5.8, 0];  // m: where they drive, right of the middle of the road
const WALLS = 4;                                          // m: grid of what cannot be seen through in the city
const TOLERANCE = 12;                                    // km/h
export const PATROLS = 5;                                // cars on patrol, all within NEAR metres of the player
const NEAR = 900, SEES = 170, KEEPS = 260;               // m: how far they notice speeding, and how far they can follow with their eyes
const OPEN = 480;                                        // m from the player from which a police car may appear in plain view
const STEP = 2, TRAIL = 220, AHEAD = 60;                 // m between points, and how many points are kept
const HEAT = [0, 14, 38, 85];                            // seconds of chase until the next level
const CARS = [1, 2, 3, 4];                               // chasing at once, by level
const FIERCE = [0, 12, 32, 60, 100, 150];                // the same when the chase is all there is
const CORNER = 8.8, BRAKING = 7;                         // m/s2: how hard they drive
const HIT = -3.2, BESIDE = 2.05;                         // m: where a PIT starts, their front beside the player's rear wheel
const CAUGHT = 3.5;                                      // s standing still next to them
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export type ChaseState = 'calm' | 'chase' | 'lost' | 'busted' | 'away';
/** For the page. `left`: seconds until the search is over. `limit`: km/h, 0 off the roads. */
export interface Chase { state: ChaseState; level: number; time: number; units: number; left: number; limit: number; note: string }
type Tactic = 'tail' | 'pit' | 'block' | 'side' | 'front' | 'rear';
/** What a driver needs for a chase. */
export interface Cop {
  job: 'patrol' | 'chase' | 'block'; joined: boolean; tactic: Tactic; side: number; since: number; ram: number; rest: number;
  want: number; quick: boolean; stuck: number; back: number; backs: number; turning: number; plan: number; over: number; far: number; off: number; spin: boolean; weak: number; ahead: boolean; dodge: number;
}
/** Somebody who runs away from the police: the points of the roads ahead, how bold in bends, how likely to steer round spikes, flat tires, and for how long it has not got on. */
export interface Prey extends Cop { nodes: number[]; nerve: number; dodges: number; flat: boolean; held: number; turned: number }
export const newCop = (): Cop => ({ job: 'patrol', joined: false, tactic: 'tail', side: 1, since: 0, ram: 0, rest: 0, want: 0, quick: false, stuck: 0, back: 0, backs: 0, turning: 0, plan: 0, over: 0, far: 0, off: 0, spin: false, weak: 0, ahead: false, dodge: 0 });
interface Way { x: number[]; y: number[]; z: number[]; d: number[]; limit: number[]; on: number[]; way: number[] }
const newWay = (): Way => ({ x: [], y: [], z: [], d: [], limit: [], on: [], way: [] });

/** What they know of one player: where and how fast, the way driven so far, and for how long already too fast. */
interface Watch { me: { x: number; y: number; z: number; v: number; dx: number; dy: number; hx: number; hy: number; node: number; off: number; left: number }; trail: { x: number; y: number; z: number; v: number }[]; fast: number }
const newWatch = (): Watch => ({ me: { x: 1e9, y: 1e9, z: 0, v: 0, dx: 1, dy: 0, hx: 1, hy: 0, node: 0, off: 99, left: 0 }, trail: [], fast: 0 });

export class Police {
  state: ChaseState = 'calm'; level = 0; time = 0; note = '';
  /** Set by the caller when this device is short of time: fewer cars at once. */
  tired = false;
  private land: Land; private traffic: Traffic;
  private first: number[] = []; private road: Int16Array; private links: number[][] = []; private next: Int32Array; private steps: Int32Array; private queue: Int32Array;
  private walls?: Uint8Array;
  private known = 0;                                      // points of the trail they know of
  private full = newWay(); private mark = 0;              // the path, and where on it the player is
  // Every player is watched; `me` and `trail` are those of the one they are after, or look at right now.
  /** Players with blue lights and a siren of their own. */
  readonly urgent: boolean[] = [];
  /** They know that this player tests a car or drives against the clock for a customer. */
  excused = false;
  private watched = [newWatch()]; private who = 0; private me = this.watched[0].me; private trail = this.watched[0].trail;
  private seen = { x: 0, y: 0, z: 0, v: 0 };
  private unseen = 0; private still = 0; private after = 0; private call = 0; private wait = 0; private tick = 0; private noteFor = 0;
  private shove = 0;
  private barrier?: { x: number; y: number; reached: boolean; age: number };
  private people = 1; private runner?: Thing;             // how many players there are. After them come those who race against them: who of these they are after
  /** Whom they are after, or have just stopped: a player, or one more than the number of an opponent in a race. */
  get target() { return this.who; }
  /** Those who race are given more time before it gets serious. */
  private get heat() { return this.runner || this.racing ? 2 : 1; }
  private racing = false;
  /** In the police chase as a game, see pursuit.ts: how fast the level rises, how many cars at each, from which level on they block the road, and whether they always know where the other one is. */
  fierce?: { heat: number; most: number[]; blocks: number; known: boolean };
  /** The player is one of them. And whoever runs away from them, and for how long. */
  partner = false; prey?: Driver; preyFor = 0; /** Spike strips that the runaway has noticed. */ hazards: Thing[] = [];
  private get heats() { return this.fierce ? FIERCE : HEAT; }
  private get many() { return this.fierce?.most ?? CARS; }

  constructor(land: Land, traffic: Traffic, junctions: { i: number; other: number; j: number }[][]) {
    this.land = land; this.traffic = traffic;
    let n = 0; for (const r of land.roads) { this.first.push(n); n += r.points.length / 3; }
    this.road = new Int16Array(n); this.next = new Int32Array(n).fill(-1); this.steps = new Int32Array(n); this.queue = new Int32Array(n);
    land.roads.forEach((r, k) => {
      const m = r.points.length / 3, f = this.first[k];
      for (let i = 0; i < m; i++) { this.road[f + i] = k; this.links[f + i] = [...(i ? [f + i - 1] : []), ...(i < m - 1 ? [f + i + 1] : [])]; }
      if (r.closed) { this.links[f].push(f + m - 1); this.links[f + m - 1].push(f); }
    });
    if (land.city) { // buildings
      const n = Math.ceil((SIDE - 1) * CELL / WALLS); this.walls = new Uint8Array(n * n);
      for (const s of land.city.solids) if (s.top - s.bottom > 5 && s.hy && s.hx * s.hy > 6) { const c = Math.cos(s.yaw), q = Math.sin(s.yaw); for (let a = -s.hx + 1; a < s.hx; a += 2.5) for (let b = -s.hy + 1; b < s.hy; b += 2.5) { const i = Math.floor((s.x + c * a - q * b + HALF) / WALLS), j = Math.floor((s.y + q * a + c * b + HALF) / WALLS); if (i >= 0 && j >= 0 && i < n && j < n) this.walls[j * n + i] = 1; } }
    }
    junctions.forEach((all, k) => { for (const j of all) this.links[this.first[k] + j.i].push(this.first[j.other] + j.j); });
  }

  get chasing() { return this.state === 'chase' || this.state === 'lost'; }
  get report(): Chase { return this.reportOf(0); }
  /** What player `k` is told: the other one's chase is none of theirs. */
  reportOf(k: number): Chase {
    const m = (this.watched[k] ?? this.watched[0]).me, kind = this.kind(m), r = m.off < HALF_WIDTH[kind] + 3 ? LIMITS[kind] : 0;
    if (k !== this.who) return { state: 'calm', level: 0, time: 0, units: 0, left: 0, limit: r, note: '' };
    return { state: this.state, level: this.level, time: this.time, units: this.units().length, left: Math.max(0, this.patience() - this.unseen), limit: r, note: this.noteFor > 0 ? this.note : '' };
  }
  /** km/h where player `k` is, 0 off the roads. */
  posted(k: number) { return this.reportOf(k).limit; }
  private cops() { return this.traffic.cars.filter(c => c.cop); }
  private units() { return this.traffic.cars.filter(c => c.cop?.job === 'chase' && !c.wreck); }
  private kind(m = this.me) { return this.land.roads[this.road[m.node]].kind; }
  private watch(k: number) { const w = this.watched[k]; this.who = k; this.me = w.me; this.trail = w.trail; return w; }
  private patience() { return 12 + 3 * this.level; }
  private say(s: string) { this.note = s; this.noteFor = 4; }

  /** A new drive: nobody is after the player any more. */
  reset(x: number, y: number) {
    for (const w of this.watched) { w.trail.length = 0; w.fast = 0; } this.known = 0; this.barrier = undefined; this.stop('calm'); for (const w of this.watched) { w.me.x = x; w.me.y = y; } this.watch(0); this.noteFor = 0;
  }
  private stop(state: ChaseState) {
    this.state = state; this.after = 0; this.time = 0; this.unseen = 0; this.still = 0; this.barrier = undefined; this.level = 0;
    for (const c of this.cops()) if (c.cop!.job !== 'patrol') { if (c.slot < 0 && c.cop!.job === 'block') c.gone = true; else this.traffic.rejoin(c); }
  }

  // --- Seeing ------------------------------------------------------------------------------------------------------------
  /** Whether no hill and no building is in between. */
  open(ax: number, ay: number, bx: number, by: number) {
    if (this.walls) { const s = Math.sqrt(this.walls.length), m = Math.ceil(Math.hypot(bx - ax, by - ay) / 3); for (let k = 1; k < m; k++) { const i = Math.floor((ax + (bx - ax) * k / m + HALF) / WALLS), j = Math.floor((ay + (by - ay) * k / m + HALF) / WALLS); if (i >= 0 && i < s && this.walls[j * s + i]) return false; } if (!this.land.areas || Math.max(ax, bx, -ay, -by) < 1160) return true; }
    const h = this.land.height, n = Math.ceil(Math.hypot(bx - ax, by - ay) / 9), za = groundAt(h, ax, ay, G)[0] + 1.3, zb = groundAt(h, bx, by, G)[0] + 1.1;
    for (let k = 1; k < n; k++) { const u = k / n; if (groundAt(h, ax + (bx - ax) * u, ay + (by - ay) * u, G)[0] > za + (zb - za) * u) return false; }
    return true;
  }
  private sees(c: Driver, far: number) { const d = Math.hypot(c.px - this.me.x, c.py - this.me.y); return !c.wreck && d < far && (d < 25 || this.open(c.px, c.py, this.me.x, this.me.y)); }
  /** The car they are after, in the physics: which one, or -1 while it only glides. */
  private body(sim: Sim) { return this.who < this.people ? this.who : this.runner && this.runner.slot! >= 0 ? sim.carCount + this.runner.slot! : -1; }
  /** Metres from the nearest player: only there cars have to be real. */
  private view(x: number, y: number) { let d = 1e9; for (let k = 0; k < this.people; k++) d = Math.min(d, Math.hypot(x - this.watched[k].me.x, y - this.watched[k].me.y)); return d; }
  private point(node: number) { const p = this.land.roads[this.road[node]].points, i = (node - this.first[this.road[node]]) * 3; return [p[i], p[i + 1], p[i + 2]]; }
  /** `only`: look at this road alone. */
  private nearest(x: number, y: number, only = -1, z?: number) {
    const high = this.walls ? z : undefined; // on or under a bridge
    let best = 1e18, at = 0;
    this.land.roads.forEach((r, k) => { if (only >= 0 && k !== only) return; const p = r.points, f = this.first[k]; for (let i = 0; i < p.length; i += 3) { const dx = p[i] - x, dy = p[i + 1] - y, d = dx * dx + dy * dy + (high !== undefined && Math.abs(p[i + 2] - high) > 3 ? 900 : 0); if (d < best) { best = d; at = f + i / 3; } } });
    return { node: at, off: Math.sqrt(best) };
  }
  /** Another point of the same road, `by` further on. */
  private along(node: number, by: number) {
    const k = this.road[node], r = this.land.roads[k], n = r.points.length / 3, i = node - this.first[k] + by;
    return this.first[k] + (r.closed ? ((i % (n - 1)) + n - 1) % (n - 1) : clamp(i, 0, n - 1));
  }
  private direction(node: number) { const [ax, ay] = this.point(this.along(node, -1)), [bx, by] = this.point(this.along(node, 1)), l = Math.hypot(bx - ax, by - ay) || 1; return [(bx - ax) / l, (by - ay) / l]; }

  // --- The path ----------------------------------------------------------------------------------------------------------
  private follow(t: Thing, { me: m, trail }: Watch) {
    const mine = trail === this.trail, v = Math.hypot(t.vx, t.vy), jump = Math.hypot(t.x - m.x, t.y - m.y);
    Object.assign(m, { x: t.x, y: t.y, z: t.z ?? 0, v, hx: t.hx, hy: t.hy });
    if (v > 1.5) { m.dx = t.vx / v; m.dy = t.vy / v; } else { m.dx = t.hx; m.dy = t.hy; }
    if (jump > 20) { trail.length = 0; if (mine) this.known = 0; }
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(t.x - last.x, t.y - last.y) > STEP) { trail.push({ x: t.x, y: t.y, z: m.z, v }); if (trail.length > TRAIL) { trail.shift(); if (mine) this.known = Math.max(0, this.known - 1); } }
  }
  private put(w: Way, x: number, y: number, on: number, way: number, z = this.me.z) {
    const k = w.x.length, l = k ? Math.hypot(x - w.x[k - 1], y - w.y[k - 1]) : 0;
    if (k && l < 0.8) return;
    w.x.push(x); w.y.push(y); w.z.push(z); w.d.push(k ? w.d[k - 1] + l : 0); w.on.push(on); w.way.push(way); w.limit.push(70);
  }
  /** How fast each bend can be taken. */
  private bends(w: Way, soft: boolean, driven = 0) {
    const n = w.x.length, most = CORNER * this.traffic.care ** 2;
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 4), b = Math.min(n - 1, k + 4), m = (a + b) >> 1, ax = w.x[m] - w.x[a], ay = w.y[m] - w.y[a], bx = w.x[b] - w.x[m], by = w.y[b] - w.y[m];
      const angle = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)), kind = w.on[k] < 0 ? TRACK : this.land.roads[w.on[k]].kind;
      w.limit[k] = clamp(Math.sqrt((soft || isSoft(kind) ? 0.72 : 1) * most * (w.d[b] - w.d[a]) / 2 / Math.max(angle, 1e-3)), 5, w.on[k] < 0 ? 30 : 70);
      if (k < driven) w.limit[k] = Math.max(w.limit[k], this.trail[Math.min(k, this.trail.length - 1)].v * 0.92); // the player got round it at that speed
    }
  }
  /** The player's trail as far as they know it, and what comes next. */
  private build() {
    const w = this.full = newWay(), m = this.me, sure = this.known >= this.trail.length - 1, r = this.road[m.node], kind = this.land.roads[r].kind, [tx, ty] = this.direction(m.node);
    const on = m.off < HALF_WIDTH[kind] + 3 ? r : -1, way = tx * m.dx + ty * m.dy > 0 ? 1 : -1, end = sure ? this.trail.length : this.known;
    for (let k = 0; k < end; k++) this.put(w, this.trail[k].x, this.trail[k].y, on, way, this.trail[k].z);
    if (sure) this.put(w, m.x, m.y, on, way);
    this.mark = w.x.length ? w.d[w.x.length - 1] : 0;
    if (!sure) return this.bends(w, on < 0, end);
    if (on >= 0 && Math.abs(tx * m.dx + ty * m.dy) > 0.6) { // the road ahead, as far to the side as the player is
      const [px, py] = this.point(m.node), left = clamp(way * (tx * (m.y - py) - ty * (m.x - px)), 1 - HALF_WIDTH[kind], HALF_WIDTH[kind] - 1); m.left = left;
      for (let k = 2; k < AHEAD; k++) {
        const node = this.along(m.node, way * k), [x, y, z] = this.point(node), [ux, uy] = this.direction(node);
        if (!this.land.roads[r].closed && node === this.along(m.node, way * (k - 1))) break;
        this.put(w, x - uy * way * left, y + ux * way * left, r, way, z);
      }
    } else { m.left = 0; for (let k = 1; k < 20; k++) this.put(w, m.x + m.dx * k * STEP, m.y + m.dy * k * STEP, on, way); }
    this.bends(w, on < 0, end);
  }
  /** For every point of the roads the next one on the way to `goal`. */
  private flow(goal: number) {
    const { next, steps, queue } = this; next.fill(-1); next[goal] = goal; steps[goal] = 0; queue[0] = goal;
    for (let a = 0, b = 1; a < b; a++) { const n = queue[a]; for (const o of this.links[n]) if (next[o] < 0) { next[o] = n; steps[o] = steps[n] + 1; queue[b++] = o; } }
  }
  /** The way over the roads to where the player was last seen. */
  private route(c: Driver) {
    const w = newWay(), from = this.nearest(c.px, c.py, -1, c.pz), far = Math.hypot(this.seen.x - c.px, this.seen.y - c.py);
    this.put(w, c.px, c.py, this.road[from.node], 1, c.pz);
    if (far > 14 && this.next[from.node] >= 0) {
      let n = from.node;
      for (let k = 0; k < 170 && this.next[n] !== n; k++) {
        const m = this.next[n], [ax, ay] = this.point(n), [bx, by, bz] = this.point(m), l = Math.hypot(bx - ax, by - ay) || 1, r = this.road[m], kind = this.land.roads[r].kind, side = kind === 1 ? 1.2 : MIDDLE[kind];
        if (k > 2 && l < 6) this.put(w, bx + (by - ay) / l * side, by - (bx - ax) / l * side, r, m > n ? 1 : -1, bz);
        n = m;
      }
    }
    const k = w.x.length - 1; if (k > 1 && Math.hypot(this.seen.x - w.x[k], this.seen.y - w.y[k]) < 60) this.put(w, this.seen.x, this.seen.y, w.on[k], w.way[k], this.seen.z); // the last bit to the player
    if (w.x.length < 3) { const l = far || 1; for (let k = 1; k * STEP < Math.max(8, far); k++) this.put(w, c.px + (this.seen.x - c.px) / l * k * STEP, c.py + (this.seen.y - c.py) / l * k * STEP, -1, 1); }
    for (let k = 1; w.x.length < 3; k++) this.put(w, c.px + c.hx * k * STEP, c.py + c.hy * k * STEP, -1, 1); // it is right there
    this.bends(w, false);
    Object.assign(c, w); c.near = 0; c.at = 0; c.aside = 0;
  }
  /** Straight on along its own road. */
  private cruise(c: Driver) {
    const mine = this.road[this.me.node], same = this.nearest(c.px, c.py, mine, c.pz), w = newWay(); // where a side road ends, the player's road is meant
    const { node } = same.off < HALF_WIDTH[this.land.roads[mine].kind] + 3 ? same : this.nearest(c.px, c.py, -1, c.pz), r = this.road[node], kind = this.land.roads[r].kind, [tx, ty] = this.direction(node), way = tx * c.hx + ty * c.hy > 0 ? 1 : -1, side = MIDDLE[kind];
    this.put(w, c.px, c.py, r, way, c.pz);
    for (let k = 4; k < 90; k++) { const n = this.along(node, way * k), [x, y, z] = this.point(n), [ux, uy] = this.direction(n); if (!this.land.roads[r].closed && n === this.along(node, way * (k - 1))) break; this.put(w, x + uy * way * side, y - ux * way * side, r, way, z); }
    for (let k = 1; w.x.length < 3; k++) this.put(w, c.px + c.hx * k * STEP, c.py + c.hy * k * STEP, r, way); // the road ends here
    this.bends(w, false); Object.assign(c, w); c.near = 0; c.at = 0; c.aside = 0;
  }
  /** Where a car is on its path. */
  private locate(c: Driver, w: Way) {
    let best = 1e9, k = -1, u = 0, side = 0;
    for (let i = 0; i < w.x.length - 1; i++) {
      const ex = w.x[i + 1] - w.x[i], ey = w.y[i + 1] - w.y[i], m = Math.hypot(ex, ey), q = clamp(((c.px - w.x[i]) * ex + (c.py - w.y[i]) * ey) / m, i ? 0 : -9, m), d = Math.hypot(c.px - w.x[i] - ex * q / m, c.py - w.y[i] - ey * q / m);
      if (d <= best + 0.3) { best = Math.min(best, d); k = i; u = q; side = (ex * (c.py - w.y[i]) - ey * (c.px - w.x[i])) / m; }
    }
    return { best, k, at: k < 0 ? 0 : w.d[k] + u, side };
  }

  /** 1 when a car points along the path at point `k`, 0 when across it. */
  private along2(c: Driver, w: Way, k: number) { const a = clamp(k, 0, w.x.length - 2), x = w.x[a + 1] - w.x[a], y = w.y[a + 1] - w.y[a]; return (c.hx * x + c.hy * y) / (Math.hypot(x, y) || 1); }

  // --- Parked cars, in the city --------------------------------------------------------------------------------------------
  /** Those within `far` metres: the ones still where they were parked, and with `all` also those that something has touched (`things` has them anyway). */
  private rows(x: number, y: number, far: number, all = false): Thing[] {
    const w = this.traffic.ways; if (!w) return []; const out = w.parking.near(x, y, far, k => kindOf(k).shape);
    if (all) for (const c of this.traffic.parked) if (Math.hypot(c.px - x, c.py - y) < far) out.push({ x: c.px, y: c.py, z: c.pz, vx: 0, vy: 0, hx: c.hx, hy: c.hy, shape: c.type.shape, car: c, id: -1 });
    return out;
  }
  /** Whether a police car has room there. */
  private room(x: number, y: number, hx: number, hy: number, s: Shape, gap = 0.2) { return !this.walls || fits(x, y, hx, hy, s, this.rows(x, y, 9, true), gap); }

  // --- Leading the chase -------------------------------------------------------------------------------------------------
  /** Once per round, before the drivers. */
  step(dt: number, players: Thing[], sim?: Sim, rivals: Thing[] = []) {
    if (!players.length) return;
    this.people = players.length; this.racing = rivals.length > 0; if (rivals.length) { players = players.slice(); for (const r of rivals) players[r.id] = r; }
    this.runner = this.who >= this.people ? players[this.who] : undefined; if (this.who >= this.people && (!this.runner || this.view(this.runner.x, this.runner.y) > 420)) { this.stop('calm'); this.watch(0); } // gone, or too far away to matter
    while (this.watched.length < players.length) this.watched.push(newWatch());
    if (this.watched.length > players.length) { if (this.who >= players.length) { this.stop('calm'); this.watch(0); } this.watched.length = players.length; }
    players.forEach((t, k) => this.follow(t, this.watched[k])); this.tick++;
    const body = sim ? this.body(sim) : -1; if (body < 0) this.shove = 0;
    if (sim && this.shove > 0) { const w = sim.of(body), across = Math.abs(w.vx * w.hy - w.vy * w.hx) / Math.hypot(w.hx, w.hy); if (across > 7) this.shove = Math.max(this.shove, 0.7); this.shove = this.chasing ? this.shove - dt / 1.5 : 0; sim.shove(Math.min(1, Math.max(0, this.shove) * 1.5) * 0.6, body); } // the tail stays loose for a moment
    this.noteFor -= dt;
    if (this.tick % 5) return;
    if (this.partner && !this.chasing && this.barrier && (this.barrier.age += dt * 5) > 40) this.unblock();
    const h = dt * 5; this.watched.forEach(({ me: m }, k) => { if (k < this.people || k === this.who || this.tick % 50 === k * 5 % 50) Object.assign(m, this.nearest(m.x, m.y, -1, m.z)); });
    const cops = this.cops(); if (!cops.length) { if (this.state !== 'calm') this.stop('calm'); return; }
    if (!this.chasing) {
      if (this.state !== 'calm' && (this.after += h) > (this.state === 'busted' ? 7 : 4)) this.state = 'calm';
      const before = this.who; for (let k = 0; k < this.watched.length; k++) if ((k < this.people || (players[k] && this.view(players[k].x, players[k].y) < 240)) && this.check(this.watch(k), cops, h, k)) return; this.watch(before); // whoever is caught first is the one they are after
      return;
    }
    const m = this.me; this.time += h;
    const near = this.fierce?.known && Math.hypot(m.x - this.watched[0].me.x, m.y - this.watched[0].me.y) < 380 || (this.tick % 25 === 0 ? cops.some(c => this.sees(c, KEEPS)) : this.unseen === 0);
    if (near) { if (this.state === 'lost') { this.state = 'chase'; this.say('They have seen you again'); } this.unseen = 0; } else this.unseen += h;
    if (this.unseen < 2.5) { this.known = this.trail.length; this.seen = { x: m.x, y: m.y, z: m.z, v: m.v }; } // for a moment they can guess
    else if (this.state === 'chase') { this.state = 'lost'; this.say(''); }
    if (this.unseen > this.patience()) { this.stop('away'); return; }
    let level = 0; while (level < this.heats.length - 1 && this.time > this.heats[level + 1] * (this.fierce?.heat ?? this.heat)) level++;
    this.level = Math.max(this.level, level + 1);
    this.build();
    if (this.tick % 50 === 0) this.flow(this.unseen < 2.5 ? m.node : this.nearest(this.seen.x, this.seen.y, -1, this.seen.z).node);
    const units = this.units();
    // Standing still beside them for some seconds is the end of it.
    this.still = m.v < 1.4 && units.some(c => Math.hypot(c.px - m.x, c.py - m.y) < 9 && Math.abs(c.v) < 4) ? this.still + h : Math.max(0, this.still - h * 2);
    if (this.still > CAUGHT) { this.stop('busted'); return; }
    this.lead(units, h); this.support(units, h); this.block(h, sim);
  }
  /** Whether this player, the one they look at, gives them a reason, and somebody has seen it. */
  private check(w: Watch, cops: Driver[], h: number, k = 0) {
    if (this.partner || this.fierce && k) return false; // colleagues, and whoever is told to them
    const m = w.me, kind = this.kind(), limit = m.off < HALF_WIDTH[kind] + 3 ? LIMITS[kind] : 999, over = m.v * 3.6 > limit + TOLERANCE && !this.urgent[k] && !(k === 0 && this.excused);
    const rammed = cops.find(c => c.slot >= 0 && c.since < 0.1 && m.v > 3 && Math.hypot(c.px - m.x, c.py - m.y) < 6.5), who = rammed ?? (over && this.state !== 'busted' && this.tick % 10 === 0 ? cops.find(c => this.sees(c, SEES)) : undefined);
    if (rammed && this.state !== 'busted') { this.start(rammed, 'You hit a police car'); return true; }
    if (who && this.state !== 'busted') { if ((w.fast += h * 2) > 0.5) { this.start(who, `Speeding: ${Math.round(m.v * 3.6)} km/h, limit ${limit}`); return true; } }
    else if (!over) w.fast = 0;
    return false;
  }
  private start(c: Driver, why: string) {
    this.stop('chase'); this.known = this.trail.length; this.level = 1; this.watched[this.who].fast = 0; this.call = 3; this.wait = 6; this.say(why); this.seen = { ...this.me };
    this.flow(this.me.node); this.build(); this.enlist(c);
  }
  /** Somebody has called them: the nearest one comes after player `k`, without having seen anything. False if there is none. */
  hunt(why: string, k = 0): boolean {
    const m = this.watch(k).me, c = this.cops().filter(q => !q.wreck).sort((a, b) => Math.hypot(a.px - m.x, a.py - m.y) - Math.hypot(b.px - m.x, b.py - m.y))[0]; if (!c || this.chasing) return this.chasing; this.start(c, why); return true;
  }
  private enlist(c: Driver) {
    this.traffic.leave(c); const old = c.cop!; Object.assign(old, newCop(), { job: 'chase', side: this.dice() < 0.5 ? 1 : -1 });
    c.gives = []; c.stops = []; c.goal = 0; c.passing = undefined; c.blocked = undefined; c.hurt = false; c.fixed = false;
    old.ahead = this.me.v > 5 && (c.px - this.me.x) * this.me.dx + (c.py - this.me.y) * this.me.dy > 0 && c.hx * this.me.dx + c.hy * this.me.dy > 0;
    if (old.ahead) this.cruise(c); else this.route(c);
  }
  private dice() { return this.traffic.dice(); }

  /** Gives every car its part. */
  private lead(units: Driver[], h: number) {
    const m = this.me, w = this.full, moving = m.v > 2.5, spun = Math.abs(m.dx * m.hx + m.dy * m.hy) < 0.75 && m.v > 3;
    for (const c of units) {
      const p = c.cop!; p.rest -= h; if (p.tactic !== 'pit' || p.far > -14) p.since += h; // catching up doesn't count
      const l = this.locate(c, w);
      const ahead = l.at - this.mark;
      p.joined = l.k >= 0 && l.best < (this.walls ? (p.joined ? 9 : 4.5) : p.joined ? 16 : 9) && ahead < (m.v < 2.5 ? 11 : 105) && (ahead < 4 || p.joined || c.hx * m.dx + c.hy * m.dy > 0.3) && (!this.walls || p.joined || Math.abs(c.v) < 2.5 || this.along2(c, w, l.k) > 0.97); // in town only once it is round the corner
      if (!p.joined && p.ahead) { // waits for the player further along the same road
        if (m.v > 4 && (c.px - m.x) * m.dx + (c.py - m.y) * m.dy > 0 && Math.hypot(c.px - m.x, c.py - m.y) < 380) { p.far = -99; if ((p.plan -= h) < 0) { this.cruise(c); p.plan = 1.5; } const q = this.locate(c, c); if (q.k >= 0) { c.near = q.k; c.at = q.at; c.aside = q.side; } continue; }
        p.ahead = false; p.plan = 0;
      }
      if (p.joined) { p.ahead = false; Object.assign(c, w); c.near = l.k; c.at = l.at; c.aside = l.side; p.far = ahead; }
      else { p.far = -Math.max(30, Math.hypot(c.px - m.x, c.py - m.y)); if ((p.plan -= h) < 0) { this.route(c); p.plan = p.far < -160 ? 2.5 : 0.6; } else { const q = this.locate(c, c); if (q.k >= 0) { c.near = q.k; c.at = q.at; c.aside = q.side; } } }
    }
    const close = units.filter(c => c.cop!.joined && c.cop!.far > -45 && c.cop!.far < 60 && c.slot >= 0).sort((a, b) => Math.abs(a.cop!.far) - Math.abs(b.cop!.far)), used = new Set<Tactic>();
    // The side with more room: on a road, away from its edge.
    const room = Math.abs(m.left) > 0.6 && this.kind() !== HIGHWAY ? -Math.sign(m.left) : this.kind() === HIGHWAY ? (Math.abs(m.left) > 5.8 ? Math.sign(-m.left) : Math.sign(m.left) || 1) : 0;
    const give = (c: Driver, t: Tactic) => { const p = c.cop!; used.add(t); if (p.tactic !== t) { p.tactic = t; p.since = 0; p.ram = 0; if (t === 'pit' || t === 'block') p.side = room || p.side; if (t === 'side') p.side = -(close.find(o => o !== c && (o.cop!.tactic === 'pit' || o.cop!.tactic === 'side'))?.cop!.side ?? -p.side); } };
    if (!moving || spun) { // box in: one in front, one behind, the others at the doors
      const front = close.filter(c => c.cop!.far > 1).sort((a, b) => a.cop!.far - b.cop!.far)[0] ?? (close.length > 1 ? close[close.length - 1] : undefined);
      for (const c of close) give(c, spun ? 'tail' : c === front ? 'front' : !used.has('rear') ? 'rear' : 'side');
    } else for (const c of close) {
      const p = c.cop!, t = p.tactic;
      if (p.far > 5 && p.far < 60 && !used.has('block') && (this.time > 5 || this.level > 1)) { give(c, 'block'); continue; }
      const mine = (t === 'pit' && p.since < 14) || (t === 'block' && p.since < 11) || (t === 'side' && p.since < 12);
      if (mine && !used.has(t)) { used.add(t); continue; }
      if (p.rest > 0 || (this.level === 1 && this.time < 5)) { give(c, 'tail'); continue; }
      if (t !== 'tail' && p.rest <= 0) { p.rest = t === 'pit' ? 2.5 : 1.5; give(c, 'tail'); continue; }
      const pick: Tactic[] = m.v < 7 ? ['block'] : this.level === 1 ? (this.dice() < 0.25 ? ['block', 'pit'] : ['pit', 'block']) : ['pit', 'block', 'side'];
      give(c, pick.find(q => !used.has(q) && !close.some(o => o !== c && o.cop!.tactic === q)) ?? 'tail');
    }
    let k = 0; for (const c of units) c.cop!.want = this.place(c, c.cop!.tactic === 'tail' ? k++ : 0, h);
  }
  /** Like `wish`, but where parked cars leave no room for it, on the other side, or else behind the player until there is room again. */
  private place(c: Driver, order: number, h: number): number {
    const want = this.wish(c, order), p = c.cop!; if (!this.walls || !p.joined || p.tactic === 'tail' || p.ram > 0 || this.unseen > 2.5) return want;
    const far = 14 + Math.max(0, c.v) * 1.3, rows = this.rows(c.px, c.py, far + 6), free = (aside: number) => !this.traffic.look(c, rows, aside + Math.sign(aside) * 0.25, far).what; if (!rows.length) return want;
    if (p.far < -24) { c.goal = 0; return want; } // first along the player's own way
    if (free(c.goal)) return want;
    if (p.far < -4 && Math.abs(c.goal) > 1 && free(-c.goal)) { p.side = -p.side; c.goal = -c.goal; return want; }
    p.tactic = 'tail'; p.since = 0; p.rest = Math.max(p.rest, 1); return this.wish(c, order);
  }
  /** How many metres from the player this car wants to be, along the path, and to which side. */
  private wish(c: Driver, order: number): number {
    const p = c.cop!, m = this.me, moving = m.v > 2.5; p.quick = false; p.over = 0; p.dodge = 0;
    if (!p.joined) { c.goal = this.meets(c) ? -1.3 : 0; return 0; }
    if (this.unseen > 2.5) { c.goal = 0; return 20; }
    switch (p.tactic) {
      case 'pit': {
        if (p.ram > 0) { p.quick = true; p.over = 4; c.goal = p.side * 0.1; } else c.goal = p.side * BESIDE; // `push` does the fine work
        return HIT;
      }
      case 'block': {
        const ahead = p.far > 5.6; c.goal = ahead ? 0 : p.side * 2.7;
        if (ahead) { p.over = Math.abs(c.aside) < 1.2 ? -3.2 : 1; return p.far; } // in front: slow the player down
        p.over = 2; return 9;
      }
      case 'side': c.goal = p.side * 2.15; return 0.3;
      case 'front': { const ahead = p.far > 5; c.goal = ahead ? 0 : p.side * 2.6; return ahead ? 5.3 : 7; }
      case 'rear': c.goal = 0; return -5.4;
      default: c.goal = p.far > -5 && moving ? c.aside : 0; return -8.5 - 8 * order - m.v * 0.12;
    }
  }
  /** Whether the player is coming towards this car: it waits at the side until they are past, and turns round then. */
  private meets(c: Driver) { const m = this.me, dx = c.px - m.x, dy = c.py - m.y, d = Math.hypot(dx, dy); return m.v > 5 && d < 110 && dx * m.dx + dy * m.dy > 3 && c.hx * dx + c.hy * dy < 0; }
  private support(units: Driver[], h: number) {
    // Whoever has fallen far behind is out of it.
    for (const c of units) if (Math.hypot(c.px - this.me.x, c.py - this.me.y) > 400 && this.units().length > 1) { if (c.slot < 0) c.gone = true; else this.traffic.rejoin(c); }
    if ((this.call -= h) > 0 || this.unseen > 2.5) return;
    const most = Math.min(this.many[this.level - 1], this.tired ? 2 : 9);
    if (this.units().length >= most) { this.call = 1; return; }
    this.call = this.fierce ? 3 : this.level > 2 ? 4 : 6;
    let near: Driver | undefined, best = 200; // someone on patrol nearby, or a car from elsewhere, out of sight
    for (const c of this.cops()) { const d = Math.hypot(c.px - this.me.x, c.py - this.me.y); if (c.cop!.job === 'patrol' && !c.wreck && d < best) { best = d; near = c; } }
    if (!near) {
      // By turns from the front, where it lets the player catch up, and from behind.
      this.front = !this.front; const far = Math.max(160, this.me.v * 8), at = this.hidden(this.front ? far : 110, this.front ? far + 160 : 220, this.front ? 1 : -1); if (at < 0) { this.call = 0.5; return; }
      const n = this.next[at], [x, y, z] = this.point(at), [bx, by] = this.point(n), l = Math.hypot(bx - x, by - y) || 1, way = this.front ? -1 : 1, hx = (bx - x) / l * way, hy = (by - y) / l * way;
      const kind = this.land.roads[this.road[at]].kind, side = MIDDLE[kind];
      if (!this.room(x + hy * side, y - hx * side, hx, hy, kindOf(0).shape, 0.4)) { this.call = 0.5; return; }
      near = this.traffic.hire(); Object.assign(near, { px: x + hy * side, py: y - hx * side, pz: z, hx, hy, v: this.front ? Math.max(8, this.me.v * 0.6) : 22 });
    }
    this.enlist(near); if (this.units().length > 1) this.say('Support is on its way');
  }
  /** A place on a road between `from` and `to` metres from the player, ahead (1) or behind (-1), that cannot be seen from there, if there is one. */
  private front = false;
  private hidden(from: number, to: number, side: number) {
    let at = -1;
    for (let k = 0; k < 60; k++) {
      const n = Math.floor(this.dice() * this.road.length), [x, y] = this.point(n), d = Math.hypot(x - this.me.x, y - this.me.y);
      if (this.next[n] < 0) continue;
      let q = n, s = this.steps[n]; const goal = (from + this.dice() * (to - from)) / STEP; while (s > goal && this.next[q] !== q) { q = this.next[q]; s--; } // walk towards the player
      const [a, b] = this.point(q), e = Math.hypot(a - this.me.x, b - this.me.y);
      if (((a - this.me.x) * this.me.dx + (b - this.me.y) * this.me.dy) * side < e * 0.3 && this.me.v > 5) continue;
      if (s * STEP < from || e < from * 0.75 || this.traffic.cars.some(c => Math.hypot(c.px - a, c.py - b) < 25)) continue;
      if (this.who >= this.people && this.view(a, b) < 300) continue; // nor by the player
      if (!this.open(a, b, this.me.x, this.me.y)) return q; if (side < 0 || e > OPEN) { at = q; if (d > 0 && k > 45) return q; } // ahead and in plain view only as a dot
    }
    return at;
  }
  /** Two cars across the road ahead. */
  private block(h: number, sim?: Sim, ordered = false): boolean {
    const m = this.me, b = ordered ? undefined : this.barrier;
    if (b) {
      const d = Math.hypot(b.x - m.x, b.y - m.y); b.age += h; if (d < 45) b.reached = true;
      if (!(b.reached && d > 60) && d < 700 && b.age < 60) return false;
      for (const c of this.cops()) if (c.cop!.job === 'block') { if (!c.wreck && d < 200 && this.units().length < this.many[this.level - 1]) this.enlist(c); else c.gone = true; }
      this.barrier = undefined; this.wait = this.fierce ? 9 : 14; return false;
    }
    if (!ordered && (this.level < (this.fierce?.blocks ?? 3) || this.tired || (this.wait -= h) > 0 || this.unseen > 0) || m.v < (ordered ? 5 : 12) || m.off > HALF_WIDTH[this.kind()] || this.kind() === TRACK) return false;
    const [tx, ty] = this.direction(m.node), way = tx * m.dx + ty * m.dy > 0 ? 1 : -1; if (Math.abs(tx * m.dx + ty * m.dy) < 0.7) return false;
    this.wait = 3; let at = -1, how: number[][] = []; const highway = this.kind() === HIGHWAY || this.kind() === BOULEVARD, car = kindOf(0).shape;
    // Each car: m to the left of the middle, its angle, m further on. Between two rows of parked cars they stand one behind the other.
    const ways = highway ? [[[-8.2, 1.25, 0], [-3.6, -1.25, 0]]] : [[[-2.05, 1.25, 0], [2.05, -1.25, 0]], [[-0.85, 1.15, -2.3], [0.85, -1.15, 2.3]]];
    const put = (n: number, [left, turn, on]: number[], way1 = way) => { const [x, y, z] = this.point(n), [ux, uy] = this.direction(n).map(v => v * way1), cs = Math.cos(turn), sn = Math.sin(turn); return { px: x - uy * left + ux * on, py: y + ux * left + uy * on, pz: z, hx: ux * cs - uy * sn, hy: uy * cs + ux * sn }; };
    let facing = way; if (ordered) for (const [n, w] of this.route2(75, m.v * 4)) { const big = this.land.roads[this.road[n]].kind, some = big === HIGHWAY || big === BOULEVARD ? [[[-8.2, 1.25, 0], [-3.6, -1.25, 0]]] : [[[-2.05, 1.25, 0], [2.05, -1.25, 0]], [[-0.85, 1.15, -2.3], [0.85, -1.15, 2.3]]], [x, y] = this.point(n); if (this.traffic.cars.some(c => Math.hypot(c.px - x, c.py - y) < 16)) continue; const fit = some.find(l => l.every(c => { const o = put(n, c, w); return this.room(o.px, o.py, o.hx, o.hy, car, 0.1); })); if (!fit) continue; at = n; how = fit; facing = w; if (!this.view(x, y) || this.view(x, y) > 60) break; }
    else for (let q = Math.ceil(Math.max(190, m.v * 7) / STEP); q < 230 + Math.max(0, m.v - 25) * 3; q += 6) { const n = this.along(m.node, way * q), [x, y] = this.point(n); if (n === this.along(m.node, way * (q + 8))) break; if (Math.hypot(x - m.x, y - m.y) < 150) continue; const fit = ways.find(w => w.every(c => { const o = put(n, c); return this.room(o.px, o.py, o.hx, o.hy, car, 0.1); })); if (!fit) continue; at = n; how = fit; if (!this.open(x, y, m.x, m.y)) break; }
    if (at < 0) return false;
    const [x, y, z] = this.point(at);
    if (this.traffic.cars.some(c => Math.hypot(c.px - x, c.py - y) < 16)) return false;
    for (const one of how) {
      const c = this.traffic.hire(); Object.assign(c.cop!, newCop(), { job: 'block' });
      Object.assign(c, put(at, one, facing), { v: 0, a: 0, at: 0, near: 0, aside: 0, goal: 0, gives: [], stops: [], tracks: [], fixed: true, turn: 0, steer: 0 });
      const w = newWay(); this.put(w, c.px, c.py, this.road[at], way, z); this.put(w, c.px + c.hx * 2, c.py + c.hy * 2, this.road[at], way, z); Object.assign(c, w);
      if (sim) c.stuck = 0;
    }
    this.barrier = { x, y, reached: false, age: 0 }; this.say('Road block ahead'); return true;
  }

  // --- For the chase as a game: see pursuit.ts --------------------------------------------------------------------------------
  /** One of them comes from behind and is after the player at once. */
  arrive(why: string) {
    const m = this.watch(0).me; if (this.chasing) return; Object.assign(m, this.nearest(m.x, m.y, -1, m.z)); const [tx, ty] = this.direction(m.node), way = tx * m.dx + ty * m.dy > 0 ? 1 : -1; let c: Driver | undefined;
    for (let q = 32; q < 80 && !c; q += 4) { const at = this.along(m.node, -way * q), [x, y, z] = this.point(at), [ux, uy] = this.direction(at).map(v => v * way), side = MIDDLE[this.kind()], px = x + uy * side, py = y - ux * side; if (Math.hypot(px - m.x, py - m.y) < 45 || !this.room(px, py, ux, uy, kindOf(0).shape, 0.4) || this.traffic.cars.some(o => Math.hypot(o.px - px, o.py - py) < 12)) continue; c = this.traffic.hire(); Object.assign(c, { px, py, pz: z, hx: ux, hy: uy, v: Math.max(12, m.v) }); }
    c ??= this.cops().filter(q => !q.wreck).sort((a, b) => Math.hypot(a.px - m.x, a.py - m.y) - Math.hypot(b.px - m.x, b.py - m.y))[0]; if (c) this.start(c, why);
  }
  /** A road block for the runaway, on the player's word. */
  order(): boolean { const c = this.prey; if (!c || this.watched.length < 2) return false; const was = this.who; this.watch(1); Object.assign(this.me, this.nearest(c.px, c.py, -1, c.pz)); this.unblock(); const ok = this.block(0, undefined, true); if (!this.chasing) this.watch(was); return ok; }
  /** A road block that is no longer needed. */
  private unblock() { for (const c of this.cops()) if (c.cop!.job === 'block') c.gone = true; this.barrier = undefined; }
  /** Where a spike strip can lie in front of whoever is being chased: over a good half of the road, on one side of it. */
  ahead(): { x: number; y: number; z: number; ux: number; uy: number; half: number } | undefined {
    if (this.partner) { for (const [n, way] of this.route2(55, (this.prey?.v ?? 0) * 3)) { const o = this.across(n, way); if (o) return o; } return; }
    const w = this.watched[0]; if (!w) return; const m = w.me; Object.assign(m, this.nearest(m.x, m.y, -1, m.z)); const kind = this.kind(m), [tx, ty] = this.direction(m.node); if (m.v < 6 || m.off > HALF_WIDTH[kind] + 1 || Math.abs(tx * m.dx + ty * m.dy) < 0.7) return; const way = tx * m.dx + ty * m.dy > 0 ? 1 : -1;
    for (let q = Math.ceil(Math.max(90, m.v * 3.8) / STEP); q < 170; q += 4) { const at = this.along(m.node, way * q); if (at === this.along(m.node, way * (q + 6))) break; const o = this.across(at, way); if (o) return o; }
  }
  /** Places on the way that the runaway will take, at least `from` meters ahead or `by`, not at a junction: the point of the road, and which way it comes. */
  private *route2(from: number, by: number): Generator<[number, number]> { const c = this.prey, n = c?.prey?.nodes; if (!c || !n) return; for (let i = 4, far = 0; i < n.length - 5; i++) { const [x, y] = this.point(n[i]); far = Math.hypot(x - c.px, y - c.py); if (far < Math.max(from, by) || i % 3) continue; if ([-4, -2, 2, 4].some(k => this.road[n[i + k]] !== this.road[n[i]])) continue; yield [n[i], n[i + 1] > n[i] ? 1 : -1]; } }
  /** A strip over a good half of the road at this point, for somebody who comes along `way`. */
  private across(at: number, way: number) {
      const [x, y, z] = this.point(at), kind = this.land.roads[this.road[at]].kind, wide = HALF_WIDTH[kind], [ux, uy] = this.direction(at).map(v => v * way), right = kind === HIGHWAY || this.dice() < 0.7, half = kind === HIGHWAY ? 4.2 : Math.min(3.4, wide * 0.62), off = (right ? 1 : -1) * (kind === HIGHWAY ? 5.9 : wide - half); if (this.traffic.cars.some(c => Math.hypot(c.px - x, c.py - y) < 5)) return; return { x: x + uy * off, y: y - ux * off, z, ux: uy, uy: -ux, half };
  }
  /** Somebody of this kind runs away from the player, who is the police. False if there is no room for it. */
  flee(kind: number, nerve: number, dodges: number): boolean {
    const m = this.watched[0].me; Object.assign(m, this.nearest(m.x, m.y, -1, m.z)); const [tx, ty] = this.direction(m.node), way = tx * m.dx + ty * m.dy > 0 ? 1 : -1, shape = kindOf(kind).shape;
    for (const d of [way, -way]) for (let q = 32; q < 110; q += 3) {
      const at = this.along(m.node, d * q), [x, y, z] = this.point(at), [ux, uy] = this.direction(at).map(v => v * d), side = MIDDLE[this.land.roads[this.road[at]].kind], px = x + uy * side, py = y - ux * side; if (Math.hypot(px - m.x, py - m.y) < 55 || Math.hypot(px - m.x, py - m.y) > 230 || !this.room(px, py, ux, uy, shape, 0.4) || this.traffic.cars.some(o => Math.hypot(o.px - px, o.py - py) < 14)) continue;
      const c = this.traffic.hire(); c.cop = undefined; c.kind = kind; c.type = kindOf(kind); c.paint = Math.floor(this.dice() * 9); c.prey = { ...newCop(), nodes: [at], nerve, dodges, flat: false, held: 0, turned: 0 }; Object.assign(c, { px, py, pz: z, hx: ux, hy: uy, v: 14 }); this.prey = c; this.preyFor = 0; this.lay(c); return true;
    }
    return false;
  }
  /** It has been stopped, or is gone. The car stays where it is until nobody sees it. */
  letGo() { const c = this.prey; if (!c) return; this.prey = undefined; c.prey = undefined; this.hazards = []; c.wreck = true; c.gone = true; this.traffic.guests = []; if (this.chasing) { this.stop('calm'); this.watch(0); } }
  /** The road ahead of a runaway: on at every junction, wherever it likes, only not back and not into a dead end. */
  private lay(c: Driver) {
    const p = c.prey!, n = p.nodes; let best = 1e9, k = 0; for (let i = 0; i < n.length; i++) { const [x, y, z] = this.point(n[i]), d = Math.hypot(x - c.px, y - c.py) + (Math.abs(z - c.pz) > 3 ? 30 : 0); if (d < best) { best = d; k = i; } } n.splice(0, Math.max(0, k - 1));
    const far = (a: number, b: number) => { const [ax, ay] = this.point(a), [bx, by] = this.point(b); return [bx - ax, by - ay]; }, leads = (from: number, to: number) => { let a = from, b = to; for (let i = 0; i < 45; i++) { const o = this.links[b].filter(q => q !== a); if (!o.length) return false; if (o.length > 1 && i > 3) return true; [a, b] = [b, o[0]]; } return true; }, soft = (q: number) => { const r = this.land.roads[this.road[q]].kind; return r === TRACK ? 0.02 : isSoft(r) ? 0.2 : 1; };
    while (n.length < 110) {
      const a = n[n.length - 1], b = n[n.length - 2], [hx, hy] = b === undefined ? [c.hx, c.hy] : n.length > 4 ? far(n[n.length - 5], a) : far(b, a), l = Math.hypot(hx, hy) || 1, o = this.links[a].filter(q => !n.slice(-6).includes(q)).map(q => { const [x, y] = far(a, q), m = Math.hypot(x, y) || 1, on = (x * hx + y * hy) / m / l; return { q, on, w: on < -0.35 ? 0 : (0.25 + Math.max(0, on)) * soft(q) * (leads(a, q) ? 1 : 0.001) * (this.road[q] === this.road[a] ? 1 : 1.3) }; });
      const all = o.reduce((s, e) => s + e.w, 0); if (all <= 0) { if (o.length) { n.push(o[0].q); continue; } break; } let d = this.dice() * all; const e = o.find(e => (d -= e.w) < 0) ?? o[0]; n.push(e.q);
    }
    const w = newWay(); n.forEach((q, i) => { const s = n[Math.min(n.length - 1, i + 1)], r = n[Math.max(0, i - 1)], [ax, ay] = this.point(r), [bx, by] = this.point(s), l = Math.hypot(bx - ax, by - ay) || 1, [x, y, z] = this.point(q), kind = this.land.roads[this.road[q]].kind, side = MIDDLE[kind]; this.put(w, x + (by - ay) / l * side, y - (bx - ax) / l * side, this.road[q], s > q ? 1 : -1, z); });
    for (let i = 1; w.x.length < 3; i++) this.put(w, c.px + c.hx * i * STEP, c.py + c.hy * i * STEP, this.road[n[0]], 1, c.pz); this.bends(w, false); for (let i = 0; i < w.limit.length; i++) w.limit[i] = Math.min(62, w.limit[i] * p.nerve); Object.assign(c, w); const q = this.locate(c, c); c.near = Math.max(0, q.k); c.at = q.at; c.aside = q.side;
  }
  /** Its driver, twenty times a second: where it is on its way, and whether it has to turn round. */
  private run(c: Driver, h: number) {
    const p = c.prey!; this.preyFor += h; const q = this.locate(c, c); if (q.k >= 0) { c.near = q.k; c.at = q.at; c.aside = q.side; } p.far = 0; if (!c.d.length || c.d[c.d.length - 1] - c.at < 130 || q.best > 14 || (p.plan -= h) < 0) { p.plan = 4; this.lay(c); }
    const m = this.watched[0].me, front = (m.x - c.px) * c.hx + (m.y - c.py) * c.hy, near = Math.hypot(m.x - c.px, m.y - c.py); p.held = Math.abs(c.v) < 3 && c.a < 4 ? p.held + h : Math.max(0, p.held - h); p.turned -= h;
    if ((p.held > 2.2 || (near < 40 && front > 6 && m.v > 5 && m.dx * c.hx + m.dy * c.hy < -0.6 && this.dice() < 0.01)) && p.turned < 0) { p.held = 0; p.turned = 9; p.nodes = [this.nearest(c.px, c.py, -1, c.pz).node]; const [hx, hy] = [c.hx, c.hy]; c.hx = -hx; c.hy = -hy; this.lay(c); c.hx = hx; c.hy = hy; } // back the way it came
  }
  /** How fast it goes, and round whom. */
  private away(c: Driver, things: Thing[]) {
    const p = c.prey!, brake = BRAKING * this.traffic.care ** 2 * 0.95; let v = p.flat ? 13 : Math.min(c.type.top * 1.15, 34 + 14 * p.nerve); for (let k = c.near, end = c.at + 14 + c.v * c.v / brake / 1.4; k < c.d.length && c.d[k] < end; k++) v = Math.min(v, Math.sqrt((p.flat ? Math.min(c.limit[k], 12) : c.limit[k]) ** 2 + 2 * brake * Math.max(0, c.d[k] - c.at)));
    const far = 16 + Math.max(0, c.v) * 2.1, others = this.hazards.concat(things).filter(t => t.car !== c && !(t.player && t.id === 0 && (t.x - c.px) * c.hx + (t.y - c.py) * c.hy < 0)); if (this.walls) others.push(...this.rows(c.px, c.py, far + 8)); c.goal = 0; const hit = this.traffic.look(c, others, 0, far); if (!hit.what) { p.dodge = 0; return v; }
    const kind = c.on[c.near] >= 0 ? this.land.roads[c.on[c.near]].kind : 1, w = HALF_WIDTH[kind] + (this.walls ? -0.6 : 1.2), mid = -MIDDLE[kind]; let goal = 0, gap = hit.gap, speed = hit.speed;
    for (const o of [p.dodge, 2.6, 3.6, 5.2, -1.6, 7, -2.8, 9]) { if (!o || mid + o > w || mid + o < -w) continue; const q = this.traffic.look(c, others, o, far); if (!q.what || q.gap > gap + 10) { goal = o; gap = q.what ? q.gap : 99; speed = q.speed; if (!q.what) break; } }
    p.dodge = goal; c.goal = goal; if (gap < 90) v = Math.min(v, Math.max(0, speed) + Math.sqrt(1.5 * brake * Math.max(0, gap - 2.5))); const now = this.traffic.look(c, others, c.aside, far); if (now.what && Math.abs(goal - c.aside) > 0.6) v = Math.min(v, Math.max(0, now.speed) + 4 + Math.sqrt(1.5 * brake * Math.max(0, now.gap - 1))); return v;
  }

  // --- Driving -----------------------------------------------------------------------------------------------------------
  /** How fast this car should go now. */
  private pace(c: Driver, things: Thing[]) {
    const p = c.cop!, m = this.me, brake = BRAKING * this.traffic.care ** 2, hurry = c.slot < 0 ? 1 + 0.4 * clamp((Math.hypot(c.px - m.x, c.py - m.y) - 130) / 60, 0, 1) : 1; let v = 70; // out of sight they catch up
    for (let k = c.near, end = c.at + 12 + c.v * c.v / brake / 1.5; k < c.d.length && c.d[k] < end; k++) v = Math.min(v, Math.sqrt((c.limit[k] * hurry) ** 2 + 2 * brake * Math.max(0, c.d[k] - c.at)));
    if (p.joined) {
      const e = p.want - p.far, base = this.unseen > 2.5 ? 8 : m.v, near = Math.sign(e) * Math.min(Math.abs(e) * 0.9, Math.sqrt(1.3 * brake * Math.abs(e)));
      v = Math.min(p.quick ? v * 1.2 : v, Math.max(0, base + near + p.over));
      if (this.unseen > 2.5) v = Math.min(v, Math.sqrt(brake * Math.max(0, c.d[c.d.length - 1] - 3 - c.at)));
    } else if (p.ahead) v = Math.min(v, Math.max(8, m.v * (Math.hypot(c.px - m.x, c.py - m.y) < 160 ? 0.88 : 0.6)), Math.sqrt(2 * brake * Math.max(0, c.d[c.d.length - 1] - c.at - 5)));
    else v = Math.min(v, Math.sqrt(1.4 * brake * Math.max(0, c.d[c.d.length - 1] - c.at - 7)) + m.v, this.meets(c) ? 13 : 99);
    if (p.joined && p.far > -3 && p.tactic === 'tail' && m.v > 2.5) v = Math.min(c.limit[c.near], clamp(c.v, m.v - 11, m.v - 5)); // lets the player go by
    if (this.walls && c.slot >= 0 && c.x.length > 1) { const straight = this.along2(c, c, c.near); if (straight < 0.97 || (p.joined && p.far < -14 && Math.abs(c.aside - c.goal) > 1.8)) v = Math.min(v, straight < 0.85 ? 6.5 : 10); } // still turning in: a street has no room to swing wide
    // Everybody else on the way: past them if there is room, else behind them.
    const far = 12 + Math.max(0, c.v) * 1.9, mine = (t: Thing) => (t.player && t.id === this.who) || (p.quick && !!t.car?.cop), others = things.filter(t => !mine(t) && t.car !== c); if (this.walls) others.push(...this.rows(c.px, c.py, far + 8));
    const hit = this.traffic.look(c, others, c.goal, far);
    if (hit.what) {
      const row = hit.what.id === PARKED || (hit.what.car?.stall ?? -1) >= 0, tactical = p.joined && p.far > -14 && !hit.what.car?.fixed && !row; const from = c.goal - p.dodge, w = c.on[c.near] >= 0 ? HALF_WIDTH[this.land.roads[c.on[c.near]].kind] + 0.4 : 99, mid = p.joined ? m.left : -1.2; let goal = c.goal, gap = hit.gap, speed = hit.speed;
      if (!tactical) for (const o of row ? [1.3, -1.3, 2.9, -2.9, 4.4, -4.4] : [2.9, -2.9, 4.4, -4.4]) { if (Math.abs(mid + from + o) > w) continue; const q = this.traffic.look(c, others, from + o, far); if (!q.what || q.gap > gap + 12) { goal = from + o; p.dodge = o; gap = q.what ? q.gap : 99; speed = q.speed; if (!q.what) break; } }
      c.goal = goal;
      if (gap < 90) v = Math.min(v, Math.max(0, speed) + Math.sqrt(2 * 0.7 * brake * Math.max(0, gap - 2)));
      const now = this.traffic.look(c, others, c.aside, far); if (now.what && Math.abs(goal - c.aside) > 0.6) v = Math.min(v, Math.max(0, now.speed) + 3 + Math.sqrt(1.4 * brake * Math.max(0, now.gap - 1)));
    }
    return v;
  }
  /** A PIT, from where both cars are right now: draw level with the rear wheel, then turn into it and keep pushing until the tail goes. Returns the speed for it. */
  private push(c: Driver, dt: number, sim: Sim) {
    const p = c.cop!, m = this.me, dx = c.px - m.x, dy = c.py - m.y, on = dx * m.dx + dy * m.dy, left = m.dx * dy - m.dy * dx, slip = Math.abs(Math.atan2(m.hx * m.dy - m.hy * m.dx, m.hx * m.dx + m.hy * m.dy));
    if (p.ram > 0) {
      p.ram -= dt; p.quick = true;
      const body = this.body(sim); if (left * p.side < 2 && body >= 0 && sim.of(body).g > 0.03) this.shove = 1;
      if (slip > 0.7 || p.ram <= 0 || left * p.side < -0.8 || on < -6.5) { p.ram = 0; p.quick = false; p.rest = slip > 0.7 ? 5 : 2; p.tactic = 'tail'; p.since = 0; }
      return m.v + clamp((HIT + 0.5 - on) * 4, -1, 10);
    }
    if (Math.abs(on - HIT) < 0.8 && Math.abs(left - p.side * BESIDE) < 0.55 && Math.abs(c.v - m.v) < 3.5 && m.v > 5 && slip < 0.3) { p.ram = 2.4; p.quick = true; this.say('PIT manoeuvre'); }
    return m.v + clamp((HIT - on) * 1.1, -6, 8);
  }
  /** Moves a car that takes part in a chase. */
  drive(c: Driver, dt: number, things: Thing[], sim?: Sim) {
    const p = (c.cop ?? c.prey)!, away = Math.hypot(c.px - this.me.x, c.py - this.me.y), seen = this.who < this.people ? away : this.view(c.px, c.py);
    if (p.job === 'block') {
      if (sim && c.slot < 0 && seen < 95) this.traffic.makeReal(c, sim, true);
      if (c.slot >= 0 && sim) sim.drive(c.slot, { gas: 0, brake: 0, steer: 0, handbrake: 1 });
      return;
    }
    if (c.wreck) { if (c.slot >= 0 && sim) sim.drive(c.slot, { gas: 0, brake: 0, steer: c.steer, handbrake: Math.abs(c.v) < 0.6 ? 1 : 0.3 }); return; }
    if (c.prey && this.tick % 5 === 2) this.run(c, dt * 5);
    if ((this.tick + c.id) % 3 === 0) c.a = c.prey ? this.away(c, things) : this.pace(c, things); // here: the speed it wants
    const want = p.tactic === 'pit' && p.joined && c.slot >= 0 && away < 9 && this.unseen === 0 ? this.push(c, dt, sim!) : c.a;
    if (c.slot < 0) {
      c.v += clamp(want - c.v, -BRAKING * dt, (c.v < 25 ? 5 : 2.5) * dt); c.v = Math.max(0, c.v); c.at += c.v * dt; c.spin += c.v * dt / 0.31;
      const over = clamp(c.goal - c.aside, -1, 1) * Math.min(3, c.v * 0.3) * dt, by = Math.sign(over) * 0.3, s = c.type.shape; if (!over || this.room(c.px - c.hy * by, c.py + c.hx * by, c.hx, c.hy, s, 0) || !this.room(c.px, c.py, c.hx, c.hy, s, 0)) c.aside += over; // not sideways into parked cars
      this.traffic.pose(c);
      if (sim && seen < 120 && (seen < 30 || this.room(c.px, c.py, c.hx, c.hy, s, 0))) { this.traffic.makeReal(c, sim, true); }
      return;
    }
    if (!sim) return;
    // Backing off from whatever it is stuck on.
    if (p.back > 0) { p.back -= dt; if (this.walls && p.turning && c.v < -0.3 && !this.room(c.px - c.hx * (0.4 + c.v * c.v / 10), c.py - c.hy * (0.4 + c.v * c.v / 10), c.hx, c.hy, c.type.shape, 0.1)) p.back = 0; sim.drive(c.slot, { gas: 0, brake: p.back > 0.25 ? 0.75 : 0, steer: -Math.sign(p.turning || c.steer || 1) * (p.backs % 3 === 2 ? -0.5 : 0.5), handbrake: 0 }); return; }
    p.stuck = want > 2.5 && Math.abs(c.v) < 0.8 ? p.stuck + dt : Math.max(0, p.stuck - dt);
    if (p.stuck > 1.3) { p.stuck = 0; p.back = 1.5 + 0.4 * p.backs; if (++p.backs > 5 || (p.backs > 2 && away > 150 && !c.prey)) { c.wreck = true; } return; }
    if (c.v > 12) p.backs = 0;
    p.weak = !(c.prey && c.prey.flat) && want > c.v + 7 && c.v < 11 && !p.turning ? p.weak + dt : Math.max(0, p.weak - dt); if (p.weak > 7) { c.wreck = true; return; } // too damaged to keep up
    const reach = p.turning ? 10 : p.quick ? 3.2 + Math.max(0, c.v) * 0.3 : 3.6 + Math.max(0, c.v) * 0.4, ahead = this.traffic.spot(c, c.at + reach), lane = this.traffic.spot(c, c.at + reach - 2);
    const l = Math.hypot(ahead.x - lane.x, ahead.y - lane.y) || 1, slope = p.quick ? 0.3 : Math.min(0.4, 4.2 * this.traffic.care ** 2 / Math.max(c.v, 1)), ease = clamp(c.goal - c.aside, -reach * slope, reach * slope);
    const x = ahead.x - (ahead.y - lane.y) / l * ease, y = ahead.y + (ahead.x - lane.x) / l * ease, dx = x - c.px, dy = y - c.py, turn = Math.atan2(c.hx * dy - c.hy * dx, c.hx * dx + c.hy * dy);
    if (Math.abs(turn) > 1.15 || (p.turning && Math.abs(turn) > 0.5)) { // it has to turn round
      if (!p.turning) { // across the road, not into the woods beside it
        const { node } = this.nearest(c.px, c.py), [x, y] = this.point(node), left = c.hx * (y - c.py) - c.hy * (x - c.px);
        p.turning = Math.abs(turn) > 2 && Math.abs(left) > 0.4 ? Math.sign(left) : Math.sign(turn); p.off = 0;
      }
      // Fast enough, the tail comes round with the handbrake; else in a tight circle.
      if (!p.spin && c.v > 9 && c.v < 15.5 && Math.abs(turn) > 1.9 && (!this.walls || !this.rows(c.px + c.hx * 8, c.py + c.hy * 8, 11).length)) p.spin = true;
      if (p.spin && (Math.abs(turn) < 0.8 || c.v < 1.5 && Math.abs(c.slide) < 0.5)) p.spin = false;
      const slow = c.v < 5.5; c.steer += clamp((slow || p.spin ? p.turning * 0.6 : 0) - c.steer, -5 * dt, 5 * dt);
      if (p.spin) { sim.drive(c.slot, { gas: 0, brake: 0, steer: c.steer, handbrake: Math.abs(c.steer) > 0.2 ? 1 : 0 }); return; }
      if (this.walls && slow && c.v > 0.3 && !p.spin && !this.room(c.px + c.hx * (0.4 + c.v * c.v / 10), c.py + c.hy * (0.4 + c.v * c.v / 10), c.hx, c.hy, c.type.shape, 0.1)) { p.back = 1.6; p.off = 1; } // back again before the parked cars
      if ((p.off -= dt) < 0 && slow && c.v > 0) { p.off = 0.1; const n = this.nearest(c.px, c.py); if (n.off > HALF_WIDTH[this.land.roads[this.road[n.node]].kind] + 3.5) { p.back = 1.7; p.off = 3; } }
      sim.drive(c.slot, { gas: slow ? clamp((4.8 - c.v) * 0.25, 0, 0.6) : 0, brake: slow ? 0 : 0.6, steer: c.steer, handbrake: 0 }); return;
    }
    p.turning = 0; p.spin = false;
    let angle = Math.atan(5.4 * Math.sin(clamp(turn, -1.5, 1.5)) / Math.max(4, Math.hypot(dx, dy)));
    if (p.quick) angle = -p.side * clamp(0.07 + 31 / (c.v * c.v + 1), 0, 0.5); // hard into the other car
    c.steer += clamp(clamp(angle, -0.58, 0.58) - c.steer, -3.5 * dt, 3.5 * dt);
    const e = want - c.v, stay = want < 0.6 && c.v < 1;
    sim.pushing(c.slot, p.ram > 0);
    sim.drive(c.slot, { gas: e > -0.3 && !stay ? clamp(0.12 + c.v * 0.006 + e * 0.35, 0, 1) : 0, brake: e < (p.tactic === 'pit' ? -0.3 : -0.6) && c.v > 0.5 ? clamp(p.tactic === 'pit' && away < 9 ? (-e - 0.2) * 0.2 : (-e - 0.4) * 0.09, 0, 0.6) : 0, steer: c.steer, handbrake: stay ? 1 : 0 });
    if (seen > (c.prey ? 240 : 190) && !c.hurt) this.traffic.free(c, sim);
  }
  /** Whether police with their siren on come up behind this one. For fire engines see siren.ts. */
  siren(c: Driver) {
    if (!this.chasing) return false;
    for (const o of this.traffic.cars) { if (o.cop?.job !== 'chase' || o.wreck) continue; const dx = c.px - o.px, dy = c.py - o.py, on = dx * c.hx + dy * c.hy; if (on > 0 && on < 60 && Math.abs(c.hx * dy - c.hy * dx) < 7 && o.hx * c.hx + o.hy * c.hy > 0.5 && o.v > c.v) return true; }
    return false;
  }
}
const G = [0, 0, 0];
export { NEAR as PATROL_AREA };
