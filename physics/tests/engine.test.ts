import { carOf } from '../../web/src/garage/index.ts';
// Engines from the workshop: they come out like real ones of the same measures, every part does what it says, and the car drives with them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHASSIS, CHOICES, cleanDesign, COUNTS, IDEAS, MEASURES, optionsOf, OWN, possible, type EngineDesign } from '../../web/src/engine/design.ts';
import { coolOf, engineFor, fits } from '../../web/src/engine/fit.ts';
import { apply, GROUPS, has, strengthened, suits, taken } from '../../web/src/engine/packages.ts';
import { analyse, voiceOf } from '../../web/src/engine/model.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { cleaned, type Upgrades } from '../../web/src/upgrades.ts';
import { adapt, tuneOf, vehicleOf } from '../../web/src/vehicles.ts';
import { carFor, KIND, TRUCK as isTruck } from './which.ts';

const once = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' && 'not about the car' }, driven = { skip: !OWN[KIND] && 'no engine to replace' };
const make = (d: Partial<EngineDesign>, own = OWN.sedan) => analyse(cleanDesign({ ...own, ...d }, own), { cool: 1000 });

test('engines known from the road: power and torque', once, t => {
  const real: [string, Partial<EngineDesign>, number, number][] = [
    ['inline six, 3.0', { cylinders: '6', bore: 84, stroke: 89.6, squeeze: 10.2, timing: 'both', duration: 240, runner: 480, manifold: 'two', throttle: 74, pipe: 70, headers: 'short', fuel: 'p98' }, 231, 300],
    ['four for high revs, 2.0', { ...IDEAS[1][2], squeeze: 11 }, 240, 208],
    ['pushrod V8, 6.2', { ...IDEAS[4][2], bore: 103.5 }, 436, 575],
    ['V8 for the track, 4.5', { ...IDEAS[6][2] }, 570, 540],
    ['turbo four, 2.0', { bore: 82.5, stroke: 93, squeeze: 9.6, blower: 'turbo', boost: 1.2, turboSize: 80, injection: 'direct', timing: 'both', duration: 226, pipe: 70, throttle: 60, runner: 380, fuel: 'p98' }, 245, 370],
    ['two turbos, inline six, 3.0', { cylinders: '6', block: 'iron', bore: 86, stroke: 86, squeeze: 8.5, blower: 'twin', boost: 0.75, limit: 7000, duration: 236, timing: 'fixed', pipe: 76, throttle: 75, fuel: 'p98', runner: 400 }, 320, 440],
    ['small four, 1.8', { bore: 81, stroke: 87.3, squeeze: 10.6, duration: 232, limit: 6700, pipe: 52, throttle: 55 }, 140, 174],
    ['diesel six, 3.0', { ...IDEAS[11][2], blower: 'vgt', boost: 1.7 }, 258, 560], ['truck diesel, 12.7', { ...OWN.truck }, 510, 2550],
  ];
  for (const [name, d, hp, torque] of real) { const r = make(d); t.diagnostic(`${name}: ${r.hp.toFixed(0)} hp (real ${hp}), ${r.torque.toFixed(0)} N m (real ${torque})`); assert.ok(Math.abs(r.hp / hp - 1) < 0.16 && Math.abs(r.torque / torque - 1) < 0.16, name); }
  for (const id of CHASSIS) { const r = engineFor(id, OWN[id]), v = vehicleOf(id), curve = v.engine.torque, most = Math.max(...curve); t.diagnostic(`${id}: ${r.hp.toFixed(0)} hp, ${r.torque.toFixed(0)} N m (the car has ${most}), ${r.mass.toFixed(0)} kg, ${r.size.join(' x ')} mm`); assert.ok(fits(id, OWN[id]) && r.worst < 1 && r.frail === 0 && Math.abs(r.torque / most - 1) < (id === 'proto' ? 0.25 : 0.2), id); }
});

