// The indicators: which side blinks, when the lamps are alight, and the stalk that springs back after the turn as in a real car. Everything hangs on the time of the physics, so
// slow motion and the replay blink the same. Drawn by signalview.ts, heard in sound.ts.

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
