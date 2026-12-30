// The two looks of the game. The classic one is the page as it stands in index.html: a panel beside the picture, and one long menu. The new one fills the window with the picture, lays
// an instrument cluster and a slim bar over it, lets the panel slide in, and sorts the menu into pages with pictures. There is only one set of buttons, sliders and numbers: for the new
// look they move to other places, and for the classic one back to where they were. So both looks can do the same, and nothing has to be told twice.
import './face.css';
import { jobOf, type JobKind } from './jobs.ts';
import { PRESETS, type Preset } from './presets.ts';

export type Look = 'new' | 'classic';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, one = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const PICTURES = import.meta.glob<string>('./pictures/*.webp', { eager: true, import: 'default' }), picture = (name: string) => PICTURES[`./pictures/${name}.webp`];
/** `make('b.big#name', 'text', …)`: an element with its classes and its id. */
const make = (what: string, ...inside: (Node | string)[]) => { const [, tag, rest] = /^(\w+)(.*)$/.exec(what)!, e = document.createElement(tag); for (const [, k, n] of rest.matchAll(/([.#])([\w-]+)/g)) if (k === '#') e.id = n; else e.classList.add(n); e.append(...inside); return e; };
const press = (what: string, text: string, act: () => void) => { const b = make(what, text) as HTMLButtonElement; b.type = 'button'; b.onclick = act; return b; };

/** The pages of the new menu: name, heading, what stands below it. A text in the list is a heading, `#id` or `.class` something that moves there from the classic page. */
const PAGES: { id: string; name: string; title: string; about: string; holds: string[] }[] = [
  { id: 'drive', name: 'Drive', title: 'Where to?', about: 'Every place is open. Your vehicle comes along.', holds: ['.careerOpen', '.careerSaves', '.careerJobs', '#go', 'Work in the city', '#jobsMenu'] },
  { id: 'build', name: 'Build', title: 'Build your own', about: 'Put cars, walls, ramps, barriers and dummies wherever you like, then drive there. What you placed stays until you clear it.', holds: ['#buildMenu'] },
  { id: 'compete', name: 'Compete', title: 'Race and wreck', about: 'Against the computer, or against your friend while you play together.', holds: ['.raceOpen', '.crushOpen', '.huntOpen', '.derbyOpen', '.dragOpen'] },
  { id: 'multi', name: 'Multiplayer', title: 'Play with a friend', about: 'Two players, each on their own computer. One hosts, the other joins with a code.', holds: ['#multi'] },
  { id: 'tests', name: 'Crash tests', title: 'Crash tests', about: 'One click and it hits. The speed can be set in the panel on the right afterwards.', holds: ['One car', '#walls', 'Two cars', '#others'] },
  { id: 'car', name: 'Your car', title: 'Your car', about: 'Twelve on wheels and one on tracks.', holds: ['.tools', '#vehicleMenu', '#towMenu'] },
  { id: 'world', name: 'World', title: 'Traffic and trouble', about: 'Who else is on the road, and what can go wrong.', holds: ['.traffic', 'Breakdowns and fuel', '.breakdowns', '.fuelOn', '.fuelHaste', '.fireEase', '.brigadeOn'] },
  { id: 'controls', name: 'Controls', title: 'Controls', about: 'How the vehicle listens to you, and what every key does.', holds: ['Handling', '#handlingMenu', 'Steering', '#steeringMenu', 'Gas pedal (W)', '#gasWayMenu', '.brakes', 'Keys', '.keyboard'] },
  { id: 'settings', name: 'Settings', title: 'Settings', about: 'How the game looks, and how finely it calculates.', holds: ['Look', '.looks', '.graphics', '.finely', '.wrecks', 'Car structure', '.structure', '.structureAbout', '.checked'] },
];
/** What the keys do, in groups. */
const KEYS: [string, [string, string][]][] = [
  ['Driving', [['W A S D', 'Drive, also with the arrow keys'], ['Space', 'Handbrake'], ['R', 'Repair, in the park on the nearest road'], ['Q E', 'Indicators; the key right of the full stop: hazard lights'], ['O', 'Bus: doors. Fire truck and police: siren'], ['L', 'Trailer: hitch it up or unhitch it'], ['U', 'Car trailer: ramps down or up'], ['Enter', 'Tow cable; full stop pulls in, comma lets out'], ['F', 'Fill up at a gas pump'], ['Right of P', 'How the rear wheels steer, if they can; by hand: left and right arrow'], ['Right of L', 'Low range, if there is one']]],
  ['Seeing', [['C', 'Next camera'], ['Z', 'Free camera, in the park and the city'], ['B', 'Body, X-ray or beams'], ['K', 'Replay; Space plays, left and right step'], ['T', 'Slow motion'], ['P', 'Pause'], ['F I Y', 'Driving, impact and dummy forces']]],
  ['Going places', [['Esc', 'Menu'], ['Tab', 'Panel on the right'], ['0', 'Free drive'], ['N', 'Nature park, then the city'], ['1 2', 'As the police: road block, spike strip'], ['X', 'Crash test center'], ['+', 'Build on this map; again: drive on'], ['1 – 9', 'Crash tests'], ['G', 'Garage']]],
  ['Building', [['W A S D', 'Move the map; C tilts it'], ['Arrows', 'Move what is chosen, with Shift 1 m'], ['Q E', 'Turn it'], ['Del', 'Remove it; Ctrl + Z undoes'], ['Enter', 'Drive']]],
  ['Tank and fire truck', [['Click', 'Tank: fire. Right click: sight'], ['E', 'Other shell'], ['Q', 'Sight and zoom'], ['L', 'Stabilizer; fire truck: water cannon'], ['O', 'Mouse aim on or off']]],
  ['Everything else', [['V', 'Next way of steering'], ['H', 'Easy or realistic handling'], ['M', 'Sound'], ['Shift M', 'Whole map, or click the small one'], ['J U', 'See and mark hits'], ['E Q', 'Gears up and down, with manual gears']]],
];
/** In which part of the panel each piece of it belongs; what is in none of them is in the menu. */
const TABS: [string, string, string][] = [
  ['car', 'Car', 'dl.running,dl.driving,#cars,section.center,.testing.preset,.preset.picks,section.driving.picks,section.brakes,.crew'],
  ['world', 'World', '.inDuo,.inHunt,.inDerby,.inStrip,.trails,.racePick,.traffic,.jobs,.cabled,section:has(.breakdowns)'],
  ['view', 'View', 'section:has(#rates),section:has(#views),section:has(#moving),section:has(#cameras)'],
];
const SVG = 'http://www.w3.org/2000/svg', R = 84, FROM = 140, SPAN = 260; // of the dial: its radius, and where its arc begins and how far it goes, in degrees
const at = (deg: number, r = R) => { const a = deg * Math.PI / 180; return `${(100 + r * Math.cos(a)).toFixed(1)} ${(100 + r * Math.sin(a)).toFixed(1)}`; }, arc = (from: number, to: number, r = R) => `M${at(from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, r)}`;

/** A crash test from above, drawn from what the test really is. */
export function plan(p: Preset) {
  const car = (x: number, y: number, deg: number, fill: string) => `<g transform="translate(${x} ${-y}) rotate(${-deg})" fill="${fill}"><rect x="-2.25" y="-.9" width="4.5" height="1.8" rx=".42"/><path d="M.95-.68 .4-.6V.6L.95.68Q1.15 0 .95-.68ZM-1.3-.62-1.72-.68Q-1.9 0-1.72.68L-1.3.62Z" fill="#0b1d22"/></g>`;
  const deg = Math.round(p.heading * 180 / Math.PI), half = (d: number) => (Math.abs(d) % 180 === 90 ? 0.9 : 2.25), roll = !!p.tumble, lean = p.boxes.some(b => b.yaw) ? 0.8 : 0, back = roll ? -1.6 : -1.9 - half(deg) - lean, o = p.other;
  const walls = p.boxes.map(b => `<rect x="${-b.halfX}" y="${-b.halfY}" width="${2 * b.halfX}" height="${2 * b.halfY}" transform="translate(${b.x} ${-b.y}) rotate(${-b.yaw * 180 / Math.PI})" class="wall"/>`).join('') + p.poles.map(q => `<circle cx="${q.x + 0.15}" cy="${-q.y}" r=".34" class="wall"/>`).join('');
  const arrow = (x: number, y: number, way: number) => `<path d="M${x - way * 1.1} ${y}H${x}m${-way * 0.45}-.42L${x} ${y}l${-way * 0.45} .42" class="way"/>`;
  return `<svg class="art plan" viewBox="-7.4 -3.1 11 6.2" aria-hidden="true">${walls}${o ? car(half(Math.round(o.heading * 180 / Math.PI)) + 0.1, o.y, o.heading * 180 / Math.PI, '#4f9dff') : ''}${car(back, 0, deg, '#ff5344')}${roll ? '<path d="M-.2-1.5Q1.6-2.6 2.6-.6m-.62-.24L2.6-.6l.36-.62" class="way"/>' : arrow(-0.35 - lean, 0, 1)}</svg>`;
}

export class Face {
  look: Look = 'classic'; page = 'drive';
  private spots: [Element, Comment][] = []; private made: Element[] = []; private hung: Element[] = [];
  private digits?: HTMLElement; private rev?: SVGPathElement; private redArc?: SVGPathElement; private ticks?: SVGGElement; private speed = -1; private turned = -1; private red = 0; private told = 0; private hints = 0;
  private open = { drive: false, still: innerWidth > 700 }; // whether the panel is there: while driving, and in the crash tests
  private on: { side: (covered?: number) => void; cover: (right: number, below: number) => void; changed: () => void };

  /** `side`: shows the car beside a menu that covers so many pixels on the left, or goes back to the camera. `cover`: the panel hides so much of the picture. `changed`: another look. */
  constructor(on: Face['on']) {
    this.on = on; const menu = $<HTMLDialogElement>('menu'); menu.addEventListener('close', () => { document.body.classList.remove('inMenu'); if (this.look === 'new') this.on.side(); });
    $('lookNew').onclick = () => { this.set('new'); this.turn('drive'); };
    addEventListener('resize', () => { if (menu.open) this.present(); });
    new MutationObserver(() => { if ($('hint').textContent) this.hint(); }).observe($('hint'), { childList: true, characterData: true, subtree: true });
    try { const p = JSON.parse(localStorage.getItem('panel') ?? '{}'); if (typeof p?.drive === 'boolean') this.open.drive = p.drive; if (typeof p?.still === 'boolean' && innerWidth > 700) this.open.still = p.still; } catch { /* private window, or not ours */ }
  }
  private get drives() { return document.body.classList.contains('drive'); }
  /** Whether the panel can be seen now. In the new look only; the classic one always has it. */
  get panel() { return this.look === 'new' && (document.body.classList.contains('editing') || (this.drives ? this.open.drive : this.open.still)); }

  set(look: Look, keep = true) {
    if (keep) try { localStorage.setItem('look', look); } catch { /* private window */ }
    if (look === this.look) return; this.look = look; document.body.classList.toggle('new', look === 'new'); document.body.dataset.look = look;
    if (look === 'new') this.build(); else { this.on.side(); this.on.cover(0, 0); this.back(); }
    this.sync(); this.on.changed(); if ($<HTMLDialogElement>('menu').open) { if (look === 'new') this.opened(); else $('lookNew').focus(); }
  }

  // ---- moving things there and back
  private put(e: Element | null, into: Element, before: Node | null = null) { if (!e) return; const mark = document.createComment(''); e.replaceWith(mark); into.insertBefore(e, before); this.spots.push([e, mark]); }
  private add<T extends Element>(e: T, into: Element, before: Node | null = null) { into.insertBefore(e, before); this.made.push(e); return e; }
  private back() {
    for (const [e, mark] of this.spots.reverse()) mark.replaceWith(e); for (const e of [...this.made, ...this.hung]) e.remove(); this.spots = []; this.made = []; this.hung = []; this.digits = undefined; this.speed = this.turned = -1; this.red = 0;
    for (const e of document.querySelectorAll<HTMLElement>('aside>[data-tab]')) delete e.dataset.tab; document.getElementById('carMap')?.removeAttribute('id'); document.body.classList.remove('panel');
  }
  private build() {
    const stage = $('stage'), aside = one('aside'), menu = $<HTMLDialogElement>('menu');
    // Over the picture: the bar, what is going on at the left, the map and the race at the right, the instruments below it.
    const bar = this.add(make('nav#bar'), stage); bar.setAttribute('aria-label', 'Game');
    for (const q of ['#menuOpen', '#crash', '#change', '#build', '#replay', '#pause', '#camera', '#fly', 'aside .mute']) this.put(one(q), bar);
    const more = press('button#panelOn', 'Panel', () => { this.slide(); $('panelOn').blur(); }); more.title = 'Panel with numbers, damage and settings (Tab)'; bar.append(more);
    for (const [id, title] of [['menuOpen', 'Menu (Esc)'], ['crash', 'R'], ['replay', 'Replay (K)'], ['pause', 'Pause (P)'], ['camera', 'Next camera (C)'], ['fly', 'Free camera (Z)']]) $(id).title = title;
    const left = this.add(make('div#hudLeft'), stage), right = this.add(make('div#hudRight'), stage), low = this.add(make('div#hudLow'), stage), foot = this.add(make('div#hudFoot'), stage), row = make('div#signs'); for (const q of ['#status', '#axles', '#signals', '#hint']) this.put(one(q), foot);
    for (const id of ['hunt', 'police', 'job', 'cable', 'pump', 'faults', 'windows', 'meter']) this.put($(id), left); this.put($('map'), right); right.append(row); this.put($('limit'), row); this.put($('gasSays'), row); for (const id of ['race', 'laps', 'trail', 'drag']) this.put($(id), right);
    this.put($('tender'), low); low.append(this.cluster()); this.put($('extraPower'), $('dialBox')); this.put($('gauge'), $('dialBox'));
    // The panel: its pieces in three parts, only one of which is seen.
    const tabs = this.add(make('div#panelTabs'), aside, aside.children[1]); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Parts of the panel');
    for (const [id, name, holds] of TABS) { const b = press('button', name, () => this.tab(id)); b.dataset.v = id; tabs.append(b); for (const e of aside.querySelectorAll<HTMLElement>(holds)) if (e.parentElement === aside) e.dataset.tab = id; }
    const shut = press('button#panelOff', 'Close', () => this.slide(false)); this.add(shut, one('aside>header')); this.tab(aside.dataset.tab ?? 'car');
    // The menu.
    const nav = this.add(make('div#nav'), menu), pages = this.add(make('div#pages'), menu), beside = this.add(make('div#beside'), menu); nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', 'Pages of the menu');
    this.put($('title'), nav); for (const p of PAGES) { const b = press('button', p.name, () => this.turn(p.id)); b.dataset.v = p.id; nav.append(b); }
    const end = make('div#navEnd'); this.put(one('#menu>header .mute'), end); end.append(press('button#lookClassic', 'Classic look', () => this.set('classic'))); nav.append(end);
    beside.append(press('button#driveOn', 'Drive on', () => menu.close())); beside.onclick = e => { if (e.target === beside) menu.close(); };
    for (const p of PAGES) pages.append(this.fill(p));
    this.pictures(); this.turn(this.page);
  }
  private fill(p: typeof PAGES[number]) {
    const s = make('section', make('h2.head', p.title), make('p.lead', p.about)), menu = $('menu'), box = (q: string) => menu.querySelector(q), from = (q: string) => document.querySelector(`aside ${q}`)?.closest('section') ?? null; s.dataset.page = p.id;
    let into: Element = s; if (p.id === 'compete') s.append(into = make('div.set.cards'));
    for (const h of p.holds) {
      if (!/^[.#]/.test(h)) { s.append(make('h3', h)); continue; }
      if (h === '.tools') { const t = make('div.tools3'); s.append(t); for (const q of ['.tuneOpen', '.savedOpen', '.worksOpen']) this.put(box(q), t); }
      else if (h === '.looks') s.append(this.looks()); else if (h === '.keyboard') s.append(keys());
      else if (h === '.graphics') this.put(from('#quality'), s); else if (h === '.finely') this.put(from('#detail'), s); else if (h === '.wrecks') this.put(document.getElementById('wrecks'), s); else if (h === '.checked') this.put(from('#test'), s);
      else if (h === '.traffic') this.put(menu.querySelector('.traffic'), s); else if (/^\.(breakdowns|fuel|fire|brigade)/.test(h)) this.put(box(h)?.closest('label') ?? null, s);
      else this.put(box(h), into);
    }
    return s;
  }
  private looks() {
    const set = make('div.set.looks'); for (const [id, name, about] of [['new', 'New', 'The picture fills the window, instruments lie on it, the panel slides in'], ['classic', 'Classic', 'A panel with all numbers and settings always beside the picture']] as const) { const b = press('button', name, () => this.set(id)); b.append(make('small', about)); b.dataset.v = id; b.setAttribute('aria-pressed', String(id === 'new')); b.insertAdjacentHTML('afterbegin', `<i class="${id}" aria-hidden="true"><b></b></i>`); set.append(b); } return set;
  }
  /** Pictures on the buttons: taken in the game itself, and the crash tests drawn from their numbers. */
  private pictures() {
    const hang = (b: Element | null, name: string) => { const src = picture(name); if (!b || !src) return; const i = make('img.art') as HTMLImageElement; i.src = src; i.alt = ''; i.draggable = false; b.prepend(i); this.hung.push(i); };
    for (const b of $('go').children) hang(b, (b as HTMLElement).dataset.v!); for (const b of $('buildMenu').children) hang(b, (b as HTMLElement).dataset.v!); for (const b of $('vehicleMenu').children) hang(b, `car-${(b as HTMLElement).dataset.v}`);
    for (const [q, name] of [['.raceOpen', 'race'], ['.crushOpen', 'crush'], ['.huntOpen', 'hunt'], ['.derbyOpen', 'derby'], ['.dragOpen', 'drag'], ['.duoStart', 'friend'], ['.duoOpen', 'join']]) hang(one(`#pages ${q}`), name);
    for (const b of $('jobsMenu').children) hang(b, `car-${jobOf((b as HTMLElement).dataset.v as JobKind)!.usual}`);
    for (const id of ['walls', 'others']) for (const b of $(id).children) { const p = PRESETS.find(q => q.id === (b as HTMLElement).dataset.v); if (!p) continue; b.insertAdjacentHTML('afterbegin', plan(p)); this.hung.push(b.firstElementChild!); }
  }
  private cluster() {
    const box = make('div#cluster'); box.innerHTML = `<svg id="hurt" viewBox="0 0 92 204" aria-hidden="true"></svg><div id="dialBox"><div id="dial" aria-hidden="true"><svg viewBox="0 0 200 178"><path class="groove" d="${arc(FROM, FROM + SPAN)}"/><path class="red"/><path class="rev" d="${arc(FROM, FROM + SPAN)}" pathLength="100"/><g class="ticks"></g></svg><b>0</b><small>km/h</small><i></i></div></div>`;
    this.digits = box.querySelector('b')!; this.rev = box.querySelector('.rev')!; this.redArc = box.querySelector('path.red')!; this.ticks = box.querySelector('.ticks')!; const use = document.createElementNS(SVG, 'use'), car = document.querySelector('#cars svg')!; car.id = 'carMap'; use.setAttribute('href', '#carMap'); use.setAttribute('width', '92'); use.setAttribute('height', '204'); box.querySelector('#hurt')!.append(use);
    return box;
  }

  // ---- using it
  /** Another page of the menu. */
  turn(id: string) {
    this.page = id; for (const b of $('nav')?.querySelectorAll<HTMLElement>('[data-v]') ?? []) { b.setAttribute('aria-pressed', String(b.dataset.v === id)); if (b.dataset.v === id && $<HTMLDialogElement>('menu').open) { if (id === PAGES[0].id) $('nav').scrollLeft = 0; else b.scrollIntoView({ block: 'nearest', inline: 'center' }); } }
    for (const s of $('pages')?.children ?? []) (s as HTMLElement).hidden = (s as HTMLElement).dataset.page !== id; if ($('pages')) $('pages').scrollTop = 0; $('menu').dataset.page = id;
  }
  /** The menu has just been opened. */
  opened() { if (this.look !== 'new') return; document.body.classList.add('inMenu'); $('nav').querySelector<HTMLElement>(`[data-v="${this.page}"]`)?.focus(); this.turn(this.page); this.present(); }
  /** The car beside the menu, where there is room for it. */
  present() { if (this.look !== 'new' || !$<HTMLDialogElement>('menu').open) return; const covered = $('nav').offsetWidth + $('pages').offsetWidth; if (innerWidth - covered > 260 && this.drives) this.on.side(covered); }
  tab(id: string) { one('aside').dataset.tab = id; for (const b of $('panelTabs').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === id)); one('aside').scrollTop = 0; }
  /** Slides the panel in or out. */
  slide(to = !this.panel, focus = false) {
    if (this.look !== 'new') return; if (this.drives) this.open.drive = to; else this.open.still = to; try { localStorage.setItem('panel', JSON.stringify(this.open)); } catch { /* private window */ }
    this.sync(); if (focus && to) $('panelTabs').querySelector<HTMLElement>('[aria-pressed=true]')?.focus(); else if (!to && one('aside').contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
  /** After anything has changed that decides what can be seen. */
  sync() {
    if (this.look !== 'new') return; const there = this.panel, b = $('panelOn'), pressed = String(there); document.body.classList.toggle('panel', there); one('aside').inert = !there; b.setAttribute('aria-pressed', pressed); const over = there && this.drives, narrow = innerWidth <= 700; this.on.cover(over && !narrow ? one('aside').offsetWidth : 0, over && narrow ? one('aside').offsetHeight : 0);
    const world = $('panelTabs').querySelector<HTMLElement>('[data-v=world]')!; world.hidden = !this.drives; if (world.hidden && one('aside').dataset.tab === 'world') this.tab('car'); $('driveOn').textContent = this.drives ? 'Drive on' : 'Close';
  }
  /** The line about the keys stays only for a while. */
  private hint() { document.body.classList.add('hinting'); clearTimeout(this.hints); this.hints = window.setTimeout(() => document.body.classList.remove('hinting'), 14000); }
  /** Once per picture: the instruments. `red`: where the red part of the dial begins, in turns per minute. */
  tick(kmh: number, rpm: number, red: number, gear: string, now: number) {
    if (!this.digits) return; const top = red * 1.12, share = Math.max(0, Math.min(1, rpm / top));
    if (red !== this.red) { this.red = red; const step = red > 9500 ? 4000 : red > 3600 ? 1000 : 500; let d = ''; for (let r = 0; r <= top; r += step) { const a = FROM + SPAN * r / top; d += `<path d="M${at(a, R - 11)}L${at(a, R - 17)}"/><text x="${at(a, R - 28).split(' ')[0]}" y="${at(a, R - 28).split(' ')[1]}">${step < 1000 ? (r / 1000).toFixed(1).replace('.0', '') : r / 1000}</text>`; } this.ticks!.innerHTML = d; this.redArc!.setAttribute('d', arc(FROM + SPAN * red / top, FROM + SPAN)); }
    if (Math.abs(share - this.turned) > 0.003) { this.turned = share; this.rev!.style.strokeDashoffset = (100 - share * 100).toFixed(1); this.rev!.classList.toggle('high', rpm > red * 0.97); }
    const v = Math.round(Math.abs(kmh)); if (v !== this.speed && now - this.told > 70) { this.speed = v; this.told = now; this.digits.textContent = String(v); } const g = this.digits.parentElement!.querySelector('i')!; if (g.textContent !== gear) g.textContent = gear;
  }
}

function keys() {
  const box = make('div.keyboard'); for (const [name, list] of KEYS) { const dl = make('dl'); for (const [k, what] of list) { const dt = make('dt'); for (const part of /^[A-Z0-9] |^F I/.test(k) && !k.includes('–') ? k.split(' ') : [k]) dt.append(make('kbd', part)); dl.append(make('div', dt, make('dd', what))); } box.append(make('section', make('h4', name), dl)); }
  return box;
}
