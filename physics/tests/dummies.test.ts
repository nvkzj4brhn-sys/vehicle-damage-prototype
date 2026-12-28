// Crash test dummies: the dummy itself against the checks a real Hybrid III has to pass, how it sits in every car, and what belts and airbags do for it.
import assert from 'node:assert/strict';
import test from 'node:test';
import createPhysics from '../../web/src/generated/physics.mjs';
import { bench, between, EACH, HEADBALLS, KNEE, R, READ, seatsOf, SIDE, SIDES, type Riders } from '../../web/src/dummies.ts';
import { roomOf } from '../../web/src/garage/cabin.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { make, toPreset } from '../../web/src/center.ts';
import { Sim } from '../../web/src/sim.ts';

const CAR = process.env.CAR ?? 'sedan', id = CAR.split('-')[0], only = { skip: CAR !== 'sedan' && 'the dummy is the same in every car' }, DT = 0.0005;
const within = (v: number, lo: number, hi: number, what: string) => assert.ok(v >= lo && v <= hi, `${what}: ${v.toFixed(1)}, should be ${lo} to ${hi}`);
const ride = async (preset: string, speed: number, riders?: Riders, seconds = 0.4, vehicle = id) => { const s = await Sim.create(carOf(vehicle, 'fine'), PRESETS.find(p => p.id === preset)!, speed, undefined, false, undefined, undefined, undefined, undefined, riders); s.step(Math.round(seconds / DT)); return s; };
const say = (s: Sim, i: number, k: keyof typeof R) => s.dummies()![i * EACH + READ + R[k]];

// The checks of 49 CFR 572, subpart E.
test('the head, dropped from 376 mm, is stopped with about 250 g', only, async () => {
  const p: any = await (createPhysics as any)(), args = () => p.HEAPF64.subarray(p._sim_args() >> 3); p._sim_create();
  const q = [0, Math.sin(0.9), 0, Math.cos(0.9)], low = Math.min(...HEADBALLS.map(([x, , z, r]) => -x * 2 * q[1] * q[3] + z * (1 - 2 * q[1] * q[1]) - r));
  args().set([0, 0, 0.376 - low, ...q, 0.098, 0.077, 0.115, 4.54]); const b = p._sim_body(3); for (const h of HEADBALLS) p._sim_ball(b, ...h); p._sim_start(); p._sim_hold(b, 0, 0, 0);
  const z: number[] = []; for (let i = 0; i < 700; i++) { p._sim_step(DT, 1); z.push(p.HEAPF32[(p._sim_pieces() >> 2) + 2]); }
  within(Math.max(...z.slice(2).map((v, i) => Math.abs(v - 2 * z[i + 1] + z[i]) / DT / DT / 9.81)), 225, 275, 'g');
});
test('the chest gives way as far, and as hard, as a real one', only, async () => {
  const p: any = await (createPhysics as any)(); p._sim_create(); const m = bench(p, 1.2), i = p._sim_piece(0.235, 0, 1.53, 0.075, 0.075, 0.075, 0, 23.4, 0); p._sim_start(); p._sim_hold(i, -6.71, 0, 0);
  const at = () => p.HEAPF32[(p._sim_pieces() >> 2) + 15 * 7], v: number[] = []; let deep = 0, before = at(); for (let k = 0; k < 120; k++) { p._sim_step(DT, 1); deep = Math.max(deep, p.HEAPF64[(p._sim_link_read(m.joints[1]) >> 3) + 6]); v.push((at() - before) / DT); before = at(); }
  within(Math.max(...v.slice(6).map((x, k) => 23.4 * (x - v[k]) / (6 * DT))), 5160, 5894, 'N'); within(deep * 1000, 60, 72.6, 'mm');
});
test('the knee is as hard as a real one', only, async () => {
  const p: any = await (createPhysics as any)(); p._sim_create(); p.HEAPF64.set([0, 0, 1, 0, 0, 0, 1, 0.07, 0.07, 0.2, 5.99], p._sim_args() >> 3); const b = p._sim_body(3); p._sim_ball(b, 0, 0, -0.215, 0.055, KNEE);
  const i = p._sim_piece(0, 0, 0.678, 0.038, 0.038, 0.05, 0, 5, 0); p._sim_start(); p._sim_hold(i, 0, 0, 2.1); const at = () => p.HEAPF32[(p._sim_pieces() >> 2) + 9], v: number[] = []; let before = at();
  for (let k = 0; k < 40; k++) { p._sim_hold(b, 0, 0, 0); p._sim_step(DT, 1); v.push((at() - before) / DT); before = at(); }
  within(Math.max(...v.slice(2).map((x, k) => 5 * Math.abs(x - v[k]) / (2 * DT))), 4715, 5782, 'N');
});
for (const [name, v0, pulse, turn, moment, s] of [['forward', 7.01, [2.3, 4.5, 6.4], [64, 78], [88, 108], 1], ['back', 6.07, [1.7, 3.6, 5.25], [81, 106], [50, 80], -1]] as const)
  test(`the neck bends ${name} like a real one on the pendulum`, only, async () => {
    const p: any = await (createPhysics as any)(); p._sim_create(); const m = bench(p, 3); p._sim_start(); for (let k = 0; k < 15; k++) p._sim_hold(k, s * v0, 0, 0);
    const lost = (t: number) => t < 0.01 ? pulse[0] * t / 0.01 : t < 0.02 ? pulse[0] + (pulse[1] - pulse[0]) * (t - 0.01) / 0.01 : t < 0.03 ? pulse[1] + (pulse[2] - pulse[1]) * (t - 0.02) / 0.01 : Math.min(v0, pulse[2] + (t - 0.03) * 155);
    let far = 0, hard = 0; const angle = (i: number) => { const o = (p._sim_dummies() >> 2) + i * 7; return 2 * Math.atan2(p.HEAPF32[o + 4], p.HEAPF32[o + 6]); };
    for (let k = 0; k < 260; k++) { p._sim_hold(1, s * (v0 - lost(k * DT)), 0, 0); p._sim_step(DT, 1); far = Math.max(far, Math.abs(angle(4) - angle(1)) * 57.3); hard = Math.max(hard, Math.abs(p.HEAPF64[(p._sim_link_read(m.joints[3]) >> 3) + 4])); }
    within(far, turn[0], turn[1], 'degrees'); within(hard, moment[0], moment[1], 'Nm');
  });

