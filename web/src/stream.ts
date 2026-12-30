// What travels between two computers in a game for two. The host calculates both cars and sends what the guest needs for the picture; the guest sends what its driver does.
// Many small pictures a second go the quick way, where one may get lost: each stands for itself. What must arrive goes the sure way: dents, torn parts, shots.
import { IMPACT, STATS, TANK, type Controls, type Stats } from './sim.ts';
import type { MateMove, Snapshot } from './worker.ts';
import type { Cable, CableMove } from './cable.ts';
import type { DerbyState } from './derby.ts';
import { turned } from './pairchase.ts';
import type { PursuitState } from './pursuit.ts';
import type { DragState } from './drag.ts';
import type { FuelState } from './stations.ts';
import type { RaceState } from './race.ts';
import type { BrigadeState, Phase } from './brigade.ts';
import type { WaterState } from './water.ts';
import type { Doors } from './doors.ts';
import type { Signal } from './signals.ts';
import { kindOf, SLOT_KINDS } from './fleet.ts';
import { BODY, lean, POOL, swapped } from './fire.ts';
import { TownReceiver, TownSender, type TownChange, type TownPicture } from './townstream.ts';

/** Numbers of nodes and beams of all cars: the host's first, then the guest's, then those the computer drives in the derby. */
export interface Sizes { nodes: number[]; beams: number[] }
const starts = (l: number[]) => l.reduce((out, n) => [...out, out.at(-1)! + n], [0]), sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const KEYS = [...STATS, 'dent', 'otherDent'] as (keyof Stats)[], FINE = 4000, FAR = -32768, HEAD = 20; // FINE: places in quarter millimetres, up to 8 m around the car

