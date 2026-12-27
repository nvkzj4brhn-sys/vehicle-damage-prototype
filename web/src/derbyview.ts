// The windows of the demolition derby: who takes part, who is still in, and the result. The board and the result are those of the races.
import { COLORS } from './center.ts';
import { LATE, LIMIT, MOST_DERBY, orderOf, SHORT, wreckers, type DerbySetup, type DerbyState } from './derby.ts';
import type { Player } from './duo.ts';
import { RACERS } from './race.ts';
import { clock } from './raceview.ts';
import { vehicleOf } from './vehicles.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, say = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
const nth = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`, BOLD: [string, number, string][] = [['Careful', 0.15, 'They pick their moment'], ['Rough', 0.5, 'They keep coming'], ['Wild', 0.9, 'Full speed into everything']];
export interface DerbyHooks { button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; open(): void; go(setup: DerbySetup): void; leave(): void; /** The other player in a game for two. */ friend(): Player | undefined; vehicle(): string }
export class DerbyView {
  wish = { count: 3, bold: 0.5, cars: ['sedan', 'hatch', 'suv'] }; private hooks: DerbyHooks; private box = $<HTMLDialogElement>('derbySetup'); private setup?: DerbySetup; private me = 0; private vehicles: string[] = []; private rows: HTMLElement[][] = []; private told = false; private goUntil = 0; private shown = 0;
  constructor(hooks: DerbyHooks) {
    this.hooks = hooks; const w = this.wish, count = $<HTMLInputElement>('derbyCount');
    try { const k = JSON.parse(localStorage.getItem('derby') ?? '{}'); if (k?.count >= 1 && k.count < MOST_DERBY) w.count = Math.round(k.count); if (BOLD.some(b => b[1] === k?.bold)) w.bold = k.bold; if (Array.isArray(k?.cars)) { const cars = RACERS.filter(r => k.cars.includes(r)); if (cars.length) w.cars = cars; } } catch { /* private window, or not ours */ }
    count.oninput = () => this.set({ count: Number(count.value) }); $('derbyBold').append(...BOLD.map(([name, v, about]) => hooks.button(name, () => this.set({ bold: v }), String(v), about)));
    $('derbyCars').append(...RACERS.map(id => hooks.button(vehicleOf(id).name, () => { const next = w.cars.includes(id) ? w.cars.filter(c => c !== id) : RACERS.filter(r => r === id || w.cars.includes(r)); if (next.length) this.set({ cars: next }); }, id)));
    $('derbyRules').textContent = `The last car that still moves wins. Whoever does not get anywhere for ${LIMIT} seconds is out; after ${LATE / 60} minutes it is ${SHORT}. There are no repairs. Protect the engine: hitting others with the rear hurts you less.`;
    $('derbyGo').onclick = () => this.start(); $('derbyCancel').onclick = () => this.box.close(); this.box.onclick = e => { if (e.target === this.box) this.box.close(); };
    for (const b of document.querySelectorAll<HTMLElement>('.derbyOpen')) b.onclick = () => { b.blur(); hooks.open(); }; for (const b of document.querySelectorAll<HTMLElement>('.derbyLeave')) b.onclick = () => { b.blur(); hooks.leave(); };
  }
  get dialog() { return this.box; }
  open() { this.show(); if (!this.box.open) this.box.showModal(); this.box.scrollTop = 0; $('derbyGo').focus({ preventScroll: true }); }
  private set(w: Partial<DerbyView['wish']>) { Object.assign(this.wish, w); try { localStorage.setItem('derby', JSON.stringify(this.wish)); } catch { /* private window */ } this.show(); }
  private show() {
    const w = this.wish, count = $<HTMLInputElement>('derbyCount'), two = !!this.hooks.friend(), n = Math.min(w.count, MOST_DERBY - 1 - +two), text = `${n} ${n === 1 ? 'opponent' : 'opponents'}`; count.max = String(MOST_DERBY - 1 - +two); count.value = String(n); count.setAttribute('aria-valuetext', text); $('derbyCountOut').textContent = text; $('derbyMany').hidden = n + +two < 4;
    for (const [id, on] of [['derbyBold', (v: string) => Number(v) === w.bold], ['derbyCars', (v: string) => w.cars.includes(v)]] as const) for (const b of $(id).children) b.setAttribute('aria-pressed', String(on((b as HTMLElement).dataset.v!)));
    $('derbyMine').textContent = `You drive the ${vehicleOf(this.hooks.vehicle()).name.toLowerCase()} as it is in the garage.${two ? ' Your friend is in it, too, in their own car.' : ''}`;
  }
  start() { const w = this.wish, duo = !!this.hooks.friend(); if (this.box.open) this.box.close(); this.hooks.go({ rivals: wreckers(w.count, w.cars, duo ? 2 : 1), bold: w.bold, duo }); }
  /** A derby is about to begin, or it has been left. `me`: the place of this player's car in the list of the rules; `vehicles` in the same order. */
  begin(setup?: DerbySetup, me = 0, vehicles: string[] = []) {
    this.setup = setup; this.me = me; this.vehicles = vehicles; this.told = false; this.goUntil = 0; this.shown = 0; $('raceEnd').hidden = true; $('count').textContent = ''; document.body.classList.toggle('racing', !!setup); document.body.classList.toggle('derby', !!setup); document.body.dataset.derby = setup ? 'grid' : ''; const list = $('standings'); this.rows = []; list.replaceChildren(); if (!setup) return;
    $('raceAgain').textContent = 'Fight again'; $('raceOther').textContent = 'Change the opponents';
    for (let k = 0; k < vehicles.length; k++) { const row = document.createElement('li'); this.rows.push([row, ...['b', 'i', 'span', 'em'].map(t => row.appendChild(document.createElement(t)))]); list.append(row); }
  }
  private nameOf(k: number) { return k === this.me ? 'You' : this.setup!.duo && k < 2 ? 'Your friend' : this.setup!.rivals[k - (this.setup!.duo ? 2 : 1)]?.name ?? ''; }
  /** The own car is always drawn first, and the other player's second. */
  private colorOf(k: number) { return this.setup!.duo && k < 2 && k !== this.me ? this.hooks.friend()?.color ?? COLORS[1][1] : COLORS[k === this.me ? 0 : k][1]; }
  /** Once per picture. `replay`: no new results from an old picture. */
  update(s: DerbyState | undefined, replay = false) {
    if (!s || !this.setup || s.cars.length !== this.rows.length) return; const now = performance.now(), mine = s.cars[this.me]; if (s.phase === 'grid') this.goUntil = now + 900; const n = s.count > 3 ? '' : s.count > 0 ? String(Math.ceil(s.count)) : now < this.goUntil && s.time < 1.2 ? 'GO' : ''; say($('count'), n); $('count').className = n === 'GO' ? 'go' : '';
    if (now - this.shown < 120) return; this.shown = now; document.body.dataset.derby = s.phase; const left = s.cars.filter(c => c.out === undefined).length, order = orderOf(s), place = order.indexOf(this.me) + 1;
    say($('racePlaceNow'), String(left)); say($('raceOf'), left === 1 ? 'is left' : 'still in'); say($('raceTime'), clock(s.time)); say($('raceLap'), `${mine.hits} ${mine.hits === 1 ? 'hit' : 'hits'}`);
    order.forEach((k, i) => { const [row, at, dot, name, gap] = this.rows[i], c = s.cars[k]; say(at, String(i + 1)); say(name, this.nameOf(k)); dot.style.background = this.colorOf(k); row.className = k === this.me ? 'me' : ''; row.style.opacity = c.out === undefined ? '' : '0.55'; say(gap, c.out !== undefined ? `Out ${clock(c.out)}` : c.still !== undefined ? `${Math.ceil(c.still)} s` : ''); });
    say($('raceSays'), s.waits ? 'Waiting for your friend' : s.phase !== 'run' ? '' : mine.out !== undefined ? 'You are out' : mine.still !== undefined ? `Move, or you are out in ${Math.ceil(mine.still)}` : '');
    const over = mine.out !== undefined || s.phase === 'over'; if (over && !this.told && !replay) { this.told = true; setTimeout(() => { if (this.setup && this.told) $('raceEnd').hidden = false; }, 1500); }
    if (!this.told) return; const won = s.phase === 'over' && place === 1; say($('raceResult'), won ? 'You won!' : s.phase === 'over' && this.setup.duo && order[0] < 2 ? 'Your friend won' : `You came ${nth(place)}`); say($('raceSummary'), won ? `Yours is the last car that moves, after ${clock(s.time)}.` : s.phase === 'over' ? `${this.nameOf(order[0])} is the last one that moves.` : `${left} are still fighting.`);
    const text = order.map((k, i) => `${k === this.me ? 'me' : ''}|${i + 1}|${this.nameOf(k)}|${vehicleOf(this.vehicles[k]).name}|${s.cars[k].hits} hits|${s.cars[k].out === undefined ? (s.phase === 'over' ? 'Won' : 'Still in') : clock(s.cars[k].out!)}`), body = $('raceTable'), key = 'derby' + text.join();
    if (body.dataset.key !== key) { body.dataset.key = key; body.replaceChildren(...text.map(t => { const [me, ...cells] = t.split('|'), tr = document.createElement('tr'); tr.className = me; tr.append(...cells.map(c => { const td = document.createElement('td'); td.textContent = c; return td; })); return tr; })); }
  }
}
