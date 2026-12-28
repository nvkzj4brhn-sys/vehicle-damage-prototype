// The whole region: the city in the middle, the nature park behind the mountains in the east, the red canyon behind those in the south. One paved road leads over each of the two passes.
// Each of the three keeps its own ground, and the numbers in it count from its own middle. Where two meet, both follow the same hills, so that nothing shows where one ends.
import { canyon } from './offroad.ts';
import { buildLand, CELL, curve, HALF, noise, profile, setFine, SIDE, wild, type Bed, type Land, type layer, type Road } from './land.ts';
import { relief } from './cityplan.ts';
import { joinRoads } from './crossways.ts';
import { ASPHALT, HALF_WIDTH } from './roads.ts';

/** One of the maps beside the city, and where its middle lies. `road`: the first of its roads in the list of all of them. */
export interface Area { land: Land; dx: number; dy: number; road: number }
/** What a map has to know to fit in: the ground before anything was built, and how to lay the roads over the passes. All in its own numbers. */
export interface Join { raw: (x: number, y: number) => number; pass: (bed: Bed, lay: ReturnType<typeof layer>) => { name: string; points: number[] } | void }
/** From the city to the park, and from the city to the canyon: where the middle of each lies. */
export const EAST = [4096, 0], SOUTH = [0, -4096]; // numbers, because land.ts has not run yet when this does
/** The road out of the city begins this far behind the end of the boulevard, as wide as that, and is as narrow as other country roads after so many metres more. */
const WIDEN = 9.4 / HALF_WIDTH[ASPHALT], NARROW = 90;

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
/** The hills, before anything is built, anywhere. */
export function raw(x: number, y: number): number {
  const B = 280, e = ease((x - HALF + B) / (2 * B)), s = ease((-y - HALF + B) / (2 * B)), city = (1 - e) * (1 - s), corner = e * s / 2, p = e * (1 - s) + corner, c = s * (1 - e) + corner;
  return (city && city * relief(x, y)) + (p && p * wild(x - EAST[0], y - EAST[1])) + (c && c * canyon(x - SOUTH[0], y - SOUTH[1]));
}

/** `points`: x, y and, among the mountains, how high the road lies; elsewhere it follows the ground. `slope`: how steep the hills beside it are cut back. */
interface Pass { name: string; points: (number | undefined)[][]; slope: (x: number, y: number) => number }
const PASSES: Pass[] = [
  { name: 'East Pass Road', slope: () => 0.62, points: [[1284, 0], [1340, 0], [1420, 10, 56], [1500, 62, 64], [1590, 128, 73], [1690, 120, 82], [1770, 40, 90], [1850, -50, 98], [1940, -96, 107], [2040, -80, 114], [2130, -20, 115], [2220, 40, 112], [2310, 46, 108], [2400, -10, 104], [2480, -76, 102], [2550, -114], [2612, -136]] },
  { name: 'Canyon Pass Road', slope: (_, y) => 0.62 + 0.5 * ease((-y - 2100) / 400), points: [[0, -1166], [0, -1222], [-14, -1300, 59], [-76, -1380, 68], [-160, -1450, 78], [-196, -1545, 88], [-140, -1632, 98], [-30, -1680, 108], [60, -1744, 118], [76, -1836, 128], [20, -1930, 137], [-30, -2030, 143], [-20, -2130, 145], [50, -2220, 141], [110, -2310, 133], [96, -2410, 124], [0, -2470, 115], [-90, -2540, 106], [-100, -2640, 96], [-10, -2710, 87], [70, -2780, 78], [60, -2870, 69], [-20, -2950, 60], [-64, -3030, 55], [-66, -3110], [-64, -3190], [-60, -3270], [-34, -3336], [10, -3396], [20, -3456], [-30, -3498], [-140, -3510], [-260, -3516], [-336, -3560], [-360, -3630], [-376, -3710], [-378, -3780], [-362, -3850], [-322, -3910], [-268, -3936]] },
];
/** Where the traffic drives in the canyon. The rest are trails, and a road full of holes, logs and boulders: those are for the player alone. */
const DRIVEN = ['Canyon Loop', 'East Road', 'Crest Road'];
export interface Course { name: string; line: number[][]; up: number[] }

