// The inner loops of web/src/skin.ts: places every point of the visible body, finds tears, and shades. Runs in the page, for every picture.
// Vectors of four are plain C++ here: built once with and once without the processor's vector instructions, see physics/build.sh.
typedef float f4 __attribute__((vector_size(16)));
typedef unsigned u32;
typedef unsigned short u16;
#define API extern "C" __attribute__((visibility("default")))
static inline float root(float v) { return __builtin_sqrtf(v); }
static inline f4 all(float v) { return f4{v, v, v, v}; }
static inline float dot(f4 a, f4 b) { f4 m = a * b; return m[0] + m[1] + m[2]; }
static inline f4 load(const float* p) { return f4{p[0], p[1], p[2], 0}; }

constexpr int FOLLOW = 6;  // the same as in skin.ts
constexpr float SPLIT = 0.22f, FOLD_FROM = 0.1f;

// Per node, `moves` holds where x, y and z point now and where the origin went; the last of the 16 numbers is its strain.
API void place(int count, const float* rest, const u16* node, const float* weight, const f4* moves, const float* hold,
               const float* wrinkle, float maxFold, float* pos, float* crush, unsigned char* split) {
  for (int v = 0; v < count; v++, rest += 3, node += FOLLOW, weight += FOLLOW, wrinkle += 3, pos += 3) {
    f4 X{}, Y{}, Z{}, O{};
    float sum = 0;
    for (int k = 0; k < FOLLOW; k++) {
      const f4* m = moves + node[k] * 4;
      const float w = weight[k] * hold[node[k]];
      const f4 W = all(w);
      X += W * m[0]; Y += W * m[1]; Z += W * m[2]; O += W * m[3];
      sum += w;
    }
    const f4 a = all(rest[0]), b = all(rest[1]), c = all(rest[2]);
    f4 at = (X * a + Y * b + Z * c + O) / all(sum);
    split[v] = 0;
    if (sum < 0.999f) {  // beside broken structure: do its nodes still agree where this point is?
      float spread = 0;
      for (int k = 0; k < FOLLOW; k++) {
        const f4* m = moves + node[k] * 4;
        const f4 d = m[0] * a + m[1] * b + m[2] * c + m[3] - at;
        spread += weight[k] * hold[node[k]] * dot(d, d);
      }
      split[v] = spread / sum > SPLIT * SPLIT;
      if (spread / sum > 16 * SPLIT * SPLIT) {  // torn clean apart: the point goes with the piece that holds it best, so that pieces keep their edges
        int best = 0; for (int k = 1; k < FOLLOW; k++) if (weight[k] * hold[node[k]] > weight[best] * hold[node[best]]) best = k;
        if (hold[node[best]] > 0.1f) {
          const f4* m = moves + node[best] * 4; const f4 home = m[0] * a + m[1] * b + m[2] * c + m[3];
          f4 together{}; float held = 0;
          for (int k = 0; k < FOLLOW; k++) {
            const f4* q = moves + node[k] * 4; const f4 p = q[0] * a + q[1] * b + q[2] * c + q[3], d = p - home; const float w = weight[k] * hold[node[k]];
            if (dot(d, d) < 4 * SPLIT * SPLIT) { together += all(w) * p; held += w; }
          }
          at = together / all(held); split[v] = 0;
        }
      }
    }
    crush[v] = maxFold <= 0 || at[3] < 0 ? 0 : at[3] > 0.7f ? 0.7f : at[3];
    float fold = at[3] - FOLD_FROM;  // light dents stay smooth
    fold = fold < 0 ? 0 : fold > 0.6f ? 0.6f : fold;
    if (fold > maxFold) fold = maxFold;
    at += all(fold) * load(wrinkle);  // crumple detail finer than the structure can carry
    pos[0] = at[0]; pos[1] = at[1]; pos[2] = at[2] < 0.01f ? 0.01f : at[2];
  }
}

// Fills `idx` with the triangles to draw. Torn ones shrink to nothing. Returns how many.
API int tears(int count, const float* pos, const u32* all, const float* tearAt, const unsigned char* split, u32* idx) {
  int hidden = 0;
  for (int t = 0; t < count; t += 3) {
    const u32 i = all[t], j = all[t + 1], k = all[t + 2];
    const f4 a = load(pos + i * 3), b = load(pos + j * 3), c = load(pos + k * 3), u = b - a, v = c - a, w = c - b;
    const bool torn = split[i] || split[j] || split[k] || dot(u, u) > tearAt[t] || dot(w, w) > tearAt[t + 1] || dot(v, v) > tearAt[t + 2];
    hidden += torn;
    idx[t] = i; idx[t + 1] = torn ? i : j; idx[t + 2] = torn ? i : k;
  }
  return hidden;
}

// `sums` is work space: four numbers per point.
API void normals(int points, int count, const float* pos, const u32* idx, const u32* twin, f4* sums, float* normal) {
  for (int v = 0; v < points; v++) sums[v] = f4{};
  for (int t = 0; t < count; t += 3) {
    if (idx[t] == idx[t + 1]) continue;
    const u32 i = twin[idx[t]], j = twin[idx[t + 1]], k = twin[idx[t + 2]];
    const f4 a = load(pos + i * 3), u = load(pos + j * 3) - a, v = load(pos + k * 3) - a;
    const f4 n = __builtin_shufflevector(u, u, 1, 2, 0, 3) * __builtin_shufflevector(v, v, 2, 0, 1, 3)
               - __builtin_shufflevector(u, u, 2, 0, 1, 3) * __builtin_shufflevector(v, v, 1, 2, 0, 3);
    sums[i] += n; sums[j] += n; sums[k] += n;
  }
  for (int v = 0; v < points; v++, normal += 3) {
    const f4 n = sums[twin[v]];
    const float l = root(dot(n, n)), k = l > 0 ? 1 / l : 1;
    normal[0] = n[0] * k; normal[1] = n[1] * k; normal[2] = n[2] * k;
  }
}

// How much a window's edges are stretched or squeezed, on average.
API float stretch(int count, const float* pos, const u32* all, const float* restEdge) {
  float sum = 0;
  for (int t = 0; t < count; t++) {
    const f4 d = load(pos + all[t] * 3) - load(pos + all[t % 3 == 2 ? t - 2 : t + 1] * 3);
    const float e = root(dot(d, d)) - restEdge[t];
    sum += (e < 0 ? -e : e) / (restEdge[t] + 0.01f);
  }
  return sum / count;
}
