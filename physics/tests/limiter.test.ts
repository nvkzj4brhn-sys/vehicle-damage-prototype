// The gas pedal that keeps to the speed limit: what a tap and two taps do, and how well a car holds the speed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GasPedal, Limiter } from '../../web/src/limiter.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, type CarFile, type Place } from '../../web/src/sim.ts';

const mine: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));

test('two taps and hold is full power, one tap goes back to the limit, holding changes nothing', () => {
  const p = new GasPedal(); let now = 0; const wait = (ms: number) => { let back = false; for (let k = 0; k < ms; k += 16) { now += 16; back = p.tick(now) || back; } return back; };
  p.press(true, now); wait(3000); assert.equal(p.full, false); p.press(false, now); wait(1000); assert.equal(p.full, false, 'a long press');
  p.press(true, now); wait(80); p.press(false, now); wait(120); p.press(true, now); assert.equal(p.full, true, 'at the second press already'); wait(2000); assert.equal(p.full, true); p.press(false, now); wait(1000);
  p.press(true, now); wait(1500); p.press(false, now); wait(800); assert.equal(p.full, true, 'stays until it is tapped');
  p.press(true, now); wait(80); p.press(false, now); assert.equal(p.full, true); assert.equal(wait(600), true, 'says so'); assert.equal(p.full, false);
  p.press(true, now); wait(80); p.press(false, now); wait(100); p.press(true, now); wait(80); p.press(false, now); wait(800); assert.equal(p.full, true, 'two taps without holding');
  p.press(true, now); wait(80); p.drop(); wait(600); assert.equal(p.full, true, 'losing the keys is no tap');
});

test('the car goes up to the posted speed, stays there uphill and downhill, and slows down where less is posted', async t => {
  const preset = PRESETS.find(p => p.park && !p.city)!; await Sim.create(mine, preset, 0); const land = parkLand()!;
  // The steepest straight stretch of the highway.
  const P = land.roads[0].points; let best = 0, at = 0; for (let i = 60; i < P.length / 3 - 320; i += 5) { const a = i * 3, b = (i + 150) * 3, l = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]), rise = Math.abs(P[b + 2] - P[a + 2]) / l; if (l > 290 && rise > best) { best = rise; at = i; } }
  const place = (i: number, d: number): Place => { const a = i * 3, b = (i + d) * 3, l = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]), hx = (P[b] - P[a]) / l, hy = (P[b + 1] - P[a + 1]) / l; return { x: P[a] + 6 * hy, y: P[a + 1] - 6 * hx, heading: Math.atan2(hy, hx) }; };
  for (const [name, i, d] of [['one way', at, 1], ['the other way', at + 150, -1]] as const) {
    const sim = await Sim.create(mine, preset, 40, DT, false, place(i, d)), limiter = new Limiter(); let most = 0, least = 1e9, late = 0, j = i, hard = 0, was = 0;
    for (const [posted, seconds] of [[60, 9], [40, 7]]) { most = 0; least = 1e9; late = 0;
      for (let k = 0; k < seconds * 100; k++) {
        const s = sim.of(0), l = Math.hypot(s.hx, s.hy) || 1, v = (s.vx * s.hx + s.vy * s.hy) / l * 3.6;
        const far = (j: number) => Math.hypot(place(j, d).x - s.x, place(j, d).y - s.y); while (j > 20 && j < P.length / 3 - 20 && far(j + d) < far(j)) j += d;
        const q = place(j + d * 7, d), off = Math.atan2(q.y - s.y, q.x - s.x) - Math.atan2(s.hy, s.hx), turn = Math.atan2(Math.sin(off), Math.cos(off));
        const c = limiter.hold({ ...NO_INPUT, gas: 1, boost: 1, steer: Math.max(-1, Math.min(1, turn * 2)) }, posted, v, 0.01); sim.controls(c); sim.step(20); if (k % 50 === 0) { if (k > 50) hard = Math.max(hard, (was - v) / 1.8); was = v; } if (v > posted + 3) late = k / 100;
        if (k > seconds * 100 - 250) { most = Math.max(most, v); least = Math.min(least, v); }
      }
      t.diagnostic(`${(best * 100).toFixed(0)} % slope ${name}, ${posted} posted: ${least.toFixed(1)} to ${most.toFixed(1)} km/h; over it by 3 until ${late.toFixed(1)} s, slows by ${hard.toFixed(1)} m/s2 at most`);
      assert.ok(most < posted + 3.5 && least > posted - 4, `${least.toFixed(1)} to ${most.toFixed(1)}`); assert.ok(late < 5 && hard < 6);
    }
  }
});

test('without a posted limit, or with the brake down, the pedals do what they always did', () => {
  const l = new Limiter(), gas = { ...NO_INPUT, gas: 1 }; assert.equal(l.hold(gas, 0, 200, 0.01), gas); const brake = { ...gas, brake: 1 }; assert.equal(l.hold(brake, 50, 90, 0.01), brake);
  for (let k = 0; k < 300; k++) l.hold(gas, 50, 90 - k * 0.1, 0.01); const c = l.hold(gas, 50, 60, 0.01); assert.ok(c.gas === 0 && c.brake! > 0); assert.ok(l.hold(gas, 0, 60, 0.01).gas === 0, 'beside the road the last one still counts');
});
