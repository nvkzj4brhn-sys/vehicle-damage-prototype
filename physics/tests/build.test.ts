// Build mode: what the player puts on the maps stands on the ground there, stays put, and is hit like everything else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../web/src/breakable.ts';
import { apart, BREAKABLE, compass, make, outline, restore, type Item } from '../../web/src/center.ts';
import { levelAt } from '../../web/src/city.ts';
import { groundAt, HALF_WIDTH, HIGHWAY, keepIn, LANES, type Land } from '../../web/src/land.ts';
import { mapOf, PRESETS, type Preset } from '../../web/src/presets.ts';
import { Placed } from '../../web/src/placed.ts';
import { NO_INPUT, parkLand, Sim, type Place } from '../../web/src/sim.ts';
import { slotCars, USUAL } from '../../web/src/fleet.ts';
import { begin, foresee, STEADY } from '../../web/src/foresee.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';
import { clearRoad, clearSpot, heightOf, lay, MOST_PUT, roadAt, spaces, Taken, takenBy, takenOn, wayAlong } from '../../web/src/site.ts';
import { forecast, PARKED } from '../../web/src/forecast.ts';
import { carFor, KIND } from './which.ts';
const edge = (x: number, y: number) => keepIn(false, 1980, x, y);

const preset = (id: string) => PRESETS.find(p => p.id === id)!;
const landOf = async (p: Preset) => { if (p.park && !parkLand(mapOf(p))) await Sim.create(carFor('sedan'), p, 0); return p.park ? parkLand(mapOf(p)) : undefined; };
/** A drive with those things there. */
async function drive(id: string, items: Item[], place?: Place, speed = 0) {
  const base = preset(id), first = base.other ? 2 : 1, cars = items.filter(i => i.kind === 'car' && !i.me), tows = cars.flatMap((c, k) => (c.trailer ? [{ behind: first + k, trailer: c.trailer }] : []));
  const others = [...(base.other ? [carFor('sedan')] : []), ...cars.map(c => carFor(c.vehicle ?? 'sedan'))];
  return Sim.create(carFor(KIND), { ...base, placed: items, tows }, speed, undefined, false, place, undefined, undefined, others, undefined, tows.map(t => ({ behind: t.behind, car: carFor(t.trailer) })));
}
const places = (s: Sim) => { const p = s.pieces()!; return Array.from({ length: s.pieceCount }, (_, k) => [...p.subarray(k * 7, k * 7 + 3)]); };
/** The place on this road where it is steepest along its way, and one where it is nearly level. */
function slope(land: Land, kind: number) {
  let best = [0, 0, 0, 0]; for (const r of land.roads) if (r.kind === kind) for (let i = 20; i < r.points.length / 3 - 20; i++) { const [x0, y0, , x1, y1] = [...r.points.subarray(i * 3, i * 3 + 3), ...r.points.subarray(i * 3 + 15, i * 3 + 18)], rise = Math.abs(groundAt(land.height, x1, y1)[0] - groundAt(land.height, x0, y0)[0]) / Math.hypot(x1 - x0, y1 - y0); if (rise > best[0]) best = [rise, x0, y0, Math.atan2(y1 - y0, x1 - x0)]; } return best;
}
/** Moves what would stand in something else to the nearest free place, as the page does. */
function clear(items: Item[], taken: Taken, h: (x: number, y: number) => number) {
  const free = (i: Item, k: number) => outline(i).every(s => (!['car', 'dummy', ...BREAKABLE].includes(i.kind) || taken.at(s, h(s.x, s.y)) === undefined) && items.every((o, q) => q >= k || outline(o).every(b => apart(s, b) > 0.3)));
  items.forEach((i, k) => { const { x, y } = i; for (let n = 0; n < 4000 && !free(i, k); n++) { const r = 0.8 * Math.sqrt(n), a = n * 2.4; i.x = x + r * Math.cos(a); i.y = y + r * Math.sin(a); } });
}
/** One of everything, around a place. */
const everything = (x: number, y: number, dir: number): Item[] => [
  make('car', x, y, dir, { speed: 0, paint: 1, vehicle: 'suv', trailer: 'caravan' }), make('car', x + 6, y + 9, dir + 50, { speed: 0, paint: 2 }), make('wall', x - 9, y + 4, dir), make('barrier', x + 12, y - 6, dir + 90, { long: 14 }), make('pole', x - 5, y + 9, 0), make('ramp', x + 9, y + 1, dir), make('bricks', x - 12, y - 6, dir + 20),
  make('fence', x + 3, y + 16, dir + 70, { long: 12 }), make('light', x - 8, y - 11, dir), make('barrel', x + 1, y - 14, 0), make('crates', x + 14, y + 8, dir), make('rail', x - 18, y, dir, { long: 24 }), make('concrete', x + 20, y, dir + 90, { long: 24 }), make('dummy', x - 3, y + 14, dir)];

