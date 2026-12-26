// The garage window: tuning, upgrades, body parts and paint. It only shows and reports; main.ts keeps and sends what was chosen.
import { EXTRAS, extrasFor, PAINTWORK, TINTS, type Style } from './garage/extras.ts';
import { cleaned, electric, MOTORS, ownOf, PARTS, power, SLIDERS, tippy, type Part, type Slider, type Upgrades } from './upgrades.ts';
import type { Vehicle } from './vehicles.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TABS = [['drive', 'Drive'], ['power', 'Engine'], ['grip', 'Tires'], ['ride', 'Suspension'], ['body', 'Body parts'], ['paint', 'Paint']] as const;
type Tab = (typeof TABS)[number][0];
const WHERE: Record<Exclude<Tab, 'drive' | 'body' | 'paint'>, (Part | Slider)[]> = { power: ['engine', 'gearbox', 'final', 'diff', 'weight'], grip: ['tires', 'brakeF'], ride: ['height', 'spring', 'damping', 'barF', 'barR'] };
/** Ready-made sets, as a place to start from. */
const SETS: [string, Upgrades][] = [
  ['Street', { engine: 'chip', gearbox: 'quick', tires: 'sport', height: -15, spring: 120, damping: 110 }],
  ['Track', { engine: 'cams', gearbox: 'race', diff: 'sport', tires: 'slick', height: -30, spring: 160, damping: 135, barF: 150, barR: 150, weight: -8 }],
  ['Drift', { engine: 'cams', gearbox: 'race', diff: 'locked', tires: 'drift', height: -15, spring: 130, damping: 120, barR: 160 }],
  ['Off-road', { engine: 'chip', diff: 'sport', tires: 'rough', height: 40, spring: 90, damping: 110, barF: 60, barR: 60 }],
];
const SWATCHES = ['#c8160f', '#1f5fa8', '#e9e8e2', '#1c1e21', '#8d9399', '#2f7a45', '#e2700f', '#f0b90b', '#1f9d9a', '#6b3f94', '#d8568f', '#5a3a22'];

const same = (a: Upgrades, b: Upgrades) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, n]) => b[k as Part] === n);

export interface Hooks { turned(): void; button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; tune(u: Upgrades | undefined, done: boolean): void; style(s: Style | undefined): void }
export class GarageView {
  private tab: Tab = 'drive'; private more: Upgrades = {}; private worn: Style = {}; private v?: Vehicle; private built = '';
  private hooks: Hooks;
  constructor(hooks: Hooks) {
    this.hooks = hooks;
    $('garageTabs').append(...TABS.map(([id, name]) => hooks.button(name, () => { this.tab = id; hooks.turned(); }, 'tab-' + id)));
    for (const [tab, keys] of Object.entries(WHERE)) $('tab-' + tab).append(...keys.flatMap(k => (k in PARTS ? this.choices(k as Part) : this.slider(k as Slider))));
    $('tab-power').prepend(this.title('Ready-made'), this.row('sets', SETS.map(([name, u]) => hooks.button(name, () => hooks.tune(u, true), name))), Object.assign(document.createElement('p'), { id: 'powerSays' }));
    $('tab-ride').append(Object.assign(document.createElement('p'), { id: 'tippy', className: 'warn', textContent: 'Set up like this, the car can tip over in a fast bend.' }));
    $('tab-paint').append(...Object.entries(TINTS).flatMap(([k, t]) => this.colors(k as keyof typeof TINTS, t.name)), ...Object.entries(PAINTWORK).flatMap(([k, p]) => this.options(k, p.name, p.of)));
    $('tuneReset').onclick = () => { if (this.tab === 'body' || this.tab === 'paint') hooks.style(undefined); else hooks.tune(undefined, true); };
  }
  private title(text: string) { const h = document.createElement('h2'); h.textContent = text; return h; }
  private row(id: string, buttons: HTMLElement[]) { const d = document.createElement('div'); d.className = 'set'; d.id = id; d.append(...buttons); return d; }
  private choices(k: Part) { return [this.title(PARTS[k].name), this.row('t-' + k, PARTS[k].of.map(([v, n, about]) => this.hooks.button(n, () => this.set(k, v), v, about)))]; }
  private slider(k: Slider) {
    const s = SLIDERS[k], label = document.createElement('label'), out = document.createElement('output'), input = document.createElement('input'), h = document.createElement('h2'), p = document.createElement('p');
    Object.assign(input, { type: 'range', id: 't-' + k, min: String(s.from), max: String(s.to), step: String(s.step) }); label.htmlFor = input.id; label.append(s.name, out); h.append(label); p.textContent = s.about; p.className = 'about';
    input.oninput = () => this.set(k, Number(input.value), false); input.onchange = () => { this.set(k, Number(input.value)); input.blur(); };
    return [h, input, p];
  }
  private options(k: string, name: string, of: readonly (readonly [string, string, unknown?])[]) { return [this.title(name), this.row('s-' + k, of.map(([v, n]) => this.hooks.button(n, () => this.wear(k, v), v)))]; }
  private colors(k: keyof typeof TINTS, name: string) {
    const input = document.createElement('input'), row = this.row('c-' + k, SWATCHES.map(c => { const b = this.hooks.button('', () => this.wear(k, c), c); b.style.background = c; b.setAttribute('aria-label', `${name} ${c}`); return b; }));
    input.type = 'color'; input.setAttribute('aria-label', `${name}: any color`); input.onchange = () => { this.wear(k, input.value); input.blur(); }; row.append(input); row.className = 'swatches'; return [this.title(name), row];
  }
  private set(k: Part | Slider, v: string | number, done = true) { this.hooks.tune({ ...this.more, [k]: v }, done); }
  private wear(k: string, v: string) { this.hooks.style({ ...this.worn, [k]: v }); }

