// The police chase as a game of its own: running from the police with a wanted level that rises, or being the police and stopping one runaway after another.
// The driving of all police cars is in police.ts, and so is that of whoever runs away. Here are the rules, the points, spike strips and road blocks on demand, and what the page is told.
import type { PairState } from './pairchase.ts';
import type { CrushState } from './crush.ts';
import { kindOf, KINDS, SLOT_KINDS } from './fleet.ts';
import type { Police } from './police.ts';
import type { Upgrades } from './upgrades.ts';
import type { Sim } from './sim.ts';
import type { Driver, Thing, Traffic } from './traffic.ts';

/** What a police car has that others of its kind do not. A little lower, stiffer and wider: on its sport tires the tall SUV would tip over in every swerve. The crash bar is for pushing. */
export const PATROL_KIT: Upgrades = { engine: 'turbo', gearbox: 'quick', tires: 'sport', discs: 'sport', height: -20, spring: 120, spacers: 30, guard: 'push' };
export type Role = 'run' | 'police' | 'crash';
/** `hard`: 0 to 2. `help`: how many police cars drive along when one is the police. `count`: how many runaways. */
export interface PursuitSetup { role: Role; hard: number; help: number; count: number; /** A crash challenge instead of a chase, see crush.ts. */ crush?: string }
/** A spike strip across a part of the road: its middle, the way it lies, and half its length. */
export interface Strip { x: number; y: number; z: number; ux: number; uy: number; half: number; age: number }
export interface PursuitState {
  role: Role; phase: 'count' | 'run' | 'pause' | 'over'; time: number; score: number; /** Seconds until it begins. */ count: number;
  /** While running: how long, police cars ruined, and how it ended. */ ruined: number; end?: 'busted' | 'away' | 'done';
  /** As the police: how many have been stopped, how many got away, of how many. */ caught: number; lost: number; of: number;
  /** The one who runs away: its vehicle, where it is, how far, how much is left of its strength, whether its tires are flat, and s until it is out of sight for good. */
  who?: { vehicle: string; x: number; y: number; far: number; hold: number; flat: boolean; left?: number };
  /** s until a road block or a spike strip can be called again. */ block: number; spike: number; strips: number[]; crush?: CrushState; pair?: PairState; news?: { n: number; text: string; good: boolean };
}
/** What another police car costs, after the first one was wrecked. */
export const NEW_CAR = 300;
export const WAIT = { block: 25, spike: 18 }, REACH = 460, GONE = 12, HOLD = 2.6;
/** What each level of difficulty means: how much sooner the next level comes, how many cars at once, and how well a runaway drives. */
export const HARD = [{ heat: 1.25, most: [1, 2, 2, 3, 3, 4], nerve: 0.86, dodge: 0.2 }, { heat: 0.9, most: [1, 2, 3, 4, 5, 5], nerve: 0.97, dodge: 0.45 }, { heat: 0.6, most: [2, 3, 4, 5, 6, 6], nerve: 1.08, dodge: 0.7 }];
const RUNAWAYS = ['hatch', 'sedan', 'suv', 'sports', 'pickup', 'rally', 'muscle', 'van'];

export class Pursuit {
  readonly setup: PursuitSetup; readonly state: PursuitState; private traffic: Traffic; private police: Police; private pause = 4; private news = 0; private still = 0; private unseen = 0; private wrecks = new Set<number>(); private shot = 0; private strips: Strip[] = []; private last?: { x: number; y: number }[]; private age = 0; private next = 14;
  /** `was`: how far it had come, when the player goes on in another police car. */
  constructor(setup: PursuitSetup, traffic: Traffic, was?: PursuitState) {
    this.setup = setup; this.traffic = traffic; this.police = traffic.police; const h = HARD[setup.hard] ?? HARD[1]; this.state = { role: setup.role, phase: 'count', time: 0, score: 0, count: 4, ruined: 0, caught: 0, lost: 0, of: setup.count, block: 0, spike: 0, strips: [] };
    if (was && was.role === 'police' && was.phase !== 'over') Object.assign(this.state, was, { phase: was.phase === 'count' ? 'count' : 'pause', count: was.phase === 'count' ? 4 : 0, score: Math.max(0, was.score - (was.phase === 'count' ? 0 : NEW_CAR)), who: undefined, strips: [], news: undefined });
    this.police.fierce = setup.role === 'run' ? { heat: h.heat, most: h.most, blocks: setup.hard > 1 ? 2 : 3, known: false } : { heat: 1, most: Array(6).fill(setup.help), blocks: 9, known: true }; this.police.partner = setup.role === 'police';
  }
  end() { this.police.fierce = undefined; this.police.partner = false; const c = this.police.prey; if (c) this.police.letGo(); this.traffic.guests = []; }
  private say(text: string, good = true) { this.state.news = { n: ++this.news, text, good }; }
  /** The runaway as the police and the traffic see it: like an opponent in a race. */
  private guest(sim: Sim): Thing[] { const c = this.police.prey; if (!c) return []; let [vx, vy] = [c.hx * c.v, c.hy * c.v]; if (c.slot >= 0) { const w = sim.where(c.slot); vx = w.vx; vy = w.vy; } return [{ x: c.px, y: c.py, z: c.pz, vx, vy, hx: c.hx, hy: c.hy, shape: c.type.shape, player: true, racing: true, slot: c.slot, id: 1, car: c }]; }

