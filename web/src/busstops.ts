// Bus stops: where they are, and who gets on and off there. A visit is a few numbers, see `VISIT`; where everybody stands and walks follows from them and the time alone, so the physics, the picture,
// the replay and a second player all see the same. How a bus gets there and away again is in traffic.ts. In the physics' z-up space.
import { AVENUE, BOULEVARD, HALF_WIDTH, type Land } from './land.ts';
import { climbed } from './doors.ts';
import { BUS, DOORS } from './garage/bus.ts';
import { RAIL_Y } from './cityplan.ts';
import { roadside } from './roadside.ts';

/** `road`, `i`, `dir`: the nearest point of the road, and which way the bus comes. `rest`: m from that point on to where its middle stands. `x`, `y`, `z`: where people wait. `hx`, `hy`: the way the bus goes. `walk`: the line people walk on, a point every 2 m, from `back` m before the stop to `ahead` m after it. */
export interface Halt { road: number; i: number; dir: number; rest: number; x: number; y: number; z: number; hx: number; hy: number; shelter: boolean; walk: number[][]; back: number; ahead: number }
/** What the physics tells of one stop: which; how many buses have been there; when the last one opened its doors, s, far in the past if none; when it closed them; when the one before did; where it stood: x, y and heading; and of the one before when it opened them, and when the one before that had closed them. */
export const VISIT = 10;
/** Somebody at a stop. `far`: m walked, for the legs; `up`: m above the ground, on the way into a bus. */
export interface Passenger { id: number; look: number; x: number; y: number; z: number; yaw: number; far: number; up: number }

const FRONT = (DOORS[0].back + DOORS[0].front) / 2, MIDDLE = (DOORS[1].back + DOORS[1].front) / 2, SIDE = 1.55, IN = 0.6; // m: the doors, from the middle of a bus; and right before them and behind them, to its side
const PACE = 1.35, NEXT = 1.05, OPENS = 0.8, WAITS = 5, MOST = 5; // m/s on foot; s between two through the same door, until a door is open, and that a driver waits for somebody who is nearly there; and who wait at most
const WALK = 34; // m from a stop, where they come into view
const NEVER = -1e6;
const length = (way: number[][]) => way.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - way[i - 1][0], p[1] - way[i - 1][1]) : 0), 0);
const dice = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453; return x - Math.floor(x); };

const close = (p: ArrayLike<number>, x: number, y: number, than: number) => { for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - x) < than && Math.abs(p[i + 1] - y) < than && Math.hypot(p[i] - x, p[i + 1] - y) < than) return true; return false; };
const known = new WeakMap<Land, Halt[]>();
/** The shelters on the big streets of the city, or the signs in the park. */
export function haltsOf(land: Land): Halt[] {
  let all = known.get(land); if (all) return all; known.set(land, all = []);
  const add = (road: number, x: number, y: number, z: number | undefined, shelter: boolean) => { // where the people wait, or the sign
    const p = land.roads[road].points, n = p.length / 3; let best = 1e18, i = 0; for (let k = 1; k < n - 1; k++) { const d = (p[k * 3] - x) ** 2 + (p[k * 3 + 1] - y) ** 2; if (d < best) { best = d; i = k; } }
    const ex = p[i * 3 + 3] - p[i * 3 - 3], ey = p[i * 3 + 4] - p[i * 3 - 2], l = Math.hypot(ex, ey), dx = x - p[i * 3], dy = y - p[i * 3 + 1], dir = dx * ey - dy * ex > 0 ? 1 : -1, hx = ex / l * dir, hy = ey / l * dir;
    if (Math.abs(Math.sqrt(best) - HALF_WIDTH[land.roads[road].kind]) > 4 || (land.roads[road].oneway && dir < 0)) return;
    const back = shelter ? 0 : 2.3, deep = shelter ? 0 : 0.5, sx = x - hx * back + hy * deep, sy = y - hy * back - hx * deep, z0 = z ?? p[i * 3 + 2] + 0.15, off = Math.sqrt(best) + deep, fore = dx * hx + dy * hy - back; // beside the sign, not in it
    const walk: number[][] = [], reach = [0, 0]; // up to the next street
    for (const way of [-1, 1]) for (let m = way < 0 ? 2 : 0; m <= WALK; m += 2) {
      const f = i + dir * (fore + way * m) / 2, k = Math.floor(f), u = f - k; if (k < 2 || k > n - 4) break; const q = [0, 1].map(c => p[k * 3 + c] + (p[k * 3 + 3 + c] - p[k * 3 + c]) * u), tx = p[k * 3 + 3] - p[k * 3], ty = p[k * 3 + 4] - p[k * 3 + 1], t = Math.hypot(tx, ty) * dir;
      const w = [q[0] + ty / t * off, q[1] - tx / t * off]; if (m > 6 && land.roads.some((o, r) => r !== road && close(o.points, w[0], w[1], HALF_WIDTH[o.kind] + 2.5))) break; if (way < 0) walk.unshift(w); else walk.push(w); reach[+(way > 0)] = m;
    }
    all!.push({ road, i, dir, rest: fore - FRONT, x: sx, y: sy, z: z0, hx, hy, shelter, walk, back: reach[0], ahead: reach[1] });
  };
  if (land.city) for (const t of land.city.things) {
    if (t.kind !== 'shelter' || land.city.crossings.some(c => Math.hypot(c.x - t.x, RAIL_Y - t.y) < 60)) continue; // not beside the railway: whoever waits behind a bus must not stand on it
    let best = 1e18, road = -1;
    land.roads.forEach((r, k) => { if (r.kind === AVENUE || r.kind === BOULEVARD) for (let i = 0; i < r.points.length; i += 3) { const d = (r.points[i] - t.x) ** 2 + (r.points[i + 1] - t.y) ** 2; if (d < best) { best = d; road = k; } } }); if (road >= 0) add(road, t.x, t.y, undefined, true);
  }
  const from = land.areas?.[0].road ?? 0; if (from || !land.city) for (const s of roadside(land).signs) if (s.kind === 'bus') add(land.roads.findIndex((r, k) => k >= from && r.name === s.road), s.x, s.y, s.z, false);
  return all;
}

