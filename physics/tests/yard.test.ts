// The proving ground of the free drive: every lane can be driven without harm, the rocks can be climbed, and the flat ground stays as it was.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PRESETS } from '../../web/src/presets.ts';
import { Sim } from '../../web/src/sim.ts';
import { Skin } from '../../web/src/skin.ts';
import { buildYard, LANES, ROUTES, STARTS, yardAt } from '../../web/src/yard.ts';
import { STAIRS, TRAILS } from '../../web/src/crawl.ts';
import { BODY, carFor, KIND } from './which.ts';

const car = carFor(KIND), id = KIND, drive = PRESETS.find(p => p.id === 'drive')!, yard = buildYard();
const setup = (real: boolean) => (real ? { vehicle: id, aids: 'all' as const, manual: false } : undefined);
/** Drives along `y` at this speed until the end of the yard, or until it has stood still for 6 s. */
async function along(y: number, kmh: number, real: boolean, watch?: (s: Sim) => void) {
  const s = await Sim.create(car, drive, 0, undefined, false, { x: 6, y, heading: 0 }, undefined, setup(real)); s.suffers(true);
  let far = 0, still = 0, more = 0, upright = 1;
  for (let t = 0; t < 60 && far < 78 && still < 6; t += 0.05) {
    const o = s.of(0), v = s.stats().forward * 3.6, h = Math.atan2(o.hy, o.hx);
    assert.ok(Number.isFinite(o.x + v), 'the numbers hold');
    more = Math.max(0, Math.min(0.9, more + (kmh - v) * 0.004));
    s.controls({ gas: Math.max(0, Math.min(1, (kmh - v) * 0.1 + more)), brake: v > kmh + 4 ? 0.4 : 0, steer: Math.max(-1, Math.min(1, (y - o.y) * 0.36 - h * 2.2)), handbrake: 0 });
    s.step(100); watch?.(s);
    upright = Math.min(upright, s.of(0).up); if (o.x > far + 0.15) { far = o.x; still = 0; } else still += 0.05;
  }
  return { s, far, upright, end: s.stats() };
}

test('the yard is flat around its edge, never below the floor, and its starts are free', () => {
  const { height: h, along: n, across: m } = yard;
  assert.ok(h.every((v, i) => v >= 0 && v < (i < 600 * n ? 13 : 3.5)));
  for (let i = 0; i < n; i++) assert.equal(h[i] + h[(m - 1) * n + i], 0);
  for (let j = 0; j < m; j++) assert.equal(h[j * n] + h[j * n + n - 1], 0);
  for (const s of STARTS) for (let x = -4; x <= 4; x++) for (const y of [-1.5, 0, 1.5]) assert.equal(yardAt(yard, s.x + x, s.y + y)[0], 0, s.id);
  for (const o of [...drive.boxes, ...drive.poles, ...drive.ramps!, drive.other!]) assert.equal(yardAt(yard, o.x, o.y)[0], 0);
});

const SPEEDS: Record<string, number> = { WAVES: 30, WASHBOARD: 40, TWIST: 14, POTHOLES: 25, JUMPS: 45 };
for (const lane of LANES) test(`${lane.name.toLowerCase()}: driven through, the suspension works and nothing breaks`, async t => {
  for (const real of [true, false]) {
    let least = 1e9, most = -1e9;
    const { far, end } = await along(lane.y, SPEEDS[lane.name], real, s => { const p = s.positions(), i = car.nodes.findIndex(n => n.id === car.wheels[0].left) * 3, x = p[i]; if (x > lane.from && x < lane.to) { least = Math.min(least, p[i + 2]); most = Math.max(most, p[i + 2]); } });
    t.diagnostic(`${real ? 'realistic' : 'easy'}: got to ${far.toFixed(0)} m, a front wheel moved ${((most - least) * 100).toFixed(0)} cm up and down`);
    // A low car may be held up by the tall humps of the last part, standing on two wheels: that is what the lane is for.
    assert.ok(far > 77 || (lane.name === 'TWIST' && far > 40), `stopped at ${far.toFixed(1)}`);
    assert.ok(most - least > 0.03); assert.ok(end.brokenBeams < 5);
    assert.deepEqual([end.air0, end.air1, end.air2, end.air3], [1, 1, 1, 1], 'no flat tire'); assert.ok([end.askew0, end.askew1, end.askew2, end.askew3].every(a => Math.abs(a) < 4), 'no bent wheel');
  }
});

