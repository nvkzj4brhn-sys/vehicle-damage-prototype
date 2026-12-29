// What there is to do in the career: who offers it and where, how hard it is, and what it pays. New ones every day, the same ones for the same day.
// Doing them is up to jobs.ts (in the streets of the city), errand.ts (on all roads and trails) and race.ts.
import { sightsOf } from './citysights.ts';
import type { ErrandKind, Stop, Task } from './errand.ts';
import { trailPar } from './errand.ts';
import { JOBS, type JobKind, type Plan } from './jobs.ts';
import type { Land } from './land.ts';
import { TRIALS } from './offroad.ts';
import { COURSES } from './courses.ts';
import { RACERS, rivalsOf, type RaceSetup } from './race.ts';
import { doorOf, venuesOf } from './venues.ts';
import { dicer, levelOf, money, type Career, type Owned } from './career.ts';
import type { Upgrades } from './upgrades.ts';

export type Kind = JobKind | ErrandKind | 'race';
/** `from`: the reputation level it is offered at. `fee`: $, and per km. */
export const KINDS: { id: Kind; name: string; about: string; from: number; fee: number; km: number; color: string; icon: string }[] = [
  { id: 'taxi', name: 'Taxi ride', about: 'Bring somebody where they want to go, smoothly', from: 1, fee: 90, km: 130, color: '#f7c600', icon: 'T' },
  { id: 'cargo', name: 'Delivery', about: 'Load goods and bring them there in one piece', from: 1, fee: 130, km: 150, color: '#c26a10', icon: 'D' },
  { id: 'courier', name: 'Express parcel', about: 'Far away, and soon', from: 1, fee: 110, km: 95, color: '#1f8a70', icon: 'E' },
  { id: 'test', name: 'Car test', about: 'Show what your car can do', from: 1, fee: 260, km: 0, color: '#5b6b7d', icon: 'P' },
  { id: 'tow', name: 'Recovery', about: 'Fetch a car that broke down with the tow cable', from: 2, fee: 300, km: 170, color: '#e2700f', icon: 'R' },
  { id: 'trial', name: 'Time trial', about: 'From checkpoint to checkpoint, through the traffic', from: 2, fee: 320, km: 160, color: '#7a3fb0', icon: 'C' },
  { id: 'trail', name: 'Off-road trail', about: 'A trail of the park or the canyon against the clock', from: 2, fee: 380, km: 0, color: '#2f7d4f', icon: 'O' },
  { id: 'transfer', name: 'Vehicle transfer', about: 'Drive somebody else’s car to its new owner, without a scratch', from: 3, fee: 260, km: 170, color: '#1763b8', icon: 'V' },
  { id: 'race', name: 'Race', about: 'Against others, for prize money', from: 3, fee: 900, km: 260, color: '#b3261e', icon: 'S' },
  { id: 'bus', name: 'Bus shift', about: 'Drive a line from stop to stop', from: 4, fee: 820, km: 0, color: '#2b6cb0', icon: 'B' },
  { id: 'fire', name: 'Fire call', about: 'Get to a burning car in time, and put it out', from: 5, fee: 1500, km: 0, color: '#d3202a', icon: 'F' },
  { id: 'escape', name: 'Risky parcel', about: 'Nobody asks what is in it. Somebody calls the police', from: 5, fee: 1900, km: 0, color: '#23262b', icon: '!' },
];
export const kindOf = (id: string) => KINDS.find(k => k.id === id)!;

/** `level`: what reputation it takes. `loan`: the vehicle of the customer that it is done with, waiting at `at`. `fits`: what it can be done with otherwise. `pay`: for four stars. `far`: about how many m. */
export interface Contract { id: string; kind: Kind; giver: string; at: Stop; title: string; level: number; pay: number; far: number; fits?: string[]; loan?: string; plan?: Plan; task?: Task; race?: { course: string; laps: number; rivals: number; bold: number; tuning: string }; seed: number; until: number; fine?: number }

