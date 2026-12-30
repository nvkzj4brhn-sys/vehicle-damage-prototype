// The career: what things cost and pay, what is kept between visits, and that every kind of contract that is offered can be done from beginning to end.
import { asRival, FOES, WINS } from '../../web/src/foes.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as K from '../../web/src/career.ts';
import { areaOf, barred, board, dealRace, GARAGE, KINDS, needs, NEW_CARS, ON_TRAILER, placesOf, raceOf, settle, USED_CARS, type Contract } from '../../web/src/contracts.ts';
import * as S from '../../web/src/scrapyard.ts';
import { faultsOf } from '../../web/src/kept.ts';
import { DT } from '../../web/src/sim.ts';
import { buildCourse, COURSES } from '../../web/src/courses.ts';
import { levelAt } from '../../web/src/city.ts';
import { jointsOf } from '../../web/src/crossways.ts';
import { Errand } from '../../web/src/errand.ts';
import { Job, type JobKind, type World } from '../../web/src/jobs.ts';
import { PRESETS } from '../../web/src/presets.ts';
import { parkLand, Sim } from '../../web/src/sim.ts';
import { Streets } from '../../web/src/route.ts';
import { carOf } from '../../web/src/structures.ts';
import { Net } from '../../web/src/waypoint.ts';
import { TRIALS } from '../../web/src/offroad.ts';

await Sim.create(carOf('sedan', 'basic'), PRESETS.find(p => p.region)!, 0); const land = parkLand(4)!, places = placesOf(land); let net: Net | undefined, streets: Streets | undefined;
const newNet = () => new Net({ ...land, joints: jointsOf(land) }), at = (points: number, seed = 5) => { const c = K.fresh('Test', seed); c.points = points; return c; };

test('everybody has work from the first day on, and it gets better', () => {
  let was = 0; for (const points of [0, 100, 350, 800, 2000]) {
    let best = 0, least = 99, sum = 0; for (let day = 1; day <= 12; day++) { const c = at(points, 100 + day); c.day = day; const l = board(c, places), can = l.filter(q => !barred(c, q, K.activeOf(c))); least = Math.min(least, can.length); best = Math.max(best, ...can.map(q => q.pay)); sum += can.reduce((a, q) => a + q.pay, 0) / can.length; assert.equal(new Set(l.map(q => q.id)).size, l.length); for (const q of l) { assert.ok(q.pay >= 100 && q.pay % 10 === 0, `${q.title} pays ${q.pay}`); assert.ok(!/undefined|NaN/.test(q.title + q.giver), q.title); } }
    console.log(`${points} points: at least ${least} contracts, ${K.money(sum / 12)} on average, up to ${K.money(best)}`); assert.ok(least >= 5, `only ${least} at ${points}`); assert.ok(sum > was); was = sum;
  }
  for (const n of [GARAGE, NEW_CARS, USED_CARS]) assert.ok(places.some(p => p.name === n), n);
  const c = at(0), q = board(c, places)[0]; c.taken.push(q.id); const next = board(c, places); assert.ok(!next.some(o => o.id === q.id)); assert.equal(next.length, board(at(0), places).length, 'another one takes its place');
});