/** One picture: about 11 kB for two cars. */
export function packFast(s: Snapshot, run: number, z: Sizes, town?: Uint8Array): ArrayBuffer {
  const stats = s.mate!.stats, far: number[] = [], cars = z.nodes.length, first = starts(z.nodes), nodes = first[cars], tanks = (s.tanks ?? []).map((t, c) => (t ? c : -1)).filter(c => c >= 0), fire = s.fire?.length ?? 0;
  for (let i = 0, c = 0; i < nodes; i++) { if (i === first[c + 1]) c++; const o = first[c] * 3; for (let k = 0; k < 3; k++) if (Math.abs(s.pos[i * 3 + k] - s.pos[o + k]) > 8.19) { far.push(i); break; } }
  const game = s.mate!.race || s.soil || s.drag || s.derby || s.pursuit?.pair || s.fuel || s.flames || s.leaks || s.water || s.brigade || s.signals || s.doors || s.cables?.some(Boolean) ? new TextEncoder().encode(JSON.stringify({ soil: s.soil && [...s.soil].map(v => Math.round(v * 100)), doors: s.doors?.map(d => d && { way: d.way, since: round3([d.since])[0], ...(d.stuck && { stuck: round3(d.stuck) }) }), signals: s.signals?.map(q => q && { ...q, since: round3([q.since])[0] }), flames: s.flames && lean(s.flames), leaks: s.leaks && [...s.leaks].map(v => Math.round(v * 1000) / 1000), water: s.water?.map(w => w && brief(w)), brigade: s.brigade && { ...s.brigade, water: brief(s.brigade.water) }, race: s.mate!.race, drag: s.drag, derby: s.derby, pursuit: s.pursuit?.pair && { phase: s.pursuit.phase, count: round3([s.pursuit.count])[0], time: round3([s.pursuit.time])[0], role: s.pursuit.role, news: s.pursuit.news, pair: { ...s.pursuit.pair, far: Math.round(s.pursuit.pair.far), hold: round3([s.pursuit.pair.hold])[0] } }, cables: s.cables?.map(c => c && rounded(c)), fuel: s.fuel?.map(f => f && { ...f, drips: Math.round(f.drips * 1e4) / 1e4 }) })) : undefined, forces = s.mate!.forces, size = HEAD + 16 + KEYS.length * 4 + cars * 21 + 2 + (forces?.length ?? 0) * 4 + cars * 12 + nodes * 6 + 2 + far.length * 12 + tanks.length * TANK * 4 + 2 + fire * 4 + 2 + (game?.length ?? 0) + 4 + (town?.length ?? 0);
  const v = new DataView(new ArrayBuffer(size)); let o = 0; const f = (n: number) => { v.setFloat32(o, Number.isFinite(n) ? n : 0, true); o += 4; };
  v.setUint8(0, 1); v.setUint8(1, +s.behind << 2 | tanks.reduce((n, c) => n | 8 << c, 0)); v.setUint16(2, run & 65535, true); v.setFloat64(4, s.at, true); v.setFloat32(12, s.rate, true); v.setFloat32(16, s.load, true); o = HEAD;
  v.setFloat64(o, stats.time, true); v.setFloat64(o + 8, stats.impactTime, true); o += 16; for (const k of KEYS) f(stats[k]); for (let i = 0; i < cars; i++) v.setUint8(o++, +!!s.asleep[i] | +!!s.brakes?.[i] << 1); for (let i = 0; i < cars * 4; i++) f(s.spin[i] ?? 0); for (let i = 0; i < cars * 4; i++) v.setUint8(o++, Math.min(255, Math.round((s.skids?.[i] ?? 0) * 20)));
  v.setUint16(o, forces?.length ?? 0, true); o += 2; for (const n of forces ?? []) f(n);
  let next = 0;
  for (let c = 0, i = 0; c < cars; c++) {
    const base = i * 3, at = [s.pos[base], s.pos[base + 1], s.pos[base + 2]]; at.forEach(f);
    for (const end = i + z.nodes[c]; i < end; i++, o += 6) { if (far[next] === i) { next++; v.setInt16(o, FAR, true); continue; } for (let k = 0; k < 3; k++) v.setInt16(o + k * 2, Math.round((s.pos[i * 3 + k] - at[k]) * FINE), true); }
  }
  v.setUint16(o, far.length, true); o += 2; for (const i of far) for (let k = 0; k < 3; k++) f(s.pos[i * 3 + k]);
  for (const c of tanks) for (let k = 0; k < TANK; k++) f(s.tanks![c]![k]);
  v.setUint16(o, fire, true); o += 2; for (let i = 0; i < fire; i++) f(s.fire![i]);
  v.setUint16(o, game?.length ?? 0, true); o += 2; if (game) new Uint8Array(v.buffer).set(game, o); o += game?.length ?? 0;
  v.setUint32(o, town?.length ?? 0, true); o += 4; if (town) new Uint8Array(v.buffer).set(town, o);
  return v.buffer;
}
export interface Quick { soil?: Float32Array; run: number; at: number; rate: number; load: number; behind: boolean; asleep: boolean[]; brakes: boolean[]; stats: Stats; spin: number[]; skids: Float32Array; forces?: Float64Array; pos: Float32Array; tanks?: (Float32Array | undefined)[]; fire?: Float32Array; race?: RaceState; drag?: DragState; derby?: DerbyState; pursuit?: PursuitState; cables?: (Cable | undefined)[]; fuel?: (FuelState | undefined)[]; flames?: Float32Array; leaks?: Float32Array; water?: (WaterState | undefined)[]; brigade?: BrigadeState; doors?: (Doors | undefined)[]; signals?: (Signal | undefined)[]; town?: TownPicture }
/** Undefined if it is not what `packFast` makes for these cars. */
export function unpackFast(b: ArrayBuffer, z: Sizes, towns?: TownReceiver): Quick | undefined {
  try {
    const v = new DataView(b); if (v.getUint8(0) !== 1) return; const bits = v.getUint8(1), cars = z.nodes.length, nodes = sum(z.nodes); let o = HEAD, wrong = false; const f = () => { const n = v.getFloat32(o, true); o += 4; if (!Number.isFinite(n)) wrong = true; return n; };
    const time = v.getFloat64(o, true), impactTime = v.getFloat64(o + 8, true); o += 16; const stats = Object.fromEntries(KEYS.map(k => [k, f()])) as Stats; stats.time = time; stats.impactTime = impactTime; const feet = z.nodes.map(() => v.getUint8(o++)), asleep = feet.map(b => !!(b & 1)), brakes = feet.map(b => !!(b & 2)), spin = Array.from({ length: cars * 4 }, f), skids = Float32Array.from({ length: cars * 4 }, () => v.getUint8(o++) / 20);
    const nf = v.getUint16(o, true); o += 2; if (nf > 200) return; const forces = nf ? Float64Array.from({ length: nf }, f) : undefined, pos = new Float32Array(nodes * 3), far: number[] = [];
    for (let c = 0, i = 0; c < cars; c++) { const at = [f(), f(), f()]; for (const end = i + z.nodes[c]; i < end; i++, o += 6) { const x = v.getInt16(o, true); if (x === FAR) { far.push(i); continue; } pos[i * 3] = at[0] + x / FINE; pos[i * 3 + 1] = at[1] + v.getInt16(o + 2, true) / FINE; pos[i * 3 + 2] = at[2] + v.getInt16(o + 4, true) / FINE; } }
    if (v.getUint16(o, true) !== far.length) return; o += 2; for (const i of far) for (let k = 0; k < 3; k++) pos[i * 3 + k] = f();
    const tanks = bits & 24 ? [0, 1].map(c => (bits & 8 << c ? Float32Array.from({ length: TANK }, f) : undefined)) : undefined, n = v.getUint16(o, true); o += 2; if (n % 7 || n > 700) return; const fire = n ? Float32Array.from({ length: n }, f) : undefined;
    const text = v.getUint16(o, true); o += 2; if (text > 4000 || o + text + 4 > b.byteLength) return; const game = text ? gameOf(JSON.parse(new TextDecoder().decode(new Uint8Array(b, o, text)))) : undefined; o += text; const more = v.getUint32(o, true); o += 4; if (o + more !== b.byteLength) return; const town = more && towns ? towns.picture(b, o, time) : undefined; o += more;
    const at = v.getFloat64(4, true); if (wrong || !Number.isFinite(at + time + impactTime) || o !== b.byteLength) return;
    return { run: v.getUint16(2, true), at, rate: v.getFloat32(12, true), load: v.getFloat32(16, true), behind: !!(bits & 4), asleep, brakes, stats, spin, skids, forces, pos, tanks, fire, ...game, town };
  } catch { return; }
}

