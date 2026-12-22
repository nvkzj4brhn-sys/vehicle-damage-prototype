#include "world.h"
#include <algorithm>

namespace {
constexpr double kGravity = 9.81;
constexpr double kGroundStiffness = 2e5, kGroundDamping = 600, kGroundFriction = 0.5;
constexpr double kSolidStiffness = 1e6, kSolidPerKg = 4e5, kPoleStiffness = 3e5, kPolePerKg = 3.5e4, kObstacleFriction = 0.4;
constexpr double kHardening = 0.8;        // yield force gain at 100% permanent strain
constexpr double kDensifyAt = 0.3;        // fraction of original length where a beam is fully crushed
constexpr double kDensifyStiffness = 1.5e6;
constexpr double kBumpStop = 2.5e5;       // stiffness of the suspension's end stops
// Parts touch each other and the body as if every node were a ball. Structure nodes sit about 0.3 m apart, so balls that
// meet at 0.2 m leave no gap a part could fall through.
constexpr double kPartReach = 0.2, kPartStiffness = 1e5, kPartDamping = 60, kPartFriction = 0.4;
constexpr double kPairMargin = 0.3;       // with a new list every 10 steps, enough for 60 m/s closing speed
constexpr unsigned kPairSteps = 10;
// Two cars touch the same way, but harder where the heavier body structure meets. Wheels reach further, for their tires.
constexpr double kWheelReach = 0.28, kCarStiffness = 4e5, kCarPerKg = 1.2e5;
constexpr double kStillEnergy = 0.05, kStillTime = 0.3;  // a car this quiet (J) for this long (s) may sleep
constexpr double kFilterHz = 60;          // low-pass for the deceleration reading

bool isNear(const Box& a, const Box& b, double margin) {
  return a.lo.x < b.hi.x + margin && b.lo.x < a.hi.x + margin && a.lo.y < b.hi.y + margin && b.lo.y < a.hi.y + margin &&
         a.lo.z < b.hi.z + margin && b.lo.z < a.hi.z + margin;
}
bool isNear(const Box& a, const Pole& o) {
  double m = o.radius + kPairMargin;
  return a.lo.x < o.x + m && a.hi.x > o.x - m && a.lo.y < o.y + m && a.hi.y > o.y - m;
}
bool isNear(const Box& a, const Solid& o) {  // could any corner be inside every face?
  for (const Face& f : o.faces) {
    double least = std::min(f.n.x * a.lo.x, f.n.x * a.hi.x) + std::min(f.n.y * a.lo.y, f.n.y * a.hi.y) + std::min(f.n.z * a.lo.z, f.n.z * a.hi.z);
    if (least > f.d + kPairMargin) return false;
  }
  return true;
}
void grow(Box& b, Vec3 p) {
  b.lo = {std::min(b.lo.x, p.x), std::min(b.lo.y, p.y), std::min(b.lo.z, p.z)};
  b.hi = {std::max(b.hi.x, p.x), std::max(b.hi.y, p.y), std::max(b.hi.z, p.z)};
}
const Box kNowhere{{1e9, 1e9, 1e9}, {-1e9, -1e9, -1e9}};
}  // namespace

int World::addCar() {
  Car c;
  c.firstNode = c.endNode = int(nodes.size());
  c.firstBeam = c.endBeam = int(beams.size());
  c.body = int(parts.size());
  Part body;
  body.car = int(cars.size()); body.isBody = true;
  parts.push_back(body);
  cars.push_back(c);
  return int(cars.size()) - 1;
}

int World::addNode(Vec3 p, double mass, double radius) {
  Car& c = cars.back();
  pos.push_back(p); pos0.push_back(p); vel.push_back({}); force.push_back({});
  nodes.push_back({mass, radius});
  valence_.push_back(0);
  partOf_.push_back(c.body); carOf_.push_back(int(cars.size()) - 1); slot_.push_back(-1);
  c.mass += mass;
  return (c.endNode = int(nodes.size())) - 1;
}

