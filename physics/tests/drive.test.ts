import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim, type CarFile, type Controls } from '../../web/src/sim.ts';

const car: CarFile = JSON.parse(readFileSync(new URL(`../../cars/${process.env.CAR ?? 'sedan'}.json`, import.meta.url), 'utf8'));
const flat: Preset = { ...PRESETS.find(p => p.drive)!, boxes: [], poles: [], ramps: [] };
const node = (id: string) => car.nodes.findIndex(n => n.id === id) * 3;
const front = node(car.frame.front), back = node(car.frame.back);

const start = async (extra: Partial<Preset> = {}) => { const s = await Sim.create(car, { ...flat, ...extra }, 0); s.step(1000); return s; };
const drive = (s: Sim, c: Partial<Controls>, seconds: number) => { s.controls({ ...NO_INPUT, ...c }); s.step(Math.round(seconds * 2000)); };
const heading = (p: Float32Array) => Math.atan2(p[front + 1] - p[back + 1], p[front] - p[back]);
/** 1 = level, 0 = on its side, -1 = on its roof */
function upright(p: Float32Array) {
  const height = (f: (z: number) => boolean) => {
    const ids = car.nodes.flatMap((n, i) => (n.zone === 'cabin' && f(n.pos[2]) ? [i] : []));
    return ids.reduce((s, i) => s + p[i * 3 + 2], 0) / ids.length;
  };
  return (height(z => z > 1) - height(z => z < 0.3)) / (car.nodes.find(n => n.pos[2] > 1)!.pos[2] - 0.2);
}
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
  assert.ok(moved < 0.03 && s.stats().kinetic < 0.1);
});

test('0-100 km/h in 3-4.5 s, 100-0 in 26-34 m, energy balanced within 1%', async t => {
  const { s, t: up } = await toSpeed(100);
  const x = s.positions()[0];
  while (s.stats().forward > 0.3) drive(s, { brake: 1 }, 0.02);
  const stop = s.positions()[0] - x, e = s.stats();
  t.diagnostic(`0-100 ${up.toFixed(1)} s, 100-0 ${stop.toFixed(1)} m, energy error ${(100 * e.error / e.startEnergy).toFixed(2)}%`);
  assert.ok(up > 3 && up < 4.5); assert.ok(stop > 26 && stop < 34);
  assert.ok(Math.abs(e.error) < 0.01 * e.startEnergy);
  assert.equal(e.brokenBeams, 0);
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
  for (const [kmh, least] of [[50, 90], [80, 75], [110, 55]]) {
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
  assert.ok(swung > 70);
});

test('the handbrake alone keeps the car straight, and a slide can be caught', async t => {
  const { s } = await toSpeed(80), x = s.positions()[0];
  let far = 0;
  while (s.stats().forward > 1) { drive(s, { handbrake: 1 }, 0.1); far = Math.max(far, Math.abs(heading(s.positions()) * 57.3)); assert.ok(s.positions()[0] < x + 100); }
  const slid = s.positions()[0] - x;
  t.diagnostic(`80-0 on the handbrake in ${slid.toFixed(0)} m, ${far.toFixed(0)} degrees off line`);
  assert.ok(slid > 38 && slid < 65 && far < 10); // the foot brake needs about 20 m

  const { s: c } = await toSpeed(60);
  const drift = () => { const q = c.stats(), d = heading(c.positions()) - Math.atan2(q.vy, q.vx); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 57.3; };
  drive(c, { steer: 1 }, 0.4); drive(c, { steer: 1, handbrake: 1 }, 0.5);
  let most = 0;
  for (let i = 0; i < 15; i++) { drive(c, { gas: 1 }, 0.1); most = Math.max(most, drift()); }
  t.diagnostic(`slid at up to ${most.toFixed(0)} degrees, ${drift().toFixed(0)} degrees after 1.5 s`);
  assert.ok(most > 25 && most < 90 && drift() < 5 && c.stats().forward > 5);
});

test('holding steering and gas after a pull on the handbrake holds a drift; letting go ends it', async t => {
  for (const [kmh, pull] of [[50, 0.8], [80, 0.4], [110, 0.4]]) {
    const { s } = await toSpeed(kmh);
    const drift = () => { const q = s.stats(), d = heading(s.positions()) - Math.atan2(q.vy, q.vx); return Math.atan2(Math.sin(d), Math.cos(d)) * 57.3; };
    drive(s, { steer: 1, gas: 1 }, 0.4); drive(s, { steer: 1, handbrake: 1 }, pull); drive(s, { steer: 1, gas: 1 }, 0.5);
    let least = 180, most = 0;
    for (let i = 0; i < 45; i++) { drive(s, { steer: 1, gas: 1 }, 0.1); least = Math.min(least, drift()); most = Math.max(most, drift()); }
    drive(s, { gas: 1 }, 1);
    t.diagnostic(`${kmh} km/h: ${least.toFixed(0)} to ${most.toFixed(0)} degrees sideways for 4.5 s, ${drift().toFixed(0)} after letting go`);
    assert.ok(least > 12 && most < 65 && Math.abs(drift()) < 8 && upright(s.positions()) > 0.95);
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
    assert.ok(pull > (kmh < 80 ? 0.3 : 0.2) && turned > 5);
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
    assert.ok(moved > 1 && turn > 10);
  }
});
