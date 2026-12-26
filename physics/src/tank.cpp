// The tank: two tracks instead of steered wheels, a turret and a gun on motors, and the shells it fires.
// A shell is a point that flies under gravity and air drag and is checked against everything along its way in every step.
#include <algorithm>
#include "world.h"

namespace {
constexpr double kGravity = 9.81;
constexpr double kPower = 1.1e6, kPull = 330000, kTop = 19, kBackTop = 9;   // W, N, m/s
constexpr double kTurnPull = 340000, kTurnGain = 4e5, kTurnMost = 0.8, kTurnSide = 4.5, kSlipping = 1.9;  // N, N per m/s, rad/s, m/s2; tracks slip in a turn: they must run this much faster apart than wheels
constexpr double kBrake = 200000, kRolling = 0.03;                           // N per track; share of the load
constexpr double kGearTop[] = {4.5, 8.5, 13, 19.5}, kIdle = 800, kRedline = 2600;
constexpr double kTurretRate = 0.7, kTurretPull = 2.5, kTurretStop = 7, kLiftRate = 0.16, kLiftPull = 14, kLiftGain = 16, kLiftMost = 0.8;  // rad/s, rad/s2
constexpr double kDragging = 0.4;                                             // of the weight on wheels without a track, which dig in and roll over what is left of it
constexpr double kCalm = 25;                                                 // 1/s
constexpr double kReload = 3, kKick = 0.03, kSlide = 0.3;                    // s, s the recoil pushes, m the barrel slides back
struct Kind { double mass, speed, drag, gas; };                              // drag: 1/m; gas: what the powder adds to the recoil
constexpr Kind kKinds[] = {{17, 900, 1.4e-4, 1.3}, {8, 1550, 5e-5, 1.45}};   // high explosive, armor piercing
constexpr double kLives = 12, kReach = 6;                                    // s; m from a burst within which it is felt
constexpr double kPierces = 0.55;                                            // m of steel that the armor-piercing shell gets through at full speed
constexpr double kSheet = 7e4, kHole = 0.2, kKickedMost = 28;                 // J a sheet of thin metal costs it; m around its way where beams tear; m/s
}  // namespace

/** Turned by `angle` around a unit axis. */
static Vec3 spun(Vec3 v, Vec3 axis, double angle) {
  const double c = std::cos(angle), s = std::sin(angle);
  return v * c + cross(axis, v) * s + axis * (dot(axis, v) * (1 - c));
}

int World::sideOf(int node) const {  // of a tracked car's track: 0 left, 1 right; -1 for anything else
  const int p = partOf_[node]; const Car& c = cars[carOf_[node]];
  return !c.tracked ? -1 : p == c.tracks[0].part ? 0 : p == c.tracks[1].part ? 1 : -1;
}

// How the track moves over what it touches. `out`: from the track toward that.
Vec3 World::beltAt(int node, Vec3 out) const {
  const int s = sideOf(node); if (s < 0) return {};
  const Car& c = cars[carOf_[node]];
  if (c.tracks[s].broken) return {};
  const Vec3 left = unit(pos[c.wheels[0].mountA] - pos[c.wheels[1].mountA]);
  return cross(left, out) * c.tracks[s].speed;
}
void World::dragBelt(int node, Vec3 belt, Vec3 f) {  // the push `f` on the track slows or drives it, too
  if (const int s = sideOf(node); s >= 0) { Track& t = cars[carOf_[node]].tracks[s]; if (std::fabs(t.speed) > 1e-6) t.pushed += dot(f, belt) / t.speed; }
}

