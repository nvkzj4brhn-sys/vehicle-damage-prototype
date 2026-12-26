// The bodies of the two that are no ordinary cars: the dune buggy and the racing prototype. Both hang on the structure of car.ts,
// and have their pictures on one small sheet (tools/special-textures.py).
import type { BodyMesh } from '../skin.ts';
import { formOf, wheelOf, type Form } from './forms.ts';
import { collect, lerp, range, withKeys, type P, type Tag } from './mesh.ts';

type Tools = ReturnType<typeof collect>;
export const SPECIAL = ['buggy', 'proto'];
export const specialBody = (id: string): BodyMesh[] => (id === 'buggy' ? buggy(formOf(id)) : proto(formOf(id)));

/** A bent tube from point to point, one on each side unless it lies in the middle. */
function tube(g: Tools, r: number, points: P[], kind: string, part = 'body', n = 8) {
  const mirrored = points.some(p => Math.abs(p[1]) > 1e-6) && !points.some(p => p[1] < 0), rows = range(0, 2 * Math.PI, n).map(a => points.map((p, i): P => {
    const q = points[Math.min(points.length - 1, i + 1)], o = points[Math.max(0, i - 1)], d = q.map((v, k) => v - o[k]), l = Math.hypot(...d), u = d.map(v => v / l), t = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const c = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], m = Math.hypot(...c), v = c.map(q => q / m), w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    return p.map((x, k) => x + r * (Math.cos(a) * v[k] + Math.sin(a) * w[k])) as P;
  }));
  g.grid(rows, () => ({ kind, part }), mirrored);
}
/** A round lamp that looks ahead (or behind): its housing and its glass. */
function lamp(g: Tools, r: number, x: number, y: number, z: number, part: string, kind = 'lamp', way = 1) {
  const ring = range(0, 2 * Math.PI, 16), at = (dx: number, q: number, a: number): P => [x + way * dx, y + q * Math.cos(a), z + q * Math.sin(a)];
  g.grid(ring.map(a => [at(-0.09, r * 0.35, a), at(-0.06, r * 0.85, a), at(0, r, a), at(0.004, r * 0.9, a)]), () => ({ kind: 'metal', part }));
  g.grid(ring.map(a => [at(0.012, 0, a), at(0.009, r * 0.5, a), at(0.002, r * 0.91, a)]), () => ({ kind, part }));
}

/** A line along the body: a share of half its width there, or the distance from the middle, m. */
type Line = number | ((x: number) => number);
/** A body as one skin over its outline: up the side, over the edge and across to the middle. `us`: its lines from the outside in, one along every edge between two materials. */
function shell(g: Tools, F: Form, o: { xs: number[]; us: Line[]; half(x: number): number; low(x: number): number; top(x: number, y: number): number; round: number; tag(x: number, y: number, z: number, side: 1 | -1, on: 'side' | 'top'): Tag | null }) {
  const fs = [0, 0.06, 0.2, 0.36, 0.52, 0.68, 0.84, 0.94, 1];
  const arch = (x: number) => { const front = x > 0, a = F.axles[front ? 0 : 1], w = wheelOf(F, front ? 1 : -1), d = x - a; return Math.abs(d) < w.arch ? w.radius + Math.sqrt(w.arch ** 2 - d * d) : 0; };
  const edgeOf = (x: number, y: number, w: number) => { const d = Math.max(0, y - (w - o.round)) / o.round; return o.round * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, d) ** 2))); };
  const rows = o.xs.map(x => {
    const w = Math.max(0.02, o.half(x)), high = o.top(x, w) - o.round, low = o.low(x), open = arch(x);
    const side = fs.map((f): P => { const z = lerp(low, high, f); return [x, w - 0.02 * Math.max(0, 1 - f * 5), Math.min(high, Math.max(z, w > 0.6 ? open : 0))]; });
    let last = 1; const n = o.us.length;
    return [...side, ...o.us.slice(1).map((u, i): P => { last = Math.max(0, Math.min(last - 0.002, typeof u === 'number' ? u : Math.max(0.002 * (n - i), u(x) / w))); return [x, last * w, o.top(x, last * w) - edgeOf(x, last * w, w)]; })];
  });
  g.grid(rows, (i, j, m, side) => {
    const x = m[0], on = j < fs.length - 1 ? 'side' : 'top';
    if (on === 'side' && arch(x) && Math.abs(m[1]) > 0.6 && m[2] <= arch(x) + 1e-4) return null;
    return o.tag(x, Math.abs(m[1]), m[2], side, on);
  });
}
/** Places along the car, close together toward both ends, where the outline turns in. */
const along = (L: number, keys: number[], n = 74) => withKeys(range(Math.PI, 0, n).map(t => { const c = Math.cos(t); return L * Math.sign(c) * Math.abs(c) ** 0.55; }), keys, 0.012);

