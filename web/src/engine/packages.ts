// Quick tuning for the workshop: whole packages, each of which sets several parts and measures at once, always starting from the engine the car comes with. The garage has the same ones in simple; what is fitted there is taken over from here when the workshop opens.
import type { Upgrades } from '../upgrades.ts';
import { cleanDesign, optionsOf, OWN, possible, turbine, type ChoiceKey, type EngineDesign } from './design.ts';
import { engineFor, fits } from './fit.ts';

type Some = Partial<EngineDesign>;
export interface Pack { id: string; name: string; about: string; /** What it sets; `d` is the engine as it is now, `own` the car's own. */ set(d: EngineDesign, own: EngineDesign): Some; /** Of no use with this engine. */ not?(d: EngineDesign): boolean }
export interface Group { id: string; name: string; packs: Pack[] }
const diesel = (d: EngineDesign) => d.fuel === 'diesel', part = <K extends keyof EngineDesign>(o: EngineDesign, ...k: K[]) => Object.fromEntries(k.map(q => [q, o[q]])) as Some;
/** The better one of two, in the order of a list. */
const least = (list: string[], now: string, want: string) => (list.indexOf(now) > list.indexOf(want) ? now : want);
const RODS = ['cast', 'forged', 'hbeam', 'titan'], PISTONS = ['cast', 'hyper', 'forged', 'coated', 'steel'], CRANKS = ['cast', 'forged', 'billet'], GASKETS = ['fibre', 'steel', 'rings'], SPRINGS = ['single', 'double', 'air'], RADIATORS = ['small', 'large', 'race', 'twin'], SUMPS = ['wet', 'baffled', 'dry'], METALS = ['mag', 'alu', 'iron', 'cgi', 'billet'], FUELS = ['e5', 'p98', 'race'];
/** What more boost asks for around it. */
const tough = (d: EngineDesign, hard: boolean): Some => ({ deck: 'closed', gasket: least(GASKETS, d.gasket, hard ? 'rings' : 'steel'), studs: hard ? 'race' : 'studs', mains: hard ? 'girdle' : 'four', crank: least(CRANKS, d.crank, hard ? 'billet' : 'forged'), rods: least(RODS, d.rods, hard ? 'hbeam' : 'forged'), pistons: least(PISTONS, d.pistons, 'forged'), block: hard ? least(METALS, d.block, 'cgi') : d.block, jets: hard ? 'two' : 'one', radiator: least(RADIATORS, d.radiator, hard ? 'twin' : 'race'), oilCooler: hard ? 'large' : 'yes', fan: 'twin' });
const petrol = (d: EngineDesign, squeeze: number): Some => (diesel(d) ? {} : { squeeze: Math.min(d.squeeze, squeeze), fuel: FUELS.includes(d.fuel) ? least(FUELS, d.fuel, 'p98') : d.fuel, injection: d.injection === 'dual' ? 'dual' : 'direct' });
/** A car that has a turbo already gets more than it had. */
const more = (own: EngineDesign, boost: number) => (turbine(own) ? Math.max(boost, own.boost * 1.35) : boost);
const wear = (d: EngineDesign, hard: boolean): Some => ({ skirts: hard ? 'carbon' : 'graphite', rings: hard ? 'nitride' : 'steel', liners: hard ? 'plasma' : 'nickel', oil: hard ? 'race' : 'synth', crank: least(CRANKS, d.crank, hard ? 'billet' : 'forged'), rods: least(RODS, d.rods, hard ? 'titan' : 'hbeam'), pistons: least(PISTONS, d.pistons, hard ? 'coated' : 'forged'), springs: least(SPRINGS, d.springs, hard ? 'air' : 'double'), valveMetal: hard ? 'titan' : d.valveMetal === 'steel' ? 'sodium' : d.valveMetal, sump: least(SUMPS, d.sump, hard ? 'dry' : 'baffled'), camDrive: hard || d.camDrive === 'gears' ? 'gears' : 'chain', damper: hard ? 'race' : 'fluid', radiator: least(RADIATORS, d.radiator, 'large') });
const revs = (by: number, hard: boolean) => (d: EngineDesign, own: EngineDesign): Some => ({ ...wear(d, hard), limit: Math.round(own.limit * by / 100) * 100 });