void World::tankForces(Car& car, double dt) {
  Drivetrain& drive = car.drive;
  const Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]), v = (vel[car.frameFront] + vel[car.frameBack]) * 0.5;
  car.forwardSpeed = dot(v, ahead);
  const double speed = std::fabs(car.forwardSpeed);
  Controls c = car.controls;
  const bool hit = each ? car.touched : impactTime >= 0;
  if (coasting) { c = {}; c.brake = hit && !car.rolls ? 1 : 0; }
  engineHealth(car, dt);
  if (car.dead) drive.health = 0;
  if (drive.gear > 0 && c.brake > 0 && c.gas == 0 && !coasting && car.forwardSpeed < 0.4) drive.gear = -1;
  if (drive.gear < 0 && c.gas > 0 && car.forwardSpeed > -0.4) drive.gear = 1;
  const double throttle = drive.gear > 0 ? c.gas : c.brake, way = drive.gear > 0 ? 1 : -1;
  double braking = std::max(drive.gear > 0 ? c.brake : c.gas, c.handbrake);
  car.wheel += std::clamp(std::clamp(c.steer, -1.0, 1.0) - car.wheel, -5 * dt, 5 * dt);
  const double steer = car.wheel;
  if (!coasting && throttle == 0 && steer == 0 && speed < 0.5) braking = std::max(braking, 0.6);

  // Both tracks as they run now.
  Track* tracks = car.tracks;
  for (int s = 0; s < 2; s++) {
    double sum = 0, inertia = 0, load = 0;
    for (size_t i = s; i < car.wheels.size(); i += 2) {
      Wheel& w = car.wheels[i];
      bool on = false; for (int l : w.links) on |= beams[l].alive;
      if (!on) continue;
      w.spin = tracks[s].speed / w.radius;
      tireForces(car, w, 0, 0, dt);
      sum += w.inertia / w.radius * w.spin; inertia += w.inertia / (w.radius * w.radius); load += w.load;
      e_.damping += 0.5 * w.inertia * w.spin * w.spin;
    }
    tracks[s].load = load;
    tracks[s].inertia = std::max(inertia, 1.0); tracks[s].next = sum / tracks[s].inertia;
    e_.damping -= 0.5 * tracks[s].inertia * tracks[s].next * tracks[s].next;
  }
  const double mean = 0.5 * (tracks[0].speed + tracks[1].speed), apart = tracks[1].speed - tracks[0].speed;
  const double gauge = std::fabs(dot(pos[car.wheels[0].left] - pos[car.wheels[1].left], unit(pos[car.wheels[0].mountA] - pos[car.wheels[1].mountA])));
  const double most = way > 0 ? kTop : kBackTop;
  const double pull = coasting ? 0 : way * throttle * drive.health * std::min(kPull, kPower / std::max(std::fabs(mean), 1.0)) * std::clamp((most - std::fabs(mean)) * 1.5, 0.0, 1.0);
  const double want = steer * std::min(kTurnMost, kTurnSide / std::max(speed, 0.1)) * gauge * kSlipping * (mean < -0.4 ? -1 : 1);
  const double turning = coasting || drive.health < 0.05 || (steer == 0 && speed < 0.5) ? 0 : std::clamp(kTurnGain * (want - apart), -kTurnPull, kTurnPull) * std::min(1.0, 2 * drive.health) *
    (tracks[0].broken || tracks[1].broken ? std::clamp((6 - speed) / 3, 0.0, 1.0) : 1.0);
  for (int s = 0; s < 2; s++) {
    Track& t = tracks[s];
    double f = t.broken ? 0 : 0.5 * pull + (s ? turning : -turning);
    double next = t.next + (f + t.pushed) * dt / t.inertia;
    e_.work += (f * 0.5 * (t.next + next)) * dt; t.pushed = 0;
    const double holds = t.broken ? kDragging * t.load : braking * kBrake + kRolling * t.load, used = std::clamp(next * t.inertia / dt, -holds, holds);
    const double slower = next - used * dt / t.inertia;
    e_.brakes += 0.5 * t.inertia * (next * next - slower * slower);
    t.speed = slower;
    const Vec3 left = unit(pos[car.wheels[0].mountA] - pos[car.wheels[1].mountA]);
    const Wheel& w = car.wheels[s];
    couple(w.mountA, w.mountB, left * (-f * w.radius));
    const double before = e_.work; couple(w.mountA, w.mountB, left * (used * w.radius)); e_.brakes -= e_.work - before; e_.work = before;
    for (size_t i = s; i < car.wheels.size(); i += 2) { Wheel& q = car.wheels[i]; q.spin = t.speed / q.radius; q.angle = std::fmod(q.angle + q.spin * dt, 2 * M_PI); }
    t.way = std::fmod(t.way + t.speed * dt, 1000.0);
  }

  // Four gears, for the ear and the dial: the pull above already has the gearbox in it.
  const double fast = std::max(std::fabs(tracks[0].speed), std::fabs(tracks[1].speed));
  if (drive.gear > 0) { if (fast > 0.93 * kGearTop[drive.gear - 1] && drive.gear < 4) drive.gear++; else if (drive.gear > 1 && fast < 0.72 * kGearTop[drive.gear - 2]) drive.gear--; }
  const double rpm = drive.health < 0.05 ? 0 : std::min(kRedline, std::max(kIdle + 700 * std::max(throttle, std::fabs(steer)), fast / (drive.gear > 0 ? kGearTop[drive.gear - 1] : kBackTop) * kRedline));
  drive.rpm += (rpm - drive.rpm) * std::min(1.0, dt * 7);
  if (!coasting) gunForces(car, dt);
}

