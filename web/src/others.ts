// The engines of the other cars, as heard from where one looks from: which of them, how loud, from which side, and at which pitch. Nobody sends their engine speeds, and those that only glide
// along have none; so they are worked out here from how a car moves: its speed, the gears of its vehicle, and how hard it pulls. In the physics' z-up space, played by sound.ts.
import { shapeOf } from './fleet.ts';
import { isHeavy } from './garage/heavy.ts';
import { VEHICLES } from './vehicles.ts';

/** A car that may be heard. `red`: its brake lights are on. `off`: its engine does not run. */
export interface Motor { key: string; vehicle: string; x: number; y: number; z: number; hx: number; hy: number; red: boolean; off: boolean }
/** Where one listens, and which way right is. */
export interface Ear { x: number; y: number; z: number; rx: number; ry: number }
/** `near`: 0 out of hearing to 1 right here. `pan`: -1 left to 1 right. `pitch`: higher than it is while it comes closer, lower while it goes away. */
export interface Heard { key: string; vehicle: string; rpm: number; gas: number; near: number; pan: number; pitch: number }
/** So many at once: the rest would only be mud. */
export const AT_ONCE = 5;
const REACH = 85, FAR = 125, AIR = 343, FRESH = 0.12; // m: how far a car and a heavy one are heard; m/s; s that a car must have been watched before it is heard
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

interface Box { idle: number; red: number; up: number[]; back: number; pause: number } // up: turns of the engine per minute and m/s, in each gear
const boxes = new Map<string, Box>();
export function boxOf(vehicle: string): Box {
  let b = boxes.get(vehicle); if (b) return b; const v = VEHICLES.find(v => v.id === vehicle) ?? VEHICLES[0], per = 60 / (2 * Math.PI * shapeOf(v.id).radius) * v.gearbox.final;
  boxes.set(vehicle, b = { idle: v.engine.idle, red: v.engine.redline, up: v.gearbox.gear.map(g => g * per), back: v.gearbox.reverse * per, pause: v.gearbox.shiftTime }); return b;
}

/** The engine of one car: its gear and its speed follow from how the car moves. */
export class Guess {
  gear = -1; rpm = 0; gas = 0; private shift = 0;
  /** `v`: m/s ahead, `a`: m/s2. */
  step(vehicle: string, v: number, a: number, red: boolean, dt: number) {
    const b = boxOf(vehicle), top = b.up.length - 1, still = Math.abs(v) < 0.4 && a < 0.5, wish = red || still ? 0 : clamp(0.2 + 0.16 * a * Math.sign(v || 1) + (v / 70) ** 2, 0, 1), first = this.gear < 0;
    this.gas += (wish - this.gas) * (first ? 1 : 1 - Math.exp(-dt / 0.15)); this.shift = Math.max(0, this.shift - dt);
    const most = b.idle + (b.red - b.idle) * (0.36 + 0.56 * this.gas), at = (g: number) => Math.abs(v) * b.up[g]; // whoever presses harder shifts later
    if (first) { this.gear = 0; while (this.gear < top && at(this.gear) > most) this.gear++; }
    else if (!this.shift) { if (this.gear < top && at(this.gear) > most) { this.gear++; this.shift = b.pause; } else if (this.gear > 0 && at(this.gear) < most * 0.45 && at(this.gear - 1) < most * 0.92) { this.gear--; this.shift = b.pause; } }
    const rpm = Math.min(b.red, Math.max(b.idle * (1 + 0.7 * this.gas), v < -0.4 ? -v * b.back : at(this.gear))); this.rpm += (rpm - this.rpm) * (first ? 1 : 1 - Math.exp(-dt / 0.07));
    return { rpm: this.rpm, gas: this.shift > 0 ? this.gas * 0.3 : this.gas };
  }
}

interface Known { x: number; y: number; z: number; vx: number; vy: number; v: number; a: number; watched: number; seen: number; engine: Guess }
export class Others {
  private known = new Map<string, Known>(); private time = NaN; private ear?: { x: number; y: number; z: number; vx: number; vy: number }; private last: Heard[] = [];
  reset() { this.known.clear(); this.time = NaN; this.ear = undefined; this.last = []; }
  /** Once per picture. `t`: s of the run, which in slow motion goes slowly. `most`: how many are heard. */
  hear(cars: Iterable<Motor>, ear: Ear, t: number, most = AT_ONCE): Heard[] {
    const dt = t - this.time; if (dt === 0) return this.last; if (!(dt > 0 && dt < 0.7)) { this.reset(); this.time = t; this.ear = { ...ear, vx: 0, vy: 0 }; } this.time = t; const go = dt > 0 && dt < 0.7 ? dt : 0;
    const e = this.ear!, ease = 1 - Math.exp(-go / 0.12); if (go) { const vx = (ear.x - e.x) / go, vy = (ear.y - e.y) / go; if (Math.hypot(vx, vy) < 130) { e.vx += (vx - e.vx) * ease; e.vy += (vy - e.vy) * ease; } } e.x = ear.x; e.y = ear.y; e.z = ear.z; // another camera: it has not flown there
    const all: Heard[] = [];
    for (const c of cars) {
      const dx = c.x - ear.x, dy = c.y - ear.y, dz = c.z - ear.z, d = Math.hypot(dx, dy, dz), reach = isHeavy(c.vehicle) ? FAR : REACH; if (!(d < reach + 25)) continue;
      let k = this.known.get(c.key); const vx = k && go ? (c.x - k.x) / go : 0, vy = k && go ? (c.y - k.y) / go : 0;
      if (!k || Math.hypot(vx, vy) > 130) this.known.set(c.key, k = { x: c.x, y: c.y, z: c.z, vx: 0, vy: 0, v: 0, a: 0, watched: 0, seen: t, engine: new Guess() }); // new here, or put somewhere else
      else if (go) {
        if (!k.watched) { k.vx = vx; k.vy = vy; k.v = vx * c.hx + vy * c.hy; } const was = k.v; k.vx += (vx - k.vx) * ease; k.vy += (vy - k.vy) * ease; k.v += (vx * c.hx + vy * c.hy - k.v) * ease; k.a += ((k.v - was) / go - k.a) * (1 - Math.exp(-go / 0.2)); k.watched += go;
        k.x = c.x; k.y = c.y; k.z = c.z;
      }
      k.seen = t; if (k.watched <= 0) continue; const { rpm, gas } = k.engine.step(c.vehicle, k.v, k.a, c.red, go); if (c.off || d >= reach || k.watched < FRESH) continue;
      const nx = dx / (d || 1), ny = dy / (d || 1), pitch = clamp((AIR + e.vx * nx + e.vy * ny) / Math.max(120, AIR + k.vx * nx + k.vy * ny), 0.6, 1.7);
      all.push({ key: c.key, vehicle: c.vehicle, rpm, gas, near: Math.min(1, (reach - d) / (reach * 0.4)) / (1 + (d / (isHeavy(c.vehicle) ? 9 : 6.5)) ** 1.5), pan: clamp((nx * ear.rx + ny * ear.ry) * Math.min(1, d / 4), -1, 1) * 0.85, pitch });
    }
    for (const [key, k] of this.known) if (k.seen !== t) this.known.delete(key);
    const before = new Set(this.last.map(h => h.key)), rank = (h: Heard) => h.near * (0.5 + h.gas) * (before.has(h.key) ? 1.3 : 1); // those already heard stay, rather than two taking turns
    return this.last = all.sort((a, b) => rank(b) - rank(a)).slice(0, most);
  }
}
