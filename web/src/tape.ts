// Records what was seen, for the replay. Keeps the snapshots the physics sends anyway and works out every moment in between.
import type { Snapshot } from './worker.ts';
import { T, tanksAt } from './shells.ts';
import { SHUTTING } from './doors.ts';

export const LENGTH = { drive: 20, test: 30 };   // s kept: the last ones of a drive, the first ones of a crash test
const CALM = 0.0075, HOT = 0.0018;               // s between two kept snapshots, and while metal bends
const POWER = 5e4, HOT_FOR = 0.2;                // W of bending from which that is the case, and s it lasts
const REST = 2;                                  // s after which a car that stands still is no longer recorded, so that a crash is not lost while one looks at it
const ROOM = 90e6;                               // bytes at most
const HIT = 0.03, APART = 0.5;                   // m a dent must grow to count as a hit, s between two hits
const SHOCK = 3000;                              // J of bending that count as a hit as well: a second crash often leaves a smaller dent than the first
const BEFORE = 2, AFTER = 3, SERIES = 1.5, LONGEST = 6; // the last crash is kept however long one drives on: s before and after it, s between two hits of the same crash, and how long it lasts at most
const SHARE = 0.6;                               // of all the room, at most, for that
const GAP = 0.4;                                 // s without a snapshot: something is missing here

/** `t`: s of the recording. `cut`: something was left out before it. The deepest dents so far, and the gas, go with it. */
export interface Frame { t: number; s: Snapshot; cut: boolean; dents: [number, number]; gas: number; size: number }
/** A moment: `s` holds the player's cars and the real traffic at that time. What `a` and `b` alone hold is `u` of the way between the two. */
export interface Moment { s: Snapshot; a: Snapshot; b: Snapshot; u: number; far: { a: Snapshot; b: Snapshot; u: number }; dents: [number, number]; gas: number }

export class Tape {
  frames: Frame[] = [];
  hits: number[] = [];         // when, in s of the recording
  size = 0; private far = -9; private loss = 0; private seen = -1; private hot = 0; private still = 0; private cut = false; private deep = 0; private hitAt = -9;

  private shot = -9; private marked = -9; private turned = 0; private bent = 0; private began = 0; private until = -9; private held = 0;
  clear() { this.bent = this.began = this.held = 0; this.until = -9; this.shot = this.marked = -9; this.turned = 0; this.frames = []; this.hits = []; this.size = this.loss = this.hot = this.still = this.deep = 0; this.seen = -1; this.cut = false; this.hitAt = this.far = -9; }
  get start() { return this.frames[0]?.t ?? 0; }
  get end() { return this.frames.at(-1)?.t ?? 0; }
  get length() { return this.end - this.start; }
  /** Whether there is anything to show. */
  get ready() { return this.frames.length > 1 && this.length > 0.05; }
  /** When the last crash began, in s of the recording. One crash can be a series of hits. */
  get crash(): number | undefined { const h = this.hits; let i = h.length - 1; while (i > 0 && h[i] - h[i - 1] < SERIES && h[h.length - 1] - h[i - 1] < LONGEST) i--; return h[i]; }
  private hit(t: number, from = t) {
    if (t - this.hitAt > APART) this.hits.push(Math.max(this.start, from - 0.03)); this.hitAt = t;
    const first = this.crash! - BEFORE; this.until = t + AFTER; this.held = 0; for (let i = this.frames.length - 1; i >= 0 && this.frames[i].t >= first; i--) this.held += this.frames[i].size;
  }
  /** Leaves out the oldest moment, but not the last crash. What follows it moves up. */
  private drop() {
    const f = this.frames, crash = this.crash; let i = 0;
    if (crash !== undefined && f[0].t >= crash - BEFORE) { while (i < f.length && f[i].t <= this.until) i++; if (i > f.length - 3) i = 0; } // so far there is nothing else
    this.size -= f[i].size + f[i + 1].size; f.splice(i, 1); f[i].size = weigh(f[i].s); this.size += f[i].size; if (!i) return;
    f[i].cut = true; const by = f[i].t - CALM - f[i - 1].t; if (by <= 0) return;
    for (let k = 0; k < i; k++) f[k].t += by; this.hits = this.hits.map(h => (h <= this.until ? h + by : h)); this.until += by;
  }

