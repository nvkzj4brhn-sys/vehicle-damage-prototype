// The crash test center: what can be placed there, ready-made setups, and what is going to hit what.
import { BARREL, BRICK_THICK, build, CONCRETE, CRATE, FENCE_THICK, LIGHT_RADIUS, RAIL, type BreakDef, type BreakKind } from './breakable.ts';
import type { Preset } from './presets.ts';
import { MODELS, sizeOf, TRAILERS, trailersFor } from './structures.ts';

export type Kind = 'car' | 'wall' | 'barrier' | 'pole' | 'ramp' | 'dummy' | BreakKind;
export type Size = 'long' | 'wide' | 'high' | 'hold' | 'heavy';
/** Metres and km/h. `dir` in degrees as on a compass: 0 = up on the plan, 90 = right. For a car it is the way it drives, for a wall the way it faces. */
export interface Item {
  kind: Kind; x: number; y: number; dir: number;
  speed?: number; slide?: number; rolls?: boolean; paint?: number; vehicle?: string; trailer?: string; // cars: km/h, degrees the body is turned against its way, after a hit, place in COLORS, see cars/vehicles.json
  long?: number; wide?: number; high?: number;                      // obstacles; a pole's thickness is `wide`; crates are counted
  hold?: number; heavy?: number;                                    // breakable ones: strength in % of the usual, kg
  near?: number; me?: boolean; z?: number;                          // on the maps, see site.ts: a car that drives off once the player is this close, m; the player's own car; and how high it stands, where a bridge crosses
  auto?: Auto; ring?: number;                                       // also there: it drives by itself from the start, and where; and how wide its circle is, m
}

/** Where a car goes that drives by itself: along the road, in a circle, or straight on. */
export type Auto = 'road' | 'ring' | 'line';
export const AUTOS: Auto[] = ['road', 'ring', 'line'], RINGS = [20, 200], RING = 60; // m
export const COLORS = [['Red', '#c8160f'], ['Blue', '#1f5fa8'], ['White', '#e9e8e2'], ['Green', '#2f7a45'], ['Orange', '#e2700f'], ['Black', '#1c1e21'], ['Turquoise', '#1f9d9a'], ['Purple', '#6b3f94']] as const;
export const MOST_CARS = COLORS.length, MOST_OBSTACLES = 20, AREA = 150, TOP_SPEED = 200; // metres from the middle, km/h
export const NAMES: Record<Kind, string> = { car: 'Car', wall: 'Wall', barrier: 'Barrier', pole: 'Pole', ramp: 'Ramp', bricks: 'Brick wall', fence: 'Wooden fence', light: 'Street light', barrel: 'Barrel', crates: 'Crates', rail: 'Steel guardrail', concrete: 'Concrete barrier', dummy: 'Dummy' };
export const BREAKABLE: Kind[] = ['bricks', 'fence', 'light', 'barrel', 'crates', 'rail', 'concrete'];
/** What stands beside highways, and buttons of their own. */
export const HIGHWAY: Kind[] = ['rail', 'concrete'];
/** Whether it matters which way it faces. */
export const turns = (kind: Kind) => kind !== 'pole' && kind !== 'barrel';
export const NEAR = [10, 200]; // m: from how far a car on the maps can see the player come
export const MOST_PIECES = 600; // of all breakable obstacles, before no more can be added
const STRENGTH: [string, string, number, number, number] = ['Strength', '%', 25, 400, 25];
/** Sliders per kind: name, unit, least, most, step. */
export const SIZES: Record<Kind, Partial<Record<Size, [string, string, number, number, number]>>> = {
  car: {}, wall: { long: ['Width', 'm', 1, 20, 0.5], wide: ['Thickness', 'm', 0.4, 4, 0.1], high: ['Height', 'm', 0.5, 4, 0.1] },
  barrier: { long: ['Length', 'm', 2, 40, 1], high: ['Height', 'm', 0.5, 1.5, 0.1] },
  pole: { wide: ['Thickness', 'cm', 10, 120, 5] },
  ramp: { long: ['Length', 'm', 2, 15, 0.5], wide: ['Width', 'm', 1, 6, 0.5], high: ['Height', 'm', 0.2, 3, 0.1] },
  bricks: { long: ['Length', 'm', 1, 12, 0.5], high: ['Height', 'm', 0.5, 3, 0.25], hold: STRENGTH },
  fence: { long: ['Length', 'm', 2, 20, 1], high: ['Height', 'm', 0.8, 2, 0.1], hold: STRENGTH },
  light: { high: ['Height', 'm', 3, 9, 0.5], hold: STRENGTH },
  barrel: { heavy: ['Weight', 'kg', 10, 300, 10] },
  crates: { long: ['Side by side', '', 1, 5, 1], high: ['On top of each other', '', 1, 4, 1], hold: STRENGTH },
  rail: { long: ['Length', 'm', 8, 60, 4], hold: STRENGTH }, concrete: { long: ['Length', 'm', 4, 60, 4], hold: ['Strength of the links', '%', 25, 400, 25] }, dummy: {},
};

