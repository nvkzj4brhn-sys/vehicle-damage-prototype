// Runs the physics in the background at its own pace and posts snapshots to the page.
import { DID, follow } from './shells.ts';
import { carOf, type Build, type Structure } from './structures.ts';
import { crowded, mapOf, PRESETS, type Preset } from './presets.ts';
import { staged, type Stage } from './carrier.ts';
import type { Load } from './payload.ts';
import { Limiter } from './limiter.ts';
import { pourOf, tankOf } from './fuel.ts';
import { hasCannon, WaterCannon, type WaterState } from './water.ts';
import { jam, LOCKED, order, shut, type Doors } from './doors.ts';
import { DOORS } from './garage/bus.ts';
import { relay, type Signal } from './signals.ts';
import { Fire, type Ease, type Fuelled } from './fire.ts';
import { HALT, Stations, type FuelState } from './stations.ts';
import { Railway, type RailState } from './rail.ts';
import { nearestRoad, WATER, type Land } from './land.ts';
import { cast, mix, slotCars, SLOT_KINDS } from './fleet.ts';
import { Brigade, type BrigadeState } from './brigade.ts';
import { MOST, REAL, REALS, settle, Traffic, type Thing } from './traffic.ts';
import { Cables, type Cable, type CableMove } from './cable.ts';
import { CrushRun, crushOf } from './crush.ts';
import { PairChase } from './pairchase.ts';
import { Pursuit, type PursuitSetup, type PursuitState } from './pursuit.ts';
import { Derby, type DerbySetup, type DerbyState } from './derby.ts';
import { PATROLS, type Chase } from './police.ts';
import { Pace } from './pace.ts';
import { buildCourse, COURSES, postsOf, spot, STEP, type Course, type Post } from './courses.ts';
import { Race, raceSlots, settleRivals, type RaceSetup, type RaceState } from './race.ts';
import { lead } from './city.ts';
import type { Item } from './center.ts';
import { buildsOf, clearRoad, clearSpot, heightOf, spaces, Taken, takenBy, takenOn, type Height } from './site.ts';
import { Placed } from './placed.ts';
import { begin, foresee, STEADY, type Foreseen } from './foresee.ts';
import { atOnce } from './forecast.ts';
import { Crew, helpersFor } from './cores.ts';
import { cores, DT, NO_INPUT, parkLand, Sim, trafficSetup, type CarReport, type Place, type CarFile, type Controls, type Forces, type Stats } from './sim.ts';
import { Drag, type DragSetup, type DragState } from './drag.ts';
import { Job, type Plan, type JobKind, type JobState, type Stray } from './jobs.ts';
import { Streets } from './route.ts';
import { jointsOf } from './crossways.ts';
import type { Setup } from './vehicles.ts';
import { Errand, type Task } from './errand.ts';
import { Net } from './waypoint.ts';
import { formOf, type Kept } from './kept.ts';
import type { Riders, Window } from './dummies.ts';

/** `vehicles`: what each car is, the player's first. */
export type ToWorker =
  // `left`: what is in the tank at the start, for tests
  // `job`: what to do in the city meanwhile. `anew`: a new one, even if it is the same kind
  // `mix`: which kinds of vehicles drive in the traffic, see fleet.ts
  | { type: 'start'; /** No ruts are left. */ level?: boolean; mix?: number[]; job?: { kind: JobKind; anew?: boolean; seed?: number; plan?: Plan }; task?: Task; /** In the career: the harm that the player's car has from before, and that it is to be told again and again. */ owned?: { kept?: Kept }; left?: number; preset: string; vehicles: string[]; speed: number; run: number; detail: Detail; structure?: Structure; setup?: Setup; ground?: number; at?: Place; here?: boolean; layout?: Pick<Preset, 'cars' | 'boxes' | 'poles' | 'ramps' | 'breakables' | 'people'>; placed?: Item[]; /** In the career: what stands there, and what lies on the trailer. */ stage?: Stage; aboard?: Load; riders?: Riders; tows?: Preset['tows']; race?: RaceSetup; drag?: DragSetup; derby?: DerbySetup; pursuit?: PursuitSetup; duo?: { setup?: Setup; by: number } } // duo: the second car has a driver too, set up like this, else with the easy handling; `by`: with `here`, whose place counts // race: against these opponents; with `here` the one going on is not started again.  here: repair the car on the nearest road instead of going back to the start
  | { type: 'foresee'; ask: number; preset: string; items: Item[]; me: Item; ends: (number | undefined)[]; ground: number } // the plan wants to know who of the traffic gets in the way there; ends: when each car has run into something else, s
  | { type: 'taken'; preset: string }     // the page wants to know what stands on that map, to build there
  | { type: 'job'; kind?: JobKind; plan?: Plan; task?: Task; seed?: number }      // begins to work, or stops, wherever the player is
  | { type: 'forge'; vehicle: string; how: string; speed: number } // in a world of its own: what a crash does to such a car, for the used cars of the career
  | { type: 'keep'; ask: number }        // the career wants to know how the player's car is now
  | { type: 'rate'; rate: number }       // 1 = real time, 0 = paused
  | { type: 'autoSlow'; on: boolean }
  | { type: 'controls'; controls: Controls }
  | { type: 'smooth'; how: boolean | 'mouse' }
  | { type: 'brakes'; power: number } // of the player's foot brake, 1 is standard
  | { type: 'breakdowns'; on: boolean } // of the player's car: overheating and flat tires
  | { type: 'fire'; ease: Ease; brigade?: boolean } // how easily fuel that runs out is lit, and whether the fire brigade comes
  | { type: 'fuel'; on: boolean; haste: number } // whether the player's car needs fuel, and how many times faster than in reality it is used up
  | { type: 'fill'; on: boolean }        // the pump beside the player's car
  | { type: 'aids' } & Omit<Setup, 'vehicle'>
  | { type: 'ground'; kind: number }     // see GROUNDS
  | { type: 'shift'; up: number }        // 1 or -1
  | { type: 'gun'; turn: number; lift: number; fire: boolean; kind: number; stable: boolean; hold: boolean; at?: { way: number; up: number } } // `at`: it turns that way by itself. Of the player's tank, see Sim.gun and Sim.stabilizer
  | { type: 'set'; run: number; lag: number } // this run is on the screen, for two players on that of the second one: a race can begin. `lag`: how much later they see it and are heard, s
  | { type: 'cable' } & CableMove
  | { type: 'mate'; does: MateMove }      // what the second driver does
  | { type: 'watch'; preset: string; mix?: number[] }    // nothing to calculate: another computer does. Only the picture of this place is needed
  | { type: 'police'; on: boolean }
  | { type: 'backup'; what: 'block' | 'spike' } // in the police chase: something to stop the runaway
  | { type: 'level' } // all ruts are gone
  | { type: 'wrecks'; count: number; ease: boolean } // how many of the others are real cars at once, and whether there may be fewer when the computer cannot keep up
  | { type: 'traffic'; count: number }; // cars driving in the park
