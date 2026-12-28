// The off-road map: every trail has a clear start, its fine ground meets the wide one without a step, the signs are solid, the clock counts, and cars get as far as the signs promise.
import assert from 'node:assert/strict';
import test from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { groundAt } from '../../web/src/land.ts';
import { PLACES, TRIALS } from '../../web/src/offroad.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim } from '../../web/src/sim.ts';
import { along, Trails } from '../../web/src/trails.ts';
import type { Upgrades } from '../../web/src/upgrades.ts';

const preset = { ...PRESETS.find(p => p.id === 'offroad')!, other: undefined }; await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(3)!, height = (x: number, y: number) => groundAt(land.height, x, y)[0];
const CRAWLER: Upgrades = { engine: 'cams', range: 'four', diff: 'locked', tires: 'rough', tireSize: 130, kit: 'portal', tail: 20, barF: 50, barR: 50 }; // as in the garage
const DESERT: Upgrades = { engine: 'cams', gearbox: 'quick', diff: 'sport', tires: 'rough', tireSize: 120, kit: 'travel', damping: 120 };

test('the trails, and a long road, each with a start place on firm, level ground that nothing stands on', () => {
  assert.equal(TRIALS.length, 21); assert.equal(new Set(PLACES.map(p => p.id)).size, 22);
  for (const p of PLACES) {
    for (const w of land.walls) { const dx = p.x - w.x, dy = p.y - w.y, a = dx * Math.cos(w.yaw) + dy * Math.sin(w.yaw), b = -dx * Math.sin(w.yaw) + dy * Math.cos(w.yaw); assert.ok(Math.abs(a) > w.halfX + 1.5 || Math.abs(b) > w.halfY + 1.5, `a sign at the start of ${p.id}`); }
    const c = Math.cos(p.heading), s = Math.sin(p.heading), z = [[2, 1], [2, -1], [-2, 1], [-2, -1]].map(([f, l]) => height(p.x + f * c - l * s, p.y + f * s + l * c)); assert.ok(Math.max(...z) - Math.min(...z) < 1.4, `${p.id} starts on a slope`);
  }
});
test('the fine ground meets the wide one without a step', t => {
  let most = 0; const step = (x: number, y: number, dx: number, dy: number) => { const h = (k: number) => height(x + dx * k, y + dy * k); most = Math.max(most, Math.abs(h(0.03) - h(-0.03)) - Math.abs(h(0.09) - h(0.03))); }; // beyond the slope that is there anyway
  for (const p of land.patches!) { const w = (p.along - 1) * p.cell, d = (p.across - 1) * p.cell; for (let u = 1; u < w; u += 1.7) for (const [y, o] of [[p.low, 1], [p.low + d, -1]]) step(p.left + u, y, 0, o); for (let u = 1; u < d; u += 1.7) for (const [x, o] of [[p.left, 1], [p.left + w, -1]]) step(x, p.low + u, o, 0); }
  t.diagnostic(`at most ${(most * 100).toFixed(1)} cm`); assert.ok(most < 0.05);
});
test('the clock starts and stops at the lines, and remembers the best', () => {
  const hill = TRIALS.find(t => t.id === 'hill2')!, [[x, y0], [, y1]] = hill.way, c = new Trails(), drive = (from: number, to: number, side = 0) => { let new_ = false; for (let k = 0; from + k * 0.5 <= to; k++) new_ = c.update(x + side, from + k * 0.5, 50 + k * 0.1, k * 0.1, 'suv') || new_; return new_; };
  assert.ok(!drive(y0 - 8, y0 - 1)); assert.equal(c.run, undefined); assert.ok(!drive(y0 - 8, y0 + 40)); assert.equal(c.run!.state, 'on'); assert.ok(c.run!.high > 7);
  assert.equal(c.near(x, y0 + 40), hill); for (let k = 0; k < 40 && c.run!.state === 'on'; k++) c.update(x + k, y0 + 40, 58, 20, 'suv'); assert.equal(c.run!.state, 'over'); assert.ok(c.best('suv', hill).high! > 7); assert.equal(c.best('suv', hill).time, undefined);
  c.reset(); assert.ok(drive(y0 - 8, y1 + 2)); assert.equal(c.run!.state, 'done'); const time = c.best('suv', hill).time!; assert.ok(Math.abs(time - (y1 - y0) / 5) < 0.3, String(time)); assert.equal(c.best('sedan', hill).time, undefined);
  const again = new Trails(); again.restore(JSON.parse(JSON.stringify(c.bests))); assert.equal(again.best('suv', hill).time, time); again.restore({ 'suv hill1': { time: 'x' }, y: null }); assert.deepEqual(again.best('suv', TRIALS[0]), {});
  assert.ok(Math.abs(along(TRIALS.find(t => t.id === 'dunes')!, -355, 65).s - Math.hypot(143, 95)) < 0.1);
});
/** A driver who follows the trail with just the pedal it takes. */
async function drive(vehicle: string, id: string, kmh: number, secs: number, more: Upgrades = {}) {
  const trail = TRIALS.find(t => t.id === id)!; let way: number[][] = [];
  for (let i = 0; i + 1 < trail.way.length; i++) { const [ax, ay] = trail.way[i], [bx, by] = trail.way[i + 1], n = Math.ceil(Math.hypot(bx - ax, by - ay)); for (let k = 0; k < n; k++) way.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]); }
  way.push(trail.way.at(-1)!); for (let r = 0; r < 8; r++) way = way.map((p, i) => (i && i < way.length - 1 ? [0, 1].map(c => (way[i - 1][c] + 2 * p[c] + way[i + 1][c]) / 4) : p));
  const at0 = PLACES.find(p => p.id === id)!, sim = await Sim.create(carOf(vehicle, 'fine'), preset, 0, DT, false, { x: at0.x, y: at0.y, heading: at0.heading }, undefined, { vehicle, aids: 'all', manual: false, more } as never), foot = sim.heightOf(0);
  let at = 0, high = 0, still = 0, time = 0, push = 0; for (; time < secs && at < way.length - 3 && still < 4; time += 0.01) {
    const w = sim.of(0), a = Math.atan2(w.hy, w.hx), v = w.vx * Math.cos(a) + w.vy * Math.sin(a); let best = 1e9; for (let i = at; i < Math.min(at + 8, way.length); i++) { const d = Math.hypot(way[i][0] - w.x, way[i][1] - w.y); if (d < best) { best = d; at = i; } }
    const g = way[Math.min(way.length - 1, at + 6)], e = Math.atan2(g[1] - w.y, g[0] - w.x) - a, short = kmh / 3.6 - v; push = v < 0.3 && time > 2 ? Math.min(1, push + 0.004) : Math.max(0, push - 0.002);
    sim.controls({ ...NO_INPUT, gas: short > 0 ? Math.min(1, 0.15 + short * 0.35 + push) : 0, brake: short < -1 ? Math.min(1, -short * 0.2) : 0, steer: Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(e), Math.cos(e)))), low: more.range && kmh < 20 ? 1 : 0 }); sim.step(20); high = Math.max(high, sim.heightOf(0) - foot); still = Math.abs(v) < 0.15 ? still + 0.01 : 0;
  }
  const s = sim.stats(); return { done: at >= way.length - 3, part: at / (way.length - 1), high, time, dent: s.dent, broken: s.brokenBeams, engine: s.engine };
}
const part = process.env.PART; // so that slow drives can run beside each other
for (const [vehicle, id, kmh, secs, more, want] of [
  ['suv', 'hill1', 45, 25, , 'done'], ['suv', 'pebble', 10, 70, , 'done'], ['suv', 'stairs', 10, 70, , 'done'], ['suv', 'mud', 14, 50, , 'done'], ['suv', 'ford', 20, 50, , 'done'],
  ['suv', 'hammer', 9, 95, CRAWLER, 'done'], ['suv', 'hammer', 9, 60, , 'not'], ['rally', 'hill5', 90, 25, DESERT, 'done'], ['suv', 'wall', 45, 30, , 'not'], ['sedan', 'hill4', 45, 20, , 'not'],
] as [string, string, number, number, Upgrades | undefined, string][]) test(`${vehicle}${more ? `, set up ${more.range ? 'as a rock crawler' : 'for the desert'}` : ''}: ${id} ${want === 'done' ? 'can be done without damage' : 'is too much'}`, { skip: part && part !== id }, async t => {
  const r = await drive(vehicle, id, kmh, secs, more); t.diagnostic(`${Math.round(r.part * 100)} % in ${r.time.toFixed(0)} s, ${r.high.toFixed(1)} m up, dent ${(r.dent * 100).toFixed(0)} cm`);
  assert.equal(r.done, want === 'done'); if (r.done) { assert.ok(r.dent < 0.05, `dent ${r.dent}`); assert.ok(r.engine > 0.95, 'the engine is fine'); }
});
test('the signs are solid', { skip: part && part !== 'signs' }, async t => {
  const w = land.walls[0], a = w.yaw + (w.halfX < w.halfY ? 0 : Math.PI / 2), sim = await Sim.create(carOf('sedan', 'basic'), preset, 0, DT, false, { x: w.x - 9 * Math.cos(a), y: w.y - 9 * Math.sin(a), heading: a }, undefined, { vehicle: 'sedan', aids: 'all', manual: false } as never);
  for (let k = 0; k < 400; k++) { sim.controls({ ...NO_INPUT, gas: 1 }); sim.step(20); } const s = sim.stats(), at = sim.of(0); t.diagnostic(`dent ${(s.dent * 100).toFixed(0)} cm`); assert.ok(s.dent > 0.03); assert.ok((at.x - w.x) * Math.cos(a) + (at.y - w.y) * Math.sin(a) < -0.5, 'it stopped in front of it');
});
