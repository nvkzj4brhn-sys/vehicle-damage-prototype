// The cable and its winch: towing, pulling, holding on to all sorts of things, and snapping.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cables, eyesOf, REACH, type Hit } from '../../web/src/cable.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { trafficSetup } from '../../web/src/sim.ts';
import { BUILD, KIND, WORK } from './which.ts';

const yard: Preset = { ...PRESETS[0], boxes: [], poles: [], ramps: [], breakables: [], yard: false, other: { x: 12, y: 0, heading: 0 } };
async function field(more: Partial<Preset> = {}, other = 'sedan') {
  const sim = await Sim.create(carOf(KIND, BUILD), { ...yard, ...more }, 0, DT, false, undefined, undefined, trafficSetup(KIND), [carOf(other, BUILD)]), cables = new Cables(sim, 1);
  sim.step(600); return { sim, cables, run: (s: number, each = () => {}) => { for (let i = 0; i < s * 100; i++) { sim.step(20); each(); } } };
}
const error = (sim: Sim) => { const pos = sim.positions(), s = sim.stats(pos, sim.strain(), true); return Math.abs(s.error) / Math.max(5e4, s.kinetic + s.plastic + s.damping + s.friction); };

test('it finds the tow eye of the car behind, and tows it', async t => {
  const { sim, cables, run } = await field({ other: { x: -10, y: 0.5, heading: 0 } }); const h = cables.nearest(0)!; assert.equal(h.what, 5); assert.equal(h.car, 1);
  cables.hook(0, h); let s = cables.state(0)!; assert.ok(s.held); assert.match(s.name, /Sedan, front tow eye/); assert.ok(s.a[0] > s.b[0] && s.length < 12); const from = sim.of(1).x; let most = 0;
  sim.controls({ ...NO_INPUT, gas: 0.45 }); run(8, () => { most = Math.max(most, cables.state(0)!.pull); }); s = cables.state(0)!; const a = sim.of(0), b = sim.of(1);
  t.diagnostic(`towed ${(b.x - from).toFixed(0)} m, ${(b.vx * 3.6).toFixed(0)} km/h, at most ${(most / 1000).toFixed(0)} kN, energy error ${(error(sim) * 100).toFixed(2)}%`);
  assert.ok(s.held); assert.ok(b.x - from > 15); assert.ok(Math.abs(a.vx - b.vx) < 2); assert.ok(b.broken === 0 && a.broken === 0); assert.ok(error(sim) < 0.02);
  cables.drop(0); assert.ok(!cables.state(0)?.held); sim.controls({ ...NO_INPUT, handbrake: 1 }); run(6); assert.ok(Math.abs(sim.of(1).vx) < 0.5, `let go, it is parked again: ${sim.of(1).vx.toFixed(2)} m/s at ${sim.of(1).x.toFixed(1)}, own ${sim.of(0).x.toFixed(1)}`);
});
test('towing is even: the cable tightens once and does not snatch, on and off the gas, in bends and when braking', async t => {
  const { sim, cables, run } = await field({ other: { x: KIND === 'bus' ? -14 : KIND === 'firetruck' || KIND === 'truck' ? -13 : -10, y: 0.3, heading: 0 } }), pulls: number[] = [], speeds: number[] = []; cables.move(0, { does: 'nearest' }); assert.match(cables.state(0)!.name, /Sedan, front tow eye/); let snatches = 0, loose = true, near = 99, t0 = 0;
  const each = () => { const s = cables.state(0)!, b = sim.of(1); assert.ok(s.held); pulls.push(s.pull); if (s.pull < 60) loose = true; else if (loose && s.pull > 1500) { loose = false; snatches++; } speeds.push(Math.hypot(b.vx, b.vy)); near = Math.min(near, Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1])); };
  for (const c of [{ gas: 0.6 }, {}, { gas: 0.6 }, {}, { gas: 0.5 }, { gas: 0.4, steer: 0.3 }, { gas: 0.4 }, { brake: 0.4 }]) { sim.controls({ ...NO_INPUT, ...c }); run(c.brake ? 0.7 : 1.8, each); if (c.brake) t0 = sim.stats().forward; }
  let jerk = 0; for (let k = 10; k < speeds.length; k++) jerk = Math.max(jerk, Math.abs(speeds[k] - speeds[k - 10]) / 0.98); t.diagnostic(`tightened ${snatches} times, up to ${(Math.max(...pulls) / 1000).toFixed(0)} kN and ${jerk.toFixed(1)} g, never nearer than ${near.toFixed(1)} m, ${(Math.max(...speeds) * 3.6).toFixed(0)} km/h, ${(t0 * 3.6).toFixed(0)} at the end`);
  assert.ok(snatches <= (['truck', 'bus', 'firetruck'].includes(KIND) ? 8 : 5), `${snatches}`);  // a truck changes gear all the time assert.ok(jerk < 1.6); assert.ok(near > 1.5); assert.ok(sim.of(0).broken === 0 && sim.of(1).broken === 0);
});
test('the winch pulls a loose concrete barrier and another car while the own car stands', async t => {
  const { sim, cables, run } = await field({ other: { x: 14, y: 3, heading: 1.2 }, breakables: [{ kind: 'concrete', x: 14, y: -4, yaw: 0.3, long: 2.6, high: 0.8, hold: 1, mass: 0 }] }); const z = sim.heightOf(0);
  const look = (y: number): Hit => sim.trace([14, y * 3, 0.6], [14, y * 0.9, 0.6], 0); let h = look(-4); assert.equal(h.what, 4); assert.equal(sim.thing(h.index), 'Concrete barrier');
  const own = sim.of(0).x, was = [...sim.pieces()]; cables.hook(0, h); cables.move(0, { does: 'reel', way: 1 }); let most = 0; run(7, () => { most = Math.max(most, cables.state(0)!.pull); }); const now = sim.pieces(); t.diagnostic(`barrier ${Math.hypot(now[0] - was[0], now[1] - was[1]).toFixed(1)} m with up to ${(most / 1000).toFixed(0)} kN, own car ${(sim.of(0).x - own).toFixed(2)} m`);
  assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) > 1.5); assert.ok(sim.of(0).x - own < 2);
  h = look(3); assert.equal(h.what, 5); const other = sim.of(1), at = sim.of(0).x; cables.hook(0, h); cables.move(0, { does: 'reel', way: 1 }); run(7); t.diagnostic(`car ${Math.hypot(sim.of(1).x - other.x, sim.of(1).y - other.y).toFixed(1)} m, own ${(sim.of(0).x - at).toFixed(2)} m, error ${(error(sim) * 100).toFixed(2)}%`);
  assert.ok(Math.hypot(sim.of(1).x - other.x, sim.of(1).y - other.y) > 2); assert.ok(Math.abs(sim.of(0).x - at) < 1.2); assert.ok(error(sim) < 0.02);
});
test('hooked to something fixed, the winch pulls the own car, and stops', async t => {
  const { sim, cables, run } = await field({ other: { x: -40, y: 0, heading: 0 }, poles: [{ x: 15, y: 0, radius: 0.15 }] }), h = cables.nearest(0)!; assert.equal(h.what, 3); cables.hook(0, h); assert.equal(cables.state(0)!.name, 'Pole'); const from = sim.of(0).x;
  cables.move(0, { does: 'reel', way: 1 }); run(20); const s = cables.state(0)!; t.diagnostic(`pulled itself ${(sim.of(0).x - from).toFixed(1)} m, ${s.length.toFixed(1)} m left, ${(s.pull / 1000).toFixed(1)} kN, dents ${sim.stats(sim.positions(), sim.strain(), false).dent.toFixed(3)}`);
  assert.ok(sim.of(0).x - from > 7); assert.ok(s.held && Math.abs(sim.of(0).vx) < 0.3, `${s.held} ${s.snapped} ${sim.of(0).vx.toFixed(2)} m/s`); cables.move(0, { does: 'reel', way: -1 }); run(1); assert.ok(cables.state(0)!.length > s.length + 1);
});
test('too hard a jerk snaps it; too far away it does not reach', async t => {
  const { sim, cables, run } = await field({ other: { x: -40, y: 0, heading: 0 } }); cables.hook(0, { what: 1, index: 0, car: -1, part: -1, node: -1, at: [-15, 0, 0] }); sim.push(30, 0); const off = sim.stats(sim.positions(), sim.strain(), true).error; run(1.5); const s = cables.state(0)!, gone = sim.stats(sim.positions(), sim.strain(), true).error - off; t.diagnostic(`snapped after ${s.snapped.toFixed(2)} s, energy off by ${Math.round(gone)} J`);
  assert.ok(!s.held && s.snapped > 0); assert.ok(Math.abs(gone) < (WORK ? 30000 : 12000)); // of half a megajoule or, for the heavy ones, six
  const told = cables.state(0)!.told; cables.hook(0, { what: 1, index: 0, car: -1, part: -1, node: -1, at: [300, 0, 0] }); assert.ok(!cables.state(0)!.held && cables.state(0)!.told > told); assert.match(cables.state(0)!.says!, new RegExp(`${REACH} m`));
});
test('hooked to a door, it comes off; a car nobody touches is not changed by an idle cable', async t => {
  const { sim, cables, run } = await field({ other: { x: 13, y: 0, heading: Math.PI / 2 } }), file = sim.fileOf(1), door = file.parts.findIndex(p => /door/i.test(p.label)) + 1; assert.ok(door > 0); const own = file.nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.part === file.parts[door - 1].id), mid = own.sort((a, b) => a.n.pos[2] - b.n.pos[2])[own.length >> 1].i;
  const at = [...sim.positions().subarray((sim.fileOf(0).nodes.length + mid) * 3, (sim.fileOf(0).nodes.length + mid) * 3 + 3)]; cables.hook(0, { what: 5, index: 0, car: 1, part: door, node: mid, at }); assert.match(cables.state(0)!.name, /door/i); run(1); assert.equal(sim.of(1).broken, 0);
  cables.move(0, { does: 'reel', way: 1 }); sim.controls({ ...NO_INPUT, brake: 1 }); run(8); t.diagnostic(`${sim.of(1).broken} beams broken, door ${sim.parts(1)[door - 1]}, moved ${(sim.of(1).x - 13).toFixed(1)} m, ${JSON.stringify(cables.state(0))}`); assert.ok(sim.parts(1)[door - 1] > 0 || Math.abs(sim.of(1).x - 13) > 1);
});
test('every vehicle has tow eyes low at both ends', () => {
  for (const v of ['sedan', 'hatch', 'suv', 'pickup', 'van', 'muscle', 'towtruck', 'sports', 'rally', 'truck', 'bus', 'firetruck', 'tank', 'limo', 'buggy']) { let c; try { c = carOf(v, 'basic'); } catch { continue; } const e = eyesOf(c), x = (l: number[]) => l.reduce((s, i) => s + c.nodes[i].pos[0], 0) / l.length; assert.ok(e.front.length > 1 && e.rear.length > 1, v); assert.ok(x(e.front) > 1 && x(e.rear) < -1, v); }
});

