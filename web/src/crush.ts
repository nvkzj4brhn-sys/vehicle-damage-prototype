// Crash challenges: as much damage as possible in one run. Every car that has been hit is looked at like in the workshop of the career, and what its repair would cost is what it counts.
import { faultsOf } from './kept.ts';
import { PRICES, repairs, total } from './career.ts';
import type { PursuitSetup, PursuitState } from './pursuit.ts';
import type { Sim } from './sim.ts';
import type { Traffic } from './traffic.ts';

/** `where`: the map, and the course on whose start line it begins. `vehicle`: what one gets, else it is one's own car. `time`: s. `once`: over with the first crash. `goals`: $ for bronze, silver and gold. */
export interface Crush { id: string; name: string; about: string; where: 'city' | 'park'; course: string; vehicle?: string; time: number; once?: boolean; goals: [number, number, number] }
export const CRUSHES: Crush[] = [
  { id: 'rush', name: 'Rush hour', about: 'Your own car, the boulevard, one minute', where: 'city', course: 'dash', time: 60, goals: [6000, 15000, 30000] },
  { id: 'one', name: 'One single crash', about: 'It is over with the first hit. Make it count', where: 'city', course: 'dash', time: 60, once: true, goals: [4000, 9000, 18000] },
  { id: 'freeway', name: 'City highway', about: 'Your own car, high speed, one minute', where: 'city', course: 'cityring', time: 60, goals: [6000, 15000, 30000] },
  { id: 'truck', name: 'Runaway truck', about: 'You get the truck. It does not stop for anybody', where: 'city', course: 'downtown', vehicle: 'truck', time: 60, goals: [12000, 30000, 60000] },
  { id: 'tank', name: 'Tank in traffic', about: 'You get the tank. The cannon counts too', where: 'city', course: 'dash', vehicle: 'tank', time: 60, goals: [20000, 50000, 100000] },
  { id: 'country', name: 'Country highway', about: 'Your own car, in the nature park, 75 seconds', where: 'park', course: 'highway', time: 75, goals: [6000, 15000, 30000] },
];
export const crushOf = (id?: string) => CRUSHES.find(c => c.id === id) ?? CRUSHES[0];
export interface CrushState { id: string; left: number; /** What the repair of the player's own car would cost, and of all others together, $. */ own: number; others: number; /** Every other car that was damaged, the dearest first. */ cars: { vehicle: string; cost: number }[]; bonus: number }
/** More for every further car in the same run. */
export const bonusOf = (cars: number) => 1 + 0.1 * Math.max(0, cars - 1);
const costOf = (sim: Sim, k: number) => { const file = sim.fileOf(k); return total(repairs(file.name in PRICES ? file.name : 'truck', faultsOf(file, sim.keep(k)))); };

export class CrushRun {
  readonly setup: PursuitSetup; readonly state: PursuitState & { crush: CrushState }; private traffic: Traffic; private what: Crush; private looks = 0; private next = 0; private calm = 0; private known = new Map<string, { vehicle: string; cost: number }>(); private settling = false; private stands = 0; private seen = new Map<string, string>(); private news = 0;
  constructor(setup: PursuitSetup, traffic: Traffic) {
    this.setup = setup; this.traffic = traffic; this.what = crushOf(setup.crush); this.state = { role: 'crash', phase: 'count', time: 0, score: 0, count: 3, ruined: 0, caught: 0, lost: 0, of: 0, block: 0, spike: 0, strips: [], crush: { id: this.what.id, left: this.what.time, own: 0, others: 0, cars: [], bonus: 1 } };
  }
  end() { /* nothing is left behind */ }
  mended() { /* no repairs */ }
  call(): string | undefined { return; }
  private say(text: string) { this.state.news = { n: ++this.news, text, good: true }; }
  step(dt: number, sim: Sim) {
    const s = this.state, c = s.crush; if (s.phase === 'over') return; if (s.phase === 'count') { if ((s.count -= dt) > 0) return; s.count = 0; s.phase = 'run'; this.say('Go!'); return; }
    const me = sim.of(0); this.stands = me.touched && Math.hypot(me.vx, me.vy) < 0.7 ? this.stands + dt : 0;
    s.time += dt; this.look(dt, sim); if (!this.settling) { c.left = Math.max(0, c.left - dt); const hit = this.what.once && (sim.of(0).touched && sim.of(0).peakG > 2.5 || this.known.size > 0); const stuck = !this.what.once && this.stands > 7; if (c.left > 0 && !hit && !stuck) return; this.settling = true; this.calm = 0; this.say(hit ? 'That was it' : stuck ? 'Your car is finished' : 'The time is up'); return; }
    // What still rolls may still hit something: everything comes to rest first, and is looked at once more.
    this.calm += dt; const moving = this.traffic.cars.some(o => o.wreck && o.slot >= 0 && Math.abs(o.v) > 2) || Math.hypot(sim.of(0).vx, sim.of(0).vy) > 3; if (this.calm < (this.what.once ? 5 : 2.5) || moving && this.calm < 11) return; this.seen.clear(); for (let k = this.traffic.cars.filter(o => o.slot >= 0).length + 1; k > 0; k--) this.look(1, sim); s.phase = 'over'; s.end = 'done';
  }
  /** One car after the other, now and then: that costs next to nothing. */
  private look(dt: number, sim: Sim) {
    if ((this.looks -= dt) > 0) return; this.looks = 0.08; const s = this.state, c = s.crush, real = this.traffic.cars.filter(o => o.slot >= 0), k = this.next++ % (real.length + 1);
    if (!k) c.own = Math.max(c.own, sim.of(0).broken || sim.of(0).touched ? costOf(sim, 0) : 0);
    else { const o = real[k - 1], w = sim.where(o.slot), id = `${o.id} ${o.replaced}`, now = `${w.broken} ${w.hitAt}`; if (!w.broken && !w.touched && !o.wreck && !o.hurt || this.seen.get(id) === now) return; this.seen.set(id, now); const cost = costOf(sim, sim.carCount + o.slot), was = this.known.get(id)?.cost ?? 0; if (cost < 60 || cost <= was) return; if (!was) this.say(`${this.known.size + 1} car${this.known.size ? 's' : ''} hit`); this.known.set(id, { vehicle: sim.fileOf(sim.carCount + o.slot).name, cost }); }
    c.cars = [...this.known.values()].sort((a, b) => b.cost - a.cost); c.others = c.cars.reduce((a, q) => a + q.cost, 0); c.bonus = bonusOf(c.cars.length); s.score = Math.round(c.others * c.bonus);
  }
}
