// The pressure and the splinters of a bursting shell, and the holes they leave. Needs a tank's shells but no particular car, so this runs once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyOf, carOf } from '../../web/src/garage/index.ts';
import { arrivesAt, Finder, frontAt, HOLE, HoleLog, pressureAt, WENT, type Hole } from '../../web/src/holes.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { Sim } from '../../web/src/sim.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' }, X = 40;
const tank = carOf('tank', 'fine'), flat: Preset = { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const facing = async (target: string, extra: Partial<Preset> = {}) => { const s = await Sim.create(tank, { ...flat, other: { x: X, y: 0, heading: Math.PI / 2 }, ...extra }, 0, undefined, false, undefined, undefined, undefined, [carOf(target, 'fine')]); s.step(1500); s.holesSince(); return s; };
/** A shell that comes down on the ground this far to the left of the car, and what it has done to it. */
const beside = async (away: number, target = 'sedan', extra: Partial<Preset> = {}) => {
  const s = await facing(target, extra), log = new HoleLog(); s.shoot(0, [X - 0.9 - away, 0, 4], [0, 0, -900]); s.step(200); log.add(s.holesSince(), 2, []); s.step(3000);
  const all = (log.cars.get('c1') ?? []).filter(h => h.kind < WENT.wave); assert.ok(s.positions().every(Number.isFinite)); return { s, all, dent: s.stats().otherDent, broken: s.of(1).broken };
};

test('the farther away a shell bursts, the fewer holes and the smaller the dent', ONCE, async t => {
  const [near, mid, far] = [await beside(1.5), await beside(4), await beside(12)];
  for (const [d, r] of [[1.5, near], [4, mid], [12, far]] as const) t.diagnostic(`${d} m: ${r.all.length} hits, dent ${(r.dent * 100).toFixed(0)} cm, ${r.broken} beams`);
  assert.ok(near.all.length > 2 * mid.all.length && mid.all.length > far.all.length && far.all.length > 0); assert.ok(near.dent > 0.04 && near.dent > mid.dent && far.dent < 0.02); assert.ok(far.broken < 10);
  const sizes = near.all.map(h => h.size * 1000); assert.ok(Math.min(...sizes) < 3 && Math.max(...sizes) < 60, 'from tiny ones to thumb-sized ones'); assert.ok(near.all.some(h => h.kind === WENT.in) && near.all.some(h => h.kind === WENT.out) && near.all.some(h => h.kind === WENT.mark));
});

test('pressure and splinters take their time to arrive', ONCE, async () => {
  const s = await facing('sedan'); s.shoot(0, [X - 6.9, 0, 0.1], [0, 0, -900]); s.step(2); const calm = s.positions().slice(); s.step(4); // 2 ms: the front has come 3 m
  const moved = () => { const p = s.positions(); let most = 0; for (let i = tank.nodes.length * 3; i < p.length; i++) most = Math.max(most, Math.abs(p[i] - calm[i])); return most; };
  assert.ok(moved() < 0.0005); s.step(60); assert.ok(moved() > 0.01, `${moved()}`);
  const h = s.holesSince()!; for (let o = 0; o < h.length; o += HOLE) if (h[o + 9] < WENT.wave) { const d = Math.hypot(h[o + 10] - h[o + 14], h[o + 11] - h[o + 15], h[o + 12] - h[o + 16]); if (h[o + 13] >= 0) assert.ok(h[o] - h[o + 13] > d / 1400 && h[o] - h[o + 13] < d / 500, 'about 1 km/s'); }
});

test('a wall keeps splinters off, and armor stops them', ONCE, async t => {
  const wall = await beside(3, 'sedan', { boxes: [{ x: X - 2, y: 0, halfX: 0.2, halfY: 6, height: 4, yaw: 0 }] }), open = await beside(3); t.diagnostic(`${wall.all.length} behind the wall, ${open.all.length} without`); assert.equal(wall.all.length, 0); assert.ok(wall.dent < open.dent / 2);
  const armor = await beside(2, 'tank'); assert.ok(armor.all.length > 10); assert.ok(armor.all.every(h => h.kind === WENT.mark)); assert.ok(armor.broken < 10); assert.equal(armor.s.tank(false, 1)![8], 0);
});

test('every hole finds its place on the visible body, close to where the structure was hit', ONCE, async t => {
  // The tracks of a tank are drawn in another way and show none.
  for (const id of ['sedan', 'hatch', 'rally', 'limo', 'suv', 'pickup', 'van', 'muscle', 'towtruck', 'sports', 'buggy', 'proto', 'truck', 'bus', 'firetruck', 'tank']) {
    const { all } = await beside(1.5, id), car = carOf(id, 'fine'), body = bodyOf(id), start = performance.now(), f = new Finder(car, body), made = performance.now(), index = new Map(car.nodes.map((n, i) => [n.id, i]));
    let placed = 0; const put = (h: Hole) => { const [a, b, c] = car.surface[h.tri].map(q => car.nodes[index.get(q)!].pos); return [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * h.u + (c[k] - a[k]) * h.v); };
    for (const h of all) { const spots = f.find(h), at = put(h); if (spots.length) placed++; for (const s of spots) { const m = body[s.mesh], p = [0, 1, 2].map(k => { const v = [0, 1, 2].map(q => m.pos[m.idx[s.tri + q] * 3 + k]); return v[0] + (v[1] - v[0]) * s.u + (v[2] - v[0]) * s.v; }); assert.ok(Math.hypot(...p.map((v, k) => v - at[k])) < 0.31); } }
    t.diagnostic(`${id}: ${placed} of ${all.length}, ${(made - start).toFixed(0)} ms to sort the body, ${((performance.now() - made) / all.length).toFixed(2)} ms each`); assert.ok(placed > (id === 'tank' ? 0.6 : id === 'proto' ? 0.8 : id === 'buggy' ? 0.7 /* open: much of it is behind no metal */ : 0.85) * all.length, id);
  }
});

test('armor-piercing shells leave a hole on each side', ONCE, async () => {
  const s = await facing('sedan'), log = new HoleLog(); s.shoot(1, [X - 6, 0, 0.6], [1550, 0, 0]); s.step(200); log.add(s.holesSince(), 2, []);
  const all = log.cars.get('c1')!; assert.ok(all.some(h => h.kind === WENT.in) && all.some(h => h.kind === WENT.out)); assert.equal(log.count(99).through, all.length); assert.equal(log.count(0).through, 0, 'not before it was fired'); assert.equal(log.worst(99)!.key, 'c1'); log.clear(); assert.equal(log.worst(99), undefined);
  const one = new Float64Array(HOLE); one[1] = 2; log.add(one, 2, [{ slot: 0, use: 'taxi' }]); log.add(one, 2, []); assert.deepEqual([...log.cars.keys()], ['taxi'], 'traffic goes by its own name');
});

test('the front of the pressure on the page is the one of the physics', ONCE, () => {
  assert.ok(pressureAt(2) > 100 && pressureAt(10) > 10 && pressureAt(10) < 40 && pressureAt(20) < 12); // kPa, for 3 kg of TNT
  for (const r of [1, 5, 15]) assert.ok(Math.abs(frontAt(arrivesAt(r)) - r) < 0.1); assert.ok(arrivesAt(15) < 15 / 343);
});

/** Pieces that hang together, largest first, and which of the car's parts have come off. */
const pieces = (s: Sim, id: string, place = 1) => {
  const car = carOf(id, 'fine'), index = new Map(car.nodes.map((n, i) => [n.id, i])), up = car.nodes.map((_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i]; return i; }, strain = s.strainOf(place);
  car.beams.forEach((b, k) => { if (strain[k] >= 0) up[top(index.get(b.a)!)] = top(index.get(b.b)!); });
  const size = new Map<number, number>(); car.nodes.forEach((_, i) => size.set(top(i), (size.get(top(i)) ?? 0) + 1));
  return { sizes: [...size.values()].sort((a, b) => b - a), off: place >= s.carCount ? [] : car.parts.filter((_, i) => s.parts(place)[i] === 2).map(p => p.id) };
};

test('a hit tears pieces out of the body and doors off, and what is torn off flies away and comes to rest', ONCE, async t => {
  for (const id of ['sedan', 'hatch', 'rally', 'limo', 'suv', 'pickup', 'van', 'muscle', 'towtruck', 'sports', 'buggy', 'proto', 'truck', 'bus', 'firetruck']) {
    const s = await facing(id), log = new HoleLog(); s.shoot(0, [X - 1.6, -0.3, 0.7], [900, 0, 0]); s.step(400); log.add(s.holesSince(), 2, []); s.step(2000);
    const { sizes, off } = pieces(s, id), flown = s.positions(), told = log.count(99).pieces; s.step(28000); const later = s.positions();
    t.diagnostic(`${id}: ${sizes.filter(n => n > 2).length} pieces of ${sizes.slice(0, 5).join(', ')} points, ${told} of the body, off: ${off.join(' ') || '-'}`);
    assert.ok(sizes[0] > (id === 'buggy' ? 0.25 : 0.3) * carOf(id, 'fine').nodes.length, 'the middle of the car stays'); assert.ok(sizes.filter(n => n > 2).length > (['truck', 'bus', 'firetruck'].includes(id) ? (id === 'truck' ? 2 : -1) : 8)); if (!['bus', 'firetruck'].includes(id)) assert.ok(told >= 1); if (!['truck', 'bus', 'firetruck'].includes(id)) assert.ok(off.length > 2); // the big ones lose a door or two and get holes
    assert.ok(flown.every(Number.isFinite) && later.every(Number.isFinite)); s.step(1); const last = s.positions(); let most = 0; for (let i = tank.nodes.length * 3; i < last.length; i++) most = Math.max(most, Math.abs(last[i] - later[i])); assert.ok(most < 0.002, `still moving, ${most * 2000} m/s`);
  }
});

test('a near miss tears doors off, one farther away tears nothing off', ONCE, async t => {
  const got = []; for (const d of [2, 6, 10]) { const { s } = await beside(d), p = pieces(s, 'sedan'); got.push(p); t.diagnostic(`${d} m: ${p.sizes.length} pieces, off: ${p.off.join(' ') || '-'}`); }
  assert.ok(got[0].off.length >= 1); assert.equal(got[1].off.length + got[2].off.length, 0); assert.equal(got[1].sizes.length, 1);
});

test('a traffic car that was blown up and comes back is whole again, for shells too', ONCE, async () => {
  const UP = 260; // in the air, well above the hills of the park, where one car stands parked already
  const sedan = carOf('sedan', 'fine'), s = await Sim.create(tank, PRESETS.find(p => p.park)!, 0, undefined, false, { x: 0, y: 0, heading: 0 }, [{ vehicle: 'sedan', car: sedan }]), log = new HoleLog(), at = Float32Array.from(sedan.nodes.flatMap(n => [n.pos[0] + X, n.pos[1], n.pos[2] + UP]));
  s.put(0, at, [0, 0, 0], 0); s.step(20); s.shoot(0, [X, -2, UP + 0.6], [0, 900, 0]); s.step(3000); assert.ok(pieces(s, 'sedan', 2).sizes.length > 5);
  s.put(0, at, [0, 0, 0], 0); s.step(200); assert.equal(pieces(s, 'sedan', 2).sizes.length, 1); s.put(0, at, [0, 0, 0], 0); s.step(20); s.holesSince(); s.shoot(1, [X, -6, UP + 0.6], [0, 1550, 0]); s.step(200); log.add(s.holesSince(), 2, [{ slot: 0, use: 'taxi' }]);
  assert.ok(log.cars.get('taxi')!.some(h => h.kind === WENT.in) && log.cars.get('taxi')!.some(h => h.kind === WENT.out));
});
