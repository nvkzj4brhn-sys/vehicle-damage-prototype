// The indicators: the beat, the stalk that springs back after a turn, and that every vehicle has a lamp for it at each corner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alight, BEAT, relay, sides, Stalk } from '../../web/src/signals.ts';
import { amberOf, lampsWith } from '../../web/src/signalview.ts';
import { bodyOf, carOf } from '../../web/src/garage/index.ts';
import { DT, NO_INPUT, Sim } from '../../web/src/sim.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { moveOf } from '../../web/src/stream.ts';

test('about ninety flashes a minute, from the moment the stalk moves', () => {
  let s = relay(undefined, 0, 3); assert.equal(alight(s, 3), false); s = relay(s, 1, 5); assert.deepEqual(s, { way: 1, since: 5 }); assert.ok(alight(s, 5) && alight(s, 5.3) && !alight(s, 5.5) && alight(s, 5 + BEAT + 0.01)); assert.equal(relay(s, 1, 7), s, 'keeps its beat'); assert.equal(relay(s, 2, 7).since, 7);
  assert.equal(relay(s, 1, 0.1).since, 0.1, 'a new run begins anew'); assert.equal(alight(s, 4.9), false, 'the replay looks at an earlier moment'); let n = 0; for (let t = 5, was = false; t < 65; t += 0.01) { const on = alight(s, t); n += +(on && !was); was = on; } assert.ok(n >= 85 && n <= 92, `${n}`);
  assert.deepEqual([0, 1, 2, 3].map(sides), [[false, false], [true, false], [false, true], [true, true]]);
});

test('the stalk springs back after a turn and a change of lanes, not before, and never from the hazard lights', () => {
  const drive = (way: number, path: (t: number) => [heading: number, wheel: number], v: number, to: number) => { const s = new Stalk(); s.press(way); for (let t = 0; t < to; t += 1 / 60) { const [h, w] = path(t); if (s.follow(h, w, v, t)) return t; } return -1; }, R = Math.PI / 180;
  const corner = (side: number, by = 90) => (t: number): [number, number] => { const u = Math.min(1, Math.max(0, (t - 4) / 3)); return [side * by * R * u, u > 0 && u < 1 ? side * 0.6 : 0]; }, swerve = (side: number) => (t: number): [number, number] => { const u = Math.min(1, Math.max(0, (t - 3) / 3)); return [side * 4 * R * Math.sin(u * Math.PI), u > 0 && u < 1 ? side * 0.12 * Math.cos(u * Math.PI) : 0]; };
  for (const side of [1, -1]) { const way = side > 0 ? 1 : 2, t = drive(way, corner(side), 7, 20); assert.ok(t > 7 && t < 7.6, `corner ${side}: ${t}`); const l = drive(way, swerve(side), 25, 20); assert.ok(l > 5.5 && l < 6.8, `lanes ${side}: ${l}`); assert.equal(drive(way, corner(-side), 7, 20), -1, 'the other way'); assert.equal(drive(way, () => [0.3, 0], 20, 30), -1, 'straight on'); }
  const e = drive(2, corner(-1, 25), 20, 20); assert.ok(e > 8 && e < 9, `an exit: ${e}`); assert.equal(drive(3, corner(1), 7, 20), -1);
  assert.equal(drive(1, t => [Math.PI - 0.2 + corner(1)(t)[0] - (corner(1)(t)[0] > 0.2 ? 2 * Math.PI : 0), corner(1)(t)[1]], 7, 20) > 7, true, 'past west');
  const s = new Stalk(); s.press(1); s.press(1); assert.equal(s.way, 0); s.press(1); s.press(2); assert.equal(s.way, 2);
});

test('a real corner switches it off, on the side the car turns to', async () => {
  for (const [steer, way] of [[1, 1], [-1, 2]] as const) {
    const sim = await Sim.create(carOf('sedan', 'basic'), PRESETS.find(p => p.drive && !p.park)!, 0), s = new Stalk(), own = sim.fileOf(0), at = (id: string) => own.nodes.findIndex(n => n.id === id) * 3, a = at(own.frame.front), b = at(own.frame.back); s.press(way); let off = -1, turned = 0, last = NaN;
    for (let k = 0; k < 60 * 12 && off < 0; k++) { const turns = k > 200 && turned < 1.45 ? steer * 0.6 : 0; sim.controls({ ...NO_INPUT, gas: k < 150 ? 0.7 : 0.15, steer: turns }); sim.step(Math.round(1 / 60 / DT)); const p = sim.positions(), st = sim.stats(p), h = Math.atan2(p[a + 1] - p[b + 1], p[a] - p[b]); if (Number.isFinite(last)) turned += Math.atan2(Math.sin(h - last), Math.cos(h - last)) * steer; last = h; if (s.follow(h, turns, Math.hypot(st.vx, st.vy), st.time)) off = k / 60; }
    assert.ok(off > 4 && turned > 1.2 && turned < 2.2, `off at ${off} s after ${turned} rad`);
  }
});

test('every vehicle blinks at its corners, trailers at the back', () => {
  for (const id of ['sedan', 'sports', 'hatch', 'rally', 'limo', 'suv', 'pickup', 'buggy', 'proto', 'truck', 'bus', 'firetruck', 'semi', 'cargo', 'caravan']) {
    const body = bodyOf(id), trailer = ['semi', 'cargo', 'caravan'].includes(id), l = lampsWith(body, trailer), xs = body.flatMap(m => m.pos.filter((_, i) => i % 3 === 0)), ends = [Math.min(...xs), Math.max(...xs)]; assert.equal(l.length, trailer ? 2 : 4, id);
    for (const { mesh, side, idx, from } of l) {
      const m = body[mesh]; assert.deepEqual(from.map(o => m.idx[o]), idx); const x = idx.reduce((s, v) => s + m.pos[v * 3], 0) / idx.length, y = idx.reduce((s, v) => s + m.pos[v * 3 + 1], 0) / idx.length, end = m.kind === 'tail' ? 0 : 1; assert.ok(Math.abs(x - ends[end]) < 0.75, `${id} ${m.kind}: ${x} of ${ends}`); assert.equal(y > 0, side === 0); assert.ok(Math.abs(y) > 0.3, `${id}: ${y}`);
      const a = amberOf(id, m.pos, idx); assert.ok(a.to - a.from > 0.025 && a.to - a.from < 0.25, `${id}: ${a.to - a.from} m`); assert.ok(idx.some(v => Math.abs(m.pos[v * 3 + a.axis]) > a.from + 0.01));
    }
  }
});

test('a friend sees them too', () => {
  const c = (blink: unknown) => (moveOf({ type: 'controls', controls: { gas: 1, blink } }) as { controls: { blink: number } }).controls.blink; assert.deepEqual([1, 2, 3, 9, -1, 'x', undefined].map(c), [1, 2, 3, 3, 0, 0, 0]);
});
