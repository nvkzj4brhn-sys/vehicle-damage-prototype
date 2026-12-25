// A main battle tank of no particular make: a hull of thick plates on two tracks, a turret that turns, and a gun that rises, falls and
// slides back when it fires. Metres and kilograms; x points forward, z up. Turret and gun hang on beams whose lengths a motor sets, see
// physics/src/tank.cpp.
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';
import { lerp, type P, type XY } from './mesh.ts';

const G = 9.81, MASS = 45000, HEFT = MASS / 1400;
/** Wheels per side: six that carry it, then the idler in front and the driven one behind, which hold the track up. */
export const ROAD = [2.15, -2.15, 1.29, 0.43, -0.43, -1.29], ROAD_R = 0.34, ENDS = [{ x: 3.26, z: 0.92, r: 0.3 }, { x: -3.0, z: 0.8, r: 0.29 }];
/** The track: its middle, half its width, and its thickness. */
export const TRACK = { y: 1.4, half: 0.29, thick: 0.05 };
const PIVOT = [0, 0, 1.5], TRUNNION = [1.2, 0, 1.92], MUZZLE = 5.6;
/** Cross-sections of the hull: x, underside, corner between the tracks, roof, and the plate over the track with its upper edge. */
const SECTIONS: number[][] = [[3.08, 0.74, 0.97, 1.02, 1.32, 1.36], [2.58, 0.52, 1.14, 1.2, 1.29, 1.36], [1.72, 0.48, 1.2, 1.5, 1.24, 1.48], ...[0.86, 0, -0.86, -1.72, -2.58].map(x => [x, 0.48, 1.2, 1.5, 1.24, 1.48]), [-3.2, 0.66, 1.2, 1.46, 1.24, 1.44]];
const INNER = 1.05, WIDE = 1.7, SKIRT = 0.76, ROOF = 0.95, KEEL = 0.38; // KEEL: points of the floor nearer the middle, where the arms of the wheels end
/** The turret from above, one half, from front to rear. */
const OUTLINE: XY[] = [[1.5, 0.42], [0.7, 1.2], [-1, 1.3], [-1.9, 1.02]];
const LOW = 1.58, HIGH = 2.24, LEAN = 0.88;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function makeTank(): CarFile {
  type V = number[];
  const nodes: CarFile['nodes'] = [], beams: CarFile['beams'] = [], surface: string[][] = [], struts: CarFile['struts'] = [], wheels: CarFile['wheels'] = [];
  const materials: CarFile['materials'] = {
    armor: { k: 2.4e7, damping: 5000, yield: 2.6e6, break: 0.4 },          // welded steel, 40 mm and more
    skirt: { k: 6e6, damping: 1200, yield: 1.6e5, break: 0.6 },         // the thin plates beside the tracks
    turret: { k: 2.4e7, damping: 6000, yield: 3e6, break: 0.4 },
    barrel: { k: 3e7, damping: 2200, yield: 1.1e6, break: 0.35 },
    ring: { k: 2e7, damping: 9000, yield: 9e5, break: 0.22 },          // motors: what breaks them is counted in metres
    lift: { k: 2.2e7, damping: 5000, yield: 7e5, break: 0.22 },
    engine: { k: 2.4e7, damping: 5000, yield: 2e7, break: 0.5 },
    engineMount: { k: 1.5e7, damping: 6000, yield: 9e5, break: 0.28 },
    arm: { k: 3e7, damping: 9000, yield: 2.4e6, break: 0.12, wear: 0.12 },
    upright: { k: 3e7, damping: 4000, yield: 6e6, break: 0.5 },
  };
  const parts: CarFile['parts'] = [{ id: 'engine', label: 'engine' }, { id: 'turret', label: 'turret', hull: true }, { id: 'gun', label: 'gun' }, { id: 'trackL', label: 'left track' }, { id: 'trackR', label: 'right track' }];
  const node = (pos: V, mass: number, part: string, zone: string, shell = 0.04) => nodes.push({ id: 'n' + nodes.length, pos: pos.map(r3), mass, part, zone, radius: 0.03, shell, cover: shell }) - 1;
  const dist = (a: number, b: number) => Math.hypot(...nodes[a].pos.map((v, k) => v - nodes[b].pos[k]));
  const join = (a: number, b: number, material: string, more: object = {}) => beams.push({ a: 'n' + a, b: 'n' + b, material, ...more }) - 1;
  const near = (n: number, from: number[], count: number) => [...from].sort((a, b) => dist(a, n) - dist(b, n)).slice(0, count);
  const square = (q: number[], out: V) => {
    const [a, b, , d] = q.map(i => nodes[i].pos), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
    const turned = (u[1] * w[2] - u[2] * w[1]) * out[0] + (u[2] * w[0] - u[0] * w[2]) * out[1] + (u[0] * w[1] - u[1] * w[0]) * out[2] < 0;
    const n = (turned ? [...q].reverse() : q).map(i => 'n' + i); surface.push([n[0], n[1], n[2]], [n[0], n[2], n[3]]);
  };

  // The hull. Around each section: underside, corner above the track, edge over the track, skirt, side, roof; first right, then left.
  const hull = SECTIONS.map(([x, low, mid, top, fender, edge]) => [-1, 1].map(s => {
    const zone = x > 1.8 ? 'front' : x < -1.8 ? 'rear' : 'cabin', n = (y: number, z: number, m: number) => node([x, s * y, z], m, 'body', zone);
    return [n(INNER, low, 1), n(INNER, mid, 1), n(WIDE, fender, 0.8), n(WIDE + 0.02, SKIRT, 0.35), n(WIDE, edge, 0.8), n(ROOF, top, 1.05), n(KEEL, low, 0.9)];
  }));
  const share = 22000 / hull.flat(2).reduce((s, n) => s + nodes[n].mass, 0); for (const n of hull.flat(2)) nodes[n].mass = r3(nodes[n].mass * share);
  hull.forEach((sec, i) => {
    const own = sec.flat(), next = hull[i + 1]?.flat() ?? [], skirt = (n: number) => nodes[n].pos[2] === SKIRT;
    own.forEach((a, k) => {
      for (const b of own.slice(k + 1)) if (skirt(a) || skirt(b) ? dist(a, b) < 0.8 : true) join(a, b, skirt(a) || skirt(b) ? 'skirt' : 'armor');
      for (const b of next) if (dist(a, b) < 1.25 || (!skirt(a) && !skirt(b) && k % 7 === next.indexOf(b) % 7)) join(a, b, skirt(a) || skirt(b) ? 'skirt' : 'armor');
    });
    const after = hull[i + 2]?.flat(); if (after) own.forEach((a, k) => { if (k % 7 !== 3) join(a, after[k], 'armor'); }); // against bending
    if (next.length) for (const [k, s] of [[0, -1], [1, 1]]) {
      const c = (q: number) => sec[k][q], d = (q: number) => hull[i + 1][k][q], strip = (p: number, q: number, out: V) => square([c(p), d(p), d(q), c(q)], out);
      strip(0, 1, [0, s, 0]); strip(1, 2, [0, 0, -1]); strip(3, 2, [0, s, 0]); strip(2, 4, [0, s, 0]); strip(4, 5, [i < 2 ? 0.3 : 0, 0, 1]);
    }
    if (next.length) { const d = hull[i + 1], wide = (row: number[], after: number[], up: number) => row.slice(1).forEach((n, q) => square([row[q], after[q], after[q + 1], n], [0, 0, up]));
      wide([sec[0][5], sec[1][5]], [d[0][5], d[1][5]], 1); wide([sec[0][0], sec[0][6], sec[1][6], sec[1][0]], [d[0][0], d[0][6], d[1][6], d[1][0]], -1); }
    if (i === 0 || i === hull.length - 1) {
      const out = [i ? -1 : 1, 0, 0]; square([sec[0][0], sec[1][0], sec[1][1], sec[0][1]], out); square([sec[0][1], sec[1][1], sec[1][5], sec[0][5]], out);
      for (const k of [0, 1]) square([sec[k][1], sec[k][2], sec[k][4], sec[k][5]], out);
    }
  });
  const at = (x: number) => SECTIONS.findIndex(s => s[0] === x), roof = [0.86, -0.86].flatMap(x => hull[at(x)].map(s => s[5])), deck = [0.86, -0.86].flatMap(x => hull[at(x)].map(s => s[1]));

  // The engine: a block behind the turret.
  const block = [-2.45, -1.15].flatMap(x => [-0.45, 0.45].flatMap(y => [0.6, 1.1].map(z => node([x, y, z], 3800 / 8, 'engine', 'engine'))));
  block.forEach((a, i) => { for (const b of block.slice(i + 1)) join(a, b, 'engine'); for (const b of near(a, hull.slice(5).flat(2).filter(n => nodes[n].pos[2] !== SKIRT), 5)) join(a, b, 'engineMount'); });

  // The turret: walls that lean in, and points inside that carry it: four low in the hull, four high up.
  const T = 9000 / 25, ring = (z: number, lean: number) => [...OUTLINE.map(([x, y]) => [x * lean, -y * lean]), ...[...OUTLINE].reverse().map(([x, y]) => [x * lean, y * lean])].map(([x, y]) => node([x, y, z], T, 'turret', 'turret'));
  const low = ring(LOW, 1), high = ring(HIGH, LEAN), corner = (r: number, z: number) => [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => node([x * r, y * r, z], T, 'turret', 'turret', 0.02)), basket = corner(0.54, 1.22), inside = corner(0.56, 2), cap = node([-0.3, 0, HIGH + 0.03], T, 'turret', 'turret');
  const turret = [...low, ...high, ...basket, ...inside, cap];
  turret.forEach((a, i) => { for (const b of turret.slice(i + 1)) if (dist(a, b) < 2.2) join(a, b, 'turret'); });
  low.forEach((a, k) => { const n = (k + 1) % 8, p = nodes[a].pos, q = nodes[low[n]].pos; square([a, low[n], high[n], high[k]], k === 7 ? [1, 0, 0] : k === 3 ? [-1, 0, 0] : [q[1] - p[1] ? (p[0] + q[0]) / 2 : 0, p[1] + q[1], 0]); });
  for (let k = 0; k < 8; k++) { surface.push(['n' + high[(k + 1) % 8], 'n' + high[k], 'n' + cap]); }
  for (let k = 0; k < 3; k++) square([low[k], low[k + 1], low[6 - k], low[7 - k]], [0, 0, -1]);
  const anchors = [...roof, ...deck], turning = [...basket, ...inside].flatMap(a => anchors.map(b => join(a, b, 'ring', { joint: undefined })));

  // The gun: a tube of three points around, with one more at each end in the middle of the bore.
  const R = 0.14, X = [0.35, 1.2, 2.2, 3.3, 4.4, 5.45], weight = [230, 170, 90, 80, 72, 70];
  const tube = X.map((x, i) => [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6].map(a => node([x, R * Math.cos(a), TRUNNION[2] + R * Math.sin(a)], weight[i], 'gun', 'gun', 0.015)));
  const muzzle = node([MUZZLE, 0, TRUNNION[2]], 45, 'gun', 'gun', 0.09), breech = node([X[0] - 0.1, 0, TRUNNION[2]], 100, 'gun', 'gun', 0.09);
  tube.forEach((r, i) => r.forEach((a, k) => {
    for (const b of r.slice(k + 1)) join(a, b, 'barrel');
    for (const b of tube[i + 1] ?? []) join(a, b, 'barrel');
    if (tube[i + 2]) join(a, tube[i + 2][k], 'barrel');
    if (i > 3) join(muzzle, a, 'barrel'); if (i < 2) join(breech, a, 'barrel');
    const next = tube[i + 1]; if (next) { const l = (k + 1) % 3, m = (nodes[a].pos[1] + nodes[r[l]].pos[1]) / 2, z = (nodes[a].pos[2] + nodes[r[l]].pos[2]) / 2 - TRUNNION[2]; square([a, next[k], next[l], r[l]], [0, m, z]); }
  }));
  const mounts = [low[0], low[7], high[0], high[7], low[1], low[6], high[1], high[6], ...inside], lifting = [...tube[0], ...tube[1], breech].flatMap(a => mounts.map(b => join(a, b, 'lift')));

  // Wheels: each hangs on its own arms; one part per side, as the track holds them together.
  const HUB = 7040 / 64, sprung = nodes.reduce((s, n) => s + n.mass, 0), spots = [...ROAD.map(x => ({ x, z: ROAD_R + TRACK.thick, r: ROAD_R })), ...ENDS], outers: number[][][] = [[], []];
  for (const [w, { x, z, r }] of spots.entries()) for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    const part = 'track' + side, end = w >= ROAD.length, k = s > 0 ? 1 : 0, i = Math.max(1, SECTIONS.findIndex(q => q[0] < x)), ahead = hull[i - 1][k], back = hull[i][k];
    const hub = (y: number, z: number, shell: number) => node([x, s * y, z], HUB, part, 'suspension', shell);
    const inner = hub(TRACK.y - TRACK.half, z, r3(r + TRACK.thick - 0.03)), outer = hub(TRACK.y + TRACK.half - 0.02, z, r3(r + TRACK.thick - 0.03)), top = hub(1.2, z + 0.2, 0), bottom = hub(1.2, z - 0.2, 0);
    outers[k].push([inner, outer, x]);
    const own = [inner, outer, top, bottom]; own.forEach((a, q) => { for (const b of own.slice(q + 1)) join(a, b, 'upright'); });
    const links: number[] = [], link = (a: number, b: number) => { links.push(join(a, b, 'arm')); };
    if (end) for (const a of own) for (const b of near(a, [ahead, back].flatMap(q => [q[0], q[1], q[2], q[4], q[6]]), 5)) link(a, b);
    else for (const a of own) for (const h of [ahead[0], ahead[6]]) link(a, h); // an arm that swings around two points of the floor ahead of it
    if (!end) {
      // The spring stands on a point of the hull above and a little ahead: straight above, the arm could fold through past its stop.
      const tower = node([x + 0.2, s * 1.1, 1.36], 70, 'body', x > 1.8 ? 'front' : x < -1.8 ? 'rear' : 'cabin', 0.02); for (const h of [ahead, back]) for (const q of [0, 1, 2, 5]) join(tower, h[q], 'armor');
      struts.push({ a: 'n' + top, b: 'n' + tower, k: 215000, damping: 21000, preload: Math.round((sprung + 840) * G / 12), travel: 0.14, break: 0.9 });
    }
    wheels.push({ name: side + w, right: 'n' + (s > 0 ? inner : outer), left: 'n' + (s > 0 ? outer : inner), top: 'n' + top, bottom: 'n' + bottom, torqueMounts: ['n' + back[0], 'n' + ahead[0]], radius: r3(r + TRACK.thick), width: TRACK.half * 2, inertia: r3(170 * r * r), brake: 0, driven: false, handbrake: false, steerRod: -1, steerSign: 0, links });
  }
  for (const list of outers) { // the underside of the track, from the idler to the driven wheel
    const line = list.sort((a, b) => b[2] - a[2]);
    for (let i = 0; i + 1 < line.length; i++) square([line[i][0], line[i + 1][0], line[i + 1][1], line[i][1]], [0, 0, -1]);
  }
  const f = at(0.86), b = at(-0.86);
  return {
    name: 'tank', heft: r3(HEFT), grip: 0.55, tail: 1, materials, nodes, beams, surface, struts, wheels, parts, frame: { front: 'n' + hull[f][1][1], back: 'n' + hull[b][1][1] }, engine: block.map(i => 'n' + i),
    tank: {
      tracks: ['trackL', 'trackR'], front: 'n' + muzzle, back: 'n' + breech,
      motors: [{ part: 'turret', at: PIVOT, axis: [0, 0, 1], low: -1e9, high: 1e9, beams: turning }, { part: 'gun', at: TRUNNION, axis: [0, -1, 0], low: -0.13, high: 0.36, beams: lifting }],
    },
  };
}


