// The whole region: the city in the middle, the nature park behind the mountains in the east, the red canyon behind those in the south, and the motor park with the race track and the drag strip between those two.
// One paved road leads over each of the two passes from the city. A highway goes round the point where the four meet, and a link road leads from it into each of them.
// Each of the four keeps its own ground, and the numbers in it count from its own middle. Where two meet, both follow the same hills, so that nothing shows where one ends.
import { canyon } from './offroad.ts';
import { buildLand, CELL, curve, HALF, noise, profile, setFine, SIDE, wild, type Bed, type Land, type layer, type Road } from './land.ts';
import { relief } from './cityplan.ts';
import { joinRoads } from './crossways.ts';
import type { Wall } from './circuit.ts';
import { ASPHALT, HALF_WIDTH, HIGHWAY } from './roads.ts';

/** One of the maps beside the city, and where its middle lies. `road`: the first of its roads in the list of all of them. */
export interface Area { land: Land; dx: number; dy: number; road: number }
/** What a map has to know to fit in: the ground before anything was built, and how to lay the roads over the passes. All in its own numbers. */
export interface Join { raw: (x: number, y: number) => number; pass: (bed: Bed, lay: ReturnType<typeof layer>) => { name: string; points: number[] } | void }
/** From the city to the park, and from the city to the canyon: where the middle of each lies. */
export const EAST = [4096, 0], SOUTH = [0, -4096], MOTOR = [4096, -4096]; // numbers, because land.ts has not run yet when this does
/** The road out of the city begins this far behind the end of the boulevard, as wide as that, and is as narrow as other country roads after so many metres more. */
const WIDEN = 9.4 / HALF_WIDTH[ASPHALT], NARROW = 90;

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
/** The drag strip in the motor park: where it starts, in the numbers of that map, and how high it lies. */
export const STRIP_AT = { x: -300, y: 520, z: 70 };
/** Open country with hills around it, higher towards the outside. Level where the drag strip lies. */
function motorPark(x: number, y: number): number {
  const d = Math.hypot(x, y), far = Math.max(Math.abs(x), Math.abs(y)) * 0.35 + d * 0.65, z = STRIP_AT.z + 13 * noise(x / 520 + 40, y / 520 + 12) + 5 * noise(x / 210 + 3, y / 210 + 60) + 70 * ease((far - 1300) / 600) * (0.6 + 0.8 * noise(x / 380 + 8, y / 380)) + 210 * ease((Math.max(x, -y) - 1650) / 340);
  return STRIP_AT.z + (z - STRIP_AT.z) * ease(Math.hypot(Math.max(0, -760 - x, x - 760), Math.max(0, 430 - y, y - 620)) / 160);
}
/** The hills, before anything is built, anywhere. */
export function raw(x: number, y: number): number {
  const B = 280, e = ease((x - HALF + B) / (2 * B)), s = ease((-y - HALF + B) / (2 * B)), city = (1 - e) * (1 - s), p = e * (1 - s), c = s * (1 - e), m = e * s;
  const h = (city && city * relief(x, y)) + (p && p * wild(x - EAST[0], y - EAST[1])) + (c && c * canyon(x - SOUTH[0], y - SOUTH[1])) + (m && m * motorPark(x - MOTOR[0], y - MOTOR[1])), low = ease((1600 - Math.hypot(x - HALF, y + HALF)) / 450);
  return low ? 96 + (h - 96) * (1 - 0.65 * low) : h; // lower mountains where the four meet, for the highway
}

/** `points`: x, y and, among the mountains, how high the road lies; elsewhere it follows the ground. `slope`: how steep the hills beside it are cut back.
 * `own`: it does not begin at a street of the city. `ring`: a highway that ends where it begins. `on`: the numbers of the passes it begins and ends on, whose height it takes over there. */
