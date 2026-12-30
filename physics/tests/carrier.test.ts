// The car trailer: every car that is offered for it gets up the ramps, is strapped down, and rides along. And trailers that stand somewhere by themselves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { before, carried, couplingOf, frameOf, inText, onto, openRig, outOf, finerOf, restOn, riderOf, rigOf, staged, weightOf, type Stage } from '../../web/src/carrier.ts';
import { ON_TRAILER } from '../../web/src/contracts.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { NO_INPUT, Sim, type Place } from '../../web/src/sim.ts';
import { carOf, CARRIER, sizeOf, TRAILERS } from '../../web/src/structures.ts';
import { riderOn, stageOf, tidy, Trailers, type Keeper, type Trailer } from '../../web/src/trailers.ts';

const ONCE = { skip: (process.env.CAR ?? 'sedan') !== 'sedan' }, flat: Preset = { ...PRESETS.find(p => p.id === 'drive')!, boxes: [], poles: [], ramps: [], yard: false, other: undefined }, own = carOf('suv', 'fine');
const setup = (vehicle: string) => ({ vehicle, aids: 'all' as const, manual: false });

test('every car that is offered for it gets onto the trailer in one piece, and rides along', ONCE, async () => {
  for (const id of ON_TRAILER) {
    const f = carOf(id, 'fine'), rig = rigOf(own, () => 0, { x: 21, y: 0, heading: 0, z: 0 }), s = await Sim.create(f, { ...flat, rig }, 0, undefined, false, undefined, undefined, setup(id)); let on = 0;
    for (let t = 0; t < 40 && on < 0.5; t += 0.05) { const o = s.of(0), v = Math.hypot(o.vx, o.vy), up = onto(rig, f, s.positions()).on; s.controls({ ...NO_INPUT, gas: !up && v < 2.2 ? 0.6 : 0, handbrake: up ? 1 : 0 }); s.step(100); if (up && v < 0.4) on += 0.05; }
    assert.ok(on >= 0.5, `${id} came as far as ${s.of(0).x.toFixed(1)}`); assert.equal(s.of(0).broken, 0, `${id} is whole`);
    const pos = s.positions(), r = riderOf(rig, f, id, undefined, pos), back = carried(rig.frame, r, new Float32Array(r.pos.length)); assert.ok(back.every((v, i) => Math.abs(v - pos[i]) < 1e-3)); const load = weightOf(f, r); assert.ok(load.kg > 700 && load.kg <= CARRIER.most && Math.abs(load.at[0]) < 0.7, `${id}: ${load.kg.toFixed(0)} kg at ${load.at[0].toFixed(2)}`);
    const t = await Sim.create(own, flat, 0, undefined, false, undefined, undefined, setup('suv'), undefined, undefined, [{ behind: 0, car: carOf('carrier', 'fine') }]); t.carry(1, [load], true); t.controls({ ...NO_INPUT, handbrake: 1 }); t.step(3000); t.controls({ ...NO_INPUT, gas: 0.8 }); t.step(12000);
    const a = t.of(0), n = own.nodes.length * 3, F = frameOf(t.positions().subarray(n)); assert.ok(Math.hypot(a.vx, a.vy) > 8, `${(Math.hypot(a.vx, a.vy) * 3.6).toFixed(0)} km/h with the ${id}`); assert.deepEqual(t.hitched(), [true]); assert.ok(F.Z[2] > 0.995 && F.o[2] > -0.2 && F.o[2] < 0.1, `it lies ${F.o[2].toFixed(2)} m too high, tilted ${F.Z[2].toFixed(3)}`); assert.equal(a.broken + t.of(1).broken, 0);
  }
});

