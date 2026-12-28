// Fire, and the fuel that others lose: every car that is hit hard enough leaks, whether the physics counts its fuel or not. How that fuel is lit, how the flames run along it, and how a car burns out. Simple rules with numbers from real fires,
// not a simulation of heat and gases. The physics only learns what comes of it: engine and tires fail, and the tank opens further.
import type { CarFile, Sim } from './sim.ts';
import { placeOfTank, tankOf } from './fuel.ts';

/** How easily fuel is lit: a share of what the rules below say. In reality about one in thirty badly hit cars burns. */
export const EASE = { never: 0, rarely: 0.09, sometimes: 1, always: 30 } as const; export type Ease = keyof typeof EASE;
/** Somebody whose car can burn. `car`: its place in the physics; `key`: changes when another car takes that place; `size`: L in its tank if the physics does not count them. */
export interface Fuelled { car: number; key: string; vehicle: string; file: CarFile }
export interface Blaze { car: number; at: number[]; age: number; v: number }
export interface Shown { car: number; strength: number; char: number; lit: number }

const FILM = 1e-3, EATS = 0.075, MOST = 150;     // m: how deep fuel lies; L/s that burn on a square meter; puddles at once
const RUNS = 3.2, REACH = 0.9;                   // m/s: how fast flames run along a trail; m from its edge that a puddle lights things
const GROWS = 11, CHARS = 24, FULL = 85, FADES = 30; // s until a car is all in flames, until its paint is gone, until there is little left to burn, and until it is out
const LINE = [2.4, 4.6];                         // m/s that a hit from any side has to change the speed of a car nobody drives here until a fuel line tears: at least, and how much later at most
const KINDLES = 7, HALL = 4.6;                   // s in the flames of others until a car that does not leak burns as well; m between the middles of two cars that touch
export const BODY = 5, POOL = 7;                 // numbers of a car and of a puddle in the list for the picture

interface Pool { id: number; x: number; y: number; z: number; litres: number; most: number; lit: number; warm: number; wet: number; from: string }
class State { key: string; hole = 0; left: number; lit = -1; heat = 0; char = 0; warm = 0; torn = -1; due = -1; popped = 0; order = 0; soaked = 0; flows = 0; counted = true; smoulders = 0; past: number[][] = []; jolt = 0; weak = 9; line = 0; slow = 1; constructor(key: string, left: number) { this.key = key; this.left = left; } }
/** Where the middle of the frame is, in the car's own axes: what the physics tells about its place is meant from there. */
const middles = new WeakMap<CarFile, number>(), middleOf = (f: CarFile) => { let m = middles.get(f); if (m === undefined) middles.set(f, m = [f.frame.front, f.frame.back].reduce((n, id) => n + f.nodes.find(q => q.id === id)!.pos[0] / 2, 0)); return m; };
export const wide = (litres: number) => 0.06 + Math.min(3, Math.sqrt(litres / 1000 / FILM / Math.PI));