// The turret turns with the hull, but the gun keeps its height over the horizon while the hull pitches, as in real tanks.
// The barrel is a long truss that would swing for seconds after every shot and every stop of the turret, which a real one does not. So whatever
// turret and gun do besides moving as one solid piece is slowed. These forces add up to nothing: the tank as a whole does not feel them.
void World::calmGun(const Car& car, double dt) {
  const std::vector<int>* lists[] = {&parts[car.motors[0].part].nodes, &parts[car.motors[1].part].nodes};
  double mass = 0; Vec3 at{}, v{};
  for (auto* l : lists) for (int i : *l) { mass += nodes[i].mass; at = at + pos[i] * nodes[i].mass; v = v + vel[i] * nodes[i].mass; }
  at = at * (1 / mass); v = v * (1 / mass);
  double xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0; Vec3 L{};
  for (auto* l : lists) for (int i : *l) {
    const Vec3 r = pos[i] - at; const double m = nodes[i].mass; L = L + cross(r, vel[i] - v) * m;
    xx += m * (r.y * r.y + r.z * r.z); yy += m * (r.x * r.x + r.z * r.z); zz += m * (r.x * r.x + r.y * r.y); xy -= m * r.x * r.y; xz -= m * r.x * r.z; yz -= m * r.y * r.z;
  }
  const double a = yy * zz - yz * yz, b = xz * yz - xy * zz, c = xy * yz - xz * yy, det = xx * a + xy * b + xz * c;
  if (!(det > 0)) return;
  const Vec3 w{(a * L.x + b * L.y + c * L.z) / det, (b * L.x + (xx * zz - xz * xz) * L.y + (xy * xz - xx * yz) * L.z) / det, (c * L.x + (xy * xz - xx * yz) * L.y + (xx * yy - xy * xy) * L.z) / det};
  for (auto* l : lists) for (int i : *l) { const Vec3 own = vel[i] - v - cross(w, pos[i] - at), f = own * (-kCalm * nodes[i].mass); push(i, f); e_.damping -= dot(f, vel[i]) * dt; }
}
void World::gunForces(Car& car, double dt) {
  Gun& g = car.gun;
  if (car.motors.size() < 2) return;
  Motor &turret = car.motors[0], &lift = car.motors[1];
  const bool power = !car.dead && parts[turret.part].state != PartState::off, up = parts[lift.part].state != PartState::off;
  const double goal = power ? g.turn * kTurretRate : 0;
  const double pull = std::fabs(goal) < std::fabs(turret.rate) || goal * turret.rate < 0 ? kTurretStop : kTurretPull;  // it stops at once: aiming is easier
  turret.rate += std::clamp(goal - turret.rate, -pull * dt, pull * dt);
  turret.angle = std::remainder(turret.angle + turret.rate * dt, 2 * M_PI);
  // How far the hull tips where the gun points. Taken from the gun itself the barrel's own swinging would drive the motor.
  const Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]), left = unit(pos[car.wheels[0].mountA] - pos[car.wheels[1].mountA]);
  const double now = std::asin(std::clamp(ahead.z * std::cos(turret.angle) + left.z * std::sin(turret.angle), -1.0, 1.0));
  if (!g.steady) { g.steady = true; g.tilt = now; g.want = now + lift.angle; }
  g.tilt += (now - g.tilt) * std::min(1.0, dt * 40);
  g.seen = g.tilt + lift.angle;
  if (power && up) {
    g.lifting += std::clamp(g.lift - g.lifting, -6 * dt, 6 * dt);
    g.want = std::clamp(g.want + g.lifting * kLiftRate * dt, -0.6, 0.75);
    const double low = std::cos(turret.angle) < -0.1 ? std::max(lift.low, 0.0) : lift.low;
    lift.rate += std::clamp(std::clamp(kLiftGain * (g.want - g.seen), -kLiftMost, kLiftMost) - lift.rate, -kLiftPull * dt, kLiftPull * dt);
    lift.angle += lift.rate * dt;
    if (lift.angle > lift.high || lift.angle < low) { // at its stop it does not wind up any further
      lift.angle = lift.angle > lift.high ? std::max(lift.high, lift.angle - 0.6 * dt) : std::min(low, lift.angle + 0.6 * dt); lift.rate = 0;
      g.want = std::clamp(g.want, g.seen - 0.01, g.seen + 0.01);
    }
  }
  if (up && parts[turret.part].state != PartState::off) calmGun(car, dt);
  g.reload = std::max(0.0, g.reload - dt);
  if (g.fire && g.reload == 0 && power && up) fire(car);
  if (g.kick > 0) {
    double sum = 0; for (int i : parts[lift.part].nodes) sum += nodes[i].mass;
    const Vec3 f = g.push * (1 / kKick); g.kick -= dt;
    for (int i : parts[lift.part].nodes) { push(i, f * (nodes[i].mass / sum)); e_.work += dot(f, vel[i]) * nodes[i].mass / sum * dt; }
  }
  const double since = time - g.firedAt;  // back at once, and slowly forward again
  lift.shift = g.firedAt < 0 || since > 0.9 ? 0 : -kSlide * (since < 0.05 ? std::sin(since / 0.05 * M_PI / 2) : 0.5 + 0.5 * std::cos((since - 0.05) / 0.85 * M_PI));
}

