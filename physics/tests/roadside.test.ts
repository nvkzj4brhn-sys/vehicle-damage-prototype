// What stands beside the park's roads: where it stands, that it sleeps until it is hit, and that rails hold a car while signs give way.
import assert from 'node:assert/strict';
import test from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { DIRT, groundAt, HALF_WIDTH, HIGHWAY, TRACK } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { roadside } from '../../web/src/roadside.ts';
import { DT, NO_INPUT, parkLand, Sim, type Place } from '../../web/src/sim.ts';

const CAR = process.env.CAR ?? 'sedan', id = CAR.split('-')[0], only = { skip: CAR !== 'sedan' && 'one car is enough' }, cars = { skip: ['tank', 'truck', 'bus', 'firetruck'].includes(id) && 'made for cars' };
const park = { ...PRESETS.find(p => p.id === 'park')!, other: undefined };
const make = (kmh: number, at?: Place, vehicle = id) => Sim.create(carOf(vehicle, 'fine'), park, kmh, DT, false, at, undefined, { vehicle, aids: 'all', manual: false });
const first = await make(0), land = parkLand()!, side = roadside(land), height = (x: number, y: number) => groundAt(land.height, x, y)[0];
/** Of all points of the roads, how far this one is from the edge of the nearest. */
const toRoad = (x: number, y: number) => Math.min(...land.roads.map(r => { let d = Infinity; for (let i = 0; i < r.points.length; i += 3) d = Math.min(d, Math.hypot(r.points[i] - x, r.points[i + 1] - y)); return d - HALF_WIDTH[r.kind]; }));

test('every sharp bend with a drop has a guardrail or a junction, signs stand beside the roads and look at those who come', only, t => {
  const metres = side.rails.reduce((n, r) => n + r.line.length - 1, 0); t.diagnostic(`${side.bends.length} bends, ${side.crests.length} crests: ${side.signs.length} signs, ${side.rails.length} guardrails with ${metres} m`);
  assert.ok(side.signs.length > 200 && metres > 1200);
  for (const s of side.signs) { const d = toRoad(s.x, s.y); assert.ok(d > 0.9 && d < 4.5, `${s.kind} at ${s.x.toFixed(0)}, ${s.y.toFixed(0)}: ${d.toFixed(2)} m from the road`); assert.ok(Math.abs(s.z - height(s.x, s.y)) < 0.01); }
  for (const r of side.rails) for (const [x, y, z] of r.line) { assert.ok(toRoad(x, y) > 0.4, `rail of ${r.road.name} on the road`); assert.ok(Math.abs(z - height(x, y)) < 0.35, `rail of ${r.road.name} in the air`); }
  const steep = side.bends.filter(b => b.drop > 5 && b.road.kind < TRACK), railed = steep.filter(b => { const p = b.road.points, i = ((b.from + b.to) >> 1) * 3; return side.rails.some(r => r.road === b.road && r.line.some(q => Math.hypot(q[0] - p[i], q[1] - p[i + 1]) < HALF_WIDTH[b.road.kind] + 4)); });
  t.diagnostic(`${railed.length} of ${steep.length} bends above a drop of 5 m have one`); assert.ok(railed.length >= steep.length * 0.85);
  assert.ok(side.signs.every(s => land.roads.find(r => r.name === s.road)!.kind !== HIGHWAY)); assert.ok(side.crests.some(c => c.road.kind === DIRT));
});

test('nothing moves by itself', only, async () => { first.step(4000); assert.equal(first.stirred(), undefined); assert.equal(first.rubble().torn, 0); });

/** Lets a car run into the middle of a guardrail. */
async function graze(rail: number, kmh: number, degrees: number, way: number) {
  const l = side.rails[rail].line, k = Math.floor(l.length * (way > 0 ? 0.35 : 0.65)), a = l[k - 1], b = l[k + 1], yaw = Math.atan2(a[0] - b[0], b[1] - a[1]), h = yaw + Math.PI + way * (Math.PI / 2 - degrees * Math.PI / 180);
  const s = await make(kmh, { x: l[k][0] + Math.cos(yaw) * 3.2 - Math.cos(h) * 2, y: l[k][1] + Math.sin(yaw) * 3.2 - Math.sin(h) * 2, heading: h }); let inside = Infinity, lowest = Infinity;
  for (let i = 0; i < 8; i++) {
    s.controls(NO_INPUT); s.step(500); const p = s.positions(), n = s.cars[0].nodes.length, c = [0, 0]; for (let j = 0; j < n; j++) { c[0] += p[j * 3] / n; c[1] += p[j * 3 + 1] / n; }
    let near = Infinity, off = 0; for (let q = 0; q + 1 < l.length; q++) { const d = Math.hypot(l[q][0] - c[0], l[q][1] - c[1]), t = Math.atan2(l[q][0] - l[q + 1][0], l[q + 1][1] - l[q][1]); if (d < near) { near = d; off = (c[0] - l[q][0]) * Math.cos(t) + (c[1] - l[q][1]) * Math.sin(t); } }
    inside = Math.min(inside, off); lowest = Math.min(lowest, Math.hypot(s.forces()[3], s.forces()[4]) * 3.6);
  }
  const all = side.fixtures.flatMap(f => f.pieces), hit = s.stirred(); let pushed = 0; if (hit) for (let q = 0; q < hit.length; q += 8) { const d = all[hit[q]]; if (d.shape === 'rail') pushed = Math.max(pushed, Math.hypot(hit[q + 1] - d.at[0], hit[q + 2] - d.at[1])); }
  return { inside, pushed, lowest, finite: s.positions().every(Number.isFinite) };
}
test('a guardrail in a bend keeps a car on the road at 70 km/h', cars, async t => {
  const long = side.rails.map((r, i) => ({ i, n: r.line.length })).filter(r => r.n > 55).map(r => r.i), some = CAR === 'sedan' ? long : long.slice(0, 3);
  for (const r of some) for (const way of [1, -1]) { const g = await graze(r, 70, 20, way); t.diagnostic(`${side.rails[r].road.name} ${r}: pushed ${g.pushed.toFixed(2)} m, slowest ${g.lowest.toFixed(0)} km/h, ${g.inside.toFixed(1)} m left`); assert.ok(g.finite && g.inside > 0 && g.pushed < 2.5, JSON.stringify(g)); }
});

test('a sign shears off and hardly slows a car', cars, async t => {
  for (const kind of ['left', 'arrowRight']) {
    const s0 = side.signs.find(s => s.kind === kind && s.up < 2)!, h = s0.yaw + Math.PI, s = await make(60, { x: s0.x - Math.cos(h) * 6, y: s0.y - Math.sin(h) * 6, heading: h });
    for (let i = 0; i < 10; i++) { s.controls(NO_INPUT); s.step(120); } const v = Math.hypot(s.forces()[3], s.forces()[4]) * 3.6;
    t.diagnostic(`${kind}: ${v.toFixed(0)} km/h left`); assert.ok(s.stirred()!.length >= 16 && s.rubble().torn >= 4); assert.ok(v > 50);
  }
});
