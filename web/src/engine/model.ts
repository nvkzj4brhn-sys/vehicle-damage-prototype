// Works out what an engine does: from its measures and parts to torque, power, stress, heat, weight, size and price.
// A mean value model: for each speed the air that gets in, what the fuel in it can do, and what is lost. The constants were set so that well-known engines come out right (physics/tests/engine.test.ts).
import { charged, CHOICES, possible, turbine, type ChoiceKey, type EngineDesign, type Option } from './design.ts';
import type { Voice } from '../tones.ts';

export const HP = 7120.9; // N m times rpm in one metric horsepower
const T0 = 298, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), bell = (x: number, at: number, wide: number) => Math.exp(-((Math.log(x / at) / wide) ** 2));
/** By the options in design.ts. */
const by = <T,>(k: string, of: Record<string, T>): T => of[k];

export interface Point { rpm: number; torque: number; hp: number; boost: number; fill: number; knock: number; late: number }
export interface Load { id: string; name: string; share: number; says: string; fix: string }
export interface Result {
  litres: number; curve: Point[]; torque: number; torqueAt: number; hp: number; hpAt: number; redline: number; idle: number;
  /** At eight speeds, evenly from standstill to the redline: what the physics works with. */
  eight: number[];
  /** Share of the torque that waits for the turbo, and how many seconds it takes. */
  blown: number; lag: number; spool: number;
  /** Share of the torque that nitrous oxide adds, and for how many seconds. */ nitro: number; nitroFor: number;
  flywheel: number; drag: number; mass: number; size: [number, number, number];
  loads: Load[]; worst: number; /** how much of the engine is used up per second at full power; 0 if it lasts */ frail: number; life: number;
  heat: number; shake: number; loud: number; thirst: number; price: number; clean: 'road' | 'track'; notes: string[];
}

const LIMITS = {
  block: { iron: 170, cgi: 235, alu: 135, billet: 240, mag: 100 }, gasket: { fibre: 95, steel: 160, rings: 270 },
  crank: { cast: [118, 8200], forged: [225, 10400], billet: [270, 13500] }, rods: { cast: [118, 36000], forged: [170, 46000], hbeam: [235, 57000], titan: [215, 76000] },
  pistons: { cast: [102, 24.5], hyper: [124, 25.5], forged: [180, 28], coated: [195, 29.5], steel: [270, 24] }, springs: { single: 7800, double: 9800, air: 16000 },
} as const;
/** By how much each part lets the pistons run faster before they wear, bear more pressure, and rub less; and by how much more heat the cooling carries away. 1: as with the plain part. */
const HELPS: Record<string, Record<string, { fast?: number; bar?: number; rub?: number; cool?: number }>> = {
  crowns: { ceramic: { bar: 1.08 } }, skirts: { graphite: { fast: 1.03, rub: 0.985 }, carbon: { fast: 1.06, rub: 0.965 } }, rings: { steel: { fast: 1.02, rub: 0.985 }, nitride: { fast: 1.045, rub: 0.975 } }, liners: { nickel: { fast: 1.03, rub: 0.99, cool: 1.02 }, plasma: { fast: 1.05, rub: 0.975, cool: 1.03 } },
  jets: { one: { fast: 1.01, bar: 1.06 }, two: { fast: 1.02, bar: 1.1 } }, mist: { yes: { bar: 1.05, cool: 1.05 } }, oil: { synth: { fast: 1.015, rub: 0.985 }, race: { fast: 1.035, rub: 0.975, cool: 1.02 } },
  pulleys: { light: { rub: 0.99 }, small: { rub: 0.982, cool: 0.96 } }, lobes: { roller: { rub: 0.97 } },
  oilCooler: { yes: { cool: 1.1 }, large: { fast: 1.01, cool: 1.21 } }, radiator: { large: { cool: 1.45 }, race: { cool: 2.3 }, twin: { cool: 3 } }, fan: { electric: { cool: 1.1 }, twin: { cool: 1.2 } }, coolant: { race: { cool: 1.06 }, dry: { cool: 1.1 } }, cap: { high: { cool: 1.08 } }, pump: { electric: { cool: 1.06 }, high: { cool: 1.14 } },
};
function help(d: EngineDesign, what: 'fast' | 'bar' | 'rub' | 'cool') { let f = 1; for (const [k, of] of Object.entries(HELPS)) if (possible(d, k as ChoiceKey)) f *= of[d[k as ChoiceKey]]?.[what] ?? 1; return f; }
const OCTANE: Record<string, number> = { e5: 95, p98: 98, race: 105, e85: 107, meth: 112, diesel: 200 };
/** MJ in the fuel that burns with one kilogram of air, kilograms of air for one of fuel, and MJ in a litre. */
const FUELS: Record<string, [number, number, number]> = { e5: [2.93, 14.4, 31.5], p98: [2.94, 14.5, 32], race: [2.98, 14.2, 32], e85: [2.98, 9.8, 22.7], meth: [3.08, 6.45, 15.8], diesel: [2.94, 14.5, 35.8] };

