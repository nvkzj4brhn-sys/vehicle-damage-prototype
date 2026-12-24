// Shows the driving forces and the impact forces on the car: arrows in the 3D view, and the numbers beside them.
import * as THREE from 'three';
import type { Forces } from './sim.ts';

const WHEEL = 16, EACH = 20, KN = 0.00016;  // metres of arrow per newton
const LOAD = '#0b63ce', GRIP = '#1d8a4e', SLIDE = '#d8261c', SPRING = '#f7c600', SPEED = '#1b1b1b', MIDDLE = '#ff7a00';
const at = (f: Forces, o: number) => new THREE.Vector3(f[o], f[o + 1], f[o + 2]);

class Arrows {
  /** In physics axes. */
  readonly group = new THREE.Group();
  protected arrows: THREE.Group[] = [];
  protected used = 0;
  protected arrow(from: THREE.Vector3, way: THREE.Vector3, color: string) {
    const long = way.length();
    let a = this.arrows[this.used];
    if (!a) {
      a = new THREE.Group();
      const rod = new THREE.Mesh(ROD, look(color)), tip = new THREE.Mesh(TIP, rod.material);
      rod.renderOrder = tip.renderOrder = 20; a.add(rod, tip); this.arrows.push(a); this.group.add(a);
    }
    if (long < 0.03) { a.scale.setScalar(1e-6); this.used++; return; }
    a.scale.setScalar(1); a.position.copy(from); a.quaternion.setFromUnitVectors(UP, way.multiplyScalar(1 / long));
    const tip = Math.min(0.16, long * 0.5);
    a.children[0].scale.set(1, long - tip, 1); a.children[1].scale.set(tip / 0.16, tip / 0.16, tip / 0.16); a.children[1].position.y = long - tip;
    ((a.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(color);
    this.used++;
  }
}

export class ForceView extends Arrows {
  private middle: THREE.Mesh;
  constructor() {
    super();
    this.group.visible = false;
    this.middle = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), look(MIDDLE)); this.middle.renderOrder = 20;
    this.group.add(this.middle);
  }
  /** `was` and `u`: the state before and how far the picture is between the two. */
  update(f: Forces, was: Forces | undefined, u: number) {
    const v = was ? f.map((q, i) => was[i] + (q - was[i]) * u) as Forces : f;
    this.used = 0;
    this.middle.position.copy(at(v, 0));
    this.arrow(at(v, 0), at(v, 3).multiplyScalar(0.12), SPEED);
    for (let k = 0; k < 4; k++) {
      const o = WHEEL + k * EACH, load = v[o + 9], n = at(v, o + 3), forward = at(v, o + 6), foot = at(v, o).addScaledVector(n, 0.02);
      if (load > 1) {
        this.arrow(foot, n.clone().multiplyScalar(load * KN), LOAD);
        this.arrow(foot, forward.clone().multiplyScalar(v[o + 10] * KN).addScaledVector(n.clone().cross(forward), v[o + 11] * KN), sliding(v, k) ? SLIDE : GRIP);
      }
      if (v[o + 18] > 0.5) this.arrow(foot.clone().addScaledVector(n, 0.62), n.clone().multiplyScalar(v[o + 16] * KN * 0.6), SPRING);
    }
    this.arrows.forEach((a, i) => { a.visible = i < this.used; });
  }
}
/** One arrow for the push at this moment and one that stays where the last hit was hardest. They point the way the car is pushed and end where it is hit. */
export class ImpactView extends Arrows {
  constructor() { super(); this.group.visible = false; }
  update(f: Float64Array, o: number, time: number) {
    this.used = 0; const weight = f[o + 17] * 9.81;
    const show = (push: number, place: number, color: string) => { const way = new THREE.Vector3(f[o + push], f[o + push + 1], f[o + push + 2]).multiplyScalar(PER_G / weight).clampLength(0, 3.5); this.arrow(new THREE.Vector3(f[o + place], f[o + place + 1], f[o + place + 2]).sub(way), way, color); };
    if (f[o + 30] > 0) show(24, 27, HARDEST);
    if (f[o + 12] > 0.3 * weight && time - f[o + 15] < 0.1) show(18, 21, NOW);
    this.arrows.forEach((a, i) => { a.visible = i < this.used; });
  }
}
const PER_G = 0.07, NOW = '#d8261c', HARDEST = '#ff7a00'; // metres of arrow per g
const UP = new THREE.Vector3(0, 1, 0);
const ROD = new THREE.CylinderGeometry(0.022, 0.022, 1, 8).translate(0, 0.5, 0), TIP = new THREE.ConeGeometry(0.06, 0.16, 12).translate(0, 0.08, 0);
const look = (color: string) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9, fog: false });
/** Past the slip with the most grip. */
const sliding = (f: Forces, k: number) => { const o = WHEEL + k * EACH; return Math.hypot(f[o + 12], Math.tan(f[o + 13])) > 0.2; };

