// The race track: where it runs, its barriers and buildings, and the clock for the laps. No graphics here, so it can be tested on its own.
import type { Building, Road, RoadPlan } from './land.ts';

/** Corners in driving order, clockwise: x, y and the radius they are rounded with, m. */
const CORNERS = [[-600, 300, 60], [430, 300, 50], [400, 110, 45], [640, 20, 60], [570, -230, 26], [330, -60, 55], [190, -270, 85], [-60, -220, 60], [-150, -340, 55], [-440, -310, 80], [-370, -40, 70], [-600, 60, 50]];
/** Half the width of the asphalt, m, and how far away the trees stay. */
export const TRACK_HALF = 6, CLEAR = 24;
const STEP = 12, LINE_X = -60; // the start line lies on the long straight
/** `rise`: how much higher its far end is drawn. `mark`: 150, 100 or 50 m to go to a corner. */
export interface Wall extends Building { kind: 'block' | 'pits' | 'stand' | 'strip'; mark?: number; pit?: boolean; rise?: number }

const wrap = (i: number, n: number) => ((i % n) + n) % n;
function resample(p: number[][], step: number) {
  const c = [...p, p[0]], at = [0]; for (let i = 1; i < c.length; i++) at.push(at[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
  const L = at[at.length - 1], m = Math.round(L / step), r: number[][] = []; let i = 0;
  for (let k = 0; k < m; k++) { const s = L * k / m; while (at[i + 1] < s) i++; const u = (s - at[i]) / (at[i + 1] - at[i] || 1); r.push([c[i][0] + (c[i + 1][0] - c[i][0]) * u, c[i][1] + (c[i + 1][1] - c[i][1]) * u]); }
  return r;
}
/** The middle of the track: straights and arcs, blended so that the steering never has to jump. It starts and ends at the start line. */
function middle(): number[][] {
  const n = CORNERS.length, out: number[][] = [];
  CORNERS.forEach(([x, y, r], i) => {
    const a = CORNERS[wrap(i - 1, n)], c = CORNERS[wrap(i + 1, n)], la = Math.hypot(a[0] - x, a[1] - y), lc = Math.hypot(c[0] - x, c[1] - y), u = [(a[0] - x) / la, (a[1] - y) / la], w = [(c[0] - x) / lc, (c[1] - y) / lc];
    const half = Math.acos(u[0] * w[0] + u[1] * w[1]) / 2, t = r / Math.tan(half), l = Math.hypot(u[0] + w[0], u[1] + w[1]), d = r / Math.sin(half), o = [x + (u[0] + w[0]) / l * d, y + (u[1] + w[1]) / l * d];
    const from = Math.atan2(y + u[1] * t - o[1], x + u[0] * t - o[0]), to = Math.atan2(y + w[1] * t - o[1], x + w[0] * t - o[0]), turn = Math.atan2(Math.sin(to - from), Math.cos(to - from)), k = Math.ceil(Math.abs(turn) * r / 2);
    for (let j = 0; j <= k; j++) out.push([o[0] + r * Math.cos(from + turn * j / k), o[1] + r * Math.sin(from + turn * j / k)]);
  });
  let p = resample(out, 3);
  for (let r = 0; r < 30; r++) p = p.map((q, i) => [0, 1].map(k => (p[wrap(i - 1, p.length)][k] + 2 * q[k] + p[wrap(i + 1, p.length)][k]) / 4));
  const first = p.reduce((b, q, i) => (Math.abs(q[0] - LINE_X) + Math.abs(q[1] - 300) < Math.abs(p[b][0] - LINE_X) + Math.abs(p[b][1] - 300) ? i : b), 0);
  return resample([...p.slice(first), ...p.slice(0, first)], STEP);
}
/** How sharply a closed line bends at each point, 1/m, left positive, evened over `over` points to each side. */
export function bends(line: ArrayLike<number>, size: number, over = 4): Float32Array {
  const n = line.length / size - 1, k = new Float32Array(n), at = (i: number, e: number) => line[wrap(i, n) * size + e];
  for (let i = 0; i < n; i++) {
    const a = [at(i, 0) - at(i - over, 0), at(i, 1) - at(i - over, 1)], b = [at(i + over, 0) - at(i, 0), at(i + over, 1) - at(i, 1)];
    k[i] = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / Math.max(1, Math.hypot(b[0], b[1]));
  }
  return k;
}
/** Gravel beside the track: outside of every corner, where a car that is too fast ends up. */
function traps(line: number[][]): RoadPlan[] {
  const flat = [...line, line[0]].flat(), k = bends(flat, 2, 2), n = k.length, out: RoadPlan[] = [];
  for (let i = 0; i < n; i++) {
    if (!(Math.abs(k[i]) > 0.009) || Math.abs(k[wrap(i - 1, n)]) > 0.009) continue;
    const side = -Math.sign(k[i]); let end = i; while (Math.abs(k[wrap(end + 1, n)]) > 0.009 && end - i < n) end++;
    const points: number[][] = [];
    for (let j = i + 1; j <= end + 2; j++) { const a = line[wrap(j - 1, n)], b = line[wrap(j + 1, n)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), off = side * (TRACK_HALF + 6.6); points.push([line[wrap(j, n)][0] - (b[1] - a[1]) / l * off, line[wrap(j, n)][1] + (b[0] - a[0]) / l * off]); }
    if (points.length > 2) out.push({ name: 'Gravel trap', kind: 2, points, wide: 4.2 / 2.7, firm: 15 });
  }
  return out;
}
let made: { race: true; roads: RoadPlan[] } | undefined;
export const circuitPlan = () => { const line = middle(); return made ??= { race: true, roads: [{ name: 'Circuit', kind: 1, closed: true, points: line, wide: TRACK_HALF / 3.6, even: 90, grade: 0.055 }, ...traps(line)] }; };

/** Concrete blocks: along both sides of the start straight, and outside of the corners from where one brakes for them. Then the pits and a stand. */
export function wallsOf(track: Road, height: (x: number, y: number) => number): Wall[] {
  const p = track.points, k = bends(p, 3, 8), n = k.length, walls: Wall[] = [], LONG = 3; // in steps of 2 m
  const block = (i: number, off: number, more: Partial<Wall> = {}) => {
    const place = (j: number) => { const q = wrap(j, n) * 3, a = wrap(j - 1, n) * 3, b = wrap(j + 1, n) * 3, l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]); return [p[q] - (p[b + 1] - p[a + 1]) / l * off, p[q + 1] + (p[b] - p[a]) / l * off]; };
    const [ax, ay] = place(i), [bx, by] = place(i + LONG), x = (ax + bx) / 2, y = (ay + by) / 2, base = Math.min(height(ax, ay), height(bx, by));
    walls.push({ kind: 'block', x, y, halfX: Math.hypot(bx - ax, by - ay) / 2 + 0.02, halfY: 0.3, yaw: Math.atan2(by - ay, bx - ax), base, height: Math.max(height(ax, ay), height(bx, by)) - base + 1.05, rise: height(bx, by) - height(ax, ay), ...more });
  };
  const outside = new Int8Array(n); // which side needs a barrier: 1 left
  for (let i = 0; i < n; i++) if (Math.abs(k[i]) > 0.008) for (let j = i - (Math.abs(k[wrap(i - 1, n)]) > 0.008 ? 0 : 22); j < i + 14; j++) if (!outside[wrap(j, n)] || Math.abs(k[i]) > 0.012) outside[wrap(j, n)] = -Math.sign(k[i]);
  const straight = (i: number) => { const s = i < n / 2 ? i * 2 : (i - n) * 2; return s > -190 && s < 190; };
  for (let i = 0; i + LONG <= n; i += LONG) {
    if (straight(i)) { block(i, TRACK_HALF + 4.2); block(i, -TRACK_HALF - 4.2, { pit: true }); }
    else if (outside[i]) block(i, outside[i] * (TRACK_HALF + 12.2));
  }
  for (let i = 0; i < n; i++) { // boards on the way to the hard corners
    if (!(Math.abs(k[i]) > 0.01) || Math.abs(k[wrap(i - 1, n)]) > 0.01) continue;
    let calm = true; for (let j = 3; j < 85; j++) if (Math.abs(k[wrap(i - j, n)]) > 0.01) calm = false;
    if (calm) for (const mark of [150, 100, 50]) block(wrap(i - mark / 2, n), -Math.sign(k[i]) * (TRACK_HALF + 8), { mark });
  }
  const way = Math.atan2(p[4] - p[1], p[3] - p[0]), c = Math.cos(way), s = Math.sin(way), beside = (on: number, off: number) => [p[0] + c * on - s * off, p[1] + s * on + c * off];
  for (const [kind, on, off, halfX, halfY, tall] of [['pits', -30, -27, 44, 7, 6.5], ['stand', 20, 21, 48, 6, 8]] as const) { const [x, y] = beside(on, off); walls.push({ kind, x, y, halfX, halfY, yaw: way, base: height(x, y), height: tall }); }
  return walls;
}

