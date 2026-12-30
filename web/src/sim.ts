// Typed wrapper around the C++ physics: loads a car file, builds a crash test, steps it.
import { behind, couple, type Tow } from './hitch.ts';
import type { Cable, Hit } from './cable.ts';
import { canShare, onOne, onSeveral, type Spawn } from './cores.ts';
import CORES from './generated/physics-cores.ts';
import ALONE from './generated/physics-fast.ts';
import PLAIN from './generated/physics-plain.ts';
import { FAST } from './generated/skin.ts';
import { buildYard } from './yard.ts';
import { SOFT } from './offroad.ts';
import { buildLand, CELL, groundAt, HALF, SIDE, TREE_CELL, TREE_SIDE, WATER, type Land } from './land.ts';
import { build, type BondDef, type LinkDef, type PieceDef } from './breakable.ts';
import { roadside } from './roadside.ts';
import { hangingOf } from './venues.ts';
import { DECK, FINE, levelAt } from './city.ts';
import { RAIL_Y } from './cityplan.ts';
import { propsOf } from './cityprops.ts';
import { middles, TRAINS, type Railway } from './rail.ts';
import { aroundTank, tankOf } from './fuel.ts';
import { board, EACH, stand as standAt, type Riders, type Window } from './dummies.ts';
import { emptied, spread, type Load } from './payload.ts';
import { mapOf, LANE, type Preset } from './presets.ts';
import { fitsOn, kept, easedOf, settle, type Kept } from './kept.ts';
import { heightOf, lay, type Height } from './site.ts';
import { adapt, stopOf, tuneOf, VEHICLES, vehicleOf, type Setup } from './vehicles.ts';

/** Whether this browser knows vector instructions (all since 2023 do). The skin's small module is a ready example. */
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
/** How many cores besides the one that asks are to work on the physics, where the browser allows it; to be set before the first world is made. `spawn`: how to start them, outside a browser. */
export const cores: { helpers: number; working: number; spawn?: Spawn } = { helpers: 0, working: 1 };
export async function createPhysics() {
  if (!WebAssembly.validate(bytes(FAST))) return onOne(bytes(PLAIN)); if (cores.helpers > 0 && (cores.spawn || canShare())) try { const p = await onSeveral(bytes(CORES), cores.helpers, cores.spawn); cores.working = cores.helpers + 1; return p; } catch { /* then on one */ } return onOne(bytes(ALONE));
}

export const DT = 1 / 2000;

export interface CarFile {
  name: string;
  materials: Record<string, { k: number; damping: number; yield: number; break: number; wear?: number }>;
  nodes: { id: string; pos: number[]; mass: number; part: string; zone: string; radius: number; shell?: number; cover?: number }[];
  /** Outer surface, for contact with other cars: three nodes each, counterclockwise seen from outside. */
  surface: string[][];
  /** Beams that share a `joint` name let go together: a hinge, latch or mount. */
  beams: { a: string; b: string; material: string; joint?: string; k?: number; yield?: number; damping?: number }[]; // k, yield and damping: times the material's
  /** Detachable parts, by the `part` name on their nodes. Everything else is body. */
  parts: { id: string; label: string; hull?: boolean }[]; // hull: a box that holds together like a body, as a truck's cab
  /** How many times stouter than a passenger car its tires, stops, steering and brakes are, and how much stronger its engine in easy handling. */
  heft?: number; power?: number;
  /** Grip in easy handling: less than 1 for tall vehicles, which would fall over in every quick bend. */
  settled?: number; // realistic handling: times the rear tires' grip, so that a coarser structure drives like the fine one
  grip?: number; tail?: number; spare?: number; // tail: times that for the rear tires, of vehicles with little weight there; spare: see world.h
  struts: { a: string; b: string; k: number; damping: number; preload: number; travel: number; break: number }[];
  /** What a suspension type adds, see vehicles.ts: a tubular chassis and bump stops. They come after the struts, and nobody outside the physics has to know them. */
  added?: { tubes: { a: string; b: string }[]; tube: { k: number; damping: number; yield: number; break: number }; stops: { a: string; b: string; travel: number; times: number; damping: number }[] };
  wheels: {
    name: string; right: string; left: string; top: string; bottom: string; torqueMounts: string[]; radius: number; width: number;
    inertia: number; brake: number; driven: boolean; handbrake: boolean; steerRod: number; steerSign: number; links: number[]; /** The rod of a rear wheel that can be steered. */ tailRod?: number;
  }[];
  frame: { front: string; back: string };
  engine: string[];
  /** A trailer: its coupling in its own axes, the nodes around it, how far along its length it is straight, and the middle of its axles. */
  trailer?: { at: number[]; nodes: string[]; reach: number; axle: number; semi: boolean; /** Its goods: number of the node and kg. */ load?: [number, number][] };
  /** Tracks instead of steered wheels, and a gun: see garage/tank.ts. `front` and `back`: muzzle and breech. Of each beam of a motor, `a` is the end on the part that turns around `axis` through `at`. */
  tank?: { tracks: string[]; front: string; back: string; motors: { part: string; at: number[]; axis: number[]; low: number; high: number; beams: number[] }[] };
}

export const STATS = ['time', 'impactTime', 'peakG', 'brokenBeams', 'vx', 'vy', 'startEnergy', 'kinetic', 'stored',
  'plastic', 'damping', 'fracture', 'friction', 'error',
  'forward', 'rpm', 'gear', 'engine', 'px', 'py', 'skid', 'wheel', 'heat', 'water', 'leak', 'cooked', 'spin0', 'spin1', 'spin2', 'spin3', 'spin4', 'spin5', 'spin6', 'spin7', 'air0', 'air1', 'air2', 'air3', 'askew0', 'askew1', 'askew2', 'askew3', 'boost', 'charge', 'motor', 'nitro', 'fuel', 'drips', 'sips'] as const;
export type Stats = Record<(typeof STATS)[number], number> & { dent: number; otherDent: number };

export interface Controls { gas: number; brake: number; steer: number; handbrake: number; /** Nitrous, or all of a hybrid's motor. */ boost?: number; /** 1: only as fast as is posted, see limiter.ts. */ limit?: number; /** Indicators: 1 left, 2 right, 3 both, see signals.ts. */ blink?: number; /** In a bus: 1 for open doors, see doors.ts. */ doors?: number; /** In the fire truck, where `boost` opens the water: blue lights (1) with the siren (2), and where on the map the driver looks, rad. */ lights?: number; look?: number; /** Rear wheels that steer: 0 straight, 1 by themselves, 2 against the front ones, 3 with them, 4 by hand, to `tail`: 1 is all the way to the left. */ tailWay?: number; tail?: number; /** 1: low range. */ low?: number }
export const NO_INPUT: Controls = { gas: 0, brake: 0, steer: 0, handbrake: 0 };

/** Speeds in m/s; `hitAt` is the time of the first hit in s, -1 before; `change` the most that hits have changed its velocity within 0.15 s. */
export interface CarReport { speed: number; hitAt: number; hitSpeed: number; change: number; peakG: number; broken: number; dent: number }

/** Where to put the player's car in the park. */
export interface Place { x: number; y: number; heading: number; z?: number } // z: about how high, where a bridge crosses above

/** How traffic is set up: without stability control, so that it can be spun around. */
export const trafficSetup = (vehicle: string): Setup => ({ vehicle, aids: 'abs', manual: false });
/** A car of the traffic, ready to be put into the park. */
export interface SlotCar { vehicle: string; car: CarFile; setup?: Setup } // setup: of a racing car, see race.ts

/** Police cars: the same body with a much stronger engine, stability control and a little more grip. */
export const PURSUIT: Setup = { vehicle: 'sedan', aids: 'all', manual: false };
const POWER = 2.5;

/** The beams of a car that others get to see, and those that only a suspension type adds. */
const shown = (c: CarFile) => c.beams.length + c.struts.length, hidden = (c: CarFile) => (c.added ? c.added.tubes.length + c.added.stops.length : 0);

export class Sim {
  readonly carCount: number;
  /** What each car is made of: the player's first, then the other ones. The lists of numbers below follow this order. */
  readonly cars: CarFile[] = [];
  readonly nodeCount: number; // of the player's car
  readonly beamCount: number;
  readonly partCount: number;
  /** Traffic cars, listed after the others: always there, but out of the world until `put` somewhere. */
  readonly slots: SlotCar[];
  /** Of all breakable obstacles, in the order of `build`. */
  pieceCount = 0;
  /** Crash test dummies: in the cars, one car after the other, then those that stand around. */
  dummyCount = 0; readonly aboard: number[] = []; private windows: Window[] = [];
  private slotAt = [0]; private slotBeamAt = [0]; // first node and beam of every traffic car, after those of the others
  private p: any;
  private meters: ((pos: Float32Array, strain: Float32Array) => number)[];
  /** Where each car's numbers start in the lists, and last where the traffic cars' start. */
  private nodeAt = [0]; private beamAt = [0]; private shownAt = [0]; private partAt = [0];
  private dents: number[] = [];
  private turnOf = 0;
  /** Realistic driving with one of the vehicles; without it the player drives the sedan with the easy handling. */
  private setups: (Setup | undefined)[] = []; // of the player's car, and of the second one if somebody drives that too
  /** End stops of the front wheels' steering. */
  private stops: number[][] = [];

