// The picture of the derby's arena: trampled earth, the wall in red and white, stands all around with people, and lamp posts. In the physics' z-up space; the wall is the one of derby.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, SIDES, WALL } from './derby.ts';

const PEOPLE = ['#c0392b', '#2c5f9e', '#e8e3d6', '#d9a520', '#3a3f44', '#3f7d4f', '#8a5a3c', '#7d8790'], STAND = ARENA + 13, ROWS = 7;
const chance = (i: number, a: number) => { const q = Math.sin(i * 127.1 + a * 311.7) * 43758.5453; return q - Math.floor(q); };
function tint(g: THREE.BufferGeometry, c: string) { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
/** Earth with stones and old tracks, drawn once. */
function earth() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = '#7c6a54'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 900; i++) { const r = 8 + chance(i, 1) * 60, x = chance(i, 2) * 1024, y = chance(i, 3) * 1024, f = g.createRadialGradient(x, y, 0, x, y, r), k = chance(i, 4) > 0.5 ? '92,76,58' : '146,128,104'; f.addColorStop(0, `rgba(${k},.28)`); f.addColorStop(1, `rgba(${k},0)`); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); }
  g.lineWidth = 4; for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(66,54,42,${0.1 + chance(i, 5) * 0.16})`; g.beginPath(); g.arc(chance(i, 6) * 1024, chance(i, 7) * 1024, 90 + chance(i, 8) * 380, chance(i, 9) * 6.3, chance(i, 9) * 6.3 + 0.5 + chance(i, 10) * 1.6); g.stroke(); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = chance(i, 11) > 0.5 ? 'rgba(170,152,126,.4)' : 'rgba(58,47,37,.4)'; const s = 1 + chance(i, 12) * 1.8; g.fillRect(chance(i, 13) * 1024, chance(i, 14) * 1024, s, s); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map;
}
export class ArenaView {
  readonly group = new THREE.Group();
  constructor(marks: number, floor: number) {
    const lies = (g: THREE.BufferGeometry, m: THREE.MeshLambertMaterial, k: number) => { Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4 }); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.renderOrder = marks; this.group.add(o); };
    lies(new THREE.RingGeometry(ARENA + 0.6, 700, SIDES * 2, 6), new THREE.MeshLambertMaterial({ color: '#8b9078' }), 1); lies(new THREE.CircleGeometry(ARENA + 1.2, SIDES, 0), new THREE.MeshLambertMaterial({ map: earth() }), 2);
    const solid: THREE.BufferGeometry[] = [], round = (g: THREE.BufferGeometry, a: number) => solid.push(g.rotateZ(a));
    for (let k = 0; k < SIDES; k++) { // the wall, in stretches of two colors
      const a = (k + 0.5) * 2 * Math.PI / SIDES, long = 2 * (ARENA + 0.8) * Math.tan(Math.PI / SIDES), parts = 6;
      for (let i = 0; i < parts; i++) round(tint(new THREE.BoxGeometry(0.8, long / parts, WALL).translate(ARENA + 0.4, (i + 0.5) * long / parts - long / 2, WALL / 2), (k * parts + i) % 2 ? '#d9d6cd' : '#b23a2a'), a);
      if (k % 3 === 0) { round(tint(new THREE.BoxGeometry(0.35, 0.35, 13).translate(ARENA + 9.5, long / 2, 6.5), '#4c5257'), a); round(tint(new THREE.BoxGeometry(0.5, 4, 1.6).translate(ARENA + 9.3, long / 2, 13), '#e9e6da'), a); }
      const wide = 2 * (STAND + ROWS * 1.1) * Math.tan(Math.PI / SIDES) - 1.4; if (k !== 2 && k !== 8) for (let r = 0; r < ROWS; r++) round(tint(new THREE.BoxGeometry(1.1, wide - (ROWS - r) * 0.55, 0.7 + r * 0.55).translate(STAND + r * 1.1, 0, (0.7 + r * 0.55) / 2), r % 2 ? '#8f9396' : '#9ca0a3'), a);
    }
    const hard = new THREE.Mesh(mergeGeometries(solid), new THREE.MeshLambertMaterial({ vertexColors: true })); hard.castShadow = hard.receiveShadow = true; hard.renderOrder = floor; this.group.add(hard);
    const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.45, 2, 6).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial(), 1500), at = new THREE.Matrix4(), color = new THREE.Color(); let n = 0;
    for (let i = 0; i < 6000 && n < 1500; i++) { const k = i % SIDES; if (k === 2 || k === 8 || chance(i, 1) > 0.7) continue; const r = Math.floor(chance(i, 2) * ROWS), a = (k + 0.5) * 2 * Math.PI / SIDES, y = (chance(i, 3) - 0.5) * (2 * STAND * Math.tan(Math.PI / SIDES) - 2.5), x = STAND + r * 1.1; crowd.setMatrixAt(n, at.makeTranslation(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), 1.05 + r * 0.55 + chance(i, 4) * 0.12)); crowd.setColorAt(n++, color.set(PEOPLE[Math.floor(chance(i, 5) * PEOPLE.length)])); }
    crowd.count = n; crowd.renderOrder = floor; crowd.frustumCulled = false; this.group.add(crowd);
  }
}
