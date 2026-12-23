// Generates cars/sedan.body.json: the visible sedan skin, as one small mesh per part and material.
// Hood, trunk, doors and bumpers are separate parts, with something to see behind each of them.
import { writeFileSync } from 'node:fs';
import { belt, HALF_LENGTH, HALF_WIDTH, ROOF, SCREEN_BASE, SILL } from './shape.ts';

type P = [number, number, number];
type XY = [number, number];
interface Tag { kind: string; part?: string; pane?: string }
const AXLE = 1.35, WHEEL_Z = 0.31, ARCH = 0.375;

// ---- mesh collection: vertices are shared inside one kind + part + pane
const meshes = new Map<string, Required<Tag> & { pos: number[]; idx: number[]; at: Map<string, number> }>();
function vertex(t: Tag, p: P) {
  const id = [t.kind, t.part ?? 'body', t.pane ?? ''].join('|');
  if (!meshes.has(id)) meshes.set(id, { kind: t.kind, part: t.part ?? 'body', pane: t.pane ?? '', pos: [], idx: [], at: new Map() });
  const m = meshes.get(id)!, q = p.map(v => Math.round(v * 1e4) / 1e4 + 0), k = q.join();
  if (!m.at.has(k)) { m.at.set(k, m.pos.length / 3); m.pos.push(...q); }
  return { m, i: m.at.get(k)! };
}
function tri(t: Tag, a: P, b: P, c: P) {
  const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
  if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) < 1e-6) return; // sliver
  const v = [a, b, c].map(p => vertex(t, p)), [i, j, k] = v.map(o => o.i);
  if (i !== j && j !== k && i !== k) v[0].m.idx.push(i, j, k);
}
/** Quads between rows of points; `tag` picks the material of each quad (or null for a hole). Mirrored to the other side. */
function grid(rows: P[][], tag: (i: number, j: number, mid: P, side: 1 | -1) => Tag | null, mirror = true) {
  // Face every surface away from the middle of the car: surfaces that meet must agree, or shading cancels at the joint.
  let out = 0;
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) {
    const [p, q, r, s] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]], u = r.map((v, k) => v - p[k]), w = s.map((v, k) => v - q[k]);
    out += (u[1] * w[2] - u[2] * w[1]) * p[0] + (u[2] * w[0] - u[0] * w[2]) * p[1] + (u[0] * w[1] - u[1] * w[0]) * (p[2] - 0.6);
  }
  for (const side of mirror ? [1, -1] as const : [1] as const) for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) {
    const q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]].map(p => [p[0], p[1] * side, p[2]] as P);
    const mid = [0, 1, 2].map(k => q.reduce((s, p) => s + p[k], 0) / 4) as P, t = tag(i, j, mid, side);
    if (side < 0 !== out < 0) q.reverse();
    if (t) { tri(t, q[0], q[1], q[2]); tri(t, q[0], q[2], q[3]); }
  }
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
/** `base` samples plus exact `keys`, dropping samples that crowd a key. */
const withKeys = (base: number[], keys: number[], near: number) =>
  [...base.filter((v, i) => i === 0 || i === base.length - 1 || keys.every(k => Math.abs(k - v) > near)), ...keys].sort((a, b) => a - b);

// ---- plan outline of the car, from the middle of the tail along the left side to the middle of the nose
const N = 5, dense: XY[] = range(Math.PI, 0, 4000).map(t => {
  const c = Math.cos(t), s = Math.sin(t);
  return [HALF_LENGTH * Math.sign(c) * Math.abs(c) ** (2 / N), HALF_WIDTH * Math.abs(s) ** (2 / N)];
});
const arc = [0];
for (let i = 1; i < dense.length; i++) arc.push(arc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
function outline(a: number, inset: number): XY {
  let lo = 0, hi = arc.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arc[m] <= a) lo = m; else hi = m; }
  const t = (a - arc[lo]) / (arc[hi] - arc[lo] || 1), p = dense[lo], q = dense[hi];
  const A = dense[Math.max(lo - 12, 0)], B = dense[Math.min(hi + 12, dense.length - 1)], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const end = lo < 12 || hi > dense.length - 13; // the nose and tail middle face straight ahead
  const n: XY = end ? [lo < 12 ? -1 : 1, 0] : [(B[1] - A[1]) / l, -(B[0] - A[0]) / l], s = end ? 1 : -1;
  return [lerp(p[0], q[0], t) - s * n[0] * inset, Math.max(0, lerp(p[1], q[1], t) - s * n[1] * inset)];
}
const total = arc[arc.length - 1];
const atX = (x: number) => arc[dense.findIndex(p => p[0] >= x)];
const noseY = (y: number) => arc[dense.findLastIndex(p => p[1] >= y)];
const tailY = (y: number) => arc[dense.findIndex(p => p[1] >= y)];

