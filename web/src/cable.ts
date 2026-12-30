// The cable with its winch: what it can be hooked to, and where. The physics is in physics/src/rope.cpp.
import { TOWER } from './garage/body.ts';
import type { CarFile, Sim } from './sim.ts';
import { vehicleOf } from './vehicles.ts';

/** How far the cable reaches when it is hooked on, m. */
export const REACH = 40;
/** What lies first on a line. what: 0 nothing, 1 ground, 2 wall, 3 pole, 4 something loose, 5 a car, 6 a tree. `node` and `part`: of that car. */
export interface Hit { what: number; index: number; car: number; part: number; at: number[]; node: number }
/** What the driver points at, how far it is from the car, and whether the cable reaches it. */
export interface Seen { at: number[]; name: string; far: number; ok: boolean }
/** One driver's cable, as the page needs it. `a` at the winch, `b` at what it holds. N, m. `snapped`: s of the run, or -1. */
export interface Cable { held: boolean; snapped: number; a: number[]; b: number[]; length: number; pull: number; stalled: boolean; strength: number; name: string; seen?: Seen; says?: string; told: number }
/** What a driver does with it. A line starts at the eye and ends far behind what is meant. */
export type CableMove = { does: 'look' | 'hook'; from: number[]; to: number[] } | { does: 'nearest' | 'drop' | 'blind' } | { does: 'reel'; way: number };

/** The tow eyes: nodes low on the frame, at the front and at the back. */
export function eyesOf(car: CarFile): { front: number[]; rear: number[] } {
  const all = car.nodes.map((n, i) => ({ i, p: n.pos, part: n.part })).filter(n => n.part === 'body'), xs = all.map(n => n.p[0]), at = (front: boolean) => {
    const end = front ? Math.max(...xs) : Math.min(...xs), near = all.filter(n => Math.abs(n.p[0] - end) < 0.45), low = Math.min(...near.map(n => n.p[2])), on = near.filter(n => n.p[2] < low + 0.35), mid = on.filter(n => Math.abs(n.p[1]) < 0.65);
    return (mid.length > 2 ? mid : on).map(n => n.i);
  };
  return { front: at(true), rear: at(false) };
}
const booms = new WeakMap<CarFile, [number, number][][]>(), BAR = 0.6;
/** The end of a tow truck's boom, and the bar below it that carries the other car's wheels, both hung on the frame: shares of its nodes that add up to that place, some of them below zero. */
export function boomOf(car: CarFile): [number, number][][] | undefined {
  if (car.name !== 'towtruck') return; let out = booms.get(car); if (out) return out;
  const on = car.nodes.map((n, i) => ({ i, p: n.pos, m: n.mass, part: n.part })).filter(n => n.part === 'body' && n.p[0] < -0.95 && n.p[0] > -2.5 && Math.abs(n.p[1]) < 0.95), row = (n: { p: number[] }) => [1, ...n.p];
  // The smallest shares that do it, by weight: w = m A'(A m A')^-1 want.
  const to = (z: number): [number, number][] => { const want = [1, TOWER.tip[0], 0, z], M = want.map((v, r) => [...want.map((_, c) => on.reduce((s, n) => s + n.m * row(n)[r] * row(n)[c], 0)), v]); for (let k = 0; k < 4; k++) { const p = M.slice(k).reduce((b, q) => (Math.abs(q[k]) > Math.abs(b[k]) ? q : b)); M.splice(M.indexOf(p), 1); M.splice(k, 0, p); for (let r = 0; r < 4; r++) if (r !== k) { const f = M[r][k] / p[k]; M[r] = M[r].map((v, c) => v - f * p[c]); } }
    const x = M.map((q, k) => q[4] / q[k]); return on.map(n => [n.i, n.m * row(n).reduce((s, v, k) => s + v * x[k], 0)]); };
  booms.set(car, out = [to(TOWER.tip[1]), to(BAR)]); return out;
}
/** The nodes that hold the hook where somebody has hit a car, and what to call that place. */
export function anchorOf(car: CarFile, hit: Hit): { on: [number, number][]; name: string } {
  const kind = vehicleOf(car.name)?.name ?? 'Car', part = hit.part > 0 ? car.parts[hit.part - 1] : undefined, even = (l: number[]): [number, number][] => l.map(i => [i, 1 / l.length]), eyes = eyesOf(car);
  const x = car.nodes[hit.node].pos[0], xs = car.nodes.filter(n => n.part === 'body').map(n => n.pos[0]), front = Math.max(...xs), back = Math.min(...xs), bumper = !!part && /bumper/i.test(part.id + part.label);
  if (!part || bumper || part.hull) {
    if (x > front - 0.9 && !part?.hull) return { on: even(eyes.front), name: `${kind}, front tow eye` }; if (x < back + 0.9 && !part?.hull) return { on: even(eyes.rear), name: `${kind}, rear tow eye` };
  }
  // Onto the metal right there: a door or a lid may come off, the body holds.
  const own = part ? part.id : 'body', p = car.nodes[hit.node].pos, near = car.nodes.map((n, i) => ({ i, own: n.part === own, d: Math.hypot(...n.pos.map((v, k) => v - p[k])) })).filter(n => n.own).sort((a, b) => a.d - b.d).slice(0, part && !part.hull ? 6 : 10).filter(n => n.d < 0.75);
  return { on: even(near.length ? near.map(n => n.i) : [hit.node]), name: `${kind}, ${part ? part.label.toLowerCase() : 'body'}` };
}

