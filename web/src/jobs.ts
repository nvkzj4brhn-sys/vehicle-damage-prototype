// Jobs in the city: taxi, deliveries, towing broken cars, a bus line and the fire brigade. What there is to do next, whether it has been done, and how well. No graphics here: the picture is in jobview.ts.
import type { Fire } from './fire.ts';
import { AVENUE, BOULEVARD, HOME, STREET, type Land } from './land.ts';
import { FACES, sit, type Aboard } from './aboard.ts';
import { climbed, LOCKED } from './doors.ts';
import { BUS, DOORS, PLACES } from './garage/bus.ts';
import { goods, heavy, rider, together, type Load } from './payload.ts';
import { Guide, Streets, type From, type Spot, type Turn } from './route.ts';
import type { Sim } from './sim.ts';

export type JobKind = 'taxi' | 'cargo' | 'tow' | 'bus' | 'fire';
/** A job with a customer: where it begins and where it leads, and how many of the kind make one contract. After that it is over. In the career, see contracts.ts. */
export interface Plan { from?: number[]; to?: number[]; count?: number }
/** `fits`: the vehicles it can be done with; `usual`: the one that is taken otherwise. */
export const JOBS: { id: JobKind; name: string; about: string; fits: string[]; usual: string }[] = [
  { id: 'taxi', name: 'Taxi', about: 'Pick people up and bring them where they want to go, smoothly', fits: ['sedan', 'hatch', 'limo', 'suv', 'pickup', 'sports', 'rally', 'buggy', 'muscle', 'van'], usual: 'sedan' },
  { id: 'cargo', name: 'Deliveries', about: 'Load goods, and bring them to the customer in one piece', fits: ['truck', 'van', 'pickup', 'suv', 'towtruck', 'muscle', 'sedan', 'hatch', 'limo', 'rally', 'sports'], usual: 'truck' },
  { id: 'tow', name: 'Tow service', about: 'Fetch cars that broke down with the tow cable', fits: ['towtruck', 'pickup', 'suv', 'truck', 'van', 'muscle', 'sedan', 'hatch', 'limo', 'rally', 'sports', 'buggy', 'firetruck', 'bus'], usual: 'towtruck' },
  { id: 'bus', name: 'City bus', about: 'Drive a line from stop to stop', fits: ['bus'], usual: 'bus' },
  { id: 'fire', name: 'Fire brigade', about: 'Get to burning cars in time, and put them out', fits: ['firetruck'], usual: 'firetruck' },
];
export const jobOf = (id: string | undefined) => JOBS.find(j => j.id === id);

/** Where to stop: the middle of a place on the lane, which way it lies, and how long and wide it is, m. */
export interface Bay { x: number; y: number; z: number; heading: number; long: number; wide: number }
/** Somebody or something at the side of the road. what: 0 a person, 1 goods, 2 a warning triangle. `look`: which clothes, or how much of the goods is whole. `count`: how many pallets. `step`: how far a person has walked, m. */
export interface Figure { id: number; what: number; look: number; count?: number; x: number; y: number; z: number; yaw: number; step: number; /** m above the ground, on the way into a bus. */ up?: number }
/** What the page shows. `mark`: a place without a bay, above a car. `hold`: how much of the stop is done, 0 to 1. `left`: s until it counts as late, below 0 afterwards. `route`: x, y of the way, only when it is new. */
export interface JobState {
  kind: string; title: string; says: string; bay?: Bay; mark?: number[]; far: number; next?: Turn; hold: number; left?: number; figures: Figure[]; route?: number[];
  done: number; stars: number; news?: { id: number; stars: number; title: string; text: string };
  /** A contract has been done. */ over?: boolean;
}
/** A car that stands around for a job. The traffic puts it there. */
export interface Stray { x: number; y: number; /** Its number in the physics, or -1 while it is only a picture. */ car: number }
export interface World { sim: Sim; fire: Fire; strand(at: Spot, turn: number, dice: number): Stray; forget(s: Stray): void; /** The car the cable of the player holds, or -1. */ held: number; unhook(): void; /** Whether the trailer still hangs on; undefined without one. */ trailer?: boolean }

