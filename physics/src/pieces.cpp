// Breakable obstacles: solid pieces (bricks, planks, posts) held together, and to the ground, by bonds that tear.
// A piece meets cars both ways, as two cars do: the car's nodes against the piece, and points on the piece against the car's surface.
#include "pieces.h"

namespace {
constexpr double kGravity = 9.81;
constexpr double kBondRate = 4e6;       // (rad/s)^2: as stiff as the time step can follow
constexpr double kGapNode = 0.2;        // a tire is met this far from the middle of its wheel
constexpr double kDeepest = 0.35;       // a car node farther in than this is let go
constexpr double kCarPerKg = 2e5, kMostStiff = 6e5, kCarDeepest = 0.45, kSheetDeepest = 0.2, kFacing = 0.2;
constexpr double kRub = 0.45;           // friction of a piece on anything
constexpr double kSteelRub = 0.22;      // but of a guardrail's smooth beam on paint
constexpr double kGroundPerKg = 4.5e5, kMostGround = 4e5, kGroundDamp = 500;
constexpr double kStillSpeed = 0.06, kStillFor = 0.4, kRouse = 0.12;  // m/s and s: when a piece may rest, and how fast a neighbour must move to rouse it
constexpr double kFastSpin = 70;         // rad/s; a plank hit at its end could spin faster than the time step can follow
constexpr double kAir = 0.7, kSpinLoss = 0.4, kRollLoss = 1.5;  // air drag (half its density times a blunt shape's factor), and the share of its spin a piece loses per second, in the air and on the ground
constexpr unsigned kEvery = 10;         // steps between two searches for what is near, as for the cars

}  // namespace

void orient(Piece& p) {
  double x = p.turn[0], y = p.turn[1], z = p.turn[2], w = p.turn[3];
  p.axis[0] = {1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)};
  p.axis[1] = {2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)};
  p.axis[2] = {2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)};
  Vec3 h{};
  for (int i = 0; i < 3; i++) { double s = i == 0 ? p.half.x : i == 1 ? p.half.y : p.half.z; h = h + Vec3{std::fabs(p.axis[i].x), std::fabs(p.axis[i].y), std::fabs(p.axis[i].z)} * s; }
  if (p.skin > 0) h = h + Vec3{p.skin, p.skin, p.skin};
  p.box = {p.at - h, p.at + h};
}
// How easily a push at this place (own axes) moves it, 1/kg, in the worst direction.
double ease(const Piece& p, Vec3 r) {
  const Vec3 i = p.inertia;
  return 1 / p.mass + std::max({r.y * r.y / i.z + r.z * r.z / i.y, r.x * r.x / i.z + r.z * r.z / i.x, r.x * r.x / i.y + r.y * r.y / i.x});
}
namespace {
bool isNear(const Box& a, const Box& b, double m) {
  return a.lo.x < b.hi.x + m && b.lo.x < a.hi.x + m && a.lo.y < b.hi.y + m && b.lo.y < a.hi.y + m && a.lo.z < b.hi.z + m && b.lo.z < a.hi.z + m;
}
bool within(const Box& b, Vec3 p, double m) {
  return p.x > b.lo.x - m && p.x < b.hi.x + m && p.y > b.lo.y - m && p.y < b.hi.y + m && p.z > b.lo.z - m && p.z < b.hi.z + m;
}
// Distance of a point (own axes) from the surface, below 0 inside, and the way out. Inside, `side` keeps the way it came from: 1-3 along x, y, z; negative the other way.
// A concrete barrier is wide at its foot and slim above: the corners of its right half, from the ground up, counted from its middle of mass (see breakable.ts).
constexpr double kFoot = 0.298, kConcrete[][2] = {{0.305, 0}, {0.305, 0.075}, {0.127, 0.33}, {0.075, 0.81}, {0, 0.81}};
double outsideConcrete(const Piece& p, Vec3 l, Vec3& out) {
  const double x = std::fabs(l.x), z = l.z + kFoot, s = l.x < 0 ? -1 : 1;
  double best = 1e9, nx = 1, nz = 0;
  for (int i = 0; i < 4; i++) {
    const double ax = kConcrete[i][0], az = kConcrete[i][1], dx = kConcrete[i + 1][0] - ax, dz = kConcrete[i + 1][1] - az;
    const double t = std::clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0.0, 1.0), ox = x - ax - dx * t, oz = z - az - dz * t, r = ox * ox + oz * oz;
    if (r < best) { best = r; const double l1 = std::hypot(dx, dz); nx = dz / l1; nz = -dx / l1; if (r > 1e-12 && ox * nx + oz * nz > 0) { const double q = std::sqrt(r); nx = ox / q; nz = oz / q; } }
  }
  const double face = (z > 0 && z < 0.81 && x < kConcrete[0][0] - (z < 0.075 ? 0 : z < 0.33 ? (z - 0.075) * 0.698 : 0.178 + (z - 0.33) * 0.1083) ? -1 : 1) * std::sqrt(best);
  const double end = std::fabs(l.y) - p.half.y; const bool open = p.ends & (l.y < 0 ? 1 : 2);
  const Vec3 across{s * nx, 0, nz}, on{0, l.y < 0 ? -1.0 : 1.0, 0};
  if (end > 0) { if (!open) return 1; if (face <= 0) { out = on; return end; } const double d = std::hypot(end, face); out = across * (face / d) + on * (end / d); return d; }
  if (open && end > face && face < 0) { out = on; return end; }
  out = across; return face;
}
double outside(const Piece& p, Vec3 l, Vec3& out, int& side) {
  if (p.form == 2) return outsideConcrete(p, l, out);
  if (p.form == 1) {  // the ends of a rail's pieces lie against each other: nothing can hit those in between
    const double end = std::fabs(l.y) - p.half.y; const bool open = p.ends & (l.y < 0 ? 1 : 2);
    if (!open) {
      if (end > 0.02) return 1;
      const double qx = std::fabs(l.x) - p.half.x, qz = std::fabs(l.z) - p.half.z, sx = l.x < 0 ? -1 : 1, sz = l.z < 0 ? -1 : 1;
      if (qx > 0 || qz > 0) { const Vec3 d{std::max(qx, 0.0) * sx, 0, std::max(qz, 0.0) * sz}; const double r = length(d); if (side == 0 || std::abs(side) == 2 || (std::abs(side) == 1 ? qx : qz) > 0) side = qx > qz ? (sx < 0 ? -1 : 1) : (sz < 0 ? -3 : 3); out = d * (1 / r); return r; }
      if (side == 0 || std::abs(side) == 2) side = qx > qz ? (sx < 0 ? -1 : 1) : (sz < 0 ? -3 : 3);
      const double way = side < 0 ? -1 : 1; if (std::abs(side) == 1) { out = {way, 0, 0}; return way * l.x - p.half.x; } out = {0, 0, way}; return way * l.z - p.half.z;
    }
  }
  if (p.round) {
    double r = std::hypot(l.x, l.y), a = r - p.half.x, b = std::fabs(l.z) - p.half.z;
    Vec3 way = r > 1e-9 ? Vec3{l.x / r, l.y / r, 0} : Vec3{1, 0, 0}, up{0, 0, l.z < 0 ? -1.0 : 1.0};
    if (a > 0 && b > 0) { double d = std::hypot(a, b); out = way * (a / d) + up * (b / d); return d; }
    if (a > b) { out = way; return a; }
    out = up; return b;
  }
  double q[3] = {std::fabs(l.x) - p.half.x, std::fabs(l.y) - p.half.y, std::fabs(l.z) - p.half.z}, s[3] = {l.x < 0 ? -1.0 : 1.0, l.y < 0 ? -1.0 : 1.0, l.z < 0 ? -1.0 : 1.0};
  if (q[0] > 0 || q[1] > 0 || q[2] > 0) {
    Vec3 d{std::max(q[0], 0.0) * s[0], std::max(q[1], 0.0) * s[1], std::max(q[2], 0.0) * s[2]};
    double r = length(d);
    int k = q[0] > q[1] ? (q[0] > q[2] ? 0 : 2) : (q[1] > q[2] ? 1 : 2);
    if (side == 0 || q[std::abs(side) - 1] > 0) side = s[k] < 0 ? -(k + 1) : k + 1;
    out = d * (1 / r);
    return r;
  }
  if (side == 0) { int k = q[0] > q[1] ? (q[0] > q[2] ? 0 : 2) : (q[1] > q[2] ? 1 : 2); side = s[k] < 0 ? -(k + 1) : k + 1; }
  int k = std::abs(side) - 1; double way = side < 0 ? -1 : 1, v = k == 0 ? l.x : k == 1 ? l.y : l.z, h = k == 0 ? p.half.x : k == 1 ? p.half.y : p.half.z;
  out = k == 0 ? Vec3{way, 0, 0} : k == 1 ? Vec3{0, way, 0} : Vec3{0, 0, way};
  return way * v - h;
}
}  // namespace

