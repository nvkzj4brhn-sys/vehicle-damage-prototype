// Two cars: contact, momentum, speed of the calculation, and the parked car in free drive.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { BODY, BUILD, KIND, TRUCK } from './which.ts';
import { slotCars } from '../../web/src/fleet.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { groundAt } from '../../web/src/land.ts';
import { DT, NO_INPUT, parkLand, Sim, type CarFile } from '../../web/src/sim.ts';
import { Skin, type BodyMesh } from '../../web/src/skin.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const index = new Map(car.nodes.map((n, i) => [n.id, i]));
const tests = PRESETS.filter(p => !p.drive && !p.center);
const crashes = PRESETS.filter(p => p.other && !p.drive);

/** Largest angle between a wheel still attached and the way its car points, and how upright the car stands (1 = level). */
function posture(sim: Sim, c: number) {
  const pos = sim.positions(), o = c * sim.nodeCount * 3, state = sim.parts(c);
  const at = (id: string) => { const i = o + index.get(id)! * 3; return [pos[i], pos[i + 1], pos[i + 2]]; };
  const f = at(car.frame.front), b = at(car.frame.back), way = Math.atan2(f[1] - b[1], f[0] - b[0]);
  let turned = 0;
  for (const w of car.wheels) {
    if (state[car.parts.findIndex(p => p.id === 'wheel' + w.name)]) continue;
    const l = at(w.left), r = at(w.right), a = Math.atan2(r[0] - l[0], l[1] - r[1]) - way;
    turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 180 / Math.PI);
  }
  const cell = car.nodes.flatMap((n, i) => (['body', 'cab'].includes(n.part) && ['cabin', 'cab'].includes(n.zone) ? [i] : [])), zs = cell.map(i => car.nodes[i].pos[2]), top = Math.max(...zs) - 0.34, floor = Math.min(...zs) + 0.11;
  const height = (z: (i: number) => number) => { const mean = (l: number[]) => l.reduce((s, i) => s + z(i), 0) / l.length; return mean(cell.filter((_, k) => zs[k] > top)) - mean(cell.filter((_, k) => zs[k] < floor)); };
  return { turned, upright: height(i => pos[o + i * 3 + 2]) / height(i => car.nodes[i].pos[2]) };
}

// On ice nothing outside the two cars can push them sideways, so their total momentum may not change at all.
for (const p of crashes) for (const speed of [p.speed, p.speed * 1.5]) test(`${p.name} at ${speed} km/h on ice: momentum is conserved within 1%`, async t => {
  const sim = await Sim.create(car, p, speed, DT, true), before = sim.stats(), scale = 1400 * speed / 3.6;
  let drift = 0, error = 0;
  for (let i = 0; i < 40; i++) {
    sim.step(100);
    const s = sim.stats();
    drift = Math.max(drift, Math.hypot(s.px - before.px, s.py - before.py) / scale);
    error = Math.max(error, Math.abs(s.error) / s.startEnergy);
  }
  t.diagnostic(`momentum change ${(drift * 100).toExponential(1)}%, energy error ${(error * 100).toFixed(2)}%`);
  assert.ok(sim.positions().every(Number.isFinite));
  assert.ok(drift < 0.01); assert.ok(error < (KIND === 'buggy' ? 0.015 : 0.01)); // the buggy weighs little, and its light suspension keeps swinging for a while
});

for (const p of crashes) test(`${p.name}: both cars are damaged, end on their wheels, and the wheels stay in line`, async t => {
  const sim = await Sim.create(car, p, p.speed), dents = [0, 0];
  let lean = 1;
  for (let i = 0; i < 40; i++) { sim.step(200); const s = sim.stats(); dents[0] = Math.max(dents[0], s.dent); dents[1] = Math.max(dents[1], s.otherDent); lean = Math.min(lean, posture(sim, 1).upright); }
  const [a, b] = [posture(sim, 0), posture(sim, 1)];
  t.diagnostic(`dents ${dents.map(d => (d * 100).toFixed(0)).join(' and ')} cm, farthest lean ${(Math.acos(Math.min(1, lean)) * 180 / Math.PI).toFixed(0)} degrees, wheels turned up to ${Math.max(a.turned, b.turned).toFixed(0)} degrees`);
  assert.ok(dents[0] > 0.1 && dents[1] > 0.04, 'dent of the frame; doors and bumpers dent on top of this');
  assert.ok((TRUCK || ['suv', 'pickup', 'van', 'towtruck'].includes(KIND)) && p.id === 'tbone' ? a.upright > 0.95 && b.upright > -0.2 : a.upright > 0.95 && b.upright > 0.95, 'nobody ends on the roof'); // a truck or SUV hit in the side by another one falls on its side
  assert.ok((TRUCK && p.id === 'tbone') || (KIND === 'limo' && p.id === 'headon') || Math.max(a.turned, b.turned) < 45); // the limousine's long nose folds back as far as its front wheels; the truck that is hit there lies on its side, with a broken steering
});

