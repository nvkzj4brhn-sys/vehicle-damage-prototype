// The city: its streets and what stands beside them, traffic that keeps to lights and level crossings, parked cars, curbs, bridges and trains.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { levelAt, lightAt } from '../../web/src/city.ts';
import { RAIL_Y, TRACKS } from '../../web/src/cityplan.ts';
import { propsOf } from '../../web/src/cityprops.ts';
import { slotCars, USUAL } from '../../web/src/fleet.ts';
import { crownAt, HALF, HALF_WIDTH, HIGHWAY, TREE_CELL, TREE_SIDE } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Railway, TRAINS } from '../../web/src/rail.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type CarFile, type Controls, type Place } from '../../web/src/sim.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';
import { KIND, TRUCK } from './which.ts';

const mine: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8')), preset = PRESETS.find(p => p.city)!;
const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
await Sim.create(mine, preset, 0);
const land = parkLand(2)!, city = land.city!, tall = TRUCK || KIND === 'limo';
const start = (place: Place, kmh = 0, slots = false) => Sim.create(mine, preset, kmh, DT, false, place, slots ? slotCars() : undefined);
const go = (sim: Sim, seconds: number, controls: Partial<Controls> = {}, each = () => {}) => { sim.controls({ ...NO_INPUT, ...controls }); for (let k = 0; k < seconds * 100; k++) { sim.step(20); each(); } };
/** Traffic, lights and trains, as the game runs them. */
function streets(x: number, y: number, count: number, seed = 3, sim?: Sim) {
  const traffic = new Traffic(land, settled, seed), rail = new Railway(city, seed); traffic.ways!.closed = k => rail.closed(k); traffic.restart(x, y); traffic.setCount(count, sim, 60); sim?.railway(rail);
  return { traffic, rail, step: () => { traffic.ways!.time += 0.01; traffic.step(0.01, sim); rail.step(0.01, (at, a, b) => traffic.onTrack(at, a, b, sim)); sim?.railway(rail); } };
}

test('there is a whole city: streets of every sort, lights, crossings, houses, parking lots, street furniture', t => {
  const kinds = new Set(land.roads.map(r => r.kind)), props = propsOf(land), things = new Map<string, number>(); for (const p of props) things.set(p.thing.kind, (things.get(p.thing.kind) ?? 0) + 1);
  t.diagnostic(`${land.roads.length} roads, ${city.lights.length} junctions with lights, ${city.crossings.length} level crossings, ${city.roofs.length} houses with roofs, ${city.parts.length} parts of buildings, ${city.stalls.length / 4} parked cars, ${props.length} things that can be knocked over`);
  assert.ok([0, 4, 5, 6, 7, 8].every(k => kinds.has(k))); assert.ok(city.lights.length > 40 && city.crossings.length === 5 && city.stalls.length / 4 > 5000 && props.length > 6000);
  for (const k of ['lamp', 'hydrant', 'bench', 'signal']) assert.ok([...things.keys()].some(n => n.includes(k)), `${k}: ${[...things.keys()].join()}`);
});

test('no building stands on a street, and every road lies on the ground or on a bridge', () => {
  let high = 0;
  for (const r of land.roads) for (let i = 0; i < r.points.length; i += 9) {
    const [x, y, z] = [r.points[i], r.points[i + 1], r.points[i + 2]], ground = levelAt(land, x, y, z); assert.ok(Math.abs(ground - z) < 0.35, `${r.name} at ${x.toFixed(0)}, ${y.toFixed(0)}: ${(ground - z).toFixed(2)} m off`);
    if (z - levelAt(land, x, y) > 4) high++;
    if (i % 27 === 0) for (const p of city.parts) if (Math.abs(p.x - x) < 90 && Math.abs(p.y - y) < 90 && p.low + ground < z + 4) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), u = Math.abs((x - p.x) * c + (y - p.y) * s), v = Math.abs((y - p.y) * c - (x - p.x) * s); if (p.h > 1) assert.ok(u > p.hx || v > p.hy, `a building on ${r.name} at ${x.toFixed(0)}, ${y.toFixed(0)}`); }
  }
  assert.ok(high > 50, 'some of it on bridges');
});