/** Everything the drivers do with their cables. */
export class Cables {
  private sim: Sim; private names: string[] = ['', '']; private seen: (Seen | undefined)[] = []; private says: (string | undefined)[] = []; private told = [0, 0]; private to = [-1, -1]; private driven: number;
  /** `driven`: how many cars at the front of the list have a driver. */
  constructor(sim: Sim, driven: number) { this.sim = sim; this.driven = driven; }
  move(who: number, m: CableMove) {
    if (m.does === 'look') { const h = this.sim.trace(m.from, m.to, who); this.seen[who] = h.what ? this.about(who, h) : undefined; }
    else if (m.does === 'blind') this.seen[who] = undefined;
    else if (m.does === 'reel') this.sim.reel(who, m.way);
    else if (m.does === 'drop') this.drop(who);
    else { const h = m.does === 'hook' ? this.sim.trace(m.from, m.to, who) : this.nearest(who); if (h?.what) this.hook(who, h); else this.tell(who, m.does === 'hook' ? 'There is nothing to hold on to.' : `There is nothing within ${REACH / 2} m. Point at something.`); }
  }
  private tell(who: number, text: string) { this.says[who] = text; this.told[who]++; }
  private nameOf(h: Hit) { return h.what === 5 ? anchorOf(this.sim.fileOf(h.car), h).name : h.what === 4 ? this.sim.thing(h.index) : ['', 'Ground anchor', 'Wall', 'Pole', '', '', 'Tree'][h.what]; }
  private about(who: number, h: Hit): Seen { const c = this.sim.of(who), far = Math.hypot(h.at[0] - c.x, h.at[1] - c.y); return { at: h.at, name: this.nameOf(h), far, ok: far < REACH }; }
  /** Looks around at the height of the bumpers: other cars first, then loose things, then whatever stands there. */
  nearest(who: number): Hit | undefined {
    const c = this.sim.of(who), z = this.sim.heightOf(who); let best: Hit | undefined, least = Infinity;
    for (let i = 0; i < 420; i++) for (const tilt of i % 5 ? [0] : [-0.08, 0, 0.08]) { // a pole is thin
      const a = i / 420 * 2 * Math.PI, far = REACH / 2, h = this.sim.trace([c.x, c.y, z], [c.x + Math.cos(a) * far, c.y + Math.sin(a) * far, z + tilt * far], who); if (!h.what) continue;
      const d = Math.hypot(h.at[0] - c.x, h.at[1] - c.y) + (h.what === 5 ? 0 : h.what === 4 ? 6 : h.what === 1 ? 40 : 12); if (d < least) { least = d; best = h; }
    }
    if (best?.what === 5) { // of a car, the tow eye at this end
      const o = this.sim.of(best.car), eyes = eyesOf(this.sim.fileOf(best.car)); best.part = 0; best.node = ((c.x - o.x) * o.hx + (c.y - o.y) * o.hy > 0 ? eyes.front : eyes.rear)[0];
    }
    return best;
  }
  hook(who: number, h: Hit) {
    const { sim } = this, c = sim.of(who), far = Math.hypot(h.at[0] - c.x, h.at[1] - c.y); if (far > REACH) return this.tell(who, `Too far: the cable reaches ${REACH} m.`);
    this.drop(who); const eyes = eyesOf(sim.fileOf(who)), ahead = (h.at[0] - c.x) * c.hx + (h.at[1] - c.y) * c.hy > 0 || sim.tows(who); // the rear is taken while a trailer hangs there
    const boom = ahead ? undefined : boomOf(sim.fileOf(who)); sim.rope(who, boom?.[0] ?? (ahead ? eyes.front : eyes.rear), h.what === 5 ? { car: h.car, on: anchorOf(sim.fileOf(h.car), h).on } : { piece: h.what === 4 ? h.index : -1, at: h.at }, boom?.[1]);
    this.names[who] = this.nameOf(h); this.seen[who] = undefined; this.to[who] = h.what === 5 ? h.car : -1; if (this.free(this.to[who])) sim.leave(this.to[who], true);
  }
  /** A car nobody drives from now on: its handbrake is off while it hangs on the cable. */
  private free(car: number) { return car >= this.driven; }
  /** The car somebody's cable holds, or -1. */
  holds(who: number) { return this.sim.ropeOf(who).held ? this.to[who] : -1; }
  drop(who: number) { this.sim.unrope(who); this.loose(who); }
  private loose(who: number) { const car = this.to[who]; this.to[who] = -1; if (this.free(car) && !this.to.includes(car)) this.sim.leave(car, false); }
  /** Undefined while there is nothing to show. */
  state(who: number): Cable | undefined {
    const s = this.sim.ropeOf(who); if (!s.held && this.to[who] >= 0) this.loose(who);
    if (!s.held && s.snapped < 0 && !this.seen[who] && !this.told[who]) return; return { ...s, name: this.names[who], seen: this.seen[who], says: this.says[who], told: this.told[who] };
  }
}
