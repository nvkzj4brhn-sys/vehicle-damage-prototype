// The nature park: hills, roads, forests and a lake, made from a list of road points and noise. The same on every run.
// Used by the physics and by the picture, so that both see exactly the same ground. z is up, metres.
import park from '../../maps/park.json' with { type: 'json' };
import { CLEAR, circuitPlan, wallsOf, type Wall } from './circuit.ts';
import { buildCity, type City } from './city.ts';
import { boardWalls, carve, sandy, lay as layFine, canyon, softOf, OFFROADS, type Patch, type SoftGround } from './offroad.ts';
import { buildRegion, STRIP_AT, stripWalls, type Area, type Join } from './region.ts';
import { layVenues, type Pass, type Venue } from './venues.ts';
import { ASPHALT, DIRT, HALF_WIDTH, HIGHWAY, TRACK } from './roads.ts';
export * from './roads.ts';

export const SIZE = 4096, CELL = 2, SIDE = SIZE / CELL + 1, HALF = SIZE / 2;
/** Trees and rocks stand at most one to a square of this size. */
export const TREE_CELL = 6, TREE_SIDE = Math.floor(SIZE / TREE_CELL);
export const WATER = 40;
/** Road information is kept for squares of this many cells, only where there are roads. */
export const TILE = 64, TILES = SIZE / CELL / TILE;
export const FIRM = [255, 255, 150, 110], GRASS = 40;
const REACH = [75, 42, 36, 30], SHOULDER = [2.5, 1.6, 1.2, 0.8], GRADE = [0.05, 0.1, 0.13, 0.19], EVEN = [160, 34, 24, 14];
export const SPRUCE = 0, PINE = 1, BIRCH = 2, OAK = 3, ROCK = 4;

/** `wide`: times the usual width. `even` and `grade`: how far its hills are evened out, m, and the steepest rise. `firm`: instead of what this kind of road has. */
export interface RoadPlan { name: string; kind: number; closed?: boolean; points: number[][]; wide?: number; firm?: number; even?: number; grade?: number }
export interface Building { x: number; y: number; halfX: number; halfY: number; yaw: number; base: number; height: number; /** Belongs to one of the `venues`, which has a picture of its own. */ venue?: boolean }
/** `points`: x, y, z every 2 m. */
export interface Road { name: string; kind: number; closed: boolean; points: Float32Array; oneway?: boolean; free?: boolean } // free: a highway of the city, joined by ramps only
/** Per corner: distance from the road's middle, to the left positive, and distance along it. `FAR` where there is none. */
export interface RoadTile { side: Float32Array; along: Float32Array }
export const FAR = 1000;
export interface Land {
  height: Float32Array;       // SIDE x SIDE, rows along x
  firm: Uint8Array;           // same places: 255 asphalt ... 40 grass
  woods: Uint8Array;          // same places: how dark the ground is under trees
  trees: Float32Array;        // per square: x, y, trunk radius; 0 = none
  treeKind: Uint8Array; treeHeight: Float32Array;
  tiles: Map<number, RoadTile>; // key: tile index * 4 + kind
  roads: Road[]; buildings: Building[]; /** Gas stations, farms and so on beside the roads. */ venues?: Venue[];
  walls: Wall[];              // of the race track
  race: boolean;
  map: number;                // 0 the nature park, 1 the race track, 2 the city, 3 the off-road map, 4 all but the race track, side by side
  extra?: Road[];             // of the region: the race track and the drag strip, where no traffic drives
  areas?: Area[];             // of that last one: what lies beyond the city, see region.ts. `roads` has those of all of them
  soft?: SoftGround;         // where it gives way under the wheels, see SOFT in offroad.ts
  patches?: Patch[];          // finer ground in some places of that one, see offroad.ts
  joints?: Int32Array;        // for the page: where roads meet, see `jointsOf` in crossways.ts
  city?: City; drawn?: Float32Array; // drawn: heights for the picture, lower where the city's own ground covers them
  start: { x: number; y: number; heading: number }; parked: { x: number; y: number; heading: number };
}