int World::addBeam(int a, int b, double k, double c, double yieldForce, double maxStretch) {
  Vec3 d = pos[b] - pos[a];
  double len = std::sqrt(dot(d, d));
  Beam beam{a, b, len, len, k, c, yieldForce, maxStretch};
  beams.push_back(beam);
  valence_[a]++; valence_[b]++;
  return (cars.back().endBeam = int(beams.size())) - 1;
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

void World::setVelocity(int car, Vec3 v) {
  Car& c = cars[car];
  for (int i = c.firstNode; i < c.endNode; i++) vel[i] = v;
  Vec3 ahead = unit(pos[c.frameFront] - pos[c.frameBack]);
  for (Wheel& w : c.wheels) w.spin = dot(v, ahead) / w.radius;
}

void World::start() {
  for (const Car& c : cars) for (const Wheel& w : c.wheels) if (partOf_[w.left] != c.body) parts[partOf_[w.left]].isWheel = true;
  int rows = 0;
  for (size_t i = 0; i < nodes.size(); i++) {
    parts[partOf_[i]].nodes.push_back(int(i));
    if (!parts[partOf_[i]].isBody) slot_[i] = rows++;
  }
  for (size_t i = 0; i < beams.size(); i++) {
    int p = partOf_[beams[i].a], q = partOf_[beams[i].b];
    if (p != q) for (int k : {p, q}) if (!parts[k].isBody) parts[k].links.push_back(int(i));
  }
  // Parts that fit snugly start closer than the contact distance, so each pair only touches once pressed closer than new.
  reach_.assign(size_t(rows) * nodes.size(), 0);
  for (size_t i = 0; i < nodes.size(); i++) if (slot_[i] >= 0) for (size_t j = 0; j < nodes.size(); j++) {
    int p = partOf_[i], q = partOf_[j];
    if (p == q || parts[p].car != parts[q].car || parts[p].isWheel || parts[q].isWheel) continue;  // fitted wheels: see updateParts
    reach_[slot_[i] * nodes.size() + j] = float(std::min(kPartReach, 0.95 * length(pos[i] - pos[j])));
  }
  e_ = {};
  Energy now = energy();
  e_.start = now.kinetic + now.elastic;
}

void World::setPart(int node, int part) {
  int car = carOf_[node], index = cars[car].body + part;
  while (int(parts.size()) <= index) { parts.push_back({}); parts.back().car = car; }
  partOf_[node] = index;
}

// Whatever the spring still held, and any pole's push on the beam, is lost as fracture energy.
void World::breakBeam(Beam& b) {
  double len = length(pos[b.b] - pos[b.a]), x = len - b.restLength - b.actuation;
  double over = std::fabs(len - b.originalLength) - b.travel, q = kDensifyAt * b.originalLength - len;
  b.alive = false;
  brokenBeams++;
  e_.fracture += 0.5 * b.stiffness * x * x;
  if (b.travel > 0 && over > 0) e_.fracture += 0.5 * kBumpStop * over * over;
  if (q > 0) e_.fracture += 0.5 * kDensifyStiffness * q * q;
  for (const Pole& o : poles) { double d = poleHit(o, b).depth; e_.fracture += 0.5 * poleStiffness(b) * d * d; }
}

// Contact distance of two nodes in the same car. Only one of them has a row unless both are in parts; then the later part's row counts.
double World::fitReach(int i, int j) const {
  if (slot_[i] < 0 || (slot_[j] >= 0 && partOf_[j] > partOf_[i])) std::swap(i, j);
  return slot_[i] < 0 ? 0 : reach_[slot_[i] * nodes.size() + j];
}

// Which parts hang loose or have come off.
void World::updateParts() {
  for (const Car& c : cars) for (const Wheel& w : c.wheels) {  // with fewer than half its links left, a wheel tears off the rest
    size_t held = 0;
    for (int l : w.links) held += beams[l].alive;
    if (held * 2 < w.links.size()) for (int l : parts[partOf_[w.left]].links) if (beams[l].alive) breakBeam(beams[l]);
  }
  for (Part& part : parts) {
    if (part.isBody || part.state == PartState::off) continue;
    size_t held = 0;
    for (int l : part.links) held += beams[l].alive;
    if (held == part.links.size()) continue;
    part.state = held ? PartState::loose : PartState::off;
    if (held || !part.isWheel) continue;
    // A wheel that has just come off starts to collide. Its current gaps are the limit, so nothing is pushed apart suddenly.
    for (const Part& other : parts) {
      if (&other == &part || other.car != part.car || (other.isWheel && other.state != PartState::off)) continue;
      for (int a : part.nodes) for (int b : other.nodes) {
        bool mine = other.isBody || partOf_[a] > partOf_[b];
        reach_[slot_[mine ? a : b] * nodes.size() + (mine ? b : a)] = float(std::min(kPartReach, length(pos[a] - pos[b])));
      }
    }
  }
}

// Lists the nodes of different parts or cars that could touch before the next update.
void World::findPairs() {
  for (Car& c : cars) if (!c.asleep) c.bounds = kNowhere;
  for (Part& p : parts) {
    Car& c = cars[p.car];
    if (c.asleep) continue;
    p.bounds = kNowhere;
    for (int i : p.nodes) grow(p.bounds, pos[i]);
    grow(c.bounds, p.bounds.lo); grow(c.bounds, p.bounds.hi);
  }
  sleepOrWake();
  pairs_.clear();
  static thread_local std::vector<int> near;
  for (size_t q = 1; q < parts.size(); q++) for (size_t p = 0; p < q; p++) {
    const Part &a = parts[p], &b = parts[q];
    bool two = a.car != b.car;
    if (cars[a.car].asleep || cars[b.car].asleep) continue;
    if (!two && ((a.isWheel && a.state != PartState::off) || (b.isWheel && b.state != PartState::off))) continue;
    double most = two && (a.isWheel || b.isWheel) ? kWheelReach : kPartReach, far = most + kPairMargin;
    if (!isNear(a.bounds, b.bounds, far)) continue;
    auto inside = [&](Vec3 v, const Box& o) {
      return v.x > o.lo.x - far && v.x < o.hi.x + far && v.y > o.lo.y - far && v.y < o.hi.y + far && v.z > o.lo.z - far && v.z < o.hi.z + far;
    };
    near.clear();
    for (int j : a.nodes) if (inside(pos[j], b.bounds)) near.push_back(j);
    if (near.empty()) continue;
    for (int i : b.nodes) {
      Vec3 v = pos[i];
      if (!inside(v, a.bounds)) continue;
      for (int j : near) {
        double dx = pos[j].x - v.x, dy = pos[j].y - v.y, dz = pos[j].z - v.z;
        if (dx * dx + dy * dy + dz * dz >= far * far) continue;
        double reach = two ? most : fitReach(i, j);
        if (reach > 0) pairs_.push_back({i, j, reach, two});
      }
    }
  }
}

// The first car is the player's and never sleeps.
void World::sleepOrWake() {
  for (size_t k = 1; k < cars.size(); k++) {
    Car& c = cars[k];
    bool alone = true;
    for (const Part& p : parts) if (p.car != int(k) && isNear(p.bounds, c.bounds, kWheelReach + 2 * kPairMargin)) alone = false;
    if (!alone) { c.asleep = false; c.stillFor = 0; continue; }
    if (c.asleep) continue;
    double kinetic = 0;
    for (int i = c.firstNode; i < c.endNode; i++) kinetic += 0.5 * nodes[i].mass * dot(vel[i], vel[i]);
    for (const Wheel& w : c.wheels) kinetic += 0.5 * w.inertia * w.spin * w.spin;
    c.stillFor = kinetic < kStillEnergy ? c.stillFor + kPairSteps * stepDt_ : 0;
    if (c.stillFor < kStillTime) continue;
    c.asleep = true;
    for (int i = c.firstNode; i < c.endNode; i++) vel[i] = {};
    for (Wheel& w : c.wheels) w.spin = 0;
  }
}

void World::partForces(double dt) {
  for (const Pair& c : pairs_) {
    Vec3 d = pos[c.a] - pos[c.b];
    double r2 = dot(d, d);
    if (r2 >= c.reach * c.reach || r2 < 1e-10) continue;
    double light = std::min(nodes[c.a].mass, nodes[c.b].mass);
    double k = c.cars ? std::clamp(kCarPerKg * light, kPartStiffness, kCarStiffness) : kPartStiffness;
    double r = std::sqrt(r2), depth = c.reach - r, normal = k * depth;
    Vec3 n = d * (1 / r), v = vel[c.a] - vel[c.b];
    double vn = dot(v, n);
    e_.contact += 0.5 * k * depth * depth - normal * vn * dt;
    double damp = vn < 0 ? -kPartDamping * vn : 0;  // only while closing, so parts never stick
    e_.damping -= damp * vn * dt;
    Vec3 t = v - n * vn;
    double speed = length(t);
    // One node can touch many at once, so each contact may use only a small share of what would stop it.
    double fr = std::min(kPartFriction * normal, 0.06 * light * speed / dt);
    e_.friction += fr * speed * dt;
    Vec3 f = n * (normal + damp) - t * (speed > 1e-9 ? fr / speed : 0);
    push(c.a, f); push(c.b, f * -1);
    if (c.cars) { Car &p = cars[carOf_[c.a]], &q = cars[carOf_[c.b]]; p.hit = p.hit + f; q.hit = q.hit - f; }
  }
}

void World::beamForces(const Car& c, double dt) {
  for (int i = c.firstBeam; i < c.endBeam; i++) {
    Beam& b = beams[i];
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
    if (len > b.originalLength * (1 + b.maxStretch) || b.strain > b.wear) {
      breakBeam(b);
      if (b.joint >= 0) for (Beam& o : beams) if (o.alive && o.joint == b.joint) breakBeam(o);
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

void World::groundForces(const Car& c, double dt) {
  for (int i = c.firstNode; i < c.endNode; i++) {
    force[i].z -= nodes[i].mass * kGravity;
    double depth = nodes[i].radius - pos[i].z;
    if (depth <= 0) continue;
    contactAt(i, {0, 0, 1}, depth, kGroundStiffness, ice ? 0 : kGroundFriction, dt);
    force[i].z -= kGroundDamping * vel[i].z;
    e_.damping += kGroundDamping * vel[i].z * vel[i].z * dt;
  }
}

void World::solidForces(Car& c, double dt) {
  for (const Solid& o : solids) if (isNear(c.bounds, o)) for (int i = c.firstNode; i < c.endNode; i++) {
    // Push out through the nearest face, so entering from the side adds no energy.
    double best = -1e9; const Face* face = nullptr;
    for (const Face& f : o.faces) {
      double dist = dot(f.n, pos[i]) - f.d;
      if (dist > best) { best = dist; face = &f; }
      if (best >= 0) break;
    }
    if (best >= 0) continue;
    Vec3 was = force[i];
    // Light panel nodes get a softer push: a stiffer one would swing faster than the time step can follow.
    contactAt(i, face->n, -best, std::min(kSolidStiffness, kSolidPerKg * nodes[i].mass), kObstacleFriction, dt);
    if (!o.isRamp) c.hit = c.hit + (force[i] - was);
  }
}

double World::poleStiffness(const Beam& b) const { return std::min(kPoleStiffness, kPolePerKg * (nodes[b.a].mass + nodes[b.b].mass)); }

World::PoleHit World::poleHit(const Pole& o, const Beam& b) const {
  Vec3 A = pos[b.a], B = pos[b.b];
  if (std::max(A.x, B.x) < o.x - o.radius || std::min(A.x, B.x) > o.x + o.radius ||
      std::max(A.y, B.y) < o.y - o.radius || std::min(A.y, B.y) > o.y + o.radius) return {};
  double ex = B.x - A.x, ey = B.y - A.y, l2 = ex * ex + ey * ey;
  double u = l2 > 1e-9 ? std::clamp(((o.x - A.x) * ex + (o.y - A.y) * ey) / l2, 0.0, 1.0) : 0.5;
  double dx = A.x + u * ex - o.x, dy = A.y + u * ey - o.y, r = std::sqrt(dx * dx + dy * dy);
  if (r >= o.radius || r < 1e-6) return {};
  return {o.radius - r, dx / r, dy / r, u};
}

// Poles are tested against beams, not nodes: a thin pole would slip between nodes.
void World::poleForces(Car& c, double dt) {
  for (const Pole& o : poles) if (isNear(c.bounds, o)) for (int i = c.firstBeam; i < c.endBeam; i++) {
    const Beam& b = beams[i];
    if (!b.alive) continue;
    auto [depth, nx, ny, u] = poleHit(o, b);
    if (depth <= 0) continue;
    double tx = -ny, ty = nx, w = 1 - u, k = poleStiffness(b), normal = k * depth;
    double vn = (w * vel[b.a].x + u * vel[b.b].x) * nx + (w * vel[b.a].y + u * vel[b.b].y) * ny;
    e_.contact += 0.5 * k * depth * depth - normal * vn * dt;
    double vt = (w * vel[b.a].x + u * vel[b.b].x) * tx + (w * vel[b.a].y + u * vel[b.b].y) * ty;
    // Same cap as contactAt, shared between every beam that meets at these nodes.
    double mass = std::min(nodes[b.a].mass / valence_[b.a], nodes[b.b].mass / valence_[b.b]);
    double fr = -std::copysign(std::min(kObstacleFriction * normal, 0.5 * mass * std::fabs(vt) / dt), vt);
    e_.friction -= fr * vt * dt;
    double fx = normal * nx + fr * tx, fy = normal * ny + fr * ty;
    c.hit.x += fx; c.hit.y += fy;
    force[b.a].x += w * fx; force[b.a].y += w * fy;
    force[b.b].x += u * fx; force[b.b].y += u * fy;
  }
}

void World::step(double dt) {
  stepDt_ = dt;
  if (partTick_++ % kPairSteps == 0) { updateParts(); findPairs(); }
  for (Vec3& f : force) f = {};
  e_.contact = 0;
  for (Car& c : cars) {
    c.hit = {};
    if (c.asleep) { e_.contact += c.contact; continue; }
    double before = e_.contact;
    vehicleForces(c, dt);
    beamForces(c, dt);
    groundForces(c, dt);
    solidForces(c, dt);
    poleForces(c, dt);
    c.contact = e_.contact - before;
  }
  partForces(dt);
  double blend = std::min(1.0, dt * 2 * M_PI * kFilterHz);
  for (Car& c : cars) {
    if (c.asleep) continue;
    c.filtered.x += (c.hit.x - c.filtered.x) * blend;
    c.filtered.y += (c.hit.y - c.filtered.y) * blend;
    c.peakG = std::max(c.peakG, length(c.filtered) / (c.mass * kGravity));
    if (impactTime < 0 && dot(c.hit, c.hit) > 1) impactTime = time;
    for (int i = c.firstNode; i < c.endNode; i++) {
      double h = dt / nodes[i].mass;
      Vec3 &v = vel[i], &p = pos[i];
      v.x += force[i].x * h; v.y += force[i].y * h; v.z += force[i].z * h;
      p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    }
  }
  time += dt;
}

Energy World::energy() {
  Energy e = e_;
  for (size_t i = 0; i < nodes.size(); i++) {
    e.kinetic += 0.5 * nodes[i].mass * dot(vel[i], vel[i]);
    e.gravity += nodes[i].mass * kGravity * (pos[i].z - pos0[i].z);
  }
  for (const Car& c : cars) for (const Wheel& w : c.wheels) e.kinetic += 0.5 * w.inertia * w.spin * w.spin;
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
