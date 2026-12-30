// The full-width wall crash at 56 km/h against measurements of a real sedan: Toyota Camry, NHTSA test 8545, as printed in
// "Development & Validation of a Finite Element Model for the 2012 Toyota Camry" (CCSA, George Mason University), figures 7 to 10.
// Its forces are scaled to this lighter car. The other vehicles have no such measurement: for them the results only have to be plausible.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { KIND, TRUCK, WORK } from './which.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const pick = (f: (p: number[]) => boolean) => car.nodes.flatMap((n, i) => (n.part === 'body' && f(n.pos) ? [i] : []));
const rail = (p: number[]) => !TRUCK || Math.abs(p[1]) < 0.5; // of a truck its frame counts, not the thin panels and tanks on it
const cabin = pick(p => p[2] < (TRUCK ? 0.7 : 0.6) && rail(p) && p[0] < 0.5 && p[0] > -1.1), wallX = KIND === 'sedan' ? 0.75 : Math.max(...car.nodes.filter(n => n.part === 'body' && n.zone === 'cabin' && n.pos[2] < 0.9).map(n => n.pos[0])), firewall = pick(p => Math.abs(p[0] - wallX) < 0.02 && p[2] < 0.9);
const engine = car.engine.map(e => car.nodes.findIndex(n => n.id === e)), all = car.nodes.map((_, i) => i), mass = car.nodes.reduce((s, n) => s + n.mass, 0);

async function lab(speed: number) {
  const sim = await Sim.create(car, PRESETS.find(p => p.id === 'wall')!, speed), h = 2 * DT;
  while (!sim.of(0).touched) sim.step(1);
  const x: Record<'cabin' | 'firewall' | 'engine' | 'whole', number[]> = { cabin: [], firewall: [], engine: [], whole: [] };
  for (let i = 0; i < 150; i++) { // 150 ms
    const p = sim.positions(), mean = (l: number[], w = (_: number) => 1) => l.reduce((s, n) => s + w(n) * p[n * 3], 0) / l.reduce((s, n) => s + w(n), 0);
    x.cabin.push(mean(cabin)); x.firewall.push(mean(firewall)); x.engine.push(mean(engine)); x.whole.push(mean(all, n => car.nodes[n].mass));
    sim.step(2);
  }
  const speedAt = (a: number[], i: number, w = 3) => (a[i + w] - a[i - w]) / (2 * w * h);
  const slowing = (a: number[], i: number) => (i < 8 || i > a.length - 9 ? 0 : Math.abs(speedAt(a, i + 4) - speedAt(a, i - 4)) / (8 * h));
  const crushed = x.cabin.map(v => Math.abs(v - x.cabin[0])), most = Math.max(...crushed), end = crushed.indexOf(most), last = x.cabin.length - 1;
  const force = (from: number, to: number) => { const f = crushed.flatMap((c, i) => (i <= end && c >= from && c < to ? [slowing(x.whole, i) * mass / 1000] : [])); return f.reduce((s, v) => s + v, 0) / f.length; };
  return {
    crush: most, stopped: end * h * 1000, peak: Math.max(...x.cabin.map((_, i) => slowing(x.cabin, i))) / 9.81, jolt: Math.max(...x.engine.map((_, i) => slowing(x.engine, i))) / 9.81,
    rebound: Math.abs(speedAt(x.cabin, last - 10, 6)) / (speed / 3.6), pushedIn: Math.abs(x.firewall[last] - x.firewall[0] - x.cabin[last] + x.cabin[0]), nose: force(0.1, 0.3), block: force(0.35, 0.55),
  };
}

test('a 56 km/h wall crash follows the measured one', async t => {
  const r = await lab(56);
  t.diagnostic(`crush ${(r.crush * 100).toFixed(0)} cm (real 65), stopped after ${r.stopped.toFixed(0)} ms (71), at most ${r.peak.toFixed(0)} g (40), engine ${r.jolt.toFixed(0)} g (175), rebound ${(r.rebound * 100).toFixed(0)}% (11), nose ${r.nose.toFixed(0)} kN (200), engine against the wall ${r.block.toFixed(0)} kN (530)`);
  if (WORK) return assert.ok(r.crush > 0.5 && r.crush < 1 && r.peak > 18 && r.peak < 50 && r.rebound < 0.35); // the heavier, the more slowly it comes to a stop
  if (KIND !== 'sedan') return assert.ok(r.crush > 0.5 && r.crush < 0.95 && r.peak > 25 && r.peak < 50 && r.rebound < 0.35);
  assert.ok(Math.abs(r.crush - 0.65) < 0.06 && Math.abs(r.stopped - 71) < 10);
  assert.ok(r.peak > 33 && r.peak < 47 && r.rebound < 0.24);
  assert.ok(r.nose > 140 && r.nose < 320 && r.block > r.nose * 1.15, 'soft first, then harder when the engine meets the wall');
  assert.ok(r.jolt > r.peak * 1.2 && r.pushedIn < 0.06);
});