for (const [id, what] of [['drive', 'level ground'], ['park', 'a slope'], ['city', 'a street'], ['track', 'the grass']] as const) test(`on ${what} everything stands where it was put`, async t => {
  const base = preset(id), land = await landOf(base), h = heightOf(base, land); let x = 60, y = -30, dir = 30;
  if (id === 'park') { const [, a, b, way] = slope(land!, 1); x = a; y = b; dir = compass(way); } if (id === 'city') { x = land!.start.x; y = land!.start.y + 60; dir = 0; } if (id === 'track') { x = land!.start.x - 30; y = land!.start.y + 40; }
  const items = everything(x, y, dir); if (land) clear(items, new Taken(takenOn(land, land.trees), id === 'park'), h); const s = await drive(id, items), first = base.other ? 2 : 1, was = places(s), own = (base.breakables ?? []).reduce((n, d) => n + build(d).pieces.length, 0), before = [0, 1].map(k => s.of(first + k));
  assert.equal(s.carCount, first + 3); assert.equal(s.pieceCount - own, lay(items, h).stacks.reduce((n, q) => n + q.pieces.length, 0));
  s.step(10000); const now = places(s), after = [0, 1].map(k => s.of(first + k)), moved = Math.max(...now.slice(own).map((p, k) => Math.hypot(...p.map((v, q) => v - was[own + k][q])))), rolled = Math.max(...after.map((c, k) => Math.hypot(c.x - before[k].x, c.y - before[k].y)));
  const dummy = s.dummies()!, stands = dummy[2] - h(items.at(-1)!.x, items.at(-1)!.y);
  t.diagnostic(`rise over the site ${(Math.max(...items.map(i => h(i.x, i.y))) - Math.min(...items.map(i => h(i.x, i.y)))).toFixed(1)} m; pieces moved ${(moved * 100).toFixed(1)} cm, cars ${(rolled * 100).toFixed(1)} cm, dummy's hips ${stands.toFixed(2)} m up, broken ${after.map(c => c.broken)}`);
  assert.ok(moved < 0.06, `a piece moved ${moved} m`); assert.ok(rolled < 0.12); assert.ok(after.every(c => !c.broken)); assert.ok(stands > 0.8 && stands < 1.1);
  for (const k of [0, 1, 2]) assert.ok(s.asleep(first + k), `car ${k} sleeps`);
});

const wayOf = (heading: number) => compass(heading), ahead = (p: Place, d: number, left = 0) => ({ x: p.x + d * Math.cos(p.heading) - left * Math.sin(p.heading), y: p.y + d * Math.sin(p.heading) + left * Math.cos(p.heading) });
/** Drives for a while with what was put there, as the game does. */
function run(s: Sim, p: Placed | undefined, seconds: number, each = (_: number) => {}) { for (let k = 0; k < seconds * 50; k++) { s.step(40); p?.step(0.02, s, [s.of(0)]); each(k / 50); } }

test('on a slope the car runs into a wall, a brick wall and a parked car, and up a ramp without a jolt', async t => {
  const base = preset('park'), land = (await landOf(base))!, h = heightOf(base, land), [, x, y, way] = slope(land, 1), me: Place = { x, y, heading: way }, [a, b, c, d] = [14, 14, 16, 12].map(n => ahead(me, n)), dir = wayOf(way), dents: number[] = [];
  for (const [what, i] of [['wall', make('wall', a.x, a.y, dir, { long: 8 })], ['bricks', make('bricks', b.x, b.y, dir, { long: 6 })], ['car', make('car', c.x, c.y, dir + 180, { speed: 0, paint: 1 })], ['ramp', make('ramp', d.x, d.y, dir, { long: 10, wide: 5, high: 1 })]] as const) {
    const s = await drive('park', [i], me, 50), z0 = s.of(0).z - h(x, y); let high = 0, dent = 0, far = 0; run(s, undefined, 1.6, now => { const o = s.of(0), on = (o.x - x) * Math.cos(way) + (o.y - y) * Math.sin(way); far = Math.max(far, on); high = Math.max(high, o.z - h(o.x, o.y) - z0); if (what !== 'ramp' || now < 0.9) dent = Math.max(dent, s.stats().dent); });
    dents.push(dent); t.diagnostic(`${what}: ${far.toFixed(1)} m on, dent ${(dent * 100).toFixed(0)} cm, ${high.toFixed(2)} m above the road`);
    if (what === 'wall') assert.ok(far < 14 && dent > 0.12); else if (what === 'bricks') assert.ok(dent > 0.02 && far > 12); else if (what === 'car') { const o = s.of(s.putAt); assert.ok(dent > 0.1 && Math.hypot(o.x - c.x, o.y - c.y) > 0.5); } else assert.ok(high > 0.6 && dent < 0.06, `${high} ${dent}`);
  }
});