const STAND = 0.7, G = 9.81; // m/s: slower than this counts as standing
const WIDE = [AVENUE, BOULEVARD], ANY = [STREET, HOME, AVENUE, BOULEVARD];
/** What there is to carry, and what a pallet of it weighs, kg. Those for cars are small ones. */
const GOODS: [string, number][] = [['tiles', 1100], ['bread', 250], ['glass', 900], ['furniture', 300], ['fruit', 800], ['books', 900], ['paint', 850], ['bicycles', 250], ['washing machines', 500], ['flowers', 200], ['drinks', 950], ['toys', 250]], SMALL = 0.18, FOR = ['a bakery', 'a hardware store', 'a school', 'a hotel', 'a supermarket', 'a workshop', 'an office', 'a restaurant', 'a building site'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** How hard a ride has been so far. */
export class Ride { time = 0; rough = 0; hits = 0; worst = 0; rest = 0; fixed = 0; par = 60; private past: number[][] = [];
  /** `v`: m/s; `touched`: whether it is being hit; `most`: how many g nobody minds. Says what a passenger would say now. */
  step(dt: number, vx: number, vy: number, touched: boolean, most: number): 'hit' | 'rough' | undefined {
    this.time += dt; this.rest -= dt; this.past.push([vx, vy]); if (this.past.length > 9) this.past.shift(); const from = (k: number) => { const [ax, ay] = this.past[Math.max(0, this.past.length - 1 - k)]; return Math.hypot(vx - ax, vy - ay); }, jolt = from(3), g = this.past.length > 8 ? from(8) / (dt * 8) / G : 0; // a crash is over at once; what makes people sick lasts longer
    if (touched && jolt > 0.9) { this.worst = Math.max(this.worst, jolt); if (this.rest <= 0) { this.hits++; this.rest = 1.5; return 'hit'; } return; }
    if (g > most && this.rest <= 0) { const was = this.rough; this.rough += (g - most) * dt; if (Math.floor(was / 0.12) < Math.floor(this.rough / 0.12)) return 'rough'; }
  }
  /** Stars that being late costs. */
  get late() { return Math.min(2.5, Math.max(0, this.time / this.par - 1) * 3); }
  jump() { this.past.length = 0; }
}

/** Somebody or something of a job. `way`: through the doors of the bus, m ahead of its middle and to the right; `late`: s until somebody who gets off is to be seen. */
interface Walker { f: Figure; to: number[]; from: number[]; gone: number; slip: number; aboard: boolean; wait: number; way?: number[][]; late?: number; who?: Rider }
/** Somebody in the car. In a bus they have a place, and look like whoever walks to it. `there`: whether they are on it. */
interface Rider extends Load { look: number; seat: number; there: boolean }
const [FRONT, MIDDLE] = DOORS.map(d => (d.back + d.front) / 2), STOPS = 4.5; // m: the doors; s that a bus stands at a stop

export class Job {
  readonly state: JobState; readonly kind: JobKind; private streets: Streets; private guide: Guide; private seed: number; private phase = ''; private goal?: Spot; private reach = 2.4; private ride = new Ride(); private time = 0; private owed = 0; private looked = -9; private ids = 0; private rest = 0; private heavy: boolean; readonly vehicle: string;
  private walkers: Walker[] = []; private stray?: Stray; private began = -1; private calm = 0; private shelters: Spot[] = []; private seen: string[] = []; private riders: Rider[] = []; private off = 0; private goods = ''; private pallets = 0; private each = 0; private fired = 0;
  private plan?: Plan;
  constructor(kind: JobKind, land: Land, vehicle: string, seed: number, streets = new Streets(land), plan?: Plan) {
    this.plan = plan;
    this.kind = kind; this.streets = streets; this.seed = seed >>> 0 || 1; this.vehicle = vehicle; this.heavy = ['truck', 'bus', 'firetruck'].includes(vehicle); this.state = { kind, title: '', says: '', far: 0, hold: 0, figures: [], done: 0, stars: 0 }; this.guide = new Guide(streets, this.heavy);
    if (kind === 'bus') for (const t of land.city!.things) if (t.kind === 'shelter') { const at = streets.nearest(t.x, t.y, t.up + 50); if (!at) continue; for (const dir of [1, -1]) { const s = streets.spot(at.road, at.i, dir); if (Math.hypot(s.walk[0] - t.x, s.walk[1] - t.y) < 5) this.shelters.push(s); } }
  }
  private dice() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return (this.seed >>> 8) / 2 ** 24; }
  /** The place at the curb nearest to one that the customer has named. */
  private at(p?: number[]): Spot | undefined { const at = p && this.streets.nearest(p[0], p[1], p[2] ?? 0); return at && this.streets.spot(at.road, at.i, 1); }
  private some<T>(l: T[]) { return l[Math.floor(this.dice() * l.length)]; }
  /** The same job with a car that has been repaired, wherever it stands now. */
  repaired() { this.guide.drop(); this.ride.fixed++; this.ride.jump(); this.state.hold = 0; this.looked = -9; if (this.stray) this.stray.car = -1; this.calm = 0; if (this.kind === 'fire' && this.phase === 'burns') this.began = -1; }

  /** `me`: where the player is. Everything is looked at 20 times a second. */
  step(dt: number, w: World) {
    this.owed += dt; if (this.owed < 0.05) return; const h = this.owed; this.owed = 0; this.time += h; const { sim } = w, s = this.state, o = sim.of(0), l = Math.hypot(o.hx, o.hy) || 1, me: From = { x: o.x, y: o.y, z: sim.heightOf(0), hx: o.hx / l, hy: o.hy / l }, speed = Math.hypot(o.vx, o.vy);
    if (!this.phase || (this.rest > 0 && (this.rest -= h) <= 0)) this.begin(w, me);
    if (this.rest <= 0) this[this.kind](h, w, me, speed);
    this.lade(w); this.people(h, me, o); s.figures = this.walkers.filter(q => !(q.late! > 0)).map(q => q.f); s.route = undefined;
    // Where to go is looked at twice a second, and at once when there is a new goal.
    const to = this.goal; if (!to || this.rest > 0) { if (s.far || s.next) { s.route = []; s.far = 0; s.next = undefined; } return; }
    if (this.time - this.looked > 0.45) { this.looked = this.time; s.route = this.guide.look(me, to); s.far = this.guide.far; s.next = this.guide.next; }
  }
  private go(phase: string, goal: Spot | undefined, title: string, says: string, long: number, me: From, pace: number, more: number, mark?: number[]) {
    this.phase = phase; this.goal = goal; this.looked = -9; this.guide.drop(); const s = this.state; s.title = title; s.says = says; s.hold = 0; s.mark = mark; s.bay = goal && long ? { x: goal.x, y: goal.y, z: goal.z, heading: goal.heading, long, wide: 3.4 } : undefined;
    const way = goal && this.streets.way(me.x, me.y, me.z, me.hx, me.hy, goal, this.heavy); this.ride.par = (way?.far ?? 500) / pace + more; this.ride.time = 0;
  }
  /** Whether a car stands in the bay, and for how long already: 0 to 1 of `seconds`. */
  private stands(at: { x: number; y: number }, speed: number, dt: number, seconds: number): boolean {
    const b = this.state.bay!, dx = at.x - b.x, dy = at.y - b.y, c = Math.cos(b.heading), n = Math.sin(b.heading), on = dx * c + dy * n, off = dy * c - dx * n, inside = Math.abs(on) < b.long / 2 && Math.abs(off) < this.reach, s = this.state;
    if (inside && speed < STAND) { s.hold = Math.min(1, s.hold + dt / seconds); if (s.hold >= 1) return true; } else if (speed > STAND || !inside) s.hold = 0; return false;
  }
  private finish(stars: number, title: string, text: string, pause = 4) {
    const s = this.state, n = Math.max(1, Math.min(5, Math.round(stars))); s.done++; s.stars += n; s.news = { id: s.done, stars: n, title, text }; s.bay = s.mark = undefined; s.left = undefined; s.hold = 0; s.says = ''; s.title = title; this.goal = undefined; this.rest = pause; this.ride = new Ride(); if (this.plan && s.done >= (this.plan.count ?? 1)) { s.over = true; this.rest = 1e9; }
  }
  /** How many pallets are on board: they go in and out one by one while one stands on the marks. */
  private get loaded() { const n = Math.floor(this.state.hold * this.pallets); return !this.goal ? 0 : this.phase === 'load' ? n : this.pallets - n; }
  /** Tells the physics what the vehicle and its trailer have to carry now. */
  private lade(w: World) {
    const { sim } = w; if (this.kind === 'taxi' || this.kind === 'bus') return sim.carry(0, together(this.riders));
    if (this.kind === 'cargo') { const on = w.trailer === undefined ? 0 : sim.carCount - 1; sim.carry(on, this.loaded ? [goods(sim.fileOf(on), this.loaded, this.each)] : [], on > 0); }
  }
  /** Somebody gets in. */
  private enters(q?: Walker) {
    if (q?.who) return; const load = rider(this.vehicle, 50 + Math.round(this.dice() * 45), this.dice()), who: Rider = { ...load, look: q?.f.look ?? 0, seat: -1, there: !q }; this.riders.push(who);
    if (q) { q.who = who; const a: Aboard = new Uint8Array(PLACES.length); for (const r of this.riders) if (r.seat >= 0) a[r.seat] = 1; who.seat = sit(a, who.look, this.dice()); }
  }
  /** Who sits where in the bus, or nothing for other jobs. */
  get seats(): Aboard | undefined { if (this.kind !== 'bus') return; const a = new Uint8Array(PLACES.length); for (const r of this.riders) if (r.there && r.seat >= 0) a[r.seat] = r.look % FACES + 1; return a; }
  /** What a drive has been like, in words. `what`: that suffered in a crash. */
  private tale(r: Ride): string { const l = [clock(r.time), r.late > 0.2 ? 'late' : 'on time']; if (r.hits) l.push(r.hits > 1 ? `${r.hits} crashes` : 'one crash'); else l.push(r.rough > 0.45 ? 'a rough ride' : r.rough > 0.18 ? 'a little rough' : 'a smooth ride'); if (r.fixed) l.push('car repaired on the way'); return l.join(', '); }
  private begin(w: World, me: From) {
    this.rest = 0; const s = this.state; s.left = undefined; this.reach = 2.4;
    if (this.kind === 'taxi') { const to = this.at(this.plan?.from) ?? this.streets.pick(me, s.done ? [150, 600] : [120, 320], ANY, () => this.dice()); this.go('fetch', to, `Pick up at ${to?.name}`, 'Stop on the yellow marks beside them', 15, me, 8, 25); if (to) this.person(to, 0); }
    else if (this.kind === 'cargo') { this.pallets = this.heavy ? 4 + Math.floor(this.dice() * 5) : 2 + Math.floor(this.dice() * 2); const [what, kg] = this.some(GOODS); this.each = this.heavy ? kg : Math.round(kg * SMALL / 5) * 5; this.goods = `${this.pallets} pallets of ${what}, ${heavy(this.pallets * this.each)}`; const to = this.at(this.plan?.from) ?? this.streets.pick(me, s.done ? [200, 700] : [150, 450], this.heavy ? WIDE : [...WIDE, STREET], () => this.dice(), this.heavy); this.go('load', to, `Load ${this.goods}`, `${to?.name}. Stop on the yellow marks`, this.heavy ? 27 : 16, me, 7, 35); this.reach = 2.7; if (to) this.pile(to, 1); }
    else if (this.kind === 'tow') { const to = this.streets.pick(me, s.done ? [200, 800] : [150, 450], [AVENUE, BOULEVARD, HOME], () => this.dice(), this.heavy); if (this.stray) w.forget(this.stray); this.stray = to && w.strand(to, 0.05 * (this.dice() - 0.5), this.dice()); const on = this.heavy ? 11 : 8.6, ahead = to && { ...to, x: to.x + Math.cos(to.heading) * on, y: to.y + Math.sin(to.heading) * on }; this.go('find', ahead, 'A car broke down', to?.name ?? '', this.heavy ? 13 : 7.5, me, 9, 30, to && [to.x, to.y, to.z + 2.2]); if (to) { this.person(to, 3); this.walkers.push(this.thing(2, 0, to.x - Math.cos(to.heading) * 11, to.y - Math.sin(to.heading) * 11, to.z, to.heading + Math.PI)); } }
    else if (this.kind === 'fire') { const to = this.streets.pick(me, s.done ? [400, 1200] : [300, 700], [...WIDE, STREET], () => this.dice(), this.heavy); if (this.stray) w.forget(this.stray); this.stray = to && w.strand(to, 0.6 * (this.dice() - 0.5), this.dice()); this.began = -1; this.calm = 0; this.go('drive', to, 'A car is on fire', `${to?.name}. Siren: O`, 0, me, 12, 20, to && [to.x, to.y, to.z + 2.6]); }
    else this.nextStop(me);
  }

  // --- Each kind of job ------------------------------------------------------------------------------------------------
  /** The clock runs, and passengers say what they think. */
  private under(h: number, w: World, words: boolean, car = 0) { const o = w.sim.of(car), r = this.ride, says = r.step(h, o.vx, o.vy, o.touched && o.g > 0.05, this.heavy ? 0.55 : 0.75); // people in the bus stand 
    this.state.left = r.par - r.time; if (words && says) { this.state.says = says === 'hit' ? this.some(['“Ouch! What was that?”', '“Hey! Watch out!”', '“I would like to arrive alive!”']) : this.some(['“Slower, please!”', '“I feel sick.”', '“Easy, easy!”', '“Is this a race?”']); this.spoke = this.time; } else if (words && this.time - this.spoke > 4) this.state.says = this.plain; }
  private spoke = -9; private plain = '';
  protected taxi(h: number, w: World, me: From, speed: number) {
    if (this.phase === 'fetch') { if (!this.goal) return; const full = this.stands(me, speed, h, 3); for (const q of this.walkers) if (!q.aboard && q.gone < 0) q.wait = this.state.hold; if (!full) return;
      for (const q of this.walkers) q.aboard = true; this.enters(); const to = this.at(this.plan?.to) ?? this.streets.pick(me, [500, 1500], ANY, () => this.dice()); this.ride = new Ride(); this.go('ride', to, `To ${to?.name}`, '', 15, me, 8, 25); this.plain = this.state.says = 'Your passenger is in no hurry, but do not dawdle'; return; }
    this.under(h, w, true); if (!this.stands(me, speed, h, 1.6)) return; const r = this.ride; this.riders.length = 0; this.leaves(me, this.goal!); this.finish(5.2 - r.late - Math.min(2, r.rough * 2.5) - r.hits * 0.7 - r.worst / 6 - r.fixed, 'Fare finished', this.tale(r));
  }
  protected cargo(h: number, w: World, me: From, speed: number) {
    const ok = w.trailer !== false; if (this.phase === 'load') { if (!this.goal || !ok) return; const was = this.state.hold, all = this.stands(me, speed, h, 5), n = this.loaded; for (const q of this.walkers) if (q.f.what === 1 && q.gone < 0) q.f.count = this.pallets - n; if (was || this.state.hold) this.state.says = this.state.hold ? `${n} of ${this.pallets} on board` : `${this.goal.name}. Stop on the yellow marks`; if (!all) return; for (const q of this.walkers) q.gone = 0;
      const to = this.at(this.plan?.to) ?? this.streets.pick(me, [600, 1900], this.heavy ? WIDE : [...WIDE, STREET], () => this.dice(), this.heavy); this.ride = new Ride(); this.go('bring', to, `Bring them to ${this.some(FOR)}`, `${to?.name}`, this.heavy ? 27 : 16, me, 7, 35); this.reach = 2.7; return; }
    const r = this.ride, last = w.sim.carCount - 1; this.under(h, w, false, w.trailer ? last : 0); const over = w.sim.of(w.trailer === undefined ? 0 : last).up < 0.5, left = over || !ok ? 0 : Math.max(0, Math.round(100 - r.hits * 6 - r.worst * 5 - r.rough * 8));
    this.state.says = !ok ? 'The trailer came off. Repair the truck (R) to go on' : `${this.goal?.name}. ${left}% of the goods are whole`; if (!ok) { this.state.hold = 0; return; }
    const all = this.stands(me, speed, h, 5); if (this.state.hold) this.state.says = `${this.loaded} of ${this.pallets} still on board`; if (!all) return; this.pile(this.goal!, left / 100); this.finish(5.2 - r.late - (100 - left) / 20 - r.fixed, 'Delivered', `${left}% of the goods whole, ${clock(r.time)}, ${r.late > 0.2 ? 'late' : 'on time'}${r.fixed ? ', repaired on the way' : ''}`);
  }
  protected tow(h: number, w: World, me: From, speed: number) {
    const c = this.stray; if (!c || !this.goal) return; const near = Math.hypot(c.x - me.x, c.y - me.y), on = c.car >= 0 && w.held === c.car, s = this.state, r = this.ride;
    if (!on) { // to the car, or back to it
      if (this.phase === 'bring') { const at = this.streets.nearest(c.x, c.y, me.z); if (at) { const to = this.streets.spot(at.road, at.i, 1); const time = r.time, par = r.par; this.go('find', { ...to, name: this.goal.name }, 'The cable is off', '', 0, me, 9, 30); r.time = time; r.par = par; this.fired = 1; } }
      s.mark = [c.x, c.y, me.z + 2]; if (near < 35) { const past = (me.x - c.x) * Math.cos(this.goal.heading) + (me.y - c.y) * Math.sin(this.goal.heading) > 4; s.says = past && near < 16 && speed < 2 ? 'Press Enter twice, or “Hook on the cable” and “Nearest”' : past ? 'Stop in front of it, close to it' : 'Drive past it, and stop on the yellow marks'; } else if (this.fired) s.says = 'Go back and hook it on again'; else this.under(h, w, false); if (this.fired) this.under(h, w, false); return;
    }
    if (this.phase === 'find') { if (this.fired && this.home) { const { time, par } = r; this.go('bring', this.home, this.bring, '', 24, me, 6, 60); r.time = time; r.par = par; }
      else { this.home = this.at(this.plan?.to) ?? this.streets.pick(me, [300, 1000], [AVENUE, BOULEVARD, HOME], () => this.dice(), true); this.ride = new Ride(); this.bring = `Tow it to the garage at ${this.home?.name}`; this.go('bring', this.home, this.bring, '', 24, me, 6, 60); } this.fired = 0; for (const q of this.walkers) q.gone = 0; this.reach = 2.9; return; }
    this.under(h, w, false, c.car); s.says = r.hits ? `The car you tow has been hit ${r.hits > 1 ? `${r.hits} times` : 'once'}` : 'Drive gently: it has no brakes of its own'; const o = w.sim.of(c.car); if (!this.stands(o, Math.max(speed, Math.hypot(o.vx, o.vy)), h, 1.8)) return;
    w.unhook(); this.finish(5.2 - r.late - r.hits * 0.8 - r.worst / 5 - r.fixed, 'Towed', `${r.hits ? `${r.hits > 1 ? `${r.hits} new dents` : 'A new dent'}` : 'Not a scratch'}, ${clock(r.time)}, ${r.late > 0.2 ? 'late' : 'on time'}`, 5);
  }
  private home?: Spot; private bring = '';
  protected bus(h: number, w: World, me: From, speed: number) {
    const s = this.state, r = this.ride; this.under(h, w, true); if (!this.goal) return; const was = s.hold, all = this.stands(me, speed, h, STOPS); if (s.hold > 0 && !was) { for (let k = 0; k < this.out; k++) { const l = this.riders.filter(q => q.there && !this.walkers.some(o => o.who === q)); if (l.length) this.leaves(me, this.goal, k * 0.5, k, this.some(l)); } s.says = 'Doors open'; } for (const q of this.walkers) if (!q.aboard && q.gone < 0) q.wait = s.hold; if (s.hold > 0) { this.spoke = this.time; s.says = `${this.waiting} get on, ${this.off} get off`; }
    if (!all) return; for (const q of this.walkers) if (q.gone < 0) { q.aboard = true; this.enters(q); } const on = this.waiting; this.seen.push(this.goal.name); if (this.seen.length > 9) this.seen.shift();
    this.finish(5.2 - r.late - Math.min(2, r.rough * 2.5) - r.hits * 0.8 - r.worst / 6 - r.fixed, `${on} got on, ${this.off} got off`, this.tale(r), 0.05);
  }
  private waiting = 0; private out = 0; // how many get on at the next stop, and how many still have to get off there
  /** Somebody has reached their seat. */
  private seated(q: Walker) { this.enters(q); q.who!.there = true; q.gone = 999; }
  private nextStop(me: From) {
    const l = this.streets.within(me, this.shelters, [90, 1400], true).filter(o => !this.seen.includes(o.spot.name) && Math.hypot(o.spot.x - me.x, o.spot.y - me.y) > 80), want = this.state.done ? 430 : 260; l.sort((a, b) => Math.abs(a.far - want) - Math.abs(b.far - want)); const to = l[Math.floor(this.dice() * Math.min(3, l.length))]?.spot; if (!to) { this.seen.length = 0; return; }
    const n = this.state.done; this.waiting = 1 + Math.floor(this.dice() * 5); const on = this.riders.length; this.out = this.off = Math.min(on, Math.floor(this.dice() * (1 + Math.min(5, on)))); this.go('stop', to, `Next stop: ${to.name.replace(/^\d+ /, '')}`, '', 21, me, 7, 30); this.plain = this.state.says = `${on ? `${on} on board, ${heavy(this.riders.reduce((a, r) => a + r.kg, 0))}` : 'Nobody on board yet'}. Stop on the yellow marks${n ? '' : ' at the shelter'}`; this.ride = Object.assign(new Ride(), { par: this.ride.par }); for (let k = 0; k < this.waiting; k++) this.person(to, k);
  }
  protected fire(h: number, w: World, me: From) {
    const c = this.stray, s = this.state; if (!c || !this.goal) return; const near = Math.hypot(c.x - me.x, c.y - me.y); this.ride.time += h; s.left = this.ride.par - this.ride.time; s.mark = [c.x, c.y, me.z + 2.4];
    if (c.car < 0) return; const f = w.fire.of(c.car); if (!f) return;
    if (this.began < 0) { if (near > 85) return; w.fire.light(c.car, 0.5, 2.2); // only now, or it would be over for whoever comes the long way round
      if (f.lit >= 0) { this.began = this.time; this.phase = 'burns'; } return; }
    const left = Math.round((1 - f.char) * 100); if (near < 60) { s.title = 'Put the fire out'; s.says = near > 45 ? 'Closer: the water reaches 50 m' : near < 8 ? 'Too close: go back a little' : 'Hold Shift or L for the water'; }
    if (f.lit >= 0 || w.fire.nearest(c.x, c.y, me.z, 0, 9)) { this.calm = 0; return; } if ((this.calm += h) < 1.2) return;
    const burnt = left < 3, late = this.ride.late; this.finish(burnt ? 1 : 5.3 - f.char * 3.5 - late - this.ride.fixed, burnt ? 'Burnt out' : 'The fire is out', burnt ? 'You came too late for this car' : `${left}% of the car saved, ${clock(this.ride.time)} after the call`, 6);
  }

  // --- People and goods at the side of the road --------------------------------------------------------------------------
  private thing(what: number, look: number, x: number, y: number, z: number, yaw: number): Walker { return { f: { id: ++this.ids, what, look, x, y, z, yaw, step: 0 } as Figure, to: [x, y], from: [x, y], gone: -1, slip: 0, aboard: false, wait: 0 }; }
  private person(at: Spot, k: number) { const c = Math.cos(at.heading), s = Math.sin(at.heading), d = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 1.1, o = 0.35 * (k % 3); this.walkers.push(this.thing(0, Math.floor(this.dice() * 1000), at.walk[0] + c * d + s * o, at.walk[1] + s * d - c * o, at.walk[2], at.heading + Math.PI / 2 + (this.dice() - 0.5) * 0.7)); }
  private pile(at: Spot, share: number) { const q = this.thing(1, share, at.walk[0] + Math.sin(at.heading) * 0.6, at.walk[1] - Math.cos(at.heading) * 0.6, at.walk[2], at.heading); q.f.count = this.pallets; this.walkers.push(q); }
  /** Somebody gets out and walks to the pavement. */
  private leaves(me: From, at: Spot, after = 0, turn = -1, who?: Rider) { const c = Math.cos(at.heading), s = Math.sin(at.heading), d = 2.2 + this.dice() * 2 + after, q = this.thing(0, who ? who.look : Math.floor(this.dice() * 1000), me.x + me.hy * 1.4, me.y - me.hx * 1.4, at.z, at.heading - Math.PI / 2); q.to = [at.walk[0] + c * d + s * 0.6, at.walk[1] + s * d - c * 0.6, at.walk[2]]; q.gone = 0; if (turn >= 0) { const { f } = q; q.who = who; q.late = 0.7 + turn * 0.75; q.way = [[MIDDLE, 0.6], [MIDDLE, 2.05]]; f.x = me.x + me.hx * (MIDDLE + 1) + me.hy * 0.35; f.y = me.y + me.hy * (MIDDLE + 1) - me.hx * 0.35; } this.walkers.push(q); }
  /** Whether the bus of the job has its doors open: from the moment it stands at the stop until everybody is through them. */
  get boards() { return this.kind === 'bus' && (this.state.hold > 0 || this.walkers.some(q => q.way?.length)); }
  /** In or out through the doors of the bus, one after the other. Gives where to walk to, or nothing if it is none of their business. */
  private through(q: Walker, me: From, h: number, speed: number): number[] | undefined {
    const f = q.f, x = f.x - me.x, y = f.y - me.y, on = x * me.hx + y * me.hy, off = x * me.hy - y * me.hx, getsOn = q.gone < 0, called = q.aboard || q.wait > 0.04;
    f.up = Math.abs(on) < BUS.nose && off < 1.7 && off > -BUS.half ? climbed(off) : 0;
    if (getsOn) { if (!called) q.way = undefined; else q.way ??= [[FRONT, 1.75], [FRONT, 0.6], [FRONT - 1.3, 0.35]]; }
    if (!q.way?.length) return;
    if (speed > LOCKED) { if (!getsOn) q.gone = 999; else if (q.way.length < 3 || q.aboard) this.seated(q); return; } // the bus is gone, and who was in it as well
    if (getsOn && q.aboard && (q.wait += h) > 7) { this.seated(q); return; }
    const at = (ahead: number, right: number) => [me.x + me.hx * ahead + me.hy * right, me.y + me.hy * ahead - me.hx * right];
    if (getsOn && q.way.length === 3) { // the others line up beside the bus until the door is open and free
      const outside = this.walkers.filter(o => o.gone < 0 && o.way?.length === 3), place = outside.indexOf(q), free = (q.aboard || this.state.hold * STOPS > 1.1) && !this.walkers.some(o => o.gone < 0 && o.way?.length === 2);
      if (place || !free) return at(FRONT - 0.55 * place, 1.75);
    }
    const [a, r] = q.way[0]; if (Math.hypot(on - a, off - r) < 0.18) q.way.shift(); if (!q.way.length) { if (getsOn) this.seated(q); return; }
    return at(q.way[0][0], q.way[0][1]);
  }
  private people(h: number, me: From, o: { vx: number; vy: number }) {
    const long = this.vehicle === 'bus' ? 5.6 : this.heavy ? 4 : 2.5, wide = this.heavy ? 1.3 : 1, doors = this.kind === 'bus', speed = Math.hypot(o.vx, o.vy);
    for (const q of this.walkers) {
      const f = q.f; if (q.late! > 0) { q.late! -= h; if (speed > LOCKED) q.gone = 999; else if (q.late! <= 0 && q.who) { this.riders.splice(this.riders.indexOf(q.who), 1); this.out--; } continue; } if (q.gone >= 0) q.gone += h; if (f.what) continue;
      // To the car while it stands there, and into it; or away from it.
      let [tx, ty] = q.to; if (doors) [tx, ty] = this.through(q, me, h, speed) ?? q.to; else if ((q.wait > 0.04 || q.aboard) && q.gone < 0) { tx = me.x + me.hy * wide; ty = me.y - me.hx * wide; }
      const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy); if (d > 0.08) { const v = Math.min(d, 1.9 * h); f.x += dx / d * v; f.y += dy / d * v; f.step += v; f.yaw = Math.atan2(dy, dx); if (q.gone >= 0 && q.to[2] !== undefined) f.z += (q.to[2] - f.z) * Math.min(1, h * 3); }
      if (doors) { if (q.way?.length) continue; } else if (q.aboard && q.gone < 0 && (d < 0.9 || q.wait > 3)) q.gone = 999; else if (q.aboard) q.wait += h;
      // Whoever would be hit jumps aside.
      if (!q.aboard && !(q.wait > 0.04)) for (const t of [0, 0.35]) { const px = f.x - me.x - o.vx * t, py = f.y - me.y - o.vy * t, on = px * me.hx + py * me.hy, off = py * me.hx - px * me.hy; if (Math.abs(on) < long + 0.8 && Math.abs(off) < wide + 0.7) { const way = off < 0 ? -1 : 1, v = 5 * h; f.x -= me.hy * way * v; f.y += me.hx * way * v; f.step += v; q.to = [f.x, f.y, f.z]; } }
    }
    this.walkers = this.walkers.filter(q => q.gone < 900 && (q.gone < 9 || Math.hypot(q.f.x - me.x, q.f.y - me.y) < 45 && q.gone < 40));
  }
}
