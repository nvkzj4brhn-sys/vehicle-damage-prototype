// The lasting harm on a car: put away and put back it is the same car, with the same dents, torn mounts and flat tires, and it stands and drives.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts'; import { carOf } from '../../web/src/structures.ts'; import { PRESETS } from '../../web/src/presets.ts';
import { faultsOf, kept, onceOf, pack, unpack, type Kept } from '../../web/src/kept.ts';
const preset = (id: string) => PRESETS.find(p => p.id === id)!, open = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const setup = (vehicle: string) => ({ vehicle, aids: 'all' as const, manual: false });
async function wreck(vehicle: string, how: string, speed: number, build: 'fine' | 'basic' = 'basic') { const car = carOf(vehicle, build), sim = await Sim.create(car, preset(how), speed, DT); sim.step(1600); sim.step(1200); return { car, k: sim.keep(), dent: sim.stats().dent, broken: sim.stats().brokenBeams, parts: sim.parts() }; }
async function back(car: ReturnType<typeof carOf>, k: Kept) { const sim = await Sim.create(car, open, 0, DT, false, undefined, undefined, setup(car.name)); assert.ok(sim.harm(0, k, [-60, -60, 0])); return sim; }

for (const [vehicle, how, speed, build] of [['hatch', 'wall', 50, 'basic'], ['sedan', 'overlap', 64, 'fine'], ['pickup', 'pole', 35, 'basic'], ['truck', 'wall', 45, 'basic'], ['bus', 'wall', 40, 'basic']] as const) test(`${vehicle}, ${how} at ${speed} km/h`, async () => {
  const a = await wreck(vehicle, how, speed, build), text = await pack(a.k), k = await unpack(text); assert.ok(k); const sim = await back(a.car, k!), now = sim.stats(), list = faultsOf(a.car, a.k);
  console.log(`   ${(text.length / 1024).toFixed(0)} kB, dent ${(a.dent * 100).toFixed(1)} -> ${(now.dent * 100).toFixed(1)} cm, ${a.broken} -> ${now.brokenBeams} broken; ${list.map(f => `${f.what} ${(f.share * 100).toFixed(1)}%`).join(', ')}`);
  assert.ok(Math.abs(now.dent - a.dent) < 0.01 + a.dent * 0.03); assert.equal(now.brokenBeams, a.broken); assert.ok(text.length < 90e3);
  sim.controls(NO_INPUT); sim.step(6000); const rest = sim.stats(), w = sim.of(0); console.log(`   after 3 s: dent ${(rest.dent * 100).toFixed(1)} cm, ${rest.brokenBeams} broken, up ${w.up.toFixed(2)}, moved ${Math.hypot(w.x, w.y).toFixed(2)} m`);
  assert.ok(Math.abs(rest.dent - a.dent) < 0.015 + a.dent * 0.05, 'the dents stay'); assert.ok(rest.brokenBeams - a.broken < 4 + a.broken * 0.02, 'nothing else breaks'); assert.ok(w.up > 0.9); assert.deepEqual(sim.parts(), a.parts);
  // And once more: nothing creeps in by being put away often.
  const twice = await back(a.car, sim.keep()); twice.step(2000); assert.ok(Math.abs(twice.stats().dent - a.dent) < 0.02 + a.dent * 0.06); assert.ok(twice.stats().brokenBeams - a.broken < 5 + a.broken * 0.02);
});

test('a new car has nothing to repair, and packs into almost nothing', async () => {
  for (const v of ['hatch', 'sedan', 'suv', 'pickup', 'van', 'muscle', 'towtruck', 'sports', 'rally', 'limo', 'buggy', 'proto', 'truck', 'bus', 'firetruck']) { const car = carOf(v, 'basic'), sim = await Sim.create(car, open, 0, DT, false, undefined, undefined, setup(v)); sim.suffers(true); sim.controls({ ...NO_INPUT, gas: 1, steer: 0.4 }); sim.step(6000); sim.controls({ ...NO_INPUT, brake: 1, steer: -0.6 }); sim.step(5000); const k = sim.keep(), list = faultsOf(car, k); assert.deepEqual(list.map(f => f.what), [], v); }
});

test('it still drives, but not as well', async () => {
  const run = async (k?: Kept) => { const car = carOf('hatch', 'basic'), sim = await Sim.create(car, open, 0, DT, false, undefined, undefined, setup('hatch')); if (k) sim.harm(0, k, [-60, -60, 0]); sim.controls({ ...NO_INPUT, gas: 1 }); sim.step(8000); const w = sim.of(0); return { v: Math.hypot(w.vx, w.vy), side: Math.abs(w.y) }; };
  const { k } = await wreck('hatch', 'offset', 38), whole = await run(), hurt = await run(k); console.log(`   after 4 s: ${(whole.v * 3.6).toFixed(0)} km/h whole, ${(hurt.v * 3.6).toFixed(0)} km/h hurt, ${hurt.side.toFixed(2)} m aside; engine ${onceOf(k).engine.toFixed(2)}`); assert.ok(hurt.v > 2 && hurt.v < whole.v);
});
