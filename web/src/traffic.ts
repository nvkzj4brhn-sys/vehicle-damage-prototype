// Traffic in the nature park. Every car has a driver who follows the lanes, keeps a distance, gives way at junctions, overtakes
// slower cars, and brakes for whatever gets in the way, after a moment of surprise that is different every time. Cars far from the player just glide along their lane, which costs next to nothing. One that
// might touch something becomes a real car of beams in time, see `Sim.put`, driven by the same driver through its pedals.
import { ASPHALT, groundAt, HALF_WIDTH, HIGHWAY, HOME, LANES, RAMP, TRACK, DIRT, type Land } from './land.ts';
import { levelAt } from './city.ts';
import { findJunctions, type Junction } from './crossways.ts';
import { CityWays, parkedKind, parkedPaint, wide, type Stop } from './cityways.ts';
import { newCop, PATROL_AREA, PATROLS, Police, type Cop, type Prey } from './police.ts';
import type { Brigade, Crew } from './brigade.ts';
import { crosses, heard, type Room, type Siren } from './siren.ts';
import { BUS, FIRETRUCK, kindOf, KINDS, pickKind, SEDAN, shapeOf, SLOT_KINDS, toldTo, USUAL, type Kind, type Shape } from './fleet.ts';
import { Load, ROW } from './aboard.ts';
import { Stops } from './busstops.ts';
import { Lamps, turnFrom, turns, type Turn } from './signals.ts';
import type { CarFile, Sim } from './sim.ts';

/** How many traffic cars can be real at once. */
export const REAL = 8;
/** What the player can choose instead: the least and the most. There are 24 cars or more to choose from, see fleet.ts. */
export const REALS = { least: 4, most: 20 };
const RESTING = 6;  // so many more may stand there if they rest
const FOR_TWO = 1.5; // times as many with two players, who may be far apart
export const MOST = 150;
/** Numbers per car in `pack`: place, way ahead, way up, wheel turn, steering, slot or -1, how often the car was replaced, how often it became real, paint, 0 for ordinary cars, 1 for police on patrol, 2 with its lights on, the kind of car, see KINDS, its indicators and brake lights, see `Lamps`, and since when it blinks, s. */
export const PACK = 19;
export const PAINTS = ['#d9dbdc', '#1c1e21', '#7d8286', '#1f5fa8', '#e8e4d8', '#5b1a1c', '#2f5a3c', '#a9aeb2', '#c9861c', '#274156'];
/** What those colors are called. */
export const COATED = ['white', 'black', 'gray', 'blue', 'cream', 'dark red', 'green', 'silver', 'yellow', 'dark blue'];
export const WHITE = PAINTS.length, RED = WHITE + 1, REDS = '#b3140f'; // police cars, see `livery` in scene.ts; and fire trucks

// By the sort of road, see roads.ts: highway, country road, dirt road, track, and in the city: street, suburb, avenue, boulevard, ramp.
const PACE = [31, 20, 12.5, 7, 12, 8.2, 14.2, 14.2, 17], FAST_LANE = 36; // m/s
const LANE = LANES, FAST = [4.1, 0, 0, 0, 0, 0, 1.75, 4.05, 0]; // from the middle of the road, m
const BEND = 2.8, SLOWING = 2.5, GENTLE = 1.5;                          // m/s2: in bends, and planned braking; with people standing in a bus
const WIDE_LANE = 1.5;                                    // trucks keep farther to the right on narrow roads, so that two can meet
const GRIP: Record<number, number> = { 1: 0.69, 7: 0.33, 8: 0.11 }; // g, on wet, snowy and icy ground, see GROUNDS
const BRING = 600, SIGHT = 110, WHOLE = 1050;              // in the city traffic is spread this far around the player, m, and more at speed; ahead it appears only in the outermost SIGHT metres, where a car is a dot; beyond WHOLE none is needed
/** How far around a player traffic is spread: the faster, the farther, or cars would appear in front of them. */
const wideOf = (m: Mine) => BRING + clamp((Math.hypot(m.vx ?? 0, m.vy ?? 0) - 12) * 10, 0, 340);
const REACH = 320;                                        // how far ahead a way is planned, m
const TURN_OFF = [0.35, 0.3, 0.35, 0];                    // how often a car leaves a road of this sort where it could
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** A place where a driver waits until nobody comes. `ways`: directions of travel on `road` that matter; 0 = both. */
export interface Give { at: number; x: number; y: number; road: number; ways: number; waited: number; go: boolean }
export interface Thing { x: number; y: number; z?: number; vx: number; vy: number; hx: number; hy: number; shape: Shape; car?: Driver; player?: boolean; racing?: boolean; slot?: number; id: number } // racing: takes part in a race, and will not stop at a red light; slot: of one of them, -1 while it only glides

/** A bus stop on the way of a bus: where its middle stands then. `on`: it slows down for it. `until`: when everybody is on board, on the clock of the traffic; -1 before the doors open. `blinks`: since when it wants to go on. */
export interface Call { at: number; halt: number; on: boolean; until: number; blinks: number }
interface Mine { x: number; y: number; hx?: number; hy?: number; vx?: number; vy?: number }

let born = 0;
export class Driver {
  readonly id = born++;
  // The way ahead: points of the lane, about 2 m apart.
  x: number[] = []; y: number[] = []; d: number[] = []; limit: number[] = []; on: number[] = []; way: number[] = [];
  z: number[] = []; stops: Stop[] = []; pz = 0;   // in the city: how high the way is, the junctions on it, and how high the car is now
  gives: Give[] = []; halts: Call[] = []; turns: Turn[] = []; readonly lamps = new Lamps(); tracks: { road: number; until: number }[] = [];
  end = { road: 0, i: 0, dir: 1, fast: false }; // where the plan stops for now
  at = 0; v = 0; a = 0; near = 0;                 // metres along it, speed, acceleration, and the index of the point just behind
  aside = 0; goal = 0; until = 0;                 // metres to the left of the lane: now, wanted, and up to where
  yaw = 0; bend = 0;                              // while it glides: how far it points across its lane to get over, as a slope, and how that changes per metre
  px = 0; py = 0; hx = 1; hy = 0; turn = 0; spin = 0; steer = 0;
  luck = 0; slot = -1; replaced = 0; real = 0; paint = 0; pace = 1; kind = SEDAN; type: Kind = kindOf(SEDAN);
  blocked?: Thing; stuck = 0; calm = 0; hit = -1; wreck = false; // seconds
  brakes = 6; patience = 2;                       // m/s2, the hardest this driver ever brakes, and how long they stay behind a slower car, s
  seen?: Key; seenFor = 0; lost = 0; react = 0; theirs = 0; // what they are looking at, how long, how long they need to react, and how fast they believe it goes
  passing?: Key; eager = 0; rush = 0; late = 0;   // whom they overtake, how long they have wanted to, how fast they go for it, and the time left for it
  room?: Room;                                    // makes room for a fire engine
  hurt = false; bad = false; mood: 'on' | 'stop' = 'on'; daze = 0; since = 99; stood = 0; pause = 0; panic = false; // after a hit
  slide = 0;                                      // rad, between where the car points and where it goes
  gas = 0; acc = 0; was = 0; foot = { gas: 0, brake: 0 };
  stall = -1; pushed = false;                     // a parked car, and whether it has been hit
  cop?: Cop; prey?: Prey; crew?: Crew; host?: Host; gone = false; fixed = false;          // police; to be taken away once nobody is near; parked across the road
  load?: Load; loaded = -1;                       // the people in a bus, and for which of its lives, see `replaced`
  off = false;                                    // nowhere at the moment: it waits until there is a place for it that nobody can see
}

/** The seat of somebody who drives a car that the player has put on the map, see placed.ts: a car on the list, which is always real. `tows`: the trailers behind it, `pace`: how fast they were told to go, m/s, `on`: whether they drive on after a hit, `past`: whom they squeeze past, `over`: how far they move over for somebody who comes towards them on a narrow road, m. */
export interface Host { car: number; tows: number[]; pace: number; on: boolean; frame: { on: number; left: number }; idle: number; back: number; tries: number; from: number; past?: Thing; over: number }
type Key = Driver | number;
const keyOf = (t: Thing): Key => t.car ?? t.id;

/** Whether a shell in the air is about to pass or hit this car: until then nothing would be there for it to hit. */
function inWay(c: Driver, shells: Float32Array) {
  for (let o = 0; o < shells.length; o += 7) {
    const vx = shells[o + 3], vy = shells[o + 4], l = Math.hypot(vx, vy) || 1, dx = c.px - shells[o], dy = c.py - shells[o + 1], on = (dx * vx + dy * vy) / l;
    if (on > -10 && on < 20 + l * 0.05 && Math.abs(dx * vy - dy * vx) / l < 12) return true;
  }
  return false;
}
export class Traffic {
  readonly cars: Driver[] = [];
  readonly police: Police;
  /** Only in the city. */
  readonly ways?: CityWays;
  /** Parked cars that are real now. */
  readonly parked: Driver[] = [];
  /** Cars that stand around for a job: broken down, or on fire. `gone`: no longer needed. */
  readonly strays: Driver[] = [];
  /** Fire engines with their siren on, right now, and how long the player's, the friend's and the one of the brigade have been standing. */
  readonly sirens: Siren[] = []; private rests = [0, 0, 0];
  /** Those who drive the cars that the player has put there. */
  readonly own: Driver[] = [];
  /** The fire brigade, if it comes to this map. */
  brigade?: Brigade;
  readonly junctions: Junction[][];
  private locks: { dir: number; n: number }[]; // tracks are too narrow to pass: one direction at a time
  private taken: (Driver | undefined)[] = Array(SLOT_KINDS.length).fill(undefined);
  private want = 0; private seed = 1; private tick = 0; private clock = 0;
  /** How many of the first cars are driven by people: 2 in a game for two. */
  players = 1;
  /** Those who race through the streets, how many cars of the traffic may be real beside them, and everybody on the road at the moment. */
  guests: Thing[] = []; /** What the player has put on the map, see placed.ts: things that stand there, places to keep away from, and parking spaces that are taken. */ built?: { things: Thing[]; spots: { x: number; y: number }[]; taken: number[] }; most = REAL; /** How many the player wants at once. `most` is what the computer keeps up with. */ wish = REAL; things: Thing[] = []; racing = false; strict = false; steady = false; // steady: the same seed gives the same traffic again, see foresee.ts, as everybody has their own dice for the way they take; strict: those who were put there keep to the limits too; racing: they are under way, and nobody has to stop for the grid any more
  private mine: Mine[] = [{ x: 1e9, y: 1e9 }]; private me = this.mine[0]; // where the players are, and the one a new car is sent to
  /** Which kinds drive here, see fleet.ts. */
  mix = USUAL; private dealt = ''; // dealt: the choice the cars on the road were taken from
  /** Where buses stop. */
  readonly stops: Stops; private calls = new Map<number, number[]>(); private lines = new Set<number>(); // by road and direction; and the roads they are on
  private spans: number[][] = []; // in the city: smallest and largest x and y of every road
  private only?: number;
  care = 1; private grip = 0.85;       // on slippery roads everybody drives more slowly; g
  private land: Land; private settled: (Float32Array | undefined)[]; private frames: { at: number; on: number; left: number }[] = [];