int World::addPiece(Vec3 at, Vec3 half, double yaw, double mass, bool round) {
  Piece p;
  p.at = p.start = at; p.half = half; p.mass = mass; p.round = round;
  p.turn[2] = std::sin(yaw / 2); p.turn[3] = std::cos(yaw / 2);
  // Very slim pieces count as a little thicker, or they would spin faster than the time step can follow.
  double x = std::max(half.x, 0.07), y = std::max(half.y, 0.07), z = std::max(half.z, 0.07);
  p.inertia = round ? Vec3{mass * (x * x / 4 + z * z / 3), mass * (x * x / 4 + z * z / 3), mass * x * x / 2} : Vec3{mass * (y * y + z * z) / 3, mass * (x * x + z * z) / 3, mass * (x * x + y * y) / 3};
  p.share = mass; orient(p);
  if (groups.empty() || !(terrain && terrain->fineSide)) makeProbes(p);  // those of a whole city's things are only worked out once something comes near
  pieces.push_back(p);
  return int(pieces.size()) - 1;
}

/** The points of a piece that touch other things. */
void World::makeProbes(Piece& p) {
  const Vec3 half = p.half; const bool round = p.round; const double mass = p.mass;
  p.firstProbe = int(probes_.size());
  auto put = [&](Vec3 l, double r) { Probe o; o.at = l; o.radius = r; probes_.push_back(o); };
  auto count = [](double h) { return h < 0.02 ? 1 : std::max(2, int(std::ceil(h * 2 / 0.32)) + 1); };
  auto place = [](double h, int i, int n) { return n == 1 ? 0 : -h + 2 * h * i / (n - 1); };
  if (round && half.x > 0.12) {  // barrel: three rings
    for (int j = -1; j <= 1; j++) for (int i = 0; i < 10; i++) put({half.x * std::cos(i * M_PI / 5), half.x * std::sin(i * M_PI / 5), j * half.z}, 0);
  } else if (double t = std::min({half.x, half.y, half.z}); t < 0.075) {  // post, plank or panel: points inside, as far from the surface as it is thick
    int a = count(half.x - t), b = count(half.y - t), c = count(half.z - t);
    for (int i = 0; i < a; i++) for (int j = 0; j < b; j++) for (int k = 0; k < c; k++) put({place(half.x - t, i, a), place(half.y - t, j, b), place(half.z - t, k, c)}, t);
  } else {  // block: along its edges
    int n[3] = {count(half.x), count(half.y), count(half.z)};
    for (int i = 0; i < n[0]; i++) for (int j = 0; j < n[1]; j++) for (int k = 0; k < n[2]; k++) {
      int edges = (i == 0 || i == n[0] - 1) + (j == 0 || j == n[1] - 1) + (k == 0 || k == n[2] - 1);
      if (edges >= 2) put({place(half.x, i, n[0]), place(half.y, j, n[1]), place(half.z, k, n[2])}, 0);
    }
  }
  p.endProbe = int(probes_.size());
  p.share = mass / (p.endProbe - p.firstProbe);
  for (int i = p.firstProbe; i < p.endProbe; i++) probes_[i].light = 1 / ease(p, probes_[i].at);
}

