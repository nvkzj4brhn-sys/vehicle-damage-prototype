import type { BreakDef } from './breakable.ts';
import type { Item } from './center.ts';
import type { Block, Slope } from './site.ts';

// Free drive, then the crash tests, where the car starts just short of the obstacle and coasts along +x.
export interface BoxDef { x: number; y: number; halfX: number; halfY: number; height: number; yaw: number; bottom?: number } // height: of its top; bottom: where it begins, if that is not below everything
/** Rises along `yaw` from ground level at (x, y). */
export interface RampDef { x: number; y: number; length: number; halfWidth: number; height: number; yaw: number; z?: number; drop?: number }
export interface PoleDef { x: number; y: number; radius: number; bottom?: number; top?: number }
/** `heading` is where it points and `way` where it goes. After a hit it brakes, or `rolls` on. `paint`: a place in COLORS of center.ts. `vehicle`: see cars/vehicles.json; a sedan if left out. */
export interface CarDef { x: number; y: number; heading: number; way: number; speed: number; rolls: boolean; paint: number; vehicle?: string; trailer?: string }
export interface Preset {
  id: string; name: string; speed: number; // km/h
  heading: number;                          // which way the car points, radians
  gap: number;                              // metres between car and obstacle at the start
  camera: [number, number, number];         // viewpoint in physics axes, facing the impact
  boxes: BoxDef[]; poles: PoleDef[]; ramps?: RampDef[];
  /** A second car. In a crash test it stands just past the gap (x is ignored) and, if `moving`, comes the other way at the same speed. */
  other?: { x: number; y: number; heading: number; moving?: boolean; put?: boolean }; // put: just there in the park too
  /** Starts in the air and turning over: roll angle now, height above the ground, and roll speed per second (radians, metres). */
  tumble?: { angle: number; height: number; spin: number };
  /** One line for the menu. */
  about: string;
  /** Takes place in the nature park of land.ts instead of on flat ground; the start and the other car's place come from there. */
  park?: boolean;
  /** That ground is the race track instead: nobody else there, and laps are timed. */
  race?: boolean;
  /** That ground is the city: streets, traffic lights, a highway and a railway, see city.ts. */
  city?: boolean;
  /** That ground is the off-road map: nobody else there, see offroad.ts. */
  rough?: boolean;
  /** Together with `city`: the nature park and the canyon lie around it, behind two passes, see region.ts. */
  region?: boolean;
  /** With the bumps and rocks of yard.ts beside it. */
  yard?: boolean;
  /** Somebody else drives the second car, over a direct line: see duo.ts. */
  duo?: boolean;
  /** The drag strip: a second car beside the player's, both at the start line. Always with realistic handling; see drag.ts. */
  drag?: boolean;
  /** The crash test center: these cars and nothing else, each with its own place, direction (radians) and speed (km/h). */
  cars?: CarDef[];
  /** The demolition derby: all of `cars` are driven, see derby.ts. */
  derby?: boolean;
  center?: boolean;
  /** Trailers, and the place in the list of cars of the one that pulls each. They come after all the cars. */
  tows?: { behind: number; trailer: string }[];
  /** Where a car is driven onto a trailer: its ramps and floor, and what stands around it, see carrier.ts. */
  rig?: { slopes: Slope[]; blocks: Block[] };
  breakables?: BreakDef[];
  people?: { x: number; y: number; yaw: number }[]; // dummies that stand there
  aim?: [number, number];                   // the middle of the picture there; `camera` counts from it
  /** What the player has put on the map, see site.ts. Those cars come after the ones above. */
  placed?: Item[];
  drive?: boolean;                          // the player drives; otherwise the car coasts into the obstacle
}

