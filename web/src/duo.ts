// A game for two over a direct line: who calculates, who watches, what each tells the other, and the window in which they meet.
// One computer, the host's, calculates both cars. The guest's draws the pictures it is sent and sends back what its driver does.
import { cast, cleanMix } from './fleet.ts';
import { carOf } from './structures.ts';
import type { Build } from './garage/index.ts';
import { codeIn, Link, newCode, spaced } from './net.ts';
import { moveOf, Receiver, Sender, type Sizes } from './stream.ts';
import { cleaned } from './upgrades.ts';
import { LOCK, VEHICLES, vehicleOf, type Setup } from './vehicles.ts';
import type { MateMove, Snapshot, ToWorker } from './worker.ts';
import { LENGTHS } from './drag.ts';
import { COURSES } from './courses.ts';
import { MOST_DERBY } from './derby.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, RULES = 15; // RULES: goes up when the two sides would no longer understand each other
/** Where two can play. */
export const FOR_TWO = ['drive', 'park', 'city', 'track', 'offroad', 'drag', 'derby'];
/** One player's car. `easy`: they want the easy handling. On the drag strip that does not count. */
export interface Player { vehicle: string; setup: Setup; easy?: boolean; color?: string }
/** A race for two. `anew`: it starts from the beginning with this run; else only the cars were repaired. */
/** `bold`: how the computer drives in the derby. */
export interface Game { bold?: number; course?: string; laps?: number; length?: number; /** The police chase: whether the host runs away, and how many police cars of the computer help. */ hunt?: { run: boolean; help: number }; /** Which kinds of vehicles drive in the traffic. */ mix?: number[]; anew?: boolean }
export interface Run { preset: string; run: number; vehicles: string[]; build: Build; players: [Player, Player]; ground: number; game: Game }
export interface DuoHooks {
  me(): Player; wishes(): MateMove[];
  /** Host: start again with both cars; `by`: 1 if the guest asked for it, `anew`: and wants the race from the start. */ restart(by: number, anew?: boolean): void;
  /** Host: the guest sees this run, that many s late. */ ready2(run: number, lag: number): void; /** Guest: how late a picture is shown, s. */ delay(): number;
  /** Host: all that wheels have pressed so far. */ ruts(): Uint16Array;
  /** Host: what the guest's driver does. */ mate(m: MateMove): void;
  /** Guest: another run begins, `vehicles` and `players` with the own ones first. */ begin(r: Run): void; /** Says whether it could be shown. */ snapshot(s: Snapshot): boolean; weather(kind: number): void;
  /** The line is open, or closed again. */ started(role: 'host' | 'guest'): void; ended(role: 'host' | 'guest'): void;
  note(text: string): void; ready(): void;
}
const num = (v: unknown, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : undefined);
/** The other player's car, as far as it exists and is allowed. */
export function playerOf(p: any): Player {
  const v = VEHICLES.find(v => v.id === p?.vehicle) ?? VEHICLES[0]; return { vehicle: v.id, setup: setupOf(v.id, p?.setup), easy: !!p?.easy, color: /^#[0-9a-f]{6}$/i.test(p?.color) ? p.color : undefined };
}
export function setupOf(vehicle: string, s: any): Setup {
  const a = s?.air, air = a && { front: num(a.front, -3, 6) ?? 0, rear: num(a.rear, -3, 6) ?? 0, drag: num(a.drag, -0.5, 3) ?? 0 };
  return { vehicle, aids: s?.aids === 'abs' || s?.aids === 'none' ? s.aids : 'all', manual: !!s?.manual, front: num(s?.front, 0, 1), lock: num(s?.lock, LOCK.least, LOCK.most), more: cleaned(vehicleOf(vehicle), s?.more), air: air || undefined };
}
export const sizesOf = (vehicles: string[], build: Build): Sizes => { const c = vehicles.map(v => carOf(v, build)); return { nodes: c.map(c => c.nodes.length), beams: c.map(c => c.beams.length + c.struts.length) }; };

export class Duo {
  role?: 'host' | 'guest'; friend: Player = { vehicle: 'sedan', setup: { vehicle: 'sedan' } as Setup };
  /** Host: what is played, set before each run. */ game: Game = {}; private shown = false;
  private hooks: DuoHooks; private link?: Link; private sender?: Sender; private receiver?: Receiver; private run?: Run; private count = 0; private theirs = 0; private box = $<HTMLDialogElement>('duoSetup'); private code = ''; private met = false;
  constructor(hooks: DuoHooks) {
    this.hooks = hooks;
    for (const b of document.querySelectorAll<HTMLElement>('.duoOpen')) b.onclick = () => { b.blur(); this.open(); if (!this.role && !matchMedia('(pointer:coarse)').matches) $('duoEnter').focus(); }; for (const b of document.querySelectorAll<HTMLElement>('.duoStart')) b.onclick = () => { b.blur(); this.open(); if (!this.role) $('duoHost').click(); }; for (const b of document.querySelectorAll<HTMLElement>('.duoLeave')) b.onclick = () => { b.blur(); this.leave(); };
    for (const b of document.querySelectorAll<HTMLElement>('#multi .both')) b.onclick = () => { b.blur(); document.querySelector<HTMLElement>(`#menu .${b.dataset.opens}`)!.click(); };
    $('duoCancel').onclick = () => this.box.close(); this.box.onclick = e => { if (e.target === this.box) this.box.close(); }; this.box.addEventListener('close', () => { if (this.link && this.link.phase !== 'on') this.drop(); hooks.ready(); });
    this.box.addEventListener('keydown', e => e.stopPropagation());
    $('duoHost').onclick = () => { this.fresh(true); this.code = newCode(); this.page('waiting'); $('duoCode').textContent = spaced(this.code); this.says('Waiting for the other player. Keep this window open.'); this.link!.meet(this.code); };
    const join = () => { const c = codeIn($<HTMLInputElement>('duoEnter').value); if (!c) return this.says('A code has eight letters and digits, like K7PM-3QXD.'); this.fresh(false); this.page('joining'); this.says('Looking for the game. This can take half a minute.'); this.link!.meet(c); };
    $('duoJoin').onclick = join; $('duoEnter').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); join(); } };
    const copy = (id: string, text: () => string) => { const b = $(id), was = b.textContent!; b.onclick = async () => { try { await navigator.clipboard.writeText(text()); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy it'; } setTimeout(() => { b.textContent = was; }, 2000); }; };
    copy('duoCopyLink', () => `${location.href.split('#')[0]}#join=${this.code}`); copy('duoCopyCode', () => spaced(this.code)); copy('duoCopyLong', () => $<HTMLTextAreaElement>('duoMine').value);
    // Without any meeting point.
    $('duoHand').onclick = () => { this.page('hand'); this.says(''); };
    $('duoInvite').onclick = async () => { this.fresh(true); this.page('handHost'); this.says('Making the invitation.'); const l = this.link; try { const t = await l!.invite(); if (l !== this.link) return; $<HTMLTextAreaElement>('duoMine').value = t; this.says('Send this to the other player, then paste the answer you get back.'); } catch (e) { this.says(String((e as Error).message)); } };
    $('duoAnswer').onclick = () => { this.fresh(false); this.page('handGuest'); $<HTMLTextAreaElement>('duoMine').value = ''; this.says('Paste the invitation you were sent.'); };
    $('duoPaste').onclick = async () => { const l = this.link, t = $<HTMLTextAreaElement>('duoTheirs').value; if (!l) return; try { if (l.host) { await l.accept(t); this.says('Connecting.'); } else { $<HTMLTextAreaElement>('duoMine').value = await l.answer(t); this.says('Send this answer back. The game starts by itself once it has been pasted there.'); } } catch (e) { this.says(String((e as Error).message)); if (!l.host) this.fresh(false); } };
    for (const b of document.querySelectorAll<HTMLElement>('.duoBack')) b.onclick = () => { this.drop(); this.page('first'); this.says(''); };
    const now = [$('duoState'), ...document.querySelectorAll<HTMLElement>('.duoNow')]; setInterval(() => { if (this.role) for (const e of now) e.textContent = this.link!.silent ? 'Waiting for the other side…' : `Playing with a friend, ${Math.round(this.link!.ping)} ms`; }, 500);
  }
  get dialog() { return this.box; }
  /** Somebody followed a link with a code in it. */
  invited() { const c = codeIn(/^#join=/.test(location.hash) ? location.hash : ''); if (!c) return false; history.replaceState(null, '', location.href.split('#')[0]); this.open(); $<HTMLInputElement>('duoEnter').value = spaced(c); this.says('You have been invited. Press Join when you are ready.'); return true; }
  open() { const menu = $<HTMLDialogElement>('menu'); if (menu.open) menu.close(); if (!this.role) { this.page('first'); this.says(''); } else this.page('playing'); if (!this.box.open) this.box.showModal(); this.hooks.ready(); }
  private says(t: string) { $('duoSays').textContent = t; }
  private page(p: string) { this.box.dataset.page = p; }
  private drop() { const l = this.link; this.link = undefined; if (l) { l.onphase = () => {}; l.end(); } }
  private fresh(host: boolean) {
    this.drop(); const l = this.link = new Link(host); this.met = false;
    l.onphase = (p, why) => {
      if (l !== this.link) return;
      if (p === 'connecting' && !this.box.dataset.page!.startsWith('hand')) this.says('Found. Connecting the two computers.');
      if (p === 'on') l.sendSure({ type: 'hello', rules: RULES, me: this.hooks.me(), wishes: this.hooks.wishes() });
      if (p === 'lost') { const was = this.role; this.link = undefined; this.role = undefined; this.sender = undefined; this.receiver = undefined; document.body.classList.remove('duo'); delete document.body.dataset.duo; if (was) { this.hooks.note(why || 'The game for two is over.'); this.hooks.ended(was); if (this.box.open) this.box.close(); } else { this.page('first'); this.says(why ?? ''); } }
    };
    l.onsure = o => { if (l === this.link) this.heard(o); }; l.onquick = b => { if (l === this.link && this.role === 'guest') this.picture(b); };
  }
  leave() { this.link?.end('You have left the game for two.'); }
  private heard(o: any) {
    if (o.type === 'hello') {
      if (this.met) return; if (o.rules !== RULES) return this.link!.end('The two of you have different versions of the game. Reload the page on both computers.');
      this.met = true; this.friend = playerOf(o.me); this.role = this.link!.host ? 'host' : 'guest'; document.body.classList.add('duo'); document.body.dataset.duo = this.role; if (this.box.open) this.box.close(); this.hooks.started(this.role);
      if (this.role === 'host') { for (const w of Array.isArray(o.wishes) ? o.wishes.slice(0, 8) : []) { const m = moveOf(w); if (m) this.hooks.mate(m); } this.hooks.restart(0); } return;
    }
    if (!this.met) return;
    if (this.role === 'host') {
      if (o.type === 'me') { this.friend = playerOf(o.me); this.hooks.restart(1, !!o.anew); }
      else if (o.type === 'ready') this.hooks.ready2(num(o.run, 0, 1e9) ?? -1, num(this.link!.ping / 1000 + (num(o.delay, 0, 0.5) ?? 0) + 0.016, 0, 0.35)!);
      else if (o.type === 'move') { const m = o.m?.type === 'aids' ? this.aidsOf(o.m) : moveOf(o.m); if (m) this.hooks.mate(m); }
    } else if (o.type === 'run') this.begin(o); else if (o.type === 'change') this.receiver?.change(o); else if (o.type === 'ground') this.hooks.weather(num(o.kind, 0, 8) ?? 0);
  }
  private aidsOf(m: any): MateMove | undefined { const { vehicle: _, ...rest } = this.friend.setup = setupOf(this.friend.vehicle, m); if (this.friend.easy && !this.game.length) return; return { type: 'aids', ...rest }; }

  // ---- host
  /** Every snapshot goes through here. */
  forward(s: Snapshot, preset: string, ground: number) {
    if (this.role !== 'host' || !s.mate || s.vehicles.length < 2) return;
    if (!this.sender || this.sender.run !== s.run) { const sizes = sizesOf(s.vehicles, s.build); this.sender = new Sender(s.run, sizes, s.vehicles.length > 2 ? 50 : 32); this.link!.sendSure({ type: 'run', preset, run: s.run, vehicles: s.vehicles, build: s.build, players: [this.hooks.me(), this.friend], ground, sizes, game: this.game }); this.game = { ...this.game, anew: false }; if (preset === 'offroad') this.sender.ground(this.hooks.ruts()); }
    const { quick, sure } = this.sender.take(s, performance.now()); if (sure) this.link!.sendRaw(sure); if (quick) this.link!.sendQuick(quick);
  }
  /** All ruts are gone. */
  smoothed() { this.sender?.ground(new Uint16Array()); }
  ground(kind: number) { if (this.role === 'host') this.link!.sendSure({ type: 'ground', kind }); }

  // ---- guest
  /** What the page would tell its own physics goes to the host's, as far as it concerns the guest's car. */
  relay(m: ToWorker) { if (['controls', 'smooth', 'brakes', 'breakdowns', 'fuel', 'fill', 'aids', 'shift', 'gun', 'cable'].includes(m.type)) this.link?.sendSure({ type: 'move', m }); }
  /** Another car or setup, or just once more. */
  again(anew = false) { this.link?.sendSure({ type: 'me', me: this.hooks.me(), anew }); }
  private begin(o: any) {
    const known = (v: unknown) => VEHICLES.some(q => q.id === v), v = o.vehicles; if (!FOR_TWO.includes(o.preset) || !Array.isArray(v) || v.length < 2 || v.length > (o.preset === 'derby' ? MOST_DERBY : 2) || !v.every(known) || !['fine', 'basic', 'nodes', 'zones', 'both'].includes(o.build)) return;
    const z = sizesOf(v, o.build); if (JSON.stringify(z) !== JSON.stringify(o.sizes)) return this.link!.end('The two of you have different versions of the game. Reload the page on both computers.');
    const p = [playerOf(o.players?.[0]), playerOf(o.players?.[1])]; this.friend = p[0]; cast(cleanMix(o.game?.mix)); this.receiver = new Receiver(Number(o.run) || 0, z);
    this.run = { preset: o.preset, run: ++this.count, vehicles: [v[1], v[0], ...v.slice(2)], build: o.build, players: [p[1], p[0]], ground: num(o.ground, 0, 8) ?? 0, game: { bold: num(o.game?.bold, 0, 1), course: COURSES.find(c => c.id === o.game?.course)?.id, laps: Math.round(num(o.game?.laps, 1, 10) ?? 1), length: LENGTHS.find(l => l[0] === o.game?.length)?.[0], hunt: o.game?.hunt && typeof o.game.hunt === 'object' ? { run: !!o.game.hunt.run, help: Math.round(num(o.game.hunt.help, 0, 3) ?? 0) } : undefined, mix: cleanMix(o.game?.mix), anew: !!o.game?.anew } }; this.shown = false; this.theirs = Number(o.run) || 0; this.hooks.begin(this.run);
  }
  private picture(b: ArrayBuffer) { const r = this.run, s = r && this.receiver?.picture(b, { run: 0, vehicles: r.vehicles, build: r.build }); if (s && this.hooks.snapshot(s) && !this.shown) { this.shown = true; this.link!.sendSure({ type: 'ready', run: this.theirs, delay: this.hooks.delay() }); } }
}
