// Parking garages that can be driven through: where floors, ramps, walls, columns and parking spaces are. How they look is in carparkview.ts.
// One way round, as in real ones. In at the gate and through the lane in the middle to the back, there up the ramp along one outer wall, at the top round into the lane again, and so on. The ramp along the other
// outer wall leads down from the back to the front, on the ground floor straight on to the way out. All of them stand square to the map. `v` counts from the front wall inwards, `u` from the middle to the side of the way up.
import type { Solid } from './city.ts';

/** m from floor to floor, free height at the gates, how thick a floor is with its beams, and how far below a floor something still counts as on it. */
export const STOREY = 2.8, CLEAR = 2.3, SLAB = 0.34, UNDER = 0.3, RAIL = 1.05; // RAIL: how high the walls at the edges are
export const WALL = 0.3, SPOT = 2.6, TURN = 6.7; const EASE = 3; // TURN: depth of the free strips at both ends of the ramps
export interface Space { x: number; y: number; yaw: number }
export interface Gate { x: number; half: number; out: boolean }
export interface Area { x0: number; y0: number; x1: number; y1: number }
/** A row of parking spaces. `face`: which way the lane lies, along x or y. */
export interface Bay extends Area { n: number; face: [number, number] }
/** `side`: 1 if the gates are in the north wall, -1 in the south. `up`: 1 if the way up is in the east. `z`: the ground floor. `foot`: how high the ground is at the lower ends of the first ramps, up and down.
 * `levels`: how many floors there are above the ground floor, the last one is the roof. `strip`: how wide the ramps are, with their walls. `ramp`: from where to where they reach, as `v`. */
export interface CarPark extends Area { name: string; side: number; up: number; z: number; foot: [number, number]; levels: number; mid: number; strip: number; ramp: [number, number]; lanes: number[]; bays: Bay[]; spaces: Space[]; columns: [number, number][]; tower: Area; gates: Gate[] }

/** From a place counted from the front wall to one on the map, and an area. */
export const spot = (p: Pick<CarPark, 'mid' | 'up' | 'side' | 'y0' | 'y1'>, u: number, v: number): [number, number] => [p.mid + u * p.up, p.side > 0 ? p.y1 - v : p.y0 + v];
const area = (p: Parameters<typeof spot>[0], u0: number, u1: number, v0: number, v1: number): Area => { const [a, b] = spot(p, u0, v0), [c, d] = spot(p, u1, v1); return { x0: Math.min(a, c), x1: Math.max(a, c), y0: Math.min(b, d), y1: Math.max(b, d) }; };