  private constructor(p: any, car: CarFile, preset: Preset, speedKmh: number, dt: number, ice: boolean, land?: Land, place?: Place, slots: SlotCar[] = [], setup?: Setup, others: CarFile[] = [], riders?: Riders, tows: Tow[] = [], rival?: Setup | 'easy') {
    if (car.tank) setup = undefined; // it drives the same in both ways of handling
    this.p = p; this.setups = [setup]; this.gives = !!land?.soft; this.surface = heightOf(preset, land); if (land?.city) this.level = (x, y, z) => levelAt(land, x, y, z);
    const plain = car; if (setup) car = adapt(car, vehicleOf(setup.vehicle), setup.more);
    const made = new Map<string, CarFile>(); this.slots = slots.map(({ vehicle, car, setup: s }) => { const key = vehicle + (s?.more ? JSON.stringify(s.more) : ''); return { vehicle, setup: s, car: made.get(key) ?? made.set(key, adapt(car, vehicleOf(vehicle), s?.more)).get(key)! }; });
    this.slots.forEach(({ car: c }, i) => { this.slotAt.push(this.slotAt[i] + c.nodes.length); this.slotBeamAt.push(this.slotBeamAt[i] + shown(c) + hidden(c)); });
    this.nodeCount = car.nodes.length;
    this.beamCount = car.beams.length + car.struts.length; // struts follow the beams
    this.partCount = car.parts.length;
    const base = preset.cars?.length ?? (preset.other ? 2 : 1), height = preset.placed?.length ? heightOf(preset, land) : undefined, laid = height && lay(preset.placed!, height), put = laid?.cars ?? [], free = base + put.length; this.carCount = free + tows.length; // what was put there comes after the others, and trailers last
    for (let k = 0; k < this.carCount; k++) {
      const c = k >= free ? tows[k - free].car : k ? (k === 1 && rival && rival !== 'easy' ? adapt(others[0] ?? plain, vehicleOf(rival.vehicle), rival.more) : (preset.derby && k > (rival ? 1 : 0)) || (k >= base && !others[k - 1].tank) ? adapt(others[k - 1], vehicleOf(others[k - 1].name)) : others[k - 1] ?? plain) : car; this.cars.push(c);
      this.nodeAt.push(this.nodeAt[k] + c.nodes.length); this.beamAt.push(this.beamAt[k] + shown(c) + hidden(c)); this.shownAt.push(this.shownAt[k] + shown(c)); this.partAt.push(this.partAt[k] + c.parts.length + 1); // each car's list of parts starts with its body
    }
    const [, second] = this.cars; if (this.carCount < 2) rival = undefined; else if (rival && second.tank) rival = 'easy'; const mate = rival === 'easy' ? undefined : rival; // the second car's own setup
    p._sim_create();
    const v = speedKmh / 3.6;
    const own = turn(car, preset.heading, preset.tumble);
    /** Puts the trailers behind the cars in front, moving as these do. `at`: where those stand. */
    const tow = (at: number[][][], move: (k: number) => number[], ground: (x: number, y: number) => number = () => 0) => tows.forEach(({ behind: k, car: c }, i) => { if (k >= base) return; load(p, c, behind(this.cars[k], at[k], c, ground), 0, 0); p._sim_velocity(free + i, ...move(k)); });
    /** Those that drive straight on have their speed from the first moment on, along the slope. */
    const speedy = (c: (typeof put)[number]): [number, number, number] => { const v = c.speed / 3.6, x = Math.cos(c.heading), y = Math.sin(c.heading), up = (height!(c.x + x, c.y + y, c.z + 1.5) - height!(c.x - x, c.y - y, c.z + 1.5)) / 2; return [v * x, v * y, v * up]; };
    /** The cars the player has put there, parked, and then their trailers. */
    const park = () => { const at = put.map((c, i) => { const mine = stand(this.cars[base + i], height!, c); load(p, this.cars[base + i], mine, 0, 0); if (c.auto === 'line') p._sim_velocity(base + i, ...speedy(c)); else p._sim_controls(base + i, 0, 0, 0, 1); return mine; }); if (put.length) this.late = () => tows.forEach(({ behind: k, car: c }) => { if (k >= base) load(p, c, behind(this.cars[k], at[k - base], c, (x, y) => height!(x, y, put[k - base].z + 1.5)), 0, 0); });
      if (put.length) { const trailers = this.late!; this.late = () => { trailers(); tows.forEach(({ behind: k }, i) => { const c = put[k - base]; if (c?.auto === 'line') p._sim_velocity(free + i, ...speedy(c)); }); }; } };
    if (land) {
      p._sim_land();
      const at: Place = place ?? land.start;
      const mine = stand(car, levelOn(land), at); load(p, car, mine, 0, 0); if (base > 1) load(p, second, stand(second, levelOn(land), preset.other?.put ? preset.other : land.parked), 0, 0);
      const ground = groundAt(land.height, at.x, at.y), cos = Math.cos(at.heading), sin = Math.sin(at.heading);
      p._sim_velocity(0, v * cos, v * sin, v * (ground[1] * cos + ground[2] * sin)); // along the slope, or a fast car would start in the air
      if (base > 1) p._sim_controls(1, 0, 0, 0, 1);
      park(); tow([mine], () => [v * cos, v * sin, v * (ground[1] * cos + ground[2] * sin)], (x, y) => (land.city ? levelAt(land, x, y, (at.z ?? -1e9) + 0.6) : groundAt(land.height, x, y)[0])); this.late?.();
      this.slots.forEach(({ car }, i) => load(p, car, car.nodes.map(n => n.pos), 1e5 + i * 1000, 0));
      for (const b of [...land.buildings, ...land.walls]) p._sim_box(b.x, b.y, b.halfX, b.halfY, b.base + b.height, b.yaw);
      for (const { land: l, dx, dy } of land.areas ?? []) for (const b of [...l.buildings, ...l.walls]) p._sim_box(b.x + dx, b.y + dy, b.halfX, b.halfY, b.base + b.height, b.yaw);
      for (const h of hangingOf(land)) p._sim_block(h.x, h.y, h.halfX, h.halfY, h.bottom, h.top, h.yaw);
      if (land.city) this.buildCity(p, land);
    } else if (preset.cars) {
      preset.cars.forEach((c, k) => {
        load(p, this.cars[k], turn(this.cars[k], c.heading), c.x, c.y);
        if (preset.derby) { p._sim_controls(k, 0, 0, 0, 1); return; } p._sim_velocity(k, c.speed / 3.6 * Math.cos(c.way), c.speed / 3.6 * Math.sin(c.way), 0); p._sim_rolls(k, +c.rolls);
      });
      tow(preset.cars.map((c, k) => turn(this.cars[k], c.heading).map(([x, y, z]) => [x + c.x, y + c.y, z])), k => { const c = preset.cars![k]; return [c.speed / 3.6 * Math.cos(c.way), c.speed / 3.6 * Math.sin(c.way), 0]; });
      if (!preset.derby) p._sim_each();
    } else if (preset.drag) { // side by side, each with its nose at the line
      [car, second].forEach((c, k) => { const at = turn(c, 0); load(p, c, at, -Math.max(...at.map(n => n[0])) - 0.15, k ? -LANE : LANE); p._sim_controls(k, 0, 0, 0, 1); });
    } else if (preset.other) {
      const o = preset.other, there = turn(second, o.heading);
      // In a crash test the other car's nearest point is at x = 0. In free drive its position is given directly.
      const x = preset.drive ? o.x : -Math.min(...there.map(n => n[0]));
      const start = preset.drive ? 0 : -Math.max(...own.map(n => n[0])) - preset.gap;
      const [ax, ay] = [preset.drive && place ? place.x : start, preset.drive && place ? place.y : 0]; const site = height ?? (preset.yard && place?.z !== undefined ? heightOf(preset, land) : undefined), mine = site && place ? stand(car, site, place) : own.map(([x, y, z]) => [x + ax, y + ay, z]); load(p, car, mine, 0, 0); load(p, second, there, x, o.y);
      p._sim_velocity(0, v, 0, 0);
      if (o.moving) p._sim_velocity(1, -v, 0, 0);
      else p._sim_controls(1, 0, 0, 0, 1);
      park(); tow([mine], () => [v, 0, 0], site); this.late?.();
    } else {
      const all = tows.reduce((list, t) => [...list, ...behind(car, own, t.car, () => 0)], own), start = (preset.drive ? 0 : nearestX(preset, all)) - preset.gap; // backwards the trailer arrives first
      load(p, car, own, start, 0);
      p._sim_velocity(0, v, 0, 0);
      tow([own.map(([x, y, z]) => [x + start, y, z])], () => [v, 0, 0]);
      if (preset.tumble) p._sim_tumble(0, 0, preset.tumble.spin);
    }
    tows.forEach(({ behind: k, car: c }, i) => this.hitches.push(couple(p, k, this.cars[k], free + i, c)));
    if (!preset.drive && !preset.cars) p._sim_coast();
    if (ice) p._sim_ice();
    if (preset.yard) { theYard(p); p._sim_yard(); }
    const omega = p._sim_max_frequency();
    if (dt * omega >= 2) throw new Error(`Car file: too stiff or too light to simulate (needs a time step under ${(2000 / omega).toFixed(2)} ms)`);
    for (const b of preset.boxes) p._sim_box(b.x, b.y, b.halfX, b.halfY, b.height, b.yaw);
    for (const r of preset.ramps ?? []) p._sim_ramp(r.x, r.y, r.length, r.halfWidth, r.height, r.yaw, 0, 0);
    for (const o of preset.poles) p._sim_pole(o.x, o.y, o.radius);
    for (const d of preset.breakables ?? []) {
      const made = build(d); this.erect(p, made); this.pieceCount += made.pieces.length;
    }
    this.putBits = this.pieceCount; if (preset.rig) { for (const b of preset.rig.blocks) p._sim_block(b.x, b.y, b.halfX, b.halfY, b.bottom, b.top, b.yaw); for (const r of preset.rig.slopes) p._sim_ramp(r.x, r.y, r.length, r.halfWidth, r.height, r.yaw, r.z, r.drop); }
    if (laid) {
      for (const b of laid.blocks) p._sim_block(b.x, b.y, b.halfX, b.halfY, b.bottom, b.top, b.yaw);
      for (const r of laid.slopes) p._sim_ramp(r.x, r.y, r.length, r.halfWidth, r.height, r.yaw, r.z, r.drop);
      for (const o of laid.posts) { p._sim_pole(o.x, o.y, o.radius); p._sim_pole_span(o.bottom, o.top); }
      for (const s of laid.stacks) { this.erect(p, s); this.pieceCount += s.pieces.length; }
    }
    if (riders?.count) { let skin = 0; for (let k = 0; k < this.carCount; k++) { this.aboard.push(k >= free ? 0 : board(p, k, this.cars[k], skin, riders, this.windows)); skin += this.cars[k].surface.length; } }
    for (const q of preset.people ?? []) standAt(p, q.x, q.y, q.yaw);
    for (const q of laid?.people ?? []) standAt(p, q.x, q.y, q.yaw, q.z);
    this.dummyCount = this.aboard.reduce((a, b) => a + b, 0) + (preset.people?.length ?? 0) + (laid?.people.length ?? 0);
    if (land?.city) for (const f of propsOf(land)) { p._sim_group(); const first = this.erect(p, f); if (f.boom) this.booms[f.boom.crossing * 2 + (this.booms[f.boom.crossing * 2] === undefined ? 0 : 1)] = p._sim_arm(first + f.boom.piece, ...f.boom.pivot, f.boom.yaw, 9000); this.fixed += f.pieces.length; }
    if (land && preset.park && (!land.city || land.areas)) for (const f of roadside(land).fixtures) { p._sim_group(); this.erect(p, f); this.fixed += f.pieces.length; } // after everything else that is made of pieces
    this.setups[1] = mate; if (preset.derby) this.cars.forEach((c, k) => { if (k > (rival ? 1 : 0)) this.setups[k] = trafficSetup(c.name); });
    put.forEach((c, i) => { if (!this.cars[base + i].tank) this.setups[base + i] = trafficSetup(c.vehicle); }); this.putAt = base; this.putCount = put.length;
    this.cars.forEach((c, k) => {
      const mine = this.setups[k];
      if (mine) {
        const tops = c.wheels.map(w => w.top);
        this.stops[k] = c.struts.flatMap((t, i) => (tops.includes(t.a) || i >= 4 ? [] : [this.beamAt[k] + c.beams.length + i])); // struts follow the beams
        this.aids(mine, k);
      } else if (!setup || (k === 1 && rival)) { // the easy handling takes nothing else from there
        const s = VEHICLES.find(v => v.id === c.name)?.steering as Record<string, number> | undefined; names ??= text(p, p._sim_tune_names()).trim().split(' ');
        for (const n of ['steerDamp', 'steady', 'aimCalm']) if (s?.[n]) p._sim_tune(k, names.indexOf(n), s[n]);
      }
    });
    this.slots.forEach(({ vehicle, setup: s }, i) => { this.tune(this.carCount + i, s ?? trafficSetup(vehicle)); p._sim_by_angle(this.carCount + i); });
    if (preset.drive) { for (const i of radiator(car)) p._sim_cooler(0, i); if (rival) for (const i of radiator(second)) p._sim_cooler(1, this.beamAt[1] + i); if (preset.derby) this.cars.forEach((c, k) => { if (k > (rival ? 1 : 0)) for (const i of radiator(c)) p._sim_cooler(k, this.beamAt[k] + i); }); }
    if (preset.drag && !preset.duo) p._sim_by_angle(1); put.forEach((_, i) => { if (this.setups[base + i]) p._sim_by_angle(base + i); });
    p._sim_start();
    this.slots.forEach((_, i) => p._sim_away(this.carCount + i));
    this.meters = this.cars.map((c, k) => (this.cars.indexOf(c) === k ? dentMeter(c) : undefined)).map((m, k, all) => m ?? all[this.cars.indexOf(this.cars[k])]!);
  }

