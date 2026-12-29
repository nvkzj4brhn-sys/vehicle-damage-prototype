// The fire brigade: a truck comes over the roads to a car that burns, puts the fire out and drives off, gets there without hitting anybody, appears where nobody sees it, and changes nothing as long as nothing burns.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Brigade, type Phase } from '../../web/src/brigade.ts';
import { Fire, type Fuelled } from '../../web/src/fire.ts';
import { FIRETRUCK, KINDS, SLOT_KINDS, slotCars, stockOf } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { HALF_WIDTH, type Land } from '../../web/src/land.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { Railway } from '../../web/src/rail.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { RED, settle, Traffic, type Driver } from '../../web/src/traffic.ts';

const alone: Preset = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, place = (id: string) => ({ ...PRESETS.find(p => p.id === id)!, other: undefined }), car = carOf('sedan', 'basic');
const settled = await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v))), lands: Record<string, Land> = {};
for (const [id, k] of [['park', 0], ['city', 2]] as const) { await Sim.create(car, place(id), 0); lands[id] = parkLand(k)!; }

interface Run { sim: Sim; t: Traffic; b: Brigade; fire: Fire; time: number }
/** The player's car stands at point `i` of a road, `left` of its middle, with this traffic around it. After `each` says true it is over. */
async function run(id: string, road: number, i: number, left: number, count: number, seconds: number, each: (r: Run) => boolean | void, brigade = true) {
  const land = lands[id], p = land.roads[road].points, a = Math.atan2(p[i * 3 + 4] - p[i * 3 + 1], p[i * 3 + 3] - p[i * 3]), at = { x: p[i * 3] - Math.sin(a) * left, y: p[i * 3 + 1] + Math.cos(a) * left, z: p[i * 3 + 2] + 0.5, heading: a + 0.4 };
  const sim = await Sim.create(car, place(id), 0, DT, false, at, slotCars()), t = new Traffic(land, settled, 5), b = new Brigade(land, t), fire = new Fire(3), rail = land.city && new Railway(land.city, 3); if (brigade) t.brigade = b; if (rail) t.ways!.closed = k => rail.closed(k); sim.fuel(true); sim.controls({ ...NO_INPUT, handbrake: 1 }); t.restart(at.x, at.y); t.setCount(count, undefined, 40);
  const cars = function* (): Generator<Fuelled> { yield { car: 0, key: 'c0', vehicle: 'sedan', file: car }; for (let k = 0; k < SLOT_KINDS.length; k++) { const c = t.slotOf(k), o = sim.carCount + k; if (c) yield { car: o, key: `t${c.id}-${c.replaced}-${c.real}`, vehicle: sim.fileOf(o).name, file: sim.fileOf(o) }; } }, r = { sim, t, b, fire, time: 0 };
  for (; r.time < seconds; r.time += 0.01) { sim.step(20); fire.step(0.01, sim, cars); b.step(0.01, sim, fire, brigade); if (t.ways) t.ways.time += 0.01; t.step(0.01, sim); if (rail) { rail.step(0.01, (y, p, q) => t.onTrack(y, p, q, sim)); sim.railway(rail); } if (each(r)) break; } return r;
}
/** How far two cars overlap, both seen as rows of circles, m. */
const overlap = (a: Driver, b: Driver) => { let deep = 0; if (Math.abs(a.pz - b.pz) > 3 || Math.hypot(a.px - b.px, a.py - b.py) > 16) return 0; for (const o of a.type.shape.rings) for (const q of b.type.shape.rings) deep = Math.max(deep, a.type.shape.side + b.type.shape.side - Math.hypot(a.px + a.hx * o - b.px - b.hx * q, a.py + a.hy * o - b.py - b.hy * q)); return deep; };
const longest = (land: Land, kind: number) => land.roads.map((r, k) => ({ k, n: r.kind === kind ? r.points.length / 3 : 0 })).sort((a, b) => b.n - a.n)[0].k;

