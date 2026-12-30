// The traffic in the nature park: its drivers, and the change between gliding and real cars.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HALF_WIDTH, HIGHWAY, TRACK, type Land } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type CarFile, type Controls, type Place } from '../../web/src/sim.ts';
import { KIND, TRUCK, WIDER } from './which.ts';
import { BUS, cast, kindOf, KINDS, SEDAN, slotCars, USUAL } from '../../web/src/fleet.ts';
import { PACK, REAL, REALS, settle, Traffic } from '../../web/src/traffic.ts';

const read = (f: string): CarFile => JSON.parse(readFileSync(new URL(`../../cars/${f}.json`, import.meta.url), 'utf8'));
const mine = read(process.env.CAR ?? 'sedan'), park = PRESETS.find(p => p.park)!;
cast(KINDS.map((_, k) => k)); // every kind there is stands ready; those that drive by themselves are the usual ones
const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
await Sim.create(mine, park, 0);
const land: Land = parkLand()!;
type Car = Traffic['cars'][number];
const name = (c: Car) => land.roads[c.on[c.near]];
/** Smallest gap between two cars, each as three circles along its middle. */
const between = (a: Car, b: Car) => { let m = 1e9; for (const p of a.type.shape.rings) for (const q of b.type.shape.rings) m = Math.min(m, Math.hypot(a.px + a.hx * p - b.px - b.hx * q, a.py + a.hy * p - b.py - b.hy * q)); return m - a.type.shape.side - b.type.shape.side; };
const start = (place: Place, kmh = 0) => Sim.create(mine, park, kmh, DT, false, place, slotCars());
const run = (sim: Sim, traffic: Traffic, seconds: number, each = () => {}) => { for (let i = 0; i < seconds * 100; i++) { sim.step(20); traffic.step(0.01, sim); each(); } };
/** A place in a car's lane, or `left` metres beside it: `on` metres ahead of it, `turn` relative to where it will be facing. */
const near = (c: Car, on: number, turn = 0, left = 0): Place => {
  const k = c.d.findIndex(d => d > c.at + on), h = Math.atan2(c.y[k + 1] - c.y[k - 1], c.x[k + 1] - c.x[k - 1]);
  return { x: c.x[k] - left * Math.sin(h), y: c.y[k] + left * Math.cos(h), heading: h + turn };
};
/** One car alone, on a road of this kind, with nothing special ahead. */
const single = (kind: number, seed = 1, only = SEDAN) => {
  for (; ; seed++) { const t = new Traffic(land, settled, seed, only); t.setCount(1); const c = t.cars[0]; if (name(c).kind === kind && c.v > 10 * c.type.pace && !c.gives.some(g => g.at < 260) && c.limit.every(l => l > 12 * Math.min(1, c.type.bend / 2.8))) return { t, c }; }
};

