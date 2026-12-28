// The Long Haul: a dirt road of several kilometers around the canyon, with mud holes, sand pits, fallen logs, rocks and boulders on it.
// Each obstacle is a piece of finer ground that follows the road. z is up, metres.
import { boulder } from './crawl.ts';
import { curve, dice, noise, type RoadPlan } from './land.ts';
import type { Patch } from './offroad.ts';
import { DIRT, HALF_WIDTH } from './roads.ts';

/** What stone, wood, mud and sand are called in `stone`; from 10 on each boulder has a tone of its own. */
export const TONES = { sand: 0, slab: 1, wood: 2, mud: 3, red: 4, dune: 5, road: 6 };
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
const flat = (x: number, a: number, b: number, r: number) => Math.min(ease((x - a + r) / r), ease((b + r - x) / r));

const WIDE = 1.3, HALF = HALF_WIDTH[DIRT] * WIDE;
export const LONG_ROAD: RoadPlan = { name: 'The Long Haul', kind: DIRT, wide: WIDE, grade: 0.15, even: 40, points: [[612, -196], [680, -226], [770, -236], [862, -196], [905, -120], [880, -40], [846, 30], [870, 110], [930, 190], [968, 290], [1000, 390], [988, 490], [930, 570], [850, 620], [760, 606], [670, 590], [590, 618], [548, 690], [520, 780], [478, 870], [400, 936], [312, 940], [262, 870], [252, 780], [190, 726], [106, 742], [66, 820], [48, 906], [-20, 950], [-100, 930], [-146, 860], [-208, 876], [-262, 934], [-340, 900], [-420, 925], [-490, 1000], [-565, 1066], [-650, 1040], [-712, 970], [-780, 890], [-850, 800], [-884, 700], [-905, 600], [-880, 500], [-820, 420], [-790, 340], [-740, 270], [-690, 200], [-655, 130]] };
/** Its middle, a point about every 2 m, and how far along each one is. */
export const LINE = curve(LONG_ROAD.points), STEP = LINE.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - LINE[i - 1][0], p[1] - LINE[i - 1][1]) : 0), 0) / (LINE.length - 1), LONG = STEP * (LINE.length - 1);

export type SiteKind = 'mud' | 'sand' | 'logs' | 'rocks' | 'boulders';
/** `at`: m along the road, its middle. `about`: for the sign before it. `rect`: x from, to, y from, to. */
export interface Site { kind: SiteKind; style: string; at: number; long: number; about: string; k: number; rect: number[] }
const ORDER: [SiteKind, string, number, string][] = [
  ['mud', 'hole', 22, 'Shallow'], ['logs', 'thin', 24, 'Small trunks'], ['sand', 'pit', 44, 'Soft sand'], ['rocks', 'small', 32, 'Up to 14 cm'], ['mud', 'row', 46, 'Three holes'], ['boulders', 'slalom', 52, 'Drive around'],
  ['mud', 'ruts', 48, 'Old ruts'], ['logs', 'half', 44, 'Go around'], ['sand', 'waves', 56, 'Wave after wave'], ['mud', 'bog', 30, 'Deep. Keep right'], ['rocks', 'big', 34, 'Up to 24 cm'], ['sand', 'drift', 34, 'A dune on the road'],
  ['mud', 'row', 46, 'Three holes'], ['logs', 'thick', 28, 'Thick trunks'], ['boulders', 'slalom', 52, 'Drive around'], ['mud', 'long', 72, '70 m long'], ['sand', 'pit', 60, 'Soft sand'], ['rocks', 'small', 40, 'Up to 14 cm'], ['mud', 'ruts', 48, 'Old ruts'],
  ['logs', 'half', 44, 'Go around'], ['sand', 'waves', 56, 'Wave after wave'], ['boulders', 'gate', 40, 'Narrow gate'], ['mud', 'bog', 36, 'Deep. Keep left'], ['rocks', 'big', 38, 'Up to 24 cm'], ['sand', 'drift', 34, 'A dune on the road'], ['logs', 'thick', 28, 'Thick trunks'], ['mud', 'long', 60, 'The last one'],
];
const point = (s: number) => { const f = clamp(s / STEP, 0, LINE.length - 1.001), i = Math.floor(f), u = f - i, [a, b] = [LINE[i], LINE[i + 1]]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / STEP, (b[1] - a[1]) / STEP]; };
export const SITES: Site[] = ORDER.map(([kind, style, long, about], k) => {
  const at = 100 + (LONG - 200) * k / (ORDER.length - 1) + 24 * (dice(k, 61) - 0.5) * +(k > 0 && k < ORDER.length - 1), xs: number[] = [], ys: number[] = [];
  for (let s = at - long / 2 - 5; s <= at + long / 2 + 5; s += 1) { const [x, y] = point(s); xs.push(x); ys.push(y); }
  const even = (v: number, up: number) => 2 * (up ? Math.ceil(v / 2) : Math.floor(v / 2)), room = 11; return { kind, style, at, long, about, k, rect: [even(Math.min(...xs) - room, 0), even(Math.max(...xs) + room, 1), even(Math.min(...ys) - room, 0), even(Math.max(...ys) + room, 1)] };
});
const seen: { q?: Site; x: number; y: number; i: number } = { x: 0, y: 0, i: 0 };
/** Metres from the middle of a site along the road, and to the left of the road. */
function local(q: Site, x: number, y: number): [number, number] {
  let best = 1e9, s = 0, d = 0, i0 = Math.max(0, Math.floor((q.at - q.long / 2 - 26) / STEP)), i1 = Math.min(LINE.length - 2, Math.ceil((q.at + q.long / 2 + 26) / STEP));
  if (seen.q === q && Math.abs(seen.x - x) + Math.abs(seen.y - y) < 0.6) { i0 = Math.max(i0, seen.i - 3); i1 = Math.min(i1, seen.i + 3); } seen.q = q; seen.x = x; seen.y = y; // right beside the last one: it cannot be far
  for (let i = i0; i <= i1; i++) { // called a million times: no roots and no arrays in here
    const a = LINE[i], b = LINE[i + 1], ex = (b[0] - a[0]) / STEP, ey = (b[1] - a[1]) / STEP, px = x - a[0], py = y - a[1], along = px * ex + py * ey, u = along < 0 ? 0 : along > STEP ? STEP : along, qx = px - u * ex, qy = py - u * ey, off = qx * qx + qy * qy;
    if (off < best) { best = off; seen.i = i; s = i * STEP + u; d = ex * py - ey * px >= 0 ? 1 : -1; }
  }
  d *= Math.sqrt(best); return [s - q.at, d];
}
/** And back. */
const place = (q: Site, u: number, d: number) => { const [x, y, cx, cy] = point(q.at + u); return [x - cy * d, y + cx * d]; };

