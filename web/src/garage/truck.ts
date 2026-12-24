// A European cab-over tractor unit with two axles: a ladder frame that carries the engine, two tanks and the plate for the trailer, and a
// tall sleeper cab above the engine, on mounts of its own. Metres and kilograms; x points forward, z up.
// Simplified: a real truck has rigid axles on air springs. This one hangs on arms like the cars, so that it shares their wheels and steering.
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';
import { collect, lerp, range, withKeys, type P, type XY } from './mesh.ts';

const FRONT = 1.85, REAR = -1.85, RADIUS = 0.5, RAIL = 0.42;       // axles, wheels, half the width of the frame
const NOSE = 3.25, BACK = 1, HALF = 1.24, FLOOR = 1.12, TAIL = -2.8; // the cab's front, back, half width and floor; the end of the frame
const DOOR = { front: 2.82, back: 1.72, low: 1.24, high: 2.78 };
const G = 9.81, MASS = 8100, HEFT = MASS / 1400;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** How far the front leans back at height z, and the height of the roof at x. */
const rake = (z: number) => (z < 1.8 ? 0 : 0.17 * (z - 1.8) ** 1.25 * 0.75), roofAt = (x: number) => 3.32 + 0.36 * Math.min(1, Math.max(0, (NOSE - 0.45 - x) / 1.2)) ** 0.8;

