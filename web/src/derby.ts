// The demolition derby without any graphics: who is still in, the countdown, and the computer at the wheel. Every car is a whole one like the player's, listed in this order: the player, the second player if there is one, then the computer's.
import { NO_INPUT, trafficSetup, type Controls, type Sim } from './sim.ts';
import { COLORS } from './center.ts';
import type { BoxDef, CarDef } from './presets.ts';
import type { Setup } from './vehicles.ts';

/** From the middle to the wall, m, and the number of its straight pieces. */
export const ARENA = 27, SIDES = 12, WALL = 1.1;
/** With the player. */
export const MOST_DERBY = COLORS.length;
/** Whoever does not get `MOVE` m away within `LIMIT` s is out. After `LATE` s it is `SHORT` s, so that it ends. */
export const LIMIT = 10, SHORT = 6, LATE = 240, MOVE = 1.5; const COUNT = 3.5, GRID = 18;
const NAMES = ['Crusher', 'Vandal', 'Bulldog', 'Rosie', 'Hammer', 'Tilt', 'Duchess'];
export interface Wrecker { name: string; vehicle: string; paint: number }
/** `bold`: 0 careful to 1 wild. `duo`: the second car has a player, too. `auto`: the computer drives all, for tests. */
export interface DerbySetup { rivals: Wrecker[]; bold: number; duo?: boolean; auto?: boolean }
/** `still`: s until it is out unless it moves, only when that is near. `out`: when, s. `hits`: how often it ran into somebody or was run into. */
export interface Wreck { still?: number; out?: number; hits: number }
export interface DerbyState { phase: 'grid' | 'run' | 'over'; count: number; time: number; cars: Wreck[]; waits?: boolean }

export const wreckers = (count: number, vehicles: string[], from = 1): Wrecker[] => Array.from({ length: Math.min(count, MOST_DERBY - from) }, (_, i) => ({ name: NAMES[i], vehicle: vehicles[i % vehicles.length] ?? 'sedan', paint: from + i }));
export const arenaWalls = (): BoxDef[] => Array.from({ length: SIDES }, (_, k) => { const a = (k + 0.5) * 2 * Math.PI / SIDES; return { x: Math.cos(a) * (ARENA + 0.4), y: Math.sin(a) * (ARENA + 0.4), halfX: 0.4, halfY: (ARENA + 0.8) * Math.tan(Math.PI / SIDES), height: WALL, yaw: a }; });
/** All around, looking to the middle; the player at the left, two players opposite each other. */
export const derbyCars = (vehicles: string[]): CarDef[] => { const n = vehicles.length; return vehicles.map((vehicle, k) => { const a = Math.PI + 2 * Math.PI * (k === 1 && n > 2 ? Math.floor(n / 2) : k > 1 && k <= Math.floor(n / 2) ? k - 1 : k) / n; return { x: Math.cos(a) * GRID, y: Math.sin(a) * GRID, heading: Math.atan2(-Math.sin(a), -Math.cos(a)), way: 0, speed: 0, rolls: true, paint: k, vehicle }; }); };
export const wreckerSetup = (vehicle: string): Setup => trafficSetup(vehicle);

