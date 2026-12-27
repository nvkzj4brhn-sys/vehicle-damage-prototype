// The demolition derby: who is out and when, computer drivers that wreck each other and nobody else, and how it travels to a second player.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA, arenaWalls, Derby, derbyCars, LIMIT, orderOf, wreckers, wreckerSetup, type DerbySetup } from '../../web/src/derby.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { bundle, Receiver, Sender, unbundle } from '../../web/src/stream.ts';
import type { Snapshot } from '../../web/src/worker.ts';

const chance = (seed: number) => () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 4) % 1e6 / 1e6; };
async function arena(n: number, more: Partial<DerbySetup> = {}, seed = 1) {
  const rivals = wreckers(n - (more.duo ? 2 : 1), ['sedan', 'hatch', 'suv'], more.duo ? 2 : 1), all = ['sedan', ...(more.duo ? ['sports'] : []), ...rivals.map(r => r.vehicle)], p = { ...PRESETS.find(p => p.derby)!, cars: derbyCars(all), boxes: arenaWalls() };
  const sim = await Sim.create(carOf(all[0], 'basic'), p, 0, DT, false, undefined, undefined, wreckerSetup(all[0]), all.slice(1).map(v => carOf(v, 'basic')), undefined, undefined, more.duo ? wreckerSetup('sports') : undefined), derby = new Derby({ rivals, bold: 0.7, ...more }, chance(seed * 7919));
  for (const k of derby.robots) { sim.byAngle(k); sim.suffers(true, k); } return { sim, derby, step: (n = 1) => { for (let i = 0; i < n; i++) { sim.step(20); derby.step(20 * DT, sim); } } };
}
test('the computer drivers stay in the arena and wreck each other until one is left', async t => {
  const { sim, derby, step } = await arena(3, { auto: true }); let far = 0; assert.deepEqual(derby.robots, [0, 1, 2]);
  while (derby.state.phase !== 'over' && derby.time < 330) { step(10); far = Math.max(far, ...[0, 1, 2].map(k => Math.hypot(sim.of(k).x, sim.of(k).y))); }
  const s = derby.state; t.diagnostic(`over after ${s.time.toFixed(0)} s, out ${s.cars.map(c => c.out?.toFixed(0) ?? 'never')}, hits ${s.cars.map(c => c.hits)}, at most ${far.toFixed(1)} m from the middle`);
  assert.equal(s.phase, 'over'); assert.ok(s.time > 25); assert.equal(s.cars.filter(c => c.out === undefined).length, 1); assert.ok(s.cars.every(c => c.hits > 2)); assert.ok(far < ARENA + 1.5); const order = orderOf(s); assert.equal(s.cars[order[0]].out, undefined); assert.ok(s.cars[order[1]].out! >= s.cars[order[2]].out!);
});
test('the player has to keep moving, is warned, and cannot drive once out', async () => {
  const { sim, derby, step } = await arena(2); const gas = { ...NO_INPUT, gas: 1 }; assert.equal(derby.held(gas).gas, 0, 'nobody goes before the start'); step(355); assert.equal(derby.state.phase, 'run'); assert.equal(derby.held(gas).gas, 1);
  // The other one is held still, too, to have the arena quiet.
  (derby as any).pilot = () => ({ ...NO_INPUT, handbrake: 1 }); sim.controls(derby.held({ ...gas, gas: 0.6 })); step(150); sim.controls({ ...NO_INPUT, brake: 1 }); const at = derby.time; while (derby.state.cars[0].still === undefined && derby.time < 40) step(); assert.ok(derby.time > at + LIMIT - 6.5); assert.ok(derby.state.cars[0].still! < 6); while (derby.state.phase === 'run') step();
  assert.ok(derby.state.cars[1].out! <= derby.time && derby.state.cars[0].out === undefined, 'who stood still from the start is out first, and the game is over'); const lost = await arena(3); (lost.derby as any).pilot = () => NO_INPUT; lost.step(355 + 1010); assert.ok(lost.derby.state.cars[0].out! > LIMIT - 0.1); assert.equal(lost.derby.held(gas).gas, 0);
});
test('a second player sees all cars, the own one first', async () => {
  const { sim, derby, step } = await arena(4, { duo: true }); assert.deepEqual(derby.robots, [2, 3]); derby.waits = true; step(20); assert.ok(derby.state.waits && derby.time < -3.4); derby.waits = false; step(500);
  const pos = sim.positions(), strain = sim.strain(), all = [0, 1, 2, 3], s = { type: 'snapshot', run: 7, at: 1e12, pos, strain, stats: sim.stats(pos, strain, false), mate: { stats: sim.stats(pos, strain, false, 1), forces: sim.forces(1) }, parts: all.map(k => sim.parts(k)), asleep: all.map(k => sim.asleep(k)), spin: sim.spins(), skids: sim.skids(), impacts: sim.impacts(), rate: 1, load: 0.3, behind: false, build: 'basic', vehicles: [], slots: [], derby: derby.state } as unknown as Snapshot;
  const z = { nodes: sim.cars.map(c => c.nodes.length), beams: sim.cars.map(c => c.beams.length + c.struts.length) }, out = new Sender(7, z).take(s, 1000), get = new Receiver(7, z); get.change(unbundle(out.sure!)); assert.ok(out.sure!.byteLength > 0 && bundle({}).byteLength > 0); const p = get.picture(out.quick!, { run: 1, vehicles: [], build: 'basic' })!; assert.ok(p);
  const [a, b, c] = z.nodes.map(n => n * 3), near = (q: Float32Array, r: Float32Array) => q.length === r.length && q.every((v, i) => Math.abs(v - r[i]) < 3e-4); assert.ok(near(p.pos.subarray(0, b), pos.subarray(a, a + b))); assert.ok(near(p.pos.subarray(b, a + b), pos.subarray(0, a))); assert.ok(near(p.pos.subarray(a + b, a + b + c), pos.subarray(a + b, a + b + c))); assert.ok(near(p.pos.subarray(a + b + c), pos.subarray(a + b + c)));
  assert.deepEqual(p.parts, [s.parts[1], s.parts[0], s.parts[2], s.parts[3]]); assert.equal(p.spin.length, 16); assert.ok(Math.abs(p.spin[8] - s.spin[8]) < 1e-5 && Math.abs(p.spin[0] - s.spin[4]) < 1e-5); assert.equal(p.derby!.cars.length, 4); assert.equal(p.derby!.phase, 'run');
});
