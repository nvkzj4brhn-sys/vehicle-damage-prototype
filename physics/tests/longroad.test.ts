// The long dirt road of the off-road map: what lies on it, where one is put back, and that a suitable car gets through all of it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { carOf } from '../../web/src/garage/index.ts';
import { groundAt } from '../../web/src/land.ts';
import { TRIALS } from '../../web/src/offroad.ts';
import { backOn, LONG, LONG_WAY, longSigns, SITES } from '../../web/src/longroad.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim } from '../../web/src/sim.ts';
import { Trails } from '../../web/src/trails.ts';

const preset = { ...PRESETS.find(p => p.id === 'offroad')!, other: undefined }; await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(3)!, part = process.env.PART; // so that slow drives can run beside each other
const plan = (name: string, f: () => void) => test(name, { skip: !!part && part !== 'plan' }, f);

plan('more than four kilometers with every kind of obstacle, none in the way of another or of another road', () => {
  assert.ok(LONG > 4000, `${LONG}`); assert.ok(SITES.length >= 25); for (const [kind, least] of [['mud', 6], ['sand', 5], ['logs', 4], ['rocks', 3], ['boulders', 3]] as const) assert.ok(SITES.filter(q => q.kind === kind).length >= least, kind);
  for (const a of SITES) for (const b of SITES) if (a.k < b.k) assert.ok(a.rect[1] <= b.rect[0] || b.rect[1] <= a.rect[0] || a.rect[3] <= b.rect[2] || b.rect[3] <= a.rect[2], `${a.k} and ${b.k}`);
  for (const r of land.roads) if (r.name !== 'The Long Haul') for (let i = 0; i < r.points.length; i += 3) for (const q of SITES) assert.ok(r.points[i] < q.rect[0] || r.points[i] > q.rect[1] || r.points[i + 1] < q.rect[2] || r.points[i + 1] > q.rect[3], `${r.name} at ${q.k}`);
  const h = (x: number, y: number) => groundAt(land.height, x, y, [0, 0, 0])[0]; let steep = 0; for (let i = 3; i < LONG_WAY.length; i++) { const [a, b] = [LONG_WAY[i - 3], LONG_WAY[i]]; if (!SITES.some(q => b[0] > q.rect[0] - 14 && b[0] < q.rect[1] + 14 && b[1] > q.rect[2] - 14 && b[1] < q.rect[3] + 14)) steep = Math.max(steep, Math.abs(h(b[0], b[1]) - h(a[0], a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1])); } assert.ok(steep < 0.2, `${steep}`);
  const text = longSigns().map(s => s.text.join(' ')); assert.ok(SITES.every(q => text.some(l => l.startsWith(q.kind.toUpperCase())))); assert.ok(text.filter(l => /km/.test(l)).length >= 4);
});
plan('a repair puts the car back before the obstacle, for ten seconds', () => {
  for (const q of SITES) { const x = (q.rect[0] + q.rect[1]) / 2, y = (q.rect[2] + q.rect[3]) / 2, p = backOn(x, y), far = Math.hypot(p.x - x, p.y - y); assert.ok(far > q.long / 2 - 4 && far < q.long / 2 + 24, `${q.k}: ${far}`); assert.ok(Math.cos(p.heading) * (x - p.x) + Math.sin(p.heading) * (y - p.y) > 0, 'it looks at it'); }
  const c = new Trails(), road = TRIALS.find(t => t.id === 'long')!; const [a, b] = LONG_WAY, line = Array.from({ length: 360 }, (_, i) => { const k = i / 4 - 2, j = Math.max(0, Math.floor(k)), p = k < 0 ? a : LONG_WAY[j], q = k < 0 ? b : LONG_WAY[j + 1]; return [p[0] + (q[0] - p[0]) * (k - j), p[1] + (q[1] - p[1]) * (k - j)]; }); line.forEach(([x, y], i) => c.update(x, y, 50, i * 0.1, 'suv')); assert.equal(c.run!.trail, road); assert.equal(c.run!.state, 'on');
  const was = c.run!.time; c.resume(LONG_WAY[80][0], LONG_WAY[80][1]); c.update(LONG_WAY[80][0], LONG_WAY[80][1], 50, 0, 'suv'); assert.equal(c.run!.state, 'on'); assert.ok(Math.abs(c.run!.time - was - 10) < 0.6, `${was} ${c.run!.time}`);
});

