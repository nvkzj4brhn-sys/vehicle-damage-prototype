// An engine in a chassis: whether there is room, and how much heat its radiator can carry away.
import { OWN, ROOM, type EngineDesign } from './design.ts';
import { analyse, sizeOfEngine, type Result } from './model.ts';

const cooling = new Map<string, number>(), known = new Map<string, Result>();
/** Metric hp worth of heat that the chassis' own radiator can carry away: a third more than its own engine makes. */
export function coolOf(chassis: string) {
  let c = cooling.get(chassis); if (c === undefined) { const own = OWN[chassis] ?? OWN.sedan, r = analyse({ ...own, radiator: 'small', oilCooler: 'none' }, { cool: 1000 }); cooling.set(chassis, c = r.heat * 1000 * 1.35); }
  return c;
}
/** The engine as it runs in this chassis. */
export function engineFor(chassis: string, d: EngineDesign): Result {
  const key = chassis + JSON.stringify(d); let r = known.get(key);
  if (!r) { if (known.size > 60) known.clear(); known.set(key, r = analyse(d, { cool: coolOf(chassis) })); }
  return r;
}
/** Length, width and height that are missing in the engine bay, mm; nothing below zero. */
export const tooLarge = (chassis: string, d: EngineDesign) => sizeOfEngine(d).map((n, i) => Math.max(0, n - (ROOM[chassis] ?? ROOM.sedan)[i])) as [number, number, number];
export const fits = (chassis: string, d: EngineDesign) => tooLarge(chassis, d).every(n => n === 0);
