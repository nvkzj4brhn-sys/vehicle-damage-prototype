// Things must not pass through each other, stick together or be indestructible.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAB, KIND, TRUCK, WORK } from './which.ts';
import { FORMS } from '../../web/src/garage/forms.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const preset = (id: string) => PRESETS.find(p => p.id === id)!;
const pick = (f: (p: number[]) => boolean) => car.nodes.flatMap((n, i) => (n.part === 'body' && f(n.pos) ? [i] : []));
const rest = Float32Array.from(car.nodes.flatMap(n => n.pos));
const mean = (p: Float32Array, ids: number[]) => [0, 1, 2].map(k => ids.reduce((s, i) => s + p[i * 3 + k], 0) / ids.length);
const gap = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k]));
const at = (p: Float32Array, i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
// The places in the car these tests look at. A truck's cabin is its cab.
const cell = car.nodes.flatMap((n, i) => ((CAB ? n.part === 'cab' : n.part === 'body' && (KIND === 'bus' || n.zone === 'cabin')) ? [i] : [])), xs = cell.map(i => car.nodes[i].pos[0]), zs = cell.map(i => car.nodes[i].pos[2]);
const FIREWALL = FORMS[KIND]?.firewall ?? 0, HALF = FORMS[KIND]?.halfLength ?? { bus: 5.1, firetruck: 3.26 }[KIND as string] ?? 3.05, LOW = Math.min(...pick(() => true).map(i => car.nodes[i].pos[2])), ROOF = Math.max(...zs);
const near = (x: number) => xs.filter((_, k) => zs[k] < LOW + 0.1).reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)), BACK = KIND === 'sedan' || TRUCK ? -1.05 : near(FIREWALL - 1.8);
const [dash, rear] = KIND === 'bus' ? [cell.filter(i => car.nodes[i].pos[0] > 4.3 && car.nodes[i].pos[2] < 2), cell.filter(i => car.nodes[i].pos[0] < 2.2 && car.nodes[i].pos[0] > 1 && car.nodes[i].pos[2] < 2)] : TRUCK ? [cell.filter(i => car.nodes[i].pos[0] > 2.8 && car.nodes[i].pos[2] < 2), cell.filter(i => car.nodes[i].pos[0] < 1.1 && car.nodes[i].pos[2] < 2)]
  : [pick(p => Math.abs(p[0] - FIREWALL) < 0.02 && p[2] < LOW + 0.7), pick(p => Math.abs(p[0] - BACK) < 0.02 && p[2] < LOW + 0.7)];
/** Two places on the floor, to see where the pole is along the car. */
const aft = TRUCK ? pick(p => (KIND === 'bus' ? p[0] < -0.3 && p[0] > -1.4 : p[0] < -0.4 && p[0] > -1) && p[2] < 0.7) : rear, fore = pick(p => (TRUCK ? p[0] > 0 && p[2] < 0.7 && p[0] < 1 : p[2] < LOW + 0.1 && Math.abs(p[0]) < 0.6));
/** How far the front of the cabin has been pushed toward the rear seat, metres. */
const pushedIn = (p: Float32Array) => Math.max(...dash.map(i => gap(at(rest, i), mean(rest, rear)) - gap(at(p, i), mean(p, rear))));

for (const speed of [70, 100, 140]) test(`a pole stops the car at ${speed} km/h instead of passing through it`, async t => {
  const sim = await Sim.create(car, preset('pole'), speed), pole = preset('pole').poles[0];
  let deepest = 0;
  for (let i = 0; i < 40; i++) {
    sim.step(100);
    const p = sim.positions(), back = mean(p, aft), front = mean(p, fore), l = gap(front, back);
    const along = ((pole.x - back[0]) * (front[0] - back[0]) + (pole.y - back[1]) * (front[1] - back[1])) / l + mean(rest, aft)[0];
    deepest = Math.max(deepest, HALF - along);
  }
  t.diagnostic(`pole gets ${deepest.toFixed(2)} m into the ${(2 * HALF).toFixed(1)} m car`);
  assert.ok(deepest > 0.3 && deepest < (KIND === 'bus' ? 4.5 /* eleven tonnes behind it */ : 3));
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
  if (KIND === 'sedan') assert.ok(pushed[0] < 0.08 && pushed[1] > 0.08 && pushed[2] > 0.4); else /* nothing in front of a truck's cab folds first */ assert.ok(pushed[0] < (WORK ? 0.85 /* and these weigh half as much again */ : TRUCK ? 0.5 : 0.12) && pushed[1] > pushed[0] && pushed[2] > (KIND === 'proto' ? 0.12 /* a carbon cell */ : 0.25));
});

