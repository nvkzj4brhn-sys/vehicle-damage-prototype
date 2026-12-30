// Contracts of the career that lead over all roads of the region, and not only through the streets of the city as the jobs do: parcels and cars to bring somewhere, time trials, tests of what a car can do, getting away from the police, and the trails.
// It looks the same from outside as a job (jobs.ts): the page shows both in the same box.
import type { PursuitState } from './pursuit.ts';
import type { Traffic } from './traffic.ts';
import { Ride, type JobState, type World } from './jobs.ts';
import type { Land } from './land.ts';
import { DIRT, HIGHWAY, RAMP, TRACK } from './roads.ts';
import type { From } from './route.ts';
import { Net, Pilot, type Goal, type Trip } from './waypoint.ts';
import { TRIALS } from './offroad.ts';
import { along, Trails } from './trails.ts';

export type ErrandKind = 'courier' | 'transfer' | 'trial' | 'test' | 'escape' | 'trail' | 'shift' | 'heist';
export const isErrand = (k: string): k is ErrandKind => ['courier', 'transfer', 'trial', 'test', 'escape', 'trail', 'shift', 'heist'].includes(k);
export interface Stop { x: number; y: number; name: string }
/** `test`: what the car has to do, and how well for five stars. `quick`: m/s that is well driven on a street. `here`: it begins at once, without a way to `from`. */
export interface Task { kind: ErrandKind; from: Stop; to?: Stop; what?: string; here?: boolean; test?: { what: 'sprint' | 'brake' | 'top'; goal: number }; quick?: number; trail?: string; /** As the police: how hard, with how many colleagues, and how many run away. */ hunt?: { hard: number; help: number; count: number }; /** How badly the police want a stolen car, 1 to 10. */ heat?: number }

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, tenths = (s: number) => `${clock(s)}.${Math.floor(s * 10 % 10)}`;
const STAND = 0.7, HUNDRED = 100 / 3.6, GATE = 420;
/** How much faster one gets on there than in a street. */
const PACE: Record<number, number> = { [HIGHWAY]: 1.7, [RAMP]: 1.2, [DIRT]: 0.95, [TRACK]: 0.55 };
/** Seconds that a good trip along it takes. */
export function parOf(trip: Trip, net: Net, quick: number): number { let t = 6 + 3 * trip.turns.length; const p = trip.line, open = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y)) > 1000; for (let i = 0; i + 1 < trip.gone.length; i += 8) { const j = Math.min(trip.gone.length - 1, i + 8), on = net.nearest(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); t += (trip.gone[j] - trip.gone[i]) / (quick * (PACE[on ? net.kind(on) : 0] ?? (open(p[i * 3], p[i * 3 + 1]) ? 1.35 : 1))); } return t; }
/** Seconds that a trail takes when it is driven well. */
export function trailPar(id: string): number { const t = TRIALS.find(q => q.id === id)!, long = t.way.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - t.way[i][0], p[1] - t.way[i][1]), 0); return 8 + long / (t.kind === 'climb' ? 4.5 : t.kind === 'crawl' ? 1.3 : t.kind === 'road' ? 8 : 3.2); }

