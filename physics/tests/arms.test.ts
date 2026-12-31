// How strong the suspension is: the stronger, the less it bends and tears off, while the car steers and drives as before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';
import { offered } from '../../web/src/upgrades.ts';
import { VEHICLES } from '../../web/src/vehicles.ts';

const flat = { ...PRESETS.find(p => p.id === 'wall')!, boxes: [], poles: [], drive: true }, setup = (vehicle: string, arms: string, more = {}) => ({ vehicle, aids: 'all' as const, manual: false, more: { arms, ...more } });
/** How much the arms of all wheels are bent, 1 for torn, and how far the worst wheel has turned, degrees. */
async function hit(vehicle: string, build: 'basic' | 'fine', arms: string, add: object, kmh: number) {
  const c = carOf(vehicle, build), at = new Map(c.nodes.map((n, i) => [n.id, i])), s = await Sim.create(c, { ...flat, ...add }, kmh, DT, false, undefined, undefined, setup(vehicle, arms)), before = s.positions().slice(); s.controls(NO_INPUT); s.step(6000); const after = s.positions(), bent = s.strainOf(0);
  const turned = (p: ArrayLike<number>, w: (typeof c.wheels)[number]) => { const q = (a: string, b: string) => [0, 1, 2].map(k => p[at.get(a)! * 3 + k] - p[at.get(b)! * 3 + k]), f = q(c.frame.front, c.frame.back), a = q(w.left, w.right); return Math.asin(a.reduce((t, x, k) => t + x * f[k], 0) / Math.hypot(...a) / Math.hypot(...f)) * 57.3; };
  const torn = c.wheels.reduce((n, w) => n + w.links.filter(l => Math.abs(bent[l]) > 0.99).length, 0); return { torn, bent: Math.max(...c.wheels.flatMap(w => w.links.map(l => Math.abs(bent[l])))), turned: Math.max(...c.wheels.map(w => Math.abs(turned(after, w) - turned(before, w)))) };
}
const curb = { boxes: [{ x: 3, y: 0, halfX: 0.5, halfY: 6, height: 0.22, yaw: 0 }] }, post = { poles: [{ x: 3, y: 0.78, radius: 0.15 }] };

test('a stronger suspension bends less and stays on, a worn out one tears off', async t => {
  for (const vehicle of ['sedan', 'suv', 'sports']) { const [weak, own, heavy] = [await hit(vehicle, 'fine', 'weak', post, 35), await hit(vehicle, 'fine', 'stock', post, 35), await hit(vehicle, 'fine', 'heavy', post, 35)]; t.diagnostic(`${vehicle}, a post at the wheel, 35 km/h: ${[weak, own, heavy].map(h => `${h.torn} torn, bent ${(h.bent * 100).toFixed(0)}%, turned ${h.turned.toFixed(0)}°`).join('; ')}`); assert.ok(weak.torn >= 4); assert.ok(heavy.torn === 0 && heavy.bent < 0.02 && heavy.turned < 15 && heavy.turned < own.turned); }
  for (const vehicle of ['sedan', 'suv']) for (const build of ['basic', 'fine'] as const) for (const arms of ['strong', 'heavy']) { const h = await hit(vehicle, build, arms, curb, 110); t.diagnostic(`${vehicle}, ${build}, ${arms}, a curb at 110 km/h: ${h.torn} torn, turned ${h.turned.toFixed(0)}°`); assert.ok(h.torn === 0 && h.turned < 25); }
});

test('every car stands and turns as before', async () => {
  for (const v of VEHICLES) { if (!offered(v, 'arms')) { assert.equal(v.id, 'tank'); continue; } const s = await Sim.create(carOf(v.id, 'basic'), flat, 0, DT, false, undefined, undefined, setup(v.id, 'heavy')); s.step(4000); assert.ok(DT * s.maxFrequency() < 1.8 && s.stats().brokenBeams === 0 && s.stats().plastic < 60, v.id); }
  for (const lock of [undefined, 55]) { const round = async (arms: string) => { const s = await Sim.create(carOf('sedan', 'fine'), flat, 0, DT, false, undefined, undefined, { ...setup('sedan', arms), lock }); let way = 0, turn = 0, was = 0; for (let k = 0; k < 600; k++) { const w = s.of(0), v = Math.hypot(w.vx, w.vy), a = Math.atan2(w.hy, w.hx); if (k > 250) { way += v / 50; turn += Math.atan2(Math.sin(a - was), Math.cos(a - was)); } was = a; s.controls({ ...NO_INPUT, steer: 1, gas: v < 2.5 ? 0.35 : 0 }); s.step(40); } return way / Math.abs(turn); }; const [own, heavy] = [await round('stock'), await round('heavy')]; assert.ok(Math.abs(own - heavy) < 0.05, `${own}, ${heavy}`); }
});
