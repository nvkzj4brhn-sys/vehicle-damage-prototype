// The crash test center: several cars at once, each with its own way, and what the plan foresees.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angle, apart, EXAMPLES, lookAhead, make, restore, shape, toPreset, type Item } from '../../web/src/center.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Sim } from '../../web/src/sim.ts';
import { trailersFor } from '../../web/src/structures.ts';
import { carFor, KIND, TRUCK } from './which.ts';

const base = PRESETS.find(p => p.center)!;
const run = async (items: Item[], seconds: number) => {
  const [car, ...others] = items.filter(i => i.kind === 'car').map(i => carFor(i.vehicle ?? 'sedan')), preset = toPreset(items, base);
  const s = await Sim.create(car, preset, 0, undefined, false, undefined, undefined, undefined, others, undefined, preset.tows!.map(t => ({ behind: t.behind, car: carFor(t.trailer) }))); s.step(seconds * 2000);
  let reports = s.reports(s.positions(), s.strain()); for (let i = 0; i < s.carCount; i++) reports = s.reports(s.positions(), s.strain());
  return { s, reports, e: s.stats() };
};

/** The same setup with the vehicle under test in place of the first car, or of every car. */
const own = (items: Item[], all = false) => items.map((i, k) => (i.kind === 'car' && i.vehicle === 'sedan' && (all || k === items.findIndex(q => q.kind === 'car')) ? { ...i, vehicle: KIND, trailer: trailersFor(KIND).some(t => t.id === i.trailer) ? i.trailer : undefined } : i));
for (const { name, items: given } of EXAMPLES) test(`example: ${name}`, async t => {
  const items = own(given);
  const seen = lookAhead(items); assert.ok(seen.hit && !seen.overlap);
  const { reports, e } = await run(items, 4), first = Math.min(...reports.map(r => (r.hitAt < 0 ? 99 : r.hitAt)));
  t.diagnostic(`first hit ${first.toFixed(2)} s, foreseen ${seen.hit!.t.toFixed(2)} s; ${reports.map(r => `${(r.hitSpeed * 3.6).toFixed(0)} km/h, change ${(r.change * 3.6).toFixed(0)}, ${r.peakG.toFixed(0)} g, ${(r.dent * 100).toFixed(0)} cm`).join(' | ')}; energy ${(e.error / e.startEnergy * 100).toFixed(2)}%`);
  assert.ok(reports.filter(r => r.hitAt < 0).length <= (TRUCK && name.startsWith('Ramp') ? 1 : 0), 'every car takes part'); // the truck jumps over the first one
  if (!items.some(i => i.kind === 'ramp')) assert.ok(Math.abs(first - seen.hit!.t) < 0.06);
  assert.ok(Math.abs(e.error) < (TRUCK && name.startsWith('Ramp') ? 0.06 : 0.03) * e.startEnergy);
});

test('a car keeps its speed and direction until it is hit, whichever way it points', async () => {
  for (const [dir, slide] of [[0, 0], [90, 0], [215, 0], [130, 90], [300, 180], [45, -30]]) {
    const i = make('car', 5, -3, dir, { speed: 100, slide }), { s } = await run(own([i]), 2), c = s.of(0), way = 2 * 100 / 3.6, a = angle(dir), points = angle(dir - slide);
    const turned = Math.atan2(c.hy, c.hx) - points;
    assert.ok(Math.abs(Math.hypot(c.vx, c.vy) * 3.6 - 100) < 0.5, `${Math.hypot(c.vx, c.vy) * 3.6} km/h`);
    assert.ok(Math.hypot(c.x - 5 - way * Math.cos(a), c.y + 3 - way * Math.sin(a)) < 0.7 && Math.abs(Math.sin(turned)) < 0.02 && Math.cos(turned) > 0);
    assert.ok(!c.touched && c.broken === 0);
  }
});

