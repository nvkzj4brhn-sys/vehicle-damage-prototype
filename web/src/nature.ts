// Draws the nature park: ground, roads, forests, grass, lake, sky and the lodge. Works in the physics' z-up space.
// Ground comes in square pieces of equal detail that get larger with distance. Pieces are made one per picture, so driving never stutters.
import * as THREE from 'three';
import { HOLE } from './ruts.ts';
import { sendFirst } from './crowd.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { venueView } from './venueview.ts';
import { drawCircuit } from './circuitview.ts';
import { levelAt } from './city.ts';
import { raw } from './region.ts';
import { ASPHALT, BIRCH, CELL, dice, FAR, groundAt, HALF, HALF_WIDTH, HIGHWAY, OAK, PINE, ROCK, SIDE, SIZE, SPRUCE, TILE, TILES, TREE_CELL, TREE_SIDE, TRACK, DIRT, WATER, type Land } from './land.ts';
import { LAKE } from './cityplan.ts';

export const HAZE = '#bfd0da';
const SUNNY = new THREE.Vector3(-5, 11, 7).normalize(); // three's y-up space
const ORDER = { trees: 2, ground: 4, sky: 4.5, grass: 4.6, water: 5.5 };
const GRID = 64, RING = GRID + 1, SPECIES = [SPRUCE, PINE, BIRCH, OAK];

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
/** Random numbers that are the same every time. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Seamless mottles for the ground: fine grain, soft patches, pebbles, large patches. */
export function mottles() {
  const N = 256, data = new Uint8Array(N * N * 4), rnd = random(11);
  const layer = (cells: number) => { const g = Array.from({ length: cells * cells }, rnd); return (x: number, y: number) => {
    const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v), s = (u - i) ** 2 * (3 - 2 * (u - i)), t = (v - j) ** 2 * (3 - 2 * (v - j)), at = (a: number, b: number) => g[(b % cells) * cells + a % cells];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  }; };
  const a = [4, 8, 16, 32, 64, 128].map(layer), b = [64, 128].map(layer);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 4, n = a.map(f => f(x, y));
    data[o] = 255 * (n[5] * 0.45 + rnd() * 0.35 + n[4] * 0.2);
    data[o + 1] = 255 * (n[1] * 0.35 + n[2] * 0.3 + n[3] * 0.2 + n[4] * 0.15);
    data[o + 2] = 255 * Math.min(1, Math.max(0, (b[0](x, y) * 0.5 + b[1](x, y) * 0.5 - 0.3) * 2.2));
    data[o + 3] = 255 * (n[0] * 0.6 + n[1] * 0.3 + n[2] * 0.1);
  }
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Colours the ground from what lies there. `roads`: with lanes and markings, computed from the distance to the road's middle, so they stay sharp. */
/** 0 dry, 1 rain, 2 snow, 3 frost. */
export const weather = { value: 0 };
/** `rut`: for the pieces where wheels have pressed the sand, see ruts.ts. */
function groundMaterial(spots: THREE.Texture, roads: boolean, race = false, dry = false, rut = false, fine = false, at?: number[]) { // at: where the middle of this map lies in the region; there the green country turns into red earth behind the city;  fine: the finer ground of an obstacle: `paint` lies on it, `beside` is how far the middle of the road is
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = s => {
    s.uniforms.spots = { value: spots }; s.uniforms.weather = weather; if (dry) Object.assign(s.uniforms, HOLE.uniforms); const green = `mix(grass, needles, ${dry ? '0.0' : 'vWoods * smoothstep(0.1, 0.45, vWoods + close.g * 0.3 - 0.15)'})`, own = dry ? 'vWoods' : '0.0';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float woods; varying float vWoods; varying vec3 vPlace; varying float vUp; ${rut ? 'attribute float pressed; varying float vPressed;' : ''} ${fine ? 'attribute vec4 paint; attribute float beside; varying vec4 vPaint; varying float vBeside;' : ''} ${roads ? 'attribute vec4 side; attribute vec2 along; varying vec4 vSide; varying vec2 vAlong;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vWoods = woods; vPlace = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal.z; ${rut ? 'vPressed = pressed;' : ''} ${fine ? 'vPaint = paint; vBeside = beside;' : ''} ${roads ? 'vSide = side; vAlong = along;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D spots; uniform float weather; varying float vWoods; varying vec3 vPlace; varying float vUp; ${fine ? 'varying vec4 vPaint; varying float vBeside;' : ''} ${rut ? 'varying float vPressed;' : dry ? HOLE.head : ''} ${roads ? `varying vec4 vSide; varying vec2 vAlong;
      float stripe(float at, float wide, float blur) { return clamp((wide * 0.5 - abs(at)) / blur + 0.5, 0.0, 1.0) * min(1.0, wide / blur); }` : ''}`)
      .replace('#include <map_fragment>', `
      ${dry && !rut ? HOLE.test('vPlace', at) : ''}
      vec2 q = vPlace.xz;
      vec4 close = texture2D(spots, q * 0.31), wide = texture2D(spots, q * 0.021), huge = texture2D(spots, q * 0.0031);
      float grain = close.r, patchy = wide.g * 0.6 + huge.a * 0.4;
      vec3 grass = mix(vec3(0.105, 0.165, 0.035), vec3(0.265, 0.275, 0.085), smoothstep(0.32, 0.68, patchy)) * (0.55 + 0.9 * grain);
      vec3 needles = mix(vec3(0.075, 0.062, 0.03), vec3(0.10, 0.115, 0.035), smoothstep(0.4, 0.62, wide.g)) * (0.5 + grain);
      ${at ? `float red = smoothstep(1650.0, 2450.0, vPlace.z + 900.0 * (huge.a - 0.5) + 160.0 * (wide.g - 0.5)), layer = sin(vPlace.y * 0.62 + 2.2 * (wide.g - 0.5) + 1.3 * sin(vPlace.y * 0.21)) * 0.5 + 0.5;
      vec3 ground = mix(${green}, mix(mix(vec3(0.31, 0.155, 0.08), vec3(0.47, 0.265, 0.14), smoothstep(0.3, 0.7, patchy)), vec3(0.62, 0.41, 0.235), ${own}) * (0.66 + 0.68 * mix(grain, 0.5, ${own} * 0.6)), red);
      vec3 stone = mix(mix(vec3(0.20, 0.19, 0.17), vec3(0.34, 0.325, 0.30), close.g) * (0.55 + 0.75 * wide.r), mix(vec3(0.27, 0.115, 0.065), vec3(0.55, 0.32, 0.20), 0.75 * layer + 0.25 * close.g) * (0.62 + 0.62 * wide.r), red);`
      : dry ? `vec3 ground = mix(mix(vec3(0.31, 0.155, 0.08), vec3(0.47, 0.265, 0.14), smoothstep(0.3, 0.7, patchy)), vec3(0.62, 0.41, 0.235), vWoods) * (0.66 + 0.68 * mix(grain, 0.5, vWoods * 0.6)); // red earth, and the pale sand of the dunes
      float layer = sin(vPlace.y * 0.62 + 2.2 * (wide.g - 0.5) + 1.3 * sin(vPlace.y * 0.21)) * 0.5 + 0.5;
      vec3 stone = mix(vec3(0.27, 0.115, 0.065), vec3(0.55, 0.32, 0.20), 0.75 * layer + 0.25 * close.g) * (0.62 + 0.62 * wide.r);`
      : `vec3 ground = mix(grass, needles, vWoods * smoothstep(0.1, 0.45, vWoods + close.g * 0.3 - 0.15));
      vec3 stone = mix(vec3(0.20, 0.19, 0.17), vec3(0.34, 0.325, 0.30), close.g) * (0.55 + 0.75 * wide.r);`}
      float high = ${at ? '(1.0 - red) *' : dry ? '0.0 *' : ''} smoothstep(185.0, 300.0, vPlace.y + 60.0 * (wide.g - 0.5));
      ground = mix(ground, stone, smoothstep(${at ? '0.80 + 0.06 * red, 0.68 + 0.06 * red' : dry ? '0.86, 0.74' : '0.80, 0.68'}, vUp + 0.12 * (close.g - 0.5)) * ${at ? `mix(0.92, 1.0 - 0.9 * ${own}, red)` : dry ? '(1.0 - 0.9 * vWoods)' : '0.92'});
      ground = mix(ground, mix(stone, vec3(0.19, 0.21, 0.09), 0.45), high * 0.7);
      ground = mix(vec3(0.29, 0.25, 0.17) * (0.6 + 0.7 * grain), ground, smoothstep(${WATER.toFixed(1)}, ${(WATER + 1.3).toFixed(1)}, vPlace.y + close.g * 0.5)); // shore
      ${roads ? `
      vec4 speed = fwidth(vSide) / max(length(fwidth(q)), 1e-4), real = step(speed, vec4(2.5)), blur = max(fwidth(vSide), vec4(0.02)); // where two roads meet, the numbers jump: no road there
      float rag = (close.g - 0.5) * 1.1 + (wide.r - 0.5) * 0.9;
      vec4 far = abs(vSide);
      float track = real.w * smoothstep(${HALF_WIDTH[TRACK].toFixed(1)} + 0.35 + blur.w, ${HALF_WIDTH[TRACK].toFixed(1)} - 0.35, far.w + rag * 0.8);
      float dirt = real.z * smoothstep(${HALF_WIDTH[DIRT].toFixed(1)} + 0.3 + blur.z, ${HALF_WIDTH[DIRT].toFixed(1)} - 0.3, far.z + rag * 0.5);
      float tar = real.y * smoothstep(${HALF_WIDTH[ASPHALT].toFixed(1)} + blur.y * 0.6, ${HALF_WIDTH[ASPHALT].toFixed(1)} - blur.y * 0.6, far.y);
      float way = real.x * smoothstep(${HALF_WIDTH[HIGHWAY].toFixed(1)} + blur.x * 0.6, ${HALF_WIDTH[HIGHWAY].toFixed(1)} - blur.x * 0.6, far.x);
      vec3 soil = mix(vec3(0.20, 0.145, 0.085), vec3(0.34, 0.265, 0.17), close.b * 0.6 + wide.g * 0.5) * (0.65 + 0.6 * grain);
      float ruts = smoothstep(0.45, 0.1, abs(far.w - 0.78)), rutsD = smoothstep(0.6, 0.1, abs(far.z - 1.15));
      ground = mix(ground, mix(soil * 0.82, ground, (1.0 - ruts) * smoothstep(0.75, 0.2, far.w + rag * 0.5) * 0.85), track);
      ground = mix(ground, ${race ? 'mix(vec3(0.30, 0.275, 0.235), vec3(0.50, 0.465, 0.40), close.b * 0.5 + grain * 0.5) * (0.8 + 0.3 * wide.g)' : dry ? 'mix(vec3(0.33, 0.215, 0.125), vec3(0.50, 0.35, 0.215), close.b * 0.6 + wide.g * 0.5) * (0.7 + 0.55 * grain) * (1.08 - 0.2 * rutsD)' : 'soil * (1.12 - 0.22 * rutsD)'}, dirt);
      vec3 asphalt = vec3(0.075, 0.076, 0.08) * (0.75 + 0.5 * grain) * (0.88 + 0.3 * wide.g), chalk = vec3(0.62, 0.62, 0.6) * (0.7 + 0.35 * grain);
      float tarLines = ${race ? 'stripe(far.y - 3.41, 0.1, blur.y)' : `max(stripe(far.y - 3.3, 0.12, blur.y), stripe(vSide.y, 0.12, blur.y) * smoothstep(0.0, 0.04, 0.33 - fract(vAlong.y / 9.0))) * (1.0 - way)`};
      ${race ? 'asphalt *= 1.25 - 0.38 * smoothstep(2.3, 0.7, far.y) * (0.7 + 0.5 * wide.g); // rubber where everybody drives' : ''}
      ground = mix(ground, mix(asphalt * 1.12, chalk, tarLines), tar);
      float joined = max(tar, dirt), middle = smoothstep(1.7 + blur.x, 1.7, far.x) * (1.0 - joined);
      float wayLines = max(max(stripe(far.x - 2.25, 0.16, blur.x), stripe(far.x - 9.65, 0.16, blur.x)) * (1.0 - joined), stripe(far.x - 5.95, 0.14, blur.x) * smoothstep(0.0, 0.03, 0.34 - fract(vAlong.x / 12.0)));
      ground = mix(ground, mix(mix(asphalt, chalk, wayLines), grass, middle), way);` : ''}
      ${fine ? `float rag = (close.g - 0.5) * 1.1 + (wide.r - 0.5) * 0.9, soft = max(fwidth(vBeside), 0.02), rutsD = smoothstep(0.6, 0.1, abs(vBeside - 1.15)); // the road as above
      ground = mix(ground, mix(vec3(0.33, 0.215, 0.125), vec3(0.50, 0.35, 0.215), close.b * 0.6 + wide.g * 0.5) * (0.7 + 0.55 * grain) * (1.08 - 0.2 * rutsD), smoothstep(${HALF_WIDTH[DIRT].toFixed(1)} + 0.3 + soft, ${HALF_WIDTH[DIRT].toFixed(1)} - 0.3, vBeside + rag * 0.5) * (1.0 - vWoods));
      ground = mix(ground, vPaint.rgb * (0.72 + 0.56 * mix(grain, close.g, 0.4)), vPaint.a);` : ''}
      float sealed = ${roads ? 'max(tar, way)' : '0.0'};
      if (weather > 2.5) ground = mix(ground, vec3(0.62, 0.68, 0.72), 0.28 + 0.2 * grain);
      else if (weather > 1.5) ground = mix(ground, vec3(0.80, 0.83, 0.87) * (0.86 + 0.2 * grain), mix(0.95, 0.72 + 0.4 * (wide.g - 0.5), sealed) * smoothstep(0.55, 0.75, vUp));
      else if (weather > 0.5) ground *= mix(0.72, 0.5, sealed);
      ${rut ? `ground *= vPressed > 0.0 ? 1.0 - ${fine ? '(0.3 + 0.15 * vPaint.a)' : '0.3'} * smoothstep(0.02, 0.5, vPressed) : 1.0 - 0.35 * max(vPressed, -0.3);` : ''}
      diffuseColor.rgb = ground;`);
  };
  m.customProgramCacheKey = () => `ground${roads}${race}${dry}${rut}${fine}${at ?? ''}`;
  return m;
}

// --- Trees ---------------------------------------------------------------------------------------------------------------
/** Leaves and bark for all trees in one picture. Top row: a twig of each kind. Bottom row: their bark. */
function foliage() {
  const [c, g] = canvas(1024, 512), rnd = random(5);
  const pick = (list: string[]) => list[Math.floor(rnd() * list.length)];
  const needle = (x: number, y: number, a: number, l: number, colors: string[], w = 1.6) => { g.strokeStyle = pick(colors); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); };
  const spruce = ['#1d3b1c', '#274a22', '#315728', '#1a331c', '#3d6430'], pine = ['#3a5a2c', '#476a34', '#2f4d28', '#557a3e'];
  // A spruce branch hangs from the top middle of its square and spreads out downwards.
  for (let k = 0; k < 17; k++) { const t = k / 16, y = 6 + t * 215, wide = 14 + 100 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) * (1 - t * 0.35);
    for (const s of [-1, 1]) for (let q = 0; q < 1; q += 0.035) { const x = 128 + s * q * wide, yy = y + q * wide * 0.42; for (let n = 0; n < 2; n++) needle(x, yy, Math.PI / 2 + s * (0.2 + rnd() * 1.1) * (n ? 1 : -0.8), 9 + rnd() * 9, spruce); } }
  for (let k = 0; k < 11; k++) { const a = k / 11 * 6.28, x = 384 + Math.cos(a) * 62 * (0.4 + rnd() * 0.8), y = 128 + Math.sin(a) * 62 * (0.4 + rnd() * 0.8); for (let n = 0; n < 95; n++) needle(x, y, rnd() * 6.28, 18 + rnd() * 26, pine, 1.8); }
  const leaves = (cx: number, count: number, size: number, colors: string[], reach: number) => { for (let k = 0; k < count; k++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * reach; g.fillStyle = pick(colors); g.beginPath(); g.ellipse(cx + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.95, size * (0.7 + rnd() * 0.6), size * 0.55, rnd() * 3.14, 0, 6.28); g.fill(); } };
  leaves(640, 240, 9, ['#5f8a34', '#76a040', '#4d742b', '#8bb04e', '#6b9438'], 112);
  leaves(896, 230, 12, ['#35561f', '#456a28', '#2a471b', '#567d32', '#3d6024'], 110);
  const bark = [['#4a382a', '#38291f', '#5d4836'], ['#7a5136', '#5f3f2b', '#93663f'], ['#d8d5cc', '#c4c0b5', '#e6e3db'], ['#5a4f42', '#463d33', '#6e6252']];
  bark.forEach((colors, k) => { g.fillStyle = colors[0]; g.fillRect(k * 256, 256, 256, 256); for (let n = 0; n < 420; n++) { g.fillStyle = k === 2 && rnd() < 0.16 ? '#3b3833' : pick(colors); const w = k === 2 ? 14 + rnd() * 40 : 3 + rnd() * 6, h = k === 2 ? 2 + rnd() * 5 : 18 + rnd() * 60; g.fillRect(k * 256 + rnd() * (256 - w), 256 + rnd() * (256 - h), w, h); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** One tree of each kind, 1 m high and with a trunk of the right share, foot at the origin, z up. */
function treeShape(kind: number): THREE.BufferGeometry {
  const rnd = random(100 + kind * 7), pos: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [], idx: number[] = [];
  const point = (p: number[], n: number[], u: number, v: number, c: number) => { const l = Math.hypot(...n) || 1; pos.push(...p); normal.push(...n.map(k => k / l)); uv.push(u, v); color.push(c, c, c); return pos.length / 3 - 1; };
  const thick = [0.0145, 0.0145, 0.011, 0.021][kind], top = [0.98, 0.93, 0.92, 0.7][kind], from = [0.16, 0.5, 0.3, 0.26][kind];
  for (let ring = 0; ring < 4; ring++) for (let k = 0; k <= 6; k++) { // trunk, from under the ground; foreshortened so that it meets the physics' round pole
    const z = [-0.12, 0.05, 0.4, top][ring], r = thick * [1.25, 1.0, 0.75, 0.15][ring] * 1.06, a = k / 6 * Math.PI * 2, i = point([r * Math.cos(a), r * Math.sin(a), z], [Math.cos(a), Math.sin(a), 0], (kind + 0.02 + k / 6 * 0.96) / 4, 0.01 + 0.48 * ((z * 2.2 + 1) % 1), ring === 3 ? 0.5 : 0.85);
    if (ring < 3 && k < 6) idx.push(i, i + 1, i + 7, i + 1, i + 8, i + 7);
  }
  const card = (p: number[], right: number[], down: number[], n: number[], shade: number, shade2 = shade) => { // p: middle of its top edge
    const at = (s: number, t: number) => [0, 1, 2].map(k => p[k] + right[k] * s + down[k] * t), u = kind / 4;
    const a = point(at(-1, 0), n, u + 0.004, 0.996, shade), b = point(at(1, 0), n, u + 0.246, 0.996, shade), c = point(at(-1, 1), n, u + 0.004, 0.504, shade2), d = point(at(1, 1), n, u + 0.246, 0.504, shade2);
    idx.push(a, c, b, b, c, d);
  };
  if (kind === SPRUCE) {
    const tiers = 11;
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1), z = from + (1 - from) * (0.12 + 0.88 * f ** 0.92), reach = 0.2 * (1 - f) ** 0.85 + 0.022, count = t > 8 ? 4 : 6;
      for (let k = 0; k < count; k++) {
        const a = (k + t * 0.5 + rnd() * 0.5) / count * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), sag = 0.55 + rnd() * 0.25;
        card([0, 0, z], [-y * reach * 0.72, x * reach * 0.72, 0], [x * reach * 1.1, y * reach * 1.1, -reach * sag], [x, y, 0.9], 0.45 + 0.2 * f, 0.95 + 0.2 * f);
      }
    }
  } else {
    const middle = (from + 1) / 2, tall = (1 - from) / 2, wide = [0, 0.17, 0.17, 0.33][kind], size = [0, 0.13, 0.115, 0.165][kind], count = [0, 46, 58, 74][kind];
    for (let k = 0; k < count; k++) {
      const h = 1 - 2 * (k + 0.5) / count, a = k * 2.39996, r = Math.sqrt(1 - h * h), out = 0.55 + 0.42 * rnd(), narrow = kind === PINE ? 1 - 0.35 * Math.max(0, h) : 1;
      const n = [r * Math.cos(a), r * Math.sin(a), h], c = [n[0] * wide * out * narrow, n[1] * wide * out * narrow, middle + h * tall * out];
      const spin = rnd() * 6.28, tilt = new THREE.Vector3(n[0] + rnd() - 0.5, n[1] + rnd() - 0.5, n[2] * 0.6 + rnd() - 0.5).normalize(), side = new THREE.Vector3(Math.cos(spin), Math.sin(spin), rnd() - 0.5).cross(tilt).normalize(), up = tilt.clone().cross(side), s = size * (0.8 + rnd() * 0.45), light = 0.5 + 0.35 * out * (0.6 + 0.4 * h) + 0.18 * h;
      card(c.map((v, i) => v + up.toArray()[i] * s), side.multiplyScalar(s).toArray(), up.multiplyScalar(-2 * s).toArray(), [n[0], n[1], n[2] + 0.35], light * 1.15, light);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setIndex(idx);
  return g;
}

/** Leaves so close that they would cover the view are thinned out. */
function thinned(s: { fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) {
  s.uniforms.seeThrough = seeThrough; s.fragmentShader = 'uniform float seeThrough;\n' + s.fragmentShader;
  s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n  if (seeThrough > 0.5 && vViewPosition.z < 5.0 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) > (vViewPosition.z - 0.8) / 4.2) discard;')
    // Both sides of a leaf get the light of the crown's outside.
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
}

/** A boulder about 1 m in radius and height, steep at the sides like the round pole it is for the physics. */
function rockShape() {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, color: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i), flat = Math.hypot(v.x, v.y), full = Math.min(1, flat * 1.45) / Math.max(flat, 1e-3);
    const bump = 1 + 0.07 * Math.sin(v.x * 5 + v.y * 3) * Math.cos(v.z * 4 - v.y * 5) + 0.04 * Math.sin(v.y * 11 + v.z * 9);
    p.setXYZ(i, v.x * full * bump, v.y * full * bump, v.z * bump * 1.02);
    const c = 0.62 + 0.3 * Math.max(0, v.z) + 0.12 * Math.sin(v.x * 9 + v.z * 13); color.push(c, c * 0.98, c * 0.93);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}

// --- The lodge -----------------------------------------------------------------------------------------------------------
function lodge(b: Land['buildings'][number]) {
  const [c, g] = canvas(256, 256), rnd = random(3);
  for (let y = 0; y < 256; y += 32) { g.fillStyle = `hsl(27 ${32 + rnd() * 8}% ${25 + rnd() * 7}%)`; g.fillRect(0, y, 256, 30); g.fillStyle = '#1d140d'; g.fillRect(0, y + 29, 256, 3); for (let k = 0; k < 22; k++) { g.fillStyle = 'rgba(20,10,4,.18)'; g.fillRect(rnd() * 256, y + rnd() * 28, 20 + rnd() * 70, 1.5); } }
  const logs = new THREE.CanvasTexture(c); logs.wrapS = logs.wrapT = THREE.RepeatWrapping; logs.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group(), add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.renderOrder = ORDER.trees; group.add(o); return o; };
  const wall = new THREE.MeshLambertMaterial({ map: logs }), dark = new THREE.MeshLambertMaterial({ color: '#2c2f31' }), glass = new THREE.MeshStandardMaterial({ color: '#33454f', roughness: 0.15, metalness: 0.4 }), trim = new THREE.MeshLambertMaterial({ color: '#c9b48c' });
  const X = b.halfX, Y = b.halfY, H = b.height, box = new THREE.BoxGeometry(2 * X, 2 * Y, H + 1), uv = box.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 2);
  if (true) { const n = box.attributes.normal; for (let i = 0; i < uv.count; i++) if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, uv.getY(i) * 1.5, uv.getX(i) / 6 * 2); }
  add(box, wall, 0, 0, H / 2 - 0.5);
  const over = 0.9, rise = 2.5, roof = new THREE.Shape([[-Y - over, -0.1], [0, rise], [Y + over, -0.1], [Y + over, 0.12], [0, rise + 0.28], [-Y - over, 0.12]].map(p => new THREE.Vector2(p[0], p[1])));
  const placed = (s: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  add(placed(roof, 2 * X + 1.8), dark, 0, 0, H);
  add(placed(new THREE.Shape([[-Y, 0], [Y, 0], [0, rise * Y / (Y + over)]].map(p => new THREE.Vector2(p[0], p[1]))), 2 * X - 0.02), wall, 0, 0, H);
  for (const side of [-1, 1]) for (const x of [-6.4, -3.2, 3.2, 6.4]) { add(new THREE.BoxGeometry(1.7, 0.08, 1.35), trim, x, side * (Y + 0.02), 1.75); add(new THREE.BoxGeometry(1.45, 0.1, 1.1), glass, x, side * (Y + 0.04), 1.75); }
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(1.3, 0.1, 2.2), trim, 0, side * (Y + 0.03), 1.1);
  add(new THREE.BoxGeometry(0.9, 0.9, 3.2), new THREE.MeshLambertMaterial({ color: '#77716a' }), -4, 1.2, H + 2);
  group.position.set(b.x, b.y, b.base); group.rotation.z = b.yaw;
  return group;
}

// --- Everything together -------------------------------------------------------------------------------------------------
interface Piece { size: number; x: number; y: number; low: number; high: number; mesh?: THREE.Mesh; used: number; parts?: Piece[]; under?: boolean } // under: hidden by the streets of the city

/** Whether a ball at x, y, z (physics axes) could be in the picture. */
type InView = (x: number, y: number, z: number, radius: number) => boolean;
const send = (l: THREE.InstancedMesh) => { if (!l.count) return; sendFirst(l.instanceMatrix, l.count); if (l.instanceColor) sendFirst(l.instanceColor, l.count); };

/** Whether trees right in front of the camera let one look through them: for the camera behind the car, not for the driver. */
export const seeThrough = { value: 1 };
/** What all maps draw with. Made once. */
let kit: { spots: THREE.Texture; leaves: THREE.Texture; shapes: THREE.BufferGeometry[]; bark: THREE.Material; pictures?: THREE.Texture } | undefined;
/** Where one of the maps of the region lies, and the ground beyond its borders. */
interface Spot { dx: number; dy: number; beyond: (x: number, y: number) => number }

export class Nature {
  /** The maps beside this one, see region.ts. Each counts from its own middle. */
  readonly areas: { nature: Nature; dx: number; dy: number }[] = []; private spot?: Spot;
  readonly group = new THREE.Group();
  readonly environment: THREE.Texture;
  readonly rutted?: THREE.Material; // sand that wheels have pressed
  readonly obstacle?: THREE.Material; readonly obstacleRut?: THREE.Material; // the ground of what lies on the long road, and where it is pressed
  private land: Land;
  private plain: THREE.Material;
  private paved: THREE.Material;
  private index: THREE.BufferAttribute;
  private root: Piece;
  private made: Piece[] = [];
  private shown: THREE.Mesh[] = [];
  private missing?: Piece;
  private tick = 0;
  private near: THREE.InstancedMesh[] = []; private mid: THREE.InstancedMesh[] = [];
  private rocks: THREE.InstancedMesh;
  private grass: THREE.InstancedMesh;
  private forests: { mesh: THREE.Mesh; x: number; y: number; count: number }[] = [];
  private around = { treesAt: { value: new THREE.Vector2(1e9, 0) }, treesNear: { value: 110 }, wide: { value: 1 } };
  private grassAt = new THREE.Vector2(1e9, 0);
  private water: THREE.MeshStandardMaterial;
  private clock = { value: 0 };
  private rich = true;

  constructor(land: Land, renderer: THREE.WebGLRenderer, spot?: Spot) {
    this.land = land; const H = land.height, beyond = (l: Land | undefined, dx: number, dy: number) => (x: number, y: number) => { x += dx; y += dy; const h = l ? l.height : H, i = Math.round((x + HALF) / CELL), j = Math.round((y + HALF) / CELL); return i >= 0 && j >= 0 && i < SIDE && j < SIDE ? h[j * SIDE + i] : NaN; };
    if (land.areas) { this.spot = spot = { dx: 0, dy: 0, beyond: (x, y) => { for (const a of land.areas!) { const h = beyond(a.land, -a.dx, -a.dy)(x, y); if (h === h) return h; } return NaN; } }; for (const { land: l, dx, dy } of land.areas) { const nature = new Nature(l, renderer, { dx, dy, beyond: beyond(undefined, dx, dy) }); nature.group.position.set(dx, dy, 0); this.areas.push({ nature, dx, dy }); this.group.add(nature.group); } }
    this.spot = spot; const at = spot && [spot.dx, spot.dy];
    if (!kit) { const leaves = foliage(), bark = new THREE.MeshLambertMaterial({ map: leaves, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide }); bark.onBeforeCompile = thinned; kit = { spots: mottles(), leaves, shapes: SPECIES.map(treeShape), bark }; }
    const { spots, shapes, bark } = kit;
    this.plain = groundMaterial(spots, false, false, !!land.patches, false, false, at); this.paved = groundMaterial(spots, true, land.race, !!land.patches, false, false, at); if (land.soft) { this.rutted = groundMaterial(spots, false, false, true, true); this.obstacle = groundMaterial(spots, false, false, true, false, true, at); this.obstacleRut = groundMaterial(spots, false, false, true, true, true); }
    const idx: number[] = [];
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * RING + i; idx.push(a, a + 1, a + RING, a + 1, a + RING + 1, a + RING); } // the same diagonal as groundAt
    const rim: number[] = []; for (let k = 0; k < GRID; k++) rim.push(k); for (let k = 0; k < GRID; k++) rim.push(k * RING + GRID); for (let k = GRID; k > 0; k--) rim.push(GRID * RING + k); for (let k = GRID; k > 0; k--) rim.push(k * RING);
    this.rim = rim;
    rim.forEach((a, k) => { const b = rim[(k + 1) % rim.length], s = RING * RING + k, t = RING * RING + (k + 1) % rim.length; idx.push(a, s, b, b, s, t); }); // hangs down, hiding gaps to coarser neighbours
    this.index = new THREE.Uint16BufferAttribute(idx, 1);
    this.root = this.piece(-HALF, -HALF, SIZE);

    // Trees: real shapes close by, flat pictures of the same shapes farther away.
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, shadow: boolean) => {
      const o = new THREE.InstancedMesh(g, m, n); o.setColorAt(0, new THREE.Color(1, 1, 1)); o.count = 0; o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = true; o.renderOrder = ORDER.trees; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(o); return o;
    };
    for (const s of shapes) { this.near.push(many(s, bark, 500, true)); this.mid.push(many(s, bark, 1600, false)); }
    this.rocks = many(rockShape(), new THREE.MeshLambertMaterial({ color: land.patches ? '#a86a4a' : '#8d8a83', vertexColors: true }), 700, true);
    this.plant(kit.pictures ??= this.portraits(renderer, shapes, bark));

    this.grass = many(this.tuft(), this.blades(), 5200, false);
    this.grass.renderOrder = ORDER.grass;

    this.water = new THREE.MeshStandardMaterial({ color: '#25444a', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 });
    this.water.onBeforeCompile = s => { // ripples of three sizes across each other, calmer far away: no pattern to see
      s.uniforms.clock = this.clock; s.uniforms.spots = { value: spots };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLake;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLake = position.xy;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float clock; uniform sampler2D spots; varying vec2 vLake;
        vec2 slope(vec2 at) { const float e = 1.5 / 256.0; float c = texture2D(spots, at).r; return vec2(texture2D(spots, at + vec2(e, 0.0)).r, texture2D(spots, at + vec2(0.0, e)).r) - c; }`)
        .replace('#include <normal_fragment_maps>', `
        vec2 rip = slope(vLake / 9.0 + clock * vec2(0.03, 0.02)) + slope(mat2(0.8, 0.6, -0.6, 0.8) * vLake / 23.0 - clock * vec2(0.012, 0.016)) + slope(mat2(0.3, -0.954, 0.954, 0.3) * vLake / 61.0 + clock * vec2(0.006, -0.007));
        normal = normalize(normal + (viewMatrix * vec4(rip.x, 0.0, -rip.y, 0.0)).xyz * 0.9 / (1.0 + length(vViewPosition) / 60.0));`);
    };
    if (land.race) this.group.add(drawCircuit(land, ORDER.ground - 0.5));
    const small = land.city && LAKE, lake = new THREE.Mesh(new THREE.PlaneGeometry(small ? small.size : 3000, small ? small.size : 3000), this.water); if (small) lake.position.set(small.x, small.y, 0);
    lake.position.z = WATER; lake.renderOrder = ORDER.water; this.group.add(lake);

    for (const b of land.buildings) if (!b.venue) this.group.add(lodge(b));
    if (land.venues?.length) this.group.add(venueView(land, ORDER.trees));
    if (spot && !land.areas) { this.environment = spots; return; } // the sky is that of the map in the middle
    if (land.areas) this.group.add(this.corner());
    const sky = this.sky(spots); this.group.add(sky);
    const alone = new THREE.Scene(), copy = sky.clone(); copy.rotation.x = 0; alone.add(copy);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(alone, 0.02).texture; // paint and glass reflect the sky
    pmrem.dispose();
  }
  private rim: number[];
  /** What one sees behind the mountains where none of the three maps lies: only hills. */
  private corner() {
    const n = 96, wide = SIZE / n, pos: number[] = [], woods: number[] = [], idx: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = HALF + i * wide, y = -HALF - j * wide; pos.push(x, y, raw(x, y) - (i && j ? 0 : 3)); woods.push(x > HALF + 900 && y > -HALF - 1500 ? 0.6 : 0); if (i < n && j < n) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('woods', new THREE.Float32BufferAttribute(woods, 1)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, this.plain); m.renderOrder = ORDER.ground; return m;
  }

  /** Fewer trees with full shape, and coarser ground, for slow devices. */
  setRich(on: boolean) { for (const a of this.areas) a.nature.setRich(on); if (on !== this.rich) { this.rich = on; this.around.treesNear.value = on ? 110 : 45; this.around.treesAt.value.x = 1e9; this.grass.visible = on && weather.value < 1.5; } }
  setWeather(kind: number) { for (const a of this.areas) a.nature.setWeather(kind); weather.value = kind; this.grass.visible = this.rich && kind < 1.5; }

  /** `z`: whoever is above a bridge there stands on it. */
  heightAt(x: number, y: number, z?: number) { return this.land.city ? levelAt(this.land, x, y, z) : groundAt(this.land.height, x, y)[0]; }

  // --- Ground pieces
  private piece(x: number, y: number, size: number): Piece {
    let low = Infinity, high = -Infinity;
    const step = Math.max(1, size / CELL / 32), i0 = (x + HALF) / CELL, j0 = (y + HALF) / CELL, n = size / CELL;
    for (let j = 0; j <= n; j += step) for (let i = 0; i <= n; i += step) { const h = (this.land.drawn ?? this.land.height)[(j0 + j) * SIDE + i0 + i]; if (h < low) low = h; if (h > high) high = h; }
    const { drawn, height } = this.land; let under = !!drawn; for (let j = 0; under && j <= n; j++) for (let i = 0, o = (j0 + j) * SIDE + i0; i <= n; i++, o++) if (drawn![o] === height[o]) { under = false; break; }
    return { x, y, size, low, high, used: 0, under };
  }

  private build(p: Piece) {
    const { land } = this, step = p.size / CELL / GRID, i0 = (p.x + HALF) / CELL, j0 = (p.y + HALF) / CELL, total = RING * RING + this.rim.length;
    const pos = new Float32Array(total * 3), normal = new Int8Array(total * 4), woods = new Uint8Array(total), H = land.drawn ?? land.height;
    let paved = false;
    const t0 = Math.floor(i0 / TILE), t1 = Math.ceil((i0 + p.size / CELL) / TILE), u0 = Math.floor(j0 / TILE), u1 = Math.ceil((j0 + p.size / CELL) / TILE);
    if (!land.city || land.areas) for (let b = u0; b < u1 && !paved; b++) for (let a = t0; a < t1 && !paved; a++) for (let k = 0; k < 4; k++) if (land.tiles.has((b * TILES + a) * 4 + k)) { paved = true; break; }
    const side = paved ? new Float32Array(total * 4) : undefined, along = paved ? new Float32Array(total * 2) : undefined, begin = [NaN, NaN];
    for (let j = 0, o = 0; j < RING; j++) for (let i = 0; i < RING; i++, o++) {
      const a = i0 + i * step, b = j0 + j * step, at = b * SIDE + a;
      const l = a >= step ? H[at - step] : H[at], r = a + step < SIDE ? H[at + step] : H[at], d = b >= step ? H[at - step * SIDE] : H[at], u = b + step < SIDE ? H[at + step * SIDE] : H[at];
      let nx = (l - r) / (2 * step * CELL), ny = (d - u) / (2 * step * CELL); if (this.spot && (a < step || b < step || a + step >= SIDE || b + step >= SIDE)) { const x = a * CELL - HALF, y = b * CELL - HALF, w = step * CELL, side = (p: number, q: number, own: number) => { if (Math.abs(p) <= HALF && Math.abs(q) <= HALF) return own; const h = this.spot!.beyond(p, q); return h === h ? h : own; }; nx = (side(x - w, y, l) - side(x + w, y, r)) / (2 * w); ny = (side(x, y - w, d) - side(x, y + w, u)) / (2 * w); } // the light does not show where one map ends
      const q = 127 / Math.hypot(nx, ny, 1);
      pos[o * 3] = i * step * CELL; pos[o * 3 + 1] = j * step * CELL; pos[o * 3 + 2] = H[at];
      normal[o * 4] = nx * q; normal[o * 4 + 1] = ny * q; normal[o * 4 + 2] = q; woods[o] = land.woods[at];
      if (side && along) {
        const ta = Math.min(TILES - 1, Math.floor(a / TILE)), tb = Math.min(TILES - 1, Math.floor(b / TILE)), e = (b - tb * TILE) * (TILE + 1) + a - ta * TILE;
        for (let k = 0; k < 4; k++) {
          const t = land.tiles.get((tb * TILES + ta) * 4 + k);
          side[o * 4 + k] = t ? t.side[e] : FAR;
          if (k < 2 && t) { if (Number.isNaN(begin[k])) begin[k] = Math.floor(t.along[e] / 36) * 36; along[o * 2 + k] = t.along[e] - begin[k]; }
        }
      }
    }
    this.rim.forEach((from, k) => { // the hanging rim
      const o = RING * RING + k;
      for (let c = 0; c < 3; c++) pos[o * 3 + c] = pos[from * 3 + c] - (c === 2 ? 1 + step * CELL * 0.6 : 0);
      for (let c = 0; c < 4; c++) { normal[o * 4 + c] = normal[from * 4 + c]; if (side) side[o * 4 + c] = side[from * 4 + c]; }
      woods[o] = woods[from]; if (along) { along[o * 2] = along[from * 2]; along[o * 2 + 1] = along[from * 2 + 1]; }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); g.setAttribute('woods', new THREE.BufferAttribute(woods, 1, true));
    if (side && along) { g.setAttribute('side', new THREE.BufferAttribute(side, 4)); g.setAttribute('along', new THREE.BufferAttribute(along, 2)); }
    g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.size / 2, p.size / 2, (p.low + p.high) / 2), Math.hypot(p.size * 0.71, (p.high - p.low) / 2 + 12));
    const m = new THREE.Mesh(g, paved ? this.paved : this.plain);
    m.position.set(p.x, p.y, 0); m.receiveShadow = true; m.renderOrder = ORDER.ground; m.visible = false; m.updateMatrixWorld();
    p.mesh = m; this.made.push(p); this.group.add(m);
  }

  private choose(p: Piece, x: number, y: number, z: number, now: boolean) {
    const dx = Math.max(p.x - x, x - p.x - p.size, 0), dy = Math.max(p.y - y, y - p.y - p.size, 0), dz = Math.max(p.low - z, z - p.high, 0), d = Math.hypot(dx, dy, dz);
    p.used = this.tick; if (p.under) return;
    if (p.size / CELL > GRID && d < p.size * (this.rich ? 1.05 : 0.75)) {
      p.parts ??= [0, 1, 2, 3].map(k => this.piece(p.x + (k & 1) * p.size / 2, p.y + (k >> 1) * p.size / 2, p.size / 2));
      let ready = true;
      for (const q of p.parts) if (!q.mesh && !q.under) { if (now) this.build(q); else { this.missing ??= q; ready = false; } q.used = this.tick; }
      if (ready) { for (const q of p.parts) this.choose(q, x, y, z, now); return; }
    }
    this.shown.push(p.mesh!);
  }

  // --- Trees and grass
  /** A picture of each kind of tree, seen from the side, to show in the distance. */
  private portraits(renderer: THREE.WebGLRenderer, shapes: THREE.BufferGeometry[], bark: THREE.Material) {
    const target = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const studio = new THREE.Scene(), eye = new THREE.OrthographicCamera(0, 2, 1, 0, 0.1, 10), was = new THREE.Color(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(was);
    const flat = (bark as THREE.MeshLambertMaterial).clone(); flat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
    studio.add(new THREE.HemisphereLight('#dcebff', '#5a5a45', 1.5));
    const sun = new THREE.DirectionalLight('#fff2dc', 1.7); sun.position.set(0.5, 1, 0.8); studio.add(sun);
    shapes.forEach((s, k) => { const m = new THREE.Mesh(s, flat); m.rotation.x = -Math.PI / 2; m.position.set(0.25 + k * 0.5, 0, 0); m.scale.set(k === OAK ? 0.7 : 1, 1, 1); studio.add(m); });
    eye.position.z = 5;
    renderer.setClearColor('#20301a', 0); renderer.setRenderTarget(target); renderer.clear(); renderer.render(studio, eye);
    renderer.setRenderTarget(null); renderer.setClearColor(was, alpha);
    return target.texture;
  }

  private plant(pictures: THREE.Texture) {
    const wide = 512, n = SIZE / wide, lists: number[][] = Array.from({ length: n * n }, () => []);
    const { trees, treeKind, treeHeight } = this.land;
    for (let q = 0; q < treeKind.length; q++) if (trees[q * 3 + 2] > 0 && treeKind[q] !== ROCK)
      lists[Math.min(n - 1, Math.floor((trees[q * 3 + 1] + HALF) / wide)) * n + Math.min(n - 1, Math.floor((trees[q * 3] + HALF) / wide))].push(q);
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), pictures: { value: pictures } }, fog: true,
      vertexShader: `attribute vec4 tree; attribute float kind; uniform vec2 treesAt; uniform float treesNear, wide; varying vec2 vAt; varying float vTint;
        #include <fog_pars_vertex>
        void main() {
          vec3 foot = (modelMatrix * vec4(tree.xyz, 1.0)).xyz;
          vec2 off = cameraPosition.xz - foot.xz, across = normalize(vec2(-off.y, off.x));
          float k = floor(kind), w = (k == 3.0 ? 0.357 : 0.25) * tree.w * wide;
          if (distance(foot.xz, treesAt) < treesNear) w = 0.0; // the real shape stands here
          vAt = vec2((k + position.x + 0.5) / 4.0, position.y); vTint = 0.72 + 0.5 * fract(kind);
          foot.xz += across * position.x * 2.0 * w; foot.y += (w > 0.0 ? position.y : 0.0) * tree.w;
          vec4 mvPosition = viewMatrix * vec4(foot, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D pictures; varying vec2 vAt; varying float vTint;
        #include <fog_pars_fragment>
        void main() {
          vec4 c = texture2D(pictures, vAt); if (c.a < 0.3) discard;
          gl_FragColor = vec4(c.rgb / max(c.a, 0.3) * vTint * (0.62 + 0.38 * vAt.y), 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    // Fog is mixed in after the change of colour space, like in three's own materials.
    Object.assign(m.uniforms, this.around);
    const quad = new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3), order = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1);
    lists.forEach((list, k) => {
      if (!list.length) return;
      const rnd = random(k + 1); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } // so that any first part is an even selection
      const tree = new Float32Array(list.length * 4), kind = new Float32Array(list.length), x = (k % n + 0.5) * wide - HALF, y = (Math.floor(k / n) + 0.5) * wide - HALF;
      let low = Infinity, high = 0;
      list.forEach((q, i) => { const h = this.heightAt(trees[q * 3], trees[q * 3 + 1]); low = Math.min(low, h); high = Math.max(high, h); tree.set([trees[q * 3], trees[q * 3 + 1], h - 0.3, treeHeight[q] + 0.3], i * 4); kind[i] = treeKind[q] + 0.98 * dice(q, 9); });
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex(order); g.setAttribute('tree', new THREE.InstancedBufferAttribute(tree, 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 1));
      g.instanceCount = list.length; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, (low + high) / 2), Math.hypot(wide * 0.71 + 8, (high - low) / 2 + 24));
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = ORDER.trees + 0.5; this.group.add(mesh);
      this.forests.push({ mesh, x, y, count: list.length });
    });
  }

  /** Puts the full tree shapes around the viewer. */
  private gather(x: number, y: number) {
    const { trees, treeKind, treeHeight } = this.land, far = this.around.treesNear.value, close = Math.min(48, far), rockFar = 260;
    this.around.treesAt.value.set(x + (this.spot?.dx ?? 0), -y - (this.spot?.dy ?? 0));
    const lists = [...this.near, ...this.mid, this.rocks]; for (const l of lists) l.count = 0;
    const m = new THREE.Matrix4(), cell = (v: number) => Math.min(TREE_SIDE - 1, Math.max(0, Math.floor((v + HALF) / TREE_CELL))), tint = new THREE.Color();
    for (let j = cell(y - rockFar); j <= cell(y + rockFar); j++) for (let i = cell(x - rockFar); i <= cell(x + rockFar); i++) {
      const q = j * TREE_SIDE + i, r = trees[q * 3 + 2];
      if (r <= 0) continue;
      const tx = trees[q * 3], ty = trees[q * 3 + 1], d = Math.hypot(tx - x, ty - y), rock = treeKind[q] === ROCK;
      if (d >= (rock ? rockFar : far)) continue;
      const list = rock ? this.rocks : d < close ? this.near[treeKind[q]] : this.mid[treeKind[q]];
      if (list.count >= list.instanceMatrix.count) continue;
      const h = this.heightAt(tx, ty), a = dice(i, j, 8) * 6.28, s = rock ? r : treeHeight[q], c = Math.cos(a) * s, e = Math.sin(a) * s, up = rock ? treeHeight[q] : s;
      m.set(c, -e, 0, tx, e, c, 0, ty, 0, 0, up, rock ? h : h, 0, 0, 0, 1);
      list.setMatrixAt(list.count, m); list.setColorAt(list.count, tint.setScalar(rock ? 0.8 + 0.4 * dice(i, j, 9) : 0.78 + 0.4 * dice(q, 9))); list.count++;
    }
    for (const l of [...this.near, this.rocks]) send(l);
    this.standing = this.mid.map(l => ({ at: (l.instanceMatrix.array as Float32Array).slice(0, l.count * 16), tint: (l.instanceColor!.array as Float32Array).slice(0, l.count * 3) }));
  }
  private standing: { at: Float32Array; tint: Float32Array }[] = []; // all trees at a middle distance, by kind
  /** Of those, only the ones in the picture are drawn. They throw no shadows, so nothing of the others can be seen. */
  private pickTrees(inView: InView) {
    this.standing.forEach(({ at, tint }, k) => {
      const l = this.mid[k], M = l.instanceMatrix.array, C = l.instanceColor!.array; let n = 0;
      for (let i = 0; i * 16 < at.length; i++) {
        const o = i * 16, tall = at[o + 10]; if (!inView(at[o + 12], at[o + 13], at[o + 14] + tall / 2, tall)) continue;
        for (let q = 0; q < 16; q++) M[n * 16 + q] = at[o + q];
        for (let q = 0; q < 3; q++) C[n * 3 + q] = tint[i * 3 + q];
        n++;
      }
      l.count = n; l.visible = n > 0; send(l);
    });
  }

  private tuft() {
    const flat = (turn: number) => new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.46).rotateZ(turn);
    const g = mergeGeometries([flat(0.3), flat(1.35), flat(2.4)]), n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, 1); // lit like the ground it stands on
    return g;
  }
  private blades() {
    const [c, g] = canvas(256, 128), rnd = random(21);
    for (let k = 0; k < 120; k++) { const x = 64 + (rnd() - 0.5) * 100, h = 40 + rnd() * 80, lean = (rnd() - 0.5) * 50; g.strokeStyle = `hsl(${68 + rnd() * 26} ${34 + rnd() * 16}% ${24 + rnd() * 20}%)`; g.lineWidth = 2 + rnd() * 2; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 128 - h * 0.6, Math.min(125, Math.max(3, x + lean)), 128 - h); g.stroke(); }
    for (let k = 0; k < 11; k++) { const a = Math.PI * (0.08 + 0.84 * k / 10), l = 70 + rnd() * 22; for (let t = 0.1; t < 1; t += 0.045) { const x = 192 + Math.cos(a) * l * t * 0.68, y = 128 - Math.sin(a) * l * t + t * t * 26, s = (1 - t) * 13 + 2; g.strokeStyle = `hsl(${88 + rnd() * 16} 40% ${19 + rnd() * 13}%)`; g.lineWidth = 3; g.beginPath(); g.moveTo(x - s, y + 4); g.lineTo(x, y); g.lineTo(x + s, y + 4); g.stroke(); } } // fern
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vMapUv.x * 0.5 + (instanceColor.b > 0.985 ? 0.5 : 0.0);')
        .replace('#include <project_vertex>', 'transformed *= smoothstep(39.0, 26.0, distance(cameraPosition, (modelMatrix * instanceMatrix[3]).xyz));\n#include <project_vertex>');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    return m;
  }
  private sow(x: number, y: number) {
    this.grassAt.set(x, y);
    const step = 1.0, reach = 40, { grass, land } = this, m = new THREE.Matrix4(), c = new THREE.Color(), n = Math.ceil(reach / step), ci = Math.round(x / step), cj = Math.round(y / step);
    grass.count = 0;
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const gx = (i + dice(i, j, 20)) * step, gy = (j + dice(i, j, 21)) * step;
      if ((gx - x) ** 2 + (gy - y) ** 2 > reach * reach || Math.abs(gx) > HALF - 5 || Math.abs(gy) > HALF - 5) continue;
      const o = Math.round((gy + HALF) / CELL) * SIDE + Math.round((gx + HALF) / CELL), wood = land.woods[o] / 255, pick = dice(i, j, 22);
      if (land.firm[o] > 46 || land.firm[o] < 38 || (land.drawn && land.drawn[o] !== land.height[o]) || pick > (wood > 0.6 ? 0.42 : 0.85) || grass.count >= grass.instanceMatrix.count) continue;
      const g = groundAt(land.height, gx, gy); if (g[0] < WATER + 0.3 || Math.hypot(g[1], g[2]) > 0.8) continue;
      const fern = wood > 0.6 && pick < 0.3, a = dice(i, j, 23) * 6.28, s = (fern ? 0.7 : 0.3) * (0.6 + 0.9 * dice(i, j, 24)), up = s * (fern ? 0.75 : 0.9);
      // Short beside a road, and leaning with the slope.
      m.set(Math.cos(a) * s, -Math.sin(a) * s, 0, gx, Math.sin(a) * s, Math.cos(a) * s, 0, gy, (Math.cos(a) * g[1] + Math.sin(a) * g[2]) * s, (-Math.sin(a) * g[1] + Math.cos(a) * g[2]) * s, up, g[0], 0, 0, 0, 1);
      grass.setMatrixAt(grass.count, m); const l = 0.62 + 0.3 * dice(i, j, 25); grass.setColorAt(grass.count++, c.setRGB(l, l, fern ? 0.99 : l * 0.8));
    }
    send(grass);
  }

  private sky(spots: THREE.Texture) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { spots: { value: spots }, sun: { value: SUNNY }, haze: { value: new THREE.Color(HAZE) } },
      vertexShader: 'varying vec3 vWay; void main() { vWay = mat3(modelMatrix) * position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(vWay, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform sampler2D spots; uniform vec3 sun, haze; varying vec3 vWay;
        void main() {
          vec3 d = normalize(vWay); float up = max(d.y, 0.0);
          vec3 c = mix(haze, vec3(0.10, 0.26, 0.60), 1.0 - exp(-up * 3.2));
          vec2 q = d.xz / (d.y + 0.16);
          float cloud = texture2D(spots, q * 0.045).g * 0.62 + texture2D(spots, q * 0.13 + 0.3).g * 0.38;
          c = mix(c, vec3(0.93, 0.94, 0.95), smoothstep(0.52, 0.66, cloud) * 0.8 * smoothstep(0.02, 0.2, up));
          float s = max(dot(d, sun), 0.0); c += vec3(1.0, 0.86, 0.62) * (pow(s, 900.0) * 6.0 + pow(s, 14.0) * 0.16);
          if (d.y < 0.0) c = mix(haze, vec3(0.16, 0.18, 0.10), smoothstep(0.0, -0.25, d.y));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const o = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), m); o.frustumCulled = false; o.renderOrder = ORDER.sky;
    return o;
  }

  /** Once per picture, with the viewer's place. `all`: make everything now instead of bit by bit. */
  update(x: number, y: number, z: number, time: number, inView: InView, all = false) {
    let busy = false; for (const { nature, dx, dy } of this.areas) if (Math.abs(x - dx) < HALF && Math.abs(y - dy) < HALF) busy = nature.show(x - dx, y - dy, z, time, (a, b, c, r) => inView(a + dx, b + dy, c, r), all, busy); // first where the viewer is
    busy = this.show(x, y, z, time, inView, all, busy);
    for (const { nature, dx, dy } of this.areas) if (Math.abs(x - dx) >= HALF || Math.abs(y - dy) >= HALF) busy = nature.show(x - dx, y - dy, z, time, (a, b, c, r) => inView(a + dx, b + dy, c, r), all, busy);
  }
  /** Gives back whether it has made something: only one map does so in a picture. */
  private show(x: number, y: number, z: number, time: number, inView: InView, all: boolean, busy: boolean) {
    this.tick++; this.missing = undefined;
    for (const m of this.shown) m.visible = false;
    this.shown = [];
    if (!this.root.mesh) this.build(this.root);
    this.choose(this.root, x, y, z, all);
    for (const m of this.shown) m.visible = true;
    // One kind of work per picture.
    const t = this.around.treesAt.value, X = x + (this.spot?.dx ?? 0), Y = y + (this.spot?.dy ?? 0), out = Math.max(Math.abs(x), Math.abs(y)) - HALF; // out: how far beyond this map
    if (busy && !all) { /* another map makes something */ } else if (out > 270) { if (this.missing) { this.build(this.missing); busy = true; } if (t.x < 1e8) { t.x = 1e9; for (const l of [...this.near, ...this.mid, this.rocks]) l.count = 0; this.standing = []; this.grass.count = 0; this.grassAt.x = 1e9; } }
    else if ((busy = Math.hypot(X - t.x, -Y - t.y) > 9 || all)) this.gather(x, y);
    else if ((busy = this.rich && Math.hypot(x - this.grassAt.x, y - this.grassAt.y) > 5)) this.sow(x, y);
    else if ((busy = !!this.missing)) this.build(this.missing!);
    this.pickTrees(inView);
    if (this.made.length > 420) { // forget what has not been seen for longest
      this.made.sort((a, b) => b.used - a.used);
      for (const p of this.made.splice(360)) if (p.used < this.tick && p !== this.root) { this.group.remove(p.mesh!); p.mesh!.geometry.dispose(); p.mesh = undefined; } else this.made.push(p);
    }
    for (const f of this.forests) {
      const d = Math.max(0, Math.hypot(f.x - x, f.y - y) - 360), share = Math.max(this.rich ? 0.34 : 0.2, Math.min(1, (this.rich ? 1.5 : 1.1) - d / 1100));
      (f.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(f.count * share); if (this.spot) f.mesh.visible = d < 2900; // beyond that is only haze
    }
    this.clock.value = time % 1000; return busy;
  }
}
