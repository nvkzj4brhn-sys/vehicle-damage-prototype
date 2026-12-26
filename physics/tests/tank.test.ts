// The tank, its gun and the shells. It has its own way of moving, so this runs once, not for every car.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { DID, drop, lastShot, sightAngle, follow, shellsAt, ShotLog, T, tanksAt } from '../../web/src/shells.ts';
import { NO_INPUT, Sim } from '../../web/src/sim.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' };
const tank = carOf('tank', 'fine'), flat: Preset = { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], yard: false, other: undefined };
const place = (id: string) => tank.nodes.findIndex(n => n.id === id) * 3;
const muzzle = place(tank.tank!.front), breech = place(tank.tank!.back), nose = place(tank.frame.front), stern = place(tank.frame.back);
const alone = async (extra: Partial<Preset> = {}) => { const s = await Sim.create(tank, { ...flat, ...extra }, 0); s.step(1500); return s; };
const facing = async (target: string, heading: number, x = 40) => { const s = await Sim.create(tank, { ...flat, other: { x, y: 0, heading } }, 0, undefined, false, undefined, undefined, undefined, [carOf(target, 'fine')]); s.step(1500); return s; };
const lift = (p: ArrayLike<number>, a: number, b: number) => Math.atan2(p[a + 2] - p[b + 2], Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1]));
const turned = (p: ArrayLike<number>, a: number, b: number) => Math.atan2(p[a + 1] - p[b + 1], p[a] - p[b]);
const done = (s: Sim) => { const all = s.shells().shots, kinds: number[] = []; for (let o = 1; o < all.length; o += 8) kinds.push(all[o]); return kinds; };
const go = (s: Sim, c: object, seconds: number) => { s.controls({ ...NO_INPUT, ...c }); s.step(Math.round(seconds * 2000)); };
/** Seen from the target: a shell that comes in along -x at this height. */
const shot = (s: Sim, kind: number, x: number, y: number, z: number, from = [-6, 0, 0]) => { const d = Math.hypot(...from), v = kind ? 1550 : 900; s.shoot(kind, [x + from[0], y + from[1], z + from[2]], from.map(q => -q / d * v)); s.step(3000); };

test('it stands still, drives, turns on the spot, brakes and backs up', ONCE, async t => {
  const s = await alone(), a = s.positions().slice(); s.step(6000);
  const b = s.positions().slice(); assert.ok(Math.hypot(b[nose] - a[nose], b[nose + 1] - a[nose + 1]) < 0.02, 'it does not creep'); assert.equal(s.stats().brokenBeams, 0);
  go(s, { gas: 1 }, 12); const fast = s.of(0); t.diagnostic(`${(Math.hypot(fast.vx, fast.vy) * 3.6).toFixed(0)} km/h after 12 s`); assert.ok(fast.vx > 12 && fast.vx < 21);
  const from = fast.x; go(s, { brake: 1 }, 3); t.diagnostic(`stops within ${(s.of(0).x - from).toFixed(1)} m`); assert.ok(s.of(0).x - from < 40);
  go(s, { handbrake: 1 }, 2); const h = turned(s.positions(), nose, stern), at = s.of(0);
  go(s, { steer: 1 }, 3); const more = turned(s.positions(), nose, stern) - h; assert.ok(more > 0.6, `turns left on the spot, ${more}`); assert.ok(Math.hypot(s.of(0).x - at.x, s.of(0).y - at.y) < 2.5);
  go(s, { handbrake: 1 }, 1.5); const back = s.of(0); go(s, { brake: 1 }, 4); assert.ok(Math.hypot(s.of(0).x - back.x, s.of(0).y - back.y) > 3); assert.equal(s.stats().brokenBeams, 0);
});

