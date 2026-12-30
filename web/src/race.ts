// Races: opponents who follow the racing line, brake for the bends, overtake, defend and get back on the road after a crash.
// The ones near the player are real cars of beams, driven through their pedals; the others glide along the same line. In the city the streets stay open: there they weave through the traffic. No graphics here.
import { LANE } from './presets.ts';
import { at, find, holdOf, pull, speeds, spot, STEP, type Able, type Course } from './courses.ts';
import { shapeOf, type Shape } from './fleet.ts';
import { carOf } from './garage/index.ts';
import { groundAt, HIGHWAY, RAMP, type Land } from './land.ts';
import { levelAt } from './city.ts';
import { PACK, type Thing } from './traffic.ts';
import type { CarFile, Controls, Place, Sim, SlotCar } from './sim.ts';
import { cleaned, power, type Upgrades } from './upgrades.ts';
import { adapt, tuneOf, vehicleOf, type Setup } from './vehicles.ts';

export const MOST_RIVALS = 11;
/** Most opponents that are real at the same time. */
export const REAL_RIVALS = 7;
const REAL_IN_TOWN = 5; // where the traffic needs some too
export const RACERS = ['sedan', 'hatch', 'suv', 'sports', 'rally', 'proto', 'buggy', 'limo', 'pickup', 'truck', 'muscle', 'van'];
/** What the opponents' cars are tuned to. */
export const CLASSES: { id: string; name: string; about: string; more: Upgrades }[] = [
  { id: 'stock', name: 'Standard', about: 'As they were built', more: {} },
  { id: 'street', name: 'Street', about: 'About 20% more power, sport tires', more: { engine: 'chip', gearbox: 'quick', tires: 'sport', height: -15, spring: 120, damping: 110 } },
  { id: 'track', name: 'Track', about: '45% more power, slicks, lighter', more: { engine: 'cams', gearbox: 'race', diff: 'sport', tires: 'slick', height: -30, spring: 160, damping: 135, barF: 150, barR: 150, weight: -8 } },
  { id: 'extreme', name: 'Extreme', about: 'Big turbo, slicks, as light as can be', more: { engine: 'turbo', gearbox: 'race', diff: 'sport', tires: 'slick', height: -30, spring: 170, damping: 140, barF: 150, barR: 150, weight: -12 } },
  { id: 'offroad', name: 'Off-road', about: 'All-terrain tires, raised', more: { engine: 'chip', diff: 'sport', tires: 'rough', height: 25, spring: 95, damping: 110 } },
];
export const COATS = ['#1f5fa8', '#f0b90b', '#2f7a45', '#e2700f', '#e9e8e2', '#6b3f94', '#1f9d9a', '#1c1e21', '#d8568f', '#8d9399', '#7a4a21'];
export const NAMES = ['Vega', 'Lindqvist', 'Okafor', 'Moreau', 'Tanaka', 'Rossi', 'Novak', 'Hale', 'Brandt', 'Silva', 'Keller'];

export interface Rival { name: string; vehicle: string; more: Upgrades; coat: number; color?: string }
/** `aggression`: 0 polite to 1 ruthless. `place`: of the player on the grid, 0 is the front. `kinds`: what was chosen, to tell races apart. */
export interface RaceSetup { course: string; laps: number; rivals: Rival[]; aggression: number; place: number; mate?: string } // mate: what a second player drives. In the results they are number 0, and nobody else takes part
export function rivalsOf(count: number, vehicles: string[], tuning: string, mine: { vehicle: string; more?: Upgrades }): Rival[] {
  const cars = vehicles.length ? vehicles : [RACERS.includes(mine.vehicle) ? mine.vehicle : 'sedan'];
  return Array.from({ length: Math.min(MOST_RIVALS, count) }, (_, i) => {
    const vehicle = cars[i % cars.length], id = tuning === 'mixed' ? CLASSES[(i * 2 + 1) % 4].id : tuning, more = tuning === 'mine' ? { ...mine.more, tireSize: undefined, tireWide: undefined } : (CLASSES.find(c => c.id === id) ?? CLASSES[0]).more;
    return { name: NAMES[i], vehicle, more: cleaned(vehicleOf(vehicle), more), coat: i };
  });
}
export const setupOf = (r: Rival): Setup => ({ vehicle: r.vehicle, aids: 'all', manual: false, more: Object.keys(r.more).length ? r.more : undefined });
export const raceSlots = (rivals: Rival[]): SlotCar[] => rivals.map(r => ({ vehicle: r.vehicle, car: carOf(r.vehicle, 'basic'), setup: setupOf(r) }));
/** What makes two opponents' cars stand the same way: these need to be settled only once. */
export const buildOf = (r: Rival) => r.vehicle + JSON.stringify(setupOf(r).more ?? {});

/** How much room a car needs on a course. Those with a shape of their own are taken for sedans, as the opponents have learned it. */
const sizeFor = (vehicle: string) => shapeOf(['pickup', 'bus', 'firetruck', 'limo', 'rally', 'buggy', 'proto', 'muscle', 'van', 'towtruck'].includes(vehicle) ? 'sedan' : vehicle);
/** What a car can do, from its numbers for the physics. */
export function ableOf(vehicle: string, more?: Upgrades): Able {
  const v = vehicleOf(vehicle), t = tuneOf(v, { aids: 'all', manual: false, more }), kg = v.body.mass * (1 + (more?.weight ?? 0) / 100), G = 9.81;
  const grip = Math.min(t.gripF, t.gripR), tip = v.body.cog > 0.8 ? 0.55 : 9, hold = Math.min(grip * 0.86, tip) * G, drive = t.driveF > 0 && t.driveF < 1 ? 1 : t.driveF ? 0.55 : 0.68;
  return { bend: hold, stop: Math.min(grip * 0.8 * G, 1.2 * t.brakes / kg / sizeFor(vehicle).radius, tip * 1.3 * G), go: Math.min(grip * drive * 0.9 * G, v.body.mass > 5000 ? 2.6 : 99), power: power(v, more ?? {}) * 735.5 * 0.68 / kg, drag: (t.drag + 0.05) / kg, top: Math.min(more?.engine === 'turbo' ? 74 : 95, t.redline * 0.985 * Math.PI / 30 / (t.final * t[`gear${t.gears}`]) * sizeFor(vehicle).radius), loose: clamp(t.loose, 0, 1), press: Math.max(0, -(t.liftF + t.liftR)) * grip * 0.8 / kg };
}
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const GRIP: Record<number, number> = { 0: 1, 1: 0.72, 7: 0.34, 8: 0.13 }; // on wet, snowy and icy roads, see GROUNDS

