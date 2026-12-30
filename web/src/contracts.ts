// What there is to do in the career: who offers it and where, how hard it is, and what it pays. New ones every day, the same ones for the same day.
// Doing them is up to jobs.ts (in the streets of the city), errand.ts (on all roads and trails) and race.ts (on every course, and on the drag strip).
import { sightsOf } from './citysights.ts';
import type { ErrandKind, Stop, Task } from './errand.ts';
import { trailPar } from './errand.ts';
import { JOBS, type JobKind, type Plan } from './jobs.ts';
import type { Land } from './land.ts';
import { TRIALS } from './offroad.ts';
import { COURSES } from './courses.ts';
import { COATS, NAMES, RACERS, rivalsOf, type RaceSetup, type Rival } from './race.ts';
import { doorOf, venuesOf } from './venues.ts';
import { FOES, asRival, waiting, wonOver } from './foes.ts';
import { dicer, hpOf, levelOf, money, PRICES, type Career, type Owned } from './career.ts';
import { cleaned, type Upgrades } from './upgrades.ts';
import { TRAILERS, trailersFor } from './structures.ts';
import { VEHICLES, vehicleOf } from './vehicles.ts';

export type Kind = JobKind | ErrandKind | 'race' | 'drag' | 'team' | 'supply' | 'shuttle' | 'patrol' | 'rescue' | 'rally' | 'haul' | 'tour' | 'freight' | 'transport' | 'duel';
/** `from`: the reputation level it is offered at. `fee`: $, and per km. */
export const KINDS: { id: Kind; name: string; about: string; from: number; fee: number; km: number; color: string; icon: string }[] = [
  { id: 'taxi', name: 'Taxi ride', about: 'Bring somebody where they want to go, smoothly', from: 1, fee: 90, km: 130, color: '#f7c600', icon: 'T' },
  { id: 'cargo', name: 'Delivery', about: 'Load goods and bring them there in one piece', from: 1, fee: 130, km: 150, color: '#c26a10', icon: 'D' },
  { id: 'courier', name: 'Express parcel', about: 'Far away, and soon', from: 1, fee: 110, km: 95, color: '#1f8a70', icon: 'E' },
  { id: 'test', name: 'Car test', about: 'Show what your car can do', from: 1, fee: 260, km: 0, color: '#5b6b7d', icon: 'P' },
  { id: 'tow', name: 'Recovery', about: 'Fetch a car that broke down with the tow cable', from: 2, fee: 300, km: 170, color: '#e2700f', icon: 'R' },
  { id: 'trial', name: 'Time trial', about: 'From checkpoint to checkpoint, through the traffic', from: 2, fee: 320, km: 160, color: '#7a3fb0', icon: 'C' },
  { id: 'trail', name: 'Off-road trail', about: 'A trail of the park or the canyon against the clock', from: 2, fee: 380, km: 0, color: '#2f7d4f', icon: 'O' },
  { id: 'transfer', name: 'Car delivery', about: 'Drive somebody else’s car to its new owner, without a scratch', from: 3, fee: 260, km: 170, color: '#1763b8', icon: 'V' },
  { id: 'race', name: 'Race', about: 'Against others, for prize money', from: 3, fee: 900, km: 260, color: '#b3261e', icon: 'S' },
  { id: 'bus', name: 'Bus shift', about: 'Drive a line from stop to stop', from: 4, fee: 820, km: 0, color: '#2b6cb0', icon: 'B' },
  { id: 'fire', name: 'Fire call', about: 'Get to a burning car in time, and put it out', from: 5, fee: 1500, km: 0, color: '#d3202a', icon: 'F' },
  { id: 'escape', name: 'Risky parcel', about: 'Nobody asks what is in it. Somebody calls the police', from: 5, fee: 1900, km: 0, color: '#23262b', icon: '!' },
  { id: 'drag', name: 'Drag race', about: '402 m against one tuned car. Win, and sometimes you get its keys too', from: 1, fee: 170, km: 0, color: '#a3195b', icon: '¼' },
  { id: 'duel', name: 'Rival', about: 'Somebody with a name and a car of their own wants to race you. Win three times and the car is yours', from: 1, fee: 260, km: 0, color: '#8c1c13', icon: '3' },
  { id: 'shift', name: 'Police shift', about: 'Drive a patrol car and stop those who run away', from: 2, fee: 700, km: 0, color: '#1d4f9e', icon: '☆' },
  { id: 'heist', name: 'Hot car', about: 'A stolen car, and the police know. Shake them off, then bring it to the buyer', from: 4, fee: 1700, km: 90, color: '#3a1f1f', icon: '⚿' },
  { id: 'team', name: 'Racing contract', about: 'Drive several races for a team: money for every start, and a bonus at the end', from: 3, fee: 0, km: 0, color: '#0b7285', icon: '★' },
  { id: 'supply', name: 'Supply run', about: 'What the farms, the quarry and the garages out there need', from: 1, fee: 140, km: 110, color: '#8a5a1c', icon: 'S' },
  { id: 'shuttle', name: 'Guest shuttle', about: 'Take guests of the motels to see something', from: 1, fee: 120, km: 115, color: '#2f8f9d', icon: 'G' },
  { id: 'patrol', name: 'Ranger patrol', about: 'Round the checkpoints of the nature park', from: 2, fee: 260, km: 150, color: '#3b7a2a', icon: 'N' },
  { id: 'rescue', name: 'Mountain rescue', about: 'Somebody is hurt far out. Every minute counts', from: 2, fee: 420, km: 150, color: '#c92a2a', icon: '+' },
  { id: 'rally', name: 'Rally stage', about: 'A long stage over mountain and desert roads, against the clock', from: 3, fee: 520, km: 190, color: '#d9480f', icon: 'L' },
  { id: 'haul', name: 'Trailer haul', about: 'Goods that need your own cargo trailer', from: 1, fee: 240, km: 170, color: '#7d5a2b', icon: 'H' },
  { id: 'transport', name: 'Transfer', about: 'Drive somebody’s car onto your car trailer, strap it down and bring it there', from: 1, fee: 420, km: 230, color: '#1763b8', icon: '⇄' },
  { id: 'tour', name: 'Holiday trip', about: 'Bring guests to a fine spot, with your caravan', from: 2, fee: 380, km: 220, color: '#5f7f2e', icon: 'W' },
  { id: 'freight', name: 'Heavy freight', about: 'A full load for a truck with your own semi-trailer', from: 4, fee: 900, km: 420, color: '#444b54', icon: 'Z' },
];
/** Which trailer of one's own a kind of work needs. */
const NEEDS: Partial<Record<Kind, string>> = { haul: 'cargo', transport: 'carrier', tour: 'caravan', freight: 'semi' };
export const needs = (id: Kind) => NEEDS[id];
export const kindOf = (id: string) => KINDS.find(k => k.id === id)!;

