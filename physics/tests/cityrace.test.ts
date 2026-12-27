// Races through the city: the streets stay open, so there is traffic, there are lights and trains, and the police.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lead, levelAt, lightAt } from '../../web/src/city.ts';
import { buildCourse, COURSES, postsOf, spot } from '../../web/src/courses.ts';
import { SLOT_KINDS, slotCars } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { HALF_WIDTH } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Race, raceSlots, rivalsOf, settleRivals } from '../../web/src/race.ts';
import { Railway } from '../../web/src/rail.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { REAL, settle, Traffic } from '../../web/src/traffic.ts';

const known = new Map<string, Float32Array>(), bare = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, preset = { ...PRESETS.find(p => p.city)!, other: undefined };
const settled = await settle((c, vehicle) => Sim.create(c, bare, 0, DT, false, undefined, undefined, trafficSetup(vehicle))); await Sim.create(carOf('sedan', 'basic'), preset, 0);
const land = parkLand(2)!, city = land.city!, courses = COURSES.filter(c => c.city), TOWN = SLOT_KINDS.length;
/** A race as the worker runs it: traffic, police, trains and opponents together. The player stands on the grid. */
async function race(id: string, count: number, cars: number, patrols: number, seed = 5, laps = 1) {
  const course = buildCourse(courses.find(c => c.id === id)!, land), rivals = rivalsOf(count, ['sedan', 'sports', 'rally'], 'stock', { vehicle: 'sedan' }), own = await settleRivals(rivals, known, (c, s) => Sim.create(c, bare, 0, DT, false, undefined, undefined, s));
  const r = new Race(course, land, { course: id, laps, rivals, aggression: 0.5, place: count }, own, 'sedan', seed, TOWN), sim = await Sim.create(carOf('sedan', 'basic'), preset, 0, DT, false, r.start, [...slotCars(), ...raceSlots(rivals)], { vehicle: 'sedan', aids: 'all', manual: false });
  const t = new Traffic(land, settled, seed), rail = new Railway(city, seed); t.ways!.closed = k => rail.closed(k); t.guests = r.things; r.busy(cars > 0); lead(city.lights, course.lights); t.restart(r.start.x, r.start.y); t.setCount(cars, undefined, 60); t.setPolice(patrols);
  const step = () => { t.guests = r.things; t.racing = r.time > 0; t.most = Math.max(3, REAL + 1 - r.reals); t.ways!.time += 0.01; sim.controls(r.held(NO_INPUT)); sim.step(20); t.step(0.01, sim); rail.step(0.01, (y, a, b) => t.onTrack(y, a, b, sim)); sim.railway(rail); r.around = t.things.filter(o => o.car); r.step(0.01, sim); const who = t.police.target - 1; if (t.police.state === 'busted') r.caught(who); };
  return { r, t, sim, course, step };
}