test('what each part does', once, t => {
  const base = make({}), hp = (d: Partial<EngineDesign>, own?: EngineDesign) => make(d, own).hp, low = (d: Partial<EngineDesign>) => { const r = make(d); return r.curve.find(p => p.rpm >= 1800)!.torque; };
  assert.ok(hp({ duration: 276, limit: 7600 }) > base.hp && low({ duration: 290 }) < low({}), 'long cams: more at the top, less below');
  assert.ok(hp({ throttle: 38 }) < base.hp * 0.95 && hp({ pipe: 38 }) < base.hp && hp({ ports: 'cnc' }) > base.hp);
  assert.ok(make({ timing: 'switch', duration: 270 }).curve[8].torque > make({ timing: 'fixed', duration: 270 }).curve[8].torque);
  const knocks = make({ squeeze: 13.5 }), better = make({ squeeze: 13.5, fuel: 'e85' }); assert.ok(knocks.notes.some(n => /knock/.test(n)) && better.hp > knocks.hp * 1.03 && !better.notes.some(n => /knock/.test(n)));
  const turbo = { blower: 'turbo', boost: 1, squeeze: 9, fuel: 'p98' }, small = make({ ...turbo, turboSize: 70 }), large = make({ ...turbo, turboSize: 140 }), hot = make({ ...turbo, cooler: 'none' }), cool = make({ ...turbo, cooler: 'water' });
  assert.ok(small.spool < large.spool && small.lag < large.lag && large.hp > small.hp && cool.hp > hot.hp && small.blown > 0.2); assert.equal(base.blown, 0);
  assert.ok(make({ ...turbo, antilag: 'on' }).lag < make(turbo).lag && make({ ...turbo, bearing: 'ball' }).spool < make(turbo).spool); assert.ok(make({ blower: 'screw', boost: 0.6, squeeze: 9 }).lag === 0);
  const load = (r: ReturnType<typeof make>, id: string) => r.loads.find(l => l.id === id)!.share, fast = { limit: 9500 }; assert.ok(load(make(fast), 'rods') > 1 && load(make({ ...fast, rods: 'titan' }), 'rods') < 0.9 && make(fast).frail > 0 && make(fast).life < base.life / 2);
  assert.ok(load(make({ ...fast, springs: 'air' }), 'valves') < 0.8 && load(make({ ...turbo, boost: 2.2, gasket: 'fibre' }), 'gasket') > 1);
  assert.ok(make({ block: 'iron' }).mass > base.mass + 15 && make({ flywheel: 40 }).flywheel < base.flywheel && make({ silencer: 'open' }).loud > base.loud);
  const diesel = make({ fuel: 'diesel', squeeze: 17, blower: 'turbo', boost: 1.4, mix: 1.3, limit: 4600 }); assert.ok(diesel.torque > base.torque && diesel.thirst < base.thirst); assert.ok(make({ fuel: 'diesel', squeeze: 9 }).hp < diesel.hp * 0.4, 'it does not light');
  for (const [k, c] of Object.entries(CHOICES)) if (c.tab !== 'looks' && possible(cleanDesign({ ...OWN.sedan, blower: 'turbo' }), k as keyof typeof CHOICES)) { // the dearer choice costs more
    const list = optionsOf({ ...OWN.sedan, blower: 'turbo' } as EngineDesign, k as keyof typeof CHOICES), dear = [...list].sort((a, b) => b[3] - a[3])[0]; if (dear[3] > 0) assert.ok(make({ blower: 'turbo', [k]: dear[0] }).price > make({ blower: 'turbo', [k]: list[0][0] }).price, k);
  }
});