// --- Noise ---------------------------------------------------------------------------------------------------------------
const turnTable = new Uint8Array(512), slopes = new Float32Array(512);
{ let s = 20261223; const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const j = (s >>> 8) % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) turnTable[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { slopes[i * 2] = Math.cos(i / 256 * Math.PI * 2); slopes[i * 2 + 1] = Math.sin(i / 256 * Math.PI * 2); } }
/** Smooth hills between about -0.7 and 0.7, one unit apart. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = i & 255, b = j & 255;
  const g = (k: number, dx: number, dy: number) => slopes[k * 2] * dx + slopes[k * 2 + 1] * dy;
  const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10);
  const p = turnTable[a], q = turnTable[a + 1];
  const n0 = g(turnTable[p + b], u, v), n1 = g(turnTable[q + b], u - 1, v), n2 = g(turnTable[p + b + 1], u, v - 1), n3 = g(turnTable[q + b + 1], u - 1, v - 1);
  return n0 + s * (n1 - n0) + t * (n2 + s * (n3 - n2) - n0 - s * (n1 - n0));
}
/** A fixed random number 0..1 for a square. */
export function dice(i: number, j: number, k = 0): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function clamp(v: number, lo = 0, hi = 1) { return v < lo ? lo : v > hi ? hi : v; } // a function, because offroad.ts needs `curve` before this file has run
export const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };

/** The ground of the race track before that was built: low, long hills, and high ones around it all. */
function meadow(x: number, y: number): number {
  const far = Math.hypot(x, y);
  return 80 + 26 * noise(x / 520 + 40, y / 520 + 12) + 9 * noise(x / 210 + 3, y / 210 + 60) + 120 * ease((far - 850) / 700) * (0.55 + 0.7 * noise(x / 380 + 8, y / 380)) + 200 * ease((far - 1650) / 340);
}

/** The ground before any road was built. */
export function wild(x: number, y: number): number {
  const wx = x + 90 * noise(x / 420 + 7, y / 420), wy = y + 90 * noise(x / 420, y / 420 + 31);
  const far = Math.hypot(x, y) / 1580; // calmer where the highway runs
  const lively = 1 - 0.55 * Math.exp(-(((far - 1) / 0.16) ** 2));
  let h = 78 + 62 * noise(wx / 1000, wy / 1000) + lively * (44 * noise(wx / 430 + 3, wy / 430) + 20 * noise(wx / 190, wy / 190 + 9) + 6 * noise(x / 80, y / 80));
  const m = Math.exp(-((x + 330) ** 2 + (y - 330) ** 2) / (2 * 330 ** 2)); // the mountain, with ridges
  h += m * (135 + 50 * (0.5 - Math.abs(noise(wx / 260 + 5, wy / 260 + 5))));
  const lake = Math.exp(-(Math.hypot((x - 620) / 440, (y + 520) / 320) ** 3)); // and the lake
  h += (WATER - 9 - h) * lake;
  const edge = Math.max(Math.abs(x), Math.abs(y)) * 0.35 + Math.hypot(x, y) * 0.65;
  h += 260 * ease((edge - 1690) / 340) * (0.9 + 0.4 * noise(x / 330, y / 330)); // hills no car can climb close the park off
  return Math.max(h, 12);
}

