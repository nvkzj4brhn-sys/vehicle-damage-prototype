// The whole region: the city, the nature park, the canyon and the motor park lie side by side without a gap or a step, cars drive across the borders, a highway joins all four, the traffic uses both passes both ways, and the fire truck comes out of the city.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Brigade } from '../../web/src/brigade.ts';
import { levelAt } from '../../web/src/city.ts';
import { LINK } from '../../web/src/crossways.ts';
import { Fire, type Fuelled } from '../../web/src/fire.ts';
import { slotCars } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { ASPHALT, HALF, HIGHWAY, keepIn, placeIn, SIDE } from '../../web/src/land.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { EAST, gaps, MOTOR, SOUTH, STRIP_AT } from '../../web/src/region.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { settle, Traffic, type Driver } from '../../web/src/traffic.ts';

const alone: Preset = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, region = PRESETS.find(p => p.id === 'region')!, car = carOf('sedan', 'basic');
const settled = await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v))); await Sim.create(car, region, 0);
const land = parkLand(4)!, [park, dry, motor] = land.areas!, first = park.road - 2, [east, south] = land.roads.slice(first, park.road);

test('the four maps meet without a step', () => {
  assert.equal(gaps.length, 8); for (const k of [0, 2]) assert.ok(gaps[k] < 2.5, `they were ${gaps[k].toFixed(2)} m apart before`);
  let worst = 0; for (let k = 0; k < SIDE; k++) worst = Math.max(worst, Math.abs(land.height[k * SIDE + SIDE - 1] - park.land.height[k * SIDE]), Math.abs(land.height[k] - dry.land.height[(SIDE - 1) * SIDE + k]), Math.abs(park.land.height[k] - motor.land.height[(SIDE - 1) * SIDE + k]), Math.abs(dry.land.height[k * SIDE + SIDE - 1] - motor.land.height[k * SIDE])); assert.ok(worst < 1e-3, `${worst} m`);
  for (const [r, axis, sign] of [[east, 0, 1], [south, 1, -1]] as const) for (let i = 3; i < r.points.length; i += 3) { const [x, y, z] = r.points.subarray(i, i + 3); assert.ok(Math.hypot(x - r.points[i - 3], y - r.points[i - 2]) < 2.6); if (Math.abs(sign * r.points[i + axis] - HALF) < 12) assert.ok(Math.abs(levelAt(land, x, y) - z) < 0.35, `${r.name}, ${x.toFixed(0)}, ${y.toFixed(0)}: ${(levelAt(land, x, y) - z).toFixed(2)} m`); }
});

test('a place belongs to one of the four maps, and nobody gets out of them', () => {
  assert.equal(placeIn(land, 10, 20).land, land); assert.deepEqual(placeIn(land, EAST[0] + 5, 7), { land: park.land, x: 5, y: 7 }); assert.deepEqual(placeIn(land, 5, SOUTH[1] + 7), { land: dry.land, x: 5, y: 7 }); assert.deepEqual(placeIn(land, MOTOR[0] + 5, MOTOR[1] + 7), { land: motor.land, x: 5, y: 7 });
  assert.deepEqual(keepIn(true, 2000, EAST[0], SOUTH[1]), [EAST[0], SOUTH[1]]); assert.deepEqual(keepIn(true, 2000, 9000, 9000), [EAST[0] + 2000, 2000]); assert.deepEqual(keepIn(true, 2000, -9000, -9000), [-2000, SOUTH[1] - 2000]);
});

test('the roads are one network: the boulevard goes over into the pass, and that ends at the highway of the park', () => {
  const { meetings } = land.city!; assert.equal(meetings.length, land.roads.length); meetings.forEach((list, a) => { for (const m of list) assert.ok(meetings[m.other].some(q => q.other === a && q.i === m.j && q.j === m.i && q.node === m.node), `${land.roads[a].name} meets ${land.roads[m.other].name}, but not the other way round`); });
  const ends = meetings[first]; assert.equal(ends.length, 3); assert.equal(land.roads[ends.find(m => m.node === LINK)!.other].name, 'Grand Boulevard'); assert.ok(ends.some(m => m.node !== LINK && land.roads[m.other].kind === HIGHWAY)); assert.ok(ends.some(m => land.roads[m.other].name === 'City Link')); assert.equal(land.roads[first].kind, ASPHALT);
});

