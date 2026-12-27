// What an engine of one's own is made of: every choice and measure, what it costs, and the sets to start from. What comes of it is worked out in model.ts.

/** id, name, what it means, price in euros (`each`: for every cylinder). */
export type Option = readonly [string, string, string, number, ('each')?];
export interface Choice { name: string; tab: Tab; of: readonly Option[] }
export interface Measure { name: string; tab: Tab; from: number; to: number; step: number; unit: string; about: string }
export const TABS = [['chassis', 'Chassis'], ['block', 'Block'], ['inside', 'Crank and pistons'], ['head', 'Head and valves'], ['air', 'Intake'], ['boost', 'Boost'], ['fuel', 'Fuel and spark'], ['exhaust', 'Exhaust'], ['cooling', 'Oil and cooling'], ['looks', 'Looks']] as const;
export type Tab = (typeof TABS)[number][0];

export const CHOICES = {
  layout: { name: 'Layout', tab: 'block', of: [['inline', 'Inline', 'All in a row: simple, slim and long', 0], ['v', 'V', 'Two rows on one crankshaft: short and stiff', 900], ['boxer', 'Boxer', 'Lying flat: low and smooth, but wide', 1200], ['w', 'W', 'Two narrow Vs: very short for its cylinders', 6500]] },
  cylinders: { name: 'Cylinders', tab: 'block', of: [['2', '2', '', 0], ['3', '3', '', 0], ['4', '4', '', 0], ['5', '5', '', 0], ['6', '6', '', 0], ['8', '8', '', 0], ['10', '10', '', 0], ['12', '12', '', 0], ['16', '16', '', 0]] },
  block: { name: 'Block', tab: 'block', of: [['iron', 'Cast iron', 'Heavy, cheap and strong', 0], ['cgi', 'Compacted iron', 'Half as strong again, for high pressure', 900], ['alu', 'Aluminium', 'Half the weight, gives way sooner', 700], ['billet', 'Milled aluminium', 'Cut from one piece: light and very strong', 9500], ['mag', 'Magnesium', 'The lightest and the weakest', 7000]] },
  deck: { name: 'Top of the block', tab: 'block', of: [['open', 'Open deck', 'Water all around the cylinders', 0], ['closed', 'Closed deck', 'A quarter stronger under boost', 650]] },
  gasket: { name: 'Head gasket', tab: 'block', of: [['fibre', 'Fibre', 'Up to about 95 bar', 0], ['steel', 'Layered steel', 'Up to about 160 bar', 220], ['rings', 'Copper and rings', 'Holds almost anything', 1400]] },
  crank: { name: 'Crankshaft', tab: 'inside', of: [['cast', 'Cast', 'For everyday engines', 0], ['forged', 'Forged', 'For high torque and revs', 900], ['billet', 'Milled from steel', 'For racing', 3800]] },
  plane: { name: 'Crank throws', tab: 'inside', of: [['cross', 'Even and smooth', 'A V8 burbles with it', 0], ['flat', 'Flat plane', 'Light, revs freely and screams; shakes more', 700]] },
  rods: { name: 'Connecting rods', tab: 'inside', of: [['cast', 'Powder metal', 'As in most cars', 0], ['forged', 'Forged', 'Half as strong again', 60, 'each'], ['hbeam', 'H-beam', 'For racing and high boost', 160, 'each'], ['titan', 'Titanium', 'A third lighter: for very high revs', 620, 'each']] },
  pistons: { name: 'Pistons', tab: 'inside', of: [['cast', 'Cast', 'Quiet and cheap', 0], ['hyper', 'High silicon', 'Harder, a little more heat', 25, 'each'], ['forged', 'Forged', 'Tough under boost and revs', 95, 'each'], ['coated', 'Forged and coated', 'Less friction, takes more heat', 190, 'each'], ['steel', 'Steel', 'Heavy: for diesels and extreme pressure', 240, 'each']] },
  balance: { name: 'Balance shafts', tab: 'inside', of: [['none', 'None', 'Nothing to turn', 0], ['one', 'One', 'Calms three and six cylinders', 180], ['two', 'Two', 'Calms large fours', 320]] },
  valves: { name: 'Valve gear', tab: 'head', of: [['ohv2', 'Pushrods, 2 valves', 'Small, light and cheap; dislikes revs', 0], ['sohc2', 'One camshaft, 2 valves', 'Simple', 250], ['sohc3', 'One camshaft, 3 valves', 'Breathes better', 450], ['dohc4', 'Two camshafts, 4 valves', 'Breathes well at high revs', 900], ['dohc5', 'Two camshafts, 5 valves', 'Tiny valves for the highest revs', 1900]] },
  headMetal: { name: 'Cylinder head', tab: 'head', of: [['iron', 'Cast iron', 'Heavy and hot', 0], ['alu', 'Aluminium', 'Light and cool, so it knocks later', 500], ['milled', 'Milled aluminium', 'Better cooling still', 4200]] },
  ports: { name: 'Ports', tab: 'head', of: [['cast', 'As cast', 'Rough walls', 0], ['ported', 'Ported by hand', '8% more flow', 900], ['cnc', 'Milled', '14% more flow', 2200]] },
  timing: { name: 'Variable valves', tab: 'head', of: [['fixed', 'Fixed', 'Good at one speed only', 0], ['intake', 'Intake cam turns', 'A wider range', 450], ['both', 'Both cams turn', 'Wider still', 850], ['switch', 'Second cam for high revs', 'Two engines in one', 1500], ['free', 'Without camshafts', 'Every valve on its own', 9800]] },
  springs: { name: 'Valve springs', tab: 'head', of: [['single', 'Single', 'Enough for 6,500 rpm or so', 0], ['double', 'Double', 'A third more revs', 14, 'each'], ['air', 'Air springs', 'Never float, as in Formula 1', 900, 'each']] },
  valveMetal: { name: 'Valves', tab: 'head', of: [['steel', 'Steel', 'As built', 0], ['sodium', 'Filled with sodium', 'Stay cooler: less knock', 60, 'each'], ['titan', 'Titanium', 'Lighter: higher revs', 260, 'each']] },
  camDrive: { name: 'Cam drive', tab: 'head', of: [['belt', 'Belt', 'Quiet, up to 7,500 rpm', 0], ['chain', 'Chain', 'Lasts, up to 9,500 rpm', 150], ['gears', 'Gears', 'Exact at any speed, and they sing', 2400]] },
  manifold: { name: 'Intake manifold', tab: 'air', of: [['plain', 'Fixed pipes', 'Fill the cylinders best at one speed', 0], ['two', 'Two lengths', 'Long at low revs, short at high', 480], ['endless', 'Any length', 'The right length at every speed', 2600]] },
  throttles: { name: 'Throttles', tab: 'air', of: [['one', 'One', 'Simple', 0], ['two', 'Two', 'More air for large engines', 280], ['each', 'One per cylinder', 'Open trumpets: instant answer', 210, 'each']] },
  filter: { name: 'Air filter', tab: 'air', of: [['box', 'Closed box', 'Quiet', 0], ['open', 'Open filter', 'A little freer', 120], ['ram', 'Ram air duct', 'The freest, best at speed', 650]] },
  blower: { name: 'Charging', tab: 'boost', of: [['none', 'None', 'Breathes by itself', 0], ['roots', 'Roots blower', 'Boost at once, but heats the air', 2400], ['screw', 'Screw compressor', 'Boost at once, cooler', 3900], ['centri', 'Centrifugal blower', 'Boost grows with the revs', 3100], ['turbo', 'One turbo', 'Free power from the exhaust, with a delay', 1700], ['twin', 'Two turbos', 'Small ones that wake up sooner', 3300], ['stage', 'Small and large turbo', 'Early boost and high boost', 5600], ['vgt', 'Turbo, moving vanes', 'Wakes up very early', 3800], ['electric', 'Turbo, electric motor', 'No delay at all', 11500]] },
  cooler: { name: 'Charge cooler', tab: 'boost', of: [['none', 'None', 'Hot air: less power, early knock', 0], ['air', 'Air cooler', 'As in most turbo cars', 420], ['large', 'Large air cooler', 'Colder air than the small one', 950], ['water', 'Water cooler', 'The coolest air and short pipes', 2100]] },
  bearing: { name: 'Turbo bearings', tab: 'boost', of: [['plain', 'Plain', 'Swim in oil', 0], ['ball', 'Ball bearings', 'Spin up a quarter sooner', 900]] },
  antilag: { name: 'Anti-lag', tab: 'boost', of: [['off', 'Off', 'Kind to the turbo', 0], ['on', 'On', 'Fuel burns in the exhaust and keeps the turbo spinning; wears it out', 1300]] },
  fuel: { name: 'Fuel', tab: 'fuel', of: [['e5', 'Petrol 95', 'From any pump', 0], ['p98', 'Petrol 98', 'Knocks a little later', 0], ['race', 'Race petrol 105', 'Knocks late, very expensive to run', 0], ['e85', 'Ethanol E85', 'Cools and knocks late; needs a third more', 380], ['meth', 'Methanol', 'Cools the most, needs twice as much', 900], ['diesel', 'Diesel', 'Lights itself: high compression, low revs, much torque', 2600]] },
  injection: { name: 'Fuel system', tab: 'fuel', of: [['carb', 'Carburettor', 'Simple and imprecise', 0], ['port', 'Into the ports', 'As in most petrol engines', 450], ['direct', 'Into the cylinders', 'Cools the charge: later knock', 1600], ['dual', 'Both', 'The best of both', 2500]] },
  ignition: { name: 'Ignition', tab: 'fuel', of: [['dist', 'Distributor', 'Weak at high revs and boost', 0], ['coils', 'A coil per cylinder', 'Strong and exact', 55, 'each'], ['twin', 'Two plugs per cylinder', 'Burns faster: good for wide bores', 130, 'each']] },
  headers: { name: 'Exhaust manifold', tab: 'exhaust', of: [['cast', 'Cast iron', 'Cheap and restrictive', 0], ['short', 'Short pipes', 'Freer', 450], ['step', '4 into 2 into 1', 'More in the middle', 1300], ['long', '4 into 1', 'More at the top', 1300], ['inconel', 'Racing alloy, 4 into 1', 'Half the weight, never cracks', 6800]] },
  silencer: { name: 'Silencer', tab: 'exhaust', of: [['quiet', 'Standard', 'Quiet', 0], ['sport', 'Sport', 'Freer and louder', 700], ['open', 'Open pipe', 'No silencer at all', 250]] },
  cat: { name: 'Catalytic converter', tab: 'exhaust', of: [['cat', 'Standard', 'Clean, holds back the most', 0], ['sport', 'Racing', 'Cleans a little, flows better', 900], ['none', 'None', 'Not allowed on the road', 0]] },
  sump: { name: 'Oil', tab: 'cooling', of: [['wet', 'Oil pan', 'Foams at high revs and in fast bends', 0], ['baffled', 'Oil pan with baffles', 'Good up to 8,500 rpm', 260], ['dry', 'Dry sump', 'Separate tank: sits lower, less drag', 4600]] },
  oilCooler: { name: 'Oil cooler', tab: 'cooling', of: [['none', 'None', '', 0], ['yes', 'Fitted', 'Carries off a tenth more heat', 480]] },
  radiator: { name: 'Radiator', tab: 'cooling', of: [['small', 'As in the car', 'Made for its own engine', 0], ['large', 'Large', '45% more', 420], ['race', 'Racing', 'More than twice as much', 1500]] },
  pump: { name: 'Water pump', tab: 'cooling', of: [['belt', 'Driven by a belt', '', 0], ['electric', 'Electric', 'Costs less power, cools more evenly', 520]] },
  covers: { name: 'Valve covers', tab: 'looks', of: [['smooth', 'Smooth', '', 0], ['ribbed', 'Ribbed', '', 120], ['crackle', 'Crackle paint', '', 90], ['carbon', 'Carbon', '', 900]] },
  pipes: { name: 'Intake', tab: 'looks', of: [['metal', 'Bare metal', '', 0], ['black', 'Black', '', 60], ['polished', 'Polished', '', 350], ['carbon', 'Carbon', '', 1400]] },
  finish: { name: 'Exhaust pipes', tab: 'looks', of: [['raw', 'Raw steel', '', 0], ['blue', 'Heat-blued titanium', '', 900], ['white', 'White ceramic', '', 450], ['wrap', 'Wrapped', '', 80]] },
} as const satisfies Record<string, Choice>;
export type ChoiceKey = keyof typeof CHOICES;