/** Who waits on the drag strip. `keys`: from 0 to 1, how much he clings to his car. `luck`: how worn it is. */
export interface DragRival { vehicle: string; more: Upgrades; coat: number; name: string; hp: number; how: string; km: number; keys: number; luck: number }
/** `level`: what reputation it takes. `loan`: the vehicle of the customer that it is done with, waiting at `at`. `fits`: what it can be done with otherwise. `pay`: for four stars. `far`: about how many m. */
export interface Contract { id: string; kind: Kind; giver: string; at: Stop; title: string; level: number; /** In $, and how many times the usual money that is. */ pay: number; times?: number; far: number; fits?: string[]; loan?: string; plan?: Plan; task?: Task; race?: { course: string; laps: number; rivals: number; bold: number; tuning: string; drag?: DragRival }; /** A racing contract: how many races, and the money for every start and at the end. */ deal?: { team: string; of: number; start: number; bonus: number }; /** A race that belongs to one. */ team?: string; /** The rival it is against, see foes.ts. */ foe?: string; start?: number; /** The trailer of one's own that it needs, and the car that goes onto it. */ trailer?: string; cargo?: string; seed: number; until: number; fine?: number; /** While it is made up: the rivals who want a race. */ foes?: { id: string; won: number }[] }

export interface Place extends Stop { sort: string; city: boolean }
/** All places of the region that have a name, with where one stops for them. */
export function placesOf(land: Land): Place[] {
  return [...sightsOf(land).map(s => ({ x: s.x, y: s.y, name: s.name, sort: s.sort, city: true })), ...venuesOf(land).map(v => { const [x, y] = doorOf(v); return { x, y, name: v.name, sort: v.sort, city: Math.max(Math.abs(x), Math.abs(y)) < 1150 }; })];
}
export const GARAGE = 'Speedline Garage', NEW_CARS = 'Prestige Motors', USED_CARS = 'Eastside Used Cars';
const GIVERS: Record<Kind, string[]> = {
  taxi: ['Grand Hotel', 'City Arena', 'Grand Theatre', 'Central Hospital', 'City Museum', 'Skyline Tower', 'City Hall'], cargo: ['Eastport Container Terminal', 'Parcel Express Center', 'Golden Hop Brewery', 'Old Market Hall', 'Northgate Building Site'],
  courier: ['Parcel Express Center', 'City Hall', 'Central Hospital', 'City Museum', 'City High School'], test: ['Atlas Motors Factory', GARAGE, 'Quarter Mile Drag Strip', 'Red Rock Garage'], tow: ['Police Headquarters', GARAGE, 'City Recycling Yard'], trial: ['Skyline Tower', 'Lakeside Fun Fair', 'City Arena', 'Foundry Power Station', 'Pine Motel'],
  trail: ['Base Camp Fuel', 'Red Rock Garage', 'Ranger Station'], transfer: [NEW_CARS, USED_CARS, 'Atlas Motors Factory', 'Park Freight Depot', 'Canyon Raceway', 'Red Rock Garage'], race: ['City Arena', 'Lakeside Fun Fair', 'Speedline Garage'], bus: ['City Bus Depot'], fire: ['Fire Station'], escape: ['Foundry Power Station', 'Old Market Hall', 'City Recycling Yard'],
  drag: ['Quarter Mile Drag Strip'], duel: [GARAGE, 'City Arena'], shift: ['Police Headquarters'], heist: ['Grand Hotel', NEW_CARS, 'City Arena', 'Skyline Tower', 'Lakeside Fun Fair'], team: ['Canyon Raceway', 'City Arena', 'Speedline Garage', 'Red Rock Garage'], supply: ['South Ridge Sawmill', 'Hill Farm', 'Park Freight Depot', 'Long Haul Quarry', 'Red Rock Garage', 'Raceway Fuel', 'Canyon Raceway', 'Desert Motel'], shuttle: ['Pine Motel', 'Pass Inn', 'Desert Motel', 'Lakeview Diner'],
  patrol: ['Ranger Station', 'Hill Farm', 'East Gate Fuel', 'Lake Road Fuel'], rescue: ['Ranger Station', 'Old Silver Mine', 'Dry Creek Ghost Town', 'Base Camp Fuel', 'Canyon Raceway'], rally: ['Base Camp Fuel', 'Red Rock Garage', 'Long Haul Quarry', 'South Ridge Sawmill', 'Canyon Raceway'],
  haul: ['Hill Farm', 'South Ridge Sawmill', 'Park Freight Depot', 'Old Market Hall', 'Parcel Express Center', 'Red Rock Garage', 'Canyon Raceway'], transport: [NEW_CARS, USED_CARS, 'Atlas Motors Factory', 'Red Rock Garage', 'Canyon Raceway', 'Quarter Mile Drag Strip'],
  tour: ['Pine Motel', 'Lakeview Diner', 'Desert Motel', 'Grand Hotel'], freight: ['Eastport Container Terminal', 'Park Freight Depot', 'Long Haul Quarry', 'Atlas Motors Factory', 'South Ridge Sawmill'],
};
const BULKY = ['firewood', 'hay bales', 'garden furniture', 'tires', 'paving stones', 'an old piano', 'festival tents', 'beer crates'], LOADS = ['steel beams', 'cement', 'machine parts', 'timber', 'containers of paint'], SPOTS = ['Ranger Station', 'Pine Motel', 'Lakeview Diner', 'Desert Motel', 'Dry Creek Ghost Town', 'Pass Inn'];
/** What fits onto the car trailer and is not too low for its ramps. */
export const ON_TRAILER = ['hatch', 'sedan', 'buggy', 'rally', 'sports', 'suv', 'muscle'];
/** What each place sends out, and who needs it. */
const GOODS: Record<string, [string, string[]]> = {
  'South Ridge Sawmill': ['a load of planks', ['Hill Farm', 'Pine Motel', 'Northgate Building Site', 'Canyon Raceway', 'Desert Motel']], 'Hill Farm': ['fresh eggs and milk', ['Lakeview Diner', 'Pass Inn', 'Old Market Hall', 'Ranger Station']], 'Park Freight Depot': ['engine parts', ['Canyon Raceway', 'Red Rock Garage', 'Quarter Mile Drag Strip', 'South Ridge Sawmill']],
  'Long Haul Quarry': ['drill samples', ['Red Rock Garage', 'Base Camp Fuel', 'Park Freight Depot', 'Old Silver Mine']], 'Red Rock Garage': ['a gearbox', ['Long Haul Quarry', 'Canyon Raceway', 'Desert Motel', 'Quarter Mile Drag Strip']], 'Raceway Fuel': ['racing fuel', ['Speedline Garage', 'Red Rock Garage', 'Hill Farm']],
  'Canyon Raceway': ['a set of slicks', ['Speedline Garage', 'Park Freight Depot', 'Raceway Fuel']], 'Desert Motel': ['clean laundry', ['Canyon Pass Fuel', 'Old Silver Mine', 'Pass Inn', 'Base Camp Fuel']],
};
const SIGHTS = ['Ranger Station', 'Dry Creek Ghost Town', 'Old Silver Mine', 'Canyon Raceway', 'Quarter Mile Drag Strip', 'City Museum', 'Lakeview Diner', 'Grand Hotel'], GUESTS = ['a family of four', 'two hikers', 'a film crew', 'a couple of photographers', 'a school class'], HURT = ['an injured hiker', 'an injured climber', 'a man with a broken leg'];
const TEAMS = ['Slipstream Oil', 'Curbside Tires', 'Bumper Cola', 'Lugnut Racing', 'Grip-O-Matic'];
/** Where one signs up for the courses outside the city. */
const RACE_AT: Record<string, string> = { circuit: 'Canyon Raceway', gravel: 'Ranger Station', summit: 'Pass Inn', lakeside: 'Hill Farm', highway: 'East Gate Fuel', grand: 'Park Freight Depot' };
/** The part of the region something lies in. */
export const areaOf = (p: { x: number; y: number }) => (p.x > 2048 ? (p.y < -2048 ? 'Motor park' : 'Nature park') : p.y < -2048 ? 'Canyon' : 'City');
/** The name of a vehicle in the middle of a sentence. */
export const lower = (vehicle: string) => vehicleOf(vehicle).name.replace(/^[A-Z](?=[a-z])/, a => a.toLowerCase());
const TUNES: Upgrades[] = [{}, { engine: 'chip' }, { engine: 'chip', tires: 'sport', gearbox: 'quick' }, { engine: 'cams', tires: 'slick', gearbox: 'quick' }, { engine: 'turbo', tires: 'slick', gearbox: 'race' }] as Upgrades[];
const dragCars = (level: number) => (level < 3 ? ['hatch', 'sedan', 'buggy', 'hatch'] : level < 5 ? ['sedan', 'pickup', 'suv', 'buggy', 'rally'] : level < 7 ? ['rally', 'sports', 'limo', 'muscle'] : level < 9 ? ['sports', 'rally', 'limo', 'muscle'] : ['sports', 'proto', 'rally']);
/** What can pull a trailer. */
const pulls = (trailer: string) => VEHICLES.map(v => v.id).filter(v => trailersFor(v).some(t => t.id === trailer));
/** Somebody with a tuned car. `easy`: a tired old one, that the first car of a career can beat. */
function dragRival(d: () => number, level: number, easy: boolean): DragRival {
  const vehicle = easy ? 'hatch' : pick(d, dragCars(level)), step = easy ? 0 : Math.max(0, Math.min(4, Math.floor((level - 1) * 0.42 + d() * 2.1 - 0.35))), more: Upgrades = { ...TUNES[step] };
  if (step && d() < 0.5) more.weight = -2 * Math.ceil(d() * (1 + step)); if (step > 1 && d() < 0.35) more.height = -10 * Math.ceil(d() * 3); if (easy) more.weight = 16; const m = cleaned(vehicleOf(vehicle), more);
  return { vehicle, more: m, coat: Math.floor(d() * COATS.length), name: pick(d, NAMES), hp: hpOf({ vehicle, tuning: { more: m } }), how: easy ? 'old' : ['standard', 'chip-tuned', 'street-tuned', 'track-tuned', 'big turbo'][step], km: nice(easy ? 170000 + d() * 40000 : 20000 + d() * 140000), keys: d(), luck: d() };
}
const FETCHED = ['a parcel', 'spare parts', 'urgent papers', 'medicine', 'a wedding cake', 'a violin', 'camera equipment', 'the pay for the week'];
/** The races, from easy to hard. */
const RACES: { course: string; level: number; km: number; laps?: number }[] = [{ course: 'circuit', level: 3, km: 3.5, laps: 1 }, { course: 'dash', level: 3, km: 1.4 }, { course: 'downtown', level: 3, km: 2.4, laps: 2 }, { course: 'summit', level: 4, km: 3 }, { course: 'gravel', level: 4, km: 6.3 }, { course: 'circuit', level: 5, km: 3.5, laps: 2 }, { course: 'crosstown', level: 5, km: 2.6 }, { course: 'lakeside', level: 5, km: 3 }, { course: 'freeway', level: 6, km: 4, laps: 2 }, { course: 'highway', level: 7, km: 6 }, { course: 'cityring', level: 8, km: 6 }, { course: 'circuit', level: 8, km: 3.5, laps: 3 }, { course: 'grand', level: 9, km: 8 }];
const TESTS = { sprint: [[12, 2], [9.5, 3], [7.5, 4], [6, 6], [4.8, 8], [3.6, 10]], brake: [[52, 1], [46, 2], [42, 4], [38, 6]], top: [[150, 1], [185, 3], [220, 5], [260, 7], [300, 9]] } as const;
/** How many of each kind are offered at a time. */
const OFFERED: Partial<Record<Kind, number>> = { taxi: 3, cargo: 3, courier: 3, test: 2, tow: 2, trial: 2, trail: 3, transfer: 3, race: 5, drag: 4, duel: 2, shift: 2, heist: 2, team: 2, supply: 4, shuttle: 3, patrol: 2, rescue: 2, rally: 2, haul: 3, transport: 3, tour: 2, freight: 2 };
const pick = <T>(d: () => number, l: readonly T[]) => l[Math.floor(d() * l.length)], nice = (n: number) => Math.round(n / 10) * 10, gap = (a: Stop, b: Stop) => Math.hypot(a.x - b.x, a.y - b.y);

