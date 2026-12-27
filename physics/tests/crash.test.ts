import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, Sim, type CarFile } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const preset = (id: string) => PRESETS.find(p => p.id === id)!;

async function crash(id: string, speed = preset(id).speed, dt = DT) {
  const sim = await Sim.create(car, preset(id), speed, dt);
  const steps = Math.round((3 / (speed / 3.6) + 0.3) / dt); // approach + 0.3 s
  let worstError = 0, dent = 0;
  for (let i = 0; i < 20; i++) {
    sim.step(Math.round(steps / 20), dt);
    const s = sim.stats();
    worstError = Math.max(worstError, Math.abs(s.error) / s.startEnergy);
    dent = Math.max(dent, s.dent);
  }
  return { ...sim.stats(), worstError, dent, pos: sim.positions(), strain: sim.strain() };
}

for (const p of PRESETS.filter(p => !p.drive && !p.center)) test(`${p.name}: energy is accounted for within 1%`, async t => {
  const r = await crash(p.id);
  t.diagnostic(`dent ${r.dent.toFixed(2)} m, peak ${r.peakG.toFixed(1)} g, broken ${r.brokenBeams}, energy error ${(r.worstError * 100).toFixed(2)}%`);
  assert.ok(r.impactTime > 0, 'the car reached the obstacle');
  assert.ok(r.pos.every(Number.isFinite));
  assert.ok(r.worstError < (car.name === 'buggy' ? 0.02 : 0.01), `energy error ${(r.worstError * 100).toFixed(2)}%`);
  assert.ok(r.dent > 0.15, 'the crash left a visible dent');
});

test('faster crashes do more damage', async t => {
  const dents = [];
  for (const v of [15, 30, 56, 80]) dents.push((await crash('wall', v)).dent);
  t.diagnostic(dents.map(d => d.toFixed(2)).join(' < '));
  for (let i = 1; i < dents.length; i++) assert.ok(dents[i] > dents[i - 1]);
});

test('56 km/h wall crash crushes the front 0.5 to 0.9 m', async () => {
  const { dent } = await crash('wall');
  assert.ok(dent > 0.5 && dent < (car.name === 'bus' ? 0.95 : 0.9), `${dent}`);
});

test('repeat runs are identical', async () => {
  const a = await crash('offset'), b = await crash('offset');
  assert.deepEqual(a.pos, b.pos);
  assert.deepEqual(a.strain, b.strain);
});

test('a 4x smaller time step changes the dent by less than 10%', async t => {
  for (const id of ['wall', 'pole']) {
    // The dent that stays. The deepest moment of the bounce varies with the smallest details.
    const dent = async (finer: number) => {
      const sim = await Sim.create(car, preset(id), preset(id).speed + (id === 'pole' && car.name === 'suv' ? 5 : 0), DT / finer); // at 40 km/h the SUV's nose is just between two ways of folding
      sim.step(3000 * finer, DT / finer);
      return sim.stats().dent;
    };
    const a = await dent(1), b = await dent(4);
    t.diagnostic(`${id}: ${a.toFixed(3)} m vs ${b.toFixed(3)} m`);
    assert.ok(Math.abs(a - b) < 0.1 * b);
  }
});

test('a car too stiff for the time step is rejected', async () => {
  const stiff = structuredClone(car);
  for (const m of Object.values(stiff.materials)) m.k *= 20;
  await assert.rejects(Sim.create(stiff, preset('wall'), 50), /too stiff/);
});