/** Things that lie alternately on the left and the right: at which `u`, and on which side. */
const turns = (q: Site) => { const n = q.style === 'gate' ? 2 : 3, gap = q.style === 'half' ? 14 : 16; return Array.from({ length: n }, (_, i) => ({ u: (i - (n - 1) / 2) * gap, side: (i + q.k) % 2 ? 1 : -1 })); };
const winds = (q: Site) => q.style === 'slalom' || q.style === 'half';
interface Log { u: number; r: number; lean: number; from: number; to: number }
const piles: Log[][] = [], logsOf = (q: Site): Log[] => piles[q.k] ??= winds(q) ? turns(q).map(({ u, side }, i) => ({ u, r: 0.36 + 0.07 * dice(q.k, i, 3), lean: 0.3 * (dice(q.k, i, 4) - 0.5), from: side > 0 ? -0.3 : -7.5, to: side > 0 ? 7.5 : 0.3 }))
  : Array.from({ length: q.style === 'thin' ? 5 : 4 }, (_, i, n = q.style === 'thin' ? 5 : 4) => ({ u: (i - (n - 1) / 2) * (q.long - 4) / n + 1.6 * (dice(q.k, i, 2) - 0.5), r: (q.style === 'thin' ? 0.09 : 0.17) + 0.07 * dice(q.k, i, 3), lean: 0.7 * (dice(q.k, i, 4) - 0.5), from: -4.6 - 2.5 * dice(q.k, i, 5), to: 4.6 + 2.5 * dice(q.k, i, 6) }));

