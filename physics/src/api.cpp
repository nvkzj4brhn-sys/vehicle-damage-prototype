// C interface used by the browser and the tests. One world at a time.
#include <emscripten/emscripten.h>
#include <memory>
#include "world.h"

static std::unique_ptr<World> w;
static std::vector<float> outPos, outStrain;
static std::vector<int> engineNodes, outParts;
static double stats[32];

#define API extern "C" EMSCRIPTEN_KEEPALIVE
API void sim_create() { w = std::make_unique<World>(); engineNodes.clear(); }
API int sim_node(double x, double y, double z, double mass, double radius) { return w->addNode({x, y, z}, mass, radius); }
API int sim_beam(int a, int b, double k, double c, double fy, double stretch) { return w->addBeam(a, b, k, c, fy, stretch); }
API void sim_box(double x, double y, double hx, double hy, double h, double yaw) { w->addBox(x, y, hx, hy, h, yaw); }
API int sim_strut(int a, int b, double k, double c, double preload, double travel, double stretch) {
  w->addStrut(a, b, k, c, preload, travel, stretch);
  return int(w->beams.size()) - 1;
}
API void sim_ramp(double x, double y, double len, double hw, double h, double yaw) { w->addRamp(x, y, len, hw, h, yaw); }
API void sim_wheel(int right, int left, int top, int bottom, int mountA, int mountB, double radius, double inertia,
                   double brake, int driven, int handbrake, int steerRod, double steerSign) {
  Wheel x{};
  x.right = right; x.left = left; x.top = top; x.bottom = bottom; x.mountA = mountA; x.mountB = mountB;
  x.radius = radius; x.inertia = inertia; x.brakeTorque = brake; x.driven = driven; x.handbrake = handbrake;
  x.steerRod = steerRod; x.steered = steerRod >= 0; x.steerSign = steerSign;
  w->addWheel(x);
}
API void sim_wheel_link(int wheel, int beam) { w->wheels[wheel].links.push_back(beam); }
API void sim_part(int node, int part) { w->setPart(node, part); }
API void sim_wear(int beam, double limit) { w->beams[beam].wear = limit; }
API void sim_joint(int beam, int joint) { w->beams[beam].joint = joint; }
API void sim_frame(int front, int back) { w->frameFront = front; w->frameBack = back; }
API void sim_engine_node(int node) { engineNodes.push_back(node); w->setEngine(engineNodes); }
API void sim_coast() { w->coasting = true; }
API void sim_controls(double gas, double brake, double steer, double hand) { w->controls = {gas, brake, steer, hand}; }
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
// one state per part: 0 fixed, 1 loose, 2 off
API int* sim_parts() {
  outParts.clear();
  for (const Part& p : w->parts) outParts.push_back(int(p.state));
  return outParts.data();
}
// order must match STATS in web/src/sim.ts
API double* sim_stats() {
  Energy e = w->energy();
  double m = 0, px = 0, py = 0;
  for (size_t i = 0; i < w->nodes.size(); i++) { m += w->nodes[i].mass; px += w->nodes[i].mass * w->vel[i].x; py += w->nodes[i].mass * w->vel[i].y; }
  double s[] = {w->time, w->impactTime, w->peakG, double(w->brokenBeams), px / m, py / m, e.start + e.work, e.kinetic,
                e.elastic + e.contact + e.gravity, e.plastic, e.damping + e.tires + e.brakes + e.drag, e.fracture, e.friction,
                e.error(), w->forwardSpeed, w->drive.rpm, double(w->drive.gear), w->drive.health};
  int n = 0;
  for (double v : s) stats[n++] = v;
  for (const Wheel& x : w->wheels) stats[n++] = x.angle;
  return stats;
}
