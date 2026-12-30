// The passenger cars: outline, proportions and strength of each. Both the beam structure (car.ts) and the visible body
// (body.ts) are built from these numbers, so the two line up. Metres and kilograms; x points forward, z up.
type XY = [number, number];
export interface Door { id: 'doorF' | 'doorR'; label: string; front: number; back: number; glass: number[] } // glass: where along x its window is held
export interface Pane { pane: string; from: number; to: number; part?: 'doorF' | 'doorR' }                    // share of the side window line, from the rear to the front
export interface FormSpec {
  id: string; mass: number; stout?: number; grip?: number; tail?: number; spare?: number; power?: number;                          // how much stronger the front is than its weight asks for, and its grip in easy handling
  halfLength: number; halfWidth: number; sill: number;
  belt: XY[];                                                        // height of the shoulder line along the car
  roof: { front: number; back: number; halfWidth: number; z: number };
  base: { front: number; back: number; halfWidth: number };          // where the windscreen and the rear window meet the shoulder line
  axles: XY; wheel: { radius: number; width: number; arch: number }; // front and rear axle; radius of the wheel arch
  levels: XY;                                                        // heights of the floor and of the rails above it
  firewall: number;
  doors: Door[]; panes: Pane[];
  hood: XY; lid: { id: 'trunk'; label: string; kind: 'trunk' | 'gate' | 'drop'; range: XY; low: number }; // gate: a tailgate that carries the rear window and reaches down to `low`; drop: one that closes the bed of a pickup and folds down
  bed?: { from: number; floor: number; wall: number };                // a load bed behind the cab, open above: where it begins, the height of its floor and how thick its sides are
  engine: { mass: number; x: XY; z: XY };
  kg: { hood: number; trunk: number; door: number; bumper: number };
  /** Only for those that are not ordinary cars; their bodies are in special.ts. `rises`: how much higher than `belt` the metal lies at a place, over the wheels. `soft`: its structure against that of a car, which has more weight to carry it; `hub`: kg of each of the five points of a wheel. `mid`: the engine sits at the rear axle. */
  special?: { open?: boolean; mid: boolean; soft: number; hub: number; rises?: (x: number, y: number) => number; rear?: { radius: number; width: number; arch: number }; travel?: number; tub: number; seat: { y: number; wide: number } };
  spring: number; brakes: XY;                                        // easy handling and crash tests: N/m, N m per wheel front and rear
  /** How the body is cut up and what it wears: see body.ts. */
  look: {
    bumper: number; split: number;                                   // how far from the end the bumpers begin; their top as a share of the side's height
    lamp: { from: number; y: number; low: number; high: number };    // head lamps: from this x to this y, between these shares of the height
    grille?: { y: number; low: number; high: number }; intake: { y: number; low: number };
    tail: { y: number; x: number; low: number; high: number };
    cladding: number;                                                // bare plastic along the bottom, share of the height
    crown: number;                                                   // how much the roof is arched
  };
}

/** The wheel of one axle: 1 front, -1 rear. */
export const wheelOf = (f: Pick<FormSpec, 'wheel' | 'special'>, end: number) => (end < 0 && f.special?.rear) || f.wheel;