test('money: buying, selling, repairing, insuring and owing', () => {
  const c = at(0); assert.equal(c.money, 2500); assert.equal(c.cars.length, 1); const old = c.cars[0];
  assert.equal(typeof K.buyNew(c, 'proto'), 'string', 'far too dear'); c.money = 60000; const car = K.buyNew(c, 'sedan'); assert.ok(typeof car !== 'string'); if (typeof car === 'string') return; assert.equal(c.money, 60000 - K.PRICES.sedan); assert.equal(typeof K.buyNew(c, 'hatch'), 'string', 'no room for a third'); K.moreRoom(c); assert.equal(c.slots, 3);
  assert.ok(K.worth(car) < K.PRICES.sedan * 0.97 && K.sale(car) < K.worth(car), 'a car is worth less as soon as it is bought'); const w = K.worth(car); car.km += 60000; assert.ok(K.worth(car) < w * 0.85);
  car.faults = [{ id: 'hoodF', what: 'Hood dented', share: 0.05 }, { id: 'engine', what: 'Engine damaged', share: 0.25 }]; const r = K.repairCost(car); assert.ok(r.full > 800 && r.full < 9000, `${r.full}`); assert.equal(r.pays, r.full); assert.ok(K.insure(car, true), 'not with this damage'); assert.ok(K.conditionOf('sedan', car.faults) < 0.6);
  let m = c.money; assert.equal(K.repair(c, car), undefined); assert.equal(c.money, m - r.full); assert.equal(car.faults.length, 0); assert.equal(K.insure(car, true), undefined); car.faults = [{ id: 'engine', what: 'Engine torn out', share: 0.5 }]; const s = K.repairCost(car); assert.equal(s.pays, K.excess('sedan')); assert.ok(s.full > 3 * s.pays);
  m = c.money; const day = c.day; let news: string[] = []; for (let k = 0; k < 1300; k++) news.push(...K.lived(c, 1, 14)); assert.equal(c.day, day + 1); assert.ok(news.length > 0); assert.ok(m - c.money > 12 && m - c.money < 200, `a day costs ${m - c.money}`); assert.ok(old.km > 187400 + 17 && old.upkeep.tires > 0.55);
  m = c.money; const got = K.sell(c, old.id); assert.ok(typeof got === 'number' && got > 1500 && c.money === m + got); assert.equal(typeof K.sell(c, car.id), 'string', 'the last one stays');
  c.money = 100; assert.equal(K.maintain(c, car, 'tires') === undefined, true, 'on credit'); assert.ok(c.money < 0); c.money = -K.creditOf(c); assert.equal(typeof K.repair(c, car), 'string', 'the bank says no');
});

test('parts: the bill is for what is new, and worn parts do less', () => {
  const c = at(0), q = c.cars[0]; c.money = 50000; const was = { more: q.tuning.more ?? {}, style: q.style }, one = K.fitting('hatch', was, { ...was, more: { ...was.more, engine: 'chip' } }, []), two = K.fitting('hatch', was, { ...was, more: { ...was.more, engine: 'chip', discs: 'sport' } }, []); assert.ok(one.length === 1 && one[0].cost > 300, JSON.stringify(one)); assert.ok(K.total(two) > K.total(one)); assert.equal(K.fitting('hatch', was, was, []).length, 0);
  const m = c.money; assert.equal(K.fit(c, q, { ...was, more: { ...was.more, engine: 'chip' } }), undefined); assert.equal(c.money, m - K.total(one)); assert.equal(q.tuning.more?.engine, 'chip');
  q.upkeep = { tires: 1, oil: 1, pads: 1 }; const w = K.wornOf(q)!; assert.ok(w.grip < 0.92 && w.power < 0.95 && w.brakes < 0.9 && w.grip > 0.6, JSON.stringify(w)); q.km = 0; q.upkeep = { tires: 0, oil: 0, pads: 0 }; assert.equal(K.wornOf(q), undefined, 'a new one is like in free drive');
});

test('everything is there again on the next visit', () => {
  const c = at(120); K.lived(c, 900, 4000); c.done.taxi = { n: 2, stars: 9 }; c.cars[0].at = [1, 2, 3, 4]; assert.deepEqual(careerless(K.careerFrom(JSON.parse(JSON.stringify(c)))), careerless(c));
  for (const bad of [null, 5, {}, { version: 1 }, { ...c, cars: [] }, { ...c, cars: [{ vehicle: 'spaceship' }] }]) { const r = K.careerFrom(JSON.parse(JSON.stringify(bad))); assert.ok(r === undefined || r.cars.length > 0, 'nonsense does not start a career'); } const odd = K.careerFrom({ ...JSON.parse(JSON.stringify(c)), money: 'x' }); assert.ok(!odd || Number.isFinite(odd.money));
});
const car0 = carOf('sedan', 'basic'), careerless = (c: unknown) => JSON.parse(JSON.stringify(c));

