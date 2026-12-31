// Tuning and upgrades: each does what it says, extremes do no harm, and a car nobody has touched drives exactly as before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carFor, KIND, TRUCK as isTruck } from './which.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { adapt, tuneOf, vehicleOf, type Tuning } from '../../web/src/vehicles.ts';
import { anew, BOLTED, cleaned, idleOf, offered, PARTS, power, redlineOf, SLIDERS, type Upgrades } from '../../web/src/upgrades.ts';

const TANK = KIND === 'tank', V = vehicleOf(KIND), TRUCK = isTruck;
const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], breakables: [], yard: false, other: undefined };
async function make(more?: Upgrades, speed = 0, tuning: Tuning = {}, ground = 0, aids: 'all' | 'none' = 'all') {
  const s = await Sim.create(carFor(KIND), flat, speed, DT, false, undefined, undefined, { vehicle: KIND, aids, manual: false, ...tuning, more });
  s.ground(ground); s.step(speed ? 600 : 2000); return s;
}
const speed = (s: Sim) => { const f = s.forces(); return Math.hypot(f[3], f[4]); };
/** Seconds from standing to that speed; Infinity after `most`. */
function sprint(s: Sim, kmh: number, most = 40) { s.controls({ ...NO_INPUT, gas: 1 }); for (let t = 0; t < most; t += 0.05) { if (speed(s) * 3.6 >= kmh) return t; s.step(100); } return Infinity; }
/** Steady cornering: g, roll in degrees, and how much more the front tires slip than the rear ones. */
function bend(s: Sim, kmh: number, steer = 0.5) {
  let g = 0, roll = 0, wide = 0, n = 0;
  for (let k = 0; k < 170; k++) {
    s.controls({ ...NO_INPUT, steer: steer * Math.min(1, k / 30), gas: Math.max(0, Math.min(1, (kmh / 3.6 - speed(s)) * 0.5 + 0.1)) }); s.step(40);
    if (k > 110) { const f = s.forces(); g += Math.abs(f[8]) * speed(s) / 9.81; roll += Math.abs(Math.asin(f[14])) * 57.3; const slip = (k: number) => (Math.abs(f[29 + k]) * f[25 + k] + Math.abs(f[49 + k]) * f[45 + k]) / (f[25 + k] + f[45 + k]); wide += (slip(0) - slip(40)) * 57.3; n++; }
  }
  return { g: g / n, roll: roll / n, wide: wide / n };
}
const stop = (s: Sim) => { const v = speed(s); let way = 0; s.controls({ ...NO_INPUT, brake: 1 }); for (let k = 0; k < 1500 && speed(s) > 0.5; k++) { s.step(20); way += speed(s) * 0.01; } return way * (100 / 3.6) ** 2 / v ** 2; };

test('a car nobody has touched keeps its numbers', { skip: TANK }, () => {
  const plain = tuneOf(V, { aids: 'all', manual: false });
  assert.deepEqual(tuneOf(V, { aids: 'all', manual: false, more: {}, air: undefined }), plain); assert.deepEqual(adapt(carFor(KIND), V, {}), adapt(carFor(KIND), V));
  assert.deepEqual(cleaned(V, { spring: 100, weight: 0, engine: 'stock', brakeF: Math.round(V.brakes.brakeF * 100), height: 9000, tires: 'none', nonsense: 3 }), {}); assert.deepEqual(cleaned(V, null), {});
  assert.deepEqual(cleaned(V, { spring: 150, engine: 'turbo' }), { spring: 150, engine: 'turbo' }); assert.ok(anew({ spring: 150 }, {}) && !anew({ engine: 'turbo' }, { barF: 50 }));
});

test('engines, gearboxes and gearing', { skip: TANK }, async t => {
  const to = TRUCK ? 60 : KIND === 'proto' ? 250 /* below that its tires are the limit */ : 120, times: Record<string, number> = {};
  for (const engine of PARTS.engine.of.map(o => o[0])) { const s = await make({ engine }); times[engine] = sprint(s, to); assert.equal(s.stats().brokenBeams, 0); t.diagnostic(`${engine}: ${power(V, { engine })} hp, 0-${to} in ${times[engine].toFixed(1)} s`); }
  assert.ok(times.chip < times.stock && times.cams < times.chip && times.turbo < times.chip && power(V, { engine: 'turbo' }) > power(V, { engine: 'cams' }));
  const race = sprint(await make({ gearbox: 'race' }), to), high = sprint(await make({ final: 125 }), TRUCK ? 20 : 50), low = sprint(await make({ final: 75 }), TRUCK ? 20 : 50);
  t.diagnostic(`racing gearbox ${race.toFixed(1)} s; to ${TRUCK ? 20 : 50} km/h with gearing 125% ${high.toFixed(1)} s, 75% ${low.toFixed(1)} s`);
  assert.ok(race <= times.stock + 0.1 && (TRUCK || KIND === 'towtruck' || high <= low + 0.05)); // the truck has to change gear once more
});

