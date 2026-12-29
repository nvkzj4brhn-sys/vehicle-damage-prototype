// Places to go to outside the city: gas stations, a farm, a sawmill, a quarry, motels and so on. Each stands on a level yard beside a road.
// Worked out here for the ground, the physics, the maps and the picture alike; what it looks like is in venueview.ts.
import { propOf, type Prop } from './cityprops.ts';
import { ASPHALT, CELL, clamp, ease, FAR, FIRM, GRASS, HALF, SIDE, TILE, TILES, type Bed, type Building, type Land } from './land.ts';
import { DIRT, HALF_WIDTH } from './roads.ts';

export type Sort = 'gas' | 'food' | 'stay' | 'work' | 'see';
/** Something solid: its middle, seen from the edge of the road with the road along x and the yard along y; half its size, and how high it is. `turn`: rad. `low`: it hangs above the ground, m. */
export interface Solid { look: string; x: number; y: number; hx: number; hy: number; h: number; turn?: number; low?: number; coat?: string }
interface Loose { kind: string; x: number; y: number; turn?: number }
/** `paved`, `gravel`: x from, to, y from, to. `heaps`: x, y, radius, height of piles of rubble one can drive up. */
interface Lot { sort: Sort; paved?: number[][]; gravel?: number[][]; solids: Solid[]; loose?: Loose[]; heaps?: number[][] }
/** `i`: the point of the road it lies at, on its left (1) or right (-1) side. */
interface Plan { name: string; lot: keyof typeof LOTS; road: string; i: number; side: number }
export interface Venue { name: string; sort: Sort; lot: string; x: number; y: number; z: number; yaw: number; slope: number; solids: Solid[]; loose: Loose[]; half: number; deep: number }

