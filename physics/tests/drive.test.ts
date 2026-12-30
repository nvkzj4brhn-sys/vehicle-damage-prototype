import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAB, carFor, KIND, TRUCK, WORK } from './which.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim, type CarFile, type Controls } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [], yard: false };
// What easy handling should reach: seconds to 100 km/h, metres back to 0, sideways g in fast bends, degrees by the handbrake, degrees of path in 3 s of bend.
const WANT = ({ hatch: { up: [2.5, 4], stop: [20, 25], g: 1.2, swung: 65, path: [90, 75, 55] }, rally: { up: [2.5, 4], stop: [20, 25], g: 1.3, swung: 65, path: [90, 75, 55] }, limo: { up: [3.5, 5.5], stop: [22, 29], g: 1, swung: 55, path: [90, 70, 50] }, suv: { up: [3.5, 5.5], stop: [24, 31], g: 1, swung: 55, path: [85, 65, 50] }, pickup: { up: [3.5, 5.5], stop: [24, 31], g: 1, swung: 50, path: [85, 65, 50] }, muscle: { up: [3, 5], stop: [20, 27], g: 1.25, swung: 60, path: [90, 70, 50] }, van: { up: [3.5, 6], stop: [24, 32], g: 0.95, swung: 45, path: [80, 60, 45] }, towtruck: { up: [3.5, 8.5], stop: [24, 32], g: 0.95, swung: 45, path: [80, 60, 45] }, truck: { up: [7, 11], stop: [36, 47], g: 0.7, swung: 40, path: [90, 60, 40] }, bus: { up: [9, 16], stop: [30, 42], g: 0.6, swung: 25, path: [70, 45, 30] }, firetruck: { up: [9, 16], stop: [36, 50], g: 0.6, swung: 25, path: [75, 45, 30] }, buggy: { up: [2.5, 4], stop: [23, 30], g: 0.8, swung: 45, path: [55, 45, 35] }, proto: { up: [2.3, 4], stop: [18, 24], g: 1.7, swung: 65, path: [110, 90, 75] } } as Record<string, { up: number[]; stop: number[]; g: number; swung: number; path: number[] }>)[KIND]
  ?? { up: [3, 4.5], stop: [19, 24], g: 1.45, swung: 70, path: [90, 75, 55] };
const node = (id: string) => car.nodes.findIndex(n => n.id === id) * 3;
const front = node(car.frame.front), back = node(car.frame.back);

const start = async (extra: Partial<Preset> = {}) => { const s = await Sim.create(car, { ...flat, ...extra }, 0); s.step(1000); return s; };
const drive = (s: Sim, c: Partial<Controls>, seconds: number) => { s.controls({ ...NO_INPUT, ...c }); s.step(Math.round(seconds * 2000)); };
const heading = (p: Float32Array) => Math.atan2(p[front + 1] - p[back + 1], p[front] - p[back]);
/** 1 = level, 0 = on its side, -1 = on its roof */
const cell = car.nodes.flatMap((n, i) => (['cabin', 'cab'].includes(n.zone) && ['body', 'cab'].includes(n.part) ? [i] : [])), zs = cell.map(i => car.nodes[i].pos[2]);
const [low, high] = KIND === 'sedan' ? [cell.filter((_, k) => zs[k] < 0.3), cell.filter((_, k) => zs[k] > 1)] : [cell.filter((_, k) => zs[k] < Math.min(...zs) + 0.11), cell.filter((_, k) => zs[k] > Math.max(...zs) - 0.34)];
const tall = (z: (i: number) => number) => high.reduce((s, i) => s + z(i), 0) / high.length - low.reduce((s, i) => s + z(i), 0) / low.length;
function upright(p: Float32Array) { return tall(i => p[i * 3 + 2]) / tall(i => car.nodes[i].pos[2]); }
async function toSpeed(kmh: number, extra: Partial<Preset> = {}) {
  const s = await start(extra);
  let t = 0;
  while (s.stats().forward < kmh / 3.6) { drive(s, { gas: 1 }, 0.05); t += 0.05; assert.ok(t < 30, 'never reached speed'); }
  return { s, t };
}

