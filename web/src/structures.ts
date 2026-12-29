// The builds of a vehicle that can be chosen. All of one vehicle share its body and one physics; garage/ makes them.
export { bodyOf, carOf, CARRIER, isTrailer, MODELS, sizeOf, TRAILERS, trailersFor, type Build } from './garage/index.ts';

/** What the player chose: the car as it was, or one of the trials to compare it with. */
export type Structure = 'current' | 'nodes' | 'zones' | 'both';
export const STRUCTURES: Record<Structure, { name: string; about: string }> = {
  current: { name: 'Current', about: 'The cars as before.' },
  nodes: { name: '1: More nodes', about: 'About one and a half times as many nodes: finer sheet metal in the hood, trunk, doors and bumpers, and extra points in the fenders, corners, nose and tail. Needs the most computing time.' },
  zones: { name: '2: Crumple zones', about: 'As many nodes as before, but the front, the rear and the panels fold along set lines, with stiffer metal in between.' },
  both: { name: '3: Both together', about: 'The nodes of 1 with the fold lines of 2. Needs as much computing time as 1.' },
};
