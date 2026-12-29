// All sound is made here from the lists of samples in tones.ts and from noise, so there are no audio files to load.
import type { Stats } from './sim.ts';
import { DID } from './shells.ts';
import { AT_ONCE, type Heard } from './others.ts';
import { airDoor, bellLoop, blast, cannon, clatterLoop, LINKS, burst, clank, crunch, engineLoop, FLAPS, flapLoop, railLoop, relayClick, shatter, squealLoop, VOICES, type Voice } from './tones.ts';

/** Which of the two recordings of an engine is heard at `rpm`, 0 the slow one to 1 the fast one; how open it sounds; and how loud it is with that much gas. */
function running(v: Voice, rpm: number, gas: number, most = 1.1) {
  const [low, high] = v.at, rev = Math.max(rpm, 300), turning = Math.min(most, rev / high);
  return { rev, mix: Math.min(1, Math.max(0, Math.log(rev / (low * 1.25)) / Math.log(high / low / 1.5))) * Math.PI / 2, tone: 320 + 900 * turning + gas * (900 + 3600 * turning), loud: rpm > 60 ? v.loud * (v.whine ? Math.min(1, rpm / 1500) * (0.05 + 0.16 * gas + 0.07 * turning) : 0.1 + 0.13 * gas + 0.08 * turning) : 0 };
}

export class Sound {
  /** How loud fires are where one looks from, 0 to 1. */
  flames = 0;
  /** The same for the water of a fire truck. */
  water = 0;
  on: boolean;
  private ctx?: AudioContext;
  private nodes?: ReturnType<typeof build>;
  private last?: Stats;
  private glass = 0;
  /** How loud the exhaust of the player's car is, times what it was built with. */
  pipes = 1;
  private loud = 0;
  private quietUntil = 0;
  private crunchAt = 0;
  private vehicle = 'sedan';
  private gas = 0;
  private lit?: boolean;