interface Pass { name: string; points: (number | undefined)[][]; slope: (x: number, y: number) => number; own?: boolean; ring?: boolean; on?: number[] }
const PASSES: Pass[] = [
  { name: 'East Pass Road', slope: () => 0.62, points: [[1284, 0], [1340, 0], [1420, 10, 56], [1500, 62, 64], [1590, 128, 73], [1690, 120, 82], [1770, 40, 90], [1850, -50, 98], [1940, -96, 107], [2040, -80, 114], [2130, -20, 115], [2220, 40, 112], [2310, 46, 108], [2400, -10, 104], [2480, -76, 102], [2550, -114], [2612, -136]] },
  { name: 'Canyon Pass Road', slope: (_, y) => 0.62 + 0.5 * ease((-y - 2100) / 400), points: [[0, -1166], [0, -1222], [-14, -1300, 59], [-76, -1380, 68], [-160, -1450, 78], [-196, -1545, 88], [-140, -1632, 98], [-30, -1680, 108], [60, -1744, 118], [76, -1836, 128], [20, -1930, 137], [-30, -2030, 143], [-20, -2130, 145], [50, -2220, 141], [110, -2310, 133], [96, -2410, 124], [0, -2470, 115], [-90, -2540, 106], [-100, -2640, 96], [-10, -2710, 87], [70, -2780, 78], [60, -2870, 69], [-20, -2950, 60], [-64, -3030, 55], [-66, -3110], [-64, -3190], [-60, -3270], [-34, -3336], [10, -3396], [20, -3456], [-30, -3498], [-140, -3510], [-260, -3516], [-336, -3560], [-360, -3630], [-376, -3710], [-378, -3780], [-362, -3850], [-322, -3910], [-268, -3936]] },
  { name: 'Four Corners Highway', own: true, ring: true, slope: () => 0.55, points: [[2048, -1130, 88], [2350, -1330, 98], [2650, -1640, 106], [2900, -2048, 100], [3090, -2420, 90], [3180, -2800, 82], [3180, -3200, 74], [3080, -3560, 76], [2800, -3820, 84], [2420, -3880, 94], [2048, -3760, 104], [1700, -3520, 112], [1450, -3180, 116], [1340, -2760, 114], [1310, -2300, 110], [1330, -2000, 104], [1380, -1700, 96], [1510, -1410, 88], [1750, -1190, 84]] },
  { name: 'City Link', own: true, on: [2, 0], slope: () => 0.6, points: [[1510, -1410], [1480, -1260], [1500, -1060], [1540, -860], [1560, -640], [1555, -420], [1515, -220], [1455, -90], [1420, 10]] }, // east of the end of the railway tunnel
  { name: 'Park Link', own: true, on: [2], slope: () => 0.6, points: [[2650, -1640], [2720, -1520], [2790, -1400], [2850, -1260], [2936, -1064]] },
  { name: 'Canyon Link', own: true, on: [2, 1], slope: () => 0.6, points: [[1340, -2760], [1200, -2740], [1000, -2700], [780, -2720], [540, -2770], [300, -2780], [70, -2780]] },
  { name: 'Raceway Link', own: true, on: [2, 7], slope: () => 0.6, points: [[3180, -3200], [3240, -3225], [3330, -3290], [3400, -3340], [3448, -3345]] },
  { name: 'Raceway Road', own: true, slope: () => 0.62, points: [[4154, -1630], [4152, -1652], [4152, -1700, 101], [4176, -1780, 107], [4236, -1862, 113], [4216, -1960, 117], [4130, -2036, 117], [4048, -2120, 113], [3990, -2220, 107], [3900, -2310, 101], [3790, -2390, 95], [3700, -2500, 89], [3650, -2640, 84], [3590, -2790, 79], [3530, -2950, 75], [3480, -3120, 72], [3452, -3300, 70.5], [3440, -3440, 70], [3440, -3576, 70], [3440, -3680, 70], [3432, -3780, 70], [3430, -3860, 70.5], [3446, -3916], [3484, -3936]] },
];
/** The passes that begin in the city; those after them are around the motor park. In the list of all roads the first ones come before the park, the others last. */
const FROM_CITY = 2;
/** Where the traffic drives in the canyon. The rest are trails, and a road full of holes, logs and boulders: those are for the player alone. */
const DRIVEN = ['Canyon Loop', 'East Road', 'Crest Road'];
export interface Course { name: string; line: number[][]; up: number[]; ring?: boolean }

