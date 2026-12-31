// Turns the sedan into the vehicles of cars/vehicles.json: same body, other weight, suspension, tires, drivetrain and air.
import { isHeavy } from './garage/heavy.ts';
import list from '../../cars/vehicles.json' with { type: 'json' };
import type { CarFile } from './sim.ts';
import { relieved } from './crashbar.ts';
import { OWN } from './engine/design.ts';
import { engineFor } from './engine/fit.ts';
import { ARMS, axles, KITS, rebuilt, upgrade, type Air, type Upgrades } from './upgrades.ts';

type Listed = (typeof list)[number];
/** `lightest`: the share of its weight that a point of the body keeps at least, when weight is moved to where the centre of mass should be. */
/** `carriers`: how many times stiffer its wheel carriers are, as built and on stiffer springs. */
export type Vehicle = Omit<Listed, 'body' | 'hybrid'> & { hybrid?: Record<'eMotor' | 'eTorque' | 'eFrom' | 'eStore' | 'eRegen', number>; body: Omit<Listed['body'], 'lightest' | 'carriers'> & { lightest?: number; carriers?: number[] } };
export const VEHICLES: Vehicle[] = list;
/** Which driver aids are on. */
export type Aids = 'all' | 'abs' | 'none';
/** In the order of kGrounds in physics/src/realistic.cpp. */
export const GROUNDS = ['Dry asphalt', 'Wet asphalt', 'Gravel', 'Dirt', 'Mud', 'Grass', 'Sand', 'Snow', 'Ice'];
/** The park has its own roads, so there it is weather that changes. */
export const WEATHER: [string, number][] = [['Dry', 0], ['Rain', 1], ['Snow', 7], ['Frost', 8]];
/** Share of its weight in the sedan that every part of the structure keeps: lighter ones would need smaller time steps. */
const LIGHTEST = 0.7, LINKS = 2;
/** What the player changed on a vehicle. `front`: share of the engine's force that goes to the front wheels: 1 front-, 0 rear-wheel drive. `lock`: how far the front wheels turn, degrees. `more`: see upgrades.ts. `air`: what the body parts add. */
export interface Tuning { front?: number; lock?: number; more?: Upgrades; air?: Air; /** Of a car that is owned in the career: what is left of its power, grip and brakes by wear, 1 is all. */ worn?: Worn }
export interface Worn { power: number; grip: number; brakes: number }
export interface Setup extends Tuning { vehicle: string; aids: Aids; manual: boolean }
export const LOCK = { least: 15, most: 55 };
export const standard = (v: Vehicle) => ({ front: v.drive.driveF, lock: Math.round(v.steering.steerMax * 180 / Math.PI) });
/** The differentials that go with a change of the driven wheels: a limited slip one stays, on whichever axle is driven. */
function driveOf(v: Vehicle, front = v.drive.driveF) {
  const d = v.drive;
  if (front === d.driveF) return d;
  const pre = Math.max(d.preF, d.preR), ramp = Math.max(d.rampF, d.rampR), all = front > 0 && front < 1;
  return { driveF: front, preF: front === 1 ? pre : 0, rampF: front === 1 ? ramp : 0, preR: front < 1 ? pre : 0, rampR: front < 1 ? ramp : 0, preC: all ? d.preC || 100 : 0, rampC: all ? d.rampC || 0.3 : 0 };
}
/** How far the end stops of the steering must let its rods move, m. */
export function stopOf(v: Vehicle, lock?: number, wheelbase = 2.7) {
  if (!lock) return 0.2;
  const bend = Math.tan(lock * Math.PI / 180) / wheelbase, inner = Math.atan(wheelbase * bend / Math.max(0.1, 1 - v.steering.ackermann * 0.8 * bend));
  return Math.max(0.2, 0.3 * Math.sin(Math.min(inner, 62 * Math.PI / 180)) + 0.02);
}

