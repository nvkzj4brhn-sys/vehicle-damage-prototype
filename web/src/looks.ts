// Pictures and soft shadows of every vehicle, made in Blender by tools/textures.py.
import sedan from '../../cars/look.json';
import sports from '../../cars/sports.look.json';
import hatch from '../../cars/hatch.look.json';
import suv from '../../cars/suv.look.json';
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
import suvColor from './textures/suv-color.webp';
import suvNormal from './textures/suv-normal.webp';
import suvSurface from './textures/suv-surface.webp';
import truckColor from './textures/truck-color.webp';
import truckNormal from './textures/truck-normal.webp';
import truckSurface from './textures/truck-surface.webp';

/** `ao`: soft shadow per point of the parts inside, 0-100. `surface`: soft shadow, roughness and scratches of the outside. `wheel`: the rim, shared by all cars. */
export interface Look { ao: number[][]; color: string; normal: string; surface: string; wheel?: Record<string, { pos: number[]; normal: number[]; ao: number[]; idx: number[] }> }
export const LOOKS: Record<string, Look> = {
  sedan: { ...sedan, color: sedanColor, normal: sedanNormal, surface: sedanSurface },
  sports: { ...sports, color: sportsColor, normal: sportsNormal, surface: sportsSurface },
  hatch: { ...hatch, color: hatchColor, normal: hatchNormal, surface: hatchSurface },
  suv: { ...suv, color: suvColor, normal: suvNormal, surface: suvSurface },
  truck: { ...truck, color: truckColor, normal: truckNormal, surface: truckSurface },
};
