#include "world.h"
#include <algorithm>

namespace {
constexpr double kGravity = 9.81;
constexpr double kGroundStiffness = 2e5, kGroundDamping = 600, kGroundFriction = 0.5;
constexpr double kSolidStiffness = 2e6, kPoleStiffness = 3e5, kObstacleFriction = 0.4;
constexpr double kHardening = 0.8;        // yield force gain at 100% permanent strain
constexpr double kDensifyAt = 0.3;        // fraction of original length where a beam is fully crushed
constexpr double kDensifyStiffness = 1.5e6;
constexpr double kBumpStop = 2.5e5;       // stiffness of the suspension's end stops
constexpr double kFilterHz = 60;          // low-pass for the deceleration reading
}  // namespace

int World::addNode(Vec3 p, double mass, double radius) {
  pos.push_back(p); pos0.push_back(p); vel.push_back({}); force.push_back({});
  nodes.push_back({mass, radius});
  valence_.push_back(0);
  totalMass_ += mass;
  return int(nodes.size()) - 1;
}

int World::addBeam(int a, int b, double k, double c, double yieldForce, double maxStretch) {
  Vec3 d = pos[b] - pos[a];
  double len = std::sqrt(dot(d, d));
  Beam beam{a, b, len, len, k, c, yieldForce, maxStretch};
  beams.push_back(beam);
  valence_[a]++; valence_[b]++;
  return int(beams.size()) - 1;
}

void World::addStrut(int a, int b, double k, double c, double preload, double travel, double maxStretch) {
  Beam& s = beams[addBeam(a, b, k, c, 1e9, maxStretch)];
  s.restLength += preload / k;
  s.travel = travel;
}

void World::addBox(double x, double y, double hx, double hy, double height, double yaw) {
  Vec3 u{std::cos(yaw), std::sin(yaw), 0}, v{-u.y, u.x, 0}, c{x, y, 0};
  solids.push_back({{{u, dot(u, c) + hx}, {u * -1, -dot(u, c) + hx}, {v, dot(v, c) + hy}, {v * -1, -dot(v, c) + hy},
                     {{0, 0, 1}, height}}, false});
}

// Wedge rising along `yaw` from ground level at (x, y) to `height`, then a sheer drop.
void World::addRamp(double x, double y, double len, double hw, double height, double yaw) {
  Vec3 u{std::cos(yaw), std::sin(yaw), 0}, v{-u.y, u.x, 0}, c{x, y, 0};
  Vec3 slope = unit({-u.x * height, -u.y * height, len});
  solids.push_back({{{slope, dot(slope, c)}, {u, dot(u, c) + len}, {v, dot(v, c) + hw}, {v * -1, -dot(v, c) + hw}}, true});
}
void World::addPole(double x, double y, double radius) { poles.push_back({x, y, radius}); }

void World::start(Vec3 v) {
  for (Vec3& u : vel) u = v;
  Vec3 ahead = unit(pos[frameFront] - pos[frameBack]);
  for (Wheel& w : wheels) w.spin = dot(v, ahead) / w.radius;
  e_ = {};
  Energy now = energy();
  e_.start = now.kinetic + now.elastic;
}

void World::beamForces(double dt) {
  for (Beam& b : beams) {
    if (!b.alive) continue;
    Vec3 d = pos[b.b] - pos[b.a];
    double len = std::sqrt(dot(d, d)), inv = 1 / len;
    double f = b.stiffness * (len - b.restLength - b.actuation);
    double fy = b.yieldForce * (1 + kHardening * std::min(b.strain, 1.0));
    if (std::fabs(f) > fy) {  // permanent deformation: move the rest length until force == yield
      double sign = f > 0 ? 1 : -1, slip = (std::fabs(f) - fy) / b.stiffness;
      b.restLength += sign * slip;
      b.strain += slip / b.originalLength;
      f = sign * fy;
      e_.plastic += fy * slip;
    }
    if (len > b.originalLength * (1 + b.maxStretch)) {
      b.alive = false;
      brokenBeams++;
      e_.fracture += 0.5 * f * f / b.stiffness;
      continue;
    }
    double crushed = kDensifyAt * b.originalLength;
    if (len < crushed) f += kDensifyStiffness * (len - crushed);
    if (b.travel > 0) {
      double x = len - b.originalLength;
      if (std::fabs(x) > b.travel) f += kBumpStop * (x - std::copysign(b.travel, x));
    }
    double rate = dot(vel[b.b] - vel[b.a], d) * inv, fd = b.damping * rate;
    e_.damping += fd * rate * dt;
    double g = (f + fd) * inv;
    Vec3 &fa = force[b.a], &fb = force[b.b];
    fa.x += g * d.x; fa.y += g * d.y; fa.z += g * d.z;
    fb.x -= g * d.x; fb.y -= g * d.y; fb.z -= g * d.z;
  }
}

