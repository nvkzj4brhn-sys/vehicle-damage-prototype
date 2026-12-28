// Taller suspension types, rear wheels that steer, gears of one's own and the low range: each does what the garage says, and none of them breaks the car.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DT, NO_INPUT, Sim, type Controls } from '../../web/src/sim.ts';
import { moveOf } from '../../web/src/stream.ts';
import { carries, cleaned, cogLimits, gearSpeeds, gearsOf, GEARS, KITS, offered, tallest, type Upgrades } from '../../web/src/upgrades.ts';
import { adapt, tuneOf, vehicleOf, VEHICLES } from '../../web/src/vehicles.ts';

const PART = process.env.PART, only = (p: string) => ({ skip: !!PART && PART !== p });
const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], breakables: [], yard: false, other: undefined };
const make = async (id: string, more: Upgrades, kmh = 0, aids: 'all' | 'none' = 'all') => { const s = await Sim.create(carOf(id, 'fine'), flat, kmh, DT, false, undefined, undefined, { vehicle: id, aids, manual: false, more: cleaned(vehicleOf(id), more) }); s.step(kmh ? 600 : 2500); return s; };
const speed = (s: Sim) => { const f = s.forces(); return Math.hypot(f[3], f[4]); }, lean = (s: Sim) => Math.abs(Math.asin(Math.max(-1, Math.min(1, s.forces()[14])))) * 57.3;
/** Drives at this speed with these controls; the diameter of the circle, how far it moves off its nose in degrees, and the most it leaned. */
function round(s: Sim, kmh: number, c: Partial<Controls>, n = 320) {
  const f = s.fileOf(0), at = (id: string) => f.nodes.findIndex(q => q.id === id) * 3, a = at(f.frame.front), b = at(f.frame.back), x: number[] = [], y: number[] = [], h: number[] = []; let most = 0;
  for (let k = 0; k < n; k++) { s.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (kmh / 3.6 - speed(s)) * 0.6 + 0.1)), ...c }); s.step(40); most = Math.max(most, lean(s)); if (k > n / 2) { const p = s.positions(); x.push((p[a] + p[b]) / 2); y.push((p[a + 1] + p[b + 1]) / 2); h.push(Math.atan2(p[a + 1] - p[b + 1], p[a] - p[b])); } }
  const wrap = (r: number) => Math.atan2(Math.sin(r), Math.cos(r)); let way = 0, turn = 0; for (let i = 1; i < x.length; i++) { way += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]); turn += wrap(h[i] - h[i - 1]); }
  return { wide: 2 * way / Math.abs(turn), off: wrap(Math.atan2(y.at(-1)! - y.at(-2)!, x.at(-1)! - x.at(-2)!) - h.at(-1)!) * 57.3, most, turn: turn * 57.3 };
}

test('what can be chosen', only('list'), () => {
  const v = vehicleOf('sedan'), own = v.gearbox.gear;
  assert.deepEqual(cleaned(v, { kit: 'stock', tail: 0, range: 'stock', cogs: own }), {}); assert.deepEqual(cleaned(v, { kit: 'nothing', tail: 90, cogs: [1] }), {});
  assert.equal(cleaned(v, { tireSize: 150 }).tireSize, tallest({})); assert.equal(cleaned(v, { tireSize: 150, kit: 'giant' }).tireSize, 150);
  const [low, high] = cogLimits(v), odd = cleaned(v, { cogs: [2, 3, 3, 0.01] }).cogs!; assert.ok(odd.every((n, i) => n >= low && n <= high && (!i || n < odd[i - 1])), `${odd}`); assert.equal(cleaned(v, { cogs: Array(9).fill(2) }).cogs, undefined); assert.equal(cleaned(v, { cogs: [3, NaN, 1] }).cogs, undefined);
  for (const w of VEHICLES) { const tank = w.id === 'tank'; for (const k of ['kit', 'tail', 'range'] as const) assert.equal(offered(w, k), !tank && !(k === 'range' && w.electric), `${w.id} ${k}`); if (w.electric) assert.deepEqual(cleaned(w, { cogs: [3, 2, 1], range: 'four' }), {}); }
  const t = tuneOf(v, { aids: 'all', manual: false, more: { cogs: [3, 2, 1], final: 200, range: 'four' } }); assert.deepEqual([t.gears, t.gear1, t.gear2, t.gear3, t.low], [3, 3, 2, 1, 4]); assert.ok(Math.abs(t.final / v.gearbox.final - 2) < 1e-9);
  const c = moveOf({ type: 'controls', controls: { gas: 1, tailWay: 9, tail: -7, low: 1 } }) as { controls: Controls }; assert.deepEqual([c.controls.tailWay, c.controls.tail, c.controls.low], [4, -1, 1]);
});