/** How a race stands, as far as it is one. Throws if it is not. */
const round3 = (l: number[]) => l.map(v => Math.round(v * 1e3) / 1e3), rounded = (c: Cable): Cable => ({ ...c, a: round3(c.a), b: round3(c.b), length: round3([c.length])[0], pull: Math.round(c.pull), snapped: round3([c.snapped])[0], seen: c.seen && { ...c.seen, at: round3(c.seen.at), far: round3([c.seen.far])[0] } });
const brief = (w: WaterState): WaterState => ({ ...w, lands: round3(w.lands), ...Object.fromEntries((['t', 'left', 'way', 'up', 'v', 'on', 'off', 'flies'] as const).map(k => [k, Math.round(w[k] * 1e3) / 1e3])) });
function flamesOf(l: number[]) { if (l[0] < 0 || l[0] % 1 || (l.length - 1 - l[0] * BODY) % POOL || l.length < 1 + l[0] * BODY) throw new Error('flames'); return Float32Array.from(l); }
function gameOf(o: any): { race?: RaceState; drag?: DragState; derby?: DerbyState; pursuit?: PursuitState; cables?: (Cable | undefined)[]; fuel?: (FuelState | undefined)[]; flames?: Float32Array; leaks?: Float32Array; water?: (WaterState | undefined)[]; brigade?: BrigadeState; signals?: (Signal | undefined)[]; doors?: (Doors | undefined)[]; soil?: Float32Array } {
  const n = (v: unknown) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('number'); return v; }, may = (v: unknown) => (v === undefined || v === null ? undefined : n(v)), list = (v: any, most: number) => { if (!Array.isArray(v) || !v.length || v.length > most) throw new Error('list'); return v; }, one = <T extends string>(v: unknown, of: T[]) => { if (!of.includes(v as T)) throw new Error('word'); return v as T; };
  const clock = (c: any) => (c ? { t: n(c.t), v: n(c.v) } : undefined), r = o.race, d = o.drag, b = o.derby, h = o.pursuit, at = (l: any) => { if (list(l, 3).length !== 3) throw new Error('place'); return l.map(n) as number[]; }, text = (t: unknown) => String(t ?? '').slice(0, 120), PHASES: Phase[] = ['called', 'drive', 'spray', 'done', 'lost', 'away'];
  const jet = (w: any): WaterState => ({ t: n(w.t), left: n(w.left), way: n(w.way), up: n(w.up), v: n(w.v), on: n(w.on), off: n(w.off), flies: n(w.flies), lands: at(w.lands), hot: !!w.hot, hydrant: !!w.hydrant, lights: n(w.lights) });
  return {
    soil: o.soil && Float32Array.from(list(o.soil, 40).map(v => n(v) / 100)), flames: o.flames && flamesOf(list(o.flames, 300).map(n)), leaks: o.leaks && Float32Array.from(list(o.leaks, 60).map(n)),
    doors: o.doors && list(o.doors, 2).map((q: any) => (q ? { way: n(q.way) ? 1 : 0, since: n(q.since), ...(q.stuck && { stuck: list(q.stuck, 2).map(n) }) } : undefined)),
    signals: o.signals && list(o.signals, 2).map((q: any) => (q ? { way: n(q.way), since: n(q.since) } : undefined)),
    water: o.water && list(o.water, 2).map((w: any) => (w ? jet(w) : undefined)),
    brigade: o.brigade && { phase: one(o.brigade.phase, PHASES), car: n(o.brigade.car), slot: n(o.brigade.slot), far: n(o.brigade.far), n: n(o.brigade.n), water: jet(o.brigade.water) },
    fuel: o.fuel && list(o.fuel, 2).map((f: any) => (f ? { drips: n(f.drips), pump: n(f.pump), on: !!f.on } : undefined)),
    cables: o.cables && list(o.cables, 2).map((c: any) => c && { held: !!c.held, snapped: n(c.snapped), a: at(c.a), b: at(c.b), length: n(c.length), pull: n(c.pull), stalled: !!c.stalled, strength: n(c.strength), name: text(c.name), told: n(c.told), says: c.says && text(c.says), seen: c.seen && { at: at(c.seen.at), name: text(c.seen.name), far: n(c.seen.far), ok: !!c.seen.ok } }),
    pursuit: h && { phase: one(h.phase, ['count', 'run', 'over']), count: n(h.count), time: n(h.time), role: one(h.role, ['run', 'police']), score: 0, ruined: 0, caught: 0, lost: 0, of: 0, block: 0, spike: 0, strips: [], news: h.news && { n: n(h.news.n), text: text(h.news.text), good: !!h.news.good }, pair: { runner: n(h.pair.runner) ? 1 : 0, far: n(h.pair.far), hold: n(h.pair.hold), gone: may(h.pair.gone), left: n(h.pair.left), free: n(h.pair.free), waits: !!h.pair.waits, win: h.pair.win && one(h.pair.win, ['runner', 'police']), why: h.pair.why && text(h.pair.why) } },
    derby: b && { phase: one(b.phase, ['grid', 'run', 'over']), count: n(b.count), time: n(b.time), waits: !!b.waits, cars: list(b.cars, 8).map((c: any) => ({ hits: n(c.hits), out: may(c.out), still: may(c.still) })) },
    race: r && { phase: one(r.phase, ['grid', 'race', 'over']), count: n(r.count), time: n(r.time), order: list(r.order, 2).map((s: any) => ({ who: n(s.who) < 0 ? -1 : 0, laps: n(s.laps), s: n(s.s), gap: may(s.gap), time: may(s.time), out: !!s.out })), place: n(r.place), lap: n(r.lap), laps: n(r.laps), lost: !!r.lost, wrong: !!r.wrong, left: n(r.left), done: may(r.done), best: may(r.best), last: may(r.last), waits: !!r.waits },
    drag: d && { phase: one(d.phase, ['ready', 'lights', 'go', 'done']), time: n(d.time), lamps: n(d.lamps), gas: 0, winner: d.winner === 0 || d.winner === 1 ? d.winner : undefined, waits: !!d.waits, lanes: [0, 1].map(k => { const l = list(d.lanes, 2)[k]; return { x: n(l.x), v: n(l.v), go: may(l.go), marks: list(l.marks, 10).map(clock), end: clock(l.end), hundred: may(l.hundred), two: may(l.two), out: l.out ? one(l.out, ['lane', 'stopped']) : undefined }; }) as DragState['lanes'] },
  };
}