/** What the driver of the second car can do; the same as the player. */
export type MateMove = Extract<ToWorker, { type: 'controls' | 'smooth' | 'brakes' | 'breakdowns' | 'fuel' | 'fill' | 'aids' | 'shift' | 'gun' | 'cable' }>;
/** A traffic car that is real at the moment. `use` changes when the slot gets another car. */
export interface SlotState { slot: number; use: string; paint: number; pos: Float32Array; strain: Float32Array; spin: number[]; asleep: boolean; skids?: Float32Array }
/** The fine car or the lighter basic one; `auto` picks the fine one when this device can keep up with it. */
export type Detail = 'auto' | 'fine' | 'basic';
export interface Snapshot {
  type: 'snapshot'; run: number; at: number; // wall-clock ms the positions belong to
  pos: Float32Array; strain: Float32Array; stats: Stats; parts: number[][]; asleep: boolean[]; spin: number[]; skids?: Float32Array; /** What sticks to the tires, four per car: up to 1 mud, down to -1 sand. */ soil?: Float32Array; ruts?: Uint16Array; whole?: boolean; cars?: CarReport[]; pieces?: Float32Array; stirred?: Float32Array; rate: number; load: number; /** How many cores work on it. */ cores?: number; behind: boolean; build: Build; builds?: Build[]; vehicles: string[]; // what the cars are; builds: of each, if they differ
 
  dummies?: Float32Array; aboard?: number[]; panes?: Window[]; // see dummies.ts: all their numbers, how many sit in each car, and the windows they broke
  cables?: (Cable | undefined)[]; // of the first and the second driver
  fuel?: (FuelState | undefined)[]; // the same
  flames?: Float32Array; leaks?: Float32Array; // see `pack` and `leaks` in fire.ts
  water?: (WaterState | undefined)[]; // of the first and the second driver, in a fire truck
  brigade?: BrigadeState; // the fire truck that comes when a car burns, see brigade.ts
  doors?: (Doors | undefined)[]; // those of the first and the second driver's bus, unless they are shut
  signals?: (Signal | undefined)[]; // the indicators of the first and the second driver, while one is on
  brakes?: boolean[]; // of each car, whether its driver is on the brake
  job?: JobState; visits?: Float64Array; // who is at the bus stops, see busstops.ts
  seats?: Uint8Array; buses?: Uint8Array; // who sits in the player's own bus, and in those of the traffic nearby, see aboard.ts
  hitched?: boolean[]; // whether each trailer still hangs on its car
  impacts: Float64Array; forces?: Forces; traffic?: Float32Array; slots: SlotState[]; police?: Chase; race?: RaceState; drag?: DragState; derby?: DerbyState; pursuit?: PursuitState; posted?: number; mate?: { stats: Stats; forces?: Forces; race?: RaceState; police?: Chase; posted?: number }; // mate: the same seen from the second car, if somebody drives it
 
  tanks?: (Float32Array | undefined)[]; fire?: Float32Array; shots?: Float64Array; holes?: Float64Array; // see shells.ts and holes.ts: the numbers of each car that is a tank, the shells in the air, and what they have done since the last snapshot
  // see `pack` in traffic.ts
  rail?: RailState; time?: number; empty?: number[]; // in the city: the trains and gates, seconds for the traffic lights, and the parked cars that are real now or were pushed away
}
/** How a car of the career is: its harm, where it stands and what is in its tank. */
export interface Kept1 { type: 'kept'; run: number; ask?: number; kept: Kept; at: Place; fuel: number; /** Where the trailer is that belongs to it. */ trailer?: Place }
export type FromWorker = { type: 'refused'; text: string } | Snapshot | Kept1 | { type: 'forged'; kept?: Kept } | ({ type: 'foreseen'; ask: number } & Foreseen) | { type: 'taken'; preset: string; list: Float32Array } | { type: 'land'; land: Land } | { type: 'fleet'; mix: number[]; settled: (Float32Array | undefined)[] } | { type: 'field'; run: number; settled: Float32Array[]; posts: Post[]; leads: [number, number][] } | { type: 'error'; message: string }; // fleet: which kinds of vehicles drive, and how each stands. field: how each opponent's car stands, before the first snapshot of a race, what stands beside the course, and in the city the traffic lights that favour it

let eased = 0, calm = 0; // when the number of real cars around was looked at last, and for how many s there has been room for more
const TICK = 8; // ms: pause between rounds
const SLOW = 0.1, SLOW_FOR = 0.18;   // speed and length (simulated s) of automatic slow motion
const FINE_LOAD: Record<number, number> = { 1: 0.4, 2: 0.25 };  // most of real time one fine car may take while it only rolls, by the number of cars: crashes take several times more
const BEHIND = 12;                   // rounds in one run that came too late before the basic car is used next time
/** How many cores help with the physics; every world has the same program. */
let crew: Crew | undefined, helping = -1;
const wall = () => performance.timeOrigin + performance.now();

let vehicles = ['sedan'];
/** Whether other cars drive there: in the park, not on the race track. */
const town = (p?: Preset) => !!p?.park && !p.race && !p.rough;
/** A race going on. The roads of the park are closed for it: no traffic. The streets of the city stay open. */
let duo = false, mateGun: Gun | undefined, mateTrigger = false; const mateWish = { smooth: false as boolean | 'mouse', brakes: 1, breakdowns: true, fuel: { on: true, haste: 10 }, controls: NO_INPUT }; // the second driver
let drag: Drag | undefined; // on the drag strip
let derby: Derby | undefined; // in the arena
let pursuit: Pursuit | CrushRun | PairChase | undefined; // the police chase as a game
let cables: Cables | undefined; // not in races
let owned = false, keptAt = 0; // the player's car is one of the career
let net: Net | undefined, job: Job | Errand | undefined, streets: Streets | undefined; const strays = new Map<Stray, Traffic['strays'][number]>(); // the job in the city; the cars that wait for it
let race: Race | undefined, raced = ''; const stood = new Map<string, Float32Array>(), courses = new Map<string, Course>();
const busy = () => crowded(preset) && (!race || race.open), townSize = () => SLOT_KINDS.length; // townSize: cars of the traffic in the physics, before those of the opponents
let limiters = [new Limiter(), new Limiter()], since = 0; // since: s since the pedals were last looked at
const posted = (k: number) => (busy() && traffic && !race ? traffic.police.posted(k) : 0);
const limited = (c: Controls, k: number) => { if (!c.limit || !sim || !busy()) return c; const w = sim.of(k); return limiters[k].hold(c, posted(k), (w.vx * w.hx + w.vy * w.hy) / (Math.hypot(w.hx, w.hy) || 1) * 3.6, since); };
const held = (c: Controls, k = 0) => (derby ? derby.held(c, k) : race ? race.held(c) : drag ? drag.held(c) : pursuit instanceof PairChase ? pursuit.held(limited(c, k), k) : limited(c, k)), steer = () => { if (drag?.setup.auto) return; sim?.controls(held(controls)); if (duo) sim?.command(1, held(mateWish.controls, 1)); };
let sim: Sim | undefined, preset: Preset | undefined, run = 0, rate = 1, autoSlow = true, last = 0, pace = new Pace(DT, 0.06), sinceImpact = -1, controls = NO_INPUT, stamp = 0, build: Build = 'fine', late = 0, cost: number | undefined, sent = new Set<string>(), smooth: boolean | 'mouse' = false, traffic: Traffic | undefined, rail: Railway | undefined, settled: (Float32Array | undefined)[] = [], known = '', crowd = 0, police = true;
const crowds = new Map<number, Traffic>(); // of the park and of the city
let placed: Placed | undefined, lanes: Traffic | undefined, mixed: Build[] | undefined; // what the player has put on the map; and how each car is built, if not all the same
const tooSlow = new Set<number>(); // numbers of cars this device could not keep up with