export const make = (kind: Kind, x: number, y: number, dir: number, more: Partial<Item> = {}): Item => ({
  kind, x, y, dir,
  ...{ car: { speed: 50, slide: 0, rolls: false, paint: 0, vehicle: 'sedan' }, wall: { long: 6, wide: 1, high: 1.8 }, barrier: { long: 8, wide: 0.5, high: 0.9 }, pole: { wide: 30 }, ramp: { long: 6, wide: 3, high: 1.1 },
    bricks: { long: 5, high: 1.75, hold: 100 }, fence: { long: 8, high: 1.2, hold: 100 }, light: { high: 6, hold: 100 }, barrel: { heavy: 60 }, crates: { long: 3, high: 3, hold: 100 }, rail: { long: 32, hold: 100 }, concrete: { long: 32, hold: 100 }, dummy: {} }[kind], ...more,
});

const rad = Math.PI / 180;
/** Compass degrees to the angle the physics uses. */
export const angle = (dir: number) => (90 - dir) * rad;
export const compass = (a: number) => ((90 - a / rad) % 360 + 360) % 360;
/** A car's body, which `slide` turns against the way it drives. */
export const points = (i: Item) => angle(i.dir - (i.slide ?? 0));

/** What the simulation needs. The cars keep their order. */
export function toPreset(items: Item[], base: Preset): Preset {
  const cars = items.filter(i => i.kind === 'car').map(i => ({ x: i.x, y: i.y, heading: points(i), way: angle(i.dir), speed: i.speed!, rolls: !!i.rolls, paint: i.paint!, vehicle: i.vehicle ?? 'sedan', trailer: i.trailer })), tows = cars.flatMap((c, behind) => (c.trailer ? [{ behind, trailer: c.trailer }] : []));
  const boxes = items.filter(i => i.kind === 'wall' || i.kind === 'barrier').map(i => ({ x: i.x, y: i.y, halfX: i.wide! / 2, halfY: i.long! / 2, height: i.high!, yaw: angle(i.dir) }));
  const poles = items.filter(i => i.kind === 'pole').map(i => ({ x: i.x, y: i.y, radius: i.wide! / 200 }));
  const ramps = items.filter(i => i.kind === 'ramp').map(i => ({ x: i.x - i.long! / 2 * Math.cos(angle(i.dir)), y: i.y - i.long! / 2 * Math.sin(angle(i.dir)), length: i.long!, halfWidth: i.wide! / 2, height: i.high!, yaw: angle(i.dir) }));
  const people = items.filter(i => i.kind === 'dummy').map(i => ({ x: i.x, y: i.y, yaw: angle(i.dir) }));
  return { ...base, people, cars, tows, boxes, poles, ramps, breakables: items.filter(i => BREAKABLE.includes(i.kind)).map(breakDef) };
}
export const breakDef = (i: Item): BreakDef => { const n = i.kind === 'crates' ? CRATE : 1; return { kind: i.kind as BreakKind, x: i.x, y: i.y, yaw: angle(i.dir), long: (i.long ?? 0) * n, high: (i.high ?? 0) * n, hold: (i.hold ?? 100) / 100, mass: i.heavy ?? 0 }; };
export const pieceCount = (items: Item[]) => items.reduce((n, i) => n + (BREAKABLE.includes(i.kind) ? build(breakDef(i)).pieces.length : 0), 0);

