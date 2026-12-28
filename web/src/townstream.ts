// What the guest of a game for two needs to see of a town: the traffic, the trains and gates, the lights, the parked cars that were hit. It travels with the pictures of stream.ts.
// A real traffic car has some 460 points. They are not sent: both sides keep its shape, and a picture says where it is, how it is turned, and which points have moved within it, mostly those of the wheels.
import { SLOT_KINDS } from './fleet.ts';
import { ROW } from './aboard.ts';
import { VISIT } from './busstops.ts';
import { PACK, WHITE } from './traffic.ts';
import { BEAT } from './signals.ts';
import type { Chase } from './police.ts';
import { GATES, TRAINS, type RailState } from './rail.ts';
import type { SlotState, Snapshot } from './worker.ts';

const NEAR = 220, FINE = 320;         // m from the guest: real cars farther away are drawn as if they glided, and traffic farther away is placed to 2.5 cm instead of 1 cm
const STILL = 0.003, UNIT = 0.0005;   // m: what counts as moved within a car, and how exactly that is told
const MANY = 60, TOO_MANY = 220;      // points that have moved: a new shape is due, or due at once
const AGAIN = 100, BENT = 1e-3;       // ms between two shapes of a car, and the strain worth telling
const FAR = 1e5;                      // m: where traffic goes that is too far away to be told
/** What must arrive: a car that has become real, its new shape, and its bent beams. `n`: the number of the shape. */
export interface SlotChange { slot: number; n: number; use?: string; paint?: number; shape?: Float32Array; beams?: Uint16Array; strain?: Float32Array }
export interface TownChange { empty?: Uint16Array; police?: Chase; posted?: number; /** Who is at the bus stops, see busstops.ts. */ visits?: Float64Array; /** Who sits in the buses, see aboard.ts. */ buses?: Uint16Array; slots?: SlotChange[] }
interface Known { use: string; n: number; at: number; shape: Float32Array; turn: number[]; strain?: Float32Array }

/** The matrix of a turn x, y, z, w. */
export function matrix([x, y, z, w]: number[]) { return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; }
const middle = (p: Float32Array) => { const m = [0, 0, 0], n = p.length / 3; for (let i = 0; i < p.length; i++) m[i % 3] += p[i] / n; return m; };
/** Turns `turn` so that `shape` lies on `pos` as well as it can, starting from where it was. Returns where the middle of the shape's own axes is then. After Müller and others, "A robust method to extract the rotational part of deformations", 2016. */
export function fit(shape: Float32Array, pos: Float32Array, turn: number[]): number[] {
  const a = middle(shape), b = middle(pos), A = Array<number>(9).fill(0); // columns: along the shape's axes
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const s = shape[i + k] - a[k]; A[k] += (pos[i] - b[0]) * s; A[3 + k] += (pos[i + 1] - b[1]) * s; A[6 + k] += (pos[i + 2] - b[2]) * s; }
  for (let round = 0; round < 80; round++) {
    const R = matrix(turn); let x = 0, y = 0, z = 0, d = 0;
    for (let k = 0; k < 3; k++) { const [p, q, r] = [R[k], R[3 + k], R[6 + k]], [s, t, u] = [A[k], A[3 + k], A[6 + k]]; x += q * u - r * t; y += r * s - p * u; z += p * t - q * s; d += p * s + q * t + r * u; }
    const m = 1 / (Math.abs(d) + 1e-9), w = Math.hypot(x, y, z) * m; if (w < 1e-7) break;
    const s = Math.sin(w / 2) / w * m, c = Math.cos(w / 2), [px, py, pz] = [x * s, y * s, z * s], [qx, qy, qz, qw] = turn, n = [c * qx + px * qw + py * qz - pz * qy, c * qy + py * qw + pz * qx - px * qz, c * qz + pz * qw + px * qy - py * qx, c * qw - px * qx - py * qy - pz * qz], l = Math.hypot(...n);
    for (let k = 0; k < 4; k++) turn[k] = n[k] / l;
  }
  const R = matrix(turn); return [0, 1, 2].map(k => b[k] - R[k * 3] * a[0] - R[k * 3 + 1] * a[1] - R[k * 3 + 2] * a[2]);
}

