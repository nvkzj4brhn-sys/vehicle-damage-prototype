// The drag strip without any graphics: the start lights, the clocks of both lanes, and the computer at the wheel. The two cars are the world's first two, each with its own tuning.
import { cleanDesign, IDEAS, isDesign, OWN, type EngineDesign } from './engine/design.ts';
import { fits } from './engine/fit.ts';
import { LANE } from './presets.ts';
import { CLASSES } from './race.ts';
import type { Gearing } from './dragtune.ts';
import { airOf } from './garage/extras.ts';
import { STRIP_RIVALS, type StripRival } from './rivals.ts';
import type { Controls, Sim } from './sim.ts';
import { BOLTED, cleaned, offered, PARTS, MOTORS, electric, rebuilt, type Upgrades } from './upgrades.ts';
import { vehicleOf, type Setup } from './vehicles.ts';

/** From the start line to the finish, m. */
export const LENGTHS: [number, string][] = [[201.17, '1/8 mile'], [402.34, '1/4 mile'], [1000, '1000 m']];
/** Where times are taken, m; the finish is one of them. */
export const MARKS = [18.29, 201.17, 402.34, 1000];
/** Seconds: getting ready, between two lights, and how far a car rolls before its clock starts (one foot, as at a real strip), m. */
const READY = 2.6, STAGE = 0.5, ROLL = 0.3048;
/** How soon the computer goes after the green light, s, and how much that varies. */
export const DRIVERS: [string, string, number, number][] = [['easy', 'Sleepy', 0.55, 0.12], ['quick', 'Awake', 0.3, 0.06], ['pro', 'Professional', 0.12, 0.03]];

/** `auto`: the computer drives both cars, and both go at the same moment. */
/** `duo`: a second player drives in the right lane. */
export interface DragSetup { lanes: [Setup, Setup]; length: number; auto: boolean; driver: string; duo?: boolean; /** Which of STRIP_RIVALS stands in the right lane. */ rival?: string }
export interface LaneState {
  x: number; v: number;            // metres from the start, m/s
  go?: number;                     // when it left the line, s after green; below zero is too early
  marks: ({ t: number; v: number } | undefined)[]; // at each of MARKS: s since it left, and m/s
  end?: { t: number; v: number };  // the same at the finish
  hundred?: number; two?: number;  // s to 100 and 200 km/h
  out?: 'lane' | 'stopped';        // drove across the middle, or came to a halt
}
export interface DragState { phase: 'ready' | 'lights' | 'go' | 'done'; time: number; lamps: number; lanes: [LaneState, LaneState]; winner?: number; gas: number; waits?: boolean } // waits: for the other player's computer
/** Too early: the red light comes on. */
export const early = (l: LaneState) => l.go !== undefined && l.go < 0;

