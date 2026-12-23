// Runs the physics in the background at its own pace and posts snapshots to the page.
import fineJson from '../../cars/sedan.json';
import basicJson from '../../cars/sedan-basic.json';
import { PRESETS } from './presets.ts';
import { nearestRoad, type Land } from './land.ts';
import { DT, NO_INPUT, parkLand, Sim, type Place, type CarFile, type Controls, type Stats } from './sim.ts';

export type ToWorker =
  | { type: 'start'; preset: string; speed: number; run: number; detail: Detail; at?: Place; here?: boolean } // here: repair the car on the nearest road instead of going back to the start
  | { type: 'rate'; rate: number }       // 1 = real time, 0 = paused
  | { type: 'autoSlow'; on: boolean }
  | { type: 'controls'; controls: Controls }
  | { type: 'smooth'; on: boolean };
/** The fine car or the lighter basic one; `auto` picks the fine one when this device can keep up with it. */
export type Detail = 'auto' | 'fine' | 'basic';
export interface Snapshot {
  type: 'snapshot'; run: number; at: number; // wall-clock ms the positions belong to
  pos: Float32Array; strain: Float32Array; stats: Stats; parts: number[][]; asleep: boolean; rate: number; load: number; behind: boolean; fine: boolean;
}
export type FromWorker = Snapshot | { type: 'land'; land: Land } | { type: 'error'; message: string };

const TICK = 8, CHUNK = 8, MAX_BUSY = 24; // ms: pause between rounds, longest round (so that positions keep arriving evenly), most work put off before time is let go
const SLOW = 0.1, SLOW_FOR = 0.18;   // speed and length (simulated s) of automatic slow motion
const FINE_LOAD = { 1: 0.4, 2: 0.25 };  // most of real time one fine car may take while it only rolls, by the number of cars: crashes take several times more
const BEHIND = 12;                   // rounds in one run that came too late before the basic car is used next time
const wall = () => performance.timeOrigin + performance.now();

let sim: Sim | undefined, run = 0, rate = 1, autoSlow = true, last = 0, owed = 0, stepMs = 0.06, sinceImpact = -1, controls = NO_INPUT, before = 1, stamp = 0, fine = true, late = 0, cost: number | undefined, landSent = false, smooth = false;
const tooSlow = new Set<number>(); // numbers of cars this device could not keep up with

/** Share of real time one fine car takes on this device. */
async function measure() {
  const p = PRESETS.find(p => p.id === 'wall')!, trial = await Sim.create(fineJson as CarFile, p, 0);
  let best = Infinity;
  for (let i = 0; i < 8; i++) { const t = performance.now(); trial.step(50); best = Math.min(best, performance.now() - t); }
  return best / (50 * DT * 1000);
}

function post(at: number, currentRate: number, load: number, behind: boolean) {
  const pos = sim!.positions(), strain = sim!.strain(), stats = sim!.stats(pos);
  sinceImpact = stats.impactTime < 0 ? -1 : stats.time - stats.impactTime;
  const msg: Snapshot = { type: 'snapshot', run, at, pos, strain, stats, parts: Array.from({ length: sim!.carCount }, (_, c) => sim!.parts(c)), asleep: sim!.carCount > 1 && sim!.asleep(1), rate: currentRate, load, behind, fine };
  self.postMessage(msg, { transfer: [pos.buffer, strain.buffer] });
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'rate') rate = data.rate;
  else if (data.type === 'autoSlow') autoSlow = data.on;
  else if (data.type === 'smooth') { smooth = data.on; sim?.smooth(smooth); } // remembered for a car that is still being built
  else if (data.type === 'controls') { controls = data.controls; sim?.controls(controls); }
  else {
    const old = data.here ? sim : undefined;
    sim = undefined;
    const mine = (run = data.run);
    try {
      const preset = PRESETS.find(p => p.id === data.preset)!, count = preset.other ? 2 : 1;
      if (data.detail === 'auto') cost ??= await measure();
      const good = data.detail === 'fine' || (data.detail === 'auto' && !tooSlow.has(count) && cost! < FINE_LOAD[count]);
      let place = data.at;
      if (old && preset.park && parkLand()) {
        const p = old.positions(), n = (fine ? fineJson : basicJson) as CarFile, at = (id: string) => n.nodes.findIndex(q => q.id === id) * 3, f = at(n.frame.front), b = at(n.frame.back);
        place = nearestRoad(parkLand()!, p[f], p[f + 1], Math.atan2(p[f + 1] - p[b + 1], p[f] - p[b]));
      }
      const next = await Sim.create((good ? fineJson : basicJson) as CarFile, preset, data.speed, DT, false, place);
      if (preset.park && !landSent) { // the page draws it. Lists that only the picture needs are handed over instead of copied.
        landSent = true;
        const land = parkLand()!, all = [...land.tiles.values()].flatMap(t => [t.side.buffer, t.along.buffer]);
        self.postMessage({ type: 'land', land }, { transfer: [land.trees.buffer, land.treeKind.buffer, land.treeHeight.buffer, land.woods.buffer, ...all] as Transferable[] });
      }
      if (mine !== run) return;
      if (good !== fine) stepMs = good ? 0.12 : 0.06;
      fine = good; late = 0; sim = next; sim.smooth(smooth); sim.controls(controls); owed = 0; sinceImpact = -1; last = wall();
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
  if (behind) { owed = most; if (fine && ++late === BEHIND) tooSlow.add(sim.carCount); }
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
