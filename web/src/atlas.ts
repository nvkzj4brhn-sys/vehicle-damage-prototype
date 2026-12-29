// The whole map, large: a click on the small one opens it. Wheel, two fingers or the buttons zoom, dragging moves it.
import { HALF, keepIn, SIZE, type Land } from './land.ts';
import { HUES, LEVELS, TRIALS } from './offroad.ts';
import { SITES } from './longroad.ts';
import { TINT, type Sort } from './venues.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type To = (x: number, y: number) => [number, number];
/** Colors of what lies on the long road, as on its signs. */
const SORTS: Record<string, [string, string]> = { mud: ['Mud', '#5a3a22'], sand: ['Sand', '#d99a3a'], logs: ['Logs', '#4b6b3a'], rocks: ['Rocks', '#8f5a4c'], boulders: ['Boulders', '#8e3f9e'] };

/** The canyon, or where it lies in the region. */
const dryOf = (land?: Land) => (land?.patches ? { dx: 0, dy: 0 } : land?.areas?.find(a => a.land.patches));
/** The name of each road once, in the middle of its longest piece, the long roads first. */
function namesOf(land: Land): [string, number, number][] {
  const best = new Map<string, { long: number; x: number; y: number }>(); for (const r of land.roads) { if (!r.name || / ramp$/.test(r.name) || dryOf(land) && TRIALS.some(t => t.name.toLowerCase() === r.name.toLowerCase())) continue; const long = r.points.length, m = Math.floor(long / 6) * 3; if (long > (best.get(r.name)?.long ?? 0)) best.set(r.name, { long, x: r.points[m], y: r.points[m + 1] }); }
  return [...best].sort((a, b) => b[1].long - a[1].long).map(([name, p]) => [name, p.x, p.y]);
}