// Beams whose length a motor sets: as long as the two places are apart at its present angle.
void World::motorForces(Car& c, double dt) {
  for (Motor& m : c.motors) {
    const bool still = m.angle == m.was && m.shift == m.wasShift;
    const Vec3 slide = spun({m.shift, 0, 0}, m.axis, m.angle);
    const double cs = std::cos(m.angle), sn = std::sin(m.angle);
    for (MotorBeam& q : m.beams) {
      Beam& b = beams[q.beam];
      if (!b.alive) continue;
      double pace = 0;
      if (!still) {
        const Vec3 a = q.a * cs + cross(m.axis, q.a) * sn + m.axis * (dot(m.axis, q.a) * (1 - cs)) + slide;
        const double wanted = length(a - q.b) - q.length; pace = (wanted - b.actuation) / dt; b.actuation = wanted;
      }
      const Vec3 d = pos[b.b] - pos[b.a];
      const double len = length(d), inv = 1 / len;
      double f = b.stiffness * (len - b.restLength - b.actuation);
      if (std::fabs(f) > b.yieldForce) {
        const double sign = f > 0 ? 1 : -1, slip = (std::fabs(f) - b.yieldForce) / b.stiffness;
        b.restLength += sign * slip; b.strain += slip / b.originalLength; f = sign * b.yieldForce; e_.plastic += b.yieldForce * slip;
      }
      if (std::fabs(len - b.actuation - b.originalLength) > b.maxStretch) { breakBeam(b); continue; }
      const double rate = dot(vel[b.b] - vel[b.a], d) * inv - pace, fd = b.damping * rate;
      e_.damping += fd * rate * dt; e_.work -= (f + fd) * pace * dt;
      const Vec3 push1 = d * ((f + fd) * inv);
      push(b.a, push1); push(b.b, push1 * -1);
    }
    m.was = m.angle; m.wasShift = m.shift;
  }
}

void World::note(int kind, Vec3 at, Vec3 way) { shots.push_back({time, kind, at, way}); shotCount++; if (shots.size() > 48) shots.erase(shots.begin()); }

void World::fire(Car& car) {
  Gun& g = car.gun; const Kind& k = kKinds[g.kind];
  const Vec3 way = unit(pos[g.front] - pos[g.back]);
  g.reload = kReload; g.firedAt = time; g.kick = kKick; g.push = way * (-k.mass * k.speed * k.gas);
  shells.push_back({pos[g.back], way * k.speed + vel[g.front], g.kind, int(&car - cars.data()), time});
  note(g.kind, pos[g.front], way);
}