/** How the ground of a site differs from the road before it, how firm it is, what lies there, and how deep a wheel can press it, m. */
function shape(q: Site, x: number, y: number): [number, number, number, number] {
  const [u, d] = local(q, x, y), side = Math.abs(d), L = q.long / 2, on = side < HALF + 0.5 * noise(x / 1.7, y / 1.7) ? TONES.road : TONES.sand, firm = on ? 150 : 66;
  if (q.kind === 'mud') {
    let hole = flat(u, -L + 3, L - 3, 3); if (q.style === 'row') hole = Math.max(...[-1, 0, 1].map(i => flat(u, i * q.long / 3 - 4, i * q.long / 3 + 4, 2.6)));
    const bank = flat(u, -L + 2, L - 2, 5) * ease((side - 4.8) / 1.8) * ease((10.4 - side) / 3) * (0.95 + 0.6 * noise(x / 4, y / 4)); // who drives around it has to climb
    const wide = ease((5.1 + 0.5 * noise(x / 3, y / 3) - side) / 1.5), old = q.style === 'ruts' ? 0.13 * Math.max(0, 1 - Math.abs(side - 0.8) / 0.4) : 0, better = q.style === 'bog' ? ease(0.5 + d * (/right/.test(q.about) ? -1 : 1) / 2.4) : 0; // the bog has a side that bears
    const h = hole * wide * (-0.2 + 0.09 * noise(x / 2.8, y / 2.8) + 0.04 * noise(x / 0.9, y / 0.9) - old - (q.style === 'bog' ? 0.1 * (1 - better) : 0)), deep = q.style === 'bog' ? 0.6 - 0.3 * better + 0.08 * noise(x / 3, y / 3) : (q.style === 'hole' ? 0.24 : 0.32) + 0.12 * noise(x / 5 + 4, y / 5);
    return h < -0.05 && hole > 0.05 ? [h + bank, 24, TONES.mud, Math.max(0.07, deep)] : [h + bank, firm, on, 0];
  }
  if (q.kind === 'sand') {
    const rag = 1.6 * noise(x / 5, y / 5), cover = flat(u + rag, -L + 3, L - 3, 3) * ease((6.6 + rag - side) / 2);
    const h = q.style === 'waves' ? 0.62 * (0.5 - 0.5 * Math.cos((u + L) / 7 * 2 * Math.PI + 0.12 * d)) : q.style === 'drift' ? 1.5 * (u < 3 ? ease((u + 13) / 16) : ease((11 - u) / 8)) * (1 - 0.35 * clamp(d / 7, -1, 1)) : 0.1 + 0.16 * noise(x / 3.4, y / 3.4);
    return cover > 0.12 ? [cover * h + 0.02 * noise(x / 0.8, y / 0.8), 33, TONES.dune, 0.42 * ease((cover - 0.1) / 0.5)] : [cover * h, firm, on, 0];
  }
  if (q.kind === 'logs') {
    let h = 0; for (const l of logsOf(q)) { if (d < l.from || d > l.to) continue; const r = l.r * (1 - 0.018 * (d - l.from)), off = Math.abs((u - l.u - d * l.lean) * Math.cos(l.lean)); if (off < r) h = Math.max(h, Math.sqrt(r * r - off * off) + 0.35 * r); else if (off < r + 0.14) h = Math.max(h, 0.35 * r * (1 - (off - r) / 0.14)); }
    return [h + 0.03 * noise(x / 2, y / 2), 150, h > 0.03 ? TONES.wood : on, 0];
  }
  return [0.05 * noise(x / 1.8, y / 1.8), firm, on, 0];
}
/** Stones and boulders, onto the finished ground of a site. */
function stones(q: Site, l: Patch, ground: Float32Array) {
  const K = 90000 + q.k * 1500, [x0, x1, y0, y1] = q.rect, put = (u: number, d: number, size: number, tall: number, k: number, limit = 1.8) => { const [x, y] = place(q, u, d), far = size * 1.7 + 2; if (Math.min(x - x0, x1 - x, y - y0, y1 - y) > far) boulder(l, ground, x, y, size, tall, k, limit, 10); }, L = q.long / 2;
  if (q.kind === 'rocks') {
    const most = q.style === 'big' ? 0.24 : 0.14; for (let k = 0; k < q.long * 4.2; k++) { const tall = most * (0.35 + 0.65 * dice(K + k, 3)); put((dice(K + k, 1) - 0.5) * (q.long - 4), (dice(K + k, 2) - 0.5) * 8.6, tall * (1.2 + 0.8 * dice(K + k, 4)) + 0.16, tall, K + k, 1.7); }
    for (let k = 0; k < 14; k++) put((k / 13 - 0.5) * q.long, (k % 2 ? 1 : -1) * (6 + 1.6 * dice(K + k, 5)), 0.7 + 0.6 * dice(K + k, 6), 0.6 + 0.8 * dice(K + k, 7), K + 900 + k, 2.2);
  } else {
    const all = turns(q); for (const [i, { u, side }] of all.entries()) {
      if (q.style === 'gate') { put(u, 3.5, 1.7, 2.2, K + i, 2.6); put(u, -3.5, 1.7, 1.9, K + 20 + i, 2.6); } else put(u, side * 1.5, 1.35, 1.7 + 0.8 * dice(K, i), K + i, 2.6);
      if (q.style !== 'gate') { put(u + 1, side * 4.4, 1.5, 1.8, K + 40 + i, 2.4); put(u - 1, -side * 6.4, 1.4, 1.5, K + 60 + i, 2.4); }
    }
    for (let k = 0; k < q.long * 1.6; k++) { const tall = 0.06 + 0.1 * dice(K + k, 3); put((dice(K + k, 1) - 0.5) * (q.long - 6), (dice(K + k, 2) - 0.5) * 7, tall * 1.5 + 0.14, tall, K + 200 + k, 1.6); }
    for (let k = 0; k < 10; k++) put(-L + 2 + dice(K + k, 8) * (q.long - 4), (k % 2 ? 1 : -1) * (6.6 + 1.6 * dice(K + k, 9)), 0.8 + 0.8 * dice(K + k, 10), 0.7 + 1.1 * dice(K + k, 11), K + 700 + k, 2.4);
  }
}

