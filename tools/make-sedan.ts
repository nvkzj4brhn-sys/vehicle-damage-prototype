// Generates cars/sedan.json: a block-shaped sedan on a 0.3 m lattice shaped to the body, with suspension built from beams.
import { writeFileSync } from 'node:fs';
import { belt, ROOF } from './shape.ts';

const DX = 0.3, MASS = 1400, HUB_MASS = 7, G = 9.81;
const YS = [0, 1, 2, 3, 4, 5].map(i => -0.8 + i * 0.32);
const ZS = [0.2, 0.5, 0.8, 1.1];
const XS = Array.from({ length: 14 }, (_, i) => -1.95 + i * DX);
const BUMPER_X = 2.15;
/** Where a lattice point really sits: the lattice is bent to follow the sedan's shoulder line, pillars and roof. */
function shape(x: number, y: number, z: number): number[] {
  if (z > 1) { // roof
    const t = (x + 1.35) / 1.8;
    return [ROOF.back + 0.02 + t * (ROOF.front - ROOF.back - 0.04), y * 0.67, ROOF.z - 0.05];
  }
  const px = x < -1.9 ? -2.1 : x;
  return [px, y, z > 0.7 ? belt(px) - 0.05 : z];
}

type Zone = 'front' | 'cabin' | 'rear' | 'bumper' | 'suspension';
const materials = {
  front: { k: 8e5, damping: 60, yield: 6000, break: 0.35 },
  cabin: { k: 1.4e6, damping: 60, yield: 60000, break: 0.35 },
  rear: { k: 8e5, damping: 60, yield: 7000, break: 0.35 },
  bumper: { k: 3e5, damping: 60, yield: 2500, break: 0.6 },
  subframe: { k: 8e5, damping: 60, yield: 16000, break: 0.35 }, // carries the suspension
  arm: { k: 1.5e6, damping: 150, yield: 30000, break: 0.2 },
  upright: { k: 1.5e6, damping: 150, yield: 120000, break: 0.5 },
  mount: { k: 3e5, damping: 60, yield: 2500, break: 0.12 },
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const nodes: { id: string; pos: number[]; mass: number; part: string; zone: Zone; radius: number }[] = [];
const at = new Map<string, number>();
const cell: number[][] = []; // lattice column, row and layer of each node
const key = (x: number, y: number, z: number) => [r3(x), r3(y), r3(z)].join();
const find = (x: number, y: number, z: number) => at.get(key(x, y, z));
function add(x: number, y: number, z: number, part: string, zone: Zone, weight: number) {
  cell.push([x > 2 ? XS.length : Math.round((x - XS[0]) / DX), Math.round((y + 0.8) / 0.32), Math.round((z - 0.2) / DX)]);
  at.set(key(x, y, z), nodes.length);
  nodes.push({ id: 'n' + nodes.length, pos: shape(x, y, z).map(r3), mass: weight, part, zone, radius: 0.02 });
}

const engineIds: string[] = [];
for (const x of XS) for (const y of YS) for (const z of ZS) {
  if (z > 0.85 && !(x > -1.6 && x < 0.7)) continue;
  if (Math.abs(Math.abs(x) - 1.35) < 0.01 && Math.abs(y) > 0.7 && z < 0.75) continue; // wheel wells
  const engine = x > 0.8 && x < 1.5 && Math.abs(y) < 0.45 && z < 0.75;
  add(x, y, z, 'body', x > 0.751 ? 'front' : x < -1.3 ? 'rear' : 'cabin', engine ? 5 : 1);
  if (engine) engineIds.push('n' + (nodes.length - 1));
}
for (const y of YS) for (const z of ZS.slice(0, 3)) add(BUMPER_X, y, z, 'frontBumper', 'bumper', 0.35);
const total = nodes.reduce((s, n) => s + n.mass, 0);
for (const n of nodes) n.mass = Math.round(n.mass * (MASS - 20 * HUB_MASS) / total * 1e4) / 1e4;

const beams: { a: string; b: string; material: string }[] = [];
for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
  const a = nodes[i], b = nodes[j];
  const step = cell[i].map((v, k) => Math.abs(v - cell[j][k])); // join neighbours along edges and face diagonals
  if (Math.max(...step) > 1 || step[0] + step[1] + step[2] > 2) continue;
  const zones = [a.zone, b.zone];
  const nearAxle = [a, b].every(n => Math.abs(Math.abs(n.pos[0]) - 1.35) < 0.31 && Math.abs(n.pos[1]) < 0.5);
  const material = a.part !== b.part ? 'mount' : nearAxle ? 'subframe' : (['bumper', 'front', 'rear', 'cabin'] as const).find(z => zones.includes(z))!;
  beams.push({ a: a.id, b: b.id, material });
}