const W = LONG_WAY.flatMap((p, i) => (i ? [1, 2, 3, 4].map(k => [LONG_WAY[i - 1][0] + (p[0] - LONG_WAY[i - 1][0]) * k / 4, LONG_WAY[i - 1][1] + (p[1] - LONG_WAY[i - 1][1]) * k / 4]) : []));
/** Drives from before the obstacle to behind it with just the pedal it takes. Gives how much of the way was done, and the damage. */
async function pass(vehicle: string, k: number, kmh: number) {
  const q = SITES[k]; let at = Math.max(0, Math.round(q.at - q.long / 2 - 36)); const from = at, end = Math.min(W.length - 1, Math.round(q.at + q.long / 2 - 2)), a = W[at], b = W[at + 3]; let still = 0, push = 0;
  const sim = await Sim.create(carOf(vehicle, 'fine'), preset, kmh * 0.6, DT, false, { x: a[0], y: a[1], heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }, undefined, { vehicle, aids: 'all', manual: false } as never);
  for (let t = 0; t < 45 && at < end && still < 4; t += 0.01) {
    const w = sim.of(0), e0 = Math.atan2(w.hy, w.hx), v = w.vx * Math.cos(e0) + w.vy * Math.sin(e0); let best = 1e9; for (let i = at; i < Math.min(at + 8, W.length); i++) { const d = Math.hypot(W[i][0] - w.x, W[i][1] - w.y); if (d < best) { best = d; at = i; } }
    const g = W[Math.min(W.length - 1, at + 6)], e = Math.atan2(g[1] - w.y, g[0] - w.x) - e0, short = kmh / 3.6 - v; push = v < 0.3 && t > 2 ? Math.min(1, push + 0.004) : Math.max(0, push - 0.002);
    sim.controls({ ...NO_INPUT, gas: short > 0 ? Math.min(1, 0.15 + short * 0.35 + push) : 0, brake: short < -1 ? Math.min(1, -short * 0.2) : 0, steer: Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(e), Math.cos(e)))) }); sim.step(20); still = Math.abs(v) < 0.15 ? still + 0.01 : 0;
  }
  const s = sim.stats(); return { done: (at - from) / (end - from), dent: s.dent, broken: s.brokenBeams };
}
for (const [name, vehicle, list, kmh] of [['mud', 'suv', [4, 9, 15], 22], ['sand', 'suv', [2, 8, 11], 22], ['logs', 'suv', [7, 13], 11], ['rocks', 'suv', [10, 21], 11], ['pickup', 'pickup', [9, 15, 20], 25]] as [string, string, number[], number][])
  test(`${vehicle}: through ${name}`, { skip: !!part && part !== name }, async t => { for (const k of list) { const r = await pass(vehicle, k, kmh); t.diagnostic(`${SITES[k].kind} ${SITES[k].style}: ${(r.done * 100).toFixed(0)} %, dent ${(r.dent * 100).toFixed(0)} cm`); assert.ok(r.done >= 1, `${k}`); assert.ok(r.dent < 0.03 && !r.broken); } });
test('a sedan on road tires gets stuck in the long mud', { skip: !!part && part !== 'sedan' }, async t => { const r = await pass('sedan', 15, 25); t.diagnostic(`${(r.done * 100).toFixed(0)} %`); assert.ok(r.done < 0.95); assert.equal(r.broken, 0); });
