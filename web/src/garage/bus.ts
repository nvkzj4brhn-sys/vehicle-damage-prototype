// A low-floor city bus with two axles: a shell of tubes and sheet metal around a ladder frame, the engine at the very back, two doors on the
// right. Metres and kilograms; x points forward, z up, and x = 0 is the middle between the axles.
// Simplified: a real one has rigid axles on air bags and no separate frame. This one hangs on arms like the truck, so that it shares its wheels and steering.
import type { CarFile } from '../sim.ts';
import type { Leaf } from '../doors.ts';
import type { BodyMesh } from '../skin.ts';
import { G, r3, workshop, type V } from './heavy.ts';
import { onSheet, SERVICE, type View } from './livery.ts';
import { collect, lerp, range, withKeys, type P, type XY } from './mesh.ts';

export const BUS = { nose: 5.12, tail: -5.55, half: 1.25, low: 0.3, floor: 0.36, high: 3, deck: 0.92 }; // deck: the raised floor at the back, above the engine
const FRONT = 2.65, REAR = -2.65, RADIUS = 0.5, RAIL = 0.42, MASS = 11200, HEFT = MASS / 1400, ARCH = 0.58;
/** The doors: from where to where along the right side. */
export const DOORS = [{ id: 'doorFR', label: 'front door', back: 3.34, front: 4.52 }, { id: 'doorMR', label: 'middle door', back: -0.22, front: 1.12 }] as const;
/** The seats in pairs: x, how high the floor is there, and on which side: 1 left, 2 right, 3 both. */
const BENCHES: XYZ[] = [[-5.3, BUS.deck, 3], [-4.45, BUS.deck, 3], [-1.55, BUS.floor, 3], [-0.85, BUS.floor, 1], [-0.15, BUS.floor, 1], [0.55, BUS.floor, 1], [1.3, BUS.floor, 3]];
/** Where the passengers are: x, y and z of the hips of somebody who sits, or of the soles of somebody who stands in the aisle. The seats above the wheels stay empty: test dummies sit there, and feet would end up in the wheel housing. `bench`: who sits side by side. */
export const PLACES: { x: number; y: number; z: number; bench: number }[] = [
  ...BENCHES.flatMap(([x, z, sides], k) => [1, -1].flatMap(s => (sides & (s > 0 ? 1 : 2) ? [0.965, 0.57].map(y => ({ x: x + 0.14, y: s * y, z: z + 0.45, bench: k * 2 + +(s > 0) })) : []))),
  ...[-2.9, -2.1, -1.2, -0.4].map(x => ({ x, y: 0, z: BUS.floor, bench: -1 })), { x: -0.8, y: -0.75, z: BUS.floor, bench: -1 },
];
const DOOR = { low: 0.36, high: 2.4 }, THICK = 0.034; // THICK: of a leaf
/** How far the front leans back at height z. */
const rake = (z: number) => 0.13 * Math.max(0, (z - 1.05) / 1.9) ** 1.2;

