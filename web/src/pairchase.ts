// The police chase for two: one player runs away, the other one is the police. The computer's police cars can help. The host's computer decides everything; the other one is told.
import type { PursuitSetup, PursuitState } from './pursuit.ts';
import { NO_INPUT, type Controls, type Sim } from './sim.ts';
import type { Traffic } from './traffic.ts';

/** `runner`: who runs away, 0 the one this is for, 1 the friend. `far`: m between them. `hold`: how much is left before an arrest, 1 all. `gone`: s until the runner is out of reach for good. `free`: s until the police may start. */
export interface PairState { runner: number; far: number; hold: number; gone?: number; left: number; free: number; waits?: boolean; win?: 'runner' | 'police'; why?: string }
/** s until it begins, by which the runner is ahead, that it lasts, that an arrest takes, and that the runner has to be out of reach; m that count as that, and at which an arrest is possible. */
export const PAIR = { count: 6, ahead: 5, time: 180, hold: 2.6, gone: 12, far: 420, near: 11, roof: 5 };
const HOLD: Controls = { ...NO_INPUT, handbrake: 1 };

export class PairChase {
  readonly setup: PursuitSetup; readonly state: PursuitState & { pair: PairState }; private traffic?: Traffic; private still = 0; private stuck = 0; private lost = 0; private out = 0; private news = 0; /** Until the other one sees it too. */ waits = false;
  /** `traffic`: only in the city. Without it nobody helps. */
  constructor(setup: PursuitSetup, traffic?: Traffic) {
    this.setup = setup; this.traffic = traffic; const runner = setup.role === 'run' ? 0 : 1; this.state = { role: setup.role, phase: 'count', time: 0, score: 0, count: PAIR.count, ruined: 0, caught: 0, lost: 0, of: 0, block: 0, spike: 0, strips: [], pair: { runner, far: 0, hold: 1, left: PAIR.time, free: PAIR.ahead } };
    const p = traffic?.police; if (p) p.fierce = { heat: 1, most: Array(6).fill(setup.help), blocks: setup.help ? 3 : 9, known: runner === 1 }; if (p) p.partner = true;
  }
  end() { const p = this.traffic?.police; if (!p) return; p.fierce = undefined; p.partner = false; p.urgent[0] = p.urgent[1] = false; }
  mended() { /* no repairs */ }
  call(): string | undefined { return; }
  private say(text: string) { this.state.news = { n: ++this.news, text, good: true }; }
  /** Nobody drives before the start, and the police only once the other one is ahead. */
  held(c: Controls, who: number): Controls { const s = this.state; return s.phase === 'count' || s.phase === 'run' && who !== s.pair.runner && s.pair.free > 0 ? { ...HOLD, blink: c.blink } : c; }
  private over(win: 'runner' | 'police', why: string) { const s = this.state; s.phase = 'over'; s.end = win === 'police' ? 'busted' : 'away'; s.pair.win = win; s.pair.why = why; }
  step(dt: number, sim: Sim) {
    const s = this.state, p = s.pair, police = this.traffic?.police, me = sim.of(p.runner), cop = sim.of(1 - p.runner), v = Math.hypot(me.vx, me.vy), w = Math.hypot(cop.vx, cop.vy); if (police) police.urgent[1 - p.runner] = true; p.far = Math.hypot(me.x - cop.x, me.y - cop.y);
    if (s.phase === 'over') return; if (s.phase === 'count') { p.waits = this.waits; if (this.waits) return; if ((s.count -= dt) > 0) return; s.count = 0; s.phase = 'run'; this.say('Go!'); return; }
    s.time += dt; p.left = Math.max(0, PAIR.time - s.time); if (p.free > 0) { p.free = Math.max(0, p.free - dt); if (!p.free) this.say('The police are off'); }
    if (police && this.setup.help && !p.free && !police.chasing) police.hunt('In pursuit', p.runner);
    const by = p.far < PAIR.near && w < 6 || !!this.traffic?.cars.some(o => o.cop?.job === 'chase' && !o.wreck && Math.hypot(o.px - me.x, o.py - me.y) < 9); this.still = v < 1.6 && by && !p.free ? this.still + dt : Math.max(0, this.still - dt * 1.5); p.hold = Math.max(0, 1 - this.still / PAIR.hold);
    this.stuck = v < 1 && s.time > 8 ? this.stuck + dt : 0; this.lost = p.far > PAIR.far ? this.lost + dt : Math.max(0, this.lost - 2 * dt); p.gone = this.lost > 0 ? Math.max(0, PAIR.gone - this.lost) : undefined; this.out = cop.up < 0.3 && w < 1 ? this.out + dt : 0;
    if (this.still > PAIR.hold) return this.over('police', 'Arrested'); if (this.stuck > 14 || me.up < 0.3 && this.stuck > PAIR.roof) return this.over('police', 'The runaway does not get any further');
    if (this.lost > PAIR.gone) return this.over('runner', 'Too far away to be found'); if (this.out > PAIR.roof) return this.over('runner', 'The police car lies on its roof'); if (!p.left) return this.over('runner', 'Three minutes, and still free');
  }
}
/** The same as the other player sees it. */
export const turned = (s: PursuitState): PursuitState => (s.pair ? { ...s, role: s.role === 'run' ? 'police' : 'run', pair: { ...s.pair, runner: 1 - s.pair.runner } } : s);