/** The three of them, side by side. */
export function buildRegion(): Land {
  const courses: Course[] = [], pass = (k: number, [dx, dy]: number[]) => (bed: Bed, lay: ReturnType<typeof layer>) => {
    const { name, points, slope } = PASSES[k], c = courses[k] ??= course(PASSES[k], bed, dx, dy), line = c.line.map(([x, y]) => [x - dx, y - dy]);
    cut(bed, line, c.up, slope, dx, dy); lay({ name, kind: ASPHALT, points: [] }, 1, false, { line, up: c.up, most: WIDEN, wide: s => 1 + (WIDEN - 1) * (1 - ease((s - 14) / NARROW)) }); bed.roads.pop(); void points; return { name, points: line.flatMap(([x, y], i) => [x, y, c.up[i]]) };
  };
  const beside = (map: number, k: number, d: number[]) => buildLand(map, { raw: (x, y) => raw(x + d[0], y + d[1]), pass: pass(k, d) });
  const park = beside(0, 0, EAST), dry = beside(3, 1, SOUTH), city = buildLand(2, { raw, pass: (bed, lay) => { pass(0, [0, 0])(bed, lay); pass(1, [0, 0])(bed, lay); } });
  stitch(city.height, park.height, k => k * SIDE, true); stitch(city.height, dry.height, k => k, false, k => 0.5 * ease((SIDE - 1 - k) / 40)); // in the corner where all three meet the city already fits the park, so there only the canyon gives way
  for (const l of [city, park, dry]) if (l.drawn) for (let k = 0; k < SIDE; k++) for (let d = 0; d < 24; d++) { const o = l === dry ? (SIDE - 1 - d) * SIDE + k : -1, a = k * SIDE + SIDE - 1 - d, b = d * SIDE + k; for (const q of l === dry ? [o] : [a, b]) l.drawn[q] = l.height[q]; }
  const roads: Road[] = [...city.roads, ...courses.map(({ name, line, up }) => ({ name, kind: ASPHALT, closed: false, points: Float32Array.from(line.flatMap(([x, y], i) => [x, y, up[i]])) }))], areas: Area[] = [];
  for (const [land, [dx, dy]] of [[park, EAST], [dry, SOUTH]] as const) { areas.push({ land, dx, dy, road: roads.length }); for (const r of land.roads) roads.push({ ...r, points: r.points.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)) }); }
  const meetings = city.city!.meetings.slice(), east = city.roads.length, park1 = areas[0].road, dry1 = areas[1].road; joinRoads(roads, meetings, [east, east + 1], [...Array.from({ length: dry1 - park1 }, (_, k) => park1 + k), ...DRIVEN.map(name => roads.findIndex((r, k) => k >= dry1 && r.name === name))]);
  const all: Land = { ...city, map: 4, roads, areas, city: { ...city.city!, meetings } }; setFine(all); return all;
}

/** Where the road runs, a point every 2 m, and how high: it keeps the height of what it crosses. */
function course({ name, points }: Pass, { height, hard }: Bed, dx: number, dy: number): Course {
  const line = curve(points as number[][]), n = line.length, wish = new Float64Array(n), marks = points.map(p => { let best = 1e18, k = 0; line.forEach(([x, y], i) => { const d = (x - p[0]!) ** 2 + (y - p[1]!) ** 2; if (d < best) { best = d; k = i; } }); return k; });
  const ground = line.map(([x, y]) => { const inside = Math.abs(x - dx) < HALF && Math.abs(y - dy) < HALF; return inside ? height[Math.round((y - dy + HALF) / CELL) * SIDE + Math.round((x - dx + HALF) / CELL)] : raw(x, y); });
  for (let k = 0; k + 1 < marks.length; k++) { const a = points[k][2], b = points[k + 1][2], from = marks[k], to = marks[k + 1]; for (let i = from; i <= to; i++) { const u = (i - from) / (to - from || 1), z = a !== undefined && b !== undefined ? a + (b - a) * u : 0, w = a === undefined ? (b === undefined ? 0 : ease(u)) : b === undefined ? 1 - ease(u) : 1; wish[i] = ground[i] + ((a !== undefined && b !== undefined ? z : a ?? b ?? 0) - ground[i]) * w; } }
  const fixed = line.map(([x, y], i) => { if (i < 22) return raw(x, y); const a = x - dx, b = y - dy; if (Math.abs(a) > HALF || Math.abs(b) > HALF) return NaN; const o = Math.round((b + HALF) / CELL) * SIDE + Math.round((a + HALF) / CELL); return hard[o] > 0.98 ? height[o] : NaN; });
  return { name, line, up: profile([...wish], fixed, ASPHALT, false, 60, 0.115) };
}

