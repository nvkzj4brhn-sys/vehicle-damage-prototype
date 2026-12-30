// Realistic driving: each vehicle against what such a car really does, on each kind of ground, with and without driver aids.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { carFor } from './which.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { nearestRoad } from '../../web/src/land.ts';
import { DT, NO_INPUT, parkLand, Sim, type CarFile, type Controls } from '../../web/src/sim.ts';
import { follow } from './robot.ts';
import type { Upgrades } from '../../web/src/upgrades.ts';
import { adapt, GROUNDS, VEHICLES, vehicleOf, type Aids } from '../../web/src/vehicles.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const ALL = VEHICLES.map(v => v.id).filter(v => v !== 'tank'), deg = 180 / Math.PI;
interface Options { speed?: number; aids?: Aids; ground?: number; manual?: boolean; extra?: Partial<Preset>; front?: number; lock?: number }
async function make(vehicle: string, { speed = 0, aids = 'all', ground = 0, manual = false, extra = {}, front, lock }: Options = {}) {
  const s = await Sim.create(carFor(vehicle), { ...flat, ...extra }, speed, DT, false, undefined, undefined, { vehicle, aids, manual, front, lock });
  s.ground(ground); s.step(speed ? 800 : 2000);
  return s;
}
function look(s: Sim) {
  const f = s.forces(), ahead = f[3] * f[9] + f[4] * f[10], side = f[3] * f[12] + f[4] * f[13];
  return { v: Math.hypot(f[3], f[4]), ahead, off: Math.abs(Math.atan2(side, ahead)) * deg, yaw: f[8], roll: Math.asin(f[14]) * deg, pitch: Math.asin(f[11]) * deg, x: f[0], y: f[1],
    wheels: [0, 1, 2, 3].map(k => ({ load: f[25 + k * 20], slip: f[28 + k * 20], angle: Math.abs(f[29 + k * 20]) * deg, speed: f[30 + k * 20], pressed: f[31 + k * 20] })) };
}
const go = (s: Sim, c: Partial<Controls>, seconds: number, each?: (q: ReturnType<typeof look>) => void) => {
  s.controls({ ...NO_INPUT, ...c });
  for (let k = 0; k < Math.round(seconds * 50); k++) { s.step(40); each?.(look(s)); }
};
/** Steady cornering at that speed: g, roll angle and slip angles of the two axles. */
function corner(s: Sim, kmh: number, steer: number) {
  let g = 0, roll = 0, front = 0, rear = 0, n = 0, off = 0;
  for (let k = 0; k < 200; k++) {
    const q = look(s); off = Math.max(off, q.off);
    go(s, { steer: steer * Math.min(1, k / 30), gas: Math.max(0, Math.min(1, (kmh / 3.6 - q.v) * 0.5 + 0.1)) }, 0.02);
    if (k > 130) { g += Math.abs(q.yaw) * q.v / 9.81; roll += Math.abs(q.roll); front += (q.wheels[0].angle + q.wheels[1].angle) / 2; rear += (q.wheels[2].angle + q.wheels[3].angle) / 2; n++; }
  }
  return { g: g / n, roll: roll / n, front: front / n, rear: rear / n, off };
}
const whole = (s: Sim) => assert.equal(s.stats().brokenBeams, 0);
const balanced = (s: Sim) => { const e = s.stats(); assert.ok(Math.abs(e.error) < 0.01 * e.startEnergy, `energy error ${(100 * e.error / e.startEnergy).toFixed(2)}%`); };

test('every vehicle has the weight, balance and ride height of its file, and parks still', async t => {
  for (const id of ALL) {
    const v = vehicleOf(id), a = adapt(carFor(id), v), mass = a.nodes.reduce((s, n) => s + n.mass, 0), s = await make(id); go(s, {}, 1); // firm shock absorbers take a second more to settle
    const q = look(s), sum = q.wheels.reduce((a, w) => a + w.load, 0);
    const front = (q.wheels[0].load + q.wheels[1].load) / sum;
    go(s, {}, 20); const b = look(s);
    t.diagnostic(`${id}: ${mass.toFixed(0)} kg, ${(front * 100).toFixed(0)}% on the front wheels, moved ${(Math.hypot(b.x - q.x, b.y - q.y) * 1000).toFixed(1)} mm in 20 s`);
    assert.ok(Math.abs(mass - v.body.mass) < 1 && Math.abs(front - v.body.front) < 0.02 && Math.abs(sum / 9.81 - mass) < 0.05 * mass);
    assert.ok(Math.hypot(b.x - q.x, b.y - q.y) < 0.03 && Math.abs(q.roll) < 0.3); whole(s); assert.ok(s.stats().plastic < 50, 'nothing bends by itself');
    assert.ok(DT * s.maxFrequency() < 1.8, 'room below the limit of the time step');
  }
});

