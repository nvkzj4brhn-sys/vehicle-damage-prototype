// Shared outline of the sedan: used for both the beam structure and the body skin, so they line up. Metres.
export const HALF_LENGTH = 2.2, HALF_WIDTH = 0.88, SILL = 0.18;
export const ROOF = { front: 0.1, back: -0.9, halfWidth: 0.56, z: 1.38 };
export const SCREEN_BASE = { front: 0.82, back: -1.42, halfWidth: 0.775 };

const BELT: [number, number][] = [[-2.25, 0.86], [-2.0, 0.91], [-1.4, 0.93], [-0.3, 0.92], [0.8, 0.89], [1.4, 0.82], [1.9, 0.74], [2.25, 0.66]];
/** Height of the shoulder line, where the sides meet the hood, windows and trunk. */
export function belt(x: number): number {
  let i = 0;
  while (i < BELT.length - 2 && x > BELT[i + 1][0]) i++;
  const [x0, a] = BELT[i], [x1, b] = BELT[i + 1], slope = (k: number) => {
    const p = BELT[Math.max(k - 1, 0)], q = BELT[Math.min(k + 1, BELT.length - 1)];
    return (q[1] - p[1]) / (q[0] - p[0]);
  };
  const h = x1 - x0, t = Math.min(1, Math.max(0, (x - x0) / h)), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * slope(i) + (3 * t2 - 2 * t3) * b + (t3 - t2) * h * slope(i + 1);
}
/** Half the width of the car at `x`: a rounded rectangle seen from above. */
export function halfWidthAt(x: number): number { return HALF_WIDTH * Math.max(0, 1 - (Math.abs(x) / HALF_LENGTH) ** 5) ** 0.2; }
