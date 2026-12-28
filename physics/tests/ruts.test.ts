// Mud and sand of the off-road map: wheels sink in, spinning ones dig, what they press stays, and the picture and the replay know every bit of it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Cables } from '../../web/src/cable.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { HALF, CELL, SIDE } from '../../web/src/land.ts';
import { SITES } from '../../web/src/longroad.ts';
import { SOFT, TRIALS } from '../../web/src/offroad.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { Ruts, softAt } from '../../web/src/ruts.ts';
import { DT, NO_INPUT, parkLand, Sim } from '../../web/src/sim.ts';
import type { Upgrades } from '../../web/src/upgrades.ts';

const MANY = SOFT.size / 4; // tiles of 4 m
const preset = { ...PRESETS.find(p => p.id === 'offroad')!, other: undefined }; const first = await Sim.create(carOf('sedan', 'basic'), preset, 0); const land = parkLand(3)!; first.smoothed();
const part = process.env.PART, only = (id: string) => ({ skip: !!part && part !== id }); // so that slow drives can run beside each other
/** A car that stands `along` m into a lane, or in the dunes. */
async function put(vehicle: string, id: string, along: number, more: Upgrades = {}, extra: object = {}, side = 0) {
  const [a, b] = TRIALS.find(t => t.id === id)!.way, h = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(h), s = Math.sin(h);
  const sim = await Sim.create(carOf(vehicle, 'fine'), { ...preset, ...extra }, 0, DT, false, { x: a[0] + along * c - side * s, y: a[1] + along * s + side * c, heading: h }, undefined, { vehicle, aids: 'none', manual: false, more } as never), p = (sim as any).p;
  const run = (secs: number, how: Partial<typeof NO_INPUT> = {}, each = () => {}) => { for (let k = 0; k < secs * 100; k++) { sim.controls({ ...NO_INPUT, ...how }); sim.step(20); each(); } }, sunk = () => [0, 1, 2, 3].map(k => p._sim_sunk(0, k) as number), from = sim.of(0), gone = () => Math.hypot(sim.of(0).x - from.x, sim.of(0).y - from.y);
  return { sim, run, sunk, gone, press: (x: number, y: number) => p._soft_press(x, y) as number };
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, cm = (v: number) => (v * 100).toFixed(1);

test('only the mud and the dunes give way, and no road does', only('where'), () => {
  let mud = 0, sand = 0, pits = 0; const B = SOFT.block, side = B * SOFT.many, { map, cells } = land.soft!; for (let j = 0; j < side; j += 3) for (let i = 0; i < side; i += 3) { const b = map[Math.floor(j / B) * SOFT.many + Math.floor(i / B)], d = b < 0 ? 0 : cells[(b * B + j % B) * B + i % B]; if (!d) continue; const x = SOFT.left + i * SOFT.cell, y = SOFT.low + j * SOFT.cell; if (d >= 100) { mud++; assert.equal(softAt(land, x, y), 1); } else if (SITES.some(q => q.kind === 'sand' && x > q.rect[0] && x < q.rect[1] && y > q.rect[2] && y < q.rect[3])) { pits++; assert.equal(softAt(land, x, y), 2); } else { sand++; assert.ok(x < -200, 'other sand only in the dunes'); assert.ok(land.firm[Math.round((y + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)] < 95); } }
  assert.ok(mud > 500 && sand > 20000, `${mud} ${sand}`); assert.ok(pits > 1000, `${pits}`); assert.equal(softAt(land, 0, 0), 0); assert.equal(softAt(land, -400, -100), 2);
});
test('heavy cars and narrow tires sink deeper; firm ground stays as it is', only('deep'), async t => {
  const deep = async (v: string, id: string, more?: Upgrades) => { first.smoothed(); const c = await put(v, id, 40, more); c.run(2, { handbrake: 1 }); return mean(c.sunk()); };
  const suv = await deep('suv', 'mud'), wide = await deep('suv', 'mud', { tireWide: 150 }), narrow = await deep('suv', 'mud', { tireWide: 75 }), hatch = await deep('hatch', 'mud'), dune = await deep('suv', 'dunes'), hard = await deep('suv', 'pebble');
  t.diagnostic(`suv ${cm(suv)} cm in mud, ${cm(wide)} on wide tires, ${cm(narrow)} on narrow ones, hatchback ${cm(hatch)}; suv in sand ${cm(dune)}, on earth ${cm(hard)}`);
  assert.ok(suv > 0.1 && suv < 0.3); assert.ok(wide < suv - 0.01 && narrow > suv + 0.01 && hatch < suv - 0.01); assert.ok(dune > 0.03 && dune < suv); assert.equal(hard, 0); assert.equal(first.pressed(), undefined);
});
test('who spins the wheels digs in, and the winch gets the car out again', only('dig'), async t => {
  first.smoothed(); const c = await put('pickup', 'bog', 35), before = (c.run(1), mean(c.sunk().slice(2))); c.run(6, { gas: 1 }); const dug = mean(c.sunk().slice(2)), stuck = c.gone();
  const way = c.sim.of(0), h = Math.atan2(way.hy, way.hx), cables = new Cables(c.sim, 1); cables.hook(0, { what: 1, index: 0, car: -1, part: -1, node: -1, at: [way.x + 18 * Math.cos(h), way.y + 18 * Math.sin(h), 51] }); cables.move(0, { does: 'reel', way: 1 }); c.run(14); const out = c.gone();
  t.diagnostic(`${cm(before)} cm at rest, ${cm(dug)} after 6 s of full gas and ${stuck.toFixed(1)} m; the winch: ${(out - stuck).toFixed(1)} m, ${c.sim.stats().brokenBeams} beams broken`);
  assert.ok(dug > before + 0.05); assert.ok(stuck < 4); assert.ok(out - stuck > 4); assert.equal(c.sim.stats().brokenBeams, 0);
});
test('ruts stay after a repair, and rolling through them again is easier', only('again'), async t => {
  first.smoothed(); const roll = async () => { const c = await put('suv', 'mud', 14); c.sim.push(7 * Math.cos(Math.PI), 0); c.run(9); return { far: c.gone(), c }; };
  const a = await roll(), b = await roll(), way = b.c.sim.of(0); let deepest = 0; for (let k = 0; k < 400; k++) deepest = Math.max(deepest, b.c.press(way.x + 6, way.y - 2 + k * 0.01));
  t.diagnostic(`rolls ${a.far.toFixed(1)} m, in its own ruts ${b.far.toFixed(1)} m; ${cm(deepest)} cm deep behind it`); assert.ok(b.far > a.far * 1.1); assert.ok(deepest > 0.08); b.c.sim.smoothed(); assert.equal(b.c.press(way.x + 6, way.y), 0);
});
test('the picture has the same ruts as the physics, takes them back in the replay, and so does a friend', only('picture'), async t => {
  first.smoothed(); const c = await put('rally', 'dunes', 40), r = new Ruts(), far = new Ruts(); let time = 0, half = 0, many = 0;
  c.run(5, { gas: 1 }, () => { time += 0.01; const l = c.sim.pressed(); if (l) { many += l.length / 3; r.add(l, time); } if (time < 2.5) half = time; });
  r.time = time; const at = c.sim.of(0), points: number[][] = []; for (const k of r.tiles.keys()) for (let o = 0; o < 1600; o += 37) points.push([SOFT.left + ((k % MANY) * 40 + o % 40) * 0.1, SOFT.low + (Math.floor(k / MANY) * 40 + Math.floor(o / 40)) * 0.1]);
  const same = () => Math.max(...points.map(([x, y]) => Math.abs(r.press(x, y) - c.press(x, y)))), sum = () => points.reduce((s, [x, y]) => s + Math.abs(r.press(x, y)), 0); assert.ok(same() < 0.001, `${same()}`); const all = sum();
  r.time = half; const some = sum(); r.time = -1; assert.equal(sum(), 0); r.time = time; assert.equal(sum(), all); assert.ok(some > 0 && some < all * 0.8);
  far.add(r.whole(), 0, true); far.time = 0; assert.ok(points.every(([x, y]) => far.press(x, y) === r.press(x, y))); r.again(); r.time = -1; assert.equal(sum(), all, 'after a repair they are there from the start');
  t.diagnostic(`${many} changes in 5 s, ${r.tiles.size} tiles over ${Math.hypot(at.x + 212, at.y + 30).toFixed(0)} m`); assert.ok(many < 60000);
});
for (const [v, id, secs] of [['truck', 'mud', 6], ['tank', 'bog', 8], ['bus', 'dunes', 6], ['limo', 'mud', 6]] as [string, string, number][]) test(`${v} in the ${id}: nothing breaks or jumps`, only(v), async t => {
  first.smoothed(); const c = await put(v, id, 20); let high = -1e9; const z = c.sim.heightOf(0); c.run(1); c.run(secs, { gas: 0.7 }, () => { high = Math.max(high, c.sim.heightOf(0) - z); }); c.run(1, { brake: 0.5 }); const s = c.sim.stats();
  t.diagnostic(`${c.gone().toFixed(1)} m, ${c.sunk().map(cm).join(' / ')} cm deep, at most ${high.toFixed(2)} m up`); assert.ok(Number.isFinite(c.gone())); assert.equal(s.brokenBeams, 0); assert.ok(high < (id === 'dunes' ? 9 : 0.5)); if (v === 'tank') assert.ok(c.gone() > 8);
});
test('mud fills the tread: less grip on firm ground until it has flown off or is washed off', only('soil'), async t => {
  first.smoothed(); const c = await put('suv', 'mud', 30); c.run(3, { gas: 0.5 }); const dirty = [...c.sim.soiled()!]; assert.ok(Math.max(...dirty) > 0.5 && Math.min(...dirty) >= 0, dirty.join()); // all four wheels are in it
  const stop = async (mud: number, more?: Upgrades) => { const q = await put('sedan', 'pebble', -60, more), p = (q.sim as any).p, soil = () => { for (let k = 0; k < 4; k++) p._sim_soil(0, k, mud); }; q.run(3, { gas: 0.8 }, soil); const pace = () => Math.hypot(q.sim.of(0).vx, q.sim.of(0).vy), v = pace(), from = q.gone(); let far = 0; for (let k = 0; k < 400 && pace() > 0.3; k++) { q.run(0.01, { brake: 1 }, soil); far = q.gone() - from; } return [far / (v * v) * 100, v]; };
  const [clean, fast] = await stop(0), [muddy, slow] = await stop(1); t.diagnostic(`stopping, clean ${clean.toFixed(2)}, muddy ${muddy.toFixed(2)}; after 3 s ${fast.toFixed(1)} and ${slow.toFixed(1)}`); assert.ok(muddy > clean * 1.25 && slow < fast);
  const q = await put('sedan', 'pebble', -60), p = (q.sim as any).p; for (let k = 0; k < 4; k++) p._sim_soil(0, k, 1); q.run(9, { gas: 0.5 }); const left = Math.max(...q.sim.soiled()!); t.diagnostic(`${left.toFixed(2)} left after ${q.gone().toFixed(0)} m`); assert.ok(left < 0.6, 'it flies off while one drives');
});