type Make = (x0: number, x1: number, y0: number, y1: number, cell: number, more: (x: number, y: number) => number, look: (x: number, y: number, h: number) => [number, number], stones?: (l: Patch, ground: Float32Array) => void) => Patch;
export const layLong = (make: Make): Patch[] => SITES.map(q => {
  const rocky = q.kind === 'rocks' || q.kind === 'boulders'; let s: [number, number, number, number] = [0, 0, 0, 0]; const l = make(q.rect[0], q.rect[1], q.rect[2], q.rect[3], rocky ? 0.2 : 0.25, (x, y) => (s = shape(q, x, y))[0], () => [s[1], s[2]], rocky ? (p, ground) => stones(q, p, ground) : undefined);
  for (let o = 0; o < l.stone.length; o++) if (l.stone[o] >= 10) l.firm[o] = 222; l.site = q.k; return l;
});
/** How deep the ground of a site can be pressed there, m, and whether it is mud. */
export function softThere(q: Site, x: number, y: number): [number, boolean] { const s = shape(q, x, y); return [s[3], s[2] === TONES.mud]; }

/** How far the middle of the road is from there, as a share of its width that suits roads as wide as usual. */
export const beside = (site: number, x: number, y: number) => Math.abs(local(SITES[site], x, y)[1]) / WIDE;

/** The line to drive: the middle of the road, and past what lies on one half of it. */
export const LONG_WAY: number[][] = (() => {
  const out: number[][] = [], n = Math.round((LONG - 24) / 4); for (let i = 0; i <= n; i++) {
    const s = 12 + (LONG - 24) * i / n, q = SITES.find(p => Math.abs(p.at - s) < p.long / 2 + 8); let d = 0;
    if (q && winds(q)) for (const t of turns(q)) d -= t.side * 2.15 * ease(1.25 - Math.abs(s - q.at - t.u) / 8); else if (q?.style === 'bog') d = (/right/.test(q.about) ? -1.3 : 1.3) * ease((q.long / 2 + 8 - Math.abs(s - q.at)) / 8);
    const [x, y, cx, cy] = point(s); out.push([x - cy * d, y + cx * d]);
  } return out;
})();
/** Where a car is put back onto the road: before the obstacle it was at, or where it is. */
export function backOn(x: number, y: number): { x: number; y: number; heading: number } {
  let best = 1e9, s = 0; LINE.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; s = i * STEP; } }); const q = SITES.find(p => Math.abs(p.at - s) < p.long / 2 + 7); if (q) s = q.at - q.long / 2 - 11;
  const [px, py, cx, cy] = point(Math.max(8, s)); return { x: px, y: py, heading: Math.atan2(cy, cx) };
}
/** Signs beside it: what comes next, 26 m ahead of it, and how far one has come. */
export function longSigns(): { x: number; y: number; yaw: number; text: string[] }[] {
  const hue = { mud: '#5a3a22', sand: '#b07a2c', logs: '#4b6b3a', rocks: '#7a4638', boulders: '#8c2f22' }, out = SITES.map(q => { const [x, y, cx, cy] = point(q.at - q.long / 2 - 20); return { x: x + cy * (HALF + 1.7), y: y - cx * (HALF + 1.7), yaw: Math.atan2(-cy, -cx), text: [q.kind.toUpperCase(), q.about, hue[q.kind]] }; });
  for (let km = 1; km * 1000 < LONG - 100; km++) { let s = km * 1000; for (const q of SITES) if (Math.abs(q.at - s) < q.long / 2 + 9) s = q.at + q.long / 2 + 9; const [x, y, cx, cy] = point(s); out.push({ x: x - cy * (HALF + 1.7), y: y + cx * (HALF + 1.7), yaw: Math.atan2(-cy, -cx), text: [`${km} km`, `${((LONG - s) / 1000).toFixed(1)} km to go`, '#1b1c1e'] }); }
  return out;
}