/** Somebody of those who set out for the stop after visit `n`, which ended at `left`: when they set out and are there, s, the way they walk, where they stand, and which way they look then. */
interface Comer { id: number; look: number; sets: number; at: number; way: number[][]; stand: number[]; face: number }
/** A point beside a bus that stands there: m ahead of its middle, and to the right of it. */
const beside = (bx: number, by: number, heading: number) => { const c = Math.cos(heading), s = Math.sin(heading); return (x: number, side = SIDE) => [bx + c * x + s * side, by + s * x - c * side]; };
type Beside = ReturnType<typeof beside>;
/** The way into a bus, and the way out of it to the pavement. */
const wayIn = (stand: number[], door: Beside) => [stand, door(FRONT), door(FRONT, IN), door(FRONT - 1.3, 0.35)], OUT = MIDDLE - FRONT - 0.95;
const wayOut = (h: Halt, door: Beside) => [door(MIDDLE + 1, 0.35), door(MIDDLE, IN), door(MIDDLE), place(h, OUT, 0.4)];
/** When the one with number `q` gets up from the seat, s after the doors begin to open: so that everybody steps onto the pavement in time. */
const rises = (q: number, way: number[][]) => OPENS + 2.3 + q * NEXT - length(way) / PACE;
/** What somebody looks like who gets off at visit `n`. */
const outLook = (k: number, q: number, n: number) => Math.floor(dice(k * 3 + q, n + 0.4) * 1000);
/** A place at a stop: m along the walk from where people wait, and m from there towards the street. */
function place(h: Halt, d: number, s: number) {
  const f = (d + h.back) / 2, i = Math.max(0, Math.min(h.walk.length - 2, Math.floor(f))), a = h.walk[i], b = h.walk[i + 1], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, u = f - i;
  return [a[0] + tx * u - ty / l * s, a[1] + ty * u + tx / l * s];
}
/** The way along the walk, which can be bent. */
const trail = (h: Halt, d: number, to: number, s: number) => { const n = Math.max(1, Math.ceil(Math.abs(to - d) / 6)); return Array.from({ length: n }, (_, i) => place(h, d + (to - d) * (i + 1) / n, s)); };
const ends = (h: Halt, side: number) => (side > 0 ? h.ahead : -h.back) * 0.97, sideOf = (a: number, b: number) => (dice(a, b) < 0.5 ? 1 : -1);
const LANE = -1.3; // m: people walk there, behind the shelter