/** What lies first on the way from a to b. `out`: a car that is left out, -2: all of them. */
World::Met World::trace(Vec3 a, Vec3 b, int out) const {
  const bool noCars = out == -2;
  Met m; const Vec3 d = b - a;
  auto take = [&](double u, int what, int index, Vec3 n) { if (u >= 0 && u <= 1 && u < m.u) { m.u = u; m.what = what; m.index = index; m.n = n; } };
  auto height = [&](Vec3 p) { return terrain ? terrain->at(p.x, p.y).height : yard && yard->covers(p.x, p.y, 0) ? yard->at(p.x, p.y).height : 0.0; };
  if (terrain || yard || b.z <= 0) for (int i = 1, n = std::max(1, int(length(d) / 1.5)); i <= n; i++) {
    double lo = double(i - 1) / n, hi = double(i) / n; const Vec3 p = a + d * hi;
    if (p.z > height(p)) continue;
    for (int k = 0; k < 12; k++) { const double u = 0.5 * (lo + hi); const Vec3 q = a + d * u; (q.z > height(q) ? lo : hi) = u; }
    const Vec3 at = a + d * hi; take(hi, 1, 0, terrain ? terrain->at(at.x, at.y).up : yard && yard->covers(at.x, at.y, 0) ? yard->at(at.x, at.y).up : Vec3{0, 0, 1});
    break;
  }
  for (size_t i = 0; i < solids.size(); i++) {
    double in = 0, away = 1; Vec3 n{};
    bool miss = false;
    for (const Face& f : solids[i].faces) {
      const double s = dot(f.n, a) - f.d, e = dot(f.n, d);
      if (std::fabs(e) < 1e-12) { if (s > 0) miss = true; continue; }
      const double u = -s / e;
      if (e < 0) { if (u > in) { in = u; n = f.n; } } else away = std::min(away, u);
    }
    if (!miss && in < away && in > 0 && a.z + d.z * in > -0.1) take(in, 2, int(i), n);
  }
  auto pole = [&](double x, double y, double r, double top, int what, int index) {
    const double ox = a.x - x, oy = a.y - y, A = d.x * d.x + d.y * d.y, B = ox * d.x + oy * d.y, C = ox * ox + oy * oy - r * r, D = B * B - A * C;
    if (D <= 0 || A < 1e-12 || C < 0) return;
    const double u = (-B - std::sqrt(D)) / A;
    if (a.z + d.z * u < top) take(u, what, index, unit({ox + d.x * u, oy + d.y * u, 0}));
  };
  if (terrain) {
    const Terrain& t = *terrain; auto to = [&](double v) { return std::clamp(int(std::floor((v + t.half) / t.treeCell)), 0, t.treeSide - 1); };
    for (int j = to(std::min(a.y, b.y) - 1); j <= to(std::max(a.y, b.y) + 1); j++) for (int i = to(std::min(a.x, b.x) - 1); i <= to(std::max(a.x, b.x) + 1); i++)
      if (const float* o = &t.trees[(j * t.treeSide + i) * 3]; o[2] > 0) pole(o[0], o[1], o[2], t.at(o[0], o[1]).height + 7, 6, i);
  } else for (size_t i = 0; i < poles.size(); i++) pole(poles[i].x, poles[i].y, poles[i].radius, 3, 3, int(i));
  for (size_t i = 0; i < pieces.size(); i++) {
    if (pieces[i].inside >= 0) continue;
    const Piece& p = pieces[i]; double in = 0, away = 1; int side = -1; bool miss = false;
    const double h[3] = {p.half.x, p.half.y, p.half.z};
    for (int k = 0; k < 3 && !miss; k++) {
      const double s = dot(a - p.at, p.axis[k]), e = dot(d, p.axis[k]);
      if (std::fabs(e) < 1e-12) { miss = std::fabs(s) > h[k]; continue; }
      const double u = (-std::copysign(h[k], e) - s) / e, w = (std::copysign(h[k], e) - s) / e;
      if (u > in) { in = u; side = k; }
      away = std::min(away, w);
    }
    if (!miss && side >= 0 && in < away) take(in, 4, int(i), p.axis[side] * (dot(d, p.axis[side]) > 0 ? -1 : 1));
  }
  const Vec3 lo{std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}, hi{std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)};
  auto near = [&](const Box& o) { return lo.x < o.hi.x + 0.3 && hi.x > o.lo.x - 0.3 && lo.y < o.hi.y + 0.3 && hi.y > o.lo.y - 0.3 && lo.z < o.hi.z + 0.3 && hi.z > o.lo.z - 0.3; };
  if (noCars) return m;
  for (size_t k = 0; k < cars.size(); k++) if (int(k) != out && near(cars[k].bounds)) for (int q = cars[k].body; q < cars[k].endPart; q++) if (near(parts[q].bounds)) for (int t : parts[q].surface) {
    const Vec3 p = pos[triangles[t].a], e = pos[triangles[t].b] - p, f = pos[triangles[t].c] - p, h = cross(d, f);
    const double det = dot(e, h); if (std::fabs(det) < 1e-12) continue;
    const Vec3 s = a - p, w = cross(s, e); const double u = dot(s, h) / det, v = dot(d, w) / det, at = dot(f, w) / det;
    if (u < 0 || v < 0 || u + v > 1 || at >= m.u) continue;
    const Vec3 n = unit(cross(e, f)); take(at, 5, t, det > 0 ? n : n * -1);
  }
  // The wheels of a tank are no part of its metal skin: without this a shell would fly through them, below the hull.
  for (size_t k = 0; k < cars.size(); k++) if (int(k) != out && cars[k].tracked && near(cars[k].bounds)) for (size_t q = 0; q < cars[k].wheels.size(); q++) {
    const Wheel& w = cars[k].wheels[q]; const auto& skin = parts[cars[k].tracks[q % 2].part].surface; if (skin.empty()) continue;
    const Vec3 n = unit(pos[w.left] - pos[w.right]); const double e = dot(n, d); if (std::fabs(e) < 1e-9) continue;
    for (int i : {w.left, w.right}) { const double u = dot(n, pos[i] - a) / e; if (u > 0 && u < m.u && length(a + d * u - pos[i]) < w.radius) take(u, 5, skin[0], e > 0 ? n * -1 : n); }
  }
  return m;
}

