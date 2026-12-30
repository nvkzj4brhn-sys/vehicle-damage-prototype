// The setup screen of the crash test center: drag cars and obstacles on the plan, set their values in the panel. The same screen builds on the maps, see `MapSite`.
import { keepIn } from './land.ts';
import { angle, apart, AREA, BREAKABLE, clash, COLORS, compass, EXAMPLES, HIGHWAY, lookAhead, make, MOST_CARS, MOST_OBSTACLES, MOST_PIECES, NAMES, NEAR, outline, pieceCount, restore, RING, RINGS, shape, SIZES, TOP_SPEED, toPreset, turns, type Auto, type Item, type Kind, type Shape, type Size, type Outlook } from './center.ts';
import { KINDS } from './fleet.ts';
import type { Crossing, Foreseen } from './foresee.ts';
import type { Preset } from './presets.ts';
import { COATED, RED, WHITE } from './traffic.ts';
import type { Scene } from './scene.ts';
import { stand, turn, type CarFile } from './sim.ts';
import { MOST_BITS, MOST_BUILT, MOST_PUT, spaces, WHAT, type Height, type Taken } from './site.ts';
import { atOnce, forecast, gone, heedless, PARKED, REACH, type Meeting } from './forecast.ts';
import { VEHICLES } from './vehicles.ts';
import { behind } from './hitch.ts';
import { sizeOf, trailersFor } from './structures.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const HANDLE = 11, FINGER = 24; // px: the turning handle, and how near a click must be
const store = { get(k: string) { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } }, set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
/** A map to build on. `me`: the player's car as it stands there now, `other`: the car that belongs to the free drive. */
export interface MapSite {
  id: string; name: string; height: Height; half: number; keep: (x: number, y: number) => [number, number]; taken: () => Taken | undefined; me: Item; color: string; other?: { x: number; y: number; heading: number };
  /** Where there are roads: the way a car takes along the one beside it, if there is any. */
  way?: (i: Item) => [number, number][] | undefined;
  /** Whether others drive there, and the parked cars of a city: x, y, z and yaw. */
  busy?: boolean; stalls?: Float32Array;
  /** Asks who of the traffic gets in the way of those items. `n` comes back with the answer, see `foreseen`; `ends`: when each has run into something else, s. False: nobody can tell. */
  ask?: (n: number, items: Item[], me: Item, ends: (number | undefined)[]) => boolean;
  /** Shows all this and gives back what the cars are made of: the player's, the other one, those that were put there, then all trailers and what pulls them. */
  show: () => { cars: CarFile[]; tows: { behind: number }[] };
}
interface State { items: Item[]; past: Item[][]; settled: Item[]; chosen: number }
const copy = (items: Item[]): Item[] => items.map(i => ({ ...i }));

export class Planner {
  editing = false;
  /** The map that is built on, or none: the crash test center. */
  site?: MapSite;
  private rest = new Map<string, State>(); private held = new Set<string>(); private then = 0; // the plans of the other places; keys that move the view
  private items: Item[];
  private chosen = 0;               // place in items, or -1
  private past: Item[][] = [];      // for Undo
  private settled: Item[] = [];     // as after the last finished change
  private outlook: Outlook = {};
  private stale = true;             // the 3D picture needs the new places
  private above = true;
  private drag?: { what: 'move' | 'turn'; dx: number; dy: number; moved: boolean };
  private scene: Scene;
  private base: Preset;
  private car: (vehicle: string) => CarFile;

