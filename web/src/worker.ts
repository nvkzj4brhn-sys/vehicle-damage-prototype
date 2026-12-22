// Runs the physics in the background at its own pace and posts snapshots to the page.
import carJson from '../../cars/sedan.json';
import { PRESETS } from './presets.ts';
import { DT, NO_INPUT, Sim, type CarFile, type Controls, type Stats } from './sim.ts';

export type ToWorker =
  | { type: 'start'; preset: string; speed: number; run: number }
  | { type: 'rate'; rate: number }       // 1 = real time, 0 = paused
  | { type: 'autoSlow'; on: boolean }
  | { type: 'controls'; controls: Controls };
export interface Snapshot {
  type: 'snapshot'; run: number; at: number; // wall-clock ms the positions belong to
  pos: Float32Array; strain: Float32Array; stats: Stats; parts: number[][]; asleep: boolean; rate: number; load: number; behind: boolean;
}
export type FromWorker = Snapshot | { type: 'error'; message: string };

const TICK = 8, CHUNK = 8, MAX_BUSY = 24; // ms: pause between rounds, longest round (so that positions keep arriving evenly), most work put off before time is let go
const SLOW = 0.1, SLOW_FOR = 0.18;   // speed and length (simulated s) of automatic slow motion
const wall = () => performance.timeOrigin + performance.now();

let sim: Sim | undefined, run = 0, rate = 1, autoSlow = true, last = 0, owed = 0, stepMs = 0.06, sinceImpact = -1, controls = NO_INPUT, before = 1, stamp = 0;

function post(at: number, currentRate: number, load: number, behind: boolean) {
  const pos = sim!.positions(), strain = sim!.strain(), stats = sim!.stats(pos);
  sinceImpact = stats.impactTime < 0 ? -1 : stats.time - stats.impactTime;
  const msg: Snapshot = { type: 'snapshot', run, at, pos, strain, stats, parts: Array.from({ length: sim!.carCount }, (_, c) => sim!.parts(c)), asleep: sim!.carCount > 1 && sim!.asleep(1), rate: currentRate, load, behind };
  self.postMessage(msg, { transfer: [pos.buffer, strain.buffer] });
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'rate') rate = data.rate;
  else if (data.type === 'autoSlow') autoSlow = data.on;
  else if (data.type === 'controls') sim?.controls((controls = data.controls));
  else {
    sim = undefined;
    const mine = (run = data.run);
    try {
      const next = await Sim.create(carJson as CarFile, PRESETS.find(p => p.id === data.preset)!, data.speed);
      if (mine !== run) return;
      sim = next; sim.controls(controls); owed = 0; sinceImpact = -1; last = wall();
      post(stamp = last, rate, 0, false);
    } catch (e) {
      self.postMessage({ type: 'error', message: String((e as Error).message ?? e) });
    }
  }
};

setInterval(() => {
  if (!sim) return;
  const now = wall(), elapsed = Math.min(now - last, 100);
  last = now;
  if (rate === 0) return;
  const slowed = autoSlow && sinceImpact >= 0 && sinceImpact < SLOW_FOR;
  const current = slowed ? Math.min(rate, SLOW) : rate;
  if (current !== before) owed = Math.min(owed, 1); // what is still owed belongs to the old speed
  before = current;
  owed += (elapsed / 1000) * current / DT;
  // Never skip steps: if this machine is too slow, the crash plays slower instead.
  const most = Math.max(1, Math.floor(MAX_BUSY / stepMs)), behind = owed > most + 1;
  if (behind) owed = most;
  const n = Math.min(Math.floor(owed), Math.max(1, Math.floor(CHUNK / stepMs)));
  if (n > 0) {
    const t = performance.now();
    sim.step(n);
    const took = performance.now() - t;
    if (n >= 4) stepMs += (took / n - stepMs) * 0.1;
    owed -= n;
  }
  stamp = Math.max(stamp, now - owed * DT * 1000 / current); // the moment these positions belong to, not the moment they were ready
  post(stamp, current, stepMs / (DT * 1000), behind);
}, TICK);
