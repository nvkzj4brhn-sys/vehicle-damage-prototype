// The trade with old cars in the career: wrecks from the scrapyard, repairs with used parts, taking cars apart, and selling them privately for more than a dealer gives.
// Only rules and numbers, like career.ts; the pages are in careerview.ts.
import { affords, ageing, book, conditionOf, dicer, money, own1, partsWorth, PRICES, repairs, total, wearCost, worth, type Career, type Offer, type Owned } from './career.ts';
import { vehicleOf } from './vehicles.ts';

export const YARD = 'City Recycling Yard';
const round = (n: number, to = 10) => Math.round(n / to) * to;
/** What all spare parts of such a car are worth, used ones. */
const partsOf = (vehicle: string) => PRICES[vehicle] ** 0.86 * 2.3 * 0.42;
/** Share of a repair's price when it is done with used parts from the yard. */
export const USED_PARTS = 0.4;
/** What a repair at the yard costs: used parts, and those one has taken off other cars of the same kind for nothing, up to three quarters of the bill. */
export function patchCost(c: Career, vehicle: string, faults: Owned['faults'], more?: Owned['tuning']['more']): { full: number; own: number; pays: number } {
  const full = round(total(repairs(vehicle, faults, more)) * USED_PARTS, 5), own = Math.round(Math.min(c.spares[vehicle] ?? 0, full * 0.75)); return { full, own, pays: full - own };
}
export function patch(c: Career, car: Owned): string | undefined {
  const { full, own, pays } = patchCost(c, car.vehicle, car.faults, car.tuning.more); if (!full) return 'There is nothing to repair'; if (!affords(c, pays, true)) return `The bank does not lend you that much. ${money(pays)} is too dear for you at the moment`; if (own) spend(c, car.vehicle, own);
  book(c, `Used parts, ${car.name}`, -pays); car.log.unshift({ day: c.day, what: 'Repaired with used parts', money: -pays }); car.faults = []; car.kept = undefined; car.patched = Math.min(5, (car.patched ?? 0) + 1);
}
const spend = (c: Career, vehicle: string, n: number) => { const left = (c.spares[vehicle] ?? 0) - n; if (left > 1) c.spares[vehicle] = Math.round(left); else delete c.spares[vehicle]; };
/** What a wreck costs: so little that somebody who repairs it at the yard and sells it earns something. How much is luck. */
export function wreckPrice(o: Offer): number {
  const whole = PRICES[o.vehicle] * ageing(o.km) + 0.45 * partsWorth(o.vehicle, o.more, o.style) - wearCost(o.vehicle, o.upkeep), least = PRICES[o.vehicle] * 0.018 + 60; if (!o.faults) return Math.max(round(least), round(whole * 0.35));
  return Math.max(round(least), round((whole * 0.94 - total(repairs(o.vehicle, o.faults)) * USED_PARTS) * (0.55 + 0.25 * dicer(o.id * 7 + 3)())));
}
/** Bringing it home, `m` meters. On one's own car trailer it is for nothing. */
export const bringCost = (m: number) => 60 + Math.round(m / 1000 * 40);
export function buyWreck(c: Career, id: number, bring: number): Owned | string {
  const o = c.market.find(q => q.id === id); if (!o?.scrap || o.sold) return 'It is gone already'; const p = wreckPrice(o); if (c.cars.length >= c.slots) return 'Your garage is full'; if (!affords(c, p + bring)) return `You need ${money(p + bring - c.money)} more`;
  o.sold = true; const name = vehicleOf(o.vehicle).name; book(c, `${name}, wreck`, -p); if (bring) book(c, 'Tow truck from the scrapyard', -bring);
  const car = own1(c, o.vehicle, { style: o.style, tuning: o.more ? { more: o.more } : {}, km: o.km, upkeep: { ...o.upkeep }, kept: o.kept, faults: o.faults ?? [], paid: p + bring, former: o.former }); car.log.push({ day: c.day, what: `Bought as a wreck, ${Math.round(o.km).toLocaleString('en')} km`, money: -p - bring }); return car;
}
/** Taking a car apart: `metal` for the rest of it in cash, and `parts` to put into others of its kind. */
export function strippedOf(q: { vehicle: string; faults: Owned['faults'] }): { parts: number; metal: number } { const k = conditionOf(q.vehicle, q.faults); return { parts: round(partsOf(q.vehicle) * (0.3 + 0.6 * k)), metal: round(vehicleOf(q.vehicle).body.mass * 0.13) }; }
const store = (c: Career, vehicle: string, n: number) => { c.spares[vehicle] = Math.min(round(partsOf(vehicle) * 4), (c.spares[vehicle] ?? 0) + n); };
export function stripWreck(c: Career, id: number): string | undefined {
  const o = c.market.find(q => q.id === id); if (!o?.scrap || o.sold) return 'It is gone already'; const p = wreckPrice(o); if (!affords(c, p)) return `You need ${money(p - c.money)} more`; const s = strippedOf({ vehicle: o.vehicle, faults: o.faults ?? [] }); o.sold = true; book(c, `${vehicleOf(o.vehicle).name}, for its parts`, s.metal - p); store(c, o.vehicle, s.parts);
}
export function strip(c: Career, id: number): string | undefined {
  const i = c.cars.findIndex(q => q.id === id), car = c.cars[i]; if (!car) return 'It is not yours'; if (c.cars.length < 2) return 'You need at least one car'; if (id === c.active) return 'You drive this one';
  const s = strippedOf(car); c.cars.splice(i, 1); book(c, `${car.name}, taken apart`, s.metal); store(c, car.vehicle, s.parts);
}
export const partsPay = (c: Career, vehicle: string) => round((c.spares[vehicle] ?? 0) * 0.5);
export function sellParts(c: Career, vehicle: string): number { const p = partsPay(c, vehicle); if (p) { delete c.spares[vehicle]; book(c, `Used parts for a ${vehicleOf(vehicle).name.toLowerCase()}`, p); } return p; }

