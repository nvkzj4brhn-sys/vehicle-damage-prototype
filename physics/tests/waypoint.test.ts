// The way to a place picked on the map: on every map from anywhere to anywhere, on the ground, in one piece and never against a one-way road; and a driver who follows it, leaves it or turns round.
import assert from 'node:assert/strict';
import test from 'node:test';
import { levelAt } from '../../web/src/city.ts';
import { jointsOf } from '../../web/src/crossways.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { groundAt, RAMP, type Land } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { parkLand, Sim } from '../../web/src/sim.ts';
import { Net, Pilot, type Goal } from '../../web/src/waypoint.ts';

const dice = (seed: number) => () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
const NAMES: [string, number][] = [['park', 0], ['city', 2], ['offroad', 3], ['region', 4]], nets = new Map<number, { land: Land; net: Net }>();
async function netOf(id: string, map: number) { let n = nets.get(map); if (n) return n; const p = PRESETS.find(p => p.id === id) ?? PRESETS.find(p => p.park && !p.race && !p.rough && !p.city)!; await Sim.create(carOf('sedan', 'basic'), p, 0); const land = parkLand(map)!; nets.set(map, n = { land, net: new Net({ ...land, joints: jointsOf(land) }) }); return n; }
const anyOn = (land: Land, d: () => number) => { const all = land.roads.map(r => r.points.length / 3), sum = all.reduce((a, b) => a + b, 0); let u = d() * sum, road = 0; while (u > all[road]) u -= all[road++]; const i = Math.min(all[road] - 2, Math.max(1, Math.floor(u))); return { road, i }; };

for (const [id, map] of NAMES) test(`${id}: there is a way from anywhere to anywhere`, async () => {
  const { land, net } = await netOf(id, map), d = dice(7 + map), level = (x: number, y: number, z: number) => (land.city ? levelAt(land, x, y, z + 1) : groundAt(land.height, x, y, [0, 0, 0])[0]); let gap = 0, up = 0, none = 0, slowest = 0, against = 0, sharp = 0; const where: Record<string, string> = {};
  for (let k = 0; k < 150; k++) {
    const a = anyOn(land, d), b = anyOn(land, d), p = land.roads[a.road].points, i = a.i * 3, dir = land.roads[a.road].oneway || d() < 0.5 ? 1 : -1, l = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]), from = { x: p[i], y: p[i + 1], z: p[i + 2], hx: (p[i + 3] - p[i]) / l * dir, hy: (p[i + 4] - p[i + 1]) / l * dir };
    const t0 = performance.now(), t = net.trip(from, { ...b, off: 0 }); slowest = Math.max(slowest, performance.now() - t0); if (!t) { none++; where.none ??= `${land.roads[a.road].name} to ${land.roads[b.road].name}`; continue; } const q = t.line, e = land.roads[b.road].points, name = `${land.roads[a.road].name} to ${land.roads[b.road].name}`;
    assert.ok(Math.hypot(q[q.length - 3] - e[b.i * 3], q[q.length - 2] - e[b.i * 3 + 1]) < 14, `${name} ends elsewhere`); assert.ok(t.turns.every((s, k) => !k || s.far >= t.turns[k - 1].far));
    for (let o = 3; o < q.length; o += 3) { const g = Math.hypot(q[o] - q[o - 3], q[o + 1] - q[o - 2]); if (g > gap) { gap = g; where.gap = name; } if (o % 9 === 0) { const h = Math.abs(level(q[o], q[o + 1], q[o + 2]) - q[o + 2]); if (h > up) { up = h; where.up = `${name} at ${q[o].toFixed(0)}, ${q[o + 1].toFixed(0)}`; } } if (o > 3 && g > 1) { const w = Math.hypot(q[o - 3] - q[o - 6], q[o - 2] - q[o - 5]); if (w > 1) { const c = ((q[o] - q[o - 3]) * (q[o - 3] - q[o - 6]) + (q[o + 1] - q[o - 2]) * (q[o - 2] - q[o - 5])) / g / w; if (c < 0) { sharp++; where.sharp ??= `${name} at ${q[o].toFixed(0)}, ${q[o + 1].toFixed(0)}`; } } } }
    for (const r of land.roads) if (r.oneway && r.kind === RAMP) { const m = Math.floor(r.points.length / 6) * 3, tx = r.points[m + 3] - r.points[m], ty = r.points[m + 4] - r.points[m + 1]; for (let o = 0; o + 3 < q.length; o += 3) if (Math.hypot(q[o] - r.points[m], q[o + 1] - r.points[m + 1]) < 2 && Math.abs(q[o + 2] - r.points[m + 2]) < 2 && (q[o + 3] - q[o]) * tx + (q[o + 4] - q[o + 1]) * ty < 0) against++; }
  }
  const all = JSON.stringify({ gap, up, none, slowest, against, sharp, where }); assert.equal(none, 0, all); assert.equal(against, 0, all); assert.ok(gap < 9 && up < 2 && sharp < 20 && slowest < 100, all); // sharp: where a trip begins right before a corner; up: boulders stand on the long road
});