/** Cuts the hills beside a road back to a valley, and fills up what lies too far below it. */
function cut({ height, hard }: Bed, line: number[][], up: number[], slope: (x: number, y: number) => number, dx: number, dy: number) {
  const R = 330, c = R / CELL, best = new Float32Array(SIDE * SIDE).fill(1e9), near = new Int32Array(SIDE * SIDE), sum = new Float32Array(SIDE * SIDE), share = new Float32Array(SIDE * SIDE), some: number[] = [];
  for (let k = 0; k < line.length; k += 5) { const [x, y] = line[k], ci = Math.round((x + HALF) / CELL), cj = Math.round((y + HALF) / CELL); for (let j = Math.max(0, cj - c); j <= Math.min(SIDE - 1, cj + c); j++) for (let i = Math.max(0, ci - c); i <= Math.min(SIDE - 1, ci + c); i++) { const d = (i * CELL - HALF - x) ** 2 + (j * CELL - HALF - y) ** 2, o = j * SIDE + i, q = 1 / (d + 300) ** 2; sum[o] += q * up[k]; share[o] += q; if (d < best[o]) { if (best[o] > 1e8) some.push(o); best[o] = d; near[o] = k; } } }
  for (const o of some) {
    const i = o % SIDE, x = i * CELL - HALF, y = (o - i) / SIDE * CELL - HALF, free = 1 - hard[o], h = height[o]; if (free <= 0) continue;
    let d = 1e9; for (const k of [near[o] - 5, near[o]]) { const a = line[k], b = line[Math.min(k + 5, line.length - 1)]; if (!a) continue; const ex = b[0] - a[0], ey = b[1] - a[1], u = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)); d = Math.min(d, Math.hypot(x - a[0] - u * ex, y - a[1] - u * ey)); }
    const far = Math.max(0, d - 14), at = sum[o] / share[o]; if (d > R) continue;
    const X = x + dx, Y = y + dy, most = at + 1 + slope(X, Y) * far * (1 + 0.5 * noise(X / 150 + 4, Y / 150)) + (7 * noise(X / 46, Y / 46 + 6) + 2.5 * noise(X / 17, Y / 17)) * ease(far / 60), least = at - 1 - 0.5 * far, soft = 1 - ease((d - R + 90) / 90);
    const over = h - most, under = least - h; let to = h; if (over > -8) to -= over > 8 ? over : (over + 8) ** 2 / 32; if (under > -8) to += under > 8 ? under : (under + 8) ** 2 / 32; // no sharp edges
    height[o] = h + (to - h) * free * soft;
  }
}

/** Both sides of a border get the same height there. `share`: how much of the way the first one goes. */
function stitch(a: Float32Array, b: Float32Array, along: (k: number) => number, east: boolean, share = (_: number) => 0.5) {
  const reach = 24, step = east ? 1 : SIDE, last = (SIDE - 1) * step; let worst = 0, where = 0;
  for (let k = 0; k < SIDE; k++) { const p = along(k) + (east ? last : 0), q = along(k) + (east ? 0 : last), d = b[q] - a[p], u = share(k); if (Math.abs(d) > worst) { worst = Math.abs(d); where = k * CELL - HALF; } for (let r = 0; r < reach; r++) { const w = 1 - ease(r / reach); a[p + (east ? -r : r * step)] += d * w * u; b[q + (east ? r : -r * step)] -= d * w * (1 - u); } }
  gaps.push(worst, where);
}
/** For the tests: how far apart the borders were, m. */
export const gaps: number[] = [];