export const MEASURES = {
  angle: { name: 'Angle between the rows', tab: 'block', from: 45, to: 120, step: 15, unit: '°', about: 'Wide is low; 90° suits eight cylinders, 60° six and twelve.' },
  bore: { name: 'Bore', tab: 'block', from: 60, to: 145, step: 0.5, unit: ' mm', about: 'How wide each cylinder is. Wide leaves room for large valves, but the flame has further to go.' },
  stroke: { name: 'Stroke', tab: 'block', from: 48, to: 170, step: 0.5, unit: ' mm', about: 'How far the pistons travel. Long gives torque, short allows revs.' },
  rod: { name: 'Rod length', tab: 'inside', from: 1.4, to: 2.2, step: 0.05, unit: ' × stroke', about: 'Long rods rub less and pull softer at the top; the block grows taller.' },
  squeeze: { name: 'Compression', tab: 'inside', from: 7, to: 22, step: 0.1, unit: ' : 1', about: 'High gets more out of the fuel, until petrol knocks. Diesel needs 14 or more.' },
  flywheel: { name: 'Flywheel weight', tab: 'inside', from: 40, to: 160, step: 5, unit: '%', about: 'Light revs up at once, heavy runs smoothly.' },
  valveSize: { name: 'Valve size', tab: 'head', from: 80, to: 108, step: 1, unit: '%', about: 'Of the largest that fits well. Above 100% they nearly touch.' },
  duration: { name: 'Cam duration', tab: 'head', from: 200, to: 320, step: 2, unit: '°', about: 'How long the valves stay open. Long moves the power to high revs and idles roughly.' },
  lift: { name: 'Valve lift', tab: 'head', from: 6, to: 16, step: 0.2, unit: ' mm', about: 'How far they open. More air, more work for the springs.' },
  runner: { name: 'Length of the intake pipes', tab: 'air', from: 120, to: 800, step: 10, unit: ' mm', about: 'Waves in the pipes push more air in at one engine speed: long at low, short at high revs.' },
  throttle: { name: 'Throttle opening', tab: 'air', from: 35, to: 120, step: 1, unit: ' mm', about: 'Too small chokes it at high revs.' },
  boost: { name: 'Boost pressure', tab: 'boost', from: 0.2, to: 3.5, step: 0.05, unit: ' bar', about: 'How much more air than the engine would take by itself. Needs strong parts, cool air and less compression.' },
  turboSize: { name: 'Turbo size', tab: 'boost', from: 60, to: 160, step: 5, unit: '%', about: 'Small wakes up early and runs out of breath; large is late and strong at the top.' },
  spark: { name: 'Ignition timing', tab: 'fuel', from: -10, to: 8, step: 1, unit: '°', about: 'Against the best for power. Later (minus) avoids knock and costs power, earlier knocks.' },
  mix: { name: 'Mixture', tab: 'fuel', from: 0.78, to: 1.6, step: 0.01, unit: ' λ', about: 'Below 1 is rich: cool and strong. Above is lean: saves fuel. Diesels need at least 1.2, or they smoke.' },
  limit: { name: 'Rev limit', tab: 'fuel', from: 1800, to: 13000, step: 100, unit: ' rpm', about: 'Where the engine is cut off. High asks a lot of every moving part.' },
  idle: { name: 'Idle speed', tab: 'fuel', from: 500, to: 1600, step: 50, unit: ' rpm', about: 'Wild cams need more to keep running.' },
  header: { name: 'Length of the exhaust pipes', tab: 'exhaust', from: 250, to: 1200, step: 10, unit: ' mm', about: 'Up to where they join. Long helps at low revs, short at high.' },
  pipe: { name: 'Exhaust width', tab: 'exhaust', from: 38, to: 130, step: 1, unit: ' mm', about: 'Too narrow holds the engine back at high revs.' },
} as const satisfies Record<string, Measure>;
export type MeasureKey = keyof typeof MEASURES;
export const COLORS = { coverColor: { name: 'Color of the covers', own: '#b3261e' }, blockColor: { name: 'Color of the block', own: '#8d9295' }, hoseColor: { name: 'Color of the hoses', own: '#1d1e20' } } as const;
export type ColorKey = keyof typeof COLORS;