test('the courses stay on the streets, keep away from the railway, and their gates stand beside the road', t => {
  assert.equal(courses.length, 5);
  for (const def of courses) {
    const c = buildCourse(def, land); for (let i = 0; i < c.n; i += 2) for (const e of [c.lo[i], c.line[i], c.top[i]]) { const p = spot(c, i * 3, e); assert.ok(Math.abs(levelAt(land, p.x, p.y, c.z[i] + 1) - c.z[i]) < 0.6, `${def.id}: off the road at ${p.x.toFixed(0)},${p.y.toFixed(0)}`); }
    for (const x of city.crossings) for (let i = 0; i < c.n; i++) assert.ok(Math.hypot(c.x[i] - x.x, c.y[i] - x.y) > 25, `${def.id} crosses the railway`);
    const posts = postsOf(c, land); for (const p of posts) { let near = 1e9; for (const r of land.roads) for (let k = 0; k < r.points.length; k += 3) near = Math.min(near, Math.hypot(r.points[k] - p.x, r.points[k + 1] - p.y) - (p.kind === 'gate' ? 0 : HALF_WIDTH[r.kind] - 0.5)); assert.ok(near > 0, `${def.id}: a ${p.kind} stands on the road at ${p.x.toFixed(0)},${p.y.toFixed(0)}`); }
    const arrows = posts.filter(p => p.kind === 'arrow').length; t.diagnostic(`${def.id}: ${(c.long / 1000).toFixed(1)} km, ${c.turns.length} turns, ${arrows} arrow boards, ${c.lights.length} lights`); assert.ok(posts.length - arrows === (def.loop ? 2 : 4) && arrows === c.turns.length);
  }
});
test('the lights along a course are green most of the time, and go back to normal afterwards', () => {
  const green = (k: number, g: number) => { let n = 0; for (let s = 0; s < 440; s++) if (!lightAt(city.lights[k], g, s / 5)) n++; return n / 440; }, every = () => city.lights.map((_, k) => [green(k, 0), green(k, 1)]); lead(city.lights); const before = every();
  for (const def of courses) { const c = buildCourse(def, land); lead(city.lights, c.lights); for (const [k, g] of c.lights) { assert.ok(green(k, g) > 0.6, `${def.id}: light ${k}`); assert.ok(green(k, 1 - g) > 0.05, 'the others get their turn'); } }
  lead(city.lights); assert.deepEqual(every(), before);
});
test('opponents race through traffic: they get to the finish, nobody waits on the grid for long, and few cars are hit', async t => {
  const { r, t: traffic, step } = await race('dash', 7, 60, 0), late = 65; let most = 0; while (r.time < late && r.racers.some(c => !c.done && !c.out)) { step(); if (r.time < 0) assert.ok(r.racers.every(c => !c.hurt), 'hit before the start'); most = Math.max(most, traffic.cars.filter(c => c.slot >= 0).length + r.reals); }
  const done = r.racers.filter(c => c.done).length, hurt = traffic.cars.filter(c => c.hurt || c.wreck).length; t.diagnostic(`${done} of 7 finished, the first after ${Math.min(...r.racers.map(c => c.done || 99)).toFixed(0)} s, ${r.racers.filter(c => c.hurt).length} of them and ${hurt} others damaged, at most ${most} cars of beams`);
  assert.ok(done >= 6); assert.ok(hurt <= 4); assert.ok(most <= REAL + 4);
});
test('after a repair in the middle of the field nobody runs into the player, who has to get going again', async t => {
  const { r, t: traffic, sim, step } = await race('dash', 7, 40, 0, 9); while (r.time < 9) step(); const c = [...r.racers].sort((a, b) => b.s - a.s)[2]; // as if the player had driven along in the middle
  Object.assign(r.me, { s: c.s + 6, e: c.e, far: c.s, all: c.s }); for (let k = 0; k < SLOT_KINDS.length; k++) sim.away(k); r.rejoin(); const again = await Sim.create(carOf('sedan', 'basic'), preset, 0, DT, false, r.resume, [...slotCars(), ...raceSlots(r.setup.rivals)], { vehicle: 'sedan', aids: 'all', manual: false });
  traffic.guests = r.things; traffic.restart(r.resume.x, r.resume.y); traffic.setCount(40, undefined, 60); const from = r.racers.map(q => q.s), until = r.time + 5.5;
  while (r.time < until) { traffic.guests = r.things; again.controls(NO_INPUT); again.step(20); traffic.ways!.time += 0.01; traffic.step(0.01, again); r.around = traffic.things.filter(o => o.car); r.step(0.01, again); assert.ok(!again.of(0).touched, `the player was hit after ${(5.5 - until + r.time).toFixed(1)} s`); }
  t.diagnostic(r.racers.map((q, k) => (q.s - from[k]).toFixed(0)).join(' ') + ' m driven since'); assert.ok(r.racers.filter((q, k) => q.s > from[k] + 15).length >= 3, 'those ahead drive on');
});
test('the police go after an opponent whom they see speeding, and who is stopped by them is out', async t => {
  const { r, t: traffic, step } = await race('downtown', 5, 40, 16, 3); let after = ''; while (r.time < 45 && !after) { step(); if (traffic.police.chasing && traffic.police.target > 0) after = r.racers[traffic.police.target - 1].rival.name; }
  t.diagnostic(`after ${r.time.toFixed(0)} s the police follow ${after || 'nobody'}`); assert.ok(after, 'nobody was seen'); r.caught(0); assert.ok(r.racers[0].out);
  r.caught(); step(); const s = r.state; assert.ok(s.busted && s.phase === 'over' && s.order.find(o => o.who < 0)!.out, 'the player is out as well');
});
