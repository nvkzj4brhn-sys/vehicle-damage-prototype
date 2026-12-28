// The city for two: traffic and police look after both cars, and the guest sees the same streets as the host.
import { ROW } from '../../web/src/aboard.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, kindOf, KINDS, slotCars, SLOT_KINDS, USUAL } from '../../web/src/fleet.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { BEAT } from '../../web/src/signals.ts';
import { Railway } from '../../web/src/rail.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type Place } from '../../web/src/sim.ts';
import { Receiver, Sender, unbundle, type Sizes } from '../../web/src/stream.ts';
import { fit, matrix, TownReceiver, type TownChange } from '../../web/src/townstream.ts';
import { PACK, settle, Traffic } from '../../web/src/traffic.ts';
import type { Setup } from '../../web/src/vehicles.ts';
import type { Snapshot } from '../../web/src/worker.ts';
import { carFor, KIND } from './which.ts';

const preset = PRESETS.find(p => p.city)!, setup: Setup = { vehicle: KIND, aids: 'all', manual: false };
const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
await Sim.create(carFor('sedan'), preset, 0);
const land = parkLand(2)!, city = land.city!;
/** A place in the right-hand lane of a road of this sort, `along` of the way (0 to 1). */
function lane(kind: number, along: number, nth = 0): Place { const r = land.roads.filter(r => r.kind === kind).sort((a, b) => b.points.length - a.points.length)[nth], p = r.points, i = Math.floor((p.length / 3 - 2) * along + 1) * 3, h = Math.atan2(p[i + 4] - p[i - 2], p[i + 3] - p[i - 3]), off = [7.7, 1.7, 0, 0, 1.7, 1.9, 5.05, 7.55, 0][kind]; return { x: p[i] + off * Math.sin(h), y: p[i + 1] - off * Math.cos(h), z: p[i + 2], heading: h }; }
/** Both cars and everything around them, as the game runs it. */
async function two(a: Place, b: Place, count: number, cops = 0) {
  const sim = await Sim.create(carFor(KIND), { ...preset, duo: true, other: { ...b, put: true } }, 0, DT, false, a, slotCars(), setup, [carFor('sedan')], undefined, undefined, { ...setup, vehicle: 'sedan' }), traffic = new Traffic(land, settled, 5), rail = new Railway(city, 5);
  traffic.players = 2; traffic.ways!.closed = k => rail.closed(k); traffic.restart(a.x, a.y); traffic.setCount(count, sim, 60); traffic.setPolice(cops, sim); sim.railway(rail); sim.controls({ ...NO_INPUT, handbrake: 1 }); sim.command(1, { ...NO_INPUT, handbrake: 1 });
  return { sim, traffic, rail, step: () => { sim.step(20); traffic.ways!.time += 0.01; traffic.step(0.01, sim); rail.step(0.01, (y, p, q) => traffic.onTrack(y, p, q, sim)); sim.railway(rail); } };
}
/** What the worker posts. */
function look({ sim, traffic, rail }: Awaited<ReturnType<typeof two>>, at: number): Snapshot {
  const pos = sim.positions(), strain = sim.strain(), stats = sim.stats(pos, strain, false), slots = SLOT_KINDS.flatMap((_, i) => { const c = traffic.slotOf(i); return c ? [{ slot: i, use: `${c.id}-${c.replaced}-${c.real}`, paint: c.paint, ...sim.slot(i) }] : []; });
  return { type: 'snapshot', run: 7, at, pos, strain, stats, mate: { stats: sim.stats(pos, strain, false, 1), forces: sim.forces(1), police: traffic.police.reportOf(1) }, forces: sim.forces(), parts: [sim.parts(0), sim.parts(1)], asleep: [sim.asleep(0), sim.asleep(1)], spin: sim.spins(), skids: sim.skids(), impacts: sim.impacts(), stirred: sim.stirred(), rate: 1, load: 0.2, behind: false, build: 'fine', vehicles: [KIND, 'sedan'], slots, traffic: traffic.pack(stats.time), rail: rail.state, time: traffic.ways!.time, empty: [...traffic.ways!.parking.moved] } as Snapshot;
}