/** One opponent. The first fields have the meaning they have in `Driver` of traffic.ts. */
export class Racer {
  id = 0; rival: Rival; shape: Shape; able: Able; more: number;      // more: how aggressive this one is, 0 to 1
  s = 0; e = 0; aside = 0; goal = 0; v = 0; px = 0; py = 0; hx = 1; hy = 0; turn = 0; steer = 0; spin = 0;
  slot = -1; real = 0; replaced = 0; paint = 0; kind = 0; pz = 0; waited = 0; shove = 0; // the last three only in the city: how high it is, s it has stood behind others, and s it pushes them out of the way
  fast: Float64Array; calm: Float64Array;                            // speeds on the racing line and along the middle of the road
  skill = 1; done = 0; jammed = false; out = false; slide = 0; hurt = false; stuck = 0; back = 0; tries = 0; flat = 0; bold = 0; near = -1; brakes = 0; passing = 0; want = 0; calmFor = 0; aim = 0; up = 1; red = 0; // the last: s its brake lights will still be on
  constructor(rival: Rival, able: Able, more: number, fast: Float64Array, calm: Float64Array) { this.rival = rival; this.shape = sizeFor(rival.vehicle); this.able = able; this.more = more; this.fast = fast; this.calm = calm; }
}
/** Whoever is on the road, in the course's own measures. */
interface One { s: number; e: number; v: number; vs: number; shape: Shape; who?: Racer; ve: number }

/** The same on an open street, for cars that point anywhere. `ve`: m/s to the left. `front`, `back`: from its middle to its ends along the course, and `half` across it. */
interface Near { s: number; e: number; vs: number; ve: number; front: number; back: number; half: number; who?: Racer }

export interface Standing { who: number; laps: number; s: number; gap?: number; time?: number; out: boolean; hunted?: boolean } // who: -1 the player, else the opponent. gap: s behind the first
export interface RaceState { phase: 'grid' | 'race' | 'over'; count: number; time: number; order: Standing[]; place: number; lap: number; laps: number; lost: boolean; wrong: boolean; left: number; done?: number; best?: number; last?: number; waits?: boolean; busted?: boolean } // busted: stopped by the police, and out of the race. waits: for the other player's computer

