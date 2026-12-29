// The expressway through the city with its bridge, and the sights and works of the city: the roads are free and level, traffic uses them, cars cross the bridge, and one gets from the street to every place.
import assert from 'node:assert/strict';
import test from 'node:test';
import { levelAt, type City } from '../../web/src/city.ts';
import { sightsOf } from '../../web/src/citysights.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { HIGHWAY } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Railway } from '../../web/src/rail.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';

const preset = { ...PRESETS.find(p => p.id === 'city')!, other: undefined }, car = carOf('sedan', 'basic'); await Sim.create(car, preset, 0); const land = parkLand(2)!, city = land.city!, fast = land.roads.find(r => r.name === 'Downtown Expressway')!, OURS = /Expressway|(City Ring|Mill Avenue|Exchange Street).* ramp$/;
type Solid = City['solids'][number]; const squares = new Map<string, Solid[]>(); for (const s of city.solids) { const r = Math.hypot(s.hx, s.hy || s.hx) + 2; for (let i = Math.floor((s.x - r) / 20); i <= Math.floor((s.x + r) / 20); i++) for (let j = Math.floor((s.y - r) / 20); j <= Math.floor((s.y + r) / 20); j++) { const k = `${i},${j}`, l = squares.get(k); if (l) l.push(s); else squares.set(k, [s]); } }
/** What stands there between these heights, `room` around it. */
const inWay = (x: number, y: number, from: number, to: number, room = 0) => (squares.get(`${Math.floor(x / 20)},${Math.floor(y / 20)}`) ?? []).find(s => { if (s.top < from || s.bottom > to) return false; const dx = x - s.x, dy = y - s.y, c = Math.cos(s.yaw), n = Math.sin(s.yaw), u = dx * c + dy * n, v = dy * c - dx * n; return s.hy ? Math.abs(u) < s.hx + room && Math.abs(v) < s.hy + room : Math.hypot(u, v) < s.hx + room; });