/** Its outline seen from above: middle, half sizes along and across, and the way `along` points. */
export function shape(i: Item) {
  if (i.kind === 'car') { const { long, wide, ahead } = sizeOf(i.vehicle), yaw = points(i); return { x: i.x + ahead * Math.cos(yaw), y: i.y + ahead * Math.sin(yaw), a: long / 2, b: wide / 2, yaw, round: false }; }
  if (i.kind === 'pole') return { x: i.x, y: i.y, a: i.wide! / 200, b: i.wide! / 200, yaw: 0, round: true };
  const block = (a: number, b: number) => ({ x: i.x, y: i.y, a, b, yaw: angle(i.dir), round: false }), post = (r: number) => ({ x: i.x, y: i.y, a: r, b: r, yaw: 0, round: true });
  if (i.kind === 'bricks') return block(BRICK_THICK / 2, i.long! / 2);
  if (i.kind === 'fence') return block(FENCE_THICK / 2, i.long! / 2 + 0.05);
  if (i.kind === 'rail') return { ...block((RAIL.deep + RAIL.gap + 0.1) / 2, i.long! / 2), x: i.x - (RAIL.gap + 0.1) / 2 * Math.cos(angle(i.dir)), y: i.y - (RAIL.gap + 0.1) / 2 * Math.sin(angle(i.dir)) };
  if (i.kind === 'concrete') return block(CONCRETE.profile[0][0], i.long! / 2);
  if (i.kind === 'dummy') return post(0.27);
  if (i.kind === 'crates') return block(CRATE / 2, i.long! * CRATE / 2);
  if (i.kind === 'light') return post(LIGHT_RADIUS);
  if (i.kind === 'barrel') return post(BARREL.radius);
  if (i.kind === 'ramp') return { x: i.x, y: i.y, a: i.long! / 2, b: i.wide! / 2, yaw: angle(i.dir), round: false };
  return { x: i.x, y: i.y, a: i.wide! / 2, b: i.long! / 2, yaw: angle(i.dir), round: false };
}
export type Shape = ReturnType<typeof shape>;
/** The same for the trailer behind a car. */
function towed(i: Item): Shape | undefined {
  const t = TRAILERS[i.trailer ?? '']; if (!t) return;
  const { long, ahead } = sizeOf(i.vehicle), yaw = points(i), back = (i.vehicle === 'truck' ? -1.85 : ahead - long / 2 - 0.1) - t.hitch[0];
  return { x: i.x + back * Math.cos(yaw), y: i.y + back * Math.sin(yaw), a: t.long / 2, b: t.half, yaw, round: false };
}

/** Its own outline and that of its trailer. */
export const outline = (i: Item): Shape[] => { const t = towed(i); return t ? [shape(i), t] : [shape(i)]; };

/** How far two outlines are apart along the best dividing line; below 0 they overlap. */
export function apart(p: Shape, q: Shape): number {
  if (p.round && !q.round) return apart(q, p);
  const dx = q.x - p.x, dy = q.y - p.y;
  if (p.round) return Math.hypot(dx, dy) - p.a - q.a;
  if (q.round) {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), u = Math.abs(c * dx + s * dy) - p.a, v = Math.abs(c * dy - s * dx) - p.b;
    return (u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v)) - q.a;
  }
  let most = -Infinity;
  for (const o of [p, q]) for (const turn of [0, Math.PI / 2]) {
    const c = Math.cos(o.yaw + turn), s = Math.sin(o.yaw + turn);
    const half = (o: Shape) => Math.abs(Math.cos(o.yaw) * c + Math.sin(o.yaw) * s) * o.a + Math.abs(-Math.sin(o.yaw) * c + Math.cos(o.yaw) * s) * o.b;
    most = Math.max(most, Math.abs(dx * c + dy * s) - half(p) - half(q));
  }
  return most;
}
const CLOSE = 0.06, LONGEST = 30, TICK = 0.01; // metres that count as touching, seconds looked ahead

