// Races: the courses, how the opponents drive them, and what they do about each other and the player.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCourse, COURSES, lapOf, postsOf, speeds, spot } from '../../web/src/courses.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { mapOf, PRESETS } from '../../web/src/presets.ts';
import { ableOf, CLASSES, Race, raceSlots, RACERS, rivalsOf, settleRivals } from '../../web/src/race.ts';
import { DT, NO_INPUT, parkLand, Sim } from '../../web/src/sim.ts';

const known = new Map<string, Float32Array>(), bare = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined };
/** A race with the player standing on the grid, unless `far`: then they are out of the way and the first opponent is watched instead. */
async function race(id: string, vehicles: string[], tuning: string, count: number, aggression: number, o: { far?: boolean; laps?: number; place?: number; vehicle?: string } = {}) {
  const def = COURSES.find(c => c.id === id)!, preset = { ...PRESETS.find(p => !!p.park && mapOf(p) === mapOf(def))!, other: undefined }, vehicle = o.vehicle ?? 'sedan', rivals = rivalsOf(count, vehicles, tuning, { vehicle });
  const settled = await settleRivals(rivals, known, (c, s) => Sim.create(c, bare, 0, DT, false, undefined, undefined, s));
  if (!parkLand(mapOf(def))) await Sim.create(carOf('sedan', 'basic'), preset, 0);
  const land = parkLand(mapOf(def))!, course = buildCourse(def, land), r = new Race(course, land, { course: id, laps: o.laps ?? 1, rivals, aggression, place: o.place ?? 0 }, settled, vehicle);
  const sim = await Sim.create(carOf(vehicle, 'basic'), preset, 0, DT, false, o.far ? { x: 1800, y: 1800, heading: 0 } : r.start, raceSlots(rivals), { vehicle, aids: 'all', manual: false });
  if (o.far) (r as any).follow = () => { const c = r.racers[0]; Object.assign(r.me, { px: c.px - c.hx * 16 - c.hy * 9, py: c.py - c.hy * 16 + c.hx * 9, e: 99, s: 0, v: 0 }); };
  const go = (until: number, each?: () => void) => { while (r.time < until && r.racers.some(c => !c.done && !c.out)) { sim.controls(r.held(NO_INPUT)); sim.step(20); r.step(0.01, sim); each?.(); } };
  return { r, sim, course, land, go };
}