// --- Private sales ------------------------------------------------------------------------------------------------------
/** What can be asked, against what the car is worth, and how many minutes at the wheel go by between two callers. */
export const ASKS: [string, string, number, number][] = [['quick', 'Sell it quickly', 0.92, 2.5], ['fair', 'A fair price', 1.05, 5], ['high', 'Ask for more', 1.2, 11], ['dream', 'A dream price', 1.38, 30]];
const NAMES = ['Marta', 'Jonas', 'Mrs. Keller', 'Tarek', 'Old Pete', 'Lucia', 'Mr. Novak', 'Ines', 'Big Sam', 'Yuki', 'Farid', 'Hanna', 'The Lindqvists', 'Olga', 'Dieter', 'Rosa'];
/** An advertisement for one of the cars. `how`: one of ASKS; `ask`: the price in it; `bids`: who has called. */
export interface Advert { how: string; ask: number; bids: { who: string; sum: number; day: number }[] }
export function advertise(c: Career, car: Owned, how: string | undefined): string | undefined {
  if (!how) { car.advert = undefined; return; } if (car.id === c.active) return 'You drive this one. Take another car first'; if (car.at) return 'It has to stand in your garage'; const a = ASKS.find(q => q[0] === how); if (!a) return; car.advert = { how, ask: round(worth(car) * a[2]), bids: [] };
}
/** Whether somebody calls in the next `s` seconds at the wheel. Badly damaged cars interest fewer people. */
export function calls(c: Career, s: number, dice: () => number = Math.random): string[] {
  const news: string[] = []; for (const car of c.cars) {
    const a = car.advert; if (!a) continue; if (car.id === c.active || car.at) { car.advert = undefined; continue; } a.bids = a.bids.filter(b => c.day - b.day < 2); if (a.bids.length >= 4) continue; const how = ASKS.find(q => q[0] === a.how)!, k = conditionOf(car.vehicle, car.faults);
    if (dice() >= s / 60 / how[3] * (0.35 + 0.65 * k)) continue; const free = NAMES.filter(n => !a.bids.some(b => b.who === n)), who = free[Math.floor(dice() * free.length)], sum = round(a.ask * (dice() < 0.22 ? 1 : 0.86 + 0.13 * dice())); a.bids.push({ who, sum, day: c.day }); news.push(`${who} offers ${money(sum)} for your ${car.name.toLowerCase()}`);
  }
  return news;
}
export function accept(c: Career, id: number, who: string): number | string {
  const i = c.cars.findIndex(q => q.id === id), car = c.cars[i], b = car?.advert?.bids.find(q => q.who === who); if (!b) return 'That offer is gone'; if (c.cars.length < 2) return 'You need at least one car'; if (id === c.active) return 'You drive this one';
  c.cars.splice(i, 1); book(c, `${car.name}, sold to ${b.who}`, b.sum); c.flips = { n: (c.flips?.n ?? 0) + 1, won: Math.round((c.flips?.won ?? 0) + b.sum - spentOn(car)) }; return b.sum;
}
/** What a car has cost so far: its price, and everything that was put into it. */
export const spentOn = (car: Owned) => car.log.reduce((a, e) => a - Math.min(0, e.money ?? 0), 0);
