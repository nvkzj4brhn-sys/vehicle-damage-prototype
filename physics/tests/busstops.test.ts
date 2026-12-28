// Which vehicles drive in the traffic, and buses that serve their stops.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FACES, Load, PEOPLE, ROW } from '../../web/src/aboard.ts';
import { haltsOf, passengers, Stops, type Bump, type Passenger } from '../../web/src/busstops.ts';
import { ajarBetween } from '../../web/src/doors.ts';
import { BUS as BODY, PLACES } from '../../web/src/garage/bus.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { BUS, FIRETRUCK, cast, cleanMix, kindOf, KINDS, MOST_SLOTS, pickKind, SLOT_KINDS, slotCars, stockOf, USUAL } from '../../web/src/fleet.ts';
import { AVENUE, BOULEVARD, HALF_WIDTH, type Land } from '../../web/src/land.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';

const alone: Preset = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, place = (id: string) => ({ ...PRESETS.find(p => p.id === id)!, other: undefined });
cast([0, 1, BUS]);
const settled = await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v))), lands: Record<string, Land> = {};
for (const [id, k] of [['park', 0], ['city', 2]] as const) { await Sim.create(carOf('sedan', 'basic'), place(id), 0); lands[id] = parkLand(k)!; }
/** `seconds` of traffic with these kinds of vehicles. The player's car stands at the start. */
async function drive(id: string, mix: number[], count: number, seconds: number, each: (t: Traffic, time: number) => void) {
  const land = lands[id], s = land.start, sim = await Sim.create(carOf('sedan', 'basic'), place(id), 0, DT, false, s, slotCars()), t = new Traffic(land, settled, 5); sim.controls({ ...NO_INPUT, handbrake: 1 });
  t.mix = mix; t.restart(s.x, s.y); t.setCount(count, undefined, 40); for (let k = 0; k < seconds * 100; k++) { if (k % 10 === 0) sim.step(20); if (t.ways) t.ways.time += 0.01; t.step(0.01, sim); if (k % 10 === 0) each(t, k / 100); } return t;
}

test('any choice of vehicles leaves enough real ones, and never too many', () => {
  for (let bits = 1; bits < 1 << KINDS.length; bits++) {
    const mix = KINDS.flatMap((_, k) => (bits >> k & 1 ? [k] : [])), slots = stockOf(mix); assert.ok(slots.length <= MOST_SLOTS && slots.filter(k => mix.includes(k)).length >= 14, mix.join()); assert.ok(mix.every(k => slots.includes(k)) && slots.filter(k => !k).length >= 6);
    for (const dice of [0, 0.3, 0.77, 0.9999]) assert.ok(mix.includes(pickKind(dice, mix)));
  }
  assert.deepEqual(stockOf([0, 1, 2, 3, 4]), [...[7, 4, 4, 2, 3].flatMap((n, k) => Array<number>(n).fill(k)), FIRETRUCK]); // as it was before one could choose, and the fire truck that comes to burning cars
  assert.deepEqual(cleanMix([5, 0, 5, 99, 'x']), [0, 5]); for (const junk of [undefined, null, [], 'bus', {}, [-1]]) assert.deepEqual(cleanMix(junk), USUAL); assert.equal(KINDS[BUS], 'bus'); assert.ok(kindOf(BUS).heavy);
});

test('there are bus stops along the big streets and the country roads', t => {
  for (const [id, least] of [['city', 50], ['park', 12]] as const) {
    const land = lands[id], halts = haltsOf(land); t.diagnostic(`${id}: ${halts.length} stops`); assert.ok(halts.length >= least);
    for (const h of halts) {
      const r = land.roads[h.road], p = r.points, x = p[h.i * 3], y = p[h.i * 3 + 1], off = (h.x - x) * h.hy - (h.y - y) * h.hx; assert.ok(off > HALF_WIDTH[r.kind] && off < HALF_WIDTH[r.kind] + 3.5, 'on the right, beside the road'); if (id === 'city') assert.ok(r.kind === AVENUE || r.kind === BOULEVARD);
      assert.ok(h.back >= 6 && h.ahead >= 6 && h.walk.length > 5); for (const w of h.walk) for (let i = 0; i < p.length; i += 3) assert.ok(Math.hypot(p[i] - w[0], p[i + 1] - w[1]) > HALF_WIDTH[r.kind], 'nobody waits or walks on the road');
    }
  }
});