test('turret and gun go where they are aimed, stay there while the tank moves, and hardly swing', ONCE, async t => {
  const s = await alone(); s.gun(1, 0, false, 0); s.step(4000); s.gun(0, 0, false, 0); s.step(2000);
  const a = turned(s.positions(), muzzle, breech); assert.ok(a > 0.8 && a < 1.7, `${a}`);
  s.gun(0, 1, false, 0); s.step(1500); s.gun(0, 0, false, 0); s.step(2000); const up = lift(s.positions(), muzzle, breech); assert.ok(up > 0.05, `${up}`);
  let most = 0, least = 9; for (let i = 0; i < 20; i++) { s.step(100); const e = lift(s.positions(), muzzle, breech); most = Math.max(most, e); least = Math.min(least, e); }
  t.diagnostic(`moves ${((most - least) * 57.3).toFixed(2)}° at rest`); assert.ok(most - least < 0.004);
  s.controls({ ...NO_INPUT, gas: 1 }); let off = 0; for (let i = 0; i < 40; i++) { s.step(100); if (i > 25) off = Math.max(off, Math.abs(lift(s.positions(), muzzle, breech) - up)); }
  t.diagnostic(`${(off * 57.3).toFixed(1)}° off while pulling away`); assert.ok(off < 0.02);
});

test('it fires once per loading, kicks back, and the shell flies as the sight says', ONCE, async t => {
  const s = await alone({ boxes: [{ x: 150, y: 0, halfX: 1, halfY: 20, height: 12, yaw: 0 }] });
  const n = s.tank(true)!; assert.ok(n[T.what] > 0, 'the sight finds something');
  s.gun(0, 0, true, 0); let v = 0; for (let i = 0; i < 200; i++) { s.step(10); v = Math.min(v, s.of(0).vx); }
  t.diagnostic(`kicked back at ${(-v).toFixed(2)} m/s`); assert.ok(v < -0.02 && v > -1);
  s.step(2000); const all = s.shells().shots, kinds = done(s); assert.deepEqual(kinds.filter(k => k < 2).length, 1, 'it has to load first');
  const o = kinds.findIndex(k => k === DID.burst || k === DID.ground) * 8; assert.ok(o >= 0);
  const miss = Math.hypot(...[0, 1, 2].map(k => all[o + 2 + k] - n[T.at + k])); t.diagnostic(`${miss.toFixed(2)} m from where the sight said, at ${(n[T.at] - 4).toFixed(0)} m`); assert.ok(miss < 1.5, `${miss}`);
  s.step(4000); assert.equal(done(s).filter(k => k < 2).length, 2, 'held down, it fires again after loading');
});

test('explosive shells wreck cars, the truck too, but not a tank', ONCE, async t => {
  for (const [id, least] of [['sedan', 200], ['truck', 60]] as const) {
    const s = await facing(id, Math.PI / 2), z = id === 'truck' ? 1.3 : 0.6, e = s.stats().error; shot(s, 0, 38, id === 'truck' ? 1.8 : 0, z);
    const o = s.of(1), q = s.stats(); t.diagnostic(`${id}: ${o.broken} beams, dent ${(q.otherDent * 100).toFixed(0)} cm`); assert.ok(o.broken > least && q.otherDent > 0.05, id); assert.ok(s.positions().every(Number.isFinite)); assert.ok(Math.abs(q.error - e) < 3e4, `${q.error - e}`);
  }
  const s = await facing('tank', 0); shot(s, 0, 36, 0, 1, [-6, 0, 0]); assert.equal(s.tank(false, 1)![T.dead], 0); assert.ok(s.of(1).broken < 20);
});

test('piercing shells go through cars; a tank is thick in front and thin at the side', ONCE, async t => {
  const car = await facing('sedan', Math.PI / 2); shot(car, 1, 39, 0, 0.6); assert.ok(done(car).filter(k => k === DID.through).length >= 2, 'in on one side, out on the other'); assert.ok(car.of(1).broken < 200, 'a clean hole');
  const side = await facing('tank', Math.PI / 2); shot(side, 1, 38, 0, 1.05); t.diagnostic(`side: ${done(side)}`); assert.equal(side.tank(false, 1)![T.dead], 1);
  const front = await facing('tank', Math.PI); shot(front, 1, 36, 0, 1.05); t.diagnostic(`front: ${done(front)}`); assert.equal(front.tank(false, 1)![T.dead], 0);
  for (const s of [side, front]) { assert.ok(s.positions().every(Number.isFinite)); let high = 0; const p = s.positions(); for (let i = 2; i < p.length; i += 3) high = Math.max(high, p[i]); assert.ok(high < 12, `${high}`); }
});