test('a trailer that has been unhitched stands level, and nobody drives through it', ONCE, async () => {
  for (const kind of Object.keys(TRAILERS)) {
    const set = staged({ trailers: [{ kind, at: { x: 30, y: 0, heading: Math.PI, z: 0 } }] }, () => 0), c = couplingOf({ kind, at: { x: 30, y: 0, heading: Math.PI } }); assert.equal(set.stills.length, 1); assert.ok(c.x < 30 && Math.abs(c.y) < 1e-9); const z = Array.from(set.stills[0].pos).filter((_, i) => i % 3 === 2); assert.ok(Math.min(...z) > 0 && Math.min(...z) < 0.7, `${kind}: ${Math.min(...z)}`);
    const s = await Sim.create(carOf('sedan', 'fine'), { ...flat, rig: set }, 40, undefined, false, undefined, undefined, setup('sedan')); s.step(10000); assert.ok(s.of(0).x < 30 && s.of(0).touched, `${kind}: it is at ${s.of(0).x.toFixed(1)}`);
  }
});

/** Free drive in small: which cars there are is not limited, and time does not pass. */
function keeper(list: Trailer[], me: string) {
  const w = { me, at: { x: 0, y: 0, heading: 0, z: 0 } as Place, notes: [] as string[], stage: undefined as Stage | undefined, pos: undefined as ArrayLike<number> | undefined }, k: Keeper = {
    all: () => list, me: () => w.me, vehicle: id => String(id), name: id => `the ${id}`, color: () => undefined, others: () => ['sedan', 'suv', 'hatch'].filter(v => v !== w.me), busy: () => false, note: t => { w.notes.push(t); }, height: () => () => 0, choose: async (_, l) => l[0].car,
    here: () => { const long = sizeOf(w.me).long; return { x: w.at.x + long / 2 * Math.cos(w.at.heading), y: w.at.y + long / 2 * Math.sin(w.at.heading), v: 0, heading: w.at.heading }; }, body: () => ({ file: carOf(w.me, 'fine'), pos: w.pos ?? new Float32Array(carOf(w.me, 'fine').nodes.length * 3) }),
    ask: async () => { const on = list.find(t => t.on); let trailer: Place | undefined; if (on) { const c = carOf(on.kind, 'fine').trailer!.at[0], p = before(carOf(w.me, 'fine'), { kind: on.kind, at: { x: 0, y: 0, heading: 0 } }); trailer = { x: w.at.x - p.x, y: w.at.y - p.y, heading: 0 }; void c; } return { at: w.at, trailer }; },
    go: (id, at) => { w.me = String(id); w.at = at; tidy(list, w.me, () => true); w.stage = stageOf(k); },
  }; return { k, w };
}
test('one key hitches and unhitches, another lets the ramps down, and a car gets on and off again', ONCE, async () => {
  const list: Trailer[] = [{ kind: 'carrier', on: true }], { k, w } = keeper(list, 'suv'), r = new Trailers(k), t = list[0], front = () => t.front?.car;
  await r.couple(); assert.ok(!t.on && t.at && !t.open); assert.equal(w.stage!.trailers.length, 1); assert.ok(r.prompt()!.ready, 'it stands right behind the car'); await r.couple(); assert.ok(t.on && !t.at); assert.equal(w.stage!.trailers.length, 0);
  await r.ramps(); assert.ok(!t.on && t.open, 'set down with the ramps down'); assert.equal(staged(w.stage!, () => 0).slopes.length, 1); await r.ramps(); assert.ok(!t.open); assert.equal(staged(w.stage!, () => 0).slopes.length, 0); await r.ramps();
  const load = r.prompt()!; assert.equal(load.go, 'Load another car'); load.act!(); await new Promise(f => setTimeout(f, 5)); assert.equal(w.me, 'sedan'); assert.equal(front(), 'suv');
  const f = carOf('sedan', 'fine'), set = staged(w.stage!, () => 0), s = await Sim.create(f, { ...flat, yard: true, other: { x: 20, y: -60, heading: 0 }, rig: set }, 0, undefined, false, w.at, undefined, setup('sedan')), rig = openRig({ kind: 'carrier', at: { x: t.at![0], y: t.at![1], heading: t.at![2], z: 0 } }, () => 0); let on = 0;
  for (let i = 0; i < 800 && on < 0.5; i++) { const o = s.of(0), v = Math.hypot(o.vx, o.vy), up = onto(rig, f, s.positions()).on; s.controls({ ...NO_INPUT, gas: !up && v < 2.2 ? 0.6 : 0, handbrake: up ? 1 : 0 }); s.step(100); if (up && v < 0.4) on += 0.05; } assert.ok(on >= 0.5, `it came as far as ${s.of(0).x.toFixed(1)}`); assert.equal(s.of(0).broken, 0);
  w.pos = s.positions(); const strap = r.prompt()!; assert.equal(strap.go, 'Strap it down'); strap.act!(); await new Promise(q => setTimeout(q, 5)); assert.equal(w.me, 'suv'); assert.ok(t.on && t.load?.car === 'sedan' && t.load.pos && !t.front); w.pos = undefined; const rider = riderOn(t, k)!; assert.ok(Math.abs(rider.pos.reduce((a, v, i) => a + (i % 3 ? 0 : v), 0) / rider.pos.length * 3) < 1.2);
  await r.couple(); assert.ok(!t.on && t.load, 'it stays on the trailer that is set down'); assert.equal(staged(w.stage!, () => 0).stills.length, 2); await r.couple(); assert.ok(t.on && t.load); await r.ramps(); const off = r.prompt()!; assert.equal(off.go, 'Unload the sedan'); off.act!(); await new Promise(q => setTimeout(q, 5)); assert.equal(w.me, 'sedan'); assert.ok(!t.load && front() === 'suv' && w.at.x < t.at![0] - 5);
  const back = r.prompt()!; assert.equal(back.go, 'Back into the suv'); back.act!(); await new Promise(q => setTimeout(q, 5)); assert.equal(w.me, 'suv'); await r.couple(); assert.ok(t.on);
  for (const id of ON_TRAILER) { const a = restOn(id), z = carOf(id, 'fine').wheels.slice(0, 4).map(q => a.pos[carOf(id, 'fine').nodes.findIndex(n => n.id === q.left) * 3 + 2]); assert.ok(z.every(v => v > CARRIER.floor + 0.2)); const same = outOf(inText(a.pos), id)!; assert.ok(same.every((v, i) => Math.abs(v - a.pos[i]) < 0.0011)); }
});