test('acceleration and braking like the real thing', async t => {
  const range: Record<string, number[]> = { sedan: [7, 9.5, 26, 31], sports: [3.6, 5, 22, 28], hatch: [9, 12, 27, 33], rally: [3.2, 5.2, 25, 31], limo: [3.6, 5, 26, 33], suv: [7, 9.5, 27, 35], pickup: [5.5, 8.5, 28, 37], muscle: [4.2, 6, 25, 32], van: [10.5, 14.5, 28, 38], towtruck: [7, 10.5, 28, 40], buggy: [5, 9, 28, 38], proto: [2.4, 4, 15, 23], truck: [10, 18, 38, 55], bus: [18, 34, 40, 58], firetruck: [16, 32, 40, 58] }; // 0-100 in s, 100-0 in m: as such a car on very good tires
  for (const id of ALL) {
    const s = await make(id), start = look(s).pitch; let up = 0, squat = 0;
    while (look(s).v < 27.8 && up < 40) { go(s, { gas: 1 }, 0.02); up += 0.02; squat = Math.max(squat, look(s).pitch - start); }
    const from = look(s); let dive = 0, front = 0;
    while (look(s).v > 0.5) go(s, { brake: 1 }, 0.02, q => { dive = Math.max(dive, start - q.pitch); front = Math.max(front, (q.wheels[0].load + q.wheels[1].load) / q.wheels.reduce((a, w) => a + w.load, 0)); });
    const stop = look(s).x - from.x, [a, b, c, d] = range[id];
    t.diagnostic(`${id}: 0-100 ${up.toFixed(1)} s, 100-0 ${stop.toFixed(1)} m, squats ${squat.toFixed(1)}, dives ${dive.toFixed(1)} degrees, up to ${(front * 100).toFixed(0)}% on the front wheels`);
    assert.ok(up > a && up < b); assert.ok(stop > c && stop < d); assert.ok(dive > (id === 'proto' ? 0.4 : 1) && dive < 6 && front > vehicleOf(id).body.front + 0.12); whole(s); balanced(s);
  }
});

test('cornering: real grip, body roll, and front tires that let go first and gradually', async t => {
  const most: Record<string, number[]> = { sedan: [1, 1.3], sports: [1.1, process.env.CAR === 'sedan-basic' ? 1.55 : 1.5], hatch: [0.95, 1.25], rally: [0.95, 1.3], limo: [1, 1.3], suv: [0.88, 1.15], pickup: [0.8, 1.1], muscle: [0.95, 1.3], van: [0.8, 1.1], towtruck: [0.8, 1.1], buggy: [0.8, 1.1], proto: [1.3, 2.4], truck: [0.6, 0.8], bus: [0.55, 0.85], firetruck: [0.55, 0.85] }; // the coarse sports car holds on a little better than the fine one
  for (const id of ALL) for (const kmh of [60, ['bus', 'firetruck'].includes(id) ? 95 : 120]) { // a bus never gets to 120
    const half = corner(await make(id, { speed: kmh, aids: 'none' }), kmh, 0.5), s = await make(id, { speed: kmh, aids: 'none' }), full = corner(s, kmh, 1);
    t.diagnostic(`${id} at ${kmh} km/h: ${half.g.toFixed(2)} and ${full.g.toFixed(2)} g with half and full steering, roll ${full.roll.toFixed(1)}, slip front ${full.front.toFixed(1)}, rear ${full.rear.toFixed(1)}`);
    const best = Math.max(half.g, full.g);
    assert.ok(best > most[id][0] && best < most[id][1]); assert.ok(Math.abs(full.g - half.g) < (id === 'sports' || id === 'proto' ? 0.3 : 0.2), 'no sudden loss of grip');
    assert.ok(full.front > full.rear && full.off < 12); assert.ok(full.roll > (id === 'proto' ? 0.8 : id === 'sports' ? 2 : id === 'firetruck' ? 2.4 : 3.5) && full.roll < 7); whole(s); balanced(s);
  }
});