test('what stands on a bridge is not in the way of the road below', async t => {
  const base = preset('city'), land = (await landOf(base))!; let at: Place & { top: number } | undefined;
  for (const r of land.roads) if (r.kind !== 0) for (let i = 30; i < r.points.length / 3 - 30 && !at; i++) { const [px, py, pz] = r.points.subarray(i * 3, i * 3 + 3), [qx, qy] = r.points.subarray(i * 3 + 9, i * 3 + 11), top = levelAt(land, px, py, 1e6); if (top - pz > 4.5 && top - pz < 14 && levelAt(land, px + 2, py + 2, 1e6) > pz + 4.5 && levelAt(land, px - 2, py - 2, 1e6) > pz + 4.5) at = { x: px, y: py, heading: Math.atan2(qy - py, qx - px), z: pz, top }; }
  assert.ok(at); const p = at, from = { ...ahead(p, -20), heading: p.heading, z: p.z }, dir = wayOf(p.heading), h = heightOf(base, land);
  assert.ok(h(p.x, p.y) > p.z! + 4 && h(p.x, p.y, p.z! + 2) < p.z! + 1);
  const with_ = await drive('city', [make('pole', p.x, p.y, 0), make('ramp', p.x, p.y, dir, { long: 4 }), make('wall', ...Object.values(ahead(p, 1)) as [number, number], dir, { long: 4 })], from, 60), without = await drive('city', [], from, 60);
  for (const s of [with_, without]) run(s, undefined, 2.4); const [a, b] = [with_.of(0), without.of(0)];
  t.diagnostic(`bridge ${(p.top - p.z!).toFixed(1)} m above the road; after 2.4 s the cars are ${Math.hypot(a.x - b.x, a.y - b.y).toFixed(2)} m apart`); assert.ok(!a.touched && a.z < p.z! + 2); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.6 && Math.hypot(a.x - from.x, a.y - from.y) > 30);
});

test('a placed car sets off when the player is near, drives straight, and brakes or rolls on after a hit', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const h = heightOf(preset('drive')), go = async (near: number, rolls: boolean, wall: boolean) => {
    const items = [make('car', 0, 70, 90, { speed: 50, near, rolls, paint: 1 }), ...(wall ? [make('crates', 40, 70, 270)] : [])], s = await drive('drive', items, { x: 0, y: 110, heading: 0 }), p = new Placed(items, h, s); let top = 0, off = 0; run(s, p, 9, () => { const o = s.of(2); top = Math.max(top, Math.hypot(o.vx, o.vy)); off = Math.max(off, Math.abs(o.y - 70)); }); const o = s.of(2); return { ...o, v: Math.hypot(o.vx, o.vy), top, off };
  };
  const far = await go(30, false, false), free = await go(50, false, false), stops = await go(50, false, true), rolls = await go(50, true, true); // there is only one world at a time
  t.diagnostic(`far ${far.x.toFixed(1)} m; free ${free.x.toFixed(0)} m at ${(free.top * 3.6).toFixed(0)} km/h, ${free.off.toFixed(2)} m off its line; after a hit ${stops.x.toFixed(0)} m and ${rolls.x.toFixed(0)} m`);
  assert.ok(Math.abs(far.x) < 0.3 && far.top < 0.3); assert.ok(free.x > 70 && free.top * 3.6 > 46 && free.top * 3.6 < 56 && free.off < 0.5); assert.ok(stops.touched || stops.x > 30); assert.ok(stops.v < 0.5 && stops.x > 34); assert.ok(rolls.x > stops.x + 3);
});

/** A place on a road, `share` of the way along it, in the lane that goes with it. */
const onRoad = (land: Land, road: number, share: number) => { const { points: p, kind } = land.roads[road], i = Math.round((p.length / 3 - 1) * share), a = Math.atan2(p[i * 3 + 4] - p[i * 3 + 1], p[i * 3 + 3] - p[i * 3]), off = LANES[kind]; return { x: p[i * 3] + off * Math.sin(a), y: p[i * 3 + 1] - off * Math.cos(a), dir: compass(a) }; };
const longest = (land: Land, kind: number) => land.roads.map((r, k) => ({ k, n: r.kind === kind ? r.points.length : 0 })).sort((a, b) => b.n - a.n)[0].k;