export class Fire {
  ease: Ease = 'sometimes'; time = 0; private cars = new Map<number, State>(); private pools: Pool[] = []; private ids = 0; private seed: number; private owed = 0; private asked = new Set<string>(); private quiet = false;
  /** Whether a car at this height is in the water: that puts a fire out. */
  water: (z: number) => boolean = () => false;
  constructor(seed = 1) { this.seed = seed >>> 0 || 1; }
  private dice() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return (this.seed >>> 8) / 2 ** 24; }
  get burning() { return this.pools.some(p => p.lit >= 0) || [...this.cars.values()].some(c => c.lit >= 0); }
  of(car: number): State | undefined { return this.cars.get(car); }
  /** How many liters lie on the road. */
  get spilled() { return this.pools.reduce((n, p) => n + p.litres, 0); }

  /** Something hot at this place: a shell that bursts, sparks. Lights what is there with the chance `p`. */
  spark(x: number, y: number, z: number, reach: number, p = 1) {
    if (!EASE[this.ease] || this.dice() > p) return; for (const q of this.pools) if (q.lit < 0 && q.litres > 0 && Math.hypot(q.x - x, q.y - y) < reach + wide(q.litres) && Math.abs(q.z - z) < 3) q.lit = this.time;
  }
  /** A shell: it lights the fuel on the ground, and in a tank that it has torn. */
  blast(x: number, y: number, z: number) { this.spark(x, y, z, 3.5, 0.9); for (const [s, at] of this.places) if (s.hole > 0 && s.lit < 0 && Math.hypot(at[0] - x, at[1] - y) < 4 && this.dice() < 0.7) s.due = this.time + 0.2; }
  /** Sets a car on fire: for tests, for the fire brigade, and what a shell does to it. `heat`: how far it has caught already; from 0.25 on it does not go out by itself. `slow`: how many times longer than usual it takes until nothing is left. */
  light(car: number, heat = 0.12, slow = 1) { const s = this.cars.get(car); if (s && s.lit < 0 && s.char < 1 && EASE[this.ease]) { s.lit = this.time; s.heat = Math.max(s.heat, heat); s.slow = slow; } }
  /** Water or foam: `strong` 1 puts a car out in about four seconds. Says whether it hit any fire. */
  douse(x: number, y: number, reach: number, dt: number, strong = 1) {
    let hit = false;
    for (const p of this.pools) if (p.litres > 0 && Math.hypot(p.x - x, p.y - y) < reach + wide(p.litres) * 0.5) { if (p.lit >= 0) hit = true; p.litres -= p.most * dt * 0.8 * strong; if (p.litres <= 0) p.litres = 0; p.wet = Math.min(2.5, p.wet + dt * 1.5 * strong); if (p.wet > 1) { p.lit = -1; p.warm = 0; } }
    for (const s of this.cars.values()) if (s.lit >= 0 && Math.hypot(this.at(s)[0] - x, this.at(s)[1] - y) < reach + 1.6) { hit = true; s.heat -= dt * 0.25 * strong; s.soaked = 3; if (s.heat <= 0) this.out(s); }
    return hit;
  }
  /** Foam over everything around: what has run out is covered, and nothing there is lit again for `time` s. */
  foam(x: number, y: number, reach: number, time: number) { for (const [s, at] of this.places) if (s.lit < 0 && Math.hypot(at[0] - x, at[1] - y) < reach) { s.soaked = Math.max(s.soaked, time); s.due = -1; s.warm = 0; } for (const p of this.pools) if (p.lit < 0 && Math.hypot(p.x - x, p.y - y) < reach) p.litres = 0; }
  /** Cars that burn and will not go out by themselves: which, where, how long already, s, and how fast they still roll, m/s. */
  *blazes(): Generator<Blaze> { for (const [car, s] of this.cars) { const p = this.places.get(s), v = s.past.at(-1); if (s.lit >= 0 && s.heat > 0.24 && p) yield { car, at: [p[0], p[1], p[2]], age: this.time - s.lit, v: v ? Math.hypot(v[0], v[1]) : 0 }; } }
  /** The nearest thing that burns, at least `from` and at most `to` meters away. `was`: the one of last time, which it stays with as long as nothing else is much closer. */
  nearest(x: number, y: number, z: number, from: number, to: number, was?: number[]): number[] | undefined {
    let best: number[] | undefined, near = Infinity; const look = (p: number[], big: number) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < from || d > to || Math.abs(p[2] - z) > 12) return; const far = d - big - (was && Math.hypot(p[0] - was[0], p[1] - was[1]) < 3 ? 6 : 0); if (far < near) { near = far; best = p; } };
    for (const s of this.cars.values()) if (s.lit >= 0) look([this.at(s)[0], this.at(s)[1], this.at(s)[2] + 0.3], 2); for (const p of this.pools) if (p.lit >= 0 && p.litres > 0) look([p.x, p.y, p.z], 0); return best;
  }
  private places = new Map<State, number[]>(); private at(s: State) { return this.places.get(s) ?? [1e9, 1e9, 0]; }
  private out(s: State) { s.lit = -1; s.heat = 0; s.warm = 0; s.due = -1; s.torn = Math.max(s.torn, 0); }

  step(dt: number, sim: Sim, cars: () => Iterable<Fuelled>) {
    this.time += dt; this.owed += dt; if (this.owed < 0.05) return; const h = this.owed; this.owed = 0; const ease = EASE[this.ease]; if (!ease && !this.quiet) { this.cars.clear(); this.pools = []; } this.quiet = !ease; // switched off: whatever burnt is out, but tanks still leak
    const seen = new Set<number>(); this.places.clear();
    for (const c of cars()) {
      seen.add(c.car); let s = this.cars.get(c.car); const tank = tankOf(c.vehicle); if (!tank) continue;
      if (!s || s.key !== c.key) this.cars.set(c.car, s = new State(c.key, tank.electric ? 0 : tank.size * (0.35 + 0.4 * this.dice()))), s.weak = LINE[0] + LINE[1] * this.dice();
      const o = sim.of(c.car), v = Math.hypot(o.vx, o.vy), n = Math.hypot(o.hx, o.hy) || 1, fx = o.hx / n, fy = o.hy / n, { at } = placeOfTank(c.file), mid = middleOf(c.file), x = o.x + fx * (at[0] - mid) - fy * at[1], y = o.y + fy * (at[0] - mid) + fx * at[1];
      s.past.push([o.vx, o.vy]); if (s.past.length > 4) s.past.shift(); if (o.touched) s.jolt = Math.max(s.jolt, Math.hypot(o.vx - s.past[0][0], o.vy - s.past[0][1])); // m/s within 0.15 s: how hard it was hit
      const t = c.car >= sim.carCount && !o.touched && !o.broken && s.lit < 0 && !s.hole ? undefined : sim.tinder(c.car, s.counted ? 1 : 0.65), z = o.z; this.places.set(s, [o.x, o.y, z]); if (!t) { if (this.pools.some(p => p.lit >= 0)) this.warmed(s, x, y, z, h); continue; }
      const other = t.fuel < 0 && !tank.electric; if (other && !s.line && s.jolt > s.weak && (o.broken || s.jolt > 5.5)) s.line = 6e-5 + 1.8e-4 * this.dice() * Math.min(1, s.jolt / 12); if (s.line > s.hole) { if (!s.hole && !this.asked.has(c.key) && this.dice() < 0.12 * ease * (tank.fuel === 'Diesel' ? 0.25 : 1)) s.due = this.time + 1 + 5 * this.dice(); this.asked.add(c.key); s.hole = s.line; s.torn = this.time; }
      if (t.hole > s.hole && !tank.electric) { if (!s.hole && !this.asked.has(c.key)) { this.asked.add(c.key); s.torn = this.time; if (this.dice() < 0.38 * ease * (tank.fuel === 'Diesel' ? 0.25 : 1)) s.due = this.time + 0.4 + 2.6 * this.dice(); } s.hole = t.hole; } // metal that tears makes sparks
      // A battery burns by itself, some time after it was crushed. It smokes first.
      if (tank.electric && s.torn < 0 && s.jolt > 13 && o.broken > 0) { s.torn = this.time; if (this.dice() < 0.35 * ease * Math.min(1, (s.jolt - 13) / 9 + 0.25)) s.due = this.time + 5 + 9 * this.dice(); }
      s.smoulders = tank.electric && s.due >= 0 && s.lit < 0 ? 1 : 0;
      // What runs out. The physics counts it for a car that needs fuel; for others it is worked out here in the same way.
      let flows = 0; if (t.fuel >= 0) { flows = t.drips; s.left = tank.electric ? 0 : t.fuel; } else if (s.hole > 1e-6 && s.left > 0) { flows = Math.min(s.left / h, 1000 * 0.6 * s.hole * Math.sqrt(2 * 9.81 * 0.25 * Math.max(0.02, s.left / tank.size))); s.left -= flows * h; } s.flows = flows; s.counted = t.fuel >= 0; if (!ease) continue;
      if (this.water(z)) { if (s.lit >= 0) this.out(s); s.due = -1; continue; }
      if (flows > 1e-4) {
        this.spill(c.key, x, y, z, flows * h);
        if (s.lit < 0 && s.soaked <= 0) {
          const leak = Math.min(1, flows / 0.08), sparks = o.g > 2 && v > 3 ? 1.1 : o.g > 0.25 && v > 3 ? 0.09 : 0, hot = t.health > 0.02 && !other ? 0.004 + (t.heat > 115 ? 0.05 : 0) : 0;
          if (this.dice() < 1 - Math.exp(-(sparks + hot) * leak * ease * (tank.fuel === 'Diesel' ? 0.15 : 1) * h)) s.due = this.time;
        }
      }
      if (s.due >= 0 && this.time >= s.due && s.lit < 0) { s.due = -1; if (s.char < 1) { s.lit = this.time; s.heat = Math.max(s.heat, 0.08); } }
      this.warmed(s, x, y, z, h); if (s.lit >= 0) this.burn(s, c, sim, h, t.fuel >= 0, tank.electric, flows, x, y);
    }
    for (const [k] of this.cars) if (!seen.has(k)) this.cars.delete(k); // driven away, or taken off the road
    this.spread(h);
  }
  /** Flames beside a car: they light fuel at once, and after a while plastic and rubber too. */
  private warmed(s: State, x: number, y: number, z: number, h: number) {
    if (s.lit >= 0 || s.char >= 1) return; let near = 0; if (s.soaked > 0) { s.soaked -= h; return; }
    for (const p of this.pools) if (p.lit >= 0 && this.time - p.lit > 0.3 && Math.abs(p.z - z) < 2.5 && Math.hypot(p.x - x, p.y - y) < wide(p.most) + REACH) { near = 1; break; }
    if (near && s.flows > 1e-4) { s.lit = this.time; s.heat = Math.max(s.heat, 0.1); return; }
    const [mx, my] = this.at(s); if (!near) for (const [q, at] of this.places) if (q !== s && q.lit >= 0 && q.heat > 0.6 && this.strength(q) > 0.4 && Math.hypot(at[0] - mx, at[1] - my) < HALL && Math.abs(at[2] - z) < 2) near = 0.55;
    s.warm = near ? s.warm + near * h : Math.max(0, s.warm - h); if (s.warm > KINDLES) { s.lit = this.time; s.heat = 0.15; }
  }
  private strength(s: State) { if (s.lit < 0) return 0; const age = this.time - s.lit; return s.heat * Math.max(0.05, 1 - Math.max(0, age - FULL) / FADES); }
  private burn(s: State, c: Fuelled, sim: Sim, h: number, counted: boolean, electric: boolean, flows: number, x: number, y: number) {
    const age = this.time - s.lit, opens = s.heat > 0.3 ? 5e-4 * s.heat : 0; // the hole in the tank, which melts further open
    if (s.soaked > 0) s.soaked -= h; else if (flows > 1e-4 || s.heat > 0.24 || electric) s.heat = Math.min(1, s.heat + h / GROWS * (electric ? 1.5 : 1)); else { s.heat -= h / 5; if (s.heat <= 0) return this.out(s); } // a few drops burn away before anything else has caught
    s.char = Math.min(1, s.char + h * s.heat / CHARS / s.slow); if (age > FULL + FADES) { this.out(s); s.char = 1; if (counted && !electric) sim.drain(0, c.car); s.left = 0; return; } // nothing left that burns
    const { at } = placeOfTank(c.file), rear = at[0] < 0.4 ? [2, 3, 0, 1] : [0, 1, 2, 3]; let tires = 0; s.order ||= 1 + Math.floor(this.dice() * 4); // where the tank is, the tires go first
    rear.forEach((w, k) => { if (s.heat * 0.55 + s.char > 0.62 + k * 0.17 + ((k * 7 + s.order) % 4) * 0.02) tires |= 1 << w; });
    const engine = Math.min(1, Math.max(0, (s.char - 0.12) / 0.2)); if (tires || engine > 0) { sim.burn(c.car, engine, tires, counted && !electric ? opens : 0); s.popped = tires; }
    if (!counted && !electric) s.hole = Math.max(s.hole, opens); if (flows > 1e-4) for (const p of this.pools) if (p.lit < 0 && p.wet < 0.5 && Math.hypot(p.x - x, p.y - y) < wide(p.litres) + 0.5) p.lit = this.time;
  }
  private spill(from: string, x: number, y: number, z: number, litres: number) {
    let p: Pool | undefined; for (let i = this.pools.length - 1; i >= 0; i--) if (this.pools[i].from === from) { p = this.pools[i]; break; }
    if (!p || p.litres <= 0 || Math.hypot(p.x - x, p.y - y) > 0.45 + 0.5 * wide(p.litres)) { this.pools.push(p = { id: ++this.ids, x, y, z, litres: 0, most: 0, lit: -1, warm: 0, wet: 0, from }); if (this.pools.length > MOST) { const old = this.pools.findIndex(q => q.lit < 0); this.pools.splice(Math.max(0, old), 1); } }
    p.litres += litres; p.most = Math.max(p.most, p.litres); p.z = z;
  }
  private spread(h: number) {
    const lit = this.pools.filter(p => p.lit >= 0 && p.litres > 0);
    for (const p of this.pools) {
      if (p.wet > 0) p.wet -= h * 0.4; if (p.lit >= 0) p.litres -= h * EATS * Math.max(0.12, Math.PI * wide(p.litres) ** 2) * Math.min(1, (this.time - p.lit) / 1.5 + 0.1); else {
        p.litres *= 1 - h / 240; for (const q of lit) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d - wide(p.litres) - wide(q.litres) < 0.7) { p.warm += h * RUNS / Math.max(0.2, d); break; } } if (p.warm >= 1 && p.wet < 0.5) p.lit = this.time; // it runs along the trail
      }
    }
    this.pools = this.pools.filter(p => p.litres > (p.lit < 0 ? 0.0015 : 0));
  }
  /** What cars lose whose fuel the physics does not count, in L/s: traffic, police, and a car that stands around. The place of a car in the physics, then its loss, and so on. */
  leaks(): Float32Array | undefined { const all: number[] = []; for (const [car, s] of this.cars) if (!s.counted && s.flows > 1e-5) all.push(car, s.flows); return all.length ? Float32Array.from(all) : undefined; }
  /** For the picture: how many cars, then BODY numbers of each, then POOL of each burning puddle. Undefined while there is nothing to see. */
  pack(): Float32Array | undefined {
    const cars = [...this.cars].filter(([, s]) => s.lit >= 0 || s.char > 0 || s.smoulders), pools = this.pools.filter(p => p.lit >= 0); if (!cars.length && !pools.length) return;
    const out = new Float32Array(1 + cars.length * BODY + pools.length * POOL); let o = 1; out[0] = cars.length;
    for (const [car, s] of cars) { out.set([car, this.strength(s), s.char, s.lit < 0 ? -1 : this.time - s.lit, s.smoulders], o); o += BODY; }
    for (const p of pools) { out.set([p.id, p.x, p.y, p.z, wide(p.litres), Math.min(1, p.litres / p.most * 5) * Math.min(1, (this.time - p.lit) * 2.5 + 0.15), this.time - p.lit], o); o += POOL; }
    return out;
  }
}
/** The list of `pack` with everything in it that the second player's computer needs: few digits, and only the largest puddles. */
export function lean(l: Float32Array): number[] {
  const end = 1 + l[0] * BODY, pools: number[][] = []; for (let o = end; o + POOL <= l.length; o += POOL) pools.push([...l.subarray(o, o + POOL)]); if (pools.length > 30) pools.sort((a, b) => b[4] * b[5] - a[4] * a[5]).length = 30;
  return [...l.subarray(0, end), ...pools.flat()].map(v => Math.round(v * 100) / 100);
}
/** For the second player: their own car comes first. */
export function swapped(l?: Float32Array) { if (!l) return; const out = l.slice(); for (let i = 0; i < l[0]; i++) { const o = 1 + i * BODY; if (l[o] < 2) out[o] = 1 - l[o]; } return out; }