/** A car that goes along the way it is shown, without physics. */
function ghost(q: Contract, task: Job | Errand, most: number, how: { v?: number; hits?: boolean } = {}) {
  const me = { x: q.at.x, y: q.at.y, hx: 1, hy: 0, v: 0, z: 0 }; let caught = 0; { const e = (net ??= newNet()).nearest(q.at.x, q.at.y)!, p = net.place(e); me.x = p[0]; me.y = p[1]; me.z = p[2]; }
  const police = { report: { state: 'calm', units: 0, left: 0 }, hunt: () => { police.report.state = 'chase'; police.report.units = 2; return true; } };
  const w = { sim: { of: () => ({ x: me.x, y: me.y, hx: me.hx, hy: me.hy, vx: me.hx * me.v, vy: me.hy * me.v, touched: !!how.hits && caught++ % 900 === 899, g: how.hits ? 5 : 0 }), heightOf: () => me.z, carry: () => {}, fileOf: () => car0, carCount: 1 }, held: -1, traffic: { police } } as unknown as World; let way: number[] = [], i = 0, t = 0;
  for (; t < most && !task.state.over; t += 0.05) {
    task.step(0.05, w); const s = task.state, goal = s.bay ?? (s.mark && { x: s.mark[0], y: s.mark[1] }); if (s.route?.length) { way = s.route; i = 0; let best = 1e9; for (let k = 0; k < way.length; k += 2) { const d = Math.hypot(way[k] - me.x, way[k + 1] - me.y); if (d < best) { best = d; i = k; } } } if (t > 60) police.report.state = 'away';
    const near = goal ? Math.hypot(goal.x - me.x, goal.y - me.y) : 1e9, to = near < 25 || !way.length ? goal : { x: way[Math.min(way.length - 2, i + 2)], y: way[Math.min(way.length - 1, i + 3)] }; me.v = s.bay && near < 1.2 ? 0 : how.v ?? 14; if (!to) { me.v = t % 40 < 5 ? 0 : t % 40 < 25 ? me.v + 0 : 0; continue; }
    const d = Math.hypot(to.x - me.x, to.y - me.y); if (d > 0.01) { me.hx = (to.x - me.x) / d; me.hy = (to.y - me.y) / d; } const go = Math.min(d, me.v * 0.05); me.x += me.hx * go; me.y += me.hy * go; me.z = levelAt(land, me.x, me.y, me.z + 1); if (d < 3 && to !== goal) i += 2;
  }
  return t;
}

test('contracts on the roads can be done, and all of them say how it went', () => {
  net ??= newNet(); const seen = new Set<string>(); let n = 0, slow = 0;
  for (let seed = 1; seed < 9; seed++) for (const points of [0, 400, 1500]) for (const q of board(at(points, seed), places)) {
    if (!q.task || q.kind === 'test' || q.kind === 'trail' || q.kind === 'shift' || seen.has(q.kind + (n % 3) + points)) continue; const e = new Errand(q.task, net, 'sedan', land), t = ghost(q, e, 900, { v: 15 }), s = e.state; if (!s.over) assert.fail(`${q.title} did not end: ${s.title}, ${s.says}, ${s.far} m`); n++; slow = Math.max(slow, t); seen.add(q.kind + (n % 3) + points); assert.ok(s.news && s.stars >= 1 && s.stars <= 5, q.title); if (q.kind !== 'escape' && q.task.kind !== 'trial') assert.ok(s.stars >= 3, `${q.title}: ${s.stars} stars at 54 km/h, ${s.news.text}`); assert.ok(e.kind === q.task.kind);
  }
  console.log(`${n} contracts driven, the longest took ${slow.toFixed(0)} s`); assert.ok(n > 14);
});

test('jobs in the streets begin where the customer is, and end after one', () => {
  streets = new Streets(land); for (const kind of ['taxi', 'cargo'] as JobKind[]) for (let seed = 1; seed < 4; seed++) {
    const q = board(at(0, seed), places).find(q => q.kind === kind && !q.loan)!, j = new Job(kind, land, 'sedan', q.seed, streets, q.plan), t = ghost(q, j, 900, { v: 12 }), s = j.state; assert.ok(s.over, `${q.title}: ${s.title} ${s.far.toFixed(0)} m`); assert.equal(s.done, 1); assert.ok(s.stars >= 3, `${q.title}: ${s.stars}`); assert.ok(t < 500);
  }
});