type Player = ReturnType<typeof player>;
const player = (vehicle: string) => ({ s: 0, e: 0, v: 0, all: 0, far: 0, px: 1e9, py: 1e9, done: 0, out: false, lost: false, wrong: 0, lap: 0, since: 0, best: undefined as number | undefined, last: undefined as number | undefined, shape: shapeOf(vehicle) });
const COUNT = 4, ROW = 8.5; // s before the start, and m between two places on the grid
export class Race {
  readonly course: Course; readonly setup: RaceSetup; readonly racers: Racer[];
  time = -COUNT; private seed = 7; private tick = 0; private land: Land; private wet = 1;
  /** The player: how far they have come, in all, and when they finished. */
  me = player('sedan'); mate?: Player; waits = false;
  /** The device cannot keep up: fewer real cars. */
  tired = false; private limit = REAL_RIVALS; private relief = 0;
  private settled: Float32Array[]; private frames: { at: number; on: number; left: number }[];
  /** On streets with traffic. */
  readonly open: boolean; private base: number; private near?: Nearby;
  /** Everybody else on those streets, given by the caller, whether there are many, and which opponent the police are after. */
  around: Thing[] = []; hunted = -1; private dense = true;
  /** `settled`: for each opponent, node places of its car standing on level ground, see `settle` in traffic.ts. `base`: how many cars of the traffic come before theirs in the physics. */
  constructor(course: Course, land: Land, setup: RaceSetup, settled: Float32Array[], vehicle = 'sedan', seed = 7, base = 0) {
    this.open = !!course.def.city; this.base = base; if (this.open) { this.near = new Nearby(course); this.limit = REAL_IN_TOWN; }
    this.course = course; this.land = land; this.setup = setup; this.settled = settled; this.seed = seed; this.me.shape = sizeFor(vehicle);
    this.frames = setup.rivals.map((r, k) => { const { car } = raceSlots([r])[0], [f, b] = [car.frame.front, car.frame.back].map(id => car.nodes.findIndex(n => n.id === id) * 3), s = settled[k]; return { at: f, on: (s[f] + s[b]) / 2, left: (s[f + 1] + s[b + 1]) / 2 }; });
    const builds = [...new Set(setup.rivals.map(r => r.vehicle))];
    this.racers = setup.rivals.map((r, i) => {
      const more = clamp(setup.aggression + (this.dice() - 0.5) * 0.24, 0, 1), c = new Racer(r, ableOf(r.vehicle, r.more), more, new Float64Array(0), new Float64Array(0));
      c.id = i; c.paint = r.coat; c.kind = builds.indexOf(r.vehicle); c.skill = 0.985 + 0.03 * this.dice(); return c;
    });
    this.plan();
    let row = 0; for (const c of this.racers) { if (row === setup.place) row++; const g = this.grid(row++); c.s = g.s; c.e = g.e; c.aside = this.course.def.strip ? g.e : 0; c.goal = c.e; this.pose(c); }
    if (setup.mate) this.mate = player(setup.mate); [this.me, this.mate].forEach((m, k) => { if (!m) return; const g = this.grid(this.setup.place + k); m.s = g.s; m.e = g.e; m.all = m.far = g.s - course.start; });
  }
  private dice() { this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0; return (this.seed >>> 4) % 1e6 / 1e6; }
  /** How fast everybody can take the course: most of what the car can do, more of it the more aggressive the driver. */
  private plan() {
    const { course: c } = this, made = new Map<string, [Float64Array, Float64Array]>(), middle: Course = { ...c, bend: middleBends(c) };
    for (const r of this.racers) {
      const share = (0.76 + 0.15 * r.more) * r.skill * (c.def.race ? 1 : 0.95), dares = this.open && this.dense ? (kind: number) => (kind === HIGHWAY ? 50 + 16 * r.more : kind === RAMP ? 32 : 24 + 15 * r.more) : undefined, key = JSON.stringify([buildOf(r.rival), share]); let two = made.get(key);
      if (!two) made.set(key, two = [speeds(c, r.able, share, this.wet, dares), speeds(middle, r.able, share, this.wet, dares)]);
      [r.fast, r.calm] = two;
    }
  }
  weather(kind: number) { const wet = GRIP[kind] ?? 1; if (wet !== this.wet) { this.wet = wet; this.plan(); } }
  /** Whether there is traffic: where there is, nobody goes as fast as they could. */
  busy(on: boolean) { if (on !== this.dense) { this.dense = on; if (this.open) this.plan(); } }
  /** Where row `k` of the grid is: two next to each other, one a little behind. */
  private grid(k: number) { if (this.course.def.strip) return { s: this.course.start - 3, e: k % 2 ? LANE : -LANE }; if (this.open) { const C = this.course, i = at(C, Math.round(C.start / STEP) - 4), mid = (C.lo[i] + C.top[i]) / 2, side = Math.min(1.75, (C.top[i] - C.lo[i]) * 0.36); return { s: C.start - 6 - k * ROW * 0.82, e: mid + (k % 2 ? -side : side) }; } const half = at(this.course, -4), side = Math.min(2.6, this.course.half[half] * 0.72); return { s: this.course.start - 6 - k * ROW * 0.82, e: k % 2 ? -side : side }; }
  /** Where the player starts. */
  get start() { return this.startOf(0); }
  startOf(k: number): Place { const g = this.grid(this.setup.place + k), p = spot(this.course, g.s, g.e); return { x: p.x, y: p.y, heading: Math.atan2(p.hy, p.hx), ...this.level(g.s) }; }
  /** About how high a place in the city is: there may be a bridge above it. */
  private level(s: number) { return this.open ? { z: this.course.z[at(this.course, Math.round(s / STEP))] } : {}; }
  /** Where the player gets back on the road after a repair: where they were last on the course. */
  get resume() { return this.resumeOf(0); }
  resumeOf(k: number): Place { if (this.time < 0) return this.startOf(k); const m = k ? this.mate! : this.me, o = k ? this.me : this.mate, near = !!o && Math.abs(o.s - m.s) < 8, s = m.s, p = spot(this.course, s, this.open ? this.lineAt(s) : near ? (m.e > o.e || (m.e === o.e && !k) ? 1.7 : -1.7) : clamp(m.e, -1.5, 1.5)); return { x: p.x, y: p.y, heading: Math.atan2(p.hy, p.hx), ...this.level(s) }; }
  /** The police have stopped somebody: the player, or opponent `k`. That was their race. */
  caught(k = -1) { if (k < 0) { if (!this.me.done && this.time > 0) this.me.out = true; } else if (this.racers[k]) this.racers[k].out = true; }
  /** What the player's pedals do: nothing before the start. */
  held(c: Controls): Controls { return this.time < 0 ? { ...c, gas: 0, brake: 0, handbrake: 1 } : c; }
  /** The world has been built anew: nobody is real any more. The player stands on the road now, where they were driving: whoever comes from behind gets the room to stop. */
  rejoin() {
    for (const c of this.racers) if (c.slot >= 0) { c.slot = -1; c.calmFor = 0; if (c.hurt) c.v = Math.min(c.v, 8); } if (this.time < 0) return;
    const { long, loop } = this.course, back = (c: Racer, m: Player) => { const d = m.s - c.s; return loop ? d - Math.round(d / long) * long : d; };
    for (const m of this.mate ? [this.me, this.mate] : [this.me]) { let room = 9; for (const c of this.racers.filter(c => !c.out && back(c, m) > -5 && back(c, m) < 150).sort((a, b) => back(a, m) - back(b, m))) { const d = back(c, m), gap = Math.max(d, room); c.s -= gap - d; c.v = Math.min(c.v, Math.sqrt(9 * (gap - room + 0.5))); room = gap + 7; this.pose(c); } }
  }

  step(dt: number, sim?: Sim) {
    if (this.waits) return; const { course: C } = this; this.tick++; this.time += dt;
    if (this.tired) { this.relief = 0; if (this.tick % 60 === 0) this.limit = Math.max(3, this.limit - 1); } else if ((this.relief += dt) > 20) { this.relief = 0; this.limit = Math.min(this.open && this.dense ? REAL_IN_TOWN : REAL_RIVALS, this.limit + 1); }
    const all: One[] = [];
    if (sim && this.mate) this.follow(sim, dt, this.mate, 1);
    if (sim) { this.follow(sim, dt); all.push({ s: this.me.s, e: this.me.e, v: this.me.v, vs: this.me.v, ve: 0, shape: this.me.shape }); }
    for (const c of this.racers) { if (c.slot >= 0 && sim) this.sense(c, sim); if (!c.out || c.slot >= 0) all.push({ s: c.s, e: c.e, v: c.v, vs: c.v, ve: 0, shape: c.shape, who: c }); }
    const some = this.open && this.tick % 2 === 0 ? this.neighbours(all) : [];
    this.racers.forEach((c, k) => {
      if (c.out) { if (c.slot >= 0 && sim) { sim.drive(c.slot, { gas: 0, brake: 0, steer: 0, handbrake: 1 }); if (this.away(c) > 150) this.free(c, sim); } return; }
      if (this.open) { if ((this.tick / 2 + k) % 2 === 0) this.weave(c, some, dt * 4); } else if ((this.tick + k) % 4 === 0) this.think(c, all, dt * 4);
      if (c.slot >= 0 && sim) this.pedals(c, sim, dt); else this.glide(c, dt);
      const total = this.total(c); if (!c.done && this.time > 0 && total >= this.length) c.done = this.time;
    });
    if (sim && this.tick % 5 === 0) this.choose(sim);
    void C;
  }
  /** m from the start to the finish. */
  get length() { return this.course.loop ? this.course.long * this.setup.laps : this.course.finish - this.course.start; }
  total(c: Racer) { return c.s - this.course.start; }
  private away(c: Racer) { return Math.hypot(c.px - this.me.px, c.py - this.me.py); }