export const litresOf = (d: EngineDesign) => Math.PI / 4 * d.bore ** 2 * d.stroke * Number(d.cylinders) / 1e6;

/** Length, width and height of the engine in the car, mm. */
export function sizeOfEngine(d: EngineDesign): [number, number, number] {
  const n = Number(d.cylinders), rows = d.layout === 'inline' ? 1 : d.layout === 'w' ? 4 : 2, pitch = d.bore * 1.1 + (d.block === 'iron' || d.block === 'cgi' ? 5 : 8) + (rows > 1 ? 12 : 0), tall = d.stroke / 2 + d.stroke * d.rod + d.bore * 0.35, head = d.valves === 'ohv2' ? 90 : d.valves.startsWith('sohc') ? 120 : 145, pan = d.sump === 'dry' ? 70 : 140;
  const long = (n / rows) * (rows === 4 ? pitch * 1.22 : pitch) + 130 + (d.camDrive === 'gears' ? 30 : 0), half = (d.layout === 'boxer' ? 90 : d.layout === 'w' ? 45 : d.angle / 2) * Math.PI / 180, wide = d.bore / 2 + 45;
  if (rows === 1) return [long, d.bore + 190 + (d.blower !== 'none' ? 130 : 0), tall + head + d.stroke / 2 + pan].map(Math.round) as [number, number, number];
  const reach = tall + head; return [long, 2 * (reach * Math.sin(half) + wide * Math.cos(half)) + (turbine(d) ? 90 : 0), Math.max(reach * Math.cos(half) + wide * Math.sin(half), 190) + d.stroke / 2 + pan + (['roots', 'screw'].includes(d.blower) ? 170 : 0)].map(Math.round) as [number, number, number];
}

