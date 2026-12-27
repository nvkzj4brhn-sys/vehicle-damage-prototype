// Fire: when leaking fuel is lit, how flames run along it, how a car burns out, what puts it out, and that nothing changes for a car that does not burn.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BODY, Fire, lean, POOL, swapped, wide, type Ease, type Fuelled } from '../../web/src/fire.ts';
import { tankOf } from '../../web/src/fuel.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Sim, type CarFile } from '../../web/src/sim.ts';
import { KIND } from './which.ts';

const mine: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8')), tank = tankOf(KIND)!, of = (id: string) => PRESETS.find(p => p.id === id)!;
const everyone = (sim: Sim) => () => Array.from({ length: sim.carCount }, (_, k): Fuelled => ({ car: k, key: `c${k}`, vehicle: sim.fileOf(k).name, file: sim.fileOf(k) }));
const TEARS = ['truck', 'bus', 'firetruck'].includes(KIND) ? ['side', 90] as const : KIND === 'buggy' || KIND === 'proto' ? ['rear', 120] as const : KIND === 'limo' ? ['wall', 110] as const : ['rear', 80] as const;
async function crash(ease: Ease, seconds: number, seed = 1, each?: (t: number, sim: Sim, f: Fire) => void | boolean) {
  const sim = await Sim.create(mine, of(TEARS[0]), TEARS[1]); sim.fuel(true); const f = new Fire(seed); f.ease = ease; for (let t = 0; t < seconds; t += 0.01) { sim.step(20); f.step(0.01, sim, everyone(sim)); if (each?.(t, sim, f)) break; } return { sim, f };
}

test('after a crash that tears the tank the car burns out, and its engine and tires with it', async t => {
  let lit = -1, half = -1, out = -1; const seen: number[] = [];
  const { sim, f } = await crash('always', 170, 1, (at, sim, f) => { const s = f.of(0); if (!s) return; if (s.lit >= 0 && lit < 0) lit = at; if (s.heat > 0.5 && half < 0) half = at; if (s.popped && !seen.includes(s.popped)) seen.push(s.popped); if (lit >= 0 && at - lit < 0.5) assert.ok(sim.stats().engine >= 0); if (lit >= 0 && s.lit < 0 && s.char >= 1) { out = at; return true; } });
  const a = sim.stats(); t.diagnostic(`burns after ${lit.toFixed(1)} s, well alight after ${half.toFixed(1)}, out after ${out.toFixed(0)}; ${seen.length} times a tire burst`);
  assert.ok(lit > 0 && lit < 16 && half - lit > 2 && half - lit < 9 && out - lit > 80 && out - lit < 130); assert.equal(a.engine, 0); assert.ok(Math.max(a.air0, a.air1, a.air2, a.air3) < 0.01); assert.ok(seen.length >= 3, 'one after the other'); assert.ok(tank.electric || a.fuel < 0.5, `${a.fuel} left`); assert.equal(f.of(0)!.char, 1);
  for (let k = 0; k < 200; k++) f.step(0.05, sim, everyone(sim)); assert.equal(f.of(0)!.lit, -1, 'what is burnt does not burn again');
});

test('a car that does not burn drives and crashes exactly as before', async () => {
  const bare = await Sim.create(mine, of(TEARS[0]), TEARS[1]); bare.fuel(true); for (let k = 0; k < 300; k++) bare.step(20);
  const { sim, f } = await crash('never', 2.995); assert.equal(f.burning, false); assert.equal(f.pack(), undefined); assert.deepEqual([...sim.positions()], [...bare.positions()]);
  let same = true; const calm = await Sim.create(mine, of('drive'), 60), other = await Sim.create(mine, of('drive'), 60), g = new Fire(3); g.ease = 'always'; for (const s of [calm, other]) s.fuel(true); for (let k = 0; k < 150; k++) { calm.step(20); other.step(20); g.step(0.01, other, everyone(other)); same &&= calm.positions()[0] === other.positions()[0]; } assert.ok(same && !g.burning, 'without a leak nothing burns, however easily it would');
});