  private late?: () => void;
  /** Which of the cars the player has put there, and how many pieces come before those of the other things. */
  putAt = 0; putCount = 0; putBits = 0;
  private surface: Height; private level?: (x: number, y: number, z: number) => number; private movers: number[][] = []; private booms: number[] = [];
  /** Everything solid in the city, and its trains. */
  private buildCity(p: any, land: Land) {
    for (const b of land.city!.solids) if (b.hy) { p._sim_block(b.x, b.y, b.hx, b.hy, b.bottom, b.top, b.yaw); if (b.steep) p._sim_slope(b.steep); } else p._sim_pole(b.x, b.y, b.hx);
    TRAINS.forEach((t, k) => { this.movers[k] = t.wagons.map(w => { p._sim_block(0, t.y, w.long / 2 - 0.25, 1.45, 0.3, w.high, 0); return p._sim_mover(); }); });
  }
  /** Where the trains are and how fast they go, and how far the booms are up. */
  railway(r: Railway) {
    TRAINS.forEach((t, k) => middles(t).forEach((m, i) => { const x = r.trains[k].x - t.dir * m, z = this.level!(x, RAIL_Y, -1e9), v = t.dir * r.trains[k].v; this.p._sim_move(this.movers[k][i], x, 0, z, v, 0, v * (this.level!(x + 1, RAIL_Y, -1e9) - z)); }));
    r.gates.forEach((g, k) => { for (const b of [this.booms[k * 2], this.booms[k * 2 + 1]]) if (b !== undefined) this.p._sim_arm_turn(b, g.angle); });
  }
  private fixed = 0; private things = new Map<number, string>(); private left = new Set<number>();
  /** What lies first on a line. `out`: a car that is left out. */
  trace(a: number[], b: number[], out: number): Hit { const o = this.p._sim_trace(...a, ...b, out) >> 3, r = this.p.HEAPF64; return { what: r[o], index: r[o + 1], car: r[o + 2], part: r[o + 3], at: [r[o + 4], r[o + 5], r[o + 6]], node: r[o + 7] }; }
  thing(piece: number) { return this.things.get(piece) ?? 'Crash test dummy'; }
  /** What a car is made of, also one of the traffic. */
  fileOf(car: number): CarFile { return this.cars[car] ?? this.slots[car - this.carCount].car; }
  heightOf(car: number) { const o = this.p._sim_where(car) >> 3, w = this.p.HEAPF64; return (w[o + 2] + w[o + 5]) / 2; }
  /** Whether a trailer hangs on this car. */
  tows(car: number) { return car === 0 && this.hitches.length > 0 && this.hitched()[0]; }
  /** Hangs the cable of driver `who` between these nodes of their own car and another car, a loose piece or a fixed place (piece -1). */
  rope(who: number, own: number[] | [number, number][], to: { car: number; on: [number, number][] } | { piece: number; at: number[] }, bar?: [number, number][]) {
    const most = Math.max(45000, 0.65 * 9.81 * this.cars[who].nodes.reduce((s, n) => s + n.mass, 0)); this.p._sim_rope(who, most, most * 2.7); for (const [i, w] of bar ?? []) this.p._sim_rope_node(who, 2, who, i, w); for (const i of own) { const [node, share] = typeof i === 'number' ? [i, 1 / own.length] : i; this.p._sim_rope_node(who, 0, who, node, share); }
    if ('car' in to) for (const [i, w] of to.on) this.p._sim_rope_node(who, 1, to.car, i, w); else this.p._sim_rope_place(who, 1, to.piece, ...to.at); this.p._sim_rope_tie(who, 0.1);
  }
  unrope(who: number) { this.p._sim_rope_drop(who); }
  /** The winch: 1 pulls in, -1 lets out. */
  reel(who: number, way: number) { this.p._sim_rope_reel(who, way); }
  ropeOf(who: number): Omit<Cable, 'name' | 'told'> { const o = this.p._sim_rope_state(who) >> 3, r = this.p.HEAPF64; return { held: r[o] > 0, snapped: r[o + 1], a: [r[o + 2], r[o + 3], r[o + 4]], b: [r[o + 5], r[o + 6], r[o + 7]], length: r[o + 8], pull: r[o + 9], stalled: r[o + 10] > 0, strength: r[o + 11] }; }
  /** Nobody touches the pedals and brakes of this car while it is `on` a cable; afterwards it is parked again, or its driver goes on. */
  leave(car: number, on: boolean) { if (on) this.left.add(car); else this.left.delete(car); if (on || car < this.carCount) this.p._sim_controls(car, 0, 0, 0, on ? 0 : 1); }
  private erect(p: any, { pieces, bonds, links }: { pieces: PieceDef[]; bonds: BondDef[]; links: LinkDef[] }) {
    const ids = pieces.map(q => { const i = p._sim_piece(...q.at, ...q.half, q.yaw, q.mass, +!!q.round); this.things.set(i, thingOf(q)); if (q.ground !== undefined) p._sim_stand(i, q.tilt ?? 0, q.ground); if (q.shape === 'rail') p._sim_form(i, 1, q.ends); if (q.shape === 'concrete') p._sim_form(i, 2, q.ends); return i as number; });
    for (const l of links) { p.HEAPF64.set([...l.onA, ...l.onB, l.stiff, l.yield, l.snap, l.strength, 0, 1, 0, l.along], p._sim_args() >> 3); p._sim_link(l.a < 0 ? -1 : ids[l.a], ids[l.b], 1); }
    for (const b of bonds) p._sim_bond(ids[b.a], b.b < 0 ? -1 : ids[b.b], ...b.at, ...b.u, ...b.v, b.strength);
    return ids[0];
  }
  /** What stands beside the roads and has been hit: how many pieces, then number, place and turn of each. */
  stirred(): Float32Array | undefined { if (!this.fixed) return; const at = this.p._sim_stirred(), n = this.p.HEAPF32[at >> 2]; return n ? this.copy(at + 4, n * 8) : undefined; }