  constructor() {
    try { this.on = localStorage.getItem('sound') !== 'off'; } catch { this.on = true; }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.ctx?.suspend(); else if (this.on) this.ctx?.resume(); });
  }

  /** Building the sounds takes a moment, so do it while the menu is up and not during the first crash. */
  prepare() {
    if (this.on && !this.ctx) try { this.ctx = new AudioContext(); this.nodes = build(this.ctx, this.vehicle); this.learn(this.due); } catch { this.on = false; }
  }

  /** Browsers only allow sound after a key press, click or touch: call this from one. */
  unlock() {
    this.prepare();
    if (this.on && this.ctx && this.ctx.state !== 'running') this.ctx.resume();
  }

  toggle() {
    this.on = !this.on;
    try { localStorage.setItem('sound', this.on ? 'on' : 'off'); } catch { /* private window */ }
    if (this.on) this.unlock(); else this.ctx?.suspend();
  }

  /** A new run: forget the old one. */
  reset() { this.last = undefined; this.glass = 0; this.gates.clear(); this.hush(); }

  /** The replay jumps: what happened in between makes no sound. */
  skipTo(s: Stats, glass: number) { this.last = s; this.glass = glass; }

  hush() { const n = this.nodes; if (n) for (const g of [n.engine, n.road, n.wind, n.skid, n.scrub, n.crunch, n.scrape, n.siren, n.bell, n.blow, n.rolling, n.flap, n.steam, n.fire, n.crackle, n.clatter, ...n.others.map(o => o.gain)]) g.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.04); }

  /** Which car's engine is heard. */
  voice(vehicle: string) { this.vehicle = vehicle; if (this.nodes && this.nodes.running !== vehicle) this.nodes.motor(vehicle); }
  /** An engine of the player's own, from the workshop: gives the name to call it by. */
  own(name: string, voice: Voice) { VOICES[name] ??= voice; return name; }
  /** Only an engine, on the test bench. `gas` 0..1; nothing else is heard. */
  bench(name: string, rpm: number, gas: number) {
    this.voice(name); const n = this.nodes; if (!n || !this.on) return; const v = VOICES[n.running], [low, high] = v.at, t = this.ctx!.currentTime, to = (p: AudioParam, x: number) => p.setTargetAtTime(x, t, 0.03), rev = Math.max(rpm, 300), mix = Math.min(1, Math.max(0, Math.log(rev / (low * 1.25)) / Math.log(high / low / 1.5))), turning = Math.min(1.3, rev / high);
    this.inside(false); to(n.slowRate, rev / low); to(n.fastRate, rev / high); to(n.slowly.gain, Math.cos(mix * Math.PI / 2)); to(n.fast.gain, Math.sin(mix * Math.PI / 2)); to(n.tone, 320 + 900 * turning + gas * (900 + 3600 * turning)); to(n.engine.gain, rpm > 60 ? v.loud * (0.1 + 0.13 * gas + 0.08 * turning) : 0);
  }
  /** The engines of other cars, see others.ts: once per picture, those that are to be heard now. */
  others(list: Heard[], rate: number) {
    const n = this.nodes; if (!n || !this.on || rate === 0) return; const t = this.ctx!.currentTime, slow = Math.max(0.35, rate ** 0.4), to = (p: AudioParam, x: number, ease = 0.04) => p.setTargetAtTime(x, t, ease);
    for (const o of n.others) if (o.key && !list.some(h => h.key === o.key)) { o.key = ''; o.free = t + 0.3; to(o.gain.gain, 0, 0.06); }
    for (const h of list) {
      let o = n.others.find(o => o.key === h.key); const fresh = !o; if (!o) { o = n.others.find(o => !o.key && o.free <= t); if (!o) continue; o.key = h.key; n.voiced(o, h.vehicle); } // the one before it has to fade away first
      const v = VOICES[o.running], r = running(v, h.rpm, h.gas), by = h.pitch * slow, set = (p: AudioParam, x: number) => (fresh ? p.setValueAtTime(x, t) : to(p, x));
      set(o.rates[0], r.rev / v.at[0] * by); set(o.rates[1], r.rev / v.at[1] * by); set(o.slowly.gain, Math.cos(r.mix)); set(o.fast.gain, Math.sin(r.mix)); set(o.pan.pan, h.pan); set(o.tone, r.tone * slow * (0.45 + 0.55 * Math.sqrt(h.near))); to(o.gain.gain, r.loud * h.near * 1.8, 0.05);
    }
  }
  /** Gets ready how these vehicles sound, one after the other: during the drive nothing should have to wait for it. */
  learn(vehicles: string[]) { this.due = [...new Set([...this.due, ...vehicles])]; if (this.nodes) this.due.forEach((v, k) => setTimeout(() => this.nodes!.learn(v), 40 * k)); }
  private due: string[] = [];
  /** Something in it breaks. */
  bang() { const n = this.nodes; if (!n || !this.on) return; n.thud(0.9, 1); n.play(n.crunches[1], 0.8, 0.9); n.play(n.clanks[0], 0.6, 0.8, 0.08); n.play(n.clanks[2], 0.5, 1, 0.3); }
  /** From the driver's seat everything outside sounds duller. */
  inside(on: boolean) { if (this.nodes) this.nodes.ear.frequency.setTargetAtTime(on ? 2600 : 18000, this.ctx!.currentTime, 0.08); }

  /** The relay of the indicators under the dashboard, heard only by who sits inside. `lit`: whether the lamps are alight, undefined with nothing on or from outside. Once per picture. */
  tick(lit: boolean | undefined, rate: number) {
    const n = this.nodes, was = this.lit; this.lit = lit; if (!n || !this.on || lit === was || (lit === undefined ? !was : was === undefined && !lit)) return;
    n.click(n.relay[lit ? 0 : 1], 0.4, Math.max(0.5, Math.min(1, rate) ** 0.25));
  }

  /** The doors of the buses around, each heard when it starts to move. `skip`: only takes note, after a jump in the replay. */
  doors(list: { key: string; way: number; near: number; pan: number }[], rate: number, skip = false) {
    const n = this.nodes; for (const g of list) { const was = this.gates.get(g.key); this.gates.set(g.key, g.way); if (n && this.on && !skip && rate > 0 && was !== undefined && was !== g.way) n.play(n.gates[1 - g.way], 0.75 * g.near, Math.max(0.4, Math.min(1.5, rate ** 0.5)), 0, g.pan); }
    if (this.gates.size > list.length) for (const k of this.gates.keys()) if (!list.some(g => g.key === k)) this.gates.delete(k);
  }
  private gates = new Map<string, number>();

  /** How close the nearest siren is: 0 out of hearing, 1 right here. */
  siren(near: number, rate: number, own = false) {
    const n = this.nodes; if (!n || !this.on) return;
    const t = this.ctx!.currentTime, s = Math.max(0.4, rate ** 0.4), f = own ? ((t * s * 0.95) % 1 < 0.5 ? 560 : 745) : 760 + 330 * Math.sin(t * 2.2) + (near > 0.75 ? 90 * Math.sin(t * 19) : 0); // up and down, trembling when close; the fire truck's has two tones
    n.siren.gain.setTargetAtTime(own ? 0.045 : near * near * 0.075, t, 0.08); n.wail.setTargetAtTime(f * s, t, 0.03); n.wail2.setTargetAtTime(f * 1.006 * s, t, 0.03);
  }

  /** The railway: how near the next ringing crossing, a train blowing its horn and a rolling train are, 0 to 1, and how fast that one goes in m/s. */
  rails(r: { bell: number; horn: number; roll: number; speed: number } | undefined, rate: number) {
    const n = this.nodes; if (!n || !this.on || (!r && !this.railway)) return; this.railway = !!r;
    const t = this.ctx!.currentTime, s = Math.max(0.4, rate ** 0.4), { bell = 0, horn = 0, roll = 0, speed = 0 } = r ?? {};
    n.bell.gain.setTargetAtTime(bell * bell * 0.16, t, 0.06); n.bellRate.setTargetAtTime(s, t, 0.05); n.blow.gain.setTargetAtTime(horn * horn * 0.2, t, horn ? 0.05 : 0.12); for (const o of n.pipes) o.detune.setTargetAtTime(1200 * Math.log2(s), t, 0.05);
    n.rolling.gain.setTargetAtTime(roll * roll * Math.min(1, speed / 12) * 0.8, t, 0.08); n.rollRate.setTargetAtTime(Math.max(0.2, speed / 20) * s, t, 0.1);
  }
  private railway = false;

  /** What a shell has done, `away` metres from whoever listens. The sound needs its time to get there. */
  shot(kind: number, away: number, rate: number) {
    const n = this.nodes; if (!n || !this.on || rate === 0) return;
    const slow = Math.max(0.35, rate ** 0.4), later = Math.min(2.5, away / 343) / slow, loud = 1 / (1 + (away / 70) ** 1.2);
    if (kind === DID.fired || kind === DID.firedDart) n.play(n.cannon, Math.min(1.4, 1.5 * loud), slow * (kind ? 1.12 : 1), later);
    else if (kind === DID.burst || kind === DID.ground || kind === DID.ammunition) n.play(n.blast, Math.min(1.5, (kind === DID.ammunition ? 2.2 : 1.7) * loud), slow * (kind === DID.ammunition ? 0.72 : 0.92 + Math.random() * 0.16), later);
    else if (kind === DID.dust) n.play(n.burst, 0.5 * loud, slow * 0.7, later);
    else { n.play(pick(n.clanks), 0.9 * loud, slow * 0.55, later); n.play(pick(n.crunches), 0.8 * loud, slow * 1.2, later); }
  }

  /** `rate` is the playback speed: slow motion also lowers the pitch. `glass` counts cracks and breaks so far. */
  update(s: Stats, driving: boolean, gas: number, rate: number, glass: number) {
    // A run starts undamaged, so a crash that happens before the first picture is drawn is still heard.
    const n = this.nodes, was = this.last ?? { time: 0, plastic: 0, fracture: 0, brokenBeams: 0, air0: 1, air1: 1, air2: 1, air3: 1 };
    this.last = s;
    if (!n || !this.on || rate === 0) { this.glass = glass; return; }
    const t = this.ctx!.currentTime, dt = s.time - was.time, slow = Math.max(0.35, rate ** 0.4);
    if (dt <= 0) return;
    const to = (p: AudioParam, v: number, ease = 0.03) => p.setTargetAtTime(v, t, ease);
    const speed = Math.hypot(s.vx, s.vy);

    // Two recordings of the engine, one slow and one fast, so that neither is played much faster than it was made for.
    // With gas it opens up and growls; without, it is dull. A damaged one misfires, a dead one is silent.
    const v = VOICES[n.running], [low, high] = v.at, rough = 1 - s.engine, rev = Math.max(s.rpm, 300), mix = Math.min(1, Math.max(0, Math.log(rev / (low * 1.25)) / Math.log(high / low / 1.5))), turning = Math.min(1.1, rev / high);
    this.gas += (gas - this.gas) * Math.min(1, dt * 14);
    to(n.slowRate, rev / low * slow); to(n.fastRate, rev / high * slow); to(n.slowly.gain, Math.cos(mix * Math.PI / 2)); to(n.fast.gain, Math.sin(mix * Math.PI / 2));
    to(n.tone, (320 + 900 * turning + this.gas * (900 + 3600 * turning)) * slow * (0.4 + 0.6 * this.pipes));
    to(n.engine.gain, driving && s.engine > 0.02 && s.rpm > 60 ? v.loud * this.pipes * (v.whine ? Math.min(1, s.rpm / 1500) * (0.05 + 0.16 * this.gas + 0.07 * turning) : 0.1 + 0.13 * this.gas + 0.08 * turning) * (Math.random() < rough * 0.5 ? 0.2 : 1) : 0);
    to(n.road.gain, Math.min(0.15, speed / 230)); to(n.wind.gain, Math.min(0.11, (speed / 75) ** 2 * 0.11));

    // Tires: they scrub when they slide a little, and squeal when they slide on asphalt.
    const tracks = n.running === 'tank', slide = tracks ? 0 : Math.max(0, s.skid - 0.8), squeal = Math.min(1, slide / 4);
    to(n.skid.gain, 0.13 * squeal, 0.05); to(n.scrub.gain, Math.min(0.11, slide * 0.03), 0.04); to(n.squeal, (0.86 + Math.min(s.skid, 9) * 0.035) * slow, 0.06);

    to(n.clatter.gain, tracks && driving ? Math.min(0.3, speed * 0.05 + s.skid * 0.03) : 0, 0.06); if (tracks) to(n.clatterRate, Math.min(3, Math.max(0.12, (speed + s.skid * 0.4) / 0.165 / LINKS)) * slow, 0.05);

    // Broken down: a flat tire beats once a turn, and a leaking radiator hisses.
    const air = [s.air0, s.air1, s.air2, s.air3], flat = 1 - Math.min(...air), before = [was.air0, was.air1, was.air2, was.air3];
    if (air.some((a, k) => a < 1 && (before[k] ?? 1) === 1)) n.play(n.burst, 0.7, slow);
    to(n.flap.gain, flat * Math.min(0.5, speed / 22)); to(n.flapRate, Math.max(0.05, speed / 1.7 / FLAPS) * slow);
    to(n.fire.gain, this.flames * 0.5, 0.15); to(n.crackle.gain, this.flames * (Math.random() < 0.3 ? 0.5 + 0.9 * Math.random() : 0.08), 0.012);
    to(n.steam.gain, driving && s.water > 0 && s.heat > 60 ? Math.max(this.water * 0.09, Math.min(0.05, 0.012 + s.leak * 0.045) * +(s.leak > 0)) : this.water * 0.09, 0.2);

    // Bending and tearing metal is as loud as the power it swallows.
    const power = Math.max(0, s.plastic + s.fracture - was.plastic - was.fracture) / dt;
    const loud = Math.min(1, Math.sqrt(power / 1.5e6));
    const ease = loud > this.loud ? 0.012 : 0.09 / slow; // starts at once, dies away
    this.loud = loud;
    to(n.crunch.gain, loud * 0.45, ease); to(n.scrape.gain, loud * loud * 0.2, ease);
    to(n.grind, (240 + 700 * loud) * slow); n.noise.playbackRate.setTargetAtTime(slow, t, 0.03);
    if (loud > 0.08 && t > this.crunchAt) { n.play(pick(n.crunches), 0.75 * loud ** 0.8, slow * (1.25 - 0.45 * loud) * (0.88 + Math.random() * 0.24)); this.crunchAt = t + (0.07 + 0.06 * Math.random()) / slow; }
    if (loud > 0.25 && t > this.quietUntil) { n.thud(loud, slow); this.quietUntil = t + 0.25 / slow; }
    const snapped = s.brokenBeams - was.brokenBeams;
    if (snapped > 0) n.play(pick(n.clanks), 0.28 * Math.min(1, 0.35 + snapped / 12), slow * (0.8 + Math.random() * 0.5));
    if (glass > this.glass) n.play(n.shatter, 0.4 * Math.min(1, 0.4 + (glass - this.glass) / 5), slow * (0.9 + Math.random() * 0.2));
    this.glass = glass;
  }
}
const pick = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];