const HOLD = 0.0003; // plates that meet keep their own edge points this far apart: shared ones would be shaded as if the edge were round
/** The eyes of whoever aims it, and of the commander in the hatch. */
export const SIGHT = { eye: [0.9, -0.62, 2.42] as P, hatch: [-1.2, -0.42, 3.15] as P };

/** The visible tank. Every plate has its own points, so that edges stay sharp. `uv`: metres along the plate, for pictures that repeat. */
export function tankBody(): (BodyMesh & { uv: number[]; shade: number[] })[] {
  const meshes = new Map<string, BodyMesh & { uv: number[]; shade: number[] }>();
  const mesh = (kind: string, part: string) => { const k = kind + ' ' + part; let m = meshes.get(k); if (!m) meshes.set(k, m = { kind, part, pane: '', pos: [], idx: [], uv: [], shade: [] }); return m; };
  const mix = (a: P, b: P, u: number) => a.map((v, k) => v + (b[k] - v) * u) as P;
  /** A plate between four corners, in a grid of `n` by `m`, facing `out`. */
  const plate = (kind: string, part: string, c: [P, P, P, P], out: number[], n = 1, m = 1, soft = 1) => {
    const g = mesh(kind, part), mid = [0, 1, 2].map(k => c.reduce((s, p) => s + p[k], 0) / 4);
    c = c.map(p => p.map((v, k) => { const d = mid[k] - v; return v + Math.sign(d) * Math.min(HOLD, Math.abs(d)); }) as P) as typeof c;
    const u = c[2].map((v, k) => v - c[0][k]), w = c[3].map((v, k) => v - c[1][k]), N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], flip = N[0] * out[0] + N[1] * out[1] + N[2] * out[2] < 0;
    const big = N.map(Math.abs), flat = big[2] >= big[0] && big[2] >= big[1] ? 2 : big[1] >= big[0] ? 1 : 0, from = g.pos.length / 3;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const p = mix(mix(c[0], c[1], i / n), mix(c[3], c[2], i / n), j / m); g.pos.push(...p); g.uv.push(...(flat === 2 ? [p[0], p[1]] : flat === 1 ? [p[0], p[2]] : [p[1], p[2]])); g.shade.push(soft); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = from + i * (m + 1) + j, b = a + m + 1, q = flip ? [a, a + 1, b + 1, b] : [a, b, b + 1, a + 1]; g.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  };
  const both = (f: (s: number) => void) => { f(1); f(-1); };
  /** A box from its lower four corners up, whose top may be smaller by `lean` on every side. */
  const box = (kind: string, part: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, lean = 0, soft = 1) => {
    const c = (x: number, y: number, z: number): P => [x, y, z], a = [c(x0, y0, z0), c(x1, y0, z0), c(x1, y1, z0), c(x0, y1, z0)], b = [c(x0 + lean, y0 + lean, z1), c(x1 - lean, y0 + lean, z1), c(x1 - lean, y1 - lean, z1), c(x0 + lean, y1 - lean, z1)];
    plate(kind, part, [b[0], b[1], b[2], b[3]], [0, 0, 1], 1, 1, soft);
    [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]].forEach((out, k) => { const l = (k + 1) % 4; plate(kind, part, [a[k], a[l], b[l], b[k]], out, 1, 1, soft); });
  };
  /** A tube: rings of [place along it, radius] around an axis through `o` along x (0), y (1) or z (2). Rounded all around, with an edge between its rings; the last one is closed. */
  const tube = (kind: string, part: string, o: P, axis: number, rings: [number, number][], n = 14, close = true, soft = 1) => {
    const g = mesh(kind, part), [p, q] = [(axis + 1) % 3, (axis + 2) % 3];
    const at = (l: number, r: number, k: number): P => { const v = [...o] as P, a = (k % n) / n * 2 * Math.PI; v[axis] += l; v[p] += r * Math.cos(a); v[q] += r * Math.sin(a); return v; };
    for (let i = 0; i + 1 < rings.length; i++) {
      const [l0, r0] = rings[i], [l1, r1] = rings[i + 1], from = g.pos.length / 3, d = Math.sign(l1 - l0) * HOLD, dr = Math.sign(r1 - r0) * HOLD;
      for (let k = 0; k <= n; k++) { g.pos.push(...at(l0 + d, r0 + dr, k), ...at(l1 - d, r1 - dr, k)); const v = k / n * 2 * Math.PI * Math.max(r0, r1); g.uv.push(l0 + r0, v, l1 + r1, v); g.shade.push(soft, soft); }
      for (let k = 0; k < n; k++) { const a = from + k * 2; g.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    if (close) { const [l, r] = rings.at(-1)!, from = g.pos.length / 3; g.pos.push(...at(l, 0, 0)); g.uv.push(0, 0); g.shade.push(soft); for (let k = 0; k < n; k++) { const v = at(l, r - HOLD, k); g.pos.push(...v); g.uv.push(v[p], v[q]); g.shade.push(soft); } for (let k = 0; k < n; k++) g.idx.push(from, from + 1 + k, from + 1 + (k + 1) % n); }
  };
  const seam = 0.012; // the visible plates lie this far outside the structure

  // The hull, section by section.
  SECTIONS.forEach((a, i) => {
    const b = SECTIONS[i + 1]; if (!b) return;
    const [x0, l0, m0, t0, f0, e0] = a, [x1, l1, m1, t1, f1, e1] = b, n = 3, K = (x: number, y: number, z: number): P => [x, y, z];
    plate('paint', 'body', [K(x0, -INNER, l0 - seam), K(x1, -INNER, l1 - seam), K(x1, INNER, l1 - seam), K(x0, INNER, l0 - seam)], [0, 0, -1], n, 4);
    plate('paint', 'body', [K(x0, -ROOF, t0 + seam), K(x1, -ROOF, t1 + seam), K(x1, ROOF, t1 + seam), K(x0, ROOF, t0 + seam)], [0, 0, 1], n, 6);
    both(s => {
      const y = (v: number) => v * s;
      plate('paint', 'body', [K(x0, y(INNER + seam), l0), K(x1, y(INNER + seam), l1), K(x1, y(INNER + seam), m1), K(x0, y(INNER + seam), m0)], [0, s, 0], n, 2);
      plate('paint', 'body', [K(x0, y(INNER), m0), K(x1, y(INNER), m1), K(x1, y(WIDE), f1), K(x0, y(WIDE), f0)], [0, 0, -1], n, 2);
      plate('paint', 'body', [K(x0, y(WIDE + seam), f0), K(x1, y(WIDE + seam), f1), K(x1, y(WIDE + seam), e1), K(x0, y(WIDE + seam), e0)], [0, s, 0], n, 1);
      plate('paint', 'body', [K(x0, y(WIDE), e0 + seam), K(x1, y(WIDE), e1 + seam), K(x1, y(ROOF), t1 + seam), K(x0, y(ROOF), t0 + seam)], [0, 0, 1], n, 3);
    });
  });
  for (const [k, out] of [[0, 1], [SECTIONS.length - 1, -1]]) {
    const [x0, l, m, t, f, e] = SECTIONS[k], x = x0 + out * seam;
    plate('paint', 'body', [[x, -INNER, l], [x, INNER, l], [x, INNER, m], [x, -INNER, m]], [out, 0, 0], 4, 2);
    plate('paint', 'body', [[x, -INNER, m], [x, INNER, m], [x, ROOF, t], [x, -ROOF, t]], [out, 0, 0], 4, 2);
    both(s => plate('paint', 'body', [[x, s * INNER, m], [x, s * WIDE, f], [x, s * WIDE, e], [x, s * ROOF, t]], [out, 0, 0], 2, 2));
  }
  both(s => {
    // Mudguards over the ends of the tracks, and the armored skirts.
    const guard = (x: number, z: number): [P, P] => [[x, s * 1.07, z], [x, s * (WIDE + 0.03), z]], front = [guard(3.05, 1.375), guard(3.42, 1.33), guard(3.63, 1.18), guard(3.68, 1.02)], rear = [guard(-3.18, 1.45), guard(-3.4, 1.36), guard(-3.46, 1.1)];
    for (const [row, way] of [[front, 1], [rear, -1]] as const) for (let k = 0; k + 1 < row.length; k++) plate('paint', 'body', [row[k][0], row[k][1], row[k + 1][1], row[k + 1][0]], [way * (k + 0.2), 0, 1], 2, 1);
    const cuts = [3.3, 2.32, 1.3, 0.26, -0.78, -1.82, -2.86];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const a = cuts[k] - 0.012, b = cuts[k + 1] + 0.012, y = s * (WIDE + 0.045), low = SKIRT - 0.02, high = 1.3 + (k ? 0.1 : 0.03), drop = k === 0 ? 0.16 : 0;
      plate('paint', 'body', [[a, y, low + drop], [b, y, low], [b, y, high], [a, y, high]], [0, s, 0], 3, 2);
      plate('paint', 'body', [[a, y, low + drop], [b, y, low], [b, y - s * 0.03, low], [a, y - s * 0.03, low + drop]], [0, 0, -1]);
      for (const x of [a, b]) plate('paint', 'body', [[x, y, x === a ? low + drop : low], [x, y - s * 0.03, x === a ? low + drop : low], [x, y - s * 0.03, high], [x, y, high]], [x === a ? 1 : -1, 0, 0]);
      for (const x of [lerp(a, b, 0.2), lerp(a, b, 0.8)]) box('metal', 'body', x - 0.025, x + 0.025, Math.min(y, y + s * 0.012), Math.max(y, y + s * 0.012), high - 0.09, high - 0.04, 0, 0.6);
    }
    // Lamps, tow hooks, low boxes along the sides, and the rear.
    box('paint', 'body', 2.72, 2.84, s * 1.36 - 0.12, s * 1.36 + 0.12, 1.36, 1.54); plate('lamp', 'body', [[2.845, s * 1.36 - 0.09, 1.4], [2.845, s * 1.36 + 0.09, 1.4], [2.845, s * 1.36 + 0.09, 1.52], [2.845, s * 1.36 - 0.09, 1.52]], [1, 0, 0]);
    box('metal', 'body', 3.09, 3.2, s * 0.72 - 0.035, s * 0.72 + 0.035, 0.78, 0.92, 0, 0.55); box('metal', 'body', -3.32, -3.21, s * 0.72 - 0.035, s * 0.72 + 0.035, 0.78, 0.92, 0, 0.55);
    box('paint', 'body', -0.7, 0.7, Math.min(s * 1.36, s * 1.67), Math.max(s * 1.36, s * 1.67), 1.44, 1.555, 0.012); box('paint', 'body', -3.1, -2.35, Math.min(s * 1.2, s * 1.68), Math.max(s * 1.2, s * 1.68), 1.44, 1.66, 0.015);
    box('needle', 'body', -3.235, -3.215, s * 1.3 - 0.06, s * 1.3 + 0.06, 1.3, 1.36);
  });
  // On the glacis: the driver's hatch with its periscopes, and spare track links.
  const slope = (x: number) => (x > 2.58 ? lerp(1.2, 1.02, (x - 2.58) / 0.5) : lerp(1.5, 1.2, (x - 1.72) / 0.86));
  tube('paint', 'body', [1.98, 0, slope(1.98) - 0.05], 2, [[0, 0.33], [0.1, 0.31]], 20);
  for (const y of [-0.17, 0, 0.17]) { const x = 2.33 - Math.abs(y) * 0.3, z = slope(x); box('paint', 'body', x - 0.05, x + 0.05, y - 0.07, y + 0.07, z - 0.02, z + 0.1, 0.01); plate('seam', 'body', [[x + 0.046, y - 0.055, z + 0.02], [x + 0.046, y + 0.055, z + 0.02], [x + 0.042, y + 0.05, z + 0.08], [x + 0.042, y - 0.05, z + 0.08]], [1, 0, 0]); }
  for (let k = 0; k < 6; k++) { const y = lerp(-0.72, 0.72, k / 5); if (Math.abs(y) < 0.1) continue; const x = 2.8, z = slope(2.72); box('metal', 'body', x - 0.09, x + 0.09, y - 0.115, y + 0.115, z - 0.05, z + 0.04, 0.012, 0.5); }
  // The deck over the engine: grilles, the exhaust and a plate at the rear.
  for (const [x0, x1] of [[-1.98, -1.5], [-2.62, -2.1]]) both(s => { const y0 = Math.min(s * 0.12, s * 0.86), y1 = Math.max(s * 0.12, s * 0.86); plate('seam', 'body', [[x0, y0, 1.518], [x1, y0, 1.518], [x1, y1, 1.518], [x0, y1, 1.518]], [0, 0, 1]); for (let k = 0; k < 7; k++) { const x = lerp(x0 + 0.03, x1 - 0.03, k / 6); box('metal', 'body', x - 0.018, x + 0.018, y0, y1, 1.515, 1.538, 0, 0.55); } });
  box('metal', 'body', -3.36, -3.2, -0.78, -0.3, 1.0, 1.3, 0.02, 0.5); for (let k = 0; k < 4; k++) plate('seam', 'body', [[-3.345, -0.74, 1.04 + k * 0.06], [-3.345, -0.34, 1.04 + k * 0.06], [-3.342, -0.34, 1.07 + k * 0.06], [-3.342, -0.74, 1.07 + k * 0.06]], [-1, 0, 0]);
  box('paint', 'body', -3.3, -3.2, 0.1, 0.85, 0.98, 1.34, 0.015);

  // The turret: a ring under it, walls, roof, and what is mounted there.
  tube('seam', 'turret', [0, 0, 1.5], 2, [[0, 0.98], [0.09, 1.02]], 24, false);
  const right = OUTLINE.map(([x, y]) => [x, -y]), line = [...right, ...[...OUTLINE].reverse()], grow = (k: number, lean: number, z: number): P => { const [x, y] = line[k], l = Math.hypot(x, y); return [(x + x / l * 0.02) * lean, (y + y / l * 0.02) * lean, z]; };
  line.forEach((_, k) => { const n = (k + 1) % 8, a = grow(k, 1, LOW), b = grow(n, 1, LOW); plate('paint', 'turret', [a, b, grow(n, LEAN, HIGH), grow(k, LEAN, HIGH)], k === 7 ? [1, 0, 0] : k === 3 ? [-1, 0, 0] : [b[1] - a[1] ? (a[0] + b[0]) / 2 : 0, a[1] + b[1], 0], 4, 2); });
  for (let k = 0; k < 3; k++) { const top = (q: number) => grow(q, LEAN, HIGH), low = (q: number) => grow(q, 1, LOW); plate('paint', 'turret', [top(k), top(k + 1), top(6 - k), top(7 - k)], [0, 0, 1], 3, 5); plate('paint', 'turret', [low(k), low(k + 1), low(6 - k), low(7 - k)], [0, 0, -1], 2, 3); }
  tube('paint', 'turret', [-0.35, -0.42, HIGH - 0.02], 2, [[0, 0.33], [0.17, 0.31], [0.2, 0.26]], 20); tube('paint', 'turret', [-0.35, 0.5, HIGH - 0.02], 2, [[0, 0.3], [0.06, 0.28]], 20);
  for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * Math.PI + 0.2, c = Math.cos(a), s = Math.sin(a), at = (u: number, z: number): P => [-0.35 + c * 0.325 - s * u, -0.42 + s * 0.325 + c * u, z]; plate('seam', 'turret', [at(-0.06, HIGH + 0.05), at(0.06, HIGH + 0.05), at(0.06, HIGH + 0.11), at(-0.06, HIGH + 0.11)], [c, s, 0]); }
  box('paint', 'turret', 0.5, 0.86, -0.8, -0.46, HIGH - 0.02, HIGH + 0.24, 0.015); plate('seam', 'turret', [[0.852, -0.75, HIGH + 0.05], [0.852, -0.51, HIGH + 0.05], [0.848, -0.51, HIGH + 0.19], [0.848, -0.75, HIGH + 0.19]], [1, 0, 0]); // the gunner's sight
  tube('metal', 'turret', [-0.05, -0.42, HIGH + 0.31], 0, [[0, 0.03], [0.3, 0.03], [0.31, 0.014], [0.85, 0.014]], 8, true, 0.35); box('metal', 'turret', -0.25, 0.0, -0.47, -0.37, HIGH + 0.18, HIGH + 0.36, 0.01, 0.4); box('paint', 'turret', -0.2, 0.02, -0.35, -0.24, HIGH + 0.2, HIGH + 0.33);
  both(s => {
    for (let k = 0; k < 4; k++) tube('metal', 'turret', [0.62 - k * 0.13, s * (1.2 - 0.0 * k), 1.96 + (k % 2) * 0.02], 1, s > 0 ? [[-0.12, 0.045], [0.1, 0.045]] : [[0.12, 0.045], [-0.1, 0.045]], 8, true, 0.45);
    box('paint', 'turret', -0.85, -0.2, Math.min(s * 1.2, s * 1.36), Math.max(s * 1.2, s * 1.36), 1.72, 2.02, 0.012);
  });
  // The basket at the back with a few packs in it, and two aerials.
  for (const z of [1.68, 1.86, 2.04]) { for (const s of [1, -1]) box('metal', 'turret', -2.42, -1.8, s * 0.98 - 0.012, s * 0.98 + 0.012, z, z + 0.025, 0, 0.45); box('metal', 'turret', -2.43, -2.405, -0.99, 0.99, z, z + 0.025, 0, 0.45); }
  for (const y of [-0.98, -0.49, 0, 0.49, 0.98]) box('metal', 'turret', -2.43, -2.405, y - 0.012, y + 0.012, 1.68, 2.06, 0, 0.45);
  box('metal', 'turret', -2.42, -1.8, -0.98, 0.98, 1.67, 1.685, 0, 0.4);
  box('interior', 'turret', -2.36, -1.98, -0.9, -0.28, 1.69, 1.98, 0.05); box('interior', 'turret', -2.34, -2.0, -0.2, 0.36, 1.69, 1.92, 0.05); box('paint', 'turret', -2.37, -1.97, 0.45, 0.92, 1.69, 2.02, 0.01);
  both(s => tube('seam', 'turret', [-1.45, s * 0.78, HIGH - 0.01], 2, [[0, 0.022], [0.12, 0.018], [0.13, 0.007], [1.25, 0.004]], 6));

  // The gun: its armored block, the barrel with sleeve and fume extractor, and the bore.
  const zg = TRUNNION[2], block = (x: number, y: number, z: number): P[] => [[x, -y, zg - z], [x, y, zg - z], [x, y, zg + z], [x, -y, zg + z]], shapes = [block(1.22, 0.36, 0.27), block(1.62, 0.36, 0.27), block(1.86, 0.2, 0.18)];
  for (let i = 0; i < 2; i++) for (let k = 0; k < 4; k++) { const l = (k + 1) % 4, a = shapes[i], b = shapes[i + 1]; plate('paint', 'gun', [a[k], a[l], b[l], b[k]], [[0, 0, -1], [0, 1, 0], [0, 0, 1], [0, -1, 0]][k], 2, 2); }
  plate('paint', 'gun', shapes[2] as [P, P, P, P], [1, 0, 0]);
  tube('paint', 'gun', [0, 0, zg], 0, [[1.8, 0.135], [2.1, 0.13], [2.12, 0.105], [2.65, 0.103], [2.66, 0.112], [2.72, 0.112], [2.73, 0.102], [3.25, 0.1], [3.32, 0.145], [3.95, 0.145], [4.02, 0.098], [4.6, 0.094], [4.61, 0.104], [4.67, 0.104], [4.68, 0.093], [5.44, 0.09], [5.45, 0.105], [5.6, 0.105]], 18, false);
  tube('paint', 'gun', [0, 0, zg], 0, [[5.6, 0.105], [5.6005, 0.062]], 18, false); tube('seam', 'gun', [0, 0, zg], 0, [[5.602, 0.062], [5.4, 0.061]], 18);
  for (const m of meshes.values()) m.uv = m.uv.map(v => v / 1.6); // what a picture covers
  return [...meshes.values()];
}