export const FORMS: Record<string, FormSpec> = {
  sedan: {
    id: 'sedan', mass: 1400, halfLength: 2.2, halfWidth: 0.88, sill: 0.18,
    belt: [[-2.25, 0.86], [-2.0, 0.91], [-1.4, 0.93], [-0.3, 0.92], [0.8, 0.89], [1.4, 0.82], [1.9, 0.74], [2.25, 0.66]],
    roof: { front: 0.1, back: -0.9, halfWidth: 0.56, z: 1.38 }, base: { front: 0.82, back: -1.42, halfWidth: 0.775 },
    axles: [1.35, -1.35], wheel: { radius: 0.31, width: 0.2, arch: 0.375 }, levels: [0.2, 0.5], firewall: 0.75,
    doors: [{ id: 'doorF', label: 'front', front: 0.91, back: -0.12, glass: [-0.05, -0.27] }, { id: 'doorR', label: 'rear', front: -0.12, back: -0.93, glass: [-0.37, -0.61] }],
    panes: [{ pane: 'quarter', from: 0.03, to: 0.17 }, { pane: 'rear', from: 0.2, to: 0.56, part: 'doorR' }, { pane: 'front', from: 0.62, to: 0.97, part: 'doorF' }],
    hood: [0.86, 2.06], lid: { id: 'trunk', label: 'trunk lid', kind: 'trunk', range: [-2.04, -1.45], low: 0 },
    engine: { mass: 190, x: [1.24, 1.78], z: [0.32, 0.64] }, kg: { hood: 18, trunk: 14, door: 26, bumper: 9 }, spring: 45000, brakes: [2200, 1500],
    look: { bumper: 0.3, split: 0.64, lamp: { from: 2.02, y: 0.44, low: 0.7, high: 0.92 }, grille: { y: 0.27, low: 0.7, high: 0.87 }, intake: { y: 0.36, low: 0.24 }, tail: { y: 0.46, x: 2.0, low: 0.7, high: 0.92 }, cladding: 0.07, crown: 0.045 },
  },
  // Low and wide, a long hood, two long doors and a roof that runs down to the tail.
  sports: {
    id: 'sports', tail: 0.9, mass: 1380, halfLength: 2.22, halfWidth: 0.95, sill: 0.13,
    belt: [[-2.27, 0.8], [-2.0, 0.87], [-1.35, 0.9], [-0.5, 0.83], [0.6, 0.8], [1.35, 0.79], [1.85, 0.68], [2.27, 0.55]],
    roof: { front: -0.12, back: -0.82, halfWidth: 0.53, z: 1.22 }, base: { front: 0.72, back: -1.62, halfWidth: 0.8 },
    axles: [1.4, -1.25], wheel: { radius: 0.335, width: 0.25, arch: 0.385 }, levels: [0.17, 0.44], firewall: 0.66,
    doors: [{ id: 'doorF', label: '', front: 0.76, back: -0.52, glass: [-0.15, -0.42] }],
    panes: [{ pane: 'quarter', from: 0.05, to: 0.42 }, { pane: 'front', from: 0.47, to: 0.97, part: 'doorF' }],
    hood: [0.78, 2.04], lid: { id: 'trunk', label: 'trunk lid', kind: 'trunk', range: [-2.08, -1.66], low: 0 },
    engine: { mass: 220, x: [1.2, 1.78], z: [0.27, 0.57] }, kg: { hood: 17, trunk: 13, door: 32, bumper: 9 }, spring: 45000, brakes: [2600, 1800],
    look: { bumper: 0.34, split: 0.66, lamp: { from: 1.9, y: 0.5, low: 0.72, high: 0.9 }, intake: { y: 0.6, low: 0.16 }, tail: { y: 0.3, x: 2.06, low: 0.76, high: 0.88 }, cladding: 0.1, crown: 0.05 },
  },
  // Short and upright, with a tailgate.
  hatch: {
    id: 'hatch', grip: 0.9, tail: 1.1, mass: 1200, halfLength: 2.02, halfWidth: 0.87, sill: 0.18,
    belt: [[-2.07, 0.95], [-1.7, 0.97], [-1.2, 0.97], [-0.3, 0.94], [0.75, 0.91], [1.25, 0.87], [1.7, 0.8], [2.07, 0.7]],
    roof: { front: 0.06, back: -1.5, halfWidth: 0.58, z: 1.46 }, base: { front: 0.86, back: -1.86, halfWidth: 0.765 },
    axles: [1.22, -1.36], wheel: { radius: 0.31, width: 0.19, arch: 0.37 }, levels: [0.2, 0.51], firewall: 0.66,
    doors: [{ id: 'doorF', label: 'front', front: 0.8, back: -0.16, glass: [-0.1, -0.3] }, { id: 'doorR', label: 'rear', front: -0.16, back: -0.95, glass: [-0.4, -0.64] }],
    panes: [{ pane: 'quarter', from: 0.05, to: 0.28 }, { pane: 'rear', from: 0.32, to: 0.61, part: 'doorR' }, { pane: 'front', from: 0.66, to: 0.97, part: 'doorF' }],
    hood: [0.92, 1.88], lid: { id: 'trunk', label: 'tailgate', kind: 'gate', range: [-2.0, -1.5], low: 0.62 },
    engine: { mass: 140, x: [1.1, 1.6], z: [0.33, 0.66] }, kg: { hood: 15, trunk: 20, door: 23, bumper: 8 }, spring: 38000, brakes: [1900, 1200],
    look: { bumper: 0.3, split: 0.6, lamp: { from: 1.78, y: 0.45, low: 0.68, high: 0.94 }, grille: { y: 0.4, low: 0.76, high: 0.84 }, intake: { y: 0.42, low: 0.2 }, tail: { y: 0.6, x: 1.8, low: 0.64, high: 0.97 }, cladding: 0.1, crown: 0.045 },
  },
  // The hatchback again, made ready for gravel: it stands higher, its arches are wider, its body is welded together more stiffly.
  // Along its length it is the same car, so that tools/rally-textures.py can start from the hatchback's pictures.
  rally: {
    id: 'rally', grip: 0.93, tail: 1.12, mass: 1350, stout: 1.1, halfLength: 2.02, halfWidth: 0.95, sill: 0.24,
    belt: [[-2.07, 1.01], [-1.7, 1.03], [-1.2, 1.03], [-0.3, 1.0], [0.75, 0.97], [1.25, 0.93], [1.7, 0.86], [2.07, 0.76]],
    roof: { front: 0.06, back: -1.5, halfWidth: 0.6, z: 1.51 }, base: { front: 0.86, back: -1.86, halfWidth: 0.8 },
    axles: [1.22, -1.36], wheel: { radius: 0.325, width: 0.22, arch: 0.405 }, levels: [0.25, 0.55], firewall: 0.66,
    doors: [{ id: 'doorF', label: 'front', front: 0.8, back: -0.16, glass: [-0.1, -0.3] }, { id: 'doorR', label: 'rear', front: -0.16, back: -0.95, glass: [-0.4, -0.64] }],
    panes: [{ pane: 'quarter', from: 0.05, to: 0.28 }, { pane: 'rear', from: 0.32, to: 0.61, part: 'doorR' }, { pane: 'front', from: 0.66, to: 0.97, part: 'doorF' }],
    hood: [0.92, 1.88], lid: { id: 'trunk', label: 'tailgate', kind: 'gate', range: [-2.0, -1.5], low: 0.68 },
    engine: { mass: 150, x: [1.1, 1.6], z: [0.38, 0.71] }, kg: { hood: 17, trunk: 19, door: 24, bumper: 10 }, spring: 45000, brakes: [2400, 1700],
    look: { bumper: 0.3, split: 0.6, lamp: { from: 1.78, y: 0.49, low: 0.68, high: 0.94 }, grille: { y: 0.42, low: 0.76, high: 0.84 }, intake: { y: 0.44, low: 0.2 }, tail: { y: 0.65, x: 1.8, low: 0.64, high: 0.97 }, cladding: 0.1, crown: 0.045 },
  },
  // Tall, square and heavy, with a tailgate and ground clearance.
  suv: {
    id: 'suv', mass: 2050, stout: 1.2, grip: 0.8, tail: 1.1, halfLength: 2.36, halfWidth: 0.96, sill: 0.3,
    belt: [[-2.41, 1.09], [-2.0, 1.12], [-1.4, 1.13], [-0.3, 1.12], [0.9, 1.1], [1.5, 1.07], [2.05, 1.01], [2.41, 0.9]],
    roof: { front: 0.2, back: -1.86, halfWidth: 0.66, z: 1.76 }, base: { front: 0.96, back: -2.16, halfWidth: 0.85 },
    axles: [1.45, -1.4], wheel: { radius: 0.37, width: 0.24, arch: 0.45 }, levels: [0.31, 0.65], firewall: 0.8,
    doors: [{ id: 'doorF', label: 'front', front: 0.96, back: -0.08, glass: [0, -0.24] }, { id: 'doorR', label: 'rear', front: -0.08, back: -0.92, glass: [-0.34, -0.62] }],
    panes: [{ pane: 'quarter', from: 0.05, to: 0.36 }, { pane: 'rear', from: 0.4, to: 0.655, part: 'doorR' }, { pane: 'front', from: 0.705, to: 0.97, part: 'doorF' }],
    hood: [1.0, 2.2], lid: { id: 'trunk', label: 'tailgate', kind: 'gate', range: [-2.33, -1.86], low: 0.78 },
    engine: { mass: 260, x: [1.34, 1.92], z: [0.44, 0.84] }, kg: { hood: 24, trunk: 34, door: 34, bumper: 13 }, spring: 62000, brakes: [3300, 2200],
    look: { bumper: 0.32, split: 0.56, lamp: { from: 2.18, y: 0.56, low: 0.72, high: 0.92 }, grille: { y: 0.5, low: 0.62, high: 0.92 }, intake: { y: 0.45, low: 0.2 }, tail: { y: 0.62, x: 2.14, low: 0.58, high: 0.95 }, cladding: 0.17, crown: 0.05 },
  },
  // A cab with four doors and an open bed behind it, on strong rails. The bed is only as stiff as its floor and three low walls.
  pickup: {
    id: 'pickup', mass: 2150, stout: 1.2, grip: 0.8, tail: 0.98, halfLength: 2.68, halfWidth: 0.97, sill: 0.36,
    belt: [[-2.73, 1.13], [-2.2, 1.14], [-1.5, 1.14], [-0.85, 1.14], [0.3, 1.13], [1.15, 1.11], [1.75, 1.08], [2.35, 1.02], [2.73, 0.91]],
    roof: { front: 0.42, back: -0.68, halfWidth: 0.66, z: 1.81 }, base: { front: 1.16, back: -0.8, halfWidth: 0.86 },
    axles: [1.74, -1.5], wheel: { radius: 0.385, width: 0.25, arch: 0.465 }, levels: [0.37, 0.71], firewall: 1.0,
    doors: [{ id: 'doorF', label: 'front', front: 1.16, back: 0.14, glass: [0.22, -0.02] }, { id: 'doorR', label: 'rear', front: 0.14, back: -0.66, glass: [-0.12, -0.42] }],
    panes: [{ pane: 'rear', from: 0.09, to: 0.445, part: 'doorR' }, { pane: 'front', from: 0.5, to: 0.97, part: 'doorF' }],
    hood: [1.2, 2.5], lid: { id: 'trunk', label: 'tailgate', kind: 'drop', range: [-2.66, -2.6], low: 0.72 }, bed: { from: -0.86, floor: 0.75, wall: 0.1 },
    engine: { mass: 275, x: [1.62, 2.2], z: [0.5, 0.9] }, kg: { hood: 26, trunk: 27, door: 32, bumper: 14 }, spring: 62000, brakes: [3400, 2200],
    look: { bumper: 0.3, split: 0.5, lamp: { from: 2.5, y: 0.58, low: 0.68, high: 0.93 }, grille: { y: 0.54, low: 0.56, high: 0.93 }, intake: { y: 0.5, low: 0.16 }, tail: { y: 0.72, x: 2.5, low: 0.55, high: 0.95 }, cladding: 0.14, crown: 0.045 },
  },
  // Long, wide and smooth: no grille, a row of light across the tail, and the battery as a flat slab between the axles. What is called
  // its engine is the front motor with its electronics, a small low block; the rear motor sits in the rear axle.
  limo: {
    id: 'limo', mass: 2450, stout: 1.4, grip: 0.8, spare: 0.6, power: 1.35, halfLength: 2.6, halfWidth: 0.95, sill: 0.18,
    belt: [[-2.65, 0.92], [-2.35, 0.98], [-1.65, 1.0], [-0.3, 0.97], [1.0, 0.94], [1.65, 0.88], [2.25, 0.78], [2.65, 0.66]],
    roof: { front: 0.14, back: -1.22, halfWidth: 0.6, z: 1.46 }, base: { front: 1.02, back: -1.92, halfWidth: 0.835 },
    axles: [1.62, -1.6], wheel: { radius: 0.36, width: 0.245, arch: 0.425 }, levels: [0.2, 0.53], firewall: 0.92,
    doors: [{ id: 'doorF', label: 'front', front: 1.06, back: -0.12, glass: [-0.04, -0.3] }, { id: 'doorR', label: 'rear', front: -0.12, back: -1.1, glass: [-0.42, -0.74] }],
    panes: [{ pane: 'quarter', from: 0.04, to: 0.23 }, { pane: 'rear', from: 0.26, to: 0.585, part: 'doorR' }, { pane: 'front', from: 0.635, to: 0.97, part: 'doorF' }],
    hood: [1.06, 2.44], lid: { id: 'trunk', label: 'trunk lid', kind: 'trunk', range: [-2.44, -1.95], low: 0 },
    engine: { mass: 130, x: [1.5, 2.0], z: [0.3, 0.58] }, kg: { hood: 27, trunk: 23, door: 38, bumper: 13 }, spring: 74000, brakes: [3900, 2600],
    look: { bumper: 0.44, split: 0.62, lamp: { from: 2.36, y: 0.46, low: 0.78, high: 0.93 }, intake: { y: 0.55, low: 0.2 }, tail: { y: 0.03, x: 2.42, low: 0.78, high: 0.88 }, cladding: 0.09, crown: 0.05 },
  },
  // A light tub with fenders under a cage of tubes, no doors and no roof, the engine in the open behind the rear axle, and taller tires there.
  buggy: {
    id: 'buggy', grip: 0.78, mass: 820, stout: 1.25, halfLength: 1.9, halfWidth: 0.9, sill: 0.3,
    belt: [[-1.95, 0.8], [-1.6, 0.88], [-1.2, 0.93], [-0.6, 0.84], [0.2, 0.83], [0.75, 0.93], [1.15, 0.9], [1.55, 0.8], [1.95, 0.7]],
    roof: { front: 0.18, back: -0.78, halfWidth: 0.52, z: 1.62 }, base: { front: 0.72, back: -1.2, halfWidth: 0.7 },
    axles: [1.15, -1.2], wheel: { radius: 0.34, width: 0.21, arch: 0.44 }, levels: [0.31, 0.6], firewall: 0.66, doors: [], panes: [],
    hood: [0.8, 1.72], lid: { id: 'trunk', label: 'engine lid', kind: 'trunk', range: [-1.36, -0.86], low: 0 },
    engine: { mass: 115, x: [-1.52, -1.12], z: [0.42, 0.7] }, kg: { hood: 12, trunk: 11, door: 0, bumper: 7 }, spring: 24000, brakes: [1300, 1100],
    look: { bumper: 0.2, split: 0.5, lamp: { from: 1.5, y: 0.4, low: 0.6, high: 0.9 }, intake: { y: 0.3, low: 0.2 }, tail: { y: 0.6, x: 1.7, low: 0.6, high: 0.9 }, cladding: 0, crown: 0 },
    special: { open: true, mid: true, soft: 0.57, hub: 5, rear: { radius: 0.38, width: 0.29, arch: 0.47 }, travel: 0.13, tub: 0.66, seat: { y: 0.31, wide: 0.46 } },
  },
  // A racing prototype: a narrow cabin between tall fenders, the engine behind it, everything as low as it can be.
  proto: {
    id: 'proto', tail: 1.12, mass: 1080, stout: 1.5, halfLength: 2.45, halfWidth: 1.0, sill: 0.07,
    belt: [[-2.5, 0.6], [-2.15, 0.64], [-1.5, 0.65], [-0.8, 0.63], [0.3, 0.61], [0.95, 0.6], [1.6, 0.57], [2.1, 0.52], [2.3, 0.46], [2.5, 0.38]],
    roof: { front: 0.12, back: -0.58, halfWidth: 0.38, z: 1.12 }, base: { front: 0.98, back: -1.14, halfWidth: 0.52 },
    axles: [1.6, -1.5], wheel: { radius: 0.35, width: 0.3, arch: 0.395 }, levels: [0.13, 0.41], firewall: 0.95,
    doors: [{ id: 'doorF', label: '', front: 0.86, back: -0.32, glass: [-0.06, -0.28] }], panes: [],
    hood: [1.04, 2.24], lid: { id: 'trunk', label: 'engine cover', kind: 'trunk', range: [-2.2, -1.2], low: 0 },
    engine: { mass: 180, x: [-1.75, -1.26], z: [0.19, 0.48] }, kg: { hood: 18, trunk: 20, door: 14, bumper: 9 }, spring: 90000, brakes: [3600, 2900],
    look: { bumper: 0.2, split: 0.6, lamp: { from: 2, y: 0.6, low: 0.6, high: 0.9 }, intake: { y: 0.3, low: 0.2 }, tail: { y: 0.6, x: 2.3, low: 0.6, high: 0.9 }, cladding: 0, crown: 0 },
    special: { mid: true, soft: 0.58, hub: 6, tub: 0.5, seat: { y: 0.245, wide: 0.42 }, rises: (x, y) => {
      const over = (at: number, ahead: number, behind: number) => { const d = x - at; return Math.max(0, 1 - Math.abs(d / (d > 0 ? ahead : behind)) ** 2.6) ** 0.8; }, t = Math.min(1, Math.max(0, (Math.abs(y) - 0.38) / 0.2));
      return t * t * (3 - 2 * t) * Math.max(0.26 * over(1.6, 0.82, 0.74), 0.2 * over(-1.5, 0.8, 1.15));
    } },
  },
};

