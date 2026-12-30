// Hitching trailers up and setting them down with one key, and the car trailer's ramps with another: in the career with the player's own, in free drive with any.
// Trailers that are not on the hook stand still like walls. A car that is driven up the ramps is strapped down, and is part of the load from then on; see carrier.ts.
import { before, couplingOf, finerOf, inText, onto, openRig, outOf, RAMP, restOn, riderOf, type Frame, type Rider, type Stage, type Stood } from './carrier.ts';
import { ON_TRAILER } from './contracts.ts';
import type { CarFile, Place } from './sim.ts';
import type { Height } from './site.ts';
import { carOf, CARRIER, sizeOf, TRAILERS, trailersFor } from './structures.ts';

export type Four = [number, number, number, number];
export type Id = number | string;
/** A trailer. `on`: behind the player's car; `at`: where it stands. `open`: its ramps are down; `load`: the car on it, and where its nodes are; `front`: the car that has pulled it and waits in front. */
export interface Trailer { kind: string; on?: boolean; at?: Four; open?: boolean; load?: { car: Id; pos?: string }; front?: { car: Id; at: Four } }
/** What the career and free drive know, each in its way. */
export interface Keeper {
  all(): Trailer[]; /** The nose of the player's car. */ here(): { x: number; y: number; v: number; heading: number } | undefined; me(): Id; vehicle(c: Id): string | undefined; name(c: Id): string; color(c: Id): string | undefined;
  /** Cars that can be fetched to here. */ others(): Id[]; /** Why not now. */ busy(): string | false; /** How the car stands now, also stored. */ ask(): Promise<{ at: Place; trailer?: Place } | undefined>;
  /** Goes on in this car, there; the trailers are as `all` says. */ go(c: Id, at: Place): void; note(t: string): void; height(): Height | undefined; body(): { file: CarFile; pos: ArrayLike<number> } | undefined; choose(title: string, list: { car: Id; name: string }[]): Promise<Id | undefined>;
}
export interface Prompt { title: string; text: string; go: string; act?: () => void; /** Before everything else that could be asked here. */ first: boolean; ready?: boolean }

const place = (a: Four): Place => ({ x: a[0], y: a[1], heading: a[2], z: a[3] }), four = (p: Place): Four => [p.x, p.y, p.heading, p.z ?? 0].map(v => Math.round(v * 1000) / 1000) as Four;
const big = (s: string) => s[0].toUpperCase() + s.slice(1);
const named = (t: Trailer) => TRAILERS[t.kind].name.toLowerCase();
export const canPull = (vehicle: string | undefined, kind: string) => !!vehicle && trailersFor(vehicle).some(t => t.id === kind);
export const canRide = (vehicle: string | undefined) => !!vehicle && ON_TRAILER.includes(vehicle);
/** The car on it, for the picture and the weight. */
export function riderOn(t: Trailer, k: Pick<Keeper, 'vehicle' | 'color'>): Rider | undefined {
  const v = t.load && k.vehicle(t.load.car); if (!v) return; const pos = t.load!.pos ? outOf(t.load!.pos, v) : undefined, color = k.color(t.load!.car); return pos ? { vehicle: v, color, pos } : restOn(v, color);
}
/** What stands around. */
export function stageOf(k: Pick<Keeper, 'all' | 'vehicle' | 'color'>): Stage {
  return { trailers: k.all().flatMap((t): Stood[] => { if (!t.at || t.on) return []; const v = t.front && k.vehicle(t.front.car); return [{ kind: t.kind, at: place(t.at), open: t.open, load: riderOn(t, k), front: v ? { vehicle: v, color: k.color(t.front!.car), at: place(t.front!.at) } : undefined }]; }) };
}
/** Nothing is in two places: a car that is driven, sold or gone neither rides nor waits. */
export function tidy(all: Trailer[], me: Id, there: (c: Id) => boolean) {
  const seen = new Set<Id>([me]), free = (c: Id) => !seen.has(c) && there(c) && !!seen.add(c);
  for (const t of all) { if (!t.load || !free(t.load.car)) delete t.load; if (t.on || !t.at || t.kind !== CARRIER.id || !t.open) { delete t.open; delete t.front; } else if (!t.front || !free(t.front.car)) delete t.front; }
}