/** The park or the track, built if it has not been yet. */
async function landOf(p: Preset) { await Sim.create(carOf('sedan', 'basic'), { ...p, other: undefined, placed: undefined, tows: undefined }, 0); /* only the ground: what is placed there comes with the drive */ return parkLand(mapOf(p))!; }
/** Share of real time one fine car takes on this device. */
async function measure() {
  const p = PRESETS.find(p => p.id === 'wall')!, trial = await Sim.create(carOf('sedan', 'fine'), p, 0);
  let best = Infinity;
  for (let i = 0; i < 8; i++) { const t = performance.now(); trial.step(50); best = Math.min(best, performance.now() - t); }
  return best / (50 * DT * 1000);
}

type Gun = Omit<Extract<ToWorker, { type: 'gun' }>, 'type'>;
let gun: Gun = { turn: 0, lift: 0, fire: false, kind: 0, stable: true, hold: false }, trigger = false, pointed: (Float32Array | undefined)[] = [], pointedAt = 0; // trigger: pressed, though perhaps only for a moment
const AIM_EVERY = 30; // ms between two looks at what the gun points at: each follows a shell all the way
function tanks(at: number) {
  if (!sim!.armed) return {};
  const look = !!preset?.drive && at - pointedAt > AIM_EVERY, all = Array.from({ length: sim!.carCount }, (_, c) => sim!.tank(look && c <= +duo, c)); if (look) pointedAt = at;
  for (let c = 0; c <= +duo; c++) { const mine = all[c], was = pointed[c]; if (mine) { if (look) pointed[c] = mine; else if (was) mine.set(was.subarray(9), 9); } }
  const { shells } = sim!.shells(); return { tanks: all, fire: shells.length ? shells : undefined, shots: shotsNow(), holes: sim!.holesSince() };
}
/** Shells that have struck light the fuel there. */
function shotsNow() { const l = sim!.shotsSince(); if (fuel.on && thirsty()) for (let i = 0; l && i < l.length; i += 8) if (l[i + 1] !== DID.fired && l[i + 1] !== DID.firedDart) fire.blast(l[i + 2], l[i + 3], l[i + 4]); return l; }
// ---- fuel. Only for driving freely: a race, the strip and the derby are over before a tank is empty.
let rescue = true, fuel = { on: true, haste: 10 }, fire = new Fire(), ease: Ease = 'sometimes', stations: Stations | undefined; const filling = [false, false], pumps = [-1, -1];
/** The police know why somebody is fast: a test or a drive against the clock for a customer, and a moment afterwards to slow down. */
let told = 0; function excuse(dt: number) { told = job?.kind === 'test' || job?.kind === 'trial' ? 12 : told - dt; if (traffic) traffic.police.excused = told > 0; }
let cannons: (WaterCannon | undefined)[] = []; const wishes = (k: number) => (k ? mateWish.controls : controls), noWater: number[][] = [];
/** The water cannons, and who has the right of way: traffic makes room for blue lights, and the police let them drive. */
function hose(dt: number) {
  cannons.forEach((c, k) => { if (c && sim) c.step(dt, sim, k, wishes(k), fire, preset?.park && !preset.race ? (stations ??= new Stations(parkLand(mapOf(preset))!)).hydrants : noWater); });
  if (busy() && traffic) for (let k = 0; k <= +duo; k++) traffic.police.urgent[k] = cannons[k]?.state.lights === 2;
}
/** The fire brigade. It stays away from races, and leaves the fire to a player who drives a fire truck. */
function help(dt: number) { const b = traffic?.brigade; if (b && sim) b.step(dt, sim, fire, rescue && burns() && !race && !cannons.length && job?.kind !== 'fire'); }
/** One round of the job. The broken car it needs is one of the traffic's. */
function work(dt: number) {
  const t = traffic!, s = sim!; for (const [stray, c] of strays) { stray.x = c.px; stray.y = c.py; stray.car = c.slot < 0 ? -1 : s.carCount + c.slot; }
  if (job!.kind === 'fire' && fire.ease === 'never') fire.ease = 'rarely'; const hitched = s.hitched();
  job!.step(dt, { sim: s, traffic: t, pursuit: pursuit?.state, fire, held: cables?.holds(0) ?? -1, unhook: () => cables?.drop(0), trailer: hitched.length ? hitched[0] : undefined, strand: (at, turn, dice) => { const c = t.strand(at, turn, dice), stray: Stray = { x: c.px, y: c.py, car: -1 }; strays.set(stray, c); return stray; }, forget: q => { const c = strays.get(q); if (c) c.gone = true; strays.delete(q); } });
}
/** The player begins to work: in the streets of the city, or on an errand over all roads. */
function hire(p: Preset, vehicle: string, j?: { kind: JobKind; seed?: number; plan?: Plan }, task?: Task): Job | Errand | undefined { const land = parkLand(mapOf(p))!; if (task) { if (!net || netOf !== land) { netOf = land; net = new Net({ ...land, joints: jointsOf(land) }); } return new Errand(task, net, vehicle, land); } return j && new Job(j.kind, land, vehicle, j.seed ?? Date.now() >>> 0, streets ??= new Streets(land), j.plan); }
let netOf: Land | undefined; const YARD = [612, -668]; // where the pieces go that a car of the career has lost before
/** Tells the page how the player's car is: for the career, which keeps it. */
function tellKept(ask?: number) {
  if (!sim) return; const p = sim.positions(), own = preset?.tows?.[0]?.behind === 0 ? sim.carCount - preset.tows.length : 0; let after = 0; for (let k = 0; k < own; k++) after += sim.fileOf(k).nodes.length;
  const where = (car: CarFile, from: number): Place => { const at = (id: string) => car.nodes.findIndex(q => q.id === id), f = at(car.frame.front), b = at(car.frame.back), [F, B] = [car.nodes[f].pos, car.nodes[b].pos], [i, j] = [(from + f) * 3, (from + b) * 3], way = Math.atan2(p[i + 1] - p[j + 1], p[i] - p[j]) - Math.atan2(F[1] - B[1], F[0] - B[0]), c = Math.cos(way), s = Math.sin(way); return { x: (p[i] + p[j]) / 2 - (F[0] + B[0]) / 2 * c + (F[1] + B[1]) / 2 * s, y: (p[i + 1] + p[j + 1]) / 2 - (F[0] + B[0]) / 2 * s - (F[1] + B[1]) / 2 * c, heading: way, z: p[i + 2] - 0.4 }; };
  const it = sim.keep(0); self.postMessage({ type: 'kept', run, ask, kept: it, fuel: sim.stats(undefined, undefined, false, 0).fuel, at: where(sim.fileOf(0), 0), trailer: own ? where(sim.fileOf(own), after) : undefined } satisfies Kept1, { transfer: [it.off.buffer, it.harm.buffer] as Transferable[] }); keptAt = wall();
}
const quit = () => { if (job && sim) for (let k = 0; k < sim.carCount; k++) sim.carry(k); for (const c of strays.values()) c.gone = true; strays.clear(); if (job?.kind === 'heist' && traffic) traffic.police.fierce = undefined; job = undefined; fire.ease = ease; };
/** Whether fuel can burn: always while the fire brigade is needed. */
const burns = () => thirsty() && (fuel.on || job?.kind === 'fire');
const thirsty = () => !!sim && !!preset?.drive && !race && !drag && !derby;
const refuel = (w: { on: boolean; haste: number }, car: number) => { if (!thirsty()) return; const had = sim!.stats(undefined, undefined, false, car).fuel >= 0; sim!.fuel(w.on, w.haste, car); if (w.on && !had) sim!.drain(1e9, car); }; // switched on, it starts full
const pour = (car: number, on: boolean) => { filling[car] = on; sim!.fill(on ? pourOf(tankOf(vehicles[car])!) : 0, car); };
/** Everybody whose car has a tank: the players, and traffic that is made of beams at the moment. */
function* fuelled(): Generator<Fuelled> {
  for (let k = 0; k < sim!.carCount; k++) { if (k === 1 && duo && !mateWish.fuel.on) continue; const file = sim!.fileOf(k); yield { car: k, key: `c${k}`, vehicle: file.name, file }; }
  if (busy() && traffic) for (let i = 0; i < townSize(); i++) { const c = traffic.slotOf(i); if (c) { const file = sim!.fileOf(sim!.carCount + i); yield { car: sim!.carCount + i, key: `t${c.id}-${c.replaced}-${c.real}`, vehicle: file.name, file }; } }
}
/** How this car stands with its fuel, and whether the pump goes on. */
function fuelOf(car: number, pos: Float32Array, s: Stats, stirred?: Float32Array): FuelState | undefined {
  if (s.fuel < 0) return; const file = carOf(vehicles[car], build), size = tankOf(vehicles[car])!.size;
  if (preset!.park && !preset!.race) { stations ??= new Stations(parkLand(mapOf(preset!))!); pumps[car] = Math.hypot(s.vx, s.vy) < HALT ? stations.reach(file, pos, car ? carOf(vehicles[0], build).nodes.length * 3 : 0, pumps[car], stirred) : -1; } else pumps[car] = -1;
  if (filling[car] && (pumps[car] < 0 || s.fuel > size - 0.01)) pour(car, false);
  return s.drips || pumps[car] >= 0 ? { drips: s.drips, pump: pumps[car], on: filling[car] } : undefined;
}
let blinks: (Signal | undefined)[] = [], gates: (Doors | undefined)[] = [];
/** The doors of a bus that somebody drives: open while the driver wants it, or by themselves when people get on and off in the job. As soon as the bus goes, they shut. */
function doors(t: number) {
  for (let k = 0; k <= +duo; k++) {
    if (vehicles[k] !== 'bus' || !preset?.drive) { gates[k] = undefined; continue; }
    const o = sim!.of(k), states = sim!.parts(k), ids = sim!.fileOf(k).parts.map(p => p.id), open = Math.hypot(o.vx, o.vy) < LOCKED && (!!wishes(k).doors || (!k && !!job?.boards));
    gates[k] = jam(order(gates[k], open, t), DOORS.map(d => (states[ids.indexOf(d.id)] ?? 0) > 0), t);
  }
  gates.length = 1 + +duo; const now = gates.map(d => (d && !shut(d, t) ? d : undefined)); return now.some(Boolean) ? now : undefined;
}
/** The indicators of both drivers' cars at this moment. */
function signals(t: number) { for (let k = 0; k <= +duo; k++) blinks[k] = relay(blinks[k], preset?.drive ? wishes(k).blink ?? 0 : 0, t); blinks.length = 1 + +duo; const all: (Signal | undefined)[] = blinks.map(b => (b!.way ? b : undefined)); if (placed) for (const [k, s] of (lanes ?? traffic)?.blinks(t) ?? []) all[k] = s; return all.some(Boolean) ? all : undefined; }
function post(at: number, currentRate: number, load: number, behind: boolean) {
  const pos = sim!.positions(), strain = sim!.strain(), stats = sim!.stats(pos, strain, !preset?.drive); // the energies are shown in crash tests only
  sinceImpact = stats.impactTime < 0 ? -1 : stats.time - stats.impactTime;
  const loss = stats.plastic + stats.fracture; if (stats.time > lost[0] && (loss - lost[1]) / (stats.time - lost[0]) > POWER) hotUntil = stats.time + 0.2;
  lost = [stats.time, loss];
  const reports = preset?.cars && sim!.reports(pos, strain);
  if (reports) { const last = Math.max(...reports.map(c => c.hitAt)); sinceImpact = last < 0 ? -1 : stats.time - last; } // each car's first hit counts
  const slots: SlotState[] = [], moving: ArrayBufferLike[] = [], theirs = busy() ? traffic?.pack(stats.time) : undefined, field = race?.pack(), cars = theirs && field ? new Float32Array(theirs.length + field.length) : theirs ?? field; if (theirs && field) { cars!.set(theirs); cars!.set(field, theirs.length); } // the opponents come last
  const real = (i: number, c: { id: number; replaced: number; real: number; paint: number } | undefined, kind: string) => { if (!c) return; const s = sim!.slot(i); moving.push(s.pos.buffer, s.strain.buffer); slots.push({ slot: i, use: `${kind}${c.id}-${c.replaced}-${c.real}`, paint: c.paint, ...s }); };
  if (cars) moving.push(cars.buffer);
  if (theirs) for (let i = 0; i < townSize(); i++) real(i, traffic!.slotOf(i), ''); if (field) for (let i = 0; i < race!.racers.length; i++) real(theirs ? townSize() + i : i, race!.slotOf(i), 'race');
  const other = duo ? sim!.stats(pos, strain, false, 1) : undefined, stirred = sim!.stirred(), ruts = sim!.pressed(), fuels = thirsty() ? [fuelOf(0, pos, stats, stirred), other && fuelOf(1, pos, other, stirred)] : [];
  if (ruts) moving.push(ruts.buffer);
  const msg: Snapshot = { pursuit: pursuit && { ...pursuit.state, who: pursuit.state.who && { ...pursuit.state.who }, strips: pursuit.state.strips.slice() }, cores: crew ? crew.now + 1 : cores.working, ...tanks(at), vehicles, ruts, soil: sim!.soiled(), fuel: fuels.some(Boolean) ? fuels : undefined, flames: burns() ? fire.pack() : undefined, leaks: burns() ? fire.leaks() : undefined, job: job && { ...job.state, figures: job.state.figures.map(f => ({ ...f })) }, visits: theirs && traffic!.visits(sim!.cars.slice(0, duo ? 2 : 1).map((_, k) => sim!.of(k)), stats.time), seats: job?.seats, buses: theirs && traffic!.loads(sim!.cars.slice(0, duo ? 2 : 1).map((_, k) => sim!.of(k))), signals: signals(stats.time), doors: doors(stats.time), brakes: preset?.drive ? sim!.cars.map((_, k) => sim!.braking(k, k ? (k === 1 ? other?.gear : undefined) : stats.gear)) : undefined, water: cannons.some(Boolean) ? cannons.map(c => c && { ...c.state }) : undefined, brigade: theirs && traffic!.brigade?.state, mate: other ? { stats: other, forces: sim!.forces(1), race: race?.mate && race.stateOf(1), police: cars && police && !race ? traffic!.police.reportOf(1) : undefined, posted: posted(1) } : undefined, posted: posted(0), race: race?.state, drag: drag?.state, derby: derby?.state, cables: cables && [cables.state(0), duo ? cables.state(1) : undefined], police: theirs && police ? traffic!.police.report : undefined, hitched: preset?.tows?.length ? sim!.hitched() : undefined, stirred, dummies: sim!.dummies(), aboard: sim!.aboard, panes: sim!.panes(), impacts: sim!.impacts(), forces: preset?.drive ? sim!.forces() : undefined, traffic: cars, slots, ...(preset?.city && rail && traffic?.ways && { rail: rail.state, time: traffic.ways.time, empty: [...traffic.ways.parking.moved] }), type: 'snapshot', run, at, pos, strain, stats, cars: reports, pieces: sim!.pieceCount ? sim!.pieces() : undefined, spin: sim!.spins(), skids: sim!.skids(), parts: Array.from({ length: sim!.carCount }, (_, c) => sim!.parts(c)), asleep: Array.from({ length: sim!.carCount }, (_, c) => sim!.asleep(c)), rate: currentRate, load, behind, build, builds: mixed };
  self.postMessage(msg, { transfer: [pos.buffer, strain.buffer, ...moving] as Transferable[] });
}

