// A European fire engine: a ladder frame with two axles, a crew cab with four doors above the engine, and behind it a body with lockers around
// a water tank, a ladder and a water cannon on its roof. Metres and kilograms; x points forward, z up, and x = 0 is the middle between the axles.
// Simplified: like truck.ts, it hangs on arms and not on rigid axles.
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';
import { G, r3, workshop } from './heavy.ts';
import { onSheet, SERVICE } from './livery.ts';
import { collect, lerp, range, withKeys, type P, type XY } from './mesh.ts';

const FRONT = 2.1, REAR = -2.1, RADIUS = 0.5, RAIL = 0.42, MASS = 13600, HEFT = MASS / 1400;
export const FIRE = { nose: 3.42, tail: -4.34, half: 1.25, top: 2.92, cab: 0.74, box: 0.6 };             // cab: its back; box: the front of the body behind it
const FLOOR = 1.08, ROOF = 2.8, DOORS = [{ id: 'doorF', name: 'front', back: 1.78, front: 2.96 }, { id: 'doorR', name: 'rear', back: 0.84, front: 1.7 }], DOOR = { low: 1.16, high: 2.56 };
/** Where the water cannon stands, and how long its barrel is. */
export const CANNON = { at: [-0.35, 0, 3.24] as P, long: 0.95 };
const rake = (z: number) => 0.2 * Math.max(0, (z - 1.7) / 1.1) ** 1.2;