export class Drag {
  /** s, counted from the green light. */
  time = -READY - 3 * STAGE; readonly setup: DragSetup; readonly state: DragState;
  private from = [NaN, NaN]; private was = [{ x: 0, v: 0 }, { x: 0, v: 0 }]; private still = [0, 0]; private wait: number; private gas = [0, 0]; private wide = [0, 0];
  /** The second player sees the lights this much later, and what they do gets here later, s: their clock is behind by as much, so that both have the same chance. */
  lag = 0; waits = false;
  constructor(setup: DragSetup, random: () => number = Math.random) {
    this.setup = setup; const [, , base, spread] = DRIVERS.find(d => d[0] === setup.driver) ?? DRIVERS[1];
    this.wait = setup.auto ? 0 : Math.max(0.02, base + (random() + random() - 1) * spread);
    const lane = (): LaneState => ({ x: 0, v: 0, marks: MARKS.map(() => undefined) });
    this.state = { phase: 'ready', time: this.time, lamps: 0, lanes: [lane(), lane()], gas: 0 };
  }
  /** What the player's pedals do: nothing until the first light. */
  held(c: Controls): Controls { return this.state.phase === 'ready' ? { ...c, gas: 0, brake: 0, handbrake: 1 } : c; }
  private drives(k: number) { return this.setup.auto || (k > 0 && !this.setup.duo); }
  /** Call after every step, at most 10 ms apart. */
  step(dt: number, sim: Sim) {
    const { state: S, setup } = this; if (this.waits) { S.waits = true; return; } delete S.waits; this.time += dt; S.time = this.time;
    S.lamps = this.time >= 0 ? 4 : Math.max(0, Math.floor((this.time + 3 * STAGE) / STAGE + 1)); if (S.phase !== 'done') S.phase = this.time >= 0 ? 'go' : S.lamps ? 'lights' : 'ready';
    for (let k = 0; k < 2; k++) {
      const c = sim.of(k), l = S.lanes[k], was = this.was[k], v = Math.hypot(c.vx, c.vy); if (S.phase === 'ready' || Number.isNaN(this.from[k])) this.from[k] = c.x;
      const x = c.x - this.from[k], now = this.time - (k ? this.lag : 0), when = (at: number) => now - dt + (x > was.x ? Math.min(1, Math.max(0, (at - was.x) / (x - was.x))) : 1) * dt, fast = (at: number) => was.v + (x > was.x ? (at - was.x) / (x - was.x) : 1) * (v - was.v);
      l.x = x; l.v = v;
      if (l.go === undefined && x >= ROLL && S.phase !== 'ready') l.go = when(ROLL);
      if (l.go !== undefined && !l.out) {
        const t = (at: number) => when(at) - l.go!; MARKS.forEach((m, i) => { if (!l.marks[i] && x >= m + ROLL) l.marks[i] = { t: t(m + ROLL), v: fast(m + ROLL) }; });
        for (const [key, at] of [['hundred', 27.7778], ['two', 55.5556]] as const) if (l[key] === undefined && v >= at && v > was.v) l[key] = now - dt + (at - was.v) / (v - was.v) * dt - l.go;
        if (!l.end && x >= setup.length + ROLL) l.end = { t: t(setup.length + ROLL), v: fast(setup.length + ROLL) };
        if (!l.end) {
          if (c.y * (k ? -1 : 1) < -0.6) l.out = 'lane';
        }
      }
      if (this.time > 0 && !l.end && !l.out) { this.still[k] = v < 0.6 ? this.still[k] + dt : 0; if (this.still[k] > (S.lanes[1 - k].end ? 3 : 8)) l.out = 'stopped'; }
      this.was[k] = { x, v };
      if (this.drives(k)) sim.command(k, this.pilot(k, c, v));
    }
    S.gas = this.gas[0];
    if (S.phase === 'go' && S.lanes.every(l => l.end || l.out)) { S.phase = 'done'; S.winner = this.judge(); }
  }
  /** Who won, as at a real strip: whoever starts too early or leaves their lane has lost, unless both did; else whoever is first at the finish, whatever the clocks say. Between two computers less than 5 ms is a tie: that much comes from rounding. */
  private judge(): number | undefined {
    const [a, b] = this.state.lanes.map(l => ({ clean: !early(l) && l.out !== 'lane', at: l.end ? l.go! + l.end.t : Infinity }));
    if (a.clean !== b.clean) return a.clean ? 0 : 1;
    if (!a.clean) return undefined;
    return a.at === b.at || (this.setup.auto && Math.abs(a.at - b.at) < 0.005) ? undefined : a.at < b.at ? 0 : 1;
  }
  private pilot(k: number, c: ReturnType<Sim['of']>, v: number): Controls {
    const l = this.state.lanes[k], y = c.y - (k ? -LANE : LANE), way = Math.atan2(c.hy, c.hx), far = 9 + v * 0.9, turn = Math.atan2(-y, far) - way, steer = Math.max(-0.35, Math.min(0.35, 2 * this.base(k) * Math.sin(turn) / far * (v > 12 ? 1.6 : 2.5)));
    if (this.time < this.wait) return { gas: this.gas[k] = 0, brake: 0, steer: 0, handbrake: 1 };
    if (l.end || l.out) { this.gas[k] = 0; const stop = v > 1.5; return { gas: 0, brake: stop ? Math.min(0.75, (this.wide[k] += 0.004)) : 0, steer, handbrake: stop ? 0 : 1 }; }
    return { gas: this.gas[k] = 1, brake: 0, steer, handbrake: 0, boost: v > 8 ? 1 : 0 } as Controls;
  }
  private base(k: number) { return vehicleOf(this.setup.lanes[k].vehicle).body.mass > 5000 ? 3.7 : 2.7; }
}

