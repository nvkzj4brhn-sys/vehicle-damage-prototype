// A game for two: the second car drives just like the first, and what arrives at the other computer is what was sent.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';
import { bundle, moveOf, packFast, Receiver, Sender, unbundle, unpackFast, type Sizes } from '../../web/src/stream.ts';
import type { Snapshot } from '../../web/src/worker.ts';
import type { Setup } from '../../web/src/vehicles.ts';
import { carFor, KIND } from './which.ts';

const flat = (other: Preset['other']): Preset => ({ ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other }), beside = { x: 0, y: -11, heading: 0 };
const setup = (vehicle: string): Setup => ({ vehicle, aids: 'all', manual: false }), gas = { ...NO_INPUT, gas: 1 }, speed = (c: { vx: number; vy: number }) => Math.hypot(c.vx, c.vy);
const make = (easy: boolean, other = beside, to = 'sedan') => Sim.create(carFor(KIND), flat(other), 0, DT, false, undefined, undefined, easy ? undefined : setup(KIND), [carFor(to)], undefined, undefined, easy ? 'easy' : setup(to));
for (const easy of [false, true]) test(`both drivers have the same car, ${easy ? 'easy' : 'realistic'} handling`, async t => {
  const sim = await make(easy, beside, KIND), go = (c: Controls, s: number) => { sim.controls(c); sim.command(1, c); sim.step(Math.round(s / DT)); }, start = [sim.of(0), sim.of(1)];
  go(NO_INPUT, 0.3); go(gas, 3); go({ ...gas, gas: 0.5, steer: 0.4 }, 1.5); const turning = [0, 1].map(c => sim.stats(undefined, undefined, false, c)); go({ ...NO_INPUT, brake: 1 }, 0.5); const [a, b] = [sim.of(0), sim.of(1)]; t.diagnostic(`${(speed(a) * 3.6).toFixed(1)} and ${(speed(b) * 3.6).toFixed(1)} km/h`);
  assert.ok(speed(a) > 3); assert.ok(Math.abs(speed(a) - speed(b)) < 0.1 + 0.015 * speed(a)); assert.ok(Math.abs(a.x - start[0].x - (b.x - start[1].x)) < 2 && Math.abs(a.y - start[0].y - (b.y - start[1].y)) < 2);
  const mine = sim.stats(), theirs = sim.stats(undefined, undefined, false, 1); if (turning[0].gear === turning[1].gear) assert.ok(Math.abs(turning[0].rpm - turning[1].rpm) < 60 + 0.1 * turning[0].rpm); assert.ok(Math.abs(theirs.spin0 - sim.spins()[4]) < 1e-5 && Math.abs(theirs.spin4 - sim.spins()[0]) < 1e-5);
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
  assert.ok(seen > 35 && off < 0.0004); assert.deepEqual(last!.parts, [sent!.parts[1], sent!.parts[0]]); assert.equal(last!.run, 3); const slid = [...sent!.skids!.slice(4), ...sent!.skids!.slice(0, 4)]; assert.ok(slid.every((v, i) => Math.abs(Math.min(v, 12.7) - last!.skids![i]) < 0.03)); assert.ok(last!.stats.dent > 0.05); assert.ok(Math.abs(last!.stats.dent - most) < 1e-4); assert.ok(sent!.impacts.length === last!.impacts.length);
  sim.step(400); const end = send.take(look(sim, 2e12), 9999); get.change(unbundle(end.sure!)); const p = get.picture(end.quick!, { run: 3, vehicles: [], build: 'fine' })!, real = sim.strain(); for (let i = 0; i < real.length; i++) { const got = p.strain[(i + z.beams[1]) % real.length]; assert.ok(Math.abs(got - real[i]) <= 2.1e-4 && (got < 0) === (real[i] < 0), `beam ${i}: ${got} for ${real[i]}`); }
  assert.equal(get.picture(end.quick!, { run: 3, vehicles: [], build: 'fine' }), undefined, 'nothing twice');
});
test('nonsense from the other side does no harm', () => {
  const z: Sizes = { nodes: [3, 4], beams: [5, 5] }; for (const n of [0, 1, 20, 300, 5000]) { const b = new Uint8Array(n).map((_, i) => (i ? (i * 73) % 256 : 1)); assert.equal(unpackFast(b.buffer, z), undefined); b[0] = 2; assert.equal(unbundle(b.buffer), undefined); }
  assert.deepEqual(unbundle(bundle({ type: 'x', a: new Float32Array([1, 2]), b: [{ c: new Uint16Array([7]) }], d: new Float64Array(0) })), { type: 'x', a: new Float32Array([1, 2]), b: [{ c: new Uint16Array([7]) }], d: new Float64Array(0) });
  assert.deepEqual(moveOf({ type: 'controls', controls: { gas: 99, steer: NaN, brake: 'x' } }), { type: 'controls', controls: { gas: 1, brake: 0, steer: 0, handbrake: 0, boost: 0 } }); assert.equal(moveOf({ type: 'start', preset: 'wall' }), undefined); assert.equal(moveOf(null), undefined); assert.ok(packFast);
});