  static async create(car: CarFile, preset: Preset, speedKmh: number, dt = DT, ice = false, place?: Place, slots?: SlotCar[], setup?: Setup, others?: CarFile[], riders?: Riders, tows?: Tow[], rival?: Setup | 'easy') {
    physics ??= createPhysics();
    const p = await physics;
    return new Sim(p, car, preset, speedKmh, dt, ice, preset.park ? theLand(p, mapOf(preset)) : undefined, place, slots, setup, others, riders, tows, rival);
  }
  /** Driver aids, manual shifting, driven wheels and the lock of the steering can change while driving. */
  aids(s: Omit<Setup, 'vehicle'>, car = 0) {
    const old = this.setups[car]; if (!old) return;
    const now = this.setups[car] = { ...s, vehicle: old.vehicle };
    for (const i of this.stops[car]) this.p._sim_travel(i, stopOf(vehicleOf(now.vehicle), s.lock, wheelbase(this.cars[car])));
    this.tune(car, now, t => ({ ...Object.fromEntries((names ?? []).filter(k => k && !(k in t)).map(k => [k, 0])), ...t })); // what has been taken off is gone
  }
  private tune(car: number, s: Setup, more = (t: Record<string, number>) => t) {
    names ??= text(this.p, this.p._sim_tune_names()).trim().split(' ');
    for (const [k, v] of Object.entries(more(tuneOf(vehicleOf(s.vehicle), s)))) {
      const i = names.indexOf(k);
      if (i < 0) throw new Error(`Vehicle file: unknown setting "${k}"`);
      this.p._sim_tune(car, i, k === 'gripR' ? v * ((car < this.carCount ? this.cars[car] : this.slots[car - this.carCount].car).settled ?? 1) : v);
    }
  }
  private hitches: number[] = [];
  /** Whether each trailer still hangs on the car in front, and the force in the couplings, N. */
  hitched() { return this.hitches.map(h => !!this.p._sim_hitched(h)); }
  pulls() { return this.hitches.map(h => this.p._sim_hitch_pull(h) as number); }
  /** What the ground is made of: a place in GROUNDS. */
  ground(kind: number) { this.p._sim_ground(kind); }
  /** Share of the grip the player's rear tires lose while the tail is pushed sideways. */
  shove(share: number, car = 0) { this.p._sim_shove(car, share); }
  /** Whether this car is pushing another one's tail round; its stability control stays out of it then. */
  pushing(car: number, on: boolean) { this.p._sim_push(car, on ? 1 : 0); }
  /** How hard the player's foot brake slows the car: 1 is standard. */
  brakes(power: number, car = 0) { this.p._sim_brakes(car, power); }
  /** Whether the player's car can overheat and get flat tires. Off unless asked for: crash tests, traffic and police do without. */
  suffers(on: boolean, car = 0) { this.p._sim_suffers(car, +on); }
  /** Whether the car needs fuel (or its battery), and how many times faster than in reality it is used up. Off unless asked for. It starts with a full tank. */
  fuel(on: boolean, haste = 1, car = 0) {
    const c = this.cars[car], t = tankOf(c.name, this.setups[car]?.more?.own); if (!t) return;
    this.wrap(car);
    this.p._sim_fuel(car, +on, t.size, t.joule, haste, t.tough, +t.electric);
  }
  private tanked = new Set<number>();
  /** Tells the physics which metal is around the tank of this car. */
  private wrap(car: number) { if (this.tanked.has(car)) return; this.tanked.add(car); const first = car < this.carCount ? this.beamAt[car] ?? 0 : this.beamAt[this.carCount] + this.slotBeamAt[car - this.carCount]; for (const i of aroundTank(this.fileOf(car))) this.p._sim_tank_beam(car, first + i); }
  /** What a fire needs to know about any car, see `sim_tinder` in physics/src/api.cpp. */
  tinder(car: number, tough = 1) { this.wrap(car); const o = this.p._sim_tinder(car, (tankOf(this.fileOf(car).name)?.tough ?? 1) * tough) >> 3, w = this.p.HEAPF64; return { hole: w[o], drips: w[o + 1], fuel: w[o + 2], heat: w[o + 3], health: w[o + 4] }; }
  /** What a fire does to a car: share of the engine it has ruined, tires that burst (bits), m2 of the hole in its tank. */
  burn(car: number, engine: number, tires: number, hole: number) { this.p._sim_burn(car, engine, tires, hole); }
  /** Puts fuel in, L/s; 0 stops. */
  fill(rate: number, car = 0) { this.p._sim_fill(car, rate); }
  /** Leaves only so much in the tank. For tests. */
  drain(left: number, car = 0) { this.p._sim_drain(car, left); }
  /** Lets the air out of one of the player's tires. For tests. */
  puncture(wheel: number, car = 0) { this.p._sim_puncture(car, wheel); }
  /** Where the wheels of one of the player's cars are: x, y, z. */
  contacts(car: number): number[][] { const f = this.cars[car], a = this.nodeAt[car], at = f.wheels.map(w => [w.left, w.right].map(id => a + f.nodes.findIndex(n => n.id === id))); return at.map(two => { const [p, q] = two.map(i => this.places(i, i + 1)); return [0, 1, 2].map(k => (p[k] + q[k]) / 2); }); }
  /** One gear up (1) or down (-1), with manual shifting. */
  shift(up: number, car = 0) { this.p._sim_shift(car, up); }
  /** What hits do to each car, `IMPACT` numbers a car: see `sim_impact` in physics/src/api.cpp. */
  impacts(): Float64Array { const all = new Float64Array(this.carCount * IMPACT); for (let c = 0; c < this.carCount; c++) { const o = this.p._sim_impact(c) >> 3; all.set(this.p.HEAPF64.subarray(o, o + IMPACT), c * IMPACT); } return all; }
  /** Forces on the player's car, or another one. */
  forces(car = 0): Forces { const o = this.p._sim_forces(car) >> 3; return this.p.HEAPF64.slice(o, o + 96) as Forces; }