for (const [part, ids] of [['tall1', ['suv', 'truck']], ['tall2', ['sedan', 'pickup']], ['tall3', ['buggy', 'rally', 'bus']]] as const) test(`taller suspension: ${ids.join(', ')}`, only(part), async t => {
  for (const id of ids) {
    const v = vehicleOf(id), heavy = v.body.mass > 5000, stock = (await make(id, {})).forces()[2];
    for (const [kit, k] of Object.entries(KITS)) {
      if (!carries(v, kit)) { assert.deepEqual(cleaned(v, { kit }), {}); continue; }
      const floor = (c: ReturnType<typeof adapt>) => Math.min(...c.nodes.filter(n => n.zone !== 'suspension').map(n => n.pos[2])), up = floor(adapt(carOf(id, 'fine'), v, { kit })) - floor(adapt(carOf(id, 'fine'), v, {})); assert.ok(Math.abs(up - k.lift) < 0.005, `${id} ${kit}: the body is ${up} higher`);
      const big = { kit, tireSize: k.tires }, s = await make(id, big), a = s.forces(), work = s.stats().plastic; assert.ok(DT * s.maxFrequency() < 1.8, 'room below the limit of the time step'); s.step(4000); const b = s.forces();
      assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05 && Math.hypot(b[3], b[4], b[5]) < 0.06 && work < 50, `${id} ${kit} stands still`); assert.ok(a[2] > stock + k.lift * 0.3, `${a[2]} over ${stock}`);
      const d = await make(id, big, heavy ? 60 : 100); for (const steer of [0.5, -0.5, 0.3]) { d.controls({ ...NO_INPUT, steer, gas: 0.3 }); d.step(1500); } d.controls({ ...NO_INPUT, brake: 1 }); d.step(6000); const e = d.stats(); assert.ok(e.brokenBeams === 0 && lean(d) < 25 && e.plastic < 5 * v.body.mass, `${id} ${kit}: ${e.brokenBeams} broken, leans ${lean(d)}, bent ${e.plastic}`);
      const r = round(await make(id, big, heavy ? 30 : 45), heavy ? 30 : 45, { steer: 1 }, 150); t.diagnostic(`${id} ${kit}: middle ${((a[2] - stock) * 100).toFixed(0)} cm higher, circle at speed ${r.wide.toFixed(0)} m, leans ${r.most.toFixed(0)} degrees, bent ${e.plastic.toFixed(0)} J`); assert.ok(r.most < 40, `${id} ${kit} tips over`);
    }
  }
});