/** The four of them, side by side. */
export function buildRegion(): Land {
  const courses: Course[] = [], pass = (k: number, [dx, dy]: number[]) => (bed: Bed, lay: ReturnType<typeof layer>) => {
    const { name, points, slope, own, ring } = PASSES[k], c = courses[k] ??= course(PASSES[k], bed, dx, dy, courses), line = c.line.map(([x, y]) => [x - dx, y - dy]); if (own && !line.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < 2420)) return; // nowhere near this map
    cut(bed, line, c.up, slope, dx, dy, ring ? 24 : 14, own ? 15 : 5); lay({ name, kind: ring ? HIGHWAY : ASPHALT, closed: ring, points: [] }, 1, false, { line, up: c.up, most: own ? 1.3 : WIDEN, wide: ring ? () => 1 : own ? () => 1.25 : s => 1 + (WIDEN - 1) * (1 - ease((s - 14) / NARROW)) }); bed.roads.pop(); void points; return { name, points: line.flatMap(([x, y], i) => [x, y, c.up[i]]) };
  };
  // Raceway Road first, because a link ends on it. The one to the canyon needs that pass, which is known only once the canyon is being built, and lies in no other map but the city's.
  const others = (d: number[]) => (bed: Bed, lay: ReturnType<typeof layer>) => { for (const k of [7, 2, 3, 4, 6, ...courses[1] ? [5] : []]) pass(k, d)(bed, lay); };
  const beside = (map: number, k: number, d: number[]) => buildLand(map, { raw: (x, y) => raw(x + d[0], y + d[1]), pass: (bed, lay) => { const p = pass(k, d)(bed, lay); others(d)(bed, lay); if (map === 1) lay({ name: 'Drag strip', kind: ASPHALT, points: [[-656, STRIP_AT.y], [STRIP_AT.x, STRIP_AT.y], [0, STRIP_AT.y], [320, STRIP_AT.y], [640, STRIP_AT.y]] }, 24 / 3.6, true); return p; } });
  const park = beside(0, 0, EAST), dry = beside(3, 1, SOUTH), motor = beside(1, 7, MOTOR), city = buildLand(2, { raw, pass: (bed, lay) => { pass(0, [0, 0])(bed, lay); pass(1, [0, 0])(bed, lay); others([0, 0])(bed, lay); } });
  const near = roadsNear(courses); stitch(city.height, park.height, k => k * SIDE, true, undefined, near, [HALF, 0]); stitch(city.height, dry.height, k => k, false, k => 0.5 * ease((SIDE - 1 - k) / 40), near, [0, -HALF]); // in the corner where all meet the city already fits the park, so there only the canyon gives way
  stitch(park.height, motor.height, k => k, false, k => 0.5 * ease(k / 40), near, [EAST[0], -HALF]); stitch(dry.height, motor.height, k => k * SIDE, true, undefined, near, [HALF, SOUTH[1]]);
  for (const l of [city, park, dry]) if (l.drawn) for (let k = 0; k < SIDE; k++) for (let d = 0; d < 24; d++) { const o = l === dry ? (SIDE - 1 - d) * SIDE + k : -1, a = k * SIDE + SIDE - 1 - d, b = d * SIDE + k; for (const q of l === dry ? [o] : [a, b]) l.drawn[q] = l.height[q]; }
  const paved = courses.map(({ name, line, up, ring }): Road => ({ name, kind: ring ? HIGHWAY : ASPHALT, closed: !!ring, points: Float32Array.from(line.flatMap(([x, y], i) => [x, y, up[i]])) })), roads: Road[] = [...city.roads, ...paved.slice(0, FROM_CITY)], areas: Area[] = [];
  for (const [land, [dx, dy]] of [[park, EAST], [dry, SOUTH]] as const) { areas.push({ land, dx, dy, road: roads.length }); for (const r of land.roads) roads.push(moved(r, dx, dy)); }
  areas.push({ land: motor, dx: MOTOR[0], dy: MOTOR[1], road: roads.length }); roads.push(...paved.slice(FROM_CITY)); // the race track and the drag strip are not for the traffic: `extra`
  const meetings = city.city!.meetings.slice(), east = city.roads.length, park1 = areas[0].road, dry1 = areas[1].road; joinRoads(roads, meetings, [east, east + 1], [...Array.from({ length: dry1 - park1 }, (_, k) => park1 + k), ...DRIVEN.map(name => roads.findIndex((r, k) => k >= dry1 && r.name === name)), ...roads.map((_, k) => k).slice(areas[2].road)]);
  const all: Land = { ...city, map: 4, roads, areas, extra: motor.roads.map(r => moved(r, MOTOR[0], MOTOR[1])), city: { ...city.city!, meetings } }; setFine(all); return all;
}

