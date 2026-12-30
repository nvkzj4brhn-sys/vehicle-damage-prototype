// Fuel: how much each vehicle's tank holds, what a litre does in its engine, and where the tank sits. The physics (World::useFuel) does the rest.
import type { CarFile } from './sim.ts';
import { OWN, type EngineDesign } from './engine/design.ts';
import { isHeavy } from './garage/heavy.ts';

/** `size` in litres, or kWh for a battery; `joule`: work that one of them does inside the engine, before friction; `tough`: how much more it bears than an ordinary tank. */
export interface Tank { size: number; joule: number; tough: number; electric: boolean; fuel: string }

const SIZES: Record<string, number> = { sedan: 60, sports: 72, hatch: 45, suv: 80, pickup: 80, towtruck: 95, van: 80, muscle: 68, rally: 60, buggy: 40, proto: 75, truck: 380, bus: 260, firetruck: 180 };
/** Racing cars carry their fuel in a rubber bag inside a box; a truck's tank hangs outside, but its metal is thick. */
const TOUGH: Record<string, number> = { rally: 2, proto: 2.5, truck: 1.3, bus: 1.3, firetruck: 1.3 };
export const BATTERY = 90; // kWh
/** MJ per litre, as in engine/model.ts, and what it is called at the pump. */
const FUELS: Record<string, [number, string]> = { e5: [31.5, 'Gasoline'], p98: [32, 'Premium gasoline'], race: [32, 'Racing fuel'], e85: [22.7, 'E85'], meth: [15.8, 'Methanol'], diesel: [35.8, 'Diesel'] };

/** The tank of a car, with its own engine or one from the workshop. None: a tank or a trailer. */
export function tankOf(id: string, own?: EngineDesign): Tank | undefined {
  if (id === 'limo') return { size: BATTERY, joule: 3.6e6 * 0.9, tough: 1, electric: true, fuel: 'Electricity' };
  const size = SIZES[id], e = own ?? OWN[id]; if (!size || !e) return;
  // The more it is squeezed, the more of the heat becomes work; more fuel than the air can burn is lost.
  const share = (e.fuel === 'diesel' ? 0.47 / 0.576 : 0.4 / 0.499) * (1 - e.squeeze ** -0.3) * Math.min(1, e.mix) ** 0.5, [heat, fuel] = FUELS[e.fuel];
  return { size, joule: heat * 1e6 * share, tough: TOUGH[id] ?? 1, electric: false, fuel };
}

/** What a pump gives, L/s or kW h/s: six times as fast as in reality, as nobody wants to wait for minutes. */
export const pourOf = (t: Tank) => (t.electric ? 6 : t.size > 200 ? 12 : 5);

/** Where the tank is, in the car's own axes: its middle and half its size, m. In front of the rear axle, or in front of an engine that sits there; on a truck at the left behind the cab, in a bus and a fire truck at the left between the axles. */
export function placeOfTank(car: CarFile): { at: [number, number, number]; half: [number, number, number] } {
  if (car.name === 'truck') return { at: [-0.09, 0.88, 0.7], half: [0.75, 0.3, 0.31] };
  if (car.name === 'bus') return { at: [1.1, 0.8, 0.55], half: [0.6, 0.3, 0.18] }; if (car.name === 'firetruck') return { at: [-0.4, 0.85, 0.72], half: [0.5, 0.26, 0.24] };
  const of = (test: (n: CarFile['nodes'][number]) => boolean, k: number) => car.nodes.filter(test).map(n => n.pos[k]), rear = of(n => /^wheelR/.test(n.part), 0), axle = rear.reduce((a, b) => a + b, 0) / rear.length, block = of(n => n.part === 'engine', 0), low = Math.min(...of(n => n.part === 'body', 2));
  const from = Math.max(axle + 0.1, block.length && Math.max(...block) < 0 ? Math.max(...block) + 0.03 : -9);
  return { at: [from + 0.27, 0, low + 0.13], half: [0.27, 0.46, 0.11] };
}

/** The beams of the metal around it. A battery has none: it is boxed in and nothing runs out of it. */
export function aroundTank(car: CarFile): number[] {
  if (car.name === 'limo') return [];
  const at = new Map(car.nodes.map(n => [n.id, n]));
  if (car.name === 'truck') return car.beams.flatMap((b, i) => (b.material === 'tank' && at.get(b.a)!.pos[1] > 0 ? [i] : []));
  const { at: [x, y, z], half: [a, b, c] } = placeOfTank(car), wide = ['bus', 'firetruck'].includes(car.name) ? 0.42 : 0.12 /* their points lie further apart */, near = (id: string) => { const { part, pos: p } = at.get(id)!; return part === 'body' && Math.abs(p[0] - x) < a + wide && Math.abs(p[1] - y) < b + 0.12 && Math.abs(p[2] - z) < c + 0.02 + wide; };
  return car.beams.flatMap((q, i) => (near(q.a) && near(q.b) ? [i] : []));
}
