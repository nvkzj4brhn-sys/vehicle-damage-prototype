// The crash bar: the nose bends less, the radiator stays whole, the car stands and drives as before; and the police cars of the traffic have one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boltsOf, relieved } from '../../web/src/crashbar.ts';
import { slotCars } from '../../web/src/fleet.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { cleaned, offered } from '../../web/src/upgrades.ts';
import { VEHICLES, vehicleOf } from '../../web/src/vehicles.ts';

const flat = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const hit = async (vehicle: string, guard: string, build: 'basic' | 'fine', id: string, kmh: number) => { const s = await Sim.create(carOf(vehicle, build), { ...PRESETS.find(p => p.id === id)!, drive: true }, kmh, DT, false, undefined, undefined, { vehicle, aids: 'all', manual: false, more: { guard } }); s.suffers(true); s.step(4000); return s.stats(); };

test('a crash bar keeps the radiator whole where a bare car leaks', async t => {
  for (const build of ['basic', 'fine'] as const) for (const vehicle of ['sedan', 'suv', 'sports']) for (const [id, kmh] of [['wall', 25], ['overlap', 40]] as const) {
    const [none, push, ram] = [await hit(vehicle, 'stock', build, id, kmh), await hit(vehicle, 'push', build, id, kmh), await hit(vehicle, 'ram', build, id, kmh)]; t.diagnostic(`${vehicle}, ${build}, ${id} ${kmh}: leaks ${[none, push, ram].map(s => s.leak.toFixed(2)).join(', ')}, dent ${[none, push, ram].map(s => (s.dent * 100).toFixed(0)).join(', ')} cm`);
    assert.ok(push.leak < 0.02 && ram.leak < 0.02); if (id === 'wall') { assert.ok(none.leak > 0.2); } // where only a corner hits, the wheel behind it says how deep it goes
  }
});

test('after a hit that ends a bare sedan, one with a bar drives on', async () => {
  for (const guard of ['stock', 'push', 'ram']) { const s = await Sim.create(carOf('sedan', 'fine'), { ...PRESETS.find(p => p.id === 'wall')!, drive: true }, 45, DT, false, undefined, undefined, { vehicle: 'sedan', aids: 'all', manual: false, more: { guard } }); s.suffers(true); s.step(4000); s.controls({ ...NO_INPUT, brake: 1 }); s.step(20000); const { forward, engine } = s.stats(); assert.ok(guard === 'stock' ? engine < 0.05 : engine > 0.9 && forward < -8, `${guard}: ${engine}, ${forward}`); }
});

test('with a bar every car stands still, and those that cannot have one are not offered it', async () => {
  for (const v of VEHICLES) { const may = offered(v, 'guard'); assert.equal('guard' in cleaned(v, { guard: 'ram' }), may, v.id); if (!may) continue; const car = carOf(v.id, 'basic'); assert.equal(boltsOf(car).length, 8, v.id); assert.ok(relieved(car, 'ram').length > 60);
    const s = await Sim.create(car, flat, 0, DT, false, undefined, undefined, { vehicle: v.id, aids: 'all', manual: false, more: { guard: 'ram' } }); s.step(4000); assert.ok(DT * s.maxFrequency() < 1.8 && s.stats().brokenBeams === 0 && s.stats().plastic < 60, v.id); }
  assert.ok(!offered(vehicleOf('truck'), 'guard') && !offered(vehicleOf('tank'), 'guard'));
});

test('police cars of the traffic have one, and the next car in the same place does not', async t => {
  // One police car and one ordinary car after the other, against the same standing car.
  const preset = PRESETS.find(p => p.id === 'city')!; await Sim.create(carOf('sedan', 'basic'), preset, 0); const r = parkLand(2)!.roads.find(q => q.kind === 6)!.points, i = 180, a = Math.atan2(r[i + 4] - r[i + 1], r[i + 3] - r[i]), [c, d] = [Math.cos(a), Math.sin(a)], on = (x: number, y: number) => [r[i] + c * x - d * y, r[i + 1] + d * x + c * y];
  const away = on(-60, -5), slots = slotCars(), nodes = slots[0].car.nodes, sim = await Sim.create(carOf('sedan', 'basic'), preset, 0, DT, false, { x: away[0], y: away[1], heading: a, z: r[i + 2] }, slots, trafficSetup('sedan')), front = relieved(slots[0].car, 'push').map(([k]) => k);
  const harm = (police: boolean) => { const put = (k: number, x: number, v: number, cop: boolean) => { sim.put(k, Float32Array.from(nodes.flatMap(n => [...on(n.pos[0] + x, n.pos[1] - 5), n.pos[2] + r[i + 2]])), [c * v, d * v, 0], 0, cop); sim.drive(k, { ...NO_INPUT, handbrake: +!v }); }; put(0, -9, 14, police); put(1, 0, 0, false); sim.step(6000); const s = sim.strainOf(sim.carCount); return front.reduce((q, k) => q + Math.abs(s[k]), 0) / front.length; };
  const plain = harm(false), police = harm(true), again = harm(false); t.diagnostic(`nose bent by ${[plain, police, again].map(x => (x * 100).toFixed(1)).join(', ')}%`); assert.ok(plain > 0.02, 'it hit the other one'); assert.ok(police < plain * 0.75); assert.ok(Math.abs(again - plain) < plain * 0.1);
});