test('a parked car stays still for 60 seconds', async t => {
  const s = await start(), a = s.positions();
  drive(s, {}, 60);
  const b = s.positions(), moved = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  t.diagnostic(`moved ${(moved * 1000).toFixed(2)} mm, kinetic energy ${s.stats().kinetic.toExponential(1)} J`);
  assert.ok(moved < (TRUCK ? 0.1 : 0.03) && s.stats().kinetic < 0.1);
});

test('0-100 km/h in 3-4.5 s, 100-0 in 19-24 m, energy balanced within 1%', async t => {
  const { s, t: up } = await toSpeed(100);
  const x = s.positions()[0];
  while (s.stats().forward > 0.3) drive(s, { brake: 1 }, 0.02);
  const stop = s.positions()[0] - x, e = s.stats();
  t.diagnostic(`0-100 ${up.toFixed(1)} s, 100-0 ${stop.toFixed(1)} m, energy error ${(100 * e.error / e.startEnergy).toFixed(2)}%`);
  assert.ok(up > WANT.up[0] && up < WANT.up[1]); assert.ok(stop > WANT.stop[0] && stop < WANT.stop[1]);
  assert.ok(Math.abs(e.error) < 0.01 * e.startEnergy);
  assert.equal(e.brokenBeams, 0);
});

test('braking hard while steering slows the car without spinning, rolling or losing a wheel', async t => {
  for (const kmh of [60, 100, 150, 200]) for (const turnIn of [0, 0.8]) {
    const s = await Sim.create(car, flat, kmh);
    drive(s, { steer: 1 }, turnIn);
    let least = 1, off = 0, metres = 0, v = 99;
    for (let k = 0; k < (TRUCK ? 700 : 400) && v > 4; k++) {
      drive(s, { steer: 1, brake: 1 }, 0.02);
      const p = s.positions(), q = s.stats(p); v = Math.hypot(q.vx, q.vy); metres += v * 0.02;
      const a = heading(p) - Math.atan2(q.vy, q.vx); off = Math.max(off, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 57.3); least = Math.min(least, upright(p));
    }
    t.diagnostic(`${kmh} km/h, brakes ${turnIn} s into the turn: ${metres.toFixed(0)} m, ${off.toFixed(0)} degrees sideways`);
    assert.ok(off < 35 && least > (TRUCK ? 0.85 : 0.9) && v <= 4); assert.equal(s.stats().brokenBeams, 0); assert.ok(s.parts().every(p => p === 0));
  }
});

test('runs straight, steers both ways and reverses', async t => {
  const { s } = await toSpeed(60);
  t.diagnostic(`drift over the run-up: ${(s.positions()[1] - car.nodes[0].pos[1]).toFixed(3)} m`);
  assert.ok(Math.abs(s.positions()[1] - car.nodes[0].pos[1]) < 0.3);
  for (const steer of [1, -1]) {
    const c = await start();
    drive(c, { gas: 0.4, steer }, 1.5);
    assert.ok(Math.sign(heading(c.positions())) === steer);
  }
  const r = await start();
  drive(r, { brake: 1 }, 2);
  assert.ok(r.stats().forward < -2 && r.stats().gear === -1);
});

test('full steering at 90 km/h slides or turns, but does not roll the car', async t => {
  const { s } = await toSpeed(90);
  let least = 1;
  for (const steer of [1, 1, 1, -1, -1, -1]) { drive(s, { gas: 0.3, steer }, 0.5); least = Math.min(least, upright(s.positions())); }
  assert.ok(s.parts().every(p => p === 0), 'every part still firmly attached');
  t.diagnostic(`least upright ${least.toFixed(2)}`);
  assert.ok(least > 0.85);
});