  /** Throws the player's car: all of it moves at this velocity, m/s. For tests. */
  push(vx: number, vy: number) { this.p._sim_velocity(0, vx, vy, 0); }
  /** Tears the player's engine out, moves it by `by` and throws it at `v`. For tests. */
  tossEngine(by: number[], v: number[]) { (this.p as any)._sim_toss_engine(0, ...by, ...v); }
  /** Steer through a steering wheel that takes time to turn, instead of at once. */
  /** Off: the keys turn the front wheels. On: they turn a steering wheel. 'mouse': the steering is where that wheel stands. */
  smooth(how: boolean | 'mouse', car = 0) { this.p._sim_smooth(car, how === 'mouse' ? 2 : +how); }
  /** What sticks to the tires, four per car: up to 1 mud, down to -1 sand. */
  private gives = false;
  soiled(): Float32Array | undefined { if (!this.gives) return; const out = new Float32Array(this.carCount * 4); for (let i = 0; i < this.carCount; i++) { const a = this.p._sim_soiled(i) >> 2; out.set(this.p.HEAPF32.subarray(a, a + 4), i * 4); } return out; }
  /** Where wheels have pressed mud or sand since the last time: column, row, depth + 32768, see ruts.ts. */
  pressed(): Uint16Array | undefined { const p = this.p, n = p._soft_news(); if (!n) return; const out = new Uint16Array(p.HEAPU8.buffer, p._soft_list(), n).slice(); p._soft_told(); return out; }
  /** The ground is as before the first wheel. */
  smoothed() { this.p._soft_clear(); }
  /** Pedals and handbrake 0..1; steer -1 (right) to 1 (left). */
  controls(c: Controls) { this.feet[0] = c; this.p._sim_controls(0, c.gas, c.brake, c.steer, c.handbrake); this.p._sim_axles(0, c.tailWay ?? 0, c.tail ?? 0, +!!c.low); this.p._sim_boost(0, +!!c.boost); }
  /** Somebody else sits in this car: when it stands and sleeps, each of their pedals wakes it, not only the gas. */
  manned(car: number) { this.p._sim_manned(car); }
  /** The same for any car; one that steers `byAngle` is told the angle of its front wheels, rad. */
  command(car: number, c: Controls) { this.feet[car] = c; this.p._sim_controls(car, c.gas, c.brake, c.steer, c.handbrake); this.p._sim_axles(car, c.tailWay ?? 0, c.tail ?? 0, +!!c.low); this.p._sim_boost(car, +!!c.boost); }
  private feet: Controls[] = [];
  /** Whether the driver of a car brakes. With an automatic the brake pedal is the gas while it goes backwards, and the other way round. `gear`: -1 backwards; without it the way the car moves has to do. */
  braking(car: number, gear?: number) {
    const f = this.feet[car]; if (!f) return false; const gas = f.gas > 0.04, brake = f.brake > 0.04; if (!gas && !brake) return false; if (gear !== undefined) return gear < 0 && !this.setups[car]?.manual ? gas : brake;
    const o = this.of(car), v = (o.vx * o.hx + o.vy * o.hy) / (Math.hypot(o.hx, o.hy) || 1); return brake ? v > 0.3 : v < -0.5;
  }
  byAngle(car: number) { this.p._sim_by_angle(car); }
  /** The gun of a tank: which way the player turns the turret (1 left) and the barrel (1 up), whether they fire, and the shell: 0 high explosive, 1 armor piercing. */
  gun(turn: number, lift: number, fire: boolean, kind: number, car = 0) { this.p._sim_gun(car, turn, lift, +fire, kind); }
  /** Whether the gun is stabilized: `on` keeps its height while the tank pitches, `hold` also its bearing while the tank turns. */
  stabilizer(on: boolean, hold: boolean, car = 0) { this.p._sim_stabilizer(car, +on, +hold); }
  /** Of a tank: see `sim_tank` in physics/src/api.cpp. `aim`: also where a shell fired now would hit, which takes a moment to work out. */
  tank(aim = false, car = 0): Float32Array | undefined { const o = this.p._sim_tank(car, +aim) >> 3; return o ? Float32Array.from(this.p.HEAPF64.subarray(o, o + TANK)) : undefined; }
  /** Shells in the air, 7 numbers each, and what shells have done lately, 8 each: see physics/src/api.cpp. */
  shells() { const all = (n: number, at: number, w: number) => Float32Array.from(this.p.HEAPF64.subarray(at >> 3, (at >> 3) + n * w)); return { shells: all(this.p._sim_shells(), this.p._sim_shell_list(), 7), shots: all(this.p._sim_shots(), this.p._sim_shot_list(), 8) }; }
  /** What shells have done since the last call. */
  shotsSince() { const n = this.p._sim_shot_count(), all = Math.min(n - this.told, this.p._sim_shots()); this.told = n; if (all <= 0) return; const end = (this.p._sim_shot_list() >> 3) + this.p._sim_shots() * 8; return Float64Array.from(this.p.HEAPF64.subarray(end - all * 8, end)); }
  private told = 0;
  /** Holes made since the last call, see holes.ts. */
  holesSince() { const n = this.p._sim_hole_count(), have = this.p._sim_holes(), all = Math.min(n - this.pierced, have); this.pierced = n; if (all <= 0) return; const at = this.p._sim_hole_list(have - all) >> 3; return Float64Array.from(this.p.HEAPF64.subarray(at, at + all * 18)); }
  private pierced = 0;
  /** Whether a tank is among the player's cars. */
  get armed() { return this.cars.some(c => c.tank); }
  /** A shell out of nowhere. For tests. */
  shoot(kind: number, at: number[], v: number[]) { this.p._sim_shoot(kind, ...at, ...v); }
  /** How many helpers of the physics work from now on, if it has any. */
  helped(by: number) { const use = this.p._cores_use as ((n: number) => void) | undefined; if (use) use(by); }
  step(n: number, dt = DT) { if (this.lading.size) this.fillUp(n * dt); this.p._sim_step(dt, n); }
  private lading = new Map<number, { told: string; now: Float64Array; to: Float64Array; left: number }>();
  /** What this car (not one of the traffic) has on board from now on, see payload.ts; it takes most of a second. `empty`: without the goods that a trailer has from the start. Nothing at all: as it was made. */
  carry(car: number, loads: Load[] = [], empty = false) {
    const told = JSON.stringify([loads, empty]), file = this.cars[car]; let l = this.lading.get(car); if (!l && !loads.length && !empty) return; if (l?.told === told) return;
    const to = new Float64Array(file.nodes.length); for (const [i, kg] of [...(empty ? emptied(file) : []), ...loads.flatMap(q => (q.kg > 0 ? spread(file, q) : []))]) to[i] += kg;
    if (!l) this.lading.set(car, l = { told, now: new Float64Array(to.length), to, left: 0 }); l.told = told; l.to = to; l.left = 0.8;
  }
  /** kg on board of this car, apart from what belongs to it. */
  carried(car: number) { return this.lading.get(car)?.now.reduce((a, b) => a + b, 0) ?? 0; }
  private fillUp(dt: number) {
    for (const [car, l] of this.lading) if (l.left > 0) { const share = Math.min(1, dt / l.left); l.left = share < 1 ? l.left - dt : 0; l.now.forEach((v, i) => { l.now[i] = share < 1 ? v + (l.to[i] - v) * share : l.to[i]; }); this.p.HEAPF32.set(this.cars[car].nodes.map((n, i) => n.mass + l.now[i]), this.p._sim_weights(car) >> 2); this.p._sim_weigh(car); }
  }
  /** Puts traffic car `slot` into the world as good as new. `at`: xyz per node. */
  put(slot: number, at: Float32Array, v: number[], yaw: number, police: boolean | string = false) { // or the name of what a runaway drives
    const k = this.carCount + slot;
    this.p.HEAPF32.set(at, this.p._sim_spot(k) >> 2);
    this.p._sim_place(k, v[0], v[1], v[2], yaw);
    if (typeof police === 'string') { const by = { sports: 1.1, rally: 1.2 }[police] ?? 1.9; this.tune(k, { ...PURSUIT, vehicle: police }, t => ({ ...Object.fromEntries(Object.entries(t).map(([n, q]) => [n, n.startsWith('torque') || n === 'clutch' ? q * by : q])), gripF: t.gripF * 1.1, gripR: t.gripR * 1.14 })); }
    else if (police) this.tune(k, PURSUIT, t => ({ ...Object.fromEntries(Object.entries(t).map(([n, q]) => [n, n.startsWith('torque') || n === 'clutch' ? q * POWER : q])), shiftTime: 0.12, gripF: t.gripF * 1.15, gripR: t.gripR * 1.2 }));
  }
  away(slot: number) { this.p._sim_away(this.carCount + slot); }
  /** The lasting harm on one of the player's cars, see kept.ts. */
  keep(k = 0): Kept { const n = this.p._sim_kept_size(k), at = this.p._sim_keep(k); const i = k - this.carCount, own = this.nodeAt[this.carCount], [from, to] = i < 0 ? [this.nodeAt[k], this.nodeAt[k + 1]] : [own + this.slotAt[i], own + this.slotAt[i + 1]]; return kept(this.fileOf(k), this.places(from, to), this.copy(at, n)); }
  /** Puts it onto a car that stands where it was made, and leaves what has come off `aside`. False if it was made for another car. */
  harm(k: number, it: Kept, aside: number[]): boolean {
    const car = this.cars[k]; if (!fitsOn(car, it)) return false; const to = settle(car, it, this.places(this.nodeAt[k], this.nodeAt[k + 1]), aside, this.surface);
    this.p.HEAPF32.set(easedOf(car, it), this.p._sim_kept(k) >> 2); this.p.HEAPF32.set(to, this.p._sim_spot(k) >> 2); this.p._sim_place_kept(k, 0); return true;
  }
  /** `steer`: the angle of the front wheels, rad. */
  drive(slot: number, c: Controls) { if (this.left.has(this.carCount + slot)) return; this.feet[this.carCount + slot] = c; this.p._sim_controls(this.carCount + slot, c.gas, c.brake, c.steer, c.handbrake); this.p._sim_boost(this.carCount + slot, +!!c.boost); }
  where(slot: number) { return this.of(this.carCount + slot); }
  /** Where one of the cars is, by its place in the list, how it moves, and what has happened to it. */
  of(car: number) {
    const o = this.p._sim_where(car) >> 3, w = this.p.HEAPF64;
    return { x: (w[o] + w[o + 3]) / 2, y: (w[o + 1] + w[o + 4]) / 2, z: (w[o + 2] + w[o + 5]) / 2, hx: w[o] - w[o + 3], hy: w[o + 1] - w[o + 4], vx: w[o + 6], vy: w[o + 7], up: w[o + 9], touched: w[o + 10] > 0, peakG: w[o + 11], broken: w[o + 12], asleep: w[o + 13] > 0, hitAt: w[o + 14], hitSpeed: w[o + 15], change: w[o + 16], g: w[o + 17] };
  }
  /** For the crash test center: what has happened to each car. Dents are measured for one car at a time, as that takes longer. */
  reports(pos: Float32Array, strain: Float32Array): CarReport[] {
    const k = this.turnOf = (this.turnOf + 1) % this.carCount;
    this.dents[k] = Math.max(this.dents[k] ?? 0, this.dentOf(k, pos, strain));
    return Array.from({ length: this.carCount }, (_, i) => {
      const c = this.of(i);
      return { speed: Math.hypot(c.vx, c.vy), hitAt: c.hitAt, hitSpeed: c.hitSpeed, change: c.change, peakG: c.peakG, broken: c.broken, dent: this.dents[i] ?? 0 };
    });
  }
  private dentOf(k: number, pos: Float32Array, strain: Float32Array) { return this.meters[k](pos.subarray(this.nodeAt[k] * 3, this.nodeAt[k + 1] * 3), strain.subarray(this.shownAt[k], this.shownAt[k + 1])); }
  /** Four wheel angles per car. */
  /** How fast each tire slides, m/s, four per car; the traffic's cars come after the player's. */
  skids(from = 0, cars = this.carCount): Float32Array { const out = new Float32Array(cars * 4); for (let i = 0; i < cars; i++) { const a = this.p._sim_skids(from + i) >> 2; out.set(this.p.HEAPF32.subarray(a, a + 4), i * 4); } return out; }
  spins(): number[] { return Array.from({ length: this.carCount }, (_, i) => { const a = this.p._sim_angles(i) >> 2; return [...this.p.HEAPF32.slice(a, a + 4)] as number[]; }).flat(); }
  /** Place xyz and turn xyzw of every piece. */
  pieces(): Float32Array { return this.copy(this.p._sim_pieces(), this.pieceCount * 7); }
  /** Everything about the dummies, `EACH` numbers for each: see dummies.ts. */
  dummies(): Float32Array | undefined { return this.dummyCount ? this.copy(this.p._sim_dummies(), this.dummyCount * EACH) : undefined; }
  /** Windows that heads have broken so far. */
  panes(): Window[] | undefined { if (!this.dummyCount) return; this.windows.forEach((w, i) => { if (w.open !== undefined) return; const how = this.p._sim_pane_open(i); if (how) w.cracked ??= this.p._sim_time(); if (how > 1) w.open = this.p._sim_time(); }); const all = this.windows.filter(w => w.cracked !== undefined); return all.length ? all : undefined; }
  /** Places where bonds have torn, and pieces that are not at rest. */
  rubble() { return { torn: this.p._sim_torn() as number, moving: this.p._sim_moving() as number }; }
  /** What this car is. */
  kind(car: number) { return this.cars[car].name; }
  /** What the picture needs of a traffic car. */
  slot(i: number) {
    const all = this.carCount, n = this.slotAt[i], b = this.slotBeamAt[i];
    const pos = this.places(this.nodeAt[all] + n, this.nodeAt[all] + this.slotAt[i + 1]), strain = this.bent(this.beamAt[all] + b, this.beamAt[all] + b + shown(this.slots[i].car));
    const a = this.p._sim_angles(all + i) >> 2;
    return { pos, strain, spin: [...this.p.HEAPF32.slice(a, a + 4)] as number[], asleep: this.asleep(all + i), skids: this.skids(all + i, 1) };
  }
  positions(): Float32Array { return this.places(0, this.nodeAt[this.carCount]); }
  /** Permanent strain per beam; -1 means broken. */
  strain(): Float32Array {
    if (this.shownAt[this.carCount] === this.beamAt[this.carCount]) return this.bent(0, this.beamAt[this.carCount]);
    const out = new Float32Array(this.shownAt[this.carCount]); for (let k = 0; k < this.carCount; k++) out.set(this.bent(this.beamAt[k], this.beamAt[k] + shown(this.cars[k])), this.shownAt[k]); return out;
  }
  /** The same for one car; traffic follows the player's cars. */
  strainOf(car: number): Float32Array { const all = this.carCount, i = car - all, from = i < 0 ? this.beamAt[car] : this.beamAt[all] + this.slotBeamAt[i]; return this.bent(from, from + shown(this.fileOf(car))); }
  private places(from: number, to: number): Float32Array { return this.copy(this.p._sim_positions(from, to) + from * 12, (to - from) * 3); }
  private bent(from: number, to: number): Float32Array { return this.copy(this.p._sim_strain(from, to) + from * 4, to - from); }
  /** One state per entry of the car's `parts`: 0 fixed, 1 hanging loose, 2 off. */
  parts(car = 0): number[] {
    const at = (this.p._sim_parts() >> 2) + this.partAt[car] + 1;
    return [...this.p.HEAP32.slice(at, at + this.cars[car].parts.length)];
  }
  /** True while the car stands still and is not being calculated. */
  asleep(car: number): boolean { return !!this.p._sim_asleep(car); }
  /** `car`: seen from this one. `all`: false leaves out kinetic and stored energy, the error and px, py. Adding those up over all cars of the park takes longer than two steps of the physics. */
  stats(pos = this.positions(), strain = this.strain(), all = true, car = 0): Stats {
    const at = this.p._sim_stats(+all, car) >> 3, out: any = { dent: this.dentOf(car, pos, strain) };
    out.otherDent = this.carCount > 1 ? this.dentOf(car ? 0 : 1, pos, strain) : 0;
    STATS.forEach((k, i) => { out[k] = this.p.HEAPF64[at + i]; });
    return out;
  }
  maxFrequency(): number { return this.p._sim_max_frequency(); }
  private copy(ptr: number, n: number) { return this.p.HEAPF32.slice(ptr >> 2, (ptr >> 2) + n) as Float32Array; }
}
/** See `sim_forces` in physics/src/api.cpp: 0 centre of mass, 3 velocity, 6 roll, pitch and yaw speed, 9 ahead, 12 left, 15 clutch, then per wheel from 16 on, 20 numbers each:
 *  0 touching point, 3 normal, 6 forward, 9 load, 10 force along and 11 across, 12 slip, 13 slip angle, 14 tread speed, 15 how far the spring is pressed in, 16 its force, 17 brake temperature, 18 attached, 19 lean. */