/** The numbers for the physics, by the names in physics/src/tune.h. */
export function tuneOf(v: Vehicle, { aids, manual, front, lock, more, air, worn }: Omit<Setup, 'vehicle'>): Record<string, number> {
  const { torque, ...engine } = v.engine, { gear, ...gearbox } = v.gearbox;
  const t = {
    real: 1, abs: +(aids !== 'none'), tc: +(aids === 'all'), esc: +(aids === 'all'), manual: +manual,
    ...(v.suspension as Record<string, number>), ...(v.tires as unknown as Record<string, number>), ...engine, ...gearbox, ...driveOf(v, front), ...(v.brakes as Record<string, number>), ...(v.steering as { steerMax: number; steerTime: number; ackermann: number }), ...(lock ? { steerMax: lock * Math.PI / 180 } : {}), ...(v.air as Record<string, number>), ...(v.hybrid as Record<string, number> | undefined),
    ...Object.fromEntries(torque.map((n, i) => [`torque${i}`, n])), gears: gear.length, ...Object.fromEntries(gear.map((n, i) => [`gear${i + 1}`, n])),
  } as unknown as Record<string, number>;
  if (more || air) upgrade(v, t, more ?? {}, air); if (worn) { for (let i = 0; i < 8; i++) t[`torque${i}`] *= worn.power; t.gripF *= worn.grip; t.gripR *= worn.grip; t.brakes *= worn.brakes; }
  return t;
}

/** The same structure with the block of another engine, and with a cage: what is heavier hangs in stronger mounts, so that it does not bounce. */
function rebuiltFrame(car: CarFile, id: string, more: Upgrades): CarFile {
  if (more.guard) { const by = new Map(relieved(car, more.guard).map(q => [q[0], q])); if (by.size) car = { ...car, beams: car.beams.map((q, i) => (by.has(i) ? { ...q, yield: by.get(i)![1] * (q.yield ?? 1), hold: by.get(i)![2] } : q)) }; }
  const arms = ARMS[more.arms ?? '']; if (arms) { // where the arms are bolted on, the frame bears more too, or it would only give way there instead
    const bolts = new Set(car.wheels.flatMap(w => w.links.map(l => car.beams[l].b))), firm = (q: CarFile['beams'][number]) => (['arm', 'steering', 'upright'].includes(q.material) ? { ...q, yield: arms.bear * (q.yield ?? 1), hold: arms.hold * (q.hold ?? 1) } : arms.bear > 1 && (bolts.has(q.a) || bolts.has(q.b)) && !['panel', 'seal', 'engineMount'].includes(q.material) ? { ...q, yield: arms.bear * (q.yield ?? 1) } : q);
    car = { ...car, beams: car.beams.map(firm), struts: car.struts.map(t => ({ ...t, break: t.break * Math.max(1, arms.hold) })) };
  }
  if (!more.own && !more.cage) return car;
  const box = isHeavy(id) ? 200 : 55, by = more.own ? Math.min(2.4, Math.max(0.6, (engineFor(id, more.own).mass + box) / (engineFor(id, OWN[id]).mass + box))) : 1, cage = more.cage === 'full' ? 2 : more.cage === 'half' ? 1.5 : 1;
  return {
    ...car, nodes: by === 1 ? car.nodes : car.nodes.map(n => (n.part === 'engine' ? { ...n, mass: n.mass * by } : n)),
    beams: car.beams.map(q => (by !== 1 && (q.material === 'engine' || q.material === 'engineMount') ? { ...q, k: by * (q.k ?? 1), yield: by * (q.yield ?? 1), damping: by * (q.damping ?? 1) } : cage !== 1 && (q.material === 'roof' || q.material === 'pillar') ? { ...q, yield: cage * (q.yield ?? 1) } : q)),
  };
}