const lamps = (...at: number[][]): Loose[] => at.map(([x, y]) => ({ kind: 'lotlamp', x, y })), IN = [[-17.5, -9, -1.5, 6], [9, 17.5, -1.5, 6]], box = (x: number, y: number, turn = 0, coat = '#9a4a2e'): Solid => ({ look: 'container', x, y, hx: 3.05, hy: 1.22, h: 2.6, turn, coat });
const LOTS = {
  gas: { sort: 'gas', paved: [[-21, 21, 5, 35], ...IN], solids: [{ look: 'shop', x: -3, y: 29.5, hx: 8, hy: 4, h: 3.9 }, { look: 'canopy', x: -4, y: 14, hx: 9.6, hy: 5.2, h: 5.7, low: 4.8 }, { look: 'pillar', x: -8.5, y: 14, hx: 0.17, hy: 0.17, h: 4.85 }, { look: 'pillar', x: 0.5, y: 14, hx: 0.17, hy: 0.17, h: 4.85 }, { look: 'propane', x: 15, y: 31.5, hx: 2.6, hy: 0.75, h: 1.9 }],
    loose: [...[-8.5, 0.5].flatMap(x => [12, 16].map(y => ({ kind: 'pump', x, y }))), { kind: 'pricesign', x: 0, y: 3.2 }, ...lamps([-19.8, 7], [19.8, 7], [19.8, 26]), { kind: 'bin', x: 6.2, y: 25.2 }, { kind: 'bench', x: 8.5, y: 25.6, turn: -Math.PI / 2 }] },
  diner: { sort: 'food', paved: [[-22, 22, 5, 27], ...IN], solids: [{ look: 'diner', x: 0, y: 31.5, hx: 10, hy: 4.5, h: 4.2 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.7, h: 5.4 }], loose: [...lamps([-20.6, 7], [20.6, 7]), { kind: 'dumpster', x: -13.5, y: 31 }, ...[-6, 6].map(x => ({ kind: 'bench', x, y: 26, turn: -Math.PI / 2 })), { kind: 'bin', x: 1.9, y: 26.2 }] },
  motel: { sort: 'stay', paved: [[-24, 24, 5, 26], ...IN], solids: [{ look: 'motel', x: 3, y: 30.5, hx: 19, hy: 4, h: 3.3 }, { look: 'shop', x: -21, y: 34, hx: 3.4, hy: 3.4, h: 3.6 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.7, h: 6 }], loose: [...lamps([-22.6, 7], [22.6, 7]), { kind: 'bin', x: 23, y: 27.4 }] },
  inn: { sort: 'stay', paved: [[-20, 20, 5, 24], ...IN], solids: [{ look: 'cabin', x: 0, y: 31, hx: 11, hy: 5, h: 5.6 }, { look: 'cabin', x: -18.5, y: 32, hx: 4, hy: 3.4, h: 4.1 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.5, h: 4.2 }], loose: [...lamps([-18.6, 7], [18.6, 7]), ...[-7, 7].map(x => ({ kind: 'bench', x, y: 25, turn: -Math.PI / 2 }))] },
  depot: { sort: 'work', paved: [[-28, 28, 5, 42], ...IN], solids: [{ look: 'warehouse', x: -9, y: 33, hx: 17, hy: 8, h: 8.4 }, box(20, 38.5), box(20, 35.6, 0, '#2f5d7c'), box(20, 32.7, 0, '#5b6b3a'), box(25, 24, Math.PI / 2, '#b58a2c'), box(22, 24, Math.PI / 2, '#7a7f82'), { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.7, h: 4.6 }], loose: lamps([-26.6, 7], [26.6, 7], [26.6, 30]) },
  sawmill: { sort: 'work', gravel: [[-27, 27, 5, 43], ...IN], solids: [{ look: 'hall', x: -11, y: 34.5, hx: 13, hy: 7, h: 6.4 }, { look: 'logs', x: 13, y: 38, hx: 6, hy: 2.1, h: 2.9 }, { look: 'logs', x: 13, y: 31.5, hx: 6, hy: 2.1, h: 2.9 }, { look: 'logs', x: 13, y: 25, hx: 6, hy: 1.7, h: 2.1 }, ...[-22, -17.4, -12.8].map((x): Solid => ({ look: 'lumber', x, y: 21, hx: 1.9, hy: 1.1, h: 1.9 })), box(23.6, 14, Math.PI / 2, '#4d6b52'), { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.5, h: 3.6 }], loose: [] },
  farm: { sort: 'work', gravel: [[-26, 26, 5, 42], ...IN], solids: [{ look: 'barn', x: -14, y: 31, hx: 7, hy: 10, h: 5.2 }, { look: 'silo', x: -2.6, y: 37.5, hx: 2.5, hy: 2.5, h: 13 }, { look: 'silo', x: 3.4, y: 38.5, hx: 2, hy: 2, h: 10.5 }, { look: 'house', x: 17, y: 32, hx: 6, hy: 4.6, h: 5.4, coat: '#e6e0d0' }, ...[[-22, 13], [-20.3, 13], [-18.6, 13], [-22, 15], [-20.3, 15]].map(([x, y]): Solid => ({ look: 'bale', x, y, hx: 0.75, hy: 0.62, h: 1.5 })), { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.3, h: 3 }], loose: [-7, 7].flatMap(k => [0, 1, 2].map(n => ({ kind: 'fence', x: k + (n - 1) * 0 + Math.sign(k) * (13.2 + n * 2.5), y: 3.6 }))) },
  quarry: { sort: 'work', gravel: [[-28, 28, 5, 44], ...IN], solids: [{ look: 'hopper', x: -4, y: 34, hx: 3, hy: 3, h: 11.5 }, { look: 'belt', x: 6.6, y: 34, hx: 7.6, hy: 0.7, h: 1.2 }, box(-23, 12, Math.PI / 2, '#c0892b'), box(-23, 19.5, Math.PI / 2, '#8b8f91'), { look: 'garage', x: -19, y: 36, hx: 6, hy: 5, h: 5 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.5, h: 3.6 }], heaps: [[20, 35, 9, 5.2], [21, 19, 6.5, 3.4]], loose: [] },
  garage: { sort: 'work', paved: [[-21, 21, 5, 27], ...IN], solids: [{ look: 'garage', x: -2, y: 32.5, hx: 11, hy: 5.5, h: 5.2 }, { look: 'tires', x: 13, y: 30, hx: 1.6, hy: 0.9, h: 1.5 }, box(17.5, 33, Math.PI / 2, '#7c3d2a'), { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.7, h: 5 }], loose: [...lamps([-19.6, 7], [19.6, 7]), { kind: 'dumpster', x: -17, y: 30 }] },
  mine: { sort: 'see', gravel: [[-26, 26, 5, 42], ...IN], solids: [{ look: 'headframe', x: 2, y: 34, hx: 2.6, hy: 2.6, h: 17 }, { look: 'ruin', x: -13, y: 33, hx: 7, hy: 5, h: 5 }, { look: 'ruin', x: 17, y: 26, hx: 4, hy: 3.4, h: 3.6 }, { look: 'cart', x: 4, y: 24, hx: 0.9, hy: 0.6, h: 1.2 }, { look: 'cart', x: 6.6, y: 24, hx: 0.9, hy: 0.6, h: 1.2 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.3, h: 3 }], heaps: [[-22, 18, 6, 3]], loose: [] },
  ghost: { sort: 'see', gravel: [[-27, 27, 5, 40], ...IN], solids: [...[[-22, 4, 4.6], [-12.6, 4.6, 6], [-2.4, 4, 5], [7.6, 5, 5.6], [18.6, 4.4, 4.8]].map(([x, hx, h]): Solid => ({ look: 'ruin', x, y: 32, hx, hy: 5, h })), { look: 'watertower', x: 23.5, y: 14, hx: 1.9, hy: 1.9, h: 9.5 }, { look: 'cart', x: -20, y: 13, hx: 1.5, hy: 0.8, h: 1.3, turn: 0.4 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.3, h: 3 }], loose: [] },
  ranger: { sort: 'see', gravel: [[-18, 18, 5, 24], ...IN], solids: [{ look: 'cabin', x: -4, y: 30.5, hx: 8, hy: 4.4, h: 4.3 }, { look: 'mast', x: 11, y: 30, hx: 0.45, hy: 0.45, h: 26 }, { look: 'board', x: 0, y: 3, hx: 0.12, hy: 1.3, h: 3 }], loose: [-10, 3].map(x => ({ kind: 'bench', x, y: 25, turn: -Math.PI / 2 })) },
} satisfies Record<string, Lot>;