test('100 cars of all kinds drive for two minutes: on the road, without touching each other, and without jams', t => {
  const traffic = new Traffic(land, settled, 3), way = new Map<Car, number>(), used = new Set<string>(); traffic.setCount(100);
  let closest = 1e9, changes = 0;
  const last = new Map<Car, string>();
  for (let k = 0; k < 12000; k++) {
    traffic.step(0.01);
    if (k % 20) continue;
    traffic.cars.forEach((c, i) => {
      way.set(c, (way.get(c) ?? 0) + c.v * 0.2); const n = name(c).name; used.add(n); if (last.has(c) && last.get(c) !== n) changes++; last.set(c, n);
      for (let j = 0; j < i; j++) { const o = traffic.cars[j]; if (Math.hypot(o.px - c.px, o.py - c.py) < 6) closest = Math.min(closest, between(c, o)); }
      if (k % 2000 === 0) {
        let off = 1e9; for (const r of land.roads) for (let q = 0; q < r.points.length; q += 3) off = Math.min(off, Math.hypot(r.points[q] - c.px, r.points[q + 1] - c.py) - HALF_WIDTH[r.kind]);
        assert.ok(off < (c.type.heavy ? 2 : 1.5), `${off.toFixed(1)} m beside ${n}`);
        if (name(c).kind === TRACK) assert.ok(!traffic.cars.some(o => o !== c && name(o) === name(c) && o.way[o.near] !== c.way[c.near] && o.way[o.near] && o.on[o.near + 5] === c.on[c.near] && c.on[c.near + 5] === c.on[c.near]), 'two ways on a track');
      }
    });
  }
  const km = [...way.values()].map(v => v / 1000), kinds = KINDS.map((_, k) => traffic.cars.filter(c => c.kind === k).length);
  t.diagnostic(KINDS.map((k, i) => `${kinds[i]} ${k}`).join(', ')); assert.ok(kinds.every((n, k) => n > 0 === USUAL.includes(k)) && traffic.cars.filter(c => c.type.heavy).length < 35);
  t.diagnostic(`closest ${closest.toFixed(2)} m, each drove ${Math.min(...km).toFixed(1)} to ${Math.max(...km).toFixed(1)} km, ${changes} turns onto another road, ${used.size} roads used`);
  assert.ok(closest > -0.15); assert.ok(Math.min(...km) > 0.4); assert.ok(changes > 20 && used.size > 8);
});

/** The player drives along the lane of `c` at `v` m/s, `left` metres beside it. Returns where `c` is, seen from the player: ahead and to the left. */
function drive(sim: Sim, c: Car, way: { x: number[]; y: number[] }, v: number, left = 0, extra: Partial<Controls> = {}) {
  const w = sim.of(0), l = Math.hypot(w.hx, w.hy), hx = w.hx / l, hy = w.hy / l, go = w.vx * hx + w.vy * hy;
  let k = 0, best = 1e9; way.x.forEach((x, q) => { const d = (x - w.x) ** 2 + (way.y[q] - w.y) ** 2; if (d < best) { best = d; k = q; } });
  k = Math.min(way.x.length - 2, k + 3 + Math.round(go * 0.2));
  const ex = way.x[k + 1] - way.x[k], ey = way.y[k + 1] - way.y[k], m = Math.hypot(ex, ey), tx = way.x[k] - ey / m * left - w.x, ty = way.y[k] + ex / m * left - w.y;
  sim.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (v - go) * 0.4 + 0.15)), brake: v < go - 1 ? Math.min(1, (go - v) * 0.3) : 0, steer: Math.max(-1, Math.min(1, 4 * Math.atan2(hx * ty - hy * tx, hx * tx + hy * ty))), ...extra });
  return { ahead: (c.px - w.x) * hx + (c.py - w.y) * hy, left: hx * (c.py - w.y) - hy * (c.px - w.x) };
}
const wayOf = (c: Car) => ({ x: [...c.x], y: [...c.y] });

test('a slower or standing player is overtaken without stopping behind', async t => {
  for (const [kind, kmh] of [[HIGHWAY, 0], [HIGHWAY, 50], [HIGHWAY, 80], [1, 0], [1, 30]]) {
    const { t: traffic, c } = single(kind), way = wayOf(c), sim = await start(near(c, kmh ? 90 : 150), kmh);
    let slowest = 99, least = 99, passed = 0, time = 0, touched = false;
    run(sim, traffic, 20, () => { time += 0.01; const q = drive(sim, c, way, kmh / 3.6, 0, kmh ? {} : { gas: 0, handbrake: 1 }); least = Math.min(least, Math.hypot(q.ahead, q.left)); if (!passed) { slowest = Math.min(slowest, c.v); if (q.ahead > 6) passed = time; } if (!passed || time < passed + 1.5) touched ||= sim.stats().impactTime >= 0; }); // later the player's way, which was laid down at the start, may have ended
    t.diagnostic(`${name(c).name}, player at ${kmh} km/h: passed after ${passed.toFixed(1)} s, never slower than ${(slowest * 3.6).toFixed(0)} km/h, ${least.toFixed(1)} m between the middles`);
    assert.ok(passed > 0 && !c.hurt && slowest * 3.6 > Math.max(25, kmh)); assert.ok(!touched); assert.ok(Math.abs(c.aside) < 0.5, 'back in its lane');
  }
});