test('the rally car: on gravel it leaves the others behind, in a straight line and in a bend', async t => {
  const gravel = GROUNDS.indexOf('Gravel'), got: Record<string, number[]> = {};
  for (const id of ['rally', 'sports', 'suv', 'hatch']) {
    const s = await make(id, { ground: gravel }); let up = 0; while (look(s).v < 80 / 3.6 && up < 25) { go(s, { gas: 1 }, 0.02); up += 0.02; } whole(s); balanced(s);
    const bend = await make(id, { ground: gravel, speed: 60 }), full = corner(bend, 60, 1); whole(bend); got[id] = [up, full.g]; t.diagnostic(`${id}: 0-80 on gravel in ${up.toFixed(1)} s, ${full.g.toFixed(2)} g in a bend`);
  }
  for (const id of ['sports', 'suv', 'hatch']) assert.ok(got.rally[0] < got[id][0] - 0.3 && got.rally[1] > got[id][1] - 0.02, id);
});

test('the rally car keeps turning the way it is steered while it brakes, evenly and on four wheels', async t => {
  for (const easy of [false, true]) for (const kmh of [80, 130, 170]) for (const way of [-1, 1]) {
    const s = await Sim.create(carFor('rally'), flat, kmh, DT, false, undefined, undefined, easy ? undefined : { vehicle: 'rally', aids: 'all', manual: false }); s.step(400); go(s, { steer: way, gas: 0.4 }, 1.2);
    let least = 1e9, most = 0, back = 0, roll = 0, light = 0, n = 0; const last: number[] = [];
    go(s, { steer: way, brake: 1 }, 3, q => { if (q.v < 8) return; last.push(q.yaw * way * deg); if (last.length > 4) last.shift(); if (last.length < 4) return; const yaw = last.reduce((a, b) => a + b) / 4; least = Math.min(least, yaw); most = Math.max(most, yaw); back = Math.max(back, most - yaw); roll = Math.max(roll, Math.abs(q.roll)); n++; if (q.wheels[way < 0 ? 0 : 1].load < 2500) light++; });
    t.diagnostic(`${easy ? 'easy' : 'realistic'} ${kmh} km/h ${way < 0 ? 'right' : 'left'}: turns at ${least.toFixed(0)} to ${most.toFixed(0)} degrees/s, falls back by ${back.toFixed(0)}, roll ${roll.toFixed(1)}`);
    assert.ok(least > 3, 'turns the other way'); assert.ok(back < 22); assert.ok(roll < 8); assert.ok(light < 0.03 * n, 'the outer front wheel hops'); whole(s);
  }
});

test('the rally car turns in at speed instead of pushing wide, and stays on its wheels with any tires', async t => {
  const drift: Upgrades = { engine: 'cams', gearbox: 'race', diff: 'locked', tires: 'drift', height: -15, spring: 130, damping: 120, barR: 160 };
  for (const [name, more, least] of [['stock', {}, 1.08], ['drift set', drift, 1.08], ['slicks', { tires: 'slick' }, 1.2]] as [string, Upgrades, number][]) for (const swerve of [false, true]) {
    const s = await Sim.create(carFor('rally'), flat, 140, DT, false, undefined, undefined, { vehicle: 'rally', aids: 'all', manual: false, more }); s.step(400);
    let g = 0, n = 0, roll = 0, off = 0, before = NaN;
    for (let k = 0; k < 150; k++) go(s, { gas: 0.6, steer: swerve && Math.floor(k / 50) % 2 ? -1 : 1 }, 0.02, q => {
      const f = s.forces(), way = Math.atan2(f[4], f[3]), turned = Math.abs(Math.atan2(Math.sin(way - before), Math.cos(way - before))); before = way;
      roll = Math.max(roll, Math.abs(q.roll)); off = Math.max(off, q.off); if (k > 50) { g += turned / 0.02 * q.v / 9.81; n++; }
    });
    t.diagnostic(`${name}, ${swerve ? 'left and right' : 'one bend'} from 140 km/h: ${(g / n).toFixed(2)} g, rolls ${roll.toFixed(0)} degrees, ${off.toFixed(0)} off its way`);
    assert.ok(roll < 22 && off < 35, `${name} ${roll} ${off}`); if (!swerve) assert.ok(g / n > least, `${name} ${g / n}`); whole(s);
  }
});

