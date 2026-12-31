// The career: what the player owns and owes. Money, reputation, the days that pass, cars with their own condition, the used market, and what everything costs.
// Only rules and numbers, no page and no physics: those are in careerview.ts, errand.ts and kept.ts. What there is to do is in contracts.ts.
import { styled, type Style } from './garage/extras.ts';
import { electric, PARTS, power, SLIDERS, type Part, type Slider, type Upgrades } from './upgrades.ts';
import { VEHICLES, vehicleOf, type Tuning, type Worn } from './vehicles.ts';
import { setupOf } from './duo.ts';
import { priceOf } from './engine/model.ts';
import type { Fault } from './kept.ts';
import { TRAILERS, trailersFor } from './structures.ts';
import { tidy, type Id } from './trailers.ts';
import { ASKS, calls, type Advert } from './scrapyard.ts';

/** What a new one costs. The tank is not for sale. */
export const PRICES: Record<string, number> = { hatch: 14000, buggy: 17000, sedan: 21000, pickup: 31000, van: 27000, muscle: 58000, towtruck: 64000, suv: 42000, rally: 74000, sports: 92000, limo: 98000, truck: 118000, bus: 190000, firetruck: 260000, proto: 940000 };
/** How much used wear costs to put right, against a small car. */
const HEAVY: Record<string, number> = { truck: 3.4, bus: 3.6, firetruck: 3.8, proto: 7, sports: 2.4, rally: 2, limo: 1.8, suv: 1.4, pickup: 1.3, van: 1.2, towtruck: 1.8, muscle: 1.7 };
/** Trailers that can be bought: $ when new. */
export const TRAILER_PRICES: Record<string, number> = { cargo: 1200, carrier: 3400, caravan: 5400, semi: 21000 };
/** A trailer that is owned. `on`: it hangs on the car that is driven; `at`: where it stands otherwise, or in the garage. */
export interface OwnTrailer { id: number; kind: string; paid: number; on?: boolean; at?: [number, number, number, number]; open?: boolean; load?: { car: Id; pos?: string }; front?: { car: Id; at: [number, number, number, number] } }
export const heavyOf = (v: string) => HEAVY[v] ?? 1;

/** 0 new, 1 used up. */
export interface Upkeep { tires: number; oil: number; pads: number }
export interface Entry { day: number; what: string; money?: number }
/** A car that is owned. `km`: on the clock. `fuel`: L or kWh. `kept`: the harm on it, packed; `faults`: the same in words; `at`: where it stands, or in the garage. `fitted`: parts that were bought for it, also those that are not on it now. */
export interface Owned { id: number; vehicle: string; name: string; tuning: Tuning; style: Style; km: number; fuel: number; upkeep: Upkeep; kept?: string; faults: Fault[]; at?: [number, number, number, number]; insured: boolean; fitted: string[]; paid: number; earned: number; since: number; log: Entry[]; former: number; /** How often it was repaired with used parts, and the advertisement for it. */ patched?: number; advert?: Advert }
/** A car on the used market. `hit`: how it was damaged before, which is then done to it for real; `kept`: once that is worked out. `ask`: what the seller wants. */
export interface Offer { id: number; vehicle: string; km: number; upkeep: Upkeep; style: Style; more?: Upgrades; ask: number; former: number; hit?: { how: string; speed: number }; kept?: string; faults?: Fault[]; sold?: boolean; /** It lies on the scrapyard. */ scrap?: boolean }
export interface Career { version: 1; name: string; money: number; points: number; day: number; clock: number; seed: number; ids: number; cars: Owned[]; active: number; slots: number; market: Offer[]; marketDay: number; ledger: Entry[]; done: Record<string, { n: number; stars: number }>; boardDay: number; taken: string[]; best: Record<string, number>; driven: number; work?: unknown; deal?: Deal; trailers: OwnTrailer[]; /** Used parts for each kind of car, by what they are worth. */ spares: Record<string, number>; /** Private sales so far, and what they brought. */ flips?: { n: number; won: number }; /** How many times the usual money contracts bring, 1 to 10; nothing: once. */ rate?: number; /** Races against each of the rivals in foes.ts. */ foes?: Record<string, { won: number; lost: number }> }
/** A racing contract that has been signed: so many races, and the places so far. */
export interface Deal { team: string; of: number; left: number; start: number; bonus: number; level: number; seed: number; places: number[] }

