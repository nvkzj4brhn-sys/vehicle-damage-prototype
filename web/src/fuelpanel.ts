// What the page shows of the fuel: the switch, the gauge on the picture, the numbers in the panel, and the box beside a gas pump.
import type { Tank } from './fuel.ts';
import { BODY, EASE, type Ease } from './fire.ts';
import type { Stations } from './stations.ts';
import type { Stats } from './sim.ts';
import type { Snapshot, ToWorker } from './worker.ts';

const LOW = 0.15, DRY = 0.6; // share of the tank from which the gauge warns; L from which the engine sputters
const $ = (id: string) => document.getElementById(id)!;
const say = (id: string, text: string) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };
const far = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

const inCareer = () => typeof document !== 'undefined' && document.body.classList.contains('career'); // there R does not repair, and gas costs money
export const isDry = (s: Stats, electric: boolean) => s.fuel >= 0 && s.fuel < (electric ? 0.05 : DRY);
/** In words, like faults.ts. `station`: m to the next gas station. */
export function fuelFaults(s: Stats, t: Tank | undefined, station?: number, fire: ReturnType<typeof fireOf> = ''): string[] {
  if (!t || s.fuel < 0) return [];
  const list: string[] = fire ? [{ on: `Your car is on fire. ${inCareer() ? 'Wait for the fire truck.' : 'Repair puts it out and gives you a new one.'}`, out: 'Burnt out.', smokes: 'The battery is smoking: it may catch fire.' }[fire]] : [], next = station === undefined ? '' : ` Next gas station: ${far(station)}.`;
  if (s.fuel <= (t.electric ? 5e-4 * t.size : 1e-6)) list.push(`${t.electric ? 'Battery empty.' : 'Out of fuel.'}${next} ${inCareer() ? 'Press R for help.' : 'Repair also fills it up.'}`);
  else if (isDry(s, t.electric)) list.push(`${t.electric ? 'Battery nearly empty.' : 'Last drops of fuel: the engine sputters.'}${next}`);
  if (s.drips > 1e-5) { const min = s.fuel / s.drips / 60; list.push(`Fuel tank leaks: ${(s.drips * 60).toFixed(s.drips * 60 < 9.5 ? 1 : 0)} L a minute, ${min < 1 ? 'empty in less than a minute' : `empty in ${Math.round(min)} min`}.`); }
  return list;
}

/** Whether the first car burns, from the list of fire.ts. */
export function fireOf(list?: Float32Array): '' | 'on' | 'out' | 'smokes' { if (list) for (let i = 0; i < list[0]; i++) { const o = 1 + i * BODY; if (!list[o]) return list[o + 1] > 0 ? 'on' : list[o + 4] ? 'smokes' : list[o + 2] > 0.5 ? 'out' : ''; } return ''; }

export class FuelPanel {
  on = true; haste = 10; ease: Ease = 'sometimes'; brigade = true; low = false;
  private burnt = 0; private way = 0; private last = -1; private box: '' | 'near' | 'on' | 'full' = ''; private send: (m: ToWorker) => void;
  constructor(send: (m: ToWorker) => void) {
    this.send = send;
    try { this.on = localStorage.getItem('fuel') !== 'off'; const h = Number(localStorage.getItem('fuelHaste')); if ([1, 10, 30].includes(h)) this.haste = h; const e = localStorage.getItem('fire') as Ease; if (Object.hasOwn(EASE, e ?? '')) this.ease = e; this.brigade = localStorage.getItem('brigade') !== 'off'; } catch { /* private window */ }
    for (const s of document.querySelectorAll<HTMLInputElement>('.fuelOn')) s.onchange = () => this.set(s.checked, this.haste);
    for (const s of document.querySelectorAll<HTMLSelectElement>('.fuelHaste')) s.onchange = () => this.set(this.on, Number(s.value));
    for (const s of document.querySelectorAll<HTMLSelectElement>('.fireEase')) s.onchange = () => { this.ease = s.value as Ease; this.set(this.on, this.haste); };
    for (const s of document.querySelectorAll<HTMLInputElement>('.brigadeOn')) s.onchange = () => { this.brigade = s.checked; this.set(this.on, this.haste); };
    $('pumpGo').onclick = () => { this.press(); $('pumpGo').blur(); }; this.set(this.on, this.haste);
  }
  set(on: boolean, haste: number) {
    this.on = on; this.haste = haste; this.send({ type: 'fuel', on, haste }); this.send({ type: 'fire', ease: this.ease, brigade: this.brigade });
    for (const s of document.querySelectorAll<HTMLInputElement>('.fuelOn')) s.checked = on;
    for (const s of document.querySelectorAll<HTMLSelectElement>('.fuelHaste')) { s.value = String(haste); s.disabled = !on; }
    for (const s of document.querySelectorAll<HTMLSelectElement>('.fireEase')) { s.value = this.ease; s.disabled = !on; }
    for (const s of document.querySelectorAll<HTMLInputElement>('.brigadeOn')) { s.checked = this.brigade; s.disabled = !on || this.ease === 'never'; }
    try { localStorage.setItem('fuel', on ? 'on' : 'off'); localStorage.setItem('fuelHaste', String(haste)); localStorage.setItem('fire', this.ease); localStorage.setItem('brigade', this.brigade ? 'on' : 'off'); } catch { /* private window */ }
  }
  /** F, or the button in the box. Says whether there was a pump to use. */
  press() { if (this.box !== 'near' && this.box !== 'on') return false; this.send({ type: 'fill', on: this.box === 'near' }); return true; }