test('the vehicles differ: too much gas in a bend pushes the front-wheel drive wide and turns the rear-wheel drive around', async t => {
  const off: Record<string, number> = {};
  for (const id of ['hatch', 'sports']) {
    const s = await make(id, { speed: 45, aids: 'none' }); let most = 0;
    go(s, { steer: 0.8, gas: 0.2 }, 1.2); go(s, { steer: 0.8, gas: 1 }, 2, q => { most = Math.max(most, q.off); });
    off[id] = most; t.diagnostic(`${id}: ${most.toFixed(0)} degrees sideways`); whole(s);
  }
  assert.ok(off.hatch < 12 && off.sports > 25);
});

test('the player can change the driven wheels and the steering angle, also while driving', async t => {
  for (const id of ALL) {
    const s = await make(id, { aids: 'none', ground: 8 }); // on ice the driven wheels spin
    for (const [front, driven] of [[1, [1, 0]], [0, [0, 1]], [0.5, [1, 1]]] as const) {
      s.aids({ aids: 'none', manual: false, front }); go(s, { gas: 1 }, 1.5);
      const q = look(s), spins = [0, 2].map(k => (q.wheels[k].speed + q.wheels[k + 1].speed) / 2 - q.v > 1.5);
      assert.deepEqual(spins, driven.map(Boolean), `${id}, ${front} to the front`); go(s, { brake: 1 }, 1);
    }
    whole(s);
    const turned: number[] = [], radius: number[] = [];
    for (const lock of [15, 35, 55]) {
      const c = await make(id, { aids: 'none', lock }); go(c, { gas: 0.25, steer: 1 }, 1.6);
      const f = c.forces(); turned.push([0, 1].reduce((a, k) => a + Math.abs(Math.asin(f[22 + k * 20] * f[12] + f[23 + k * 20] * f[13] + f[24 + k * 20] * f[14])) * deg / 2, 0));
      let v = 0, yaw = 0; go(c, { gas: 0.15, steer: 1 }, 1, q => { v += q.v; yaw += Math.abs(q.yaw); }); radius.push(v / yaw);
      go(c, { gas: 1, steer: -1 }, 1.5); go(c, { gas: 1, steer: 1, handbrake: 1 }, 1); go(c, { brake: 1, steer: -1 }, 1); whole(c);
    }
    t.diagnostic(`${id}: 15, 35, 55 degrees asked, ${turned.map(x => x.toFixed(0)).join(', ')} reached, bends of ${radius.map(x => x.toFixed(1)).join(', ')} m`);
    turned.forEach((x, k) => assert.ok(Math.abs(x - [15, 35, id === 'truck' ? 43 : 55][k]) < 9)); assert.ok(radius[0] > radius[1] * 1.5 && radius[1] > radius[2]);
  }
});

test('steering with the mouse: the front wheels follow the hand, a part of a turn is a part of a bend, and a held wheel stays', async t => {
  for (const id of [undefined, ...ALL]) for (const kmh of [50, 100]) { // the first is easy handling
    const g: number[] = [];
    for (const turn of [0.25, 0.5, 1]) {
      const s = await Sim.create(id ? carFor(id) : car, flat, kmh, DT, false, undefined, undefined, id ? { vehicle: id, aids: 'all', manual: false } : undefined); s.smooth('mouse'); s.step(800);
      const h: number[] = []; const see = () => { const f = s.forces(); h.push(Math.abs(f[8]) * Math.hypot(f[3], f[4]) / 9.81); };
      for (let k = 1; k <= 10; k++) go(s, { steer: turn * k / 10, gas: 0.3 }, 0.02);
      go(s, { steer: turn, gas: 0.3 }, 1.3); go(s, { steer: turn, gas: 0.3 }, 0.7, see);
      const mean = h.reduce((a, b) => a + b) / h.length, fifths = [0, 7, 14, 21, 28].map(k => h.slice(k, k + 7).reduce((a, b) => a + b) / 7); g.push(mean); // the body's own shaking averages out
      if (turn < 1) assert.ok(Math.max(...fifths) - Math.min(...fifths) < 0.2 * mean + 0.05, `${id} ${kmh} ${turn}: steady, ${fifths.map(x => x.toFixed(2))} g`);
      for (const [steer, sec] of [[-1, 0.4], [1, 0.4], [-1, 0.4], [0, 1.5]]) go(s, { steer, gas: 0.3 }, sec); // thrown from side to side
      whole(s);
    }
    t.diagnostic(`${id ?? 'easy'} at ${kmh} km/h: a quarter, half and all of the wheel's way: ${g.map(x => x.toFixed(2)).join(', ')} g`);
    assert.ok(g[0] < g[1] * 0.8 && g[1] < g[2] * 1.2); // turned too far, the front tires slide and grip a little less
  }
});