  /** Where the player is on the course. */
  private follow(sim: Sim, dt: number, m = this.me, car = 0) {
    const w = sim.of(car), l = Math.hypot(w.hx, w.hy) || 1, C = this.course, was = m.s; m.px = w.x; m.py = w.y;
    if (!Number.isFinite(w.x + w.y)) return;
    const f = find(C, w.x, w.y, was, m.lost ? (this.open ? 260 : 90) : 45), i = f.i, [hx, hy] = way(C, i); m.lost = f.d > 40; m.v = Math.hypot(w.vx, w.vy);
    if (!m.lost) {
      let step = f.s - (C.loop ? ((was % C.long) + C.long) % C.long : was); if (C.loop) step -= Math.round(step / C.long) * C.long;
      m.s += step; m.e = f.e; m.all += step; m.far = Math.max(m.far, m.all);
    }
    m.wrong = m.v > 4 && (w.vx * hx + w.vy * hy) < -m.v * 0.5 && w.hx * hx / l + w.hy * hy / l < 0 ? m.wrong + dt : 0;
    if (this.time > 0 && !m.done && !m.out) {
      const laps = Math.floor(m.far / (C.loop ? C.long : this.length)); if (laps > m.lap && m.far > 0) { const t = this.time - m.since; m.last = t; m.best = Math.min(m.best ?? 1e9, t); m.since = this.time; m.lap = laps; }
      if (m.far >= this.length) m.done = this.time;
    }
  }
  private sense(c: Racer, sim: Sim) {
    const w = sim.where(c.slot), l = Math.hypot(w.hx, w.hy) || 1, { on, left } = this.frames[c.id], C = this.course;
    if (!Number.isFinite(w.x + w.y + w.vx)) { this.free(c, sim); c.v = 0; return; } // must not happen, but would spoil everything
    c.hx = w.hx / l; c.hy = w.hy / l; c.px = w.x - on * c.hx + left * c.hy; c.py = w.y - on * c.hy - left * c.hx; c.v = w.vx * c.hx + w.vy * c.hy; c.up = w.up; if (this.open) c.pz = sim.heightOf(sim.carCount + c.slot) - 0.45;
    const f = find(C, c.px, c.py, c.s, 30); let step = f.s - (C.loop ? ((c.s % C.long) + C.long) % C.long : c.s); if (C.loop) step -= Math.round(step / C.long) * C.long; c.s += step; c.e = f.e;
    c.slide = Math.hypot(w.vx, w.vy) > 4 ? Math.atan2(c.hx * w.vy - c.hy * w.vx, Math.max(c.v, 0.1)) : 0;
    if (w.g > 0.5 && w.touched) c.hurt = true;
  }

  /** The speed this driver means to have at `s`, on the line they are on. */
  private wish(c: Racer, s: number) {
    const f = s / STEP, i = at(this.course, Math.floor(f)), j = at(this.course, i + 1), u = f - Math.floor(f), off = clamp(Math.abs(c.aside) / 3, 0, 1), one = (k: number) => c.fast[k] + (Math.min(c.fast[k], c.calm[k]) - c.fast[k]) * off;
    return one(i) + (one(j) - one(i)) * u;
  }
  private lineAt(s: number) { const f = s / STEP, i = at(this.course, Math.floor(f)), j = at(this.course, i + 1), u = f - Math.floor(f); return this.course.line[i] + (this.course.line[j] - this.course.line[i]) * u; }
  private halfAt(s: number) { return this.course.half[at(this.course, Math.round(s / STEP))]; }
  /** On the road there: `e`, but no farther to a side than a car may be. */
  private inside(s: number, e: number) { const i = at(this.course, Math.round(s / STEP)); return clamp(e, this.course.lo[i], this.course.hi[i]); }