for (const [part, id, kit] of [['hard1', 'pickup', 'giant'], ['hard2', 'suv', 'giant'], ['hard3', 'sedan', 'giant'], ['hard4', 'pickup', 'portal'], ['hard5', 'sedan', 'travel'], ['hard6', 'truck', 'giant']] as const) test(`${id} on ${kit} axles: full braking, jumps and blocks leave them straight`, only(part), async t => {
  const slow = id === 'truck', k = KITS[kit], ramp = (height: number, length: number) => ({ ramps: [{ x: 14, y: 0, length, halfWidth: 4, height, yaw: 0 }] }), block = (y: number, halfY: number, height: number) => ({ boxes: [{ x: 14, y, halfX: 0.6, halfY, height, yaw: 0 }] });
  for (const [what, scene, kmh] of [['full braking', {}, slow ? 60 : 80], ['a jump off 1.5 m', ramp(1.5, 8), slow ? 45 : 70], ['a jump off 3 m', ramp(3, 9), slow ? 40 : 60], ...(kit === 'giant' ? [['a block as wide as the car', block(0, 4, 0.25), slow ? 25 : 45], ['a block in front of one wheel', block(1.5, 1, slow ? 0.25 : 0.4), slow ? 20 : 35]] : [])] as [string, object, number][]) {
    const s = await Sim.create(carOf(id, 'fine'), { ...flat, ...scene }, kmh, DT, false, undefined, undefined, { vehicle: id, aids: 'all', manual: false, more: cleaned(vehicleOf(id), { kit, tireSize: k.tires }) }), f = s.fileOf(0), at = new Map(f.nodes.map((n, i) => [n.id, i * 3]));
    const way = (p: Float32Array, a: string, b: string) => { const i = at.get(a)!, j = at.get(b)!, d = [0, 1, 2].map(c => p[i + c] - p[j + c]), l = Math.hypot(...d); return d.map(x => x / l); }, dot = (a: number[], b: number[]) => a.reduce((n, x, i) => n + x * b[i], 0);
    const stand = () => { const p = s.positions(), ahead = way(p, f.frame.front, f.frame.back), floor = way(p, f.wheels[0].left, f.wheels[1].right); return f.wheels.slice(0, 4).map(w => { const a = way(p, w.left, w.right); return [Math.asin(dot(a, ahead)) * 57.3, Math.acos(Math.min(1, Math.abs(dot(a, floor)))) * 57.3]; }); };
    const was = stand(); s.controls({ ...NO_INPUT, gas: what === 'full braking' ? 0 : 0.2, brake: what === 'full braking' ? 1 : 0 }); s.step(6000); s.controls({ ...NO_INPUT, brake: 1 }); s.step(5000); s.controls({ ...NO_INPUT, gas: 0.12 }); s.step(1500); s.controls({ ...NO_INPUT }); s.step(1500); // it rolls a little, so that nothing is left under tension
    const off = Math.max(...stand().map((n, i) => Math.abs(n[0] - was[i][0]))), out = f.wheels.slice(0, 4).map(w => { const p = s.positions(), ahead = way(p, f.frame.front, f.frame.back), mid = [0, 1, 2].map(c => (p[at.get(f.frame.front)! + c] + p[at.get(f.frame.back)! + c]) / 2), i = at.get(w.left)!; return Math.sign((p[i + 1] - mid[1]) * ahead[0] - (p[i] - mid[0]) * ahead[1]); }), e = s.stats();
    t.diagnostic(`${what} at ${kmh} km/h: wheels ${off.toFixed(1)} degrees off, ${e.brokenBeams} broken, bent ${(e.plastic / 1000).toFixed(1)} kJ`); assert.ok(off < 4, `${what}: a wheel points ${off} degrees off`); assert.deepEqual(out, f.wheels.slice(0, 4).map(w => Math.sign(f.nodes.find(n => n.id === w.left)!.pos[1])), `${what}: a wheel is on the wrong side`); assert.equal(f.wheels.flatMap(w => w.links).filter(l => s.strain()[l] < 0).length, 0, 'every arm holds');
  }
});

test('the tubes of the chassis do not shift what is shown as damage', only('list'), async () => {
  const beams = (id: string) => { const c = carOf(id, 'basic'); return c.beams.length + c.struts.length; }, scene: Preset = { ...flat, other: { x: 15, y: 0, heading: Math.PI / 2 } };
  const s = await Sim.create(carOf('pickup', 'basic'), scene, 60, DT, false, undefined, undefined, { vehicle: 'pickup', aids: 'all', manual: false, more: { kit: 'giant', tireSize: 150 } }, [carOf('sedan', 'basic')]); s.step(2000);
  const all = s.strain(); assert.equal(all.length, beams('pickup') + beams('sedan')); assert.deepEqual(all.slice(beams('pickup')), s.strainOf(1)); assert.deepEqual(all.slice(0, beams('pickup')), s.strainOf(0)); assert.ok(s.strainOf(1).some(x => Math.abs(x) > 0.03), 'the other car is dented');
});