test('crushed metal does not throw the car back like rubber', async t => {
  const r: number[] = []; for (const v of [25, 40, 50, 64, 90]) r.push((await lab(v)).rebound);
  t.diagnostic(`bounces back at ${r.map(v => `${(v * 100).toFixed(0)}%`).join(', ')} of its speed at 25, 40, 50, 64 and 90 km/h`);
  const more = KIND === 'sedan' ? 1 : TRUCK ? 1.8 : KIND === 'towtruck' ? 1.5 : 1.25;
  assert.ok([0.4, 0.3, 0.25, 0.2, 0.22].every((most, i) => r[i] < most * more));
});

test('crush grows with speed', async t => {
  const r = []; for (const v of [25, 40, 56, 64, 90]) r.push((await lab(v)).crush);
  t.diagnostic(r.map(v => `${(v * 100).toFixed(0)} cm`).join(' < '));
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1] + 0.05);
});

test('the engine is pushed back and tears off its mounts in a very hard crash, not in a light one', async t => {
  const engineState = async (v: number) => { const s = await Sim.create(car, PRESETS.find(p => p.id === (KIND === 'bus' ? 'rear' /* that is where its engine is */ : 'wall'))!, v); s.step(4000); return [s.parts()[car.parts.findIndex(p => p.id === 'engine')], s.stats().engine]; };
  const [light, hard] = [await engineState(20), await engineState(120)];
  t.diagnostic(`20 km/h: state ${light[0]}, power ${(light[1] * 100).toFixed(0)}%; 120 km/h: state ${hard[0]}, power ${(hard[1] * 100).toFixed(0)}%`);
  assert.ok(light[0] === 0 && light[1] > 0.6 && hard[0] > 0 && hard[1] < (KIND === 'bus' ? 0.6 : 0.1));
});

test('the engine never passes through the car, however fast it hits', { skip: ['proto', 'buggy', 'bus'].includes(KIND) && 'its engine is behind the seats' }, async t => {
  const engine = car.engine.map(e => car.nodes.findIndex(n => n.id === e)), seat = pick(p => p[2] < 0.6 && rail(p) && p[0] < -0.8 && p[0] > -1.7), tail = pick(p => p[2] < 0.6 && rail(p) && p[0] < -1.7);
  const mean = (p: Float32Array, l: number[]) => [0, 1, 2].map(k => l.reduce((s, i) => s + p[i * 3 + k], 0) / l.length);
  for (const [id, speed] of [['wall', 90], ['wall', 120], ['wall', 160], ['wall', 200], ['pole', 120], ['offset', 120], ['overlap', 120], ['angled', 120], ['headon', 120]] as const) {
    const s = await Sim.create(car, PRESETS.find(p => p.id === id)!, speed);
    let engineAt = 9, wallAt = 9; // how far ahead of the rear seats the engine and the firewall get to at worst
    for (let i = 0; i < 80; i++) {
      s.step(50);
      const p = s.positions(), a = mean(p, seat), b = mean(p, tail), d = a.map((v, k) => v - b[k]), l = Math.hypot(...d);
      const ahead = (l: number[], len: number) => mean(p, l).reduce((sum, v, k) => sum + (v - a[k]) * d[k] / len, 0);
      engineAt = Math.min(engineAt, ahead(engine, l)); wallAt = Math.min(wallAt, ahead(firewall, l));
    }
    t.diagnostic(`${id} ${speed}: engine ${engineAt.toFixed(2)} m, firewall ${wallAt.toFixed(2)} m ahead of the rear seats`);
    assert.ok((TRUCK || engineAt > wallAt - (KIND === 'van' ? 0.22 : KIND === 'towtruck' ? 0.25 : 0.15)) && engineAt > 0.2, `${id} at ${speed}`);
  }
});

