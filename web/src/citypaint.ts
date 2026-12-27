// How the surfaces of the city look: streets with their markings, pavements, parking lots, tracks and the highway, and the walls of all buildings. Everything is computed for each point of the picture
// from where it lies, so lines stay sharp close by and the whole city needs hardly any pictures in memory. The numbers that belong to each surface are explained in citymesh.ts.
import * as THREE from 'three';
import { mottles, weather } from './nature.ts';
import { SHADE } from './cityshade.ts';

let spots: THREE.Texture | undefined;
const noise = () => (spots ??= mottles());
const HELP = `
  uniform sampler2D spots; uniform float weather;
  float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float band(float at, float reach, float blur) { return clamp((reach - abs(at)) / blur + 0.5, 0.0, 1.0) * min(1.0, 2.0 * reach / blur); }
  float past(float edge, float v, float blur) { return clamp((v - edge) / blur + 0.5, 0.0, 1.0); }
  float joints(vec2 at, vec2 blur, float wide) { vec2 f = abs(fract(at + 0.5) - 0.5), j = clamp((wide - f) / blur + 0.5, 0.0, 1.0) * min(vec2(1.0), 2.0 * wide / blur); return max(j.x, j.y); }`;

/** The ground. `shade`: where buildings keep the sun away, see cityshade.ts. */
export function groundPaint(shade: THREE.Texture): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = s => {
    s.uniforms.spots = { value: noise() }; s.uniforms.weather = weather; s.uniforms.shade = { value: shade };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 info; attribute float kind; flat varying float vKind; varying vec4 vInfo; varying vec3 vPlace;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vInfo = info; vPlace = (modelMatrix * vec4(position, 1.0)).xyz;')
      // What lies on top of something else, only millimetres apart, is pulled a little towards the viewer.
      .replace('#include <project_vertex>', `#include <project_vertex>
      float rank = kind == 13.0 ? 5.0 : kind == 14.0 || kind == 8.0 ? 4.0 : kind == 16.0 ? 3.0 : kind == 7.0 || kind == 19.0 ? 2.0 : kind == 6.0 || kind == 9.0 || kind == 15.0 ? 1.0 : 0.0; gl_Position.z -= rank * 1.6e-6 * gl_Position.w;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${HELP} uniform sampler2D shade; flat varying float vKind; varying vec4 vInfo; varying vec3 vPlace;
      const vec3 CHALK = vec3(0.60, 0.60, 0.575), GOLD = vec3(0.66, 0.43, 0.06);
      float arrow(vec2 p, float bend, float blur) { // forward is +y, right is +x. bend: -1 only to the left, 1 straight on or to the right
        float stem = band(p.x, 0.075, blur) * band(p.y + 0.7, bend < 0.0 ? 1.3 : 1.7, blur), a = 0.0;
        if (bend > 0.0) { a = step(1.0, p.y) * past(0.0, (2.2 - p.y) * 0.32 - abs(p.x), blur); vec2 r = p - vec2(0.0, -0.35); stem = max(stem, band(r.y, 0.09, blur) * band(r.x - 0.35, 0.35, blur)); a = max(a, step(0.65, r.x) * past(0.0, (1.5 - r.x) * 0.42 - abs(r.y), blur)); }
        else { vec2 l = p - vec2(0.0, 0.55); stem = max(stem, band(l.y, 0.09, blur) * band(l.x + 0.4, 0.4, blur)); a = step(l.x, -0.75) * past(0.0, (1.65 + l.x) * 0.42 - abs(l.y), blur); }
        return max(stem, a);
      }`)
      .replace('#include <map_fragment>', `
      vec2 q = vPlace.xz; vec4 I = vInfo, blur4 = max(fwidth(vInfo), vec4(0.004));
      vec4 close = texture2D(spots, q * 0.31), wide = texture2D(spots, q * 0.021), fine = texture2D(spots, q * 1.7);
      float grain = close.r, far = length(vViewPosition), sealed = 1.0, white = 0.0, gold = 0.0; int kind = int(vKind + 0.5);
      vec3 tar = vec3(0.088, 0.089, 0.093) * (0.72 + 0.36 * grain + 0.2 * fine.r) * (0.82 + 0.4 * wide.g);
      float vein = abs(texture2D(spots, q * 0.083 + (close.rg - 0.5) * 0.012).a - 0.5), crack = (1.0 - smoothstep(0.0, 0.006 + far * 0.0002, vein)) * smoothstep(0.52, 0.66, texture2D(spots, q * 0.013 + 0.37).g) * smoothstep(48.0, 14.0, far);
      vec3 slab = mix(vec3(0.30, 0.292, 0.275), vec3(0.40, 0.39, 0.37), wide.g) * (0.8 + 0.4 * grain);
      vec3 grass = mix(vec3(0.10, 0.17, 0.035), vec3(0.20, 0.25, 0.07), smoothstep(0.3, 0.7, wide.g)) * (0.6 + 0.8 * grain);
      vec3 ground = tar;
      if (kind == 0) { // a street
        float code = floor(I.w + 0.5), id = mod(code, 8.0), ea = mod(floor(code / 8.0), 8.0), eb = floor(code / 64.0), x = I.x, ax = abs(x), bx = blur4.x, bs = blur4.y, long1 = I.y + I.z;
        float reach = id < 0.5 ? 9.6 : id < 1.5 ? 7.0 : id < 2.5 ? 5.5 : id < 3.5 ? 4.0 : 3.5; bool town = abs(q.x) < 664.0 && q.y > -400.0 && q.y < 480.0;
        ground *= 1.0 - 0.38 * crack; float lane = id < 0.5 ? abs(ax - 5.8) - 1.75 : id < 1.5 ? abs(ax - 3.4) - 1.65 : ax - 1.75;
        ground *= 1.0 + 0.10 * smoothstep(0.35, 0.8, abs(abs(lane) - 0.0)) - 0.16 * smoothstep(0.45, 0.0, abs(lane)) * wide.a; // oil in the middle of each lane
        vec2 cell = vec2(floor(I.y / 19.0), floor(x / 3.5)); if (rnd(cell + code) > 0.86) { vec2 c = vec2(fract(I.y / 19.0) * 19.0 - 9.0, fract(x / 3.5) * 3.5 - 1.75); float p = band(c.x, 1.5 + 5.0 * rnd(cell + 3.0), 0.05) * band(c.y, 1.0 + 0.6 * rnd(cell + 5.0), 0.05); ground = mix(ground, vec3(0.055, 0.056, 0.06) * (0.7 + 0.6 * grain), p * 0.8); }
        float hole = floor(I.y / 31.0); vec2 lid = vec2(I.y - (hole + 0.2 + 0.6 * rnd(vec2(hole, code))) * 31.0, x - (rnd(vec2(hole, 7.0)) - 0.5) * reach); float r = length(lid); // manholes and drains
        if (r < 0.42) { ground = mix(ground, r > 0.34 ? tar * 0.6 : vec3(0.15, 0.145, 0.14) * (0.65 + 0.5 * step(0.5, fract(lid.x * 9.0)) * step(0.5, fract(lid.y * 9.0) )), smoothstep(80.0, 40.0, far)); }
        float gutter = past(reach - 0.36, ax, bx); ground = mix(ground, slab * 0.62, gutter * 0.85);
        vec2 grate = vec2(fract(I.y / 27.0) * 27.0 - 13.0, ax - reach + 0.2); if (abs(grate.x) < 0.3 && abs(grate.y) < 0.17) ground = mix(vec3(0.02), vec3(0.16), step(0.45, fract(grate.x * 14.0)));
        float ends = min(I.y, I.z);
        if (long1 > 9.0) {
          float a0 = mod(ea, 2.0) > 0.5 ? 5.0 : ea > 1.5 ? 1.8 : 0.0, b0 = mod(eb, 2.0) > 0.5 ? 5.0 : eb > 1.5 ? 1.8 : 0.0, on = step(a0, I.y) * step(b0, I.z);
          float dash = band(fract(I.y / 9.0) - 0.2, 0.17, bs / 9.0), near = x > 0.0 ? I.y : I.z, tight = near < 26.0 && (x > 0.0 ? ea : eb) > 1.5 ? 1.0 : dash; // whole lines before a junction
          if (id < 0.5) { white = max(band(ax - 5.8, 0.06, bx) * tight, band(ax - 2.35, 0.07, bx)) * on; }
          else if (id < 1.5) { gold = max(band(ax - 0.13, 0.055, bx), 0.0) * on; white = band(ax - 3.4, 0.06, bx) * tight * on; }
          else if (id < 2.5) { gold = band(x, 0.06, bx) * (ends < 20.0 ? 1.0 : dash) * on; if (town && ends > 6.2 && long1 > 18.5) { float bay = (I.y - 6.0) / 6.0; white = max(band(ax - 3.32, 0.04, bx) * step(6.2, ends), band(fract(bay + 0.5) - 0.5, 0.008, bs / 6.0) * step(3.3, ax) * step(ax, reach - 0.36)); } }
          else if (id > 3.5) white = band(ax - 3.15, 0.07, bx) * on;
        }
        for (int e = 0; e < 2; e++) { // both ends: zebra crossings, lines to stop at, arrows. y: to the right of those who arrive
          float s = e == 0 ? I.y : I.z, y = e == 0 ? x : -x, what = e == 0 ? ea : eb, cross = mod(what, 2.0), stop = floor(what / 2.0); if (s > 34.0) continue;
          if (cross > 0.5) white = max(white, band(s - 2.3, 1.5, bs) * band(fract(x) - 0.5, 0.26, bx) * step(ax, reach - 0.4));
          float at = cross > 0.5 ? 4.8 : 1.5, right = step(id < 0.5 ? 2.35 : 0.2, y) * step(y, town && id > 1.5 && id < 2.5 ? 3.3 : reach - 0.4);
          if (stop > 1.5) white = max(white, band(s - at, 0.2, bs) * right);
          else if (stop > 0.5) { float t = abs(fract(y / 0.7) - 0.5) * 0.7; white = max(white, right * step(at - 0.35, s) * step(s, at + 0.3) * past(0.0, 0.31 - (s - at + 0.35) * 0.48 - t, bx)); }
          if (id < 1.5 && stop > 1.5 && long1 > 42.0) for (int k = 0; k < 2; k++) { float d = s - at - (k == 0 ? 4.5 : 17.0); if (abs(d) > 3.0) continue; white = max(white, max(arrow(vec2(y - (id < 0.5 ? 4.05 : 1.75), -d), -1.0, bx), arrow(vec2(y - (id < 0.5 ? 7.4 : 5.05), -d), 1.0, bx))); }
        }
      } else if (kind == 1) { // a junction
        ground *= 1.0 - 0.38 * crack; float r = length(I.xy); if (abs(r - 0.36) < 0.05 && far < 70.0) ground *= 0.55; else if (r < 0.36) ground = vec3(0.14, 0.135, 0.13) * (0.7 + 0.5 * step(0.5, fract(I.x * 9.0)) * step(0.5, fract(I.y * 9.0)));
        ground *= 1.0 - 0.12 * smoothstep(0.42, 0.6, texture2D(spots, q * 0.09).a);
      } else if (kind == 2) { // a curb
        float d = joints(vec2(I.x, 0.0), vec2(blur4.x, 9.0), 0.008); ground = slab * vec3(1.16, 1.15, 1.12) * (1.0 - 0.5 * d) * (I.y < 0.0 ? 0.8 : 1.0);
      } else if (kind == 3) { // the strip beside it: grass, or small stones
        float low = abs(I.z); vec2 b = vec2(I.x / 0.24, I.y / 0.12); b.x += 0.5 * mod(floor(b.y), 2.0); float t = rnd(floor(b)), fade = smoothstep(26.0, 9.0, far);
        vec3 brick = vec3(0.245, 0.215, 0.20) * (0.8 + 0.4 * grain) * mix(1.0, (0.78 + 0.44 * t) * (1.0 - 0.45 * joints(b, blur4.xy / vec2(0.24, 0.12), 0.05)), fade);
        ground = I.w > 0.5 ? mix(grass, slab, smoothstep(0.25, 0.45, low)) : mix(brick, slab * 0.92, smoothstep(0.3, 0.5, low) * step(0.0, I.z));
        if (I.z < -0.3) { vec2 k = fract(q * 6.0) - 0.5; ground = mix(ground, vec3(0.55, 0.37, 0.06) * (1.0 - 0.35 * smoothstep(0.3, 0.2, length(k)) * smoothstep(25.0, 8.0, far)), smoothstep(-0.45, -0.6, I.z)); sealed = 1.0; } // yellow studs before a crossing, to be felt with a cane
        else sealed = 1.0 - I.w * step(low, 0.35);
      } else if (kind == 4) { // pavement
        vec2 g = vec2(I.x / 1.5, I.y / 1.5), b = blur4.xy / 1.5; float t = rnd(floor(g)); ground = slab * (0.88 + 0.2 * t) * (1.0 - 0.42 * joints(g, b, 0.012)) * (1.0 - 0.25 * crack); ground *= 1.0 - 0.35 * smoothstep(0.985, 1.0, rnd(floor(q * 9.0))) * smoothstep(30.0, 12.0, far); // chewing gum
      } else if (kind == 5) { ground = grass; sealed = 0.0;
      } else if (kind == 6) { // squares and paths of stone
        vec2 g = I.xy / 0.8, b = max(blur4.xy, vec2(0.004)) / 0.8; float t = rnd(floor(g)); ground = mix(vec3(0.33, 0.315, 0.29), vec3(0.27, 0.265, 0.26), step(0.8, t)) * (0.78 + 0.42 * grain) * (0.86 + 0.24 * wide.g) * (1.0 - 0.4 * joints(g, b, 0.018));
      } else if (kind == 7 || kind == 8) { // parking lots
        ground = tar * 1.32 * (1.0 - 0.4 * crack); ground *= 1.0 - 0.35 * smoothstep(0.62, 0.75, texture2D(spots, q * 0.13).g);
        if (kind == 8) { white = band((fract(I.x / I.w + 0.5) - 0.5) * I.w, 0.05, blur4.x) * step(abs(I.y), I.z - 0.05); vec2 o = vec2((fract(I.x / I.w) - 0.5) * I.w, abs(I.y) - I.z * 0.62); ground *= 1.0 - 0.45 * smoothstep(0.62, 0.1, length(o * vec2(1.0, 0.7))) * rnd(vec2(floor(I.x / I.w), 3.0)); }
      } else if (kind == 9) { vec2 g = q / 4.0, b = fwidth(q) / 4.0; ground = slab * 0.98 * (1.0 - 0.5 * joints(g, b, 0.006)) * (0.9 + 0.16 * rnd(floor(g))) * (1.0 - 0.3 * crack); ground *= 1.0 - 0.3 * smoothstep(0.6, 0.74, texture2D(spots, q * 0.11).g);
      } else if (kind == 10) { ground = mix(vec3(0.25, 0.235, 0.21), vec3(0.36, 0.34, 0.30), close.b) * (0.6 + 0.5 * grain + 0.25 * fine.r); sealed = 0.3;
      } else if (kind == 11) { // the bed of the railway, with its sleepers
        float d = abs(abs(I.y) - 2.25); ground = mix(vec3(0.13, 0.115, 0.10), vec3(0.29, 0.265, 0.24), close.b * 0.6 + fine.r * 0.4) * (0.65 + 0.6 * grain) * mix(0.72, 1.0, smoothstep(0.5, 1.6, d));
        float tie = band((fract(I.x / 0.62) - 0.5) * 0.62, 0.13, max(blur4.x, 0.01)) * band(d, 1.28, max(blur4.y, 0.01)); ground = mix(ground, vec3(0.25, 0.235, 0.215) * (0.75 + 0.4 * grain), tie * 0.9); ground *= 1.0 - 0.45 * band(d - 0.72, 0.13, 0.08) * (1.0 - tie * 0.5); sealed = 0.3;
      } else if (kind == 12) { // the highway and its ramps
        float ax = abs(I.x), bx = blur4.x, dash = band(fract(I.y / 12.0) - 0.17, 0.16, blur4.y / 12.0); ground *= 1.08 * (1.0 - 0.3 * crack); ground *= 1.0 - 0.75 * band((fract(I.y / 30.0) - 0.5) * 30.0, 0.06, blur4.y);
        if (I.z < 0.5) { ground *= 1.0 - 0.1 * smoothstep(0.5, 0.0, min(abs(ax - 4.1), abs(ax - 7.8))); white = max(max(band(ax - 2.2, 0.08, bx), band(ax - 9.65, 0.08, bx) * (0.35 + 0.65 * step(ax, 10.6))), band(ax - 5.95, 0.07, bx) * dash); }
        else white = band(ax - 3.1, 0.07, bx);
      } else if (kind == 13) { // paint, and the bumps of the suburbs
        if (I.z > 1.5) { ground = tar * 1.15; float t = abs(fract(I.x / 1.3) - 0.5) * 1.3; white = past(0.0, 0.62 * (1.0 - abs(I.y) / I.z) - t, blur4.x) * step(0.35, abs(I.y)); } else white = 1.0;
      } else if (kind == 14) { // between the rails of a level crossing
        vec2 g = vec2(I.x / 1.8, I.y / 0.75); ground = vec3(0.17, 0.168, 0.165) * (0.75 + 0.5 * grain) * (1.0 - 0.6 * joints(g, blur4.xy / vec2(1.8, 0.75), 0.012));
        float d = abs(abs(I.y - 3.85) - 2.25), rail = abs(d - 0.755); ground = mix(ground, vec3(0.025), band(rail, 0.10, blur4.y)); ground = mix(ground, vec3(0.42, 0.40, 0.38), band(d - 0.752, 0.036, blur4.y));
      } else if (kind == 15) { ground = vec3(0.52, 0.44, 0.30) * (0.75 + 0.4 * grain); sealed = 0.0;
      } else if (kind == 16) { ground = mix(vec3(0.33, 0.27, 0.19), vec3(0.42, 0.355, 0.26), close.b) * (0.7 + 0.5 * grain); sealed = 0.3;
      } else if (kind == 17) { ground = slab * 0.92 * (1.0 - 0.25 * smoothstep(0.55, 0.8, texture2D(spots, vec2(I.x * 0.12, I.y * 0.02)).g)); if (I.z > 1.5) ground *= 0.8;
      } else if (kind == 18) { ground = slab * 1.08 * (1.0 - 0.5 * band((fract(I.x / 6.0) - 0.5) * 6.0, 0.015, blur4.x)) * (I.z > 0.5 ? 1.0 : 0.82 + 0.2 * I.y); ground *= 1.0 - 0.3 * smoothstep(0.6, 0.3, I.y) * wide.g * (1.0 - I.z); if (I.z < 0.5) { vec2 k = vec2((fract(I.x / 24.0) - 0.5) * 24.0, I.y - 0.62); if (abs(k.x) < 0.06 && abs(k.y) < 0.07) ground = vec3(0.75, 0.6, 0.2); }
      } else if (kind == 19) { // a court to play ball on
        vec2 p = I.xy - vec2(I.z, I.w) * 0.5; float ex = I.z * 0.5 - 1.0, ey = I.w * 0.5 - 1.0, b = blur4.x; ground = mix(vec3(0.10, 0.19, 0.12), vec3(0.32, 0.12, 0.07), step(abs(p.x), ex) * step(abs(p.y), ey)) * (0.85 + 0.3 * grain);
        vec2 k = vec2(ex - abs(p.x), p.y); white = max(max(band(abs(p.x) - ex, 0.04, b) * step(abs(p.y), ey), band(abs(p.y) - ey, 0.04, b) * step(abs(p.x), ex)), max(band(p.x, 0.04, b) * step(abs(p.y), ey), band(length(p) - 1.8, 0.04, b))); white = max(white, max(band(k.x - 5.8, 0.04, b) * step(abs(k.y), 2.4), band(abs(k.y) - 2.4, 0.04, b) * step(k.x, 5.8) * step(0.0, k.x)));
      }
      float worn = 0.72 + 0.34 * grain - 0.4 * smoothstep(0.5, 0.75, texture2D(spots, q * 0.23).g) * (1.0 - step(40.0, far));
      ground = mix(ground, CHALK * worn, white * 0.92); ground = mix(ground, GOLD * worn, gold * 0.92);
      if (weather > 2.5) ground = mix(ground, vec3(0.62, 0.68, 0.72), 0.28 + 0.2 * grain);
      else if (weather > 1.5) ground = mix(ground, vec3(0.80, 0.83, 0.87) * (0.86 + 0.2 * grain), kind == 17 || kind == 18 ? 0.25 : mix(0.95, kind == 0 || kind == 1 || kind == 12 ? 0.55 + 0.5 * (wide.g - 0.5) : 0.8, sealed));
      else if (weather > 0.5) ground *= mix(0.72, 0.52, sealed);
      diffuseColor.rgb = ground;`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
        if (int(vKind + 0.5) != 12 && int(vKind + 0.5) != 18) directLight.color *= 1.0 - texture2D(shade, (vPlace.xz - vec2(${SHADE.x.toFixed(1)}, ${(-SHADE.y).toFixed(1)})) / ${SHADE.size.toFixed(1)} + 0.5).r * smoothstep(24.0, 40.0, length(vViewPosition));`));
  };
  m.customProgramCacheKey = () => 'city ground'; return m;
}

/** Where a box of a building goes: its middle, its foot and its turn, then half its size and where it starts and ends, then its colour and its look, then a number of its own and whether there are shops. */
const PLACED = `attribute vec4 at, size, coat, more; vec3 stood(vec3 p) { float c = cos(at.w), s = sin(at.w); vec2 b = p.xy * size.xy; return vec3(at.x + c * b.x - s * b.y, at.y + s * b.x + c * b.y, at.z + (p.z > 0.5 ? size.w : size.z > 0.01 ? size.z : -1.6)); }`;
export function wallPaint(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = s => {
    s.uniforms.spots = { value: noise() }; s.uniforms.weather = weather;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${PLACED} varying vec4 vWall; varying vec3 vPlace, vOut; flat varying vec4 vCoat, vMore; flat varying float vTop;`)
      .replace('#include <beginnormal_vertex>', 'float yc = cos(at.w), ys = sin(at.w); vec3 objectNormal = vec3(yc * normal.x - ys * normal.y, ys * normal.x + yc * normal.y, normal.z);')
      .replace('#include <begin_vertex>', `vec3 transformed = stood(position); vCoat = coat; vMore = more; vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz; vOut = (modelMatrix * vec4(objectNormal, 0.0)).xyz;
      float foot = size.z > 0.01 ? size.z : -1.6; vTop = normal.z; if (normal.z != 0.0) vWall = vec4((position.xy + 1.0) * size.xy, 2.0 * size.xy);
      else if (abs(normal.x) > 0.5) vWall = vec4((position.y * normal.x + 1.0) * size.y, position.z > 0.5 ? size.w : foot, 2.0 * size.y, size.w); else vWall = vec4((1.0 - position.x * normal.y) * size.x, position.z > 0.5 ? size.w : foot, 2.0 * size.x, size.w);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${HELP} varying vec4 vWall; varying vec3 vPlace, vOut; flat varying vec4 vCoat, vMore; flat varying float vTop;
      vec2 blurs;
      /** Windows in rows: how much of this point is glass, how much is frame, and which window it is. fill: how much of a wall they take on the whole. */
      struct Panes { float glass, frame; vec2 id; vec2 at; };
      Panes panes(vec2 p, float wide, float bay, float high, vec2 pane, float sill) {
        float n = max(1.0, floor(wide / bay)), b = wide / n, f = floor(p.x / b); vec2 at = vec2(p.x - (f + 0.5) * b, mod(p.y, high) - sill - pane.y * 0.5), h = pane * 0.5; Panes w; w.id = vec2(f, floor(p.y / high)); w.at = at / h;
        float full = pane.x * pane.y / b / high, coarse = smoothstep(0.25, 0.8, max(blurs.x / b * 1.6, blurs.y / high * 1.6));
        w.glass = mix(band(at.x, h.x, blurs.x) * band(at.y, h.y, blurs.y), full, coarse); w.frame = mix(band(at.x, h.x + 0.09, blurs.x) * band(at.y, h.y + 0.09, blurs.y) - w.glass, 0.0, coarse); if (p.y < 0.0) w.glass = w.frame = 0.0; return w;
      }`)
      .replace('#include <map_fragment>', `
      vec2 p = vWall.xy; blurs = max(fwidth(p), vec2(0.004)); float W = vWall.z, H = vWall.w, seed = vMore.x, far = length(vViewPosition); int look = int(vCoat.w + 0.5); bool shop = vMore.y > 0.5;
      vec2 on = vTop != 0.0 ? vPlace.xz : vec2(p.x + 37.0 * seed, vPlace.y); vec4 close = texture2D(spots, on * 0.31), wide = texture2D(spots, on * 0.023); float grain = close.r, glass = 0.0, near = smoothstep(60.0, 20.0, far);
      vec3 coat = vCoat.rgb * (0.88 + 0.2 * grain) * (0.86 + 0.28 * wide.g), wall = coat, frame = vec3(0.62, 0.61, 0.58), room = vec3(0.045, 0.05, 0.055); Panes w; w.glass = w.frame = 0.0; w.id = vec2(0.0); w.at = vec2(0.0);
      if (vTop > 0.5) { // seen from above
        vec2 e = min(p, vWall.zw - p); float edge = min(e.x, e.y);
        wall = look == 4 || look == 9 ? vec3(0.42, 0.43, 0.43) * (0.85 + 0.2 * grain) * (1.0 - 0.2 * band((fract(p.x / 0.9) - 0.5) * 0.9, 0.05, blurs.x)) : look == 5 ? vec3(0.27, 0.265, 0.255) * (0.8 + 0.4 * grain) : look == 10 || look == 11 ? coat : vec3(0.22, 0.215, 0.205) * (0.7 + 0.6 * grain) * (0.8 + 0.4 * wide.g);
        if (look == 5) wall = mix(wall, vec3(0.6), band((fract(p.x / 2.6) - 0.5) * 2.6, 0.05, blurs.x) * step(mod(p.y, 16.4), 5.0)); if (look < 7 || look == 12 || look == 9) wall = mix(wall, coat * 1.05, past(0.0, 0.34 - edge, max(blurs.x, blurs.y)));
      } else if (vTop < -0.5) wall = coat * 0.75;
      else if (look == 0) { // curtain walls of glass
        w = panes(p, W, 1.6, 3.6, vec2(1.5, 2.5), 0.75); wall = mix(coat * 0.42, coat * 0.8, step(0.5, seed)); glass = w.glass; room = vCoat.rgb * 0.16; frame = vec3(0.33);
      } else if (look == 1) { // bands of windows
        w = panes(p, W, 1.45, 3.4, vec2(1.36, 1.75), 0.95); glass = w.glass; frame = vec3(0.2); wall *= 1.0 - 0.18 * band(mod(p.y, 3.4) - 0.05, 0.05, blurs.y);
      } else if (look == 2 || look == 3 || look == 12) { // houses of brick, plaster and stone
        float base = 4.2; vec2 r = vec2(p.x, p.y - base);
        if (look == 2) { vec2 b = vec2(p.x / 0.25, p.y / 0.083); b.x += 0.5 * mod(floor(b.y), 2.0); wall *= mix(1.0, (0.8 + 0.36 * rnd(floor(b))) * (1.0 - 0.0 * b.x), near); wall = mix(wall, vec3(0.42, 0.40, 0.36), 0.5 * near * joints(b, blurs / vec2(0.25, 0.083), 0.06)); }
        if (look == 12) { vec2 b = vec2(p.x / 1.1, p.y / 0.55); b.x += 0.5 * mod(floor(b.y), 2.0); wall *= (0.9 + 0.2 * rnd(floor(b))) * (1.0 - 0.35 * joints(b, blurs / vec2(1.1, 0.55), 0.012)); }
        if (p.y > base && p.y < H - 1.0) { w = panes(r, W, mix(2.4, 3.6, fract(seed * 7.0)), 3.2, vec2(1.15 + 0.5 * fract(seed * 13.0), 1.65), 0.85); glass = w.glass; float sill = band(w.at.x, 1.22, 0.05) * band(w.at.y + 1.1, 0.09, 0.05); wall = mix(wall, frame * 0.95, max(sill, 0.0) * (1.0 - smoothstep(0.2, 0.5, blurs.y))); wall *= 1.0 - 0.3 * band(w.at.x, 1.1, 0.1) * step(1.04, w.at.y) * step(w.at.y, 1.2) * (1.0 - smoothstep(0.1, 0.3, blurs.y)); }
        wall = mix(wall, vCoat.rgb * 1.15 + 0.04, band(p.y - base + 0.12, 0.13, blurs.y)); wall = mix(wall, vCoat.rgb * 1.12 + 0.05, past(H - 0.75, p.y, blurs.y)); wall *= 1.0 - 0.4 * band(p.y - H + 0.8, 0.06, blurs.y);
        if (!shop && p.y < base) { w = panes(vec2(p.x, p.y), W, 3.3, 4.2, vec2(1.3, 1.9), 1.1); glass = w.glass; }
      } else if (look == 4) { // halls of sheet metal
        wall *= 1.0 - 0.28 * band((fract(p.x / 0.4) - 0.5) * 0.4, 0.09, blurs.x) * (1.0 - smoothstep(0.15, 0.35, blurs.x)); wall = mix(wall, vec3(0.3, 0.295, 0.28) * (0.8 + 0.3 * grain), past(0.0, 0.7 - p.y, blurs.y)); w = panes(vec2(p.x, p.y - H + 2.6), W, 4.0, 9.0, vec2(3.2, 0.9), 0.4); if (p.y > H - 2.6) glass = w.glass;
        float n = max(1.0, floor(W / 13.0)), b = W / n; vec2 d = vec2(p.x - (floor(p.x / b) + 0.5) * b, p.y); if (rnd(vec2(floor(p.x / b), seed * 91.0)) > 0.35 && abs(d.x) < 2.1 && d.y < 4.3) { wall = vec3(0.45, 0.46, 0.47) * (1.0 - 0.3 * band((fract(d.y / 0.5) - 0.5) * 0.5, 0.03, blurs.y)) * (abs(d.x) > 1.95 || d.y > 4.15 ? 0.45 : 1.0); if (d.y < 0.5) wall = mix(vec3(0.05), vec3(0.62, 0.45, 0.05), step(0.5, fract((d.x + d.y) * 1.2))); glass = 0.0; }
      } else if (look == 5) { // a multi-storey car park
        float f = mod(p.y, 3.1), open = band(f - 2.05, 0.75, blurs.y) * step(p.y, H - 1.2) * step(0.0, p.y); float post = band((fract(p.x / 5.2) - 0.5) * 5.2, 0.28, blurs.x); wall = mix(wall, vec3(0.022, 0.023, 0.026) * (1.0 + 2.0 * step(0.86, rnd(floor(vec2(p.x / 2.6, p.y / 3.1))))), open * (1.0 - post)); if (p.y < 2.8 && abs(p.x - W * 0.5) < 3.4) wall = p.y > 2.35 ? vec3(0.55, 0.42, 0.05) : vec3(0.018);
      } else if (look == 7 || look == 8) { // houses in the suburbs
        if (look == 8) wall *= 1.0 - 0.24 * band((fract(p.y / 0.19) - 0.5) * 0.19, 0.016, blurs.y) * (1.0 - smoothstep(0.05, 0.12, blurs.y)); wall = mix(wall, vec3(0.27, 0.26, 0.245) * (0.8 + 0.3 * grain), past(0.0, 0.45 - p.y, blurs.y));
        if (H > 2.9 && p.y > 0.4 && p.y < H - 0.25) { w = panes(vec2(p.x, p.y - 0.35), W, 3.1, 2.8, vec2(1.35, 1.25), 0.95); if (rnd(w.id + seed) < 0.24) w.glass = w.frame = 0.0; glass = w.glass; frame = vec3(0.78, 0.77, 0.74); float cross = max(band(w.at.x, 0.035, blurs.x), band(w.at.y - 0.25, 0.035, blurs.y)) * near; glass *= 1.0 - cross; w.frame = max(w.frame, w.glass * cross); if (look == 8 && w.glass + w.frame < 0.1 && abs(w.at.x) < 1.75 && abs(w.at.y) < 1.02 && rnd(w.id + seed) >= 0.24) wall = mix(vec3(0.05, 0.09, 0.11), vec3(0.12, 0.05, 0.04), step(0.5, seed)) * (0.8 + 0.3 * grain); }
      } else if (look == 9) { // a store
        wall *= 1.0 - 0.1 * band((fract(p.x / 1.2) - 0.5) * 1.2, 0.02, blurs.x); if (H < 6.0 || W < 26.0) { w = panes(vec2(p.x, p.y), W, 2.4, 9.0, vec2(2.25, 2.5), 0.3); glass = w.glass; frame = vec3(0.12); } else wall = mix(wall, vec3(0.3, 0.29, 0.28), past(0.0, 1.1 - p.y, blurs.y));
      } else if (look == 10) { // containers
        wall *= 1.0 - 0.38 * smoothstep(0.1, 0.3, abs(fract(p.x / 0.28) - 0.5)) * (1.0 - smoothstep(0.1, 0.25, blurs.x)); vec2 e = min(p - vec2(0.0, H - 2.58), vec2(W, H) - p); wall *= 1.0 - 0.35 * past(0.0, 0.12 - min(e.x, e.y), blurs.x); if (W < 3.0) wall *= 1.0 - 0.5 * band(abs(p.x - 1.22) - 0.42, 0.03, blurs.x);
      } else if (look == 11) wall *= 1.0 - 0.35 * band((fract(p.y / 0.18) - 0.5) * 0.18, 0.04, blurs.y) * (1.0 - smoothstep(0.06, 0.14, blurs.y));
      if (shop && vTop == 0.0 && p.y < 4.2) { // shops: large windows, a door, and a board above
        float n = max(1.0, floor(W / 6.5)), b = W / n, k = floor(p.x / b); vec2 d = vec2(p.x - (k + 0.5) * b, p.y); float t = rnd(vec2(k, seed * 57.0)), u = rnd(vec2(k, seed * 31.0)); vec3 sign_ = t < 0.2 ? vec3(0.42, 0.05, 0.04) : t < 0.4 ? vec3(0.04, 0.15, 0.32) : t < 0.55 ? vec3(0.05, 0.22, 0.09) : t < 0.7 ? vec3(0.5, 0.30, 0.03) : t < 0.85 ? vec3(0.07) : vec3(0.34, 0.10, 0.24);
        float open = band(d.x, b * 0.5 - 0.3, blurs.x) * band(d.y - 1.65, 1.35, blurs.y), door = band(d.x - b * 0.5 + 1.2, 0.55, blurs.x); wall = mix(vCoat.rgb * 0.55 + 0.06, wall, step(3.95, p.y)); wall = mix(wall, sign_ * (0.9 + 0.2 * grain), band(d.x, b * 0.5 - 0.25, blurs.x) * band(d.y - 3.5, 0.36, blurs.y));
        float letters = band(d.y - 3.5, 0.15, blurs.y) * band(d.x, b * (0.14 + 0.16 * u), blurs.x) * step(0.35, rnd(vec2(floor(d.x * 5.0), k + seed))) * step(blurs.x, 0.12); wall = mix(wall, vec3(0.8, 0.78, 0.72), letters); float bars = max(band(fract(d.x / 1.6) * 1.6 - 0.8, 0.03, blurs.x), door * band(abs(d.x - b * 0.5 + 1.2) - 0.52, 0.04, blurs.x)); glass = open * (1.0 - bars); wall = mix(wall, vec3(0.1), open * bars); // Behind it shelves with goods, a lit ceiling and a darker floor. They move against the frame as one passes.
        vec3 look_ = normalize(vPlace - cameraPosition); vec3 n_ = normalize(vOut); float into = max(0.25, -dot(look_, n_)); vec2 back = vec2(d.x + dot(look_, vec3(-n_.z, 0.0, n_.x)) / into * 1.6, d.y + look_.y / into * 1.6); vec2 item = vec2(floor(back.x * 3.2), floor(back.y / 0.52)); float goods = rnd(item + k * 7.0 + seed), top = fract(back.y / 0.52);
        room = vec3(0.17, 0.155, 0.13) * (0.75 + 0.35 * u); vec3 ware = mix(sign_ * 1.2 + 0.05, vec3(0.42, 0.38, 0.30), goods); if (back.y < 2.2 && back.y > 0.3 && fract(back.x / 3.1 + t) < 0.72) room = top < 0.09 ? vec3(0.22, 0.2, 0.17) : top < 0.35 + 0.5 * goods && fract(back.x * 3.2) > 0.12 ? ware * 0.55 : vec3(0.075, 0.068, 0.06); if (back.y > 3.0) room = vec3(0.5, 0.48, 0.42) * step(0.35, fract(back.x * 0.6)) + 0.1; if (back.y < 0.25) room = vec3(0.09, 0.08, 0.07); w.id = vec2(k, -1.0);
        if (u > 0.55) { float a = band(d.x, b * 0.5 - 0.3, blurs.x) * band(d.y - 2.75, 0.28, blurs.y); vec3 awning = mix(sign_ * 1.3 + 0.03, vec3(0.75, 0.73, 0.68), step(0.5, fract(d.x / 0.7))); wall = mix(wall, awning, a); glass *= 1.0 - a; }
      }
      wall = mix(wall, frame * (0.85 + 0.2 * grain), clamp(w.frame, 0.0, 1.0)); if (vTop == 0.0 && H > 14.0) wall *= mix(0.74, 1.0, smoothstep(0.0, 26.0, p.y)); wall *= 1.0 - 0.22 * smoothstep(0.55, 0.8, texture2D(spots, vec2(on.x * 0.11, on.y * 0.012)).g) * step(vTop, 0.5); // rain has run down
      if (weather > 1.5 && vTop > 0.5) wall = vec3(0.80, 0.83, 0.87) * (0.86 + 0.2 * grain); else if (weather > 0.5 && weather < 1.5) wall *= vTop > 0.5 ? 0.6 : 0.85;
      // The glass shows the room behind it and mirrors the sky and the houses across the street.
      vec3 eye = normalize(vPlace - cameraPosition), mirror = reflect(eye, normalize(vOut)); float face = 1.0 - abs(dot(eye, normalize(vOut))), other = 0.1 + 0.32 * rnd(vec2(floor(mirror.x * 9.0), floor(mirror.z * 9.0))) * step(8.0, H); vec3 sky = mix(vec3(0.16, 0.165, 0.16), mix(vec3(0.62, 0.72, 0.78), vec3(0.20, 0.36, 0.62), clamp(mirror.y * 1.6, 0.0, 1.0)), smoothstep(other - 0.05, other + 0.05, mirror.y + 0.08));
      float t = rnd(w.id + seed * 17.0); vec3 behind = shop && p.y < 4.2 ? room : mix(room, vec3(0.34, 0.32, 0.28), step(0.72, t) * step(w.at.y, 1.0) * step(1.0 - 2.0 * fract(t * 9.0), w.at.y)); vec3 pane = mix(behind, sky, (look == 0 ? 0.42 : 0.16) + 0.6 * pow(face, 3.0));
      diffuseColor.rgb = mix(wall, vec3(0.0), clamp(glass, 0.0, 1.0)); vec3 shine = pane * clamp(glass, 0.0, 1.0);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine * 0.78;');
  };
  m.customProgramCacheKey = () => 'city walls'; return m;
}
/** The same shape for the shadows. */
export function wallShadow(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PLACED}`).replace('#include <begin_vertex>', 'vec3 transformed = stood(position);'); }; m.customProgramCacheKey = () => 'city wall shadows'; return m;
}
/** Roofs with tiles: `at`, `size` and `coat` as for the walls, on a shape one unit long each way whose ridge runs along x. */
export function roofPaint(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.spots = { value: noise() }; s.uniforms.weather = weather;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at, size, coat; varying vec3 vCoat, vPlace; varying vec2 vTile; flat varying float vEnd;')
      .replace('#include <beginnormal_vertex>', 'float yc = cos(at.w), ys = sin(at.w), end = abs(normal.x) > 0.5 ? 1.0 : 0.0, lean = length(vec2(size.y, size.z)); vec3 tilt = end > 0.5 ? normal : vec3(0.0, sign(normal.y) * size.z / lean, size.y / lean); vec3 objectNormal = vec3(yc * tilt.x - ys * tilt.y, ys * tilt.x + yc * tilt.y, tilt.z);')
      .replace('#include <begin_vertex>', 'vec3 b = position * size.xyz; vec3 transformed = vec3(at.x + yc * b.x - ys * b.y, at.y + ys * b.x + yc * b.y, at.z + b.z); vCoat = coat.rgb; vEnd = end; vTile = vec2(b.x, (1.0 - position.z) * lean); vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HELP} varying vec3 vCoat, vPlace; varying vec2 vTile; flat varying float vEnd;`)
      .replace('#include <map_fragment>', `vec4 close = texture2D(spots, vPlace.xz * 0.31), wide = texture2D(spots, vPlace.xz * 0.05); vec2 b = vec2(vTile.x / 0.32, vTile.y / 0.28), blur = max(fwidth(vTile), vec2(0.004)) / vec2(0.32, 0.28); b.x += 0.5 * mod(floor(b.y), 2.0); float fade = 1.0 - smoothstep(0.35, 0.9, blur.y);
        vec3 c = vCoat * (0.75 + 0.35 * close.r) * (0.85 + 0.3 * wide.g) * mix(1.0, (0.82 + 0.3 * rnd(floor(b))) * (0.72 + 0.42 * fract(b.y)), fade); if (vEnd > 0.5) c = vec3(0.60, 0.575, 0.52) * (0.85 + 0.2 * close.r) * (1.0 - 0.2 * band((fract(vPlace.y / 0.19) - 0.5) * 0.19, 0.016, max(fwidth(vPlace.y), 0.004)));
        if (weather > 1.5 && vEnd < 0.5) c = vec3(0.80, 0.83, 0.87); else if (weather > 0.5 && weather < 1.5) c *= 0.7; diffuseColor.rgb = c;`);
  };
  m.customProgramCacheKey = () => 'city roofs'; return m;
}
export function roofShadow(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at, size;').replace('#include <begin_vertex>', 'float yc = cos(at.w), ys = sin(at.w); vec3 b = position * size.xyz; vec3 transformed = vec3(at.x + yc * b.x - ys * b.y, at.y + ys * b.x + yc * b.y, at.z + b.z);'); }; m.customProgramCacheKey = () => 'city roof shadows'; return m;
}