// A long hood with a big engine under it, a short cabin far back, square shoulders and a short tail.
FORMS.muscle = {
  id: 'muscle', tail: 0.94, mass: 1740, stout: 1.1, halfLength: 2.42, halfWidth: 0.96, sill: 0.17,
  belt: [[-2.47, 0.95], [-2.1, 1.0], [-1.45, 1.02], [-0.7, 0.94], [0.5, 0.91], [1.4, 0.89], [2.05, 0.84], [2.47, 0.74]],
  roof: { front: -0.3, back: -1.02, halfWidth: 0.56, z: 1.35 }, base: { front: 0.5, back: -1.72, halfWidth: 0.81 },
  axles: [1.52, -1.32], wheel: { radius: 0.345, width: 0.26, arch: 0.405 }, levels: [0.2, 0.55], firewall: 0.6,
  doors: [{ id: 'doorF', label: '', front: 0.6, back: -0.74, glass: [-0.32, -0.62] }],
  panes: [{ pane: 'quarter', from: 0.09, to: 0.4 }, { pane: 'front', from: 0.45, to: 0.97, part: 'doorF' }],
  hood: [0.58, 2.26], lid: { id: 'trunk', label: 'trunk lid', kind: 'trunk', range: [-2.28, -1.77], low: 0 },
  engine: { mass: 285, x: [1.16, 1.86], z: [0.32, 0.68] }, kg: { hood: 24, trunk: 17, door: 38, bumper: 13 }, spring: 52000, brakes: [2700, 1900],
  look: { bumper: 0.28, split: 0.5, lamp: { from: 2.26, y: 0.52, low: 0.63, high: 0.88 }, grille: { y: 0.5, low: 0.6, high: 0.9 }, intake: { y: 0.55, low: 0.16 }, tail: { y: 0.22, x: 2.3, low: 0.66, high: 0.86 }, cladding: 0.06, crown: 0.04 },
};
// A panel van: a short nose, a tall box behind the front seats without side windows, and a tailgate up to the roof.
FORMS.van = {
  id: 'van', mass: 2050, stout: 1.2, grip: 0.76, tail: 1.05, halfLength: 2.55, halfWidth: 0.98, sill: 0.26,
  belt: [[-2.6, 1.2], [-2.1, 1.22], [-1.4, 1.22], [-0.3, 1.2], [0.8, 1.17], [1.5, 1.12], [2.1, 1.02], [2.6, 0.86]],
  roof: { front: 0.86, back: -2.34, halfWidth: 0.78, z: 2.08 }, base: { front: 1.5, back: -2.44, halfWidth: 0.88 },
  axles: [1.68, -1.55], wheel: { radius: 0.35, width: 0.215, arch: 0.425 }, levels: [0.28, 0.66], firewall: 1.16,
  doors: [{ id: 'doorF', label: 'front', front: 1.18, back: 0.16, glass: [0.3, 0.06] }],
  panes: [{ pane: 'front', from: 0.735, to: 0.97, part: 'doorF' }],
  hood: [1.54, 2.38], lid: { id: 'trunk', label: 'tailgate', kind: 'gate', range: [-2.52, -2.36], low: 0.7 },
  engine: { mass: 215, x: [1.56, 2.08], z: [0.42, 0.8] }, kg: { hood: 30, trunk: 40, door: 36, bumper: 14 }, spring: 62000, brakes: [3200, 2200],
  look: { bumper: 0.34, split: 0.5, lamp: { from: 2.28, y: 0.56, low: 0.66, high: 0.93 }, grille: { y: 0.5, low: 0.58, high: 0.84 }, intake: { y: 0.48, low: 0.18 }, tail: { y: 0.74, x: 2.38, low: 0.52, high: 0.95 }, cladding: 0.16, crown: 0.04 },
};
// The pickup on stronger axles, with a winch and a boom on its bed: see `TOWER` in body.ts.
FORMS.towtruck = { ...FORMS.pickup, id: 'towtruck', mass: 2850, stout: 1.35, kg: { hood: 36, trunk: 36, door: 43, bumper: 21 }, tail: 1.02, spring: 82000, brakes: [4500, 2900] };

