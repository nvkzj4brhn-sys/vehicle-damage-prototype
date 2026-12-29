// The car trailer: every car that is offered for it gets up the ramps, is strapped down, and rides along. And trailers that stand somewhere by themselves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carried, couplingOf, frameOf, onto, riderOf, rigOf, staged, weightOf } from '../../web/src/carrier.ts';
import { ON_TRAILER } from '../../web/src/contracts.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim } from '../../web/src/sim.ts';
import { carOf, CARRIER, TRAILERS } from '../../web/src/structures.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' }, flat: Preset = { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, own = carOf('suv', 'fine');
const setup = (vehicle: string) => ({ vehicle, aids: 'all' as const, manual: false });

test('every car that is offered for it gets onto the trailer in one piece, and rides along', ONCE, async () => {
  for (const id of ON_TRAILER) {
    const f = carOf(id, 'fine'), rig = rigOf(own, () => 0, { x: 21, y: 0, heading: 0, z: 0 }), s = await Sim.create(f, { ...flat, rig }, 0, undefined, false, undefined, undefined, setup(id)); let on = 0;
    for (let t = 0; t < 40 && on < 0.5; t += 0.05) { const o = s.of(0), v = Math.hypot(o.vx, o.vy), up = onto(rig, f, s.positions()).on; s.controls({ ...NO_INPUT, gas: !up && v < 2.2 ? 0.6 : 0, handbrake: up ? 1 : 0 }); s.step(100); if (up && v < 0.4) on += 0.05; }
    assert.ok(on >= 0.5, `${id} came as far as ${s.of(0).x.toFixed(1)}`); assert.equal(s.of(0).broken, 0, `${id} is whole`);
    const pos = s.positions(), r = riderOf(rig, f, id, undefined, pos), back = carried(rig.frame, r, new Float32Array(r.pos.length)); assert.ok(back.every((v, i) => Math.abs(v - pos[i]) < 1e-3)); const load = weightOf(f, r); assert.ok(load.kg > 700 && load.kg <= CARRIER.most && Math.abs(load.at[0]) < 0.7, `${id}: ${load.kg.toFixed(0)} kg at ${load.at[0].toFixed(2)}`);
    const t = await Sim.create(own, flat, 0, undefined, false, undefined, undefined, setup('suv'), undefined, undefined, [{ behind: 0, car: carOf('carrier', 'fine') }]); t.carry(1, [load], true); t.controls({ ...NO_INPUT, handbrake: 1 }); t.step(3000); t.controls({ ...NO_INPUT, gas: 0.8 }); t.step(12000);
    const a = t.of(0), n = own.nodes.length * 3, F = frameOf(t.positions().subarray(n)); assert.ok(Math.hypot(a.vx, a.vy) > 8, `${(Math.hypot(a.vx, a.vy) * 3.6).toFixed(0)} km/h with the ${id}`); assert.deepEqual(t.hitched(), [true]); assert.ok(F.Z[2] > 0.995 && F.o[2] > -0.2 && F.o[2] < 0.1, `it lies ${F.o[2].toFixed(2)} m too high, tilted ${F.Z[2].toFixed(3)}`); assert.equal(a.broken + t.of(1).broken, 0);
  }
});

test('a trailer that has been unhitched stands level, and nobody drives through it', ONCE, async () => {
  for (const kind of Object.keys(TRAILERS)) {
    const set = staged({ trailers: [{ kind, at: { x: 30, y: 0, heading: Math.PI, z: 0 } }] }, () => 0), c = couplingOf({ kind, at: { x: 30, y: 0, heading: Math.PI } }); assert.equal(set.stills.length, 1); assert.ok(c.x < 30 && Math.abs(c.y) < 1e-9); const z = Array.from(set.stills[0].pos).filter((_, i) => i % 3 === 2); assert.ok(Math.min(...z) > 0 && Math.min(...z) < 0.7, `${kind}: ${Math.min(...z)}`);
    const s = await Sim.create(carOf('sedan', 'fine'), { ...flat, rig: set }, 40, undefined, false, undefined, undefined, setup('sedan')); s.step(10000); assert.ok(s.of(0).x < 30 && s.of(0).touched, `${kind}: it is at ${s.of(0).x.toFixed(1)}`);
  }
});
