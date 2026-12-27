// The race track: that it can be driven, that its barriers hold, and that the clock tells the truth.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KIND, BUILD } from './which.ts';
import { bends, Laps, lapTime, TRACK_HALF } from '../../web/src/circuit.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { groundAt } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, type Place } from '../../web/src/sim.ts';
import type { Setup } from '../../web/src/vehicles.ts';

const car = carOf(KIND, BUILD), track = PRESETS.find(p => p.race)!, setup: Setup = { vehicle: KIND, aids: 'all', manual: false }, HEAVY = ['truck', 'tank', 'bus', 'firetruck'].includes(KIND), at = (id: string) => car.nodes.findIndex(n => n.id === id) * 3, front = at(car.frame.front), back = at(car.frame.back);
const start = (place?: Place, speed = 0) => Sim.create(car, track, speed, DT, false, place, undefined, setup);
await start(); const land = parkLand(true)!, p = land.roads[0].points, n = p.length / 3 - 1, wrap = (i: number) => ((i % n) + n) % n;
const spot = (i: number, off = 0): Place => { const a = wrap(i - 1) * 3, b = wrap(i + 1) * 3, way = Math.atan2(p[b + 1] - p[a + 1], p[b] - p[a]); return { x: p[wrap(i) * 3] - off * Math.sin(way), y: p[wrap(i) * 3 + 1] + off * Math.cos(way), heading: way }; };
const where = (s: Sim) => { const q = s.positions(), hx = q[front] - q[back], hy = q[front + 1] - q[back + 1]; return { x: (q[front] + q[back]) / 2, y: (q[front + 1] + q[back + 1]) / 2, h: Math.atan2(hy, hx) }; };

test('the track is wide, smooth, asphalt all the way, and no tree or barrier stands on it', () => {
  assert.ok(n * 2 > 3000 && land.roads.length === 1);
  let bump = 0; for (let i = 0; i < n; i++) for (const off of [-TRACK_HALF + 0.7, 0, TRACK_HALF - 0.7]) {
    const { x, y } = spot(i, off), g = groundAt(land.height, x, y); bump = Math.max(bump, Math.abs(g[0] - p[i * 3 + 2]));
    assert.ok(land.firm[Math.round((y + 2048) / 2) * 2049 + Math.round((x + 2048) / 2)] > 160, 'asphalt');
  }
  assert.ok(bump < 0.3, `level across, was ${bump}`);
  const middle = (x: number, y: number) => { let d = 1e9; for (let i = 0; i < n; i++) d = Math.min(d, Math.hypot(p[i * 3] - x, p[i * 3 + 1] - y)); return d; };
  for (const w of land.walls) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]]) { const c = Math.cos(w.yaw), s = Math.sin(w.yaw), x = w.x + a * w.halfX * c - b * w.halfY * s, y = w.y + a * w.halfX * s + b * w.halfY * c; assert.ok(middle(x, y) > TRACK_HALF + 2.5, `${w.kind} ${middle(x, y).toFixed(1)} m from the middle`); }
});

test('the clock counts whole laps only, and not those that leave the track', () => {
  const lap = (l: Laps, t: number, v: number, off = (_: number) => 0, way = 1) => { for (let i = 0; i < n; i++) { const q = spot(way * i + 1, off(i)); l.update(q.x, q.y, t += 2 / v); } return t; };
  const l = new Laps(land.roads[0]), q = spot(-5); l.update(q.x, q.y, 0);
  let t = 0; for (let i = -4; i < 0; i++) { const c = spot(i); l.update(c.x, c.y, t += 0.1); } assert.equal(l.times.lap, 0);
  t = lap(l, t, 40); assert.equal(l.times.lap, 2); assert.ok(Math.abs(l.times.last! - n * 2 / 40) < 0.05, `${l.times.last}`); assert.equal(l.best!.time, l.times.last);
  t = lap(l, t, 50, i => (i > 200 && i < 220 ? 9 : 0)); assert.ok(l.times.lastCut); assert.ok(l.times.best! > l.times.last!, 'short cut');
  t = lap(l, t, 50); assert.ok(!l.times.lastCut && l.times.best === l.times.last); const best = l.times.best;
  for (let i = 0; i < 60; i++) { const c = spot(-i); l.update(c.x, c.y, t += 0.1); } assert.ok(l.times.wrong); assert.equal(l.times.lap, 0);
  for (let i = -60; i < 40; i++) { const c = spot(i); l.update(c.x, c.y, t += 0.001); } assert.equal(l.times.lap, 1); assert.equal(l.times.best, best, 'back and forth over the line is no lap');
  assert.equal(lapTime(83.456), '1:23.456'); assert.equal(lapTime(59.9996), '1:00.000'); assert.equal(lapTime(undefined), '–');
});