test('trails: every one that is offered can be driven to its end', () => {
  net ??= newNet(); const c = land.areas!.find(a => a.land.map === 3)!; for (const t of TRIALS) {
    const e = new Errand({ kind: 'trail', from: { x: 0, y: 0, name: t.name }, here: true, trail: t.id }, net, 'suv', land), me = { x: 0, y: 0, z: 0, hx: 1, hy: 0, v: 3 }, w = { sim: { of: () => ({ ...me, vx: me.hx * me.v, vy: me.hy * me.v, touched: false, g: 0 }), heightOf: () => me.z } } as unknown as World; let done = 0;
    const p = t.way, all: number[][] = []; for (let k = 0; k + 1 < p.length; k++) { const l = Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]), n = Math.max(1, Math.round(l / 0.5)); for (let j = 0; j < n; j++) all.push([p[k][0] + (p[k + 1][0] - p[k][0]) * j / n, p[k][1] + (p[k + 1][1] - p[k][1]) * j / n]); } all.push([p.at(-1)![0], p.at(-1)![1]]); const a = all[0], b = all[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; for (let k = 1; k < 20; k++) all.unshift([a[0] - u[0] * k, a[1] - u[1] * k]); { const y = all.at(-1)!, x = all.at(-3)!, m = Math.hypot(y[0] - x[0], y[1] - x[1]); for (let k = 1; k < 20; k++) all.push([y[0] + (y[0] - x[0]) / m * k, y[1] + (y[1] - x[1]) / m * k]); }
    for (const q of all) { me.hx = q[0] + c.dx - me.x; me.hy = q[1] + c.dy - me.y; const m = Math.hypot(me.hx, me.hy) || 1; me.hx /= m; me.hy /= m; me.x = q[0] + c.dx; me.y = q[1] + c.dy; me.z = c.land.height ? 0 : 0; e.step(0.05, w); if (e.state.over) { done = 1; break; } } assert.ok(done, `${t.name}: ${e.state.title}, ${e.state.says}`);
  }
});

test('tests of a car: sprint, braking and top speed are measured', () => {
  net ??= newNet(); for (const [what, goal, a, back] of [['sprint', 9, 3.4, 5], ['brake', 45, 5, 9], ['top', 150, 4, 5]] as const) for (const good of [true, false]) {
    const e = new Errand({ kind: 'test', from: { x: 0, y: 0, name: '' }, here: true, test: { what, goal } }, net, 'sedan', land), me = { x: 900, y: 0, z: 0, hx: 0, hy: 1, v: 0 }, w = { sim: { of: () => ({ ...me, vx: 0, vy: me.v, touched: false, g: 0 }), heightOf: () => 0 } } as unknown as World; let up = true, t = 0; for (; t < 400 && !e.state.over; t += 0.05) { if (t > 2) { const most = what === 'top' ? good ? 43 : 38 : 30; if (up) me.v = Math.min(most, me.v + (good || what !== 'sprint' ? a : 2.4) * 0.05); else me.v = Math.max(0, me.v - (good || what !== 'brake' ? back : 6) * 0.05); if (me.v >= most) up = false; if (me.v <= 0) up = true; me.y += me.v * 0.05; } e.step(0.05, w); }
    assert.ok(e.state.over, `${what} never ends`); assert.ok(good ? e.state.stars === 5 : e.state.stars < 5, `${what} ${good}: ${e.state.stars} stars, ${e.state.news?.text}`);
  }
});

test('races of the career run on the region map, against as many as they say', () => {
  const seen = new Set<string>(); for (let seed = 1; seed < 12; seed++) for (const points of [200, 600, 1300]) for (const q of board(at(points, seed), places)) if (q.kind === 'race' && !seen.has(q.race!.course)) { seen.add(q.race!.course); const s = raceOf(q, { vehicle: 'sports' }); assert.equal(s.rivals.length, q.race!.rivals); const c = buildCourse(COURSES.find(o => o.id === s.course)!, land); assert.ok(c.long > 700, s.course); }
  console.log(`courses: ${[...seen].join(', ')}`); assert.ok(seen.size >= 5);
});

test('the bill: stars, tip, damage and place', () => {
  const q = board(at(0), places).find(q => q.kind === 'courier')!, four = settle(q, 4, 1, 0), five = settle(q, 5, 1, 0), two = settle(q, 2, 1, 0), dented = settle(q, 4, 0.4, 0); assert.equal(four.pay, q.pay); assert.ok(five.pay > four.pay && two.pay < four.pay * 0.7 && dented.pay < four.pay * 0.9 && dented.pay > 0); assert.ok(five.points > four.points && settle(q, 1, 1, 0).points < 0); assert.ok(settle(q, 5, 1, 900).pay < five.pay - 500, 'damage to a customer’s car is charged');
  const r = { ...q, kind: 'race' as const, pay: 1000 }; assert.ok(settle(r, 0, 1, 0, 1).pay > settle(r, 0, 1, 0, 2).pay && settle(r, 0, 1, 0, 2).pay > settle(r, 0, 1, 0, 5).pay); assert.ok(KINDS.every(k => k.icon.length === 1)); assert.ok(carOf('hatch', 'basic').nodes.length > 50);
});

