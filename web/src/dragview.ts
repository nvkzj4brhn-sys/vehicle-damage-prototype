// The windows of the drag strip: choosing two cars and their engines, the lights and the clocks during the run, the time slip after it, and the list of the best runs.
import type { Player } from './duo.ts';
import { describe, DRIVERS, early, enginesFor, keptEngines, LENGTHS, MARKS, setupFor, weightOf, type DragSetup, type DragState, type Entry, type Mine } from './drag.ts';
import { CLASSES, RACERS } from './race.ts';
import { power } from './upgrades.ts';
import { vehicleOf } from './vehicles.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export interface DragHooks { button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; open(): void; go(vehicle: string): void; leave(): void; workshop(): void; mine(vehicle: string): Mine; vehicle(): string; player(): { aids: DragSetup['lanes'][0]['aids']; manual: boolean }; /** A game for two: both players, and which lane the one at this computer is in. */ two(): { me: number; players: [Player, Player]; length?: number } | undefined }
interface Best { car: string; engine: string; rest: string; t: number; v: number; hundred?: number }
const NAMES = ['Left lane', 'Right lane'], say = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
const kmh = (v: number) => `${(v * 3.6).toFixed(0)} km/h`, markName = (m: number) => (m < 20 ? '18 m (60 ft)' : LENGTHS.find(l => l[0] === m)?.[1] ?? `${m} m`);