// ---- the sure way: an object with lists of numbers in it
const KINDS = { f: Float32Array, d: Float64Array, i: Uint16Array } as const; type List = Float32Array | Float64Array | Uint16Array;
export function bundle(o: object): ArrayBuffer {
  const lists: List[] = [], text = new TextEncoder().encode(JSON.stringify(o, (_, v) => (v instanceof Float32Array || v instanceof Float64Array || v instanceof Uint16Array ? { $: `${v instanceof Float32Array ? 'f' : v instanceof Float64Array ? 'd' : 'i'}${lists.push(v) - 1},${v.length}` } : v)));
  const start = 8 + Math.ceil(text.length / 8) * 8, out = new Uint8Array(start + lists.reduce((n, l) => n + Math.ceil(l.byteLength / 8) * 8, 0)); out[0] = 2; new DataView(out.buffer).setUint32(4, text.length, true); out.set(text, 8);
  let at = start; for (const l of lists) { out.set(new Uint8Array(l.buffer, l.byteOffset, l.byteLength), at); at += Math.ceil(l.byteLength / 8) * 8; } return out.buffer;
}
export function unbundle(b: ArrayBuffer): any {
  try {
    if (b.byteLength < 8 || b.byteLength > 4e6 || new Uint8Array(b)[0] !== 2) return; const n = new DataView(b).getUint32(4, true); let at = 8 + Math.ceil(n / 8) * 8;
    const places: [string, number][] = [], text = new TextDecoder().decode(new Uint8Array(b, 8, n)), o = JSON.parse(text, (_, v) => { if (v && typeof v === 'object' && typeof v.$ === 'string') { const m = /^([fdi])(\d+),(\d+)$/.exec(v.$); if (!m) throw new Error('list'); places[+m[2]] = [m[1], +m[3]]; return { list: +m[2] }; } return v; });
    const lists = places.map(([k, len]) => { const T = KINDS[k as keyof typeof KINDS], l = new T(b.slice(at, at + len * T.BYTES_PER_ELEMENT)); if (l.length !== len) throw new Error('short'); at += Math.ceil(l.byteLength / 8) * 8; return l; });
    const fill = (v: any): any => { if (v && typeof v === 'object') { if (typeof v.list === 'number' && Object.keys(v).length === 1) return lists[v.list]; for (const k of Object.keys(v)) v[k] = fill(v[k]); } return v; }; return fill(o);
  } catch { return; }
}