test('the way up the rocks: easy for all, hard for the SUV', async t => {
  for (const [route, kmh] of [[ROUTES[0], 9], [ROUTES[2], 9]] as const) {
    const { far, upright, end } = await along(route.y, kmh, true);
    t.diagnostic(`${route.name}: got to ${far.toFixed(0)} m, least upright ${upright.toFixed(2)}`);
    if ((route === ROUTES[0] && id !== 'bus') || id === 'suv') assert.ok(far > 77, `stopped at ${far.toFixed(1)}`);
    assert.ok(upright > 0.8); assert.ok([end.askew0, end.askew1, end.askew2, end.askew3].every(a => Math.abs(a) < (id === 'bus' ? 8 : 4)), `no folded wheel: ${[end.askew0, end.askew1, end.askew2, end.askew3]}`);
  }
});

/** Drives along a line of points at about this speed; how much of it was driven, 0..1. */
async function crawl(way: number[][], kmh: number, more = {}) {
  const s = await Sim.create(car, drive, 0, undefined, false, { x: way[0][0], y: way[0][1], heading: 0 }, undefined, { vehicle: id, aids: 'all', manual: false, more }); s.suffers(true);
  let i = 0, far = 0, still = 0, push = 0, upright = 1;
  for (let t = 0; t < 110 && i < way.length - 1 && still < 8; t += 0.05) {
    const o = s.of(0), v = s.stats().forward * 3.6, along = () => { const [ax, ay] = way[i], dx = way[i + 1][0] - ax, dy = way[i + 1][1] - ay, l = Math.hypot(dx, dy); return { ax, ay, dx: dx / l, dy: dy / l, l, q: ((o.x - ax) * dx + (o.y - ay) * dy) / l }; };
    let a = along(); while (a.q > a.l && ++i < way.length - 1) a = along(); if (i >= way.length - 1) break;
    const off = Math.atan2(a.ay + a.dy * (a.q + 4) - o.y, a.ax + a.dx * (a.q + 4) - o.x) - Math.atan2(o.hy, o.hx); assert.ok(Number.isFinite(off), 'the numbers hold');
    push = Math.max(0, Math.min(1, push + (kmh - v) * 0.005));
    s.controls({ gas: Math.max(0, Math.min(1, (kmh - v) * 0.08 + push)), brake: v > kmh + 3 ? 0.4 : 0, steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2)), handbrake: 0 }); s.step(100);
    upright = Math.min(upright, s.of(0).up); if (o.x > far + 0.15) { far = o.x; still = 0; } else still += 0.05;
  }
  return { through: i >= way.length - 1, far, upright, end: s.stats() };
}
const CRAWLER = { diff: 'locked', tires: 'rough', height: 50 }, [creek, garden, gapsWay, mountain] = TRAILS, stairs = [mountain.way[0], ...STAIRS, [100, -173], [156, -173]];
test('the rock park: the creek bed is for everyone', async t => {
  const { through, far, upright, end } = await crawl(creek.way, 9); t.diagnostic(`got to ${far.toFixed(0)} m, least upright ${upright.toFixed(2)}`);
  assert.ok(through && upright > 0.9 && end.brokenBeams === 0);
});
for (const [name, way, kmh, more] of [['boulders', garden.way, 9, {}], ['gaps', gapsWay.way, 8, {}], ['ledges of the mountain', stairs, 9, {}], ['slabs of the mountain, with parts for it', mountain.way, 11, CRAWLER]] as const) test(`the rock park, ${name}: the SUV gets through, others at least stay whole`, { skip: !['suv', 'sedan', 'truck', 'tank'].includes(id) }, async t => {
  const { through, far, upright, end } = await crawl(way as number[][], kmh, id === 'tank' ? {} : more); t.diagnostic(`${through ? 'through' : 'stuck'} at ${far.toFixed(0)} m, least upright ${upright.toFixed(2)}, ${end.brokenBeams} broken`);
  if (id === 'suv') assert.ok(through); if (id === 'sedan' && more !== CRAWLER) assert.ok(!through, 'as built, a sedan gets stuck');
  assert.ok(end.brokenBeams < 40 && upright > 0.5);
});
test('driven into a boulder as high as a truck, the car crumples and stays outside it', async t => {
  let at = [0, 0, 0]; for (let y = -200; y < -94; y += 0.4) for (let x = 20; x < 27; x += 0.4) { const h = yardAt(yard, x, y)[0]; if (h > at[2]) at = [x, y, h]; }
  const kmh = id === 'tank' ? 40 : 90, s = await Sim.create(car, drive, kmh, undefined, false, { x: 8, y: at[1], heading: 0 }, undefined, setup(true)), skin = new Skin(car, BODY); skin.setObstacles(drive); let deep = 0, out = 0; const g = [0, 0, 0];
  for (let i = 0; i < 70; i++) {
    s.step(50); const p = s.positions(); for (let q = 0; q < car.nodes.length; q++) { yardAt(yard, p[q * 3], p[q * 3 + 1], g); if (g[0] > 0) deep = Math.max(deep, (g[0] - p[q * 3 + 2]) / Math.hypot(g[1], g[2], 1)); }
    if (i % 5 === 0) { skin.update(p.subarray(0, car.nodes.length * 3), s.strain().subarray(0, s.beamCount), true); for (const m of skin.meshes) if (m.fresh) for (let k = 0; k < m.pos.length; k += 3) out = Math.max(out, yardAt(yard, m.pos[k], m.pos[k + 1])[0] - m.pos[k + 2]); }
  }
  const e = s.stats(); t.diagnostic(`${at[2].toFixed(1)} m high, ${kmh} km/h: ${(deep * 100).toFixed(0)} cm into the stone at most, the picture ${(out * 1000).toFixed(1)} mm, ${e.brokenBeams} broken, ${(e.forward * 3.6).toFixed(0)} km/h after`);
  assert.ok(at[2] > 2.5); assert.ok(deep < 0.25); assert.ok(out < 0.005); assert.ok(Math.abs(e.error) < 0.15 * e.startEnergy); assert.ok(e.forward * 3.6 < kmh * 0.8);
});

