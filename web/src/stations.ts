// Gas stations: where the pumps of a map stand, and which of them the hose reaches a car from.
import { isHeavy } from './garage/heavy.ts';
import { placeOfTank } from './fuel.ts';
import { propsOf } from './cityprops.ts';
import { roadside } from './roadside.ts';
import type { Land } from './land.ts';
import type { CarFile } from './sim.ts';

export interface Pump { x: number; y: number; z: number; yaw: number; piece: number; station: number } // z: of its middle; piece: its number in Sim.stirred
/** How a driven car stands with its fuel: L/s running out of its tank, the pump its hose would reach (-1: none), and whether that one is giving. */
export interface FuelState { drips: number; pump: number; on: boolean }

const HOSE = 4.6, NEAR = 26; // m: from a pump to the filler cap, and between pumps of one station
export const HALT = 0.6;     // m/s: slower than this counts as standing

export class Stations {
  readonly pumps: Pump[] = [];
  /** The middle of each station. */
  readonly places: [number, number][] = [];
  /** Fire hydrants. */
  readonly hydrants: number[][] = [];
  constructor(land: Land) {
    let piece = 0; const sums: number[][] = [];
    for (const f of [...(land.city ? propsOf(land) : []), ...(!land.city && !land.race || land.areas ? roadside(land).fixtures : [])]) { // in the order in which the physics puts them up
      if (!f.thing) { piece += f.pieces.length; continue; }
      if (f.thing.kind === 'pump') {
        const [x, y, z] = f.pieces[0].at; let k = sums.findIndex(s => Math.hypot(s[0] / s[2] - x, s[1] / s[2] - y) < NEAR); if (k < 0) k = sums.push([0, 0, 0]) - 1;
        sums[k][0] += x; sums[k][1] += y; sums[k][2]++; this.pumps.push({ x, y, z, yaw: f.pieces[0].yaw, piece, station: k });
      }
      if (f.thing.kind === 'hydrant') this.hydrants.push(f.pieces[0].at);
      piece += f.pieces.length;
    }
    for (const [x, y, n] of sums) this.places.push([x / n, y / n]);
  }
  /** The nearest pump the hose reaches from, for a car whose nodes start at `from` in `pos`. `was` keeps its place while the car stays there. `stirred`: what has been hit; a pump that was pushed over gives nothing. */
  reach(car: CarFile, pos: Float32Array, from: number, was: number, stirred?: Float32Array): number {
    let best = -1, near = HOSE; const caps = inlets(car);
    for (const [k, p] of this.pumps.entries()) {
      if (Math.abs(p.x - pos[from]) > 12 || Math.abs(p.y - pos[from + 1]) > 12) continue;
      for (const i of caps) { const o = from + i * 3, d = Math.hypot(p.x - pos[o], p.y - pos[o + 1]) - (k === was ? 0.8 : 0); if (d < near && Math.abs(p.z - pos[o + 2]) < 2.5 && stands(p, stirred)) { near = d; best = k; } }
    }
    return best;
  }
  /** The nearest station with a pump that still stands. */
  nearest(x: number, y: number, stirred?: Float32Array): { at: [number, number]; far: number } | undefined {
    const open = new Set(this.pumps.flatMap(p => (stands(p, stirred) ? [p.station] : []))); let best: { at: [number, number]; far: number } | undefined;
    for (const k of open) { const at = this.places[k], far = Math.hypot(at[0] - x, at[1] - y); if (!best || far < best.far) best = { at, far }; }
    return best;
  }
}
function stands(p: Pump, stirred?: Float32Array) {
  if (stirred) for (let o = 0; o < stirred.length; o += 8) if (stirred[o] === p.piece) return Math.hypot(stirred[o + 1] - p.x, stirred[o + 2] - p.y, stirred[o + 3] - p.z) < 0.25 && 1 - 2 * (stirred[o + 4] ** 2 + stirred[o + 5] ** 2) > 0.94;
  return true;
}

const caps = new WeakMap<CarFile, number[]>();
/** The two nodes on the outside of the car that are nearest to where its filler cap would be: on the left and on the right. */
export function inlets(car: CarFile): number[] {
  let l = caps.get(car); if (l) return l;
  const { at, half } = placeOfTank(car), high = isHeavy(car.name) ? at[2] + half[2] : Math.max(0.65, at[2] + 0.35), hull = car.parts.find(p => p.hull)?.id ?? 'body', back = isHeavy(car.name) ? 0 : 0.35;
  l = [1, -1].map(side => {
    let best = 0, near = Infinity; const wide = Math.max(...car.nodes.filter(n => n.part === 'body' || n.part === hull).map(n => n.pos[1] * side));
    car.nodes.forEach((n, i) => { if (n.part !== 'body' && n.part !== hull) return; const d = Math.hypot(n.pos[0] - (at[0] - back), (n.pos[1] - wide * side) * 1.5, n.pos[2] - high); if (d < near) { near = d; best = i; } });
    return best;
  });
  caps.set(car, l); return l;
}