  step(dt: number, sim: Sim) {
    const s = this.state, me = sim.of(0), v = Math.hypot(me.vx, me.vy); this.traffic.guests = this.guest(sim); this.roll(dt, sim); s.block = Math.max(0, s.block - dt); s.spike = Math.max(0, s.spike - dt);
    if (s.phase === 'over') return; if (s.phase !== 'count') s.time += dt; if (s.phase === 'count') { if ((s.count -= dt) > 0) return; s.count = 0; s.phase = 'run'; if (s.role === 'run') { this.police.arrive('You are wanted'); this.say('Get away from the police', true); } else this.send(); return; }
    if (s.role === 'run') this.running(dt, v); else this.hunting(dt, sim, v);
  }
  private running(dt: number, v: number) {
    const s = this.state, p = this.police; if (p.state === 'busted') { s.phase = 'over'; s.end = 'busted'; return; } if (p.state === 'away') { s.phase = 'over'; s.end = 'away'; s.score += 500 * Math.max(1, this.shot); return; } if (p.state === 'calm') { if ((this.pause -= dt) < 0) { this.pause = 3; p.arrive('You are wanted'); } return; }
    this.shot = Math.max(this.shot, p.level); if (v > 4) s.score += dt * 10 * p.level; for (const c of this.traffic.cars) if (c.cop && c.wreck && c.cop.job !== 'patrol' && !this.wrecks.has(c.id)) { this.wrecks.add(c.id); s.ruined++; s.score += 250; this.say('One police car less: 250 points'); }
    if (p.level >= 3 && p.state === 'chase' && (this.next -= dt) < 0) { this.next = [30, 22, 15][this.setup.hard] ?? 22; if (this.lay()) this.say('Spike strip ahead', false); else this.next = 4; }
  }
  private send() {
    const s = this.state, n = s.caught + s.lost, d = this.traffic.dice(), good = RUNAWAYS.filter(v => SLOT_KINDS.includes(KINDS.indexOf(v))), from = Math.min(good.length - 1, Math.floor((n + this.setup.hard) / 2)), vehicle = good[Math.min(good.length - 1, Math.floor(d * 3) + from)] ?? 'sedan', h = HARD[this.setup.hard] ?? HARD[1];
    if (!this.police.flee(KINDS.indexOf(vehicle), h.nerve + 0.015 * n, h.dodge)) { this.pause = 1; s.phase = 'pause'; return; } s.phase = 'run'; this.still = this.unseen = 0; this.say(`Stop the ${kindOf(KINDS.indexOf(vehicle)).car.name === 'suv' ? 'SUV' : vehicle === 'hatch' ? 'hatchback' : vehicle === 'sports' ? 'sports car' : vehicle === 'rally' ? 'rally car' : vehicle}`, true);
  }
  private hunting(dt: number, sim: Sim, v: number) {
    const s = this.state, p = this.police, c = p.prey; if (!c) { s.who = undefined; if ((this.pause -= dt) < 0) this.send(); return; }
    const me = sim.of(0), far = Math.hypot(c.px - me.x, c.py - me.y), speed = Math.abs(c.v), broken = c.wreck, close = far < 11 || this.traffic.cars.some(o => o.cop?.job === 'chase' && !o.wreck && Math.hypot(o.px - c.px, o.py - c.py) < 9) && far < 60;
    this.still = speed < 1.6 && close && (v < 6 || broken) ? this.still + dt : Math.max(0, this.still - dt * 1.5); this.unseen = far > REACH ? this.unseen + dt : Math.max(0, this.unseen - 2 * dt);
    s.who = { vehicle: KINDS[c.kind], x: c.px, y: c.py, far, hold: Math.max(0, 1 - this.still / HOLD), flat: !!c.prey!.flat, left: this.unseen > 0 ? GONE - this.unseen : undefined };
    if (this.setup.help && !p.chasing && p.preyFor > 0.5 && far < 400) p.hunt('In pursuit', 1);
    if (this.still > HOLD) { s.caught++; const quick = Math.max(0, Math.round((90 - p.preyFor) * 5)); s.score += 1000 + quick; this.say(`Stopped. 1,000 points${quick ? ` and ${quick} for being quick` : ''}`); return this.over(); }
    if (this.unseen > GONE) { s.lost++; this.say('It got away', false); return this.over(); }
  }
  private over() { const s = this.state; this.police.letGo(); s.who = undefined; if (s.caught + s.lost >= s.of) { s.phase = 'over'; s.end = 'done'; } else { s.phase = 'pause'; this.pause = 5; } }
  /** The player calls for something ahead of the runaway. Why not, or nothing. */
  call(what: 'block' | 'spike'): string | undefined {
    const s = this.state, c = this.police.prey; if (s.role !== 'police' || s.phase !== 'run' || !c) return 'Nobody to stop at the moment'; if (s[what] > 0) return `${what === 'block' ? 'The next road block' : 'The next spike strip'} in ${Math.ceil(s[what])} s`;
    if (!(what === 'block' ? this.police.order() : this.lay())) return 'No good place ahead of it. Try again in a moment'; s[what] = WAIT[what]; this.say(what === 'block' ? 'Road block ahead of it' : 'Spike strip ahead of it');
  }
  private lay() { const at = this.police.ahead(); if (!at) return false; this.strips.push({ ...at, age: 0 }); const c = this.police.prey?.prey; if (c && this.traffic.dice() < c.dodges) this.police.hazards.push({ x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, hx: at.ux, hy: at.uy, shape: { nose: at.half, tail: at.half, side: 0.3, front: 0, rear: 0, track: 1, radius: 0.3, rings: [-0.75, -0.25, 0.25, 0.75].map(k => k * at.half) }, id: -900 - this.strips.length }); if (this.strips.length > 4) this.strips.shift(); return true; }
  /** Wheels that go over a strip lose their air. */
  private roll(dt: number, sim: Sim) {
    this.age += dt; const s = this.state; for (const q of this.strips) q.age += dt; this.strips = this.strips.filter(q => q.age < 70); s.strips = this.strips.flatMap(q => [q.x, q.y, q.z, q.ux, q.uy, q.half]); if (!this.strips.length) { this.last = undefined; return; }
    const on = (x: number, y: number, z: number, step: number) => this.strips.some(q => { const dx = x - q.x, dy = y - q.y; return Math.abs(dx * q.ux + dy * q.uy) < q.half && Math.abs(dy * q.ux - dx * q.uy) < 0.2 + step && Math.abs(z - q.z) < 2; });
    const me = sim.of(0), wheels = sim.contacts(0), step = Math.hypot(me.vx, me.vy) * dt * 0.6; wheels.forEach((w, k) => { if (on(w[0], w[1], w[2], step) && !(this.flat & 1 << k)) { this.flat |= 1 << k; sim.puncture(k); } });
    const c = this.police.prey; if (c?.prey && !c.prey.flat) { const { front, rear, track } = c.type.shape; if ([[front, track], [front, -track], [rear, track], [rear, -track]].some(([a, b]) => on(c.px + c.hx * a - c.hy * b, c.py + c.hy * a + c.hx * b, c.pz, Math.abs(c.v) * dt * 0.6))) { c.prey.flat = true; this.say('It went over the spikes: flat tires'); } }
  }
  private flat = 0;
  /** The player's car has been repaired or set down anew: its tires are whole. */
  mended() { this.flat = 0; }
}
/** Which vehicles can run away here. */
export const canRun = (c: Driver) => RUNAWAYS.includes(KINDS[c.kind]);
