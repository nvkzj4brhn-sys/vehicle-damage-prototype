// Which car a test is about: CAR=<vehicle>[-<build>] in the environment, as the files in cars/ are called.
import { isHeavy } from '../../web/src/garage/heavy.ts';
import { bodyOf, carOf, sizeOf, type Build } from '../../web/src/garage/index.ts';
export const [KIND, BUILD = 'fine'] = (process.env.CAR ?? 'sedan').split('-') as [string, Build?];
export const BODY = bodyOf(KIND);
/** Metres wider than the sedan, and whether this is one of the heavy ones, which weigh ten times as much: the truck, the bus or the fire truck. */
export const WIDER = sizeOf(KIND).wide - sizeOf().wide, TRUCK = isHeavy(KIND);
/** Whether it has a cab of its own on the frame; and whether it is one of the two that go about their work in town: nobody drifts with those. */
export const CAB = KIND === 'truck' || KIND === 'firetruck', WORK = KIND === 'bus' || KIND === 'firetruck';
/** Another vehicle in the same build. */
export const carFor = (vehicle: string) => carOf(vehicle, BUILD);