test('a driver who follows the way arrives; the distance only shrinks, and every turn is announced', async () => {
  const { land, net } = await netOf('city', 2), d = dice(3); let trips = 0;
  for (let k = 0; k < 25; k++) {
    const a = anyOn(land, d), b = anyOn(land, d), p = land.roads[a.road].points, i = a.i * 3, l = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]), me = { x: p[i], y: p[i + 1], z: p[i + 2], hx: (p[i + 3] - p[i]) / l, hy: (p[i + 4] - p[i + 1]) / l, v: 14 }, e = land.roads[b.road].points, goal: Goal = { x: e[b.i * 3], y: e[b.i * 3 + 1], name: '', end: { ...b, off: 0 } }, pilot = new Pilot(net);
    let there = pilot.look(me, goal, 0.2); const first = pilot.trip!, turns = new Set<number>(); let was = Infinity, at = 0; for (let n = 0; n < 6000 && !there; n++) { at += 2.8; let o = 0; while (o < first.gone.length - 2 && first.gone[o + 1] < at) o++; const q = first.line, r = o * 3, m = Math.hypot(q[r + 3] - q[r], q[r + 4] - q[r + 1]) || 1, u = Math.min(1, (at - first.gone[o]) / m); Object.assign(me, { x: q[r] + (q[r + 3] - q[r]) * u, y: q[r + 1] + (q[r + 4] - q[r + 1]) * u, z: q[r + 2], hx: (q[r + 3] - q[r]) / m, hy: (q[r + 4] - q[r + 1]) / m }); there = pilot.look(me, goal, 0.2); assert.equal(pilot.trip, first, 'a new way although it was followed'); assert.ok(pilot.far <= was + 0.5, `${pilot.far} after ${was}`); was = pilot.far; if (pilot.next) turns.add(Math.round(pilot.next.far + pilot.at)); }
    assert.ok(there, `${was} m before the end`); assert.ok(turns.size >= new Set(first.turns.map(t => Math.round(t.far))).size - 1); trips++;
  }
  assert.equal(trips, 25);
});

test('who takes another road, or drives the wrong way, gets a new way', async () => {
  const { net } = await netOf('park', 0), start = net.nearest(-900, 0)!, [x, y, z] = net.place(start), end = net.nearest(900, 700)!, goal: Goal = { x: 900, y: 700, name: '', end }, pilot = new Pilot(net), me = { x, y, z, hx: 1, hy: 0, v: 14 }; pilot.look(me, goal, 0.2); const first = pilot.trip!; assert.ok(first.far > 1500);
  const o = 60 * 3, q = first.line; for (let k = 0; k < 40; k++) { const i = o - k * 3; Object.assign(me, { x: q[i], y: q[i + 1], z: q[i + 2], hx: -(q[i + 3] - q[i]) / 4, hy: -(q[i + 4] - q[i + 1]) / 4 }); pilot.look(me, goal, 0.2); } assert.notEqual(pilot.trip, first); assert.ok(pilot.far > 0);
  const again = pilot.trip; for (let k = 0; k < 12; k++) { me.x += 14; me.y -= 14; pilot.look(me, goal, 0.2); } assert.notEqual(pilot.trip, again);
});
