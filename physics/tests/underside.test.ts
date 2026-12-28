// The underside of the bus: sheet metal between tubes. What hits it leaves a dent or a hole there, and not a bend in the whole bus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyOf, carOf } from '../../web/src/garage/index.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim } from '../../web/src/sim.ts';

const car = carOf('bus', 'fine'), bare: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, at = car.nodes.map(n => n.pos);
const of = (material: string, strain: Float32Array) => car.beams.reduce((s, b, i) => (b.material === material ? { all: s.all + 1, bent: s.bent + +(strain[i] > 0.01), gone: s.gone + +(strain[i] < 0) } : s), { all: 0, bent: 0, gone: 0 });
/** How far nodes near a spot have risen against the four corners of the floor. */
const risen = (p: ArrayLike<number>, pick: (n: number[]) => boolean) => {
  const mean = (l: number[], f: (i: number) => number) => l.reduce((s, i) => s + f(i), 0) / l.length, side = (x: number) => at.flatMap((n, i) => (Math.abs(n[1]) > 1.1 && n[2] < 0.5 && Math.abs(n[0] - x) < 0.6 ? [i] : [])), F = side(4.6), B = side(-5), up = (i: number) => p[i * 3 + 2] - at[i][2];
  const f = mean(F, up), b = mean(B, up), xf = mean(F, i => at[i][0]), xb = mean(B, i => at[i][0]); return at.flatMap((n, i) => (car.nodes[i].part === 'body' && n[2] < 0.6 && pick(n) ? [up(i) - (b + (f - b) * (n[0] - xb) / (xf - xb))] : []));
};

test('a fall onto a post dents and tears the sheet metal there, while the frame and the rest of the floor hold', async t => {
  const s = await Sim.create(car, { ...bare, gap: 0, tumble: { angle: 0, height: 2.3, spin: 0 }, boxes: [{ x: 1, y: 0.2, halfX: 0.2, halfY: 0.2, height: 0.8, yaw: 0 }] }, 0); s.step(5000);
  const strain = s.strain(), pan = of('pan', strain), most = Math.max(...risen(s.positions(), n => Math.abs(n[1]) < 0.7)), rear = Math.max(...risen(s.positions(), n => n[0] < -3.5 && Math.abs(n[1]) < 0.7)); t.diagnostic(`${(most * 100).toFixed(0)} cm deep, ${pan.bent} bent and ${pan.gone} torn of ${pan.all}; at the rear ${(rear * 100).toFixed(1)} cm`);
  assert.ok(most > 0.15, 'dented'); assert.ok(pan.bent + pan.gone > 10); assert.ok(rear < 0.08, 'only there'); assert.equal(of('frame', strain).gone, 0);
});
test('a shell that bursts under it tears the sheet metal, and more of that than of the frame', async t => {
  const s = await Sim.create(car, bare, 0); s.step(400); s.shoot(0, [0.2, -3, 0.1], [0, 790, 62]); s.step(2400); const strain = s.strain(), pan = of('pan', strain); t.diagnostic(`${pan.bent} bent, ${pan.gone} torn of ${pan.all}`); assert.ok(pan.gone > 25 && pan.bent > 40);
});
test('driving, braking hard and landing from a small jump leave it as it is', async () => {
  const s = await Sim.create(car, bare, 50, undefined, false, undefined, undefined, { vehicle: 'bus', aids: 'all', manual: false }); s.controls({ ...NO_INPUT, steer: 0.6, gas: 0.4 }); s.step(6000); s.controls({ ...NO_INPUT, brake: 1 }); s.step(6000); const a = of('pan', s.strain()); assert.deepEqual([a.bent, a.gone], [0, 0]);
  const d = await Sim.create(car, { ...bare, tumble: { angle: 0, height: 0.3, spin: 0 } }, 0); d.step(4000); const b = of('pan', d.strain()); assert.deepEqual([b.bent, b.gone], [0, 0]);
});
test('it is drawn finely enough to show a dent, and in one piece with the floor', () => {
  const low = bodyOf('bus').filter(m => m.kind === 'liner').flatMap(m => { const out: number[] = []; for (let i = 0; i < m.idx.length; i += 3) { const p = [0, 1, 2].map(k => m.pos.slice(m.idx[i + k] * 3, m.idx[i + k] * 3 + 3)); if (p.every(q => Math.abs(q[2] - 0.33) < 0.001)) out.push(Math.max(...[0, 1, 2].map(k => Math.hypot(p[k][0] - p[(k + 1) % 3][0], p[k][1] - p[(k + 1) % 3][1])))); } return out; });
  assert.ok(low.length > 1000); assert.ok(Math.max(...low) < 0.4, `${Math.max(...low)}`);
});