/** Which ground it takes place on, of those that are built once and kept: 0 the nature park, 1 the race track, 2 the city, 3 the off-road map, 4 the region with all but the race track. */
export const mapOf = (p: Pick<Preset, 'race' | 'city' | 'rough' | 'region'>) => (p.region ? 4 : p.city ? 2 : p.race ? 1 : p.rough ? 3 : 0);
/** Whether other cars drive there: in the park and the city, not on the race track and off the road; with two players only in the city. */
export const crowded = (p?: Preset) => !!p?.park && !p.race && !p.rough && (!p.duo || !!p.city);
const deg = Math.PI / 180;
/** The drag strip: from the middle to the middle of each lane and to the walls, and where it begins and ends, m. The cars drive along +x, the start line is at x = 0. */
export const LANE = 3.3, STRIP = { wall: 9, from: -50, to: 2060 };
export const PRESETS: Preset[] = [
  {
    id: 'drive', name: 'Free drive', about: 'Walls, a ramp, a track of bumps, and a rock park to crawl through',
    breakables: [ // something for the winch
      { kind: 'concrete', x: -9, y: 11, yaw: 0.35, long: 2.6, high: 0.81, hold: 1, mass: 0 }, { kind: 'crates', x: -14, y: 7, yaw: 0.2, long: 1.4, high: 0.7, hold: 1, mass: 0 },
      { kind: 'barrel', x: -3, y: 12, yaw: 0, long: 0, high: 0.88, hold: 1, mass: 180 }, { kind: 'barrel', x: -4, y: 12.8, yaw: 0, long: 0, high: 0.88, hold: 1, mass: 60 },
    ], drive: true, yard: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], other: { x: 20, y: -6.5, heading: 100 * deg },
    boxes: [
      { x: 71, y: 0, halfX: 1, halfY: 6, height: 1.8, yaw: 0 },
      { x: 42, y: 13, halfX: 1.5, halfY: 1, height: 1.5, yaw: 0.3 },
      { x: 18, y: 20, halfX: 6, halfY: 0.6, height: 1.2, yaw: 0 },
    ],
    poles: [{ x: 30, y: 7, radius: 0.15 }, { x: 36, y: -5, radius: 0.15 }, { x: 52, y: 7, radius: 0.15 }],
    ramps: [{ x: 26, y: -13, length: 6, halfWidth: 1.8, height: 1.1, yaw: 0 }],
  },
  { id: 'wall', name: 'Full wall', about: 'The whole front hits', speed: 56, heading: 0, gap: 3, camera: [-0.9, -6.8, 3.4], boxes: [{ x: 1.5, y: 0, halfX: 1.5, halfY: 3, height: 1.8, yaw: 0 }], poles: [] },
  { id: 'offset', name: 'Offset block', about: 'Half the front hits', speed: 56, heading: 0, gap: 3, camera: [-1.4, -6.2, 3.6], boxes: [{ x: 1.5, y: -1.13, halfX: 1.5, halfY: 0.98, height: 1.5, yaw: 0 }], poles: [] },
  { id: 'overlap', name: 'Small overlap', about: 'Only one corner hits', speed: 64, heading: 0, gap: 3, camera: [-0.6, -5.6, 3], boxes: [{ x: 1.5, y: -1.5, halfX: 1.5, halfY: 0.98, height: 1.5, yaw: 0 }], poles: [] },
  { id: 'pole', name: 'Pole', about: 'A narrow hit in the middle', speed: 40, heading: 0, gap: 3, camera: [3.6, -4.2, 3.6], boxes: [], poles: [{ x: 0.15, y: 0, radius: 0.15 }] },
  { id: 'angled', name: 'Angled wall', about: 'A wall at 30 degrees', speed: 56, heading: 0, gap: 3, camera: [-0.6, -6.6, 4.2], boxes: [{ x: 1.5, y: 0, halfX: 1.5, halfY: 3.5, height: 1.8, yaw: 30 * deg }], poles: [] },
  { id: 'side', name: 'Side into pole', about: 'Sliding sideways, door first', speed: 42, heading: 90 * deg, gap: 3, camera: [4.4, -4.4, 3], boxes: [], poles: [{ x: 0.15, y: 0.1, radius: 0.15 }] },
  { id: 'rear', name: 'Rear into wall', about: 'Backwards, trunk first', speed: 76, heading: 180 * deg, gap: 3, camera: [-0.9, -6.8, 3.4], boxes: [{ x: 1.5, y: 0, halfX: 1.5, halfY: 3, height: 1.8, yaw: 0 }], poles: [] },
  { id: 'roll', name: 'Rollover', about: 'Thrown sideways onto its roof', speed: 40, heading: 90 * deg, gap: 0, camera: [3.5, -7, 3], boxes: [], poles: [], tumble: { angle: 130 * deg, height: 0.9, spin: 150 * deg } },
  { id: 'headon', name: 'Head-on', about: 'Both cars at this speed', speed: 50, heading: 0, gap: 6, camera: [-0.2, -8, 4.2], boxes: [], poles: [], other: { x: 0, y: 0.45, heading: 180 * deg, moving: true } },
  { id: 'rearend', name: 'Into its rear', about: 'Its trunk takes the hit', speed: 50, heading: 0, gap: 3, camera: [0, -8, 3.8], boxes: [], poles: [], other: { x: 0, y: 0.3, heading: 0 } },
  { id: 'tbone', name: 'Into its side', about: 'Its doors take the hit', speed: 50, heading: 0, gap: 3, camera: [-3.4, -6.6, 4.2], boxes: [], poles: [], other: { x: 0, y: 0, heading: 90 * deg } },
  { id: 'park', name: 'Nature park', about: 'Highway, winding hill roads, dirt roads and forest', drive: true, park: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], boxes: [], poles: [], other: { x: 0, y: 0, heading: 0 } },
  { id: 'city', name: 'City', about: 'Downtown and suburbs with traffic lights, a highway ring, a railway and crossings', drive: true, park: true, city: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], boxes: [], poles: [] },
  { id: 'track', name: 'Race track', about: '3.5 km with twelve corners, hills, curbs, gravel traps and a lap clock', drive: true, park: true, race: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], boxes: [], poles: [] },
  { id: 'offroad', name: 'Off-road canyon', about: 'Six hill climbs, five rock trails, logs, ditches, mud, dunes and a ford, each from easy to very hard', drive: true, park: true, rough: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], boxes: [], poles: [] },
  { id: 'region', name: 'Whole region', about: 'City, nature park, canyon, race track and drag strip in one: a highway ring and mountain roads join them, with no loading on the way', drive: true, park: true, city: true, region: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], boxes: [], poles: [] },
  { id: 'center', name: 'Crash test center', about: 'An empty space: place cars and obstacles, choose directions and speeds, and see what happens', center: true, speed: 0, heading: 0, gap: 0, camera: [0, -14, 7], boxes: [], poles: [], ramps: [], cars: [] },
  { id: 'derby', name: 'Demolition derby', about: 'A round arena: the last car that still moves wins', drive: true, derby: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], boxes: [], poles: [], cars: [] },
  { id: 'drag', name: 'Drag strip', about: 'Two cars side by side: race the computer, or let it drive both and compare engines', drive: true, drag: true, speed: 0, heading: 0, gap: 0, camera: [-7, 0, 2.6], other: { x: 0, y: 0, heading: 0 }, poles: [],
    boxes: [1, -1].map(side => ({ x: (STRIP.from + STRIP.to) / 2, y: side * (STRIP.wall + 0.3), halfX: (STRIP.to - STRIP.from) / 2, halfY: 0.3, height: 1, yaw: 0 })) },
];
