// The jobs in the city: the way through the streets, and each job done from the call to the stars by somebody who only follows what the page says.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Job, JOBS, type JobKind, type Stray, type World } from '../../web/src/jobs.ts';
import { AVENUE, BOULEVARD, HOME, HIGHWAY, RAMP, STREET } from '../../web/src/land.ts';
import { Guide, type Spot } from '../../web/src/route.ts';
import type { Sim } from '../../web/src/sim.ts';
import { begin } from './chauffeur.ts';

const check = (what: string, ok: boolean, is?: unknown) => assert.ok(ok, `${what}: ${is}`);
const first = await begin('taxi', 'sedan', 5), { land, streets } = first;

test('every place in the city is found, on streets only, and the way ends at it', () => {
  let seed = 7; const dice = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 2 ** 32; }, all = [STREET, HOME, AVENUE, BOULEVARD]; let at: Spot = { ...streets.pick({ x: 131.7, y: -135, z: 52, hx: 0, hy: 1 }, [100, 900], all, dice)! }, n = 0, longest = 0;
  for (let k = 0; k < 150; k++) {
    const from = { x: at.x, y: at.y, z: at.z, hx: Math.cos(at.heading), hy: Math.sin(at.heading) }, heavy = k % 3 === 0, to = streets.pick(from, [200, 1500], all, dice, heavy)!; check('somewhere to go', !!to, k); const way = streets.way(from.x, from.y, from.z, from.hx, from.hy, to, heavy)!; check('a way there', !!way, k);
    const p = way.points; check('ends there', Math.hypot(p.at(-2)! - to.x, p.at(-1)! - to.y) < 14, Math.hypot(p.at(-2)! - to.x, p.at(-1)! - to.y)); let long = 0; for (let i = 2; i < p.length; i += 2) long += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); check('as long as it says', Math.abs(long - way.far) < 12, [long, way.far]); check('not much longer than asked for', way.far < 1900, way.far); longest = Math.max(longest, way.far);
    for (let i = 0; i < p.length; i += 2) { const r = streets.nearest(p[i], p[i + 1], to.z); check('on a street', !!r && ![HIGHWAY, RAMP].includes(land.roads[r.road].kind), r); } for (const t of way.turns) { check('turns are announced in order, with a name', t.name.length > 3 && t.far <= way.far, t); n += +(t.turn === 2); } at = to;
  }
  check('nobody is sent back and forth', n < 12, n); check('long ways too', longest > 1000, longest);
});

test('nothing stands where one has to stop', () => {
  let seed = 3, n = 0; const dice = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 2 ** 32; }, { sim } = first, all = [STREET, HOME, AVENUE, BOULEVARD]; const bad: string[] = [];
  for (let k = 0; k < 400; k++) { const from = { x: dice() * 1200 - 600, y: dice() * 1500 - 600, z: 52, hx: 1, hy: 0 }, s = streets.pick(from, [100, 900], all, dice); if (!s) continue; n++; const c = Math.cos(s.heading), h = Math.sin(s.heading); for (const v of [-1.1, 0, 1.1]) { const at = (u: number) => [s.x + c * u - h * v, s.y + h * u + c * v, s.z + 0.7], hit = sim.trace(at(-9), at(9), 0); if (hit.what && hit.what !== 1 && Math.hypot(hit.at[0] - first.me().x, hit.at[1] - first.me().y) > 8) bad.push(`${s.name} ${v}: ${hit.what}`); } }
  check('enough places', n > 300, n); assert.deepEqual(bad, []);
});

