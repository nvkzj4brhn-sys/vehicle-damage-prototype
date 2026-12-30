// Fuel: how much is used, when the engine stops, that a hard hit tears the tank, and that nothing of it changes how a car drives or crashes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aroundTank, placeOfTank, tankOf } from '../../web/src/fuel.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type CarFile } from '../../web/src/sim.ts';
import { vehicleOf, type Setup } from '../../web/src/vehicles.ts';
import { KIND, TRUCK as HEAVY } from './which.ts';

const mine: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8')), of = (id: string) => PRESETS.find(p => p.id === id)!, tank = tankOf(KIND)!;
const flat = { ...of('drive'), boxes: [], poles: [], ramps: [], breakables: undefined, yard: false }, real: Setup = { vehicle: KIND, aids: 'all', manual: false };
const drive = (setup?: Setup, kmh = 0) => Sim.create(mine, flat, kmh, DT, false, { x: 0, y: 0, heading: 0 }, undefined, setup);
/** Drives on at a steady speed. */
function cruise(sim: Sim, kmh: number, seconds: number) { let more = 0; for (let k = 0; k < seconds * 20; k++) { const v = sim.stats().forward * 3.6, e = (kmh - v) * 0.15; more = Math.max(0, Math.min(0.6, more + e * 0.02)); sim.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, e + more)) }); sim.step(100); } }

test('a steady 100 km/h uses about what such a car really uses, and more at full gas', async t => {
  const LIKELY: Record<string, [number, number]> = { sedan: [4.5, 9], sports: [6, 13], hatch: [3.5, 8], suv: [6, 13], pickup: [6, 15], muscle: [6, 16], van: [4.5, 13], towtruck: [6, 19], rally: [5, 12], buggy: [4, 11], proto: [6, 22], truck: [17, 42], bus: [18, 45], firetruck: [18, 56], limo: [13, 27] }; // L, or kWh, per 100 km
  for (const [name, setup, top] of [['realistic', real, 1], ['easy', undefined, 1.6]] as const) {
    const sim = await drive(setup, HEAVY ? 80 : 95), at = HEAVY ? 80 : 100; sim.fuel(true); cruise(sim, at, 8); const a = sim.stats(), x = sim.of(0).x; cruise(sim, at, 8); const b = sim.stats(), used = (a.fuel - b.fuel) / (sim.of(0).x - x) * 1e5, [low, high] = LIKELY[KIND];
    t.diagnostic(`${name}: ${used.toFixed(1)} ${tank.electric ? 'kWh' : 'L'} per 100 km at ${(b.forward * 3.6).toFixed(0)} km/h, the gauge says ${(b.sips / b.forward * 1e5).toFixed(1)}`); assert.ok(used > low / top && used < high * top, used.toFixed(1)); assert.ok(b.drips === 0);
    sim.controls({ ...NO_INPUT, gas: 1 }); sim.step(4000); const full = sim.stats().sips; assert.ok(full > b.sips * (HEAVY ? 1.5 : 2), `${full} against ${b.sips}`);
    sim.controls(NO_INPUT); sim.step(6000); assert.ok(sim.stats().sips < b.sips * 0.25, 'off the gas it needs next to nothing');
  }
});

test('ten times as fast means ten times as much; standing it idles', async () => {
  const used = []; for (const haste of [1, 10]) { const sim = await drive(real); sim.fuel(true, haste); sim.controls({ ...NO_INPUT, gas: 1 }); sim.step(6000); used.push(tank.size - sim.stats().fuel); }
  assert.ok(used[0] > 0 && Math.abs(used[1] / used[0] - 10) < 0.2, used.join());
  const sim = await drive(real); sim.fuel(true); sim.controls({ ...NO_INPUT, handbrake: 1 }); sim.step(4000); const a = sim.stats().fuel; sim.step(10000); const hour = (a - sim.stats().fuel) / 5 * 3600; assert.ok(tank.electric ? hour < 1 : hour > 0.2 && hour < (HEAVY ? 5 : 3), `${hour.toFixed(2)} an hour`);
});

