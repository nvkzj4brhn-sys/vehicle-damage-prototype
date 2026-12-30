// The visible skin of a car of forms.ts, as one small mesh per part and material.
// Hood, trunk, doors and bumpers are separate parts, with something to see behind each of them.
import type { BodyMesh } from '../skin.ts';
import { formOf } from './forms.ts';
import { collect, lerp, range, withKeys, type P, type Tag, type XY } from './mesh.ts';

/** The boom of the tow truck: where it stands on the bed, where the cable leaves it, and the floor of the bed. x and z. */
export const TOWER: { foot: XY; tip: XY; low: number } = { foot: [-0.98, 1.3], tip: [-3.45, 2.2], low: 0.75 };

export function makeBody(id: string): BodyMesh[] {
  const F = formOf(id), { belt, along, inner, behind: BEHIND, bed: BED, wider: WIDER, look: LOOK, roof: ROOF, base: SCREEN_BASE, sill: SILL, halfLength: HALF_LENGTH, halfWidth: HALF_WIDTH } = F;
  const { grid, box: solid, meshes } = collect(0.6 + (F.levels[1] - 0.5));
  const WHEEL_Z = F.wheel.radius, ARCH = F.wheel.arch, SEDAN = F.id === 'sedan', RALLY = F.id === 'rally', GATE = F.lid.kind === 'gate', TAILGATE = F.lid.kind !== 'trunk'; // GATE: with the rear window in it
  /** Distance to the nearer axle, along the car. */
  const fromAxle = (x: number) => x - (x > 0 ? F.axles[0] : F.axles[1]);
  /** Heights from the sedan's: below its rails by floor and rails, inside the cabin by the roof. */
  const up = (z: number) => F.levels[0] + (z - 0.2) * ((F.levels[1] - F.levels[0]) / 0.3);

  // ---- plan outline of the car, from the middle of the tail along the left side to the middle of the nose
  const dense: XY[] = range(Math.PI, 0, 4000).map(t => {
    const c = Math.cos(t), s = Math.sin(t), N = F.corner(c);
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
  const firsts = new Map<number, number>(), first = (x: number) => { let i = firsts.get(x); if (i === undefined) firsts.set(x, i = dense.findIndex(p => p[0] >= x)); return i; };
  const atX = (x: number) => {
    const i = first(x);
    return SEDAN || i < 1 ? arc[i] : lerp(arc[i - 1], arc[i], (x - dense[i - 1][0]) / (dense[i][0] - dense[i - 1][0] || 1)); // the sedan's pictures were painted for the rounded places
  };
  const noseY = (y: number) => arc[dense.findLastIndex(p => p[1] >= y)];
  const tailY = (y: number) => arc[dense.findIndex(p => p[1] >= y)];

  // ---- sides, nose and tail: one wrap-around surface
  const GAP = 0.004, SEAMS = [...new Set(F.doors.flatMap(d => [d.front, d.back]))], LAST = SEAMS.length - 1; // door edges
  const BUMPER_X = HALF_LENGTH - LOOK.bumper, LAMP_X = LOOK.lamp.from, GATE_Y = LOOK.tail.y - 0.02;
  const columns = withKeys(range(0, total, 150), [
    ...SEAMS.flatMap(x => [atX(x - GAP), atX(x + GAP)]), atX(BUMPER_X), atX(BUMPER_X) + 0.007, atX(LAMP_X), noseY(LOOK.lamp.y), noseY(LOOK.intake.y), ...(LOOK.grille ? [noseY(LOOK.grille.y)] : []),
    atX(-BUMPER_X), atX(-BUMPER_X) - 0.007, atX(-LOOK.tail.x), tailY(LOOK.tail.y), tailY(0.26), ...(TAILGATE ? [tailY(GATE_Y), tailY(GATE_Y - 0.007)] : []), ...F.axles.flatMap(x => [atX(x - ARCH), atX(x + ARCH)])], 0.02);
  const SPLIT = LOOK.split;                                        // bumper top, as a fraction of side height
  const DEPTHS: [number, number][] = [[0, 0.07], [0.04, 0.035], [0.1, 0.015], [0.17, 0.006], [0.24, 0.002], [0.31, 0], [0.38, 0], [0.45, 0], [0.52, 0.001],
    [0.58, 0.002], [0.7, 0.004], [0.75, 0.011], [0.81, 0.016], [0.87, 0.021], [0.92, 0.027], [0.96, 0.036], [0.985, 0.052], [1, 0.085]];
  const PLATE = TAILGATE ? [LOOK.split - 0.22, LOOK.split - 0.08] : [0.38, 0.58];
  const rowsF = withKeys(DEPTHS.map(d => d[0]), [...new Set([SPLIT, SPLIT + 0.012, LOOK.lamp.low, LOOK.lamp.high, LOOK.tail.low, LOOK.tail.high, ...(LOOK.grille ? [LOOK.grille.low, LOOK.grille.high] : []), ...PLATE])], 0.02).map((f): [number, number] => {
    if (f >= SPLIT && f <= SPLIT + 0.012) return [f, 0.003]; // the seam above the bumpers
    const k = Math.max(1, DEPTHS.findIndex(d => d[0] >= f)), [a, b] = [DEPTHS[k - 1], DEPTHS[k]];
    return [f, b[0] === f ? b[1] : a[0] === f ? a[1] : lerp(a[1], b[1], (f - a[0]) / (b[0] - a[0]))];
  });
  const wrapPoint = (a: number, [f, inset]: [number, number]): P => {
    const [x, y] = outline(a, inset), [bx] = outline(a, 0.085);
    return [x, y, lerp(SILL, belt(bx) + 0.012, f)];
  };
  const inArch = (p: P) => Math.hypot(fromAxle(p[0]), p[2] - WHEEL_Z) < ARCH - 1e-6 && p[1] > 0.6 + WIDER;
  function toArch(p: P): P { // slide points inside a wheel arch straight up to its edge, so columns never cross
    return inArch(p) ? [p[0], p[1], WHEEL_Z + Math.sqrt(ARCH ** 2 - fromAxle(p[0]) ** 2)] : p;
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
    const d = F.doors.find(d => x > d.back + GAP && x < d.front - GAP); return d && d.id + lr;
  }
  grid(wrap.map(archColumn), (i, j, _mid, side) => {
    const corners = [wrap[i][j], wrap[i + 1][j], wrap[i][j + 1], wrap[i + 1][j + 1]];
    if (corners.every(inArch)) return null;
    const free = corners.filter(c => !inArch(c));
    if (free.length < 4 && free.every(c => c[2] < WHEEL_Z)) return null; // beside the arch, below the axle
    const x = (corners[0][0] + corners[1][0]) / 2, y = (corners[0][1] + corners[1][1]) / 2, f = (rowsF[j][0] + rowsF[j + 1][0]) / 2, a = (columns[i] + columns[i + 1]) / 2;
    const onSide = y > HALF_WIDTH - 0.08, door = onSide && f > 0.07 ? doorAt(x, side) : undefined;
    if (onSide && f > 0.06 && f < 0.99 && SEAMS.some(s => Math.abs(x - s) < GAP * 1.5)) return { kind: 'seam' };
    if (a > atX(BUMPER_X)) { // nose
      const seam = (f > SPLIT && f < SPLIT + 0.012) || (f < SPLIT && a < atX(BUMPER_X) + 0.007);
      if (seam) return { kind: 'seam' };
      if (f < SPLIT) return { kind: (f > LOOK.intake.low && a > noseY(LOOK.intake.y)) || f < LOOK.cladding ? 'trim' : 'paint', part: 'frontBumper' };
      const { lamp, grille } = LOOK;
      if (f > lamp.low && f < lamp.high && a > atX(LAMP_X) && a < noseY(lamp.y)) return { kind: 'lamp' };
      if (grille && f > grille.low && f < grille.high && a > noseY(grille.y)) return { kind: 'trim' };
    }
    if (a < atX(-BUMPER_X)) { // tail
      if ((f > SPLIT && f < SPLIT + 0.012) || (f < SPLIT && a > atX(-BUMPER_X) - 0.007)) return { kind: 'seam' };
      if (f > LOOK.tail.low && f < LOOK.tail.high && a > tailY(LOOK.tail.y) && a < atX(-LOOK.tail.x)) return { kind: 'tail' };
      if (f < SPLIT) return { kind: f > PLATE[0] && f < PLATE[1] && a < tailY(0.26) ? 'plate' : f < Math.max(0.17, LOOK.cladding) ? 'trim' : 'paint', part: 'rearBumper' };
      if (TAILGATE && a < tailY(GATE_Y)) return a > tailY(GATE_Y - 0.007) ? { kind: 'seam' } : { kind: 'paint', part: 'trunk' };
    }
    if (door) return { kind: f < LOOK.cladding ? 'trim' : 'paint', part: door };
    return { kind: f < LOOK.cladding ? 'trim' : 'paint' };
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
  const HOOD = F.hood, TRUNK = F.lid.range, LIDS = TAILGATE ? HOOD : [...HOOD, ...TRUNK], { front: SCREEN, back: BACK } = SCREEN_BASE;
  const us = withKeys(range(0, 1, 16), [0.9, 0.908], 0.02), TAIL_IN = BED ? 0.055 - deckEnd : 0, WALL = 1 - (BED?.wall ?? 0) / (HALF_WIDTH - 0.085); // TAIL_IN: the inner face of a pickup's tailgate; WALL: that of the bed's sides, as a share of the width
  fill(deckEdge, withKeys([...range(-deckEnd, BACK + 0.02, GATE ? 3 : 14), ...range(BACK + 0.12, SCREEN - 0.07, 14), ...SEAMS.slice(1, LAST), SEAMS[LAST] + GAP, F.firewall - 0.25, BACK + 0.3, ...range(SCREEN, deckEnd, 26), ...(BED ? [...range(TAIL_IN, BED.from, 16), TAIL_IN - 0.007] : [])], LIDS.flatMap(x => [x - GAP, x + GAP]), 0.015),
    (x, u) => belt(x) + 0.012 + 0.03 * (BED && x < BACK ? 0 : 1 - u * u) * Math.min(1, (deckEnd - Math.abs(x)) / 0.3),
    (x, u, side) => {
      if (BED && x < BACK) { // the upper edge of the bed and of its tailgate
        if (x > TAIL_IN && x < BED.from && u < WALL) return null;
        if (x < TAIL_IN && u < WALL) return x > TAIL_IN - 0.007 ? { kind: 'trim', part: 'trunk' } : { kind: 'paint', part: 'trunk' };
        return { kind: x < BED.from && u > WALL && u < 0.985 ? 'trim' : 'paint' };
      }
      if (x > BACK && x < SCREEN - 0.02) { // dashboard, rear shelf, and the ledge along the top of each door
        const door = u > 0.908 ? doorAt(x, side) : undefined;
        return door ? { kind: 'interior', part: door } : u > 0.9 || x > F.firewall - 0.25 || x < BACK + 0.3 ? { kind: 'interior' } : null;
      }
      const seam = LIDS.some(s => Math.abs(x - s) < GAP * 1.2) && u < 0.908;
      const edge = u > 0.9 && u < 0.908 && ((x > HOOD[0] && x < HOOD[1]) || (GATE ? x < BACK : x > TRUNK[0] && x < TRUNK[1]));
      if (seam || edge) return { kind: 'seam' };
      return { kind: 'paint', part: u > 0.9 ? 'body' : x > HOOD[0] && x < HOOD[1] ? 'hood' : (GATE ? x < BACK : x > TRUNK[0] && x < TRUNK[1]) ? 'trunk' : 'body' };
    }, BED ? withKeys(us, [WALL, 0.985], 0.02) : us);

  // ---- windows and roof
  function rounded(front: number, back: number, hw: number): { p: XY; n: XY; at: string; t: number }[] {
    const R = 0.11, out: { p: XY; n: XY; at: string; t: number }[] = [];
    for (const t of withKeys(range(0, 1, 10), [0.94], 0.04)) out.push({ p: [back, t * (hw - R)], n: [-1, 0], at: 'back', t });
    for (const t of range(0, 1, 6).slice(1)) { const a = Math.PI - t * Math.PI / 2; out.push({ p: [back + R + R * Math.cos(a), hw - R + R * Math.sin(a)], n: [Math.cos(a), Math.sin(a)], at: 'corner', t }); }
    for (const t of withKeys(range(0, 1, 28), F.panes.flatMap(p => [p.from, p.to]), 0.02).slice(1)) out.push({ p: [lerp(back + R, front - R, t), hw], n: [0, 1], at: 'side', t });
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
    const pane = a.at === 'side' ? F.panes.find(p => t > p.from && t < p.to) : undefined, lid = GATE ? 'trunk' : undefined;
    if (h > 0.06 && h < 0.91) {
      if (a.at === 'front' && t > 0.06) return { kind: 'glass', pane: 'windscreen' };
      if (a.at === 'back' && t < 0.94) return { kind: 'glass', pane: 'rearWindow', part: lid };
      if (pane) return { kind: 'glass', pane: pane.pane + lr, part: pane.part && pane.part + lr };
      if (a.at === 'side' && t > F.panes[0].to - 0.01 && t < F.panes[F.panes.length - 1].from + 0.01) return { kind: 'trim' };
    }
    if (h < 0.06 && pane?.part) return { kind: 'paint', part: pane.part + lr };
    if (GATE && a.at === 'back' && h < 0.96) return { kind: 'paint', part: 'trunk' };
    return { kind: 'paint' };
  });
  fill(high.map(o => o.p), range(ROOF.back, ROOF.front, 20), (x, u) => {
    const e = Math.min(x - ROOF.back, ROOF.front - x);
    return roofEdge + LOOK.crown * (1 - u ** 4) * Math.min(1, Math.max(0, e) / 0.2) ** 0.7;
  }, () => ({ kind: 'paint' }), range(0, 1, 12));

  // ---- what shows through gaps: wheel wells, floor, a bulkhead behind the bumper, seats
  for (const axle of F.axles) {
    const angles = range(-0.12, Math.PI + 0.12, 20), ring = angles.map(a => [axle + ARCH * Math.cos(a), WHEEL_Z + ARCH * Math.sin(a)]);
    grid(ring.map(([x, z]) => [0.8, 0.7, 0.59, 0.48].map(y => [x, y + WIDER, Math.max(z, SILL)] as P)), () => ({ kind: 'liner' }));
    grid(range(-1, 1, 6).map(u => range(0, 1, 5).map(v => [axle + u * ARCH, 0.48 + WIDER, lerp(SILL, WHEEL_Z + ARCH * Math.sqrt(1 - u * u * 0.999), v)] as P)), () => ({ kind: 'liner' }));
  }
  grid(range(0.12 - HALF_LENGTH, HALF_LENGTH - 0.3, 40).map(x => range(0, 1, 8).map(u => [x, u * Math.min(0.79 + WIDER, outline(atX(x), 0.1)[1]), SILL + 0.012] as P)),
    (_i, _j, m) => (Math.abs(m[1]) > 0.46 + WIDER && Math.abs(fromAxle(m[0])) < ARCH ? null : { kind: 'liner' }));
  grid(range(0, 0.76 + WIDER, 8).map(y => range(SILL, up(0.68), 6).map(z => [HALF_LENGTH - 0.32, y, z] as P)), () => ({ kind: 'liner' }));
  const FLOOR = SILL + 0.02;
  /** Furniture: placed as in the sedan, stretched to this cabin. */
  const inside = (z: number) => FLOOR + (z - 0.2) * (ROOF.z - FLOOR) / 1.18, box = solid;
  const seat = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, lean = 0) => box(inner(x0), inner(x1), y0, y1, inside(z0), inside(z1), lean);
  seat(-0.24, 0.3, 0.14, 0.56, 0.3, 0.46); seat(-0.24, -0.12, 0.14, 0.56, 0.46, 1.12, -0.22); seat(-0.39, -0.31, 0.25, 0.45, 1.12, 1.25); // front seats
  if (F.doors.length > 1) {
    if (!RALLY) { seat(-1.06, -0.6, 0, 0.62, 0.3, 0.46); seat(-1.06, -0.94, 0, 0.62, 0.46, 1.08, -0.15); } // rear bench
    const x = F.doors[0].back; box(x - 0.05, x + 0.05, 0.71 + WIDER, 0.79 + WIDER, FLOOR, belt(x)); // post between the doors
  }
  box(F.firewall - 0.25, F.firewall - 0.01, 0, 0.7 + WIDER, inside(0.62), belt(0.6)); // dashboard

  // Bulkheads in front of and behind the cabin, then what sits under the hood and trunk lid and behind the bumpers.
  const wall = (x: number, y: number, z0: number, z1: number, kind = 'liner') =>
    grid(range(0, y, 6).map(v => range(z0, z1, 6).map(z => [x, v, z] as P)), () => ({ kind }));
  wall(SCREEN - 0.02, 0.74 + WIDER, FLOOR, belt(SCREEN - 0.02) - 0.01); wall(BEHIND, 0.74 + WIDER, FLOOR, belt(BEHIND) - 0.01); wall(0.32 - HALF_LENGTH, 0.7 + WIDER, FLOOR, BED ? BED.floor - 0.03 : up(0.62));
  const [E0, E1] = F.engine.x, [Z0, Z1] = F.engine.z;
  box(E0 - 0.02, E1 + 0.02, 0, 0.32, Z0 - 0.02, Z1 + 0.02, 0, 'metal', 'engine'); box(E0 + 0.04, E1 - 0.04, 0.06, 0.2, Z1 + 0.02, Z1 + 0.07, 0, 'plastic', 'engine'); box(E1 + 0.04, E1 + 0.09, 0, 0.42, Z0 - 0.04, Z1, 0, 'plastic'); // engine, its cover, radiator
  if (!BED) grid(range(0.34 - HALF_LENGTH, along(-1.2), 5).map(x => range(0, 0.7 + WIDER, 6).map(y => [x, y, up(0.5)] as P)), () => ({ kind: 'interior' })); // trunk floor
  else { // the bed: a lined tub with ribs along its floor, housings over the wheels, rails to tie things to, and the inside of the tailgate
    const X = range(TAIL_IN, BED.from, 16), side = HALF_WIDTH - 0.085 - BED.wall, low = BED.floor, [w0, w1] = [F.axles[1] - ARCH - 0.02, F.axles[1] + ARCH + 0.02], In = side - 0.2, lid = Math.min(belt(F.axles[1]) - 0.06, WHEEL_Z + ARCH + 0.03);
    const y = (x: number) => Math.min(side, WALL * (outline(atX(x), 0.085)[1])), lined = (part?: string) => () => ({ kind: 'plastic', part });
    grid(X.map(x => [[y(x), belt(x) + 0.012], [y(x) - 0.004, belt(x) - 0.03], [y(x) - 0.012, low + 0.05], [y(x) - 0.05, low]].map(([a, z]) => [x, a, z] as P)), lined(), true, true);
    grid(X.map(x => range(0, 1, 8).map(t => [x, t * (y(x) - 0.05), low] as P)), lined());
    grid(range(0, side, 8).map(a => range(low, belt(BED.from) + 0.012, 3).map(z => [BED.from, a, z] as P)), lined()); // the wall behind the cab
    grid(range(0, y(TAIL_IN + 0.01), 8).map(a => range(low + 0.005, belt(TAIL_IN) + 0.012, 4).map(z => [TAIL_IN, a, z] as P)), lined('trunk'));
    for (let k = 0; k < 6; k++) box(TAIL_IN + 0.03, BED.from - 0.02, 0.06 + k * 0.095, 0.095 + k * 0.095, low, low + 0.012, 0, 'plastic');
    grid([[w0, low], [w0 + 0.03, lid - 0.03], [w0 + 0.08, lid], [w1 - 0.08, lid], [w1 - 0.03, lid - 0.03], [w1, low]].map(([x, z]) => [[In, z], [side + 0.01, z]].map(([a, b]) => [x, a, b] as P)), lined()); // housings
    grid([[w0, low], [w0 + 0.03, lid - 0.03], [w0 + 0.08, lid], [w1 - 0.08, lid], [w1 - 0.03, lid - 0.03], [w1, low]].map(([x, z]) => [[x, In, z], [x, In, low]] as P[]), lined());
    for (const x of [BED.from - 0.25, TAIL_IN + 0.3]) box(x - 0.03, x + 0.03, y(x) - 0.03, y(x) - 0.004, belt(x) - 0.13, belt(x) - 0.1, 0, 'metal'); // eyes
  }
  for (const x of [HALF_LENGTH - 0.31, 0.23 - HALF_LENGTH]) box(x, x + 0.08, 0, 0.55 + WIDER, up(0.34), up(0.46), 0, 'metal'); // crash bars
  if (!SEDAN) { // what stands out
    const d = F.doors[0], x = d.front - 0.16, y = HALF_WIDTH - 0.05, z = belt(x);
    for (const s of ['L', 'R'] as const) { // door mirrors; `box` makes both sides, so each is cut in half here
      const flip = s === 'L' ? 1 : -1, part = d.id + s;
      for (const [a, b, c, e, f, g] of [[x, x + 0.1, y - 0.03, y + 0.14, z + 0.045, z + 0.17], [x + 0.02, x + 0.08, y - 0.08, y, z + 0.02, z + 0.08]]) shell([a, b, c, e, f, g], flip, part);
    }
    if (F.id === 'limo') box(F.axles[1] + ARCH + 0.04, F.axles[0] - ARCH - 0.06, 0, 0.68, SILL - 0.028, SILL + 0.004, 0, 'metal'); // tray of the battery
    if (F.id === 'suv') box(ROOF.back + 0.25, ROOF.front - 0.2, ROOF.halfWidth - 0.09, ROOF.halfWidth - 0.05, ROOF.z - 0.01, ROOF.z + 0.05, 0, 'plastic'); // roof rails
    if (GATE) grid([[[ROOF.back - 0.13, 0], [ROOF.back + 0.05, 0]], [[ROOF.back - 0.11, ROOF.halfWidth - 0.1], [ROOF.back + 0.05, ROOF.halfWidth - 0.08]]].map(r => [[r[0][0], r[0][1], ROOF.z - 0.055], [r[0][0], r[0][1], ROOF.z - 0.03], [r[1][0], r[1][1], ROOF.z + 0.012]] as P[]), () => ({ kind: 'paint', part: 'trunk' })); // spoiler above the rear window
  }
  if (F.id === 'muscle') { // air for the engine, a lip on the tail, and two fat pipes
    const Z = (x: number) => belt(x) + 0.03, rise = [[0.84, 0], [0.93, 0.05], [1.2, 0.085], [1.5, 0.085], [1.56, 0.075]];
    grid(rise.map(([x, h]) => [[0, 1], [0.16, 1], [0.235, 0.72], [0.27, -0.2]].map(([y, k]) => [x, y, Z(x) + h * k] as P)), () => ({ kind: 'plastic', part: 'hood' }));
    grid([[1.56, 0], [1.555, 0.23]].map(([x, y]) => [Z(1.56) - 0.01, Z(1.56) + 0.07].map(z => [x, y, z] as P)), () => ({ kind: 'liner', part: 'hood' }));
    grid([[-2.2, 0.03], [-2.29, 0.06], [-2.33, 0.055], [-2.33, 0.0]].map(([x, h]) => [0, 0.4, 0.66, 0.7].map((y, k) => [x + k * k * 0.006, y, belt(-2.25) + 0.012 + h * (k > 2 ? 0.2 : 1)] as P)), () => ({ kind: 'plastic', part: 'trunk' }));
    for (const y of [0.43, 0.54]) tube(0.043, 0.036, -HALF_LENGTH - 0.03, -HALF_LENGTH + 0.3, y, SILL + 0.08, 'metal', 'body');
  }
  if (F.id === 'van') for (const q of [0, 1, 2]) box(-1.9 + q * 1.1, -1.86 + q * 1.1, 0, ROOF.halfWidth - 0.05, ROOF.z + 0.075, ROOF.z + 0.1, 0, 'metal'); // three bars for what is too long to go inside
  if (F.id === 'van') box(-1.95, 0.4, ROOF.halfWidth - 0.09, ROOF.halfWidth - 0.05, ROOF.z - 0.02, ROOF.z + 0.075, 0, 'plastic');
  if (F.id === 'towtruck') { // a frame behind the cab, the winch, the boom with its strut, and lights on the roof
    const { foot, tip, low } = TOWER, beam = (a: XY, b: XY, y: number, half: number, wide: number, kind: string) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: XY = [-(b[1] - a[1]) / l * half, (b[0] - a[0]) / l * half];
      const ring = (p: XY): P[] => [[p[0] + n[0], y - wide, p[1] + n[1]], [p[0] + n[0], y + wide, p[1] + n[1]], [p[0] - n[0], y + wide, p[1] - n[1]], [p[0] - n[0], y - wide, p[1] - n[1]], [p[0] + n[0], y - wide, p[1] + n[1]]]; grid([ring(a), ring(b)], () => ({ kind })); grid([a, b].map(p => { const r = ring(p); return [r[0], r[1]]; }), () => ({ kind })); for (const p of [a, b]) { const r = ring(p); grid([[r[0], r[1]], [r[3], r[2]]], () => ({ kind })); } };
    for (const y of [0.24, 0.62]) beam([foot[0] + 0.02, low], [foot[0] + 0.02, ROOF.z + 0.02], y, 0.035, 0.035, 'plastic'); box(foot[0] - 0.02, foot[0] + 0.06, 0, 0.66, ROOF.z - 0.01, ROOF.z + 0.05, 0, 'plastic'); // the frame that shields the cab
    beam(foot, tip, 0.13, 0.055, 0.04, 'metal'); beam([foot[0] - 0.02, low + 0.05], [(foot[0] + tip[0]) / 2 - 0.1, (foot[1] + tip[1]) / 2 - 0.05], 0.13, 0.03, 0.03, 'plastic'); box(tip[0] - 0.05, tip[0] + 0.05, 0, 0.17, tip[1] - 0.07, tip[1] + 0.07, 0, 'metal'); // the boom, what lifts it, and the pulley at its end
    box(foot[0] - 0.42, foot[0] - 0.12, 0, 0.3, low, low + 0.07, 0, 'metal'); grid(range(0, 2 * Math.PI, 12).map(a => [0, 0.2].map(y => [foot[0] - 0.27 + 0.1 * Math.cos(a), y, low + 0.17 + 0.1 * Math.sin(a)] as P)), () => ({ kind: 'liner' })); box(foot[0] - 0.38, foot[0] - 0.16, 0.2, 0.25, low, low + 0.29, 0, 'metal'); // the winch
    for (const x of [-1.05, -1.9]) box(x - 0.28, x + 0.28, 0.62, 0.8, low, low + 0.27, 0, 'plastic'); // boxes for tools
    box(tip[0] + 0.05, 0.1 - HALF_LENGTH, 0, 0.05, 0.36, 0.43, 0, 'metal'); box(tip[0] - 0.03, tip[0] + 0.07, 0, 0.62, 0.36, 0.43, 0, 'metal'); // the bar that carries the wheels of the other car
    const X = ROOF.front - 0.28, Z = ROOF.z + 0.045; box(X - 0.12, X + 0.12, 0, 0.56, Z - 0.02, Z + 0.025, 0, 'plastic'); for (const y of [0.12, 0.42]) box(X - 0.1, X + 0.1, y - 0.1, y + 0.13, Z + 0.025, Z + 0.12, 0, 'lamp');
  }
  if (RALLY) {
    const B = ROOF.back, Z = ROOF.z, black = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, part?: string, lean = 0) => box(x0, x1, y0, y1, z0, z1, lean, 'plastic', part);
    black(B - 0.27, B - 0.02, 0, 0.64, Z + 0.15, Z + 0.172, 'trunk'); black(B - 0.31, B - 0.27, 0, 0.64, Z + 0.152, Z + 0.2, 'trunk');   // the wing with its lip,
    black(B - 0.33, B + 0.02, 0.64, 0.655, Z - 0.0, Z + 0.24, 'trunk'); black(B - 0.17, B + 0.0, 0.4, 0.418, Z - 0.05, Z + 0.15, 'trunk'); // its end plates and its feet
    black(-0.46, -0.12, 0, 0.13, Z + 0.0, Z + 0.105, undefined, -0.25);                                                                  // air for the crew
    for (const axle of F.axles) {                                                                                                        // edges of the arches, and flaps that catch the stones
      const lip = range(-0.02, Math.PI + 0.02, 22).map(a => [axle + Math.cos(a), WHEEL_Z + Math.sin(a), a]);
      grid(lip.map(([, , a]) => [[ARCH - 0.004, -0.05], [ARCH - 0.004, 0.016], [ARCH + 0.012, 0.02], [ARCH + 0.05, 0.012], [ARCH + 0.055, -0.03]].map(([r, o]): P => {
        const x = axle + r * Math.cos(a); return [x, F.halfWidthAt(x) + o, WHEEL_Z + r * Math.sin(a)]; })), () => ({ kind: 'plastic' }));
      black(axle - ARCH - 0.012, axle - ARCH, 0.62 + WIDER, F.halfWidthAt(axle - ARCH) - 0.02, 0.16, SILL + 0.05);
    }
    box(HALF_LENGTH - 0.62, HALF_LENGTH - 0.12, 0, 0.42, SILL - 0.012, SILL + 0.006, 0.8, 'metal'); // plate under the engine
    tube(0.045, 0.036, -HALF_LENGTH - 0.03, -HALF_LENGTH + 0.3, 0.42, SILL + 0.06, 'metal', 'body');
    for (const y of [0.13, 0.36]) { // four more lamps on the hood, each a housing with the reflector that rally-textures.py paints for them
      const x = 1.8 - y * y * 0.35, z = belt(x) + 0.1;
      tube(0.092, 0.092, x - 0.075, x, y, z, 'plastic', 'hood'); tube(0.092, 0.002, x - 0.11, x - 0.075, y, z, 'plastic', 'hood');
      grid(range(0, 2 * Math.PI, 20).map(a => [0, 0.45, 0.86].map((r, k): P => [x - 0.004 + [0.012, 0.009, 0][k], y + 0.1 * r * Math.cos(a), z + 0.1 * r * Math.sin(a)])), () => ({ kind: 'lamp', part: 'hood' }));
      grid(range(0, 2 * Math.PI, 20).map(a => [0.084, 0.092].map((r): P => [x, y + r * Math.cos(a), z + r * Math.sin(a)])), () => ({ kind: 'plastic', part: 'hood' }));
    }
    black(1.68, 1.72, 0, 0.42, belt(1.7) + 0.0, belt(1.7) + 0.06, 'hood');
  }
  /** Round, along the car, one on each side. */
  function tube(r0: number, r1: number, x0: number, x1: number, y: number, z: number, kind: string, part: string) {
    grid(range(0, 2 * Math.PI, 18).map(a => ([[x0, r1], [x1, r0]] as const).map(([x, r]): P => [x, y + r * Math.cos(a), z + r * Math.sin(a)])), () => ({ kind, part }));
  }
  /** A block on one side of the car only. */
  function shell([x0, x1, y0, y1, z0, z1]: number[], side: number, part: string) {
    const c = (x: number, y: number, z: number): P => [x, y * side, z], X = [x0, x1], Y = [y0, y1], Z = [z0, z1];
    const face = (q: P[]) => grid([[q[0], q[1]], [q[3], q[2]]], () => ({ kind: 'plastic', part }), false);
    for (const x of X) face([c(x, y0, z0), c(x, y1, z0), c(x, y1, z1), c(x, y0, z1)]);
    for (const y of Y) face([c(x0, y, z0), c(x1, y, z0), c(x1, y, z1), c(x0, y, z1)]);
    for (const z of Z) face([c(x0, y0, z), c(x1, y0, z), c(x1, y1, z), c(x0, y1, z)]);
  }

  // Inside of the doors: a card a little further in, closed off around the edge so a door looks solid when it opens.
  for (const [x0, x1, name] of F.doors.map(d => [d.back + GAP, d.front - GAP, d.id] as const)) {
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
  type Place = { px: number; at: XY; a: number; b: number; from: XY; flip?: boolean };   // pixels per metre, corner on the picture, axes, corner in metres
  const VIEWS: Record<View, Place> = SEDAN ? {
    side: { px: 455, at: [12, 12], a: 0, b: 2, from: [-2.21, 0.16] }, top: { px: 455, at: [12, 594], a: 0, b: 1, from: [-2.21, 0] },
    front: { px: 455, at: [12, 1026], a: 1, b: 2, from: [0, 0.16] }, rear: { px: 455, at: [440, 1026], a: 1, b: 2, from: [0, 0.16] },
    lamp: { px: 1500, at: [872, 1026], a: 1, b: 2, from: [0.43, 0.54] }, tail: { px: 1500, at: [1310, 1026], a: 1, b: 2, from: [0.44, 0.68] },
    plate: { px: 1000, at: [872, 1320], a: 1, b: 2, from: [0.262, 0.453], flip: true },
  } : layout();
  /** Where the views go on the picture for a car of another size. */
  function layout(): Record<View, Place> {
    const low = SILL - 0.02, end = -HALF_LENGTH - 0.01, tall = ROOF.z + 0.05 - low, half = HALF_WIDTH + 0.01;
    const steep = TAILGATE; // the rear view then reaches up to the roof and needs that much height
    const px = Math.floor(Math.min(2024 / (2 * HALF_LENGTH + 0.02), 850 / 2, steep ? 1480 / (2 * tall + half) : 1012 / (tall + half))), top = Math.ceil(24 + tall * px), row = Math.max(steep ? 0 : 1026, Math.ceil(top + 12 + half * px));
    const close = (kind: string, x: number): Place => { // never the lights on the roof of the tow truck
      // the lamps get as many pixels as there is room for
      const m = meshes.get(kind + '|body|')!, own = m.pos.filter((_, i) => m.pos[i - i % 3 + 2] < ROOF.z), ys = own.filter((_, i) => i % 3 === 1).map(Math.abs), zs = own.filter((_, i) => i % 3 === 2), from: XY = [Math.min(...ys) - 0.01, Math.min(...zs) - 0.01];
      return { px: Math.floor(Math.min(1500, 420 / (Math.max(...ys) + 0.01 - from[0]), 280 / (Math.max(...zs) + 0.01 - from[1]))), at: [x, row], a: 1, b: 2, from };
    };
    const plate = meshes.get('plate|rearBumper|')!.pos.filter((_, i) => i % 3 === 2);
    return {
      side: { px, at: [12, 12], a: 0, b: 2, from: [end, low] }, top: { px, at: [12, top], a: 0, b: 1, from: [end, 0] },
      front: { px, at: [12, row], a: 1, b: 2, from: [0, low] }, rear: { px, at: [440, row], a: 1, b: 2, from: [0, low] },
      lamp: close('lamp', 872), tail: close('tail', 1310), plate: { px: 1000, at: [872, row + 294], a: 1, b: 2, from: [0.262, Math.min(...plate) - 0.007], flip: true },
    };
  }
  const uvOf = (p: P, view: View): XY => {
    const { px, at, a, b, from, flip } = VIEWS[view], u = flip ? from[0] - p[a] : Math.abs(p[a] - (a ? 0 : from[0])) - (a ? from[0] : 0);
    return [(at[0] + u * px) / SHEET[0], 1 - (at[1] + (p[b] < 0 && b === 1 ? -p[b] : p[b]) * px - from[1] * px) / SHEET[1]];
  };
  /** The lamps on the hood share one round reflector: right of the side view, where the picture is empty. */
  const spareLamp = (p: P): XY => { const y = Math.abs(p[1]), at = y < 0.245 ? 0.13 : 0.36, z = belt(1.8 - at * at * 0.35) + 0.1; return [(1860 + (y - at) / 0.1 * 120) / SHEET[0], 1 - (200 + (p[2] - z) / 0.1 * 120) / SHEET[1]]; };
  function unwrap(m: { kind: string; part?: string; pos: number[]; idx: number[] }) {
    const sheet = ['paint', 'trim', 'lamp', 'tail', 'plate'].includes(m.kind), pos: number[] = [], uv: number[] = [], seen = new Map<string, number>();
    let c: P[] = [], top = 0, view: View = 'side';
    const idx = m.idx.map((_, t) => {
      if (t % 3 === 0) { // once per triangle
        c = [0, 1, 2].map(k => { const v = m.idx[t - t % 3 + k] * 3; return m.pos.slice(v, v + 3) as P; }); const [u, w] = [1, 2].map(k => c[k].map((v, q) => v - c[0][q]));
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map(Math.abs), x = c[0][0] + c[1][0] + c[2][0]; top = n.indexOf(Math.max(...n));
        view = m.kind in VIEWS ? m.kind as View : BED && top === 0 && Math.abs(x / 3 - BACK) < 0.16 ? 'rear' : top === 2 && x > 0.9 - 3 * HALF_LENGTH && c[0][2] > F.levels[1] + 0.1 ? 'top' : top === 0 && Math.abs(x) > 3 * HALF_LENGTH - 1.2 ? (x > 0 ? 'front' : 'rear') : top === 2 && c[0][2] > F.levels[1] + 0.1 ? 'top' : 'side';
      }
      const p = c[t % 3], beacon = F.id === 'towtruck' && m.kind === 'lamp' && c[0][2] > ROOF.z, spare = m.kind === 'lamp' && m.part === 'hood' || beacon, key = `${m.idx[t]} ${sheet ? view : top}`;
      if (!seen.has(key)) {
        seen.set(key, pos.length / 3); pos.push(...p);
        uv.push(...(beacon ? uvOf([-2.1 + (p[0] - ROOF.front) * 0.2, 0.9, 1.6 + (p[2] - ROOF.z) * 0.2], 'side') : spare ? spareLamp(p) : sheet ? uvOf(p, view) : [p[top === 0 ? 1 : 0] / TILE, p[top === 2 ? 1 : 2] / TILE]).map(v => Math.round(v * 1e4) / 1e4));
      }
      return seen.get(key)!;
    });
    return { pos, idx, uv };
  }
  return [...meshes.values()].map(m => ({ kind: m.kind, part: m.part, pane: m.pane, ...(m.kind === 'glass' ? { pos: m.pos, idx: m.idx } : unwrap(m)) })) as BodyMesh[];
}