test('the way stays the same while one follows it, and is a new one after a wrong turn', () => {
  const g = new Guide(streets, false), from = { x: 131.7, y: -135, z: 52, hx: 0, hy: 1 }, to = streets.pick(from, [600, 900], [BOULEVARD, AVENUE], () => 0.4)!, all = g.look(from, to), far = g.far; let last = far, k = 0;
  for (let i = 2; i < all.length - 2; i += 2) for (let u = 0; u < 1; u += 0.2) { const x = all[i] + (all[i + 2] - all[i]) * u, y = all[i + 1] + (all[i + 3] - all[i + 1]) * u; g.look({ x, y, z: 52, hx: 1, hy: 0 }, to); check('gets shorter', g.far < last + 1, [g.far, last, k++]); last = g.far; } check('to nothing', last < 25, last);
  const h = new Guide(streets, false); h.look(from, to); const lost = { x: from.x, y: -260, z: 52, hx: 0, hy: -1 }; h.look(lost, to); check('a new one', h.far > 0 && Math.abs(h.far - streets.way(lost.x, lost.y, 52, 0, -1, to, false)!.far) < 1, h.far);
});

test('a taxi ride: somebody waits, gets in, and is brought to the door', () => {
  const w = first, s = w.job.state; assert.match(s.title, /^Pick up at \d+ /); assert.equal(s.figures.length, 1); check('waits on the pavement', Math.abs(Math.hypot(s.figures[0].x - s.bay!.x, s.figures[0].y - s.bay!.y)) < 8, s.figures[0]);
  check('picked up', w.drive(() => s.title.startsWith('To '), 90), s); assert.equal(s.done, 0); w.go(1); assert.equal(s.figures.length, 0, 'in the car'); const kg = w.sim.carried(0); check('weighs something', kg >= 50 && kg <= 95, kg); check('there is a clock', s.left! > 30, s.left); check('fare done', w.drive(() => s.done > 0, 220), s); check('good stars', s.news!.stars >= 3, s.news); w.go(0.2); assert.equal(s.figures.length, 1, 'got out'); w.go(0.8); assert.equal(w.sim.carried(0), 0, 'and is no longer carried'); w.go(4.5); assert.match(s.title, /^Pick up at /, 'the next one');
});

test('a delivery with the truck: what was loaded arrives whole, unless the trailer is hit or lost', async () => {
  const w = await begin('cargo', 'truck', 5, undefined, 'semi'), s = w.job.state; const n = Number(/^Load (\d+) pallets/.exec(s.title)![1]); assert.equal(s.figures[0].what, 1); assert.equal(s.figures[0].count, n); w.go(0.5); check('empty at first', w.sim.carried(1) < -2500, w.sim.carried(1)); const own = w.sim.carried(1), kg = 1000 * Number(/, ([\d.]+) t$/.exec(s.title)![1]);
  let least = n; check('loaded', w.drive(() => { least = Math.min(least, s.figures[0]?.count ?? 0); return s.title.startsWith('Bring'); }, 120), s); check('one by one, from the pavement', least < 2, least); w.go(1); check('as heavy as it says', Math.abs(w.sim.carried(1) - own - kg) < 60, [w.sim.carried(1), own, kg]); check('delivered', w.drive(() => s.done > 0, 260), s); check('whole', s.news!.stars >= 4 && /^(100|9\d)%/.test(s.news!.text), s.news); assert.equal(s.figures.at(-1)!.what, 1, 'stands on the pavement'); w.go(1); check('empty again', Math.abs(w.sim.carried(1) - own) < 1, w.sim.carried(1)); assert.deepEqual(w.sim.hitched(), [true]);
});

