// The crash bar: steel tubes ahead of the nose, bolted to its strongest beam. It holds the nose together in a hit and keeps the radiator whole.
import type { CarFile } from './sim.ts';

/** The beams around the radiator: the metal ahead of the engine, at its height, or in the nose of a car with its engine at the rear. */
export function radiator(car: CarFile): number[] {
  const at = new Map(car.nodes.map(n => [n.id, n])), block = car.nodes.filter(n => n.part === 'engine').map(n => n.pos), of = (k: number) => block.map(p => p[k]);
  const behind = Math.max(...of(0)) < 0, front = behind ? Math.max(...car.nodes.filter(n => n.part === 'body').map(n => n.pos[0])) - 0.55 : Math.max(...of(0)) - 0.1, low = behind ? 0 : Math.min(...of(2)) - 0.15, high = behind ? 1 : Math.max(...of(2)) + 0.15;
  const near = (id: string) => { const { part, pos: [x, y, z] } = at.get(id)!; return part === 'body' && x > front && Math.abs(y) < 0.45 && z > low && z < high; };
  return car.beams.flatMap((b, i) => (near(b.a) && near(b.b) ? [i] : []));
}

/** The beams whose bending makes the radiator leak. Behind a crash bar those that carry the bar may bend without touching it. */
export const cooled = (car: CarFile, guard?: string) => { const all = radiator(car), inner = BARS[guard ?? ''] ? all.filter(i => !['crashBox', 'bumperBeam'].includes(car.beams[i].material)) : []; return inner.length ? inner : all; };
/** How many times as much each part of the nose bears before it bends, and what the bar weighs, kg. `crush`: the zone behind the bumper, which still has to take the edge off a hit; `frame`: what the bar is bolted through to; `mounts`: of the engine, which would tear off in a nose that hardly gives, and `hold` times as far they give before they do. */
export const BARS: Record<string, { beam: number; crush: number; cooler: number; skin: number; frame: number; mounts: number; hold: number; mass: number }> = { push: { beam: 3, crush: 1.6, cooler: 4, skin: 4, frame: 1.8, mounts: 2, hold: 4, mass: 22 }, ram: { beam: 5, crush: 2.2, cooler: 8, skin: 6, frame: 2.6, mounts: 3, hold: 4, mass: 42 } };
/** The beams that a crash bar relieves, with how many times as much they then bear, and how many times as far they give before they tear. */
export function relieved(car: CarFile, kind: string): [number, number, number][] {
  const bar = BARS[kind]; if (!bar) return []; const at = new Map(car.nodes.map(n => [n.id, n])), cooler = new Set(radiator(car)), of: Record<string, number> = { bumperBeam: bar.beam, crashBox: bar.crush, rail: bar.frame, engineMount: bar.mounts };
  return car.beams.flatMap((b, i) => { const p = at.get(b.a)!, q = at.get(b.b)!; if (Math.min(p.pos[0], q.pos[0]) < 0) return []; const by = p.part === 'frontBumper' || q.part === 'frontBumper' ? bar.skin : of[b.material] ?? (cooler.has(i) ? bar.cooler : b.material === 'front' ? bar.frame : 0); return by ? [[i, by, b.material === 'engineMount' ? bar.hold : 1] as [number, number, number]] : []; });
}
/** The points of the strong beam behind the front bumper, which the bar is bolted to: from right to left, a low and a high one each. */
export function boltsOf(car: CarFile): number[] {
  const at = new Map(car.nodes.map((n, i) => [n.id, i])), on = [...new Set(car.beams.filter(b => b.material === 'bumperBeam').flatMap(b => [at.get(b.a)!, at.get(b.b)!]))].filter(i => car.nodes[i].pos[0] > 0);
  return on.sort((a, b) => car.nodes[a].pos[1] - car.nodes[b].pos[1] || car.nodes[a].pos[2] - car.nodes[b].pos[2]);
}