export class TownSender {
  private known = new Map<number, Known>(); private count = 0; private empty = ''; private police = ''; private posted = -1; private visits = new Float64Array(0); private buses = '';
  /** `guest`: where the guest is. */
  take(s: Snapshot, guest: number[], now: number): { quick: Uint8Array; sure?: TownChange } {
    const cars = s.traffic!, n = cars.length / PACK, sure: TownChange = {}, near: { s: SlotState; k: Known; at: number[]; moved: number[]; by: number[] }[] = [];
    const slots: SlotChange[] = [], [gx, gy, gz] = guest;
    for (const q of s.slots) {
      if (Math.hypot(q.pos[0] - gx, q.pos[1] - gy) > NEAR) continue;
      let k = this.known.get(q.slot); const c: SlotChange = { slot: q.slot, n: 0 }; let tell = false;
      if (!k || k.use !== q.use) { this.known.set(q.slot, k = { use: q.use, n: -1, at: -1e9, shape: q.pos, turn: [0, 0, 0, 1] }); c.use = q.use; c.paint = q.paint; }
      let at = fit(k.shape, q.pos, k.turn), moved: number[] = [], by: number[] = [];
      if (k.n >= 0) {
        const R = matrix(k.turn), p = q.pos, h = k.shape;
        for (let i = 0; i < p.length; i += 3) { const x = p[i] - at[0], y = p[i + 1] - at[1], z = p[i + 2] - at[2], a = R[0] * x + R[3] * y + R[6] * z - h[i], b = R[1] * x + R[4] * y + R[7] * z - h[i + 1], d = R[2] * x + R[5] * y + R[8] * z - h[i + 2]; if (Math.abs(a) > STILL || Math.abs(b) > STILL || Math.abs(d) > STILL) { moved.push(i / 3); by.push(a, b, d); } }
      }
      if (k.n < 0 || moved.length > TOO_MANY || (moved.length > MANY && now - k.at > AGAIN)) { // the shape as it is now, seen from its middle
        const m = middle(q.pos); k.shape = q.pos.map((v, i) => v - m[i % 3]); k.turn = [0, 0, 0, 1]; at = m; moved = []; by = []; k.n = this.count = (this.count + 1) % 256; k.at = now; c.shape = k.shape; tell = true;
      }
      const bent: number[] = [], was = k.strain; if (was !== q.strain) { for (let i = 0; i < q.strain.length; i++) { const v = q.strain[i], w = was ? was[i] : 0; if (Math.abs(v - w) > BENT || (v < 0) !== (w < 0)) bent.push(i); } if (bent.length) { c.beams = Uint16Array.from(bent); c.strain = Float32Array.from(bent, i => q.strain[i]); const kept = k.strain ?? new Float32Array(q.strain.length); for (const i of bent) kept[i] = q.strain[i]; k.strain = kept; tell = true; } }
      c.n = k.n; if (tell) slots.push(c); near.push({ s: q, k, at, moved, by });
    }
    if (slots.length) sure.slots = slots;
    const empty = s.empty?.join() ?? ''; if (empty !== this.empty) { this.empty = empty; sure.empty = Uint16Array.from(s.empty ?? []); }
    const p = s.mate?.police, police = p && { ...p, time: Math.floor(p.time), left: Math.ceil(p.left) }, text = JSON.stringify(police) ?? ''; if (text !== this.police) { this.police = text; sure.police = police; }
    const visits = s.visits ?? new Float64Array(0); if (visits.length !== this.visits.length || visits.some((v, i) => Math.abs(v - this.visits[i]) > 0.15)) this.visits = sure.visits = visits.slice();
    const buses = s.buses?.join() ?? ''; if (buses !== this.buses) { this.buses = buses; sure.buses = Uint16Array.from(s.buses ?? []); }
    const posted = s.mate?.posted ?? 0; if (posted !== this.posted) this.posted = sure.posted = posted;

    const rail = s.rail, v = new DataView(new ArrayBuffer(8 + 1 + (rail ? rail.trains.length * 9 + 1 + rail.gates.length * 2 : 0) + 12 + 2 + n * 22 + 1 + near.reduce((l, q) => l + 37 + q.moved.length * 8, 0))); let o = 0;
    const f = (x: number) => { v.setFloat32(o, x, true); o += 4; }, i16 = (x: number) => { v.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(x))), true); o += 2; }, byte = (x: number) => v.setUint8(o++, Math.max(0, Math.min(255, Math.round(x)))), turn8 = (x: number) => v.setUint8(o++, Math.round(x / (2 * Math.PI) * 256) & 255);
    v.setFloat64(o, s.time ?? 0, true); o += 8; byte(rail ? rail.trains.length : 0); if (rail) { for (const t of rail.trains) { f(t.x); f(t.v); byte(+t.horn); } byte(rail.gates.length); for (const g of rail.gates) { byte(+g.on); byte(g.angle * 100); } }
    f(gx); f(gy); f(gz); v.setUint16(o, n, true); o += 2; const real = new Set(near.map(q => q.s.slot));
    for (let c = 0; c < cars.length; c += PACK) {
      const dx = cars[c] - gx, dy = cars[c + 1] - gy, d = Math.max(Math.abs(dx), Math.abs(dy)), far = !(d < 800), rough = d > FINE, m = rough ? 40 : 100, lamps = cars[c + 17];
      // Eight kinds, and whether it is police: 1 or 2. As the police only drive the first kind, 3 stands for eight more kinds.
      byte(cars[c + 16] & 7 | (cars[c + 16] > 7 ? 3 : cars[c + 15]) << 3 | +rough << 5 | +far << 6 | (!far && lamps ? 128 : 0)); if (far) continue; if (lamps) byte(lamps | Math.floor(((s.stats.time - cars[c + 18]) / BEAT % 1 + 1) % 1 * 32) << 3); // and how far the beat is
      v.setUint8(o++, cars[c + 12] & 255); byte(cars[c + 14]); v.setInt8(o++, real.has(cars[c + 11]) ? cars[c + 11] : -1); i16(dx * m); i16(dy * m); i16((cars[c + 2] - gz) * 100);
      v.setUint16(o, Math.round(Math.atan2(cars[c + 4], cars[c + 3]) / (2 * Math.PI) * 65536) & 65535, true); o += 2; i16(cars[c + 5] * 32000); i16(cars[c + 6] * 32000); i16(cars[c + 7] * 32000); turn8(cars[c + 9]); v.setInt8(o++, Math.max(-127, Math.min(127, Math.round(cars[c + 10] * 120))));
    }
    byte(near.length);
    for (const { s: q, k, at, moved, by } of near) {
      byte(q.slot); byte(k.n); byte(+q.asleep); at.forEach(f); k.turn.forEach(x => i16(x * 32767)); for (let i = 0; i < 4; i++) turn8(q.spin[i] ?? 0); for (let i = 0; i < 4; i++) byte((q.skids?.[i] ?? 0) * 20);
      v.setUint16(o, moved.length, true); o += 2; moved.forEach((i, j) => { v.setUint16(o, i, true); o += 2; for (let a = 0; a < 3; a++) i16(by[j * 3 + a] / UNIT); });
    }
    return { quick: new Uint8Array(v.buffer, 0, o), sure: slots.length || sure.empty || 'police' in sure || 'posted' in sure || sure.visits || sure.buses ? sure : undefined };
  }
}

