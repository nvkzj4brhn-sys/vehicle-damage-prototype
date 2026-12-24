import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BODY, KIND, TRUCK } from './which.ts';
import { sizeOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { NO_INPUT, Sim, type CarFile } from '../../web/src/sim.ts';
import { FAST, PLAIN } from '../../web/src/generated/skin.ts';
import { FOLLOW, Skin, type BodyMesh } from '../../web/src/skin.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../cars/${f}`, import.meta.url), 'utf8'));
const car: CarFile = read(`${process.env.CAR ?? 'sedan'}.json`), body: BodyMesh[] = BODY;

test('the undamaged skin matches the modelled body', () => {
  const skin = new Skin(car, body);
  skin.update(Float32Array.from(car.nodes.flatMap(n => n.pos)), new Float32Array(car.beams.length + car.struts.length));
  for (const m of skin.meshes) m.pos.forEach((v, i) => assert.ok(Math.abs(v - m.rest[i]) < 1e-3));
});

test('the skin code runs with and without vector instructions', () => {
  for (const code of [FAST, PLAIN]) assert.ok(WebAssembly.validate(Buffer.from(code, 'base64')));
});

test('outer surfaces face outward', () => {
  const skin = new Skin(car, body);
  skin.update(Float32Array.from(car.nodes.flatMap(n => n.pos)), new Float32Array(car.beams.length + car.struts.length));
  let wrong = 0;
  for (const m of skin.meshes) if (m.kind === 'paint' || m.kind === 'glass') for (let v = 0; v < m.pos.length; v += 3) {
    const [x, y, z] = m.pos.slice(v, v + 3), [a, b, c] = m.normal.slice(v, v + 3);
    const inward = TRUCK ? Math.abs(y) > 1.22 && z > 1.3 && z < 2.8 && x > 1.1 && x < 2.6 && b * Math.sign(y) < 0.5 : KIND !== 'sedan' ? Math.abs(y) > 0.95 * sizeOf(KIND).wide / 2 && z > 0.5 && z < 0.8 && Math.abs(x) < 1 && b * Math.sign(y) < 0.3 : z > 1.3 ? c < 0.2 : Math.abs(y) > 0.86 && z < 0.8 ? b * Math.sign(y) < 0.5 : Math.abs(x) > 2.18 ? a * Math.sign(x) < 0.5 : false;
    if (inward || Math.hypot(a, b, c) < 0.5) wrong++;
  }
  assert.equal(wrong, 0);
});

for (const p of PRESETS.filter(p => !p.drive && !p.center)) for (const speed of [p.speed, p.speed * 1.5]) for (const c of p.other ? [0, 1] : [0])
  test(`${p.name}${p.other ? `, ${c ? 'blue' : 'red'} car` : ''} at ${speed} km/h: skin follows with no spikes or holes`, async t => {
    const sim = await Sim.create(car, p, speed), skin = new Skin(car, body);
    skin.setObstacles(p);
    const partNodes = new Map<string, number[]>();
    car.nodes.forEach((n, i) => partNodes.set(n.part, [...(partNodes.get(n.part) ?? []), i]));
    // How far the skin stands off its structure on an undamaged car. The structure stops at an obstacle's surface,
    // so no skin point should ever need moving further than this.
    let standOff = 0;
    body.forEach(m => { for (let v = 0; v < m.pos.length; v += 3) standOff = Math.max(standOff, Math.min(...partNodes.get(m.part)!.map(i => Math.hypot(...car.nodes[i].pos.map((c, a) => c - m.pos[v + a]))))); });
    let hidden = 0, ripped = 0, pushed = 0, far = 0, ms = 0, frames = 0;
    const total = body.reduce((s, m) => s + m.idx.length / 3, 0);
    for (let time = 0; time < 3 / (speed / 3.6) + 0.35; time += 1 / 60) {
      sim.step(33);
      const nodes = sim.positions().subarray(c * sim.nodeCount * 3, (c + 1) * sim.nodeCount * 3), strain = sim.strain().subarray(c * sim.beamCount, (c + 1) * sim.beamCount);
      const began = performance.now();
      skin.update(nodes, strain);
      ms += performance.now() - began; frames++;
      // A hole is only right where the structure under it has broken apart.
      let torn = 0, wrong = 0;
      for (const m of skin.meshes) if (m.kind !== 'glass') for (let t = 0; t < m.idx.length; t += 3) if (m.idx[t] === m.idx[t + 1]) {
        torn++;
        let intact = true;
        for (let k = 0; k < 3; k++) for (let f = 0; f < FOLLOW; f++) if (skin.hold[m.bindNode[m.allIdx[t + k] * FOLLOW + f]] < 1) intact = false;
        if (intact) wrong++;
      }
      hidden = Math.max(hidden, wrong); ripped = Math.max(ripped, torn);
      pushed = Math.max(pushed, ...skin.meshes.map(m => m.pushed));
      if (frames % 6) continue;
      skin.meshes.forEach((m, k) => {
        const own = partNodes.get(body[k].part)!;
        for (let t = 0; t < m.idx.length; t += 21) { // every 7th triangle still drawn: distance to the nearest structure node
          if (m.idx[t] === m.idx[t + 1]) continue;
          const v = m.idx[t] * 3;
          let d = 9;
          for (const i of own) d = Math.min(d, Math.hypot(m.pos[v] - nodes[i * 3], m.pos[v + 1] - nodes[i * 3 + 1], m.pos[v + 2] - nodes[i * 3 + 2]));
          assert.ok(Number.isFinite(d)); far = Math.max(far, d);
        }
      });
    }
    // Points that touched at the start must still touch, unless they belong to different parts.
    const seams = new Map<string, number[]>();
    let gap = 0;
    skin.meshes.forEach((m, k) => { for (let v = 0; v < m.pos.length; v += 3) {
      const key = body[k].part + m.rest.slice(v, v + 3).join(), q = [m.pos[v], m.pos[v + 1], m.pos[v + 2]], o = seams.get(key);
      if (o && m.kind !== 'glass') gap = Math.max(gap, Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2])); else if (m.kind !== 'glass') seams.set(key, q);
    } });
    const glass = skin.meshes.filter(m => m.damage).map(m => `${m.pane} ${m.damage === 2 ? 'gone' : 'cracked'}`);
    t.diagnostic(`holes ${(hidden / total * 100).toFixed(2)}%, ripped with the structure ${(ripped / total * 100).toFixed(2)}%, farthest ${(far * 100).toFixed(0)} cm from structure, moved ${(pushed * 100).toFixed(0)} cm by obstacles, seam ${(gap * 1000).toFixed(1)} mm, ${(ms / frames).toFixed(1)} ms per frame; ${glass.join(', ') || 'glass whole'}`);
    assert.ok(hidden / total < 0.002, 'no holes in unbroken structure');
    assert.ok(ripped / total < (speed > p.speed ? 0.08 : 0.04), 'the body stays mostly whole');
    assert.ok(far < Math.max(0.45, standOff + 0.1), 'no spikes');
    assert.ok(pushed < standOff, `moved ${pushed} m, stand-off ${standOff} m`);
    assert.ok(gap < 0.001, 'seams closed');
  });