test('full power lifts the nose, and leaning arms hold a part of that down', only('nose'), async t => {
  const tall: Upgrades = { kit: 'giant', tireSize: 150, engine: 'turbo', final: 130, diff: 'locked', tires: 'rough' };
  for (const [id, front, more, most] of [['sedan', 0, {}, 1.2], ['sedan', 0.5, {}, 1.3], ['sedan', 1, {}, 1.2], ['rally', undefined, {}, 2.4], ['suv', 0.5, tall, 5.2], ['truck', undefined, {}, 1.6], ['proto', undefined, {}, 0.8]] as [string, number | undefined, Upgrades, number][]) {
    const go = async (level: boolean) => {
      const v = vehicleOf(id), s = await Sim.create(carOf(id, 'fine'), flat, 0, DT, false, undefined, undefined, { vehicle: id, aids: 'all', manual: false, front, more }); if (level) { const p = v.suspension as Record<string, number>, was = [p.propF, p.propR]; p.propF = p.propR = 0; s.aids({ vehicle: id, aids: 'all', manual: false, front, more } as never); [p.propF, p.propR] = was; } s.step(3000);
      const f = s.fileOf(0), at = (n: string) => f.nodes.findIndex(q => q.id === n) * 3, a = at(f.frame.front), b = at(f.frame.back), nose = () => { const p = s.positions(); return Math.atan2(p[a + 2] - p[b + 2], Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1])) * 57.3; }, was = nose(); let up = 0; for (let k = 0; k < 60; k++) { s.controls({ ...NO_INPUT, gas: 1 }); s.step(100); up = Math.max(up, nose() - was); } return { up, v: speed(s) };
    }, now = await go(false), level = await go(true);
    t.diagnostic(`${id}, ${front ?? 'as built'}: ${now.up.toFixed(1)} degrees, with level arms ${level.up.toFixed(1)}; after 3 s ${(now.v * 3.6).toFixed(0)} and ${(level.v * 3.6).toFixed(0)} km/h`);
    assert.ok(now.up > 0.3 && now.up < most, `${id}: ${now.up}`); assert.ok(id === 'truck' || id === 'proto' ? now.up === level.up || Math.abs(now.up - level.up) < 0.01 : now.up < level.up * 0.88); assert.ok(Math.abs(now.v / level.v - 1) < 0.04, 'it is as quick as before');
  }
});

test('straight on at speed the tall ones do not weave', only('straight'), async t => {
  for (const [id, kit] of [['suv', 'portal'], ['suv', 'giant'], ['pickup', 'giant'], ['sedan', 'travel']] as const) {
    const s = await make(id, { kit, tireSize: KITS[kit].tires }, 130), yaw: number[] = []; for (let k = 0; k < 220; k++) { s.controls({ ...NO_INPUT, gas: Math.max(0, Math.min(1, (36.1 - speed(s)) * 0.5 + 0.35)), steer: k < 10 ? 0.2 : 0 }); s.step(20); yaw.push(s.forces()[8] * 57.3); }
    const late = yaw.slice(160), swing = (Math.max(...late) - Math.min(...late)) / 2; t.diagnostic(`${id} ${kit}: swings ${swing.toFixed(2)} degrees a second`); assert.ok(swing < 1.6 && speed(s) > 30);
  }
});