test('no tree grows through the highway or its ramps, and the rest of the woods is still there', { skip: KIND !== 'sedan' && 'one car is enough' }, t => {
  const near = new Map<number, number[]>(); let all = 0, bad = 0; for (let q = 0; q < land.treeKind.length; q++) if (land.trees[q * 3 + 2] > 0) all++;
  for (const r of land.roads) if (r.kind === HIGHWAY || r.kind === 8) for (let i = 0; i < r.points.length; i += 3) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
    const [x, y, z] = [r.points[i], r.points[i + 1], r.points[i + 2]], q = (Math.floor((y + HALF) / TREE_CELL) + b) * TREE_SIDE + Math.floor((x + HALF) / TREE_CELL) + a; if (!(land.trees[q * 3 + 2] > 0)) continue;
    const [tx, ty] = [land.trees[q * 3], land.trees[q * 3 + 1]], far = Math.hypot(tx - x, ty - y) - (r.kind === HIGHWAY ? 11.2 : 3.5), foot = levelAt(land, tx, ty, -1e9), tall = land.treeHeight[q]; if (far > 8) continue;
    for (let h = Math.max(0, z - 1.2 - foot); h < Math.min(tall, z + 4.5 - foot); h += 0.5) if (Math.max(land.trees[q * 3 + 2], tall * crownAt(land.treeKind[q], h / tall)) > far + 0.2) { near.set(q, [tx, ty, far]); break; }
  }
  bad = near.size; t.diagnostic(`${all} trees, ${bad} in the way${[...near.values()].slice(0, 5).map(v => ` ${v.map(n => n.toFixed(0)).join()}`).join(';')}`); assert.equal(bad, 0); assert.ok(all > 125000);
});

test('two minutes of traffic: nobody drives through red or into a closed crossing, hardly anybody touches', t => {
  const { traffic, rail, step } = streets(860, -480, 100, 4), was = new Map<object, { at: number; stop: unknown }>(); let red = 0, passed = 0, onTrack = 0, waited = 0, met = 0, seen = new Set<string>();
  for (let k = 0; k < 12000; k++) {
    step(); if (k % 10) continue;
    for (const c of traffic.cars) {
      const s = c.stops[0], old = was.get(c); if (s && s.light >= 0) { const d = s.at - c.at; if (old && old.stop === s && old.at > 0 && d <= 0) { passed++; if (lightAt(city.lights[s.light], s.group, traffic.ways!.time) === 2) red++; } was.set(c, { at: d, stop: s }); } else was.delete(c);
      if (c.v < 0.3) waited++;
      if (Math.abs(c.py - RAIL_Y) < TRACKS + 1.4) rail.trains.forEach((q, n) => { const T = TRAINS[n], long = T.wagons.reduce((a, w) => a + w.long, 0), behind = (q.x - c.px) * T.dir; if (q.v > 1 && behind > -2 && behind < long && Math.abs(c.py - T.y) < 2.6 && Math.abs(c.pz - levelAt(land, c.px, c.py)) < 2) onTrack++; });
      for (const o of traffic.cars) if (o !== c && c.id < o.id && Math.hypot(o.px - c.px, o.py - c.py) < 2 && Math.abs(o.pz - c.pz) < 2) { const key = `${c.id}-${o.id}`; if (!seen.has(key)) { seen.add(key); met++; } }
    }
  }
  const slow = waited / (1200 * traffic.cars.length), speed = traffic.cars.reduce((s, c) => s + c.v, 0) / traffic.cars.length * 3.6;
  t.diagnostic(`${passed} passed a light, ${red} of them on red; ${onTrack} times under a train; ${met} drove into each other; ${(slow * 100).toFixed(0)} % standing, ${speed.toFixed(0)} km/h now`);
  assert.equal(onTrack, 0); assert.ok(passed > 100 && red <= passed * 0.01); assert.ok(met <= 3); assert.ok(slow < 0.35);
});