/** What is offered today. What has been taken makes room for another. */
export function board(c: Career, places: Place[]): Contract[] {
  const out: Contract[] = [], city = places.filter(p => p.city), named = (n: string) => places.find(p => p.name === n), mine = levelOf(c.points), duels = waiting(c, mine).map(f => ({ id: f.id, won: wonOver(c, f) }));
  for (const k of KINDS) for (let slot = 0; slot < (OFFERED[k.id] ?? 1); slot++) {
    let turn = 0; while (c.taken.includes(`${c.day}-${k.id}-${slot}-${turn}`)) turn++; const id = `${c.day}-${k.id}-${slot}-${turn}`, seed = [...id].reduce((h, q) => Math.imul(h ^ q.charCodeAt(0), 16777619) >>> 0, c.seed ^ 2166136261), d = dicer(seed), givers = GIVERS[k.id].map(named).filter(p => !!p) as Place[]; if (!givers.length) continue;
    const at = givers[Math.floor(d() * givers.length)], level = Math.max(k.from, Math.min(10, Math.round(k.from + Math.max(0, mine - k.from) * (0.25 + 0.75 * d()) + (slot && slot === (OFFERED[k.id] ?? 1) - 1 ? 1 + 1.4 * d() : 0)))), base: Contract = { id, kind: k.id, giver: at.name, at: { x: at.x, y: at.y, name: at.name }, title: k.name, level, pay: 0, far: 0, seed, until: c.day + 1 }, hard = 1 + 0.3 * (level - k.from), q = build(k.id, k.id === 'duel' ? { ...base, foes: duels } : base, d, places, city); if (!q) continue;
    q.pay = nice(((k.fee + k.km * q.far / 1000) * hard + q.pay) * (q.deal ? 1 : 0.94 + d() * 0.14)); out.push(paid(c, q));
  }
  return out;
}
/** The same work for as much money as the player has chosen. */
function paid(c: Career, q: Contract): Contract { const n = c.rate ?? 1; return n === 1 ? q : { ...q, pay: q.pay * n, times: n, ...(q.deal ? { deal: { ...q.deal, start: q.deal.start * n, bonus: q.deal.bonus * n } } : {}) }; }
/** The next race of the racing contract that has been signed: the race track and other courses in turn. */
export function dealRace(c: Career, places: Place[]): Contract | undefined {
  const t = c.deal, at = places.find(p => p.name === RACE_AT.circuit) ?? places[0]; if (!t || t.left < 1 || !at) return; const n = t.of - t.left + 1, others = RACES.filter(r => r.level <= Math.max(4, t.level) && r.course !== 'circuit').slice(-5), id = `deal-${t.seed}-${n}`;
  const q = build('race', { id, kind: 'race', giver: at.name, at, title: '', level: t.level, pay: 0, far: 0, seed: t.seed + n, until: 1e9 }, dicer(t.seed + n * 7919), places, [], n % 2 ? 'circuit' : others[(t.seed + (n >> 1)) % others.length].course); if (!q) return;
  return paid(c, { ...q, level: 1, pay: nice(380 + 150 * t.level + q.pay), team: t.team, start: t.start, title: `${t.team}, race ${n} of ${t.of}: ${q.title}` });
}
/** `course`: this one and no other. */
function build(kind: Kind, q: Contract, d: () => number, places: Place[], city: Place[], course?: string): Contract | undefined {
  const { at, level } = q, slot = q.id.split('-')[2], big = (t: string) => t[0].toUpperCase() + t.slice(1), some = (l: Place[], near: number, far: number): Place => { const f = l.filter(p => { const g = gap(p, at); return p.name !== at.name && g > near && g < far; }); return f.length ? pick(d, f) : pick(d, l.filter(p => p.name !== at.name)); }, ways = 1.35;
  if (kind === 'taxi') { const to = some(city, 350, 900 + 150 * level); q.far = gap(at, to) * ways; q.plan = { from: [at.x, at.y], to: [to.x, to.y] }; q.fits = JOBS[0].fits; q.title = `Taxi from ${at.name} to ${to.name}`; }
  else if (kind === 'cargo') { const to = some(city, 400, 1000 + 150 * level), big = level > 2 && d() < 0.5; q.far = gap(at, to) * ways; q.plan = { from: [at.x, at.y], to: [to.x, to.y] }; q.fits = big ? ['truck'] : JOBS[1].fits; if (big) { q.loan = 'truck'; q.pay = 260; } q.title = `${big ? 'A truck full of goods' : 'Goods'} to ${to.name}`; }
  else if (kind === 'tow') { const to = d() < 0.5 ? places.find(p => p.name === GARAGE)! : some(city, 200, 900); q.far = 500 + gap(at, to) * 0.5; q.plan = { to: [to.x, to.y] }; q.fits = JOBS[2].fits; q.title = 'A car broke down in the city'; if (d() < 0.35) q.loan = 'towtruck'; }
  else if (kind === 'bus') { const n = Math.min(9, 4 + Math.floor(level / 2)); q.plan = { count: n }; q.far = n * 430; q.pay = n * 120; q.loan = 'bus'; q.fits = ['bus']; q.title = `Bus shift, ${n} stops`; }
  else if (kind === 'fire') { q.plan = {}; q.far = 900; q.loan = 'firetruck'; q.fits = ['firetruck']; q.title = 'Shift with the fire brigade'; }
  else if (kind === 'courier') { const far = d() < 0.3 + 0.06 * level, to = some(places.filter(p => p.city !== far), 500, 9000), what = pick(d, FETCHED); q.far = gap(at, to) * (far ? 1.6 : ways); q.task = { kind, from: at, to, what, quick: 9.5 + 0.35 * level }; q.title = `${what[0].toUpperCase()}${what.slice(1)} to ${to.name}`; }
  else if (kind === 'transfer') { const car = pick(d, level > 7 ? ['proto', 'limo', 'sports', 'bus'] : level > 4 ? ['sports', 'rally', 'limo', 'muscle', 'truck'] : ['van', 'suv', 'pickup', 'sedan', 'rally', 'buggy']), to = some(places, 700, 9000); q.loan = car; q.far = gap(at, to) * (to.city ? ways : 1.6); q.pay = ({ proto: 1500, limo: 500, sports: 480, rally: 350, bus: 420, truck: 380 } as Record<string, number>)[car] ?? 120; q.task = { kind, from: at, to, here: true, quick: 10 }; q.title = `CAR to ${to.name}`; }
  else if (kind === 'trial') { const to = some(level > 4 ? places : city, 600, level > 4 ? 9000 : 1700); q.far = gap(at, to) * (to.city ? ways : 1.6); q.task = { kind, from: at, to, quick: 11.5 + 0.7 * level }; q.title = `Time trial to ${to.name}`; }
  else if (kind === 'escape') { q.far = 2500; q.task = { kind, from: at, what: 'the parcel' }; q.fine = 700; q.title = `Fetch something at ${at.name}, and get away`; }
  else if (kind === 'test') { const what = pick(d, ['sprint', 'brake', 'top'] as const), l = TESTS[what], [goal, from] = l.filter(t => t[1] <= Math.max(l[0][1], level)).at(-1)!; q.level = Math.max(1, from); q.pay = 170 * from; q.task = { kind, from: at, here: true, test: { what, goal } }; q.title = what === 'sprint' ? `0 to 100 km/h in ${goal.toFixed(1)} s` : what === 'brake' ? `From 100 km/h to a stop in ${goal} m` : `Reach ${goal} km/h`; }
  else if (kind === 'trail') { const l = TRIALS.filter(t => t.level * 2 <= level + 2), t = pick(d, l.length ? l : TRIALS.slice(0, 1)), s = t.way[0]; q.level = Math.max(2, Math.min(10, t.level * 2 - 1)); q.far = trailPar(t.id) * 9; q.pay = 260 * t.level + trailPar(t.id) * 3; q.task = { kind, from: { x: s[0], y: s[1] - 4096, name: t.name }, here: true, trail: t.id }; q.title = `Trail: ${t.name}`; }
  else if (kind === 'supply') { const [what, who] = GOODS[at.name], to = pick(d, places.filter(p => who.includes(p.name))); if (!to) return; q.far = gap(at, to) * 1.5; q.task = { kind: 'courier', from: at, to, what, quick: 9.5 + 0.35 * level }; q.title = `${big(what)} to ${to.name}`; }
  else if (kind === 'shuttle') { const to = pick(d, places.filter(p => SIGHTS.includes(p.name) && p.name !== at.name && gap(p, at) < 5000 + 400 * level)), what = pick(d, GUESTS); if (!to) return; q.far = gap(at, to) * 1.5; q.task = { kind: 'courier', from: at, to, what, quick: 9.5 + 0.3 * level }; q.title = `${big(what)} to ${to.name}`; }
  else if (kind === 'rescue') { const to = pick(d, places.filter(p => p.name !== at.name && ['Central Hospital', 'Ranger Station', 'Desert Motel'].includes(p.name))), what = pick(d, HURT); if (!to) return; q.far = gap(at, to) * 1.5; q.task = { kind: 'courier', from: at, to, what, quick: 12 + 0.4 * level }; q.title = `${big(what)} to ${to.name}`; }
  else if (kind === 'patrol' || kind === 'rally') { const park = kind === 'patrol', to = some(places.filter(p => !p.city && (!park || areaOf(p) === 'Nature park')), park ? 700 : 1200, park ? 3600 : 3000 + 500 * level); q.far = gap(at, to) * 1.6; q.task = { kind: 'trial', from: at, to, quick: (park ? 10.5 : 13) + 0.6 * level }; q.title = park ? `Patrol to ${to.name}` : `Stage from ${at.name} to ${to.name}`; }
  else if (kind === 'haul' || kind === 'freight' || kind === 'tour') { const l = kind === 'tour' ? places.filter(p => SPOTS.includes(p.name)) : kind === 'freight' ? places.filter(p => GIVERS.freight.includes(p.name) || GIVERS.haul.includes(p.name)) : places.filter(p => GIVERS.haul.includes(p.name) || ['Pine Motel', 'Northgate Building Site', 'Pass Inn', 'Desert Motel', 'City High School'].includes(p.name)), to = some(l, 600, 9000), what = pick(d, kind === 'haul' ? BULKY : kind === 'tour' ? GUESTS : LOADS); q.far = gap(at, to) * 1.5; q.trailer = NEEDS[kind]; q.fits = pulls(q.trailer!); q.task = { kind: 'courier', from: at, to, what, here: true, quick: kind === 'freight' ? 7.5 : 8.5 }; q.title = `${big(what)} to ${to.name}`; }
  else if (kind === 'transport') { const car = pick(d, level > 5 ? ['sports', 'rally', 'suv', 'muscle'] : level > 2 ? ['sedan', 'suv', 'rally', 'buggy'] : ['hatch', 'sedan', 'buggy']), l = places.filter(p => GIVERS.transport.includes(p.name) || [GARAGE, 'City Recycling Yard', 'Grand Hotel'].includes(p.name)), to = some(l, 700, 9000); q.cargo = car; q.far = gap(at, to) * 1.5; q.pay = ({ sports: 400, rally: 300, suv: 200 } as Record<string, number>)[car] ?? 80; q.trailer = NEEDS.transport; q.fits = pulls(q.trailer!); q.task = { kind: 'courier', from: at, to, what: `the ${lower(car)}`, here: true, quick: 8 }; q.title = `Transfer: ${vehicleOf(car).name} to ${to.name}`; }
  else if (kind === 'drag') { if (slot === '0') q.level = Math.max(1, level - 2); const r = dragRival(d, q.level, slot === '0' && q.level < 3); q.pay = 70 * q.level + r.hp * 0.35 - (r.how === 'old' ? 70 : 0); q.race = { course: 'strip', laps: 1, rivals: 1, bold: 0.55 + 0.04 * q.level, tuning: '', drag: r }; q.fits = RACERS; q.title = `Drag race against ${r.name}`; }
  else if (kind === 'duel') {
    const f = q.foes?.[+slot]; if (!f) return; const won = f.won, foe = FOES.find(o => o.id === f.id)!, way = foe.on[Math.min(2, won)], def = COURSES.find(c => c.id === way)!, r = asRival(foe, won), here = places.find(p => p.name === (way === 'strip' ? 'Quarter Mile Drag Strip' : RACE_AT[way] ?? 'City Arena')) ?? at, km = RACES.find(r => r.course === way)?.km ?? 0.4; delete q.foes;
    q.level = foe.level; q.at = { x: here.x, y: here.y, name: here.name }; q.giver = here.name; q.far = km * 1000; q.pay = 170 * foe.level + r.hp * 0.8 + 260 * won; q.foe = foe.id; q.race = { course: way, laps: 1, rivals: 1, bold: Math.min(0.9, 0.35 + 0.05 * foe.level + 0.08 * won), tuning: '', drag: r }; q.fits = RACERS; q.title = `${foe.name}, race ${won + 1} of 3: ${def.name}`;
  }
  else if (kind === 'shift') { const of = Math.min(5, 2 + Math.floor(level / 3)); q.level = Math.max(2, level); q.loan = level > 6 ? 'sports' : level > 3 ? 'suv' : 'sedan'; q.pay = 420 * of + 60 * level; q.far = 3000; q.task = { kind, from: at, here: true, hunt: { hard: level > 6 ? 2 : level > 3 ? 1 : 0, help: 1, count: of } }; q.title = `Police shift: ${of} runaways`; }
  else if (kind === 'heist') { const car = pick(d, level > 7 ? ['limo', 'sports', 'proto'] : level > 5 ? ['sports', 'limo', 'rally', 'muscle'] : ['muscle', 'suv', 'rally']), to = pick(d, places.filter(p => ['City Recycling Yard', 'Old Market Hall', 'Foundry Power Station', 'Eastport Container Terminal', 'Red Rock Garage', 'Long Haul Quarry'].includes(p.name) && gap(p, at) > 600)); if (!to) return; q.loan = car; q.far = gap(at, to) * 1.5; q.pay = Math.min(9000, PRICES[car] * 0.035); q.fine = 1500; q.task = { kind, from: at, to, here: true, what: `the ${lower(car)}`, quick: 11, heat: level }; q.title = `Stolen ${lower(car)} to ${to.name}`; }
  else if (kind === 'team') { const of = 3 + Math.floor(d() * 3); q.deal = { team: pick(d, TEAMS), of, start: nice(120 + 95 * level), bonus: nice((420 + 260 * level) * of / 3) }; q.pay = q.deal.start * of + q.deal.bonus; q.fits = RACERS; q.title = `${of} races for ${q.deal.team}`; }
  else {
    const l = RACES.filter(r => r.level <= Math.max(3, level)), r = pick(d, course ? RACES.filter(r => r.course === course).slice(0, 2) : slot === '0' ? l.filter(r => r.course === 'circuit') : l.slice(-5)), def = COURSES.find(c => c.id === r.course); if (!def) return;
    const start = places.find(p => p.name === RACE_AT[r.course]) ?? (RACE_AT[r.course] ? at : places.find(p => p.name === 'City Arena') ?? at), laps = def.loop ? r.laps ?? 1 : 1, rivals = 3 + Math.floor(d() * 3), tuning = level < 5 ? 'stock' : level < 7 ? 'mixed' : level < 9 ? 'street' : 'sport';
    q.level = Math.max(3, Math.min(level < 3 ? 3 : level, r.level + (level > 6 ? 1 : 0))); q.far = r.km * 1000 * laps; q.pay = rivals * 90; q.at = { x: start.x, y: start.y, name: start.name }; q.giver = start.name; q.race = { course: r.course, laps, rivals, bold: Math.min(0.9, 0.25 + 0.06 * level), tuning }; q.fits = RACERS; q.title = `${def.name}, ${rivals + 1} cars`;
  }
  return q;
}
/** What the race of a contract looks like. The others drive cars of about the same kind as the player. */
const PEERS: Record<string, string[]> = { hatch: ['hatch', 'sedan', 'buggy'], sedan: ['sedan', 'hatch', 'suv'], buggy: ['buggy', 'hatch', 'sedan'], pickup: ['pickup', 'suv', 'sedan'], suv: ['suv', 'pickup', 'sedan'], rally: ['rally', 'sports', 'sedan'], sports: ['sports', 'rally', 'limo'], limo: ['limo', 'sports', 'sedan'], proto: ['proto', 'sports'], muscle: ['muscle', 'sports', 'sedan'], van: ['van', 'suv', 'hatch'], towtruck: ['pickup', 'van', 'suv'], truck: ['truck'], bus: ['bus'], firetruck: ['firetruck', 'truck'] };
export const raceOf = (q: Contract, mine: { vehicle: string; more?: Upgrades }): RaceSetup => { const r = q.race!; if (r.drag) { const { name, vehicle, more, coat } = r.drag; return { course: r.course, laps: r.laps, rivals: [{ name, vehicle, more, coat, color: COATS[coat] } as Rival], aggression: r.bold, place: 1 }; } const cars = (PEERS[mine.vehicle] ?? [mine.vehicle]).filter(v => RACERS.includes(v)); return { course: r.course, laps: r.laps, rivals: rivalsOf(r.rivals, cars.length ? cars : ['sedan'], r.tuning, mine), aggression: r.bold, place: r.rivals }; };