export class Errand {
  readonly state: JobState; readonly kind: ErrandKind; readonly vehicle: string; readonly seats = undefined; readonly boards = false; private task: Task; private net: Net; private pilot: Pilot; private phase = ''; private goal?: Goal; private ride = new Ride(); private owed = 0; private time = 0; private looked = -9; private trip?: Trip;
  private gates: number[][] = []; private gate = 0; private best = 0; private from = -1; private high = 0; private ran = 0; private last = 0; private calm = 0; private trails?: Trails; private shift: number[]; private round = 0;
  constructor(task: Task, net: Net, vehicle: string, land: Land) {
    this.task = task; this.kind = task.kind; this.net = net; this.pilot = new Pilot(net); this.vehicle = vehicle; this.state = { kind: task.kind, title: '', says: '', far: 0, hold: 0, figures: [], done: 0, stars: 0 };
    const c = land.areas?.find(a => a.land.map === 3); this.shift = c ? [c.dx, c.dy] : [0, 0]; if (task.kind === 'trail') this.trails = new Trails();
  }
  repaired() { this.ride.fixed++; this.ride.jump(); this.pilot.trip = undefined; this.trip = undefined; this.looked = -9; this.state.hold = 0; this.from = -1; this.ran = 0; if (this.trails && this.phase === 'trail') { const t = TRIALS.find(q => q.id === this.task.trail)!; if (t.kind !== 'road') this.trails.reset(); } }
  private head(s: Stop) { const end = this.net.nearest(s.x, s.y)!, [x, y] = this.net.place(end); this.goal = { x, y, name: s.name, end }; this.looked = -9; this.state.bay = undefined; this.trip = undefined; }
  private begin(phase: string, to: Stop | undefined, title: string, says: string, me: From) {
    const s = this.state; this.phase = phase; s.title = title; s.says = says; s.hold = 0; s.mark = undefined; if (!to) { this.goal = undefined; s.bay = undefined; s.route = []; return; }
    this.head(to); const t = this.net.trip(me, this.goal!.end); this.ride = Object.assign(new Ride(), { fixed: this.ride.fixed, hits: phase === 'go' ? 0 : this.ride.hits, par: t ? parOf(t, this.net, this.task.quick ?? 10.5) + 12 : 120 });
  }
  /** At the place where one is expected, and stands there. */
  private there(me: From, v: number, h: number, seconds = 1.6) {
    const s = this.state, g = this.goal!, b = s.bay, near = b ? Math.hypot(me.x - b.x, me.y - b.y) : Math.hypot(me.x - g.x, me.y - g.y); if (near < 15 && v < STAND) { s.hold = Math.min(1, s.hold + h / seconds); return s.hold >= 1; } s.hold = 0; return false;
  }
  private finish(stars: number, title: string, text: string) { const s = this.state, n = Math.max(1, Math.min(5, Math.round(stars))); s.done = 1; s.stars = n; s.news = { id: 1, stars: n, title, text }; s.bay = s.mark = undefined; s.left = undefined; s.hold = 0; s.far = 0; s.next = undefined; s.route = []; s.says = ''; s.title = title; s.over = true; this.goal = undefined; this.phase = 'over'; }
  private tale(r: Ride) { return [clock(r.time), r.late > 0.2 ? 'late' : 'on time', r.hits ? r.hits > 1 ? `${r.hits} crashes` : 'one crash' : 'no crash', ...(r.fixed ? ['recovered on the way'] : [])].join(', '); }