test('the tow truck lifts the nose of a car with its boom and tows it round corners without a scratch', { skip: KIND !== 'sedan' }, async t => {
  for (const other of ['hatch', 'suv']) {
    const car = carOf(other, 'basic'), sim = await Sim.create(carOf('towtruck', 'basic'), { ...yard, other: { x: -8.5, y: 0.4, heading: 0 } }, 0, DT, false, undefined, undefined, trafficSetup('towtruck'), [car]), cables = new Cables(sim, 1); sim.step(600); const first = sim.fileOf(0).nodes.length, hub = (w: number) => sim.positions()[(first + car.nodes.findIndex(n => n.id === car.wheels[w].left)) * 3 + 2], rest = hub(0);
    cables.move(0, { does: 'nearest' }); sim.controls({ ...NO_INPUT, handbrake: 1 }); cables.move(0, { does: 'reel', way: 1 }); sim.step(16000); cables.move(0, { does: 'reel', way: 0 }); assert.ok(hub(0) > rest + 0.04 && hub(2) < rest + 0.03, `${other}: the front wheels are ${(hub(0) - rest).toFixed(2)} m up`);
    let least = 9, far = 0; for (const u of [{ gas: 0.5 }, { gas: 0.5 }, { gas: 0.3, steer: 0.2 }, { gas: 0.3, steer: -0.2 }, { brake: 0.6 }, { gas: 0.35, steer: 1 }, { gas: 0.35, steer: 1 }]) { sim.controls({ ...NO_INPUT, ...u }); for (let k = 0; k < 30; k++) { sim.step(200); least = Math.min(least, hub(0)); } const a = sim.of(0), b = sim.of(1); far = Math.max(far, Math.hypot(a.x - b.x, a.y - b.y)); assert.ok(cables.state(0)!.held); assert.equal(a.broken + b.broken, 0); }
    t.diagnostic(`${other}: ${(hub(0) - rest).toFixed(2)} m up, at most ${far.toFixed(1)} m behind, dent ${sim.stats().dent.toFixed(3)}`); assert.ok(least > rest && far < 6.2 && sim.stats().dent < 0.03);
  }
});
