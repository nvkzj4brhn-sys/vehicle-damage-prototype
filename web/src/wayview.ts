// The waypoint in the picture: arrows that lie on the lane ahead, and a column of light where it ends. The arrows keep their place on the road and fade in far away, so none pops up.
import * as THREE from 'three';
import type { Goal, Pilot, Trip } from './waypoint.ts';

const STEP = 9, FAR = 270, MANY = 34, HIGH = 130; // m between two arrows, and to the last one
/** An arrowhead 2 m wide with a light edge, pointing along x. */
function arrow(): THREE.BufferGeometry {
  const pos: number[] = [], tone: number[] = [], head = (grow: number, t: number) => { const a = 1.7 + grow * 1.9, w = 1 + grow, d = 1.25 + grow * 2.6, b = a - 1.9 - grow * 0.4; for (const s of [1, -1]) { const p = [[a, 0], [b, w * s], [b - d, w * s], [a - d, 0]]; for (const k of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(p[k][0], p[k][1], 0); tone.push(t); } } }; head(0.13, 1); head(0, 0);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1));
}
export class WayView {
  readonly group = new THREE.Group(); private arrows: THREE.InstancedMesh; private beam: THREE.Mesh; private of?: Trip; private first = -1; private m = new THREE.Matrix4(); private foot?: { goal: Goal; z: number };
  constructor() {
    this.arrows = new THREE.InstancedMesh(arrow(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: { near: { value: new THREE.Vector3() } },
      vertexShader: 'attribute float tone; uniform vec3 near; varying float t; varying float a; void main() { t = tone; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vec4 o = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float d = distance(o.xyz, near); a = smoothstep(265., 170., d) * smoothstep(3., 9., d); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float t; varying float a; void main() { if (a < .01) discard; gl_FragColor = vec4(mix(vec3(.30, .03, .72), vec3(1.), t), a * .82);\n#include <colorspace_fragment>\n}' }), MANY);
    this.arrows.frustumCulled = false; this.arrows.renderOrder = 3; this.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { strong: { value: 1 } }, vertexShader: 'varying float h; varying float e; void main() { h = position.z; vec4 p = modelViewMatrix * vec4(position, 1.); e = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float strong; varying float h; varying float e; void main() { gl_FragColor = vec4(.42, .08, .85, strong * pow(1. - h, 1.2) * (.25 + .75 * e) * .55);\n#include <colorspace_fragment>\n}' }));
    this.beam.frustumCulled = false; this.beam.renderOrder = 8; this.group.add(this.arrows, this.beam); this.group.visible = false;
  }
  /** `me`: the player's car, x, y, z; `eye`: where one looks from. `ground`: how high it is there. */
  update(goal: Goal | undefined, pilot: Pilot | undefined, me: number[], eye: number[], ground: (x: number, y: number, z?: number) => number) {
    this.group.visible = !!goal; if (!goal || !pilot) { this.of = undefined; return; } const t = pilot.trip; ((this.arrows.material as THREE.ShaderMaterial).uniforms.near.value as THREE.Vector3).set(me[0], me[2], -me[1]); this.arrows.visible = !!t;
    if (t) {
      const first = Math.ceil((pilot.at + 1) / STEP); if (t !== this.of || first !== this.first) {
        this.of = t; this.first = first; let n = 0, i = 0; for (let k = first; n < MANY && k * STEP < Math.min(pilot.at + FAR, t.far - 4); k++) {
          const at = (d: number) => { while (i < t.gone.length - 2 && t.gone[i + 1] < d) i++; while (i > 0 && t.gone[i] > d) i--; const u = Math.max(0, Math.min(1, (d - t.gone[i]) / (t.gone[i + 1] - t.gone[i] || 1))), o = i * 3, p = t.line, x = p[o] + (p[o + 3] - p[o]) * u, y = p[o + 1] + (p[o + 4] - p[o + 1]) * u; return [x, y, ground(x, y, p[o + 2] + (p[o + 5] - p[o + 2]) * u + 1)]; };
          const a = at(k * STEP - 0.9), b = at(k * STEP + 0.9), f = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new THREE.Vector3(-f.y, f.x, 0).normalize(), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, over = ground(x + s.x * 0.9, y + s.y * 0.9, z + 1) - ground(x - s.x * 0.9, y - s.y * 0.9, z + 1); if (Math.abs(over) < 1.5) s.setZ(over / 1.8).normalize(); const up = new THREE.Vector3().crossVectors(f, s).normalize();
          this.arrows.setMatrixAt(n++, this.m.makeBasis(f, s, up).setPosition(x, y, Math.max(z, ground(x, y, z + 1)) + 0.05)); }
        this.arrows.count = n; this.arrows.instanceMatrix.needsUpdate = true;
      }
    }
    if (this.foot?.goal !== goal) this.foot = { goal, z: ground(goal.x, goal.y) }; const far = Math.hypot(goal.x - me[0], goal.y - me[1]), from = Math.hypot(goal.x - eye[0], goal.y - eye[1]), wide = Math.max(1.2, Math.min(9, from / 90)); this.beam.position.set(goal.x, goal.y, this.foot.z - 1); this.beam.scale.set(wide, wide, Math.max(HIGH, from * 0.16)); (this.beam.material as THREE.ShaderMaterial).uniforms.strong.value = Math.max(0, Math.min(1, (far - 9) / 30));
  }
}
