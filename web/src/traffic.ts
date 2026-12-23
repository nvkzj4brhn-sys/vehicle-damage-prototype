// Traffic in the nature park. Every car has a driver who follows the lanes, keeps a distance, gives way at junctions and brakes
// for whatever stands in the road. Cars far from the player just glide along their lane, which costs next to nothing. One that
// might touch something becomes a real car of beams in time, see `Sim.put`, driven by the same driver through its pedals.
import { groundAt, HALF_WIDTH, HIGHWAY, TRACK, type Land } from './land.ts';
import type { CarFile, Sim } from './sim.ts';

/** How many traffic cars can be real at once. */
export const SLOTS = 6;
export const MOST = 150;
/** Numbers per car in `pack`: place, way ahead, way up, wheel turn, steering, slot or -1, how often the car was replaced, how often it became real, paint. */
export const PACK = 15;
export const PAINTS = ['#d9dbdc', '#1c1e21', '#7d8286', '#1f5fa8', '#e8e4d8', '#5b1a1c', '#2f5a3c', '#a9aeb2', '#c9861c', '#274156'];

const PACE = [31, 20, 12.5, 7], FAST_LANE = 36;           // m/s
const LANE = [7.8, 1.75, 1.25, 0], FAST = 4.1;            // from the middle of the road, m
const BEND = 2.8, SLOWING = 2.5, HARD = 8, PULL = 2;      // m/s2: in bends, planned, most, and speeding up
const NOSE = 2.3, SIDE = 0.95;                            // half a car
const REACH = 320;                                        // how far ahead a way is planned, m
const TURN_OFF = [0.35, 0.3, 0.35, 0];                    // how often a car leaves a road of this sort where it could
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

interface Junction { i: number; other: number; j: number; end: boolean; otherEnd: boolean } // point i of this road meets point j of the other
/** A place where a driver waits until nobody comes. `ways`: directions of travel on `road` that matter; 0 = both. */
interface Give { at: number; x: number; y: number; road: number; ways: number; waited: number; go: boolean }
interface Thing { x: number; y: number; vx: number; vy: number; hx: number; hy: number; car?: Driver; player?: boolean }

class Driver {
  // The way ahead: points of the lane, about 2 m apart.
  x: number[] = []; y: number[] = []; d: number[] = []; limit: number[] = []; on: number[] = []; way: number[] = [];
  gives: Give[] = []; tracks: { road: number; until: number }[] = [];
  end = { road: 0, i: 0, dir: 1, fast: false }; // where the plan stops for now
  at = 0; v = 0; a = 0; near = 0;                 // metres along it, speed, acceleration, and the index of the point just behind
  aside = 0; goal = 0; until = 0;                 // metres to the left of the lane: now, wanted, and up to where
  px = 0; py = 0; hx = 1; hy = 0; turn = 0; spin = 0; steer = 0;
  slot = -1; replaced = 0; real = 0; paint = 0; pace = 1;
  blocked?: Thing; held = 0; stuck = 0; calm = 0; hit = -1; wreck = false; // seconds
}

export class Traffic {
  readonly cars: Driver[] = [];
  private junctions: Junction[][];
  private locks: { dir: number; n: number }[]; // tracks are too narrow to pass: one direction at a time
  private taken: (Driver | undefined)[] = Array(SLOTS).fill(undefined);
  private want = 0; private seed = 1; private tick = 0; private clock = 0;
  private me = { x: 1e9, y: 1e9 };
  private land: Land; private settled: Float32Array; private frame: number;

  /** `settled`: xyz per node of the car standing on level ground, its middle at 0, 0. */
  constructor(land: Land, car: CarFile, settled: Float32Array, seed = 1) {
    this.land = land; this.settled = settled; this.seed = seed;
    this.frame = car.nodes.findIndex(n => n.id === car.frame.front) * 3;
    this.junctions = known.get(land) ?? findJunctions(land); known.set(land, this.junctions); this.locks = land.roads.map(() => ({ dir: 0, n: 0 }));
  }
  private dice() { this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0; return (this.seed >>> 4) % 1e6 / 1e6; }

