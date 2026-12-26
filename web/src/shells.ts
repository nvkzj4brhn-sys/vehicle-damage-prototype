// What the page knows about tanks and their shells: numbers from the physics, in between two of its snapshots. No graphics here.
import type { Snapshot } from './worker.ts';

/** Places in the numbers of one tank, see `sim_tank` in physics/src/api.cpp. `height` and `bearing`: where the stabilizer keeps the gun pointed, rad from the horizon and from x. `way`: how far the left and the right track have run, m. */
export const T = { turret: 0, lift: 1, reload: 2, kind: 3, way: 4, broken: 6, dead: 8, what: 9, at: 10, height: 13, bearing: 14 } as const;
/** Numbers per shell in the air (place, velocity, kind) and per thing that shells have done (time, kind, place, way). */
export const SHELL = 7, SHOT = 8;
/** Kinds of the latter. A shell that bursts on the ground is a kind of its own, because it throws up earth. */
export const DID = { fired: 0, firedDart: 1, burst: 2, through: 3, bounced: 4, dust: 5, ammunition: 6, ground: 7, trackL: 8, trackR: 9, stopped: 10 } as const;
export const RELOAD = 3; // s
export const SHELLS = ['High explosive', 'Armor piercing'];

export interface Shot { t: number; kind: number; at: [number, number, number]; way: [number, number, number]; id: number }
export interface Flying { at: [number, number, number]; v: [number, number, number]; kind: number }

/** Everything that shells have done in this run, in order: the live view and the replay both draw from it, each up to its own moment. */
export class ShotLog {
  all: Shot[] = [];
  clear() { this.all = []; }
  add(list?: Float32Array | Float64Array) {
    if (list) for (let o = 0; o + SHOT <= list.length; o += SHOT) this.all.push({ t: list[o], kind: list[o + 1], at: [list[o + 2], list[o + 3], list[o + 4]], way: [list[o + 5], list[o + 6], list[o + 7]], id: this.all.length ? this.all.at(-1)!.id + 1 : 1 });
    if (this.all.length > 400) this.all.splice(0, this.all.length - 400);
  }
  /** After `from`, up to and with `to`. */
  between(from: number, to: number) { return this.all.filter(s => s.t > from && s.t <= to); }
}

/** What the last shell did, in words. */
export function lastShot(log: Shot[], t: number): string {
  let from = -1; for (let i = log.length - 1; i >= 0 && from < 0; i--) if (log[i].kind < 2 && log[i].t <= t) from = i;
  if (from < 0) return '';
  const did = new Set(log.slice(from + 1).filter(s => s.t <= t).map(s => s.kind)), track = did.has(DID.trackL) || did.has(DID.trackR);
  return did.has(DID.ammunition) ? 'Hit the ammunition' : track ? 'Broke a track' : did.has(DID.bounced) ? 'Bounced off the armor' : did.has(DID.stopped) ? 'Stopped by the armor' : did.has(DID.through) ? 'Went through' : did.has(DID.burst) ? 'Exploded on target' : did.has(DID.ground) ? 'Hit the ground' : did.has(DID.dust) ? 'Hit something solid' : '';
}

type Seen = Pick<Snapshot, 'tanks' | 'fire' | 'stats'>;
/** The tanks' numbers between two snapshots, `u` of the way. */
export function tanksAt(a: Seen | undefined, b: Seen, u: number): Snapshot['tanks'] {
  if (!a?.tanks || u >= 1) return b.tanks;
  return b.tanks?.map((to, i) => {
    const from = a.tanks![i]; if (!to || !from) return to;
    const out = to.slice(); for (const k of [T.way, T.way + 1]) if (Math.abs(to[k] - from[k]) < 500) out[k] = from[k] + (to[k] - from[k]) * u; // it starts again at 1000 m
    out[T.reload] = to[T.reload] > from[T.reload] ? to[T.reload] : from[T.reload] + (to[T.reload] - from[T.reload]) * u;
    for (const k of [T.height, T.bearing]) { const d = to[k] - from[k]; out[k] = from[k] + Math.atan2(Math.sin(d), Math.cos(d)) * u; }
    return out;
  });
}

