// A game for two: the second car drives just like the first, and what arrives at the other computer is what was sent.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';
import { bundle, moveOf, packFast, Receiver, Sender, unbundle, unpackFast, type Sizes } from '../../web/src/stream.ts';
import type { Snapshot } from '../../web/src/worker.ts';
import type { Setup } from '../../web/src/vehicles.ts';
import { tankOf } from '../../web/src/fuel.ts';
import { carFor, KIND } from './which.ts';
import { Drag } from '../../web/src/drag.ts';
import { Race } from '../../web/src/race.ts';
import { buildCourse, COURSES, spot } from '../../web/src/courses.ts';
import { parkLand } from '../../web/src/sim.ts';

const flat = (other: Preset['other']): Preset => ({ ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other }), beside = { x: 0, y: -11, heading: 0 };
const setup = (vehicle: string): Setup => ({ vehicle, aids: 'all', manual: false }), gas = { ...NO_INPUT, gas: 1 }, speed = (c: { vx: number; vy: number }) => Math.hypot(c.vx, c.vy);
const make = (easy: boolean, other = beside, to = 'sedan') => Sim.create(carFor(KIND), flat(other), 0, DT, false, undefined, undefined, easy ? undefined : setup(KIND), [carFor(to)], undefined, undefined, easy ? 'easy' : setup(to));
for (const easy of [false, true]) test(`both drivers have the same car, ${easy ? 'easy' : 'realistic'} handling`, async t => {
  const sim = await make(easy, beside, KIND), go = (c: Controls, s: number) => { sim.controls(c); sim.command(1, c); sim.step(Math.round(s / DT)); }, start = [sim.of(0), sim.of(1)];
  go(NO_INPUT, 0.3); go(gas, 3); go({ ...gas, gas: 0.5, steer: 0.4 }, 1.5); const turning = [0, 1].map(c => sim.stats(undefined, undefined, false, c)); go({ ...NO_INPUT, brake: 1 }, 0.5); const [a, b] = [sim.of(0), sim.of(1)]; t.diagnostic(`${(speed(a) * 3.6).toFixed(1)} and ${(speed(b) * 3.6).toFixed(1)} km/h`);
  assert.ok(speed(a) > 3); assert.ok(Math.abs(speed(a) - speed(b)) < 0.1 + 0.015 * speed(a)); assert.ok(Math.abs(a.x - start[0].x - (b.x - start[1].x)) < 2 && Math.abs(a.y - start[0].y - (b.y - start[1].y)) < 2);
  const mine = sim.stats(), theirs = sim.stats(undefined, undefined, false, 1); if (turning[0].gear === turning[1].gear) assert.ok(Math.abs(turning[0].rpm - turning[1].rpm) < 60 + 0.1 * turning[0].rpm); assert.ok(Math.abs(theirs.spin0 - sim.spins()[4]) < 1e-5 && Math.abs(theirs.spin4 - sim.spins()[0]) < 1e-5);
});
test('the second car wakes up for every pedal, not only for the gas', { skip: KIND === 'tank' && 'it never stands quite still' }, async () => {
  for (const easy of [false, true]) {
    const sim = await make(easy, { x: 0, y: -40, heading: 0 }, KIND), rest = (c = NO_INPUT) => { sim.command(1, c); for (let k = 0; k < 60 && !sim.asleep(1); k++) sim.step(400); assert.ok(sim.asleep(1)); }; sim.manned(1); sim.controls(NO_INPUT);
    rest({ ...NO_INPUT, handbrake: 1 }); rest(); const at = sim.of(1); sim.command(1, { ...NO_INPUT, brake: 1 }); sim.controls({ ...NO_INPUT, brake: 1 }); const from = sim.of(0).x; sim.step(6000); const [a, b] = [from - sim.of(0).x, at.x - sim.of(1).x]; assert.ok(b > 3 && Math.abs(a - b) < 0.15 * a, `${a.toFixed(1)} and ${b.toFixed(1)} m backwards`);
    sim.command(1, NO_INPUT); sim.controls(NO_INPUT); sim.step(6000); rest({ ...NO_INPUT, handbrake: 1 }); sim.command(1, { ...NO_INPUT, steer: 1, handbrake: 1 }); assert.ok(!sim.asleep(1)); sim.step(2000); assert.ok(!sim.asleep(1));
  }
});
test('one drives the realistic, the other the easy way', async () => {
  const sim = await Sim.create(carFor(KIND), flat(beside), 0, DT, false, undefined, undefined, setup(KIND), [carFor('sedan')], undefined, undefined, 'easy'); sim.controls(NO_INPUT); sim.command(1, gas); sim.step(4000); assert.ok(speed(sim.of(1)) > 8); assert.ok(speed(sim.of(0)) < 0.5);
});
function look(sim: Sim, at: number): Snapshot { const pos = sim.positions(), strain = sim.strain(); return { type: 'snapshot', run: 7, at, pos, strain, stats: sim.stats(pos, strain, false), mate: { stats: sim.stats(pos, strain, false, 1), forces: sim.forces(1) }, forces: sim.forces(), parts: [sim.parts(0), sim.parts(1)], asleep: [sim.asleep(0), sim.asleep(1)], spin: sim.spins(), skids: sim.skids(), impacts: sim.impacts(), rate: 1, load: 0.2, behind: false, build: 'fine', vehicles: [KIND, 'sedan'], slots: [] }; }
test('the guest sees the crash just as it happened, from the own car', async t => {
  const sim = await make(false, { x: 16, y: 0.4, heading: Math.PI }), z: Sizes = { nodes: [0, 1].map(k => sim.cars[k].nodes.length) as [number, number], beams: [0, 1].map(k => sim.cars[k].beams.length + sim.cars[k].struts.length) as [number, number] }, send = new Sender(7, z), get = new Receiver(7, z);
  sim.command(1, NO_INPUT); sim.push(22, 0); let seen = 0, bytes = 0, off = 0, top = 0, most = 0, last: Snapshot | undefined, sent: Snapshot | undefined, sure = 0;
  for (let ms = 0; ms < 2000; ms += 8) {
    sim.step(16); const s = look(sim, 1e12 + ms), out = send.take(s, ms); if (out.sure) { sure += out.sure.byteLength; get.change(unbundle(out.sure)); } top = Math.max(top, s.stats.otherDent); if (!out.quick) continue; bytes += out.quick.byteLength;
    if (ms % 5 === 0) continue; // some are lost
    const p = get.picture(out.quick, { run: 3, vehicles: ['sedan', KIND], build: 'fine' }); assert.ok(p); seen++; last = p; sent = s; most = top; const n = z.nodes[0] * 3; for (let i = 0; i < p.pos.length; i++) off = Math.max(off, Math.abs(p.pos[i] - s.pos[(i + n) % p.pos.length]));
  }
  t.diagnostic(`${seen} pictures, ${(bytes / 2 / 1000 * 8 / 1000).toFixed(2)} Mbit/s and ${(sure / 1000).toFixed(0)} kB of damage, at most ${(off * 1000).toFixed(2)} mm off`);
  assert.ok(seen > 35 && off < 0.0004); assert.deepEqual(last!.parts, [sent!.parts[1], sent!.parts[0]]); assert.equal(last!.run, 3); const slid = [...sent!.skids!.slice(4), ...sent!.skids!.slice(0, 4)]; assert.ok(slid.every((v, i) => Math.abs(Math.min(v, 12.75) - last!.skids![i]) < 0.03)); assert.ok(last!.stats.dent > 0.05); assert.ok(Math.abs(last!.stats.dent - most) < 1e-4); assert.ok(sent!.impacts.length === last!.impacts.length);
  sim.step(400); const end = send.take(look(sim, 2e12), 9999); get.change(unbundle(end.sure!)); const p = get.picture(end.quick!, { run: 3, vehicles: [], build: 'fine' })!, real = sim.strain(); for (let i = 0; i < real.length; i++) { const got = p.strain[(i + z.beams[1]) % real.length]; assert.ok(Math.abs(got - real[i]) <= 2.1e-4 && (got < 0) === (real[i] < 0), `beam ${i}: ${got} for ${real[i]}`); }
  assert.equal(get.picture(end.quick!, { run: 3, vehicles: [], build: 'fine' }), undefined, 'nothing twice');
});
test('drag strip for two: both drive themselves, and the one far away is not worse off', async t => {
  if (KIND === 'tank') return; const cars: [Setup, Setup] = [setup(KIND), setup(KIND)], LAG = 0.12, p = PRESETS.find(p => p.drag)!, strip = { lanes: cars, length: 201.17, auto: false, driver: 'pro', duo: true };
  for (const [react, wins] of [[[0.25, 0.2], 1], [[0.2, 0.3], 0], [[0.3, -0.7], 0]] as const) {
    const sim = await Sim.create(carFor(KIND), { ...p, duo: true }, 0, DT, false, undefined, undefined, cars[0], [carFor(KIND)], undefined, undefined, cars[1]), d = new Drag(strip); d.waits = true; d.lag = LAG;
    for (let i = 0; i < 100; i++) { sim.step(20); d.step(20 * DT, sim); } assert.ok(d.time < -3 && d.state.waits, 'nothing begins before both see it'); d.waits = false;
    while (d.time < 40 && d.state.phase !== 'done') { [0, 1].forEach(k => { const goes = d.time > react[k] + k * LAG, c = sim.of(k), y = c.y - (k ? -3.3 : 3.3); sim.command(k, d.held({ ...NO_INPUT, gas: +goes, handbrake: +!goes, steer: Math.max(-0.3, Math.min(0.3, -y * 0.1 - Math.atan2(c.hy, c.hx) * 1.5)) })); }); sim.step(20); d.step(20 * DT, sim); }
    const { lanes: [a, b], winner } = d.state; t.diagnostic(`left after ${a.go?.toFixed(3)} and ${b.go?.toFixed(3)} s, took ${a.end?.t.toFixed(2)} and ${b.end?.t.toFixed(2)} s: ${winner}`); assert.equal(winner, wins); assert.ok(a.end && b.end && Math.abs(a.end.t - b.end.t) < 0.05 * a.end.t); assert.ok(!a.go || Math.abs((a.go - react[0]) - (b.go! - react[1])) < 0.12);
  }
});
test('race for two: both are followed, and each sees the other as the opponent', async () => {
  const land = parkLand(true) ?? (await Sim.create(carFor('sedan'), { ...PRESETS.find(p => p.race)!, other: undefined }, 0), parkLand(true)!), course = buildCourse(COURSES.find(c => c.id === 'circuit')!, land), race = new Race(course, land, { course: 'circuit', laps: 1, rivals: [], aggression: 0, place: 0, mate: 'sedan' }, [], KIND), at = [0, 0], sim = { of: (k: number) => { const p = spot(course, course.start + at[k], k ? -2 : 2); return { x: p.x, y: p.y, hx: p.hx, hy: p.hy, vx: p.hx * 40, vy: p.hy * 40 }; } } as unknown as Sim;
  const [p, q] = [race.startOf(0), race.startOf(1)]; assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 4); race.waits = true; race.step(0.01, sim); assert.ok(race.time < -3.9 && race.stateOf(1).waits); race.waits = false; while (race.time < 0) race.step(0.01, sim);
  for (let i = 0; i < 20000 && !(race.me.done && race.mate!.done); i++) { at[0] += 0.4; at[1] += 0.42; race.step(0.01, sim); } const [a, b] = [race.stateOf(0), race.stateOf(1)];
  assert.equal(a.place, 2); assert.equal(b.place, 1); assert.ok(b.done! < a.done!); assert.equal(b.order[0].who, -1); assert.equal(a.order[0].who, 0); assert.ok(Math.abs(a.order[0].time! - b.done!) < 1e-9 && a.phase === 'over');
});
test('each has a tank of their own, and the guest hears how both stand at the pump', { skip: KIND === 'tank' && 'no tank for fuel' }, async () => {
  const sim = await make(false), z: Sizes = { nodes: [0, 1].map(k => sim.cars[k].nodes.length), beams: [0, 1].map(k => sim.cars[k].beams.length + sim.cars[k].struts.length) }, send = new Sender(7, z), get = new Receiver(7, z);
  sim.fuel(true, 10, 0); sim.fuel(true, 1, 1); sim.drain(20, 1); sim.fill(5, 1); sim.step(2000); const [a, b] = [sim.stats().fuel, sim.stats(undefined, undefined, false, 1).fuel]; assert.ok(a > 39 && Math.abs(b - 25) < 0.1, `${a} and ${b}`);
  const s = { ...look(sim, 1e12), brakes: [true, false], doors: [{ way: 1, since: 1.23456, stuck: [-1, 0.33333] }, undefined], fuel: [{ drips: 0.123456, pump: -1, on: false }, { drips: 0, pump: 14, on: true }] }, out = send.take(s, 0); get.change(unbundle(out.sure!)); const p = get.picture(out.quick!, { run: 3, vehicles: ['sedan', KIND], build: 'fine' })!;
  assert.deepEqual(p.brakes, [false, true]); assert.deepEqual(p.doors, [undefined, { way: 1, since: 1.235, stuck: [-1, 0.333] }]); assert.deepEqual(p.fuel, [{ drips: 0, pump: 14, on: true }, { drips: 0.1235, pump: -1, on: false }]); assert.ok(Math.abs(p.stats.fuel - b) < 1e-3); sim.step(100); assert.equal(get.picture(send.take(look(sim, 1e12 + 100), 100).quick!, { run: 3, vehicles: [], build: 'fine' })!.fuel, undefined);
  assert.deepEqual(moveOf({ type: 'fuel', on: 1, haste: 1e9 }), { type: 'fuel', on: true, haste: 30 }); assert.deepEqual(moveOf({ type: 'fill', on: true, x: 1 }), { type: 'fill', on: true });
});
test('the second car sleeps while it stands, and still fills up, leaks and shows how full it is', { skip: KIND === 'tank' && 'no tank for fuel' }, async t => {
  const sim = await make(false, { x: 0, y: -40, heading: 0 }, KIND), left = () => sim.stats(undefined, undefined, false, 1).fuel, full = tankOf(KIND)!.size, rest = () => { for (let k = 0; k < 40 && !sim.asleep(1); k++) sim.step(400); assert.ok(sim.asleep(1)); };
  rest(); sim.fuel(true, 1, 1); sim.drain(1e9, 1); assert.equal(left(), full, 'switched on, it is full and not more'); rest(); sim.drain(10, 1); rest(); sim.fill(5, 1); sim.step(4000); assert.ok(Math.abs(left() - 20) < 0.3, `${left()}`); sim.fill(0, 1); rest(); assert.ok(left() > 19.5);
  const hit = await make(false, { x: 14, y: 0, heading: 0 }, KIND); hit.fuel(true, 1, 1); hit.push(38, 0); hit.step(16000); const rate = hit.stats(undefined, undefined, false, 1).drips, was = hit.stats(undefined, undefined, false, 1).fuel; hit.step(6000); const lost = was - hit.stats(undefined, undefined, false, 1).fuel; t.diagnostic(`${(rate * 60).toFixed(1)} L a minute, asleep: ${hit.asleep(1)}`); if (rate) assert.ok(Math.abs(lost / 3 / rate - 1) < 0.2, `${lost}`);
});
test('nonsense from the other side does no harm', () => {
  const z: Sizes = { nodes: [3, 4], beams: [5, 5] }; for (const n of [0, 1, 20, 300, 5000]) { const b = new Uint8Array(n).map((_, i) => (i ? (i * 73) % 256 : 1)); assert.equal(unpackFast(b.buffer, z), undefined); b[0] = 2; assert.equal(unbundle(b.buffer), undefined); }
  assert.deepEqual(unbundle(bundle({ type: 'x', a: new Float32Array([1, 2]), b: [{ c: new Uint16Array([7]) }], d: new Float64Array(0) })), { type: 'x', a: new Float32Array([1, 2]), b: [{ c: new Uint16Array([7]) }], d: new Float64Array(0) });
  assert.deepEqual(moveOf({ type: 'controls', controls: { gas: 99, steer: NaN, brake: 'x' } }), { type: 'controls', controls: { gas: 1, brake: 0, steer: 0, handbrake: 0, boost: 0, limit: 0, blink: 0, lights: 0 } }); assert.equal(moveOf({ type: 'start', preset: 'wall' }), undefined); assert.equal(moveOf(null), undefined); assert.ok(packFast);
});