  constructor(scene: Scene, base: Preset, car: (vehicle: string) => CarFile) {
    this.scene = scene; this.base = base; this.car = car;
    const last = restore(store.get('setup'));
    this.items = last.length ? last : copy(EXAMPLES[0].items);
    this.settled = copy(this.items);
    for (const kind of Object.keys(NAMES) as Kind[]) $(HIGHWAY.includes(kind) ? 'highway' : BREAKABLE.includes(kind) ? 'breaks' : 'adds').append(this.button(NAMES[kind], () => this.add(kind), kind));
    $('undo').onclick = () => this.undo();
    $('clear').onclick = () => { this.items = this.items.filter(i => i.me); this.chosen = this.items.length - 1; this.commit(); };
    $('double').onclick = () => this.double();
    $('remove').onclick = () => this.remove();
    $('tilt').onclick = () => this.tilt();
    const list = $<HTMLSelectElement>('setups'), name = $<HTMLInputElement>('setupName');
    list.onchange = () => {
      const [from, key] = [list.value[0], list.value.slice(1)], items = from === 'e' ? EXAMPLES[Number(key)].items : from === 's' ? this.read(this.saved()[key]) : undefined;
      if (from === 's') name.value = key;
      if (!items) return;
      this.items = [...this.items.filter(i => i.me), ...copy(items)]; this.chosen = this.items.length ? 0 : -1; this.commit(); this.frameAll();
      $('forget').hidden = from !== 's';
    };
    $<HTMLFormElement>('saveSetup').onsubmit = e => {
      e.preventDefault();
      const key = name.value.trim(); if (!key) { name.focus(); return; }
      store.set(this.key2('setups'), { ...this.saved(), [key]: this.items.filter(i => !i.me) }); this.fillList('s' + key);
      $('savedNote').textContent = this.saved()[key] ? `Saved as "${key}" in this browser.` : 'This browser does not let the page save anything.';
    };
    $('forget').onclick = () => { const all = this.saved(); delete all[list.value.slice(1)]; store.set(this.key2('setups'), all); this.fillList(''); name.value = ''; $('savedNote').textContent = 'Deleted. The plan itself is unchanged.'; };
    this.fillList('');
    (window as any).plannerAt = (k: number) => { const i = this.items[k], r = $('view').getBoundingClientRect(), page = (p?: [number, number]) => p && [p[0] + r.left, p[1] + r.top]; return { middle: page(this.scene.toScreen(i.x, i.y)), handle: page(this.handle(i)) }; }; // for the browser test
    const stage = $('stage'), view = $('view');
    stage.addEventListener('pointerdown', e => { if (this.editing && e.target === view && e.isPrimary && e.button === 0) this.grab(e); }, { capture: true });
    addEventListener('pointermove', e => { if (this.drag && e.isPrimary) this.pull(e); else if (this.editing && e.target === view && e.pointerType === 'mouse' && !e.buttons) view.style.cursor = this.handleAt(e) ? 'grab' : this.itemAt(e) >= 0 ? 'move' : ''; });
    addEventListener('keyup', e => this.held.delete(e.code)); addEventListener('blur', () => this.held.clear());
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (!this.drag) return; const { moved } = this.drag; const { what } = this.drag; this.drag = undefined; this.scene.holdCamera(false); if (moved && what === 'move') this.align(this.items[this.chosen]); if (moved) this.commit(); });
  }
  private saved(): Record<string, unknown> { const s = store.get(this.key2('setups')); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; }
  private fillList(value: string) {
    const list = $<HTMLSelectElement>('setups'), group = (label: string, all: [string, string][]) => { const g = document.createElement('optgroup'); g.label = label; g.append(...all.map(([v, t]) => new Option(t, v))); return g; };
    const own = Object.keys(this.saved());
    list.replaceChildren(new Option(this.site && !own.length ? 'Nothing saved for this map yet' : 'Load a setup', ''), ...(this.site ? [] : [group('Examples', EXAMPLES.map((e, i) => ['e' + i, e.name]))]), ...(own.length ? [group('Saved by you', own.map(k => ['s' + k, k]))] : []));
    list.value = value; $('forget').hidden = value[0] !== 's';
  }
  private button(label: string, act: () => void, v: string) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = v; b.onclick = act; return b; }

  // ---- Changing the plan

  /** Where the plan of this place is kept: that of the crash test center as always, that of a map under its name. */
  private key2(what: 'setup' | 'setups', id = this.site?.id) { return id ? `${what}:${id}` : what; }
  /** What was stored, as far as it makes sense there. */
  private read(data: unknown, map = !!this.site) { return map ? restore(data, { half: this.site?.half ?? 1e5, cars: MOST_PUT, things: MOST_BUILT, red: false }).map(i => ({ near: i.kind === 'car' ? 40 : undefined, ...i, slide: i.kind === 'car' ? 0 : undefined })) : restore(data); }
  private keep() { store.set(this.key2('setup'), this.items.filter(i => !i.me)); }
  /** What the player has put on this map: everything but their own car. */
  placedOn(id: string): Item[] {
    if (this.site?.id === id) return this.items.filter(i => !i.me); let s = this.rest.get(id);
    if (!s) { const items = this.read(store.get(this.key2('setup', id)), true); this.rest.set(id, s = { items, past: [], settled: copy(items), chosen: -1 }); } return s.items.filter(i => !i.me);
  }
  get me() { return this.items.find(i => i.me); }
  private go(to?: MapSite) {
    const at = this.site?.id ?? '', id = to?.id ?? ''; if (at !== id) { if (id) this.placedOn(id); const s = this.rest.get(id)!; this.rest.set(at, { items: this.items, past: this.past, settled: this.settled, chosen: this.chosen }); Object.assign(this, s); } this.site = to;
    if (to) { this.items = [to.me, ...this.items.filter(i => !i.me)]; this.settled = copy(this.items); this.past = []; this.chosen = 0; } // their own car is wherever it has been driven to
    $('planHint').textContent = to ? matchMedia('(pointer:coarse)').matches ? 'Drag things to move them, the round handle turns them. Drag the ground to move the map.' : 'Drag things to move them, the round handle turns them. Drag the ground or press W A S D to move the map, scroll to zoom.' : this.hint; this.fillList(''); $<HTMLInputElement>('setupName').value = ''; $('savedNote').textContent = '';
  }
  private hint = $('planHint').textContent!;

  open(site?: MapSite) { this.go(site); this.editing = true; this.stale = true; this.then = performance.now(); this.frameAll(); this.show(); }
  /** What stands on the map is known now. A car that has been driven against something moves out of it. */
  know() { const me = this.me; if (!this.editing || !this.site || !me) return; if (this.stuck === undefined && this.blocked(me) !== undefined && this.past.length === 0) { this.settle(me); this.settled = copy(this.items); this.frameAll(); } this.show(); }
  /** The player's car is another one now. */
  anew(vehicle: string, trailer?: string) { const me = this.me; if (!me) return; Object.assign(me, { vehicle, trailer }); for (const list of [this.settled, ...this.past]) for (const i of list) if (i.me) Object.assign(i, { vehicle, trailer }); this.show(); }
  close() { this.editing = false; this.held.clear(); this.drag = undefined; this.scene.holdCamera(false); $('view').style.cursor = ''; const c = $<HTMLCanvasElement>('plan'); c.width = c.height = 0; }
  names() { return this.items.filter(i => i.kind === 'car').map(i => ({ name: `${COLORS[i.paint!][0]} car`, color: COLORS[i.paint!][1] })); }
  get aimed() { return !!this.outlook.hit; }
  get ready() { return this.items.some(i => i.kind === 'car') && !this.outlook.overlap && !this.stuck; }
  /** The finished setup, with a viewpoint that shows the first hit from the side. */
  preset(): Preset {
    const cars = this.items.filter(i => i.kind === 'car'), hit = this.outlook.hit;
    const aim: [number, number] = hit ? [hit.x, hit.y] : [mean(cars.map(c => c.x)), mean(cars.map(c => c.y))];
    const lead = (hit && [hit.a, hit.b].find(i => i.kind === 'car' && i.speed)) ?? cars.find(c => c.speed) ?? cars[0], a = angle(lead.dir);
    // Back far enough for whatever is close to the place of the crash by then.
    const near = Math.max(6, ...cars.map(c => { const t = hit?.t ?? 0, s = c.speed! / 3.6; return Math.hypot(c.x + s * t * Math.cos(angle(c.dir)) - aim[0], c.y + s * t * Math.sin(angle(c.dir)) - aim[1]); }).filter(d => d < 25)), far = 6 + near * 1.15;
    let side = [Math.sin(a), -Math.cos(a)]; if (side[1] > 0.01) side = [-side[0], -side[1]]; // from below on the plan, so left stays left
    return { ...toPreset(this.items, this.base), aim, camera: [side[0] * far - Math.cos(a) * far * 0.25, side[1] * far - Math.sin(a) * far * 0.25, far * 0.5] };
  }

  private commit() {
    const now = JSON.stringify(this.items);
    if (now !== JSON.stringify(this.settled)) { this.past.push(this.settled); if (this.past.length > 100) this.past.shift(); this.settled = copy(this.items); this.keep(); }
    this.show();
  }
  private meetings: Meeting[] = []; // on a map: who runs into whom
  private crossings: (Crossing & { a: Item })[] = []; private crowd?: number; private asked = 0; private later = 0; // the traffic in the way of those, how much of it there is, none known: still being looked at
  private stuck?: [Item, number]; // on a map: something that would stand inside a building or a tree, and what that is
  private changed() {
    this.stale = true; if (this.site) { this.outlook = { overlap: clash(this.items) }; this.stuck = undefined; for (const i of this.items) { const what = this.blocked(i); if (what !== undefined) { this.stuck = [i, what]; break; } } const { site } = this; this.meetings = this.outlook.overlap ? [] : forecast(this.items, site.height, site.keep, site.taken(), site.stalls && this.parked(site.stalls)); this.inquire(); } else { this.meetings = []; this.outlook = lookAhead(this.items); this.stuck = undefined; }
    this.tell();
  }
  /** Asks for the traffic, as soon as nothing has been moved for a moment. */
  private inquire() {
    const { site } = this; clearTimeout(this.later); this.crossings = []; this.crowd = undefined; this.asked++; if (!site?.ask || !this.ready || !this.items.some(atOnce)) return;
    this.later = window.setTimeout(() => { const items = this.items.filter(i => !i.me), me = this.me; if (!this.editing || this.site !== site || !me) return; if (!site.ask!(this.asked, items, me, items.map(i => this.meetings.find(m => m.a === i)?.t))) { this.crowd = 0; this.tell(); } }, 180);
  }
  /** The answer. */
  foreseen(f: Foreseen & { ask: number }) {
    if (f.ask !== this.asked || !this.editing) return; const items = this.items.filter(i => !i.me); this.crowd = f.cars + items.filter(i => i.speed && i.auto === 'road').length; this.crossings = f.crossings.map(c => ({ ...c, a: items[c.item] })); this.tell();
  }
  /** Who of the traffic that is. */
  private who(c: Crossing) {
    if (c.other !== undefined) return `the ${this.nameOf(this.items.filter(i => !i.me)[c.other]).toLowerCase()}`; if (c.paint === WHITE) return 'a police car'; if (c.paint === RED) return 'a fire engine';
    const id = KINDS[c.kind], name = ({ hatch: 'hatchback', suv: 'SUV', sports: 'sports car', limo: 'limousine', rally: 'rally car', buggy: 'dune buggy', proto: 'race car', muscle: 'muscle car', towtruck: 'tow truck' } as Record<string, string>)[id] ?? id; return `a ${COATED[c.paint]} ${name}`;
  }
  /** The parked cars, without those that make room for something that was put there. */
  private parked(stalls: Float32Array) { const out = new Set(spaces(stalls, this.items.filter(i => !i.me))); return out.size ? stalls.filter((_, k) => !out.has(k >> 2)) : stalls; }
  /** Whom or what it runs into, in words. */
  private meets(m: Meeting) { return m.what === 3 ? 'the water' : m.b ? m.b.me ? 'your car' : (m.b.kind === 'car' ? 'the ' : /^[aeiou]/i.test(NAMES[m.b.kind]) ? 'an ' : 'a ') + (m.b.kind === 'car' ? this.nameOf(m.b) : NAMES[m.b.kind]).toLowerCase() : WHAT[m.what!]; }
  private when(m: Meeting) { return m.t !== undefined ? `after ${m.t.toFixed(1)} s` : `after ${Math.round(m.far)} m`; }
  /** What is in the way there. Walls, poles and ramps may stand anywhere: they do not move. */
  private blocked(i: Item): number | undefined {
    const s = this.site, t = s?.taken(); if (!s || !t || (i.kind !== 'car' && i.kind !== 'dummy' && !BREAKABLE.includes(i.kind))) return; const z = i.z ?? s.height(i.x, i.y);
    for (const o of outline(i)) { const parts = Math.max(1, Math.ceil(o.b / 3)); for (let k = 0; k < parts; k++) { const v = o.b * ((2 * k + 1) / parts - 1), x = o.x - Math.sin(o.yaw) * v, y = o.y + Math.cos(o.yaw) * v, w = t.at({ ...o, x, y, b: o.b / parts }, i.z ?? s.height(x, y, z + 3)); if (w !== undefined) return w; } }
  }
  undo() {
    const was = this.past.pop(); if (!was) return;
    this.items = was; this.settled = copy(was); this.chosen = Math.min(this.chosen, was.length - 1); this.keep(); this.show();
  }
  private room(kind: Kind) { if (BREAKABLE.includes(kind) && pieceCount(this.items) >= (this.site ? MOST_BITS : MOST_PIECES)) return false; const car = kind === 'car'; return this.items.filter(i => !i.me && (i.kind === 'car') === car).length < (car ? this.site ? MOST_PUT : MOST_CARS : this.site ? MOST_BUILT : MOST_OBSTACLES); }
  /** Puts it as near to its own place as there is room. */
  private drop(item: Item) {
    if (!this.room(item.kind)) return;
    if (item.kind === 'car') { const used = new Set(this.items.map(i => (i.me ? 0 : i.paint))); while (used.has(item.paint)) item.paint = (item.paint! + 1) % MOST_CARS; }
    this.settle(item); this.items.push(item); this.chosen = this.items.length - 1; this.commit();
  }
  /** Moves it to the nearest place where nothing is in its way. */
  private settle(item: Item) {
    const { x, y } = item, others = this.items.filter(o => o !== item).flatMap(outline), far = (s: Shape, q: Shape) => Math.hypot(s.x - q.x, s.y - q.y) > Math.hypot(s.a, s.b) + Math.hypot(q.a, q.b) + 0.3;
    for (let k = 0; k < 400; k++) {
      const r = 0.8 * Math.sqrt(k), a = k * 2.4; [item.x, item.y] = this.limit(round(x + r * Math.cos(a)), round(y + r * Math.sin(a)));
      const own = outline(item); if (!others.some(q => own.some(s => !far(s, q) && apart(s, q) < 0.3)) && this.blocked(item) === undefined) return;
    }
    item.x = x; item.y = y; // no room anywhere near: then the player has to see to it
  }
  private limit(x: number, y: number): [number, number] { return this.site?.keep(x, y) ?? keepIn(false, AREA, x, y); }
  private add(kind: Kind) {
    const [x, y] = this.scene.middle, me = this.me; if (me) { const turned = Math.round(me.dir / 5) * 5; return this.drop(make(kind, x, y, (turned + (kind === 'car' || kind === 'ramp' ? 0 : kind === 'light' ? 270 : 180)) % 360, kind === 'car' ? { speed: 0, near: 40, paint: this.site?.other ? 2 : 1 } : {})); } this.drop(make(kind, x, y, kind === 'car' || kind === 'ramp' ? 90 : kind === 'light' ? 0 : 270));
  }
  private double() { const i = this.items[this.chosen]; if (i && !i.me) this.drop({ ...i, y: i.y - 3 }); }
  private remove() { if (this.chosen < 0 || this.items[this.chosen].me) return; this.items.splice(this.chosen, 1); this.chosen = Math.min(this.chosen, this.items.length - 1); this.commit(); }
  tilt() { this.above = !this.above; this.scene.planCamera(this.above, undefined, 0, this.site?.height); this.show(); }
  private frameAll() {
    const me = this.me; if (me && this.site) { const a = angle(me.dir); return this.scene.planCamera(this.above, [me.x + 12 * Math.cos(a), me.y + 12 * Math.sin(a)], 24, this.site.height); }
    const all = this.items.map(shape), xs = all.flatMap(s => [s.x - s.a, s.x + s.a]), ys = all.flatMap(s => [s.y - s.a, s.y + s.a]);
    const lo = [Math.min(...xs, 0), Math.min(...ys, 0)], hi = [Math.max(...xs, 0), Math.max(...ys, 0)];
    this.scene.planCamera(this.above, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], Math.max((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2 * 1.5) + 4);
  }
  /** Keys while planning; tells whether it was one of them. */
  key(e: KeyboardEvent): boolean {
    const i = this.items[this.chosen], step = e.shiftKey ? 1 : 0.1, k = e.key.toLowerCase();
    if (k === 'z' && (e.ctrlKey || e.metaKey)) { this.undo(); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false; if (this.site && /^Key[WASD]$/.test(e.code)) { this.held.add(e.code); return true; } if (!i) return false;
    const by: Record<string, [number, number]> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, step], arrowdown: [0, -step] };
    if (by[k]) { [i.x, i.y] = this.limit(round(i.x + by[k][0]), round(i.y + by[k][1])); delete i.z; }
    else if ((k === 'q' || k === 'e') && turns(i.kind)) i.dir = (i.dir + (k === 'e' ? 5 : 355)) % 360;
    else if (k === 'delete' || k === 'backspace') { this.remove(); return true; }
    else return false;
    this.commit(); return true;
  }

  // ---- The panel

  private nameOf(i: Item) {
    if (i.me) return 'Your car';
    if (i.kind === 'car') return `${COLORS[i.paint!][0]} car`;
    const same = this.items.filter(o => o.kind === i.kind);
    return same.length > 1 ? `${NAMES[i.kind]} ${same.indexOf(i) + 1}` : NAMES[i.kind];
  }
  private tell() {
    const { overlap, hit } = this.outlook, low = (i: Item) => (i.me ? 'your car' : 'the ' + this.nameOf(i).toLowerCase()), note = $('outlook'), n = this.items.length - 1;
    note.classList.toggle('bad', !this.ready);
    note.textContent = this.site ? overlap ? `${cap(low(overlap[0]))} and ${low(overlap[1])} overlap. Move them apart to drive.` : this.stuck ? `${cap(low(this.stuck[0]))} stands in ${WHAT[this.stuck[1]]}. Move it to drive.` : n ? [`${n} ${n > 1 ? 'things' : 'thing'} placed on this map.`, ...this.items.filter(heedless).map(i => { const m = this.meetings.find(m => m.a === i), c = this.crossings.find(c => c.a === i && !c.close); return c ? `${cap(low(i))} meets ${this.who(c)} from the traffic after ${c.t.toFixed(1)} s.` : `${cap(low(i))} ${m ? `hits ${this.meets(m)} ${this.when(m)}` : 'hits nothing'}.`; })].join('\n') : 'Add something, then drive.' : !this.items.some(i => i.kind === 'car') ? 'Add a car to start.' : overlap ? `${cap(low(overlap[0]))} and ${low(overlap[1])} overlap. Move them apart to start.`
      : hit ? `First hit after ${hit.t.toFixed(1)} s: ${low(hit.a)} and ${low(hit.b)}.` : 'Nothing gets hit this way. Aim a car at something.';
    if (this.editing) $<HTMLButtonElement>('crash').disabled = !this.ready; this.say();
  }
  private show() {
    this.changed();
    const i = this.items[this.chosen];
    $('items').replaceChildren(...this.items.map((o, k) => { const b = this.button(this.nameOf(o), () => { this.chosen = k; this.visit(o); this.show(); }, String(k)); b.setAttribute('aria-pressed', String(k === this.chosen)); if (o.kind === 'car') { const dot = document.createElement('i'); dot.style.background = o.me ? this.site!.color : COLORS[o.paint!][1]; b.prepend(dot); } return b; }));
    for (const b of [...$('adds').children, ...$('breaks').children, ...$('highway').children]) (b as HTMLButtonElement).disabled = !this.room((b as HTMLElement).dataset.v as Kind);
    $<HTMLButtonElement>('undo').disabled = !this.past.length; $<HTMLButtonElement>('clear').disabled = !this.items.some(i => !i.me);
    $('tilt').textContent = this.above ? 'See it at an angle' : 'See it from above';
    $('chosen').hidden = !i; if (!i) return;
    $<HTMLButtonElement>('double').disabled = !this.room(i.kind) || !!i.me; $<HTMLButtonElement>('remove').disabled = !!i.me; const map = !!this.site;
    $('chosenName').textContent = this.nameOf(i);
    const rows: HTMLElement[] = [];
    if (i.kind === 'car' && !i.me) { // what it is
      const l = document.createElement('label'), s = document.createElement('select'); s.append(...VEHICLES.map(v => new Option(v.name, v.id))); s.value = i.vehicle ?? 'sedan'; s.id = 'kindOfCar';
      s.onchange = () => { i.vehicle = s.value; if (!trailersFor(s.value).some(t => t.id === i.trailer)) i.trailer = undefined; this.commit(); $('kindOfCar').focus(); }; l.append('What it is', s); l.className = 'kind'; rows.push(l);
      const some = trailersFor(i.vehicle ?? 'sedan'); if (some.length) {
        const l = document.createElement('label'), s = document.createElement('select'); s.append(new Option('None', ''), ...some.map(t => new Option(t.name, t.id))); s.value = i.trailer ?? ''; s.id = 'trailerOfCar';
        s.onchange = () => { i.trailer = s.value || undefined; this.commit(); $('trailerOfCar').focus(); }; l.append('Trailer', s); l.className = 'kind'; rows.push(l);
      }
    }
    if (i.kind === 'car' && !map) rows.push(this.row(i, 'speed', 'Speed', 'km/h', 0, TOP_SPEED, 1));
    if (i.kind === 'car' && map && !i.me) rows.push(...this.habits(i));
    if (turns(i.kind)) rows.push(this.row(i, 'dir', i.kind === 'car' ? map && !i.speed ? 'Direction it points' : 'Direction it drives' : i.kind === 'ramp' ? 'Direction it rises' : i.kind === 'light' ? 'Direction its arm points' : 'Direction it faces', '°', 0, 359, 1));
    if (i.kind === 'car' && !map) rows.push(this.row(i, 'slide', 'Turned while driving', '°', -180, 180, 5, '0 is normal, 90 slides sideways, 180 goes backwards'));
    for (const [k, [label, unit, lo, hi, step]] of Object.entries(SIZES[i.kind]) as [Size, [string, string, number, number, number]][]) rows.push(this.row(i, k, label, unit, lo, hi, step));
    if (i.kind === 'car' && (!map || i.speed)) rows.push(this.choice('After a hit it', [[i.auto && i.auto !== 'line' ? 'Stops' : 'Brakes', !i.rolls], [i.auto && i.auto !== 'line' ? 'Drives on' : 'Rolls on', !!i.rolls]], k => { i.rolls = !!k; }));
    if (map) { $('values').replaceChildren(...rows); return; }
    const place = document.createElement('div'); place.className = 'place';
    for (const [k, label] of [['x', 'Right'], ['y', 'Up']] as const) { const l = document.createElement('label'); l.append(label, this.number(i, k, -AREA, AREA, 0.1, () => {}), 'm'); place.append(l); }
    rows.push(place);
    $('values').replaceChildren(...rows);
  }
  /** What a car on a map does: it stands there, drives in the traffic and keeps to its rules, or goes its own way as in the crash test center, whatever is there. */
  private habits(i: Item): HTMLElement[] {
    const roads = !!this.site?.way, busy = !!this.site?.busy, road = i.speed && i.auto === 'road', crash = heedless(i), ways: [string, boolean, () => void][] = [
      ['Stays parked', !i.speed, () => { i.speed = 0; }], ...(roads ? [[busy ? 'Joins the traffic' : 'Follows the road', !!road, () => { i.speed = i.speed && road ? i.speed : busy ? 130 : 80; i.auto = 'road'; this.align(i); }] as [string, boolean, () => void]] : []),
      ['Crash test', crash, () => { if (crash) return; i.speed = road || !i.speed ? 50 : i.speed; i.auto = 'line'; }]];
    const rows = [this.choice('What it does', ways.map(([t, on]) => [t, on]), k => ways[k][2](), road ? !this.site!.way!(i) ? 'No road is near enough, so it stays parked. Put it closer to one.' : busy ? 'Keeps to the rules: right-hand lane, speed limit, red lights, room for others' : 'Slower in bends and behind others' : crash ? 'Ignores roads, lights and everybody else' : '')]; if (!i.speed) return rows;
    if (road) { rows.push(this.row(i, 'speed', 'Speed, at most', 'km/h', 5, TOP_SPEED, 5)); return rows; }
    const p = document.createElement('p'); p.id = 'meets'; rows.push(p); this.say(i, p);
    rows.push(this.choice('Where it goes', [['Straight on', i.auto !== 'ring'], ['In a circle', i.auto === 'ring']], k => { if (k) { i.auto = 'ring'; i.ring ??= RING; } else if (i.auto === 'ring') i.auto = 'line'; }, i.auto === 'ring' ? 'To the left, all the time' : ''));
    if (i.auto !== 'ring') rows.push(this.choice('It sets off', [['At once', i.auto === 'line'], ['When you are near', !i.auto]], k => { i.auto = k ? undefined : 'line'; }, i.auto ? 'At full speed from the first moment, as in the crash test center' : 'From a standstill'));
    rows.push(this.row(i, 'speed', i.auto === 'ring' ? 'Speed, at most' : 'Speed', 'km/h', 5, TOP_SPEED, 5)); if (i.auto === 'ring') rows.push(this.row(i, 'ring', 'Width of the circle', 'm', RINGS[0], RINGS[1], 5)); if (!i.auto) rows.push(this.row(i, 'near', 'Drives off when you are this close', 'm', NEAR[0], NEAR[1], 5));
    return rows;
  }
  /** Tells in the panel whom the chosen car runs into. */
  private say(i = this.items[this.chosen], p = document.getElementById('meets')) {
    if (!p || !i || !this.site) return; const m = this.meetings.find(m => m.a === i), stays = m?.b?.me ? ', if you stay where you are' : m?.b && heedless(m.b) && !atOnce(m.b) ? ', if that has not set off by then' : '';
    p.textContent = m ? `It hits ${this.meets(m)} ${this.when(m)}${stays}.` : i.auto === 'ring' ? 'Nothing that stands still is in its way.' : `Nothing that stands still is in its way for ${REACH} m.`; p.classList.toggle('hits', !!m);
    const c = this.crossings.find(c => c.a === i), now = c ? cap(this.who(c)) + (c.other === undefined ? ' from the traffic' : '') : '', b = document.createElement('b'); b.className = c ? 'warns' : ''; if (!this.site.busy) return;
    b.textContent = !atOnce(i) ? 'Moving traffic can get in its way.' : c ? c.close ? `Close: ${this.who(c)}${c.other === undefined ? ' from the traffic' : ''} passes right beside it after ${c.t.toFixed(1)} s${c.brush ? ', and they may touch' : ''}.` : `Watch out: ${now.charAt(0).toLowerCase() + now.slice(1)} ${c.t > 5 ? 'will probably get' : 'gets'} in its way ${m?.t !== undefined ? 'first, ' : ''}after ${c.t.toFixed(1)} s.` : this.crowd === undefined ? 'Looking at the traffic …' : this.crowd ? 'No traffic gets in its way.' : ''; if (b.textContent) p.append(b);
  }
  /** Turns a car that is to follow the road into its direction, unless it nearly points there. */
  private align(i?: Item) { const w = i?.auto === 'road' ? this.site?.way?.(i) : undefined; if (!i || !w) return; const [a, b] = w.length > 2 ? [w[1], w[2]] : w, to = compass(Math.atan2(b[1] - a[1], b[0] - a[0])); if (Math.abs(((to - i.dir + 540) % 360) - 180) > 25) i.dir = Math.round(to) % 360; }
  /** Some buttons, one of which holds. */
  private choice(title: string, ways: [string, boolean][], pick: (which: number) => void, hint = '') {
    const box = document.createElement('div'), set = document.createElement('div'), label = document.createElement('b'); set.className = ways.length > 2 ? 'set three' : 'set two'; label.textContent = title; box.className = 'choice';
    ways.forEach(([t, on], k) => { const b = this.button(t, () => { pick(k); this.commit(); }, String(k)); b.setAttribute('aria-pressed', String(on)); set.append(b); }); box.append(label, set); if (hint) { const s = document.createElement('small'); s.textContent = hint; box.append(s); } return box;
  }
  /** Shows another place of the map. */
  look(x: number, y: number) { if (this.site) this.scene.planCamera(this.above, this.limit(x, y), 40, this.site.height); }
  /** Brings it into view, if it is somewhere else on the map. */
  private visit(i: Item) { if (!this.site) return; const [x, y] = this.scene.middle, d = Math.hypot(i.x - x, i.y - y); if (d > this.scene.away * 0.35) this.scene.planCamera(this.above, [i.x, i.y], 24, this.site.height); }
  private number(i: Item, k: 'x' | 'y' | 'dir' | 'speed' | 'slide' | 'near' | 'ring' | Size, lo: number, hi: number, step: number, also: (v: number) => void) {
    const n = document.createElement('input'); n.type = 'number'; n.min = String(lo); n.max = String(hi); n.step = String(step); n.value = String(i[k]); n.dataset.k = k;
    n.oninput = () => { const v = n.valueAsNumber; if (Number.isFinite(v) && v >= lo && v <= hi) { i[k] = v; also(v); this.changed(); } };
    n.onchange = () => { n.value = String(i[k]); this.finish(); };
    return n;
  }
  /** After typing or sliding: keeps the panel as it is, so that the focus stays. */
  private finish() {
    if (JSON.stringify(this.items) === JSON.stringify(this.settled)) return;
    this.past.push(this.settled); this.settled = copy(this.items); this.keep(); $<HTMLButtonElement>('undo').disabled = false;
  }
  private row(i: Item, k: 'dir' | 'speed' | 'slide' | 'near' | 'ring' | Size, label: string, unit: string, lo: number, hi: number, step: number, hint = '') {
    const box = document.createElement('div'), l = document.createElement('label'), side = document.createElement('span'), r = document.createElement('input');
    r.type = 'range'; r.min = String(lo); r.max = String(hi); r.step = String(step); r.value = String(i[k]); r.setAttribute('aria-label', label);
    const n = this.number(i, k, lo, hi, step, v => { r.value = String(v); });
    r.oninput = () => { i[k] = Number(r.value); n.value = r.value; this.changed(); }; r.onchange = () => this.finish();
    side.append(n, unit); l.append(label, side); box.append(l, r);
    if (hint) { const s = document.createElement('small'); s.textContent = hint; box.append(s); }
    return box;
  }

  // ---- Pointer

  private at(e: PointerEvent): [number, number] { const r = $('view').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  private scale(i: { x: number; y: number }) { const a = this.scene.toScreen(i.x - 0.5, i.y), b = this.scene.toScreen(i.x + 0.5, i.y); return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])); } // px per metre
  private handle(i: Item): [number, number] | undefined {
    if (!turns(i.kind)) return;
    const s = shape(i), a = angle(i.dir), far = Math.max(i.kind === 'car' ? sizeOf(i.vehicle).long / 2 + 1.2 : Math.min(Math.abs(Math.cos(a - s.yaw)) * s.a + Math.abs(Math.sin(a - s.yaw)) * s.b, 6) + 1.2, 44 / this.scale(i));
    return this.scene.toScreen(i.x + far * Math.cos(a), i.y + far * Math.sin(a));
  }
  private handleAt(e: PointerEvent) { const i = this.items[this.chosen], h = i && this.handle(i), [x, y] = this.at(e); return !!h && Math.hypot(h[0] - x, h[1] - y) < (e.pointerType === 'touch' ? FINGER : HANDLE + 4); }
  private itemAt(e: PointerEvent) {
    const p = this.scene.toGround(...this.at(e)); let best = -1, least = Infinity; if (!p) return -1;
    this.items.forEach((i, k) => {
      const s = shape(i), c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = p[0] - s.x, dy = p[1] - s.y, u = Math.abs(c * dx + n * dy) - s.a, v = Math.abs(c * dy - n * dx) - s.b;
      const off = Math.max(u, v), slack = (e.pointerType === 'touch' ? FINGER : 7) / this.scale(i);
      if (off < slack && off < least) { least = off; best = k; }
    });
    return best;
  }
  private grab(e: PointerEvent) {
    const p = this.scene.toGround(...this.at(e)); if (!p) return;
    if (this.handleAt(e)) this.drag = { what: 'turn', dx: 0, dy: 0, moved: false };
    else { const k = this.itemAt(e); if (k < 0) return; if (k !== this.chosen) { this.chosen = k; this.show(); } const i = this.items[k]; this.drag = { what: 'move', dx: i.x - p[0], dy: i.y - p[1], moved: false }; }
    (document.activeElement as HTMLElement | null)?.blur?.(); // so that keys go to the plan again
    this.scene.holdCamera(true);
  }
  private pull(e: PointerEvent) {
    const i = this.items[this.chosen], p = this.scene.toGround(...this.at(e)), d = this.drag!; if (!p || !i) return;
    if (d.what === 'move') { const [x, y] = this.limit(round(p[0] + d.dx), round(p[1] + d.dy)); if (x === i.x && y === i.y) return; i.x = x; i.y = y; delete i.z; }
    else { const dir = Math.round(compass(Math.atan2(p[1] - i.y, p[0] - i.x)) / 5) * 5 % 360; if (dir === i.dir) return; i.dir = dir; }
    d.moved = true; this.changed();
    for (const n of $('values').querySelectorAll<HTMLInputElement>('input[type=number]')) { const k = n.dataset.k as 'x' | 'y' | 'dir'; n.value = String(i[k]); const r = n.closest('div')!.querySelector<HTMLInputElement>('input[type=range]'); if (r) r.value = n.value; }
  }

  // ---- The picture

  /** Called for every picture while planning. */
  draw() {
    if (this.site) return this.build(this.site);
    if (this.stale) {
      this.stale = false;
      const p = toPreset(this.items, this.base), cars = [...p.cars!.map(c => c.vehicle!), ...p.tows!.map(t => t.trailer)].map(vehicle => ({ vehicle, car: this.car(vehicle) }));
      this.scene.setCars(cars); this.scene.place(p);
      const pos = new Float32Array(cars.reduce((n, { car: c }) => n + c.nodes.length * 3, 0)); let o = 0;
      const placed = p.cars!.map((c, k) => turn(cars[k].car, c.heading).map(([x, y, z]) => [x + c.x, y + c.y, z]));
      p.tows!.forEach((t, k) => placed.push(behind(cars[t.behind].car, placed[t.behind], cars[p.cars!.length + k].car, () => 0)));
      for (const list of placed) for (const at of list) for (const v of at) pos[o++] = v;
      this.scene.update(pos, new Float32Array(cars.reduce((n, { car: c }) => n + c.beams.length + c.struts.length, 0)), Array(cars.length * 4).fill(0), []);
    }
  }
  /** The same on a map: everything stands on the ground there. */
  private build(site: MapSite) {
    const now = performance.now(), dt = Math.min(0.1, (now - this.then) / 1000), on = (k: string) => +this.held.has('Key' + k), right = on('D') - on('A'), up = on('W') - on('S'), step = this.scene.away * 1.1 * dt; this.then = now; this.scene.glide(right * step, up * step, site.keep);
    if (!this.stale) return; this.stale = false;
    const { cars, tows } = site.show(), me = this.me!, list = [me, ...(site.other ? [site.other] : []), ...this.items.filter(i => i.kind === 'car' && !i.me)].map((i, k) => stand(cars[k], site.height, 'kind' in i ? { x: i.x, y: i.y, heading: angle(i.dir), z: i.z } : i)), n = list.length;
    tows.forEach((t, k) => list.push(behind(cars[t.behind], list[t.behind], cars[n + k], site.height)));
    const pos = new Float32Array(list.reduce((n, l) => n + l.length * 3, 0)); let o = 0; for (const l of list) for (const at of l) for (const v of at) pos[o++] = v;
    this.scene.update(pos, new Float32Array(cars.reduce((n, c) => n + c.beams.length + c.struts.length, 0)), Array(cars.length * 4).fill(0), []);
  }
  /** The way of a car that ignores everybody, up to what it hits, and how it stands then. */
  private course(g: CanvasRenderingContext2D, i: Item, at: (x: number, y: number) => [number, number], trace: (pts: [number, number][], close?: boolean) => void, both: (color: string, width: number) => void) {
    const m = this.meetings.find(m => m.a === i), ring = i.auto === 'ring', far = Math.max(3, m ? m.far : ring ? Math.PI * (i.ring ?? RING) : Math.max(60, i.speed! / 3.6 * 4)), n = ring ? 40 : 1, color = COLORS[i.paint!][1], spot = (d: number): [number, number] => { const q = gone(i, d); return [i.x + q.x, i.y + q.y]; };
    g.setLineDash([]); trace(Array.from({ length: n + 1 }, (_, k) => spot(far * k / n))); both(color, 2.5);
    const [ex, ey] = at(...spot(ring && !m ? far * 0.14 : far)), [bx, by] = at(...spot(ring && !m ? far * 0.13 : Math.max(0, far - 1))), t = Math.atan2(ey - by, ex - bx);
    g.beginPath(); for (const [u, v] of [[0, 0], [-11, 6], [-11, -6]]) g.lineTo(ex + u * Math.cos(t) - v * Math.sin(t), ey + u * Math.sin(t) + v * Math.cos(t)); g.closePath(); both(color, 1); g.fillStyle = color; g.fill(); if (!m) return;
    const s = shape({ ...i, x: m.at.x, y: m.at.y, dir: i.dir - m.at.turn * 180 / Math.PI }), c = Math.cos(s.yaw), q = Math.sin(s.yaw); g.setLineDash([5, 5]); trace([[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [s.x + c * a * s.a - q * b * s.b, s.y + q * a * s.a + c * b * s.b]), true); both(color, 1.5); g.setLineDash([]);
  }
  /** Ways, places of the first hit and handles, over the 3D picture. */
  overlay() {
    const c = $<HTMLCanvasElement>('plan'), dpr = Math.min(devicePixelRatio, 2), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!, at = (x: number, y: number) => this.scene.toScreen(x, y), { hit } = this.outlook;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round';
    const trace = (pts: [number, number][], close = false) => { g.beginPath(); for (const p of pts) g.lineTo(...at(...p)); if (close) g.closePath(); };
    const outline = (i: Item, dx = 0, dy = 0, grow = 0) => {
      const s = shape(i), co = Math.cos(s.yaw), si = Math.sin(s.yaw);
      trace(s.round ? Array.from({ length: 24 }, (_, k) => [s.x + dx + (s.a + grow) * Math.cos(k * Math.PI / 12), s.y + dy + (s.a + grow) * Math.sin(k * Math.PI / 12)])
        : [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [s.x + dx + co * p * (s.a + grow) - si * q * (s.b + grow), s.y + dy + si * p * (s.a + grow) + co * q * (s.b + grow)]), true);
    };
    const both = (color: string, width: number) => { g.strokeStyle = color === COLORS[2][1] ? '#1b1b1b' : '#ffffffd9'; g.lineWidth = width + 2.5; g.stroke(); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
    g.font = '700 14px "Barlow Semi Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = (text: string, x: number, y: number) => { const l = g.measureText(text).width + 12; g.fillStyle = '#f4f2ece6'; g.fillRect(x - l / 2, y - 10, l, 20); g.fillStyle = '#1b1b1b'; g.fillText(text, x, y + 0.5); };
    const cars = this.items.filter(i => i.kind === 'car');
    for (const i of cars) if (i.speed) { // the way until the first hit, or for two seconds
      if (this.site && heedless(i)) { this.course(g, i, at, trace, both); continue; } const a = angle(i.dir), auto = this.site && i.auto, far = auto ? 60 : i.speed / 3.6 * (hit ? hit.t : 2), x = Math.cos(a), y = Math.sin(a), end = Math.max(far, 3), r = (i.ring ?? RING) / 2, turned = (w: number): [number, number] => [i.x + r * (Math.sin(a + w) - y), i.y - r * (Math.cos(a + w) - x)];
      const way: [number, number][] = auto === 'ring' ? Array.from({ length: 41 }, (_, k) => turned(k * Math.PI / 20)) : (auto === 'road' && this.site!.way?.(i)) || [[i.x, i.y], [i.x + x * end, i.y + y * end]], [tip, tail] = auto === 'ring' ? [turned(0.9), turned(0.85)] : [way.at(-1)!, way.at(-2)!];
      g.setLineDash([]); trace(way); both(COLORS[i.paint!][1], 2.5);
      const [ex, ey] = at(...tip), [bx, by] = at(...tail), t = Math.atan2(ey - by, ex - bx);
      g.beginPath(); for (const [u, v] of [[0, 0], [-11, 6], [-11, -6]]) g.lineTo(ex + u * Math.cos(t) - v * Math.sin(t), ey + u * Math.sin(t) + v * Math.cos(t)); g.closePath(); both(COLORS[i.paint!][1], 1); g.fillStyle = COLORS[i.paint!][1]; g.fill();
      if (hit) { g.setLineDash([5, 5]); outline(i, x * far, y * far); both(COLORS[i.paint!][1], 1.5); g.setLineDash([]); }
    }
    const star = (to: { x: number; y: number }, color = '#f7c600') => { const [x, y] = at(to.x, to.y); g.beginPath(); for (let k = 0; k < 16; k++) { const r = k % 2 ? 5 : 11, a = k * Math.PI / 8; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } g.closePath(); both('#1b1b1b', 1.5); g.fillStyle = color; g.fill(); };
    if (hit) star(hit);
    for (const [k, m] of this.meetings.entries()) { if (m.b && this.meetings.some((o, q) => q < k && o.a === m.b && o.b === m.a)) continue; star(m); const [x, y] = at(m.x, m.y); label(`${this.nameOf(m.a)} hits ${this.meets(m).replace(/^the /, '')}, ${m.t !== undefined ? `${m.t.toFixed(1)} s` : `${Math.round(m.far)} m`}`, x, y - 24); }
    for (const c of this.crossings) { // whoever of the traffic gets in the way, and how they come there
      g.setLineDash([3, 6]); trace(c.way); both('#e2700f', 2.5); g.setLineDash([]); const s = c.shape, co = Math.cos(s.yaw), si = Math.sin(s.yaw); trace([[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [s.x + co * p * s.a - si * q * s.b, s.y + si * p * s.a + co * q * s.b]), true); both('#e2700f', 2.5);
      if (!c.close) star(c, '#ff8a1f'); const [x, y] = at(c.x, c.y); label(`${cap(this.who(c).replace(/^(a|the) /, ''))}${c.close ? ' passes close' : ' in the way'}, ${c.t.toFixed(1)} s`, x, y + 26);
    }
    for (const i of [...this.outlook.overlap ?? [], ...(this.stuck ? [this.stuck[0]] : [])]) { outline(i, 0, 0, 0.1); both('#d8261c', 3); }
    if (this.site) for (const i of this.items) { if (i !== this.items[this.chosen] && this.scale(i) < 14) { const [x, y] = at(i.x, i.y); g.beginPath(); g.arc(x, y, i.me ? 6 : 4, 0, 7); both(i.me ? '#0b63ce' : i.kind === 'car' ? COLORS[i.paint!][1] : '#e2700f', 2); g.fillStyle = '#fff'; g.fill(); } if (i.me) { const [x, y] = at(i.x, i.y); label('You', x, y + Math.max(20, 2.1 * this.scale(i))); } } // from far above even a wall is hard to find
    for (const i of cars) if (i.speed) { const [x, y] = at(i.x, i.y); label(this.site?.busy && i.auto === 'road' ? 'Traffic' : `${i.speed} km/h`, x, y + Math.max(20, 2.1 * this.scale(i))); }
    const i = this.items[this.chosen]; if (!i) return;
    outline(i, 0, 0, 0.25); both('#0b63ce', 2);
    if (this.site && i.kind === 'car' && i.speed && !i.auto && i.near) { g.setLineDash([6, 7]); trace(Array.from({ length: 60 }, (_, k) => [i.x + i.near! * Math.cos(k * Math.PI / 30), i.y + i.near! * Math.sin(k * Math.PI / 30)]), true); both('#0b63ce', 1.5); g.setLineDash([]); }
    const end = this.handle(i); if (!end) return;
    const [x, y] = at(i.x, i.y); g.beginPath(); g.moveTo(x, y); g.lineTo(...end); both('#0b63ce', 1.5);
    g.beginPath(); g.arc(end[0], end[1], HANDLE, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#0b63ce'; g.lineWidth = 3; g.stroke();
    const [hx, hy] = end; g.lineWidth = 2; g.beginPath(); g.arc(hx, hy, 5, -2.4, 1.6); g.stroke(); // a round arrow
    g.beginPath(); g.moveTo(hx + 3, hy + 1.8); g.lineTo(hx - 1.5, hy + 5); g.lineTo(hx + 3, hy + 8); g.closePath(); g.fillStyle = '#0b63ce'; g.fill();
  }
}

const round = (v: number) => Math.round(v * 10) / 10;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