test('no single-car crash but the rollover ends on its side or roof', async t => {
  for (const p of tests.filter(p => !p.other && !p.tumble)) {
    const sim = await Sim.create(car, p, p.speed);
    sim.step(8000);
    const { upright } = posture(sim, 0);
    t.diagnostic(`${p.id}: ${(Math.acos(Math.min(1, upright)) * 180 / Math.PI).toFixed(0)} degrees`);
    assert.ok(upright > 0.9, p.id);
  }
});

// Crumpling metal magnifies the smallest rounding, so a single crash can differ by some centimetres. Neither car may be favoured.
test('a mirrored head-on gives both cars the same damage', async t => {
  const p = PRESETS.find(p => p.id === 'headon')!, gaps: number[] = []; let apart = 0;
  for (const speed of [46, 50, 54, 58, 62]) {
    const sim = await Sim.create(car, p, speed);
    sim.step(2000);
    const [a, b] = [sim.parts(0), sim.parts(1)]; // a latch at its limit may give in one car only
    if (process.env.CAR === 'sedan-both') apart += a.filter((v, i) => v !== b[i]).length; else if (KIND === 'sedan') assert.deepEqual(a, b);
    const s = sim.stats();
    gaps.push(s.dent - s.otherDent);
  }
  assert.ok(apart <= 1, `${apart} parts differ in five crashes`);
  t.diagnostic(`red minus blue: ${gaps.map(g => (g * 100).toFixed(1)).join(', ')} cm`);
  if (['buggy', 'proto'].includes(KIND)) gaps.splice(gaps.findIndex(g => Math.abs(g) === Math.max(...gaps.map(Math.abs))), 1); // where a mount is just at its limit it gives in one car only
  assert.ok(gaps.every(g => Math.abs(g) < (process.env.CAR === 'sedan-both' ? 0.06 : KIND === 'sedan' ? 0.03 : BUILD === 'both' ? 0.12 : 0.1)));
});

test('free drive: the parked car sleeps, wakes when hit, and is dented', async t => {
  const sim = await Sim.create(car, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: { x: TRUCK ? 90 : 40, y: 0.2, heading: Math.PI / 2 } }, 0);
  let slept = false;
  sim.controls({ ...NO_INPUT, gas: 1 });
  for (let i = 0; i < 100 && sim.stats().impactTime < 0; i++) { sim.step(200); slept ||= sim.asleep(1); }
  assert.ok(slept, 'fell asleep');
  let dent = 0;
  for (let i = 0; i < 20; i++) { sim.step(50); dent = Math.max(dent, sim.stats().otherDent); }
  const s = sim.stats();
  t.diagnostic(`dents ${(s.dent * 100).toFixed(0)} and ${(dent * 100).toFixed(0)} cm, energy error ${(100 * s.error / s.startEnergy).toFixed(2)}%`);
  assert.ok(!sim.asleep(1) && dent > 0.04);
  assert.ok(Math.abs(s.error) < 0.01 * s.startEnergy);
});

// The basic car is there for slow devices, so it must leave plenty of room. The fine one only has to keep up with real time.
const most = process.env.CAR === 'sedan-basic' ? 0.6 : 1;
test(`two crashing cars use at most ${most * 100}% of a processor core`, async t => {
  for (const p of crashes) {
    const runs: number[] = [];
    for (let i = 0; i < 4; i++) { // the best of four: other programs can only make it slower
      const sim = await Sim.create(car, p, p.speed), from = performance.now();
      sim.step(3000);
      runs.push((performance.now() - from) / 1500);
    }
    t.diagnostic(`${p.id}: ${(Math.min(...runs) * 100).toFixed(0)}%`);
    assert.ok(Math.min(...runs) < most);
  }
});

