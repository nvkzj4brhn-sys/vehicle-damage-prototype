// Builds the city: the ground with its curbs, the streets for the traffic, what is solid, and what is drawn. Everything comes from the plan in cityplan.ts and citylots.ts.
import { areaAt, CELL, crownAt, groundAt, HALF, HIGHWAY, noise, plant, RAMP, SIDE, TREE_CELL, TREE_SIDE, layer, type Land, type Road } from './land.ts';
import type { Join } from './region.ts';
import { BED, BRIDGE, CURB, FOOT, HUMP, place, Plan, PORTAL, RAIL_Y, RAMP_HALF, relief, RING_HALF, SUNK, TRACKS, WALL, type Rim } from './cityplan.ts';
import { decksOf, wallsOf, type CarPark } from './carpark.ts';
import { Contents, GROUND, within, type Isle, type Part, type Roof, type Round, type Thing } from './citylots.ts';
import type { Hull, Shape, Sight } from './citysights.ts';
import { drawGround, type Chunk } from './citymesh.ts';

/** Fine heights above the wide grid: squares of 8 m with a height every 25 cm, only where there are edges. Steps of 2 mm. */
export const FINE = { tile: 8, cell: 0.25, n: 33, side: 512, unit: 0.002 };
/** `map`: for every square 128 + its height if it is all level, or 256 + the number of its heights in `cells`. */
export interface Detail { map: Uint16Array; cells: Int8Array }
/** A stretch of a bridge: ax ay az bx by bz, how far it reaches to the right and to the left. */
export const DECK = 9; // the last number: how far below its surface something still counts as on it
/** Something solid: a box from `bottom` to `top`, or round with `hy` 0. */
export interface Solid { x: number; y: number; hx: number; hy: number; yaw: number; top: number; bottom: number; steep?: number } // steep: how much top and bottom rise per metre along y
/** Traffic lights of one junction. `shift`: seconds its round begins later than others. */
export interface Light { x: number; y: number; shift: number; lead?: number } // lead: this group has green most of the time, while a race comes along there
export interface Crossing { x: number; y: number; half: number; road: number; i: number }
/** What a driver finds at a junction, by the way they come: 0 against the points of the road, 1 along them. `line`: metres from the middle of the junction to where one stops. */
export interface Rule { stop: number; group: number; line: number }
export interface Meeting { i: number; other: number; j: number; end: boolean; otherEnd: boolean; light: number; rule: [Rule, Rule]; node: number }
export interface City {
  detail: Detail; decks: Float32Array; carparks: CarPark[]; solids: Solid[]; lights: Light[]; crossings: Crossing[]; meetings: Meeting[][];
  humps: { road: number; i: number }[];
  signals: Record<number, [number, number]>;      // for the traffic lights in `things`: which junction, and which of its two groups
  stalls: Float32Array;                           // x, y, z, yaw of parked cars
  parts: Part[]; roofs: Roof[]; rounds: Round[]; sights: Sight[]; shapes: (Shape & { z: number })[]; hulls: Hull[]; things: Thing[]; columns: { x: number; y: number; r: number; top: number; yaw: number }[]; names: string[]; chunks: Chunk[];
  outline: number[][];                            // around everything that is built
  elev: number[]; shady: number[][];              // for shadows from afar: how high each of the `decks` is above the ground; x, y and height of the trees
  blocks: { poly: number[][]; kind: number }[];   // for the map
}
/** Seconds of one round of traffic lights, and how long green and yellow last in each half of it. */
export const ROUND = 44, GREEN = 17, YELLOW = 3;
/** Gives these groups the longer green, and takes it from all others. */
export function lead(lights: Light[], groups: [number, number][] = []) { for (const l of lights) l.lead = undefined; for (const [k, g] of groups) if (lights[k]) lights[k].lead = g; }
/** 0 green, 1 yellow, 2 red, 3 red and yellow. */
export function lightAt(l: Light, group: number, time: number): number {
  if (l.lead !== undefined) { const t = (((time + l.shift) % ROUND) + ROUND) % ROUND; return group === l.lead ? (t < 29 ? 0 : t < 32 ? 1 : t > ROUND - 1.2 ? 3 : 2) : t > 34 && t < 39 ? 0 : t >= 39 && t < 42 ? 1 : t > 32.8 && t <= 34 ? 3 : 2; }
  const t = (((time + l.shift + (group ? ROUND / 2 : 0)) % ROUND) + ROUND) % ROUND; return t < GREEN ? 0 : t < GREEN + YELLOW ? 1 : t > ROUND - 1.2 ? 3 : 2;
}

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
export const GRIDSTEP = 8; // m: the city's ground is level between points this far apart, so that what is drawn and what is driven on agree

