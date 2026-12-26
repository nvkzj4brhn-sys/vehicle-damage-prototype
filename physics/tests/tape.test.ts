// The recording behind the replay.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY, BUILD, KIND, TRUCK } from './which.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, Sim } from '../../web/src/sim.ts';
import { Skin } from '../../web/src/skin.ts';
import { LENGTH, Tape } from '../../web/src/tape.ts';
import type { Snapshot } from '../../web/src/worker.ts';

const car = carOf(KIND, BUILD);
const shot = (s: Sim): Snapshot => { const pos = s.positions(), strain = s.strain(); return { type: 'snapshot', run: 1, at: 0, pos, strain, stats: s.stats(pos, strain), parts: [s.parts()], asleep: [s.asleep(0)], spin: s.spins(), rate: 1, load: 0, behind: false, build: 'fine', vehicles: [KIND], slots: [], impacts: s.impacts() }; };
const record = async (preset: string, kmh: number, seconds: number, drive = false, every = 8) => {
  const p = PRESETS.find(p => p.id === preset)!, s = await Sim.create(car, p, kmh), tape = new Tape(), all: Snapshot[] = []; let dent = 0;
  for (let k = 0; k < seconds / DT; k += every) { s.step(every); const q = shot(s); dent = Math.max(dent, q.stats.dent); all.push(q); tape.add(q, drive, [dent, 0], 0); }
  return { tape, all, p };
};
const apart = (a: Float32Array, b: Float32Array) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

test('the replay shows the crash as it was, also between the recorded moments', async t => {
  const { tape, all } = await record('wall', 64, 0.6, false, 2); // a look every ms, of which only some are kept
  assert.ok(tape.frames.length < all.length * 0.7, 'most are left out');
  let worst = 0; for (const s of all) { if (s.stats.time - all[0].stats.time > tape.end) break; const m = tape.at(s.stats.time - all[0].stats.time); worst = Math.max(worst, apart(m.s.pos, s.pos)); assert.ok(Math.abs(m.s.stats.time - s.stats.time) < 1e-6); }
  t.diagnostic(`${tape.frames.length} of ${all.length} kept; no point is off by more than ${(worst * 1000).toFixed(1)} mm`);
  assert.ok(worst < (KIND === 'buggy' ? 0.03 : KIND === 'proto' ? 0.02 : 0.015), `${worst}`); // the worst is within the 8 ms of the first contact, before it records more closely; mostly it is below 5 mm
  const hit = all.find(s => s.stats.dent > 0.03)!.stats.time - all[0].stats.time; assert.equal(tape.hits.length, 1); assert.ok(Math.abs(tape.hits[0] - hit) < 0.05);
});

test('a drive keeps its last seconds, and a wreck that stands still is not recorded over', () => {
  const base = { impacts: new Float64Array(32), pos: new Float32Array(3), strain: new Float32Array(1), spin: [0, 0, 0, 0], asleep: [false], slots: [], parts: [[]] };
  const at = (time: number, vx: number, plastic = 0) => ({ ...base, stats: { time, vx, vy: 0, plastic, fracture: 0, dent: 0 } }) as unknown as Snapshot;
  const tape = new Tape(); let n = 0;
  for (; n < 40 * 125; n++) tape.add(at(n * 0.008, 20), true, [0, 0], 1);
  assert.ok(Math.abs(tape.length - LENGTH.drive) < 0.02);
  for (const end = n + 60 * 125; n < end; n++) tape.add(at(n * 0.008, 0), true, [0.4, 0], 0); // a minute of looking at it
  assert.equal(tape.hits.length, 1); assert.ok(tape.end - tape.hits[0] < 2.2, 'the hit is still there');
  const stop = tape.end; tape.add(at(n * 0.008, 5), true, [0.4, 0], 1); tape.add(at(n * 0.008 + 0.008, 5), true, [0.4, 0], 1);
  assert.ok(tape.end - stop < 0.03, 'the pause is left out'); assert.equal(tape.frames.at(-2)!.cut, true);
  tape.clear(); assert.equal(tape.length, 0);
});

test('windows break at the same moment in the replay, and are whole again before it', { skip: KIND === 'buggy' && 'has no windows' }, async () => {
  const { tape, p } = await record('wall', TRUCK ? 90 : 100, 0.5), skin = new Skin(car, BODY); skin.setObstacles(p);
  const glass = () => skin.meshes.filter(m => m.kind === 'glass').map(m => m.damage), show = (t: number) => { const { s } = tape.at(t); skin.clock = s.stats.time; skin.update(s.pos, s.strain, true); return glass(); };
  assert.ok(show(0).every(v => !v)); const live: number[][] = []; for (let t = 0; t <= tape.end; t += 1 / 120) live.push(show(t));
  assert.ok(live.at(-1)!.some(v => v), 'some break');
  skin.replay = true; skin.rewind(); assert.ok(show(0).every(v => !v), 'whole again');
  live.forEach((v, k) => assert.deepEqual(show(k / 120), v));
  for (const k of [40, 3, 55, 20]) { skin.rewind(); assert.deepEqual(show(k / 120), live[k]); }
});

test('jumping to a moment gives the same shape as playing up to it, also on the roof', async t => {
  const { tape, p } = await record('roll', 40, 3), a = new Skin(car, BODY), b = new Skin(car, BODY); for (const s of [a, b]) s.setObstacles(p);
  let worst = 0; for (let k = 0; k <= 180; k++) {
    const { s } = tape.at(k / 60); a.update(s.pos, s.strain); if (k % 15) continue;
    b.rewind(); b.update(s.pos, s.strain); a.meshes.forEach((m, i) => { for (let q = 0; q < m.pos.length; q++) worst = Math.max(worst, Math.abs(m.pos[q] - b.meshes[i].pos[q])); });
  }
  t.diagnostic(`at most ${(worst * 1000).toFixed(1)} mm apart`); assert.ok(worst < 0.03);
});