test('what is bolted onto the engine, and how fast it idles', { skip: TANK }, async t => {
  if (!offered(V, 'idle')) { assert.deepEqual(cleaned(V, { idle: 500, camshaft: 'race', engine: 'blower' }), {}); return; } // an electric car has none of it
  const hp = power(V, {}); for (const k of BOLTED) for (const [id] of PARTS[k].of) { const n = power(V, { [k]: id }); t.diagnostic(`${k} ${id}: ${n} hp, up to ${redlineOf(V, { [k]: id })} rpm`); if (k === 'flywheel' || id === 'stock') assert.equal(n, hp); else if (id !== 'low') assert.ok(n >= hp && n < hp * 1.27); }
  const all: Upgrades = { engine: 'turbo', intake: 'race', pipes: 'race', camshaft: 'race', revs: 'race', flywheel: 'race', idle: 1500 }; assert.deepEqual(cleaned(V, all), all); assert.ok(power(V, all) > power(V, { engine: 'turbo' }) * 1.2);
  const rpm = async (more?: Upgrades) => { const s = await make(more); s.step(3000); assert.ok(speed(s) < 0.05, 'it stands still'); return s.stats().rpm; };
  const plain = await rpm(), high = await rpm({ idle: 600 }), wild = await rpm({ camshaft: 'race' }), most = await rpm(all); t.diagnostic(`idles at ${plain.toFixed(0)}, ${high.toFixed(0)} set higher, ${wild.toFixed(0)} with the racing camshaft, ${most.toFixed(0)} with everything`);
  assert.ok(Math.abs(high - idleOf(V, { idle: 600 })) < 60 && high > plain + 250 && wild > plain + 30 && most <= redlineOf(V, all) * 0.46 + 60);
  const s = await make(all); s.controls({ ...NO_INPUT, gas: 1 }); let top = 0; for (let i = 0; i < 240; i++) { s.step(100); top = Math.max(top, s.stats().rpm); } t.diagnostic(`with everything: ${(speed(s) * 3.6).toFixed(0)} km/h after 12 s, up to ${top.toFixed(0)} rpm`);
  assert.ok(top > redlineOf(V, {}) * 1.02 && top < redlineOf(V, all) * 1.08); assert.equal(s.stats().brokenBeams, 0); assert.ok(s.positions().every(Number.isFinite));
  const to = TRUCK ? 40 : 100, a = sprint(await make({}), to), b = sprint(await make({ intake: 'race', pipes: 'race', camshaft: 'sport', revs: 'more' }), to); t.diagnostic(`0-${to}: ${a.toFixed(1)} s, ${b.toFixed(1)} s with parts`); assert.ok(b <= a + 0.1);
});

test('tires: on dry, wet and loose ground', { skip: TANK }, async t => {
  const g: Record<string, number[]> = {}, v = TRUCK ? 40 : 60;
  for (const tires of PARTS.tires.of.map(o => o[0])) { g[tires] = []; for (const ground of [0, 1, 2]) g[tires].push(bend(await make({ tires }, v, {}, ground), v, 0.5).g); t.diagnostic(`${tires}: ${g[tires].map(n => n.toFixed(2)).join(', ')} g on dry and wet asphalt and gravel`); }
  if (KIND === 'proto') assert.ok(g.stock[0] > g.sport[0] - 0.05 && g.sport[1] > g.stock[1] && g.rough[2] > g.stock[2]); // comes on slicks
  else assert.ok(g.sport[0] > g.stock[0] && g.slick[0] > g.sport[0] - 0.02 && g.slick[1] < g.stock[1] && g.slick[2] < g.stock[2] && g.rough[0] < g.stock[0] && g.rough[2] > g.slick[2] + 0.02);
  const slick = stop(await make({ tires: 'slick' }, TRUCK ? 60 : 100)), stock = stop(await make({}, TRUCK ? 60 : 100)); t.diagnostic(`100-0 km/h: ${stock.toFixed(1)} m, with slicks ${slick.toFixed(1)} m`); assert.ok(slick < stock + (KIND === 'proto' ? 1 : 0));
});