void World::addBond(int a, int b, Vec3 at, Vec3 u, Vec3 v, double strength) {
  Bond o;
  o.a = a; o.b = b; o.strength = strength;
  const Piece& p = pieces[a];
  o.across = local(p, unit(cross(u, v)));
  Vec3 away = b < 0 ? Vec3{0, 0, -1} : pieces[b].at - p.at;
  if (dot(turned(p, o.across), away) < 0) o.across = o.across * -1;
  for (int i = 0; i < 4; i++) {
    Vec3 w = at + u * (i & 1 ? 1 : -1) + v * (i & 2 ? 1 : -1);
    o.onA[i] = local(p, w - p.at); o.onB[i] = b < 0 ? w : local(pieces[b], w - pieces[b].at);
  }
  pieces[a].bonds.push_back(int(bonds.size()));
  if (b >= 0) pieces[b].bonds.push_back(int(bonds.size()));
  bonds.push_back(o);
}

void World::startPieces() {
  startDummies();
  for (size_t k = 0; k < groups.size(); k++) {
    Group& g = groups[k]; const bool last = k + 1 == groups.size();
    g.endPiece = last ? int(pieces.size()) : groups[k + 1].piece; g.endBond = last ? int(bonds.size()) : groups[k + 1].bond; g.endJoint = last ? int(joints.size()) : groups[k + 1].joint;
    for (int i = g.piece; i < g.endPiece; i++) { const Box& b = pieces[i].box; g.box.lo = {std::min(g.box.lo.x, b.lo.x), std::min(g.box.lo.y, b.lo.y), std::min(g.box.lo.z, b.lo.z)}; g.box.hi = {std::max(g.box.hi.x, b.hi.x), std::max(g.box.hi.y, b.hi.y), std::max(g.box.hi.z, b.hi.z)}; }
    for (const Arm& a : arms) if (a.piece >= g.piece && a.piece < g.endPiece) g.box.hi.z = std::max(g.box.hi.z, a.pivot.z + 2 * pieces[a.piece].half.x);
    if (kMany < int(groups.size())) groupSquares_.put(int(k), g.box.lo.x, g.box.lo.y, g.box.hi.x, g.box.hi.y);
  }
  std::vector<double> sum(pieces.size());
  for (const Bond& o : bonds) for (int i = 0; i < 4; i++) { sum[o.a] += ease(pieces[o.a], o.onA[i]); if (o.b >= 0) sum[o.b] += ease(pieces[o.b], o.onB[i]); }
  for (const Joint& j : joints) { if (j.a >= 0) sum[j.a] += ease(pieces[j.a], j.onA); sum[j.b] += ease(pieces[j.b], j.onB); }
  for (Bond& o : bonds) {
    double most = std::max(sum[o.a], o.b >= 0 ? sum[o.b] : 0);
    o.k = 0.5 * kBondRate / most; o.c = 300 / most;
  }
  for (size_t i = 0; i < joints.size(); i++) {
    Joint& j = joints[i];
    const double most = std::max(sum[j.b], j.a >= 0 ? sum[j.a] : 0); j.k = 0.5 * kBondRate / most; j.c = (j.metal ? 300 : 900) / most;
    if (j.metal && j.kAlong > 0) j.kAlong = std::max(j.k, std::min(j.kAlong, 1e6 * std::min(pieces[j.b].mass, j.a >= 0 ? pieces[j.a].mass : 1e9)));
    pieces[j.b].joints.push_back(int(i)); if (j.a >= 0) pieces[j.a].joints.push_back(int(i));
  }
}

void World::rouse(Piece& p) {
  const bool slept = p.asleep; p.asleep = false; p.stillFor = 0;
  if (slept && p.dummy >= 0) { const Dummy& d = dummies[p.dummy]; for (int i = d.first; i < d.first + d.count; i++) { pieces[i].asleep = false; pieces[i].stillFor = 0; } }  // someone who stood falls as a whole
}

/** The group a piece belongs to, -1 if it stands for itself. */
int World::groupOf(int piece) const { return int(std::upper_bound(groups.begin(), groups.end(), piece, [](int i, const Group& g) { return i < g.piece; }) - groups.begin()) - 1; }