test('every driver blinks in time and on the right side before turning off, and brakes with red lights', { skip: KIND !== 'sedan' && 'one car is enough' }, t => {
  const s = streets(0, 0, 90, 7), all = new Map<object, { rep: number; was: number[]; v: number; way: number; from: number; last: number; at: number; rest: number }>(); let corners = 0, told = 0, slow = 0, red = 0, quick = 0, wrong = 0; const lead: number[] = [];
  for (let n = 0; n < 6000; n++) {
    s.step(); if (n % 2) continue; const now = n / 100;
    for (const c of s.traffic.cars) {
      const h = Math.atan2(c.hy, c.hx); let l = all.get(c); if (!l || l.rep !== c.replaced || c.off) { all.set(c, l = { rep: c.replaced, was: [], v: c.v, way: 0, from: 0, last: 0, at: -9, rest: 0 }); continue; } l.was.push(h); if (l.was.length > 150) l.was.shift();
      const a = (c.v - l.v) / 0.02; l.v = c.v; if (a < -1.3) { slow++; red += +c.lamps.red; } if (a > 0.5 && c.v > 3) { quick++; wrong += +c.lamps.red; }
      if (c.lamps.way !== l.way) { if (c.lamps.way) l.from = now; l.way = c.lamps.way; } if (l.way) { l.last = l.way; l.at = now; }
      if (l.rest-- <= 0 && l.was.length === 150) { const by = Math.atan2(Math.sin(h - l.was[0]), Math.cos(h - l.was[0])); if (Math.abs(by) > 1) { corners++; l.rest = 200; if (l.last === (by > 0 ? 1 : 2) && now - l.at < 1.5) { told++; lead.push(now - l.from); } } }
    }
  }
  lead.sort((a, b) => a - b); t.diagnostic(`${told} of ${corners} corners announced, at least ${lead[0]?.toFixed(1)} s before their end; red while slowing down ${(100 * red / slow).toFixed(0)} %, while speeding up ${(100 * wrong / quick).toFixed(1)} %`);
  assert.ok(corners > 50 && told > corners * 0.97); assert.ok(lead[0] > 2.5); assert.ok(red > slow * 0.97 && wrong < quick * 0.06);
});

test('the traffic stays around the player, some of it on the way towards them', t => {
  let near = 0, n = 0;
  for (const seed of [7, 8, 9]) { const { traffic, step } = streets(-600, -6, 60, seed), me = (x: number) => { (traffic as unknown as { me: object }).me = { x, y: -6, hx: 1, hy: 0 }; }; for (let k = 0; k < 6000; k++) { const x = -600 + k * 0.14; me(x); step(); if (k > 2000 && k % 50 === 0) { n++; near += traffic.cars.filter(c => Math.hypot(c.px - x, c.py + 6) < 200).length; } } }
  t.diagnostic(`${(near / n).toFixed(1)} of 60 cars within 200 m`); assert.ok(near / n > 3);
});

test('over the curb onto the sidewalk: a bump, no damage', async t => {
  const st = land.start, sim = await start({ ...st, heading: st.heading - 0.6 }, 25); const low = levelAt(land, st.x, st.y); let up = 0;
  go(sim, 2, {}, () => { const w = sim.of(0); up = Math.max(up, levelAt(land, w.x, w.y) - low); });
  t.diagnostic(`up ${(up * 100).toFixed(0)} cm, dent ${(sim.stats().dent * 100).toFixed(1)} cm`); assert.ok(up > 0.1 && up < 0.3); assert.ok(sim.stats().dent < (TRUCK ? 0.09 : 0.06));
});