/** The off-road map has finer ground in some places, and the region other ground beyond its border. From now on `groundAt` knows about it, because the heights do. */
interface Heights extends Float32Array { fine?: Patch[]; beyond?: Area[] }
export function setFine(l: Land) { /* once in every thread */ (l.height as Heights).fine = l.patches; (l.height as Heights).beyond = l.areas; for (const a of l.areas ?? []) setFine(a.land); }
/** The part of the region a place lies in, unless it is the city. */
export const areaAt = (areas: Area[] | undefined, x: number, y: number): Area | undefined => { if (areas && (x > HALF || y < -HALF)) for (const a of areas) if (Math.abs(x - a.dx) <= HALF && Math.abs(y - a.dy) <= HALF) return a; };
/** The same, together with the land there and the place in its own numbers. */
export function placeIn(land: Land, x: number, y: number): { land: Land; x: number; y: number } { const a = areaAt(land.areas, x, y); return a ? { land: a.land, x: x - a.dx, y: y - a.dy } : { land, x, y }; }
/** The nearest place that is not beyond the border: `most` from the middle, or in the region as far from the outer borders of all three maps. */
export function keepIn(region: boolean, most: number, x: number, y: number): [number, number] {
  const c = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v); if (!region) return [c(x, -most, most), c(y, -most, most)];
  return [c(x, -most, SIZE + most), c(y, -SIZE - most, most)];
}
/** Height and rise along x and y in a grid of its own, on the flat triangles that are drawn. */
export function gridAt(l: { along: number; across: number; cell: number; left: number; low: number; height: Float32Array }, x: number, y: number, out = [0, 0, 0]): number[] {
  const gx = (x - l.left) / l.cell, gy = (y - l.low) / l.cell;
  if (gx < 0 || gy < 0 || gx >= l.along - 1 || gy >= l.across - 1) { out[0] = out[1] = out[2] = 0; return out; }
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, o = j * l.along + i, h = l.height, b = h[o + 1], c = h[o + l.along];
  if (u + v < 1) { const a = h[o]; out[1] = (b - a) / l.cell; out[2] = (c - a) / l.cell; out[0] = a + (b - a) * u + (c - a) * v; }
  else { const d = h[o + l.along + 1]; out[1] = (d - c) / l.cell; out[2] = (d - b) / l.cell; out[0] = d + (c - d) * (1 - u) + (b - d) * (1 - v); }
  return out;
}
// --- Ground queries ------------------------------------------------------------------------------------------------------
/** Height and slope of the ground: flat triangles between the grid's corners, the same ones that are drawn. */
export function groundAt(height: Float32Array, x: number, y: number, out = [0, 0, 0]): number[] {
  const { fine, beyond } = height as Heights; if (beyond) { const a = areaAt(beyond, x, y); if (a) return groundAt(a.land.height, x - a.dx, y - a.dy, out); }
  if (fine) for (const p of fine) if (x > p.left && y > p.low && x < p.left + (p.along - 1) * p.cell && y < p.low + (p.across - 1) * p.cell) return gridAt(p, x, y, out);
  const gx = clamp((x + HALF) / CELL, 0, SIDE - 1.001), gy = clamp((y + HALF) / CELL, 0, SIDE - 1.001), i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, o = j * SIDE + i;
  const b = height[o + 1], c = height[o + SIDE];
  if (u + v < 1) { const a = height[o]; out[1] = (b - a) / CELL; out[2] = (c - a) / CELL; out[0] = a + (b - a) * u + (c - a) * v; }
  else { const d = height[o + SIDE + 1]; out[1] = (d - c) / CELL; out[2] = (d - b) / CELL; out[0] = d + (c - d) * (1 - u) + (b - d) * (1 - v); }
  return out; // height, rise per metre along x, and along y
}
export const heightAt = (l: Land, x: number, y: number) => groundAt(l.height, x, y)[0];

/** Where a repaired car goes: the nearest place on any road, facing along it, whichever way is closer to `heading`. */
/** Where a car is put down to drive on. `z`: how high it is now, in the city, where roads cross above each other. */
export function nearestRoad(l: Land, x: number, y: number, heading: number, z?: number): { x: number; y: number; heading: number; z?: number } {
  let best = Infinity, at: { x: number; y: number; heading: number; z?: number } = l.start;
  for (const r of l.roads) for (let i = 3; i + 5 < r.points.length; i += 6) {
    const p = r.points, d = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2 + (l.city && z !== undefined && Math.abs(p[i + 2] - z) > 3 ? 900 : 0);
    if (d >= best) continue;
    best = d;
    let way = Math.atan2(p[i + 4] - p[i - 2], p[i + 3] - p[i - 3]);
    if (!l.race && !r.oneway && Math.cos(way - heading) < 0) way += Math.PI; // a race goes one way
    const off = [7.7, 1.7, 0, 0, 1.7, 1.9, 5.05, 7.55, 0][r.kind]; // drive on the right
    at = { x: p[i] + off * Math.sin(way), y: p[i + 1] - off * Math.cos(way), heading: way, ...(l.city && { z: p[i + 2] }) };
  }
  return at;
}