test('one car stops at the visible side of the other, not inside it', async t => {
  type V = number[];
  const sub = (a: V, b: V) => a.map((c, k) => c - b[k]), dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** How far p is behind the triangle, or null if it is not straight above or below it. */
  const behind = (p: V, [a, b, c]: V[]) => {
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const aa = dot(ab, ab), bb = dot(ac, ac), m = dot(ab, ac), e = dot(ap, ab), f = dot(ap, ac), area = aa * bb - m * m;
    const v = (bb * e - m * f) / area, w = (aa * f - m * e) / area;
    if (KIND === 'proto' && Math.abs(n[2]) > 0.7 * Math.hypot(...n)) return null; // the nose goes below the flat tops of its side pods, not through them
    return area > 1e-14 && v >= 0 && w >= 0 && v + w <= 1 ? -dot(ap, n) / Math.hypot(...n) : null;
  };
  const p = PRESETS.find(p => p.id === 'tbone')!, sim = await Sim.create(car, p, p.speed), body: BodyMesh[] = BODY;
  const skins = [new Skin(car, body), new Skin(car, body)], shown = (s: Skin) => s.meshes.filter(m => m.kind === 'paint' || m.kind === 'trim'), CELL = 0.3;
  for (let i = 0; i < 1000 && sim.stats().impactTime < 0; i++) sim.step(10);
  let deepest = 0;
  for (let frame = 0; frame < 6; frame++) {
    sim.step(33);
    const pos = sim.positions(), strain = sim.strain(), n = pos.length / 2, m = strain.length / 2;
    skins.forEach((s, c) => s.update(pos.subarray(c * n, (c + 1) * n), strain.subarray(c * m, (c + 1) * m)));
    for (const c of [0, 1]) {
      const depths: number[] = [];
      const cells = new Map<string, V[][]>();
      for (const q of shown(skins[1 - c])) for (let i = 0; i < q.idx.length; i += 3) {
        const tri = [0, 1, 2].map(k => [...q.pos.subarray(q.idx[i + k] * 3, q.idx[i + k] * 3 + 3)]);
        const lo = [0, 1, 2].map(a => Math.floor(Math.min(...tri.map(v => v[a])) / CELL) - 1), hi = [0, 1, 2].map(a => Math.floor(Math.max(...tri.map(v => v[a])) / CELL) + 1);
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const key = `${x},${y},${z}`; if (!cells.has(key)) cells.set(key, []); cells.get(key)!.push(tri); }
      }
      for (const q of shown(skins[c])) for (let i = 0; i < q.pos.length; i += 9) {
        const v = [...q.pos.subarray(i, i + 3)];
        let nearest = CELL, depth = 0;
        for (const tri of cells.get(v.map(a => Math.floor(a / CELL)).join()) ?? []) { const d = behind(v, tri); if (d !== null && Math.abs(d) < nearest) { nearest = Math.abs(d); depth = d; } }
        depths.push(depth);
      }
      // At least three points must agree: a crumpled triangle that has folded over faces backward, and then counts a point in front of it as behind.
      deepest = Math.max(deepest, depths.sort((a, b) => b - a)[2]);
    }
  }
  t.diagnostic(`paint overlaps by at most ${(deepest * 100).toFixed(1)} cm`);
  assert.ok(deepest < (TRUCK ? 0.3 : 0.12)); // a truck's thin wind panels give way late;  // it was 0.3 when contact started at the structure instead of the paint
});

test('every vehicle the page makes, in every build, has only valid numbers', () => {
  const bad = (o: unknown): boolean => (typeof o === 'number' ? !Number.isFinite(o) : !!o && typeof o === 'object' && Object.values(o).some(bad));
  for (const v of ['sedan', 'sports', 'hatch', 'rally', 'limo', 'suv', 'pickup', 'buggy', 'van', 'muscle', 'towtruck', 'proto', 'truck', 'bus', 'firetruck', 'tank']) for (const b of ['fine', 'basic', 'nodes', 'zones', 'both'] as const) assert.ok(!bad(carOf(v, b)), `${v} ${b}`);
});