// ---- sides, nose and tail: one wrap-around surface
const GAP = 0.004, SEAMS = [0.91, -0.12, -0.93];           // door edges
const BUMPER_X = 1.9, LAMP_X = 2.02;
const columns = withKeys(range(0, total, 150), [
  ...SEAMS.flatMap(x => [atX(x - GAP), atX(x + GAP)]), atX(BUMPER_X), atX(BUMPER_X) + 0.007, atX(LAMP_X), noseY(0.44), noseY(0.36), noseY(0.27),
  atX(-BUMPER_X), atX(-BUMPER_X) - 0.007, atX(-2.0), tailY(0.46), tailY(0.26), atX(AXLE - ARCH), atX(AXLE + ARCH), atX(-AXLE - ARCH), atX(-AXLE + ARCH)], 0.02);
const SPLIT = 0.64;                                        // bumper top, as a fraction of side height
const rowsF: [number, number][] = [[0, 0.07], [0.04, 0.035], [0.1, 0.015], [0.17, 0.006], [0.24, 0.002], [0.31, 0], [0.38, 0], [0.45, 0], [0.52, 0.001],
  [0.58, 0.002], [SPLIT, 0.003], [SPLIT + 0.012, 0.003], [0.7, 0.004], [0.75, 0.011], [0.81, 0.016], [0.87, 0.021], [0.92, 0.027], [0.96, 0.036], [0.985, 0.052], [1, 0.085]];
const wrapPoint = (a: number, [f, inset]: [number, number]): P => {
  const [x, y] = outline(a, inset), [bx] = outline(a, 0.085);
  return [x, y, lerp(SILL, belt(bx) + 0.012, f)];
};
const inArch = (p: P) => Math.hypot(Math.abs(p[0]) - AXLE, p[2] - WHEEL_Z) < ARCH - 1e-6 && p[1] > 0.6;
function toArch(p: P): P { // slide points inside a wheel arch straight up to its edge, so columns never cross
  return inArch(p) ? [p[0], p[1], WHEEL_Z + Math.sqrt(ARCH ** 2 - (Math.abs(p[0]) - AXLE) ** 2)] : p;
}
/** A column of points with those inside the arch gathered at its edge, at the depth the side has there. */
function archColumn(col: P[]): P[] {
  return col.map(p => {
    const q = toArch(p);
    if (q === p) return p;
    const k = Math.max(1, col.findIndex(c => c[2] >= q[2])), [a, b] = [col[k - 1], col[k]], t = (q[2] - a[2]) / (b[2] - a[2]);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), q[2]];
  });
}
const wrap = columns.map(a => rowsF.map(r => wrapPoint(a, r)));
/** Which door covers this place on the side of the car, if any. */
function doorAt(x: number, side: 1 | -1): string | undefined {
  const lr = side > 0 ? 'L' : 'R';
  return x > SEAMS[1] + GAP && x < SEAMS[0] - GAP ? 'doorF' + lr : x > SEAMS[2] + GAP && x < SEAMS[1] - GAP ? 'doorR' + lr : undefined;
}
grid(wrap.map(archColumn), (i, j, _mid, side) => {
  const corners = [wrap[i][j], wrap[i + 1][j], wrap[i][j + 1], wrap[i + 1][j + 1]];
  if (corners.every(inArch)) return null;
  const free = corners.filter(c => !inArch(c));
  if (free.length < 4 && free.every(c => c[2] < WHEEL_Z)) return null; // beside the arch, below the axle
  const x = (corners[0][0] + corners[1][0]) / 2, y = (corners[0][1] + corners[1][1]) / 2, f = (rowsF[j][0] + rowsF[j + 1][0]) / 2, a = (columns[i] + columns[i + 1]) / 2;
  const onSide = y > 0.8, door = onSide && f > 0.07 ? doorAt(x, side) : undefined;
  if (onSide && f > 0.06 && f < 0.99 && SEAMS.some(s => Math.abs(x - s) < GAP * 1.5)) return { kind: 'seam' };
  if (a > atX(BUMPER_X)) { // nose
    const seam = (f > SPLIT && f < SPLIT + 0.012) || (f < SPLIT && a < atX(BUMPER_X) + 0.007);
    if (seam) return { kind: 'seam' };
    if (f < SPLIT) return { kind: (f > 0.24 && a > noseY(0.36)) || f < 0.07 ? 'trim' : 'paint', part: 'frontBumper' };
    if (f > 0.7 && f < 0.92 && a > atX(LAMP_X) && a < noseY(0.44)) return { kind: 'lamp' };
    if (f > 0.7 && f < 0.87 && a > noseY(0.27)) return { kind: 'trim' };
  }
  if (a < atX(-BUMPER_X)) { // tail
    if ((f > SPLIT && f < SPLIT + 0.012) || (f < SPLIT && a > atX(-BUMPER_X) - 0.007)) return { kind: 'seam' };
    if (f > 0.7 && f < 0.92 && a > tailY(0.46) && a < atX(-2.0)) return { kind: 'tail' };
    if (f < SPLIT) return { kind: f > 0.38 && f < 0.58 && a < tailY(0.26) ? 'plate' : f < 0.17 ? 'trim' : 'paint', part: 'rearBumper' };
  }
  if (door) return { kind: 'paint', part: door };
  return { kind: f < 0.07 ? 'trim' : 'paint' };
});