export function buildCity(join?: Join): Land {
  const plan = new Plan(!!join); plan.outline();
  const { ring } = plan, height = new Float32Array(SIDE * SIDE), K = GRIDSTEP / CELL, n = (SIDE - 1) / K + 1, coarse = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) coarse[j * n + i] = (join?.raw ?? relief)(i * GRIDSTEP - HALF, j * GRIDSTEP - HALF);
  // Level triangles between the points of the coarse grid, split the same way as those of the fine one.
  const flat = (x: number, y: number) => {
    const gx = clamp((x + HALF) / GRIDSTEP, 0, n - 1.001), gy = clamp((y + HALF) / GRIDSTEP, 0, n - 1.001), i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, o = j * n + i, b = coarse[o + 1], c = coarse[o + n];
    if (u + v < 1) { const a = coarse[o]; return a + (b - a) * u + (c - a) * v; } const d = coarse[o + n + 1]; return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  // How far each point of the grid lies outside the city, 0 within it; and how far inside.
  const outer = plan.blocks.find(b => b.area < 0)!, outline = outer.rim.map(p => [p.x + p.nx * p.walk, p.y + p.ny * p.walk]), inside = new Uint8Array(SIDE * SIDE); scan(outline, -HALF, CELL, SIDE, (j, a, b) => { inside.fill(1, j * SIDE + a, j * SIDE + b + 1); });
  const out = distances(inside, 1), deep = distances(inside, 0);
  // Round hills outside: smooth curves, first along the rows, then across them.
  const w = Array.from({ length: K }, (_, k) => { const t = k / K; return [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6]; }), rows = new Float32Array(n * SIDE), to = (k: number) => (k < 0 ? 0 : k > n - 1 ? n - 1 : k);
  for (let j = 0; j < n; j++) for (let i = 0; i < SIDE; i++) { const k = Math.floor(i / K), q = w[i % K], o = j * n; rows[j * SIDE + i] = coarse[o + to(k - 1)] * q[0] + coarse[o + k] * q[1] + coarse[o + to(k + 1)] * q[2] + coarse[o + to(k + 2)] * q[3]; }
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const o = j * SIDE + i, x = i * CELL - HALF, y = j * CELL - HALF, d = out[o]; if (d < 16) { height[o] = flat(x, y); continue; } const k = Math.floor(j / K), q = w[j % K]; height[o] = rows[to(k - 1) * SIDE + i] * q[0] + rows[k * SIDE + i] * q[1] + rows[to(k + 1) * SIDE + i] * q[2] + rows[to(k + 2) * SIDE + i] * q[3] + clamp((d - 24) / 40) * (0.7 * noise(x / 31, y / 31) + 0.2 * noise(x / 7.3, y / 7.3)); }
  const at = (x: number, y: number) => Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL), clear = Float32Array.from(out, v => v - 9);
  // Outside, the ground makes room for the highway where that is low, and for the railway.
  const n1 = ring.pts.length - 1, beside = new Float32Array(SIDE * SIDE).fill(99), whose = new Int16Array(SIDE * SIDE); // metres from the middle of the highway, and its nearest point
  for (let k = 0; k < n1; k++) { const [x, y] = ring.pts[k], [lx, ly] = ring.left[k], ci = Math.round((x + HALF) / CELL), cj = Math.round((y + HALF) / CELL); for (let j = cj - 24; j <= cj + 24; j++) for (let i = ci - 24; i <= ci + 24; i++) { const dx = i * CELL - HALF - x, dy = j * CELL - HALF - y, o = j * SIDE + i; if (Math.abs(dx * ly - dy * lx) > ring.step) continue; const d = Math.sqrt(dx * dx + dy * dy); if (d < 46 && d < beside[o]) { beside[o] = d; whose[o] = k; } } }
  for (let o = 0; o < beside.length; o++) { const d = beside[o], k = whose[o]; if (d > 90) continue; clear[o] = Math.min(clear[o], d - 15); if (out[o] > 10) height[o] += (ring.pts[k][2] - 0.32 - height[o]) * clamp((3.2 - ring.elev[k]) / 2) * (1 - ease((d - 14.5) / 24)); }
  for (let i = 0; i < SIDE; i++) { const x = i * CELL - HALF; if (Math.abs(x) > PORTAL + 9) continue; const level = flat(x, RAIL_Y); for (let j = at(0, RAIL_Y - 90); j < at(0, RAIL_Y + 90); j += SIDE) { const o = Math.floor(j / SIDE) * SIDE + i, d = Math.abs(Math.floor(j / SIDE) * CELL - HALF - RAIL_Y); clear[o] = Math.min(clear[o], d - 10); if (out[o] < 12) continue; const free = ease((Math.abs(x) - PORTAL + 60) / 60); height[o] += (level - height[o]) * (1 - ease((d - 9) / clamp(2 * Math.abs(height[o] - level), 8, 70 - 45 * free))); } }
  // The lake in the southwest, between the ring, the railway and the edge of the city.
  for (let j = at(0, -1010) / SIDE | 0; j < SIDE && j * CELL - HALF < -590; j++) for (let i = Math.round((-1180 + HALF) / CELL); i * CELL - HALF < -680; i++) { const o = j * SIDE + i, x = i * CELL - HALF, y = j * CELL - HALF, m = Math.min(beside[o] - 44, out[o] - 26, -594 - y, 90) + 9 * noise(x / 48, y / 48) + 3 * noise(x / 13, y / 13 + 4); if (m <= 0) continue; height[o] = Math.max(Math.min(height[o], 33.5 + 2 * noise(x / 40, y / 40)), height[o] - 0.44 * m * ease(m / 10)); clear[o] = Math.min(clear[o], height[o] - 43); }
  // Beyond the ring the hills keep below the lanes that lead round there from the expressway.
  const [, free] = plan.ways; for (const [list, half] of [[free.pts.map(([x, y, z]) => ({ x, y, z })), RING_HALF], ...plan.joints.map(q => [q.pts, RAMP_HALF] as const)] as const) for (let k = 0; k < list.length; k += 3) { const { x, y, z } = list[k], ci = Math.round((x + HALF) / CELL), cj = Math.round((y + HALF) / CELL), R = Math.ceil((half + 26) / CELL); for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { const o = j * SIDE + i, d = Math.hypot(i * CELL - HALF - x, j * CELL - HALF - y) - half; if (d > 26) continue; clear[o] = Math.min(clear[o], d - 3); if (out[o] > 12) height[o] = Math.min(height[o], z - 2.2 + 0.55 * Math.max(0, d - 3)); } }
  const hard = new Float32Array(join ? out.length : 0), tiles: Land['tiles'] = new Map(); if (join) for (let o = 0; o < hard.length; o++) hard[o] = Math.max(1 - ease((out[o] - 14) / 30), 1 - ease((beside[o] - 46) / 20)); if (join) for (const j of plan.joints) for (let k = 0; k < j.pts.length; k += 4) { const { x, y } = j.pts[k]; for (let b = -40; b <= 40; b += CELL) for (let a = -40; a <= 40; a += CELL) { const o = at(x + a, y + b); hard[o] = Math.max(hard[o], 1 - ease((Math.hypot(a, b) - 24) / 16)); } }
  const ground = (x: number, y: number) => { const o = at(x, y); return out[o] < 12 ? flat(x, y) : bilinear(height, x, y); };

  for (const j of plan.joints) for (const q of j.pts) q.elev = q.z - ground(q.x, q.y); free.pts.forEach((p, i) => { free.elev[i] = p[2] - ground(p[0], p[1]); });
  const contents = new Contents(plan, ground), decks = makeDecks(plan), humps = makeHumps(plan);
  const detail = makeDetail(plan, contents, humps);
  const chunks = drawGround(plan, contents, humps, decks.strips, ground);

  // What the ground is made of.
  const firm = new Uint8Array(SIDE * SIDE).fill(40), woods = new Uint8Array(SIDE * SIDE); for (let o = 0; o < firm.length; o++) if (out[o] < 1) firm[o] = 255;
  const tint = (poly: number[][], v: number) => scan(poly, -HALF, CELL, SIDE, (j, a, b) => firm.fill(v, j * SIDE + a, j * SIDE + b + 1)), SOFT: Record<number, number> = { [GROUND.lawn]: 52, [GROUND.gravel]: 150, [GROUND.sand]: 105, [GROUND.path]: 170 };
  for (const f of contents.fills) if (SOFT[f.kind]) tint(f.poly, SOFT[f.kind]); for (const p of contents.patches) if (p.kind !== GROUND.paint) tint(p.poly, SOFT[p.kind] ?? 255);
  for (let i = 0; i < SIDE; i++) for (let j = at(0, RAIL_Y - 6); j <= at(0, RAIL_Y + 6); j += SIDE) { const o = Math.floor(j / SIDE) * SIDE + i, x = i * CELL - HALF; if (Math.abs(x) < PORTAL && !contents.crossings.some(c => Math.abs(c.x - x) < c.half + 5)) firm[o] = 140; }
  if (join) { const bed = { height, firm, hard, clear, tiles, roads: [] }; join.pass(bed, layer(bed)); } // the roads out of the city

  // Streets for the traffic. The ring first, then the streets as they are, then the ramps, each over its whole length.
  const roads: Road[] = [{ name: 'City Ring', kind: HIGHWAY, closed: true, free: true, points: Float32Array.from(ring.pts.flat()) }], where = plan.streets.map(st => (st.ramp !== undefined ? -1 : roads.push({ name: st.name, kind: st.sort.kind, closed: false, points: Float32Array.from(st.pts.flatMap(([x, y]) => [x, y, ground(x, y)])) }) - 1));
  const ramps = plan.ramps.map(r => roads.push({ name: `${r.street} ramp`, kind: RAMP, closed: false, oneway: true, points: Float32Array.from(r.pts.flatMap(p => [p.x, p.y, p.z])) }) - 1);
  // Last the expressway and what joins it to the ring, so that all others keep their numbers.
  const ways = [0, roads.push({ name: free.name, kind: HIGHWAY, closed: false, free: true, points: Float32Array.from(free.pts.flat()) }) - 1], joints = plan.joints.map(j => roads.push({ name: j.to.way ? `${free.name} ramp` : `${ring.name} ramp`, kind: RAMP, closed: false, oneway: true, points: Float32Array.from(j.pts.flatMap(p => [p.x, p.y, p.z])) }) - 1);
  const meetings: Meeting[][] = roads.map(() => []), lights: Light[] = [], none: Rule = { stop: 0, group: 0, line: 0 };
  const near = (road: number, x: number, y: number) => { const p = roads[road].points; let best = 1e18, k = 0; for (let i = 0; i < p.length; i += 3) { const d = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2; if (d < best) { best = d; k = i / 3; } } return k; };
  for (const node of plan.nodes) {
    if (node.arms.length < 3) continue;
    if (node.light >= 0) lights[node.light] = { x: node.x, y: node.y, shift: Math.round(((node.x * 0.9 + node.y * 1.3) / 13.5) % ROUND) };
    const ids = [...new Set(node.arms.map(a => a.street))]; if (ids.length !== 2) throw new Error(`${ids.length} streets at one node`);
    const road = (k: number) => (plan.streets[k].ramp !== undefined ? ramps[plan.streets[k].ramp!] : where[k]), index = ids.map(k => near(road(k), node.x, node.y));
    ids.forEach((k, m) => {
      const o = ids[1 - m], arms = node.arms.filter(a => a.street === k), others = node.arms.filter(a => a.street === o), from = (dir: number): Rule => { const a = arms.find(a => a.dir === -dir); return a ? { stop: a.stop, group: a.light, line: a.mouth + (a.crossing ? 4.9 : 1.6) } : none; };
      meetings[road(k)].push({ i: index[m], other: road(o), j: index[1 - m], end: arms.length < 2, otherEnd: others.length < 2, light: node.light, rule: [from(-1), from(1)], node: plan.nodes.indexOf(node) });
    });
  }
  const joined = (road: number, i: number, way: number, j: number) => { const ends = !roads[way].closed && (j < 4 || j > roads[way].points.length / 3 - 5); if (ends) j = j < 4 ? 0 : roads[way].points.length / 3 - 1; meetings[road].push({ i, other: way, j, end: true, otherEnd: ends, light: -1, rule: [none, none], node: -1 }); meetings[way].push({ i: j, other: road, j: i, end: ends, otherEnd: true, light: -1, rule: [none, none], node: -1 }); };
  ramps.forEach((road, k) => { const p = plan.ramps[k].pts, last = p.length - 1; const way = ways[plan.ramps[k].way]; for (const i of [0, last]) joined(road, i, way, near(way, p[i].x, p[i].y)); });
  joints.forEach((road, k) => { const j = plan.joints[k]; joined(road, 0, ways[j.from.way], j.from.i); joined(road, j.pts.length - 1, ways[j.to.way], j.to.i); });
  const crossings = contents.crossings.map(c => ({ x: c.x, y: RAIL_Y, half: c.half, road: where[c.street], i: near(where[c.street], c.x, RAIL_Y) }));

  // What cannot be driven through.
  const { carparks } = contents, solids: Solid[] = decks.walls.concat(carparks.flatMap(wallsOf)); for (const p of contents.parts) if (p.solid && !p.hollow) solids.push({ x: p.x, y: p.y, hx: p.hx, hy: p.hy, yaw: p.yaw, top: p.z + p.h, bottom: p.low > 0.4 ? p.z + p.low : p.z - 3 });
  for (const p of contents.parts) if (!p.solid && p.low < 5.2 && p.low > 3 && p.look === 9) solids.push({ x: p.x, y: p.y, hx: p.hx, hy: p.hy, yaw: p.yaw, top: p.z + p.h, bottom: p.z + p.low }); // the roof of a filling station
  const columns = contents.columns.map(c => { let best = 1e18, yaw = 0; for (const w of plan.ways) for (let i = 0; i < w.pts.length; i += 2) { const d = (w.pts[i][0] - c.x) ** 2 + (w.pts[i][1] - c.y) ** 2; if (d < best) { best = d; yaw = Math.atan2(w.left[i][1], w.left[i][0]); } } return { ...c, yaw }; }); for (const c of columns) solids.push({ x: c.x, y: c.y, hx: c.r, hy: c.r, yaw: c.yaw, top: c.top, bottom: ground(c.x, c.y) - 2 });
  for (const h of contents.hulls) { const z = ground(h.x, h.y) + CURB; solids.push({ x: h.x, y: h.y, hx: h.hx, hy: h.hy, yaw: h.yaw, top: z + h.h, bottom: h.low ? z + h.low : z - 3 }); }
  for (const r of contents.rounds) if (r.solid) solids.push({ x: r.x, y: r.y, hx: r.r, hy: 0, yaw: 0, top: r.z + r.h, bottom: r.z - 2 });
  for (const e of [-1, 1]) for (const s of [-1, 1]) { const z = flat(e * PORTAL, RAIL_Y); solids.push({ x: e * (PORTAL + 3), y: RAIL_Y + s * 13.9, hx: 3, hy: 8.5, yaw: 0, top: z + 11, bottom: z - 3 }); if (s > 0) solids.push({ x: e * (PORTAL + 6), y: RAIL_Y, hx: 2, hy: 6, yaw: 0, top: z + 11, bottom: z - 3 }); }

  // Trees: those of the city, and woods on the hills.
  const trees = new Float32Array(TREE_SIDE * TREE_SIDE * 3), treeKind = new Uint8Array(TREE_SIDE * TREE_SIDE), treeHeight = new Float32Array(TREE_SIDE * TREE_SIDE);
  plant({ height, woods, trees, treeKind, treeHeight }, clear, false);
  for (const t of contents.trees) { const q = Math.floor((t.y + HALF) / TREE_CELL) * TREE_SIDE + Math.floor((t.x + HALF) / TREE_CELL); trees.set([t.x, t.y, 0.05 + t.tall * [0.0145, 0.0145, 0.011, 0.018][t.kind]], q * 3); treeKind[q] = t.kind; treeHeight[q] = t.tall; }
  // Nothing grows through the highway or a ramp, from under the bridge to above a truck: neither a trunk nor a branch.
  const fell = (x: number, y: number, z: number, half: number) => {
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
      const q = (Math.floor((y + HALF) / TREE_CELL) + b) * TREE_SIDE + Math.floor((x + HALF) / TREE_CELL) + a; if (!(trees[q * 3 + 2] > 0)) continue;
      const far = Math.hypot(trees[q * 3] - x, trees[q * 3 + 1] - y) - half - 0.6, tall = treeHeight[q], foot = far < 9 ? flat(trees[q * 3], trees[q * 3 + 1]) : 0; if (far >= 9) continue;
      for (let up = z - 1.6; up < z + 5; up += 0.6) { const h = (up - foot) / tall; if (h > 1 || (up < foot && z + 5 < foot)) break; if (Math.max(trees[q * 3 + 2], tall * crownAt(treeKind[q], Math.max(0, h))) > far) { trees.fill(0, q * 3, q * 3 + 3); break; } }
    }
  };
  for (const w of plan.ways) for (const p of w.pts) fell(p[0], p[1], p[2], RING_HALF); for (const r of [...plan.ramps, ...plan.joints]) for (const p of r.pts) fell(p.x, p.y, p.z, RAMP_HALF);

  // The hills are drawn everywhere; under the city they are lowered, or they would show through.
  const drawn = height.slice(); for (let o = 0; o < drawn.length; o++) if (out[o] <= 0) drawn[o] -= clamp(0.9 + deep[o] / 14, 0.9, 6);
  for (let o = 0; o < beside.length; o++) if (beside[o] < 8.5 && ring.elev[whose[o]] < 1.6) drawn[o] -= 0.9;
  for (let i = 0; i < SIDE; i++) if (Math.abs(i * CELL - HALF) < PORTAL + 9) for (const y of [-6, -4, -2, 0, 2, 4, 6]) { const o = at(i * CELL - HALF, RAIL_Y + y); if (out[o] > 0) drawn[o] -= Math.abs(y) > 5 ? 0.3 : 0.9; }
  const full = contents.stalls.filter(s => s.full).concat(contents.garaged), stalls = new Float32Array(full.length * 4); full.forEach((s, i) => stalls.set([s.x, s.y, ground(s.x, s.y) + s.up, s.yaw], i * 4));
  const first = plan.streets.findIndex(s => s.name === 'Fourth Street'), st = place(plan.streets[first], 335, -1.65), start = { x: st.x, y: st.y, heading: Math.PI / 2 }, parked = { ...start };
  const city: City = { detail, decks: Float32Array.from([...decks.list, ...carparks.flatMap(decksOf)]), carparks, solids, lights, crossings, meetings, signals: Object.fromEntries(plan.nodes.flatMap((n, k) => n.arms.flatMap((a, i) => (a.stop === 3 ? [[k * 8 + i, [n.light, a.light]]] : [])))), humps: humps.map(h => ({ road: where[h.street], i: Math.round(h.s / plan.streets[h.street].step) })), stalls, parts: contents.parts, roofs: contents.roofs, rounds: contents.rounds, sights: contents.sights, shapes: contents.shapes.map(s => ({ ...s, z: ground(s.x, s.y) + CURB })), hulls: contents.hulls, things: contents.things, columns, names: plan.streets.map(s => s.name), chunks, outline, elev: decks.elev, shady: contents.trees.filter(t => trees[(Math.floor((t.y + HALF) / TREE_CELL) * TREE_SIDE + Math.floor((t.x + HALF) / TREE_CELL)) * 3 + 2] > 0).map(t => [t.x, t.y, t.tall]), blocks: contents.fills.map(f => ({ poly: f.poly, kind: f.kind })) };
  return { height, firm, woods, trees, treeKind, treeHeight, tiles, roads, buildings: [], walls: [], race: false, map: 2, start, parked, city, drawn };
}

