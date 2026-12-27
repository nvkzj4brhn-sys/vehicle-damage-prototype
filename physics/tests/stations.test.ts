// Gas stations in the city: how many there are, that a car can stand beside every pump, and that a pushed-over pump gives nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { propsOf } from '../../web/src/cityprops.ts';
import { pourOf, tankOf } from '../../web/src/fuel.ts';
import { fuelFaults } from '../../web/src/fuelpanel.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, parkLand, Sim } from '../../web/src/sim.ts';
import { inlets, Stations } from '../../web/src/stations.ts';
import { KIND } from './which.ts';

const city = PRESETS.find(p => p.id === 'city')!, car = carOf(KIND, 'fine'), tank = tankOf(KIND);
await Sim.create(carOf('sedan', 'fine'), city, 0); const land = parkLand(2)!, all = new Stations(land);

test('the city has gas stations in every part, with their pumps numbered as the physics numbers its pieces', () => {
  assert.ok(all.places.length >= 15 && all.pumps.length >= 60, `${all.places.length} stations, ${all.pumps.length} pumps`);
  const pieces = propsOf(land).flatMap(f => f.pieces); for (const p of all.pumps) assert.equal(pieces[p.piece].look, 'pump');
  for (const [k, [x, y]] of all.places.entries()) { const own = all.pumps.filter(p => p.station === k); assert.ok(own.length >= 4 && own.every(p => Math.hypot(p.x - x, p.y - y) < 30)); }
  for (const [x, y] of [[-600, -600], [-600, 600], [600, 600], [600, -600], [131, -135]]) assert.ok(all.nearest(x, y)!.far < 900, `${x}, ${y}: ${all.nearest(x, y)!.far.toFixed(0)} m`);
});

test('beside a pump the hose reaches the filler cap on either side, some way off it does not', { skip: !tank && 'no tank' }, async t => {
  const caps = inlets(car).map(i => car.nodes[i].pos); assert.ok(caps[0][1] > 0.5 && caps[1][1] < -0.5, 'on the outside'); t.diagnostic(`caps at ${caps.map(c => c.map(v => v.toFixed(2)).join()).join(' and ')}`);
  let most = 0; for (const k of [0, 9, all.pumps.length - 5, all.pumps.length - 1]) {
    const p = all.pumps[k], side = [1, -1].find(s => !all.pumps.some(q => q !== p && Math.hypot(q.x - (p.x + 2.4 * s * Math.cos(p.yaw)), q.y - (p.y + 2.4 * s * Math.sin(p.yaw))) < 1.6)) ?? 1, way = p.yaw + Math.PI / 2, beside = 1.55 + car.nodes.reduce((m, n) => Math.max(m, n.pos[1]), 0);
    const sim = await Sim.create(car, city, 0, DT, false, { x: p.x + side * beside * Math.cos(p.yaw), y: p.y + side * beside * Math.sin(p.yaw), heading: way }); sim.fuel(true); sim.drain(tank!.size * 0.3); sim.step(600);
    const now = all.reach(car, sim.positions(), 0, -1, sim.stirred()); assert.ok(now >= 0 && all.pumps[now].station === p.station, `pump ${k}: ${now}`);
    const from = sim.stats().fuel; sim.fill(pourOf(tank!)); sim.step(2000); const got = sim.stats().fuel - from; assert.ok(Math.abs(got - pourOf(tank!)) < 0.05 * pourOf(tank!), `${got.toFixed(2)} in a second`); most = Math.max(most, got);
    const gone = Float32Array.from(all.pumps.filter(q => q.station === p.station).flatMap(q => [q.piece, q.x, q.y, q.z, Math.SQRT1_2, 0, 0, Math.SQRT1_2])); assert.equal(all.reach(car, sim.positions(), 0, now, gone), -1, 'all of them lie on their side');
    const next = all.nearest(p.x, p.y, gone)!; assert.ok(next.far > 60, 'the next station is another one');
  }
  const far = await Sim.create(car, city, 0, DT, false, { x: 131.7, y: -135, heading: 0 }); assert.equal(all.reach(car, far.positions(), 0, -1), -1);
});

test('what is wrong with the fuel is said in words', () => {
  const t = tankOf('sedan')!, s = (fuel: number, drips = 0) => ({ fuel, drips }) as Parameters<typeof fuelFaults>[0];
  assert.deepEqual(fuelFaults(s(40), t), []); assert.deepEqual(fuelFaults(s(-1), t), []); assert.deepEqual(fuelFaults(s(40), undefined), []);
  assert.match(fuelFaults(s(0), t, 423)[0], /^Out of fuel\. Next gas station: 420 m\. Repair/); assert.match(fuelFaults(s(0.3), t)[0], /sputters/); assert.match(fuelFaults(s(30, 0.2), t)[0], /12 L a minute, empty in 3 min/); assert.match(fuelFaults(s(0.01), tankOf('limo'))[0], /Battery empty/);
});