test('a car left among the stones comes to rest, on them and not in them', async t => {
  const free = await Sim.create(car, drive, 0, undefined, false, { x: 8, y: -73.5, heading: 0 }, undefined, setup(true));
  for (let i = 0; i < 400 && free.of(0).x < 26; i++) { const v = free.stats().forward * 3.6; free.controls({ gas: v < 9 ? 0.6 : 0, brake: 0, steer: 0, handbrake: 0 }); free.step(100); }
  free.controls({ gas: 0, brake: 0, steer: 0, handbrake: 1 }); free.step(8000);
  const before = Float32Array.from(free.positions()); free.step(4000); const after = free.positions(); let moved = 0, deep = 0;
  for (let i = 0; i < car.nodes.length; i++) { const k = i * 3; moved = Math.max(moved, Math.hypot(after[k] - before[k], after[k + 1] - before[k + 1], after[k + 2] - before[k + 2])); deep = Math.max(deep, yardAt(yard, after[k], after[k + 1])[0] - after[k + 2]); }
  // The tires: along the round of each wheel, how far the stones reach into it.
  let tire = 0; for (const w of car.wheels) {
    const at = (n: string) => car.nodes.findIndex(q => q.id === n) * 3, a = at(w.left), b = at(w.right), hub = [0, 1, 2].map(k => (after[a + k] + after[b + k]) / 2), ax = after[a] - after[b], ay = after[a + 1] - after[b + 1], l = Math.hypot(ax, ay), fx = ay / l, fy = -ax / l;
    for (let d = -1; d <= 1; d += 0.1) { const x = hub[0] + fx * d * w.radius, y = hub[1] + fy * d * w.radius, bottom = hub[2] - w.radius * Math.sqrt(1 - Math.min(1, d * d)); tire = Math.max(tire, yardAt(yard, x, y)[0] - bottom); }
  }
  t.diagnostic(`moved ${(moved * 1000).toFixed(1)} mm in 2 s, deepest point of the body ${(deep * 100).toFixed(1)} cm, stones ${(tire * 100).toFixed(1)} cm into a tire`);
  assert.ok(moved < (id === 'firetruck' ? 0.05 : 0.02)); assert.ok(deep < 0.03); assert.ok(tire < 0.09);
});

test('the skin stays above the stones', async t => {
  const s = await Sim.create(car, drive, 0, undefined, false, { x: 8, y: -73.5, heading: 0 }, undefined, setup(true)); let worst = 0;
  const skin = new Skin(car, BODY); skin.setObstacles(drive);
  for (let i = 0; i < 260; i++) { const v = s.stats().forward * 3.6; s.controls({ gas: v < 9 ? 0.6 : 0, brake: 0, steer: 0, handbrake: 0 }); s.step(100);
    if (i % 10) continue; skin.update(s.positions().subarray(0, car.nodes.length * 3), s.strain().subarray(0, s.beamCount), true);
    for (const m of skin.meshes) if (m.fresh) for (let k = 0; k < m.pos.length; k += 3) worst = Math.max(worst, yardAt(yard, m.pos[k], m.pos[k + 1])[0] - m.pos[k + 2]); }
  t.diagnostic(`deepest ${(worst * 1000).toFixed(1)} mm`); assert.ok(worst < 0.005);
});