/** How high the ground is at a place in the city, with its curbs. A bridge counts if it is not above `z`; without `z` it does not count. */
export function levelAt(land: Land, x: number, y: number, z = -1e9): number {
  if (land.areas && areaAt(land.areas, x, y)) return groundAt(land.height, x, y)[0];
  const h = bilinear(land.height, x, y), c = land.city; if (!c) return h; const { tile, n, side, unit } = FINE, gx = clamp((x + HALF) / tile, 0, side - 1e-6), gy = clamp((y + HALF) / tile, 0, side - 1e-6), i = Math.floor(gx), j = Math.floor(gy), what = c.detail.map[j * side + i]; let up = h;
  if (what < 256) up += (what - 128) * unit; else { const u = (gx - i) * (n - 1), v = (gy - j) * (n - 1), a = Math.min(n - 2, Math.floor(u)), b = Math.min(n - 2, Math.floor(v)), o = (what - 256) * n * n + b * n + a, q = c.detail.cells, p = u - a, r = v - b; up += ((q[o] * (1 - p) + q[o + 1] * p) * (1 - r) + (q[o + n] * (1 - p) + q[o + n + 1] * p) * r) * unit; }
  if (z > -1e8) { const d = c.decks; let near = spans.get(d); if (!near) { near = new Map(); for (let k = 0; k < d.length; k += DECK) { const wide = Math.max(-d[k + 6], d[k + 7]) + 1; for (let a = Math.floor((Math.min(d[k], d[k + 3]) - wide) / 32); a <= Math.floor((Math.max(d[k], d[k + 3]) + wide) / 32); a++) for (let b = Math.floor((Math.min(d[k + 1], d[k + 4]) - wide) / 32); b <= Math.floor((Math.max(d[k + 1], d[k + 4]) + wide) / 32); b++) { const key = a * 4096 + b, l = near.get(key); if (l) l.push(k); else near.set(key, [k]); } } spans.set(d, near); }
    for (const k of near.get(Math.floor(x / 32) * 4096 + Math.floor(y / 32)) ?? []) { const ex = d[k + 3] - d[k], ey = d[k + 4] - d[k + 1], l = Math.hypot(ex, ey), s = ((x - d[k]) * ex + (y - d[k + 1]) * ey) / l, o = ((y - d[k + 1]) * ex - (x - d[k]) * ey) / l; if (s < -0.25 || s > l + 0.25 || o < d[k + 6] || o > d[k + 7]) continue; const t = d[k + 2] + (d[k + 5] - d[k + 2]) * clamp(s / l); if (t > up && z > t - d[k + 8]) up = t; } }
  return up;
}
const spans = new WeakMap<Float32Array, Map<number, number[]>>();
/** Heights between the points of the grid, for places outside the city. */
function bilinear(h: Float32Array, x: number, y: number) { const gx = clamp((x + HALF) / CELL, 0, SIDE - 1.001), gy = clamp((y + HALF) / CELL, 0, SIDE - 1.001), i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, o = j * SIDE + i, b = h[o + 1], c = h[o + SIDE]; if (u + v < 1) return h[o] + (b - h[o]) * u + (c - h[o]) * v; const d = h[o + SIDE + 1]; return d + (c - d) * (1 - u) + (b - d) * (1 - v); }