test('less piston wear and better cooling: every such part helps, and none changes an engine without it', once, () => {
  const share = (r: ReturnType<typeof make>, id: string) => r.loads.find(l => l.id === id)!.share, turbo = { blower: 'turbo', boost: 1.2, squeeze: 9.5, fuel: 'p98' }, hard = { ...turbo, limit: 7400, stroke: 100 }, base = make(hard);
  for (const [k, id] of [['skirts', 'wear'], ['rings', 'wear'], ['liners', 'wear'], ['oil', 'wear'], ['jets', 'pistons'], ['crowns', 'pistons'], ['mist', 'pistons'], ['oilCooler', 'heat'], ['radiator', 'heat'], ['fan', 'heat'], ['coolant', 'heat'], ['cap', 'heat'], ['pump', 'heat']] as const) {
    let last = share(base, id); for (const [v] of CHOICES[k].of.slice(1)) { const r = make({ ...hard, [k]: v }), now = share(r, id); assert.ok(now < last - 0.002, `${k} ${v}: ${now} after ${last}`); assert.ok(r.price > base.price && r.hp >= base.hp * 0.98, `${k} ${v}`); if (id === 'wear') assert.ok(r.life >= base.life && r.drag < base.drag); last = now; }
  }
  const best = { skirts: 'carbon', rings: 'nitride', liners: 'plasma', oil: 'race', jets: 'two' }, worn = make({ limit: 7600 }), saved = make({ limit: 7600, ...best }); assert.ok(share(worn, 'wear') > 1.02 && worn.frail > 0 && share(saved, 'wear') < 0.95, 'an engine that wears out lasts with them');
  assert.ok(make({ ...turbo, jets: 'two', mist: 'yes', squeeze: 12 }).hp > make({ ...turbo, squeeze: 12 }).hp * 1.02, 'cooler pistons and air: it knocks later'); assert.equal(make({ mist: 'yes' }).price, make({}).price, 'no water injection without boost');
  const old: Record<string, unknown> = { ...OWN.sedan }; for (const k of ['crowns', 'skirts', 'rings', 'liners', 'jets', 'mist', 'oil', 'fan', 'coolant', 'cap']) delete old[k]; assert.deepEqual(cleanDesign(old), OWN.sedan, 'engines saved before these parts are as they were');
});

test('quick tuning: every package fits every car, holds, and does what it says; what the garage has fitted is taken over', once, t => {
  const find = (g: string, p: string) => GROUPS.find(q => q.id === g)!.packs.find(q => q.id === p)!;
  for (const c of CHASSIS) {
    const own = OWN[c], base = engineFor(c, own);
    for (const g of GROUPS) if (suits(own, g)) for (const p of g.packs) { if (p.not?.(own)) continue; const d = apply(c, own, p), r = engineFor(c, d); assert.ok(fits(c, d) && r.frail === 0 && r.worst <= 1.02, `${c} ${g.id} ${p.id}: ${r.worst.toFixed(2)}`); assert.ok(has(c, d, p), `${c} ${g.id} ${p.id}`); if (p.id === 'own') assert.ok(has(c, own, p) && Math.abs(r.hp / base.hp - 1) < 0.01); }
    const all: Upgrades = { engine: 'turbo', intake: 'race', pipes: 'race', camshaft: 'race', revs: 'race', flywheel: 'race', nitro: 'large', idle: 1500 }, d = taken(c, all), r = engineFor(c, d); t.diagnostic(`${c}: ${base.hp.toFixed(0)} hp, with everything from the garage ${r.hp.toFixed(0)} hp up to ${r.redline} rpm, idles at ${r.idle}`);
    assert.ok(fits(c, d) && r.worst <= 1.05 && r.hp > base.hp * 1.3 && r.redline > base.redline && r.idle > base.idle * 1.5 && r.flywheel < base.flywheel * 1.6); assert.equal(taken(c, {}), own);
    const again = taken(c, { own: d, idle: 200 }); assert.deepEqual({ ...again, idle: 0 }, { ...d, idle: 0 }); assert.ok(again.idle >= d.idle);
  }
  const hp = (g: string, p: string) => engineFor('sedan', apply('sedan', OWN.sedan, find(g, p))).hp, own = engineFor('sedan', OWN.sedan).hp; for (const [g, p] of [['charge', 'blower'], ['charge', 'large'], ['map', 'race'], ['intake', 'cold'], ['intake', 'race'], ['exhaust', 'race'], ['cam', 'race']]) assert.ok(hp(g, p) > own * 1.02, p);
  const weak = cleanDesign({ ...OWN.sedan, blower: 'turbo', boost: 2, squeeze: 9.5, limit: 8200 }), firm = strengthened('sedan', weak); assert.ok(engineFor('sedan', weak).worst > 1.2 && engineFor('sedan', firm).worst <= 1.02 && engineFor('sedan', firm).frail === 0); assert.equal(firm.boost, 2);
  const gas = make({ nitrous: 'wet', bottle: 'large' }); assert.ok(gas.nitro > 0.3 && gas.nitroFor === 14 && gas.loads[0].share > make({}).loads[0].share && make({}).nitro === 0 && make({ nitrous: 'wet', fuel: 'diesel', squeeze: 17 }).nitro === 0);
  const tune = tuneOf(vehicleOf('sedan'), { aids: 'all', manual: false, more: { own: cleanDesign({ ...OWN.sedan, nitrous: 'wet', bottle: 'large', idle: 2400 }) } }); assert.ok(tune.nitro > 0.3 && tune.nitroFor === 14 && tune.idle === 2400);
});