test('when the player cuts in, drivers take a different time to react, and brake no harder than people do', { skip: KIND === 'bus' && 'ten metres do not fit into such a gap' }, async t => {
  const times: number[] = []; let hits = 0;
  for (let k = 0; k < 8; k++) {
    const { t: traffic, c } = single(HIGHWAY), v = c.v, way = wayOf(c); (traffic as any).seed = 7919 * (k + 1);
    const sim = await start(near(c, 24, 0, 3.6), v * 3.6); let time = 0, there = 0, reacts = 0, most = 0;
    run(sim, traffic, 6, () => { time += 0.01; const q = drive(sim, c, way, time < 1 ? v : v * 0.75, time < 0.8 ? 3.6 : 0); if (!there && Math.abs(q.left) < 2 + WIDER) there = time; if (there && !reacts && c.a < -1.2) reacts = time - there; if (!c.hurt) most = Math.max(most, -c.acc); });
    times.push(reacts); if (c.hurt) hits++; assert.ok(most < 8.5, `${most.toFixed(1)} m/s2`);
  }
  t.diagnostic(`reacted after ${times.map(x => x.toFixed(1)).join(', ')} s, ${hits} of 8 hit the player`);
  assert.ok(Math.max(...times) - Math.min(...times) > 0.5 && Math.min(...times) > (TRUCK ? -1 : 0.1) && /* a truck is seen coming */ hits < 5);
});

test('pushed at the tail, a car spins around, and its driver does nothing at first', { skip: KIND === 'bus' && 'too long to get beside the tail like that' }, async t => {
  let spun = 0; const waits: number[] = [];
  for (let k = 0; k < 6; k++) {
    const { t: traffic, c } = single(HIGHWAY), kmh = [80, 90, 100][k % 3]; c.pace = kmh / 3.6 / 31; c.v = kmh / 3.6; for (let q = 0; q < 80; q++) traffic.step(0.01);
    const way = wayOf(c), sim = await start(near(c, -4.3, 0, 2.3), c.v * 3.6); (traffic as any).seed = 104729 * (k + 1);
    let time = 0, hit = 0, foot = '', wait = 0, turned = 0; const h0 = [c.hx, c.hy];
    run(sim, traffic, 5, () => {
      time += 0.01; const since = hit ? time - hit : -1; drive(sim, c, way, since > 0.6 ? 10 : c.v + 0.5, time < 0.2 ? 2.3 : -1.5, time > 0.2 && since < 0.6 ? { steer: -1, gas: 1 } : {});
      if (c.hurt && !hit) { hit = time; foot = JSON.stringify(c.foot); } if (hit && !wait && JSON.stringify(c.foot) !== foot) wait = time - hit;
      if (hit) turned = Math.max(turned, Math.acos(Math.max(-1, Math.min(1, c.hx * h0[0] + c.hy * h0[1]))) * 57.3);
    });
    waits.push(wait); if (turned > 90) spun++;
  }
  t.diagnostic(`${spun} of 6 spun around; the feet stayed where they were for ${waits.map(x => x.toFixed(1)).join(', ')} s`);
  assert.ok(spun >= 4 && Math.min(...waits.filter(x => x > 0)) > 0.35);
});