test('a turned and dented shape is found again', () => {
  const car = kindOf(0).car, shape = Float32Array.from(car.nodes.flatMap(n => n.pos)), q = [0.2, -0.5, 0.6, 0.4], l = Math.hypot(...q), R = matrix(q.map(v => v / l)), at = [812.4, -300.2, 51.5], pos = shape.map((_, i) => { const o = i - i % 3, k = i % 3; return at[k] + R[k * 3] * shape[o] + R[k * 3 + 1] * shape[o + 1] + R[k * 3 + 2] * shape[o + 2]; });
  const turn = [0, 0, 0, 1], found = fit(shape, pos, turn), S = matrix(turn); assert.ok(Math.hypot(...found.map((v, k) => v - at[k])) < 1e-3, found.join()); assert.ok(R.every((v, k) => Math.abs(v - S[k]) < 1e-3));
});

test('nonsense about the town does no harm', () => {
  const get = new TownReceiver(SLOT_KINDS.map(k => kindOf(k).car.nodes.length), SLOT_KINDS.map(k => kindOf(k).car.beams.length)), say = (c: unknown) => get.change(c as TownChange);
  for (const c of [null, 7, 'x', {}, { slots: 'no', empty: [1], police: 3 }, { slots: [null, 4, { slot: 99 }, { slot: 'length', use: 'x' }, { slot: 0, use: 5 }, { slot: 1, use: 'a', paint: NaN, shape: new Float32Array(3), beams: new Uint16Array(4), strain: new Float32Array(2) }, { slot: 2, use: 'b', n: 1, shape: new Float32Array(kindOf(SLOT_KINDS[2]).car.nodes.length * 3).fill(NaN), beams: Uint16Array.of(65535), strain: Float32Array.of(NaN) }] }, { police: { state: 'dance' } }, { police: { state: 'chase', level: Infinity, note: {}, limit: 'x' } }]) say(c);
  for (const n of [0, 1, 9, 40, 400, 5000]) for (const k of [0, 1, 73, 255]) assert.throws(() => get.picture(new Uint8Array(n).map((_, i) => (i * k) % 256).buffer, 0), `${n} ${k}`);
});

test('traffic stays with both players, however far apart they are', async t => {
  const g = await two(lane(7, 0.3), lane(5, 0.5), 60), around = (k: number) => { const w = g.sim.of(k); return g.traffic.cars.filter(c => Math.hypot(c.px - w.x, c.py - w.y) < 670).length; }, [a, b] = [g.sim.of(0), g.sim.of(1)];
  const apart = Math.hypot(a.x - b.x, a.y - b.y); assert.ok(apart > 1100, `${apart}`); for (let k = 0; k < 6000; k++) { g.sim.step(k % 4 ? 0 : 20); g.traffic.ways!.time += 0.01; g.traffic.step(0.01, g.sim); }
  t.diagnostic(`${apart.toFixed(0)} m apart, ${around(0)} and ${around(1)} of 60 cars around them after a minute`); assert.ok(around(0) >= 18 && around(1) >= 18); assert.equal(g.traffic.lost, 0);
});

test('the police go after whoever speeds, and tell only them', async t => {
  const g = await two(lane(7, 0.3), lane(7, 0.36), 0, 5), cop = g.traffic.cars[0], told = new Set<string>(); let mine = 'calm';
  const w = g.sim.of(1), l = Math.hypot(w.hx, w.hy); g.traffic.police.step(0.01, [], g.sim); g.sim.push(0, 0); g.traffic.leave(cop); Object.assign(cop, { px: w.x + w.hx / l * 40 + 3.5 * w.hy / l, py: w.y + w.hy / l * 40 - 3.5 * w.hx / l, pz: g.sim.heightOf(1), v: 0 }); g.traffic.rejoin(cop);
  g.sim.command(1, { ...NO_INPUT, gas: 1 }); for (let k = 0; k < 900 && !told.has('chase'); k++) { g.step(); told.add(g.traffic.police.reportOf(1).state); mine = g.traffic.police.reportOf(0).state === 'calm' ? mine : 'wanted'; }
  t.diagnostic(`${[...told].join()}: ${g.traffic.police.reportOf(1).note}`); assert.ok(told.has('chase')); assert.equal(mine, 'calm'); assert.equal(g.traffic.police.reportOf(0).limit, g.traffic.police.reportOf(1).limit);
});

