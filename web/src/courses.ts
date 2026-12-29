// Where races are run: the race track, and streets of the nature park and of the city joined to courses. For each course the racing line and how fast it can be driven. No graphics here.
import { AVENUE, BOULEVARD, groundAt, HALF_WIDTH, HIGHWAY, RAMP, SIZE, TRACK, type Land, type Road } from './land.ts';
import { levelAt } from './city.ts';
import { TRACK_HALF } from './circuit.ts';

/** `legs`: roads by name, and the places near which one gets on and off them. `city`: on its streets, open to the traffic. `line`: near which place a loop starts, if not wherever it is straightest. */
export interface CourseDef { id: string; name: string; about: string; race: boolean; city?: boolean; /** Only on the map with everything on it. */ region?: boolean; /** On the dirt roads of the canyon. */ rough?: boolean; /** The drag strip: side by side, each in a lane. */ strip?: boolean; loop: boolean; laps: number; line?: [number, number]; legs?: { road: string; from: [number, number]; to: [number, number] }[] }
export const COURSES: CourseDef[] = [
  { id: 'circuit', name: 'Race track', about: '3.5 km, twelve corners', race: true, loop: true, laps: 3 },
  { id: 'summit', name: 'Summit sprint', about: '4 km of winding asphalt, one way', race: false, loop: false, laps: 1, legs: [{ road: 'Summit road', from: [-1484, -135], to: [1614, 343] }] },
  { id: 'lakeside', name: 'Lakeside sprint', about: '4 km along the lake, one way', race: false, loop: false, laps: 1, legs: [{ road: 'Lakeside drive', from: [-1264, -961], to: [1604, -207] }] },
  { id: 'highway', name: 'Highway ring', about: '10 km flat out', race: false, loop: true, laps: 1, legs: [{ road: 'Highway', from: [1650, 0], to: [1650, 0] }] },
  { id: 'grand', name: 'Grand loop', about: 'Summit road, highway and lake, 10 km', race: false, loop: true, laps: 1, legs: [{ road: 'Summit road', from: [-1484, -135], to: [1614, 343] }, { road: 'Highway', from: [1614, 343], to: [1604, -207] }, { road: 'Lakeside drive', from: [1604, -207], to: [-1264, -961] }, { road: 'Highway', from: [-1264, -961], to: [-1484, -135] }] },
  { id: 'gravel', name: 'Mixed rally loop', about: 'Asphalt, gravel and highway, 7 km', race: false, loop: true, laps: 1, legs: [{ road: 'Summit road', from: [-527, 44], to: [960, 251] }, { road: 'East hills road', from: [960, 251], to: [1150, 1081] }, { road: 'Highway', from: [1150, 1081], to: [243, 1514] }, { road: 'North valley road', from: [243, 1514], to: [-527, 44] }] },
  { id: 'downtown', name: 'Downtown circuit', about: '2.5 km around the high-rises, six corners', race: false, city: true, loop: true, laps: 2, line: [112, 0], legs: [{ road: 'Grand Boulevard', from: [-390, 0], to: [390, 0] }, { road: 'Garden Avenue', from: [390, 0], to: [390, -180] }, { road: 'King Avenue', from: [390, -180], to: [0, -180] }, { road: 'Central Boulevard', from: [0, -180], to: [0, -470] }, { road: 'Parkway', from: [0, -470], to: [-390, -470] }, { road: 'Mill Avenue', from: [-390, -470], to: [-390, 0] }] },
  { id: 'freeway', name: 'Boulevard and highway', about: '2.4 km, up the ramp, along the highway and back into town', race: false, city: true, loop: true, laps: 2, line: [538, 0], legs: [{ road: 'Grand Boulevard', from: [1156, 0], to: [390, 0] }, { road: 'Garden Avenue', from: [390, 0], to: [390, 476] }, { road: 'Garden Avenue ramp', from: [390, 476], to: [652, 492] }, { road: 'City Ring', from: [652, 500], to: [1174, 261] }, { road: 'Grand Boulevard ramp', from: [1166, 259], to: [1156, 0] }] },
  { id: 'crosstown', name: 'Cross-town sprint', about: '2.7 km from the western suburb to the east side, one way', race: false, city: true, loop: false, laps: 1, legs: [{ road: 'Queen Avenue', from: [-1080, 180], to: [-390, 180] }, { road: 'Mill Avenue', from: [-390, 180], to: [-390, -180] }, { road: 'King Avenue', from: [-390, -180], to: [0, -180] }, { road: 'Central Boulevard', from: [0, -180], to: [0, 180] }, { road: 'Queen Avenue', from: [0, 180], to: [390, 180] }, { road: 'Garden Avenue', from: [390, 180], to: [390, 0] }, { road: 'Grand Boulevard', from: [390, 0], to: [1040, 0] }] },
  { id: 'dash', name: 'Boulevard dash', about: '1.4 km straight through downtown, one way', race: false, city: true, loop: false, laps: 1, legs: [{ road: 'Central Boulevard', from: [0, -470], to: [0, 1180] }] },
  { id: 'cityring', name: 'City highway ring', about: '7 km flat out in heavy traffic', race: false, city: true, loop: true, laps: 1, line: [70, 500], legs: [{ road: 'City Ring', from: [0, -1060], to: [0, -1060] }] },
  { id: 'strip', name: 'Drag strip', about: '402 m in a straight line, one against one', race: false, region: true, strip: true, loop: false, laps: 1, legs: [{ road: 'Drag strip', from: [3706, -3576], to: [4368, -3576] }] },
  { id: 'mesa', name: 'Canyon loop', about: '1.3 km of gravel through the canyon floor', race: false, rough: true, loop: true, laps: 3, legs: [{ road: 'Canyon Loop', from: [20, 45], to: [20, 45] }] },
  { id: 'crest', name: 'Crest hill climb', about: '1.2 km from the canyon floor up to the crest, one way', race: false, rough: true, loop: false, laps: 1, legs: [{ road: 'Canyon Loop', from: [78, -36], to: [-190, 142] }, { road: 'Crest Road', from: [-190, 142], to: [168, 364] }] },
  { id: 'rim', name: 'Rim Trail rally', about: '4 km around the canyon on dirt, up and down the mesas', line: [219, -482], race: false, rough: true, loop: true, laps: 1, legs: [{ road: 'Rim Trail', from: [60, -462], to: [60, -462] }] },
  { id: 'pass', name: 'Canyon pass run', about: 'Down the mountain road into the canyon, one way', race: false, region: true, loop: false, laps: 1, legs: [{ road: 'Canyon Pass Road', from: [76, -1836], to: [-360, -3630] }] },
  { id: 'corners', name: 'Four Corners ring', about: '7 km of highway through all areas', race: false, region: true, loop: true, laps: 1, legs: [{ road: 'Four Corners Highway', from: [3180, -2800], to: [3180, -2800] }] },
];