test('a car that drives by itself follows the road without the player being anywhere near, on every map with roads', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  for (const [id, kind, vehicle, trailer, kmh] of [['park', 1, 'sedan', undefined, 60], ['park', 1, 'suv', 'caravan', 50], ['city', 4, 'bus', undefined, 40], ['city', 7, 'truck', 'semi', 50], ['track', 1, 'tank', undefined, 50]] as const) {
    const base = preset(id), land = (await landOf(base))!, i = make('car', 0, 0, 0, { ...onRoad(land, longest(land, kind), 0.3), vehicle, trailer, speed: kmh, auto: 'road', ring: 60, paint: 1 }), s = await drive(id, [i]), car = s.putAt, p = new Placed([i], heightOf(base, land), s), tr = new Traffic(land, [], 1); assert.equal(p.follow(s, land, tr), 1);
    let far = 0, off = 0, top = 0, was = s.of(car); const me = s.of(0); assert.ok(Math.hypot(me.x - was.x, me.y - was.y) > 60, 'the player is far away');
    for (let k = 0; k < 1500; k++) { s.step(20); p.step(0.01, s, [s.of(0)]); if (tr.ways) tr.ways.time += 0.01; tr.step(0.01, s); const o = s.of(car); far += Math.hypot(o.x - was.x, o.y - was.y); was = o; top = Math.max(top, Math.hypot(o.vx, o.vy) * 3.6); if (k % 10 === 0) { let best = 1e9; for (const r of land.roads) for (let q = 0; q < r.points.length; q += 3) best = Math.min(best, Math.hypot(r.points[q] - o.x, r.points[q + 1] - o.y) - HALF_WIDTH[r.kind]); off = Math.max(off, best); } }
    t.diagnostic(`${id} ${vehicle}: ${far.toFixed(0)} m in 15 s, up to ${top.toFixed(0)} km/h, ${off.toFixed(1)} m off the road`); assert.ok(far > (id === 'city' ? 25 : 60) && top < kmh * 1.12 + 2 && off < 0.6, `${id} ${vehicle} ${far} ${top} ${off}`); assert.ok(!was.touched && was.up > 0.97);
  }
});

test('in free drive it goes round in a circle, and after a hit it stops or drives on', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const h = heightOf(preset('drive')), go = async (more: Partial<Item>, block: boolean) => {
    const items = [make('car', -150, 120, 90, { speed: 40, auto: 'ring', ring: 60, paint: 1, ...more }), ...(block ? [make('crates', -120, 150, 0)] : [])], s = await drive('drive', items), p = new Placed(items, h, s); let off = 0, way = 0, last: number | undefined, late = 0; assert.equal(p.roams, more.auto === 'road');
    run(s, p, 22, now => { const o = s.of(2), a = Math.atan2(o.y - 150, o.x + 150); off = Math.max(off, Math.abs(Math.hypot(o.x + 150, o.y - 150) - 30)); if (last !== undefined) { const d = Math.atan2(Math.sin(a - last), Math.cos(a - last)); way += d; if (now > 14) late += d; } last = a; }); return { off, way, late, touched: s.of(2).touched };
  };
  const free = await go({}, false), stops = await go({}, true), on = await go({ rolls: true }, true), tank = await go({ vehicle: 'tank' }, false), wide = await go({ vehicle: 'truck', trailer: 'semi' }, false);
  t.diagnostic(`free ${free.way.toFixed(1)} rad, ${free.off.toFixed(1)} m off; after a hit ${stops.late.toFixed(2)} and ${on.late.toFixed(2)} rad; tank ${tank.way.toFixed(1)} rad, ${tank.off.toFixed(1)} m off; truck ${wide.way.toFixed(1)} rad, ${wide.off.toFixed(1)} m off`);
  assert.ok(free.way > 5.5 && free.off < 2); assert.ok(stops.late < 0.05 && on.late > 0.8 && !free.touched); assert.ok(tank.way > 4 && tank.off < 3 && wide.way > 3 && wide.off < 3);
});

