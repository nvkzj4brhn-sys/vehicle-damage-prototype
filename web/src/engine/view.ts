// The engine workshop: a window of its own in which an engine is designed, looked at and tried on the test bench. main.ts puts the finished one into the car.
import { isHeavy } from '../garage/heavy.ts';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FORMS } from '../garage/forms.ts';
import { bodyOf, carOf } from '../garage/index.ts';
import { Block, roomOf, seat } from '../motor.ts';
import type { Sound } from '../sound.ts';
import type { Upgrades } from '../upgrades.ts';
import { vehicleOf } from '../vehicles.ts';
import { alike, CHASSIS, CHOICES, cleanDesign, COLORS, IDEAS, isDesign, MEASURES, optionsOf, OWN, possible, ROOM, TABS, type ChoiceKey, type ColorKey, type EngineDesign, type MeasureKey, type Option, type Tab } from './design.ts';
import { estimate } from './estimate.ts';
import { apply, GROUPS, has, strengthened, suits, taken } from './packages.ts';
import { engineFor, fits, tooLarge } from './fit.ts';
import { voiceOf, type Result } from './model.ts';
import { buildEngine, type Engine } from './shape.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, SVG = 'http://www.w3.org/2000/svg';
const euro = (n: number) => `€${Math.round(n).toLocaleString('en')}`, num = (n: number) => Math.round(n).toLocaleString('en'), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const VIEWS = [['whole', 'Engine'], ['through', 'See inside'], ['apart', 'Taken apart'], ['car', 'In the car']] as const; type View = (typeof VIEWS)[number][0];
const SWATCHES = ['#b3261e', '#1f5fa8', '#e2700f', '#f0b90b', '#2f7a45', '#6b3f94', '#d7d9da', '#8d9295', '#1d1e20'];
const BREAKS: Record<string, string> = { block: 'The block cracked', gasket: 'The head gasket blew', crank: 'The crankshaft broke', rods: 'A connecting rod went through the block', pistons: 'A piston broke', wear: 'A piston seized in its cylinder', valves: 'A valve hit a piston', camDrive: 'The cam drive jumped', sump: 'It ran out of oil and seized', knock: 'Knock burnt a hole into a piston', turbo: 'The turbo flew apart' };
export interface Hooks { button(text: string, go: () => void, id: string, about?: string): HTMLButtonElement; sound: Sound; own(chassis: string): EngineDesign | undefined; more(chassis: string): Upgrades; install(chassis: string, d: EngineDesign): void; closed(): void }
interface Run { at: number; rpm: number; phase: 'up' | 'hold' | 'done' | 'broken'; worn: number; seen: number; says?: string }