/** The most that contracts can be set to pay. */
export const MOST_RATE = 10;
export const START = { money: 2500, slots: 2 }, DAY = 20 * 60, SLOT_PRICE = 6000, MOST_SLOTS = 12;
/** What reputation is needed for each level, and what people call somebody who has it. */
export const LEVELS: [number, string][] = [[0, 'Unknown'], [30, 'Beginner'], [90, 'Helper'], [180, 'Driver'], [310, 'Reliable driver'], [480, 'Professional'], [700, 'In demand'], [1000, 'Expert'], [1400, 'Local hero'], [2000, 'Legend']];
export const levelOf = (points: number) => { let l = 0; while (l + 1 < LEVELS.length && points >= LEVELS[l + 1][0]) l++; return l + 1; };
/** How far below nothing the bank lets one go. */
export const creditOf = (c: Career) => 3000 + 1000 * levelOf(c.points);
export const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en')}`;

/** Always the same numbers from the same seed. */
export function dicer(seed: number) { let s = seed >>> 0 || 1; const f = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 2 ** 32; }; f(); return f; }
const some = <T>(d: () => number, l: readonly T[]) => l[Math.floor(d() * l.length)], round = (n: number, to = 10) => Math.round(n / to) * to;

// --- What a car is worth, and what is wrong with it costs -------------------------------------------------------------------
const NEW: Upkeep = { tires: 0, oil: 0, pads: 0 };
/** km that they last in this world, whose distances are short. */
export const LASTS: Record<keyof Upkeep, number> = { tires: 160, oil: 110, pads: 200 };
export const tireSet = (v: string, more: Upgrades = {}) => round(4 * 75 * heavyOf(v) * (more.tires === 'slick' ? 2.2 : more.tires && more.tires !== 'stock' ? 1.5 : 1) * ((more.tireSize ?? 100) / 100) ** 2);
export const UPKEEP: { id: keyof Upkeep; name: string; does: string; cost: (v: string, more?: Upgrades) => number }[] = [
  { id: 'tires', name: 'Tires', does: 'Worn tires hold less, above all when braking and in bends', cost: tireSet },
  { id: 'oil', name: 'Service', does: 'Without fresh oil and filters the engine loses power', cost: v => round(140 * heavyOf(v)) },
  { id: 'pads', name: 'Brake pads', does: 'Worn pads brake less', cost: v => round(170 * heavyOf(v)) },
];
/** What wear leaves of its power, grip and brakes. An old engine has lost a little for good. */
export function wornOf(c: Pick<Owned, 'upkeep' | 'km'>): Worn | undefined {
  const w = { power: 1 - 0.12 * Math.max(0, c.upkeep.oil - 0.5) * 2 - 0.08 * Math.min(1, Math.max(0, c.km - 90000) / 150000), grip: 1 - 0.13 * c.upkeep.tires ** 2, brakes: 1 - 0.3 * c.upkeep.pads ** 2 };
  return w.power > 0.995 && w.grip > 0.995 && w.brakes > 0.995 ? undefined : { power: Math.round(w.power * 100) / 100, grip: Math.round(w.grip * 100) / 100, brakes: Math.round(w.brakes * 100) / 100 };
}
/** One line of a bill. */
export interface Line { id: string; what: string; cost: number }
export function repairs(vehicle: string, faults: Fault[], more: Upgrades = {}): Line[] {
  const base = PRICES[vehicle] ** 0.86 * 2.3; // spare parts of a dear car cost more, but not as much more
  return faults.map(f => ({ id: f.id, what: f.what, cost: Math.max(20, round(f.tires ? tireSet(vehicle, more) / 4 : f.share * base, 5)) }));
}
export const total = (l: Line[]) => l.reduce((a, b) => a + b.cost, 0);
/** 1 like new, 0 a wreck. */
export const conditionOf = (vehicle: string, faults: Fault[]) => Math.max(0, 1 - faults.reduce((a, f) => a + f.share, 0) / 0.6);
export const inWords = (c: number) => (c > 0.985 ? 'Undamaged' : c > 0.93 ? 'Good' : c > 0.8 ? 'Scratched' : c > 0.6 ? 'Damaged' : c > 0.3 ? 'Badly damaged' : 'Wreck');
/** What all the parts on it have cost. */
export function partsWorth(vehicle: string, more: Upgrades = {}, style: Style = {}): number { return total(fitting(vehicle, { more: {}, style: {} }, { more, style }, [])); }
export const wearCost = (v: string, w: Upkeep) => UPKEEP.reduce((a, u) => a + u.cost(v) * w[u.id], 0);
export const ageing = (km: number) => 0.13 + 0.72 * Math.exp(-km / 95000);
export function worth(c: { vehicle: string; km: number; upkeep: Upkeep; faults: Fault[]; tuning?: Tuning; style?: Style; patched?: number }): number {
  const whole = PRICES[c.vehicle] * ageing(c.km) * 0.94 ** Math.min(3, c.patched ?? 0) + 0.45 * partsWorth(c.vehicle, c.tuning?.more, c.style) - wearCost(c.vehicle, c.upkeep); return Math.max(round(PRICES[c.vehicle] * 0.02), round(whole - 0.92 * total(repairs(c.vehicle, c.faults))));
}
/** What a dealer gives for it. */
export const sale = (c: Parameters<typeof worth>[0]) => round(worth(c) * 0.88);
export const premium = (vehicle: string) => round(18 + PRICES[vehicle] * 0.0022, 1), excess = (vehicle: string) => round(150 + PRICES[vehicle] * 0.012);