  add(s: Snapshot, drive: boolean, dents: [number, number], gas: number) {
    const now = s.stats.time, loss = s.stats.plastic + s.stats.fracture, dt = now - this.seen;
    if (this.seen >= 0 && dt <= 0) return;
    const last = this.frames.at(-1), gap = last ? now - last.s.stats.time : 1; if (last && gap > GAP) this.cut = true;
    const t = !last ? 0 : last.t + (this.cut ? CALM : gap);
    if (this.seen >= 0 && (loss - this.loss) / dt > POWER) { if (now > this.hot) { this.bent = 0; this.began = t; } this.hot = now + HOT_FOR; }
    if (now <= this.hot && this.seen >= 0) this.bent += loss - this.loss;
    if (s.shots) this.shot = now; // a shell is worth a replay as well, and a tank that aims or fires is not at rest
    const turned = s.tanks?.reduce((n, t) => n + (t ? t[T.turret] + t[T.lift] : 0), 0) ?? 0, busy = now - this.shot < 3 || Math.abs(turned - this.turned) > 1e-4 || !!s.doors?.some(d => d && now - d.since < SHUTTING + 0.4); this.turned = turned; // nor is a bus that opens its doors
    this.still = !busy && (drive ? Math.hypot(s.stats.vx, s.stats.vy) < 0.3 : s.asleep.every(v => v)) && now > this.hot && this.seen >= 0 ? this.still + dt : 0;
    this.seen = now; this.loss = loss;
    if (this.still > REST) { this.cut = true; return; }
    if (last && gap < (now < this.hot ? HOT : CALM)) return;
    if (!drive && last && last.t - this.start > LENGTH.test) return;
    s = lean(s, last?.s);
    if (s.traffic) { if (t - this.far < CALM && !this.cut) s.traffic = undefined; else this.far = t; } // cars far away need no closer look
    const size = weigh(s, last?.s);
    this.frames.push({ t, s, cut: this.cut, dents, gas, size }); this.size += size; this.cut = false;
    if (t <= this.until && (this.held += size) > ROOM * SHARE) this.until = t;
    if (this.shot > this.marked) { this.marked = this.shot; this.hit(t); }
    if (now <= this.hot && this.bent > SHOCK) this.hit(t, this.began);
    const deep = Math.max(...dents, ...(s.cars ?? []).map(c => c.dent));
    if (deep > this.deep + HIT) { this.hit(t); this.deep = deep; }
    while (this.frames.length > 2 && (this.size > ROOM || (drive && this.length > LENGTH.drive))) this.drop();
    while (this.hits.length && this.hits[0] < this.start) this.hits.shift();
  }

