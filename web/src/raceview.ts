// The windows around a race: choosing who drives where, the standings while it goes on, the countdown and the results.
import { COURSES, type Course, type CourseDef } from './courses.ts';
import { CLASSES, COATS, MOST_RIVALS, RACERS, rivalsOf, type RaceSetup, type RaceState, type Rival } from './race.ts';
import { mapOf } from './presets.ts';
import type { Upgrades } from './upgrades.ts';
import { vehicleOf } from './vehicles.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export interface Wish { course: string; count: number; aggression: number; cars: string[]; tuning: string; laps: number; place: string }
/** The lists of courses in the window, and the map of each, see `mapOf`. */
const LISTS = [['courseTrack', 1], ['coursePark', 0], ['courseCanyon', 3], ['courseCity', 2]] as const;
const PLACES: [string, string][] = [['last', 'At the back'], ['middle', 'In the middle'], ['first', 'At the front']];
const TUNINGS: [string, string, string][] = [['mine', 'Like my car', 'The same upgrades as you have'], ...CLASSES.map(c => [c.id, c.name, c.about] as [string, string, string]), ['mixed', 'Mixed', 'A bit of everything']];
export const manner = (a: number) => (a < 15 ? 'Polite' : a < 40 ? 'Careful' : a < 65 ? 'Determined' : a < 88 ? 'Aggressive' : 'Ruthless');
const ABOUT = (a: number) => (a < 15 ? 'They leave room and wait for a straight to pass.' : a < 40 ? 'They pass where it is safe.' : a < 65 ? 'They brake late and take gaps that are big enough.' : a < 88 ? 'They squeeze through small gaps and close the door on you.' : 'They drive at the limit, defend every corner and lean on you.');
const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export interface RaceHooks { open(): void; button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; go(setup: RaceSetup, course: CourseDef): void; /** The other player in a game for two. */ friend(): Rival | undefined; /** The buttons under the result, when it was not a race but the derby. */ other(what: 'again' | 'open' | 'leave'): boolean; leave(): void; mine(): { vehicle: string; more?: Upgrades } }
export class RaceView {
  wish: Wish = { course: 'circuit', count: 5, aggression: 50, cars: ['sedan', 'sports', 'rally'], tuning: 'stock', laps: 3, place: 'last' };
  private hooks: RaceHooks; private box = $<HTMLDialogElement>('raceSetup'); private setup?: RaceSetup; private course?: CourseDef; private rows: { row: HTMLElement; place: HTMLElement; dot: HTMLElement; name: HTMLElement; gap: HTMLElement }[] = []; private shown = 0; private told = false; private goUntil = 0;
  constructor(hooks: RaceHooks) {
    this.hooks = hooks; const w = this.wish;
    try {
      const k = JSON.parse(localStorage.getItem('race') ?? '{}'), n = (v: unknown, a: number, b: number, or: number) => (typeof v === 'number' && v >= a && v <= b ? Math.round(v) : or);
      if (COURSES.some(c => c.id === k?.course)) w.course = k.course; w.count = n(k?.count, 1, MOST_RIVALS, w.count); w.aggression = n(k?.aggression, 0, 100, w.aggression); w.laps = n(k?.laps, 1, 10, w.laps);
      if (Array.isArray(k?.cars)) { const cars = RACERS.filter(r => k.cars.includes(r)); if (cars.length) w.cars = cars; } if (TUNINGS.some(t => t[0] === k?.tuning)) w.tuning = k.tuning; if (PLACES.some(p => p[0] === k?.place)) w.place = k.place;
    } catch { /* private window, or not ours */ }
    for (const [id, map] of LISTS) $(id).append(...COURSES.filter(c => mapOf(c) === map).map(c => hooks.button(c.name, () => this.set({ course: c.id, laps: c.laps }), c.id, c.about)));
    $('raceCars').append(...RACERS.map(id => hooks.button(vehicleOf(id).name, () => { const has = w.cars.includes(id), next = has ? w.cars.filter(c => c !== id) : RACERS.filter(r => r === id || w.cars.includes(r)); if (next.length) this.set({ cars: next }); }, id)));
    $('raceClass').append(...TUNINGS.map(([id, name, about]) => hooks.button(name, () => this.set({ tuning: id }), id, about)));
    $('racePlace').append(...PLACES.map(([id, name]) => hooks.button(name, () => this.set({ place: id }), id)));
    for (const [id, key] of [['raceCount', 'count'], ['raceBold', 'aggression'], ['raceLaps', 'laps']] as const) { const i = $<HTMLInputElement>(id); i.oninput = () => this.set({ [key]: Number(i.value) }); }
    $<HTMLInputElement>('raceCount').max = String(MOST_RIVALS);
    $('raceGo').onclick = () => this.start(); $('raceCancel').onclick = () => this.box.close(); this.box.onclick = e => { if (e.target === this.box) this.box.close(); };
    $('raceAgain').onclick = () => { if (!hooks.other('again')) this.start(); }; $('raceOther').onclick = () => { if (!hooks.other('open')) hooks.open(); }; for (const b of document.querySelectorAll<HTMLElement>('.raceLeave')) b.onclick = () => { b.blur(); if (!hooks.other('leave')) hooks.leave(); };
    for (const b of document.querySelectorAll<HTMLElement>('.raceOpen')) b.onclick = () => { b.blur(); hooks.open(); };
    this.show();
  }
  get dialog() { return this.box; }
  get on() { return !!this.setup; }
  /** `course`: one of the map where the player is. Another one is chosen only if the last choice was elsewhere. */
  open(course?: string) { const map = (id: string) => mapOf(COURSES.find(c => c.id === id)!); if (this.hooks.friend() && map(this.wish.course) === 2) course = 'circuit'; if (course && map(this.wish.course) !== map(course)) this.set({ course, laps: COURSES.find(c => c.id === course)!.laps }); this.show(); if (!this.box.open) this.box.showModal(); this.box.scrollTop = 0; $('raceGo').focus({ preventScroll: true }); }
  private set(w: Partial<Wish>) { Object.assign(this.wish, w); try { localStorage.setItem('race', JSON.stringify(this.wish)); } catch { /* private window */ } this.show(); }
  private show() {
    const w = this.wish, course = COURSES.find(c => c.id === w.course)!, press = (id: string, on: (v: string) => boolean) => { for (const b of $(id).children) b.setAttribute('aria-pressed', String(on((b as HTMLElement).dataset.v!))); };
    for (const [id] of LISTS) press(id, v => v === w.course); $('raceTown').hidden = !course.city; press('raceCars', v => w.cars.includes(v)); press('raceClass', v => v === w.tuning); press('racePlace', v => v === w.place);
    const put = (id: string, n: number, text: string) => { const i = $<HTMLInputElement>(id); i.value = String(n); i.setAttribute('aria-valuetext', text); i.closest('.slideRow')!.querySelector('output')!.textContent = text; };
    put('raceCount', w.count, w.count === 1 ? '1 opponent' : `${w.count} opponents`); put('raceBold', w.aggression, manner(w.aggression)); put('raceLaps', w.laps, w.laps === 1 ? '1 lap' : `${w.laps} laps`);
    $('raceBoldAbout').textContent = ABOUT(w.aggression); $('raceLapsRow').hidden = !course.loop;
    $('raceMine').textContent = `You drive the ${vehicleOf(this.hooks.mine().vehicle).name.toLowerCase()}. Change it in the menu under Your car, or tune it in the garage.`;
  }
  private start() {
    const w = this.wish, course = COURSES.find(c => c.id === w.course)!, friend = this.hooks.friend(), rivals = friend ? [friend] : rivalsOf(w.count, w.cars, w.tuning, this.hooks.mine());
    if (this.box.open) this.box.close(); this.hooks.go({ course: w.course, laps: course.loop ? w.laps : 1, rivals, aggression: w.aggression / 100, mate: friend?.vehicle, place: friend || w.place === 'first' ? 0 : w.place === 'middle' ? Math.floor(rivals.length / 2) : rivals.length }, course);
  }
  /** A race is about to begin, or none any more. */
  begin(setup?: RaceSetup) {
    this.setup = setup; this.course = COURSES.find(c => c.id === setup?.course); this.told = false; this.goUntil = 0; $('raceEnd').hidden = true; $('count').textContent = ''; document.body.classList.toggle('racing', !!setup); document.body.classList.toggle('quarter', setup?.course === 'strip'); document.body.classList.toggle('open', !!this.course?.city); document.body.dataset.race = setup ? 'grid' : '';
    const list = $('standings'); this.rows = []; list.replaceChildren(); if (!setup) return; $('raceAgain').textContent = 'Race again'; $('raceOther').textContent = 'Change the race';
    for (let k = 0; k <= setup.rivals.length; k++) { const row = document.createElement('li'), [place, dot, name, gap] = ['b', 'i', 'span', 'em'].map(t => row.appendChild(document.createElement(t))); this.rows.push({ row, place, dot, name, gap }); list.append(row); }
  }
  private nameOf(who: number) { return who < 0 ? 'You' : this.setup!.rivals[who].name; }
  /** Once per snapshot that is shown. `replay`: no new results from an old picture. */
  update(s: RaceState | undefined, course: Course | undefined, replay = false) {
    if (!s || !this.setup || !this.course) return; const now = performance.now(), say = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
    if (s.phase === 'grid') this.goUntil = now + 900; const n = s.count > 3 ? '' : s.count > 0 ? String(Math.ceil(s.count)) : now < this.goUntil && s.time < 1.2 ? 'GO' : ''; say('count', n); $('count').className = n === 'GO' ? 'go' : '';
    if (now - this.shown < 120) return; this.shown = now; document.body.dataset.race = s.phase;
    say('racePlaceNow', nth(s.place)); say('raceOf', `of ${this.setup.rivals.length + 1}`); say('raceLap', this.course.loop && s.laps > 1 ? `Lap ${s.lap} of ${s.laps}` : `${(s.left / 1000).toFixed(1)} km to go`); say('raceTime', clock(s.done ?? s.time));
    const me = s.order.find(o => o.who < 0)!;
    s.order.forEach((o, k) => {
      const r = this.rows[k], put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; }; if (!r) return; put(r.place, String(k + 1)); put(r.name, this.nameOf(o.who)); r.row.className = o.who < 0 ? 'me' : o.hunted ? 'hunted' : ''; r.row.title = o.hunted ? 'The police are after this one' : ''; r.dot.style.background = o.who < 0 ? '#d8261c' : this.setup!.rivals[o.who]?.color ?? COATS[o.who];
      const d = o.s - me.s; put(r.gap, o.out ? 'Out' : o.time ? clock(o.time) : o.who < 0 ? '' : `${d >= 0 ? '+' : '−'}${Math.abs(d) < 995 ? `${Math.abs(d).toFixed(0)} m` : `${(Math.abs(d) / 1000).toFixed(1)} km`}`);
    });
    let turn = ''; if (course && !s.done && course.turns.length) { const at = (me.s + course.start) % course.long; let near = 320; for (const t of course.turns) { let d = t.at - at; if (course.loop && d < 0) d += course.long; if (d > 0 && d < near && s.left > d) { near = d; turn = `Turn ${t.way > 0 ? 'left' : 'right'} in ${Math.round(d / 10) * 10} m`; } } }
    say('raceSays', s.busted ? '' : s.waits ? (this.setup.mate ? 'Waiting for your friend' : '') : s.done ? '' : s.wrong ? 'Wrong way' : s.lost ? 'Back to the course: it is the red line on the map' : turn);
    if ((s.done || s.busted) && !this.told && !replay) { this.told = true; setTimeout(() => { if (this.setup && this.told) $('raceEnd').hidden = false; }, 900); }
    if (this.told) {
      say('raceResult', s.busted ? 'Busted' : s.place === 1 ? 'You won!' : this.setup.mate ? 'Your friend won' : `You finished ${nth(s.place)}`); say('raceSummary', s.busted ? `The police stopped you ${(s.left / 1000).toFixed(1)} km before the finish. The others race on.` : `${this.course.name}, ${s.done ? clock(s.done) : ''}${this.course.loop && s.laps > 1 && s.best ? `. Your best lap: ${clock(s.best)}` : ''}`);
      const text = s.order.map((o, k) => `${o.who < 0 ? 'me' : ''}|${k + 1}|${this.nameOf(o.who)}|${o.who < 0 ? '' : vehicleOf(this.setup!.rivals[o.who].vehicle).name}|${o.time ? clock(o.time) : o.out ? 'Out' : 'Driving'}`), body = $('raceTable'), key = text.join();
      if (body.dataset.key !== key) { body.dataset.key = key; body.replaceChildren(...text.map(t => { const [me, ...cells] = t.split('|'), tr = document.createElement('tr'); tr.className = me; tr.append(...cells.map(c => { const td = document.createElement('td'); td.textContent = c; return td; })); return tr; })); }
    }
  }
}