test('the impact forces fit the crash', async t => {
  const hit = async (id: string, kmh: number) => { const s = await Sim.create(car, PRESETS.find(p => p.id === id)!, kmh); s.step(KIND === 'firetruck' && id === 'rear' ? 1000 /* later it rolls against the wall a second time */ : 3000); return { f: s.impacts(), s: s.stats() }; };
  const { f, s } = await hit('wall', 56), g = f[13] / f[17] / 9.81;
  t.diagnostic(`wall: ${(f[13] / 1000).toFixed(0)} kN, ${g.toFixed(1)} g, ${(f[16] * 3.6).toFixed(0)} km/h in ${((f[15] - f[14]) * 1000).toFixed(0)} ms; sides ${[...f.slice(6, 12)].map(v => (v / 1000).toFixed(0)).join(' ')}`);
  assert.equal(f[30], 1); assert.ok(Math.abs(g - s.peakG) < 1.5, `${s.peakG}`); assert.ok(f[16] * 3.6 > 54 && f[16] * 3.6 < 85 && (KIND === 'pickup' || KIND === 'van' || KIND === 'towtruck' /* its torn off engine stays between the car and the wall */ || f[15] - f[14] < 0.3));
  assert.ok(f[6] > 0.9 * f[13] && f[7] < 0.2 * f[13], 'from the front'); assert.ok(f[24] < -0.9 * f[13], 'pushed back');
  const rear = (await hit('rear', 50)).f; assert.ok(rear[7] > 0.8 * rear[13] && rear[6] < 0.3 * rear[13], 'from the rear');
  const still = await Sim.create(car, { ...PRESETS.find(p => p.drive && !p.park)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 50); still.step(4000); assert.equal(still.impacts()[30], 0, 'driving is no impact');
});

test('everything behind the cab of the truck gives way', { skip: KIND !== 'truck' && 'only the truck' }, async t => {
  // How much the distances between nearby points of the same area change at most, in cm.
  const areas = { tail: (p: number[]) => p[0] < -2.3, guards: (p: number[]) => p[0] < -1.2 && p[0] > -2.5 && Math.abs(p[1]) > 0.6, tanks: (p: number[]) => p[0] > -1 && p[0] < 0.8 && p[1] < -0.55 };
  const bent = (p: Float32Array, at: number) => Object.fromEntries(Object.entries(areas).map(([k, f]) => {
    const l = pick(f), gap = (a: number, b: number, q: (i: number) => number) => Math.hypot(q(a * 3) - q(b * 3), q(a * 3 + 1) - q(b * 3 + 1), q(a * 3 + 2) - q(b * 3 + 2)), rest = car.nodes.flatMap(n => n.pos); let most = 0;
    for (const a of l) for (const b of l) if (b > a) { const r = gap(a, b, i => rest[i]); if (r < 1) most = Math.max(most, Math.abs(gap(a, b, i => p[at * 3 + i]) - r)); }
    return [k, most * 100];
  }));
  const say = (what: string, b: Record<string, number>) => t.diagnostic(`${what}: ${Object.entries(b).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')} cm`);
  const into = async (id: string, kmh: number, off?: number) => { const p = PRESETS.find(p => p.id === id)!, s = await Sim.create(car, off === undefined ? p : { ...p, poles: [{ x: 0.15, y: off, radius: 0.15 }] }, kmh); s.step(3000); const b = bent(s.positions(), 0); say(`${id} ${kmh}${off === undefined ? '' : ` at ${off}`}`, b); return b; };
  const sedan: CarFile = JSON.parse(readFileSync(new URL('../../cars/sedan.json', import.meta.url), 'utf8')), h = await Sim.create(sedan, PRESETS.find(p => p.id === 'rearend')!, 60, undefined, false, undefined, undefined, undefined, [car]);
  h.step(3000); const hit = bent(h.positions(), sedan.nodes.length); say('hit from behind by a car at 60', hit); assert.ok(hit.tail > 6);
  const back = await into('rear', 56); assert.ok(back.tail > 15 && back.guards > 8);
  const tank = await into('side', 30, -0.1); assert.ok(tank.tanks > 20 && tank.tail < 5, 'and only where it is hit');
  const wheel = await into('side', 42, -2.6); assert.ok(wheel.tail > 15);
  const front = await into('wall', 56); assert.ok(front.tail < 3 && front.tanks < 3);
});