// ---- hood, trunk and roof: surfaces that fill an outline
function fill(edge: XY[], xs: number[], z: (x: number, u: number) => number, tag: (x: number, u: number, side: 1 | -1) => Tag | null, us: number[]) {
  const lo = Math.min(...edge.map(p => p[0])), hi = Math.max(...edge.map(p => p[0]));
  const widthAt = (x: number) => {
    let w = 0;
    for (let i = 1; i < edge.length; i++) {
      const [p, q] = [edge[i - 1], edge[i]];
      if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) w = Math.max(w, lerp(p[1], q[1], (x - p[0]) / (q[0] - p[0])));
    }
    return w;
  };
  const xAt = (y: number, front: boolean) => { // the edge itself at the very front or back
    const near = edge.filter(p => (front ? p[0] > hi - 0.1 : p[0] < lo + 0.1)).sort((p, q) => Math.abs(p[1] - y) - Math.abs(q[1] - y));
    return near[0]?.[0] ?? (front ? hi : lo);
  };
  const rows = xs.map(x => { const w = widthAt(Math.min(hi - 0.004, Math.max(lo + 0.004, x)));
    return us.map(u => { const y = u * w, px = x > hi - 0.004 ? xAt(y, true) : x < lo + 0.004 ? xAt(y, false) : x; return [px, y, z(px, u)] as P; }); });
  grid(rows, (i, j, _mid, side) => tag((xs[i] + xs[i + 1]) / 2, (us[j] + us[j + 1]) / 2, side));
}
const deckEdge = range(0, total, 1200).map(a => outline(a, 0.085)), deckEnd = HALF_LENGTH - 0.085;
const HOOD = [0.86, 2.06], TRUNK = [-2.04, -1.45];
const us = withKeys(range(0, 1, 16), [0.9, 0.908], 0.02);
fill(deckEdge, withKeys([...range(-deckEnd, -1.4, 14), ...range(-1.3, 0.75, 14), SEAMS[1], SEAMS[2] + GAP, 0.5, -1.12, ...range(0.82, deckEnd, 26)], [...HOOD, ...TRUNK].flatMap(x => [x - GAP, x + GAP]), 0.015),
  (x, u) => belt(x) + 0.012 + 0.03 * (1 - u * u) * Math.min(1, (deckEnd - Math.abs(x)) / 0.3),
  (x, u, side) => {
    if (x > -1.42 && x < 0.8) { // dashboard, rear shelf, and the ledge along the top of each door
      const door = u > 0.908 ? doorAt(x, side) : undefined;
      return door ? { kind: 'interior', part: door } : u > 0.9 || x > 0.5 || x < -1.12 ? { kind: 'interior' } : null;
    }
    const seam = [...HOOD, ...TRUNK].some(s => Math.abs(x - s) < GAP * 1.2) && u < 0.908;
    const edge = u > 0.9 && u < 0.908 && ((x > HOOD[0] && x < HOOD[1]) || (x > TRUNK[0] && x < TRUNK[1]));
    if (seam || edge) return { kind: 'seam' };
    return { kind: 'paint', part: u > 0.9 ? 'body' : x > HOOD[0] && x < HOOD[1] ? 'hood' : x > TRUNK[0] && x < TRUNK[1] ? 'trunk' : 'body' };
  }, us);