test('the guest sees the same streets: traffic, dented cars, trains, lights, what was knocked over', async t => {
  // The host's car stands in a street, the guest's drives into a row of parked cars.
  const S = city.stalls, free = (k: number) => { const h = S[k + 3] + Math.PI / 2, c = Math.cos(h), s = Math.sin(h); let row = 0; for (let j = 0; j < S.length; j += 4) { const dx = S[j] - S[k], dy = S[j + 1] - S[k + 1], on = dx * c + dy * s, side = Math.abs(dy * c - dx * s); if (on > -26 && on < -3 && side < 4) return 0; if (on >= 0 && on < 30 && side < 2) row++; } for (const p of city.solids) for (let d = -28; d < 30; d += 2) { const x = S[k] + c * d - p.x, y = S[k + 1] + s * d - p.y, C = Math.cos(p.yaw), Z = Math.sin(p.yaw); if (Math.abs(x * C + y * Z) < p.hx + 3 && Math.abs(y * C - x * Z) < (p.hy || p.hx) + 3) return 0; } return row; };
  let k = 0; while (free(k) < 5) k += 4; const h = S[k + 3] + Math.PI / 2, from: Place = { x: S[k] - 21 * Math.cos(h), y: S[k + 1] - 21 * Math.sin(h), z: S[k + 2] + 0.3, heading: h }, near = land.roads.flatMap((r, i) => (r.kind === 4 || r.kind === 6 ? [i] : [])).map(i => { const p = land.roads[i].points; let d = 1e9; for (let q = 0; q < p.length; q += 3) d = Math.min(d, Math.hypot(p[q] - from.x, p[q + 1] - from.y)); return d; }); assert.ok(Math.min(...near) < 300);
  const g = await two({ ...from, x: from.x - 9 * Math.cos(h), y: from.y - 9 * Math.sin(h) }, from, 60), z: Sizes = { nodes: [0, 1].map(k => g.sim.cars[k].nodes.length), beams: [0, 1].map(k => g.sim.cars[k].beams.length + g.sim.cars[k].struts.length) }, send = new Sender(7, z), get = new Receiver(7, z);
  g.sim.push(0, 15); g.sim.command(1, { ...NO_INPUT, gas: 0.6 }); let blinks = 0, quick = 0, sure = 0, n = 0, off = 0, away = 0, most = 0, missing = 0, big = 0, bent = 0; const late: ArrayBuffer[] = [];
  for (let i = 0; i < 700; i++) {
    g.step(); if (i % 2) continue; for (const l of late.splice(0)) get.change(unbundle(l)); const s = look(g, 1e12 + i * 10), out = send.take(s, i * 10); if (out.sure) { sure += out.sure.byteLength; if (i % 5 || i < 100) get.change(unbundle(out.sure)); else late.push(out.sure); } if (!out.quick) continue; quick += out.quick.byteLength; big = Math.max(big, out.quick.byteLength);
    if (i % 7 === 0) continue; const p = get.picture(out.quick, { run: 3, vehicles: [], build: 'fine' })!; assert.ok(p, `picture at ${i}`); n++; // some are lost, and some changes come after their picture
    assert.equal(p.traffic!.length, s.traffic!.length); const me = g.sim.of(1); for (let o = 0; o < p.traffic!.length; o += PACK) { if (Math.hypot(s.traffic![o] - me.x, s.traffic![o + 1] - me.y) > 790) continue; const d = Math.hypot(p.traffic![o] - s.traffic![o], p.traffic![o + 1] - s.traffic![o + 1], p.traffic![o + 2] - s.traffic![o + 2]); away = Math.max(away, d); assert.ok(Math.abs(p.traffic![o + 3] - s.traffic![o + 3]) + Math.abs(p.traffic![o + 4] - s.traffic![o + 4]) + Math.abs(p.traffic![o + 5] - s.traffic![o + 5]) < 2e-3); for (const q of [14, 15, 16, 17]) assert.equal(p.traffic![o + q], s.traffic![o + q]); if (s.traffic![o + 17] & 3) { blinks++; const by = Math.abs(p.traffic![o + 18] - s.traffic![o + 18]) % BEAT; assert.ok(Math.min(by, BEAT - by) < 0.03, `the beat, ${by} s off`); } }
    for (const q of s.slots) { if (Math.hypot(q.pos[0] - me.x, q.pos[1] - me.y) > 200) continue; const r = p.slots.find(r => r.slot === q.slot); if (!r || r.use !== q.use) { missing++; continue; } most = Math.max(most, p.slots.length); if (late.length) continue; for (let v = 0; v < q.pos.length; v++) off = Math.max(off, Math.abs(q.pos[v] - r.pos[v])); if (i > 600) for (let v = 0; v < q.strain.length; v++) { bent = Math.max(bent, Math.abs(q.strain[v] - r.strain[v])); assert.equal(q.strain[v] < 0, r.strain[v] < 0); } }
    if (!late.length) assert.deepEqual(p.empty, s.empty); assert.ok(Math.abs(p.time! - s.time!) < 1e-9 && p.rail!.trains.every((q, k) => Math.abs(q.x - s.rail!.trains[k].x) < 0.01) && p.rail!.gates.every((q, k) => Math.abs(q.angle - s.rail!.gates[k].angle) < 0.006));
    if (i > 690 && s.stirred && !late.length) { const own = new Map<number, Float32Array>(); for (let o = 0; o < p.stirred!.length; o += 8) own.set(p.stirred![o], p.stirred!.subarray(o, o + 8)); for (let o = 0; o < s.stirred.length; o += 8) assert.ok(own.get(s.stirred[o])!.every((v, k) => Math.abs(v - s.stirred![o + k]) < 0.05)); }
  }
  const dent = g.sim.stats(undefined, undefined, false, 1).dent; t.diagnostic(`dent ${dent.toFixed(2)} m, ${n} pictures, ${(quick / 7 / 125000).toFixed(2)} Mbit/s and at most ${(big / 1000).toFixed(1)} kB each, ${(sure / 7000).toFixed(0)} kB/s for certain; traffic ${(away * 100).toFixed(1)} cm off, real cars ${(off * 1000).toFixed(1)} mm, up to ${most} of them, missing ${missing} times, beams ${bent.toFixed(4)}`);
  assert.ok(blinks > 100); assert.ok(dent > 0.03 && most >= 2); assert.ok(away < 0.05 && off < 0.006 && missing <= 4 && bent < 0.0011);
});