test('drag races: against one tuned car, on the strip, and only a win pays', () => {
  const hp: number[] = []; for (const points of [0, 500, 2000]) { let sum = 0, n = 0; for (let seed = 1; seed < 9; seed++) for (const q of board(at(points, seed), places)) if (q.kind === 'drag') { const r = q.race!.drag!, s = raceOf(q, { vehicle: 'hatch' }); assert.equal(s.course, 'strip'); assert.equal(s.rivals.length, 1); assert.equal(s.rivals[0].vehicle, r.vehicle); assert.ok(r.hp > 40 && r.hp < 1500, `${r.hp} hp`); sum += r.hp; n++; assert.ok(settle(q, 0, 1, 0, 1).pay > 0); assert.equal(settle(q, 0, 1, 0, 2).pay, 0); } hp.push(sum / n); }
  assert.ok(hp[0] < hp[1] && hp[1] < hp[2], hp.join()); const easy = board(at(0), places).find(q => q.kind === 'drag' && !barred(at(0), q, at(0).cars[0]))!; assert.equal(easy.race!.drag!.how, 'old');
  const c = buildCourse(COURSES.find(o => o.id === 'strip')!, land); assert.ok(Math.abs(c.finish - c.start - 402) < 6, `${c.finish - c.start} m`);
});

test('rivals: they come by reputation, race on another course each time, and are gone after three defeats', () => {
  const duels = (c: K.Career) => board(c, places).filter(q => q.kind === 'duel'); assert.deepEqual(duels(at(0)).map(q => q.foe), ['rico']); const c = at(5000); assert.equal(duels(c).length, 2); const hp: number[] = [], on: string[] = [];
  for (let won = 0; won < WINS; won++) { c.foes = { rico: { won, lost: 1 } }; const q = duels(c)[0], s = raceOf(q, { vehicle: 'sedan' }); assert.equal(q.foe, 'rico'); assert.equal(s.rivals.length, 1); assert.equal(s.rivals[0].name, 'Rico'); hp.push(q.race!.drag!.hp); on.push(s.course); assert.ok(settle(q, 0, 1, 0, 1).pay > 100 && settle(q, 0, 1, 0, 2).pay === 0); }
  assert.ok(hp[2] > hp[0] && new Set(on).size === 3); c.foes = Object.fromEntries(FOES.map(f => [f.id, { won: WINS, lost: 0 }])); assert.equal(duels(c).length, 0); assert.deepEqual(K.careerFrom(careerless(c))!.foes, c.foes);
  for (const f of FOES) { assert.ok(f.vehicle in K.PRICES && f.on.every(o => COURSES.some(q => q.id === o)), f.id); const p = [0, 1, 2].map(n => asRival(f, n)); assert.ok(p.every(r => r.hp > 40) && p[2].hp >= p[0].hp, `${f.id}: ${p.map(r => r.hp)}`); }
});

test('police work: a shift ends with the last runaway, and pays by how many were stopped', () => {
  net ??= newNet(); const q = [1, 2, 3].flatMap(s => board(at(900, s), places)).find(q => q.kind === 'shift')!; assert.ok(q.loan && q.task!.hunt!.count >= 2); for (const caught of [q.task!.hunt!.count, 0]) {
    const e = new Errand(q.task!, net, q.loan!, land), of = q.task!.hunt!.count, p = { phase: 'run', caught: 0, lost: 0, of }, w = { sim: { of: () => ({ x: 900, y: 0, hx: 1, hy: 0, vx: 0, vy: 0, touched: false, g: 0 }), heightOf: () => 0 }, pursuit: p } as unknown as World; for (let t = 0; t < 5; t += 0.05) e.step(0.05, w); assert.ok(!e.state.over && /1 of/.test(e.state.title)); Object.assign(p, { phase: 'over', caught, lost: of - caught }); e.step(0.1, w); assert.ok(e.state.over); assert.equal(e.state.stars, caught ? 5 : 1);
  }
  const wrecked = settle(q, 5, 1, 9000), whole = settle(q, 5, 1, 0); assert.equal(wrecked.pay, settle(q, 5, 1, 100).pay); assert.ok(wrecked.lines.every(l => l[1] >= 0) && wrecked.pay >= q.pay, 'a wrecked patrol car costs nothing'); assert.ok(whole.pay > wrecked.pay * 1.2, 'a whole one pays more'); assert.ok(settle(q, 1, 1, 0).pay <= 0, 'but not for nobody stopped');
  const hot = [1, 2, 3].flatMap(s => board(at(900, s), places)).find(q => q.kind === 'heist')!; assert.ok(hot.loan && hot.fine && hot.pay > 1500); assert.ok(settle(hot, 1, 1, 0).pay < 0, 'caught, it costs a fine');
});