/** Behind every wheel: the inside of the fender. */
function wells(g: Tools, F: Form, inner: number) {
  for (const e of [1, -1]) {
    const axle = F.axles[e > 0 ? 0 : 1], { radius, arch } = wheelOf(F, e), out = F.halfWidth - 0.03;
    g.grid(range(-0.1, Math.PI + 0.1, 18).map(a => [out, lerp(out, inner, 0.5), inner].map(y => [axle + arch * Math.cos(a), y, Math.max(F.sill, radius + arch * Math.sin(a))] as P)), () => ({ kind: 'liner' }));
    g.grid(range(-1, 1, 8).map(u => range(0, 1, 5).map(v => [axle + u * arch, inner, lerp(F.sill, radius + arch * Math.sqrt(Math.max(0, 1 - u * u)), v)] as P)), () => ({ kind: 'liner' }));
  }
}

function buggy(F: Form): BodyMesh[] {
  const g = collect(0.75), { box, grid } = g, { belt, roof: R, halfLength: L } = F, SEAT = [-0.8, 0.44], TUB = F.special!.tub, OPEN = 0.46; // the hole one sits in, and the one the engine looks out of
  const bump = (x: number, at: number, wide: number) => Math.max(0, 1 - ((x - at) / wide) ** 2);
  /** Fenders stand out as rounded humps beside a valley. */
  const top = (x: number, y: number) => { const f = Math.max(bump(x, F.axles[0], 0.72), bump(x, F.axles[1], 0.8)), t = Math.exp(-(((y - 0.7) / 0.17) ** 2)), v = Math.exp(-(((y - 0.44) / 0.09) ** 2)); return belt(x) + 0.012 + 0.05 * f * t - 0.05 * f * v + 0.035 * Math.max(0, 1 - (y / 0.42) ** 2) * (x > 0.5 ? 1 : 0); };
  const half = (x: number) => F.halfWidthAt(x) * (1 - 0.09 * Math.max(0, 1 - ((x + 0.02) / 0.5) ** 2)), keys = [...SEAT, F.hood[0] - 0.004, F.hood[0] + 0.004, F.hood[1] - 0.004, F.hood[1] + 0.004, F.lid.range[0], F.lid.range[1]];
  shell(g, F, { xs: along(L - 0.06, keys), us: [1, 0.985, 0.96, 0.93, 0.89, 0.85, 0.81, () => TUB, 0.7, 0.64, 0.58, () => OPEN, () => 0.44, 0.45, 0.4, 0.33, 0.25, 0.17, 0.08, 0], half, low: x => F.sill + 0.05 + 0.24 * Math.max(0, (Math.abs(x) - 1.35) / 0.5), top, round: 0.09, tag: (x, y, z, _s, on) => {
    if (on === 'side') return z < F.sill + 0.1 && Math.abs(x) < 0.8 ? { kind: 'plastic' } : { kind: 'paint' };
    if (x > SEAT[0] && x < SEAT[1] && y < TUB) return null;
    if (x < F.lid.range[0] && y < OPEN) return null;
    if (Math.abs(x - F.hood[0]) < 0.005 && y < 0.44) return { kind: 'seam' };
    if (x > F.hood[0] && x < F.hood[1] && y < 0.44) return { kind: 'paint', part: 'hood' };
    if (x > F.lid.range[0] && x < F.lid.range[1] && y < OPEN) return { kind: 'paint', part: 'trunk' };
    return { kind: 'paint' };
  } });
  wells(g, F, 0.5);
  // The tub: walls, a rolled edge around the hole, floor, and the wall to the engine.
  const [A, B] = SEAT, FLOOR = F.sill + 0.02, wall = (a: P, b: P, part = 'body') => grid(range(0, 1, 6).map(t => range(0, 1, 3).map(v => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(lerp(a[2], b[2], t), FLOOR, v)] as P)), () => ({ kind: 'plastic', part }));
  wall([A, TUB - 0.01, belt(A)], [B, TUB - 0.01, belt(B)]); wall([A, 0, belt(A)], [A, TUB - 0.01, belt(A)]); tube(g, 0.016, range(A + 0.02, B - 0.02, 8).map(x => [x, TUB, belt(x) + 0.018] as P), 'plastic');
  grid(range(-1.05, 1.5, 12).map(x => range(0, x > 0.85 || x < -0.85 ? 0.48 : 0.76, 4).map(y => [x, y, FLOOR - 0.005] as P)), () => ({ kind: 'metal' }));
  grid(range(0, 0.45, 3).map(y => range(0, 1, 3).map(t => [lerp(1.5, L - 0.12, t), y, lerp(FLOOR, 0.52, t)] as P)), () => ({ kind: 'metal' })); // plate under the nose
  // Nose and tail bars, and rails beside the tub that keep wheels apart.
  for (const [s, part] of [[1, 'frontBumper'], [-1, 'rearBumper']] as const) {
    const x = s * (L - 0.02), y = s > 0 ? 0.5 : 0.62;
    tube(g, 0.024, [[x - s * 0.02, 0, 0.62], [x, 0.18, 0.62], [x - s * 0.03, y - 0.1, 0.62], [x - s * 0.07, y, 0.58], [x - s * 0.07, y, 0.45], [x - s * 0.03, y - 0.1, 0.41], [x, 0.18, 0.41], [x - s * 0.02, 0, 0.41]], 'metal', part);
    tube(g, 0.017, [[x - s * 0.01, 0.2, 0.41], [x - s * 0.01, 0.2, 0.62]], 'metal', part); tube(g, 0.02, [[x - s * 0.03, 0.34, 0.5], [x - s * 0.3, 0.34, 0.5]], 'metal', part);
  }
  tube(g, 0.024, [[0.58, 0.72, 0.43], [0.52, 0.87, 0.43], [-0.52, 0.87, 0.43], [-0.6, 0.72, 0.43]], 'metal'); for (const x of [-0.3, 0.3]) tube(g, 0.018, [[x, 0.87, 0.43], [x, 0.7, 0.4]], 'metal');
  // The cage.
  const z = R.z - 0.03, w = R.halfWidth, hoop: P[] = [[R.back, w + 0.13, FLOOR + 0.2], [R.back, w + 0.13, 1.15], [R.back, w + 0.03, z - 0.1], [R.back, w - 0.08, z], [R.back, 0, z]], front: P[] = [[0.7, 0.66, belt(0.7)], [0.62, 0.65, 1.05], [R.front + 0.05, w + 0.01, z - 0.07], [R.front - 0.03, w - 0.08, z], [R.front - 0.03, 0, z + 0.005]];
  tube(g, 0.025, hoop, 'metal'); tube(g, 0.025, front, 'metal'); tube(g, 0.022, [[R.back, w - 0.02, z - 0.02], [(R.back + R.front) / 2, w - 0.02, z + 0.005], [R.front, w - 0.02, z - 0.02]], 'metal');
  tube(g, 0.018, [[R.back, w - 0.06, z], [R.front, 0.02, z]], 'metal'); tube(g, 0.022, [[R.back, w + 0.02, z - 0.1], [-1.3, 0.56, 1.02], [-1.72, 0.5, 0.86]], 'metal'); tube(g, 0.02, [[R.back, w + 0.13, 1.12], [R.back, 0, 1.12]], 'metal');
  tube(g, 0.018, [[R.back, w + 0.12, 0.98], [R.back, 0.02, z - 0.03]], 'metal'); tube(g, 0.018, [[R.back, w + 0.13, 1.05], [0.62, 0.66, 1.0]], 'metal'); // side bar at the elbow
  grid(range(R.back + 0.05, R.front - 0.06, 6).map(x => range(0, w - 0.06, 5).map(y => [x, y, z + 0.022 + 0.012 * (1 - (y / w) ** 2)] as P)), () => ({ kind: 'paint' })); // a thin roof
  for (const y of [0.13, 0.36]) lamp(g, 0.075, R.front + 0.05, y, z + 0.11, 'body'); tube(g, 0.012, [[R.front - 0.02, 0.45, z + 0.03], [R.front - 0.02, 0, z + 0.03]], 'metal');
  // Head and tail lamps on short stalks, the plate, mirrors, a flag on a long rod.
  lamp(g, 0.095, 1.52, 0.4, belt(1.45) + 0.08, 'body'); tube(g, 0.014, [[1.45, 0.4, belt(1.45) - 0.03], [1.45, 0.4, belt(1.45) + 0.05]], 'metal'); lamp(g, 0.05, -L + 0.09, 0.68, 0.78, 'body', 'tail', -1);
  grid([0, 0.26].map(y => [0.47, 0.58].map(q => [-L - 0.012, y, q] as P)), () => ({ kind: 'plate', part: 'rearBumper' })); box(0.42, 0.5, 0.74, 0.88, 1.06, 1.15, 0, 'plastic'); tube(g, 0.009, [[0.55, 0.65, 1.04], [0.48, 0.76, 1.08]], 'metal');
  tube(g, 0.006, [[-1.0, -0.5, 1.2], [-1.08, -0.5, 1.7], [-1.24, -0.5, 2.35]], 'plastic', 'body', 5);
  g.grid(range(0, 1, 3).map(t => [[-1.2 - 0.3 * t, -0.5 + 0.02 * Math.sin(t * 5), 2.33 - 0.03 * t], [-1.17 - 0.3 * t, -0.5 + 0.02 * Math.sin(t * 5), 2.16 + 0.05 * t]] as P[]), () => ({ kind: 'paint' }), false);
  // A flat four in the open: case, cylinders with fins, fan housing, carburettors, and pipes that turn up.
  const E = 'engine', [x0, x1] = F.engine.x, [z0, z1] = F.engine.z, xm = (x0 + x1) / 2;
  box(x0 - 0.06, x1 + 0.1, 0, 0.15, z0, z1 - 0.04, 0, 'metal', E); for (const x of [x0 + 0.08, x1 - 0.08]) { for (let k = 0; k < 6; k++) box(x - 0.075, x + 0.075, 0.16 + k * 0.024, 0.172 + k * 0.024, z0 + 0.03, z0 + 0.19, 0, 'metal', E); }
  box(x0 + 0.0, x1 - 0.0, 0.305, 0.38, z0 + 0.03, z0 + 0.18, 0, 'plastic', E); box(x0 - 0.02, x0 + 0.12, 0, 0.24, z1 - 0.06, z1 + 0.19, 0, 'plastic', E);
  { const ring = range(0, 2 * Math.PI, 20); grid(ring.map(a => [0.03, 0.12, 0.13].map((q, k) => [x0 - 0.03 - (k === 1 ? 0.012 : 0), q * Math.cos(a), z1 + 0.07 + q * Math.sin(a)] as P)), () => ({ kind: 'metal', part: E }), false); }
  tube(g, 0.045, [[xm + 0.02, 0.27, z1 - 0.06], [xm + 0.02, 0.27, z1 + 0.08]], 'metal', E); tube(g, 0.065, [[xm + 0.02, 0.27, z1 + 0.08], [xm + 0.02, 0.27, z1 + 0.17]], 'plastic', E, 12);
  for (const x of [x0 + 0.08, x1 - 0.08]) tube(g, 0.021, [[x, 0.34, z0 + 0.05], [x - 0.06, 0.38, z0 - 0.03], [x0 - 0.12, 0.3, z0 - 0.02], [-L + 0.06, 0.12, z0 + 0.06]], 'metal', E); tube(g, 0.045, [[-L + 0.08, 0.1, z0 + 0.05], [-L + 0.02, 0.1, z0 + 0.2], [-L - 0.0, 0.1, z1 + 0.28]], 'metal', E, 12);
  return finish(g, F);
}