test('a wreck from the scrapyard rides along with its dents, whatever it was built from', ONCE, async () => {
  for (const id of ['hatch', 'sedan']) {
    const c = carOf(id, 'basic'), s = await Sim.create(c, PRESETS.find(p => p.id === 'wall')!, 55); s.step(2400); const k = s.keep(), bent = restOn(id, undefined, k).pos, whole = restOn(id).pos, f = carOf(id, 'fine'), off = f.nodes.map((n, i) => ({ x: n.pos[0], d: Math.hypot(...[0, 1, 2].map(q => bent[i * 3 + q] - whole[i * 3 + q])) })), mean = (l: { d: number }[]) => l.reduce((a, b) => a + b.d, 0) / l.length;
    const front = mean(off.filter(o => o.x > 1.6)), rear = mean(off.filter(o => o.x < -1)); assert.ok(front > 0.15 && rear < 0.05, `${id}: ${front.toFixed(2)} m in front, ${rear.toFixed(2)} m behind`); assert.ok(outOf(inText(bent), id)!.every((v, i) => Math.abs(v - bent[i]) < 1e-3));
    const r = { vehicle: id, pos: Float32Array.from(c.nodes.flatMap(n => [n.pos[0] + 0.2, n.pos[1], n.pos[2] + 0.5])) }, fine = finerOf(c, r); assert.ok(f.nodes.every((n, i) => Math.hypot(fine[i * 3] - n.pos[0] - 0.2, fine[i * 3 + 1] - n.pos[1], fine[i * 3 + 2] - n.pos[2] - 0.5) < 1e-3));
  }
});
