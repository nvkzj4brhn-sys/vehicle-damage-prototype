// The picture of the proving ground: lanes, rocks and the names painted in front of them. The heights come from yard.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dice, noise } from './land.ts';
import { PARK, TRAILS } from './crawl.ts';
import { LANES, ROCKY, ROUTES, type Yard } from './yard.ts';

const CHUNK = 54, RING = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [2, -2], [-2, 2], [-2, -2]];
const CONCRETE = new THREE.Color('#aaa79f'), YELLOW = new THREE.Color('#f2b705'), DARK = new THREE.Color('#2b2d2f'), STONE = ['#a59c8e', '#8d8c88', '#b0a081', '#978a7a'].map(c => new THREE.Color(c)), GRAVEL = new THREE.Color('#75664f');
const SAND = new THREE.Color('#94764f'), BED = new THREE.Color('#a8805c'), BOULDER = ['#a9825f', '#9a8a78', '#8f8c86', '#b39673', '#8a6f58', '#a39a8b'].map(c => new THREE.Color(c));
/** Near the camera every height is drawn, further off every second and then every fourth. */
const NEAR = 28, MID = 75;

/** `out`: how far this place stands out over the ground around it, metres. */
function paint(x: number, y: number, h: number, out: number, stone: number, c: THREE.Color) {
  if (y < PARK.high + 1) { // the rock park: every boulder has its own tone, between them lies sand
    const speck = 0.94 + 0.12 * dice(Math.round(x * 5), Math.round(y * 5));
    if (stone > 1) c.copy(BOULDER[stone % BOULDER.length]).multiplyScalar(0.86 + 0.26 * (stone / 255));
    else if (stone) c.copy(BED).multiplyScalar(0.94 + 0.1 * Math.sin(h * 7 + noise(x / 5, y / 5) * 2.5) + 0.06 * noise(x / 1.3, y / 1.3)); // layers in the rock of the mountain
    else c.copy(SAND).multiplyScalar(0.9 + 0.16 * noise(x / 3.5, y / 3.5));
    return c.multiplyScalar(speck * Math.max(0.4, Math.min(1.16, 0.98 + out * 3)));
  }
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
export function grain(): THREE.Texture {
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

export interface YardView { group: THREE.Group; look: (x: number, y: number, all: boolean) => void }
export function drawYard(l: Yard, order: number, marks: number): YardView {
  const group = new THREE.Group(), { along, across, cell, left, low, height: h } = l, color = new THREE.Color();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain() });
  /** A piece of the ground with every `step`-th height, or nothing where the floor itself shows. */
  const piece = (ci: number, cj: number, step: number) => {
    const place = new Map<number, number>(), pos: number[] = [], normal: number[] = [], hue: number[] = [], uv: number[] = [], idx: number[] = [], far = low + cj * cell < PARK.high;
    const endI = Math.min(ci + CHUNK, along - 1), endJ = Math.min(cj + CHUNK, across - 1);
    const corner = (i: number, j: number) => {
      const o = j * along + i; let n = place.get(o);
      if (n === undefined) {
        place.set(o, n = pos.length / 3);
        const x = left + i * cell, y = low + j * cell, e = Math.min(step, i, along - 1 - i, j, across - 1 - j), sx = e > 0 ? (h[o + e] - h[o - e]) / (2 * e * cell) : 0, sy = e > 0 ? (h[o + e * along] - h[o - e * along]) / (2 * e * cell) : 0, k = 1 / Math.hypot(sx, sy, 1);
        pos.push(x, y, h[o]); normal.push(-sx * k, -sy * k, k);
        let around = 0; for (const [a, b] of RING) around += h[Math.min(across - 1, Math.max(0, j + b)) * along + Math.min(along - 1, Math.max(0, i + a))];
        paint(x, y, h[o], h[o] - around / RING.length, l.stone[o], color); hue.push(color.r, color.g, color.b); const z = y < PARK.high ? h[o] * 0.7 : 0; uv.push((x + z) / 2.5, (y + z) / 2.5); // steep faces keep their grain
      }
      return n;
    };
    for (let j = cj; j < endJ; j += step) for (let i = ci; i < endI; i += step) {
      const ii = Math.min(i + step, endI), jj = Math.min(j + step, endJ), o = j * along + i;
      if (Math.max(h[o], h[j * along + ii], h[jj * along + i], h[jj * along + ii]) < 0.004) continue; // the floor itself
      const a = corner(i, j), b = corner(ii, j), c = corner(i, jj), d = corner(ii, jj);
      idx.push(a, b, c, b, d, c); // with step 1 the same triangles as in yardAt
    }
    if (!idx.length) return undefined;
    if (far) { // a hem hangs down around it: beside a coarser piece one would see through the cracks
      const hem = (list: number[]) => { let was = -1, below = -1;
        for (const v of list) { const n = pos.length / 3; pos.push(pos[v * 3], pos[v * 3 + 1], Math.max(-0.05, pos[v * 3 + 2] - 0.7)); normal.push(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]); hue.push(hue[v * 3], hue[v * 3 + 1], hue[v * 3 + 2]); uv.push(uv[v * 2], uv[v * 2 + 1]);
          if (was >= 0) idx.push(was, v, n, was, n, below, v, was, n, n, was, below); was = v; below = n; } };
      const line = (n: number, at: (k: number) => number | undefined) => { const list: number[] = []; for (let k = 0; k <= n; k += step) { const v = at(Math.min(k, n)); if (v !== undefined) list.push(v); if (k < n && k + step > n) { const w = at(n); if (w !== undefined) list.push(w); } } hem(list); };
      for (const j of [cj, endJ]) line(endI - ci, k => place.get(j * along + ci + k));
      for (const i of [ci, endI]) line(endJ - cj, k => place.get((cj + k) * along + i));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.castShadow = low + cj * cell < ROCKY && step < 4; m.renderOrder = order; group.add(m); return m;
  };
  // In pieces, so that what is out of sight costs nothing. Those of the rock park are made one by one while the game runs, the nearest first.
  interface Tile { ci: number; cj: number; x: number; y: number; looks: (THREE.Mesh | undefined)[]; made: boolean[] }
  const tiles: Tile[] = [], STEPS = [1, 2, 4];
  for (let cj = 0; cj < across - 1; cj += CHUNK) for (let ci = 0; ci < along - 1; ci += CHUNK) {
    if (low + cj * cell >= PARK.high) { piece(ci, cj, 1); continue; }
    tiles.push({ ci, cj, x: left + (ci + CHUNK / 2) * cell, y: low + (cj + CHUNK / 2) * cell, looks: [], made: [] });
  }
  const look = (x: number, y: number, all: boolean) => {
    let due: Tile | undefined, best = 1e9, level = 0;
    for (const t of tiles) {
      const d = Math.max(0, Math.hypot(t.x - x, t.y - y) - CHUNK * cell / 2), now = t.looks.findIndex(m => m?.visible), slack = 5; // not to and fro at the border
      const want = d < NEAR + (now === 0 ? slack : 0) ? 0 : d < MID + (now === 1 ? slack : 0) ? 1 : 2;
      if (!t.made[want]) { if (all) { t.looks[want] = piece(t.ci, t.cj, STEPS[want]); t.made[want] = true; } else { const first = t.made.some(Boolean) ? d + 60 : d; if (first < best) { best = first; due = t; level = want; } } }
      const show = t.made[want] ? want : t.made.findIndex(Boolean); // until it is made, another one of them
      for (let k = 0; k < 3; k++) if (t.looks[k]) t.looks[k]!.visible = k === show;
    }
    if (due) { due.looks[level] = piece(due.ci, due.cj, STEPS[level]); due.made[level] = true; for (let k = 0; k < 3; k++) if (due.looks[k]) due.looks[k]!.visible = k === level; }
  };
  // Names in front of each lane and way up, to be read while driving towards them, and one that shows where all this is.
  const signs = [...LANES.map(q => ({ text: q.name, x: 13, y: q.y, hue: q.hue })), ...ROUTES.map(q => ({ text: `ROCKS: ${q.name}`, x: 13, y: q.y, hue: q.hue })), ...TRAILS.map(q => ({ text: q.name, x: 13, y: q.y, hue: q.hue })), { text: 'BUMPS, ROCKS, ROCK PARK →', x: 13.5, y: -5.4, hue: '#2b2d2f' }];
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
  return { group, look };
}
