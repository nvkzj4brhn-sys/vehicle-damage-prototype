// The fire truck's water cannon: it finds the fire, puts it out, does not shoot through walls, and fills up at a hydrant.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { Fire, type Fuelled } from '../../web/src/fire.ts';
import { FLOW, TANKFUL, WaterCannon } from '../../web/src/water.ts';

const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined };
/** A fire truck, and a sedan at this place that burns. */
async function scene(x: number, y: number, more: Partial<Preset> = {}, seed = 3) {
  const p = { ...flat, ...more, other: { x, y, heading: 1, put: true } } as Preset, sim = await Sim.create(carOf('firetruck', 'basic'), p, 0, DT, false, undefined, undefined, { vehicle: 'firetruck', aids: 'all', manual: false }, [carOf('sedan', 'basic')]);
  sim.step(1000); const fire = new Fire(seed), water = new WaterCannon(); fire.ease = 'always';
  function* cars(): Generator<Fuelled> { for (const k of [0, 1]) { const file = sim.fileOf(k); yield { car: k, key: `c${k}`, vehicle: k ? 'sedan' : 'firetruck', file }; } }
  const go = (t: number, open: number, hydrants: number[][] = [], look?: number) => { for (let k = 0; k < Math.round(t / 0.02); k++) { sim.step(40); fire.step(0.02, sim, cars); water.step(0.02, sim, 0, { ...NO_INPUT, boost: open, look }, fire, hydrants); } };
  go(0.2, 0); return { sim, fire, water, go };
}
const check = (what: string, ok: boolean, is?: unknown) => assert.ok(ok, `${what}: ${is}`);
const burn = (f: Fire) => { f.light(1); f.of(1)!.heat = 0.6; }; // well alight
const lit = (f: Fire) => (f.of(1)?.lit ?? -1) >= 0;

test('a fire 25 m away is put out, and a hydrant fills the tank', async () => { // 25 m ahead and to the left
  const { fire, water, go } = await scene(23, 11); burn(fire); go(8, 0); check('it burns while nobody does anything', lit(fire) && fire.of(1)!.heat > 0.5, fire.of(1)!.heat);
  go(1.2, 1); check('the cannon has turned to it', Math.abs(water.state.way - Math.atan2(11, 23.3)) < 0.12, water.state.way); check('the water comes down on it', Math.hypot(water.state.lands[0] - 23, water.state.lands[1] - 11) < 2.6, water.state.lands.map(v => v.toFixed(1)));
  let t = 1.2; while (lit(fire) && t < 20) { go(0.2, 1); t += 0.2; } check('it is out within ten seconds', t < 10, t.toFixed(1)); check('and used what flows in that time', Math.abs(TANKFUL - water.state.left - FLOW * t) < 12, water.state.left);
  go(3, 0); check('closed, no more water is used', Math.abs(TANKFUL - water.state.left - FLOW * t) < 12); check('it stays out', !lit(fire));
  const left = water.state.left; go(1, 0, [[3, 5, 0.3]]); check('a hydrant beside it fills the tank', water.state.hydrant && water.state.left > left + 60, water.state.left - left); go(1, 0, [[30, 5, 0.3]]); check('one far away does not', !water.state.hydrant);
});
test('a near one gets less pressure', async () => { // near, in front of the cab: less pressure, over the cab
  const { fire, water, go } = await scene(9.5, 0.5); burn(fire); go(2, 0); go(1.5, 1); check('near ones get less pressure', water.state.v < 14 && water.state.up > 0.05, [water.state.v, water.state.up]); let t = 0; while (lit(fire) && t < 15) { go(0.2, 1); t += 0.2; } check('and are put out too', t < 10, t.toFixed(1));
});
test('it turns to a fire behind it', async () => { // behind it
  const { fire, go } = await scene(-24, -4); burn(fire); go(1, 0); let t = 0; while (lit(fire) && t < 15) { go(0.2, 1); t += 0.2; } check('it turns around to a fire behind', t < 12, t.toFixed(1));
});
test('too far, and behind a wall', async () => { // too far, and behind a wall
  const { fire, water, go } = await scene(75, 0); burn(fire); go(4, 1, [], 0.5); check('75 m is too far', lit(fire)); check('then it points where the driver looks', Math.abs(water.state.way - 0.5) < 0.02, water.state.way); const far = Math.hypot(water.state.lands[0], water.state.lands[1]); check('and reaches 40 to 60 m', far > 40 && far < 60, far.toFixed(1));
  const w = await scene(24, 0, { boxes: [{ x: 15, y: 0, halfX: 0.3, halfY: 6, height: 7, yaw: 0 }] }); burn(w.fire); w.go(6, 1); check('a wall keeps the water', lit(w.fire) && w.water.state.lands[0] < 15.2, w.water.state.lands.map(v => v.toFixed(1)));
});
test('until it is empty', async () => { // until it is empty
  const { water, go } = await scene(60, 40); go(TANKFUL / FLOW + 2, 1); check('the tank is empty after a good minute', water.state.left === 0 && water.state.off > 60, water.state.off);
});