test('two that meet on a narrow road pass each other, one without a road drives straight on, and old plans mean what they meant', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const base = preset('park'), land = (await landOf(base))!, r = longest(land, 2), n = land.roads[r].points.length / 3, a = onRoad(land, r, 0.5 - 12 / n), b = onRoad(land, r, 0.5 + 12 / n), back = make('car', 0, 0, 0, { ...onRoad(land, r, 0.5 + 12 / n), vehicle: 'tank', speed: 40, auto: 'road', paint: 2 }); back.dir = (b.dir + 180) % 360;
  const items = [make('car', a.x, a.y, a.dir, { speed: 40, auto: 'road', paint: 1 }), back], s = await drive('park', items), p = new Placed(items, heightOf(base, land), s), tr = new Traffic(land, [], 1); assert.equal(p.follow(s, land, tr), 2); let past = 0; for (let k = 0; k < 2200 && !past; k++) { s.step(20); tr.step(0.01, s); const [c, d] = tr.own; if ((d.px - c.px) * c.hx + (d.py - c.py) * c.hy < -9) past = k / 100; }
  t.diagnostic(`a sedan and a tank have passed each other after ${past} s`); assert.ok(past > 0 && s.of(s.putAt).peakG < 3 && !tr.own.some(c => c.wreck));
  const at = onRoad(land, r, 0.5), way = wayAlong(land, at.x, at.y, (90 - at.dir) * Math.PI / 180)!; assert.ok(way.length > 10 && Math.hypot(way.at(-1)![0] - at.x, way.at(-1)![1] - at.y) > 30); assert.equal(roadAt(land, 1e5, 0, 0), undefined);
  const flat = preset('drive'), alone = [make('car', -100, 200, 90, { speed: 50, auto: 'line', paint: 1 })], s2 = await drive('drive', alone), p2 = new Placed(alone, heightOf(flat), s2); run(s2, p2, 5); assert.ok(s2.of(2).x > -60 && Math.abs(s2.of(2).y - 200) < 0.5, 'straight on, at once');
  const old = restore([{ kind: 'car', x: 1, y: 2, dir: 3, speed: 50, near: 60, paint: 1, vehicle: 'sedan' }, { kind: 'car', x: 9, y: 2, speed: 50, auto: 'nonsense', ring: 1e9, paint: 2 }, { kind: 'car', x: 19, y: 2, speed: 50, auto: 'ring', ring: 1e9, paint: 3 }, { kind: 'car', x: 29, y: 2, speed: 0, auto: 'road', paint: 4 }], { half: 2000, cars: 7, things: 60, red: false });
  assert.deepEqual(old.map(i => i.auto), [undefined, undefined, 'ring', 'road']); assert.equal(old[2].ring, 200); const cars = lay(old, () => 0).cars; assert.deepEqual(cars.map(c => c.auto), [undefined, undefined, 'ring', undefined], 'a parked one stays parked'); assert.equal(cars[0].near, 60);
});

test('what is stored is put right, and nothing begins inside something else', async () => {
  const wide = restore([...Array.from({ length: 20 }, () => ({ kind: 'car', x: 1900, y: 1e9, near: 5000, paint: 0 })), { kind: 'wall', x: -1700, y: 3, long: 1e6 }, { kind: 'nonsense' }, null], { half: 2000, cars: MOST_PUT, things: 60, red: false });
  assert.equal(wide.length, MOST_PUT + 1); assert.ok(wide.every(i => Math.abs(i.x) <= 2000 && Math.abs(i.y) <= 2000)); assert.equal(new Set(wide.slice(0, 7).map(i => i.paint)).size, 7); assert.ok(wide.slice(0, 7).every(i => i.paint && i.near === 200)); assert.equal(wide[7].x, -1700); assert.ok(wide[7].long! < 100); assert.deepEqual(restore('x'), []);
  const base = preset('park'), land = (await landOf(base))!, s = land.start, wall = make('wall', s.x, s.y, wayOf(s.heading)), p = clearRoad(land, s, [wall], 'sedan'), q = clearRoad(land, s, [], 'sedan'); assert.equal(q, s); assert.ok(Math.hypot(p.x - s.x, p.y - s.y) > 2 && Math.hypot(p.x - s.x, p.y - s.y) < 40);
  assert.ok(outline({ kind: 'car', x: p.x, y: p.y, dir: wayOf(p.heading), vehicle: 'sedan' }).every(o => apart(o, outline(wall)[0]) > 0.5));
  const free = preset('drive'), taken = new Taken(takenBy(free)), g = clearSpot({ x: 0, y: 0, heading: 0 }, [make('wall', 0, 0, 90)], taken, heightOf(free), 'truck', 'semi'); assert.ok(Math.hypot(g.x, g.y) > 2 && Math.hypot(g.x, g.y) < 20);
  const city = (await landOf(preset('city')))!, [x, y, z, yaw] = city.city!.stalls, here = make('wall', x, y, wayOf(yaw)); assert.ok(spaces(city.city!.stalls, [here]).includes(0)); assert.deepEqual(spaces(city.city!.stalls, []), []); assert.ok(Number.isFinite(z));
  const houses = new Taken(takenOn(city, city.trees)), b = city.city!.solids.find(o => o.hx > 6 && o.hy > 6 && o.bottom < heightOf(preset('city'), city)(o.x, o.y) && o.top > heightOf(preset('city'), city)(o.x, o.y) + 3)!; // a house, not the ceiling in a garage
  assert.equal(houses.at(outline(make('car', b.x, b.y, 0))[0], heightOf(preset('city'), city)(b.x, b.y)), 0);
});

