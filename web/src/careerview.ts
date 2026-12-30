// The career on the page: its window (overview, contracts, cars, dealers, money), the box with the balance on the picture, the question at a place where something can be done, and what a contract goes through from accepting it to the bill.
// The rules are in career.ts and contracts.ts. Driving, damage, jobs, races, the garage and the maps are those of the rest of the game: main.ts lends them through `CareerHooks`.
import './career.css';
import * as K from './career.ts';
import { money, type Career, type Offer, type Owned } from './career.ts';
import * as S from './scrapyard.ts';
import { areaOf, barred, board, dealRace, GARAGE, kindOf, KINDS, lower, needs, NEW_CARS, ON_TRAILER, placesOf, raceOf, settle, USED_CARS, type Contract, type DragRival, type Kind, type Place as Named } from './contracts.ts';
import { isErrand, type Task } from './errand.ts';
import type { JobKind, JobState, Plan } from './jobs.ts';
import { faultsOf, formOf, pack, unpack, type Kept } from './kept.ts';
import type { Land } from './land.ts';
import { COATS, type RaceSetup, type RaceState } from './race.ts';
import type { Place } from './sim.ts';
import { carOf, TRAILERS, trailersFor } from './structures.ts';
import { FOES, WINS, wonOver } from './foes.ts';
import { inText, restOn, type Rider, type Rig, type Stage } from './carrier.ts';
import { riderOn, stageOf, tidy, Trailers, type Id, type Prompt } from './trailers.ts';
import type { CarFile } from './sim.ts';
import type { Height } from './site.ts';
import { vehicleOf, type Tuning } from './vehicles.ts';
import { COLORS } from './center.ts';
import { tankOf } from './fuel.ts';
import { styled, type Style } from './garage/extras.ts';
import type { Kept1, Snapshot } from './worker.ts';

/** A drive that is to begin: with this car, there, and with that to do. */
export interface Drive { vehicle: string; tuning: Tuning; style: Style; fuel?: number; at?: Place; race?: RaceSetup; /** What hangs on it, what stands around, and what is on the trailer. */ trailer?: string; stage?: Stage; rider?: Rider }
export interface CareerHooks {
  note(t: string): void; land(): Land | undefined; start(d: Drive): void; /** Asks the physics how the car is now. */ ask(): Promise<Kept1 | undefined>;
  hire(w?: Work): void; way(x: number, y: number, name: string): void; noWay(): void; garage(): void; workshop(): void; /** Closes the window of the garage. */ shut(): void; look(): { more: NonNullable<Tuning['more']>; style: Style; front?: number }; put(t: Tuning, s: Style): void;
  opened(): void; closed(): void; leave(): void; forge(o: Offer): Promise<Kept | undefined>; /** On the nearest road. */ road(x: number, y: number, heading: number, z?: number): Place;
  /** The player's car with the car trailer behind it, ready to be loaded; whether the car that is driven stands on that trailer; and how it rides along then. */ rig(vehicle: string, at: Place): Rig; onto(rig: Rig): { on: boolean; says: string }; rider(rig: Rig, color?: string): Rider; height(): Height | undefined; body(): { file: CarFile; pos: ArrayLike<number> } | undefined; used(ticks: number): void;
}
/** What the physics has to know about a contract. */
export interface Work { kind: JobKind | string; plan?: Plan; task?: Task; seed: number }
type Phase = 'meet' | 'load' | 'work' | 'bill'; // load: the customer's car is being driven onto the trailer
interface Now { q: Contract; phase: Phase; /** The customer's vehicle, while it is driven. */ loan?: { vehicle: string; kept?: Kept; fuel?: number }; mine?: boolean; /** The trailer while it is loaded, and then the car on it with the harm it has. */ rig?: Rig; rider?: Rider; cargo?: { vehicle: string; kept?: Kept } }

/** Asks which car. `keep` gets what is to be called when the window is closed. */
export function pickRide(title: string, list: { car: Id; name: string }[], keep: (f: (c: Id | undefined) => void) => void): Promise<Id | undefined> {
  return new Promise(done => { const d = document.getElementById('ridePick') as HTMLDialogElement; keep(done); $('rideTitle').textContent = title; $('rideList').replaceChildren(...list.map(({ car, name }) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name[0].toUpperCase() + name.slice(1); b.onclick = () => { done(car); d.close(); }; return b; })); d.showModal(); });
}