export function makeTruck(): CarFile {
  type V = number[];
  const nodes: CarFile['nodes'] = [], beams: CarFile['beams'] = [], surface: string[][] = [], parts: CarFile['parts'] = [], struts: CarFile['struts'] = [], wheels: CarFile['wheels'] = [];
  const materials: CarFile['materials'] = {
    frame: { k: 3e7, damping: 2500, yield: 210000, break: 0.35 },       // two steel beams, 8 mm thick
    frameRoot: { k: 1.6e7, damping: 2500, yield: 140000, break: 0.45 },   // in front of the axle: holds, so that
    frameEnd: { k: 1.2e7, damping: 2000, yield: 80000, break: 0.45 },     // the very end always folds first, and the same way
    cross: { k: 1.2e7, damping: 1500, yield: 20000, break: 0.4 },
    flange: { k: 3e7, damping: 2500, yield: 40000, break: 0.4 },       // these two give way early: they are there against swaying, not for the crash
    frameTail: { k: 1.8e7, damping: 2000, yield: 85000, break: 0.5 },    // behind the rear axle: folds when something hits the truck from behind
    guard: { k: 3e6, damping: 400, yield: 95000, break: 0.4 },       // front underrun guard, so that cars do not slide below
    tailGuard: { k: 1.6e6, damping: 250, yield: 26000, break: 0.6 },     // the one at the rear, with the lamps
    tank: { k: 9e5, damping: 150, yield: 9000, break: 0.7 },
    tankMount: { k: 5e6, damping: 600, yield: 90000, break: 0.6 },
    skirt: { k: 4e5, damping: 60, yield: 2500, break: 0.8 },             // thin panels in front of the tanks and above the rear wheels
    plate: { k: 3e6, damping: 500, yield: 110000, break: 0.5 },        // what the trailer lies on
    plateMount: { k: 5e6, damping: 700, yield: 70000, break: 0.5 },
    cab: { k: 1.8e6, damping: 400, yield: 18000, break: 0.55 },
    cabFloor: { k: 3e6, damping: 500, yield: 110000, break: 0.45 },
    pillar: { k: 2e6, damping: 400, yield: 30000, break: 0.6 },
    cabRib: { k: 1.4e6, damping: 300, yield: 12000, break: 0.7 },       // to and between the points of the inner wall
    cabMount: { k: 5e6, damping: 6000, yield: 170000, break: 0.3 },
    engine: { k: 1.2e7, damping: 1600, yield: 6e6, break: 0.5 },
    engineMount: { k: 4e6, damping: 3000, yield: 68000, break: 0.28, wear: 0.24 },
    panel: { k: 1.5e6, damping: 200, yield: 6000, break: 0.6 },
    bumper: { k: 5e5, damping: 130, yield: 9000, break: 0.6 },
    arm: { k: 9e6, damping: 12000, yield: 700000, break: 0.06, wear: 0.06 },
    upright: { k: 9e6, damping: 1500, yield: 900000, break: 0.5 },
    steering: { k: 8e6, damping: 12000, yield: 260000, break: 0.2 },
    hinge: { k: 6e5, damping: 90, yield: 22000, break: 0.35, wear: 0.4 },
    doorLatch: { k: 6e5, damping: 90, yield: 5000, break: 0.14 },
    seal: { k: 4e5, damping: 120, yield: 300, break: 2 },               // holds a shut door against its frame, as in car.ts
    mount: { k: 7e5, damping: 90, yield: 11000, break: 0.12 },
  };
  const node = (pos: V, mass: number, part: string, zone: string) => nodes.push({ id: 'n' + nodes.length, pos: pos.map(r3), mass, part, zone, radius: 0.02 }) - 1;
  const dist = (a: number, b: number) => Math.hypot(...nodes[a].pos.map((v, k) => v - nodes[b].pos[k]));
  const join = (a: number, b: number, material: string, more: object = {}) => { beams.push({ a: 'n' + a, b: 'n' + b, material, ...more }); };
  const near = (n: number, from: number[], count: number) => [...from].sort((a, b) => dist(a, n) - dist(b, n)).slice(0, count);
  /** Two triangles facing along `out`. */
  const square = (q: number[], out: V) => {
    const [a, b, , d] = q.map(i => nodes[i].pos), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
    const turned = (u[1] * w[2] - u[2] * w[1]) * out[0] + (u[2] * w[0] - u[0] * w[2]) * out[1] + (u[0] * w[1] - u[1] * w[0]) * out[2] < 0;
    const n = (turned ? [...q].reverse() : q).map(i => 'n' + i); surface.push([n[0], n[1], n[2]], [n[0], n[2], n[3]]);
  };
  /** The outside of a box of points: `at(i, j, k)` counts along x, y and z. */
  const hull = (size: V, at: (i: number, j: number, k: number) => number) => {
    for (const axis of [0, 1, 2]) for (const end of [0, 1]) {
      const [p, q] = [0, 1, 2].filter(k => k !== axis);
      for (let s = 0; s + 1 < size[p]; s++) for (let t = 0; t + 1 < size[q]; t++) {
        const c = (ds: number, dt: number) => { const v = [0, 0, 0]; v[axis] = end * (size[axis] - 1); v[p] = s + ds; v[q] = t + dt; return at(v[0], v[1], v[2]); };
        square([c(0, 0), c(1, 0), c(1, 1), c(0, 1)], [0, 1, 2].map(k => (k === axis ? 2 * end - 1 : 0)));
      }
    }
  };

  // The frame: two rails, joined up, with towers for the springs. Where the arms of the suspension are bolted on it reaches lower.
  const X = [-2.72, -2.51, REAR - 0.45, REAR, REAR + 0.45, -0.95, -0.45, 0.05, 0.5, 0.95, FRONT - 0.45, FRONT, FRONT + 0.45, 2.68, 2.98];
  const arm = (x: number) => [FRONT, REAR].some(a => Math.abs(Math.abs(x - a) - 0.45) < 0.01), axle = (x: number) => x === FRONT || x === REAR;
  const frame = X.map(x => [-RAIL, RAIL].map(y => [arm(x) || axle(x) ? 0.38 : 0.62, arm(x) ? 0.78 : 0.96].map(z => node([x, y, z], x < -2.4 ? 12 : (axle(x) ? 30 : 24) - (x < -1.3 ? 4 : 0) /* for the mudguards */, 'body', x > 1 ? 'front' : x < -1.2 ? 'rear' : 'cabin'))));
  const rails = frame.flat(2);
  frame.forEach((s, i) => {
    const own = s.flat(), next = frame[i + 1]?.flat() ?? [], material = X[i] > 2.6 ? 'frameEnd' : X[i] > FRONT + 0.4 ? 'frameRoot' : X[i] < REAR - 0.5 ? 'frameTail' : 'frame';
    own.forEach((a, k) => { for (const b of own.slice(k + 1)) join(a, b, X[i] < REAR - 0.5 ? 'frameTail' : 'frame'); for (const b of next) if (nodes[a].pos[1] === nodes[b].pos[1] || nodes[a].pos[2] === nodes[b].pos[2] || Math.abs(nodes[a].pos[2] - nodes[b].pos[2]) < 0.3) join(a, b, material); });
  });
  // Cross-members between the rails, corner to corner, and long flanges over every second section: against twisting and bending.
  frame.forEach((s, i) => { const next = frame[i + 1], after = frame[i + 2], end = X[i + 2] > 2.5 || X[i] < REAR - 0.5; if (next) for (const j of [0, 1]) for (const k of [0, 1]) join(s[j][k], next[1 - j][1 - k], X[i + 1] > 2.6 ? 'frameEnd' : 'cross'); if (after && !end) for (const j of [0, 1]) for (const k of [0, 1]) join(s[j][k], after[j][k], 'flange'); });
  hull([X.length, 2, 2], (i, j, k) => frame[i][j][k]);
  const towers = [FRONT, REAR].map(x => [-1, 1].map(s => {
    const n = node([x, s * 0.62, 1.08], 22, 'body', x > 0 ? 'front' : 'rear'), i = X.indexOf(x);
    for (const m of [frame[i - 1], frame[i], frame[i + 1]].flat(2)) if (nodes[m].pos[1] * s > 0 || nodes[m].pos[2] > 0.9) join(n, m, 'frame');
    return n;
  }));
  /** A cross bar with two rows of points, held by the end of the frame. */
  const guard = (x: number, low: number, high: number, ys: number[], kg: number, zone: string, end: number[], material: string) => {
    const bar = ys.map(y => [low, high].map(z => node([x - (Math.abs(y) > 1 ? 0.06 * Math.sign(x) : 0), y, z], kg / ys.length / 2, 'body', zone))), all = bar.flat();
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (dist(a, b) < 0.95) join(a, b, material); for (const b of near(a, end, 4)) join(a, b, material); });
    for (let j = 0; j + 1 < ys.length; j++) for (const s of [-1, 1]) square([bar[j][0], bar[j + 1][0], bar[j + 1][1], bar[j][1]], [s, 0, 0]);
    return all;
  };
  const rearBar = guard(TAIL + 0.03, 0.44, 0.78, [-1.12, -0.78, -RAIL, 0, RAIL, 0.78, 1.12], 60, 'rear', frame.slice(0, 2).flat(2), 'tailGuard'), frontBar = guard(3.08, 0.46, 0.78, [-1.02, -RAIL, RAIL, 1.02], 80, 'front', frame.slice(-2).flat(2), 'guard');
  const plate = [-2.2, -1.85, -1.5].flatMap(x => [-0.4, 0, 0.4].map(y => node([x, y, 1.17], 168 / 9, 'body', 'rear')));
  plate.forEach((a, i) => { for (const b of plate.slice(i + 1)) join(a, b, 'plate'); for (const b of near(a, rails.filter(r => nodes[r].pos[2] > 0.7), 6)) join(a, b, 'plateMount'); });
  for (const i of [0, 3]) for (const j of [0, 1]) square([plate[i + j], plate[i + j + 3], plate[i + j + 4], plate[i + j + 1]], [0, 0, 1]);
  /** A thin panel: rows of points, each also held by the points behind it, so that it cannot flap. */
  const sheet = (rows: V[][], kg: number, zone: string, behind: (n: number) => number[], out: (i: number, j: number) => V) => {
    const at = rows.map(r => r.map(p => node(p, kg / (rows.length * r.length), 'body', zone)));
    at.forEach((r, i) => r.forEach((n, j) => {
      for (const o of [at[i][j + 1], at[i + 1]?.[j], at[i + 1]?.[j + 1], at[i + 1]?.[j - 1]]) if (o !== undefined) join(n, o, 'skirt');
      for (const b of behind(n)) join(n, b, 'skirt');
      if (i && j) square([at[i - 1][j - 1], at[i][j - 1], n, at[i - 1][j]], out(i, j));
    }));
  };
  const upper = rails.filter(r => nodes[r].pos[2] > 0.7);
  for (const s of [-1, 1]) { // tanks, or on the right the batteries and the air tanks: tubes of eight points around, with nothing but air and diesel inside
    const ring: XY[] = [[0.6, 0.42], [0.88, 0.4], [1.13, 0.42], [1.15, 0.7], [1.13, 0.96], [0.88, 0.99], [0.6, 0.98], [0.6, 0.7]], tube = [-0.8, -0.45, -0.1, 0.26, 0.62].map(x => ring.map(([y, z]) => node([x, s * y, z], 130 / 40, 'body', 'cabin'))), all = tube.flat();
    tube.forEach((r, i) => r.forEach((n, k) => {
      join(n, r[(k + 1) % 8], 'tank'); join(n, r[(k + 2) % 8], 'tank'); if (k < 4) join(n, r[k + 4], 'tank');
      const next = tube[i + 1]; if (next) { join(n, next[k], 'tank'); join(n, next[(k + 1) % 8], 'tank'); join(n, next[(k + 7) % 8], 'tank'); square([n, next[k], next[(k + 1) % 8], r[(k + 1) % 8]], [0, s * (ring[k][0] + ring[(k + 1) % 8][0] - 1.76), ring[k][1] + ring[(k + 1) % 8][1] - 1.4]); }
      if (ring[k][0] < 0.7) for (const b of near(n, rails, 4)) join(n, b, 'tankMount');
      if (k > 1 && (i === 0 || i === 4)) square([r[0], r[k - 1], r[k], r[k]], [i ? 1 : -1, 0, 0]);
    }));
    const skin = all.filter(n => Math.abs(nodes[n].pos[1]) > 1), core = all.filter(n => Math.abs(nodes[n].pos[1]) < 0.9);
    sheet([0, 3, 6, 10, 13, 16].map(k => [0.38, 0.6, 0.92].map(z => [-0.98 + k * 0.1225 /* where the visible panel has points too */, s * 1.215, z])), 26, 'cabin', n => [...near(n, skin, 2), ...near(n, core, 2)], () => [0, s, 0]);
    // The mudguard above the rear wheel.
    const tower = towers[1][s > 0 ? 1 : 0], arc = range(0, Math.PI, 6).map(a => [REAR + 0.6 * Math.cos(a), RADIUS + 0.6 * Math.sin(a)]);
    sheet(arc.map(([x, z]) => [0.64, 0.92, 1.195].map(y => [x, s * y, z])), 24, 'rear', n => [...near(n, upper.filter(r => nodes[r].pos[1] * s > 0), 2), tower, ...near(n, upper.filter(r => nodes[r].pos[1] * s < 0), 1)], i => [arc[i][0] - REAR, 0, arc[i][1] - RADIUS]);
  }

  // The engine between the rails: a solid block.
  const block = [1.5, 2.55].flatMap(x => [-0.34, 0.34].flatMap(y => [0.5, 1.02].map(z => node([x, y, z], 1150 / 8, 'engine', 'engine'))));
  parts.push({ id: 'engine', label: 'engine' });
  block.forEach((a, i) => { for (const b of block.slice(i + 1)) join(a, b, 'engine'); for (const b of near(a, rails, 5)) join(a, b, 'engineMount'); });

  // The cab: a box of sheet metal and frames, hollow inside.
  const CX = [1.04, 1.48, 1.92, 2.36, 2.78, 3.12], CY = [-1.14, -0.6, 0, 0.6, 1.14], CZ = [1.2, 1.6, 2, 2.42, 2.86, 3.28];
  const cab = new Map<string, number>(), cell = new Map<number, V>();
  parts.push({ id: 'cab', label: 'cab', hull: true });
  CX.forEach((x, i) => CY.forEach((y, j) => CZ.forEach((z, k) => {
    if (i > 0 && i < 5 && j > 0 && j < 4 && k > 0 && k < 5) return;
    const front = x - 1.04, up = k === 5 ? roofAt(x) - 0.06 - (j === 0 || j === 4 ? 0.1 : 0) : z, back = (rake(up) * front) / 2.08 + (i === 5 && (j === 0 || j === 4) ? 0.14 : 0);
    const n = node([x - back, y * (k === 5 ? 0.95 : 1), up], (k === 0 ? 2.6 : k === 5 ? 0.7 : 1), 'cab', 'cab');
    cab.set([i, j, k].join(), n); cell.set(n, [i, j, k]);
  })));
  const ribs = new Map<string, number>(), DEEP = 0.14, INNER = 5; // kg each
  const walls = [...cab.values()], CAB = 1650 - 130 * INNER, sum = walls.reduce((s, n) => s + nodes[n].mass, 0);
  for (const n of walls) nodes[n].mass = r3(nodes[n].mass * CAB / sum);
  walls.forEach((a, q) => { for (const b of walls.slice(q + 1)) {
    const A = cell.get(a)!, B = cell.get(b)!, d = A.map((v, k) => Math.abs(v - B[k])), total = d[0] + d[1] + d[2];
    if (Math.max(...d) === 1 && total < 3) join(a, b, A[2] + B[2] === 0 ? 'cabFloor' : d[2] === 1 && total === 1 && (A[1] % 4 === 0) ? 'pillar' : 'cab');
  } });
  for (const axis of [0, 1, 2]) for (const end of [0, 1]) {
    const size = [6, 5, 6], [p, q] = [0, 1, 2].filter(k => k !== axis);
    for (let s = 0; s + 1 < size[p]; s++) for (let t = 0; t + 1 < size[q]; t++) {
      const c = (ds: number, dt: number) => { const v = [0, 0, 0]; v[axis] = end * (size[axis] - 1); v[p] = s + ds; v[q] = t + dt; return cab.get(v.join())!; };
      const four = [c(0, 0), c(1, 0), c(1, 1), c(0, 1)]; square(four, [0, 1, 2].map(k => (k === axis ? 2 * end - 1 : 0)));
      // An inner wall: one layer of points has nothing that keeps it flat, and the cab would sway and flap.
      const n = node([0, 1, 2].map(k => four.reduce((z, i) => z + nodes[i].pos[k], 0) / 4 + (k === axis ? (1 - 2 * end) * DEEP : 0)), INNER, 'cab', 'cab'); ribs.set([axis, end, s, t].join(), n);
      for (const i of four) join(n, i, 'cabRib');
      for (const o of [ribs.get([axis, end, s - 1, t].join()), ribs.get([axis, end, s, t - 1].join())]) if (o !== undefined) join(n, o, 'cabRib');
    }
  }
  // The wind panels behind it: a light edge held by the rear posts of the cab.
  for (const j of [0, 4]) {
    const s = j ? 1 : -1, edge = [1.2, 1.9, 2.6, 3.2].map(z => node([0.5, s * 1.13, z], 6, 'cab', 'cab')), post = [0, 2, 4, 5].map(k => cab.get([0, j, k].join())!), inner = [0, 2, 4, 5].map(k => cab.get([0, j ? 3 : 1, k].join())!);
    edge.forEach((a, k) => { join(a, post[k], 'panel'); join(a, inner[k], 'panel'); if (k < 3) { join(a, edge[k + 1], 'panel'); join(a, post[k + 1], 'panel'); join(edge[k + 1], post[k], 'panel'); } });
    for (let k = 0; k < 3; k++) square([edge[k], post[k], post[k + 1], edge[k + 1]], [0, s, 0]);
  }
  for (const [name, i, x] of [['rear', 0, 0.95], ['front', 4, 2.68]] as [string, number, number][]) for (const [side, j, k] of [['right', 1, 0], ['left', 3, 1]] as [string, number, number][]) {
    const s = X.indexOf(x), below = [frame[s - 1][k][1], frame[s][k][1], frame[s + 1][k][1], frame[s][1 - k][1]]; // the last one crosses over to the other rail, or the cab would swing sideways as if on hinges
    for (const c of [cab.get([i, j, 0].join())!, cab.get([i ? i - 1 : 1, j, 0].join())!]) for (const b of below) join(c, b, 'cabMount', { joint: `cab ${name} ${side} mount` });
  }

  // Doors and the bumper: thin trusses with an inner point behind every square.
  const panel = (id: string, label: string, rows: V[][], inward: V, kg: number, material: string) => {
    parts.push({ id, label });
    const first = nodes.length, w = rows[0].length, outer = rows.map(r => r.map(p => node(p, 0, id, 'panel'))), inner: number[][] = [];
    rows.forEach((_, i) => { for (let j = 0; j < w; j++) {
      if (j + 1 < w) join(outer[i][j], outer[i][j + 1], material);
      if (i + 1 < rows.length) join(outer[i][j], outer[i + 1][j], material);
      if (i + 1 < rows.length && j + 1 < w) { join(outer[i][j], outer[i + 1][j + 1], material); join(outer[i][j + 1], outer[i + 1][j], material); }
    } });
    for (let i = 0; i + 1 < rows.length; i++) { inner.push([]); for (let j = 0; j + 1 < w; j++) {
      const q = [outer[i][j], outer[i + 1][j], outer[i][j + 1], outer[i + 1][j + 1]], n = node([0, 1, 2].map(k => q.reduce((s, c) => s + nodes[c].pos[k], 0) / 4 + inward[k]), 0, id, 'panel');
      for (const c of q) join(n, c, material);
      if (j) join(n, inner[i][j - 1], material);
      if (i) join(n, inner[i - 1][j], material);
      inner[i].push(n); square([q[0], q[1], q[3], q[2]], inward.map(v => -v));
    } }
    for (let i = first; i < nodes.length; i++) nodes[i].mass = r3(kg / (nodes.length - first));
    const pin = (n: number, name: string, how: string, to: number[]) => { for (const b of near(n, to, 6)) join(n, b, how, { joint: `${id} ${name}` }); };
    return { outer, pin };
  };
  for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    const d = panel('doorF' + side, side === 'L' ? 'left door' : 'right door', range(DOOR.front - 0.04, DOOR.back + 0.04, 3).map(x => range(DOOR.low + 0.04, DOOR.high - 0.06, 4).map(z => [x - rake(z) * 0.3, s * (HALF - 0.075), z])), [0, -s * 0.06, 0], 60, 'panel');
    d.pin(d.outer[0][0], 'lower hinge', 'hinge', walls); d.pin(d.outer[0][3], 'upper hinge', 'hinge', walls); d.pin(d.outer[3][1], 'latch', 'doorLatch', walls); d.pin(d.outer[3][2], 'latch', 'doorLatch', walls);
    d.outer.forEach((row, i) => row.forEach((n, j) => { if (i % 3 === 0 ? (i ? j % 3 === 0 : j % 3) : j % 3 === 0) { const p = nodes[n].pos, deep = (c: number) => (p[1] - nodes[c].pos[1]) * s, slant = (c: number) => (deep(c) > 0.08 && dist(c, n) < 1 ? dist(c, n) / deep(c) : 99); for (const c of [...walls, ...ribs.values()].sort((a, c) => slant(a) - slant(c)).slice(0, 2)) join(n, c, 'seal', { joint: `doorF${side} latch` }); } })); // the rest of its edge
  }
  {
    const b = panel('frontBumper', 'front bumper', [-1.165, -0.9, -0.45, 0, 0.45, 0.9, 1.165].map(y => [0.4, 0.72, 1.04].map(z => [bumperX(Math.abs(y)) - 0.03, y, z])), [-0.07, 0, 0], 65, 'bumper');
    for (const [i, name] of [[1, 'right mount'], [2, 'inner right mount'], [4, 'inner left mount'], [5, 'left mount']] as [number, string][]) b.pin(b.outer[i][1], name, 'mount', frontBar);
  }

  // Suspension and steering, as in car.ts.
  const HUB = [48, 68], /* each of 5 points of a front and of a rear wheel, with its share of the axle: twin tires and the drive weigh more */ sprung = nodes.reduce((s, n) => s + n.mass, 0);
  { // what is still missing up to the full weight sits on the frame
    const rest = (MASS - 10 * (HUB[0] + HUB[1]) - sprung) / (rails.length - 4), end = (i: number) => nodes[i].pos[0] < -2.4; // two sections share the end
    for (const i of rails) nodes[i].mass = r3(nodes[i].mass + rest * (end(i) ? 0.5 : 1));
  }
  const body = nodes.reduce((s, n) => s + n.mass, 0), cg = nodes.reduce((s, n) => s + n.mass * n.pos[0], 0) / body, onFront = (cg - REAR) / (FRONT - REAR);
  for (const [name, ax, s] of [['FL', FRONT, 1], ['FR', FRONT, -1], ['RL', REAR, 1], ['RR', REAR, -1]] as [string, number, number][]) {
    const part = 'wheel' + name, first = nodes.length, i = X.indexOf(ax), k = s > 0 ? 1 : 0, front = ax > 0;
    parts.push({ id: part, label: `${front ? 'front' : 'rear'} ${s > 0 ? 'left' : 'right'} wheel` });
    const hub = (x: number, y: number, z: number) => node([x, s * y, z], HUB[front ? 0 : 1], part, 'suspension');
    const inner = hub(ax, 0.88, RADIUS), outer = hub(ax, 1.16, RADIUS), top = hub(ax, 0.84, 0.76), bottom = hub(ax, 0.84, 0.36), steerArm = hub(ax - 0.3, 0.84, 0.38);
    for (let a = first; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) join(a, b, 'upright');
    const links: number[] = [], link = (a: number, b: number, arm: string) => { links.push(beams.length); join(a, b, arm === 'steering rod' ? 'steering' : 'arm', { joint: `${part} ${arm}` }); };
    for (const d of [-1, 1]) { link(bottom, frame[i + d][k][0], 'lower arm'); link(top, frame[i + d][k][1], 'upper arm'); }
    link(steerArm, frame[i - 1][k][0], 'steering rod');
    const load = body * G * (front ? onFront : 1 - onFront) / 2, SPRING = 230000;
    struts.push({ a: 'n' + top, b: 'n' + towers[front ? 0 : 1][k], k: SPRING, damping: 36000, preload: Math.round(load * 1.1), travel: 0.1, break: 0.6 });
    struts.push({ a: 'n' + steerArm, b: 'n' + frame[i][k][0], k: 5000, damping: 0, preload: 0, travel: 0.17, break: 0.6 });
    wheels.push({
      name, right: 'n' + (s > 0 ? inner : outer), left: 'n' + (s > 0 ? outer : inner), top: 'n' + top, bottom: 'n' + bottom, torqueMounts: ['n' + frame[i - 1][k][0], 'n' + frame[i + 1][k][0]],
      radius: RADIUS, width: front ? 0.32 : 0.6, inertia: front ? 11 : 20, brake: front ? 21000 : 6000, driven: !front, handbrake: !front, steerRod: front ? links[4] : -1, steerSign: -s, links,
    });
  }
  return { name: 'truck', heft: r3(HEFT), power: 2.6, grip: 0.64, tail: 1.5, materials, nodes, beams, surface, struts, wheels, parts, frame: { front: 'n' + frame[X.indexOf(0.95)][1][0], back: 'n' + frame[X.indexOf(-0.95)][1][0] }, engine: block.map(i => 'n' + i) };
}