// --- Building it ---------------------------------------------------------------------------------------------------------
/** A smooth curve through the points of a plan, resampled every 2 m. */
export function curve(points: number[][], closed = false, step = 2): number[][] {
  const n = points.length, get = (i: number) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]), fine: number[][] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)], parts = Math.max(4, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1));
    for (let k = 0; k < parts; k++) {
      const t = k / parts, w = [-t / 2 + t * t - t ** 3 / 2, 1 - 2.5 * t * t + 1.5 * t ** 3, t / 2 + 2 * t * t - 1.5 * t ** 3, -t * t / 2 + t ** 3 / 2];
      fine.push([0, 1].map(e => a[e] * w[0] + b[e] * w[1] + c[e] * w[2] + d[e] * w[3]));
    }
  }
  fine.push(get(closed ? 0 : n - 1).slice(0, 2));
  const at = [0]; for (let i = 1; i < fine.length; i++) at.push(at[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const count = Math.round(at[at.length - 1] / step), out: number[][] = [];
  for (let k = 0, i = 0; k <= count; k++) {
    const s = at[at.length - 1] * k / count;
    while (i < fine.length - 2 && at[i + 1] < s) i++;
    const u = (s - at[i]) / (at[i + 1] - at[i] || 1);
    out.push([fine[i][0] + (fine[i + 1][0] - fine[i][0]) * u, fine[i][1] + (fine[i + 1][1] - fine[i][1]) * u]);
  }
  return out;
}

/** Height along a road: follows the ground, but evened out and never too steep. `fixed` heights belong to roads it crosses. */
export function profile(ground: number[], fixed: number[], kind: number, closed: boolean, over = EVEN[kind], grade = GRADE[kind]): number[] {
  const n = ground.length, keep = (h: number[]) => { for (let i = 0; i < n; i++) if (!Number.isNaN(fixed[i])) h[i] = fixed[i]; if (closed) h[n - 1] = h[0]; };
  let h = ground.map(v => Math.max(v, WATER + 1.6));
  keep(h);
  const rounds = Math.round((over / 2) ** 2 / 2), most = grade * 2;
  const even = (times: number) => { for (let r = 0; r < times; r++) {
    const g = h.slice();
    for (let i = 0; i < n; i++) { const a = i ? g[i - 1] : closed ? g[n - 2] : g[0], b = i < n - 1 ? g[i + 1] : closed ? g[1] : g[n - 1]; h[i] = (a + 2 * g[i] + b) / 4; }
    keep(h);
  } };
  even(rounds);
  for (let r = 0; r < 1500; r++) { // share out what is too steep
    let worst = 0;
    for (let i = 1; i < n; i++) { const d = h[i] - h[i - 1], over = Math.abs(d) - most; if (over > 0) { worst = Math.max(worst, over); const m = Math.sign(d) * over / 2; h[i - 1] += m; h[i] -= m; } }
    for (let i = n - 1; i > 0; i--) { const d = h[i] - h[i - 1], over = Math.abs(d) - most; if (over > 0) { const m = Math.sign(d) * over / 2; h[i - 1] += m; h[i] -= m; } }
    keep(h);
    if (worst < 1e-3) break;
  }
  even(Math.min(12, rounds));
  return h;
}

/** What a road is laid into. `hard`: 1 where a road or a yard has already set the ground. `clear`: metres to the nearest road's edge. */
export interface Bed { height: Float32Array; firm: Uint8Array; hard: Float32Array; clear: Float32Array; tiles: Map<number, RoadTile>; roads: Road[] }
/** A road whose course and height are known already. `wide`: times the usual width, by how far along. */
export interface Made { line: number[][]; up: number[]; wide: (along: number) => number; most: number }
/** Lays roads into the ground, one after the other: those before set the height where they meet. */
export function layer({ height, firm, hard, clear, tiles, roads }: Bed, race = false) {
  const sumW = new Float32Array(SIDE * SIDE), sumH = new Float32Array(SIDE * SIDE), near = new Int32Array(SIDE * SIDE), nearD = new Float32Array(SIDE * SIDE).fill(1e9);
  const lay = (r: RoadPlan, width = r.wide ?? 1, level = false, made?: Made) => {
    const line = made?.line ?? curve(r.points, r.closed), n = line.length, kind = r.kind, usual = HALF_WIDTH[kind] * width, edge = SHOULDER[kind] + (race && r.closed && !made ? 13 : 0), reach = REACH[kind] + usual * (made?.most ?? 1) - HALF_WIDTH[kind] + edge - SHOULDER[kind]; // beside a race track the ground stays level for a while
    const onOther = made ? [] : line.map(([x, y]) => { const o = Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL); return hard[o] > 0.98 ? groundAt(height, x, y)[0] : NaN; });
    let up = made?.up ?? profile(line.map(([x, y]) => groundAt(height, x, y)[0]), onOther, kind, !!r.closed, r.even, r.grade);
    if (level) { const known = onOther.filter(v => !Number.isNaN(v)), m = known.length ? known[0] : up.reduce((s, v) => s + v / n, 0); up = up.map(() => m); }
    const touched: number[] = [], cells = Math.ceil(reach / CELL);
    line.forEach(([x, y], k) => {
      const ci = Math.round((x + HALF) / CELL), cj = Math.round((y + HALF) / CELL), h = up[k];
      for (let j = Math.max(0, cj - cells); j <= Math.min(SIDE - 1, cj + cells); j++) for (let i = Math.max(0, ci - cells); i <= Math.min(SIDE - 1, ci + cells); i++) {
        const d = (i * CELL - HALF - x) ** 2 + (j * CELL - HALF - y) ** 2;
        if (d > reach * reach) continue;
        const o = j * SIDE + i, q = 1 / (d + 6) ** 2;
        if (nearD[o] > 1e8) touched.push(o);
        sumW[o] += q; sumH[o] += q * h;
        if (d < nearD[o]) { nearD[o] = d; near[o] = k; }
      }
    });
    for (const o of touched) {
      const i = o % SIDE, j = (o - i) / SIDE, x = i * CELL - HALF, y = j * CELL - HALF;
      let side = 1e9, along = 0, left = 1, past = false;
      for (const k of [near[o] - 1, near[o]]) if (k >= 0 && k < n - 1) {
        const [ax, ay] = line[k], ex = line[k + 1][0] - ax, ey = line[k + 1][1] - ay, l2 = ex * ex + ey * ey, raw = ((x - ax) * ex + (y - ay) * ey) / l2, t = clamp(raw);
        const d = Math.hypot(x - ax - t * ex, y - ay - t * ey);
        if (d < side) { side = d; along = (k + t) * 2; left = ex * (y - ay) - ey * (x - ax) >= 0 ? 1 : -1; past = !r.closed && ((k === 0 && raw < 0) || (k === n - 2 && raw > 1)); }
      }
      const width1 = made ? made.wide(along) : 1, half = usual * width1, out = side - half - edge, h = sumH[o] / sumW[o], bank = clamp(2.4 * Math.abs(h - height[o]), 5, reach - half - edge);
      const share = 1 - ease(out / bank), was = hard[o];
      height[o] += (h - height[o]) * share * (1 - was);
      hard[o] = Math.max(was, 1 - ease(out / 4));
      clear[o] = Math.min(clear[o], side - half);
      if (r.firm) firm[o] += (r.firm - firm[o]) * clamp((half + 1 - side) / 2); // deep gravel
      else firm[o] = Math.max(firm[o], GRASS + (FIRM[kind] - GRASS) * clamp((half + (race ? 2 : 1) - side) / 2) * (kind === HIGHWAY ? clamp(side - 1) : 1)); // grass between the highway's two sides
      const ti = Math.min(TILES - 1, Math.floor(i / TILE)), tj = Math.min(TILES - 1, Math.floor(j / TILE));
      // Corners on the line between two squares belong to both.
      for (const a of i % TILE || !i || i === SIDE - 1 ? [ti] : [ti, ti - 1]) for (const b of j % TILE || !j || j === SIDE - 1 ? [tj] : [tj, tj - 1]) {
        const key = (b * TILES + a) * 4 + kind, e = (j - b * TILE) * (TILE + 1) + i - a * TILE;
        let t = tiles.get(key);
        if (!t) tiles.set(key, t = { side: new Float32Array((TILE + 1) ** 2).fill(FAR), along: new Float32Array((TILE + 1) ** 2) });
        if (side < Math.abs(t.side[e])) { t.side[e] = left * (past ? side + FAR : side / (width * width1)); t.along[e] = along; }
      }
      sumW[o] = sumH[o] = 0; nearD[o] = 1e9;
    }
    const points = new Float32Array(n * 3);
    line.forEach(([x, y], k) => { points[k * 3] = x; points[k * 3 + 1] = y; points[k * 3 + 2] = up[k]; });
    const road = { name: r.name, kind, closed: !!r.closed, points };
    roads.push(road);
    return road;
  };
  return lay;
}

