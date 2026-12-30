// The police chase as a game: runaways that keep to the roads, spike strips, road blocks on demand, arrests, and being chased with a rising wanted level.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotCars } from '../../web/src/fleet.ts';
import { PATROLS } from '../../web/src/police.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { NEW_CAR, PATROL_KIT, Pursuit, type PursuitSetup } from '../../web/src/pursuit.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type Controls } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';

const alone = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, settled = await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v)));
/** The player on a main road of this map, with so many others. */
async function begin(id: 'park' | 'city', setup: Partial<PursuitSetup>, seed = 1, cars = 30, kmh = 0) {
  const preset = PRESETS.find(p => p.id === id)!; await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(id === 'park' ? 0 : 2)!, r = land.roads.find(q => q.kind === (id === 'park' ? 0 : 6))!, p = r.points, i = 180, heading = Math.atan2(p[i + 4] - p[i + 1], p[i + 3] - p[i]), off = id === 'park' ? 7.8 : 5, at = { x: p[i] + Math.sin(heading) * off, y: p[i + 1] - Math.cos(heading) * off, heading, z: p[i + 2] };
  const sim = await Sim.create(carOf('sedan', 'basic'), preset, kmh, DT, false, at, slotCars(), { vehicle: 'sedan', aids: 'all', manual: false }), traffic = new Traffic(land, settled, seed); sim.suffers(true); traffic.restart(at.x, at.y); traffic.setPolice(PATROLS); traffic.setCount(cars, undefined, 60);
  const it = new Pursuit({ role: 'police', hard: 1, help: 0, count: 2, ...setup }, traffic); const run = (seconds: number, until: () => boolean | void = () => {}, c: Partial<Controls> = {}) => { sim.controls({ ...NO_INPUT, ...c }); for (let k = 0; k < seconds * 100; k++) { sim.step(20); if (traffic.ways) traffic.ways.time += 0.01; it.step(0.01, sim); traffic.step(0.01, sim); if (until()) return k / 100; } return seconds; };
  return { sim, traffic, police: traffic.police, it, run, land };
}

for (const id of ['park', 'city'] as const) test(`${id}: runaways are fast, keep to the roads and go on at junctions`, async t => {
  let way = 0, time = 0, off = 0, looks = 0; const roads = new Set<string>(); for (const seed of [1, 2, 3]) { const g = await begin(id, {}, seed); g.run(6, () => !!g.police.prey); const c = g.police.prey!; assert.ok(c, 'somebody runs'); assert.ok(!c.cop); let x = c.px, y = c.py; g.run(30, () => { if (g.police.prey !== c) return true; way += Math.hypot(c.px - x, c.py - y); x = c.px; y = c.py; time += 0.01; looks++; if (Math.abs(c.aside) > 6) off++; roads.add(String(c.on[c.near])); }); g.it.end(); assert.equal(g.police.prey, undefined); assert.equal(g.traffic.guests.length, 0); }
  t.diagnostic(`${(way / time * 3.6).toFixed(0)} km/h on average, ${(off / looks * 100).toFixed(1)}% of the time off its way, ${roads.size} roads`); assert.ok(way / time > (id === 'park' ? 14 : 8.5), 'fast'); assert.ok(off / looks < 0.08, 'on the road'); assert.ok(roads.size > (id === 'park' ? 1 : 3));
});

test('a spike strip makes it slow, a road block stands across the road and goes away again', async t => {
  const g = await begin('park', {}, 1, 0, 60); g.run(6, () => !!g.police.prey); const c = g.police.prey!; g.run(3); let no = g.it.call('spike'); for (let k = 0; k < 6 && no; k++) { t.diagnostic(`${no}: ${(c.v * 3.6).toFixed(0)} km/h on ${g.land.roads[c.on[c.near]].name}, aside ${c.aside.toFixed(1)}`); g.run(1); no = g.it.call('spike'); } assert.equal(no, undefined); assert.match(g.it.call('spike') ?? '', /in \d+ s/, 'not at once again'); g.run(0.03); assert.equal(g.it.state.strips.length, 6); const [x, y, , ux, uy, half] = g.it.state.strips; assert.ok(Math.hypot(x - c.px, y - c.py) > 70, 'far enough ahead'); assert.ok(half > 2 && Math.abs(Math.hypot(ux, uy) - 1) < 1e-6);
  if (!c.prey!.flat) c.prey!.flat = true; const v = c.v; g.run(9); t.diagnostic(`${(v * 3.6).toFixed(0)} km/h before, ${(c.v * 3.6).toFixed(0)} with flat tires`); assert.ok(c.v < 15);
  c.prey!.flat = false; g.run(6); let said = g.it.call('block'); for (let k = 0; k < 10 && said; k++) { g.run(1); said = g.it.call('block'); } assert.equal(said, undefined); assert.equal(g.traffic.cars.filter(q => q.cop?.job === 'block').length, 2); g.run(45, () => !g.traffic.cars.some(q => q.cop?.job === 'block' && !q.gone)); assert.ok(!g.traffic.cars.some(q => q.cop?.job === 'block' && !q.gone), 'not for ever');
});