test('people wait, get on and get off, and nobody appears or disappears in plain view', t => {
  for (const id of ['city', 'park']) {
    const land = lands[id], stops = new Stops(land), k = 5, h = stops.halts[k], bus = { x: h.x - h.hx * 3.93 - h.hy * 3.2, y: h.y - h.hy * 3.93 + h.hx * 3.2, a: Math.atan2(h.hy, h.hx) }; let on = 0, off = 0, most = 0, was = new Map<number, Passenger>(), next = 20, shut = Infinity, opened = -99, left = -99, through = 0;
    const inside = [2.63, 1.45].map(d => [bus.x + h.hx * d + h.hy * 0.35, bus.y + h.hy * d - h.hx * 0.35]), // behind the wall beside each door
      near = (p: Passenger, q: number[], d: number) => Math.hypot(p.x - q[0], p.y - q[1]) < d;
    for (let s = 0; s < 700; s += 0.05) {
      if (s >= next) { opened = s; left = Infinity; shut = s + stops.open(k, s, bus.x, bus.y, bus.a); assert.ok(shut - s >= 5.5 && shut - s < 26); next = shut + 9 + (s * 7.3) % 55; } if (s >= shut) { stops.close(k, shut); left = shut; shut = Infinity; }
      const all = passengers(stops.halts, stops.pack([h], 0, 1), s), now = new Map(all.map(p => [p.id, p])); assert.equal(now.size, all.length); most = Math.max(most, all.length);
      for (const p of all) { const o = was.get(p.id); if (o) assert.ok(Math.hypot(p.x - o.x, p.y - o.y) < 0.075, `${id}: ${p.id} jumps at ${s.toFixed(1)}`); else if (s > 0) { const out = near(p, inside[1], 0.5) && p.up > 0.35; off += +out; assert.ok(out || Math.hypot(p.x - h.x, p.y - h.y) > Math.min(h.back, h.ahead) * 0.9 - 1, `${id}: ${p.id} appears at ${s.toFixed(1)}`); } }
      for (const [i, p] of was) if (!now.has(i)) { const into = near(p, inside[0], 0.1); on += +into; assert.ok(into || Math.hypot(p.x - h.x, p.y - h.y) > Math.min(h.back, h.ahead) * 0.9 - 1, `${id}: ${i} is gone at ${s.toFixed(1)}`); if (into) assert.ok(s < left + 1.7, 'only while the bus stands'); }
      for (const p of all) { const off = (p.x - bus.x) * h.hy - (p.y - bus.y) * h.hx; if (p.up && off > 0.62 && off < 1.4) { through++; assert.ok(ajarBetween(opened, left, s) > 0.93, `${id}: ${p.id} walks through the door at ${(s - opened).toFixed(2)} of ${(left - opened).toFixed(2)} s`); assert.ok(p.up > 0.15); } if (off < 1.2 && off > -2) assert.ok(p.up > 0.35, 'on the floor of the bus, not in it'); }
      was = now;
    }
    t.diagnostic(`${id}: ${on} got on, ${off} got off, at most ${most} people at once`); assert.ok(on > 8 && off > 5 && through > 200);
  }
});

