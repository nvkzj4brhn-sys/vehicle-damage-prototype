import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../../web/src/pace.ts';

const DT = 0.0005;
/** Plays `seconds` on a device that needs `cost` ms a step, with one freeze of `freeze` ms at the start. Returns the share of time played in the last second. */
function play(p: Pace, seconds: number, cost: number, rate = 1, freeze = 0) {
  let now = 0, last = 0, done = 0, from = 0, warned = 0;
  while (now < seconds * 1000) {
    now += Math.max(0, 8 - (now - last));
    const elapsed = Math.min(now - last, 100); last = now;
    const n = p.steps(elapsed, rate), ms = n * cost + freeze; freeze = 0;
    p.took(n, ms); now += ms;
    if (p.behind) warned++;
    if (now > seconds * 1000 - 1000) { from ||= now; done += n * DT; }
  }
  return { share: done / ((now - from) / 1000) / rate, warned };
}

test('one long freeze is soon forgotten', () => {
  for (const freeze of [100, 400, 2000, 20000]) for (const rate of [1, 0.25, 0.1]) {
    const p = new Pace(DT, 0.12);
    play(p, 1, 0.12, rate);
    play(p, freeze / 1000 + 1, 0.12, rate, freeze);
    const r = play(p, 2, 0.12);
    assert.ok(!p.behind && r.warned === 0 && r.share > 0.95 && p.stepMs < 0.15, `${freeze} ms at ${rate}: ${JSON.stringify(r)}, ${p.stepMs}`);
  }
});

test('a crash that is too much for the device shows the warning, and it goes away when the crash is over', () => {
  const p = new Pace(DT, 0.12);
  const slow = play(p, 3, 1.2);
  assert.ok(p.behind && slow.share < 0.6);
  play(p, 1.5, 0.12);
  assert.ok(!p.behind && play(p, 1.5, 0.12).share > 0.95);
});

test('a new run after a crash that was far too much plays at full speed', () => {
  const p = new Pace(DT, 0.12);
  play(p, 2, 5);
  play(p, 1.5, 0.12);
  const r = play(p, 2, 0.12);
  assert.ok(r.warned === 0 && r.share > 0.95);
});

test('a device that keeps up is never called too slow, and a very slow one always', () => {
  for (const cost of [0.05, 0.12, 0.3]) assert.equal(play(new Pace(DT, 0.12), 4, cost).warned, 0);
  for (const cost of [0.8, 3, 10]) { const p = new Pace(DT, 0.12); play(p, 4, cost); assert.ok(p.behind, `${cost}`); }
});
