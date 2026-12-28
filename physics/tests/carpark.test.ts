// The parking garages of the city: there is a way in and out, floors and ramps join without a step, everything is high enough, and cars drive up to the roof and down again without a scratch.
import assert from 'node:assert/strict';
import test from 'node:test';
import { above, heightOf, inside, STOREY, tour, wallsOf } from '../../web/src/carpark.ts';
import { levelAt } from '../../web/src/city.ts';
import { kindOf, slotCars } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';

const preset = { ...PRESETS.find(p => p.id === 'city')!, other: undefined }; const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(2)!, parks = land.city!.carparks;
/** A round line through these corners, half a metre from point to point. */
function line(pts: number[][]) { let way: number[][] = []; for (let i = 0; i + 1 < pts.length; i++) { const [x, y] = pts[i], [u, v] = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / 0.5)); for (let k = 0; k < n; k++) way.push([x + (u - x) * k / n, y + (v - y) * k / n]); } for (let r = 0; r < 30; r++) way = way.map((p, i) => (i && i < way.length - 1 ? [0, 1].map(q => (way[i - 1][q] + 2 * p[q] + way[i + 1][q]) / 4) : p)); return way; }

test('seven of them, each with a way in and a way out, up to 500 spaces', t => {
  assert.equal(parks.length, 7); for (const p of parks) { assert.deepEqual(p.gates.map(g => g.out), [false, true]); assert.ok(p.levels >= 4 && p.spaces.length >= 8); } const most = parks.map(p => p.spaces.length * (p.levels + 1)); t.diagnostic(`spaces: ${most.join(', ')}`); assert.ok(Math.max(...most) > 450);
  const s = land.city!.stalls; let n = 0; for (let k = 0; k < s.length; k += 4) { const at = inside(parks, s[k], s[k + 1], s[k + 2]); if (!at) continue; n++; assert.ok(Math.abs(levelAt(land, s[k], s[k + 1], s[k + 2] + 0.5) - s[k + 2]) < 0.05, 'they stand on a floor');
    const { nose, tail, side } = kindOf(0).shape; for (const w of wallsOf(at.park)) { if (w.top < s[k + 2] + 0.2 || w.bottom > s[k + 2] + 1.9) continue; for (const a of [-tail, 0, nose]) for (const b of [-side, side]) assert.ok(Math.abs(s[k] + a * Math.cos(s[k + 3]) - w.x) > w.hx - 0.02 || Math.abs(s[k + 1] + b - w.y) > w.hy - 0.02, 'and in no wall'); } }
  t.diagnostic(`${n} cars are parked in them`); assert.ok(n > 300);
});
test('the way up and down has no steps and is high enough everywhere', () => {
  for (const p of parks) { const { up, down } = tour(p), way = line([...up, ...down.slice(1)]); let z = levelAt(land, way[0][0], way[0][1]), low = 9, top = 0; for (const [x, y] of way) { const next = levelAt(land, x, y, z + 0.5); assert.ok(Math.abs(next - z) < 0.19, `${p.name}: ${(next - z).toFixed(2)} m at ${x.toFixed(1)}, ${y.toFixed(1)}`); z = next; top = Math.max(top, z); low = Math.min(low, above(p, x, y, z + 0.5) - z); } assert.ok(low > STOREY - 0.12, `${p.name}: ${low.toFixed(2)}`); assert.ok(Math.abs(top - heightOf(p, p.levels)) < 0.02 && z < p.z + 0.3, 'up to the roof, and down on the street again'); }
});
/** Drives along it. How far it gets, and what that does to the car. */
async function drive(vehicle: string, no: number, from: 'up' | 'down', kmh: number, corners: number) {
  const p = parks[no], way = line(tour(p)[from].slice(0, corners)), start = way[0], h = Math.atan2(way[4][1] - start[1], way[4][0] - start[0]), z = from === 'down' ? heightOf(p, p.levels) : undefined, sim = await Sim.create(carOf(vehicle, 'fine'), preset, 0, DT, false, { x: start[0], y: start[1], heading: h, z }, undefined, { vehicle, aids: 'all', manual: false } as never);
  let at = 0, off = 0, high = -1e9, still = 0, time = 0; for (; time < 90 && still < 3 && at < way.length - 6; time += 0.01) { const w = sim.of(0), a = Math.atan2(w.hy, w.hx), v = w.vx * Math.cos(a) + w.vy * Math.sin(a); let best = 1e9; for (let i = at; i < Math.min(at + 12, way.length); i++) { const d = Math.hypot(way[i][0] - w.x, way[i][1] - w.y); if (d < best) { best = d; at = i; } } off = Math.max(off, best); const q = way[Math.min(way.length - 1, at + 7)], e = Math.atan2(q[1] - w.y, q[0] - w.x) - a, more = kmh / 3.6 - v; sim.controls({ ...NO_INPUT, gas: more > 0 ? Math.min(1, 0.15 + more * 0.5) : 0, brake: more < -0.7 ? Math.min(1, -more * 0.25) : 0, steer: Math.max(-1, Math.min(1, 2.2 * Math.atan2(Math.sin(e), Math.cos(e)))) }); sim.step(20); high = Math.max(high, sim.heightOf(0) - p.z); still = Math.abs(v) < 0.15 ? still + 0.01 : 0; }
  return { done: at >= way.length - 6, off, high, dent: sim.stats().dent, broken: sim.stats().brokenBeams, time, x: sim.of(0).x, y: sim.of(0).y, p };
}
for (const [vehicle, no, from, corners, floors] of [['sedan', 3, 'up', 10, 2], ['pickup', 4, 'up', 10, 2], ['sports', 1, 'down', 9, 6], ['suv', 6, 'down', 9, 5]] as [string, number, 'up' | 'down', number, number][]) test(`${vehicle}: ${from === 'up' ? 'in and up two floors' : 'from the roof down two floors'} in ${parks[no].name}`, async t => {
  const r = await drive(vehicle, no, from, 15, corners); t.diagnostic(`${r.time.toFixed(0)} s, up to ${r.high.toFixed(1)} m, ${r.off.toFixed(2)} m off the line, dent ${(r.dent * 100).toFixed(1)} cm`); assert.ok(r.done, 'it gets there'); assert.ok(r.high > floors * STOREY); assert.ok(r.dent < 0.01 && r.broken === 0 && r.off < 1.2);
});
test('a parked car on an upper floor becomes a real one there, and the one below it stays', async t => {
  const s = land.city!.stalls, all: number[] = []; for (let k = 0; k < s.length; k += 4) if (inside(parks, s[k], s[k + 1], s[k + 2])) all.push(k); const k = all.find(k => { const at = inside(parks, s[k], s[k + 1], s[k + 2])!; return at.level === 2 && all.some(q => q !== k && Math.hypot(s[q] - s[k], s[q + 1] - s[k + 1]) < 0.5 && s[q + 2] < s[k + 2]) && at.park === inside(parks, s[k] - 11 * Math.cos(s[k + 3]), s[k + 1] - 11 * Math.sin(s[k + 3]), s[k + 2])?.park; })!, // with the lane behind it
     below = all.filter(q => q !== k && Math.hypot(s[q] - s[k], s[q + 1] - s[k + 1]) < 3);
  const sim = await Sim.create(carOf('sedan', 'fine'), preset, 12, DT, false, { x: s[k] - 7 * Math.cos(s[k + 3]), y: s[k + 1] - 7 * Math.sin(s[k + 3]), heading: s[k + 3], z: s[k + 2] + 0.4 }, slotCars()), traffic = new Traffic(land, settled, 3); traffic.restart(s[k], s[k + 1]); traffic.setCount(0, sim, 60);
  for (let i = 0; i < 300; i++) { sim.step(20); traffic.ways!.time += 0.01; traffic.step(0.01, sim); } const real = [...traffic.ways!.parking.moved]; t.diagnostic(`real now: ${real.length}, ${below.length} on other floors right there`); assert.ok(real.includes(k / 4)); assert.ok(below.length && !below.some(q => real.includes(q / 4))); const c = (traffic as unknown as { parked: { stall: number; pz: number }[] }).parked.find(c => c.stall === k / 4)!; assert.ok(Math.abs(c.pz - s[k + 2]) < 0.4, `it stands ${(c.pz - s[k + 2]).toFixed(2)} m off its floor`);
});
test('the truck is too tall: it stops at the gate', async t => { const r = await drive('truck', 5, 'up', 15, 4), v = r.p.side > 0 ? r.p.y1 - r.y : r.y - r.p.y0; t.diagnostic(`its middle stays ${(-v).toFixed(1)} m outside, dent ${(r.dent * 100).toFixed(0)} cm`); assert.ok(!r.done && v < 0.5); });
