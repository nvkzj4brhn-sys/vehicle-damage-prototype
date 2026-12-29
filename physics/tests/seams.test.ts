// Where the maps of the region meet, and a wreck that is set down somewhere else: both once threw cars into the air.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { unpack } from '../../web/src/kept.ts';
import { HIGHWAY } from '../../web/src/land.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { DT, NO_INPUT, parkLand, Sim } from '../../web/src/sim.ts';
import { carOf } from '../../web/src/structures.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' }, region = PRESETS.find(p => p.region)!, car = carOf('sedan', 'fine'), EDGE = 2048;

test('wherever a road leads from one map into the next, a fast car rolls over the line as over any other place', ONCE, async () => {
  await Sim.create(carOf('sedan', 'basic'), region, 0); const land = parkLand(4)!, roads = [...land.roads.slice(land.areas![0].road - 2, land.areas![0].road), ...land.roads.slice(land.areas![2].road)]; let met = 0;
  for (const r of roads) for (const axis of [0, 1]) for (let i = 2, p = r.points, n = p.length / 3; i < n - 2; i++) {
    const line = axis ? -EDGE : EDGE, a = p[(i - 1) * 3 + axis] - line, b = p[i * 3 + axis] - line; if (a * b > 0 || a === b) continue; met++;
    for (const dir of [1, -1]) {
      const off = r.kind === HIGHWAY ? 4 : 1.8, at = (k: number) => { const q = Math.max(1, Math.min(n - 2, k)) * 3, dx = (p[q + 3] - p[q]) * dir, dy = (p[q + 4] - p[q + 1]) * dir, l = Math.hypot(dx, dy); return { x: p[q] + off * dy / l, y: p[q + 1] - off * dx / l, z: p[q + 2], heading: Math.atan2(dy, dx) }; };
      let k = i - 14 * dir, least = 9, most = -9; const s = await Sim.create(car, region, 70, DT, false, at(k), [], { vehicle: 'sedan', aids: 'all', manual: false }), what = `${r.name} at ${p[i * 3].toFixed(0)}, ${p[i * 3 + 1].toFixed(0)}`;
      for (let t = 0; t < 500 && (k - i) * dir < 14; t++) { const o = s.of(0), to = at(k + 5 * dir), h = Math.atan2(o.hy, o.hx), e = Math.atan2(to.y - o.y, to.x - o.x) - h; s.controls({ ...NO_INPUT, gas: 0.2, steer: Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(e), Math.cos(e)))) }); s.step(20); while ((at(k).x - o.x) * o.hx + (at(k).y - o.y) * o.hy < 0) k += dir; if (t > 40) { const up = s.heightOf(0) - at(k).z; least = Math.min(least, up); most = Math.max(most, up); } }
      assert.ok((k - i) * dir >= 14, `stuck: ${what}`); assert.equal(s.of(0).broken, 0, what); assert.ok(most - least < 0.4, `${what}: ${least.toFixed(2)} to ${most.toFixed(2)} m`);
    }
  }
  assert.ok(met >= 6, `${met} crossings`);
});

test('a wreck with torn-off doors stays on the ground when it is set down, and what has come off it as well', ONCE, async () => {
  for (const text of JSON.parse(readFileSync(new URL('./data/wrecks.json', import.meta.url), 'utf8'))) {
    const k = (await unpack(text))!, s = await Sim.create(carOf('hatch', 'fine'), { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, { vehicle: 'hatch', aids: 'all', manual: false }), x = s.of(0).x;
    assert.ok(s.harm(0, k, [300, 40, 0])); for (let t = 0; t < 40; t++) { s.step(100); const o = s.of(0); assert.ok(s.heightOf(0) < 1 && Math.hypot(o.vx, o.vy) < 3, `after ${t / 20} s it is ${s.heightOf(0).toFixed(1)} m up`); } assert.ok(Math.abs(s.of(0).x - x) < 2); assert.ok(s.positions().every(v => Math.abs(v) < 500));
  }
});