test('there is always one fire truck to spare, red, whatever else drives', () => {
  for (const mix of [[0], [0, 1, 2, 3, 4, 5], KINDS.map((_, k) => k), [10], [5, 11]]) assert.ok(stockOf(mix).includes(FIRETRUCK), mix.join()); assert.equal(stockOf([0, 1, 2, 3, 4, 5]).filter(k => k === FIRETRUCK).length, 1);
});

// Where the car burns: map, sort of road, how far along it, m left of the middle of the road.
for (const [id, kind, share, left] of [['city', 4, 0.4, 1.5], ['city', 7, 0.55, -7], ['city', 0, 0.3, -5], ['park', 1, 0.5, -1.5], ['park', 0, 0.7, 5]] as const) test(`${id}, ${['highway', 'country road', '', '', 'street', '', '', 'boulevard'][kind]}: a truck comes, puts the fire out and drives off`, async t => {
  const land = lands[id], road = longest(land, kind), i = Math.round(land.roads[road].points.length / 3 * share), seen: Phase[] = [], times: number[] = []; let knocks = 0, deep = 0, off = 0, closest = 1e9, lit = false, jump = 0, was: number[] | undefined, out = 0;
  const r = await run(id, road, i, left, 60, 125, ({ sim, t: tr, b, fire, time }) => {
    if (!lit && time > 1) { fire.light(0, 0.5); lit = true; } const s = b.state, c = b.truck, me = sim.of(0); if (lit && !out && !fire.burning && time > 2) out = time; if (s && s.phase !== seen.at(-1)) { seen.push(s.phase); times.push(time); } if (!c) return seen.at(-1) === 'away';
    if (!was) { const far = Math.hypot(c.px - me.x, c.py - me.y); assert.ok(far > 480 || (far > 130 && !tr.police.open(me.x, me.y, c.px, c.py)), `it appears ${far.toFixed(0)} m away, in view`); assert.equal(c.paint, RED); assert.equal(c.kind, FIRETRUCK); } else jump = Math.max(jump, Math.hypot(c.px - was[0], c.py - was[1])); was = [c.px, c.py];
    if (c.slot >= 0 && sim.where(c.slot).g > 0.4) knocks++; if (s!.phase !== 'away') closest = Math.min(closest, Math.hypot(c.px - me.x, c.py - me.y)); if (Math.round(time * 100) % 10 === 0) { for (const o of tr.cars) if (o !== c && !o.off) deep = Math.max(deep, overlap(c, o)); if (s!.phase === 'drive') { let best = 1e9; land.roads.forEach(q => { for (let k = 0; k < q.points.length; k += 3) best = Math.min(best, Math.hypot(q.points[k] - c.px, q.points[k + 1] - c.py) - HALF_WIDTH[q.kind]); }); off = Math.max(off, best); } }
    if (s!.phase === 'away') { assert.ok(!c.crew!.blue && s!.water.lights === 0, 'without its lights'); return time > times.at(-1)! + 6 && c.v > 3; }
  });
  t.diagnostic(`${seen.map((p, k) => `${p} ${times[k].toFixed(1)}`).join(', ')}; out after ${(out - 1).toFixed(0)} s; closest ${closest.toFixed(1)} m; overlap ${deep.toFixed(2)} m, ${off.toFixed(1)} m off the road`);
  if (seen[0] === 'called') seen.shift(); // not seen if a truck is found at once
  assert.deepEqual(seen, ['drive', 'spray', 'done', 'away']); assert.ok(out > 8 && out < 90, `out after ${out}`); assert.ok(r.fire.of(0)!.lit < 0); assert.ok(closest > 5.5, 'it keeps clear of the burning car'); assert.equal(knocks, 0, 'it hits nobody'); assert.ok(deep < 0.35, `overlap ${deep}`); assert.ok(off < 1.5, 'it stays on the road'); assert.ok(jump < 0.6, `it jumps ${jump} m`);
  assert.ok(r.b.state!.water.left < 2150 - 60, 'water was used');
});