// Which groups count until the next search: those near a car that is awake, and those with something still moving.
void World::wakeGroups() {
  livePieces_ = {{0, groups.empty() ? int(pieces.size()) : groups[0].piece}}; liveBonds_ = {{0, groups.empty() ? int(bonds.size()) : groups[0].bond}}; liveJoints_ = {{0, groups.empty() ? int(joints.size()) : groups[0].joint}};
  std::vector<int>& list = liveGroups_;  // those of last time, and those near a car, a train or the end of a cable: with many of them, the others need no look
  if (const bool many = kMany < int(groups.size()); many || list.size() != groups.size()) {
    if (many) { for (const Car& c : cars) if (!c.asleep) groupSquares_.gather(c.bounds, 3.5, list); for (const Mover& m : movers) if (m.v.x != 0 || m.v.y != 0) { const Box& b = solids[m.solid].bounds; groupSquares_.gather({b.lo + m.moved, b.hi + m.moved}, 1.5, list); };
      for (const Rope& r : ropes) if (r.held && r.end[1].kind == 2 && r.end[1].index >= groups[0].piece) list.push_back(groupOf(r.end[1].index));
      Squares::once(list); }
    else { list.resize(groups.size()); for (size_t k = 0; k < groups.size(); k++) list[k] = int(k); }
  }
  for (int which : list) {
    Group& g = groups[which];
    const bool was = g.live; g.live = false;
    if (was) for (int i = g.piece; i < g.endPiece; i++) {
      const Piece& p = pieces[i]; if (p.asleep) continue;
      g.live = g.stirred = true;
      g.box.lo = {std::min(g.box.lo.x, p.box.lo.x), std::min(g.box.lo.y, p.box.lo.y), std::min(g.box.lo.z, p.box.lo.z)}; g.box.hi = {std::max(g.box.hi.x, p.box.hi.x), std::max(g.box.hi.y, p.box.hi.y), std::max(g.box.hi.z, p.box.hi.z)};
    }
    if (!was && kMany < int(groups.size())) for (int i = g.piece; i < g.endPiece; i++) if (!pieces[i].asleep) { g.live = g.stirred = true; break; }  // a blast has moved it
    if (!g.live) for (const Car& c : cars) if (!c.asleep && isNear(c.bounds, g.box, 3)) { g.live = true; break; }
    if (!movers.empty() && moverNear(g.box, 1)) { g.live = true; for (int i = g.piece; i < g.endPiece; i++) if (Piece& p = pieces[i]; p.asleep && moverNear(p.box, 0.05)) rouse(p); }
    if (g.live && !was) for (int i = g.piece; i < g.endPiece; i++) if (Piece& p = pieces[i]; p.endProbe == 0) makeProbes(p);
    for (const Rope& r : ropes) if (r.held && r.end[1].kind == 2 && r.end[1].index >= g.piece && r.end[1].index < g.endPiece) g.live = true;
    if (g.live) { livePieces_.push_back({g.piece, g.endPiece}); liveBonds_.push_back({g.bond, g.endBond}); liveJoints_.push_back({g.joint, g.endJoint}); }
    else if (was) for (int i = g.piece; i < g.endPiece; i++) { Piece& p = pieces[i]; p.firstNode = p.endNode = p.firstFace = p.endFace = 0; for (int k = p.firstProbe; k < p.endProbe; k++) { probes_[k].depth = probes_[k].into = 0; probes_[k].met = false; } if (kMany < int(groups.size()) && g.stirred) groupSquares_.put(which, g.box.lo.x, g.box.lo.y, g.box.hi.x, g.box.hi.y); }
  }
  if (kMany < int(groups.size())) list.erase(std::remove_if(list.begin(), list.end(), [&](int k) { return !groups[k].live; }), list.end());
}

