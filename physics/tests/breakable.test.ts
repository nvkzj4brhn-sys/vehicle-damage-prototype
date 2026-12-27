// Breakable obstacles: what they take, what is left of them, and that they leave the physics sound.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BREAKABLE, HIGHWAY, make, MOST_PIECES, pieceCount, restore, SIZES, toPreset, type Item } from '../../web/src/center.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { sizeOf } from '../../web/src/garage/index.ts';
import { KIND, TRUCK, WORK } from './which.ts';
import { Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
/** How much further the front reaches than the sedan's. */
const front = (id?: string) => sizeOf(id).ahead + sizeOf(id).long / 2, AHEAD = KIND === 'sedan' ? 0 : front(KIND) - front();
const base = PRESETS.find(p => p.center)!;
const run = async (thing: Item | Item[], speed: number, seconds: number, x = -5 - AHEAD) => {
  const s = await Sim.create(car, toPreset([make('car', x, 0.1, 90, { speed, rolls: true }), ...[thing].flat()], base), 0), start = s.pieces();
  s.step(seconds * 2000);
  const e = s.stats(), p = s.pieces();
  let low = 9, moved = 0; for (let i = 0; i < p.length; i += 7) { low = Math.min(low, p[i + 2]); moved += +(Math.hypot(p[i] - start[i], p[i + 1] - start[i + 1], p[i + 2] - start[i + 2]) > 0.05); }
  return { s, p, low, moved, left: s.of(0).vx * 3.6, report: s.reports(s.positions(), s.strain())[0], error: e.error / e.startEnergy, ...s.rubble() };
};

for (const kind of BREAKABLE) test(`${kind}: hit at 40, 100 and 200 km/h`, async t => {
  for (const v of [40, 100, 200]) {
    const r = await run(make(kind, 0, 0, 270), v, 1.5);
    t.diagnostic(`${v} km/h: ${r.left.toFixed(0)} left, ${r.report.peakG.toFixed(0)} g, ${r.moved} of ${r.s.pieceCount} pieces moved, energy ${(r.error * 100).toFixed(2)}%`);
    assert.ok(r.p.every(Number.isFinite) && r.report.hitAt > 0 && r.moved > 0);
    assert.ok(r.low > -0.02, 'nothing sinks into the ground');
    assert.ok(Math.abs(r.error) < (kind === 'rail' ? (KIND === 'buggy' ? 0.05 /* light: little energy to compare with */ : 0.04) : 0.03));
    if (HIGHWAY.includes(kind)) { assert.ok(r.left < 0.99 * v && r.left > -0.5 * v, 'it holds the car, or slows it'); continue; } // made to be grazed, see highway.test.ts
    assert.ok(r.left < v - 1 && r.left > 0.05 * v, 'it slows the car, and gives way');
    if (kind !== 'barrel') assert.ok(r.torn > 0);
  }
});

test('untouched, they stand still and take no work', async () => {
  const s = await Sim.create(car, toPreset([make('car', 0, 40, 0, { speed: 30 }), ...BREAKABLE.map((k, i) => make(k, i * 14, 0, 270))], base), 0), before = s.pieces();
  s.step(2000); assert.deepEqual(s.pieces(), before); assert.deepEqual(s.rubble(), { torn: 0, moving: 0 });
});

test('strength and weight matter', async t => {
  const walls = []; for (const hold of [25, 100, 400]) walls.push(await run(make('bricks', 0, 0, 270, { hold }), 50, 1.5)); // one world at a time
  const [weak, usual, strong] = walls;
  const [light, heavy] = [await run(make('barrel', 0, 0, 0, { heavy: 20 }), 60, 1), await run(make('barrel', 0, 0, 0, { heavy: 300 }), 60, 1)];
  t.diagnostic(`left of 50 km/h: ${[weak, usual, strong].map(r => r.left.toFixed(0))}; of 60 with 20 and 300 kg: ${light.left.toFixed(0)}, ${heavy.left.toFixed(0)}`);
  assert.ok(weak.left > usual.left - 2 && usual.left > strong.left + (WORK ? 0.4 : TRUCK ? 2 : 6)); // up to the usual strength, a wall slows a car mostly by its weight
  assert.ok(light.left > heavy.left + (WORK ? 0.4 : TRUCK ? 1 : 5));
});

test('a gentle touch breaks nothing', async () => {
  const r = await run(make('bricks', 0, 0, 270), WORK ? 0.5 : TRUCK ? 1.3 : 3, 4, -3.2 - AHEAD); assert.equal(r.torn, 0); assert.equal(r.report.broken, 0);
});

test('what lies around comes to rest', async () => {
  const r = await run(make('crates', 0, 0, 270), 60, 12); assert.ok(r.moving <= (TRUCK ? 0.6 : 0.35) * r.s.pieceCount, `${r.moving} still moving`);
});

test('walls and posts that do not move stop the pieces', async () => {
  const r = await run([make('barrel', 0, 0, 0), make('wall', 6, 0, 270, { long: 12 })], 60, 1);
  assert.ok(r.p[0] < 5.6 || (KIND === 'buggy' && r.p[2] > 2) /* its sloping nose throws the barrel up and over the wall */, `barrel at ${r.p[0].toFixed(1)} m`);
});

test('setups: limits, sizes and storage', () => {
  for (const kind of BREAKABLE) {
    const big = make(kind, 0, 0, 0); for (const [k, [, , , most]] of Object.entries(SIZES[kind]) as [keyof Item, [string, string, number, number, number]][]) (big as any)[k] = most;
    assert.ok(pieceCount([big]) <= 130, `${kind}: ${pieceCount([big])} pieces`);
    assert.deepEqual(restore(JSON.parse(JSON.stringify([big]))), [big]);
    assert.equal((restore([{ kind, hold: 1e9, heavy: -5 }])[0].hold ?? 400), 400);
  }
  assert.ok(MOST_PIECES >= 300);
});
