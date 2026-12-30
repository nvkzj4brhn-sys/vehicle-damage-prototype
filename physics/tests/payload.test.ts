// The weight of people and goods: it lies where it should, the springs, brakes and engine feel it, nothing bends under it, and it goes away again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { goods, rider, spread, together, type Load } from '../../web/src/payload.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';

const check = (what: string, ok: boolean, is?: unknown) => assert.ok(ok, `${what}: ${is}`), flat = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, G = 9.81;
const make = async (vehicle: string, trailer?: string, kmh = 0, build: 'basic' | 'fine' = 'basic') => { const s = await Sim.create(carOf(vehicle, build), { ...flat, tows: trailer ? [{ behind: 0, trailer }] : [] } as never, kmh, DT, false, undefined, undefined, { vehicle, aids: 'all', manual: false }, [], undefined, trailer ? [{ behind: 0, car: carOf(trailer, build) }] : []); s.smooth(true); return s; };
const go = (s: Sim, t: number, c: Partial<Controls> = {}) => { s.controls({ ...NO_INPUT, ...c }); s.step(Math.round(t / DT)); }, v = (s: Sim) => { const o = s.of(0); return Math.hypot(o.vx, o.vy) * 3.6; };
/** What stands on the wheels of all cars, kg. */
const scales = (s: Sim) => s.cars.reduce((all, c, k) => { const f = s.forces(k); return all + c.wheels.reduce((a, _, i) => a + (i < 4 ? f[16 + i * 20 + 9] : 0), 0); }, 0) / G;
const whole = (s: Sim) => { const st = s.strain(); check('nothing broken', st.every(q => q >= 0), st.filter(q => q < 0).length); check('nothing bent', Math.max(...st) < 0.03, Math.max(...st)); };

test('weight lies where the people and the goods are, and nowhere less than nothing', () => {
  const lies = (id: string, l: Load) => { for (const build of ['basic', 'fine'] as const) { const c = carOf(id, build), on = spread(c, l), kg = on.reduce((a, q) => a + q[1], 0); check(`${id}: all of it`, Math.abs(kg - l.kg) < 0.01, kg); check(`${id}: none below nothing`, on.every(q => q[1] >= 0), on.length); for (const k of [0, 1, 2]) { const at = on.reduce((a, [i, m]) => a + m * c.nodes[i].pos[k], 0) / kg; check(`${id}: in the middle`, Math.abs(at - l.at[k]) < 0.06, [k, at, l.at[k]]); } } };
  for (const id of ['semi', 'cargo', 'caravan', 'truck', 'pickup', 'suv', 'sedan', 'van', 'muscle', 'towtruck', 'hatch', 'limo', 'rally', 'sports']) for (const n of [1, 3, 8]) lies(id, goods(carOf(id, 'basic'), n, id === 'semi' ? 1100 : 180));
  for (const id of ['sedan', 'hatch', 'limo', 'suv', 'pickup', 'sports', 'rally', 'buggy', 'bus']) lies(id, rider(id, 75, 0.2)); const some = together([rider('bus', 60, 0), rider('bus', 90, 1), rider('bus', 70, 0.9)]); assert.equal(some[0].kg, 220); lies('bus', some[0]); assert.deepEqual(together([]), []);
});

test('the wheels carry it, and an empty vehicle is what it was', async () => {
  for (const [id, load] of [['bus', together([0, 0.3, 0.6, 0.9].map(w => rider('bus', 400, w)))], ['sedan', [rider('sedan', 80)]]] as [string, Load[]][]) {
    const s = await make(id); go(s, 1.5, { handbrake: 1 }); const was = scales(s), low = s.heightOf(0); s.carry(0, load); go(s, 2.5, { handbrake: 1 }); check(`${id}: heavier`, Math.abs(scales(s) - was - load[0].kg) < 0.03 * load[0].kg + 6, [was, scales(s), load[0].kg]); check(`${id}: lower`, s.heightOf(0) < low - 0.003, [low, s.heightOf(0)]); assert.equal(Math.round(s.carried(0)), load[0].kg);
    s.carry(0); go(s, 2.5, { handbrake: 1 }); check(`${id}: as before`, Math.abs(scales(s) - was) < 0.003 * was + 3 && Math.abs(s.heightOf(0) - low) < 0.004, [was, scales(s), low, s.heightOf(0)]); assert.equal(s.carried(0), 0); whole(s);
  }
  const a = await make('sedan'), run = (s: Sim) => { go(s, 2, { gas: 1 }); go(s, 1, { gas: 0.5, steer: 0.4 }); go(s, 1, { brake: 1 }); return s.positions(); }, one = run(a), b = await make('sedan'); b.carry(0); assert.deepEqual(run(b), one, 'no load, no difference at all');
});