test('with the steering key held, the front wheels stay turned and do not swing to and fro', async t => {
  for (const id of ALL) for (const aids of ['all', 'none'] as Aids[]) {
    const s = await make(id, { speed: 50, aids }); go(s, { steer: 1, gas: 0.35 }, 0.7);
    let back = 0, was = 0;
    for (let k = 0; k < 75; k++) { s.step(40); const f = s.forces(), now = Math.asin(f[22] * f[12] + f[23] * f[13] + f[24] * f[14]) * deg; if (k) back += Math.max(0, was - now); was = now; }
    t.diagnostic(`${id}, aids ${aids}: swings back ${back.toFixed(0)} degrees in all, within 1.5 s`); assert.ok(back < 80);
  }
});

test('sudden lane change at 80 and 120 km/h: nothing rolls over, and with stability control nothing spins', async t => {
  for (const id of ALL) for (const kmh of [80, 120]) for (const aids of ['all', 'none'] as Aids[]) {
    const s = await make(id, { speed: kmh, aids }), y = look(s).y; let off = 0, roll = 0, moved = 0;
    const see = (q: ReturnType<typeof look>) => { off = Math.max(off, q.v > 3 ? q.off : 0); roll = Math.max(roll, Math.abs(q.roll)); moved = Math.max(moved, Math.abs(q.y - y)); };
    go(s, { steer: 1, gas: 0.15 }, 0.9, see); go(s, { steer: -1, gas: 0.15 }, 1.1, see); go(s, { gas: 0.15 }, 2.5, see);
    t.diagnostic(`${id} at ${kmh} km/h, aids ${aids}: ${off.toFixed(0)} degrees sideways, roll ${roll.toFixed(1)}`);
    assert.ok(roll < (aids === 'none' ? 30 : id === 'truck' ? 25 : 12) && moved > 3); whole(s);
    if (aids === 'all') { assert.ok(off < 14); assert.ok(Math.abs(look(s).yaw) < 0.15); }
  }
});

test('grounds: grip falls from dry asphalt to ice, and wet is clearly different from dry', async t => {
  const stop: number[] = [], bend: number[] = [];
  for (let g = 0; g < GROUNDS.length; g++) {
    const s = await make('sedan', { speed: 80, ground: g }), v = look(s).v; let metres = 0;
    for (let k = 0; k < 1500 && look(s).v > 0.5; k++) { go(s, { brake: 1 }, 0.02); metres += look(s).v * 0.02; }
    const c = await make('sedan', { speed: 50, ground: g }), q = corner(c, 50, 1);
    stop.push(v * v / 2 / metres / 9.81); bend.push(q.g); whole(s); whole(c);
    t.diagnostic(`${GROUNDS[g]}: brakes with ${stop[g].toFixed(2)} g, corners with ${q.g.toFixed(2)} g`);
  }
  assert.ok(stop[1] < 0.85 * stop[0] && stop[1] > 0.6 * stop[0]);
  for (const g of [2, 3, 4, 5, 6, 7]) assert.ok(stop[g] < 0.85 * stop[0] && stop[g] > 2 * stop[8]);
  assert.ok(stop[7] < stop[2] && stop[8] < 0.2 && stop[8] > 0.05 && bend[1] < bend[0] && bend[7] < 0.5 * bend[0]);
});

