// A police chase through streets with parked cars on both sides: nobody appears in one, drives through one or runs into them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fits } from '../../web/src/cityways.ts';
import { fleet, slotCars } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup } from '../../web/src/sim.ts';
import { settle, Traffic, type Driver } from '../../web/src/traffic.ts';
import { KIND } from './which.ts';

const skip = KIND !== 'sedan' && 'one car is enough', preset = PRESETS.find(p => p.city)!;
const settled = skip ? [] : await settle((c, vehicle) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, trafficSetup(vehicle)));
/** Round some blocks, `right` m right of the middle of the streets, the corners rounded: x, y and the speed there. */
function round(right: number) {
  const W = [[-520, -280], [520, -280], [520, 90], [-150, 90], [-150, -90], [-520, -90]], n = W.length, R = 9, out: number[][] = [];
  const P = W.map((w, i) => { const a = W[(i + n - 1) % n], b = W[(i + 1) % n], u = [Math.sign(w[0] - a[0]), Math.sign(w[1] - a[1])], v = [Math.sign(b[0] - w[0]), Math.sign(b[1] - w[1])]; return { x: w[0] + (u[1] + v[1]) * right, y: w[1] - (u[0] + v[0]) * right, u, v }; });
  P.forEach((q, i) => {
    for (let k = 0; k <= 8; k++) { const t = k / 8, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; out.push([a * (q.x - q.u[0] * R) + b * q.x + c * (q.x + q.v[0] * R), a * (q.y - q.u[1] * R) + b * q.y + c * (q.y + q.v[1] * R), 8.5]); }
    const o = P[(i + 1) % n], long = Math.hypot(o.x - q.x, o.y - q.y) - 2 * R; for (let s = 2; s < long - 1; s += 2) out.push([q.x + q.v[0] * (R + s), q.y + q.v[1] * (R + s), 99]);
  }); return out;
}

for (const [seed, kmh, right] of [[1, 70, 1.7], [8, 75, 0]]) test(`a chase at ${kmh} km/h between parked cars, ${right} m right of the middle`, { skip }, async t => {
  await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(2)!, way = round(right), n = way.length; let i = 60 + seed * 37 % 200; const [x, y] = way[i], heading = Math.atan2(way[i + 1][1] - y, way[i + 1][0] - x);
  const sim = await Sim.create(carOf('sedan', 'basic'), { ...preset, other: undefined }, kmh, DT, false, { x, y, heading }, slotCars(), { vehicle: 'sedan', aids: 'all', manual: false }), traffic = new Traffic(land, settled, seed); traffic.restart(x, y); traffic.setCount(0); traffic.setPolice(5);
  const cop = traffic.cars.find(c => c.cop)!, police = traffic.police as unknown as { state: string; time: number; still: number; wait: number; start(c: Driver, why: string): void }, parking = traffic.ways!.parking, shape = fleet()[0].shape; Object.assign(cop, { px: way[i - 14][0], py: way[i - 14][1], pz: sim.heightOf(0) - 0.3, hx: Math.cos(heading), hy: Math.sin(heading), v: 15 }); traffic.rejoin(cop);
  let inside = 0, near = 0, blocks = 0, hit = 0; const seen = new Set<object>(), pushed = new Set<number>();
  for (let k = 0; k < 2000; k++) {
    const w = sim.of(0), l = Math.hypot(w.hx, w.hy), hx = w.hx / l, hy = w.hy / l, go = w.vx * hx + w.vy * hy; for (let q = 0; q < 40; q++) { const a = way[(i + 1) % n], b = way[(i + 2) % n]; if ((a[0] - w.x) * (b[0] - a[0]) + (a[1] - w.y) * (b[1] - a[1]) >= 0) break; i = (i + 1) % n; }
    let most = kmh / 3.6; for (let q = 0; q < 50; q++) most = Math.min(most, Math.sqrt(way[(i + q) % n][2] ** 2 + 10 * Math.max(0, q * 2 - 3))); const a = way[(i + 3 + Math.round(Math.max(0, go) * 0.22)) % n], dx = a[0] - w.x, dy = a[1] - w.y;
    sim.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (most - go) * 0.4 + 0.15)), brake: go > most + 1 ? Math.min(1, Math.max(0.1, (go - most) * 0.3)) : 0, steer: Math.max(-1, Math.min(1, 3.5 * Math.atan2(hx * dy - hy * dx, hx * dx + hy * dy))) });
    if (police.state === 'calm' && k > 100) police.start(cop, 'test'); police.time = Math.max(police.time, 40); police.still = 0; police.wait = Math.min(police.wait, 2); // as serious as it gets, and no end to it
    sim.step(20); traffic.ways!.time += 0.01; traffic.step(0.01, sim); const those = traffic.cars.filter(c => c.cop && c.cop.job !== 'patrol'); near += +those.some(c => Math.hypot(c.px - w.x, c.py - w.y) < 25);
    for (const c of those) { if (!seen.has(c)) { seen.add(c); blocks += +(c.cop!.job === 'block'); } if (!fits(c.px, c.py, c.hx, c.hy, shape, parking.near(c.px, c.py, 9, q => fleet()[q].shape), -0.08)) inside++; }
    for (const c of traffic.parked) if (c.pushed && !pushed.has(c.stall)) { pushed.add(c.stall); const by = Math.min(...those.map(o => Math.hypot(o.px - c.px, o.py - c.py))); if (by < 6.5 && by < Math.hypot(w.x - c.px, w.y - c.py)) hit++; }
  }
  t.diagnostic(`${seen.size} police cars, ${blocks} of them in a road block; within 25 m for ${(near / 100).toFixed(0)} of 20 s; in a parked car for ${(inside / 100).toFixed(2)} s, ran into ${hit}`);
  assert.ok(seen.size >= 4 && blocks >= 2 && near > 300, 'it is a chase'); assert.ok(inside <= 5); assert.ok(hit <= 1);
});
