// The picture of the proving ground: lanes, rocks and the names painted in front of them. The heights come from yard.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dice, noise } from './land.ts';
import { LANES, ROCKY, ROUTES, type Yard } from './yard.ts';

const CHUNK = 54, RING = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [2, -2], [-2, 2], [-2, -2]];
const CONCRETE = new THREE.Color('#aaa79f'), YELLOW = new THREE.Color('#f2b705'), DARK = new THREE.Color('#2b2d2f'), STONE = ['#a59c8e', '#8d8c88', '#b0a081', '#978a7a'].map(c => new THREE.Color(c)), GRAVEL = new THREE.Color('#75664f');

/** `out`: how far this place stands out over the ground around it, metres. */
function paint(x: number, y: number, h: number, out: number, c: THREE.Color) {
  if (y < ROCKY) {
    // What stands out is stone, what lies lower than the ground around it is gravel and in the shade.
    const tone = (noise(x / 2.4, y / 2.4) + 0.7) / 1.4 * 3.99, k = Math.max(0, Math.min(3, Math.floor(tone)));
    c.copy(GRAVEL).lerp(STONE[k], Math.max(0, Math.min(1, 0.55 + out * 14 + 0.5 * noise(x / 0.8 + 50, y / 0.8))));
    return c.multiplyScalar(Math.max(0.42, Math.min(1.15, 0.92 + out * 5)) * (0.93 + 0.14 * dice(Math.round(x * 5), Math.round(y * 5))));
  }
  const lane = LANES.find(l => Math.abs(y - l.y) < l.half)!;
  c.copy(CONCRETE).multiplyScalar(0.94 + 0.1 * dice(Math.round(x * 5), Math.round(y * 5)));
  const stripes = (lane?.name === 'WAVES' && x > 50 && x < 64) || (lane?.name === 'TWIST' && x < 57 && h > 0.05) || (lane?.name === 'JUMPS' && x > 47 && x < 48.4) || (lane?.name === 'POTHOLES' && [53, 57, 61, 65].some(e => Math.abs(x - e) < 0.5));
  if (stripes) c.copy(Math.floor((y - lane!.y + 10) / 0.6) % 2 ? YELLOW : DARK);
  return c;
}

/** Fine grain for stone and concrete alike: light and dark specks and a few cracks, seamless. */
function grain(): THREE.Texture {
  const n = 256, canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!; canvas.width = canvas.height = n;
  const image = pen.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0; for (const [size, much] of [[16, 26], [4, 24], [1, 34]]) { // blended squares of random grey
      const m = n / size, i = Math.floor(x / size), j = Math.floor(y / size), u = (x / size) % 1, w = (y / size) % 1, d = (a: number, b: number) => dice((a + m) % m, (b + m) % m, size) - 0.5;
      v += much * ((1 - w) * ((1 - u) * d(i, j) + u * d(i + 1, j)) + w * ((1 - u) * d(i, j + 1) + u * d(i + 1, j + 1)));
    }
    const o = (y * n + x) * 4, g = 226 + v * 1.3; image.data[o] = image.data[o + 1] = image.data[o + 2] = g; image.data[o + 3] = 255;
  }
  pen.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}

export function drawYard(l: Yard, order: number, marks: number): THREE.Group {
  const group = new THREE.Group(), { along, across, cell, left, low, height: h } = l, color = new THREE.Color();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain() });
  for (let cj = 0; cj < across - 1; cj += CHUNK) for (let ci = 0; ci < along - 1; ci += CHUNK) { // in pieces, so that what is out of sight costs nothing
    const place = new Map<number, number>(), pos: number[] = [], normal: number[] = [], hue: number[] = [], uv: number[] = [], idx: number[] = [];
    const corner = (i: number, j: number) => {
      const o = j * along + i; let n = place.get(o);
      if (n === undefined) {
        place.set(o, n = pos.length / 3);
        const x = left + i * cell, y = low + j * cell, sx = i > 0 && i < along - 1 ? (h[o + 1] - h[o - 1]) / (2 * cell) : 0, sy = j > 0 && j < across - 1 ? (h[o + along] - h[o - along]) / (2 * cell) : 0, k = 1 / Math.hypot(sx, sy, 1);
        pos.push(x, y, h[o]); normal.push(-sx * k, -sy * k, k); 
        let around = 0; for (const [a, b] of RING) around += h[Math.min(across - 1, Math.max(0, j + b)) * along + Math.min(along - 1, Math.max(0, i + a))];
        paint(x, y, h[o], h[o] - around / RING.length, color); hue.push(color.r, color.g, color.b); uv.push(x / 2.5, y / 2.5);
      }
      return n;
    };
    for (let j = cj; j < Math.min(cj + CHUNK, across - 1); j++) for (let i = ci; i < Math.min(ci + CHUNK, along - 1); i++) {
      const o = j * along + i; if (Math.max(h[o], h[o + 1], h[o + along], h[o + along + 1]) < 0.004) continue; // the floor itself
      const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
      idx.push(a, b, c, b, d, c); // the same triangles as in yardAt
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.castShadow = low + cj * cell < ROCKY; m.renderOrder = order; group.add(m);
  }
  // Names in front of each lane and way up, to be read while driving towards them, and one that shows where all this is.
  const signs = [...LANES.map(q => ({ text: q.name, x: 13, y: q.y, hue: q.hue })), ...ROUTES.map(q => ({ text: `ROCKS: ${q.name}`, x: 13, y: q.y, hue: q.hue })), { text: 'BUMPS, ROCKS →', x: 13.5, y: -5.4, hue: '#2b2d2f' }];
  const canvas = document.createElement('canvas'), W = 512, H = 96; canvas.width = W; canvas.height = H * signs.length;
  const pen = canvas.getContext('2d')!; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = `700 66px ${getComputedStyle(document.body).fontFamily}`;
  const planes = signs.map((s, i) => {
    pen.fillStyle = s.hue; pen.fillRect(0, i * H, W, H); pen.fillStyle = '#fff'; pen.fillText(s.text, W / 2, (i + 0.54) * H, W - 30);
    const g = new THREE.PlaneGeometry(4.6, 1.7).rotateZ(-Math.PI / 2).translate(s.x, s.y, 0.006), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / signs.length);
    return g;
  });
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const sign = new THREE.Mesh(mergeGeometries(planes), new THREE.MeshBasicMaterial({ map, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }));
  sign.renderOrder = marks; group.add(sign);
  return group;
}