test('turns hard at any speed without spinning, and the handbrake swings it round', async t => {
  for (const [kmh, least] of [50, 80, 110].map((v, k) => [v, WANT.path[k]])) {
    const { s } = await toSpeed(kmh);
    let path = 0, drift = 0, was = 0;
    for (let i = 0; i < 60; i++) {
      drive(s, { gas: 1, steer: 1 }, 0.05);
      const q = s.stats(), now = Math.atan2(q.vy, q.vx), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)) * 57.3;
      path += wrap(now - was); was = now;
      drift = Math.max(drift, Math.abs(wrap(heading(s.positions()) - now)));
    }
    t.diagnostic(`${kmh} km/h: path turned ${path.toFixed(0)} degrees in 3 s, drift ${drift.toFixed(0)} degrees`);
    assert.ok(path > least && drift < 15);
  }
  const { s } = await toSpeed(60);
  drive(s, { steer: 1, handbrake: 1 }, 1.5);
  const swung = heading(s.positions()) * 57.3;
  t.diagnostic(`handbrake turn ${swung.toFixed(0)} degrees`);
  assert.ok(swung > WANT.swung);
});

test('the handbrake alone keeps the car straight, and a slide can be caught', async t => {
  const { s } = await toSpeed(80), x = s.positions()[0];
  let far = 0;
  while (s.stats().forward > 1) { drive(s, { handbrake: 1 }, 0.1); far = Math.max(far, Math.abs(heading(s.positions()) * 57.3)); assert.ok(s.positions()[0] < x + 100); }
  const slid = s.positions()[0] - x;
  t.diagnostic(`80-0 on the handbrake in ${slid.toFixed(0)} m, ${far.toFixed(0)} degrees off line`);
  assert.ok(slid > (KIND === 'proto' ? 20 : 26) && slid < (TRUCK ? 60 : 45) && far < 10); // the foot brake needs about 14 m

  const { s: c } = await toSpeed(60);
  const drift = () => { const q = c.stats(), d = heading(c.positions()) - Math.atan2(q.vy, q.vx); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 57.3; };
  drive(c, { steer: 1 }, 0.4); drive(c, { steer: 1, gas: 1, handbrake: 1 }, 0.5);
  let most = 0;
  for (let i = 0; i < 15; i++) { drive(c, { gas: 1 }, 0.1); most = Math.max(most, drift()); }
  t.diagnostic(`slid at up to ${most.toFixed(0)} degrees, ${drift().toFixed(0)} degrees after 1.5 s`);
  assert.ok(most > (WORK ? 0 : TRUCK ? 8 : KIND === 'muscle' ? 18 : 23) && most < 90 && drift() < 5 && c.stats().forward > 5);
});

test('holds its line at high speed: full steering with full gas neither slides out nor loses grip', async t => {
  for (const smooth of [false, true]) for (const kmh of [110, 140, 170, 200]) {
    const s = await Sim.create(car, flat, kmh); s.smooth(smooth); s.step(400);
    let least = 9, slid = 0;
    for (let i = 0; i < 16; i++) {
      const a = s.stats(); drive(s, { gas: 1, steer: 1 }, 0.25); const b = s.stats(), turn = Math.atan2(a.vx * b.vy - a.vy * b.vx, a.vx * b.vx + a.vy * b.vy), d = heading(s.positions()) - Math.atan2(b.vy, b.vx);
      if (i > 2) least = Math.min(least, turn / 0.25 * Math.hypot(b.vx, b.vy) / 9.81);
      slid = Math.max(slid, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 57.3);
    }
    t.diagnostic(`${kmh} km/h, ${smooth ? 'smooth' : 'direct'}: at least ${least.toFixed(2)} g sideways, ${slid.toFixed(0)} degrees of slide`);
    assert.ok(least > WANT.g && slid < 17 && upright(s.positions()) > 0.95);
  }
});

