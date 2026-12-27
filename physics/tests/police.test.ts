// Police in the nature park: who gets chased, and how a chase goes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { carFor, TRUCK } from './which.ts';
import { PATROLS } from '../../web/src/police.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type CarFile } from '../../web/src/sim.ts';
import { shapeOf, slotCars } from '../../web/src/fleet.ts';
import { REAL, settle, Traffic } from '../../web/src/traffic.ts';

const read = (f: string): CarFile => JSON.parse(readFileSync(new URL(`../../cars/${f}.json`, import.meta.url), 'utf8'));
const basic = read('sedan-basic'), mine = read(process.env.CAR ?? 'sedan'), park = PRESETS.find(p => p.park)!;
const settled = await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
await Sim.create(basic, park, 0);
const land = parkLand()!;
/** Point `i` of the right-hand lane of a road, and the direction there. */
function lane(road: string, i: number) {
  const r = land.roads.find(r => r.name === road)!, p = r.points, n = p.length / 3, off = [7.8, 1.7, 1, 0][r.kind], k = r.closed ? (i + n - 1) % (n - 1) : Math.max(1, Math.min(n - 2, i)), a = Math.max(0, k - 1) * 3, b = Math.min(n - 1, k + 1) * 3;
  const l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]), x = (p[b] - p[a]) / l, y = (p[b + 1] - p[a + 1]) / l;
  return { x: p[k * 3] + off * y, y: p[k * 3 + 1] - off * x, hx: x, hy: y };
}
/** The player on a road, with a patrol car `ahead` points further on in the same lane. */
async function scene(road: string, from: number, ahead: number, kmh: number, vehicle = 'sedan', seed = 1) {
  const s = lane(road, from), sim = await Sim.create(vehicle === 'easy' ? mine : carFor(vehicle), park, kmh, DT, false, { x: s.x, y: s.y, heading: Math.atan2(s.hy, s.hx) }, slotCars(), { vehicle, aids: 'all', manual: false });
  const traffic = new Traffic(land, settled, seed); traffic.restart(s.x, s.y); traffic.setPolice(PATROLS);
  const cop = traffic.cars[0], q = lane(road, from + ahead); Object.assign(cop, { px: q.x, py: q.y, hx: q.hx, hy: q.hy, v: 15 }); traffic.rejoin(cop);
  let i = from, off = 0;
  /** Drives along the road, round slower cars, and stands when `v` is 0. */
  const drive = (v: number) => {
    const w = sim.of(0), l = Math.hypot(w.hx, w.hy), hx = w.hx / l, hy = w.hy / l, go = w.vx * hx + w.vy * hy;
    for (let k = 0; k < 60; k++) { const a = lane(road, i + 1); if ((a.x - w.x) * a.hx + (a.y - w.y) * a.hy < 0) i++; else break; }
    let most = v; for (let k = 2; k < 70; k += 3) { const a = lane(road, i + k), b = lane(road, i + k + 5), turn = Math.abs(Math.atan2(a.hx * b.hy - a.hy * b.hx, a.hx * b.hx + a.hy * b.hy)); most = Math.min(most, Math.sqrt(70 / Math.max(turn, 1e-3) + 12 * Math.max(0, k * 2 - 4))); }
    const slow = traffic.cars.find(c => { const dx = c.px - w.x, dy = c.py - w.y, on = dx * hx + dy * hy; return on > -6 && on < 8 + go * 1.6 && Math.abs(hx * dy - hy * dx) < 4 && c.v < go - 1; });
    off += Math.max(-0.06, Math.min(0.06, (slow ? (hx * (slow.py - w.y) - hy * (slow.px - w.x) > 0 ? -3.6 : 3.6) : 0) - off));
    const t = lane(road, i + 3 + Math.round(go * 0.22)), dx = t.x - t.hy * off - w.x, dy = t.y + t.hx * off - w.y;
    sim.controls({ ...NO_INPUT, gas: v ? Math.max(0, Math.min(1, (most - go) * 0.4 + 0.15)) : 0, brake: go > most + 1 || (!v && go > 0.6) ? Math.min(1, Math.max(0.1, (go - most) * 0.3)) : 0, handbrake: !v && go < 0.6 ? 1 : 0, steer: Math.max(-1, Math.min(1, 4 * Math.atan2(hx * dy - hy * dx, hx * dx + hy * dy))) });
  };
  const run = (seconds: number, v: number, each: () => boolean | void = () => {}) => { for (let k = 0; k < seconds * 100; k++) { drive(v); sim.step(20); traffic.step(0.01, sim); if (each()) return k / 100; } return seconds; };
  return { sim, traffic, cop, run, police: traffic.police };
}

