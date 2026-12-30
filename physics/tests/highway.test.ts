// Barriers beside a highway: they must lead a car along instead of stopping it or letting it through.
import assert from 'node:assert/strict';
import test from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { make, MOST_PIECES, pieceCount, restore, toPreset, type Kind } from '../../web/src/center.ts';
import { Sim } from '../../web/src/sim.ts';

const CAR = process.env.CAR ?? 'sedan', id = CAR.split('-')[0], only = { skip: CAR !== 'sedan' && 'one car is enough' }, FACE = 1.2;
/** How the car leaves, and how far it pushed the barrier. */
async function graze(kind: Kind, speed: number, degrees: number, vehicle = id, seconds = 2.6) {
  const p = toPreset([make('car', -12, -FACE - 6 * Math.tan(degrees * Math.PI / 180), 90 - degrees, { speed, rolls: true, vehicle }), make(kind, 8, FACE, 180, { long: 60 })], PRESETS.find(q => q.center)!), s = await Sim.create(carOf(vehicle, 'fine'), p, 0), from = s.pieces().slice(); let far = 0;
  for (let t = 0; t < seconds; t += 0.1) { s.step(200); const now = s.pieces(); for (let k = 0; k < s.pieceCount; k++) if (now[k * 7 + 2] > 0.25) far = Math.max(far, now[k * 7 + 1] - from[k * 7 + 1]); }
  const c = s.of(0); return { v: Math.hypot(c.vx, c.vy) * 3.6, way: Math.atan2(c.vy, c.vx) * 57.3, y: c.y, far, finite: s.positions().every(Number.isFinite) };
}
const car = { skip: ['tank', 'truck', 'bus', 'firetruck'].includes(id) && 'made for cars' };
test('a guardrail leads a car along at 110 km/h and 20 degrees', car, async () => { const r = await graze('rail', 110, 20); assert.ok(r.finite && r.v > 28 && r.way < 12 && r.y < 2.2, JSON.stringify(r)); assert.ok(r.far > 0.4 && r.far < (process.env.CAR === 'towtruck' ? 4.5 : process.env.CAR === 'muscle' ? 6.5 : 3.5), `pushed ${r.far} m`); });
test('a concrete barrier turns a car back at 110 km/h and 20 degrees', car, async () => { const r = await graze('concrete', 110, 20); assert.ok(r.finite && r.v > 45 && r.way < 12 && r.y < 2.6, JSON.stringify(r)); assert.ok(r.far < 1.5, `pushed ${r.far} m`); });
test('a graze hardly bends the guardrail', only, async () => { const r = await graze('rail', 70, 10); assert.ok(r.far < 0.35 && r.v > 50 && r.way < 5, JSON.stringify(r)); });
test('a guardrail for cars does not hold a loaded truck', only, async () => { const r = await graze('rail', 70, 15, 'truck'); assert.ok(r.y > FACE + 3, JSON.stringify(r)); });
test('barriers stand still until they are hit, and fit into a plan', only, async () => {
  for (const kind of ['rail', 'concrete'] as const) { const items = [make('car', -30, 0, 90, { speed: 0 }), make(kind, 0, 0, 270, { long: 60 })], s = await Sim.create(carOf('sedan', 'fine'), toPreset(items, PRESETS.find(q => q.center)!), 0), was = s.pieces().slice(); s.step(2000); assert.ok(s.pieces().every((v, i) => Math.abs(v - was[i]) < 1e-3)); assert.ok(pieceCount(items) < MOST_PIECES / 3); assert.equal(restore(JSON.parse(JSON.stringify(items))).length, 2); }
});