/** The car's structure with this vehicle's weight, ride height, track, camber, toe and springs. */
export function adapt(car: CarFile, v: Vehicle, more?: Upgrades, lock?: number): CarFile {
  const plain = v;
  if (car.tank) return car; // it drives the same in both ways of handling
  const kit = KITS[more?.kit ?? '']; if (more) { v = rebuilt(v, more); car = rebuiltFrame(car, v.id, more); }
  // Wheel carriers that flex let the rear wheels steer by themselves, and at high speed the car then weaves without end.
  // The basic structure is stiffer there by itself: on its own springs half as much is enough, and with more it breaks away more suddenly in a drift.
  const racing = (more?.spring ?? 100) > 100, given = v.body.carriers?.[racing ? 1 : 0] ?? 1, carriers = racing || car.nodes.length > 600 ? given : (1 + given) / 2;
  const G = 9.81, b = v.body, at = new Map(car.nodes.map((n, i) => [n.id, i]));
  const hung = car.nodes.map(n => n.zone === 'suspension'); if (kit) { const each = axles(plain, kit) * (1 - kit.frame) / hung.filter(Boolean).length; car = { ...car, nodes: car.nodes.map((n, i) => (hung[i] ? { ...n, mass: n.mass + each } : n)) }; }
  // Portal axles: only the hub hangs lower, the carrier with its arms and its steering rod stays up at the body.
  // The arms then pull on the frame with a longer lever, so it is reinforced where they are bolted on.
  const portal = kit?.portal ?? 0, bolted = new Set(portal ? car.wheels.flatMap(w => w.links.map(l => car.beams[l].b)) : []), stout = 1 + 12 * portal, weak = ['panel', 'seal', 'arm', 'steering', 'upright', 'engineMount'], raised = new Set(portal ? car.wheels.flatMap(w => { const out = car.beams[w.links.at(-1)!]; return [w.top, w.bottom, out.a]; }) : []);
  // And it gets a chassis of its own: welded tubes between all the points an axle is bolted to, the tops of its springs too, and rails from axle to axle.
  // Sheet metal alone folds there under full braking and on landing. Its weight is a share of what the suspension type weighs.
  const spots = [0, 2].map(k => (kit?.frame ? [...new Set(car.wheels.slice(k, k + 2).flatMap(w => [...w.links.map(l => car.beams[l].b), ...car.struts.filter(t => t.a === w.top).map(t => t.b)]))] : [])), tubes: [string, string][] = spots.flatMap(s => s.flatMap((a, i) => s.slice(i + 1).map(c => [a, c] as [string, string])));
  if (kit?.frame) for (const a of spots[0]) { const p = car.nodes[at.get(a)!].pos, near = spots[1].map(c => [c, car.nodes[at.get(c)!].pos] as const).filter(([, q]) => p[1] * q[1] > 0).sort(([, q], [, r]) => Math.abs(q[1] - p[1]) * 9 + Math.abs(q[2] - p[2]) * 3 - q[0] - Math.abs(r[1] - p[1]) * 9 - Math.abs(r[2] - p[2]) * 3 + r[0])[0]; if (near) tubes.push([a, near[0]]); }
  const welded = new Set(spots.flat()), tube = kit && welded.size ? axles(plain, kit) * kit.frame / welded.size : 0, size = Math.max(1, b.mass / 2000), light = tube + Math.min(...car.nodes.filter(n => welded.has(n.id)).map(n => n.mass)), chassis = { k: Math.min(6e6 * size, 4e5 * light), damping: 90 * light, /* no stiffer than its lightest joint can follow */ yield: 2.2e6 * portal * size, break: 0.4 };
  const pos = car.nodes.map((n, i) => (hung[i] ? [n.pos[0], n.pos[1] + Math.sign(n.pos[1]) * b.track / 2, n.pos[2] - b.lift + (raised.has(n.id) ? portal : 0)] : [...n.pos]));
  for (const [k, w] of car.wheels.entries()) { // tilt the axle: with negative camber the wheels lean in at the top
    const right = at.get(w.right)!, left = at.get(w.left)!, lean = (k < 2 ? b.camberF : b.camberR) * Math.PI / 180 * Math.abs(pos[left][1] - pos[right][1]) / 2;
    const outer = Math.abs(pos[left][1]) > Math.abs(pos[right][1]) ? left : right, inner = outer === left ? right : left;
    pos[outer][2] -= lean; pos[inner][2] += lean;
    const turn = (k < 2 ? b.toeF : b.toeR) * Math.PI / 180 * Math.abs(pos[left][1] - pos[right][1]) / 2; // toe-in: the fronts of the wheels point at each other
    pos[outer][0] += turn; pos[inner][0] -= turn;
  }
  // Taller tires: the axles, and the whole car with them, stand higher.
  const tall = (more?.tireSize ?? 100) / 100, wide = (more?.tireWide ?? 100) / 100, taller = car.wheels[0].radius * (tall - 1), rims = new Set(taller ? car.wheels.flatMap(w => [w.left, w.right]) : []);
  for (const p of pos) p[2] += b.lift + taller; // the wheels stand on the ground again
  const frontX = pos[at.get(car.wheels[0].left)!][0], rearX = pos[at.get(car.wheels[2].left)!][0];
  // Weights: the body's are scaled and tilted, linearly from front to rear and from low to high, until the centre of mass is where it should be.
  const wheels = car.nodes.reduce((s, n, i) => s + (hung[i] ? n.mass : 0), 0), body = b.mass - wheels;
  const moment = (k: number) => car.nodes.reduce((s, n, i) => s + (hung[i] ? n.mass * pos[i][k] : 0), 0);
  const want = [(b.mass * (rearX + (frontX - rearX) * b.front) - moment(0)) / body, (b.mass * (b.cog + taller) - moment(2)) / body];
  const scale = body / (car.nodes.reduce((s, n) => s + n.mass, 0) - wheels), mass = car.nodes.map(n => n.mass);
  const held = new Set(car.beams.flatMap(q => (q.material === 'arm' || q.material === 'steering' ? [q.a, q.b] : [])).concat(car.name === 'buggy' || car.name === 'proto' ? car.struts.map(q => q.b) : [])); // where the suspension is bolted on
  const least = (i: number) => (held.has(car.nodes[i].id) ? 1 : b.lightest ?? LIGHTEST) * car.nodes[i].mass + (tube && welded.has(car.nodes[i].id) ? tube : 0);
  for (let round = 0; round < 40; round++) {
    let m = 0, x = 0, z = 0, xx = 0, xz = 0, zz = 0;
    car.nodes.forEach((_, i) => { if (!hung[i]) { m += mass[i]; x += mass[i] * pos[i][0]; z += mass[i] * pos[i][2]; } });
    x /= m; z /= m;
    car.nodes.forEach((_, i) => { if (!hung[i]) { const p = pos[i][0] - x, q = pos[i][2] - z; xx += mass[i] * p * p; xz += mass[i] * p * q; zz += mass[i] * q * q; } });
    const dx = (want[0] - x) * m, dz = (want[1] - z) * m, det = xx * zz - xz * xz, a = (dx * zz - dz * xz) / det, c = (dz * xx - dx * xz) / det;
    car.nodes.forEach((n, i) => { if (!hung[i]) mass[i] = Math.max(least(i), mass[i] * (1 + a * (pos[i][0] - x) + c * (pos[i][2] - z))); });
    const spare = mass.reduce((s, n, i) => s + (hung[i] ? 0 : n - least(i)), 0), bottom = mass.reduce((s, _, i) => s + (hung[i] ? 0 : least(i)), 0);
    mass.forEach((n, i) => { if (!hung[i]) { const low = least(i); mass[i] = low + (n - low) * (body - bottom) / spare; } });
  }
  // Where the springs lean far out, a hard landing would swing the arms up past them and over to the other side. Rubber blocks between the lower arm and the top of the spring end that.
  const bumps = car.wheels.flatMap(w => { const t = car.struts.find(s => s.a === w.top); if (!kit?.frame || !t) return []; const p = pos[at.get(w.bottom)!], q = pos[at.get(t.b)!], inner = pos[at.get(car.beams[w.links[0]].b)!], arm = Math.abs(p[1] - inner[1]), up = Math.min(kit.travel + 0.02, arm * 0.8), side = Math.sign(p[1]), y = inner[1] + side * Math.sqrt(arm * arm - up * up), long = (a: number, c: number) => Math.hypot(p[0] - q[0], a - q[1], c - q[2]); return [{ a: w.bottom, b: t.b, travel: long(p[1], p[2]) - long(y, p[2] + up), times: 6 * size, damping: 9000 * size }]; });
  // And one that keeps a hard knock from flipping a wheel through past its full steering lock.
  // With a stronger suspension it sits just past the lock: nothing bends any more, so a wheel would rather flip round.
  const sturdy = (ARMS[more?.arms ?? '']?.bear ?? 0) > 1, bend = lock || v.steering.steerMax * 180 / Math.PI, most = (i: number) => (!sturdy ? 1.1 : i > 1 ? (more?.tail ? (more.tail + 8) / 57.3 : 0.17) : Math.min(1.1, (bend * 1.2 + 6) / 57.3)); // rad
  if (bumps.length || sturdy) for (const [i, w] of car.wheels.slice(0, 4).entries()) { const rod = car.beams[w.links.at(-1)!], p = pos[at.get(rod.a)!], q = pos[at.get(w.bottom)!], r = pos[at.get(car.beams[w.links[2]].b)!], back = Math.hypot(p[0] - q[0], p[1] - q[1]), way = Math.sign(p[0] - q[0]), long = (a: number) => Math.hypot(q[0] + way * back * Math.cos(a) - r[0], q[1] + back * Math.sin(a) - r[1], p[2] - r[2]); bumps.push({ a: rod.a, b: car.beams[w.links[2]].b, travel: Math.max(...[-1, 1].map(s => Math.abs(long(s * most(i)) - long(0)))), times: 6 * size, damping: 3000 * size }); }
  let sum = 0, sx = 0;
  mass.forEach((n, i) => { if (!hung[i]) { sum += n; sx += n * pos[i][0]; } });
  const share = (sx / sum - rearX) / (frontX - rearX), tops = car.wheels.map(w => w.top);
  return {
    ...car, name: v.id, nodes: car.nodes.map((n, i) => ({ ...n, pos: pos[i], mass: mass[i], ...(n.shell && rims.has(n.id) ? { shell: n.shell + taller } : {}) })),
    ...(tall !== 1 || wide !== 1 || more?.tail ? { wheels: car.wheels.map((w, i) => ({ ...w, radius: w.radius * tall, width: w.width * wide, inertia: w.inertia * tall ** 3 * (0.4 + 0.6 * wide), ...(more?.tail && i > 1 && i < 4 ? { tailRod: w.links.at(-1)! } : {}) })) } : {}), // the rim stays, the tire grows
    // The full force of the tires needs stiffer links, and a heavier car stronger ones.
    beams: car.beams.map(q => (q.material === 'arm' || q.material === 'upright' || q.material === 'steering' ? { ...q, k: LINKS * (1 + 4 * portal) * (q.material === 'upright' ? carriers : 1) * (q.k ?? 1), yield: 1.2 * (1 + 10 * portal) * Math.max(1, b.mass / 1400) * (q.yield ?? 1) } : portal && (bolted.has(q.a) || bolted.has(q.b)) && !weak.includes(q.material) ? { ...q, yield: stout * (q.yield ?? 1) } : q)),
    ...(!tubes.length && bumps.length ? { added: { tubes: [], tube: chassis, stops: bumps } } : {}), ...(tubes.length ? { added: { tubes: tubes.map(([a, c]) => ({ a, b: c })), tube: chassis, stops: bumps }, materials: { ...car.materials, arm: { ...car.materials.arm, break: 2 * car.materials.arm.break, wear: 2 * (car.materials.arm.wear ?? 1) } } } : {}),
    struts: car.struts.map(t => {
      const w = tops.indexOf(t.a);
      if (w < 0) return t;
      const front = w < 2, s = v.suspension;
      const p = (id: string) => pos[at.get(id)!], long = kit && Math.hypot(...p(t.a).map((n, k) => n - p(t.b)[k])), travel = kit && Math.min(Math.max(t.travel, kit.travel), long! - 0.12);
      return { ...t, ...(kit ? { travel: travel!, break: Math.max(t.break, 1.4 * travel! / long!) } : {}), k: front ? s.springF : s.springR, damping: front ? s.compressF : s.compressR, preload: Math.round(sum * G * (front ? share : 1 - share) / 2 * 1.04) };
    }),
  };
}
export const vehicleOf = (id: string) => VEHICLES.find(v => v.id === id) ?? VEHICLES[0];