export class Trailers {
  private asked = false; private seen?: { key: string; frame: Frame; start: Place; level: boolean };
  private readonly k: Keeper;
  constructor(k: Keeper) { this.k = k; }
  get on() { return this.k.all().find(t => t.on); }
  private rig(t: Trailer) { const h = this.k.height(); if (!h || !t.at) return; const key = t.at.join(); if (this.seen?.key !== key) { const { frame, start, level } = openRig({ kind: t.kind, at: place(t.at) }, h); this.seen = { key, frame, start, level }; } return this.seen; }
  /** The one that is nearest, and whether the car stands right for hitching it up. */
  near(): { t: Trailer; ready: boolean; beside: boolean } | undefined {
    const a = this.k.here(), v = this.k.vehicle(this.k.me()); if (!a || !v || this.on) return; const long = sizeOf(v).long, c = Math.cos(a.heading), s = Math.sin(a.heading), rear = { x: a.x - (long + 0.2) * c, y: a.y - (long + 0.2) * s }, mid = { x: a.x - long / 2 * c, y: a.y - long / 2 * s };
    let best = 16, out: { t: Trailer; ready: boolean; beside: boolean } | undefined;
    for (const t of this.k.all()) if (t.at) { const at = place(t.at), p = couplingOf({ kind: t.kind, at }), d = Math.hypot(p.x - rear.x, p.y - rear.y), e = Math.hypot(at.x - mid.x, at.y - mid.y), n = Math.min(d, e) - (t.open ? 8 : 0); if (n < best) { best = n; out = { t, ready: d < 4.5 && Math.cos(at.heading - a.heading) > 0.35, beside: d < 14 }; } } return out;
  }
  /** How far the player's car is up the ramps of an open one. */
  private up(t: Trailer) { const b = this.k.body(), r = t.open && !t.load ? this.rig(t) : undefined; return b && r ? { ...onto(r, b.file, b.pos), some: this.above(r.frame, b) } : undefined; }
  private above(f: Frame, b: { file: CarFile; pos: ArrayLike<number> }) { const i = b.file.nodes.findIndex(n => n.id === b.file.frame.front), j = b.file.nodes.findIndex(n => n.id === b.file.frame.back); return [i, j].some(q => { const d = [0, 1, 2].map(c => b.pos[q * 3 + c] - f.o[c]), x = d[0] * f.X[0] + d[1] * f.X[1] + d[2] * f.X[2], y = d[0] * f.Y[0] + d[1] * f.Y[1] + d[2] * f.Y[2]; return x > CARRIER.back - RAMP - 0.2 && x < 3 && Math.abs(y) < 1.3; }); }
  /** What can be done with the trailer beside the car. */
  prompt(): Prompt | undefined {
    const k = this.k, a = k.here(); if (!a || a.v > 2.5 || this.on || k.busy()) return; const n = this.near(); if (!n) return; const { t } = n, v = k.vehicle(k.me()), title = `Your ${named(t)}`;
    if (t.open) {
      if (t.load) return { title, first: true, text: `The ramps are down. ${big(k.name(t.load.car))} is on it`, go: `Unload ${k.name(t.load.car)}`, act: () => void this.unload(t) };
      const u = this.up(t); if (u?.on) return { title, first: true, text: `${u.says}. Then you go on in the car that pulls it`, go: 'Strap it down', act: () => void this.strap(t) }; if (u?.some) return { title, first: true, text: u.says, go: '' };
      if (t.front) return { title, first: true, text: canRide(v) ? 'Drive up the ramps, slowly and straight' : 'This car does not fit on it', go: `Back into ${k.name(t.front.car)}`, act: () => void this.back(t) };
      const more = this.loadable().length > 0; return { title, first: true, text: canRide(v) ? 'The ramps are down, U puts them up. Drive a car on, slowly and straight' : 'The ramps are down, U puts them up. This car is too big for it', go: more ? 'Load another car' : '', act: more ? () => void this.fetch(t) : undefined };
    }
    if (!n.beside) return t.kind === CARRIER.id ? { title, first: false, text: 'U lets its ramps down', go: '' } : undefined; const fits = canPull(v, t.kind), ready = fits && n.ready;
    return { title, first: false, ready, text: !fits ? 'This car cannot pull it' : ready ? 'You stand right in front of it' : `Back up to its coupling${t.kind === CARRIER.id ? ', or let its ramps down (U)' : ''}`, go: ready ? 'Hitch it up' : '', act: ready ? () => void this.hitch(t) : undefined };
  }
  /** The first key: the trailer on or off. */
  async couple() {
    const k = this.k, no = k.busy(), t = this.on; if (no) return k.note(no); if ((k.here()?.v ?? 0) > 1.5) return k.note('Stop first.'); if (t) return this.down(t, false); const n = this.near();
    if (!n?.beside) return k.note('No trailer near you. Back up to one to hitch it up.'); if (!canPull(k.vehicle(k.me()), n.t.kind)) return k.note('This car cannot pull that trailer.'); if (this.up(n.t)?.some) return k.note('Drive down from it first.'); if (!n.ready) return k.note(`Back up to the coupling of the ${named(n.t)}, straight in front of it.`); return this.hitch(n.t);
  }
  /** The second key: the ramps of the car trailer down or up. If it hangs on the car, it is set down for that. */
  async ramps() {
    const k = this.k, no = k.busy(), on = this.on; if (no) return k.note(no); if ((k.here()?.v ?? 0) > 1.5) return k.note('Stop first.'); if (on) return on.kind === CARRIER.id ? this.down(on, true) : k.note(`The ${named(on)} has no ramps. The car trailer has.`);
    const t = this.near()?.t; if (t?.kind !== CARRIER.id) return k.note('No car trailer near you.'); if (!t.open && this.rig(t)?.level === false) return k.note('The ground behind it is too uneven for the ramps.'); if (this.up(t)?.some) return k.note('Your car is on it. Strap it down, or drive down first.');
    const at = await this.now(); if (!at) return; t.open = !t.open; if (!t.open && t.front) t.front = undefined; k.note(t.open ? 'The ramps are down.' : 'The ramps are up.'); k.go(k.me(), at);
  }
  private async now() { if (this.asked) return; this.asked = true; try { return (await this.k.ask())?.at; } finally { this.asked = false; } }
  /** Sets it down, where it is. */
  private async down(t: Trailer, open: boolean) {
    if (this.asked) return; this.asked = true; let q: Awaited<ReturnType<Keeper['ask']>>; try { q = await this.k.ask(); } finally { this.asked = false; } if (!q?.trailer || !t.on) return;
    t.on = undefined; t.at = four({ ...q.trailer, z: q.at.z }); const level = !open || this.rig(t)?.level !== false; t.open = open && level || undefined; this.k.note(!level ? 'The trailer stands here, but the ground behind it is too uneven for the ramps.' : open ? 'The ramps are down.' : `The ${named(t)} stays here. Back up to it and press L to hitch it up again.`); this.k.go(this.k.me(), q.at);
  }
  async hitch(t: Trailer) { const at = await this.now(); if (!at) return; t.at = t.open = t.front = undefined; t.on = true; this.k.note(`The ${named(t)} is on.`); this.k.go(this.k.me(), at); }
  /** Those that could be driven onto it now, while somebody else can pull it afterwards: the car the player sits in. */
  private loadable() { const k = this.k; return canPull(k.vehicle(k.me()), CARRIER.id) ? k.others().filter(c => canRide(k.vehicle(c))) : []; }
  private behind(start: Place, at: Place) { const dx = at.x - start.x, dy = at.y - start.y, c = Math.cos(start.heading), s = Math.sin(start.heading), on = dx * c + dy * s; return on > -7 && on < RAMP + 5 && Math.abs(dy * c - dx * s) < 3.2; }
  private async fetch(t: Trailer) {
    const k = this.k, list = this.loadable(), c = list.length > 1 ? await k.choose('Which car goes on the trailer?', list.map(car => ({ car, name: k.name(car) }))) : list[0]; if (c === undefined) return; const at = await this.now(), r = this.rig(t); if (!at || !r || !t.open) return; if (this.behind(r.start, at)) return k.note('Your car stands behind the ramps. Drive it out of the way first.');
    t.front = { car: k.me(), at: four(at) }; k.note(`Drive ${k.name(c)} up the ramps, slowly and straight.`); k.go(c, r.start);
  }
  /** The car is on it. Whoever has pulled the trailer, or else another car that can, goes in front. */
  private async strap(t: Trailer) {
    const k = this.k, me = k.me(), puller = t.front?.car ?? k.others().find(c => canPull(k.vehicle(c), CARRIER.id)); if (puller === undefined) return k.note('You need a second car that can pull it.'); const q = await this.now(), r = this.rig(t), b = k.body(), v = k.vehicle(me); if (!q || !r || !b || !v || !t.at || !onto(r, b.file, b.pos).on) return;
    const whole = b.file.nodes.length === carOf(v, 'fine').nodes.length; t.load = { car: me, pos: inText(whole ? riderOf(r, b.file, v, undefined, b.pos).pos : finerOf(b.file, riderOf(r, b.file, v, undefined, b.pos))) }; const at = before(carOf(k.vehicle(puller)!, 'fine'), { kind: t.kind, at: place(t.at) }); t.at = t.open = t.front = undefined; t.on = true; k.note(`${big(k.name(me))} is strapped down. You drive ${k.name(puller)} now.`); k.go(puller, at);
  }
  private async unload(t: Trailer) {
    const k = this.k, q = await this.now(), r = this.rig(t), c = t.load?.car; if (!q || !r || c === undefined) return; if (this.behind(r.start, q)) return k.note('Your car stands behind the ramps. Drive it out of the way first.'); t.load = undefined; t.front = { car: k.me(), at: four(q) }; k.note(`You sit in ${k.name(c)} now. Behind the trailer you can drive off.`); k.go(c, r.start);
  }
  private async back(t: Trailer) { const k = this.k; if (!await this.now() || !t.front) return; const { car, at } = t.front; t.front = undefined; k.go(car, place(at)); }
}