  // --- Open streets ----------------------------------------------------------------------------------------------------
  /** Everybody on or near the course, in its own measures. */
  private neighbours(all: One[]): Near[] {
    const C = this.course, out: Near[] = all.map(o => { const s = o.shape; return { s: o.s, e: o.e, vs: o.vs, ve: 0, front: s.nose, back: s.tail, half: s.side, who: o.who }; });
    for (const t of this.around) {
      const i = this.near!.at(t.x, t.y); if (i < 0 || (t.z !== undefined && Math.abs(t.z - C.z[i]) > 3.5)) continue;
      const [hx, hy] = way(C, i), dx = t.x - C.x[i], dy = t.y - C.y[i], on = Math.abs(t.hx * hx + t.hy * hy), off = Math.abs(t.hx * hy - t.hy * hx), { nose, tail, side } = t.shape, same = t.hx * hx + t.hy * hy > 0;
      out.push({ s: i * STEP + dx * hx + dy * hy, e: hx * dy - hy * dx, vs: t.vx * hx + t.vy * hy, ve: hx * t.vy - hy * t.vx, front: on * (same ? nose : tail) + off * side, back: on * (same ? tail : nose) + off * side, half: side * on + (nose + tail) / 2 * off });
    }
    return out;
  }
  /** Picks a way through the traffic: tries places from one side of the road to the other, sees whom it would meet on the way there and how fast it could go, and takes the best. */
  private weave(c: Racer, all: Near[], dt: number) {
    const C = this.course, m = c.more, v = Math.max(c.v, 4), i = at(C, Math.round(c.s / STEP)), j = at(C, Math.round((c.s + v * 0.7) / STEP)), lo = Math.max(C.lo[i], C.lo[j]), hi = Math.max(lo, Math.min(C.hi[i], C.hi[j]));
    const ideal = clamp(this.lineAt(c.s + 6 + c.v * 0.35), lo, hi), wish = this.wish(c, c.s + 8), quick = Math.min(3.8, 0.4 + v * 0.13), stop = c.able.stop * 0.65 * this.wet, far = 30 + v * 3.4, { nose, tail, side } = c.shape, list: { o: Near; front: number; t1: number; t2: number; need: number }[] = [];
    let standing = false; // somebody right ahead who does not move
    for (const o of all) {
      if (o.who === c) continue; let d = o.s - c.s; if (C.loop) d -= Math.round(d / C.long) * C.long; if (d < -40 || d > far + Math.max(0, -o.vs) * 2) continue;
      const front = d - o.back - nose, rear = d + o.front + tail, w = v - o.vs, need = o.half + side + (o.who ? 0.5 - 0.3 * m : 0.75 - 0.4 * m); let t1: number, t2: number; // when it is beside this car: from its tail at the nose to its nose at the tail
      if (Math.abs(w) < 0.4) { if (rear < 0 || front > 3) continue; t1 = 0; t2 = 3; } else if (w > 0) { if (rear < 0) continue; t1 = Math.max(0, front / w); t2 = rear / w; } else { if (front > 1) continue; t1 = rear < 0 ? rear / w : 0; t2 = Math.min(front, 0) / w; if (t1 > 1.6) continue; }
      if (t1 > 6) continue; if (o.vs < 1 && Math.abs(o.ve) < 1 && front > -1 && front < 9 && Math.abs(o.e - c.e) < need) standing = true; list.push({ o, front, t1, t2: Math.min(t2, t1 + 3), need });
    }
    const own = (e: number, t: number) => c.e + clamp(e - c.e, -quick * t, quick * t), theirs = (o: Near, t: number) => (o.who ? o.e + clamp(o.who.goal - o.e, -2 * t, 2 * t) : Math.abs(o.ve) > 0.6 ? o.e + o.ve * t : o.e);
    let best = -1e9, goal = ideal, limit = 0, free = false; const n = Math.max(1, Math.ceil((hi - lo) / 0.6));
    for (let k = -2; k <= n; k++) {
      const e = k === -2 ? ideal : k === -1 ? clamp(c.goal, lo, hi) : lo + (hi - lo) * k / n; let most = 99, cost = Math.abs(e - ideal) * 0.3 + Math.abs(e - c.goal) * 0.4 + (e > C.top[j] + 0.3 ? 2.5 + 5 * (1 - m) : 0), open = true;
      for (const { o, front, t1, t2, need } of list) {
        const a = own(e, t1) - theirs(o, t1), b = own(e, t2) - theirs(o, t2), near = a * b < 0 ? 0 : Math.min(Math.abs(a), Math.abs(b)); if (near > need) { if (near < need + 0.5) cost += need + 0.5 - near; continue; }
        if (front > 0) {
          const back = 0.8 + (o.vs < 1 ? 1.2 : (1 - m) * 2 + v * (0.04 + 0.16 * (1 - m))), gap = o.vs < -1 ? front * v / (v - o.vs) : front; let q = Math.sqrt(Math.max(0, o.vs) ** 2 + 2 * stop * Math.max(0, gap - back)); if (o.vs > 1 && front < back) q = Math.max(0, o.vs - 2);
          const aside = Math.abs(e - o.e) > need; if (o.vs < 1 && Math.abs(o.ve) < 1 && aside && front > 1.6) q = Math.max(q, 3); if (!aside && front < 40) open = false; // creeps round somebody who stands there
          most = Math.min(most, q); if (o.vs < -1) cost += 6 + 60 / (4 + front);
        } else { cost += t1 > 0 ? 3 + 4 * (1 - m) : 12 + 4 * (need - near); if (Math.abs(a) < need && Math.abs(e - o.e) < need) open = false; }
      }
      const score = Math.min(most, wish) - cost; if (score > best) { best = score; goal = e; limit = most; free = open; }
    }
    c.jammed = standing && free && c.v < 1 && limit < 1 && !c.done; // the way past is free, but not from here
    c.waited = c.v < 1 && limit < 1 && this.time > 0 && !c.done ? c.waited + dt : Math.max(0, c.waited - dt * (c.v > 6 ? 2 : 0)); if (c.waited > 13) { c.waited = 0; c.shove = 3.5; } // enough: out of the way
    if (c.shove > 0) { c.shove -= dt; c.jammed = false; limit = Math.max(limit, 5); }
    if (this.time < 3 && c.v < 14) goal = c.e + clamp(goal - c.e, -0.8, 0.8); // nobody cuts across the grid
    c.want = limit; c.goal = goal; c.aim = goal - ideal;
  }