test('tow service: past the broken car, cable on, and home on the cable', async () => {
  const w = await begin('tow', 'pickup', 5), s = w.job.state, [stray] = [...w.strays.keys()]; assert.equal(s.title, 'A car broke down'); assert.deepEqual(s.figures.map(f => f.what).sort(), [0, 2]);
  check('in front of it', w.drive(() => s.says.startsWith('Press Enter') && w.me().v < 0.3, 120), s.says); const h = w.cables.nearest(0)!; assert.equal(h.car, stray.car, 'the nearest thing is that car'); w.cables.hook(0, h); w.go(0.3); assert.match(s.title, /^Tow it to the garage at /);
  w.drive(() => w.me().v > 6, 20, { brisk: 9, late: 1.2 }); w.cables.drop(0); w.go(0.3); assert.equal(w.job.state.title, 'The cable is off'); check('its place is marked', Math.hypot(s.mark![0] - stray.x, s.mark![1] - stray.y) < 2, s.mark); w.go(4, { brake: 0.4 }); w.go(0.5, { handbrake: 1 });
  check('hooked on again', (() => { const again = w.cables.nearest(0); if (again?.car !== stray.car) return false; w.cables.hook(0, again); w.go(0.3); return s.title.startsWith('Tow it'); })(), s); check('towed', w.drive(() => s.done > 0, 260, { brisk: 9, late: 1.2 }), s); check('stars', s.news!.stars >= 3, s.news); assert.equal(w.cables.holds(0), -1, 'the cable comes off by itself');
});

test('a bus line: from stop to stop, people get on and off', async () => {
  const w = await begin('bus', 'bus', 5), s = w.job.state; assert.match(s.title, /^Next stop: /); check('people wait', s.figures.length > 0, s.figures); const waiting = s.figures.length;
  // Through the open doors, one after the other, and nobody is left standing.
  const middle = () => { const o = w.sim.of(0), l = Math.hypot(o.hx, o.hy); return { on: (x: number, y: number) => ((x - o.x) * o.hx + (y - o.y) * o.hy) / l, off: (x: number, y: number) => ((x - o.x) * o.hy - (y - o.y) * o.hx) / l }; }; check('at the stop', w.drive(() => s.hold > 0, 120, { brisk: 11, late: 1.5 }), s); assert.ok(w.job.boards); let inside = 0, most = 0, t = 0;
  const seated = () => w.job.seats!.reduce((n, v) => n + +(v > 0), 0); assert.equal(seated(), 0); let last = 0;
  for (; w.job.boards && t < 15; t += 0.1) { w.go(0.1, { handbrake: 1 }); const now = seated(); assert.ok(now >= last && now <= last + 1 && now + s.figures.filter(f => f.id <= waiting).length === waiting, `${now} in the seats, ${s.figures.length} outside`); last = now; const m = middle(), door = s.figures.filter(f => Math.abs(m.off(f.x, f.y)) < 1.25); most = Math.max(most, door.filter(f => m.off(f.x, f.y) > 0.9).length); for (const f of door) { inside++; const on = m.on(f.x, f.y); assert.ok(t > 0.9 && f.up! > 0.3, `through a shut door at ${t}`); if (m.off(f.x, f.y) > 0.75) assert.ok(Math.abs(on - 3.93) < 0.4 || Math.abs(on - 0.45) < 0.4, `through the wall at ${on}`); } }
  check('they got on', inside > waiting * 5 && most <= 2 && t > 4 && t < 12, [inside, most, t]); assert.equal(s.figures.filter(f => middle().off(f.x, f.y) < 1.3 && f.up).length, 0, 'and sit down'); assert.equal(seated(), waiting); check('two stops', w.drive(() => s.done > 1, 240, { brisk: 11, late: 1.5 }), s); check('stars', s.stars >= 7, s.stars); w.go(0.3); check('counts them', /^\d+ on board, [\d.]+ (kg|t)\./.test(s.says) && waiting < 6, s.says); w.go(1); const [, on] = /^(\d+)/.exec(s.says)!, kg = w.sim.carried(0); check('and carries them', kg >= +on * 50 && kg <= +on * 95, [on, kg]);
  // Two more stops: in the seats is always who is on board, and whoever gets off is gone from them.
  let rose = 0; for (let n = 2; n < 4; n++) { let was = seated(); check(`stop ${n + 1}`, w.drive(() => { const now = seated(); rose += Math.max(0, was - now); assert.ok(Math.abs(now - was) <= 2); was = now; return s.done > n; }, 200, { brisk: 11, late: 1.5 }), s); for (let k = 0; k < 150 && (w.job.boards || !/^(\d+|Nobody) on board/.test(s.says)); k++) w.go(0.1, { handbrake: 1 }); check('says who is on board', seated() === (parseInt(s.says) || 0), [seated(), s.says]); } check('some got off', rose > 0, rose);
});

