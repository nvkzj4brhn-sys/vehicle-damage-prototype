import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carFor, KIND, TRUCK } from './which.ts';
import { faults } from '../../web/src/faults.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';

const car = carFor(KIND), flat: Preset = { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], breakables: [], yard: false, other: undefined };
const wall = (x = 9) => ({ boxes: [{ x, y: 0, halfX: 0.5, halfY: 3, height: 1.5, yaw: 0 }] });
const both = [undefined, { vehicle: KIND, aids: 'all' as const, manual: false }]; // easy and realistic handling
const make = async (kmh: number, extra: Partial<Preset>, setup: { vehicle: string; aids: 'all' | 'none'; manual: boolean } | undefined, on = true) => { const s = await Sim.create(car, { ...flat, ...extra }, kmh, undefined, false, undefined, undefined, setup); s.suffers(on); return s; };
const go = (s: Sim, c: Partial<Controls>, seconds: number) => { s.controls({ ...NO_INPUT, ...c }); s.step(Math.round(seconds * 2000)); return s.stats(); };
const tell = (s: Sim) => faults(s.stats(), car, s.parts(), true);
const at = (id: string) => car.nodes.findIndex(n => n.id === id) * 3, f = at(car.frame.front), b = at(car.frame.back), heading = (p: Float32Array) => Math.atan2(p[f + 1] - p[b + 1], p[f] - p[b]) * 57.3;

test('hard driving, braking and jumps break nothing down', async () => {
  for (const setup of both) {
    const s = await make(60, {}, setup);
    for (const c of [{ gas: 1 }, { gas: 1, steer: 1 }, { brake: 1 }, { gas: 1, steer: -1, handbrake: 1 }, { gas: 1 }]) { go(s, c, 2.5); assert.deepEqual(tell(s), { list: [], heat: undefined, hot: false }); }
    for (const v of KIND === 'firetruck' ? [40] : [40, 75]) { const s = await make(v, { ramps: [{ x: 14, y: 0, length: 6, halfWidth: 3, height: 1.1, yaw: 0 }] }, setup); const a = go(s, {}, 5); assert.deepEqual([a.air0, a.air1, a.air2, a.air3], [1, 1, 1, 1]); }
  }
});

test('braking and steering as hard as it goes, drifts and swerves bend no wheel and tear nothing off', async t => {
  const rows: string[] = [];
  for (const setup of [undefined, { vehicle: KIND, aids: 'none' as const, manual: false }]) for (const [name, way] of [['brakes in a bend', (k: number) => ({ brake: 1, steer: k > 15 ? 1 : 0 })], ['swerves', (k: number) => ({ brake: k > 60 ? 1 : 0, steer: (k / 35 | 0) % 2 ? -1 : 1 })], ['handbrake turn', (k: number) => ({ gas: k > 60 ? 1 : 0, steer: 1, handbrake: k < 60 ? 1 : 0 })]] as const) {
    const s = await make(TRUCK ? 60 : 100, {}, setup); for (let round = 0; round < 3; round++) { for (let k = 0; k < 160 && s.stats().forward > 1; k++) go(s, way(k), 0.02); go(s, {}, 1); if (s.of(0).up < 0.8) break; const o = s.of(0), l = Math.hypot(o.hx, o.hy); if (round < 2) s.push(o.hx / l * 20, o.hy / l * 20); }
    if (s.of(0).up < 0.8) { rows.push(`${name}: rolled over`); continue; } go(s, {}, 3); const a = s.stats(), most = Math.max(...[a.askew0, a.askew1, a.askew2, a.askew3].map(Math.abs)); rows.push(`${name}: ${most.toFixed(1)}`); assert.equal(a.brokenBeams, 0, name); assert.ok(most < 4, `${name}: a wheel is ${most.toFixed(1)} degrees crooked`);
  }
  t.diagnostic(`degrees the worst wheel is crooked, ${rows.join(', ')}`);
});