  /** Where on the road to drive, and how fast because of others. */
  private think(c: Racer, all: One[], dt: number) {
    if (this.course.def.strip) { c.near = -1; c.jammed = false; c.want = Infinity; c.goal = this.grid(c.id).e; c.aim = c.goal - this.lineAt(c.s); return; } // flat out, each in his lane
    const { course: C } = this, m = c.more, half = Math.min(this.halfAt(c.s), this.halfAt(c.s + 12)), ideal = clamp(this.lineAt(c.s + 6 + c.v * 0.35), -half, half), gapOf = (o: One) => { let d = o.s - c.s; if (C.loop) d -= Math.round(d / C.long) * C.long; return d; };
    c.near = -1; c.jammed = false; let limit = Infinity, goal = ideal, lo = -half, hi = half, hold = false; c.passing = Math.max(0, c.passing - dt);
    const side = (o: One) => o.shape.side + c.shape.side, room = 0.85 - 0.6 * m; // m of air left between two cars
    let ahead: One | undefined, gap = Infinity, chaser: One | undefined, close = Infinity;
    for (const o of all) {
      if (o.who === c) continue; const d = gapOf(o), long = o.shape.tail + c.shape.nose, back = o.shape.nose + c.shape.tail;
      if (d > 0 && d - long > -0.3) { // in front. In the way if the paths meet
        const free = d - long, meet = Math.abs(o.e - c.e) < side(o) + 0.25 || Math.abs(o.e - ideal) < side(o) + 0.25; if (meet && free < gap && free < 12 + c.v * 1.8) { gap = free; ahead = o; }
      } else if (d > -back - 0.6) { // beside: leave each other room
        if (o.e > c.e) hi = Math.min(hi, o.e - side(o) - room * 0.6); else lo = Math.max(lo, o.e + side(o) + room * 0.6); hold = true;
      } else if (-d - back < close && o.v > c.v - 1) { close = -d - back; chaser = o; }
    }
    if (ahead) {
      const o = ahead, closing = c.v - o.v, free = Math.max(gap, 0), slower = this.wish(c, c.s + 10) > o.v + 1.2 - m, half2 = Math.min(half, this.halfAt(c.s + 30 + c.v)), need = side(o) + room;
      // How sharp the road is where they would be side by side: polite drivers pass on the straights only.
      const bendy = Math.abs(C.bend[at(C, Math.round((c.s + free + c.v * 1.2) / STEP))]) * o.v * o.v / (c.able.bend * this.wet), dare = (c.passing > 0 || bendy < 0.25 + 0.75 * m) && this.time > 1.5 - m;
      const left = o.e + need, right = o.e - need, canL = left <= half2 + 0.15, canR = right >= -half2 - 0.15;
      if (dare && (slower || o.v < 3) && (canL || canR) && free < 8 + closing * 2.2 + c.v * (0.25 + 0.35 * m)) {
        const pick = canL && canR ? (Math.abs(c.e - left) + Math.abs(ideal - left) * 0.5 <= Math.abs(c.e - right) + Math.abs(ideal - right) * 0.5 ? left : right) : canL ? left : right; goal = pick; hold = true; c.passing = 1;
      }
      c.jammed = o.v < 1 && free < 2.6 && c.v < 1 && !c.done; // too close to steer round it: back a little first
      const aside = Math.abs(c.e - o.e) - side(o), clear = aside > 0.05 && hold; // already far enough over to go by
      if (!clear) { const want = 0.6 + (1 - m) * 3 + c.v * (0.03 + 0.22 * (1 - m)); limit = Math.max(o.v < 1 && (canL || canR) && free > 1.8 ? 2.5 : 0, o.v + (free - want) * (0.6 + 0.6 * m)); if (closing > 0) limit = Math.min(limit, Math.sqrt(Math.max(0, o.v * o.v + 2 * c.able.stop * 0.7 * this.wet * Math.max(0, free - want * 0.5)))+0.3); }
    } else if (chaser && m > 0.45 && close < 14 && !c.done && !hold && Math.abs(C.bend[at(C, Math.round(c.s / STEP))]) < 0.004 && c.v > 12) goal = ideal + clamp(chaser.e - ideal, -1, 1) * (m - 0.35) * 2; // closes the door
    if (this.time < 3 && c.v < 14 && !(ahead && ahead.v < 1)) goal = c.e + clamp(goal - c.e, -0.8, 0.8); // nobody cuts across the grid
    goal = lo > hi ? (lo + hi) / 2 : clamp(goal, lo, hi); goal = clamp(goal, -half, half);
    c.want = limit; c.goal = goal; c.aim = goal - ideal; if (!hold && !ahead) c.bold = 0;
  }
  /** Eases the way from the racing line towards where the driver wants to be, and works out the speed for it. */
  private pace(c: Racer, dt: number) {
    const quick = Math.min(4.5, 0.6 + c.v * 0.12); c.aside += clamp(c.aim - c.aside, -quick * dt, quick * dt);
    let v = Math.min(this.wish(c, c.s + c.v * 0.12), c.want);
    if (this.time < 0) v = 0;
    if (c.done) v = Math.min(v, this.course.loop ? 16 : Math.sqrt(Math.max(0, 2 * 5 * (this.course.long - 12 - c.id * 9 - c.s))));
    return v;
  }
  /** A car nobody sees up close: no pedals, just the numbers. */
  private glide(c: Racer, dt: number) {
    const v = this.pace(c, dt) * 0.955, hold = holdOf(this.course.kind[at(this.course, Math.round(c.s / STEP))], c.able.loose) * this.wet, up = pull(c.able, c.v, hold), was = c.e;
    const fast = c.v; c.v = v > c.v ? Math.min(v, c.v + up * dt) : Math.max(v, c.v - c.able.stop * hold * dt); c.red = fast - c.v > 1.5 * dt ? 0.25 : c.red - dt; if (this.time < 0) return;
    c.s += c.v * dt; const to = this.inside(c.s, this.lineAt(c.s) + c.aside); c.e = c.v < 14 ? was + clamp(to - was, -c.v * 0.18 * dt, c.v * 0.18 * dt) : was + clamp(to - was, -5 * dt, 5 * dt);
    c.spin += c.v * dt / c.shape.radius; this.pose(c, c.v > 1 ? clamp((c.e - was) / Math.max(c.v * dt, 1e-3), -0.2, 0.2) : 0);
  }
  private pose(c: Racer, slant = 0) {
    const p = spot(this.course, c.s, c.e), g = spot(this.course, c.s + 3, c.e), base = c.shape.front - c.shape.rear, l = Math.hypot(1, slant); c.px = p.x; c.py = p.y; c.hx = (p.hx - p.hy * slant) / l; c.hy = (p.hy + p.hx * slant) / l;
    const bend = Math.asin(clamp(p.hx * g.hy - p.hy * g.hx, -1, 1)) / 3; c.steer = clamp(Math.atan(base * bend), -0.6, 0.6); c.turn = c.v * bend; if (this.open) { const f = c.s / STEP, i = Math.floor(f), Z = this.course.z, a = Z[at(this.course, i)]; c.pz = a + (Z[at(this.course, i + 1)] - a) * (f - i); }
  }