export type Forces = Float64Array;
export const IMPACT = 32, TANK = 15;
export const wheelbase = (car: CarFile) => { const x = (w: number) => car.nodes.find(n => n.id === car.wheels[w].left)!.pos[0]; return x(0) - x(2); };
const thingOf = (q: PieceDef) => (q.shape === 'rail' ? 'Guardrail' : q.shape === 'concrete' ? 'Concrete barrier' : q.shape === 'post' ? 'Post' : { brick: 'Bricks', wood: 'Wood', steel: 'Steel post', plastic: q.round ? 'Barrel' : 'Road sign', lamp: 'Lamp' }[q.stuff]);
let names: string[] | undefined;
function text(p: any, at: number) { let s = ''; for (; p.HEAPU8[at]; at++) s += String.fromCharCode(p.HEAPU8[at]); return s; }
let physics: Promise<any> | undefined; const made: (Land | undefined)[] = []; let laid = -1; // the park and the race track, and which of them the physics has

/** The park or the race track, built on first use and then handed to the physics. */
function theLand(p: any, k: number): Land {
  const land = made[k] ??= buildLand(k); if (land.city) propsOf(land); if (!land.city || land.areas) roadside(land); // now, while its list of trees is whole
  if (laid === k) return land;
  laid = k; standing[k] ??= land.trees.slice(); // the picture takes its own list away
  p._land_size(SIDE, CELL, HALF, TREE_SIDE, TREE_CELL, WATER);
  const fill = (land: Land, trees: Float32Array, dx: number, dy: number) => {
  p.HEAPF32.set(land.height, p._land_height() >> 2); p.HEAPU8.set(land.firm, p._land_firm()); p.HEAPF32.set(trees, p._land_trees() >> 2);
  for (const q of land.patches ?? []) { const at = p._land_patch(q.along, q.across, q.cell, q.left + dx, q.low + dy) >> 2; p.HEAPF32.set(q.height, at); p.HEAPU8.set(q.firm, p._land_patch_firm()); } // the memory may grow, so first the one, then the other
  if (land.soft) { const { map, cells } = land.soft, at = p._land_soft(SOFT.block, SOFT.many, SOFT.cell, SOFT.left + dx, SOFT.low + dy, cells.length / SOFT.block ** 2); p.HEAPU8.set(cells, at); p.HEAPU8.set(new Uint8Array(map.buffer), p._land_soft_map()); }
  }; fill(land, standing[k], 0, 0);
  /* A hair further west and south: a place exactly on the line between two of them has to belong to one, or the physics takes the height of the city's corner for it, a spike that tears wheels off. */ land.areas?.forEach((a, i) => { p._land_beside(a.dx - 1e-6, a.dy - 1e-6, WATER); fill(a.land, (beside[i] ??= a.land.trees.map((v, q) => (q % 3 === 0 ? v + a.dx : q % 3 === 1 ? v + a.dy : v))), a.dx, a.dy); });
  if (land.city) { const { detail: d, decks } = land.city; p._city_size(FINE.side, FINE.tile, FINE.n, FINE.unit, d.cells.length / FINE.n ** 2); p.HEAPU8.set(new Uint8Array(d.map.buffer), p._city_map()); p.HEAPU8.set(new Uint8Array(d.cells.buffer), p._city_cells()); for (let i = 0; i < decks.length; i += DECK) p._city_deck(...decks.subarray(i, i + DECK)); p._city_done(); }
  return land;
}
const standing: Float32Array[] = [], beside: Float32Array[] = []; // beside: those of the areas around the city
/** The bumps and rocks of the free drive, likewise. */
function theYard(p: any) {
  if (yardThere) return;
  const y = buildYard(), at = p._yard_size(y.along, y.across, y.cell, y.left, y.low); p.HEAPF32.set(y.height, at >> 2);
  yardThere = true;
}
let yardThere = false;
/** The park once a drive there has started. */
export const parkLand = (map: number | boolean = 0) => made[+map];