test('after a light bump some drive on and others pull up slowly', async t => {
  const speeds: number[] = [];
  for (let k = 0; k < 6; k++) {
    const { t: traffic, c } = single(HIGHWAY); c.pace = 0.6; c.v = 18; for (let q = 0; q < 80; q++) traffic.step(0.01);
    const way = wayOf(c), sim = await start(near(c, -7), 72); (traffic as any).seed = 15485863 * (k + 1);
    let hit = false, most = 0; run(sim, traffic, 8, () => { drive(sim, c, way, hit ? 8 : 21); hit ||= c.hurt; if (hit) most = Math.max(most, -c.acc); });
    assert.ok(hit && (KIND !== 'sedan' || !c.bad) && most < 8, `${most.toFixed(1)} m/s2`); speeds.push(c.v * 3.6);
  }
  t.diagnostic(`8 s later: ${speeds.map(v => v.toFixed(0)).join(', ')} km/h`); assert.ok((KIND !== 'sedan' || speeds.some(v => v > 40)) && speeds.some(v => v < 15));
});

test('nothing jumps when a car of any kind becomes real or glides again', async t => {
  for (const [only, id] of KINDS.entries()) {
    const { t: traffic, c } = single(1, 1, only), sim = await start(near(c, 90, Math.PI, kindOf(only).heavy ? 3.7 : 3.5)); // the player waits in the other lane
    let jump = 0, was = [c.px, c.py, c.slot, c.v], switches = 0, before = traffic.pack(), aside = 0, slow = 1;
    run(sim, traffic, 14, () => {
      if (c.slot !== was[2]) switches++;
      jump = Math.max(jump, Math.hypot(c.px - was[0] - c.hx * c.v * 0.01, c.py - was[1] - c.hy * c.v * 0.01));
      const now = traffic.pack(); jump = Math.max(jump, Math.abs(now[2] - before[2]) - 0.05); before = now;
      if (c.slot >= 0) { aside = Math.max(aside, Math.abs(c.aside)); slow = Math.min(slow, c.v / Math.max(1, was[3])); }
      was = [c.px, c.py, c.slot, c.v];
    });
    t.diagnostic(`${id}: ${switches} changes, at most ${(jump * 100).toFixed(1)} cm out of step, ${(aside * 100).toFixed(0)} cm beside its lane`);
    assert.equal(switches, 2); assert.ok(jump < 0.05 && aside < 0.4 && slow > 0.97); assert.equal(c.hit, -1); assert.equal(before.length, PACK); assert.equal(before[16], only);
  }
});

test('every kind stops or steers around a standing player, and is wrecked head-on', async t => {
  for (const [only, id] of KINDS.entries()) {
    const wide = only === BUS ? 1 : HIGHWAY; // buses keep to the roads with bus stops
    for (const kind of [...new Set([wide, 1])]) {
      const { t: traffic, c } = single(kind, 1, only), way = wayOf(c), sim = await start(near(c, 150));
      let passed = false, most = 0; run(sim, traffic, 24, () => { const q = drive(sim, c, way, 0, 0, { gas: 0, handbrake: 1 }); passed ||= q.ahead > 7; if (c.slot >= 0 && !c.hurt) most = Math.max(most, -c.acc); });
      t.diagnostic(`${id} on ${name(c).name}: ${passed ? 'passed' : 'waits'}, braked with ${most.toFixed(1)} m/s2`);
      assert.ok(!c.hurt && !sim.of(0).touched && passed);
    }
    const { t: traffic, c } = single(wide, 1, only), sim = await start(near(c, 60, Math.PI), 70); sim.controls({ ...NO_INPUT, gas: 0.5 }); run(sim, traffic, 5);
    const w = sim.where(c.slot), s = sim.stats(); t.diagnostic(`${id} head-on: ${w.broken} beams broken, the player's car dented by ${(s.dent * 100).toFixed(0)} cm`);
    assert.ok(c.hit > 0 && w.peakG > (kindOf(only).heavy ? 2 : 8) && s.dent > 0.1); assert.ok(Math.abs(s.error / s.startEnergy) < 0.05);
  }
});

