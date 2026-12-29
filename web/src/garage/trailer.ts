// Trailers: a box on a frame with wheels at the back and a coupling in front. A semi-trailer for the truck; a cargo trailer, a caravan and a flat
// one that carries a car for the cars. Metres and kilograms; x points forward, z up, and x = 0 is the middle of the box.
// Simplified: real ones have solid axles. These hang on arms like the cars' wheels, so that they share their tires, brakes and damage.
import { isHeavy } from './heavy.ts';
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';
import { collect, lerp, range, withKeys, type P } from './mesh.ts';

export interface TrailerShape {
  id: string; name: string; about: string; for: 'car' | 'truck';
  half: number; low: number; high: number; long: number;   // half the width, floor, roof and length of the box
  axles: number[]; radius: number; tire: number; inner: number; outer: number; // wheels: radius, width, and where their axle begins and ends
  rail: number; arms: [number, number]; tower: [number, number]; // half the width of the frame, heights of the suspension's arms, and place of the spring's upper end
  hitch: [number, number];                                 // x and z of the coupling
  mass: number; load: number; loadAt: number;              // kg, all together; kg of load on the floor and the middle of it
  hub: number; brake: number; spring: number; heft: number; grip: number;
  strong: number; cells: [number, number, number];         // of its metal, times that of the cargo trailer; and how many squares the box has
}
export const TRAILERS: Record<string, TrailerShape> = {
  semi: {
    id: 'semi', name: 'Semi-trailer', about: 'Three axles, 13.6 m, half loaded', for: 'truck', half: 1.25, low: 1.24, high: 3.98, long: 13.6, axles: [-2.2, -3.5, -4.8], radius: 0.5, tire: 0.36, inner: 0.86, outer: 1.18,
    rail: 0.42, arms: [0.38, 0.78], tower: [0.62, 1.12], hitch: [5.3, 1.17], mass: 10500, load: 4000, loadAt: 0.6, hub: 45, brake: 14000, spring: 230000, heft: 4.2, grip: 0.62, strong: 5, cells: [10, 3, 3],
  },
  cargo: {
    id: 'cargo', name: 'Cargo trailer', about: 'One axle, 750 kg', for: 'car', half: 0.68, low: 0.5, high: 1.72, long: 2.5, axles: [-0.1], radius: 0.31, tire: 0.17, inner: 0.76, outer: 0.92,
    rail: 0.36, arms: [0.2, 0.46], tower: [0.6, 0.86], hitch: [2.35, 0.42], mass: 750, load: 380, loadAt: 0.02, hub: 6, brake: 900, spring: 30000, heft: 1, grip: 0.68, strong: 1, cells: [5, 3, 3],
  },
  caravan: {
    id: 'caravan', name: 'Caravan', about: 'One axle, 1100 kg, thin walls', for: 'car', half: 1.1, low: 0.42, high: 2.56, long: 4.7, axles: [-0.2], radius: 0.32, tire: 0.19, inner: 0.78, outer: 0.98,
    rail: 0.4, arms: [0.2, 0.48], tower: [0.62, 0.9], hitch: [3.55, 0.42], mass: 1100, load: 260, loadAt: 0.1, hub: 7, brake: 1500, spring: 42000, heft: 1, grip: 0.68, strong: 1, cells: [7, 3, 4],
  },
  carrier: {
    id: 'carrier', name: 'Car trailer', about: 'Two axles, 740 kg, carries one car', for: 'car', half: 1.0, low: 0.44, high: 0.58, long: 5, axles: [0.12, -0.72], radius: 0.31, tire: 0.18, inner: 1.07, outer: 1.24,
    rail: 0.44, arms: [0.2, 0.42], tower: [0.96, 0.84], hitch: [3.75, 0.42], mass: 700, load: 0, loadAt: 0, hub: 6, brake: 1100, spring: 120000, heft: 1, grip: 0.8, strong: 1.2, cells: [6, 3, 1],
  },
};
/** The one that cars are driven onto, and where they stand on it: the floor from its rear end to its front end, m. */
export const CARRIER = { id: 'carrier', back: -2.5, front: 2.35, floor: 0.58, half: 1.0, most: 2300 };
export const isTrailer = (id: string) => id in TRAILERS;
/** The trailers this vehicle can pull. */
export const trailersFor = (id: string) => Object.values(TRAILERS).filter(t => (id === 'truck' ? t.for === 'truck' : id !== 'tank' && !isHeavy(id) && t.for === 'car'));
/** The rounded front and back of a caravan: how far the end of the box lies back at height z. */
export function nose(t: TrailerShape, z: number, end: number) {
  if (t.id !== 'caravan') return 0;
  const u = (z - t.low) / (t.high - t.low); return end > 0 ? 0.62 * Math.max(0, (u - 0.42) / 0.58) ** 1.7 : 0.22 * Math.max(0, (u - 0.55) / 0.45) ** 2;
}

