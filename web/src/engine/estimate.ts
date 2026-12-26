// What a car would do with an engine, worked out in a moment instead of driven: from standstill to 100 km/h, and how fast it gets.
import { carOf } from '../garage/index.ts';
import type { Upgrades } from '../upgrades.ts';
import { tuneOf, type Vehicle } from '../vehicles.ts';
import { rebuilt } from '../upgrades.ts';

export function estimate(v: Vehicle, more: Upgrades): { hundred: number; top: number } {
  const t = tuneOf(v, { aids: 'all', manual: false, more }), body = rebuilt(v, more).body, m = body.mass, R = carOf(v.id, v.id === 'truck' ? 'fine' : 'basic').wheels[0].radius * 0.97, gears = Array.from({ length: t.gears }, (_, i) => t[`gear${i + 1}`] * t.final), curve = Array.from({ length: 8 }, (_, i) => t[`torque${i}`]);
  const share = t.driveF >= 1 ? body.front : t.driveF <= 0 ? 1 - body.front : 1, grip = m * 9.81 * share * 1.0; let speed = 0, gear = 0, shift = 0, boost = 0, hundred = Infinity, top = 0;
  for (let time = 0; time < 90; time += 0.02) {
    const rpm = Math.max(t.redline * 0.3, speed / R * gears[gear] * 9.549), x = Math.min(6.999, rpm / t.redline * 7), i = Math.floor(x); if (t.blown > 0) boost += ((rpm > t.spool * 0.5 ? Math.min(1, 0.25 + rpm / t.spool) : 0.3) - boost) * Math.min(1, 0.02 * 2.3 / Math.max(0.05, t.lag));
    if (rpm > t.redline * 0.97 && gear < gears.length - 1) { gear++; shift = t.shiftTime; continue; }
    const torque = rpm > t.redline ? 0 : (curve[i] + (x - i) * (curve[i + 1] - curve[i])) * (t.blown > 0 ? 1 - t.blown * (1 - boost) : 1), pull = (shift -= 0.02) > 0 ? 0 : Math.min(grip * (t.driveF > 0 && t.driveF < 1 ? 1 : t.driveF >= 1 ? 0.85 : 1.15), torque * gears[gear] / R * 0.9);
    speed += (pull - 0.6 * t.drag * speed * speed - m * 0.13) / (m * 1.06) * 0.02; if (speed < 0) speed = 0; if (hundred === Infinity && speed > 27.78) hundred = time; top = Math.max(top, speed);
  }
  return { hundred, top: top * 3.6 };
}