  at(t: number): Moment {
    const f = this.frames; let lo = 0, hi = f.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f[m].t <= t) lo = m; else hi = m - 1; }
    const a = f[lo], b = f[lo + 1];
    const far = this.farAt(lo, t);
    if (!b || b.cut || t <= a.t) return { s: a.s, a: a.s, b: a.s, u: 1, far, dents: a.dents, gas: a.gas };
    const u = (t - a.t) / (b.t - a.t), before = a.cut ? undefined : f[lo - 1], after = f[lo + 2]?.cut ? undefined : f[lo + 2];
    const path = curve(before?.t, a.t, b.t, after?.t, u);
    const stats = { ...b.s.stats }; for (const k of SMOOTH) stats[k] = a.s.stats[k] + (b.s.stats[k] - a.s.stats[k]) * u;
    const slots = b.s.slots.map(s => {
      const of = (x?: Frame) => x?.s.slots.find(o => o.slot === s.slot && o.use === s.use), was = of(a); if (!was) return s;
      return { ...s, asleep: s.asleep && was.asleep, pos: path(of(before)?.pos, was.pos, s.pos, of(after)?.pos), spin: s.spin.map((v, k) => turn(was.spin[k], v, u)) };
    });
    const s: Snapshot = { ...b.s, tanks: tanksAt(a.s, b.s, u), stats, slots, pos: path(before?.s.pos, a.s.pos, b.s.pos, after?.s.pos), spin: b.s.spin.map((v, k) => turn(a.s.spin[k], v, u)), asleep: b.s.asleep.map((v, k) => v && a.s.asleep[k]) };
    return { s, a: a.s, b: b.s, u, far, dents: a.dents, gas: a.gas };
  }
  /** The two moments around `t` for which the traffic farther away is known. */
  private farAt(i: number, t: number) {
    const f = this.frames; let j = i, k = i + 1;
    while (j > 0 && !f[j].s.traffic && !f[j].cut) j--;
    while (k < f.length && !f[k].s.traffic && !f[k].cut) k++;
    const a = f[j], b = f[k]; if (!b || b.cut || !b.s.traffic) return { a: a.s, b: a.s, u: 1 };
    return a.s.traffic ? { a: a.s, b: b.s, u: Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) } : { a: b.s, b: b.s, u: 1 };
  }
}

const SMOOTH = ['time', 'vx', 'vy', 'rpm', 'wheel', 'skid', 'kinetic', 'stored', 'plastic', 'fracture', 'damping', 'friction', 'forward', 'boost', 'charge', 'motor', 'nitro'] as const;
const weigh = (s: Snapshot, was?: Snapshot) => 1500 + s.impacts.byteLength + s.pos.byteLength + (s.strain === was?.strain ? 0 : s.strain.byteLength) + (s.traffic?.byteLength ?? 0) + (s.pieces?.byteLength ?? 0) + (s.stirred && s.stirred !== was?.stirred ? s.stirred.byteLength : 0) + (s.dummies?.byteLength ?? 0) + (s.forces?.byteLength ?? 0) + s.slots.reduce((n, o) => { const w = was?.slots.find(x => x.slot === o.slot); return n + 300 + (o.pos === w?.pos ? 0 : o.pos.byteLength) + (o.strain === w?.strain ? 0 : o.strain.byteLength); }, 0);
/** The same list as in the snapshot before is not kept twice: metal bends only now and then, and wrecks lie still. */
const lean = (s: Snapshot, was?: Snapshot): Snapshot => !was ? { ...s } : { ...s, strain: once(s.strain, was.strain), stirred: s.stirred && was.stirred ? once(s.stirred, was.stirred) : s.stirred, slots: s.slots.map(o => { const w = was.slots.find(x => x.slot === o.slot && x.use === o.use); return w ? { ...o, pos: once(o.pos, w.pos), strain: once(o.strain, w.strain) } : o; }) };
function once(a: Float32Array, b: Float32Array) { if (a.length !== b.length) return a; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a; return b; }
function turn(a: number, b: number, u: number) { const d = ((b - a + 3 * Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * u; }

/** A smooth way through the points at t1 and t2, `u` of the way between them. In straight lines the speed would jump at each of them, which shows in slow motion. */
function curve(t0: number | undefined, t1: number, t2: number, t3: number | undefined, u: number) {
  const h = t2 - t1, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * h, h01 = 1 - h00, h11 = (u3 - u2) * h;
  return (p0: Float32Array | undefined, p1: Float32Array, p2: Float32Array, p3: Float32Array | undefined) => {
    const out = new Float32Array(p1.length), g = p0 && t0 !== undefined ? t1 - t0 : 0, k = p3 && t3 !== undefined ? t3 - t2 : 0;
    for (let i = 0; i < out.length; i++) {
      const v = (p2[i] - p1[i]) / h, m1 = g ? ((p1[i] - p0![i]) / g * h + v * g) / (g + h) : v, m2 = k ? ((p3![i] - p2[i]) / k * h + v * k) / (k + h) : v;
      out[i] = h00 * p1[i] + h10 * m1 + h01 * p2[i] + h11 * m2;
    }
    return out;
  };
}