  step(dt: number, w: World & { traffic?: Traffic; pursuit?: PursuitState }) {
    if (this.phase === 'over' && !this.state.route) return; this.owed += dt; if (this.owed < 0.05) return; const h = this.owed; this.owed = 0; this.time += h; const s = this.state, o = w.sim.of(0), l = Math.hypot(o.hx, o.hy) || 1, me = { x: o.x, y: o.y, z: w.sim.heightOf(0), hx: o.hx / l, hy: o.hy / l }, v = Math.hypot(o.vx, o.vy), t = this.task; s.route = undefined; if (this.phase === 'over') return;
    if (!this.phase) { if (t.here) this.start(me); else this.begin('fetch', t.from, { courier: `Fetch ${t.what} at ${t.from.name}`, transfer: `The car is at ${t.from.name}`, trial: `Go to the start at ${t.from.name}`, test: '', escape: `Fetch ${t.what} at ${t.from.name}`, trail: `Go to the trail: ${t.from.name}`, shift: '', heist: '' }[t.kind], 'Stop on the yellow marks', me); }
    if (this.phase === 'fetch') { this.ride.time += h; s.left = undefined; if (this.there(me, v, h)) this.start(me); }
    else if (this.phase === 'go') {
      const r = this.ride; r.step(h, o.vx, o.vy, o.touched && o.g > 0.05, 9); s.left = r.par - r.time; s.says = r.hits ? `The car has been hit ${r.hits > 1 ? `${r.hits} times` : 'once'}` : t.kind === 'transfer' ? 'It has to arrive without a scratch' : t.kind === 'heist' ? 'Drive calmly now: a second chase is the last thing you need' : 'Be there before the time is up'; if (r.fixed) s.says += ', recovered';
      if (t.kind === 'heist' && w.traffic?.police.state === 'busted') return this.finish(1, 'Busted', 'They have the car back, and your name');
      if (this.there(me, v, h)) this.finish(5.3 - r.late * 1.5 - r.hits * (t.kind === 'transfer' ? 1 : 0.4) - r.worst / (t.kind === 'transfer' ? 4 : 9) - r.fixed, t.kind === 'transfer' ? 'Car delivered' : 'Delivered', this.tale(r));
    } else if (this.phase === 'race') this.trial(h, me, v, o); else if (this.phase === 'test') this.test(h, me, v); else if (this.phase === 'run') this.escape(h, w); else if (this.phase === 'shift') this.shifts(h, w.pursuit); else if (this.phase === 'trail') this.trail(h, w, me);
    if (this.goal && this.time - this.looked > 0.3) {
      this.pilot.look({ ...me, v }, this.goal, this.time - this.looked); this.looked = this.time; const p = this.pilot, q = p.trip; s.far = p.far; s.next = p.next; if (q && q !== this.trip) { this.trip = q; const n = q.line.length, k = Math.max(0, n - 9); if (this.phase !== 'race') s.bay = { x: q.line[n - 3], y: q.line[n - 2], z: q.line[n - 1], heading: Math.atan2(q.line[n - 2] - q.line[k + 1], q.line[n - 3] - q.line[k]), long: 15, wide: 3.4 }; s.route = q.line.filter((_, i) => i % 3 < 2); }
    }
  }
  private start(me: From) {
    const t = this.task; this.ride = new Ride();
    if (t.kind === 'courier' || t.kind === 'transfer') this.begin('go', t.to, t.kind === 'transfer' ? `Bring the car to ${t.to!.name}` : `Bring ${t.what} to ${t.to!.name}`, '', me);
    else if (t.kind === 'trial') {
      const end = this.net.nearest(t.to!.x, t.to!.y)!, trip = this.net.trip(me, end); if (!trip) return this.finish(1, 'No way there', ''); this.round = parOf(trip, this.net, t.quick ?? 12);
      const n = Math.max(1, Math.round(trip.far / GATE)); this.gates = Array.from({ length: n }, (_, k) => { const at = trip.far * (k + 1) / n, i = Math.min(trip.gone.length - 1, trip.gone.findIndex(g => g >= at - 0.01)) * 3; return trip.line.slice(i < 0 ? -3 : i, i < 0 ? undefined : i + 3); });
      this.phase = 'race'; this.gate = 0; this.ran = -1; this.state.hold = 0; this.state.title = 'Ready: the clock starts when you do'; this.state.says = `Five stars in ${clock(this.round)}`; this.mark();
    } else if (t.kind === 'test') { this.begin('test', undefined, this.wish, '', me); this.ride.par = 300; }
    else if (t.kind === 'shift') this.begin('shift', undefined, 'Police shift', 'You are on duty in a moment', me);
    else if (t.kind === 'heist') { this.begin('run', undefined, 'Shake them off', 'The owner has seen you', me); this.calm = 0; }
    else if (t.kind === 'escape') { this.begin('run', undefined, 'Shake them off', 'Somebody has called the police', me); this.calm = 0; }
    else { this.begin('trail', undefined, `Trail: ${t.from.name}`, 'Drive over the start line', me); this.ride.par = trailPar(t.trail!); }
  }
  private get wish() { const { what, goal } = this.task.test!; return what === 'sprint' ? `0 to 100 km/h in ${goal.toFixed(1)} s` : what === 'brake' ? `From 100 km/h to a stop in ${goal} m` : `Reach ${goal} km/h`; }

