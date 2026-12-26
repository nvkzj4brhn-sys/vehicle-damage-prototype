// The kinds of cars in the park's traffic: how many of each there are, how big they are, and how people drive them.
import { carOf, isTrailer, sizeOf } from './garage/index.ts';
import type { CarFile } from './sim.ts';
import { vehicleOf } from './vehicles.ts';

/** In the order of the numbers used in `pack`. Police cars are always sedans. */
export const KINDS = ['sedan', 'hatch', 'suv', 'sports', 'truck'];
export const SEDAN = 0, TRUCK = 4;
/** Out of 100 cars. */
const SHARE = [36, 24, 22, 7, 11];
/** Real cars waiting to be used, by kind: changing the kind of one would mean building the whole world again. Police need up to six sedans. */
const STOCK = [7, 4, 4, 2, 3];
/** The kind of every slot. */
export const SLOT_KINDS = STOCK.flatMap((n, kind) => Array<number>(n).fill(kind));

/** Measured from the point a car is placed by, m, a little roomier than the metal. */
export interface Shape {
  nose: number; tail: number; side: number; // to the front, to the back, and half the width
  rings: number[];                          // middles of three or more circles of radius `side` that cover it
  front: number; rear: number; track: number; radius: number; // axles, half their width, and the size of the wheels
}
/** `pull`: speeding up, m/s2. `bend`: sideways, m/s2. `top`: m/s. `pedal`: what the whole brake pedal would do, m/s2, if the tires held. */
export interface Kind { shape: Shape; car: CarFile; pull: number; bend: number; top: number; pace: number; pedal: number; hesitant: boolean }

const shapes = new Map<string, Shape>();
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
];
let all: Kind[] | undefined;
export const fleet = () => all ??= KINDS.map((id, k) => {
  const car = carOf(id, 'basic'), v = vehicleOf(id), shape = shapeOf(id);
  return { ...MANNERS[k], shape, car, pedal: 1.33 * v.brakes.brakes / v.body.mass / shape.radius };
});
/** What each slot of the physics holds. */
export const slotCars = () => SLOT_KINDS.map(k => ({ vehicle: KINDS[k], car: fleet()[k].car }));
export function pickKind(dice: number) { let left = dice * SHARE.reduce((a, b) => a + b); return Math.max(0, SHARE.findIndex(n => (left -= n) < 0)); }