export function makeFiretruck(): CarFile {
  const { nodes, beams, surface, parts, struts, wheels, weight, ladder, tower, guard, shell, panel, lump, bracket, wheel, near, join, sheet } = workshop();
  const materials: CarFile['materials'] = {
    frame: { k: 3e7, damping: 2800, yield: 300000, break: 0.35 },
    frameRoot: { k: 2e7, damping: 2700, yield: 260000, break: 0.45 },
    frameEnd: { k: 1.6e7, damping: 2300, yield: 175000, break: 0.45 },
    cross: { k: 1.2e7, damping: 1500, yield: 24000, break: 0.4 },
    flange: { k: 3e7, damping: 2500, yield: 45000, break: 0.4 },
    frameTail: { k: 1.8e7, damping: 2000, yield: 95000, break: 0.5 },
    guard: { k: 3e6, damping: 400, yield: 95000, break: 0.4 },
    tailGuard: { k: 1.6e6, damping: 250, yield: 26000, break: 0.6 },
    skirt: { k: 5e5, damping: 80, yield: 3000, break: 0.8 },
    box: { k: 2e6, damping: 400, yield: 15000, break: 0.55 },            // the body with the lockers
    boxPost: { k: 2.6e6, damping: 450, yield: 26000, break: 0.55 },
    boxRib: { k: 1.4e6, damping: 300, yield: 9000, break: 0.7 },
    boxFloor: { k: 4e6, damping: 600, yield: 60000, break: 0.5 },
    boxMount: { k: 5e6, damping: 900, yield: 80000, break: 0.5 },
    water: { k: 1.4e7, damping: 2500, yield: 6e6, break: 0.5 },          // the full tank, a block of two tonnes
    waterMount: { k: 5e6, damping: 3000, yield: 200000, break: 0.35 },
    cab: { k: 2.2e6, damping: 440, yield: 27000, break: 0.55 },
    cabFloor: { k: 4e6, damping: 600, yield: 160000, break: 0.45 },
    pillar: { k: 2.6e6, damping: 450, yield: 45000, break: 0.6 },
    cabRib: { k: 1.7e6, damping: 330, yield: 18000, break: 0.7 },
    cabMount: { k: 6e6, damping: 7000, yield: 190000, break: 0.3 },
    engine: { k: 1.2e7, damping: 1600, yield: 6e6, break: 0.5 },
    engineMount: { k: 4e6, damping: 3000, yield: 70000, break: 0.28, wear: 0.24 },
    panel: { k: 1.5e6, damping: 210, yield: 6000, break: 0.6 },
    bumper: { k: 5e5, damping: 130, yield: 9000, break: 0.6 },
    arm: { k: 9e6, damping: 14000, yield: 900000, break: 0.06, wear: 0.06 },
    upright: { k: 9e6, damping: 1500, yield: 900000, break: 0.5 },
    steering: { k: 8e6, damping: 12000, yield: 300000, break: 0.2 },
    hinge: { k: 6e5, damping: 90, yield: 22000, break: 0.35, wear: 0.4 },
    doorLatch: { k: 6e5, damping: 90, yield: 5000, break: 0.14 },
    seal: { k: 4e5, damping: 120, yield: 300, break: 2 },
    mount: { k: 7e5, damping: 90, yield: 11000, break: 0.12 },
  };
  const zoned = (x: number) => (x > 1 ? 'front' : x < -1.6 ? 'rear' : 'cabin');

  const X = [-4.2, -3.75, -3.15, REAR - 0.45, REAR, REAR + 0.45, -1.0, -0.4, 0.2, 0.75, 1.2, FRONT - 0.45, FRONT, FRONT + 0.45, 2.86, 3.14];
  const arm = (x: number) => [FRONT, REAR].some(a => Math.abs(Math.abs(x - a) - 0.45) < 0.01), axle = (x: number) => x === FRONT || x === REAR, tail = (i: number) => X[i] < REAR - 0.5;
  const frame = ladder(X, RAIL, {
    z: x => [arm(x) || axle(x) ? 0.38 : 0.62, arm(x) ? 0.78 : 0.96], mass: x => (x < -3 ? 16 : axle(x) || arm(x) ? 30 : 22), zone: zoned,
    own: i => (tail(i) ? 'frameTail' : 'frame'), next: i => (X[i] > 2.8 ? 'frameEnd' : X[i] > FRONT + 0.4 ? 'frameRoot' : tail(i) ? 'frameTail' : 'frame'), cross: i => (X[i + 1] > 2.8 ? 'frameEnd' : 'cross'), flange: i => (X[i + 2] > 2.7 || tail(i) ? '' : 'flange'),
  }), rails = frame.flat(2), upper = rails.filter(r => nodes[r].pos[2] > 0.7);
  const towers = [FRONT, REAR].map(x => [-1, 1].map(s => tower(frame, X.indexOf(x), [x, s * 0.62, 1.06], 56, zoned(x))));
  guard(FIRE.tail + 0.05, 0.42, 0.62, [-1.1, -0.72, -RAIL, 0, RAIL, 0.72, 1.1], 70, 'rear', frame.slice(0, 2).flat(2), 'tailGuard'); const frontBar = guard(3.22, 0.46, 0.78, [-1.02, -RAIL, RAIL, 1.02], 80, 'front', frame.slice(-2).flat(2), 'guard');

  parts.push({ id: 'engine', label: 'engine' });
  const block = lump([1.62, 2.72], [-0.34, 0.34], [0.5, 1.0], 950, 'engine', 'engine', rails, 5, 'engine', 'engineMount');

  // The body: it reaches down beside the frame, except above the wheels.
  const { half, top, box } = FIRE, BX = [FIRE.tail + 0.05, -3.55, REAR - 0.62, REAR, REAR + 0.62, -0.75, -0.05, box - 0.03], BY = [-half + 0.04, -0.6, 0, 0.6, half - 0.04], BZ = [1.02, 1.12, 1.72, 2.32, top - 0.05];
  const body = shell([BX.length, 5, 5], (i, j, k) => {
    const x = BX[i], side = j === 0 || j === 4, over = axle(x);
    return { pos: [x, over && side && !k ? Math.sign(BY[j]) * 0.66 : BY[j], k || !side ? BZ[k] + (over && side && k === 1 ? 0.1 : 0) : over ? 1.12 : 0.52], mass: k === 0 ? 2 : 1, zone: zoned(x) };
  }, {
    part: 'body', zone: 'cabin', kg: 1500, deep: 0.13, inner: 5,
    how: (A, B, d) => (A[2] + B[2] === 0 ? 'boxFloor' : d[0] + d[1] + d[2] === 1 && ((d[2] === 1 && A[1] % 4 === 0) || (d[0] === 1 && A[1] % 4 === 0 && A[2] % 4 === 0)) ? 'boxPost' : 'box'), rib: (axis, end) => (axis === 2 && !end ? 'boxFloor' : 'boxRib'),
  }), low = body.walls.filter(n => nodes[n].pos[2] < 1.15), under = [...low, ...[...body.ribs].filter(([k]) => k.startsWith('2,0')).map(([, n]) => n)];
  for (const n of upper) if (nodes[n].pos[0] < 0.5) for (const b of near(n, under, 5)) join(n, b, 'boxMount');
  for (const [k, n] of towers[1].entries()) for (const b of near(n, body.walls.filter(m => nodes[m].pos[1] * (k ? 1 : -1) > 0 && Math.abs(nodes[m].pos[0] - REAR) < 0.7), 4)) join(n, b, 'boxMount');
  // The water: two thousand litres in the middle, low above the frame.
  for (const [k, n] of body.ribs) if (k.startsWith('2,0')) nodes[n].mass += 4; // the floor under it
  const tank = lump([-1.42, -0.45, 0.5], [-0.62, 0.62], [1.06, 1.56], 2150, 'body', 'cabin', [...upper, ...under], 8, 'water', 'waterMount');

  // The cab, as in truck.ts: hollow, on four braced mounts.
  const { nose, cab: BACK } = FIRE, CX = [BACK + 0.04, 1.26, 1.74, 2.24, 2.74, nose - 0.12], CY = [-1.15, -0.6, 0, 0.6, 1.15], CZ = [1.16, 1.5, 1.86, 2.28, ROOF - 0.06];
  parts.push({ id: 'cab', label: 'cab', hull: true });
  const cab = shell([6, 5, 5], (i, j, k) => {
    const side = j === 0 || j === 4, up = CZ[k] - (k === 4 && side ? 0.09 : 0), lean = rake(up) * Math.min(1, Math.max(0, (CX[i] - 2) / 1.2)) + (i === 5 && side ? 0.14 : 0);
    return { pos: [CX[i] - lean, CY[j] * (k === 4 ? 0.95 : 1), up], mass: k === 0 ? 2.6 : k === 4 ? 0.7 : 1 };
  }, { part: 'cab', zone: 'cab', kg: 900, deep: 0.13, inner: 5, how: (A, B, d) => (A[2] + B[2] === 0 ? 'cabFloor' : d[2] === 1 && d[0] + d[1] === 0 && A[1] % 4 === 0 ? 'pillar' : 'cab'), rib: () => 'cabRib' });
  for (const [name, i, x] of [['rear', 0, 0.75], ['front', 4, 2.86]] as [string, number, number][]) for (const [side, j, k] of [['right', 1, 0], ['left', 3, 1]] as [string, number, number][]) {
    const s = X.indexOf(x), below = [frame[s - 1][k][1], frame[s][k][1], frame[s + 1][k][1], frame[s][1 - k][1]];
    for (const c of [cab.get(i, j, 0), cab.get(i ? i - 1 : 1, j, 0)]) for (const b of below) join(c, b, 'cabMount', { joint: `cab ${name} ${side} mount` });
  }
  for (const s of [-1, 1]) // the steps below the rear doors, held by the frame
    sheet([0.62, 0.95, 1.3].map(x => [0.5, 0.78, 1.04].map(z => [x + (z < 1 ? 0.03 : 0), s * 1.215, z])), 45, 'cabin', n => near(n, rails.filter(r => nodes[r].pos[1] * s > 0), 4).concat(near(n, rails.filter(r => nodes[r].pos[1] * s < 0), 1)), () => [0, s, 0]);

  const frames = [...cab.walls, ...cab.ribs.values()];
  for (const d of DOORS) for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    const wide = d.id === 'doorF' ? 3 : 2, p = panel(d.id + side, `${d.name} ${s > 0 ? 'left' : 'right'} door`, range(d.front - 0.04, d.back + 0.04, wide).map(x => range(DOOR.low + 0.04, DOOR.high - 0.05, 3).map(z => [x - (x > 2.4 ? rake(z) * 0.4 : 0), s * (half - 0.07), z])), [0, -s * 0.06, 0], d.id === 'doorF' ? 55 : 42, 'panel');
    p.pin(p.outer[0][0], 'lower hinge', 'hinge', frames); p.pin(p.outer[0][3], 'upper hinge', 'hinge', frames); p.pin(p.outer[wide][1], 'latch', 'doorLatch', frames); p.pin(p.outer[wide][2], 'latch', 'doorLatch', frames);
    p.seal(frames, s, (i, j) => (i === 0 ? j % 3 > 0 : j % 3 === 0));
  }
  {
    const b = panel('frontBumper', 'front bumper', [-1.19, -0.9, -0.45, 0, 0.45, 0.9, 1.19].map(y => [0.42, 0.72, 1.02].map(z => [noseAt(Math.abs(y)) - 0.03, y, z])), [-0.07, 0, 0], 70, 'bumper');
    for (const [i, name] of [[1, 'right mount'], [2, 'inner right mount'], [4, 'inner left mount'], [5, 'left mount']] as [number, string][]) b.pin(b.outer[i][1], name, 'mount', frontBar);
  }

  const hold = [-1, 1].map(s => bracket(FRONT, s, frame, X.indexOf(FRONT)));
  const HUB = [66, 82], low2 = [...rails, ...low], rest = (MASS - 10 * (HUB[0] + HUB[1]) - weight()) / low2.length; // pump, hoses and tools lie low in the lockers
  for (const i of low2) nodes[i].mass = r3(nodes[i].mass + rest);
  const sprung = weight(), cg = nodes.reduce((s, n) => s + n.mass * n.pos[0], 0) / sprung, onFront = (cg - REAR) / (FRONT - REAR);
  for (const [name, ax, s] of [['FL', FRONT, 1], ['FR', FRONT, -1], ['RL', REAR, 1], ['RR', REAR, -1]] as [string, number, number][]) {
    const front = ax > 0;
    wheel(name, `${front ? 'front' : 'rear'} ${s > 0 ? 'left' : 'right'} wheel`, s, frame, X.indexOf(ax), towers[front ? 0 : 1][s > 0 ? 1 : 0], { x: ax, hub: HUB[front ? 0 : 1], radius: RADIUS, load: sprung * G * (front ? onFront : 1 - onFront) / 2, spring: front ? 360000 : 470000, damping: front ? 46000 : 58000, front, brake: front ? 26000 : 14000, out: 1.12, far: front ? hold[s > 0 ? 1 : 0] : undefined });
  }

  return { name: 'firetruck', heft: r3(HEFT), power: 2.9, grip: 0.5, tail: 1.5, materials, nodes, beams, surface, struts, wheels, parts, frame: { front: 'n' + frame[X.indexOf(0.75)][1][0], back: 'n' + frame[X.indexOf(-1)][1][0] }, engine: block.map(i => 'n' + i) };
}