function comers(h: Halt, k: number, n: number, left: number): Comer[] {
  return Array.from({ length: Math.floor(dice(k + 0.5, n) * (MOST + 0.99)) }, (_, q) => {
    const odd = n & 1, d = (q % 2 ? -1 : 1) * Math.ceil(q / 2) * 0.85 + 0.42 * odd + (dice(k + q, n + 3) - 0.5) * 0.2, s = 0.3 - 0.65 * odd + (dice(q, k + n) - 0.5) * 0.15, side = sideOf(q, k + n), lane = LANE - 0.45 * dice(q + 0.4, n), from = ends(h, side), stand = place(h, d, s); // those of the next bus stand in a second row
    const way = [place(h, from, lane), ...trail(h, from, d + side * 3.2, lane), stand], sets = left + 2 + (q + dice(k * 9 + q, n)) * (8 + 14 * dice(k, n + 0.3));
    return { id: n % 9 * 10 + q, look: Math.floor(dice(k * 5 + q, n + 0.9) * 1000), sets, at: sets + length(way) / PACE, way, stand, face: Math.atan2(h.hx, -h.hy) + (dice(q + 0.2, k) - 0.5) * 0.9 }; // face: towards the street
  });
}
/** Those who come too late for a bus that opens its doors at `t`, and will take the next one. */
const late = (l: Comer[], t: number) => l.filter(c => c.sets < t && c.at >= t + WAITS);
/** Who gets on then, and when each goes to the door. `missed`: those who missed the one before. */
const riders = (l: Comer[], missed: Comer[], t: number) => [...missed, ...l.filter(c => c.at < t + WAITS)].map((c, i) => ({ c, goes: Math.max(t + OPENS + 0.5 + i * NEXT, c.at) }));

/** How many get off at visit `n`. */
const leave = (k: number, n: number) => Math.floor(dice(k + 0.7, n + 0.1) * 4.5);

/** Somebody who gets on or off. */
export interface Change { on: boolean; look: number; at: number; goes?: number }
/** The buses at the stops. */
export class Stops {
  readonly halts: Halt[]; private n: Int32Array; private times: Float64Array; private stood: Float64Array; // times: opened, left, before, was, older; see VISIT
  constructor(land: Land) { this.halts = haltsOf(land); const h = this.halts.length; this.n = Int32Array.from({ length: h }, (_, k) => 2 + k % 7); this.times = new Float64Array(h * 5).fill(NEVER); this.stood = new Float64Array(h * 3); }
  /** A bus opens its doors at `t`. Gives how long it has to stand, s. */
  open(k: number, t: number, x: number, y: number, heading: number) {
    const h = this.halts[k], T = this.times.subarray(k * 5, k * 5 + 5), [was, before, older] = T, n = this.n[k]++; T.set([t, Infinity, before, was, older]); this.stood.set([x, y, heading], k * 3);
    return Math.max(5.5, ...riders(comers(h, k, n, before), late(comers(h, k, n - 1, older), was), t).map(r => r.goes - t + 3.6), OPENS + 1.5 + leave(k, n + 1) * NEXT) + 2 * dice(k + 0.1, n);
  }
  /** Who goes through the doors of the bus that has just come, in order of time. `at`: when they have reached their seat, or leave it, s; `goes`: when they set out for the door: not anymore once it is shut. */
  through(k: number): Change[] {
    const h = this.halts[k], [opened, , before, was, older] = this.times.subarray(k * 5, k * 5 + 5), n = this.n[k], door = beside(this.stood[k * 3], this.stood[k * 3 + 1], this.stood[k * 3 + 2]), out = wayOut(h, door);
    const off = Array.from({ length: leave(k, n) }, (_, q): Change => ({ on: false, look: outLook(k, q, n), at: opened + rises(q, out) })), on = riders(comers(h, k, n - 1, before), late(comers(h, k, n - 2, older), was), opened).map(({ c, goes }): Change => ({ on: true, look: c.look, goes, at: goes + length(wayIn(c.stand, door)) / PACE }));
    return [...off, ...on].sort((a, b) => a.at - b.at);
  }
  close(k: number, t: number) { this.times[k * 5 + 1] = Math.min(this.times[k * 5 + 1], t); }
  /** As seen from there, up to `far` metres, `VISIT` numbers for each. `by`: s from the clock of the traffic to that of the picture. */
  pack(from: { x: number; y: number }[], by: number, far = 170): Float64Array | undefined {
    const out: number[] = []; this.halts.forEach((h, k) => { if (!from.some(m => Math.hypot(m.x - h.x, m.y - h.y) < far)) return; const [opened, left, before, was, older] = this.times.subarray(k * 5, k * 5 + 5).map(t => t + by); out.push(k, this.n[k], opened, left, before, ...this.stood.subarray(k * 3, k * 3 + 3), was, older); });
    return out.length ? Float64Array.from(out) : undefined;
  }
}