  /** `settled`: for every kind, xyz per node of the car standing on level ground, its middle at 0, 0. `only`: just this kind, for tests. */
  constructor(land: Land, settled: (Float32Array | undefined)[], seed = 1, only?: number) {
    this.land = land; this.settled = settled; this.seed = seed; this.only = only;
    this.stops = new Stops(land); this.stops.halts.forEach((h, k) => { const key = h.road * 2 + +(h.dir > 0), l = this.calls.get(key); if (l) l.push(k); else this.calls.set(key, [k]); this.lines.add(h.road); });
    this.junctions = land.city?.meetings ?? known.get(land) ?? findJunctions(land); known.set(land, this.junctions); if (land.city) this.ways = new CityWays(land, this as unknown as ConstructorParameters<typeof CityWays>[1]); if (land.areas) { this.town = land.areas[0].road - 2; this.desert = land.areas[1].road; this.rest = land.areas[2].road; } this.locks = land.roads.map(() => ({ dir: 0, n: 0 }));
    this.police = new Police(land, this, this.junctions);
  }
  /** Where the front of its frame is, and how far the middle of the frame is off the middle of the car. */
  private frame(k: number) { const f = this.frames[k]; if (f) return f; const { car } = kindOf(k), [a, b] = [car.frame.front, car.frame.back].map(id => car.nodes.findIndex(n => n.id === id) * 3), s = this.settled[k]!; return this.frames[k] = { at: a, on: (s[a] + s[b]) / 2, left: (s[a + 1] + s[b + 1]) / 2 }; }
  /** Drivers adapt to the weather. `kind`: a place in GROUNDS. */
  weather(kind: number) { this.grip = GRIP[kind] ?? 0.85; this.care = Math.min(1, Math.sqrt(0.5 * this.grip * 9.81 / BEND)); }
  /** How long a driver needs before the foot moves: mostly about a second, now and then somebody is looking elsewhere. */
  private reaction() { const u = this.dice(), w = this.dice(); return u < 0.6 ? 0.6 + 0.5 * w : u < 0.9 ? 1.1 + 0.7 * w : 1.8 + 1.4 * w; }
  /** The dice for the way somebody takes. */
  rolls(c: Driver) { if (!this.steady) return this.dice(); c.luck = (Math.imul(c.luck || (this.seed ^ Math.imul(this.cars.indexOf(c) + 7, 2654435761)) >>> 0, 1103515245) + 12345) >>> 0; return (c.luck >>> 4) % 1e6 / 1e6; }
  dice() { this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0; return (this.seed >>> 4) % 1e6 / 1e6; }

  /** How many cars there should be. New ones appear, and spare ones vanish, far from the player. */
  setCount(n: number, sim?: Sim, away = 250) {
    this.want = clamp(Math.round(n), 0, MOST);
    this.fit(false, this.want, sim, away);
  }
  /** How many police cars there should be, besides those called to a chase. */
  setPolice(n: number, sim?: Sim) { this.patrols = n; if (!n) for (const c of this.cars) if (c.cop && c.cop.job !== 'patrol') c.cop.job = 'patrol'; this.fit(true, n, sim, 250); }
  private patrols = 0;
  private fit(police: boolean, want: number, sim: Sim | undefined, away: number) {
    for (let mine = this.cars.filter(c => !!c.cop === police && !c.crew && !c.prey); mine.length > want;) {
      const c = mine.reduce((a, b) => (this.gap(b) > this.gap(a) ? b : a)); mine = mine.filter(o => o !== c); this.remove(c, sim);
    }
    for (let n = this.cars.filter(c => !!c.cop === police && !c.crew && !c.prey).length; n < want; n++) { const c = new Driver(); if (police) c.cop = newCop(); this.cars.push(c); this.send(c, away); }
  }
  /** The fire truck, whole and with somebody in it, at point `i` of this road, already on its way. */
  dispatch(road: number, i: number, dir: number, crew: Crew): Driver {
    const c = new Driver(); c.crew = crew; c.kind = FIRETRUCK; c.type = kindOf(FIRETRUCK); c.brakes = 6; c.pace = 1.4; c.replaced = 1; c.paint = RED; this.cars.push(c); this.lead(c, road, i, dir); c.v = Math.min(c.limit[1] * c.pace * c.type.pace, this.slowest(c)); this.pose(c); return c;
  }
  /** Somebody gets into a car on the list and drives along this road from now on, wherever the car stands beside it. False if the road leads nowhere from there. */
  board(sim: Sim, vehicle: string, host: Host, { road, i, dir }: { road: number; i: number; dir: number }): boolean {
    const r = this.land.roads[road]; if (this.ways && !this.ways.leads(road, i, dir)) { if (!this.ways.leads(road, i, -dir)) return false; dir = -dir; }
    const c = new Driver(), w = sim.of(host.car), l = Math.hypot(w.hx, w.hy) || 1; Object.assign(c, { host, type: toldTo(vehicle, host.pace, host.tows.length > 0), slot: host.car - sim.carCount, brakes: 6.5, patience: 1, px: w.x, py: w.y, pz: sim.heightOf(host.car) - 0.45, hx: w.hx / l, hy: w.hy / l, end: { road, i: r.closed ? i : clamp(i - dir, 2, r.points.length / 3 - 3), dir, fast: false } }); // its slot is below 0, as it is none of the traffic's
    if (r.kind === TRACK) this.enter(c, road, dir); this.plan(c); this.own.push(c); return true;
  }
  /** They all get out. */
  empty() { for (const c of this.own) this.letGo(c); this.own.length = 0; }
  /** One round of somebody in such a car. */
  private ride(c: Driver, sim: Sim, dt: number, things: Thing[], loose: Thing[]) {
    const h = c.host!; this.sense(c, sim, dt); this.meet(c, things); if (c.hurt) { if (h.on) { c.bad = false; c.mood = 'on'; } else { c.mood = 'stop'; c.pause = Infinity; } }
    if (!c.wreck && (this.tick + c.id) % 3 === 0) this.think(c, things, dt * 3);
    this.pedals(c, sim, dt, loose); if (c.type.car.tank && !c.wreck) sim.drive(c.slot, { ...c.foot, steer: clamp(c.steer * 2.5, -1, 1), handbrake: c.v < 0.4 && c.a <= 0 ? 1 : 0 }); // tracks are told how much, not an angle
    // Nose to nose on a road too narrow for both: back a little, and then past each other on the verge.
    const t = c.blocked, ahead = (t: Thing) => (t.x - c.px) * c.hx + (t.y - c.py) * c.hy;
    if (t && !h.past && c.stuck > 4 && c.passing === undefined && Math.hypot(t.vx, t.vy) < 0.3 && t.hx * c.hx + t.hy * c.hy < -0.5 && !this.held(c)) { c.goal = -clamp(c.type.shape.side + t.shape.side + 0.6 - (c.hx * (t.y - c.py) - c.hy * (t.x - c.px)) - c.aside, 0.8, 4); c.rush = 3.5; h.past = t; if (this.clearBehind(c, things)) h.back = 2.6; }
    if (h.past) { const o = things.find(o => keyOf(o) === keyOf(h.past!)); if (!o || ahead(o) < -c.type.shape.tail - o.shape.nose - 1 || Math.hypot(o.x - c.px, o.y - c.py) > 40) { h.past = undefined; c.goal = 0; } }
    // Against a wall or a tree: back a little and try again.
    if (Math.hypot(c.px - c.x[c.near], c.py - c.y[c.near]) < 3 && c.at > h.from + 15) { h.tries = 0; h.from = c.at; }
    h.idle = !c.wreck && h.back <= 0 && c.foot.gas > 0.1 && Math.abs(c.v) < 0.35 ? h.idle + dt : 0; if (h.idle > 2) { h.idle = 0; h.tries++; h.from = c.at; if (this.clearBehind(c, things)) h.back = 1.7; }
    if (h.back > 0) { h.back -= dt; sim.drive(c.slot, { gas: 0, brake: c.v > -2 ? 0.5 : 0, steer: c.type.car.tank || h.past ? 0 : -c.steer, handbrake: 0 }); } // brakes and gas swap once it rolls back
    this.keep(c); this.light(c, sim);
  }
  /** Somebody comes towards it, and the road is too narrow for both: it moves over to the verge, and whoever else drives such a car does the same. */
  private meet(c: Driver, things: Thing[]) {
    const h = c.host!, s = c.type.shape; let over = 0;
    for (const t of things) {
      const dx = t.x - c.px, dy = t.y - c.py, d = Math.hypot(dx, dy), far = dx * c.hx + dy * c.hy; if (t.car === c || d > 70 || far < -s.tail - t.shape.nose - 0.5 || t.hx * c.hx + t.hy * c.hy > -0.3 || (far > 0 && d > 28 + Math.max(0, c.v - t.vx * t.hx - t.vy * t.hy) * 2.5)) continue;
      let best = 64, at = -1; for (let k = c.near; k < c.d.length && c.d[k] < c.at + 75; k++) { const q = (c.x[k] - t.x) ** 2 + (c.y[k] - t.y) ** 2; if (q < best) { best = q; at = k; } }
      if (at < 0 || at >= c.d.length - 1 || Math.abs(c.z[at] - (t.z ?? c.z[at])) > 3) continue; const ex = c.x[at + 1] - c.x[at], ey = c.y[at + 1] - c.y[at], l = Math.hypot(ex, ey) || 1, both = !!t.car?.host && !t.car.wreck, left = (ex * (t.y - c.y[at]) - ey * (t.x - c.x[at])) / l + (both ? t.car!.aside : 0), room = left - s.side - t.shape.side;
      if (left > -0.5 && room < 0.3) over = Math.max(over, (0.6 - room) / (both ? 2 : 1));
    }
    over = Math.min(over, this.ways ? 0.5 : 3.2); if (over && c.passing === undefined && !h.past) { c.goal = -Math.max(h.over, over); c.rush = 5; h.over = -c.goal; } else if (h.over && !over) { h.over = 0; if (c.passing === undefined && !h.past) c.goal = 0; }
  }
  /** Whether there is room to go back a few metres. */
  private clearBehind(c: Driver, things: Thing[]) { const { tail, side } = c.type.shape; return !things.some(t => { const dx = t.x - c.px, dy = t.y - c.py, on = -dx * c.hx - dy * c.hy; return t.car !== c && on > 0 && on < tail + t.shape.nose + 5 && Math.abs(c.hx * dy - c.hy * dx) < side + t.shape.side + 0.3; }); }
  /** Whether it waits at a junction or a level crossing. */
  private held(c: Driver) { return c.gives.some(g => !g.go && Math.abs(g.at - c.at) < 4) || !!this.ways?.held(c, 6); }
  /** Whose indicators blink, by the number of the car, on the clock of the picture. */
  *blinks(time: number): Generator<[number, { way: number; since: number }]> { for (const c of this.own) if (c.lamps.way) yield [c.host!.car, { way: c.lamps.way, since: c.lamps.since - this.clock + time }]; }
  /** Plans the way of the fire truck anew, from this point. */
  lead(c: Driver, road: number, i: number, dir: number, at = 3) { this.letGo(c); Object.assign(c, { x: [], y: [], z: [], d: [], limit: [], on: [], way: [], gives: [], halts: [], stops: [], turns: [], tracks: [], at: 0, a: 0, near: 0, goal: 0, passing: undefined, end: { road, i, dir, fast: false } }); if (this.land.roads[road].kind === TRACK) this.enter(c, road, dir); this.plan(c); c.at = Math.min(at, c.d[c.d.length - 2] ?? 0); }
  /** Off to another road, far from the players. */
  elsewhere(c: Driver, sim?: Sim) { this.free(c, sim); this.send(c, 300); }
  remove(c: Driver, sim?: Sim) { this.quit(c); this.letGo(c); this.free(c, sim); this.cars.splice(this.cars.indexOf(c), 1); }
  /** Another police car, wherever the caller puts it. */
  hire() { const c = new Driver(); c.cop = newCop(); c.replaced = 1; c.paint = WHITE; c.brakes = 7; c.pace = 1.05; this.cars.push(c); return c; }
  /** Leaves the lanes, or takes them up again from where the car is. */
  leave(c: Driver) { this.letGo(c); }
  rejoin(c: Driver) {
    const roads = this.land.roads; let best = 1e9, road = 0, at = 0;
    const edge = this.ways ? 3 : 12;
    roads.forEach((r, k) => { if (r.kind === TRACK) return; const n = r.points.length / 3; for (let i = edge; i < n - edge; i++) { const d = (r.points[i * 3] - c.px) ** 2 + (r.points[i * 3 + 1] - c.py) ** 2 + (this.ways && Math.abs(r.points[i * 3 + 2] - c.pz) > 3 ? 900 : 0); if (d < best) { best = d; road = k; at = i; } } });
    let dir = 1; const [, , tx, ty] = this.lane(c, road, at, 1, false); if (tx * c.hx + ty * c.hy < 0 && !roads[road].oneway) dir = -1; if (this.ways && !this.ways.leads(road, at, dir)) { if (this.ways.leads(road, at, -dir)) dir = -dir; else if (c.slot < 0) { c.gone = true; return; } }
    if (c.slot < 0 && best > 400) { c.gone = true; return; }
    Object.assign(c, { x: [], y: [], z: [], d: [], limit: [], on: [], way: [], gives: [], halts: [], stops: [], turns: [], tracks: [], at: 0, a: 0, near: 0, aside: 0, yaw: 0, bend: 0, goal: 0, blocked: undefined, stuck: 0, calm: 0, seen: undefined, passing: undefined, eager: 0, hurt: false, bad: false, mood: 'on', hit: -1, fixed: false });
    c.cop!.job = 'patrol'; c.end = { road, i: at - dir * 4, dir, fast: false }; this.plan(c); c.at = Math.min(8, c.d[c.d.length - 2]); c.steer = clamp(c.steer, -0.5, 0.5);
    if (c.slot < 0) this.pose(c);
  }
  /** A new drive: all cars are whole again, and those too close to the start go elsewhere. */
  restart(x: number, y: number) {
    this.brigade?.reset(); this.empty(); this.off.clear(); this.tried.length = 0;
    this.mine = Array.from({ length: this.players }, () => ({ x, y })); this.me = this.mine[0]; this.taken = Array(SLOT_KINDS.length).fill(undefined); this.parked.length = 0; this.ways?.parking.moved.clear(); for (const k of this.built?.taken ?? []) this.ways?.parking.moved.add(k); for (const c of this.strays.slice()) if (c.gone) this.strays.splice(this.strays.indexOf(c), 1); for (const c of [...this.cars, ...this.strays]) c.slot = -1; this.police.reset(x, y);
    if (this.patrols) this.fit(true, this.patrols, undefined, 250);
    const choice = this.mix.join(), other = this.dealt !== '' && this.dealt !== choice; this.dealt = choice; // another choice: all of them anew, or the old mix would stay for minutes
    for (const c of this.cars) { const d = Math.hypot(c.px - x, c.py - y); c.slot = -1; if ((this.ways && d > BRING) || (!c.cop && this.only === undefined && (other || !this.mix.includes(c.kind)))) this.send(c, 60); else if (c.wreck || c.hurt || d < 110 || this.crowds(c.px, c.py, c.v) || this.full(c.px, c.py)) this.send(c, 250); }
  }
  /** Whether that is among those who are about to race, or too close to stop before them at speed `v`. */
  private crowds(x: number, y: number, v: number) { const far = 45 + v * v / 7; return this.guests.some(g => Math.hypot(g.x - x, g.y - y) < far); }
  /** Whether something the player has put there is in the way. */
  full(x: number, y: number) { return !!this.built?.spots.some(s => Math.abs(s.x - x) < 16 && Math.abs(s.y - y) < 16); }
  /** Metres to the nearest player. */
  gap(c: Driver) { let best = Infinity; for (const m of this.mine) best = Math.min(best, Math.hypot(c.px - m.x, c.py - m.y)); return best; }
  /** The same, or to a placed car that has set off: what that hits has to be real too, and stay there, however far from the players. */
  private reach(c: Driver) { let best = this.gap(c); for (const t of this.tried) best = Math.min(best, Math.hypot(c.px - t.x, c.py - t.y)); return best; }
  private tried: Thing[] = []; private off = new Set<number>();
  /** The player with the fewest cars around. */
  private lonely() { if (this.mine.length < 2) return this.mine[0]; const n = this.mine.map(m => this.cars.reduce((n, c) => n + +(Math.hypot(c.px - m.x, c.py - m.y) < wideOf(m)), 0)); return this.mine[n[0] === n[1] ? +(this.dice() < 0.5) : +(n[1] < n[0])]; }