/** Plans one on this piece of ground. The gates are where the lane and the way down meet the front wall. */
export function layOut(name: string, r: Area, z: number, levels: number, side: number, up: number): CarPark {
  const mid = (r.x0 + r.x1) / 2, half = (r.x1 - r.x0) / 2 - WALL, deep = r.y1 - r.y0 - 2 * WALL, isle = half > 17.4, strip = isle ? 4.4 : Math.min(5.4, half * 0.17 + 2.3), row = isle ? 5 : 5.2, inner = half - strip, edge = inner - row; // edge: of the lane
  const many = half > 25 ? Math.round((half - strip) * 2 / 16.8) : 0, lane = many && (half - strip) * 2 / many; // a very large one: `many` lanes, with two rows between each two
  const front = WALL + TURN, back = Math.min(front + 30, WALL + deep - TURN), end = WALL + deep - back > TURN + 5 ? 5 : 0, base = { ...r, mid, side, up };
  const bays: Bay[] = [], columns: [number, number][] = [], lanes = many ? Array.from({ length: many }, (_, k) => mid + up * (inner - (k + 0.5) * lane)) : isle ? [mid + up * (edge + 2.5) / 2, mid - up * (edge + 2.5) / 2] : [mid], tower = area(base, edge + 0.2, inner, front, front + 5);
  const bay = (u0: number, u1: number, v0: number, v1: number, face: [number, number]) => { const long = face[0] ? v1 - v0 : u1 - u0, n = Math.floor(long / SPOT), gap = (long - n * SPOT) / 2; if (n > 0) bays.push({ ...(face[0] ? area(base, u0, u1, v0 + gap, v1 - gap) : area(base, u0 + gap, u1 - gap, v0, v1)), n, face: [face[0] * up, -face[1] * side] }); };
  bay(edge, inner, front + 5.2, back, [-1, 0]); bay(-inner, -edge, front, back, [1, 0]); if (many) for (let k = 1; k < many; k++) { bay(inner - k * lane, inner - k * lane + 5, front, back, [1, 0]); bay(inner - k * lane - 5, inner - k * lane, front, back, [-1, 0]); } else if (isle) bay(-2.5, 2.5, front, back - 0.5, [1, 0]); if (end) bay(-inner, inner, WALL + deep - 5, WALL + deep, [0, -1]);
  for (const b of bays.slice(0, 2)) for (let k = 0; k <= b.n; k += k + 2 > b.n && k < b.n ? 1 : 2) columns.push([b.face[0] > 0 ? b.x1 - 0.3 : b.x0 + 0.3, b.y0 + k * SPOT]); // on the lines between the spaces, every two
  if (many) for (let k = 1; k < many; k++) for (let v = front; v < back + 0.1; v += (back - front) / 4) columns.push(spot(base, inner - k * lane, v)); else if (isle) for (const v of [front - 0.5, back - 0.1]) columns.push(spot(base, 0, v));
  const spaces = bays.flatMap(b => Array.from({ length: b.n }, (_, k) => { const t = (k + 0.5) / b.n; return b.face[0] ? { x: (b.x0 + b.x1) / 2 - b.face[0] * 0.1, y: b.y0 + (b.y1 - b.y0) * t, yaw: b.face[0] > 0 ? 0 : Math.PI } : { x: b.x0 + (b.x1 - b.x0) * t, y: (b.y0 + b.y1) / 2, yaw: b.face[1] > 0 ? Math.PI / 2 : -Math.PI / 2 }; })).filter(s => !columns.some(([x, y]) => Math.abs(y - s.y) < 1.1 && Math.abs(x - s.x) < 2.35)); // nobody parks against a column
  return { ...base, name, z, foot: [z, z], levels, strip, ramp: [front, back], lanes, bays, spaces, columns, tower, gates: [{ x: lanes[0], half: 2.75, out: false }, { x: mid - up * (half - strip / 2 + 0.05), half: Math.min(2.1, strip / 2 - 0.2), out: true }] };
}
export const heightOf = (p: CarPark, level: number) => p.z + level * STOREY;
/** How high the ramp from this level to the next is, `d` metres from its foot: gently rounded at both ends. `way`: 0 the one up, 1 the one down. */
export function rampAt(p: CarPark, way: number, level: number, d: number): number {
  const long = p.ramp[1] - p.ramp[0], from = level ? heightOf(p, level) : p.foot[way], rise = heightOf(p, level + 1) - from, steep = rise / (long - EASE); d = Math.max(0, Math.min(long, d));
  return from + (d < EASE ? steep * d * d / (2 * EASE) : d > long - EASE ? rise - steep * (long - d) ** 2 / (2 * EASE) : steep * (d - EASE / 2));
}
/** In which straight pieces the ramps are built, metres from the foot. */
export function rampSteps(p: CarPark): number[] { const long = p.ramp[1] - p.ramp[0], out = [0, 1, 2, 3], n = Math.ceil((long - 6) / 4); for (let k = 1; k < n; k++) out.push(3 + (long - 6) * k / n); return [...out, long - 3, long - 2, long - 1, long]; }
/** The two ramps: from where to where they reach sideways, and where `d` metres from the foot is. The way up starts at the back, the way down ends at the front. */
export const ramps = (p: CarPark) => [1, -1].map((s, way) => { const o = p.x1 - p.mid - WALL + 0.1, a = s * o, b = s * (o - p.strip - 0.1); return { way, u0: Math.min(a, b), u1: Math.max(a, b), at: (d: number) => (way ? p.ramp[0] + d : p.ramp[1] - d) }; });
/** The floors in rectangles, as `u` and `v`. The ramps' places are left out. */
export function slabs(p: CarPark): number[][] { const o = p.x1 - p.mid - 0.1, i = o + 0.1 - WALL - p.strip, d = p.y1 - p.y0; return [[-i, i, 0.1, d - 0.1], ...[1, -1].flatMap(s => [[0.1, p.ramp[0]], [p.ramp[1], d - 0.1]].map(([v0, v1]) => [Math.min(s * i, s * o), Math.max(s * i, s * o), v0, v1]))]; }