/** What has changed in the metal since it was last sent, collected from every snapshot. */
export interface Change { type: 'change'; run: number; beams?: Uint16Array; strain?: Float32Array; parts?: number[][]; impacts?: Float64Array; stirred?: Float32Array; shots?: Float64Array; holes?: Float64Array; ruts?: Uint16Array; whole?: boolean; town?: TownChange }
export class Sender {
  private ruts: Uint16Array[] = []; private whole = false; private pressed = -1e9;
  /** All the ruts there are, from now on: when a run begins, or the ground was smoothed. */
  ground(list: Uint16Array) { const N = 300000; this.ruts = []; for (let o = 0; o < list.length; o += N) this.ruts.push(list.slice(o, o + N)); this.whole = true; }
  private town = new TownSender(); private moved = new Map<number, Float32Array>(); // moved: things beside the road, as last sent
  private strain?: Float32Array; private parts = ''; private impacts = ''; private stirred?: Float32Array; private shots: Float64Array[] = []; private holes: Float64Array[] = []; private worst = [0, 0]; private fast = -1e9; private slow = -1e9;
  private z: Sizes; readonly run: number; private every: number;
  constructor(run: number, z: Sizes, every = 32) { this.run = run; this.z = z; this.every = every; }
  /** `now`: ms. What to send, and which way. */
  take(s: Snapshot, now: number): { quick?: ArrayBuffer; sure?: ArrayBuffer } {
    const w = this.worst; w[0] = Math.max(w[0], s.stats.dent); w[1] = Math.max(w[1], s.stats.otherDent); // also what happens between two pictures that are sent
    if (s.shots?.length) this.shots.push(s.shots); if (s.holes?.length) this.holes.push(s.holes); const out: { quick?: ArrayBuffer; sure?: ArrayBuffer } = {};
    if (s.ruts) this.ruts.push(s.ruts); const press = this.whole || (this.ruts.length > 0 && now - this.pressed > 40);
    const due = now - this.fast >= this.every, me = starts(this.z.nodes)[1] * 3, town = due && s.traffic ? this.town.take(s, [...s.pos.subarray(me, me + 3)], now) : undefined;
    if (now - this.slow > 90 || !this.strain || town?.sure || press) {
      this.slow = now; const c: Change = { type: 'change', run: this.run }, was = this.strain, list: number[] = []; let some = false; for (let i = 0; i < s.strain.length; i++) if (!was || Math.abs(was[i] - s.strain[i]) > 2e-4 || (was[i] < 0) !== (s.strain[i] < 0)) list.push(i);
      if (list.length) { c.beams = Uint16Array.from(list); c.strain = Float32Array.from(list, i => s.strain[i]); if (was) list.forEach(i => { was[i] = s.strain[i]; }); else this.strain = s.strain.slice(); some = true; } else this.strain ??= s.strain.slice();
      const p = JSON.stringify(s.parts), im = s.impacts.join(), st = this.stir(s.stirred); if (town?.sure) { c.town = town.sure; some = true; } if (p !== this.parts) { this.parts = p; c.parts = s.parts; some = true; } if (im !== this.impacts) { this.impacts = im; c.impacts = s.impacts; some = true; } if (st) { c.stirred = st; some = true; }
      if (this.shots.length) { c.shots = joined(this.shots); this.shots = []; some = true; } if (this.holes.length) { c.holes = joined(this.holes); this.holes = []; some = true; }
      if (press) { this.pressed = now; const l: Uint16Array[] = []; for (let n = 0; this.ruts.length && n + this.ruts[0].length <= 300000; ) { n += this.ruts[0].length; l.push(this.ruts.shift()!); } if (l.length) c.ruts = strung(l); if (this.whole) c.whole = true; this.whole = false; some = true; }
      if (some) out.sure = bundle(c);
    }
    if (due) { this.fast = Math.max(this.fast + this.every, now - this.every); out.quick = packFast({ ...s, stats: { ...s.stats, dent: w[0], otherDent: w[1] }, mate: s.mate && { ...s.mate, stats: { ...s.mate.stats, dent: w[1], otherDent: w[0] } } }, this.run, this.z, town?.quick); }
    return out;
  }
  /** Those of the things beside the road that have moved since they were last sent. */
  private stir(now?: Float32Array): Float32Array | undefined {
    if (!now || now === this.stirred) return; this.stirred = now; const out: number[] = [];
    for (let o = 0; o < now.length; o += 8) { const was = this.moved.get(now[o]); let far = !was; for (let k = 1; k < 8 && !far; k++) far = Math.abs(now[o + k] - was![k]) > 1e-3; if (!far) continue; const one = now.slice(o, o + 8); this.moved.set(now[o], one); out.push(...one); }
    return out.length ? Float32Array.from(out) : undefined;
  }
}
const strung = (l: Uint16Array[]) => { const out = new Uint16Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { out.set(x, at); at += x.length; } return out; };
const joined = (l: Float64Array[]) => { const out = new Float64Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { out.set(x, at); at += x.length; } return out; };