test('the guest sees whatever vehicles the host has chosen, and the people at the bus stops', async t => {
  const all = KINDS.map((_, k) => k); cast(all); const every = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
  const a = lane(4, 0.5), sim = await Sim.create(carFor(KIND), { ...preset, duo: true, other: { ...a, y: a.y + 14, put: true } }, 0, DT, false, a, slotCars(), setup, [carFor('sedan')], undefined, undefined, { ...setup, vehicle: 'sedan' }), traffic = new Traffic(land, every, 5), rail = new Railway(city, 5);
  traffic.players = 2; traffic.mix = all; traffic.ways!.closed = k => rail.closed(k); const h = traffic.stops.halts[20]; traffic.restart(h.x, h.y); traffic.setCount(90, sim, 60);
  const z: Sizes = { nodes: [0, 1].map(k => sim.cars[k].nodes.length), beams: [0, 1].map(k => sim.cars[k].beams.length + sim.cars[k].struts.length) }, send = new Sender(7, z), get = new Receiver(7, z), seen = new Set<number>(); let stops = 0, full = 0;
  for (let i = 0; i < 40; i++) {
    for (let k = 0; k < 25; k++) { traffic.ways!.time += 0.01; traffic.step(0.01); } sim.step(20); const time = i * 0.25, s: Snapshot = { ...look({ sim, traffic, rail } as Awaited<ReturnType<typeof two>>, 1e12 + i * 250), visits: traffic.visits([h, sim.of(1)], time), buses: traffic.loads([h, sim.of(1)], 600) }, out = send.take(s, i * 250);
    if (out.sure) get.change(unbundle(out.sure)); if (!out.quick) continue; const p = get.picture(out.quick, { run: 3, vehicles: [], build: 'fine' })!; assert.ok(p, `picture at ${i}`);
    for (let o = 0; o < s.traffic!.length; o += PACK) { assert.equal(p.traffic![o + 16], s.traffic![o + 16]); if (!s.traffic![o + 15]) seen.add(p.traffic![o + 16]); }
    assert.equal(p.visits?.length, s.visits?.length); s.visits?.forEach((v, k) => { assert.ok(v === p.visits![k] || Math.abs(v - p.visits![k]) < 0.16); stops++; });
    assert.deepEqual(p.buses, s.buses); if (s.buses) { full++; for (let o = 0; o < s.buses.length; o += ROW) { const c: number = s.buses[o] * PACK; assert.equal(KINDS[p.traffic![c + 16]], 'bus'); assert.equal(p.traffic![c + 12] & 255, s.buses[o + 1]); } }
  }
  assert.ok(full > 5, 'and who sits in the buses'); cast(USUAL); t.diagnostic(`${seen.size} kinds of vehicles, ${stops / 10} times somebody at a stop`); assert.ok(seen.size > 9 && [...seen].some(k => k > 7) && stops > 0);
});