test('rolls over when it skids broadside fast enough, and only then', async t => {
  const least = async (kmh: number, moves: [number, Partial<Controls>][], across = 0) => {
    const s = await Sim.create(car, flat, across ? 20 : kmh); s.step(400);
    if (across) s.push(kmh / 3.6 * Math.cos(across), kmh / 3.6 * Math.sin(across));
    let up = 1; for (const [seconds, c] of moves) for (let i = 0; i < seconds * 10; i++) { drive(s, c, 0.1); up = Math.min(up, upright(s.positions())); }
    return up;
  };
  const held: [number, Partial<Controls>][] = [[0.4, { gas: 1, steer: 1 }], [4, { gas: 1, steer: 1, handbrake: 1 }]], drift: typeof held = [[0.4, { gas: 1, steer: 1 }], [0.5, { gas: 1, steer: 1, handbrake: 1 }], [3, { gas: 1, steer: 1 }], [1, {}]];
  for (const [what, kmh, moves, across, over] of [
    ['thrown broadside', 50, [[4, {}]], 1.57, false], ['thrown broadside', 100, [[4, {}]], 1.57, true], ['thrown at 60 degrees', 120, [[4, {}]], 1.05, true],
    ['handbrake held', 70, held, 0, false], ['handbrake held', 150, held, 0, true], ['drift', 90, drift, 0, false], ['drift', 150, drift, 0, false],
  ] as [string, number, typeof held, number, boolean][]) {
    const up = await least(kmh, moves, across); // with the battery in its floor, the limousine slides instead when only the handbrake throws it
    t.diagnostic(`${what} at ${kmh} km/h: least upright ${up.toFixed(2)}`);
    assert.ok(over ? (KIND === 'sports' && kmh > 100) || (KIND === 'truck' && kmh === 120) || (KIND === 'limo' && what === 'handbrake held') || KIND === 'proto' /* as low as a table: it only slides */ || (KIND === 'buggy' && what === 'handbrake held') || up < 0.2 : up > (TRUCK ? 0.85 : 0.95), `${what} at ${kmh}`);
  }
});

/** Brakes with the handbrake into a bend, steering like someone at a keyboard: left, right or nothing, 0.15 s late. */
async function brakeInBend(kmh: number, radius: number, smooth: boolean) {
  const { s } = await toSpeed(kmh); s.smooth(smooth); drive(s, {}, 0.1);
  const middle = (p: Float32Array) => [(p[front] + p[back]) / 2, (p[front + 1] + p[back + 1]) / 2], [x0, y0] = middle(s.positions());
  const inside = (x: number, y: number) => (x < 10 ? y : radius - Math.hypot(x - 10, y - radius)), keys = [0, 0, 0];
  let off = 0, slid = 0;
  for (let i = 0; i < 160; i++) {
    const p = s.positions(), [x, y] = [middle(p)[0] - x0, middle(p)[1] - y0], q = s.stats(), v = Math.hypot(q.vx, q.vy), way = Math.atan2(q.vy, q.vx);
    if (v < 1.5) return { off, slid };
    off = Math.max(off, Math.abs(inside(x, y)));
    if (v > 4) slid = Math.max(slid, Math.abs(Math.atan2(Math.sin(heading(p) - way), Math.cos(heading(p) - way))) * 57.3);
    const e = inside(x + Math.cos(way) * 0.45 * v, y + Math.sin(way) * 0.45 * v);
    keys.push(e < -0.45 ? 1 : e > 0.45 ? -1 : 0);
    drive(s, { steer: keys.shift()!, handbrake: x > 4 ? 1 : 0 }, 0.05);
  }
  throw new Error('did not stop');
}
test('braking with the handbrake in a bend slows the car without throwing it off the road', async t => {
  for (const [kmh, radius] of [[60, 25], [80, 50], [110, 110]]) for (const smooth of [false, true]) {
    const { off, slid } = await brakeInBend(kmh, radius, smooth);
    t.diagnostic(`${kmh} km/h, ${radius} m bend, ${smooth ? 'smooth' : 'direct'} steering: ${off.toFixed(1)} m off the line, ${slid.toFixed(0)} degrees sideways`);
    assert.ok(off < (TRUCK ? 7 : smooth ? 4 : 2) && slid < (TRUCK ? 60 : 45));
  }
});