test('cars that are not hit yet are not slowed by a crash elsewhere; a hit car brakes or rolls on', async t => {
  const two = (rolls: boolean) => [make('car', -8, 0, 90, { speed: 40, rolls }), make('car', 0, 0.2, 90, { speed: 0, rolls, paint: 1 }), make('car', -20, 30, 90, { speed: 50, paint: 2 })];
  const a = await run(own(two(false), true), 4), b = await run(own(two(true), true), 4), rest = (r: typeof a) => r.reports.slice(0, 2).map(c => c.speed * 3.6);
  t.diagnostic(`4 s later: braking ${rest(a).map(v => v.toFixed(0))} km/h, rolling on ${rest(b).map(v => v.toFixed(0))} km/h`);
  assert.ok(Math.max(...rest(a)) < 1 && Math.max(...rest(b)) > 8); assert.ok(Math.abs(a.reports[2].speed * 3.6 - 50) < 0.5 && a.reports[2].hitAt < 0);
});

test('the change of speed fits simple cases', async t => {
  const wall = (await run(own([make('car', -10, 0, 90, { speed: 50 }), make('wall', 2, 0, 270)]), 2)).reports[0];
  const [hits, is] = (await run(own([make('car', -8, 0, 90, { speed: 50 }), make('car', 0, 0, 90, { speed: 0, paint: 1 })], true), 2)).reports;
  t.diagnostic(`wall ${(wall.change * 3.6).toFixed(0)}, into a parked car ${(hits.change * 3.6).toFixed(0)} and ${(is.change * 3.6).toFixed(0)} km/h`);
  assert.ok(wall.change * 3.6 > 48 && wall.change * 3.6 < (KIND === 'buggy' ? 73 : 68));            // stops, and bounces off a little
  assert.ok(Math.abs(hits.change - is.change) < 0.15 * is.change);        // equal cars change equally
  assert.ok(is.change * 3.6 > 22 && is.change * 3.6 < (TRUCK || KIND === 'proto' ? 43 : KIND === 'buggy' ? 40 : 38));                // half the speed, and a little for the bounce
});

test('eight cars meeting in one place, and two at 200 km/h each, stay stable', async t => {
  const star = Array.from({ length: 8 }, (_, k) => make('car', -16 * Math.sin(k * Math.PI / 4), -16 * Math.cos(k * Math.PI / 4), k * 45, { speed: 60, paint: k }));
  for (const items of [star, [make('car', -20, 0, 90, { speed: 200 }), make('car', 20, 0.2, 270, { speed: 200, paint: 1 })]]) {
    const { s, reports, e } = await run(own(items, true), 2), p = s.positions();
    t.diagnostic(`${items.length} cars: energy ${(e.error / e.startEnergy * 100).toFixed(2)}%, at most ${Math.max(...reports.map(r => r.speed)).toFixed(1)} m/s after 2 s`);
    assert.ok(p.every(Number.isFinite) && Math.abs(e.error) < (KIND === 'buggy' ? 0.05 : 0.04) * e.startEnergy && reports.every(r => r.hitAt > 0 && r.speed < 12));
  }
});

test('the plan: overlaps, misses, ramps and stored setups', () => {
  const a = make('car', 0, 0, 90), at = (x: number, y: number, more = {}) => make('car', x, y, 0, { speed: 0, paint: 1, ...more });
  assert.ok(lookAhead([a, at(3, 0)]).overlap); assert.ok(!lookAhead([a, at(3.4, 0)]).overlap);
  assert.equal(lookAhead([a, at(30, 8)]).hit, undefined); assert.equal(lookAhead([at(0, 0), at(9, 0)]).hit, undefined);
  assert.equal(lookAhead([a, make('ramp', 15, 0, 90)]).hit, undefined); assert.ok(lookAhead([a, make('ramp', 15, 0, 270)]).hit, 'its back is a wall');
  assert.ok(Math.abs(apart(shape(a), shape(make('pole', 4, 0, 0, { wide: 40 }))) - 1.6) < 1e-6);
  const same = EXAMPLES.map(e => restore(JSON.parse(JSON.stringify(e.items)))); assert.deepEqual(same, EXAMPLES.map(e => e.items));
  const odd = restore([null, 5, { kind: 'toString' }, { kind: 'car', x: 1e9, speed: 'fast', paint: 3 }, { kind: 'car', paint: 3 }, { kind: 'wall', long: -5 }]);
  assert.equal(odd.length, 3); assert.ok(odd[0].x === 150 && odd[0].speed === 50 && odd[0].paint !== odd[1].paint && odd[2].long === 1); assert.deepEqual(restore('x'), []);
});