test('fire brigade: the car burns once one is near, and the water saves it', async () => {
  const w = await begin('fire', 'firetruck', 5), s = w.job.state, near = () => { const m = w.me(), [q] = [...w.strays.keys()]; return q ? Math.hypot(q.x - m.x, q.y - m.y) : 999; }; assert.equal(s.title, 'A car is on fire'); check('there', w.drive(() => near() < 26 && w.me().v < 0.5, 160, { brisk: 15, stop: 20 }), near()); const [q] = [...w.strays.keys()]; check('it burns', w.fire.of(q.car)!.lit >= 0, w.fire.of(q.car)); assert.equal(s.title, 'Put the fire out');
  for (let k = 0; k < 60 && !s.done; k++) w.go(0.5, { boost: 1, handbrake: 1 }); assert.equal(s.done, 1); assert.equal(s.news!.title, 'The fire is out'); check('saved some of it', /^[2-9]\d% of the car saved/.test(s.news!.text) && s.news!.stars > 1, s.news);
});

test('stars: late, hit, and repaired on the way each cost some', () => {
  const ride = (kind: JobKind, spoil: (k: number, me: { vx: number; hit: boolean }, j: Job) => void, slow = 1, vehicle = 'sedan', trailer?: { on: boolean }) => {
    const me = { x: 131.7, y: -135, hx: 0, hy: 1, vx: 0, hit: false }, j = new Job(kind, land, vehicle, 11, streets), sim = { of: () => ({ ...me, vy: 0, up: 1, touched: me.hit, g: me.hit ? 1 : 0 }), heightOf: () => 52, carCount: 1, fileOf: () => ({ name: 'semi', nodes: [], wheels: [] }), carry() {} } as unknown as Sim;
    const world: World = { sim, fire: {} as World['fire'], held: -1, unhook() {}, strand: (): Stray => ({ x: 0, y: 0, car: -1 }), forget() {}, get trailer() { return trailer?.on; } }, go = (t: number) => { for (let k = 0; k < t / 0.05; k++) j.step(0.051, world); };
    go(0.2); Object.assign(me, { x: j.state.bay!.x, y: j.state.bay!.y }); go(6); const par = j.state.left!; for (let k = 0; k < 40; k++) { spoil(k, me, j); go(par * slow / 40); } Object.assign(me, { x: j.state.bay!.x, y: j.state.bay!.y, vx: 0, hit: false }); go(0.4); go(6); return j.state;
  };
  const good = ride('taxi', () => {}, 0.5).news!, late = ride('taxi', () => {}, 1.6).news!, hit = ride('taxi', (k, me) => { me.hit = k === 5 || k === 15; me.vx = me.hit ? 6 : 0; }, 0.5).news!, fixed = ride('taxi', (k, _, j) => { if (k === 9) j.repaired(); }, 0.5).news!;
  assert.equal(good.stars, 5); assert.match(good.text, /on time/); check('late', late.stars < 5 && / late/.test(late.text), late); check('hit', hit.stars < 5 && /crash/.test(hit.text), hit); assert.equal(fixed.stars, 4); assert.match(fixed.text, /repaired/);
  const on = { on: true }, s = ride('cargo', k => { on.on = k !== 20; if (k === 20) return; }, 0.5, 'truck', on); assert.equal(s.done, 1, 'a trailer that is back on'); const off = { on: true }, t = ride('cargo', k => { off.on = k < 20; }, 0.5, 'truck', off); assert.equal(t.done, 0, 'nothing is delivered without the trailer'); assert.match(t.says, /trailer came off/);
});

test('every job names vehicles that exist, and the usual one fits', () => { for (const j of JOBS) check(j.id, j.fits.includes(j.usual), j); });
