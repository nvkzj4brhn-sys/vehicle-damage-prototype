// The traffic in the nature park: its drivers, and the change between gliding and real cars.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HALF_WIDTH, HIGHWAY, TRACK, type Land } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, type CarFile, type Place } from '../../web/src/sim.ts';
import { PACK, settle, SLOTS, Traffic } from '../../web/src/traffic.ts';

const read = (f: string): CarFile => JSON.parse(readFileSync(new URL(`../../cars/${f}.json`, import.meta.url), 'utf8'));
const mine = read(process.env.CAR ?? 'sedan'), basic = read('sedan-basic'), park = PRESETS.find(p => p.park)!;
const settled = await settle(basic, c => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], other: undefined }, 0));
await Sim.create(mine, park, 0);
const land: Land = parkLand()!;
type Car = Traffic['cars'][number];
const name = (c: Car) => land.roads[c.on[c.near]];
/** Smallest distance between two cars, each as three circles along its middle. */
const between = (a: Car, b: Car) => { let m = 1e9; for (const p of [-1.4, 0, 1.4]) for (const q of [-1.4, 0, 1.4]) m = Math.min(m, Math.hypot(a.px + a.hx * p - b.px - b.hx * q, a.py + a.hy * p - b.py - b.hy * q)); return m; };
const start = (place: Place, kmh = 0) => Sim.create(mine, park, kmh, DT, false, place, basic, SLOTS);
const run = (sim: Sim, traffic: Traffic, seconds: number, each = () => {}) => { for (let i = 0; i < seconds * 100; i++) { sim.step(20); traffic.step(0.01, sim); each(); } };
/** A place in a car's lane, or `left` metres beside it: `on` metres ahead of it, `turn` relative to where it will be facing. */
const near = (c: Car, on: number, turn = 0, left = 0): Place => {
  const k = c.d.findIndex(d => d > c.at + on), h = Math.atan2(c.y[k + 1] - c.y[k - 1], c.x[k + 1] - c.x[k - 1]);
  return { x: c.x[k] - left * Math.sin(h), y: c.y[k] + left * Math.cos(h), heading: h + turn };
};
/** One car alone, on a road of this kind, with nothing special ahead. */
const single = (kind: number, seed = 1) => {
  for (; ; seed++) { const t = new Traffic(land, basic, settled, seed); t.setCount(1); const c = t.cars[0]; if (name(c).kind === kind && c.v > 10 && !c.gives.some(g => g.at < 260) && c.limit.every(l => l > 12)) return { t, c }; }
};

test('100 cars drive for two minutes: on the road, without touching each other, and without jams', t => {
  const traffic = new Traffic(land, basic, settled, 3), way = new Map<Car, number>(), used = new Set<string>(); traffic.setCount(100);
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
        assert.ok(off < 1.5, `${off.toFixed(1)} m beside ${n}`);
        if (name(c).kind === TRACK) assert.ok(!traffic.cars.some(o => o !== c && name(o) === name(c) && o.way[o.near] !== c.way[c.near] && o.way[o.near] && o.on[o.near + 5] === c.on[c.near] && c.on[c.near + 5] === c.on[c.near]), 'two ways on a track');
      }
    });
  }
  const km = [...way.values()].map(v => v / 1000);
  t.diagnostic(`closest ${closest.toFixed(2)} m, each drove ${Math.min(...km).toFixed(1)} to ${Math.max(...km).toFixed(1)} km, ${changes} turns onto another road, ${used.size} roads used`);
  assert.ok(closest > 1.75); assert.ok(Math.min(...km) > 0.4); assert.ok(changes > 20 && used.size > 8);
});

test('a car standing in the road is not hit: others stop, then drive around it', async t => {
  for (const kind of [HIGHWAY, 1]) {
    const { t: traffic, c } = single(kind), sim = await start(near(c, 150));
    let least = 1e9, slowest = 99, passed = false;
    const me = sim.of(0);
    run(sim, traffic, 40, () => { const d = Math.hypot(c.px - me.x, c.py - me.y), on = (c.px - me.x) * me.hx + (c.py - me.y) * me.hy; if (d < 40 && !passed) { least = Math.min(least, d); slowest = Math.min(slowest, c.v); } if (on > 15 && d < 200) passed = true; });
    t.diagnostic(`${name(c).name}: slowest ${(slowest * 3.6).toFixed(0)} km/h, ${least.toFixed(1)} m between the middles, went around: ${passed}, became real ${c.real} times`);
    assert.ok(passed && slowest < 1 && !c.wreck && c.slot < 0 && c.real > 0); assert.equal(sim.stats().impactTime, -1);
  }
});

test('nothing jumps when a car becomes real or glides again', async t => {
  const { t: traffic, c } = single(1), sim = await start(near(c, 90, Math.PI, 3.5)); // the player waits in the other lane
  let jump = 0, was = [c.px, c.py, c.slot, c.v], switches = 0, before = traffic.pack();
  run(sim, traffic, 14, () => {
    if (c.slot !== was[2]) switches++;
    jump = Math.max(jump, Math.hypot(c.px - was[0] - c.hx * c.v * 0.01, c.py - was[1] - c.hy * c.v * 0.01));
    const now = traffic.pack(); jump = Math.max(jump, Math.abs(now[2] - before[2]) - 0.05); before = now;
    was = [c.px, c.py, c.slot, c.v];
  });
  t.diagnostic(`${switches} changes, at most ${(jump * 100).toFixed(1)} cm out of step`);
  assert.equal(switches, 2); assert.ok(jump < 0.05); assert.equal(c.hit, -1); assert.equal(before.length, PACK);
});

test('a head-on crash wrecks both cars, and the wreck is as good as new once it is used again', async t => {
  const { t: traffic, c } = single(HIGHWAY), sim = await start(near(c, 60, Math.PI), 70);
  sim.controls({ ...NO_INPUT, gas: 0.5 });
  run(sim, traffic, 6);
  const w = sim.where(c.slot), s = sim.stats(), strain = Math.max(...sim.slot(c.slot).strain);
  t.diagnostic(`dent ${(s.dent * 100).toFixed(0)} cm, broken ${s.brokenBeams} and ${w.broken}, energy off by ${(s.error / s.startEnergy * 100).toFixed(2)}%`);
  assert.ok(c.real === 1 && c.wreck && c.hit > 0); assert.ok(s.dent > 0.15 && w.peakG > 8 && strain > 0.1); assert.ok(Math.abs(s.error / s.startEnergy) < 0.03);
  const slot = c.slot; sim.put(slot, settled.map((v, i) => v + (i % 3 === 2 ? 100 : 0)), [20, 0, 0], 0);
  const again = sim.slot(slot), at = sim.where(slot);
  assert.ok(again.strain.every(v => v === 0) && again.pos.every((v, i) => Math.abs(v - settled[i] - (i % 3 === 2 ? 100 : 0)) < 1e-3)); assert.ok(!at.touched && at.broken === 0 && Math.abs(at.vx - 20) < 1e-6);
});

test('the number of cars can change at any time', async () => {
  const traffic = new Traffic(land, basic, settled, 5), sim = await start(land.start);
  traffic.restart(land.start.x, land.start.y);
  for (const n of [0, 150, 20, 0, 60]) {
    traffic.setCount(n, sim); run(sim, traffic, 1); assert.equal(traffic.cars.length, n); assert.equal(traffic.pack().length, n * PACK);
  }
  assert.ok(traffic.cars.every(c => Math.hypot(c.px - land.start.x, c.py - land.start.y) > 150), 'appear out of sight');
});