test('everyone fits into the car and sits still', { skip: id === 'tank' }, async () => {
  const all = seatsOf(id), room = roomOf(id); assert.equal(all.length, id === 'bus' ? 3 : ['sports', 'rally', 'truck', 'buggy', 'proto'].includes(id) ? 2 : 5);
  for (const s of all) assert.ok(s.pose[4].at[2] + 0.1 < room.roof, 'head under the roof');
  const s = await ride('wall', 0, { count: 5, belts: true, bags: true }, 0.5), d = s.dummies()!, was = d.slice(); s.step(1000); const now = s.dummies()!; assert.equal(s.dummyCount, all.length);
  for (let i = 0; i < all.length; i++) {
    assert.ok(Math.hypot(now[i * EACH] - was[i * EACH], now[i * EACH + 2] - was[i * EACH + 2]) < 0.03, `dummy ${i} slid`);
    assert.ok(say(s, i, 'headNow') < 5 && say(s, i, 'inside') === 1 && say(s, i, 'fired') < 0);
  }
});
test('at 56 km/h a belt saves the chest and the neck', { skip: id === 'tank' }, async () => {
  const on = await ride('wall', 56, { count: 2, belts: true, bags: true }), held = [0, 1].map(i => [say(on, i, 'chest'), say(on, i, 'hic36'), say(on, i, 'belt'), say(on, i, 'fired')]), hit = on.stats().impactTime;
  for (const [chest, hic, belt, fired] of held) { assert.ok(chest > 10 && chest < (id === 'truck' ? 80 : ['bus', 'firetruck'].includes(id) ? 100 /* no crumple zone and a lot of weight behind it */ : 63), `chest ${chest}`); assert.ok(hic > 100 && hic < (id === 'firetruck' ? 2300 : 1900), `HIC ${hic}`); assert.ok(belt > 3500 && belt < 12000, `belt ${belt}`); assert.ok(id === 'bus' && fired < 0 /* a passenger there has none */ || fired - hit > 0.002 && fired - hit < 0.06, `airbag after ${fired - hit}`); }
  const nij = say(on, 0, 'nij'); assert.ok(on.positions().every(Number.isFinite));
  const off = await ride('wall', 56, { count: 2, belts: false, bags: false }); assert.ok(say(off, 0, 'belt') === 0 && say(off, 0, 'fired') < 0);
  const least = ['bus', 'firetruck'].includes(id) ? [0.95, 0.9] : [1.3, 1]; // where the front comes in at them, a belt cannot do much
  assert.ok(say(off, 0, 'nij') > nij * least[0] && say(off, 0, 'chest') > held[0][0] * least[1], `without: Nij ${say(off, 0, 'nij')} against ${nij}, chest ${say(off, 0, 'chest')} against ${held[0][0]}`);
});
// ---- the bags at the side
const all5 = (sides: boolean): Riders => ({ count: 5, belts: true, bags: true, sides });
for (const [preset, speed, from, near] of [['tbone', 50, 2, 0], ['side', 42, 0, 1]] as const) // the driver of the car that is hit; the passenger, whose door meets the pole
  test(`side airbags save the head: ${preset}`, { skip: ['tank', 'bus', 'firetruck'].includes(id) || (preset === 'tbone' && ['truck', 'buggy'].includes(id)) }, async () => {
    const two = (sides: boolean) => ride(preset, speed, { count: 2, belts: true, bags: true, sides }, preset === 'side' ? 0.42 : 0.3), i = from + near, bare = await two(false), was = { side: say(bare, i, 'side'), hic: say(bare, i, 'hic36'), chest: say(bare, i, 'chest3') }, on = await two(true); // only one world at a time
    assert.ok(on.dummyCount === from + 2 && on.positions().every(Number.isFinite)); assert.ok(was.side < 0, 'only where they are fitted');
    const late = say(on, i, 'side') - on.stats().impactTime; assert.ok(late > 0.002 && late < (id === 'truck' ? 0.1 : 0.03), `fired after ${late}`);
    assert.ok(say(on, i, 'hic36') < Math.max(300 /* harmless either way */, 0.75 * was.hic), `HIC ${say(on, i, 'hic36')} against ${was.hic}`); assert.ok(say(on, i, 'chest3') < was.chest + 8, 'chest');
    for (let k = from; k < from + 2; k++) assert.ok(say(on, k, 'hic36') < 1000, `dummy ${k}`);
  });