  /** How many cars there should be. New ones appear, and spare ones vanish, far from the player. */
  setCount(n: number, sim?: Sim, away = 250) {
    this.want = clamp(Math.round(n), 0, MOST);
    while (this.cars.length > this.want) {
      let k = 0; for (let i = 1; i < this.cars.length; i++) if (this.gap(this.cars[i]) > this.gap(this.cars[k])) k = i;
      this.free(this.cars[k], sim); this.cars.splice(k, 1);
    }
    while (this.cars.length < this.want) { const c = new Driver(); this.cars.push(c); this.send(c, away); }
  }
  /** A new drive: all cars are whole again, and those too close to the start go elsewhere. */
  restart(x: number, y: number) {
    this.me = { x, y }; this.taken.fill(undefined);
    for (const c of this.cars) { c.slot = -1; if (c.wreck || c.hit >= 0 || Math.hypot(c.px - x, c.py - y) < 45) this.send(c, 250); }
  }
  private gap(c: Driver) { return Math.hypot(c.px - this.me.x, c.py - this.me.y); }

  // --- Planning the way ------------------------------------------------------------------------------------------------
  private send(c: Driver, away: number) {
    const roads = this.land.roads, weight = (r: number) => (this.dead(r) ? 0 : roads[r].points.length * [0.7, 1, 0.55, 0.12][roads[r].kind]);
    const total = roads.reduce((s, _, r) => s + weight(r), 0);
    this.letGo(c);
    for (let tries = 0; ; tries++) {
      let pick = this.dice() * total, road = 0; while ((pick -= weight(road)) > 0 && road < roads.length - 1) road++;
      const p = roads[road].points, n = p.length / 3, i = 12 + Math.floor(this.dice() * (n - 24)), dir = this.dice() < 0.5 ? -1 : 1, x = p[i * 3], y = p[i * 3 + 1];
      if (tries < 200 && (this.dead(road) || !this.open(road, dir) || Math.hypot(x - this.me.x, y - this.me.y) < away || this.cars.some(o => o !== c && Math.hypot(o.px - x, o.py - y) < 40))) continue;
      Object.assign(c, { x: [], y: [], d: [], limit: [], on: [], way: [], gives: [], tracks: [], at: 0, a: 0, near: 0, aside: 0, goal: 0, until: 0, slot: -1, blocked: undefined, held: 0, stuck: 0, calm: 0, hit: -1, wreck: false });
      c.end = { road, i, dir, fast: roads[road].kind === HIGHWAY && this.dice() < 0.4 };
      c.replaced++; c.paint = Math.floor(this.dice() * PAINTS.length); c.pace = 0.86 + 0.26 * this.dice();
      if (roads[road].kind === TRACK) this.enter(c, road, dir);
      this.plan(c); c.at = 3; c.v = Math.min(c.limit[1] * c.pace, this.slowest(c)); this.pose(c);
      return;
    }
  }
  /** A track that ends in the woods. */
  private dead(road: number) { return !this.land.roads[road].closed && this.junctions[road].filter(j => j.end).length < 2; }
  private open(road: number, dir: number) { return this.land.roads[road].kind !== TRACK || !this.locks[road].n || this.locks[road].dir === dir; }
  private enter(c: Driver, road: number, dir: number) { this.locks[road].dir = dir; this.locks[road].n++; c.tracks.push({ road, until: Infinity }); }
  private letGo(c: Driver) { for (const t of c.tracks) this.locks[t.road].n--; c.tracks = []; }