/** Where they are. The numbers of the points were looked for: straight and level there, and nothing in the way. */
const PLANS: Record<number, Plan[]> = {
  0: [
    { name: 'West Gate Fuel', lot: 'gas', road: 'Highway', i: 2440, side: 1 }, { name: 'East Gate Fuel', lot: 'gas', road: 'Highway', i: 4780, side: -1 }, { name: 'Lake Road Fuel', lot: 'gas', road: 'Lake road', i: 620, side: 1 },
    { name: 'Lakeview Diner', lot: 'diner', road: 'Lake road', i: 460, side: -1 }, { name: 'Pine Motel', lot: 'motel', road: 'Lakeside drive', i: 1800, side: -1 }, { name: 'Park Freight Depot', lot: 'depot', road: 'Highway', i: 4212, side: 1 },
    { name: 'South Ridge Sawmill', lot: 'sawmill', road: 'South ridge road', i: 72, side: 1 }, { name: 'Hill Farm', lot: 'farm', road: 'Lakeside drive', i: 512, side: -1 }, { name: 'Ranger Station', lot: 'ranger', road: 'Summit road', i: 1844, side: 1 },
  ],
  3: [
    { name: 'Base Camp Fuel', lot: 'gas', road: 'Canyon Loop', i: 180, side: -1 }, { name: 'Red Rock Garage', lot: 'garage', road: 'East Road', i: 164, side: 1 }, { name: 'Long Haul Quarry', lot: 'quarry', road: 'The Long Haul', i: 580, side: -1 },
    { name: 'Long Haul Fuel', lot: 'gas', road: 'The Long Haul', i: 817, side: 1 }, { name: 'Dry Creek Ghost Town', lot: 'ghost', road: 'The Long Haul', i: 91, side: 1 }, { name: 'Old Silver Mine', lot: 'mine', road: 'The Long Haul', i: 1792, side: 1 },
  ],
};
/** And those beside the two passes, which are there in the region only. */
const PASSING: Record<number, Plan[]> = {
  1: [{ name: 'Raceway Fuel', lot: 'gas', road: 'Raceway Road', i: 985, side: 1 }, { name: 'Quarter Mile Drag Strip', lot: 'garage', road: 'Raceway Road', i: 1080, side: -1 }, { name: 'Canyon Raceway', lot: 'depot', road: 'Raceway Road', i: 1210, side: -1 }],
  0: [{ name: 'Pass Inn', lot: 'inn', road: 'East Pass Road', i: 728, side: 1 }],
  3: [{ name: 'Canyon Pass Fuel', lot: 'gas', road: 'Canyon Pass Road', i: 1292, side: 1 }, { name: 'Desert Motel', lot: 'motel', road: 'Canyon Pass Road', i: 1644, side: 1 }],
};
export interface Pass { name: string; points: ArrayLike<number> }

const world = (v: Venue, x: number, y: number): [number, number] => { const c = Math.cos(v.yaw), s = Math.sin(v.yaw); return [v.x + c * x - s * y, v.y + s * x + c * y]; };
export const levelOf = (v: Venue, x: number) => v.z + v.slope * x;