test('whoever keeps to the limit is left alone; speeding in sight of a patrol starts a chase', async t => {
  const a = await scene('Lakeside drive', 40, 30, 70); a.run(6, 75 / 3.6); assert.equal(a.police.state, 'calm');
  const b = await scene('Lakeside drive', 40, 30, 80), when = b.run(12, 105 / 3.6, () => b.police.state !== 'calm');
  t.diagnostic(`${b.police.note} after ${when} s`);
  assert.equal(b.police.state, 'chase'); assert.match(b.police.note, /Speeding/); assert.equal(b.cop.cop!.job, 'chase');
  const c = await scene('Lakeside drive', 40, 30, 80); c.traffic.setPolice(0, c.sim); c.run(6, 105 / 3.6); assert.equal(c.police.state, 'calm', 'switched off'); assert.equal(c.traffic.cars.length, 0);
});

test('one that has stopped is caught, let go, and the support leaves again', async t => {
  const { traffic, police, run, sim } = await scene('Lakeside drive', 40, 30, 80); run(12, 105 / 3.6, () => police.state === 'chase'); assert.equal(police.state, 'chase');
  const when = run(45, 0, () => police.state === 'busted'); t.diagnostic(`caught ${when} s after braking, by a car ${Math.min(...traffic.cars.map(c => Math.hypot(c.px - sim.of(0).x, c.py - sim.of(0).y))).toFixed(1)} m away`);
  assert.equal(police.state, 'busted'); assert.ok(sim.of(0).peakG < 12, 'nobody crashes into a standing car');
  run(9, 0); assert.equal(police.state, 'calm'); assert.ok(traffic.cars.every(c => c.cop!.job === 'patrol'));
});

test('on the highway they overtake, get in front, push, call others and close the road', async t => {
  const { traffic, police, run } = await scene('Highway', 40, 60, 100, 'sports', 2);
  const seen = new Set<string>(); let most = 0, front = 0, wall = 0, real = 0;
  const watch = () => {
    if (police.note) seen.add(police.note.replace(/:.*/, ''));
    for (const c of traffic.cars) { const p = c.cop!; if (p.job === 'chase' && p.joined && !c.wreck) { seen.add(p.tactic); if (p.tactic === 'block' && p.far > 5 && p.far < 14 && Math.abs(c.aside) < 1.5) front++; } if (p.job === 'block') { wall = Math.max(wall, traffic.cars.filter(o => o.cop!.job === 'block').length); } }
    most = Math.max(most, police.report.units); real = Math.max(real, traffic.cars.filter(c => c.slot >= 0).length);
    return police.state === 'busted';
  };
  run(20, 150 / 3.6, () => police.state === 'chase'); assert.equal(police.state, 'chase');
  police.time = 30; const end = run(45, 150 / 3.6, watch);
  t.diagnostic(`${[...seen].join(', ')}; at most ${most} after the player, ${real} real; ${(front / 100).toFixed(1)} s in front; ${wall} cars across the road; ${police.state} after ${end} s`);
  assert.ok(most >= 2 && most <= 4); assert.ok(front > 50, 'one gets in front'); assert.ok(seen.has('pit') && seen.has('Support is on its way')); assert.equal(wall, 2); assert.ok(real <= REAL);
});

test('out of sight for long enough, the player gets away', () => {
  const traffic = new Traffic(land, settled, 5), a = lane('Lakeside drive', 60); traffic.restart(a.x, a.y); traffic.setPolice(PATROLS);
  const cop = traffic.cars[0], q = lane('Lakeside drive', 72); Object.assign(cop, { px: q.x, py: q.y, hx: q.hx, hy: q.hy }); traffic.rejoin(cop);
  const go = (x: number, y: number, v: number, seconds: number) => { for (let k = 0; k < seconds * 100; k++) traffic.police.step(0.01, [{ x, y, vx: a.hx * v, vy: a.hy * v, hx: a.hx, hy: a.hy, shape: shapeOf('sedan'), player: true, id: 0 }]); };
  go(a.x, a.y, 40, 2); assert.equal(traffic.police.state, 'chase');
  const far = Array.from({ length: 50 }, (_, k) => lane('Highway', k * 100)).reduce((p, q) => { const d = (o: typeof p) => Math.min(...traffic.cars.map(c => Math.hypot(c.px - o.x, c.py - o.y))); return d(q) > d(p) ? q : p; }); // nobody near go(far.x, far.y, 30, 6); assert.equal(traffic.police.state, 'lost'); assert.ok(traffic.police.report.left > 5);
  go(far.x, far.y, 30, 20); assert.equal(traffic.police.state, 'away'); assert.ok(traffic.cars.every(c => c.cop!.job === 'patrol' || c.gone));
  go(far.x, far.y, 20, 5); assert.equal(traffic.police.state, 'calm');
});

