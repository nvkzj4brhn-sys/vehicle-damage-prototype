// The black lines sliding tires leave on asphalt. They stay until the ring of quads is full; then the oldest ones make room.
import * as THREE from 'three';

const MOST = 7000, STEP = 0.14, FAINT = 1.1, FULL = 5.5, DARK = 0.62; // quads; m between two edges; sliding speed in m/s from where a tire marks, and where it cannot get any darker
interface End { x: number; y: number; z: number; a: number; edge: number[]; key: string }

export class TireMarks {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(MOST * 12); private look = new Float32Array(MOST * 8); // look: how dark, and when
  private next = 0; private used = 0; private from = -1; private count = 0; private ends = new Map<string, End>(); private base = 0; private last = 0; private uniforms = { now: { value: 0 } };
  /** `hue`: of what is left behind, rubber unless said otherwise. */
  constructor(order: number, hue = 'vec3(.012)') {
    const g = new THREE.BufferGeometry(), index = new Uint16Array(MOST * 6); for (let i = 0; i < MOST; i++) index.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6);
    g.setIndex(new THREE.BufferAttribute(index, 1)); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -10, uniforms: this.uniforms,
      vertexShader: 'attribute vec2 look; uniform float now; varying float a; varying float far; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); far = -p.z; a = look.y <= now ? look.x : 0.; gl_Position = projectionMatrix * p; vec4 near = projectionMatrix * vec4(p.xyz * .996, 1.); gl_Position.z = near.z / near.w * gl_Position.w; }',
      fragmentShader: `varying float a; varying float far; void main() { float o = a * (1. - smoothstep(120., 260., far)); if (o < .004) discard; gl_FragColor = vec4(${hue}, o);\n#include <colorspace_fragment>\n}`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
  }
  /** Another place: a clean road. */
  clear() { this.next = this.used = this.count = 0; this.from = -1; this.ends.clear(); this.base = this.last = 0; this.mesh.visible = false; this.mesh.geometry.setDrawRange(0, 0); }
  /** The same place once more: what is there stays, and is older than everything to come. */
  again() { this.base += this.last + 1; this.last = 0; this.ends.clear(); }
  /** Up to when marks are shown, s of the run: the replay goes back in time. */
  set time(t: number) { this.uniforms.now.value = this.base + t; }
  get quads() { return this.used; }

  /** One wheel: where it touches, half the tire's width, its axle (level), how fast it slides, and which car it belongs to. */
  lay(id: string, key: string, time: number, x: number, y: number, z: number, wide: number, ax: number, ay: number, slides: number) {
    this.last = Math.max(this.last, time); const a = DARK * Math.min(1, Math.max(0, (slides - FAINT) / (FULL - FAINT))) ** 0.7, was = this.ends.get(id);
    if (!was || was.key !== key) { if (a > 0) this.ends.set(id, { x, y, z, a: 0, edge: [], key }); else this.ends.delete(id); return; }
    const dx = x - was.x, dy = y - was.y, d = Math.hypot(dx, dy); if (d < STEP) return;
    if (d > 3) { this.ends.delete(id); return; } // set down somewhere else
    if (a === 0 && was.a === 0) { this.ends.delete(id); return; }
    const nx = -dy / d, ny = dx / d, half = Math.abs(ax * nx + ay * ny) * wide + Math.abs(ax * dx + ay * dy) / d * 0.09, edge = [x + nx * half, y + ny * half, z, x - nx * half, y - ny * half, z];
    const old = was.edge.length ? was.edge : [was.x + nx * half, was.y + ny * half, was.z, was.x - nx * half, was.y - ny * half, was.z], i = this.next, t = this.base + time;
    this.pos.set(old, i * 12); this.pos.set(edge, i * 12 + 6); this.look.set([was.a, t, was.a, t, a, t, a, t], i * 8);
    if (this.from < 0) this.from = i; this.count++; this.next = (i + 1) % MOST; this.used = Math.max(this.used, i + 1);
    this.ends.set(id, { x, y, z, a, edge, key });
  }
  /** Hands over to the graphics card what is new. */
  flush() {
    if (this.from < 0) return; const g = this.mesh.geometry, all = this.count >= MOST, parts = all ? [[0, MOST]] : this.from + this.count <= MOST ? [[this.from, this.count]] : [[this.from, MOST - this.from], [0, this.from + this.count - MOST]];
    for (const [a, n] of [[g.attributes.position, 12], [g.attributes.look, 8]] as [THREE.BufferAttribute, number][]) { for (const [at, k] of parts) a.addUpdateRange(at * n, k * n); a.needsUpdate = true; }
    g.setDrawRange(0, this.used * 6); this.mesh.visible = true; this.from = -1; this.count = 0;
  }
}