  /** Drives a real car. */
  private pedals(c: Racer, sim: Sim, dt: number) {
    const C = this.course, { front, rear } = c.shape, base = front - rear, v = Math.max(0, c.v);
    if (this.time < 0) { c.red = 0.25; sim.drive(c.slot, { gas: 0, brake: 0.4, steer: 0, handbrake: 1 }); return; }
    if (c.up < 0.35) { c.flat += dt; if (c.flat > 4) c.out = true; } else c.flat = 0;
    let target = this.pace(c, dt);
    // Stuck: back a bit, the other way round, and on again. After a few tries a hand from the marshals, once.
    const heading = way(C, find(C, c.px, c.py, c.s, 12).i), facing = c.hx * heading[0] + c.hy * heading[1];
    if (c.back > 0) { c.back -= dt; c.red = 0; const turned = c.hx * heading[1] - c.hy * heading[0]; sim.drive(c.slot, { gas: 0, brake: c.back > 0.3 ? 0.9 : 0, steer: Math.abs(turned) < 0.3 ? 0 : -Math.sign(turned) * 0.5, handbrake: 0 }); return; }
    c.stuck = (target > 2 || c.jammed) && Math.abs(c.v) < 1 ? c.stuck + dt : Math.max(0, c.stuck - dt * (v > 6 ? 0.2 : 0));
    if (c.stuck > 1.6) { c.stuck = 0; c.tries++; c.back = 1.3 + 0.4 * this.dice(); if (c.tries > 4) { if (this.away(c) > 25 || c.tries > 6) this.lift(c, sim); } return; }
    if (v > 15) c.tries = 0;
    const i0 = at(C, Math.round(c.s / STEP)), look = 2.8 + v * 0.27 + base * 0.5, now = this.inside(c.s, this.lineAt(c.s + v * 0.05) + c.aside), s2 = c.s + look, e2 = this.inside(s2, this.lineAt(s2) + c.aside), p = spot(C, s2, e2);
    const dx = p.x - c.px, dy = p.y - c.py, turn = Math.atan2(c.hx * dy - c.hy * dx, c.hx * dx + c.hy * dy), dist = Math.max(4, Math.hypot(dx, dy)); let wanted = Math.atan(2 * base * Math.sin(clamp(turn, -1.5, 1.5)) / dist) * (1 + v * v * 0.0003) + clamp(now - c.e, -1.5, 1.5) * 0.7 / (v + 8);
    if (Math.abs(c.slide) > 0.1) wanted += c.slide * 0.7; // into the skid
    const lock = 0.56; c.steer += clamp(clamp(wanted, -lock, lock) - c.steer, -3.2 * dt, 3.2 * dt);
    if (c.e > C.hi[i0] + 2.2 || c.e < C.lo[i0] - 2.2) target = Math.min(target, 15); // off the road: gently back
    if (facing < 0.3) target = Math.min(target, 5);
    const hold = holdOf(C.kind[at(C, Math.round(c.s / STEP))], c.able.loose) * this.wet, next = Math.min(this.wish(c, c.s + v * 0.12 + 6), c.want), plan = (next * next - target * target) / 12, over = v - target; // plan: m/s2 the line asks for
    const slip = clamp(1 - (Math.abs(c.slide) - 0.08) * 5, 0, 1), side = Math.min(1, v * v * Math.max(Math.abs(C.bend[at(C, Math.round(c.s / STEP))]), Math.min(0.05, Math.abs(Math.tan(c.steer)) / base - 0.004)) / (c.able.bend * hold)), spare = Math.sqrt(Math.max(0.12, 1 - side * side * 0.8));
    const gas = over < 0.4 ? clamp(0.35 + v * 0.004 - over * 0.6, 0, 1) * spare * slip : 0, brake = over > 0.5 || (plan < -2 && over > -0.4) ? clamp((Math.max(0, -plan) + over * 1.6) / Math.max(4, c.able.stop) * 0.75, 0, 1) * (0.35 + 0.65 * spare) : 0;
    c.red = brake > 0.04 && v > 0.3 ? 0.25 : c.red - dt; sim.drive(c.slot, { gas: brake > 0 ? 0 : gas, brake: v > 0.3 ? brake : target < 0.3 ? 0 : 0, steer: c.steer, handbrake: target < 0.3 && v < 1 ? 1 : 0 });
  }
  /** Marshals put a car that is stuck back on the road, or take it away if it is only in the way there. */
  private lift(c: Racer, sim: Sim) { this.free(c, sim); c.tries = 0; c.stuck = 0; c.hurt = false; c.v = 0; c.e = this.open ? this.lineAt(c.s) : clamp(this.lineAt(c.s), -1, 1); c.aside = 0; c.replaced++; this.pose(c); c.calmFor = -0.5; }