/** Rows of a grid inside an outline: calls `put` with the row and its first and last point. */
export function scan(poly: number[][], from: number, cell: number, side: number, put: (row: number, a: number, b: number) => void, low = from) {
  const rows = new Map<number, number[]>();
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) { const [ax, ay] = poly[k], [bx, by] = poly[i], lo = Math.min(ay, by), hi = Math.max(ay, by); for (let j = Math.max(0, Math.ceil((lo - low) / cell)); j < side && low + j * cell < hi; j++) { const y = low + j * cell; if (y < lo) continue; const x = ax + (bx - ax) * (y - ay) / (by - ay), r = rows.get(j); if (r) r.push(x); else rows.set(j, [x]); } }
  for (const [j, xs] of rows) { xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) { const a = Math.max(0, Math.ceil((xs[k] - from) / cell)), b = Math.min(side - 1, Math.floor((xs[k + 1] - from) / cell)); if (b >= a) put(j, a, b); } }
}
/** Metres from every point of the grid to the nearest one where `on` is `goal`. */
function distances(on: Uint8Array, goal: number) {
  const d = new Float32Array(SIDE * SIDE), W = CELL * Math.SQRT2; for (let o = 0; o < d.length; o++) d[o] = on[o] === goal ? 0 : 1e6;
  for (let j = 1; j < SIDE - 1; j++) for (let i = 1; i < SIDE - 1; i++) { const o = j * SIDE + i; if (d[o]) d[o] = Math.min(d[o], d[o - 1] + CELL, d[o - SIDE] + CELL, d[o - SIDE - 1] + W, d[o - SIDE + 1] + W); }
  for (let j = SIDE - 2; j > 0; j--) for (let i = SIDE - 2; i > 0; i--) { const o = j * SIDE + i; if (d[o]) d[o] = Math.min(d[o], d[o + 1] + CELL, d[o + SIDE] + CELL, d[o + SIDE + 1] + W, d[o + SIDE - 1] + W); }
  return d;
}