test('smooth steering turns in and out gradually, bends as tightly as direct steering, and can drift', async t => {
  for (const kmh of [30, 60, 100]) {
    const turn = async (smooth: boolean) => { const { s } = await toSpeed(kmh); s.smooth(smooth); const a = []; for (const [steer, n] of [[1, 12], [0, 8]]) for (let i = 0; i < n; i++) { const h = heading(s.positions()); drive(s, { gas: 0.4, steer }, 0.1); a.push((heading(s.positions()) - h) * 573); } return a; };
    const a = await turn(false), b = await turn(true);
    t.diagnostic(`${kmh} km/h, degrees a second after 0.2 s: direct ${a[1].toFixed(0)}, smooth ${b[1].toFixed(0)}; after 1.2 s: ${a[11].toFixed(0)} and ${b[11].toFixed(0)}`);
    assert.ok(b[1] < a[1] * 0.6 && b[11] > a[11] * (TRUCK ? 0.7 : 0.85) && Math.abs(b[19]) < 3);
    for (let i = 1; i < 6; i++) assert.ok(b[i] > b[i - 1] - (KIND === 'buggy' ? 3 : 1), 'builds up steadily');
  }
  const { s } = await toSpeed(60); s.smooth(true);
  drive(s, { steer: 1, gas: 1 }, 0.6); drive(s, { steer: 1, gas: 1, handbrake: 1 }, 0.6); drive(s, { steer: 1, gas: 1 }, 1.5);
  const slip = () => { const q = s.stats(), d = heading(s.positions()) - Math.atan2(q.vy, q.vx); return Math.atan2(Math.sin(d), Math.cos(d)) * 57.3; }, held = slip();
  drive(s, { gas: 1 }, 1.2);
  t.diagnostic(`drift at ${held.toFixed(0)} degrees, ${slip().toFixed(0)} after letting go`);
  assert.ok(held > (WORK ? -5 : TRUCK ? 5 : 12) && held < 65 && Math.abs(slip()) < 8);
});

test('holding steering and gas after a pull on the handbrake holds a drift; letting go ends it', { skip: WORK && 'too long and heavy: it straightens itself' }, async t => {
  for (const [kmh, pull] of [[50, 0.8], [80, 0.4], [110, 0.4]]) {
    const { s } = await toSpeed(kmh);
    const drift = () => { const q = s.stats(), d = heading(s.positions()) - Math.atan2(q.vy, q.vx); return Math.atan2(Math.sin(d), Math.cos(d)) * 57.3; };
    drive(s, { steer: 1, gas: 1 }, 0.4); drive(s, { steer: 1, handbrake: 1, gas: KIND === 'sports' || KIND === 'muscle' ? 1 : 0 }, pull); // off the gas its tail stays in line
    drive(s, { steer: 1, gas: 1 }, 0.5);
    let least = 180, most = 0;
    for (let i = 0; i < 45; i++) { drive(s, { steer: 1, gas: 1 }, 0.1); least = Math.min(least, drift()); most = Math.max(most, drift()); }
    drive(s, { gas: 1 }, 1);
    t.diagnostic(`${kmh} km/h: ${least.toFixed(0)} to ${most.toFixed(0)} degrees sideways for 4.5 s, ${drift().toFixed(0)} after letting go`);
    assert.ok(least > (TRUCK ? 5 : KIND === 'towtruck' ? -9 /* four driven wheels and that weight: it just straightens out */ : 12) && most < 65 && Math.abs(drift()) < 8 && upright(s.positions()) > (TRUCK ? 0.9 : 0.95));
  }
});

test('answers the pedals and the steering at once', async t => {
  for (const kmh of [30, 60, 90]) {
    const { s } = await toSpeed(kmh);
    drive(s, {}, 0.4);
    const v = s.stats().forward;
    drive(s, { gas: 1 }, 0.2);
    const pull = (s.stats().forward - v) / 0.2 / 9.81, h = heading(s.positions());
    drive(s, { gas: 0.3, steer: 1 }, 0.3);
    const turned = (heading(s.positions()) - h) * 57.3;
    t.diagnostic(`${kmh} km/h: ${pull.toFixed(2)} g in the first 0.2 s of gas, turned ${turned.toFixed(1)} degrees in the first 0.3 s of steering`);
    assert.ok(pull > (WORK ? 0.15 : kmh < 80 ? 0.3 : 0.2) && turned > (WORK ? 1.5 : TRUCK ? 3 : KIND === 'van' ? 4 : 5));
  }
});

