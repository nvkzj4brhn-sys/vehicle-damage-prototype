// Draws the crash lab, the car's body, its wheels and its beam structure.
import { isHeavy } from './garage/heavy.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import cabinColor from './textures/cabin-color.webp';
import cabinNormal from './textures/cabin-normal.webp';
import clothColor from './textures/cloth-color.webp';
import clothNormal from './textures/cloth-normal.webp';
import grainNormal from './textures/grain-normal.webp';
import tireColor from './textures/tire-color.webp';
import tireNormal from './textures/tire-normal.webp';
import { LOOKS } from './looks.ts';
import { truckRim } from './rims.ts';
import { Steam } from './steam.ts';
import { TireMarks } from './marks.ts';
import { Ruts, softAt, Spray } from './ruts.ts';
import { Hose, Spill } from './fuelview.ts';
import { WaterView } from './waterview.ts';
import { arrowShape, lampLook, SignalView } from './signalview.ts';
import { ajar, ajarBetween, SHUTTING, type Doors } from './doors.ts';
import { alight, sides, type Signal } from './signals.ts';
import { JobView } from './jobview.ts';
import { WayView } from './wayview.ts';
import type { Goal, Pilot } from './waypoint.ts';
import { SeatView, seatMarks } from './seatview.ts';
import { StopView } from './stopview.ts';
import { VISIT, type Bump } from './busstops.ts';
import type { JobState } from './jobs.ts';
import { hasCannon, type WaterState } from './water.ts';
import { CANNON } from './garage/firetruck.ts';
import { FireView, type Burning } from './fireview.ts';
import { BODY } from './fire.ts';
import { slungTank } from './garage/slung.ts';
import { placeOfTank } from './fuel.ts';
import { inlets, Stations, type FuelState } from './stations.ts';
import { Gunfire } from './gunfire.ts';
import { Tracks, tankWheel } from './tracks.ts';
import { T, type Flying, type Shot } from './shells.ts';
import { HoleView, type Holed, type HoleLog } from './holes.ts';
import { SIGHT } from './garage/tank.ts';
import { sightAngle, ZOOMS } from './shells.ts';
import { radiator, type Stats } from './sim.ts';
import { ANCHORS, cabinOf, wheelShape, type Cabin, type CabinMesh } from './garage/cabin.ts';
import { bodyOf, sizeOf } from './structures.ts';
import { groundAt, HALF, keepIn, placeIn, WATER, type Land } from './land.ts';
import { propsOf } from './cityprops.ts';
import { above, SLAB, walled, type CarPark } from './carpark.ts';
import { levelAt } from './city.ts';
import { CityView, type Eye } from './cityview.ts';
import { ParkedView } from './parkedview.ts';
import { longOf, TRAINS, type RailState } from './rail.ts';
import { RAIL_Y } from './cityplan.ts';
import { buildYard, yardAt } from './yard.ts';
import { OffroadView } from './offroadview.ts';
import { drawYard, type YardView } from './yardview.ts';
import { StripView } from './stripview.ts';
import { STRIP_AT } from './region.ts';
import { carried, frameOf, type Rider, type Still } from './carrier.ts';
import type { Slope } from './site.ts';
import { ArenaView } from './arenaview.ts';
import { CableView } from './cableview.ts';
import type { Cable } from './cable.ts';
import { ARENA } from './derby.ts';
import { HAZE, Nature, seeThrough } from './nature.ts';
import { ForceView, ImpactView } from './forces.ts';
import { IMPACT, type Forces } from './sim.ts';
import { build, type PieceDef, type Stuff } from './breakable.ts';
import { CONCRETE } from './breakable.ts';
import { COLORS } from './center.ts';
import { DummyView } from './dummyview.ts';
import { standing, type Window } from './dummies.ts';
import { Legs } from './legs.ts';
import { crowded, mapOf, type Preset } from './presets.ts';
import { heightOf, lay, type Height, type Laid } from './site.ts';
import type { CarFile } from './sim.ts';
import { ChaseMarks } from './spikes.ts';
import { Block, EngineInCar, lidOf, opened, roomOf } from './motor.ts';
import type { EngineDesign } from './engine/design.ts';
import { Skin, type BodyMesh } from './skin.ts';
import type { Ear, Motor } from './others.ts';
import { blendAngle, mixed, Crowd, type KindLook, type LeafPiece, type Piece, type WheelPiece } from './crowd.ts';
import { carOf } from './garage/index.ts';
import { EDGE_COLORS, extrasOf, GLASS, GLOWS, PANELS, TINTS, WALL_COLORS, WHEELWORK, type Style } from './garage/extras.ts';
import { caliper, numbered, plate, sponsors } from './garage/marks.ts';
import { SHEET, SHEET_SIZE } from './garage/sheet.ts';
import { rimOf } from './garage/wheels.ts';
import { FORMS, formOf } from './garage/forms.ts';
import { FIRETRUCK, kindOf, KINDS, MOST_SLOTS, SEDAN, SLOT_KINDS } from './fleet.ts';
import { COATS, type Rival } from './race.ts';
import type { Course, Post } from './courses.ts';
import { drawCourse } from './courseview.ts';
import { PACK, PAINTS, RED, REDS, WHITE } from './traffic.ts';
import type { BrigadeState } from './brigade.ts';
import { LightBars, livery } from './patrol.ts';
import { CrashBar, CrashBars } from './barview.ts';
import type { SlotState } from './worker.ts';
import { roadside } from './roadside.ts';
import { RoadsideView } from './roadsideview.ts';

/** The beam of a guardrail from the side: its W, 8 cm deep and 31 cm high. And its post, a C with the block that keeps the beam away from it. */
const W: number[][] = [[-0.03, 0.155], [-0.034, 0.145], [0.034, 0.108], [0.0415, 0.095], [0.0415, 0.06], [0.034, 0.047], [-0.03, 0.022], [-0.034, 0], [-0.03, -0.022], [0.034, -0.047], [0.0415, -0.06], [0.0415, -0.095], [0.034, -0.108], [-0.034, -0.145], [-0.03, -0.155]];
const C: number[][] = [];
/** A shape seen along y, 2 long, drawn from its outline of x and z. */
function outlined(points: number[][]) {
  if (points === C) { // one unit high to each side of its middle
    const bar = (x: number, y: number, z: number, a: number, b: number, c: number) => new THREE.BoxGeometry(a * 2, b * 2, c * 2).translate(x, y, z);
    return mergeGeometries([bar(-0.048, 0, 0, 0.0025, 0.03, 1), bar(0, 0.028, 0, 0.05, 0.0025, 1), bar(0, -0.028, 0, 0.05, 0.0025, 1), bar(0.095, 0, 0.66, 0.05, 0.045, 0.3)]);
  }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z))), { depth: 2, bevelEnabled: false });
  return g.translate(0, 0, -1).rotateX(Math.PI / 2);
}

const beam = () => outlined([...W, ...W.map(([x, z]) => [x - 0.006, z]).reverse()]);

export type View = 'body' | 'both' | 'beams';
const RAMP = ['#4a5157', '#f2b705', '#e8590c', '#c2126b'].map(c => new THREE.Color(c)); // beam strain 0 → 40%+
const FULL_STRAIN = 0.4;