test('a PIT turns the player round, with every car and with both kinds of handling', async t => {
  let spins = 0, all = 0; const row: string[] = [];
  for (const [vehicle, kmh, side] of [['sedan', 80, 1], ['sedan', 110, -1], ['suv', 110, 1], ['sports', 80, 1], ['sports', 150, -1], ['easy', 60, 1], ['easy', 80, -1]] as const) {
    const s = lane('Highway', 300), sim = await Sim.create(vehicle === 'easy' ? mine : carFor(vehicle), park, kmh, DT, false, { x: s.x, y: s.y, heading: Math.atan2(s.hy, s.hx) }, slotCars(), vehicle === 'easy' ? undefined : { vehicle, aids: 'all', manual: false });
    const traffic = new Traffic(land, settled, 1), police = traffic.police; traffic.restart(s.x, s.y); traffic.setPolice(1);
    const cop = traffic.cars[0], late: number[] = []; let i = 300, slide = 0, started = false;
    for (let k = 0; k < 800; k++) {
      const w = sim.of(0), l = Math.hypot(w.hx, w.hy), hx = w.hx / l, hy = w.hy / l, go = w.vx * hx + w.vy * hy;
      for (let q = 0; q < 60; q++) { const a = lane('Highway', i + 1); if ((a.x - w.x) * a.hx + (a.y - w.y) * a.hy < 0) i++; else break; }
      const a = lane('Highway', i + 3 + Math.round(go * 0.22)); late.push(Math.max(-1, Math.min(1, 3 * Math.atan2(hx * (a.y - w.y) - hy * (a.x - w.x), hx * (a.x - w.x) + hy * (a.y - w.y))))); // countersteers a moment late, like a person
      sim.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (kmh / 3.6 - go) * 0.4 + 0.15)), steer: late.length > (vehicle === 'easy' ? 12 : 30) ? late.shift()! : 0 });
      sim.step(20); traffic.step(0.01, sim);
      if (k === 3) { Object.assign(cop, { px: w.x - hx * 10 - hy * side * 2, py: w.y - hy * 10 + hx * side * 2, hx, hy, v: go }); police['start'](cop, 'x'); police.time = 6; Object.assign(cop.cop!, { tactic: 'pit', side, since: 0 }); }
      started ||= cop.cop!.ram > 0; if (started && Math.hypot(w.vx, w.vy) > 3) slide = Math.max(slide, Math.abs(Math.atan2(hx * w.vy - hy * w.vx, go)) * 57.3);
    }
    all++; if (slide > 60) spins++; row.push(`${vehicle} ${kmh}: ${slide.toFixed(0)}`);
  }
  t.diagnostic(`furthest sideways, degrees: ${row.join(', ')}`); assert.ok(spins >= all - (TRUCK ? 3 : 1), `${spins} of ${all} turned round`);
});

test('no police car loses its place: at every junction of the highway, and one with broken numbers is put back', () => {
  const traffic = new Traffic(land, settled, 3), a = lane('Highway', 10); traffic.restart(a.x, a.y); traffic.setPolice(PATROLS);
  const cop = traffic.cars[0], points = land.roads.find(r => r.name === 'Highway')!.points.length / 3;
  for (let i = 0; i < points; i++) { // where a side road ends, its last point is the nearest one: a way with a single point once froze the picture
    const q = lane('Highway', i); Object.assign(cop, { px: q.x, py: q.y, hx: q.hx, hy: q.hy, v: 30 }); traffic.police['cruise'](cop); traffic.pose(cop);
    assert.ok(cop.d.length > 2 && Number.isFinite(cop.px + cop.py + cop.hx + cop.hy), `point ${i}`);
  }
  traffic.rejoin(cop); cop.px = NaN; traffic.step(0.01); assert.ok(traffic.pack().every(Number.isFinite)); assert.equal(traffic.cars.length, PATROLS);
});
