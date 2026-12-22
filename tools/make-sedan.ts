// Generates cars/sedan.json: a block-shaped sedan structure on a 0.3 m lattice.
import { writeFileSync } from 'node:fs';

const DX = 0.3, MASS = 1400, REACH = DX * 1.76;
const YS = [0, 1, 2, 3, 4, 5].map(i => -0.8 + i * 0.32);
const ZS = [0.2, 0.5, 0.8, 1.1];
const XS = Array.from({ length: 14 }, (_, i) => -1.95 + i * DX);
const BUMPER_X = 2.1;

type Zone = 'front' | 'cabin' | 'rear' | 'bumper';
const materials = {
  front: { k: 8e5, damping: 60, yield: 6000, break: 0.35 },
  cabin: { k: 1.4e6, damping: 60, yield: 60000, break: 0.35 },
  rear: { k: 8e5, damping: 60, yield: 7000, break: 0.35 },
  bumper: { k: 3e5, damping: 60, yield: 2500, break: 0.6 },
  mount: { k: 3e5, damping: 60, yield: 2500, break: 0.12 },
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const nodes: { id: string; pos: number[]; mass: number; part: string; zone: Zone; radius: number }[] = [];
const at = new Map<string, number>();
const key = (x: number, y: number, z: number) => [r3(x), r3(y), r3(z)].join();
const find = (x: number, y: number, z: number) => at.get(key(x, y, z));
function add(x: number, y: number, z: number, part: string, zone: Zone, weight: number) {
  // Lowest nodes near the four wheel positions carry the car at ride height; the rest can touch the ground.
  const wheel = z < 0.3 && Math.abs(y) > 0.7 && [-1.35, 1.35].some(w => Math.abs(x - w) < 0.31) && part === 'body';
  at.set(key(x, y, z), nodes.length);
  nodes.push({ id: 'n' + nodes.length, pos: [r3(x), r3(y), r3(z)], mass: weight, part, zone, radius: wheel ? 0.2 : 0.02 });
}

for (const x of XS) for (const y of YS) for (const z of ZS) {
  if (z > 0.85 && !(x > -1.6 && x < 0.7)) continue;
  const engine = x > 0.8 && x < 1.5 && Math.abs(y) < 0.45 && z < 0.75;
  add(x, y, z, 'body', x > 0.751 ? 'front' : x < -1.3 ? 'rear' : 'cabin', engine ? 2.5 : 1);
}
for (const y of YS) for (const z of ZS.slice(0, 3)) add(BUMPER_X, y, z, 'frontBumper', 'bumper', 0.35);
const total = nodes.reduce((s, n) => s + n.mass, 0);
for (const n of nodes) n.mass = Math.round(n.mass * MASS / total * 1e4) / 1e4;

const beams: { a: string; b: string; material: string }[] = [];
for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
  const a = nodes[i], b = nodes[j];
  if (Math.hypot(...a.pos.map((v, k) => v - b.pos[k])) > REACH) continue;
  const zones = [a.zone, b.zone];
  const material = a.part !== b.part ? 'mount' : (['bumper', 'front', 'rear', 'cabin'] as const).find(z => zones.includes(z))!;
  beams.push({ a: a.id, b: b.id, material });
}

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
  `{\n  "name": "sedan",\n  "materials": ${JSON.stringify(materials)},\n  "nodes": ${lines(nodes)},\n  "beams": ${lines(beams)},\n  "panels": ${lines(panels)}\n}\n`);
console.log(`${nodes.length} nodes, ${beams.length} beams, ${panels.length} panels`);