/** The bumper's front, at this distance from the middle. */
function bumperX(y: number) { return NOSE + 0.05 - 0.42 * Math.max(0, (y - 0.55) / 0.7) ** 2.4; }

const SHEET = [2048, 1536], TILE = 0.32;
export function truckBody(): BodyMesh[] {
  const { grid, box, meshes } = collect(1.6);
  const GAP = 0.005;

  // ---- The cab's sides and front are one surface that runs around it, from the rear edge to the middle of the front.
  const RADIUS_X = 0.42, RADIUS_Y = 0.5, turn = range(0, Math.PI / 2, 10);
  const plan: XY[] = [...range(BACK, NOSE - RADIUS_X, 26).slice(0, -1).map(x => [x, HALF] as XY), ...turn.map(a => [NOSE - RADIUS_X + RADIUS_X * Math.sin(a), HALF - RADIUS_Y + RADIUS_Y * Math.cos(a)] as XY), ...range(HALF - RADIUS_Y, 0, 9).slice(1).map(y => [NOSE + 0.03 * (1 - (y / (HALF - RADIUS_Y)) ** 2), y] as XY)];
  const insert = (x: number) => { const i = plan.findIndex((p, k) => k && plan[k - 1][0] < x && p[0] > x && p[1] === HALF); if (i > 0) plan.splice(i, 0, [x, HALF]); };
  const WINDOW = { front: 2.72, back: 1.84, low: 1.98, high: 2.68 }, SCREEN = { low: 1.94, high: 2.86 }, GRILLE = { low: 1.2, high: 1.78, y: 0.72 };
  for (const x of [DOOR.back - GAP, DOOR.back + GAP, DOOR.front - GAP, DOOR.front + GAP, WINDOW.front, WINDOW.back, WINDOW.back - 0.02]) insert(x);
  const sides = plan.filter(p => p[1] === HALF).length;
  const heights = withKeys(range(FLOOR, 3.18, 26), [DOOR.low - GAP, DOOR.low + GAP, DOOR.high - GAP, DOOR.high + GAP, WINDOW.low, WINDOW.high, SCREEN.low, SCREEN.high, GRILLE.low, GRILLE.high, 1.49], 0.025);
  /** How far this place is around toward the front: 0 on the side, 1 on the front. */
  const ahead = (x: number) => Math.min(1, Math.max(0, (x - BACK) / (NOSE - BACK)));
  const wall = ([x, y]: XY, z: number): P => [x - rake(z) * ahead(x), y - 0.03 * Math.max(0, z - 2.3) * (y / HALF), z];
  const inDoor = (x: number, z: number) => x > DOOR.back + GAP && x < DOOR.front - GAP && z > DOOR.low + GAP && z < DOOR.high - GAP;
  grid(plan.map(p => heights.map(z => wall(p, z))), (i, j, _m, side) => {
    const x = (plan[i][0] + plan[i + 1][0]) / 2, y = (plan[i][1] + plan[i + 1][1]) / 2, z = (heights[j] + heights[j + 1]) / 2, lr = side > 0 ? 'L' : 'R';
    if (i + 1 < sides) {
      if (inDoor(x, z)) return x > WINDOW.back && x < WINDOW.front && z > WINDOW.low && z < WINDOW.high ? { kind: 'glass', pane: 'front' + lr, part: 'doorF' + lr } : { kind: 'paint', part: 'doorF' + lr };
      if (x > DOOR.back - GAP && x < DOOR.front + GAP && z > DOOR.low - GAP && z < DOOR.high + GAP) return { kind: 'seam', part: 'cab' };
      return { kind: z < FLOOR + 0.09 ? 'trim' : 'paint', part: 'cab' };
    }
    if (z > SCREEN.low && z < SCREEN.high) return y > HALF - 0.1 ? { kind: 'paint', part: 'cab' } : { kind: 'glass', pane: 'windscreen', part: 'cab' };
    if (z > GRILLE.low && z < GRILLE.high && y < GRILLE.y) return { kind: Math.abs(z - 1.49) < 0.02 ? 'paint' : 'trim', part: 'cab' };
    return { kind: 'paint', part: 'cab' };
  });
  // The roof: from the top of the walls inward and up, highest at the rear.
  const top = plan.map(p => wall(p, 3.18)), run = [0]; for (let i = 1; i < top.length; i++) run.push(run[i - 1] + Math.hypot(top[i][0] - top[i - 1][0], top[i][1] - top[i - 1][1]));
  const share = [0, 0.03, 0.08, 0.15, 0.25, 0.4, 0.6, 0.8, 1], over = (i: number, t: number): P => { // every edge point has its own place on the middle line, so the lines never cross
    const p = top[i], x = lerp(p[0], lerp(BACK, 2.6, run[i] / run[top.length - 1]), t), y = p[1] * (1 - t), deep = t * Math.hypot(p[1], 0.35);
    return [x, y, p[2] + (roofAt(x) - p[2]) * Math.sin(Math.min(1, deep / 0.3) * Math.PI / 2) + 0.03 * (1 - (y / HALF) ** 2) * Math.min(1, deep / 0.3)];
  };
  grid(top.map((_, i) => share.map(t => over(i, t))), () => ({ kind: 'paint', part: 'cab' }));
  // The back wall, up to the roof, and the floor.
  const rim = share.map(t => over(0, t));
  grid(rim.map(p => range(FLOOR, p[2], 7).map(z => [lerp(BACK, p[0], Math.max(0, (z - 3.1) / 0.5)), p[1], z] as P)), () => ({ kind: 'paint', part: 'cab' }), true, true);
  grid(plan.map(([x, y]) => [0, 0.5, 1].map(t => [x, y * (1 - t), FLOOR] as P)), () => ({ kind: 'liner', part: 'cab' }));
  // Panels behind the cab that lead the air to the trailer, and the lip above the windscreen.
  grid(range(0.6, BACK, 2).map(x => range(1.22, 3.24, 8).map(z => [x, HALF - 0.02 - 0.03 * Math.max(0, z - 2.3) - (BACK - x) * 0.04, z] as P)), () => ({ kind: 'paint', part: 'cab' }));
  grid(range(0, 1.02, 8).map(y => [[2.86, 0.03], [2.9, 0.2], [2.93, 0.24], [2.96, 0.2], [2.9, 0.03]].map(([z, out]) => { const x = NOSE - 0.16 * Math.max(0, (y - 0.6) / 0.42) ** 2; return [x - rake(z) + out, y, z] as P; })), () => ({ kind: 'plastic', part: 'cab' }));

  // ---- The bumper with the lamps, and the steps in front of the wheels
  const LAMP = { low: 0.66, high: 0.88, from: 0.62, to: 1.12 }, bump = withKeys(range(0, HALF + 0.01, 16), [LAMP.from, LAMP.to, 0.5], 0.03), rows = [0.36, 0.4, 0.5, 0.54, 0.6, LAMP.low, 0.77, LAMP.high, 0.98, 1.06, 1.1];
  const face = (y: number, z: number): P => [bumperX(y) - (z < 0.38 ? 0.06 : 0) - (z > 1.08 ? 0.03 : 0), y, z];
  const corner = bumperX(HALF + 0.01), column: ((z: number) => P)[] = [...bump.map(y => (z: number) => face(y, z)), ...range(corner, 2.46, 4).slice(1).map(x => (z: number): P => [x, HALF + 0.01, z])];
  grid(column.map(c => rows.map(c)), (i, j) => {
    const z = (rows[j] + rows[j + 1]) / 2, y = i + 1 < bump.length ? (bump[i] + bump[i + 1]) / 2 : 9;
    if (y > LAMP.from && y < LAMP.to && z > LAMP.low && z < LAMP.high) return { kind: 'lamp', part: 'frontBumper' };
    return { kind: z < 0.52 || (y < 0.5 && z > 0.53 && z < 0.98) || (y === 9 && z < 0.98) ? 'trim' : 'paint', part: 'frontBumper' };
  });
  grid(range(0, HALF - 0.03, 6).map(y => [2.5, NOSE - 0.2].map(x => [x, y, 0.42] as P)), () => ({ kind: 'liner', part: 'frontBumper' }));
  for (const z of [0.52, 0.8]) box(2.5, 2.92, HALF - 0.16, HALF + 0.03, z, z + 0.03, 0, 'metal', 'frontBumper');

  // ---- Inside the cab
  const inside = (kind: string): [number, string, string] => [0, kind, 'cab'];
  box(2.75, 3.02, 0, 1.08, 1.62, 1.92, ...inside('interior'));                      // dashboard
  box(1.86, 2.36, 0.32, 0.92, 1.3, 1.62, ...inside('interior')); box(1.8, 1.94, 0.32, 0.92, 1.62, 2.34, -0.12, 'interior', 'cab'); box(1.74, 1.82, 0.5, 0.74, 2.36, 2.54, ...inside('interior')); // seats
  box(BACK + 0.06, 1.66, 0, 1.12, 1.3, 1.62, ...inside('interior')); box(BACK + 0.04, 1.56, 0, 1.12, 2.7, 2.78, ...inside('interior')); // two bunks
  box(2.0, 2.75, 0, 0.25, 1.3, 1.45, ...inside('interior'));                        // engine tunnel
  for (const s of ['L', 'R'] as const) { // inside of the doors, and the mirrors
    const y = s === 'L' ? 1 : -1, part = 'doorF' + s, side = (rows: P[][], kind: string) => grid(rows.map(r => r.map(p => [p[0], p[1] * y, p[2]] as P)), () => ({ kind, part }), false);
    side(range(DOOR.back + 0.02, DOOR.front - 0.02, 5).map(x => range(DOOR.low + 0.02, 1.96, 4).map(z => [x, HALF - 0.07, z])), 'interior');
    for (const [z0, z1] of [[2.02, 2.42], [2.46, 2.7]]) {
      const [x0, x1, y0, y1] = [2.8, 2.92, HALF + 0.06, HALF + 0.3], c = (a: number, b: number, z: number): P => [a, b, z];
      side([[c(x0, y0, z0), c(x0, y0, z1)], [c(x1, y0 + 0.02, z0), c(x1, y0 + 0.02, z1)], [c(x1 - 0.02, y1, z0), c(x1 - 0.02, y1, z1)], [c(x0, y1, z0), c(x0, y1, z1)], [c(x0, y0, z0), c(x0, y0, z1)]], 'plastic');
      for (const z of [z0, z1]) side([[c(x0, y0, z), c(x0, y1, z)], [c(x1, y0 + 0.02, z), c(x1 - 0.02, y1, z)]], 'plastic');
    }
    for (const z of [2.08, 2.64]) side([[[2.84, HALF - 0.05, z], [2.84, HALF - 0.05, z + 0.03]], [[2.84, HALF + 0.08, z], [2.84, HALF + 0.08, z + 0.03]]], 'plastic');
  }

  // ---- The frame and what hangs on it
  const metal = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind = 'metal') => { for (const [a, b] of split(x0, x1)) box(a, b, y0, y1, z0, z1, 0, kind); };
  function split(x0: number, x1: number): XY[] { const n = Math.max(1, Math.round((x1 - x0) / 0.24)), r = range(x0, x1, n); return r.slice(1).map((v, i) => [r[i], v]); }
  metal(TAIL + 0.02, 3, RAIL - 0.08, RAIL + 0.02, 0.7, 0.96); // rails
  for (const x of [TAIL + 0.02, -1.15, -0.2, 0.8]) metal(x, x + 0.08, 0, RAIL - 0.08, 0.74, 0.92);
  // The engine under the cab: seen from below, and once the cab is gone.
  box(1.48, 2.57, 0, 0.36, 0.48, 1.04, 0, 'metal', 'engine'); box(1.6, 2.4, 0.08, 0.26, 1.04, 1.1, 0, 'plastic', 'engine');
  metal(2.66, 2.74, 0, 0.44, 0.5, 1.06, 'plastic'); // radiator
  { // fifth wheel: a plate with a slot, tilted a little
    const ring = (a: number, r: number): P => [-1.85 + r * Math.cos(a), r * 0.95 * Math.sin(a), 1.2 + 0.03 * Math.cos(a)];
    grid(range(0, Math.PI * 0.94, 16).map(a => [0.09, 0.3, 0.47].map(r => ring(a, r))), () => ({ kind: 'metal' }));
    grid(range(0, Math.PI, 16).map(a => [ring(a, 0.47), [ring(a, 0.47)[0], ring(a, 0.47)[1], 1.12] as P]), () => ({ kind: 'metal' }));
    metal(-2.05, -1.65, 0.28, 0.42, 0.96, 1.16);
  }
  { // tanks: rounded boxes, behind painted skirts that leave them visible from above and below
    const at = (a: number): XY => { const c = Math.cos(a), s = Math.sin(a), e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.5; return [0.88 + 0.29 * e(c), 0.7 + 0.29 * e(s)]; }, round = range(0, 2 * Math.PI, 24);
    grid(range(-0.82, 0.64, 9).map(x => round.map(a => [x, ...at(a)] as P)), i => ({ kind: i % 4 > 1 ? 'plastic' : 'metal' }));
    for (const x of [-0.82, 0.64]) grid(round.map(a => [[x, ...at(a)], [x, 0.88, 0.7]] as P[]), () => ({ kind: 'metal' }));
    grid(range(-0.98, 0.98, 16).map(x => [0.34, 0.38, 0.6, 0.84, 0.92, 0.95].map((z, k) => [x, HALF - [0.03, 0.005, 0, 0, 0.01, 0.05][k], z] as P)), (_i, j) => ({ kind: j < 2 ? 'trim' : 'paint' }));
  }
  // Mudguards: at the front they hang on the cab, at the rear on the frame.
  const guard = (x: number, y0: number, y1: number, r: number, from: number, to: number, part: string) => {
    const at = (a: number, y: number): P => [x + r * Math.cos(a), y, RADIUS + r * Math.sin(a)];
    grid(range(from, to, 20).map(a => [at(a, y0), at(a, lerp(y0, y1, 0.33)), at(a, lerp(y0, y1, 0.67)), at(a, y1), [x + (r - 0.05) * Math.cos(a), y1 + 0.005, RADIUS + (r - 0.05) * Math.sin(a)] as P]), () => ({ kind: 'plastic', part }));
  };
  guard(FRONT, 0.8, HALF - 0.01, 0.6, 0.05, Math.PI + 0.35, 'cab'); guard(REAR, 0.6, HALF, 0.6, -0.1, Math.PI + 0.1, 'body');
  // Tail: lamps on a bar, the plate and the underrun guard.
  for (let k = 0; k < 5; k++) metal(TAIL - 0.02, TAIL + 0.05, k * 0.224, (k + 1) * 0.224, 0.42, 0.56, 'plastic');
  const tail = (y0: number, y1: number, z0: number, z1: number, kind: string, x = TAIL - 0.03) => grid(range(y0, y1, 4).map(y => range(z0, z1, 2).map(z => [x, y, z] as P)), () => ({ kind }));
  metal(TAIL - 0.01, TAIL + 0.1, 0.5, 1.02, 0.64, 0.82, 'plastic'); tail(0.52, 1, 0.66, 0.8, 'tail'); tail(0, 0.26, 0.64, 0.76, 'plate');

  // ---- texture coordinates: the painted parts are seen from the side, the front, the rear and above
  const ZL = 0.33, px = 330, end = -1, VIEWS: Record<string, { px: number; at: XY; a: number; b: number; from: XY; flip?: boolean }> = {
    side: { px, at: [12, 12], a: 0, b: 2, from: [end, ZL] }, front: { px, at: [1426, 12], a: 1, b: 2, from: [0, ZL] },
    top: { px, at: [12, 1112], a: 0, b: 1, from: [end, 0] }, rear: { px: 110, at: [1860, 12], a: 1, b: 2, from: [0, ZL] },
    lamp: { px: 800, at: [1426, 1220], a: 1, b: 2, from: [LAMP.from - 0.01, LAMP.low - 0.01] }, tail: { px: 800, at: [1426, 1410], a: 1, b: 2, from: [0.51, 0.65] },
    plate: { px: 1000, at: [1440, 1050], a: 1, b: 2, from: [0.262, 0.635], flip: true },
  };
  return [...meshes.values()].map(m => ({ kind: m.kind, part: m.part, pane: m.pane, ...(m.kind === 'glass' ? { pos: m.pos, idx: m.idx } : unwrap(m, VIEWS, (x, top, z) => (m.kind in VIEWS ? m.kind : top === 2 && z > 3 ? 'top' : top === 0 ? (x > 2.3 ? 'front' : 'rear') : 'side'))) }));
}