test('the other pass goes from the city to the dirt roads of the canyon; the trails and the road full of obstacles are not for the traffic', () => {
  const { meetings } = land.city!, name = (r: number) => land.roads[r].name; assert.deepEqual(meetings[first + 1].map(m => name(m.other)).sort(), ['Canyon Link', 'Central Boulevard', 'Crest Road']); assert.equal(meetings[first + 1].filter(m => m.node === LINK).length, 1);
  assert.deepEqual(land.roads.map((_, r) => r).filter(r => r >= dry.road && r < motor.road && meetings[r].length).map(name).sort(), ['Canyon Loop', 'Crest Road', 'East Road']); const nodes = new Map<number, string>(); meetings.slice(first).flat().forEach(m => { if (m.node !== LINK) nodes.set(m.node, ''); }); assert.ok(nodes.size > 20);
});

test('a highway joins the city, the park, the canyon, the race track and the drag strip, and none of it is steep', () => {
  const { meetings } = land.city!, late = land.roads.slice(motor.road), at = (name: string) => land.roads.findIndex(r => r.name === name), meets = (a: string, b: string) => assert.ok(meetings[at(a)].some(m => m.other === at(b)), `${a} does not meet ${b}`);
  assert.deepEqual(late.map(r => r.name), ['Four Corners Highway', 'City Link', 'Park Link', 'Canyon Link', 'Raceway Link', 'Raceway Road']); assert.ok(late[0].closed && late[0].kind === HIGHWAY);
  for (const link of ['City Link', 'Park Link', 'Canyon Link', 'Raceway Link']) meets(link, 'Four Corners Highway'); meets('City Link', east.name); meets('Canyon Link', south.name); meets('Raceway Link', 'Raceway Road'); assert.ok(meetings[at('Park Link')].length > 1 && meetings[at('Raceway Road')].length > 1);
  for (const r of late) { let steep = 0, off = 0; for (let i = 3; i < r.points.length; i += 3) { const [x, y, z] = r.points.subarray(i, i + 3), l = Math.hypot(x - r.points[i - 3], y - r.points[i - 2]); if (l < 0.5) continue; steep = Math.max(steep, Math.abs(z - r.points[i - 1]) / l); off = Math.max(off, Math.abs(levelAt(land, x, y) - z)); } assert.ok(steep < (r.closed ? 0.055 : 0.13), `${r.name}: ${(steep * 100).toFixed(1)}%`); assert.ok(off < 0.6, `${r.name}: ${off.toFixed(2)} m`); }
  const strip = land.extra!.find(r => r.name === 'Drag strip')!; assert.equal(land.extra![0].name, 'Circuit'); for (let x = STRIP_AT.x - 40; x < STRIP_AT.x + 840; x += 7) assert.ok(Math.abs(levelAt(land, MOTOR[0] + x, MOTOR[1] + STRIP_AT.y) - STRIP_AT.z) < 0.05, `the strip is not level at ${x}`); assert.ok(strip.points.length > 300);
});

for (const [r, from, axis, name] of [[east, 330, 0, 'park'], [south, 400, 1, 'canyon']] as const) test(`a car drives across the border to the ${name} without a bump`, async () => {
  const p = r.points, at = (i: number) => { const o = i * 3, ex = p[o + 3] - p[o], ey = p[o + 4] - p[o + 1], l = Math.hypot(ex, ey); return { x: p[o] + 1.7 * ey / l, y: p[o + 1] - 1.7 * ex / l, z: p[o + 2], heading: Math.atan2(ey, ex) }; }; let i = from; while (Math.abs(Math.abs(p[i * 3 + axis]) - HALF) > 70) i++;
  const sim = await Sim.create(car, region, 65, DT, false, at(i), [], { vehicle: 'sedan', aids: 'all', manual: false }), side = Math.sign(p[i * 3 + axis]); let least = 9, most = -9, off = 0, t = 0;
  for (; t < 1500 && Math.abs(sim.of(0)[axis ? 'y' : 'x']) < HALF + 60; t++) {
    const w = sim.of(0), v = Math.hypot(w.vx, w.vy); while ((at(i).x - w.x) * w.hx + (at(i).y - w.y) * w.hy < 0) i++; const b = at(i + 9), h = Math.atan2(w.hy, w.hx), e = Math.atan2(b.y - w.y, b.x - w.x) - h; sim.controls({ ...NO_INPUT, gas: v < 18 ? 0.6 : 0.1, steer: Math.max(-1, Math.min(1, 2.5 * Math.atan2(Math.sin(e), Math.cos(e)))) }); sim.step(20);
    const a = at(i); off = Math.max(off, Math.abs((w.x - a.x) * Math.sin(a.heading) - (w.y - a.y) * Math.cos(a.heading))); if (t > 150) { const up = sim.heightOf(0) - a.z; least = Math.min(least, up); most = Math.max(most, up); }
  }
  assert.ok(side * sim.of(0)[axis ? 'y' : 'x'] > HALF + 50, `came as far as ${sim.of(0).x.toFixed(0)}, ${sim.of(0).y.toFixed(0)}`); assert.ok(most - least < 0.4 && off < 1.8, `its height over the road was ${least.toFixed(2)} to ${most.toFixed(2)} m, and it was up to ${off.toFixed(1)} m off its lane`);
});

