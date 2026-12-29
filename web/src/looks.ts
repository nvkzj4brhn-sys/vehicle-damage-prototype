// Pictures and soft shadows of every vehicle, made in Blender by tools/textures.py.
import sedan from '../../cars/look.json';
import sports from '../../cars/sports.look.json';
import hatch from '../../cars/hatch.look.json';
import rally from '../../cars/rally.look.json';
import limo from '../../cars/limo.look.json';
import suv from '../../cars/suv.look.json';
import pickup from '../../cars/pickup.look.json';
import truck from '../../cars/truck.look.json';
import sedanColor from './textures/body-color.webp';
import sedanNormal from './textures/body-normal.webp';
import sedanSurface from './textures/body-surface.webp';
import sportsColor from './textures/sports-color.webp';
import sportsNormal from './textures/sports-normal.webp';
import sportsSurface from './textures/sports-surface.webp';
import hatchColor from './textures/hatch-color.webp';
import hatchNormal from './textures/hatch-normal.webp';
import hatchSurface from './textures/hatch-surface.webp';
import rallyColor from './textures/rally-color.webp';
import rallyNormal from './textures/rally-normal.webp';
import rallySurface from './textures/rally-surface.webp';
import limoColor from './textures/limo-color.webp';
import limoNormal from './textures/limo-normal.webp';
import limoSurface from './textures/limo-surface.webp';
import suvColor from './textures/suv-color.webp';
import suvNormal from './textures/suv-normal.webp';
import suvSurface from './textures/suv-surface.webp';
import pickupColor from './textures/pickup-color.webp';
import pickupNormal from './textures/pickup-normal.webp';
import pickupSurface from './textures/pickup-surface.webp';
import truckColor from './textures/truck-color.webp';
import truckNormal from './textures/truck-normal.webp';
import truckSurface from './textures/truck-surface.webp';
import specialColor from './textures/special-color.webp';
import specialNormal from './textures/special-normal.webp';
import specialSurface from './textures/special-surface.webp';
import serviceColor from './textures/service-color.webp';
import serviceNormal from './textures/service-normal.webp';
import serviceSurface from './textures/service-surface.webp';
import trailerColor from './textures/trailer-color.webp';
import trailerNormal from './textures/trailer-normal.webp';
import trailerSurface from './textures/trailer-surface.webp';
import tankColor from './textures/tank-color.webp';
import tankNormal from './textures/tank-normal.webp';
import tankSurface from './textures/tank-surface.webp';

/** `ao`: soft shadow per point of the parts inside, 0-100. `surface`: soft shadow, roughness and scratches of the outside. `wheel`: the rim, shared by all cars. `repeat`: the pictures are small and repeat. */
export interface Look { ao: number[][]; color: string; normal: string; surface: string; repeat?: boolean; wheel?: Record<string, { pos: number[]; normal: number[]; ao: number[]; idx: number[] }> }
export const LOOKS: Record<string, Look> = {
  sedan: { ...sedan, color: sedanColor, normal: sedanNormal, surface: sedanSurface },
  sports: { ...sports, color: sportsColor, normal: sportsNormal, surface: sportsSurface },
  hatch: { ...hatch, color: hatchColor, normal: hatchNormal, surface: hatchSurface },
  rally: { ...rally, color: rallyColor, normal: rallyNormal, surface: rallySurface }, // painted by tools/rally-textures.py
  limo: { ...limo, color: limoColor, normal: limoNormal, surface: limoSurface },
  suv: { ...suv, color: suvColor, normal: suvNormal, surface: suvSurface },
  pickup: { ...pickup, color: pickupColor, normal: pickupNormal, surface: pickupSurface },
  truck: { ...truck, color: truckColor, normal: truckNormal, surface: truckSurface },
  tank: { ao: [], color: tankColor, normal: tankNormal, surface: tankSurface, repeat: true },
  ...Object.fromEntries(['buggy', 'proto'].map(id => [id, { ao: [], color: specialColor, normal: specialNormal, surface: specialSurface }])),
  ...Object.fromEntries(['bus', 'firetruck'].map(id => [id, { ao: [], color: serviceColor, normal: serviceNormal, surface: serviceSurface }])),
  ...Object.fromEntries(['semi', 'cargo', 'caravan', 'carrier'].map(id => [id, { ao: [], color: trailerColor, normal: trailerNormal, surface: trailerSurface }])),
};