  private mark() { const g = this.gates[this.gate], s = this.state; s.mark = [g[0], g[1], g[2] + 2.5]; s.bay = undefined; const end = this.net.nearest(g[0], g[1], g[2])!; this.goal = { x: g[0], y: g[1], name: '', end }; this.looked = -9; }
  private trial(h: number, me: From, v: number, o: { vx: number; vy: number; touched: boolean; g: number }) {
    const s = this.state, r = this.ride; if (this.ran < 0) { if (v < 1) return; this.ran = 0; } this.ran += h; r.step(h, o.vx, o.vy, o.touched && o.g > 0.05, 9); s.left = this.round - this.ran; s.title = this.gate === this.gates.length - 1 ? `To the finish at ${this.task.to!.name}` : `Checkpoint ${this.gate + 1} of ${this.gates.length}`; s.says = `${tenths(this.ran)}   Five stars in ${clock(this.round)}`;
    const g = this.gates[this.gate]; if (Math.hypot(me.x - g[0], me.y - g[1]) < 17 && Math.abs((me.z ?? g[2]) - g[2]) < 5 && ++this.gate < this.gates.length) this.mark(); if (this.gate >= this.gates.length) this.finish(5.49 - Math.max(0, this.ran / this.round - 1) / 0.09 - r.fixed, 'Finished', `${tenths(this.ran)}, five stars were ${clock(this.round)}${r.hits ? `, ${r.hits} crash${r.hits > 1 ? 'es' : ''}` : ''}`);
  }
  private test(h: number, me: From, v: number) {
    const { what, goal } = this.task.test!, s = this.state, r = this.ride, step = Math.hypot(me.x - this.at[0], me.y - this.at[1]); this.at = [me.x, me.y]; r.time += h; s.left = r.par - r.time; if (v < 0.5 && what === 'sprint') { this.from = this.time; this.high = 0; } this.high = Math.max(this.high, v); let got = 0;
    if (what === 'sprint') { if (this.from >= 0 && this.last < HUNDRED && v >= HUNDRED) { got = this.time - this.from - h * (v - HUNDRED) / Math.max(0.01, v - this.last); this.from = -1; } s.says = this.best ? `Best so far ${this.best.toFixed(1)} s` : 'Find a long straight, and start from a stop. The police know about it'; }
    else if (what === 'brake') { if (v >= HUNDRED) this.ran = 0; else if (this.last >= HUNDRED) this.ran = 0.001; else if (this.ran) { this.ran += step; if (v > this.last + 1.5) this.ran = 0; if (v < 0.5 && this.ran > 5) { got = this.ran; this.ran = 0; } } s.says = this.best ? `Best so far ${this.best.toFixed(0)} m` : v >= HUNDRED ? 'Now brake as hard as you can' : 'Get up to 100 km/h, then brake to a stop'; }
    else { if (v * 3.6 > this.best) this.best = v * 3.6; s.says = `Fastest so far ${Math.round(this.best)} km/h`; }
    this.last = v; if (got) this.best = this.best ? Math.min(this.best, got) : got; const share = !this.best ? 0 : what === 'top' ? this.best / goal : goal / this.best, unit = what === 'top' ? `${Math.round(this.best)} km/h` : what === 'brake' ? `${this.best.toFixed(0)} m` : `${this.best.toFixed(1)} s`;
    if (share >= 1) this.finish(5 - r.fixed, 'Test passed', `${unit}, ${this.wish.toLowerCase()} was the goal`); else if (s.left < 0) this.finish(this.best ? 5 - (1 - share) * 14 : 1, 'The time is up', this.best ? `${unit} was the best you did` : 'No result');
  }
  private at = [0, 0];
  /** The rules are those of the police chase, in pursuit.ts. */
  private shifts(h: number, p?: PursuitState) {
    const s = this.state; this.ride.time += h; if (!p) return; const n = Math.min(p.of, p.caught + p.lost + 1); s.title = `Police shift: ${n} of ${p.of}`; s.says = p.phase === 'pause' || p.phase === 'count' ? 'The next one is on the radio in a moment' : `${p.caught} stopped${p.lost ? `, ${p.lost} got away` : ''}`;
    if (p.phase === 'over') this.finish(1 + 4.3 * p.caught / p.of - 0.5 * this.ride.fixed, 'End of the shift', `${p.caught} of ${p.of} stopped, ${clock(this.ride.time)}`);
  }
  private escape(h: number, w: World & { traffic?: Traffic }) {
    const hot = this.task.kind === 'heist', safe = (stars: number, title: string, text: string) => { if (!hot) return this.finish(stars, title, text); if (w.traffic) w.traffic.police.fierce = undefined; const o = w.sim.of(0), fixed = this.ride.fixed; this.begin('go', this.task.to, `Bring ${this.task.what} to ${this.task.to!.name}`, '', { x: o.x, y: o.y, z: w.sim.heightOf(0), hx: o.hx, hy: o.hy }); this.ride.fixed = fixed; };
    if (hot && w.traffic && !w.traffic.police.fierce) { const n = this.task.heat ?? 5; w.traffic.police.fierce = { heat: 1.35 - 0.07 * n, most: [2, 2, 3, 3 + +(n > 5), 4 + +(n > 7), 5], blocks: 3, known: false }; }
    const p = w.traffic?.police, s = this.state, r = this.ride, c = p?.report; r.time += h; if (!p || !c) return; if (r.time < 2) return; if (!this.calm) { if (!p.hunt('Somebody has called the police')) { s.says = 'Nobody there yet'; if (r.time > 40) safe(4, 'Nobody came', 'You had an easy day'); return; } this.calm = 1; }
    s.says = c.state === 'lost' ? `They have lost you. Stay hidden for ${Math.ceil(c.left)} s` : `${c.units} police car${c.units === 1 ? '' : 's'} behind you`; if (c.state === 'busted') this.finish(1, 'Busted', hot ? 'They have the car back, and your name' : 'The parcel is gone, and your name is known'); else if (c.state === 'away' || (c.state === 'calm' && r.time > 8)) safe(5.4 - Math.max(0, r.time - 150) / 90 - r.fixed, 'You got away', `After ${clock(r.time)}`);
  }
  private trail(h: number, w: World, me: From) {
    const t = TRIALS.find(q => q.id === this.task.trail)!, T = this.trails!, s = this.state, r = this.ride, x = me.x - this.shift[0], y = me.y - this.shift[1]; r.time += h; T.update(x, y, me.z ?? 0, this.time, this.vehicle); const run = T.run?.trail === t ? T.run : undefined, start = t.way[0], end = t.way[t.way.length - 1];
    if (!run || run.state === 'over') { s.mark = [start[0] + this.shift[0], start[1] + this.shift[1], (me.z ?? 0) + 2.5]; s.says = run ? 'You left the trail. Go back over the start line' : 'Drive over the start line'; s.left = undefined; s.far = Math.hypot(start[0] - x, start[1] - y); return; }
    s.mark = [end[0] + this.shift[0], end[1] + this.shift[1], (me.z ?? 0) + 2.5]; s.left = r.par - run.time; s.says = `${Math.round(run.part * 100)}% of the trail`; s.far = Math.max(0, along(t, end[0], end[1]).s - run.at); if (run.state === 'done') this.finish(5.4 - Math.max(0, run.time / r.par - 1) * 2.2 - r.fixed * 0.6, 'Trail done', `${tenths(run.time)}${r.fixed ? ', recovered on the way' : ''}`);
  }
}