// Up to date triangles, and lists of what each piece could touch before the next search.
void World::findPieces() {
  if (pieces.empty()) return;
  wakeGroups(); closeSolids_ = looseSolids_;
  static thread_local std::vector<NearNode> before;
  before.swap(nearNodes_); nearNodes_.clear(); nearFaces_.clear();
  std::vector<bool> ready(parts.size());
  middles_.resize(parts.size());
  auto place = [](Vec3 v) { return f4{float(v.x), float(v.y), float(v.z), 0}; };
  for (size_t k = 0; k < cars.size(); k++) if (!cars[k].asleep) for (const Dummy& d : dummies) if (d.inside && d.car == int(k)) { for (int q = cars[k].body; q < cars[k].endPart; q++) if (!parts[q].surface.empty()) refreshSurface(parts[q]); break; }
  for (const Run r : livePieces_) for (int at = r.from; at < r.to; at++) {
    Piece& p = pieces[at];
    const int oldNode = p.firstNode, oldEnd = p.endNode;
    p.firstNode = int(nearNodes_.size()); p.firstFace = int(nearFaces_.size());
    double fast = p.asleep ? 0 : length(p.speed) + length(p.spin) * length(p.half);
    p.pace = 0;
    if (p.inside >= 0) { p.asleep = cars[p.inside].asleep; if (p.asleep) p.speed = p.spin = {}; else findShell(p); p.endNode = p.firstNode; p.endFace = p.firstFace; continue; }
    int far = -1;  // a car too far away for any of its parts
    for (const Part& q : parts) {
      const Car& c = cars[q.car];
      if (q.car == far || q.car == p.inside || (c.asleep && p.asleep)) continue;
      if (q.isBody && !isNear(c.bounds, p.box, 1 + 1.3 * kEvery * stepDt_ * (fast + 150))) { far = q.car; continue; }
      double closing = length((p.asleep ? Vec3{} : p.speed) - q.speed) + q.spread + (p.asleep ? 0 : length(p.spin) * length(p.half)), margin = 0.03 + 1.3 * kEvery * stepDt_ * closing;
      if (!isNear(q.bounds, p.box, margin + 0.3)) continue;
      p.pace = std::max(p.pace, closing);
      for (int i : q.nodes) if (within(p.box, pos[i], margin + (q.isWheel ? kGapNode : nodes[i].shell))) {
        NearNode n{i, q.isWheel ? kGapNode : nodes[i].shell};
        for (int k = oldNode; k < oldEnd; k++) if (before[k].node == i) { n.held = before[k].held; n.side = before[k].side; n.k = before[k].k; before[k].held = 0; break; }
        nearNodes_.push_back(n);
      }
      if (q.surface.empty()) continue;
      int at = int(&q - parts.data());
      if (!ready[at]) {
        ready[at] = true; refreshSurface(q);
        const Box& b = q.state == PartState::off ? q.bounds : parts[c.body].bounds; middles_[at] = (b.lo + b.hi) * 0.5;
      }
      const f4 wide = f4{1, 1, 1, 1} * float(margin + (q.solid() ? kCarDeepest : kSheetDeepest)), lo = place(p.box.lo) - wide, hi = place(p.box.hi) + wide;
      for (int t : q.surface) if (__builtin_reduce_and((triangles[t].hi > lo) & (triangles[t].lo < hi))) nearFaces_.push_back(t);
    }
    if (!p.asleep && int(solids.size()) > kMany) { found_.clear(); solidSquares_.gather(p.box, 0.5 + 4 * kEvery * stepDt_ * fast, found_); closeSolids_.insert(closeSolids_.end(), found_.begin(), found_.end()); }
    p.endNode = int(nearNodes_.size()); p.endFace = int(nearFaces_.size());
    for (int k = oldNode; k < oldEnd; k++) if (before[k].held > 0) e_.damping += 0.5 * before[k].k * before[k].held * before[k].held;
    for (int i = p.firstProbe; i < p.endProbe; i++) {
      Probe& o = probes_[i]; o.wait = 0;
      if (p.firstFace == p.endFace && o.depth > 0) { e_.damping += 0.5 * o.k * o.depth * o.depth; o.depth = 0; }
    }
    if (p.asleep || p.inside >= 0) continue;
    // Slow and undisturbed: rest.
    p.stillFor = fast < kStillSpeed ? p.stillFor + kEvery * stepDt_ : 0; p.nearly = fast < 6 * kStillSpeed && p.dummy < 0 ? p.nearly + kEvery * stepDt_ : 0;  // one that is wedged in can tremble for ever
    if (p.stillFor > kStillFor || p.nearly > 3) {
      p.nearly = 0;
      e_.damping += 0.5 * p.mass * dot(p.speed, p.speed);
      Vec3 w = local(p, p.spin); e_.damping += 0.5 * (w.x * w.x * p.inertia.x + w.y * w.y * p.inertia.y + w.z * w.z * p.inertia.z);
      p.asleep = true; p.speed = p.spin = {};
    }
  }
  if (int(solids.size()) > kMany) Squares::once(closeSolids_); else { closeSolids_.resize(solids.size()); for (size_t k = 0; k < solids.size(); k++) closeSolids_[k] = int(k); }
  touching_.clear();
  auto bonded = [&](const Piece& p, int j) { if (p.inside != pieces[j].inside || (p.dummy >= 0 && p.dummy == pieces[j].dummy)) return true; for (int b : p.joints) if (joints[b].held && (joints[b].a == j || joints[b].b == j)) return true; for (int b : p.bonds) if (bonds[b].held && (bonds[b].a == j || bonds[b].b == j)) return true; return false; };
  // Of a long guardrail only what is within some metres of a car takes part; the rest holds it as if it were cast in.
  const auto concerns = [&](int j) {
    if (groups.empty() || j < groups[0].piece) return true;
    for (const Car& c : cars) if (!c.asleep && isNear(c.bounds, pieces[j].box, 14)) return true;
    return false;
  };
  for (const Run r : livePieces_) for (int i = r.from; i < r.to; i++) if (Piece& p = pieces[i]; !p.asleep) {
    double fast = length(p.speed) + length(p.spin) * length(p.half);
    if (fast > kRouse && p.inside < 0) for (int b : p.joints) if (joints[b].held) { int j = joints[b].a == i ? joints[b].b : joints[b].a; if (j >= 0 && pieces[j].asleep && concerns(j)) rouse(pieces[j]); }
    if (fast > kRouse) for (int b : p.bonds) if (bonds[b].held) { int j = bonds[b].a == i ? bonds[b].b : bonds[b].a; if (j >= 0 && pieces[j].asleep && concerns(j)) rouse(pieces[j]); }
    for (const Run o : livePieces_) for (int j = o.from; j < o.to; j++) {
      Piece& q = pieces[j];
      if (j == i || (!q.asleep && j < i)) continue;  // each pair once
      double other = q.asleep ? 0 : length(q.speed) + length(q.spin) * length(q.half);
      if (!isNear(p.box, q.box, 0.02 + 1.3 * kEvery * stepDt_ * (fast + other)) || bonded(p, j)) continue;
      touching_.push_back({i, j});
      if (q.asleep && fast > 4 * kRouse && isNear(p.box, q.box, 0.02)) rouse(q);  // it may have been what held the other up
    }
  }
}

bool World::pieceNear(const Box& b, double margin) const {
  for (const Run r : livePieces_) for (int i = r.from; i < r.to; i++) if (const Piece& p = pieces[i]; !p.asleep && p.inside < 0 && length(p.speed) + length(p.spin) * length(p.half) > kStillSpeed && isNear(p.box, b, margin)) return true;  // one that only lies there wakes nobody
  return false;
}

// Push of a contact that stores energy. Its depth may only grow as fast as the two really close in: what appears or vanishes at once adds none.
double World::press(double& held, double depth, double k, double vn, double dt) {
  double expected = std::max(0.0, held - vn * dt);
  depth = std::clamp(depth, 0.0, expected);
  e_.damping += 0.5 * k * (expected * expected - depth * depth);
  held = depth;
  if (depth > 0) e_.contact += 0.5 * k * depth * depth - k * depth * vn * dt;
  return k * depth;
}

void World::pushPiece(Piece& p, Vec3 at, Vec3 f) { p.force = p.force + f; p.moment = p.moment + cross(at - p.at, f); }

// Everything along `n` and across it for a contact with relative speed v; `light` is the smaller mass that is moved.
Vec3 World::rub(Vec3 n, Vec3 v, double normal, double damping, double light, double share, double dt, double grip) {
  double vn = dot(v, n), damp = vn < 0 ? -damping * vn : 0;
  Vec3 t = v - n * vn;
  double speed = length(t), fr = std::min(grip * normal, share * light * speed / dt);
  e_.damping -= damp * vn * dt; e_.friction += fr * speed * dt;
  return n * (normal + damp) - t * (speed > 1e-9 ? fr / speed : 0);
}