export function makeBus(): CarFile {
  const shop = workshop(), { node, nodes, beams, surface, parts, struts, wheels, weight, ladder, tower, shell, panel, lump, bracket, wheel, near, join } = shop;
  const materials: CarFile['materials'] = {
    frame: { k: 2.4e7, damping: 2200, yield: 230000, break: 0.4 },
    frameEnd: { k: 1.4e7, damping: 2100, yield: 125000, break: 0.5 },     // the ends fold first
    cross: { k: 1.2e7, damping: 1500, yield: 24000, break: 0.4 },
    flange: { k: 2.1e7, damping: 2000, yield: 45000, break: 0.4 },
    floor: { k: 5.5e6, damping: 740, yield: 80000, break: 0.5 },
    pan: { k: 1.9e6, damping: 260, yield: 7000, break: 0.3 },             // the sheet metal of the underside, between the tubes: it dents, folds and tears
    bolt: { k: 3e6, damping: 500, yield: 16000, break: 0.35 },
    floorMount: { k: 6e6, damping: 900, yield: 80000, break: 0.5 },
    wall: { k: 2.4e6, damping: 420, yield: 20000, break: 0.55 },
    post: { k: 3.4e6, damping: 480, yield: 42000, break: 0.55 },          // the uprights and the long tubes along the edges
    roof: { k: 2.2e6, damping: 400, yield: 13000, break: 0.6 },
    rib: { k: 1.6e6, damping: 320, yield: 9000, break: 0.7 },
    engine: { k: 1.2e7, damping: 1600, yield: 6e6, break: 0.5 },
    engineMount: { k: 4e6, damping: 3000, yield: 70000, break: 0.3, wear: 0.24 },
    panel: { k: 1.2e6, damping: 180, yield: 5000, break: 0.6 },
    bumper: { k: 5e5, damping: 130, yield: 8000, break: 0.6 },
    arm: { k: 9e6, damping: 12000, yield: 800000, break: 0.06, wear: 0.06 },
    upright: { k: 9e6, damping: 1500, yield: 900000, break: 0.5 },
    steering: { k: 8e6, damping: 12000, yield: 300000, break: 0.2 },
    hinge: { k: 6e5, damping: 90, yield: 22000, break: 0.35, wear: 0.4 },
    doorLatch: { k: 6e5, damping: 90, yield: 5000, break: 0.14 },
    seal: { k: 9e5, damping: 180, yield: 3000, break: 0.6 },
    mount: { k: 7e5, damping: 90, yield: 11000, break: 0.12 },
  };
  const zoned = (x: number) => (x > 2.2 ? 'front' : x < -2.2 ? 'rear' : 'cabin');

  // The frame below the floor.
  const X = [-5.4, -4.75, -4.0, REAR - 0.45, REAR, REAR + 0.45, -1.35, -0.4, 0.55, 1.45, FRONT - 0.45, FRONT, FRONT + 0.45, 3.9, 4.7];
  const arm = (x: number) => [FRONT, REAR].some(a => Math.abs(Math.abs(x - a) - 0.45) < 0.01), axle = (x: number) => x === FRONT || x === REAR;
  const frame = ladder(X, RAIL, {
    z: x => (arm(x) || axle(x) ? [0.38, arm(x) ? 0.78 : 0.96] : [0.26, 0.56]), mass: x => (axle(x) || arm(x) ? 32 : 25), zone: zoned,
    own: i => (X[i] > 4 || X[i] < -5 ? 'frameEnd' : 'frame'), next: i => (X[i] > 3.5 || X[i] < -5 ? 'frameEnd' : 'frame'), cross: i => (X[i + 1] > 4 || X[i] < -5 ? 'frameEnd' : 'cross'), flange: i => (X[i + 2] > 4 || X[i] < -5 ? '' : 'flange'),
  }), rails = frame.flat(2);
  const towers = [FRONT, REAR].map(x => [-1, 1].map(s => tower(frame, X.indexOf(x), [x, s * 0.62, 1.08], 48, zoned(x))));

  // The body: rings of points from the floor over the sides to the roof. Over a wheel the lower corner is pushed up and in, around the wheel housing.
  const { nose, tail, half, high } = BUS, BX = [tail + 0.05, -4.8, -4.05, REAR - 0.62, REAR, REAR + 0.62, -1.15, DOORS[1].back - 0.03, DOORS[1].front + 0.03, FRONT - 0.62, FRONT, FRONT + 0.62, DOORS[0].front + 0.03, nose - 0.05], BY = [-half + 0.03, -0.62, 0, 0.62, half - 0.03], BZ = [BUS.floor, 1.02, 1.7, 2.38, high - 0.06];
  const last = BX.length - 1, kg = 3300, INNER = 4;
  const open = (axis: number, end: number, s: number, t: number) => axis === 1 && end === 0 && (s === 7 || s === last - 2) && t < 3; // a doorway
  const body = shell([BX.length, 5, 5], (i, j, k) => {
    const x = BX[i], over = axle(x), side = j === 0 || j === 4, edge = side ? 0.12 : 0;
    const z = over && k === 0 ? (side ? 1.06 : BUS.floor) : over && side && k === 1 ? 1.16 : k === 4 && side ? BZ[4] - 0.08 : k === 0 && x < REAR - 0.5 && !side ? BUS.floor + 0.14 : BZ[k];
    const y = over && k === 0 && side ? Math.sign(BY[j]) * 0.66 : BY[j] * (k === 4 && side ? 0.93 : k === 3 && side ? 0.985 : 1);
    return { pos: [x - (i === last ? rake(z) + edge : 0) + (i === 0 ? edge * 0.6 : 0), y, z], mass: k === 0 ? 2.4 : k === 4 ? 1.1 : 1, zone: zoned(x) };
  }, {
    part: 'body', zone: 'cabin', kg, deep: 0.13, inner: INNER,
    how: (A, B, d) => {
      const right = A[1] === 0 && B[1] === 0, low = Math.min(A[0], B[0]), door = right && d[0] === 1 && (low === 7 || low === last - 2) && Math.min(A[2], B[2]) < 3;
      if (door && !(d[2] === 0 && (A[2] === 0 || A[2] === 3))) return '';                              // nothing crosses a doorway but its sill and the beam above
      return A[2] + B[2] === 0 ? (A[1] % 4 || B[1] % 4 ? 'pan' : 'floor') : d[0] + d[1] + d[2] === 1 && (d[2] === 1 && A[1] % 4 === 0 || d[0] === 1 && (A[1] % 4 === 0 || A[2] % 4 === 0)) ? 'post' : A[2] === 4 && B[2] === 4 ? 'roof' : 'wall';
    },
    rib: (axis, end, s, t) => (open(axis, end, s, t) ? '' : axis === 2 && !end ? 'pan' : 'rib'),
  });
  // The underside: one more point in the middle of every field, where the sheet metal is hit.
  const pans = new Map<string, number>(), level = (n: number) => nodes[n].pos[2] < 0.6;
  for (let i = 0; i < last; i++) for (let j = 0; j < 4; j++) {
    const four = [body.get(i, j, 0), body.get(i + 1, j, 0), body.get(i + 1, j + 1, 0), body.get(i, j + 1, 0)], mid = four.map(m => nodes[m].pos), ids = new Set(four.map(m => 'n' + m)); if (!four.every(level)) continue; // the wheel housings
    const kept = surface.filter(t => !t.every(id => ids.has(id))); surface.splice(0, surface.length, ...kept);
    const n = node([0, 1, 2].map(k => mid.reduce((z, p) => z + p[k], 0) / 4 - (k === 2 ? 0.02 : 0)) as V, 4, 'body', zoned(mid[0][0])); pans.set(`${i},${j}`, n);
    for (const [k, m] of four.entries()) { join(n, m, 'pan'); surface.push([n, four[(k + 1) % 4], m].map(v => 'n' + v)); }
    for (const o of [body.ribs.get(['2', 0, i, j].join()), pans.get(`${i - 1},${j}`), pans.get(`${i},${j - 1}`)]) if (o !== undefined) join(n, o, 'pan');
  }
  const under = [...body.walls.filter(n => nodes[n].pos[2] < 1.1), ...[...body.ribs].filter(([k]) => k.startsWith('2,0')).map(([, n]) => n)], posts = body.walls.concat([...body.ribs.values()]);
  const sides = body.walls.filter(n => level(n) && Math.abs(nodes[n].pos[1]) > 1), beside = (n: number) => near(n, sides.filter(m => nodes[m].pos[1] * nodes[n].pos[1] > 0), 3);
  for (const n of rails) { for (const b of near(n, under, 4)) join(n, b, 'bolt'); for (const b of beside(n)) join(n, b, 'floorMount'); } // bolts to the sheet metal, cross-beams out to the tubes along the sides
  for (const [a, pair] of towers.entries()) for (const [k, n] of pair.entries()) for (const b of near(n, body.walls.filter(m => nodes[m].pos[1] * (k ? 1 : -1) > 0 && Math.abs(nodes[m].pos[0] - [FRONT, REAR][a]) < 0.7), 6)) join(n, b, 'floorMount'); // the wheel housings

  // The engine at the back, across the frame's end.
  parts.push({ id: 'engine', label: 'engine' });
  const block = lump([-5.05, -4.15], [-0.34, 0.34], [0.42, 0.84], 1050, 'engine', 'engine', rails, 5, 'engine', 'engineMount');

  // Two doors with two leaves each, drawn as one, and the bumpers.
  for (const d of DOORS) {
    const y = -half + 0.03, p = panel(d.id, d.label, range(d.front - 0.05, d.back + 0.05, 2).map(x => range(DOOR.low + 0.05, DOOR.high - 0.05, 4).map(z => [x, y * (z > 2 ? 0.988 : 1), z])), [0, 0.05, 0], 85, 'panel');
    for (const j of [0, 2, 4]) p.pin(p.outer[0][j], ['lower', 'middle', 'upper'][j / 2] + ' hinge', 'hinge', posts);
    for (const j of [0, 2, 4]) p.pin(p.outer[2][j], 'latch', 'doorLatch', posts);
    p.seal(posts, -1, (i, j) => (i === 1 ? j % 4 === 0 : j > 0 && j < 4));
  }
  for (const [id, label, s] of [['frontBumper', 'front bumper', 1], ['rearBumper', 'rear bumper', -1]] as const) {
    const b = panel(id, label, [-1.19, -0.8, -0.4, 0, 0.4, 0.8, 1.19].map(y => [0.36, 0.6, 0.82].map(z => [s > 0 ? noseAt(Math.abs(y)) + 0.01 : tail - 0.03 + (Math.abs(y) > 1 ? 0.05 : 0), y, z])), [-s * 0.07, 0, 0], 55, 'bumper');
    const end = [...frame.slice(s > 0 ? -2 : 0, s > 0 ? undefined : 2).flat(2), ...body.walls.filter(n => (nodes[n].pos[0] - (s > 0 ? 4.6 : -5.2)) * s > 0 && nodes[n].pos[2] < 1.2)];
    for (const [i, name] of [[1, 'right mount'], [2, 'inner right mount'], [4, 'inner left mount'], [5, 'left mount']] as [number, string][]) b.pin(b.outer[i][1], name, 'mount', end);
  }

  const hold = [-1, 1].map(s => bracket(FRONT, s, frame, X.indexOf(FRONT)));
  const HUB = [54, 74], rest = (MASS - 10 * (HUB[0] + HUB[1]) - weight()) / (rails.length + sides.length + 0.25 * (under.length - sides.length)); // what is still missing up to the full weight: seats, tanks, pipes and all the rest, low down
  for (const i of [...rails, ...under]) nodes[i].mass = r3(nodes[i].mass + rest * (rails.includes(i) || sides.includes(i) ? 1 : 0.25));
  const sprung = weight(), cg = nodes.reduce((s, n) => s + n.mass * n.pos[0], 0) / sprung, onFront = (cg - REAR) / (FRONT - REAR);
  for (const [name, ax, s] of [['FL', FRONT, 1], ['FR', FRONT, -1], ['RL', REAR, 1], ['RR', REAR, -1]] as [string, number, number][]) {
    const front = ax > 0;
    wheel(name, `${front ? 'front' : 'rear'} ${s > 0 ? 'left' : 'right'} wheel`, s, frame, X.indexOf(ax), towers[front ? 0 : 1][s > 0 ? 1 : 0], { x: ax, hub: HUB[front ? 0 : 1], radius: RADIUS, load: sprung * G * (front ? onFront : 1 - onFront) / 2, spring: front ? 210000 : 300000, damping: front ? 34000 : 46000, front, brake: front ? 21000 : 12000, out: 1.12, far: front ? hold[s > 0 ? 1 : 0] : undefined });
  }
  return { name: 'bus', heft: r3(HEFT), power: 2.4, grip: 0.55, tail: 1.4, materials, nodes, beams, surface, struts, wheels, parts, frame: { front: 'n' + frame[X.indexOf(0.55)][1][0], back: 'n' + frame[X.indexOf(-1.35)][1][0] }, engine: block.map(i => 'n' + i) };
}

