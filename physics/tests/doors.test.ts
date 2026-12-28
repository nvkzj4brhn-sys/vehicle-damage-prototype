// The doors of the bus: they swing inward as two stiff leaves each, stay with the bus however it lies, and leave its physics alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ajar, ajarBetween, climbed, jam, OPENING, order, shut, SHUTTING, STEP, swung } from '../../web/src/doors.ts';
import { bodyOf, carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Sim } from '../../web/src/sim.ts';
import { Skin } from '../../web/src/skin.ts';
import { moveOf } from '../../web/src/stream.ts';

const car = carOf('bus', 'fine'), body = bodyOf('bus'), whole = Float32Array.from(car.nodes.flatMap(n => n.pos)), strain = new Float32Array(car.beams.length + car.struts.length);
const leaves = (s: Skin) => s.meshes.filter(m => m.leaf);
/** All nodes turned about the way ahead, then to the left, and put somewhere. */
function put(roll: number, yaw: number, at: number[]) { const p = whole.slice(), [a, b, c, d] = [Math.cos(roll), Math.sin(roll), Math.cos(yaw), Math.sin(yaw)], go = (x: number, y: number, z: number) => { const v = a * y - b * z, w = b * y + a * z; return [c * x - d * v + at[0], d * x + c * v + at[1], w + at[2]]; }; for (let i = 0; i < p.length; i += 3) p.set(go(p[i], p[i + 1], p[i + 2]), i); return { p, go }; }

test('the doors open and shut smoothly, and turn around on the way', () => {
  let d = order(undefined, true, 10); assert.equal(ajar(d, 10), 0); assert.equal(ajar(d, 10 + OPENING), 1); let last = 0; for (let t = 10; t < 10 + OPENING; t += 0.05) { assert.ok(ajar(d, t) >= last && ajar(d, t) - last < 0.09); last = ajar(d, t); }
  const half = ajar(d, 10.6); d = order(d, false, 10.6); assert.ok(Math.abs(ajar(d, 10.6) - half) < 1e-9, 'from where they are'); assert.equal(order(d, false, 11), d); assert.equal(ajar(d, 10.6 + SHUTTING), 0); d = order(d, true, 10.9); assert.ok(ajar(d, 10.9) > 0 && ajar(d, 10.9) < half);
  assert.equal(ajar(undefined, 5), 0); assert.equal(ajar(order(d, true, 0), 0), 0, 'a new run begins with shut doors');
  assert.equal(ajarBetween(5, Infinity, 4.9), 0); assert.equal(ajarBetween(5, Infinity, 9), 1); assert.equal(ajarBetween(5, 12, 12), 1); assert.equal(ajarBetween(5, 12, 12 + SHUTTING), 0); assert.ok(ajarBetween(5, 5.5, 5.5) < 0.6); assert.equal(ajarBetween(-1e9, -1e9, 3), 0);
});

test('each door has two leaves that clear the doorway and never reach out of the bus', () => {
  const skin = new Skin(car, body), list = leaves(skin); assert.equal(new Set(list.map(m => m.pane)).size, 4); skin.update(whole, strain, true); const shut = list.map(m => m.pos.slice()); assert.ok(!skin.due);
  for (const open of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) {
    skin.doors = [open, open]; assert.ok(skin.due, 'also when the bus stands still'); skin.update(whole, strain, true); assert.ok(!skin.due);
    list.forEach((m, k) => {
      const { x, wide, way } = m.leaf!; let far = 0; for (let o = 0; o < m.pos.length; o += 3) { assert.ok(m.pos[o + 1] > -1.252, `${m.pane} reaches out`); assert.ok(m.pos[o + 1] < -0.5 && m.pos[o + 2] > 0.36 && m.pos[o + 2] < 2.4); far = Math.max(far, (m.pos[o] - x) * way); assert.ok((m.pos[o] - x) * way > -0.001, 'through the doorpost'); assert.ok(Math.abs(Math.hypot(m.normal[o], m.normal[o + 1], m.normal[o + 2]) - 1) < 1e-3); }
      if (open === 1) assert.ok(far < 0.07, `${(far * 100).toFixed(0)} cm of the doorway stay blocked`); else assert.ok(far <= wide * Math.cos(open * Math.PI / 2) + 0.065);
      for (let q = 3; q < m.pos.length; q += 21) assert.ok(Math.abs(Math.hypot(m.pos[q] - m.pos[0], m.pos[q + 1] - m.pos[1], m.pos[q + 2] - m.pos[2]) - Math.hypot(shut[k][q] - shut[k][0], shut[k][q + 1] - shut[k][1], shut[k][q + 2] - shut[k][2])) < 1e-4, 'stiff');
    });
  }
  skin.doors = [0, 1]; skin.update(whole, strain, true); list.forEach((m, k) => { if (m.leaf!.door === 0) assert.ok(m.pos.every((v, i) => Math.abs(v - shut[k][i]) < 1e-5), 'each door by itself'); }); assert.ok(swung(list[0].leaf!, 0).every((v, i) => Math.abs(v - [1, 0, 0, 0][i]) < 1e-12));
});