export function analyse(d: EngineDesign, room: { cool: number } = { cool: 200 }): Result {
  const n = Number(d.cylinders), diesel = d.fuel === 'diesel', b = d.bore / 1000, s = d.stroke / 1000, litres = litresOf(d), piston = Math.PI / 4 * b * b, twoValve = d.valves.endsWith('2'), boosted = charged(d), turbo = turbine(d), top = d.limit;
  // ---- Valves: how much area there is for the air
  const [count, share] = by(d.valves, { ohv2: [1, 0.525], sohc2: [1, 0.5], sohc3: [2, 0.365], dohc4: [2, 0.395], dohc5: [3, 0.325] } as Record<string, [number, number]>), valve = share * b * d.valveSize / 100, rough = by(d.ports, { cast: 1, ported: 1.08, cnc: 1.14 } as Record<string, number>);
  const lift = d.lift / 1000 / valve, flow = count * Math.PI / 4 * valve ** 2 * 0.6 * (1 - Math.exp(-lift * 6.4)) * rough * (d.valveSize > 102 ? 1 - (d.valveSize - 102) * 0.012 : 1);
  const camAt = (d.timing === 'free' ? 5600 : 4350 * Math.exp((d.duration - 240) / 74)) * Math.sqrt(86 / d.stroke), range = by(d.timing, { fixed: [1, 1], intake: [1.3, 1.1], both: [1.55, 1.2], switch: [2.1, 1.3], free: [4, 2.2] } as Record<string, number[]>);
  const runnerAt = 2.1e6 / d.runner, runs = by(d.manifold, { plain: [1, 1], two: [1.7, 1], endless: [2.4, 1.5] } as Record<string, number[]>), headerAt = 3.1e6 / d.header;
  const [pull, narrow] = by(d.headers, { cast: [0, 0.5], short: [0.02, 0.6], step: [0.045, 0.5], long: [0.06, 0.32], inconel: [0.065, 0.36] } as Record<string, number[]>);
  const holds = by(d.silencer, { quiet: 1, sport: 0.55, open: 0.2 } as Record<string, number>) + by(d.cat, { cat: 0.6, sport: 0.3, none: 0 } as Record<string, number>) + (d.headers === 'cast' ? 0.35 : 0), openings = d.throttles === 'one' ? 1 : d.throttles === 'two' ? 2 : n;
  // ---- Charging
  const full = boosted ? d.boost : 0, finer = turbo ? by(d.wheel, { cast: 0, milled: 0.02, titan: 0.03 } as Record<string, number>) : 0, type = d.blower, stages = type === 'stage' ? 2 : 1, efficiency = by(type, { none: 1, roots: 0.55, screw: 0.69, centri: 0.74, turbo: 0.74, twin: 0.73, stage: 0.75, vgt: 0.71, electric: 0.76 } as Record<string, number>) + finer, cooler = boosted ? by(d.cooler, { none: 0, air: 0.62, large: 0.77, water: 0.87 } as Record<string, number>) : 0;
  const size = d.turboSize / 100, wakes = turbo ? by(type, { turbo: 0.4, twin: 0.34, stage: 0.23, vgt: 0.27, electric: 0.16 } as Record<string, number>) * size ** 1.15 * (0.72 + 0.2 * full) * (d.bearing === 'ball' ? 0.93 : 1) * (diesel ? 0.92 : 1) * by(d.wheel, { cast: 1, milled: 0.95, titan: 0.9 } as Record<string, number>) * by(d.coat, { bare: 1, wrap: 0.96, ceramic: 0.93 } as Record<string, number>) * (d.housing / 0.85) ** 0.6 : 0, chokes = turbo ? (type === 'stage' ? 1.2 : type === 'vgt' ? 1.02 : 1.08) * size ** 1.2 * (d.housing / 0.85) ** 0.4 * by(d.gate, { inner: 1, outer: 1.07, two: 1.13 } as Record<string, number>) : 0;
  const pressure = (rpm: number) => {
    const x = rpm / top; if (!boosted) return 0;
    if (type === 'roots' || type === 'screw') return full * (0.8 + 0.2 * Math.min(1, x / 0.5)); if (type === 'centri') return full * Math.min(1, 0.04 + 0.96 * x ** 1.7);
    const u = clamp((x - wakes * 0.42) / (wakes * 0.58), 0, 1); return full * u * u * (3 - 2 * u) * (x > chokes ? (chokes / x) ** 1.6 : 1);
  };
  const [energy] = FUELS[d.fuel], cools = (d.fuel === 'e85' ? 0.025 : d.fuel === 'meth' ? 0.055 : 0) + (d.injection === 'direct' || d.injection === 'dual' ? 0.02 : d.injection === 'carb' ? -0.03 : 0);
  const rub = (d.pistons === 'coated' ? 0.92 : 1) * (d.sump === 'dry' ? 0.93 : d.sump === 'wet' && top > 7500 ? 1.05 : 1) * (d.rod > 1.7 ? 0.985 : 1) * (d.layout === 'w' ? 1.08 : 1) * (d.balance === 'two' ? 1.04 : d.balance === 'one' ? 1.02 : 1) * (d.timing === 'free' ? 0.9 : 1) * help(d, 'rub'), damp = (d.jets === 'two' ? 1.6 : d.jets === 'one' ? 1 : 0) + (boosted && d.mist === 'yes' ? 7 : 0) + (d.thermostat === 'cool' ? 1 : 0) + (d.duct === 'ice' ? 2 : 0) - (d.map === 'race' ? 3 : d.map === 'save' ? -2 : 0); // damp: octane less, as pistons and charge are cooler
  // Small things that move the air: the chamber behind the throttle, the shape of the cams and how far they overlap, and what joins the two exhaust pipes.
  const cams = d.timing !== 'free', tight = cams ? (110 - d.lobe) / 12 : 0, lobed = cams ? by(d.lobes, { plain: 1, soft: 0.985, sharp: 1.02, roller: 1.025 } as Record<string, number>) : 1, crossed = d.layout === 'inline' ? 'apart' : d.cross;
  const airs = (rpm: number) => {
    const x = rpm / top, low = clamp(1 - x / 0.5, 0, 1), high = clamp((x - 0.45) / 0.55, 0, 1);
    return lobed * (1 + (d.plenum === 'small' ? 0.02 * low - 0.018 * high : d.plenum === 'large' ? 0.028 * high - 0.015 * low : 0)) * (1 + (boosted ? -0.02 * Math.max(0, tight) + 0.008 * Math.max(0, -tight) : (tight > 0 ? 0.03 : 0.02) * tight * bell(rpm, camAt, 0.4)) - 0.035 * tight * low) * (1 + (crossed === 'h' ? 0.012 * bell(x, 0.55, 0.45) : crossed === 'x' ? 0.008 + 0.012 * high : 0));
  };
  const mapped = by(d.map, { plain: 1, save: 0.96, sport: 1.02, race: 1.04 } as Record<string, number>);
  const at = (rpm: number, off = false): Point & { peak: number; warm: number; burnt: number } => {
    const speed = 2 * s * rpm / 60, z = piston * speed / (flow * 343), chokesAir = 1 / (1 + (z / 1.02) ** 3.6);
    const near = (want: number, down: number, up: number) => clamp(rpm, want / down, want * up), cam = Math.log(rpm / near(camAt, range[0], range[1])), fits = 1 - (cam > 0 ? 0.24 : 0.15) * cam * cam;
    const wave = 0.085 * bell(rpm, near(runnerAt, runs[0], runs[1]), 0.24) + 0.03 * bell(rpm, near(runnerAt, runs[0], runs[1]) / 1.75, 0.18), out = pull * bell(rpm, headerAt, narrow) * (boosted ? 0.4 : 1);
    const rush = 0.14 * clamp((d.duration - 240) / 36, 0, 1) * bell(rpm, camAt * 1.3, 0.42) * (twoValve ? 0.4 : boosted ? 0.4 : 1); // air that is moving fast goes on coming in while the piston already rises
    const over = off ? 0 : pressure(rpm), press = 1.013 + over * 0.985, ratio = press / 1.013, per = ratio ** (1 / stages), hot = T0 * (1 + stages * (per ** 0.2857 - 1) / efficiency), warm = hot - cooler * (hot - T0) + 12;
    let fill = (twoValve ? 0.925 : 0.955) * (diesel ? 0.94 : 1) * Math.max(0.35, fits) * chokesAir * (1 + wave * (boosted ? 0.6 : 1) + out + cools + rush) * (d.filter === 'ram' ? 1.02 : d.filter === 'open' ? 1.01 : 1) * by(d.duct, { bay: 1, cold: 1.02, ice: 1.04 } as Record<string, number>) * airs(rpm);
    const air = (f: number) => f * 1.184 * ratio * T0 / (warm - 12) * litres / 1000 * rpm / 120; // kg/s
    const through = air(fill) / 1.184, gate = openings * Math.PI / 4 * (d.throttle / 1000) ** 2, back = air(fill) / 1.184 / (Math.PI / 4 * (d.pipe / 1000) ** 2);
    fill *= 1 - Math.min(0.4, (through / gate / 172) ** 2 * 0.3 / Math.sqrt(ratio)); fill *= 1 - Math.min(0.4, (back / 100) ** 2 * holds * 0.085 / ratio ** 0.6);
    const kg = air(fill), mean = kg / rpm * 120 / (litres / 1000); // kg of air per m3 of engine
    // What the fuel does
    const mix = d.mix < 1 ? 1 + 0.045 * (1 - ((d.mix - 0.88) / 0.12) ** 2) : 1 / d.mix, burns = diesel ? 1 / (1 + (rpm / (5900 * (86 / d.bore) ** 1.9)) ** 5) : 1 / (1 + 0.04 * (d.bore / 90) ** 1.5 * (rpm / 8000) ** 2 * (twoValve ? 1.5 : 1) * (d.ignition === 'twin' ? 0.5 : d.ignition === 'dist' ? 1.6 : 1));
    const ideal = 1 - d.squeeze ** -0.3, heatLoss = 1 - 0.105 * (1000 / Math.max(400, rpm)) ** 0.75 * (86 / d.bore) ** 0.4, weak = d.ignition === 'dist' && !diesel ? 1 - 0.05 * over : 1;
    // Knock: how high an octane number it asks for. The control unit fires later until it is quiet, and that costs power.
    const asks = 93 + 3.6 * (d.squeeze - 10.4) * (0.5 + 0.5 * fill) + 7.2 * over ** 0.85 + (warm - 310) * 0.11 + (d.bore - 86) * 0.09 + d.spark * 1.1 + (fill - 1) * 14 - damp - (d.injection === 'direct' || d.injection === 'dual' ? 4 : 0) - (twoValve ? -2 : 0) - (d.headMetal === 'iron' ? -2.5 : d.headMetal === 'milled' ? 1.5 : 0) - (d.valveMetal === 'sodium' ? 1 : 0) - (d.pistons === 'coated' ? 1 : 0) - (0.95 - Math.min(d.mix, 1.02)) * 22 - (rpm - 3500) / 1400 - (d.ignition === 'twin' ? 1.5 : 0);
    const knock = diesel ? 0 : Math.max(0, asks - OCTANE[d.fuel]), late = Math.min(16, knock * 0.95), off_ = diesel ? 0 : late - d.spark, good = 1 - 0.00125 * off_ * off_ - (off_ > 0 ? 0.004 * off_ : 0), lights = diesel ? clamp((d.squeeze + over * 1.5 - 11.5) / 3, 0.15, 1) : 1;
    const work = mean * energy * 10 * mix * ideal * (diesel ? 0.79 : 0.8) * heatLoss * burns * Math.max(0.5, good) * weak * lights * mapped; // bar
    const peak = press * d.squeeze ** 1.3 * (diesel ? 1.32 : 3.65 * Math.max(0.62, 1 - 0.018 * off_)) * Math.min(1.1, fill) * (diesel ? 1.05 : boosted ? 0.86 : 1);
    const losses = (0.4 + 0.0042 * peak + 0.062 * speed + 0.0014 * speed * speed) * rub * (diesel ? 1.12 : 1) + (turbo ? 0.17 * over / size : 0) + (d.pump === 'belt' ? 0.05 : d.pump === 'high' ? 0.025 : 0.02);
    const drives = ['roots', 'screw', 'centri'].includes(type) && !off ? kg * 1005 * (hot - T0) / 0.92 / (rpm * 2 * Math.PI / 60) : 0;
    const torque = Math.max(0, (work - losses) * 1e5 * litres / 1000 / (4 * Math.PI) - drives);
    return { rpm, torque, hp: torque * rpm / HP, boost: over, fill: fill * ratio * T0 / (warm - 12), knock, late, peak, warm, burnt: kg / d.mix };
  };
  const steps = Math.max(24, Math.round(top / 100)), curve = Array.from({ length: steps + 1 }, (_, i) => at(Math.max(300, top * i / steps))); curve[0].rpm = 0;
  // ---- Valves that float cannot fill the cylinders any more
  const floats = d.timing === 'free' ? 15000 : by(d.springs, LIMITS.springs) * by(d.valveMetal, { steel: 1, sodium: 1.02, titan: 1.13 } as Record<string, number>) * by(d.valves, { ohv2: 0.86, sohc2: 0.95, sohc3: 0.98, dohc4: 1.04, dohc5: 1.09 } as Record<string, number>) * (10 / d.lift) ** 0.32 * by(d.lobes, { plain: 1, soft: 1.06, sharp: 0.94, roller: 0.98 } as Record<string, number>) * (d.duration / 250) ** 0.55 * (86 / d.bore) ** 0.22;
  for (const p of curve) if (p.rpm > floats) { const down = Math.max(0.2, 1 - ((p.rpm / floats - 1) * 7) ** 1.3); p.torque *= down; p.hp *= down; }
  const best = curve.reduce((m, p) => (p.torque > m.torque ? p : m)), strong = curve.reduce((m, p) => (p.hp > m.hp ? p : m)), hp = strong.hp, torque = best.torque;
  // ---- Eight points for the physics: those with which straight lines come closest to the curve
  const eight = fitted(curve, top);
  // ---- What everything has to bear, as a share of what it can
  const nitro = possible(d, 'nitrous') ? by(d.nitrous, { none: 0, dry: 0.2, wet: 0.33, port: 0.5 } as Record<string, number>) : 0, nitroFor = by(d.bottle, { small: 8, large: 14, two: 25 } as Record<string, number>);
  const peak = Math.max(...curve.map(p => p.peak)) * (1 + 0.6 * nitro), worstKnock = Math.max(...curve.filter(p => p.rpm > top * 0.2).map(p => p.knock)), fast = 2 * s * top / 60, pullUp = (s / 2) * (top * Math.PI / 30) ** 2 * (1 + 1 / (2 * d.rod)) * (d.bore / 86) ** 0.25 * (d.pistons === 'steel' ? 1.3 : d.pistons === 'cast' ? 1.05 : 1) * (d.rods === 'titan' ? 0.92 : 1);
  const damped = by(d.damper, { rubber: 1, fluid: 1.06, race: 1.12 } as Record<string, number>), [crankBar, crankRpm] = (by(d.crank, LIMITS.crank) as readonly number[]).map(q => q * damped), [rodBar, rodPull] = by(d.rods, LIMITS.rods), [pistonBar, pistonSpeed] = by(d.pistons, LIMITS.pistons), longCrank = d.layout === 'inline' ? 1 + Math.max(0, n - 4) * 0.04 : 1;
  const shake = shaking(d) * (d.damper === 'rubber' ? 1 : 0.92) * (litres / 2) ** 0.4 * (top / 6500), deck = d.deck === 'closed' ? 1.25 : 1, small = (86 / d.bore) ** 0.25;
  const waste = by(d.fuel, { diesel: 0.62, meth: 0.55, e85: 0.7 } as Record<string, number>) ?? 0.78, cools_ = room.cool * help(d, 'cool'), warmth = hp * waste * (1 + worstKnock * 0.012) * (d.crowns === 'ceramic' ? 0.95 : 1), heat = warmth / cools_, runs_ = help(d, 'fast');
  const loads: Load[] = [
    { id: 'block', name: 'Block', share: peak / (by(d.block, LIMITS.block) * deck * small * by(d.mains, { two: 1, four: 1.12, girdle: 1.25 } as Record<string, number>)), says: `${peak.toFixed(0)} bar in the cylinders`, fix: 'a stronger block, a closed deck, better main bearings, or less boost and compression' },
    { id: 'gasket', name: 'Head gasket', share: peak / (by(d.gasket, LIMITS.gasket) * by(d.studs, { bolts: 1, studs: 1.15, race: 1.3 } as Record<string, number>)), says: `${peak.toFixed(0)} bar to seal`, fix: 'a better head gasket or studs' },
    { id: 'crank', name: 'Crankshaft', share: Math.max(peak / crankBar * (d.stroke / 86) ** 0.2, top / crankRpm * (d.stroke / 86) ** 0.4) * longCrank * (1 + 0.05 * shake), says: `${torque.toFixed(0)} N m at up to ${top} rpm`, fix: 'a stronger crankshaft' },
    { id: 'rods', name: 'Connecting rods', share: Math.max(peak / rodBar, pullUp / rodPull), says: `${(pullUp / 9.81 / 1000).toFixed(1)} thousand g at the top`, fix: 'stronger rods, a shorter stroke or a lower rev limit' },
    { id: 'pistons', name: 'Pistons', share: peak / (pistonBar * help(d, 'bar')), says: `${peak.toFixed(0)} bar on their crowns`, fix: 'stronger pistons, oil jets under them, ceramic crowns, or less boost and compression' },
    { id: 'wear', name: 'Piston wear', share: fast / (pistonSpeed * runs_), says: `${fast.toFixed(1)} m/s on average`, fix: 'coated skirts, better rings, harder cylinder walls or better oil, a shorter stroke or a lower rev limit' },
    { id: 'valves', name: 'Valve springs', share: top / floats, says: `the valves float above ${Math.round(floats / 100) * 100} rpm`, fix: 'stronger springs, lighter valves, less lift or a lower rev limit' },
    ...(d.timing !== 'free' && d.valves !== 'ohv2' ? [{ id: 'camDrive', name: 'Cam drive', share: top / by(d.camDrive, { belt: 8000, chain: 10200, gears: 15000 } as Record<string, number>), says: `up to ${top} rpm`, fix: 'a chain or gears' }] : []),
    { id: 'sump', name: 'Oil supply', share: top / by(d.sump, { wet: 8200, baffled: 9800, dry: 15000 } as Record<string, number>), says: d.sump === 'dry' ? 'always there' : 'it foams at high revs', fix: 'baffles or a dry sump' },
    { id: 'knock', name: 'Knock', share: diesel ? 0 : 0.35 + worstKnock * 0.055 + Math.max(0, worstKnock - 9) * 0.06, says: worstKnock > 0.5 ? `asks for ${(OCTANE[d.fuel] + worstKnock).toFixed(0)} octane, gets ${OCTANE[d.fuel]}` : 'burns quietly', fix: 'better fuel, less compression or boost, cooler air, or later ignition' },
    { id: 'heat', name: 'Cooling', share: heat, says: `${(warmth * 0.7355).toFixed(0)} kW into the water, ${(cools_ * 0.7355).toFixed(0)} kW can leave`, fix: 'a larger radiator, a fan, better coolant, more pressure, an oil cooler or a stronger pump' },
    ...(turbo ? [{ id: 'turbo', name: 'Turbo', share: Math.max(full / (type === 'stage' ? 3.6 : diesel ? 3 : 2.5), 0.5) * (d.antilag === 'on' ? 1.25 : 1) * (d.mix > 1 && !diesel ? 1 + (d.mix - 1) * 2 : 1), says: `${full.toFixed(2)} bar`, fix: 'two stages, less boost or a richer mixture' }] : []),
  ];
  const broken = loads.filter(l => l.share > 1.02), worst = Math.max(...loads.map(l => l.share)), frail = broken.filter(l => l.id !== 'heat' && !(l.id === 'wear' && broken.some(o => o.id === 'pistons' && o.share >= l.share)) && !(l.id === 'pistons' && broken.some(o => o.id === 'wear' && o.share > l.share))).reduce((a, l) => a + ((l.share - 1) * (l.id === 'valves' || l.id === 'sump' ? 0.5 : 1)) ** 1.5 * 0.5, 0);
  // ---- How soon it answers
  const blown = turbo ? clamp(1 - at(best.rpm, true).torque / Math.max(1, torque), 0, 0.85) : 0, lag = turbo ? 0.55 * size ** 1.6 * Math.sqrt(litres / 2 / (type === 'twin' || type === 'stage' ? 2 : 1)) ** 0.7 * (d.bearing === 'ball' ? 0.75 : 1) * by(d.wheel, { cast: 1, milled: 0.9, titan: 0.8 } as Record<string, number>) * (d.housing / 0.85) ** 0.5 * (type === 'stage' ? 0.6 : type === 'vgt' ? 0.65 : type === 'electric' ? 0.12 : 1) * (d.antilag === 'on' ? 0.25 : 1) * (0.7 + 0.3 * full) : 0;
  const turns = (0.055 + 0.03 * litres * (d.stroke / 86) ** 1.3 * (d.crank === 'cast' ? 1.1 : d.plane === 'flat' && d.cylinders === '8' ? 0.82 : 1)) * (0.45 + 0.55 * d.flywheel / 100) * (d.pulleys === 'stock' ? 1 : 0.97) * (d.fuel === 'diesel' ? 1 + litres * 0.17 : 1);
  const loss = curve[curve.length - 1], drag = ((0.35 + 0.062 * fast + 0.0014 * fast * fast) * rub + 0.45) * 1e5 * litres / 1000 / (4 * Math.PI); void loss;
  const { mass } = weigh(d, litres), size3 = sizeOfEngine(d), price = priceOf(d, litres);
  const cruise = at(clamp(top * 0.36, 1100, 2600)), economy = 1 / (1 - (d.squeeze) ** -0.3) * 0.499, [, airFuel, perLitre] = FUELS[d.fuel]; void airFuel; void cruise;
  const thirst = (2.6 + 1.55 * litres ** 0.75 + 0.35 * hp / 100) * economy * (diesel ? 0.78 : 1) * (31.5 / perLitre) * (d.mix > 1 && !diesel ? 1 / d.mix ** 0.5 : 1 + Math.max(0, 0.95 - d.mix) * 0.6) * (d.timing === 'free' ? 0.88 : d.timing === 'fixed' ? 1.05 : 1) * by(d.map, { plain: 1, save: 0.9, sport: 1.04, race: 1.1 } as Record<string, number>);
  const life = Math.round(clamp(330000 * runs_ ** 3 * Math.exp(-2.6 * Math.max(0, worst - 0.8)) * (diesel ? 1.6 : 1) * (top > 8000 ? 0.7 : 1), 0, 900000) / 5000) * 5000;
  const loud = by(d.silencer, { quiet: 1, sport: 1.25, open: 1.6 } as Record<string, number>) * (d.cat === 'none' ? 1.08 : 1) * (d.throttles === 'each' ? 1.08 : 1);
  const notes: string[] = [];
  if (worstKnock > 0.5) notes.push(`It knocks: the control unit fires up to ${Math.min(16, worstKnock * 0.95).toFixed(0)}° late, which costs power.`);
  if (diesel && d.squeeze < 14) notes.push('Diesel hardly lights below 14 : 1.'); if (diesel && d.mix < 1.18) notes.push('So little air makes a diesel smoke.');
  if (!diesel && d.mix > 1.15) notes.push('So lean it hardly burns.'); if (floats < top) notes.push(`The valves float above ${Math.round(floats / 100) * 100} rpm.`);
  if (turbo && wakes > 0.6) notes.push('The turbo wakes up very late.'); if (turbo && chokes < 0.8) notes.push('The turbo runs out of breath at high revs.');
  if (nitro) notes.push(`With nitrous: ${Math.round(strong.hp * (1 + nitro))} hp for ${nitroFor} seconds, with the boost key. What the parts bear is counted with it.`);
  if (d.duration - (d.lobe - 110) * 2 > 284 && d.idle < 1000 && d.timing !== 'free') notes.push('With cams this wild it needs a faster idle.');
  if (shake > 1.6 && d.balance === 'none') notes.push('It shakes a lot: more cylinders or balance shafts would calm it.');
  return { litres, curve, torque, torqueAt: best.rpm, hp, hpAt: strong.rpm, redline: top, idle: Math.min(d.idle, top * (d.idle > 1600 ? 0.45 : 0.4)), eight, nitro, nitroFor, blown, lag, spool: turbo ? wakes * top : 0, flywheel: turns, drag, mass, size: size3, loads, worst, frail, life, heat, shake, loud, thirst, price, clean: d.cat === 'none' || d.silencer === 'open' || d.fuel === 'race' || d.fuel === 'meth' ? 'track' : 'road', notes };
}
/** Straight lines between eight points that follow the curve as closely as possible (least squares). */
function fitted(curve: Point[], top: number): number[] {
  const A = Array.from({ length: 8 }, () => Array(9).fill(0) as number[]);
  for (const p of curve) { const x = Math.min(6.9999, p.rpm / top * 7), i = Math.floor(x), v = x - i, w = 1 + 3 * p.rpm / top, c = [[i, 1 - v], [i + 1, v]]; for (const [a, ca] of c) { for (const [b, cb] of c) A[a][b] += w * ca * cb; A[a][8] += w * ca * p.torque; } }
  for (let i = 0; i < 8; i++) A[i][i] += 1e-9;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let k = i; k < 9; k++) A[j][k] -= f * A[i][k]; }
  const points = A.map((r, i) => Math.max(0, r[8] / r[i])); // and just as much power at the best place, however pointed the curve is
  let peak = 0; for (let x = 0; x < 7; x += 0.02) { const k = Math.floor(x); peak = Math.max(peak, (points[k] + (x - k) * (points[k + 1] - points[k])) * x / 7 * top / HP); }
  const hp = Math.max(...curve.map(p => p.hp)), k = peak > 0 ? hp / peak : 1; return points.map(n => n * k);
}
/** How much it shakes at 1 for an ordinary four, before its size counts. */
function shaking(d: EngineDesign) {
  const n = d.cylinders, own = d.layout === 'inline' ? by(n, { 2: 2.2, 3: 1.15, 4: 1, 5: 0.6, 6: 0.12, 8: 0.1 } as Record<string, number>) : d.layout === 'boxer' ? by(n, { 2: 0.7, 4: 0.35, 6: 0.1, 8: 0.1, 12: 0.05 } as Record<string, number>) : by(n, { 2: 1.8, 4: 0.9, 6: 0.55, 8: d.plane === 'flat' ? 0.9 : 0.25, 10: 0.4, 12: 0.06, 16: 0.08 } as Record<string, number>) * (n === '8' && d.angle !== 90 && d.layout === 'v' ? 1.6 : (n === '6' || n === '12') && d.angle !== 60 && d.angle !== 120 && d.layout === 'v' ? 1.5 : 1);
  return own * (d.balance === 'two' ? (n === '4' ? 0.3 : 0.75) : d.balance === 'one' ? (n === '3' || n === '6' || n === '2' ? 0.4 : 0.8) : 1);
}
/** The bottles and pipes. */
const nitrousKg = (d: EngineDesign) => (possible(d, 'nitrous') && d.nitrous !== 'none' ? { small: 9, large: 14, two: 26 }[d.bottle]! : 0);
/** Kilograms, ready to run but without the gearbox. */
function weigh(d: EngineDesign, litres: number) {
  const n = Number(d.cylinders), rows = d.layout === 'inline' ? 1 : 2, heads = d.valves === 'ohv2' ? 0.75 : d.valves.startsWith('sohc') ? 0.9 : 1.1, cyl = (d.bore / 86) ** 1.6 * (d.stroke / 86) ** 0.75, big = 1 + Math.max(0, d.bore - 108) / 22;
  const block = (8 + n * 6.0 * cyl) * by(d.block, { iron: 1.95, cgi: 1.7, alu: 1, billet: 1.02, mag: 0.72 } as Record<string, number>) * (d.deck === 'closed' ? 1.04 : 1) * big, head = (rows * 2 + n * 3.9 * (d.bore / 86) ** 1.8) * heads * (d.headMetal === 'iron' ? 2 : d.headMetal === 'milled' ? 1.02 : 1) * big;
  const crank = (3 + n * 2.9 * (d.stroke / 86) * (d.bore / 86) ** 1.4) * (d.plane === 'flat' && n === 8 ? 0.8 : 1) * big, inner = n * 1.25 * (d.bore / 86) ** 2.6 * by(d.rods, { cast: 1, forged: 1.02, hbeam: 1.05, titan: 0.78 } as Record<string, number>) * (d.pistons === 'steel' ? 1.5 : 1);
  const extras = 25 + 5 * litres ** 0.8 + 9 * d.flywheel / 100 * (litres / 2) ** 0.6 + by(d.headers, { cast: 7, short: 5, step: 7, long: 7, inconel: 3.5 } as Record<string, number>) * (n / 4) ** 0.7 + by(d.blower, { none: 0, roots: 26, screw: 24, centri: 15, turbo: 13, twin: 18, stage: 28, vgt: 15, electric: 22 } as Record<string, number>) * (0.6 + 0.2 * litres) + (charged(d) ? by(d.cooler, { none: 0, air: 6, large: 10, water: 13 } as Record<string, number>) : 0) + (d.sump === 'dry' ? 7 : 0) + (nitrousKg(d)) + (d.mains === 'girdle' ? 5 : d.mains === 'four' ? 1 : 0) - (d.pulleys === 'stock' ? 0 : 1) + (d.oilCooler === 'yes' ? 4 : d.oilCooler === 'large' ? 8 : 0) + (d.fan === 'twin' ? 3 : d.fan === 'electric' ? 1 : 0) + (charged(d) && d.mist === 'yes' ? 6 : 0) + (d.jets === 'none' ? 0 : 0.5) + by(d.radiator, { small: 0, large: 4, race: 7, twin: 14 } as Record<string, number>) + (d.balance === 'two' ? 6 : d.balance === 'one' ? 3 : 0);
  return { mass: block + head + crank + inner + extras };
}
/** Euros: metal, work and every part chosen. */
export function priceOf(d: EngineDesign, litres = litresOf(d)) {
  const n = Number(d.cylinders); let sum = 1500 + n * 210 + litres * 260 + (d.layout === 'inline' ? 0 : n * 60) + (d.limit > 8000 ? (d.limit - 8000) * 1.1 : 0) + (charged(d) ? d.boost * 260 : 0) + (n > 8 ? (n - 8) * 420 : 0);
  for (const k of Object.keys(CHOICES) as ChoiceKey[]) if (possible(d, k)) { const o = (CHOICES[k].of as readonly Option[]).find(o => o[0] === d[k]); if (o) sum += o[3] * (o[4] ? n : ['block', 'crank', 'headMetal'].includes(k) ? 0.6 + 0.2 * litres : 1); }
  return Math.round(sum / 10) * 10;
}