export interface Place extends Stop { sort: string; city: boolean }
/** All places of the region that have a name, with where one stops for them. */
export function placesOf(land: Land): Place[] {
  return [...sightsOf(land).map(s => ({ x: s.x, y: s.y, name: s.name, sort: s.sort, city: true })), ...venuesOf(land).map(v => { const [x, y] = doorOf(v); return { x, y, name: v.name, sort: v.sort, city: Math.max(Math.abs(x), Math.abs(y)) < 1150 }; })];
}
export const GARAGE = 'Speedline Garage', NEW_CARS = 'Prestige Motors', USED_CARS = 'Eastside Used Cars';
const GIVERS: Record<Kind, string[]> = {
  taxi: ['Grand Hotel', 'City Arena', 'Grand Theatre', 'Central Hospital', 'City Museum', 'Skyline Tower', 'City Hall'], cargo: ['Eastport Container Terminal', 'Parcel Express Center', 'Golden Hop Brewery', 'Old Market Hall', 'Northgate Building Site'],
  courier: ['Parcel Express Center', 'City Hall', 'Central Hospital', 'City Museum', 'City High School'], test: ['Atlas Motors Factory', GARAGE], tow: ['Police Headquarters', GARAGE, 'City Recycling Yard'], trial: ['Skyline Tower', 'Lakeside Fun Fair', 'City Arena', 'Foundry Power Station'],
  trail: ['Base Camp Fuel', 'Red Rock Garage', 'Ranger Station'], transfer: [NEW_CARS, USED_CARS, 'Atlas Motors Factory', 'Park Freight Depot'], race: ['City Arena', 'Lakeside Fun Fair', 'Speedline Garage'], bus: ['City Bus Depot'], fire: ['Fire Station'], escape: ['Foundry Power Station', 'Old Market Hall', 'City Recycling Yard'],
};
const FETCHED = ['a parcel', 'spare parts', 'urgent papers', 'medicine', 'a wedding cake', 'a violin', 'camera equipment', 'the pay for the week'];
/** The races, from easy to hard. */
const RACES: { course: string; level: number; km: number; laps?: number }[] = [{ course: 'dash', level: 3, km: 1.4 }, { course: 'downtown', level: 3, km: 2.4, laps: 2 }, { course: 'summit', level: 4, km: 3 }, { course: 'crosstown', level: 5, km: 2.6 }, { course: 'lakeside', level: 5, km: 3 }, { course: 'freeway', level: 6, km: 4, laps: 2 }, { course: 'highway', level: 7, km: 6 }, { course: 'cityring', level: 8, km: 6 }, { course: 'grand', level: 9, km: 8 }];
const TESTS = { sprint: [[12, 2], [9.5, 3], [7.5, 4], [6, 6], [4.8, 8], [3.6, 10]], brake: [[52, 1], [46, 2], [42, 4], [38, 6]], top: [[150, 1], [185, 3], [220, 5], [260, 7], [300, 9]] } as const;
/** How many of each kind are offered at a time. */
const OFFERED: Partial<Record<Kind, number>> = { taxi: 3, cargo: 3, courier: 3, test: 2, tow: 2, trial: 2, trail: 3, transfer: 2, race: 3 };
const pick = <T>(d: () => number, l: readonly T[]) => l[Math.floor(d() * l.length)], nice = (n: number) => Math.round(n / 10) * 10, gap = (a: Stop, b: Stop) => Math.hypot(a.x - b.x, a.y - b.y);