/** Two things that are in each other's way, one of them a car. */
export function clash(items: Item[]): [Item, Item] | undefined {
  const all = items.flatMap(i => outline(i).map(s => ({ i, s, r: Math.hypot(s.a, s.b) }))), cars = all.filter(o => o.i.kind === 'car');
  for (const p of cars) for (const q of all) if (p.i !== q.i && Math.hypot(p.s.x - q.s.x, p.s.y - q.s.y) < p.r + q.r + CLOSE && apart(p.s, q.s) < CLOSE) return [p.i, q.i];
}
export interface Outlook { overlap?: [Item, Item]; hit?: { a: Item; b: Item; t: number; x: number; y: number } }
/** Cars go straight on until something is hit: finds the first hit, or things that already overlap. A ramp only counts from behind or from the side. */
export function lookAhead(items: Item[]): Outlook {
  const all = items.flatMap(i => [shape(i), towed(i)].flatMap(s => (s ? [{ i, s, v: i.kind === 'car' ? i.speed! / 3.6 : 0, way: angle(i.dir) }] : [])));
  const pairs = all.flatMap((p, k) => all.slice(k + 1).filter(q => p.i !== q.i && (p.i.kind === 'car' || q.i.kind === 'car')).map(q => {
    const vx = q.v * Math.cos(q.way) - p.v * Math.cos(p.way), vy = q.v * Math.sin(q.way) - p.v * Math.sin(p.way);
    return { p, q, vx, vy, reach: Math.hypot(p.s.a, p.s.b) + Math.hypot(q.s.a, q.s.b) + CLOSE };
  }));
  for (const { p, q } of pairs) if (apart(p.s, q.s) < CLOSE) return { overlap: [p.i, q.i] };
  let hit: Outlook['hit'];
  for (const { p, q, vx, vy, reach } of pairs) {
    const ramp = p.i.kind === 'ramp' ? p : q.i.kind === 'ramp' ? q : undefined;
    if (ramp && Math.cos((ramp === p ? q : p).way - ramp.way) > 0.5) continue;
    // The time in which their surrounding circles meet, then small steps through it.
    const dx = q.s.x - p.s.x, dy = q.s.y - p.s.y, a = vx * vx + vy * vy, b = dx * vx + dy * vy, d = b * b - a * (dx * dx + dy * dy - reach * reach);
    if (a < 1e-6 || d < 0) continue;
    const until = Math.min((-b + Math.sqrt(d)) / a, hit?.t ?? LONGEST);
    for (let t = Math.max(0, (-b - Math.sqrt(d)) / a); t <= until; t += TICK) {
      const at = (o: typeof p) => ({ ...o.s, x: o.s.x + o.v * Math.cos(o.way) * t, y: o.s.y + o.v * Math.sin(o.way) * t }), m = at(p), n = at(q);
      if (apart(m, n) >= CLOSE) continue;
      const own = p.v ? m : n, wall = p.v ? n : m, big = wall.a + wall.b > 6; // beside a long wall its middle says little
      hit = { a: p.i, b: q.i, t, x: big ? own.x : (m.x + n.x) / 2, y: big ? own.y : (m.y + n.y) / 2 };
      break;
    }
  }
  return { hit };
}