test('a rollover crushes the roof', async t => {
  const sim = await Sim.create(car, preset('roll'), preset('roll').speed), roof = KIND === 'sedan' ? pick(p => p[2] > 1.2) : cell.filter((_, k) => zs[k] > ROOF - 0.13), floor = CAB ? cell.filter((_, k) => zs[k] < 1.3) : pick(p => p[2] < LOW + 0.1);
  sim.step(8000);
  const p = sim.positions();
  const down = Math.max(...roof.map(i => { const j = floor.reduce((m, k) => (gap(at(rest, k), at(rest, i)) < gap(at(rest, m), at(rest, i)) ? k : m)); return gap(at(rest, i), at(rest, j)) - gap(at(p, i), at(p, j)); }));
  t.diagnostic(`roof down by up to ${(down * 100).toFixed(0)} cm`);
  assert.ok(down > (KIND === 'buggy' ? 0.02 /* a roll cage */ : KIND === 'proto' ? 0.05 : KIND === 'van' ? 0.03 : 0.1));
});

test('sheet metal stays bent', () => {
  const { k, yield: y } = car.materials.panel;
  assert.ok(y / k / 0.35 < (KIND === 'proto' ? 0.025 : 0.012), 'a panel beam springs back by about 1% of its length at most');
});

test('panels stop shaking soon after a crash, and the hood keeps its hinges at 56 km/h', async t => {
  for (const id of ['wall', 'offset']) {
    const sim = await Sim.create(car, preset(id), KIND === 'buggy' ? 50 /* above that its thin plastic nose tears off */ : 56);
    sim.step(4000); // about 1.8 s after the hit: by then a hood that flew open has fallen back
    const a = sim.positions(); sim.step(20); const b = sim.positions();
    let worst = 0;
    for (const part of ['hood', 'trunk', 'doorFL', 'doorFR', 'doorRL', 'doorRR'].filter(id => car.parts.some(p => p.id === id) && !(KIND === 'van' && id === 'hood'))) { // the van's hood starts ahead of the firewall, where everything folds: it comes off
      const ids = car.nodes.flatMap((n, i) => (n.part === part ? [i] : []));
      let sum = 0, n = 0; // how fast the distances within the panel change
      for (const i of ids) for (const j of ids) if (i < j) { sum += ((gap(at(b, i), at(b, j)) - gap(at(a, i), at(a, j))) / (20 * DT)) ** 2; n++; }
      worst = Math.max(worst, Math.sqrt(sum / n));
    }
    if (TRUCK) { t.diagnostic(`${id}: shaking ${(worst * 100).toFixed(1)} cm/s`); assert.ok(worst < 0.03); continue; }
    const edge = Math.min(...car.nodes.filter(n => n.part === 'hood').map(n => n.pos[0]));
    const hinge = car.nodes.flatMap((n, i) => (n.part === 'hood' && n.pos[0] < edge + 0.05 ? [i] : [])), cowl = pick(p => Math.abs(p[0] - FIREWALL) < 0.2 && p[2] > LOW + 0.5 && p[2] < LOW + 0.85);
    const open = gap(mean(b, hinge), mean(b, cowl)) - gap(mean(rest, hinge), mean(rest, cowl));
    t.diagnostic(`${id}: shaking ${(worst * 100).toFixed(1)} cm/s, hood ${(open * 100).toFixed(0)} cm from its hinges`);
    assert.ok(worst < 0.03 && (KIND === 'van' || Math.abs(open) < 0.25));
  }
});
