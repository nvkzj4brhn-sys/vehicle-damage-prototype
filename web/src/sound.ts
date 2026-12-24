// All sound is made here from noise and simple tones, so there are no audio files to load.
import type { Stats } from './sim.ts';

export class Sound {
  on: boolean;
  private ctx?: AudioContext;
  private nodes?: ReturnType<typeof build>;
  private last?: Stats;
  private glass = 0;
  private loud = 0;
  private quietUntil = 0;

  constructor() {
    try { this.on = localStorage.getItem('sound') !== 'off'; } catch { this.on = true; }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.ctx?.suspend(); else if (this.on) this.ctx?.resume(); });
  }

  /** Building the sounds takes a moment, so do it while the menu is up and not during the first crash. */
  prepare() {
    if (this.on && !this.ctx) try { this.ctx = new AudioContext(); this.nodes = build(this.ctx); } catch { this.on = false; }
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
  reset() { this.last = undefined; this.glass = 0; this.hush(); }

  /** The replay jumps: what happened in between makes no sound. */
  skipTo(s: Stats, glass: number) { this.last = s; this.glass = glass; }

  hush() { const n = this.nodes; if (n) for (const g of [n.engine, n.road, n.skid, n.crunch, n.scrape, n.siren]) g.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.04); }

  /** How close the nearest siren is: 0 out of hearing, 1 right here. */
  siren(near: number, rate: number) {
    const n = this.nodes; if (!n || !this.on) return;
    const t = this.ctx!.currentTime, s = Math.max(0.4, rate ** 0.4), f = 760 + 330 * Math.sin(t * 2.2) + (near > 0.75 ? 90 * Math.sin(t * 19) : 0); // up and down, trembling when close
    n.siren.gain.setTargetAtTime(near * near * 0.075, t, 0.08); n.wail.setTargetAtTime(f * s, t, 0.03); n.wail2.setTargetAtTime(f * 1.006 * s, t, 0.03);
  }

  /** `rate` is the playback speed: slow motion also lowers the pitch. `glass` counts cracks and breaks so far. */
  update(s: Stats, driving: boolean, gas: number, rate: number, glass: number) {
    // A run starts undamaged, so a crash that happens before the first picture is drawn is still heard.
    const n = this.nodes, was = this.last ?? { time: 0, plastic: 0, fracture: 0, brokenBeams: 0 };
    this.last = s;
    if (!n || !this.on || rate === 0) { this.glass = glass; return; }
    const t = this.ctx!.currentTime, dt = s.time - was.time, slow = Math.max(0.35, rate ** 0.4);
    if (dt <= 0) return;
    const to = (p: AudioParam, v: number, ease = 0.03) => p.setTargetAtTime(v, t, ease);
    const speed = Math.hypot(s.vx, s.vy);

    // Four cylinders fire twice per turn. A damaged engine misfires, a dead one is silent.
    const fire = s.rpm / 30 * slow, rough = 1 - s.engine;
    to(n.pitch, fire); to(n.half, fire / 2);
    to(n.tone, (260 + s.rpm * 0.22 + gas * 900) * slow);
    to(n.engine.gain, driving && s.engine > 0.02 ? (0.05 + 0.09 * gas + s.rpm / 90000) * (Math.random() < rough * 0.5 ? 0.25 : 1) : 0);
    to(n.road.gain, Math.min(0.16, speed / 200));
    to(n.skid.gain, Math.min(0.16, Math.max(0, s.skid - 0.8) * 0.035)); to(n.squeal, (820 + Math.min(s.skid, 8) * 45) * slow);

    // Bending and tearing metal is as loud as the power it swallows.
    const power = Math.max(0, s.plastic + s.fracture - was.plastic - was.fracture) / dt;
    const loud = Math.min(1, Math.sqrt(power / 1.5e6));
    const ease = loud > this.loud ? 0.012 : 0.09 / slow; // starts at once, dies away
    this.loud = loud;
    to(n.crunch.gain, loud * 0.9, ease); to(n.scrape.gain, loud * loud * 0.3, ease);
    to(n.grind, (240 + 700 * loud) * slow); n.noise.playbackRate.setTargetAtTime(slow, t, 0.03);
    if (loud > 0.25 && t > this.quietUntil) { n.thud(loud, slow); this.quietUntil = t + 0.25 / slow; }
    const snapped = s.brokenBeams - was.brokenBeams;
    if (snapped > 0) n.clank(Math.min(1, 0.35 + snapped / 12), slow);
    if (glass > this.glass) n.shatter(Math.min(1, 0.4 + (glass - this.glass) / 5), slow);
    this.glass = glass;
  }

}

function build(ctx: AudioContext) {
  const gain = (v: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b;
  };
  const osc = (type: OscillatorType, f: number, to: AudioNode) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 12; limit.connect(ctx.destination);
  const out = gain(0.8, limit);

  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true; noise.start();

  const engine = gain(0, out), low = filter('lowpass', 500, 1.5, engine);
  const pitch = osc('sawtooth', 30, gain(0.6, low)), half = osc('square', 15, gain(0.4, low));
  const road = gain(0, out); noise.connect(filter('lowpass', 320, 0.5, road));
  const skid = gain(0, out), squeal = filter('bandpass', 900, 9, skid); noise.connect(squeal);
  noise.connect(filter('bandpass', 1900, 5, gain(0.5, skid)));
  const crunch = gain(0, out), grind = filter('bandpass', 400, 0.7, crunch); noise.connect(grind);
  const scrape = gain(0, out); noise.connect(filter('highpass', 2600, 0.7, scrape));

  const siren = gain(0, out), horn = filter('bandpass', 1500, 0.8, siren), wail = osc('square', 760, gain(0.5, horn)), wail2 = osc('sawtooth', 765, gain(0.5, horn));

  /** A tone that starts at once and dies away. */
  const ping = (f: number, loud: number, length: number, after = 0, end = f) => {
    const t = ctx.currentTime + after, g = gain(0, out), o = ctx.createOscillator();
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(end, t + length);
    o.connect(g); o.start(t); o.stop(t + length); o.onended = () => g.disconnect();
  };
  return {
    noise, engine, road, skid, crunch, scrape, siren, wail: wail.frequency, wail2: wail2.frequency,
    pitch: pitch.frequency, half: half.frequency, tone: low.frequency, squeal: squeal.frequency, grind: grind.frequency,
    thud: (loud: number, slow: number) => ping(95 * slow, 0.9 * loud, 0.35 / slow, 0, 32 * slow),
    clank: (loud: number, slow: number) => { const f = (260 + Math.random() * 380) * slow; [1, 1.51, 2.37, 3.13].forEach((k, i) => ping(f * k, 0.13 * loud / (i + 1), (0.3 - i * 0.05) / slow)); },
    shatter: (loud: number, slow: number) => { for (let i = 0; i < 16; i++) ping((2600 + Math.random() * 5200) * slow, 0.07 * loud, (0.06 + Math.random() * 0.14) / slow, i * i * 0.0022 / slow); },
  };
}
