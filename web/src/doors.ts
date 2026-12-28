// The doors of a bus. Each has two leaves that swing inward, as on most city buses: the edge in the middle of the doorway runs along a rail in the plane of the wall, the edge at the
// doorpost goes into the bus, like a ladder that slides down a wall. An open leaf stands across the bus right behind the doorpost, so nothing ever reaches out to those who wait.
// Everything hangs on the time of the physics, so slow motion and the replay move the same. The physics itself knows only the closed door. No graphics here: drawn by skin.ts and crowd.ts.

/** One leaf, in the frame of the undamaged vehicle. `x`: the doorpost; `y`: the wall; `way`: 1 if the leaf reaches forward from its post, -1 if backward; `wide`: m. The bus has its doors on the right, so inward is +y. */
export interface Leaf { x: number; y: number; way: number; wide: number }
/** What the doors of one vehicle do: `way` 1 open, 0 shut; `since`: from when on, s; `stuck`: for each door that a crash has broken, how far open it stays, or -1. */
export interface Doors { way: number; since: number; stuck?: number[] }
/** s that they take to open and to shut. */
export const OPENING = 1.3, SHUTTING = 1.5;
/** m/s: above this the doors shut by themselves and stay shut. */
export const LOCKED = 1.4;

const soft = (p: number) => p * p * (3 - 2 * p), part = (v: number) => Math.min(1, Math.max(0, v));
/** How far they are at `t`, evenly in time: 0 shut, 1 open. */
const done = (d: Doors, t: number) => (d.way ? part((t - d.since) / OPENING) : 1 - part((t - d.since) / SHUTTING));
/** How far they stand open at `t`: 0 shut, 1 all the way. */
export const ajar = (d: Doors | undefined, t: number, door = 0) => (!d ? 0 : (d.stuck?.[door] ?? -1) >= 0 ? d.stuck![door] : soft(done(d, t)));
/** Tells the doors what to do. If they are on their way, they turn around where they are. */
export function order(was: Doors | undefined, open: boolean, t: number): Doors {
  const way = +open; if (was && was.since > t && was.way) was = undefined; if (was?.way === way) return was; // since > t: the clock began anew
  const p = was ? done(was, t) : 0; return { ...(was?.stuck && { stuck: was.stuck }), way, since: way ? t - p * OPENING : t - (1 - p) * SHUTTING };
}
/** A door whose hinges or latch are broken no longer moves in its frame. `broken`: which ones are. */
export function jam(d: Doors, broken: boolean[], t: number): Doors {
  const stuck = broken.map((b, k) => (b ? ajar(d, t, k) : -1)), was = d.stuck; return broken.every(b => !b) ? (was ? { way: d.way, since: d.since } : d) : was && stuck.every((v, k) => v === was[k]) ? d : { way: d.way, since: d.since, stuck };
}
/** Whether they are all shut and at rest. */
export const shut = (d: Doors, t: number) => !d.way && t >= d.since + SHUTTING && !d.stuck?.some(v => v > 0);
/** The same for a bus of the traffic, which had its doors open from `opened` to `left`, s. */
export function ajarBetween(opened: number, left: number, t: number) { return t < opened ? 0 : t < left ? ajar({ way: 1, since: opened }, t) : soft(Math.max(0, part((left - opened) / OPENING) - (t - left) / SHUTTING)); }

/** m that the floor inside lies above the road. */
export const STEP = 0.36;
/** How far somebody who gets on or off is above the ground already, `off` metres beside the middle of a bus that is `half` wide to each side. */
export const climbed = (off: number, half = 1.25) => STEP * soft(part((half + 0.32 - Math.abs(off)) / 0.36));

/** Where a leaf that is `open` (0 to 1) puts what was at x, y: x' = c x - s y + u, y' = s x + c y + v. Gives c, s, u, v. */
export function swung(l: Leaf, open: number): [number, number, number, number] {
  const a = open * Math.PI / 2 * l.way, c = Math.cos(a), s = -Math.sin(a), deep = l.wide * Math.sin(Math.abs(a));
  return [c, s, l.x - c * l.x + s * l.y, l.y + deep - s * l.x - c * l.y];
}