export function build(ctx: BaseAudioContext, vehicle: string) {
  const gain = (v: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b;
  };
  const osc = (type: OscillatorType, f: number, to: AudioNode) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  const rate = ctx.sampleRate, clip = (d: Float32Array) => { const b = ctx.createBuffer(1, d.length, rate); b.getChannelData(0).set(d); return b; };
  const loop = (b: AudioBuffer, to: AudioNode) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(); return s; };
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 12; limit.connect(ctx.destination);
  const master = gain(0.8, limit), ear = filter('lowpass', 18000, 0.3, master), out = gain(1, ear);

  const data = new Float32Array(rate * 2); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(); noise.buffer = clip(data); noise.loop = true; noise.start();

  const engine = gain(0, out), low = filter('lowpass', 500, 0.8, engine), slowly = gain(1, low), fast = gain(0, low);
  const kept = new Map<string, AudioBuffer[]>(); let running = '', motors: AudioBufferSourceNode[] = [];
  const known = new Map<string, AudioBuffer[]>(), learn = (of: string) => { const name = VOICES[of] ? of : 'sedan'; let b = known.get(name); if (!b) known.set(name, b = VOICES[name].at.map(rpm => clip(engineLoop(VOICES[name], rpm, rate)))); return b; }; // the vehicles as they come, for other cars
  const motor = (of: string) => {
    const name = VOICES[of] ? of : 'sedan'; if (name === running) return;
    let b = kept.get(name); if (kept.size > 24) kept.clear(); if (!b) kept.set(name, b = VOICES[name].at.map(rpm => clip(engineLoop(VOICES[name], rpm, rate))));
    const rates = motors.map(m => m.playbackRate.value); for (const m of motors) { m.stop(); m.disconnect(); }
    motors = [loop(b[0], slowly), loop(b[1], fast)]; motors.forEach((m, i) => { m.playbackRate.value = rates[i] ?? 0.5; }); running = name;
  };
  motor(vehicle);
  // Other cars: each heard from its side.
  const others = Array.from({ length: AT_ONCE }, () => { const pan = ctx.createStereoPanner(); pan.connect(out); const g = gain(0, pan), low = filter('lowpass', 500, 0.8, g); return { key: '', free: 0, running: 'sedan', gain: g, pan, tone: low.frequency, slowly: gain(1, low), fast: gain(0, low), rates: [] as AudioParam[], loops: [] as AudioBufferSourceNode[] }; });
  const voiced = (o: (typeof others)[number], of: string) => { const name = VOICES[of] ? of : 'sedan'; if (o.loops.length && o.running === name) return; for (const l of o.loops) { l.stop(); l.disconnect(); } const b = learn(name); o.loops = [loop(b[0], o.slowly), loop(b[1], o.fast)]; o.rates = o.loops.map(l => l.playbackRate); o.running = name; };
  const road = gain(0, out); noise.connect(filter('lowpass', 300, 0.5, road));
  const wind = gain(0, out); noise.connect(filter('bandpass', 850, 0.5, wind));
  const skid = gain(0, out), squeal = loop(clip(squealLoop(rate)), filter('lowpass', 3800, 0.5, skid));
  const scrub = gain(0, out); noise.connect(filter('bandpass', 700, 0.8, scrub));
  const flap = gain(0, out), flapping = loop(clip(flapLoop(rate)), flap);
  const clatter = gain(0, out), links = loop(clip(clatterLoop(rate)), filter('lowpass', 3200, 0.4, clatter));
  const fire = gain(0, out); noise.connect(filter('lowpass', 260, 0.4, fire)); const crackle = gain(0, out); noise.connect(filter('bandpass', 2300, 0.9, crackle)); // roars, and crackles
  const steam = gain(0, out); noise.connect(filter('highpass', 4200, 0.6, steam));
  const crunched = gain(0, out), grind = filter('bandpass', 400, 0.7, crunched); noise.connect(grind);
  const scrape = gain(0, out); noise.connect(filter('highpass', 2600, 0.7, scrape));

  const siren = gain(0, out), horn = filter('bandpass', 1500, 0.8, siren), wail = osc('square', 760, gain(0.5, horn)), wail2 = osc('sawtooth', 765, gain(0.5, horn));
  const bell = gain(0, out), bells = loop(clip(bellLoop(rate)), bell), rolling = gain(0, out), rolls = loop(clip(railLoop(rate)), filter('lowpass', 1400, 0.4, rolling));
  const blow = gain(0, out), brass = filter('lowpass', 1700, 0.7, blow), pipes = [311, 370, 466, 554].map(f => osc('sawtooth', f, gain(0.24, brass)));
  let sounding = 0;
  return {
    noise, engine, road, wind, skid, scrub, scrape, siren, bell, bellRate: bells.playbackRate, rolling, rollRate: rolls.playbackRate, blow, pipes, flap, steam, fire, crackle, clatter, clatterRate: links.playbackRate, cannon: clip(cannon(rate)), blast: clip(blast(rate)), slowly, fast, motor, others, voiced, learn, crunch: crunched, ear, wail: wail.frequency, wail2: wail2.frequency,
    get running() { return running; }, get slowRate() { return motors[0].playbackRate; }, get fastRate() { return motors[1].playbackRate; },
    tone: low.frequency, squeal: squeal.playbackRate, flapRate: flapping.playbackRate, grind: grind.frequency,
    crunches: [1, 2, 3, 4].map(k => clip(crunch(rate, k))), clanks: [1, 2, 3].map(k => clip(clank(rate, k))), shatter: clip(shatter(rate)), burst: clip(burst(rate)),
    /** Plays one of them once. Never more than a dozen at a time: in a long crash the rest would only be mud. */
    play: (b: AudioBuffer, loud: number, speed: number, later = 0, side = 0) => {
      if (sounding >= 12) return;
      const pan = side ? ctx.createStereoPanner() : undefined; if (pan) { pan.pan.value = side; pan.connect(out); }
      const g = gain(loud, pan ?? out), s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = speed; s.connect(g); s.start(ctx.currentTime + later); sounding++; s.onended = () => { sounding--; g.disconnect(); pan?.disconnect(); };
    },
    gates: [clip(airDoor(rate, false)), clip(airDoor(rate, true))], relay: [clip(relayClick(rate, false)), clip(relayClick(rate, true))],
    /** The same for something inside the car: nothing dulls it. */
    click: (b: AudioBuffer, loud: number, speed: number) => { const g = gain(loud, master), s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = speed; s.connect(g); s.start(); s.onended = () => g.disconnect(); },
    /** A dull blow that starts at once and dies away. */
    thud: (loud: number, slow: number) => {
      const t = ctx.currentTime, g = gain(0, out), o = ctx.createOscillator(), length = 0.35 / slow;
      g.gain.setValueAtTime(0.9 * loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length); o.frequency.setValueAtTime(95 * slow, t); o.frequency.exponentialRampToValueAtTime(32 * slow, t + length);
      o.connect(g); o.start(t); o.stop(t + length); o.onended = () => g.disconnect();
    },
  };
}