  /** `t`: the tank of the player's car. `live`: not in the replay. Returns what is to be said about faults. */
  update(s: Snapshot, t: Tank | undefined, live: boolean, x: number, y: number, stations?: Stations): string[] {
    const f = s.stats, on = !!t && f.fuel >= 0, own = s.fuel?.[0]; $('fuelRow').hidden = $('gauge').hidden = !on; if (!live) $('gauge').hidden = true;
    const box = this.box = on && live && own && own.pump >= 0 ? (own.on ? 'on' : f.fuel > 0.985 * t.size ? 'full' : 'near') : ''; $('pump').hidden = !box; document.body.dataset.pump = box; document.body.dataset.fuel = on ? f.fuel.toFixed(3) : '';
    this.low = on && f.fuel < LOW * t.size; if (!on) { this.last = -1; document.body.dataset.fire = ''; return []; }
    // What it uses, over the last kilometer or two; at first what such a car needs on average.
    const dt = f.time - this.last, v = Math.hypot(f.vx, f.vy), usual = t.electric ? 20 : t.size > 200 ? 32 : 8;
    if (this.last < 0 || dt < 0 || dt > 3) { this.way = 800; this.burnt = usual * 0.008; } else { const fade = Math.exp(-v * dt / 1500); this.way = this.way * fade + v * dt; this.burnt = this.burnt * fade + f.sips * dt; } this.last = f.time;
    const per100 = Math.min(999, this.burnt / Math.max(1, this.way) * 1e5), range = f.fuel / Math.max(0.5, per100 * this.haste) * 100, unit = t.electric ? 'kWh' : 'L', share = f.fuel / t.size, next = stations && stations.nearest(x, y, s.stirred);
    say('fuelName', t.electric ? 'Battery' : t.fuel); say('fuelLeft', f.fuel.toFixed(f.fuel < 9.95 ? 1 : 0)); say('fuelUnit', unit); say('fuelBurn', per100.toFixed(per100 < 9.95 ? 1 : 0)); say('fuelBurnUnit', unit); const runs = f.drips > 1e-5 ? f.fuel / f.drips / 60 : 0; // min
    say('fuelRangeName', runs ? 'Empty in' : 'Lasts for'); say('fuelRangeUnit', runs ? 'min' : 'km'); say('fuelRange', (runs || range) < 9.95 ? (runs || range).toFixed(1) : (runs || range).toFixed(0));
    const g = $('gauge'); g.classList.toggle('low', this.low || f.drips > 1e-5); g.classList.toggle('dry', f.fuel < 0.03 * t.size); g.classList.toggle('volts', t.electric); $('gaugeBar').style.width = `${(share * 100).toFixed(1)}%`;
    say('gaugeLeft', `${f.fuel.toFixed(f.fuel < 9.95 ? 1 : 0)} ${unit}`); const fire = document.body.dataset.fire = fireOf(s.flames); g.classList.toggle('fire', fire === 'on'); say('gaugeSays', fire === 'on' ? 'On fire!' : fire === 'out' ? 'Burnt out' : f.drips > 1e-5 ? 'Tank leaks' : this.low && next ? `Gas station: ${far(next.far)}` : '');
    if (box) {
      say('pumpName', t.electric ? 'Charging point' : `Gas pump: ${t.fuel}`); const cost = inCareer() ? box === 'on' ? `, ${document.body.dataset.fillCost ?? '$0'}` : `. $${t.electric ? '0.45 a kWh' : '1.85 a liter'}` : ''; say('pumpSays', (box === 'full' ? (t.electric ? 'The battery is full.' : 'The tank is full.') : box === 'on' ? `${f.fuel.toFixed(1)} of ${t.size} ${unit}` : `${f.fuel.toFixed(0)} of ${t.size} ${unit} in the ${t.electric ? 'battery' : 'tank'}`) + (box === 'full' ? '' : cost));
      const b = $('pumpGo') as HTMLButtonElement; b.hidden = box === 'full'; say('pumpGo', box === 'on' ? 'Stop (F)' : t.electric ? 'Charge (F)' : 'Fill up (F)');
    }
    return fuelFaults(f, t, next?.far, fire);
  }
}