export function buildLand(map = 0, join?: Join): Land {
  if (map === 2) return buildCity(join); if (map === 4) return buildRegion();
  const race = map === 1, rough = map === 3;
  const plan: { roads: RoadPlan[]; lot?: number } = race ? circuitPlan() : rough ? { roads: OFFROADS } : park as unknown as { roads: RoadPlan[]; lot: number }, open = race ? meadow : rough ? canyon : wild;
  const height = new Float32Array(SIDE * SIDE), firm = new Uint8Array(SIDE * SIDE).fill(GRASS), woods = new Uint8Array(SIDE * SIDE);
  // The hills on a coarse grid, then smooth curves in between.
  const K = 4, coarse = SIZE / CELL / K + 3, base = new Float32Array(coarse * coarse);
  for (let j = 0; j < coarse; j++) for (let i = 0; i < coarse; i++) base[j * coarse + i] = (join?.raw ?? open)((i - 1) * K * CELL - HALF, (j - 1) * K * CELL - HALF);
  const w = Array.from({ length: K }, (_, k) => { const t = k / K; return [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6]; });
  const rows = new Float32Array(coarse * SIDE), at = (i: number, k: number) => Math.min(i + k, coarse - 1);
  for (let j = 0; j < coarse; j++) for (let x = 0; x < SIDE; x++) { const i = Math.floor(x / K), q = w[x % K], o = j * coarse; rows[j * SIDE + x] = base[o + i] * q[0] + base[o + at(i, 1)] * q[1] + base[o + at(i, 2)] * q[2] + base[o + at(i, 3)] * q[3]; }
  for (let y = 0; y < SIDE; y++) { const j = Math.floor(y / K), q = w[y % K]; for (let x = 0; x < SIDE; x++) height[y * SIDE + x] = rows[j * SIDE + x] * q[0] + rows[at(j, 1) * SIDE + x] * q[1] + rows[at(j, 2) * SIDE + x] * q[2] + rows[at(j, 3) * SIDE + x] * q[3]; }

  const hard = new Float32Array(SIDE * SIDE);   // 1 where a road or a yard has already set the ground
  const clear = new Float32Array(SIDE * SIDE).fill(99); // distance to the nearest road's edge
  const tiles = new Map<number, RoadTile>(), roads: Road[] = [];
  if (rough) carve(height, firm, hard, clear);
  const all = plan.roads.slice().sort((a, b) => a.kind - b.kind);

  let passing: Pass | undefined; const bed: Bed = { height, firm, hard, clear, tiles, roads }, lay = layer(bed, race);
  for (const kind of [HIGHWAY, ASPHALT]) { for (const r of all) if (r.kind === kind) lay(r); if (kind === HIGHWAY) passing = join?.pass(bed, lay) || undefined; }

  const buildings: Building[] = []; let start: Land['start'], parked: Land['parked'];
  if (rough) start = parked = { x: 0, y: 8, heading: 0.9 };
  else if (!race) { // The car park where the drive starts, beside the summit road, with the lodge behind it.
  const main = roads.find(r => r.kind === ASPHALT)!.points, mark = Math.round(plan.lot! / 2) * 3;
  const way = Math.atan2(main[mark + 4] - main[mark - 2], main[mark + 3] - main[mark - 3]), beside = (d: number, on = 0) => [main[mark] + d * -Math.sin(way) + on * Math.cos(way), main[mark + 1] + d * Math.cos(way) + on * Math.sin(way)];
  lay({ name: 'Car park', kind: DIRT, points: [beside(0), beside(6), beside(15), beside(26)] }, 5.2, true);
  roads.pop(); // a yard, not a road
  const [lx, ly] = beside(46, 3);
  const [ex, ey] = beside(26), level = groundAt(height, ex, ey)[0]; // as high as the car park
  const yard = (x: number, y: number, radius: number) => { // level ground for a building
    const c = Math.ceil((radius + 14) / CELL), ci = Math.round((x + HALF) / CELL), cj = Math.round((y + HALF) / CELL);
    for (let j = cj - c; j <= cj + c; j++) for (let i = ci - c; i <= ci + c; i++) { const o = j * SIDE + i, d = Math.hypot(i * CELL - HALF - x, j * CELL - HALF - y) - radius, s = 1 - ease(d / 14); height[o] += (level - height[o]) * s * (1 - hard[o]); hard[o] = Math.max(hard[o], 1 - ease(d / 5)); clear[o] = Math.min(clear[o], d - 1); }
    return level;
  };
  buildings.push({ x: lx, y: ly, halfX: 9, halfY: 4.5, yaw: way, base: yard(lx, ly, 11), height: 3.2 });
  const [sx, sy] = beside(-1.7, -24), [px, py] = beside(21, 7);
  start = nearestRoad({ roads, start: { x: 0, y: 0, heading: 0 } } as unknown as Land, sx, sy, way); parked = { x: px, y: py, heading: way + Math.PI / 2 };
  } else { // behind the start line, in the first place of the grid
    const p = roads.find(r => r.name === 'Circuit')!.points, n = p.length / 3 - 1, i = (n - 8) * 3, way = Math.atan2(p[i + 4] - p[i + 1], p[i + 3] - p[i]);
    start = parked = { x: p[i] - 2.6 * Math.sin(way), y: p[i + 1] + 2.6 * Math.cos(way), heading: way };
  }
  for (const kind of [DIRT, TRACK]) for (const r of all) if (r.kind === kind) lay(r);
  if (race) roads.splice(0, roads.length, ...['Circuit', 'Drag strip'].flatMap(name => roads.filter(r => r.name === name))); // the gravel beside it is no road
  const sites = race && !join ? undefined : layVenues(map, bed, passing); if (sites) buildings.push(...sites.buildings);

  // Small unevenness: rough in the wild, a little on unpaved roads, none on asphalt.
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const o = j * SIDE + i, x = i * CELL - HALF, y = j * CELL - HALF, soft = 1 - hard[o];
    if (soft > 0) height[o] += soft * (0.85 * noise(x / 31, y / 31) + 0.22 * noise(x / 7.3, y / 7.3));
    if (!race && hard[o] > 0 && firm[o] > GRASS && firm[o] < 200) height[o] += hard[o] * (firm[o] < 130 ? 0.09 : 0.04) * noise(x / 5.7 + 11, y / 5.7);
  }

  const trees = new Float32Array(TREE_SIDE * TREE_SIDE * 3), treeKind = new Uint8Array(TREE_SIDE * TREE_SIDE), treeHeight = new Float32Array(TREE_SIDE * TREE_SIDE);
  plant({ height, woods, trees, treeKind, treeHeight }, clear, race, rough, race && !!join);
  const walls: Wall[] = race ? wallsOf(roads[0], (x, y) => groundAt(height, x, y)[0]) : []; if (race && roads[1]) walls.push(...stripWalls(groundAt(height, STRIP_AT.x, STRIP_AT.y)[0]));
  const land: Land = { height, firm, woods, trees, treeKind, treeHeight, tiles, roads, buildings, walls, race, map, start, parked, venues: sites?.venues };
  if (rough) { // the picture of the wide ground lies lower wherever finer ground covers it
    land.patches = layFine(height); const drawn = land.drawn = height.slice();
    for (const p of land.patches) { const to = (v: number) => (v + HALF) / CELL, i0 = Math.floor(to(p.left)) + 1, i1 = Math.ceil(to(p.left + (p.along - 1) * p.cell)) - 1, j0 = Math.floor(to(p.low)) + 1, j1 = Math.ceil(to(p.low + (p.across - 1) * p.cell)) - 1; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) drawn[j * SIDE + i] -= 4; }
    land.soft = softOf(firm, land.patches); setFine(land); land.walls = boardWalls(land).map(b => ({ ...b, kind: 'block' })); buildings.push({ x: -2, y: 25, halfX: 9, halfY: 4.5, yaw: 0, base: groundAt(height, -2, 25)[0], height: 3.2 });
  }
  return land;
}