test('the big trailer: light when it is empty, heavy with goods, and it drives like it', async () => {
  const drive = async (count: number) => { const s = await make('truck', 'semi'); s.carry(1, count ? [goods(carOf('semi', 'basic'), count, 1100)] : [], true); go(s, 3, { handbrake: 1 }); const pull = s.carried(1); let t = 0; while (v(s) < 60 && t < 40) { go(s, 0.1, { gas: 1 }); t += 0.1; } const at = s.of(0); let far = 0; for (let k = 0; k < 400 && v(s) > 2; k++) { go(s, 0.02, { brake: 1 }); } far = Math.hypot(s.of(0).x - at.x, s.of(0).y - at.y); whole(s); assert.deepEqual(s.hitched(), [true]); return { t, far, pull }; };
  const empty = await drive(0), full = await drive(8); check('emptied', empty.pull < -2500 && empty.pull > -4000, empty.pull); check('8.8 t more', Math.abs(full.pull - empty.pull - 8800) < 1, full.pull); check('slower', full.t > empty.t * 1.3, [empty.t, full.t]); check('takes no less road to stop', full.far > empty.far - 1, [empty.far, full.far]);
});

test('with weight on board every vehicle runs straight again after a jerk, and nothing gives way under full brakes', async () => {
  for (const [id, trailer, kmh, build] of [['truck', 'semi', 85, 'basic'], ['sedan', 'cargo', 125, 'basic'], ['pickup', undefined, 110, 'basic'], ['pickup', undefined, 110, 'fine'], ['suv', undefined, 110, 'fine'], ['bus', undefined, 60, 'basic']] as const) {
    const s = await make(id, trailer, kmh, build), at = trailer ? 1 : 0, file = s.cars[at], load = id === 'bus' ? together([0.1, 0.5, 0.9].map(w => rider('bus', 600, w))) : [goods(file, 8, trailer === 'semi' ? 1100 : 200)], hold = (t: number, steer = 0) => { for (let k = 0; k < t * 10; k++) go(s, 0.1, { gas: Math.max(0, Math.min(1, 0.3 + (kmh - v(s)) * 0.2)), steer }); }, yaw = (k: number) => { const o = s.of(k); return Math.atan2(o.hy, o.hx) * 57.3; };
    s.carry(at, load, !!trailer); hold(1.5); hold(0.3, 0.5); hold(0.3, -0.5); hold(5); const mine: number[] = [], bend: number[] = []; for (let k = 0; k < 10; k++) { hold(0.1); mine.push(yaw(0)); bend.push(yaw(at) - yaw(0)); } const wide = (l: number[]) => Math.max(...l) - Math.min(...l); check(`${id}: straight on`, wide(mine) < 0.4 && wide(bend) < 0.4, [wide(mine), wide(bend)]);
    for (let k = 0; k < 90 && v(s) > 2; k++) go(s, 0.1, { brake: 1 }); check(`${id}: stands`, v(s) < 3, v(s)); whole(s); check(`${id}: every part on`, s.parts().every(p => !p), s.parts()); check(`${id}: upright`, s.of(at).up > 0.98, s.of(at).up);
  }
});

test('a passenger does not make the car pull to one side', async () => {
  const s = await Sim.create(carOf('sedan', 'basic'), PRESETS.find(p => p.drive && !p.park)!, 0), f = s.fileOf(0), at = f.nodes.findIndex(n => n.id === f.frame.front) * 3; s.carry(0, together([rider('sedan', 95)])); s.step(Math.round(1.5 / DT)); const x = s.positions()[at], y = s.positions()[at + 1];
  s.controls({ ...NO_INPUT, gas: 0.8 }); s.step(Math.round(5 / DT)); const p = s.positions(); assert.ok(p[at] - x > 40, `${p[at] - x} m`); assert.ok(Math.abs(p[at + 1] - y) < 0.06, `${p[at + 1] - y} m to the side`);
});
