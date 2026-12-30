// The kinds of vehicles in the traffic: which there are, how many of each, how big they are, and how people drive them.
import { carOf, isTrailer, sizeOf } from './garage/index.ts';
import { isHeavy } from './garage/heavy.ts';
import type { CarFile } from './sim.ts';
import { vehicleOf } from './vehicles.ts';

/** In the order of the numbers used in `pack`. Police cars are always sedans, and the first four are also parked in the city. At most 16, see townstream.ts. */
export const KINDS = ['sedan', 'hatch', 'suv', 'sports', 'truck', 'bus', 'pickup', 'limo', 'rally', 'buggy', 'firetruck', 'proto', 'van', 'muscle', 'towtruck'];
export const SEDAN = 0, TRUCK = 4, BUS = 5, FIRETRUCK = 10;
/** Which of them drive unless the player chooses others. */
export const USUAL = [0, 1, 2, 3, 4, 5];
/** How often each is met, if all of them drive. */
const SHARE = [36, 24, 22, 7, 11, 7, 14, 8, 5, 5, 4, 3, 12, 4, 3];
/** Real cars waiting to be used, by kind: changing the kind of one means building the whole world again. */
const STOCK = [7, 4, 4, 2, 3, 3, 3, 3, 3, 3, 2, 2, 3, 3, 2];
/** Those that are needed even if they do not drive: police cars, parked cars that are hit, and the fire brigade. */
const LEAST = [6, 2, 2, 1, 0, 0, 0, 0, 0, 0, 1], ENOUGH = 14; // so many of those that drive, or some of them could not become real when they come close
/** The most slots there can be. */
export const MOST_SLOTS = 32;
/** The kind of every slot, if these drive. */
export function stockOf(mix: number[]): number[] {
  const n = KINDS.map((_, k) => (mix.includes(k) ? Math.max(LEAST[k] ?? 0, mix.length > 6 ? Math.min(STOCK[k], k ? 3 - +(k > 2) - +(k > 7 && mix.length > 10) : 6) : STOCK[k]) : LEAST[k] ?? 0));
  for (let q = 0; mix.length && mix.reduce((s, k) => s + n[k], 0) < ENOUGH; q++) n[mix[q % mix.length]]++;
  return n.flatMap((many, kind) => Array<number>(many).fill(kind));
}
/** Which kinds drive, and the kind of every slot, on this side: the page and the physics each have their own copy, set at the start of a run. */
export let mix = USUAL, SLOT_KINDS = stockOf(USUAL);
export function cast(list: number[] = USUAL) { mix = cleanMix(list); SLOT_KINDS = stockOf(mix); }
/** Whatever was stored or sent, as a list of kinds in their order. Never an empty one. */
export function cleanMix(list: unknown): number[] { const l = Array.isArray(list) ? KINDS.flatMap((_, k) => (list.includes(k) ? [k] : [])) : []; return l.length ? l : USUAL; }

/** Measured from the point a car is placed by, m, a little roomier than the metal. */
export interface Shape {
  nose: number; tail: number; side: number; // to the front, to the back, and half the width
  rings: number[];                          // middles of three or more circles of radius `side` that cover it
  front: number; rear: number; track: number; radius: number; // axles, half their width, and the size of the wheels
}
/** `pull`: speeding up, m/s2. `bend`: sideways, m/s2. `top`: m/s. `pedal`: what the whole brake pedal would do, m/s2, if the tires held. */
export interface Kind { shape: Shape; car: CarFile; pull: number; bend: number; top: number; pace: number; pedal: number; hesitant: boolean; heavy: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)), shapes = new Map<string, Shape>();
export function shapeOf(id: string): Shape {
  if (!KINDS.includes(id) && id !== 'tank' && !isTrailer(id)) id = 'sedan'; // all builds of the sedan look the same
  let s = shapes.get(id); if (s) return s;
  const car = carOf(id, 'basic'), { long, wide, ahead } = sizeOf(id), at = (w: number) => car.nodes.find(n => n.id === car.wheels[w % car.wheels.length].left)!.pos, rings = Math.max(3, Math.ceil(long / wide / 0.9));
  const nose = long / 2 + ahead + 0.1, tail = long / 2 - ahead + 0.1, side = wide / 2 + 0.07, a = nose - side + 0.05, b = side - tail - 0.05;
  shapes.set(id, s = { nose, tail, side, rings: Array.from({ length: rings }, (_, k) => b + (a - b) * k / (rings - 1)), front: at(0)[0], rear: at(2)[0], track: at(0)[1] - 0.05, radius: car.wheels[0].radius });
  return s;
}