test('a racing contract: one race after another, and it is kept', () => {
  const c = at(400), q = [1, 2, 3, 4].flatMap(s => board(at(400, s), places)).find(q => q.kind === 'team')!, d = q.deal!; assert.ok(d.of >= 3 && d.of <= 5 && d.bonus > d.start); assert.equal(dealRace(c, places), undefined); c.deal = { ...d, left: d.of, level: q.level, seed: 77, places: [] };
  const again = K.careerFrom(careerless(c))!; assert.deepEqual(again.deal, c.deal); const seen = new Set<string>(); for (; c.deal!.left > 0; c.deal!.left--) { const r = dealRace(c, places)!; assert.ok(!barred(c, r) && r.team === d.team && r.start === d.start, r.title); assert.ok(COURSES.some(o => o.id === r.race!.course)); seen.add(r.id); assert.ok(settle(r, 0, 1, 0, 6).pay === r.start, 'a start is paid even without a prize'); } assert.equal(seen.size, d.of);
});

test('there is work in every part of the region', () => {
  for (const points of [0, 500]) { const n: Record<string, number> = {}; for (let seed = 1; seed < 6; seed++) for (const q of board(at(points, seed), places)) n[areaOf(q.at)] = (n[areaOf(q.at)] ?? 0) + 1; for (const a of ['City', 'Nature park', 'Canyon', 'Motor park']) assert.ok(n[a] >= 10, `${a}: ${n[a]}`); }
});

test('trailers: bought, kept, and needed for some of the work', () => {
  const c = at(1500), poor = at(0); poor.money = 100; assert.equal(typeof K.buyTrailer(poor, 'cargo'), 'string'); c.money = 60000; for (const kind of Object.keys(K.TRAILER_PRICES)) { const kinds = KINDS.filter(k => needs(k.id) === kind); assert.ok(kinds.length, `${kind} is good for nothing`); }
  const all = [1, 2, 3, 4, 5, 6].flatMap(s => board(at(1500, s), places)).filter(q => q.trailer), truck = { ...c.cars[0], vehicle: 'truck' }; for (const kind of ['haul', 'transport', 'tour', 'freight']) assert.ok(all.some(q => q.kind === kind), kind); for (const q of all) { const car = q.kind === 'freight' ? truck : c.cars[0]; if (q.level <= K.levelOf(1500)) assert.match(barred(c, q, car)!, /Needs your own/); }
  const t = K.buyTrailer(c, 'carrier'); assert.ok(typeof t !== 'string'); if (typeof t === 'string') return; t.on = true; for (const q of all) if (q.kind === 'transport' && q.level <= K.levelOf(1500)) { assert.equal(barred(c, q, c.cars[0]), undefined); assert.ok(q.cargo && ON_TRAILER.includes(q.cargo)); assert.ok(barred(c, q, truck), 'not with a truck'); }
  assert.deepEqual(K.careerFrom(careerless(c))!.trailers, careerless(c.trailers)); const old = careerless(c); delete old.trailers; assert.deepEqual(K.careerFrom(old)!.trailers, [], 'a career from before there were any'); const m = c.money; K.sellTrailer(c, t.id); assert.ok(c.money > m && c.trailers.length === 0);
});

