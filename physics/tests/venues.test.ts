// Gas stations, motels, farms and so on beside the roads of the park, of the canyon and of the region: that they are there, that nothing stands in their way, and that one can fuel up and crash there.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pourOf, tankOf } from '../../web/src/fuel.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { groundAt, HALF_WIDTH, type Land } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { roadside } from '../../web/src/roadside.ts';
import { DT, parkLand, Sim } from '../../web/src/sim.ts';
import { Stations } from '../../web/src/stations.ts';
import { doorOf, hangingOf, levelOf, venuesOf, type Venue } from '../../web/src/venues.ts';

const car = carOf('sedan', 'fine'), presets = Object.fromEntries(PRESETS.map(p => [p.id, p])), spot = (v: Venue, x: number, y: number, turn = 0) => ({ x: v.x + Math.cos(v.yaw) * x - Math.sin(v.yaw) * y, y: v.y + Math.sin(v.yaw) * x + Math.cos(v.yaw) * y, heading: v.yaw + turn });
/** The world of a map: only one of them exists at a time. */
const open = async (id: string, map: number) => { await Sim.create(car, presets[id], 0); return parkLand(map)!; };
/** The hardest knock so far, in g. */
const knock = (sim: Sim) => sim.reports(sim.positions(), sim.strain())[0].peakG;
const inside = (v: Venue, x: number, y: number, more = 0) => { const X = x - v.x, Y = y - v.y, a = Math.cos(v.yaw) * X + Math.sin(v.yaw) * Y, b = Math.cos(v.yaw) * Y - Math.sin(v.yaw) * X; return Math.abs(a) < v.half + more && b > -more && b < v.deep + more; };

for (const [id, map, count, gas] of [['park', 0, 9, 3], ['offroad', 3, 6, 2], ['region', 4, 18, 6]] as const) test(`${id}: ${count} places, ${gas} of them gas stations, on level ground and with nothing in the way`, async () => {
  const land = await open(id, map), all = venuesOf(land), stations = new Stations(land); assert.equal(all.length, count); assert.equal(all.filter(v => v.sort === 'gas').length, gas); assert.equal(new Set(all.map(v => v.name)).size, count); assert.ok(new Set(all.map(v => v.sort)).size >= 3);
  for (const v of all.filter(v => v.sort === 'gas')) { const own = stations.pumps.filter(p => inside(v, p.x, p.y)); assert.equal(own.length, 4, v.name); const at = stations.nearest(...doorOf(v))!; assert.ok(at.far < 12, `${v.name}: ${at.far}`); }
  for (const part of [{ land, dx: 0, dy: 0 }, ...(land.areas ?? [])]) {
    const l: Land = part.land, signs = land.areas && l === land ? [] : roadside(l).signs; for (const v of l.venues ?? []) {
      for (const s of signs) assert.ok(!inside(v, s.x, s.y), `${v.name}: a sign`); for (const w of l.walls) assert.ok(!inside(v, w.x, w.y, 1), `${v.name}: a wall`);
      for (let q = 0; q < l.trees.length; q += 3) if (l.trees[q + 2] > 0) assert.ok(!inside(v, l.trees[q], l.trees[q + 1], l.trees[q + 2]), `${v.name}: a tree`);
      for (const r of l.roads) for (let i = 0; i < r.points.length; i += 3) assert.ok(!inside(v, r.points[i], r.points[i + 1], -0.5), `${v.name}: ${r.name}`);
      let worst = 0; for (let a = -v.half; a <= v.half; a += 3) for (let b = 0; b <= 12; b += 3) { const p = spot(v, a, b); worst = Math.max(worst, Math.abs(groundAt(l.height, p.x, p.y)[0] - levelOf(v, a))); } assert.ok(worst < 0.5, `${v.name}: ${worst.toFixed(2)} m`);
      let near = 99; for (const r of land.roads) for (let i = 0; i < r.points.length; i += 3) near = Math.min(near, Math.hypot(r.points[i] - v.x - part.dx, r.points[i + 1] - v.y - part.dy) - HALF_WIDTH[r.kind]); assert.ok(Math.abs(near) < 0.8, `${v.name}: ${near.toFixed(1)} m from the edge of its road`);
    }
  }
});