/** Turns turret and gun toward a direction seen from the ground (rad: `way` from x, `up` over the horizon), as fast as they can and without shooting past it: what `Sim.gun` needs. */
export function follow(tank: ArrayLike<number>, at: { way: number; up: number }) {
  const side = Math.atan2(Math.sin(at.way - tank[T.bearing]), Math.cos(at.way - tank[T.bearing])), high = at.up - tank[T.height];
  const pace = (off: number, gain: number, brake: number, most: number) => Math.sign(off) * Math.min(1, gain * Math.abs(off) / most, Math.sqrt(2 * brake * Math.abs(off)) / most);
  return { turn: pace(side, 7, 2.5, 0.7), lift: pace(high, 7, 0.5, 0.16) };
}

/** What the gunner's sight magnifies, and how much it then shows from top to bottom, degrees. */
export const ZOOMS = [2, 4, 8, 16] as const;
export const sightAngle = (zoom: number) => 2 * Math.atan(Math.tan(24 * Math.PI / 360) * ZOOMS[0] / zoom) * 180 / Math.PI;
/** Speed and air drag of each shell, as in physics/src/tank.cpp. */
const FLIGHT = [[900, 1.4e-4], [1550, 5e-5]];
/** How far below the line of the barrel a shell is after so many metres, rad: where the marks for the range go in the gunner's sight. */
export function drop(kind: number, range: number) {
  let [v, drag] = FLIGHT[kind], x = 0, z = 0, fall = 0; const dt = 0.005;
  while (x < range) { fall += (9.81 - drag * v * fall) * dt; v -= drag * v * v * dt; x += v * dt; z += fall * dt; }
  return Math.atan2(z, range);
}

const along = (p: ArrayLike<number>, o: number, q: number[]) => { // how far ahead of a shell this place is on its way, in s, and how far beside it, m
  const v = Math.hypot(p[o + 3], p[o + 4], p[o + 5]) || 1, d = [0, 1, 2].map(k => q[k] - p[o + k]), t = (d[0] * p[o + 3] + d[1] * p[o + 4] + d[2] * p[o + 5]) / v;
  return { s: t / v, beside: Math.hypot(...d.map((x, k) => x - p[o + 3 + k] / v * t)) };
};
/** The shells in the air at the time `t` between two snapshots. One flies 9 m and more from one snapshot to the next, so it matters what it met in between. */
export function shellsAt(a: Seen | undefined, b: Seen, t: number, log: ShotLog): Flying[] {
  const out: Flying[] = [], ta = a?.stats.time ?? b.stats.time, tb = b.stats.time, met = log.between(ta - 1e-9, tb);
  const put = (p: ArrayLike<number>, o: number, dt: number) => out.push({ at: [p[o] + p[o + 3] * dt, p[o + 1] + p[o + 4] * dt, p[o + 2] + p[o + 5] * dt], v: [p[o + 3], p[o + 4], p[o + 5]], kind: p[o + 6] });
  const on = (p: ArrayLike<number>, o: number, dt: number) => met.filter(m => { const w = along(p, o, m.at); return w.beside < 1 && (dt > 0 ? w.s > -0.0005 && w.s < dt + 0.0005 : w.s < 0.0005 && w.s > dt - 0.004); });
  if (t >= tb || !a || a === b) { for (let o = 0; o + SHELL <= (b.fire?.length ?? 0); o += SHELL) put(b.fire!, o, 0); return out; }
  if (a.fire) for (let o = 0; o + SHELL <= a.fire.length; o += SHELL) if (!on(a.fire, o, tb - ta).some(m => m.t <= t)) put(a.fire, o, t - ta);
  if (b.fire) for (let o = 0; o + SHELL <= b.fire.length; o += SHELL) {
    const before = on(b.fire, o, ta - tb); // it was fired, or went through something, since the last snapshot
    if (before.length && Math.max(...before.map(m => m.t)) <= t) put(b.fire, o, t - tb);
  }
  return out;
}