for (const id of ['drive', 'wall', 'pole', 'roll', 'headon'])
  test(`${id}: moving whole parts instead of rebuilding them leaves the skin in the same place`, async () => {
    const p = PRESETS.find(p => p.id === id)!, sim = await Sim.create(car, p, p.speed);
    if (p.drive) sim.controls({ gas: 1, brake: 0, steer: 0.2, handbrake: 0 });
    const full = new Skin(car, body), lazy = new Skin(car, body), n = car.nodes.length * 3, m = sim.strain().length / sim.carCount;
    full.setObstacles(p); lazy.setObstacles(p);
    let off = 0, kept = 0, inside = 0; // inside: the engine, a stiff block: moving it whole is exact, rebuilding it lags a few frames behind its turning
    for (let i = 0; i < 150; i++) {
      sim.step(33);
      const pos = sim.positions().slice(0, n), strain = sim.strain().slice(0, m);
      full.update(pos, strain); lazy.update(pos, strain, true);
      lazy.meshes.forEach((b, k) => {
        const a = full.meshes[k].pos, q = b.pos, M = b.matrix;
        if (!b.fresh) kept++;
        for (let v = 0; v < q.length; v += 9)
          { const far = Math.hypot(...[0, 1, 2].map(r => M[r] * q[v] + M[r + 4] * q[v + 1] + M[r + 8] * q[v + 2] + M[r + 12] - a[v + r])); if (body[k].part === 'engine') inside = Math.max(inside, far); else off = Math.max(off, far); }
      });
    }
    assert.ok(kept > 0, 'some parts were only moved');
    assert.ok(inside < 0.05, `engine ${(inside * 1000).toFixed(0)} mm apart`);
    assert.ok(off < (process.env.CAR?.endsWith('-basic') && KIND !== 'sedan' ? 0.05 : 0.012), `at most 12 mm apart, was ${(off * 1000).toFixed(1)} mm`);
  });

test('the pictures and soft shadows made in Blender fit this body', () => {
  const look = read(KIND === 'sedan' ? 'look.json' : `${KIND}.look.json`);
  assert.equal(look.ao.length, body.length);
  body.forEach((m, i) => {
    const where = `${m.kind} ${m.part}: run tools/textures.py again after changing the body`;
    if (m.kind !== 'glass') assert.equal(m.uv!.length, m.pos.length / 3 * 2, where);
    if (['paint', 'trim', 'lamp', 'tail', 'plate'].includes(m.kind)) assert.ok(m.uv!.every(v => v >= 0 && v <= 1), where);
    if (['interior', 'liner', 'metal', 'plastic'].includes(m.kind)) assert.equal(look.ao[i].length, m.pos.length / 3, where);
  });
});

test('metal wrinkles from a light crash on, and not from hard driving', async t => {
  const most = (sim: Sim) => { const skin = new Skin(car, body); skin.update(sim.positions(), sim.strain()); return Math.max(...skin.meshes.map((m, k) => (body[k].kind === 'paint' ? m.crush.reduce((a, b) => Math.max(a, b), 0) : 0))); };
  const drive = await Sim.create(car, { ...PRESETS.find(p => p.drive && !p.park)!, boxes: [], poles: [], ramps: [], other: undefined }, 0);
  for (let i = 0; i < 12; i++) { drive.controls({ ...NO_INPUT, gas: i % 4 < 3 ? 1 : 0, brake: i % 4 < 3 ? 0 : 1, steer: i % 2 ? 1 : -1 }); drive.step(1000); }
  const driven = most(drive); // before the next car: the calculation is shared
  const bump = await Sim.create(car, PRESETS.find(p => p.id === 'wall')!, 15); bump.step(2000);
  t.diagnostic(`most bent point after 6 s of hard driving ${driven.toFixed(4)}, after 15 km/h into the wall ${most(bump).toFixed(3)}`);
  assert.ok(driven <= 0.004 && most(bump) > (TRUCK ? 0.03 : 0.05)); // the picture shows wrinkles from 0.004 on
});