/** The guest's end: puts whole snapshots together again, with the guest's own car first, so that everything else works as if it were calculated here. */
export class Receiver {
  private ruts: Uint16Array[] = []; private whole = false;
  private strain: Float32Array; private parts: number[][]; private impacts: Float64Array; private stirred?: Float32Array; private place = new Map<number, number>(); private town = new TownReceiver(SLOT_KINDS.map(k => kindOf(k).car.nodes.length), SLOT_KINDS.map(k => kindOf(k).car.beams.length + kindOf(k).car.struts.length)); private shots: Float64Array[] = []; private holes: Float64Array[] = []; private ready = false; private last = -Infinity;
  private run: number; private z: Sizes; private turn: number[]; // turn: the guest's order
  constructor(run: number, z: Sizes) { this.run = run & 65535; this.z = z; this.strain = new Float32Array(sum(z.beams)); this.turn = z.nodes.map((_, k) => (k < 2 ? 1 - k : k)); this.parts = z.nodes.map(() => []); this.impacts = new Float64Array(z.nodes.length * IMPACT); }
  change(c: Change) {
    if ((c.run & 65535) !== this.run) return; const list = (v: unknown): v is List => v instanceof Float64Array || v instanceof Float32Array;
    if (c.beams instanceof Uint16Array && c.strain instanceof Float32Array && c.beams.length === c.strain.length) c.beams.forEach((i, k) => { if (i < this.strain.length) this.strain[i] = c.strain![k]; });
    if (Array.isArray(c.parts) && c.parts.length === this.turn.length && c.parts.every(p => Array.isArray(p) && p.length < 100 && p.every(n => typeof n === 'number'))) this.parts = c.parts;
    if (list(c.impacts) && c.impacts.length === this.turn.length * IMPACT) this.impacts = Float64Array.from(c.impacts); if (list(c.stirred) && c.stirred.length % 8 === 0) this.stir(c.stirred); if (c.town) this.town.change(c.town);
    if (c.whole === true) { this.whole = true; this.ruts = []; } if (c.ruts instanceof Uint16Array && c.ruts.length % 3 === 0) this.ruts.push(c.ruts);
    if (list(c.shots) && c.shots.length % 8 === 0) this.shots.push(Float64Array.from(c.shots)); if (list(c.holes) && c.holes.length % 18 === 0) this.holes.push(Float64Array.from(c.holes)); this.ready = true;
  }
  private stir(c: List) {
    const all = [...this.stirred ?? []]; for (let o = 0; o < c.length; o += 8) { let at = this.place.get(c[o]); if (at === undefined) this.place.set(c[o], at = all.length); for (let k = 0; k < 8; k++) all[at + k] = c[o + k]; } this.stirred = Float32Array.from(all);
  }
  /** The next snapshot, or nothing for a picture that is broken, too late or of another run. */
  picture(b: ArrayBuffer, more: Pick<Snapshot, 'run' | 'vehicles' | 'build'>): Snapshot | undefined {
    const q = unpackFast(b, this.z, this.town); if (!q || !this.ready || q.run !== this.run || q.stats.time <= this.last) return; this.last = q.stats.time;
    const { turn, z } = this, swap = <T extends Float32Array | Float64Array>(a: T, sizes: number[]): T => { const out = a.slice() as T, from = starts(sizes); let at = 0; for (const k of turn) { out.set(a.subarray(from[k], from[k + 1]) as never, at); at += sizes[k]; } return out; }, each = (n: number) => turn.map(() => n);
    const shots = this.shots.length ? joined(this.shots) : undefined, holes = this.holes.length ? joined(this.holes) : undefined; this.shots = []; this.holes = []; if (holes) for (let o = 1; o < holes.length; o += 18) holes[o] = holes[o] === 0 ? 1 : holes[o] === 1 ? 0 : holes[o];
    const ruts = this.ruts.length ? strung(this.ruts) : undefined, whole = this.whole; this.ruts = []; this.whole = false;
    return { type: 'snapshot', ...more, ruts, whole, at: q.at, rate: q.rate, load: q.load, behind: q.behind, stats: q.stats, forces: q.forces, race: q.race, drag: q.drag, derby: q.derby, pursuit: q.pursuit && turned(q.pursuit), cables: q.cables && [q.cables[1] ?? undefined, q.cables[0] ?? undefined], fuel: q.fuel && [q.fuel[1], q.fuel[0]], flames: swapped(q.flames), leaks: q.leaks, water: q.water && [q.water[1] ?? undefined, q.water[0] ?? undefined], brigade: q.brigade, signals: q.signals && [q.signals[1] ?? undefined, q.signals[0] ?? undefined], doors: q.doors && [q.doors[1] ?? undefined, q.doors[0] ?? undefined], fire: q.fire, tanks: q.tanks && [q.tanks[1], q.tanks[0]], asleep: turn.map(k => q.asleep[k]), brakes: turn.map(k => q.brakes[k]), spin: turn.flatMap(k => q.spin.slice(k * 4, k * 4 + 4)), skids: swap(q.skids, each(4)), soil: q.soil && (q.soil.length === turn.length * 4 ? swap(q.soil, each(4)) : undefined), pos: swap(q.pos, z.nodes.map(n => n * 3)), strain: swap(this.strain, z.beams), parts: turn.map(k => this.parts[k]), impacts: swap(this.impacts, each(IMPACT)), stirred: this.stirred, shots, holes, aboard: [], slots: [], ...q.town } as Snapshot;
  }
}

