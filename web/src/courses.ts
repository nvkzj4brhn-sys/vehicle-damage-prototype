// Where races are run: the race track, and streets of the nature park joined to courses. For each course the racing line and how fast it can be driven. No graphics here.
import { groundAt, HALF_WIDTH, type Land, type Road } from './land.ts';
import { TRACK_HALF } from './circuit.ts';

/** `legs`: roads by name, and the places near which one gets on and off them. */
export interface CourseDef { id: string; name: string; about: string; race: boolean; loop: boolean; laps: number; legs?: { road: string; from: [number, number]; to: [number, number] }[] }
export const COURSES: CourseDef[] = [
  { id: 'circuit', name: 'Race track', about: '3.5 km, twelve corners', race: true, loop: true, laps: 3 },
  { id: 'summit', name: 'Summit sprint', about: '4 km of winding asphalt, one way', race: false, loop: false, laps: 1, legs: [{ road: 'Summit road', from: [-1484, -135], to: [1614, 343] }] },
  { id: 'lakeside', name: 'Lakeside sprint', about: '4 km along the lake, one way', race: false, loop: false, laps: 1, legs: [{ road: 'Lakeside drive', from: [-1264, -961], to: [1604, -207] }] },
  { id: 'highway', name: 'Highway ring', about: '10 km flat out', race: false, loop: true, laps: 1, legs: [{ road: 'Highway', from: [1650, 0], to: [1650, 0] }] },
  { id: 'grand', name: 'Grand loop', about: 'Summit road, highway and lake, 10 km', race: false, loop: true, laps: 1, legs: [{ road: 'Summit road', from: [-1484, -135], to: [1614, 343] }, { road: 'Highway', from: [1614, 343], to: [1604, -207] }, { road: 'Lakeside drive', from: [1604, -207], to: [-1264, -961] }, { road: 'Highway', from: [-1264, -961], to: [-1484, -135] }] },
  { id: 'gravel', name: 'Mixed rally loop', about: 'Asphalt, gravel and highway, 7 km', race: false, loop: true, laps: 1, legs: [{ road: 'Summit road', from: [-527, 44], to: [960, 251] }, { road: 'East hills road', from: [960, 251], to: [1150, 1081] }, { road: 'Highway', from: [1150, 1081], to: [243, 1514] }, { road: 'North valley road', from: [243, 1514], to: [-527, 44] }] },
];
export const coursesFor = (race: boolean) => COURSES.filter(c => c.race === race);

export const STEP = 3; // m between two points of a course
const MARGIN = 1.15;   // m between the middle of a car and the edge of the road
const HIGHWAY_LANE = 6.9, HIGHWAY_HALF = 3; // the highway has two sides: one keeps to the right one
const RUN_UP = 90, RUN_OUT = 170;            // m before the start and after the finish of a course that is no loop

/** `x, y`: the middle of the usable road, every STEP m. `half`: how far a car may be from it. `line`: the racing line, m to the left of it. `bend`: of the line, 1/m, left positive. `grip`: share of the grip on dry asphalt. */
export interface Course {
  def: CourseDef; n: number; long: number; loop: boolean; start: number; finish: number; // start and finish in m along it. A loop starts at 0
  x: Float64Array; y: Float64Array; half: Float64Array; line: Float64Array; bend: Float64Array; kind: Uint8Array;
  rise: Float64Array; dip: Float64Array; // slope along it, and how it bends up or down, 1/m: below 0 on a brow
  turns: { at: number; way: number }[]; // where one leaves a road for another: 1 left, -1 right
}
const wrap = (i: number, n: number) => ((i % n) + n) % n;