  private lane(road: number, i: number, dir: number, fast: boolean): [number, number, number, number] { // place and direction
    const r = this.land.roads[road], p = r.points, n = p.length / 3, k = (q: number) => (r.closed ? (q + (n - 1) * 2) % (n - 1) : clamp(q, 0, n - 1)) * 3, a = k(i - 1), b = k(i + 1), m = k(i);
    const l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]) * dir, tx = (p[b] - p[a]) / l, ty = (p[b + 1] - p[a + 1]) / l, off = r.kind === HIGHWAY && fast ? FAST : LANE[r.kind];
    return [p[m] + off * ty, p[m + 1] - off * tx, tx, ty];
  }
  private add(c: Driver, x: number, y: number, road: number, way: number) {
    const k = c.x.length, kind = this.land.roads[road].kind;
    if (k && Math.hypot(x - c.x[k - 1], y - c.y[k - 1]) < 0.3) return;
    c.x.push(x); c.y.push(y); c.d.push(k ? c.d[k - 1] + Math.hypot(x - c.x[k - 1], y - c.y[k - 1]) : 0); c.on.push(road); c.way.push(way);
    c.limit.push(kind === HIGHWAY && c.end.fast ? FAST_LANE : PACE[kind]);
    if (k > 3) { // slower in bends
      const ax = c.x[k - 2] - c.x[k - 4], ay = c.y[k - 2] - c.y[k - 4], bx = x - c.x[k - 2], by = y - c.y[k - 2], angle = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      const v = Math.sqrt(BEND * (c.d[k] - c.d[k - 4]) / 2 / Math.max(angle, 1e-3));
      for (let q = k - 3; q < k; q++) c.limit[q] = Math.min(c.limit[q], Math.max(v, 2.5));
    }
  }
  private plan(c: Driver) {
    const roads = this.land.roads;
    while (!c.d.length || c.d[c.d.length - 1] < c.at + REACH) {
      const e = c.end, r = roads[e.road], n = r.points.length / 3, round = n - 1;
      let next: Junction | undefined, far = Infinity;
      for (const j of this.junctions[e.road]) { const d = r.closed ? (((j.i - e.i) * e.dir) % round + round) % round : (j.i - e.i) * e.dir; if (d > 0 && d < far) { far = d; next = j; } }
      const walk = (steps: number) => { for (let k = 0; k < steps; k++) { e.i += e.dir; if (r.closed) e.i = (e.i + round) % round; const [x, y] = this.lane(e.road, e.i, e.dir, e.fast); this.add(c, x, y, e.road, e.dir); } };
      if (!c.d.length) walk(1);
      if (!next || far > 40) { walk(20); continue; }
      const turn = this.choose(c, next), o = roads[next.other], give = (road: number, ways: number) => c.gives.push({ at: c.d[c.d.length - 1], x: r.points[next!.i * 3], y: r.points[next!.i * 3 + 1], road, ways, waited: 0, go: false });
      if (!turn) { // straight on
        const minor = !next.otherEnd && r.kind > o.kind, before = Math.ceil((HALF_WIDTH[o.kind] + 5) / 2);
        if (minor && far > before) { walk(far - before); give(next.other, 0); walk(before + 4); } else walk(far + 1);
        continue;
      }
      const { dir, before, after, right } = turn;
      if (far > before) walk(far - before);
      if (next.end) give(next.other, right ? dir : 0); else if (!right) give(e.road, -e.dir);
      const k = c.x.length - 1, [, , tx, ty] = this.lane(e.road, e.i, e.dir, e.fast), i = next.j + dir * after, to = o.closed ? (i + o.points.length / 3 - 1) % (o.points.length / 3 - 1) : i;
      const [x1, y1, ux, uy] = this.lane(next.other, to, dir, false), x0 = c.x[k], y0 = c.y[k], l = Math.hypot(x1 - x0, y1 - y0), h = l * 0.42, steps = Math.ceil(l / 1.5);
      if (roads[e.road].kind === TRACK) for (const t of c.tracks) if (t.road === e.road && t.until === Infinity) t.until = c.d[k] + 6;
      if (o.kind === TRACK) this.enter(c, next.other, dir);
      c.end = { road: next.other, i: to, dir, fast: false };
      for (let s = 1; s <= steps; s++) {
        const u = s / steps, w = 1 - u, b0 = w * w * w, b1 = 3 * w * w * u, b2 = 3 * w * u * u, b3 = u * u * u;
        this.add(c, b0 * x0 + b1 * (x0 + tx * h) + b2 * (x1 - ux * h) + b3 * x1, b0 * y0 + b1 * (y0 + ty * h) + b2 * (y1 - uy * h) + b3 * y1, u < 0.5 ? e.road : next.other, u < 0.5 ? e.dir : dir);
      }
    }
  }
  /** Where to go at a junction: nothing means straight on. */
  private choose(c: Driver, j: Junction): { dir: number; before: number; after: number; right: boolean } | undefined {
    const { roads } = this.land, e = c.end, r = roads[e.road], o = roads[j.other];
    if (!j.end && (this.dice() > TURN_OFF[r.kind] || e.fast || this.dead(j.other) || (o.kind === TRACK && this.dice() < 0.6))) return;
    const n = o.points.length / 3, [, , tx, ty] = this.lane(e.road, j.end ? j.i - e.dir * 4 : j.i, e.dir, false), all = [];
    for (const dir of [1, -1]) {
      if (!o.closed && (dir > 0 ? n - 1 - j.j : j.j) < 14) continue;
      const [, , ux, uy] = this.lane(j.other, j.j + dir * (o.kind === HIGHWAY ? 0 : 4), dir, false), cross = tx * uy - ty * ux, along = tx * ux + ty * uy, right = cross < 0;
      if ((o.kind === HIGHWAY || r.kind === HIGHWAY) && !right) continue; // the highway has a strip of grass in the middle
      if (!this.open(j.other, dir)) continue;
      const slant = Math.max(0.5, Math.abs(cross)), clear = (kind: number, extra: number) => Math.ceil((HALF_WIDTH[kind] + extra) / slant / 2);
      all.push({ dir, right, sharp: along < -0.75, before: j.end ? clear(o.kind, 5) : r.kind === HIGHWAY ? 14 : 5, after: j.end ? (o.kind === HIGHWAY ? 14 : 6) : clear(r.kind, 4) });
    }
    const good = all.filter(a => !a.sharp), from = good.length ? good : j.end ? all : [];
    return from[Math.floor(this.dice() * from.length)];
  }

  // --- Driving ---------------------------------------------------------------------------------------------------------
  /** The most this car may go so that it can still slow down for every bend ahead. */
  private slowest(c: Driver) {
    let v = 99;
    for (let k = c.near, end = c.at + 30 + c.v * c.v / SLOWING / 1.6; k < c.d.length && c.d[k] < end; k++) { const w = c.limit[k] * c.pace; v = Math.min(v, Math.sqrt(w * w + 2 * SLOWING * Math.max(0, c.d[k] - c.at))); }
    return v;
  }
  /** The nearest thing in the way when driving `aside` metres left of the lane, up to `far` metres on. */
  private look(c: Driver, things: Thing[], aside: number, far: number) {
    let gap = far, what: Thing | undefined, speed = 0;
    for (const t of things) {
      if (t.car === c || (t.car && t.car.blocked?.car === c && t.car.v < 0.3 && c.v < 0.3 && this.cars.indexOf(c) < this.cars.indexOf(t.car))) continue; // two that wait for each other: one goes
      const dx = t.x - c.px, dy = t.y - c.py;
      if (dx * dx + dy * dy > (far + 8) ** 2 || dx * c.hx + dy * c.hy < -Math.max(6, far * 0.3)) continue;
      let best = 1e9, at = 0;
      for (let k = c.near; k < c.d.length && c.d[k] < c.at + far + 6; k += 2) { const q = (c.x[k] - t.x) ** 2 + (c.y[k] - t.y) ** 2; if (q < best) { best = q; at = k; } }
      if (best > 64) continue;
      for (const o of [-1.4, 0, 1.4]) { // the other car as three circles
        const x = t.x + t.hx * o, y = t.y + t.hy * o;
        for (let k = Math.max(c.near, at - 4); k < Math.min(c.d.length - 1, at + 5); k++) {
          const ex = c.x[k + 1] - c.x[k], ey = c.y[k + 1] - c.y[k], l = Math.hypot(ex, ey), u = ((x - c.x[k]) * ex + (y - c.y[k]) * ey) / l;
          if (u < 0 || u > l) continue;
          const left = (ex * (y - c.y[k]) - ey * (x - c.x[k])) / l, on = c.d[k] + u - c.at;
          if (on < 0.5 || Math.abs(left - aside) > 2 * SIDE + 0.25) continue;
          const g = on - NOSE - SIDE;
          if (g < gap) { gap = g; what = t; speed = (t.vx * ex + t.vy * ey) / l; }
        }
      }
    }
    return { gap, what, speed };
  }
  private clear(c: Driver, g: Give, things: Thing[]) {
    const fast = this.land.roads[g.road].kind === HIGHWAY ? (g.waited > 20 ? 6 : 9) : g.waited > 20 ? 3 : 5; // less patient after a while
    for (const t of things) {
      if (t.car === c) continue;
      const dx = g.x - t.x, dy = g.y - t.y, d = Math.hypot(dx, dy), v = Math.hypot(t.vx, t.vy);
      if (t.car) { if (t.car.wreck || t.car.on[t.car.near] !== g.road || (g.ways && t.car.way[t.car.near] !== g.ways)) continue; }
      else if (!t.player) continue;
      if (v > 1 && (d < 14 || ((dx * t.vx + dy * t.vy) / d / v > 0.5 && (d - 8) / Math.max(v, 4) < fast))) return false;
    }
    return true;
  }
  /** Decides how hard to speed up or brake. */
  private think(c: Driver, things: Thing[], dt: number) {
    const v = Math.max(0, c.v), wish = Math.max(0.5, c.goal || Math.abs(c.aside) > 1 ? Math.min(6, this.slowest(c)) : this.slowest(c));
    let a = v > wish ? -Math.min(HARD, 0.6 + (v - wish) * 2) : PULL * (1 - (v / wish) ** 4);
    const far = 25 + v * v / 4 + v, { gap, what, speed } = this.look(c, things, c.goal, far);
    c.blocked = what;
    const standing = !!what && Math.hypot(what.vx, what.vy) < 0.5, foreign = !!what && (!what.car || what.car.wreck || what.car.hit >= 0);
    const follow = (g: number, their: number, space: number) => { const s = space + Math.max(0, v * 1.1 + v * (v - their) / (2 * Math.sqrt(PULL * SLOWING))); a = Math.min(a, g < space * 0.6 ? -HARD : PULL * (1 - (v / wish) ** 4 - (s / Math.max(g, 0.3)) ** 2)); };
    if (what) follow(gap, speed, standing && foreign ? 8 : 2.5);
    for (const g of c.gives) if (!g.go) {
      const d = g.at - c.at;
      if (d > 60 || d < -2) continue;
      if (d < v * v / 2 / SLOWING + 4) { if (v < 0.5) g.waited += dt; if (g.waited > 60 || this.clear(c, g, things)) { g.go = true; continue; } }
      if (d < v * v / 2 / SLOWING + 12) a = Math.min(a, d < 0.4 ? -3 : v * v / 2 / d > 1.2 ? -v * v / 2 / Math.max(d - 0.2, 0.1) : v > 2.5 ? 0 : 0.6);
    }
    // Something that will not move: go around it once the other side is free.
    if (c.goal && c.at > c.until) c.goal = 0;
    c.held = standing && v < 0.4 ? c.held + dt : 0;
    if (c.held > 2.5 && foreign && !c.goal) {
      const kind = this.land.roads[c.on[c.near]].kind, over = kind === HIGHWAY ? (c.end.fast ? -3.7 : 3.7) : kind === TRACK ? 0 : LANE[kind] * 2;
      if (over && this.look(c, things, over, 80).gap >= 75) { c.goal = over; c.until = c.at + gap + 2 * NOSE + 8; }
    }
    c.stuck = v < 0.4 ? c.stuck + dt : 0;
    c.a = clamp(a, -HARD, PULL);
  }

  /** One round of `dt` seconds. The physics itself is stepped by the caller. */
  step(dt: number, sim?: Sim) {
    const things: Thing[] = []; let me: Thing | undefined;
    this.tick++; this.clock += dt;
    if (sim) for (let k = 0; k < sim.carCount; k++) {
      const w = sim.of(k), l = Math.hypot(w.hx, w.hy) || 1, t = { x: w.x, y: w.y, vx: w.vx, vy: w.vy, hx: w.hx / l, hy: w.hy / l, player: !k };
      things.push(t); if (!k) { me = t; this.me = t; }
    }
    const cars = this.cars.slice(), loose = things.slice(); // loose: what others must be real for
    for (const c of cars) {
      if (c.slot >= 0 && sim) this.sense(c, sim, dt);
      const t = { x: c.px, y: c.py, vx: c.hx * c.v, vy: c.hy * c.v, hx: c.hx, hy: c.hy, car: c };
      if (c.slot >= 0 && sim) { const w = sim.where(c.slot); t.vx = w.vx; t.vy = w.vy; if (c.wreck || c.hit >= 0) loose.push(t); }
      things.push(t);
    }
    cars.forEach((c, k) => {
      const away = this.gap(c);
      if ((c.wreck || c.stuck > 60) && away > 300) { this.free(c, sim); this.send(c, 300); return; }
      if (!c.wreck && (this.tick + k) % (away < 80 ? 3 : 12) === 0) this.think(c, things, dt * (away < 80 ? 3 : 12));
      if (c.slot >= 0 && sim) this.pedals(c, sim, dt, loose);
      else {
        c.v = Math.max(0, c.v + c.a * dt); c.at += c.v * dt; c.spin += c.v * dt / 0.31;
        const side = clamp(c.goal - c.aside, -1, 1) * Math.min(1.6, c.v * 0.42) * dt; c.aside += side;
        this.pose(c);
        if (sim && away < 260 && loose.some(t => soon(c, t))) this.makeReal(c, sim); // after moving on, as the physics has already done this round
      }
      this.keep(c);
    });
  }
  /** Forgets what lies behind and plans on. */
  private keep(c: Driver) {
    if (c.tracks.length && c.tracks[0].until < c.at) this.locks[c.tracks.shift()!.road].n--;
    while (c.gives.length && c.gives[0].at < c.at - 3) c.gives.shift();
    if (c.near > 60) { for (const l of [c.x, c.y, c.d, c.limit, c.on, c.way]) l.splice(0, 40); c.near -= 40; }
    if (c.d[c.d.length - 1] < c.at + REACH - 60) this.plan(c);
  }
  private spot(c: Driver, d: number) {
    let k = c.near; while (k < c.d.length - 2 && c.d[k + 1] <= d) k++; while (k > 0 && c.d[k] > d) k--;
    const l = c.d[k + 1] - c.d[k], u = (d - c.d[k]) / l, ex = (c.x[k + 1] - c.x[k]) / l, ey = (c.y[k + 1] - c.y[k]) / l;
    return { k, x: c.x[k] + (d - c.d[k]) * ex - c.aside * ey, y: c.y[k] + u * l * ey + c.aside * ex };
  }
  /** Puts a gliding car where its plan says: both axles on the lane. */
  private pose(c: Driver) {
    c.near = this.spot(c, c.at).k;
    const f = this.spot(c, c.at + 1.35), b = this.spot(c, c.at - 1.35), g = this.spot(c, c.at + 3.5), l = Math.hypot(f.x - b.x, f.y - b.y) || 1, hx = (f.x - b.x) / l, hy = (f.y - b.y) / l;
    c.px = (f.x + b.x) / 2; c.py = (f.y + b.y) / 2;
    const gl = Math.hypot(g.x - f.x, g.y - f.y) || 1;
    c.steer = clamp(Math.asin(clamp((hx * (g.y - f.y) - hy * (g.x - f.x)) / gl, -1, 1)), -0.6, 0.6); // the front wheels point along the lane
    c.turn = c.v * Math.tan(c.steer) / 2.7; c.hx = hx; c.hy = hy;
  }
  /** Ahead and up for a car standing on the ground at its place, and the height there. */
  private stand(c: Driver) {
    const h = (x: number, y: number) => groundAt(this.land.height, c.px + c.hx * x - c.hy * y, c.py + c.hy * x + c.hx * y, G)[0];
    const a = h(1.35, 0.75), b = h(1.35, -0.75), d = h(-1.35, 0.75), e = h(-1.35, -0.75), rise = (a + b - d - e) / 5.4, tilt = (a + d - b - e) / 3;
    const l = Math.hypot(1, rise), X = [c.hx / l, c.hy / l, rise / l], ux = -c.hx * rise + c.hy * tilt, uy = -c.hy * rise - c.hx * tilt, m = Math.hypot(ux, uy, 1);
    return { X, Z: [ux / m, uy / m, 1 / m], z: (a + b + d + e) / 4 };
  }

  // --- Real cars -------------------------------------------------------------------------------------------------------
  private makeReal(c: Driver, sim: Sim) {
    let slot = this.taken.indexOf(undefined);
    if (slot < 0) { // take the place of the one that matters least
      let far = Math.max(70, this.gap(c) + 20);
      this.taken.forEach((o, k) => { if (this.gap(o!) > far) { far = this.gap(o!); slot = k; } });
      if (slot < 0) return;
      const o = this.taken[slot]!; this.free(o, sim);
      if (o.wreck || o.hit >= 0) this.send(o, 250);
    }
    const { X, Z, z } = this.stand(c), Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], s = this.settled, at = new Float32Array(s.length);
    for (let i = 0; i < s.length; i += 3) for (let k = 0; k < 3; k++) at[i + k] = [c.px, c.py, z][k] + X[k] * s[i] + Y[k] * s[i + 1] + Z[k] * s[i + 2];
    const on = s[this.frame]; // `put` turns the car around the front of its frame
    sim.put(slot, at, [X[0] * c.v - c.hy * c.turn * on, X[1] * c.v + c.hx * c.turn * on, X[2] * c.v], c.turn);
    c.slot = slot; c.real++; c.calm = 0; c.hit = -1; this.taken[slot] = c;
  }
  private free(c: Driver, sim?: Sim) { if (c.slot < 0) return; sim?.away(c.slot); this.taken[c.slot] = undefined; c.slot = -1; }

  /** Learns from the physics where a real car is and what has happened to it. */
  private sense(c: Driver, sim: Sim, dt: number) {
    const w = sim.where(c.slot), l = Math.hypot(w.hx, w.hy) || 1, on = this.settled[this.frame] - 0.6, left = this.settled[this.frame + 1]; // the frame's middle is not quite the car's
    c.hx = w.hx / l; c.hy = w.hy / l; c.px = w.x - on * c.hx + left * c.hy; c.py = w.y - on * c.hy - left * c.hx; c.v = w.vx * c.hx + w.vy * c.hy;
    if (w.touched && c.hit < 0) c.hit = 0;
    if (c.hit >= 0) c.hit += dt;
    let best = 1e9;
    for (let k = Math.max(0, c.near - 3); k < Math.min(c.d.length - 1, c.near + 12); k++) {
      const ex = c.x[k + 1] - c.x[k], ey = c.y[k + 1] - c.y[k], m = Math.hypot(ex, ey), u = clamp(((c.px - c.x[k]) * ex + (c.py - c.y[k]) * ey) / m, 0, m), d = Math.hypot(c.px - c.x[k] - ex * u / m, c.py - c.y[k] - ey * u / m);
      if (d < best) { best = d; c.near = k; c.at = c.d[k] + u; c.aside = (ex * (c.py - c.y[k]) - ey * (c.px - c.x[k])) / m; }
    }
    if (w.peakG > 6 || w.broken > 0 || w.up < 0.5 || best > 7 || (c.hit > 8 && c.stuck > 6 && !c.blocked)) c.wreck = true;
  }
  /** Drives a real car, or lets it glide again once nothing is near. */
  private pedals(c: Driver, sim: Sim, dt: number, loose: Thing[]) {
    if (c.wreck || (c.hit >= 0 && c.hit < 2.5)) { sim.drive(c.slot, { gas: 0, brake: c.v > 0.6 ? 1 : 0, steer: 0, handbrake: 1 }); return; } // after a bump the driver stops for a moment
    const ahead = this.spot(c, c.at + 3.2 + c.v * 0.24), lane = this.spot(c, c.at + 1), aside = c.aside;
    const off = Math.abs(c.goal - aside), ease = aside + clamp(c.goal - aside, -1, 1) * Math.min(off, 1.2 + c.v * 0.06), l = Math.hypot(ahead.x - lane.x, ahead.y - lane.y) || 1;
    const x = ahead.x - (ahead.y - lane.y) / l * (ease - aside), y = ahead.y + (ahead.x - lane.x) / l * (ease - aside);
    const turn = Math.atan2(c.hx * (y - c.py) - c.hy * (x - c.px), c.hx * (x - c.px) + c.hy * (y - c.py));
    c.steer = turn;
    sim.drive(c.slot, { gas: c.a > -0.5 && !(c.v < 0.5 && c.a <= 0) ? clamp(0.03 + c.v * 0.005 + c.a * 0.13, 0, 0.7) : 0, brake: c.a < -0.5 && c.v > 0.4 ? clamp(-c.a / 9, 0, 1) : 0, steer: clamp(turn * 2.2, -1, 1), handbrake: c.v < 0.4 && c.a <= 0 ? 1 : 0 });
    // Back to gliding: undamaged and nothing near, or out of sight.
    c.calm = loose.some(t => t.car !== c && soon(c, t, 1.4)) ? 0 : c.calm + dt;
    const straight = this.spot(c, c.at + 1.35), rear = this.spot(c, c.at - 1.35), m = Math.hypot(straight.x - rear.x, straight.y - rear.y) || 1, along = ((straight.x - rear.x) * c.hx + (straight.y - rear.y) * c.hy) / m;
    if (c.calm > 0.5 && (c.hit < 0 ? along > 0.9995 && Math.abs(c.aside - c.goal) < 0.8 : this.gap(c) > 160)) { this.free(c, sim); c.hit = -1; }
  }

  slotOf(k: number) { return this.taken[k]; }
  /** Everything the picture needs, `PACK` numbers per car. */
  pack(): Float32Array {
    const out = new Float32Array(this.cars.length * PACK);
    this.cars.forEach((c, k) => { const { X, Z, z } = this.stand(c); out.set([c.px, c.py, z, ...X, ...Z, c.spin % (Math.PI * 2), c.steer, c.slot, c.replaced, c.real, c.paint], k * PACK); });
    return out;
  }
}
const G = [0, 0, 0];

