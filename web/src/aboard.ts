// Who is in a bus, and where. No graphics here: the picture is in seatview.ts. Who gets on and off is up to busstops.ts for the buses of the traffic, and to jobs.ts for the player's own.
import type { Change } from './busstops.ts';
import { PLACES } from './garage/bus.ts';

/** How many different people there are in the seats, see `person` in jobview.ts. */
export const FACES = 24;
/** For each of `PLACES`: 0 if it is free, or else what the one who is there looks like, 1 to `FACES`. */
export type Aboard = Uint8Array;
const dice = (a: number, b: number) => { const x = Math.sin(a * 91.7 + b * 233.3 + 11.9) * 43758.5453; return x - Math.floor(x); };

/** Somebody finds a place: rather a pair of seats of their own than one beside somebody, and in the aisle only once every seat is taken. Gives the place, or -1 if the bus is full. `luck`: 0 to 1. */
export function sit(a: Aboard, look: number, luck: number): number {
  let best = Infinity, at = -1; PLACES.forEach((p, k) => {
    if (a[k]) return; const score = (p.bench < 0 ? 9 : PLACES.some((q, i) => a[i] && q.bench === p.bench) ? 1.2 : 0) + dice(k, luck) + (p.bench >= 0 && Math.abs(p.y) < 0.8 ? 0.35 : 0); // and by the window
    if (score < best) { best = score; at = k; }
  });
  if (at >= 0) a[at] = look % FACES + 1; return at;
}
/** Somebody gets up: who looks like that, or else anybody; those who stand first. Gives the place that is free now, or -1. */
export function rise(a: Aboard, look: number, luck: number): number {
  let best = Infinity, at = -1; for (let k = 0; k < a.length; k++) if (a[k]) { const score = (a[k] === look % FACES + 1 ? 0 : 2) - +(PLACES[k].bench < 0) + dice(k, luck + 0.5) * 0.9; if (score < best) { best = score; at = k; } }
  if (at >= 0) a[at] = 0; return at;
}

/** The people in one bus of the traffic. They are there from the first moment it can be seen, and change at its stops. */
export class Load {
  readonly seats: Aboard = new Uint8Array(PLACES.length); private due: Change[] = []; private seed: number; private n = 0;
  constructor(seed: number) { this.seed = seed % 9973; const many = 5 + Math.floor(dice(this.seed, 1) * 12); for (let k = 0; k < many; k++) sit(this.seats, Math.floor(dice(this.seed, k + 2) * PEOPLE), dice(k, this.seed)); }
  /** At a stop: who gets on and off now. */
  stop(l: Change[], now: number) { this.settle(now); for (const c of this.due) this.go(c); this.due = l; }
  /** The doors shut: whoever has not set out for them yet stays outside. */
  shut(now: number) { this.due = this.due.filter(c => c.goes === undefined || c.goes < now); }
  /** How it looks inside at `now`, s. */
  settle(now: number): Aboard { while (this.due.length && this.due[0].at <= now) this.go(this.due.shift()!); return this.seats; }
  private go(c: Change) { const luck = dice(this.seed, ++this.n + 40); if (c.on) sit(this.seats, c.look % PEOPLE, luck); else rise(this.seats, c.look % PEOPLE, luck); }
}
/** How many different people there are at the stops of the traffic. */
export const PEOPLE = 10;

/** One bus in a snapshot: which car of the traffic it is, how often that was replaced, and the places. */
export const ROW = 2 + PLACES.length;
