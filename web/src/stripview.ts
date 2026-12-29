// The picture of the drag strip: asphalt, lanes, walls, the tower of start lights, the gate over the finish, the boards with the times and the stands. In the physics' z-up space.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DragState } from './drag.ts';
import type { RaceState } from './race.ts';
import { LANE, STRIP } from './presets.ts';

const PEOPLE = ['#c0392b', '#2c5f9e', '#e8e3d6', '#d9a520', '#3a3f44', '#3f7d4f', '#8a5a3c', '#7d8790'];
function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; return { g: c.getContext('2d')!, map }; }
export class StripView {
  readonly group = new THREE.Group();
  private end = new THREE.Group(); private bulbs: THREE.MeshBasicMaterial[][] = []; private wins: THREE.MeshBasicMaterial[] = []; private boards: { g: CanvasRenderingContext2D; map: THREE.CanvasTexture; text: string }[] = []; private said = '';
  /** `to`: how long it is behind the start, m. */
  constructor(length: number, marks: number, floor: number, to = STRIP.to) {
    const { group, end } = this, box = (w: number, l: number, h: number, x: number, y: number, z: number, c?: string) => tint(new THREE.BoxGeometry(w, l, h).translate(x, y, z), c ?? '#ffffff');
    const flat = (from: number, to: number, y: number, wide: number, c: string, z = 0.004) => tint(new THREE.PlaneGeometry(to - from, wide).translate((from + to) / 2, y, z), c);
    const lies = (list: THREE.BufferGeometry[], k: number, order: number) => { const m = new THREE.Mesh(mergeGeometries(list), new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4 })); m.receiveShadow = true; m.renderOrder = order; return m; };
    const { from, wall } = STRIP, sides = [1, -1];
    // Asphalt in pieces, so that it stays exact far from the middle, with the two dark tracks of rubber that every car leaves.
    const road: THREE.BufferGeometry[] = [], rubber: THREE.BufferGeometry[] = [];
    for (let x = from; x < to; x += 50) road.push(flat(x, Math.min(to, x + 50), 0, wall * 2, (x / 50) % 2 ? '#56585a' : '#595b5d'));
    for (const y of [LANE, -LANE]) for (const s of [0.76, -0.76]) for (const [a, b, c] of [[-9, 40, '#26272a'], [40, 130, '#333538'], [130, 402, '#424447'], [402, 1000, '#4c4e51']] as const) rubber.push(flat(a, b, y + s, 0.42, c));
    group.add(lies(road, 1, marks), lies(rubber, 2, marks));
    const white: THREE.BufferGeometry[] = [];
    for (let x = from; x < to; x += 50) { for (const y of [wall - 1.4, 1.4 - wall]) white.push(flat(x, Math.min(to, x + 50), y, 0.14, '#eeece4')); white.push(flat(x, Math.min(to, x + 50), 0, 0.3, '#f2b705')); }
    for (const y of [LANE, -LANE]) white.push(flat(-0.12, 0.12, y, 5.4, '#ffffff'), flat(-0.5, -0.42, y, 5.4, '#ffffff'));
    for (let x = 100; x < to; x += 100) for (const s of sides) white.push(flat(x - 0.15, x + 0.15, s * (wall - 0.75), 1.1, '#eeece4'));
    group.add(lies(white, 3, marks));
    // Walls: white, with a colored stretch every 20 m that tells how fast one is.
    const solid: THREE.BufferGeometry[] = [];
    for (const s of sides) for (let x = from; x < to; x += 10) solid.push(box(10, 0.6, 1, x + 5, s * (wall + 0.3), 0.5, (x - from) % 20 ? '#d8d5cc' : '#b9402f'));
    // The stands beside the start.
    for (const s of sides) for (let k = 0; k < 6; k++) solid.push(box(110, 1.1, 0.6 + k * 0.55, 45, s * (wall + 6 + k * 1.1), (0.6 + k * 0.55) / 2, k % 2 ? '#8f9396' : '#9ca0a3'));
    for (const s of sides) { solid.push(box(110, 0.3, 6.5, 45, s * (wall + 13), 3.25, '#5e6468'), box(112, 8, 0.2, 45, s * (wall + 9.4), 6.5, '#c9c6bd')); for (let x = -8; x < 100; x += 21) solid.push(box(0.25, 0.25, 6.4, x, s * (wall + 5.6), 3.2, '#5e6468')); }
    const hard = new THREE.Mesh(mergeGeometries(solid), new THREE.MeshLambertMaterial({ vertexColors: true })); hard.castShadow = hard.receiveShadow = true; hard.renderOrder = floor; group.add(hard);
    const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.45, 2, 6).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial(), 1000), at = new THREE.Matrix4(), color = new THREE.Color(); let n = 0;
    for (let i = 0; i < 4000 && n < 1000; i++) { const r = (a: number) => { const q = Math.sin(i * 127.1 + a * 311.7) * 43758.5453; return q - Math.floor(q); }; if (r(1) > 0.62) continue; const k = i % 6, s = i % 2 ? 1 : -1, x = -8 + ((i * 0.618034) % 1) * 106; crowd.setMatrixAt(n, at.makeTranslation(x, s * (wall + 6 + k * 1.1), 0.95 + k * 0.55 + r(2) * 0.12)); crowd.setColorAt(n++, color.set(PEOPLE[Math.floor(r(3) * PEOPLE.length)])); }
    crowd.count = n; crowd.renderOrder = floor; crowd.frustumCulled = false; group.add(crowd);
    // The tower of lights stands between the lanes. Cars drive past it, so the physics leaves it out.
    const steel = new THREE.MeshLambertMaterial({ color: '#1f2123' }), post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.6).translate(11, 0, 1.3), steel), face = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 1.75).translate(10.9, 0, 1.95), steel); post.castShadow = face.castShadow = true; group.add(post, face);
    for (const s of sides) {
      const list: THREE.MeshBasicMaterial[] = []; this.bulbs.push(list);
      for (let k = 0; k < 5; k++) { const m = new THREE.MeshBasicMaterial({ color: '#3a3428' }), o = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), m); o.position.set(10.82, s * 0.19, 2.65 - k * 0.34); list.push(m); group.add(o); }
    }
    // Over the finish: a gate that says how far it is, and behind it one board for each lane.
    const gate: THREE.BufferGeometry[] = []; for (const s of sides) gate.push(box(0.5, 0.5, 7, 0, s * (wall + 1.2), 3.5, '#2a2c2e')); gate.push(box(0.5, wall * 2 + 2.9, 1.5, 0, 0, 7, '#2a2c2e'));
    const frame = new THREE.Mesh(mergeGeometries(gate), new THREE.MeshLambertMaterial({ vertexColors: true })); frame.castShadow = true; end.add(frame);
    const sign = canvas(2048, 150); this.label = sign; const panel = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map })); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0))); m.position.set(x, y, z); end.add(m); };
    panel(sign.map, wall * 2 + 1.6, 1.44, -0.27, 0, 7);
    const checks: THREE.BufferGeometry[] = []; for (let i = 0; i < 28; i++) for (const j of [0, 1]) checks.push(tint(new THREE.PlaneGeometry(0.6, wall * 2 / 28).translate(j * 0.6 - 0.3, -wall + (i + 0.5) * wall * 2 / 28, 0.004), (i + j) % 2 ? '#f4f2ec' : '#1b1b1b'));
    end.add(lies(checks, 4, marks));
    for (const s of sides) {
      const m = new THREE.MeshBasicMaterial({ color: '#33352f' }), lamp = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), m); lamp.position.set(-0.1, s * LANE, 5.8); this.wins.push(m); end.add(lamp);
      const b = canvas(512, 256); this.boards.push({ ...b, text: '' }); panel(b.map, 7, 3.5, 140, s * (wall + 4.5), 4.4); const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7.4, 3.9).translate(140.25, s * (wall + 4.5), 4.4), steel), leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 3).translate(140.25, s * (wall + 4.5), 1.5), steel); end.add(back, leg);
    }
    group.add(end); this.setLength(length);
  }
  private label: { g: CanvasRenderingContext2D; map: THREE.CanvasTexture };
  /** Puts the finish there. */
  setLength(m: number) {
    this.end.position.x = m; const { g, map } = this.label, text = m < 300 ? '1/8 MILE' : m < 500 ? '1/4 MILE' : '1000 METERS';
    g.fillStyle = '#f7c600'; g.fillRect(0, 0, 2048, 150); g.fillStyle = '#1b1b1b'; for (const x of [0, 1748]) for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) g.fillRect(x + i * 30, j * 30, 30, 30);
    g.font = '700 118px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`FINISH  ${text}`, 1024, 80); map.needsUpdate = true; this.said = ''; this.show();
  }
  /** Lights and boards as they are now. */
  show(s?: DragState) {
    const key = s ? `${s.lamps} ${s.lanes.map(l => [(l.go ?? 1) < 0, l.end?.t.toFixed(3)])} ${s.phase} ${s.winner}` : 'none'; if (key === this.said) return; this.said = key;
    for (const k of [0, 1]) {
      const l = s?.lanes[k], red = l?.go !== undefined && l.go < 0, lamps = s?.lamps ?? 0;
      this.bulbs[k].forEach((m, i) => m.color.set(i < 3 ? (lamps > i && !(lamps > 3) ? '#ffb31a' : '#4a3a1c') : i === 3 ? (lamps > 3 && !red ? '#2dff57' : '#1c3a22') : red ? '#ff2a1a' : '#401c18'));
      this.wins[k].color.set(s?.winner === k ? '#ffe14a' : '#33352f');
      const b = this.boards[k], text = red ? 'RED LIGHT|' : l?.end ? `${l.end.t.toFixed(3)}|${l.end.v ? `${(l.end.v * 3.6).toFixed(0)} km/h` : ''}` : '|'; if (text === b.text) continue; b.text = text; const [big, small] = text.split('|'), { g } = b;
      g.fillStyle = '#0d0f10'; g.fillRect(0, 0, 512, 256); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = red ? '#ff4a36' : '#ffc02e'; g.font = `700 ${red ? 88 : 128}px sans-serif`; g.fillText(big, 256, small ? 88 : 130); g.font = '700 82px sans-serif'; g.fillText(small, 256, 200); b.map.needsUpdate = true;
    }
  }
}
function tint(g: THREE.BufferGeometry, c: string) { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
/** The lights and boards of the strip in the motor park, from how a race stands. */
export function stripLights(r?: RaceState): DragState | undefined {
  if (!r) return; const lamps = r.count > 3 ? 0 : r.count > 0 ? 4 - Math.ceil(r.count) : 4, me = r.done, other = r.order.find(o => o.who >= 0)?.time;
  return { phase: r.count > 0 ? 'lights' : me ? 'done' : 'go', time: r.time, lamps, winner: me && (!other || me <= other) ? 0 : other ? 1 : undefined, lanes: [me, other].map(t => ({ end: t ? { t } : undefined })) } as unknown as DragState;
}