test('a whole lap can be driven without leaving the track or bending anything', { skip: KIND === 'tank' }, async t => {
  const s = await start(), laps = new Laps(land.roads[0]), k = bends(p, 3, 5), grip = HEAVY ? 3.2 : 6.5, slow = HEAVY ? 2.5 : 5, most = HEAVY ? 24 : 45; let i = 0, off = 0, top = 0;
  const limit = Float32Array.from(k, v => Math.min(most, Math.sqrt(grip / Math.max(1e-4, Math.abs(v))))); for (let r = 0; r < 2; r++) for (let q = n - 1; q >= 0; q--) limit[q] = Math.min(limit[q], Math.sqrt(limit[wrap(q + 1)] ** 2 + 2 * slow * 2));
  for (let step = 0; step < 20000 && laps.times.lap < 2; step++) {
    const c = where(s), v = Math.hypot(s.of(0).vx, s.of(0).vy); let best = 1e9, near = i; for (let q = i - 3; q < i + 12; q++) { const o = wrap(q) * 3, d = Math.hypot(p[o] - c.x, p[o + 1] - c.y); if (d < best) { best = d; near = q; } } if (!step) for (let q = 0; q < n; q++) { const d = Math.hypot(p[q * 3] - c.x, p[q * 3 + 1] - c.y); if (d < best) { best = d; near = q; } }
    i = near; if (step > 400) off = Math.max(off, best); top = Math.max(top, v);
    const o = wrap(i + Math.round((HEAVY ? 13 + v * 0.6 : 5 + v * 0.45) / 2)) * 3, a = Math.atan2(p[o + 1] - c.y, p[o] - c.x) - c.h, turn = Math.atan2(Math.sin(a), Math.cos(a)), want = limit[wrap(i + 2)];
    s.controls({ ...NO_INPUT, steer: Math.max(-1, Math.min(1, turn * (HEAVY ? 1.8 : 3.2))), gas: v < want ? 1 : 0, brake: v > want + 0.7 ? Math.min(1, (v - want) / 3) : 0 }); s.step(40);
    laps.update(c.x, c.y, s.stats(undefined, undefined, false).time);
  }
  const l = laps.times; t.diagnostic(`lap ${lapTime(l.last)}, up to ${(top * 3.6).toFixed(0)} km/h and ${off.toFixed(1)} m from the middle`);
  assert.equal(l.lap, 2); assert.ok(!l.lastCut && l.best === l.last && off < TRACK_HALF); assert.ok(s.parts().every(v => v === 0) && s.stats().dent < 0.03, 'nothing bent');
});

test('a barrier stops a fast car, and the gravel slows one down', { skip: KIND === 'tank' }, async t => {
  const w = land.walls.find(w => w.kind === 'block' && !w.pit && !w.mark && Math.abs(w.x) < 150 && w.y > 300)!, s = await start({ x: w.x - 30, y: w.y - 6.5, heading: 0.24 }, 110); s.step(4000);
  const c = where(s); assert.ok(s.stats().impactTime > 0, 'hits it'); assert.ok(c.y < w.y - 0.5, `stays on this side: ${(w.y - c.y).toFixed(2)} m`); assert.ok(s.positions().every(Number.isFinite));
  const coast = async (off: number) => { let i = 0; const k = bends(p, 3, 8); for (let q = 0; q < n; q++) if (k[q] < k[i]) i = q; const s = await start(spot(i, off), 40); s.step(3000); return Math.hypot(s.of(0).vx, s.of(0).vy) * 3.6; };
  const road = await coast(0), gravel = await coast(TRACK_HALF + 6.6); t.diagnostic(`from 40 km/h in 1.5 s to ${road.toFixed(1)} on the asphalt, ${gravel.toFixed(1)} in the gravel`); assert.ok(gravel < road - 8);
});

test('the park is still the park after a visit to the track', async () => {
  const park = PRESETS.find(p => p.id === 'park')!, a = await Sim.create(car, park, 0, DT, false, undefined, undefined, setup); a.step(500); const was = a.positions(); await start(); const b = await Sim.create(car, park, 0, DT, false, undefined, undefined, setup); b.step(500);
  assert.deepEqual(b.positions(), was); assert.equal(b.carCount, 2); assert.equal((await start()).carCount, 1);
});