/** What is offered today. What has been taken makes room for another. */
export function board(c: Career, places: Place[]): Contract[] {
  const out: Contract[] = [], city = places.filter(p => p.city), named = (n: string) => places.find(p => p.name === n), mine = levelOf(c.points);
  for (const k of KINDS) for (let slot = 0; slot < (OFFERED[k.id] ?? 1); slot++) {
    let turn = 0; while (c.taken.includes(`${c.day}-${k.id}-${slot}-${turn}`)) turn++; const id = `${c.day}-${k.id}-${slot}-${turn}`, seed = [...id].reduce((h, q) => Math.imul(h ^ q.charCodeAt(0), 16777619) >>> 0, c.seed ^ 2166136261), d = dicer(seed), givers = GIVERS[k.id].map(named).filter(p => !!p) as Place[]; if (!givers.length) continue;
    const at = givers[Math.floor(d() * givers.length)], level = Math.max(k.from, Math.min(10, Math.round(k.from + Math.max(0, mine - k.from) * (0.25 + 0.75 * d()) + (slot && slot === (OFFERED[k.id] ?? 1) - 1 ? 1 + 1.4 * d() : 0)))), base: Contract = { id, kind: k.id, giver: at.name, at: { x: at.x, y: at.y, name: at.name }, title: k.name, level, pay: 0, far: 0, seed, until: c.day + 1 }, hard = 1 + 0.3 * (level - k.from), q = build(k.id, base, d, places, city); if (!q) continue;
    q.pay = nice(((k.fee + k.km * q.far / 1000) * hard + q.pay) * (0.94 + d() * 0.14)); out.push(q);
  }
  return out;
}
function build(kind: Kind, q: Contract, d: () => number, places: Place[], city: Place[]): Contract | undefined {
  const { at, level } = q, some = (l: Place[], near: number, far: number): Place => { const f = l.filter(p => { const g = gap(p, at); return p.name !== at.name && g > near && g < far; }); return f.length ? pick(d, f) : pick(d, l.filter(p => p.name !== at.name)); }, ways = 1.35;
  if (kind === 'taxi') { const to = some(city, 350, 900 + 150 * level); q.far = gap(at, to) * ways; q.plan = { from: [at.x, at.y], to: [to.x, to.y] }; q.fits = JOBS[0].fits; q.title = `Taxi from ${at.name} to ${to.name}`; }
  else if (kind === 'cargo') { const to = some(city, 400, 1000 + 150 * level), big = level > 2 && d() < 0.5; q.far = gap(at, to) * ways; q.plan = { from: [at.x, at.y], to: [to.x, to.y] }; q.fits = big ? ['truck'] : JOBS[1].fits; if (big) { q.loan = 'truck'; q.pay = 260; } q.title = `${big ? 'A truck full of goods' : 'Goods'} to ${to.name}`; }
  else if (kind === 'tow') { const to = d() < 0.5 ? places.find(p => p.name === GARAGE)! : some(city, 200, 900); q.far = 500 + gap(at, to) * 0.5; q.plan = { to: [to.x, to.y] }; q.fits = JOBS[2].fits; q.title = 'A car broke down in the city'; if (d() < 0.35) q.loan = 'pickup'; }
  else if (kind === 'bus') { const n = Math.min(9, 4 + Math.floor(level / 2)); q.plan = { count: n }; q.far = n * 430; q.pay = n * 120; q.loan = 'bus'; q.fits = ['bus']; q.title = `Bus shift, ${n} stops`; }
  else if (kind === 'fire') { q.plan = {}; q.far = 900; q.loan = 'firetruck'; q.fits = ['firetruck']; q.title = 'Shift with the fire brigade'; }
  else if (kind === 'courier') { const far = d() < 0.3 + 0.06 * level, to = some(places.filter(p => p.city !== far), 500, 9000), what = pick(d, FETCHED); q.far = gap(at, to) * (far ? 1.6 : ways); q.task = { kind, from: at, to, what, quick: 9.5 + 0.35 * level }; q.title = `${what[0].toUpperCase()}${what.slice(1)} to ${to.name}`; }
  else if (kind === 'transfer') { const car = pick(d, level > 7 ? ['proto', 'limo', 'sports', 'bus'] : level > 4 ? ['sports', 'rally', 'limo', 'suv', 'truck'] : ['suv', 'pickup', 'sedan', 'rally', 'buggy']), to = some(places, 700, 9000); q.loan = car; q.far = gap(at, to) * (to.city ? ways : 1.6); q.pay = ({ proto: 1500, limo: 500, sports: 480, rally: 350, bus: 420, truck: 380 } as Record<string, number>)[car] ?? 120; q.task = { kind, from: at, to, here: true, quick: 10 }; q.title = `CAR to ${to.name}`; }
  else if (kind === 'trial') { const to = some(level > 4 ? places : city, 600, level > 4 ? 9000 : 1700); q.far = gap(at, to) * (to.city ? ways : 1.6); q.task = { kind, from: at, to, quick: 11.5 + 0.7 * level }; q.title = `Time trial to ${to.name}`; }
  else if (kind === 'escape') { q.far = 2500; q.task = { kind, from: at, what: 'the parcel' }; q.fine = 700; q.title = `Fetch something at ${at.name}, and get away`; }
  else if (kind === 'test') { const what = pick(d, ['sprint', 'brake', 'top'] as const), l = TESTS[what], [goal, from] = l.filter(t => t[1] <= Math.max(l[0][1], level)).at(-1)!; q.level = Math.max(1, from); q.pay = 170 * from; q.task = { kind, from: at, here: true, test: { what, goal } }; q.title = what === 'sprint' ? `0 to 100 km/h in ${goal.toFixed(1)} s` : what === 'brake' ? `From 100 km/h to a stop in ${goal} m` : `Reach ${goal} km/h`; }
  else if (kind === 'trail') { const l = TRIALS.filter(t => t.level * 2 <= level + 2), t = pick(d, l.length ? l : TRIALS.slice(0, 1)), s = t.way[0]; q.level = Math.max(2, Math.min(10, t.level * 2 - 1)); q.far = trailPar(t.id) * 9; q.pay = 260 * t.level + trailPar(t.id) * 3; q.task = { kind, from: { x: s[0], y: s[1] - 4096, name: t.name }, here: true, trail: t.id }; q.title = `Trail: ${t.name}`; }
  else { const l = RACES.filter(r => r.level <= Math.max(3, level)), r = pick(d, l.slice(-4)), def = COURSES.find(c => c.id === r.course); if (!def) return; const start = at, laps = def.loop ? r.laps ?? 1 : 1, rivals = 3 + Math.floor(d() * 3), tuning = level < 5 ? 'stock' : level < 7 ? 'mixed' : level < 9 ? 'street' : 'sport'; q.level = Math.max(3, r.level + (level > 6 ? 1 : 0)); q.far = r.km * 1000 * laps; q.pay = rivals * 90; q.at = start; q.race = { course: r.course, laps, rivals, bold: Math.min(0.9, 0.25 + 0.06 * level), tuning }; q.fits = RACERS; q.title = `${def.name}, ${rivals + 1} cars`; }
  return q;
}
/** What the race of a contract looks like. The others drive cars of about the same kind as the player. */
const PEERS: Record<string, string[]> = { hatch: ['hatch', 'sedan', 'buggy'], sedan: ['sedan', 'hatch', 'suv'], buggy: ['buggy', 'hatch', 'sedan'], pickup: ['pickup', 'suv', 'sedan'], suv: ['suv', 'pickup', 'sedan'], rally: ['rally', 'sports', 'sedan'], sports: ['sports', 'rally', 'limo'], limo: ['limo', 'sports', 'sedan'], proto: ['proto', 'sports'], truck: ['truck'], bus: ['bus'], firetruck: ['firetruck', 'truck'] };
export const raceOf = (q: Contract, mine: { vehicle: string; more?: Upgrades }): RaceSetup => { const r = q.race!, cars = (PEERS[mine.vehicle] ?? [mine.vehicle]).filter(v => RACERS.includes(v)); return { course: r.course, laps: r.laps, rivals: rivalsOf(r.rivals, cars.length ? cars : ['sedan'], r.tuning, mine), aggression: r.bold, place: r.rivals }; };