/** A physics that says only what it is told: for the rules alone. */
interface Body { x: number; y: number; z: number; vx: number; g: number; hole: number; broken: number; heat: number }
function rules(ease: Ease, seed: number, cars: Partial<Body>[], names: string[] = cars.map(() => 'sedan')) {
  const all = cars.map(c => ({ x: 0, y: 0, z: 0, vx: 0, g: 0, hole: 0, broken: 0, heat: 80, ...c })), file = JSON.parse(readFileSync(new URL('../../cars/sedan.json', import.meta.url), 'utf8')) as CarFile, burnt: number[][] = cars.map(() => [0, 0]);
  const sim = { carCount: 0, of: (k: number) => ({ ...all[k], vy: 0, hx: 1, hy: 0, touched: true }), tinder: (k: number) => ({ hole: all[k].hole, drips: 0, fuel: -1, heat: all[k].heat, health: 1, z: 0 }), burn: (k: number, e: number, t: number) => { burnt[k] = [e, t]; }, drain: () => {} } as unknown as Sim;
  const f = new Fire(seed); f.ease = ease; const list = names.map((vehicle, car): Fuelled => ({ car, key: `k${car}`, vehicle, file })); return { f, all, burnt, run: (s: number, each?: () => void) => { for (let t = 0; t < s; t += 0.05) { f.step(0.05, sim, () => list); each?.(); } } };
}
const TORN = 1.5e-3;

test('others leak when they are hit, also if nothing may burn: from behind out of the tank, from any side out of a fuel line', async t => {
  const rows: string[] = []; for (const [id, kmh] of [['rearend', 80], ['tbone', 80], ['headon', 45], ['rearend', 8]] as const) {
    let n = 0, most = 0; const sim = await Sim.create(mine, of(id), kmh, undefined, false, undefined, undefined, undefined, [JSON.parse(readFileSync(new URL('../../cars/sedan.json', import.meta.url), 'utf8'))]); sim.fuel(true); const all = [1, 2, 3, 4, 5, 6, 7, 8].map(s => { const f = new Fire(s * 991); f.ease = 'never'; return f; });
    for (let k = 0; k < 200; k++) { sim.step(20); for (const f of all) f.step(0.01, sim, everyone(sim)); } for (const f of all) { const l = f.leaks(); if (l) { assert.equal(l.length, 2, 'only the other car: ones own fuel is counted by the physics'); assert.equal(l[0], 1); n++; most = Math.max(most, l[1] * 60); } assert.equal(f.pack(), undefined); assert.equal(f.burning, false); }
    rows.push(`${id} ${kmh}: ${n} of 8, up to ${most.toFixed(1)} L a minute`); if (kmh === 8) assert.equal(n, 0); else assert.ok(n >= 4 && most > 1 && most < 80, rows.at(-1));
  }
  t.diagnostic(rows.join('; '));
});

test('how often a torn tank burns: hardly ever as in reality, less than half the time as it is set, and nearly always', t => {
  const share = (ease: Ease, name = 'sedan') => { let n = 0; for (let s = 1; s <= 300; s++) { const r = rules(ease, s * 7919, [{ hole: TORN, heat: 80 }], [name]); r.run(6); n += +r.f.burning; } return n / 300; }, [never, rarely, sometimes, always, diesel] = [share('never'), share('rarely'), share('sometimes'), share('always'), share('sometimes', 'truck')];
  t.diagnostic(`${[never, rarely, sometimes, always].map(v => (v * 100).toFixed(0) + ' %').join(', ')}; diesel ${(diesel * 100).toFixed(0)} %`); assert.equal(never, 0); assert.ok(rarely > 0 && rarely < 0.08); assert.ok(sometimes > 0.28 && sometimes < 0.55); assert.ok(always > 0.97); assert.ok(diesel < sometimes * 0.5);
});

