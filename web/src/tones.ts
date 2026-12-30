// The sounds themselves, worked out once as lists of samples: engines, a squealing tire, metal, glass, a flat tire. Playing such a
// list costs next to nothing, so all of the work is done before the drive starts.

/** `n` random numbers from 0 to 1, always the same for one seed. */
function dice(seed: number) { let s = seed * 7919 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
/** Makes the loudest moment `peak`. */
function level(d: Float32Array, peak = 0.9) { let most = 1e-9; for (const v of d) most = Math.max(most, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= peak / most; return d; }
/** Adds a tone that is struck at sample `at` and dies away in about `length` s. `round`: what runs over the end goes on at the start, for loops. */
function strike(d: Float32Array, rate: number, at: number, f: number, loud: number, length: number, round: boolean, phase = 0) {
  const n = Math.min(Math.ceil(length * 4 * rate), round ? d.length * 3 : d.length - at), w = 2 * Math.PI * f / rate, fall = Math.exp(-1 / (length * rate)), soft = rate * 0.0004; let a = loud;
  // sin(x + w) from the two before it, instead of a sine for each sample
  let now = Math.sin(phase), was = Math.sin(phase - w); const c = 2 * Math.cos(w);
  for (let i = 0; i < n; i++) { d[(at + i) % d.length] += now * a * Math.min(1, i / soft); const next = c * now - was; was = now; now = next; a *= fall; }
}

/** How an engine sounds. `notes`: what its exhaust and body ring at, Hz, how loud, and for how long, s. */
export interface Voice { cylinders: number; at: [number, number]; notes: [number, number, number][]; uneven: number; knock: number; loud: number; shake?: number[]; whine?: [number, number][]; hum?: [number, number][] } // hum: like whine, but on top of the beats: blowers and gears
export const VOICES: Record<string, Voice> = {
  sedan: { cylinders: 4, at: [1500, 4200], notes: [[105, 1, 0.016], [235, 0.6, 0.009], [520, 0.45, 0.005], [1250, 0.22, 0.0025]], uneven: 0.16, knock: 0.05, loud: 1 },
  hatch: { cylinders: 3, at: [1500, 4200], notes: [[125, 1, 0.013], [290, 0.65, 0.008], [640, 0.35, 0.0045], [1500, 0.12, 0.002]], uneven: 0.22, knock: 0.06, loud: 0.9 },
  suv: { cylinders: 6, at: [1400, 3800], notes: [[88, 1, 0.011], [165, 0.6, 0.007], [460, 0.55, 0.0045], [1150, 0.3, 0.002]], uneven: 0.14, knock: 0.04, loud: 1, shake: [1, 0.72, 0.9, 1, 0.62, 0.85] },
  pickup: { cylinders: 8, at: [1200, 3400], notes: [[72, 1, 0.02], [150, 0.75, 0.011], [360, 0.45, 0.006], [900, 0.2, 0.003]], uneven: 0.13, knock: 0.03, loud: 1.05, shake: [1, 0.6, 0.95, 0.85, 0.55, 1, 0.65, 0.9] }, // a big, slow V8
  muscle: { cylinders: 8, at: [1200, 3900], notes: [[64, 1, 0.022], [138, 0.9, 0.013], [330, 0.55, 0.007], [860, 0.24, 0.003]], uneven: 0.18, knock: 0.04, loud: 1.2, shake: [1, 0.45, 1, 0.75, 0.4, 1, 0.5, 0.9] }, // a lumpy big block
  van: { cylinders: 4, at: [1100, 3000], notes: [[92, 1, 0.018], [200, 0.65, 0.01], [450, 0.4, 0.006], [1150, 0.2, 0.003]], uneven: 0.14, knock: 0.24, loud: 1 }, // a small diesel
  towtruck: { cylinders: 8, at: [900, 2600], notes: [[66, 1, 0.022], [142, 0.75, 0.012], [340, 0.42, 0.006], [900, 0.2, 0.003]], uneven: 0.12, knock: 0.28, loud: 1.1 },
  // Electric motors: `whine` are tones that rise with the motor, times per turn and how loud: the hum of the coils, their overtones, and the gears.
  limo: { cylinders: 4, at: [2600, 9000], notes: [], uneven: 0, knock: 0, loud: 0.5, whine: [[4, 1], [8, 0.8], [11, 0.3], [16, 0.22], [23, 0.3], [24, 0.16], [48, 0.05]] },
  // Eight cylinders that breathe out left, left, right, left ...: the uneven bubbling.
  sports: { cylinders: 8, at: [1600, 4800], notes: [[82, 1, 0.017], [178, 0.8, 0.01], [410, 0.5, 0.006], [980, 0.24, 0.003]], uneven: 0.12, knock: 0.03, loud: 1.1, shake: [1, 0.55, 1, 0.8, 0.5, 1, 0.6, 0.9] },
  buggy: { cylinders: 4, at: [1600, 4300], notes: [[96, 1, 0.017], [205, 0.75, 0.01], [470, 0.6, 0.006], [1300, 0.34, 0.003]], uneven: 0.22, knock: 0.08, loud: 1.15, shake: [1, 0.6, 0.95, 0.55] }, // a boxer without much of a silencer
  proto: { cylinders: 8, at: [2000, 5600], notes: [], uneven: 0, knock: 0, loud: 0.6, whine: [[12, 1], [13, 0.6], [24, 0.18], [25, 0.1]] }, // only the high song of its straight racing gears and its motor, none of the engine's rumble
  truck: { cylinders: 6, at: [700, 1700], notes: [[62, 1, 0.026], [135, 0.7, 0.014], [330, 0.4, 0.007], [900, 0.2, 0.003]], uneven: 0.14, knock: 0.4, loud: 1.15 }, // a diesel knocks
  bus: { cylinders: 6, at: [750, 1850], notes: [[78, 1, 0.022], [165, 0.6, 0.012], [380, 0.35, 0.007], [1000, 0.14, 0.003]], uneven: 0.1, knock: 0.28, loud: 0.95 },
  firetruck: { cylinders: 6, at: [750, 1950], notes: [[70, 1, 0.024], [150, 0.7, 0.013], [350, 0.42, 0.007], [950, 0.2, 0.003]], uneven: 0.13, knock: 0.36, loud: 1.1 },
  tank: { cylinders: 12, at: [900, 2200], notes: [[48, 1, 0.03], [96, 0.8, 0.016], [240, 0.45, 0.008], [700, 0.2, 0.003]], uneven: 0.12, knock: 0.3, loud: 1.3 },
};
const CYCLES = 6; // of two turns each: no two sound quite alike

/** An engine running at `rpm`, to be repeated for ever. */
export function engineLoop(v: Voice, rpm: number, rate: number): Float32Array {
  const one = rate * 120 / rpm, d = new Float32Array(Math.round(one * CYCLES)), r = dice(v.cylinders * 100 + rpm), own = Array.from({ length: v.cylinders }, (_, k) => (v.shake?.[k] ?? 1) * (1 + (r() - 0.5) * 2 * v.uneven));
  for (let k = 0; k < CYCLES * v.cylinders; k++) {
    const at = Math.round(k * one / v.cylinders + (r() - 0.5) * one * 0.004 + one) % d.length, hard = own[k % v.cylinders] * (0.93 + r() * 0.14);
    for (const [f, loud, length] of v.notes) strike(d, rate, at, f * (0.985 + r() * 0.03), loud * hard, length, true);
    if (v.knock) for (let i = 0; i < 3; i++) strike(d, rate, at, 1700 + r() * 1900, v.knock * hard * 0.5, 0.002, true, r() * 6);
  }
  for (const [often, loud] of v.whine ?? v.hum ?? []) { const turns = Math.round(d.length * rpm / 60 / rate) * often, p = r() * 6, w = 2 * Math.PI / d.length, beat = 1 + Math.floor(r() * 3); for (let i = 0; i < d.length; i++) d[i] += loud * (1 + 0.12 * Math.sin(beat * w * i + p)) * Math.sin(turns * w * i + p); }
  let mean = 0, power = 0; for (const s of d) mean += s; mean /= d.length; for (let i = 0; i < d.length; i++) { d[i] -= mean; power += d[i] * d[i]; }
  const by = 0.28 / Math.sqrt(power / d.length); for (let i = 0; i < d.length; i++) d[i] *= by; // all engines equally loud, however sharp their beats are
  return d;
}

/** A tire that slides over asphalt: it sticks and lets go hundreds of times a second, at a pitch that wanders. */
export function squealLoop(rate: number): Float32Array {
  const d = new Float32Array(rate * 2), r = dice(5), T = 2 * Math.PI / d.length, waves = Array.from({ length: 9 }, (_, i) => [1 + i * 2 + Math.floor(r() * 3), r() * 6, 1 / (1 + i * 0.4)]);
  const slowly = (by: number) => { // changes so slowly that a point now and then will do
    const at = Array.from({ length: 401 }, (_, q) => { let s = 0; for (const [n, p, a] of waves) s += a * Math.sin(T * n * q * d.length / 400 + p * by); return s; });
    return (i: number) => { const x = i * 400 / d.length, q = Math.floor(x); return at[q] + (at[q + 1] - at[q]) * (x - q); };
  };
  for (const [f, loud, by] of [[640, 1, 1], [655, 0.7, 2.3], [980, 0.45, 3.1]]) {
    let p = 0, whole = 0; const pitch = slowly(by), swell = slowly(by + 4), step = (i: number) => f * (1 + 0.018 * pitch(i)) / rate; for (let i = 0; i < d.length; i++) whole += step(i);
    const fit = Math.round(whole) / whole; // a whole number of waves, so that the end meets the start
    for (let i = 0; i < d.length; i++) { p += step(i) * fit; const x = 2 * Math.PI * p; d[i] += loud * (0.75 + 0.11 * swell(i)) * (Math.sin(x) + 0.5 * Math.sin(2 * x + 0.6) + 0.28 * Math.sin(3 * x + 1.1) + 0.14 * Math.sin(5 * x)); }
  }
  return level(d);
}

/** Sheet metal that folds: a shower of small blows, each of which makes it ring. */
export function crunch(rate: number, seed: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 0.55)), r = dice(seed + 20), rings = Array.from({ length: 9 }, () => 140 * 22 ** r());
  for (let k = 0; k < 46; k++) {
    const t = r() ** 1.7, at = Math.floor(t * 0.42 * rate), hard = (1 - t) * (0.35 + r());
    for (let i = 0; i < 4; i++) { const f = rings[Math.floor(r() * rings.length)] * (0.94 + r() * 0.12); strike(d, rate, at, f, hard * (220 / f) ** 0.35, 0.006 + r() * 0.028, false, r() * 6); }
  }
  let low = 0; for (let i = 0; i < d.length; i++) { low += ((r() * 2 - 1) - low) * 0.22; d[i] += low * 2.6 * Math.exp(-i / rate / 0.09); } // the dull part of the blow
  return level(d);
}
/** A part that is torn off or falls: a few clear notes. */
export function clank(rate: number, seed: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 0.6)), r = dice(seed + 40), base = 240 + r() * 260;
  for (const at of [0, 0.035 + r() * 0.05, 0.13 + r() * 0.09]) for (const [k, m] of [1, 1.52, 2.41, 3.17, 4.6, 6.3].entries()) strike(d, rate, Math.floor(at * rate), base * m * (0.98 + r() * 0.04), (at ? 0.4 : 1) / (k + 1), 0.075 / (1 + k * 0.45), false, r() * 6);
  return level(d);
}
/** A window: one sharp crack, then the pieces. */
export function shatter(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 0.9)), r = dice(60);
  for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * 1.6 * Math.exp(-i / rate / 0.018);
  for (let k = 0; k < 90; k++) { const t = r() ** 2.2; strike(d, rate, Math.floor(t * 0.75 * rate), 2400 + r() * 6500, (1 - t) * (0.2 + 0.8 * r()), 0.006 + r() * 0.03, false, r() * 6); }
  return level(d);
}
/** One turn of a flat tire: the rim comes down on it and the rubber slaps. */
export function flapLoop(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate / FLAPS)), r = dice(70); let low = 0;
  for (const [at, hard] of [[0, 1], [0.46, 0.45]]) { const from = Math.floor(at * d.length); strike(d, rate, from, 62, hard, 0.02, true); strike(d, rate, from, 118, hard * 0.6, 0.012, true); for (let i = 0; i < d.length * 0.4; i++) { low += ((r() * 2 - 1) - low) * 0.35; d[(from + i) % d.length] += low * hard * 0.9 * Math.exp(-i / rate / 0.012); } }
  return level(d);
}
/** Turns a second the flat tire's list of samples was made for. */
export const FLAPS = 8;
/** A big gun: a hard crack, a blow in the chest, and the echo rolling away. */
export function cannon(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 1.9)), r = dice(90); let low = 0, deep = 0;
  for (let i = 0; i < d.length; i++) { const t = i / rate, n = r() * 2 - 1; low += (n - low) * 0.12; deep += (n - deep) * 0.025; d[i] = n * 0.9 * Math.exp(-t / 0.012) + low * 3.2 * Math.exp(-t / 0.09) + deep * 5 * (Math.exp(-t / 0.28) + 0.35 * Math.exp(-(((t - 0.45) / 0.2) ** 2)) + 0.2 * Math.exp(-(((t - 0.95) / 0.3) ** 2))); }
  strike(d, rate, 0, 41, 2.2, 0.16, false); strike(d, rate, 0, 78, 1.2, 0.07, false); return level(d);
}
/** Something that blows up: slower than a gun, with pieces that come down. */
export function blast(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 1.7)), r = dice(91); let low = 0, deep = 0;
  for (let i = 0; i < d.length; i++) { const t = i / rate, n = r() * 2 - 1, on = Math.min(1, t / 0.006); low += (n - low) * 0.2; deep += (n - deep) * 0.035; d[i] = on * (n * 0.35 * Math.exp(-t / 0.03) + low * 2.6 * Math.exp(-t / 0.14) + deep * 5 * Math.exp(-t / 0.42)); }
  strike(d, rate, 0, 36, 1.8, 0.2, false); for (let k = 0; k < 30; k++) strike(d, rate, Math.floor((0.25 + r() * 1.1) * rate), 700 + r() * 2600, 0.05 * r(), 0.01, false, r() * 6);
  return level(d);
}
/** The links of a track running over its wheels, at `LINKS` a second. */
export const LINKS = 40;
export function clatterLoop(rate: number): Float32Array {
  const n = 20, d = new Float32Array(Math.round(rate * n / LINKS)), r = dice(92);
  for (let k = 0; k < n; k++) { const at = Math.floor((k + (r() - 0.5) * 0.25 + 1) * rate / LINKS) % d.length, hard = 0.5 + r() * 0.8; strike(d, rate, at, 130 + r() * 40, hard, 0.012, true); strike(d, rate, at, 900 + r() * 700, hard * 0.35, 0.006, true, r() * 6); strike(d, rate, at, 2600 + r() * 1800, hard * 0.16, 0.004, true, r() * 6); }
  return level(d);
}
/** The relay of the indicators: `tock` when the lamps go out again, a little lower and softer. */
export function relayClick(rate: number, tock: boolean): Float32Array {
  const d = new Float32Array(Math.round(rate * 0.06)), r = dice(tock ? 97 : 96), low = tock ? 0.78 : 1; for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * 0.5 * Math.exp(-i / rate / 0.0012);
  for (const [f, loud, long] of [[620, 0.5, 0.009], [1480, 1, 0.006], [2650, 0.8, 0.004], [4300, 0.35, 0.0025]]) strike(d, rate, 0, f * low, loud, long, false, r() * 6);
  strike(d, rate, Math.floor(rate * 0.004), 1900 * low, 0.4, 0.003, false); return level(d, tock ? 0.7 : 0.9); // the contact bounces once
}
/** A tire that bursts. */
export function burst(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 0.5)), r = dice(80); let low = 0;
  for (let i = 0; i < d.length; i++) { const t = i / rate, n = r() * 2 - 1; low += (n - low) * 0.3; d[i] = low * 3 * Math.exp(-t / 0.025) + n * 0.22 * Math.exp(-t / 0.14); }
  strike(d, rate, 0, 75, 1.4, 0.05, false); return level(d);
}
/** The doors of a bus, moved by air: a valve and a long hiss, then the leaves knock softly against their stops. Before they shut, three warning beeps. */
export function airDoor(rate: number, shuts: boolean): Float32Array {
  const long = shuts ? 1.9 : 1.7, d = new Float32Array(Math.round(rate * long)), r = dice(shuts ? 88 : 87), end = shuts ? 1.42 : 1.2; let low = 0, high = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate, n = r() * 2 - 1; low += (n - low) * 0.42; high += (low - high) * 0.06; const air = Math.min(1, t / 0.012) * (Math.exp(-t / 0.16) + 0.42 * Math.exp(-(((t - 0.55) / 0.42) ** 2))) + (t > end ? 0.55 * Math.exp(-(t - end) / 0.09) : 0);
    d[i] = (low - high) * air * 0.5;
  }
  strike(d, rate, 0, shuts ? 210 : 240, 0.35, 0.02, false); for (const [k, at] of [end, end + 0.05].entries()) for (const [f, loud] of [[72, 0.8], [128, 0.45], [315, 0.16]]) strike(d, rate, Math.floor(at * rate), f * (1 + k * 0.12), loud / (1 + k), 0.035, false, r() * 6);
  if (shuts) for (let k = 0; k < 3; k++) for (let i = 0, from = Math.floor((0.02 + k * 0.27) * rate), n = Math.floor(0.13 * rate); i < n; i++) d[from + i] += 0.2 * Math.sin(2 * Math.PI * 1850 * i / rate) * Math.min(1, i / (rate * 0.004), (n - i) / (rate * 0.004));
  return level(d);
}
/** The bell of a level crossing: three strokes of a small bell. */
export function bellLoop(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 1.2)), r = dice(91);
  for (let n = 0; n < 3; n++) for (const [k, m] of [1, 2.01, 2.76, 3.98, 5.42].entries()) strike(d, rate, Math.floor(n * 0.4 * rate), 812 * m, 0.9 / (1 + k * 0.8), 0.34 / (1 + k * 0.7), true, r() * 6);
  return level(d);
}
/** Wheels of a train over a gap between rails: two and two. */
export function railLoop(rate: number): Float32Array {
  const d = new Float32Array(Math.round(rate * 1)), r = dice(92); let low = 0;
  for (const [n, at] of [0.02, 0.13, 0.52, 0.63].entries()) for (const [k, m] of [1, 2.3, 4.1].entries()) strike(d, rate, Math.floor(at * rate), (118 + n * 5) * m, 1 / (1 + k * 1.4), 0.05 / (1 + k * 0.5), true, r() * 6);
  for (let i = 0; i < d.length; i++) { low += ((r() * 2 - 1) - low) * 0.05; d[i] += low * 0.9; }
  return level(d);
}