test('the expressway and all its ramps are level and free, and join the ring at both ends', t => {
  assert.equal(land.roads.filter(r => r.kind === HIGHWAY).length, 2); let n = 0; const low = land.height.reduce((m, h) => Math.min(m, h), 1e9); for (const r of land.roads) {
    if (!OURS.test(r.name)) continue; const p = r.points, half = r.kind === HIGHWAY ? 10.2 : 2.6;
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = p.slice(i, i + 3), a = Math.max(0, i - 3), b = Math.min(p.length - 3, i + 3), l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]); if (r === fast && Math.abs(x) > 1204) continue; // the walls at its ends
      for (let o = -half; o <= half; o += 1.3) { if (r === fast && Math.abs(o) < 1) continue; const u = x - (p[b + 1] - p[a + 1]) / l * o, v = y + (p[b] - p[a]) / l * o, h = levelAt(land, u, v, z + 1); assert.ok(Math.abs(h - z) < 0.35, `${r.name} at ${u.toFixed(0)}, ${v.toFixed(0)}: ${(h - z).toFixed(2)} m`); assert.equal(inWay(u, v, z + 0.4, z + 4.5), undefined, `${r.name} at ${u.toFixed(0)}, ${v.toFixed(0)}`); n++; }
    } }
  t.diagnostic(`${n} places, lowest ground ${low.toFixed(1)} m`); assert.ok(n > 15000 && low < 38, 'there is a lake'); assert.ok(land.roads.filter(r => /^(Downtown Expressway|City Ring) ramp$/.test(r.name)).length >= 8);
});
test('across the bridge at 100 km/h: high above the water, without a scratch', async () => {
  const p = fast.points; let k = 0; while (p[k] < -1075) k += 3; const h = Math.atan2(p[k + 4] - p[k + 1], p[k + 3] - p[k]), sim = await Sim.create(car, preset, 100, DT, false, { x: p[k] + Math.sin(h) * 4, y: p[k + 1] - Math.cos(h) * 4, z: p[k + 2], heading: h }); let high = 1e9;
  for (let i = 0; i < 1100; i++) { const w = sim.of(0), a = Math.atan2(w.hy, w.hx); let b = 0, best = 1e9; for (let q = 0; q < p.length; q += 3) { const d = Math.hypot(p[q] - w.x, p[q + 1] - w.y); if (d < best) { best = d; b = q; } } const way = Math.atan2(p[b + 4] - p[b + 1], p[b + 3] - p[b]), off = (w.y - p[b + 1]) * Math.cos(way) - (w.x - p[b]) * Math.sin(way); sim.controls({ ...NO_INPUT, gas: 0.45, steer: Math.max(-1, Math.min(1, 2.2 * Math.sin(way - a) - 0.08 * (off + 4))) }); sim.step(20); assert.ok(Math.abs(sim.of(0).y - w.y) < 1); high = Math.min(high, sim.heightOf(0)); }
  assert.ok(sim.of(0).x > -790, `gets to ${sim.of(0).x.toFixed(0)}`); assert.ok(high > 47, `lowest ${high.toFixed(1)}`); assert.ok(sim.stats().dent < 0.09);
});
test('traffic uses the expressway, changes to the ring and back, and nobody gets stuck or touches', async t => {
  const settled = await settle((c, v) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(v))), traffic = new Traffic(land, settled, 1), rail = new Railway(city, 1); traffic.ways!.closed = k => rail.closed(k); traffic.restart(-1000, -720); traffic.setCount(100, undefined, 60);
  const names = new Map<string, number>(), still = new Map<object, number>(), seen = new Set<string>(); let longest = 0; for (let k = 0; k < 9000; k++) {
    traffic.ways!.time += 0.01; traffic.step(0.01); rail.step(0.01, (y, a, b) => traffic.onTrack(y, a, b)); if (k % 10) continue; for (const c of traffic.cars) { const { name } = land.roads[c.on[c.near]]; if (!OURS.test(name)) { still.delete(c); continue; } names.set(name, (names.get(name) ?? 0) + 1 / 900); const s = c.v < 0.5 ? (still.get(c) ?? 0) + 0.1 : 0; still.set(c, s); longest = Math.max(longest, s); for (const o of traffic.cars) if (o !== c && Math.hypot(o.px - c.px, o.py - c.py) < 2 && Math.abs(o.pz - c.pz) < 2) seen.add([c.id, o.id].sort().join()); } }
  t.diagnostic(`${[...names].map(([a, b]) => `${a} ${b.toFixed(1)}`).join(', ')}; longest wait ${longest.toFixed(0)} s; ${seen.size} touched`); assert.ok(names.get('Downtown Expressway')! > 2 && names.get('City Ring ramp')! > 0.5 && names.get('Downtown Expressway ramp')! > 0.2); assert.ok(longest < 45); assert.ok(seen.size <= 1);
});
test('every sight and every workplace has a name of its own and a way in from the street', t => {
  const all = sightsOf(land); assert.ok(all.length >= 20); assert.equal(new Set(all.map(s => s.name)).size, all.length); assert.ok(all.filter(s => s.sort === 'work').length >= 12); let most = 0;
  for (const s of city.sights) {
    const [X, Y] = s.yard, cars: number[][] = []; for (let k = 0; k < city.stalls.length; k += 4) if (Math.hypot(city.stalls[k] - X, city.stalls[k + 1] - Y) < 180) cars.push([city.stalls[k], city.stalls[k + 1], city.stalls[k + 3]]);
    const posts = city.things.filter(p => Math.hypot(p.x - X, p.y - Y) < 180 && !['board', 'bush', 'porch', 'garagedoor', 'beam', 'clock'].includes(p.kind)), trees = city.shady.filter(p => Math.hypot(p[0] - X, p[1] - Y) < 180);
    const free = (x: number, y: number) => { const z = levelAt(land, x, y); return !inWay(x, y, z + 0.35, z + 2.2, 1.3) && !posts.some(p => Math.hypot(p.x - x, p.y - y) < 1.35) && !trees.some(p => Math.hypot(p[0] - x, p[1] - y) < 1.5) && !cars.some(([a, b, w]) => Math.abs((x - a) * Math.cos(w) + (y - b) * Math.sin(w)) < 3.6 && Math.abs((y - b) * Math.cos(w) - (x - a) * Math.sin(w)) < 2.1); };
    assert.ok(free(X, Y), `${s.name}: the yard is not free`); assert.ok(Math.min(...land.roads.map(r => { let b = 1e9; for (let k = 0; k < r.points.length; k += 3) b = Math.min(b, Math.hypot(r.points[k] - s.x, r.points[k + 1] - s.y)); return b; })) < 18, `${s.name} lies on a street`);
    let next = [[0, 0]], there = false, n = 0; const been = new Set(['0,0']); while (next.length && !there) { const more: number[][] = []; for (const [i, j] of next) { n++; if (Math.hypot(X + i - s.x, Y + j - s.y) < 3) { there = true; break; } for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const k = `${a},${b}`; if (been.has(k) || Math.abs(a) > 130 || Math.abs(b) > 130) continue; been.add(k); if (free(X + a, Y + b)) more.push([a, b]); } } next = more; } assert.ok(there, `${s.name}: no way in`); most = Math.max(most, n);
  }
  t.diagnostic(all.map(s => s.name).join(', '));
});