/** Why the player cannot take it now, or nothing. */
export function barred(c: Career, q: Contract, car?: Owned): string | undefined {
  const l = levelOf(c.points); if (l < q.level) return `Needs reputation level ${q.level}`; if (q.loan) return; if (q.fits && car && !q.fits.includes(car.vehicle)) return q.fits.length === 1 ? `Needs a ${q.fits[0]}` : 'Your car is not made for that';
}
export interface Bill { stars: number; lines: [string, number][]; pay: number; points: number }
/** How the pay comes together. `state`: 1 for a car like new. `loss`: what the customer's own vehicle has suffered, $. `place`: in a race. */
export function settle(q: Contract, stars: number, state: number, loss = 0, place?: number): Bill {
  const lines: [string, number][] = []; if (q.kind === 'race') { const part = place === 1 ? 1 : place === 2 ? 0.55 : place === 3 ? 0.3 : 0; lines.push([place === 1 ? 'Prize for the winner' : place && place < 4 ? `Prize for place ${place}` : 'No prize', nice(q.pay * part)]); stars = place === 1 ? 5 : place === 2 ? 4 : place === 3 ? 3 : 2; }
  else { lines.push(['Agreed pay', q.pay]); const part = [0, 0, 0.5, 0.8, 1, 1.15][stars]; if (part !== 1) lines.push([part > 1 ? 'Tip for good work' : stars < 2 ? 'Not paid: badly done' : 'Less for the quality', nice(q.pay * (part - 1))]); }
  const sofar = lines.reduce((a, l) => a + l[1], 0); if (!q.loan && state < 0.9 && sofar > 0) lines.push(['Your car looks bad', -nice(sofar * Math.min(0.35, (0.9 - state) * 0.55))]); if (loss > 20) lines.push(['Damage to the customer’s vehicle', -nice(Math.min(loss, Math.max(400, q.pay * 2.5)))]); if (q.fine && stars < 2) lines.push(['Fine', -q.fine]);
  return { stars, lines, pay: lines.reduce((a, l) => a + l[1], 0), points: Math.round((stars - 2) * (3 + 1.5 * q.level)) };
}
export const payText = (q: Contract) => money(q.pay);