test('suspension: height, stiffness and anti-roll bars', { skip: TANK }, async t => {
  const v = TRUCK ? 40 : 60, height = (s: Sim) => s.forces()[2], stock = await make(), was = height(stock);
  for (const mm of [SLIDERS.height.from, SLIDERS.height.to]) { const s = await make({ height: mm }); t.diagnostic(`${mm} mm: ${((height(s) - was) * 1000).toFixed(0)} mm`); assert.ok(Math.abs(height(s) - was - mm / 1000) < 0.012); }
  const plain = bend(await make({}, v), v), stiff = bend(await make({ spring: 200, barF: 200, barR: 200 }, v), v), soft = bend(await make({ spring: 60, barF: 0, barR: 0 }, v), v);
  t.diagnostic(`roll in a bend: ${soft.roll.toFixed(1)} soft, ${plain.roll.toFixed(1)} standard, ${stiff.roll.toFixed(1)} stiff`); assert.ok(stiff.roll < plain.roll && plain.roll < soft.roll);
  const nose = bend(await make({ barF: 250, barR: 0 }, v, {}, 0, 'none'), v, 0.4), tail = bend(await make({ barF: 0, barR: 250 }, v, {}, 0, 'none'), v, 0.4);
  t.diagnostic(`front tires slip ${nose.wide.toFixed(1)} degrees more than the rear ones with the bar at the front, ${tail.wide.toFixed(1)} with it at the rear`); assert.ok(TRUCK || nose.wide > tail.wide); // the truck lifts its light inner rear wheel then, and runs wide too
});

test('weight, brake balance, differentials and wings', { skip: TANK }, async t => {
  for (const weight of [SLIDERS.weight.from, SLIDERS.weight.to]) {
    const s = await make({ weight }), f = s.forces(), sum = [0, 1, 2, 3].reduce((a, k) => a + f[25 + k * 20], 0) / 9.81, want = V.body.mass * (1 + weight / 100), front = (f[25] + f[45]) / sum / 9.81;
    t.diagnostic(`${weight}%: ${sum.toFixed(0)} kg, ${(100 * front).toFixed(0)}% on the front wheels`); assert.ok(Math.abs(sum / want - 1) < 0.05 && Math.abs(front - V.body.front) < (KIND === 'buggy' ? 0.05 : 0.03));
  }
  for (const brakeF of [50, 85]) { const s = await make({ brakeF }, TRUCK ? 60 : 100), way = stop(s); t.diagnostic(`${brakeF}% of the brakes at the front: ${way.toFixed(1)} m`); assert.ok(way < (TRUCK ? 80 : 60) && s.stats().brokenBeams === 0); }
  for (const diff of ['open', 'sport', 'locked']) { const s = await make({ diff }, 30); bend(s, 40, 1); s.controls({ ...NO_INPUT, gas: 1, steer: 1 }); s.step(4000); assert.equal(s.stats().brokenBeams, 0, diff); }
  const load = async (air?: Tuning['air']) => { const s = await make({}, TRUCK ? 80 : 160, { air }); const f = s.forces(); return [f[25] + f[45], f[65] + f[85]]; }, a = await load(), b = await load({ front: 0.2, rear: 0.5, drag: 0.1 });
  t.diagnostic(`a wing presses the rear down by ${(b[1] - a[1]).toFixed(0)} N, the front by ${(b[0] - a[0]).toFixed(0)} N`); assert.ok(b[1] - a[1] > (TRUCK ? 120 : 500) && b[1] - a[1] > b[0] - a[0]);
});

test('extremes: nothing breaks, bends or shakes by itself', { skip: TANK }, async t => {
  for (const more of [{ height: -40, spring: 200, damping: 150, barF: 250, barR: 250, weight: -12, engine: 'turbo', tires: 'slick', diff: 'locked', gearbox: 'race', final: 130 }, { height: 50, spring: 60, damping: 50, barF: 0, barR: 0, weight: 20, engine: 'turbo', tires: 'rough', diff: 'locked', final: 75 }] as Upgrades[]) {
    const s = await make(more), at = s.forces(); assert.ok(DT * s.maxFrequency() < 1.8, 'room below the limit of the time step'); assert.ok(s.stats().plastic < 50);
    s.step(6000); const f = s.forces(); assert.ok(Math.hypot(f[0] - at[0], f[1] - at[1]) < (KIND === 'limo' ? 0.07 : 0.03) && Math.hypot(f[3], f[4], f[5]) < (KIND === 'limo' ? 0.06 : 0.02), 'stands still');
    // any faster and the soft, tall one tips over in this swerve, as the garage says
    sprint(s, TRUCK ? 60 : more.height! > 0 ? 100 : 140, 25); for (const steer of [0.6, -0.6, 0.3]) { s.controls({ ...NO_INPUT, steer, gas: 0.3 }); s.step(2000); } stop(s); const e = s.stats();
    t.diagnostic(`${JSON.stringify(more)}: bent ${e.plastic.toFixed(0)} J, dent ${(e.dent * 100).toFixed(1)} cm, leans ${(Math.asin(s.forces()[14]) * 57.3).toFixed(0)} degrees, energy error ${(100 * e.error / Math.max(e.startEnergy, 1)).toFixed(2)}%`);
    assert.equal(e.brokenBeams, 0); assert.ok(e.plastic < 5 * V.body.mass && e.dent < (KIND === 'proto' ? 0.08 : 0.06), 'as good as new'); // full brakes bend a little in the standard car too
  }
});