export const GROUPS: Group[] = [
  { id: 'charge', name: 'More air', packs: [
    { id: 'own', name: 'As in the car', about: 'Charging and strength as built', set: (_, o) => part(o, 'blower', 'boost', 'turboSize', 'housing', 'cooler', 'bearing', 'gate', 'wheel', 'antilag', 'mist', 'squeeze', 'fuel', 'injection', 'deck', 'gasket', 'studs', 'mains', 'crank', 'rods', 'pistons', 'block', 'jets', 'radiator', 'oilCooler', 'fan', 'mix') },
    { id: 'blower', name: 'Supercharger', about: 'Power at once, from low revs', set: d => ({ ...tough(d, false), ...petrol(d, 9.6), blower: 'screw', boost: 0.6, cooler: 'water' }), not: diesel },
    { id: 'small', name: 'Light turbo', about: 'Awake early, for everyday use', set: d => ({ ...tough(d, false), ...petrol(d, 9.6), blower: diesel(d) ? 'vgt' : 'turbo', boost: diesel(d) ? Math.max(1.6, d.boost) : 0.8, turboSize: 80, housing: 0.7, cooler: 'large', bearing: 'ball' }) },
    { id: 'large', name: 'Big turbo', about: 'Late, and then a lot', set: (d, o) => ({ ...tough(d, true), ...petrol(d, 8.8), blower: 'turbo', boost: diesel(d) ? 2.95 : more(o, 1.5), turboSize: 125, housing: 0.95, cooler: 'water', bearing: 'ball', gate: 'outer', wheel: 'milled' }) },
    { id: 'stage', name: 'Two-stage turbo', about: 'Early and a lot', set: (d, o) => ({ ...tough(d, true), ...petrol(d, 8.8), blower: 'stage', boost: diesel(d) ? 3.3 : more(o, 1.6), turboSize: 110, housing: 0.85, cooler: 'water', bearing: 'ball', gate: 'two', wheel: 'milled' }) },
  ] },
  { id: 'map', name: 'Engine control', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'map', 'spark') }, { id: 'save', name: 'Economy', about: 'Less fuel, less power', set: () => ({ map: 'save' }) },
    { id: 'sport', name: 'Sport', about: '2% more', set: () => ({ map: 'sport' }) }, { id: 'race', name: 'Racing', about: '4% more, with better fuel', set: d => ({ map: 'race', ...(diesel(d) || !FUELS.includes(d.fuel) ? {} : { fuel: 'race' }) }) },
  ] },
  { id: 'intake', name: 'Air intake', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'duct', 'filter', 'plenum', 'throttles', 'throttle', 'runner', 'ports') },
    { id: 'cold', name: 'Cold air', about: 'Cooler and freer', set: (_, o) => ({ ...part(o, 'plenum', 'throttles', 'runner', 'ports'), duct: 'cold', filter: 'open', throttle: o.throttle * 1.08 }) },
    { id: 'race', name: 'Racing', about: 'Short pipes, large chamber, milled ports', set: (_, o) => ({ duct: 'cold', filter: 'ram', plenum: 'large', ports: 'cnc', throttles: o.throttles === 'each' ? 'each' : 'two', throttle: o.throttle * (o.throttles === 'one' ? 0.9 : 1.1), runner: o.runner * 0.75 }) },
    { id: 'trumpets', name: 'Open trumpets', about: 'A throttle for every cylinder', set: (d, o) => ({ duct: 'cold', filter: 'open', ports: 'cnc', plenum: 'plain', throttles: 'each', throttle: Math.max(44, d.bore * 0.56), runner: o.runner * 0.65 }) },
  ] },
  { id: 'exhaust', name: 'Exhaust system', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'headers', 'header', 'silencer', 'cat', 'pipe', 'coat', 'cross') },
    { id: 'sport', name: 'Sport', about: 'Freer and louder', set: (_, o) => ({ headers: o.headers === 'cast' ? 'short' : o.headers, silencer: o.silencer === 'open' ? 'open' : 'sport', cat: o.cat === 'none' ? 'none' : 'sport', pipe: o.pipe * 1.12, header: o.header, coat: 'bare', cross: 'h' }) },
    { id: 'race', name: 'Open racing', about: 'No silencer. For the track only', set: (_, o) => ({ headers: 'long', silencer: 'open', cat: 'none', pipe: o.pipe * 1.25, header: 560, coat: 'ceramic', cross: 'x' }) },
  ] },
  { id: 'cam', name: 'Camshaft', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'duration', 'lift', 'lobe', 'lobes', 'timing', 'idle') },
    { id: 'low', name: 'Torque', about: 'For towing and mud', set: (_, o) => ({ duration: o.duration - 18, lift: o.lift - 0.4, lobe: 112, lobes: 'plain', idle: o.idle }) },
    { id: 'sport', name: 'Sport', about: 'More at the top', set: (d, o) => ({ duration: o.duration + 20, lift: o.lift + 0.8, lobe: 109, lobes: 'roller', springs: least(SPRINGS, d.springs, 'double'), idle: o.idle + 100 }) },
    { id: 'race', name: 'Racing', about: 'Weak below, wild above', set: (d, o) => ({ duration: o.duration + 40, lift: o.lift + 1.8, lobe: 106, lobes: 'roller', springs: least(SPRINGS, d.springs, 'double'), valveMetal: 'titan', idle: o.idle + (diesel(o) ? 150 : 350) }) },
  ] },
  { id: 'revs', name: 'Rev limit', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'limit', 'springs', 'valveMetal', 'rods', 'crank', 'pistons', 'skirts', 'rings', 'liners', 'oil', 'sump', 'camDrive', 'damper') },
    { id: 'more', name: '8% faster', about: 'Stronger springs and rods', set: revs(1.08, false) }, { id: 'race', name: '16% faster', about: 'Forged and coated inside', set: revs(1.16, true) }, { id: 'most', name: '30% faster', about: 'As in a racing car', set: revs(1.3, true) },
  ] },
  { id: 'wheel', name: 'Flywheel', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'flywheel', 'pulleys') }, { id: 'heavy', name: 'Heavy', about: 'Runs smoothly, pulls away gently', set: () => ({ flywheel: 140, pulleys: 'stock' }) },
    { id: 'light', name: 'Light', about: 'Revs up sooner', set: () => ({ flywheel: 65, pulleys: 'light' }) }, { id: 'race', name: 'Racing', about: 'Revs up at once', set: () => ({ flywheel: 40, pulleys: 'small' }) },
  ] },
  { id: 'nitrous', name: 'Nitrous oxide', packs: [
    { id: 'own', name: 'None', about: '', set: () => ({ nitrous: 'none' }) }, { id: 'small', name: 'Small', about: 'A fifth more for 8 seconds', set: () => ({ nitrous: 'dry', bottle: 'small' }) },
    { id: 'large', name: 'Large', about: 'A third more for 14 seconds', set: d => ({ ...tough(d, false), nitrous: 'wet', bottle: 'large' }) }, { id: 'race', name: 'Racing', about: 'Half as much again for 25 seconds', set: d => ({ ...tough(d, true), nitrous: 'port', bottle: 'two' }) },
  ] },
  { id: 'last', name: 'Cooling and life', packs: [
    { id: 'own', name: 'Standard', about: 'As built', set: (_, o) => part(o, 'radiator', 'fan', 'coolant', 'cap', 'pump', 'oilCooler', 'thermostat', 'skirts', 'rings', 'liners', 'oil', 'crowns') },
    { id: 'more', name: 'Cooler', about: 'Large radiator, fan and oil cooler', set: d => ({ radiator: least(RADIATORS, d.radiator, 'large'), fan: 'electric', oilCooler: 'yes', cap: 'high', thermostat: 'cool' }) },
    { id: 'race', name: 'Endurance', about: 'Everything cool, hardly any wear', set: () => ({ radiator: 'twin', fan: 'twin', coolant: 'dry', cap: 'high', pump: 'high', oilCooler: 'large', thermostat: 'cool', skirts: 'carbon', rings: 'nitride', liners: 'plasma', oil: 'race', crowns: 'ceramic' }) },
  ] },
];
/** Whether this group means anything for the engine. */
export const suits = (d: EngineDesign, g: Group) => !(g.id === 'nitrous' && diesel(d));
/** A screw compressor stands high between the rows; where there is no room for it, one beside the engine does. */
export function apply(chassis: string, d: EngineDesign, p: Pack): EngineDesign { const e = cleanDesign({ ...d, ...p.set(d, OWN[chassis]) }, d), flat = { ...e, blower: 'centri' }; return e.blower === 'screw' && !fits(chassis, e) && fits(chassis, flat) ? flat : e; }
/** Whether it is what is in the engine now. */
export const has = (chassis: string, d: EngineDesign, p: Pack) => { const b = apply(chassis, d, p), now = cleanDesign(d, d); return (Object.keys(b) as (keyof EngineDesign)[]).every(k => b[k] === now[k]); };
/** Which parts help against what is too much. */
const AGAINST: Record<string, ChoiceKey[]> = { block: ['mains', 'deck', 'block'], gasket: ['gasket', 'studs'], crank: ['crank', 'damper'], rods: ['rods'], pistons: ['pistons', 'crowns', 'jets', 'mist'], wear: ['skirts', 'rings', 'liners', 'oil', 'pistons'], valves: ['springs', 'valveMetal', 'lobes'], camDrive: ['camDrive'], sump: ['sump'], knock: ['fuel', 'cooler', 'injection', 'thermostat', 'mist', 'headMetal', 'ignition', 'valveMetal'], heat: ['radiator', 'fan', 'coolant', 'cap', 'pump', 'oilCooler'], turbo: ['blower', 'antilag'] };
/** The same engine with stronger parts wherever something bears too much: each time the cheapest that is enough, or else the one that helps most. */
export function strengthened(chassis: string, d: EngineDesign): EngineDesign {
  for (let i = 0; i < 40; i++) {
    const r = engineFor(chassis, d); let found: EngineDesign | undefined;
    for (const load of r.loads.filter(l => l.share > 1).sort((a, b) => b.share - a.share)) {
      const tries = (AGAINST[load.id] ?? []).filter(k => possible(d, k)).flatMap(k => optionsOf(d, k).filter(o => o[0] !== d[k] && !(k === 'fuel' && !['p98', 'race'].includes(o[0])) && !(k === 'blower' && o[0] !== 'stage')).map(o => cleanDesign({ ...d, [k]: o[0] }, d))).filter(e => fits(chassis, e) || !fits(chassis, d))
        .map(e => { const q = engineFor(chassis, e); return { e, share: q.loads.find(l => l.id === load.id)?.share ?? 0, price: q.price, hp: q.hp }; }).filter(t => t.share < load.share - 0.001 && t.hp > r.hp * 0.95);
      const enough = tries.filter(t => t.share <= 1).sort((a, b) => a.price - b.price)[0], best = enough ?? tries.sort((a, b) => a.share - b.share)[0]; if (best) { found = best.e; break; }
    }
    if (!found) break; d = found;
  }
  return d;
}
/** The car's own engine with everything that has been fitted in the garage. */
export function taken(chassis: string, u: Upgrades): EngineDesign {
  const own = u.own ?? OWN[chassis]; let d = own; const put = (group: string, id: string) => { d = apply(chassis, d, GROUPS.find(g => g.id === group)!.packs.find(p => p.id === id)!); };
  if (u.own) { if (u.nitro && u.nitro !== 'stock' && own.fuel !== 'diesel' && own.nitrous === 'none') put('nitrous', u.nitro); return u.idle ? cleanDesign({ ...d, idle: d.idle + u.idle }, d) : d; }
  if (u.engine === 'chip' || u.engine === 'cams' || u.engine === 'blower' || u.engine === 'turbo') {
    if (u.engine === 'blower' && !turbine(own)) put('charge', 'blower'); else if (turbine(own)) d = cleanDesign({ ...d, ...tough(d, u.engine !== 'chip'), ...(u.engine !== 'chip' && diesel(own) ? { blower: 'stage' } : {}), boost: Math.min(diesel(own) ? (u.engine === 'chip' ? 2.95 : 3.5) : 2.4, own.boost * (u.engine === 'chip' ? 1.15 : u.engine === 'cams' ? 1.35 : 1.5)), mix: diesel(own) ? own.mix : 0.86 }, d);
    else if (u.engine === 'turbo') put('charge', 'large'); else if (u.engine === 'cams') put('charge', 'small');
    put('map', 'sport'); if (u.engine === 'cams') put('exhaust', 'sport'); if (u.engine !== 'turbo') put('intake', 'cold');
  }
  if (u.intake) put('intake', u.intake); if (u.pipes) put('exhaust', u.pipes); if (u.camshaft) put('cam', u.camshaft); if (u.revs) put('revs', u.revs); if (u.flywheel) put('wheel', u.flywheel);
  if (u.nitro && !diesel(own)) put('nitrous', u.nitro); if (u.idle) d = cleanDesign({ ...d, idle: d.idle + u.idle }, d);
  return d === own ? own : { ...strengthened(chassis, d), name: `Tuned ${own.name}`.slice(0, 32) };
}