const moved = (r: Road, dx: number, dy: number): Road => ({ ...r, points: r.points.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)) });
/** What stands beside the drag strip, for the physics: a wall on each side, and the stands behind them. As stripview.ts draws them. */
export const stripWalls = (base: number): Wall[] => [1, -1].flatMap(side => [{ x: STRIP_AT.x + 425, y: STRIP_AT.y + side * 9.3, halfX: 475, halfY: 0.3, height: 1.05 }, { x: STRIP_AT.x + 45, y: STRIP_AT.y + side * 18.6, halfX: 55, halfY: 3.7, height: 3.4 }].map(w => ({ kind: 'strip' as const, yaw: 0, base, ...w })));

/** Where the road runs, a point every 2 m, and how high: it keeps the height of what it crosses. */
function course({ name, points, own, ring, on }: Pass, { height, hard }: Bed, dx: number, dy: number, known: Course[]): Course {
  const line = curve(points as number[][], !!ring), n = line.length, wish = new Float64Array(n), marks = points.map(p => { let best = 1e18, k = 0; line.forEach(([x, y], i) => { const d = (x - p[0]!) ** 2 + (y - p[1]!) ** 2; if (d < best) { best = d; k = i; } }); return k; });
  const ground = line.map(([x, y]) => { const inside = Math.abs(x - dx) < HALF && Math.abs(y - dy) < HALF; return inside ? height[Math.round((y - dy + HALF) / CELL) * SIDE + Math.round((x - dx + HALF) / CELL)] : raw(x, y); });
  for (let k = 0; k + 1 < marks.length; k++) { const a = points[k][2], b = points[k + 1][2], from = marks[k], to = marks[k + 1]; for (let i = from; i <= to; i++) { const u = (i - from) / (to - from || 1), z = a !== undefined && b !== undefined ? a + (b - a) * u : 0, w = a === undefined ? (b === undefined ? 0 : ease(u)) : b === undefined ? 1 - ease(u) : 1; wish[i] = ground[i] + ((a !== undefined && b !== undefined ? z : a ?? b ?? 0) - ground[i]) * w; } }
  if (ring) { // evenly from one height to the next
    const to = [...marks, n - 1], z = [...points, points[0]].map(p => p[2]!); for (let k = 1; k < to.length; k++) for (let i = to[k - 1]; i <= to[k]; i++) wish[i] = z[k - 1] + (z[k] - z[k - 1]) * (i - to[k - 1]) / (to[k] - to[k - 1] || 1);
    return { name, line, ring, up: profile([...wish], line.map(() => NaN), HIGHWAY, true, 90, 0.05) };
  }
  const upOf = (k: number, [x, y]: number[]) => { let best = 1e18, h = 0; known[k].line.forEach(([a, b], i) => { const d = (a - x) ** 2 + (b - y) ** 2; if (d < best) { best = d; h = known[k].up[i]; } }); return h; };
  if (on) { const a = upOf(on[0], line[0]), b = on[1] !== undefined ? upOf(on[1], line[n - 1]) : ground[n - 1]; for (let i = 0; i < n; i++) wish[i] = a + (b - a) * i / (n - 1); }
  const fixed = line.map(([x, y], i) => { if (i < 22 && !own) return raw(x, y); if (on && i < 8) return upOf(on[0], [x, y]); if (on?.[1] !== undefined && i > n - 9) return upOf(on[1], [x, y]); const a = x - dx, b = y - dy; if (Math.abs(a) > HALF || Math.abs(b) > HALF) return NaN; const o = Math.round((b + HALF) / CELL) * SIDE + Math.round((a + HALF) / CELL); return hard[o] > 0.98 ? height[o] : NaN; });
  return { name, line, up: profile([...wish], fixed, ASPHALT, false, 60, own ? 0.1 : 0.115) };
}

