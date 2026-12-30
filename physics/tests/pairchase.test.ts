// The police chase for two: head start, arrest, getting away, the computer's police helping, and what the guest is told.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotCars } from '../../web/src/fleet.ts';
import { PAIR, PairChase, turned } from '../../web/src/pairchase.ts';
import { PATROLS } from '../../web/src/police.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type Controls } from '../../web/src/sim.ts';
import { packFast, unpackFast } from '../../web/src/stream.ts';
import { carOf } from '../../web/src/structures.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';
import type { Snapshot } from '../../web/src/worker.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' }, alone = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, own = { vehicle: 'sedan', aids: 'all' as const, manual: false };
const settled = ONCE.skip ? [] : await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v)));
async function begin(role: 'run' | 'police', help = 0) {
  const base = PRESETS.find(p => p.id === 'park')!, car = carOf('sedan', 'basic'); await Sim.create(car, base, 0); const land = parkLand(0)!, p = land.roads.find(q => q.kind === 0)!.points, i = 180, heading = Math.atan2(p[i + 4] - p[i + 1], p[i + 3] - p[i]), off = 7.8, at = { x: p[i] + Math.sin(heading) * off, y: p[i + 1] - Math.cos(heading) * off, heading, z: p[i + 2] };
  const by = role === 'run' ? -16 : 16, sim = await Sim.create(car, { ...base, duo: true, other: { x: at.x + by * Math.cos(heading), y: at.y + by * Math.sin(heading), heading, put: true } as never }, 0, DT, false, at, slotCars(), own, [car], undefined, undefined, own), traffic = new Traffic(land, settled, 1); traffic.restart(at.x, at.y); traffic.setPolice(PATROLS); traffic.setCount(20, undefined, 60);
  const it = new PairChase({ role, hard: 1, help, count: 0 }, traffic), wish: Controls[] = [NO_INPUT, NO_INPUT]; const run = (seconds: number, until: () => boolean | void = () => {}) => { for (let k = 0; k < seconds * 100; k++) { sim.controls(it.held(wish[0], 0)); sim.command(1, it.held(wish[1], 1)); sim.step(20); it.step(0.01, sim); traffic.step(0.01, sim); if (until()) return k / 100; } return seconds; };
  /** Along the road, so fast. */
  const along = (k: number, speed: number): Controls => { const o = sim.of(k), l = Math.hypot(o.hx, o.hy), v = Math.hypot(o.vx, o.vy); let best = 1e9, n = 0; for (let j = 0; j + 6 < p.length; j += 3) { const d = Math.hypot(p[j] - o.x, p[j + 1] - o.y); if (d < best) { best = d; n = j; } } let far = 0, j = n; while (far < 9 + v * 0.7 && j + 6 < p.length) { far += Math.hypot(p[j + 3] - p[j], p[j + 4] - p[j + 1]); j += 3; } const a = Math.atan2(p[j + 4] - p[j + 1], p[j + 3] - p[j]), x = p[j] + Math.sin(a) * off, y = p[j + 1] - Math.cos(a) * off; let e = Math.atan2(y - o.y, x - o.x) - Math.atan2(o.hy / l, o.hx / l); e = Math.atan2(Math.sin(e), Math.cos(e)); return { ...NO_INPUT, gas: v < speed ? 0.8 : 0, steer: Math.max(-1, Math.min(1, e * 2.2)) }; };
  return { sim, traffic, it, wish, run, along };
}

test('the one who runs away is ahead, and is arrested when it stands beside the police', ONCE, async t => {
  for (const role of ['run', 'police'] as const) {
    const g = await begin(role), runner = role === 'run' ? 0 : 1, gas = { ...NO_INPUT, gas: 1 }, v = (k: number) => Math.hypot(g.sim.of(k).vx, g.sim.of(k).vy); g.wish[0] = g.wish[1] = gas; assert.equal(g.it.state.pair.runner, runner); g.run(PAIR.count - 0.2); assert.ok(v(0) < 0.3 && v(1) < 0.3, 'nobody moves before the start'); g.run(3); assert.ok(v(runner) > 8 && v(1 - runner) < 0.3, 'only the runaway'); g.run(4); assert.ok(v(1 - runner) > 5, 'then the police');
    assert.equal(g.it.state.phase, 'run'); g.wish[runner] = { ...NO_INPUT, handbrake: 1 }; g.run(40, () => { const a = g.sim.of(runner), b = g.sim.of(1 - runner), d = Math.hypot(a.x - b.x, a.y - b.y); g.wish[1 - runner] = d < 9 + v(1 - runner) ** 2 / 9 ? { ...NO_INPUT, handbrake: +(v(1 - runner) < 1), brake: +(v(1 - runner) >= 1) } : g.along(1 - runner, 14); return g.it.state.phase === 'over'; });
    t.diagnostic(`${role}: ${g.it.state.pair.why} after ${g.it.state.time.toFixed(0)} s, ${g.it.state.pair.far.toFixed(0)} m apart`); assert.equal(g.it.state.phase, 'over'); assert.equal(g.it.state.pair.win, 'police'); g.it.end(); assert.equal(g.traffic.police.partner, false);
  }
});
test('far away for long enough is free, and the police of the computer come along if they are asked to', ONCE, async t => {
  const g = await begin('run'); g.run(90, () => { g.wish[0] = g.along(0, 32); return g.it.state.phase === 'over'; }); t.diagnostic(`${g.it.state.pair.why}, ${g.it.state.pair.far.toFixed(0)} m`); assert.equal(g.it.state.pair.win, 'runner');
  const h = await begin('run', 3); let most = 0; h.run(30, () => { h.wish[0] = h.along(0, 22); most = Math.max(most, h.traffic.police.report.units); return h.it.state.phase === 'over'; }); t.diagnostic(`up to ${most} police cars`); assert.ok(most >= 1); assert.ok(!h.traffic.police.chasing || h.traffic.police.target === 0);
});
test('the guest sees the same chase with the roles turned round', ONCE, async () => {
  const g = await begin('police'); g.run(7); const s = g.sim, pos = s.positions(), strain = s.strain(), z = { nodes: [0, 1].map(k => s.cars[k].nodes.length), beams: [0, 1].map(k => s.cars[k].beams.length + s.cars[k].struts.length) };
  const shot = { type: 'snapshot', run: 7, at: 1, rate: 1, load: 0, behind: false, pos, strain, stats: s.stats(pos, strain, false), mate: { stats: s.stats(pos, strain, false, 1), forces: s.forces(1) }, forces: s.forces(), parts: [s.parts(), s.parts(1)], asleep: [false, false], brakes: [false, false], spin: [...s.spins()], impacts: new Float64Array(0), pursuit: g.it.state } as unknown as Snapshot;
  const got = unpackFast(packFast(shot, 7, z), z)!.pursuit!; assert.equal(got.role, 'police'); const theirs = turned(got); assert.equal(theirs.role, 'run'); assert.equal(theirs.pair!.runner, 0); assert.equal(theirs.phase, 'run'); assert.equal(theirs.pair!.far, Math.round(g.it.state.pair.far));
});