test('tires and rims of another size: how high it stands, the gearing, the grip, and hard use', { skip: TANK }, async t => {
  const v = TRUCK ? 40 : 60, r = adapt(carFor(KIND), V).wheels[0].radius, sizes = [SLIDERS.tireSize.from, SLIDERS.tireSize.to], widths = [SLIDERS.tireWide.from, SLIDERS.tireWide.to];
  const stock = await make(), was = stock.forces()[2], rpm: number[] = [], grip: number[] = [];
  for (const tireSize of sizes) {
    const up = r * (tireSize / 100 - 1), s = await make({ tireSize }), h = s.forces()[2]; t.diagnostic(`${tireSize}%: stands ${((h - was) * 1000).toFixed(0)} mm higher, by the tire ${(up * 1000).toFixed(0)} mm`);
    assert.ok(Math.abs(h - was - up) < 0.012); s.step(6000); assert.ok(Math.abs(s.forces()[2] - h) < 0.004 && speed(s) < 0.05 && s.stats().brokenBeams === 0, 'it stands still');
    assert.ok(Math.abs(adapt(carFor(KIND), V, { tireSize }).nodes.reduce((m, n) => m + n.mass, 0) - V.body.mass) < 1);
    const d = await make({ tireSize }, v); d.controls({ ...NO_INPUT, gas: 0.5 }); d.step(1600); rpm.push(d.stats().rpm / speed(d));
  }
  t.diagnostic(`engine at the same speed: ${rpm.map(n => n.toFixed(0)).join(' with low tires, ')} rpm per m/s with tall ones`); if (V.electric) assert.ok(Math.abs(rpm[0] / rpm[1] / (sizes[1] / sizes[0]) - 1) < 0.06, 'a taller tire is a longer gear');
  for (const tireWide of widths) grip.push(bend(await make({ tireWide }, v), v).g); t.diagnostic(`in a bend ${grip.map(n => n.toFixed(2)).join(' g narrow, ')} g wide`); assert.ok(grip[1] > grip[0] - (KIND === 'proto' ? 0.06 : 0.01));
  for (const tireSize of sizes) for (const tireWide of widths) for (const height of [-20, SLIDERS.height.to]) { // at -40 mm the sports car can tear an engine mount like this on its own tires too
    const s = await make({ tireSize, tireWide, height }, TRUCK ? 60 : 100); s.controls({ ...NO_INPUT, brake: 1, steer: 0.5 }); s.step(3000); s.controls({ ...NO_INPUT, gas: 1, steer: -0.6 }); s.step(3000); s.controls({ ...NO_INPUT, handbrake: 1, steer: 1 }); s.step(3000);
    assert.equal(s.stats().brokenBeams, 0, `${tireSize} ${tireWide} ${height}`); assert.ok(s.positions().every(Number.isFinite));
  }
});

