// Somebody who does the jobs of the city for the tests: drives along the way that the job shows, in the right lane, and stops where it says.
import { Cables } from '../../web/src/cable.ts';
import { Fire, type Fuelled } from '../../web/src/fire.ts';
import { SLOT_KINDS, slotCars } from '../../web/src/fleet.ts';
import { carOf } from '../../web/src/garage/index.ts';
import { Job, type JobKind, type Stray } from '../../web/src/jobs.ts';
import { AVENUE, BOULEVARD, HOME, STREET, type Land } from '../../web/src/land.ts';
import { PRESETS, type Preset } from '../../web/src/presets.ts';
import { Streets } from '../../web/src/route.ts';
import { DT, NO_INPUT, parkLand, Sim, trafficSetup, type Controls, type Place } from '../../web/src/sim.ts';
import { settle, Traffic } from '../../web/src/traffic.ts';
import { WaterCannon } from '../../web/src/water.ts';

const city = PRESETS.find(p => p.city)!, alone = { ...PRESETS[0], boxes: [], poles: [], ramps: [], yard: false, other: undefined }, OFF: Record<number, number> = { [STREET]: 1.7, [HOME]: 1.9, [AVENUE]: 5.05, [BOULEVARD]: 7.55 };
const WIDE_ONES = new Set(['bus', 'truck', 'firetruck']); // between parked cars they keep more to the middle
let land: Land | undefined, settled: (Float32Array | undefined)[] | undefined, streets: Streets | undefined;
export interface Shift { sim: Sim; job: Job; fire: Fire; water?: WaterCannon; cables: Cables; traffic: Traffic; streets: Streets; land: Land; me(): { x: number; y: number; hx: number; hy: number; v: number }; go(seconds: number, c?: Partial<Controls>): void; drive(until: () => boolean, most: number, style?: Style): boolean; strays: Map<Stray, Traffic['strays'][number]> }
/** `brisk`: m/s on a straight road; `late`: how hard it brakes, m/s2. */
export interface Style { brisk?: number; late?: number; /** m from a car to stop. */ stop?: number; each?: (c: Partial<Controls>) => Partial<Controls> }

