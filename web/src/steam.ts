// Steam from a leaking radiator, and smoke once the engine is ruined: soft round pictures that rise and spread.
import * as THREE from 'three';

const MOST = 56, LIFE = 1.7;

export class Steam {
  readonly points: THREE.Points;
  private puffs: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; dark: number; big: number }[] = [];
  private time = -1; private due = 0;
  private place = new Float32Array(MOST * 3); private look = new Float32Array(MOST * 3); // look: size in m, how thick, how dark

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.place, 3)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 3)); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { tall: { value: 800 } },
      vertexShader: 'attribute vec3 look; uniform float tall; varying vec3 l; void main() { l = look; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; l.y *= smoothstep(.5, 2., -p.z); gl_PointSize = min(look.x * tall * .5 * projectionMatrix[1][1] / max(-p.z, .3), 512.); }',
      fragmentShader: 'varying vec3 l; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = l.y * pow(max(0., 1. - r * r), 1.6); if (a < .004) discard; gl_FragColor = vec4(mix(vec3(.86), vec3(.09), l.z), a);\n#include <colorspace_fragment>\n}',
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 7;
  }
  clear() { this.puffs = []; this.time = -1; this.points.geometry.setDrawRange(0, 0); }

  /** `amount` 0..1 and how dark, at a place that moves with the car; time in s of the drive, so that it slows down in slow motion too. */
  update(time: number, amount: number, dark: number, at: number[], v: number[], tall: number) {
    const dt = time - this.time; if (this.time < 0 || dt < 0 || dt > 0.5) { this.puffs = []; this.due = 0; }
    const step = this.time < 0 || dt < 0 || dt > 0.5 ? 0 : dt; this.time = time;
    if (!amount && !this.puffs.length) { this.points.geometry.setDrawRange(0, 0); return; }
    this.due += amount * 30 * step;
    while (this.due >= 1) {
      this.due--; if (this.puffs.length >= MOST) continue; const r = () => Math.random() - 0.5;
      this.puffs.push({ x: at[0] + r() * 0.5, y: at[1] + r() * 0.5, z: at[2], vx: v[0] * 0.75 + r() * 0.5, vy: v[1] * 0.75 + r() * 0.5, vz: 1 + Math.random() * 0.8, age: 0, dark, big: 0.8 + Math.random() * 0.5 });
    }
    const slow = Math.exp(-2.2 * step); let n = 0;
    this.puffs = this.puffs.filter(p => (p.age += step) < LIFE);
    for (const p of this.puffs) {
      p.vx *= slow; p.vy *= slow; p.x += p.vx * step; p.y += p.vy * step; p.z += p.vz * step; const t = p.age / LIFE;
      this.place.set([p.x, p.y, p.z], n * 3); this.look.set([(0.35 + 1.25 * t) * p.big, 0.34 * Math.min(1, t * 8) * (1 - t) ** 1.3, p.dark], n * 3); n++;
    }
    const g = this.points.geometry; g.attributes.position.needsUpdate = g.attributes.look.needsUpdate = true; g.setDrawRange(0, n);
    (this.points.material as THREE.ShaderMaterial).uniforms.tall.value = tall;
  }
}
