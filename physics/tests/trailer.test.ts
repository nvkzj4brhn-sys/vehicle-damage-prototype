// Trailers: vehicles of their own on a coupling that can break. Every combination once, not for every car.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLES, lookAhead, make, restore, toPreset } from '../../web/src/center.ts';
import { carOf, TRAILERS, trailersFor } from '../../web/src/garage/index.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim } from '../../web/src/sim.ts';
import { bodyOf } from '../../web/src/structures.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' };
const flat: Preset = { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const PAIRS = [['sedan', 'cargo'], ['suv', 'caravan'], ['hatch', 'caravan'], ['truck', 'semi']];
const towing = (id: string, trailer: string, preset: Preset = flat, speed = 0, easy = false) =>
  Sim.create(carOf(id, 'fine'), preset, speed, undefined, false, undefined, undefined, preset.drive && !easy ? { vehicle: id, aids: 'all', manual: false } : undefined, undefined, undefined, [{ behind: 0, car: carOf(trailer, 'fine') }]);
const go = (s: Sim, c: object, seconds: number, each = () => {}) => { s.controls({ ...NO_INPUT, ...c }); for (let t = 0; t < seconds * 20; t++) { s.step(100); each(); } };
/** Speed in km/h, how upright both are, and how far they are bent against each other in degrees. */
const look = (s: Sim) => { const a = s.of(0), b = s.of(s.carCount - 1), bend = Math.atan2(a.hx * b.hy - a.hy * b.hx, a.hx * b.hx + a.hy * b.hy) * 57.3; return { v: Math.hypot(a.vx, a.vy) * 3.6, tv: Math.hypot(b.vx, b.vy) * 3.6, up: Math.min(a.up, b.up), bend, y: a.y, broken: a.broken + b.broken }; };

for (const [id, trailer] of PAIRS) test(`${id} with ${trailer}: stands still, pulls, bends, brakes and backs up without damage`, ONCE, async () => {
  const s = await towing(id, trailer); assert.equal(s.carCount, 2); assert.ok(s.maxFrequency() < 4000, `${s.maxFrequency().toFixed(0)} 1/s`);
  go(s, {}, 1.5); assert.ok(look(s).v < 1 && look(s).tv < 1, 'stands still');
  go(s, { gas: 1 }, 6); let q = look(s); assert.ok(q.v > 25, `${q.v.toFixed(0)} km/h`); assert.ok(Math.abs(q.v - q.tv) < 2, 'both equally fast'); assert.ok(Math.abs(q.bend) < 2, 'in line');
  go(s, { gas: 0.3, steer: 0.4 }, 2); q = look(s); assert.ok(Math.abs(q.bend) > 3 && Math.abs(q.bend) < 60, `bent by ${q.bend.toFixed(0)}°`); assert.ok(q.up > 0.97, 'upright');
  let stopped = false; for (let k = 0; k < 120 && !stopped; k++) { go(s, { brake: 1 }, 0.05); stopped = look(s).v < 3; } assert.ok(stopped, 'stops'); // held longer, it would back up
  q = look(s);
  assert.deepEqual(s.hitched(), [true]); assert.equal(q.broken, 0, 'nothing broken');
  const e = s.stats(); assert.ok(Math.abs(e.error) / Math.max(1, e.startEnergy) < 0.02 || Math.abs(e.error) < 60000, `energy error ${e.error.toFixed(0)} J`);
});

test('backs up: straight for a while, and folds up when it goes on', ONCE, async () => {
  for (const [id, trailer] of PAIRS) {
    const s = await towing(id, trailer); go(s, {}, 1); go(s, { brake: 0.4 }, 3); const q = look(s), a = s.of(0); assert.ok(a.vx * a.hx + a.vy * a.hy < -0.7, `${trailer} rolls back`); assert.ok(Math.abs(q.bend) < 15, `${q.bend.toFixed(0)}°`); assert.equal(q.broken, 0);
    go(s, { brake: 0.4, steer: 0.5 }, 2); assert.ok(Math.abs(look(s).bend) > Math.abs(q.bend) + 2, 'steering bends it'); assert.deepEqual(s.hitched(), [true]);
  }
});

test('a trailer makes the start slower and brakes with the car', ONCE, async () => {
  const run = async (trailer: string) => { const s = trailer ? await towing('sedan', trailer) : await Sim.create(carOf('sedan', 'fine'), flat, 0, undefined, false, undefined, undefined, { vehicle: 'sedan', aids: 'all', manual: false }); go(s, {}, 1); go(s, { gas: 1 }, 5); return look(s).v; };
  const alone = await run(''), small = await run('cargo'), van = await run('caravan'); assert.ok(alone > small + 3 && small > van + 1, [alone, small, van].map(v => v.toFixed(0)).join(' > '));
  const b = await towing('sedan', 'caravan', flat, 80); let far = 0; go(b, {}, 0.2); let stopped = false; go(b, { brake: 1 }, 5, () => { stopped ||= look(b).v < 2; if (!stopped) far += look(b).v / 3.6 * 0.05; }); assert.ok(stopped); assert.ok(far < 45, `stops within ${far.toFixed(0)} m from 80 km/h`);
});

test('a lane change at 100 km/h stays upright and together', ONCE, async () => {
  for (const [id, trailer] of [['sedan', 'cargo'], ['suv', 'caravan'], ['truck', 'semi']]) {
    const s = await towing(id, trailer, flat, id === 'truck' ? 80 : 100); let up = 1, bend = 0; const see = () => { const q = look(s); up = Math.min(up, q.up); bend = Math.max(bend, Math.abs(q.bend)); };
    go(s, { gas: 0.4 }, 1, see); go(s, { gas: 0.4, steer: 0.3 }, 0.5, see); go(s, { gas: 0.4, steer: -0.3 }, 0.5, see); go(s, { gas: 0.4 }, 3, see);
    assert.ok(up > 0.93, `${trailer}: leans to ${up.toFixed(2)}`); assert.ok(bend < 45, `${trailer}: ${bend.toFixed(0)}°`); assert.deepEqual(s.hitched(), [true]);
  }
});

test('the coupling holds in a moderate crash and tears in a hard one', ONCE, async () => {
  const wall = PRESETS.find(p => p.id === 'wall')!;
  for (const [speed, holds] of [[30, true], [120, false]] as const) { const s = await towing('sedan', 'cargo', wall, speed); s.step(5000); assert.deepEqual(s.hitched(), [holds], `${speed} km/h`); const e = s.stats(); assert.ok(Math.abs(e.error) < 0.02 * e.startEnergy, 'energy adds up'); }
  const s = await towing('truck', 'semi', wall, 80); s.step(5000); assert.deepEqual(s.hitched(), [false]); assert.ok(look(s).broken > 5); for (const v of s.positions()) assert.ok(Number.isFinite(v));
});

test('the coupling keeps its two halves together', ONCE, async () => {
  for (const [id, trailer] of PAIRS) {
    const s = await towing(id, trailer), n = carOf(id, 'fine').nodes.length * 3; go(s, {}, 1);
    const near = () => { const p = s.positions(), a = s.of(0), b = s.of(1); return p.length > n ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }, first = near(); go(s, { gas: 1 }, 4);
    assert.ok(Math.abs(near() - first) < 0.25, `${trailer}: ${(near() - first).toFixed(2)} m`);
  }
});

test('the crash test center: a trailer belongs to its car', ONCE, async () => {
  const base = PRESETS.find(p => p.center)!, items = [make('car', 6, 0.4, 0, { speed: 0, vehicle: 'truck', trailer: 'semi' }), make('car', -26, -7, 90, { speed: 80, paint: 1 })];
  const p = toPreset(items, base); assert.deepEqual(p.tows, [{ behind: 0, trailer: 'semi' }]);
  const hit = lookAhead(items).hit!; assert.ok(hit && hit.t > 1 && hit.t < 1.6, 'the trailer is in the way'); assert.equal(lookAhead([{ ...items[0], trailer: undefined }, items[1]]).hit, undefined, 'without it nothing is');
  assert.equal(lookAhead([make('car', 0, 0, 0, { trailer: 'cargo' })]).overlap, undefined);
  const kept = restore(JSON.parse(JSON.stringify([...items, make('car', 40, 0, 0, { paint: 2, trailer: 'semi' })]))); assert.equal(kept[0].trailer, 'semi'); assert.equal(kept[2].trailer, undefined, 'a sedan cannot pull that one');
  for (const e of EXAMPLES.filter(e => e.items.some(i => i.trailer))) { const o = lookAhead(e.items); assert.ok(o.hit && !o.overlap, e.name); }
  const s = await Sim.create(carOf('truck', 'fine'), p, 0, undefined, false, undefined, undefined, undefined, [carOf('sedan', 'fine')], undefined, [{ behind: 0, car: carOf('semi', 'fine') }]);
  s.step(5000); assert.equal(s.carCount, 3); assert.ok(s.of(1).broken > 5, 'the car is wrecked'); assert.ok(s.of(2).x > 3, 'the trailer stays between');
});

test('hanging on the coupling is no hit: both keep their speed until something else is met', ONCE, async () => {
  const base = PRESETS.find(p => p.center)!;
  for (const [id, trailer] of PAIRS) {
    const s = await towing(id, trailer, toPreset([make('car', 0, 0, 0, { speed: 60, vehicle: id, trailer })], base)); s.step(6000);
    for (const k of [0, 1]) assert.ok(s.of(k).hitAt < 0, `${id} with ${trailer}`); assert.ok(Math.abs(look(s).v - 60) < 1, `${look(s).v.toFixed(1)} km/h`);
  }
});

test('bodies hang on their structures, and every vehicle has its choice', ONCE, () => {
  assert.deepEqual(['sedan', 'truck', 'tank'].map(v => trailersFor(v).map(t => t.id)), [['cargo', 'caravan', 'carrier'], ['semi'], []]);
  for (const id of Object.keys(TRAILERS)) {
    const car = carOf(id, 'fine'), mass = car.nodes.reduce((m, n) => m + n.mass, 0), body = bodyOf(id); assert.ok(mass > 500 && mass < 12000);
    for (const m of body) { assert.ok(m.idx.every(i => i * 3 < m.pos.length)); for (let i = 0; i < m.pos.length; i += 3) { const p = m.pos.slice(i, i + 3); assert.ok(Math.min(...car.nodes.map(n => Math.hypot(n.pos[0] - p[0], n.pos[1] - p[1], n.pos[2] - p[2]))) < 1.3, `${id} ${m.kind} at ${p.map(v => v.toFixed(2))}`); } }
  }
});