// ---- windows and roof
function rounded(front: number, back: number, hw: number): { p: XY; n: XY; at: string; t: number }[] {
  const R = 0.11, out: { p: XY; n: XY; at: string; t: number }[] = [];
  for (const t of withKeys(range(0, 1, 10), [0.94], 0.04)) out.push({ p: [back, t * (hw - R)], n: [-1, 0], at: 'back', t });
  for (const t of range(0, 1, 6).slice(1)) { const a = Math.PI - t * Math.PI / 2; out.push({ p: [back + R + R * Math.cos(a), hw - R + R * Math.sin(a)], n: [Math.cos(a), Math.sin(a)], at: 'corner', t }); }
  for (const t of withKeys(range(0, 1, 28), [0.03, 0.17, 0.2, 0.56, 0.62, 0.97], 0.02).slice(1)) out.push({ p: [lerp(back + R, front - R, t), hw], n: [0, 1], at: 'side', t });
  for (const t of range(0, 1, 6).slice(1)) { const a = Math.PI / 2 - t * Math.PI / 2; out.push({ p: [front - R + R * Math.cos(a), hw - R + R * Math.sin(a)], n: [Math.cos(a), Math.sin(a)], at: 'corner', t }); }
  for (const t of withKeys(range(0, 1, 10), [0.06], 0.04).slice(1)) out.push({ p: [front, (1 - t) * (hw - R)], n: [1, 0], at: 'front', t });
  return out;
}
const low = rounded(SCREEN_BASE.front, SCREEN_BASE.back, SCREEN_BASE.halfWidth), high = rounded(ROOF.front, ROOF.back, ROOF.halfWidth);
const hs = [0, 0.06, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.84, 0.91, 0.96, 1];
const roofEdge = ROOF.z - 0.03;
grid(low.map((l, i) => hs.map(h => {
  const r = high[i], bulge = 0.035 * Math.sin(Math.PI * h), x = lerp(l.p[0], r.p[0], h) + l.n[0] * bulge, y = lerp(l.p[1], r.p[1], h) + l.n[1] * bulge;
  return [x, y, lerp(belt(l.p[0]) + 0.005, roofEdge, h)] as P;
})), (i, j, _mid, side) => {
  const a = low[i + 1], h = (hs[j] + hs[j + 1]) / 2, t = (low[i].at === a.at ? low[i].t + a.t : a.t) / 2, lr = side > 0 ? 'L' : 'R';
  if (h > 0.06 && h < 0.91) {
    if (a.at === 'front' && t > 0.06) return { kind: 'glass', pane: 'windscreen' };
    if (a.at === 'back' && t < 0.94) return { kind: 'glass', pane: 'rearWindow' };
    if (a.at === 'side' && t > 0.03 && t < 0.17) return { kind: 'glass', pane: 'quarter' + lr };
    if (a.at === 'side' && t > 0.2 && t < 0.56) return { kind: 'glass', pane: 'rear' + lr, part: 'doorR' + lr };
    if (a.at === 'side' && t > 0.62 && t < 0.97) return { kind: 'glass', pane: 'front' + lr, part: 'doorF' + lr };
    if (a.at === 'side' && t > 0.16 && t < 0.63) return { kind: 'trim' };
  }
  if (h < 0.06 && a.at === 'side' && t > 0.2 && t < 0.97 && (t < 0.56 || t > 0.62)) return { kind: 'paint', part: (t < 0.56 ? 'doorR' : 'doorF') + lr };
  return { kind: 'paint' };
});
fill(high.map(o => o.p), range(ROOF.back, ROOF.front, 20), (x, u) => {
  const e = Math.min(x - ROOF.back, ROOF.front - x);
  return roofEdge + 0.045 * (1 - u ** 4) * Math.min(1, Math.max(0, e) / 0.2) ** 0.7;
}, () => ({ kind: 'paint' }), range(0, 1, 12));