test('with a broken track it limps, and turns around that side', ONCE, async () => {
  const s = await alone(), p = s.positions(); shot(s, 0, p[stern] + 2.2, 1.9, 0.35, [0, 6, 0]); // between hull and ground, where only the wheels are
  const n = s.tank()!; assert.deepEqual([n[T.broken], n[T.broken + 1], n[T.dead]], [1, 0, 0]);
  go(s, { gas: 1 }, 3); const slow = s.of(0); assert.ok(slow.vx > 1 && slow.vx < 4, `it limps, ${slow.vx} m/s`);
  const h = turned(s.positions(), nose, stern); go(s, { steer: 1 }, 2); const by = turned(s.positions(), nose, stern) - h; assert.ok(by > 0.4, `it turns around the dead track, ${by}`);
});

test('it rolls over a parked car and flattens it', ONCE, async t => {
  const s = await facing('sedan', Math.PI / 2, 14); go(s, { gas: 0.6 }, 9); const q = s.stats();
  t.diagnostic(`roof crushed, ${s.of(1).broken} beams; tank ${s.of(0).broken}; it got to ${s.of(0).x.toFixed(0)} m`); assert.ok(s.of(1).broken > 100 && s.of(0).broken < 40 && s.of(0).x > 14); assert.ok(q.otherDent > 0.2);
});

test('the page draws shells and tanks at any moment between two pictures', ONCE, () => {
  const log = new ShotLog(), stats = (time: number) => ({ time }) as never;
  log.add(Float64Array.from([1.001, DID.fired, 0, 0, 2, 1, 0, 0, 1.011, DID.burst, 9, 0, 2, -1, 0, 0]));
  assert.equal(shellsAt({ stats: stats(1) }, { stats: stats(1.02) }, 1.0005, log).length, 0);
  assert.equal(lastShot(log.all, 1.005), ''); assert.equal(lastShot(log.all, 1.02), 'Exploded on target'); assert.equal(log.between(1.001, 1.02).length, 1); log.clear(); assert.equal(lastShot(log.all, 9), '');
  const at = (x: number) => Float32Array.from([x, 0, 2, 900, 0, 0, 0]), mid = shellsAt({ stats: stats(1), fire: at(0) }, { stats: stats(1.01), fire: at(9) }, 1.005, log); assert.equal(mid.length, 1); assert.ok(Math.abs(mid[0].at[0] - 4.5) < 0.01);
  const a = new Float32Array(16), b = new Float32Array(16); a[T.way] = 1; b[T.way] = 3; a[T.reload] = 2; b[T.reload] = 1; const m = tanksAt({ stats: stats(1), tanks: [a] }, { stats: stats(1.01), tanks: [b] }, 0.5)![0]!; assert.equal(m[T.way], 2); assert.equal(m[T.reload], 1.5);
});

test('its tracks grip grass almost like a road, while ice stays slippery', ONCE, async t => {
  const slide = async (ground: number) => { // how fast it slips sideways in a hard turn at speed
    const s = await alone(); s.ground(ground); go(s, { gas: 1 }, 7); let most = 0; s.controls({ ...NO_INPUT, gas: 1, steer: 1 });
    for (let i = 0; i < 40; i++) { s.step(100); const o = s.of(0), h = turned(s.positions(), nose, stern); most = Math.max(most, Math.abs(Math.cos(h) * o.vy - Math.sin(h) * o.vx)); }
    return most;
  };
  const [road, grass, ice] = [await slide(0), await slide(5), await slide(8)]; t.diagnostic(`sideways ${road.toFixed(1)} on the road, ${grass.toFixed(1)} on grass, ${ice.toFixed(1)} m/s on ice`);
  assert.ok(grass < 1 && grass < road + 0.5 && ice > 2);
});

