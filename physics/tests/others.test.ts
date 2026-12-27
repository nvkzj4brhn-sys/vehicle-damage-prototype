// The engines of other cars, see web/src/others.ts: which are heard, how loud, from where and at which pitch.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AT_ONCE, Guess, Others, boxOf, type Ear, type Heard, type Motor } from '../../web/src/others.ts';

const DT = 1 / 60, EAR: Ear = { x: 0, y: 0, z: 1.5, rx: 0, ry: -1 }; // looks along x
const car = (key: string, x: number, y: number, more: Partial<Motor> = {}): Motor => ({ key, vehicle: 'sedan', x, y, z: 0.6, hx: 1, hy: 0, red: false, off: false, ...more });
/** Cars that drive as `at` says, for `seconds`: what is heard in every picture. */
function run(at: (t: number) => Motor[], seconds: number, ear: (t: number) => Ear = () => EAR) { const o = new Others(), all: Heard[][] = []; for (let k = 0; k * DT < seconds; k++) all.push(o.hear(at(k * DT), ear(k * DT), 5 + k * DT)); return all; }

test('a car that passes gets louder and quieter again, moves from side to side and drops in pitch', () => {
  const V = 25, all = run(t => [car('a', -100 + V * t, 4)], 8), at = (x: number) => all[Math.round((x + 100) / V / DT)][0];
  assert.equal(all[0].length, 0); assert.equal(at(95), undefined, 'out of hearing');
  assert.ok(at(-60).near < at(-20).near && at(-20).near < at(0).near && at(0).near > at(20).near && at(20).near > at(60).near); assert.ok(at(0).near > 0.5 && at(-60).near < 0.05);
  assert.ok(at(0).pan < -0.7, 'on the left side'); assert.ok(Math.abs(at(60).pan) < 0.1, 'far ahead: in the middle');
  assert.ok(Math.abs(at(-60).pitch - 343 / (343 - V)) < 0.01, `comes closer: ${at(-60).pitch}`); assert.ok(Math.abs(at(60).pitch - 343 / (343 + V)) < 0.01, `goes away: ${at(60).pitch}`);
  for (let k = 1; k < all.length; k++) if (all[k][0] && all[k - 1][0]) { assert.ok(Math.abs(all[k][0].near - all[k - 1][0].near) < 0.06, 'no jumps in loudness'); assert.ok(Math.abs(all[k][0].pan - all[k - 1][0].pan) < 0.25); }
  const beside = run(t => [car('a', V * t, 4)], 3, t => ({ ...EAR, x: V * t })).at(-1)![0]; assert.ok(Math.abs(beside.pitch - 1) < 0.002, 'side by side there is no change of pitch');
});

test('the engine follows the gears: it rises, drops when shifting up, stays within its limits, and idles when the car stands', () => {
  for (const v of ['sedan', 'hatch', 'suv', 'sports', 'truck', 'limo', 'bus', 'proto']) {
    const b = boxOf(v), g = new Guess(), most = isFinite(b.red) ? b.red : 0, seen = new Set<number>(), full = v === 'truck' || v === 'bus' ? 1.2 : 4; let speed = 0, drops = 0, before = 0, gas = 0;
    for (let t = 0; t < 14; t += DT) { speed = Math.min(full * 14, speed + full * DT); const { rpm } = g.step(v, speed, full, false, DT); gas = Math.max(gas, g.gas); assert.ok(rpm >= b.idle * 0.99 && rpm <= most * 1.001, `${v}: ${rpm}`); seen.add(g.gear); if (rpm < before - 1) drops++; before = rpm; }
    if (b.up.length > 1) assert.ok(seen.size >= 3 && drops > 0, `${v}: shifted into ${[...seen]}`); assert.ok(gas > 0.35, v);
    for (let t = 0; t < 10; t += DT) { speed = Math.max(0, speed - 7 * DT); g.step(v, speed, speed ? -7 : 0, true, DT); } assert.ok(Math.abs(g.rpm - b.idle) < 5, `${v} idles at ${g.rpm}`); assert.ok(g.gas < 0.02);
  }
  const g = new Guess(), gears: number[] = []; for (let t = 0; t < 20; t += DT) { g.step('sedan', 13.9 + 0.3 * Math.sin(t * 2), 0.6 * Math.cos(t * 2), false, DT); if (gears.at(-1) !== g.gear) gears.push(g.gear); } assert.ok(gears.length < 5, `at an even speed it does not hunt for a gear: ${gears}`);
});

test('only the nearest few, no engine that is off, and nobody takes turns', () => {
  const crowd = (t: number) => Array.from({ length: 30 }, (_, k) => car(`c${k}`, 6 + k * 3, 3, { off: k === 0 })), all = run(crowd, 1), last = all.at(-1)!;
  assert.equal(last.length, AT_ONCE); assert.ok(!last.some(h => h.key === 'c0')); assert.deepEqual(new Set(last.map(h => h.key)), new Set([1, 2, 3, 4, 5].map(k => `c${k}`)));
  const pair = run(t => Array.from({ length: 6 }, (_, k) => car(`c${k}`, 0, 10 + (k === 5 ? 0.4 * Math.sin(t * 9) : k * 0.02))), 4); let changes = 0; for (let k = 1; k < pair.length; k++) if (pair[k].map(h => h.key).sort().join() !== pair[k - 1].map(h => h.key).sort().join()) changes++;
  assert.ok(changes <= 2, `${changes} changes`);
});

test('no howl when a car is put somewhere else, the camera jumps, or the clock is turned back', () => {
  const sane = (all: Heard[][]) => { for (const list of all) for (const h of list) assert.ok(h.pitch > 0.85 && h.pitch < 1.18 && h.rpm <= boxOf(h.vehicle).red && Number.isFinite(h.near + h.pan + h.gas), JSON.stringify(h)); };
  sane(run(t => [car('a', (t > 1 ? 40 : -20) + 20 * t, 3)], 2)); sane(run(t => [car('a', 20 * t, 3)], 2, t => ({ ...EAR, x: t > 1 ? 30 : 0, y: t > 1 ? -20 : 0 })));
  const o = new Others(); for (const t of [1, 1.02, 1.04, 1.2, 1.22, 0.4, 0.42, 0.42, 0.6, 9, 9.02, 9.2, 9.4]) sane([o.hear([car('a', 20 * t - 10, 3)], EAR, t)]);
  const list = [car('a', 4, 3)], q = new Others(); for (let t = 0; t < 1; t += DT) q.hear(list, EAR, t); const held = q.hear(list, EAR, 1.01); assert.equal(q.hear([], EAR, 1.01), held, 'the clock stands: the same again');
});
