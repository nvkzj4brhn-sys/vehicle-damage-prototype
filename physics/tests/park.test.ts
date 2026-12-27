// The nature park: its ground, roads, trees and lake.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { KIND, TRUCK, WORK } from './which.ts';
import { BODY } from './which.ts';
import { CELL, groundAt, HALF, HALF_WIDTH, nearestRoad, ROCK, SIDE, WATER, type Land } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, parkLand, Sim, type CarFile, type Place } from '../../web/src/sim.ts';
import { Skin, type BodyMesh } from '../../web/src/skin.ts';
import { follow } from './robot.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../cars/${f}`, import.meta.url), 'utf8'));
const car: CarFile = read(`${process.env.CAR ?? 'sedan'}.json`), park = PRESETS.find(p => p.park)!;
const at = (id: string) => car.nodes.findIndex(n => n.id === id), front = at(car.frame.front), back = at(car.frame.back);
const start = (kmh = 0, place?: Place) => Sim.create(car, park, kmh, DT, false, place);
await start();
const land: Land = parkLand()!;
const h = (x: number, y: number) => groundAt(land.height, x, y)[0];
const spot = (name: string, metre: number, back = false) => {
  const p = land.roads.find(r => r.name === name)!.points, i = Math.round(metre / 2) * 3, s = back ? -1 : 1;
  return nearestRoad(land, p[i], p[i + 1], Math.atan2(s * (p[i + 4] - p[i + 1]), s * (p[i + 3] - p[i])));
};
/** A tree with open ground before it: from where to start so that the car hits it squarely. */
function target(kind: (k: number, r: number) => boolean, run = 14): Place {
  const n = land.treeKind.length, list: number[] = [];
  for (let q = 0; q < n; q++) if (land.trees[q * 3 + 2] > 0) list.push(q);
  for (const q of list) if (kind(land.treeKind[q], land.trees[q * 3 + 2])) for (let a = 0; a < 6.2; a += 0.4) {
    const [x, y] = [land.trees[q * 3], land.trees[q * 3 + 1]], c = Math.cos(a), s = Math.sin(a), base = h(x, y);
    if (Math.hypot(x, y) > 1450 || [4, 8, run].some(d => Math.abs(h(x - c * d, y - s * d) - base) > 0.5)) continue;
    if (list.some(o => { const dx = land.trees[o * 3] - x, dy = land.trees[o * 3 + 1] - y, on = dx * c + dy * s; return o !== q && on > -run - (KIND === 'bus' ? 7 : 4) && on < 6 && Math.abs(dy * c - dx * s) < 2.5; })) continue;
    return { x: x - c * run, y: y - s * run, heading: a };
  }
  throw new Error('no such tree');
}

test('roads are smooth, not too steep, and free of trees', t => {
  for (const r of land.roads) {
    const p = r.points, z = []; let steep = 0, bump = 0;
    for (let i = 0; i < p.length; i += 3) z.push(h(p[i], p[i + 1]));
    for (let i = 3; i < z.length - 3; i++) { steep = Math.max(steep, Math.abs(z[i + 2] - z[i - 2]) / 8); bump = Math.max(bump, Math.abs(z[i + 3] - 2 * z[i] + z[i - 3]) / 36); }
    t.diagnostic(`${r.name}: ${(z.length * 2 / 1000).toFixed(1)} km, ${Math.min(...z).toFixed(0)} to ${Math.max(...z).toFixed(0)} m high, at most ${(steep * 100).toFixed(0)}% steep`);
    assert.ok(steep < 0.25 && bump < 1 / 25 && Math.min(...z) > WATER + 1, r.name);
  }
  for (let q = 0; q < land.treeKind.length; q++) if (land.trees[q * 3 + 2] > 0) {
    const [x, y, r] = land.trees.slice(q * 3, q * 3 + 3), o = Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL);
    assert.ok(land.firm[o] < 80, `tree on a road at ${x}, ${y}, radius ${r}`);
  }
});

test('the car stands still on flat ground and on hills, with its tires on the drawn ground', async () => {
  for (const place of [undefined, spot('Summit road', 1900), spot('Summit track', 100), spot('West wood track', 500)]) {
    const s = await start(0, place);
    s.step(4000); const a = s.positions();
    s.step(4000); const b = s.positions();
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.01, 'creeps');
    for (const w of car.wheels) { const [r, l] = [at(w.right) * 3, at(w.left) * 3], x = (b[r] + b[l]) / 2, y = (b[r + 1] + b[l + 1]) / 2, g = groundAt(land.height, x, y), up = ((b[r + 2] + b[l + 2]) / 2 - g[0]) / Math.hypot(g[1], g[2], 1); assert.ok(up > w.radius - 0.05 && up < w.radius + 0.01, `wheel at ${up}`); }
    assert.equal(s.stats().brokenBeams, 0);
  }
});