/** How far the branches of a tree 1 m high reach out at a height of `h`, as nature.ts draws them. */
export function crownAt(kind: number, h: number): number {
  if (kind === ROCK) return h < 1 ? 0.9 : 0; const from = [0.16, 0.5, 0.3, 0.26][kind]; if (h < from || h > 1) return 0;
  if (kind === SPRUCE) return 0.24 * (1 - (h - from) / (1 - from)) ** 0.85;
  const u = (h - (from + 1) / 2) / ((1 - from) / 2 + 0.06); return Math.abs(u) < 1 ? [0, 0.28, 0.27, 0.46][kind] * Math.sqrt(1 - u * u) : 0;
}
/** Woods, single trees and rocks, wherever `clear`, the distance to the nearest road, leaves room. `thin`: only three trees in ten, at the edge of the desert. */
export function plant({ height, woods, trees, treeKind, treeHeight }: Pick<Land, 'height' | 'woods' | 'trees' | 'treeKind' | 'treeHeight'>, clear: Float32Array, race: boolean, dry = false, thin = false) {
  const forest = (x: number, y: number) => 0.62 + 1.5 * noise(x / 330 + 50, y / 330) + 0.7 * noise(x / 95, y / 95 + 70); // over 0.5: woods
  const g = [0, 0, 0];
  for (let j = 0; j < TREE_SIDE; j++) for (let i = 0; i < TREE_SIDE; i++) {
    const x = (i + 0.17 + 0.66 * dice(i, j, 1)) * TREE_CELL - HALF, y = (j + 0.17 + 0.66 * dice(i, j, 2)) * TREE_CELL - HALF, o = Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL);
    groundAt(height, x, y, g);
    const steep = Math.hypot(g[1], g[2]), dense = forest(x, y), luck = dice(i, j, 3), q = j * TREE_SIDE + i;
    if (g[0] < WATER + 0.7 || Math.max(Math.abs(x), Math.abs(y)) > HALF - 12) continue;
    const high = clamp((g[0] - 175) / 70);
    const room = race ? CLEAR : 0; if (clear[o] < room + 8 * dice(i, j, 10) * +race) continue;
    if (clear[o] > 4 && dice(i, j, 6) < 0.004 + 0.06 * clamp((steep - 0.45) * 2) + 0.012 * high) { // rocks, taller than a hood
      const r = 0.6 + 0.6 * luck; trees.set([x, y, r], q * 3); treeKind[q] = ROCK; treeHeight[q] = 1.3 + r * 0.9; continue;
    }
    if (thin && dice(i, j, 12) > 0.3) continue; const chance = dry ? 0.012 + 0.07 * clamp((dense - 0.5) * 3) : dense > 0.5 ? clamp(0.38 + (dense - 0.5) * 1.1, 0, 0.82) : 0.012;
    if (luck > chance * (1 - 0.75 * high) || steep > 1.15 || clear[o] < 2.6 + 1.6 * dice(i, j, 4)) continue;
    const mix = noise(x / 240 + 20, y / 240 + 90) + (dice(i, j, 5) - 0.5) * 0.55 + (g[0] - 95) / 260; // leafy trees low down, conifers higher up
    const kind = dry ? PINE : mix > 0.12 ? SPRUCE : mix > -0.05 ? PINE : mix > -0.2 ? BIRCH : OAK;
    const tall = [17, 16, 13, 13][kind] * (0.62 + 0.62 * dice(i, j, 7)) * (1 - 0.35 * high) * (dry ? 0.34 : 1);
    trees.set([x, y, 0.05 + tall * (kind === OAK ? 0.021 : kind === BIRCH ? 0.011 : 0.0145)], q * 3); treeKind[q] = kind; treeHeight[q] = tall;
  }
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const o = j * SIDE + i; if (dry) woods[o] = 255 * sandy(i * CELL - HALF, j * CELL - HALF); else if (clear[o] > 0) woods[o] = 255 * clamp((forest(i * CELL - HALF, j * CELL - HALF) - 0.42) * 5) * clamp((clear[o] - 0.5) / 4); }
}