function cut(road: Road, from: [number, number], to: [number, number]): number[][] {
  const p = road.points, n = p.length / 3 - +road.closed, near = ([x, y]: [number, number]) => { let best = 1e18, at = 0; for (let i = 0; i < n; i++) { const d = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2; if (d < best) { best = d; at = i; } } return at; };
  const a = near(from), b = near(to), out: number[][] = []; let dir = Math.sign(b - a) || 1, count = Math.abs(b - a) || n;
  if (road.closed && count > n / 2 && count < n) { dir = -dir; count = n - count; }
  for (let k = 0; k <= count - +(count === n); k++) { const i = wrap(a + dir * k, n) * 3; out.push([p[i], p[i + 1], road.kind]); }
  return out;
}
export function buildCourse(def: CourseDef, land: Land): Course {
  const legs = def.legs?.map(l => cut(land.roads.find(r => r.name === l.road)!, l.from, l.to)), only = land.roads[0], raw = legs ? legs.flat() : Array.from({ length: only.points.length / 3 - 1 }, (_, i) => [only.points[i * 3], only.points[i * 3 + 1], 1]);
  const loop = def.loop, m = raw.length, wide = (kind: number) => (def.race ? TRACK_HALF : HALF_WIDTH[kind]) - MARGIN;
  // Over to the right side of the highway, gradually, and corners between two roads rounded.
  let pts = raw.map((q, i) => {
    const a = raw[loop ? wrap(i - 2, m) : Math.max(0, i - 2)], b = raw[loop ? wrap(i + 2, m) : Math.min(m - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, off = q[2] === 0 ? HIGHWAY_LANE : 0;
    return [q[0] + (b[1] - a[1]) / l * off, q[1] - (b[0] - a[0]) / l * off, q[2]];
  });
  pts = even(pts, loop, STEP);
  if (legs) for (let r = 0; r < 14; r++) pts = pts.map((q, i) => { const a = pts[loop ? wrap(i - 1, pts.length) : Math.max(0, i - 1)], b = pts[loop ? wrap(i + 1, pts.length) : Math.min(pts.length - 1, i + 1)]; return !loop && (i < 1 || i > pts.length - 2) ? q : [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4, q[2]]; });
  pts = even(pts, loop, STEP);
  if (legs && loop) { // it starts where the road is straightest, not at the turn where the first road begins
    const m = pts.length, turn = (i: number) => { const [a, b, q] = [pts[wrap(i - 3, m)], pts[wrap(i, m)], pts[wrap(i + 3, m)]]; return Math.abs(Math.atan2((b[0] - a[0]) * (q[1] - b[1]) - (b[1] - a[1]) * (q[0] - b[0]), (b[0] - a[0]) * (q[0] - b[0]) + (b[1] - a[1]) * (q[1] - b[1]))); };
    let from = 0, least = 1e9; for (let i = 30; i < m / 3; i += 5) { let most = pts[wrap(i - 28, m)][2] === pts[wrap(i + 20, m)][2] ? 0 : 9; for (let k = -28; k <= 25; k++) most = Math.max(most, turn(i + k)); if (most < least) { least = most; from = i; } }
    pts = [...pts.slice(from), ...pts.slice(0, from)];
  }
  const n = pts.length, c: Course = { def, n, long: loop ? n * STEP : (n - 1) * STEP, loop, start: loop ? 0 : RUN_UP, finish: 0, x: Float64Array.from(pts, p => p[0]), y: Float64Array.from(pts, p => p[1]), half: Float64Array.from(pts, p => (p[2] === 0 ? HIGHWAY_HALF : wide(p[2]))), line: new Float64Array(n), bend: new Float64Array(n), kind: Uint8Array.from(pts, p => p[2]), rise: new Float64Array(n), dip: new Float64Array(n), turns: [] };
  c.finish = loop ? c.long : c.long - RUN_OUT;
  for (let r = 0; r < 6; r++) { const h = c.half.slice(); for (let i = 0; i < n; i++) c.half[i] = Math.min(h[i], (h[at(c, i - 1)] + h[at(c, i + 1)]) / 2 + 0.05); } // narrower roads begin a little earlier
  bestLine(c);
  let z = Array.from({ length: n }, (_, i) => { const [hx, hy] = along(c, i); return groundAt(land.height, c.x[i] - hy * c.line[i], c.y[i] + hx * c.line[i])[0]; });
  for (let r = 0; r < 3; r++) z = z.map((q, i) => (z[at(c, i - 1)] + 2 * q + z[at(c, i + 1)]) / 4);
  for (let i = 0; i < n; i++) { const a = z[at(c, i - 2)], b = z[at(c, i + 2)]; c.rise[i] = (b - a) / (4 * STEP); c.dip[i] = (a + b - 2 * z[i]) / (4 * STEP * STEP); }
  if (legs) { let s = 0; for (const [k, leg] of legs.entries()) { // where the roads change
    const next = legs[k + 1] ?? (loop && legs.length > 1 ? legs[0] : undefined); s += leg.length; if (!next) break;
    const u = [leg.at(-1)![0] - leg.at(-8)![0], leg.at(-1)![1] - leg.at(-8)![1]], v = [next[8][0] - next[1][0], next[8][1] - next[1][1]], turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    if (Math.abs(turn) > 0.35) { const [x, y] = next[0]; let best = 1e18, i = 0; for (let q = 0; q < n; q++) { const d = (c.x[q] - x) ** 2 + (c.y[q] - y) ** 2; if (d < best) { best = d; i = q; } } c.turns.push({ at: i * STEP, way: Math.sign(turn) }); }
  } }
  return c;
}
/** Place in the lists for any whole number: a loop goes round, others end. */
export const at = (c: Course, i: number) => (c.loop ? wrap(i, c.n) : i < 0 ? 0 : i >= c.n ? c.n - 1 : i);
function even(p: number[][], loop: boolean, step: number) {
  const q = loop ? [...p, p[0]] : p, s = [0]; for (let i = 1; i < q.length; i++) s.push(s[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L = s.at(-1)!, m = Math.round(L / step), out: number[][] = []; let i = 0;
  for (let k = 0; k < m + +!loop; k++) { const d = Math.min(L, L * k / m); while (i < q.length - 2 && s[i + 1] < d) i++; const u = (d - s[i]) / (s[i + 1] - s[i] || 1); out.push([q[i][0] + (q[i + 1][0] - q[i][0]) * u, q[i][1] + (q[i + 1][1] - q[i][1]) * u, q[u < 0.5 ? i : i + 1][2]]); }
  return out;
}
/** Way along the course at point i, as a unit vector. */
export function along(c: Course, i: number) { const a = at(c, i - 1), b = at(c, i + 1), x = c.x[b] - c.x[a], y = c.y[b] - c.y[a], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
/** The line that bends least, coarse first: every point moves sideways to where a springy rod through its neighbours would be. */
function bestLine(c: Course) {
  const { n, line } = c, nx = new Float64Array(n), ny = new Float64Array(n); for (let i = 0; i < n; i++) { const [x, y] = along(c, i); nx[i] = -y; ny[i] = x; }
  const px = (i: number) => c.x[i] + nx[i] * line[i], py = (i: number) => c.y[i] + ny[i] * line[i];
  for (const [k, rounds] of [[8, 250], [4, 200], [2, 150], [1, 60]]) {
    const own = Math.floor(n / k), idx = (q: number) => (c.loop ? wrap(q, own) : Math.max(0, Math.min(own - 1, q))) * k;
    for (let r = 0; r < rounds; r++) for (let q = 0; q < own; q++) {
      const i = q * k, a = idx(q - 1), b = idx(q + 1), aa = idx(q - 2), bb = idx(q + 2);
      const x = (4 * (px(a) + px(b)) - px(aa) - px(bb)) / 6, y = (4 * (py(a) + py(b)) - py(aa) - py(bb)) / 6, off = (x - c.x[i]) * nx[i] + (y - c.y[i]) * ny[i];
      line[i] += (Math.max(-c.half[i], Math.min(c.half[i], off)) - line[i]) * 0.9;
    }
    if (k > 1) for (let q = 0; q < own; q++) { const i = q * k, b = idx(q + 1), to = line[b]; for (let j = 1; j < k; j++) { const o = i + j; if (o < n) line[o] = Math.max(-c.half[o], Math.min(c.half[o], line[i] + (to - line[i]) * j / k)); } }
  }
  for (let i = 0; i < n; i++) {
    const a = at(c, i - 3), b = at(c, i + 3), ux = px(i) - px(a), uy = py(i) - py(a), vx = px(b) - px(i), vy = py(b) - py(i);
    c.bend[i] = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) / Math.max(1, (Math.hypot(ux, uy) + Math.hypot(vx, vy)) / 2);
  }
}
/** A place on the course: `s` m along it and `e` m to the left of its middle. */
export function spot(c: Course, s: number, e: number) {
  const f = s / STEP, i = Math.floor(f), a = at(c, i), b = at(c, i + 1), u = c.loop ? f - i : Math.max(0, Math.min(1, f - a)), [hx, hy] = along(c, a), [gx, gy] = along(c, b), wx = hx + (gx - hx) * u, wy = hy + (gy - hy) * u, l = Math.hypot(wx, wy) || 1;
  return { x: c.x[a] + (c.x[b] - c.x[a]) * u - wy / l * e, y: c.y[a] + (c.y[b] - c.y[a]) * u + wx / l * e, hx: wx / l, hy: wy / l };
}
/** Where a point is on the course, near `was` m or, without that, anywhere. `s` is within the course; `d` how far from its middle. */
export function find(c: Course, x: number, y: number, was?: number, reach = 60) {
  const m = was === undefined ? 0 : Math.round(was / STEP), [from, to] = was === undefined ? [0, c.n] : [m - reach / STEP, m + reach / STEP]; let best = 1e18, k = 0;
  for (let q = Math.round(from); q < to; q++) { const i = at(c, q), d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2; if (d < best) { best = d; k = i; } }
  const [hx, hy] = along(c, k), dx = x - c.x[k], dy = y - c.y[k];
  return { s: k * STEP + dx * hx + dy * hy, e: hx * dy - hy * dx, d: Math.sqrt(best), i: k };
}
/** Of what a road is made: share of the grip on asphalt, by its kind, for road tires and for those made for loose ground. */
const HOLD = [[1, 1], [1, 1], [0.5, 0.72], [0.52, 0.74]];
/** Share of the grip there, for a car whose tires suit loose ground this well, 0 to 1. */
export const holdOf = (kind: number, loose: number) => HOLD[kind][0] + (HOLD[kind][1] - HOLD[kind][0]) * loose;

/** What a car can do. `bend`, `stop`, `go`: m/s2 on dry asphalt; `power`: W per kg; `drag`: 1/m; `top`: m/s. */
export interface Able { bend: number; stop: number; go: number; power: number; drag: number; top: number; loose: number; press: number }
/** Speed for every point of the line, m/s: as fast as the bends allow, and slow enough for the next ones. `share`: of what the car can do. */
export function speeds(c: Course, a: Able, share: number, wet = 1): Float64Array {
  const { n } = c, v = new Float64Array(n), hold = (i: number) => holdOf(c.kind[i], a.loose) * wet;
  for (let i = 0; i < n; i++) { const k = Math.max(Math.abs(c.bend[i]), 1e-5) * (1 + Math.min(0.3, Math.max(0, Math.abs(c.bend[i]) - 0.02) * 8)), g = share * a.bend * hold(i); const low = share * a.bend / 9.81 * hold(i) * Math.max(-0.02, Math.min(0.008, c.dip[i])); // lighter on a brow, heavier in a dip
    v[i] = Math.min(a.top, Math.sqrt(g / Math.max(k - a.press * hold(i) * share - low, 1e-5)), c.dip[i] < -0.001 ? Math.sqrt(0.65 * 9.81 / -c.dip[i]) : 1e9); }
  for (let r = 0; r < 2; r++) for (let i = n - 1; i >= 0; i--) {
    if (!c.loop && i === n - 1) continue; const next = v[at(c, i + 1)], used = Math.min(1, next * next * Math.abs(c.bend[i]) / (a.bend * hold(i))), load = Math.max(0.3, Math.min(1.1, 1 + c.dip[i] * next * next / 9.81)), stop = a.stop * hold(i) * share * load * Math.sqrt(Math.max(0.1, 1 - used * used)) + a.drag * next * next + 9.81 * c.rise[i];
    v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * Math.max(0.5, stop) * STEP));
  }
  return v;
}
/** How hard the car can speed up at `v`, m/s2. */
export const pull = (a: Able, v: number, hold = 1) => Math.min(a.go * hold, a.power / Math.max(v, 12)) - a.drag * v * v;
/** Seconds for a lap from a flying start. */
export function lapOf(c: Course, a: Able, v: Float64Array) { let now = c.loop ? v[0] : 0, t = 0; for (let r = 0; r < (c.loop ? 2 : 1); r++) { t = 0; for (let i = 0; i < c.n; i++) { const go = Math.min(v[i], Math.sqrt(Math.max(1, now * now + 2 * pull(a, now, holdOf(c.kind[i], a.loose)) * STEP))); t += STEP / Math.max((go + now) / 2, 1); now = go; } } return t; }

/** What stands beside a course in the park, all of it solid: the posts of the gates at the start and the finish, and boards with arrows where one road is left for another. */
export interface Post { kind: 'gate' | 'arrow'; x: number; y: number; halfX: number; halfY: number; yaw: number; base: number; height: number; way: number }
export function postsOf(c: Course, land: Land): Post[] {
  if (c.def.race) return []; // the track has its own
  const out: Post[] = [], ground = (x: number, y: number) => groundAt(land.height, x, y)[0];
  for (const s of c.loop ? [0] : [c.start, c.finish]) for (const side of [1, -1]) {
    const i = at(c, Math.round(s / STEP)), p = spot(c, s, side * (c.half[i] + MARGIN + 0.9)); out.push({ kind: 'gate', x: p.x, y: p.y, halfX: 0.22, halfY: 0.22, yaw: Math.atan2(p.hy, p.hx), base: ground(p.x, p.y) - 0.3, height: 5.6, way: side });
  }
  const free = (x: number, y: number) => !land.roads.some(r => { const wide = (HALF_WIDTH[r.kind] + 1.6) ** 2; for (let i = 0; i < r.points.length; i += 3) if ((r.points[i] - x) ** 2 + (r.points[i + 1] - y) ** 2 < wide) return true; return false; });
  for (const t of c.turns) {
    const i = Math.round(t.at / STEP), [hx, hy] = along(c, at(c, i - 8)), b = at(c, i - 3); // straight on, beyond the road one turns into
    for (let d = 8; d < 46; d += 1) { const x = c.x[b] + hx * d, y = c.y[b] + hy * d; if (!free(x, y)) continue; out.push({ kind: 'arrow', x, y, halfX: 0.12, halfY: 1.7, yaw: Math.atan2(hy, hx), base: ground(x, y) - 0.2, height: 1.9, way: t.way }); break; }
  }
  return out;
}
