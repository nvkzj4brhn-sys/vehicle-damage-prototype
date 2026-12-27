// The other gas pedal: held down it drives as fast as is posted; tapped twice it gives full power, and tapped once it goes back to the limit.
import type { Controls } from './sim.ts';

const TAP = 250, TWICE = 320; // ms: a press this short is a tap, and two taps this close belong together
const EASE = 13; // km/h per second, for slowing down to a lower limit

/** What the taps have chosen. Times in ms. */
export class GasPedal {
  full = false; private down = false; private at = -1e9; private tapped = -1e9; private waits = false; private second = false;
  /** The pedal goes down or up. */
  press(down: boolean, now: number) {
    if (down === this.down) return; this.down = down;
    if (down) { this.second = now - this.tapped < TWICE; if (this.second) { this.full = true; this.waits = false; } this.at = now; }
    else if (now - this.at < TAP) { this.tapped = now; this.waits = !this.second; }
  }
  /** Let go because the window lost the keys: that is no tap. */
  drop() { this.down = this.waits = false; this.tapped = -1e9; }
  /** Once per picture: whether a single tap has just gone back to the limit. */
  tick(now: number) { if (!this.waits || now - this.tapped < TWICE) return false; this.waits = false; const was = this.full; this.full = false; return was; }
}

/** Works the pedals for somebody who holds the gas and wants to go as fast as is posted. */
export class Limiter {
  private posted = 0; private more = 0; private goal = 999; // the last limit seen, as it also counts beside the road; the gas it takes to keep the speed; and the speed to have now, which comes down gently where less is posted
  /** `posted` and `speed` (ahead) in km/h, 0 where nothing is posted; `dt` in s since it was last asked. */
  hold(c: Controls, posted: number, speed: number, dt: number): Controls {
    if (posted) this.posted = posted; if (!this.posted || c.brake > 0) return c; if (!(c.gas > 0)) { this.more = 0; this.goal = 999; return c; }
    this.goal = Math.max(this.posted, Math.min(this.goal, speed + 1) - EASE * dt);
    const under = this.goal - 0.5 - speed; this.more = Math.abs(under) > 8 ? 0 : Math.max(0, Math.min(0.9, this.more + under * 0.12 * dt));
    return { ...c, gas: c.gas * Math.max(0, Math.min(1, under * 0.22 + this.more)), brake: Math.max(0, Math.min(0.3, (-under - 1.5) * 0.03)), boost: 0 };
  }
}