test('wheel angles, spacers, rear springs, brakes, cage, gears and wing', { skip: TANK }, async t => {
  const same = async (more: Upgrades, v = 0) => { const s = await make(more, v); assert.ok(DT * s.maxFrequency() < 1.8 && s.stats().brokenBeams === 0, JSON.stringify(more)); return s; }, fits = (u: Upgrades) => cleaned(V, u);
  for (const more of [{ camberF: -5, camberR: -5, toeR: 1.4, spacers: 60, springR: 140, steerFast: 160, spread: 80, cage: 'full', guard: 'ram', arms: 'heavy', discs: 'carbon', wing: 200 }, { camberF: 0.5, camberR: 0.5, toeR: -0.4, springR: 70, steerFast: 60, spread: 120, cage: 'half', discs: 'sport', wing: 50 }] as Upgrades[]) {
    const u = fits(more), s = await same(u), p = s.forces(); assert.ok(s.stats().plastic < 60); s.step(5000); const f = s.forces(); assert.ok(Math.hypot(f[0] - p[0], f[1] - p[1]) < 0.05 && speed(s) < 0.06, 'stands still'); const d = await same(u, TRUCK ? 60 : 110); for (const steer of [0.4, -0.4]) { d.controls({ ...NO_INPUT, steer, gas: 0.5 }); d.step(1500); } const way = stop(d); t.diagnostic(`${Object.keys(u).length} changes: stops in ${way.toFixed(1)} m, bent ${d.stats().plastic.toFixed(0)} J, dent ${(d.stats().dent * 100).toFixed(1)} cm`); assert.ok(d.stats().brokenBeams === 0 && d.stats().dent < 0.06);
  }
  if (!TRUCK) { const at = (u: Upgrades) => { const c = adapt(carFor(KIND), V, u), w = c.wheels[0], y = (id: string) => Math.abs(c.nodes.find(n => n.id === id)!.pos[1]); return (y(w.right) + y(w.left)) / 2; }; assert.ok(Math.abs(at({ spacers: 60 }) - at({}) - 0.06) < 0.01, `${at({ spacers: 60 }) - at({})}`); }
  const air = { front: 0, rear: 0.6, drag: 0.08 }, load = async (wing?: number) => { const f = (await make(wing ? { wing } : {}, TRUCK ? 80 : 160, { air })).forces(); return f[65] + f[85]; }, a = await load(), b = await load(200); t.diagnostic(`a steeper wing: ${(b - a).toFixed(0)} N more on the rear wheels`); assert.ok(b > a + (TRUCK ? 60 : 300));
  if (V.id === 'limo') assert.deepEqual(fits({ gearbox: 'race', spread: 80 }), {}); if (TRUCK) assert.deepEqual(fits({ camberF: -2, spacers: 20 }), {});
});

test('held in a bend at high speed it does not swing left and right, with keys, a steering wheel or the mouse', { skip: TANK || TRUCK || KIND === 'buggy' }, async t => {
  const rows: string[] = [];
  for (const aids of [undefined, 'none'] as const) for (const how of [false, true, 'mouse'] as const) for (const [kmh, steer] of how ? [[150, 1], [220, 0.5]] : [[150, 1], [220, 1]]) {
    const s = await Sim.create(carFor(KIND), flat, kmh, DT, false, undefined, undefined, aids && { vehicle: KIND, aids, manual: false }), yaw: number[] = []; s.smooth(how);
    for (let k = 0; k < 500; k++) { s.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (kmh / 3.6 - speed(s)) * 0.5 + 0.4)), steer: k > 40 ? steer : 0 }); s.step(20); yaw.push(s.forces()[8] * 57.3); }
    const mean = (a: number, b: number) => yaw.slice(a, b).reduce((x, y) => x + y, 0) / (b - a), late: number[] = []; for (let k = 250; k < 440; k++) late.push(mean(k - 4, k + 5) - mean(k - 55, k + 55)); const swing = Math.sqrt(late.reduce((a, v) => a + v * v, 0) / late.length);
    rows.push(`${aids ? 'realistic' : 'easy'} ${how || 'keys'} ${kmh}: ${swing.toFixed(1)} of ${mean(250, 500).toFixed(0)}`); assert.ok(swing < (KIND === 'limo' && kmh > 200 ? 4 : 2.6), rows.at(-1)); assert.ok(mean(250, 500) > 8, 'and it still turns');
  }
  t.diagnostic(`degrees a second it swings: ${rows.join('; ')}`);
});

test('at high speed it calms down after a tap of the steering wheel, also with a racing suspension', { skip: TANK || TRUCK }, async t => {
  for (const more of [{}, { spring: 160, damping: 135, height: -30, barF: 150, barR: 150, tires: 'slick', weight: -8, engine: 'turbo' }] as Upgrades[]) for (const kmh of [160, 220]) {
    const s = await make(more, kmh), yaw: number[] = [];
    for (let k = 0; k < 500; k++) { s.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (kmh / 3.6 - speed(s)) * 0.5 + 0.35)), steer: k < 20 ? 0.3 : 0 }); s.step(20); yaw.push(s.forces()[8] * 57.3); }
    const swing = (a: number, b: number) => (Math.max(...yaw.slice(a, b)) - Math.min(...yaw.slice(a, b))) / 2, late = swing(400, 500);
    t.diagnostic(`${kmh} km/h${more.spring ? ', racing' : ''}: swings ${swing(100, 200).toFixed(2)} degrees a second after 1 s, ${late.toFixed(2)} after 4 s`); assert.ok(late < 0.8, 'it weaves'); assert.ok(speed(s) * 3.6 > kmh * 0.85);
  }
});