/** A form with its outline worked out. */
export type Form = ReturnType<typeof formOf>;
export function formOf(id: string) {
  const f = FORMS[id]; if (!f) throw new Error(`No car called "${id}": ${Object.keys(FORMS).join(', ')}`);
  /** Height of the shoulder line, where the sides meet the hood, windows and trunk. */
  const belt = (x: number): number => {
    const B = f.belt; let i = 0;
    while (i < B.length - 2 && x > B[i + 1][0]) i++;
    const [x0, a] = B[i], [x1, b] = B[i + 1], slope = (k: number) => {
      const p = B[Math.max(k - 1, 0)], q = B[Math.min(k + 1, B.length - 1)];
      return (q[1] - p[1]) / (q[0] - p[0]);
    };
    const h = x1 - x0, t = Math.min(1, Math.max(0, (x - x0) / h)), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * slope(i) + (3 * t2 - 2 * t3) * b + (t3 - t2) * h * slope(i + 1);
  };
  /** Half the width of the car at `x`: a rounded rectangle seen from above, with sharper corners at the end of a load bed or a box. */
  const corner = (x: number) => ((f.bed || f.id === 'van') && x < 0 ? 12 : 5), halfWidthAt = (x: number): number => f.halfWidth * Math.max(0, 1 - (Math.abs(x) / f.halfLength) ** corner(x)) ** (1 / corner(x));
  // The structure is laid out on the sedan's lattice, which is then stretched to fit: evenly around the axles, where the suspension
  // is bolted on, and as needed in between.
  const L = 0.3, knots: XY[] = [[-1.95, -f.halfLength + 0.25], [-1.35 - L, f.axles[1] - L], [-1.35 + L, f.axles[1] + L], [0.75, f.firewall], [1.35 - L, f.axles[0] - L], [1.35 + L, f.axles[0] + L], [1.95, f.halfLength - 0.25]];
  if (f.bed) knots.splice(3, 0, [-0.75, f.bed.from + 0.05]); // the back of its cab
  const along = (x: number): number => {
    let i = 0; while (i < knots.length - 2 && x > knots[i + 1][0]) i++;
    const [a, p] = knots[i], [b, q] = knots[i + 1];
    return p + (x - a) * ((q - p) / (b - a));
  };
  /** The same for what is inside the cabin: that of a pickup is shorter. */
  const inner = (x: number): number => (f.bed ? f.bed.from + 0.12 + (x + 1.06) * ((f.firewall - f.bed.from - 0.12) / 1.81) : along(x));
  return { ...f, belt, corner, halfWidthAt, along, inner, behind: f.bed ? f.bed.from + 0.05 : along(-1.2) /* the end of the cabin */, wider: f.halfWidth - 0.88, scale: f.mass / 1400 };
}