/** Where each trail of the canyon begins. */
export const trailheads = (land: Land) => { const dry = dryOf(land); return dry ? [{ x: dry.dx, y: dry.dy, name: 'Base camp' }, ...TRIALS.map(t => ({ x: t.way[0][0] + dry.dx, y: t.way[0][1] + dry.dy, name: t.name.charAt(0) + t.name.slice(1).toLowerCase() }))] : []; };
export class Atlas {
  readonly dialog = $<HTMLDialogElement>('atlas'); readonly canvas = $<HTMLCanvasElement>('atlasView');
  cx = 0; cy = 0; across = SIZE; private most = SIZE; private roads: [string, number, number][] = []; private land?: Land; private fingers = new Map<number, [number, number]>(); private moved = 0; private pick: (x: number, y: number) => boolean; private changed: () => void;
  /** `changed`: something else is to be seen, or it was opened or closed. `pick`: a place was clicked; true if that was of use, then the map closes. */
  constructor(changed: () => void, pick: (x: number, y: number) => boolean) {
    this.changed = changed; this.pick = pick; const c = this.canvas;
    $('atlasClose').onclick = () => this.close(); $('atlasIn').onclick = () => this.zoom(1 / 1.6); $('atlasOut').onclick = () => this.zoom(1.6); $('atlasAll').onclick = () => this.whole();
    this.dialog.addEventListener('close', () => { this.fingers.clear(); this.changed(); }); this.dialog.addEventListener('click', e => { if (e.target === this.dialog) this.close(); });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0022), ...this.spot(e.clientX, e.clientY)); }, { passive: false });
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); if (!this.fingers.size) this.moved = 0; this.fingers.set(e.pointerId, [e.clientX, e.clientY]); });
    c.addEventListener('pointermove', e => {
      const was = this.fingers.get(e.pointerId); if (!was) return; const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1], wide = this.canvas.clientWidth; this.moved += Math.hypot(e.clientX - was[0], e.clientY - was[1]); if (other) this.moved = 99;
      const k = this.across / wide / (other ? 2 : 1); this.cx -= (e.clientX - was[0]) * k; this.cy += (e.clientY - was[1]) * k; this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (other) this.zoom(Math.max(8, Math.hypot(was[0] - other[0], was[1] - other[1])) / Math.max(8, Math.hypot(e.clientX - other[0], e.clientY - other[1])), ...this.spot((e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2)); else { this.keep(); this.changed(); }
    });
    const up = (e: PointerEvent) => { if (!this.fingers.delete(e.pointerId) || e.type !== 'pointerup' || this.moved > 6) return; if (this.pick(...this.spot(e.clientX, e.clientY))) this.close(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  }
  get open() { return this.dialog.open; }
  show(land: Land, name: string, says: string) {
    if (this.open) return; if (land !== this.land) this.roads = namesOf(land); this.land = land; $('atlasTitle').textContent = name; $('atlasSays').textContent = says;
    const key = $('atlasKey'); key.replaceChildren(); if (dryOf(land)) for (const [text, color] of [...LEVELS.map((t, i) => [t, HUES[i]]).slice(1), ...Object.values(SORTS)]) { const s = document.createElement('span'), i = document.createElement('i'); i.style.background = color; s.append(i, text); key.append(s); }
    this.dialog.showModal(); this.whole();
  }
  close() { if (this.open) this.dialog.close(); }
  /** As much as there is to drive on. */
  whole() {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const all = this.land!.areas ? 2 * SIZE : SIZE; const take = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    for (const r of this.land!.roads) for (let i = 0; i < r.points.length; i += 9) take(r.points[i], r.points[i + 1]); const dry = dryOf(this.land); if (dry) for (const t of TRIALS) for (const [x, y] of t.way) take(x + dry.dx, y + dry.dy);
    this.across = this.most = Math.min(all, Math.max(x1 - x0, y1 - y0) * 1.08); this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2; this.keep(); this.changed();
  }
  /** `by` below 1: closer. What lies at `x`, `y` stays where it is. */
  zoom(by: number, x = this.cx, y = this.cy) {
    const was = this.across; this.across = Math.max(180, Math.min(this.land?.areas ? this.most : SIZE, was * by)); const k = this.across / was; this.cx = x + (this.cx - x) * k; this.cy = y + (this.cy - y) * k; this.keep(); this.changed();
  }
  key(e: KeyboardEvent) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (way) { this.cx += way[0] * this.across * 0.12; this.cy += way[1] * this.across * 0.12; this.keep(); this.changed(); } else if (e.key === '+' || e.key === '=') this.zoom(1 / 1.3); else if (e.key === '-') this.zoom(1.3); else if (e.key.toLowerCase() === 'm') this.close(); else return; e.preventDefault();
  }
  private keep() { if (this.land?.areas) { if (this.across > SIZE) { const r = Math.max(0, SIZE - this.across / 2), at = (v: number, m: number) => Math.max(m - r, Math.min(m + r, v)); this.cx = at(this.cx, HALF); this.cy = at(this.cy, -HALF); } else [this.cx, this.cy] = keepIn(true, HALF - this.across / 2, this.cx, this.cy); } else [this.cx, this.cy] = keepIn(false, Math.max(0, HALF - this.across / 2), this.cx, this.cy); $<HTMLButtonElement>('atlasAll').disabled = Math.abs(this.across - this.most) < 1; }
  private spot(x: number, y: number): [number, number] { const r = this.canvas.getBoundingClientRect(); return [this.cx + ((x - r.left) / r.width - 0.5) * this.across, this.cy - ((y - r.top) / r.height - 0.5) * this.across]; }

  /** What only the large map shows: names, what lies on the long road, and how long a stretch is. `u`: one pixel of the page. `busy`: places with a sign of their own, which stay free. */
  names(g: CanvasRenderingContext2D, to: To, size: number, u: number, busy: number[][], places: { x: number; y: number; name: string; sort: Sort }[] = []) {
    const taken: number[][] = [...busy, ...places.map(p => [p.x, p.y])].map(([x, y]) => { const [a, b] = to(x, y), r = 11 * u; return [a - r, b - r, a + r, b + r]; }).concat([[0, size - 40 * u, 0.36 * size, size]]), free = (b: number[]) => b[0] > 0 && b[1] > 0 && b[2] < size && b[3] < size && !taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    const label = (text: string, x: number, y: number, color: string, off = 8) => { // beside the place, on the first side that is free, or not at all until one zooms in
      const w = g.measureText(text).width + 10 * u, h = 19 * u; for (const [a, b] of [[off * u, -h / 2], [-w - off * u, -h / 2], [-w / 2, -h - off * u], [-w / 2, off * u]]) { const box = [x + a, y + b, x + a + w, y + b + h]; if (!free(box)) continue; taken.push(box); g.fillStyle = '#fffdf6ec'; g.fillRect(box[0], box[1], w, h); g.fillStyle = color; g.fillRect(box[0], box[1], 3 * u, h); g.fillStyle = '#1b1b1b'; g.fillText(text, box[0] + 6.500 * u, y + b + h / 2 + 0.5 * u); return; }
    };
    g.font = `600 ${13 * u}px system-ui, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    if (this.land?.areas && this.across >= 5000) for (const [text, x, y] of [['City', 0, 420], ['Nature park', SIZE, 300], ['Off-road canyon', 0, -SIZE + 700], ['Motor park', SIZE, -SIZE + 760]] as const) label(text, ...to(x, y), '#d8261c');
    const dry = dryOf(this.land), all = to, named = () => { if (this.across < 5000) for (const p of places) label(p.name, ...all(p.x, p.y), TINT[p.sort], 13); }; if (!dry) named(); else {
      const to: To = (x, y) => all(x + dry.dx, y + dry.dy), near = this.across < 1100; if (this.across < 5000) for (const q of SITES) { const [x, y] = to((q.rect[0] + q.rect[1]) / 2, (q.rect[2] + q.rect[3]) / 2); g.beginPath(); g.arc(x, y, (near ? 6 : 4) * u, 0, 7); g.fillStyle = SORTS[q.kind][1]; g.fill(); g.lineWidth = 1.3 * u; g.strokeStyle = '#fff'; g.stroke(); taken.push([x - 5 * u, y - 5 * u, x + 5 * u, y + 5 * u]); }
      named(); const name = (s: string) => s.charAt(0) + s.slice(1).toLowerCase(); if (this.across < 5000) for (const t of [...TRIALS].reverse()) { const [x, y] = to(t.way[0][0], t.way[0][1]); label(name(t.name), x, y, HUES[t.level]); } label('Base camp', ...to(0, 0), '#1b1b1b');
      if (near) for (const q of SITES) label(`${SORTS[q.kind][0]}: ${q.about.charAt(0).toLowerCase()}${q.about.slice(1)}`, ...to((q.rect[0] + q.rect[1]) / 2, (q.rect[2] + q.rect[3]) / 2), SORTS[q.kind][1]);
    }
    for (const [text, x, y] of this.roads) label(text, ...to(x, y), '#8d897e');
    const long = [50, 100, 200, 500, 1000].filter(v => v / this.across < 0.3).at(-1) ?? 50, w = long / this.across * size, x = 14 * u, y = size - 16 * u, text = long < 1000 ? `${long} m` : '1 km'; g.fillStyle = '#fffdf6ec'; g.fillRect(x - 7 * u, y - 20 * u, w + 14 * u, 29 * u); g.fillStyle = '#1b1b1b'; g.fillText(text, x, y - 9 * u); g.fillRect(x, y, w, 3 * u);
  }
}