/** Where a shell fired now would come down or hit. */
World::Met World::aimed(const Car& car, Vec3& at) const {
  const Gun& g = car.gun; const Kind& k = kKinds[g.kind]; const double dt = 0.003;
  Vec3 p = pos[g.back], v = unit(pos[g.front] - pos[g.back]) * k.speed + vel[g.front]; const int own = int(&car - cars.data());
  for (int i = 0; i < 1300; i++) {
    v.z -= kGravity * dt; v = v * (1 - k.drag * length(v) * dt);
    const Vec3 q = p + v * dt; const Met m = trace(p, q, own);
    if (m.what) { at = p + (q - p) * m.u; return m; }
    p = q;
  }
  at = p; return {};
}

// A push on a car from a shell: speeds change at once, as it is over within a step.
void World::kicked(Car& c, Vec3 at, Vec3 gained) {
  c.asleep = false; c.stillFor = 0;
  feel(c, gained * (1 / stepDt_), at);
}
void World::shove(int node, Vec3 dv) { const double m = nodes[node].mass; e_.work += m * (dot(vel[node], dv) + 0.5 * dot(dv, dv)); vel[node] = vel[node] + dv; }

// What a shell has torn off flies like the crumpled metal it is, against the air, and then lies still. Without this it would go on for 150 m, and
// a wreck would never come to rest. Called with every search for contacts.
void World::slowScraps(Car& c) {
  const Vec3 mid = (pos[c.frameFront] + pos[c.frameBack]) * 0.5; const double steps = 10 * stepDt_;
  const bool still = time > c.blastedAt + 1 && length(vel[c.frameFront] + vel[c.frameBack]) < 0.4;  // a point that hangs on two beams would swing for minutes
  for (int i = c.firstNode; i < c.endNode; i++) {
    const Vec3 d = pos[i] - mid; const double v = length(vel[i]); const bool scrap = dot(d, d) > 16;
    if (!scrap && !still) continue;
    const double slower = std::min(0.5, steps * ((scrap ? 0.1 + 0.014 * v : 0) + ((scrap ? v < 2 && std::fabs(vel[i].z) < 0.3 : still) ? 4 : 0)));
    e_.damping += 0.5 * nodes[i].mass * v * v * (1 - (1 - slower) * (1 - slower)); vel[i] = vel[i] * (1 - slower);
  }
}

void World::tear(Bond& b) { for (int i = 0; i < 4; i++) if (b.whole >> i & 1) { b.whole &= ~(1 << i); b.held--; torn++; } rouse(pieces[b.a]); if (b.b >= 0) rouse(pieces[b.b]); }

// The pressure and the splinters take their time, see blast.cpp. Right at the shell everything happens at once.
void World::burst(Vec3 at, Vec3 axis, double strength) {
  startBlast(at, axis, strength);
  for (Car& c : cars) {
    const Box& o = c.bounds;
    if (at.x < o.lo.x - kReach || at.x > o.hi.x + kReach || at.y < o.lo.y - kReach || at.y > o.hi.y + kReach || at.z > o.hi.z + kReach || at.z < o.lo.z - kReach) continue;
    const double close = c.tracked ? 0 : 0.6 / std::pow(c.heft, 0.2), joints = 2.2 * close;
    for (int i = c.firstBeam; i < c.endBeam; i++) if (beams[i].alive) {
      const Beam& b = beams[i]; const double r = length((pos[b.a] + pos[b.b]) * 0.5 - at);
      if (r < close || (b.joint >= 0 && r < joints)) breakBeam(beams[i]);
    }
    for (int q = c.body; q < c.endPart; q++) if (parts[q].isBlock) { Vec3 mid{}; for (int i : parts[q].nodes) mid = mid + pos[i] * (1.0 / parts[q].nodes.size()); if (length(mid - at) < 1.3 && c.heft < 10) c.dead = true; }
    breakTracks(c, at, 0.8);
  }
  for (Piece& p : pieces) {
    const Vec3 d = p.at - at; const double r = length(d); if (r > kReach) continue;
    const double u = r / 1.3, dv = strength * 0.8 / (1 + u * u) * std::min(1.0, 40 / p.mass);
    if (dv < 0.1) continue;
    if (p.inside >= 0) continue;
    rouse(p); const Vec3 was = p.speed; p.speed = p.speed + unit(d + Vec3{0, 0, 0.25 * r}) * dv;
    e_.work += 0.5 * p.mass * (dot(p.speed, p.speed) - dot(was, was));
    if (r < 2.2) for (int b : p.bonds) tear(bonds[b]);
  }
}