function unwrap(m: { kind: string; pos: number[]; idx: number[] }, views: Record<string, { px: number; at: XY; a: number; b: number; from: XY; flip?: boolean }>, pick: (x: number, top: number, z: number) => string) {
  const sheet = ['paint', 'trim', 'lamp', 'tail', 'plate'].includes(m.kind), pos: number[] = [], uv: number[] = [], seen = new Map<string, number>();
  const idx = m.idx.map((_, t) => {
    const c = [0, 1, 2].map(k => { const v = m.idx[t - t % 3 + k] * 3; return m.pos.slice(v, v + 3); }), [u, w] = [1, 2].map(k => c[k].map((v, q) => v - c[0][q]));
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map(Math.abs), top = n.indexOf(Math.max(...n)), view = sheet ? pick((c[0][0] + c[1][0] + c[2][0]) / 3, top, c[0][2]) : '';
    const p = c[t % 3], key = `${m.idx[t]} ${sheet ? view : top}`;
    if (!seen.has(key)) {
      seen.set(key, pos.length / 3); pos.push(...p);
      if (sheet) {
        const { px, at, a, b, from, flip } = views[view], s = flip ? from[0] - p[a] : Math.abs(p[a] - (a ? 0 : from[0])) - (a ? from[0] : 0);
        uv.push((at[0] + s * px) / SHEET[0], 1 - (at[1] + ((b === 1 ? Math.abs(p[b]) : p[b]) - from[1]) * px) / SHEET[1]);
      } else uv.push(p[top === 0 ? 1 : 0] / TILE, p[top === 2 ? 1 : 2] / TILE);
    }
    return seen.get(key)!;
  });
  return { pos, idx, uv: uv.map(v => Math.round(v * 1e4) / 1e4) };
}