export class Workshop {
  readonly dialog = $<HTMLDialogElement>('works');
  private hooks: Hooks; private chassis = 'sedan'; private d: EngineDesign = OWN.sedan; private r: Result = engineFor('sedan', OWN.sedan); private tab: Tab = 'chassis'; private view: View = 'whole'; private past: EngineDesign[] = []; private lastKey = '';
  private stage?: Stage; private run?: Run; private rpm = 0; private boost = 0; private running = false; private gas = false; private last = 0; private frame = 0; private kept: EngineDesign[] = []; private drawnTab = ''; private voice = ''; private redraw = 0;
  constructor(hooks: Hooks) {
    this.hooks = hooks; const { button } = hooks;
    try { const k = JSON.parse(localStorage.getItem('engines') ?? '[]'); if (Array.isArray(k)) this.kept = k.filter(isDesign).slice(0, 40).map(e => cleanDesign(e)); } catch { /* private window, or not ours */ }
    $('worksTabs').append(...TABS.map(([id, name]) => button(name, () => { this.tab = id; this.show(); $('worksPanel').scrollTop = 0; }, id)));
    $('worksViews').append(...VIEWS.map(([id, name]) => button(name, () => { this.view = id; this.stage?.look(id, this.chassis); this.show(); }, id)));
    $('worksClose').onclick = () => this.dialog.close(); this.dialog.addEventListener('close', () => this.shut());
    $('worksPut').onclick = () => { const d = this.d, c = this.chassis; if (!fits(c, d)) return; if (!alike(d, OWN[c])) this.keep(); this.dialog.close(); hooks.install(c, d); };
    $('worksKeep').onclick = () => { this.keep(); this.tab = 'chassis'; this.drawnTab = ''; this.show(); };
    $('worksUndo').onclick = () => { const was = this.past.pop(); if (was) { this.d = was; this.lastKey = ''; this.changed(); } };
    const name = $<HTMLInputElement>('worksName'); name.onchange = () => { this.d = cleanDesign({ ...this.d, name: name.value }, this.d); this.show(); };
    $('worksDyno').onclick = () => this.bench(); $('worksStart').onclick = () => { if (this.run?.phase === 'broken') this.run = undefined; if (this.run) this.run = undefined; this.running = !this.running; if (this.running) { this.rpm = Math.max(this.rpm, this.r.idle * 0.5); this.speak(); } this.show(); };
    const rev = $('worksRev'), hold = (on: boolean) => (e: Event) => { e.preventDefault(); this.gas = on; }; rev.addEventListener('pointerdown', e => { rev.setPointerCapture(e.pointerId); hold(true)(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) rev.addEventListener(t, hold(false)); rev.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') hold(true)(e); }); rev.addEventListener('keyup', hold(false)); rev.addEventListener('contextmenu', e => e.preventDefault());
    const chart = $('worksChart'), point = (e: PointerEvent) => { const b = chart.getBoundingClientRect(); this.chart(clamp((e.clientX - b.left) / b.width * 340 - 34, 0, 296) / 296); }; chart.addEventListener('pointermove', point); chart.addEventListener('pointerdown', point); chart.addEventListener('pointerleave', () => this.chart());
    this.dialog.addEventListener('keydown', e => e.stopPropagation());
  }
  private keep() { this.kept = [this.d, ...this.kept.filter(k => k.name !== this.d.name)].slice(0, 40); this.store(); this.drawnTab = ''; }
  private store() { try { localStorage.setItem('engines', JSON.stringify(this.kept)); } catch { /* private window */ } }
  get open() { return this.dialog.open; }
  /** Opens with the engine that is in this car, or with one like the car's own. */
  enter(chassis: string) {
    if (!CHASSIS.includes(chassis)) chassis = this.chassis; if (this.dialog.open) return; const own = this.hooks.own(chassis);
    if (chassis !== this.chassis || !this.past.length) { this.chassis = chassis; this.d = taken(chassis, this.hooks.more(chassis)); this.past = []; this.lastKey = ''; } this.dialog.showModal(); this.stage = new Stage($<HTMLCanvasElement>('worksView')); this.drawnTab = ''; this.run = undefined; this.running = false; this.rpm = 0; this.changed(); this.stage.look(this.view, this.chassis);
    this.last = performance.now(); const go = (now: number) => { if (!this.dialog.open) return; this.frame = requestAnimationFrame(go); this.tick(now); }; this.frame = requestAnimationFrame(go);
  }
  private shut() { cancelAnimationFrame(this.frame); this.stage?.dispose(); this.stage = undefined; this.running = false; this.run = undefined; this.gas = false; this.hooks.sound.hush(); this.hooks.closed(); }

  /** Another measure or part. While a slider moves, `key` keeps that one move in the history. */
  private set(k: keyof EngineDesign, v: string | number, key = '') {
    const next = cleanDesign({ ...this.d, [k]: v }, this.d); if (k === 'fuel' && v === 'diesel' && this.d.fuel !== 'diesel') Object.assign(next, { squeeze: Math.max(16.5, this.d.squeeze), mix: 1.35, limit: Math.min(this.d.limit, 4800) }); if (k === 'fuel' && v !== 'diesel' && this.d.fuel === 'diesel') Object.assign(next, { squeeze: Math.min(this.d.squeeze, 10), mix: 0.9, limit: Math.max(this.d.limit, 6000) });
    if (alike(next, this.d)) return; this.put(next, key);
  }
  private put(d: EngineDesign, key = '') { if (!key || key !== this.lastKey) { this.past.push(this.d); if (this.past.length > 60) this.past.shift(); } this.lastKey = key; this.d = d; this.changed(); }
  private changed() {
    this.r = engineFor(this.chassis, this.d); this.run = undefined; this.voice = ''; if (this.running) this.speak(); this.show(); clearTimeout(this.redraw); const make = () => { if (this.stage) { this.stage.put(this.d, this.chassis); this.stage.look(this.view, this.chassis, false); } }; if (this.stage?.engine) this.redraw = window.setTimeout(make, 60); else make();
  }
  private speak() { if (!this.voice) this.voice = this.hooks.sound.own('own ' + JSON.stringify(this.d), voiceOf(this.d, this.r)); return this.voice; }
  private bench() { this.running = false; this.run = this.run && this.run.phase !== 'done' && this.run.phase !== 'broken' ? undefined : { at: 0, rpm: this.r.idle, phase: 'up', worn: 0, seen: 0 }; if (this.run) this.speak(); this.show(); }

  private tick(now: number) {
    const dt = clamp((now - this.last) / 1000, 0, 0.05), r = this.r, run = this.run; this.last = now; let gas = 0;
    if (run && (run.phase === 'up' || run.phase === 'hold')) {
      gas = 1; run.at += dt; if (run.phase === 'up') { run.rpm += (r.redline - r.idle) / 6 * dt; if (run.rpm >= r.redline) { run.rpm = r.redline; run.phase = 'hold'; run.at = 0; } } else { run.rpm += (r.hpAt - run.rpm) * dt * 3; if (run.at > 4) run.phase = 'done'; }
      run.seen = Math.max(run.seen, run.rpm); this.rpm = run.rpm; run.worn += r.frail * (run.rpm / r.redline) ** 3 * dt * 1.5;
      if (run.worn >= 1) { const worst = r.loads.filter(l => l.id !== 'heat').reduce((a, b) => (b.share > a.share ? b : a)); run.phase = 'broken'; run.says = `${BREAKS[worst.id] ?? 'It broke'} at ${num(run.rpm)} rpm. It needs ${worst.fix}.`; this.hooks.sound.bang(); this.stage?.smoke(); }
      else if (run.phase === 'done') run.says = run.worn > 0.05 ? `It held, but ${Math.round(run.worn * 100)}% of its life went in this one run.` : r.heat > 1 ? 'It held, but the water boils after a while at full power.' : 'It held. Nothing is overloaded.';
      if (run.phase === 'done' || run.phase === 'broken') this.show(); this.chart(); this.says();
    } else if (this.running) {
      const most = r.redline, low = this.rpm < r.idle; gas = this.gas && this.rpm < most ? 1 : low ? clamp((r.idle - this.rpm) / 200 + 0.25, 0, 1) : 0; const x = clamp(this.rpm / r.redline * 7, 0, 6.999), i = Math.floor(x), full = r.eight[i] + (x - i) * (r.eight[i + 1] - r.eight[i]);
      this.boost += ((gas > 0.5 ? Math.min(1, this.rpm / Math.max(1, r.spool)) : 0) - this.boost) * Math.min(1, dt * 2.3 / Math.max(0.05, r.lag)); const torque = Math.max(gas * full * (1 - r.blown * (1 - this.boost)), low ? r.drag * 1.4 : 0) - r.drag * (0.35 + 0.65 * this.rpm / most);
      this.rpm = clamp(this.rpm + torque / (r.flywheel + 0.03) * 9.549 * dt, 0, most * 1.005); this.dial();
    } else if (this.rpm > 0) { this.rpm = Math.max(0, this.rpm - (400 + this.rpm * 2.4) * dt); this.dial(); }
    if (gas > 0 || this.rpm > 60) this.hooks.sound.bench(this.speak(), run?.phase === 'broken' ? 0 : this.rpm, gas); this.stage?.draw(dt, this.rpm, r, gas);
  }
  private dial() { $('worksRpm').textContent = this.rpm > 1 ? `${num(Math.round(this.rpm / 10) * 10)} rpm` : `${num(this.r.hp)} hp, ${num(this.r.torque)} N m`; }
  private says() {
    const run = this.run, r = this.r, p = $('worksSays'); if (run && (run.phase === 'up' || run.phase === 'hold')) { const q = r.curve.reduce((a, b) => (Math.abs(b.rpm - run.rpm) < Math.abs(a.rpm - run.rpm) ? b : a)); p.textContent = `${num(run.rpm)} rpm: ${num(q.hp)} hp, ${num(q.torque)} N m${q.boost > 0 ? `, ${q.boost.toFixed(2)} bar` : ''}`; p.className = ''; this.dial(); }
    else { p.textContent = run?.says ?? ''; p.className = run?.phase === 'broken' ? 'bad' : ''; this.dial(); }
  }

  // ---- What is written and drawn around it
  private show() {
    const { d, r } = this, v = vehicleOf(this.chassis), much = tooLarge(this.chassis, d), ok = much.every(n => !n), press = (box: string, on: string) => { for (const b of $(box).querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.v === on)); };
    if (this.stage) this.stage.cooling = this.tab === 'cooling'; press('worksTabs', this.tab); press('worksViews', this.view); const name = $<HTMLInputElement>('worksName'); if (document.activeElement !== name) name.value = d.name; $('worksBoost').hidden = d.blower === 'none'; $('worksFor').textContent = `for the ${v.name === 'SUV' ? v.name : v.name.toLowerCase()}`; $('worksPrice').textContent = euro(r.price);
    $<HTMLButtonElement>('worksUndo').disabled = !this.past.length; const put = $<HTMLButtonElement>('worksPut'); put.disabled = !ok; put.textContent = ok ? 'Put it in and drive' : 'Too large for this car'; const busy = !!this.run && (this.run.phase === 'up' || this.run.phase === 'hold'); $('worksDyno').textContent = busy ? 'Stop the test' : 'Test at full power'; $('worksStart').textContent = this.running ? 'Switch off' : 'Start the engine'; $('worksRev').hidden = !this.running;
    this.panel(); this.numbers(ok, much); this.chart(); this.says();
  }
  private panel() {
    const box = $('worksPanel'), { d } = this, parts = (Object.keys(CHOICES) as ChoiceKey[]).filter(k => CHOICES[k].tab === this.tab && possible(d, k)), sizes = (Object.keys(MEASURES) as MeasureKey[]).filter(k => (this.tab === 'quick' ? ['idle', 'limit', 'boost'].includes(k) : MEASURES[k].tab === this.tab) && possible(d, k)), key = [this.tab, ...parts.map(k => k + optionsOf(d, k).length), ...sizes, this.tab === 'quick' ? this.chassis + d.fuel : '', this.tab === 'chassis' ? this.chassis + this.kept.map(k => k.name).join() : '', d.cylinders].join('|');
    if (key !== this.drawnTab) { this.drawnTab = key; box.replaceChildren(...(this.tab === 'chassis' ? this.garage() : [...parts.flatMap(k => this.choice(k)), ...(this.tab === 'quick' ? this.quick() : []), ...sizes.flatMap(k => this.measure(k)), ...(this.tab === 'looks' ? (Object.keys(COLORS) as ColorKey[]).flatMap(k => this.color(k)) : [])])); if (this.tab === 'block') box.append(...box.querySelectorAll('.o-angle')); }
    for (const k of parts) { const now = (CHOICES[k].of as readonly Option[]).find(o => o[0] === d[k])!; for (const b of $('w-' + k).children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === d[k])); const p = $('w-' + k).nextElementSibling as HTMLElement; p.textContent = now[2]; p.hidden = !now[2]; }
    for (const k of sizes) { const i = $<HTMLInputElement>('w-' + k), m = MEASURES[k]; i.value = String(d[k]); i.previousElementSibling!.querySelector('output')!.textContent = `${k === 'spark' && d[k] > 0 ? '+' : ''}${d[k] >= 1000 ? num(d[k]) : d[k]}${m.unit}`; }
    if (this.tab === 'quick') { for (const g of GROUPS) for (const p of g.packs) document.querySelector(`#q-${g.id} [data-v="${p.id}"]`)?.setAttribute('aria-pressed', String(has(this.chassis, d, p))); $<HTMLButtonElement>('q-strong').disabled = this.r.loads.every(l => l.share <= 1); }
    if (this.tab === 'looks') for (const k of Object.keys(COLORS) as ColorKey[]) { for (const b of $('w-' + k).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === d[k])); $('w-' + k).querySelector('input')!.value = d[k]; }
    if (this.tab === 'chassis') for (const b of $('w-chassis').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === this.chassis));
  }
  /** Whole packages instead of single parts. */
  private quick() {
    const strong = this.hooks.button('Strengthen what is overloaded', () => { const d = strengthened(this.chassis, this.d); if (!alike(d, this.d)) this.put(d); }, 'strong', 'Finds the cheapest parts that hold'); strong.id = 'q-strong';
    return [this.para('Whole packages, starting from the engine the car comes with. Fine-tune every part of them on the other pages.'), this.set_('', [strong], 'set one'), ...GROUPS.filter(g => suits(this.d, g)).flatMap(g => [this.title(g.name), this.set_('q-' + g.id, g.packs.filter(p => !p.not?.(this.d)).map(p => this.hooks.button(p.name, () => { const d = apply(this.chassis, this.d, p); if (!alike(d, this.d)) this.put(d); }, p.id, p.about)))])];
  }
  private title(t: string) { const h = document.createElement('h2'); h.textContent = t; return h; }
  private para(t: string, c = 'about') { const p = document.createElement('p'); p.className = c; p.textContent = t; return p; }
  private set_(id: string, list: HTMLElement[], c = 'set') { const s = document.createElement('div'); s.className = c; if (id) s.id = id; s.append(...list); return s; }
  private choice(k: ChoiceKey) {
    const n = Number(this.d.cylinders); return [this.title(CHOICES[k].name), this.set_('w-' + k, optionsOf(this.d, k).map(o => { const price = o[3] * (o[4] ? n : 1), b = this.hooks.button(o[1], () => this.set(k, o[0]), o[0], price ? euro(price) : ''); return b; }), k === 'cylinders' ? 'set many' : 'set'), this.para('')];
  }
  private measure(k: MeasureKey) {
    const m = MEASURES[k], h = document.createElement('h2'), label = document.createElement('label'), i = document.createElement('input'), out = document.createElement('output'); Object.assign(i, { type: 'range', id: 'w-' + k, min: String(m.from), max: String(m.to), step: String(m.step) }); label.htmlFor = i.id; label.append(m.name, out); h.append(label); if (k === 'angle') h.className = i.className = 'o-angle';
    i.oninput = () => this.set(k, Number(i.value), k); i.onchange = () => { this.lastKey = ''; }; const p = this.para(m.about); if (k === 'angle') p.className += ' o-angle'; return [h, i, p];
  }
  private color(k: ColorKey) { const i = document.createElement('input'), row = this.set_('w-' + k, SWATCHES.map(c => { const b = this.hooks.button('', () => this.set(k, c), c); b.style.background = c; b.setAttribute('aria-label', `${COLORS[k].name} ${c}`); return b; }), 'swatches'); i.type = 'color'; i.setAttribute('aria-label', `${COLORS[k].name}: any color`); i.onchange = () => this.set(k, i.value); row.append(i); return [this.title(COLORS[k].name), row]; }
  private garage() {
    const { button } = this.hooks, load = (e: EngineDesign) => () => { this.put(e); }, sum = (e: EngineDesign) => { const r = engineFor(this.chassis, e); return `${r.litres.toFixed(1)} l, ${num(r.hp)} hp, ${euro(r.price)}${fits(this.chassis, e) ? '' : '. Too large here'}`; };
    return [this.title('Which car is it for?'), this.set_('w-chassis', CHASSIS.map(id => { const q = ROOM[id]; return button(vehicleOf(id).name, () => { const fresh = alike(this.d, OWN[this.chassis]) || (!!this.hooks.own(this.chassis) && alike(this.d, this.hooks.own(this.chassis)!)); this.chassis = id; if (fresh) this.d = taken(id, this.hooks.more(id)); this.lastKey = ''; this.changed(); this.stage?.look(this.view, id); }, id, `Room: ${q.map(n => (n / 10).toFixed(0)).join(' × ')} cm`); })),
      this.para('The electric limousine and the tank take no engine from here.'),
      ...(this.kept.length ? [this.title('Your engines'), ...this.kept.map(e => { const row = this.set_('', [button(e.name, load(e), e.name, sum(e)), button('Delete', () => { this.kept = this.kept.filter(k => k !== e); this.store(); this.show(); }, 'del')], 'mine'); row.lastElementChild!.setAttribute('aria-label', `Delete ${e.name}`); return row; })] : []),
      this.title('Start from'), this.set_('w-ideas', [button('The car’s own', load(OWN[this.chassis]), 'own', sum(OWN[this.chassis])), ...IDEAS.map(([name, about, e]) => button(name, load(e), name, `${about}. ${sum(e).split(', ').slice(1).join(', ')}`))], 'set one')];
  }
  private numbers(ok: boolean, much: number[]) {
    const { r, d } = this, v = vehicleOf(this.chassis), rest = { ...this.hooks.more(this.chassis), own: undefined }, now = ok ? estimate(v, { ...rest, own: d }) : undefined, was = estimate(v, rest), own = engineFor(this.chassis, OWN[this.chassis]), set = (id: string, text: string) => { $(id).textContent = text; };
    set('nHp', num(r.hp)); set('nHpAt', `at ${num(r.hpAt)} rpm`); set('nTorque', num(r.torque)); set('nTorqueAt', `at ${num(r.torqueAt)} rpm`); set('nLitres', r.litres.toFixed(2)); set('nPer', `${num(r.hp / r.litres)} hp per litre`); set('nKg', num(r.mass)); const more = Math.round(r.mass - own.mass); set('nKgMore', more ? `${Math.abs(more)} kg ${more > 0 ? 'more' : 'less'} than its own` : 'as its own');
    const facts: [string, string, boolean?][] = [['0 to 100 km/h', now ? `${now.hundred < 90 ? now.hundred.toFixed(1) + ' s' : 'never'} (own engine ${was.hundred < 90 ? was.hundred.toFixed(1) + ' s' : 'never'})` : 'does not fit'], ['Top speed', now ? `${num(now.top)} km/h (own ${num(was.top)})` : 'does not fit'], ...(r.lag ? [['Turbo', `awake from ${num(Math.round(r.spool / 50) * 50)} rpm, ${r.lag < 0.15 ? 'no delay' : r.lag.toFixed(1) + ' s delay'}`] as [string, string]] : []), ['Lasts', r.life < 1000 ? 'a few minutes' : `about ${num(r.life)} km`, r.life < 30000], ['Fuel', `${r.thirst.toFixed(1)} l per 100 km`], ['Shaking', r.shake < 0.35 ? 'hardly any' : r.shake < 0.9 ? 'a little' : r.shake < 1.7 ? 'noticeable' : 'strong'], ['Allowed on', r.clean === 'road' ? 'the road' : 'the track only']];
    $('worksFacts').replaceChildren(...facts.flatMap(([a, b, bad]) => { const t = document.createElement('dt'), e = document.createElement('dd'); t.textContent = a; e.textContent = b; if (bad) e.className = 'bad'; return [t, e]; }));
    const names = ['long', 'wide', 'high']; $('worksFit').replaceChildren(...r.size.map((n, i) => { const room = ROOM[this.chassis][i]; return this.bar(names[i], n / room, `${(n / 10).toFixed(0)} of ${(room / 10).toFixed(0)} cm`, 1.0001); })); $('worksTight').hidden = ok; $('worksTight').textContent = ok ? '' : `It is ${much.flatMap((n, i) => (n ? [`${Math.ceil(n / 10)} cm too ${names[i]}`] : [])).join(' and ')} for this car.`;
    $('worksLoads').replaceChildren(...[...r.loads].sort((a, b) => b.share - a.share).map(l => { const b = this.bar(l.name, l.share, `${Math.round(l.share * 100)}%`, 1.02); b.title = l.says; return b; }));
    const worst = r.loads.filter(l => l.share > 1.02).sort((a, b) => b.share - a.share), notes = [...worst.slice(0, 3).map(l => `${l.name}: too much (${l.says}). It needs ${l.fix}.`), ...r.notes]; $('worksNotes').replaceChildren(...notes.map(t => { const q = document.createElement('li'); q.textContent = t; return q; })); $('worksNotes').hidden = !notes.length;
    const n = Number(d.cylinders), bill = (Object.keys(CHOICES) as ChoiceKey[]).flatMap(k => { if (!possible(d, k)) return []; const o = (CHOICES[k].of as readonly Option[]).find(q => q[0] === d[k])!, p = o[3] * (o[4] ? n : ['block', 'crank', 'headMetal'].includes(k) ? 0.6 + 0.2 * r.litres : 1); return p > 0 ? [[`${CHOICES[k].name}: ${o[1]}`, p] as [string, number]] : []; }).sort((a, b) => b[1] - a[1]), rest2 = r.price - bill.reduce((a, b) => a + b[1], 0);
    $('worksBill').replaceChildren(...[...bill, ['Metal, casting and assembly', rest2] as [string, number]].flatMap(([a, p]) => { const t = document.createElement('dt'), e = document.createElement('dd'); t.textContent = a; e.textContent = euro(p); return [t, e]; }));
  }
  private bar(name: string, share: number, says: string, most: number) { const p = document.createElement('div'), a = document.createElement('span'), i = document.createElement('i'), b = document.createElement('b'), o = document.createElement('output'); p.className = 'gauge' + (share > most ? ' bad' : share > 0.9 ? ' near' : ''); a.textContent = name; b.style.width = `${Math.min(100, share / 1.25 * 100)}%`; o.textContent = says; i.append(b); p.append(a, i, o); return p; }

  /** Power and torque over the revs; dashed: the car's own engine. With `at` (0..1) the values there are read out. */
  private chart(at?: number) {
    const svg = $('worksChart'), { r } = this, own = engineFor(this.chassis, OWN[this.chassis]), run = this.run, seen = run && run.phase !== 'done' ? run.seen : Infinity, W = 296, H = 150, X = 34, Y = 12, wide = Math.max(r.redline, own.redline), tall = nice(Math.max(...[r, own].flatMap(q => [q.torque, q.hp])) * 1.06), x = (rpm: number) => X + rpm / wide * W, y = (n: number) => Y + H - n / tall * H, el = (tag: string, a: Record<string, string | number>, text?: string) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text !== undefined) e.textContent = text; return e; };
    const line = (q: Result, k: 'torque' | 'hp', c: string, to = Infinity) => el('path', { class: c, d: q.curve.filter(p => p.rpm > 250 && p.rpm <= to).map((p, i) => `${i ? 'L' : 'M'}${x(p.rpm).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('') }), out: Element[] = [];
    for (let i = 0; i <= 4; i++) { const n = tall * i / 4; out.push(el('path', { class: 'rule', d: `M${X} ${y(n)}H${X + W}` }), el('text', { x: X - 5, y: y(n) + 4, 'text-anchor': 'end' }, num(n))); } const step = wide > 8000 ? 2000 : wide > 3500 ? 1000 : 500; for (let n = 0; n <= wide; n += step) out.push(el('text', { x: x(n), y: Y + H + 15, 'text-anchor': 'middle' }, wide > 3500 ? String(n / 1000) : String(n)));
    out.push(line(own, 'torque', 'torque was'), line(own, 'hp', 'hp was'), line(r, 'torque', 'torque', seen), line(r, 'hp', 'hp', seen)); if (r.loads.some(l => l.id === 'turbo') || this.d.blower !== 'none') { const most = Math.max(0.1, ...r.curve.map(p => p.boost)); out.push(el('path', { class: 'boost', d: r.curve.filter(p => p.rpm > 250 && p.rpm <= seen).map((p, i) => `${i ? 'L' : 'M'}${x(p.rpm).toFixed(1)} ${(Y + H - p.boost / most * 26).toFixed(1)}`).join('') })); }
    if (seen !== Infinity) out.push(el('path', { class: 'now', d: `M${x(run!.rpm)} ${Y}V${Y + H}` })); if (at !== undefined && seen === Infinity) { const p = r.curve.reduce((a, b) => (Math.abs(b.rpm - at * wide) < Math.abs(a.rpm - at * wide) ? b : a)); out.push(el('path', { class: 'now', d: `M${x(p.rpm)} ${Y}V${Y + H}` }), el('circle', { cx: x(p.rpm), cy: y(p.torque), r: 3.5, class: 'torque' }), el('circle', { cx: x(p.rpm), cy: y(p.hp), r: 3.5, class: 'hp' })); $('worksRead').textContent = `${num(p.rpm)} rpm: ${num(p.hp)} hp, ${num(p.torque)} N m${p.boost ? `, ${p.boost.toFixed(2)} bar` : ''}`; } else $('worksRead').textContent = `Engine speed, ${wide > 3500 ? 'thousand ' : ''}rpm`;
    svg.replaceChildren(...out);
  }
}
const nice = (n: number) => { const p = 10 ** Math.floor(Math.log10(n)); return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 5, 6, 8, 10].find(k => k * p >= n)! * p; };

/** The studio: its own picture, made when the workshop opens and thrown away when it closes. */
class Stage {
  engine?: Engine; private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40); private controls: OrbitControls; private holder = new THREE.Group(); private car = new THREE.Group(); private ghost = ''; private view: View = 'whole'; private angle = 0; private open = 0; private canvas: HTMLCanvasElement; private env: THREE.WebGLRenderTarget; private puffs: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = []; private hot = 0; private bay: THREE.LineSegments; private goal?: { at: THREE.Vector3; to: THREE.Vector3 }; private calm = matchMedia('(prefers-reduced-motion:reduce)').matches; private wide = 0; private tall = 0; private seated = new THREE.Vector3();
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.gl.outputColorSpace = THREE.SRGBColorSpace; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.05; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFSoftShadowMap; this.scene.background = new THREE.Color('#23262a'); this.scene.fog = new THREE.Fog('#23262a', 6, 16);
    const pm = new THREE.PMREMGenerator(this.gl), room = new RoomEnvironment(); this.env = pm.fromScene(room, 0.03); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.75; pm.dispose(); room.dispose(); this.camera.up.set(0, 0, 1);
    const key = new THREE.DirectionalLight('#fff3e0', 2.6); key.position.set(2.2, 2.6, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 9 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.004; const rim = new THREE.DirectionalLight('#9fc4ff', 1.3); rim.position.set(-3, -2.5, 1.6); this.scene.add(key, rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 48), new THREE.MeshStandardMaterial({ color: '#34383d', roughness: 0.85, metalness: 0.1 })); floor.receiveShadow = true; floor.name = 'floor'; const grid = new THREE.GridHelper(12, 24, '#565c63', '#3f444a'); grid.rotation.x = Math.PI / 2; grid.position.z = 0.002; grid.name = 'grid'; this.bay = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#f7c600' })); this.scene.add(floor, grid, this.holder, this.car, this.bay);
    this.controls = new OrbitControls(this.camera, canvas); this.controls.enableDamping = true; this.controls.minDistance = 0.5; this.controls.maxDistance = 9; this.controls.maxPolarAngle = Math.PI * 0.62; this.controls.addEventListener('start', () => { this.goal = undefined; });
  }
  /** Whether the radiator is to be seen although the engine is looked at by itself. */
  cooling = false;
  private shown?: EngineDesign;
  put(d: EngineDesign, chassis: string) { this.shown = d; this.engine?.dispose(); this.engine = buildEngine(d); this.holder.add(this.engine.group); this.engine.through(this.view === 'through'); this.engine.apart(this.open); this.angle %= 720; this.engine.turn(this.angle); this.frameBay(chassis, d); }
  private frameBay(chassis: string, d: EngineDesign) { const [x, y, z] = ROOM[chassis].map(n => n / 1000), size = engineFor(chassis, d).size[2] / 1000; this.bay.scale.set(x, y, z); this.bay.position.set(0, 0, z / 2 - Math.min(0.3, size * 0.36)); (this.bay.material as THREE.LineBasicMaterial).color.set(fits(chassis, d) ? '#f7c600' : '#ff4a3c'); }
  /** Another way to look at it: `move` also takes the camera there. */
  look(view: View, chassis: string, move = true) {
    this.view = view; this.engine?.through(view === 'through'); const inside = view === 'car'; this.car.visible = this.bay.visible = inside; if (inside && this.ghost !== chassis) this.body(chassis);
    const F = FORMS[chassis], at = F ? [(F.engine.x[0] + F.engine.x[1]) / 2, F.engine.z[0] + 0.1] : [2.03, 0.72]; this.car.position.set(-at[0], 0, -at[1]); const low = this.engine ? Math.min(-0.24, new THREE.Box3().setFromObject(this.engine.group).min.z - 0.04) : -0.3; for (const n of ['floor', 'grid']) this.scene.getObjectByName(n)!.position.z = (inside ? -at[1] : view === 'apart' ? low - 0.4 : low) + (n === 'grid' ? 0.002 : 0);
    if (this.engine) { this.frameBay(chassis, this.shown!); this.sit(chassis, inside); }
    if (move || !this.goal) { if (!move) return; const long = this.engine ? Math.max(this.engine.size.x * 0.62, this.engine.size.z, this.engine.size.y) : 0.9, far = (inside ? (isHeavy(chassis) ? 6.4 : 4.4) : view === 'apart' ? long * 3.3 : long * 2.05) * Math.max(1, 1.25 / Math.max(0.5, this.camera.aspect)); this.goal = { at: new THREE.Vector3(...(inside ? [0.66, 0.6, 0.42] : view === 'through' ? [0.32, 0.86, 0.3] : [0.5, 0.74, 0.42]) as [number, number, number]).normalize().multiplyScalar(far), to: new THREE.Vector3(inside ? -0.5 : view === 'apart' ? 0.16 : -0.05, 0, inside ? 0.1 : view === 'apart' ? 0.02 : 0.08) }; if (this.calm || !this.camera.position.lengthSq()) { this.camera.position.copy(this.goal.at); this.controls.target.copy(this.goal.to); this.goal = undefined; } }
  }
  private body(chassis: string) {
    this.ghost = chassis; for (const o of [...this.car.children]) { ((o as THREE.Mesh).geometry).dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); o.removeFromParent(); }
    for (const m of bodyOf(chassis)) { if (m.part === 'engine' || !['paint', 'glass', 'trim', 'metal', 'plastic', 'lamp', 'light'].includes(m.kind)) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3)); g.setIndex(m.idx); g.computeVertexNormals(); const q = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: m.kind === 'paint' ? '#d8dde2' : '#8a939b', transparent: true, opacity: m.kind === 'paint' ? 0.1 : 0.06, depthWrite: false, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 })); this.car.add(q); }
  }
  /** In the car it sits where it does in the game: behind the radiator, before the cabin and under the hood. */
  private sit(chassis: string, inside: boolean) {
    this.seated.set(0, 0, 0); this.holder.scale.setScalar(1); const e = this.engine; if (!inside || !e) return; const open = this.open; e.apart(0); this.holder.position.set(0, 0, 0); this.holder.updateMatrixWorld(true); const block = new Block(carOf(chassis, 'fine')), rad = e.group.children.filter(o => o.userData.cooling); for (const o of rad) o.removeFromParent(); const m = seat(e.group, block, roomOf(chassis, bodyOf(chassis))); for (const o of rad) e.group.add(o); e.apart(open);
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(); m.decompose(at, turn, this.holder.scale); this.seated.copy(at.add(this.car.position)); this.holder.position.copy(this.seated); this.bay.position.x = this.seated.x; this.bay.position.z += this.seated.z;
  }
  smoke() { for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: i % 3 ? '#8d8f92' : '#3a3b3d', transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 })); m.position.set((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2, 0.05); this.scene.add(m); this.puffs.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.5), t: -i * 0.04 }); } }
  draw(dt: number, rpm: number, r: Result, gas: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; if (w !== this.wide || h !== this.tall) { this.wide = w; this.tall = h; this.gl.setPixelRatio(Math.min(2, devicePixelRatio)); this.gl.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.goal) { const k = 1 - Math.exp(-dt * 5); if (this.camera.position.lengthSq() < 0.01) this.camera.position.copy(this.goal.at); this.camera.position.lerp(this.goal.at, k); this.controls.target.lerp(this.goal.to, k); if (this.camera.position.distanceTo(this.goal.at) < 0.01) this.goal = undefined; }
    const e = this.engine; if (e) { e.cooling(this.cooling || this.view === 'car' || this.view === 'apart'); // far too fast to be seen, so it is shown some twenty times slower; standing still, an open engine is turned by hand
      const slow = rpm > 1 ? Math.min(900, 90 + rpm * 0.11) : !this.calm && this.view === 'through' ? 70 : 0; if (slow) { this.angle = (this.angle + slow * dt) % 720; e.turn(this.angle); }
      const to = this.view === 'apart' ? 1 : 0; if (Math.abs(to - this.open) > 0.001) { this.open += (to - this.open) * (this.calm ? 1 : 1 - Math.exp(-dt * 5)); e.apart(this.open); }
      this.hot += ((gas > 0.5 ? rpm / r.redline : 0) - this.hot) * Math.min(1, dt * (gas > 0.5 ? 0.45 : 0.25)); e.glow(this.hot * Math.min(1, r.hp / r.litres / 110)); const s = rpm > 60 && !this.calm ? Math.min(0.0035, 0.0012 * r.shake * (0.4 + gas)) : 0; this.holder.position.set(this.seated.x, this.seated.y + (Math.random() - 0.5) * s, this.seated.z + (Math.random() - 0.5) * s);
    }
    for (const p of this.puffs) { p.t += dt; p.m.visible = p.t > 0; if (p.t > 0) { p.m.position.addScaledVector(p.v, dt); p.m.scale.setScalar(1 + p.t * 4); (p.m.material as THREE.Material).opacity = Math.max(0, 0.5 - p.t * 0.2); } } if (this.puffs.length && this.puffs.every(p => p.t > 2.6)) { for (const p of this.puffs) { p.m.geometry.dispose(); (p.m.material as THREE.Material).dispose(); p.m.removeFromParent(); } this.puffs = []; }
    this.controls.update(dt); this.gl.render(this.scene, this.camera);
  }
  dispose() { this.engine?.dispose(); this.controls.dispose(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.dispose(); for (const q of [m.material].flat()) q.dispose(); } }); this.env.dispose(); this.gl.dispose(); }
}
