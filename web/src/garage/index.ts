// Every vehicle there is: its structure and its body, worked out when first needed.
import type { CarFile } from '../sim.ts';
import type { BodyMesh } from '../skin.ts';
import { makeBody } from './body.ts';
import { makeCar, type Build } from './car.ts';
import { FORMS } from './forms.ts';
import { SPECIAL, specialBody } from './special.ts';
import { fitShell } from './shell.ts';
import { makeTruck, truckBody } from './truck.ts';
import { makeTank, tankBody } from './tank.ts';
import { isTrailer, makeTrailer, TRAILERS, trailerBody } from './trailer.ts';

export type { Build };
export { isTrailer, TRAILERS, trailersFor } from './trailer.ts';
export const MODELS = [...Object.keys(FORMS), 'truck', 'tank'];
/** Truck and tank come in one build only: they are all heavy steel, and light enough to calculate. */
export const buildsOf = (id: string): Build[] => (id === 'truck' || id === 'tank' || isTrailer(id) ? ['fine'] : ['fine', 'basic', 'nodes', 'zones', 'both']);
const cars = new Map<string, CarFile>(), bodies = new Map<string, BodyMesh[]>();
/** The visible body. */
export function bodyOf(id: string): BodyMesh[] {
  let b = bodies.get(id); if (!b) bodies.set(id, b = id === 'truck' ? truckBody() : id === 'tank' ? tankBody() : isTrailer(id) ? trailerBody(id) : SPECIAL.includes(id) ? specialBody(id) : makeBody(id));
  return b;
}
/** The beam structure. */
export function carOf(id: string, build: Build): CarFile {
  if (!buildsOf(id).includes(build)) build = 'fine';
  const key = `${id} ${build}`; let c = cars.get(key);
  if (!c) cars.set(key, c = id === 'tank' ? makeTank() : fitShell(id === 'truck' ? makeTruck() : isTrailer(id) ? makeTrailer(id) : makeCar(id, build), bodyOf(id), SPECIAL.includes(id) || id === 'pickup'));
  return c;
}
/** Its outline from above: length, width, how far its middle lies ahead of the point it is placed by, and how much farther away a camera has to be than for the sedan. */
export function sizeOf(id = 'sedan') {
  if (id === 'tank') return { long: 7.2, wide: 3.56, ahead: 0.12, view: 1.9 };
  const t = TRAILERS[id]; if (t) return { long: t.long, wide: t.half * 2, ahead: 0, view: t.for === 'truck' ? 2.6 : 1.4 };
  const f = FORMS[id];
  return f ? { long: f.halfLength * 2, wide: f.halfWidth * 2, ahead: 0, view: id === 'pickup' ? 1.15 : id === 'suv' ? 1.1 : 1 } : { long: 6.1, wide: 2.5, ahead: 0.25, view: 1.75 };
}