export async function begin(kind: JobKind, vehicle: string, seed: number, at?: Place, trailer?: string): Promise<Shift> {
  settled ??= await settle((c, v) => Sim.create(c, alone, 0, DT, false, undefined, undefined, trafficSetup(v))); if (!land) { await Sim.create(carOf(vehicle, 'basic'), city, 0); land = parkLand(2)!; } streets ??= new Streets(land);
  const preset = { ...city, tows: trailer ? [{ behind: 0, trailer }] : [] } as Preset, sim = await Sim.create(carOf(vehicle, 'basic'), preset, 0, DT, false, at, slotCars(), { vehicle, aids: 'all', manual: false }, [], undefined, trailer ? [{ behind: 0, car: carOf(trailer, 'basic') }] : []);
  const traffic = new Traffic(land, settled!, seed), fire = new Fire(seed), cables = new Cables(sim, 1), job = new Job(kind, land, vehicle, seed, streets), water = vehicle === 'firetruck' ? new WaterCannon() : undefined, strays = new Map<Stray, Traffic['strays'][number]>(), start = at ?? land.start; traffic.restart(start.x, start.y); traffic.setCount(0, undefined, 60); sim.smooth(true);
  function* cars(): Generator<Fuelled> { for (let i = 0; i < SLOT_KINDS.length; i++) { const c = traffic.slotOf(i); if (c) { const file = sim.fileOf(sim.carCount + i); yield { car: sim.carCount + i, key: `t${c.id}-${c.replaced}-${c.real}`, vehicle: file.name, file }; } } }
  const me = () => { const o = sim.of(0), l = Math.hypot(o.hx, o.hy) || 1; return { x: o.x, y: o.y, hx: o.hx / l, hy: o.hy / l, v: (o.vx * o.hx + o.vy * o.hy) / l }; }; let route: number[] = [];
  const go = (seconds: number, c: Partial<Controls> = {}) => {
    const wish = { ...NO_INPUT, ...c }; sim.controls(wish); for (let k = 0; k < Math.round(seconds * 100); k++) {
      sim.step(20); if (kind === 'fire') fire.step(0.01, sim, cars); water?.step(0.01, sim, 0, wish, fire, []); traffic.step(0.01, sim); for (const [s, d] of strays) { s.x = d.px; s.y = d.py; s.car = d.slot < 0 ? -1 : sim.carCount + d.slot; } const h = sim.hitched();
      job.step(0.01, { sim, fire, held: cables.holds(0), unhook: () => cables.drop(0), trailer: h.length ? h[0] : undefined, strand: (p, turn, dice) => { const d = traffic.strand(p, turn, dice), s: Stray = { x: d.px, y: d.py, car: -1 }; strays.set(s, d); return s; }, forget: s => { const d = strays.get(s); if (d) d.gone = true; strays.delete(s); } }); if (job.state.route) route = job.state.route;
    }
  };
  /** The way as it is driven: in the right lane, and into the bay at its end. */
  const lane = () => { const out: number[][] = [], n = route.length / 2; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = route[b * 2] - route[a * 2], dy = route[b * 2 + 1] - route[a * 2 + 1], l = Math.hypot(dx, dy) || 1; if (!i) continue; const at = streets!.nearest(route[i * 2], route[i * 2 + 1], sim.heightOf(0)), kind = at ? land!.roads[at.road].kind : STREET, off = OFF[kind] - (kind === STREET && WIDE_ONES.has(vehicle) ? 0.6 : 0); out.push([route[i * 2] + dy / l * off, route[i * 2 + 1] - dx / l * off]); } return out; };
  const drive = (until: () => boolean, most: number, style: Style = {}) => {
    const { brisk = 12, late = 2, stop: before = 9 } = style; let stuck = 0;
    for (let t = 0; t < most; t += 0.1) {
      if (until()) return true; const p = me(), pts = lane(), bay = job.state.bay, mark = job.state.mark, goal = bay ? [bay.x, bay.y] : mark ? [mark[0], mark[1]] : undefined; if (!goal) { go(0.1, { brake: p.v > 0.5 ? 0.5 : 0, handbrake: p.v < 0.5 ? 1 : 0 }); continue; }
      const far = Math.hypot(goal[0] - p.x, goal[1] - p.y), ahead = (goal[0] - p.x) * p.hx + (goal[1] - p.y) * p.hy, stop = mark && !bay ? before : 0, round = cables.holds(0) < 0 ? [...strays.keys()].find(s => { const on = (s.x - p.x) * p.hx + (s.y - p.y) * p.hy; return on > -5 && on < 20 + p.v && Math.abs((s.y - p.y) * p.hx - (s.x - p.x) * p.hy) < 4.5; }) : undefined; let reach = 5 + Math.max(0, p.v) * 0.75, aim: number[] = goal; const line = [[p.x, p.y], ...pts]; let long = 0;
      for (let i = 1; i < line.length; i++) { const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (long + l >= reach && i > 1) { aim = line[i]; break; } long += l; } if (bay && far < 24) { const c = Math.cos(bay.heading), s = Math.sin(bay.heading), u = (p.x - bay.x) * c + (p.y - bay.y) * s + reach; aim = [bay.x + c * u, bay.y + s * u]; } if (round && bay) { const c = Math.cos(bay.heading), s = Math.sin(bay.heading); aim = [aim[0] - s * 3.7, aim[1] + c * 3.7]; } // past the broken car on its left
      const turn = Math.atan2(p.hx * (aim[1] - p.y) - p.hy * (aim[0] - p.x), p.hx * (aim[0] - p.x) + p.hy * (aim[1] - p.y)), left = Math.max(0, (job.state.far > 40 ? job.state.far : Math.max(0, far < 24 ? ahead : far)) - stop), v = Math.min(brisk, Math.abs(turn) > 0.5 ? 4.5 : 99, job.state.next ? Math.sqrt(4.5 ** 2 + 2 * late * Math.max(0, job.state.next.far - 14)) : 99, Math.sqrt(2 * late * left)), arrived = left < 0.6;
      const c: Partial<Controls> = { steer: Math.max(-1, Math.min(1, turn * 1.7)), gas: !arrived && p.v < v ? Math.min(0.7, 0.18 + (v - p.v) * 0.2) : 0, brake: p.v > v + 0.6 || arrived && p.v > 0.3 ? Math.min(0.6, 0.12 + (p.v - v) * 0.12) : 0, handbrake: arrived && p.v < 0.6 ? 1 : 0 }; stuck = p.v < 0.3 && !arrived && !job.state.hold ? stuck + 0.1 : 0;
      if (stuck > 4) { go(1.5, { brake: 1, steer: -(c.steer ?? 0) }); stuck = 0; } go(0.1, style.each?.(c) ?? c);
    }
    return until();
  };
  go(0.5); return { sim, job, fire, water, cables, traffic, streets, land, me, go, drive, strays };
}