test('with an empty tank the engine stops, and with new fuel it runs again', async () => {
  for (const setup of [real, undefined]) {
    const sim = await drive(setup, 60); sim.fuel(true); sim.drain(tank.electric ? 0.004 : 0.003); sim.controls({ ...NO_INPUT, gas: 1 }); sim.step(12000); const a = sim.stats(); assert.ok(a.fuel < 0.05); assert.equal(a.engine, 0); const v = a.forward; sim.step(6000); assert.ok(sim.stats().forward < v - 0.3, 'it only rolls');
    sim.fill(0.5); sim.step(12000); const b = sim.stats(); assert.ok(b.fuel > 1.5 && b.engine > (tank.electric ? 0.5 : 0.95), `${b.fuel}, ${b.engine}`); assert.ok(b.forward > 5); sim.fill(0); const f = sim.stats().fuel; sim.step(200); assert.ok(sim.stats().fuel <= f);
    sim.fill(500); sim.step(2000); assert.ok(sim.stats().fuel <= tank.size && sim.stats().fuel > tank.size - 1, 'not more than it holds'); sim.fuel(false); sim.drain(0); sim.step(400); assert.equal(sim.stats().fuel, -1); assert.ok(sim.stats().engine > 0.95, 'switched off it is as before');
  }
});

test('a hard hit tears the tank, ordinary driving and light hits do not', { skip: tank.electric && 'nothing runs out of a battery' }, async t => {
  assert.ok(aroundTank(mine).length > (HEAVY ? 30 : 40));
  const back = async (id: string, kmh: number) => { const sim = await Sim.create(mine, of(id), kmh); sim.fuel(true); sim.step(3000); return sim; }, tough = tank.tough >= 1.3; // a truck's hangs at its left side, and racing cars have a safety tank
  for (const [id, kmh] of [['wall', 56], ['rear', 20], ['roll', 60]] as const) { const s = (await back(id, kmh)).stats(); assert.equal(s.drips, 0, `${id} ${kmh}: ${s.drips}`); }
  const [id, light, hard] = HEAVY ? ['side', 60, 90] as const : KIND === 'buggy' || KIND === 'proto' ? ['rear', 85, 120] as const : ['rear', 50, 100] as const, a = (await back(id, light)).stats(), sim = await back(id, hard), b = sim.stats();
  t.diagnostic(`${id}: ${(a.drips * 60).toFixed(1)} L a minute after ${light} km/h, ${(b.drips * 60).toFixed(1)} after ${hard} km/h`); assert.ok(b.drips > a.drips && b.drips > 0.1 && b.drips < 1.2); if (!tough) assert.ok(a.drips > 0);
  const before = sim.stats().fuel; sim.step(4000); assert.ok(Math.abs(before - sim.stats().fuel - b.drips * 2) < 0.2 * b.drips); sim.drain(tank.size * 0.1); sim.step(100); assert.ok(sim.stats().drips < b.drips * 0.5, 'the less there is, the slower it runs'); sim.drain(0.01); sim.step(2000); assert.equal(sim.stats().fuel, 0); sim.step(80); assert.equal(sim.stats().drips, 0);
});

test('with fuel the car moves and bends to the last bit as without', async () => {
  for (const setup of [real, undefined]) { const ends = []; for (const on of [false, true]) { const sim = await drive(setup, 40); if (on) sim.fuel(true, 10); sim.controls({ ...NO_INPUT, gas: 1, steer: 0.3 }); sim.step(6000); sim.controls({ ...NO_INPUT, brake: 1 }); sim.step(2000); ends.push([...sim.positions()].join()); } assert.equal(ends[0], ends[1]); }
  const hits = []; for (const on of [false, true]) { const sim = await Sim.create(mine, of('rear'), 90); if (on) sim.fuel(true); sim.step(2000); hits.push([...sim.positions()].join()); } assert.equal(hits[0], hits[1]);
});

test('every vehicle but the armored one has a tank, inside its body, and one of its own fuel', () => {
  for (const id of ['sedan', 'sports', 'hatch', 'suv', 'pickup', 'van', 'muscle', 'towtruck', 'rally', 'buggy', 'proto', 'limo', 'truck', 'bus', 'firetruck']) { const q = tankOf(id)!; assert.ok(q.size >= 40 && q.joule > (id === 'limo' ? 3e6 : 8e6) && vehicleOf(id), id); assert.equal(q.electric, id === 'limo'); } assert.equal(tankOf('tank'), undefined); assert.equal(tankOf('truck')!.fuel, 'Diesel');
  const { at, half } = placeOfTank(mine), body = mine.nodes.filter(n => n.part === 'body').map(n => n.pos); for (const k of [0, 1, 2]) { assert.ok(at[k] - half[k] > Math.min(...body.map(p => p[k])) - 0.05 && at[k] + half[k] < Math.max(...body.map(p => p[k])) + 0.05, `${k}`); }
});