test('highway bridge: across at 100 km/h, along the parapet, and underneath', async t => {
  const r = land.roads.find(r => r.kind === HIGHWAY)!, p = r.points; let k = 3; while (p[k + 2] - levelAt(land, p[k], p[k + 1]) < 6.5) k += 3;
  const h = Math.atan2(p[k + 4] - p[k + 1], p[k + 3] - p[k]), nx = -Math.sin(h), ny = Math.cos(h), x = p[k] - nx * 7, y = p[k + 1] - ny * 7, z = p[k + 2];
  const over = await start({ x, y, z, heading: h }, 100); go(over, 2.5, { gas: 0.4 }); assert.ok(over.heightOf(0) > z - 0.5); assert.ok(over.stats().dent < 0.09);
  const edge = await start({ x, y, z, heading: h - 0.4 }, 80); go(edge, 1.5); t.diagnostic(`along the parapet: dent ${edge.stats().dent.toFixed(2)} m`); assert.ok(edge.heightOf(0) > z - 0.8, 'stays on the bridge'); assert.ok(edge.stats().dent > 0.05);
  const under = await start({ x: p[k] - nx * 30, y: p[k + 1] - ny * 30, heading: h + Math.PI / 2 }, 40); go(under, 2.5, { gas: 0.4 }); assert.ok(under.heightOf(0) < z - 4); assert.ok(under.stats().dent < 0.09, 'free way below');
});

test('a train hits the car on the crossing and carries it along; on a free track it does not', async t => {
  const x = city.crossings[2].x, run = async (left: number) => { const sim = await start({ x: x + 4, y: RAIL_Y - TRACKS + left, heading: Math.PI / 2 }), rail = new Railway(city); Object.assign(rail.trains[0], { x: x - 60, v: 25, stopped: true, wait: 0 }); go(sim, 4, { handbrake: 1 }, () => { rail.step(0.01, () => false); sim.railway(rail); }); return { dent: sim.stats().dent, moved: Math.hypot(sim.of(0).x - x - 4, sim.of(0).y - RAIL_Y + TRACKS - left) }; };
  const hit = await run(0), clear = await run(-14); t.diagnostic(`${hit.moved.toFixed(0)} m along, dent ${hit.dent.toFixed(2)} m`);
  assert.ok(hit.moved > 8); assert.ok(hit.dent > (TRUCK ? 0.1 : 0.2)); assert.ok(clear.moved < 1 && clear.dent < 0.09);
});

test('a parked car is a real one as soon as somebody drives into it', async t => {
  const S = city.stalls; let k = 0, x = 0, y = 0; for (; ; k += 4) { x = S[k] - 9 * Math.sin(S[k + 3]); y = S[k + 1] + 9 * Math.cos(S[k + 3]); let free = true; for (let q = 0; q < S.length && free; q += 4) free = q === k || Math.hypot(S[q] - x, S[q + 1] - y) > (tall ? 8 : 5.5); if (free) break; }
  const sim = await start({ x, y, z: S[k + 2] + 0.4, heading: S[k + 3] - Math.PI / 2 }, 45, true), { traffic, step } = streets(x, y, 0, 3, sim); go(sim, 2, {}, step);
  const parked = (traffic as unknown as { parked: { stall: number; px: number; py: number; slot: number }[] }).parked, c = parked.find(c => c.stall === k / 4)!; assert.ok(c, 'it is real now');
  const moved = Math.hypot(c.px - S[k], c.py - S[k + 1]); t.diagnostic(`pushed ${moved.toFixed(1)} m, own dent ${sim.stats().dent.toFixed(2)} m`); assert.ok(moved > 0.4); assert.ok(sim.stats().dent > (TRUCK ? 0.01 : 0.05)); assert.ok([...traffic.ways!.parking.moved].includes(k / 4));
});

test('lamp posts and barriers of crossings give way to a car', async t => {
  const lamp = propsOf(land).find(p => p.thing.kind === 'lamp' && Math.hypot(p.thing.x, p.thing.y) < 400)!.thing, a = lamp.yaw + Math.PI, sim = await start({ x: lamp.x - Math.cos(a) * 7, y: lamp.y - Math.sin(a) * 7, heading: a }, 60); go(sim, 1.4);
  t.diagnostic(`${sim.stirred()?.length ?? 0} numbers about loose things, dent ${sim.stats().dent.toFixed(2)} m`); assert.ok((sim.stirred()?.length ?? 0) > 0);
});