const POWER = 5e4, FINELY = 8;  // W of bending metal from which snapshots come closer together, and steps between two of them then: for the replay in slow motion
let hotUntil = -1, lost = [0, 0]; // time and energy at the last snapshot

let wrecks = REAL, eases = true;
let brakes = 1, breakdowns = true, building = Promise.resolve();
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type !== 'forge') cores.helpers = helpersFor(navigator.hardwareConcurrency || 1);
  if (data.type === 'rate') rate = data.rate;
  else if (data.type === 'autoSlow') autoSlow = data.on;
  else if (data.type === 'smooth') { smooth = data.how; sim?.smooth(smooth); } // remembered for a car that is still being built
  else if (data.type === 'wrecks') { wrecks = Math.round(Math.min(REALS.most, Math.max(REALS.least, data.count))); eases = data.ease; if (traffic) traffic.wish = 0; } // looked at again in the next round
  else if (data.type === 'traffic') { crowd = Math.min(MOST, data.count); if (busy()) traffic?.setCount(crowd, sim); race?.busy(crowd > 0); }
  else if (data.type === 'backup') { const no = pursuit?.call(data.what); if (no) self.postMessage({ type: 'refused', text: no }); }
  else if (data.type === 'police') { police = data.on; if (busy()) traffic?.setPolice(pursuit?.state.role === 'crash' ? 0 : police || pursuit ? PATROLS : 0, sim); }
  else if (data.type === 'job') { quit(); if (sim && preset?.city && !race && !duo) job = hire(preset, vehicles[0], data.kind && { kind: data.kind, plan: data.plan, seed: data.seed }, data.task); }
  else if (data.type === 'keep') tellKept(data.ask);
  else if (data.type === 'forge') { try { const s = await Sim.create(carOf(data.vehicle, 'basic'), PRESETS.find(p => p.id === data.how)!, data.speed, DT, false); for (let k = 0; k < 14; k++) { s.step(200); await new Promise(r => setTimeout(r, 0)); } const it = s.keep(0); self.postMessage({ type: 'forged', kept: it }); } catch { self.postMessage({ type: 'forged' }); } }
  else if (data.type === 'brakes') { brakes = data.power; if (preset?.drive) sim?.brakes(brakes); }
  else if (data.type === 'breakdowns') { breakdowns = data.on; if (preset?.drive) sim?.suffers(breakdowns); }
  else if (data.type === 'level') sim?.smoothed();
  else if (data.type === 'fuel') { fuel = data; refuel(fuel, 0); if (!burns()) { fire = new Fire(Date.now()); fire.ease = ease; } }
  else if (data.type === 'fire') { fire.ease = ease = data.ease; rescue = data.brigade ?? true; }
  else if (data.type === 'fill') { if (thirsty()) pour(0, data.on && pumps[0] >= 0); }
  else if (data.type === 'aids') sim?.aids(data);
  else if (data.type === 'ground') { sim?.ground(data.kind); traffic?.weather(data.kind); race?.weather(data.kind); }
  else if (data.type === 'gun') { gun = data; trigger ||= data.fire; aim(); }
  else if (data.type === 'shift') sim?.shift(data.up);
  else if (data.type === 'controls') { controls = data.controls; steer(); }
  else if (data.type === 'mate') second(data.does);
  else if (data.type === 'cable') cables?.move(0, data);
  else if (data.type === 'set') { if (data.run !== run) return; if (race) race.waits = false; if (drag) { drag.waits = false; drag.lag = data.lag; } if (derby) derby.waits = false; if (pursuit instanceof PairChase) pursuit.waits = false; }
  else if (data.type === 'foresee') {
    const p = PRESETS.find(p => p.id === data.preset)!, land = crowded(p) ? parkLand(mapOf(p)) : undefined; if (!land || !settled.length) return;
    self.postMessage({ type: 'foreseen', ask: data.ask, ...foresee(land, settled, data.items, data.me, heightOf(p, land), { ground: data.ground, count: crowd, patrols: police ? PATROLS : 0, mix, closed: k => !!rail?.closed(k) }, data.ends) });
  }
  else if (data.type === 'taken') { const p = PRESETS.find(p => p.id === data.preset)!, list = takenAt(p); self.postMessage({ type: 'taken', preset: p.id, list }, { transfer: [list.buffer] as Transferable[] }); }
  else if (data.type === 'watch') {
    sim = undefined; race = undefined; drag = undefined; derby = undefined; pursuit?.end(); pursuit = undefined; cables = undefined; duo = false; quit(); const mine = ++run, before = building; let done = () => {}; building = new Promise(r => { done = r; }); await before;
    try { const p = PRESETS.find(p => p.id === data.preset)!; if (mine === run && p.park && !sent.has(p.id)) { if (town(p)) await stands(data.mix); if (!parkLand(mapOf(p))) await landOf(p); give(p); } if (mine === run && town(p)) { await stands(data.mix); tell(); } sim = undefined; } catch (e) { self.postMessage({ type: 'error', message: String((e as Error).message ?? e) }); } finally { done(); }
  }
  else {
    const old = data.here ? sim : undefined;
    sim = undefined;
    const mine = (run = data.run), before = building; let done = () => {};
    building = new Promise(r => { done = r; }); await before; // one at a time: there is only one world, and building it can pause while the physics is still being loaded
    try {
      if (mine !== run) return;
      const chosen: Preset = { ...PRESETS.find(p => p.id === data.preset)!, ...data.layout, tows: data.tows, ...(data.duo ? { duo: true } : {}) }, count = chosen.cars?.length ?? (data.duo || chosen.other ? 2 : 1), extra = data.placed?.filter(i => i.kind === 'car' && !i.me).length ?? 0;
      if (data.duo && !chosen.drag && !chosen.derby) chosen.other = { x: 0, y: 0, heading: 0, put: true };
      const picked = data.structure && data.structure !== 'current' ? data.structure : undefined; // a trial build is used whatever the crash detail says, or the comparison would mean nothing
      if (data.detail === 'auto' && !picked) cost ??= await measure();
      const good = data.detail === 'fine' || (data.detail === 'auto' && !tooSlow.has(count + extra + (data.tows?.length ?? 0)) && cost! < (data.race ? 0.12 : data.derby ? 0.24 / count : FINE_LOAD[count] ?? 0.5 / count)), form = data.owned?.kept?.form, wanted: Build = (form && (['fine', 'basic'] as const).find(b => formOf(carOf(data.vehicles[0], b)) === form)) || (picked ?? (good ? 'fine' : 'basic'));
      let place = data.at; if (data.pursuit?.role === 'crash') { const land = parkLand(mapOf(chosen)) ?? await landOf(chosen), def = COURSES.find(c => c.id === crushOf(data.pursuit!.crush).course)!, c = buildCourse(def, land!), p = spot(c, c.start + 2, 0); place = { x: p.x, y: p.y, heading: Math.atan2(p.hy, p.hx), ...(def.city ? { z: c.z[Math.round((c.start + 2) / STEP)] } : {}) }; }
      if (old && !data.at && chosen.park && preset?.id === chosen.id && parkLand(mapOf(chosen))) {
        const p = old.positions(), who = duo && data.duo?.by ? 1 : 0, skip = who ? carOf(vehicles[0], build).nodes.length : 0, n = carOf(vehicles[who], build), at = (id: string) => (skip + n.nodes.findIndex(q => q.id === id)) * 3, f = at(n.frame.front), b = at(n.frame.back);
        place = nearestRoad(parkLand(mapOf(chosen))!, p[f], p[f + 1], Math.atan2(p[f + 1] - p[b + 1], p[f] - p[b]), p[f + 2] - 0.4);
      }
      if (town(chosen)) await stands(data.mix); chosen.placed = data.placed; let ground: Height | undefined;
      if (data.placed?.length) { // nothing drives off from inside something else
        const land = chosen.park ? parkLand(mapOf(chosen)) ?? await landOf(chosen) : undefined; ground = heightOf(chosen, land);
        if (!land && place && !data.here) { const free = clearSpot(place, data.placed, new Taken(takenBy(chosen)), ground, data.vehicles[0], data.tows?.find(t => !t.behind)?.trailer); if (free !== place) place = free; }
        if (land && !(data.at && data.here)) { const from = place ?? land.start, to = clearRoad(land, from, data.placed, data.vehicles[0], data.tows?.find(t => !t.behind)?.trailer); if (to !== from) place = to; }
      }
      const key = data.race ? JSON.stringify([data.race, data.vehicles]) : ''; let next2 = data.here && race && key === raced && old ? race : undefined, field: Float32Array[] | undefined, posts: Post[] = [];
      if (data.race) {
        const def = COURSES.find(c => c.id === data.race!.course)!; const land = parkLand(mapOf(chosen)) ?? await landOf(chosen), course = courses.get(def.id) ?? buildCourse(def, land); courses.set(def.id, course);
        field = await settleRivals(data.race.rivals, stood, (c, s) => Sim.create(c, { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, 0, DT, false, undefined, undefined, s));
        if (next2) next2.rejoin(); else next2 = new Race(course, land, data.race, field, data.vehicles[0], Date.now() >>> 0, def.city ? townSize() : 0);
        if (next2.time < 0) next2.waits = true; // until it can be seen, see `set`
        next2.weather(data.ground ?? 0); place = data.here && next2.time > 0 ? next2.resume : next2.start; next2.busy(crowd > 0); chosen.boxes = (posts = postsOf(course, land)).map(b => ({ x: b.x, y: b.y, halfX: b.halfX, halfY: b.halfY, height: b.base + b.height, yaw: b.yaw }));
      }
      if (data.duo) chosen.breakables = undefined; // their pieces do not travel to the other computer
      if (data.duo && chosen.park && !parkLand(mapOf(chosen))) await landOf(chosen);
      if (data.duo && !chosen.drag && !chosen.derby) chosen.other = { ...(next2 ? next2.resumeOf(1) : data.pursuit ? inLine(chosen, place, data.pursuit.role === 'run' ? -16 : 16) : besides(chosen, place)), put: true };
      const builds = buildsOf(data.vehicles, wanted, data.detail, count, extra, chosen.tows) ?? data.vehicles.map(() => wanted);
      const [car, ...others] = data.vehicles.slice(0, count + extra).map((v, k) => carOf(v, builds[k])), tows = (chosen.tows ?? []).map((t, i) => ({ behind: t.behind, car: carOf(t.trailer, builds[count + extra + i]) }));
      const set = data.stage && (chosen.park || chosen.yard) ? staged(data.stage, heightOf(chosen, chosen.park ? parkLand(mapOf(chosen)) ?? await landOf(chosen) : undefined)) : undefined; if (set) chosen.rig = { slopes: set.slopes, blocks: set.blocks };
      const next = await Sim.create(car, chosen, data.speed, DT, false, place, data.race?.rivals.length ? [...(next2!.open ? slotCars() : []), ...raceSlots(data.race.rivals)] : crowded(chosen) && !data.race ? slotCars() : undefined, chosen.drive ? data.setup : undefined, others, data.riders, tows, data.duo ? data.duo.setup ?? 'easy' : data.drag?.lanes[1]);
      if (data.owned?.kept) { const [x, y] = YARD, z = heightOf(chosen, parkLand(mapOf(chosen)))(x, y); next.harm(0, data.owned.kept, [x, y, z]); }
      if (data.aboard && tows.length) next.carry(next.carCount - tows.length, [data.aboard], true);
      const strip = data.drag && chosen.drag ? new Drag(data.drag) : undefined; if (strip?.setup.auto) next.byAngle(0); if (strip && data.duo) strip.waits = true;
      const pit = data.derby && chosen.derby ? new Derby(data.derby) : undefined; if (pit) for (const k of pit.robots) { next.byAngle(k); next.suffers(breakdowns, k); } if (pit && data.duo) pit.waits = true;
      if (chosen.drive) { next.ground(data.ground ?? 0); next.brakes(brakes); next.suffers(breakdowns); }
      if (chosen.drive && !next2 && !strip && !pit) { next.fuel(fuel.on, fuel.haste); if (data.duo) next.fuel(mateWish.fuel.on, mateWish.fuel.haste, 1); if (data.left !== undefined) for (const k of data.duo ? [0, 1] : [0]) next.drain(data.left, k); } filling.fill(false); pumps.fill(-1); fire = new Fire(Date.now()); fire.ease = ease; if (chosen.park && !mapOf(chosen)) fire.water = z => z < WATER - 0.1;
      if (data.duo) { next.manned(1); next.brakes(mateWish.brakes, 1); next.suffers(mateWish.breakdowns, 1); next.smooth(mateWish.smooth, 1); next.command(1, mateWish.controls); }
      if (mine !== run) return;
      if (data.level) next.smoothed();
      race = next2; raced = key; drag = strip; derby = pit; duo = !!data.duo; cables = chosen.drive && !race && !drag && !derby ? new Cables(next, duo ? 2 : 1) : undefined; mateTrigger = false; cannons = chosen.drive ? data.vehicles.slice(0, duo ? 2 : 1).map(v => (hasCannon(v) ? new WaterCannon() : undefined)) : []; if (!cannons.some(Boolean)) cannons = []; gates = [];
      const before2 = data.here && pursuit && data.pursuit && JSON.stringify(pursuit.setup) === JSON.stringify(data.pursuit) ? pursuit.state : undefined; pursuit?.end(); pursuit = undefined;
      const wants = chosen.city && !race && !data.duo ? data.job : undefined; if ((wants || data.task) && job && job.kind === (wants ?? data.task)!.kind && job.vehicle === data.vehicles[0] && !wants?.anew && data.here && !race) job.repaired(); else { quit(); if (chosen.city && !race && !data.duo) job = hire(chosen, data.vehicles[0], wants, data.task); }
      owned = !!data.owned; keptAt = wall();
      if (crowded(chosen) && (!race || race.open)) {
        const map = mapOf(chosen), land = parkLand(map)!, at = place ?? land.start;
        const tried = !race && !job && !!chosen.placed?.some(atOnce); // a crash test: the same traffic every time, as the plan has foretold it
        traffic = crowds.get(map); if (tried || traffic?.steady) { if (traffic) for (const c of traffic.cars.slice()) traffic.remove(c); crowds.set(map, traffic = new Traffic(land, settled, tried ? STEADY : Date.now() >>> 0)); traffic.steady = tried; } if (!traffic) crowds.set(map, traffic = new Traffic(land, settled, Date.now() >>> 0)); traffic.brigade ??= new Brigade(land, traffic); traffic.mix = mix;
        if (land.city) { rail ??= new Railway(land.city, Date.now() >>> 0); traffic.ways!.closed = k => rail!.closed(k); next.railway(rail); }
        placed = ground && new Placed(chosen.placed!, ground, next); lanes = undefined; traffic.built = placed && { things: placed.things, spots: placed.spots, taken: land.city ? spaces(land.city.stalls, chosen.placed!) : [] }; if (set?.feet.length) { const own = traffic.built ?? { things: [], spots: [], taken: [] }; traffic.built = { things: [...own.things, ...standThings(set.feet)], spots: [...own.spots, ...set.feet], taken: own.taken }; }
        lead(land.city?.lights ?? [], race?.course.lights); traffic.guests = race?.things ?? []; traffic.racing = !!race && race.time > 0;
        limiters = [new Limiter(), new Limiter()]; { const t = traffic; begin(t, at, { ground: data.ground ?? 0, count: data.pursuit?.role === 'crash' ? Math.max(crowd, 90) : crowd, patrols: data.pursuit?.role === 'crash' ? 0 : police || data.pursuit ? PATROLS : 0, players: duo ? 2 : 1 }, () => placed?.follow(next, land, t) ?? 0); if (data.pursuit && duo && !race) { pursuit = new PairChase(data.pursuit, t); pursuit.waits = true; next.suffers(true); next.suffers(true, 1); } else if (data.pursuit && !race) { pursuit = data.pursuit.role === 'crash' ? new CrushRun(data.pursuit, t) : new Pursuit(data.pursuit, t, before2); next.suffers(true); } }
      } else { placed = ground && new Placed(chosen.placed!, ground, next); lanes = undefined; const land = chosen.park && placed?.roams ? parkLand(mapOf(chosen)) : undefined; if (land) { lanes = new Traffic(land, [], 1); lanes.weather(data.ground ?? 0); placed!.follow(next, land, lanes); } } // no traffic there, only those who drive what was put there
      if (data.pursuit && duo && !race && !pursuit) { pursuit = new PairChase(data.pursuit); pursuit.waits = true; next.suffers(true); next.suffers(true, 1); } give(chosen); if (town(chosen)) tell();
      if (race && field && !duo) self.postMessage({ type: 'field', run: mine, settled: field, posts, leads: race.course.lights });
      preset = chosen;
      build = wanted; mixed = extra ? builds : undefined; vehicles = data.vehicles; late = 0; sim = next; sim.smooth(smooth); steer(); trigger = false; pointed = []; aim(); pace = new Pace(DT, (wanted === 'basic' ? 0.06 : 0.12) * (count + (race ? 5 : 0)) + extra * 0.06); sinceImpact = -1; last = wall(); // what the last crash cost says nothing about this run
      hotUntil = -1; lost = [0, 0]; post(stamp = last, rate, 0, false);
    } catch (e) {
      self.postMessage({ type: 'error', message: String((e as Error).message ?? e) });
    } finally { done(); }
  }
};

