// The page's side of the jobs: choosing one, the box that says what to do next, the way on the small map, and how well one has done so far.
import { JOBS, jobOf, type JobKind, type JobState } from './jobs.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, say = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
const meters = (m: number) => (m > 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`), starry = (n: number) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(n);
const TURNS: Record<string, string> = { 1: '↰', '-1': '↱', 2: '↶' }, WORDS: Record<string, string> = { 1: 'left', '-1': 'right', 2: 'turn round' };
type Button = (name: string, does: () => void, value: string, about?: string) => HTMLElement;

export class JobPanel {
  /** What a contract in the career pays: then it is counted there, and not here. */
  hired = '';
  /** What the player works as at the moment. */
  kind?: JobKind; /** The box says something else at the moment, see signpost.ts. */ lent = false; private route: number[] = []; private told = 0; private until = 0; private done: Record<string, { n: number; stars: number }> = {}; private counted = 0; private now?: JobState;
  /** `start`: the player has chosen a job, or none. */
  constructor(button: Button, start: (kind?: JobKind) => void) {
    try { const kept = JSON.parse(localStorage.getItem('jobs') ?? '{}'); for (const j of JOBS) { const k = kept?.[j.id]; if (k?.n > 0 && k.stars > 0) this.done[j.id] = { n: Math.round(k.n), stars: Math.min(k.n * 5, k.stars) }; } } catch { /* private window, or not ours */ }
    for (const id of ['jobsMenu', 'jobs']) $(id).append(...JOBS.map(j => button(j.name, () => start(j.id), j.id, id === 'jobs' ? '' : j.about)));
    $('jobQuit').onclick = $('jobStop').onclick = () => start(undefined); const box = $('job'); if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => document.body.style.setProperty('--job', `${box.offsetHeight}px`)).observe(box); this.sync();
  }
  sync() {
    document.body.classList.toggle('working', !!this.kind || !!this.hired || this.lent); document.body.classList.toggle('employed', !!this.kind || !!this.hired); for (const id of ['jobsMenu', 'jobs']) for (const b of $(id).children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === this.kind));
    const all = this.kind && this.done[this.kind]; say('jobsDone', this.kind ? all ? `${jobOf(this.kind)!.name}: ${all.n} done so far, ${(all.stars / all.n).toFixed(1)} stars on average` : `${jobOf(this.kind)!.name}: your first day` : '');
  }
  /** A new run: what was said before no longer counts. */
  begin() { this.told = this.counted = 0; this.until = 0; this.route = []; this.now = undefined; }
  /** The way comes only now and then, so no message may be missed. */
  hear(s?: JobState) { if (s?.route) this.route = s.route; }
  show(s: JobState | undefined, hidden: boolean) {
    const box = $('job'); if (!this.lent) box.hidden = hidden || !s || !(this.kind || this.hired); document.body.dataset.job = s ? `${s.kind} ${s.done} ${s.title}` : ''; document.body.dataset.far = s ? s.far.toFixed(1) : ''; if (!s) { this.now = undefined; return; } this.now = s; if (this.lent) return;
    if (s.news && s.news.id !== this.told) { this.told = s.news.id; this.until = performance.now() + 5200; if (s.news.id > this.counted && !this.hired) { this.counted = s.news.id; const d = this.done[s.kind as JobKind] ??= { n: 0, stars: 0 }; d.n++; d.stars += s.news.stars; try { localStorage.setItem('jobs', JSON.stringify(this.done)); } catch { /* private window */ } this.sync(); } }
    if (box.hidden) return; const news = performance.now() < this.until ? s.news : undefined; box.classList.toggle('news', !!news);
    say('jobTitle', news ? news.title : s.title || jobOf(s.kind)?.name || ''); say('jobSays', news ? `${starry(news.stars)}  ${news.text}` : s.says);
    const n = s.next, goal = s.bay || s.mark; say('jobTurn', !goal || !s.far ? '' : n && (n.far < 400 || n.turn === 2) ? TURNS[n.turn] : '↑'); say('jobWay', !goal || !s.far ? '' : n?.turn === 2 && n.far < 30 ? 'Turn round when you can' : n && n.far < 400 ? `${meters(n.far)}, ${WORDS[n.turn]} into ${n.name}` : s.far < 60 ? 'You are there' : 'Straight on'); say('jobFar', goal && s.far ? meters(s.far) : '');
    $('jobBar').style.width = `${(s.hold * 100).toFixed(0)}%`; $('jobHold').hidden = !s.hold; const late = s.left !== undefined && s.left < 0; say('jobLeft', s.left === undefined ? '' : `${late ? '+' : ''}${Math.floor(Math.abs(s.left) / 60)}:${String(Math.floor(Math.abs(s.left) % 60)).padStart(2, '0')}`); $('jobLeft').classList.toggle('late', late); say('jobDone', this.hired ? this.hired : s.done ? `${s.done} done, ${(s.stars / s.done).toFixed(1)} ★` : '');
  }
  /** The way and the goal on the small map. `to`: from places to the picture. */
  draw(g: CanvasRenderingContext2D, to: (x: number, y: number) => number[], size: number, whole = size) {
    const s = this.now, at = s && (s.mark ?? (s.bay && [s.bay.x, s.bay.y])); if (!at) return;
    if (this.route.length > 3) { for (const [w, color] of [[size / 32, '#fff'], [size / 50, '#1763b8']] as const) { g.beginPath(); for (let i = 0; i < this.route.length; i += 2) { const [u, v] = to(this.route[i], this.route[i + 1]); g.lineTo(u, v); } g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = color; g.stroke(); } }
    const r = size / 24, edge = (v: number) => Math.max(r + 2, Math.min(whole - r - 2, v)), [u, v] = to(at[0], at[1]).map(edge); g.beginPath(); g.arc(u, v, r, 0, 7); g.fillStyle = '#f7c600'; g.fill(); g.lineWidth = size / 90; g.strokeStyle = '#1b1b1b'; g.stroke(); g.beginPath(); g.arc(u, v, r * 0.38, 0, 7); g.fillStyle = '#1b1b1b'; g.fill();
  }
}