function chevrons() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7c600'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1b1b1b';
  for (const x of [-128, 0, 128]) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 64, 128); g.lineTo(x + 192, 0); g.lineTo(x + 128, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** What lies in front is drawn first, so that no work goes into what it hides. */
/** Colors of the flat ground, in the order of GROUNDS. */
const FLOORS = ['#b9b5ac', '#7f8388', '#a8a29a', '#a98a63', '#6b5338', '#86955c', '#dcc594', '#d3dae0', '#a9c6d4'];
const ORDER = { body: 0, wheels: 1, obstacles: 2, inside: 3, ground: 4, marks: 5, glass: 6 };
const INSIDE = new Set(['cabin', 'lining', 'interior', 'liner', 'plastic', 'metal', 'seam']);
const SUN = new THREE.Vector3(-5, 11, 7);

/** What one of the cars is. */
export interface Model { vehicle: string; car: CarFile; style?: Style; tires?: Tires; tone?: string; police?: boolean; /** Its crash bar, see crashbar.ts. */ guard?: string } // style: what the player put on it, see garage/extras.ts
/** Everything that all cars of one kind share. */
interface Kit { rich: BodyMesh[]; cabin: Cabin; body: BodyMesh[]; ao: number[][]; maps: { map: THREE.Texture; aoMap: THREE.Texture; normalMap: THREE.Texture }; own: Record<string, string>; makeWheel(k: number, rims?: Rims, tires?: Tires): THREE.Group }
/** Another shape of rim than the standard one, its paint and size, and a line around the side of the tire. */
/** How much taller and wider the player's tires are than the car's own. */
export interface Tires { tall: number; wide: number; kit?: string } // kit: a taller suspension, see KITS in upgrades.ts
interface Rims { shape: string; caliper?: THREE.Material; paint: THREE.Material; edge?: THREE.Material; size: number; wall?: 'line' | 'broad'; line: THREE.Material }
const rimShapes = new Map<string, THREE.BufferGeometry>();
/** Parts whose pictures are painted for one kind of car. */
const PAINTED = ['trim', 'plate', 'lamp', 'tail'];

const loader = new THREE.TextureLoader(), unpacked: THREE.Texture[] = [];
let awaited = 0; // pictures the graphics card does not have yet. It gets one per frame: several at once would be a pause you can feel
function picture(url: string, color = false, repeat = false) {
  awaited++;
  const t = loader.load(url, t => { (t.image as HTMLImageElement).decode().catch(() => {}).then(() => unpacked.push(t)); }, undefined, () => { awaited--; });
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Tire cross-section around local y: distance from the axle, place along it. Its length matches the picture made in Blender. */
function tireGeometry(radius: number, width: number, rim = 0.212 * radius / 0.31) {
  const r = 0.022, half = width / 2, profile: [number, number][] = [[rim, -half * 0.9], [rim + 0.03, -half], [radius - r, -half * 0.99]];
  for (const a of [30, 60, 90]) profile.push([radius - r + r * Math.sin(a * Math.PI / 180), -half * 0.99 + r * (1 - Math.cos(a * Math.PI / 180))]);
  profile.push(...profile.map(([a, b]) => [a, -b] as [number, number]).reverse());
  const along = [0]; for (let k = 1; k < profile.length; k++) along.push(along[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  const steps = 48, pos: number[] = [], uv: number[] = [], idx: number[] = [], n = profile.length;
  for (let s = 0; s <= steps; s++) profile.forEach(([d, y], k) => {
    const a = s / steps * Math.PI * 2; pos.push(d * Math.sin(a), y, d * Math.cos(a)); uv.push(s / steps * 4, along[k] / along[n - 1]);
    if (s < steps && k < n - 1) { const o = s * n + k; idx.push(o, o + n, o + 1, o + 1, o + n, o + n + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const normal = g.attributes.normal; // the first and last ring meet: give them the same shading
  for (let k = 0; k < n; k++) { const v = new THREE.Vector3().fromBufferAttribute(normal, k).add(new THREE.Vector3().fromBufferAttribute(normal, steps * n + k)).normalize(); normal.setXYZ(k, v.x, v.y, v.z); normal.setXYZ(steps * n + k, v.x, v.y, v.z); }
  return g;
}

let rubber: THREE.MeshStandardMaterial | undefined, rims: Record<string, THREE.MeshStandardMaterial> | undefined;
/** Builds wheel number k with its axle along local y and the outside facing +y, or -y for the right-hand side. */
function wheelMaker(vehicle: string, wheels: CarFile['wheels']) {
  rubber ??= new THREE.MeshStandardMaterial({ map: picture(tireColor, true, true), normalMap: picture(tireNormal, false, true), roughness: 0.85 });
  rims ??= {
    alloy: new THREE.MeshStandardMaterial({ color: '#c3c7cb', roughness: 0.3, metalness: 0.75, vertexColors: true }),
    steel: new THREE.MeshStandardMaterial({ color: '#8b8d90', roughness: 0.4, metalness: 0.8, vertexColors: true }),
    white: new THREE.MeshStandardMaterial({ color: '#e9eae8', roughness: 0.4, metalness: 0.1, vertexColors: true }),
    dark: new THREE.MeshStandardMaterial({ color: '#26282a', roughness: 0.6, metalness: 0.3, vertexColors: true, side: THREE.DoubleSide }),
    army: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, metalness: 0.15, vertexColors: true, side: THREE.DoubleSide }),
  };
  const kinds = new Map<string, THREE.Mesh[]>(), paints = rims, tire = rubber, big = isHeavy(vehicle) || vehicle === 'semi';
  const parts = ({ radius, width }: { radius: number; width: number }) => {
    const key = `${radius} ${width}`; let list = kinds.get(key);
    if (list) return list;
    if (big) list = truckRim(radius, width).map(({ kind, geometry }) => new THREE.Mesh(geometry, kind === 'tire' ? tire : paints[kind]));
    else list = Object.entries(LOOKS.sedan.wheel!).map(([kind, w]) => { // the sedan's rim, stretched to size
      const g = new THREE.BufferGeometry(), r = radius / 0.31, wide = width / 0.2;
      g.setAttribute('position', new THREE.Float32BufferAttribute(w.pos.map((v, i) => v / 1e4 * (i % 3 === 1 ? wide : r)), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(w.normal.map(v => v / 100), 3));
      g.setAttribute('color', shade(w.ao)); g.setIndex(w.idx);
      return new THREE.Mesh(g, paints[vehicle === 'rally' && kind === 'alloy' ? 'white' : kind]);
    });
    if (big) { // twin tires at the rear
      const twin = width > 0.45, one = twin ? width * 0.47 : width;
      for (const at of twin ? [-1, 1] : [0]) list.push(new THREE.Mesh(tireGeometry(radius, one, 0.285).translate(0, at * (width - one) / 2, 0), tire));
    } else list.unshift(new THREE.Mesh(tireGeometry(radius, width), tire));
    kinds.set(key, list);
    return list;
  };
  if (vehicle === 'tank') {
    const shapes = new Map<number, THREE.BufferGeometry>(), army = rims.army;
    return (k: number) => { const kind = Math.max(10, k & ~1), g = new THREE.Group(), geo = shapes.get(kind) ?? shapes.set(kind, tankWheel(k)).get(kind)!, m = new THREE.Mesh(geo, army); if (k % 2) m.rotation.x = Math.PI; m.receiveShadow = true; m.renderOrder = ORDER.wheels; g.add(m); return g; };
  }
  /** The chosen rim, stretched to the size of this wheel. */
  const other = ({ radius, width }: { radius: number; width: number }, shape: string, part: 'face' | 'edge') => {
    const key = `${shape} ${part} ${radius} ${width}`; let g = rimShapes.get(key);
    if (!g) {
      const { pos, idx } = rimOf(shape)[part]; rimShapes.set(key, g = new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v, i) => v * (i % 3 === 1 ? width / 0.2 : radius / 0.31)), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(pos.map((_, i) => { const y = pos[i - i % 3 + 1]; return Math.min(1, 0.45 + Math.max(0, y) * 6); }), 3)); g.setIndex(idx); g.computeVertexNormals();
    }
    return g;
  };
  /** The tire around a rim of another size, and the line on its side, a hair in front of it. */
  const fitted = ({ radius, width }: { radius: number; width: number }, size: number, line?: string) => {
    const key = `tire ${radius} ${width} ${size} ${line ?? ''}`; let g = rimShapes.get(key); if (g) return g; const rim = 0.212 * radius / 0.31 * size;
    if (!line) g = tireGeometry(radius, width, rim);
    else { const a = rim + 0.03, b = radius - 0.022, m = (a + b) / 2, w = line === 'broad' ? (b - a) * 0.36 : 0.0045, y = width / 2 * (1 - 0.01 * (m - a) / (b - a)) + 0.0025; g = new THREE.RingGeometry(m - w, m + w, 48).rotateX(-Math.PI / 2).translate(0, y, 0); }
    rimShapes.set(key, g); return g;
  };
  return (k: number, mine?: Rims, tires: Tires = { tall: 1, wide: 1 }) => {
    const g = new THREE.Group(), turned = new THREE.Group(), own = wheels[k], w = { name: own.name, radius: own.radius * tires.tall, width: own.width * tires.wide };
    // All of a wheel is drawn as tall as its tire and then sized: a taller tire leaves the rim as it was, and some rubber always stays around it.
    const chosen = mine?.size ?? 1, disc = Math.min(1, chosen) / tires.tall;
    if (w.name.endsWith('R')) turned.rotation.x = Math.PI;
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, rubbery: boolean, size = 1) => { const m = new THREE.Mesh(geometry, material); if (rubbery) m.userData.tire = [w.radius, geometry]; m.scale.set(size, 1, size); m.castShadow = material === tire; m.receiveShadow = true; m.renderOrder = ORDER.wheels; turned.add(m); }, size = big ? 1 : Math.min(chosen / tires.tall, (w.radius - 0.03) / (w.radius * 0.212 / 0.31));
    for (const p of parts(w)) {
      if (p.material === tire) { add(size === 1 ? p.geometry : fitted(w, size), tire, true); continue; }
      const alloy = !!mine && (p.material === paints.alloy || p.material === paints.white);
      if (!alloy) add(p.geometry, p.material as THREE.Material, false, !big && p.material === paints.steel ? disc : size); // the brake disc grows with nothing
      else if (big || mine!.shape === 'none') add(p.geometry, mine!.paint, false, size);
      else { add(other(w, mine!.shape, 'face'), mine!.paint, false, size); add(other(w, mine!.shape, 'edge'), mine!.edge ?? mine!.paint, false, size); }
    }
    if (mine && !big) { if (mine.shape === 'none' && mine.edge) add(other(w, 'none', 'edge'), mine.edge, false, size); if (mine.wall) add(fitted(w, size, mine.wall), mine.line, true); }
    g.add(turned);
    if (mine?.caliper && !big) { const m = new THREE.Mesh(caliper(own.radius, k < 2), mine.caliper); m.scale.setScalar(Math.min(1, chosen)); m.receiveShadow = true; m.renderOrder = ORDER.wheels; m.userData.flip = w.name.endsWith('R'); g.add(m); } // it stays where it is while the wheel turns, see placeWheels
    return g;
  };
}
/** A tire that mud or sand sticks to: `soil` up to 1 for mud, down to -1 for sand. */
function soiledTire(): THREE.MeshStandardMaterial {
  const m = rubber!.clone(), soil = { value: 0 }; m.userData.soil = soil; m.customProgramCacheKey = () => 'soiled tire';
  m.onBeforeCompile = s => {
    s.uniforms.soil = soil; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRubber;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRubber = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float soil; varying vec3 vRubber;').replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec3 at = vRubber * 31.0; float lump = 0.5 + 0.25 * sin(at.x + 2.0 * sin(at.z * 0.7)) * sin(at.z * 1.3 + at.y) + 0.25 * sin(at.y * 1.9 + 1.7 * sin(at.x * 1.6)) * sin(at.z * 2.3 + at.x * 1.1);
      float much = abs(soil), cover = clamp((much * 1.35 - lump * 0.9) * 3.0 + 0.4 * much, 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, soil > 0.0 ? mix(vec3(0.075, 0.043, 0.025), vec3(0.15, 0.09, 0.052), lump) : vec3(0.42, 0.28, 0.16), cover * (soil > 0.0 ? 0.96 : 0.6)); roughnessFactor = mix(roughnessFactor, soil > 0.0 ? 0.55 : 1.0, cover);`);
  }; return m;
}
const AXLE = new THREE.Vector3(0, 1, 0), FLIP = new THREE.Quaternion(1, 0, 0, 0);
/** Lays a picture over a plate, to be read from outside. */
function flatPlate(rest: Float32Array) {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (let i = 0; i < rest.length; i += 3) { a = Math.min(a, rest[i + 1]); b = Math.max(b, rest[i + 1]); c = Math.min(c, rest[i + 2]); d = Math.max(d, rest[i + 2]); }
  const uv = new Float32Array(rest.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { const u = (rest[i * 3 + 1] - a) / (b - a); uv[i * 2] = rest[i * 3] < 0 ? 1 - u : u; uv[i * 2 + 1] = (rest[i * 3 + 2] - c) / Math.max(0.01, d - c); } return uv;
}
/** Soft shadow per point, 0-100, as a grey colour. */
const shade = (ao: number[]) => new THREE.Float32BufferAttribute(ao.flatMap(v => { const c = (v / 100) ** 1.4; return [c, c, c]; }), 3);

/** The rigid things in the cabin: the steering wheel and the needles of speed and revs. They follow three points each of the skin (cabin.ts). */
interface Inside { cabin: Cabin; anchor: number; hand: THREE.Mesh; needles: THREE.Mesh[]; arrows: THREE.Mesh[]; spot?: [number, number]; turn: number; at: number }
export const SEATS = ['chase', 'seat', 'hood', 'free'] as const;
export type Place = typeof SEATS[number];

/** Everything drawn for one car. */
interface CarView {
  shape: BodyMesh[]; holes?: Holed['holes']; moved?: boolean; // for its holes
  model: Model; frame: [number, number]; beams: [number, number][];
  skin: Skin; body: THREE.Group; meshes: THREE.Mesh[]; paint: THREE.Material;
  bar?: CrashBar;
  legs?: Legs; // the suspension, where one can see it
  bay?: { block: Block; motor?: EngineInCar; old: number[]; lid?: { part: string; x: number; way: number; z: number; node: number; rest: number[] } }; // of the player's car: the engine from the workshop, which pieces of the body it replaces, and what covers it
  inside?: Inside; // only the cars that one drives or crashes have an interior
  wheels: { group: THREE.Group; right: number; left: number; top: number; bottom: number }[];
  beamGeo: THREE.BufferGeometry; beamLines: THREE.LineSegments;
  use?: string;   // which traffic car it shows
  mixed?: Float32Array; // work space: its points between two states of the physics
  tracks?: Tracks; // of a tank
  still: boolean; fresh: boolean; unseen: number; drawn: boolean; // drawn since it fell asleep, so there is nothing to redo
}

// Wrinkles finer than the points of the body: zigzag waves laid over the undamaged car, bent by slower waves so that they never line up. They only change
// the shading, so they cost the physics nothing and cannot poke through anything. Each size fades out where it would be smaller than the picture's dots.
const WRINKLES = `
float zigzag(float v) { return abs(fract(v) * 2.0 - 1.0); }
float wrinkled(vec3 p, float dot1) { // height in metres; dot1: what a dot of the picture covers on the car, metres
  vec3 q = p + 0.045 * sin(p.yzx * 9.0 + 1.3) + 0.006 * sin(p.zxy * 41.0);
  float big = min(zigzag(dot(q, vec3(4.6, 1.6, 2.4))), zigzag(dot(q, vec3(-2.2, 4.1, 3.4)) + 0.3)); // broad faces that meet in sharp lines
  float mid = min(zigzag(dot(q, vec3(8.5, -6.0, 6.5))), zigzag(dot(q, vec3(5.0, 8.5, -7.0)) + 0.6));
  float small = zigzag(dot(q, vec3(-15.0, 12.0, 16.0)));
  return 0.028 * big * (1.0 - smoothstep(0.04, 0.08, dot1)) + 0.008 * mid * (1.0 - smoothstep(0.02, 0.04, dot1)) + 0.0008 * small * (1.0 - smoothstep(0.01, 0.02, dot1));
}`;

/** Paint that wrinkles where the metal is bent, and chips off where it is folded. For both the full and the simple material. */
function chipped(this: unknown, s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) {
  const wears = (this as THREE.Material | undefined)?.userData; s.uniforms.char1 = wears ? (wears.char ??= { value: 0 }) : { value: 0 }; // how far a fire has burnt it, 0 to 1: each car's own
  const full = s.fragmentShader.includes('#include <roughnessmap_fragment>');
  const swap = (what: string, by: string) => { if (!s.fragmentShader.includes(what)) throw new Error(`three.js changed: ${what}`); s.fragmentShader = s.fragmentShader.replace(what, by); };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float crush; varying float vCrush; varying vec3 vTint; varying vec3 vRest;\n#ifdef USE_INSTANCING\nattribute vec3 tint;\n#else\nattribute vec3 rest;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrush = crush; vTint = vec3(1.0);\n#ifdef USE_INSTANCING\nvTint = tint; vRest = position;\n#else\nvRest = rest;\n#endif');
  swap('#include <common>', '#include <common>\nvarying float vCrush; varying vec3 vTint; varying vec3 vRest; uniform float char1;' + WRINKLES);
  // Folded metal loses its paint along the scratches: first a light primer edge, then bare steel.
  swap('#include <map_fragment>', `diffuseColor.rgb *= vTint; vec4 look = texture2D(map, vMapUv);
    diffuseColor.rgb = look.rgb * mix(vec3(1.0), diffuseColor.rgb, smoothstep(0.65, 0.95, look.a)); // handles and lamps keep their own colour
    float folded = clamp((vCrush - 0.1) / 0.6, 0.0, 1.0), bent = smoothstep(0.004, 0.16, vCrush), crest = 0.0; vec2 slope = vec2(0.0); vec3 stepX = dFdx(vRest), stepY = dFdy(vRest);
    if (bent > 0.0) { // measured for every dot, or the creases would show blocks of 2 x 2
      float dot1 = length(abs(stepX) + abs(stepY)), h = wrinkled(vRest, dot1);
      slope = bent * vec2(wrinkled(vRest + stepX, dot1) - h, wrinkled(vRest + stepY, dot1) - h); crest = bent * h / 0.03;
    }
    diffuseColor.rgb *= 1.0 - 0.5 * bent * (1.0 - smoothstep(0.0, 0.3, crest / max(bent, 0.01))); // less light reaches the valleys
    float scratch = texture2D(aoMap, vAoMapUv).b, worn = clamp(folded * 1.3 + 0.3 * bent * smoothstep(0.7, 0.9, crest), 0.0, 0.8); // paint cracks along the crests first
    float primer = smoothstep(1.0 - worn, 1.05 - worn, scratch), bare = smoothstep(1.05 - worn, 1.12 - worn, scratch);
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.34, 0.33, 0.31), primer * 0.85), vec3(0.42, 0.43, 0.45), bare);
    // Burnt paint: it blisters and blackens in patches that grow together, and leaves grey ash and rust.
    float scorched = 0.0; if (char1 > 0.0) { vec3 q = vRest * 3.1; float patchy = 0.5 + 0.22 * sin(q.x * 1.3 + 2.0 * sin(q.y + q.z)) + 0.16 * sin(q.z * 3.7 + q.x * 2.1 + 1.0) + 0.24 * (scratch - 0.5);
      scorched = smoothstep(patchy - 0.12, patchy + 0.12, char1 * 1.35 - 0.12); vec3 ash = mix(vec3(0.016, 0.015, 0.014), mix(vec3(0.17, 0.16, 0.15), vec3(0.16, 0.075, 0.035), smoothstep(0.4, 0.75, scratch)), smoothstep(0.45, 0.95, patchy + scratch * 0.3) * 0.75 * char1);
      diffuseColor.rgb = mix(diffuseColor.rgb, ash, scorched); }`);
  if (full) swap('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.5, max(primer, bare)), 1.0, scorched);');
  if (full) swap('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.75, bare) * (1.0 - scorched);');
  // Crumpled metal has flat facets between sharp folds; smooth shading there looks like cloth.
  swap('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
    normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), min(folded * 3.0, 0.85)));
    vec3 alongX = dFdx(-vViewPosition), alongY = dFdy(-vViewPosition), r1 = cross(alongY, normal), r2 = cross(normal, alongX); // tilt it as the wrinkles run
    float area = dot(alongX, r1) * faceDirection;
    if (bent > 0.0) normal = normalize(abs(area) * normal - sign(area) * (slope.x * r1 + slope.y * r2));
    ${full ? 'nonPerturbedNormal = normal;' : ''}
    #ifdef USE_NORMALMAP_TANGENTSPACE
      tbn[2] = normal;
    #endif`);
}

/** The same with the markings of a police car: on all cars that wear this paint, or in a crowd on those with a tint below 0. */
function policed(this: unknown, s: Parameters<typeof chipped>[0]) {
  chipped.call(this, s); s.uniforms.livery = { value: livery() };
  s.vertexShader = s.vertexShader.replace('varying float vCrush;', 'varying float vCrush; varying float vCop;')
    .replace('vTint = vec3(1.0);', 'vTint = vec3(1.0); vCop = 1.0;').replace('vTint = tint;', 'vCop = tint.r < 0.0 ? 1.0 : 0.0; vTint = tint.r < 0.0 ? vec3(0.81, 0.83, 0.84) : tint;');
  s.fragmentShader = s.fragmentShader.replace('varying float vCrush;', 'varying float vCrush; varying float vCop; uniform sampler2D livery;')
    .replace('vec4 look = texture2D', `if (vCop > 0.5 && abs(vRest.y) > 0.62) { vec2 at = vec2((vRest.x + 2.3) / 4.6, (vRest.z - 0.3) / 0.65); if (vRest.y > 0.0) at.x = 1.0 - at.x; vec4 mark = texture2D(livery, at); if (at.y > 0.0 && at.y < 1.0) diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb, mark.a); }
    vec4 look = texture2D`);
}

/** What the player chose for the paint. `kind`: 1 two stripes over the top, 2 one at the side, 3 along the doors, 4 the roof; `at`: height of those last two. */
const stripes = { kind: { value: 0 }, color: { value: new THREE.Color() }, at: { value: 0 }, flip: { value: 0 }, plate: { value: new THREE.Vector4() }, number: { value: undefined as THREE.Texture | undefined } };
/** The rest of what the player's paint can wear: another color above the windows, sponsors along the sides (`decals`: where, and how long and high), and rust. */
const wear = { roof: { value: new THREE.Vector4() }, decals: { value: new THREE.Vector4() }, map: { value: undefined as THREE.Texture | undefined }, rust: { value: 0 } };
/** The colors of single panels, for the parts they are on. */
const panelOf = (s: Style, part: string) => (part === 'hood' ? s.hoodColor : part === 'trunk' ? s.trunkColor : /^door/.test(part) ? s.doorColor : /Bumper$/.test(part) ? s.bumperColor : undefined);
/** Whether the paint needs more than one color. */
const fancy = (s?: Style) => !!s && !!(s.stripes || s.number || s.decals || s.roofColor || s.finish === 'pearl' || s.finish === 'candy' || s.finish === 'rust' || PANELS.some(k => s[k]));
/** Where seats and dashboards are on the picture of all interiors, and how bright they are there, in light. */
const FABRICS: Record<string, [number, number, number]> = { sedan: [95, 100, 108], sports: [86, 38, 40], buggy: [86, 38, 40], proto: [86, 38, 40], rally: [86, 38, 40], hatch: [67, 79, 84], muscle: [58, 50, 46], van: [67, 79, 84], towtruck: [60, 70, 85], suv: [137, 102, 70], pickup: [137, 102, 70], limo: [137, 102, 70], truck: [60, 70, 85], bus: [60, 70, 85], firetruck: [60, 70, 85] }, PLAINS: typeof FABRICS = { sedan: [70, 73, 81], sports: [42, 42, 44], buggy: [42, 42, 44], proto: [42, 42, 44], rally: [42, 42, 44], hatch: [49, 53, 56], suv: [123, 89, 60], pickup: [123, 89, 60], limo: [123, 89, 60], truck: [44, 50, 63], bus: [44, 50, 63], firetruck: [44, 50, 63] };
/** What to multiply the interior's picture with, per point, so that the chosen parts show the chosen colors. */
function refit(id: string, s: Style, uv: number[], shade: number[]) {
  const light = (v: number) => new THREE.Color().setRGB(v / 255, 0, 0, THREE.SRGBColorSpace).r, by = (c: string | undefined, own: [number, number, number]) => { if (!c) return; const t = new THREE.Color(c); return [t.r, t.g, t.b].map((v, i) => Math.min(9, (v * 0.8 + 0.006) / light(own[i]))); };
  const rooms: [string, number[] | undefined][] = [['seat ' + id, by(s.seatColor, FABRICS[id] ?? FABRICS.sedan)], ['plain ' + id, by(s.seatColor, PLAINS[id] ?? PLAINS.sedan)], ['dash', by(s.dashColor, [48, 51, 55])], ['door', by(s.dashColor, [59, 62, 66])], ...(id === 'rally' ? [['metal', by(s.cageColor, [162, 166, 169])] as [string, number[] | undefined]] : [])];
  return shade.flatMap((v, i) => { const x = uv[i * 2] * SHEET_SIZE[0], y = (1 - uv[i * 2 + 1]) * SHEET_SIZE[1]; for (const [name, k] of rooms) if (k) { const [X, Y, W, H] = SHEET[name]; if (x > X && x < X + W && y > Y && y < Y + H) return k.map(q => q * v); } return [v, v, v]; });
}
const LAMPS: Record<string, [string, string, number, boolean?]> = { yellow: ['#ffdc55', '#ffc21f', 0.55], blue: ['#cfe4ff', '#8fc0ff', 0.7], smoked: ['#43464b', '#ffffff', 0.03], covered: ['#dedac9', '#000000', 0, true] }, TAILS: typeof LAMPS = { smoked: ['#5c5253', '#ffffff', 0.05], bright: ['#ffffff', '#ffffff', 1.3] };
function striped(this: unknown, s: Parameters<typeof policed>[0]) {
  chipped.call(this, s); s.uniforms.stripeKind = stripes.kind; s.uniforms.stripeColor = stripes.color; s.uniforms.stripeAt = stripes.at; s.uniforms.paintFlip = stripes.flip; s.uniforms.plateAt = stripes.plate; s.uniforms.numberMap = stripes.number; s.uniforms.roofTint = wear.roof; s.uniforms.decalAt = wear.decals; s.uniforms.decalMap = wear.map; s.uniforms.rust = wear.rust;
  s.vertexShader = s.vertexShader.replace('varying float vCrush;', 'varying float vCrush; attribute vec3 panel; varying vec3 vPanel;').replace('vCrush = crush;', 'vCrush = crush; vPanel = panel;');
  s.fragmentShader = s.fragmentShader.replace('varying float vCrush;', 'varying float vCrush; varying vec3 vPanel; uniform vec4 roofTint, decalAt; uniform sampler2D decalMap; uniform float rust; uniform float stripeKind, stripeAt, paintFlip; uniform vec3 stripeColor; uniform vec4 plateAt; uniform sampler2D numberMap;').replace('#include <emissivemap_fragment>', `if (paintFlip > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, stripeColor, (1.0 - max(primer, bare)) * smoothstep(0.65, 0.95, look.a) * smoothstep(0.12, 0.75, 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)))));
    #include <emissivemap_fragment>`)
    .replace('vec4 look = texture2D', `float across = abs(vRest.y), stripe = 0.0, soft = 0.004;
    if (roofTint.a > 0.0 && vRest.z > roofTint.a) diffuseColor.rgb = roofTint.rgb; if (vPanel.r + vPanel.g + vPanel.b > 0.0) diffuseColor.rgb = vPanel - 0.001;
    if (stripeKind == 1.0) stripe = 1.0 - smoothstep(0.085 - soft, 0.085 + soft, abs(across - 0.15));
    else if (stripeKind == 2.0) stripe = 1.0 - smoothstep(0.1 - soft, 0.1 + soft, abs(vRest.y - 0.3));
    else if (stripeKind == 3.0) stripe = step(0.6, across) * max(1.0 - smoothstep(0.045 - soft, 0.045 + soft, abs(vRest.z - stripeAt)), 1.0 - smoothstep(0.01 - soft, 0.01 + soft, abs(vRest.z - stripeAt - 0.075)));
    else if (stripeKind == 4.0) stripe = smoothstep(stripeAt - soft, stripeAt + soft, vRest.z);
    else if (stripeKind == 5.0) stripe = 1.0 - smoothstep(stripeAt - soft, stripeAt + soft, vRest.z);
    else if (stripeKind == 6.0) stripe = 1.0 - smoothstep(-1.7, 0.9, vRest.x);
    else if (stripeKind == 7.0) { float s = vRest.x + (vRest.z - stripeAt) * 1.3; stripe = max(1.0 - smoothstep(-0.5 - soft, -0.5 + soft, s), max(1.0 - smoothstep(0.05 - soft, 0.05 + soft, abs(s + 0.32)), 1.0 - smoothstep(0.022 - soft, 0.022 + soft, abs(s + 0.14)))); }
    else if (stripeKind == 8.0) { vec2 q = vec2(vRest.x, vRest.z - stripeAt) / 0.085; float tail = clamp((vRest.x + 1.9) / 2.6, 0.0, 1.0); stripe = step(0.6, across) * step(abs(q.y - 0.5), 1.5) * step(0.5, fract((floor(q.x) + floor(q.y)) * 0.5)) * step(tail, 0.999); }
    else if (stripeKind == 9.0) { vec3 q = vRest + 0.3 * sin(vRest.yzx * 3.1 + 0.8) + 0.12 * sin(vRest.zxy * 8.0); float n = sin(q.x * 2.4 + 0.7) + sin(q.y * 3.0 + q.z * 2.6) + 0.6 * sin(q.x * 4.1 - q.y * 2.7 + 2.0), e = 0.03 + fwidth(n); stripe = smoothstep(0.25 - e, 0.25 + e, n); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.7 - e, 0.7 + e, -n); }
    else if (stripeKind == 10.0) stripe = smoothstep(-soft, soft, vRest.y);
    else if (stripeKind == 11.0) stripe = 1.0 - smoothstep(0.022 - soft, 0.022 + soft, min(across, abs(across - 0.11)));
    else if (stripeKind == 12.0) stripe = 1.0 - smoothstep(-soft, soft, vRest.z - stripeAt - 0.1 - 0.07 * sin(vRest.x * 4.2) - 0.03 * sin(vRest.x * 9.0 + 1.0));
    else if (stripeKind == 13.0) { vec3 q = floor(vRest / 0.085); float n = fract(sin(dot(floor(q / 2.0), vec3(12.7, 78.2, 37.7))) * 4375.5) * 0.65 + fract(sin(dot(q, vec3(41.3, 28.9, 63.1))) * 2375.5) * 0.35; stripe = step(0.58, n); diffuseColor.rgb *= 1.0 - 0.45 * step(n, 0.33); }
    diffuseColor.rgb = mix(diffuseColor.rgb, stripeColor, stripe);
    if (rust > 0.0) { vec3 q = vRest * 5.0 + 0.6 * sin(vRest.yzx * 11.0); float n = sin(q.x * 1.3 + 0.4) * sin(q.y * 1.7 + 1.1) + 0.6 * sin(q.z * 2.9 + q.x * 0.8) + 0.35 * sin(q.x * 6.1 + q.y * 5.3) * sin(q.z * 7.7) - 0.5 * (vRest.z - 0.6), r = smoothstep(0.15, 0.55, n); diffuseColor.rgb = mix(diffuseColor.rgb * 0.8 + 0.02, mix(vec3(0.21, 0.075, 0.028), vec3(0.09, 0.034, 0.018), smoothstep(0.6, 1.1, n + 0.15 * sin(q.x * 13.0) * sin(q.z * 17.0))), r); }
    if (decalAt.z > 0.0 && across > 0.6) { vec2 at = (vRest.xz - decalAt.xy) / decalAt.zw; if (vRest.y < 0.0) at.x = at.x; else at.x = 1.0 - at.x; if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) { vec4 mark = texture2D(decalMap, at); diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb, mark.a); } }
    if (plateAt.z > 0.0 && across > 0.6) { vec2 at = (vRest.xz - plateAt.xy) / plateAt.z + 0.5; if (vRest.y > 0.0) at.x = 1.0 - at.x; if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) { vec4 mark = texture2D(numberMap, at); diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb, mark.a); } }
    vec4 look = texture2D`);
}
/** A tank's paint: three colours in large patches, dust below, and the colour the car has in this test only as a band around the turret and a ring on the gun. */
function camouflaged(this: unknown, s: Parameters<typeof chipped>[0]) {
  chipped.call(this, s);
  s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb = look.rgb * mix(vec3(1.0), diffuseColor.rgb, smoothstep(0.65, 0.95, look.a));', `
    vec3 q = vRest + 0.35 * sin(vRest.yzx * 2.7 + 0.8) + 0.13 * sin(vRest.zxy * 7.3), own = diffuseColor.rgb;
    float one = sin(q.x * 1.35 + 0.7) + sin(q.y * 2.1 + q.z * 1.4) + 0.6 * sin(q.x * 2.3 - q.y * 1.7 + 2.0), two = sin(q.x * 1.7 - 2.1) + sin(q.y * 1.6 - q.z * 2.2 + 1.0) + 0.6 * sin(q.x * 2.9 + q.y * 2.4), edge = 0.02 + fwidth(one);
    vec3 cover = mix(vec3(0.125, 0.15, 0.062), vec3(0.135, 0.078, 0.04), smoothstep(0.55 - edge, 0.55 + edge, one));
    cover = mix(cover, vec3(0.026, 0.029, 0.024), smoothstep(1.05 - edge, 1.05 + edge, two));
    cover = mix(cover, vec3(0.27, 0.215, 0.14), (1.0 - smoothstep(0.55, 1.35, vRest.z + 0.25 * look.g * sin(q.x * 3.1))) * 0.55 + 0.05);
    float band = max(step(abs(vRest.x + 1.42), 0.1) * step(1.6, vRest.z) * step(abs(vRest.z - 1.92), 0.7), step(abs(vRest.x - 4.32), 0.09) * step(1.7, vRest.z));
    diffuseColor.rgb = look.rgb * mix(cover, own, band * step(-2.0, vRest.x));`).replace('metalnessFactor = mix(metalnessFactor, 0.75, bare);', 'metalnessFactor = 0.75 * bare; roughnessFactor = mix(0.93, 0.5, max(primer, bare));'); // dull paint
}

/** The same surface without reflections and fine relief: several times cheaper to draw. */
function simple(m: THREE.MeshStandardMaterial): THREE.Material {
  const shiny = m.metalness > 0.7 ? 1.5 : 1; // bare metal lives off its reflections: make up for some of that
  const s = new THREE.MeshLambertMaterial({
    color: m.color.clone().multiplyScalar(shiny), map: m.map, aoMap: m.aoMap, vertexColors: m.vertexColors, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
    side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite,
  });
  s.userData.char = (m.userData.char ??= { value: 0 });
  if (m.onBeforeCompile === chipped || m.onBeforeCompile === policed || m.onBeforeCompile === camouflaged || m.onBeforeCompile === striped) s.onBeforeCompile = m.onBeforeCompile;
  return s;
}

/** Whether the browser draws without a graphics card. Asked before the real view exists, because smooth edges can only be chosen at its start. */
function withoutCard() {
  const gl = document.createElement('canvas').getContext('webgl2'), found = !!gl && SOFTWARE.test(cardName(gl));
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return found;
}
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
function cardName(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Name of the paint of the car at this place in the list. */
const PAINT = (i: number) => (i ? `paint${i + 1}` : 'paint'), PAINTS_AT = 17; // from there on: for what only stands there, see `setStage`

export type Quality = 'auto' | 'full' | 'simple';

/** The pictures of a car's outside. `aoMap`: soft shadow, roughness, scratches. */
const outsides = new Map<string, Kit['maps']>();
function outsideOf(vehicle: string) {
  let o = outsides.get(vehicle); const l = LOOKS[vehicle];
  if (!o) outsides.set(vehicle, o = { map: picture(l.color, true, l.repeat), aoMap: picture(l.surface, false, l.repeat), normalMap: picture(l.normal, false, l.repeat) });
  return o;
}

/** Body materials by kind. The outside shares one set of pictures; fabrics and plastics repeat a small one. */
function makeMaterials() {
  const all = baseMaterials(), out = { ...all };
  for (const k in all) if (!k.startsWith('paint') && k !== 'cracked') { out[k + 'T'] = all[k].clone(); } // traffic is drawn in another way, so it has its own
  for (const k of ['paintT', ...Array.from({ length: MOST_SLOTS }, (_, i) => 'slot' + i), ...COATS.map((_, i) => 'rival' + i)]) { const m = out[k] = all.paint.clone(); m.color.set('#ffffff'); m.onBeforeCompile = k === 'paintT' ? policed : chipped; }
  const cop = out.police = all.paint.clone(); cop.color.set('#e9ebec'); cop.onBeforeCompile = policed;
  return out;
}
/** Carbon fibre: strands that go over two and under two. */
function weaving() {
  const c = document.createElement('canvas'), n = 8, d = 8; c.width = c.height = n * d; const g = c.getContext('2d')!;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const over = (i + j) % 4 < 2, x = i * d, y = j * d, f = over ? g.createLinearGradient(x, y, x + d, y) : g.createLinearGradient(x, y, x, y + d), [a, b] = over ? ['#23262a', '#3b4046'] : ['#101214', '#1d2023']; f.addColorStop(0, a); f.addColorStop(0.5, b); f.addColorStop(1, a); g.fillStyle = f; g.fillRect(x, y, d, d); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
function baseMaterials() {
  const cloth = picture(clothColor, true, true), weave = picture(clothNormal, false, true), grain = picture(grainNormal, false, true);
  const std = (color: string, roughness: number, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide, ...more });
  const outside = outsideOf('sedan'), color = outside.map, inside = { normalMap: grain, vertexColors: true };
  const paint = (color: string) => {
    const m = new THREE.MeshStandardMaterial({ ...outside, color, roughness: 0.6, roughnessMap: outside.aoMap, metalness: 0.3, side: THREE.DoubleSide }); // one glossy layer: a separate clear coat costs a third more to draw
    m.onBeforeCompile = chipped;
    return m;
  };
  return {
    ...Object.fromEntries([...COLORS, ...COLORS, ...COLORS].map(([, c], i) => [PAINT(i), paint(c)])) /* once more for their trailers */, // the player's car is red, the other one blue
    seam: new THREE.MeshBasicMaterial({ color: '#040505', side: THREE.DoubleSide }) as THREE.Material as THREE.MeshStandardMaterial, trim: std('#ffffff', 0.62, outside), plate: std('#ffffff', 0.4, outside),
    lamp: new THREE.MeshStandardMaterial({ map: color, roughness: 0.12, emissive: '#ffffff', emissiveMap: color, emissiveIntensity: 0.25, side: THREE.DoubleSide }),
    tail: new THREE.MeshStandardMaterial({ map: color, roughness: 0.12, emissive: '#ffffff', emissiveMap: color, emissiveIntensity: 0.3, side: THREE.DoubleSide }),
    metal: std('#9a9ea3', 0.5, { ...inside, metalness: 0.6 }), plastic: std('#1b1c1e', 0.65, inside), liner: std('#141516', 0.95, inside),
    interior: std('#ffffff', 0.95, { map: cloth, normalMap: weave, vertexColors: true }),
    cabin: std('#ffffff', 0.72, { map: picture(cabinColor, true), normalMap: picture(cabinNormal), vertexColors: true }), lining: std('#fffaf2', 0.95, { ...inside, normalScale: new THREE.Vector2(0.3, 0.3) }),
    glow: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2.2, roughness: 0.5, side: THREE.DoubleSide, vertexColors: true }),
    light: new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.15, emissive: '#fff6df', emissiveIntensity: 0.35, side: THREE.DoubleSide, vertexColors: true }),
    glassMine: new THREE.MeshStandardMaterial({ color: '#16232a', roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }), rimMine: new THREE.MeshStandardMaterial({ color: '#c3c7cb', roughness: 0.3, metalness: 0.75, vertexColors: true, side: THREE.DoubleSide }), rimMine2: new THREE.MeshStandardMaterial({ color: '#c3c7cb', roughness: 0.3, metalness: 0.75, vertexColors: true, side: THREE.DoubleSide }), caliperMine: new THREE.MeshStandardMaterial({ color: '#c8160f', roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }), cageMine: std('#ffffff', 0.4, { ...inside, metalness: 0.2 }),
    rimEdge: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0.7, side: THREE.DoubleSide }), tireLine: std('#e6e5df', 0.8), accent: new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide, vertexColors: true }),
    carbon: new THREE.MeshStandardMaterial({ map: weaving(), roughness: 0.28, metalness: 0.35, side: THREE.DoubleSide, vertexColors: true }),
    beacon: new THREE.MeshStandardMaterial({ color: '#1d3fae', roughness: 0.15, emissive: '#2a66ff', emissiveIntensity: 0.25, side: THREE.DoubleSide, vertexColors: true }), // blue lamps
    arrowOff: new THREE.MeshBasicMaterial({ color: '#15301d' }) as THREE.Material as THREE.MeshStandardMaterial, arrowOn: new THREE.MeshBasicMaterial({ color: '#35ff74' }) as THREE.Material as THREE.MeshStandardMaterial,
    legs: new THREE.MeshStandardMaterial({ color: '#4a4f55', roughness: 0.55, metalness: 0.55 }), coils: new THREE.MeshStandardMaterial({ color: '#e0a91c', roughness: 0.45, metalness: 0.2 }),
    needle: new THREE.MeshBasicMaterial({ color: '#ff4a2e' }) as THREE.Material as THREE.MeshStandardMaterial,
    // The same glass for whoever looks out of the car: hardly tinted, or driving would be like wearing sunglasses.
    clear: new THREE.MeshStandardMaterial({ color: '#16232a', roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    clearCracked: new THREE.MeshStandardMaterial({ map: cracks(), roughness: 0.4, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
    glass: new THREE.MeshStandardMaterial({ color: '#16232a', roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    cracked: new THREE.MeshStandardMaterial({ map: cracks(), roughness: 0.4, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  } as Record<string, THREE.MeshStandardMaterial>;
}

/** Spider-web crack picture, the same every time. */
function cracks() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(40,56,62,.62)'; g.fillRect(0, 0, 512, 512);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [x, y] of [[150, 190], [370, 330]]) {
    const spokes = Array.from({ length: 15 }, (_, i) => (i + rnd() * 0.7) / 15 * Math.PI * 2);
    g.strokeStyle = 'rgba(235,244,246,.85)'; g.lineWidth = 1.6;
    for (const a of spokes) { g.beginPath(); g.moveTo(x, y); for (let d = 30; d < 330; d += 30) g.lineTo(x + d * Math.cos(a + (rnd() - 0.5) * 0.12), y + d * Math.sin(a + (rnd() - 0.5) * 0.12)); g.stroke(); }
    for (const d of [16, 38, 70, 115, 170]) { g.beginPath(); spokes.forEach((a, i) => { const q = d * (0.85 + rnd() * 0.3); g[i ? 'lineTo' : 'moveTo'](x + q * Math.cos(a), y + q * Math.sin(a)); }); g.closePath(); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** What changes in the city by itself, as in a Snapshot. */
export interface CityState { rail?: RailState; time?: number; empty?: number[] }
export class Scene {
  private arrows = new ForceView(); private blows = new ImpactView();
  private surface: [number, number] = [0, 0];
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private world = new THREE.Group(); // z-up physics space inside three's y-up space
  private camera = new THREE.PerspectiveCamera(38, 1, 0.2, 800);
  private controls: OrbitControls;
  private obstacles = new THREE.Group();
  private labMarks = new THREE.Group();
  private driveMarks = new THREE.Group(); strip?: StripView; /** The one in the motor park of the region. */ quarter?: StripView; // the drag strip, once it has been needed
  private laneMarks = new THREE.Group();
  private rough?: OffroadView; private yard?: YardView; private lifted = 0;
  private cars: CarView[] = [];
  private count = 1;          // cars in this preset
  private view: View = 'body';
  private styled?: View;      // view the materials are set up for
  private warm = 2;           // rounds of getting everything ready still to do
  private materials = makeMaterials();
  readonly noCard: boolean;
  private quality: Quality = 'auto';
  private plain = false;      // simple materials, no shadows
  private twins = new Map<THREE.Material, THREE.Material>(); // full to simple and back
  private slow = 0;           // seconds in a row below the screen's own pace
  private fastest = 100;      // shortest time between two pictures: what the screen can do, ms
  private previous = 0;
  private grid: THREE.InstancedMesh;
  private kits = new Map<string, Kit>();
  private wheels = new Map<string, THREE.Group[]>(); // by car and kind; they outlive a change of structure
  private frames = 0;
  private counted = performance.now();
  private last?: Float32Array;
  private solids = { // what obstacles are made of
    concrete: new THREE.MeshStandardMaterial({ color: '#8c8982', roughness: 0.9 }), ramp: new THREE.MeshStandardMaterial({ color: '#e0a800', roughness: 0.8 }),
    stripes: new THREE.MeshStandardMaterial({ map: chevrons(), roughness: 0.75 }),
  };
  private stuffs: Record<Stuff, THREE.MeshStandardMaterial> = {
    brick: new THREE.MeshStandardMaterial({ roughness: 0.95 }), wood: new THREE.MeshStandardMaterial({ roughness: 0.85 }), steel: new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.5 }),
    plastic: new THREE.MeshStandardMaterial({ roughness: 0.6 }), lamp: new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: '#5a4a20' }),
  };
  private pieces: { mesh: THREE.InstancedMesh; at: number; def: PieceDef }[] = []; // of breakable obstacles
  private models: Model[] = [];
  private center = false;     // in the crash test center
  private focus = 0;          // the car the camera and the readouts are about
  private jump = false;       // another car since the last picture
  private aim: [number, number] = [0, 0];
  private seen: [number, number] = [0, 0]; // where that picture has moved on to, after the cars that were hit
  private hits: number[] = [];
  private panned = 0; // ms, when it last moved on
  private eye: Preset['camera'] = [-1, -7, 3];
  private sun: THREE.DirectionalLight;
  private preset?: Preset;
  private driving = false;
  private land?: Land;
  /** What only some maps have, by map: the region has all of it. */
  private views: { city?: CityView; parked?: ParkedView; rough?: OffroadView; roadside?: RoadsideView; at: { dx: number; dy: number } }[] = [];
  private get extras() { return this.land ? this.views[this.land.map] : undefined; }
  private nature?: Nature; private natures: (Nature | undefined)[] = []; private lands: (Land | undefined)[] = []; // the park and the race track
  private crowd?: Crowd;      // traffic gliding along
  private real: CarView[] = []; // traffic cars that are real at the moment, one per slot
  private park = false;       // driving in the nature park
  private view1 = 1;          // how much farther away the camera has to be for this car than for the sedan
  private climb = 0;          // how steeply the car goes up, smoothed, for the chase camera
  private arena?: ArenaView;
  private lab!: { floor: THREE.Mesh; environment: THREE.Texture; fog: THREE.Fog; sky: THREE.Color };
  private trails = false;     // a crash test that wanders off: the camera moves along
  private spread = 1;         // how much farther back it stands because the cars have moved apart
  private snap = false;       // jump to the chase position instead of gliding there
  private chase = false;      // camera trails the car
  private hood = false;       // camera rides on the hood
  private seat = false;       // camera sits where the driver does
  private wish: Place = 'chase'; // what the viewer picked, for the next start
  private head = { yaw: 0, pitch: 0, held: false, turn: new THREE.Quaternion(), fresh: true };
  private follow = false;     // camera moves with the car but the viewer picks the angle
  private carAt = new THREE.Vector3();
  private carDir = new THREE.Vector3(1, 0, 0);
  private going = new THREE.Vector3();  // the way the car moves, m/s: in a slide not the way it points
  private angle = 0;                    // the way the chase camera looks, rad
  private rise = 0;                     // how much the car points up, per metre ahead
  private back = 0;                     // extra distance of the chase camera
  private lastFrame = performance.now();
  private sinceLast = 0;
  private lookedFrom = new THREE.Vector3(1e9, 0, 0);

  constructor(canvas: HTMLCanvasElement, models: Model[], quality: Quality) {
    this.noCard = withoutCard();
    const plain = quality === 'simple' || (quality === 'auto' && this.noCard);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !plain, powerPreference: 'high-performance' }); // laptops: the faster of two graphics chips
    this.renderer.shadowMap.enabled = true;
    this.renderer.debug.checkShaderErrors = !!import.meta.env.DEV; // asking makes the page wait for the graphics card
    this.scene.background = new THREE.Color('#d9d6cf');
    this.scene.fog = new THREE.Fog('#d9d6cf', 120, 500);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // soft studio reflections in paint and glass
    this.scene.environmentIntensity = 0.38;
    this.world.rotation.x = -Math.PI / 2;
    this.scene.add(this.world); this.world.add(this.crew.group);
    this.world.add(this.obstacles, this.tireMarks.mesh, this.mudMarks.mesh, this.spray.points, this.spill.group, ...this.hoses.map(h => h.group), this.steam.points, this.gunfire.group, this.fires.group, this.water.group, this.work.group, this.way.group, this.queues.group, this.people.group, this.signals.group);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8f8a80', 0.9));
    const sun = new THREE.DirectionalLight('#fff6e6', 2.6);
    sun.position.set(-5, 11, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: -20, far: 50 });
    this.scene.add(sun, sun.target);
    this.sun = sun;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ color: '#b9b5ac' })); // fills most of the screen: keep it simple
    floor.receiveShadow = true; floor.renderOrder = ORDER.ground;
    this.world.add(this.cables.group, floor, this.arrows.group, this.blows.group);
    this.lab = { floor, environment: this.scene.environment, fog: this.scene.fog as THREE.Fog, sky: this.scene.background as THREE.Color };
    const marks = new THREE.MeshBasicMaterial({ color: '#f4f2ec', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }); // 1 m distance marks beside the lane
    const lines = new Map<THREE.Group, THREE.BufferGeometry[]>(); // drawn in one go per group
    const mark = (x: number, y: number, w: number, l: number, to: THREE.Group) => {
      (lines.get(to) ?? lines.set(to, []).get(to)!).push(new THREE.PlaneGeometry(w, l).translate(x, y, 0.004));
    };
    for (let x = -14; x <= 4; x++) for (const y of [-2.6, 2.6]) mark(x, y, 0.06, x % 5 ? 0.35 : 0.9, this.labMarks);
    // The driving area has a 10 m grid of crosses, so speed is visible anywhere.
    // Only the part around the camera exists, and moves along in steps of 10 m.
    const cross = new THREE.PlaneGeometry(0.9, 0.09), grid = this.grid = new THREE.InstancedMesh(cross, marks, 2 * 41 * 41), at = new THREE.Matrix4();
    let n = 0;
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) for (const turn of [0, Math.PI / 2])
      grid.setMatrixAt(n++, at.makeRotationZ(turn).setPosition(i * 10, j * 10 + 5, 0.004));
    grid.frustumCulled = false;
    grid.renderOrder = ORDER.marks; this.driveMarks.add(grid);
    for (let x = 0; x < 68; x += 4) for (const y of [-3, 3]) mark(x, y, 2, 0.12, this.laneMarks);
    for (const [to, list] of lines) { const m = new THREE.Mesh(mergeGeometries(list), marks); m.renderOrder = ORDER.marks; to.add(m); }
    this.world.add(this.labMarks, this.driveMarks, this.laneMarks);

    this.setCars(models);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, maxPolarAngle: 1.52, minDistance: 2.5, maxDistance: 80 });
    this.camera.aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
    this.controls.addEventListener('start', () => { if (this.chase || this.hood) { this.freeCamera(); } });
    this.setView('body');
    this.setQuality(quality);
  }

  /** What the cars are from now on. Those that change are undamaged again. */
  setCars(models: Model[]) {
    this.models = models;
    models.forEach((m, i) => { const c = this.cars[i]; if (c && (c.model.car !== m.car || c.model.style !== m.style || !!c.model.police !== !!m.police || (c.model.guard ?? 'stock') !== (m.guard ?? 'stock') || c.model.tires?.tall !== m.tires?.tall || c.model.tires?.wide !== m.tires?.wide || c.model.tires?.kit !== m.tires?.kit)) this.drop(i); });
    this.needCars(models.length); if (models[0] && this.preset && !this.preset.center) { const m = this.materials[PAINT(0)], c = models[0].police ? '#e9ebec' : models[0].style?.color ?? COLORS[0][1]; for (const q of [m, this.twins.get(m) as THREE.MeshStandardMaterial | undefined]) q?.color.set(c); }
    this.setView(this.view);
  }
  // --- Cars and trailers that only stand there, and the car on a trailer: pictures without physics of their own
  private stills: CarView[] = []; private rider?: { car: CarView; it: Rider; on: number; now: Float32Array }; private lying = ''; private planks = new THREE.Group();
  /** `use`: which of the spare paints. */
  private dummy(vehicle: string, color: string | undefined, use: number): CarView {
    const model: Model = { vehicle, car: carOf(vehicle, 'fine') }, kit = this.kit(model), swap = (m: THREE.Material) => (this.plain ? this.twin(m) : m), paint = this.materials[PAINT(use)] as THREE.MeshStandardMaterial;
    const wheels = model.car.wheels.map((_, k) => { const g = kit.makeWheel(k, undefined, undefined); g.traverse(o => { if (o instanceof THREE.Mesh) o.material = swap(o.material); }); this.world.add(g); return g; });
    this.repaint(paint, kit.maps); const own = this.plain ? this.twins.get(paint) as THREE.MeshStandardMaterial | undefined : undefined; for (const m of [paint, own]) m?.color.set(color ?? '#efefec'); const c = this.makeCar(model, paint, wheels); c.body.visible = true; c.beamLines.visible = false; this.warm = Math.max(this.warm, 1); return c;
  }
  private scrap(c: CarView) { this.world.remove(c.body, c.beamLines); for (const m of c.meshes) m.geometry.dispose(); c.legs?.dispose(); c.beamGeo.dispose(); (c.beamLines.material as THREE.Material).dispose(); for (const w of c.wheels) this.world.remove(w.group); }
  private lay(c: CarView, pos: Float32Array) { const n = c.model.car; this.draw(c, pos, new Float32Array(c.beams.length), n.wheels.map(() => 0)); for (const w of c.wheels) w.group.visible = true; }
  /** `rider`: on the trailer that is number `on` in the list of cars. */
  setStage(stills: Still[], rider?: Rider, on = 1, ramps: Slope[] = []) {
    const key = JSON.stringify([stills.map(s => [s.vehicle, s.color, s.pos[0], s.pos[1]]), rider && [rider.vehicle, rider.color, rider.pos[0], on], ramps, this.plain]); if (key === this.lying) return; this.lying = key;
    const slid = JSON.stringify(ramps); if (slid !== this.slid) { // new ones come out from under the floor, those that were there go back in
      const was = this.planks.children as THREE.Group[], t = performance.now(), steel = this.plain ? this.twin(this.materials.trailerRamp ??= new THREE.MeshStandardMaterial({ color: '#aeb4b8', roughness: 0.7 })) : this.materials.trailerRamp ??= new THREE.MeshStandardMaterial({ color: '#aeb4b8', roughness: 0.7 }), same = new Set(ramps.map(r => JSON.stringify(r))); this.slid = slid; this.world.add(this.planks);
      for (const g of was) { const u = g.userData; if (same.delete(u.key)) u.away = false; else if (!u.away) { u.away = true; u.from = t; } }
      for (const r of ramps) { const key = JSON.stringify(r); if (!same.has(key)) continue; same.delete(key);
        const long = Math.hypot(r.length, r.height), all = new THREE.Group(); all.userData = { key, from: t, away: false, pitch: Math.atan2(r.height, r.length), yaw: r.yaw }; all.position.set(r.x + r.length * Math.cos(r.yaw), r.y + r.length * Math.sin(r.yaw), r.z + r.height); // it turns about its upper end
        for (const side of [1, -1]) for (let k = -1; k < 12; k++) { // two tracks, and bars across them for the tires
          const g = k < 0 ? new THREE.BoxGeometry(long, 0.56, 0.05).translate(-long / 2, side * 0.74, -0.026) : new THREE.BoxGeometry(0.05, 0.5, 0.012).translate((k + 0.5) * long / 12 - long, side * 0.74, 0.004), m = new THREE.Mesh(g, steel); m.castShadow = m.receiveShadow = true; m.renderOrder = ORDER.obstacles; all.add(m);
        }
        this.planks.add(all);
      }
      this.slide(t);
    }
    for (const c of this.stills) this.scrap(c); if (this.rider) this.scrap(this.rider.car); this.rider = undefined; let use = PAINTS_AT; this.stills = stills.slice(0, 6).map(s => { const c = this.dummy(s.vehicle, s.color, use++); this.lay(c, s.pos); return c; });
    if (rider) this.rider = { car: this.dummy(rider.vehicle, rider.color, use++), it: rider, on, now: new Float32Array(rider.pos.length) };
  }
  private slid = '[]';
  /** The ramps on their way: first out from under the floor, then down onto the ground; and back the other way round. */
  private slide(now: number) {
    for (const g of [...this.planks.children] as THREE.Group[]) { const u = g.userData, t = Math.min(1, Math.max(0, (now - u.from) / 1300)), k = u.away ? 1 - t : t, out = Math.min(1, k / 0.6), down = Math.max(0, (k - 0.6) / 0.4) ** 2; g.scale.x = Math.max(0.02, out); g.rotation.set(0, -u.pitch * down, u.yaw, 'ZYX'); if (u.away && t >= 1) { for (const m of g.children as THREE.Mesh[]) m.geometry.dispose(); this.planks.remove(g); } }
  }
  private ride(pos: Float32Array, starts: number[]) { const r = this.rider, on = r && this.cars[r.on]; if (!r || !on || !on.model.car.trailer) return; this.lay(r.car, carried(frameOf(pos.subarray(starts[r.on], starts[r.on + 1]), on.model.car), r.it, r.now)); }

  private drop(i: number) {
    const c = this.cars[i]; delete (this.cars as (CarView | undefined)[])[i];
    this.world.remove(c.body, c.beamLines);
    for (const m of c.meshes) m.geometry.dispose(); c.legs?.dispose();
    c.bay?.motor?.dispose(); if (c.inside) for (const m of [c.inside.hand, ...c.inside.needles]) m.geometry.dispose();
    if (c.tracks) { this.world.remove(c.tracks.mesh); c.tracks.mesh.dispose(); }
    c.beamGeo.dispose(); (c.beamLines.material as THREE.Material).dispose();
    for (const w of c.wheels) w.group.visible = false;
  }
  private kit({ vehicle, car }: Model): Kit {
    let k = this.kits.get(vehicle);
    if (!k) {
      const maps = outsideOf(vehicle), own: Kit['own'] = {};
      if (vehicle !== 'sedan') for (const kind of PAINTED) own[kind] = this.dress(kind, vehicle, maps);
      this.styled = undefined; this.warm = Math.max(this.warm, 1);
      const body = bodyOf(vehicle), cabin = cabinOf(vehicle, body);
      const rich = [...body.map(m => { const idx = cabin.bare(m); return idx.length === m.idx.length ? m : { ...m, idx }; }), ...slungTank(vehicle), ...cabin.meshes];
      this.kits.set(vehicle, k = { rich, cabin, body, ao: LOOKS[vehicle].ao, maps, own, makeWheel: wheelMaker(vehicle, car.wheels) });
    }
    return k;
  }

  /** The same material with the pictures of this vehicle. Returns its name. */
  private dress(kind: string, vehicle: string, maps: Kit['maps']) {
    const name = `${kind} ${vehicle}`;
    if (!this.materials[name]) {
      const from = this.materials[kind], full = (this.plain ? this.twin(from) : from) as THREE.MeshStandardMaterial, m = full.clone(); m.onBeforeCompile = full.onBeforeCompile;
      Object.assign(m, m.aoMap ? maps : { map: maps.map }); if (m.emissiveMap) m.emissiveMap = maps.map; if (m.roughnessMap) m.roughnessMap = maps.aoMap;
      this.materials[name] = (this.plain ? this.twin(m) : m) as THREE.MeshStandardMaterial;
    }
    return name;
  }
  /** Lamps in another color, made the first time they are asked for. */
  private lampOf(from: string, look: string, of: typeof LAMPS) {
    const name = `${from} ${look}`, [color, glow, much, bare] = of[look];
    if (!this.materials[name]) {
      const base = this.materials[from], m = ((this.plain ? this.twin(base) : base) as THREE.MeshStandardMaterial).clone(); m.color.set(color); m.emissive.set(glow); m.emissiveIntensity = much; if (bare) { m.map = m.emissiveMap = null; m.roughness = 0.9; }
      this.materials[name] = (this.plain ? this.twin(m) : m) as THREE.MeshStandardMaterial;
    }
    return this.materials[name];
  }
  /** The player's own number plate. */
  private plateOf(s: Style, rest: Float32Array) {
    const [wide, high] = [1, 2].map(k => { let a = Infinity, b = -Infinity; for (let i = k; i < rest.length; i += 3) { a = Math.min(a, rest[i]); b = Math.max(b, rest[i]); } return b - a; }), name = 'plateMine';
    if (!this.materials[name]) { const m = new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide }); m.map = plate(' ', 'none', 4); this.materials[name] = (this.plain ? this.twin(m) : m) as THREE.MeshStandardMaterial; }
    const m = this.materials[name], map = plate(s.plate ?? 'CRASH 1', s.plates ?? 'none', wide / Math.max(0.05, high)); m.map?.dispose(); for (const q of [m, this.twins.get(m) as THREE.MeshStandardMaterial | undefined]) if (q) q.map = map;
    return m;
  }
  /** Gives a car's own paint the pictures of this vehicle. */
  private repaint(paint: THREE.MeshStandardMaterial, maps: Kit['maps'], army = false, lined = false, police = false) {
    const how = police ? policed : army ? camouflaged : lined ? striped : chipped;
    for (const m of [paint, this.twins.get(paint) as THREE.MeshStandardMaterial | undefined]) if (m) { if (m.onBeforeCompile !== how) { m.onBeforeCompile = how; m.needsUpdate = true; } Object.assign(m, maps); if (m.roughnessMap) m.roughnessMap = maps.aoMap; if (m.normalMap && (m as THREE.Material as THREE.MeshLambertMaterial).isMeshLambertMaterial) m.normalMap = null; }
  }

  /** Makes sure there are this many cars to show. */
  private needCars(n: number) {
    const swap = (m: THREE.Material) => (this.plain ? this.twin(m) : m);
    for (let i = 0; i < n; i++) {
      if (this.cars[i]) continue;
      const model = this.models[i] ?? this.models[0], kit = this.kit(model), style = i ? undefined : model.style, tires = model.tires, rimmed = !!style && !!(style.rim || style.rim2 || style.caliper || WHEELWORK.some(k => style[k])), key = `${i} ${model.vehicle}${rimmed ? ' ' + [style.rims, style.rims2, !!style.rim2, !!style.caliper, style.size, !!style.edge, style.wall === 'wide' ? 2 : +!!style.wall].join() : ''}${tires ? ` ${tires.tall} ${tires.wide}` : ''}`, paint = this.materials[PAINT(i)] as THREE.MeshStandardMaterial;
      let wheels = this.wheels.get(key);
      if (!wheels) this.wheels.set(key, wheels = model.car.wheels.map((_, k) => { const g = kit.makeWheel(k, rimmed ? { shape: (k > 1 && style.rims2) || (style.rims ?? 'none'), caliper: style.caliper ? this.materials.caliperMine : undefined, paint: k > 1 && style.rim2 ? this.materials.rimMine2 : this.materials.rimMine, edge: style.edge ? this.materials.rimEdge : undefined, size: Number(style.size ?? 100) / 100, wall: style.wall === 'wide' ? 'broad' : style.wall ? 'line' : undefined, line: this.materials.tireLine } : undefined, tires); g.traverse(o => { if (o instanceof THREE.Mesh) o.material = swap(o.material); }); this.world.add(g); return g; }));
      this.repaint(paint, kit.maps, !!model.car.tank, fancy(style), !!model.police); if (!i) this.finish(model.vehicle, style ?? {});
      const c = this.cars[i] = this.makeCar(model, paint, wheels, true);
      if (this.preset) c.skin.setObstacles(this.preset, this.park ? this.land : undefined, this.laid);
      if (!i) this.fitMotor();
      this.warm = Math.max(this.warm, 1);
    }
  }
  private engineOf?: EngineDesign; private hoodUp = 0; private lifting = 0; private liftedAt = 0; private bare = false;
  /** The engine to be seen in the player's car, or none: then it is the plain block that belongs to the body. */
  setMotor(d: EngineDesign | undefined) { if (JSON.stringify(d) === JSON.stringify(this.engineOf)) return; this.engineOf = d; if (this.cars[0]) this.fitMotor(); }
  /** Opens the hood of the player's car, or shuts it. */
  openHood(on: boolean) { this.bare = on && !this.hasHood; this.setView(this.view); this.lifting = on && this.hasHood ? 1 : 0; if (this.cars[0]) this.cars[0].still = false; }
  get hasHood() { return !!this.cars[0] && !!lidOf(this.cars[0].model.vehicle); }
  get hoodOpen() { return this.lifting > 0; }
  private fitMotor() {
    const c = this.cars[0], d = this.engineOf, car = c.model.car; if (c.bay) { c.bay.motor?.dispose(); for (const i of c.bay.old) c.meshes[i].visible = true; c.bay = undefined; } c.still = false;
    if (car.tank || car.trailer || !car.nodes.some(n => n.part === 'engine')) return;
    const block = new Block(car), lid = lidOf(c.model.vehicle), bay: NonNullable<CarView['bay']> = c.bay = { block, old: [] };
    if (lid) { let z = 0; for (const m of c.shape) if (m.kind === 'paint' && m.part === lid.part) for (let v = 0; v < m.pos.length; v += 3) if (Math.abs(m.pos[v] - lid.x) < 0.12) z = Math.max(z, m.pos[v + 2]); const node = car.nodes.findIndex(n => n.part === lid.part); bay.lid = { ...lid, z, node: node * 3, rest: car.nodes[node]?.pos ?? [0, 0, 0] }; }
    if (d) { bay.motor = new EngineInCar(d, block, roomOf(c.model.vehicle, this.kit(c.model).body)); bay.old = c.shape.flatMap((m, i) => (m.part === 'engine' ? [i] : [])); for (const i of bay.old) c.meshes[i].visible = false; for (const q of bay.motor.group.children as THREE.Mesh[]) if (this.plain) q.material = this.twin(q.material as THREE.Material); c.body.add(bay.motor.group); }
    this.warm = Math.max(this.warm, 1);
  }

  private tinted() { return { none: 0.62, clear: 0.25, dark: 0.82, black: 0.95 }[this.models[0].style?.tint ?? 'none']!; }
  /** Colors and gloss of the player's car. */
  private finish(vehicle: string, s: Style) {
    const [rough, metal] = { gloss: [0.6, 0.3], metal: [0.5, 0.6], pearl: [0.45, 0.5], satin: [0.85, 0.35], matte: [1.15, 0.05], chrome: [0.12, 1], candy: [0.28, 0.85], rust: [1.2, 0.1] }[s.finish ?? 'gloss']!, both = (k: string, set: (m: THREE.MeshStandardMaterial) => void) => { const m = this.materials[k]; for (const q of [m, this.twins.get(m) as THREE.MeshStandardMaterial | undefined]) if (q) set(q); };
    both('paint', m => { m.roughness = rough; m.metalness = metal; }); both('rimMine', m => m.color.set(s.rim ?? TINTS.rim.own)); both('rimMine2', m => m.color.set(s.rim2 ?? s.rim ?? TINTS.rim.own)); both('caliperMine', m => m.color.set(s.caliper ?? '#c8160f')); both('cageMine', m => m.color.set(s.cageColor ?? '#ffffff')); both('glassMine', m => m.color.set(GLASS[s.glassy ?? 'none'])); both('rimEdge', m => m.color.set(EDGE_COLORS[s.edge ?? ''] ?? '#ffffff')); both('tireLine', m => m.color.set(WALL_COLORS[s.wall ?? ''] ?? '#ffffff')); both('accent', m => m.color.set(s.second ?? (s.look === 'second' ? TINTS.second.own : '#b3261e')));
    if (this.view !== 'both') both('glassMine', m => { m.opacity = this.tinted(); });
    stripes.kind.value = ['none', 'twin', 'one', 'flank', 'roof', 'low', 'fade', 'sweep', 'checker', 'camo', 'half', 'three', 'waves', 'blocks'].indexOf(s.stripes ?? 'none'); stripes.color.value.set(s.second ?? TINTS.second.own);
    const f = FORMS[vehicle]; stripes.at.value = s.stripes === 'roof' ? (f ? formOf(vehicle).belt(0) + 0.025 : vehicle === 'bus' ? 2.6 : 2.86) : f ? f.sill + (s.stripes === 'low' ? 0.3 : s.stripes === 'checker' ? 0.12 : 0.24) : 1.75;
    stripes.flip.value = s.finish === 'pearl' ? 1 : 0; wear.rust.value = +(s.finish === 'rust');
    if (s.roofColor && f) { const c = new THREE.Color(s.roofColor); wear.roof.value.set(c.r, c.g, c.b, formOf(vehicle).belt(0) + 0.025); } else wear.roof.value.setW(0);
    wear.map.value?.dispose(); wear.map.value = undefined; if (s.decals && f) { const long = f.halfLength * 2 - 0.3, low = f.sill + 0.02, high = formOf(vehicle).belt(0) - 0.03 - low; wear.decals.value.set(-long / 2, low, long, high); wear.map.value = sponsors(s.decals, long / high); } else wear.decals.value.setZ(0);
    stripes.number.value?.dispose(); stripes.number.value = s.number ? numbered(s.number, s.disc) : undefined;
    if (s.number) { const door = f?.doors[0], z = f ? (f.sill + formOf(vehicle).belt(0)) / 2 + 0.03 : 1.9; stripes.plate.value.set(door ? (door.front + door.back) / 2 : 1.75, z, f ? 0.44 : 0.6, 0); } else stripes.plate.value.setZ(0);
    this.materials.glow.color.set(GLOWS[s.glow ?? ''] ?? '#ffffff'); (this.materials.glow as THREE.MeshStandardMaterial).emissive?.set(GLOWS[s.glow ?? ''] ?? '#ffffff');
  }
  private makeCar(model: Model, paint: THREE.Material, groups: THREE.Group[], rich = false): CarView {
    const { car, style } = model, kit = this.kit(model), { ao, own, cabin } = kit, plain = rich ? kit.rich : kit.body, body = [...plain, ...(style ? extrasOf(model.vehicle, style, kit.body) : []), ...(model.vehicle === 'bus' ? [seatMarks] : [])], index = new Map(car.nodes.map((n, i) => [n.id, i]));
    const beams = [...car.beams, ...car.struts].map(b => [index.get(b.a)!, index.get(b.b)!] as [number, number]);
    const wheels = car.wheels.map((w, i) => {
      return { group: groups[i], right: index.get(w.right)! * 3, left: index.get(w.left)! * 3, top: index.get(w.top)! * 3, bottom: index.get(w.bottom)! * 3 };
    });
    const skin = new Skin(car, body), group = new THREE.Group();
    const meshes = skin.meshes.map((m, i) => {
      const geo = new THREE.BufferGeometry(), dyn = (a: Float32Array | Uint32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', dyn(m.pos, 3)); geo.setAttribute('normal', dyn(m.normal, 3)); geo.setAttribute('crush', dyn(m.crush, 1)); geo.setIndex(dyn(m.idx, 1));
      if (m.kind === 'paint') geo.setAttribute('rest', new THREE.Float32BufferAttribute(m.rest.slice(), 3));
      if (body[i].uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(body[i].uv, 2));
      const soft = (body[i] as Partial<CabinMesh>).shade;
      const panel = style && m.kind === 'paint' ? panelOf(style, body[i].part) : undefined; if (panel) { const c = new THREE.Color(panel); geo.setAttribute('panel', new THREE.Float32BufferAttribute(Array.from({ length: m.pos.length / 3 }, () => [c.r + 0.001, c.g + 0.001, c.b + 0.001]).flat(), 3)); }
      if (m.kind === 'plate' && (style?.plate || style?.plates)) geo.setAttribute('uv', new THREE.BufferAttribute(flatPlate(m.rest), 2));
      if (soft && style && m.kind === 'cabin' && (style.seatColor || style.dashColor || style.cageColor)) geo.setAttribute('color', new THREE.Float32BufferAttribute(refit(model.vehicle, style, body[i].uv!, soft), 3));
      else if (soft) geo.setAttribute('color', new THREE.Float32BufferAttribute(soft.flatMap(v => [v, v, v]), 3)); else if (ao[i]?.length) geo.setAttribute('color', shade(ao[i]));
      if (m.kind === 'glass') { // crack picture mapped flat across the window
        const along = /Window|windscreen/.test(m.pane) ? 1 : 0, uv = new Float32Array(m.pos.length / 3 * 2);
        for (let v = 0; v < uv.length / 2; v++) { uv[v * 2] = m.rest[v * 3 + along] + 0.5; uv[v * 2 + 1] = m.rest[v * 3 + 2] * 1.4; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      const mesh = new THREE.Mesh(geo, m.kind === 'paint' ? paint : m.kind === 'glass' && (style?.tint || style?.glassy) ? this.materials.glassMine : style && m.kind === 'lamp' && style.lamps ? this.lampOf(own.lamp ?? 'lamp', style.lamps, LAMPS) : style && m.kind === 'tail' && style.tails ? this.lampOf(own.tail ?? 'tail', style.tails, TAILS) : m.kind === 'plate' && (style?.plate || style?.plates) ? this.plateOf(style, m.rest) : m.kind === 'metal' && body[i].part !== 'engine' && model.vehicle === 'buggy' && style?.cageColor ? this.materials.cageMine : this.materials[own[m.kind] ?? m.kind] ?? paint);
      if (m.kind === 'anchor') { mesh.material = this.materials.cabin; mesh.visible = false; }
      mesh.castShadow = m.kind === 'paint' || m.kind === 'trim'; mesh.receiveShadow = m.kind !== 'glass'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      mesh.renderOrder = m.kind === 'glass' ? ORDER.glass : INSIDE.has(m.kind) ? ORDER.inside : ORDER.body;
      group.add(mesh);
      return mesh;
    });
    const tracks = car.tank && new Tracks(car, (this.plain ? this.twin(rims!.army) : rims!.army)); if (tracks) { tracks.mesh.renderOrder = ORDER.wheels; this.world.add(tracks.mesh); }
    const inside = rich && cabin.meshes.length ? this.furnish(group, cabin, plain.length - 1) : undefined;
    const beamGeo = new THREE.BufferGeometry(), buf = (n: number) => new THREE.BufferAttribute(new Float32Array(n), 3).setUsage(THREE.DynamicDrawUsage);
    beamGeo.setAttribute('position', buf(beams.length * 6));
    beamGeo.setAttribute('color', buf(beams.length * 6));
    const beamLines = new THREE.LineSegments(beamGeo, new THREE.LineBasicMaterial({ vertexColors: true }));
    beamLines.frustumCulled = false;
    const legs = model.tires?.kit && !car.tank ? new Legs(car, model.tires.kit, this.plain ? this.twin(this.materials.legs) : this.materials.legs, this.plain ? this.twin(this.materials.coils) : this.materials.coils) : undefined; if (legs) { for (const m of legs.meshes) m.renderOrder = ORDER.wheels; group.add(...legs.meshes); }
    this.world.add(group, beamLines);
    const bar = CrashBar.on(car, model.guard); if (bar) group.add(bar.mesh);
    return { bar, legs, shape: body, model, inside, tracks, beams, frame: [index.get(car.frame.front)! * 3, index.get(car.frame.back)! * 3], skin, body: group, meshes, paint, wheels, beamGeo, beamLines, still: false, fresh: true, unseen: 0, drawn: true };
  }

  /** Puts the steering wheel and the needles into a car. */
  private furnish(group: THREE.Group, cabin: Cabin, anchor: number): Inside {
    const w = wheelShape(cabin.wheel.radius), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(w.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(w.uv, 2)); g.setIndex(w.idx); g.computeVertexNormals();
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(w.pos.length).fill(0.95), 3));
    const long = 76 / 512 * cabin.dials.wide, n = new THREE.BoxGeometry(long, 0.0022, 0.001).translate(long * 0.4, 0, 0);
    const hand = new THREE.Mesh(g, this.materials.cabin), needles = [0, 1].map(() => new THREE.Mesh(n, this.materials.needle));
    const arrow = arrowShape(cabin.dials.high * 0.15), arrows = [0, 1].map(k => new THREE.Mesh(k ? arrow.clone().rotateZ(Math.PI) : arrow, this.materials.arrowOff));
    for (const m of [hand, ...needles, ...arrows]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.receiveShadow = m === hand; m.renderOrder = ORDER.inside; group.add(m); }
    return { cabin, anchor, hand, needles, arrows, turn: 0, at: 0 };
  }
  /** Where a rigid thing in the cabin is: x to the driver's right, y up, z toward the driver. In physics space. */
  private frameOf(c: CarView, which: typeof ANCHORS[number]): THREE.Matrix4 {
    const m = c.skin.meshes[c.inside!.anchor], M = new THREE.Matrix4().fromArray(m.matrix), k = ANCHORS.indexOf(which) * 9, p = (i: number) => new THREE.Vector3(m.pos[k + i], m.pos[k + i + 1], m.pos[k + i + 2]).applyMatrix4(M);
    const at = p(0), z = at.clone().sub(p(3)).normalize(), y = p(6).sub(at), x = y.cross(z).normalize();
    return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(at);
  }
  /** Turns the steering wheel as the front wheels point, and sets the needles. */
  private moveInside(c: CarView, pos: Float32Array) {
    const s = c.inside!, eye = this.frameOf(c, 'eye'), right = new THREE.Vector3().setFromMatrixColumn(eye, 0), back = new THREE.Vector3().setFromMatrixColumn(eye, 2), now = performance.now();
    let sum = 0, n = 0;
    for (const w of c.wheels.slice(0, 2)) { const a = new THREE.Vector3(pos[w.left] - pos[w.right], pos[w.left + 1] - pos[w.right + 1], pos[w.left + 2] - pos[w.right + 2]), t = Math.atan2(a.dot(back), -a.dot(right)); if (Math.abs(t) < 0.95) { sum += t; n++; } }
    if (n) s.turn += (sum / n * 8 - s.turn) * (1 - Math.exp(-(now - s.at) / 60)); s.at = now; // a wheel that is torn off or bent away says nothing
    s.hand.matrix.copy(this.frameOf(c, 'wheel')).multiply(new THREE.Matrix4().makeRotationZ(s.turn)); s.hand.matrixWorldNeedsUpdate = true;
    const dials = this.frameOf(c, 'dials'), { wide, high, speed, rpm } = s.cabin.dials, own = c === this.cars[0];
    s.spot ??= this.clearSpot(c, dials, [[0.445, 0.3], [0.075, 0.37], [0.065, -0.41], [0.07, 0.12]]);
    [this.gauges[0] / speed, this.gauges[1] / rpm].forEach((v, k) => {
      const a = (-30 + 240 * Math.min(1.02, Math.max(0, own ? v : 0))) * Math.PI / 180;
      s.needles[k].matrix.copy(dials).multiply(new THREE.Matrix4().makeRotationZ(Math.PI - a).setPosition((k ? 0.25 : -0.25) * wide, 0, 0.003)); s.needles[k].matrixWorldNeedsUpdate = true;
      s.arrows[k].matrix.copy(dials).multiply(new THREE.Matrix4().makeTranslation((k ? 1 : -1) * s.spot![0] * wide, s.spot![1] * high, 0.002)); s.arrows[k].matrixWorldNeedsUpdate = true;
    });
  }
  /** The first of these places on the dials, as shares of their size, that the driver sees past the rim and the middle of the steering wheel and under the hood of the dials, or else the best one. */
  private clearSpot(c: CarView, dials: THREE.Matrix4, places: [number, number][]) {
    const { cabin } = c.inside!, { wide, high } = cabin.dials, back = dials.clone().invert(), at = (f: typeof ANCHORS[number]) => back.clone().multiply(this.frameOf(c, f)), rim = at('wheel'), eye = new THREE.Vector3().setFromMatrixPosition(at('eye')), mid = new THREE.Vector3().setFromMatrixPosition(rim), out = new THREE.Vector3().setFromMatrixColumn(rim, 2);
    const lip = (x: number) => high * -0.5 + (high + 0.02) * 0.95 * Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(x) / (wide / 2 + 0.022)) ** 3.64)) ** 0.55; // the front edge of the hood in cabin.ts, 5 cm before the dials
    const free = places.map(([x, y]) => Math.min(...[-1, 1].map(k => {
      const p = new THREE.Vector3(k * x * wide, y * high, 0), d = eye.clone().sub(p), over = p.clone().addScaledVector(d, 0.053 / d.z), through = p.clone().addScaledVector(d, mid.clone().sub(p).dot(out) / d.dot(out)); const far = through.distanceTo(mid); return Math.min(Math.abs(far - cabin.wheel.radius) - 0.028, far - 0.075, lip(Math.abs(over.x) + 0.006) - over.y - 0.012);
    })));
    const good = free.findIndex(f => f > 0); return places[good >= 0 ? good : free.indexOf(Math.max(...free))];
  }
  private gauges = [0, 0];
  /** What the player's dials show: km/h and revs per minute. */
  setGauges(speed: number, rpm: number) { this.gauges = [speed, rpm]; }
  /** The right glass for this window: whole or cracked, seen from outside or by the driver. */
  private pane(c: CarView, damage: number) { const own = this.seat && c === this.cars[0]; return this.materials[damage ? (own ? 'clearCracked' : 'cracked') : own ? 'clear' : c.model.style?.tint || c.model.style?.glassy ? 'glassMine' : 'glass']; }

  /** Cracks and breaks in all windows so far. */
  get glassDamage() { let n = 0; for (const c of [...this.cars.slice(0, this.count), ...this.real]) for (const m of c.skin.meshes) n += m.damage; return n; }

  /** `auto` starts with everything and gives up what this device cannot keep up with. */
  setQuality(q: Quality) {
    this.quality = q; this.slow = 0;
    this.setSimple(q === 'simple' || (q === 'auto' && this.noCard));
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * (this.plain ? 0.75 : 1));
  }
  /** The simple version of a full material, and the other way round. */
  private twin(m: THREE.Material) {
    if (!this.twins.has(m)) {
      if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
      const t = simple(m as THREE.MeshStandardMaterial);
      this.twins.set(m, t); this.twins.set(t, m);
    }
    return this.twins.get(m)!;
  }
  private setSimple(on: boolean) {
    if (on === this.plain) return;
    for (const c of [...this.charred.keys()]) this.blacken(c, 0);
    this.plain = on; this.sun.castShadow = !on; for (const o of this.natures) o?.setRich(!on);
    for (const c of [this.crowd, this.second]) if (c) c.reach = on ? 28 : 48;
    const swap = (m: THREE.Material) => this.twin(m);
    for (const k in this.materials) this.materials[k] = swap(this.materials[k]) as THREE.MeshStandardMaterial;
    this.scene.traverse(o => { if (o instanceof THREE.Mesh) o.material = swap(o.material); });
    this.styled = undefined; this.setView(this.view);
    this.warm = Math.max(this.warm, 1); // get the new materials ready in one go
  }

  /** What the ground is made of on the flat map and what the weather does in the park, both counted as in GROUNDS. */
  setGround(flat: number, park: number) {
    this.surface = [flat, park];
    (this.lab.floor.material as THREE.MeshLambertMaterial).color.set(FLOORS[this.driving && !this.park ? flat : 0]);
    this.nature?.setWeather([0, 1, 0, 0, 0, 0, 0, 2, 3][park]);
    this.sun.intensity = this.park && (park === 1 || park === 7) ? 1.7 : 2.6;
  }
  showImpact(on: boolean) { this.blows.group.visible = on; }
  /** Of the car the view is about. */
  setImpact(f: Float64Array, time: number) { if (this.blows.group.visible) this.blows.update(f, this.focus * IMPACT, time); }
  showForces(on: boolean) { this.arrows.group.visible = on; }
  setForces(f: Forces, was: Forces | undefined, u: number) { if (this.arrows.group.visible) this.arrows.update(f, was, u); }

  setView(v: View) {
    this.view = v;
    this.cars.forEach((c, i) => {
      c.body.visible = v !== 'beams' && i < this.count;
      c.beamLines.visible = v !== 'body' && i < this.count && !(this.bare && v === 'both');
      for (const w of c.wheels) w.group.visible = i < this.count; if (c.tracks) c.tracks.mesh.visible = i < this.count;
      c.still = false;
    });
    for (const c of this.real) this.showReal(c, !!c.use);
    if (v !== this.styled) for (const [kind, m] of Object.entries(this.materials)) {
      const glass = /^(glass|clear|cracked)/.test(kind);
      m.transparent = v === 'both' || glass;
      m.opacity = v === 'both' ? 0.22 : kind === 'glassMine' ? this.tinted() : kind.startsWith('glass') ? 0.62 : kind.startsWith('clearCracked') ? 0.6 : kind.startsWith('clear') ? 0.1 : 1;
      m.depthWrite = v !== 'both' && !glass;
      if (glass) m.forceSinglePass = true; // a window is one thin sheet: drawing its back and front one after the other looks the same and costs twice
      m.needsUpdate = true;
    }
    this.styled = v; this.last = undefined;
  }

  /** How much farther away the camera follows because of a trailer, 0 without one. */
  private towed = 0;
  private laid?: Laid; // what the player has put on the map
  /** Puts the obstacles there and shows as many cars as needed. */
  place(p: Preset) {
    this.preset = p; this.park = !!p.park; this.land = this.lands[mapOf(p)]; this.nature = this.natures[mapOf(p)];
    const { solids } = this, swap = (m: THREE.Material) => (this.plain ? this.twin(m) : m);
    /** Repeats the stripes over a surface. */
    const repeat = (g: THREE.BufferGeometry, u: number, v: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v); return g; };
    for (const o of this.obstacles.children) { (o as THREE.Mesh).geometry?.dispose(); if (o instanceof THREE.InstancedMesh) o.dispose(); }
    this.obstacles.clear();
    const add = (m: THREE.Mesh, x: number, y: number, z: number, yaw = 0) => {
      m.position.set(x, y, z); m.rotation.z = yaw; m.castShadow = m.receiveShadow = true; m.renderOrder = ORDER.obstacles; this.obstacles.add(m);
    };
    for (const b of p.drag || p.derby ? [] : p.boxes) { // the strip and the arena draw their own walls
      add(new THREE.Mesh(new THREE.BoxGeometry(b.halfX * 2, b.halfY * 2, b.height), swap(solids.concrete)), b.x, b.y, b.height / 2, b.yaw);
      for (const side of p.center ? [1, -1] : [1]) {
        const face = new THREE.Mesh(repeat(new THREE.PlaneGeometry(b.halfY * 2, 0.4), b.halfY * 2 / 0.4, 1), swap(solids.stripes));
        const out = b.halfX + 0.004, c = Math.cos(b.yaw) * side, s = Math.sin(b.yaw) * side;
        face.position.set(b.x - out * c, b.y - out * s, b.height - 0.2);
        face.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(s, -c, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-c, -s, 0)));
        this.obstacles.add(face);
      }
    }
    for (const r of p.ramps ?? []) {
      const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(r.length, 0), new THREE.Vector2(r.length, r.height)]);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: r.halfWidth * 2, bevelEnabled: false });
      geo.rotateX(Math.PI / 2).translate(0, r.halfWidth, 0);
      add(new THREE.Mesh(geo, swap(solids.ramp)), r.x, r.y, 0, r.yaw);
    }
    for (const o of p.poles) {
      const m = new THREE.Mesh(repeat(new THREE.CylinderGeometry(o.radius, o.radius, 3, 40), Math.max(1, Math.round(o.radius * 20)), 8), swap(solids.stripes));
      add(m, o.x, o.y, 1.5); m.rotation.set(Math.PI / 2, 0, 0);
    }
    // What the player has put there stands on the ground, however that is.
    const height = p.placed?.length && (!p.park || this.land) ? heightOf(p, this.land) : undefined, laid = this.laid = height && lay(p.placed!, height);
    for (const b of laid?.blocks ?? []) {
      add(new THREE.Mesh(new THREE.BoxGeometry(b.halfX * 2, b.halfY * 2, b.top - b.bottom), swap(solids.concrete)), b.x, b.y, (b.top + b.bottom) / 2, b.yaw); if (b.plain) continue;
      for (const side of [1, -1]) { const face = new THREE.Mesh(repeat(new THREE.PlaneGeometry(b.halfY * 2, 0.4), b.halfY * 2 / 0.4, 1), swap(solids.stripes)), out = b.halfX + 0.004, c = Math.cos(b.yaw) * side, s = Math.sin(b.yaw) * side; face.position.set(b.x - out * c, b.y - out * s, b.top - 0.2); face.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(s, -c, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-c, -s, 0))); this.obstacles.add(face); }
    }
    for (const r of laid?.slopes ?? []) { const geo = new THREE.ExtrudeGeometry(new THREE.Shape([[0, -r.drop], [r.length, -r.drop], [r.length, r.height], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: r.halfWidth * 2, bevelEnabled: false }); geo.rotateX(Math.PI / 2).translate(0, r.halfWidth, 0); add(new THREE.Mesh(geo, swap(solids.ramp)), r.x, r.y, r.z, r.yaw); }
    for (const o of laid?.posts ?? []) { const m = new THREE.Mesh(repeat(new THREE.CylinderGeometry(o.radius, o.radius, o.top - o.bottom, 40), Math.max(1, Math.round(o.radius * 20)), 9), swap(solids.stripes)); add(m, o.x, o.y, (o.top + o.bottom) / 2); m.rotation.set(Math.PI / 2, 0, 0); }
    this.placePieces([...(p.breakables ?? []).flatMap(d => build(d).pieces), ...(laid?.stacks ?? []).flatMap(s => s.pieces)], swap);
    const people = [...(p.people ?? []).map(q => ({ ...q, z: 0 })), ...laid?.people ?? []]; this.crew.set(people.length ? new Float32Array(people.flatMap(q => standing(q.x, q.y, q.yaw, q.z))) : undefined);
    const free = (p.cars?.length ?? (p.other ? 2 : 1)) + (laid?.cars.length ?? 0); this.count = free + (p.tows?.length ?? 0); this.behind = (p.tows ?? []).map(t => t.behind);
    this.towed = Math.max(0, ...(p.tows ?? []).filter(t => !t.behind).map(t => ({ semi: 3.7, caravan: 2.4 })[t.trailer] ?? 1.8));
    this.needCars(this.count);
    for (const c of [...this.cars, ...this.real]) c?.skin.setObstacles(p, this.park ? this.land : undefined, laid);
    for (let i = 0; i < this.count; i++) {
      const m = this.materials[PAINT(i)], color = i < free ? (i ? this.models[i]?.tone : this.models[0].police ? '#e9ebec' : this.models[0].style?.color) ?? COLORS[p.cars?.[i].paint ?? i][1] : '#efefec';
      m.color.set(color); (this.twins.get(m) as THREE.MeshStandardMaterial | undefined)?.color.set(color);
    }
    this.setView(this.view);
  }

  /** Breakable obstacles: all pieces of one shape and stuff are drawn in one go. */
  private placePieces(all: PieceDef[], swap: (m: THREE.Material) => THREE.Material) {
    const looks = { rail: beam, post: () => outlined(C), concrete: () => outlined([...CONCRETE.profile.map(([x, z]) => [x, z - CONCRETE.foot]), ...CONCRETE.profile.map(([x, z]) => [-x, z - CONCRETE.foot]).reverse()]) };
    const groups = new Map<string, PieceDef[]>(), hues: Record<Stuff, string> = { brick: '#a3543c', wood: '#a67c4e', steel: '#8f979b', plastic: '#d8641c', lamp: '#e6e2d4' };
    for (const d of all) { const k = d.stuff + (d.shape ?? (d.round ? 'o' : '')); (groups.get(k) ?? groups.set(k, []).get(k)!).push(d); }
    const meshes = new Map<PieceDef, [THREE.InstancedMesh, number]>(), color = new THREE.Color();
    for (const list of groups.values()) {
      const { stuff, round, shape } = list[0], mesh = new THREE.InstancedMesh(shape ? looks[shape]() : round ? new THREE.CylinderGeometry(1, 1, 2, 24).rotateX(Math.PI / 2) : new THREE.BoxGeometry(2, 2, 2), swap(this.stuffs[stuff]), list.length);
      list.forEach((d, i) => { meshes.set(d, [mesh, i]); mesh.setColorAt(i, color.set(shape === 'concrete' ? '#c9c5bb' : shape ? '#b4bbbf' : hues[stuff]).multiplyScalar(shape ? 1 : stuff === 'brick' || stuff === 'wood' ? 0.8 + 0.4 * ((i * 0.618) % 1) : 1)); }); // no two bricks are alike
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = ORDER.obstacles; this.obstacles.add(mesh);
    }
    this.pieces = all.map(def => { const [mesh, at] = meshes.get(def)!; return { mesh, at, def }; });
    const q = new THREE.Quaternion(); this.setPieces(new Float32Array(all.flatMap(d => [...d.at, ...(d.tilt ? q.setFromEuler(new THREE.Euler(d.tilt, 0, d.yaw, 'ZYX')).toArray() : [0, 0, Math.sin(d.yaw / 2), Math.cos(d.yaw / 2)])])));
  }
  /** Place xyz and turn xyzw of each piece; between `was` and `now` if `u` is below 1. */
  setPieces(now: Float32Array, was?: Float32Array, u = 1) {
    const m = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), from = new THREE.Quaternion(), size = new THREE.Vector3(), between = was?.length === now.length && u < 1;
    if (now.length !== this.pieces.length * 7) return; // of another setup
    this.pieces.forEach(({ mesh, at: i, def: { half, round, shape } }, k) => {
      const o = k * 7;
      at.fromArray(now, o); q.fromArray(now, o + 3);
      if (between) { at.lerp(size.fromArray(was!, o), 1 - u); q.slerp(from.fromArray(was!, o + 3), 1 - u); }
      mesh.setMatrixAt(i, m.compose(at, q, shape ? size.set(1, shape === 'post' ? 1 : half[1], shape === 'post' ? half[2] : 1) : size.set(half[0], round ? half[0] : half[1], half[2])));
    });
    for (const { mesh } of this.pieces) mesh.instanceMatrix.needsUpdate = true;
  }

  setPreset(p: Preset) {
    if (this.preset?.id !== p.id || p.center) { this.ruts.clear(); for (const v of this.views) v?.rough?.ruts.empty(); this.mudMarks.clear(); this.tireMarks.clear(); this.spill.clear(); this.fires.clear(); }
    this.center = !!p.center; this.focus = 0; this.ground = undefined;
    this.place(p);
    this.setPark(!!p.park);
    this.eye = p.camera; this.aim = p.aim ?? [0, 0]; this.look3 = 0; this.hits = [];
    Object.assign(this.controls, { maxDistance: this.center ? 260 : 80, mouseButtons: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }, touches: { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN } });
    this.driving = !!p.drive; this.trails = !p.drive && (!!p.other || !!p.tumble);
    this.labMarks.visible = !p.drive && !p.center; const plain = !!p.drive && !p.park && !p.drag && !p.derby; this.driveMarks.visible = plain || this.center; this.laneMarks.visible = plain;
    if (p.drag && !this.strip) { this.strip = new StripView(402.34, ORDER.marks, ORDER.obstacles); this.world.add(this.strip.group); this.warm = Math.max(this.warm, 1); }
    if (this.strip) this.strip.group.visible = !!p.drag;
    if (p.derby && !this.arena) { this.arena = new ArenaView(ORDER.marks, ORDER.obstacles); this.world.add(this.arena.group); this.warm = Math.max(this.warm, 1); }
    if (this.arena) this.arena.group.visible = !!p.derby; this.lab.floor.visible = !p.park && !p.derby; // the arena brings its own ground
    if (p.yard && !this.yard) { this.yard = drawYard(buildYard(), ORDER.obstacles, ORDER.marks); this.world.add(this.yard.group); this.warm = Math.max(this.warm, 1); }
    if (this.yard) this.yard.group.visible = !!p.yard;
    if (!this.driving || !this.sided || this.camera1 !== 'free' || this.flying) this.resetCamera(); // in the garage one keeps looking at what one changes
  }

  /** The park has been built; from now on it can be shown. */
  /** Starts loading what is needed to show this vehicle. */
  expect(vehicle: string) { carOf(vehicle, 'basic'); outsideOf(vehicle); }
  /** Gets the traffic ready to be drawn, or other kinds of vehicles than before: those that were there already are kept. `settled`: for every kind that may drive, node places of an undamaged car on level ground. */
  setTraffic(settled: (Float32Array | undefined)[]) {
    const swap = (m: THREE.Material) => (this.plain ? this.twin(m) : m), kinds = [...new Set(SLOT_KINDS)], makers = new Map(kinds.map(k => [k, this.kit({ vehicle: KINDS[k], car: kindOf(k).car }).makeWheel])), nth = new Map<number, number>();
    for (const c of this.town?.real ?? []) { c.use = undefined; this.showReal(c, false); }
    const real = SLOT_KINDS.map((kind, i) => {
      const { car } = kindOf(kind), model = { vehicle: KINDS[kind], car }, paint = this.materials['slot' + i], n = nth.get(kind) ?? 0, all = this.stable.get(kind) ?? this.stable.set(kind, []).get(kind)!; nth.set(kind, n + 1); this.repaint(paint, this.kit(model).maps);
      if (!all[n]) { const groups = car.wheels.map((_, k) => { const g = makers.get(kind)!(k); g.traverse(o => { if (o instanceof THREE.Mesh) o.material = swap(o.material); }); this.world.add(g); return g; }); all[n] = this.makeCar(model, paint, groups); this.showReal(all[n], false); }
      return all[n];
    });
    const crowd = this.town?.crowd ?? new Crowd([]); if (!this.town) this.world.add(crowd.group);
    for (const k of kinds) if (!crowd.knows(k)) crowd.put(k, this.lookOf(KINDS[k], kindOf(k).car, real[SLOT_KINDS.indexOf(k)], settled[k]!, makers.get(k)!));
    this.town = { real, crowd }; this.roofs = []; if (!this.bars) { this.bars = new LightBars(kindOf(SEDAN).car, settled[SEDAN]!); this.world.add(this.bars.group); this.rams = new CrashBars(kindOf(SEDAN).car, settled[SEDAN]!); this.world.add(this.rams.mesh); }
    this.showCrowd(); if (this.preset) for (const r of real) r.skin.setObstacles(this.preset, this.park ? this.land : undefined, this.laid);
    this.styled = undefined; this.setView(this.view); this.warm = Math.max(this.warm, 1);
  }
  private stable = new Map<number, CarView[]>(); // every real car that has ever been needed, by kind
  /** The skin of a real car, standing still, is the shape of all gliding ones: nothing jumps when one becomes real. */
  private lookOf(vehicle: string, car: CarFile, c: CarView, settled: Float32Array, makeWheel: Kit['makeWheel']): KindLook {
    const { maps } = this.kit({ vehicle, car }), swap = (m: THREE.Material) => (this.plain ? this.twin(m) : m);
    const at = new Map(car.nodes.map((n, i) => [n.id, i * 3])), kinds = new Map<string, THREE.BufferGeometry[]>(), leaves: LeafPiece[] = [];
    c.skin.doors = []; c.skin.update(settled, new Float32Array(car.beams.length + car.struts.length));
    const seats = this.seatsOf(c);
    c.skin.meshes.forEach((m, i) => {
      if (m.kind === 'anchor') return; const from = c.meshes[i].geometry, g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv', 'color']) if (from.attributes[k]) g.setAttribute(k, from.attributes[k].clone());
      g.setIndex([...m.idx]); if (m.leaf) leaves.push({ kind: m.kind, geometry: g, material: undefined!, order: m.kind === 'glass' ? ORDER.glass : ORDER.body, shadow: false, leaf: m.leaf }); else (kinds.get(m.kind) ?? kinds.set(m.kind, []).get(m.kind)!).push(g);
    });
    const lamps = lampLook(c); c.skin.reset();
    const worn = (k: string) => this.materials[vehicle !== 'sedan' && (k === 'paint' || PAINTED.includes(k)) ? this.dress(k + 'T', vehicle, maps) : k + 'T'];
    const pieces: Piece[] = [...kinds].map(([k, list]) => ({ kind: k, geometry: mergeGeometries(list), material: worn(k), order: k === 'glass' ? ORDER.glass : INSIDE.has(k) ? ORDER.inside : ORDER.body, shadow: k === 'paint' }));
    const rear = pieces.find(p => p.kind === 'tail'); if (rear) lamps.red = { geometry: rear.geometry, map: (rear.material as THREE.MeshStandardMaterial).map };
    for (const l of leaves) l.material = worn(l.kind);
    // Wheels of one size are drawn in one go; a truck has others at the rear.
    const wheels: WheelPiece[] = [], same = car.wheels[0].width === car.wheels[2].width && car.wheels[0].radius === car.wheels[2].radius;
    for (const on of same ? [[0, 1, 2, 3]] : [[0, 1], [2, 3]]) {
      const all = on.map(k => { const g = makeWheel(k), l: THREE.Mesh[] = []; g.updateMatrixWorld(true); g.traverse(o => { if (o instanceof THREE.Mesh) l.push(o); }); return l; });
      all[0].forEach((m, i) => {
        const from = m.material as THREE.Material; if (!this.rims.has(from)) this.rims.set(from, swap(from.clone()));
        wheels.push({ geometry: m.geometry, material: this.rims.get(from)!, on, at: all.map(l => l[i].matrixWorld.clone()) });
      });
    }
    return { vehicle, pieces, wheels, leaves, lamps, seats: seats && [...seats.pos], places: car.wheels.map(w => [0, 1, 2].map(k => (settled[at.get(w.right)! + k] + settled[at.get(w.left)! + k]) / 2)), tires: car.wheels };
  }
  private rims = new Map<THREE.Material, THREE.Material>(); // the wheels' materials once more, as traffic is drawn in another way
  // --- The police chase
  private marks3?: ChaseMarks; private ownBar?: { bar: LightBars; car: CarFile }; private lit = 0;
  /** Spike strips, the mark over the one that runs away, and the light bar on the player's own car. `lights`: 0 off, 1 blue, 2 with the siren; nothing: no police car. */
  setHunt(strips: ArrayLike<number> | undefined, who: { x: number; y: number } | undefined, lights: number | undefined, pos: Float32Array, who1 = 0) { // who1: whose car carries the lights, 1 for the friend's
    if (!strips) { if (this.marks3) this.marks3.group.visible = false; if (this.ownBar) this.ownBar.bar.group.visible = false; return; } if (!this.marks3) { this.marks3 = new ChaseMarks(); this.world.add(this.marks3.group); this.warm = Math.max(this.warm, 1); } this.marks3.group.visible = true; const e = this.camera.position, now = performance.now();
    this.marks3.set(strips, who && { ...who, z: this.groundHeight(who.x, who.y, pos[2] + 3) }, { x: e.x, y: -e.z, z: e.y }, now); const c = this.cars[who1], from = who1 ? this.cars[0].model.car.nodes.length * 3 : 0; if (lights === undefined || !c) { if (this.ownBar) this.ownBar.bar.group.visible = false; return; }
    if (this.ownBar?.car !== c.model.car) { if (this.ownBar) this.world.remove(this.ownBar.bar.group); const bar = new LightBars(c.model.car, Float32Array.from(c.model.car.nodes.flatMap(n => n.pos))); this.world.add(bar.group); this.ownBar = { bar, car: c.model.car }; } this.lit = who1 ? 0 : lights; this.ownBar.bar.group.visible = !this.seat || !!who1; const at = pos.subarray(from, from + c.model.car.nodes.length * 3); this.ownBar.bar.set([{ p: at, slot: 0, on: lights > 0 }], [at], now, !this.plain);
  }
  private bars?: LightBars; private rams?: CrashBars; private roofs: (Float32Array | undefined)[] = [];
  private showReal(c: CarView, on: boolean) {
    c.body.visible = on && this.view !== 'beams'; c.beamLines.visible = on && this.view !== 'body';
    for (const w of c.wheels) w.group.visible = on;
    for (const m of c.meshes) m.visible = true;
    c.still = false; c.drawn = true;
  }
  private skipped = false; // the replay has jumped: the view goes along at once instead of gliding
  private windows = new Map<string, Float64Array<ArrayBuffer>>(); // when those of each traffic car broke, for the replay
  /** The time of the next picture, in s of the run, and whether it is a replay. */
  setClock(time: number, replay: boolean) { this.ruts.time = time; this.mudMarks.time = this.tireMarks.time = this.spill.time = time; for (const c of [...this.cars, ...this.real]) { c.skin.clock = time; c.skin.replay = replay; } }
  /** The next picture shows quite another moment. */
  rewind() {
    this.steam.clear();
    this.last = undefined; this.head.fresh = this.skipped = true; if (this.chase) this.snap = true;
    for (const c of [...this.cars, ...this.real]) { c.skin.rewind(); c.still = false; c.fresh = true; }
  }
  /** Traffic between two states of the physics, `u` of the way from `a` to `b`. */
  updateTraffic(a: { traffic?: Float32Array; slots: SlotState[] } | undefined, b: { traffic?: Float32Array; slots: SlotState[] }, u: number) {
    if (!this.crowd) return;
    const n = this.second ? this.field!.real.length * PACK : 0, part = (t: Float32Array | undefined, last: boolean) => t && (last ? t.subarray(Math.max(0, t.length - n)) : n ? t.subarray(0, Math.max(0, t.length - n)) : t), none = new Float32Array(0), { first } = this;
    this.crowd.set(part(a?.traffic, false), part(b.traffic, false) ?? none, u); this.second?.set(part(a?.traffic, true), part(b.traffic, true) ?? none, u);
    this.real.forEach((c, i) => {
      const s = b.slots.find(s => s.slot === i && s.pos.length === c.model.car.nodes.length * 3); // or of other kinds of vehicles than those on the way
      this.roofs[i] = undefined;
      if (!s) { if (c.use) { c.use = undefined; this.showReal(c, false); } return; }
      if (c.use !== s.use) { // another car: whole again, in its own paint
        c.use = s.use; let log = this.windows.get(s.use); if (!log) this.windows.set(s.use, log = new Float64Array(c.skin.meshes.length * 2).fill(Infinity)); c.skin.reset(log);
        c.skin.meshes.forEach((m, k) => { if (m.kind === 'glass') c.meshes[k].material = this.materials.glass; });
        const rival = !!this.field && i >= first, cop = !rival && s.paint === WHITE, coat = rival ? COATS[s.paint] : s.paint === RED ? REDS : PAINTS[s.paint], own = rival ? `rival${i - first}` : `slot${i}`, wear = this.materials[cop ? 'police' : own];
        c.skin.meshes.forEach((m, k) => { if (m.kind === 'paint') c.meshes[k].material = wear; });
        const m = this.materials[own]; if (!cop) m.color.set(coat); if (!cop) (this.twins.get(m) as THREE.MeshStandardMaterial | undefined)?.color.set(coat);
        this.showReal(c, true); c.fresh = true;
      }
      this.roofs[i] = s.pos; if (c.model.vehicle === 'bus') { const [x, y, hx, hy] = this.ends(c.model.car, s.pos), o = this.openAt(x, y, hx, hy); c.skin.doors = [o, o]; }
      if (s.asleep && c.still && !c.skin.due) return;
      c.still = s.asleep;
      // Behind the camera, where not even its shadow can be seen, every fourth picture will do. More seldom could lose track of how it has turned.
      const seen = c.fresh || this.inView(s.pos[0], s.pos[1], s.pos[2], 10); c.fresh = false;
      if (!seen && ++c.unseen < 4) { c.still = false; return; } c.unseen = 0;
      const was = a?.slots.find(o => o.slot === i && o.use === s.use), pos = was && u < 1 ? mixed(was.pos, s.pos, u, c.mixed ??= new Float32Array(s.pos.length)) : s.pos;
      this.draw(c, pos, s.strain, s.spin.map((v, k) => (was ? blendAngle(was.spin[k], v, u) : v)));
      this.roofs[i] = pos;
    });
    if (!this.field || this.second) { this.bars?.set(this.crowd.police(), this.roofs, performance.now(), !this.plain); this.rams?.set(this.crowd.police(), this.roofs); }
  }
  private town?: { real: CarView[]; crowd: Crowd }; private field?: { real: CarView[]; crowd: Crowd; course: THREE.Group; open: boolean }; // open: the traffic drives there as well
  private second?: Crowd; // the opponents, when the traffic is there too: they come after it in every list
  private get first() { return this.field?.open ? this.town?.real.length ?? 0 : 0; }
  /** Shows the traffic of the park, or the field of a race, or neither. */
  private showCrowd() {
    const open = !!this.field?.open && !!this.town, town = this.park && (!this.field || open) && crowded(this.preset);
    if (this.town) this.town.crowd.group.visible = town; if (this.bars) this.bars.group.visible = town; if (this.rams) this.rams.mesh.visible = town && this.rams.mesh.count > 0; if (this.field) this.field.crowd.group.visible = this.field.course.visible = this.park;
    this.crowd = open ? this.town!.crowd : this.field?.crowd ?? this.town?.crowd; this.second = open ? this.field!.crowd : undefined; this.real = open ? [...this.town!.real, ...this.field!.real] : this.field?.real ?? this.town?.real ?? []; for (const c of [this.crowd, this.second]) if (c) c.reach = this.plain ? 28 : 48;
    for (const c of [...(this.town?.real ?? []), ...(this.field?.real ?? [])]) if (!this.park || !this.real.includes(c) || (!this.field && !town)) { c.use = undefined; this.showReal(c, false); }
  }
  /** The opponents of a race, `settled`: how each of their cars stands. Without them the traffic comes back. */
  setField(rivals?: Rival[], settled?: Float32Array[], course?: Course, land?: Land, posts?: Post[]) {
    const old = this.field; this.field = undefined;
    if (old) {
      for (const c of old.real) { this.world.remove(c.body, c.beamLines, ...c.wheels.map(w => w.group)); for (const m of c.meshes) m.geometry.dispose(); c.beamGeo.dispose(); (c.beamLines.material as THREE.Material).dispose(); }
      this.world.remove(old.crowd.group, old.course); old.crowd.group.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); }); old.course.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
    if (rivals && settled && course && land) {
      const swap = (m: THREE.Material) => (this.plain ? this.twin(m) : m), makers = rivals.map(r => this.kit({ vehicle: r.vehicle, car: carOf(r.vehicle, 'basic') }).makeWheel);
      const real = rivals.map((r, i) => {
        const model = { vehicle: r.vehicle, car: carOf(r.vehicle, 'basic') }, paint = this.materials['rival' + i];
        const groups = model.car.wheels.map((_, k) => { const g = makers[i](k); g.traverse(o => { if (o instanceof THREE.Mesh) o.material = swap(o.material); }); this.world.add(g); return g; });
        this.repaint(paint, this.kit(model).maps); const c = this.makeCar(model, paint, groups); this.showReal(c, false); return c;
      });
      const crowd = new Crowd([...new Set(rivals.map(r => r.vehicle))].map(id => { const i = rivals.findIndex(r => r.vehicle === id); return this.lookOf(id, real[i].model.car, real[i], settled[i], makers[i]); }), COATS);
      this.field = { real, crowd, course: drawCourse(course, land, posts), open: !!course.def.city }; this.world.add(crowd.group, this.field.course);
      if (this.preset) for (const c of real) c.skin.setObstacles(this.preset, this.park ? land : undefined);
      this.styled = undefined; this.warm = Math.max(this.warm, 1);
    }
    this.showCrowd(); this.setView(this.view);
  }
  private view3 = new THREE.Frustum(); private ball = new THREE.Sphere();
  /** Whether something of this size could be in the picture, as the camera stood last. In physics axes. */
  private inView(x: number, y: number, z: number, radius: number) { this.ball.center.set(x, z, -y); this.ball.radius = radius; return this.view3.intersectsSphere(this.ball); }
  /** Real traffic cars outside the picture are not handed to the graphics card. */
  private hideUnseen() {
    this.real.forEach((c, i) => {
      const p = this.roofs[i]; if (!p) return;
      const on = this.inView(p[0], p[1], p[2], 10); if (on === c.drawn) return;
      c.drawn = on; for (const m of c.meshes) m.visible = on; for (const w of c.wheels) w.group.visible = on;
    });
  }
  private aimView() { this.camera.updateMatrixWorld(); this.view3.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)); }
  /** Place and way of every traffic car, for the map. */
  *trafficSpots() { if (this.crowd?.group.visible) yield* this.crowd.spots(); }
  /** The same for the opponents in a race. */
  *rivalSpots() { const c = this.second ?? (this.field && this.crowd); if (c?.group.visible) yield* c.spots(); }

  /** How loud the nearest siren is for the player, 0 to 1. */
  siren(pos: Float32Array) {
    let near = 0; if (this.crowd?.group.visible) for (const { p, on } of this.crowd.police()) if (on && Number.isFinite(p[0] + p[1])) near = Math.max(near, 1 - Math.hypot(p[0] - pos[0], p[1] - pos[1]) / 260);
    if (this.engine?.siren) near = Math.max(near, 1 - Math.hypot(this.engine.x - pos[0], this.engine.y - pos[1]) / 260);
    return near;
  }

  private middles: number[][] = [];
  /** Where a car of the list is now, seen from above. */
  spot(k: number): number[] | undefined { return this.middles[k]; }
  /** Every other car whose engine may run: the traffic, opponents, and those of the cars on the list that somebody drives. `driven`: which these are. `brakes`: which brake. */
  *motors(driven: number[], brakes?: boolean[]): Generator<Motor> {
    const { x, y } = this.ear, burnt = (c?: CarView) => !!c && (this.charred.get(c) ?? 0) > 0.35;
    for (const k of driven) { const m = this.middles[k], c = this.cars[k]; if (m && c) yield { key: `car${k}`, vehicle: c.model.vehicle, x: m[0], y: m[1], z: m[2], hx: m[3], hy: m[4], red: !!brakes?.[k], off: burnt(c) }; }
    if (this.crowd?.group.visible) for (const m of this.crowd.motors('a', x, y)) yield { ...m, off: m.off || (m.slot >= 0 && burnt(this.real[m.slot])) };
    if (this.second?.group.visible) for (const m of this.second.motors('b', x, y)) yield { ...m, off: m.off || (m.slot >= 0 && burnt(this.real[m.slot])) };
  }
  /** Where one listens: at the camera. */
  get ear(): Ear { const p = this.camera.position, e = this.camera.matrixWorld.elements, l = Math.hypot(e[0], e[2]) || 1; return { x: p.x, y: -p.z, z: p.y, rx: e[0] / l, ry: -e[2] / l }; }

  /** What is to be heard of the railway, see Sound.rails. */
  rails(pos: Float32Array) {
    const s = this.rail[0].rail, city = this.land?.city; if (!s || !city) return undefined; const [x, y] = pos, out = { bell: 0, horn: 0, roll: 0, speed: 0 };
    s.gates.forEach((g, k) => { if (g.on) out.bell = Math.max(out.bell, 1 - Math.hypot(city.crossings[k].x - x, RAIL_Y - y) / 190); });
    s.trains.forEach((t, k) => { const T = TRAINS[k], far = Math.hypot(t.x - x, T.y - y), a = Math.min(t.x, t.x - T.dir * longOf(T)), b = Math.max(t.x, t.x - T.dir * longOf(T)), near = 1 - Math.hypot(Math.max(a - x, x - b, 0), T.y - y) / 240; if (t.horn) out.horn = Math.max(out.horn, 1 - far / 520); if (near > out.roll) { out.roll = near; out.speed = t.v; } });
    return out;
  }

  private stirred: [Float32Array | undefined, Float32Array | undefined, number] = [undefined, undefined, 1];
  /** What has been hit beside the park's roads, see roadsideview.ts. */
  setStirred(now?: Float32Array, was?: Float32Array, u = 1) { this.stirred = [now, was, u]; }
  private rail: [CityState, CityState | undefined, number] = [{}, undefined, 1];
  /** Trains, gates, traffic lights and which parked cars have been hit: between two states, `u` of the way. */
  setCity(now: CityState, was?: CityState, u = 1) { this.rail = [now, was, u]; }

  /** Of what has been hit in the region, that which does not belong to the city. The physics counts through all of it. */
  private outside(l?: Float32Array) {
    if (!l) return l; let out = this.beyond.get(l); if (out) return out; this.own ??= propsOf(this.land!).reduce((n, f) => n + f.pieces.length, 0);
    const a: number[] = []; for (let o = 0; o < l.length; o += 8) if (l[o] >= this.own) a.push(l[o] - this.own, ...l.subarray(o + 1, o + 8)); this.beyond.set(l, out = Float32Array.from(a)); return out;
  }
  private beyond = new WeakMap<Float32Array, Float32Array>(); private own?: number;

  setLand(land: Land) {
    if (land.map === 0 || land.map === 3 || land.areas) roadside(land); // while its list of trees is whole, as in the physics
    const k = land.map, nature = this.natures[k] = new Nature(land, this.renderer); this.lands[k] = land;
    nature.setRich(!this.plain); this.world.add(nature.group);
    const v: Scene['views'][number] = this.views[k] = { at: { dx: 0, dy: 0 } };
    if (land.areas) { const motor = land.areas[2].land, s = this.quarter = new StripView(402.34, ORDER.marks, ORDER.obstacles, 900); s.group.position.set(STRIP_AT.x, STRIP_AT.y, groundAt(motor.height, STRIP_AT.x, STRIP_AT.y)[0] + 0.02); nature.areas[2].nature.group.add(s.group); }
    if (land.city) nature.group.add((v.city = new CityView(land, { ground: ORDER.ground - 0.2, things: ORDER.obstacles, glass: ORDER.glass })).group);
    const dry = land.patches ? { land, nature, dx: 0, dy: 0 } : land.areas?.map((a, i) => ({ ...a, nature: nature.areas[i].nature })).find(a => a.land.patches);
    if (dry) { dry.nature.group.add((v.rough = new OffroadView(dry.land, ORDER.obstacles, ORDER.marks, this.ruts, dry.nature.rutted!, [dry.nature.obstacle!, dry.nature.obstacleRut!], land.areas && [dry.dx, dry.dy])).group); v.at = dry; }
    if (land.map === 0 || land.map === 3 || land.areas) nature.group.add((v.roadside = new RoadsideView(land, ORDER.obstacles, { rail: beam(), post: outlined(C) })).group);
    if (k !== (this.preset ? mapOf(this.preset) : 0)) { nature.group.visible = false; return; }
    this.land = land; this.nature = nature;
    this.setPark(this.park);
    for (const c of [...this.cars, ...this.real]) if (this.preset) c.skin.setObstacles(this.preset, this.park ? land : undefined, this.laid);
    this.nature.setRich(!this.plain); this.setGround(...this.surface);
    this.warm = Math.max(this.warm, 1);
  }
  private setPark(on: boolean) {
    this.park = on;
    const { nature, lab, sun } = this, wide = on || this.center, half = wide ? 46 : 22;
    for (const o of this.natures) if (o) o.group.visible = on && o === nature;
    this.showCrowd();
    lab.floor.visible = !on && !this.preset?.derby;
    this.scene.environment = on && nature ? nature.environment : lab.environment;
    this.scene.environmentIntensity = on ? 0.55 : 0.38;
    this.scene.fog = on ? new THREE.Fog(HAZE, 120, 3400) : this.center ? new THREE.Fog(lab.fog.color, 260, 790) : this.preset?.drag ? new THREE.Fog(lab.fog.color, 250, 1400) : lab.fog; lab.floor.position.x = this.preset?.drag ? 1000 : 0;
    this.scene.background = on ? new THREE.Color(HAZE) : lab.sky;
    this.camera.far = on ? 7000 : this.preset?.drag ? 1500 : 800; this.lens();
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: wide ? -90 : -20, far: wide ? 110 : 50 }); sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = wide ? 0.05 : 0.03;
    this.setGround(...this.surface);
  }

  resetCamera() {
    this.setFlying(false);
    this.hood = this.driving && this.wish === 'hood'; this.sit(this.driving && this.wish === 'seat'); this.chase = this.driving && !this.hood && !this.seat; this.follow = false;
    if (this.driving) { this.snap = true; return; }
    const biggest = this.center ? 1 : Math.max(1, ...this.models.slice(0, this.count).map(m => sizeOf(m.vehicle).view)), far = (this.camera.aspect < 1.2 ? 1.35 : 1) * biggest, [x, y, z] = this.eye;
    this.spread = 1; this.seen = [...this.aim];
    if (this.trails) { // seen from the car, or the point between the cars, which the camera then follows
      this.snap = !this.last;
      this.controls.target.set(this.snap ? 0 : this.carAt.x, 0.5, this.snap ? 0 : this.carAt.z);
    } else this.controls.target.set(this.center ? this.aim[0] : -1.3, 0.5, this.center ? -this.aim[1] : 0);
    this.camera.position.set(x * far, z * far, -y * far); // physics z-up to three y-up
    if (this.trails || this.center) { this.camera.position.x += this.controls.target.x; this.camera.position.z += this.controls.target.z; }
    this.controls.update();
  }

  /** While driving: chase, then the driver's seat, then hood, then free. Otherwise back to the test's viewpoint. */
  /** Moves the whole picture up by this share of its height and shows a little more of the road, to make room for the steering wheel. */
  setLift(share: number) { if (share === this.lift) return; this.lift = share; this.setFrame(this.renderer.domElement.clientWidth, this.renderer.domElement.clientHeight); }
  private lift = 0; private covered = [0, 0]; private tall = false;
  /** How many pixels of the picture a panel hides at the right and at the bottom: what one looks at moves to the middle of the rest. `tall`: the picture may be as tall as a phone and then shows more, so that the car still fits in its width. */
  setCovered(right: number, below: number, tall = false) { if (right === this.covered[0] && below === this.covered[1] && tall === this.tall) return; this.covered = [right, below]; this.tall = tall; this.setFrame(this.renderer.domElement.clientWidth, this.renderer.domElement.clientHeight); }
  private setFrame(w: number, h: number) {
    this.camera.zoom = (this.lift ? 0.82 : 1) * (this.tall && h ? Math.min(1, Math.max(0.64, w / h / 0.85)) : 1);
    const [right, below] = this.aside ? [0, 0] : this.covered; if ((this.lift || this.aside || right || below) && h) this.camera.setViewOffset(w, h, (right - this.aside) / 2, this.lift * h + below / 2, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  switchCamera() {
    if (this.flight) return this.resetCamera();
    if (this.center) { // the whole crash, then along with one car, then from above
      if (this.look3 === 2) { this.look3 = 0; this.resetCamera(); return; }
      if (++this.look3 === 1) { this.follow = this.jump = true; return; }
      this.follow = false;
      this.controls.target.set(this.aim[0], 0, -this.aim[1]); this.camera.position.set(this.aim[0], Math.hypot(...this.eye) * 1.5, -this.aim[1] + 0.01);
      return;
    }
    if (this.driving) this.setCamera(SEATS[(SEATS.indexOf(this.camera1) + 1) % SEATS.length]); else this.resetCamera();
  }
  /** For the garage: the car from one side, in what the window leaves free. `aside`: how many pixels that window takes on the left. */
  showSide(from: 'front' | 'side' | 'rear' | 'wheel' | 'engine', aside: number) {
    if (!this.driving) return; this.setFlying(false); this.freeCamera(); this.sided = true; this.aside = aside; this.setFrame(this.renderer.domElement.clientWidth, this.renderer.domElement.clientHeight);
    const [ahead, out, up] = { front: [6.6, 4.2, 1.7], side: [0, 8.6, 1.1], rear: [-6.6, 4.2, 1.9], wheel: [2.1, 3.1, 0.2], engine: [0, 0, 0] }[from], d = this.carDir, { clientWidth: w, clientHeight: h } = this.renderer.domElement, k = this.view1 * (from === 'wheel' ? 1 : Math.max(1, 1.25 * h / Math.max(1, w - aside)) ** 0.8);
    if (from === 'engine') { const b = this.cars[0]?.bay?.block, x = b?.mid[0] ?? 1.5, big = (b?.wide ?? 0) > 0.3, far = (big ? 1.75 : 1) * Math.max(1, 1.1 * h / Math.max(1, w - aside)); this.controls.target.copy(this.carAt).addScaledVector(d, x * (big ? 1 : 1.02)); this.controls.target.y -= big ? 0 : 0.3; this.camera.position.copy(this.controls.target).addScaledVector(d, Math.sign(x) * 2 * far).add(new THREE.Vector3(d.z * 1.25 * far, (big ? 0.9 : 1.75) * far, -d.x * 1.25 * far)); return; }
    if (from === 'wheel') { this.controls.target.addScaledVector(d, 1.35 * this.view1); this.controls.target.y -= 0.3; }
    this.camera.position.copy(this.carAt).addScaledVector(d, ahead * k).add(new THREE.Vector3(d.z * out * k, up * k, -d.x * out * k));
  }
  endSide() { if (!this.sided) return; this.sided = false; this.aside = 0; this.setFrame(this.renderer.domElement.clientWidth, this.renderer.domElement.clientHeight); if (this.camera1 === 'free' && !this.flying) this.resetCamera(); }
  private aside = 0; private sided = false;
  /** Where the camera is while driving. */
  get camera1(): Place { return this.seat ? 'seat' : this.hood ? 'hood' : this.chase ? 'chase' : 'free'; }
  setCamera(to: Place) {
    if (!this.driving) return;
    this.setFlying(false);
    if (to !== 'free') { this.wish = to; this.resetCamera(); return; }
    this.freeCamera(); this.camera.position.copy(this.carAt).addScaledVector(this.carDir, -0.5).add(new THREE.Vector3(-this.carDir.z * 6, 1.5, this.carDir.x * 6).multiplyScalar(this.view1));
  }
  private sit(on: boolean) {
    this.head.fresh = true; this.head.yaw = this.head.pitch = 0; this.head.held = false;
    if (on === this.seat) return;
    this.seat = on; seeThrough.value = on ? 0 : 1; this.controls.enabled = !on; this.lens(); this.last = undefined;
    const c = this.cars[0]; if (!c) return; c.still = false;
    c.skin.meshes.forEach((m, i) => { if (m.kind === 'glass') c.meshes[i].material = this.pane(c, m.damage); });
  }
  /** The driver sees more at once, and things that are much closer. */
  private lens() {
    Object.assign(this.camera, { fov: this.seat && this.cars[0]?.model.car.tank ? sightAngle(this.zoomed) : this.seat ? (this.cars[0] ? this.kit(this.cars[0].model).cabin.look.view : 60) : 38, near: this.seat ? 0.1 : this.park ? 0.3 : 0.2 }); this.camera.updateProjectionMatrix();
  }
  get seated() { return this.seat; }
  /** The driver turns their head, by angles in radians. Let go, and they look ahead again. */
  turnHead(right: number, up: number) { const h = this.head, k = this.gun.of ? ZOOMS[0] / this.zoomed : 1; h.held = true; h.yaw = Math.max(-2.6, Math.min(2.6, h.yaw - right * k)); h.pitch = Math.max(-1, Math.min(1, h.pitch + up * k)); }
  releaseHead() { this.head.held = false; }
  /** Cars that have been hit so far: the picture of the whole crash moves along with them. */
  setHits(cars: number[]) { this.hits = cars; }
  private pan(dx: number, dy: number) {
    this.seen = [this.seen[0] + dx, this.seen[1] + dy];
    for (const v of [this.camera.position, this.controls.target]) { v.x += dx; v.z -= dy; }
  }
  private look3 = 0; // which of those three
  /** Makes this car the one that the camera follows. */
  setFocus(i: number) { this.focus = i; this.jump = true; }
  /** For planning: `middle` and `reach` in metres. From above, dragging the ground moves the plan; at an angle it turns it. */
  planCamera(above: boolean, middle?: [number, number], reach = 0, height?: Height) {
    const { camera, controls } = this, t = controls.target; this.ground = height; if (height) controls.maxDistance = 420; if (this.seat || this.flight) this.setFlying(false);
    this.sit(false); this.chase = this.hood = this.follow = false; this.look3 = 0;
    const tan = Math.tan(camera.fov * Math.PI / 360), away = middle ? Math.max(12, reach / tan / Math.min(1, camera.aspect) * 1.12) : camera.position.distanceTo(t);
    if (middle) t.set(middle[0], 0, -middle[1]); t.y = height?.(t.x, -t.z) ?? 0;
    camera.position.copy(t).add(above ? new THREE.Vector3(0, away, 0.001) : new THREE.Vector3(0, away * 0.6, away * 0.8));
    controls.mouseButtons.LEFT = above ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE; controls.touches.ONE = above ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    controls.screenSpacePanning = false; controls.update();
  }
  private ground?: Height; // while building on a map
  /** Moves the view over the map, `right` and `up` on the plan in metres; the camera keeps its distance to the ground below. */
  glide(right: number, up: number, keep: (x: number, y: number) => [number, number]) {
    const t = this.controls.target, c = this.camera.position, d = this.camera.getWorldDirection(new THREE.Vector3()), l = Math.hypot(d.x, d.z), [ux, uz] = l > 0.05 ? [d.x / l, d.z / l] : [0, -1];
    const [x, south] = keep(t.x - uz * right + ux * up, -(t.z + ux * right + uz * up)), z = -south, y = this.ground?.(x, -z) ?? 0, by = new THREE.Vector3(x - t.x, (y - t.y) * 0.2, z - t.z); t.add(by); c.add(by);
  }
  /** How far the camera is from what it looks at, m. */
  get away() { return this.camera.position.distanceTo(this.controls.target); }
  /** Lets something else have the pointer. */
  holdCamera(on: boolean) { this.controls.enabled = !on; }
  get middle(): [number, number] { return [this.controls.target.x, -this.controls.target.z]; }
  /** Where a point on the ground is in the picture, in pixels of the page. */
  toScreen(x: number, y: number, z = this.ground?.(x, y) ?? 0): [number, number] {
    const el = this.renderer.domElement, p = new THREE.Vector3(x, z, -y).project(this.camera);
    return [(p.x + 1) / 2 * el.clientWidth, (1 - p.y) / 2 * el.clientHeight];
  }
  /** The point on the ground that is shown there, if any. */
  toGround(px: number, py: number): [number, number] | undefined {
    const el = this.renderer.domElement, ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(px / el.clientWidth * 2 - 1, 1 - py / el.clientHeight * 2), this.camera);
    const { origin: o, direction: d } = ray.ray, high = this.ground; if (high) { // along the line until it is below the ground
      let from = 0, to = 0; const below = (t: number) => o.y + d.y * t < high(o.x + d.x * t, -(o.z + d.z * t)); while (!below(to)) { from = to; to += Math.max(0.5, (to || 20) * 0.03); if (to > 1500) return; }
      for (let k = 0; k < 18; k++) { const t = (from + to) / 2; if (below(t)) to = t; else from = t; } return [o.x + d.x * to, -(o.z + d.z * to)];
    }
    const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return at ? [at.x, -at.z] : undefined;
  }
  private flight?: { yaw: number; pitch: number };
  get flying() { return !!this.flight; }
  /** The free camera: it stays where it is, whatever the car does, and is flown around. Off: whoever calls this picks another camera. */
  setFlying(on: boolean) {
    if (on === this.flying) return;
    const d = this.camera.getWorldDirection(new THREE.Vector3()); this.sit(false);
    this.controls.enabled = !on;
    if (!on) { this.flight = undefined; return; }
    this.flight = { yaw: Math.atan2(d.z, d.x), pitch: Math.asin(d.y) }; this.chase = this.hood = this.follow = false;
  }
  /** Looks around, by angles in radians. */
  turnFlight(right: number, up: number) {
    if (!this.flight) return;
    this.flight.yaw += right; this.flight.pitch = Math.max(-1.5, Math.min(1.5, this.flight.pitch + up));
  }
  /** Moves the free camera by metres: the way it looks, to its right, and straight up. */
  fly(ahead: number, right: number, up: number) {
    if (!this.flight) return;
    const d = this.lookingAt(), p = this.camera.position;
    p.addScaledVector(d, ahead); p.x -= Math.sin(this.flight.yaw) * right; p.z += Math.cos(this.flight.yaw) * right; p.y += up;
    const [x, y] = keepIn(!!this.land?.areas && this.park, HALF - 5, p.x, -p.z); p.set(x, Math.min(p.y, 600), -y);
  }
  private lookingAt() { const { yaw, pitch } = this.flight!; return new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)); }
  private freeCamera() {
    this.sit(false); this.chase = this.hood = false; this.follow = true;
    this.controls.target.copy(this.carAt);
  }

  /** A fresh car: forget cracks and dents. */
  repair() {
    this.ruts.again(); this.spray.clear(); this.mudMarks.again(); this.tireMarks.again(); this.spill.again(); this.fires.again(); for (const h of this.hoses) h.hide();
    this.steam.clear(); this.air = [1, 1, 1, 1]; this.tanks = undefined;
    this.windows.clear(); this.last = undefined; this.hits = [];
    if (this.center && !this.look3) this.pan(this.aim[0] - this.seen[0], this.aim[1] - this.seen[1]);
    for (const c of this.cars) {
      c.skin.reset(); c.still = false; c.tracks?.reset();
      c.skin.meshes.forEach((m, i) => { if (m.kind === 'glass') c.meshes[i].material = this.pane(c, 0); });
    }
  }

  /** Per car, the player's first: `pos` holds xyz per node; `strain` one value per beam, -1 when broken; `spin` one angle per wheel. */
  update(pos: Float32Array, strain: Float32Array, spin: number[], asleep: boolean[], vx = 0, vy = 0) {
    this.going.set(vx, 0, -vy);
    if (pos === this.last) return; // paused
    this.last = pos;
    if (!this.count) return;
    const cars = this.cars.slice(0, this.count), starts = [0], strains = [0];
    for (const c of cars) { starts.push(starts.at(-1)! + c.model.car.nodes.length * 3); strains.push(strains.at(-1)! + c.beams.length); }
    if (starts.at(-1) !== pos.length) return; // of other cars
    const frame = cars.map((c, k) => c.frame.map(v => v + starts[k])), [f, b] = frame[Math.min(this.focus, this.count - 1)], before = this.carAt.clone(), faced = this.carDir.clone();
    this.middles = frame.map(([f, b]) => { const x = pos[f] - pos[b], y = pos[f + 1] - pos[b + 1], l = Math.hypot(x, y) || 1; return [(pos[f] + pos[b]) / 2, (pos[f + 1] + pos[b + 1]) / 2, (pos[f + 2] + pos[b + 2]) / 2, x / l, y / l]; });
    this.view1 = sizeOf(cars[Math.min(this.focus, this.count - 1)].model.vehicle).view;
    this.carAt.set((pos[f] + pos[b]) / 2, 0.6 + Math.max(0, (pos[f + 2] + pos[b + 2]) / 2 - 0.2), -(pos[f + 1] + pos[b + 1]) / 2);
    this.carDir.set(pos[f] - pos[b], 0, -(pos[f + 1] - pos[b + 1]));
    this.lookAlong(cars[Math.min(this.focus, this.count - 1)], this.count > 1 ? pos.subarray(starts[Math.min(this.focus, this.count - 1)]) : pos);
    this.rise = (pos[f + 2] - pos[b + 2]) / Math.max(this.carDir.length(), 0.3); this.carDir.normalize();
    this.sun.target.position.set(this.driving || this.trails ? this.carAt.x : -1, 0, this.driving || this.trails ? this.carAt.z : 0);
    if (this.park) { // moves in whole shadow pixels, or the shadows of the trees would flicker
      const step = 92 / 2048, t = this.sun.target.position, z = SUN.clone().normalize(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
      if (this.flight && this.nature) { const p = this.camera.position, d = this.lookingAt(); t.x = p.x + d.x * 30; t.z = p.z + d.z * 30; t.y = this.nature.heightAt(t.x, -t.z, p.y); } else t.y = this.carAt.y; // around whoever looks
      const a = Math.round(t.dot(x) / step) * step, b = Math.round(t.dot(y) / step) * step, c = Math.round(t.dot(z));
      t.copy(x).multiplyScalar(a).addScaledVector(y, b).addScaledVector(z, c);
    } else this.sun.target.position.y = 0;
    if (this.jump) { // the camera goes to the other car
      this.jump = false; before.copy(this.carAt);
      if (this.follow) { const way = this.camera.position.clone().sub(this.controls.target).setLength(11 * this.view1); this.controls.target.copy(this.carAt); this.camera.position.copy(this.carAt).add(way); }
    }
    const now = performance.now(), share = this.skipped ? 1 : 1 - Math.exp(-(now - this.panned) / 250); this.panned = now; // equally quick at any frame rate
    if (this.center && !this.look3 && this.skipped && !this.hits.length) this.pan(this.aim[0] - this.seen[0], this.aim[1] - this.seen[1]);
    this.skipped = false;
    if (this.center && !this.look3 && this.hits.length) {
      const mean = (k: number) => this.hits.reduce((s, i) => s + (pos[frame[i][0] + k] + pos[frame[i][1] + k]) / 2, 0) / this.hits.length;
      this.pan((mean(0) - this.seen[0]) * share, (mean(1) - this.seen[1]) * share);
    }
    if (this.center) this.sun.target.position.set(Math.round(this.controls.target.x), 0, Math.round(this.controls.target.z));
    this.sun.position.copy(this.sun.target.position).add(SUN);
    let apart = 0;
    if (this.trails && this.count > 1) { // keep both cars of a crash test in view
      const [p, q] = frame[1];
      apart = Math.hypot(pos[f] - pos[p], pos[f + 1] - pos[p + 1]);
      this.carAt.x = (this.carAt.x + (pos[p] + pos[q]) / 2) / 2; this.carAt.z = (this.carAt.z - (pos[p + 1] + pos[q + 1]) / 2) / 2;
    }
    if (this.trails) {
      this.follow = true;
      if (this.snap) { // first picture of a test: aim between the cars
        this.snap = false; before.copy(this.carAt);
        const aim = new THREE.Vector3(this.carAt.x, 0.5, this.carAt.z).sub(this.controls.target);
        this.camera.position.add(aim); this.controls.target.add(aim);
      }
    }
    if (this.follow) {
      const moved = this.carAt.clone().sub(before);
      this.camera.position.add(moved); this.controls.target.add(moved);
      if (this.sided && faced.dot(this.carDir) < 0.95) { // set down anew, facing another way: seen from the same side as before
        const turn = Math.atan2(faced.z, faced.x) - Math.atan2(this.carDir.z, this.carDir.x), up = new THREE.Vector3(0, 1, 0);
        for (const v of [this.camera.position, this.controls.target]) v.sub(this.carAt).applyAxisAngle(up, turn).add(this.carAt);
      }
      if (this.trails) {
        const spread = Math.max(1, apart / 7);
        this.camera.position.sub(this.controls.target).multiplyScalar(spread / this.spread).add(this.controls.target);
        this.spread = spread;
      }
    }
    if (this.hoodUp !== this.lifting) { const by = Math.min(0.1, (performance.now() - this.liftedAt) / 700); this.hoodUp = this.lifting > this.hoodUp ? Math.min(1, this.hoodUp + by) : Math.max(0, this.hoodUp - by); if (cars[0]) cars[0].still = false; } this.liftedAt = performance.now();
    cars.forEach((c, k) => {
      if (asleep[k] && c.still && !c.tracks && !c.skin.due) return;
      c.still = !!asleep[k];
      this.draw(c, pos.subarray(starts[k], starts[k + 1]), strain.subarray(strains[k], strains[k + 1]), spin.slice(k * 4, k * 4 + 4), this.tanks?.[k]);
    });
    this.ride(pos, starts);
  }

  private draw(c: CarView, pos: Float32Array, strain: Float32Array, spin: number[], tank?: Float32Array) {
    c.moved = true;
    if (c.tracks) { spin = c.model.car.wheels.map((w, i) => (tank?.[T.way + i % 2] ?? 0) / w.radius); c.tracks.update(pos, tank, this.now, (x, y) => this.groundHeight(x, y, pos[2])); }
    this.placeWheels(c, pos, spin);
    if (c.body.visible || (this.seat && c === this.cars[0])) {
      c.skin.update(pos, strain, true); c.legs?.update(pos); c.bar?.update(pos);
      if (c.inside) this.moveInside(c, pos); const bay = c.bay, moved = bay?.block.update(pos), lid = bay?.lid && this.hoodUp > 0 && bay.lid.node >= 0 && new THREE.Vector3(...bay.lid.rest).applyMatrix4(moved!).distanceTo(new THREE.Vector3(...pos.subarray(bay.lid.node, bay.lid.node + 3))) < 0.3 /* bent or torn off it stays as it is */ ? { part: bay.lid.part, by: opened(moved!, bay.lid.x, bay.lid.z, bay.lid.way * this.hoodUp * 1.05) } : undefined; if (bay?.motor) bay.motor.update(moved!);
      c.skin.meshes.forEach((m, i) => {
        const mesh = c.meshes[i], g = mesh.geometry;
        mesh.matrix.fromArray(m.matrix); if (lid && c.shape[i].part === lid.part) mesh.matrix.premultiply(lid.by); mesh.matrixWorldNeedsUpdate = true;
        if (!m.fresh) return; // only moved: the graphics card still has the right shape
        g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.crush.needsUpdate = true;
        if (m.hidden || m.damage === 2 || mesh.userData.torn) g.index!.needsUpdate = true;
        mesh.userData.torn = m.hidden > 0 || m.damage === 2; // a repaired window must come back
        if (m.kind === 'glass') mesh.material = this.pane(c, m.damage === 1 ? 1 : 0);
      });
    }
    if (!c.beamLines.visible) return;
    const bp = c.beamGeo.attributes.position.array as Float32Array, bc = c.beamGeo.attributes.color.array as Float32Array;
    const col = new THREE.Color();
    c.beams.forEach(([a, b], i) => {
      const end = strain[i] < 0 ? a : b, o = i * 6; // broken beams vanish
      for (let k = 0; k < 3; k++) { bp[o + k] = pos[a * 3 + k]; bp[o + 3 + k] = pos[end * 3 + k]; }
      const s = Math.min(Math.max(strain[i], 0) / FULL_STRAIN, 1) * (RAMP.length - 1), j = Math.min(Math.floor(s), RAMP.length - 2);
      col.copy(RAMP[j]).lerp(RAMP[j + 1], s - j);
      bc[o] = bc[o + 3] = col.r; bc[o + 1] = bc[o + 4] = col.g; bc[o + 2] = bc[o + 5] = col.b;
    });
    c.beamGeo.attributes.position.needsUpdate = c.beamGeo.attributes.color.needsUpdate = true;
  }

  private gunfire = new Gunfire(ORDER.marks); private tanks?: (Float32Array | undefined)[]; private now = 0;
  private gun = { of: undefined as CarFile | undefined, ends: [0, 0], nodes: [] as number[], middle: [0, 0], dir: new THREE.Vector3(1, 0, 0), flat: new THREE.Vector3(1, 0, 0), at: new THREE.Vector3(), aim: new THREE.Vector3(), on: false, line: new THREE.Vector3(1, 0, 0), below: 0, beside: 0, far: 100 };
  /** The gunner's sight magnifies this much; the picture follows softly. */
  zoom: number = ZOOMS[0]; private zoomed: number = ZOOMS[0];
  /** What a picture without magnification would show from top to bottom, over what the sight shows now. */
  get magnified() { return this.zoomed; }
  /** Numbers of each car that is a tank, see shells.ts, before `update`; `time`: s of the run. */
  setTanks(tanks: (Float32Array | undefined)[] | undefined, time: number) { this.tanks = tanks; this.now = time; }
  /** What shells have done, those in the air, and where the player's gun points, after `update`. `rate`: how fast time runs. `aiming`: the player has the gun in hand. */
  setShells(log: Shot[], flying: Flying[], time: number, rate: number, aiming: boolean, holes: HoleLog) {
    this.gunfire.update(log, flying, time, rate, this.renderer.domElement.height, holes);
    const n = this.tanks?.[0], g = this.gun, s = this.gunfire.aim, on = aiming && !!n && n[T.what] > 0 && !n[T.dead]; s.visible = on;
    if (!on) { g.on = false; return; }
    const to = new THREE.Vector3(n[T.at], n[T.at + 1], n[T.at + 2]), away = to.distanceTo(new THREE.Vector3(this.camera.position.x, -this.camera.position.z, this.camera.position.y));
    if (!g.on || g.aim.distanceTo(to) > away * 0.12) g.aim.copy(to); else g.aim.lerp(to, 0.4); // where it points jumps from a near thing to a far one
    if (this.seat) { // the ring keeps its place under the steady line of sight; the world runs past behind it
      const eye = this.gunEye, d = new THREE.Vector3(to.x, to.z, -to.y).sub(eye), below = Math.asin(d.y / d.length()) - Math.asin(g.line.y), side = Math.atan2(-d.z, d.x) - Math.atan2(-g.line.z, g.line.x), k = g.on ? 0.15 : 1;
      g.below += (Math.max(-0.2, Math.min(0.2, below)) - g.below) * k; g.beside += (Math.max(-0.2, Math.min(0.2, Math.atan2(Math.sin(side), Math.cos(side)))) - g.beside) * k; g.far = d.length();
      const up = Math.asin(g.line.y) + g.below, way = Math.atan2(-g.line.z, g.line.x) + g.beside;
      g.aim.set(Math.cos(up) * Math.cos(way), Math.cos(up) * Math.sin(way), Math.sin(up)).multiplyScalar(g.far).add(new THREE.Vector3(eye.x, -eye.z, eye.y)); // z up, as in the physics
    }
    s.scale.setScalar(this.seat ? 0.034 * ZOOMS[0] / this.zoomed : 0.034);
    g.on = true; s.position.copy(g.aim); s.material.color.set(n[T.what] === 5 ? '#ff5a3c' : '#ffffff'); s.material.opacity = n[T.reload] > 0 ? 0.45 : 1;
  }
  /** Where the player wants the gun, rad: from x, and over the horizon. The cameras behind it and in the hatch look that way at once; the gun follows. */
  wanted?: { way: number; up: number };
  private reach = 100;
  /** Where that is in the picture, in pixels of the page. */
  wantedAt(): [number, number] | undefined {
    const w = this.wanted, g = this.gun; if (!w || !g.of) return;
    const eye = this.seat ? this.gunEye : g.at, far = g.on ? new THREE.Vector3(g.aim.x, g.aim.z, -g.aim.y).distanceTo(eye) : 300; this.reach += (far - this.reach) * 0.15;
    const p = new THREE.Vector3(Math.cos(w.up) * Math.cos(w.way), Math.sin(w.up), -Math.cos(w.up) * Math.sin(w.way)).multiplyScalar(this.reach).add(eye).project(this.camera), el = this.renderer.domElement;
    return p.z > 1 ? undefined : [(p.x + 1) / 2 * el.clientWidth, (1 - p.y) / 2 * el.clientHeight];
  }
  private gunEye = new THREE.Vector3();
  private cables = new CableView(ORDER.obstacles);
  setCables(now: (Cable | undefined)[] | undefined, was?: (Cable | undefined)[], u = 1) { if (now?.some(c => c?.held) || this.cables.group.visible) { this.cables.group.visible = !!now?.some(c => c?.held); this.cables.update(now, was, u, (x, y) => this.groundAt(x, y)); } }
  private groundAt(x: number, y: number) { return this.park && this.nature ? this.nature.heightAt(x, y, this.carAt.y + 1) : this.preset?.yard ? yardAt(buildYard(), x, y)[0] : 0; }
  /** From the eye through this place of the picture (pixels of the page) far into the world, in the physics' axes. */
  lineAt(x: number, y: number): { from: number[]; to: number[] } {
    const el = this.renderer.domElement, eye = this.camera.position, p = new THREE.Vector3(x / el.clientWidth * 2 - 1, 1 - y / el.clientHeight * 2, 0.5).unproject(this.camera).sub(eye).normalize().multiplyScalar(130).add(eye);
    return { from: [eye.x, -eye.z, eye.y], to: [p.x, -p.z, p.y] };
  }
  /** Where a place of the physics is in the picture, in pixels of the page. */
  spotOf([x, y, z]: number[]): [number, number] | undefined { const p = new THREE.Vector3(x, z, -y).project(this.camera), el = this.renderer.domElement; return p.z > 1 ? undefined : [(p.x + 1) / 2 * el.clientWidth, (1 - p.y) / 2 * el.clientHeight]; }
  private crew = new DummyView(ORDER.inside);
  /** The crash test dummies, after `update`. */
  setDummies(d: Float32Array | undefined, cramped: boolean[] = []) { this.crew.cramped = cramped; this.crew.headless = this.seat && !this.flight; this.crew.set(d); }
  markDummies(on: boolean) { this.crew.marked = on; }
  /** Windows that heads went through: the pane nearest to each place. */
  setPanes(all: Window[] | undefined) {
    for (const w of all ?? []) {
      const skin = this.cars[w.car]?.skin; if (!skin || w.car >= this.count) continue; let best = -1, least = Infinity;
      skin.meshes.forEach((m, i) => { if (m.kind === 'glass') for (let v = 0; v < m.rest.length; v += 3) { const d = (m.rest[v] - w.at[0]) ** 2 + (m.rest[v + 1] - w.at[1]) ** 2 + (m.rest[v + 2] - w.at[2]) ** 2; if (d < least) { least = d; best = i; } } });
      if (best >= 0) { skin.breakPane(best, 1, w.cracked!); if (w.open !== undefined) skin.breakPane(best, 2, w.open); }
    }
  }
  private holes = new HoleView(ORDER.glass - 0.5, SUN);
  /** Shows every hole there is at this time, after `update` and `updateTraffic`. */
  setHoles(log: HoleLog, time: number) {
    if (!log.cars.size && !this.cars.some(c => c.holes?.of) && !this.real.some(c => c.holes?.of)) return;
    this.holes.update([...this.cars.map((view, k) => ({ view, key: `c${k}`, on: k < this.count })), ...this.real.map(view => ({ view, key: view.use ?? '', on: !!view.use }))], log, time, this.renderer.domElement.height);
  }
  get markHoles() { return this.holes.marked; }
  set markHoles(on: boolean) { this.holes.marked = on; }
  /** The free camera goes close to these places, on the side they were hit from. */
  lookAtHoles(key: string, holes: { at: number[]; from: number[]; born: number }[]) {
    const i = +key.slice(1), c = /^c\d+$/.test(key) ? this.cars[i] : this.real.find(r => r.use === key), mid = new THREE.Vector3();
    // The middle one along each axis: a door that was thrown 50 m away must not pull the camera off the wreck.
    const a = c?.holes?.mesh.visible ? c.holes.mesh.geometry.attributes.mid : undefined, middle = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1];
    const list = a ? Array.from({ length: c!.holes!.mesh.geometry.instanceCount }, (_, k) => [a.getX(k), a.getY(k), a.getZ(k)]) : holes.map(h => h.at);
    mid.set(middle(list.map(p => p[0])), middle(list.map(p => p[2])), -middle(list.map(p => p[1])));
    this.setFlying(true); if (!this.flight) return;
    const away = new THREE.Vector3(this.carAt.x - mid.x, 0, this.carAt.z - mid.z); if (away.length() < 3) away.set(0.6, 0, 1); away.setLength(4.4);
    const burst = holes.find(h => h.born >= 0)?.from, side = burst && new THREE.Vector3(burst[0] - mid.x, 0, -burst[1] - mid.z), far = side?.length() ?? 0; // where it burst, if that was beside the car: there might be a wall behind it
    if (side && far > 1.8) away.copy(side).setLength(Math.max(2.4, Math.min(4.4, far - 0.4)));
    this.camera.position.copy(mid).add(away); this.camera.position.y = Math.max(mid.y + 1.6, this.groundHeight(this.camera.position.x, -this.camera.position.z, this.camera.position.y) + 0.8);
    const d = mid.clone().sub(this.camera.position).normalize(); this.flight.yaw = Math.atan2(d.z, d.x); this.flight.pitch = Math.asin(d.y);
  }
  /** m from the camera. */
  awayFrom([x, y, z]: number[]) { return this.camera.position.distanceTo(new THREE.Vector3(x, z, -y)); }
  /** How high the ground is there. */
  private groundHeight(x: number, y: number, z?: number) { return this.park && this.land ? (this.land.city ? levelAt(this.land, x, y, z) : groundAt(this.land.height, x, y, [0, 0, 0])[0]) : this.preset?.yard ? yardAt(buildYard(), x, y)[0] : 0; }
  /** Finds out where the player's gun is and where it points, for the cameras. */
  private lookAlong(c: CarView, pos: Float32Array) {
    const { car } = c.model, g = this.gun; if (!car.tank) { g.of = undefined; return; }
    if (g.of !== car) { const at = new Map(car.nodes.map((n, i) => [n.id, i * 3])), on = car.nodes.flatMap((n, i) => (n.part === 'turret' ? [i * 3] : [])); g.of = car; g.ends = [at.get(car.tank.front)!, at.get(car.tank.back)!]; g.nodes = on; g.middle = [0, 2].map(k => on.reduce((s, i) => s + car.nodes[i / 3].pos[k], 0) / on.length); }
    const [f, b] = g.ends; g.at.set(0, 0, 0); for (const i of g.nodes) { g.at.x += pos[i]; g.at.y += pos[i + 2]; g.at.z -= pos[i + 1]; } g.at.divideScalar(g.nodes.length);
    g.dir.set(pos[f] - pos[b], pos[f + 2] - pos[b + 2], pos[b + 1] - pos[f + 1]).normalize(); g.flat.set(g.dir.x, 0, g.dir.z).normalize();
    const n = this.tanks?.[this.focus]; g.line.copy(g.dir); // the sight has its own steady mirror: it shows where the gun should point, not how the barrel swings
    if (n && !n[T.dead]) { const up = n[T.height], way = n[T.bearing]; this.steadied.set(Math.cos(up) * Math.cos(way), Math.sin(up), -Math.cos(up) * Math.sin(way)); if (this.steadied.dot(g.dir) > 0.995) g.line.copy(this.steadied); }
  }
  private steadied = new THREE.Vector3();
  /** A place on the turret, given in the tank's own axes as it was built. */
  private onTurret([x, y, z]: readonly number[]) { const g = this.gun, right = new THREE.Vector3(-g.flat.z, 0, g.flat.x); return g.at.clone().addScaledVector(g.flat, x - g.middle[0]).addScaledVector(right, -y).add(new THREE.Vector3(0, z - g.middle[1], 0)); }
  private steam = new Steam();
  /** Mud and sand: what the wheels have pressed, and what they throw up. */
  readonly ruts = new Ruts(); private spray = new Spray(7); get rutted() { return this.extras?.rough?.ruts.count ?? 0; }
  /** 1 mud, 2 sand, and how far wheels have pressed the ground there. */
  private soft(x: number, y: number) { const p = placeIn(this.land!, x, y); return p.land.soft ? softAt(p.land, p.x, p.y) : 0; }
  private pressed(x: number, y: number) { const { dx, dy } = this.extras!.at; return this.ruts.press(x - dx, y - dy); }
  readonly tireMarks = new TireMarks(ORDER.marks + 0.5); readonly mudMarks = new TireMarks(ORDER.marks + 0.45, 'vec3(.07, .04, .023)');
  /** What sticks to the tires of the player's cars. */
  private soilTires(soil: Float32Array) {
    this.cars.slice(0, this.count).forEach((c, k) => c.tracks || c.wheels.forEach((w, i) => { if (i > 3) i = i % 2 + 2; w.group.traverse(o => { const m = o as THREE.Mesh; if (m.material === rubber) { m.material = soiledTire(); } const s = (m.material as THREE.Material | undefined)?.userData?.soil; if (s) s.value = soil[k * 4 + i] ?? 0; }); }));
  }
  /** Tires full of mud leave some of it on firm ground. From every state of the physics, like the black marks. */
  layMud(s: { stats: { time: number }; pos: Float32Array; soil?: Float32Array }) {
    if (!s.soil || !this.land) return; let at = 0; const m = this.mudMarks;
    for (const [k, c] of this.cars.slice(0, this.count).entries()) {
      if (!c.tracks) c.wheels.forEach((w, i) => {
        if (i > 3) return; const r = w.right + at, l = w.left + at, x = (s.pos[r] + s.pos[l]) / 2, y = (s.pos[r + 1] + s.pos[l + 1]) / 2, own = c.model.car.wheels[i], low = (s.pos[r + 2] + s.pos[l + 2]) / 2 - own.radius * (c.model.tires?.tall ?? 1), much = s.soil![k * 4 + i]; let ax = s.pos[l] - s.pos[r], ay = s.pos[l + 1] - s.pos[r + 1]; const n = Math.hypot(ax, ay) || 1; ax /= n; ay /= n;
        const ground = much > 0.04 ? this.groundHeight(x, y) : 0; m.lay(`m${k}-${i}`, '', s.stats.time, x, y, ground + 0.014, own.width * (c.model.tires?.wide ?? 1) / 2, ax, ay, much > 0.04 && low - ground < 0.06 && !this.soft(x, y) ? 1.1 + 4.4 * much : 0);
      });
      at += c.model.car.nodes.length * 3;
    }
    m.flush();
  }
  /** What the tires leave on the road. `dark`: how well this ground takes it. From every state of the physics, not only those that are drawn. */
  layMarks(s: { stats: { time: number }; pos: Float32Array; skids?: Float32Array; slots: SlotState[] }, dark: number) {
    const m = this.tireMarks, one = (c: CarView, pos: Float32Array, at: number, skids: Float32Array, o: number, id: string, key: string) => {
      const size = c.model.tires;
      c.wheels.forEach((w, i) => {
        const r = w.right + at, l = w.left + at, x = (pos[r] + pos[l]) / 2, y = (pos[r + 1] + pos[l + 1]) / 2, slides = (skids[o + i] ?? 0) * dark; let ax = pos[l] - pos[r], ay = pos[l + 1] - pos[r + 1]; const n = Math.hypot(ax, ay) || 1; ax /= n; ay /= n;
        const own = c.model.car.wheels[i], low = (pos[r + 2] + pos[l + 2]) / 2 - own.radius, ground = this.groundHeight(x, y, low + own.radius);
        m.lay(id + i, key, s.stats.time, x, y, (low - ground > 0.12 ? low : ground) + 0.012, 0.1 * (size?.wide ?? 1), ax, ay, slides);
      });
    };
    let at = 0; const total = this.cars.slice(0, this.count).reduce((n, c) => n + c.model.car.nodes.length * 3, 0);
    if (s.skids && total === s.pos.length) this.cars.slice(0, this.count).forEach((c, k) => { if (!c.tracks) one(c, s.pos, at, s.skids!, k * 4, `c${k}-`, ''); at += c.model.car.nodes.length * 3; });
    if (this.crowd) for (const q of s.slots) { const c = this.real[q.slot]; if (c && q.skids && q.pos.length === c.model.car.nodes.length * 3) one(c, q.pos, 0, q.skids, 0, `s${q.slot}-`, q.use); }
    m.flush();
  }
  /** What wheels throw up. For every picture, also in the replay. `spin` and `skids`: four per car. */
  throwMud(time: number, s: { stats: { time: number }; pos: Float32Array; spin: number[]; soil?: Float32Array }, was: { stats: { time: number }; pos: Float32Array; spin: number[] }, reverse: boolean[]) {
    if (!this.extras?.rough || !this.park) return; const list: Parameters<Spray['update']>[1] = [], dt = s.stats.time - was.stats.time; let at = 0; if (s.soil) this.soilTires(s.soil);
    for (const [k, c] of this.cars.slice(0, this.count).entries()) {
      const { wheels, nodes } = c.model.car, f = at + c.frame[0], b = at + c.frame[1], dx = s.pos[f] - s.pos[b], dy = s.pos[f + 1] - s.pos[b + 1], n = Math.hypot(dx, dy) || 1, ahead = [dx / n, dy / n];
      c.wheels.forEach((w, i) => { if (i > 3) return; const r = w.right + at, l = w.left + at, x = (s.pos[r] + s.pos[l]) / 2, y = (s.pos[r + 1] + s.pos[l + 1]) / 2, here = this.soft(x, y), sticks = s.soil?.[k * 4 + i] ?? 0, on = here || (sticks > 0.12 ? 1 : 0); if (!on) return; const radius = wheels[i].radius * (c.model.tires?.tall ?? 1), z = (s.pos[r + 2] + s.pos[l + 2]) / 2 - radius, ground = this.groundHeight(x, y) - this.pressed(x, y); if (z > ground + 0.1) return;
        const v = dt > 0 ? ((s.pos[r] - was.pos[r]) * ahead[0] + (s.pos[r + 1] - was.pos[r + 1]) * ahead[1]) / dt : 0, turned = (s.spin[k * 4 + i] ?? 0) - (was.spin[k * 4 + i] ?? 0), tread = dt > 0 ? Math.min(30, Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned))) * radius / dt) : 0, slides = Math.min(14, Math.max(0, tread - Math.abs(v) - 0.3)), much = 2.5 * slides + 1.1 * Math.max(0, tread - 1.5); if (much < 0.5) return; const back = v < -0.5 && slides < 1 ? 1 : reverse[k] ? 1 : -1;
        list.push({ id: `${k}-${i}`, at: [x + ahead[0] * back * radius * 0.7, y + ahead[1] * back * radius * 0.7, z + 0.12], dir: [ahead[0] * back, ahead[1] * back], v: 1.2 + 0.55 * slides + 0.3 * tread, many: here ? Math.min(130, much * (on === 1 ? 7 : 4)) : Math.min(60, sticks * 3.5 * Math.max(0, tread - 2)), /* on firm ground it flies off the tires */ sand: on === 2 }); });
      at += nodes.length * 3;
    }
    this.spray.update(time, list, (x, y) => this.groundHeight(x, y) - 0.3, this.renderer.domElement.height);
  }
  // ---- fuel: what runs out of a torn tank, and the hose of a pump
  private spill = new Spill(ORDER.marks + 0.4); private hoses = [new Hose(ORDER.obstacles), new Hose(ORDER.obstacles)]; private pumps?: { land: Land; all: Stations }; private hung = new WeakMap<CarFile, number[]>();
  get wet() { return this.spill.quads; }
  /** Where a car leaks: under its tank, which goes along with the nodes around it. */
  private leakOf(car: CarFile, pos: Float32Array, from: number): number[] {
    let l = this.hung.get(car); if (!l) { const { at, half } = placeOfTank(car); l = car.nodes.map((n, i) => ({ i, d: n.part === 'body' || n.part === 'frame' ? Math.hypot(...n.pos.map((v, k) => v - at[k] + (k === 2 ? half[2] : 0))) : 9 })).sort((a, b) => a.d - b.d).slice(0, 8).map(n => n.i); this.hung.set(car, l); }
    const at = [0, 0, 0]; let low = Infinity; for (const i of l) { for (let k = 0; k < 3; k++) at[k] += pos[from + i * 3 + k] / l.length; low = Math.min(low, pos[from + i * 3 + 2]); } at[2] = Math.min(at[2], low + 0.04); return at;
  }
  /** What has run out lies on the ground. From every state of the physics, not only those that are drawn. */
  layFuel(s: { stats: { time: number }; pos: Float32Array; fuel?: (FuelState | undefined)[]; leaks?: Float32Array; slots: SlotState[] }) {
    const now = new Set<string>(); for (let i = 0; s.leaks && i < s.leaks.length; i += 2) { // everybody else who was hit
      const k = s.leaks[i], slot = s.slots.find(o => o.slot === k - this.count), c = k < this.count ? this.cars[k] : this.real[k - this.count], pos = k < this.count ? s.pos : slot?.pos; if (!c || !pos) continue;
      this.runsOut(c, k, pos).forEach(([x, y, z], side) => { const id = `o${k}${side ? 'r' : ''}`; now.add(id); this.spill.lay(id, slot?.use ?? '', s.stats.time, x, y, z, s.leaks![i + 1] / 2, (px, py, pz) => this.groundHeight(px, py, pz)); });
    }
    for (const id of this.leaking) if (!now.has(id)) this.spill.lay(id, '', s.stats.time, 0, 0, 0, 0, () => 0); this.leaking = now;
    let from = 0; for (let k = 0; k < 2 && k < this.count; k++) { const car = this.cars[k]?.model.car; if (!car) break; const rate = s.fuel?.[k]?.drips ?? 0, [x, y, z] = rate ? this.leakOf(car, s.pos, from) : [0, 0, 0]; if (!now.has(`o${k}`)) this.spill.lay(`c${k}`, '', s.stats.time, x, y, z, rate, (px, py, pz) => this.groundHeight(px, py, pz)); from += car.nodes.length * 3; }
    this.spill.flush();
  }
  /** From a car that nobody drives here it runs out near both sides, where one sees it. */
  private runsOut(c: CarView, k: number, pos: Float32Array) { const from = k < this.count ? this.offsetOf(k) : 0, at = this.leakOf(c.model.car, pos, from), [f, b] = c.frame, hx = pos[from + f] - pos[from + b], hy = pos[from + f + 1] - pos[from + b + 1], l = (Math.hypot(hx, hy) || 1) / 0.6, x = hy / l, y = hx / l; return [[at[0] - x, at[1] + y, at[2]], [at[0] + x, at[1] - y, at[2]]]; }
  private leaking = new Set<string>();
  /** Where the positions of this car begin. */
  private offsetOf(k: number) { let from = 0; for (let i = 0; i < k; i++) from += this.cars[i].model.car.nodes.length * 3; return from; }
  /** Drops in the air and hoses, after `update`. `others`: what cars lose that nobody drives here, see `leaks` in fire.ts. */
  setFuel(fuel: (FuelState | undefined)[] | undefined, time: number, pos: Float32Array, others?: Float32Array) {
    const leaks: { at: number[]; rate: number; floor: number }[] = []; let from = 0;
    for (let i = 0; others && i < others.length; i += 2) {
      const k = others[i], c = k < this.count ? this.cars[k] : this.real[k - this.count], p = k < this.count ? pos : this.roofs[k - this.count]; if (!c || !p) continue;
      for (const at of this.runsOut(c, k, p)) if (Math.hypot(at[0] - this.camera.position.x, at[1] + this.camera.position.z) < 45) leaks.push({ at, rate: others[i + 1] / 2, floor: this.groundHeight(at[0], at[1], at[2]) });
    }
    for (let k = 0; k < 2 && k < this.count; k++) {
      const car = this.cars[k]?.model.car, f = fuel?.[k], hose = this.hoses[k]; if (!car) break;
      if (f && f.drips > 1e-5) { const at = this.leakOf(car, pos, from); leaks.push({ at, rate: f.drips, floor: this.groundHeight(at[0], at[1], at[2]) }); }
      if (f?.on && f.pump >= 0 && this.land) {
        if (this.pumps?.land !== this.land) this.pumps = { land: this.land, all: new Stations(this.land) }; const p = this.pumps.all.pumps[f.pump];
        if (p) { const [cap, over] = inlets(car).map(i => [0, 1, 2].map(q => pos[from + i * 3 + q])).sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.y) - Math.hypot(b[0] - p.x, b[1] - p.y)), out = [cap[0] - over[0], cap[1] - over[1]], n = Math.hypot(out[0], out[1]) || 1; hose.set([p.x, p.y, p.z], cap.map((v, q) => v + (q < 2 ? out[q] / n * 0.07 : 0)), [out[0] / n, out[1] / n], this.groundHeight(cap[0], cap[1], cap[2])); } else hose.hide();
      } else hose.hide();
      from += car.nodes.length * 3;
    }
    this.spill.fall(time, leaks);
  }
  // ---- fire, see fire.ts
  private fires = new FireView(ORDER.marks + 0.45); private charred = new Map<CarView, number>(); private spots = new WeakMap<CarFile, number[]>();
  private readonly ash = new THREE.MeshLambertMaterial({ color: '#1b1918', side: THREE.DoubleSide }); private readonly gone = new THREE.MeshBasicMaterial({ visible: false });
  get flames() { return this.fires.loud; }
  /** Places all over a car from which flames come, the nearest to the tank first. */
  private spotsOf(car: CarFile) {
    let l = this.spots.get(car); if (l) return l; const { at } = placeOfTank(car), all = car.nodes.map((n, i) => ({ i, p: n.pos, d: Math.hypot(...n.pos.map((v, k) => v - at[k])) })).filter((_, i) => !/^(wheel|engine|ballast)/.test(car.nodes[i].part)), far = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k])), first = all.reduce((a, b) => (b.d < a.d ? b : a)), chosen = [first];
    while (chosen.length < Math.min(17, all.length)) chosen.push(all.reduce((best, n) => { const d = Math.min(...chosen.map(c => far(c.p, n.p))); return d > best[1] ? [n, d] as [typeof n, number] : best; }, [all[0], -1] as [typeof first, number])[0]); // as far from each other as can be
    this.spots.set(car, l = chosen.sort((a, b) => a.d - b.d).map(n => n.i)); return l;
  }
  /** Everything that burns, after `update` and `updateTraffic`. `pos`: of the player's cars. */
  setFire(list: Float32Array | undefined, time: number, pos: Float32Array, vx: number, vy: number) {
    const black = new Map<CarView, number>(), view = (k: number) => (k < this.count ? this.cars[k] : this.real[k - this.count]); if (list) for (let i = 0; i < list[0]; i++) { const c = view(list[1 + i * BODY]); if (c && list[3 + i * BODY] > 0) black.set(c, list[3 + i * BODY]); }
    for (const c of [...this.charred.keys()]) if (!black.has(c)) this.blacken(c, 0); for (const [c, v] of black) this.blacken(c, v);
    const { x, y, z } = this.camera.position; this.fires.update(list, time, k => {
      const c = view(k); if (!c) return; const from = k < this.count ? this.offsetOf(k) : 0, p = k < this.count ? pos : this.roofs[k - this.count]; if (!p) return;
      const { car } = c.model, spots = this.spotsOf(car).map(i => [p[from + i * 3], p[from + i * 3 + 1], p[from + i * 3 + 2]]), f = from + c.frame[0], b = from + c.frame[1]; return { spots, middle: [(p[f] + p[b]) / 2, (p[f + 1] + p[b + 1]) / 2, (p[f + 2] + p[b + 2]) / 2], v: k ? [0, 0] : [vx, vy] } satisfies Burning;
    }, (px, py, pz) => this.groundHeight(px, py, pz + 0.5), [x, -z, y], this.renderer.domElement.height, this.plain);
  }
  // ---- the water cannon and the blue lamps of a fire truck, see water.ts
  private water = new WaterView(); private feet = new WeakMap<CarFile, { on: number[]; at: number[] }>();
  get spraying() { return this.water.loud; }
  /** Which way the camera looks on the map, rad. */
  get bearing() { const d = this.camera.getWorldDirection(new THREE.Vector3()); return Math.atan2(-d.z, d.x); }
  /** After `update`, between two snapshots. `time`: of the picture. */
  setWater(a: { water?: (WaterState | undefined)[]; brigade?: BrigadeState }, b: { water?: (WaterState | undefined)[]; brigade?: BrigadeState; stats: { time: number } }, u: number, time: number, pos: Float32Array) {
    const trucks: Parameters<WaterView['update']>[0] = [], add = (s: WaterState, was: WaterState | undefined, foot: THREE.Vector3, up: THREE.Vector3, lamps: number[][]) => trucks.push({ state: was ? { ...s, way: blendAngle(was.way, s.way, u), up: was.up + (s.up - was.up) * u, v: was.v + (s.v - was.v) * u } : s, now: s.t + time - b.stats.time, foot, up, lamps });
    b.water?.forEach((s, k) => {
      const c = this.cars[k]; if (!s || !c || !hasCannon(c.model.vehicle)) return; const M = this.footOf(c.model.car, pos, this.offsetOf(k)); if (M) add(s, a.water?.[k], M[0], M[1], this.lampsOf(c));
    });
    // The fire brigade's truck, which is one of the traffic: either made of beams or gliding along.
    const g = b.brigade, crowd = this.town?.crowd, t = g && crowd?.group.visible ? crowd.one(g.car, FIRETRUCK) : undefined; this.engine = undefined;
    if (g && t && Number.isFinite(t.p[0] + t.p[3])) {
      const w = a.brigade?.n === g.n ? a.brigade.water : undefined, real = this.roofs[t.slot], c = this.real[t.slot]; this.engine = { x: t.p[0], y: t.p[1], siren: g.water.lights === 2, blue: g.water.lights > 0 };
      const M = real && c && this.footOf(c.model.car, real, 0); if (M) add(g.water, w, M[0], M[1], this.lampsOf(c)); else if (t.slot < 0) {
        const X = new THREE.Vector3(t.p[3], t.p[4], t.p[5]).normalize(), Z = new THREE.Vector3(t.p[6], t.p[7], t.p[8]), Y = Z.clone().cross(X).normalize(), T = new THREE.Matrix4().makeBasis(X, Y, Z.crossVectors(X, Y)).setPosition(t.p[0], t.p[1], t.p[2]), model = this.town!.real[SLOT_KINDS.indexOf(FIRETRUCK)];
        add(g.water, w, new THREE.Vector3(...CANNON.at).applyMatrix4(T), Z, model ? this.lampsOf(model, T) : []);
      }
    }
    const { x, y, z } = this.camera.position; this.water.update(trucks, (px, py, pz) => this.groundHeight(px, py, pz), [x, -z, y], this.renderer.domElement.height, this.plain);
  }
  /** Where the fire brigade's truck is, if one is out. */
  engine?: { x: number; y: number; siren: boolean; blue: boolean };
  /** Where the foot of the cannon is on a truck whose nodes begin at `from` in `pos`, and which way is up there. */
  private footOf(car: CarFile, pos: Float32Array, from: number): [THREE.Vector3, THREE.Vector3] | undefined {
      const at = (i: number) => new THREE.Vector3(pos[from + i * 3], pos[from + i * 3 + 1], pos[from + i * 3 + 2]); let f = this.feet.get(car); if (!f) { // three nodes of the roof around its foot carry it
        const all = car.nodes.map((n, i) => ({ i, p: n.pos })).filter(n => Math.abs(n.p[2] - CANNON.at[2] + 0.3) < 0.2 && Math.abs(n.p[0] - CANNON.at[0]) < 2).sort((p, q) => Math.hypot(p.p[0] - CANNON.at[0], p.p[1]) - Math.hypot(q.p[0] - CANNON.at[0], q.p[1])), [p, q] = all, r = all.find(n => Math.abs((q.p[0] - p.p[0]) * (n.p[1] - p.p[1]) - (q.p[1] - p.p[1]) * (n.p[0] - p.p[0])) > 0.15)!;
        const v = (n: typeof p) => new THREE.Vector3(...n.p as [number, number, number]), M = this.triad(v(p), v(q), v(r)); f = { on: [p.i, q.i, r.i], at: new THREE.Vector3(...CANNON.at).applyMatrix4(M.invert()).toArray() }; f.at.push(...new THREE.Vector3(0, 0, 1).transformDirection(M).toArray()); this.feet.set(car, f);
      }
      const M = this.triad(at(f.on[0]), at(f.on[1]), at(f.on[2])); if (!Number.isFinite(M.elements[12] + M.elements[0])) return;
      return [new THREE.Vector3(f.at[0], f.at[1], f.at[2]).applyMatrix4(M), new THREE.Vector3(f.at[3], f.at[4], f.at[5]).transformDirection(M)];
  }
  // ---- the doors of buses, see doors.ts
  private calls: number[][] = []; private gates: { key: string; way: number; x: number; y: number }[] = [];
  /** Before `update`: what the doors of the drivers' buses do, and those of the traffic, which open at the stops. `t`: the time of the picture, s. */
  setDoors(doors: (Doors | undefined)[] | undefined, visits: Float64Array | undefined, t: number) {
    this.gates.length = this.calls.length = 0;
    this.cars.forEach((c, k) => { if (c.model.vehicle !== 'bus') return; const d = doors?.[k], m = this.middles[k]; c.skin.doors = [ajar(d, t, 0), ajar(d, t, 1)]; if (m) this.gates.push({ key: `car${k}`, way: d && t >= d.since ? d.way : 0, x: m[0], y: m[1] }); });
    for (let o = 0; o + VISIT <= (visits?.length ?? 0); o += VISIT) { const [k, , opened, left, , x, y, heading] = visits!.subarray(o, o + VISIT); this.gates.push({ key: `stop${k}`, way: +(t >= opened && t < left), x, y }); if (t > opened && t < left + SHUTTING) this.calls.push([x, y, Math.cos(heading), Math.sin(heading), ajarBetween(opened, left, t)]); }
    for (const c of [this.crowd, this.second]) if (c) c.open = this.openAt;
  }
  private openAt = (x: number, y: number, hx: number, hy: number) => { for (const c of this.calls) if (Math.abs(c[0] - x) < 3 && Math.abs(c[1] - y) < 3 && c[2] * hx + c[3] * hy > 0.7) return c[4]; return 0; };
  /** The middle of a car and the way it looks. */
  private ends(car: CarFile, p: Float32Array) { let e = this.framed.get(car); if (!e) this.framed.set(car, e = [car.frame.front, car.frame.back].map(id => car.nodes.findIndex(n => n.id === id) * 3)); const [a, b] = e, x = p[a] - p[b], y = p[a + 1] - p[b + 1], l = Math.hypot(x, y) || 1; return [(p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2, x / l, y / l]; }
  private framed = new WeakMap<CarFile, number[]>();
  /** The doors within hearing: whether they are told to open, how near they are, 0 to 1, and from which side they are heard, -1 left to 1 right. */
  doorsHeard() { const e = this.ear; return this.gates.flatMap(g => { const dx = g.x - e.x, dy = g.y - e.y, d = Math.hypot(dx, dy); return d < 45 ? [{ key: g.key, way: g.way, near: (1 - d / 45) / (1 + (d / 9) ** 1.4), pan: Math.max(-0.8, Math.min(0.8, (dx * e.rx + dy * e.ry) / Math.max(4, d))) }] : []; }); }
  /** How far the doors of the drivers' buses stand open, and at how many stops a bus has its doors open, for tests. */
  get doorsShown() { return [...this.cars.flatMap(c => (c.model.vehicle === 'bus' && c.body.parent ? [Array.from(c.skin.doors, v => v.toFixed(1)).join('/')] : [])), this.calls.length].join(' '); }

  // ---- the indicators and brake lights, see signals.ts
  private signals = new SignalView(); private behind: number[] = []; // which car each trailer hangs on
  /** After `update` and `updateTraffic`, `t`: the time of the picture, s. `brakes`: which of the cars brake. A trailer goes along with its car while it hangs on it, and a burnt-out car has no lamps left. Says whether the indicators of the player's car are alight. */
  setSignals(s: (Signal | undefined)[] | undefined, t: number, hitched?: boolean[], brakes?: boolean[]): boolean {
    const list: Parameters<SignalView['update']>[0] = [];
    for (let k = 0; k < this.count - this.behind.length; k++) {
      const c = this.cars[k], red = !!brakes?.[k], dead = (this.charred.get(c) ?? 0) > 0.35, on = !dead && alight(s?.[k], t), [left, right] = sides(on ? s![k]!.way : 0);
      c?.inside?.arrows.forEach((m, i) => { m.material = this.materials[(i ? right : left) ? 'arrowOn' : 'arrowOff']; }); if (dead || (!on && !red)) continue;
      if (c.body.visible) list.push({ car: c, left, right, red, trailer: false }); this.behind.forEach((b, i) => { const q = this.cars[this.count - this.behind.length + i]; if (b === k && q?.body.visible && hitched?.[i] !== false) list.push({ car: q, left, right, red, trailer: true }); });
    }
    for (const q of [this.crowd, this.second]) if (q?.group.visible) { q.clock = t; q.glow = this.signals.glow; for (const l of q.lamps()) { const c = this.real[l.slot]; if (!c?.body.visible || (this.charred.get(c) ?? 0) > 0.35) continue; const [left, right] = sides(alight(l, t) ? l.way : 0); if (left || right || l.red) list.push({ car: c, left, right, red: l.red, trailer: false }); } }
    const { x, y, z } = this.camera.position; this.signals.update(list, [x, -z, y]); return !!s?.[0] && alight(s[0], t) && !((this.charred.get(this.cars[0]) ?? 0) > 0.35);
  }
  // ---- the people inside the buses, see aboard.ts
  private people = new SeatView();
  /** Who sits in the player's bus and in those of the traffic. */
  setSeats(own: Uint8Array | undefined, buses: Uint8Array | undefined) { this.people.set(own, buses); }
  private seatsOf(c: CarView) { return c.skin.meshes.find(m => m.kind === 'anchor' && m.pane === 'seats'); }
  /** Right before the traffic is drawn. */
  private fillSeats() {
    const p = this.people, M = new THREE.Matrix4(), at = this.camera.position; p.begin(new THREE.Vector3(at.x, -at.z, at.y)); if (this.crowd) this.crowd.inside = p.any ? (k, life, seats, m) => p.theirs(k, life, seats, m) : undefined; if (!p.any) return;
    const inside = (c: CarView | undefined) => (c?.body.visible && !((this.charred.get(c) ?? 0) > 0.12) ? this.seatsOf(c) : undefined); // whoever could leaves a bus that burns
    const mine = this.cars[0]?.model.vehicle === 'bus' ? inside(this.cars[0]) : undefined; if (mine) p.mine(mine.pos, M.fromArray(mine.matrix));
    if (this.crowd?.group.visible) for (const b of this.crowd.buses()) { const s = b.slot >= 0 ? inside(this.real[b.slot]) : undefined; if (s) p.theirs(b.k, b.life, s.pos, M.fromArray(s.matrix)); }
  }
  /** How many people are drawn inside the buses: in the player's own, and in others, for tests. */
  get seatsShown() { return this.people.count.join('/'); }
  private way = new WayView(); private work = new JobView(); private queues = new StopView();
  /** The people at the bus stops at `t`, s. `vx`, `vy`: how fast the player's car goes. `job`: what somebody works on, who have people of their own. */
  setStops(visits: Float64Array | undefined, t: number, vx: number, vy: number, now: number, job?: JobState) {
    if (!this.land || !this.park) return; const { x, y, z } = this.camera.position, cars: Bump[] = [];
    if (visits) { this.middles.forEach((m, k) => { const c = this.cars[k]; if (!c) return; const s = sizeOf(c.model.vehicle); cars.push({ x: m[0], y: m[1], hx: m[3], hy: m[4], vx: k ? 0 : vx, vy: k ? 0 : vy, long: s.long + 0.6, wide: s.wide }); }); if (this.crowd?.group.visible) for (const m of this.crowd.motors('a', x, -z)) if (m.slot >= 0 && m.vehicle !== 'bus') { const s = sizeOf(m.vehicle); cars.push({ x: m.x, y: m.y, hx: m.hx, hy: m.hy, vx: 0, vy: 0, long: s.long, wide: s.wide }); } }
    this.queues.update(this.land, visits, t, cars, [x, -z, y], now, (px, py, pz) => this.groundHeight(px, py, pz), job?.kind === 'bus' ? job.bay && [job.bay.x, job.bay.y] : undefined);
  }
  get waiting() { return this.queues.count; }
  /** What a job shows: where to stop, and who waits there. `now`: ms. */
  /** The waypoint: arrows on the road and where it ends; `at`: the player's car. */
  setWay(goal: Goal | undefined, pilot: Pilot | undefined, at: number[]) { const { x, y, z } = this.camera.position; this.way.update(goal, pilot, at, [x, -z, y], (px, py, pz) => this.groundHeight(px, py, pz)); }
  setJob(s: JobState | undefined, pos: Float32Array, now: number) { const { x, y, z } = this.camera.position; this.work.update(s, [x, -z, y], [pos[0], pos[1], pos[2]], now, (px, py, pz) => this.groundHeight(px, py, pz)); }
  private triad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) { const x = b.clone().sub(a).normalize(), z = x.clone().cross(c.clone().sub(a)).normalize(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(a); }
  private lampSpots = new WeakMap<CarView, { mesh: number; on: number[]; side: number }[]>();
  /** Where the blue lamps are at the moment: 0 on the left, 1 on the right, then the place. `whole`: on an undamaged truck that stands there. */
  private lampsOf(c: CarView, whole?: THREE.Matrix4): number[][] {
    let l = this.lampSpots.get(c); if (!l) { l = []; c.shape.forEach((m, i) => { if (m.kind !== 'beacon') return; const r = c.skin.meshes[i].rest, groups = new Map<string, number[]>(); for (let v = 0; v < r.length / 3; v++) { const k = `${r[v * 3 + 1] > 0 ? 0 : 1}${Math.round(r[v * 3] / 2)}`; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(v); } for (const [k, on] of groups) l!.push({ mesh: i, on, side: Number(k[0]) }); }); this.lampSpots.set(c, l); }
    return l.map(({ mesh, on, side }) => { const m = c.skin.meshes[mesh], p = new THREE.Vector3(), q = whole ? m.rest : m.pos; for (const v of on) p.add(new THREE.Vector3(q[v * 3], q[v * 3 + 1], q[v * 3 + 2])); p.multiplyScalar(1 / on.length).applyMatrix4(whole ?? new THREE.Matrix4().fromArray(m.matrix)); return [side, p.x, p.y, p.z]; });
  }
  /** Paint blackens little by little; windows burst, and everything else is ash after a while. 0: as it was. */
  private blacken(c: CarView, v: number) {
    if (v) this.charred.set(c, v); else this.charred.delete(c); const cop = this.materials.police;
    c.meshes.forEach((m, i) => {
      const kind = c.shape[i].kind; if (kind === 'anchor') return; const burnt = kind === 'glass' ? v > 0.3 && this.gone : kind === 'paint' ? m.material !== cop && m.userData.own !== cop ? false : v > 0.5 && this.ash : v > (kind === 'lamp' || kind === 'tail' ? 0.35 : 0.48) && this.ash;
      if (kind === 'paint' && !burnt && m.material !== this.ash) { const u = (m.material as THREE.Material).userData; if (m.material !== cop) (u.char ??= { value: 0 }).value = v; } this.wearAsh(m, burnt || undefined);
    });
    for (const w of c.wheels) w.group.traverse(o => { if (o instanceof THREE.Mesh) this.wearAsh(o, v > 0.42 ? this.ash : undefined); });
  }
  private wearAsh(m: THREE.Mesh, burnt?: THREE.Material) { if (burnt) { if (m.material !== burnt) { m.userData.own = m.material; m.material = burnt; } } else if (m.userData.own) { if (m.material === this.ash || m.material === this.gone) m.material = m.userData.own; delete m.userData.own; } }
  private air = [1, 1, 1, 1];
  private cooler: { car?: CarFile; nodes: number[] } = { nodes: [] };
  /** What has broken down on the player's car, before `update`. */
  setFaults(s: Stats) {
    const air = [s.air0, s.air1, s.air2, s.air3]; if (air.some((a, k) => a !== this.air[k])) { this.air = air; if (this.cars[0]) this.cars[0].still = false; }
  }
  /** Steam and smoke, after `update`; `v` = velocity. */
  setSteam(s: Stats, pos: Float32Array) {
    const c = this.cars[0]; if (!c) return; const car = c.model.car;
    if (this.cooler.car !== car) { const at = new Map(car.nodes.map((n, i) => [n.id, i])); this.cooler = { car, nodes: [...new Set(radiator(car).flatMap(i => [at.get(car.beams[i].a)!, at.get(car.beams[i].b)!]))] }; }
    const at = [0, 0, 0], n = this.cooler.nodes; for (const i of n) for (let k = 0; k < 3; k++) at[k] += pos[i * 3 + k] / n.length; at[2] += 0.3;
    const ruined = Math.max(s.cooked, s.heat > 126 ? 0.3 : 0), boils = s.leak > 0 && s.water > 0 && s.heat > 60 ? 0.25 + 0.75 * s.leak : 0;
    this.steam.update(s.time, Math.max(boils, s.heat > 112 ? 0.5 : 0, ruined && s.heat > 100 ? 0.8 : 0), Math.min(0.85, ruined * 1.2), at, [s.vx, s.vy], this.renderer.domElement.height);
  }

  /** A flat tire lies on the road under its rim and bulges out there. `down`: towards the road, along the wheel's own axes. */
  private flatten(group: THREE.Group, air: number) {
    group.updateMatrixWorld(true);
    group.traverse(o => {
      if (!(o instanceof THREE.Mesh) || !o.userData.tire) return;
      const [radius, whole] = o.userData.tire as [number, THREE.BufferGeometry];
      if (air >= 1) { if (o.geometry !== whole) { o.geometry.dispose(); o.geometry = whole; } return; }
      if (o.geometry === whole) o.geometry = whole.clone();
      const from = whole.attributes.position, to = o.geometry.attributes.position as THREE.BufferAttribute, down = new THREE.Vector3(0, -1, 0).transformDirection(o.matrixWorld.clone().invert()); down.y = 0; down.normalize();
      const most = radius * (1 - 0.2 * (1 - air)) - 0.012, half = Math.max(...[0, 1].map(k => Math.abs(whole.attributes.position.getY(k * (from.count >> 1)))), 0.01);
      for (let i = 0; i < from.count; i++) {
        const x = from.getX(i), y = from.getY(i), z = from.getZ(i), over = Math.max(0, x * down.x + z * down.z - most);
        to.setXYZ(i, x - down.x * over, y + Math.sign(y) * Math.min(1, Math.abs(y) / half) * over * 0.55, z - down.z * over);
      }
      to.needsUpdate = true;
    });
  }

  private placeWheels(c: CarView, pos: Float32Array, spin: number[]) {
    const p = (i: number) => new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]);
    c.wheels.forEach((w, i) => {
      const r = p(w.right), l = p(w.left), axis = l.clone().sub(r).normalize();
      const up = p(w.top).sub(p(w.bottom)), front = up.clone().cross(axis).negate().normalize();
      up.copy(axis).cross(front).negate();
      w.group.position.copy(r).add(l).multiplyScalar(0.5);
      w.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(front, axis, front.clone().cross(axis)));
      w.group.rotateY(spin[i]); const still = w.group.children[1]; if (still) { still.quaternion.setFromAxisAngle(AXLE, -spin[i]); if (still.userData.flip) still.quaternion.multiply(FLIP); }
      if (c === this.cars[0] && !c.tracks) this.flatten(w.group, this.air[i]);
    });
  }

  get sharpness() { return `${(this.renderer.getPixelRatio() / devicePixelRatio * 100).toFixed(0)}%, ${this.plain ? 'simple' : 'full'} graphics`; }
  /** Name of the graphics card, as far as the browser tells. */
  get graphics() { return cardName(this.renderer.getContext()); }

  /** Give up looks for smoothness on slow devices: checked once a second, never raised again. */
  private adapt(now: number) {
    const gap = now - this.previous; this.previous = now;
    if (gap > 4) this.fastest = Math.min(this.fastest, gap);
    this.frames++;
    if (now - this.counted < 1000) return;
    const fps = this.frames * 1000 / (now - this.counted), stalled = now - this.counted > 4000; // hidden tab
    this.frames = 0; this.counted = now;
    if (stalled || document.hidden || this.quality !== 'auto') return;
    // Falling just short of the screen's pace already looks jerky. More than 60 is not needed.
    const target = Math.min(60, 1000 / this.fastest);
    this.slow = fps < target * 0.92 ? this.slow + 1 : 0;
    if (this.slow < 2) return; // one slow second can have any cause
    this.slow = 0;
    const ratio = this.renderer.getPixelRatio(), least = Math.min(devicePixelRatio, 1.5) * (this.plain ? 0.5 : 0.75);
    // Every change is itself a short wait, so go to the fitting sharpness at once instead of in many small steps.
    if (ratio > least + 0.01) this.renderer.setPixelRatio(Math.max(least, ratio * Math.min(0.85, Math.sqrt(fps / target))));
    else this.setSimple(true);
  }

  /** Times drawing itself, in ms per picture: as it is now, with a quarter of the pixels, and with simple graphics. */
  measure() {
    const r = this.renderer, gl = r.getContext(), one = new Uint8Array(4), ratio = r.getPixelRatio(), plain = this.plain;
    const time = () => {
      const all: number[] = [];
      for (let i = 0, end = performance.now() + 700; i < 3 || (i < 40 && performance.now() < end); i++) {
        const t = performance.now();
        r.render(this.scene, this.camera);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); // waits until the picture is really finished
        all.push(performance.now() - t);
      }
      return all.slice(1).sort((a, b) => a - b)[(all.length - 1) >> 1]; // the first one may still prepare things
    };
    const now = time();
    r.setPixelRatio(ratio / 2); const quarter = time(); r.setPixelRatio(ratio);
    this.setSimple(true); const simple = time(); this.setSimple(plain);
    this.counted = this.previous = performance.now(); this.frames = this.slow = 0;
    return { now, quarter, simple };
  }

  private roofed = 0; private room = 1; // in a parking garage: how low and close the camera is, and how much of its distance the walls leave
  /** In a parking garage the camera comes down under the ceiling and closer, and never goes through a wall. */
  private indoors(parks: CarPark[], dir: THREE.Vector3) {
    const at = this.camera.position, car = this.carAt, p = parks.find(p => car.x > p.x0 - 14 && car.x < p.x1 + 14 && -car.z > p.y0 - 14 && -car.z < p.y1 + 14); if (!p) { this.roofed = 0; this.room = 1; return; }
    const covered = (d: number) => above(p, car.x + dir.x * d, -(car.z + dir.z * d), car.y) < Infinity, under = covered(0) || covered(7) || covered(-4), quick = 1 - Math.exp(-this.sinceLast / 130); this.roofed += (+under - this.roofed) * (this.warm ? 1 : quick);
    const back = Math.hypot(at.x - car.x, at.z - car.z), far = back + (Math.min(back, 5.4) - back) * this.roofed; at.x = car.x - dir.x * far; at.z = car.z - dir.z * far; at.y += (Math.min(at.y, car.y + 0.95 - this.climb * far * 0.9) - at.y) * this.roofed; this.controls.target.y += 0.25 * this.roofed;
    const to = { x: at.x, y: at.y, z: at.z }; let free = 1; for (let k = 2; k <= 14; k++) { const t = k / 14; if (walled(p, car.x + (to.x - car.x) * t, -(car.z + (to.z - car.z) * t), car.y + (to.y - car.y) * t)) { free = (k - 1) / 14; break; } }
    this.room += (free - this.room) * (free < this.room ? 1 - Math.exp(-this.sinceLast / 60) : 1 - Math.exp(-this.sinceLast / 350)); at.set(car.x + (to.x - car.x) * this.room, car.y + (to.y - car.y) * this.room + (1 - this.room) * 0.7, car.z + (to.z - car.z) * this.room);
    if (this.roofed > 0.3) at.y = Math.min(at.y, above(p, at.x, -at.z, this.groundHeight(at.x, -at.z, at.y) + 0.6) - SLAB - 0.22);
  }
  private chaseCar() {
    const now = performance.now(), ease = this.snap ? 1 : 1 - Math.exp(-(now - this.lastFrame) / 170);
    this.sinceLast = now - this.lastFrame; this.lastFrame = now;
    if (this.flight) { this.controls.target.copy(this.camera.position).addScaledVector(this.lookingAt(), 10); return; }
    const armed = this.gun.of && !this.tanks?.[this.focus]?.[T.dead];
    if (this.seat && this.gun.of) { // through the gunner's sight
      const h = this.head, g = this.gun; if (!h.held) { const k = Math.exp(-this.sinceLast / 140); h.yaw *= k; h.pitch *= k; }
      if (this.zoomed !== this.zoom) { this.zoomed *= (this.zoom / this.zoomed) ** (1 - Math.exp(-this.sinceLast / 70)); if (Math.abs(this.zoomed / this.zoom - 1) < 0.003) this.zoomed = this.zoom; this.lens(); }
      const [ex, ey, ez] = SIGHT.eye; this.camera.position.copy(this.onTurret([ex, ey * Math.max(0, 2 - this.zoomed / ZOOMS[0]), ez])); this.gunEye.copy(this.camera.position); this.camera.up.set(0, 1, 0);
      this.controls.target.copy(this.camera.position).add(new THREE.Vector3().copy(g.line).applyAxisAngle(this.camera.up, h.yaw).add(new THREE.Vector3(0, h.pitch, 0)).multiplyScalar(10)); this.camera.lookAt(this.controls.target);
      return;
    }
    if (this.seat) {
      const c = this.cars[0], h = this.head; if (!c?.inside) return;
      const eye = this.world.matrixWorld.clone().multiply(this.frameOf(c, 'eye')), to = new THREE.Quaternion().setFromRotationMatrix(eye);
      // The head stays exactly in its place in the cabin, but turns with the car a little softly: the shaking of the road would blur everything.
      h.turn.slerp(to, h.fresh ? 1 : 1 - Math.exp(-this.sinceLast / 45)); h.fresh = false;
      if (!h.held) { const k = Math.exp(-this.sinceLast / 140); h.yaw *= k; h.pitch *= k; }
      this.camera.position.setFromMatrixPosition(eye);
      this.camera.quaternion.copy(h.turn).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(h.pitch - c.inside.cabin.look.down, h.yaw, 0, 'YXZ')));
      this.controls.target.copy(this.camera.position).add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(10));
      return;
    }
    if (this.hood && this.gun.of) { // the commander looks out of the hatch, along the gun
      const w = this.wanted, flat = w ? new THREE.Vector3(Math.cos(w.way), 0, -Math.sin(w.way)) : this.gun.flat, up = w ? Math.sin(w.up) : this.gun.dir.y;
      this.camera.position.copy(this.onTurret(SIGHT.hatch)); this.controls.target.copy(this.camera.position).addScaledVector(flat, 10); this.controls.target.y += Math.max(-1.5, Math.min(1.5, up * 6)) - 1;
      this.camera.lookAt(this.controls.target);
      return;
    }
    if (this.hood) {
      const tall = this.view1 > 1.5; // from the driver's seat of a truck or a bus, just in front of the windscreen
      this.camera.position.copy(this.carAt).addScaledVector(this.carDir, this.cars[0]?.model.vehicle === 'bus' ? 5.6 : tall ? 3.2 : 0.8); this.camera.position.y += tall ? 1.4 : 0.62 * this.view1;
      this.controls.target.copy(this.camera.position).addScaledVector(this.carDir, 10); this.controls.target.y += (this.park ? this.climb * 10 : 0) - 0.7;
      this.climb += (Math.max(-0.5, Math.min(0.5, this.rise)) - this.climb) * ease;
      this.camera.lookAt(this.controls.target);
      return;
    }
    if (!this.chase) return;
    this.snap = false;
    // Look between where the car points and where it is going, so that a slide shows as a slide.
    const speed = this.going.length(), along = speed > 0.1 ? this.going.dot(this.carDir) / speed : 1;
    const drift = 1.2 * Math.max(0, (along + 0.4) / 1.4) * Math.min(1, speed / 8);
    const way = armed ? (this.wanted ? new THREE.Vector3(Math.cos(this.wanted.way), 0, -Math.sin(this.wanted.way)) : this.gun.flat.clone()) : this.carDir.clone().addScaledVector(this.going, drift / Math.max(speed, 0.1)), turn = Math.atan2(way.z, way.x) - this.angle;
    this.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * (armed && this.wanted ? 1 - Math.exp(-this.sinceLast / 45) : ease);
    // Only the angle and a little of the distance trail behind. The car itself stays put in the picture and answers at once.
    this.back += (Math.min(speed, 45) * 0.045 - this.back) * ease;
    const dir = new THREE.Vector3(Math.cos(this.angle), 0, Math.sin(this.angle)), far = (this.camera.aspect < 1 ? 8.6 : 6.6) * Math.max(this.view1, this.towed) + this.back;
    this.camera.position.copy(this.carAt).addScaledVector(dir, -far); this.camera.position.y += 2.1 * Math.max(this.view1, this.towed);
    this.controls.target.copy(this.carAt).addScaledVector(dir, 1.5); this.controls.target.y += (Math.max(this.view1, this.towed) - 1) * 0.9;
    if (this.preset?.drag) { this.camera.position.addScaledVector(dir, -3.4); this.camera.position.y += 0.9; const side = this.carAt.z > 0.8 ? -1 : 1; this.camera.position.z += 2.9 * side; this.controls.target.z += 2.5 * side; } // both lanes in the picture
    if (this.preset?.derby) { const p = this.camera.position, r = Math.hypot(p.x, p.z), most = ARENA - 0.7; if (r > most) { p.x *= most / r; p.z *= most / r; p.y += Math.min(3, (r - most) * 0.4); } } // never behind the wall
    if (armed && this.wanted) this.controls.target.y += this.wanted.up * 0.75 * far; // up and down with the mouse
    if (this.preset?.yard) { // up the rocks it goes along too
      const high = yardAt(buildYard(), this.carAt.x, -this.carAt.z)[0] > 0.4 ? Math.max(-0.4, Math.min(0.4, this.rise * Math.max(0, dir.dot(this.carDir)))) : 0;
      this.climb += (high - this.climb) * ease * 0.4; this.camera.position.y -= this.climb * far * 0.75; this.controls.target.y += this.climb * 1.5;
    }
    if (this.park) { // on a slope the camera goes along with the hill
      this.climb += (Math.max(-0.4, Math.min(0.4, this.rise * Math.max(0, dir.dot(this.carDir)))) - this.climb) * ease * 0.6;
      this.camera.position.y -= this.climb * far * 0.75; this.controls.target.addScaledVector(dir, 6.5); this.controls.target.y += this.climb * 8 - 0.45; // look ahead, at the landscape and the next bend
      if (this.land?.city) this.indoors(this.land.city.carparks, dir);
    }
  }

  /** Draw everything once, seen or not, while the menu covers the view. Otherwise the first crash waits for the graphics card. */
  private getReady() {
    if (this.cars.some(c => c.tracks)) this.holes.prepare([...this.cars, ...this.real]);
    const hidden: THREE.Object3D[] = [], glass: THREE.Mesh[] = [];
    this.scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    for (const c of this.cars) c.meshes.forEach((m, i) => { if (c.skin.meshes[i].kind === 'glass' && m.material === this.materials.glass && i % 2) { glass.push(m); m.material = this.materials.cracked; } });
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = false;
    for (const m of glass) m.material = this.materials.glass;
  }

  render(now: number) {
    if (this.planks.children.length) this.slide(performance.now());
    if (this.preset?.yard && !this.park) this.yard?.look(this.camera.position.x, -this.camera.position.z, false);
    const el = this.renderer.domElement, w = el.clientWidth, h = el.clientHeight, r = this.renderer.getPixelRatio();
    const next = unpacked.shift(); if (next) { this.renderer.initTexture(next); awaited--; }
    if (this.warm === 2 || (this.warm === 1 && !awaited)) { this.warm--; this.getReady(); } // again once the pictures have loaded
    if (w && h && (el.width !== Math.floor(w * r) || el.height !== Math.floor(h * r))) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h; this.setFrame(w, h);
    }
    this.adapt(now);
    this.chaseCar();
    this.grid.position.set(Math.round(this.camera.position.x / 10) * 10, Math.round(-this.camera.position.z / 10) * 10, 0);
    const low = this.chase && this.roofed > 0.02 ? this.camera.position.clone() : undefined; if (!this.hood && !this.seat && !this.flight) this.controls.update(); // orbit limits would push the hood camera away
    if (low) this.camera.position.copy(low); // and that in a garage through the ceiling
    if (this.park && this.nature) {
      const at = this.camera.position;
      at.y = Math.max(at.y, this.nature.heightAt(at.x, -at.z, at.y) + (this.seat ? 0.12 : 0.7), WATER + (this.seat ? 0.1 : 0.5));
      if (this.flight) this.controls.target.copy(at).addScaledVector(this.lookingAt(), 10);
      if (!this.hood && !this.seat) this.camera.lookAt(this.controls.target);
      this.aimView();
      const jumped = this.lookedFrom.distanceTo(at) > 60; this.nature.update(at.x, -at.z, at.y, now / 1000, (x, y, z, r) => this.inView(x, y, z, r), this.warm > 0 || jumped); // after a jump: everything at once
      this.lookedFrom.copy(at);
      const d = this.camera.getWorldDirection(new THREE.Vector3()), l = Math.hypot(d.x, d.z) || 1; let still: ParkedView | undefined;
      const v = this.extras; if (v?.roadside) { const [now, was, u] = this.stirred; if (this.land!.city) v.roadside.update(at.x, -at.z, this.outside(now), this.outside(was), u); else v.roadside.update(at.x, -at.z, now, was, u); }
      if (v?.rough) v.rough.look(at.x - v.at.dx, -at.z - v.at.dy, this.warm > 0 || jumped);
      if (this.land?.city && v?.city) {
        const eye: Eye = { x: at.x, y: -at.z, z: at.y, dx: d.x, dy: -d.z, dz: d.y, half: Math.atan(Math.tan(this.camera.fov * Math.PI / 360) * this.camera.aspect) }; v.city.update(eye, now / 1000, ...this.rail, ...this.stirred);
        if (this.town && !v.parked) this.nature.group.add((v.parked = new ParkedView(this.land, this.town.crowd)).group); still = this.town?.crowd.group.visible ? v.parked : undefined; if (v.parked) v.parked.group.visible = !!still; still?.update(eye, this.rail[0].empty);
      }
      this.fillSeats(); if (this.crowd) this.crowd.draw(at.x, -at.z, d.x / l, -d.z / l, still?.near); this.second?.draw(at.x, -at.z, d.x / l, -d.z / l); this.people.end();
      this.hideUnseen();
    } else if (this.preset?.yard && !this.seat && !this.hood && !this.flight) {
      // Over the stones behind the car, and high enough to see it over those in between. It rises before it gets there, so that it does not jump.
      const at = this.camera.position, to = this.carAt, yard = buildYard(), high = (x: number, z: number) => yardAt(yard, x, -z)[0];
      let want = 0; for (let k = 0; k < 8; k++) { const u = k / 10 - 0.2, g = high(at.x + (to.x - at.x) * u, at.z + (to.z - at.z) * u) + 0.5; want = Math.max(want, (g - at.y - Math.max(0, u) * (to.y + 0.6 - at.y)) / (1 - Math.max(0, u))); }
      this.lifted += (Math.min(want, 4) - this.lifted) * (1 - Math.exp(-this.sinceLast / (want > this.lifted ? 140 : 450)));
      const low = Math.max(at.y + (this.chase ? this.lifted : 0), high(at.x, at.z) + 0.25);
      if (at.y < low - 1e-3) { at.y = low; this.camera.lookAt(this.controls.target); }
    } else if (this.flight) { this.camera.position.y = Math.max(this.camera.position.y, 0.3); this.controls.target.copy(this.camera.position).addScaledVector(this.lookingAt(), 10); this.camera.lookAt(this.controls.target); }
    this.signals.flush(el.height); this.renderer.render(this.scene, this.camera);
  }
}
