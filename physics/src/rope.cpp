// A cable with a winch between a car and anything else: another car or a part of it, something loose, or a fixed place. It pulls but never pushes.
// It runs in a straight line and does not touch what lies in between.
#include <algorithm>
#include <cmath>
#include "world.h"
#include "pieces.h"

namespace {
constexpr double kStretch = 1.3e6;               // N per 1 = twice as long: a synthetic winch rope of 10 mm
constexpr double kFast = 520, kSnug = 0.3;       // rad/s and share of critical damping it may have with the light ends it can hang on
// Between two vehicles a stiff cable only jerks. Like a recovery rope it gives way softly at first and swallows the swing; it is stiff
// only when it is stretched further than that.
constexpr double kSwing = 7, kSwallow = 0.6, kSoft = 0.3;  // rad/s at which the two swing against each other, share of critical damping, m of soft stretch
// In the car being towed someone sits at the wheel: steers after the cable, and brakes as much as it takes to keep it tight.
constexpr double kRein = 0.5, kTighten = 0.8, kTightenMost = 0.3, kFollow = 2.5;  // pedal per m/s too fast; m/s per m of slack to win back, at most; times the angle to the cable
constexpr double kShortest = 1.1, kLongest = 60; // m
constexpr double kReel = 0.9, kSlack = 4, kOut = 1.5;  // m/s: without load, while it hangs loose, and letting out
constexpr double kPulls = 400, kAfter = 0.7;     // N from which a car counts as being pulled, and s it still does afterwards
constexpr double kBar = 9e4, kBarGives = 0.7, kBarFrom = 0.35, kBarMost = 45000;  // of the bar under a boom: N/m, share of critical damping, m of cable above the shortest from which it takes hold of the wheels, and N
constexpr double kGravity = 9.81;
constexpr double kTears = 0.8;                    // times the car's weight from which the pull bends metal as a blow does; on a door or a lid any pull does
constexpr double kChocks = 1.8;                  // times the car's weight that chocks under its wheels hold while its winch pulls something in
constexpr double kApart = 1.6;                   // m from the others at which a node has been torn off and no longer holds the cable
}

Rope& World::newRope(int owner) { while (int(ropes.size()) <= owner) ropes.emplace_back(); return ropes[owner] = {}; }

Vec3 World::endOf(const Rope::End& e) const {
  if (e.kind == 1) return placeOf(e.at);
  if (e.kind == 2) return pieces[e.index].at + turned(pieces[e.index], e.place);
  return e.place;
}

void World::placeRope(Rope::End& e, int piece, Vec3 at) {
  e = {}; e.place = at; if (piece < 0) return;
  e.kind = 2; e.index = piece; e.place = local(pieces[piece], at - pieces[piece].at);
}

// Both ends are given: works out how stiff it can be and hangs it up at the length it has now.
void World::tieRope(Rope& r, double slack) {
  for (auto& e : r.end) if (e.kind == 1) e.index = carOf_[e.at[0].first];
  r.length = std::max(kShortest, length(endOf(r.end[1]) - endOf(r.end[0])) + slack);
  r.held = true; r.pull = 0; r.tightAt = -9;
}