const levelOn = (land: Land): Height => (land.city ? (x, y, z) => levelAt(land, x, y, z ?? groundAt(land.height, x, y)[0] + 0.6) : (x, y) => groundAt(land.height, x, y)[0]);
/** Node positions of the car standing somewhere, tilted like the ground there. */
export function stand(car: CarFile, height: Height, at: Place): number[][] {
  const c = Math.cos(at.heading), s = Math.sin(at.heading), h = (x: number, y: number) => { const a = at.x + c * x - s * y, b = at.y + s * x + c * y; return height(a, b, at.z === undefined ? undefined : at.z + 0.6); };
  const at0 = new Map(car.nodes.map(n => [n.id, n.pos[0]])), front = at0.get(car.wheels[0].left)! + 0.05, back = at0.get(car.wheels[2].left)! - 0.05, long = front - back;
  const corners = [[front, 0.8], [front, -0.8], [back, 0.8], [back, -0.8]].map(([x, y]) => h(x, y));
  const px = (corners[0] + corners[1] - corners[2] - corners[3]) / (2 * long), py = (corners[0] + corners[2] - corners[1] - corners[3]) / 3.2, base = corners.reduce((a, b) => a + b) / 4 - px * (front + back) / 2;
  const X = [1, 0, px].map(v => v / Math.hypot(1, px)), l = Math.hypot(px, py, 1), Z = [-px / l, -py / l, 1 / l], Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
  return car.nodes.map(({ pos: [x, y, z] }) => {
    const [a, b, up] = [0, 1, 2].map(k => X[k] * x + Y[k] * y + Z[k] * (z + 0.02));
    return [at.x + c * a - s * b, at.y + s * a + c * b, base + up];
  });
}

/** Node positions of the car turned to face `heading`, and rolled over if `tumble` says so. */
export function turn(car: CarFile, heading: number, tumble?: Preset['tumble']): number[][] {
  const c = Math.cos(heading), s = Math.sin(heading), rc = Math.cos(tumble?.angle ?? 0), rs = Math.sin(tumble?.angle ?? 0);
  const placed = car.nodes.map(({ pos: [x, y, z] }) => { const w = rc * y - rs * z; return [c * x - s * w, s * x + c * w, rs * y + rc * z]; });
  if (tumble) { const low = Math.min(...placed.map(p => p[2])); for (const p of placed) p[2] += tumble.height - low; }
  return placed;
}

/** The beams around the radiator: the metal ahead of the engine, at its height, or in the nose of a car with its engine at the rear. */
export function radiator(car: CarFile): number[] {
  const at = new Map(car.nodes.map(n => [n.id, n])), block = car.nodes.filter(n => n.part === 'engine').map(n => n.pos), of = (k: number) => block.map(p => p[k]);
  const behind = Math.max(...of(0)) < 0, front = behind ? Math.max(...car.nodes.filter(n => n.part === 'body').map(n => n.pos[0])) - 0.55 : Math.max(...of(0)) - 0.1, low = behind ? 0 : Math.min(...of(2)) - 0.15, high = behind ? 1 : Math.max(...of(2)) + 0.15;
  const near = (id: string) => { const { part, pos: [x, y, z] } = at.get(id)!; return part === 'body' && x > front && Math.abs(y) < 0.45 && z > low && z < high; };
  return car.beams.flatMap((b, i) => (near(b.a) && near(b.b) ? [i] : []));
}

