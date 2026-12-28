// The rock park behind the lanes of the free drive: 130 by 110 m of boulders, crevasses and a mountain, with four trails through it.
// Only heights over a grid, like the rest of the yard: stones do not move, and nothing overhangs.
import { dice, noise } from './land.ts';

/** `way`: the line to drive, x and y in turn. `most`: how high the stones lying on it are at most, metres. */
export interface Trail { id: string; name: string; y: number; hue: string; most: number; way: number[][] }
export const TRAILS: Trail[] = [
  { id: 'creek', name: 'CREEK BED', y: -101, hue: '#2f7d4f', most: 0.15, way: [[6, -101], [22, -101], [36, -98.5], [52, -102.5], [68, -99], [84, -103], [100, -99.5], [116, -102.5], [132, -100], [156, -101]] },
  { id: 'garden', name: 'BOULDERS', y: -121, hue: '#1f63a8', most: 0.38, way: [[6, -121], [24, -121], [38, -118], [50, -122.5], [64, -118.5], [80, -121], [94, -117.5], [108, -122.5], [122, -119], [136, -121], [156, -121]] },
  { id: 'gaps', name: 'THE GAPS', y: -140, hue: '#b3261e', most: 0.12, way: [[6, -140], [156, -140]] },
  { id: 'mountain', name: 'MOUNTAIN', y: -166, hue: '#1b1c1e', most: 0.29, way: [[6, -166], [44, -166], [80, -166], [90, -171], [100, -173], [140, -173], [156, -173]] },
];
/** The other way up the mountain, over ledges. */
export const STAIRS = [[44, -166], [50, -178], [80, -178], [90, -173]];
export const PARK = { left: 18, right: 150, low: -203, high: -91 };
const GAPS = { y: -140, half: 7, top: 1.3, from: 31, to: 112 }, HILL = { x: 90, y: -172, top: 8, halfX: 11, halfY: 9 };
/** Across the way, or slanted; `wide` between the edges. On one side rubble fills each of them, for who does not dare. */
const CUTS = [{ x: 37, wide: 0.3, slant: 0 }, { x: 43, wide: 0.5, slant: 0 }, { x: 49.5, wide: 0.68, slant: 0 }, { x: 57, wide: 0.62, slant: 0.6 }, { x: 64, wide: 0.75, slant: -0.8 }];

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
const between = (x: number, a: number, b: number, r: number) => Math.min(ease((x - a + r) / r), ease((b + r - x) / r));
/** How far a place is from a line of points. */
export function off(way: number[][], x: number, y: number) {
  let least = 1e9;
  for (let i = 0; i + 1 < way.length; i++) {
    const [ax, ay] = way[i], dx = way[i + 1][0] - ax, dy = way[i + 1][1] - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    least = Math.min(least, Math.hypot(x - ax - u * dx, y - ay - u * dy));
  }
  return least;
}

function gaps(x: number, y: number): number {
  const side = y - GAPS.y, a = Math.abs(side); if (a > GAPS.half + 2 || x < 20 || x > 124) return 0;
  let h = x < GAPS.from ? GAPS.top * ease((x - 21) / (GAPS.from - 21)) : GAPS.top;
  for (let i = 0; i < 4; i++) h -= GAPS.top / 4 * ease((x - GAPS.to - i * 2.6 - 0.2 * noise(side / 1.4, i * 5)) / 0.35); // steps down at the end
  let cut = 0;
  for (const c of CUTS) { const d = Math.abs((x - c.x) * Math.cos(c.slant) + side * Math.sin(c.slant) + 0.08 * noise(side / 0.9, c.x)); cut = Math.max(cut, ease((c.wide / 2 + 0.25 - d) / 0.25) * (side > 4 ? 0.22 : 1)); }
  // Craters left and right in turn, then a crevasse along the way with a wheel on either side of it.
  for (let i = 0; i < 6; i++) { const d = Math.hypot((x - 71 - i * 2.7) / 1.25, (side - (i % 2 ? 0.85 : -0.85)) / 0.8); cut = Math.max(cut, 0.42 * ease((1 - d) / 0.7)); }
  cut = Math.max(cut, between(x, 93, 106, 1) * ease((0.56 - Math.abs(side)) / 0.28));
  h -= 1.05 * cut * clamp(h / GAPS.top);
  return Math.max(0, h * ease((GAPS.half + 1.8 - a) / 1.8));
}
function hill(x: number, y: number): number {
  const bent = 2.4 * noise(y / 6.5, 3) + 0.7 * noise(y / 1.9, x / 9), X = x - HILL.x - bent, Y = y - HILL.y + 2.2 * noise(x / 7, 9), up = HILL.top, north = Math.max(0, Y - HILL.halfY), south = Math.max(0, -Y - HILL.halfY);
  let h = up;
  if (X < -HILL.halfX) {
    const d = X + HILL.x - 46; // from its foot
    const slab = 1.9 * ease(d / 11) + 6.1 * clamp((d - 15) / 12.5); // two smooth slabs, the upper one at 26 degrees
    const n = clamp(d / 33) * up / 0.34, i = Math.floor(n), stairs = 0.34 * (i + 0.2 * (n - i) + 0.8 * ease((n - i - 0.5 - 0.25 * noise(y / 1.5, i * 3.7)) / 0.3));
    h = Math.min(up, slab + (stairs - slab) * ease((-172.5 - y) / 3));
    if (d <= 0) h = 0;
  } else if (X > HILL.halfX) h = up * ease(1 - (X - HILL.halfX) / 38);
  h -= 0.62 * north + 0.5 * south; // steep sides
  return Math.max(0, h + (north + south > 0 ? 0.5 * noise(x / 3, y / 3) : 0) * clamp(h));
}
function base(x: number, y: number): number {
  const soft = 0.16 + 0.12 * noise(x / 6, y / 6) + 0.035 * noise(x / 1.1, y / 1.1);
  const saddle = 1.9 * between(x, 78, 82, 17) * between(y, -126, -114, 5);
  return Math.max(soft, soft * 0.4 + saddle, gaps(x, y), hill(x, y));
}