export type EngineDesign = { name: string } & { [K in ChoiceKey]: string } & { [K in MeasureKey]: number } & { [K in ColorKey]: string };

/** How many cylinders each layout can have. */
export const COUNTS: Record<string, string[]> = { inline: ['2', '3', '4', '5', '6', '8'], v: ['2', '4', '6', '8', '10', '12', '16'], boxer: ['2', '4', '6', '8', '12'], w: ['8', '12', '16'] };
export const charged = (d: EngineDesign) => d.blower !== 'none', turbine = (d: EngineDesign) => ['turbo', 'twin', 'stage', 'vgt', 'electric'].includes(d.blower);
/** What can be chosen as things stand; the rest is hidden. */
export function possible(d: EngineDesign, k: ChoiceKey | MeasureKey | ColorKey): boolean {
  if (k === 'angle') return d.layout === 'v'; if (k === 'plane') return d.layout === 'v' && d.cylinders === '8';
  if (k === 'boost' || k === 'cooler') return charged(d); if (k === 'turboSize' || k === 'bearing' || k === 'antilag') return turbine(d);
  if (k === 'spark' || k === 'ignition' || k === 'injection') return d.fuel !== 'diesel';
  if (k === 'camDrive') return d.timing !== 'free' && d.valves !== 'ohv2'; if (k === 'springs' || k === 'duration') return d.timing !== 'free';
  return true;
}
/** The options of a choice that fit the rest of the engine. */
export const optionsOf = (d: EngineDesign, k: ChoiceKey): readonly Option[] => (CHOICES[k].of as readonly Option[]).filter(o => (k === 'cylinders' ? COUNTS[d.layout].includes(o[0]) : k === 'timing' && d.valves === 'ohv2' ? ['fixed', 'intake'].includes(o[0]) : k === 'throttles' && charged(d) ? o[0] !== 'each' : true));