/** A car people get out of the way of: its middle, which way it looks, how fast it goes, m/s, and its size, m. */
export interface Bump { x: number; y: number; hx: number; hy: number; vx: number; vy: number; long: number; wide: number }
/** Everybody at the stops at `t`, s. Whoever would be hit by one of `cars` steps aside. */
export function passengers(halts: Halt[], visits: Float64Array | undefined, t: number, cars: Bump[] = []): Passenger[] {
  const out: Passenger[] = []; if (!visits) return out;
  for (let o = 0; o + VISIT <= visits.length; o += VISIT) {
    const [k, n, opened, left, before, bx, by, heading, was, older] = visits.subarray(o, o + VISIT), h = halts[k]; if (!h) continue;
    const c = Math.cos(heading), s = Math.sin(heading), door = beside(bx, by, heading);
    /** Walks from place to place; `face`: which way they look once they are there. Without that, they are gone then. `bus`: through one of its doors. */
    const walk = (id: number, look: number, way: number[][], since: number, face?: number, bus = false) => {
      let d = Math.max(0, since) * PACE, far = 0, i = 1; for (; i < way.length; i++) { const l = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); if (d < l) break; d -= l; far += l; }
      const there = i === way.length; if (there && face === undefined) return; const a = way[i - 1], b = way[Math.min(i, way.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = there ? 0 : d / l;
      const p: Passenger = { id: k * 100 + id, look, x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, z: h.z, yaw: there ? face! : Math.atan2(b[1] - a[1], b[0] - a[0]), far: far + (there ? 0 : d), up: 0 }, on = (p.x - bx) * c + (p.y - by) * s, off = (p.x - bx) * s - (p.y - by) * c; if (bus) p.up = Math.abs(on) < BUS.nose && off > 0 ? climbed(off) : 0; if (!p.up) for (const q of cars) aside(p, q); out.push(p);
    };
    const comes = (q: Comer) => { if (t > q.sets) walk(q.id, q.look, q.way, t - q.sets, q.face); };
    for (const [from, n1] of [[opened, n], [was, n - 1]]) if (t > from && t - from < 60) for (let q = 0; q < leave(k, n1); q++) { // and those who got off go their ways
      const lane = LANE - 0.45 * dice(n1, q), here = from === opened, out = here ? wayOut(h, door) : [place(h, OUT + 0.65, 1.9), place(h, OUT, 0.4)];
      const since = t - from - rises(q, out); if (since > 0) walk(n1 % 9 * 10 + 5 + q, outLook(k, q, n1), [...out, place(h, OUT, lane), ...trail(h, OUT, ends(h, sideOf(q + 5, k + n1)), lane)], since, undefined, here); // timed from where they step onto the pavement: the same with the next bus
    }
    const now = comers(h, k, n - 1, before); // those who set out before the last bus came
    if (t < opened) { now.forEach(comes); late(comers(h, k, n - 2, older), was).forEach(comes); continue; } // it is only now coming to a stand: in a replay
    late(now, opened).forEach(comes);
    if (t < left + 3) for (const { c: q, goes } of riders(now, late(comers(h, k, n - 2, older), was), opened)) { if (goes < Math.min(t, left)) walk(q.id, q.look, wayIn(q.stand, door), t - goes, undefined, true); else if (t < left) comes(q); }
    if (t >= left) comers(h, k, n, left).forEach(comes);
  }
  return out;
}
/** Steps to the side, off the way of a car that comes. */
function aside(p: Passenger, q: Bump) {
  const dx = p.x - q.x, dy = p.y - q.y, on = dx * q.hx + dy * q.hy, off = q.hx * dy - q.hy * dx, v = q.vx * q.hx + q.vy * q.hy, ahead = q.long / 2 + Math.max(0, v) * 0.7 + 0.6, back = q.long / 2 + Math.max(0, -v) * 0.7 + 0.6, need = q.wide / 2 + 0.55;
  if (Math.abs(off) >= need || on > ahead + 2 + Math.abs(v) * 0.4 || on < -back - 2 - Math.abs(v) * 0.4) return; const soft = 2 + Math.abs(v) * 0.4, u = Math.min(1, Math.max(0, (on > 0 ? ahead + soft - on : on + back + soft) / soft)), way = off < 0 ? -1 : 1, by = (need - Math.abs(off)) * u * u * (3 - 2 * u);
  p.x += -q.hy * way * by; p.y += q.hx * way * by; p.far += by;
}
