// What drivers make of a fire engine with its siren on, the player's own as well as the one that comes by itself: whoever is ahead of it or comes towards it pulls over and stops until it is past, on roads with
// several lanes a gap opens in the middle, and those who would cross its way hold, even at a green light. The police are not among these: to them the others only move over a little, see police.ts.
import type { Driver, Thing } from './traffic.ts';

/** `still`: how long it has been standing, s: then nobody waits for it any longer. `nose`, `tail`: how long it is before and behind its middle, m. */
export interface Siren { x: number; y: number; z: number; hx: number; hy: number; v: number; nose: number; tail: number; still: number }
/** A driver who makes room. `heard`: for how long they have heard it, `slow`: how long they take to understand, `left`: how long they stay after it has passed, s, `goal`: how far they move over, m to the left, `stop`: it is close, `behind`: it comes from behind, `waits`: it stands right behind and cannot get past, `held`: for how long, s. */
export interface Room { heard: number; slow: number; left: number; goal: number; stop: boolean; behind: boolean; waits: boolean; held: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)), PATIENCE = 6; // s
/** Whether this driver is in the way of one of them, and how. */
export function heard(c: Driver, sirens: Siren[]): Pick<Room, 'stop' | 'behind' | 'waits'> | undefined {
  let found: Pick<Room, 'stop' | 'behind' | 'waits'> | undefined;
  for (const s of sirens) {
    const dx = c.px - s.x, dy = c.py - s.y, on = dx * s.hx + dy * s.hy, same = s.hx * c.hx + s.hy * c.hy; if (s.still > PATIENCE || Math.abs(c.pz - s.z) > 4 || Math.abs(same) < 0.5) continue;
    if (on < -(s.tail + c.type.shape.nose + 1.5) || on > clamp(45 + s.v * 4, 60, 140) || Math.abs(s.hx * dy - s.hy * dx) > 9 + Math.max(0, on - 40) * 0.25) continue;
    found = { stop: !!found?.stop || on < clamp(24 + s.v * 2.2 + (same < 0 ? c.v * 1.5 : 0), 26, 85), behind: !!found?.behind || (same > 0 && on < 85), waits: !!found?.waits || (same > 0 && on < 35 && s.v < 3) };
  }
  return found;
}
/** Whether one of them is about to cross this place, seen by somebody who gets there in the direction (hx, hy). `left`: who turns left also waits for one that comes towards them. */
export function crosses(sirens: Siren[], x: number, y: number, z: number, hx: number, hy: number, left = false): boolean {
  return sirens.some(s => { const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy), face = s.hx * hx + s.hy * hy; return s.still < PATIENCE && Math.abs(z - s.z) < 5 && d < clamp(42 + s.v * 4.5, 55, 130) && (dx * s.hx + dy * s.hy > 0.8 * d || d < 6) && (Math.abs(face) < 0.75 || (left && face < 0)); });
}
/** Whether somebody is about to cross in front of this one, `time` seconds from now, who does not stop. */
export function crossed(c: Driver, x: number, y: number, time: number, things: Thing[]) {
  for (const t of things) { if (t.car === c || Math.abs((t.z ?? c.pz) - c.pz) > 4) continue; const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy), v = Math.hypot(t.vx, t.vy); if (v < 2.5 || d > 60 || Math.abs(t.hx * c.hx + t.hy * c.hy) > 0.75) continue; if ((dx * t.vx + dy * t.vy) / Math.max(d, 1) / v > 0.6 && d / v < time) return true; if (d < 9) return true; } return false;
}