export function makeTrailer(id: string): CarFile {
  const t = TRAILERS[id], semi = t.for === 'truck', S = t.strong, G = 9.81, FLOOR = t.low, END = t.long / 2 - 0.03, HALF = t.half - 0.03;
  type V = number[];
  const nodes: CarFile['nodes'] = [], beams: CarFile['beams'] = [], surface: string[][] = [], parts: CarFile['parts'] = [], struts: CarFile['struts'] = [], wheels: CarFile['wheels'] = [];
  const thin = id === 'caravan' ? 0.55 : 1;
  const materials: CarFile['materials'] = {
    frame: { k: 2.2e6 * S, damping: 160 * S, yield: 26000 * S, break: 0.45 },
    floor: { k: 5e5 * S, damping: 60 * S, yield: 8000 * S, break: 0.5 },
    post: { k: 4e5 * S, damping: 50 * S, yield: 3600 * S * thin, break: 0.55 },     // the edges of the box
    wall: { k: 2.6e5 * S, damping: 40 * S, yield: 1500 * S * thin, break: 0.6 },
    rib: { k: 2.2e5 * S, damping: 40 * S, yield: 1200 * S * thin, break: 0.7 },
    bar: { k: 2.2e6 * S, damping: 200 * S, yield: 30000 * S, break: 0.4 },          // the drawbar
    neck: { k: 1.6e7, damping: 1800, yield: 330000, break: 0.4 },                   // what the kingpin sits on
    guard: { k: 1.6e6, damping: 250, yield: 26000, break: 0.6 },                    // the bar that keeps cars from sliding below
    arm: { k: semi ? 9e6 : 1.5e6, damping: semi ? 12000 : 2000, yield: semi ? 700000 : 60000, break: semi ? 0.06 : 0.045, wear: semi ? 0.06 : 0.045 },
    upright: { k: semi ? 9e6 : 1.5e6, damping: semi ? 1500 : 150, yield: semi ? 900000 : 120000, break: 0.5 },
  };
  const flat = id === 'carrier', r3 = (v: number) => Math.round(v * 1000) / 1000;
  const node = (pos: V, mass: number, part = 'body', zone = 'cabin') => nodes.push({ id: 'n' + nodes.length, pos: pos.map(r3), mass, part, zone, radius: 0.02 }) - 1;
  const dist = (a: number, b: number) => Math.hypot(...nodes[a].pos.map((v, k) => v - nodes[b].pos[k]));
  const join = (a: number, b: number, material: string, more: object = {}) => { beams.push({ a: 'n' + a, b: 'n' + b, material, ...more }); };
  const near = (n: number, from: number[], count: number) => [...from].sort((a, b) => dist(a, n) - dist(b, n)).slice(0, count);
  const square = (q: number[], out: V) => {
    const [a, b, , d] = q.map(i => nodes[i].pos), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
    const turned = (u[1] * w[2] - u[2] * w[1]) * out[0] + (u[2] * w[0] - u[0] * w[2]) * out[1] + (u[0] * w[1] - u[1] * w[0]) * out[2] < 0;
    const n = (turned ? [...q].reverse() : q).map(i => 'n' + i); surface.push([n[0], n[1], n[2]], [n[0], n[2], n[3]]);
  };

  // The box: one layer of points all around, and behind every square one more that keeps it flat.
  const [NX, NY, NZ] = t.cells, box = new Map<string, number>(), cell = new Map<number, V>(), CZ = range(FLOOR + 0.01, t.high - 0.03, NZ), CY = range(-HALF, HALF, NY), CX = range(-END, END, NX);
  CX.forEach((x, i) => CY.forEach((y, j) => CZ.forEach((z, k) => {
    if (i > 0 && i < NX && j > 0 && j < NY && k > 0 && k < NZ) return;
    const side = i / NX * 2 - 1, back = nose(t, z, side) * Math.abs(side) ** 3 * Math.sign(side);
    const n = node([x - back, y, z], (k === 0 ? 2 : 1) * (semi ? 9 : flat ? 2.2 : 1.1), 'body', side > 0.34 ? 'front' : side < -0.34 ? 'rear' : 'cabin'); box.set([i, j, k].join(), n); cell.set(n, [i, j, k]);
  })));
  const walls = [...box.values()], floor = walls.filter(n => cell.get(n)![2] === 0);
  walls.forEach((a, q) => { for (const b of walls.slice(q + 1)) {
    const A = cell.get(a)!, B = cell.get(b)!, d = A.map((v, k) => Math.abs(v - B[k])), total = d[0] + d[1] + d[2];
    if (Math.max(...d) !== 1 || total > 2) continue;
    const edge = [NX, NY, NZ].filter((n, k) => A[k] === B[k] && A[k] % n === 0).length > 1 && total === 1;
    join(a, b, A[2] + B[2] === 0 ? 'floor' : edge ? 'post' : 'wall');
  } });
  const ribs = new Map<string, number>(), DEEP = semi ? 0.16 : flat ? 0.055 : 0.1;
  for (const axis of [0, 1, 2]) for (const end of [0, 1]) {
    const size = [NX + 1, NY + 1, NZ + 1], [p, q] = [0, 1, 2].filter(k => k !== axis);
    for (let s = 0; s + 1 < size[p]; s++) for (let u = 0; u + 1 < size[q]; u++) {
      const c = (ds: number, dt: number) => { const v = [0, 0, 0]; v[axis] = end * (size[axis] - 1); v[p] = s + ds; v[q] = u + dt; return box.get(v.join())!; };
      const four = [c(0, 0), c(1, 0), c(1, 1), c(0, 1)]; square(four, [0, 1, 2].map(k => (k === axis ? 2 * end - 1 : 0)));
      const n = node([0, 1, 2].map(k => four.reduce((z, i) => z + nodes[i].pos[k], 0) / 4 + (k === axis ? (1 - 2 * end) * DEEP : 0)), semi ? 6 : flat ? 2 : 0.9); ribs.set([axis, end, s, u].join(), n);
      const how = axis === 2 && !end ? 'floor' : 'rib';
      for (const i of four) join(n, i, how);
      for (const o of [ribs.get([axis, end, s - 1, u].join()), ribs.get([axis, end, s, u - 1].join())]) if (o !== undefined) join(n, o, how);
    }
  }
  const under = [...floor, ...[...ribs].filter(([k]) => k.startsWith('2,0')).map(([, n]) => n)];

  // The frame below the floor. Where the arms are bolted on it reaches lower.
  const D = semi ? 0.42 : 0.3, holds = t.axles.flatMap(a => [a + D, a, a - D]);
  const FX = (semi ? [-6.6, -5.95, ...holds, -0.7, 0.8, 2.2, 3.4] : [-END, ...holds, END]).sort((a, b) => a - b), isArm = (x: number) => t.axles.some(a => Math.abs(Math.abs(x - a) - D) < 0.01), isAxle = (x: number) => t.axles.includes(x);
  const deep = semi ? [0.66, 1.0] : [t.arms[0] + 0.12, t.arms[1]];
  const frame = FX.map(x => [-t.rail, t.rail].map(y => (isArm(x) || isAxle(x) ? t.arms : deep).map(z => node([x, y, z], semi ? 26 : 3.5, 'body', x < -END + 1 ? 'rear' : 'cabin'))));
  const rails = frame.flat(2);
  frame.forEach((s, i) => {
    const own = s.flat(), next = frame[i + 1]?.flat() ?? [];
    own.forEach((a, k) => { for (const b of own.slice(k + 1)) join(a, b, 'frame'); for (const b of next) join(a, b, 'frame'); });
    for (const n of own) for (const b of near(n, under, nodes[n].pos[2] > deep[0] + 0.1 ? 5 : 2)) join(n, b, 'frame');
  });
  if (semi) for (let i = 0; i + 1 < frame.length; i++) for (const j of [0, 1]) square([frame[i][j][0], frame[i + 1][j][0], frame[i + 1][j][1], frame[i][j][1]], [0, j ? 1 : -1, 0]);

  const coupling: number[] = [];
  if (semi) { // the plate with the kingpin, below the floor in front
    const plate = [-0.45, 0, 0.45].flatMap(dx => [-0.45, 0, 0.45].map(y => node([t.hitch[0] + dx, y, t.hitch[1] + 0.02], 24, 'body', 'front')));
    plate.forEach((a, i) => { for (const b of plate.slice(i + 1)) join(a, b, 'neck'); for (const b of near(a, under, 8)) join(a, b, 'neck'); for (const b of frame.at(-1)!.flat()) join(a, b, 'neck'); });
    coupling.push(...plate);
    const bar = [-1.1, -0.66, 0, 0.66, 1.1].map(y => [0.5, 0.72].map(z => node([-6.72, y, z], 7, 'body', 'rear'))), all = bar.flat(), end = frame.slice(0, 2).flat(2);
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (dist(a, b) < 0.95) join(a, b, 'guard'); for (const b of near(a, end, 4)) join(a, b, 'guard'); });
    for (let j = 0; j + 1 < bar.length; j++) square([bar[j][0], bar[j + 1][0], bar[j + 1][1], bar[j][1]], [-1, 0, 0]);
  } else { // two bars that meet at the ball
    const [hx, hz] = t.hitch, first = frame.at(-1)!.flat(), at = (x: number, y: number) => [0, 0.09].map(dz => node([x, y, hz - 0.03 + dz], 4, 'body', 'bar'));
    const mid = [-1, 1].map(s => at(END + (hx - END) * 0.42, s * t.rail * 0.6)), tip = [-1, 1].map(s => at(hx - 0.14, s * 0.09)), head = at(hx + 0.05, 0), rows = [first, mid.flat(), tip.flat(), head];
    for (let r = 0; r + 1 < rows.length; r++) { for (const a of rows[r]) for (const b of rows[r + 1]) join(a, b, 'bar'); if (r) rows[r].forEach((a, i) => { for (const b of rows[r].slice(i + 1)) join(a, b, 'bar'); }); }
    join(head[0], head[1], 'bar'); for (const a of mid.flat()) for (const b of near(a, under, 3)) join(a, b, 'bar');
    coupling.push(...mid.flat(), ...tip.flat(), ...head);
  }

  // The load lies on the floor; what is still missing up to the full weight sits on the frame.
  const near2 = under.map(n => Math.exp(-(((nodes[n].pos[0] - t.loadAt) / (t.long * 0.3)) ** 2))), all = near2.reduce((a, b) => a + b);
  const load: [number, number][] = under.map((n, i) => { const own = nodes[n].mass; nodes[n].mass = r3(own + t.load * near2[i] / all); return [n, r3(Math.max(0, nodes[n].mass - Math.max(own, semi ? 30 : 3)))]; }); // what can be taken out: a point that weighs next to nothing would swing faster than the physics can follow
  const sum = () => nodes.reduce((s, n) => s + n.mass, 0), rest = (t.mass - t.axles.length * 10 * t.hub - sum()) / rails.length;
  if (rest < 0) throw new Error(`Trailer ${id}: ${-Math.round(rest * rails.length)} kg too heavy`);
  for (const i of rails) nodes[i].mass = r3(nodes[i].mass + rest);

  // Wheels, as in car.ts.
  const body = sum(), cg = nodes.reduce((s, n) => s + n.mass * n.pos[0], 0) / body, axle = t.axles.reduce((a, b) => a + b) / t.axles.length, onAxles = (t.hitch[0] - cg) / (t.hitch[0] - axle);
  t.axles.forEach((ax, row) => { for (const s of [1, -1]) {
    const name = `${row + 1}${s > 0 ? 'L' : 'R'}`, part = 'wheel' + name, first = nodes.length, i = FX.indexOf(ax), k = s > 0 ? 1 : 0, [low, high] = t.arms;
    parts.push({ id: part, label: `trailer ${s > 0 ? 'left' : 'right'} wheel${t.axles.length > 1 ? ' ' + (row + 1) : ''}` });
    const hub = (x: number, y: number, z: number) => node([x, s * y, z], t.hub, part, 'suspension'), up = t.inner - 0.03;
    const inner = hub(ax, t.inner, t.radius), outer = hub(ax, t.outer, t.radius), top = hub(ax, up, high - 0.02), bottom = hub(ax, up, low - 0.02), arm = hub(ax - D * 0.7, up, low);
    for (let a = first; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) join(a, b, 'upright');
    const links: number[] = [], link = (a: number, b: number, what: string) => { links.push(beams.length); join(a, b, 'arm', { joint: `${part} ${what}` }); };
    for (const d of [-1, 1]) { link(bottom, frame[i + d][k][0], 'lower arm'); link(top, frame[i + d][k][1], 'upper arm'); }
    link(arm, frame[i - 1][k][0], 'trailing arm');
    const tower = node([ax, s * t.tower[0], t.tower[1]], semi ? 20 : flat ? 9 : 3); for (const b of [...near(tower, under, 4), ...near(tower, rails, 5)]) join(tower, b, 'frame');
    struts.push({ a: 'n' + top, b: 'n' + tower, k: t.spring, damping: t.spring * (semi ? 0.14 : flat ? 0.055 : 0.1), preload: Math.round(body * G * onAxles / t.axles.length / 2 * 1.06), travel: semi ? 0.1 : 0.09, break: 0.6 });
    wheels.push({
      name, right: 'n' + (s > 0 ? inner : outer), left: 'n' + (s > 0 ? outer : inner), top: 'n' + top, bottom: 'n' + bottom, torqueMounts: ['n' + frame[i - 1][k][0], 'n' + frame[i + 1][k][0]],
      radius: t.radius, width: t.tire, inertia: semi ? 13 : 0.8, brake: t.brake, driven: false, handbrake: false, steerRod: -1, steerSign: 0, links,
    });
  } });
  const lead = FX.length - 1, tail = FX.reduce((best, x, i) => (Math.abs(x + FX[lead]) < Math.abs(FX[best] + FX[lead]) ? i : best), 0);
  return {
    name: id, heft: t.heft, grip: t.grip, materials, nodes, beams, surface, struts, wheels, parts, engine: [], frame: { front: 'n' + frame[lead][1][0], back: 'n' + frame[tail][1][0] },
    trailer: { at: [t.hitch[0], 0, t.hitch[1]], nodes: coupling.map(i => 'n' + i), reach: Math.max(0, t.long / 2 - t.half), axle, semi, ...(id !== 'caravan' && { load }) }, // a caravan keeps its furniture
  };
}