  /** Whether a car appearing or vanishing there would be noticed: closer than `away`, or ahead of a player and not yet far off. */
  private seen(x: number, y: number, away = 0) { return this.mine.some(m => { const dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy); return d < away || (m.hx !== undefined && d < (this.ways ? wideOf(m) - SIGHT : 430) && dx * m.hx + dy * m.hy! > 0.6 * d); }); }
  /** In the city: too far away to be of use to anybody, or left behind by somebody fast. */
  private spare(c: Driver) { return this.mine.every(m => { const dx = c.px - m.x, dy = c.py - m.y, d = Math.hypot(dx, dy), on = m.hx === undefined ? 0 : dx * m.hx + dy * m.hy!, wide = wideOf(m); return d > (on > 0.6 * d ? WHOLE : wide + 90) || (wide > BRING + 60 && d > 340 && on < -0.3 * d); }); }

  // --- Planning the way ------------------------------------------------------------------------------------------------
  private send(c: Driver, away: number) {
    this.me = this.lonely(); c.kind = c.cop ? SEDAN : this.only ?? pickKind(this.dice(), this.mix); c.type = kindOf(c.kind); const line = c.kind === BUS && this.lines.size > 0; // buses start on their lines
    const roads = this.land.roads, weight = (r: number) => (line && !this.lines.has(r) ? 0 : this.ways ? (this.touches(r) ? roads[r].points.length * this.ways.liked(r) : 0) : this.dead(r) || this.narrow(c, r) ? 0 : roads[r].points.length * [0.7, 1, 0.55, 0.12][roads[r].kind]);
    let total = 0; const sums = roads.map((_, r) => (total += weight(r)));
    this.letGo(c); const greet = !!this.ways && away > 200 && this.me.hx !== undefined && this.dice() < 0.7; // comes towards the player or across, as those going the same way stay near anyway
    for (let tries = 0; ; tries++) {
      if (tries > 700) { Object.assign(c, { px: 1e6, py: 1e6, slot: -1, off: true, wreck: false, hurt: false }); return; } // no place for it now: later
      const pick = this.dice() * total; let road = 0, top = roads.length - 1; while (road < top) { const half = (road + top) >> 1; if (sums[half] >= pick) top = half; else road = half + 1; }
      const p = roads[road].points, n = p.length / 3, edge = this.ways ? 4 : 12, i = edge + Math.floor(this.dice() * Math.max(1, n - 2 * edge)), dir = this.dice() < 0.5 && !roads[road].oneway ? -1 : 1, x = p[i * 3], y = p[i * 3 + 1];
      if (this.mine.some(m => Math.hypot(x - m.x, y - m.y) < away) || (this.ways ? !this.ways.leads(road, i, dir) || this.ways.barred(c, road, i, dir) || !this.around(x, y, away) || (tries < 500 && !this.ways.free(road, i, dir)) || (this.heavy(c) && (roads[road].kind === HOME || roads[road].kind === DIRT)) : this.dead(road) && tries < 200)) continue;
      if (tries < 200 && (!this.open(road, dir) || (c.cop && Math.hypot(x - this.me.x, y - this.me.y) > PATROL_AREA) || this.cars.some(o => o !== c && Math.hypot(o.px - x, o.py - y) < 40))) continue;
      if (this.full(x, y) || this.packed(road, dir, !!c.cop)) continue;
      if (greet && tries < 160) { const { x: mx, y: my, hx = 0, hy = 0 } = this.me, d = Math.hypot(x - mx, y - my), tx = (p[i * 3 + 3] - p[i * 3 - 3]) * dir, ty = (p[i * 3 + 4] - p[i * 3 - 2]) * dir; if ((x - mx) * hx + (y - my) * hy < 0.8 * d || tx * hx + ty * hy > 0.3 * Math.hypot(tx, ty)) continue; }
      if (this.ways && (this.cars.some(o => o !== c && Math.hypot(o.px - x, o.py - y) < (road < this.town ? 26 : this.thin())) || this.crowds(x, y, this.racing ? 0 : PACE[roads[road].kind]))) continue;
      this.quit(c); Object.assign(c, { x: [], y: [], z: [], d: [], limit: [], on: [], way: [], gives: [], halts: [], stops: [], turns: [], tracks: [], at: 0, a: 0, near: 0, aside: 0, yaw: 0, bend: 0, goal: 0, until: 0, slot: -1, blocked: undefined, stuck: 0, calm: 0, hit: -1, wreck: false, seen: undefined, seenFor: 0, passing: undefined, eager: 0, hurt: false, bad: false, since: 99, gas: 0 });
      c.brakes = 4.5 + 2.5 * this.dice(); c.patience = 0.3 + 3 * this.dice() ** 2;
      c.end = { road, i, dir, fast: wide(roads[road].kind) && this.dice() < 0.4 && !c.type.heavy && !this.ways?.narrows(road, i, dir) };
      c.lamps.reset(); c.off = false; c.replaced++; c.paint = c.cop ? WHITE : Math.floor(this.dice() * PAINTS.length); if (c.kind === FIRETRUCK) c.paint = RED; c.gone = false; c.fixed = false; if (c.cop) c.cop.job = 'patrol'; c.pace = 0.86 + 0.26 * this.dice();
      if (roads[road].kind === TRACK) this.enter(c, road, dir);
      this.plan(c); c.at = 3; c.v = Math.min(c.limit[1] * c.pace * c.type.pace, this.slowest(c)); const rails = c.stops.find(s => s.kind === 'rails'); if (rails && this.ways!.closed(rails.crossing)) c.v = Math.min(c.v, Math.sqrt(2 * SLOWING * Math.max(0, rails.at - c.at - 1))); this.pose(c); // it could not stop at a closed crossing right ahead
      return;
    }
  }
  /** Outside the city there are few roads: how far apart the cars appear there, m, or all of them would drive on one. */
  private thin() { return clamp(9000 / Math.max(1, this.want), 60, 300); }
  private town = Infinity; // the first road that is not one of the city
  private desert = Infinity; private rest = Infinity; // the first in the canyon, and the first after those
  /** Whether enough drive in the canyon already, or on the pass towards it. Its few roads go round in circles, so whoever came would stay, and more and more would follow. */
  private packed(road: number, dir: number, cop: boolean) {
    const pass = road === this.town + 1 && dir > 0; if (!pass && (road < this.desert || road >= this.rest)) return false; let there = 0, coming = 0; for (const c of this.cars) if (!c.off && !!c.cop === cop) { const r = c.on[c.near]; if (r >= this.desert && r < this.rest) there++; else if (r === this.town + 1 && c.way[c.near] > 0) coming++; }
    const most = cop ? 2 : clamp(this.want / 6, 3, 14); return there + coming >= (pass ? most * 1.6 : most) || (pass && coming >= Math.max(1, most * 0.4));
  }
  /** In the city the traffic stays with the player, or the streets would look deserted: not too far away, and further off where the player is looking. */
  private around(x: number, y: number, away: number) {
    const m = this.me, dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy), wide = wideOf(m); if (d > wide || (away >= 200 && this.seen(x, y))) return false;
    return wide < BRING + 60 || dx * m.hx! + dy * m.hy! > 0.35 * d; // at speed only what lies ahead will ever be met
  }
  private touches(r: number) {
    if (this.me.x > 1e8) return true;
    if (!this.spans.length) this.spans = this.land.roads.map(({ points: p }) => { const b = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < p.length; i += 3) { b[0] = Math.min(b[0], p[i]); b[1] = Math.max(b[1], p[i]); b[2] = Math.min(b[2], p[i + 1]); b[3] = Math.max(b[3], p[i + 1]); } return b; });
    const b = this.spans[r], far = wideOf(this.me); return this.me.x > b[0] - far && this.me.x < b[1] + far && this.me.y > b[2] - far && this.me.y < b[3] + far;
  }
  /** Trucks stay on the big roads where they can. */
  private narrow(c: Driver, road: number) { return c.type.heavy && this.land.roads[road].kind > ASPHALT; }
  heavy(c: Driver) { return c.type.heavy; }
  paceOn(kind: number) { return PACE[kind]; }
  /** Whether buses have stops on this road, for a bus; for everybody else, yes. */
  line(c: Driver, road: number) { return c.kind !== BUS || !this.lines.size || this.lines.has(road); }
  /** A bus notes the stops its way goes past. */
  passes(c: Driver) {
    if (c.crew?.busy) c.crew.passes(c); if (c.kind !== BUS || c.end.fast) return; const e = c.end, at = c.d[c.d.length - 1]; for (const k of this.calls.get(e.road * 2 + +(e.dir > 0)) ?? []) { const h = this.stops.halts[k]; if (h.i !== e.i) continue; const call = { at: at + h.rest, halt: k, on: false, until: -1, blinks: 0 }; c.halts.push(call); c.turns.push({ from: call.at - 34, to: call.at - 0.8, way: 2 }); }
  }
  /** A track that ends in the woods. */
  private dead(road: number) { return !this.land.roads[road].closed && this.junctions[road].filter(j => j.end).length < 2; }
  private open(road: number, dir: number) { return this.land.roads[road].kind !== TRACK || !this.locks[road].n || this.locks[road].dir === dir; }
  private enter(c: Driver, road: number, dir: number) { this.locks[road].dir = dir; this.locks[road].n++; c.tracks.push({ road, until: Infinity }); }
  private letGo(c: Driver) { for (const t of c.tracks) this.locks[t.road].n--; c.tracks = []; }

  lane(c: Driver, road: number, i: number, dir: number, fast: boolean): [number, number, number, number] { // place and direction
    const r = this.land.roads[road], p = r.points, n = p.length / 3, k = (q: number) => (r.closed ? (q + (n - 1) * 2) % (n - 1) : clamp(q, 0, n - 1)) * 3, a = k(i - 1), b = k(i + 1), m = k(i);
    const l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]) * dir, tx = (p[b] - p[a]) / l, ty = (p[b + 1] - p[a + 1]) / l, off = fast && FAST[r.kind] ? FAST[r.kind] : this.middle(c, r.kind);
    return [p[m] + off * ty, p[m + 1] - off * tx, tx, ty];
  }
  middle(c: Driver, kind: number) { return c.type.heavy && kind === DIRT ? WIDE_LANE : LANE[kind]; }
  private add(c: Driver, x: number, y: number, road: number, way: number, z = 0, most = 99) {
    const k = c.x.length, kind = this.land.roads[road].kind;
    if (k && Math.hypot(x - c.x[k - 1], y - c.y[k - 1]) < 0.3) return;
    c.x.push(x); c.y.push(y); c.d.push(k ? c.d[k - 1] + Math.hypot(x - c.x[k - 1], y - c.y[k - 1]) : 0); c.on.push(road); c.way.push(way); c.z.push(z);
    c.limit.push(Math.min(c.type.top, most, c.host ? Math.min(c.host.pace, this.strict ? (kind === HIGHWAY ? FAST_LANE : PACE[kind]) : 99) : kind === HIGHWAY && c.end.fast ? FAST_LANE : PACE[kind]));
    if (k > 3) { // slower in bends
      const ax = c.x[k - 2] - c.x[k - 4], ay = c.y[k - 2] - c.y[k - 4], bx = x - c.x[k - 2], by = y - c.y[k - 2], angle = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      const v = Math.sqrt(c.type.bend * (c.d[k] - c.d[k - 4]) / 2 / Math.max(angle, 1e-3));
      for (let q = k - 3; q < k; q++) c.limit[q] = Math.min(c.limit[q], Math.max(v, 2.5));
    }
  }
  plan(c: Driver) {
    const roads = this.land.roads;
    if (this.ways) { for (let k = 0; k < 400 && (!c.d.length || c.d[c.d.length - 1] < c.at + REACH); k++) { const was = c.d.length; this.ways.plan(c); if (c.d.length === was && (k > 60 || (c.crew && k > 1))) break; } return; }
    while (!c.d.length || c.d[c.d.length - 1] < c.at + REACH) {
      const e = c.end, r = roads[e.road], n = r.points.length / 3, round = n - 1;
      let next: Junction | undefined, far = Infinity;
      for (const j of this.junctions[e.road]) { const d = r.closed ? (((j.i - e.i) * e.dir) % round + round) % round : (j.i - e.i) * e.dir; if (d > 0 && d < far) { far = d; next = j; } }
      const walk = (steps: number) => { for (let k = 0; k < steps; k++) { e.i += e.dir; if (r.closed) e.i = (e.i + round) % round; const [x, y] = this.lane(c, e.road, e.i, e.dir, e.fast); this.add(c, x, y, e.road, e.dir); this.passes(c); } };
      if (!c.d.length) walk(1); if (c.crew && !r.closed && (e.i < -8 || e.i > n + 8)) break; // the end of a track in the woods
      if (!next || far > 40) { walk(20); continue; }
      const turn = this.choose(c, next), o = roads[next.other], give = (road: number, ways: number) => c.gives.push({ at: c.d[c.d.length - 1], x: r.points[next!.i * 3], y: r.points[next!.i * 3 + 1], road, ways, waited: 0, go: false });
      if (!turn) { // straight on
        const minor = !next.otherEnd && r.kind > o.kind, before = Math.ceil((HALF_WIDTH[o.kind] + 5) / 2);
        if (minor && far > before) { walk(far - before); give(next.other, 0); walk(before + 4); } else walk(far + 1);
        continue;
      }
      const { dir, before, after, right } = turn;
      if (far > before) walk(far - before);
      if (next.end || (!next.otherEnd && r.kind > o.kind)) give(next.other, right ? dir : 0);
      if (!next.end && !right) give(e.road, -e.dir);
      const k = c.x.length - 1, [, , tx, ty] = this.lane(c, e.road, e.i, e.dir, e.fast), i = next.j + dir * after, to = o.closed ? (i + o.points.length / 3 - 1) % (o.points.length / 3 - 1) : i;
      const [x1, y1, ux, uy] = this.lane(c, next.other, to, dir, false), blinks = !next.end || turns(tx, ty, ux, uy), from = c.d[k], x0 = c.x[k], y0 = c.y[k], l = Math.hypot(x1 - x0, y1 - y0), h = l * 0.42, steps = Math.ceil(l / 1.5);
      if (roads[e.road].kind === TRACK) for (const t of c.tracks) if (t.road === e.road && t.until === Infinity) t.until = c.d[k] + 6;
      if (o.kind === TRACK) this.enter(c, next.other, dir);
      c.end = { road: next.other, i: to, dir, fast: false };
      for (let s = 1; s <= steps; s++) {
        const u = s / steps, w = 1 - u, b0 = w * w * w, b1 = 3 * w * w * u, b2 = 3 * w * u * u, b3 = u * u * u;
        this.add(c, b0 * x0 + b1 * (x0 + tx * h) + b2 * (x1 - ux * h) + b3 * x1, b0 * y0 + b1 * (y0 + ty * h) + b2 * (y1 - uy * h) + b3 * y1, u < 0.5 ? e.road : next.other, u < 0.5 ? e.dir : dir);
      }
      if (blinks) c.turns.push({ from: turnFrom(from, PACE[r.kind]), to: c.d[c.d.length - 1], way: right ? 2 : 1 });
    }
  }
  /** Where to go at a junction: nothing means straight on. */
  private choose(c: Driver, j: Junction): { dir: number; before: number; after: number; right: boolean } | undefined {
    const { roads } = this.land, e = c.end, r = roads[e.road], o = roads[j.other];
    if (c.crew?.busy) { const all = this.exits(c, j), way = [...(j.end ? [] : [{ road: e.road, i: j.i, dir: e.dir }]), ...all.map(a => ({ road: j.other, i: j.j, dir: a.dir }))]; if (!way.length) return; const k = c.crew.pick(way) - +!j.end; return k < 0 ? undefined : all[k]; }
    if (!j.end && (this.rolls(c) > TURN_OFF[r.kind] || e.fast || this.dead(j.other) || this.narrow(c, j.other) || (o.kind === TRACK && this.rolls(c) < 0.6))) return;
    if (c.kind === BUS && !j.end && this.lines.has(e.road) && !this.lines.has(j.other)) return; // stays on its line
    const from = this.exits(c, j); return from[Math.floor(this.rolls(c) * from.length)];
  }
  /** Where one can turn off at a junction, or has to where the road ends. */
  exits(c: Driver, j: Junction): { dir: number; before: number; after: number; right: boolean }[] {
    const { roads } = this.land, e = c.end, r = roads[e.road], o = roads[j.other], n = o.points.length / 3, [, , tx, ty] = this.lane(c, e.road, j.end ? j.i - e.dir * 4 : j.i, e.dir, false), all = [];
    for (const dir of [1, -1]) {
      if (!o.closed && (dir > 0 ? n - 1 - j.j : j.j) < 14) continue;
      const [, , ux, uy] = this.lane(c, j.other, j.j + dir * (o.kind === HIGHWAY ? 0 : 4), dir, false), cross = tx * uy - ty * ux, along = tx * ux + ty * uy, right = cross < 0;
      if ((o.kind === HIGHWAY || r.kind === HIGHWAY) && !right) continue; // the highway has a strip of grass in the middle
      if (!c.crew?.busy && !this.open(j.other, dir)) continue;
      const slant = Math.max(0.5, Math.abs(cross)), clear = (kind: number, extra: number) => Math.ceil((HALF_WIDTH[kind] + extra) / slant / 2);
      all.push({ dir, right, sharp: along < -0.75, before: j.end ? clear(o.kind, 5) : r.kind === HIGHWAY ? 14 : 5, after: j.end ? (o.kind === HIGHWAY ? 14 : 6) : clear(r.kind, 4) });
    }
    const good = all.filter(a => !a.sharp); return good.length ? good : j.end ? all : [];
  }

  // --- Driving ---------------------------------------------------------------------------------------------------------
  /** The most this car may go so that it can still slow down for every bend ahead. */
  slowest(c: Driver) {
    let v = 99; const slowing = (c.kind === BUS ? GENTLE : SLOWING) * this.care ** 2, pace = c.pace * c.type.pace * this.care;
    for (let k = c.near, end = c.at + 30 + c.v * c.v / slowing / 1.6; k < c.d.length && c.d[k] < end; k++) { const w = c.limit[k] * pace; v = Math.min(v, Math.sqrt(w * w + 2 * slowing * Math.max(0, c.d[k] - c.at))); }
    return v;
  }
  /** The nearest thing in the way when driving `aside` metres left of the lane, up to `far` metres on. */
  look(c: Driver, things: Thing[], aside: number, far: number, but?: Key) {
    let gap = far, what: Thing | undefined, speed = 0; const { nose, side } = c.type.shape;
    for (const t of things) {
      if (t.car === c || (but !== undefined && keyOf(t) === but) || (t.car && t.car.blocked?.car === c && t.car.v < 0.3 && c.v < 0.3 && this.cars.indexOf(c) < this.cars.indexOf(t.car))) continue; // two that wait for each other: one goes
      const dx = t.x - c.px, dy = t.y - c.py;
      if (dx * dx + dy * dy > (far + 8) ** 2 || dx * c.hx + dy * c.hy < -Math.max(6, far * 0.3)) continue;
      let best = 1e9, at = 0;
      for (let k = c.near; k < c.d.length && c.d[k] < c.at + far + 6; k += 2) { const q = (c.x[k] - t.x) ** 2 + (c.y[k] - t.y) ** 2; if (q < best) { best = q; at = k; } }
      if (best > 64 || (this.ways && t.z !== undefined && Math.abs(t.z - (c.z[at] ?? t.z)) > 3)) continue; // on a bridge above, or below
      for (const o of t.shape.rings) { // the other car as three circles
        const x = t.x + t.hx * o, y = t.y + t.hy * o;
        for (let k = Math.max(c.near, at - 4); k < Math.min(c.d.length - 1, at + 5); k++) {
          const ex = c.x[k + 1] - c.x[k], ey = c.y[k + 1] - c.y[k], l = Math.hypot(ex, ey), u = ((x - c.x[k]) * ex + (y - c.y[k]) * ey) / l;
          if (u < 0 || u > l) continue;
          const left = (ex * (y - c.y[k]) - ey * (x - c.x[k])) / l, on = c.d[k] + u - c.at;
          if (on < 0.5 || Math.abs(left - aside) > side + t.shape.side + 0.25) continue;
          const g = on - nose - t.shape.side;
          if (g < gap) { gap = g; what = t; speed = (t.vx * ex + t.vy * ey) / l; }
        }
      }
    }
    return { gap, what, speed };
  }
  clear(c: Driver, g: Give, things: Thing[]) {
    if (this.sirens.length && crosses(this.sirens, g.x, g.y, c.pz, c.hx, c.hy)) return false;
    const fast = (this.land.roads[g.road].kind === HIGHWAY ? (g.waited > 20 ? 6 : 9) : g.waited > 20 ? 3 : 5) + (c.type.heavy ? 1.5 : 0); // less patient after a while; a truck takes longer to get going
    for (const t of things) {
      if (t.car === c) continue;
      const dx = g.x - t.x, dy = g.y - t.y, d = Math.hypot(dx, dy), v = Math.hypot(t.vx, t.vy);
      if (t.car && !t.car.wreck && d < 25 && t.car.gives.some(q => q.go && Math.hypot(q.x - g.x, q.y - g.y) < 12)) return false; // one at a time
      if (t.car) { if (t.car.wreck || t.car.on[t.car.near] !== g.road || (g.ways && this.care === 1 && t.car.way[t.car.near] !== g.ways && Math.abs(t.car.aside) < 1 && !t.car.goal)) continue; } // someone overtaking comes along the wrong lane
      else if (!t.player) continue;
      if (v > 1 && (d < 14 || ((dx * t.vx + dy * t.vy) / d / v > 0.5 && (d - 8) / Math.max(v, 4) < fast))) return false;
    }
    return true;
  }
  /** Whether nobody is beside this car, or coming up fast from behind, `over` metres to its left. */
  beside(c: Driver, things: Thing[], over: number) { return !this.hinders(c, things, over); }
  /** After it has driven as it liked: back into its lane once it is past whoever stands or drives beside it. */
  resume(c: Driver) {
    c.goal = 0; let far = -Infinity, last: Thing | undefined; for (const t of this.things) if (this.hinders(c, [t], -c.aside)) { const on = (t.x - c.px) * c.hx + (t.y - c.py) * c.hy; if (on > far) { far = on; last = t; } }
    if (last && Math.abs(c.aside) > 0.5) { c.goal = c.aside; c.passing = keyOf(last); c.late = Infinity; c.rush = 7; c.eager = 0; }
  }
  private hinders(c: Driver, things: Thing[], over: number) {
    for (const t of things) {
      if (t.car === c) continue;
      const dx = t.x - c.px, dy = t.y - c.py, on = dx * c.hx + dy * c.hy, left = c.hx * dy - c.hy * dx, v = t.vx * c.hx + t.vy * c.hy;
      const s = c.type.shape, o = t.shape;
      if (on < 2.4 + s.nose + o.tail && Math.abs(left - over) < 0.5 + s.side + o.side && v > -1 && -on < 2.4 + s.tail + o.nose + Math.max(0, v - c.v) * 3.5) return true;
    }
    return false;
  }
  /** How far to the left the other lane going the same way is. */
  private beside2(c: Driver, kind: number) { if (kind === HIGHWAY) return c.end.fast ? -3.7 : 3.7; const gap = LANE[kind] - FAST[kind]; return this.left(c) < (LANE[kind] + FAST[kind]) / 2 ? -gap : gap; }
  /** Metres from the middle of its road to the lane this car follows. */
  private left(c: Driver) { const p = this.land.roads[c.on[c.near]].points, x = c.x[c.near], y = c.y[c.near]; let best = 1e18; for (let i = 0; i < p.length; i += 3) best = Math.min(best, (p[i] - x) ** 2 + (p[i + 1] - y) ** 2); return Math.sqrt(best); }
  /** Pulls out to overtake if there is room for it: a clear lane, nobody coming the other way, no junction and no sharp bend. */
  private pass(c: Driver, things: Thing[], what: Thing, gap: number, their: number, wish: number) {
    const kind = this.land.roads[c.on[c.near]].kind, highway = wide(kind), still = Math.abs(their) < 0.5;
    if (kind === TRACK || kind === RAMP || (c.type.hesitant && !still)) return;
    if (this.ways && ((!highway && !still) || this.ways.held(c, gap + 25))) return; // in town nobody overtakes on two lanes, and a queue is a queue
    const { shape, pull } = c.type, both = shape.nose + shape.tail + what.shape.nose + what.shape.tail;
    const over = highway ? this.beside2(c, kind) : this.middle(c, kind) * 2, rush = still ? Math.min(wish, 13 * this.care) : Math.min(wish * 1.12, FAST_LANE, c.type.top);
    if (rush - their < 2) return;
    let way = 0, time = 0, v = c.v, behind = gap + both + 8;
    while (behind > 0 && time < 14) { time += 0.25; v = Math.min(rush, v + pull * 0.25 * (1 - 0.8 * (v / rush) ** 4)); way += v * 0.25; behind -= (v - their) * 0.25; }
    if (behind > 0) return;
    const waited = still && c.eager > 5; // somebody has to get past in the end, junction or not
    if (!waited && (c.gives.some(g => g.at > c.at - 2 && g.at < c.at + way + (still ? 0 : 15)) || c.stops.some(g => g.out > c.at && g.at < c.at + way + (still ? 0 : 15)))) return;
    for (let k = c.near; k < c.d.length && !waited && c.d[k] < c.at + way + (still ? 0 : 70); k++) if (c.on[k] !== c.on[c.near] || (c.d[k] < c.at + way && !still && c.limit[k] * c.pace * c.type.pace * this.care < their + 2)) return; // nor shortly before turning off
    if (!highway && !still) for (const j of this.junctions[c.on[c.near]]) { // somebody could turn in there
      const p = this.land.roads[c.on[c.near]].points, dx = p[j.i * 3] - c.px, dy = p[j.i * 3 + 1] - c.py;
      if (Math.hypot(dx, dy) < way + 25 && dx * c.hx + dy * c.hy > -10) return;
    }
    const far = highway ? gap + 50 : way + 24 * time + 20;
    if (far > REACH - 20) return;
    const there = this.look(c, things, over, far, keyOf(what));
    if (there.what && there.gap + there.speed * time < (highway ? Math.min(way, gap + 20) : way + 15)) return;
    if (!highway) { // room to come back in, and nobody pulling out over there
      const next = this.look(c, things, 0, gap + 60, keyOf(what));
      if (next.what && (next.speed < -1 || next.gap - gap + (next.speed - their) * time < both + 12 + v * 0.8)) return;
    }
    if (!this.beside(c, things, over - c.aside)) return;
    c.goal = over; c.late = still ? Infinity : time + 2.5; c.passing = keyOf(what); c.rush = rush; c.eager = 0;
  }
  /** Decides how hard to speed up or brake, and whether to overtake. */
  private think(c: Driver, things: Thing[], dt: number) {
    const v = Math.max(0, c.v), slowest = Math.max(0.5, this.slowest(c)), most = Math.min(c.brakes, 0.85 * this.grip * 9.81), slowing = (c.kind === BUS ? GENTLE : SLOWING) * this.care ** 2;
    const { pull, shape } = c.type;
    const wish = c.goal ? Math.max(0.5, Math.min(slowest * 1.12, c.rush)) : slowest;
    const freely = v > wish ? -Math.min(most, 0.6 + (v - wish) * 1.2) : pull * (1 - (v / wish) ** 4);
    let a = freely;
    // No harder than it takes to stay clear of what is ahead.
    const follow = (g: number, their: number, space: number) => {
      const s = space + Math.max(0, v * 1.1 + v * (v - their) / (2 * Math.sqrt(pull * this.care ** 2 * slowing))), need = v > their ? (v - their) ** 2 / 2 / Math.max(g - space * (their < -1 ? 1.4 : 0.8), 0.4) : 0;
      const least = g < space * 0.6 && v > their - 0.5 ? -3 - need : -1.2 - 1.25 * need;
      a = Math.min(a, Math.max(least, pull * (1 - (v / wish) ** 4 - (s / Math.max(g, 0.3)) ** 2)));
    };
    const { gap, what, speed } = this.look(c, things, c.goal, 25 + v * v / 4 * Math.max(1, SLOWING / slowing / 2) + v);
    c.blocked = what;
    const standing = !!what && Math.hypot(what.vx, what.vy) < 0.5, foreign = !!what && (!what.car || what.car.wreck || !!what.car.crew || (what.car.hurt && what.car.v < 0.5) || (this.calling(what.car) && !(c.halts.length && c.halts[0].at - c.at < 45)));
    // The player, damaged cars and whoever drives near them can do anything at any time. That takes a moment to notice, and to judge.
    let noticed = !!what;
    if (what) {
      const k = keyOf(what), sudden = what.player || (!!what.car && (what.car.hurt || (what.car.slot >= 0 && c.slot >= 0)));
      if (k !== c.seen) { c.seen = k; c.seenFor = 0; c.react = this.reaction(); c.theirs = speed; }
      c.seenFor += dt; c.lost = 0; c.theirs += (speed - c.theirs) * (sudden ? Math.min(1, dt / c.react / 0.7) : 1);
      noticed = !sudden || c.seenFor > c.react;
      if (noticed) follow(gap, c.theirs, standing && foreign ? 7 : 2.5);
    } else if ((c.lost += dt) > 1.5) c.seen = undefined;
    // The one being overtaken, until this car is beside it.
    const side = Math.min(2.2, 0.4 + v * 0.08);
    if (Math.abs(c.goal - c.aside) > 0.5) {
      const n = this.look(c, things, c.aside, 12 + v * 2), clear = Math.max(0, 2.2 - (c.goal ? Math.abs(c.aside) : 9)) / side;
      if (n.what && n.what !== what && v > n.speed && (n.gap - 1) / (v - n.speed) < clear) follow(n.gap, n.speed, 1.5);
    }
    for (const g of c.gives) if (!g.go) {
      const d = g.at - c.at;
      if (d > 60 / this.care ** 2 || d < -2) continue;
      if (d < v * v / 2 / slowing + 4) { if (v < 0.5) g.waited += dt; if (g.waited > 60 || this.clear(c, g, things)) { g.go = true; continue; } }
      if (d < v * v / 2 / slowing + 12) a = Math.min(a, d < 0.4 ? -3 : v * v / 2 / d > 0.48 * slowing ? -v * v / 2 / Math.max(d - 0.2, 0.1) : v > 2.5 ? 0 : 0.6);
    }
    if (this.ways && c.stops.length) a = this.ways.heed(c, a, v, slowing, dt, things, far => this.look(c, things, c.goal, far));
    if (c.halts.length) a = this.serve(c, a, v, dt, things);
    // Overtaking: anyone clearly slower, and at once whatever is not going to move.
    if (c.passing !== undefined) {
      const t = things.find(o => keyOf(o) === c.passing), on = t ? (t.x - c.px) * c.hx + (t.y - c.py) * c.hy : -99, coming = what && c.theirs < -1 && noticed && gap / (v - c.theirs) < 3.5;
      const highway = wide(this.land.roads[c.on[c.near]].kind), leaving = this.spot(c, c.at + 25 + v * 3).k, failed = coming || (c.late < Infinity && c.on[leaving] !== c.on[c.near]) || ((c.late -= dt) < 0 && !highway);
      const front = t ? shape.nose + t.shape.tail : 0, back = t ? shape.tail + t.shape.nose : 0;
      if (failed && on > -shape.tail && t) a = Math.min(a, -2.5 - (v > t.vx * c.hx + t.vy * c.hy - 3 ? 1.5 : 0)); // it does not work out: drop back behind
      const done = on < -back - (failed ? 0.5 : 4), closing = t ? Math.max(0, v - t.vx * c.hx - t.vy * c.hy) : 0;
      const giveUp = on - front - 2 > closing * closing / 1.6 / most && // later than that there is no stopping behind it any more
        (failed || (t && t.vx * c.hx + t.vy * c.hy > c.rush - 1));
      if (giveUp || (done && this.look(c, things, 0, 14 + v * 0.6).gap > (failed ? 2 : 8 + v * 0.4) && this.beside(c, things, -c.aside))) {
        if (giveUp && t) { c.seen = c.passing; c.seenFor = 99; c.theirs = t.vx * c.hx + t.vy * c.hy; } // no surprise: it was in view all the time
        c.goal = 0; c.passing = undefined;
      }
    } else if (what && noticed && !c.room && c.mood === 'on' && (standing ? foreign : c.theirs > -0.5 && c.theirs < slowest - 2.5) && gap < 25 + v * 3) {
      c.eager += dt;
      if (c.eager > (standing ? 0.3 : c.patience)) this.pass(c, things, what, gap, standing ? 0 : c.theirs, slowest);
    } else c.eager = Math.max(0, c.eager - dt);
    // Police with their siren on behind: over to the right, and slowly. A fire engine: out of its way, and there one stays until it is past.
    if (!c.cop && c.passing === undefined && this.land.roads[c.on[c.near]].kind !== TRACK) {
      if (this.police.siren(c)) { c.goal = shape.side - 2.15; c.rush = 9; } else if (c.goal < 0 && c.goal === shape.side - 2.15 && !c.room) c.goal = 0;
      if (this.sirens.length || c.room) a = this.makeRoom(c, a, v, dt);
    }
    // After a hit: some drive on, others pull up, look at the damage and drive on later.
    if (c.hurt && c.mood === 'stop') {
      a = Math.min(a, -2.5 - (c.brakes - 4.5) * 0.6);
      if (v < 0.4) { c.stood += dt; if (c.stood > c.pause && !c.bad) c.mood = 'on'; }
    }
    c.stuck = v < 0.4 ? c.stuck + dt : 0;
    // The foot takes a moment to press the pedal.
    c.a += clamp(clamp(a, -most, pull) - c.a, -14 * dt, 10 * dt);
  }

  /** Who has a siren on just now. */
  private listen(things: Thing[], dt: number) {
    const add = (k: number, t: { x: number; y: number; z?: number; hx: number; hy: number; shape: Shape }, v: number) => { this.rests[k] = Math.abs(v) < 1 ? this.rests[k] + dt : 0; this.sirens.push({ x: t.x, y: t.y, z: t.z ?? 0, hx: t.hx, hy: t.hy, v: Math.max(0, v), nose: t.shape.nose, tail: t.shape.tail, still: this.rests[k] }); }, c = this.brigade?.truck;
    this.sirens.length = 0; for (let k = 0; k < this.players; k++) if (this.police.urgent[k] && things[k]) { const t = things[k]; add(k, t, t.vx * t.hx + t.vy * t.hy); } else this.rests[k] = 0;
    if (c?.crew?.blue && !c.off && (Math.abs(c.v) > 0.5 || c.crew.busy)) add(2, { x: c.px, y: c.py, z: c.pz, hx: c.hx, hy: c.hy, shape: c.type.shape }, c.v); else this.rests[2] = 0;
  }
  /** Pulls over for a fire engine, and says how hard to brake for that, at most `a`. Those in the left one of two lanes go left, so that a gap opens in the middle. */
  private makeRoom(c: Driver, a: number, v: number, dt: number): number {
    const now = heard(c, this.sirens), kind = this.land.roads[c.on[c.near]].kind, { side, tail } = c.type.shape, luck = (c.id * 0.618) % 1;
    if (now) { const left = !!FAST[kind] && (kind === HIGHWAY ? c.end.fast : this.left(c) < (LANE[kind] + FAST[kind]) / 2), r = c.room ??= { heard: 0, slow: 0.4 + 0.9 * luck, left: 0, goal: 0, stop: false, behind: false, waits: false, held: 0 }; Object.assign(r, now, { heard: r.heard + dt, held: r.held + (now.waits ? dt : 0), left: 0.8 + 1.7 * luck, goal: left ? 2.15 - side : side - 2.15 }); }
    else if (c.room && (c.room.left -= dt) < 0) { if (c.goal === c.room.goal) c.goal = 0; c.room = undefined; }
    const r = c.room; if (!r || r.heard < r.slow) return a; c.goal = r.goal; c.rush = kind === HIGHWAY || kind === RAMP ? 16 : 9; if (!r.stop || kind === HIGHWAY || kind === RAMP) return a;
    if (r.held > 2.5) { c.rush = 7; return a; } // it still cannot get past: on in front of it, until there is room
    if (c.stops.some(s => c.at > s.at - 0.5 && c.at < s.out + tail + 1)) return a; // not in the middle of a junction, and not on the rails
    if (Math.abs(c.goal - c.aside) > 0.35) { c.rush = 4; return v > 4 ? Math.min(a, -clamp((v - 3.5) * 1.1, 0.5, 3.5)) : a; } return Math.min(a, v > 0.4 ? -2.6 : -0.6);
  }
  /** Whether this is a bus that stands at a stop, or is about to: one may drive past. */
  private calling(c: Driver) { const h = c.halts[0]; return !!h && h.until >= 0 && !h.blinks; }
  /** This bus stops no more: whoever is still at the door waits for the next one. */
  private quit(c: Driver) { const h = c.halts[0]; if (!h) return; if (h.until >= 0) this.shut(c, h.halt); c.halts = []; }
  private shut(c: Driver, halt: number) { this.stops.close(halt, this.clock); this.loadOf(c).shut(this.clock); }
  /** Who is in this bus. */
  private loadOf(c: Driver) { if (!c.load || c.loaded !== c.replaced) { c.load = new Load(c.id * 37 + c.replaced * 11); c.loaded = c.replaced; } return c.load; }
  /** Whether somebody drives past this bus, or is about to, so that it cannot pull out. Those who stand behind it wait for it. */
  private comes(c: Driver, things: Thing[]) {
    const s = c.type.shape; return things.some(t => { if (t.car === c) return false; const dx = t.x - c.px, dy = t.y - c.py, on = dx * c.hx + dy * c.hy, left = c.hx * dy - c.hy * dx, v = t.vx * c.hx + t.vy * c.hy; return v > 1.2 && on < s.nose + t.shape.tail + 1 && left > -1 && left < s.side + t.shape.side + 1.2 - c.aside && -on < s.tail + t.shape.nose + 1 + v * 3; });
  }
  /** A bus and its next stop: it blinks, pulls in to the curb, lets people off and on, blinks to the other side, and goes on when nobody comes. Gives how hard it may speed up, at most `a`. */
  private serve(c: Driver, a: number, v: number, dt: number, things: Thing[]): number {
    const h = c.halts[0], d = h.at - c.at, need = v * v / 2 / (0.8 * GENTLE); if (c.hurt) { this.quit(c); return a; } if (c.passing !== undefined) return a;
    if (!h.on) { if (d > need + 40) return a; if (v * v / 2 / Math.max(d, 0.1) > 2) { c.halts.shift(); c.turns = c.turns.filter(t => t.to !== h.at - 0.8); return a; } h.on = true; } // too late for this one
    const kind = this.land.roads[c.on[c.near]].kind, curb = Math.min(0, -(HALF_WIDTH[kind] - this.middle(c, kind) - c.type.shape.side - 0.28)); if (d < 24 && !h.blinks && !c.goal) { c.goal = curb; c.rush = 99; }
    if (h.until < 0 && d < -1.3) { c.halts.shift(); c.goal = 0; return a; } // too far: a hit, or it had to swerve
    if (h.until < 0) {
      if (v < 0.3 && Math.abs(d) < 1.3) { h.until = this.clock + this.stops.open(h.halt, this.clock, c.px, c.py, Math.atan2(c.hy, c.hx)); this.loadOf(c).stop(this.stops.through(h.halt), this.clock); return Math.min(a, -1); }
      const w = Math.min(9, Math.sqrt(2 * 0.7 * GENTLE * Math.max(0, d - 0.15))); return Math.min(a, d < 0.35 ? -2 : Math.max(-3, v > w ? (w - v) * 2 - w * w / 2 / d : (w - v) * 1.5)); // w: as fast as it may still be here
    }
    if (this.clock < h.until) return Math.min(a, -1);
    if (!h.blinks) { h.blinks = this.clock; this.shut(c, h.halt); c.turns.unshift({ from: c.at - 2, to: c.at + 14, way: 1 }); }
    const waits = this.clock - h.blinks; if (waits < 1.7 || (waits < 9 && this.comes(c, things))) return Math.min(a, -1);
    c.goal = 0; c.halts.shift(); return a;
  }

  /** One round of `dt` seconds. The physics itself is stepped by the caller. */
  step(dt: number, sim?: Sim) {
    const things: Thing[] = [], players: Thing[] = []; this.tried.length = 0;
    this.tick++; this.clock += dt;
    if (sim) for (let k = 0; k < sim.carCount; k++) {
      const w = sim.of(k), l = Math.hypot(w.hx, w.hy) || 1, t = { x: w.x, y: w.y, z: this.ways && sim.heightOf(k) - 0.3, vx: w.vx, vy: w.vy, hx: w.hx / l, hy: w.hy / l, shape: shapeOf(sim.kind(k)), player: k < this.players, id: k } as Thing; if (this.own.length) t.car = this.own.find(c => c.host!.car === k || c.host!.tows.includes(k));
      things.push(t); if (sim.putCount && k >= sim.putAt && (this.off.has(k) || (Math.hypot(t.vx, t.vy) > 0.4 && this.off.add(k)))) this.tried.push(t); if (t.player) { players.push(t); this.mine[k] = t; if (!k) this.me = t; }
    }
    for (const c of this.cars) if (!Number.isFinite(c.px + c.py + c.hx + c.hy + c.v + c.steer + c.at + c.aside)) this.renew(c, sim); // must not happen, but one lost car must not spoil the rest
    this.police.step(dt, players, sim, this.guests);
    for (const c of this.cars.filter(c => c.gone && this.gap(c) > 170 && !this.seen(c.px, c.py))) this.remove(c, sim);
    if (this.patrols && !this.police.chasing && this.tick % 100 === 0) this.fit2(sim);
    const cars = this.cars.slice(), shells = sim?.armed ? sim.shells().shells : undefined, loose = things.slice(); // loose: what others must be real for
    for (const g of this.guests) { things.push(g); if (g.slot! >= 0) loose.push(g); } if (this.built) things.push(...this.built.things); this.things = things;
    this.listen(things, dt);
    for (const c of cars) {
      if (c.off) continue; if (c.slot >= 0 && sim) this.sense(c, sim, dt);
      const t: Thing = { x: c.px, y: c.py, z: c.pz, vx: c.hx * c.v, vy: c.hy * c.v, hx: c.hx, hy: c.hy, shape: c.type.shape, car: c, id: -1 }; if (c.crew?.blue) t.racing = true;
      if (c.slot >= 0 && sim) { const w = sim.where(c.slot); t.vx = w.vx; t.vy = w.vy; if (c.wreck || c.hurt || c.cop?.job === 'chase') loose.push(t); }
      if (!c.prey) things.push(t); // a runaway is among the guests
    }
    if (sim && this.ways) this.stalls(sim, dt, things, loose, shells);
    if (this.strays.length) this.lie(things, loose, sim);
    if (this.mine.length > 1 && this.tick % 50 === 0) this.share(sim);
    cars.forEach((c, k) => {
      if (c.off) { if ((this.tick + k * 7) % 50 === 0) this.send(c, c.cop ? 300 : 340); return; }
      const away = this.gap(c);
      if (c.prey || c.cop && c.cop.job !== 'patrol') { this.police.drive(c, dt, things, sim); return; }
      if (c.cop && !this.police.chasing && away > PATROL_AREA + 250 && !this.seen(c.px, c.py)) { this.free(c, sim); this.send(c, 300); return; }
      if (c.crew) { if (c.wreck || (c.stuck > 60 && !c.crew.busy)) c.gone = true; } else if (this.ways && (!c.cop || !this.police.chasing) && (this.tick + k * 7) % 40 === 0 && this.spare(c) && !(this.tried.length && this.reach(c) < 150)) { this.free(c, sim); this.send(c, 340); return; }
      if (!c.crew && (c.wreck || c.stuck > 60) && away > 300 && !(this.tried.length && this.reach(c) < 300) && !this.seen(c.px, c.py)) { this.free(c, sim); this.send(c, 300); return; }
      if (!c.wreck && (this.tick + k) % (away < 80 || c.crew ? 3 : 12) === 0) { const h = dt * (away < 80 || c.crew ? 3 : 12); if (c.crew?.busy) this.brigade!.think(c, things, h); else this.think(c, things, h); }
      if (c.slot >= 0 && sim) this.pedals(c, sim, dt, loose);
      else {
        c.v = Math.max(0, c.v + c.a * dt); c.at += c.v * dt; c.spin += c.v * dt / c.type.shape.radius;
        this.shift(c, dt);
        this.pose(c);
        if (sim && (((away < 260 || (this.tried.length > 0 && this.reach(c) < 60)) && loose.some(t => soon(c, t))) || (shells && inWay(c, shells)))) this.makeReal(c, sim); // after moving on, as the physics has already done this round
      }
      this.keep(c);
    });
    if (sim) for (const c of this.own) this.ride(c, sim, dt, things, loose);
    for (const c of cars) if (!c.off) this.light(c, sim); for (const c of this.strays) this.light(c, sim);
  }
  /** What its lamps show now. Police on a mission have others. */
  private light(c: Driver, sim?: Sim) {
    const busy = !!c.prey || !!c.cop && c.cop.job !== 'patrol', stray = this.strays.includes(c), stands = Math.abs(c.v) < 0.4, stranded = !busy && (stray || (c.wreck ? c.since > 1.2 : c.hurt && c.mood === 'stop' && c.v < 3 && c.since > 1.2));
    const slows = !stray && !c.wreck && ((stands && !busy && c.a <= 0 && !stranded) || (c.slot >= 0 && sim ? sim.braking(sim.carCount + c.slot) : !busy && c.a < -0.9));
    c.lamps.step({ at: c.at, turns: busy ? [] : c.turns, goal: busy || c.crew?.busy ? 0 : c.goal, aside: busy || c.crew?.busy ? 0 : c.aside, stranded, slows }, this.clock);
  }
  /** Two players far apart: a car that the one with many of them will not miss goes to the other one. */
  private share(sim?: Sim) {
    const [a, b] = this.mine, far = (c: Driver, m: Mine) => Math.hypot(c.px - m.x, c.py - m.y); if (Math.hypot(a.x - b.x, a.y - b.y) < BRING) return; // each has a good part of the same traffic
    const n = [a, b].map(m => this.cars.reduce((n, c) => n + +(far(c, m) < wideOf(m)), 0)), rich = n[0] > n[1] ? a : b; if (Math.abs(n[0] - n[1]) < 4 + this.want * 0.15) return;
    const spare = this.cars.filter(c => !c.cop && !c.crew && c.slot < 0 && !c.off && !this.seen(c.px, c.py, 330) && far(c, rich) < WHOLE).sort((p, q) => this.gap(q) - this.gap(p))[0]; if (spare) { this.free(spare, sim); this.send(spare, 340); }
  }
  /** Puts a car whose numbers are broken back on a road somewhere else. */
  private renew(c: Driver, sim?: Sim) {
    if (c.crew) return this.remove(c, sim); this.lost++; this.letGo(c); this.free(c, sim); Object.assign(c, new Driver(), { id: c.id, real: c.real, replaced: c.replaced, paint: c.paint, cop: c.cop && newCop() }); this.send(c, 300);
  }
  lost = 0;
  /** After a chase there are more police cars than usual: the far ones leave. */
  private fit2(sim?: Sim) { const all = this.cars.filter(c => c.cop); if (all.length > this.patrols) { const c = all.reduce((a, b) => (this.gap(b) > this.gap(a) ? b : a)); if (this.gap(c) > 250 && !this.seen(c.px, c.py)) this.remove(c, sim); } else if (all.length < this.patrols) this.fit(true, this.patrols, sim, 300); }
  /** Forgets what lies behind and plans on. */
  private keep(c: Driver) {
    if (c.tracks.length && c.tracks[0].until < c.at) this.locks[c.tracks.shift()!.road].n--;
    while (c.gives.length && c.gives[0].at < c.at - 11) c.gives.shift(); while (c.stops.length && c.stops[0].out < c.at - 2) c.stops.shift(); while (c.halts.length && c.halts[0].until < 0 && c.halts[0].at < c.at - 3) { c.halts.shift(); if (c.goal < 0) c.goal = 0; } while (c.turns.length && c.turns[0].to < c.at) c.turns.shift();
    if (c.near > 60) { for (const l of [c.x, c.y, c.z, c.d, c.limit, c.on, c.way]) l.splice(0, 40); c.near -= 40; }
    if (c.d[c.d.length - 1] < c.at + REACH - 60) this.plan(c);
  }
  spot(c: Driver, d: number, aside = c.aside) {
    if (c.d.length < 2) return { k: 0, z: c.pz, x: c.px + c.hx * (d - c.at), y: c.py + c.hy * (d - c.at) }; // no way to follow: straight on
    let k = c.near; while (k < c.d.length - 2 && c.d[k + 1] <= d) k++; while (k > 0 && c.d[k] > d) k--;
    const l = c.d[k + 1] - c.d[k], u = (d - c.d[k]) / l, ex = (c.x[k + 1] - c.x[k]) / l, ey = (c.y[k + 1] - c.y[k]) / l;
    return { k, z: c.z[k] + (c.z[k + 1] - c.z[k]) * u, x: c.x[k] + (d - c.d[k]) * ex - aside * ey, y: c.y[k] + u * l * ey + aside * ex };
  }
  /** A gliding car changes its place in the lane as one that is steered: the front wheels turn, it points to where it goes, and straightens up again over there. When it stops half way, it stands at an angle. */
  private shift(c: Driver, dt: number) {
    const to = c.goal - c.aside, v = c.v; if (Math.abs(to) < 0.004 && Math.abs(c.yaw) < 0.001 && Math.abs(c.bend) < 0.0005) { c.aside = c.goal; c.yaw = c.bend = 0; return; }
    const most = Math.min(0.12, 2.6 / Math.max(v, 1) ** 2), steep = Math.min(0.35, 2.2 / Math.max(v, 1), 0.4 / Math.max(v, 1) + 0.08), wanted = Math.sign(to) * Math.min(steep, 0.8 * Math.sqrt(2 * most * Math.abs(to)), Math.abs(to) / (0.5 * v + 2));
    c.bend += clamp(clamp((wanted - c.yaw) / (0.2 * v + 0.8), -most, most) - c.bend, -most * dt * 5, most * dt * 5); c.yaw += c.bend * v * dt; c.aside += c.yaw * v * dt;
  }
  /** Puts a gliding car where its plan says: both axles on the lane, or across it while it moves over. */
  pose(c: Driver) {
    const here = this.spot(c, c.at); c.near = here.k; if (this.ways) c.pz = here.z;
    const { front, rear } = c.type.shape, base = front - rear, f = this.spot(c, c.at + front, c.aside + front * c.yaw), b = this.spot(c, c.at + rear, c.aside + rear * c.yaw), g = this.spot(c, c.at + front + 2.15, c.aside + (front + 2.15) * c.yaw), l = Math.hypot(f.x - b.x, f.y - b.y) || 1, hx = (f.x - b.x) / l, hy = (f.y - b.y) / l;
    c.px = b.x - rear / base * (f.x - b.x); c.py = b.y - rear / base * (f.y - b.y);
    const gl = Math.hypot(g.x - f.x, g.y - f.y) || 1;
    c.steer = clamp(Math.asin(clamp((hx * (g.y - f.y) - hy * (g.x - f.x)) / gl, -1, 1)) + base * c.bend, -0.6, 0.6); // the front wheels point along the lane, or to where it moves over
    c.turn = c.v * Math.tan(c.steer) / base; c.hx = hx; c.hy = hy;
  }
  /** Ahead and up for a car standing on the ground at its place, and the height there. */
  private stand(c: Driver) {
    const { front, rear, track } = c.type.shape;
    const h = (x: number, y: number) => { const a = c.px + c.hx * x - c.hy * y, b = c.py + c.hy * x + c.hx * y; return this.ways ? levelAt(this.land, a, b, c.pz + 1) : groundAt(this.land.height, a, b, G)[0]; };
    const a = h(front, track), b = h(front, -track), d = h(rear, track), e = h(rear, -track), rise = (a + b - d - e) / 2 / (front - rear), tilt = (a + d - b - e) / 4 / track;
    const l = Math.hypot(1, rise), X = [c.hx / l, c.hy / l, rise / l], ux = -c.hx * rise + c.hy * tilt, uy = -c.hy * rise - c.hx * tilt, m = Math.hypot(ux, uy, 1);
    return { X, Z: [ux / m, uy / m, 1 / m], z: (a + b + d + e) / 4 - rise * (front + rear) / 2 };
  }

  // --- Real cars -------------------------------------------------------------------------------------------------------
  /** `first`: police in a chase come before anybody else. */
  makeReal(c: Driver, sim: Sim, first = false) {
    let slot = this.taken.findIndex((o, k) => !o && SLOT_KINDS[k] === c.kind);
    const same = slot < 0;
    const limit = this.players > 1 ? Math.round(this.wish * FOR_TWO) : this.most, used = this.taken.filter(o => o).length, awake = this.taken.reduce((n, o, k) => n + +(!!o && !(o.stall >= 0 && o.calm > 1 && sim.asleep(sim.carCount + k))), 0);
    // Parked cars that have been hit and rest again cost nothing, but they do as soon as something moves them, so there is an end to them too. One that is being hit comes before the rest: else it would be driven through.
    if (same || awake >= limit + (c.stall >= 0 ? 4 : 0) || used >= limit + Math.max(RESTING, Math.round(limit / 2)) * (c.stall >= 0 ? 2 : 1)) { // one that matters less has to glide: any, or one of this kind if all of those are in use
      const mine = this.reach(c); let far = 0, worst = -1;
      this.taken.forEach((o, k) => {
        if (!o || this.strays.includes(o) || (same && SLOT_KINDS[k] !== c.kind) || o.cop?.job === 'chase' || o.cop?.job === 'block' || o.prey) return;
        const g = this.reach(o); if (g > far && g > (first ? 25 : same && !o.hurt && !o.wreck ? mine + 8 : Math.max(70, mine + 20))) { far = g; worst = k; }
      });
      if (worst < 0) return;
      const o = this.taken[worst]!; if (o.stall >= 0) this.repark(o, sim); else this.free(o, sim); if (same) slot = worst;
      if (o.stall < 0 && (o.wreck || o.hurt)) this.send(o, 250);
    }
    const { X, Z, z } = this.stand(c), Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], s = this.settled[c.kind]!, at = new Float32Array(s.length);
    for (let i = 0; i < s.length; i += 3) for (let k = 0; k < 3; k++) at[i + k] = [c.px, c.py, z][k] + X[k] * s[i] + Y[k] * s[i + 1] + Z[k] * s[i + 2];
    const on = s[this.frame(c.kind).at]; // `put` turns the car around the front of its frame
    sim.put(slot, at, [X[0] * c.v - c.hy * c.turn * on, X[1] * c.v + c.hx * c.turn * on, X[2] * c.v], c.turn, c.prey ? KINDS[c.kind] : !!c.cop); if (c.prey) sim.suffers(c.prey.flat, sim.carCount + slot);
    c.slot = slot; c.real++; c.calm = 0; c.hit = -1; c.gas = 0; c.acc = c.a; c.was = c.v; this.taken[slot] = c;
  }
  free(c: Driver, sim?: Sim) { if (c.slot < 0) return; sim?.away(c.slot); this.taken[c.slot] = undefined; c.slot = -1; c.yaw = c.bend = 0; }

  /** Learns from the physics where a real car is and what has happened to it. */
  private sense(c: Driver, sim: Sim, dt: number) {
    const w = sim.where(c.slot), l = Math.hypot(w.hx, w.hy) || 1, { on, left } = c.host?.frame ?? this.frame(c.kind); // the frame's middle is not quite the car's
    c.hx = w.hx / l; c.hy = w.hy / l; c.px = w.x - on * c.hx + left * c.hy; c.py = w.y - on * c.hy - left * c.hx; c.v = w.vx * c.hx + w.vy * c.hy; if (this.ways) c.pz = sim.heightOf(sim.carCount + c.slot) - 0.45;
    c.acc += ((c.v - c.was) / dt - c.acc) * Math.min(1, dt * 6); c.was = c.v;
    if (c.prey || c.cop && c.cop.job !== 'patrol') { // on a mission: nothing startles them
      c.since = w.g > 0.15 ? 0 : c.since + dt; if (c.since === 0) c.hurt = true;
      if (w.up < 0.4) c.wreck = true;
      c.slide = Math.hypot(w.vx, w.vy) > 4 ? Math.atan2(c.hx * w.vy - c.hy * w.vx, c.v) : 0;
      return;
    }
    if (w.g > (c.host?.tows.length ? 1.2 : 0.15)) { // a trailer knocks against what pulls it all the time
      if (c.since > 1.2) { // a new blow. A driver who is startled keeps the foot and the hands where they are
        c.hit = 0; c.hurt = true; c.daze = this.reaction() * 0.8; c.stood = 0; c.pause = 2 + 5 * this.dice(); c.panic = this.dice() < 0.35;
        c.mood = this.dice() < 0.6 ? 'on' : 'stop'; c.goal = 0; c.passing = undefined;
      }
      c.since = 0;
    } else c.since += dt;
    if (c.hit >= 0) c.hit += dt;
    if (w.peakG > 9 || w.broken > 12) c.bad = true; // not going any further
    if (c.bad) c.mood = 'stop';
    let best = 1e9;
    for (let k = Math.max(0, c.near - 3); k < Math.min(c.d.length - 1, c.near + 12); k++) {
      const ex = c.x[k + 1] - c.x[k], ey = c.y[k + 1] - c.y[k], m = Math.hypot(ex, ey), u = clamp(((c.px - c.x[k]) * ex + (c.py - c.y[k]) * ey) / m, 0, m), d = Math.hypot(c.px - c.x[k] - ex * u / m, c.py - c.y[k] - ey * u / m);
      if (d < best) { best = d; c.near = k; c.at = c.d[k] + u; c.aside = (ex * (c.py - c.y[k]) - ey * (c.px - c.x[k])) / m; }
    }
    const back = c.x[c.near + 1] === undefined ? false : (c.x[c.near + 1] - c.x[c.near]) * c.hx + (c.y[c.near + 1] - c.y[c.near]) * c.hy < 0;
    if (c.host) { if (w.up < 0.5 || best > 60 || c.host.tries > 8) c.wreck = true; }
    else if (w.up < 0.5 || best > 30 || (c.hurt && Math.hypot(w.vx, w.vy) < 0.6 && (c.bad || best > 9 || back)) || (c.hit > 8 && c.stuck > 6 && c.mood === 'on' && !c.blocked)) c.wreck = true;
    c.slide = Math.hypot(w.vx, w.vy) > 4 ? Math.atan2(c.hx * w.vy - c.hy * w.vx, c.v) : 0;
  }
  /** Drives a real car, or lets it glide again once nothing is near. */
  private pedals(c: Driver, sim: Sim, dt: number, loose: Thing[]) {
    if (c.wreck) { const still = Math.abs(c.v) < 0.6; sim.drive(c.slot, { gas: 0, brake: 0, steer: c.steer, handbrake: still ? 1 : 0.3 }); return; }
    if (c.hit >= 0 && c.hit < c.daze) { sim.drive(c.slot, { ...c.foot, steer: c.steer, handbrake: 0 }); return; }
    const { front, rear } = c.type.shape, reach = 0.7 + front - rear + Math.max(0, c.v) * 0.42, ahead = this.spot(c, c.at + reach), lane = this.spot(c, c.at + reach - 2), aside = c.aside;
    const l = Math.hypot(ahead.x - lane.x, ahead.y - lane.y) || 1, slope = Math.min(0.4, 2.4 * this.care ** 2 / Math.max(c.v, 1)); // changes lanes at walking pace, sideways
    const ease = aside + clamp(c.goal - aside, -reach * slope, reach * slope);
    const x = ahead.x - (ahead.y - lane.y) / l * (ease - aside), y = ahead.y + (ahead.x - lane.x) / l * (ease - aside);
    const turn = Math.atan2(c.hx * (y - c.py) - c.hy * (x - c.px), c.hx * (x - c.px) + c.hy * (y - c.py));
    const wanted = Math.atan(2 * (front - rear) * Math.sin(clamp(turn, -1.5, 1.5)) / Math.max(4, Math.hypot(x - c.px, y - c.py))), sliding = Math.abs(c.slide) > 0.25;
    c.steer += clamp(clamp(wanted, -0.55, 0.55) - c.steer, -1.6 * dt, 1.6 * dt); // nobody turns the wheel faster
    // The gas is found by feel. In a skid most let go of it, and some stamp on the brake.
    c.gas = clamp(c.gas + (c.a - c.acc) * 0.5 * dt, 0, 0.8);
    const go = c.a > -0.4 && !(c.v < 0.5 && c.a <= 0) && !sliding, stop = c.v > 0.4 && (sliding ? c.panic && c.hurt : c.a < -0.4);
    if (!go) c.gas = 0;
    c.foot = { gas: go ? clamp(0.04 + c.v * 0.006 + c.a * 0.12 + c.gas, 0, 0.9) : 0, brake: stop ? (sliding ? 0.45 : clamp((-c.a - 0.3) / c.type.pedal, 0, 1)) : 0 };
    sim.drive(c.slot, { ...c.foot, steer: c.steer, handbrake: c.v < 0.4 && (c.a <= 0 || c.v < -0.5) ? 1 : 0 });
    // Back to gliding: undamaged and nothing near, or out of sight.
    c.calm = loose.some(t => t.car !== c && soon(c, t, 1.4)) ? 0 : c.calm + dt;
    const a = this.spot(c, c.at + front), b = this.spot(c, c.at + rear), m = Math.hypot(a.x - b.x, a.y - b.y) || 1, along = ((a.x - b.x) * c.hx + (a.y - b.y) * c.hy) / m;
    if (c.calm > 0.5 && !c.crew?.stays && (!c.hurt ? along > 0.9995 && Math.abs(c.aside - c.goal) < 0.8 : this.gap(c) > 160)) { this.free(c, sim); c.hit = -1; c.hurt = false; c.mood = 'on'; }
  }

  // --- Cars for the jobs -----------------------------------------------------------------------------------------------
  /** Leaves a car somewhere with nobody in it. */
  strand(at: { x: number; y: number; z: number; heading: number }, turn: number, dice: number): Driver {
    const c = new Driver(), way = at.heading + turn; c.kind = Math.min(2, Math.floor(dice * 3)); c.type = kindOf(c.kind); Object.assign(c, { px: at.x, py: at.y, pz: at.z, hx: Math.cos(way), hy: Math.sin(way), paint: Math.floor(dice * 7919) % PAINTS.length, wreck: true, replaced: 1 }); this.strays.push(c); return c;
  }
  private lie(things: Thing[], loose: Thing[], sim?: Sim) {
    for (const c of this.strays.slice()) {
      const far = this.gap(c); if (c.gone && far > 200 && !this.seen(c.px, c.py)) { this.free(c, sim); this.strays.splice(this.strays.indexOf(c), 1); continue; }
      const t: Thing = { x: c.px, y: c.py, z: c.pz, vx: 0, vy: 0, hx: c.hx, hy: c.hy, shape: c.type.shape, car: c, id: -1 }; things.push(t); if (!sim) continue;
      if (c.slot < 0) { if (far < 140 && !c.gone || far < 30) this.makeReal(c, sim, true); continue; }
      const w = sim.where(c.slot), l = Math.hypot(w.hx, w.hy) || 1, { on, left } = this.frame(c.kind); c.hx = w.hx / l; c.hy = w.hy / l; c.px = t.x = w.x - on * c.hx + left * c.hy; c.py = t.y = w.y - on * c.hy - left * c.hx; c.pz = t.z = sim.heightOf(sim.carCount + c.slot) - 0.45; t.vx = w.vx; t.vy = w.vy; t.hx = c.hx; t.hy = c.hy; loose.push(t);
      sim.drive(c.slot, { gas: 0, brake: 0, steer: 0, handbrake: 1 });
    }
  }

  // --- Parked cars -----------------------------------------------------------------------------------------------------
  /** Those that something is about to touch become real; after that they stay so until they are far away. */
  private stalls(sim: Sim, dt: number, things: Thing[], loose: Thing[], shells?: Float32Array) {
    const { parking } = this.ways!, shape = (k: number) => kindOf(k).shape;
    for (const c of this.parked.slice()) {
      const w = sim.where(c.slot), l = Math.hypot(w.hx, w.hy) || 1, { on, left } = this.frame(c.kind); c.hx = w.hx / l; c.hy = w.hy / l; c.px = w.x - on * c.hx + left * c.hy; c.py = w.y - on * c.hy - left * c.hx; c.pz = sim.heightOf(sim.carCount + c.slot) - 0.45; c.v = w.vx * c.hx + w.vy * c.hy;
      const fast = Math.hypot(w.vx, w.vy); if (w.g > 0.12 || fast > 0.5) c.pushed = true; c.calm = fast < 0.08 ? c.calm + dt : 0;
      const t = { x: c.px, y: c.py, z: c.pz, vx: w.vx, vy: w.vy, hx: c.hx, hy: c.hy, shape: c.type.shape, car: c, id: -1 }; things.push(t); if (fast > 0.4) loose.push(t);
      sim.drive(c.slot, { gas: 0, brake: 0, steer: 0, handbrake: 1 });
      if (c.pushed ? this.reach(c) > 260 : c.calm > 1 && this.gap(c) > 14) this.repark(c, sim);
    }
    for (const t of [undefined, ...loose]) { // first the shells
      if (t ? Math.hypot(t.vx, t.vy) < 0.4 : !shells) continue;
      for (const k of t ? parking.hit(t, shape) : parking.shot(shells!)) {
        const c = new Driver(), [x, y, z, yaw] = parking.of(k); Object.assign(c, { stall: k, px: x, py: y, pz: z, hx: Math.cos(yaw), hy: Math.sin(yaw), paint: parkedPaint(k, PAINTS.length), wreck: true });
        const kinds = [parkedKind(k), 0, 1, 2, 3], free = (kind: number) => this.taken.some((o, s) => !o && SLOT_KINDS[s] === kind), kind = kinds.find(free);
        if (kind === undefined) { const o = this.parked.reduce<Driver | undefined>((a, b) => (!a || this.gap(b) > this.gap(a) ? b : a), undefined); if (!o || this.gap(o) < 45) continue; this.repark(o, sim); }
        c.kind = kinds.find(free)!; c.type = kindOf(c.kind); this.makeReal(c, sim, true); if (c.slot < 0) continue;
        parking.moved.add(k); this.parked.push(c);
      }
    }
  }
  private repark(c: Driver, sim: Sim) { this.free(c, sim); this.parked.splice(this.parked.indexOf(c), 1); this.ways!.parking.moved.delete(c.stall); }
  /** For the trains: whether anything is on the track at `y` between two places. */
  onTrack(y: number, from: number, to: number, sim?: Sim) {
    const a = Math.min(from, to), b = Math.max(from, to), near = (x: number, q: number, s: Shape) => x > a - s.tail && x < b + s.nose && Math.abs(q - y) < 1.7 + s.nose, low = (x: number, q: number, z: number) => z < levelAt(this.land, x, q) + 3;
    if (sim) for (let k = 0; k < sim.carCount; k++) { const w = sim.of(k); if (near(w.x, w.y, shapeOf(sim.kind(k))) && low(w.x, w.y, sim.heightOf(k) - 0.3)) return true; }
    return this.cars.some(c => near(c.px, c.py, c.type.shape) && low(c.px, c.py, c.pz)) || this.parked.some(c => near(c.px, c.py, c.type.shape));
  }

  slotOf(k: number) { return this.taken[k]; }
  /** Who is at the bus stops near these places, see busstops.ts. `time`: what the picture's clock says, s. */
  visits(from: { x: number; y: number }[], time: number) { return this.want && this.mix.includes(BUS) ? this.stops.pack(from, time - this.clock) : undefined; }
  /** Who sits in the buses near these places: `ROW` numbers for each, see aboard.ts. */
  loads(from: { x: number; y: number }[], far = 140): Uint8Array | undefined {
    if (!this.want || !this.mix.includes(BUS)) return; const out: number[] = []; this.cars.forEach((c, k) => { if (c.kind === BUS && k < 256 && from.some(m => Math.hypot(m.x - c.px, m.y - c.py) < far)) out.push(k, c.replaced & 255, ...this.loadOf(c).settle(this.clock)); }); return out.length ? Uint8Array.from(out) : undefined;
  }
  /** Everything the picture needs, `PACK` numbers per car. `time`: what the picture's clock says, s. */
  pack(time = this.clock): Float32Array {
    const all = this.strays.length ? [...this.cars, ...this.strays] : this.cars, out = new Float32Array(all.length * PACK);
    all.forEach((c, k) => { const { X, Z, z } = this.stand(c); out.set([c.px, c.py, z, ...X, ...Z, c.spin % (Math.PI * 2), c.steer, c.slot, c.replaced, c.real, c.paint, !c.cop ? 0 : c.gone || c.wreck || (!this.police.chasing && this.police.state !== 'busted') || (c.cop.job === 'patrol' && this.police.state !== 'busted') ? 1 : 2, c.kind, c.lamps.code, c.lamps.since - this.clock + time], k * PACK); });
    return out;
  }
}
const G = [0, 0, 0];