export class DragView {
  entries: [Entry, Entry] = [{ vehicle: 'sedan', engine: 'mine', rest: 'mine' }, { vehicle: 'sedan', engine: 'turbo', rest: 'stock' }]; length = LENGTHS[1][0]; auto = false; driver = 'quick';
  private hooks: DragHooks; private box = $<HTMLDialogElement>('dragSetup'); private best: Record<string, Best[]> = {}; private setup?: DragSetup; private told = false; private shown = 0; private lists: HTMLSelectElement[][] = [];
  constructor(hooks: DragHooks) {
    this.hooks = hooks;
    try {
      const k = JSON.parse(localStorage.getItem('drag') ?? '{}'); if (LENGTHS.some(l => l[0] === k?.length)) this.length = k.length; if (typeof k?.auto === 'boolean') this.auto = k.auto; if (DRIVERS.some(d => d[0] === k?.driver)) this.driver = k.driver;
      if (Array.isArray(k?.entries)) k.entries.slice(0, 2).forEach((e: any, i: number) => { if (RACERS.includes(e?.vehicle)) this.entries[i] = { vehicle: e.vehicle, engine: String(e.engine), rest: String(e.rest) }; });
      const b = JSON.parse(localStorage.getItem('dragBest') ?? '{}'); for (const [l] of LENGTHS) if (Array.isArray(b?.[l])) this.best[l] = b[l].filter((r: any) => r && r.t > 0 && r.v > 0 && [r.car, r.engine, r.rest].every((s: unknown) => typeof s === 'string')).slice(0, 60);
    } catch { /* private window, or not ours */ }
    for (const k of [0, 1]) {
      const list = (['vehicle', 'engine', 'rest'] as const).map(key => { const s = $<HTMLSelectElement>(`drag${k}${key}`); s.onchange = () => { this.entries[k] = { ...this.entries[k], [key]: s.value }; this.changed(); }; return s; });
      list[0].append(...RACERS.map(id => new Option(vehicleOf(id).name, id))); list[2].append(new Option('As in your garage', 'mine'), ...CLASSES.map(c => new Option(`${c.name}: ${c.about.toLowerCase()}`, c.id))); this.lists.push(list);
    }
    $('dragLength').append(...LENGTHS.map(([m, name]) => hooks.button(name, () => { this.length = m; this.changed(); }, String(m), m < 1000 ? `${m.toFixed(0)} m` : 'For the fast ones')));
    $('dragWho').append(hooks.button('You drive', () => { this.auto = false; this.changed(); }, 'me', 'You are in the left lane, the computer in the right one'), hooks.button('Compare engines', () => { this.auto = true; this.changed(); }, 'auto', 'The computer drives both cars in the same way, so only the cars count'));
    $('dragDriver').append(...DRIVERS.map(([id, name, wait]) => hooks.button(name, () => { this.driver = id; this.changed(); }, id, `Goes about ${wait.toFixed(1)} s after the green light`)));
    $('dragSame').onclick = () => { this.entries[1] = { ...this.entries[1], vehicle: this.entries[0].vehicle, rest: this.entries[0].rest }; this.changed(); };
    $('dragSwap').onclick = () => { this.entries.reverse(); this.changed(); };
    $('dragGo').onclick = () => this.start(); $('dragCancel').onclick = () => this.box.close(); this.box.onclick = e => { if (e.target === this.box) this.box.close(); };
    $('dragAgain').onclick = () => this.start(); $('dragOther').onclick = () => hooks.open(); $('dragWorks').onclick = () => { this.box.close(); hooks.workshop(); };
    for (const b of document.querySelectorAll<HTMLElement>('.dragLeave')) b.onclick = () => { b.blur(); hooks.leave(); };
    for (const b of document.querySelectorAll<HTMLElement>('.dragOpen')) b.onclick = () => { b.blur(); hooks.open(); };
    let sure = 0; const forget = $('dragForget'); forget.onclick = () => { if (performance.now() - sure > 4000) { sure = performance.now(); forget.textContent = 'Press again to delete them'; setTimeout(() => { forget.textContent = 'Delete this list'; }, 4000); return; } sure = 0; delete this.best[this.length]; this.store(); this.show(); };
  }
  get dialog() { return this.box; }
  get on() { return !!this.setup; }
  open() { this.entries[0].vehicle = RACERS.includes(this.hooks.vehicle()) ? this.hooks.vehicle() : this.entries[0].vehicle; this.show(); if (!this.box.open) this.box.showModal(); }
  private saved() { let t: string | null = null; try { t = localStorage.getItem('engines'); } catch { /* private window */ } return keptEngines(t); }
  private store() { try { localStorage.setItem('drag', JSON.stringify({ entries: this.entries, length: this.length, auto: this.auto, driver: this.driver })); localStorage.setItem('dragBest', JSON.stringify(this.best)); } catch { /* private window */ } }
  private changed() { this.store(); this.show(); }
  /** Both lanes as the physics needs them. */
  make(): DragSetup {
    const two = this.hooks.two(); if (two) return { lanes: [two.players[two.me].setup, two.players[1 - two.me].setup], length: two.length ?? this.length, auto: false, driver: this.driver, duo: true }; // the own car comes first, as everywhere
    const saved = this.saved(), lanes = this.entries.map(e => setupFor(e, this.hooks.mine(e.vehicle), saved)) as DragSetup['lanes'];
    if (!this.auto) Object.assign(lanes[0], this.hooks.player()); return { lanes, length: this.length, auto: this.auto, driver: this.driver };
  }
  private words(k: number) { const two = this.hooks.two(); if (two) { const p = two.players[k]; return describe({ vehicle: p.vehicle, engine: 'mine', rest: 'mine' }, p.setup, []); } const e = this.entries[k]; return describe(e, this.hooks.mine(e.vehicle), this.saved()); }
  private show() {
    const press = (id: string, v: string) => { for (const b of $(id).children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === v)); }, saved = this.saved();
    press('dragLength', String(this.length)); press('dragWho', this.auto ? 'auto' : 'me'); press('dragDriver', this.driver); $('dragDriverBox').hidden = this.auto;
    this.entries.forEach((e, k) => {
      const [car, engine, rest] = this.lists[k], mine = this.hooks.mine(e.vehicle), all = enginesFor(e.vehicle, saved, mine.more), key = all.map(o => o.id + o.name).join();
      if (!all.some(o => o.id === e.engine)) e.engine = 'mine'; if (![...rest.options].some(o => o.value === e.rest)) e.rest = 'mine';
      if (engine.dataset.key !== key) { engine.dataset.key = key; const groups = new Map<string, HTMLOptGroupElement>(); for (const o of all) { let g = groups.get(o.group); if (!g) { g = document.createElement('optgroup'); g.label = o.group; groups.set(o.group, g); } g.append(new Option(o.name, o.id)); } engine.replaceChildren(...groups.values()); }
      car.value = e.vehicle; engine.value = e.engine; rest.value = e.rest;
      const s = setupFor(e, mine, saved), v = vehicleOf(e.vehicle), kg = weightOf(s), hp = power(v, s.more ?? {});
      $(`drag${k}says`).textContent = `${hp} hp, ${(Math.round(kg / 10) * 10).toLocaleString('en')} kg, ${(kg / hp).toFixed(1)} kg for each hp`; $(`drag${k}title`).textContent = k ? 'Right lane: the computer' : this.auto ? 'Left lane: the computer' : 'Left lane: you';
    });
    const list = (this.best[this.length] ?? []).slice(0, 15); $('dragBest').hidden = !list.length; $('dragBestTitle').textContent = `Best runs over ${markName(this.length)}`;
    $('dragBestRows').replaceChildren(...list.map((r, k) => row([String(k + 1), r.car, r.engine + (r.rest ? `, ${r.rest}` : ''), `${r.t.toFixed(3)} s`, kmh(r.v)])));
  }
  private start() { if (this.box.open) this.box.close(); this.store(); this.hooks.go(this.entries[0].vehicle); }
  /** A run is about to begin, or the strip has been left. */
  begin(setup?: DragSetup) {
    this.setup = setup; this.told = false; $('dragEnd').hidden = true; document.body.classList.toggle('strip', !!setup); document.body.dataset.drag = setup ? 'ready' : ''; if (!setup) return;
    for (const k of [0, 1]) { const w = this.words(k); say(`lane${k}name`, !setup.auto && k === this.lane ? `You: ${w.car}` : setup.duo ? `Friend: ${w.car}` : w.car); say(`lane${k}engine`, w.engine); } this.light(undefined);
  }
  private light(s?: DragState) {
    [...$('tree').children].forEach((col, k) => { const red = s ? early(s.lanes[k]) : false, n = s?.lamps ?? 0; [...col.children].forEach((b, i) => { b.className = (i < 3 ? n > i && n < 4 : i === 3 ? n > 3 && !red : red) ? 'on' : ''; }); });
  }
  private get far() { return this.setup?.length ?? this.length; }
  private get lane() { return this.setup?.duo ? this.hooks.two()?.me ?? 0 : 0; } // the player's
  /** Once per picture. `replay`: nothing new comes from an old picture. */
  update(s: DragState | undefined, replay = false) {
    if (!s || !this.setup) return; this.light(s); $('tree').hidden = s.time > 3;
    const now = performance.now(), foul = !this.setup.auto && early(s.lanes[this.lane]); say('dragSays', s.waits ? 'Waiting for your friend' : foul && s.time < 4 ? 'Too early: red light' : s.phase === 'ready' ? (this.setup.auto ? '' : 'Go when the light turns green') : '');
    if (now - this.shown < 60 && s.phase !== 'done') return; this.shown = now; document.body.dataset.drag = s.phase;
    s.lanes.forEach((l, k) => { say(`lane${k}time`, l.end ? `${l.end.t.toFixed(3)} s` : l.go !== undefined ? `${Math.max(0, s.time - l.go).toFixed(1)} s` : '0.0 s'); say(`lane${k}speed`, kmh(l.v)); $(`lane${k}bar`).style.width = `${Math.max(0, Math.min(100, l.x / this.setup!.length * 100)).toFixed(1)}%`; });
    if (s.phase === 'done' && !this.told && !replay) { this.told = true; this.slip(s); setTimeout(() => { if (this.setup && this.told) $('dragEnd').hidden = false; }, 1200); }
  }
  /** The time slip. */
  private slip(s: DragState) {
    const { lanes: [a, b], winner } = s, auto = this.setup!.auto, words = [this.words(0), this.words(1)], full = words.map(w => `${w.car}, ${w.engine}`);
    const behind = a.end && b.end ? Math.abs(a.go! + a.end.t - b.go! - b.end.t) : undefined;
    say('dragResult', winner === undefined ? (a.end && b.end && !early(a) ? 'Dead heat' : 'Nobody won') : auto ? `${words[0].car === words[1].car ? words[winner].engine : words[winner].car} wins` : winner === this.lane ? 'You won!' : this.setup!.duo ? 'Your friend won' : 'The computer won');
    const lane = (k: number) => (this.setup!.duo ? (k === this.lane ? 'You' : 'Your friend') : NAMES[k]);
    say('dragSummary', [a, b].map((l, k) => (early(l) ? `${lane(k)}: too early, red light.` : l.out === 'lane' ? `${lane(k)}: left the lane.` : l.out ? `${lane(k)}: came to a halt.` : '')).filter(Boolean).join(' ') || (behind !== undefined && winner !== undefined ? `${behind.toFixed(3)} s ahead at the finish.` : ''));
    const t = (n?: number) => (n === undefined ? '–' : `${n.toFixed(3)} s`), less = (x?: number, y?: number) => (x === undefined || y === undefined ? '' : Math.abs(y - x) < 0.0005 ? '=' : `${y > x ? '+' : '−'}${Math.abs(y - x).toFixed(3)}`), rows: string[][] = [];
    const put = (name: string, x?: number, y?: number, how = t, diff = less) => { if (x !== undefined || y !== undefined) rows.push([name, how(x), how(y), diff(x, y)]); };
    put('Left the line after green', a.go, b.go);
    MARKS.forEach((m, i) => { if (m < this.far) put(markName(m), a.marks[i]?.t, b.marks[i]?.t); });
    put(`Finish, ${markName(this.far)}`, a.end?.t, b.end?.t); put('Speed there', a.end?.v, b.end?.v, v => (v === undefined ? '–' : `${(v * 3.6).toFixed(1)} km/h`), (x, y) => (x === undefined || y === undefined ? '' : `${y >= x ? '+' : '−'}${(Math.abs(y - x) * 3.6).toFixed(1)}`));
    put('0–100 km/h', a.hundred, b.hundred); put('0–200 km/h', a.two, b.two);
    const news: number[] = []; [a, b].forEach((l, k) => { if ((!this.setup!.duo || k === this.lane) && l.end && !early(l) && l.out !== 'lane' && this.keep(words[k], l)) news.push(k); });
    $('dragHead').replaceChildren(...['', full[0], full[1], 'Difference'].map(c => { const e = document.createElement('th'); e.textContent = c; return e; }));
    $('dragRows').replaceChildren(...rows.map(r => row(r, r[0].startsWith('Finish') ? 'main' : '')));
    say('dragNews', news.length ? `New best for ${news.map(k => full[k]).join(' and ')}.` : '');
    document.body.dataset.slip = JSON.stringify({ winner, t: [a.end?.t, b.end?.t], go: [a.go, b.go], v: [a.end?.v, b.end?.v] }); // for the browser test
  }
  /** Remembers a run if it is the best one of this car with this engine. Says whether there was a slower one before. */
  private keep(w: { car: string; engine: string; rest: string }, l: DragState['lanes'][0]) {
    const list = this.best[this.far] ??= [], old = list.find(r => r.car === w.car && r.engine === w.engine && r.rest === w.rest); if (old && old.t <= l.end!.t + 5e-4) return false;
    if (old) list.splice(list.indexOf(old), 1); list.push({ ...w, t: l.end!.t, v: l.end!.v, hundred: l.hundred }); list.sort((p, q) => p.t - q.t); list.length = Math.min(list.length, 60); this.store(); return !!old;
  }
}
function row(cells: string[], look = '') { const tr = document.createElement('tr'); tr.className = look; tr.append(...cells.map((c, k) => { const e = document.createElement(k ? 'td' : 'th'); e.textContent = c; return e; })); return tr; }