/** Bumps across the streets of the suburbs that make people slow down. */
export interface Hump { street: number; s: number }
function makeHumps(plan: Plan): Hump[] { return plan.edges.flatMap(e => { const st = plan.streets[e.street], long = e.to - e.from; if (st.sort.id !== 3 || long < 130) return []; const s = (e.from + e.to) / 2 + 9; return e.drops.some(l => l.some(d => s > d.from - 3 && s < d.to + 3)) ? [] : [{ street: e.street, s }]; }); }

// --- Curbs, tracks and bumps for the physics -------------------------------------------------------------------------------
function makeDetail(plan: Plan, contents: Contents, humps: Hump[]): Detail {
  const { tile, cell, n, side, unit } = FINE, map = new Uint16Array(side * side).fill(128), level = (h: number) => 128 + Math.round(h / unit);
  const lists = new Map<number, number[]>(), segs: { a: Rim; b: Rim; outer: boolean }[] = [], grid = (v: number) => Math.floor((v + HALF) / tile);
  const mark = (x0: number, y0: number, x1: number, y1: number, id: number) => { for (let j = grid(y0); j <= grid(y1); j++) for (let i = grid(x0); i <= grid(x1); i++) { const k = j * side + i, l = lists.get(k); if (l) { if (id >= 0) l.push(id); } else lists.set(k, id >= 0 ? [id] : []); } };
  for (const b of plan.blocks) {
    if (b.area > 0) scan(b.rim.map(p => [p.x, p.y]), -HALF + tile / 2, tile, side, (j, p, q) => map.fill(level(CURB), j * side + p, j * side + q + 1));
    b.rim.forEach((p, i) => { const q = b.rim[(i + 1) % b.rim.length], reach = b.area < 0 ? Math.max(p.walk, q.walk) + 2.7 : p.path < CURB || q.path < CURB ? Math.max(p.walk, q.walk) : 1.5, xs = [p.x - p.nx * 0.3, q.x - q.nx * 0.3, p.x + p.nx * reach, q.x + q.nx * reach], ys = [p.y - p.ny * 0.3, q.y - q.ny * 0.3, p.y + p.ny * reach, q.y + q.ny * reach]; segs.push({ a: p, b: q, outer: b.area < 0 }); mark(Math.min(...xs) - 0.2, Math.min(...ys) - 0.2, Math.max(...xs) + 0.2, Math.max(...ys) + 0.2, segs.length - 1); });
  }
  const ends = PORTAL + 6; for (let x = -ends; x < ends; x += tile / 2) mark(x, RAIL_Y - BED - 1, x, RAIL_Y + BED + 1, -1);
  const box = (p: number[][]) => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const; };
  const isles = new Map<number, Isle[]>(), bumps = new Map<number, { x: number; y: number; tx: number; ty: number; half: number }[]>();
  const hold = <T>(to: Map<number, T[]>, [x0, y0, x1, y1]: readonly [number, number, number, number], t: T) => { mark(x0 - 0.3, y0 - 0.3, x1 + 0.3, y1 + 0.3, -1); for (let j = grid(y0 - 0.3); j <= grid(y1 + 0.3); j++) for (let i = grid(x0 - 0.3); i <= grid(x1 + 0.3); i++) { const k = j * side + i, l = to.get(k); if (l) l.push(t); else to.set(k, [t]); } };
  for (const i of contents.isles) hold(isles, box(i.rim), i);
  for (const h of humps) { const st = plan.streets[h.street], p = place(st, h.s, 0), half = st.sort.half - 0.35, poly = [-1, 1].flatMap(a => [-1, 1].map(b => { const q = place(st, h.s + a * HUMP.long, b * half); return [q.x, q.y]; })); hold(bumps, box(poly), { x: p.x, y: p.y, tx: p.ny, ty: -p.nx, half }); }
  // Which of the fine points lie on a block.
  const fine = side * (n - 1) + 1, on = new Map<number, Uint8Array>(); for (const k of lists.keys()) on.set(k, new Uint8Array(n * n));
  for (const b of plan.blocks) scan(b.rim.map(p => [p.x, p.y]), -HALF, cell, fine, (j, p, q) => {
    const tj = Math.min(side - 1, Math.floor(j / (n - 1))); for (const t of j % (n - 1) || !j ? [tj] : [tj, tj - 1]) for (let i = Math.floor(p / (n - 1)) - +(p % (n - 1) === 0); i <= Math.floor(q / (n - 1)); i++) { const o = on.get(t * side + i); if (o) { const row = (j - t * (n - 1)) * n, from = Math.max(0, p - i * (n - 1)), to = Math.min(n - 1, q - i * (n - 1)); if (to >= from) o.fill(b.area > 0 ? 1 : 2, row + from, row + to + 1); } }
  });
  const cells = new Int8Array(lists.size * n * n), dist = new Float32Array(n * n), h = new Float32Array(n * n), cuts: number[] = []; let count = 0;
  for (const [k, list] of lists) {
    const x0 = (k % side) * tile - HALF, y0 = Math.floor(k / side) * tile - HALF, flags = on.get(k)!; dist.fill(9);
    for (let o = 0; o < h.length; o++) h[o] = flags[o] === 1 ? CURB : 0; // around the city, 2 means it is still within its outline
    for (const id of list) {
      const { a, b, outer } = segs[id], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey || 1e-9, reach = outer ? Math.max(a.walk, b.walk) + 2.6 : a.path < CURB || b.path < CURB ? Math.max(a.walk, b.walk) : 1.5, i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach - x0) / cell)), i1 = Math.min(n - 1, Math.floor((Math.max(a.x, b.x) + reach - x0) / cell)), j0 = Math.max(0, Math.ceil((Math.min(a.y, b.y) - reach - y0) / cell)), j1 = Math.min(n - 1, Math.floor((Math.max(a.y, b.y) + reach - y0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = x0 + i * cell, y = y0 + j * cell, u = clamp(((x - a.x) * ex + (y - a.y) * ey) / l2), dx = x - a.x - ex * u, dy = y - a.y - ey * u, r = Math.sqrt(dx * dx + dy * dy), o = j * n + i; if (r > reach || r >= dist[o]) continue;
        const nx = a.nx + (b.nx - a.nx) * u, ny = a.ny + (b.ny - a.ny) * u, d = dx * nx + dy * ny >= 0 ? r : -r; dist[o] = r;
        const curb = a.curb + (b.curb - a.curb) * u, path = a.path + (b.path - a.path) * u, walk = a.walk + (b.walk - a.walk) * u;
        if (d < 0.25) h[o] = curb * clamp((d + 0.12) / 0.24); else if (d < 1.3) h[o] = curb + (path - curb) * clamp((d - 0.25) / 1.05); else if (d < walk) h[o] = path; else if (outer) h[o] = path * clamp((walk + 2.5 - d) / 2.5);
      }
    }
    const mx = x0 + tile / 2, my = y0 + tile / 2;
    if (Math.abs(my - RAIL_Y) < BED + 1 + tile / 2 && Math.abs(mx) < ends + tile) { // the bed of the railway with its rails
      const c = contents.crossings.find(c => Math.abs(c.x - mx) < 24);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + i * cell, d = Math.abs(y0 + j * cell - RAIL_Y), o = j * n + i; if (c && Math.abs(x - c.x) < c.half + plan.streets[c.street].sort.walk - 0.05) continue; if (d > BED + 0.6) continue; const gone = clamp((BED + 0.55 - d) / 1.15); h[o] += (-SUNK - h[o]) * gone; for (const r of [TRACKS - 0.7175, TRACKS + 0.7175]) h[o] = Math.max(h[o], -SUNK + 0.15 * clamp(1.3 - Math.abs(d - r) / 0.14)); }
    }
    for (const i of isles.get(k) ?? []) { const [lx, ly, hx, hy] = box(i.rim), near = i.rim.filter((p, m) => { const q = i.rim[(m + 1) % i.rim.length]; return Math.max(p[0], q[0]) > x0 - 0.4 && Math.min(p[0], q[0]) < x0 + tile + 0.4 && Math.max(p[1], q[1]) > y0 - 0.4 && Math.min(p[1], q[1]) < y0 + tile + 0.4; }).map(p => [p, i.rim[(i.rim.indexOf(p) + 1) % i.rim.length]]); for (let b = 0; b < n; b++) {
      const y = y0 + b * cell; if (y < ly - 0.2 || y > hy + 0.2) continue;
      cuts.length = 0; for (let m = 0, q = i.rim.length - 1; m < i.rim.length; q = m++) { const [ax, ay] = i.rim[m], [bx, by] = i.rim[q]; if ((ay > y) !== (by > y)) cuts.push((bx - ax) * (y - ay) / (by - ay) + ax); } // where this row crosses the outline
      for (let a = 0; a < n; a++) { const x = x0 + a * cell; if (x < lx - 0.2 || x > hx + 0.2) continue; let on = false; for (const c of cuts) if (x < c) on = !on; const d = edgeOf(near, on, x, y); if (d > -0.12) { const o = b * n + a; h[o] = Math.max(h[o], i.base + (i.top - i.base) * clamp((d + 0.12) / 0.24)); } }
    } }
    for (const b of bumps.get(k) ?? []) for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) { const x = x0 + p * cell - b.x, y = y0 + q * cell - b.y, s = x * b.tx + y * b.ty, d = Math.abs(x * b.ty - y * b.tx); if (Math.abs(s) < HUMP.long && d < b.half) h[q * n + p] = Math.max(h[q * n + p], HUMP.high * (1 - (s / HUMP.long) ** 2) * clamp((b.half - d) / 0.4)); }
    for (let o = 0; o < h.length; o++) cells[count * n * n + o] = Math.round(h[o] / unit); map[k] = 256 + count++;
  }
  return { map, cells };
}
/** Metres from the nearest of the `edges` of an outline, above 0 inside, which is where `on` is true. */
function edgeOf(edges: number[][][], on: boolean, x: number, y: number) { let best = 1; for (const [[ax, ay], [bx, by]] of edges) { const ex = bx - ax, ey = by - ay, u = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)); const dx = x - ax - ex * u, dy = y - ay - ey * u, d = dx * dx + dy * dy; if (d < best) best = d; } best = Math.sqrt(best); return on ? best : -best; }