/** What it sounds like: beats from the cylinders, brighter the faster it can turn, and what whistles along. */
export function voiceOf(d: EngineDesign, r: Result): Voice {
  const n = Number(d.cylinders), each = r.litres / n * 1000, deep = (500 / each) ** 0.33, open = r.loud > 1.4 ? 1.5 : r.loud > 1.1 ? 1.2 : 1, high = Math.sqrt(r.redline / 6500), diesel = d.fuel === 'diesel', quick = 0.016 * (each / 500) ** 0.3 / high;
  const burble = d.cylinders === '8' && d.layout !== 'inline' && d.plane === 'cross', shake = burble ? [1, 0.55, 1, 0.8, 0.5, 1, 0.6, 0.9] : d.layout === 'boxer' && d.cylinders === '4' ? [1, 0.6, 0.95, 0.55] : n === 2 ? [1, 0.75] : undefined;
  const hum: [number, number][] = []; if (d.blower === 'roots' || d.blower === 'screw') hum.push([9, 0.05], [18, 0.02]); else if (d.blower === 'centri') hum.push([15, 0.035]); else if (turbine(d)) hum.push([21, 0.02]); if (d.camDrive === 'gears') hum.push([12, 0.03], [13, 0.02]);
  return { cylinders: n, at: [r.redline * 0.24, r.redline * 0.64].map(v => Math.round(v)) as [number, number], notes: [[100 * deep * high, 1, quick], [228 * deep * high, 0.62, quick * 0.58], [520 * deep * high, 0.42 * open, quick * 0.33], [1250 * high, 0.18 * open * high, 0.0026]] as [number, number, number][], uneven: clamp(0.1 + 0.03 * (4 / n), 0.05, 0.25) + (d.timing !== 'free' && d.duration - (d.lobe - 110) * 2 > 284 ? 0.08 : 0), knock: diesel ? 0.4 : 0.04, loud: 0.85 + 0.25 * r.loud, ...(shake ? { shake } : {}), ...(hum.length ? { hum } : {}) };
}