/** How far the barrel strays from the horizon and from its bearing, mrad, while something shakes the tank. */
const strays = async (on: boolean, hold: boolean, shake: (s: Sim, k: number) => void, steps = 60) => {
  const s = await alone(); s.stabilizer(on, hold); s.step(400); let low = 9, high = -9, side = 0, from: number | undefined;
  for (let k = 0; k < steps; k++) { shake(s, k); s.step(200); const p = s.positions(), up = lift(p, muzzle, breech), way = turned(p, muzzle, breech); from ??= way; low = Math.min(low, up); high = Math.max(high, up); side = Math.max(side, Math.abs(Math.atan2(Math.sin(way - from), Math.cos(way - from)))); }
  return { up: (high - low) * 1000, side: side * 1000, broken: s.stats().brokenBeams };
};
test('the stabilizer keeps the gun still while the tank stops hard, fires and turns', ONCE, async t => {
  const stop = (s: Sim, k: number) => s.controls({ ...NO_INPUT, ...(k < 40 ? { gas: 1 } : { brake: 1 }) }), fire = (s: Sim, k: number) => s.gun(0, 0, k === 5, 0), turn = (s: Sim) => s.controls({ ...NO_INPUT, gas: 0.5, steer: 1 });
  const [a, b, c, d, e] = await Promise.all([strays(true, false, stop), strays(false, false, stop), strays(true, false, fire, 30), strays(false, false, fire, 30), strays(true, true, turn, 30)]);
  t.diagnostic(`stopping ${a.up.toFixed(1)} mrad, without ${b.up.toFixed(1)}; firing ${c.up.toFixed(1)}, without ${d.up.toFixed(1)}; turning ${e.side.toFixed(1)} sideways`);
  assert.ok(a.up < 6 && b.up > 60); assert.ok(c.up < 3 && d.up > 8); assert.ok(e.side < 6); assert.equal(a.broken + c.broken + e.broken, 0);
});
test('the marks in the sight agree with how shells fly, and the zoom with the angle', ONCE, async () => {
  for (const kind of [0, 1]) { const s = await alone({ boxes: [] }); s.shoot(kind, [0, 0, 30], [kind ? 1550 : 900, 0, 0]); let far = 0, low = 0; for (let k = 0; k < 40; k++) { s.step(50); const f = s.shells().shells; if (f.length) { far = f[0]; low = 30 - f[2]; } } assert.ok(far > 700); assert.ok(Math.abs(Math.atan2(low, far) - drop(kind, far)) < 1e-4, `${kind}: ${low} m lower after ${far}`); }
  assert.ok(Math.abs(Math.tan(sightAngle(2) * Math.PI / 360) / Math.tan(sightAngle(16) * Math.PI / 360) - 8) < 1e-9);
});

test('the gun follows the mouse: there quickly, no overshoot, and it stays there while the tank drives and turns', ONCE, async () => {
  const s = await alone(), at = { way: 0.9, up: 0.06 }, off = () => { const p = s.positions(), d = turned(p, muzzle, breech) - at.way; return [Math.atan2(Math.sin(d), Math.cos(d)), lift(p, muzzle, breech) - at.up]; };
  const chase = (seconds: number, c: object, each: () => void) => { s.controls({ ...NO_INPUT, ...c }); for (let k = 0; k < seconds * 100; k++) { const { turn: t, lift: l } = follow(s.tank()!, at); s.gun(t, l, false, 0); s.stabilizer(true, true); s.step(20); each(); } };
  let past = 0; chase(3, {}, () => { past = Math.max(past, off()[0]); });
  assert.ok(past < 0.006, `shoots past by ${(past * 1000).toFixed(1)} mrad`); assert.ok(Math.abs(off()[0]) < 0.004 && Math.abs(off()[1]) < 0.004, off().map(v => (v * 1000).toFixed(1)).join(' '));
  let worst = 0; chase(1.5, { gas: 1 }, () => {}); chase(3, { gas: 0.6, steer: 0.3 }, () => { worst = Math.max(worst, Math.abs(off()[0])); }); assert.ok(worst < 0.03, `off by ${(worst * 1000).toFixed(0)} mrad in a bend`);
  at.way -= 0.01; chase(0.6, {}, () => {}); assert.ok(Math.abs(off()[0]) < 0.004, 'small moves too');
});