// Spring push along `n` plus friction. Friction is capped so one step can slow sliding but never
// reverse it; without that cap explicit friction pumps energy in.
void World::contactAt(int i, Vec3 n, double depth, double k, double mu, double dt) {
  double normal = k * depth;
  Vec3 v = vel[i];
  double vn = dot(v, n);
  e_.contact += 0.5 * k * depth * depth - normal * vn * dt;  // energy after this step's movement
  Vec3 t{v.x - vn * n.x, v.y - vn * n.y, v.z - vn * n.z};
  double speed = std::sqrt(dot(t, t));
  double fr = std::min(mu * normal, 0.5 * nodes[i].mass * speed / dt);
  double s = speed > 1e-9 ? fr / speed : 0;
  e_.friction += fr * speed * dt;
  Vec3& f = force[i];
  f.x += normal * n.x - s * t.x; f.y += normal * n.y - s * t.y; f.z += normal * n.z - s * t.z;
}

void World::groundForces(double dt) {
  for (size_t i = 0; i < nodes.size(); i++) {
    force[i].z -= nodes[i].mass * kGravity;
    double depth = nodes[i].radius - pos[i].z;
    if (depth <= 0) continue;
    contactAt(int(i), {0, 0, 1}, depth, kGroundStiffness, kGroundFriction, dt);
    force[i].z -= kGroundDamping * vel[i].z;
    e_.damping += kGroundDamping * vel[i].z * vel[i].z * dt;
  }
}

void World::solidForces(double dt) {
  for (const Solid& o : solids) for (size_t i = 0; i < nodes.size(); i++) {
    // Push out through the nearest face, so entering from the side adds no energy.
    double best = -1e9; const Face* face = nullptr;
    for (const Face& f : o.faces) {
      double dist = dot(f.n, pos[i]) - f.d;
      if (dist > best) { best = dist; face = &f; }
      if (best >= 0) break;
    }
    if (best >= 0) continue;
    Vec3 was = force[i];
    contactAt(int(i), face->n, -best, kSolidStiffness, kObstacleFriction, dt);
    if (!o.isRamp) obstacleForce_ = obstacleForce_ + (force[i] - was);
  }
}

// Poles are tested against beams, not nodes: a thin pole would slip between nodes.
void World::poleForces(double dt) {
  for (const Pole& o : poles) for (const Beam& b : beams) {
    if (!b.alive) continue;
    Vec3 A = pos[b.a], B = pos[b.b];
    if (std::max(A.x, B.x) < o.x - o.radius || std::min(A.x, B.x) > o.x + o.radius ||
        std::max(A.y, B.y) < o.y - o.radius || std::min(A.y, B.y) > o.y + o.radius) continue;
    double ex = B.x - A.x, ey = B.y - A.y, l2 = ex * ex + ey * ey;
    double u = l2 > 1e-9 ? std::clamp(((o.x - A.x) * ex + (o.y - A.y) * ey) / l2, 0.0, 1.0) : 0.5;
    double dx = A.x + u * ex - o.x, dy = A.y + u * ey - o.y, r = std::sqrt(dx * dx + dy * dy);
    double depth = o.radius - r;
    if (depth <= 0 || r < 1e-6) continue;
    double nx = dx / r, ny = dy / r, tx = -ny, ty = nx, w = 1 - u, normal = kPoleStiffness * depth;
    double vn = (w * vel[b.a].x + u * vel[b.b].x) * nx + (w * vel[b.a].y + u * vel[b.b].y) * ny;
    e_.contact += 0.5 * kPoleStiffness * depth * depth - normal * vn * dt;
    double vt = (w * vel[b.a].x + u * vel[b.b].x) * tx + (w * vel[b.a].y + u * vel[b.b].y) * ty;
    // Same cap as contactAt, shared between every beam that meets at these nodes.
    double mass = std::min(nodes[b.a].mass / valence_[b.a], nodes[b.b].mass / valence_[b.b]);
    double fr = -std::copysign(std::min(kObstacleFriction * normal, 0.5 * mass * std::fabs(vt) / dt), vt);
    e_.friction -= fr * vt * dt;
    double fx = normal * nx + fr * tx, fy = normal * ny + fr * ty;
    obstacleForce_.x += fx; obstacleForce_.y += fy;
    force[b.a].x += w * fx; force[b.a].y += w * fy;
    force[b.b].x += u * fx; force[b.b].y += u * fy;
  }
}