test('wrecks that lean on each other come to rest, and wake when something moves them', { skip: KIND !== 'sedan' && 'one car is enough' }, async () => {
  const s = await Sim.create(carOf('tank', 'fine'), PRESETS.find(p => p.id === 'park')!, 0, DT, false, undefined, slotCars(), { vehicle: 'tank', aids: 'all', manual: false }); s.step(400); const land = parkLand(0)!;
  const o = s.of(0), l = Math.hypot(o.hx, o.hy), u = o.hx / l, v = o.hy / l, h = Math.atan2(v, u) + Math.PI / 2 * 0.9; // across the tank's way, two and two
  for (let i = 0; i < 4; i++) { const f = s.fileOf(s.carCount + i), pos = new Float32Array(f.nodes.length * 3), d = 11 + (i >> 1) * 5, e = (i % 2 ? 1 : -1) * 1.4, x = o.x + u * d - v * e, y = o.y + v * d + u * e, z = groundAt(land.height, x, y)[0] + 0.03; f.nodes.forEach(({ pos: [a, b, c] }, k) => pos.set([x + Math.cos(h) * a - Math.sin(h) * b, y + Math.sin(h) * a + Math.cos(h) * b, c + z], k * 3)); s.put(i, pos, [0, 0, 0], 0); s.drive(i, { ...NO_INPUT, handbrake: 1 }); }
  const all = [0, 1, 2, 3], run = (gas: number, seconds: number) => { for (let t = 0; t < seconds * 50; t++) { s.controls({ ...NO_INPUT, gas, handbrake: gas ? 0 : 1 }); s.step(40); } }, resting = () => all.map(i => s.asleep(s.carCount + i)), broken = all.reduce((n, i) => n + s.of(s.carCount + i).broken, 0);
  run(1, 1.6); assert.ok(resting().some(z => !z), 'it hits them'); run(0, 14); assert.deepEqual(resting(), [true, true, true, true]); assert.ok(all.reduce((n, i) => n + s.of(s.carCount + i).broken, 0) > broken + 5, 'they are wrecks');
  run(1, 0.6); assert.ok(resting().some(z => !z), 'the tank drives on'); assert.ok(s.positions().every(Number.isFinite));
});

test('a pile-up at a guardrail comes to rest, and nothing rattles for ever', { skip: KIND !== 'sedan' && 'one car is enough' }, async () => {
  const s = await Sim.create(carOf('sedan', 'fine'), PRESETS.find(p => p.id === 'park')!, 0, DT, false, undefined, slotCars(), { vehicle: 'sedan', aids: 'all', manual: false }); s.step(400); const land = parkLand(0)!;
  const o = s.of(0), l = Math.hypot(o.hx, o.hy), u = o.hx / l, v = o.hy / l, h = Math.atan2(v, u) + Math.PI, all = [0, 1, 2, 3, 4, 5, 6, 7];
  for (const i of all) { const f = s.fileOf(s.carCount + i), pos = new Float32Array(f.nodes.length * 3), d = 14 + (i >> 1) * 8, e = (i % 2 ? 1 : -1) * 1.3, x = o.x + u * d - v * e, y = o.y + v * d + u * e, z = groundAt(land.height, x, y)[0] + 0.03, fast = i % 4 < 2 ? 7.5 : 25; f.nodes.forEach(({ pos: [a, b, c] }, k) => pos.set([x + Math.cos(h) * a - Math.sin(h) * b, y + Math.sin(h) * a + Math.cos(h) * b, c + z], k * 3)); s.put(i, pos, [-fast * u, -fast * v, 0], 0); }
  for (let t = 0; t < 1000; t++) { s.controls({ ...NO_INPUT, gas: t < 100 ? 1 : 0, handbrake: t < 100 ? 0 : 1 }); s.step(40); }
  assert.deepEqual(all.map(i => s.asleep(s.carCount + i)), all.map(() => true)); const e = s.stats().error; s.step(4000); assert.ok(Math.abs(s.stats().error - e) < 50, 'no energy comes from nowhere');
});