interface Driver { way: 1 | -1; goal: number; away: number; curve: number; slow: number; fast: boolean; think: number; bold: number; tries: number }
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export class Derby {
  time = -COUNT; waits = false; readonly setup: DerbySetup; readonly state: DerbyState; private people: number; private drivers: Driver[]; private from: { x: number; y: number; t: number }[]; private was: number[][] = []; private quiet: number[]; private random: () => number;
  constructor(setup: DerbySetup, random: () => number = Math.random) {
    this.setup = setup; this.random = random; this.people = setup.auto ? 0 : setup.duo ? 2 : 1; const n = setup.rivals.length + (setup.duo ? 2 : 1);
    this.state = { phase: 'grid', count: COUNT, time: 0, cars: Array.from({ length: n }, () => ({ hits: 0 })) }; this.from = this.state.cars.map(() => ({ x: 1e9, y: 0, t: 0 })); this.quiet = this.state.cars.map(() => 0);
    this.drivers = this.state.cars.map(() => ({ way: 1, goal: -1, away: 0, curve: 0, slow: 0, fast: false, think: 0, bold: clamp(setup.bold + (random() - 0.5) * 0.3, 0, 1), tries: 0 }));
  }
  /** Which cars the computer steers, by the angle of the front wheels. */
  get robots() { return this.state.cars.map((_, k) => k).filter(k => k >= this.people); }
  held(c: Controls, k = 0): Controls { return this.time < 0 || this.state.cars[k].out !== undefined ? { ...NO_INPUT, steer: c.steer, handbrake: 1 } : c; }
  /** Call after every step, at most 10 ms apart. */
  step(dt: number, sim: Sim) {
    const S = this.state; if (this.waits) { S.waits = true; return; } delete S.waits; this.time += dt; S.time = Math.max(0, this.time); S.count = Math.max(0, -this.time); if (S.phase === 'grid' && this.time >= 0) S.phase = 'run';
    const all = S.cars.map((_, k) => sim.of(k)), limit = this.time > LATE ? SHORT : LIMIT;
    all.forEach((c, k) => {
      const s = S.cars[k], f = this.from[k], was = this.was[k]; this.quiet[k] += dt;
      if (was && Math.hypot(c.vx - was[0], c.vy - was[1]) > 0.35 && this.quiet[k] > 0.6) { s.hits++; this.quiet[k] = 0; } this.was[k] = [c.vx, c.vy]; // 3.5 g: no tire can do that
      if (s.out !== undefined || S.phase !== 'run') { f.x = 1e9; return; }
      if (Math.hypot(c.x - f.x, c.y - f.y) > MOVE) { f.x = c.x; f.y = c.y; f.t = 0; delete s.still; } else if ((f.t += dt) > limit) { s.out = this.time; delete s.still; } else if (f.t > limit - 5.5) s.still = limit - f.t;
    });
    const left = S.cars.filter(c => c.out === undefined).length; if (S.phase === 'run' && left <= 1) S.phase = 'over';
    for (const k of this.robots) sim.command(k, this.pilot(k, all, dt));
  }
  /** The best place first: who is still in, then who lasted longest. */
  get order() { return orderOf(this.state); }

  private pilot(k: number, all: ReturnType<Sim['of']>[], dt: number): Controls {
    const S = this.state, d = this.drivers[k], c = all[k], stop = { ...NO_INPUT, handbrake: 1 }; if (S.phase !== 'run' || S.cars[k].out !== undefined) return stop;
    const heading = Math.atan2(c.hy, c.hx), v = (c.vx * c.hx + c.vy * c.hy) / (Math.hypot(c.hx, c.hy) || 1), bold = d.bold;
    // Whom to go for: near, in front or behind, not already hunted by everybody. Now and then another one.
    if ((d.think -= dt) < 0 || d.goal < 0 || S.cars[d.goal].out !== undefined) {
      d.think = 1.5 + this.random(); let best = Infinity;
      all.forEach((o, i) => { if (i === k || S.cars[i].out !== undefined) return; const a = Math.abs(turned(Math.atan2(o.y - c.y, o.x - c.x) - heading)), rate = Math.hypot(o.x - c.x, o.y - c.y) + 7 * Math.sin(a) + (Math.hypot(o.x - c.x, o.y - c.y) < 7 ? 6 : 0) + 5 * this.drivers.filter((e, j) => j !== k && j >= this.people && e.goal === i).length + this.random() * 8 - (i === d.goal ? 3 : 0); if (rate < best) { best = rate; d.goal = i; } });
      if (d.goal < 0) return stop;
    }
    const o = all[d.goal], far = Math.hypot(o.x - c.x, o.y - c.y), soon = clamp(far / Math.max(8, Math.abs(v)), 0, 1.2) * 0.8; let ax = o.x + o.vx * soon, ay = o.y + o.vy * soon; const r = Math.hypot(ax, ay), most = ARENA - 2.5; if (r > most) { ax *= most / r; ay *= most / r; }
    const front = turned(Math.atan2(ay - c.y, ax - c.x) - heading), top = 7 + 8 * bold; if (Math.abs(v) > 3) { d.fast = true; d.slow = 0; }
    d.slow = Math.abs(v) < 0.9 ? d.slow + dt : 0;
    if (d.away > 0) { // back off after a hit, to have a run-up for the next one
      d.away -= dt; const x = c.x + Math.cos(heading) * d.way * (3.5 + Math.abs(v) * 0.6), y = c.y + Math.sin(heading) * d.way * (3.5 + Math.abs(v) * 0.6);
      if (d.slow > 0.9) { d.way = -d.way as 1 | -1; d.slow = 0; d.away = 1 + this.random(); d.curve = (this.random() - 0.5) * 0.9; d.tries++; } else if (Math.hypot(x, y) > ARENA && Math.hypot(x, y) > Math.hypot(c.x, c.y)) d.away = Math.min(d.away, 0.1);
      if (d.away <= 0) { d.way = Math.abs(front) < (bold < 0.4 ? 1.2 : 1.9) ? 1 : -1; d.fast = false; d.slow = 0; }
      return this.pedals(d.way, v, d.curve, top * 0.7);
    }
    if ((d.fast && Math.abs(v) < 1.2) || d.slow > 1.1) { d.away = 1 + this.random() * 0.9; d.way = -d.way as 1 | -1; d.curve = (this.random() - 0.5) * 0.7; d.slow = 0; d.fast = false; return this.pedals(d.way, v, d.curve, top); }
    const e = d.way > 0 ? front : turned(front + Math.PI);
    if (Math.abs(e) > 1.1 && far < 9) { d.away = 0.8 + this.random() * 0.6; d.way = Math.cos(front) > 0 ? -1 : 1; d.curve = (this.random() - 0.5) * 0.3; } // beside it: no way to turn that sharply
    else if (Math.abs(e) > 2 && Math.abs(v) < 6) d.way = -d.way as 1 | -1;
    return this.pedals(d.way, v, clamp(d.way * e * (Math.abs(v) > 9 ? 0.7 : 1.1), -0.5, 0.5), Math.abs(e) > 0.6 ? Math.min(top, 6) : top);
  }
  /** Forwards, or backwards: then the brake is the gas. */
  private pedals(way: 1 | -1, v: number, steer: number, top: number): Controls { const push = v * way > top ? 0 : clamp((top - v * way) * 0.6, 0.3, 1); return { ...NO_INPUT, gas: way > 0 ? push : 0, brake: way < 0 ? push : 0, steer }; }
}
export const orderOf = (s: DerbyState) => s.cars.map((_, k) => k).sort((a, b) => (s.cars[b].out ?? 1e9) - (s.cars[a].out ?? 1e9) || a - b);