function proto(F: Form): BodyMesh[] {
  const g = collect(0.45), { box, grid } = g, { belt, roof: R, base, halfLength: L, halfWidth: W } = F, rises = F.special!.rises!;
  const mix = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** The cabin as a drop: how high it stands over the deck along its middle, and how wide it is. */
  const spine = (x: number) => { if (x > base.front) return 0; const q = x > R.front - 0.1 ? 1 - ((x - R.front + 0.1) / (base.front - R.front + 0.1)) ** 1.55 : x < R.back ? 1 - 0.93 * mix(-x, -R.back, 2.25) ** 1.15 : 1; return Math.max(0, q) * (R.z + 0.012 - belt(x)) - (x < R.back ? 0 : 0.02 * ((x + 0.2) / 0.5) ** 2 * +(Math.abs(x + 0.2) < 0.5)); };
  const wide = (x: number) => (x > 0 ? lerp(0.5, 0.44, mix(x, 0.2, base.front)) : lerp(0.5, 0.16, mix(-x, 0.3, 2.2)));
  const drop = (x: number, y: number) => { const h = spine(x), q = y / wide(x); return q >= 1 ? 0 : h * (1 - q ** 3.4) ** 0.62; };
  const top = (x: number, y: number) => belt(x) + rises(x, y) + drop(x, y) + 0.01 - 0.05 * mix(x, 1.0, 1.4) * mix(-Math.abs(y), -0.5, -0.2);
  const door = F.doors[0], half = (x: number) => F.halfWidthAt(x) * (1 - 0.055 * Math.max(0, 1 - ((x - 0.35) / 0.62) ** 2)), GAP = 0.004, seams = [door.front, door.back], lids = [F.hood[0], F.lid.range[1]];
  const NOSE = L - 0.2, TAIL = -L + 0.17, LOUVRES = range(-2.1, -1.62, 13);
  shell(g, F, {
    xs: along(L, [...seams, ...lids].flatMap(x => [x - GAP, x + GAP]).concat(NOSE, TAIL, 2.02, 2.26, 0.18, 0.14, R.back + 0.1, base.front, door.back + 0.02, door.back - 0.03, -0.55, -1.02, 0.9, 1.16, LOUVRES), 96), us: [1, 0.985, 0.96, 0.92, () => 0.86, () => 0.8, 0.76, 0.7, 0.65, () => 0.6, () => 0.56, () => 0.52, x => wide(x) * 1.005, x => wide(x) * 0.97, x => wide(x) * 0.93, x => wide(x) * 0.86, x => wide(x) * 0.75, x => wide(x) * 0.637, x => Math.min(0.3, wide(x) * 0.52), 0.26, 0.2, 0.13, 0.06, 0],
    half, low: x => F.sill + 0.02 + 0.07 * mix(x, 1.9, L) + 0.16 * mix(-x, 1.95, L), top, round: 0.05,
    tag: (x, y, z, s, on) => {
      const lr = s > 0 ? 'L' : 'R', seam = (at: number) => Math.abs(x - at) < GAP * 1.3, in1 = x < door.front && x > door.back;
      if (on === 'side') {
        if (x < TAIL && y < 0.88) return y > 0.6 && z > 0.42 ? { kind: 'tail' } : y < 0.6 ? { kind: 'plastic' } : { kind: 'paint' };
        if (seams.some(seam)) return { kind: 'seam' };
        if (x > NOSE) return y < 0.62 && z > 0.2 ? { kind: 'plastic', part: 'frontBumper' } : { kind: 'paint', part: 'frontBumper' };
        if (z < F.sill + 0.075) return { kind: 'carbon', part: in1 ? door.id + lr : 'body' };
        if (x > 0.9 && x < 1.16) return { kind: 'plastic' }; // air leaves the front fenders here
        return { kind: 'paint', part: in1 ? door.id + lr : 'body' };
      }
      const cabin = drop(x, y) > 0.012, tall = drop(x, y);
      if (seams.some(seam) && y > 0.4 && tall < 0.42) return { kind: 'seam' }; if (lids.some(seam)) return { kind: 'seam' };
      if (cabin && x > R.back + 0.1 && x < base.front && y < wide(x) * 0.97 && (x > 0.18 || y > wide(x) * 0.637)) {
        if (x > 0.18) return y < wide(x) * 0.86 || x > 0.62 ? { kind: 'glass', pane: 'windscreen' } : { kind: 'plastic' };
        if (x < 0.14 && x > door.back + 0.02) return { kind: 'glass', pane: 'front' + lr, part: door.id + lr };
        if (x < door.back - 0.03) return { kind: 'glass', pane: 'quarter' + lr };
      }
      if (x > 2.02 && x < 2.26 && y > 0.6 && y < 0.86) return { kind: 'lamp' };
      if (x > NOSE) return { kind: 'paint', part: 'frontBumper' };
      if (x > F.hood[0]) return { kind: 'paint', part: 'hood' };
      if (x < F.lid.range[1]) return y > 0.6 && y < 0.8 && LOUVRES.some((v, i) => i % 2 && x > v - 0.001 && x < v + 0.041) ? { kind: 'plastic', part: 'trunk' } : { kind: 'paint', part: 'trunk' };
      if (in1 && y > 0.42 && !cabin) return { kind: 'paint', part: door.id + lr };
      if (x < -0.55 && x > -1.02 && y > 0.56 && y < 0.8) return { kind: 'plastic' }; // air for the radiators
      return { kind: 'paint' };
    },
  });
  wells(g, F, 0.58);
  // Floor, splitter, diffuser with its fins, side blades.
  grid(range(-L + 0.4, L - 0.12, 24).map(x => range(0, 1, 5).map(u => [x, u * Math.min(0.9, half(x) - 0.03), F.sill + 0.005] as P)), (_i, _j, m) => (Math.abs(m[1]) > 0.56 && F.axles.some(a => Math.abs(m[0] - a) < 0.38) ? null : { kind: 'carbon' }));
  grid(range(0, 0.94, 10).map(y => { const x = L * (1 - (y / 1.02) ** 5) ** 0.2 + 0.03; return [[x - 0.3, 0.075], [x, 0.07], [x, 0.088], [x - 0.25, 0.1]].map(([a, z]) => [a, y, z] as P); }), () => ({ kind: 'carbon', part: 'frontBumper' }));
  box(L - 0.16, L - 0.03, 0.62, 0.635, 0.08, 0.3, -0.3, 'carbon', 'frontBumper'); for (const z of [0.24, 0.34]) box(L - 0.3, L - 0.14, half(L - 0.24) - 0.05, half(L - 0.24) + 0.05, z, z + 0.012, 0, 'carbon', 'frontBumper'); // small planes at the corners
  grid(range(0.72, 0, 5).map(y => range(0, 1, 5).map(t => [lerp(-1.95, -L - 0.04, t), y, F.sill + 0.01 + 0.24 * t ** 1.5] as P)), () => ({ kind: 'carbon', part: 'rearBumper' })); for (const y of [0.12, 0.36, 0.6]) grid([-2.02, -2.2, -L - 0.03].map((x, i) => [[x, y, 0.09 + 0.01 * i], [x, y, F.sill + 0.02 + [0.01, 0.1, 0.24][i]], [x, y + 0.01, F.sill + 0.02 + [0.01, 0.1, 0.24][i]], [x, y + 0.01, 0.09 + 0.01 * i]] as P[]), () => ({ kind: 'carbon', part: 'rearBumper' }));
  box(-0.85, 0.75, 0.93, 1.0, F.sill - 0.005, F.sill + 0.012, 0, 'carbon'); grid([0, 0.26].map(y => [0.36, 0.45].map(z => [-L - 0.012, y, z] as P)), () => ({ kind: 'plate', part: 'rearBumper' })); box(-L - 0.008, -L + 0.05, 0, 0.3, 0.33, 0.48, 0, 'plastic', 'rearBumper');
  // The fin, and the wing on two necks that hold it from above.
  { const fin = (x: number) => top(x, 0) - 0.02, edge = range(-L - 0.02, -0.62, 14), high = (x: number) => Math.max(fin(x) + 0.004, lerp(0.99, 1.115, mix(x, -L, -0.9))); for (const y of [0.007]) grid(edge.map(x => [[x, y, fin(x)], [x, y, high(x)], [x, 0, high(x) + 0.004]] as P[]), () => ({ kind: 'paint', part: 'body' })); }
  const wx = -L + 0.06, wz = 0.965, foil = [[0.17, 0.012], [0.13, 0.028], [0.02, 0.034], [-0.1, 0.05], [-0.17, 0.085], [-0.1, 0.034], [0.02, 0.006], [0.13, 0.002], [0.17, 0.012]];
  grid(range(0, 0.9, 6).map(y => foil.map(([a, b]) => [wx + a, y, wz + b] as P)), () => ({ kind: 'carbon' })); grid(range(0, 0.9, 6).map(y => foil.map(([a, b]) => [wx - 0.2 + a * 0.35, y, wz + 0.09 + b * 0.8] as P)), () => ({ kind: 'carbon' }));
  box(wx - 0.3, wx + 0.22, 0.9, 0.914, 0.72, 1.1, 0, 'paint'); tube(g, 0.012, [[wx + 0.36, 0.3, top(wx + 0.36, 0.3) - 0.03], [wx + 0.3, 0.3, 0.98], [wx + 0.16, 0.3, 1.05], [wx + 0.02, 0.3, wz + 0.03]], 'metal');
  // Mirrors on the fenders, a scoop over the roof, pipes, wipers, lamps inside the nose.
  box(0.98, 1.1, 0.76, 0.93, 0.93, 1.02, 0, 'paint'); box(0.977, 0.982, 0.775, 0.915, 0.94, 1.01, 0, 'metal'); tube(g, 0.012, [[1.06, 0.84, 0.76], [1.04, 0.84, 0.94]], 'plastic');
  { const at = (x: number, k: number) => range(0, Math.PI, 8).map(a => [x, 0.15 * k * Math.cos(a), R.z - 0.02 + 0.09 * k * Math.sin(a)] as P); grid([at(-0.36, 1), at(-0.6, 1.02), at(-0.95, 0.7)], () => ({ kind: 'paint' }), false); grid([at(-0.365, 0.99), at(-0.365, 0.3)], () => ({ kind: 'plastic' }), false); }
  tube(g, 0.045, [[-1.95, 0.34, 0.6], [-2.12, 0.36, 0.69], [-2.24, 0.37, 0.71]], 'metal', 'body', 12); box(0.5, 0.9, 0.004, 0.018, belt(0.8) + 0.03, belt(0.8) + 0.045, -0.4, 'plastic');
  // What shows with the cover off: engine, pipes and two turbos; ahead of the driver a wall, radiators in the sides.
  const [x0, x1] = F.engine.x, [z0, z1] = F.engine.z, wall = (x: number, y: number, a: number, b: number) => grid(range(0, y, 4).map(v => range(a, b, 4).map(z => [x, v, z] as P)), () => ({ kind: 'liner' }));
  box(x0, x1, 0, 0.17, z0, z1 - 0.03, 0, 'metal', 'engine'); box(x0 + 0.03, x1 - 0.03, 0.17, 0.31, z0 + 0.12, z1 + 0.04, 0, 'carbon', 'engine'); box(x0 + 0.05, x1 - 0.05, 0, 0.12, z1 + 0.0, z1 + 0.09, 0, 'carbon', 'engine'); for (const x of [x0 + 0.1, xm(x0, x1), x1 - 0.1]) tube(g, 0.02, [[x, 0.3, z0 + 0.16], [x - 0.04, 0.4, z0 + 0.1], [x0 - 0.04, 0.4, z0 + 0.14]], 'metal', 'engine');
  tube(g, 0.075, [[x0 - 0.1, 0.36, z0 + 0.16], [x0, 0.36, z0 + 0.16]], 'metal', 'engine', 12); wall(base.front - 0.02, 0.55, F.sill, belt(1) - 0.02); wall(-0.98, 0.86, F.sill, belt(-1) - 0.02); wall(L - 0.3, 0.6, F.sill + 0.06, 0.4); box(-0.95, -0.55, 0.56, 0.84, F.sill + 0.02, 0.5, 0, 'liner');
  grid([[0.86, 0.53], [-0.32, 0.53]].map(([x, y]) => [F.sill, belt(x) - 0.01].map(z => [x, y, z] as P)), () => ({ kind: 'liner' }));
  return finish(g, F);
}
const xm = (a: number, b: number) => (a + b) / 2;

