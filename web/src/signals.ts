// The lamps that say what a car is about to do. The indicators: which side blinks, when the lamps are alight, and the stalk that springs back after the turn as in a real car; and how
// the drivers of the traffic use them, with their brake lights. Everything hangs on the time of the physics, so slow motion and the replay blink the same. Drawn by signalview.ts, heard in sound.ts.

/** 0 off, 1 left, 2 right, 3 hazard lights; `since`: when that began, s. */
export interface Signal { way: number; since: number }
/** Seconds from one flash to the next (88 a minute; the rules allow 60 to 120), and how long each lasts. */
export const BEAT = 0.68, LIT = 0.36;
/** Whether the lamps are alight at that moment. */
export const alight = (s: Signal | undefined, t: number) => !!s && s.way > 0 && t >= s.since && (t - s.since) % BEAT < LIT;
/** Which sides blink. */
export const sides = (way: number): [left: boolean, right: boolean] => [way === 1 || way === 3, way === 2 || way === 3];
/** What each driver's stalk says now becomes what the lamps do: the beat starts anew whenever it moves. */
export function relay(was: Signal | undefined, way: number, t: number): Signal { return was && was.way === way && was.since <= t ? was : { way, since: t }; }

const DEG = Math.PI / 180;
/** The stalk at the steering wheel. */
export class Stalk {
  way = 0; private last = NaN; private time = 0; private turned = 0; private most = 0; private calm = 0;
  /** The same way again switches it off. */
  press(way: number) { this.way = way === this.way ? 0 : way; this.last = NaN; this.turned = this.most = this.calm = 0; }
  reset() { this.way = 0; }
  /** Once per picture: where the car points (rad), how far its driver steers (0..1), m/s and s. Springs back when the turn or the change of lanes is over, and says so. The hazard lights stay on. */
  follow(heading: number, steer: number, speed: number, t: number): boolean {
    if (this.way !== 1 && this.way !== 2) return false; const side = this.way === 1 ? 1 : -1, h = Math.min(0.2, Math.max(0, t - this.time)); this.time = t;
    if (Number.isFinite(this.last)) { const d = heading - this.last; this.turned += Math.atan2(Math.sin(d), Math.cos(d)) * side; } this.last = heading; this.most = Math.max(this.most, this.turned);
    this.calm = Math.abs(steer) < 0.07 ? this.calm + h : 0; if (this.calm < 0.25) return false; // the wheel is straight again
    const corner = this.turned > 50 * DEG, bend = this.turned > 14 * DEG && this.calm > 1.4, lane = speed > 9 && this.most > 1.6 * DEG && this.turned < this.most * 0.35;
    if (corner || bend || lane) this.way = 0; return !this.way;
  }
}

/** A turn on the way of a traffic car, as metres along it: from where on it blinks (`way`: 1 left, 2 right), and where it is through. */
export interface Turn { from: number; to: number; way: number }
/** Where to begin blinking before a turn that starts `at` metres along the way: some three seconds before, but not while another junction still lies between (`last`: where that one ends). `pace`: m/s on this road. */
export const turnFrom = (at: number, pace: number, last = -Infinity) => Math.min(Math.max(at - Math.max(30, pace * 3.2), last), at - 10);
/** Whether a corner is one, or the road just goes on: from one way (x, y) to another. */
export const turns = (x: number, y: number, u: number, v: number) => Math.abs(Math.atan2(x * v - y * u, x * u + y * v)) > 0.45;

/** What the lamps of a traffic car are told. `goal`, `aside`: m to the left of its lane, wanted and now. `stranded`: stands there after a crash, or broken down. `slows`: its foot is on the brake. */
export interface Drives { at: number; turns: Turn[]; goal: number; aside: number; stranded: boolean; slows: boolean }
const HOLD = 0.3, THREE = BEAT * 2 + LIT; // s: how long a brake light burns at least, and three flashes, the least for a change of lanes
/** The lamps of one traffic car: its driver blinks before turning off and while changing lanes, and puts the hazard lights on after a crash. */
export class Lamps {
  way = 0; since = 0; red = false; private goal = 0; private move = 0; private until = -1;
  reset() { this.way = this.goal = this.move = 0; this.red = false; this.until = -1; }
  step(d: Drives, t: number) {
    if (d.goal !== this.goal) { this.goal = d.goal; const by = d.goal - d.aside; this.move = Math.abs(by) > 0.6 ? (by > 0 ? 1 : 2) : 0; } else if (this.move && Math.abs(d.goal - d.aside) < 0.35) this.move = 0;
    const next = d.turns[0], turn = next && d.at >= next.from && d.at < next.to ? next.way : 0, way = d.stranded ? 3 : turn || this.move, old = t - this.since;
    if (way !== this.way && (way || old < 0 || (old % BEAT >= LIT && (this.way === 3 || old > THREE - 0.02)))) { this.way = way; this.since = t; } // out only after a whole flash, and never after fewer than three
    if (d.slows) this.until = t + HOLD; this.red = t < this.until;
  }
  /** As one number for the picture: the way, and 4 more with the brake lights on. */
  get code() { return this.way + (this.red ? 4 : 0); }
}