/** Whether two could touch soon if they went on as they are, with room for a sudden swerve. */
function soon(c: Driver, t: Thing, more = 1) {
  const dx = t.x - c.px, dy = t.y - c.py, d2 = dx * dx + dy * dy, vx = t.vx - c.hx * c.v, vy = t.vy - c.hy * c.v, v = Math.hypot(vx, vy);
  const long = c.type.shape.nose + t.shape.nose - 4.6, wide = c.type.shape.side + t.shape.side - 1.9, big = Math.max(0, long, wide);
  if (d2 > ((9 + big + v * 0.55) * more) ** 2) return false;
  if (v < 0.5) return d2 < ((5.6 + big) * more) ** 2;
  const when = clamp(-(dx * vx + dy * vy) / (v * v), 0, 1.2);
  return (dx + vx * when) ** 2 + (dy + vy * when) ** 2 < ((5.2 + big) * more) ** 2;
}

const known = new WeakMap<Land, Junction[][]>();
/** Node places of a car once it has settled on its springs, its middle at 0, 0. For every kind there is. */
export async function settle(make: (car: CarFile, vehicle: string) => Promise<Sim>, kinds = [...new Set(SLOT_KINDS)], out: (Float32Array | undefined)[] = []): Promise<(Float32Array | undefined)[]> {
  for (const k of kinds) {
    const { car } = kindOf(k), s = await make(car, KINDS[k]); s.step(3000);
    const p = s.positions(), n = car.nodes.length; let x = 0, y = 0;
    car.nodes.forEach((q, i) => { x += (p[i * 3] - q.pos[0]) / n; y += (p[i * 3 + 1] - q.pos[1]) / n; });
    for (let i = 0; i < n; i++) { p[i * 3] -= x; p[i * 3 + 1] -= y; }
    out[k] = p;
  }
  return out;
}