/** Why the player cannot take it now, or nothing. */
export function barred(c: Career, q: Contract, car?: Owned): string | undefined {
  const l = levelOf(c.points); if (l < q.level) return `Needs reputation level ${q.level}`; if (q.loan) return; if (q.fits && car && !q.fits.includes(car.vehicle)) return q.fits.length === 1 ? `Needs a ${q.fits[0]}` : 'Your car is not made for that'; if (q.trailer && !c.trailers.some(t => t.kind === q.trailer)) return `Needs your own ${TRAILERS[q.trailer].name.toLowerCase()}. ${NEW_CARS} sells it`;
}
export interface Bill { stars: number; lines: [string, number][]; pay: number; points: number }
/** The police expect dents and take nothing off for them; a patrol car that comes back whole earns this much more. */
export const UNHURT = 0.25;
/** How the pay comes together. `state`: 1 for a car like new. `loss`: what the customer's own vehicle has suffered, $. `place`: in a race. */
export function settle(q: Contract, stars: number, state: number, loss = 0, place?: number): Bill {
  const lines: [string, number][] = []; if (q.kind === 'race' || q.race) { if (q.start && place) lines.push([`Start money from ${q.team}`, q.start]); if (q.race?.drag && place !== 1) place = 9; const part = place === 1 ? 1 : place === 2 ? 0.55 : place === 3 ? 0.3 : 0; lines.push([place === 1 ? 'Prize for the winner' : place && place < 4 ? `Prize for place ${place}` : 'No prize', nice(q.pay * part)]); stars = place === 1 ? 5 : place === 2 ? 4 : place === 3 ? 3 : 2; }
  else { lines.push(['Agreed pay', q.pay]); const part = [0, 0, 0.5, 0.8, 1, 1.15][stars]; if (part !== 1) lines.push([part > 1 ? 'Tip for good work' : stars < 2 ? 'Not paid: badly done' : 'Less for the quality', nice(q.pay * (part - 1))]); }
  const sofar = lines.reduce((a, l) => a + l[1], 0); if (!q.loan && state < 0.9 && sofar > 0) lines.push(['Your car looks bad', -nice(sofar * Math.min(0.35, (0.9 - state) * 0.55))]); if (q.kind === 'shift') { if (loss <= 20 && sofar > 0) lines.push(['Patrol car undamaged', nice(sofar * UNHURT)]); } else if (loss > 20) lines.push(['Damage to the customer’s vehicle', -nice(Math.min(loss, Math.max(400, q.pay / (q.times ?? 1) * 2.5)))]); if (q.fine && stars < 2) lines.push(['Fine', -q.fine]);
  return { stars, lines, pay: lines.reduce((a, l) => a + l[1], 0), points: Math.round((stars - 2) * (3 + 1.5 * q.level)) };
}
export const payText = (q: Contract) => money(q.pay);
