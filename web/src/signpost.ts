// The page's side of the waypoint: the place picked on the large map, the box that says where to turn, and the way on both maps. The arrows on the road are drawn by wayview.ts.
import type { Land } from './land.ts';
import type { From } from './route.ts';
import { Net, Pilot, type Goal } from './waypoint.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, say = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
export const VIOLET = '#8f2bd6';
export const meters = (m: number) => (m > 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`);
const SIGN: Record<string, string> = { 1: '↰', '-1': '↱', 2: '↶' }, WORDS: Record<string, string> = { 1: 'left', '-1': 'right', 2: 'turn round' };

export class Signpost {
  goal?: Goal; pilot?: Pilot; private land?: Land; private nets = new Map<Land, Net>(); private looked = 0; private me = [0, 0]; private shown = false; private arrived: () => void;
  constructor(arrived: () => void) { this.arrived = arrived; $('atlasDrop').onclick = () => this.remove(); this.changed(); }
  /** Called when the maps have to be drawn again. */
  redraw = () => {};
  private changed() { $('atlasDrop').hidden = !this.goal; document.body.dataset.way = this.goal?.name ?? ''; if (this.goal) this.look(); this.redraw(); }
  /** `name`: what is there, if it is something. */
  set(land: Land, x: number, y: number, name?: string) {
    let net = this.nets.get(land); if (!net) this.nets.set(land, net = new Net(land)); const end = net.nearest(x, y); if (!end) return; this.land = land; this.goal = { x, y, name: name ?? (end.off < 60 ? net.name(end) : 'Open country'), end }; this.pilot = new Pilot(net); this.changed();
  }
  drop() { this.goal = this.pilot = undefined; }
  remove() { this.drop(); this.changed(); }
  /** Another map: what was picked on the last one means nothing here. */
  on(land?: Land) { if (this.goal && land && land !== this.land) { this.drop(); this.changed(); } }
  private from?: From & { v: number };
  private look(dt = 0) { if (!this.goal || !this.from) return; const there = this.pilot!.look(this.from, this.goal, dt); if (there && dt) { this.drop(); this.changed(); this.arrived(); } }
  /** Every picture; it looks where the car is five times a second. `still`: a replay, or the menu: nobody arrives then. */
  follow(from: From & { v: number }, now: number, still = false) { this.from = from; this.me = [from.x, from.y]; if (!this.goal || still || now - this.looked < 200) return; const dt = Math.min(0.5, (now - this.looked) / 1000); this.looked = now; this.look(dt); }
  /** The box of the jobs says it, while nobody works. */
  show(free: boolean) {
    const on = free && !!this.goal, box = $('job'); if (on !== this.shown) { this.shown = on; document.body.classList.toggle('routed', on); if (free) document.body.classList.toggle('working', on); box.setAttribute('aria-label', on ? 'Waypoint' : 'Your job'); box.classList.remove('news'); $('jobQuit').textContent = on ? 'Remove' : 'Stop'; }
    if (!on) return; box.hidden = false; const p = this.pilot!, n = p.next, near = n && (n.far < 400 || n.turn === 2), off = !p.trip; for (const id of ['jobLeft', 'jobSays', 'jobDone']) say(id, ''); $('jobHold').hidden = true; say('jobTitle', this.goal!.name);
    say('jobTurn', off ? '' : near ? SIGN[n.turn] : '↑'); say('jobWay', off ? 'No road leads there' : p.far < 60 ? 'You are nearly there' : n?.turn === 2 && n.far < 30 ? 'Turn round when you can' : near ? `${meters(n.far)}, ${WORDS[n.turn]}${n.name ? ` into ${n.name}` : ''}` : 'Straight on'); say('jobFar', meters(p.far)); document.body.dataset.wayFar = p.far.toFixed(0);
  }
  /** What the large map says below. */
  says() { return this.goal ? `Waypoint: ${this.goal.name}, ${meters(this.pilot!.far)}. Click it to remove it.` : 'Click a place to set a waypoint.'; }
  /** The way and its end. `mark`: size of the signs; `whole`: of the picture. */
  draw(g: CanvasRenderingContext2D, to: (x: number, y: number) => number[], mark: number, whole: number) {
    const o = this.goal; if (!o) return; const t = this.pilot!.trip, [u0, v0] = to(o.x, o.y); let end = this.me;
    if (t) {
      const from = t.gone.findIndex(d => d > this.pilot!.at), pts: number[][] = [to(this.me[0], this.me[1])]; let [pu, pv] = pts[0]; for (let i = Math.max(0, from) * 3; i < t.line.length; i += 3) { const [u, v] = to(t.line[i], t.line[i + 1]); if (Math.abs(u - pu) + Math.abs(v - pv) < 2.5 && i < t.line.length - 3) continue; pts.push([u, v]); pu = u; pv = v; } end = t.line.slice(-3, -1);
      g.beginPath(); for (const [u, v] of pts) g.lineTo(u, v); g.lineJoin = g.lineCap = 'round'; for (const [w, c] of [[mark / 30, '#fff'], [mark / 48, VIOLET]] as const) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
    }
    if (Math.hypot(end[0] - o.x, end[1] - o.y) > 12) { const [u, v] = to(end[0], end[1]); g.beginPath(); g.moveTo(u, v); g.lineTo(u0, v0); g.lineWidth = mark / 60; g.strokeStyle = VIOLET; g.setLineDash([mark / 34, mark / 34]); g.stroke(); g.setLineDash([]); }
    const r = mark / 20, edge = (v: number) => Math.max(r, Math.min(whole - r, v)), u = edge(u0), v = Math.max(r * 2.1, Math.min(whole - 3, v0)); g.beginPath(); g.moveTo(u, v); g.lineTo(u - r * 0.62, v - r * 0.95); g.arc(u, v - r * 1.3, r * 0.75, Math.PI * 0.86, Math.PI * 2.14); g.closePath(); g.fillStyle = VIOLET; g.fill(); g.lineWidth = mark / 130; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.arc(u, v - r * 1.3, r * 0.3, 0, 7); g.fillStyle = '#fff'; g.fill(); // a pin whose tip is the place
  }
}
