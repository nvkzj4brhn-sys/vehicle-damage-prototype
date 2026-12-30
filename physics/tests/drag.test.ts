// The drag strip: both lanes are alike, engines make the difference they should, and the clocks are exact.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Drag, early, enginesFor, LENGTHS, rivalSetup, setupFor, type DragSetup, type Entry } from '../../web/src/drag.ts';
import { guess, suggest } from '../../web/src/dragtune.ts';
import { STRIP_RIVALS } from '../../web/src/rivals.ts';
import { cleanDesign, IDEAS, OWN } from '../../web/src/engine/design.ts';
import { LANE, PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { vehicleOf } from '../../web/src/vehicles.ts';
import { cleaned, electric, power } from '../../web/src/upgrades.ts';
import { KIND } from './which.ts';

const P = PRESETS.find(p => p.drag)!, RACES = KIND !== 'tank' && KIND !== 'towtruck' /* it is no racer */, stock: Entry = { vehicle: KIND, engine: 'stock', rest: 'stock' };
async function run(lanes: [Entry, Entry], how: Partial<DragSetup> = {}, me?: (d: Drag) => Controls, after = 0) {
  const setup: DragSetup = { lanes: lanes.map(e => setupFor(e, {}, [])) as DragSetup['lanes'], length: 201.17, auto: !me, driver: 'pro', ...how };
  const sim = await Sim.create(carOf(lanes[0].vehicle, 'basic'), P, 0, DT, false, undefined, undefined, setup.lanes[0], [carOf(lanes[1].vehicle, 'basic')], undefined, undefined, setup.lanes[1]);
  const d = new Drag(setup, () => 0.5); if (setup.auto) sim.byAngle(0); let off = 0;
  for (let more = 0; d.time < 60 && more <= after;) { if (me) sim.controls(d.held(me(d))); sim.step(20); d.step(20 * DT, sim); if (d.state.phase === 'done') more += 20 * DT; for (const k of me ? [1] : [0, 1]) off = Math.max(off, Math.abs(sim.of(k).y - (k ? -LANE : LANE))); }
  return { ...d.state, off, sim };
}
test('two equal cars tie, keep their lanes and stop behind the finish', { skip: !RACES }, async t => {
  const r = await run([stock, stock], {}, undefined, 14), [a, b] = r.lanes; t.diagnostic(`${a.end!.t.toFixed(3)} and ${b.end!.t.toFixed(3)} s, ${(a.end!.v * 3.6).toFixed(0)} km/h, ${r.off.toFixed(2)} m beside the lane`);
  assert.ok(Math.abs(a.end!.t - b.end!.t) < (KIND === 'van' ? 0.08 : 0.005)); assert.equal(r.winner, undefined); assert.ok(r.off < 0.6);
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
test('the rivals: everything they have fits, each is quicker than the one before, and as quick as the list says', { skip: !RACES }, async t => {
  for (const r of STRIP_RIVALS) { const more = rivalSetup(r).more ?? {}; assert.deepEqual(Object.keys(more).sort(), Object.keys(r.more).sort(), r.id); assert.ok(r.takes[0] < r.takes[1] && r.takes[1] < r.takes[2]); } assert.equal(new Set(STRIP_RIVALS.map(r => r.id)).size, STRIP_RIVALS.length); assert.ok(new Set(STRIP_RIVALS.map(r => r.vehicle)).size >= 8);
  STRIP_RIVALS.forEach((r, i) => i && assert.ok(r.takes[1] < STRIP_RIVALS[i - 1].takes[1], r.id));
  for (const r of STRIP_RIVALS.filter(r => r.vehicle === KIND)) {
    const s = rivalSetup(r), sim = await Sim.create(carOf(KIND, 'basic'), P, 0, DT, false, undefined, undefined, s, [carOf(KIND, 'basic')], undefined, undefined, s), d = new Drag({ lanes: [s, s], length: 402.34, auto: true, driver: 'pro' }, () => 0.5); sim.byAngle(0); while (d.time < 40 && d.state.phase !== 'done') { sim.step(20); d.step(20 * DT, sim); }
    const l = d.state.lanes[1]; t.diagnostic(`${r.name}: ${l.end?.t.toFixed(2)} s`); assert.ok(Math.abs(l.marks[1]!.t - r.takes[0]) < 0.15 && Math.abs(l.end!.t - r.takes[1]) < 0.2, r.id); assert.equal(sim.of(1).broken, 0);
  }
});
test('gears of one’s own on the strip: they reach the car, the expected time is close, and the suggestion is no worse', { skip: !RACES }, async t => {
  const v = vehicleOf(KIND), own = setupFor({ ...stock, gears: { final: 130, cogs: [5, 2.5, 1.5, 1] } }, { more: { final: 80, spread: 90 } }, []).more ?? {}; assert.equal(own.final, 130); assert.equal(own.spread, undefined);
  for (const [length] of LENGTHS) { const g = guess(v, {}, length); assert.ok(g.t > 4 && g.t < 60 && g.v > 15 && g.gear <= g.gears); }
  if (electric(v)) return assert.equal(suggest(v, {}, 402.34), undefined); assert.deepEqual(own.cogs, cleaned(v, { cogs: [5, 2.5, 1.5, 1] }).cogs);
  const poor = { cogs: cleaned(v, { cogs: v.gearbox.gear.map((g, i) => g * 0.6 ** (i ? 1 : 0)) }).cogs }, cogs = suggest(v, poor, 402.34)!; assert.equal(cogs.length, v.gearbox.gear.length); assert.ok(guess(v, { cogs }, 402.34).t < guess(v, poor, 402.34).t); assert.equal(suggest(v, { cogs }, 402.34), undefined, 'good already'); const plain = suggest(v, {}, 402.34);
  const r = await run([stock, { ...stock, gears: { cogs: plain ?? cogs } }], { length: 402.34 }), [a, b] = r.lanes.map(l => l.end!.t); t.diagnostic(`${a.toFixed(2)} s, expected ${guess(v, {}, 402.34).t.toFixed(2)}; with ${plain ? 'better' : 'other'} gears ${(plain ?? cogs).join(' ')}: ${b.toFixed(2)} s`);
  assert.ok(Math.abs(guess(v, {}, 402.34).t / a - 1) < 0.08); assert.ok(b < a * (plain ? 1 : 1.03), `${b} after ${a}`);
});