// --- Parts ------------------------------------------------------------------------------------------------------------------
/** For a car of 21,000: dearer cars have dearer parts. */
const PART_COST: Partial<Record<Part, Record<string, number>>> = {
  engine: { chip: 900, cams: 3400, blower: 6200, turbo: 8200 }, intake: { cold: 320, race: 1450 }, pipes: { sport: 680, race: 1900 }, camshaft: { low: 750, sport: 950, race: 2100 }, revs: { more: 850, race: 3600 }, flywheel: { light: 480, race: 1100 }, nitro: { small: 1200, large: 2300 }, hybrid: { attack: 4000, save: 1500, endless: 60000, off: 0 }, kit: { lift: 1300, travel: 4200, portal: 9800, giant: 16500 }, range: { two: 1100, three: 1600, four: 2400 },
  gearbox: { quick: 1500, race: 5200 }, diff: { open: 150, sport: 1300, locked: 900 }, discs: { sport: 1100, carbon: 6800 }, cage: { half: 900, full: 2100 }, guard: { push: 650, ram: 1250 }, arms: { weak: 0, strong: 950, heavy: 2400 }, tires: { sport: 640, slick: 1200, rough: 700, drift: 560 },
};
const SLIDE_COST: Partial<Record<Slider, number>> = { tail: 5200, height: 480, spring: 620, damping: 780, barF: 220, barR: 220, springR: 260, spacers: 160, weight: 1900, final: 420, spread: 1100, tireSize: 700, tireWide: 500, wing: 60, steerFast: 240 }; // all others only have to be set
const LOOK_COST: Record<string, number> = { wing: 520, front: 480, rear: 420, hood: 460, roof: 380, sides: 340, arches: 680, flaps: 60, cargo: 260, glow: 240, exhaust: 280, snorkel: 220, rims: 780, rims2: 390, whips: 120, color: 650, second: 0, finish: 540, stripes: 260, decals: 220 };
export const tier = (vehicle: string) => Math.max(0.75, Math.min(6, (PRICES[vehicle] / 21000) ** 0.55));
const gearsKey = (m: Upgrades) => `cogs:${JSON.stringify(m.cogs)}`, own = (m: Upgrades) => `own:${JSON.stringify(m.own)}`;
export interface Fit { more: Upgrades; style: Style; front?: number }
/** What it costs to turn one car into the other. Parts that were bought before (`have`) are only put back in, and what comes off is kept. */
export function fitting(vehicle: string, was: Fit, now: Fit, have: string[]): Line[] {
  const out: Line[] = [], by = tier(vehicle), add = (id: string, what: string, cost: number) => out.push({ id, what, cost: have.includes(id) && cost > 60 ? 60 : round(cost, 5) });
  for (const k of Object.keys(PARTS) as Part[]) { const n = now.more[k]; if (n === was.more[k]) continue; const o = PARTS[k].of.find(q => q[0] === (n ?? PARTS[k].of[0][0]))!; add(`${k}:${n ?? 'stock'}`, `${PARTS[k].name}: ${o[1]}`, n ? (PART_COST[k]?.[n] ?? 0) * by : 60); }
  for (const k of Object.keys(SLIDERS) as Slider[]) if (now.more[k] !== was.more[k]) { const n = now.more[k]; add(`${k}:${n}`, SLIDERS[k].name, n === undefined ? 40 : (SLIDE_COST[k] ?? 40) * (k === 'weight' && n < 0 ? 1 + -n / 4 : 1) * (SLIDE_COST[k] ? by : 1)); }
  if (JSON.stringify(now.more.cogs) !== JSON.stringify(was.more.cogs)) add(gearsKey(now.more), 'Gears', now.more.cogs ? 1400 * by : 60);
  if (JSON.stringify(now.more.own) !== JSON.stringify(was.more.own)) add(own(now.more), now.more.own ? `Engine: ${now.more.own.name}` : 'Standard engine', now.more.own ? priceOf(now.more.own) * 1.1 + 400 : 250);
  if (now.front !== was.front) add(`front:${now.front}`, 'Driven wheels', 2600 * by);
  const looks = new Set([...Object.keys(was.style), ...Object.keys(now.style)]) as Set<keyof Style>; for (const k of looks) if (now.style[k] !== was.style[k]) add(`${k}:${now.style[k]}`, NAMES[k] ?? 'Trim and paint', now.style[k] ? (LOOK_COST[k] ?? 90) * Math.sqrt(by) : 40);
  return out;
}
const NAMES: Partial<Record<string, string>> = { wing: 'Rear wing', front: 'Front', rear: 'Rear bumper', hood: 'Hood', roof: 'Roof', sides: 'Side skirts', arches: 'Wheel arches', rims: 'Wheels', rims2: 'Rear wheels', color: 'Paint', finish: 'Paint finish', stripes: 'Stripes', decals: 'Stickers', exhaust: 'Exhaust tips', size: 'Rim size', number: 'Race number', plate: 'Number plate' };

