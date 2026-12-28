// Every gear by itself: its ratio on a slider, how fast it goes, and a picture of how they follow each other. In the garage and at the drag strip.
import { cogLimits, electric, GEARS, gearSpeeds, gearsOf, type Upgrades } from './upgrades.ts';
import type { Vehicle } from './vehicles.ts';

const GEAR_COLORS = ['#d24a3a', '#d98324', '#b39a1e', '#4f9a4a', '#2f8f9d', '#3f6fc4', '#7a57b8', '#b44e92'], tail = (tall: number) => tall - 10;
export interface CogHooks { button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; /** The ratios that were chosen; without any, those the car came with. */ set(cogs: number[] | undefined, done: boolean): void }
export class CogBox {
  readonly box = document.createElement('div'); private chart = document.createElement('canvas'); private rows = document.createElement('div'); private says = document.createElement('p'); private count = document.createElement('div'); private v?: Vehicle; private more: Upgrades = {}; private hooks: CogHooks; private slider: string;
  /** `id` tells its parts apart from those of another box on the same page. */
  constructor(id: string, slider: string, hooks: CogHooks) {
    this.hooks = hooks; this.slider = slider; const { box, chart, rows, says, count } = this; box.id = `${id}s`; box.className = 'cogs'; chart.id = `${id}Chart`; chart.className = 'cogChart'; rows.id = `${id}Rows`; says.className = 'about'; says.id = `${id}Says`; count.id = `${id}Count`; count.className = 'set cogCount'; chart.setAttribute('role', 'img');
    const by = (n: number) => { const g = gearsOf(this.v!, this.more); hooks.set(n < 0 ? g.slice(0, -1) : [...g, g.at(-1)! * 0.8], true); };
    count.append(hooks.button('One gear less', () => by(-1), 'less'), hooks.button('One gear more', () => by(1), 'more'), hooks.button('Standard gears', () => hooks.set(undefined, true), 'own')); box.append(chart, says, rows, count);
  }
  /** `radius`: of the wheels, m. */
  show(v: Vehicle, u: Upgrades, radius: number) {
    this.v = v; this.more = u; const { box, rows, chart: c } = this; box.hidden = electric(v); if (box.hidden) return; const g = gearsOf(v, u), { speeds, redline } = gearSpeeds(v, u, radius), [low, high] = cogLimits(v), names = ['1st', '2nd', '3rd'];
    if (rows.children.length !== g.length || rows.dataset.of !== v.id) {
      rows.dataset.of = v.id; rows.replaceChildren(...g.map((_, i) => {
        const label = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output'), at = Math.log(high / low); label.className = 'cog'; name.textContent = `${names[i] ?? `${i + 1}th`} gear`;
        Object.assign(input, { type: 'range', id: `${this.slider}${i + 1}`, min: '0', max: '1000', step: '1' }); const read = () => { const all = gearsOf(this.v!, this.more); all[i] = high * Math.exp(-at * Number(input.value) / 1000); return all; }; // to the right: longer, and evenly
        input.oninput = () => this.hooks.set(read(), false); input.onchange = () => { this.hooks.set(read(), true); input.blur(); }; label.append(name, input, out); return label;
      }));
    }
    g.forEach((n, i) => { const row = rows.children[i], input = row.querySelector('input')!; if (document.activeElement !== input) input.value = String(Math.round(1000 * Math.log(high / n) / Math.log(high / low))); row.querySelector('output')!.textContent = `${n.toFixed(2)} · ${speeds[i].toFixed(0)} km/h`; });
    const press = this.count.querySelectorAll('button'); press[0].disabled = g.length <= GEARS.least; press[1].disabled = g.length >= GEARS.most; press[2].setAttribute('aria-pressed', String(!u.cogs && u.spread === undefined));
    this.says.textContent = `Each slider: left is a short gear that pulls hard, right a long one that goes fast. The speeds are those at ${redline.toLocaleString('en')} rpm${u.range && u.range !== 'stock' ? ', without the low range' : ''}; whether the engine is strong enough to get there is another matter.`;
    const wide = 640, tall = 220, k = c.getContext('2d')!, ink = getComputedStyle(box).color; c.width = wide; c.height = tall; const most = Math.max(...speeds) * 1.04, x = (s: number) => 44 + s / most * (wide - 60), y = (r: number) => tall - 34 - r * (tall - 54);
    k.font = '18px system-ui, sans-serif'; k.strokeStyle = k.fillStyle = ink; k.lineWidth = 1; k.globalAlpha = 0.25; k.beginPath(); for (const r of [0, 0.5, 1]) { k.moveTo(44, y(r)); k.lineTo(wide - 16, y(r)); } k.stroke();
    k.globalAlpha = 0.75; const step = [10, 20, 25, 50, 100].find(s => most / s <= 7) ?? 200; k.textAlign = 'center'; for (let s = 0; s <= most; s += step) k.fillText(String(s), x(s), tail(tall)); k.textAlign = 'right'; k.fillText('rpm', 38, y(1) + 6);
    let was = 0; g.forEach((_, i) => { k.globalAlpha = 0.25; k.setLineDash([4, 6]); k.lineWidth = 2; k.beginPath(); k.moveTo(x(0), y(0)); k.lineTo(x(was), y(was / speeds[i])); k.stroke(); k.setLineDash([]); k.globalAlpha = 1; k.lineWidth = 4; k.strokeStyle = GEAR_COLORS[i % GEAR_COLORS.length]; k.beginPath(); k.moveTo(x(was), y(was / speeds[i])); k.lineTo(x(speeds[i]), y(1)); k.stroke(); k.fillStyle = k.strokeStyle; k.textAlign = 'center'; k.fillText(String(i + 1), x(speeds[i]), y(1) - 7); k.strokeStyle = ink; was = speeds[i]; });
    c.setAttribute('aria-label', `Speed at the redline: ${speeds.map((s, i) => `gear ${i + 1} ${s.toFixed(0)} km/h`).join(', ')}`);
  }
}