const MANNERS: Pick<Kind, 'pull' | 'bend' | 'top' | 'pace' | 'hesitant'>[] = [
  { pull: 2, bend: 2.8, top: 99, pace: 1, hesitant: false },
  { pull: 2, bend: 2.8, top: 34, pace: 1, hesitant: false },
  { pull: 1.9, bend: 2.4, top: 34, pace: 0.98, hesitant: false },
  { pull: 2.8, bend: 3.3, top: 99, pace: 1.06, hesitant: false },
  { pull: 1.1, bend: 1.7, top: 24.5, pace: 0.95, hesitant: true }, // 88 km/h; passes only what does not move
  { pull: 1, bend: 1.5, top: 22.5, pace: 0.93, hesitant: true }, // people stand in a bus
  { pull: 1.9, bend: 2.4, top: 34, pace: 0.98, hesitant: false },
  { pull: 2.3, bend: 2.7, top: 99, pace: 1, hesitant: false },
  { pull: 2.8, bend: 3.3, top: 99, pace: 1.07, hesitant: false },
  { pull: 2.4, bend: 2.9, top: 34, pace: 1.03, hesitant: false },
  { pull: 1.1, bend: 1.6, top: 24.5, pace: 0.95, hesitant: true },
  { pull: 2.8, bend: 3.3, top: 99, pace: 1.07, hesitant: false },
  { pull: 1.8, bend: 2.2, top: 34, pace: 0.97, hesitant: false },
  { pull: 2.8, bend: 3, top: 99, pace: 1.06, hesitant: false },
  { pull: 1.7, bend: 2.1, top: 30, pace: 0.95, hesitant: false },
];
const known: (Kind | undefined)[] = [];
/** What is known about a kind. Built when it is needed for the first time. */
export function kindOf(k: number): Kind {
  let q = known[k]; if (q) return q; const id = KINDS[k], car = carOf(id, 'basic'), v = vehicleOf(id), shape = shapeOf(id);
  return known[k] = q = { ...MANNERS[k], shape, car, heavy: isHeavy(id), pedal: 1.33 * v.brakes.brakes / v.body.mass / shape.radius };
}
/** The same for a car that has been told how fast to go, m/s, and may pull a trailer, see placed.ts: whoever is in a hurry also takes bends faster. */
export function toldTo(id: string, speed: number, towing = false): Kind {
  const k = KINDS.indexOf(id), v = vehicleOf(id), shape = shapeOf(id), q = k < 0 ? { ...MANNERS[TRUCK], shape, car: carOf(id, 'basic'), heavy: true, pedal: 1.33 * v.brakes.brakes / v.body.mass / shape.radius } : kindOf(k), haste = q.heavy ? 1 : clamp(speed / 16, 1, 1.8);
  return { ...q, pull: q.pull * haste * (towing ? 0.7 : 1), bend: q.bend * haste * (towing ? 0.8 : 1), top: 99, pace: 1, hesitant: q.heavy || towing };
}
/** What each slot of the physics holds. */
export const slotCars = () => SLOT_KINDS.map(k => ({ vehicle: KINDS[k], car: kindOf(k).car }));
export function pickKind(dice: number, mix = USUAL) { let left = dice * mix.reduce((a, k) => a + SHARE[k], 0); return mix.find(k => (left -= SHARE[k]) < 0) ?? mix[0]; }