test('open doors go wherever the bus goes, also on its side and in a replay', () => {
  const still = new Skin(car, body); still.doors = [1, 0.6]; still.update(whole, strain); const skin = new Skin(car, body); skin.doors = [1, 0.6]; skin.update(whole, strain, true);
  for (const [roll, yaw, at] of [[0, 1.2, [40, -3, 0.2]], [0.1, 1.25, [40.4, -3, 0.4]], [0.35, 1.4, [41, -2, 1]]] as [number, number, number[]][]) { const { p, go } = put(roll, yaw, at); skin.update(p, strain, true); check(skin, go); }
  const over = put(-Math.PI / 2, 2.2, [7, 8, 1.3]); skin.rewind(); skin.update(over.p, strain, true); check(skin, over.go);
  function check(s: Skin, go: (x: number, y: number, z: number) => number[]) { leaves(s).forEach((m, k) => { const q = leaves(still)[k], M = m.matrix; for (let o = 0; o < m.pos.length; o += 3) { const [x, y, z] = [m.pos[o], m.pos[o + 1], m.pos[o + 2]], now = [0, 1, 2].map(r => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r]), want = go(q.pos[o], q.pos[o + 1], q.pos[o + 2]); assert.ok(Math.hypot(now[0] - want[0], now[1] - want[1], now[2] - want[2]) < 0.004, `${m.pane} ${Math.hypot(now[0] - want[0], now[1] - want[1], now[2] - want[2])}`); } }); }
});

test('a broken door no longer moves, and shutting the others goes on', () => {
  let d = order(undefined, true, 0); d = jam(d, [false, false], 1); assert.equal(d.stuck, undefined); const at = ajar(d, 0.6, 0); d = jam(d, [true, false], 0.6); assert.ok(at > 0.2 && at < 0.8); assert.equal(ajar(d, 5, 0), at); assert.equal(ajar(d, 5, 1), 1); assert.equal(jam(d, [true, false], 3), d);
  d = order(d, false, 6); assert.equal(ajar(d, 9, 0), at); assert.equal(ajar(d, 9, 1), 0); assert.ok(!shut(d, 9), 'it still has to be told'); d = jam(d, [false, false], 9); assert.equal(ajar(d, 9, 0), 0, 'repaired'); assert.ok(shut(d, 9)); let q = jam(order(undefined, false, 0), [true, true], 1); assert.ok(shut(q, 1)); q = order(q, true, 2); assert.equal(ajar(q, 9), 0, 'broken while shut: stays shut');
  assert.equal(climbed(0.5), STEP); assert.equal(climbed(1.6), 0); assert.ok(climbed(1.4) > 0 && climbed(-1.4) < STEP);
});

test('in a crash with open doors the skin keeps up with the structure', async t => {
  const p = { ...PRESETS.find(p => p.id === 'tbone')! }, sim = await Sim.create(car, p, p.speed), skin = new Skin(car, body), [n, m0] = [whole.length, strain.length], ids = car.parts.map(q => q.id); assert.ok(ids.includes('doorFR') && ids.includes('doorMR')); assert.equal(sim.parts(0).length, ids.length); skin.setObstacles(p); skin.doors = [1, 1]; let far = 0;
  for (let k = 0; k < 40; k++) { sim.step(50); skin.doors = [1 - k / 80, 1]; const pos = sim.positions().slice(0, n); skin.update(pos, sim.strain().slice(0, m0), true); far = 0;
    for (const m of leaves(skin)) { const M = m.matrix; for (let o = 0; o < m.pos.length; o += 3) { const q = [0, 1, 2].map(r => M[r] * m.pos[o] + M[4 + r] * m.pos[o + 1] + M[8 + r] * m.pos[o + 2] + M[12 + r]); let near = 9; for (const i of m.nodes) near = Math.min(near, Math.hypot(pos[i * 3] - q[0], pos[i * 3 + 1] - q[1], pos[i * 3 + 2] - q[2])); far = Math.max(far, near); } } assert.ok(far < 1.3, `${far} m from its door`); }
  t.diagnostic(`parts: ${sim.parts(0).join()}, dent ${(sim.stats().dent * 100).toFixed(0)} cm`); assert.ok(sim.stats().impactTime > 0);
});

test('the friend may open doors, and nothing else that makes no sense', () => {
  assert.equal((moveOf({ type: 'controls', controls: { doors: 1 } }) as any).controls.doors, 1); for (const junk of [2, 'x', NaN, null, {}]) assert.equal((moveOf({ type: 'controls', controls: { doors: junk } }) as any).controls.doors, undefined);
});