test('without ABS the wheels lock and the car no longer steers; with ABS it does. The handbrake locks the rear', async t => {
  const turn = async (aids: Aids) => { const s = await make('sedan', { speed: 90, aids }); let locked = false; go(s, { steer: 1, brake: 1 }, 1.6, q => { if (q.v > 5) locked ||= Math.abs(q.wheels[0].speed) < 0.5; }); return { locked, y: Math.abs(look(s).y) }; };
  const on = await turn('abs'), no = await turn('none');
  t.diagnostic(`moved aside while braking: ${on.y.toFixed(1)} m with ABS, ${no.y.toFixed(1)} m without`);
  assert.ok(!on.locked && no.locked && on.y > 3 * no.y);
  const s = await make('sedan', { speed: 60 }); let still = false, off = 0;
  go(s, { steer: 0.6 }, 0.4); go(s, { steer: 0.6, handbrake: 1 }, 1.2, q => { still ||= Math.abs(q.wheels[2].speed) < 0.5 && Math.abs(q.wheels[0].speed) > 3; off = Math.max(off, q.off); });
  assert.ok(still && off > 20); whole(s);
});

test('a drift can be held with gas and countersteering, and released', async t => {
  // From several speeds and both ways: a single start may just miss or just make it, by a hair.
  const runs: { mean: number; least: number; most: number }[] = [];
  for (const kmh of [50, 58, 66, 74]) for (const way of [1, -1]) {
    const s = await make('sports', { speed: kmh, aids: 'none' }), drive = (steer: number, gas: number, time: number) => go(s, { steer: steer * way, gas }, time); let sum = 0, n = 0, least = 90, most = 0, was = 0, rate = 0;
    drive(1, 0.3, 0.5); drive(1, 1, 0.8);
    for (let k = 0; k < 200; k++) { // a simple driver: steers and gives gas by how far the car is sideways, and how fast that changes
      const f = s.forces(), off = -Math.atan2(f[3] * f[12] + f[4] * f[13], f[3] * f[9] + f[4] * f[10]) * deg * way, more = 25 - off;
      if (k) rate += ((off - was) / 0.02 - rate) * 0.4;
      was = off;
      drive(0.3 + more * 0.03 - rate * 0.012, Math.max(0, Math.min(1, 0.5 + more * 0.02 - rate * 0.006)), 0.02);
      if (k > 40) { sum += off; n++; least = Math.min(least, off); most = Math.max(most, off); }
    }
    go(s, {}, 2.5); assert.ok(look(s).off < 8, 'it does not come straight again'); whole(s); runs.push({ mean: sum / n, least, most });
  }
  const mean = (of: 'mean' | 'least' | 'most') => runs.reduce((a, r) => a + r[of], 0) / runs.length, spun = runs.filter(r => r.most > 70).length;
  t.diagnostic(`${mean('mean').toFixed(0)} degrees sideways on average, ${mean('least').toFixed(0)} to ${mean('most').toFixed(0)}, ${spun} of ${runs.length} spun`);
  assert.ok(mean('mean') > 12 && mean('least') > 5 && mean('most') < 45 && !spun);
});