test('flames run back along a trail of fuel and catch up with the car that lost it', () => {
  const r = rules('always', 5, [{ hole: 6e-4 }]); r.f.ease = 'rarely'; (r.f as unknown as { dice: () => number }).dice = () => 0.999; // nothing lights by itself
  r.run(4, () => { r.all[0].x += 0.25; }); assert.equal(r.f.burning, false); const long = r.all[0].x; assert.ok(r.f.spilled > 0.5); (r.f as unknown as { dice: () => number }).dice = () => 0.5; const p = (r.f as unknown as { pools: { x: number; y: number; z: number }[] }).pools; assert.ok(p.length > 10); r.f.spark(p[0].x, p[0].y, 0, 0.5);
  assert.ok(r.f.burning && r.f.of(0)!.lit < 0); let took = 0; r.run(20, () => { if (r.f.of(0)!.lit < 0) took += 0.05; }); assert.ok(r.f.of(0)!.lit >= 0, 'the car burns'); assert.ok(took > long / 8 && took < long / 2, `${long.toFixed(0)} m in ${took.toFixed(1)} s`);
});

test('a fire spreads to a car right beside it, not to one further away; a few drops burn off without harm', () => {
  const r = rules('always', 2, [{ hole: TORN }, { x: 0.5, y: 2.4 }, { x: 0, y: -9 }]); let at = -1, time = 0; r.run(60, () => { time += 0.05; if (r.f.of(1)!.lit >= 0 && at < 0) at = time; }); assert.ok(at > 6 && at < 30, `after ${at.toFixed(1)} s`); assert.equal(r.f.of(2)!.lit, -1); assert.ok(r.burnt[0][0] > 0.9 && r.burnt[2][0] === 0);
  const few = rules('always', 2, [{ hole: TORN }]); few.run(3.2); if (few.f.of(0)!.lit < 0) few.f.light(0); few.all[0].hole = 0; few.f.of(0)!.hole = 0; few.f.of(0)!.heat = 0.15; few.run(6); assert.equal(few.f.of(0)!.lit, -1); assert.ok(few.f.of(0)!.char < 0.1);
});

test('water puts it out: a ford, or a jet from outside', () => {
  const r = rules('always', 4, [{ hole: TORN }]); r.f.water = z => z < -1; r.run(5); assert.ok(r.f.of(0)!.lit >= 0); r.all[0].z = -2; r.run(0.2); assert.equal(r.f.of(0)!.lit, -1);
  const q = rules('always', 4, [{ hole: TORN }]); q.run(15); assert.ok(q.f.of(0)!.heat > 0.8); let s = 0; while (q.f.burning && s < 20) { assert.ok(q.f.douse(0, 0, 2, 0.05)); q.run(0.05); s += 0.05; } assert.ok(s > 2 && s < 9, `out after ${s.toFixed(1)} s`); assert.equal(q.f.douse(50, 0, 2, 0.05), false);
});

test('a battery smokes before it burns, and only after a very hard crash', () => {
  const light = rules('always', 1, [{ vx: 9, broken: 40 }], ['limo']); light.run(0.4); light.all[0].vx = 0; light.run(30); assert.equal(light.f.pack(), undefined);
  const hard = rules('always', 1, [{ vx: 22, broken: 40 }], ['limo']); hard.run(0.4); hard.all[0].vx = 0; hard.run(2); const l = hard.f.pack()!; assert.deepEqual([...l.slice(0, 3)], [1, 0, 0]); assert.equal(l[5], 1); hard.run(16); assert.ok(hard.f.of(0)!.lit >= 0); assert.equal(hard.f.pack()![5], 0);
});

test('the list for the picture, and what of it a second player gets', () => {
  const r = rules('always', 2, [{ hole: TORN }, { x: 30, hole: TORN }]); r.run(12, () => { r.all[0].x += 0.4; }); const l = r.f.pack()!; assert.equal(l[0], 2); assert.equal((l.length - 1 - 2 * BODY) % POOL, 0); assert.ok(l.every(Number.isFinite)); const small = lean(l); assert.ok(small.length <= 1 + 2 * BODY + 30 * POOL && small.length > 1 + 2 * BODY); assert.ok(JSON.stringify(small).length < 1900);
  const s = swapped(l)!; assert.equal(s[1], 1 - l[1]); assert.equal(s[1 + BODY], 1 - l[1 + BODY]); assert.equal(s[2], l[2]); assert.ok(wide(0.5) > wide(0.05));
});
