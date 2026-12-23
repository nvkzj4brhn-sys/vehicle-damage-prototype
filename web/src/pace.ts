// Decides how many physics steps to run each round, so that time passes evenly and a slow device slows down instead of skipping steps.
const CHUNK = 8, MAX_BUSY = 24; // ms: longest round (so that positions keep arriving evenly), most work put off before time is let go
const JUMP = 3;          // a round that took longer than this many times the usual was held up by something else, and counts as this much
const LATE_SHARE = 0.1;  // share of time lost, over about the last half second, from which the device counts as too slow
export class Pace {
  owed = 0; stepMs: number; behind = false; dropped = false;
  private lost = 0; private before = 1; private dt: number;
  constructor(dt: number, stepMs: number) { this.dt = dt; this.stepMs = stepMs; }
  /** Steps to run now, after `elapsed` ms at the speed `rate`. */
  steps(elapsed: number, rate: number) {
    if (rate !== this.before) this.owed = Math.min(this.owed, 1); // what is still owed belongs to the old speed
    this.before = rate;
    const wanted = (elapsed / 1000) * rate / this.dt, most = Math.max(1, Math.floor(MAX_BUSY / this.stepMs));
    this.owed += wanted;
    this.dropped = this.owed > most + 1;
    const share = this.dropped ? Math.min(1, (this.owed - most) / Math.max(wanted, 1)) : 0;
    if (this.dropped) this.owed = most;
    this.lost += (share - this.lost) * Math.min(1, elapsed / 600);
    this.behind = this.lost > LATE_SHARE;
    const n = Math.min(Math.floor(this.owed), Math.max(1, Math.floor(CHUNK / this.stepMs)));
    this.owed -= n;
    return n;
  }
  /** What those steps took. Every round counts, a short one less: otherwise one bad moment would never be forgotten. */
  took(n: number, ms: number) {
    if (n > 0) this.stepMs += (Math.min(ms / n, this.stepMs * JUMP) - this.stepMs) * 0.1 * Math.min(1, n / 4);
  }
}