void World::step(double dt) {
  for (Vec3& f : force) f = {};
  e_.contact = 0;
  obstacleForce_ = {};
  vehicleForces(dt);
  beamForces(dt);
  groundForces(dt);
  solidForces(dt);
  poleForces(dt);
  double blend = std::min(1.0, dt * 2 * M_PI * kFilterHz);
  filtered_.x += (obstacleForce_.x - filtered_.x) * blend;
  filtered_.y += (obstacleForce_.y - filtered_.y) * blend;
  peakG = std::max(peakG, std::sqrt(dot(filtered_, filtered_)) / (totalMass_ * kGravity));
  if (impactTime < 0 && dot(obstacleForce_, obstacleForce_) > 1) impactTime = time;

  for (size_t i = 0; i < nodes.size(); i++) {
    double h = dt / nodes[i].mass;
    Vec3 &v = vel[i], &p = pos[i];
    v.x += force[i].x * h; v.y += force[i].y * h; v.z += force[i].z * h;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  }
  time += dt;
}

Energy World::energy() {
  Energy e = e_;
  for (size_t i = 0; i < nodes.size(); i++) {
    e.kinetic += 0.5 * nodes[i].mass * dot(vel[i], vel[i]);
    e.gravity += nodes[i].mass * kGravity * (pos[i].z - pos0[i].z);
  }
  for (const Wheel& w : wheels) e.kinetic += 0.5 * w.inertia * w.spin * w.spin;
  for (const Beam& b : beams) {
    if (!b.alive) continue;
    Vec3 d = pos[b.b] - pos[b.a];
    double len = std::sqrt(dot(d, d)), x = len - b.restLength - b.actuation, q = kDensifyAt * b.originalLength - len;
    e.elastic += 0.5 * b.stiffness * x * x;
    if (q > 0) e.elastic += 0.5 * kDensifyStiffness * q * q;
    double over = std::fabs(len - b.originalLength) - b.travel;
    if (b.travel > 0 && over > 0) e.elastic += 0.5 * kBumpStop * over * over;
  }
  return e;
}

double World::maxFrequency() const {  // power iteration on M^-1 K for the undeformed car
  size_t n = nodes.size();
  std::vector<Vec3> x(n), y(n);
  for (size_t i = 0; i < n; i++) x[i] = {std::sin(i * 1.7 + 1), std::sin(i * 2.3 + 2), std::sin(i * 3.1 + 3)};
  double lambda = 0;
  for (int it = 0; it < 200; it++) {
    for (Vec3& v : y) v = {};
    for (const Beam& b : beams) {
      Vec3 d = pos0[b.b] - pos0[b.a];
      double g = b.stiffness * dot(x[b.b] - x[b.a], d) / dot(d, d);
      y[b.a].x -= g * d.x; y[b.a].y -= g * d.y; y[b.a].z -= g * d.z;
      y[b.b].x += g * d.x; y[b.b].y += g * d.y; y[b.b].z += g * d.z;
    }
    double norm = 0;
    for (size_t i = 0; i < n; i++) {
      double m = 1 / nodes[i].mass;
      y[i] = {y[i].x * m, y[i].y * m, y[i].z * m};
      norm += dot(y[i], y[i]);
    }
    norm = std::sqrt(norm);
    if (norm == 0) return 0;
    for (size_t i = 0; i < n; i++) x[i] = {y[i].x / norm, y[i].y / norm, y[i].z / norm};
    lambda = norm;
  }
  return std::sqrt(lambda);
}
