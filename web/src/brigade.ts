// The fire brigade: when a car burns after a crash, a fire truck comes over the roads with its blue lights on, stops where its water reaches, puts the fire out and drives off again. It is one of the traffic's
// cars, so it is as solid as they are and appears where nobody can see it. Only the way it picks at junctions, and how it gets past everybody else, are its own.
import { HALF_WIDTH, HOME, TRACK, type Land } from './land.ts';
import { lightAt } from './city.ts';
import { FIRETRUCK } from './fleet.ts';
import type { Blaze, Fire } from './fire.ts';
import type { Sim } from './sim.ts';
import { Driver, type Thing, type Traffic } from './traffic.ts';
import { RANGE, WaterCannon, type WaterState } from './water.ts';

/** `called`: looking for a truck. `drive`: on its way. `spray`: there. `done`: the fire is out. `lost`: no road leads close enough. `away`: it drives off, without its lights. */
export type Phase = 'called' | 'drive' | 'spray' | 'done' | 'lost' | 'away';
/** For the picture. `car`: its place in the list of the traffic, -1 without a truck. `slot`: as in that list. `far`: m along the road that are left. `n`: counts the calls. */
export interface BrigadeState { phase: Phase; car: number; slot: number; far: number; n: number; water: WaterState }
/** What makes a driver of the traffic one of the fire brigade. `blue`: the lights are on, and everybody makes room. `busy`: has somewhere to go. `stays`: remains a real car. `halt`: m along its way where it stops, -1 while that is not planned yet. */
export interface Crew { blue: boolean; busy: boolean; stays: boolean; halt: number; pick(ways: Point[]): number; passes(c: Driver): void }
/** A point of a road, and which way one drives there. */
interface Point { road: number; i: number; dir: number }
/** From one junction to the next. `long`: points. `out`: the legs one can go on to from its end, and after how many of their points a turn into them is over. */
interface Leg extends Point { to: number; long: number; out: { leg: number; skip: number }[]; goal: number; pen: number; rest: number } // goal: points from its start to where one can stop, or -1; pen: how bad that place is; rest: what it still costs from its end

