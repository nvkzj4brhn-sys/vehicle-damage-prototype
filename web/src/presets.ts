// Crash tests. The car starts just short of the obstacle and slides along +x.
export interface BoxDef { x: number; y: number; halfX: number; halfY: number; height: number; yaw: number }
export interface PoleDef { x: number; y: number; radius: number }
export interface Preset {
  id: string; name: string; speed: number; // km/h
  heading: number;                          // which way the car points, radians
  gap: number;                              // metres between car and obstacle at the start
  camera: [number, number, number];         // viewpoint in physics axes, facing the impact
  boxes: BoxDef[]; poles: PoleDef[];
}

const deg = Math.PI / 180;
export const PRESETS: Preset[] = [
  { id: 'wall', name: 'Full wall', speed: 56, heading: 0, gap: 3, camera: [-0.9, -6.8, 3.4], boxes: [{ x: 1.5, y: 0, halfX: 1.5, halfY: 3, height: 1.8, yaw: 0 }], poles: [] },
  { id: 'offset', name: 'Offset block', speed: 56, heading: 0, gap: 3, camera: [-1.4, -6.2, 3.6], boxes: [{ x: 1.5, y: -1.13, halfX: 1.5, halfY: 0.98, height: 1.5, yaw: 0 }], poles: [] },
  { id: 'pole', name: 'Pole', speed: 40, heading: 0, gap: 3, camera: [3.6, -4.2, 3.6], boxes: [], poles: [{ x: 0.15, y: 0, radius: 0.15 }] },
  { id: 'angled', name: 'Angled wall', speed: 56, heading: 0, gap: 3, camera: [-0.6, -6.6, 4.2], boxes: [{ x: 1.5, y: 0, halfX: 1.5, halfY: 3.5, height: 1.8, yaw: 30 * deg }], poles: [] },
  { id: 'side', name: 'Side into pole', speed: 32, heading: 90 * deg, gap: 3, camera: [4.4, -4.4, 3], boxes: [], poles: [{ x: 0.15, y: 0.1, radius: 0.15 }] },
];