// --- The used market ----------------------------------------------------------------------------------------------------------
const COMMON: [string, number][] = [['hatch', 7], ['sedan', 6], ['pickup', 4], ['suv', 3], ['van', 2.5], ['muscle', 1.5], ['towtruck', 0.8], ['buggy', 2], ['sports', 2], ['rally', 1.5], ['limo', 1.5], ['truck', 1.5], ['bus', 0.7], ['firetruck', 0.4], ['proto', 0.12]];
const COATS = ['#c8160f', '#1f5fa8', '#e9e8e2', '#1c1e21', '#8d9399', '#2f7a45', '#e2700f', '#5a3a22', '#b9a56b', '#3f4a59'], HITS = ['wall', 'offset', 'overlap', 'pole', 'side', 'rear'];
/** `cheap`: something that nearly everybody can pay. */
export function offer(d: () => number, id: number, cheap = false): Offer {
  let n = d() * COMMON.reduce((a, b) => a + b[1], 0), k = 0; while (n > COMMON[k][1]) n -= COMMON[k++][1]; const vehicle = cheap ? some(d, ['hatch', 'hatch', 'sedan', 'buggy']) : COMMON[k][0], km = round(cheap ? 150000 + d() * 150000 : 9000 + 210000 * d() ** 1.3, 100), upkeep = { tires: d() * 0.85, oil: d() * 0.9, pads: d() * 0.8 };
  const hit = cheap || d() < 0.42 ? { how: some(d, HITS), speed: Math.round(cheap ? 14 + d() * 10 : 14 + d() * 24) } : undefined, style = styled(vehicle, { color: some(d, COATS), ...(d() < 0.25 ? { finish: 'metal' } : km > 160000 && d() < 0.4 ? { finish: 'rust' } : {}) }), more: Upgrades | undefined = !cheap && d() < 0.18 && !electric(vehicleOf(vehicle)) ? { engine: 'chip' } : undefined;
  const base = worth({ vehicle, km, upkeep, faults: [], tuning: { more }, style }); return { id, vehicle, km, upkeep, style, more, hit, former: 1 + Math.floor(d() * (km / 50000 + 1)), ask: round(base * (cheap ? 0.62 : hit ? 0.86 : 0.98 + d() * 0.16), 10) };
}
/** A wreck for the scrapyard: hit much harder than anything a dealer would show. */
export function wreck(d: () => number, id: number): Offer { const o = offer(d, id); return { ...o, km: round(o.km * 0.85, 100), hit: { how: some(d, HITS), speed: Math.round(38 + d() * 22) }, scrap: true }; }
/** Once it is known how badly it was hit, the price says so. */
export function priced(o: Offer): number { return o.faults ? Math.max(round(PRICES[o.vehicle] * 0.022), round(o.ask - total(repairs(o.vehicle, o.faults)) * 0.8)) : o.ask; }