// The W of a guardrail's beam hooks into the bodywork: it pushes sideways only and cannot slide up over a bonnet.
void hook(const Piece& p, Vec3& n) {
  if (p.form != 1 || p.at.z - p.ground < 0.3) return;
  double flat = std::hypot(n.x, n.y);
  if (flat > 0.15) n = {n.x / flat, n.y / flat, 0};
}

void World::piecesAndCars(double dt) {
  for (const Run r : livePieces_) for (int i = r.from; i < r.to; i++) {
    Piece& p = pieces[i];
    if (p.firstNode == p.endNode && p.firstFace == p.endFace) continue;
    auto meet = [&](int node, Vec3 at, Vec3 f, Vec3 v) {  // on the piece; one at rest gives way only to a real push, and never to the weight of a car that rests on it
      if (p.asleep && !cars[carOf_[node]].asleep && (length(f) > 0.5 * p.mass * kGravity || dot(v, v) > 0.02)) rouse(p);
      pushPiece(p, at, f);
    };
    for (int i = p.firstNode; i < p.endNode; i++) {  // the car's nodes
      NearNode& o = nearNodes_[i];
      Vec3 at = pos[o.node], l = local(p, at - p.at), n{};
      if (o.held <= 0) o.side = 0;
      const double gap = outside(p, l, n, o.side);
      double depth = tireReach(o.node, turned(p, n), o.reach) - gap;
      if ((depth <= 0 || depth > kDeepest) && o.held <= 0) continue;
      if (depth > kDeepest) depth = 0;
      double light = std::min(nodes[o.node].mass, 1 / ease(p, l));
      if (o.held <= 0) o.k = std::min(kCarPerKg * light, kMostStiff);
      n = turned(p, n);
      if (o.reach != kGapNode) hook(p, n);
      Vec3 v = vel[o.node] - speedAt(p, at);
      double normal = press(o.held, depth, o.k, dot(v, n), dt);
      if (normal <= 0) continue;
      Vec3 f = rub(n, v, normal, std::min(60.0, 130 * light), light, 0.06, dt, p.form == 1 ? kSteelRub : kRub);
      push(o.node, f); meet(o.node, at, f * -1, v);
      feel(cars[carOf_[o.node]], f, at);
    }
    if (p.firstFace == p.endFace) continue;
    const double step = 0.004 + 1.3 * dt * p.pace;
    for (int i = p.firstProbe; i < p.endProbe; i++) {  // points on the piece against the car's surface
      Probe& o = probes_[i];
      if (o.wait > 0) { o.wait--; continue; }
      const Vec3 at = p.at + turned(p, o.at);
      double best = kCarDeepest * kCarDeepest, close = kCarDeepest; bool behind = false; Vec3 away{}, w{}; const Triangle* on = nullptr;
      for (int k = p.firstFace; k < p.endFace; k++) {
        const Triangle& t = triangles[nearFaces_[k]];
        Vec3 a = pos[t.a], b = pos[t.b], c = pos[t.c], off = at - (a + b + c) * (1 / 3.0);
        double far = close + t.size;
        if (dot(off, off) > far * far || dot(t.facing, unit(at - middles_[partOf_[t.a]])) < kFacing) continue;
        bool inside; Vec3 q = nearestOn(at, a, b, c, inside);
        Vec3 d = at - (a * q.x + b * q.y + c * q.z);
        double r2 = dot(d, d);
        if (r2 > best + 1e-9) continue;
        bool back = dot(d, cross(b - a, c - a)) < 0;
        if (back && !inside && !parts[partOf_[t.a]].solid()) continue;  // beside a door or lid, not under it
        behind = r2 < best - 1e-9 ? back : behind && back;
        if (r2 < best) { best = r2; close = std::sqrt(r2); on = &t; away = d; w = q; }
      }
      auto letGo = [&] { e_.damping += 0.5 * o.k * o.depth * o.depth; o.depth = 0; };
      if (!on || best < 1e-14) { if (o.depth > 0) letGo(); if (!on) o.wait = kEvery; continue; }
      double r = std::sqrt(best);
      if (behind && r > (parts[partOf_[on->a]].solid() ? kCarDeepest : kSheetDeepest)) { if (o.depth > 0) letGo(); continue; }
      Vec3 n = away * ((behind ? -1 : 1) / r);
      hook(p, n);
      int id[3] = {on->a, on->b, on->c}; double part[3] = {w.x, w.y, w.z};
      double cover = 0, heavy = 0; Vec3 v = speedAt(p, at);
      for (int j = 0; j < 3; j++) { cover += part[j] * nodes[id[j]].cover; heavy += part[j] * nodes[id[j]].mass; v = v - vel[id[j]] * part[j]; }
      double depth = o.radius + cover - (behind ? -r : r);
      if (depth <= 0 && o.depth <= 0) { o.wait = std::min(int(-depth / step), int(kEvery)); continue; }
      double light = std::min(o.light, heavy);
      if (o.depth <= 0) o.k = std::min(kCarPerKg * light, kMostStiff);
      double normal = press(o.depth, depth, o.k, dot(v, n), dt);
      if (normal <= 0) continue;
      Vec3 f = rub(n, v, normal, std::min(60.0, 130 * light), light, 0.06, dt, p.form == 1 ? kSteelRub : kRub);
      meet(id[0], at, f, v);
      for (int j = 0; j < 3; j++) push(id[j], f * -part[j]);
      feel(cars[carOf_[id[0]]], f * -1, at);
    }
  }
}

