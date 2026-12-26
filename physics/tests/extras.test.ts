// Body parts to choose: they fit every vehicle, follow the panel they sit on in a crash, and stay out of the wall.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY, carFor, KIND, TRUCK } from './which.ts';
import { airOf, EXTRAS, extrasFor, extrasOf, KITS, kitted, optionsFor, styled, wears, type Extra, type Style } from '../../web/src/garage/extras.ts';
import { rimOf, WHEELS } from '../../web/src/garage/wheels.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Sim } from '../../web/src/sim.ts';
import { Skin } from '../../web/src/skin.ts';

const fits = extrasFor(KIND), all: Style[] = fits.flatMap(k => optionsFor(KIND, k).slice(1).flatMap(([v]) => ['black', 'body', 'second', 'carbon'].map(look => ({ [k]: v, look }))));
const span = (list: { pos: number[] }[], k: number) => list.reduce((s, m) => { for (let i = k; i < m.pos.length; i += 3) { s[0] = Math.min(s[0], m.pos[i]); s[1] = Math.max(s[1], m.pos[i]); } return s; }, [Infinity, -Infinity]);

test('every part fits: on the car, and hardly longer or wider than it', { skip: !fits.length }, () => {
  const long = span(BODY, 0), wide = span(BODY.filter(m => m.kind === 'paint'), 1);
  for (const s of all) {
    const list = extrasOf(KIND, s, BODY), what = JSON.stringify(s); assert.ok(list.length, what);
    for (const m of list) { assert.ok(m.pos.every(Number.isFinite) && m.idx.every(i => i < m.pos.length / 3) && m.shade.length === m.pos.length / 3, what); if (m.kind === 'paint' || m.kind === 'carbon') assert.equal(m.uv!.length, m.pos.length / 3 * 2); }
    const [a, b] = span(list, 0), [, y] = span(list, 1); assert.ok(b < long[1] + (TRUCK ? 0.16 : 0.07) && a > long[0] - 0.07 && y < wide[1] + 0.05, `${what}: ${a} to ${b}, ${y} wide`); assert.ok(span(list, 2)[0] > 0.04, 'clear of the road');
  }
});
test('what is kept is checked, and what does nothing in the wind says so', () => {
  assert.deepEqual(styled(KIND, { wing: 'none', roof: 7, tint: 'pink', color: 'red', rim: '#C0FFEE', finish: 'gloss' }), {}); assert.deepEqual(styled(KIND, null), {}); assert.deepEqual(styled(KIND, { color: '#123456', tint: 'dark' }), { tint: 'dark', color: '#123456' });
  assert.deepEqual(styled(KIND, { number: '27', stripes: 'camo', finish: 'pearl' }), { stripes: 'camo', finish: 'pearl', number: '27' }); for (const number of ['0', '100', '7a', 7]) assert.deepEqual(styled(KIND, { number }), {}); assert.equal(airOf({ color: '#123456' }), undefined); assert.ok(airOf({ wing: 'gt' })!.rear > airOf({ wing: 'lip' })!.rear);
  for (const [r] of WHEELS) for (const { pos, idx } of Object.values(rimOf(r))) { assert.ok(idx.every(i => i < pos.length / 3) && idx.length / 3 < 3000, r); for (let i = 0; i < pos.length; i += 3) assert.ok(Math.hypot(pos[i], pos[i + 2]) < 0.2215 && Math.abs(pos[i + 1]) < 0.112, r); }
  for (const [name, , kit] of KITS) { const own = { color: '#123456', stripes: 'one', wing: 'gt' }, on = kitted(KIND, own, kit); assert.equal(on.color, '#123456'); assert.equal(on.stripes, 'one'); assert.ok(wears(KIND, on, kit), name); assert.deepEqual(styled(KIND, on), on); for (const k of fits) assert.ok(!on[k] || optionsFor(KIND, k).some(o => o[0] === on[k])); }
});
test('in a crash they bend with the car and stay in front of the wall', { skip: !fits.length }, async t => {
  const car = carFor(KIND), p = PRESETS.find(q => q.id === 'wall')!, wall = p.boxes[0], face = wall.x - wall.halfX;
  for (const n of [1, 2, 3, 4, 5]) {
    const s: Style = { look: n === 2 ? 'body' : 'black' }; for (const k of fits) { const of = optionsFor(KIND, k); s[k as Extra] = of[1 + (n - 1) % (of.length - 1)][0]; }
    const extra = extrasOf(KIND, s, BODY), skin = new Skin(car, [...BODY, ...extra]), sim = await Sim.create(car, p, 60); skin.setObstacles(p); let through = 0;
    for (let i = 0; i < 40; i++) { sim.step(20); skin.update(sim.positions().slice(0, car.nodes.length * 3), sim.strain().slice(0, car.beams.length + car.struts.length)); for (const m of skin.meshes.slice(BODY.length)) { const M = m.matrix; for (let v = 0; v < m.pos.length; v += 3) { const x = M[0] * m.pos[v] + M[4] * m.pos[v + 1] + M[8] * m.pos[v + 2] + M[12], z = M[2] * m.pos[v] + M[6] * m.pos[v + 1] + M[10] * m.pos[v + 2] + M[14]; assert.ok(Number.isFinite(x)); if (z < wall.height - 0.05) through = Math.max(through, x - face); /* a truck reaches over it */ } } }

    t.diagnostic(`${Object.values(s).join(', ')}: at most ${(through * 100).toFixed(1)} cm into the wall`); assert.ok(through < 0.03);
  }
});