/** What can be driven on, in the way of the bridges in city.ts. */
export function decksOf(p: CarPark): number[] {
  const out: number[] = [], strip = (u0: number, u1: number, v0: number, z0: number, v1: number, z1: number) => { const [a, b] = spot(p, (u0 + u1) / 2, v0), [c, d] = spot(p, (u0 + u1) / 2, v1), w = (u1 - u0) / 2 + 0.01; out.push(a, b, z0, c, d, z1, -w, w, UNDER); };
  for (let k = 1; k <= p.levels; k++) for (const [u0, u1, v0, v1] of slabs(p)) strip(u0, u1, v0 + 0.24, heightOf(p, k), v1 - 0.24, heightOf(p, k)); // each reaches 25 cm further than it says
  const steps = rampSteps(p); for (const r of ramps(p)) for (let k = 0; k < p.levels; k++) for (let i = 0; i + 1 < steps.length; i++) strip(r.u0, r.u1, r.at(steps[i]), rampAt(p, r.way, k, steps[i]), r.at(steps[i + 1]), rampAt(p, r.way, k, steps[i + 1]));
  return out;
}
/** What cannot be driven through: outer walls with their gates, those of the ramps, columns, the stairs, and the floors from below. */
export function wallsOf(p: CarPark): Solid[] {
  const out: Solid[] = [], roof = heightOf(p, p.levels), top = roof + RAIL, low = p.z - 3, box = (a: Area, bottom: number, high: number) => { if (a.x1 - a.x0 > 0.05 && a.y1 - a.y0 > 0.05) out.push({ x: (a.x0 + a.x1) / 2, y: (a.y0 + a.y1) / 2, hx: (a.x1 - a.x0) / 2, hy: (a.y1 - a.y0) / 2, yaw: 0, bottom, top: high }); }, put = (u0: number, u1: number, v0: number, v1: number, bottom: number, high: number) => box(area(p, u0, u1, v0, v1), bottom, high);
  const { x0, x1, y0, y1 } = p, deep = y1 - y0, [front, back] = p.ramp;
  box({ x0, x1: x0 + WALL, y0, y1 }, low, top); box({ x0: x1 - WALL, x1, y0, y1 }, low, top); put(x0 - p.mid, x1 - p.mid, deep - WALL, deep, low, top);
  const [f0, f1] = p.side > 0 ? [y1 - WALL, y1] : [y0, y0 + WALL]; let x = x0 + WALL; for (const g of p.gates.slice().sort((a, b) => a.x - b.x)) { box({ x0: x, x1: g.x - g.half, y0: f0, y1: f1 }, low, top); box({ x0: g.x - g.half, x1: g.x + g.half, y0: f0, y1: f1 }, p.z + CLEAR, top); x = g.x + g.half; } box({ x0: x, x1: x1 - WALL, y0: f0, y1: f1 }, low, top);
  const long = back - front; for (const r of ramps(p)) {
    const s = r.way ? -1 : 1, i = s * (p.x1 - p.mid - WALL - p.strip), foot = r.way ? front : back, head = r.way ? back : front, h = r.way ? 1 : -1; put(Math.min(i, i + s * 0.24), Math.max(i, i + s * 0.24), front + 0.3, back - 0.3, low, top); // between the ramp and the parking spaces
    put(r.u0, r.u1, Math.min(head - h * 0.5, head - h * 0.3), Math.max(head - h * 0.5, head - h * 0.3), low, p.z + STOREY - SLAB - 0.05); // under the first one
    put(r.u0, r.u1, Math.min(foot - h * 0.2, foot), Math.max(foot - h * 0.2, foot), roof - SLAB, top);           // the edge of the roof above the last one
    for (let k = 1; k < p.levels; k++) for (const [d, e] of [[0, EASE], [EASE, long - EASE], [long - EASE, long - 0.6]]) { // from below
      const a = r.at(d), b = r.at(e), za = rampAt(p, r.way, k, d), zb = rampAt(p, r.way, k, e), z = (za + zb) / 2, before = out.length; put(r.u0, r.u1, Math.min(a, b), Math.max(a, b), z - SLAB, z - 0.12); if (out.length > before) out[before].steep = (zb - za) / (spot(p, 0, b)[1] - spot(p, 0, a)[1]);
    }
  }
  for (const [x, y] of p.columns) box({ x0: x - 0.2, x1: x + 0.2, y0: y - 0.2, y1: y + 0.2 }, low, roof - 0.12);
  box(p.tower, low, roof + 3.1);
  for (let k = 1; k <= p.levels; k++) for (const [u0, u1, v0, v1] of slabs(p)) put(u0, u1, v0 + 0.6 * +(v0 === back), v1 - 0.6 * +(v1 === front), heightOf(p, k) - SLAB, heightOf(p, k) - 0.12);
  return out;
}
/** The garage a place is in, and on which level: 0 is the ground floor. */
export function inside(parks: CarPark[], x: number, y: number, z: number): { park: CarPark; level: number } | undefined { for (const p of parks) if (x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1 && z < heightOf(p, p.levels) + 2.5) return { park: p, level: Math.max(0, Math.min(p.levels, Math.floor((z - p.z + 0.5) / STOREY))) }; return undefined; }
/** Whether a camera cannot be there: in or right beside a wall. */
export function walled(p: CarPark, x: number, y: number, z: number): boolean {
  const u = (x - p.mid) * p.up, v = p.side > 0 ? p.y1 - y : y - p.y0, deep = p.y1 - p.y0, half = p.x1 - p.mid, near = 0.35; if (Math.abs(u) > half + near || v < -near || v > deep + near || z > heightOf(p, p.levels) + RAIL + 0.1) return false;
  if (v < WALL + near) return !p.gates.some(g => Math.abs(x - g.x) < g.half - 0.25 && z < p.z + CLEAR - 0.15);
  if (Math.abs(u) > half - WALL - near || v > deep - WALL - near) return true;
  const i = half - WALL - p.strip, t = p.tower; if (Math.abs(Math.abs(u) - i - 0.12) < 0.12 + near && v > p.ramp[0] && v < p.ramp[1]) return true;
  return (x > t.x0 - near && x < t.x1 + near && y > t.y0 - near && y < t.y1 + near) || p.columns.some(c => Math.abs(c[0] - x) < 0.5 && Math.abs(c[1] - y) < 0.5);
}
/** How high the next floor or ramp above `z` is, or nothing under the open sky. */
export function above(p: CarPark, x: number, y: number, z: number): number {
  if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) return Infinity; const u = (x - p.mid) * p.up, v = p.side > 0 ? p.y1 - y : y - p.y0, on = Math.abs(u) > p.x1 - p.mid - WALL - p.strip && v > p.ramp[0] && v < p.ramp[1] ? (u > 0 ? 0 : 1) : -1; let best = Infinity;
  for (let k = 0; k <= p.levels; k++) { const h = on < 0 ? (k ? heightOf(p, k) : -Infinity) : k < p.levels ? rampAt(p, on, k, on ? v - p.ramp[0] : p.ramp[1] - v) : -Infinity; if (h > z && h < best) best = h; } return best;
}
/** The way through it for a driver, as corners: in, up to the roof, and down and out again. */
export function tour(p: CarPark): { up: number[][]; down: number[][] } {
  const half = p.x1 - p.mid - WALL, ru = half - p.strip / 2 + 0.06, a = (p.lanes[0] - p.mid) * p.up, b = (p.lanes[p.lanes.length - 1] - p.mid) * p.up, [front, back] = p.ramp, f = front - TURN * 0.46, r = back + TURN * 0.46, at = (u: number, v: number) => spot(p, u, v), up = [at(a, -11), at(a, 1)], down: number[][] = [];
  for (let k = 0; k < p.levels; k++) { if (k) up.push(at(a, f)); up.push(at(a, r), at(ru, r), at(ru, f)); } up.push(at(a, f), at(a, (front + back) / 2)); down.push(at(b, (front + back) / 2)); for (let k = p.levels; k > 0; k--) { if (k < p.levels) down.push(at(b, f)); down.push(at(b, r), at(-ru, r)); if (k > 1) down.push(at(-ru, f)); } down.push(at(-ru, 0), at(-ru, -9));
  return { up, down };
}
