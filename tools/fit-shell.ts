// Tells every outer node how far the visible skin lies outside it, so that contact starts where you see it.
import { readFileSync, writeFileSync } from 'node:fs';
import type { CarFile } from '../web/src/sim.ts';
import type { BodyMesh } from '../web/src/skin.ts';

const file = new URL(process.argv[2] === 'basic' ? '../cars/sedan-basic.json' : '../cars/sedan.json', import.meta.url);
const text = readFileSync(file, 'utf8'), car: CarFile = JSON.parse(text);
const body: BodyMesh[] = JSON.parse(readFileSync(new URL('../cars/sedan.body.json', import.meta.url), 'utf8'));
const outer = new Set(car.surface.flat()), MOST = 0.13;
const points = body.filter(m => ['paint', 'glass', 'trim', 'seam', 'plastic'].includes(m.kind));
const lines = text.split('\n');
for (const n of car.nodes) {
  let shell = 0.02;
  if (n.zone === 'suspension') shell = n.id === car.wheels.find(w => 'wheel' + w.name === n.part)?.[n.pos[1] > 0 ? 'left' : 'right'] ? 0.28 : 0; // the tire, around the outer end of the axle
  else if (outer.has(n.id)) {
    let d = MOST;
    for (const m of points) if (m.part === n.part) for (let v = 0; v < m.pos.length; v += 3) d = Math.min(d, Math.hypot(m.pos[v] - n.pos[0], m.pos[v + 1] - n.pos[1], m.pos[v + 2] - n.pos[2]));
    shell = Math.max(shell, Math.round(d * 1000) / 1000);
  }
  const at = lines.findIndex(l => l.startsWith(`    {"id":"${n.id}",`));
  // Low nodes keep a small ground clearance, or the car would scrape over every bump.
  lines[at] = '    ' + JSON.stringify({ ...n, radius: n.pos[2] > 0.4 && n.zone !== 'suspension' ? shell : n.radius, shell }) + (lines[at].endsWith(',') ? ',' : '');
}
writeFileSync(file, lines.join('\n'));
console.log(`shell: ${outer.size} outer nodes, ${car.surface.length} triangles`);
