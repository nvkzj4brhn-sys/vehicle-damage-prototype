// Crash challenges: the damage is what its repair would cost, each car counts once, and the run ends by itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCourse, COURSES, spot, STEP } from '../../web/src/courses.ts';
import { bonusOf, CRUSHES, crushOf, CrushRun } from '../../web/src/crush.ts';
import { medalOf } from '../../web/src/crushview.ts';
import { slotCars } from '../../web/src/fleet.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';
import { vehicleOf } from '../../web/src/vehicles.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' }, alone = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined };
test('every challenge can be played, and its medals come one after the other', ONCE, () => {
  for (const c of CRUSHES) { assert.ok(COURSES.some(q => q.id === c.course) && PRESETS.some(p => p.id === c.where), c.id); assert.ok(!c.vehicle || vehicleOf(c.vehicle)); assert.ok(c.goals[0] < c.goals[1] && c.goals[1] < c.goals[2]); assert.deepEqual([0, ...c.goals].map(n => medalOf(c, n)), [0, 1, 2, 3]); assert.equal(crushOf(c.id), c); } assert.equal(bonusOf(1), 1); assert.ok(bonusOf(4) > 1.29);
});
for (const id of ['one', 'country']) test(`a car that is rammed is on the bill: ${id}`, ONCE, async t => {
  const q = crushOf(id), preset = PRESETS.find(p => p.id === q.where)!, settled = await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v))); await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(q.where === 'park' ? 0 : 2)!, def = COURSES.find(c => c.id === q.course)!, c = buildCourse(def, land), p = spot(c, c.start + 2, 0), at = { x: p.x, y: p.y, heading: Math.atan2(p.hy, p.hx), ...(def.city ? { z: c.z[Math.round((c.start + 2) / STEP)] } : {}) };
  const sim = await Sim.create(carOf('suv', 'basic'), preset, 0, DT, false, at, slotCars(), { vehicle: 'suv', aids: 'all', manual: false }), traffic = new Traffic(land, settled, 3); sim.suffers(true); traffic.restart(at.x, at.y); traffic.setCount(90, undefined, 60); const it = new CrushRun({ role: 'crash', hard: 1, help: 0, count: 0, crush: id }, traffic); let s = c.start, score = 0;
  for (let k = 0; k < 10000 && it.state.phase !== 'over'; k++) {
    const o = sim.of(0), v = Math.hypot(o.vx, o.vy); let best = 1e9, bs = s; for (let d = -10; d < 40; d += 2) { const w = spot(c, s + d, 0), g = Math.hypot(w.x - o.x, w.y - o.y); if (g < best) { best = g; bs = s + d; } } s = bs; const near = traffic.cars.filter(a => a.slot >= 0 && !a.wreck).map(a => ({ a, d: Math.hypot(a.px - o.x, a.py - o.y), f: ((a.px - o.x) * o.hx + (a.py - o.y) * o.hy) / Math.hypot(o.hx, o.hy) })).filter(a => a.f > 4 && a.d < 45 && a.f / a.d > 0.8).sort((a, b) => a.d - b.d)[0], w = spot(c, s + 12 + v * 0.6, 0), [x, y] = near ? [near.a.px + near.a.hx * near.a.v * 0.4, near.a.py + near.a.hy * near.a.v * 0.4] : [w.x, w.y]; let e = Math.atan2(y - o.y, x - o.x) - Math.atan2(o.hy, o.hx); e = Math.atan2(Math.sin(e), Math.cos(e));
    sim.controls({ ...NO_INPUT, gas: 1, steer: Math.max(-1, Math.min(1, e * 2)) }); sim.step(20); if (traffic.ways) traffic.ways.time += 0.01; it.step(0.01, sim); traffic.step(0.01, sim); assert.ok(it.state.score >= score, 'it never gets less'); score = it.state.score;
  }
  const { crush } = it.state; t.diagnostic(`$${score} with ${crush.cars.map(q => `${q.vehicle} $${q.cost}`).join(', ')}; own car $${crush.own}; ${it.state.time.toFixed(0)} s`); assert.equal(it.state.phase, 'over'); assert.ok(crush.cars.length >= 1 && crush.others > 500 && crush.own > 300); assert.equal(score, Math.round(crush.others * bonusOf(crush.cars.length))); assert.ok(it.state.time < q.time + 12);
});