test('any engine there can be: finite, never negative, and the eight points match the curve', once, t => {
  let seed = 7, most = 0, off = 0; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  for (let i = 0; i < 3000; i++) {
    const d: Record<string, unknown> = { name: 'x', layout: pick(Object.keys(COUNTS)) }; for (const [k, c] of Object.entries(CHOICES)) d[k] ??= pick((c.of as readonly unknown[]).map(o => (o as string[])[0])); for (const [k, m] of Object.entries(MEASURES)) d[k] = m.from + r() * (m.to - m.from);
    const e = cleanDesign(d), q = analyse(e), all = [q.torque, q.hp, q.mass, q.price, q.heat, q.life, q.flywheel, q.drag, q.lag, q.spool, q.frail, ...q.size, ...q.eight, ...q.loads.map(l => l.share), ...q.curve.flatMap(p => [p.torque, p.boost, p.fill])];
    assert.ok(all.every(n => Number.isFinite(n) && n >= 0), JSON.stringify(e)); assert.ok(q.mass > 45 && q.flywheel > 0.03 && q.idle < q.redline); assert.deepEqual(cleanDesign(e), e);
    let peak = 0; for (let x = 0; x < 7; x += 0.05) { const k = Math.floor(x); peak = Math.max(peak, (q.eight[k] + (x - k) * (q.eight[k + 1] - q.eight[k])) * x / 7 * q.redline / 7120.9); } if (q.hp > 60) off = Math.max(off, Math.abs(peak / q.hp - 1)); most = Math.max(most, q.hp);
    const v = voiceOf(e, q); assert.ok(v.at[0] > 100 && v.at[1] > v.at[0]);
  }
  t.diagnostic(`strongest ${most.toFixed(0)} hp; the physics' power is at most ${(off * 100).toFixed(0)}% off`); assert.ok(off < 0.02);
  assert.deepEqual(cleanDesign({ bore: 'x', layout: 'y', cylinders: 5 }), cleanDesign({})); assert.equal(cleanDesign({ layout: 'boxer', cylinders: '5' }).cylinders, '4');
});

const V = vehicleOf(KIND), flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, TRUCK = isTruck;
const start = async (own: EngineDesign | undefined, more: Upgrades = {}, speed = 0) => { const s = await Sim.create(carFor(KIND), flat, speed, DT, false, undefined, undefined, { vehicle: KIND, aids: 'all', manual: false, more: { ...more, own } }); s.step(speed ? 600 : 2000); return s; };
const quick = (s: Sim) => Math.hypot(s.forces()[3], s.forces()[4]) * 3.6;
function sprint(s: Sim, to: number) { s.controls({ ...NO_INPUT, gas: 1 }); for (let t = 0; t < 40; t += 0.05) { if (quick(s) >= to) return t; s.step(100); } return Infinity; }
const strong = () => cleanDesign(TRUCK ? { ...OWN[KIND], boost: 3, turboSize: 110, radiator: 'race', block: 'billet' } : KIND === 'hatch' ? IDEAS[1][2] : KIND === 'rally' ? { ...OWN.rally, boost: 1.9 } : KIND === 'sports' || KIND === 'muscle' ? IDEAS[9][2] : KIND === 'van' || KIND === 'towtruck' ? { ...OWN[KIND], boost: 2.6, turboSize: 120, radiator: 'race' } : KIND === 'proto' ? { ...OWN.proto, bore: Math.min(110, (OWN.proto.bore ?? 90) + 6) } : IDEAS[3][2]);