const STEP = 2;                                  // m between two points of a road
const CALLS = 2.5, ROLLS = 4, WAITS = 12;        // s that a car burns before anybody calls; m/s it may still roll, or else s until it does not matter any more
const NEAR = 9, BEST = 15, FARTHEST = 44;        // m from the fire: no closer, best, and the most
const FROM = 240, IDEAL = 330, UP_TO = 1000;     // m of road between the fire and the place the truck comes from
const PLAIN = 480, HID = 130;                    // m from a player: farther away it may appear in plain view, closer not even behind a house
const STAYS = 5, CALM = 2, FOAM = 90;                       // s it waits after the last flame, and that nothing must burn before; how long the foam keeps
const JAM = 7;                                   // s it stands in a jam before that dissolves, if nobody sees it
const LATE = 95;                                 // s after which a call is not worth it any more: the car has burnt out by the time they are there
const TURN = 12, SLOWS = 2.4;                    // m that a turn is worth; m/s2: planned braking
const LEFTMOST = [3.6, -1.9, -1.2, 0, -1.9, -1.9, -1.75, 3.6, 0]; // by the sort of road, m right of its middle: how far over to the left it goes to get past others
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export class Brigade {
  /** Whether it comes at all. */
  on = true;
  phase: Phase = 'called'; truck?: Driver; private n = 0; private far = 0; private cannon = new WaterCannon();
  private land: Land; private traffic: Traffic; private legs: Leg[] = []; private from = new Map<string, number>(); private stops: number[][]; private queue: number[] = [];
  private fire?: Fire; private sim?: Sim; private at?: number[]; private active = false; private tick = 0; private since = 0; private still = 0; private quiet = 0; private avoid: Point[] = []; private wait = 0; private goals: Leg[] = [];

  constructor(land: Land, traffic: Traffic) {
    this.land = land; this.traffic = traffic; const { roads, city } = land;
    this.stops = roads.map((r, k) => { const n = r.points.length / 3, l = (city ? city.meetings[k].map(m => m.i) : traffic.junctions[k].map(j => j.i)).map(i => (r.closed ? i % (n - 1) : i)); if (!r.closed || !l.length) l.push(0); if (!r.closed) l.push(n - 1); return [...new Set(l)].sort((a, b) => a - b); });
    roads.forEach((r, road) => {
      const s = this.stops[road], round = r.points.length / 3 - 1;
      for (const dir of r.oneway ? [1] : [1, -1]) s.forEach((i, k) => {
        const next = k + dir, to = s[r.closed ? (next + s.length) % s.length : next]; if (to === undefined) return;
        this.from.set(`${road},${i},${dir}`, this.legs.length); this.legs.push({ road, i, dir, to, long: r.closed ? (((to - i) * dir % round) + round) % round || round : Math.abs(to - i), out: [], goal: -1, pen: 0, rest: Infinity });
      });
    });
    const probe = new Driver(); probe.kind = FIRETRUCK; probe.crew = { blue: true, busy: true, stays: false, halt: -1, pick: () => 0, passes() { } }; Object.assign(probe, { type: { shape: undefined, heavy: true } });
    for (const l of this.legs) {
      const r = roads[l.road], n = r.points.length / 3; probe.end = { road: l.road, i: l.to - l.dir * 3, dir: l.dir, fast: false };
      const go = (p: Point, skip = 0) => { const leg = this.from.get(this.key(p)); if (leg !== undefined) l.out.push({ leg, skip }); };
      if (city) { const meet = city.meetings[l.road].filter(m => (r.closed ? m.i % (n - 1) : m.i) === l.to); if (!meet.length) continue; const [, , hx, hy] = traffic.lane(probe, l.road, l.to, l.dir, false); for (const e of traffic.ways!.exits(probe, meet, hx, hy, l.to)) e.meeting ? go({ road: e.meeting.other, i: e.meeting.j, dir: e.dir }, 1 + (l.road === 0 ? 7 : e.meeting.other === 0 ? 18 : Math.ceil((HALF_WIDTH[r.kind] / e.slant + (e.right ? 5.4 : 2)) / STEP))) : go({ road: l.road, i: l.to, dir: e.dir }); }
      else for (const j of traffic.junctions[l.road]) if ((r.closed ? j.i % (n - 1) : j.i) === l.to) { if (!j.end) go({ road: l.road, i: l.to, dir: l.dir }); for (const e of traffic.exits(probe, j)) go({ road: j.other, i: j.j, dir: e.dir }, 1 + e.after); }
    }
  }
  private key({ road, i, dir }: Point) { const r = this.land.roads[road]; return `${road},${r.closed ? i % (r.points.length / 3 - 1) : i},${dir}`; }

  // --- The way ---------------------------------------------------------------------------------------------------------
  /** The leg on which this point lies, and how many points into it. */
  private on2({ road, i, dir }: Point): [Leg, number] | undefined {
    const r = this.land.roads[road], s = this.stops[road], round = r.points.length / 3 - 1, at = r.closed ? ((i % round) + round) % round : i; let best = Infinity, from = -1;
    for (const q of s) { const d = r.closed ? (((at - q) * dir % round) + round) % round : (at - q) * dir; if (d >= 0 && d < best) { best = d; from = q; } }
    const k = from < 0 ? undefined : this.from.get(`${road},${from},${dir}`); return k === undefined ? undefined : [this.legs[k], best];
  }
  /** Points of road, and what else counts like them, from `into` this leg to where one can stop. */
  private cost(l: Leg, into = 0) { const on = l.long - into + l.rest; return l.goal >= into ? Math.min(on, l.goal - into + l.pen) : on; }
  /** Works out from everywhere how far it is to where the water reaches this place. Says whether there is any such place. */
  private solve(at: number[], out: number): boolean {
    const { roads, city } = this.land, T = this.traffic, probe = new Driver(), found = new Map<Leg, { k: number; pen: number; x: number; y: number; z: number }[]>(); probe.kind = FIRETRUCK; Object.assign(probe, { type: { heavy: true } }); for (const l of this.legs) { l.goal = -1; l.rest = Infinity; } this.goals = [];
    roads.forEach((r, road) => {
      const p = r.points, n = p.length / 3, near: number[] = []; for (let i = 1; i < n - 1; i++) if (Math.abs(p[i * 3] - at[0]) < FARTHEST + 12 && Math.abs(p[i * 3 + 1] - at[1]) < FARTHEST + 12 && Math.abs(p[i * 3 + 2] - at[2]) < 9) near.push(i);
      for (const dir of near.length ? (r.oneway ? [1] : [1, -1]) : []) {
        const all = (dir > 0 ? near : near.slice().reverse()).map(i => { const [x, y] = T.lane(probe, road, i, dir, false); return { i, x, y, z: p[i * 3 + 2], d: Math.hypot(x - at[0], y - at[1]) }; });
        let blocked = false, last = -9; for (const { i, x, y, z, d } of all) {
          if (Math.abs(i - last) > 2) blocked = false; last = i; if (d < NEAR) blocked = true; if (blocked || d > FARTHEST) continue; // not past the burning car
          if (this.avoid.some(a => a.road === road && a.dir === dir && Math.abs(a.i - i) < 8) || city?.crossings.some(c => c.road === road && Math.abs(c.i - i) < 9)) continue;
          const on = this.on2({ road, i, dir }); if (!on) continue; const mid = this.stops[road].some(s => Math.abs(s - i) < 5) ? 14 : 0; (found.get(on[0]) ?? found.set(on[0], []).get(on[0])!).push({ k: on[1], pen: Math.abs(d - BEST) * 1.2 + mid, x, y, z });
        }
      }
    });
    for (const [l, all] of found) for (const g of all.sort((a, b) => a.pen - b.pen).slice(0, 6)) if (this.sees([g.x, g.y, g.z + 3.4], at, out)) { l.goal = g.k; l.pen = g.pen; this.goals.push(l); break; }
    if (!this.goals.length) return false;
    for (let more = true, k = 0; more && k < 400; k++) { more = false; for (const l of this.legs) { let best = l.rest; for (const o of l.out) { const q = this.legs[o.leg], c = this.cost(q, o.skip) + (q.road !== l.road ? TURN / STEP : 0); if (c < best) best = c; } if (best < l.rest - 1e-6) { l.rest = best; more = true; } } }
    return true;
  }
  /** Whether the water would get there: nothing in between but the car that burns and what stands beside it. */
  private sees(from: number[], to: number[], out: number) { const d = Math.hypot(to[0] - from[0], to[1] - from[1]); if (!this.sim) return this.traffic.police.open(from[0], from[1], to[0], to[1]); const hit = this.sim.trace(from, [to[0], to[1], to[2] + 0.7], out); return !hit.what || Math.hypot(hit.at[0] - from[0], hit.at[1] - from[1]) > d - 3; }
  /** Whether no player would see something appear or vanish there. */
  private hidden(x: number, y: number) { return !this.traffic.things.some(m => { if (!m.player) return false; const d = Math.hypot(m.x - x, m.y - y); return d < HID || (d < PLAIN && this.traffic.police.open(m.x, m.y, x, y)); }); }
  /** The nearest car in the jam in front of it that can be gone without anybody noticing. */
  private jam(c: Driver) {
    let best = 20, car: Driver | undefined; for (const o of this.traffic.cars) { if (o === c || o.slot >= 0 || o.off || o.cop || o.crew || Math.abs(o.pz - c.pz) > 3) continue; const dx = o.px - c.px, dy = o.py - c.py, on = dx * c.hx + dy * c.hy; if (on > 0 && on < best && Math.abs(c.hx * dy - c.hy * dx) < 5 && this.hidden(o.px, o.py)) { best = on; car = o; } }
    return car;
  }
  /** Finds a place for the truck to come from: as far away by road as fits, and where nobody sees it appear. */
  private send(crew: Crew): boolean {
    const { roads } = this.land, T = this.traffic, all: { p: Point; s: number; n: number }[] = [], probe = new Driver(); probe.kind = FIRETRUCK; Object.assign(probe, { type: { heavy: true } });
    for (const l of this.legs) { const kind = roads[l.road].kind; if (l.long < 14 || kind === TRACK) continue; for (let k = 5 + Math.floor(T.dice() * 5); k < l.long - 5; k += 9) { const far = this.cost(l, k) * STEP; if (far < FROM || far > UP_TO) continue; all.push({ p: { road: l.road, i: l.i + k * l.dir, dir: l.dir }, s: Math.abs(far - IDEAL) + 160 * T.dice() + (kind === HOME ? 120 : 0), n: k }); } }
    for (const { p } of all.sort((a, b) => a.s - b.s).slice(0, 500)) {
      const r = roads[p.road], round = r.points.length / 3 - 1; if (r.closed) p.i = ((p.i % round) + round) % round; const z = r.points[p.i * 3 + 2], [x, y] = T.lane(probe, p.road, p.i, p.dir, false);
      if (!this.hidden(x, y) || T.full(x, y) || (T.ways && !T.ways.free(p.road, p.i, p.dir)) || T.things.some(t => Math.hypot(t.x - x, t.y - y) < 28 && (!T.ways || Math.abs((t.z ?? z) - z) < 5))) continue; // in the park the traffic has no height of its own
      crew.halt = -1; const c = this.truck = T.dispatch(p.road, p.i, p.dir, crew), q = T.look(c, T.things, 0, 90); if (q.what) c.v = Math.min(c.v, Math.max(0, q.speed) + Math.sqrt(2 * SLOWS * Math.max(0, q.gap - 5))); return true;
    }
    return false;
  }
  private crew(): Crew {
    const crew: Crew = {
      blue: true, busy: true, stays: false, halt: -1,
      pick: ways => { let best = Infinity, k = 0; ways.forEach((w, i) => { const l = this.from.get(this.key(w)), c = l === undefined ? 1e9 : this.cost(this.legs[l]) + (i ? TURN / STEP : 0); if (c < best) { best = c; k = i; } }); return k; },
      passes: c => { // the place to stop, or a little behind it when the turn before it was wide
        if (crew.halt >= 0) return; const on = this.on2(c.end); if (!on) return; const [l, into] = on; if (l.goal < 0 || into < l.goal || into > l.goal + 4 || l.pen > l.long - l.goal + l.rest) return; crew.halt = c.d[c.d.length - 1];
      },
    };
    return crew;
  }

  // --- A call ----------------------------------------------------------------------------------------------------------
  /** A new drive: nobody is called any more, and the truck is gone. */
  reset() { if (this.truck) { this.truck.slot = -1; this.traffic.remove(this.truck); } this.truck = undefined; this.active = false; this.at = undefined; this.avoid = []; this.wait = 0; }
  private set(phase: Phase) { this.phase = phase; this.since = 0; this.still = 0; }
  /** The truck has no more to do. Where the road goes on it drives off as one of the traffic, and is gone once nobody sees it; in a street that ends, or in the woods where nobody gets past, it stays until then. */
  private off() {
    const c = this.truck, k = c?.crew; if (c && k) {
      const on = this.on2(c.end); k.blue = k.stays = false; k.busy = !on?.[0].out.length || this.land.roads[c.on[c.near]]?.kind === TRACK; k.halt = -1; this.traffic.resume(c); c.gone = true; c.pace = 1; c.stuck = 0;
    }
    this.cannon.state.lights = 0; this.set('away');
  }
  /** Whether the truck gets there from where it stands: it does not turn round in the street. */
  private able(c: Driver) { const p = this.point(c), on = p && this.on2(p); return !!on && Number.isFinite(this.cost(on[0], on[1])); }
  /** One round. `free`: nobody else is here for it, such as a player with a fire truck. */
  step(dt: number, sim: Sim, fire: Fire, free: boolean) {
    this.sim = sim; this.fire = fire; this.tick++; this.since += dt; this.wait -= dt; const c = this.truck, crew = c?.crew;
    if (c && !this.traffic.cars.includes(c)) { this.truck = undefined; if (this.phase === 'away') this.active = false; }
    if (!this.on || !free) { if (this.active && this.phase !== 'away') { if (c) this.off(); else this.active = false; } if (!c) return; }
    const look = this.tick % 25 === 0, burns = look && this.on && free ? [...fire.blazes()].filter(b => b.age > CALLS && (b.v < ROLLS || b.age > WAITS)) : [];
    if (look && (!this.active || this.phase === 'away' || this.phase === 'lost')) this.answer(burns.filter(b => b.age < LATE));
    if (!this.active) return;
    if (this.phase === 'called') { if (this.tick % 10 === 0 && !this.send(this.crew()) && this.since > 20) { this.set('lost'); this.wait = 15; } else if (this.truck) this.set('drive'); }
    if (!c || !crew) return; const s = this.cannon, way = Math.atan2(c.hy, c.hx); if (this.phase === 'away') { s.ride(dt, way, 0); return; }
    if (c.wreck) { this.off(); this.truck = undefined; this.wait = 6; this.active = false; return; } // somebody has hit it: that is it for this truck
    const near = this.at && Math.hypot(c.px - this.at[0], c.py - this.at[1]);
    if (this.phase === 'drive') {
      s.ride(dt, way, 2); this.far = crew.halt >= 0 ? Math.max(0, crew.halt - c.at) : this.rest(c); this.still = Math.abs(c.v) < 0.4 ? this.still + dt : 0;
      if (look) { const goal = burns.length ? this.nearest(burns) : undefined; if (!goal) { if (![...fire.blazes()].length) { this.set('done'); return; } } else if (Math.hypot(goal.at[0] - this.at![0], goal.at[1] - this.at![1]) > 14) this.turn(c, goal); }
      if (look && this.still > JAM) { const o = this.jam(c); if (o) this.traffic.elsewhere(o, sim); }
      if (look && crew.halt < 0 && near! > NEAR && near! < BEST * 2 && this.far > 200 && this.sees([c.px, c.py, this.height(c) + 3.4], this.at!, -1)) crew.halt = c.at + c.v * c.v / 2 / SLOWS + 1; // it would drive past
      const there = crew.halt >= 0 && crew.halt - c.at < 0.9 && this.still > 0.2, close = this.still > 7 && near! < RANGE - 5 && this.sees([c.px, c.py, this.height(c) + 3.4], this.at!, -1); // held up, but close enough
      if (there || close) { crew.halt = c.at; this.set('spray'); this.quiet = 0; } else if (this.still > 45 || this.since > 150) this.off();
      return;
    }
    if (this.phase === 'done') { s.ride(dt, s.state.way, 1); if (this.since > STAYS) this.off(); return; }
    if (this.phase !== 'spray') return;
    crew.stays = true; if (c.slot < 0) this.traffic.makeReal(c, sim, true); if (c.slot < 0) { s.ride(dt, way, 1); if (this.since > 8) this.off(); return; }
    // The cannon turns by itself; whoever stands at it opens it once it points at the fire.
    const o = sim.carCount + c.slot, foot = sim.of(o), goal = fire.nearest(foot.x, foot.y, sim.heightOf(o) + 2, 4.5, RANGE), aims = goal ? Math.atan2(goal[1] - foot.y, goal[0] - foot.x) : s.state.way, off = Math.abs(Math.atan2(Math.sin(aims - s.state.way), Math.cos(aims - s.state.way)));
    s.step(dt, sim, o, { gas: 0, brake: 0, steer: 0, handbrake: 1, boost: goal && (off < 0.2 || s.state.on > s.state.off) ? 1 : 0, look: aims, lights: 1 }, fire, []);
    if (!goal) { this.quiet += dt; if (this.quiet > CALM) { this.set('done'); fire.foam(this.at![0], this.at![1], RANGE, FOAM); const next = this.nearest([...fire.blazes()]); if (next) this.turn(c, next); } return; } this.quiet = 0;
    if (this.since > 14 && !s.state.hot && this.since % 14 < dt * 1.5) { const next = this.nearest([...fire.blazes()]); if (next) { const p = this.point(c); if (p) this.avoid.push(p); this.turn(c, next); } } // the water does not get there: another place
    if (s.state.left <= 0 || this.since > 75) this.set('done');
  }
  private height(c: Driver) { const p = this.point(c); return p ? this.land.roads[p.road].points[p.i * 3 + 2] : c.pz; }
  private nearest(all: Blaze[]) { const c = this.truck, p = c ? [c.px, c.py] : this.at ?? [0, 0]; return all.reduce<Blaze | undefined>((a, b) => (!a || Math.hypot(b.at[0] - p[0], b.at[1] - p[1]) < Math.hypot(a.at[0] - p[0], a.at[1] - p[1]) ? b : a), undefined); }
  /** Somebody has called. */
  private answer(burns: Blaze[]) {
    if (!burns.length) { if (this.phase === 'lost') { this.active = false; this.avoid = []; } return; } if (this.wait > 0) return;
    const goal = this.nearest(burns)!, can = this.solve(goal.at, goal.car); this.at = goal.at.slice(); if (this.phase !== 'lost' || !this.active) this.n++; this.active = true;
    if (!can) { this.set('lost'); this.wait = 4; return; }
    let c = this.truck; if (c && !this.able(c)) { Object.assign(c.crew!, { blue: false, busy: true, stays: false }); c.gone = true; c = this.truck = undefined; } // it cannot turn round there: another one comes
    if (c?.crew && !c.wreck && Math.hypot(c.px - goal.at[0], c.py - goal.at[1]) < 700) { Object.assign(c.crew, { blue: true, busy: true, stays: false }); c.gone = false; c.pace = 1.4; this.cannon = new WaterCannon(); this.set('drive'); this.again(c); return; }
    if (c) { this.traffic.remove(c, this.sim); this.truck = undefined; } this.cannon = new WaterCannon(); this.set('called');
  }
  /** To another fire, or the same one from elsewhere. */
  private turn(c: Driver, to: Blaze) { const was = this.at; this.at = to.at.slice(); if (!this.solve(to.at, to.car) || !this.able(c)) { this.at = was; if (this.phase === 'spray' || this.phase === 'done') this.set('done'); return; } Object.assign(c.crew!, { busy: true, blue: true, stays: false }); this.set('drive'); this.again(c); }
  /** Where on the roads the truck is, and which way it drives there. */
  private point(c: Driver): Point | undefined {
    let best = 30 ** 2, p: Point | undefined; this.land.roads.forEach((r, road) => { const q = r.points, n = q.length / 3; for (let i = 1; i < n - 1; i++) { const d = (q[i * 3] - c.px) ** 2 + (q[i * 3 + 1] - c.py) ** 2 + (this.traffic.ways && Math.abs(q[i * 3 + 2] - c.pz) > 3 ? 900 : 0); if (d < best) { const tx = q[i * 3 + 3] - q[i * 3 - 3], ty = q[i * 3 + 4] - q[i * 3 - 2], on = (tx * c.hx + ty * c.hy) / Math.hypot(tx, ty); if (Math.abs(on) < 0.6 || (r.oneway && on < 0)) continue; best = d; p = { road, i, dir: on > 0 ? 1 : -1 }; } } }); return p;
  }
  /** Plans the way anew from where the truck is. */
  private again(c: Driver) {
    const p = this.point(c); if (!p) { this.off(); return; } const r = this.land.roads[p.road], n = r.points.length / 3; let i = p.i - p.dir * 3; i = r.closed ? (i + n - 1) % (n - 1) : clamp(i, 0, n - 1); c.crew!.halt = -1; this.traffic.lead(c, p.road, i, p.dir, 0);
    let best = Infinity; for (let k = 0; k < c.d.length && c.d[k] < 14; k++) { const d = Math.hypot(c.x[k] - c.px, c.y[k] - c.py); if (d < best) { best = d; c.at = c.d[k]; c.near = k; } } c.aside = clamp((c.px - c.x[c.near]) * -c.hy + (c.py - c.y[c.near]) * c.hx, -4, 4);
  }
  /** m to go, before the end of the way is planned. */
  private rest(c: Driver) { const on = this.on2(c.end); return on ? c.d[c.d.length - 1] - c.at + Math.min(9999, this.cost(on[0], on[1]) * STEP) : 0; }
  get state(): BrigadeState | undefined {
    if (!this.active) return; const c = this.truck, car = c ? this.traffic.cars.indexOf(c) : -1; return { phase: this.phase, car, slot: car < 0 ? -1 : c!.slot, far: Math.round(this.far), n: this.n, water: { ...this.cannon.state, lands: this.cannon.state.lands.slice() } };
  }

  // --- Driving ---------------------------------------------------------------------------------------------------------
  /** Whether the truck comes along behind this car or towards it, so that it has to make room. */
  comes(c: Driver) { const o = this.truck; if (!o?.crew?.blue || c === o || (Math.abs(o.v) < 0.5 && !o.crew.busy)) return false; const dx = c.px - o.px, dy = c.py - o.py, on = dx * o.hx + dy * o.hy; return on > -(o.type.shape.tail + c.type.shape.nose + 1.5) && on < 75 && Math.abs(o.hx * dy - o.hy * dx) < 9 && Math.abs(c.pz - o.pz) < 4 && Math.abs(o.hx * c.hx + o.hy * c.hy) > 0.5; }
  /** Whether somebody is about to cross in front of it who does not stop. */
  private crossed(c: Driver, x: number, y: number, time: number, things: Thing[]) {
    for (const t of things) { if (t.car === c || Math.abs((t.z ?? c.pz) - c.pz) > 4) continue; const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy), v = Math.hypot(t.vx, t.vy); if (v < 2.5 || d > 60 || Math.abs(t.hx * c.hx + t.hy * c.hy) > 0.75) continue; if ((dx * t.vx + dy * t.vy) / Math.max(d, 1) / v > 0.6 && d / v < time) return true; if (d < 9) return true; } return false;
  }
  /** Instead of `think` in traffic.ts: over red lights with care, past those who wait, and to a stop where the water reaches. */
  think(c: Driver, things: Thing[], dt: number) {
    const k = c.crew!, T = this.traffic, v = Math.max(0, c.v), { pull } = c.type, care = T.care ** 2, slows = SLOWS * care, most = Math.min(c.brakes, 5.5 * care), stop = (d: number) => Math.sqrt(2 * slows * Math.max(0, d)), left = k.halt < 0 ? 999 : k.halt - c.at;
    let want = this.phase !== 'drive' || c !== this.truck ? 0 : Math.min(T.slowest(c), left < 0.5 ? 0 : Math.sqrt(2 * 1.6 * Math.max(0, left - 0.3)));
    for (const s of c.stops) {
      const d = s.at - c.at; if (d > 80) break; if (c.at > s.out) continue;
      if (s.kind === 'rails') { if (T.ways!.closed(s.crossing) && d > -1 && v * v / 2 / Math.max(d, 0.1) < 5) want = Math.min(want, stop(d - 0.3)); continue; }
      if (s.kind !== 'junction' || d < -3) continue; const green = s.light >= 0 && lightAt(this.land.city!.lights[s.light], s.group, T.ways!.time) === 0;
      if (v < 0.5) s.waited += dt; if (s.waited < 5 && this.crossed(c, s.x, s.y, Math.max(0, s.out - c.at) / Math.max(v, 5) + 0.6, things)) want = Math.min(want, d > 0 ? stop(d - 0.3) : 3); else if (!green) want = Math.min(want, Math.sqrt(8 ** 2 + stop(d) ** 2));
    }
    for (const g of c.gives) if (!g.go) { const d = g.at - c.at; if (d > 60 || d < -2) continue; if (d < v * v / 2 / slows + 6) { if (v < 0.5) g.waited += dt; if (g.waited > 5 || !this.crossed(c, g.x, g.y, (d + 14) / Math.max(v, 5) + 0.6, things)) { g.go = true; continue; } } want = Math.min(want, Math.max(v < 2.5 && d > 0.8 ? 2 : 0, stop(d))); }
    // Past the others: as far to the left as it takes, and back again.
    const kind = this.land.roads[c.on[c.near]].kind, lane = T.middle(c, kind), far = 18 + v * v / 2 / slows + v * 1.2, over = left < 22 && c.goal < 0.5 ? 0 : Math.max(0, lane - LEFTMOST[kind]); let best = -Infinity, goal = 0, gap = 999, speed = 0;
    // In small steps: there may be just enough room in the middle, between a queue and those who come the other way. Those have to be far off, or it would end up nose to nose with them.
    const room = (o: number) => Math.abs(o - c.aside) < 0.3 || (T.beside(c, things, o - c.aside) && T.beside(c, things, (o - c.aside) / 2)); // nobody right beside it over there
    for (let o = 0, step = over / Math.ceil(over / 0.35) || 9; o <= over + 1e-6; o += step) { const q = T.look(c, things, o, o > 1 ? Math.max(far, 80) : far), free = !q.what ? far : q.speed < -1 ? 0.45 * q.gap * v / (v - q.speed) : q.gap + Math.max(0, q.speed) * 2.5, s = Math.min(free, far) - o * 0.8 - Math.abs(o - c.goal) * 0.8; if (s > best && room(o)) { best = s; goal = o; gap = q.what ? q.gap : 999; speed = q.speed; } }
    if (best === -Infinity) { const q = T.look(c, things, goal = c.aside, far); if (q.what) { gap = q.gap; speed = q.speed; } } // it stays where it is until they are past
    c.goal = goal; const behind = (g: number, u: number) => Math.max(0, u) * (g < 5 ? 0.8 : 1) + Math.sqrt(2 * 0.8 * slows * Math.max(0, g - 2.2)); if (gap < 900) want = Math.min(want, behind(gap, speed));
    if (Math.abs(goal - c.aside) > 0.5) { const now = T.look(c, things, c.aside, far); if (now.what) want = Math.min(want, Math.max(behind(now.gap, now.speed), now.gap > 1.2 ? 2.2 : 0)); }
    c.blocked = undefined; c.stuck = v < 0.4 ? c.stuck + dt : 0;
    const a = clamp((want - v) * 1.5, -most, pull * 1.25); c.a += clamp(a - c.a, -14 * dt, 10 * dt); if (want < 0.3 && v < 0.6) c.a = Math.min(c.a, -0.5);
  }
}