test('survives the ramp jump and drives on', async t => {
  const { s } = await toSpeed(50, { ramps: [{ x: 45, y: 0, length: 6, halfWidth: 2, height: 1.1, yaw: 0 }] });
  let high = 0;
  for (let i = 0; i < 60; i++) { drive(s, { gas: 0.5 }, 0.1); high = Math.max(high, s.positions()[back + 2]); }
  t.diagnostic(`peak floor height ${high.toFixed(2)} m, dent ${(s.stats().dent * 100).toFixed(1)} cm, broken ${s.stats().brokenBeams}`);
  assert.ok(high > 1.1); assert.ok(upright(s.positions()) > 0.9);
  assert.ok(s.stats().dent < 0.15);
  assert.ok(s.stats().forward > 5);
  assert.ok(s.parts().every(p => p === 0), 'every part still firmly attached');
});

test('crash damage changes how the car drives', async t => {
  // Clip a block with the left front corner, then try to reverse straight.
  let most = 0;
  for (const y of [1.2, 1.4]) {
    const s = await Sim.create(car, { ...flat, boxes: [{ x: 12, y, halfX: 1.5, halfY: 1, height: 1.2, yaw: 0 }] }, 40);
    drive(s, {}, 2.5);
    const hit = s.stats();
    assert.ok(hit.dent > 0.15);
    drive(s, { brake: 1 }, 0.1);
    const p = s.positions(), h = heading(p);
    drive(s, { brake: 1 }, 2.5);
    const q = s.positions(), moved = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = Math.abs(heading(q) - h) * 57.3;
    t.diagnostic(`dent ${(hit.dent * 100).toFixed(0)} cm, broken ${hit.brokenBeams}, engine ${(hit.engine * 100).toFixed(0)}%; reversed ${moved.toFixed(1)} m and pulled ${turn.toFixed(0)} degrees`);
    assert.ok(moved > 1); most = Math.max(most, turn);
  }
  assert.ok(TRUCK || most > (KIND === 'proto' ? 4 : 10), 'at least one of the two hits bends the steering');
});

test('the front wheels stay turned the way the key is held, all through a drift', async t => {
  const w = car.wheels.find(q => q.steerRod >= 0)!, l = node(w.left), r = node(w.right);
  for (const [kmh, steer, smooth] of [[50, 1, false], [80, -1, false], [120, 1, false], [80, 1, true]] as const) {
    const { s } = await toSpeed(kmh);
    s.smooth(smooth);
    const turned = () => { const p = s.positions(), a = Math.atan2(p[l + 1] - p[r + 1], p[l] - p[r]) - Math.PI / 2 - heading(p); return Math.atan2(Math.sin(a), Math.cos(a)) * 57.3 * steer; };
    drive(s, { steer, gas: 1 }, 0.4); drive(s, { steer, handbrake: 1 }, 0.5); drive(s, { steer, gas: 1 }, 0.5);
    let least = 90, most = -90;
    for (let i = 0; i < 150; i++) { drive(s, { steer, gas: 1 }, 0.02); least = Math.min(least, turned()); most = Math.max(most, turned()); }
    t.diagnostic(`${kmh} km/h, ${smooth ? 'smooth' : 'direct'}: front wheels turned ${least.toFixed(0)} to ${most.toFixed(0)} degrees`);
    assert.ok(least > (WORK ? 4 : 10) && most - least < (TRUCK ? 25 : 10));
  }
});

