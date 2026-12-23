// Things must not pass through each other, stick together or be indestructible.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const preset = (id: string) => PRESETS.find(p => p.id === id)!;
const pick = (f: (p: number[]) => boolean) => car.nodes.flatMap((n, i) => (n.part === 'body' && f(n.pos) ? [i] : []));
const rest = Float32Array.from(car.nodes.flatMap(n => n.pos));
const mean = (p: Float32Array, ids: number[]) => [0, 1, 2].map(k => ids.reduce((s, i) => s + p[i * 3 + k], 0) / ids.length);
const gap = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k]));
const at = (p: Float32Array, i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const dash = pick(p => Math.abs(p[0] - 0.75) < 0.02 && p[2] < 0.9), rear = pick(p => Math.abs(p[0] + 1.05) < 0.02 && p[2] < 0.9);
/** How far the front of the cabin has been pushed toward the rear seat, metres. */
const pushedIn = (p: Float32Array) => Math.max(...dash.map(i => gap(at(rest, i), mean(rest, rear)) - gap(at(p, i), mean(p, rear))));

for (const speed of [70, 100, 140]) test(`a pole stops the car at ${speed} km/h instead of passing through it`, async t => {
  const sim = await Sim.create(car, preset('pole'), speed), pole = preset('pole').poles[0];
  let deepest = 0;
  for (let i = 0; i < 40; i++) {
    sim.step(100);
    const p = sim.positions(), back = mean(p, rear), front = mean(p, pick(q => q[2] < 0.3 && Math.abs(q[0]) < 0.6)), l = gap(front, back);
    const along = ((pole.x - back[0]) * (front[0] - back[0]) + (pole.y - back[1]) * (front[1] - back[1])) / l - 1.05;
    deepest = Math.max(deepest, 2.2 - along);
  }
  t.diagnostic(`pole gets ${deepest.toFixed(2)} m into the 4.4 m car`);
  assert.ok(deepest > 0.3 && deepest < 3);
});

for (const id of ['headon', 'rearend', 'tbone']) for (const speed of id === 'headon' ? [50, 60, 75, 90, 105, 120] : [50, 90]) test(`${id} at ${speed} km/h: the cars come apart again without tearing`, async t => {
  const sim = await Sim.create(car, preset(id), speed, DT, true) as any;
  sim.step(1600);
  const broken = sim.stats().brokenBeams;
  sim.p._sim_velocity(0, -3, 0, 0); sim.p._sim_velocity(1, 3, 0, 0); // pull them apart on ice
  sim.step(1200);
  const s = sim.stats(), apart = s.px / 1400 - 2 * s.vx;
  t.diagnostic(`pulled at 6 m/s, still ${apart.toFixed(1)} m/s after 0.6 s, ${s.brokenBeams - broken} more beams broken`);
  assert.ok(apart > 5 && s.brokenBeams - broken < 5);
});

test('the cabin holds at 56 km/h and gives way at high speed', async t => {
  const pushed = [];
  for (const speed of [56, 90, 130]) { const sim = await Sim.create(car, preset('wall'), speed); sim.step(3000); pushed.push(pushedIn(sim.positions())); }
  t.diagnostic(pushed.map(v => `${(v * 100).toFixed(0)} cm`).join(', '));
  assert.ok(pushed[0] < 0.08 && pushed[1] > 0.08 && pushed[2] > 0.4);
});

test('a rollover crushes the roof', async t => {
  const sim = await Sim.create(car, preset('roll'), preset('roll').speed), roof = pick(p => p[2] > 1.2), floor = pick(p => p[2] < 0.3);
  sim.step(8000);
  const p = sim.positions();
  const down = Math.max(...roof.map(i => { const j = floor.reduce((m, k) => (gap(at(rest, k), at(rest, i)) < gap(at(rest, m), at(rest, i)) ? k : m)); return gap(at(rest, i), at(rest, j)) - gap(at(p, i), at(p, j)); }));
  t.diagnostic(`roof down by up to ${(down * 100).toFixed(0)} cm`);
  assert.ok(down > 0.1);
});

test('sheet metal stays bent', () => {
  const { k, yield: y } = car.materials.panel;
  assert.ok(y / k / 0.35 < 0.012, 'a panel beam springs back by about 1% of its length at most');
});

test('panels stop shaking soon after a crash, and the hood keeps its hinges at 56 km/h', async t => {
  for (const id of ['wall', 'offset']) {
    const sim = await Sim.create(car, preset(id), 56);
    sim.step(4000); // about 1.8 s after the hit: by then a hood that flew open has fallen back
    const a = sim.positions(); sim.step(20); const b = sim.positions();
    let worst = 0;
    for (const part of ['hood', 'trunk', 'doorFL', 'doorFR', 'doorRL', 'doorRR']) {
      const ids = car.nodes.flatMap((n, i) => (n.part === part ? [i] : []));
      let sum = 0, n = 0; // how fast the distances within the panel change
      for (const i of ids) for (const j of ids) if (i < j) { sum += ((gap(at(b, i), at(b, j)) - gap(at(a, i), at(a, j))) / (20 * DT)) ** 2; n++; }
      worst = Math.max(worst, Math.sqrt(sum / n));
    }
    const hinge = car.nodes.flatMap((n, i) => (n.part === 'hood' && n.pos[0] < 0.95 ? [i] : [])), cowl = pick(p => Math.abs(p[0] - 0.75) < 0.2 && p[2] > 0.7 && p[2] < 1.05);
    const open = gap(mean(b, hinge), mean(b, cowl)) - gap(mean(rest, hinge), mean(rest, cowl));
    t.diagnostic(`${id}: shaking ${(worst * 100).toFixed(1)} cm/s, hood ${(open * 100).toFixed(0)} cm from its hinges`);
    assert.ok(worst < 0.03 && Math.abs(open) < 0.25);
  }
});