/** Whether two could touch soon if they went on as they are, with room for a sudden swerve. */
function soon(c: Driver, t: Thing, more = 1) {
  const dx = t.x - c.px, dy = t.y - c.py, d2 = dx * dx + dy * dy, vx = t.vx - c.hx * c.v, vy = t.vy - c.hy * c.v, v = Math.hypot(vx, vy);
  if (d2 > ((9 + v * 0.55) * more) ** 2) return false;
  if (v < 0.5) return d2 < (5.6 * more) ** 2;
  const when = clamp(-(dx * vx + dy * vy) / (v * v), 0, 1.2);
  return (dx + vx * when) ** 2 + (dy + vy * when) ** 2 < (5.2 * more) ** 2;
}

const known = new WeakMap<Land, Junction[][]>();
/** Where roads meet, for each road. */
function findJunctions({ roads }: Land): Junction[][] {
  const all: Junction[][] = roads.map(() => []), size = (r: number) => roads[r].points.length / 3;
  const closest = (a: number, i: number, b: number) => { let best = 1e18, j = 0; const p = roads[a].points, q = roads[b].points, x = p[i * 3], y = p[i * 3 + 1]; for (let k = 0; k < q.length; k += 3) { const d = (q[k] - x) * (q[k] - x) + (q[k + 1] - y) * (q[k + 1] - y); if (d < best) { best = d; j = k / 3; } } return { best: Math.sqrt(best), j }; };
  const isEnd = (r: number, i: number) => !roads[r].closed && (i < 6 || i > size(r) - 7);
  roads.forEach((r, a) => {
    for (const i of r.closed ? [] : [0, size(a) - 1]) {
      let to = -1, near = 3, j = 0;
      roads.forEach((o, b) => { if (b === a || o.kind > r.kind) return; const c = closest(a, i, b); if (c.best < near && !isEnd(b, c.j)) { near = c.best; to = b; j = c.j; } });
      if (to < 0) continue;
      all[a].push({ i, other: to, j, end: true, otherEnd: false }); all[to].push({ i: j, other: a, j: i, end: false, otherEnd: true });
    }
    for (let b = a + 1; b < roads.length; b++) { // crossings
      let last = -99;
      for (let i = 6; i < size(a) - 6; i++) { const c = closest(a, i, b); if (c.best > 1.6 || isEnd(b, c.j) || i - last < 12) continue; last = i; all[a].push({ i, other: b, j: c.j, end: false, otherEnd: false }); all[b].push({ i: c.j, other: a, j: i, end: false, otherEnd: false }); }
    }
  });
  return all;
}

/** Node places of the car once it has settled on its springs, its middle at 0, 0. */
export async function settle(car: CarFile, make: (car: CarFile) => Promise<Sim>): Promise<Float32Array> {
  const s = await make(car); s.step(3000);
  const p = s.positions(), n = car.nodes.length; let x = 0, y = 0;
  car.nodes.forEach((q, i) => { x += (p[i * 3] - q.pos[0]) / n; y += (p[i * 3 + 1] - q.pos[1]) / n; });
  for (let i = 0; i < n; i++) { p[i * 3] -= x; p[i * 3 + 1] -= y; }
  return p;
}