test('every course is whole, inside its road, and can be driven by every car', async t => {
  for (const def of COURSES) {
    const preset = { ...PRESETS.find(p => !!p.park && mapOf(p) === mapOf(def))!, other: undefined }; if (!parkLand(mapOf(def))) await Sim.create(carOf('sedan', 'basic'), preset, 0);
    const land = parkLand(mapOf(def))!, c = buildCourse(def, land); let gap = 0;
    for (let i = 0; i + 1 < c.n; i++) gap = Math.max(gap, Math.hypot(c.x[i + 1] - c.x[i], c.y[i + 1] - c.y[i]));
    assert.ok(gap < 4, `${def.id} has a hole`); assert.ok(c.line.every((e, i) => e >= c.lo[i] - 1e-6 && e <= c.hi[i] + 1e-6), `${def.id}: the line leaves the road`); if (c.loop) assert.ok(Math.hypot(c.x[0] - c.x[c.n - 1], c.y[0] - c.y[c.n - 1]) < 4);
    for (const id of RACERS) { const a = ableOf(id), v = speeds(c, a, 0.85), lap = lapOf(c, a, v); assert.ok(v.every(q => q > 3) && lap > c.long / a.top && lap < c.long / 7.5, `${def.id} ${id} ${lap}`); }
    for (const p of postsOf(c, land)) { let near = 1e9; for (let i = 0; i < c.n; i++) near = Math.min(near, Math.hypot(c.x[i] - p.x, c.y[i] - p.y) - (def.city ? Math.min(c.hi[i], -c.lo[i]) : c.half[i])); assert.ok(near > 0.4, `${def.id}: a post stands in the way`); }
    t.diagnostic(`${def.id}: ${(c.long / 1000).toFixed(1)} km, ${c.turns.length} turns`);
  }
});
test('a tuned car gets round the track without a scratch, and faster than a standard one', async t => {
  const time = async (tuning: string) => { const { r, sim, go } = await race('circuit', ['rally'], tuning, 1, 0.5, { far: true }); let real = 0, off = 0; go(130, () => { const c = r.racers[0]; if (c.slot >= 0) { real++; if (Math.abs(c.e) > 6.5) off++; } }); const c = r.racers[0]; assert.ok(c.done && !c.out && real > 5000, 'not driven for real'); assert.ok(off < 20, 'left the track'); assert.equal(sim.where(0).broken, 0); return c.done; };
  const [slow, fast] = [await time('stock'), await time('track')]; t.diagnostic(`standard ${slow.toFixed(1)} s, track ${fast.toFixed(1)} s`); assert.ok(fast < slow - 4);
});
test('polite drivers go round a player who has not started; nobody is touched', async () => {
  const { r, sim, go } = await race('circuit', ['sedan', 'sports', 'suv'], 'stock', 5, 0); go(24);
  const all = r.racers.map(c => `${r.total(c).toFixed(0)} m${c.hurt ? ' hurt' : ''} ${c.tries}`).join(', '); assert.ok(!sim.of(0).touched, 'the player was hit'); assert.ok(r.racers.every(c => r.total(c) > 60 && !c.hurt), all); assert.equal(r.state.place, 6);
});
test('on a narrow road they get past each other too', async t => {
  const { r, go } = await race('summit', ['hatch', 'hatch', 'hatch', 'sports'], 'stock', 4, 0.8, { far: true, place: 9 }); go(65); const s = r.racers.map(c => r.total(c));
  t.diagnostic(s.map(v => v.toFixed(0)).join(' ')); assert.ok(s[3] > Math.max(s[0], s[1], s[2]), 'the fastest is stuck behind'); assert.ok(r.racers.every(c => !c.out));
});
test('one who has been pushed off the road comes back', async () => {
  const { r, sim, go } = await race('circuit', ['sedan'], 'stock', 1, 0.5, { far: true }); go(12); const c = r.racers[0]; assert.ok(c.slot >= 0);
  const p = spot(r.course, c.s, 13); Object.assign(c, { px: p.x, py: p.y, hx: -c.hy, hy: c.hx, v: 0 }); sim.away(0); (r as any).makeReal(c, sim); const from = c.s; go(40); // beside the track, looking away from it
  assert.ok(c.s > from + 250 && Math.abs(c.e) < 6.5 && !c.out, `${c.s - from} ${c.e}`);
});
test('the player: held until the start, then placed, timed and brought to the finish', async () => {
  const { r, sim } = await race('circuit', ['hatch'], 'stock', 1, 0.3, { place: 1, vehicle: 'sports' }); assert.deepEqual(r.held({ gas: 1, brake: 0, steer: 0, handbrake: 0 }), { gas: 0, brake: 0, steer: 0, handbrake: 1 });
  let k = 0; while (r.time < 9) { sim.controls(r.held({ gas: 1, brake: 0, steer: 0, handbrake: 0 })); sim.step(20); r.step(0.01, sim); if (r.time < 0) assert.ok(Math.hypot(sim.of(0).vx, sim.of(0).vy) < 0.5); k++; }
  const s = r.state; assert.equal(s.phase, 'race'); assert.equal(s.place, 1, 'a sports car overtakes a hatchback on the straight'); assert.equal(s.order.length, 2); assert.ok(r.me.far > 150 && k > 0); assert.ok(!s.lost && !s.wrong);
  r.me.far = r.length; r.step(0.01, sim); assert.equal(r.state.phase, 'over'); assert.ok(r.state.done! > 8);
});
test('every tuning class fits every car, and no two opponents share a name', () => {
  for (const c of CLASSES) for (const v of RACERS) { const a = ableOf(v, rivalsOf(1, [v], c.id, { vehicle: v })[0].more); assert.ok(Object.values(a).every(Number.isFinite), `${v} ${c.id}`); }
  const all = rivalsOf(99, RACERS, 'mixed', { vehicle: 'sedan' }); assert.equal(all.length, 11); assert.equal(new Set(all.map(r => r.name)).size, 11); assert.deepEqual(rivalsOf(1, ['suv'], 'mine', { vehicle: 'sedan', more: { engine: 'turbo' } })[0].more, { engine: 'turbo' });
});