test('a drift begun with the handbrake can be caught by countersteering', async t => {
  const DRIFT = { engine: 'cams', gearbox: 'race', diff: 'locked', tires: 'drift', height: -15, spring: 130, damping: 120, barR: 160 };
  const run = async (id: string, kmh: number, way: number, { pull = 0.6, gas = 0, ground = 0, aids = 'all', smooth = false, late = true } = {}) => {
    const s = await Sim.create(carFor(id), flat, kmh, DT, false, undefined, undefined, { vehicle: id, aids: aids as 'all', manual: false, more: DRIFT }); s.ground(ground); s.smooth(smooth); s.step(300); go(s, { steer: way, gas: 0.3 }, 0.2);
    let most = 0, long = 0; const seen: number[] = [];
    for (let k = 0; k < 190; k++) { // steers by what the car did 0.2 s ago, with keys: all the way or not at all
      const f = s.forces(); if (Math.hypot(f[3], f[4]) < 5) break;
      const off = -Math.atan2(f[3] * f[12] + f[4] * f[13], f[3] * f[9] + f[4] * f[10]) * deg * way; seen.push(off + 0.2 * f[8] * deg * way); most = Math.max(most, Math.abs(off)); if (off > 12) long += 0.02;
      const was = seen[Math.max(0, k - 10)], on = k * 0.02 < pull; go(s, { steer: way * (!late || (on && was < 25) || was < 22 ? 1 : was > 40 ? -1 : 0), gas: on ? gas : 1, handbrake: +on }, 0.02);
    }
    whole(s); return { most, long };
  };
  const tries: [string, number, number, Parameters<typeof run>[3]?][] = [['rally', 75, 1], ['rally', 100, -1], ['rally', 130, 1], ['rally', 90, 1, { gas: 1 }], ['rally', 90, 1, { late: false }], ['rally', 80, 1, { ground: 2 }], ['rally', 80, -1, { ground: 1 }], ['rally', 90, 1, { smooth: true }], ['rally', 90, 1, { aids: 'none' }], ['sports', 90, 1], ['sports', 90, -1, { late: false }], ['sedan', 90, 1], ['limo', 90, 1], ['suv', 90, 1]];
  for (const [id, kmh, way, o] of tries) { const { most, long } = await run(id, kmh, way, o); t.diagnostic(`${id} ${kmh} km/h ${JSON.stringify(o ?? {})}: ${most.toFixed(0)} degrees at most, sliding for ${long.toFixed(1)} s`); assert.ok(most > 15 && (most < 88 || o?.late === false), 'spins although it is caught, or does not slide'); assert.ok(long > 0.4); }
  const { most } = await run('rally', 90, 1, { pull: 2.5, late: false }); t.diagnostic(`lever held on: ${most.toFixed(0)} degrees`); assert.ok(most > 35);
});

test('manual gears, neutral, reverse and engine braking', async t => {
  const s = await make('sedan', { manual: true });
  assert.equal(s.stats().gear, 1);
  go(s, { gas: 1 }, 4); const limited = look(s).v; assert.equal(s.stats().gear, 1); assert.ok(s.stats().rpm > 6000 && s.stats().rpm < 7300);
  s.shift(1); go(s, { gas: 1 }, 3); assert.equal(s.stats().gear, 2); assert.ok(look(s).v > limited + 3);
  const from = look(s).v; go(s, {}, 1); const inGear = from - look(s).v;
  s.shift(-1); go(s, {}, 0.1); assert.equal(s.stats().gear, 2, 'refuses a gear that would destroy the engine');
  t.diagnostic(`first gear ends at ${(limited * 3.6).toFixed(0)} km/h; off the gas in second it loses ${(inGear * 3.6).toFixed(1)} km/h in a second`);
  assert.ok(inGear > 0.5);
  go(s, { brake: 1 }, 4); for (const want of [1, 0, -1]) { s.shift(-1); go(s, { brake: 1 }, 0.4); assert.equal(s.stats().gear, want); }
  go(s, { gas: 1 }, 2); assert.ok(look(s).ahead < -3); whole(s);
  const auto = await make('hatch'); go(auto, { brake: 1 }, 2); assert.ok(auto.stats().gear === -1 && look(auto).ahead < -2); go(auto, { gas: 1 }, 3); assert.ok(look(auto).ahead > 3);
});

test('a jump off the ramp at 60 km/h: the springs take the landing and the car drives on', async t => {
  for (const id of ALL) {
    const s = await make(id, { speed: 60, extra: { ramps: [{ x: 15, y: 0, length: 6, halfWidth: 2.5, height: 0.8, yaw: 0 }] } }); let air = 0, press = 0, roll = 0;
    go(s, { gas: 0.2 }, 3.5, q => { air += +(q.wheels.every(w => w.load < 1)) * 0.02; press = Math.max(press, ...q.wheels.map(w => w.pressed)); roll = Math.max(roll, Math.abs(q.roll)); });
    t.diagnostic(`${id}: ${air.toFixed(2)} s in the air, springs pressed in up to ${(press * 1000).toFixed(0)} mm`);
    assert.ok(air > 0.2 && press > 0.04 && roll < 20); assert.ok(s.parts().every((p, i) => p === 0 || !/^wheel/.test(car.parts[i].id)), 'wheels stay on'); go(s, { gas: 0.4 }, 1); assert.ok(look(s).ahead > 8);
  }
});