  private free(c: Racer, sim: Sim) { if (c.slot < 0) return; sim.away(c.slot); c.slot = -1; c.spin = 0; }
  /** The nearest ones are real, a few at a time. */
  private choose(sim: Sim) {
    const near = this.racers.filter(c => !c.out || c.slot >= 0).map(c => ({ c, d: this.away(c) - (c.slot >= 0 ? 12 : 0) - (c.hurt && c.slot >= 0 ? 25 : 0) })).sort((a, b) => a.d - b.d);
    near.forEach(({ c, d }, k) => {
      if (c.slot >= 0 && (k >= this.limit || d > 150)) { if (Math.abs(c.slide) < 0.1 || d > 60) { this.free(c, sim); c.hurt = false; } }
    });
    let n = this.racers.reduce((q, c) => q + +(c.slot >= 0), 0);
    for (const [k, { c, d }] of near.entries()) if (c.slot < 0 && !c.out && k < this.limit && n < this.limit && d < 120 && this.clear(c)) { this.makeReal(c, sim); n++; }
  }
  /** Whether nobody real stands where this one is. */
  private clear(c: Racer) { return ![{ px: this.me.px, py: this.me.py, shape: this.me.shape }, ...this.around.map(t => ({ px: t.x, py: t.y, shape: t.shape })), ...this.racers.filter(o => o !== c && o.slot >= 0)].some(o => { const dx = o.px - c.px, dy = o.py - c.py, on = Math.abs(dx * c.hx + dy * c.hy), off = Math.abs(dy * c.hx - dx * c.hy); return on < o.shape.nose + c.shape.nose + 0.3 && off < o.shape.side + c.shape.side + 0.1; }); }
  private makeReal(c: Racer, sim: Sim) {
    const { X, Z, z } = this.stand(c), Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], s = this.settled[c.id], to = new Float32Array(s.length);
    for (let i = 0; i < s.length; i += 3) for (let k = 0; k < 3; k++) to[i + k] = [c.px, c.py, z][k] + X[k] * s[i] + Y[k] * s[i + 1] + Z[k] * s[i + 2];
    const on = s[this.frames[c.id].at]; sim.put(this.base + c.id, to, [X[0] * c.v - c.hy * c.turn * on, X[1] * c.v + c.hx * c.turn * on, X[2] * c.v], c.turn);
    c.slot = this.base + c.id; c.real++; c.stuck = c.back = c.flat = 0; c.slide = 0; c.up = 1;
  }
  private stand(c: Racer) {
    const { front, rear, track } = c.shape, h = (x: number, y: number) => { const a = c.px + c.hx * x - c.hy * y, b = c.py + c.hy * x + c.hx * y; return this.open ? levelAt(this.land, a, b, c.pz + 1) : groundAt(this.land.height, a, b, G)[0]; };
    const a = h(front, track), b = h(front, -track), d = h(rear, track), e = h(rear, -track), rise = (a + b - d - e) / 2 / (front - rear), tilt = (a + d - b - e) / 4 / track;
    const l = Math.hypot(1, rise), X = [c.hx / l, c.hy / l, rise / l], ux = -c.hx * rise + c.hy * tilt, uy = -c.hy * rise - c.hx * tilt, m = Math.hypot(ux, uy, 1);
    return { X, Z: [ux / m, uy / m, 1 / m], z: (a + b + d + e) / 4 - rise * (front + rear) / 2 };
  }
  /** How many opponents are real, and all of them as the traffic sees them. */
  get reals() { return this.racers.reduce((n, c) => n + +(c.slot >= 0), 0); }
  get things(): Thing[] { return this.racers.filter(c => !c.out || c.slot >= 0).map(c => ({ x: c.px, y: c.py, z: c.pz, vx: c.hx * c.v, vy: c.hy * c.v, hx: c.hx, hy: c.hy, shape: c.shape, player: true, racing: true, slot: c.slot, id: 1 + c.id })); }
  slotOf(k: number) { const c = this.racers[k]; return c?.slot >= 0 ? c : undefined; }
  /** Everything the picture needs, as `Traffic.pack` does. */
  pack(): Float32Array {
    const out = new Float32Array(this.racers.length * PACK);
    this.racers.forEach((c, k) => { if (c.out && c.slot < 0) { out.set([1e5, 1e5, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, c.replaced, c.real, c.paint, 0, c.kind], k * PACK); return; } const { X, Z, z } = this.stand(c); out.set([c.px, c.py, z, ...X, ...Z, c.spin % (Math.PI * 2), c.steer, c.slot, c.replaced, c.real, c.paint, 0, c.kind, c.red > 0 ? 4 : 0], k * PACK); });
    return out;
  }

  /** Who is where. */
  get state() { return this.stateOf(0); }
  /** The same as the second player sees it: for them, the first one is number 0. */
  stateOf(k: number): RaceState {
    const m = k ? this.mate! : this.me, o = k ? this.me : this.mate, all: Standing[] = [{ who: -1, laps: 0, s: m.far, time: m.done || undefined, out: m.out }, ...(o ? [{ who: 0, laps: 0, s: o.far, time: o.done || undefined, out: false }] : []), ...this.racers.map(c => ({ who: c.id, laps: 0, s: this.total(c), time: c.done || undefined, out: c.out && !c.done, ...(c.id === this.hunted ? { hunted: true } : {}) }))];
    all.sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || +a.out - +b.out || b.s - a.s);
    const first = all[0]; for (const a of all) { a.laps = Math.max(0, Math.floor(a.s / this.course.long)); if (!a.out && a !== first) a.gap = a.time && first.time ? a.time - first.time : (first.time ? this.length : first.s) - a.s; }
    const over = !!m.done || m.out; return { phase: this.time < 0 ? 'grid' : over ? 'over' : 'race', count: Math.max(0, -this.time), time: Math.max(0, this.time), order: all, place: all.findIndex(a => a.who < 0) + 1, lap: Math.min(this.setup.laps, Math.max(1, Math.floor(m.far / this.course.long) + 1)), laps: this.setup.laps, lost: m.lost, wrong: m.wrong > 1.2, left: Math.max(0, this.length - m.far), done: m.done || undefined, best: m.best, last: m.last, ...(this.waits ? { waits: true } : {}), ...(m.out ? { busted: true } : {}) };
  }
}
/** Which point of a course is the nearest one, for places up to 40 m from it. */
class Nearby {
  private cells: Int32Array; private x0: number; private y0: number; private wide: number; private high: number; private c: Course;
  constructor(c: Course) {
    const CELL = 8, R = 5, span = (l: Float64Array) => { let a = 1e9, b = -1e9; for (const v of l) { a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; }, [x0, x1] = span(c.x), [y0, y1] = span(c.y); this.c = c; this.x0 = x0 - 44; this.y0 = y0 - 44; this.wide = Math.ceil((x1 - x0 + 88) / CELL); this.high = Math.ceil((y1 - y0 + 88) / CELL);
    const best = new Float32Array(this.wide * this.high).fill(1e9); this.cells = new Int32Array(best.length).fill(-1);
    for (let i = 0; i < c.n; i++) { const a = Math.floor((c.x[i] - this.x0) / CELL), b = Math.floor((c.y[i] - this.y0) / CELL); for (let q = b - R; q <= b + R; q++) for (let p = a - R; p <= a + R; p++) { const k = q * this.wide + p; if (p < 0 || q < 0 || p >= this.wide || q >= this.high) continue; const d = (this.x0 + (p + 0.5) * CELL - c.x[i]) ** 2 + (this.y0 + (q + 0.5) * CELL - c.y[i]) ** 2; if (d < best[k]) { best[k] = d; this.cells[k] = i; } } }
  }
  at(x: number, y: number) {
    const p = Math.floor((x - this.x0) / 8), q = Math.floor((y - this.y0) / 8); if (p < 0 || q < 0 || p >= this.wide || q >= this.high) return -1; const m = this.cells[q * this.wide + p]; if (m < 0) return -1;
    let best = 1e18, k = m; for (let i = m - 4; i <= m + 4; i++) { const j = at(this.c, i), d = (this.c.x[j] - x) ** 2 + (this.c.y[j] - y) ** 2; if (d < best) { best = d; k = j; } } return k;
  }
}
const G = [0, 0, 0];
const way = (c: Course, i: number) => { const a = at(c, i - 1), b = at(c, i + 1), x = c.x[b] - c.x[a], y = c.y[b] - c.y[a], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
/** How sharply the middle of the road bends. */
function middleBends(c: Course) { return Float64Array.from({ length: c.n }, (_, i) => { const [ax, ay] = way(c, at(c, i - 2)), [bx, by] = way(c, at(c, i + 2)); return Math.asin(clamp(ax * by - ay * bx, -1, 1)) / (4 * STEP); }); }
/** Node places of the opponents' cars once they have settled, one list for each opponent. */
export async function settleRivals(rivals: Rival[], known: Map<string, Float32Array>, make: (car: CarFile, setup: Setup) => Promise<Sim>): Promise<Float32Array[]> {
  for (const r of rivals) if (!known.has(buildOf(r))) {
    const setup = setupOf(r), car = carOf(r.vehicle, 'basic'), s = await make(car, setup); s.step(3000); const p = s.positions(), made = adapt(car, vehicleOf(r.vehicle), setup.more), n = made.nodes.length; let x = 0, y = 0;
    made.nodes.forEach((q, i) => { x += (p[i * 3] - q.pos[0]) / n; y += (p[i * 3 + 1] - q.pos[1]) / n; }); for (let i = 0; i < n; i++) { p[i * 3] -= x; p[i * 3 + 1] -= y; } known.set(buildOf(r), p);
  }
  return rivals.map(r => known.get(buildOf(r))!);
}
