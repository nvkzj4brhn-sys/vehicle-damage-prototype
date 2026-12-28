// The clock on the trails of the off-road map: it starts at the first line, stops at the last one, and remembers the best of every vehicle.
import { TRIALS, type Trial } from './offroad.ts';

/** `time`: seconds from line to line, if it got there. `high`: how far up a climb it came, m. */
export interface Best { time?: number; high?: number }
export interface Run { trail: Trial; began: number; at: number; part: number; high: number; foot: number; state: 'on' | 'done' | 'over'; time: number; record?: 'time' | 'high' }

/** What a repair on the long road costs, s. */
export const COST = 10;
const lengths = new Map<Trial, number[]>();
/** How far along its way each corner is. */
const marks = (t: Trial) => { let l = lengths.get(t); if (!l) { l = [0]; for (let i = 1; i < t.way.length; i++) l.push(l[i - 1] + Math.hypot(t.way[i][0] - t.way[i - 1][0], t.way[i][1] - t.way[i - 1][1])); lengths.set(t, l); } return l; };
/** Where a place is on a trail: metres from its start line, less than 0 before it, and metres beside the way. Looks only near `from`, if that is given. */
export function along(t: Trial, x: number, y: number, from?: number): { s: number; off: number } {
  const l = marks(t), out = { s: 0, off: 1e9 }, n = t.way.length;
  for (let i = 0; i + 1 < n; i++) {
    if (from !== undefined && (l[i] > from + 25 || l[i + 1] < from - 25)) continue;
    const [ax, ay] = t.way[i], long = l[i + 1] - l[i], ex = (t.way[i + 1][0] - ax) / long, ey = (t.way[i + 1][1] - ay) / long, raw = (x - ax) * ex + (y - ay) * ey, s = Math.max(i ? 0 : -30, Math.min(i === n - 2 ? long + 30 : long, raw)), off = Math.hypot(x - ax - s * ex, y - ay - s * ey);
    if (off < out.off) { out.off = off; out.s = l[i] + s; }
  }
  return out;
}

export class Trails {
  run?: Run; bests: Record<string, Best> = {}; private was = new Map<Trial, number>();
  /** After a repair or a jump to another place. */
  reset() { this.run = undefined; this.was.clear(); }
  /** Put back onto the long road: the clock goes on, and that costs `COST` seconds. `began` is before the new drive's start. */
  resume(x: number, y: number) { const r = this.run; if (!r || r.trail.kind !== 'road' || r.state === 'done') return this.reset(); this.was.clear(); r.state = 'on'; r.began = -(r.time += COST); r.at = Math.max(0, along(r.trail, x, y).s); }
  static key = (vehicle: string, t: Trial) => `${vehicle} ${t.id}`;
  best(vehicle: string, t: Trial): Best { return this.bests[Trails.key(vehicle, t)] ?? {}; }
  /** The trail that a place belongs to, and that Repair goes back to the start of. */
  near(x: number, y: number): Trial | undefined { if (this.run && along(this.run.trail, x, y).off < this.run.trail.wide / 2 + 40) return this.run.trail; return Trails.on(x, y); }
  /** The trail that a place lies on. */
  static on(x: number, y: number): Trial | undefined { return TRIALS.find(t => { const { s, off } = along(t, x, y); return off < t.wide / 2 + 2 && s > -12; }); }
  /** Where the front of the car is now. True once a run has ended with something new to remember. */
  update(x: number, y: number, z: number, time: number, vehicle: string): boolean {
    for (const t of TRIALS) { // over a start line?
      if (Math.hypot(t.way[0][0] - x, t.way[0][1] - y) > t.wide / 2 + 14) { this.was.delete(t); continue; }
      const { s, off } = along(t, x, y, 0), was = this.was.get(t); this.was.set(t, s);
      if (was !== undefined && was < 0 && s >= 0 && s < 5 && off < t.wide / 2 + 2) { this.run = { trail: t, began: time, at: 0, part: 0, high: 0, foot: z, state: 'on', time: 0 }; return false; }
    }
    const r = this.run; if (!r || r.state !== 'on') return false;
    const t = r.trail, l = marks(t), long = l[l.length - 1], { s, off } = along(t, x, y, r.at); r.at = Math.max(0, Math.min(long, s)); r.time = time - r.began; r.part = Math.max(r.part, r.at / long); r.high = Math.max(r.high, z - r.foot);
    if (s >= long) r.state = 'done'; else if (off > t.wide / 2 + 14 || s < -4) r.state = 'over'; else return false;
    const key = Trails.key(vehicle, t), best = this.bests[key] ?? {}; r.record = undefined;
    if (r.state === 'done' && (best.time === undefined || r.time < best.time)) r.record = 'time'; else if (t.climb && r.high > (best.high ?? 1) + 0.05 && best.time === undefined) r.record = 'high';
    if (!r.record) return false;
    this.bests[key] = { time: r.state === 'done' ? r.time : best.time, high: t.climb ? Math.max(best.high ?? 0, r.high) : undefined }; return true;
  }
  /** What was stored, as far as it makes sense. */
  restore(data: unknown) { if (!data || typeof data !== 'object') return; for (const [k, v] of Object.entries(data as Record<string, Best>)) { const time = typeof v?.time === 'number' && v.time > 0 ? v.time : undefined, high = typeof v?.high === 'number' && v.high > 0 ? v.high : undefined; if (time || high) this.bests[k] = { time, high }; } }
}