void World::pieceForces(double dt) {
  if (pieces.empty()) return;
  piecesAndCars(dt);
  for (const Run r : livePieces_) for (int i = r.from; i < r.to; i++) if (Piece& p = pieces[i]; !p.asleep) {  // the ground, and obstacles that do not move
    p.force.z -= p.mass * kGravity;
    if (p.inside >= 0) continue;
    const double damping = kGroundDamp * p.share;
    double flesh = 0; Vec3 drives{};
    auto firm = [&](Vec3 at, Vec3 n, double depth) {
      const double k = flesh > 0 ? flesh : std::min(kMostGround, kGroundPerKg * p.share);
      Vec3 v = speedAt(p, at) - drives;
      double normal = k * depth, vn = dot(v, n);
      e_.contact += 0.5 * k * depth * depth - normal * vn * dt;
      const Vec3 f = rub(n, v, normal, damping, p.share, 0.3, dt); e_.work += dot(f, drives) * dt;
      pushPiece(p, at, f);
    };
    const bool hilly = terrain || (yard && yard->covers(p.at.x, p.at.y, 0)), low = hilly ? p.box.lo.z < (terrain ? *terrain : *yard).top(p.box.lo.x, p.box.lo.y, p.box.hi.x, p.box.hi.y) + 0.02 : p.box.lo.z < 0.02;
    std::vector<const Solid*>& walls = nearSolids_; walls.clear();
    for (int k : closeSolids_) {
      const Solid& o = solids[k]; bool close = true;
      for (const Face& f : o.faces) if (std::min(f.n.x * p.box.lo.x, f.n.x * p.box.hi.x) + std::min(f.n.y * p.box.lo.y, f.n.y * p.box.hi.y) + std::min(f.n.z * p.box.lo.z, f.n.z * p.box.hi.z) > f.d) { close = false; break; }
      if (close) walls.push_back(&o);
    }
    std::vector<const Pole*>& round = nearPoles_; round.clear();
    for (const Pole& o : poles) if (p.box.lo.x < o.x + o.radius && p.box.hi.x > o.x - o.radius && p.box.lo.y < o.y + o.radius && p.box.hi.y > o.y - o.radius && p.box.lo.z < o.height && p.box.hi.z > o.bottom) round.push_back(&o);
    if (!low && walls.empty() && round.empty()) continue;
    for (int i = p.firstProbe; i < p.endProbe; i++) {
      const Probe& o = probes_[i];
      const Vec3 at = p.at + turned(p, o.at);
      flesh = o.flesh;
      if (hilly) { if (low) { const Terrain::Spot s = (terrain ? *terrain : *yard).at(at.x, at.y, at.z); if (double d = o.radius - (at.z - s.height) * s.up.z; d > 0) firm(at - s.up * o.radius, s.up, std::min(d, 0.25)); } }
      else if (at.z < o.radius) firm({at.x, at.y, at.z - o.radius}, {0, 0, 1}, o.radius - at.z);
      for (const Solid* s : walls) {
        double most = -1e9; const Face* face = nullptr;
        for (const Face& f : s->faces) if (double d = dot(f.n, at) - f.d - o.radius; d > most) { most = d; face = &f; }
        if (s->mover >= 0) { if (most < 0) { drives = movers[s->mover].v; firm(at, face->n, std::min(-most, 0.3)); drives = {}; } }
        else if (most < 0 && most > -0.5) firm(at, face->n, -most);
      }
      for (const Pole* s : round) { double dx = at.x - s->x, dy = at.y - s->y, r = std::hypot(dx, dy); if (r < s->radius + o.radius && r > 1e-6) firm(at, {dx / r, dy / r, 0}, s->radius + o.radius - r); }
    }
  }
  const auto points = [&](auto each) { for (const Run r : livePieces_) for (int i = r.from; i < r.to; i++) for (int k = pieces[i].firstProbe; k < pieces[i].endProbe; k++) each(probes_[k]); };
  points([](Probe& o) { o.met = false; });
  for (auto [i, j] : touching_) for (int turnAbout = 0; turnAbout < 2; turnAbout++) {  // pieces against each other: points of one in the other
    Piece &p = pieces[turnAbout ? j : i], &q = pieces[turnAbout ? i : j];
    if (p.asleep && q.asleep) continue;
    for (int k = p.firstProbe; k < p.endProbe; k++) {
      Probe& o = probes_[k];
      const int with = int(&q - pieces.data());
      if (o.met || (o.into > 0 && o.other != with)) continue;  // one at a time
      const Vec3 at = p.at + turned(p, o.at);
      if (!within(q.box, at, o.radius)) { if (o.into > 0) { e_.damping += 0.5 * o.kPiece * o.into * o.into; o.into = 0; } continue; }
      Vec3 n{}; if (o.into <= 0) o.side = 0;
      Vec3 l = local(q, at - q.at);
      double depth = o.radius - outside(q, l, n, o.side);
      if (depth <= 0 && o.into <= 0) continue;
      double light = std::min(p.asleep ? 1e9 : p.share, q.asleep ? 1e9 : o.flesh > 0 ? 1 / ease(q, l) : q.share);
      if (o.into <= 0) { o.other = with; o.kPiece = o.flesh > 0 ? std::min(o.flesh, 2e6 * std::min(p.asleep ? 1e9 : o.light, q.asleep ? 1e9 : 1 / ease(q, l))) : std::min(kMostGround, kGroundPerKg * light); }
      n = turned(q, n);
      Vec3 v = speedAt(p, at) - speedAt(q, at);
      double normal = press(o.into, depth, o.kPiece, dot(v, n), dt);
      if (normal <= 0) continue;
      o.met = true;
      Vec3 f = rub(n, v, normal, kGroundDamp * light, light, 0.2, dt);
      if (dot(v, v) > 0.1) { if (p.asleep) rouse(p); if (q.asleep) rouse(q); }
      pushPiece(p, at, f); pushPiece(q, at, f * -1);
    }
  }
  points([&](Probe& o) { if (!o.met && o.into > 0) { e_.damping += 0.5 * o.kPiece * o.into * o.into; o.into = 0; } });
  for (const Run r : liveBonds_) for (int at = r.from; at < r.to; at++) {
    Bond& o = bonds[at];
    if (!o.held) continue;
    Piece& a = pieces[o.a]; Piece* b = o.b >= 0 ? &pieces[o.b] : nullptr;
    if (a.asleep && (!b || b->asleep)) continue;
    const Vec3 across = turned(a, o.across);
    for (int i = 0; i < 4; i++) {
      if (!(o.whole >> i & 1)) continue;
      const Vec3 p = a.at + turned(a, o.onA[i]), q = b ? b->at + turned(*b, o.onB[i]) : o.onB[i], d = q - p, v = (b ? speedAt(*b, q) : Vec3{}) - speedAt(a, p);
      const double pull = dot(d, across), load = o.k * (std::max(pull, 0.0) + 0.7 * length(d - across * pull));  // being pressed together does no harm
      if (load > o.strength) {
        o.whole &= ~(1 << i); o.held--; torn++;
        e_.fracture += 0.5 * o.k * dot(d, d);
        rouse(a); if (b) rouse(*b);
        continue;
      }
      e_.damping += o.c * dot(v, v) * dt;
      const Vec3 f = d * o.k + v * o.c;
      pushPiece(a, p, f); if (b) pushPiece(*b, q, f * -1);
    }
  }
  jointForces(dt);
  if (!dummies.empty()) { dummyForces(dt); measure(dt); }
}

