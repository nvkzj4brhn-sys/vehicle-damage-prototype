// Sorts of road, and how wide each is. Of its own, because the park and the city both need it before anything is built.
/** In the park each may only cross roads of another sort. Earlier ones run on top and set the height at a crossing. */
export const HIGHWAY = 0, ASPHALT = 1, DIRT = 2, TRACK = 3;
/** In the city: with parked cars, with houses, two lanes each way, the same with a strip in the middle, and a ramp of the highway. */
export const STREET = 4, HOME = 5, AVENUE = 6, BOULEVARD = 7, RAMP = 8;
/** m, from the middle to the edge. */
export const HALF_WIDTH = [10.5, 3.6, 2.7, 1.7, 5.5, 4, 7, 9.6, 3.5];
/** How far right of its middle one drives, m. */
export const LANES = [7.8, 1.75, 1.25, 0, 1.7, 1.9, 5.05, 7.55, 0];
/** Not sealed. */
export const isSoft = (kind: number) => kind === DIRT || kind === TRACK;