test('rear wheels that steer', only('tail'), async t => {
  for (const [id, tail] of [['suv', 15], ['sedan', 25], ['truck', 15]] as const) {
    const go = async (c: Partial<Controls>) => { const s = await make(id, { tail }), r = round(s, 14, c); assert.ok(s.stats().brokenBeams === 0 && s.stats().plastic < 30); return r; };
    const none = await go({ steer: 1, tailWay: 0 }), auto = await go({ steer: 1, tailWay: 1 }), crab = await go({ steer: 1, tailWay: 3 }), hand = await go({ tailWay: 4, tail: 1 });
    t.diagnostic(`${id}: circle ${none.wide.toFixed(1)} m, with the rear wheels ${auto.wide.toFixed(1)} m; as a crab ${crab.off.toFixed(0)} degrees off its nose while it turns ${crab.turn.toFixed(0)}; by hand alone it turns ${hand.turn.toFixed(0)}`);
    assert.ok(auto.wide < none.wide * 0.8, 'a tighter circle'); assert.ok(crab.off > tail * 0.7 && Math.abs(crab.turn) < 12, 'sideways without turning'); assert.ok(hand.turn < -40, 'the rear wheels to the left turn the nose to the right');
  }
  const fast = async (tailWay: number) => { const s = await make('sedan', { tail: 25 }, 110), r = round(s, 110, { steer: 0.5, tailWay }, 150); assert.ok(r.most < 12 && Math.abs(r.off) < 12, `at speed ${JSON.stringify(r)}`); return r.wide; }, a = await fast(0), b = await fast(1); t.diagnostic(`at 110 km/h ${a.toFixed(0)} m and ${b.toFixed(0)} m`); assert.ok(Math.abs(b / a - 1) < 0.06, 'at speed the automatic keeps them straight');
});

test('gears and low range', only('gears'), async t => {
  const v = vehicleOf('suv'), radius = carOf('suv', 'fine').wheels[0].radius, top = async (more: Upgrades, c: Partial<Controls> = {}, secs = 6) => { const s = await make('suv', more); s.controls({ ...NO_INPUT, gas: 1, ...c }); let first = 0; for (let k = 0; k < secs * 20; k++) { s.step(100); if (s.stats().gear === 1) first = Math.max(first, speed(s) * 3.6); } return { first, v: speed(s) * 3.6, gear: s.stats().gear }; };
  const own = gearsOf(v, {}), says = gearSpeeds(v, {}, radius).speeds, plain = await top({}), long = await top({ cogs: [2.4, 1.6, 1.1] }), two = await top({ cogs: [4.4, 2.2] }, {}, 20);
  t.diagnostic(`first gear reaches ${plain.first.toFixed(0)} km/h (the garage says ${says[0].toFixed(0)}), a longer one ${long.first.toFixed(0)}; two gears end at ${two.v.toFixed(0)} in gear ${two.gear}, by the garage ${gearSpeeds(v, { cogs: [4.4, 2.2] }, radius).speeds[1].toFixed(0)}`);
  assert.equal(own.length, 7); assert.ok(plain.first <= says[0] * 1.05 && plain.first > says[0] * 0.75); assert.ok(long.first > plain.first * 1.3); assert.ok(two.gear === 2 && Math.abs(two.v / gearSpeeds(v, { cogs: [4.4, 2.2] }, radius).speeds[1] - 1) < 0.08); assert.ok(GEARS.most === 8);
  const force = async (low: number) => { const s = await make('suv', { range: 'four' }), at: number[] = []; for (let k = 0; k < 160; k++) { s.controls({ ...NO_INPUT, gas: 0.25, low }); s.step(20); at.push(speed(s)); } return { v: at.at(-1)! * 3.6, rpm: s.stats().rpm }; }, a = await force(0), b = await force(1); t.diagnostic(`a little gas for 1.6 s: ${a.v.toFixed(0)} km/h at ${a.rpm.toFixed(0)} rpm, in the low range ${b.v.toFixed(0)} at ${b.rpm.toFixed(0)}`); assert.ok(b.rpm / Math.max(b.v, 1) > 1.8 * a.rpm / a.v);
  const s = await make('suv', { range: 'four' }, 80); s.controls({ ...NO_INPUT, gas: 0.3, low: 1 }); s.step(3000); assert.ok(s.stats().rpm < v.engine.redline * 0.9 && s.stats().engine === 1, 'at 80 km/h it does not go in');
  const u = await make('suv', { nitro: 'large', tires: 'rough' }); u.controls({ ...NO_INPUT, gas: 1, boost: 1 }); u.step(2000); const left = u.stats().nitro; assert.ok(left < 1); u.aids({ aids: 'all', manual: false, more: {} }); u.step(2000); assert.ok(u.stats().nitro >= left, 'what has been taken off no longer works');
});