/** A boulder with flat faces: the lowest of a tilted top, a bevel and steep sides. */
export function boulder(l: { along: number; across: number; cell: number; left: number; low: number; height: Float32Array; stone: Uint8Array }, ground: Float32Array, cx: number, cy: number, r: number, tall: number, k: number, limit: number, first: number, [i0, i1, j0, j1] = [0, l.along - 1, 0, l.across - 1]) {
  const { along, cell, left, low, height, stone } = l, col = (x: number) => Math.round((x - left) / cell), row = (y: number) => Math.round((y - low) / cell);
  const sides = 6 + Math.floor(dice(k, 1) * 3), turn = dice(k, 2) * 6.28, long = 1 + 0.45 * dice(k, 3), c = Math.cos(turn), s = Math.sin(turn), tone = first + Math.floor(dice(k, 4) * (255 - first)), leanX = 0.35 * (dice(k, 5) - 0.5), leanY = 0.35 * (dice(k, 6) - 0.5), faces: number[][] = [];
  for (let q = 0; q < sides; q++) { const a = (q + 0.6 * dice(k, 10 + q)) / sides * 6.283, e = r * (0.78 + 0.3 * dice(k, 20 + q)), steep = Math.min(limit, tall / (r * (0.24 + 0.4 * dice(k, 30 + q)))); faces.push([Math.cos(a), Math.sin(a), e, steep]); }
  const far = r * long * 1.2;
  for (let j = Math.max(j0, row(cy - far)); j <= Math.min(j1, row(cy + far)); j++) for (let i = Math.max(i0, col(cx - far)); i <= Math.min(i1, col(cx + far)); i++) {
    const dx = left + i * cell - cx, dy = low + j * cell - cy, u = (dx * c + dy * s) / long, v = dy * c - dx * s; let h = tall * (1 + leanX * u / r + leanY * v / r);
    for (const [a, b, e, steep] of faces) { const d = u * a + v * b; h = Math.min(h, steep * (e - d), tall + 0.45 * steep * (0.5 * e - d)); if (h <= 0) break; }
    if (h <= 0.01) continue;
    const o = j * along + i, z = ground[o] + h * (0.96 + (tall > 0.8 ? 0.05 * noise(dx / 0.7 + k, dy / 0.7) : 0));
    if (z > height[o]) { height[o] = z; stone[o] = tone; }
  }
}
/** Fills the rock park into the grid; `stone` gets the tone of the stone at each place, 0 for bare ground. */
export function fillPark(l: { along: number; across: number; cell: number; left: number; low: number; height: Float32Array; stone: Uint8Array }) {
  const { along, cell, left, low, height, stone } = l, col = (x: number) => Math.round((x - left) / cell), row = (y: number) => Math.round((y - low) / cell);
  const i0 = col(PARK.left), i1 = col(PARK.right), j0 = row(PARK.low), j1 = row(PARK.high), ground = new Float32Array(height.length);
  const rim = (x: number, y: number) => ease(Math.min(x - PARK.left, PARK.right - x, y - PARK.low, PARK.high - y) / 1.6);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const o = j * along + i, x = left + i * cell, y = low + j * cell; height[o] = ground[o] = base(x, y) * rim(x, y);
    if (ground[o] > 0.9 && (gaps(x, y) > 0.9 || hill(x, y) > 0.9)) stone[o] = 1;
  }
  const put = (cx: number, cy: number, r: number, tall: number, k: number, limit = 2.4) => boulder(l, ground, cx, cy, r, tall, k, limit, 2, [i0, i1, j0, j1]);
  const ways = [...TRAILS.map(t => ({ way: t.way, most: t.most })), { way: STAIRS, most: 0.2 }];
  const nearest = (x: number, y: number) => { let d = 1e9, most = 0; for (const w of ways) { const q = off(w.way, x, y); if (q < d) { d = q; most = w.most; } } return { d, most }; };
  const onSlabs = (x: number, y: number) => Math.abs(y - GAPS.y) < GAPS.half + 0.5 && x > 20 && x < 123;
  const wide = PARK.right - PARK.left, deep = PARK.high - PARK.low;
  // The giants, as high as a truck, beside the trails.
  const giants: number[][] = [];
  for (let k = 0; k < 1500; k++) {
    const r = 1.1 + 2.5 * dice(k, 103) ** 1.4; let x = PARK.left + 3 + dice(k, 101) * (wide - 6), y = PARK.low + 3 + dice(k, 102) * (deep - 6);
    if (k < 90) { // the first of them line the creek and the boulder trail, close to either side
      const { way } = TRAILS[k % 2], i = 1 + Math.floor(dice(k, 105) * (way.length - 3)), u = dice(k, 106), dx = way[i + 1][0] - way[i][0], dy = way[i + 1][1] - way[i][1], l = Math.hypot(dx, dy), side = (k % 4 < 2 ? 1 : -1) * (2.7 + r * 1.5);
      x = way[i][0] + dx * u - dy / l * side; y = way[i][1] + dy * u + dx / l * side;
    }
    const { d } = nearest(x, y);
    if (d < 2.3 + r * 1.45 || onSlabs(x, y + (y > GAPS.y ? -r : r)) || Math.min(x - PARK.left, PARK.right - x, y - PARK.low, PARK.high - y) < r * 1.5 || giants.some(g => Math.hypot(g[0] - x, g[1] - y) < (g[2] + r) * 0.85)) continue;
    giants.push([x, y, r]); put(x, y, r, r * (0.75 + 0.55 * dice(k, 104)), 5000 + k);
  }
  // Middle-sized ones and rubble everywhere; where the trails run only as high as their grade allows.
  for (let k = 0; k < 5200; k++) {
    const x = PARK.left + 1.5 + dice(k, 111) * (wide - 3), y = PARK.low + 1.5 + dice(k, 112) * (deep - 3), { d, most } = nearest(x, y), free = clamp((d - 1.9) / 2.5), luck = dice(k, 113);
    if (onSlabs(x, y) && (d < 1.6 || luck > 0.35)) continue;
    const tall = Math.min((0.1 + 0.75 * luck ** 2.2) * (0.35 + 0.65 * free), most + 0.9 * free), r = tall * (1 + 0.6 * dice(k, 114)) + 0.22;
    put(x, y, r, tall, 10000 + k, 1.9);
  }
  // On the trails themselves they lie close together.
  let k = 20000;
  for (const [t, { way, most }] of ways.entries()) {
    if (t === 2) continue;
    for (let i = 0; i + 1 < way.length; i++) {
      const [ax, ay] = way[i], dx = way[i + 1][0] - ax, dy = way[i + 1][1] - ay, long = Math.hypot(dx, dy);
      for (let q = 0; q < long * [2.6, 1.9, 0, 0.75, 0.6][t]; q++, k++) {
        const u = dice(k, 1), side = (dice(k, 2) - 0.5) * 6.4, x = ax + dx * u - dy / long * side, y = ay + dy * u + dx / long * side;
        if (x < 22 || x > 146) continue;
        const tall = most * (0.4 + 0.6 * dice(k, 7)) * (Math.abs(side) > 1.6 ? 1.35 : 1); put(x, y, tall * (1.1 + 0.7 * dice(k, 8)) + 0.2, tall, k, 1.7);
      }
    }
  }
  // Rubble that fills the crevasses on their left side.
  for (const c of CUTS) for (let q = 0; q < 9; q++, k++) put(c.x - Math.tan(c.slant) * 5.5 + (dice(k, 1) - 0.5) * 1.2, GAPS.y + 4.6 + 2 * dice(k, 2), 0.35, 0.16, k, 1.5);
}