void World::breakTracks(Car& c, Vec3 at, double reach) {
  if (c.tracked) for (int s = 0; s < 2; s++) if (!c.tracks[s].broken) for (int i : parts[c.tracks[s].part].nodes) if (length(pos[i] - at) < reach) { c.tracks[s].broken = true; note(8 + s, pos[i], {}); break; }
}

/** The ammunition of a tank goes up: the turret is thrown off. */
void World::cookOff(Car& c) {
  if (c.dead) return;
  c.dead = true;
  const Vec3 up = unit(cross(pos[c.frameFront] - pos[c.frameBack], pos[c.wheels[0].mountA] - pos[c.wheels[1].mountA]));
  Vec3 mid{}, gained{}; double sum = 0;
  if (!c.motors.empty()) {
    const int first = c.motors[0].part, gun = c.motors[1].part;
    for (MotorBeam& q : c.motors[0].beams) if (beams[q.beam].alive) breakBeam(beams[q.beam]);
    for (int p : {first, gun}) for (int i : parts[p].nodes) { mid = mid + pos[i] * nodes[i].mass; sum += nodes[i].mass; }
    mid = mid * (1 / sum);
    for (int p : {first, gun}) for (int i : parts[p].nodes) { const Vec3 dv = up * 9.5 + Vec3{0.8, 1.1, 0} + cross({0.9, -1.3, 0.3}, pos[i] - mid); shove(i, dv); gained = gained + dv * nodes[i].mass; }
    for (int i : parts[c.body].nodes) if (const Vec3 d = pos[i] - mid; length(d) < 2.4) { const Vec3 dv = unit(d) * (4.5 * (1 - length(d) / 2.4)); shove(i, dv); gained = gained + dv * nodes[i].mass; }
  } else mid = (pos[c.frameFront] + pos[c.frameBack]) * 0.5;
  kicked(c, mid, gained);
  note(6, mid - up * 0.6, up);
}

/** An armor-piercing shell meets metal. False: it stops there. */
bool World::pierce(Shell& s, Vec3 at, int triangle, Vec3 n) {
  const Kind& k = kKinds[s.kind]; const Triangle& t = triangles[triangle]; Car& c = cars[carOf_[t.a]];
  const double speed = length(s.v), energy = 0.5 * k.mass * speed * speed; const Vec3 way = s.v * (1 / speed); const double square = std::fabs(dot(way, n));
  double cost = kSheet * std::sqrt(c.heft) / std::max(square, 0.3); bool through = true, bounced = false;
  if (c.tracked) {  // steel plates: thick in front, thin at the sides, the rear and the top
    const Part& p = parts[partOf_[t.a]]; const bool turret = !c.motors.empty() && partOf_[t.a] == c.motors[0].part, gun = !c.motors.empty() && partOf_[t.a] == c.motors[1].part;
    const Vec3 ahead = turret || gun ? unit(pos[c.gun.front] - pos[c.gun.back]) : unit(pos[c.frameFront] - pos[c.frameBack]), up{0, 0, 1};
    const double front = dot(n, ahead);
    const bool sloped = !turret && !gun && front > 0.05 && dot(at - (pos[c.frameFront] + pos[c.frameBack]) * 0.5, ahead) > 1.6;  // the plate in front of the driver
    const double thick = sideOf(t.a) >= 0 ? 0.03 : gun ? 0.12 : sloped ? 0.3 : front > 0.35 ? (turret ? 0.75 : 0.6) : front < -0.5 ? 0.04 : dot(n, up) > 0.7 ? 0.04 : turret ? 0.14 : 0.08;
    const double steel = thick / std::max(square, 0.15), can = kPierces * (speed / k.speed) * (speed / k.speed);
    bounced = square < (sloped ? 0.45 : 0.24) && thick > 0.05; through = !bounced && steel < can && !p.isBlock;
    cost = through ? energy * steel / can : energy;
    if (sideOf(t.a) >= 0) breakTracks(c, at, 0.75);
  }
  // Its energy goes into the metal around the hole. That moves a whole car surprisingly little.
  const double left = std::max(0.0, energy - cost), after = std::sqrt(2 * left / k.mass), given = bounced ? 1.2 * k.mass * speed * square : k.mass * (speed - (through ? after : 0));
  const Vec3 pushed = (bounced ? n * -1 : way) * given; double sum = 0; const double wide = c.tracked ? 0.9 : 0.42;
  for (int i = c.firstNode; i < c.endNode; i++) if (const double r = length(pos[i] - at); r < wide) sum += nodes[i].mass * (1 - r / wide);
  const double dv = std::min(kKickedMost, given / std::max(sum, 1.0)); Vec3 gained{};
  for (int i = c.firstNode; i < c.endNode; i++) if (const double r = length(pos[i] - at); r < wide) { const Vec3 v = unit(pushed) * (dv * (1 - r / wide)); shove(i, v); gained = gained + v * nodes[i].mass; }
  kicked(c, at, gained);
  if (!c.tracked) for (int i = c.firstBeam; i < c.endBeam; i++) if (Beam& b = beams[i]; b.alive) {
    const Vec3 mid = (pos[b.a] + pos[b.b]) * 0.5 - at; const double along = dot(mid, way);
    if (std::fabs(along) < 0.4 && length(mid - way * along) < kHole) breakBeam(b);
  }
  if (through) for (int q = c.body; q < c.endPart; q++) if (parts[q].isBlock) {
    Vec3 mid{}; for (int i : parts[q].nodes) mid = mid + pos[i] * (1.0 / parts[q].nodes.size());
    const Vec3 d = mid - at; const double along = dot(d, way);
    if (along > 0 && along < 5 && length(d - way * along) < 0.55) c.dead = true;
  }
  if (c.tracked && through && !c.motors.empty()) {  // the shells it carries lie below the turret
    Vec3 mid{}; int count = 0; for (const MotorBeam& q : c.motors[0].beams) { mid = mid + pos[beams[q.beam].b]; count++; }
    mid = mid * (1.0 / count); const Vec3 d = mid - at; const double along = dot(d, way);
    if (along > -0.5 && length(d - way * along) < 1.15 && left > 0) cookOff(c);
  }
  note(bounced ? 4 : through ? 3 : 10, at, bounced ? way - n * (2 * dot(way, n)) : way * -1);
  mark(triangle, at, way, bounced ? 0.06 : c.tracked ? 0.045 : 0.04, !through ? 2 : dot(way, cross(pos[t.b] - pos[t.a], pos[t.c] - pos[t.a])) > 0 ? 1 : 0, nullptr, time);
  if (bounced) { s.v = (s.v - n * (2 * dot(s.v, n))) * 0.55; return true; }
  if (!through || after < 150) return false;
  s.v = way * after;
  return true;
}