const woods = new Map<number, Float32Array>(), standing = new Map<string, Float32Array>(); // the trees of each map, which the page takes away; and all that stands there
/** For the traffic: something as long and wide as that, which does not move. */
const standThings = (feet: ReturnType<typeof staged>['feet']): Thing[] => feet.map((f, k) => ({ x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, hx: Math.cos(f.heading), hy: Math.sin(f.heading), shape: { nose: f.long, tail: f.long, side: f.wide, front: 0, rear: 0, track: 1, radius: 0.3, rings: Array.from({ length: 3 }, (_, i) => f.long * ((2 * i + 1) / 3 - 1)) }, id: -300 - k }));
function takenAt(p: Preset): Float32Array { let l = standing.get(p.id); if (!l) { const land = p.park ? parkLand(mapOf(p)) : undefined; standing.set(p.id, l = land ? takenOn(land, woods.get(land.map) ?? forest(land), !!p.other) : takenBy(p)); } return l.slice(); }
/** All trees, in the region those of all three maps. */
const forest = (land: Land) => { if (!land.areas) return land.trees; const l: number[] = []; for (const { land: a, dx, dy } of [{ land, dx: 0, dy: 0 }, ...land.areas]) for (let q = 0; q < a.trees.length; q += 3) if (a.trees[q + 2] > 0) l.push(a.trees[q] + dx, a.trees[q + 1] + dy, a.trees[q + 2]); return Float32Array.from(l); };
/** The page draws the park or the track. Lists that only the picture needs are handed over instead of copied. */
function give(chosen: Preset) {
  if (!chosen.park || sent.has(chosen.id)) return; sent.add(chosen.id);
  const whole = parkLand(mapOf(chosen))!; woods.set(whole.map, whole.areas ? forest(whole) : whole.trees.slice()); const all: ArrayBufferLike[] = [], lists = (l: Land) => all.push(l.trees.buffer, l.treeKind.buffer, l.treeHeight.buffer, l.woods.buffer, ...[...l.tiles.values()].flatMap(t => [t.side.buffer, t.along.buffer])), bare = (l: Land): Land => (l.soft ? { ...l, soft: { map: new Int16Array(0), cells: new Uint8Array(0) } } : l); lists(whole); for (const a of whole.areas ?? []) lists(a.land);
  if (whole.city) for (const c of whole.city.chunks) all.push(c.place.buffer, c.info.buffer, c.look.buffer, c.index.buffer);
  const joints = jointsOf(whole); all.push(joints.buffer);
  const land: Land = whole.city ? { ...whole, joints, city: { ...whole.city, solids: [], meetings: [] }, areas: whole.areas?.map(a => ({ ...a, land: bare(a.land) })) } : { ...bare(whole), joints }; // the page does not need those
  self.postMessage({ type: 'land', land }, { transfer: all as Transferable[] });
}
const alone = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, stands = async (list?: number[]) => { cast(list); await settle((c, vehicle) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(vehicle)), [...new Set(SLOT_KINDS)].filter(k => !settled[k]), settled); };
/** Tells the page which kinds of vehicles drive, if they are others than it knows. */
function tell() { const key = SLOT_KINDS.join(); if (key === known) return; known = key; self.postMessage({ type: 'fleet', mix, settled: settled.map((s, k) => (SLOT_KINDS.includes(k) ? s : undefined)) }); }
/** Where the second player's car starts: beside the first one, or behind it where there may be no room. */
function besides(p: Preset, at?: Place): Place {
  if (!p.park) { const a = at ?? { x: 0, y: 0, heading: 0 }; return Math.hypot(a.x, a.y) < 3 ? { x: a.x, y: a.y - 4.2, heading: 0 } : { x: a.x - 10, y: a.y, heading: 0 }; }
  const land = parkLand(mapOf(p))!, a: Place = at ?? land.start; if (p.rough && at) return { x: a.x - 9 * Math.cos(a.heading), y: a.y - 9 * Math.sin(a.heading), heading: a.heading }; // at the start of a trail, no road is near
  const b = nearestRoad(land, a.x - 11 * Math.cos(a.heading), a.y - 11 * Math.sin(a.heading), a.heading, a.z);
  return Math.hypot(b.x - a.x, b.y - a.y) > 8 ? b : { x: a.x - 11 * Math.cos(a.heading), y: a.y - 11 * Math.sin(a.heading), heading: a.heading };
}
/** On the same road, so far ahead of the first car, or behind it: for a chase, the one who runs away is in front. */
function inLine(p: Preset, at: Place | undefined, by: number): Place { const land = parkLand(mapOf(p)); if (!land) return besides(p, at); const a: Place = at ?? land.start; return nearestRoad(land, a.x + by * Math.cos(a.heading), a.y + by * Math.sin(a.heading), a.heading, a.z); }
/** One round of the police chase. For two, the pedals are let go when it is one's turn. */
function chase(dt: number) { if (!pursuit || !sim) return; const s = pursuit.state, was = s.phase, free = !s.pair?.free; pursuit.step(dt, sim); if (s.pair && (was !== s.phase || free === !!s.pair.free)) steer(); }
function second(m: MateMove) {
  if (m.type === 'controls') mateWish.controls = m.controls; else if (m.type === 'smooth') mateWish.smooth = m.how; else if (m.type === 'brakes') mateWish.brakes = m.power; else if (m.type === 'breakdowns') mateWish.breakdowns = m.on; else if (m.type === 'fuel') mateWish.fuel = m;
  if (m.type === 'gun') { mateGun = m; mateTrigger ||= m.fire; aim(); }
  if (!duo || !sim) return; if (m.type === 'cable') return cables?.move(1, m);
  if (m.type === 'controls') sim.command(1, held(m.controls, 1)); else if (m.type === 'smooth') sim.smooth(m.how, 1); else if (m.type === 'brakes') sim.brakes(m.power, 1); else if (m.type === 'breakdowns') sim.suffers(m.on, 1); else if (m.type === 'fuel') refuel(m, 1); else if (m.type === 'fill') { if (thirsty()) pour(1, m.on && pumps[1] >= 0); } else if (m.type === 'aids') sim.aids(m, 1); else if (m.type === 'shift') sim.shift(m.up, 1);
}
/** Whom the police have stopped is out of the race. */
function hunt(r: Race, p: Traffic['police']) { const who = p.target - 1; r.hunted = p.chasing && who >= 0 ? who : -1; if (p.state === 'busted') r.caught(who); }
const point = (car: number, g: Gun, now: boolean) => { const t = sim!.tank(false, car); if (!t) return; const { turn, lift } = g.at ? follow(t, g.at) : g; sim!.gun(turn, lift, g.fire || now, g.kind, car); sim!.stabilizer(g.stable, g.hold, car); };
const aim = () => { if (sim?.armed && preset?.drive) { point(0, gun, trigger); if (duo && mateGun) point(1, mateGun, mateTrigger); } };
setInterval(() => {
  if (!sim) return;
  const now = wall(), elapsed = Math.min(now - last, 100);
  last = now;
  if (rate === 0) return;
  if (traffic) { const n = traffic.steady ? REAL : wrecks; if (traffic.wish !== n) { traffic.wish = traffic.most = n; calm = 0; } } // a drive that was tried out in advance keeps to what it was tried with
  const slowed = autoSlow && sinceImpact >= 0 && sinceImpact < SLOW_FOR;
  const current = slowed ? Math.min(rate, SLOW) : rate;
  // Never skip steps: if this machine is too slow, the crash plays slower instead.
  const n = pace.steps(elapsed, current);
  if (pace.dropped && build === 'fine' && ++late === BEHIND) tooSlow.add(sim.carCount);
  if (n > 0) {
    const t = performance.now(), load = pace.stepMs / (DT * 1000), finely = lost[0] < hotUntil && load < 0.6 ? FINELY : 20; let posting = 0;
    for (let k = n; k > 0; k -= 20) { // at most 10 ms between two looks of the drivers
      const some = Math.min(k, 20); if (gun.at || (duo && mateGun?.at)) aim();
      for (let j = some; j > 0; j -= finely) {
        sim.step(Math.min(j, finely)); const left = k - some + Math.max(0, j - finely);
        if (left && finely === FINELY) { const p = performance.now(); stamp = Math.max(stamp, now - (pace.owed + left) * DT * 1000 / current); post(stamp, current, load, pace.behind); posting += performance.now() - p; }
      }
      placed?.step(some * DT, sim, duo ? [sim.of(0), sim.of(1)] : [sim.of(0)]); if (lanes && placed) { lanes.built = { things: placed.things, spots: [], taken: [] }; lanes.step(some * DT, sim); }
      if (burns()) fire.step(some * DT, sim, fuelled); if (job && traffic) work(some * DT); if (cannons.length) hose(some * DT); excuse(some * DT); if (busy()) help(some * DT);
      if (race && !race.open) { race.step(some * DT, sim); steer(); } else if (drag) { const was = drag.state.phase; drag.step(some * DT, sim); if (was !== drag.state.phase) steer(); } else if (derby) { const was = derby.state.phase, n = derby.state.cars.filter(c => c.out).length; derby.step(some * DT, sim); if (was !== derby.state.phase || n !== derby.state.cars.filter(c => c.out).length) steer(); } else if (pursuit && !busy()) chase(some * DT); else if (traffic && busy()) { if (controls.limit || (duo && mateWish.controls.limit)) { since = some * DT; steer(); since = 0; } const t = traffic; if (pursuit) { t.police.urgent[0] = controls.lights === 2; chase(some * DT); } if (race) { t.guests = race.things; t.racing = race.time > 0; t.most = Math.max(3, t.wish + 1 - race.reals); } if (t.ways) t.ways.time += some * DT; t.step(some * DT, sim); if (preset?.city && rail) { rail.step(some * DT, (y, a, b) => t.onTrack(y, a, b, sim)); sim.railway(rail); } if (race) { race.around = t.things.filter(o => o.car); race.step(some * DT, sim); hunt(race, t.police); steer(); } }
    }
    if (trigger || mateTrigger) { trigger = mateTrigger = false; aim(); }
    const took = performance.now() - t - posting; pace.took(n, took);
    if (cores.working > 1) { crew ??= new Crew(cores.working - 1); const by = crew.next(n, took); if (by !== helping) sim.helped(helping = by); }
  }
  if (traffic && now - eased > 1000) { eased = now; const load = pace.stepMs / (DT * 1000); if (!eases) traffic.most = traffic.wish; else if (pace.behind) { calm = 0; traffic.most = Math.max(2, traffic.most - 2); } else if (load > 0.55) calm = 0; else if (++calm > 8 && traffic.most < traffic.wish) { calm = 4; traffic.most++; } } // too much for one core of the processor: fewer of the others are real cars, the rest glide along
  if (race) race.tired = pace.behind || pace.stepMs / (DT * 1000) > 0.8;
  if (traffic) traffic.police.tired = pace.behind || pace.stepMs / (DT * 1000) > 0.75;
  if (owned && now - keptAt > 7000) tellKept();
  if (!n) return; // in very slow motion there is a step only now and then
  stamp = Math.max(stamp, now - pace.owed * DT * 1000 / current); // the moment these positions belong to, not the moment they were ready
  post(stamp, current, pace.stepMs / (DT * 1000), pace.behind);
}, TICK);
