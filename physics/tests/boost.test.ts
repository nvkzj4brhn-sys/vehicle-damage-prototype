// Extra power: the electric motor of a hybrid with its battery, and bottles of nitrous oxide.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carFor, KIND } from './which.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { cleaned, offered, type Upgrades } from '../../web/src/upgrades.ts';
import { vehicleOf } from '../../web/src/vehicles.ts';
import { IDEAS, OWN, cleanDesign } from '../../web/src/engine/design.ts';
import { analyse } from '../../web/src/engine/model.ts';

const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const only = (id: string) => ({ skip: KIND !== id && `only for ${id}` }), speed = (s: Sim) => Math.hypot(s.forces()[3], s.forces()[4]);
const make = async (id: string, more: Upgrades = {}, kmh = 0) => { const s = await Sim.create(carFor(id), flat, kmh, DT, false, undefined, undefined, { vehicle: id, aids: 'all', manual: false, more }); s.step(400); return s; };
const run = (s: Sim, c: object, seconds: number) => { s.controls({ ...NO_INPUT, ...c }); s.step(Math.round(seconds / DT)); return s.stats(); };

test('hybrid: the motor drives from 120 km/h on, empties the battery, and braking fills it again', only('proto'), async t => {
  const slow = await make('proto', {}, 60); assert.equal(run(slow, { gas: 1 }, 0.5).motor, 0, 'below 120 km/h it rests');
  const s = await make('proto', {}, 170), from = s.stats().charge, on = run(s, { gas: 1 }, 1), used = run(s, { gas: 1 }, 3).charge, back = run(s, { brake: 1 }, 1.2);
  t.diagnostic(`battery ${(from * 100).toFixed(0)}%, after 4 s of full gas ${(used * 100).toFixed(0)}%, after braking ${(back.charge * 100).toFixed(0)}%`);
  assert.ok(on.motor > 0 && used < from - 0.05 && back.charge > used + 0.01 && back.charge <= 1);
});

test('hybrid: the settings and the boost key', only('proto'), async t => {
  const got: Record<string, { v: number; left: number }> = {};
  for (const [name, more, boost] of [['off', { hybrid: 'off' }, 1], ['save', { hybrid: 'save' }, 0], ['balanced', {}, 0], ['attack', { hybrid: 'attack' }, 0], ['boost', {}, 1]] as [string, Upgrades, number][]) { const s = await make('proto', more, 180), a = run(s, { gas: 1, boost }, 4); got[name] = { v: speed(s) * 3.6, left: a.charge }; assert.equal(a.brokenBeams, 0); }
  t.diagnostic(Object.entries(got).map(([k, q]) => `${k}: ${q.v.toFixed(0)} km/h, ${(q.left * 100).toFixed(0)}% left`).join('; '));
  assert.ok(got.off.v < got.save.v && got.save.v < got.balanced.v && got.balanced.v < got.attack.v); assert.ok(got.save.left > got.balanced.left && got.balanced.left > got.attack.left);
  assert.ok(Math.abs(got.boost.v - got.attack.v) < 0.5, 'the key gives all of it');
});

test('hybrid: the unlimited battery gives all of the motor for as long as one likes', only('proto'), async t => {
  const s = await make('proto', { hybrid: 'endless' }, 180), from = s.stats().charge; let least = Infinity;
  for (let k = 0; k < 40; k++) { const a = run(s, { gas: 1 }, 1); least = Math.min(least, a.motor); } const endless = speed(s) * 3.6, left = s.stats().charge;
  const s2 = await make('proto', { hybrid: 'attack' }, 180), used = run(s2, { gas: 1 }, 40), empty = speed(s2) * 3.6;
  t.diagnostic(`after 40 s of full gas ${endless.toFixed(0)} km/h against ${empty.toFixed(0)}, motor never below ${least.toFixed(0)} kW`); assert.ok(from - left < 0.001 && least > 150); assert.ok(used.charge < 0.1 && endless > empty + 5);
});

test('nitrous: pushes while the key is held, and runs out', only('sedan'), async t => {
  const got: number[] = [];
  for (const [more, boost] of [[{}, 1], [{ nitro: 'small' }, 0], [{ nitro: 'small' }, 1], [{ nitro: 'large' }, 1]] as [Upgrades, number][]) { const s = await make('sedan', more, 80); run(s, { gas: 1, boost }, 5); got.push(speed(s) * 3.6); assert.equal(s.stats().brokenBeams, 0); }
  t.diagnostic(`5 s from 80 km/h: ${got.map(v => v.toFixed(0)).join(', ')} km/h`); assert.ok(Math.abs(got[0] - got[1]) < 0.5 && got[2] > got[1] + 3 && got[3] > got[2] + 2);
  const s = await make('sedan', { nitro: 'small' }, 60), full = s.stats().nitro, idle = run(s, { boost: 1 }, 1).nitro, end = run(s, { gas: 1, boost: 1 }, 9).nitro; assert.ok(full > 0 && idle === full && end === 0, `${full} ${idle} ${end}`);
});

test('only what fits is offered', only('sedan'), () => {
  const of = (id: string, k: 'nitro' | 'hybrid') => offered(vehicleOf(id), k);
  assert.ok(of('sedan', 'nitro') && of('proto', 'nitro') && !of('limo', 'nitro') && !of('tank', 'nitro')); assert.ok(of('proto', 'hybrid') && !of('sedan', 'hybrid'));
  assert.deepEqual(cleaned(vehicleOf('sedan'), { nitro: 'large', hybrid: 'attack' }), { nitro: 'large' }); assert.deepEqual(cleaned(vehicleOf('limo'), { nitro: 'large' }), {});
});
test('with 1400 hp it runs straight again after a touch of the wheel above 300 km/h', { skip: KIND !== 'proto' }, async t => {
  const own = cleanDesign({ ...IDEAS.find(i => i[0] === 'Dragster V8')![2], boost: 2 }, OWN.proto), car = carFor(KIND), at = (id: string) => car.nodes.findIndex(n => n.id === id) * 3, F = at(car.frame.front), B = at(car.frame.back);
  const sim = await Sim.create(car, flat, 280, DT, false, undefined, undefined, { vehicle: KIND, aids: 'all', manual: false, more: { own } }), speed = () => Math.hypot(sim.of(0).vx, sim.of(0).vy) * 3.6;
  const heading = () => { const p = sim.positions(); return Math.atan2(p[F + 1] - p[B + 1], p[F] - p[B]) * 180 / Math.PI; }; assert.ok(analyse(own).hp > 1300);
  sim.controls({ ...NO_INPUT, gas: 1 }); for (let i = 0; i < 60 && speed() < 312; i++) sim.step(200); assert.ok(speed() > 305 && Math.abs(sim.of(0).y) < 0.3, `${speed()} km/h, ${sim.of(0).y} m aside`);
  sim.controls({ ...NO_INPUT, gas: 1, steer: 0.6 }); sim.step(200); sim.controls({ ...NO_INPUT, gas: 1 }); sim.step(800); const was = heading(); sim.step(800); const turns = (heading() - was) / 0.4;
  t.diagnostic(`${speed().toFixed(0)} km/h, still turning ${turns.toFixed(2)} degrees/s`); assert.ok(Math.abs(turns) < 1.5);
});