/** What a car can touch of a solid thing: x, y, half sizes, how high, and from which height on. Where one can see through between posts, only the posts count. */
function touch({ look, hx, hy, h, low = 0 }: Solid): number[][] {
  const legs = (a: number, b: number, r: number, high: number) => [[a, b], [-a, b], [a, -b], [-a, -b]].map(([x, y]) => [x, y, r, r, high]);
  switch (look) {
    case 'board': return [1, -1].map(k => [0, k * (hy - 0.25), 0.1, 0.1, h]);
    case 'motel': return [[0, 0.7, hx, hy - 0.7, h], ...Array.from({ length: 10 }, (_, k) => [-hx + 0.1 + k * (2 * hx - 0.2) / 9, -hy + 0.12, 0.1, 0.1, h])];
    case 'house': return [[0, 0, hx, hy, h], ...[2.4, -2.4].map(x => [x, -hy - 1.7, 0.1, 0.1, 2.6])];
    case 'ruin': return [[0, 0, hx, hy, h], ...[1, -1].map(k => [k * (hx - 0.15), -hy - 1.7, 0.1, 0.1, 2.6])];
    case 'hopper': return [...legs(hx - 0.25, hy - 0.25, 0.2, h * 0.42), [0, 0, hx, hy, h, h * 0.41]];
    case 'belt': return [[hx - 0.3, 0, 0.85, 0.7, 1.5], [0.94, 0, 0.1, 0.6, 4], [-4.84, 0, 0.1, 0.6, 7]];
    case 'watertower': return [...legs(hx - 0.3, hy - 0.3, 0.15, h * 0.6), [0, 0, hx, hy, h, h * 0.59]];
    case 'headframe': return [[0, 0, 2.05, 2.05, h], ...[1, -1].map(k => [k * 1.2, 8, 0.2, 0.7, 2.2])];
    default: return [[0, 0, hx, hy, h, low]];
  }
}
/** The same for a whole place, where it stands. */
const bodiesOf = (v: Venue) => v.solids.flatMap(o => touch(o).map(([a, b, hx, hy, h, low = 0]) => { const c = Math.cos(o.turn ?? 0), s = Math.sin(o.turn ?? 0), [x, y] = world(v, o.x + c * a - s * b, o.y + s * a + c * b); return { x, y, z: levelOf(v, o.x), hx, hy, h, low, yaw: v.yaw + (o.turn ?? 0) }; }));