test('the traffic goes round what stands on the road, or waits, and never begins in it', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const base = preset('park'), land = (await landOf(base))!, settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, undefined, false, undefined, undefined, { vehicle, aids: 'abs', manual: false }));
  const first = new Traffic(land, settled, 5); first.setCount(60); const items = first.cars.filter(c => c.v > 12 && land.roads[c.on[c.near]].kind !== HIGHWAY).slice(0, 4).map((c, n) => { const k = c.d.findIndex(d => d > c.at + 90), dir = wayOf(Math.atan2(c.y[k + 1] - c.y[k - 1], c.x[k + 1] - c.x[k - 1])); return make(n % 2 ? 'crates' : 'wall', c.x[k], c.y[k], dir + 180, n % 2 ? {} : { long: 3 }); }), [{ x, y }] = items;
  const sim = await drive('park', items), put = new Placed(items, heightOf(base, land), sim), traffic = new Traffic(land, settled, 5); traffic.built = { things: put.things, spots: put.spots, taken: [] }; traffic.setCount(60); let nearest = 1e9, passed = new Set<object>(), slowest = 0;
  assert.ok(traffic.cars.every(c => put.spots.every(s => Math.hypot(c.px - s.x, c.py - s.y) > 12)));
  for (let k = 0; k < 9000; k++) { traffic.step(0.01); if (k % 5) continue; for (const c of traffic.cars) for (const f of put.things) { const d = Math.hypot(c.px - f.x, c.py - f.y); if (d > 25) continue; passed.add(c); for (const p of c.type.shape.rings) for (const v of f.shape.rings) nearest = Math.min(nearest, Math.hypot(c.px + c.hx * p - f.x - f.hx * v, c.py + c.hy * p - f.y - f.hy * v) - c.type.shape.side - f.shape.side); } }
  slowest = traffic.cars.filter(c => c.v < 0.3).length; t.diagnostic(`${passed.size} cars came by, the closest passed ${nearest.toFixed(2)} m away; ${slowest} stand at the end`); assert.ok(passed.size > 3 && nearest > -0.1);
});

test('in the city a crash test car goes its way at full speed from the first moment on, and hits what was foretold when it was', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const base = preset('city'), land = (await landOf(base))!, h = heightOf(base, land), taken = new Taken(takenOn(land, land.trees)), stalls = land.city!.stalls, st = land.start, me: Place = { x: st.x, y: st.y, heading: st.heading }, own = make('car', me.x, me.y, wayOf(me.heading), { speed: 0, me: true, paint: 0 });
  const back = ahead(me, 40), look = (items: Item[]) => { const now = performance.now(), m = forecast([own, ...items], h, edge, taken, stalls); return { m, ms: performance.now() - now }; };
  const plans: [string, Item[]][] = [
    ['your car', [make('car', back.x, back.y, wayOf(me.heading) + 180, { speed: 50, auto: 'line', paint: 1 })]],
    ['each other', [make('car', back.x, back.y, wayOf(me.heading) + 180, { speed: 40, auto: 'line', paint: 1, vehicle: 'suv' }), make('car', ...Object.values(ahead(me, 8)) as [number, number], wayOf(me.heading), { speed: 60, auto: 'line', paint: 2 })]],
    ['a truck with its trailer', [make('car', ...Object.values(ahead(me, 45)) as [number, number], wayOf(me.heading) + 180, { speed: 50, auto: 'line', paint: 1, vehicle: 'truck', trailer: 'semi' })]]];
  for (const what of [0, 2]) search: for (let d = 0; d < 120; d += 15) for (let k = 0; k < 24; k++) { const i = make('car', ...Object.values(ahead(me, -d)) as [number, number], k * 15, { speed: 60, auto: 'line', paint: 1 }), { m } = d ? look([i]) : { m: [] }; if (m[0] && m[0].what === what && m[0].far > 8 && m[0].far < 60 && taken.at(outline(i)[0], h(i.x, i.y)) === undefined) { plans.push([what ? 'something beside the road' : 'a building', [i]]); break search; } }
  assert.equal(plans.length, 5);
  for (const [what, items] of plans) {
    const { m, ms } = look(items); assert.ok(m.length === items.length, `${what}: ${m.length}`); assert.ok(ms < 120, `${ms} ms`); const s = await drive('city', items, me), p = new Placed(items, h, s), car = s.putAt; let at = 0, first = 0; run(s, p, m[0].t! + 1, now => { const o = s.of(car); if (!first) first = Math.hypot(o.vx, o.vy) * 3.6; if (!at && (o.touched || o.hitAt >= 0)) at = now; });
    t.diagnostic(`${what}: foretold ${m[0].t!.toFixed(2)} s, came after ${at.toFixed(2)} s; ${first.toFixed(0)} km/h at first; worked out in ${ms.toFixed(1)} ms`); assert.ok(Math.abs(first - items[0].speed!) < 3); assert.ok(at && Math.abs(at - m[0].t!) < 0.12, `${what}: ${at}`);
    if (what === 'your car') assert.ok(m[0].b === own && s.of(0).touched); if (what === 'each other') assert.ok(m[0].b === items[1] && m[1].b === items[0] && !s.of(0).touched); if (what === 'a building') assert.equal(m[0].what, 0);
  }
  // Those that wait and those that go round are foretold without a time; who drives in the traffic, and what lies behind the first thing, is not there.
  const q = (d: number, more: Partial<Item>) => make('car', ...Object.values(ahead(me, d)) as [number, number], wayOf(me.heading) + 180, { paint: 1, speed: 50, ...more }), waits = look([q(40, { near: 30 })]).m[0]; assert.ok(waits.b === own && waits.t === undefined && Math.abs(waits.far - 35) < 3); assert.deepEqual(look([q(40, { auto: 'road' }), q(60, { speed: 0 })]).m, []);
  const two = [q(30, { auto: 'line', speed: 30 }), q(60, { speed: 0, paint: 2 }), q(90, { auto: 'line', speed: 90, paint: 3 })], m = look(two).m; assert.equal(m[0].b, own); assert.equal(m[1].b, two[1]); const [x, y, , yaw] = stalls, stall = forecast([make('car', x - 7 * Math.cos(yaw), y - 7 * Math.sin(yaw), wayOf(yaw), { speed: 30, auto: 'line', paint: 1 })], h, edge, undefined, stalls)[0]; assert.equal(stall.what, PARKED); const flat = forecast([make('car', 0, 0, 90, { speed: 30, auto: 'ring', ring: 40, paint: 1 }), make('pole', 0, 40, 0)], () => 0, (x, y) => keepIn(false, 300, x, y))[0]; assert.ok(flat.b!.kind === 'pole' && Math.abs(flat.far - (Math.PI * 20 - 2.6)) < 1.5, `${flat.far}`);
});