/** What the clock shows, s. `lap` 0: before the line has been crossed for the first time. */
export interface LapTimes { lap: number; now: number; last?: number; best?: number; ahead?: number; cut: boolean; lastCut: boolean; wrong: boolean; sectors: (number | undefined)[]; at: number }
const SECTORS = 3;
/** Times the laps of whoever drives here. A lap counts if the car went all the way round and stayed on the track. */
export class Laps {
  readonly long: number;
  private p: Float32Array; private n: number;
  private i = -1; private s = 0; private far = 0; private lap = 0; private since = 0; private cut = false; private lastCut = false; private wrong = 0;
  private last?: number; private sectors: (number | undefined)[] = []; private trace: number[] = []; private t = -1; private back = 0;
  /** Of the best lap: its time, and the time at every 2 m. */
  best?: { time: number; trace: number[] };
  constructor(track: Road) { this.p = track.points; this.n = this.p.length / 3 - 1; this.long = this.n * 2; }
  /** The car has been put somewhere: the clock waits for the line again. */
  reset() { this.i = -1; this.lap = 0; this.cut = this.lastCut = false; this.last = undefined; this.sectors = []; this.trace = []; this.wrong = 0; this.t = -1; }
  /** Middle of the car and the time of the simulation, s. Returns true when a lap that counts has just ended faster than all before. */
  update(x: number, y: number, t: number): boolean {
    const { p, n } = this, all = this.i < 0, [from, to] = all ? [0, n] : [this.i - 25, this.i + 25]; let best = Infinity, at = 0;
    for (let q = from; q < to; q++) { const i = wrap(q, n), d = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2; if (d < best) { best = d; at = i; } }
    if (best > 60 ** 2) { if (this.i >= 0) this.reset(); return false; } // lost: look everywhere next time
    const b = at + 1 < n ? at + 1 : 0, ex = p[b * 3] - p[at * 3], ey = p[b * 3 + 1] - p[at * 3 + 1], u = ((x - p[at * 3]) * ex + (y - p[at * 3 + 1]) * ey) / (ex * ex + ey * ey), s = wrap(at + u, n) * 2;
    if (all) { this.i = at; this.s = s; this.far = 0; this.back = 0; this.t = t; return false; }
    let moved = s - this.s; if (moved > this.long / 2) moved -= this.long; else if (moved < -this.long / 2) moved += this.long;
    const was = this.s, before = this.t; this.i = at; this.s = s; this.t = t; this.far += moved;
    this.back = moved > 0 ? Math.max(0, this.back - moved) : this.back - moved; this.wrong = this.back > 12 ? 1 : 0;
    if (this.lap && best > (TRACK_HALF + 0.8) ** 2) this.cut = true;
    let record = false;
    if (moved > 0 && was > this.long * 0.75 && s < this.long * 0.25) { // over the line, at a moment between the last two looks
      const share = (this.long - was) / moved, when = before + (t - before) * share;
      if (this.lap && this.far > this.long * 0.9) {
        const time = when - this.since; this.last = time; this.lastCut = this.cut; this.sectors[SECTORS - 1] = when;
        if (!this.cut && (!this.best || time < this.best.time)) { this.best = { time, trace: this.trace }; record = true; }
      }
      this.lap = this.lap && this.far <= this.long * 0.9 ? this.lap : this.lap + 1; this.since = when; this.far = s; this.cut = false; this.sectors = []; this.trace = [];
    } else if (moved < 0 && was < this.long * 0.25 && s > this.long * 0.75) { this.lap = 0; this.far = 0; } // backwards over the line: start again
    if (this.lap) {
      for (let q = this.trace.length; q <= this.far / 2; q++) this.trace.push(t - this.since);
      const k = Math.floor(this.far / this.long * SECTORS); for (let q = 0; q < Math.min(k, SECTORS - 1); q++) this.sectors[q] ??= t - this.since;
    }
    return record;
  }
  get times(): LapTimes {
    const now = this.lap ? this.t - this.since : 0, then = this.best?.trace[Math.floor(this.far / 2)];
    return { lap: this.lap, now, last: this.last, best: this.best?.time, ahead: this.lap && then !== undefined && this.far > 20 ? now - then : undefined, cut: this.cut, lastCut: this.lastCut, wrong: !!this.wrong, sectors: this.sectors, at: this.s / this.long };
  }
}
/** 83.456 s as 1:23.456. */
export const lapTime = (t?: number) => { if (t === undefined) return '–'; const ms = Math.round(t * 1000), m = Math.floor(ms / 60000); return `${m}:${((ms - m * 60000) / 1000).toFixed(3).padStart(6, '0')}`; };