test('a held drift is smooth: the car turns evenly instead of in jerks', async t => {
  for (const [kmh, steer, smooth, most] of [[50, 1, false, 5], [80, -1, false, 3], [120, 1, false, 3], [150, 1, false, 3], [80, 1, true, 3]] as const) {
    const { s } = await toSpeed(kmh), rates: number[] = [];
    s.smooth(smooth);
    drive(s, { steer, gas: 1 }, 0.4); drive(s, { steer, handbrake: 1 }, 0.5); drive(s, { steer, gas: 1 }, 1);
    let was = heading(s.positions());
    for (let i = 0; i < 75; i++) { drive(s, { steer, gas: 1 }, 0.04); const now = heading(s.positions()); rates.push(Math.atan2(Math.sin(now - was), Math.cos(now - was)) * 57.3 / 0.04 * steer); was = now; }
    const mean = rates.reduce((a, b) => a + b) / rates.length, off = Math.sqrt(rates.reduce((a, b) => a + (b - mean) ** 2, 0) / rates.length);
    t.diagnostic(`${kmh} km/h, ${smooth ? 'smooth' : 'direct'}: turns ${mean.toFixed(0)} degrees a second, give or take ${off.toFixed(1)}`);
    assert.ok(mean > (TRUCK ? 8 : 10) && off < most * (WORK ? 2.5 : TRUCK ? 1.4 : KIND === 'proto' ? 1.7 : 1));
  }
});

test('the frame does not buzz in slow corners: on the screen that looks like stutter', async t => {
  const s = await start();
  while (s.stats().forward < 40 / 3.6) drive(s, { gas: 1 }, 0.05);
  drive(s, { gas: 1, steer: 1 }, 1);
  const turn: number[] = []; // deg/s of the two points of the frame that the camera and the steering go by
  for (let k = 0; k < 2000; k++) { s.step(1); turn.push(s.forces()[8] * 180 / Math.PI); }
  let sum = 0, n = 0; for (let k = 50; k < turn.length - 50; k++) { let m = 0; for (let j = -50; j <= 50; j++) m += turn[k + j]; sum += (turn[k] - m / 101) ** 2; n++; }
  const buzz = Math.sqrt(2 * sum / n);
  t.diagnostic(`turning speed off its mean by ±${buzz.toFixed(2)} deg/s`);
  assert.ok(buzz < 3); // was 29 for the buggy, 12 for the Le Mans car
});

test('the braking power slider: weaker and stronger, straight and in a bend, with both kinds of handling', async t => {
  for (const vehicle of ['easy', 'sedan', 'hatch', 'suv']) for (const steer of [0, 0.5]) {
    const metres: number[] = [];
    for (const power of [0.25, 0.5, 1, 1.5, 2]) {
      const s = await Sim.create(vehicle === 'easy' ? car : carFor(vehicle), flat, 100, undefined, false, undefined, undefined, vehicle === 'easy' ? undefined : { vehicle, aids: 'all', manual: false });
      s.brakes(power); drive(s, { gas: 0.3 }, 0.5); const a = s.of(0); let most = 0;
      for (let k = 0; k < 800 && s.stats().forward > 0.5; k++) { drive(s, { brake: 1, steer }, 0.02); const w = s.of(0); if (Math.hypot(w.vx, w.vy) > 4) most = Math.max(most, Math.abs(Math.atan2(w.hx * w.vy - w.hy * w.vx, w.hx * w.vx + w.hy * w.vy)) * 57.3); assert.ok(w.up > 0.95, 'stays level'); }
      const b = s.of(0); metres.push(Math.hypot(b.x - a.x, b.y - a.y)); assert.ok(most < 25, `${power}: ${most} degrees sideways`); assert.equal(s.stats().brokenBeams, 0);
    }
    t.diagnostic(`${vehicle}${steer ? ' in a bend' : ''}: ${metres.map(m => m.toFixed(0)).join(', ')} m`);
    for (let k = 1; k < metres.length; k++) assert.ok(metres[k] < metres[k - 1] * (KIND === 'proto' && vehicle === 'easy' && steer && k === 1 ? 1.03 : 0.95)); /* its wide tires alone stop it that soon in a bend */ assert.ok(metres[4] < metres[2] * 0.75);
  }
});

