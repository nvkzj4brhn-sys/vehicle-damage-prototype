// Trailers: a car without engine and steering, held to the one in front at its coupling. Everything else about it (metal, tires, contact)
// is the same as for any other car.
#include <algorithm>
#include <cmath>
#include "world.h"

namespace {
constexpr double kFast = 520, kSnug = 0.35;      // rad/s and share of critical damping of the coupling's own spring
constexpr double kStiffest = 2.5e7;              // N/m
constexpr double kClose = 0.4;                   // s over which a coupling that did not meet exactly is pulled together
constexpr double kOverRoll = 0.6;                // sine of the roll angle against the towing vehicle at which a fifth wheel lets go
constexpr double kParked = 0.6, kDragArea = 0.35;
constexpr double kBrakeSlip = 0.14;
}

int World::addHitch(int front, int back) {
  Hitch h; h.car[0] = front; h.car[1] = back;
  cars[back].towedBy = front; cars[front].tows = back;
  hitches.push_back(h);
  return int(hitches.size()) - 1;
}

// `side`: 0 the towing vehicle, 1 the trailer. The coupling is the weighted middle of these nodes; the weights add up to 1.
void World::addHitchNode(int hitch, int side, int node, double weight) {
  Hitch& h = hitches[hitch];
  h.at[side].push_back({cars[h.car[side]].firstNode + node, weight});
}

void World::startHitches() {
  apart_.assign(nodes.size(), -1);
  for (Hitch& h : hitches) {
    double give = 0;
    for (auto& side : h.at) for (auto& [i, w] : side) give += w * w / nodes[i].mass;
    h.k = std::min(kStiffest, kFast * kFast / give); h.c = 2 * kSnug * std::sqrt(h.k / give);
    h.gap = placeOf(h.at[1]) - placeOf(h.at[0]);
    for (int s = 0; s < 2; s++) for (int i : h.clear[s]) apart_[cars[h.car[s]].firstNode + i] = h.car[1 - s];
    for (int s = 0; s < 2; s++) for (auto& [i, w] : h.at[s]) apart_[i] = h.car[1 - s];
  }
}

Vec3 World::placeOf(const std::vector<std::pair<int, double>>& at) const { Vec3 p{}; for (auto& [i, w] : at) p = p + pos[i] * w; return p; }

// Turns a group of nodes with this moment: forces that add up to nothing. Gives back how fast the group turns.
Vec3 World::twist(const std::vector<std::pair<int, double>>& at, Vec3 moment) {
  Vec3 middle{}, mean{}; const double n = 1.0 / at.size();
  for (auto& [i, w] : at) { middle = middle + pos[i] * n; mean = mean + vel[i] * n; }
  double a = 1e-6, b = 1e-6, c = 1e-6, d = 0, e = 0, f = 0; Vec3 turning{};  // the places' own inertia, each counting 1
  for (auto& [i, w] : at) {
    const Vec3 r = pos[i] - middle;
    a += r.y * r.y + r.z * r.z; b += r.x * r.x + r.z * r.z; c += r.x * r.x + r.y * r.y; d -= r.x * r.y; e -= r.x * r.z; f -= r.y * r.z;
    turning = turning + cross(r, vel[i] - mean);
  }
  const double A = b * c - f * f, B = e * f - d * c, C = d * f - b * e, det = a * A + d * B + e * C;
  auto solve = [&](Vec3 m) { return Vec3{A * m.x + B * m.y + C * m.z, B * m.x + (a * c - e * e) * m.y + (d * e - a * f) * m.z, C * m.x + (d * e - a * f) * m.y + (a * b - d * d) * m.z} * (1 / det); };
  if (dot(moment, moment) > 0) { const Vec3 g = solve(moment); for (auto& [i, w] : at) push(i, cross(g, pos[i] - middle)); }
  return solve(turning);
}

