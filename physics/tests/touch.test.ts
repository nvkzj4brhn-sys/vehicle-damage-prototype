// Cars side by side, or along a barrier, must meet where their visible bodies do, not on thin air.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BODY, KIND, TRUCK, WIDER } from './which.ts';
import { PRESETS, type CarDef, type Preset } from '../../web/src/presets.ts';
import { Sim, type CarFile } from '../../web/src/sim.ts';
import { Skin, type BodyMesh } from '../../web/src/skin.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../cars/${f}`, import.meta.url), 'utf8'));
const car: CarFile = read(`${process.env.CAR ?? 'sedan'}.json`), body: BodyMesh[] = BODY, base = PRESETS.find(p => p.center)!;
const at = (x: number, y: number, way: number, speed: number, heading = 0): CarDef => ({ x, y, heading, way, speed, rolls: true, paint: 0 });
const drift = (x: number, v: number) => at(x, 1.95 + WIDER, -Math.atan2(v, 60), Math.hypot(60, v)); // beside the other, coming closer at v km/h

const START = KIND === 'limo' ? 8.4 : KIND === 'pickup' ? 8.8 : 8; // they are that much longer
const cases: [string, Partial<Preset>][] = [
  ['side by side', { cars: [at(0, 0, 0, 60), drift(0, 8)] }],
  ['one a little ahead', { cars: [at(0, 0, 0, 60), drift(1.3, 8)] }],
  ['front wheel beside rear wheel', { cars: [at(0, 0, 0, 60), drift(2.65, 8)] }],
  ['side by side, harder', { cars: [at(0, 0, 0, 60), drift(0.3, 25)] }],
  ['in opposite directions', { cars: [at(-START, 0, 0, 40), at(START, TRUCK ? 3.3 : 1.95 + WIDER, Math.PI + Math.atan2(4, 40), 40, Math.PI)] }],
  ['along a barrier', { cars: [at(0, 1.4 - WIDER / 2, 0.13, 60)], boxes: [{ x: 0, y: 3, halfX: 0.5, halfY: 60, height: 0.9, yaw: Math.PI / 2 }] }],
];
for (const [name, layout] of cases) test(`${name}: no gap to see when they touch`, async t => {
  const s = await Sim.create(car, { ...base, ...layout }, 0), n = s.nodeCount * 3;
  for (let i = 0; i < 4000 && !s.of(0).touched; i++) s.step(2);
  assert.ok(s.of(0).touched);
  const pos = s.positions(), strain = s.strain();
  // The outermost visible points in slices of 15 cm along the car, below the windows.
  const sides = Array.from({ length: s.carCount }, (_, c) => {
    const skin = new Skin(car, body), out = new Map<number, number>();
    skin.update(pos.slice(c * n, (c + 1) * n), strain.slice(c * s.beamCount, (c + 1) * s.beamCount));
    for (const m of skin.meshes) if (['paint', 'trim', TRUCK ? 'metal' : KIND === 'sedan' || KIND === 'rally' ? 'plastic' : ''].includes(m.kind)) for (let v = 0; v < m.pos.length; v += 3) if (m.pos[v + 2] < (TRUCK ? 2.8 : 0.95)) {
      const k = Math.round(m.pos[v] / 0.15); out.set(k, c ? Math.min(out.get(k) ?? 99, m.pos[v + 1]) : Math.max(out.get(k) ?? -99, m.pos[v + 1]));
    }
    return out;
  });
  const gap = Math.min(...[...sides[0]].map(([k, y]) => (sides[1] ? (sides[1].get(k) ?? 99) : 2.5) - y));
  t.diagnostic(`gap ${(gap * 100).toFixed(1)} cm`);
  const most = KIND === 'sedan' ? 0.04 : ['muscle', 'van', 'towtruck'].includes(KIND) ? 0.1 : name === 'in opposite directions' && KIND === 'limo' ? 0.07 : name === 'in opposite directions' && ['buggy', 'proto'].includes(KIND) ? 0.1 : /* round noses, and open wheels that meet first */ 0.05; // the others' mirrors, which reach out further at this height, don't count
  assert.ok(gap < most && gap > -most, `${(gap * 100).toFixed(1)} cm`);
});
