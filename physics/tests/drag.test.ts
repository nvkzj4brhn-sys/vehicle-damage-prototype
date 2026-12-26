// The drag strip: both lanes are alike, engines make the difference they should, and the clocks are exact.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Drag, early, enginesFor, setupFor, type DragSetup, type Entry } from '../../web/src/drag.ts';
import { cleanDesign, IDEAS, OWN } from '../../web/src/engine/design.ts';
import { LANE, PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { vehicleOf } from '../../web/src/vehicles.ts';
import { power } from '../../web/src/upgrades.ts';
import { KIND } from './which.ts';

const P = PRESETS.find(p => p.drag)!, RACES = KIND !== 'tank', stock: Entry = { vehicle: KIND, engine: 'stock', rest: 'stock' };
async function run(lanes: [Entry, Entry], how: Partial<DragSetup> = {}, me?: (d: Drag) => Controls, after = 0) {
  const setup: DragSetup = { lanes: lanes.map(e => setupFor(e, {}, [])) as DragSetup['lanes'], length: 201.17, auto: !me, driver: 'pro', ...how };
  const sim = await Sim.create(carOf(lanes[0].vehicle, 'basic'), P, 0, DT, false, undefined, undefined, setup.lanes[0], [carOf(lanes[1].vehicle, 'basic')], undefined, undefined, setup.lanes[1]);
  const d = new Drag(setup, () => 0.5); if (setup.auto) sim.byAngle(0); let off = 0;
  for (let more = 0; d.time < 60 && more <= after;) { if (me) sim.controls(d.held(me(d))); sim.step(20); d.step(20 * DT, sim); if (d.state.phase === 'done') more += 20 * DT; for (const k of me ? [1] : [0, 1]) off = Math.max(off, Math.abs(sim.of(k).y - (k ? -LANE : LANE))); }
  return { ...d.state, off, sim };
}
test('two equal cars tie, keep their lanes and stop behind the finish', { skip: !RACES }, async t => {
  const r = await run([stock, stock], {}, undefined, 14), [a, b] = r.lanes; t.diagnostic(`${a.end!.t.toFixed(3)} and ${b.end!.t.toFixed(3)} s, ${(a.end!.v * 3.6).toFixed(0)} km/h, ${r.off.toFixed(2)} m beside the lane`);
  assert.ok(Math.abs(a.end!.t - b.end!.t) < 0.005); assert.equal(r.winner, undefined); assert.ok(r.off < 0.6);
  assert.ok(a.go! > 0 && a.go! < 0.8); assert.ok(a.marks[0]!.t < a.marks[1]!.t && a.marks[1]!.t === a.end!.t && !a.marks[2]); for (const k of [0, 1]) { assert.ok(Math.hypot(r.sim.of(k).vx, r.sim.of(k).vy) < 0.5); assert.equal(r.sim.of(k).broken, 0); }
});
test('a stronger engine wins, whichever lane it is in', { skip: !RACES }, async t => {
  const list = enginesFor(KIND, []).filter(e => !['mine', 'stock'].includes(e.id)); if (!list.length) return t.skip('nothing to choose from');
  const strong = { ...stock, engine: 'cams' }, a = await run([stock, strong], { length: 402.34 }), b = await run([strong, stock], { length: 402.34 }); t.diagnostic(`${a.lanes[0].end!.t.toFixed(3)} against ${a.lanes[1].end!.t.toFixed(3)} s`);
  assert.equal(a.winner, 1); assert.equal(b.winner, 0); assert.ok(Math.abs(a.lanes[1].end!.t - b.lanes[0].end!.t) < 0.03, 'the lanes are alike'); assert.ok(a.lanes[0].end!.t - a.lanes[1].end!.t > 0.1);
});
test('the player: held until the first light, red when too early, first over the line wins', { skip: !RACES }, async () => {
  const gas = { ...NO_INPUT, gas: 1 }, soon = await run([stock, stock], {}, () => gas); assert.ok(early(soon.lanes[0]) && soon.lanes[0].go! > -1.6); assert.equal(soon.winner, 1);
  const late = await run([stock, stock], {}, d => (d.time > 0.8 ? gas : NO_INPUT)); assert.equal(late.winner, 1); assert.ok(late.lanes[0].go! > 0.8); assert.ok(Math.abs(late.lanes[0].end!.t - late.lanes[1].end!.t) < 0.15, 'the clock of a lane starts with its car');
  const never = await run([stock, stock], {}, () => NO_INPUT); assert.equal(never.lanes[0].out, 'stopped'); assert.equal(never.winner, 1);
});
test('every engine offered fits and is what the car gets', { skip: !RACES }, () => {
  const mine = OWN[KIND] ? { own: cleanDesign({ ...IDEAS[0][2], name: 'Mine' }, OWN[KIND]) } : { engine: 'turbo' }, v = vehicleOf(KIND), saved = IDEAS.map(i => ({ ...i[2], name: `My ${i[2].name}` }));
  for (const o of enginesFor(KIND, saved, mine)) { const s = setupFor({ ...stock, engine: o.id }, {}, saved); if (o.own) assert.equal(s.more?.own?.name, o.own.name, o.id); else if (o.id !== 'mine' && o.id !== 'stock') assert.equal(s.more?.engine, o.id); }
  assert.equal(setupFor({ ...stock, rest: 'track' }, {}, []).more?.engine, undefined, 'the class brings no engine of its own'); assert.equal(setupFor({ vehicle: KIND, engine: 'stock', rest: 'mine' }, { more: { engine: 'turbo' } }, []).more?.engine, undefined); assert.ok(power(v, {}) > 0);
});