// ---- what shows through gaps: wheel wells, floor, a bulkhead behind the bumper, seats
for (const s of [1, -1]) {
  const angles = range(-0.12, Math.PI + 0.12, 20), ring = angles.map(a => [s * AXLE + ARCH * Math.cos(a), WHEEL_Z + ARCH * Math.sin(a)]);
  grid(ring.map(([x, z]) => [0.8, 0.7, 0.59, 0.48].map(y => [x, y, Math.max(z, SILL)] as P)), () => ({ kind: 'liner' }));
  grid(range(-1, 1, 6).map(u => range(0, 1, 5).map(v => [s * AXLE + u * ARCH, 0.48, lerp(SILL, WHEEL_Z + ARCH * Math.sqrt(1 - u * u * 0.999), v)] as P)), () => ({ kind: 'liner' }));
}
grid(range(-2.08, 1.9, 40).map(x => range(0, 1, 8).map(u => [x, u * Math.min(0.79, outline(atX(x), 0.1)[1]), SILL + 0.012] as P)),
  (_i, _j, m) => (Math.abs(m[1]) > 0.46 && Math.abs(Math.abs(m[0]) - AXLE) < ARCH ? null : { kind: 'liner' }));
grid(range(0, 0.76, 8).map(y => range(SILL, 0.68, 6).map(z => [1.88, y, z] as P)), () => ({ kind: 'liner' }));
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, lean = 0, kind = 'interior', part?: string) {
  const c = (x: number, y: number, z: number): P => [x + (z - z0) * lean, y, z];
  const f = (a: P, b: P, d: P, e: P) => grid([[a, b], [e, d]], () => ({ kind, part }));
  f(c(x0, y0, z0), c(x0, y1, z0), c(x0, y1, z1), c(x0, y0, z1)); f(c(x1, y0, z0), c(x1, y1, z0), c(x1, y1, z1), c(x1, y0, z1));
  f(c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1)); f(c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1));
  f(c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1));
}
const FLOOR = SILL + 0.02;
box(-0.24, 0.3, 0.14, 0.56, FLOOR + 0.1, 0.46); box(-0.24, -0.12, 0.14, 0.56, 0.46, 1.12, -0.22); box(-0.39, -0.31, 0.25, 0.45, 1.12, 1.25); // front seats
box(-1.06, -0.6, 0, 0.62, FLOOR + 0.1, 0.46); box(-1.06, -0.94, 0, 0.62, 0.46, 1.08, -0.15);                                               // rear bench
box(-0.17, -0.07, 0.71, 0.79, FLOOR, belt(-0.12));                                                                                        // post between the doors
box(0.5, 0.74, 0, 0.7, 0.62, belt(0.6));                                                                                                  // dashboard

// Bulkheads in front of and behind the cabin, then what sits under the hood and trunk lid and behind the bumpers.
const wall = (x: number, y: number, z0: number, z1: number, kind = 'liner') =>
  grid(range(0, y, 6).map(v => range(z0, z1, 6).map(z => [x, v, z] as P)), () => ({ kind }));
wall(0.8, 0.74, FLOOR, belt(0.8) - 0.01); wall(-1.2, 0.74, FLOOR, belt(-1.2) - 0.01); wall(-1.88, 0.7, FLOOR, 0.62);
box(1.22, 1.8, 0, 0.32, 0.3, 0.66, 0, 'metal', 'engine'); box(1.28, 1.74, 0.06, 0.2, 0.66, 0.71, 0, 'plastic', 'engine'); box(1.82, 1.87, 0, 0.42, 0.28, 0.64, 0, 'plastic'); // engine, its cover, radiator
grid(range(-1.86, -1.2, 5).map(x => range(0, 0.7, 6).map(y => [x, y, 0.5] as P)), () => ({ kind: 'interior' }));                                 // trunk floor
box(1.89, 1.97, 0, 0.55, 0.34, 0.46, 0, 'metal'); box(-1.97, -1.89, 0, 0.55, 0.34, 0.46, 0, 'metal');                                           // crash bars

// Inside of the doors: a card a little further in, closed off around the edge so a door looks solid when it opens.
for (const [x0, x1, name] of [[SEAMS[1] + GAP, SEAMS[0] - GAP, 'doorF'], [SEAMS[2] + GAP, SEAMS[1] - GAP, 'doorR']] as const) {
  const [a0, a1] = [atX(x0), atX(x1)], as = [a0, ...columns.filter(a => a > a0 + 0.02 && a < a1 - 0.02), a1], fs = [0.1, 0.31, 0.52, 0.75, 0.96];
  const at = (a: number, f: number, deep: number) => { const p = wrapPoint(a, [f, deep]); return [p[0], p[1], p[2]] as P; };
  const card = as.map(a => fs.map(f => at(a, f, 0.075)));
  const tag = (kind: string) => (_i: number, _j: number, _m: P, side: 1 | -1) => ({ kind, part: name + (side > 0 ? 'L' : 'R') });
  grid(card, tag('interior'));
  const loop = <T,>(rows: T[][]) => [...rows.map(r => r[0]), ...rows[rows.length - 1].slice(1), ...rows.slice(0, -1).reverse().map(r => r[r.length - 1]), ...rows[0].slice(0, -1).reverse()];
  const rim = as.map(a => fs.map(f => at(a, f, rowsF.reduce((b, r) => (Math.abs(r[0] - f) < Math.abs(b[0] - f) ? r : b))[1] + 0.004)));
  grid([loop(rim), loop(card)], tag('plastic'));
}

