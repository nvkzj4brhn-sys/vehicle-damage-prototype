// Cars the player keeps: a name, the tuning with a workshop engine if there is one, and the looks. They stay in this browser; a code carries one to somebody else.
import { styled, type Style } from './garage/extras.ts';
import { setupOf } from './duo.ts';
import { power } from './upgrades.ts';
import { VEHICLES, vehicleOf, type Tuning } from './vehicles.ts';

export interface SavedCar { id: string; name: string; vehicle: string; tuning: Tuning; style: Style }
export const MOST_SAVED = 60; const KEY = 'savedCars', MARK = 'CTLCAR1.';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** Whatever was stored or sent, as far as it is a car of this game. */
export function carFrom(o: any): SavedCar | undefined {
  if (!o || typeof o !== 'object' || !VEHICLES.some(v => v.id === o.vehicle)) return;
  const { front, lock, more } = setupOf(o.vehicle, o.tuning ?? {}), name = String(typeof o.name === 'string' ? o.name : '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 30) || vehicleOf(o.vehicle).name;
  const tuning = Object.fromEntries(Object.entries({ front, lock, more: more && Object.keys(more).length ? more : undefined }).filter(([, v]) => v !== undefined)) as Tuning;
  return { id: typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : crypto.randomUUID(), name, vehicle: o.vehicle, tuning, style: styled(o.vehicle, o.style) };
}
async function through(s: ReadableWritablePair<Uint8Array, BufferSource>, b: Uint8Array) {
  const r = new Blob([b as BlobPart]).stream().pipeThrough(s).getReader(), parts: Uint8Array[] = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > 200000) throw new Error('too long'); parts.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
export async function codeOf(c: SavedCar) { const { id: _, ...rest } = c, b = await through(new CompressionStream('deflate-raw') as never, new TextEncoder().encode(JSON.stringify(rest))); return MARK + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export async function carIn(text: string): Promise<SavedCar | undefined> {
  try { const m = /CTLCAR1\.([\w-]{10,20000})/.exec(text.replace(/\s/g, '')); if (!m) return; const b = Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), { id: _, ...o } = JSON.parse(new TextDecoder().decode(await through(new DecompressionStream('deflate-raw') as never, b))); return carFrom(o); } catch { return; }
}

export interface SavedHooks { now(): Omit<SavedCar, 'id' | 'name'>; load(c: SavedCar): void; ready(): void; button(text: string, go: () => void, v: string): HTMLButtonElement }
/** The window with all of them. */
export class SavedCars {
  readonly dialog = $<HTMLDialogElement>('savedCars'); list: SavedCar[] = []; private hooks: SavedHooks; private sure = '';
  constructor(hooks: SavedHooks) {
    this.hooks = hooks; const d = this.dialog, name = $<HTMLInputElement>('saveName'), code = $<HTMLInputElement>('saveCode');
    try { const kept = JSON.parse(localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(kept)) this.list = kept.slice(0, MOST_SAVED).map(carFrom).filter(c => !!c); } catch { /* private window, or not ours */ }
    $('savedClose').onclick = () => d.close(); d.onclick = e => { if (e.target === d) d.close(); }; d.addEventListener('close', () => hooks.ready()); d.addEventListener('keydown', e => e.stopPropagation());
    const keep = () => { const c = carFrom({ ...hooks.now(), name: name.value })!; if (this.add(c)) { name.value = ''; this.says(`Saved as ${c.name}.`); } }; $('saveNow').onclick = keep; name.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); keep(); } };
    const take = async () => { const c = await carIn(code.value); if (!c) return this.says('This is not the code of a car. Copy all of it, from CTLCAR1 to the end.'); if (this.add(c)) { code.value = ''; this.says(`${c.name} is now among your cars.`); } }; $('saveTake').onclick = take; code.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); void take(); } };
  }
  open() { this.sure = ''; this.says(''); this.show(); $<HTMLInputElement>('saveName').placeholder = vehicleOf(this.hooks.now().vehicle).name; if (!this.dialog.open) this.dialog.showModal(); this.hooks.ready(); }
  private says(t: string) { $('savedSays').textContent = t; }
  private store() { try { localStorage.setItem(KEY, JSON.stringify(this.list)); return true; } catch { this.says('This browser does not let the page keep anything, so the car is gone once you leave.'); return false; } }
  private add(c: SavedCar) { if (this.list.length >= MOST_SAVED) { this.says(`There is room for ${MOST_SAVED} cars. Delete one first.`); return false; } this.list.unshift(c); this.show(); return this.store(); }
  private show() {
    const { button } = this.hooks; $('savedNone').hidden = this.list.length > 0;
    $('savedList').replaceChildren(...this.list.map(c => {
      const li = document.createElement('li'), name = document.createElement('input'), about = document.createElement('p'), set = document.createElement('div'), v = vehicleOf(c.vehicle), dot = document.createElement('i'); li.dataset.id = c.id; set.className = 'set'; dot.style.background = c.style.color ?? '#c8160f';
      Object.assign(name, { type: 'text', value: c.name, maxLength: 30, spellcheck: false }); name.setAttribute('aria-label', 'Name'); name.onchange = () => { c.name = carFrom({ ...c, name: name.value })!.name; name.value = c.name; this.store(); };
      const own = c.tuning.more?.own, changes = Object.keys(c.tuning.more ?? {}).length + +(c.tuning.front !== undefined) + +(c.tuning.lock !== undefined), looks = Object.keys(c.style).length; about.append(dot, [v.name, v.id !== 'tank' && `${Math.round(power(v, c.tuning.more ?? {}))} hp`, own && `engine: ${own.name}`, changes ? `${changes} ${changes > 1 ? 'changes' : 'change'} to the technology` : 'standard technology', looks ? `${looks} to the looks` : ''].filter(Boolean).join(', '));
      const copy = button('Copy code', async () => { try { await navigator.clipboard.writeText(await codeOf(c)); this.says(`The code of ${c.name} is copied. Whoever gets it pastes it into this window.`); } catch { $<HTMLInputElement>('saveCode').value = await codeOf(c); $<HTMLInputElement>('saveCode').select(); this.says('Copying is not allowed here. The code is in the field above: copy it from there.'); } }, 'copy');
      const over = button(this.sure === 'over' + c.id ? 'Really replace it?' : 'Replace with current', () => { if (this.sure !== 'over' + c.id) { this.sure = 'over' + c.id; return this.show(); } this.sure = ''; Object.assign(c, carFrom({ ...this.hooks.now(), id: c.id, name: c.name })); this.show(); if (this.store()) this.says(`${c.name} is now the car you are driving.`); }, 'over');
      const gone = button(this.sure === 'gone' + c.id ? 'Really delete it?' : 'Delete', () => { if (this.sure !== 'gone' + c.id) { this.sure = 'gone' + c.id; return this.show(); } this.sure = ''; this.list = this.list.filter(x => x !== c); this.show(); this.store(); this.says(`${c.name} is deleted.`); }, 'gone');
      const drive = button('Drive it', () => { this.dialog.close(); this.hooks.load(c); }, 'drive'); drive.className = 'yes'; set.append(drive, copy, over, gone); li.append(name, about, set); return li;
    }));
  }
}