void World::ropeForces(double dt) {
  for (Rope& r : ropes) {
    if (!r.held) continue;
    double give = 1e-6;
    for (auto& e : r.end) {
      if (e.kind == 1) {
        if (partTick_ % 20 == 0 && e.at.size() > 1) {  // what has been torn off takes no part any more
          std::vector<double> xs, ys, zs; for (auto& [i, w] : e.at) { xs.push_back(pos[i].x); ys.push_back(pos[i].y); zs.push_back(pos[i].z); }
          auto mid = [](std::vector<double>& v) { std::nth_element(v.begin(), v.begin() + v.size() / 2, v.end()); return v[v.size() / 2]; };
          const Vec3 m{mid(xs), mid(ys), mid(zs)}; const size_t was = e.at.size();
          std::erase_if(e.at, [&](auto& a) { return length(pos[a.first] - m) > kApart; });
          if (e.at.size() < was && !e.at.empty()) { double sum = 0; for (auto& [i, w] : e.at) sum += w; for (auto& [i, w] : e.at) w /= sum; }
          if (e.at.empty()) { r.held = false; break; }
        }
        for (auto& [i, w] : e.at) give += w * w / nodes[i].mass;
      } else if (e.kind == 2) give += ease(pieces[e.index], turned(pieces[e.index], e.place));
    }
    if (!r.held) continue;
    const Vec3 a = endOf(r.end[0]), b = endOf(r.end[1]), d = b - a; const double len = std::max(length(d), 1e-6); const Vec3 u = d * (1 / len);
    auto speed = [&](const Rope::End& e, Vec3 at) { Vec3 v{}; if (e.kind == 1) for (auto& [i, w] : e.at) v = v + vel[i] * w; else if (e.kind == 2 && !pieces[e.index].asleep) v = speedAt(pieces[e.index], at); return v; };
    double light = 1e-9; for (auto& e : r.end) light += e.kind == 1 ? 1 / cars[e.index].mass : e.kind == 2 ? 1 / pieces[e.index].mass : 0;
    const double stiff = std::min(kStretch * r.strength / 1.2e5 / std::max(r.length, 2.0), kFast * kFast / give), k = std::min(stiff, kSwing * kSwing / light);
    const double c = std::min(2 * kSwallow * std::sqrt(k / light), 2 * kSnug * kFast / give), x = len - r.length, past = std::max(0.0, x - kSoft), stored = x > 0 ? 0.5 * k * x * x + 0.5 * (stiff - k) * past * past : 0, rate = dot(speed(r.end[1], b) - speed(r.end[0], a), u);
    // The drum. Against a load it turns more slowly, and at the most it can pull it stands still; its brake holds.
    const double tight = x > 0 ? k * x + (stiff - k) * past : 0;
    double turns = 0;
    if (r.reel > 0 && r.length > kShortest) turns = x < -0.25 ? -kSlack : -kReel * std::max(0.0, 1 - tight / r.most);
    else if (r.reel < 0 && r.length < kLongest) turns = kOut;
    r.stalled = r.reel > 0 && r.length > kShortest && tight > 0.93 * r.most;
    r.turning += (turns - r.turning) * std::min(1.0, dt * 12); if (r.turning < 0 && r.length <= kShortest) r.turning = 0;
    r.length += r.turning * dt;
    // Wound in under a boom, a car sits on a bar behind the tow truck: that keeps it from swinging, in bends and when braking.
    const bool sits = r.bar.kind == 1 && r.end[1].kind == 1 && r.length < kShortest + kBarFrom && x > -0.1;
    if (sits) {
      const Vec3 at = endOf(r.bar), off{b.x - at.x, b.y - at.y, 0}; Vec3 v = speed(r.end[1], b) - speed(r.bar, at); v.z = 0;
      const double kb = std::min(kBar, kFast * kFast / give), cb = std::min(2 * kBarGives * std::sqrt(kb / light), 2 * kSnug * kFast / give); Vec3 F = off * -kb - v * cb; const double size = length(F), part = size > kBarMost ? kBarMost / size : 1; F = F * part;
      for (auto& [i, w] : r.end[1].at) push(i, F * w); for (auto& [i, w] : r.bar.at) push(i, F * -w);
      e_.contact += part * 0.5 * kb * dot(off, off); e_.damping -= dot(F + off * (kb * part), v) * dt;
    }
    const double f = x > 0 ? std::max(0.0, tight + c * std::min(1.0, x / 0.05) * (rate - r.turning)) : 0;
    r.pull += (f - r.pull) * std::min(1.0, dt * 120);
    if (x > 0) { e_.contact += stored; e_.damping += (f - tight) * (rate - r.turning) * dt; e_.work -= f * r.turning * dt; }
    if (r.pull > r.strength) { r.held = false; r.brokeAt = time; e_.fracture += stored; continue; }
    if (r.pull > kPulls) r.tightAt = time;
    const bool pulls = time - r.tightAt < kAfter || (r.reel > 0 && r.length > kShortest); const int far = r.end[1].kind;
    for (int s = 0; s < 2; s++) {
      Rope::End& e = r.end[s]; Vec3 push1 = u * (s ? -f : f);
      if (e.kind == 1) {
        Car& car = cars[e.index]; const Controls& foot = car.controls; if (r.pull > (parts[partOf_[e.at[0].first]].isBody ? kTears * car.mass * kGravity : kPulls)) knock(car);
        if (!s && far && r.reel > 0 && foot.gas == 0 && std::fabs(car.forwardSpeed) < 0.8) {
          const double flat = std::hypot(push1.x, push1.y), part = flat > 1e-9 ? std::min(1.0, kChocks * car.mass * kGravity / flat) : 0; const Vec3 held{push1.x * part, push1.y * part, 0};
          e_.work -= dot(held, speed(e, a)) * dt; push1 = push1 - held;
        }
        for (auto& [i, w] : e.at) push(i, push1 * w);
        if (pulls) { if (car.asleep) car.asleep = false; car.stillFor = 0; }
        // Pulled along, it rolls freely. The one with the winch does so only if it pulls itself to a fixed place; else its driver stands on the brake.
        if (s && !foot.gas && !foot.brake && !foot.steer && !foot.handbrake && length(b - pos[car.frameBack]) > length(b - pos[car.frameFront])) {
          const Vec3 nose = pos[car.frameFront] - pos[car.frameBack]; const double slack = std::max(0.0, -x), closing = r.turning - rate;
          const double rein = sits ? 0 : std::clamp(kRein * (closing + std::min(kTightenMost, kTighten * slack)), 0.0, 1.0);
          car.rein = car.ledAt < time - 0.05 ? 0 : car.rein + (rein - car.rein) * std::min(1.0, dt * 15); car.ledAt = time;
          car.follow = kFollow * std::atan2(u.x * nose.y - u.y * nose.x, -(u.x * nose.x + u.y * nose.y));
        }
        if (pulls && (s || far == 0)) car.towedAt = time; else if (!s && r.reel > 0) car.firmAt = time;
      } else if (e.kind == 2) {
        Piece& p = pieces[e.index];
        if (f > 0.15 * p.mass * kGravity || (!p.asleep && f > 50)) rouse(p);
        if (!p.asleep) pushPiece(p, b, push1);
      }
    }
  }
}