export type TownPicture = Pick<Snapshot, 'traffic' | 'slots' | 'rail' | 'time' | 'empty' | 'police' | 'posted' | 'visits' | 'buses'>;
interface Shape { n: number; shape: Float32Array }
export class TownReceiver {
  private slots = new Map<number, { use: string; paint: number; shapes: Shape[]; strain: Float32Array; last?: SlotState; at: number }>(); private count = 0; private empty: number[] = []; private police?: Chase; private posted = 0; private visits?: Float64Array; private buses?: Uint8Array;
  private nodes: number[]; private beams: number[];
  /** Points and beams of the car in every slot. */
  constructor(nodes: number[], beams: number[]) { this.nodes = nodes; this.beams = beams; }
  change(t: TownChange) {
    if (!t || typeof t !== 'object') return; if (t.empty instanceof Uint16Array) this.empty = [...t.empty]; if ('police' in t) this.police = chaseOf(t.police); if (t.visits instanceof Float64Array && t.visits.length % VISIT === 0 && t.visits.length < 40 * VISIT && !t.visits.some(Number.isNaN)) this.visits = t.visits.length ? t.visits : undefined; if (t.buses instanceof Uint16Array && t.buses.length % ROW === 0 && t.buses.length < 99 * ROW) this.buses = t.buses.length ? Uint8Array.from(t.buses) : undefined; if ('posted' in t) this.posted = Math.max(0, Math.min(200, Math.round(Number(t.posted)) || 0));
    for (const c of Array.isArray(t.slots) ? t.slots.slice(0, SLOT_KINDS.length) : []) {
      const size = this.nodes[c?.slot] * 3; if (!size) continue; let k = this.slots.get(c.slot);
      if (typeof c.use === 'string') this.slots.set(c.slot, k = { use: c.use.slice(0, 40), paint: Math.max(0, Math.min(WHITE, Math.round(Number(c.paint)) || 0)), shapes: [], strain: new Float32Array(this.beams[c.slot]), at: 0 }); if (!k) continue;
      if (c.shape instanceof Float32Array && c.shape.length === size && c.shape.every(Number.isFinite)) { k.shapes.push({ n: c.n, shape: c.shape }); if (k.shapes.length > 3) k.shapes.shift(); } // the last ones, as a picture may come later than the next shape
      if (c.beams instanceof Uint16Array && c.strain instanceof Float32Array && c.beams.length === c.strain.length) { const s = k.strain = k.strain.slice(); c.beams.forEach((i, j) => { if (i < s.length && Number.isFinite(c.strain![j])) s[i] = c.strain![j]; }); }
    }
  }
  /** Throws if it is not what `take` makes. `now`: the time of the picture, s. */
  picture(b: ArrayBuffer, from: number, now = 0): TownPicture {
    const v = new DataView(b, from); let o = 0; const f = () => { const x = v.getFloat32(o, true); o += 4; if (!Number.isFinite(x)) throw new Error('number'); return x; }, i16 = () => { o += 2; return v.getInt16(o - 2, true); }, byte = () => v.getUint8(o++), turn8 = () => byte() / 256 * 2 * Math.PI;
    const time = v.getFloat64(o, true); o += 8; if (!Number.isFinite(time)) throw new Error('time'); let rail: RailState | undefined; const trains = byte(); if (trains) { rail = { trains: Array.from({ length: trains }, () => ({ x: f(), v: f(), horn: !!byte() })), gates: [] }; if (trains !== TRAINS.length || v.getUint8(o) !== GATES) throw new Error('trains'); for (let n = byte(); n > 0; n--) rail.gates.push({ on: !!byte(), angle: byte() / 100 }); }
    const g = [f(), f(), f()], n = v.getUint16(o, true); o += 2; const cars = new Float32Array(n * PACK), slotOf = new Map<number, number>();
    for (let k = 0, c = 0; k < n; k++, c += PACK) {
      const bits = byte(), more = (bits >> 3 & 3) === 3, kind = (bits & 7) + (more ? 8 : 0); if (!SLOT_KINDS.includes(kind)) throw new Error('kind'); cars[c + 16] = kind; cars[c + 15] = more ? 0 : bits >> 3 & 3; cars[c + 11] = -1; cars[c + 3] = cars[c + 8] = 1; if (bits & 64) { cars[c] = g[0] + FAR; cars[c + 1] = g[1] + FAR; continue; } if (bits & 128) { const q = byte(); cars[c + 17] = q & 7; cars[c + 18] = now - (q >> 3) / 32 * BEAT; }
      const m = bits & 32 ? 40 : 100; cars[c + 12] = byte(); cars[c + 14] = byte(); const slot = v.getInt8(o++); if (slot >= 0) slotOf.set(slot, c); cars[c] = g[0] + i16() / m; cars[c + 1] = g[1] + i16() / m; cars[c + 2] = g[2] + i16() / 100;
      const way = v.getUint16(o, true) / 65536 * 2 * Math.PI, rise = i16b(v, o + 2), x = i16b(v, o + 4), y = i16b(v, o + 6), flat = Math.sqrt(Math.max(0, 1 - rise * rise)); o += 8; cars[c + 3] = Math.cos(way) * flat; cars[c + 4] = Math.sin(way) * flat; cars[c + 5] = rise; cars[c + 6] = x; cars[c + 7] = y; cars[c + 8] = Math.sqrt(Math.max(0, 1 - x * x - y * y)); cars[c + 9] = turn8(); cars[c + 10] = v.getInt8(o++) / 120;
    }
    const slots: SlotState[] = []; this.count++;
    for (let left = byte(); left > 0; left--) {
      const slot = byte(), number = byte(), asleep = !!byte(), at = [f(), f(), f()], turn = [i16() / 32767, i16() / 32767, i16() / 32767, i16() / 32767], spin = [turn8(), turn8(), turn8(), turn8()], skids = Float32Array.from({ length: 4 }, () => byte() / 20), many = v.getUint16(o, true); o += 2;
      const k = this.slots.get(slot), shape = k?.shapes.find(s => s.n === number)?.shape, end = o + many * 8; if (from + end > b.byteLength) throw new Error('short'); let s = k && this.count - k.at < 15 ? k.last : undefined; // its shape is not here yet: for a moment it stays as it was
      if (k && shape) {
        const l = Math.hypot(...turn) || 1, R = matrix(turn.map(x => x / l)), own = many ? shape.slice() : shape, pos = new Float32Array(own.length);
        for (; o < end; o += 8) { const i = v.getUint16(o, true) * 3; if (i < own.length) for (let a = 0; a < 3; a++) own[i + a] += v.getInt16(o + 2 + a * 2, true) * UNIT; }
        for (let i = 0; i < own.length; i += 3) { const x = own[i], y = own[i + 1], z = own[i + 2]; pos[i] = at[0] + R[0] * x + R[1] * y + R[2] * z; pos[i + 1] = at[1] + R[3] * x + R[4] * y + R[5] * z; pos[i + 2] = at[2] + R[6] * x + R[7] * y + R[8] * z; }
        k.at = this.count; s = k.last = { slot, use: k.use, paint: k.paint, pos, strain: k.strain, spin, asleep, skids };
      }
      o = end; if (!s) continue; slots.push(s); const c = slotOf.get(slot); if (c !== undefined) cars[c + 11] = slot; // else it still glides
    }
    if (from + o !== b.byteLength) throw new Error('length');
    return { traffic: cars, slots, rail, time, empty: this.empty, police: this.police, posted: this.posted, visits: this.visits, buses: this.buses };
  }
}
const i16b = (v: DataView, o: number) => v.getInt16(o, true) / 32000;
function chaseOf(p: any): Chase | undefined {
  if (!p || typeof p !== 'object' || !['calm', 'chase', 'lost', 'busted', 'away'].includes(p.state)) return; const n = (v: unknown, most: number) => Math.max(0, Math.min(most, Number(v) || 0));
  return { state: p.state, level: Math.round(n(p.level, 4)), time: n(p.time, 1e6), units: Math.round(n(p.units, 99)), left: n(p.left, 999), limit: Math.round(n(p.limit, 999)), note: String(p.note ?? '').slice(0, 80) };
}
