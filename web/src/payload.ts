// What people and goods on board weigh, and which parts of a vehicle carry it. The physics learns only how heavy each point of the metal is: the
// springs, tires, brakes and engine do the rest. See `weigh` in physics/src/world.cpp.
import { seatsOf } from './dummies.ts';
import type { CarFile } from './sim.ts';

/** Weight on board, kg: its middle in the vehicle's own axes (x ahead, y left, z up, m), and about how far it reaches to the front and to the back. */
export interface Load { kg: number; at: number[]; wide: number }

/** How `load` lies on the points of the body, kg each. All of it together has its middle where the load has it, and no point gets less than nothing. */
export function spread(car: CarFile, load: Load): [number, number][] {
  const top = load.at[2] + 0.75, on = car.nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.part === 'body' && n.pos[2] < top), d = on.map(({ n }) => n.pos.map((v, k) => v - load.at[k]));
  const near = on.map(({ n }, i) => n.mass * Math.exp(-((d[i][0] / load.wide) ** 2) / 2)), tilt = [0, 0, 0]; let w = near;
  // The shares are tilted, more and more, until their middle is right: Newton's method for three numbers.
  for (let step = 0; step < 60; step++) {
    const big = Math.max(...d.map(p => p[0] * tilt[0] + p[1] * tilt[1] + p[2] * tilt[2])); w = d.map((p, i) => near[i] * Math.exp(p[0] * tilt[0] + p[1] * tilt[1] + p[2] * tilt[2] - big)); const all = w.reduce((a, b) => a + b); w = w.map(v => v / all);
    const off = [0, 1, 2].map(k => d.reduce((s, p, i) => s + w[i] * p[k], 0)); if (Math.hypot(...off) < 1e-4) break;
    const m = [0, 1, 2].map(j => [...[0, 1, 2].map(k => d.reduce((s, p, i) => s + w[i] * (p[j] - off[j]) * (p[k] - off[k]), 0) + (j === k ? 1e-6 : 0)), -off[j]]);
    for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; }
    const move = m.map((r, i) => r[3] / r[i]), far = Math.hypot(...move); move.forEach((v, k) => { tilt[k] += v * Math.min(1, 4 / far); });
  }
  return on.map(({ i }, k) => [i, w[k] * load.kg]);
}
/** What was in a trailer when it was made: it leaves again before other goods come in. */
export const emptied = (car: CarFile): [number, number][] => car.trailer?.load?.map(([i, kg]) => [i, -kg]) ?? [];
/** Where goods stand in a vehicle or trailer: how far ahead of its middle, how high its floor is, over what length, m, and how many kg it takes at most. In the big trailer they stand over
 *  the axles: with more weight on the coupling the truck would not run straight by itself after a bend. */
const ROOM: Record<string, [number, number, number, number]> = { semi: [-1.8, 1.24, 3, 9000], cargo: [0.02, 0.5, 0.6, 600], caravan: [0.1, 0.45, 1, 250], truck: [-1.2, 1, 0.8, 3000], pickup: [-1.5, 0.7, 0.5, 450], suv: [-1.35, 0.7, 0.4, 400], van: [-1, 0.62, 0.55, 900], towtruck: [-1.5, 0.75, 0.4, 300] };
/** `each` kg on `count` pallets. Heavy goods lie low, light ones are stacked high. */
export function goods(car: CarFile, count: number, each: number): Load {
  const rear = car.nodes.find(n => n.id === car.wheels[2]?.left)?.pos[0] ?? 0, [x, floor, wide, most] = ROOM[car.name] ?? [rear + 0.3, 0.45, 0.4, 320], high = car.name === 'semi' ? 0.8 - 0.35 * Math.min(1, each / 1100) : car.name === 'truck' ? 0 : 0.15;
  return { kg: Math.min(most, count * each), at: [x, 0, floor + high], wide };
}
/** Somebody in a car: behind the driver or beside them. The weight counts as in the middle, because the driver sits on the other side: without that the car would pull to one side a little. In a bus they stand and sit all over it: `where` from 0 at the back to 1 in front. */
export function rider(vehicle: string, kg: number, where = 0.5): Load {
  if (vehicle === 'bus') return { kg, at: [-3.6 + 6.6 * where, 0, 1.35], wide: 2 };
  const all = seatsOf(vehicle).slice(1), s = all.find(q => !q.front && q.y < 0) ?? all.find(q => q.front) ?? seatsOf(vehicle)[0]; return { kg, at: [s.hip[0], 0, s.hip[2] + 0.15], wide: 0.4 };
}
/** Several as one: in the physics it is the same. */
export function together(all: Load[]): Load[] { const kg = all.reduce((s, l) => s + l.kg, 0); return kg ? [{ kg, at: [0, 1, 2].map(k => all.reduce((s, l) => s + l.kg * l.at[k], 0) / kg), wide: Math.max(...all.map(l => l.wide)) }] : []; }
export const heavy = (kg: number) => (kg < 1000 ? `${Math.round(kg / 5) * 5} kg` : `${(kg / 1000).toFixed(1)} t`);
