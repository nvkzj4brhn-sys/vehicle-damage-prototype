// The garage window: tuning, upgrades, body parts and paint. It only shows and reports; main.ts keeps and sends what was chosen.
import { isHeavy } from './garage/heavy.ts';
import { colored, EDGE_COLORS, EXTRAS, extrasFor, INNER, KITS, kitted, optionsFor, PAINTWORK, RIM, ROUND, TINTS, wears, WHEELWORK, type Paintwork, type Style } from './garage/extras.ts';
import { carOf } from './garage/index.ts';
import { rimOf } from './garage/wheels.ts';
import { carries, cleaned, cogLimits, electric, GEARS, gearSpeeds, gearsOf, MOTORS, tallest, ownOf, PARTS, offered, power, rebuilt, SLIDERS, tippy, type Part, type Slider, type Upgrades } from './upgrades.ts';
import { CHASSIS } from './engine/design.ts';
import type { Vehicle } from './vehicles.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TABS = [['drive', 'Drive'], ['power', 'Engine'], ['gears', 'Gearbox'], ['grip', 'Tires and brakes'], ['ride', 'Suspension'], ['set', 'Wheel angles'], ['frame', 'Frame and weight'], ['body', 'Body parts'], ['wheels', 'Wheels'], ['paint', 'Paint'], ['marks', 'Lamps and lettering'], ['inside', 'Interior']] as const;
type Tab = (typeof TABS)[number][0];
type Look = 'body' | 'wheels' | 'paint' | 'marks' | 'inside';
const LOOKS: readonly Tab[] = ['body', 'wheels', 'paint', 'marks', 'inside'];
const MARKS: Paintwork[] = ['decals', 'disc', 'lamps', 'tails', 'plates', 'tint', 'glassy'];
type Color = keyof typeof TINTS;
const WHERE: Record<Exclude<Tab, 'drive' | Look>, (Part | Slider)[]> = { power: ['engine', 'nitro', 'hybrid'], gears: ['final', 'range', 'gearbox', 'diff', 'spread'], grip: ['tires', 'discs', 'brakeF'], ride: ['kit', 'height', 'spring', 'springR', 'damping', 'barF', 'barR'], set: ['camberF', 'camberR', 'toeR', 'spacers', 'steerFast'], frame: ['weight', 'cage', 'wing'] };
const SIZES: Slider[] = ['tireSize', 'tireWide'];
/** Ready-made sets, as a place to start from. */
const SETS: [string, Upgrades][] = [
  ['Street', { engine: 'chip', gearbox: 'quick', tires: 'sport', height: -15, spring: 120, damping: 110 }],
  ['Track', { engine: 'cams', gearbox: 'race', diff: 'sport', tires: 'slick', height: -30, spring: 160, damping: 135, barF: 150, barR: 150, weight: -8 }],
  ['Time attack', { engine: 'turbo', gearbox: 'race', diff: 'sport', tires: 'slick', discs: 'carbon', cage: 'full', height: -35, spring: 175, damping: 145, barF: 150, barR: 150, camberF: -3, camberR: -2, spacers: 20, wing: 150, weight: -10 }],
  ['Drift', { engine: 'cams', gearbox: 'race', diff: 'locked', tires: 'drift', height: -15, spring: 130, damping: 120, barR: 160 }],
  ['Off-road', { engine: 'chip', diff: 'sport', tires: 'rough', height: 40, spring: 90, damping: 110, barF: 60, barR: 60 }],
  ['Desert', { engine: 'cams', gearbox: 'quick', diff: 'sport', tires: 'rough', tireSize: 120, kit: 'travel', damping: 120 }],
  ['Rock crawler', { engine: 'cams', range: 'four', diff: 'locked', tires: 'rough', tireSize: 130, kit: 'portal', tail: 20, barF: 50, barR: 50 }],
  ['Monster', { engine: 'turbo', final: 130, diff: 'locked', tires: 'rough', tireSize: 150, tireWide: 150, kit: 'giant', tail: 20 }],
];
const GEAR_COLORS = ['#d24a3a', '#d98324', '#b39a1e', '#4f9a4a', '#2f8f9d', '#3f6fc4', '#7a57b8', '#b44e92'], tail = (tall: number) => tall - 10;
const SWATCHES = ['#c8160f', '#1f5fa8', '#e9e8e2', '#1c1e21', '#8d9399', '#2f7a45', '#e2700f', '#f0b90b', '#1f9d9a', '#6b3f94', '#d8568f', '#5a3a22'];