test('in the city a crash test car runs into a parked car just as foretold, and one that joins the traffic keeps to the speed limit', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const base = preset('city'), land = (await landOf(base))!, h = heightOf(base, land), { stalls } = land.city!, taken = new Taken(takenOn(land, land.trees)); let i: Item | undefined, m: ReturnType<typeof forecast>[number] | undefined;
  for (let k = 0; k < stalls.length && !i; k += 40) { const [x, y, , yaw] = stalls.subarray(k, k + 4), c = make('car', x - 9 * Math.sin(yaw), y + 9 * Math.cos(yaw), wayOf(yaw - Math.PI / 2), { speed: 50, auto: 'line', paint: 1 }); if (taken.at(outline(c)[0], h(c.x, c.y)) !== undefined || spaces(stalls, [c]).length) continue; const [f] = forecast([c], h, edge, taken, stalls); if (f?.what === PARKED && f.far > 4) { i = c; m = f; } }
  assert.ok(i && m); const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, undefined, false, undefined, undefined, { vehicle, aids: 'abs', manual: false }));
  const go = async (item: Item, seconds: number, each: (now: number, o: ReturnType<Sim['of']>) => void) => {
    const s = await Sim.create(carFor(KIND), { ...base, placed: [item], tows: [] }, 0, undefined, false, undefined, slotCars(), undefined, [carFor('sedan')], undefined, []), p = new Placed([item], h, s), tr = new Traffic(land, settled, 3); tr.strict = true; tr.built = { things: p.things, spots: p.spots, taken: spaces(stalls, [item]) }; tr.restart(item.x, item.y); tr.most = 3; const own = p.follow(s, land, tr); tr.setCount(item.auto === 'road' ? 0 : 5, s, 60);
    for (let k = 0; k < seconds * 100; k++) { s.step(20); p.step(0.01, s, [s.of(0)]); tr.ways!.time += 0.01; tr.step(0.01, s); each((k + 1) / 100, s.of(s.putAt)); } return own;
  };
  let hit = 0; await go(i, m.t! + 0.6, (now, o) => { if (!hit && (o.touched || o.hitAt >= 0)) hit = now; }); t.diagnostic(`parked car: foretold ${m.t!.toFixed(2)} s, came after ${hit.toFixed(2)} s`); assert.ok(hit && Math.abs(hit - m.t!) < 0.12);
  let top = 0, far = 0, was: { x: number; y: number } | undefined; const street = make('car', 0, 0, 0, { ...onRoad(land, longest(land, 4), 0.3), speed: 130, auto: 'road', paint: 1 });
  assert.equal(await go(street, 16, (_, o) => { top = Math.max(top, Math.hypot(o.vx, o.vy) * 3.6); if (was) far += Math.hypot(o.x - was.x, o.y - was.y); was = { x: o.x, y: o.y }; }), 1); t.diagnostic(`told to go 130 at most, in a street with a limit it went ${top.toFixed(0)} km/h, ${far.toFixed(0)} m`); assert.ok(far > 40 && top < 52 && top > 25);
  // Without a road near it stays where it is.
  const free = preset('park'), park = (await landOf(free))!, woods = new Taken(takenOn(park, park.trees), true); let x = 0, y = 0; for (let k = 0; k < 4000; k++) { const r = 20 * Math.sqrt(k), a = k * 2.4; x = r * Math.cos(a); y = r * Math.sin(a); if (!roadAt(park, x, y, 0) && Math.abs(heightOf(free, park)(x + 3, y) - heightOf(free, park)(x - 3, y)) < 0.4 && woods.at(outline(make('car', x, y, 0))[0], heightOf(free, park)(x, y)) === undefined) break; }
  const lost = make('car', x, y, 0, { speed: 80, auto: 'road', paint: 1 }), s = await drive('park', [lost]), p = new Placed([lost], heightOf(free, park), s); assert.equal(p.follow(s, park, new Traffic(park, [], 1)), 0); run(s, p, 2); assert.ok(Math.hypot(s.of(s.putAt).x - x, s.of(s.putAt).y - y) < 0.4);
});