/** The bumper's front, at this distance from the middle. */
function noseAt(y: number) { return FIRE.nose + 0.04 - 0.36 * Math.max(0, (y - 0.6) / 0.65) ** 2.3; }

const WINDOW = { low: 1.82, high: 2.44 }, SCREEN = { low: 1.72, high: 2.56 };
export function firetruckBody(): BodyMesh[] {
  const { grid, box, meshes } = collect(1.5), { nose, tail, half, top, cab: BACK } = FIRE, GAP = 0.008;
  const metal = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind = 'metal', part = 'body') => box(x0, x1, y0, y1, z0, z1, 0, kind, part);

  // ---- the cab: one surface around the side to the middle of the front
  const RX = 0.36, RY = 0.42, plan: XY[] = [...withKeys(range(BACK, nose - RX, 16), DOORS.flatMap(d => [d.back - GAP, d.back + GAP, d.back + 0.09, d.front - 0.1, d.front - GAP, d.front + GAP]), 0.05).slice(0, -1).map(x => [x, half] as XY),
    ...range(0, Math.PI / 2, 9).map(a => [nose - RX + RX * Math.sin(a), half - RY + RY * Math.cos(a)] as XY), ...range(half - RY, 0, 7).slice(1).map(y => [nose + 0.03 * (1 - (y / (half - RY)) ** 2), y] as XY)];
  const ahead = (x: number) => Math.min(1, Math.max(0, (x - 2) / 1.2)), wall = ([x, y]: XY, z: number): P => [x - rake(z) * ahead(x), y - 0.03 * Math.max(0, z - 1.8) * (y / half), z];
  const zs = withKeys(range(FLOOR, 2.64, 12), [DOOR.low - GAP, DOOR.low + GAP, DOOR.high - GAP, DOOR.high + GAP, WINDOW.low, WINDOW.high, SCREEN.low, 1.2, 1.6], 0.03);
  grid(plan.map(p => zs.map(z => wall(p, z))), (i, j, _m, side) => {
    const x = (plan[i][0] + plan[i + 1][0]) / 2, y = (plan[i][1] + plan[i + 1][1]) / 2, z = (zs[j] + zs[j + 1]) / 2, lr = side > 0 ? 'L' : 'R';
    if (plan[i][1] === half && plan[i + 1][1] === half) {
      const d = DOORS.find(o => x > o.back - GAP && x < o.front + GAP); if (!d || z < DOOR.low - GAP || z > DOOR.high + GAP) return { kind: z < FLOOR + 0.05 ? 'trim' : 'paint', part: 'cab' };
      if (x < d.back + GAP || x > d.front - GAP || z < DOOR.low + GAP || z > DOOR.high - GAP) return { kind: 'seam', part: 'cab' };
      return z > WINDOW.low && z < WINDOW.high && x > d.back + 0.09 && x < d.front - 0.1 ? { kind: 'glass', pane: d.id + lr, part: d.id + lr } : { kind: 'paint', part: d.id + lr };
    }
    if (z > SCREEN.low && z < SCREEN.high) return y > half - 0.09 ? { kind: 'paint', part: 'cab' } : { kind: 'glass', pane: 'windscreen', part: 'cab' };
    return { kind: z > 1.2 && z < 1.6 && y < 0.8 ? 'trim' : 'paint', part: 'cab' };
  });
  const edge = plan.map(p => wall(p, 2.64)), over = (p: P, t: number): P => { const x = lerp(p[0], Math.min(2.6, Math.max(BACK, p[0])), t), y = p[1] * (1 - t), deep = Math.min(1, t * Math.hypot(p[1], 0.5) / 0.22); return [x, y, 2.64 + (ROOF - 2.64) * Math.sin(deep * Math.PI / 2) + 0.03 * (1 - (y / half) ** 2) * deep]; };
  grid(edge.map(p => [0, 0.04, 0.1, 0.17, 0.4, 0.7, 1].map(t => over(p, t))), () => ({ kind: 'paint', part: 'cab' }));
  grid([0, 0.04, 0.1, 0.17, 0.4, 0.7, 1].map(t => over(edge[0], t)).map(p => range(FLOOR, p[2], 6).map(z => [BACK, p[1], z] as P)), () => ({ kind: 'paint', part: 'cab' }), true, true);
  grid(plan.map(([x, y]) => [0, 0.5, 1].map(t => [x, y * (1 - t), FLOOR] as P)), () => ({ kind: 'liner', part: 'cab' }));
  // Inside, for engines nobody sits in.
  const inside = (kind: string): [number, string, string] => [0, kind, 'cab'];
  box(2.86, 3.1, 0, 1.08, 1.5, 1.72, ...inside('interior')); box(2.06, 2.5, 0.32, 0.88, 1.36, 1.5, ...inside('interior')); box(1.98, 2.1, 0.32, 0.88, 1.5, 2.14, -0.12, 'interior', 'cab');
  box(0.92, 1.4, 0, 1.12, 1.3, 1.5, ...inside('interior')); box(0.84, 0.94, 0, 1.12, 1.5, 2.12, -0.06, 'interior', 'cab'); box(2.1, 2.8, 0, 0.24, FLOOR, 1.42, ...inside('interior'));
  for (const d of DOORS) for (const s of ['L', 'R'] as const) grid(range(d.back + 0.02, d.front - 0.02, 4).map(x => range(DOOR.low + 0.02, WINDOW.low - 0.02, 3).map(z => [x, (half - 0.07) * (s === 'L' ? 1 : -1), z] as P)), () => ({ kind: 'interior', part: d.id + s }), false);
  for (const s of ['L', 'R'] as const) for (const [z0, z1] of [[1.9, 2.3]]) { // mirrors
    const y = s === 'L' ? 1 : -1, c = (a: number, b: number, z: number): P => [a, b * y, z], [x0, x1, y0, y1] = [2.98, 3.1, half + 0.05, half + 0.27], part = 'doorF' + s, put = (rows: P[][]) => grid(rows, () => ({ kind: 'plastic', part }), false);
    put([[c(x0, y0, z0), c(x0, y0, z1)], [c(x1, y0 + 0.02, z0), c(x1, y0 + 0.02, z1)], [c(x1 - 0.02, y1, z0), c(x1 - 0.02, y1, z1)], [c(x0, y1, z0), c(x0, y1, z1)], [c(x0, y0, z0), c(x0, y0, z1)]]);
    for (const z of [z0, z1]) put([[c(x0, y0, z), c(x0, y1, z)], [c(x1, y0 + 0.02, z), c(x1 - 0.02, y1, z)]]); for (const z of [1.96, 2.2]) put([[c(2.9, half - 0.04, z), c(2.9, half - 0.04, z + 0.03)], [c(3.0, half + 0.1, z), c(3.0, half + 0.1, z + 0.03)]]);
  }

  // ---- bumper, steps in front of and behind the front wheel, mudguards
  const LAMP = { from: 0.62, to: 1.1, low: 0.66, high: 0.88 }, ys = withKeys(range(0, half + 0.01, 14), [LAMP.from, LAMP.to], 0.03), rows = [0.38, 0.42, 0.54, LAMP.low, 0.77, LAMP.high, 0.98, 1.04, 1.07], end = noseAt(half + 0.01);
  const cols: ((z: number) => P)[] = [...ys.map(y => (z: number): P => [noseAt(y) - (z < 0.4 || z > 1.05 ? 0.05 : 0), y, z]), ...range(end, FRONT + 0.62, 4).slice(1).map(x => (z: number): P => [x, half + 0.01, z])];
  grid(cols.map(c => rows.map(c)), (i, j) => { const y = i + 1 < ys.length ? (ys[i] + ys[i + 1]) / 2 : 9, z = (rows[j] + rows[j + 1]) / 2; return { kind: y > LAMP.from && y < LAMP.to && z > LAMP.low && z < LAMP.high ? 'lamp' : z < 0.54 ? 'trim' : 'paint', part: 'frontBumper' }; });
  grid(range(0, half - 0.03, 5).map(y => [FRONT + 0.66, nose - 0.2].map(x => [x, y, 0.44] as P)), () => ({ kind: 'liner', part: 'frontBumper' })); grid(range(0, 0.26, 2).map(y => [0.44, 0.56].map(z => [noseAt(0) + 0.008, y, z] as P)), () => ({ kind: 'plate', part: 'frontBumper' }));
  grid(range(BACK - 0.13, FRONT - 0.6, 6).map(x => [0.46, 0.5, 0.78, FLOOR].map((z, k) => [x, half - (k ? 0.004 : 0.05), z] as P)), () => ({ kind: 'paint' })); for (const z of [0.5, 0.78]) metal(BACK + 0.06, FRONT - 0.66, half - 0.3, half + 0.02, z, z + 0.03);
  const arc = (x: number, y0: number, r: number, from: number, to: number, part: string, kind = 'liner') => { const at = (a: number, y: number): P => [x + r * Math.cos(a), y, RADIUS + r * Math.sin(a)]; grid(range(from, to, 16).map(a => [at(a, y0), at(a, lerp(y0, half, 0.5)), at(a, half - 0.004)]), () => ({ kind, part })); grid(range(from, to, 16).map(a => [at(a, half - 0.002), [x + (r - 0.05) * Math.cos(a), half + 0.004, RADIUS + (r - 0.05) * Math.sin(a)] as P]), () => ({ kind: 'plastic', part })); };
  arc(FRONT, 0.66, 0.58, 0, Math.PI, 'cab');

  // ---- the body behind the cab: walls with roller shutters, roof, and the wheel housings
  const front = FIRE.box, ARCH = 0.58, arch = (x: number) => { const d = Math.abs(x - REAR); return d < ARCH + 1e-6 ? RADIUS + Math.sqrt(Math.max(0, ARCH * ARCH - d * d)) : 0.46; };
  const xs = withKeys(range(tail, front, 22), [REAR - ARCH - 0.004, ...range(Math.PI, 0, 10).map(w => REAR + ARCH * Math.cos(w)), REAR + ARCH + 0.004], 0.08), side = (x: number, z: number): P => [x, half - (z > top - 0.05 ? 0.03 : 0), z];
  grid(xs.map(x => [0, 0.06, 0.4, 1].map(t => side(x, lerp(arch(x), 1.3, t)))), () => ({ kind: 'paint' })); grid(xs.map(x => [1.3, 1.7, 2.1, 2.5, 2.7, top - 0.05, top].map(z => side(x, z))), () => ({ kind: 'paint' }));
  grid(xs.map(x => [half - 0.03, 0.9, 0.45, 0].map(y => [x, y, top + (y < 1 ? 0.015 : 0)] as P)), () => ({ kind: 'paint' }));
  for (const [x, away] of [[tail, false], [front, true]] as const) grid([0, 0.4, 0.8, half].map(y => [x === tail ? 0.46 : 1.02, 0.7, 1.02, 1.4, 1.8, 2.2, 2.6, top].map(z => [x, z >= top ? Math.min(y, half - 0.03) : y, Math.max(z, x === tail ? 0.46 : 1.02)] as P)), () => ({ kind: 'paint' }), true, away);
  arc(REAR, 0.6, ARCH, 0, Math.PI, 'body'); grid([[tail, REAR - ARCH], [REAR + ARCH, front]].flatMap(([a, b]) => range(a, b, 4)).map(x => [0, 0.6, half - 0.02].map(y => [x, y, y > 0.5 ? 0.48 : 0.98] as P)), (i, j) => (i === 4 && j ? null : { kind: 'liner' }));
  metal(tail - 0.16, tail, 0, half - 0.06, 0.42, 0.5); for (let k = 0; k < 3; k++) metal(tail - 0.15, tail - 0.13, k * 0.4, k * 0.4 + 0.38, 0.5, 0.52, 'plastic'); // the step at the back
  const back = (y0: number, y1: number, z0: number, z1: number, kind: string) => grid(range(y0, y1, 3).map(y => range(z0, z1, 3).map(z => [tail - 0.008, y, z] as P)), () => ({ kind }));
  back(0.9, 1.16, 0.84, 1.28, 'tail'); back(0, 0.26, 0.68, 0.8, 'plate');

  // ---- on the roofs: blue lamps, rails, the ladder on the right, two rolls of hose, and the foot of the water cannon
  box(2.42, 2.68, 0.36, 0.92, ROOF + 0.02, ROOF + 0.15, 0, 'beacon', 'cab'); box(2.44, 2.66, 0, 0.36, ROOF + 0.02, ROOF + 0.12, 0, 'plastic', 'cab'); box(2.5, 2.6, 0.5, 0.56, ROOF - 0.02, ROOF + 0.03, 0, 'metal', 'cab');
  box(tail + 0.04, tail + 0.24, half - 0.28, half - 0.08, top, top + 0.14, 0, 'beacon'); box(nose - 0.1, nose + 0.045, 0.3, 0.42, 1.62, 1.69, 0, 'beacon', 'cab');
  for (const [a, b] of [[tail + 0.3, -2.6], [-2.6, -1], [-1, front - 0.1]]) { metal(a, b, half - 0.09, half - 0.06, top + 0.16, top + 0.19); metal(a, a + 0.03, half - 0.09, half - 0.06, top, top + 0.17); }
  const one = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind = 'metal') => { const c = (x: number, y: number, z: number): P => [x, y, z], f = (a: P, b: P, d: P, e: P) => grid([[a, b], [e, d]], () => ({ kind }), false); f(c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1)); f(c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1)); f(c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1)); f(c(x0, y0, z0), c(x0, y1, z0), c(x0, y1, z1), c(x0, y0, z1)); f(c(x1, y0, z0), c(x1, y1, z0), c(x1, y1, z1), c(x1, y0, z1)); };
  for (const [z, y0] of [[top + 0.1, -0.98], [top + 0.19, -0.94]]) { for (const y of [y0, y0 + 0.42]) for (const [a, b] of [[-4.3, -2.7], [-2.7, -1.1], [-1.1, 0.5]]) one(a, b, y, y + 0.05, z, z + 0.06); for (let k = 0; k < 16; k++) one(-4.15 + k * 0.3, -4.11 + k * 0.3, y0 + 0.05, y0 + 0.42, z + 0.02, z + 0.045); }
  for (const x of [-3.9, -1.2]) one(x, x + 0.06, -1.02, -0.45, top, top + 0.1); one(-3.7, -2.5, 0.3, 0.86, top, top + 0.3, 'plastic');
  const [cx, , cz] = CANNON.at, ring = (r: number, z: number) => range(0, 2 * Math.PI, 12).map(a => [cx + r * Math.cos(a), r * Math.sin(a), z] as P); grid([ring(0.2, top), ring(0.2, top + 0.05), ring(0.08, top + 0.08), ring(0.08, cz - 0.05), ring(0.001, cz - 0.04)], () => ({ kind: 'metal' }), false);
  // Below: rails, the engine, and where the cannon is.
  for (const [a, b] of [[tail + 0.1, -3.2], [-3.2, -2], [-2, -1], [-1, 0], [0, 1], [1, 2], [2, 3.1]]) metal(a, b, RAIL - 0.08, RAIL + 0.02, 0.7, 0.96);
  box(1.6, 2.74, 0, 0.36, 0.48, 1.02, 0, 'metal', 'engine'); box(1.72, 2.6, 0.08, 0.26, 1.02, 1.07, 0, 'plastic', 'engine');

  return onSheet(meshes, SERVICE.fire, (kind, mid, n) => (kind === 'lamp' || kind === 'tail' || kind === 'plate' ? kind : n[2] > 0.72 && mid[2] > 2.6 ? 'top' : Math.abs(n[0]) > Math.abs(n[1]) ? (mid[0] > 2 ? 'front' : mid[0] > 0 ? 'plain' : 'rear') : mid[1] > 0 ? 'left' : 'right'),
    p => (p[2] > top - 0.02 ? 1 : 0.5 + 0.5 * Math.min(1, Math.max(0, (p[2] - 0.4) / 1.1))));
}