void World::movePieces(double dt) {
  for (const Run r : livePieces_) for (int i = r.from; i < r.to; i++) {
    Piece& p = pieces[i];
    if (!p.asleep) {
      p.speed = p.speed + p.force * (dt / p.mass);
      Vec3 w = local(p, p.spin), m = local(p, p.moment), i = p.inertia;
      if (!p.joints.empty()) e_.damping -= 0.5 * dt * dt * (dot(p.force, p.force) / p.mass + m.x * m.x / i.x + m.y * m.y / i.y + m.z * m.z / i.z);  // stiff joints: their work was counted at the speed before this step
      Vec3 gyro = cross(w, {i.x * w.x, i.y * w.y, i.z * w.z});
      w = w + Vec3{(m.x - gyro.x) / i.x, (m.y - gyro.y) / i.y, (m.z - gyro.z) / i.z} * dt;
      const auto turning = [&] { return 0.5 * (w.x * w.x * i.x + w.y * w.y * i.y + w.z * w.z * i.z); };
      const double before = turning(), rate = length(w), fast = length(p.speed);
      double keep = 1 - dt * (p.box.lo.z - p.ground < 0.03 ? kRollLoss : kSpinLoss);
      if (fast < 0.5 && p.dummy < 0 && p.inside < 0) keep -= 2 * dt;  // it turns on the spot, on an edge or a last bolt: there it rubs
      if (rate * keep > kFastSpin) keep = kFastSpin / rate;
      w = w * keep;
      e_.drag += before - turning();
      if (fast > 1) {
        const Vec3 u = local(p, p.speed), h = p.half;
        const double area = 4 * (std::fabs(u.x) * h.y * h.z + std::fabs(u.y) * h.x * h.z + std::fabs(u.z) * h.x * h.y) / fast, slow = std::min(0.5, kAir * area * fast * dt / p.mass);
        e_.drag += 0.5 * p.mass * fast * fast * (1 - (1 - slow) * (1 - slow));
        p.speed = p.speed * (1 - slow);
      }
      p.spin = turned(p, w);
      p.at = p.at + p.speed * dt;
      double* q = p.turn; Vec3 s = p.spin * (0.5 * dt);
      double x = q[0] + s.x * q[3] + s.y * q[2] - s.z * q[1], y = q[1] + s.y * q[3] + s.z * q[0] - s.x * q[2], z = q[2] + s.z * q[3] + s.x * q[1] - s.y * q[0], u = q[3] - s.x * q[0] - s.y * q[1] - s.z * q[2];
      double l = 1 / std::sqrt(x * x + y * y + z * z + u * u);
      q[0] = x * l; q[1] = y * l; q[2] = z * l; q[3] = u * l;
      orient(p);
    }
    p.force = p.moment = {};
  }
}

void World::pieceEnergy(Energy& e) const {
  // Of a whole city's things only those that ever moved: the others stand where they were put.
  const bool many = kMany < int(groups.size());
  if (many) { for (size_t k = 0; k < groups.size(); k++) if (const Group& g = groups[k]; g.stirred || g.live) sumPieces(e, g.piece, g.endPiece, g.bond, g.endBond); sumPieces(e, 0, groups[0].piece, 0, groups[0].bond); return; }
  sumPieces(e, 0, int(pieces.size()), 0, int(bonds.size()));
}
void World::sumPieces(Energy& e, int from, int to, int bond, int endBond) const {
  for (int k = from; k < to; k++) { const Piece& p = pieces[k];
    Vec3 w = local(p, p.spin);
    e.kinetic += 0.5 * p.mass * dot(p.speed, p.speed) + 0.5 * (w.x * w.x * p.inertia.x + w.y * w.y * p.inertia.y + w.z * w.z * p.inertia.z);
    e.gravity += p.mass * kGravity * (p.at.z - p.start.z);
  }
  for (int k = bond; k < endBond; k++) for (int i = 0; i < 4; i++) if (const Bond& o = bonds[k]; o.whole >> i & 1) {
    const Piece& a = pieces[o.a];
    Vec3 d = (o.b >= 0 ? pieces[o.b].at + turned(pieces[o.b], o.onB[i]) : o.onB[i]) - a.at - turned(a, o.onA[i]);
    e.elastic += 0.5 * o.k * dot(d, d);
  }
}