test('stable at 200 km/h, and the same car whatever the picture rate', async () => {
  for (const id of ['sedan', 'sports', 'suv']) { const s = await make(id, { speed: 200 }), y = look(s).y; go(s, { gas: 0.6 }, 4); assert.ok(Math.abs(look(s).y - y) < 1.5 && look(s).off < 2, id); whole(s); }
  const a = await make('hatch', { speed: 70 }), b = await make('hatch', { speed: 70 });
  for (const s of [a, b]) s.controls({ ...NO_INPUT, gas: 0.5, steer: 0.7 });
  for (let k = 0; k < 60; k++) a.step(33 + (k % 2)); b.step(2010);
  assert.deepEqual(a.positions(), b.positions());
});

test('a crash into the front corner bends the steering and suspension, so the front wheels no longer point ahead', async t => {
  const hit = async (y: number) => {
    const s = await make('sedan', { speed: 45, extra: { boxes: [{ x: 18, y, halfX: 0.5, halfY: 1, height: 1.5, yaw: 0 }] } });
    go(s, {}, 1.6); go(s, { brake: 1 }, 1.2);
    const f = s.forces(); return { s, toe: [0, 1].map(k => f[16 + k * 20 + 6] * f[12] + f[16 + k * 20 + 7] * f[13]), health: s.stats().engine };
  };
  const { s, toe, health } = await hit(1.45);
  t.diagnostic(`front wheels point ${toe.map(v => (Math.asin(v) * deg).toFixed(1)).join(' and ')} degrees aside, engine ${(health * 100).toFixed(0)}%`);
  assert.ok(Math.max(...toe.map(Math.abs)) > 0.03 || s.parts().some((p, i) => p > 0 && /^wheel/.test(car.parts[i].id)));
});

test('the park: every vehicle drives every sort of road, and the highway also in rain and snow', async t => {
  const park = PRESETS.find(p => p.park)!, at = (v: string, id: string) => carFor(v).nodes.findIndex(n => n.id === id);
  const start = (vehicle: string, place?: ReturnType<typeof nearestRoad>) => Sim.create(carFor(vehicle), park, 0, DT, false, place, undefined, { vehicle, aids: 'all', manual: false });
  await start('sedan');
  const land = parkLand()!;
  const run = async (id: string, name: string, from: number, to: number, kmh: number, weather = 0) => {
    const r = land.roads.find(q => q.name === name)!, i = Math.round(from / 2) * 3, p = r.points;
    const s = await start(id, nearestRoad(land, p[i], p[i + 1], Math.atan2(p[i + 4] - p[i + 1], p[i + 3] - p[i])));
    s.ground(weather); const w = follow(s, land, r, at(id, carFor(id).frame.front), at(id, carFor(id).frame.back), from, to, kmh);
    t.diagnostic(`${id}, ${name}, weather ${weather}: up to ${w.top.toFixed(0)} km/h, off the road by ${Math.max(0, w.off).toFixed(1)} m`);
    assert.ok(w.arrived && w.off < 1.5 && w.broken === 0 && w.impact < 0, `${id} on ${name}: ${JSON.stringify(w)}`);
  };
  for (const id of ALL) for (const [name, from, to, kmh] of [['Highway', 0, 800, 130], ['Summit road', 1500, 1900, 60], ['South ridge road', 100, 450, 50], ['Fox track', 100, 350, 35]] as const) await run(id, name, from, to, kmh);
  await run('sedan', 'Highway', 0, 500, 90, 1); await run('suv', 'Highway', 0, 500, 60, 7);
});

test('dune buggy and Le Mans car: full lock and full gas is one even bend, without swinging to and fro', async t => {
  for (const [vehicle, speed] of [['buggy', 50], ['buggy', 80], ['buggy', 110], ['proto', 50], ['proto', 80]] as const) {
    const s = await make(vehicle, { speed }), yaw: number[] = [];
    go(s, { steer: 1, gas: 1 }, 8, q => yaw.push(q.yaw * deg));
    let sum = 0; const from = 175, n = yaw.length - 26 - from;
    for (let i = from; i < from + n; i++) { const near = yaw.slice(i - 25, i + 26); sum += (yaw[i] - near.reduce((a, b) => a + b) / near.length) ** 2; }
    const swing = Math.sqrt(2 * sum / n);
    t.diagnostic(`${vehicle} from ${speed} km/h: turning speed swings by ±${swing.toFixed(1)} deg/s`);
    assert.ok(swing < 3); // the buggy swung by 6 to 7
  }
});
