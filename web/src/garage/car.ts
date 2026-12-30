// The beam structure of a car of forms.ts: a block-shaped car on a 0.3 m lattice shaped to the body, with suspension built from beams and
// detachable panels held on by hinges, latches and mounts. `basic` is a lighter build for slow devices.
// More kinds of the fine car, to compare: `nodes` has more points in the outer metal, `zones` has the same points but folds along set lines, `both` has the two together.
// All sizes below are the sedan's; `along`, `WIDE` and `up` turn them into those of the other cars, and `SCALE` its strength.
import type { CarFile } from '../sim.ts';
import { formOf, wheelOf } from './forms.ts';

export type Build = 'fine' | 'basic' | 'nodes' | 'zones' | 'both';
export function makeCar(id: string, KIND: Build): CarFile {
  const CAR = formOf(id), { belt, halfWidthAt, roof: ROOF, scale: SCALE, wider: WIDER } = CAR, WIDE = CAR.halfWidth / 0.88;
  const BED = CAR.bed, CAB = -0.76; // BED: a load bed begins behind this column
  const REAR = !!CAR.special?.mid, BACK = REAR ? -1 : 1, rises = CAR.special?.rises ?? (() => 0); // the engine at the rear: everything that holds it is the mirror image
  const DX = 0.3, MASS = CAR.mass, HUB_MASS = CAR.special?.hub ?? 7, G = 9.81;
  const YS = [0, 1, 2, 3, 4, 5].map(i => -0.8 + i * 0.32);
  const ZS = [0.2, 0.5, 0.8, 1.1];
  const FINE = KIND !== 'basic', DENSE = (KIND === 'nodes' || KIND === 'both') && !CAR.special, ZONES = KIND === 'zones' || KIND === 'both';
  // The fine car has twice as many layers in the front and rear, where the metal folds up, and finer panels.
  const XS = Array.from({ length: 14 }, (_, i) => -1.95 + i * DX).flatMap(x => (FINE && x < 1.94 && (x > 0.74 || x < -0.76) ? [x, x + DX / 2] : [x]));
  /** Share of a full lattice step that belongs to a layer: 1, or less where the layers are close together. */
  const thick = (x: number) => { const i = column(x); return ((XS[i + 1] ?? XS[i]) - (XS[i - 1] ?? XS[i])) / DX / (i > 0 && i < XS.length - 1 ? 2 : 1); };
  const column = (x: number) => XS.findIndex(v => Math.abs(v - x) < 0.01);
  const plan = formOf('sedan');
  const isTower = (x: number, y: number, z: number) => z > 0.7 && z < 0.9 && Math.abs(Math.abs(x) - 1.35) < 0.01 && Math.abs(Math.abs(y) - 0.48) < 0.01; // where the suspension struts push
  /** Where a lattice point really sits: the lattice is bent to follow the car's shoulder line, pillars and roof. */
  function shape(x: number, y: number, z: number, form = CAR): number[] {
    const ROOF = form.roof;
    if (z > 1) { // roof
      const t = form.bed ? (x + 0.75) / 1.2 : form.id === 'van' ? (x + 1.5) / 1.95 /* so long a roof would stand out behind */ : (x + 1.35) / 1.8;
      return [ROOF.back + 0.02 + t * (ROOF.front - ROOF.back - 0.04), y * 0.67 * (ROOF.halfWidth / 0.56), ROOF.z - 0.05];
    }
    // Keep the sides far enough inside the body to leave room for the doors and bumpers.
    const edge = (Math.abs(x) > 1.9 ? 0.64 : 0.74) + form.wider, px = form.along(x);
    if (form.special && isTower(x, y, z)) { const out = Math.sign(y) * (0.48 + Math.max(0, form.wider)); return [px, out, form.belt(px) - 0.05 + rises(px, out)]; } // under the top of the fender, else its strut would lie almost flat
    return [px, Math.abs(y) > 0.7 ? Math.sign(y) * edge : y, z > 0.7 ? form.belt(px) - 0.05 + (form === CAR ? rises(px, Math.abs(y) > 0.7 ? edge : y) : 0) : up(z, form)];
  }
  /** Heights below the shoulder line: the sedan's floor is at 0.2 and its rails at 0.5. */
  function up(z: number, form = CAR) { return form.levels[0] + (z - 0.2) * ((form.levels[1] - form.levels[0]) / 0.3); }

  type Zone = 'front' | 'cabin' | 'rear' | 'panel' | 'suspension';
  // The strengths of the front were fitted by search so that a 56 km/h wall crash follows a real one: see physics/tests/lab.test.ts.
  const materials: Record<string, { k: number; damping: number; yield: number; break: number; wear?: number }> = {
    front: { k: 5e5, damping: 60, yield: FINE ? 3465 : 3450, break: 0.35 },
    cabin: { k: 1.4e6, damping: 60, yield: FINE ? 5700 : 6500, break: 0.45 }, // holds at 56 km/h and gives way at high speed
    roof: { k: 6e5, damping: 40, yield: 1000, break: 0.6 }, // pillars and roof: thin, and they bend a long way before they tear
    engine: { k: 2.5e6, damping: 300, yield: 1e6, break: 0.5 }, // engine and gearbox: a solid block
    engineMount: { k: 3e5, damping: 300, yield: FINE ? 11200 : 11200, break: 0.16, wear: 0.16 }, // rubber and brackets: they tear after some 5 cm
    // What carries the load in a frontal crash, from the nose back: each stage is stronger than the one before.
    bumperBeam: { k: 1.2e6, damping: 60, yield: 30000, break: 0.4 },
    crashBox: { k: 8e5, damping: 60, yield: FINE ? 4500 : 1600, break: 0.6 },
    rail: { k: 1.1e6, damping: 60, yield: FINE ? 8500 : 9000, break: 0.5 },
    firewall: { k: 1.4e6, damping: 60, yield: FINE ? 11000 : 30000, break: 0.5 },
    sill: { k: 1.4e6, damping: 60, yield: 14000, break: 0.45 }, // sills and the pillar between the doors
    pillar: { k: 8e5, damping: 40, yield: 2000, break: 0.6 },
    side: { k: 8e5, damping: 60, yield: 4500, break: 0.35 },
    rear: { k: 8e5, damping: 60, yield: 7000, break: 0.35 },
    panel: { k: 1.5e5, damping: 40, yield: 500, break: 0.6 }, // sheet metal hardly springs back
    bumper: { k: 1.5e5, damping: 40, yield: FINE ? 2200 : 700, break: 0.6 },
    subframe: { k: 8e5, damping: 60, yield: FINE ? 8000 : 8800, break: 0.35 }, // carries the suspension
    arm: { k: 1.5e6, damping: 2000, yield: FINE ? 60000 : 30000, break: FINE ? 0.039 : 0.035, wear: FINE ? 0.039 : 0.035 },
    upright: { k: 1.5e6, damping: 150, yield: 120000, break: 0.5 },
    steering: { k: 1.5e6, damping: 2000, yield: 16000, break: 0.2 },
    lidHinge: { k: 2e5, damping: 30, yield: 4000, break: FINE ? 0.1 : 0.25, wear: FINE ? 0.1 : 0.3 }, // hood and trunk: they fold up before the hinges tear, finer sheet more easily so that less pull gets there
    hinge: { k: 2e5, damping: 30, yield: 6000, break: 0.35, wear: 0.4 }, // doors: the latch pops first and the door swings open
    doorLatch: { k: 2e5, damping: 30, yield: 2600, break: 0.11 },
    ...(CAR.bed && { gateLatch: { k: 2e5, damping: 30, yield: 7000, break: 0.3 } }), // it holds a tailgate up while the brakes shake a loaded bed
    seal: { k: 2e5, damping: 60, yield: 300, break: 2 }, // a shut door lies against its frame all around; that holds it in a bend, but not in a crash, and is gone once the latch springs
    latch: { k: 2e5, damping: 30, yield: 2600, break: 0.18 },
    mount: { k: 2e5, damping: 30, yield: 1800, break: 0.08 },
  };

  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  // A heavier car is built stronger in proportion, so that it folds as far in the same crash. The suspension's arms only have to hold.
  for (const [name, m] of Object.entries(materials)) {
    const more = name === 'engine' ? CAR.engine.mass / 190 : SCALE * (['front', 'rail', 'crashBox', 'bumperBeam', 'firewall'].includes(name) ? CAR.stout ?? 1 : 1);
    if (name === 'hinge' && SCALE < 1) { m.yield *= 1.3; m.break = 0.45; m.wear = 0.5; continue; } // a light car's doors are not hung on weaker hinges
    if (name === 'doorLatch' && ['sports', 'muscle'].includes(CAR.id)) { m.yield = 2000; m.break = 0.1; } // long, stiff doors in a stiff frame: their latch would never give
    if (name === 'lidHinge' && SCALE < 1) { m.yield *= 1.2; m.break = DENSE ? 0.3 : FINE ? 0.15 : 0.25; m.wear = DENSE ? 0.3 : FINE ? 0.15 : 0.3; continue; }
    if (CAR.special && (name === 'arm' || name === 'steering')) { m.k = r3(m.k * SCALE * (CAR.special.open ? 1.5 : 1)); m.damping = r3(m.damping * SCALE); m.yield *= 1.6 / SCALE; m.break = r3(m.break * (CAR.special.open ? 0.72 : 1.05) / SCALE); if (m.wear) m.wear = r3(m.wear * (CAR.special.open ? 0.72 : 1.05) / SCALE); } // bolted to lighter points, so they give more before they hold
    if (['arm', 'upright', 'steering'].includes(name)) { m.yield = Math.round(m.yield * Math.max(1, SCALE)); if (name === 'arm') for (const k of ['break', 'wear'] as const) if (SCALE > 1.2) m[k] = r3(m[k]! * (1 + (SCALE - 1) / 2)); }
    else { m.k *= more; m.damping *= more; m.yield *= more * (!CAR.special ? 1 : name === 'subframe' ? 4 : ['roof', 'pillar'].includes(name) ? (CAR.special.open ? 6 : 4) : name === 'side' || (name === 'cabin' && CAR.special.open) ? 3 : name === 'panel' ? (CAR.special.open ? 0.7 : 1.3 /* carbon springs back further */) : 1.3); /* a roll cage, and a carbon cell */ if (CAR.special?.open && name === 'mount') m.break *= 2.5; /* its bumpers are bars bolted on */ if (CAR.special && name !== 'engine') { m.k *= CAR.special.soft; m.damping *= CAR.special.soft; } if (CAR.special?.open && name === 'subframe') m.k *= 1.26; /* or its wheels hop under the brakes */ for (const k of ['k', 'damping', 'yield'] as const) m[k] = Number(m[k].toPrecision(6)); }
  }

  if (!FINE && CAR.id !== 'sedan') { const m = materials.arm; m.yield *= 1.7; m.break = r3(m.break! * 1.5); if (m.wear) m.wear = r3(m.wear * 1.5); materials.subframe.yield *= 1.3; } // bolted to fewer points, which take more each
  if (CAR.bed) { materials.subframe.yield = Math.round(materials.subframe.yield * 1.6); materials.steering.yield *= 3; } // a ladder frame: without it the front wheels fold up into their arches once the nose is crushed
  // Many light points in a lid: with full stiffness they would be at the limit of what the time step can follow.
  if (DENSE && CAR.id !== 'sedan') for (const name of ['panel', 'latch', 'lidHinge'] as const) { const m = materials[name]; m.k = r3(m.k * 0.9); m.damping = r3(m.damping * 0.7); if (name === 'lidHinge') m.break = m.wear = 0.3; }
  const LARGE = ['suv', 'pickup', 'van', 'towtruck', 'muscle'].includes(CAR.id); if (LARGE && !FINE) materials.bumper.yield *= 1.5;
  const FOLD = 2.15; // makes up for the steeper braces between close layers: chosen so that both cars crush about equally far
  const nodes: { id: string; pos: number[]; mass: number; part: string; zone: Zone; radius: number }[] = [];
  const at = new Map<string, number>();
  const cell: number[][] = []; // lattice column, row and layer of each node
  const ref: number[][] = [];  // where the sedan has it: tells what a node belongs to, whatever the size of the car
  const key = (x: number, y: number, z: number) => [r3(x), r3(y), r3(z)].join();
  const find = (x: number, y: number, z: number) => at.get(key(x, y, z));
  function add(x: number, y: number, z: number, part: string, zone: Zone, weight: number) {
    cell.push([column(x), Math.round((y + 0.8) / 0.32), Math.round((z - 0.2) / DX)]);
    at.set(key(x, y, z), nodes.length); ref.push(shape(x, y, z, plan).map(r3));
    nodes.push({ id: 'n' + nodes.length, pos: shape(x, y, z).map(r3), mass: weight, part, zone, radius: 0.02 });
  }

  const hollow: number[][] = []; // where the engine sits, the lattice is empty
  for (const x of XS) for (const y of YS) for (const z of ZS) {
    if (z > 0.85 && !(x > (BED ? CAB : -1.6) && x < 0.7)) continue;
    if (BED && x < CAB && z > 0.7 && Math.abs(y) < (Math.abs(x + 1.35) < 0.31 ? 0.4 : 0.7)) continue; // open above: only the side walls and the housings of the wheels
    if (Math.abs(Math.abs(x) - 1.35) < 0.29 && Math.abs(y) > 0.7 && z < 0.75) continue; // wheel wells
    if (BACK * x > 1.1 && BACK * x < 1.6 && Math.abs(y) < 0.45 && z > 0.45 && z < 0.75) { hollow.push([column(x), Math.round((y + 0.8) / 0.32), 1]); continue; }
    const mount = (CAR.special ? Math.abs(x) : x) > 1 && Math.abs(x) < 1.7 && Math.abs(y) < 0.2 && z < 0.75 ? 2 : 1; // the subframe that carries the front suspension
    const tower = isTower(x, y, z);
    add(x, y, z, 'body', x > 0.751 ? 'front' : x < (BED ? CAB : -1.3) ? 'rear' : 'cabin', mount * (z < 0.3 ? 1.7 : z > 0.85 ? 0.6 : 1) * (tower ? (CAR.special ? 5.5 : x > 0 ? 2.4 : 1) : thick(x))); // heavy floor, light roof
  }
  const PANEL = DENSE ? 3 : FINE ? 2 : 1, PANEL_K = DENSE ? 0.4 : 0.7, PANEL_DAMPING = DENSE ? 0.25 : 0.45; // how much finer the panels are, and what that leaves for each beam: their nodes are lighter
  const PLATE = 0.25, PLATE_YIELD = 2; // reach of the reinforcement around hinges, latches and mounts, metres, and its strength
  // The bumper beam, a hand's width behind the bumper's skin. Crash boxes carry it.
  const BEAM_X = CAR.halfLength - 0.1, beamIds: number[] = [];
  for (const y of [-0.5, -0.17, 0.17, 0.5]) for (const z of [0.38, 0.52].map(z => r3(up(z)))) {
    cell.push([99, nodes.length, 0]); beamIds.push(nodes.length); ref.push([9, 9, 9]);
    nodes.push({ id: 'n' + nodes.length, pos: [BEAM_X - (Math.abs(y) > 0.3 ? 0.03 : 0), y, z], mass: 0.9, part: 'body', zone: 'front', radius: 0.02 });
  }
  const ENGINE_KG = CAR.engine.mass; // with the gearbox
  const PANEL_KG = CAR.kg;
  const panelMass = PANEL_KG.hood + PANEL_KG.trunk + 2 * CAR.doors.length * PANEL_KG.door + 2 * PANEL_KG.bumper;
  // The rest of the body is a little heavier toward the rear, so that both axles carry about the same, which the handling is tuned for.
  const MIDDLE = (CAR.axles[0] + CAR.axles[1]) / 2, BALANCE = MIDDLE + 0.03, ENGINE_X = (CAR.engine.x[0] + CAR.engine.x[1]) / 2, rest = MASS - 20 * HUB_MASS - panelMass - ENGINE_KG;
  {
    const sum = (f: (n: (typeof nodes)[0]) => number) => nodes.reduce((s, n) => s + n.mass * f(n), 0), m = sum(() => 1), x = sum(n => n.pos[0]), xx = sum(n => n.pos[0] ** 2);
    const aim = (BALANCE * MASS - ENGINE_X * ENGINE_KG) / rest, tilt = (aim * m - x) / (xx - aim * x);
    for (const n of nodes) n.mass *= 1 + tilt * n.pos[0];
  }
  const total = nodes.reduce((s, n) => s + n.mass, 0);
  for (const n of nodes) n.mass = Math.round(n.mass * rest / total * 1e4) / 1e4;

  const beams: { a: string; b: string; material: string; joint?: string; k?: number; yield?: number; damping?: number }[] = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j], A = ref[i], B = ref[j];
    const step = cell[i].map((v, k) => Math.abs(v - cell[j][k])); // join neighbours along edges and face diagonals
    if (Math.max(...step) > 1 || step[0] + step[1] + step[2] > 2) continue;
    const zones = [a.zone, b.zone];
    const underFirewall = [A, B].every(p => p[0] > 0.74 && p[0] < 1.06 && p[2] < 0.3 && Math.abs(p[1]) < 0.5); // carries the suspension's loads into the floor
    const nearAxle = underFirewall || [A, B].every(p => Math.abs(Math.abs(p[0]) - 1.35) < 0.31 && Math.abs(p[1]) < 0.5);
    const zone = (['front', 'rear', 'cabin'] as const).find(z => zones.includes(z))!;
    const [rail, wide, up] = [step[1] + step[2] === 0, step[1], step[2]], at0 = A, outerSide = [A, B].every(p => Math.abs(p[1]) > 0.6);
    const middle = (A[0] + B[0]) / 2, level = cell[i][2];
    const stage = BED && zone === 'rear' && rail && level < 2 && Math.abs(Math.abs(at0[1]) - 0.48) < 0.01 ? 'rail' // the frame under the bed
      : zone === 'front' && rail && level === 1 && Math.abs(Math.abs(at0[1]) - 0.48) < 0.01 ? (middle > 1.65 ? 'crashBox' : 'rail')
      : cell[i][0] === cell[j][0] && Math.abs(XS[cell[i][0]] - 0.75) < 0.01 && Math.max(at0[2], B[2]) < 1 ? 'firewall'
      : zone === 'cabin' && up === 1 && !wide && !step[0] && Math.max(cell[i][2], cell[j][2]) === 3 ? 'pillar'
      : zone === 'cabin' && outerSide && ((rail && level === 0) || (up === 1 && !wide && !step[0] && Math.max(cell[i][2], cell[j][2]) < 3 && Math.abs(middle + 0.15) < 0.01)) ? 'sill' : undefined;
    // The cabin's outer side gives way behind the doors. The sill below and the core stay strong.
    const material = stage ?? (nearAxle ? 'subframe' : zone === 'cabin' && [A, B].some(p => p[2] > 1.2) ? 'roof' : zone === 'cabin' && [A, B].some(p => Math.abs(p[1]) > 0.6) && [A, B].every(p => p[2] < 0.86) && [A, B].some(p => p[2] > 0.3) ? 'side' : zone);
    // Between close layers the same metal is shared out differently: beams along the car are shorter and so stiffer, those across it thinner.
    const xs = [XS[cell[i][0]], XS[cell[j][0]]], along = (xs[1] - xs[0]) / DX, share = xs.reduce((s, x) => s + thick(x), 0) / 2;
    const fold = along > 0 ? { k: Math.min(1.5, 1 / along), yield: FOLD } : { k: share, yield: share };
    beams.push({ a: a.id, b: b.id, material, ...(share < 0.99 ? { k: r3(fold.k), yield: r3(fold.yield), damping: r3(share) } : {}) });
  }

  // Crumple zones: along the car, sections that fold easily take turns with stiff ones, and the stiffness grows toward the cabin. On average as strong as without.
  const WEAK = 0.72, STIFF = DENSE ? 1.55 : 1.4;
  if (ZONES) for (const b of beams) if (['front', 'crashBox', 'rail', 'rear'].includes(b.material)) {
    const [p, q] = [b.a, b.b].map(i => XS[cell[+i.slice(1)][0]]), middle = Math.abs((p + q) / 2);
    if (!(Math.abs(p - q) >= 0.01 && middle >= 0.75)) continue; // also those of the bumper beam, which is not on the lattice
    const bay = Math.floor((middle - 0.75) / (DX / 2) + 0.01), grows = 1.12 - 0.03 * bay;
    b.yield = r3((b.yield ?? 1) * (bay % 2 ? WEAK : STIFF) * grows);
  }

  for (const i of beamIds) {
    for (const j of beamIds) if (j > i && Math.abs(nodes[i].pos[1] - nodes[j].pos[1]) < 0.4) beams.push({ a: nodes[i].id, b: nodes[j].id, material: 'bumperBeam' });
    for (let j = 0; j < beamIds[0]; j++) {
      const p = nodes[i].pos, q = nodes[j].pos;
      if (ref[j][0] > 1.6 && ref[j][2] < 0.7 && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.42) beams.push({ a: nodes[i].id, b: nodes[j].id, material: 'crashBox', k: 0.6, ...(Math.abs(p[1]) < 0.3 ? { yield: 0.4 } : {}) });
    }
  }

  // Outer surface: every lattice square with a filled cell on only one side.
  const surface: [string, string, string][] = [], lattice = cell.length;
  const SKIN_KG = 0.2;
  /** In the middle of an outer square: a point of its own, braced to the square and to what lies behind it, so that metal can dent between the corners. */
  function between(q: number[], out: number[]) {
    const p = [0, 1, 2].map(k => q.reduce((s, i) => s + nodes[i].pos[k], 0) / 4), n = nodes.length;
    const behind = [...nodes.keys()].filter(i => i < lattice && !q.includes(i) && nodes[i].pos.reduce((s, v, k) => s + (p[k] - v) * out[k], 0) > 0.08).sort((a, b) => dist(nodes[a].pos, p) - dist(nodes[b].pos, p)).slice(0, 4);
    cell.push([99, n, 0]); ref.push([9, 9, 9]);
    nodes.push({ id: 'n' + n, pos: p.map(r3), mass: SKIN_KG, part: 'body', zone: nodes[q[0]].zone, radius: 0.02 });
    for (const i of [...q, ...behind]) beams.push({ a: 'n' + n, b: nodes[i].id, material: 'panel', k: 0.45, yield: 0.7, damping: 0.6 });
    q.forEach((i, k) => triangle([i, q[(k + 1) % 4], n], out));
  }
  function triangle(t: number[], out: number[]) {
    const [a, b, c] = t.map(i => nodes[i].pos), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const turned = (u[1] * w[2] - u[2] * w[1]) * out[0] + (u[2] * w[0] - u[0] * w[2]) * out[1] + (u[0] * w[1] - u[1] * w[0]) * out[2] < 0;
    surface.push((turned ? [t[0], t[2], t[1]] : t).map(i => nodes[i].id) as [string, string, string]);
  }
  /** Two triangles, turned so that they face along `out`. */
  function square(q: number[], out: number[]) {
    const [a, b, , d] = q.map(i => nodes[i].pos), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
    const turned = (u[1] * w[2] - u[2] * w[1]) * out[0] + (u[2] * w[0] - u[0] * w[2]) * out[1] + (u[0] * w[1] - u[1] * w[0]) * out[2] < 0;
    const n = (turned ? [...q].reverse() : q).map(i => nodes[i].id);
    surface.push([n[0], n[1], n[2]], [n[0], n[2], n[3]]);
  }
  {
    const grid = new Map([...cell.map((c, i) => [c.join(), i] as [string, number]), ...hollow.map(c => [c.join(), -1] as [string, number])]);
    const corners = (c: number[], axis: number) => { // the square at the low end of `axis`
      const [p, q] = [0, 1, 2].filter(k => k !== axis);
      return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => { const v = [...c]; v[p] += s; v[q] += t; return grid.get(v.join()); });
    };
    const next = (c: number[], axis: number, by: number) => c.map((v, k) => v + (k === axis ? by : 0));
    const filled = (c: number[]) => [...corners(c, 0), ...corners(next(c, 0, 1), 0)].every(v => v !== undefined);
    // The wheel wells are closed off here, or parts of another car would hook into them.
    const wells = [-1.65, 1.05].map(column), span = column(-1.05) - wells[0];
    const well = (c: number[]) => (c[1] === 0 || c[1] === 4) && c[2] < 2 && wells.some(i => c[0] >= i && c[0] < i + span) && c[2] >= 0;
    for (const i of wells) for (const [out, inner, sy] of [[0, 1, -1], [5, 4, 1]]) {
      const at = (x: number, y: number, z: number) => grid.get([i + x, y, z].join())!;
      for (const z of [0, 1]) square([at(0, out, z), at(span, out, z), at(span, out, z + 1), at(0, out, z + 1)], [0, sy, 0]);
      square([at(0, inner, 0), at(span, inner, 0), at(span, out, 0), at(0, out, 0)], [0, 0, -1]);
    }
    if (BED) for (const [out, inner, sy] of [[0, 1, -1], [5, 4, 1]]) { // the bed: its side walls, and the housings of the wheels
      const at = (x: number, y: number, z: number) => grid.get([x, y, z].join())!, [a, b] = [wells[0], wells[0] + span], back = column(CAB + 0.01);
      for (let x = 0; x < back; x++) if (x < a || x >= b) square([at(x, out, 1), at(x + 1, out, 1), at(x + 1, out, 2), at(x, out, 2)], [0, sy, 0]);
      for (let x = a; x < b; x++) { square([at(x, inner, 1), at(x + 1, inner, 1), at(x + 1, inner, 2), at(x, inner, 2)], [0, -sy, 0]); }
      square([at(a, inner, 2), at(b, inner, 2), at(b, out, 2), at(a, out, 2)], [0, 0, 1]);
    }
    for (const c of [...cell, ...hollow]) if (filled(c)) for (const axis of [0, 1, 2]) for (const by of [-1, 1])
      if (!filled(next(c, axis, by)) && !well(next(c, axis, by))) {
        const q = corners(by < 0 ? c : next(c, axis, 1), axis) as number[], out = [0, 1, 2].map(k => (k === axis ? by : 0));
        const seen = axis < 2 && q.every(i => i >= 0 && nodes[i].zone !== 'cabin'); // the corners, the fenders, the nose and the tail
        (DENSE && seen ? between : square)(q, out);
      }
  }

  { // what those points weigh is taken from the floor of the cabin, whose points are the heaviest
    const heavy = nodes.slice(0, lattice).filter((n, i) => n.zone === 'cabin' && ref[i][2] < 0.3), extra = (nodes.length - lattice) * SKIN_KG, share = 1 - extra / heavy.reduce((s, n) => s + n.mass, 0);
    for (const n of heavy) n.mass = Math.round(n.mass * share * 1e4) / 1e4;
  }

  // The front of the bumper beam, or another car's door would slip in between its nodes.
  for (let i = 0; i < 6; i += 2) square([0, 2, 3, 1].map(k => beamIds[i + k]), [1, 0, 0]);

  // Detachable panels. Each is a thin truss: an outer sheet of nodes, an inner node behind every square, all joined up.
  type P3 = [number, number, number];
  const bodyCount = nodes.length, parts: { id: string; label: string }[] = [];
  function dist(a: number[], b: number[]) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
  function panel(id: string, label: string, rows: P3[][], inward: P3, kg: number, material: string, extra: P3[] = [], finer = 1) {
    parts.push({ id, label });
    const first = nodes.length, w = rows[0].length;
    const node = (p: number[]) => nodes.push({ id: 'n' + nodes.length, pos: p.map(r3), mass: 0, part: id, zone: 'panel', radius: 0.02 }) - 1;
    const join = (a: number, b: number) => beams.push({ a: nodes[a].id, b: nodes[b].id, material, ...(finer > 1 ? { yield: r3(1 / finer), k: PANEL_K, damping: PANEL_DAMPING } : {}) }); // finer mesh: each beam stands for a narrower strip
    const outer = rows.map(r => r.map(node)), inner: number[][] = [];
    rows.forEach((_, i) => { for (let j = 0; j < w; j++) {
      if (j + 1 < w) join(outer[i][j], outer[i][j + 1]);
      if (i + 1 < rows.length) join(outer[i][j], outer[i + 1][j]);
      if (i + 1 < rows.length && j + 1 < w) { join(outer[i][j], outer[i + 1][j + 1]); join(outer[i][j + 1], outer[i + 1][j]); }
    } });
    for (let i = 0; i + 1 < rows.length; i++) { inner.push([]); for (let j = 0; j + 1 < w; j++) {
      const corners = [outer[i][j], outer[i + 1][j], outer[i][j + 1], outer[i + 1][j + 1]];
      const n = node([0, 1, 2].map(k => corners.reduce((s, c) => s + nodes[c].pos[k], 0) / 4 + inward[k]));
      corners.forEach(c => join(n, c));
      if (j) join(n, inner[i][j - 1]);
      if (i) join(n, inner[i - 1][j]);
      inner[i].push(n);
    } }
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < w; j++) square([outer[i][j], outer[i + 1][j], outer[i + 1][j + 1], outer[i][j + 1]], inward.map(v => -v));
    const frame: number[] = [];
    for (const p of extra) { // window supports: braced to the nearest nodes of the panel
      const near = [...nodes.keys()].slice(first).sort((a, b) => dist(nodes[a].pos, p) - dist(nodes[b].pos, p)).slice(0, 6), n = node(p);
      near.forEach(m => join(n, m)); frame.push(n);
    }
    if (ZONES) for (let k = beams.length - 1; k >= 0 && beams[k].material === material && nodes[+beams[k].a.slice(1)].part === id; k--) {
      const b = beams[k], m = [0, 1, 2].map(a => (nodes[+b.a.slice(1)].pos[a] + nodes[+b.b.slice(1)].pos[a]) / 2);
      b.yield = r3((b.yield ?? 1) * crease(id, m));
    }
    for (let i = first; i < nodes.length; i++) nodes[i].mass = r3(kg / (nodes.length - first));
    const sheet = beams.filter(b => b.material === material && nodes[+b.a.slice(1)].part === id);
    /** Pin one node of the panel to the body: beams to the closest body nodes and to some deeper ones, so it is held in every direction. */
    const len = Math.hypot(...inward);
    const pin = (n: number, name: string, material: string) => {
      // A plate spreads the pull: without it a finer sheet folds right at the hinge.
      if (finer > 1 && material !== 'seal') for (const b of sheet) if ([b.a, b.b].some(i => dist(nodes[+i.slice(1)].pos, nodes[n].pos) < PLATE)) b.yield = PLATE_YIELD;
      const p = nodes[n].pos, depth = (i: number) => nodes[i].pos.reduce((s, v, k) => s + (v - p[k]) * inward[k] / len, 0);
      // Only to the layers that both cars have: shorter hinge beams would tear sooner.
      const near = [...nodes.keys()].slice(0, bodyCount).filter(i => { const steps = (XS[cell[i][0]] - XS[0]) / DX; return Math.abs(steps - Math.round(steps)) < 0.01; }).sort((a, b) => dist(nodes[a].pos, p) - dist(nodes[b].pos, p));
      const surface = near.slice(0, 4), low = near.filter(i => !surface.includes(i) && depth(i) > Math.max(...surface.map(depth)) + 0.12).slice(0, 2);
      // A seal only presses the door inward: it goes to the point straight behind it. Held along its length too, the doors would stiffen the whole car.
      const slant = (i: number) => dist(nodes[i].pos, p) / Math.max(0.001, depth(i)), behind = near.filter(i => depth(i) > 0.1 && dist(nodes[i].pos, p) < 1).sort((a, b) => slant(a) - slant(b)).slice(0, 1);
      for (const b of material === 'seal' ? behind : [...surface, ...low]) beams.push({ a: nodes[n].id, b: nodes[b].id, material, joint: `${id} ${name}`, ...(DENSE ? { k: 0.6, damping: 0.6 } : {}) });
    };
    const last = outer.length - 1, side = w - 1;
    return { outer, pin, last, side, frame };
  }
  /** Crumple zones: how strong a panel is at a place. Lids fold in the middle, doors are held by the bar inside them and bend above it. */
  function crease(id: string, [x, , z]: number[]) {
    const { hood, lid, levels } = CAR, low = z - levels[1];
    if (id === 'hood') return Math.abs(x - (hood[0] + hood[1]) / 2 - 0.01) < 0.1 ? 0.8 : 1.1;
    if (id === 'trunk') return lid.kind !== 'trunk' ? 1 : Math.abs(x - (lid.range[0] + lid.range[1]) / 2 + 0.005) < 0.07 ? 0.8 : 1.3;
    if (id.startsWith('door')) return Math.abs(low) < 0.09 ? 1.15 : low > 0.1 && low < 0.3 ? 0.8 : 1;
    return 1;
  }
  /** Adds points between those of a list, `by` steps for each one. */
  function split(l: readonly number[], by: number) { return l.flatMap((v, i) => (i ? Array.from({ length: by }, (_, k) => l[i - 1] + (v - l[i - 1]) * (k + 1) / by) : [v])); }
  const top = (x: number, y: number): P3 => [x, y, belt(x) + rises(x, y) + 0.012 + 0.03 * (1 - (y / (CAR.halfWidth - 0.08)) ** 2)];
  {
    const ys = split([-0.62, -0.21, 0.21, 0.62], PANEL).map(y => y * WIDE), { hood: [back, front], lid } = CAR;
    const hood = panel('hood', 'hood', split([0, 0.38 / 1.12, 0.76 / 1.12, 1].map(t => back + 0.04 + t * (front - back - 0.08)), PANEL).map(x => ys.map(y => top(x, y))), [0, 0, -0.045], PANEL_KG.hood, 'panel', [], PANEL);
    hood.pin(hood.outer[0][0], 'right hinge', 'lidHinge'); hood.pin(hood.outer[0][hood.side], 'left hinge', 'lidHinge');
    hood.pin(hood.outer[hood.last][hood.side / 3], 'latch', 'latch'); hood.pin(hood.outer[hood.last][hood.side / 3 * 2], 'latch', 'latch');
    // A trunk lid lies flat. A tailgate hangs from the roof, follows the rear window down and closes the tail below it.
    const [end, start] = lid.range, tail = (y: number, z: number): P3 => [0.03 - lengthAt(Math.min(Math.abs(y) * 1.1, CAR.halfWidth - 0.12)), y, z];
    const gate = () => {
      const from: P3[] = ys.map(y => [ROOF.back - 0.03, y * 0.78, ROOF.z - 0.07]), to: P3[] = ys.map(y => [CAR.base.back - 0.02, y, belt(CAR.base.back) + 0.04]), low = ys.map(y => tail(y, lid.low + 0.03));
      const slope = split([0, 0.5, 1], PANEL).map(t => from.map((p, i) => p.map((v, k) => v + (to[i][k] - v) * t) as P3)), face = split([0, 1], PANEL).slice(1).map(t => to.map((p, i) => p.map((v, k) => v + (low[i][k] - v) * t) as P3));
      return [...slope, ...face];
    };
    const isGate = lid.kind === 'gate', drop = split([0, 1], PANEL).map(t => ys.map(y => tail(y, lid.low + 0.03 + t * (belt(end) - lid.low - 0.05)))); // drop: from its hinges below up
    const trunk = panel('trunk', lid.label, lid.kind === 'drop' ? drop : isGate ? gate() : split([start - 0.03, (start + end) / 2 - 0.005, end + 0.02], start - end < 0.5 ? Math.min(2, PANEL) : PANEL).map(x => ys.map(y => top(x, y))), lid.kind === 'drop' ? [0.045, 0, 0] : isGate ? [0.043, 0, -0.013] : [0, 0, -0.045], PANEL_KG.trunk, 'panel', [], PANEL);
    // Large lids are pressed stiffer: hard braking must not fold a long hood at its hinges, nor a tailgate across its middle.
    if (LARGE) for (const [id, times] of [['hood', 2], ['trunk', lid.kind === 'drop' ? 4 : 3]] as const) for (const b of beams) if (b.material === 'panel' && nodes[+b.a.slice(1)].part === id && nodes[+b.b.slice(1)].part === id) b.yield = r3((b.yield ?? 1) * times);
    trunk.pin(trunk.outer[0][0], 'right hinge', 'lidHinge'); trunk.pin(trunk.outer[0][trunk.side], 'left hinge', 'lidHinge');
    const [one, two, hold] = lid.kind === 'drop' ? [0, trunk.side, 'gateLatch'] as const : [trunk.side / 3, trunk.side / 3 * 2, 'latch'] as const; trunk.pin(trunk.outer[trunk.last][one], 'latch', hold); trunk.pin(trunk.outer[trunk.last][two], 'latch', hold);
  }
  for (const [side, sy] of [['L', 1], ['R', -1]] as const) for (const d of CAR.doors) {
    const [a, b] = [d.front - 0.04, d.back + 0.04], xs = a - b > 1.1 ? [a, a + (b - a) / 3, a + (b - a) * 2 / 3, b] : [a, Math.round((a + b) * 25) / 50, b]; // long doors get more points
    const rows = split(xs, PANEL).map(x => {
      const column = [[up(0.27), 0.86 + WIDER], [up(0.57), 0.87 + WIDER], [belt(x) - 0.03, 0.84 + WIDER]], z = split(column.map(c => c[0]), PANEL), y = split(column.map(c => c[1]), PANEL);
      return z.map((v, i) => [x, sy * y[i], v] as P3);
    });
    const name = `${d.label ? d.label + ' ' : ''}${side === 'L' ? 'left' : 'right'} door`;
    const door = panel(d.id + side, name, rows, [0, -sy * 0.045, 0], PANEL_KG.door, 'panel', d.glass.map(x => [x, sy * (ROOF.halfWidth + 0.04), ROOF.z - 0.08] as P3), PANEL);
    door.pin(door.outer[0][0], 'lower hinge', 'hinge'); door.pin(door.outer[0][door.side], 'upper hinge', 'hinge'); door.pin(door.outer[door.last][door.side / 2], 'latch', 'doorLatch');
    const step = DENSE ? 2 : 1, edge = door.outer.flatMap((row, i) => row.filter((_, j) => (i === door.last ? j !== door.side / 2 && j % step === 0 : i === 0 ? j === door.side / 2 : i % step === 0 && (j === 0 || j === door.side))));
    for (const n of [...door.frame, ...edge]) door.pin(n, 'latch', 'seal');
  }
  for (const [id, label, s] of [['frontBumper', 'front bumper', 1], ['rearBumper', 'rear bumper', -1]] as const) {
    const rows = (DENSE ? [-0.79, -0.7, -0.6, -0.5, -0.4, -0.27, -0.13, 0, 0.13, 0.27, 0.4, 0.5, 0.6, 0.7, 0.79] : FINE ? [-0.79, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.79] : [-0.79, -0.6, -0.3, 0, 0.3, 0.6, 0.79]).map(y => y * WIDE).map(y => (FINE ? [0.24, 0.36, 0.48] : [0.24, 0.48]).map(z => [s * (lengthAt(y) - 0.02), y, up(z)] as P3));
    const b = panel(id, label, rows, [-s * 0.06, 0, 0], PANEL_KG.bumper, 'bumper', [], DENSE ? 2.4 : FINE ? 1.6 : 1), end = DENSE ? 2 : 1;
    for (const z of [0, b.side]) { b.pin(b.outer[end][z], 'right mount', 'mount'); b.pin(b.outer[b.last - end][z], 'left mount', 'mount'); }
  }
  /** How far forward the nose reaches at a distance `y` from the middle. */
  function lengthAt(y: number) { let x = 1.5; while (halfWidthAt(x) > Math.abs(y)) x += 0.005; return x; }

  // Engine and gearbox: one heavy block that hangs in three mounts between the rails. It is a part of its own, so it can be pushed back and tear loose.
  const engineIds: string[] = [];
  {
    parts.push({ id: 'engine', label: 'engine' });
    const first = nodes.length, all: number[] = [];
    for (const x of CAR.engine.x) for (const y of [-0.3, 0.3]) for (const z of CAR.engine.z) {
      all.push(nodes.length); engineIds.push('n' + nodes.length);
      nodes.push({ id: 'n' + nodes.length, pos: [x, y, z], mass: ENGINE_KG / 8, part: 'engine', zone: 'panel', radius: 0.02 });
    }
    for (const i of all) for (const j of all) if (j > i) beams.push({ a: nodes[i].id, b: nodes[j].id, material: 'engine' });
    const [a, b, c, d, e, f, g, h] = all; // back right low, high, back left low, high, front right low, high, front left low, high
    square([a, b, d, c], [-1, 0, 0]); square([e, f, h, g], [1, 0, 0]); square([a, b, f, e], [0, -1, 0]);
    square([c, d, h, g], [0, 1, 0]); square([a, c, g, e], [0, 0, -1]); square([b, d, h, f], [0, 0, 1]);
    const hang = (n: number, name: string, to: [number, number, number][]) => { for (const p of to) beams.push({ a: nodes[n].id, b: nodes[find(...p)!].id, material: 'engineMount', joint: `engine ${name}` }); };
    for (const [s, back, front] of [[-1, [a, b], [e, f]], [1, [c, d], [g, h]]] as const) {
      for (const [n, x] of [[back[0], REAR ? -1.65 : 1.05], [back[1], REAR ? -1.65 : 1.05], [front[0], REAR ? -1.05 : 1.65], [front[1], REAR ? -1.05 : 1.65]] as const) hang(n, s < 0 ? 'right mount' : 'left mount', [[x, s * 0.48, 0.5], [BACK * 1.35, s * 0.48, 0.8]]);
      hang((REAR ? front : back)[0], REAR ? 'front mount' : 'rear mount', [[BACK * 1.05, s * 0.16, 0.2], [BACK * 0.75, s * 0.16, 0.2]]);
    }
  }

  // Suspension: an upright on two A-arms, a spring strut and a steering (or toe) rod at each corner.
  // Struts are preloaded with the weight they carry, so the car starts at ride height.
  const sprung = nodes.reduce((s, n) => s + n.mass, 0), cgX = nodes.reduce((s, n) => s + n.mass * n.pos[0], 0) / sprung;
  const SPRING = CAR.spring, onFront = (cgX - CAR.axles[1]) / (CAR.axles[0] - CAR.axles[1]);
  const struts: object[] = [], wheels: object[] = [];
  for (const [name, ex, sy] of [['FL', 1, 1], ['FR', 1, -1], ['RL', -1, 1], ['RR', -1, -1]] as [string, number, number][]) {
    const x = ex > 0 ? CAR.axles[0] : CAR.axles[1], grid = ex * 1.35, first = nodes.length, { radius: WHEEL_R, width: TIRE } = wheelOf(CAR, ex);
    parts.push({ id: 'wheel' + name, label: `${ex > 0 ? 'front' : 'rear'} ${sy > 0 ? 'left' : 'right'} wheel` });
    const hub = (px: number, y: number, z: number) => {
      nodes.push({ id: 'n' + nodes.length, pos: [r3(px), r3(sy * (y + WIDER)), r3(z)], mass: HUB_MASS, part: 'wheel' + name, zone: 'suspension', radius: 0.02 });
      return 'n' + (nodes.length - 1);
    };
    const inner = hub(x, 0.6, WHEEL_R), outer = hub(x, 0.8, WHEEL_R), top = hub(x, 0.58, CAR.special ? Math.max(up(0.48), WHEEL_R + 0.15) : up(0.48)), bottom = hub(x, 0.58, up(0.18)), steerArm = hub(x - 0.3, 0.58, up(0.2)); // level with the lower arm, so a diving nose does not steer the wheels
    for (let i = first; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) beams.push({ a: nodes[i].id, b: nodes[j].id, material: 'upright' });
    const body = (px: number, y: number, z: number) => 'n' + find(grid + px, sy * y, z)!;
    const links: number[] = [];
    // A ball joint holds both beams of an arm, so they let go together.
    const link = (a: string, b: string, arm: string) => { links.push(beams.length); beams.push({ a, b, material: arm === 'steering rod' ? 'steering' : 'arm', joint: `wheel${name} ${arm}` }); };
    for (const dx of [-0.3, 0.3]) { link(bottom, body(dx, 0.16, 0.2), 'lower arm'); link(top, body(dx, 0.16, 0.5), 'upper arm'); }
    link(steerArm, body(-0.3, 0.16, 0.2), 'steering rod');
    const load = sprung * G * (ex > 0 ? onFront : 1 - onFront) / 2;
    struts.push({ a: top, b: body(0, 0.48, 0.8), k: SPRING, damping: SPRING / 10, preload: Math.round(load * 1.04), travel: CAR.special?.travel ?? 0.09, break: 0.6 });
    // Steering stop: slack until the wheel turns about 40 degrees. Without it a hard knock can flip a wheel through to a mirrored position.
    struts.push({ a: steerArm, b: body(0, 0.16, 0.2), k: 1000, damping: 0, preload: 0, travel: 0.2, break: 0.6 });
    wheels.push({
      name, right: sy > 0 ? inner : outer, left: sy > 0 ? outer : inner, top, bottom,
      torqueMounts: [body(-0.3, 0.16, 0.2), body(0.3, 0.16, 0.2)],
      radius: WHEEL_R, width: TIRE, inertia: r3(0.9 * (WHEEL_R / 0.31) ** 3), brake: CAR.brakes[ex > 0 ? 0 : 1], driven: ex < 0, handbrake: ex < 0,
      steerRod: ex > 0 ? links[4] : -1, steerSign: -sy, links,
    });
  }
  const frame = { front: 'n' + find(0.45, 0.16, 0.2), back: 'n' + find(-0.75, 0.16, 0.2) };
  return { name: CAR.id, ...(!FINE && CAR.id === 'sports' ? { settled: 1.15 } : {}), ...(CAR.grip ? { grip: CAR.grip } : {}), ...(CAR.tail ? { tail: CAR.tail } : {}), ...(CAR.spare ? { spare: CAR.spare } : {}), ...(CAR.power ? { power: CAR.power } : {}), materials, nodes, beams, surface, struts, wheels, parts, frame, engine: engineIds } as unknown as CarFile;
}