test('a hard hit on the nose lets the water out: flat out the engine is ruined, driven gently it lasts', async t => {
  for (const setup of both) {
    const after = async (gas: number) => {
      const s = await make(TRUCK ? 45 : 32, wall(), setup); go(s, {}, 1.5); assert.match(tell(s).list.join(), /Radiator leaks/);
      go(s, { brake: 1 }, TRUCK ? 3 : 7); let a = s.stats(), minutes = 0; // far enough back that its circles do not lead into the wall again
      while (minutes < 3 && a.cooked < 1) { a = go(s, { gas, steer: 0.8 }, 15); minutes += 0.25; } return { a, minutes, says: tell(s).list.join() }; // now: there is only one world at a time
    };
    const hard = await after(1), soft = await after(0.25);
    t.diagnostic(`flat out ${hard.minutes} minutes, ${hard.a.heat.toFixed(0)} degrees, engine ${hard.a.engine.toFixed(2)}; gently ${soft.minutes} minutes, ${soft.a.heat.toFixed(0)} degrees, engine ${soft.a.engine.toFixed(2)}`);
    if (KIND === 'limo') assert.ok(hard.a.engine < 0.7); // electric: its motor makes little heat, but the hit itself harms it
    else if (KIND === 'buggy' || KIND === 'proto') assert.ok(hard.a.heat > soft.a.heat + 5 && (hard.a.heat > 105 || hard.a.engine < 0.9)); // little is left of so light a nose, but it leaks more slowly
    else if (!TRUCK) { assert.equal(hard.a.engine, 0); assert.match(hard.says, /ruined|dead/); } // a truck carries more metal ahead of its radiator
    assert.ok(soft.minutes === 3 && soft.a.heat < (TRUCK ? 130 : 118) && soft.a.cooked < 0.3);
  }
});

test('a flat tire lowers the car, pulls to its side and slows it, and the car still drives', async t => {
  for (const setup of both) {
    const run = async (wheel: number) => {
      const s = await make(60, {}, setup); go(s, {}, 0.5); const low = s.positions()[at(car.wheels[0].left) + 2]; if (wheel >= 0) s.puncture(wheel);
      const from = s.positions(), a = go(s, { gas: 0.3 }, 3), p = s.positions(); const more = go(s, { gas: 1 }, 4).forward; return { a, more, says: tell(s).list.join(), kept: s.parts().every(v => v === 0), sank: low - p[at(car.wheels[0].left) + 2], turned: heading(p) - heading(from) };
    };
    const whole = await run(-1), left = await run(0), right = await run(1), least = KIND === 'limo' ? 0.6 : 0.8; // so heavy a car runs straighter
    t.diagnostic(`sank ${(left.sank * 100).toFixed(1)} cm, turned ${left.turned.toFixed(1)} and ${right.turned.toFixed(1)} degrees with the tire on either side`);
    assert.equal(left.a.air0, 0); assert.ok(left.sank > 0.04 && left.sank < (TRUCK ? 0.14 : 0.09));
    assert.ok(Math.abs(whole.turned) < 0.5 && left.turned > least && left.turned < 15 && right.turned < -least);
    assert.match(left.says, /Flat tire: front left/); assert.ok(left.more > left.a.forward && left.more < whole.more && left.kept);
  }
});

test('hitting a pole with a wheel bends or bursts it, and that is said', async t => {
  const s = await make(TRUCK ? 80 : 45, { poles: [{ x: 9, y: TRUCK ? 0.95 : 0.75, radius: 0.2 }] }, both[1]); go(s, {}, 2.5);
  t.diagnostic(tell(s).list.join(' ')); assert.match(tell(s).list.join(), /(Flat tire|Bent wheel|Wheel gone).*front left/);
});

test('switched off, and in crash tests, nothing of this happens', async () => {
  const s = await make(32, wall(), both[1], false), a = go(s, { gas: 1 }, 5); assert.deepEqual([a.heat, a.water, a.leak, a.air0], [90, 1, 0, 1]);
  const test = await Sim.create(car, PRESETS.find(p => p.id === 'wall')!, 56); test.step(3000); const q = test.stats(); assert.deepEqual([q.heat, q.water, q.air0, q.askew0], [90, 1, 1, 0]);
});