/** Fills the table `body` (one row per value, one column per wheel) and the list of the whole car's motion. */
export function writeForces(f: Forces, was: { f: Forces; time: number } | undefined, time: number, cells: Map<string, HTMLElement>) {
  const put = (id: string, text: string) => { const s = /^-0(\.0+)?$/.test(text) ? text.slice(1) : text, c = cells.get(id); if (c && c.textContent !== s) c.textContent = s; };
  for (let k = 0; k < 4; k++) {
    const o = WHEEL + k * EACH, down = f[o + 9] > 1;
    put(`load${k}`, (f[o + 9] / 1000).toFixed(1));
    put(`grip${k}`, (Math.hypot(f[o + 10], f[o + 11]) / 1000).toFixed(1));
    put(`slip${k}`, down ? (Math.abs(f[o + 12]) * 100).toFixed(0) : '–');
    put(`angle${k}`, down ? Math.abs(f[o + 13] * 57.3).toFixed(1) : '–');
    put(`speed${k}`, (f[o + 14] * 3.6).toFixed(0));
    put(`travel${k}`, f[o + 18] > 0.5 ? (f[o + 15] * 1000).toFixed(0) : 'off');
    put(`heat${k}`, f[o + 17].toFixed(0));
  }
  const ahead = at(f, 9), left = at(f, 12), dt = was ? time - was.time : 0;
  if (dt > 0.02 && was) {
    const a = at(f, 3).sub(at(was.f, 3)).multiplyScalar(1 / dt / 9.81);
    put('gLong', a.dot(ahead).toFixed(2)); put('gSide', Math.abs(a.dot(left)).toFixed(2));
  }
  put('roll', Math.abs(Math.asin(Math.max(-1, Math.min(1, left.z))) * 57.3).toFixed(1)); put('pitch', (Math.asin(ahead.z) * 57.3).toFixed(1));
  put('yaw', Math.abs(f[8] * 57.3).toFixed(0));
  const go = at(f, 3), fast = Math.hypot(go.x, go.y);
  put('drift', fast > 2 ? Math.abs(Math.atan2(go.dot(left), go.dot(ahead)) * 57.3).toFixed(0) : '–');
}

export const SIDES = ['Front', 'Rear', 'Left', 'Right', 'Roof', 'Below'];
/** Fills in the table of the six sides and the summary of the last hit. */
export function writeImpact(f: Float64Array, o: number, time: number, cells: Map<string, HTMLElement>) {
  const put = (id: string, text: string) => { const c = cells.get(id); if (c && c.textContent !== text) c.textContent = text; }, hit = f[o + 30] > 0, kn = (v: number) => (v < 500 ? '0' : (v / 1000).toFixed(v < 9950 ? 1 : 0)), weight = f[o + 17] * 9.81;
  SIDES.forEach((_, k) => { put(`now${k}`, kn(f[o + k])); put(`most${k}`, hit ? kn(f[o + 6 + k]) : '–'); });
  put('gNow', (f[o + 12] / weight).toFixed(1)); put('gMost', hit ? (f[o + 13] / weight).toFixed(1) : '–'); put('knMost', hit ? kn(f[o + 13]) : '–');
  put('change', hit ? (f[o + 16] * 3.6).toFixed(0) : '–'); put('lasted', hit ? ((f[o + 15] - f[o + 14]) * 1000).toFixed(0) : '–'); put('hits', f[o + 30].toFixed(0));
  put('when', !hit ? 'No hit yet.' : time - f[o + 15] < 0.4 ? 'Hit going on.' : `Last hit ${(time - f[o + 15]).toFixed(1)} s ago.`);
}
