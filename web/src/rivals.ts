// Those who wait at the drag strip: each with a car of their own, tuned in their own way, the next one always quicker than the one before.
import { cleanDesign, IDEAS, OWN, type EngineDesign } from './engine/design.ts';
import { KITS, kitted, type Style } from './garage/extras.ts';
import type { Upgrades } from './upgrades.ts';

/** `takes`: seconds over each of LENGTHS in drag.ts, measured in the simulation. `driver`: how soon they go, see DRIVERS there. */
export interface StripRival { id: string; name: string; says: string; vehicle: string; more: Upgrades; style: Style; driver: string; takes: [number, number, number] }
const idea = (vehicle: string, name: string, change: Partial<EngineDesign> = {}) => cleanDesign({ ...IDEAS.find(i => i[0] === name)![2], ...change }, OWN[vehicle]);
const dressed = (vehicle: string, kit: string, color: string): Style => kitted(vehicle, { color }, KITS.find(k => k[0] === kit)![2]);
const SLICK: Upgrades = { gearbox: 'race', diff: 'sport', tires: 'slick' };

export const STRIP_RIVALS: StripRival[] = [
  { id: 'runabout', name: 'Mika', says: 'A small car as it left the factory', vehicle: 'hatch', more: {}, style: { color: '#1f9d9a' }, driver: 'easy', takes: [11.04, 17.12, 31.48] },
  { id: 'diesel', name: 'Brandt', says: 'A pickup that came for the torque', vehicle: 'pickup', more: { own: idea('pickup', 'Torque diesel'), tires: 'sport' }, style: { color: '#5a3a22' }, driver: 'easy', takes: [9.84, 15.11, 27.54] },
  { id: 'rig', name: 'Moreau', says: 'Seven tonnes and an engine from another world', vehicle: 'truck', more: { ...SLICK, engine: 'turbo', weight: -12, nitro: 'large', cogs: [2.98, 2.3, 1.83, 1.47, 1.18, 0.95, 0.77, 0.63] }, style: { color: '#d8568f' }, driver: 'pro', takes: [9.66, 14.46, 26.60] },
  { id: 'family', name: 'Hale', says: 'The family car, with a chip and sport tires', vehicle: 'suv', more: { engine: 'chip', tires: 'sport' }, style: { color: '#e9e8e2' }, driver: 'easy', takes: [9.22, 14.42, 26.68] },
  { id: 'screamer', name: 'Park', says: 'A small car with an engine that turns 9,000 rpm', vehicle: 'hatch', more: { ...SLICK, own: idea('hatch', 'High-revving four'), weight: -12 }, style: dressed('hatch', 'Street', '#f0b90b'), driver: 'quick', takes: [8.86, 13.45, 24.27] },
  { id: 'silent', name: 'Okafor', says: 'Electric: no gears, no noise, all its torque at once', vehicle: 'limo', more: { tires: 'sport' }, style: { color: '#1c1e21' }, driver: 'quick', takes: [7.74, 11.82, 21.57] },
  { id: 'beach', name: 'Silva', says: 'Hardly any weight and a boxer turbo behind the seats', vehicle: 'buggy', more: { own: idea('buggy', 'Boxer turbo'), tires: 'sport', cogs: [3.1, 1.9, 1.3, 0.95, 0.72] }, style: { color: '#2f7a45' }, driver: 'quick', takes: [7.75, 11.68, 21.27] },
  { id: 'sleeper', name: 'Novak', says: 'Looks like nothing. Open the hood', vehicle: 'sedan', more: { ...SLICK, own: idea('sedan', 'Tuner six'), weight: -8 }, style: { color: '#8d9399' }, driver: 'quick', takes: [7.90, 11.38, 19.55] },
  { id: 'muscle', name: 'Keller', says: 'A methanol V8 with a screw compressor', vehicle: 'pickup', more: { ...SLICK, own: idea('pickup', 'Dragster V8'), weight: -12 }, style: dressed('pickup', 'Muscle', '#6b3f94'), driver: 'pro', takes: [7.37, 10.82, 19.80] },
  { id: 'stage', name: 'Lindqvist', says: 'Four driven wheels and a very quick gearbox', vehicle: 'rally', more: { ...SLICK, engine: 'cams', weight: -8, cogs: [5.12, 2.54, 1.64, 1.13, 0.8, 0.59] }, style: dressed('rally', 'Rally', '#1f5fa8'), driver: 'quick', takes: [6.38, 9.97, 18.64] },
  { id: 'track', name: 'Tanaka', says: 'A sports car straight from the race track', vehicle: 'sports', more: { ...SLICK, engine: 'cams', weight: -8, nitro: 'small' }, style: dressed('sports', 'Track', '#e2700f'), driver: 'quick', takes: [6.20, 9.31, 17.20] },
  { id: 'sixteen', name: 'Rossi', says: 'Sixteen cylinders, four turbos', vehicle: 'sports', more: { ...SLICK, own: idea('sports', 'Quad-turbo W16'), weight: -12, nitro: 'large' }, style: dressed('sports', 'Wide body', '#c8160f'), driver: 'pro', takes: [5.80, 8.31, 15.26] },
  { id: 'champion', name: 'Vega', says: 'The quickest car here. Bring everything you have', vehicle: 'proto', more: { ...SLICK, engine: 'turbo', nitro: 'large', hybrid: 'attack' }, style: dressed('proto', 'Track', '#2f7a45'), driver: 'pro', takes: [5.79, 8.26, 14.99] },
];