export const STEP = 3; // m between two points of a course
const MARGIN = 1.15;   // m between the middle of a car and the edge of the road
const HIGHWAY_LANE = 6.9, HIGHWAY_HALF = 3; // the highway has two sides: one keeps to the right one
const RUN_UP = 90, RUN_OUT = 170;            // m before the start and after the finish of a course that is no loop
/** In the city, by the sort of road: how far right of its middle the course runs, how far to each side of that a car may be, and how far to the left of it the racing line may go: where no strip divides the road, it keeps off the side of those who come towards it. */
const STREETS: Record<number, [number, number, number]> = { [HIGHWAY]: [5.9, 3, 3], [AVENUE]: [0, 5.8, -1.1], [BOULEVARD]: [5.8, 2.4, 2.4], [RAMP]: [0, 1.45, 1.45] };
const CURB = 0.045, CLEAR = 1.3;             // m: a step up that is one, and how far the middle of a car stays away from it

/** `x, y`: the middle of the usable road, every STEP m. `half`: how far a car may be from it. `line`: the racing line, m to the left of it. `bend`: of the line, 1/m, left positive. `grip`: share of the grip on dry asphalt. */
export interface Course {
  def: CourseDef; n: number; long: number; loop: boolean; start: number; finish: number; // start and finish in m along it. A loop starts at 0
  x: Float64Array; y: Float64Array; half: Float64Array; line: Float64Array; bend: Float64Array; kind: Uint8Array;
  lo: Float64Array; hi: Float64Array; top: Float64Array; // how far to the right (below 0) and to the left a car may be from it, the same as `half` except in the city; and how far left the racing line goes
  z: Float64Array;                       // how high it is
  rise: Float64Array; dip: Float64Array; // slope along it, and how it bends up or down, 1/m: below 0 on a brow
  lights: [number, number][];            // traffic lights on the way, and the group one comes to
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
  const legs = def.city ? streets(def, land) : def.legs?.map(l => { const east = land.areas && !def.region && !def.rough ? SIZE : 0, south = land.areas && def.rough ? -SIZE : 0; return cut([...land.roads, ...land.extra ?? []].find(r => r.name === l.road)!, [l.from[0] + east, l.from[1] + south], [l.to[0] + east, l.to[1] + south]); }), only = land.extra?.[0] ?? land.roads[0], raw = legs ? legs.flat() : Array.from({ length: only.points.length / 3 - 1 }, (_, i) => [only.points[i * 3], only.points[i * 3 + 1], 1]);
  const loop = def.loop, m = raw.length, wide = (kind: number) => (def.race ? TRACK_HALF : def.rough ? (kind === TRACK ? 3.4 : 3.9) : HALF_WIDTH[kind]) - MARGIN;
  // Over to the right side of the highway, gradually, and corners between two roads rounded.
  let pts = raw.map((q, i) => {
    if (def.city) return q; const a = raw[loop ? wrap(i - 2, m) : Math.max(0, i - 2)], b = raw[loop ? wrap(i + 2, m) : Math.min(m - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, off = q[2] === 0 ? HIGHWAY_LANE : 0;
    return [q[0] + (b[1] - a[1]) / l * off, q[1] - (b[0] - a[0]) / l * off, q[2]];
  });
  pts = even(pts, loop, STEP);
  if (legs) for (let r = 0; r < 14; r++) pts = pts.map((q, i) => { const a = pts[loop ? wrap(i - 1, pts.length) : Math.max(0, i - 1)], b = pts[loop ? wrap(i + 1, pts.length) : Math.min(pts.length - 1, i + 1)]; return !loop && (i < 1 || i > pts.length - 2) ? q : [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4, ...q.slice(2)]; });
  pts = even(pts, loop, STEP);
  if (def.line) { const [x, y] = def.line, d = pts.map(p => Math.hypot(p[0] - x, p[1] - y)), from = d.indexOf(Math.min(...d)); pts = [...pts.slice(from), ...pts.slice(0, from)]; }
  else if (legs && loop) { // it starts where the road is straightest, not at the turn where the first road begins
    const m = pts.length, turn = (i: number) => { const [a, b, q] = [pts[wrap(i - 3, m)], pts[wrap(i, m)], pts[wrap(i + 3, m)]]; return Math.abs(Math.atan2((b[0] - a[0]) * (q[1] - b[1]) - (b[1] - a[1]) * (q[0] - b[0]), (b[0] - a[0]) * (q[0] - b[0]) + (b[1] - a[1]) * (q[1] - b[1]))); };
    let from = 0, least = 1e9; for (let i = 30; i < m / 3; i += 5) { let most = pts[wrap(i - 28, m)][2] === pts[wrap(i + 20, m)][2] ? 0 : 9; for (let k = -28; k <= 25; k++) most = Math.max(most, turn(i + k)); if (most < least) { least = most; from = i; } }
    pts = [...pts.slice(from), ...pts.slice(0, from)];
  }
  const n = pts.length, c: Course = { def, n, long: loop ? n * STEP : (n - 1) * STEP, loop, start: loop ? 0 : RUN_UP, finish: 0, x: Float64Array.from(pts, p => p[0]), y: Float64Array.from(pts, p => p[1]), half: Float64Array.from(pts, p => (p[2] === 0 ? HIGHWAY_HALF : wide(p[2]))), line: new Float64Array(n), bend: new Float64Array(n), kind: Uint8Array.from(pts, p => p[2]), rise: new Float64Array(n), dip: new Float64Array(n), turns: [], lo: new Float64Array(n), hi: new Float64Array(n), top: new Float64Array(n), z: new Float64Array(n), lights: [] };
  c.finish = loop ? c.long : c.long - RUN_OUT;
  for (let r = 0; r < 6; r++) { const h = c.half.slice(); for (let i = 0; i < n; i++) c.half[i] = Math.min(h[i], (h[at(c, i - 1)] + h[at(c, i + 1)]) / 2 + 0.05); } // narrower roads begin a little earlier
  for (let i = 0; i < n; i++) { c.hi[i] = c.half[i]; c.lo[i] = -c.half[i]; }
  c.top.set(def.city ? sides(c, land, pts) : c.hi);
  bestLine(c);
  let z = Array.from({ length: n }, (_, i) => { const [hx, hy] = along(c, i), x = c.x[i] - hy * c.line[i], y = c.y[i] + hx * c.line[i]; return def.city ? levelAt(land, x, y, pts[i][3] + 1) : groundAt(land.height, x, y)[0]; });
  for (let r = 0; r < 3; r++) z = z.map((q, i) => (z[at(c, i - 1)] + 2 * q + z[at(c, i + 1)]) / 4);
  c.z.set(z);
  for (let i = 0; i < n; i++) { const a = z[at(c, i - 2)], b = z[at(c, i + 2)]; c.rise[i] = (b - a) / (4 * STEP); c.dip[i] = (a + b - 2 * z[i]) / (4 * STEP * STEP); }
  if (legs) { let s = 0; for (const [k, leg] of legs.entries()) { // where the roads change
    const next = legs[k + 1] ?? (loop && legs.length > 1 ? legs[0] : undefined); s += leg.length; if (!next) break;
    const u = [leg.at(-1)![0] - leg.at(-8)![0], leg.at(-1)![1] - leg.at(-8)![1]], v = [next[8][0] - next[1][0], next[8][1] - next[1][1]], turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    if (Math.abs(turn) > (def.city ? 0.9 : 0.35)) { const [x, y] = next[0]; let best = 1e18, i = 0; for (let q = 0; q < n; q++) { const d = (c.x[q] - x) ** 2 + (c.y[q] - y) ** 2; if (d < best) { best = d; i = q; } } c.turns.push({ at: i * STEP, way: Math.sign(turn) }); }
  } }
  if (def.city) c.lights = lightsOn(def, land);
  return c;
}
/** The road of this name that comes closest to both places: the two ramps at a junction share theirs. */
function roadOf(land: Land, l: NonNullable<CourseDef['legs']>[number]) {
  let best = 1e18, k = 0; const near = (p: Float64Array | Float32Array, [x, y]: [number, number]) => { let d = 1e18; for (let i = 0; i < p.length; i += 3) d = Math.min(d, (p[i] - x) ** 2 + (p[i + 1] - y) ** 2); return d; };
  land.roads.forEach((r, i) => { if (r.name !== l.road) return; const d = near(r.points, l.from) + near(r.points, l.to); if (d < best) { best = d; k = i; } }); return k;
}
/** The legs of a course in the city: x, y, sort of road and height, each on its own side of the road, cut where one crosses the next. */
function streets(def: CourseDef, land: Land): number[][][] {
  const legs = def.legs!.map(l => {
    const road = land.roads[roadOf(land, l)], p = road.points, raw = cut(road, l.from, l.to), off = STREETS[road.kind][0], n = raw.length, high = (x: number, y: number) => { let best = 1e18, z = 0; for (let i = 0; i < p.length; i += 3) { const d = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2; if (d < best) { best = d; z = p[i + 2]; } } return z; };
    const round = road.closed && def.loop && def.legs!.length === 1;
    const out = raw.map((q, i) => { const a = raw[round ? wrap(i - 2, n) : Math.max(0, i - 2)], b = raw[round ? wrap(i + 2, n) : Math.min(n - 1, i + 2)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] + (b[1] - a[1]) / d * off, q[1] - (b[0] - a[0]) / d * off, road.kind, 0]; });
    for (let i = 0; i < n; i += 4) out[i][3] = high(raw[i][0], raw[i][1]); out[n - 1][3] = high(raw[n - 1][0], raw[n - 1][1]); for (let i = 0; i < n; i++) if (i % 4 && i < n - 1) { const a = i - i % 4, b = Math.min(n - 1, a + 4); out[i][3] = out[a][3] + (out[b][3] - out[a][3]) * (i - a) / (b - a); }
    return out;
  });
  for (let k = 0; k < legs.length; k++) {
    if (k === legs.length - 1 && (!def.loop || legs.length < 2)) break; const A = legs[k], B = legs[(k + 1) % legs.length], a1 = A[A.length - 1], a0 = A[A.length - 4], b0 = B[0], b1 = B[3], u = [a1[0] - a0[0], a1[1] - a0[1]], v = [b1[0] - b0[0], b1[1] - b0[1]], l = Math.hypot(u[0], u[1]), m = Math.hypot(v[0], v[1]), cross = (u[0] * v[1] - u[1] * v[0]) / l / m;
    if (Math.abs(cross) < 0.5) continue; // a ramp: the smoothing joins them
    const w = [b0[0] - a1[0], b0[1] - a1[1]], s = (w[0] * v[1] - w[1] * v[0]) / m / cross, t = (w[0] * u[1] - w[1] * u[0]) / l / cross, corner = [a1[0] + u[0] / l * s, a1[1] + u[1] / l * s]; // where the two straight lines cross: `s` m after the end of one and `t` m after the start of the other
    while (A.length > 8 && (A[A.length - 1][0] - corner[0]) * u[0] / l + (A[A.length - 1][1] - corner[1]) * u[1] / l > -1) A.pop(); while (B.length > 8 && (B[0][0] - corner[0]) * v[0] / m + (B[0][1] - corner[1]) * v[1] / m < 1) B.shift();
    A.push([corner[0], corner[1], A[A.length - 1][2], A[A.length - 1][3]]); void t;
  }
  return legs;
}
/** How far a car may be to each side on the streets: as wide as they are, but not over a curb. Returns how far left the racing line may go. */
function sides(c: Course, land: Land, pts: number[][]): Float64Array {
  const { n, lo, hi } = c, top = new Float64Array(n);
  const reach = (i: number, side: number) => { const [hx, hy] = along(c, i), z = pts[i][3] + 1; let was = levelAt(land, c.x[i], c.y[i], z), d = 0; for (; d < 9; d += 0.25) { const x = c.x[i] - hy * side * (d + 0.25), y = c.y[i] + hx * side * (d + 0.25), h = levelAt(land, x, y, z); if (h - was > CURB || h - was < -0.4) break; was = h; } return d - CLEAR; };
  for (let i = 0; i < n; i++) { const [, wide, line] = STREETS[c.kind[i]]; lo[i] = -Math.min(wide, reach(i, -1)); hi[i] = Math.min(wide, reach(i, 1)); top[i] = Math.min(line, hi[i]); if (lo[i] > hi[i] - 0.4) { const m = (lo[i] + hi[i]) / 2; lo[i] = m - 0.2; hi[i] = m + 0.2; } top[i] = Math.max(lo[i] + 0.3, Math.min(top[i], hi[i])); }
  for (let r = 0; r < 4; r++) { const a = lo.slice(), b = hi.slice(), t = top.slice(); for (let i = 0; i < n; i++) { const p = at(c, i - 1), q = at(c, i + 1); lo[i] = Math.max(a[i], (a[p] + a[q]) / 2 - 0.05); hi[i] = Math.min(b[i], (b[p] + b[q]) / 2 + 0.05); top[i] = Math.min(t[i], (t[p] + t[q]) / 2 + 0.05); } }
  for (let i = 0; i < n; i++) { if (hi[i] < lo[i]) hi[i] = lo[i] = (hi[i] + lo[i]) / 2; top[i] = Math.max(lo[i], Math.min(hi[i], top[i])); c.half[i] = Math.max(hi[i], -lo[i]); }
  return top;
}
/** The traffic lights on the way, and which group of them the race comes to. */
function lightsOn(def: CourseDef, land: Land): [number, number][] {
  const out = new Map<number, number>(); if (!land.city?.meetings.length) return []; // the page does not know them
  for (const l of def.legs!) { const k = roadOf(land, l), r = land.roads[k], p = r.points, n = p.length / 3 - +r.closed, near = ([x, y]: [number, number]) => { let best = 1e18, at = 0; for (let i = 0; i < n; i++) { const d = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2; if (d < best) { best = d; at = i; } } return at; }, a = near(l.from), b = near(l.to), dir = b < a ? 0 : 1;
    if (k) for (const m of land.city.meetings[k]) if (m.light >= 0 && (b - m.i) * (m.i - a) >= 0 && Math.abs(m.i - a) > 6) out.set(m.light, m.rule[dir].group); }
  return [...out];
}
/** Place in the lists for any whole number: a loop goes round, others end. */
export const at = (c: Course, i: number) => (c.loop ? wrap(i, c.n) : i < 0 ? 0 : i >= c.n ? c.n - 1 : i);
function even(p: number[][], loop: boolean, step: number) {
  const q = loop ? [...p, p[0]] : p, s = [0]; for (let i = 1; i < q.length; i++) s.push(s[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L = s.at(-1)!, m = Math.round(L / step), out: number[][] = []; let i = 0;
  for (let k = 0; k < m + +!loop; k++) { const d = Math.min(L, L * k / m); while (i < q.length - 2 && s[i + 1] < d) i++; const u = (d - s[i]) / (s[i + 1] - s[i] || 1); out.push([q[i][0] + (q[i + 1][0] - q[i][0]) * u, q[i][1] + (q[i + 1][1] - q[i][1]) * u, q[u < 0.5 ? i : i + 1][2], ...(q[i].length > 3 ? [q[i][3] + (q[i + 1][3] - q[i][3]) * u] : [])]); }
  return out;
}
/** Way along the course at point i, as a unit vector. */
export function along(c: Course, i: number) { const a = at(c, i - 1), b = at(c, i + 1), x = c.x[b] - c.x[a], y = c.y[b] - c.y[a], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
/** The line that bends least, coarse first: every point moves sideways to where a springy rod through its neighbours would be. */
function bestLine(c: Course) {
  const { n, line, lo, top } = c, nx = new Float64Array(n), ny = new Float64Array(n); for (let i = 0; i < n; i++) { const [x, y] = along(c, i); nx[i] = -y; ny[i] = x; }
  const px = (i: number) => c.x[i] + nx[i] * line[i], py = (i: number) => c.y[i] + ny[i] * line[i];
  for (const [k, rounds] of [[8, 250], [4, 200], [2, 150], [1, 60]]) {
    const own = Math.floor(n / k), idx = (q: number) => (c.loop ? wrap(q, own) : Math.max(0, Math.min(own - 1, q))) * k;
    for (let r = 0; r < rounds; r++) for (let q = 0; q < own; q++) {
      const i = q * k, a = idx(q - 1), b = idx(q + 1), aa = idx(q - 2), bb = idx(q + 2);
      const x = (4 * (px(a) + px(b)) - px(aa) - px(bb)) / 6, y = (4 * (py(a) + py(b)) - py(aa) - py(bb)) / 6, off = (x - c.x[i]) * nx[i] + (y - c.y[i]) * ny[i];
      line[i] += (Math.max(lo[i], Math.min(top[i], off)) - line[i]) * 0.9;
    }
    if (k > 1) for (let q = 0; q < own; q++) { const i = q * k, b = idx(q + 1), to = line[b]; for (let j = 1; j < k; j++) { const o = i + j; if (o < n) line[o] = Math.max(lo[o], Math.min(top[o], line[i] + (to - line[i]) * j / k)); } }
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
const HOLD = [[1, 1], [1, 1], [0.5, 0.72], [0.52, 0.74], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]];
/** Share of the grip there, for a car whose tires suit loose ground this well, 0 to 1. */
export const holdOf = (kind: number, loose: number) => HOLD[kind][0] + (HOLD[kind][1] - HOLD[kind][0]) * loose;

/** What a car can do. `bend`, `stop`, `go`: m/s2 on dry asphalt; `power`: W per kg; `drag`: 1/m; `top`: m/s. */
export interface Able { bend: number; stop: number; go: number; power: number; drag: number; top: number; loose: number; press: number }
/** Speed for every point of the line, m/s: as fast as the bends allow, and slow enough for the next ones. `share`: of what the car can do. `most`: that a driver dares on a sort of road. */
export function speeds(c: Course, a: Able, share: number, wet = 1, most?: (kind: number) => number): Float64Array {
  const { n } = c, v = new Float64Array(n), hold = (i: number) => holdOf(c.kind[i], a.loose) * wet;
  for (let i = 0; i < n; i++) { const k = Math.max(Math.abs(c.bend[i]), 1e-5) * (1 + Math.min(0.3, Math.max(0, Math.abs(c.bend[i]) - 0.02) * 8)), g = share * a.bend * hold(i); const low = share * a.bend / 9.81 * hold(i) * Math.max(-0.02, Math.min(0.008, c.dip[i])); // lighter on a brow, heavier in a dip
    v[i] = Math.min(a.top, Math.sqrt(g / Math.max(k - a.press * hold(i) * share - low, 1e-5)), c.dip[i] < -0.001 ? Math.sqrt(0.65 * 9.81 / -c.dip[i]) : 1e9, most ? most(c.kind[i]) : 1e9); }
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

/** What stands beside a course in the park or the city, all of it solid: the posts of the gates at the start and the finish, and boards with arrows where one road is left for another. */
export interface Post { kind: 'gate' | 'arrow'; x: number; y: number; halfX: number; halfY: number; yaw: number; base: number; height: number; way: number }
export function postsOf(c: Course, land: Land): Post[] {
  if (c.def.race || c.def.strip) return []; // they have their own
  if (c.def.city) return streetPosts(c, land);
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
/** The same in the city: on the sidewalks and the strip in the middle of the road, and where nothing else stands. */
function streetPosts(c: Course, land: Land): Post[] {
  const out: Post[] = [], solids = land.city!.solids, taken = (x: number, y: number) => solids.some(s => { const dx = x - s.x, dy = y - s.y; if (dx * dx + dy * dy > 90 * 90) return false; if (!s.hy) return dx * dx + dy * dy < (s.hx + 1.9) ** 2; const p = Math.cos(s.yaw), q = Math.sin(s.yaw); return Math.abs(dx * p + dy * q) < s.hx + 1.9 && Math.abs(dy * p - dx * q) < s.hy + 1.9; });
  for (const s of c.loop ? [0] : [c.start, c.finish]) for (const side of [1, -1]) {
    const i = at(c, Math.round(s / STEP)), high = c.kind[i] === HIGHWAY, edge = high ? STREETS[HIGHWAY][1] + 1.25 : (side > 0 ? c.hi[i] : -c.lo[i]) + CLEAR + 0.9, p = spot(c, s, side * edge); // on the highway they stand on the shoulder: it runs over bridges
    out.push({ kind: 'gate', x: p.x, y: p.y, halfX: 0.22, halfY: 0.22, yaw: Math.atan2(p.hy, p.hx), base: levelAt(land, p.x, p.y, c.z[i] + 1) - 0.3, height: 5.9, way: side });
  }
  const onRoad = (x: number, y: number) => land.roads.some(r => { const p = r.points, wide = (HALF_WIDTH[r.kind] + 0.3) ** 2; for (let k = 0; k + 5 < p.length; k += 3) { const ax = p[k], ay = p[k + 1], ux = p[k + 3] - ax, uy = p[k + 4] - ay; if (Math.abs(ax - x) > 60 || Math.abs(ay - y) > 60) continue; const u = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); if ((ax + ux * u - x) ** 2 + (ay + uy * u - y) ** 2 < wide) return true; } return false; });
  for (const t of c.turns) {
    const i = Math.round(t.at / STEP), [hx, hy] = along(c, at(c, i - 8)), b = at(c, i - 3); // straight on, beyond the road one turns into: in the middle, or on the sidewalk of the street that goes on there
    let done = false; for (let d = 9; d < 46 && !done; d += 0.5) for (const off of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12, 14, -14]) {
      const x = c.x[b] + hx * d - hy * off, y = c.y[b] + hy * d + hx * off; if ([-1.8, 0, 1.8].some(w => onRoad(x - hy * w, y + hx * w)) || taken(x, y)) continue;
      out.push({ kind: 'arrow', x, y, halfX: 0.12, halfY: 1.7, yaw: Math.atan2(hy, hx), base: levelAt(land, x, y, c.z[b] + 1) - 0.2, height: 1.9, way: t.way }); done = true; break;
    }
  }
  return out;
}