void World::stepShells(double dt) {
  for (Shell& s : shells) {
    const Kind& k = kKinds[s.kind];
    s.v.z -= kGravity * dt; s.v = s.v * (1 - k.drag * length(s.v) * dt);
    double left = dt;
    for (int round = 0; round < 8 && left > 1e-9 && !s.gone; round++) {
      const Vec3 to = s.at + s.v * left; const Met m = trace(s.at, to, time - s.born < 0.03 ? s.owner : -1);
      if (!m.what) { s.at = to; break; }
      const Vec3 hit = s.at + (to - s.at) * m.u, way = unit(s.v); left *= 1 - m.u;
      if (s.kind == 0) {  // goes off as soon as it meets anything: a little inside, if that is a car
        const Vec3 at = hit + (m.what == 5 && cars[carOf_[triangles[m.index].a]].heft < 10 ? way * 0.35 : m.n * 0.1);
        note(m.what == 1 ? 7 : 2, at, m.n); s.gone = true;
        if (m.what == 5) mark(m.index, hit, way, cars[carOf_[triangles[m.index].a]].tracked ? 0.16 : 0.11, cars[carOf_[triangles[m.index].a]].tracked ? 2 : 0, nullptr, time);
        burst(at, way, 38);
        continue;
      }
      s.at = hit + way * 0.003;
      if (m.what == 5) { if (!pierce(s, hit, m.index, m.n)) s.gone = true; else if (dot(s.v, way) < 0.9 * length(s.v)) s.at = hit + m.n * 0.01; continue; }
      if (m.what == 4) {
        Piece& p = pieces[m.index]; rouse(p); for (int b : p.bonds) tear(bonds[b]);
        const double speed = length(s.v), after = std::sqrt(std::max(0.0, speed * speed - 2 * 1.5e5 / k.mass)), dv = std::min(35.0, k.mass * (speed - after) / p.mass + 4); const Vec3 was = p.speed;
        p.speed = p.speed + way * dv; e_.work += 0.5 * p.mass * (dot(p.speed, p.speed) - dot(was, was));
        note(5, hit, m.n); if (after < 150) s.gone = true; else s.v = way * after;
        continue;
      }
      const double square = -dot(way, m.n);
      if (square < 0.14 && m.what < 3) { s.v = (s.v - m.n * (2 * dot(s.v, m.n))) * 0.6; s.at = hit + m.n * 0.02; note(m.what == 1 ? 5 : 4, hit, m.n); }
      else { note(5, hit, m.n); s.gone = true; }
    }
    if (time - s.born > kLives || s.at.z < -200) s.gone = true;
  }
  shells.erase(std::remove_if(shells.begin(), shells.end(), [](const Shell& s) { return s.gone; }), shells.end());
}