const BASE: EngineDesign = {
  name: 'New engine', layout: 'inline', cylinders: '4', angle: 90, block: 'alu', deck: 'open', gasket: 'steel', bore: 86, stroke: 86, crank: 'cast', plane: 'cross', rods: 'cast', pistons: 'cast', balance: 'none', rod: 1.65, squeeze: 10.5, flywheel: 100,
  valves: 'dohc4', headMetal: 'alu', ports: 'cast', timing: 'intake', springs: 'single', valveMetal: 'steel', camDrive: 'chain', valveSize: 100, duration: 240, lift: 9.6, manifold: 'plain', throttles: 'one', filter: 'box', runner: 420, throttle: 64,
  blower: 'none', cooler: 'air', bearing: 'plain', antilag: 'off', boost: 0.8, turboSize: 100, fuel: 'e5', injection: 'port', ignition: 'coils', spark: 0, mix: 0.9, limit: 6500, idle: 800,
  headers: 'cast', silencer: 'quiet', cat: 'cat', header: 500, pipe: 58, sump: 'wet', oilCooler: 'none', radiator: 'small', pump: 'belt', covers: 'smooth', pipes: 'black', finish: 'raw', coverColor: COLORS.coverColor.own, blockColor: COLORS.blockColor.own, hoseColor: COLORS.hoseColor.own,
};
const from = (name: string, d: Partial<EngineDesign>): EngineDesign => ({ ...BASE, ...d, name });