/** Setups to start from. */
export const EXAMPLES: { name: string; items: Item[] }[] = [
  { name: 'Crossroads', items: [make('car', -20, 0, 90, { speed: 60 }), make('car', 0.5, -14.5, 0, { speed: 50, paint: 1 })] },
  { name: 'Head-on, half overlap', items: [make('car', -18, 0, 90, { speed: 60 }), make('car', 18, 0.9, 270, { speed: 60, paint: 1 })] },
  { name: 'Pile-up of five', items: [make('car', 12, 0, 90, { speed: 0 }), make('car', 0, 0.3, 90, { speed: 60, paint: 1 }), make('car', -12, -0.3, 90, { speed: 70, paint: 2 }), make('car', -25, 0.4, 90, { speed: 80, paint: 3 }), make('car', -40, -0.2, 90, { speed: 90, paint: 4 })] },
  { name: 'Truck against car', items: [make('car', -20, 0, 90, { speed: 50, vehicle: 'truck' }), make('car', 20, 0.6, 270, { speed: 50, paint: 1 })] },
  { name: 'Every kind of car', items: [make('car', 0, 0, 0, { speed: 0, vehicle: 'truck' }), make('car', -24, 0, 90, { speed: 60, paint: 1, vehicle: 'suv' }), make('car', 25, 0.8, 270, { speed: 60, paint: 2, vehicle: 'sports' }), make('car', 0.4, -34, 0, { speed: 60, paint: 4, vehicle: 'hatch' })] },
  { name: 'Trailer across the road', items: [make('car', 6, 0.4, 0, { speed: 0, vehicle: 'truck', trailer: 'semi' }), make('car', -26, -7, 90, { speed: 80, paint: 1 })] },
  { name: 'Caravan against caravan', items: [make('car', -20, 0, 90, { speed: 60, trailer: 'caravan' }), make('car', 20, 1.1, 270, { speed: 60, paint: 3, vehicle: 'suv', trailer: 'caravan' })] },
  { name: 'Skid into a tree', items: [make('car', -15, 0, 90, { speed: 55, slide: 90 }), make('pole', 0, 0, 0, { wide: 50 })] },
  { name: 'Along a barrier', items: [make('car', -16, -4.4, 70, { speed: 90, rolls: true }), make('barrier', 6, 1.9, 180, { long: 40 })] },
  { name: 'Ramp onto parked cars', items: [make('car', -26, 0, 90, { speed: 50 }), make('ramp', -8, 0, 90, { high: 1.4 }), make('car', 1, 0, 0, { speed: 0, paint: 1 }), make('car', 4, 0.5, 0, { speed: 0, paint: 2 })] },
  { name: 'Through a brick wall', items: [make('car', -18, 0, 90, { speed: 70, rolls: true }), make('bricks', 0, 0, 270)] },
  { name: 'Into a street light', items: [make('car', -18, 0.3, 90, { speed: 60 }), make('light', 0, 0, 0)] },
  { name: 'Guardrail at highway speed', items: [make('car', -34, -11.2, 70, { speed: 110, rolls: true }), make('rail', 4, 1.4, 180, { long: 60 })] },
  { name: 'Concrete barrier at highway speed', items: [make('car', -34, -11.2, 70, { speed: 110, rolls: true }), make('concrete', 4, 1.6, 180, { long: 60 })] },
  { name: 'Pedestrian test', items: [make('car', -16, 0, 90, { speed: 40 }), make('dummy', 0, 0.2, 0)] },
  { name: 'Fence, barrels and crates', items: [make('car', -20, 0, 90, { speed: 80, rolls: true }), make('fence', 0, 0, 270), make('barrel', 6, -0.9, 0), make('barrel', 6, 0, 0), make('barrel', 6, 0.9, 0), make('crates', 12, 0, 270)] },
];

/** Reads a stored setup, dropping whatever does not make sense. `half`: how far from the middle it may be; `cars` and `things`: how many there may be of them; `red`: whether one of the cars may be red. */
export function restore(data: unknown, { half = AREA, cars = MOST_CARS as number, things = MOST_OBSTACLES as number, red = true } = {}): Item[] {
  if (!Array.isArray(data)) return [];
  const out: Item[] = [], paints = new Set<number>(red ? [] : [0]);
  const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  for (const d of data) {
    if (!d || typeof d !== 'object' || !Object.hasOwn(NAMES, d.kind)) continue;
    const kind = d.kind as Kind, i = make(kind, num(d.x, -half, half, 0), num(d.y, -half, half, 0), num(d.dir, 0, 360, 0) % 360), car = kind === 'car';
    if (out.filter(o => (o.kind === 'car') === car).length >= (car ? cars : things)) continue;
    if (car) {
      let paint = Math.round(num(d.paint, 0, MOST_CARS - 1, 0)); while (paints.has(paint)) paint = (paint + 1) % MOST_CARS;
      paints.add(paint); Object.assign(i, { paint, speed: num(d.speed, 0, TOP_SPEED, 50), slide: num(d.slide, -180, 180, 0), rolls: !!d.rolls, vehicle: MODELS.includes(d.vehicle) ? d.vehicle : 'sedan', ...(typeof d.near === 'number' && { near: num(d.near, NEAR[0], NEAR[1], 40) }), ...(AUTOS.includes(d.auto) && { auto: d.auto, ring: num(d.ring, RINGS[0], RINGS[1], RING) }) });
      if (trailersFor(i.vehicle!).some(t => t.id === d.trailer)) i.trailer = d.trailer;
    }
    for (const [k, [, , lo, hi]] of Object.entries(SIZES[kind]) as [Size, [string, string, number, number, number]][]) i[k] = num(d[k], lo, hi, i[k]!);
    out.push(i);
  }
  return out;
}
