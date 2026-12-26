// The setup screen of the crash test center: drag cars and obstacles on the plan, set their values in the panel.
import { angle, apart, AREA, BREAKABLE, COLORS, compass, EXAMPLES, HIGHWAY, lookAhead, make, MOST_CARS, MOST_OBSTACLES, MOST_PIECES, NAMES, pieceCount, restore, shape, SIZES, TOP_SPEED, toPreset, turns, type Item, type Kind, type Size, type Outlook } from './center.ts';
import type { Preset } from './presets.ts';
import type { Scene } from './scene.ts';
import { turn, type CarFile } from './sim.ts';
import { VEHICLES } from './vehicles.ts';
import { behind } from './hitch.ts';
import { sizeOf, trailersFor } from './structures.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const HANDLE = 11, FINGER = 24; // px: the turning handle, and how near a click must be
const store = { get(k: string) { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } }, set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
const copy = (items: Item[]): Item[] => items.map(i => ({ ...i }));

export class Planner {
  editing = false;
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
    $('clear').onclick = () => { this.items = []; this.chosen = -1; this.commit(); };
    $('double').onclick = () => this.double();
    $('remove').onclick = () => this.remove();
    $('tilt').onclick = () => this.tilt();
    const list = $<HTMLSelectElement>('setups'), name = $<HTMLInputElement>('setupName');
    list.onchange = () => {
      const [from, key] = [list.value[0], list.value.slice(1)], items = from === 'e' ? EXAMPLES[Number(key)].items : from === 's' ? restore(this.saved()[key]) : undefined;
      if (from === 's') name.value = key;
      if (!items) return;
      this.items = copy(items); this.chosen = this.items.length ? 0 : -1; this.commit(); this.frameAll();
      $('forget').hidden = from !== 's';
    };
    $<HTMLFormElement>('saveSetup').onsubmit = e => {
      e.preventDefault();
      const key = name.value.trim(); if (!key) { name.focus(); return; }
      store.set('setups', { ...this.saved(), [key]: this.items }); this.fillList('s' + key);
      $('savedNote').textContent = this.saved()[key] ? `Saved as "${key}" in this browser.` : 'This browser does not let the page save anything.';
    };
    $('forget').onclick = () => { const all = this.saved(); delete all[list.value.slice(1)]; store.set('setups', all); this.fillList(''); name.value = ''; $('savedNote').textContent = 'Deleted. The plan itself is unchanged.'; };
    this.fillList('');
    (window as any).plannerAt = (k: number) => { const i = this.items[k], r = $('view').getBoundingClientRect(), page = (p?: [number, number]) => p && [p[0] + r.left, p[1] + r.top]; return { middle: page(this.scene.toScreen(i.x, i.y)), handle: page(this.handle(i)) }; }; // for the browser test
    const stage = $('stage'), view = $('view');
    stage.addEventListener('pointerdown', e => { if (this.editing && e.target === view && e.isPrimary && e.button === 0) this.grab(e); }, { capture: true });
    addEventListener('pointermove', e => { if (this.drag && e.isPrimary) this.pull(e); else if (this.editing && e.target === view && e.pointerType === 'mouse' && !e.buttons) view.style.cursor = this.handleAt(e) ? 'grab' : this.itemAt(e) >= 0 ? 'move' : ''; });
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (!this.drag) return; const { moved } = this.drag; this.drag = undefined; this.scene.holdCamera(false); if (moved) this.commit(); });
  }
  private saved(): Record<string, unknown> { const s = store.get('setups'); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; }
  private fillList(value: string) {
    const list = $<HTMLSelectElement>('setups'), group = (label: string, all: [string, string][]) => { const g = document.createElement('optgroup'); g.label = label; g.append(...all.map(([v, t]) => new Option(t, v))); return g; };
    const own = Object.keys(this.saved());
    list.replaceChildren(new Option('Load a setup', ''), group('Examples', EXAMPLES.map((e, i) => ['e' + i, e.name])), ...(own.length ? [group('Saved by you', own.map(k => ['s' + k, k]))] : []));
    list.value = value; $('forget').hidden = value[0] !== 's';
  }
  private button(label: string, act: () => void, v: string) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = v; b.onclick = act; return b; }

  // ---- Changing the plan

  open() { this.editing = true; this.stale = true; this.frameAll(); this.show(); }
  close() { this.editing = false; this.drag = undefined; this.scene.holdCamera(false); $('view').style.cursor = ''; const c = $<HTMLCanvasElement>('plan'); c.width = c.height = 0; }
  names() { return this.items.filter(i => i.kind === 'car').map(i => ({ name: `${COLORS[i.paint!][0]} car`, color: COLORS[i.paint!][1] })); }
  get aimed() { return !!this.outlook.hit; }
  get ready() { return this.items.some(i => i.kind === 'car') && !this.outlook.overlap; }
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
    if (now !== JSON.stringify(this.settled)) { this.past.push(this.settled); if (this.past.length > 100) this.past.shift(); this.settled = copy(this.items); store.set('setup', this.items); }
    this.show();
  }
  private changed() { this.stale = true; this.outlook = lookAhead(this.items); this.tell(); }
  undo() {
    const was = this.past.pop(); if (!was) return;
    this.items = was; this.settled = copy(was); this.chosen = Math.min(this.chosen, was.length - 1); store.set('setup', was); this.show();
  }
  private room(kind: Kind) { if (BREAKABLE.includes(kind) && pieceCount(this.items) >= MOST_PIECES) return false; const car = kind === 'car'; return this.items.filter(i => (i.kind === 'car') === car).length < (car ? MOST_CARS : MOST_OBSTACLES); }
  /** Puts it as near to its own place as there is room. */
  private drop(item: Item) {
    if (!this.room(item.kind)) return;
    if (item.kind === 'car') { const used = new Set(this.items.map(i => i.paint)); while (used.has(item.paint)) item.paint = (item.paint! + 1) % MOST_CARS; }
    const { x, y } = item;
    for (let k = 0; k < 400; k++) {
      const r = 0.8 * Math.sqrt(k), a = k * 2.4; item.x = limit(round(x + r * Math.cos(a))); item.y = limit(round(y + r * Math.sin(a)));
      if (!this.items.some(o => apart(shape(item), shape(o)) < 0.3)) break;
    }
    this.items.push(item); this.chosen = this.items.length - 1; this.commit();
  }
  private add(kind: Kind) { const [x, y] = this.scene.middle; this.drop(make(kind, x, y, kind === 'car' || kind === 'ramp' ? 90 : kind === 'light' ? 0 : 270)); }
  private double() { const i = this.items[this.chosen]; if (i) this.drop({ ...i, y: i.y - 3 }); }
  private remove() { if (this.chosen < 0) return; this.items.splice(this.chosen, 1); this.chosen = Math.min(this.chosen, this.items.length - 1); this.commit(); }
  tilt() { this.above = !this.above; this.scene.planCamera(this.above); this.show(); }
  private frameAll() {
    const all = this.items.map(shape), xs = all.flatMap(s => [s.x - s.a, s.x + s.a]), ys = all.flatMap(s => [s.y - s.a, s.y + s.a]);
    const lo = [Math.min(...xs, 0), Math.min(...ys, 0)], hi = [Math.max(...xs, 0), Math.max(...ys, 0)];
    this.scene.planCamera(this.above, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], Math.max((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2 * 1.5) + 4);
  }
  /** Keys while planning; tells whether it was one of them. */
  key(e: KeyboardEvent): boolean {
    const i = this.items[this.chosen], step = e.shiftKey ? 1 : 0.1, k = e.key.toLowerCase();
    if (k === 'z' && (e.ctrlKey || e.metaKey)) { this.undo(); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey || !i) return false;
    const by: Record<string, [number, number]> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, step], arrowdown: [0, -step] };
    if (by[k]) { i.x = limit(round(i.x + by[k][0])); i.y = limit(round(i.y + by[k][1])); }
    else if ((k === 'q' || k === 'e') && turns(i.kind)) i.dir = (i.dir + (k === 'e' ? 5 : 355)) % 360;
    else if (k === 'delete' || k === 'backspace') { this.remove(); return true; }
    else return false;
    this.commit(); return true;
  }

  // ---- The panel

  private nameOf(i: Item) {
    if (i.kind === 'car') return `${COLORS[i.paint!][0]} car`;
    const same = this.items.filter(o => o.kind === i.kind);
    return same.length > 1 ? `${NAMES[i.kind]} ${same.indexOf(i) + 1}` : NAMES[i.kind];
  }
  private tell() {
    const { overlap, hit } = this.outlook, low = (i: Item) => 'the ' + this.nameOf(i).toLowerCase(), note = $('outlook');
    note.classList.toggle('bad', !this.ready);
    note.textContent = !this.items.some(i => i.kind === 'car') ? 'Add a car to start.' : overlap ? `${cap(low(overlap[0]))} and ${low(overlap[1])} overlap. Move them apart to start.`
      : hit ? `First hit after ${hit.t.toFixed(1)} s: ${low(hit.a)} and ${low(hit.b)}.` : 'Nothing gets hit this way. Aim a car at something.';
    if (this.editing) $<HTMLButtonElement>('crash').disabled = !this.ready;
  }
  private show() {
    this.changed();
    const i = this.items[this.chosen];
    $('items').replaceChildren(...this.items.map((o, k) => { const b = this.button(this.nameOf(o), () => { this.chosen = k; this.show(); }, String(k)); b.setAttribute('aria-pressed', String(k === this.chosen)); if (o.kind === 'car') { const dot = document.createElement('i'); dot.style.background = COLORS[o.paint!][1]; b.prepend(dot); } return b; }));
    for (const b of [...$('adds').children, ...$('breaks').children, ...$('highway').children]) (b as HTMLButtonElement).disabled = !this.room((b as HTMLElement).dataset.v as Kind);
    $<HTMLButtonElement>('undo').disabled = !this.past.length; $<HTMLButtonElement>('clear').disabled = !this.items.length;
    $('tilt').textContent = this.above ? 'See it at an angle' : 'See it from above';
    $('chosen').hidden = !i; if (!i) return;
    $<HTMLButtonElement>('double').disabled = !this.room(i.kind);
    $('chosenName').textContent = this.nameOf(i);
    const rows: HTMLElement[] = [];
    if (i.kind === 'car') { // what it is
      const l = document.createElement('label'), s = document.createElement('select'); s.append(...VEHICLES.map(v => new Option(v.name, v.id))); s.value = i.vehicle ?? 'sedan'; s.id = 'kindOfCar';
      s.onchange = () => { i.vehicle = s.value; if (!trailersFor(s.value).some(t => t.id === i.trailer)) i.trailer = undefined; this.commit(); $('kindOfCar').focus(); }; l.append('What it is', s); l.className = 'kind'; rows.push(l);
      const some = trailersFor(i.vehicle ?? 'sedan'); if (some.length) {
        const l = document.createElement('label'), s = document.createElement('select'); s.append(new Option('None', ''), ...some.map(t => new Option(t.name, t.id))); s.value = i.trailer ?? ''; s.id = 'trailerOfCar';
        s.onchange = () => { i.trailer = s.value || undefined; this.commit(); $('trailerOfCar').focus(); }; l.append('Trailer', s); l.className = 'kind'; rows.push(l);
      }
    }
    if (i.kind === 'car') rows.push(this.row(i, 'speed', 'Speed', 'km/h', 0, TOP_SPEED, 1));
    if (turns(i.kind)) rows.push(this.row(i, 'dir', i.kind === 'car' ? 'Direction it drives' : i.kind === 'ramp' ? 'Direction it rises' : i.kind === 'light' ? 'Direction its arm points' : 'Direction it faces', '°', 0, 359, 1));
    if (i.kind === 'car') rows.push(this.row(i, 'slide', 'Turned while driving', '°', -180, 180, 5, '0 is normal, 90 slides sideways, 180 goes backwards'));
    for (const [k, [label, unit, lo, hi, step]] of Object.entries(SIZES[i.kind]) as [Size, [string, string, number, number, number]][]) rows.push(this.row(i, k, label, unit, lo, hi, step));
    if (i.kind === 'car') {
      const set = document.createElement('div'), label = document.createElement('b'); set.className = 'set two'; label.textContent = 'After a hit it';
      for (const [t, on] of [['Brakes', false], ['Rolls on', true]] as const) { const b = this.button(t, () => { i.rolls = on; this.commit(); }, String(on)); b.setAttribute('aria-pressed', String(!!i.rolls === on)); set.append(b); }
      rows.push(label, set);
    }
    const place = document.createElement('div'); place.className = 'place';
    for (const [k, label] of [['x', 'Right'], ['y', 'Up']] as const) { const l = document.createElement('label'); l.append(label, this.number(i, k, -AREA, AREA, 0.1, () => {}), 'm'); place.append(l); }
    rows.push(place);
    $('values').replaceChildren(...rows);
  }
  private number(i: Item, k: 'x' | 'y' | 'dir' | 'speed' | 'slide' | Size, lo: number, hi: number, step: number, also: (v: number) => void) {
    const n = document.createElement('input'); n.type = 'number'; n.min = String(lo); n.max = String(hi); n.step = String(step); n.value = String(i[k]); n.dataset.k = k;
    n.oninput = () => { const v = n.valueAsNumber; if (Number.isFinite(v) && v >= lo && v <= hi) { i[k] = v; also(v); this.changed(); } };
    n.onchange = () => { n.value = String(i[k]); this.finish(); };
    return n;
  }
  /** After typing or sliding: keeps the panel as it is, so that the focus stays. */
  private finish() {
    if (JSON.stringify(this.items) === JSON.stringify(this.settled)) return;
    this.past.push(this.settled); this.settled = copy(this.items); store.set('setup', this.items); $<HTMLButtonElement>('undo').disabled = false;
  }
  private row(i: Item, k: 'dir' | 'speed' | 'slide' | Size, label: string, unit: string, lo: number, hi: number, step: number, hint = '') {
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
    if (d.what === 'move') { const x = limit(round(p[0] + d.dx)), y = limit(round(p[1] + d.dy)); if (x === i.x && y === i.y) return; i.x = x; i.y = y; }
    else { const dir = Math.round(compass(Math.atan2(p[1] - i.y, p[0] - i.x)) / 5) * 5 % 360; if (dir === i.dir) return; i.dir = dir; }
    d.moved = true; this.changed();
    for (const n of $('values').querySelectorAll<HTMLInputElement>('input[type=number]')) { const k = n.dataset.k as 'x' | 'y' | 'dir'; n.value = String(i[k]); const r = n.closest('div')!.querySelector<HTMLInputElement>('input[type=range]'); if (r) r.value = n.value; }
  }

  // ---- The picture

  /** Called for every picture while planning. */
  draw() {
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
      const a = angle(i.dir), far = i.speed / 3.6 * (hit ? hit.t : 2), x = Math.cos(a), y = Math.sin(a), end = Math.max(far, 3);
      g.setLineDash([]); trace([[i.x, i.y], [i.x + x * end, i.y + y * end]]); both(COLORS[i.paint!][1], 2.5);
      const [ex, ey] = at(i.x + x * end, i.y + y * end), [bx, by] = at(i.x, i.y), t = Math.atan2(ey - by, ex - bx);
      g.beginPath(); for (const [u, v] of [[0, 0], [-11, 6], [-11, -6]]) g.lineTo(ex + u * Math.cos(t) - v * Math.sin(t), ey + u * Math.sin(t) + v * Math.cos(t)); g.closePath(); both(COLORS[i.paint!][1], 1); g.fillStyle = COLORS[i.paint!][1]; g.fill();
      if (hit) { g.setLineDash([5, 5]); outline(i, x * far, y * far); both(COLORS[i.paint!][1], 1.5); g.setLineDash([]); }
    }
    if (hit) { const [x, y] = at(hit.x, hit.y); g.beginPath(); for (let k = 0; k < 16; k++) { const r = k % 2 ? 5 : 11, a = k * Math.PI / 8; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } g.closePath(); both('#1b1b1b', 1.5); g.fillStyle = '#f7c600'; g.fill(); }
    for (const i of this.outlook.overlap ?? []) { outline(i, 0, 0, 0.1); both('#d8261c', 3); }
    for (const i of cars) if (i.speed) { const [x, y] = at(i.x, i.y); label(`${i.speed} km/h`, x, y + Math.max(20, 2.1 * this.scale(i))); }
    const i = this.items[this.chosen]; if (!i) return;
    outline(i, 0, 0, 0.25); both('#0b63ce', 2);
    const end = this.handle(i); if (!end) return;
    const [x, y] = at(i.x, i.y); g.beginPath(); g.moveTo(x, y); g.lineTo(...end); both('#0b63ce', 1.5);
    g.beginPath(); g.arc(end[0], end[1], HANDLE, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#0b63ce'; g.lineWidth = 3; g.stroke();
    const [hx, hy] = end; g.lineWidth = 2; g.beginPath(); g.arc(hx, hy, 5, -2.4, 1.6); g.stroke(); // a round arrow
    g.beginPath(); g.moveTo(hx + 3, hy + 1.8); g.lineTo(hx - 1.5, hy + 5); g.lineTo(hx + 3, hy + 8); g.closePath(); g.fillStyle = '#0b63ce'; g.fill();
  }
}

const round = (v: number) => Math.round(v * 10) / 10;
const limit = (v: number) => Math.min(AREA, Math.max(-AREA, v));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
