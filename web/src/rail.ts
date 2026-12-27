// The railway through the city: two trains, one on each track, and the level crossings that close for them. Runs beside the physics; the trains themselves are boxes that drive through it.
import { PORTAL, RAIL_Y, TRACKS } from './cityplan.ts';
import type { City } from './city.ts';

/** One car of a train. `long`: over its couplings, `high`: its roof above the rails. */
export interface Wagon { look: 'loco' | 'diesel' | 'coach' | 'end' | 'tank' | 'boxes' | 'hopper' | 'closed'; long: number; high: number; color: string }
export interface Train { name: string; dir: 1 | -1; y: number; speed: number; stops: boolean; wagons: Wagon[] }
const coach = (look: Wagon['look'], color = '#c9ccd0'): Wagon => ({ look, long: 24.6, high: 3.95, color });
const load = (look: Wagon['look'], color: string, long = 16.4): Wagon => ({ look, long, high: look === 'boxes' ? 3.95 : 3.7, color });
/** On the right of the two tracks, as on the road. */
/** How many level crossings the city has. */
export const GATES = 5;
export const TRAINS: Train[] = [
  { name: 'City express', dir: 1, y: RAIL_Y - TRACKS, speed: 27, stops: true, wagons: [{ look: 'loco', long: 19.2, high: 4.1, color: '#a8322d' }, coach('coach'), coach('coach'), coach('coach'), coach('end')] },
  { name: 'Freight train', dir: -1, y: RAIL_Y + TRACKS, speed: 18, stops: false, wagons: [{ look: 'diesel', long: 20.4, high: 4.3, color: '#2f5d8a' }, load('boxes', '#b4533a', 19.6), load('boxes', '#3f6f8f', 19.6), load('tank', '#d7d9d6'), load('tank', '#2c2f33'), load('hopper', '#7d6a55'), load('hopper', '#7d6a55'), load('hopper', '#8a7a66'), load('closed', '#7a3b2e'), load('closed', '#54684e'), load('boxes', '#c79a3a', 19.6)] },
];
export const longOf = (t: Train) => t.wagons.reduce((s, w) => s + w.long, 0);
/** Middle of every wagon, m behind the front of the train. */
export const middles = (t: Train) => { let at = 0; return t.wagons.map(w => { at += w.long; return at - w.long / 2; }); };
/** Of the middle of the platform. */
const STATION = 130, WAIT = 18, GAP = [14, 30], OPEN = 1.48; // s at the platform; s between two trains on a track; rad of an open boom
const QUICKEN = 0.7, SLOW = 0.8, HARD = 1.9;                  // m/s²

export interface RailState { trains: { x: number; v: number; horn: boolean }[]; gates: { on: boolean; angle: number }[] }
export class Railway {
  readonly trains: { x: number; v: number; wait: number; stopped: boolean; horn: number; blocked: boolean }[]; readonly gates: { x: number; on: boolean; since: number; angle: number }[];
  private seed: number;
  constructor(city: City, seed = 1) {
    this.seed = seed; this.gates = city.crossings.map(c => ({ x: c.x, on: false, since: 0, angle: OPEN }));
    this.trains = TRAINS.map((t, k) => ({ x: k ? 1180 : -760, v: t.speed, wait: 0, stopped: false, horn: 0, blocked: false }));
  }
  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  /** `busy`: whether something stands on a track between two places, seen along the way of the train. */
  step(dt: number, busy: (y: number, from: number, to: number) => boolean) {
    TRAINS.forEach((t, k) => {
      const s = this.trains[k], long = longOf(t), head = s.x * t.dir; // as if it always went towards larger x
      if (s.wait > 0) { s.wait -= dt; if (!s.stopped && s.wait <= 0) { s.x = -t.dir * (PORTAL + 6); s.v = t.speed; } if (s.stopped) return; if (s.wait > 0) return; }
      if (head > PORTAL + 10 + long) { s.wait = GAP[0] + (GAP[1] - GAP[0]) * this.rnd(); s.stopped = false; s.x = -t.dir * (PORTAL + 400); s.v = 0; return; }
      const see = s.v * s.v / (2 * HARD) + 45, front = Math.min(see, 320); s.blocked = head > -PORTAL && head < PORTAL && busy(t.y, s.x, s.x + t.dir * front);
      let goal = t.speed; if (t.stops && !s.stopped) { const left = STATION * t.dir + long / 2 - head; if (left > -2) { goal = Math.min(goal, Math.sqrt(2 * SLOW * Math.max(0, left)) + 0.05); if (left < 0.4) { s.v = 0; s.stopped = true; s.wait = WAIT; return; } } }
      if (s.blocked) { goal = 0; s.horn = 1.2; } else s.horn = Math.max(0, s.horn - dt);
      for (const g of this.gates) { const d = g.x * t.dir - head; if (d > 60 && d < 110 && s.v > 8) s.horn = Math.max(s.horn, 0.3); }
      s.v = goal > s.v ? Math.min(goal, s.v + QUICKEN * dt) : Math.max(goal, s.v - (s.blocked ? HARD : 1.1 * SLOW + 0.4) * dt); s.x += t.dir * s.v * dt;
    });
    for (const g of this.gates) {
      const wanted = TRAINS.some((t, k) => { const s = this.trains[k], long = longOf(t), d = g.x * t.dir - s.x * t.dir; if (s.wait > 0 && !s.stopped) return PORTAL + g.x * t.dir < s.v + t.speed * (19 - s.wait); if (d < -long - 7) return false; if (d < 0) return true; const halt = STATION * t.dir + long / 2 - s.x * t.dir; if (t.stops && !s.stopped && halt >= 0 && halt < d - 4) return false; return s.stopped && s.wait > 0 ? d < 260 && s.wait < 15 : d < Math.max(70, s.v * 19); });
      if (wanted !== g.on) { g.on = wanted; g.since = 0; } g.since += dt;
      if (g.on) { if (g.since > 4) g.angle = Math.max(0, g.angle - dt * OPEN / 6); } else if (g.since > 0.8) g.angle = Math.min(OPEN, g.angle + dt * OPEN / 5);
    }
  }
  /** Whether drivers have to stop there. */
  closed(k: number) { return this.gates[k].on || this.gates[k].angle < 1.1; }
  get state(): RailState { return { trains: this.trains.map(t => ({ x: t.x, v: t.v, horn: t.horn > 0 })), gates: this.gates.map(g => ({ on: g.on, angle: g.angle })) }; }
}