  /** Shows what this car has. */
  show(v: Vehicle, more: Upgrades, worn: Style) {
    this.v = v; this.more = more; this.worn = worn;
    if (this.built !== v.id) { // an electric car has motors, and no gears to change
      const own = electric(v), gears = $('t-gearbox'), engine = $('t-engine'), name = own ? 'Motors' : 'Engine'; gears.hidden = (gears.previousElementSibling as HTMLElement).hidden = own;
      engine.previousElementSibling!.textContent = $('garageTabs').querySelector('[data-v=tab-power]')!.textContent = name;
      engine.replaceChildren(...(own ? MOTORS : PARTS.engine.of).map(([id, n, about]) => this.hooks.button(n, () => this.set('engine', id), id, about)));
    }
    if (this.built !== v.id) { this.built = v.id; const own = extrasFor(v.id); $('tab-body').replaceChildren(...own.flatMap(k => this.options(k, EXTRAS[k].name, EXTRAS[k].of)), Object.assign(document.createElement('p'), { textContent: own.length ? 'Parts bend and come off with the panel they sit on. Wings and splitters press the car down at speed, with realistic handling.' : 'There is nothing to add to this one.' })); }
    this.paint();
  }
  private paint() {
    const v = this.v; if (!v) return; const u = this.more, s = this.worn, press = (box: string, on: string) => { for (const b of document.querySelectorAll<HTMLElement>(`#${box} button`)) b.setAttribute('aria-pressed', String(b.dataset.v === on)); };
    press('garageTabs', 'tab-' + this.tab); for (const [id] of TABS) $('tab-' + id).hidden = id !== this.tab;
    document.getElementById('tune')!.classList.toggle('looks', this.tab === 'body' || this.tab === 'paint');
    for (const k of Object.keys(PARTS) as Part[]) press('t-' + k, u[k] ?? PARTS[k].of[0][0]);
    for (const k of Object.keys(SLIDERS) as Slider[]) { const i = $<HTMLInputElement>('t-' + k), n = u[k] ?? ownOf(v, k), unit = SLIDERS[k].unit; i.value = String(n); i.previousElementSibling!.querySelector('output')!.textContent = `${n > 0 && SLIDERS[k].own === 0 ? '+' : ''}${n}${unit}`; }
    for (const [name, set] of SETS) $('sets').querySelector(`[data-v="${name}"]`)!.setAttribute('aria-pressed', String(same(cleaned(v, set), u)));
    for (const k of extrasFor(v.id)) press('s-' + k, s[k] ?? 'none');
    for (const [k, p] of Object.entries(PAINTWORK)) press('s-' + k, s[k as 'look'] ?? p.of[0][0]);
    for (const [k, t] of Object.entries(TINTS)) { const c = s[k as 'color'] ?? t.own; press('c-' + k, c); $('c-' + k).querySelector('input')!.value = c; }
    const hp = power(v, u), kg = Math.round(v.body.mass * (1 + (u.weight ?? 0) / 100) / 10) * 10; $('powerSays').textContent = `${hp} hp, ${kg.toLocaleString('en')} kg: ${Math.round(hp / kg * 1000)} hp per tonne`;
    $('tippy').hidden = !tippy(v, u);
  }
  /** Whether the tab shown is about looks; the button at the bottom clears only that side. */
  get looks() { return this.tab === 'body' || this.tab === 'paint'; }
}