test('who of the traffic gets in the way is foretold, comes, and is solid even far from the player', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const base = preset('city'), land = (await landOf(base))!, h = heightOf(base, land), { stalls } = land.city!, taken = new Taken(takenOn(land, land.trees)), st = land.start, me = make('car', st.x, st.y, wayOf(st.heading), { speed: 0, me: true, paint: 0 }), how = { ground: 0, count: 60, patrols: 2, mix: USUAL, closed: () => false };
  const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, undefined, false, undefined, undefined, { vehicle, aids: 'abs', manual: false }));
  const look = (i: Item) => { const [m] = forecast([me, i], h, edge, taken, stalls), now = performance.now(); return { m, f: foresee(land, settled, [i], me, h, how, [m?.t]), ms: performance.now() - now }; };
  let met = 0, far = 0, clear = 0, slowest = 0;
  for (let k = 0; k < 4000 && !(met >= 2 && far && clear); k++) {
    const r = land.roads[(k * 37) % land.roads.length].points, q = 4 + (k * 11) % Math.max(1, r.length / 3 - 9), x = r[q * 3], y = r[q * 3 + 1], away = Math.hypot(x - st.x, y - st.y), i = make('car', x, y, Math.round(wayOf(Math.atan2(r[q * 3 + 4] - y, r[q * 3 + 3] - x))) % 360, { speed: 40, auto: 'line', paint: 1 });
    if (away > 550 || away < 30 || Math.abs(h(x, y) - r[q * 3 + 2]) > 1 || taken.at(outline(i)[0], h(x, y)) !== undefined) continue; const { m, f, ms } = look(i), c = f.crossings[0]; slowest = Math.max(slowest, ms); if (!c ? clear || (m?.t ?? 0) < 4 || m.t! > 7 : c.close || c.t > 5 || c.t < 0.4 || (met && !far && away < 320)) continue;
    const s = await Sim.create(carFor(KIND), { ...base, placed: [i], tows: [] }, 0, undefined, false, { x: st.x, y: st.y, heading: st.heading }, slotCars(), undefined, [carFor('sedan')], undefined, []), p = new Placed([i], h, s), tr = new Traffic(land, settled, STEADY); tr.steady = true; tr.ways!.closed = how.closed; tr.built = { things: p.things, spots: p.spots, taken: spaces(stalls, [i]) }; begin(tr, me, how, () => p.follow(s, land, tr));
    const until = c ? c.t + 0.8 : m.t! - 0.3; let at = 0; for (let n = 1; n <= until * 100 && !at; n++) { s.step(20); p.step(0.01, s, [s.of(0)]); tr.ways!.time += 0.01; tr.step(0.01, s); const o = s.of(s.putAt); if (o.touched || o.hitAt >= 0) at = n / 100; }
    t.diagnostic(`${away.toFixed(0)} m from the player: ${c ? `foretold ${c.t.toFixed(2)} s, came after ${at.toFixed(2)} s` : `nobody foretold within ${until.toFixed(1)} s, ${at ? `but ${at} s` : 'and nobody came'}`}`);
    if (c) { assert.ok(at && Math.abs(at - c.t) < 0.4); met++; if (away > 320) far++; assert.ok(c.way.length > 1); } else { assert.equal(at, 0); clear++; }
  }
  t.diagnostic(`the longest look ahead took ${slowest.toFixed(0)} ms`); assert.ok(met >= 2 && far && clear); assert.deepEqual(foresee(land, settled, [make('car', st.x + 40, st.y, 0, { speed: 40, auto: 'line', paint: 1 })], me, h, { ...how, count: 0 }, [undefined]).crossings, []);
});
