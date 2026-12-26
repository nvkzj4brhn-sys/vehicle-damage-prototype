// Writes what web/src/garage/ makes to cars/, for the tests, for Blender (textures.py) and for reading:
//   cars/<vehicle>[-basic|-nodes|-zones|-both].json   the beam structure
//   cars/<vehicle>.body.json                          the visible body
// The page does not use these files: it makes the same when it starts.
//   node tools/make-cars.ts [vehicle]
import { writeFileSync } from 'node:fs';
import { bodyOf, buildsOf, carOf, MODELS } from '../web/src/garage/index.ts';

const lines = (a: object[]) => '[\n' + a.map(o => '    ' + JSON.stringify(o)).join(',\n') + '\n  ]';
const save = (name: string, text: string) => writeFileSync(new URL(`../cars/${name}.json`, import.meta.url), text);
for (const id of process.argv[2] ? [process.argv[2]] : MODELS) {
  const body = bodyOf(id);
  save(id + '.body', '[\n' + body.map(m => JSON.stringify(m)).join(',\n') + '\n]\n');
  console.log(`${id}: body of ${body.reduce((s, m) => s + m.pos.length / 3, 0)} vertices and ${body.reduce((s, m) => s + m.idx.length / 3, 0)} triangles`);
  for (const build of buildsOf(id)) {
    const c = carOf(id, build);
    save(id + (build === 'fine' ? '' : '-' + build), `{\n  "name": "${c.name}",\n${c.heft ? `  "heft": ${c.heft}, "power": ${c.power ?? 1},\n` : c.power ? `  "power": ${c.power},\n` : ''}${c.grip ? `  "grip": ${c.grip},\n` : ''}${c.spare ? `  "spare": ${c.spare},\n` : ''}${c.tail ? `  "tail": ${c.tail},\n` : ''}${c.settled ? `  "settled": ${c.settled},\n` : ''}  "materials": ${JSON.stringify(c.materials)},\n  "nodes": ${lines(c.nodes)},\n  "beams": ${lines(c.beams)},\n  "surface": ${lines(c.surface)},\n  "struts": ${lines(c.struts)},\n  "wheels": ${lines(c.wheels)},\n  "parts": ${lines(c.parts)},\n  "frame": ${JSON.stringify(c.frame)},\n  "engine": ${JSON.stringify(c.engine)}${c.tank ? `,\n  "tank": ${JSON.stringify(c.tank)}` : ''}\n}\n`);
    console.log(`  ${build}: ${c.nodes.length} nodes, ${c.beams.length} beams`);
  }
}