/** Levels the ground for all of them and paves it. `pass`: the road over the mountains, if there is one. */
export function layVenues(map: number, bed: Bed, pass?: Pass): { venues: Venue[]; buildings: Building[] } {
  const venues: Venue[] = [], buildings: Building[] = []; for (const p of [...(PLANS[map] ?? []), ...(pass ? PASSING[map] ?? [] : [])]) {
    const road = bed.roads.find(r => r.name === p.road), pts = road?.points ?? (pass?.name === p.road ? pass.points : undefined); if (!pts) throw new Error(`No ${p.road} for ${p.name}.`); const kind = road?.kind ?? ASPHALT, lot: Lot = LOTS[p.lot], at = (k: number) => [pts[(p.i + k) * 3], pts[(p.i + k) * 3 + 1], pts[(p.i + k) * 3 + 2]], a = at(-6), b = at(6), m = at(0), h = Math.atan2(b[1] - a[1], b[0] - a[0]), edge = HALF_WIDTH[kind], far = 11, q = at(far), r = at(-far);
    const half = Math.max(...[...(lot.paved ?? []), ...(lot.gravel ?? [])].map(o => o[1])), deep = Math.max(...[...(lot.paved ?? []), ...(lot.gravel ?? [])].map(o => o[3]), ...lot.solids.map(o => o.y + (o.turn ? Math.max(o.hx, o.hy) : o.hy) + 1.5)), v: Venue = { name: p.name, sort: lot.sort, lot: p.lot, x: m[0] - Math.sin(h) * p.side * edge, y: m[1] + Math.cos(h) * p.side * edge, z: (q[2] + r[2] + m[2]) / 3, yaw: h + (p.side < 0 ? Math.PI : 0), slope: p.side * (q[2] - r[2]) / Math.hypot(q[0] - r[0], q[1] - r[1]), solids: lot.solids, loose: lot.loose ?? [], half, deep };
    lay(bed, v, lot, p.side); venues.push(v); for (const b of bodiesOf(v)) if (!b.low) buildings.push({ x: b.x, y: b.y, halfX: b.hx, halfY: b.hy, yaw: b.yaw, base: b.z, height: b.h, venue: true });
  }
  return { venues, buildings };
}
function lay({ height, firm, hard, clear, tiles }: Bed, v: Venue, lot: Lot, side: number) {
  const wide = v.half + 5, back = v.deep + 5, R = Math.hypot(wide + 24, back + 24), c = Math.cos(v.yaw), s = Math.sin(v.yaw), within = (o: number[], x: number, y: number) => { const dx = Math.max(o[0] - x, x - o[1]), dy = Math.max(o[2] - y, y - o[3]); return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); }; // below 0: inside, how deep
  for (let j = Math.max(0, Math.floor((v.y - R + HALF) / CELL)); j <= Math.min(SIDE - 1, (v.y + R + HALF) / CELL); j++) for (let i = Math.max(0, Math.floor((v.x - R + HALF) / CELL)); i <= Math.min(SIDE - 1, (v.x + R + HALF) / CELL); i++) {
    const X = i * CELL - HALF - v.x, Y = j * CELL - HALF - v.y, x = c * X + s * Y, y = c * Y - s * X, o = j * SIDE + i, d = within([-wide, wide, 0, back], x, y); if (d > 26) continue;
    let z = levelOf(v, x); for (const [hx, hy, r, up] of lot.heaps ?? []) { const t = Math.hypot(x - hx, y - hy) / r; if (t < 1) z += up * (1 - t) * (1 - 0.35 * ease(1 - 2.500 * t)); } const share = 1 - ease(d / clamp(2.2 * Math.abs(z - height[o]), 7, 24)), free = 1 - hard[o]; height[o] += (z - height[o]) * share * free; hard[o] = Math.max(hard[o], 1 - ease(d / 4)); clear[o] = Math.min(clear[o], d);
    for (const [rects, kind, inner] of [[lot.paved, ASPHALT, 1.2], [lot.gravel, DIRT, 0.35]] as const) if (rects) {
      const t = Math.min(...rects.map(q => within(q, x, y))), half = HALF_WIDTH[kind]; if (t > 5) continue; const g = half + Math.max(inner - half, t); firm[o] = Math.max(firm[o], GRASS + (FIRM[kind] - GRASS) * clamp((1 - t) / 2));
      const ti = Math.min(TILES - 1, Math.floor(i / TILE)), tj = Math.min(TILES - 1, Math.floor(j / TILE)); for (const a of i % TILE || !i || i === SIDE - 1 ? [ti] : [ti, ti - 1]) for (const b of j % TILE || !j || j === SIDE - 1 ? [tj] : [tj, tj - 1]) {
        const key = (b * TILES + a) * 4 + kind, e = (j - b * TILE) * (TILE + 1) + i - a * TILE; let l = tiles.get(key); if (!l) tiles.set(key, l = { side: new Float32Array((TILE + 1) ** 2).fill(FAR), along: new Float32Array((TILE + 1) ** 2) }); if (g < Math.abs(l.side[e])) { l.side[e] = side * g; l.along[e] = 0; } }
    }
  }
}

/** All of a map, in the region those of its three parts, with where they lie in the world. */
export function venuesOf(land: Land): Venue[] { return [...(land.venues ?? []), ...(land.areas ?? []).flatMap(a => (a.land.venues ?? []).map(v => ({ ...v, x: v.x + a.dx, y: v.y + a.dy })))]; }
/** What stands loose in them, for one map: pumps, lamps, benches. `height`: of the ground. */
export const looseOf = (land: Land, height: (x: number, y: number) => number): Prop[] => (land.venues ?? []).flatMap(v => v.loose.flatMap(o => { const [x, y] = world(v, o.x, o.y); return propOf({ kind: o.kind, x, y, yaw: v.yaw + (o.turn ?? 0), up: 0, a: 0, b: 0 }, height(x, y)) ?? []; }));
/** What hangs above the ground: a roof over pumps. Half its size, and from where to where it reaches. */
export const hangingOf = (land: Land) => venuesOf(land).flatMap(v => bodiesOf(v).flatMap(b => (b.low ? [{ x: b.x, y: b.y, halfX: b.hx, halfY: b.hy, yaw: b.yaw, bottom: b.z + b.low, top: b.z + b.h }] : [])));
/** Where one gets to when going there: in front of it. */
export const doorOf = (v: Venue): [number, number] => world(v, 0, 9);
/** Its name on the map, and its color there. */
export const TINT: Record<Sort, string> = { gas: '#1f7a3a', food: '#b3532f', stay: '#1f4f8a', work: '#5b5f63', see: '#7a4a86' };