/** Adds one car to the world. */
function load(p: any, car: CarFile, placed: number[][], dx: number, dy: number) {
  p._sim_car();
  const partIndex = new Map([['body', 0], ...car.parts.map((q, i) => [q.id, i + 1] as [string, number])]);
  const joints = new Map<string, number>(), index = new Map<string, number>(), beams: number[] = [];
  car.nodes.forEach((n, i) => {
    if (index.has(n.id)) throw new Error(`Car file: duplicate node "${n.id}"`);
    if (!(n.mass > 0)) throw new Error(`Car file: node "${n.id}" needs a positive mass`);
    const part = partIndex.get(n.part);
    if (part === undefined) throw new Error(`Car file: node "${n.id}" belongs to unknown part "${n.part}"`);
    const at = p._sim_node(placed[i][0] + dx, placed[i][1] + dy, placed[i][2], n.mass, n.radius);
    index.set(n.id, at);
    p._sim_part(at, part);
    if (n.shell) p._sim_shell(at, n.shell, n.cover ?? n.shell);
  });
  const id = (n: string) => {
    const i = index.get(n);
    if (i === undefined) throw new Error(`Car file: unknown node "${n}"`);
    return i;
  };
  for (const b of car.beams) {
    const m = car.materials[b.material];
    if (!m) throw new Error(`Car file: unknown material "${b.material}"`);
    const beam = p._sim_beam(id(b.a), id(b.b), m.k * (b.k ?? 1), m.damping * (b.damping ?? 1), m.yield * (b.yield ?? 1), m.break);
    beams.push(beam);
    if (m.wear) p._sim_wear(beam, m.wear);
    if (b.joint) { if (!joints.has(b.joint)) joints.set(b.joint, beam); p._sim_joint(beam, joints.get(b.joint)); }
  }
  for (const t of car.surface) p._sim_triangle(id(t[0]), id(t[1]), id(t[2]));
  for (const t of car.struts) p._sim_strut(id(t.a), id(t.b), t.k, t.damping, t.preload, t.travel, t.break);
  if (car.added) { const q = car.added.tube; for (const t of car.added.tubes) p._sim_beam(id(t.a), id(t.b), q.k, q.damping, q.yield, q.break); for (const t of car.added.stops) p._sim_stop(p._sim_strut(id(t.a), id(t.b), 1, 0, 0, t.travel, 0.9), t.times, t.damping); }
  car.wheels.forEach((w, i) => {
    p._sim_wheel(id(w.right), id(w.left), id(w.top), id(w.bottom), id(w.torqueMounts[0]), id(w.torqueMounts[1]),
      w.radius, w.inertia, w.brake, +w.driven, +w.handbrake, w.steerRod < 0 ? -1 : beams[w.steerRod], w.steerSign);
    for (const l of w.links) p._sim_wheel_link(i, beams[l]); p._sim_wheel_broad(i, w.width); if (w.tailRod !== undefined) p._sim_tail_rod(i, beams[w.tailRod]);
  });
  car.parts.forEach((q, i) => { if (q.hull) p._sim_hull(i + 1); });
  if (car.heft || car.grip || car.tail || car.spare) p._sim_heft(car.heft ?? 1, car.power ?? 1, car.grip ?? 1, car.tail ?? 1, car.spare ?? 0);
  p._sim_frame(id(car.frame.front), id(car.frame.back));
  if (car.tank) {
    const at = new Map(car.nodes.map(n => [n.id, n.pos]));
    p._sim_tracks(...car.tank.tracks.map(t => partIndex.get(t)));
    for (const m of car.tank.motors) {
      p._sim_motor(partIndex.get(m.part), ...m.axis, m.low, m.high);
      for (const b of m.beams) p._sim_motor_beam(beams[b], ...[car.beams[b].a, car.beams[b].b].flatMap(n => at.get(n)!.map((v, k) => v - m.at[k])));
    }
    p._sim_gun_nodes(id(car.tank.front), id(car.tank.back));
  }
  if (car.trailer) p._sim_long(car.trailer.reach);
  for (const n of car.engine) p._sim_engine_node(id(n));
}

/** x offset that puts the car's nearest node exactly at the obstacle, given travel along +x. */
function nearestX(preset: Preset, placed: number[][]): number {
  let best = Infinity;
  for (const [x, y] of placed) {
    for (const o of preset.poles) if (Math.abs(y - o.y) < o.radius + 0.35) best = Math.min(best, o.x - o.radius - x);
    for (const b of preset.boxes) {
      // Walk from the left until the point is inside the box; 1 cm resolution is plenty.
      for (let q = b.x - 6; q < b.x + 6; q += 0.01) {
        const dx = q - b.x, dy = y - b.y, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
        if (Math.abs(c * dx + s * dy) < b.halfX && Math.abs(-s * dx + c * dy) < b.halfY) { best = Math.min(best, q - x); break; }
      }
    }
  }
  return Number.isFinite(best) ? best : 0;
}

const SCRAP = 1.6; // m: what is farther than this from its place has been torn off with everything around it
/** Deepest movement of any body node relative to the passenger cabin, in metres. Scraps torn mostly off the body don't count. */
function dentMeter(car: CarFile) {
  const id = new Map(car.nodes.map((n, i) => [n.id, i])), own: number[][] = car.nodes.map(() => []);
  car.beams.forEach((b, k) => { for (const n of [b.a, b.b]) own[id.get(n)!].push(k); });
  const sub = (a: number[], b: number[]) => a.map((v, k) => v - b[k]);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: number[]) => { const l = Math.sqrt(dot(a, a)); return a.map(v => v / l); };
  /** How far `body` has moved against its own stiff middle `cabin`. Up to `slack` it counts only where metal has bent. */
  const meter = (body: number[], cabin: number[], slack: number) => {
    const xs = cabin.map(i => car.nodes[i].pos[0]), low = Math.min(...xs), span = Math.max(...xs) - low;
    const pick = (f: (p: number[]) => boolean) => cabin.filter(i => f(car.nodes[i].pos));
    const cab = car.nodes[cabin[0]].part !== 'body';
    const [front, back, left, right] = [pick(p => p[0] > (cab ? low + span / 2 : 0)), pick(p => p[0] < (cab ? low + span / 2 : -0.6)), pick(p => p[1] > 0), pick(p => p[1] < 0)];
    const mean = (p: ArrayLike<number>, ids: number[], m: number[]) => {
      m[0] = m[1] = m[2] = 0;
      for (const i of ids) for (let k = 0; k < 3; k++) m[k] += p[i * 3 + k] / ids.length;
      return m;
    };
    const O = [0, 0, 0], F = [0, 0, 0], B = [0, 0, 0], L = [0, 0, 0], R = [0, 0, 0], rest = new Float64Array(body.length * 3), at = new Float64Array(body.length * 3);
    /** Where the nodes of `body` are, seen from the cabin. This runs with every snapshot, so it makes no lists for each node. */
    const locals = (p: ArrayLike<number>, to: Float64Array) => {
      const o = mean(p, cabin, O), x = unit(sub(mean(p, front, F), mean(p, back, B)));
      const z = unit(cross(x, sub(mean(p, left, L), mean(p, right, R)))), y = cross(z, x);
      for (let q = 0; q < body.length; q++) {
        const i = body[q] * 3, a = p[i] - o[0], b = p[i + 1] - o[1], c = p[i + 2] - o[2];
        to[q * 3] = a * x[0] + b * x[1] + c * x[2]; to[q * 3 + 1] = a * y[0] + b * y[1] + c * y[2]; to[q * 3 + 2] = a * z[0] + b * z[1] + c * z[2];
      }
    };
    locals(car.nodes.flatMap(n => n.pos), rest);
    return (pos: Float32Array, strain: Float32Array) => {
      let worst = 0;
      locals(pos, at);
      for (let q = 0; q < body.length; q++) {
        const u = at[q * 3] - rest[q * 3], v = at[q * 3 + 1] - rest[q * 3 + 1], w = at[q * 3 + 2] - rest[q * 3 + 2], moved = Math.sqrt(u * u + v * v + w * w);
        if (moved <= worst || moved > SCRAP) continue;
        const beams = own[body[q]]; let held = 0, bent = false;
        for (const k of beams) { if (strain[k] >= 0) held++; if (Math.abs(strain[k]) > 0.03) bent = true; }
        if (held >= beams.length * 0.6 && (moved > slack || bent)) worst = moved;
      }
      return worst;
    };
  };
  const of = (f: (n: CarFile['nodes'][number]) => boolean) => car.nodes.flatMap((n, i) => (f(n) ? [i] : []));
  const floor = Math.min(...car.nodes.filter(n => n.zone === 'cabin').map(n => n.pos[2])) + 0.42; // the floor and the rails above it
  const hulls = car.tank ? [] : car.parts.filter(p => p.hull).map(p => p.id);
  // A cab sways on its mounts and the frame below it twists, which is no dent: each is measured by itself.
  const meters = [meter(of(n => n.part === 'body'), of(n => n.zone === 'cabin' && n.part === 'body' && n.pos[2] < floor && (!hulls.length || Math.abs(n.pos[1]) < 0.5)), hulls.length ? 0.25 : car.name === 'bus' ? 0.04 /* ten metres of it sag a little */ : 0)];
  for (const h of hulls) {
    const all = of(n => n.part === h), low = Math.min(...all.map(i => car.nodes[i].pos[2])) + 0.3, back = Math.min(...all.map(i => car.nodes[i].pos[0])), front = Math.max(...all.map(i => car.nodes[i].pos[0]));
    meters.push(meter(all, all.filter(i => car.nodes[i].pos[2] < low && car.nodes[i].pos[0] < (front + back) / 2 + 0.1), 0.25));
  }
  // As long as no metal has bent anywhere, nothing is dented: a body gives a few centimeters under hard gas and braking, and comes back.
  return (pos: Float32Array, strain: Float32Array) => { let whole = true; for (let k = 0; k < strain.length && whole; k++) if (Math.abs(strain[k]) > 0.03) whole = false; return whole ? 0 : Math.max(...meters.map(m => m(pos, strain))); };
}