// ---- what stands in a lane
/** `engine`: 'mine' as in the garage, a part of PARTS.engine, 'saved:name' from the workshop or 'idea:name'. `rest`: everything else, 'mine' or one of CLASSES. */
export interface Entry { vehicle: string; engine: string; rest: string; /** Gears for the strip; without them those that belong to `rest`. */ gears?: Gearing }
export interface Mine { more?: Upgrades; front?: number; lock?: number; air?: Setup['air'] }
/** The engines that fit this car: how it was built, tuned, from the workshop, and the workshop's ideas. */
export function enginesFor(vehicle: string, saved: EngineDesign[], mine?: Upgrades): { id: string; name: string; group: string; own?: EngineDesign }[] {
  const v = vehicleOf(vehicle), parts = offered(v, 'engine') ? (electric(v) ? MOTORS : PARTS.engine.of).map(([id, name]) => ({ id, name: `${name}`, group: electric(v) ? 'Motors' : 'Its own engine' })) : [{ id: 'stock', name: 'Standard', group: 'Its own engine' }];
  const built = (list: EngineDesign[], kind: string, group: string) => (OWN[vehicle] ? list.map(d => cleanDesign(d, OWN[vehicle])).filter(d => fits(vehicle, d)).map(d => ({ id: `${kind}:${d.name}`, name: d.name, group, own: d })) : []);
  const inside = mine?.own ? mine.own.name : mine?.engine ? (electric(v) ? MOTORS : PARTS.engine.of).find(o => o[0] === mine.engine)?.[1] : 'Standard';
  return [{ id: 'mine', name: `As in your garage: ${inside}`, group: 'Yours' }, ...built(saved, 'saved', 'From your workshop'), ...parts, ...built(IDEAS.map(i => i[2]), 'idea', 'Ideas from the workshop')];
}
/** The numbers this lane's car is set up with. */
export function setupFor(e: Entry, mine: Mine, saved: EngineDesign[]): Setup {
  const v = vehicleOf(e.vehicle), base: Upgrades = { ...(e.rest === 'mine' ? mine.more : CLASSES.find(c => c.id === e.rest)?.more) }; delete base.engine; delete base.own; for (const k of BOLTED) delete base[k];
  if (e.engine === 'mine') Object.assign(base, mine.more?.own ? { own: mine.more.own } : Object.fromEntries((['engine', ...BOLTED] as const).flatMap(k => (mine.more?.[k] ? [[k, mine.more[k]]] : []))));
  else { const o = enginesFor(e.vehicle, saved).find(o => o.id === e.engine); if (o?.own) base.own = o.own; else if (o) base.engine = o.id; }
  if (e.gears) { delete base.spread; base.cogs = e.gears.cogs; base.final = e.gears.final; }
  const more = cleaned(v, base), own = e.rest === 'mine';
  return { vehicle: e.vehicle, aids: 'all', manual: false, more: Object.keys(more).length ? more : undefined, ...(own ? { front: mine.front, lock: mine.lock, air: mine.air } : {}) };
}
export const rivalOf = (id?: string) => STRIP_RIVALS.find(r => r.id === id);
/** A rival's car, as the physics needs it. */
export function rivalSetup(r: StripRival): Setup { return { vehicle: r.vehicle, aids: 'all', manual: false, more: cleaned(vehicleOf(r.vehicle), r.more), air: airOf(r.style) }; }
/** What was chosen, in words: runs with the same words are compared with each other. */
export function describe(e: Entry, mine: Mine, saved: EngineDesign[]): { car: string; engine: string; rest: string } {
  const o = enginesFor(e.vehicle, saved, mine.more).find(o => o.id === e.engine), rest = e.rest === 'mine' ? 'your settings' : e.rest === 'stock' ? '' : CLASSES.find(c => c.id === e.rest)?.name.toLowerCase() ?? '', gears = e.gears ? 'own gears for the strip' : '';
  return { car: vehicleOf(e.vehicle).name, engine: (o?.name ?? 'Standard').replace('As in your garage: ', ''), rest: [rest, gears].filter(Boolean).join(', ') };
}
export const weightOf = (s: Setup) => rebuilt(vehicleOf(s.vehicle), s.more ?? {}).body.mass;
export const keptEngines = (text: string | null): EngineDesign[] => { try { const k = JSON.parse(text ?? '[]'); return Array.isArray(k) ? k.filter(isDesign).slice(0, 40).map(d => cleanDesign(d)) : []; } catch { return []; } };