/** Where everything lies on the picture made by tools/trailer-textures.py: x, y and pixels per metre. */
const SHEET = [2048, 1088], PX = 140, ATLAS: Record<string, [number, number]> = { 'semi side': [0, 0], 'semi end': [0, 392], 'caravan right': [358, 392], 'caravan left': [1340, 784], 'caravan end': [1024, 392], 'cargo side': [1340, 392], 'cargo end': [1698, 392] };
const TILE = 0.32;
/** The visible body. */
export function trailerBody(id: string): BodyMesh[] {
  const t = TRAILERS[id], semi = id === 'semi', van = id === 'caravan', bed = id === 'carrier', L = t.long / 2, { half: B, low, high } = t, { grid, box, meshes } = collect((low + high) / 2);
  const bar = (kind: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, n = Math.max(1, Math.round((x1 - x0) / (semi ? 0.7 : 0.4)))) => { const r = range(x0, x1, n); for (let i = 0; i < n; i++) box(r[i], r[i + 1], y0, y1, z0, z1, 0, kind); };

  const wheel = t.axles[0];
  if (bed) { // two tracks for the wheels, a grid between them, a rail on each side and a post with a winch in front
    bar('paint', -L, L, 0.32, B - 0.02, high - 0.035, high, 12); bar('plastic', -L + 0.05, L - 0.05, 0, 0.32, high - 0.06, high - 0.03, 10); for (const x of range(-L + 0.1, L - 0.14, 14)) box(x, x + 0.04, 0.34, B - 0.05, high, high + 0.008, 0, 'plastic');
    bar('paint', -L, L, B - 0.03, B + 0.03, high - 0.12, high + 0.05, 12); box(-L - 0.02, -L + 0.05, 0, B, high - 0.14, high - 0.01, 0, 'paint'); box(L - 0.05, L + 0.02, 0, B, high - 0.14, high + 0.05, 0, 'paint');
    box(L - 0.12, L - 0.04, 0, 0.05, high, high + 0.62, 0, 'metal'); box(L - 0.2, L - 0.02, 0, 0.13, high + 0.42, high + 0.58, 0, 'plastic'); box(L - 0.24, L - 0.18, 0, 0.09, high + 0.2, high + 0.3, 0, 'plastic');
  } else {
  // The box, with rounded edges along the roof and the corners.
  const round = van ? 0.12 : semi ? 0.03 : 0.05, NX = semi ? 44 : van ? 30 : 14, NZ = semi ? 9 : 12;
  const end = (z: number, e: number) => nose(t, z, e), arch = (x: number) => (van ? Math.max(low, t.radius + Math.sqrt(Math.max(0, 0.4 ** 2 - (x - wheel) ** 2)) * (Math.abs(x - wheel) < 0.4 ? 1 : 0)) : low);
  const WIN = { low: 1.36, high: 2.02 }, side = [[1.0, 1.72], [-1.75, -0.75]], xs = van ? withKeys(range(-1, 1, NX), [...side.flat().map(x => x / L), ...[-0.4, -0.36, -0.25, 0, 0.25, 0.36, 0.4].map(d => (wheel + d) / L)], 0.02) : range(-1, 1, NX);
  const zs = van ? withKeys(range(0, 1, NZ), [WIN.low, WIN.high].map(z => (z - low) / (high - low)), 0.04) : range(0, 1, NZ);
  const wall = (u: number, v: number): P => {
    const x0 = u * L, bottom = arch(x0), z = Math.max(bottom, low + v * (high - round - low)), back = end(z, Math.sign(u)) * Math.abs(u) ** 3;
    return [x0 - Math.sign(u) * back, B, z];
  };
  grid(xs.map(u => zs.map(v => wall(u, v))), (i, j) => {
    const x = (xs[i] + xs[i + 1]) / 2 * L, z = low + (zs[j] + zs[j + 1]) / 2 * (high - low); // the windows' places are counted without the rounding: close enough
    const w = van ? side.findIndex(([a, b]) => x > a && x < b && z > WIN.low && z < WIN.high) : -1;
    return w < 0 ? { kind: 'paint' } : { kind: 'glass', pane: 'side' + w };
  });
  const ys = range(0, B, semi ? 5 : 6), top = (u: number, y: number): P => { const [x] = wall(u, 1), d = Math.max(0, y - (B - round)) / round; return [x, y, high - round + round * Math.sqrt(Math.max(0, 1 - d * d)) + (semi ? 0 : 0.03 * (1 - (y / B) ** 2)) * (1 - Math.abs(u) ** 8)]; };
  const across = [...ys.slice(0, -1).filter(y => y < B - round), B - round, B - round * 0.62, B - round * 0.2, B];
  grid(xs.map(u => across.map(y => top(u, y))), () => ({ kind: 'paint' }));
  for (const e of [-1, 1]) {
    const w = { half: e > 0 ? 0.78 : 0.62, low: 1.42, high: e > 0 ? 1.98 : 2.0 }, yy = van ? withKeys(ys, [w.half], 0.08) : ys, zz = van ? withKeys(zs, [w.low, w.high].map(z => (z - low) / (high - round - low)), 0.04) : zs;
    grid(yy.map(y => zz.map(v => { const z = low + v * (high - round - low); return [e * (L - end(z, e)), y, z] as P; })), (i, j) => {
      const y = (yy[i] + yy[i + 1]) / 2, z = low + (zz[j] + zz[j + 1]) / 2 * (high - round - low);
      return van && y < w.half && z > w.low && z < w.high ? { kind: 'glass', pane: e > 0 ? 'front' : 'back' } : { kind: 'paint' };
    });
    grid(across.map(y => [0, 1].map(k => (k ? top(e, y) : [e * (L - end(high - round, e)), y, high - round] as P))), () => ({ kind: 'paint' }));
  }
  }
  if (van) { box(-L + 0.1, -1.2, 0, 0.95, low + 0.05, 0.95, 0, 'interior'); box(0.6, L - 0.4, 0.35, 0.95, low + 0.05, 1.3, 0, 'interior'); box(-0.9, 0.3, 0.5, 1.0, low + 0.05, 1.3, 0, 'interior'); } // a bed, benches and a kitchen behind the windows
  if (!bed) grid(range(-L, L, semi ? 14 : 6).map(x => [0, B / 2, B].map(y => [x, y, low] as P)), (i) => (van && Math.abs((i + 0.5) / 6 * 2 * L - L - wheel) < 0.4 ? { kind: 'liner' } : { kind: 'liner' }));

  // The frame and what hangs on it.
  if (semi) {
    bar('metal', -L + 0.05, 3.5, t.rail - 0.07, t.rail + 0.07, 0.72, 1.22, 12); bar('metal', 3.5, 6.2, t.rail - 0.07, t.rail + 0.07, 1.17, 1.23, 3);
    for (const x of [-6.2, -1.2, 0.4, 2.0, 3.3]) box(x, x + 0.1, 0, B - 0.1, 1.1, 1.22, 0, 'metal');
    box(5.05, 5.55, 0, 0.42, 1.19, 1.24, 0, 'metal'); box(5.27, 5.33, 0, 0.03, 1.08, 1.2, 0, 'metal');       // the kingpin
    for (const x of [2.55]) { box(x, x + 0.14, 0.72, 0.86, 0.62, 1.22, 0, 'metal'); box(x + 0.02, x + 0.12, 0.74, 0.84, 0.5, 0.62, 0, 'metal'); box(x - 0.08, x + 0.22, 0.66, 0.92, 0.46, 0.5, 0, 'metal'); box(x + 0.03, x + 0.11, 0, 0.72, 0.8, 0.88, 0, 'metal'); } // the legs it stands on without a truck, wound up
    for (const z of [0.55, 0.82]) bar('metal', -1.45, 2.3, B - 0.07, B - 0.03, z, z + 0.12, 6); for (const x of [-1.3, 0.4, 2.1]) box(x, x + 0.06, B - 0.12, B - 0.07, 0.5, 1.22, 0, 'metal'); // side guards
    box(-0.6, 0.35, B - 0.62, B - 0.14, 0.62, 1.12, 0, 'plastic');                                            // a tool box
    for (const a of t.axles) { const arc = range(0.3, Math.PI - 0.3, 10); grid(arc.map(q => [0.8, B - 0.02].map(y => [a + 0.62 * Math.cos(q), y, 0.5 + 0.6 * Math.sin(q)] as P)), () => ({ kind: 'plastic' })); box(a - 0.06, a + 0.06, 0, 0.86, 0.44, 0.56, 0, 'metal'); }
    bar('plastic', -L + 0.02, -L + 0.14, 0, B - 0.05, 0.5, 0.64, 1); bar('plastic', -L + 0.01, -L + 0.1, 0.3, B - 0.02, 0.94, 1.18, 1); box(-L + 0.05, -L + 0.12, 0.5, 0.58, 0.6, 1.2, 0, 'metal');
    flat('tail', -L - 0.005, 0.66, B - 0.06, 0.97, 1.15); flat('plate', -L - 0.003, 0, 0.26, 0.98, 1.09); box(-L, -L + 0.06, 0, 0.3, 0.94, 1.18, 0, 'plastic');
    for (const x of [-5.6, -1.6, 1.2, 4.0, 6.2]) strip('lamp', x, x + 0.1, B + 0.004, 1.15, 1.2);
    box(L - 0.02, L + 0.05, 0.2, 0.9, 1.5, 2.6, 0, 'metal'); for (const y of [0, 0.12]) box(L, L + 0.07, y, y + 0.06, 1.35, 1.45, 0, 'plastic'); // in front: a panel and the plugs for air and current
  } else {
    const [hx, hz] = t.hitch, mudguard = B + (van ? -0.02 : 0.3);
    bar('metal', -L + 0.05, L - 0.02, t.rail - 0.03, t.rail + 0.03, low - 0.12, low, 5); for (const a of t.axles) box(a - 0.03, a + 0.03, 0, t.inner, t.radius - 0.03, t.radius + 0.03, 0, 'metal');
    { // two bars that meet, with the coupling and a small wheel to stand on
      const from = [L - 0.05, t.rail], to = [hx - 0.24, 0.045], n = 5, at = (k: number, dy: number, z: number): P => [lerp(from[0], to[0], k / n), lerp(from[1], to[1], k / n) + dy, z];
      const [z0, z1] = [hz - 0.05, hz + 0.03], ring = [[-0.03, z0], [0.03, z0], [0.03, z1], [-0.03, z1], [-0.03, z0]];
      for (const one of [1]) grid(Array.from({ length: n + 1 }, (_, k) => ring.map(([dy, z]) => at(k, dy * one, z))), () => ({ kind: 'metal' }));
      box(hx - 0.3, hx - 0.08, 0, 0.045, hz - 0.04, hz + 0.05, 0, 'metal'); box(hx - 0.1, hx + 0.055, 0, 0.05, hz - 0.03, hz + 0.055, 0, 'plastic'); box(hx - 0.2, hx - 0.02, 0, 0.012, hz + 0.055, hz + 0.09, 0.2, 'metal');
      box(hx - 0.5, hx - 0.45, 0.05, 0.1, 0.24, 0.72, 0, 'metal'); const disc = range(0, 2 * Math.PI, 14); for (const y of [0.045, 0.105]) grid(disc.map(q => [[hx - 0.475, y, 0.2], [hx - 0.475 + 0.09 * Math.cos(q), y, 0.2 + 0.09 * Math.sin(q)]] as P[]), () => ({ kind: 'plastic' })); grid(disc.map(q => [0.045, 0.105].map(y => [hx - 0.475 + 0.09 * Math.cos(q), y, 0.2 + 0.09 * Math.sin(q)] as P)), () => ({ kind: 'plastic' }));
    }
    if (van) box(L - 0.02, L + 0.42, 0, 0.62, 0.5, 0.98, -0.18, 'paint'); // the box for the gas bottles
    if (bed) for (const a of t.axles) { const arc = range(-0.1, Math.PI + 0.1, 12); grid(arc.map(q => [B + 0.02, 1.25, 1.28, 1.28].map((y, k) => [a + (0.39 - (k === 3 ? 0.03 : 0)) * Math.cos(q), y, 0.31 + (0.39 - (k === 3 ? 0.03 : 0)) * Math.sin(q)] as P)), () => ({ kind: 'plastic' })); }
    else if (!van) { const arc = range(-0.25, Math.PI + 0.25, 14); grid(arc.map(q => [B - 0.01, mudguard - 0.03, mudguard, mudguard].map((y, k) => [wheel + (0.38 - (k === 3 ? 0.03 : 0)) * Math.cos(q), y, 0.31 + (0.38 - (k === 3 ? 0.03 : 0)) * Math.sin(q)] as P)), () => ({ kind: 'plastic' })); }
    bar('plastic', -L - 0.05, -L + 0.02, 0, B - 0.03, van ? 0.48 : 0.4, van ? 0.66 : 0.54, 1); const z = van ? 0.5 : 0.415;
    flat('tail', -L - 0.054, B - 0.42, B - 0.06, z, z + (van ? 0.14 : 0.11)); flat('plate', -L - 0.053, 0, 0.26, z, z + 0.11);
    for (const x of [-L + 0.2, L - 0.3]) strip('lamp', x, x + 0.08, B + 0.004, low + 0.05, low + 0.09);
  }
  /** Something flat at the rear, and on the side. */
  function flat(kind: string, x: number, y0: number, y1: number, z0: number, z1: number) { grid(range(y0, y1, 3).map(y => range(z0, z1, 1).map(z => [x, y, z] as P)), () => ({ kind })); }
  function strip(kind: string, x0: number, x1: number, y: number, z0: number, z1: number) { grid([x0, x1].map(x => [z0, z1].map(z => [x, y, z] as P)), () => ({ kind })); }

  return [...meshes.values()].map(m => {
    if (m.kind === 'glass') return { kind: m.kind, part: m.part, pane: m.pane, pos: m.pos, idx: m.idx };
    const pos: number[] = [], uv: number[] = [], seen = new Map<string, number>(), sheet = ['paint', 'lamp', 'tail', 'plate'].includes(m.kind), put = (x: number, y: number) => uv.push(x / SHEET[0], 1 - y / SHEET[1]);
    const idx = m.idx.map((v, q) => {
      const c = [0, 1, 2].map(k => { const a = m.idx[q - q % 3 + k] * 3; return m.pos.slice(a, a + 3); }), [u, w] = [1, 2].map(k => c[k].map((a, i) => a - c[0][i]));
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map(Math.abs), way = n.indexOf(Math.max(...n)), y = (c[0][1] + c[1][1] + c[2][1]) / 3, x = (c[0][0] + c[1][0] + c[2][0]) / 3, p = c[q % 3];
      const flank = Math.abs(y) > B - 0.02 ? (y > 0 ? 'left' : 'right') : '', key = `${v} ${way}${sheet ? `${flank} ${x > 0} ${y > 0}` : ''}`;
      if (!seen.has(key)) {
        seen.set(key, pos.length / 3); pos.push(...p);
        if (!sheet) uv.push(p[way === 0 ? 1 : 0] / TILE, p[way === 2 ? 1 : 2] / TILE);
        else if (m.kind === 'tail') { const [a, b] = semi ? [0.66, B - 0.06] : [B - 0.42, B - 0.06], z = semi ? [0.97, 1.15] : van ? [0.5, 0.64] : [0.415, 0.525]; put(522 + 252 * (1 - (Math.abs(p[1]) - a) / (b - a)), 786 + 92 * (1 - (p[2] - z[0]) / (z[1] - z[0]))); }
        else if (m.kind === 'plate') { const z = semi ? 0.98 : van ? 0.5 : 0.415; put(928 - p[1] / 0.26 * 127, 784 + 55 * (1 - (p[2] - z) / 0.11)); }
        else if (m.kind === 'lamp') put(1232, 816);
        else if (way === 2 && id === 'cargo' && p[2] > high - 0.2) put(1350 + (L - p[0]) * 120, 400 + Math.abs(p[1]) * 110); // the tarpaulin's top
        else if (way === 2 || (way === 0 && x > 0 && semi) || Math.abs(x) > L + 0.03) put(60 + (Math.abs(p[0]) * 60) % 380, 830 + Math.abs(p[1]) * 90);
        else if (bed) put(60 + (Math.abs(p[0]) * 60) % 380, 830 + Math.abs(p[1]) * 90);
        else if (flank) { const [a, b] = ATLAS[van ? `caravan ${flank}` : `${id} side`]; put(a + PX * (y > 0 ? L - p[0] : p[0] + L), b + PX * (high - p[2])); }
        else { const [a, b] = ATLAS[`${id} end`]; put(a + PX * (x > 0 ? B - p[1] : p[1] * -1 + B), b + PX * (high - p[2])); }
      }
      return seen.get(key)!;
    });
    return { kind: m.kind, part: m.part, pane: m.pane, pos, idx, uv: uv.map(v => Math.round(v * 1e4) / 1e4) };
  });
}