test('into a street that ends it comes too, and stays there afterwards', async () => {
  const land = lands.city, road = land.roads.findIndex((r, k) => r.kind === 5 && !r.closed && !r.oneway && land.city!.meetings[k].length === 1 && r.points.length / 3 > 55), n = land.roads[road].points.length / 3, out = land.city!.meetings[road][0].i ? -1 : 1; let lit = false; const seen = new Set<string>(); let where: number[] | undefined;
  const r = await run('city', road, out > 0 ? n - 14 : 13, 1.5, 60, 85, ({ fire, b, time }) => { if (!lit && time > 1) { fire.light(0, 0.5); lit = true; } const c = b.truck; if (b.state) seen.add(b.state.phase); if (b.state?.phase === 'away' && c) { where ??= [c.px, c.py, time]; return time > where[2] + 8; } });
  assert.deepEqual([...seen], ['called', 'drive', 'spray', 'done', 'away']); assert.ok(!r.fire.burning); const c = r.b.truck!; assert.ok(Math.hypot(c.px - where![0], c.py - where![1]) < 0.5 && !c.crew!.blue, 'it stands there without its lights');
});

test('where no road leads, it does not come, and says so', async () => {
  const land = lands.park, road = longest(land, 1), p = land.roads[road].points, n = p.length / 3; let i = 0, left = 0; // far from every road
  for (let k = 20; k < n - 20 && !left; k += 7) for (const d of [70, -70, 95, -95]) { const a = Math.atan2(p[k * 3 + 4] - p[k * 3 + 1], p[k * 3 + 3] - p[k * 3]), x = p[k * 3] - Math.sin(a) * d, y = p[k * 3 + 1] + Math.cos(a) * d; if (land.roads.every(r => { for (let q = 0; q < r.points.length; q += 3) if (Math.hypot(r.points[q] - x, r.points[q + 1] - y) < 62) return false; return true; })) { i = k; left = d; break; } }
  assert.ok(left); const seen = new Set<string>(); let lit = false; await run('park', road, i, left, 20, 14, ({ fire, b, time }) => { if (!lit && time > 1) { fire.light(0, 0.5); lit = true; } if (b.state) seen.add(b.state.phase); assert.equal(b.truck, undefined); }); assert.deepEqual([...seen], ['lost']);
});

test('a truck that is hit gives up, and a new drive clears everything', async () => {
  const land = lands.city, road = longest(land, 4), i = Math.round(land.roads[road].points.length / 3 * 0.4); let lit = false, broke = -1, n = 0;
  const r = await run('city', road, i, 1.5, 30, 40, ({ fire, b, t, time }) => { if (!lit && time > 1) { fire.light(0, 0.5); lit = true; } n = Math.max(n, b.state?.n ?? 0); if (b.truck && broke < 0 && time > 12) { broke = time; b.truck.wreck = true; } if (broke > 0 && time > broke + 0.1 && time < broke + 4) { assert.ok(!b.truck, 'nobody drives it any more'); assert.ok(!t.cars.some(c => c.crew?.busy || c.crew?.blue)); } if (n === 2 && b.truck) return true; });
  assert.ok(broke > 0 && n === 2, 'another one is called'); assert.ok(r.b.truck); const many = r.t.cars.length; r.t.restart(0, 0); assert.equal(r.b.truck, undefined); assert.equal(r.b.state, undefined); assert.ok(r.t.cars.length < many && !r.t.cars.some(c => c.crew?.busy));
});

test('it can be switched off, and while nothing burns the traffic is exactly the same', async () => {
  const land = lands.city, road = longest(land, 6), i = 200, places = async (on: boolean) => { const all: number[] = []; const r = await run('city', road, i, 6, 50, 9, ({ t, time }) => { if (Math.round(time * 100) % 100 === 0) for (const c of t.cars) all.push(c.px, c.py, c.v); }, on); assert.equal(r.b.state, undefined); return all; };
  const a = await places(true), b = await places(false); assert.deepEqual(a, b);
  let lit = false; const off = await run('city', road, i, 6, 10, 12, ({ fire, time }) => { if (!lit && time > 1) { fire.light(0, 0.5); lit = true; } }, false); assert.ok(off.fire.burning && !off.b.truck);
});