/** Close to what each vehicle comes with: where a design starts. */
export const OWN: Record<string, EngineDesign> = {
  sedan: from('Sedan 2.5', { bore: 89, stroke: 100, limit: 6500, squeeze: 10.4, duration: 232, runner: 480, timing: 'intake' }),
  sports: from('Sports V8 5.0', { layout: 'v', cylinders: '8', bore: 94, stroke: 90, squeeze: 11, limit: 7600, duration: 262, lift: 11, timing: 'both', crank: 'forged', rods: 'forged', pistons: 'forged', springs: 'double', runner: 380, throttles: 'two', throttle: 70, headers: 'short', silencer: 'sport', pipe: 84, sump: 'baffled', fuel: 'p98', idle: 900, ports: 'ported' }),
  hatch: from('Hatchback 1.5', { cylinders: '3', bore: 82, stroke: 94, limit: 6500, duration: 230, runner: 460, throttle: 52, pipe: 48 }),
  suv: from('SUV V6 4.0', { layout: 'v', cylinders: '6', angle: 60, bore: 95, stroke: 94, limit: 6000, duration: 226, runner: 520, throttle: 76, pipe: 70, idle: 700, block: 'iron' }),
  pickup: from('Pickup V8 5.0', { layout: 'v', cylinders: '8', bore: 92, stroke: 94, squeeze: 10, limit: 5600, idle: 650, duration: 218, runner: 540, throttle: 82, pipe: 76, valves: 'ohv2', block: 'iron' }),
  rally: from('Rally 2.0 turbo', { bore: 86, stroke: 86, squeeze: 9, blower: 'turbo', boost: 1.45, turboSize: 95, cooler: 'large', bearing: 'ball', limit: 7000, idle: 1000, duration: 246, deck: 'closed', crank: 'forged', rods: 'hbeam', pistons: 'forged', springs: 'double', headers: 'short', silencer: 'sport', cat: 'sport', pipe: 76, fuel: 'p98', injection: 'direct', sump: 'baffled', radiator: 'large', runner: 340, throttle: 68, oilCooler: 'yes' }),
  buggy: from('Buggy flat four 2.3', { layout: 'boxer', cylinders: '4', bore: 94, stroke: 83, squeeze: 10.2, limit: 6500, idle: 900, duration: 232, springs: 'double', runner: 340, throttle: 46, pipe: 56, headers: 'short', silencer: 'sport', cat: 'none', valves: 'ohv2', timing: 'fixed' }),
  proto: from('Le Mans V8 4.6', { layout: 'v', cylinders: '8', plane: 'flat', bore: 94, stroke: 83, squeeze: 13, limit: 8400, idle: 1200, duration: 290, lift: 12.6, timing: 'both', ports: 'cnc', springs: 'double', valveMetal: 'titan', camDrive: 'gears', block: 'billet', deck: 'closed', gasket: 'rings', crank: 'billet', rods: 'titan', pistons: 'coated', injection: 'direct', fuel: 'race', runner: 250, throttles: 'each', throttle: 54, headers: 'step', silencer: 'open', cat: 'none', pipe: 90, sump: 'dry', radiator: 'race', balance: 'none', pipes: 'carbon', covers: 'carbon' }),
  truck: from('Truck diesel 12.7', { cylinders: '6', block: 'cgi', deck: 'closed', gasket: 'rings', headMetal: 'iron', bore: 130, stroke: 160, squeeze: 17.5, fuel: 'diesel', blower: 'vgt', boost: 2.4, turboSize: 85, cooler: 'large', crank: 'forged', rods: 'hbeam', pistons: 'steel', limit: 2100, idle: 550, mix: 1.45, duration: 208, lift: 13, runner: 500, throttle: 110, pipe: 125, headers: 'cast', camDrive: 'gears', springs: 'double', timing: 'fixed', radiator: 'small' }),
  bus: from('Bus diesel 7.7', { cylinders: '6', block: 'cgi', deck: 'closed', gasket: 'rings', headMetal: 'iron', bore: 110, stroke: 135, squeeze: 17, fuel: 'diesel', blower: 'vgt', boost: 2.3, turboSize: 80, cooler: 'large', crank: 'forged', rods: 'hbeam', pistons: 'steel', limit: 2300, idle: 600, mix: 1.4, duration: 208, lift: 11, runner: 480, throttle: 90, pipe: 100, headers: 'cast', camDrive: 'gears', springs: 'double', timing: 'fixed', radiator: 'small' }),
  firetruck: from('Fire truck diesel 9.0', { cylinders: '6', block: 'cgi', deck: 'closed', gasket: 'rings', headMetal: 'iron', bore: 115, stroke: 145, squeeze: 17, fuel: 'diesel', blower: 'vgt', boost: 2.7, turboSize: 86, cooler: 'large', crank: 'forged', rods: 'hbeam', pistons: 'steel', limit: 2400, idle: 600, mix: 1.45, duration: 210, lift: 12, runner: 480, throttle: 100, pipe: 110, headers: 'cast', camDrive: 'gears', springs: 'double', timing: 'fixed', radiator: 'small' }),
};
export const CHASSIS = Object.keys(OWN);
/** How much room there is under the hood: length, width and height, mm. */
export const ROOM: Record<string, [number, number, number]> = { sedan: [800, 760, 700], sports: [900, 860, 640], hatch: [570, 700, 670], suv: [900, 870, 780], pickup: [960, 880, 800], rally: [660, 780, 680], buggy: [900, 1000, 760], proto: [980, 880, 660], truck: [1500, 1150, 1300], bus: [1450, 1100, 1250], firetruck: [1450, 1100, 1250] };
/** Ideas to start from, on any chassis they fit. */
export const IDEAS: [string, string, EngineDesign][] = [
  ['Small turbo', 'Three cylinders, 1.2 litres', from('Small turbo', { cylinders: '3', bore: 75, stroke: 90, squeeze: 10, blower: 'turbo', boost: 1.1, turboSize: 80, injection: 'direct', limit: 6300, timing: 'both', duration: 224, deck: 'closed', throttle: 50, pipe: 52, runner: 380, crank: 'forged', rods: 'forged', pistons: 'hyper', balance: 'one', fuel: 'p98' })],
  ['High-revving four', '2.0 litres, 9,000 rpm', from('High-revving four', { bore: 87, stroke: 84, squeeze: 11.6, limit: 9000, duration: 276, lift: 11.6, timing: 'switch', ports: 'ported', springs: 'double', crank: 'forged', rods: 'hbeam', pistons: 'forged', runner: 270, throttle: 66, headers: 'step', header: 560, silencer: 'sport', pipe: 66, sump: 'baffled', fuel: 'p98', idle: 900 })],
  ['Smooth six', 'Inline, 3.0 litres', from('Smooth six', { cylinders: '6', bore: 84, stroke: 90, squeeze: 11, limit: 7000, duration: 246, lift: 10, timing: 'both', manifold: 'two', runner: 420, throttle: 74, pipe: 70, headers: 'short', crank: 'forged', springs: 'double', fuel: 'p98' })],
  ['Tuner six', 'Iron block and one large turbo', from('Tuner six', { cylinders: '6', block: 'iron', deck: 'closed', gasket: 'rings', bore: 86, stroke: 86, squeeze: 8.6, blower: 'turbo', boost: 1.8, turboSize: 120, cooler: 'large', bearing: 'ball', limit: 7800, duration: 264, lift: 10.6, timing: 'intake', ports: 'ported', crank: 'forged', rods: 'hbeam', pistons: 'forged', springs: 'double', headers: 'long', silencer: 'sport', cat: 'none', pipe: 100, throttle: 90, runner: 300, fuel: 'e85', sump: 'baffled', radiator: 'race', oilCooler: 'yes' })],
  ['Pushrod V8', '6.2 litres, no fuss', from('Pushrod V8', { layout: 'v', cylinders: '8', valves: 'ohv2', timing: 'fixed', bore: 103, stroke: 92, squeeze: 10.7, limit: 6600, duration: 264, lift: 14, ports: 'ported', springs: 'double', valveMetal: 'sodium', crank: 'forged', rods: 'forged', pistons: 'hyper', throttle: 92, runner: 380, headers: 'short', pipe: 92, silencer: 'sport', fuel: 'p98', camDrive: 'chain', coverColor: '#1f5fa8' })],
  ['Dragster V8', 'A screw compressor and methanol', from('Dragster V8', { layout: 'v', cylinders: '8', valves: 'ohv2', timing: 'fixed', block: 'billet', deck: 'closed', gasket: 'rings', bore: 106, stroke: 95, squeeze: 9, blower: 'screw', boost: 1.6, cooler: 'water', limit: 7000, duration: 280, lift: 15.4, ports: 'cnc', springs: 'double', valveMetal: 'titan', crank: 'billet', rods: 'hbeam', pistons: 'forged', throttles: 'two', throttle: 100, runner: 200, headers: 'long', silencer: 'open', cat: 'none', pipe: 120, fuel: 'meth', sump: 'dry', radiator: 'race', oilCooler: 'yes', idle: 1100, covers: 'ribbed', pipes: 'polished' })],
  ['Flat-plane V8', '4.5 litres, 9,000 rpm', from('Flat-plane V8', { layout: 'v', cylinders: '8', plane: 'flat', bore: 94, stroke: 81, squeeze: 12.5, limit: 9000, duration: 284, lift: 12, timing: 'both', ports: 'cnc', springs: 'double', valveMetal: 'titan', crank: 'forged', rods: 'titan', pistons: 'coated', injection: 'direct', fuel: 'p98', manifold: 'two', runner: 260, throttles: 'two', throttle: 76, headers: 'long', header: 620, silencer: 'sport', cat: 'sport', pipe: 94, sump: 'dry', radiator: 'race', oilCooler: 'yes', idle: 1000, finish: 'blue' })],
  ['Boxer turbo', 'Flat four, 2.5 litres', from('Boxer turbo', { layout: 'boxer', bore: 99, stroke: 79, squeeze: 8.6, blower: 'turbo', boost: 1.1, limit: 7000, duration: 244, deck: 'closed', crank: 'forged', rods: 'forged', pistons: 'forged', springs: 'double', pipe: 76, throttle: 72, cooler: 'large', fuel: 'p98', radiator: 'large', sump: 'baffled' })],
  ['Racing V10', '5.0 litres, 11,000 rpm', from('Racing V10', { layout: 'v', cylinders: '10', angle: 90, bore: 96, stroke: 69, squeeze: 13, limit: 11000, duration: 304, lift: 13, timing: 'both', ports: 'cnc', springs: 'air', valveMetal: 'titan', camDrive: 'gears', block: 'billet', deck: 'closed', gasket: 'rings', crank: 'billet', rods: 'titan', pistons: 'coated', headMetal: 'milled', injection: 'direct', ignition: 'twin', fuel: 'race', throttles: 'each', filter: 'ram', runner: 180, throttle: 52, headers: 'inconel', header: 480, silencer: 'open', cat: 'none', pipe: 112, sump: 'dry', radiator: 'race', oilCooler: 'yes', pump: 'electric', flywheel: 50, idle: 1300, covers: 'carbon', pipes: 'carbon', finish: 'blue' })],
  ['Grand V12', '6.5 litres, smooth and strong', from('Grand V12', { layout: 'v', cylinders: '12', angle: 60, bore: 94, stroke: 78, squeeze: 12.6, limit: 8700, duration: 280, lift: 11.6, timing: 'both', ports: 'cnc', springs: 'double', valveMetal: 'titan', crank: 'forged', rods: 'titan', pistons: 'coated', injection: 'direct', fuel: 'p98', manifold: 'endless', runner: 330, throttles: 'two', throttle: 84, headers: 'long', header: 620, silencer: 'sport', cat: 'sport', pipe: 115, sump: 'dry', radiator: 'race', oilCooler: 'yes', idle: 950 })],
  ['Quad-turbo W16', '8.0 litres, everything there is', from('Quad-turbo W16', { layout: 'w', cylinders: '16', block: 'billet', deck: 'closed', gasket: 'rings', bore: 86, stroke: 86, squeeze: 9, blower: 'stage', boost: 1.6, turboSize: 95, cooler: 'water', bearing: 'ball', limit: 6900, duration: 246, timing: 'both', ports: 'cnc', springs: 'double', crank: 'billet', rods: 'titan', pistons: 'forged', injection: 'dual', fuel: 'p98', throttles: 'two', throttle: 110, runner: 260, headers: 'inconel', silencer: 'sport', cat: 'sport', pipe: 130, sump: 'dry', radiator: 'race', oilCooler: 'yes', covers: 'carbon' })],
  ['Torque diesel', '3.0 litres, six cylinders', from('Torque diesel', { cylinders: '6', block: 'cgi', deck: 'closed', gasket: 'rings', bore: 84, stroke: 90, squeeze: 16.5, fuel: 'diesel', blower: 'stage', boost: 2, cooler: 'large', crank: 'forged', rods: 'hbeam', pistons: 'steel', limit: 4900, mix: 1.3, duration: 214, lift: 8.6, runner: 400, throttle: 70, pipe: 80, idle: 700, camDrive: 'chain', timing: 'intake', springs: 'double' })],
];