// --- The life of a career -------------------------------------------------------------------------------------------------------
export function fresh(name = '', seed = Date.now() >>> 0): Career {
  const c: Career = { version: 1, trailers: [], spares: {}, name: name.trim().slice(0, 24), money: START.money, points: 0, day: 1, clock: 8 / 24 * DAY, seed, ids: 1, cars: [], active: 1, slots: START.slots, market: [], marketDay: 0, ledger: [], done: {}, boardDay: 0, taken: [], best: {}, driven: 0 };
  const first = own1(c, 'hatch', { km: 187400, upkeep: { tires: 0.55, oil: 0.62, pads: 0.5 }, style: styled('hatch', { color: '#8d9399', finish: 'rust' }), paid: 1200, former: 4 }); first.log.push({ day: 1, what: 'Bought from a neighbor', money: -1200 }); restock(c); return c;
}
export function own1(c: Career, vehicle: string, o: Partial<Owned> = {}): Owned { const car: Owned = { id: c.ids++, vehicle, name: vehicleOf(vehicle).name, tuning: {}, style: {}, km: 0, fuel: -1, upkeep: { ...NEW }, faults: [], insured: false, fitted: [], paid: 0, earned: 0, since: c.day, log: [], former: 0, ...o }; c.cars.push(car); return car; }
export const activeOf = (c: Career) => c.cars.find(q => q.id === c.active);
export function book(c: Career, what: string, n: number) { c.money += n; c.ledger.unshift({ day: c.day, what, money: Math.round(n) }); c.ledger.length = Math.min(c.ledger.length, 120); }
/** Whether there is enough, the bank's credit included. */
export const affords = (c: Career, n: number, onCredit = false) => c.money - n >= (onCredit ? -creditOf(c) : 0);
export function restock(c: Career) {
  if (c.marketDay === c.day && c.market.some(o => o.scrap)) return; const d = dicer(c.seed ^ c.day * 7919), dealer = c.market.filter(o => !o.scrap), piled = c.market.filter(o => o.scrap && !o.sold && d() < 0.6).slice(0, 4); while (piled.length < 6) piled.push(wreck(d, c.ids++)); if (c.marketDay === c.day) { c.market = [...dealer, ...piled]; return; } const keep = dealer.filter(o => !o.sold && d() < 0.55).slice(0, 5); while (keep.length < 8) keep.push(offer(d, c.ids++, keep.filter(o => o.ask < 2600 && !o.sold).length < 2)); c.market = [...keep, ...piled]; c.marketDay = c.day;
}
export function buyNew(c: Career, vehicle: string, style: Style = {}): Owned | string {
  const p = PRICES[vehicle]; if (!p) return 'Not for sale'; if (c.cars.length >= c.slots) return 'Your garage is full'; if (!affords(c, p)) return `You need ${money(p - c.money)} more`;
  book(c, `${vehicleOf(vehicle).name}, new`, -p); const car = own1(c, vehicle, { style: styled(vehicle, style), paid: p, former: 0 }); car.log.push({ day: c.day, what: 'Bought new at Prestige Motors', money: -p }); return car;
}
export function buyUsed(c: Career, id: number): Owned | string {
  const o = c.market.find(q => q.id === id); if (!o || o.sold || o.scrap) return 'It is already sold'; const p = priced(o); if (c.cars.length >= c.slots) return 'Your garage is full'; if (!affords(c, p)) return `You need ${money(p - c.money)} more`;
  o.sold = true; book(c, `${vehicleOf(o.vehicle).name}, used`, -p); const car = own1(c, o.vehicle, { style: o.style, tuning: o.more ? { more: o.more } : {}, km: o.km, upkeep: { ...o.upkeep }, kept: o.kept, faults: o.faults ?? [], paid: p, former: o.former, fitted: o.more?.engine ? [`engine:${o.more.engine}`] : [] }); car.log.push({ day: c.day, what: `Bought used, ${Math.round(o.km).toLocaleString('en')} km`, money: -p }); return car;
}
/** The one behind the car. */
export const towed = (c: Career) => c.trailers.find(t => t.on);
export function buyTrailer(c: Career, kind: string): OwnTrailer | string {
  const p = TRAILER_PRICES[kind], name = TRAILERS[kind].name; if (c.trailers.length >= 8) return 'There is no room for another trailer'; if (!affords(c, p)) return `You need ${money(p - c.money)} more`; book(c, `${name}, new`, -p); const t: OwnTrailer = { id: c.ids++, kind, paid: p }; c.trailers.push(t); return t;
}
export const trailerWorth = (t: OwnTrailer) => round(TRAILER_PRICES[t.kind] * 0.6);
export function sellTrailer(c: Career, id: number): number { const t = c.trailers.find(q => q.id === id); if (!t) return 0; const p = trailerWorth(t); c.trailers = c.trailers.filter(q => q !== t); book(c, `Sold: ${TRAILERS[t.kind].name.toLowerCase()}`, p); return p; }
export function sell(c: Career, id: number): number | string {
  const i = c.cars.findIndex(q => q.id === id); if (i < 0) return 'It is not yours'; if (c.cars.length < 2) return 'You need at least one car'; const car = c.cars[i], p = sale(car); c.cars.splice(i, 1); book(c, `${car.name}, sold`, p); if (c.active === id) c.active = c.cars[0].id; return p;
}
export function moreRoom(c: Career): string | undefined { if (c.slots >= MOST_SLOTS) return 'The garage has no more room'; if (!affords(c, SLOT_PRICE)) return `You need ${money(SLOT_PRICE - c.money)} more`; c.slots++; book(c, 'Another place in the garage', -SLOT_PRICE); }
/** Everything put right. With insurance only the excess has to be paid. */
export function repairCost(car: Owned): { lines: Line[]; full: number; pays: number } { const lines = repairs(car.vehicle, car.faults, car.tuning.more), full = total(lines); return { lines, full, pays: car.insured ? Math.min(full, excess(car.vehicle)) : full }; }
export function repair(c: Career, car: Owned): string | undefined {
  const { full, pays } = repairCost(car); if (!full) return 'There is nothing to repair'; if (!affords(c, pays, true)) return `The bank does not lend you that much. ${money(pays)} is too dear for you at the moment`; book(c, `Repair, ${car.name}${pays < full ? ' (insured)' : ''}`, -pays); car.log.unshift({ day: c.day, what: `Repaired: ${car.faults[0].what.toLowerCase()}${car.faults.length > 1 ? ` and ${car.faults.length - 1} more` : ''}`, money: -pays }); car.faults = []; car.kept = undefined;
}
export function maintain(c: Career, car: Owned, k: keyof Upkeep): string | undefined { const u = UPKEEP.find(q => q.id === k)!, cost = u.cost(car.vehicle, car.tuning.more); if (!affords(c, cost, true)) return `You need ${money(cost - c.money)} more`; book(c, `${u.name}, ${car.name}`, -cost); car.upkeep[k] = 0; car.log.unshift({ day: c.day, what: u.name === 'Service' ? 'Serviced' : `New ${u.name.toLowerCase()}`, money: -cost }); }
/** Nobody insures a car that is damaged already. */
export function insure(car: Owned, on: boolean): string | undefined { if (on && total(repairs(car.vehicle, car.faults)) > 250) return 'The insurance only takes cars without damage. Repair it first'; car.insured = on; }
export function fit(c: Career, car: Owned, now: Fit): string | undefined {
  const was = car.tuning.more ?? {}, built = (m: Upgrades) => `${m.kit ?? 'stock'} ${['strong', 'heavy'].includes(m.arms ?? '')}`; if (car.faults.length && built(was) !== built(now.more)) return 'Repair the car first: a new suspension only goes under a straight one'; // it would be put together anew, without its damage
  const lines = fitting(car.vehicle, { more: car.tuning.more ?? {}, style: car.style, front: car.tuning.front }, now, car.fitted), cost = total(lines); if (!affords(c, cost)) return `You need ${money(cost - c.money)} more`; if (cost) book(c, `Parts, ${car.name}`, -cost);
  for (const l of lines) if (!car.fitted.includes(l.id)) car.fitted.push(l.id); if (car.fitted.length > 80) car.fitted.splice(0, car.fitted.length - 80); if (lines.length) car.log.unshift({ day: c.day, what: lines.slice(0, 3).map(l => l.what).join(', ') + (lines.length > 3 ? ` and ${lines.length - 3} more` : ''), money: -cost }); car.tuning = { ...car.tuning, front: now.front, more: Object.keys(now.more).length ? now.more : undefined }; car.style = now.style;
}
/** After `m` meters and `s` seconds at the wheel. `hard`: how much the tires slid, 0 to 1. Says what a new day has brought. */
export function lived(c: Career, s: number, m = 0, hard = 0, mine = true): string[] {
  const car = activeOf(c), km = m / 1000, news: string[] = []; c.driven += km; if (car && mine) { car.km += km; car.upkeep.tires = Math.min(1, car.upkeep.tires + km / LASTS.tires * (1 + 9 * hard)); car.upkeep.oil = Math.min(1, car.upkeep.oil + km / LASTS.oil); car.upkeep.pads = Math.min(1, car.upkeep.pads + km / LASTS.pads); }
  c.clock += s; while (c.clock >= DAY) {
    c.clock -= DAY; c.day++; const cost = c.cars.reduce((a, q) => a + (q.insured ? premium(q.vehicle) : 0), 0); if (cost) { book(c, 'Insurance', -cost); news.push(`Insurance ${money(cost)}`); } const rent = Math.max(0, c.cars.length - 1) * 12; if (rent) { book(c, 'Rent for the garage', -rent); news.push(`garage rent ${money(rent)}`); }
    if (c.money < 0) { const i = Math.max(1, Math.round(-c.money * 0.015)); book(c, 'Interest', -i); news.push(`interest ${money(i)}`); } restock(c); news.unshift(`Day ${c.day}`);
  }
  if (s > 0) news.push(...calls(c, s));
  return news;
}
export const hour = (c: Career) => { const m = Math.floor(c.clock / DAY * 24 * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

// --- Kept in the browser --------------------------------------------------------------------------------------------------------
const KEY = 'career', num = (v: unknown, a: number, b: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : or), list = (v: unknown): any[] => (Array.isArray(v) ? v : []), text = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const keepOf = (o: any): Upkeep => ({ tires: num(o?.tires, 0, 1, 0), oil: num(o?.oil, 0, 1, 0), pads: num(o?.pads, 0, 1, 0) }), entries = (v: unknown, n: number): Entry[] => list(v).slice(0, n).map(e => ({ day: num(e?.day, 1, 1e6, 1), what: text(e?.what, 90), ...(typeof e?.money === 'number' ? { money: num(e.money, -1e9, 1e9, 0) } : {}) })), faultsIn = (v: unknown): Fault[] => list(v).slice(0, 40).map(f => ({ id: text(f?.id, 20), what: text(f?.what, 60), share: num(f?.share, 0, 1, 0), ...(f?.tires ? { tires: 1 } : {}) }));
const dealOf = (o: any): Deal | undefined => (o && typeof o === 'object' && num(o.left, 0, 9, 0) > 0 ? { team: text(o.team, 30) || 'Curbside Tires', of: num(o.of, 1, 9, 3), left: num(o.left, 1, 9, 1), start: num(o.start, 0, 1e5, 200), bonus: num(o.bonus, 0, 1e6, 500), level: num(o.level, 1, 10, 3), seed: num(o.seed, 0, 1e9, 1), places: list(o.places).slice(0, 9).map(p => num(p, 1, 12, 6)) } : undefined);
/** Whatever was stored, as far as it makes sense. */
export function careerFrom(o: any): Career | undefined {
  if (!o || o.version !== 1) return; const c = fresh(text(o.name, 24), num(o.seed, 1, 2 ** 32, 1)), known = (v: unknown): v is string => typeof v === 'string' && v in PRICES && VEHICLES.some(q => q.id === v);
  Object.assign(c, { money: num(o.money, -1e6, 1e10, 0), points: num(o.points, 0, 1e6, 0), day: num(o.day, 1, 1e6, 1), clock: num(o.clock, 0, DAY, 0), ids: num(o.ids, 1, 1e7, 100), slots: num(o.slots, START.slots, MOST_SLOTS, START.slots), marketDay: num(o.marketDay, 0, 1e6, 0), boardDay: num(o.boardDay, 0, 1e6, 0), taken: list(o.taken).map(t => text(t, 40)).slice(-60), driven: num(o.driven, 0, 1e7, 0), ledger: entries(o.ledger, 120), work: o.work && typeof o.work === 'object' ? o.work : undefined, deal: dealOf(o.deal) });
  c.cars = list(o.cars).filter(q => known(q?.vehicle)).slice(0, MOST_SLOTS).map(q => { const { front, lock, more } = setupOf(q.vehicle, q.tuning ?? {}); return { id: num(q.id, 1, 1e7, 1), vehicle: q.vehicle, name: text(q.name, 30) || vehicleOf(q.vehicle).name, tuning: Object.fromEntries(Object.entries({ front, lock, more: more && Object.keys(more).length ? more : undefined }).filter(([, v]) => v !== undefined)) as Tuning, style: styled(q.vehicle, q.style), km: num(q.km, 0, 1e7, 0), fuel: num(q.fuel, -1, 2000, -1), upkeep: keepOf(q.upkeep), kept: typeof q.kept === 'string' ? q.kept.slice(0, 3e5) : undefined, faults: faultsIn(q.faults), at: Array.isArray(q.at) && q.at.length === 4 && q.at.every(Number.isFinite) ? q.at : undefined, insured: q.insured === true, fitted: list(q.fitted).map(t => text(t, 4000)).slice(-80), paid: num(q.paid, 0, 1e9, 0), earned: num(q.earned, 0, 1e9, 0), since: num(q.since, 1, 1e6, 1), log: entries(q.log, 60), former: num(q.former, 0, 20, 0), ...(q.patched ? { patched: num(q.patched, 1, 5, 1) } : {}), ...(ASKS.some(a => a[0] === q.advert?.how) ? { advert: { how: q.advert.how, ask: num(q.advert.ask, 0, 1e9, 1000), bids: list(q.advert.bids).slice(0, 4).map(b => ({ who: text(b?.who, 30) || 'Somebody', sum: num(b?.sum, 0, 1e9, 500), day: num(b?.day, 1, 1e6, 1) })) } } : {}) } as Owned; });
  if (o.foes && typeof o.foes === 'object') c.foes = Object.fromEntries(Object.entries(o.foes).slice(0, 20).map(([k, v]) => [k.slice(0, 20), { won: num((v as any)?.won, 0, 3, 0), lost: num((v as any)?.lost, 0, 1e5, 0) }]));
  if (typeof o.rate === 'number' && o.rate > 1) c.rate = Math.round(num(o.rate, 1, MOST_RATE, 1)); c.spares = Object.fromEntries(Object.entries(o.spares && typeof o.spares === 'object' ? o.spares : {}).filter(([k, n]) => known(k) && typeof n === 'number' && n > 0).map(([k, n]) => [k, num(n, 0, 1e7, 0)])); if (o.flips && typeof o.flips === 'object') c.flips = { n: num(o.flips.n, 0, 1e6, 0), won: num(o.flips.won, -1e9, 1e9, 0) };
  c.trailers = list(o.trailers).filter(t => typeof t?.kind === 'string' && t.kind in TRAILER_PRICES).slice(0, 8).map(t => ({ id: num(t.id, 1, 1e7, 1), kind: t.kind, paid: num(t.paid, 0, 1e9, 0), ...(t.on === true ? { on: true } : {}), ...(Array.isArray(t.at) && t.at.length === 4 && t.at.every(Number.isFinite) ? { at: t.at } : {}),
    ...(t.open === true ? { open: true } : {}), ...(typeof t.load?.car === 'number' ? { load: { car: t.load.car, ...(typeof t.load.pos === 'string' && t.load.pos.length < 60000 ? { pos: t.load.pos } : {}) } } : {}), ...(typeof t.front?.car === 'number' && Array.isArray(t.front.at) && t.front.at.length === 4 && t.front.at.every(Number.isFinite) ? { front: { car: t.front.car, at: t.front.at } } : {}) }));
  if (!c.cars.length) return; c.active = c.cars.some(q => q.id === o.active) ? o.active : c.cars[0].id; { let one = false; const mine = c.cars.find(q => q.id === c.active)!.vehicle; for (const t of c.trailers) if (t.on) { if (one || !trailersFor(mine).some(k => k.id === t.kind)) delete t.on; else one = true; } } tidy(c.trailers, c.active, id => c.cars.some(q => q.id === id));
  c.market = list(o.market).filter(q => known(q?.vehicle)).slice(0, 20).map(q => ({ ...(q.scrap === true ? { scrap: true } : {}), id: num(q.id, 1, 1e7, 1), vehicle: q.vehicle, km: num(q.km, 0, 1e6, 0), upkeep: keepOf(q.upkeep), style: styled(q.vehicle, q.style), more: q.more?.engine === 'chip' ? { engine: 'chip' } : undefined, ask: num(q.ask, 0, 1e8, 1000), former: num(q.former, 0, 20, 1), hit: q.hit && HITS.includes(q.hit.how) ? { how: q.hit.how, speed: num(q.hit.speed, 5, 80, 20) } : undefined, kept: typeof q.kept === 'string' ? q.kept.slice(0, 3e5) : undefined, faults: q.faults ? faultsIn(q.faults) : undefined, sold: q.sold === true || undefined }));
  for (const [k, v] of Object.entries(o.done ?? {}).slice(0, 40)) c.done[k.slice(0, 20)] = { n: num((v as any)?.n, 0, 1e6, 0), stars: num((v as any)?.stars, 0, 5e6, 0) }; for (const [k, v] of Object.entries(o.best ?? {}).slice(0, 200)) c.best[k.slice(0, 60)] = num(v, 0, 1e6, 0); return c;
}
/** So many careers can be kept side by side. The first one lies where the only one used to. */
export const SLOTS = 5; const keyOf = (slot: number) => (slot > 1 ? `${KEY}${slot}` : KEY), NOW = 'careerSlot';
/** Which of them is being played. */
export function slotNow(): number { try { const n = Number(localStorage.getItem(NOW)); return Number.isInteger(n) && n >= 1 && n <= SLOTS ? n : 1; } catch { return 1; } }
export function useSlot(slot: number) { try { localStorage.setItem(NOW, String(slot)); } catch { /* private window */ } }
export function load(slot = slotNow()): Career | undefined { try { return careerFrom(JSON.parse(localStorage.getItem(keyOf(slot)) ?? 'null')); } catch { return; } }
/** False if the browser does not keep it. */
export function save(c: Career, slot = slotNow()): boolean { try { localStorage.setItem(keyOf(slot), JSON.stringify(c)); return true; } catch { return false; } }
export function forget(slot = slotNow()) { try { localStorage.removeItem(keyOf(slot)); } catch { /* private window */ } }
export const hpOf = (c: { vehicle: string; tuning?: Tuning }) => Math.round(power(vehicleOf(c.vehicle), c.tuning?.more ?? {}));