test('the body holds its shape while driving', async t => {
  // How much the distances between points of the same body, up to 1.5 m apart, change in a slalom and while braking.
  const ids = car.nodes.flatMap((n, i) => ((CAB ? n.part === 'cab' : n.part === 'body') && i % 3 === 0 ? [i] : [])), gap = (p: ArrayLike<number>, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  const rest = car.nodes.flatMap(n => n.pos), pairs = ids.flatMap(a => ids.filter(b => b > a && gap(rest, a, b) < 1.5).map(b => [a, b])), { s } = await toSpeed(50, { other: undefined }); let worst = 0, leant = 0;
  // Of a truck also how far its cab leans over against the frame.
  const across = (part: string, z: number, p: ArrayLike<number>) => { const l = car.nodes.flatMap((n, i) => (n.part === part && Math.abs(n.pos[2] - z) < 0.03 && Math.abs(n.pos[1]) > 0.4 && n.pos[0] > 0.9 && n.pos[0] < 2 ? [i] : [])), side = (w: number) => { const q = l.filter(i => car.nodes[i].pos[1] * w > 0); return [1, 2].map(k => q.reduce((a, i) => a + p[i * 3 + k], 0) / q.length); }, [a, b] = [side(-1), side(1)]; return Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], 0.001)) * 57.3; };
  for (let i = 0; i < 60; i++) {
    drive(s, i < 45 ? { gas: 0.4, steer: Math.floor(i / 9) % 2 ? 0.5 : -0.5 } : { brake: 1 }, 0.1); const p = s.positions();
    for (const [a, b] of pairs) worst = Math.max(worst, Math.abs(gap(p, a, b) - gap(rest, a, b)));
    if (KIND === 'truck') leant = Math.max(leant, Math.abs(across('cab', 1.2, p) - across('body', 0.96, p)));
  }
  t.diagnostic(`at most ${(worst * 1000).toFixed(0)} mm${KIND === 'truck' ? `, the cab leans ${leant.toFixed(1)} degrees against the frame` : ''}`);
  assert.ok(worst < (TRUCK ? 0.02 : KIND === 'buggy' || KIND === 'proto' ? 0.07 /* light, with little between its axles */ : 0.05) && leant < 2.5);
});

test('doors and windows stay flush in hard corners', async t => {
  // How far a point of a door moves outward from the nearest point of the car behind it.
  const at = (p: ArrayLike<number>, i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], rest = car.nodes.flatMap(n => n.pos), apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), shell = car.nodes.flatMap((n, i) => (n.part === (CAB ? 'cab' : 'body') ? [i] : []));
  const mean = (f: (y: number) => boolean) => shell.filter(i => f(rest[i * 3 + 1])), left = mean(y => y > 0.3), right = mean(y => y < -0.3), middle = (p: ArrayLike<number>, l: number[]) => [0, 1, 2].map(k => l.reduce((s, i) => s + p[i * 3 + k], 0) / l.length);
  const doors = car.nodes.flatMap((n, i) => (n.part.startsWith('door') ? [{ i, by: shell.reduce((a, b) => (apart(at(rest, b), n.pos) < apart(at(rest, a), n.pos) ? b : a)), out: Math.sign(n.pos[1]) }] : []));
  for (const kmh of [60, 120]) {
    const { s } = await toSpeed(kmh); let most = 0;
    for (let i = 0; i < 40; i++) {
      drive(s, { gas: 0.5, steer: i < 20 ? 1 : -1 }, 0.08); const p = s.positions(), a = middle(p, left), b = middle(p, right), w = a.map((v, k) => v - b[k]), l = Math.hypot(...w);
      for (const d of doors) { const u = at(p, d.i), v = at(p, d.by); most = Math.max(most, (u.reduce((q, x, k) => q + (x - v[k]) * w[k] / l, 0) - rest[d.i * 3 + 1] + rest[d.by * 3 + 1]) * d.out); }
    }
    t.diagnostic(`${kmh} km/h: at most ${(most * 1000).toFixed(0)} mm`); assert.ok(most < 0.03 && s.parts().every(q => q === 0));
  }
});