// Suspension: an upright on two A-arms, a spring strut and a steering (or toe) rod at each corner.
// Struts are preloaded with the weight they carry, so the car starts at ride height.
const sprung = nodes.reduce((s, n) => s + n.mass, 0), cgX = nodes.reduce((s, n) => s + n.mass * n.pos[0], 0) / sprung;
const AXLE = 1.35, WHEEL_R = 0.31, SPRING = 30000;
const struts: object[] = [], wheels: object[] = [];
for (const [name, ex, sy] of [['FL', 1, 1], ['FR', 1, -1], ['RL', -1, 1], ['RR', -1, -1]] as [string, number, number][]) {
  const x = ex * AXLE, first = nodes.length;
  const hub = (px: number, y: number, z: number) => {
    nodes.push({ id: 'n' + nodes.length, pos: [r3(px), r3(sy * y), z], mass: HUB_MASS, part: 'wheel' + name, zone: 'suspension', radius: 0.02 });
    return 'n' + (nodes.length - 1);
  };
  const inner = hub(x, 0.6, WHEEL_R), outer = hub(x, 0.8, WHEEL_R), top = hub(x, 0.58, 0.48), bottom = hub(x, 0.58, 0.18), steerArm = hub(x - 0.15, 0.58, WHEEL_R);
  for (let i = first; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) beams.push({ a: nodes[i].id, b: nodes[j].id, material: 'upright' });
  const body = (px: number, y: number, z: number) => 'n' + find(px, sy * y, z)!;
  const links: number[] = [];
  const link = (a: string, b: string) => { links.push(beams.length); beams.push({ a, b, material: 'arm' }); };
  for (const dx of [-0.3, 0.3]) { link(bottom, body(x + dx, 0.16, 0.2)); link(top, body(x + dx, 0.16, 0.5)); }
  link(steerArm, body(x - 0.3, 0.16, 0.2));
  const load = sprung * G * (0.5 + ex * cgX / (2 * AXLE)) / 2;
  struts.push({ a: top, b: body(x, 0.48, 0.8), k: SPRING, damping: 2400, preload: Math.round(load * 1.04), travel: 0.09, break: 0.6 });
  wheels.push({
    name, right: sy > 0 ? inner : outer, left: sy > 0 ? outer : inner, top, bottom,
    torqueMounts: [body(x - 0.3, 0.16, 0.2), body(x + 0.3, 0.16, 0.2)],
    radius: WHEEL_R, width: 0.2, inertia: 0.9, brake: ex > 0 ? 2200 : 1500, driven: ex > 0, handbrake: ex < 0,
    steerRod: ex > 0 ? links[4] : -1, steerSign: -sy, links,
  });
}
const frame = { front: 'n' + find(0.45, 0.16, 0.2), back: 'n' + find(-0.75, 0.16, 0.2) };
console.log(`weight on front wheels ${((0.5 + cgX / (2 * AXLE)) * 100).toFixed(0)}%`);

// Outer skin: faces of filled lattice cells that no other cell shares, plus sloped screens.
type Face = { n: number[]; kind: 'paint' | 'glass' | 'bumper' };
const faces = new Map<string, Face>();
const put = (n: (number | undefined)[], kind: Face['kind']) => {
  if (n.some(v => v === undefined)) return;
  const k = [...n].sort().join();
  if (faces.has(k)) faces.delete(k); else faces.set(k, { n: n as number[], kind });
};
for (let i = 0; i + 1 < XS.length; i++) for (let j = 0; j + 1 < YS.length; j++) for (let k = 0; k + 1 < ZS.length; k++) {
  const p = (a: number, b: number, c: number) => find(XS[i + a], YS[j + b], ZS[k + c]);
  const all = [0, 1].flatMap(a => [0, 1].flatMap(b => [0, 1].map(c => p(a, b, c))));
  if (all.some(v => v === undefined)) continue;
  const side = k === 2 ? 'glass' : 'paint';
  for (const s of [0, 1]) {
    put([p(s, 0, 0), p(s, 1, 0), p(s, 1, 1), p(s, 0, 1)], side);
    put([p(0, s, 0), p(1, s, 0), p(1, s, 1), p(0, s, 1)], side);
    put([p(0, 0, s), p(1, 0, s), p(1, 1, s), p(0, 1, s)], 'paint');
  }
}
for (const [roof, deck] of [[0.45, 0.75], [-1.35, -1.65]]) {
  for (let j = 0; j + 1 < YS.length; j++) {
    const [y, Y] = [YS[j], YS[j + 1]];
    put([find(roof, y, 0.8), find(roof, Y, 0.8), find(roof, Y, 1.1), find(roof, y, 1.1)], 'glass'); // drop upright face
    put([find(roof, y, 0.8), find(deck, y, 0.8), find(deck, Y, 0.8), find(roof, Y, 0.8)], 'paint'); // drop covered deck
    put([find(deck, y, 0.8), find(deck, Y, 0.8), find(roof, Y, 1.1), find(roof, y, 1.1)], 'glass');
  }
  for (const y of [YS[0], YS[5]]) put([find(roof, y, 0.8), find(deck, y, 0.8), find(roof, y, 1.1)], 'glass');
}
for (let j = 0; j + 1 < YS.length; j++) for (let k = 0; k < 2; k++)
  put([find(BUMPER_X, YS[j], ZS[k]), find(BUMPER_X, YS[j + 1], ZS[k]), find(BUMPER_X, YS[j + 1], ZS[k + 1]), find(BUMPER_X, YS[j], ZS[k + 1])], 'bumper');

const panels = [...faces.values()].map(f => ({ nodes: f.n.map(i => nodes[i].id), kind: f.kind }));
const lines = (a: object[]) => '[\n' + a.map(o => '    ' + JSON.stringify(o)).join(',\n') + '\n  ]';
writeFileSync(new URL('../cars/sedan.json', import.meta.url),
  `{\n  "name": "sedan",\n  "materials": ${JSON.stringify(materials)},\n  "nodes": ${lines(nodes)},\n  "beams": ${lines(beams)},\n  "struts": ${lines(struts)},\n  "wheels": ${lines(wheels)},\n  "frame": ${JSON.stringify(frame)},\n  "engine": ${JSON.stringify(engineIds)},\n  "panels": ${lines(panels)}\n}\n`);
console.log(`${nodes.length} nodes, ${beams.length} beams, ${panels.length} panels`);
