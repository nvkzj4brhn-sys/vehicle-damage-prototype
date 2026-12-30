// The rivals of the career: named drivers with a car of their own. Beaten three times, each time on another course and with a better tuned car, they hand over the keys.
import { IDEAS, OWN, cleanDesign } from './engine/design.ts';
import type { DragRival } from './contracts.ts';
import { hpOf, type Career } from './career.ts';
import { cleaned, type Upgrades } from './upgrades.ts';
import { vehicleOf } from './vehicles.ts';

/** `level`: the reputation from which they take somebody seriously. `on`: where they race, one course after the other. `more`: what is done to the car, better each time. `coat`: its color, see COATS in race.ts. */
export interface Foe { id: string; name: string; says: string; vehicle: string; level: number; coat: number; km: number; on: [string, string, string]; more: [Upgrades, Upgrades, Upgrades] }
export const WINS = 3;
const own = (vehicle: string, name: string) => cleanDesign(IDEAS.find(i => i[0] === name)![2], OWN[vehicle]), QUICK: Upgrades = { gearbox: 'quick', tires: 'sport' }, SLICK: Upgrades = { gearbox: 'race', diff: 'sport', tires: 'slick' };
export const FOES: Foe[] = [
  { id: 'rico', name: 'Rico', says: 'Delivers pizza, and drives like it', vehicle: 'hatch', level: 1, coat: 1, km: 88000, on: ['strip', 'dash', 'downtown'], more: [{ weight: 14 }, {}, { engine: 'chip', tires: 'sport' }] },
  { id: 'greta', name: 'Greta', says: 'Grew up on a farm track, and never slowed down since', vehicle: 'buggy', level: 2, coat: 2, km: 41000, on: ['gravel', 'summit', 'gravel'], more: [{}, { engine: 'chip', tires: 'sport' }, { own: own('buggy', 'Boxer turbo'), tires: 'sport' }] },
  { id: 'hank', name: 'Hank', says: 'Says that nothing beats an old V8. Prove him wrong', vehicle: 'muscle', level: 4, coat: 7, km: 126000, on: ['strip', 'freeway', 'highway'], more: [{}, { engine: 'chip', ...QUICK }, { engine: 'cams', ...SLICK }] },
  { id: 'sisu', name: 'Aino', says: 'Two times champion of the northern forests', vehicle: 'rally', level: 5, coat: 0, km: 52000, on: ['summit', 'gravel', 'lakeside'], more: [{}, { engine: 'chip', ...QUICK }, { engine: 'cams', ...SLICK, weight: -6 }] },
  { id: 'volta', name: 'Dr. Volta', says: 'Has done the calculations. You lose in all of them', vehicle: 'limo', level: 6, coat: 9, km: 33000, on: ['strip', 'crosstown', 'cityring'], more: [{}, { tires: 'sport' }, { tires: 'slick', weight: -8 }] },
  { id: 'carla', name: 'Carla', says: 'Fastest on the race track for two years now', vehicle: 'sports', level: 7, coat: 3, km: 28000, on: ['circuit', 'cityring', 'circuit'], more: [{ engine: 'chip' }, { engine: 'chip', ...QUICK }, { engine: 'cams', ...SLICK, weight: -8 }] },
  { id: 'count', name: 'The Count', says: 'Nobody knows his name. Everybody knows the car', vehicle: 'proto', level: 9, coat: 4, km: 9000, on: ['circuit', 'highway', 'grand'], more: [{}, { engine: 'chip' }, { engine: 'cams' }] },
];
export const wonOver = (c: Pick<Career, 'foes'>, f: Foe) => Math.min(WINS, c.foes?.[f.id]?.won ?? 0);
/** Those who want a race now: known well enough, and not beaten for good. */
export const waiting = (c: Pick<Career, 'foes'>, level: number) => FOES.filter(f => f.level <= level && wonOver(c, f) < WINS);
/** The car as it comes to the next race, in the form in which contracts know an opponent. */
export function asRival(f: Foe, won: number): DragRival { const m = cleaned(vehicleOf(f.vehicle), f.more[Math.min(2, won)]); return { vehicle: f.vehicle, more: m, coat: f.coat, name: f.name, hp: hpOf({ vehicle: f.vehicle, tuning: { more: m } }), how: ['standard', 'better tuned', 'best tuned'][Math.min(2, won)], km: f.km, keys: 0, luck: 0.15 }; }