const SHEET = 1024, PX = 200, TILE = 0.32;
/** Places on the sheet, see tools/special-textures.py. Points that lie on two of them are doubled; darker toward the ground and under things. */
function finish(g: Tools, F: Form): BodyMesh[] {
  return [...g.meshes.values()].filter(m => m.idx.length).map(m => {
    if (m.kind === 'glass') return { kind: m.kind, part: m.part, pane: m.pane, pos: m.pos, idx: m.idx };
    const pos: number[] = [], uv: number[] = [], shade: number[] = [], seen = new Map<string, number>(), all = (k: number) => m.pos.filter((_, i) => i % 3 === k).map((v, i) => (k === 1 ? Math.abs(v) : v)), round = m.kind === 'lamp' && F.id === 'buggy' || m.kind === 'tail' && F.id === 'buggy';
    const [ax, ay] = m.kind === 'lamp' && !round ? [1, 0] : [1, 2], sheet = ['lamp', 'tail', 'plate'].includes(m.kind), ends = sheet ? [ax, ay].map(k => { const v = all(k); return [Math.min(...v), Math.max(...v)]; }) : [];
    const put = (x: number, y: number) => uv.push(x / SHEET, 1 - y / SHEET);
    const idx = m.idx.map((v, q) => {
      const c = [0, 1, 2].map(k => { const a = m.idx[q - q % 3 + k] * 3; return m.pos.slice(a, a + 3); }), [u, w] = [1, 2].map(k => c[k].map((a, i) => a - c[0][i]));
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map(Math.abs), way = n.indexOf(Math.max(...n)), p = c[q % 3], mid = (c[0][0] + c[1][0] + c[2][0]) / 3, key = `${v} ${way} ${mid > 0}`;
      if (!seen.has(key)) {
        seen.set(key, pos.length / 3); pos.push(...p); shade.push(0.62 + 0.38 * Math.min(1, Math.max(0, (p[2] - F.sill) / 0.45)));
        const y = Math.abs(p[1]);
        if (round) { // the glass of a lamp, straight from ahead
          const high = p[2] > 1.4, at = high ? (y < 0.245 ? 0.13 : 0.36) : m.kind === 'tail' ? 0.68 : 0.4, z = high ? F.roof.z + 0.08 : m.kind === 'tail' ? 0.78 : F.belt(1.45) + 0.08, r = high ? 0.075 : m.kind === 'tail' ? 0.05 : 0.095; put((m.kind === 'tail' ? 638 : 578) + (y - at) / r * 25, 810 - (p[2] - z) / r * 25);
        } else if (sheet) { const [X, Y, A, B] = m.kind === 'lamp' ? [10, 782, 236, 116] : m.kind === 'tail' ? [262, 782, 236, 116] : [262, 922, 250, 52], s = (y - ends[0][0]) / (ends[0][1] - ends[0][0]), t = ((ay ? p[ay] : p[0]) - ends[1][0]) / (ends[1][1] - ends[1][0]); put(X + (m.kind === 'plate' ? 0.5 - Math.sign(1) * p[1] / 0.52 : s) * A, Y + (1 - t) * B); }
        else if (m.kind !== 'paint') uv.push(m.kind === 'carbon' ? (p[0] + p[1] * 0.7) * 9 : p[way === 0 ? 1 : 0] / TILE, m.kind === 'carbon' ? (p[2] + p[1] * 0.7) * 9 : p[way === 2 ? 1 : 2] / TILE);
        else if (way === 2) put(12 + (p[0] + 2.5) * PX, 372 + y * 180); else if (way === 1) put(12 + (p[0] + 2.5) * PX, 8 + (1.75 - Math.min(1.75, p[2])) * PX); else put((mid > 0 ? 12 : 232) + y * 190, 574 + (1.0 - Math.min(1, p[2])) * 190);
      }
      return seen.get(key)!;
    });
    const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    return { kind: m.kind, part: m.part, pane: m.pane, pos, idx, uv: uv.map(r4), ...(['paint', 'lamp', 'tail', 'plate', 'seam'].includes(m.kind) ? {} : { shade }) } as BodyMesh;
  });
}