test('side airbags stay in when it is only the front or the rear, and in slow bumps', only, async () => {
  for (const [preset, speed, s] of [['wall', 56, 0.26], ['rear', 76, 0.26], ['side', 8, 1.6]] as const) { const r = await ride(preset, speed, all5(true), s); for (let i = 0; i < 5; i++) assert.ok(say(r, i, 'side') < 0, `${preset}, dummy ${i}`); }
});
test('a car that rolls over fires its curtains and nothing else', only, async () => {
  const r = await ride('roll', 40, all5(true), 0.2), d = r.dummies()!, thick = (i: number, k: number) => d[i * EACH + SIDES + k * SIDE + 11];
  for (let i = 0; i < 5; i++) assert.deepEqual([0, 1, 2].map(k => thick(i, k) > 0.02), [i < 4, false, false], `dummy ${i}`);
});
test('slow driving hurts nobody, and the airbags stay in', only, async () => { const s = await ride('wall', 10, { count: 5, belts: true, bags: true }, 1.6); for (let i = 0; i < 5; i++) assert.ok(say(s, i, 'hic36') < 100 && say(s, i, 'fired') < 0 && say(s, i, 'chest') < 20, `dummy ${i}`); });
test('someone standing in the way is thrown, and rests until then', only, async () => {
  const p = toPreset([make('car', -14, 0, 90, { speed: 40, vehicle: 'sedan' }), make('dummy', 0, 0.2, 0)], PRESETS.find(q => q.center)!), s = await Sim.create(carOf('sedan', 'fine'), p, 0);
  s.step(1500); const was = s.dummies()!; assert.ok(Math.abs(was[0]) < 0.01 && say(s, 0, 'femurL') < 100, 'stands'); s.step(6000);
  const d = s.dummies()!; assert.ok(d[0] > 3, `flew ${d[0]} m`); assert.ok(d[2] < 1 && d[2] > 0.03, `lies at ${d[2]} m`); assert.ok(say(s, 0, 'hic36') > 50); assert.equal(s.pieceCount, 0);
});
test('between two states a dummy moves and turns evenly', only, async () => { const s = await ride('wall', 56, { count: 2, belts: true, bags: true }, 0.1), a = s.dummies()!; s.step(20); const b = s.dummies()!, m = between(a, b, 0.5); assert.ok(Math.abs(m[0] - (a[0] + b[0]) / 2) < 1e-5); for (let o = 3; o < 105; o += 7) assert.ok(Math.abs(Math.hypot(m[o], m[o + 1], m[o + 2], m[o + 3]) - 1) < 1e-5); });
