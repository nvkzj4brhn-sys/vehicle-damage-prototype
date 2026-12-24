// The builds of the car that can be chosen. All are made by tools/make-sedan.ts and share one body and one physics.
import fine from '../../cars/sedan.json';
import basic from '../../cars/sedan-basic.json';
import nodes from '../../cars/sedan-nodes.json';
import zones from '../../cars/sedan-zones.json';
import both from '../../cars/sedan-both.json';
import type { CarFile } from './sim.ts';

/** What the player chose: the car as it was, or one of the trials to compare it with. */
export type Structure = 'current' | 'nodes' | 'zones' | 'both';
export type Build = 'fine' | 'basic' | 'nodes' | 'zones' | 'both';
export const BUILDS = { fine, basic, nodes, zones, both } as unknown as Record<Build, CarFile>;
export const STRUCTURES: Record<Structure, { name: string; about: string }> = {
  current: { name: 'Current', about: 'The car as before.' },
  nodes: { name: '1: More nodes', about: `${fine.nodes.length} nodes become ${nodes.nodes.length}: finer sheet metal in the hood, trunk, doors and bumpers, and extra points in the fenders, corners, nose and tail. Needs the most computing time.` },
  zones: { name: '2: Crumple zones', about: 'As many nodes as before, but the front, the rear and the panels fold along set lines, with stiffer metal in between.' },
  both: { name: '3: Both together', about: `The ${both.nodes.length} nodes of 1 with the fold lines of 2. Needs as much computing time as 1.` },
};
