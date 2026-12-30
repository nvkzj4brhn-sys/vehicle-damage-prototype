// The window of the police chase, the box while it is on, and its result. The rules are in pursuit.ts.
import { GONE, type PursuitSetup, type PursuitState, type Role } from './pursuit.ts';
import { vehicleOf } from './vehicles.ts';
import type { Upgrades } from './upgrades.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, say = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
export interface ChaseSetup extends PursuitSetup { /** The map, and what the police drive: `own` for the player's own car. */ where: string; car: string }
/** What a police car has that others of its kind do not. */
export const PATROL_KIT: Upgrades = { engine: 'turbo', gearbox: 'quick', tires: 'sport', discs: 'sport' };
const ROLES: [Role, string, string][] = [['run', 'Run from the police', 'Your own car. The longer it takes, the more come'], ['police', 'Be the police', 'Stop one runaway after another']];
const PLACES: [string, string, string][] = [['city', 'City', 'Streets, junctions and traffic'], ['park', 'Nature park', 'Highway and country roads'], ['region', 'The whole region', 'Everything together. Takes longest to load']];
const HARDS: [string, string, string][] = [['0', 'Easy', ''], ['1', 'Normal', ''], ['2', 'Hard', '']];
const HELPS: [string, string, string][] = [['0', 'Alone', 'Only you'], ['1', 'One more car', 'It drives along'], ['3', 'Three more cars', 'They box it in']];
const CARS: [string, string, string][] = [['sedan', 'Patrol sedan', 'Tuned for the police'], ['suv', 'Patrol SUV', 'Heavy: good for ramming'], ['sports', 'Highway patrol', 'The fast one'], ['own', 'Your own car', 'As it is in the garage, with blue lights']];
const LEVELS = 6, time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, points = (n: number) => Math.round(n).toLocaleString('en');
export interface PursuitHooks { button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; open(): void; go(s: ChaseSetup): void; leave(): void; vehicle(): string; call(what: 'block' | 'spike'): void; siren(): void; note(t: string): void }

