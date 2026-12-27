// Says in words what is broken on the player's car and what it means for driving on.
import type { CarFile, Stats } from './sim.ts';
import { T } from './shells.ts';

const WHERE: Record<string, string> = { FL: 'front left', FR: 'front right', RL: 'rear left', RR: 'rear right' };
export interface Faults { list: string[]; heat?: number; hot: boolean } // heat: shown once there is a reason to watch it

/** Degrees a wheel must point away from straight ahead to count as bent: up to 2 is only the give of the suspension. */
export const BENT = 4;
// The buggy's thin arms give that much under full brakes, without having bent.

export function faults(s: Stats, car: CarFile, parts: number[], on: boolean, tank?: Float32Array, electric = false, fuel: string[] = [], dry = false): Faults { // fuel: from fuelpanel.ts; dry: that is why the engine gives nothing
  if (tank) { // whatever breaks on a tank comes from a shell, so it does not matter whether breakdowns are on
    const list = tank[T.dead] ? ['Ammunition hit: tank destroyed.'] : [0, 1].flatMap(k => (tank[T.broken + k] ? [`${k ? 'Right' : 'Left'} track broken.`] : []));
    if (!tank[T.dead] && s.engine < 0.05) list.push('Engine dead.');
    return { list, hot: !!tank[T.dead] };
  }
  const list: string[] = [], air = [s.air0, s.air1, s.air2, s.air3], bent = [s.askew0, s.askew1, s.askew2, s.askew3].map((v, k) => (parts[car.parts.findIndex(p => p.id === `wheel${car.wheels[k].name}`)] === 2 ? Infinity : Math.abs(v))), name = (k: number) => WHERE[car.wheels[k].name] ?? car.wheels[k].name;
  if (!on) return { list: fuel, hot: false };
  if (s.cooked >= 1) list.push(electric ? 'Motors ruined by the heat.' : s.heat < 115 ? 'Engine broke: its parts had to bear too much.' : 'Engine ruined by the heat.');
  else if (s.engine < 0.05 && !dry) list.push(`${electric ? 'Motors' : 'Engine'} dead${s.leak > 0 ? ', radiator leaks' : ''}.`);
  else if (s.heat > 115) list.push('Overheating: ease off the gas.');
  else if (s.cooked > 0.15 && s.heat < 115) list.push(s.cooked > 0.6 ? 'Engine about to break: ease off.' : 'Engine rattles: parts are overloaded.');
  else if (s.leak > 0) list.push(s.water > 0 ? 'Radiator leaks: drive gently.' : 'No cooling water: drive gently.');
  const flat = air.flatMap((a, k) => (a < 1 && bent[k] !== Infinity ? [name(k)] : [])), crooked = bent.flatMap((b, k) => (b > (['buggy', 'limo'].includes(car.name) ? 7 : BENT /* their arms give that much under full braking and spring back */) && b !== Infinity ? [name(k)] : [])), gone = bent.flatMap((b, k) => (b === Infinity ? [name(k)] : []));
  if (gone.length) list.push(`Wheel gone: ${gone.join(', ')}.`);
  if (flat.length) list.push(`Flat tire: ${flat.join(', ')}.`);
  if (crooked.length) list.push(`Bent wheel: ${crooked.join(', ')}.`);
  list.push(...fuel);
  return { list, heat: s.leak > 0 || s.heat > 100 || s.cooked > 0 ? s.heat : undefined, hot: s.heat > 115 || s.cooked >= 1 };
}