test('who stands still beside the police is caught, who gets far away is gone, and then the shift is over; another car costs points', async () => {
  const g = await begin('city', { count: 2 }, 2, 0); g.run(6, () => !!g.police.prey); let c = g.police.prey!; const near = () => { const w = g.sim.of(0); c.px = w.x + 6; c.py = w.y; c.v = 0; c.wreck = true; }; g.run(6, () => { near(); return g.it.state.caught > 0; }); assert.equal(g.it.state.caught, 1); assert.ok(g.it.state.score >= 1000); assert.equal(g.it.state.phase, 'pause'); assert.equal(g.police.prey, undefined);
  const next = new Pursuit(g.it.setup, g.traffic, g.it.state); assert.equal(next.state.caught, 1); assert.equal(next.state.score, g.it.state.score - NEW_CAR); assert.equal(next.state.phase, 'pause');
  g.run(9, () => !!g.police.prey); c = g.police.prey!; assert.ok(c, 'the next one'); g.run(20, () => { c.px = g.sim.of(0).x + 900; return g.it.state.phase === 'over'; }); assert.equal(g.it.state.lost, 1); assert.equal(g.it.state.end, 'done'); assert.equal(typeof g.it.call('spike'), 'string');
});

test('running away: they come at once, more and more of them; standing still is the end of it, and spikes take the air out of the tires', async t => {
  const g = await begin('park', { role: 'run', hard: 2 }, 1, 10); g.run(7, () => g.police.chasing); assert.equal(g.police.state, 'chase'); const when = g.run(40, () => g.it.state.phase === 'over', { handbrake: 1 }); assert.equal(g.it.state.end, 'busted'); t.diagnostic(`caught after ${when} s of standing still`); const was = g.it.state.score; g.run(3); assert.equal(g.it.state.score, was, 'nothing is counted afterwards');
  const f = await begin('park', { role: 'run', hard: 2 }, 1, 0, 90); f.run(5); f.police.time = 200; let most = 0, strips = 0; f.run(25, () => { most = Math.max(most, f.police.report.units); strips = Math.max(strips, f.it.state.strips.length / 6); }, { gas: 0.35 }); t.diagnostic(`level ${f.police.level}, up to ${most} cars, ${strips} spike strips`); assert.ok(f.it.state.phase === 'over' || most >= 3);
  const s = await begin('park', { role: 'run' }, 1, 0, 60), w = s.sim.of(0), l = Math.hypot(w.hx, w.hy), hx = w.hx / l, hy = w.hy / l; (s.it as unknown as { strips: object[] }).strips.push({ x: w.x + hx * 12, y: w.y + hy * 12, z: 0, ux: -hy, uy: hx, half: 3, age: 0 }); const q = (s.it as unknown as { strips: { z: number }[] }).strips[0]; q.z = s.sim.contacts(0)[0][2]; s.run(5); const st = s.sim.stats() as unknown as Record<string, number>; assert.ok([0, 1, 2, 3].every(k => st[`air${k}`] < 0.5), 'all four are flat');
});

test('police cars stay on their wheels in every swerve, and a bent wheel does not count as upside down', async () => {
  for (const vehicle of ['sedan', 'suv', 'sports']) for (const aids of ['all', 'none'] as const) for (const kmh of [70, 110, 150]) for (const beat of [9, 0.8, 0.5]) {
    const sim = await Sim.create(carOf(vehicle, 'fine'), alone, kmh, DT, false, undefined, [], { vehicle, aids, manual: false, more: PATROL_KIT }); let low = 1;
    for (let k = 0; k < 200; k++) { const t = k / 50; sim.controls({ ...NO_INPUT, gas: 1, steer: t % (2 * beat) < beat ? 1 : -1, handbrake: beat > 1 && t > 0.3 && t < 1.2 ? 1 : 0 }); sim.step(40); low = Math.min(low, sim.of(0).up); } assert.ok(low > 0.9, `${vehicle}, ${aids}, ${kmh} km/h, ${beat} s: ${low.toFixed(2)}`);
  }
  const hit = await Sim.create(carOf('sedan', 'fine'), PRESETS.find(p => p.id === 'overlap')!, 90); let low = 1; for (let k = 0; k < 100; k++) { hit.step(40); low = Math.min(low, hit.of(0).up); } assert.ok(low > 0.8, `against the pole: ${low.toFixed(2)}`);
});