test('race track and city stay as they are', async () => { assert.equal(venuesOf(await open('track', 1)).length, 0); assert.equal(venuesOf(await open('city', 2)).length, 0); });

for (const [id, map, name] of [['park', 0, 'East Gate Fuel'], ['offroad', 3, 'Long Haul Fuel'], ['region', 4, 'Canyon Pass Fuel']] as const) test(`${id}: from the road to a pump at ${name}, fill up, then knock the pump over`, async t => {
  const land = await open(id, map), v = venuesOf(land).find(v => v.name === name)!, all = new Stations(land), tank = tankOf('sedan')!, wide = Math.max(...car.nodes.map(n => n.pos[1]));
  const arrive = await Sim.create(car, presets[id], 25, DT, false, spot(v, -13.5, -4, Math.PI / 2)); arrive.fuel(true); arrive.step(2000); const p = arrive.positions(); assert.ok(inside(v, p[0], p[1]), 'it is in the yard'); assert.ok(knock(arrive) < 4, `nothing in the way: ${knock(arrive).toFixed(1)} g`);
  const beside = await Sim.create(car, presets[id], 0, DT, false, spot(v, -8.5 - 0.35 - wide - 0.7, 12, Math.PI / 2)); beside.fuel(true); beside.drain(20); beside.step(600); const k = all.reach(car, beside.positions(), 0, -1, beside.stirred()); assert.ok(k >= 0 && inside(v, all.pumps[k].x, all.pumps[k].y), `pump ${k}`); const from = beside.stats().fuel; beside.fill(pourOf(tank)); beside.step(2000); assert.ok(Math.abs(beside.stats().fuel - from - pourOf(tank)) < 0.05 * pourOf(tank));
  const hit = await Sim.create(car, presets[id], 45, DT, false, spot(v, -19.5, 12, 0)); hit.step(2400); const lies = hit.stirred()!; let gone = 0; for (let o = 0; o < lies.length; o += 8) if (all.pumps.some(q => q.piece === lies[o] && inside(v, q.x, q.y) && Math.hypot(q.x - lies[o + 1], q.y - lies[o + 2]) > 0.3)) gone++; assert.ok(gone >= 1, 'the piece that flew off is the one the map takes for that pump'); t.diagnostic(`${gone} pumps gone`);
});

test('walls stop a car, the roof over the pumps lets a truck through', async t => {
  const land = await open('park', 0), v = venuesOf(land).find(v => v.name === 'West Gate Fuel')!, roof = hangingOf(land); assert.equal(roof.length, 3);
  const wall = await Sim.create(car, presets.park, 60, DT, false, spot(v, 0.5, 20, Math.PI / 2)); wall.step(1600); const p = wall.positions(); let far = -99; for (let i = 0; i < car.nodes.length; i++) far = Math.max(far, (p[i * 3] - v.x) * -Math.sin(v.yaw) + (p[i * 3 + 1] - v.y) * Math.cos(v.yaw)); assert.ok(far < 25.9 && far > 24, `the front stops at the shop, which begins at 25.5: ${far.toFixed(2)}`); const crash = wall.reports(p, wall.strain())[0]; t.diagnostic(`wall: front at ${far.toFixed(2)}, hit at ${(crash.hitSpeed * 3.6).toFixed(0)} km/h, ${crash.peakG.toFixed(0)} g`); assert.ok(crash.hitSpeed > 12);
  const truck = carOf('truck', 'fine'), sim = await Sim.create(truck, presets.park, 30, DT, false, spot(v, -4, 0, Math.PI / 2)); sim.step(3000); const q = sim.positions(), high = Math.max(...Array.from({ length: truck.nodes.length }, (_, i) => q[i * 3 + 2])) - v.z, on = (q[0] - v.x) * -Math.sin(v.yaw) + (q[1] - v.y) * Math.cos(v.yaw); t.diagnostic(`truck ${high.toFixed(2)} m high at ${on.toFixed(1)}`); assert.ok(on > 8, 'under the roof'); assert.ok(knock(sim) < 4, `${knock(sim).toFixed(1)} g`);
});