test('all vehicles are part of the traffic, trucks keep out of the suburbs', () => {
  const { traffic, step } = streets(0, 0, 150, 9), seen = new Set<number>(); let wrong = 0; for (let k = 0; k < 3000; k++) { step(); if (k % 100 === 0) for (const c of traffic.cars) { seen.add(c.kind); if (traffic.heavy(c) && land.roads[c.on[c.near]].kind === 5) wrong++; } }
  assert.deepEqual([...seen].sort(), USUAL); assert.ok(wrong < 30, `${wrong}`); assert.ok(HALF_WIDTH.length === 9);
});

test('no car appears or vanishes where the player can see it, however fast they go', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  // The player is a point that runs along the road; everything else is as in the game.
  for (const [kmh, count, kind] of [[230, 60, 0], [150, 120, 0], [60, 60, 7]]) {
    const road = kind ? land.roads.filter(r => r.kind === kind).sort((a, b) => b.points.length - a.points.length)[0] : land.roads[0], P = road.points, n = P.length / 3 - 1, v = kmh / 3.6, me = { x: 0, y: 0, z: 0, vx: 0, vy: 0, hx: 1, hy: 0 }; let i = 6, on = 0;
    const move = (d: number) => { for (on += d; ;) { const a = i * 3, b = (i + 1) * 3, l = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]); if (on > l && i < n - 2) { on -= l; i++; continue; } const hx = (P[b] - P[a]) / l, hy = (P[b + 1] - P[a + 1]) / l; Object.assign(me, { x: P[a] + hx * on + 4 * hy, y: P[a + 1] + hy * on - 4 * hx, z: P[a + 2], vx: v * hx, vy: v * hy, hx, hy }); return i < n - 3; } }; move(0);
    const sim = await start({ x: 0, y: 0, heading: 0 }, 0, true), eye = new Proxy(sim, { get: (s: any, k) => (k === 'of' ? () => me : k === 'heightOf' ? () => me.z + 0.3 : typeof s[k] === 'function' ? s[k].bind(s) : s[k]) }) as Sim;
    const { traffic } = streets(me.x, me.y, count, 3, eye), was = new Map(traffic.cars.map(c => [c, [c.replaced, c.px, c.py]])); let near = 1e9, ahead = 1e9, news = 0, around = 0, looks = 0;
    const look = (x: number, y: number) => { const dx = x - me.x, dy = y - me.y, d = Math.hypot(dx, dy); near = Math.min(near, d); if (dx * me.hx + dy * me.hy > 0.62 * d) ahead = Math.min(ahead, d); };
    for (let k = 0; k < 4000 && move(v / 100); k++) {
      traffic.ways!.time += 0.01; traffic.step(0.01, eye);
      for (const c of traffic.cars) { const w = was.get(c); if (!w || w[0] !== c.replaced || c.off) { if (!c.off) { news++; look(c.px, c.py); } if (w && w[1] < 1e5) look(w[1], w[2]); } was.set(c, [c.replaced, c.px, c.py]); }
      if (k % 50 === 0 && k > 1000) { looks++; around += traffic.cars.filter(c => Math.hypot(c.px - me.x, c.py - me.y) < 600).length; }
    }
    t.diagnostic(`${kmh} km/h: ${news} cars appeared, none closer than ${near.toFixed(0)} m, ahead none closer than ${ahead.toFixed(0)} m; ${(around / looks).toFixed(0)} of ${count} within 600 m`);
    assert.ok(near > 280 && ahead > (kmh > 100 ? 640 : 480), `${kmh} km/h: ${near.toFixed(0)}, ${ahead.toFixed(0)}`); assert.ok(around / looks > count * 0.4); assert.equal(traffic.lost, 0);
  }
});