const num = (v: unknown, a: number, b: number, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or);
/** What the guest's driver does, as far as it makes sense. Setups are looked at elsewhere. */
export function moveOf(m: any): Exclude<MateMove, { type: 'aids' }> | undefined {
  if (!m || typeof m !== 'object') return; const c = m.controls ?? {};
  if (m.type === 'controls') return { type: 'controls', controls: { gas: num(c.gas, 0, 1), brake: num(c.brake, 0, 1), steer: num(c.steer, -1, 1), handbrake: num(c.handbrake, 0, 1), boost: num(c.boost, 0, 1), limit: num(c.limit, 0, 1), blink: Math.round(num(c.blink, 0, 3)), ...(c.doors === 1 ? { doors: 1 } : {}), lights: num(c.lights, 0, 2), ...(typeof c.look === 'number' ? { look: num(c.look, -7, 7) } : {}), ...(c.tailWay ? { tailWay: Math.round(num(c.tailWay, 0, 4)), tail: num(c.tail, -1, 1) } : {}), ...(c.low === 1 ? { low: 1 } : {}) } as Controls };
  if (m.type === 'smooth') return { type: 'smooth', how: m.how === 'mouse' ? 'mouse' : !!m.how }; if (m.type === 'brakes') return { type: 'brakes', power: num(m.power, 0.25, 2, 1) }; if (m.type === 'breakdowns') return { type: 'breakdowns', on: !!m.on }; if (m.type === 'fuel') return { type: 'fuel', on: !!m.on, haste: num(m.haste, 1, 30, 10) }; if (m.type === 'fill') return { type: 'fill', on: !!m.on }; if (m.type === 'shift') return { type: 'shift', up: m.up > 0 ? 1 : -1 };
  if (m.type === 'cable') { const at = (l: any) => [0, 1, 2].map(k => num(l?.[k], -5000, 5000)); if (m.does === 'look' || m.does === 'hook') return { type: 'cable', does: m.does, from: at(m.from), to: at(m.to) }; if (m.does === 'reel') return { type: 'cable', does: 'reel', way: Math.sign(num(m.way, -1, 1)) }; return ['nearest', 'drop', 'blind'].includes(m.does) ? { type: 'cable', does: m.does } as { type: 'cable' } & CableMove : undefined; }
  if (m.type === 'gun') return { type: 'gun', turn: num(m.turn, -1, 1), lift: num(m.lift, -1, 1), fire: !!m.fire, kind: m.kind ? 1 : 0, stable: !!m.stable, hold: !!m.hold, ...(m.at ? { at: { way: num(m.at.way, -1e3, 1e3), up: num(m.at.up, -2, 2) } } : {}) };
}