const HEX = /^#[0-9a-f]{6}$/;
/** A design in which everything exists and fits together; whatever does not is as in `base`. */
export function cleanDesign(from: unknown, base: EngineDesign = BASE): EngineDesign {
  const f = (from ?? {}) as Record<string, unknown>, d: Record<string, unknown> = { ...base };
  if (typeof f.name === 'string' && f.name.trim()) d.name = f.name.trim().slice(0, 32);
  for (const [k, c] of Object.entries(CHOICES)) if (c.of.some(o => o[0] === f[k])) d[k] = f[k];
  for (const [k, m] of Object.entries(MEASURES)) { const n = f[k]; if (typeof n === 'number' && Number.isFinite(n)) d[k] = Math.round(Math.min(m.to, Math.max(m.from, n)) / m.step) * m.step; if (typeof d[k] === 'number') d[k] = Number((d[k] as number).toFixed(2)); }
  for (const k of Object.keys(COLORS)) if (typeof f[k] === 'string' && HEX.test(f[k] as string)) d[k] = f[k];
  const e = d as EngineDesign; if (!COUNTS[e.layout].includes(e.cylinders)) e.cylinders = COUNTS[e.layout].reduce((a, b) => (Math.abs(+b - +e.cylinders) < Math.abs(+a - +e.cylinders) ? b : a));
  for (const k of Object.keys(CHOICES) as ChoiceKey[]) { const of = optionsOf(e, k); if (!of.some(o => o[0] === e[k])) e[k] = of[of.length - 1][0]; }
  if (e.fuel === 'diesel') e.mix = Math.max(e.mix, 1); return e;
}
export const isDesign = (d: unknown): d is EngineDesign => !!d && typeof d === 'object' && typeof (d as EngineDesign).layout === 'string' && typeof (d as EngineDesign).bore === 'number';
/** Some fields mean more than others: whether two designs differ in more than name and looks. */
export const alike = (a: EngineDesign, b: EngineDesign) => (Object.keys(a) as (keyof EngineDesign)[]).every(k => a[k] === b[k]);
