// The physics on several cores: exactly the same as on one, also with a trailer, in mud and in a crash.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { Crew, helpersFor, onSeveral, type Spawn } from '../../web/src/cores.ts';
import { slotCars } from '../../web/src/fleet.ts';
import { groundAt } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { cores, DT, NO_INPUT, parkLand, Sim } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' };
/** Many: this file asks for helpers before the first world is made; `use` says how many of them work. */
const spawn: Spawn = (code, seat) => { const w = new Worker(`${code}require('worker_threads').parentPort.on('message', s => helper(s, around, imports));`, { eval: true }); w.postMessage(seat); w.unref(); return () => void w.terminate(); };
cores.helpers = 3; cores.spawn = spawn;

async function run(use: number, id: string, trailer = false, tank = false) {
  const own = tank ? 'tank' : id === 'offroad' ? 'suv' : 'sedan';
  const s = await Sim.create(carOf(own, tank ? 'fine' : 'basic'), PRESETS.find(p => p.id === id)!, 60, DT, false, undefined, slotCars(), { vehicle: own, aids: 'all', manual: false }, undefined, undefined, trailer ? [{ behind: 0, car: carOf('cargo', 'fine') }] : undefined);
  const p = (s as unknown as { p: Record<string, (n?: number) => number> }).p; for (let t = 0; p._cores_ready() < 3 && t < 400; t++) await new Promise(r => setTimeout(r, 20)); assert.equal(p._cores_ready(), 3, 'the helpers have come'); p._cores_use(use);
  const o = s.of(0), l = Math.hypot(o.hx, o.hy), [x, y] = [o.hx / l, o.hy / l], land = parkLand(id === 'offroad' ? 3 : 0)!, slots = Math.min(5, slotCars().length);
  for (let i = 0; i < slots; i++) { const f = s.fileOf(s.carCount + i), d = i ? 14 * (i + 1) : 10, at = new Float32Array(f.nodes.length * 3); f.nodes.forEach(({ pos: [a, b, c] }, k) => { const X = o.x + x * (d + a) - y * b, Y = o.y + y * (d + a) + x * b; at.set([X, Y, groundAt(land.height, X, Y)[0] + c + 0.05], k * 3); }); s.put(i, at, [x * 4, y * 4, 0], 0); }
  s.controls({ ...NO_INPUT, gas: 0.7, steer: 0.1 }); for (let k = 0; k < 60; k++) s.step(100); const e = s.stats(); return { at: s.positions(), spent: [e.plastic, e.damping, e.friction, e.fracture], broken: s.of(0).broken };
}

test('several cores give exactly what one gives', ONCE, async () => {
  assert.equal(cores.working, 1); let crashed = 0;
  for (const [id, trailer, tank] of [['park', false], ['park', true], ['park', false, true], ['offroad', false]] as const) { const one = await run(0, id, trailer, tank), all = await run(3, id, trailer, tank); assert.equal(cores.working, 4); assert.deepEqual(all.spent, one.spent, `${id}: another energy`); assert.deepEqual(all.at, one.at, `${id}: other places`); crashed += one.broken; assert.ok(one.at.every(Number.isFinite)); }
  assert.ok(crashed > 0, 'one of them was to hit something');
});
test('how many cores are asked to help', ONCE, () => { assert.deepEqual([1, 2, 3, 4, 6, 8, 12, 32].map(helpersFor), [0, 0, 1, 2, 4, 4, 6, 6]); assert.equal(typeof onSeveral, 'function'); });
test('it keeps as many as are worth it', ONCE, () => {
  const settle = (cost: number[]) => { const c = new Crew(cost.length - 1, 5); let by = c.now; for (let i = 0; i < 2000; i++) by = c.next(20, cost[by] * (1 + 0.1 * Math.sin(i * 1.7))); return c.now; };
  { const c = new Crew(4, 5); let by = c.now; for (let i = 0; i < 1500; i++) by = c.next(20, [1, 1.2, 1.4, 1.6, 1.8][by]); assert.ok(c.now <= 1, 'little to do'); let n = 0; while (c.now < 4 && n < 50) { c.next(20, 9); n++; } assert.ok(n <= 12, `all of them after ${n} rounds`); }
  assert.equal(settle([10, 7, 5.5, 4.5]), 3); assert.equal(settle([10, 7, 20, 40]), 1, 'two of the cores are busy'); assert.equal(settle([5, 12, 20]), 0);
});