export class PursuitView {
  wish = { role: 'run' as Role, hard: 1, help: 1, where: 'city', car: 'sedan' }; readonly dialog = $<HTMLDialogElement>('huntSetup'); private h: PursuitHooks; private setup?: ChaseSetup; private news = 0; private told = false; private best: Record<string, number> = {};
  constructor(h: PursuitHooks) {
    this.h = h; const w = this.wish; try { const k = JSON.parse(localStorage.getItem('hunt') ?? '{}'); for (const [key, list] of [['role', ROLES], ['where', PLACES], ['car', CARS]] as const) if (list.some(o => o[0] === k?.[key])) (w as Record<string, unknown>)[key] = k[key]; if ([0, 1, 2].includes(k?.hard)) w.hard = k.hard; if ([0, 1, 3].includes(k?.help)) w.help = k.help; const b = JSON.parse(localStorage.getItem('huntBest') ?? '{}'); for (const [q, n] of Object.entries(b)) if (typeof n === 'number') this.best[q] = n; } catch { /* private window, or not ours */ }
    for (const [id, list, set] of [['huntRole', ROLES, (v: string) => ({ role: v as Role })], ['huntWhere', PLACES, (v: string) => ({ where: v })], ['huntHard', HARDS, (v: string) => ({ hard: +v })], ['huntHelp', HELPS, (v: string) => ({ help: +v })], ['huntCar', CARS, (v: string) => ({ car: v })]] as const) $(id).append(...list.map(([v, name, about]) => h.button(name, () => this.set(set(v)), v, about || undefined)));
    $('huntGo').onclick = () => { this.dialog.close(); h.go({ ...w, count: 5 }); }; $('huntCancel').onclick = () => this.dialog.close(); this.dialog.onclick = e => { if (e.target === this.dialog) this.dialog.close(); };
    for (const b of document.querySelectorAll<HTMLElement>('.huntOpen')) b.onclick = () => { b.blur(); h.open(); }; for (const b of document.querySelectorAll<HTMLElement>('.huntLeave')) b.onclick = () => { b.blur(); h.leave(); };
    $('huntBlock').onclick = () => { $('huntBlock').blur(); h.call('block'); }; $('huntSpike').onclick = () => { $('huntSpike').blur(); h.call('spike'); }; $('huntSiren').onclick = () => { $('huntSiren').blur(); h.siren(); };
  }
  open() { this.show(); if (!this.dialog.open) this.dialog.showModal(); this.dialog.scrollTop = 0; $('huntGo').focus({ preventScroll: true }); }
  private set(w: Partial<PursuitView['wish']>) { Object.assign(this.wish, w); try { localStorage.setItem('hunt', JSON.stringify(this.wish)); } catch { /* private window */ } this.show(); }
  private key(s: { role: Role; hard: number }) { return `${s.role} ${s.hard}`; }
  private show() {
    const w = this.wish, police = w.role === 'police'; for (const [id, v] of [['huntRole', w.role], ['huntWhere', w.where], ['huntHard', String(w.hard)], ['huntHelp', String(w.help)], ['huntCar', w.car]]) for (const b of $(id).children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === v)); $('huntAsPolice').hidden = !police;
    const best = this.best[this.key(w)]; say('huntRules', police ? 'Five runaways, one after another. A red mark hangs over each of them. Ram it, push its tail around, or call for a road block (1) or a spike strip (2) ahead of it. It is caught when it stands still beside you. If it stays far away from you for too long, it is gone.' : `You have a few seconds, then they come. Up to six cars, road blocks and spike strips, by wanted level. Get out of their sight long enough and you have won; if you stand beside them for some seconds, it is over. You drive the ${vehicleOf(this.h.vehicle()).name.toLowerCase()} as it is in the garage.`); say('huntBest', best ? `Your best: ${points(best)} points` : ''); 
  }
  /** One begins, or it has been left. */
  begin(setup?: ChaseSetup) { this.setup = setup; this.news = 0; this.told = false; this.most = 0; document.body.classList.toggle('hunting', !!setup); document.body.classList.toggle('huntPolice', setup?.role === 'police'); document.body.dataset.hunt = setup ? 'count' : ''; $('hunt').hidden = !setup; if (setup || $('raceEnd').dataset.of === 'hunt') { $('raceEnd').hidden = true; delete $('raceEnd').dataset.of; } say('count', ''); }
  /** `level`: how badly they want the player, 0 to 6; `lights`: 0 off, 1 blue lights, 2 with the siren. */
  update(s: PursuitState | undefined, level: number, lights: number, replay = false) {
    const u = this.setup; if (!u || !s) return; if (document.body.dataset.hunt !== s.phase) document.body.dataset.hunt = s.phase; say('count', s.phase === 'count' ? String(Math.ceil(s.count)) : ''); if (s.phase === 'count') $('count').className = '';
    if (s.phase === 'over') level = Math.max(level, this.most); const police = s.role === 'police', w = s.who; say('huntTitle', police ? `${Math.min(s.of, s.caught + s.lost + 1)} of ${s.of}` : `Wanted ${'★'.repeat(level)}${'☆'.repeat(Math.max(0, LEVELS - level))}`); this.most = Math.max(this.most, level); say('huntScore', points(s.score)); say('huntTime', time(s.time));
    say('huntSays', s.phase === 'over' ? 'It is over' : police ? s.phase === 'pause' ? 'The next one is on the radio in a moment' : w ? w.left !== undefined ? `Too far away: gone in ${Math.ceil(Math.min(GONE, w.left))} s` : `${vehicleOf(w.vehicle).name}, ${w.far > 95 ? Math.round(w.far / 10) * 10 : Math.round(w.far)} m away${w.flat ? ', flat tires' : ''}` : '' : s.ruined ? `${s.ruined} police car${s.ruined > 1 ? 's' : ''} ruined` : 'Get out of their sight');
    $('huntBar').style.width = `${police && w ? Math.round((1 - w.hold) * 100) : 0}%`; $('huntHold').hidden = !police || !w || w.hold > 0.98; const call = (id: string, name: string, n: number) => { say(id, n > 0 ? `${name.replace(/ \(.*/, '')} ${Math.ceil(n)} s` : name); ($(id) as HTMLButtonElement).disabled = n > 0 || s.phase !== 'run' || !w; }; if (police) { call('huntBlock', 'Road block (1)', s.block); call('huntSpike', 'Spike strip (2)', s.spike); say('huntSiren', ['Siren (O)', 'Blue lights on (O)', 'Siren on (O)'][lights]); $('huntSiren').setAttribute('aria-pressed', String(lights > 0)); }
    if (s.news && s.news.n !== this.news && !replay) { this.news = s.news.n; this.h.note(s.news.text); } if (s.phase !== 'over' || this.told || replay) return; this.told = true; const key = this.key(u), was = this.best[key] ?? 0, record = s.score > was && s.score > 0; if (record) { this.best[key] = Math.round(s.score); try { localStorage.setItem('huntBest', JSON.stringify(this.best)); } catch { /* private window */ } }
    say('raceResult', s.end === 'busted' ? 'Busted' : s.end === 'away' ? 'You got away!' : s.caught === s.of ? 'All of them stopped!' : `${s.caught} of ${s.of} stopped`); say('raceSummary', `${points(s.score)} points${record && was ? `, a new best. Before: ${points(was)}` : record ? ', your first result' : `. Your best: ${points(was)}`}`); say('raceAgain', police ? 'Another shift' : 'Try again'); say('raceOther', 'Change the chase');
    $('raceTable').dataset.key = 'hunt'; $('raceTable').replaceChildren(...([['Time', time(s.time)], ...(police ? [['Stopped', String(s.caught)], ['Got away', String(s.lost)]] : [['Highest wanted level', String(this.most)], ['Police cars ruined', String(s.ruined)]])]).map(([a, b]) => { const tr = document.createElement('tr'); for (const t of [a, b]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); } return tr; })); $('raceEnd').dataset.of = 'hunt'; setTimeout(() => { if (this.setup && this.told) $('raceEnd').hidden = false; }, 900);
  }
  /** The highest level so far. */
  most = 0;
}