for (const [name, x, y, least] of [['the edge of the city towards the park', 1600, 128, 2], ['the edge of the city towards the canyon', -76, -1380, 2], ['the end of the pass in the canyon', -340, -3890, 4], ['the junction of the highway with the link to the city', 1510, -1420, 2]] as const) test(`the traffic crosses ${name} both ways, stays on the ground and does not get stuck`, () => {
  const ring = x > 1505 && y < -1400, edge = y < -3000 ? dry.road : first, inside = (road: number) => ring ? road === motor.road : road >= edge && (y >= -3000 || road < motor.road), t = new Traffic(land, settled, 2), was = new Map<Driver, { x: number; y: number; road: number; n: number; still: number }>(); let out = 0, back = 0, jump = 0, up = 0, longest = 0, crowd = 0; const big = new Set<string>(), wild = new Set<string>(); t.restart(x, y); t.setCount(60);
  const eye = t as unknown as { mine: { x: number; y: number }[] };
  for (let k = 0; k < 200 * 20; k++) { eye.mine[0] = { x, y }; t.ways!.time += 0.05; t.step(0.05); for (const c of t.cars) { if (c.off) { was.delete(c); continue; } const road = c.on[c.near], o = was.get(c), lit = c.stops.some(s => s.light >= 0 && s.at - c.at < 90); if (o && o.n === c.replaced) { jump = Math.max(jump, Math.hypot(c.px - o.x, c.py - o.y) - c.v * 0.05); if (!inside(o.road) && inside(road)) out++; if (inside(o.road) && !inside(road)) back++; } const still = o && o.n === c.replaced && c.v < 0.3 && !lit ? o.still + 0.05 : 0; longest = Math.max(longest, still); was.set(c, { x: c.px, y: c.py, road, n: c.replaced, still }); if (road >= first && k % 20 === 0) up = Math.max(up, Math.abs(c.pz - levelAt(land, c.px, c.py))); if (c.type.heavy && (road === first + 1 || road >= dry.road && road < motor.road)) big.add(land.roads[road].name); if (road >= dry.road && road < motor.road && !['Canyon Loop', 'Crest Road', 'East Road'].includes(land.roads[road].name)) wild.add(land.roads[road].name); } crowd = Math.max(crowd, t.cars.filter(c => !c.off && c.on[c.near] >= dry.road && c.on[c.near] < motor.road).length); }
  assert.ok(out >= least && back >= least, `${out} out, ${back} back`); assert.deepEqual([...big, ...wild], []); assert.ok(crowd < 30, `${crowd} at once in the canyon`); assert.ok(jump < 0.5, `one jumped ${jump.toFixed(1)} m`); assert.ok(up < 0.5, `one was ${up.toFixed(2)} m off the ground`); assert.ok(longest < 45, `one stood for ${longest.toFixed(0)} s`);
});

test('a car burns on the pass: the fire truck finds its way out of the city and puts it out', async () => {
  const i = 150, p = east.points, a = Math.atan2(p[i * 3 + 4] - p[i * 3 + 1], p[i * 3 + 3] - p[i * 3]), at = { x: p[i * 3] + 1.6 * Math.sin(a), y: p[i * 3 + 1] - 1.6 * Math.cos(a), heading: a }, sim = await Sim.create(car, region, 0, DT, false, at, slotCars()), t = new Traffic(land, settled, 5), b = new Brigade(land, t), fire = new Fire(3), cars = function* (): Generator<Fuelled> { yield { car: 0, key: 'c0', vehicle: 'sedan', file: car }; };
  t.brigade = b; sim.fuel(true); sim.controls({ ...NO_INPUT, handbrake: 1 }); t.restart(at.x, at.y); t.setCount(30); let time = 0, came = 0, over = 0, near = 1e9; const roads = new Set<number>();
  for (; time < 130 && !over; time += 0.01) { if (Math.abs(time - 1) < 0.004) fire.light(0, 0.5); sim.step(20); fire.step(0.01, sim, cars); b.step(0.01, sim, fire, true); t.ways!.time += 0.01; t.step(0.01, sim); const c = b.truck; if (c) { came ||= time; roads.add(c.on[c.near]); near = Math.min(near, Math.hypot(c.px - at.x, c.py - at.y)); } if (time > 2 && !fire.burning) over = time; }
  assert.ok(came && near < 60 && over, `came after ${came.toFixed(0)} s, as near as ${near.toFixed(0)} m, out after ${over.toFixed(0)} s, over ${[...roads].map(r => land.roads[r].name).join(', ')}`);
});
