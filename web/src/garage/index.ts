// Every vehicle there is: its structure and its body, worked out when first needed.
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';
import { makeBody } from './body.ts';
import { BUS, busBody, makeBus } from './bus.ts';
import { makeCar, type Build } from './car.ts';
import { FORMS } from './forms.ts';
import { SPECIAL, specialBody } from './special.ts';
import { FIRE, firetruckBody, makeFiretruck } from './firetruck.ts';
import { HEAVY } from './heavy.ts';
import { fitShell } from './shell.ts';
import { makeTruck, truckBody } from './truck.ts';
import { makeTank, tankBody } from './tank.ts';
import { isTrailer, makeTrailer, TRAILERS, trailerBody } from './trailer.ts';

export type { Build };
export { CARRIER, isTrailer, TRAILERS, trailersFor } from './trailer.ts';
/** Those that are not made from forms.ts. */
const OTHERS: Record<string, { car(): CarFile; body(): BodyMesh[] }> = { truck: { car: makeTruck, body: truckBody }, bus: { car: makeBus, body: busBody }, firetruck: { car: makeFiretruck, body: firetruckBody }, tank: { car: makeTank, body: tankBody } };
export const MODELS = [...Object.keys(FORMS), ...HEAVY, 'tank'];
/** The heavy ones come in one build only: they are all steel, and light enough to calculate. */
export const buildsOf = (id: string): Build[] => (OTHERS[id] || isTrailer(id) ? ['fine'] : ['fine', 'basic', 'nodes', 'zones', 'both']);
const cars = new Map<string, CarFile>(), bodies = new Map<string, BodyMesh[]>();
/** The visible body. */
export function bodyOf(id: string): BodyMesh[] {
  let b = bodies.get(id); if (!b) bodies.set(id, b = OTHERS[id] ? OTHERS[id].body() : isTrailer(id) ? trailerBody(id) : SPECIAL.includes(id) ? specialBody(id) : makeBody(id));
  return b;
}
/** The beam structure. */
export function carOf(id: string, build: Build): CarFile {
  if (!buildsOf(id).includes(build)) build = 'fine';
  const key = `${id} ${build}`; let c = cars.get(key);
  if (!c) cars.set(key, c = id === 'tank' ? makeTank() : fitShell(OTHERS[id] ? OTHERS[id].car() : isTrailer(id) ? makeTrailer(id) : makeCar(id, build), bodyOf(id), SPECIAL.includes(id) || !!FORMS[id]?.bed, id === 'bus' || id === 'firetruck'));
  return c;
}
/** Its outline from above: length, width, how far its middle lies ahead of the point it is placed by, and how much farther away a camera has to be than for the sedan. */
export function sizeOf(id = 'sedan') {
  if (id === 'tank') return { long: 7.2, wide: 3.56, ahead: 0.12, view: 1.9 };
  if (id === 'bus') return { long: BUS.nose - BUS.tail + 0.1, wide: 2.5, ahead: (BUS.nose + BUS.tail) / 2, view: 2.1 };
  if (id === 'firetruck') return { long: FIRE.nose - FIRE.tail + 0.2, wide: 2.51, ahead: (FIRE.nose + FIRE.tail) / 2 - 0.05, view: 1.85 };
  const t = TRAILERS[id]; if (t) return { long: t.long, wide: t.half * 2, ahead: 0, view: t.for === 'truck' ? 2.6 : 1.4 };
  const f = FORMS[id];
  return f ? { long: f.halfLength * 2, wide: f.halfWidth * 2, ahead: 0, view: f.bed ? 1.15 : id === 'van' ? 1.2 : id === 'suv' ? 1.1 : 1 } : { long: 6.1, wide: 2.5, ahead: 0.25, view: 1.75 };
}