const PICTURES = import.meta.glob<string>('./pictures/car-*.webp', { eager: true, import: 'default' });
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Bit = Node | string | undefined | false;
/** `el('b.big', 'text', …)`. */
const el = (what: string, ...inside: Bit[]) => { const [tag, ...classes] = what.split('.'), e = document.createElement(tag); if (classes.length) e.className = classes.join(' '); e.append(...inside.filter((x): x is Node | string => !!x)); return e; };
/** What a car looks like, and its color. */
const SIGHT = (vehicle: string, color?: string) => { const f = el('figure'), i = el('img') as HTMLImageElement; i.src = PICTURES[`./pictures/car-${vehicle}.webp`]; i.alt = ''; f.append(i); if (color) { const d = el('i'); d.style.background = color; d.title = 'Its color'; f.append(d); } return f; };
const say = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
const far = (m: number) => (m > 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`), kms = (n: number) => `${Math.round(n).toLocaleString('en')} km`, stars = (n: number) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(n);
const TABS: [string, string][] = [['home', 'Overview'], ['work', 'Jobs and contracts'], ['cars', 'My cars'], ['shop', 'Dealers'], ['scrap', 'Scrapyard'], ['bank', 'Money']];
/** What the list of work can be cut down to: by what it is, and by where it begins. */
const SORTS: [string, string, Kind[]?][] = [['all', 'All work'], ['race', 'Racing', ['duel', 'race', 'team']], ['drag', 'Drag strip', ['drag']], ['carry', 'Deliveries', ['cargo', 'courier', 'supply', 'transfer']], ['police', 'Police and getaways', ['shift', 'heist', 'escape']], ['people', 'Passengers', ['taxi', 'bus', 'shuttle']], ['tow', 'With a trailer', ['haul', 'transport', 'tour', 'freight']], ['clock', 'Against the clock', ['trial', 'rally', 'patrol', 'trail', 'test']], ['help', 'Rescue', ['tow', 'fire', 'rescue']]];
const AREAS: [string, string][] = [['all', 'Whole map'], ...['City', 'Nature park', 'Canyon', 'Motor park'].map((a): [string, string] => [a, a])];
export const REACH = 85, TOW = { fee: 120, km: 45 }, LIFT = 60, CAN = 50;

export class CareerView {
  /** Whether the player is in the career at the moment. */
  on = false; c?: Career; now?: Now; private h: CareerHooks; private tab = 'home'; private places: Named[] = []; private of?: Land; private at = { x: 0, y: 0, v: 0, heading: 0, z: 0 }; private last = -1; private saved = 0; private bought = 0; private tank = -1; private filled = 0; private live?: Kept; private fuel?: number; private wanted = ''; private spots?: { x: number; y: number; q: Contract[] }[]; private key = '';
  private dialog = $<HTMLDialogElement>('career'); private bill = $<HTMLDialogElement>('careerBill'); private fitting?: { more: NonNullable<Tuning['more']>; style: Style; front?: number }; private forging = false; private chosen?: number; private raced = false; private here = ''; private asked = false; private rubber = 0; private vel = [0, 0];

  constructor(h: CareerHooks) {
    this.h = h; this.c = K.load(); if (!this.c) for (let s = 1; s <= K.SLOTS && !this.c; s++) if ((this.c = K.load(s))) K.useSlot(s); const close = () => this.dialog.close();
    $('careerClose').onclick = close; this.dialog.onclick = e => { if (e.target === this.dialog) close(); }; this.dialog.addEventListener('close', () => h.closed()); this.bill.addEventListener('close', () => { const f = this.after; this.after = undefined; f?.(); h.closed(); }); $('billClose').onclick = () => this.bill.close();
    $('purse').onclick = () => { $('purse').blur(); this.open(); }; $('workOpen').onclick = () => { $('workOpen').blur(); this.open('work'); };
    for (const b of document.querySelectorAll<HTMLElement>('.careerJobs')) b.onclick = () => { b.blur(); if (!this.c) return this.welcome(); if (this.on) { h.opened(); this.open('work'); } else { this.wants = true; this.begin(); } };
    $('ridePick').addEventListener('close', () => { this.picked?.(undefined); this.picked = undefined; });
    $('visitMore').onclick = () => { $('visitMore').blur(); this.chosen = undefined; this.open('cars'); };
    $('visitGo').onclick = () => { $('visitGo').blur(); this.visit(); };
    $('careerTabs').append(...TABS.map(([id, name]) => { const b = el('button', name) as HTMLButtonElement; b.type = 'button'; b.dataset.v = id; b.onclick = () => { this.tab = id; say('careerSays', ''); this.draw(); this.dialog.scrollTop = 0; }; return b; }));
    for (const b of document.querySelectorAll<HTMLElement>('.careerOpen')) b.onclick = () => { b.blur(); if (this.c) this.begin(); else this.welcome(); };
    for (const b of document.querySelectorAll<HTMLElement>('.careerSaves')) b.onclick = () => { b.blur(); if (this.on) h.opened(); this.saves(); };
    $('fitBuy').onclick = () => { $('fitBuy').blur(); this.buyParts(); }; $('fitBack').onclick = () => { $('fitBack').blur(); this.undoParts(); }; this.menu();
  }
  private wants = false; // the page with the work is to open as soon as the map is there
  get busy() { return this.dialog.open || this.bill.open; }
  get car(): Owned | undefined { return this.c && K.activeOf(this.c); }
  private press(text: string, go: () => void, about?: string, off?: string | false) { const b = el('button', text, about && el('small', about)) as HTMLButtonElement; b.type = 'button'; if (off) { b.disabled = true; b.title = off; } b.onclick = () => { b.blur(); go(); }; return b; }
  /** What the start menu says about it. */
  private menu() { const c = this.c, car = this.car; for (const s of document.querySelectorAll('.careerNow')) s.textContent = c && car ? `Day ${c.day}. ${money(c.money)}, ${K.LEVELS[K.levelOf(c.points) - 1][1].toLowerCase()}, ${c.cars.length === 1 ? 'one car' : `${c.cars.length} cars`}` : 'Start with an old hatchback and $2,500. Take on work, buy, repair and upgrade cars'; for (const b of document.querySelectorAll('.careerOpen b')) b.textContent = c ? `Continue the career${c.name ? ` of ${c.name}` : ''}` : 'Start a career'; }
  private store() { if (this.c && !K.save(this.c) && !this.saved) { this.saved = 1; this.h.note('This browser does not keep the career: it ends with this visit.'); } }

  // --- Several careers ---------------------------------------------------------------------------------------------------
  private sure = ''; // what a second press does for good
  /** Asks once more before something is lost. */
  private twice(id: string, text: string, about: string, go: () => void) { return this.press(this.sure === id ? 'Press again to do it' : text, () => { if (this.sure !== id) { this.sure = id; setTimeout(() => { if (this.sure === id) { this.sure = ''; if (this.dialog.open && this.dialog.dataset.page === 'saves') this.saves(); } }, 5000); return this.saves(); } this.sure = ''; go(); }, this.sure === id ? 'Everything in this career is lost' : about); }
  /** The list of all that are kept. */
  private saves() {
    if (this.on) this.store(); this.dialog.dataset.page = 'saves'; say('careerTitle', 'Your careers'); const now = K.slotNow(), all = Array.from({ length: K.SLOTS }, (_, i) => i + 1).map(slot => ({ slot, c: slot === now && this.c ? this.c : K.load(slot) }));
    $('careerBody').replaceChildren(el('p', `Up to ${K.SLOTS} careers are kept in this browser, each with its own cars, money and reputation. They are saved by themselves.`), el('ul.list', ...all.map(({ slot, c }) => {
      const mine = slot === now && !!c, car = c && K.activeOf(c), li = el(`li.card.save${mine ? '.mine' : ''}`, car ? SIGHT(car.vehicle, car.style.color) : '', el('div', el('b', c ? `${slot}. ${c.name || 'Career'}` : `${slot}. Empty`), el('p', c ? `Day ${c.day}, ${money(c.money)}, level ${K.levelOf(c.points)} ${K.LEVELS[K.levelOf(c.points) - 1][1].toLowerCase()}, ${c.cars.length === 1 ? 'one car' : `${c.cars.length} cars`}${mine && this.on ? '. You are playing this one' : ''}` : 'Room for another career')),
        el('div.row', ...(c ? [!(mine && this.on) && this.press('Play', () => this.change(slot)), this.twice(`again ${slot}`, 'Restart', 'From the beginning', () => { K.forget(slot); this.change(slot, c.name); }), this.twice(`drop ${slot}`, 'Delete', 'Makes room for another', () => { K.forget(slot); if (slot === now) { this.c = undefined; this.now = undefined; this.live = undefined; if (this.on) { this.dialog.close(); this.h.used(-1); this.c = undefined; } this.menu(); } this.saves(); })] : [this.press('New career', () => this.change(slot))]).filter((x): x is HTMLButtonElement => !!x))); li.dataset.slot = String(slot); return li;
    }))); if (!this.dialog.open) this.show();
  }
  /** Goes on with another one, or begins it. */
  private change(slot: number, name = '') { if (this.on && slot !== K.slotNow()) { this.settleFuel(); this.store(); } this.now = undefined; this.live = undefined; this.fuel = undefined; this.fitting = undefined; this.key = this.counted = ''; this.spots = undefined; this.listed = { key: '', all: [] }; this.h.noWay(); K.useSlot(slot); this.c = K.load(slot); if (this.c) { this.dialog.close(); return this.begin(); } if (this.on) { this.dialog.close(); this.h.used(-1); this.c = undefined; } this.menu(); this.welcome(name); }

  // --- In and out -------------------------------------------------------------------------------------------------------
  private welcome(called = '') {
    this.dialog.dataset.page = 'first'; say('careerTitle', 'Start a career'); const name = el('input') as HTMLInputElement; name.maxLength = 24; name.placeholder = 'Your name'; name.id = 'careerName'; name.value = called; const label = el('label', 'What do they call you?') as HTMLLabelElement; label.htmlFor = 'careerName';
    $('careerBody').replaceChildren(el('p', 'You have $2,500, an old hatchback with 187,400 km on it, and no reputation. The city, the nature park, the canyon and the motor park are full of people who need something driven.'), el('ul.facts', ...['Take work all over the map: taxi, deliveries, rescue, trails, races and more. The better your name, the better the pay.', 'Race tuned cars on the drag strip: sometimes the loser hands you the keys. Or sign a racing contract with a team.', 'Damage stays. Every dent, bent wheel and leak is there until you pay for the repair.', 'Buy used or new cars, fit parts, and pay for fuel, tires, service and insurance.', 'Everything is saved in this browser, and you can keep several careers. Free drive and all other maps stay as they are.'].map(t => el('li', t))), label, name, this.press('Start the career', () => { this.c = K.fresh(name.value); this.store(); this.dialog.close(); this.begin(); }));
    this.show();
  }
  /** Gets into the car that was driven last, where it was left. */
  begin() { const c = this.c; if (!c) return this.welcome(); this.on = true; this.now = undefined; document.body.classList.add('career'); this.h.opened(); void this.drive(); this.menu(); }
  /** Another map has been chosen, or a game with a friend. */
  end() { if (!this.on) return; this.fitting = undefined; document.body.classList.remove('fitting'); this.on = false; this.here = ''; this.settleFuel(); if (this.now) this.now = undefined; this.store(); this.live = undefined; document.body.classList.remove('career'); for (const id of ['purse', 'visit', 'workOpen']) $(id).hidden = true; if (this.dialog.open) this.dialog.close(); this.menu(); this.h.leave(); }
  /** The harm on the car that is about to be set down, for the start of a drive. */
  get kept(): Kept | undefined { return this.now?.loan ? this.now.loan.kept : this.live; }
  get left(): number | undefined { return this.now?.loan ? this.now.loan.fuel : this.fuel; }
  get work(): Work | undefined { const w = this.now; if (!w || w.phase !== 'work' || w.q.race) return; return { kind: w.q.kind, plan: w.q.plan, task: w.q.task, seed: w.q.seed }; }
  private async drive(at?: Place, race?: RaceSetup) {
    const c = this.c!, w = this.now, l = w?.loan, car = this.car!, hung = K.towed(c); tidy(c.trailers, c.active, id => c.cars.some(q => q.id === id)); const keeper = { all: () => c.trailers, vehicle: (id: Id) => c.cars.find(q => q.id === id)?.vehicle, color: (id: Id) => { const q = c.cars.find(q => q.id === id); return q && (q.style.color ?? COLORS[0][1]); } }, stage: Stage = { ...stageOf(keeper), load: w?.phase === 'load' && w.rig ? { vehicle: car.vehicle, color: car.style.color ?? COLORS[0][1], at: this.stop! } : undefined }; this.torn = false; this.last = -1; this.tank = -1; const from = at ?? (car.at ? { x: car.at[0], y: car.at[1], heading: car.at[2], z: car.at[3] } : this.spot(GARAGE)); this.fuel = car.fuel < 0 ? undefined : car.fuel; this.moving = true; try { this.live = car.kept ? await unpack(car.kept) : undefined; } finally { this.moving = false; } if (!this.on) return;
    if (l) return this.h.start({ vehicle: l.vehicle, tuning: {}, style: l.vehicle === 'truck' || l.vehicle === 'bus' || l.vehicle === 'firetruck' ? {} : { color: this.colorOf(this.now!.q) } as Style, at, race, stage }); this.key = '';
    this.h.start({ vehicle: car.vehicle, tuning: { ...car.tuning, worn: K.wornOf(car) }, style: car.style, at: from, race, trailer: race ? undefined : hung?.kind, stage, rider: hung ? w?.rider ?? riderOn(hung, keeper) : undefined });
  }
  private stop?: Place; private torn = false; // where the player's car stands while its trailer is loaded; and whether the trailer has come off
  /** On the road in front of a place. Before the map is there, it is known where the garage lies. */
  private spot(name: string): Place { const p = this.places.find(q => q.name === name); if (!p) return { x: 916.1, y: 7.5, heading: Math.PI }; const [a, b] = [0, Math.PI].map(h => this.h.road(p.x, p.y, h)), far = (q: Place) => Math.hypot(q.x - p.x, q.y - p.y); return far(a) < far(b) ? a : b; }
  private look(land: Land) { if (this.of === land) return; this.of = land; this.places = placesOf(land); this.spots = undefined; }
  offers(): Contract[] { const c = this.c; if (!c) return []; const key = `${c.seed} ${c.day} ${c.points} ${c.taken.length} ${this.places.length} ${c.deal?.left} ${c.deal?.seed} ${c.rate ?? 1}`; if (key !== this.listed.key) { const next = dealRace(c, this.places), all = board(c, this.places); this.listed = { key, all: next ? [next, ...all] : all }; } return [...this.listed.all]; }
  private listed: { key: string; all: Contract[] } = { key: '', all: [] };

  // --- While driving ----------------------------------------------------------------------------------------------------
  /** Ten times a second. `x`, `y`: its nose. */
  drives(s: Snapshot, x: number, y: number, heading: number, z: number) {
    const c = this.c, land = this.h.land(); if (!this.on || !c || !land) return; this.look(land); const t = s.stats, v = Math.hypot(t.vx, t.vy), dt = this.last < 0 ? 0 : t.time - this.last; this.last = t.time; const g = dt > 0 ? Math.hypot(t.vx - this.vel[0], t.vy - this.vel[1]) / dt / 9.81 : 0; this.vel = [t.vx, t.vy]; this.at = { x, y, v, heading, z }; const w = this.now; if (this.wants && this.places.length) { this.wants = false; this.open('work'); }
    if (dt > 0 && dt < 2) { this.rubber = this.rubber * 0.9 + 0.1 * Math.min(1, Math.max(0, g - 0.55) / 0.5); const news = K.lived(c, dt, v * dt, v > 3 ? this.rubber : 0, !w?.loan); if (news.length) { this.spots = undefined; this.h.note(`${news.join(', ')}.`); this.store(); } }
    this.pump(s, t.fuel); if (s.police?.state === 'busted' && this.wanted !== 'busted' && !s.race) this.fined(s.police.level); this.wanted = s.police?.state ?? '';
    if (s.hitched?.[0] === false && !w?.loan && !this.torn && K.towed(c)) { this.torn = true; this.h.note('The trailer has come off.'); } if (this.torn && v < 1 && K.towed(c) && !this.asked) void this.lost();
    if (s.job?.over && s.job.news && w?.phase === 'work') { w.phase = 'bill'; void this.finish(w.q.trailer && (this.torn || !K.towed(c)) ? 1 : s.job.news.stars, s.job); } if (s.race && w?.q.race && w.phase === 'work' && (s.race.done || s.race.busted) && !this.raced) { this.raced = true; const r = s.race; setTimeout(() => { if (this.now === w) void this.finish(0, undefined, r); }, 3200); w.phase = 'bill'; }
    if (performance.now() - this.saved > 15000 && !this.fitting) { this.saved = performance.now(); this.store(); } this.purse(); this.near();
  }
  /** The harm on the car, told by the physics every few seconds. */
  async told(k: Kept1) {
    if (!this.on || !this.c || this.moving || k.kept.off.length === 0) return; const w = this.now; if (w?.loan) { w.loan.kept = k.kept; w.loan.fuel = k.fuel < 0 ? undefined : k.fuel; return; }
    const car = this.car; if (!car || this.fitting || !['fine', 'basic'].some(b => formOf(carOf(car.vehicle, b as 'fine')) === k.kept.form)) return; this.live = k.kept; if (k.fuel >= 0) this.fuel = car.fuel = k.fuel; const faults = faultsHere(car.vehicle, k.kept), was = car.faults.length; car.faults = faults;
    if (!w?.q.race || w.phase === 'meet') car.at = [k.at.x, k.at.y, k.at.heading, k.at.z ?? 0].map(n => Math.round(n * 1000) / 1000) as Owned['at']; if (faults.length && this.dialog.open && was !== faults.length) this.draw(); const text = faults.length || dents(k.kept) ? await pack(k.kept) : undefined; if (this.live === k.kept) { car.kept = text; this.store(); }
  }
  private async sync() { const k = await this.h.ask(); if (k) await this.told(k); }
  private pump(s: Snapshot, fuel: number) {
    const own = s.fuel?.[0], on = !!own?.on; if (on && this.tank >= 0 && fuel > this.tank && !this.now?.loan) { const add = fuel - this.tank, cost = add * (tankOf(this.car!.vehicle)?.electric ? 0.45 : 1.85); this.filled += add; this.bought += cost; } this.tank = fuel; if (!on && this.bought) this.settleFuel(); if (on) document.body.dataset.fillCost = money(this.bought);
  }
  private settleFuel() { if (!this.c || this.bought < 0.5) return; const e = tankOf(this.car!.vehicle)?.electric; K.book(this.c, `${Math.round(this.filled)} ${e ? 'kWh' : 'L'} for ${this.car!.name}`, -Math.round(this.bought)); this.h.note(`Paid ${money(this.bought)} for ${Math.round(this.filled)} ${e ? 'kWh' : 'L'}.`); this.bought = this.filled = 0; this.store(); }
  private fined(level: number) { const c = this.c!; if (['escape', 'heist'].includes(this.now?.q.kind ?? '')) return; const n = 200 + 150 * Math.max(1, level); K.book(c, 'Fine', -n); c.points = Math.max(0, c.points - 2); this.h.note(`The police fine you ${money(n)}.`); this.store(); }
  private counted = '';
  /** The button to the work: how much of it can be taken now. */
  private count() {
    const w = this.now, key = `${w ? 'c' : this.listed.key}${this.car?.vehicle}`; if (key === this.counted) return; this.counted = key;
    say('workName', w ? 'Your contract' : 'Jobs and contracts'); say('workCount', w ? '' : String(this.offers().filter(q => !barred(this.c!, q, this.car)).length));
  }
  private purse() {
    const c = this.c!, l = K.levelOf(c.points), [from, name] = K.LEVELS[l - 1], to = K.LEVELS[l]?.[0] ?? from, text = [money(c.money - this.bought), name, `Day ${c.day}, ${K.hour(c)}`].join('|'); this.count(); $('workOpen').hidden = $('purse').hidden = this.dialog.open || document.body.classList.contains('replaying'); if (text === this.key) return; this.key = text; say('purseMoney', money(c.money - this.bought)); $('purseMoney').classList.toggle('minus', c.money - this.bought < 0);
    say('purseLevel', `${l} ${name}`); say('purseDay', `Day ${c.day}, ${K.hour(c)}`); $('purseBar').style.width = `${to > from ? Math.round((c.points - from) / (to - from) * 100) : 100}%`; document.body.dataset.career = `${Math.round(c.money)} ${c.points} ${c.day}`;
  }
  // --- Trailers ---------------------------------------------------------------------------------------------------------
  /** It has been torn off the coupling, and stays where it is. */
  private async lost() { const t = K.towed(this.c!); if (!t) return; this.asked = true; let k: Kept1 | undefined; try { k = await this.h.ask(); } finally { this.asked = false; } if (!k?.trailer) return; t.on = undefined; t.at = [k.trailer.x, k.trailer.y, k.trailer.heading, k.at.z ?? 0]; this.store(); this.h.note('Back up to the trailer to hitch it up again.'); }
  private can(kind: string) { return trailersFor(this.car!.vehicle).some(t => t.id === kind); }
  /** Hitching, unhitching and the ramps: see trailers.ts. */
  readonly rigs = new Trailers({
    all: () => this.c?.trailers ?? [], here: () => this.at, me: () => this.c!.active, vehicle: id => this.c!.cars.find(q => q.id === id)?.vehicle, name: id => `your ${this.c!.cars.find(q => q.id === id)?.name ?? 'car'}`, color: id => { const q = this.c!.cars.find(q => q.id === id); return q && (q.style.color ?? COLORS[0][1]); },
    others: () => { const c = this.c!; return c.cars.filter(q => q.id !== c.active && !c.trailers.some(t => t.load?.car === q.id || t.front?.car === q.id)).map(q => q.id); }, busy: () => this.now && this.now.phase !== 'meet' ? 'Finish the contract first.' : this.asked || this.moving || this.fitting || this.busy ? 'Not now.' : false,
    ask: async () => { const k = await this.h.ask(); if (k) await this.told(k); return k; }, note: t => this.h.note(t), height: () => this.h.height(), body: () => this.h.body(), choose: (title, list) => this.pick(title, list),
    go: (id, at) => { const c = this.c!; if (id !== c.active) { const old = this.car; if (old) old.at = undefined; c.active = id as number; } this.car!.at = [at.x, at.y, at.heading, at.z ?? 0]; this.key = ''; this.store(); void this.drive(at); },
  });
  private hitch(t: K.OwnTrailer) { return this.rigs.hitch(t); }
  private unhitch() { return this.rigs.couple(); }
  /** Those that are owned, on the page with the cars. */
  private trailers(c: Career, at: boolean, busy: string | false): Bit[] {
    if (!c.trailers.length) return [el('h2', 'Trailers'), el('p', `You have none. ${NEW_CARS} sells them, and some work needs one.`)]; const on = K.towed(c);
    return [el('h2', 'Trailers'), el('ul.list', ...c.trailers.map(t => { const s = TRAILERS[t.kind], far1 = t.at && Math.hypot(t.at[0] - this.at.x, t.at[1] - this.at.y), li = el('li.card', el('div', el('b', s.name), el('p', t.on ? `Behind your car${t.load ? ', with a car on it' : ''}` : t.at && t.load ? `Stands ${far(far1!)} away, with a car on it` : t.at ? `Stands ${far(far1!)} away` : 'In your garage')), el('div.deal',
      t.on && t.load && typeof t.load.car === 'number' && this.press('Unload into the garage', () => { t.load = undefined; this.store(); this.dialog.close(); void this.sync().then(() => this.drive(this.place())); }, undefined, !at && `Only at ${GARAGE}` || busy), t.on ? this.press('Unhitch', () => { this.dialog.close(); void this.unhitch(); }, undefined, busy) : t.at ? this.press('Show me the way', () => this.go(s.name, t.at![0], t.at![1])) : this.press('Hitch up', () => { this.dialog.close(); void this.hitch(t); }, undefined, !at && `Only at ${GARAGE}` || busy || !!on && 'Another one hangs on your car' || !this.can(t.kind) && 'Your car cannot pull it'),
      !t.on && t.at && this.press('Fetch it', () => { K.book(c, `${s.name} brought to the garage`, -60); t.at = undefined; this.store(); this.dialog.close(); void this.sync().then(() => { const a = this.car!.at; void this.drive(a && { x: a[0], y: a[1], heading: a[2], z: a[3] }); }); }, `${money(60)}, to your garage`, busy))); li.dataset.trailer = t.kind; return li; }))];
  }
  private async buyTrailer(kind: string) {
    const c = this.c!, t = K.buyTrailer(c, kind); if (typeof t === 'string') return void say('careerSays', t); this.key = ''; this.spots = undefined; const s = TRAILERS[kind].name.toLowerCase(); if (!this.now && !K.towed(c) && this.can(kind)) { this.dialog.close(); await this.hitch(t); this.h.note(`The ${s} is yours, and hangs on your car.`); } else { this.store(); this.draw(); say('careerSays', `The ${s} is yours. It is in your garage.`); }
  }
  private close(name: string, reach = REACH) { const p = this.places.find(q => q.name === name); return !!p && Math.hypot(p.x - this.at.x, p.y - this.at.y) < reach; }
  /** The question that is asked where the car stands. */
  private near() {
    let title = '', text = '', go = '', here = ''; const w = this.now, still = this.at.v < 2.5 && !this.busy;
    if (still && w?.phase === 'meet' && Math.hypot(w.q.at.x - this.at.x, w.q.at.y - this.at.y) < REACH) { here = 'meet'; title = w.q.at.name; text = w.q.title.replace('CAR', w.q.loan ? vehicleOf(w.q.loan).name : 'Car'); go = w.q.trailer ? K.towed(this.c!)?.kind !== w.q.trailer || K.towed(this.c!)!.load ? '' : w.q.cargo ? 'Load the car' : 'Load up and go' : w.q.race ? (w.q.race.drag ? 'To the start line' : 'To the starting grid') : 'Take the vehicle'; if (!go) { const near = this.rigs.prompt(); if (near?.ready || near?.first) here = ''; else text = K.towed(this.c!)?.load ? 'Unload your own car first: U lets the ramps down' : `Come with your ${TRAILERS[w.q.trailer!].name.toLowerCase()} behind the car`; } }
    else if (still && w?.phase === 'load') { const o = this.h.onto(w.rig!); here = o.on ? 'strap' : 'load'; title = this.title(w.q); text = o.says; go = o.on ? 'Strap it down' : ''; }
    else if (still && !w) {
      const n = this.offers().filter(q => q.giver !== GARAGE && Math.hypot(q.at.x - this.at.x, q.at.y - this.at.y) < REACH && !barred(this.c!, q, this.car)).length;
      if (this.close(GARAGE)) { here = 'garage'; title = GARAGE; text = 'Your garage: tuning, repairs, your other cars'; go = 'Tune your car'; } else if (this.close(NEW_CARS)) { here = 'new'; title = NEW_CARS; text = 'New cars, and they buy yours'; go = 'Look around'; } else if (this.close(USED_CARS)) { here = 'used'; title = USED_CARS; text = 'Used cars, and they buy yours'; go = 'Look around'; } else if (this.close(S.YARD)) { here = 'scrap'; title = 'Scrapyard'; text = 'Wrecks to buy, used parts and cheap repairs'; go = 'Look around'; }
      else if (n) { const q = this.offers().find(q => Math.hypot(q.at.x - this.at.x, q.at.y - this.at.y) < REACH && !barred(this.c!, q, this.car))!; here = `offer ${q.giver}`; title = q.giver; text = n > 1 ? `${n} contracts for you here` : `A contract for you: ${this.title(q)}, ${money(q.pay)}`; go = 'Ask about it'; }
    }
    if (still && (!w || w.phase === 'meet')) { const p = this.rigs.prompt(); this.prompt = p; if (p && (!here || p.first || p.ready && here !== 'garage')) { here = 'trailer'; title = p.title; text = p.text; go = p.go; } }
    this.here = here; const box = $('visit'); box.hidden = !here; document.body.dataset.visit = here; if (!here) return; say('visitName', title); say('visitSays', text); say('visitGo', `${go} (X)`); $('visitGo').hidden = !go; $('visitMore').hidden = here !== 'garage';
  }
  private prompt?: Prompt; private picked?: (c: Id | undefined) => void;
  /** Which of several cars. */
  private pick(title: string, list: { car: Id; name: string }[]): Promise<Id | undefined> { return pickRide(title, list, f => { this.picked = f; }); }
  /** Whether the car hangs on its trailer, for the buttons. */
  get hooked(): boolean { return !!this.on && !this.torn && !!K.towed(this.c!) && (!this.now || this.now.phase === 'meet'); }
  /** X, or the button. Says whether there was something. */
  visit(): boolean {
    const h = this.here; if (!this.on || !h || $('visit').hidden) return false; if ($('visitGo').hidden) return true; if (h === 'meet') { void this.set(); return true; } if (h === 'strap') { void this.strap(); return true; } if (h === 'trailer') { this.prompt?.act?.(); return true; } if (h === 'garage') { this.tune(); return true; } this.chosen = undefined; if (h === 'new' || h === 'used') this.tab = 'shop'; else if (h === 'scrap') this.tab = 'scrap'; else this.tab = 'work'; this.open(); return true;
  }

  /** Tuning is done in the garage: there it opens, from anywhere else this shows the way. `engine`: into the engine workshop. */
  tune(engine = false) {
    const car = this.car; if (!this.on || !car) return; if (this.dialog.open) this.dialog.close(); if (this.now) return this.h.note('Finish the contract first, then drive to the garage.');
    if (!this.close(GARAGE)) { const g = this.places.find(p => p.name === GARAGE); if (!g) return; this.h.way(g.x, g.y, GARAGE); return this.h.note(`Tuning is done in your garage. The way to ${GARAGE} is marked: ${far(Math.hypot(g.x - this.at.x, g.y - this.at.y))}.`); }
    if (this.at.v > 2.5) return this.h.note('Stop in front of the garage first.'); if (K.repairCost(car).full > 300) { this.chosen = undefined; this.open('cars'); return say('careerSays', 'Repair it first. After that you can tune it.'); }
    this.shopParts(); if (engine) this.h.workshop();
  }

  // --- Contracts --------------------------------------------------------------------------------------------------------
  title(q: Contract) { return q.title.replace('CAR', q.loan ? vehicleOf(q.loan).name : 'Car'); }
  async take(q: Contract) {
    const c = this.c!; if (this.now) return this.h.note('Finish the contract you have first, or give it up.'); if (barred(c, q, this.car)) return; if (q.loan && q.loan === this.car?.vehicle && (q.kind === 'cargo' || q.kind === 'tow' || q.kind === 'bus' || q.kind === 'fire')) q = { ...q, loan: undefined, pay: Math.round(q.pay * 1.25 / 10) * 10 }; // with one's own
    if (this.dialog.open) this.dialog.close(); if (q.loan || q.race || q.trailer) { this.now = { q, phase: 'meet' }; this.h.way(q.at.x, q.at.y, q.at.name); this.h.note(`Drive to ${q.at.name}.`); return; }
    this.now = { q, phase: 'work' }; this.h.noWay(); this.h.hire(this.work);
  }
  /** At the meeting point: into the customer's vehicle, or onto the grid. */
  private colorOf(q: Contract) { const own = this.car?.style.color ?? COLORS[0][1], k = q.seed % COLORS.length; return COLORS[COLORS[k][1] === own ? (k + 1) % COLORS.length : k][1]; } // not that of the player's own car
  private async set() {
    const w = this.now; if (!w || w.phase !== 'meet' || this.asked) return; this.asked = true; try { await this.sync(); } finally { this.asked = false; } if (this.now !== w) return; const { q } = w; this.h.noWay(); this.raced = false;
    if (q.race) { const car = this.car!; w.phase = 'work'; return void this.drive(undefined, raceOf(q, { vehicle: car.vehicle, more: car.tuning.more })); }
    if (q.trailer) {
      if (K.towed(this.c!)?.kind !== q.trailer || K.towed(this.c!)?.load) { this.h.way(q.at.x, q.at.y, q.at.name); return; } if (!q.cargo) { w.phase = 'work'; this.key = ''; return this.h.hire(this.work); }
      this.stop = this.spot(q.at.name); w.rig = this.h.rig(this.car!.vehicle, this.stop); w.loan = { vehicle: q.cargo }; w.phase = 'load'; return void this.drive(w.rig.start);
    }
    w.loan = { vehicle: q.loan! }; w.phase = 'work'; const a = this.at; void this.drive(this.h.road(a.x + 14 * Math.cos(a.heading), a.y + 14 * Math.sin(a.heading), a.heading, a.z));
  }
  /** The customer's car stands on the trailer: from now on it rides along. */
  private async strap() {
    const w = this.now; if (!w?.rig || w.phase !== 'load' || this.asked || !this.h.onto(w.rig).on) return; this.asked = true; try { await this.sync(); } finally { this.asked = false; } if (this.now !== w || !w.rig || !w.loan || !this.h.onto(w.rig).on) return;
    w.rider = this.h.rider(w.rig, this.colorOf(w.q)); w.cargo = { vehicle: w.loan.vehicle, kept: w.loan.kept }; const at = this.stop!; w.loan = undefined; w.rig = undefined; w.phase = 'work'; this.key = ''; this.car!.at = [at.x, at.y, at.heading, at.z ?? 0]; this.h.note('It is strapped down. Drive carefully.'); void this.drive(at);
  }
  private async finish(n: number, job?: JobState, race?: RaceState) {
    const w = this.now, c = this.c; if (!w || !c) return; await this.sync(); if (this.now !== w) return; const { q } = w, car = this.car!, l = w.loan, on = l ?? w.cargo, harm = on?.kept ? K.total(K.repairs(on.vehicle, faultsHere(on.vehicle, on.kept))) : 0, loss = w.cargo ? Math.max(0, harm - 450) : harm; /* what the ramps scratch is nobody's fault */
    const b = settle(q, n, K.conditionOf(car.vehicle, car.faults), loss, race && !race.busted ? race.place : undefined), was = K.levelOf(c.points); c.points = Math.max(0, c.points + b.points); K.book(c, this.title(q), b.pay); c.taken = [...c.taken.filter(t => t.startsWith(`${c.day}-`)), q.id]; const d = c.done[q.kind] ??= { n: 0, stars: 0 }; d.n++; d.stars += b.stars; if (!l) { car.earned += b.pay; if (q.race && race?.place === 1) car.log.unshift({ day: c.day, what: `Won: ${this.title(q)}`, money: b.pay }); } car.log.length = Math.min(60, car.log.length); this.spots = undefined; const gift = race && !race.busted ? this.keys(q, race.place) : [], team = race ? this.dealt(q, race.busted ? (q.race?.rivals ?? 5) + 1 : race.place) : [], level = K.levelOf(c.points); this.store();
    say('billTitle', race ? race.busted ? 'Stopped by the police' : race.place === 1 ? 'You won!' : q.race?.drag ? `${q.race.drag.name} was faster` : `You finished ${['', '1st', '2nd', '3rd'][race.place] ?? `${race.place}th`}` : job?.news?.title ?? 'Done'); const row = (a: string, m: number, k = '') => el(`tr${k}`, el('td', a), el('td', money(m)));
    $('billBody').replaceChildren(el('p.stars', race ? '' : stars(b.stars)), el('p', race ? this.title(q) : job?.news?.text ?? ''), el('table', el('tbody', ...b.lines.map(([a, m]) => row(a, m)), row('You get', b.pay, '.sum'))), el('p', `Reputation ${b.points < 0 ? '−' : '+'}${Math.abs(b.points)}. You have ${money(c.money)}.`), ...gift, ...team, ...(level > was ? [el('p.up', `New level: ${level}, ${K.LEVELS[level - 1][1]}. Better contracts are open to you now.`)] : [])); document.body.dataset.bill = `${q.kind} ${b.stars} ${b.pay} ${b.points}`;
    const back = !!l || !!race || !!w.cargo; this.after = () => { if (this.now === w) this.now = undefined; this.key = ''; if (!this.on) return; if (back) { if (race || w.cargo) { const a = this.at; void this.drive(this.h.road(a.x, a.y, a.heading, a.z)); } else void this.drive(); } else this.h.hire(); }; if (this.dialog.open) this.dialog.close(); if (!this.bill.open) this.bill.showModal(); this.h.opened(); $('billClose').focus();
  }
  // --- A racing contract: several races for one team ---------------------------------------------------------------------
  private sign(q: Contract) {
    const c = this.c!, d = q.deal!; if (c.deal) return say('careerSays', `You already drive for ${c.deal.team}. Finish those races first.`); if (barred(c, q, this.car)) return;
    c.deal = { ...d, left: d.of, level: q.level, seed: q.seed % 1e9, places: [] }; c.taken.push(q.id); this.spots = undefined; this.store(); this.draw(); this.dialog.scrollTop = 0; say('careerSays', `Signed. ${d.team} expects you at the first race.`);
  }
  private unsign() { const c = this.c!, team = c.deal?.team; if (!team || this.now?.q.team) return; c.deal = undefined; c.points = Math.max(0, c.points - 8); this.spots = undefined; this.store(); this.draw(); say('careerSays', `You left ${team}. That costs 8 points of reputation.`); }
  /** One of its races is over. What the bill says about it. */
  private dealt(q: Contract, place: number): HTMLElement[] {
    const c = this.c!, d = c.deal; if (!d || !q.team) return []; d.left--; d.places.push(place); if (d.left > 0) return [el('p', `${d.left === 1 ? 'One more race' : `${d.left} more races`} for ${d.team}. The next one is in Jobs and contracts.`)];
    const mean = d.places.reduce((a, b) => a + b, 0) / d.places.length, good = mean <= 3.01; if (good) { K.book(c, `Bonus from ${d.team}`, d.bonus); c.points += 12; } c.deal = undefined;
    return [el('p.up', good ? `Racing contract fulfilled, place ${mean.toFixed(1)} on average. Bonus: ${money(d.bonus)}` : `The racing contract is over. ${d.team} wanted third place on average for the bonus, and you had ${mean.toFixed(1)}`)];
  }
  /** After a drag race: some of the losers hand over their car. */
  private keys(q: Contract, place: number): HTMLElement[] {
    if (q.foe) return this.rival(q.foe, q.race!.drag!, place); const c = this.c!, r = q.race?.drag; if (!r || place !== 1) return []; const value = K.PRICES[r.vehicle] * K.ageing(r.km), chance = value < 10000 ? 0.42 : value < 25000 ? 0.32 : value < 60000 ? 0.22 : 0.12;
    if (r.keys >= chance) return [el('p', r.keys < chance + 0.25 ? `${r.name} shakes your hand, but keeps the car this time.` : `${r.name} drives off without a word.`)];
    return this.hand(r, `Won from ${r.name} on the drag strip`);
  }
  /** A race against one of the rivals is over: the third victory brings the car. */
  private rival(id: string, r: DragRival, place: number): HTMLElement[] {
    const c = this.c!, n = ((c.foes ??= {})[id] ??= { won: 0, lost: 0 }); if (place !== 1) { n.lost++; return [el('p', `${r.name} waits for your next try. You have won ${n.won} of ${WINS}.`)]; }
    n.won = Math.min(WINS, n.won + 1); if (n.won < WINS) return [el('p.up', n.won === 1 ? `One victory. Two more, and the car of ${r.name} is yours. Next time it will be tuned better.` : `Two victories! ${r.name} puts everything into the last race, and the car is at stake.`)]; c.points += 15; return this.hand(r, `Won from ${r.name}, who lost three times`);
  }
  /** Somebody else's car becomes the player's. */
  private hand(r: DragRival, how: string): HTMLElement[] {
    const c = this.c!, name = lower(r.vehicle), style = styled(r.vehicle, { color: COATS[r.coat] }), upkeep = { tires: 0.2 + 0.4 * r.luck, oil: 0.15 + 0.4 * r.luck, pads: 0.1 + 0.4 * r.luck }, tuning: Tuning = Object.keys(r.more).length ? { more: r.more } : {};
    if (c.cars.length >= c.slots) { const sum = Math.round(K.worth({ vehicle: r.vehicle, km: r.km, upkeep, faults: [], tuning, style }) * 0.06) * 10; K.book(c, `Won the ${name} of ${r.name}, sold`, sum); return [el('p.up', `${r.name} hands you the keys of the ${name}! Your garage is full, so you sell it on the spot for ${money(sum)}.`)]; }
    K.own1(c, r.vehicle, { tuning, style, km: r.km, upkeep, former: 1 + Math.floor(3 * r.luck), fitted: r.more.engine ? [`engine:${r.more.engine}`] : [] }).log.push({ day: c.day, what: how }); return [el('p.up', `${r.name} hands you the keys: the ${r.how} ${name} with ${r.hp} hp is yours! It stands in your garage.`)];
  }
  private haulCost(p: { x: number; y: number }) { return 40 + Math.round(Math.hypot(p.x - this.at.x, p.y - this.at.y) / 1000 * 16); }
  /** A transporter brings the car to where the contract begins. */
  private async haul() {
    const w = this.now, c = this.c; if (!w || !c || w.phase !== 'meet' || this.asked) return; const to = w.q.at, cost = this.haulCost(to); if (!K.affords(c, cost, true)) return this.h.note('You cannot pay the car transporter.'); await this.sync(); if (this.now !== w) return;
    K.book(c, `Car transporter to ${to.name}`, -cost); if (this.dialog.open) this.dialog.close(); this.store(); void this.drive(this.spot(to.name)); this.h.way(to.x, to.y, to.name);
  }
  private after?: () => void;
  private moving = false; // the car is about to be set down somewhere else: what is still told about the old place does not count
  giveUp() { const w = this.now, c = this.c; if (!w || !c || w.phase === 'bill') return; c.points = Math.max(0, c.points - (w.phase === 'meet' ? 1 : 3)); c.taken.push(w.q.id); this.spots = undefined; if (w.q.team) this.dealt(w.q, (w.q.race?.rivals ?? 5) + 1); const back = !!w.loan || !!w.cargo || w.phase === 'work' && !!w.q.race; this.now = undefined; this.key = ''; this.h.noWay(); this.h.hire(); this.h.note('You gave the contract up. That costs a little reputation.'); this.store(); if (back) void this.drive(); }

  // --- Stuck, broken or empty -------------------------------------------------------------------------------------------
  /** Instead of the repair of free drive. */
  async stuck() {
    const c = this.c; if (!this.on || !c || this.busy || this.asked) return; this.asked = true; try { await this.sync(); } finally { this.asked = false; } const car = this.car!, g = this.places.find(p => p.name === GARAGE), tow = TOW.fee + Math.round((g ? Math.hypot(g.x - this.at.x, g.y - this.at.y) : 0) / 1000 * TOW.km), racing = !!this.now?.q.race && this.now.phase !== 'meet', loan = !!this.now?.loan, dry = (this.left ?? 9) < 1, volts = !!tankOf(car.vehicle)?.electric;
    say('billTitle', 'What now?'); document.body.dataset.bill = 'stuck'; const pay = (what: string, n: number) => { if (n) K.book(c, what, -n); this.store(); }, away = (f: () => void) => { this.after = f; this.bill.close(); };
    $('billBody').replaceChildren(el('p', racing || loan ? 'The damage stays as it is.' : car.faults.length ? `${K.inWords(K.conditionOf(car.vehicle, car.faults))}: ${car.faults.slice(0, 3).map(f => f.what.toLowerCase()).join(', ')}${car.faults.length > 3 ? ` and ${car.faults.length - 3} more` : ''}. Only the garage repairs it.` : 'Your car is fine.'), el('div.set.one',
      this.press(racing ? 'Back onto the course' : 'Back onto the road', () => away(() => { pay('Lifted back onto the road', racing ? 0 : LIFT); const a = this.at; if (racing) this.h.used(0); else void this.again(a); }), racing ? 'It costs only time' : `${money(LIFT)}. A crane sets it on the nearest road, on its wheels, as damaged as it is`),
      dry && !loan && this.press(volts ? 'An emergency charge' : 'A can of fuel', () => away(() => { pay(volts ? 'Emergency charge' : 'A can of fuel', CAN); car.fuel = 12; void this.again(this.at); }), `${money(CAN)} for 12 ${volts ? 'kWh' : 'L'}, brought to you`),
      !loan && !racing && this.press('Tow it to the garage', () => away(() => { if (this.now) this.giveUp(); pay('Towed to the garage', tow); car.at = undefined; void this.drive(); }), `${money(tow)}${this.now ? '. The contract is lost' : ''}`),
      this.now && this.press('Give the contract up', () => away(() => this.giveUp()), 'It costs a little reputation'))); this.bill.showModal(); this.h.opened();
  }
  private async again(a: { x: number; y: number; heading: number; z: number }) { const w = this.now; if (w?.phase === 'load' && w.rig) return this.drive(w.rig.start); const l = w?.loan, at = this.h.road(a.x, a.y, a.heading, a.z); if (l) l.fuel = (l.fuel ?? 0) < 1 ? 20 : l.fuel; await this.drive(at); }

  // --- The window -------------------------------------------------------------------------------------------------------
  open(tab?: string) { if (!this.on || !this.c || this.bill.open) return; if (tab) this.tab = tab; void this.sync().then(() => { if (this.dialog.open) this.draw(); }); this.dialog.dataset.page = 'main'; say('careerSays', ''); this.draw(); this.show(); }
  private show() { if (!this.dialog.open) { this.dialog.showModal(); this.h.opened(); } this.dialog.scrollTop = 0; }
  private draw() {
    const c = this.c; if (!c || this.dialog.dataset.page !== 'main') return; for (const b of $('careerTabs').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === this.tab)); const l = K.levelOf(c.points); say('careerTitle', c.name || 'Career'); say('careerSum', `${money(c.money)}   Level ${l}, ${K.LEVELS[l - 1][1]}   Day ${c.day}, ${K.hour(c)}`); 
    $('careerBody').replaceChildren(...({ home: () => this.home(c), work: () => this.board(c), cars: () => this.cars(c), shop: () => this.shop(c), scrap: () => this.scrap(c), bank: () => this.bank(c) }[this.tab] ?? (() => this.home(c)))());
  }
  private go(name: string, x?: number, y?: number) { const p = x === undefined ? this.places.find(q => q.name === name) : { x, y: y! }; if (!p) return; if (this.now?.phase === 'work') return this.h.note('Finish the contract first.'); this.h.way(p.x, p.y, name); this.dialog.close(); }
  private lead(name: string) { return this.press(`Show me the way to ${name}`, () => this.go(name)); }
  private home(c: Career): Node[] {
    const l = K.levelOf(c.points), [from] = K.LEVELS[l - 1], next = K.LEVELS[l], car = this.car!, w = this.now, bar = el('i'); bar.style.width = `${next ? Math.round((c.points - from) / (next[0] - from) * 100) : 100}%`; const done = Object.values(c.done).reduce((a, d) => a + d.n, 0), sum = Object.values(c.done).reduce((a, d) => a + d.stars, 0), wear = Object.entries(car.upkeep).filter(([, v]) => v > 0.75).map(([k]) => K.UPKEEP.find(u => u.id === k)!.name.toLowerCase()), hints: string[] = [];
    if (K.conditionOf(car.vehicle, car.faults) < 0.75) hints.push('Your car is damaged: customers pay less for that. The garage repairs it.'); if (wear.length) hints.push(`Worn out: ${wear.join(', ')}. The garage puts that right.`); if (c.money < 0) hints.push(`You owe the bank ${money(-c.money)}. It lends you up to ${money(K.creditOf(c))}.`); if (!hints.length && !w) hints.push(c.points < 30 ? 'Start with something small: a taxi ride, a delivery or a parcel. They are all under Jobs and contracts.' : 'Harder contracts pay more. Look at what is open to you.');
    return [w ? this.under(w) : el('p.hint', ...hints.flatMap((t, i) => (i ? [el('br'), t] : [t]))), w && hints.length > 0 && el('p.hint', hints[0]),
      el('h2', 'Reputation'), el('p', `Level ${l}, ${K.LEVELS[l - 1][1]}. ${next ? `${next[0] - c.points} points to “${next[1]}”` : 'You are at the top'}`), el('div.meter', bar), el('dl.facts', ...([['Contracts done', String(done)], ['Average', done ? `${(sum / done).toFixed(1)} ★` : '–'], ['Driven', kms(c.driven)], ['Cars', `${c.cars.length} of ${c.slots}`], ...(c.flips ? [['Cars sold privately', `${c.flips.n}, ${c.flips.won < 0 ? 'loss' : 'profit'} ${money(Math.abs(c.flips.won))}`]] : []), ['Worth in all', money(c.money + c.cars.reduce((a, q) => a + K.worth(q), 0))]] as [string, string][]).map(([a, b]) => el('div', el('dt', a), el('dd', b)))),
      el('h2', 'Rivals'), el('p', `Beat one of them ${WINS} times, and the car is yours. They are under Jobs and contracts, Racing.`), el('ul.list', ...FOES.map(f => { const n = wonOver(c, f), k = c.foes?.[f.id], li = el('li.card.car', SIGHT(f.vehicle, COATS[f.coat]), el('div', el('b', f.name), el('p', f.level > l && !n ? `${f.says}. Takes you seriously from level ${f.level}` : `${f.says}. ${vehicleOf(f.vehicle).name}${n === WINS ? ', now yours' : k ? `, ${n} of ${WINS} won, ${k.lost} lost` : ''}`)), el('div.deal', el('b', '●'.repeat(n) + '○'.repeat(WINS - n)))); li.dataset.foe = f.id; return li; })),
      el('h2', 'You drive'), this.carCard(car, false), el('div.row', this.press('Jobs and contracts', () => { this.tab = 'work'; this.draw(); }), !this.close(GARAGE) && this.lead(GARAGE)), this.foot()].filter((x): x is HTMLElement => !!x);
  }
  private foot() { return el('p.foot', this.press('Leave the career', () => { this.dialog.close(); this.h.used(-1); }, 'It is saved'), this.press('Saves and restart', () => this.saves(), 'Load another career, begin a new one, or start this one over')); }
  /** The contract in hand. */
  private under(w: Now) {
    const to = w.q.at, meet = w.phase === 'meet'; return el('section.card.now', el('b', this.title(w.q)), el('p', `${money(w.q.pay)}, from ${w.q.giver}. ${meet ? `Drive to ${to.name}, ${far(Math.hypot(to.x - this.at.x, to.y - this.at.y))} away.` : 'You are working on it.'}`),
      el('div.row', meet && this.press('Show me the way', () => { this.h.way(to.x, to.y, to.name); this.dialog.close(); }), meet && !this.close(to.name) && this.press(`Take me there, ${money(this.haulCost(to))}`, () => void this.haul(), 'A transporter carries you and your car'), this.press('Give it up', () => { this.dialog.close(); this.giveUp(); })));
  }
  /** How much contracts pay, from the usual to ten times as much. */
  private rate(c: Career) {
    const s = el('select') as HTMLSelectElement, l = el('label.rate', 'Contracts pay ') as HTMLLabelElement; for (let n = 1; n <= K.MOST_RATE; n++) s.append(new Option(n === 1 ? '1× (normal)' : `${n}×`, String(n))); s.value = String(c.rate ?? 1); s.id = 'payRate';
    s.onchange = () => { const n = Number(s.value); if (n > 1) c.rate = n; else delete c.rate; this.spots = undefined; this.key = ''; this.store(); this.draw(); say('careerSays', `Contracts pay ${n === 1 ? 'the normal money' : `${n} times the normal money`} from now on.${this.now ? ' The one you are working on stays as agreed.' : c.deal ? ` Start money and bonus from ${c.deal.team} stay as signed.` : ''}`); $('payRate').focus(); }; l.append(s); return l;
  }
  private sort = 'all'; private area = 'all';
  private chips(list: [string, string, unknown?][], now: string, set: (id: string) => void, count: (id: string) => number) {
    const box = el('div.pick.chips', ...list.map(([id, name]) => { const b = this.press(name, () => { set(id); this.draw(); }); b.append(el('em', String(count(id)))); b.setAttribute('aria-pressed', String(id === now)); b.dataset.v = id; return b; })); box.setAttribute('role', 'group'); return box;
  }
  private board(c: Career): Node[] {
    const all = this.offers(), kindsOf = (id: string) => SORTS.find(s => s[0] === id)?.[2], fits = (q: Contract, sort = this.sort, area = this.area) => (!kindsOf(sort) || kindsOf(sort)!.includes(q.kind)) && (area === 'all' || areaOf(q.at) === area);
    const list = all.filter(q => fits(q)).sort((a, b) => +!!barred(c, a, this.car) - +!!barred(c, b, this.car) || +!!b.team - +!!a.team || a.level - b.level || a.pay - b.pay), here = (q: Contract) => Math.hypot(q.at.x - this.at.x, q.at.y - this.at.y), l = K.levelOf(c.points), ripe = list.filter(q => q.level <= l), later = list.filter(q => q.level > l).slice(0, 12), deal = c.deal;
    const about = (q: Contract) => {
      const k = kindOf(q.kind), away = `${areaOf(q.at)}, ${far(here(q))} away`, r = q.race?.drag;
      if (r) return `${r.how[0].toUpperCase()}${r.how.slice(1)} ${lower(r.vehicle)}, ${r.hp} hp. You have ${K.hpOf(this.car!)} hp. ${away}. Win, and you may get the car`;
      if (q.deal) return `${money(q.deal.start)} for every start, prize money on top, and ${money(q.deal.bonus)} at the end if you are third or better on average`;
      return [q.race ? `${k.name} at ${q.giver}` : `${k.name} for ${q.giver}`, q.far > 0 && `about ${far(q.far)}`, q.loan && q.kind !== 'transfer' && `with their ${vehicleOf(q.loan).name.toLowerCase()}`, q.kind === 'shift' && 'damage costs you nothing, an undamaged patrol car pays 25% more', away].filter(Boolean).join(', ');
    };
    const card = (q: Contract) => {
      const k = kindOf(q.kind), no = barred(c, q, this.car) || q.deal && deal && `You drive for ${deal.team}`, icon = el('i.sign', k.icon); icon.style.background = k.color;
      const li = el(`li.card${no ? '.off' : ''}`, icon, el('div', el('b', this.title(q)), el('p', about(q))), el('div.deal', el('b', money(q.pay)), el('small', `Level ${q.level}`), no ? el('small', no) : q.deal ? this.press('Sign', () => this.sign(q)) : this.now ? '' : this.press('Take it', () => void this.take(q)))); li.dataset.kind = q.kind; li.dataset.id = q.id; return li;
    };
    const signed = deal && el('section.card.now.team', el('b', `Racing contract: ${deal.team}`), el('p', `${deal.of - deal.left} of ${deal.of} races driven${deal.places.length ? `, places ${deal.places.join(', ')}` : ''}. ${money(deal.start)} for every start, ${money(deal.bonus)} at the end if you are third or better on average. The next race is on top of the list.`), !this.now?.q.team && el('div.row', this.press('Leave the team', () => this.unsign(), 'Costs 8 points of reputation')));
    return [this.now ? this.under(this.now) : el('p.hint', 'Four stars bring the agreed pay, five a tip. New work comes every day. For a race, or where you drive a vehicle of the customer, you go there first.'), this.rate(c), signed,
      this.chips(SORTS, this.sort, id => { this.sort = id; }, id => all.filter(q => fits(q, id)).length), this.chips(AREAS, this.area, id => { this.area = id; }, id => all.filter(q => fits(q, undefined, id)).length),
      !list.length && el('p', 'Nothing here today. New work comes every day.'), el('ul.list', ...ripe.map(card)), later.length > 0 && el('h2', 'With a better reputation'), el('ul.list', ...later.map(card))].filter((x): x is HTMLElement => !!x);
  }
  /** One of the player's cars. `all`: with everything that can be done with it. */
  private carCard(q: Owned, all = true) {
    const c = this.c!, k = K.conditionOf(q.vehicle, q.faults), mine = q.id === c.active, bar = (v: number, what: string, text: string) => { const i = el('i'); i.style.width = `${Math.round(v * 100)}%`; if (v < 0.3) i.className = 'bad'; return el('div.gauge', el('span', what), el('div.meter', i), el('span', text)); };
    const pic = SIGHT(q.vehicle, q.style.color); const card = el(`section.card.car${mine ? '.mine' : ''}`, pic, el('div', el('b', q.name), el('p', `${kms(q.km)}, ${K.hpOf(q)} hp, worth ${money(K.worth(q))}${mine ? '' : q.at ? c.trailers.some(t => t.load?.car === q.id) ? '. On your trailer' : '. Parked outside' : c.trailers.some(t => t.load?.car === q.id) ? '. On your trailer' : '. In the garage'}${q.advert ? `. For sale, ${money(q.advert.ask)}` : ''}`), bar(k, 'Condition', K.inWords(k)), ...K.UPKEEP.map(u => bar(1 - q.upkeep[u.id], u.name, q.upkeep[u.id] > 0.9 ? 'Worn out' : `${Math.round((1 - q.upkeep[u.id]) * 100)}%`)))); card.dataset.car = q.vehicle; if (!all) return card; return card;
  }
  private cars(c: Career): Node[] {
    const at = this.close(GARAGE), q = c.cars.find(o => o.id === this.chosen) ?? this.car!, mine = q.id === c.active, need = !at && `Only at ${GARAGE}`, r = K.repairCost(q), busy = !!this.now && 'Finish the contract first', out: Bit[] = [!at && el('div.hint', el('p', `Repairs, parts and changing cars: only in your garage, ${GARAGE}.`), this.lead(GARAGE))];
    if (c.cars.length > 1) out.push(el('div.pick', ...c.cars.map(o => { const b = this.press(o.name, () => { this.chosen = o.id; this.draw(); }, o.id === c.active ? 'You drive it' : K.inWords(K.conditionOf(o.vehicle, o.faults))); b.setAttribute('aria-pressed', String(o === q)); return b; })));
    out.push(this.carCard(q)); const act = (f: () => string | undefined) => { const says = f(); if (says) this.h.note(says); this.store(); this.key = ''; this.draw(); say('careerSays', says ?? ''); };
    if (!mine) out.push(this.press('Drive this one', () => void this.swap(q), 'The other one stays in the garage', need || busy));
    out.push(el('h2', 'Repair')); if (r.lines.length) { const poor = c.cars.length === 1 && !K.affords(c, r.pays, true); out.push(el('table', el('tbody', ...r.lines.map(l => el('tr', el('td', l.what), el('td', money(l.cost)))), r.pays < r.full && el('tr.sum', el('td', 'Insured: you pay only'), el('td', money(r.pays))))), this.press(`Repair everything for ${money(r.pays)}`, () => void this.mend(q), undefined, need || busy)); if (poor) out.push(this.press('Hand it in for another old hatchback', () => void this.wreck(q), 'The recycling yard takes the wreck. For those who cannot pay the repair', need || busy)); } else out.push(el('p', 'Nothing to repair.'));
    out.push(el('h2', 'Upkeep'), el('div.set', ...K.UPKEEP.map(u => { const cost = u.cost(q.vehicle, q.tuning.more); return this.press(`${u.name}, ${money(cost)}`, () => act(() => { const says = K.maintain(c, q, u.id); if (!says && mine) this.fresh = true; return says; }), u.does, need || q.upkeep[u.id] < 0.04 && 'As good as new'); })));
    out.push(el('h2', 'Tuning: parts, paint and engine')); if (!at) out.push(this.press('Drive to the garage for tuning', () => this.tune(), `The way to ${GARAGE} is marked on the map. Stop there, and press X`, busy));
    else out.push(el('div.set', this.press('Fit parts and paint', () => this.tune(), 'Everything the garage of the game has, with its price', busy || !mine && 'Drive it first' || r.full > 300 && 'Repair it first'), this.press('Build an engine', () => this.tune(true), 'Design one in the workshop. The bill comes with the parts', busy || !mine && 'Drive it first' || r.full > 300 && 'Repair it first')));
    const line = el('label.check') as HTMLLabelElement, tick = el('input') as HTMLInputElement; tick.type = 'checkbox'; tick.checked = q.insured; tick.onchange = () => act(() => K.insure(q, tick.checked)); line.append(tick, ` Insured: ${money(K.premium(q.vehicle))} a day. A repair then costs at most ${money(K.excess(q.vehicle))}`); out.push(el('h2', 'Insurance'), line);
    out.push(el('h2', 'History'), el('p', `${q.former ? `${q.former} owner${q.former > 1 ? 's' : ''} before you` : 'You are the first owner'}, yours since day ${q.since}. It cost ${money(q.paid)} and has earned ${money(q.earned)}.`), el('ul.log', ...q.log.slice(0, 12).map(e => el('li', `Day ${e.day}: ${e.what}`, e.money !== undefined && el('b', money(e.money))))));
    out.push(...this.advert(c, q));
    out.push(...this.trailers(c, at, busy));
    out.push(el('h2', 'Places in the garage'), el('p', `${c.cars.length} of ${c.slots} in use. The first car stands for free, every other one costs $12 a day.`), this.press(`One more place for ${money(K.SLOT_PRICE)}`, () => act(() => K.moreRoom(c)), undefined, need)); return out.filter((x): x is Node => !!x);
  }
  private fresh = false;
  private async swap(q: Owned) { const c = this.c!; await this.sync(); const old = this.car!, hung = K.towed(c); if (hung && !trailersFor(q.vehicle).some(t => t.id === hung.kind)) hung.on = undefined; old.at = undefined; c.active = q.id; q.at = undefined; this.chosen = undefined; this.store(); this.dialog.close(); void this.drive(this.spot(GARAGE)); }
  private async mend(q: Owned) { const c = this.c!, mine = q.id === c.active; if (mine) await this.sync(); const says = K.repair(c, q); if (says) return void say('careerSays', says); this.key = ''; if (mine) { this.live = undefined; const a = this.at; this.dialog.close(); this.store(); this.h.note('Repaired.'); void this.drive(this.h.road(a.x, a.y, a.heading, a.z)); } else { this.store(); this.draw(); } }
  private wreck(q: Owned) { const c = this.c!, p = Math.max(200, Math.round(K.worth(q) * 0.5)); K.book(c, `${q.name}, to the recycling yard`, p); c.cars = [{ ...q, id: c.ids++, vehicle: 'hatch', name: vehicleOf('hatch').name, tuning: {}, style: { color: '#8d9399' } as Style, km: 214000, fuel: -1, upkeep: { tires: 0.6, oil: 0.6, pads: 0.6 }, kept: undefined, faults: [], at: undefined, insured: false, fitted: [], paid: 0, earned: 0, since: c.day, former: 5, log: [{ day: c.day, what: 'From the recycling yard' }] }]; c.active = c.cars[0].id; this.live = undefined; this.store(); this.dialog.close(); void this.drive(); }

  // --- Dealers ----------------------------------------------------------------------------------------------------------
  private shop(c: Career): Node[] {
    const isNew = this.close(NEW_CARS), isUsed = this.close(USED_CARS), busy = !!this.now && 'Finish the contract first', full = c.cars.length >= c.slots && 'Your garage is full', out: Bit[] = []; if (!this.forging && c.market.some(o => o.hit && !o.faults)) void this.forge();
    const bill = (p: number) => c.money < p && `You need ${money(p - c.money)} more`, card = (vehicle: string, color: string | undefined, name: string, about: string, price: number, buy: () => void, no: string | false) => { const li = el('li.card.car', SIGHT(vehicle, color), el('div', el('b', name), el('p', about)), el('div.deal', el('b', money(price)), this.press('Buy', buy, undefined, no))); li.dataset.car = vehicle; return li; };
    out.push(el('h2', USED_CARS), el('p', 'What stands here has been driven, and some of it has been hit. The damage is real, and you get it with the car.'), !isUsed && this.lead(USED_CARS), el('ul.list', ...c.market.filter(o => !o.sold && !o.scrap).sort((a, b) => K.priced(a) - K.priced(b)).map(o => { const v = vehicleOf(o.vehicle), wait = !!o.hit && !o.faults, state = o.hit ? o.faults ? K.conditionOf(o.vehicle, o.faults) : 1 : 1; return card(o.vehicle, o.style.color, v.name, [kms(o.km), `${K.hpOf({ vehicle: o.vehicle, tuning: { more: o.more } })} hp`, o.more?.engine && 'chip-tuned', o.style.finish === 'rust' && 'rusty', wait ? 'being looked at' : K.inWords(state).toLowerCase(), o.faults?.length ? `${o.faults[0].what.toLowerCase()}${o.faults.length > 1 ? ` and ${o.faults.length - 1} more` : ''}, about ${money(K.total(K.repairs(o.vehicle, o.faults)))} to repair` : '', o.upkeep.tires > 0.7 && 'worn tires'].filter(Boolean).join(', '), K.priced(o), () => this.buy(K.buyUsed(c, o.id)), !isUsed && `Only at ${USED_CARS}` || busy || full || wait && 'They are still looking at it' || bill(K.priced(o))); })));
    out.push(el('h2', NEW_CARS), el('p', 'New, with nothing on the clock.'), !isNew && this.lead(NEW_CARS), el('ul.list', ...Object.entries(K.PRICES).map(([id, p]) => card(id, undefined, vehicleOf(id).name, `${K.hpOf({ vehicle: id })} hp. ${vehicleOf(id).about ?? ''}`, p, () => this.buy(K.buyNew(c, id)), !isNew && `Only at ${NEW_CARS}` || busy || full || bill(p)))));
    out.push(el('h2', 'Trailers'), el('p', `Some work needs one of your own. ${NEW_CARS} has them all; it hangs on your car at once if that can pull it.`), el('ul.list', ...Object.entries(K.TRAILER_PRICES).map(([id, p]) => { const t = TRAILERS[id], work = KINDS.filter(k => needs(k.id) === id).map(k => k.name).join(', '), li = el('li.card', el('div', el('b', t.name), el('p', `${t.about}. ${t.for === 'truck' ? 'Only for a truck' : 'For every car'}. Work: ${work}${c.trailers.some(q => q.kind === id) ? '. You have one' : ''}`)), el('div.deal', el('b', money(p)), this.press('Buy', () => void this.buyTrailer(id), undefined, !isNew && `Only at ${NEW_CARS}` || busy || bill(p)))); li.dataset.trailer = id; return li; })));
    if (c.trailers.length) out.push(el('h2', 'Sell a trailer'), el('ul.list', ...c.trailers.map(t => el('li.card', el('div', el('b', TRAILERS[t.kind].name)), el('div.deal', el('b', money(K.trailerWorth(t))), this.press('Sell', () => { const on = t.on, got = K.sellTrailer(c, t.id); this.key = ''; this.store(); if (on) { this.dialog.close(); void this.sync().then(() => { const a = this.car!.at; void this.drive(a && { x: a[0], y: a[1], heading: a[2], z: a[3] }); }); } else this.draw(); this.h.note(`Sold for ${money(got)}.`); }, undefined, !(isNew || isUsed) && 'Only at a dealer' || busy))))));
    out.push(el('h2', 'Sell a car'), el('p', 'Both dealers buy. They pay what it is worth now, less their share.'), el('ul.list', ...c.cars.map(q => { const li = el('li.card.car', SIGHT(q.vehicle, q.style.color), el('div', el('b', q.name), el('p', `${kms(q.km)}, ${K.inWords(K.conditionOf(q.vehicle, q.faults)).toLowerCase()}`)), el('div.deal', el('b', money(K.sale(q))), this.press('Sell', () => void this.sell(q), undefined, !(isNew || isUsed) && 'Only at a dealer' || busy || c.cars.length < 2 && 'You need at least one car'))); return li; }))); return out.filter((x): x is Node => !!x);
  }
  private buy(got: Owned | string) { if (typeof got === 'string') return void say('careerSays', got); this.key = ''; this.store(); this.draw(); say('careerSays', `The ${got.name.toLowerCase()} is yours. It is in your garage.`); }
  private async sell(q: Owned) { const c = this.c!, mine = q.id === c.active; if (mine) await this.sync(); const got = K.sell(c, q.id); if (typeof got === 'string') return void say('careerSays', got); this.key = ''; this.store(); if (mine) { this.live = undefined; this.dialog.close(); this.h.note(`Sold for ${money(got)}. You take a cab to your garage.`); void this.drive(this.spot(GARAGE)); } else { this.draw(); say('careerSays', `Sold for ${money(got)}.`); } }
  /** The cars on the market that were hit before are really hit: in a second world, while nobody drives. */
  private async forge() { const c = this.c!; this.forging = true; try { for (const o of [...c.market].sort((a, b) => (this.tab === 'scrap' ? +!!b.scrap - +!!a.scrap : +!!a.scrap - +!!b.scrap))) { if (!o.hit || o.faults || o.sold) continue; const k = await this.h.forge(o); if (!k) { o.faults = []; o.hit = undefined; } else { const kept = await pack(k); o.faults = faultsHere(o.vehicle, k); o.kept = kept; } this.store(); if (this.dialog.open && (this.tab === 'shop' || this.tab === 'scrap')) this.draw(); } this.store(); } finally { this.forging = false; } }

  // --- The scrapyard, and selling privately --------------------------------------------------------------------------------
  private scrap(c: Career): Node[] {
    const at = this.close(S.YARD), need = !at && 'Only at the scrapyard', busy = !!this.now && 'Finish the contract first', full = c.cars.length >= c.slots && 'Your garage is full', out: Bit[] = []; if (!this.forging && c.market.some(o => o.hit && !o.faults)) void this.forge();
    const bill = (p: number) => c.money < p && `You need ${money(p - c.money)} more`, g = this.places.find(p => p.name === GARAGE), y = this.places.find(p => p.name === S.YARD), hung = K.towed(c), carries = hung?.kind === 'carrier' && !hung.load, way = g && y ? Math.hypot(g.x - y.x, g.y - y.y) : 1500, done = (says: string | undefined, good: string) => { if (says) return void say('careerSays', says); this.key = ''; this.store(); this.draw(); say('careerSays', good); };
    out.push(el('h2', 'Wrecks'), el('p', 'Cars that have been crashed badly, for little money. Bring one home, repair it here with used parts, and sell it for more under My cars. Or take it apart: its parts make the next repair of the same kind of car cheaper.'), !at && this.lead(S.YARD), at && el('p.hint', carries ? 'Your car trailer is empty: what you buy goes onto it, for nothing.' : this.car?.vehicle === 'towtruck' ? 'You came with your own tow truck, so bringing it home costs nothing.' : `A tow truck brings it to your garage for ${money(S.bringCost(way))}. With an empty car trailer of your own behind the car it costs nothing.`));
    out.push(el('ul.list', ...c.market.filter(o => o.scrap && !o.sold).sort((a, b) => S.wreckPrice(a) - S.wreckPrice(b)).map(o => {
      const wait = !!o.hit && !o.faults && 'They are still looking at it', p = S.wreckPrice(o), k = o.faults ? K.conditionOf(o.vehicle, o.faults) : 1, fix = o.faults ? S.patchCost(c, o.vehicle, o.faults).pays : 0, then = K.worth({ vehicle: o.vehicle, km: o.km, upkeep: o.upkeep, faults: [], tuning: { more: o.more }, style: o.style, patched: 1 }), s = S.strippedOf({ vehicle: o.vehicle, faults: o.faults ?? [] }), onIt = carries && ON_TRAILER.includes(o.vehicle), hauls = this.car?.vehicle === 'towtruck', bring = onIt || hauls ? 0 : S.bringCost(way);
      const li = el('li.card.car', SIGHT(o.vehicle, o.style.color), el('div', el('b', vehicleOf(o.vehicle).name), el('p', wait ? `${kms(o.km)}, being looked at` : `${kms(o.km)}, ${K.inWords(k).toLowerCase()}: ${(o.faults ?? []).slice(0, 2).map(f => f.what.toLowerCase()).join(', ')}${(o.faults?.length ?? 0) > 2 ? ` and ${o.faults!.length - 2} more` : ''}. Repair here ${money(fix)}, then worth about ${money(then)}`)),
        el('div.deal', el('b', money(p)), this.press('Buy', () => { const got = S.buyWreck(c, o.id, bring); if (typeof got === 'string') return done(got, ''); if (onIt) { hung!.load = { car: got.id }; this.store(); this.dialog.close(); this.h.note(`The ${got.name.toLowerCase()} is on your trailer. Drive to your garage to unload it.`); void this.sync().then(async () => { const k = await unpack(got.kept); if (k && hung!.load?.car === got.id) { hung!.load.pos = inText(restOn(got.vehicle, undefined, k).pos); this.store(); } void this.drive(this.place()); }); return; } done(undefined, `The ${got.name.toLowerCase()} is on its way to your garage.`); }, bring ? undefined : 'onto your trailer', need || busy || full || wait || bill(p + bring)), this.press('Take apart', () => done(S.stripWreck(c, o.id), `Parts worth ${money(s.parts)} are yours, and ${money(s.metal)} for the metal.`), `parts for ${money(s.parts)}`, need || busy || wait || bill(p)))); li.dataset.wreck = o.vehicle; return li;
    })));
    out.push(el('h2', 'Repair with used parts'), el('p', `It costs ${Math.round(S.USED_PARTS * 100)}% of what your garage takes, but a car repaired like this is worth a little less. They repair the car you came with, and those in your garage.`));
    const hurt = c.cars.filter(q => q.faults.length); out.push(hurt.length ? el('ul.list', ...hurt.map(q => { const f = S.patchCost(c, q.vehicle, q.faults, q.tuning.more), li = el('li.card.car', SIGHT(q.vehicle, q.style.color), el('div', el('b', q.name), el('p', `${K.inWords(K.conditionOf(q.vehicle, q.faults))}. ${f.own ? `${money(f.full)}, less ${money(f.own)} from your own parts` : `Your garage would take ${money(K.repairCost(q).pays)}`}`)), el('div.deal', el('b', money(f.pays)), this.press('Repair', () => void this.patch(q), undefined, need || busy))); li.dataset.patch = q.vehicle; return li; })) : el('p', 'None of your cars is damaged.'));
    const own = Object.keys(c.spares); out.push(el('h2', 'Your used parts'), own.length ? el('ul.list', ...own.map(v => el('li.card', el('div', el('b', `For a ${lower(v)}`), el('p', `Worth ${money(c.spares[v])} in a repair, up to three quarters of the bill`)), el('div.deal', el('b', money(S.partsPay(c, v))), this.press('Sell', () => { const p = S.sellParts(c, v); done(undefined, `Sold for ${money(p)}.`); }, undefined, need))))) : el('p', 'None yet. You get them by taking cars apart.'));
    const spare = c.cars.filter(q => q.id !== c.active && !q.at); if (spare.length) out.push(el('h2', 'Take one of your cars apart'), el('ul.list', ...spare.map(q => { const s = S.strippedOf(q), id = `strip ${q.id}`; return el('li.card.car', SIGHT(q.vehicle, q.style.color), el('div', el('b', q.name), el('p', `${kms(q.km)}, worth ${money(K.worth(q))}. Gives parts for ${money(s.parts)} and ${money(s.metal)} in cash`)), el('div.deal', this.press(this.sure === id ? 'Press again to do it' : 'Take apart', () => { if (this.sure !== id) { this.sure = id; return this.draw(); } this.sure = ''; done(S.strip(c, q.id), 'Only parts are left of it.'); }, undefined, need || busy))); })));
    return out.filter((x): x is Node => !!x);
  }
  private place(): Place { const a = this.car!.at; return a ? { x: a[0], y: a[1], heading: a[2], z: a[3] } : this.h.road(this.at.x, this.at.y, this.at.heading, this.at.z); }
  private async patch(q: Owned) { const c = this.c!, mine = q.id === c.active; if (mine) await this.sync(); const says = S.patch(c, q); if (says) return void say('careerSays', says); this.key = ''; this.store(); if (mine) { this.live = undefined; const a = this.at; this.dialog.close(); this.h.note('Repaired with used parts.'); void this.drive(this.h.road(a.x, a.y, a.heading, a.z)); } else { this.draw(); say('careerSays', 'Repaired with used parts.'); } }
  /** An advertisement for a car, and who has called. On the page with the cars. */
  private advert(c: Career, q: Owned): Bit[] {
    const out: Bit[] = [el('h2', 'Sell it privately')], a = q.advert, w = K.worth(q), no = q.id === c.active ? 'You drive this one. Take another car first' : q.at ? 'It has to stand in your garage' : c.cars.length < 2 ? 'You need at least one car' : c.trailers.some(t => t.load?.car === q.id) ? 'Unload it from the trailer first' : '';
    if (a) { out.push(el('p', `In the paper for ${money(a.ask)}. ${a.bids.length ? 'Who has called:' : 'Nobody has called yet. Go on driving, you are told when somebody does.'}`)); if (a.bids.length) out.push(el('ul.list', ...a.bids.map(b => el('li.card', el('div', el('b', b.who), el('p', b.sum >= a.ask ? 'Pays what you ask' : 'Offers less than you ask')), el('div.deal', el('b', money(b.sum)), this.press('Accept', () => { const spent = S.spentOn(q), got = S.accept(c, q.id, b.who); if (typeof got === 'string') return void say('careerSays', got); this.key = ''; this.chosen = undefined; this.store(); this.draw(); say('careerSays', `Sold to ${b.who} for ${money(got)}. ${got >= spent ? `That is ${money(got - spent)} more than it has cost you.` : `It had cost you ${money(spent)}.`}`); }), this.press('No', () => { a.bids = a.bids.filter(o => o !== b); this.store(); this.draw(); })))))); out.push(this.press('Take the advertisement back', () => { S.advertise(c, q, undefined); this.store(); this.draw(); })); return out; }
    out.push(el('p', `More than a dealer pays (${money(K.sale(q))}), but somebody has to call first. The more you ask, the longer that takes.`)); if (no) out.push(el('p.hint', `${no}.`)); else out.push(el('div.set', ...S.ASKS.map(([id, name, by, every]) => this.press(`${name}, ${money(Math.round(w * by / 10) * 10)}`, () => { const says = S.advertise(c, q, id); this.store(); this.draw(); say('careerSays', says ?? 'The advertisement is in the paper.'); }, `A caller about every ${every < 60 ? `${Math.round(every)} minutes` : 'hour'} at the wheel`)))); return out;
  }

  // --- Parts ------------------------------------------------------------------------------------------------------------
  private shopParts() { const q = this.car!; this.fitting = structuredClone({ more: q.tuning.more ?? {}, style: q.style, front: q.tuning.front }); this.dialog.close(); document.body.classList.add('fitting'); this.h.garage(); this.parts(); }
  get fits() { return !!this.fitting; }
  /** What the changes so far cost. Called whenever something has been changed in the garage. */
  parts() { const f = this.fitting, c = this.c; if (!f || !c) return; const q = this.car!, l = K.fitting(q.vehicle, f, this.h.look(), q.fitted), t = K.total(l); say('fitSays', l.length ? `${l.length === 1 ? l[0].what : `${l.length} changes`}: ${money(t)}. You have ${money(c.money)}.` : 'Choose parts, and see here what they cost.'); $('fitSays').title = l.map(x => `${x.what} ${money(x.cost)}`).join('\n'); ($('fitBuy') as HTMLButtonElement).disabled = !l.length || c.money < t; ($('fitBack') as HTMLButtonElement).textContent = l.length ? 'Undo the changes' : 'Done'; say('fitBuy', l.length ? `Buy for ${money(t)}` : 'Buy'); document.body.dataset.fit = String(t); }
  private buyParts() { const c = this.c!, q = this.car!, says = K.fit(c, q, structuredClone(this.h.look())); if (says) return this.h.note(says); this.fitting = structuredClone({ more: q.tuning.more ?? {}, style: q.style, front: q.tuning.front }); this.key = ''; this.store(); this.parts(); this.h.note('Fitted.'); }
  private undoParts() { const f = this.fitting; if (!f) return; const l = K.fitting(this.car!.vehicle, f, this.h.look(), []).length, q = this.car!; if (l) this.h.put({ ...q.tuning, worn: K.wornOf(q) }, q.style); if (!l) this.h.shut(); else this.parts(); }
  /** The window of the garage has been closed: what was not paid for comes off again. */
  leaveParts() { const f = this.fitting; if (!f) return; const q = this.car!, l = K.fitting(q.vehicle, f, this.h.look(), []).length; this.fitting = undefined; document.body.classList.remove('fitting'); if (l) this.h.put({ ...q.tuning, worn: K.wornOf(q) }, q.style); }

  private bank(c: Career): Node[] {
    const day = c.cars.reduce((a, q) => a + (q.insured ? K.premium(q.vehicle) : 0), 0) + Math.max(0, c.cars.length - 1) * 12; return [el('dl.facts', ...([['You have', money(c.money)], ['Every day', money(-day)], ['Credit', money(K.creditOf(c))], ['Cars', money(c.cars.reduce((a, q) => a + K.worth(q), 0))]] as [string, string][]).map(([a, b]) => el('div', el('dt', a), el('dd', b)))), el('p', 'A day lasts 20 minutes at the wheel. Insurance, garage rent and interest are taken at midnight. The bank lends for repairs, fuel and fines, not for cars and parts.'),
      this.rate(c), el('h2', 'By kind of work'), el('table', el('tbody', ...KINDS.filter(k => c.done[k.id]).map(k => el('tr', el('td', k.name), el('td', `${c.done[k.id].n} done`), el('td', `${(c.done[k.id].stars / c.done[k.id].n).toFixed(1)} ★`))), !Object.keys(c.done).length && el('tr', el('td', 'Nothing done yet')))), el('h2', 'Account'), el('ul.log', ...c.ledger.slice(0, 40).map(e => el('li', `Day ${e.day}: ${e.what}`, el('b', money(e.money ?? 0)))))];
  }

  // --- On the maps ------------------------------------------------------------------------------------------------------
  /** Where there is work that the player can take, and where the garage and the dealers are. */
  marks(): { x: number; y: number; q: Contract[] }[] {
    const c = this.c; if (!this.on || !c || !this.places.length) return []; if (this.now) return this.now.phase === 'meet' ? [{ ...this.now.q.at, q: [this.now.q] }] : []; if (this.spots) return this.spots;
    const by = new Map<string, { x: number; y: number; q: Contract[] }>(); for (const q of this.offers()) if (!barred(c, q, this.car)) { const m = by.get(q.giver); if (m) m.q.push(q); else by.set(q.giver, { x: q.at.x, y: q.at.y, q: [q] }); } return this.spots = [...by.values()];
  }
  drawOn(g: CanvasRenderingContext2D, to: (x: number, y: number) => number[], mark: number, size: number, names: boolean) {
    if (!this.on) return; const wide = size / Math.abs(to(1, 0)[0] - to(0, 0)[0]) > 5000, r = mark / (names ? wide ? 34 : 24 : wide ? 26 : 20), badge = (x: number, y: number, color: string, text: string, up = 0) => { const [u, v0] = to(x, y), v = v0 - up; if (u < -r || v < -r || u > size + r || v > size + r) return; g.beginPath(); g.arc(u, v, r, 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = r / 5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = color === '#f7c600' ? '#1b1b1b' : '#fff'; g.font = `700 ${r * 1.25}px "Barlow Semi Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, u, v + r * 0.07); };
    for (const [name, t] of [[GARAGE, '⌂'], [NEW_CARS, '$'], [USED_CARS, '$']]) { const p = this.places.find(q => q.name === name); if (p) badge(p.x, p.y, '#1b1b1b', t); } for (const m of this.marks()) badge(m.x, m.y, kindOf(m.q[0].kind).color, m.q.length > 1 ? String(m.q.length) : kindOf(m.q[0].kind).icon, names ? r * 1.7 : r * 1.2);
  }
  /** The page has been hidden or closed. */
  leaving() { if (this.on) { this.settleFuel(); this.store(); } }
  get wear() { const f = this.fresh; this.fresh = false; return f && this.car ? K.wornOf(this.car) ?? { power: 1, grip: 1, brakes: 1 } : undefined; }
}
const dents = (k: Kept) => { let most = 0; for (const v of k.off) most = Math.max(most, Math.abs(v)); return most > 0.02; };
export function faultsHere(vehicle: string, k: Kept) { for (const b of ['fine', 'basic'] as const) { const car = carOf(vehicle, b); if (formOf(car) === k.form) return faultsOf(car, k); } return []; }