test('in the car: it pulls as calculated, weighs what it weighs, and nothing comes loose', driven, async t => {
  const to = TRUCK ? 60 : KIND === 'sports' || KIND === 'muscle' ? 180 : KIND === 'proto' ? 250 : 100, d = strong(), a = sprint(await start(undefined), to), b = sprint(await start(OWN[KIND]), to), s = await start(d), c = sprint(s, to), e = engineFor(KIND, d);
  t.diagnostic(`0-${to}: as built ${a.toFixed(1)} s, own copy ${b.toFixed(1)} s, ${d.name} (${e.hp.toFixed(0)} hp, ${e.mass.toFixed(0)} kg) ${c.toFixed(1)} s`); assert.ok(fits(KIND, d) && Math.abs(b / a - 1) < 0.25 && c < b);
  const sum = (more: Upgrades) => adapt(carFor(KIND), V, more).nodes.reduce((m, n) => m + n.mass, 0), extra = sum({ own: d }) - sum({}); assert.ok(Math.abs(extra - (e.mass - engineFor(KIND, OWN[KIND]).mass)) < 1, `${extra}`);
  for (const steer of [0.6, -0.6]) { s.controls({ ...NO_INPUT, steer, gas: 0.6 }); s.step(1500); } s.controls({ ...NO_INPUT, brake: 1 }); for (let k = 0; k < 200 && quick(s) > 1; k++) s.step(100); t.diagnostic(`afterwards ${quick(s).toFixed(1)} km/h, dent ${(s.stats().dent * 100).toFixed(1)} cm`); assert.equal(s.stats().brokenBeams, 0); assert.ok(quick(s) < 1 && s.stats().dent < 0.06); assert.ok(DT * s.maxFrequency() < 1.8);
  assert.deepEqual(cleaned(V, { own: d, engine: 'turbo' }), { own: d }); assert.deepEqual(cleaned(V, { own: { ...d, layout: 'v', cylinders: '16', bore: 145, stroke: 170 } }), {}, 'too large for the car');
  const plainTune = tuneOf(V, { aids: 'all', manual: false }); assert.ok(!('blown' in plainTune) && !('frail' in plainTune) && !('discs' in plainTune));
});

test('the heaviest and the lightest engine stand still and survive a drive', driven, async t => {
  const light = cleanDesign({ ...IDEAS[0][2], block: 'mag', cylinders: '2' }), heavy = cleanDesign(TRUCK ? { ...OWN[KIND], block: 'iron' } : KIND === 'hatch' ? { ...OWN.hatch, cylinders: '4', block: 'iron', headMetal: 'iron', bore: 90, stroke: 88, blower: 'roots', boost: 0.4 } : KIND === 'rally' ? { ...OWN.suv, headMetal: 'iron', bore: 90 } : { ...OWN.suv, layout: 'v', angle: 60, cylinders: '8', headMetal: 'iron', bore: 100, stroke: 90 });
  for (const d of [light, heavy]) {
    assert.ok(fits(KIND, d), `${engineFor(KIND, d).size}`); const s = await start(d), p = s.forces(); assert.ok(s.stats().plastic < 50); s.step(4000); const f = s.forces(); assert.ok(Math.hypot(f[0] - p[0], f[1] - p[1]) < 0.04 && Math.hypot(f[3], f[4], f[5]) < 0.03);
    sprint(s, TRUCK ? 40 : 90); s.controls({ ...NO_INPUT, brake: 1, steer: 0.4 }); s.step(6000); t.diagnostic(`${engineFor(KIND, d).mass.toFixed(0)} kg: bent ${s.stats().plastic.toFixed(0)} J`); assert.equal(s.stats().brokenBeams, 0); assert.ok(s.stats().dent < 0.06);
  }
});