/** Cuts the hills beside a road back to a valley, and fills up what lies too far below it. `flat`: so far from its middle nothing rises. `step`: how many points of the line are taken together. */
function cut({ height, hard }: Bed, line: number[][], up: number[], slope: (x: number, y: number) => number, dx: number, dy: number, flat = 14, step = 5) {
  const R = 330, c = R / CELL, best = new Float32Array(SIDE * SIDE).fill(1e9), near = new Int32Array(SIDE * SIDE), sum = new Float32Array(SIDE * SIDE), share = new Float32Array(SIDE * SIDE), some: number[] = [];
  for (let k = 0; k < line.length; k += step) { const [x, y] = line[k]; if (Math.abs(x) > HALF + R + 2 || Math.abs(y) > HALF + R + 2) continue; const ci = Math.round((x + HALF) / CELL), cj = Math.round((y + HALF) / CELL); for (let j = Math.max(0, cj - c); j <= Math.min(SIDE - 1, cj + c); j++) for (let i = Math.max(0, ci - c); i <= Math.min(SIDE - 1, ci + c); i++) { const d = (i * CELL - HALF - x) ** 2 + (j * CELL - HALF - y) ** 2, o = j * SIDE + i, q = 1 / (d + 300) ** 2; sum[o] += q * up[k]; share[o] += q; if (d < best[o]) { if (best[o] > 1e8) some.push(o); best[o] = d; near[o] = k; } } }
  for (const o of some) {
    const i = o % SIDE, x = i * CELL - HALF, y = (o - i) / SIDE * CELL - HALF, free = 1 - hard[o], h = height[o]; if (free <= 0) continue;
    let d = 1e9; for (const k of [near[o] - step, near[o]]) { const a = line[k], b = line[Math.min(k + step, line.length - 1)]; if (!a) continue; const ex = b[0] - a[0], ey = b[1] - a[1], u = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)); d = Math.min(d, Math.hypot(x - a[0] - u * ex, y - a[1] - u * ey)); }
    const far = Math.max(0, d - flat), at = sum[o] / share[o]; if (d > R) continue;
    const X = x + dx, Y = y + dy, most = at + 1 + slope(X, Y) * far * (1 + 0.5 * noise(X / 150 + 4, Y / 150)) + (7 * noise(X / 46, Y / 46 + 6) + 2.5 * noise(X / 17, Y / 17)) * ease(far / 60), least = at - 1 - 0.5 * far, soft = 1 - ease((d - R + 90) / 90);
    const over = h - most, under = least - h; let to = h; if (over > -8) to -= over > 8 ? over : (over + 8) ** 2 / 32; if (under > -8) to += under > 8 ? under : (under + 8) ** 2 / 32; // no sharp edges
    height[o] = h + (to - h) * free * soft;
  }
}

/** Both sides of a border get the same height there. `share`: how much of the way the first one goes. */
function stitch(a: Float32Array, b: Float32Array, along: (k: number) => number, east: boolean, share = (_: number) => 0.5, road: (x: number, y: number) => boolean = () => false, at = [0, 0]) {
  const step = east ? 1 : SIDE, last = (SIDE - 1) * step; let worst = 0, where = 0;
  // `reach`: over how many squares the difference fades out. Where a road runs along behind the line it ends before that road, which has the right height already.
  const free = (side: number) => { const raw = Array.from({ length: SIDE }, (_, k) => { for (let r = 1; r < REACH; r++) { const u = -HALF + k * CELL, v = r * CELL * side; if (east ? road(at[0] + v, at[1] + u) : road(at[0] + u, at[1] - v)) return Math.max(3, r - 1); } return REACH; }); return raw.map((_, k) => { let s = 0, n = 0; for (let q = Math.max(0, k - 6); q <= Math.min(SIDE - 1, k + 6); q++) { let low = REACH; for (let o = Math.max(0, q - 6); o <= Math.min(SIDE - 1, q + 6); o++) low = Math.min(low, raw[o]); s += low; n++; } return s / n; }); };
  const A = free(-1), B = free(1);
  for (let k = 0; k < SIDE; k++) { const p = along(k) + (east ? last : 0), q = along(k) + (east ? 0 : last), d = b[q] - a[p], u = share(k); if (Math.abs(d) > worst) { worst = Math.abs(d); where = k * CELL - HALF; } for (let r = 0; r < REACH; r++) { a[p + (east ? -r : r * step)] += d * (1 - ease(Math.min(1, r / A[k]))) * u; b[q + (east ? r : -r * step)] -= d * (1 - ease(Math.min(1, r / B[k]))) * (1 - u); } }
  gaps.push(worst, where);
}
const REACH = 24;
/** Whether one of the roads over the borders lies there, with its shoulders. */
function roadsNear(courses: Course[]) {
  const on = new Set<number>(), key = (x: number, y: number) => Math.round(x / 2) * 100000 + Math.round(y / 2); for (const c of courses) { const w = c.ring ? 14 : 8; for (const [x, y] of c.line) if (Math.abs(x - HALF) < 90 || Math.abs(y + HALF) < 90) for (let i = -w; i <= w; i += 2) for (let j = -w; j <= w; j += 2) if (i * i + j * j <= w * w) on.add(key(x + i, y + j)); }
  return (x: number, y: number) => on.has(key(x, y));
}
/** For the tests: how far apart the borders were, m. */
export const gaps: number[] = [];