// --- The highway -----------------------------------------------------------------------------------------------------------
/** One line across a bridge. `lo` and `hi`: from where to where it reaches, to the left of its middle; `right` and `left`: whether there is a wall on that side. */
export interface Rung { x: number; y: number; z: number; nx: number; ny: number; lo: number; hi: number; right: boolean; left: boolean; along: number; elev: number }
export interface Strip { rungs: Rung[]; ring: boolean; closed: boolean }
function makeDecks(plan: Plan): { strips: Strip[]; list: Float32Array; walls: Solid[]; elev: number[] } {
  const elev: number[] = [];
  const { ramps, joints, ways } = plan, strips: Strip[] = [], list: number[] = [], walls: Solid[] = [];
  const OPEN = RING_HALF + RAMP_HALF - 0.25, gone = ways.map(w => [new Uint8Array(w.pts.length), new Uint8Array(w.pts.length)]); // where a ramp leaves, the highway has no wall: [left, right]
  for (const r of ramps) for (const p of r.pts) if (p.off < OPEN) { const w = ways[r.way], n = w.pts.length - 1, i = Math.round(p.s / w.step) % n; gone[r.way][r.side > 0 ? 0 : 1][i] = 1; }
  const ahead = (j: Plan['joints'][number], i: number) => { const e = i < j.pts.length / 2 ? j.from : j.to; return !ways[e.way].closed && (e.i < 4 || e.i > ways[e.way].pts.length - 5) ? undefined : j.pts[i].by; }; // where the expressway ends its lanes just go on
  for (const j of joints) j.pts.forEach((_, i) => { const by = ahead(j, i); if (by && Math.abs(by.off) < OPEN) gone[by.way][by.off > 0 ? 0 : 1][by.i] = 1; });
  const every = (list: Rung[], want: (a: Rung, b: Rung) => number) => { const out = [list[0]]; let last = 0; for (let i = 1; i < list.length; i++) { const a = list[last], next = list[i + 1]; if (i === list.length - 1 || !next || next.along - a.along > want(a, next) || next.right !== list[i].right || next.left !== list[i].left || list[i].right !== a.right || list[i].left !== a.left) { out.push(list[i]); last = i; } } return out; };
  const tight = (a: Rung, b: Rung, half: number) => { const turn = Math.abs(a.nx * b.ny - a.ny * b.nx); return turn > 0.004 && turn * half > 0.33 ? 0 : 99; }; // on the outer side of a bend no gap may open between two pieces
  const bent = (a: Rung, b: Rung) => Math.min(tight(a, b, RING_HALF), Math.abs(a.nx * b.ny - a.ny * b.nx) > 0.004 ? 8.1 : Math.abs(a.z - b.z) > 0.02 * (b.along - a.along) ? 8.1 : 14.1);
  ways.forEach((w, m) => {
    const n = w.pts.length - 1, rungs: Rung[] = []; for (let i = 0; i <= n; i++) { const k = w.closed ? i % n : i, [x, y, z] = w.pts[k], [nx, ny] = w.left[k]; rungs.push({ x, y, z, nx, ny, lo: -RING_HALF, hi: RING_HALF, right: !gone[m][1][k], left: !gone[m][0][k], along: i * w.step, elev: w.elev[k] }); }
    strips.push({ rungs: every(rungs, bent), ring: true, closed: w.closed });
  });
  const narrow = (a: Rung, b: Rung) => Math.min(tight(a, b, RAMP_HALF), Math.abs(a.lo - b.lo) + Math.abs(a.hi - b.hi) > 0.02 ? 4.1 : Math.abs(a.nx * b.ny - a.ny * b.nx) > 0.004 ? 6.1 : 8.1);
  for (const r of ramps) {
    const ring = ways[r.way], n = ring.pts.length - 1, parts: Rung[][] = [[], []];
    for (const p of r.pts) { if (Math.abs(p.v) < FOOT) continue; const k = Math.floor(p.s / ring.step) % n, [nx, ny] = ring.left[k], far = Math.max(-RAMP_HALF, RING_HALF - p.off); if (far > RAMP_HALF - 0.05) continue; const outside = p.off + RAMP_HALF > RING_HALF + 0.4, inside = p.off >= OPEN; // the far side is away from the ring
      parts[+(p.v > 0)].push({ x: p.x, y: p.y, z: p.z, nx, ny, lo: r.side > 0 ? far : -RAMP_HALF, hi: r.side > 0 ? RAMP_HALF : -far, right: r.side > 0 ? inside : outside, left: r.side > 0 ? outside : inside, along: -r.side * p.v, elev: p.elev }); }
    if (r.side > 0) for (const p of parts) p.reverse(); // all in the direction of the ring
    for (const p of parts) strips.push({ rungs: every(p, narrow), ring: false, closed: false });
  }
  for (const j of joints) {
    const list: Rung[] = []; j.pts.forEach((p, i) => {
      const by = ahead(j, i), q: Rung = { x: p.x, y: p.y, z: p.z, nx: p.nx, ny: p.ny, lo: -RAMP_HALF, hi: RAMP_HALF, right: true, left: true, along: i * 2, elev: p.elev }; if (by) {
        const [lx, ly] = ways[by.way].left[by.i], off = Math.abs(by.off), left = (p.nx * lx + p.ny * ly) * by.off < 0, d = off - RING_HALF, inside = off >= OPEN, outside = off + RAMP_HALF > RING_HALF + 0.4; // left: the highway lies to the left of this lane
        if (left) q.hi = Math.min(RAMP_HALF, d); else q.lo = Math.max(-RAMP_HALF, -d); q.left = left ? inside : outside; q.right = left ? outside : inside; }
      if (q.hi - q.lo > 0.05) list.push(q);
    }); strips.push({ rungs: every(list, narrow), ring: false, closed: false });
  }
  for (const s of strips) for (let i = 0; i + 1 < s.rungs.length; i++) {
    const a = s.rungs[i], b = s.rungs[i + 1]; elev.push((a.elev + b.elev) / 2); list.push(a.x, a.y, a.z, b.x, b.y, b.z, s.ring ? -RING_HALF : -RAMP_HALF, s.ring ? RING_HALF : RAMP_HALF, 1.2);
    const wall = (o: number, p: number, thick: number, up: number, down: number) => { const ax = a.x + a.nx * o, ay = a.y + a.ny * o, bx = b.x + b.nx * p, by = b.y + b.ny * p, l = Math.hypot(bx - ax, by - ay); if (l < 0.3) return; const steep = Math.abs(a.z - b.z) / 2; walls.push({ x: (ax + bx) / 2, y: (ay + by) / 2, hx: l / 2 + 0.04, hy: thick, yaw: Math.atan2(by - ay, bx - ax), top: (a.z + b.z) / 2 + up, bottom: (a.z + b.z) / 2 - steep - down }); };
    const low = Math.min(a.elev, b.elev), down = low < 3.5 ? low + 1.5 : 1.1;
    if (a.right && b.right) wall(a.lo + 0.16, b.lo + 0.16, 0.16, WALL, down); if (a.left && b.left) wall(a.hi - 0.16, b.hi - 0.16, 0.16, WALL, down);
    if (s.ring) wall(0, 0, 0.24, WALL, 0.4);
  }
  // Walls where the expressway ends, except for the two lanes that go on; and the towers of its bridge.
  for (const w of ways) if (!w.closed) for (const k of [0, w.pts.length - 1]) { const [x, y, z] = w.pts[k], [nx, ny] = w.left[k]; for (const [o, p] of [[-RING_HALF, -10.4], [-3.4, 3.4], [10.4, RING_HALF]]) walls.push({ x: x + nx * (o + p) / 2, y: y + ny * (o + p) / 2, hx: (p - o) / 2, hy: 0.16, yaw: Math.atan2(ny, nx), top: z + WALL, bottom: z - 1.1 }); }
  for (const t of BRIDGE.towers) { const w = ways[1], k = w.pts.reduce((b, p, i) => (Math.abs(p[1] + 720) < 9 && Math.abs(p[0] - t) < Math.abs(w.pts[b][0] - t) ? i : b), 0), [x, y, z] = w.pts[k]; for (const o of [-BRIDGE.out, BRIDGE.out]) walls.push({ x, y: y + o, hx: 1.7, hy: 1.3, yaw: 0, top: z + BRIDGE.high, bottom: 20 }); }
  return { strips, elev, list: Float32Array.from(list), walls };
}