test('a turbo answers late, an overloaded engine breaks, and a small radiator overheats', { skip: KIND !== 'sedan' && 'one car is enough' }, async t => {
  const boost: number[] = [], late = cleanDesign({ ...IDEAS[3][2], turboSize: 140 }), wait = async (d: EngineDesign) => { const s = await start(d, {}, 60); s.controls({ ...NO_INPUT }); s.step(1000); s.controls({ ...NO_INPUT, gas: 1 }); for (let k = 0; k < 60; k++) { s.step(100); if (s.stats().boost > 0.8) return k * 0.05; } return 9; };
  boost.push(await wait(late), await wait(cleanDesign({ ...late, blower: 'electric' }))); t.diagnostic(`boost after ${boost[0].toFixed(2)} s with a large turbo, ${boost[1].toFixed(2)} s with an electric one`); assert.ok(boost[1] < boost[0]);
  const run = async (d: Partial<EngineDesign>, seconds: number) => { const s = await start(cleanDesign({ ...OWN.sedan, ...d }), {}, 100); s.suffers(true); let hot = 0; for (let k = 0; k < seconds * 10; k++) { s.controls({ ...NO_INPUT, gas: 1, steer: 0.35 }); s.step(200); hot = Math.max(hot, s.stats().heat); if (s.stats().cooked >= 1) return { broke: k / 10, hot }; } return { broke: Infinity, hot }; };
  const weak = await run({ blower: 'turbo', boost: 2, squeeze: 9, fuel: 'e85', cooler: 'large', radiator: 'race' }, 30), tough = await run({}, 30); t.diagnostic(`cast parts under 2 bar broke after ${weak.broke} s; the car's own stays at ${tough.hot.toFixed(0)} degrees`); assert.ok(weak.broke < 30 && tough.broke === Infinity && tough.hot < 112);
  assert.ok(coolOf('sports') > coolOf('sedan'));
});

test('the engine under the hood moves with its block, and every car but the heavy ones has a lid over it', async () => {
  const { Block, lidOf } = await import('../../web/src/motor.ts'), { Vector3 } = await import('three');
  for (const id of CHASSIS) {
    const car = carOf(id, 'fine'), block = new Block(car), a = 0.7, move = ([x, y, z]: number[]) => [x * Math.cos(a) - y * Math.sin(a) + 30, x * Math.sin(a) + y * Math.cos(a) - 12, z + 4];
    const still = block.update(car.nodes.flatMap(n => n.pos)).clone(), there = block.update(car.nodes.flatMap(n => move(n.pos)));
    for (const p of [[0, 0, 0], [1, 0.4, 0.6]]) { assert.ok(new Vector3(...p).applyMatrix4(still).distanceTo(new Vector3(...p)) < 1e-6, id); assert.ok(new Vector3(...p).applyMatrix4(there).distanceTo(new Vector3(...move(p))) < 1e-6, id); }
    const lid = lidOf(id); assert.equal(!!lid, !['truck', 'bus', 'firetruck'].includes(id), id); if (lid) assert.ok(lid.x !== undefined && car.parts.some(p => p.id === lid.part), id);
  }
});

test('under the hood no engine sticks through the hood or into the radiator, whatever it is', async t => {
  const pen: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: () => true }), page = globalThis as { document?: unknown }, was = page.document; page.document = { createElement: () => ({ getContext: () => pen, width: 0, height: 0 }) };
  try {
    const { Block, EngineInCar, roomOf } = await import('../../web/src/motor.ts'), { bodyOf } = await import('../../web/src/garage/index.ts'); let n = 0, least = 9;
    for (const id of CHASSIS) {
      const room = roomOf(id, bodyOf(id)), block = new Block(carOf(id, 'fine')); if (!room) { assert.ok(['truck', 'bus', 'firetruck'].includes(id), id); continue; } assert.ok(room.front > block.mid[0] && room.back < block.mid[0] && room.lid(block.mid[0], 0) < 1.5, id);
      for (const d of [OWN[id], taken(id, { engine: 'turbo', intake: 'race', pipes: 'race', camshaft: 'race', revs: 'race' }), ...IDEAS.map(i => i[2])]) if (fits(id, d)) {
        const e = new EngineInCar(d, block, room); let points = 0, high = 0; for (const q of e.group.children as unknown as { geometry: { attributes: { position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } } }[]) { const p = q.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); points++; high = Math.max(high, z); if (z > room.lid(x, y) - 0.01 || x > room.front + 1e-4 || x < room.back - 1e-4) assert.fail(`${id}, ${d.name}: ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`); } }
        assert.ok(points > 5000, `${id}, ${d.name}`); least = Math.min(least, high - block.low); n++; e.dispose();
      }
    }
    t.diagnostic(`${n} engines, the lowest ${(least * 100).toFixed(0)} cm high`); assert.ok(n > 60 && least > 0.3);
  } finally { page.document = was; }
});