void World::hitchForces(double dt) {
  for (Hitch& h : hitches) {
    if (!h.held || (cars[h.car[0]].asleep && cars[h.car[1]].asleep)) continue;
    h.gap = h.gap * std::max(0.0, 1 - dt / kClose);
    const Vec3 off = placeOf(h.at[1]) - placeOf(h.at[0]) - h.gap;
    Vec3 v{}; for (auto& [i, w] : h.at[1]) v = v + vel[i] * w; for (auto& [i, w] : h.at[0]) v = v - vel[i] * w;
    const Vec3 pull = off * -h.k, f = pull + v * -h.c;
    h.force = f; h.pull += (length(f) - h.pull) * std::min(1.0, dt * 400);
    // A fifth wheel lets the trailer turn and nod, but not lean: its floor stays level with the plate across the truck.
    Vec3 roll{};
    bool over = false;
    if (h.lean > 0) {
      const Vec3 up = unit(cross(pos[h.axes[1][1]] - pos[h.axes[1][0]], pos[h.axes[1][3]] - pos[h.axes[1][2]])), across = unit(pos[h.axes[0][3]] - pos[h.axes[0][2]]);
      const double c = dot(up, across); over = std::fabs(c) > kOverRoll;
      roll = cross(up, across) * (-h.lean * c);
      e_.contact += 0.5 * h.lean * c * c;
    }
    const double stored = 0.5 * h.k * dot(off, off);
    if (h.pull > h.strength || over) {
      h.held = false; h.brokeAt = time; e_.fracture += stored;
      for (int s = 0; s < 2; s++) for (size_t i = cars[h.car[s]].firstNode; i < size_t(cars[h.car[s]].endNode); i++) if (apart_[i] == h.car[1 - s]) apart_[i] = -1;
      continue;
    }
    e_.contact += stored; e_.damping += h.c * dot(v, v) * dt;
    for (auto& [i, w] : h.at[1]) push(i, f * w);
    for (auto& [i, w] : h.at[0]) push(i, f * -w);
    // Rubbing at the coupling, which keeps the trailer from swinging, and the damping of the leaning.
    const Vec3 turns = twist(h.at[1], {}) - twist(h.at[0], {});
    Vec3 rub{0, 0, -std::clamp(turns.z * h.rub * 3, -h.rub, h.rub)};
    if (h.lean > 0) { const Vec3 ahead = unit(cross(unit(pos[h.axes[0][3]] - pos[h.axes[0][2]]), {0, 0, 1})); rub = rub - ahead * (dot(turns, ahead) * h.leanCalm); }
    e_.damping -= dot(rub, turns) * dt;
    twist(h.at[1], roll + rub); twist(h.at[0], (roll + rub) * -1);
  }
}

// Its brakes go with those of the vehicle in front. Once torn off, it brakes by itself, as the cable to the coupling demands.
void World::trailerForces(Car& car, double dt) {
  const Car& front = cars[car.towedBy];
  bool held = false; for (const Hitch& h : hitches) if (&cars[h.car[1]] == &car) held = h.held;
  const Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]), v = (vel[car.frameFront] + vel[car.frameBack]) * 0.5;
  car.forwardSpeed = dot(v, ahead);
  const double speed = std::fabs(car.forwardSpeed);
  const Controls& c = front.controls; const bool on = front.drive.gear > 0, hit = each ? car.touched || front.touched : impactTime >= 0;
  double braking = coasting ? (hit && !front.rolls ? 1 : 0) : on ? c.brake : c.gas;
  if (!coasting && c.gas == 0 && c.brake == 0 && std::fabs(front.forwardSpeed) < 0.4 && speed < 0.4) braking = kParked;
  if (!coasting && c.gas == 0 && c.handbrake > 0) braking = std::max(braking, 0.35 * c.handbrake);
  if (!held) braking = rollsFree(car) ? 0 : 1;
  else if (rollsFree(front) && c.gas == 0 && c.brake == 0 && c.handbrake == 0) braking = 0;
  car.brake += std::clamp(braking - car.brake, -6 * dt, 6 * dt);
  car.brakePower = front.brakePower; car.steer = car.aim = 0; car.trip = 0; car.stick = held ? front.stick : 1; car.drive.gear = 1;
  for (Wheel& w : car.wheels) {
    bool attached = false; for (int l : w.links) if (beams[l].alive) attached = true;
    double brake = attached ? car.brake * w.brakeTorque : 0;
    if (speed > 2 && !coasting) brake *= std::clamp(1 - (std::fabs(w.slip) - kBrakeSlip) / 0.1, 0.0, 1.0);
    if (!coasting && car.brakePower < 1) brake = std::min(brake, car.brakePower * car.brake * w.most);
    w.braked = w.bite = 0;
    tireForces(car, w, 0, brake, dt);
  }
  if (!coasting && held) moreBraking(car, car.brake, dt);
  const double k = ice || (each && !hit) ? 0 : kDragArea * length(v) / car.mass;
  for (int i = car.firstNode; i < car.endNode; i++) { const Vec3 f = vel[i] * (-k * nodes[i].mass); push(i, f); e_.drag -= dot(f, vel[i]) * dt; }
}