/** The bumper's front, at this distance from the middle. */
function noseAt(y: number) { return BUS.nose - 0.32 * Math.max(0, (y - 0.7) / 0.55) ** 2.2; }

/** The windows: from where to where, on the left and on the right side. */
const BAYS: Record<'L' | 'R', XY[]> = {
  L: [[-5.3, -4.42], [-4.34, -3.1], [-3.02, -1.62], [-1.54, -0.14], [-0.06, 1.34], [1.42, 2.78], [2.86, 3.86], [3.94, 4.62]],
  R: [[-5.3, -4.42], [-4.34, -3.1], [-3.02, -1.62], [-1.54, -0.32], [1.22, 2.18], [2.26, 3.24]],
};
const WINDOW = { low: 1.2, high: 2.38 }, SCREEN = { low: 1.12, high: 2.46 };

export function busBody(): BodyMesh[] {
  const { grid, meshes } = collect(1.5), { nose, tail, half, low, floor, high } = BUS;
  /** One box on one side only. */
  const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind: string, lean = 0, part = 'body') => {
    const c = (x: number, y: number, z: number): P => [x + (z - z0) * lean, y, z], f = (a: P, b: P, d: P, e: P) => grid([[a, b], [e, d]], () => ({ kind, part }), false);
    f(c(x0, y0, z0), c(x0, y1, z0), c(x0, y1, z1), c(x0, y0, z1)); f(c(x1, y0, z0), c(x1, y1, z0), c(x1, y1, z1), c(x1, y0, z1)); f(c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1)); f(c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1)); f(c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1));
  };

  // ---- the skin: one surface from the middle of the rear around the side to the middle of the front
  const RF = 0.4, RR = 0.16, arch = (x: number) => { const d = Math.min(Math.abs(x - FRONT), Math.abs(x - REAR)); return d < ARCH + 1e-6 ? RADIUS + Math.sqrt(Math.max(0, ARCH * ARCH - d * d)) : low; };
  const round = [FRONT, REAR].flatMap(a => [a - ARCH - 0.004, ...range(Math.PI, 0, 10).map(w => a + ARCH * Math.cos(w)), a + ARCH + 0.004]);
  const keys = [...round, ...BAYS.L.flat(), ...BAYS.R.flat(), ...DOORS.flatMap(d => [d.back, d.back + 0.05, (d.back + d.front) / 2 - 0.03, (d.back + d.front) / 2, (d.back + d.front) / 2 + 0.03, d.front - 0.05, d.front])];
  const plan: XY[] = [
    ...range(0, half - RR, 6).map(y => [tail, y] as XY), ...range(0, Math.PI / 2, 5).slice(1).map(a => [tail + RR - RR * Math.cos(a), half - RR + RR * Math.sin(a)] as XY),
    ...withKeys(range(tail + RR, nose - RF, 26), keys, 0.07).slice(1, -1).map(x => [x, half] as XY),
    ...range(0, Math.PI / 2, 8).map(a => [nose - RF + RF * Math.sin(a), half - 0.55 + 0.55 * Math.cos(a)] as XY), ...range(half - 0.55, 0, 6).slice(1).map(y => [nose + 0.04 * (1 - (y / 0.7) ** 2), y] as XY),
  ];
  const isSide = (i: number) => plan[i][1] === half && plan[i + 1]?.[1] === half, BELT = 1.12;
  const ahead = (x: number) => Math.min(1, Math.max(0, (x - nose + 1.1) / 1.1)), wall = ([x, y]: XY, z: number): P => [x - rake(z) * ahead(x), y - 0.045 * Math.max(0, (z - 1.2) / 1.7) ** 1.5 * (y / half), z];
  const doorAt = (x: number, side: number) => (side < 0 ? DOORS.find(d => x > d.back && x < d.front) : undefined);
  /** A leaf of a door is glass in a black frame. */
  const leaf = (d: (typeof DOORS)[number], x: number, z: number) => { const mid = (d.back + d.front) / 2; return { kind: x < d.back + 0.05 || x > d.front - 0.05 || Math.abs(x - mid) < 0.03 || z < 0.52 || z > 2.3 ? 'trim' : 'glass', pane: d.id + (x > mid ? 'a' : 'b'), part: d.id }; };
  const zs = [BELT, WINDOW.low, 1.6, 2, 2.3, WINDOW.high, SCREEN.high, 2.62, 2.8];
  grid(plan.map(p => zs.map(z => wall(p, z))), (i, j, _m, side) => {
    const x = (plan[i][0] + plan[i + 1][0]) / 2, y = (plan[i][1] + plan[i + 1][1]) / 2, z = (zs[j] + zs[j + 1]) / 2, lr = side > 0 ? 'L' : 'R';
    if (isSide(i)) {
      const d = doorAt(x, side); if (d && z < DOOR.high) return leaf(d, x, z);
      if (z < WINDOW.low || z > WINDOW.high || x < BAYS[lr][0][0] || x > (side > 0 ? 4.62 : 3.24)) return { kind: 'paint' };
      const b = BAYS[lr].findIndex(([a, c]) => x > a && x < c); return b < 0 ? { kind: 'trim' } : { kind: 'glass', pane: `side${lr}${b}` };
    }
    if (x > 0) return z < SCREEN.high ? (y > half - 0.05 ? { kind: 'trim' } : { kind: 'glass', pane: 'windscreen' }) : { kind: z < 2.8 && y < 1.0 ? 'trim' : 'paint' };
    return z > 1.55 && z < WINDOW.high && y < 0.98 ? { kind: 'glass', pane: 'rearWindow' } : { kind: 'paint' };
  });
  // Below the windows, around the wheels. The bumpers stand in front of the lowest part.
  const share = [0, 0.08, 0.3, 0.62, 0.84, 1], foot = (p: XY) => (p[1] === half ? arch(p[0]) : low);
  grid(plan.map(p => share.map(t => wall(p, lerp(foot(p), BELT, t)))), (i, j, m, side) => {
    const x = (plan[i][0] + plan[i + 1][0]) / 2, d = isSide(i) ? doorAt(x, side) : undefined;
    if (d) return j ? leaf(d, x, m[2]) : { kind: 'trim' }; // below the leaves is the sill, or they would swing through the floor
    return { kind: !isSide(i) && m[2] < 0.82 ? 'liner' : 'paint' };
  });
  // The leaves are as thick as real ones: their edges, and the frame as seen from inside.
  for (const d of DOORS) for (const fore of [true, false]) {
    const mid = (d.back + d.front) / 2, pane = d.id + (fore ? 'a' : 'b'), xs = fore ? [mid, mid + 0.03, d.front - 0.05, d.front] : [d.back, d.back + 0.05, mid - 0.03, mid], hs = [lerp(low, BELT, 0.08), 0.52, 1.2, 1.7, 2.3, WINDOW.high], tag = { kind: 'liner', part: d.id, pane }, at = (x: number, z: number, deep: number): P => { const p = wall([x, half], z); return [p[0], -p[1] + deep, z]; };
    for (const x of [xs[0], xs[3]]) grid([0, THICK].map(t => hs.map(z => at(x, z, t))), () => tag, false); for (const z of [hs[0], hs[5]]) grid([0, THICK].map(t => xs.map(x => at(x, z, t))), () => tag, false);
    grid(xs.map(x => hs.map(z => at(x, z, THICK))), (i, j) => (i !== 1 || j === 0 || j === 4 ? tag : null), false);
  }
  { // the roof: every point of the edge has its own place on the middle line
    const top = plan.map(p => wall(p, 2.8)), over = (p: P, t: number): P => { const x = lerp(p[0], Math.min(nose - 1.1, Math.max(tail + 0.6, p[0])), t), y = p[1] * (1 - t), deep = Math.min(1, t * Math.hypot(p[1], 0.6) / 0.24); return [x, y, 2.8 + (high - 2.8) * Math.sin(deep * Math.PI / 2) + 0.025 * (1 - (y / half) ** 2) * deep]; };
    grid(top.map(p => [0, 0.03, 0.08, 0.15, 0.24, 0.45, 0.72, 1].map(t => over(p, t))), () => ({ kind: 'paint' }));
  }
  for (const [x0, x1, w, z] of [[-1.5, 1.2, 0.72, 0.2], [-4.6, -3.2, 0.6, 0.14]]) { // the air conditioning and the box of the electronics
    const ring: XY[] = [[w, high - 0.01], [w - 0.01, high + z - 0.06], [w - 0.07, high + z], [0, high + z + 0.015]], ends = (x: number, s: number) => grid([0, 1].map(e => ring.map(([y, h]) => [x + s * 0.06 * (e ? 1 : Math.max(0, h - high) / z), y * (1 - e), e ? high : h] as P)), () => ({ kind: 'paint' }));
    grid(range(x0, x1, 5).map((x, i) => ring.map(([y, h]) => [x + (i ? i === 5 ? -1 : 0 : 1) * 0.06 * Math.max(0, h - high) / z, y, h] as P)), () => ({ kind: 'paint' })); ends(x0, 1); ends(x1, -1);
  }
  // Wheel housings, the floor, and the raised floor at the back with the step up to it.
  const inner = 0.63;
  for (const a of [FRONT, REAR]) {
    const arc: XY[] = [[a + ARCH, low], ...range(0, Math.PI, 14).map(w => [a + ARCH * Math.cos(w), RADIUS + ARCH * Math.sin(w)] as XY), [a - ARCH, low]];
    grid(arc.map(([x, z]) => [half - 0.004, half - 0.03, 0.95, inner].map(y => [x, y, z] as P)), () => ({ kind: 'liner' })); grid(arc.map(([x, z]) => [z, low].map(h => [x, inner, h] as P)), () => ({ kind: 'liner' }));
  }
  const fx = withKeys(range(tail + 0.05, nose - 0.1, 14), [FRONT - ARCH, FRONT + ARCH, REAR - ARCH, REAR + ARCH, -3.4], 0.2), fy = [0, inner, half - 0.02], wide = (x: number, y: number) => (x > nose - RF ? Math.min(y, half - 0.12) : y);
  const housed = (x: number) => Math.abs(x - FRONT) < ARCH || Math.abs(x - REAR) < ARCH;
  const gx = withKeys(range(tail + 0.05, nose - 0.1, 60), fx, 0.08), gy = [0, 0.14, 0.28, RAIL, 0.53, inner, 0.77, 0.92, 1.07, half - 0.02]; // finer than the floor inside: from below one sees what has hit it
  grid(gx.map(x => gy.map(y => [x, wide(x, y), low + 0.03] as P)), (_i, j, m) => (gy[j] >= inner - 0.01 && housed(m[0]) ? null : { kind: 'metal' })); // bare metal: on black nobody would see a dent
  grid(fx.filter(x => x >= -3.41).map(x => fy.map(y => [x, wide(x, y), floor] as P)), (_i, j, m) => (j && housed(m[0]) ? null : { kind: 'liner' }));
  grid(fx.filter(x => x <= -3.39).map(x => [0, half - 0.03].map(y => [x, y, BUS.deck] as P)), () => ({ kind: 'liner' })); grid([floor, BUS.deck].map(z => [0, inner, half - 0.03].map(y => [-3.4, y, z] as P)), () => ({ kind: 'liner' }));
  // Seats in pairs, two poles beside each second one, and the wall behind the driver.
  const seat = (x: number, y0: number, y1: number, z: number) => { block(x - 0.02, x + 0.42, y0, y1, z + 0.36, z + 0.45, 'interior'); block(x - 0.08, x - 0.01, y0, y1, z + 0.42, z + 0.98, 'interior', -0.14); block(x + 0.05, x + 0.3, y0 + 0.06, y1 - 0.06, z, z + 0.36, 'plastic'); };
  for (const [x, z, sides] of BENCHES) for (const s of [1, -1]) if (sides & (s > 0 ? 1 : 2)) seat(x, s > 0 ? 0.36 : -1.18, s > 0 ? 1.18 : -0.36, z);
  for (const s of [1, -1]) { for (const a of [FRONT, REAR]) seat(a - 0.25, s > 0 ? 0.66 : -1.18, s > 0 ? 1.18 : -0.66, ARCH + RADIUS - 0.36); } // on the wheel housings
  const pole = (x: number, y: number, z0 = floor) => block(x - 0.017, x + 0.017, y - 0.017, y + 0.017, z0, high - 0.05, 'metal');
  for (const x of [-1.6, 1.25, 3.3]) for (const y of [-0.36, 0.36]) pole(x, y); for (const y of [-0.36, 0.36]) pole(-3.42, y, BUS.deck); pole(0.45, -0.3);
  for (const y of [-0.36, 0.36]) block(-5.2, 3.6, y - 0.014, y + 0.014, 2.24, 2.268, 'metal');
  block(3.36, 3.4, 0.2, half - 0.04, floor, 2.2, 'plastic');
  // The driver's place, for buses nobody sits in: see cabin.ts for the real one.
  block(3.4, nose - 0.35, 0.02, half - 0.06, floor, 0.7, 'liner'); block(3.62, 4.1, 0.36, 0.86, 1.02, 1.14, 'interior'); block(3.5, 3.62, 0.36, 0.86, 1.12, 1.84, 'interior', -0.14); block(4.5, 4.8, -0.1, half - 0.1, 1.05, 1.42, 'interior');
  grid(range(4.62, nose - 0.06, 3).map(x => [0, wide(x, half - 0.07)].map(y => [x, y, 1.1] as P)), () => ({ kind: 'liner' }));

  // ---- what is put on: lamps, bumpers, mirrors, wipers
  const at = (y: number, z: number, out: number): P => { const c = plan.findIndex((p, i) => p[0] > 1 && plan[i + 1] && p[1] >= y && plan[i + 1][1] <= y), a = plan[c], b = plan[c + 1], t = (a[1] - y) / Math.max(1e-6, a[1] - b[1]), [x, , h] = wall([lerp(a[0], b[0], t), y], z); return [x + out, y, h]; };
  grid(range(0.62, 1.1, 5).map(y => range(0.86, 1.07, 2).map(z => at(y, z, 0.012))), () => ({ kind: 'lamp' }));
  const cushion = [0.3, 0.34, 0.5, 0.52, 0.72, 0.8, 0.84];
  const bump = (s: number, part: string) => {
    const ys = range(0, half + 0.005, 12), x = (y: number) => (s > 0 ? noseAt(y) + 0.045 : tail - 0.05 + 0.12 * Math.max(0, (y - 1) / 0.25) ** 2), end = x(half + 0.005);
    const cols: ((z: number) => P)[] = [...ys.map(y => (z: number): P => [x(y) - s * (z < 0.33 || z > 0.82 ? 0.045 : 0), y, z]), ...range(end, s > 0 ? 4.6 : -5.2, 3).slice(1).map(q => (z: number): P => [q, half + 0.005, z])];
    grid(cols.map(c => cushion.map(c)), (_i, j) => ({ kind: j === 2 || j === 0 ? 'trim' : 'paint', part }));
  };
  bump(1, 'frontBumper'); bump(-1, 'rearBumper');
  const back = (y0: number, y1: number, z0: number, z1: number, kind: string, part = 'body', x = tail - 0.008) => grid(range(y0, y1, 3).map(y => range(z0, z1, 3).map(z => [x, y, z] as P)), () => ({ kind, part }));
  back(0.86, 1.07, 0.92, 1.44, 'tail'); back(0, 0.26, 0.56, 0.68, 'plate', 'rearBumper', tail - 0.056);
  grid(range(0, 0.26, 2).map(y => [0.42, 0.54].map(z => [noseAt(0) + 0.052, y, z] as P)), () => ({ kind: 'plate', part: 'frontBumper' }));
  for (const s of [1, -1]) { // mirrors on long arms, and the wipers
    block(nose - 0.05, nose + 0.07, s * 1.2, s * 1.42, 1.72, 2.16, 'plastic'); block(nose - 0.12, nose + 0.03, s * 1.2, s * 1.24, 2.4, 2.45, 'plastic'); block(nose, nose + 0.03, s * 1.2, s * 1.24, 2.14, 2.45, 'plastic');
  }
  for (const y of [-0.85, 0.15]) grid([0, 1].map(e => range(0, 1, 5).map(t => at(Math.abs(y + 0.75 * t), 1.16 + 0.3 * t + e * 0.02, 0.022)).map((p, k): P => [p[0], y + 0.75 * k / 5, p[2]])), () => ({ kind: 'plastic' }), false);
  // Below: the rails, the engine and its fan.
  for (const [a, b] of [[tail + 0.2, REAR - ARCH], [REAR - ARCH, REAR + ARCH], [REAR + ARCH, 0], [0, FRONT - ARCH], [FRONT - ARCH, FRONT + ARCH], [FRONT + ARCH, 4.7]]) for (const s of [1, -1]) block(a, b, s * (RAIL - 0.05), s * (RAIL + 0.05), 0.24, 0.32, 'metal');
  for (const x of [-4.75, -4, -1.35, -0.4, 0.55, 1.45, 3.9, 4.7]) for (const s of [1, -1]) block(x - 0.04, x + 0.04, s * (RAIL + 0.05), s * (half - 0.09), 0.25, 0.318, 'metal'); // cross-beams out to the sides
  block(-5.08, -4.12, -0.36, 0.36, 0.4, 0.88, 'metal', 0, 'engine'); block(-4.9, -4.3, -0.16, 0.16, 0.86, 0.9, 'plastic', 0, 'engine');

  const V = SERVICE.bus as Record<string, View>, leaves = new Map(DOORS.flatMap((d, door) => [1, -1].map(way => [d.id + (way < 0 ? 'a' : 'b'), { door, x: way < 0 ? d.front : d.back, y: -half, way, wide: (d.front - d.back) / 2 }] as [string, Leaf & { door: number }])));
  return onSheet(meshes, V, (kind, mid, n) => (kind === 'lamp' || kind === 'tail' || kind === 'plate' ? kind : n[2] > 0.72 && mid[2] > 2.7 ? 'top' : Math.abs(n[0]) > Math.abs(n[1]) ? (mid[0] > 0 ? 'front' : 'rear') : mid[1] > 0 ? 'left' : 'right'),
    p => (p[2] > high - 0.02 ? 1 : 0.5 + 0.5 * Math.min(1, Math.max(0, (p[2] - low) / 1.1)))).map(m => (leaves.has(m.pane) ? { ...m, leaf: leaves.get(m.pane) } : m));
}
type XYZ = [number, number, number];