// ---- texture coordinates. The outside is laid flat on one picture of 2048 x 1536, seen from the side, above, the front and the
// back; both halves of the car share it. The rest uses small repeating pictures. Points on a border between views are doubled.
type View = 'side' | 'top' | 'front' | 'rear' | 'lamp' | 'tail' | 'plate';
const SHEET = [2048, 1536], TILE = 0.32;                    // pixels; metres covered by one repeating picture
const VIEWS: Record<View, { px: number; at: XY; a: number; b: number; from: XY; flip?: boolean }> = { // pixels per metre, corner on the picture, axes, corner in metres
  side: { px: 455, at: [12, 12], a: 0, b: 2, from: [-2.21, 0.16] }, top: { px: 455, at: [12, 594], a: 0, b: 1, from: [-2.21, 0] },
  front: { px: 455, at: [12, 1026], a: 1, b: 2, from: [0, 0.16] }, rear: { px: 455, at: [440, 1026], a: 1, b: 2, from: [0, 0.16] },
  lamp: { px: 1500, at: [872, 1026], a: 1, b: 2, from: [0.43, 0.54] }, tail: { px: 1500, at: [1310, 1026], a: 1, b: 2, from: [0.44, 0.68] },
  plate: { px: 1000, at: [872, 1320], a: 1, b: 2, from: [0.262, 0.453], flip: true },
};
const uvOf = (p: P, view: View): XY => {
  const { px, at, a, b, from, flip } = VIEWS[view], u = flip ? from[0] - p[a] : Math.abs(p[a] - (a ? 0 : from[0])) - (a ? from[0] : 0);
  return [(at[0] + u * px) / SHEET[0], 1 - (at[1] + (p[b] < 0 && b === 1 ? -p[b] : p[b]) * px - from[1] * px) / SHEET[1]];
};
function unwrap(m: { kind: string; pos: number[]; idx: number[] }) {
  const sheet = ['paint', 'trim', 'lamp', 'tail', 'plate'].includes(m.kind), pos: number[] = [], uv: number[] = [], seen = new Map<string, number>();
  const idx = m.idx.map((_, t) => {
    const c = [0, 1, 2].map(k => { const v = m.idx[t - t % 3 + k] * 3; return m.pos.slice(v, v + 3) as P; }), [u, w] = [1, 2].map(k => c[k].map((v, q) => v - c[0][q]));
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map(Math.abs), top = n.indexOf(Math.max(...n)), x = c[0][0] + c[1][0] + c[2][0];
    const view: View = m.kind in VIEWS ? m.kind as View : top === 2 && x > -5.7 && c[0][2] > 0.6 ? 'top' : top === 0 && Math.abs(x) > 5.4 ? (x > 0 ? 'front' : 'rear') : top === 2 && c[0][2] > 0.6 ? 'top' : 'side';
    const p = c[t % 3], key = `${m.idx[t]} ${sheet ? view : top}`;
    if (!seen.has(key)) {
      seen.set(key, pos.length / 3); pos.push(...p);
      uv.push(...(sheet ? uvOf(p, view) : [p[top === 0 ? 1 : 0] / TILE, p[top === 2 ? 1 : 2] / TILE]).map(v => Math.round(v * 1e4) / 1e4));
    }
    return seen.get(key)!;
  });
  return { pos, idx, uv };
}
const out = [...meshes.values()].map(m => ({ kind: m.kind, part: m.part, pane: m.pane, ...(m.kind === 'glass' ? { pos: m.pos, idx: m.idx } : unwrap(m)) }));
writeFileSync(new URL('../cars/sedan.body.json', import.meta.url), '[\n' + out.map(m => JSON.stringify(m)).join(',\n') + '\n]\n');
console.log(`body: ${out.reduce((s, m) => s + m.pos.length / 3, 0)} vertices, ${out.reduce((s, m) => s + m.idx.length / 3, 0)} triangles, ${out.length} meshes`);