test('scrapyard: wrecks are really wrecked, and repaired there and sold privately they bring something', async () => {
  const c = at(400, 11); assert.ok(places.some(p => p.name === S.YARD)); const old = K.careerFrom({ ...JSON.parse(JSON.stringify(c)), market: c.market.filter(o => !o.scrap) })!; K.restock(old); assert.ok(old.market.filter(o => o.scrap).length >= 6 && old.market.filter(o => !o.scrap).length === 8, 'careers from before get them too');
  c.slots = 12; c.money = 400000; let won = 0, n = 0; for (const o of c.market.filter(q => q.scrap)) {
    const file = carOf(o.vehicle, 'basic'), s = await Sim.create(file, PRESETS.find(p => p.id === o.hit!.how)!, o.hit!.speed, DT, false); s.step(2800); o.faults = faultsOf(file, s.keep(0)); assert.ok(o.faults.length > 1 && K.conditionOf(o.vehicle, o.faults) < 0.9, `${o.vehicle} ${o.hit!.how} ${o.hit!.speed}`); assert.equal(typeof K.buyUsed(c, o.id), 'string', 'not at the dealer');
    const p = S.wreckPrice(o), m = c.money, q = S.buyWreck(c, o.id, 90); assert.ok(typeof q !== 'string'); if (typeof q === 'string') return; assert.equal(c.money, m - p - 90); assert.equal(typeof S.buyWreck(c, o.id, 0), 'string', 'only once'); assert.ok(p < K.PRICES[o.vehicle] * 0.6);
    const full = K.repairCost(q).full; assert.equal(S.patch(c, q), undefined); assert.ok(m - c.money < p + 90 + full * 0.5); assert.equal(q.faults.length, 0); assert.equal(S.advertise(c, q, 'fair'), undefined); const k = K.worth(q), b = (c.money, S.spentOn(q)); won += k * 0.97 - b; n++; assert.ok(k * 0.97 - b > -400, `${o.vehicle}: ${k} for ${b}`);
  } console.log(`${n} wrecks bring ${K.money(won / n)} each`); assert.ok(won > 0);
  let news: string[] = []; for (let k = 0; k < 900; k++) news.push(...S.calls(c, 1)); assert.ok(news.length > 2, 'people call'); const car = c.cars.find(q => q.advert?.bids.length)!, bid = car.advert!.bids[0], m = c.money; assert.deepEqual(careerless(K.careerFrom(JSON.parse(JSON.stringify(c)))), careerless(c)); assert.equal(S.accept(c, car.id, bid.who), bid.sum); assert.equal(c.money, m + bid.sum); assert.ok(!c.cars.includes(car)); assert.equal(typeof S.accept(c, car.id, bid.who), 'string');
  const last = c.cars.at(-1)!, t = S.strippedOf(last); assert.equal(S.strip(c, last.id), undefined); assert.equal(c.spares[last.vehicle], t.parts); assert.equal(typeof S.strip(c, c.active), 'string'); const broken = K.own1(c, last.vehicle, { faults: [{ id: 'engine', what: 'Engine damaged', share: 0.25 }] }), one = S.patchCost(c, last.vehicle, broken.faults); assert.ok(one.own > 0 && one.pays < one.full); S.patch(c, broken); assert.ok((c.spares[last.vehicle] ?? 0) < t.parts); if (c.spares[last.vehicle]) assert.ok(S.sellParts(c, last.vehicle) > 0); assert.equal(c.spares[last.vehicle], undefined);
});

test('contracts pay as many times the money as the player has chosen, and nothing else changes', () => {
  const c = at(500), one = board(c, places); for (const n of [2, 10]) { c.rate = n; const l = board(c, places); assert.equal(l.length, one.length); l.forEach((q, i) => { assert.equal(q.pay, one[i].pay * n); assert.equal(q.title, one[i].title); assert.equal(q.level, one[i].level); if (q.deal) { assert.equal(q.deal.start, one[i].deal!.start * n); assert.equal(q.deal.bonus, one[i].deal!.bonus * n); } }); const i = one.findIndex(q => q.loan), a = settle(one[i], 4, 1, 1e6), b = settle(l[i], 4, 1, 1e6), harm = (x: typeof a) => x.lines.find(q => /Damage/.test(q[0]))![1]; assert.equal(harm(a), harm(b), 'damage costs the same'); assert.equal(a.points, b.points); }
  const again = K.careerFrom(careerless(c))!; assert.equal(again.rate, 10); assert.equal(K.careerFrom({ ...careerless(c), rate: 99 })!.rate, 10); assert.equal(K.careerFrom({ ...careerless(c), rate: 'x' })!.rate, undefined);
  c.deal = { team: 'Test', of: 3, left: 3, start: 500, bonus: 900, level: 3, seed: 7, places: [] }; const ten = dealRace(c, places)!; delete c.rate; const normal = dealRace(c, places)!; assert.equal(ten.pay, normal.pay * 10); assert.equal(ten.start, 500, 'as signed');
});