const same = (a: Upgrades, b: Upgrades) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, n]) => JSON.stringify(b[k as Part]) === JSON.stringify(n));

export interface Hooks { turned(): void; button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; tune(u: Upgrades | undefined, done: boolean): void; style(s: Style | undefined): void; side(from: Side): void }
export type Side = 'front' | 'side' | 'rear' | 'wheel';
export class GarageView {
  private tab: Tab = 'drive'; private more: Upgrades = {}; private worn: Style = {}; private v?: Vehicle; private built = '';
  private hooks: Hooks;
  constructor(hooks: Hooks) {
    this.hooks = hooks;
    $('garageTabs').append(...TABS.map(([id, name]) => hooks.button(name, () => { this.tab = id; hooks.turned(); }, 'tab-' + id)));
    for (const [tab, keys] of Object.entries(WHERE)) $('tab-' + tab).append(...keys.flatMap(k => (k in PARTS ? this.choices(k as Part) : this.slider(k as Slider))));
    $('tab-drive').append(...this.slider('tail')); this.gears();
    $('tab-power').prepend(this.title('Ready-made'), this.row('sets', SETS.map(([name, u]) => hooks.button(name, () => hooks.tune(this.more.own ? { ...u, own: this.more.own } : u, true), name))), Object.assign(document.createElement('p'), { id: 'powerSays' }));
    const box = this.row('ownEngine', []), says = document.createElement('p'), open = document.createElement('button'); box.className = ''; says.id = 'ownSays'; box.append(says, hooks.button('Take it out', () => { const { own: _, ...rest } = this.more; hooks.tune(rest, true); }, 'out')); Object.assign(open, { type: 'button', id: 'ownOpen', className: 'worksOpen', textContent: 'Design an engine in the workshop' }); $('tab-power').prepend(box, open);
    $('tab-ride').append(Object.assign(document.createElement('p'), { id: 'tippy', className: 'warn', textContent: 'Set up like this, the car can tip over in a fast bend.' }));
    const tabOf = (k: Paintwork) => (WHEELWORK.includes(k) ? 'wheels' : MARKS.includes(k) ? 'marks' : 'paint'), work = (tab: string) => Object.entries(PAINTWORK).filter(([k]) => tabOf(k as Paintwork) === tab).flatMap(([k, p]) => this.options(k, p.name, p.of)), paints = (tab: string) => Object.entries(TINTS).filter(([k]) => (ROUND.includes(k as Color) ? 'wheels' : INNER.includes(k as Color) ? 'inside' : 'paint') === tab).flatMap(([k, t]) => this.colors(k as keyof typeof TINTS, t.name));
    $('tab-paint').append(...paints('paint').slice(0, 4), ...work('paint'), ...paints('paint').slice(4)); $('tab-marks').append(...this.number(), ...this.lettering(), ...work('marks')); $('tab-inside').append(...paints('inside'), Object.assign(document.createElement('p'), { className: 'about', id: 'insideSays', textContent: 'Press C in the game to sit inside.' })); $('tab-wheels').append(...SIZES.flatMap(k => this.slider(k)), ...this.rimSlider(), ...work('wheels'), ...paints('wheels'), Object.assign(document.createElement('p'), { className: 'about', textContent: 'The size of the tires changes how the car drives; the rims, the colors and the lines are only for the looks. How the rubber grips is under Tires.' }));
    $('sides').append(...(['front', 'side', 'rear', 'wheel'] as Side[]).map(s => hooks.button(s[0].toUpperCase() + s.slice(1), () => hooks.side(s), 'side-' + s)));
    $('tuneReset').onclick = () => { if (this.looks) { if (this.sized) hooks.tune({ ...this.more, tireSize: undefined, tireWide: undefined }, true); hooks.style(undefined); } else hooks.tune(undefined, true); };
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
  /** The rim is for the looks, so it is kept with the style and not with the tuning. */
  private rimSlider() {
    const label = document.createElement('label'), out = document.createElement('output'), input = document.createElement('input'), h = document.createElement('h2'), p = document.createElement('p');
    Object.assign(input, { type: 'range', id: 's-size', min: String(RIM.from), max: String(RIM.to), step: String(RIM.step) }); label.htmlFor = input.id; label.append('Rim size', out); h.append(label);
    p.textContent = 'A large rim leaves a flat tire around it, a small one a tall tire.'; p.className = 'about';
    input.oninput = () => { out.textContent = this.inches(Number(input.value)); }; input.onchange = () => { this.wear('size', input.value); input.blur(); };
    return [h, input, p];
  }
  /** Every gear by itself: its ratio, how fast it goes, and a picture of how they follow each other. */
  private gears() {
    const box = document.createElement('div'), chart = document.createElement('canvas'), rows = document.createElement('div'), says = document.createElement('p'); box.id = 'cogs'; chart.id = 'cogChart'; rows.id = 'cogRows'; says.className = 'about'; says.id = 'cogSays'; chart.setAttribute('role', 'img');
    const count = (by: number) => { const g = gearsOf(this.v!, this.more); this.cogs(by < 0 ? g.slice(0, -1) : [...g, g.at(-1)! * 0.8]); };
    box.append(this.title('Gears'), chart, says, rows, this.row('cogCount', [this.hooks.button('One gear less', () => count(-1), 'less'), this.hooks.button('One gear more', () => count(1), 'more'), this.hooks.button('Standard gears', () => this.hooks.tune({ ...this.more, cogs: undefined, spread: undefined }, true), 'own')])); $('tab-gears').prepend(box);
  }
  private cogs(list: number[], done = true) { this.hooks.tune({ ...this.more, cogs: list, spread: undefined }, done); }
  private showGears() {
    const v = this.v!, u = this.more, box = $('cogs'); box.hidden = electric(v); if (box.hidden) return; const g = gearsOf(v, u), { speeds, redline } = gearSpeeds(v, u, this.wheel.radius), rows = $('cogRows'), [low, high] = cogLimits(v), names = ['1st', '2nd', '3rd'];
    if (rows.children.length !== g.length || rows.dataset.of !== v.id) {
      rows.dataset.of = v.id; rows.replaceChildren(...g.map((_, i) => {
        const label = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output'), at = Math.log(high / low); label.className = 'cog'; name.textContent = `${names[i] ?? `${i + 1}th`} gear`;
        Object.assign(input, { type: 'range', id: `t-cog${i + 1}`, min: '0', max: '1000', step: '1' }); const read = () => { const all = gearsOf(this.v!, this.more); all[i] = high * Math.exp(-at * Number(input.value) / 1000); return all; }; // to the right: longer, and evenly
        input.oninput = () => this.cogs(read(), false); input.onchange = () => { this.cogs(read()); input.blur(); }; label.append(name, input, out); return label;
      }));
    }
    g.forEach((n, i) => { const row = rows.children[i], input = row.querySelector('input')!; if (document.activeElement !== input) input.value = String(Math.round(1000 * Math.log(high / n) / Math.log(high / low))); row.querySelector('output')!.textContent = `${n.toFixed(2)} · ${speeds[i].toFixed(0)} km/h`; });
    const press = $('cogCount').querySelectorAll('button'); press[0].disabled = g.length <= GEARS.least; press[1].disabled = g.length >= GEARS.most; press[2].setAttribute('aria-pressed', String(!u.cogs && u.spread === undefined));
    $('cogSays').textContent = `Each slider: left is a short gear that pulls hard, right a long one that goes fast. The speeds are those at ${redline.toLocaleString('en')} rpm${u.range && u.range !== 'stock' ? ', without the low range' : ''}; whether the engine is strong enough to get there is another matter.`;
    const c = $<HTMLCanvasElement>('cogChart'), wide = 640, tall = 220, k = c.getContext('2d')!, ink = getComputedStyle(box).color; c.width = wide; c.height = tall; const most = Math.max(...speeds) * 1.04, x = (s: number) => 44 + s / most * (wide - 60), y = (r: number) => tall - 34 - r * (tall - 54);
    k.font = '18px system-ui, sans-serif'; k.strokeStyle = k.fillStyle = ink; k.lineWidth = 1; k.globalAlpha = 0.25; k.beginPath(); for (const r of [0, 0.5, 1]) { k.moveTo(44, y(r)); k.lineTo(wide - 16, y(r)); } k.stroke();
    k.globalAlpha = 0.75; const step = [10, 20, 25, 50, 100].find(s => most / s <= 7) ?? 200; k.textAlign = 'center'; for (let s = 0; s <= most; s += step) k.fillText(String(s), x(s), tail(tall)); k.textAlign = 'right'; k.fillText('rpm', 38, y(1) + 6);
    let was = 0; g.forEach((_, i) => { k.globalAlpha = 0.25; k.setLineDash([4, 6]); k.lineWidth = 2; k.beginPath(); k.moveTo(x(0), y(0)); k.lineTo(x(was), y(was / speeds[i])); k.stroke(); k.setLineDash([]); k.globalAlpha = 1; k.lineWidth = 4; k.strokeStyle = GEAR_COLORS[i % GEAR_COLORS.length]; k.beginPath(); k.moveTo(x(was), y(was / speeds[i])); k.lineTo(x(speeds[i]), y(1)); k.stroke(); k.fillStyle = k.strokeStyle; k.textAlign = 'center'; k.fillText(String(i + 1), x(speeds[i]), y(1) - 7); k.strokeStyle = ink; was = speeds[i]; });
    c.setAttribute('aria-label', `Speed at the redline: ${speeds.map((s, i) => `gear ${i + 1} ${s.toFixed(0)} km/h`).join(', ')}`);
  }
  private number() {
    const i = document.createElement('input'), label = document.createElement('label'), h = document.createElement('h2'), off = this.hooks.button('No number', () => this.wear('number', ''), 'none'); Object.assign(i, { type: 'number', id: 's-number', min: '1', max: '99', inputMode: 'numeric' }); label.htmlFor = i.id; label.textContent = 'Race number on the doors'; h.append(label); i.onchange = () => { this.wear('number', i.value); i.blur(); }; const row = this.row('numberRow', [i, off]); return [h, row];
  }
  private lettering() {
    const i = document.createElement('input'), label = document.createElement('label'), h = document.createElement('h2'), off = this.hooks.button('Standard', () => this.wear('plate', ''), 'none'); Object.assign(i, { type: 'text', id: 's-plate', maxLength: 8, autocomplete: 'off', spellcheck: false }); label.htmlFor = i.id; label.textContent = 'Text on the number plate'; h.append(label); i.onchange = () => { this.wear('plate', i.value); i.blur(); }; return [h, this.row('plateRow', [i, off])];
  }
  private get wheel() { return carOf(this.v!.id, 'basic').wheels[0]; }
  private inches(percent: number) { return `${(2 * this.wheel.radius * 0.212 / 0.31 / 0.0254 * percent / 100).toFixed(1)} inch`; }
  /** Whether the tires have another size than the car's own. */
  get sized() { return this.tab === 'wheels' && SIZES.some(k => this.more[k] !== undefined); }
  private options(k: string, name: string, of: readonly (readonly [string, string, unknown?])[]) { return [this.title(name), this.row('s-' + k, of.map(([v, n]) => this.hooks.button(n, () => this.wear(k, v), v)))]; }
  private colors(k: keyof typeof TINTS, name: string) {
    const input = document.createElement('input'), row = this.row('c-' + k, SWATCHES.map(c => { const b = this.hooks.button('', () => this.wear(k, c), c); b.style.background = c; b.setAttribute('aria-label', `${name} ${c}`); return b; }));
    input.type = 'color'; input.setAttribute('aria-label', `${name}: any color`); input.onchange = () => { this.wear(k, input.value); input.blur(); }; row.append(input); if (!TINTS[k].own) row.prepend(this.hooks.button('As built', () => this.wear(k, ''), '')); row.className = 'swatches'; return [this.title(name), row];
  }
  private set(k: Part | Slider, v: string | number, done = true) { this.hooks.tune({ ...this.more, ...(k === 'engine' ? { own: undefined } : {}), [k]: v }, done); }
  private wear(k: string, v: string) { this.hooks.style({ ...this.worn, [k]: v }); }

  /** Shows what this car has. */
  show(v: Vehicle, more: Upgrades, worn: Style) {
    this.v = v; this.more = more; this.worn = worn;
    if (this.built !== v.id) { // an electric car has motors, and no gears to change
      const own = electric(v), engine = $('t-engine'), name = own ? 'Motors' : 'Engine';
      engine.previousElementSibling!.textContent = $('garageTabs').querySelector('[data-v=tab-power]')!.textContent = name;
      engine.replaceChildren(...(own ? MOTORS : PARTS.engine.of).map(([id, n, about]) => this.hooks.button(n, () => this.set('engine', id), id, about)));
    }
    if (this.built !== v.id) { this.built = v.id; const own = extrasFor(v.id); $('tab-body').replaceChildren(...(own.length > 3 ? [this.title('Ready-made kits'), this.row('kits', KITS.map(([name, about, kit]) => this.hooks.button(name, () => this.hooks.style(kitted(v.id, this.worn, kit)), name, about)))] : []), ...own.flatMap(k => this.options(k, EXTRAS[k].name, optionsFor(v.id, k))), Object.assign(document.createElement('p'), { textContent: own.length ? 'Parts bend and come off with the panel they sit on. Everything here fits this vehicle. Wings and splitters press the car down at speed, with realistic handling.' : 'There is nothing to add to this one.' })); }
    this.paint();
  }
  private paint() {
    const v = this.v; if (!v) return; const u = this.more, s = this.worn, press = (box: string, on: string) => { for (const b of document.querySelectorAll<HTMLElement>(`#${box} button`)) b.setAttribute('aria-pressed', String(b.dataset.v === on)); };
    press('garageTabs', 'tab-' + this.tab); for (const [id] of TABS) $('tab-' + id).hidden = id !== this.tab;
    document.getElementById('tune')!.classList.toggle('looks', this.looks); $('sides').hidden = !this.looks; if (this.tab === 'wheels') this.drawn();
    for (const id of ['rims', 'rims2', 'size', 'edge', 'wall']) $('s-' + id).hidden = ($('s-' + id).previousElementSibling as HTMLElement).hidden = isHeavy(v.id); // their wheels only take a color
    const rim = $<HTMLInputElement>('s-size'), size = Number(s.size ?? 100); rim.value = String(size); rim.previousElementSibling!.querySelector('output')!.textContent = this.inches(size); (rim.nextElementSibling as HTMLElement).hidden = rim.hidden;
    for (const [name, , kit] of KITS) document.querySelector(`#kits [data-v="${name}"]`)?.setAttribute('aria-pressed', String(wears(v.id, s, kit)));
    for (const k of Object.keys(PARTS) as Part[]) press('t-' + k, u[k] ?? PARTS[k].of[0][0]);
    for (const k of Object.keys(SLIDERS) as Slider[]) { const i = $<HTMLInputElement>('t-' + k), n = u[k] ?? ownOf(v, k), unit = SLIDERS[k].unit; i.value = String(n); i.previousElementSibling!.querySelector('output')!.textContent = k === 'tireSize' ? `${(this.wheel.radius * 2 * n).toFixed(0)} cm` : k === 'tireWide' ? `${Math.round(this.wheel.width * n / 100 * 200) * 5} mm` : `${n > 0 && SLIDERS[k].own === 0 ? '+' : ''}${n}${unit}`; }
    for (const k of [...Object.keys(PARTS), ...Object.keys(SLIDERS)] as (Part | Slider)[]) { const box = $('t-' + k), gone = !offered(v, k); box.hidden = (box.previousElementSibling as HTMLElement).hidden = gone; if (k in SLIDERS && box.nextElementSibling?.classList.contains('about')) (box.nextElementSibling as HTMLElement).hidden = gone; }
    $('garageTabs').querySelector<HTMLElement>('[data-v=tab-set]')!.hidden = v.id === 'tank';
    const own = u.own, box = $('ownEngine'); box.hidden = !own; $('ownOpen').hidden = !CHASSIS.includes(v.id); if (own) $('ownSays').textContent = `${own.name}: your own engine, ${power(v, u)} hp. A stage below would take its place.`;
    $<HTMLInputElement>('s-number').value = s.number ?? ''; $('numberRow').querySelector('button')!.setAttribute('aria-pressed', String(!s.number));
    for (const [name, set] of SETS) $('sets').querySelector(`[data-v="${name}"]`)!.setAttribute('aria-pressed', String(same(cleaned(v, u.own ? { ...set, own: u.own } : set), u)));
    for (const k of extrasFor(v.id)) press('s-' + k, s[k] ?? 'none');
    for (const [k, p] of Object.entries(PAINTWORK)) press('s-' + k, s[k as 'look'] ?? p.of[0][0]);
    for (const [k, t] of Object.entries(TINTS)) { const c = s[k as 'color'] ?? t.own; press('c-' + k, c); $('c-' + k).querySelector('input')!.value = c || s.color || TINTS.color.own; $('c-' + k).hidden = ($('c-' + k).previousElementSibling as HTMLElement).hidden = !colored(v.id, k as Color); }
    $<HTMLInputElement>('s-plate').value = s.plate ?? ''; $('plateRow').querySelector('button')!.setAttribute('aria-pressed', String(!s.plate)); const war = v.id === 'tank'; for (const t of ['tab-inside', 'tab-marks']) $('garageTabs').querySelector<HTMLElement>(`[data-v=${t}]`)!.hidden = war;
    for (const [id, gone] of [['decals', isHeavy(v.id)], ['tint', v.id === 'buggy'], ['glassy', v.id === 'buggy']] as const) $('s-' + id).hidden = ($('s-' + id).previousElementSibling as HTMLElement).hidden = gone;
    const hp = power(v, u), kg = Math.round(rebuilt(v, u).body.mass / 10) * 10; $('powerSays').textContent = `${hp} hp, ${kg.toLocaleString('en')} kg: ${Math.round(hp / kg * 1000)} hp per tonne`;
    for (const b of document.querySelectorAll<HTMLElement>('#t-kit button')) b.hidden = !carries(v, b.dataset.v!);
    $('tippy').hidden = !tippy(v, u); $<HTMLInputElement>('t-tireSize').max = String(tallest(u)); this.showGears();
    $('garageTabs').querySelector<HTMLElement>('[data-v=tab-gears]')!.textContent = electric(v) ? 'Gearing' : 'Gearbox';
  }
  /** Whether the tab shown is about looks; the button at the bottom clears only that side. */
  get looks() { return LOOKS.includes(this.tab); }
  private pictures = false;
  /** A small picture of every wheel on its button, made from the wheel itself the first time they are shown. */
  private drawn() {
    if (this.pictures) return; this.pictures = true;
    for (const b of document.querySelectorAll<HTMLElement>('#s-rims button')) {
      const c = document.createElement('canvas'), n = c.width = c.height = 96, g = c.getContext('2d')!; g.translate(n / 2, n / 2); g.scale(n / 0.63, -n / 0.63); g.fillStyle = '#1b1c1e'; g.beginPath(); g.arc(0, 0, 0.31, 0, 7); g.fill(); g.fillStyle = '#3b3e42'; g.beginPath(); g.arc(0, 0, 0.205, 0, 7); g.fill();
      const which = b.dataset.v === 'none' ? 'ten' : b.dataset.v!, { face, edge } = rimOf(which), all = [face, edge].flatMap(({ pos, idx }) => Array.from({ length: idx.length / 3 }, (_, i) => idx.slice(i * 3, i * 3 + 3).map(k => pos.slice(k * 3, k * 3 + 3)))).map(t => ({ t, y: (t[0][1] + t[1][1] + t[2][1]) / 3 })).filter(o => o.y > -0.02).sort((a, b) => a.y - b.y);
      for (const { t: [p, q, r], y } of all) { const u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i]), m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m) || 1, s = m[1] < 0 ? -1 : 1, lit = Math.min(1, 0.32 + 3.2 * Math.max(0, y) + 0.45 * Math.max(0, s * (m[1] * 0.8 + m[0] * -0.35 + m[2] * 0.5) / l)); g.fillStyle = g.strokeStyle = `rgb(${lit * 226},${lit * 230},${lit * 234})`; g.lineWidth = 0.001; g.beginPath(); for (const v of [p, q, r]) g.lineTo(v[0], v[2]); g.closePath(); g.fill(); g.stroke(); }
      b.prepend(c);
    }
    for (const b of document.querySelectorAll<HTMLElement>('#s-edge button')) { const c = EDGE_COLORS[b.dataset.v!]; if (c) { const i = document.createElement('i'); i.style.background = c; b.prepend(i); } }
  }
}
