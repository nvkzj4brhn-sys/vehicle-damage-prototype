// C interface used by the browser and the tests. One world at a time.
#include <emscripten/emscripten.h>
#include <memory>
#include "world.h"

static std::unique_ptr<World> w;
static std::vector<float> outPos, outStrain;
static double stats[14];

#define API extern "C" EMSCRIPTEN_KEEPALIVE
API void sim_create() { w = std::make_unique<World>(); }
API int sim_node(double x, double y, double z, double mass, double radius) { return w->addNode({x, y, z}, mass, radius); }
API int sim_beam(int a, int b, double k, double c, double fy, double stretch) { return w->addBeam(a, b, k, c, fy, stretch); }
API void sim_box(double x, double y, double hx, double hy, double h, double yaw) { w->addBox(x, y, hx, hy, h, yaw); }
API void sim_pole(double x, double y, double r) { w->addPole(x, y, r); }
API void sim_start(double vx, double vy) { w->start({vx, vy, 0}); }
API void sim_step(double dt, int n) { while (n-- > 0) w->step(dt); }
API double sim_max_frequency() { return w->maxFrequency(); }

// xyz per node, float32
API float* sim_positions() {
  outPos.resize(w->pos.size() * 3);
  for (size_t i = 0; i < w->pos.size(); i++) {
    outPos[i * 3] = float(w->pos[i].x); outPos[i * 3 + 1] = float(w->pos[i].y); outPos[i * 3 + 2] = float(w->pos[i].z);
  }
  return outPos.data();
}
// permanent strain per beam, or -1 if broken
API float* sim_strain() {
  outStrain.resize(w->beams.size());
  for (size_t i = 0; i < w->beams.size(); i++) outStrain[i] = w->beams[i].alive ? float(w->beams[i].strain) : -1;
  return outStrain.data();
}
// order must match STATS in web/src/sim.ts
API double* sim_stats() {
  Energy e = w->energy();
  double m = 0, px = 0, py = 0;
  for (size_t i = 0; i < w->nodes.size(); i++) { m += w->nodes[i].mass; px += w->nodes[i].mass * w->vel[i].x; py += w->nodes[i].mass * w->vel[i].y; }
  double s[14] = {w->time, w->impactTime, w->peakG, double(w->brokenBeams), px / m, py / m, e.start, e.kinetic,
                  e.elastic + e.contact + e.gravity, e.plastic, e.damping, e.fracture, e.friction, e.error()};
  for (int i = 0; i < 14; i++) stats[i] = s[i];
  return stats;
}
