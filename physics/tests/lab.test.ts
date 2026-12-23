// The full-width wall crash at 56 km/h against measurements of a real sedan: Toyota Camry, NHTSA test 8545, as printed in
// "Development & Validation of a Finite Element Model for the 2012 Toyota Camry" (CCSA, George Mason University), figures 7 to 10.
// Its forces are scaled to this lighter car.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const pick = (f: (p: number[]) => boolean) => car.nodes.flatMap((n, i) => (n.part === 'body' && f(n.pos) ? [i] : []));
const cabin = pick(p => p[2] < 0.6 && p[0] < 0.5 && p[0] > -1.1), firewall = pick(p => Math.abs(p[0] - 0.75) < 0.02 && p[2] < 0.9);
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
  assert.ok(Math.abs(r.crush - 0.65) < 0.06 && Math.abs(r.stopped - 71) < 10);
  assert.ok(r.peak > 33 && r.peak < 47 && r.rebound < 0.24);
  assert.ok(r.nose > 140 && r.nose < 320 && r.block > r.nose * 1.15, 'soft first, then harder when the engine meets the wall');
  assert.ok(r.jolt > r.peak * 1.2 && r.pushedIn < 0.06);
});

test('crush grows with speed', async t => {
  const r = []; for (const v of [25, 40, 56, 64, 90]) r.push((await lab(v)).crush);
  t.diagnostic(r.map(v => `${(v * 100).toFixed(0)} cm`).join(' < '));
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1] + 0.05);
});

test('the engine is pushed back and tears off its mounts in a very hard crash, not in a light one', async t => {
  const engineState = async (v: number) => { const s = await Sim.create(car, PRESETS.find(p => p.id === 'wall')!, v); s.step(4000); return [s.parts()[car.parts.findIndex(p => p.id === 'engine')], s.stats().engine]; };
  const [light, hard] = [await engineState(20), await engineState(120)];
  t.diagnostic(`20 km/h: state ${light[0]}, power ${(light[1] * 100).toFixed(0)}%; 120 km/h: state ${hard[0]}, power ${(hard[1] * 100).toFixed(0)}%`);
  assert.ok(light[0] === 0 && light[1] > 0.6 && hard[0] > 0 && hard[1] < 0.1);
});