test('every sort of road can be driven at speed without damage', async t => {
  for (const [name, from, to, kmh] of [['Highway', 0, 1000, 170], ['Summit road', 1500, 2000, 75], ['South ridge road', 100, 500, 60], ['Fox track', 100, 400, 45]] as const) {
    const r = land.roads.find(q => q.name === name)!, w = follow(await start(0, spot(name, from)), land, r, front, back, from, to, kmh);
    t.diagnostic(`${name}: up to ${w.top.toFixed(0)} km/h, ${(HALF_WIDTH[r.kind] + w.off).toFixed(1)} m from the middle at most, ${w.air.toFixed(1)} s in the air`);
    assert.ok(w.arrived && w.off < 1.5 && w.broken === 0 && w.impact < 0, name);
  }
});

test('gravel and grass grip less than asphalt', async t => {
  const stop = async (place: Place) => { const s = await start(70, place); s.step(400); const a = s.positions(); s.controls({ gas: 0, brake: 1, steer: 0, handbrake: 0 }); while (s.stats().vx ** 2 + s.stats().vy ** 2 > 1) s.step(100); const b = s.positions(); return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  const p = land.roads.find(r => r.name === 'Highway')!.points, way = Math.atan2(p[4] - p[1], p[3] - p[0]);
  const tar = await stop(spot('Highway', 2)), median = await stop({ x: p[0], y: p[1], heading: way });
  t.diagnostic(`70-0 km/h: ${tar.toFixed(1)} m on the highway, ${median.toFixed(1)} m on the grass`);
  assert.ok(median > tar * (TRUCK ? 1.1 : 1.15));
  const dirt = await stop(spot('North valley road', 700));
  t.diagnostic(`${dirt.toFixed(1)} m on dirt`);
  assert.ok(dirt > tar * (WORK ? 1.05 : 1.08));
});

for (const [what, kind] of [['tree', (k: number, r: number) => k !== ROCK && r > 0.25], ['thin tree', (k: number, r: number) => k !== ROCK && r < 0.17], ['rock', (k: number) => k === ROCK]] as const)
  test(`a ${what} stops the car, even at high speed`, async t => {
    const place = target(kind);
    for (const kmh of [50, 160]) {
      const s = await start(kmh, place), skin = new Skin(car, BODY);
      skin.setObstacles(park, land);
      let g = 0, below = 0;
      for (let i = 0; i < 60; i++) {
        s.step(33);
        const p = s.positions().subarray(0, car.nodes.length * 3);
        skin.update(p, s.strain().subarray(0, s.beamCount));
        if (i % 6 === 0) for (const m of skin.meshes) for (let v = 0; v < m.pos.length; v += 3) below = Math.max(below, h(m.pos[v], m.pos[v + 1]) - m.pos[v + 2]);
        g = Math.max(g, s.stats().peakG);
      }
      // The tree is 14 m ahead. A wreck may slide around it slowly afterwards, but its rear never gets past.
      const q = s.stats(), p = s.positions(), rear = car.nodes.flatMap((n, k) => n.zone === 'rear' ? [(p[k * 3] - place.x) * Math.cos(place.heading) + (p[k * 3 + 1] - place.y) * Math.sin(place.heading)] : []);
      const along = rear.reduce((a, b) => a + b) / rear.length, left = Math.hypot(q.vx, q.vy) * 3.6;
      t.diagnostic(`${kmh} km/h: dent ${(q.dent * 100).toFixed(0)} cm, ${g.toFixed(0)} g, energy error ${(100 * q.error / q.startEnergy).toFixed(2)}%`);
      assert.ok(q.impactTime > 0 && q.dent > 0.15 && g > 8, `${what}: ${q.impactTime} ${q.dent} ${g}`);
      assert.ok(along < 14 && left < 20, 'went through');
      assert.ok(Math.abs(q.error) < (kmh > 120 ? 0.035 : 0.01) * q.startEnergy); // beyond the 120 km/h of the crash tests it is less exact, there as here
      assert.ok(below < 0.005, `skin ${below} m under the ground`);
    }
  });

test('wild driving through the forest stays sound', async t => {
  let worst = 0, hits = 0;
  for (let seed = 1; seed < 5; seed++) {
    let r = seed * 7919; const random = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
    const s = await start(50, spot(['Pine track', 'Fox track', 'Summit road', 'Lake road'][seed - 1], 400));
    for (let i = 0; i < 20; i++) {
      s.controls({ gas: 1, brake: 0, steer: Math.floor(random() * 3) - 1, handbrake: random() < 0.2 ? 1 : 0 });
      s.step(1000);
      const p = s.positions();
      assert.ok(p.every(Number.isFinite));
      for (let k = 0; k < car.nodes.length; k++) worst = Math.max(worst, h(p[k * 3], p[k * 3 + 1]) - p[k * 3 + 2]);
    }
    const q = s.stats(); if (q.impactTime > 0) hits++;
    assert.ok(Math.abs(q.error) < 3000 * 10 * (car.heft ?? 1), `energy error ${q.error} J in 10 s`); // up to 2 kJ for every half second of pushing against a tree at full gas
  }
  t.diagnostic(`hit something in ${hits} of 4 drives, nothing deeper than ${(worst * 100).toFixed(0)} cm in the ground`);
  assert.ok(worst < 0.15);
});

test('the lake slows the car and stops its engine', async () => {
  let place: Place | undefined; // the first shore with nothing in the way
  for (let a = 0; a < 6.2 && !place; a += 0.1) for (let d = 100; d < 600; d += 2) {
    const x = 620 + d * Math.cos(a), y = -520 + d * Math.sin(a);
    if (h(x, y) < WATER + 0.8) continue;
    const clear = (b: number) => { for (let q = 0; q < land.treeKind.length; q++) if (land.trees[q * 3 + 2] > 0) { const on = (land.trees[q * 3] - x) * Math.cos(b) + (land.trees[q * 3 + 1] - y) * Math.sin(b), off = (land.trees[q * 3 + 1] - y) * Math.cos(b) - (land.trees[q * 3] - x) * Math.sin(b); if (on > -5 && on < 60 && Math.abs(off) < 2.5) return false; } return true; };
    if (clear(a + Math.PI)) place = { x, y, heading: a + Math.PI };
    break;
  }
  const s = await start(60, place);
  s.controls({ gas: 1, brake: 0, steer: 0, handbrake: 0 });
  s.step(20000);
  const q = s.stats();
  assert.equal(q.engine, 0);
  assert.ok(Math.hypot(q.vx, q.vy) < 2);
  assert.ok(s.positions()[front * 3 + 2] > h(s.positions()[front * 3], s.positions()[front * 3 + 1]) - 0.1, 'rests on the bottom');
});

test('the hills around the park cannot be crossed', async t => {
  let far = 0;
  for (let a = 0; a < 6.2; a += Math.PI / 6) { // with a run-up from the foot of the hills, and from halfway up, past most trees
    const at = (d: number) => h(d * Math.cos(a), d * Math.sin(a));
    let d = 1500; while (d < 2400 && (a % (Math.PI / 3) < 0.1 ? at(d) < 190 : at(d + 25) - at(d + 15) < 3)) d += 5;
    const s = await start(a % (Math.PI / 3) < 0.1 ? 60 : 110, { x: d * Math.cos(a), y: d * Math.sin(a), heading: a });
    s.controls({ gas: 1, brake: 0, steer: 0, handbrake: 0 }); s.step(24000);
    const p = s.positions(); far = Math.max(far, Math.abs(p[0]), Math.abs(p[1]));
  }
  t.diagnostic(`got to ${far.toFixed(0)} of ${HALF} m`);
  assert.ok(far < HALF - 8);
});

test('a repaired car goes to the nearest road, facing the way it went', () => {
  for (const [x, y, heading] of [[0, 0, 1], [900, -500, 3], [-1300, 1200, -2]]) {
    const p = nearestRoad(land, x, y, heading);
    assert.ok(land.firm[Math.round((p.y + HALF) / CELL) * SIDE + Math.round((p.x + HALF) / CELL)] > 90 && Math.cos(p.heading - heading) > -1e-9);
  }
});

test('looking at the cars changes nothing, and looking at one of them shows the same as looking at all', async () => {
  const run = async (look: (s: Sim) => void) => { const s = await start(50); s.controls({ gas: 1, brake: 0, steer: 0.4, handbrake: 0 }); for (let k = 0; k < 40; k++) { s.step(20); look(s); } return s; };
  const plain = [...(await run(() => {})).positions()];
  const seen = await run(s => { s.stats(); s.forces(); s.strain(); }); assert.deepEqual([...seen.positions()], plain);
  const short = await run(s => { s.stats(undefined, undefined, false); }); assert.deepEqual([...short.positions()], plain);
  const all = short.stats(), few = short.stats(undefined, undefined, false);
  for (const [k, v] of Object.entries(few)) if (!['kinetic', 'stored', 'error', 'px', 'py'].includes(k)) assert.equal(v, all[k as keyof typeof all], k);
});
