// Which car a test is about: CAR=<vehicle>[-<build>] in the environment, as the files in cars/ are called.
import { bodyOf, carOf, sizeOf, type Build } from '../../web/src/garage/index.ts';
export const [KIND, BUILD = 'fine'] = (process.env.CAR ?? 'sedan').split('-') as [string, Build?];
export const BODY = bodyOf(KIND);
/** Metres wider than the sedan, and whether this is the truck, whose cab stands above its frame. */
export const WIDER = sizeOf(KIND).wide - sizeOf().wide, TRUCK = KIND === 'truck';
/** Another vehicle in the same build. */
export const carFor = (vehicle: string) => carOf(vehicle, BUILD);