test('whatever drives close to the player is real, also several of one kind', async t => {
  for (const [only, id] of KINDS.entries()) {
    const traffic = new Traffic(land, settled, 4, only), sim = await start(land.start); traffic.restart(land.start.x, land.start.y); traffic.setCount(12, sim);
    const n = slotCars().filter(s => s.vehicle === id).length;
    traffic.cars.forEach((c, k) => { Object.assign(c, { px: land.start.x + 6 + k * 9, py: land.start.y, hx: 1, hy: 0, v: 0 }); });
    for (const c of [...traffic.cars].reverse()) traffic.makeReal(c, sim); // the farthest first: they have to give way to nearer ones
    const real = traffic.cars.filter(c => c.slot >= 0), far = Math.max(...real.map(c => c.px));
    t.diagnostic(`${id}: ${real.length} of ${n}`);
    assert.equal(real.length, Math.min(n, REAL)); assert.ok(traffic.cars.every(c => c.slot >= 0 || c.px > far - 1)); assert.ok(real.every(c => sim.slots[c.slot].vehicle === id && Math.abs(sim.where(c.slot).x - c.px) < 0.5));
  }
});

test('a head-on crash wrecks both cars, and the wreck is as good as new once it is used again', async t => {
  const { t: traffic, c } = single(HIGHWAY), sim = await start(near(c, 60, Math.PI), 70);
  sim.controls({ ...NO_INPUT, gas: 0.5 });
  run(sim, traffic, 6);
  const w = sim.where(c.slot), s = sim.stats(), strain = Math.max(...sim.slot(c.slot).strain);
  t.diagnostic(`dent ${(s.dent * 100).toFixed(0)} cm, broken ${s.brokenBeams} and ${w.broken}, energy off by ${(s.error / s.startEnergy * 100).toFixed(2)}%`);
  assert.ok(c.real === 1 && c.wreck && c.hit > 0); assert.ok(s.dent > 0.15 && w.peakG > 8 && strain > 0.1); assert.ok(Math.abs(s.error / s.startEnergy) < 0.03);
  const slot = c.slot; sim.put(slot, settled[SEDAN]!.map((v, i) => v + (i % 3 === 2 ? 100 : 0)), [20, 0, 0], 0);
  const again = sim.slot(slot), at = sim.where(slot);
  assert.ok(again.strain.every(v => v === 0) && again.pos.every((v, i) => Math.abs(v - settled[SEDAN]![i] - (i % 3 === 2 ? 100 : 0)) < 1e-3)); assert.ok(!at.touched && at.broken === 0 && Math.abs(at.vx - 20) < 1e-6);
});

test('the number of cars can change at any time', async () => {
  const traffic = new Traffic(land, settled, 5), sim = await start(land.start);
  traffic.restart(land.start.x, land.start.y);
  for (const n of [0, 150, 20, 0, 60]) {
    traffic.setCount(n, sim); run(sim, traffic, 1); assert.equal(traffic.cars.length, n); assert.equal(traffic.pack().length, n * PACK);
  }
  assert.ok(traffic.cars.every(c => Math.hypot(c.px - land.start.x, c.py - land.start.y) > 150), 'appear out of sight');
});

test('the player chooses how many cars can be wrecks at once', async t => {
  for (const wish of [REALS.least, REAL, 14, REALS.most]) {
    const traffic = new Traffic(land, settled, 4), sim = await start(land.start); traffic.wish = traffic.most = wish; traffic.restart(land.start.x, land.start.y); traffic.setCount(60, sim); const stock = slotCars().map(s => s.vehicle);
    traffic.cars.forEach((c, k) => { const id = stock[k % stock.length]; c.kind = KINDS.indexOf(id); c.type = kindOf(c.kind); Object.assign(c, { px: land.start.x + 8 + (k % 6) * 9, py: land.start.y + Math.floor(k / 6) * 5, hx: 1, hy: 0, v: 0, wreck: true }); }); for (const c of traffic.cars) traffic.makeReal(c, sim);
    const real = traffic.cars.filter(c => c.slot >= 0).length, from = performance.now(); for (let k = 0; k < 40; k++) sim.step(20); t.diagnostic(`${wish}: ${real} are real, ${((performance.now() - from) / 4).toFixed(0)}% of real time on one core`); assert.equal(real, wish);
  }
});