test('whoever gets on takes a place in the bus, and whoever gets off leaves it at that moment', t => {
  PLACES.forEach((p, k) => { assert.ok(Math.abs(p.y) < BODY.half - 0.27 && p.x > BODY.tail && p.x < 3.3, 'inside'); for (const q of PLACES.slice(k + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 0.39, 'nobody sits in somebody else'); });
  for (const id of ['city', 'park']) {
    const stops = new Stops(lands[id]), k = 7, h = stops.halts[k], bus = { x: h.x - h.hx * 3.93 - h.hy * 3.2, y: h.y - h.hy * 3.93 + h.hx * 3.2, a: Math.atan2(h.hy, h.hx) }, count = (a: Uint8Array) => a.reduce((n, v) => n + +(v > 0), 0), inside = [2.63, 1.45].map(d => [bus.x + h.hx * d + h.hy * 0.35, bus.y + h.hy * d - h.hx * 0.35]);
    let on = 0, off = 0, late = 0, most = 0, same = 0, was = new Map<number, Passenger>(); let load = new Load(3), first = count(load.settle(0)), next = 20, shut = Infinity, round = 0, seats = load.seats.slice(); assert.ok(first >= 5 && first < 17);
    for (let s = 0; s < 900; s += 0.05) {
      if (s >= next) { if (round++) { const [a, b] = [count(load.settle(s)), first + on - off]; assert.ok(a === b || b < 0 || b > PLACES.length, `${id}: ${a} people in the seats, not ${b}`); } load = new Load(round); first = count(load.settle(s)); on = off = 0; seats = load.seats.slice(); shut = s + stops.open(k, s, bus.x, bus.y, bus.a) * (round % 3 ? 1 : 0.5); load.stop(stops.through(k), s); next = s + 45; } // another bus each time, and every third is in a hurry
      if (s >= shut) { stops.close(k, shut); load.shut(shut); shut = Infinity; }
      const now = new Map(passengers(stops.halts, stops.pack([h], 0, 1), s).map(p => [p.id, p])), a = load.settle(s), ins = [...was].filter(([i, p]) => !now.has(i) && Math.hypot(p.x - inside[0][0], p.y - inside[0][1]) < 0.1), outs = [...now].filter(([i, p]) => !was.has(i) && Math.hypot(p.x - inside[1][0], p.y - inside[1][1]) < 0.5);
      on += ins.length; off += outs.length; const gap = Math.abs(count(a) - (first + on - off)); late = gap ? late + 1 : 0; assert.ok(late < 3, `${id}: the seats do not follow at ${s.toFixed(2)}`); // a step or two is a matter of rounding
      for (const [, p] of ins) same += +a.some((v, q) => v === p.look % PEOPLE + 1 && !seats[q]); most += ins.length; seats = a.slice(); was = now; assert.ok(a.every(v => v <= FACES));
    }
    t.diagnostic(`${id}: ${most} people sat down, ${same} of them within the same moment`); assert.ok(most > 15 && same > most * 0.6);
  }
});

test('they step aside for a car', () => {
  const stops = new Stops(lands.city), k = stops.halts.findIndex((h, i) => passengers(stops.halts, stops.pack([h], 0, 1), 0).filter(p => p.id < (i + 1) * 100 && p.id >= i * 100).length > 2), h = stops.halts[k]; let last: Passenger[] | undefined, moved = 0;
  for (let s = 0; s < 6; s += 1 / 60) { // along the row of those who wait
    const d = -45 + s * 15, car: Bump = { x: h.x + h.hx * d, y: h.y + h.hy * d, hx: h.hx, hy: h.hy, vx: h.hx * 15, vy: h.hy * 15, long: 4.6, wide: 1.8 }, all = passengers(stops.halts, stops.pack([h], 0, 1), 0, [car]);
    for (const p of all) { const dx = p.x - car.x, dy = p.y - car.y, on = dx * h.hx + dy * h.hy, side = h.hx * dy - h.hy * dx; assert.ok(Math.abs(on) > 2.3 || Math.abs(side) > 1.2, 'nobody stands inside the car'); const o = last?.find(q => q.id === p.id); if (o) moved = Math.max(moved, Math.hypot(p.x - o.x, p.y - o.y) * 60); } last = all;
  }
  assert.ok(moved > 0.5 && moved < 9, `${moved} m/s`);
});

test('buses pull in at their stops, wait, indicate and go on, and others get past', async t => {
  for (const id of ['city', 'park']) {
    const seen: { along: number; side: number; angle: number; stands: number }[] = [], codes = new Set<string>(), stood = new Map<unknown, number>(); let worst = 0, hurt = 0, first = true;
    const traffic = await drive(id, [0, BUS], 60, 110, (t, time) => {
      if (first) { first = false; const s = t.stops, open = s.open.bind(s); s.open = (k, at, x, y, a) => { const h = s.halts[k], stands = open(k, at, x, y, a), dx = x - h.x, dy = y - h.y; seen.push({ along: dx * h.hx + dy * h.hy, side: h.hx * dy - h.hy * dx, angle: Math.abs(Math.sin(a - Math.atan2(h.hy, h.hx))), stands }); return stands; }; }
      for (const c of t.cars) { hurt += +c.hurt; const h = c.halts[0]; if (c.kind === BUS && h?.on) codes.add(`${h.until < 0 ? 'comes' : h.blinks ? 'goes' : 'stands'}${c.lamps.way}`); if (id === 'park' && c.kind !== BUS && time > 5) { const s = c.v < 0.2 ? (stood.get(c) ?? 0) + 0.1 : 0; stood.set(c, s); worst = Math.max(worst, s); } }
    });
    const rows = traffic.loads(traffic.cars.filter(c => c.kind === BUS).map(c => ({ x: c.px, y: c.py })))!, full = Array.from({ length: rows.length / ROW }, (_, k) => rows.subarray(k * ROW + 2, (k + 1) * ROW).filter(v => v).length); assert.ok(full.every(n => n > 0 && n < 28) && new Set(full).size > 2, full.join()); assert.equal(traffic.loads([{ x: 1e5, y: 0 }]), undefined); const buses = traffic.cars.filter(c => c.kind === BUS).length; t.diagnostic(`${id}: ${buses} buses stopped ${seen.length} times for ${seen.map(s => s.stands.toFixed(0)).join(', ')} s; a car waited ${worst.toFixed(0)} s at most`);
    assert.ok(buses > 3 && seen.length >= 4 && !hurt); for (const s of seen) { assert.ok(Math.abs(s.along + 3.93) < 0.5, 'its door is where people wait'); assert.ok(s.side > 1.25 + 0.5 && s.side < 3.8 && s.angle < 0.12, 'close to the curb and straight'); }
    assert.ok(codes.has('comes2') && codes.has('goes1') && !codes.has('comes1') && !codes.has('goes2'), [...codes].join()); if (id === 'park') assert.ok(worst < 45);
  }
});

test('only the chosen vehicles drive, also after another choice', async () => {
  const t = await drive('city', [1], 50, 1, () => {}); assert.ok(t.cars.length > 30 && t.cars.every(c => c.kind === 1)); assert.equal(SLOT_KINDS.length, stockOf([0, 1, BUS]).length);
  t.mix = [BUS]; t.restart(0, 0); t.setCount(50, undefined, 40); assert.ok(t.cars.every(c => c.kind === BUS)); assert.ok(t.cars.every(c => t.stops.halts.some(h => h.road === c.on[c.near])), 'and buses drive where there are stops');
  t.mix = USUAL; t.restart(0, 0); const buses = t.cars.filter(c => c.kind === BUS).length; assert.ok(buses < 15 && new Set(t.cars.map(c => c.kind)).size > 3, `${buses} of 50 are still buses`); // not only those that may no longer drive are replaced
});
