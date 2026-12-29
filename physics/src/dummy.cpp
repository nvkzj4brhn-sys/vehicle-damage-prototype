// Crash test dummies, and the joints they and the guardrails are made of.
// A dummy is fifteen rigid pieces (see pieces.cpp) with the weights and sizes of the Hybrid III, the dummy of a man of average build that
// crash laws ask for. While it sits in a car it meets the seat, belt, airbag, dashboard and the inside of the body; once thrown out, it is
// a loose piece like any other. Everything it pushes on is pushed back, so a car feels who sits in it.
#include "pieces.h"

namespace {
constexpr double kG = 9.81;
constexpr double kTrim = 1.6e5, kGlass = 3e5, kGone = 0.3;    // N/m: lining over metal, and glass; m behind it: gone through
constexpr double kTape = 4000, kTapeHolds = 220;  // N/m and N
constexpr double kPaneHolds = 2800, kWindHolds = 3400, kWindGives = 0.17;  // N: a side window bursts, a windscreen (two layers) bulges out this far first
constexpr double kSkid = 0.45;                                 // friction on seat and lining
constexpr double kFireFrom = 4, kFireAt = 1.2;                 // g that count for the airbags, and the speed lost above them, m/s
constexpr double kInflate = 0.026, kHoldBag = 0.11, kEmpty = 0.7;  // s
constexpr double kSideFrom = 3.5, kSideAt = 0.7;               // the same for the bags at the side, which have less room and so less time
constexpr double kSideInflate = 0.016, kCurtainHolds = 0.6, kCurtainEmpty = 6, kSeatBagHolds = 0.05, kSeatBagEmpty = 0.35, kCenterHolds = 0.2, kCenterEmpty = 1.5;  // s
constexpr double kLockG = 0.45, kReelPull = 8;                 // the reel locks from here on; N otherwise
constexpr double kPretension = 0.09, kPretensionMost = 2000;   // m and N
// Which kind of part each piece is: pelvis, back, breastbone, neck, head, upper arm, forearm, thigh, shin, foot.
constexpr int kKind[15] = {0, 1, 2, 3, 4, 5, 6, 5, 6, 7, 8, 9, 7, 8, 9};
enum { kBack = 1, kBreast = 2, kNeck = 3, kHead = 4, kLeftThigh = 9, kRightThigh = 12 };

void times(const double* p, const double* q, double* r) {
  const double x = p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], y = p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0];
  const double z = p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], w = p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2];
  const double l = 1 / std::sqrt(x * x + y * y + z * z + w * w); r[0] = x * l; r[1] = y * l; r[2] = z * l; r[3] = w * l;
}
void axes(const double* t, Vec3* a) {
  const double x = t[0], y = t[1], z = t[2], w = t[3];
  a[0] = {1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)};
  a[1] = {2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)};
  a[2] = {2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)};
}
// The turn that takes the world's axes to these.
void turnOf(const Vec3* a, double* t) {
  const double m[3][3] = {{a[0].x, a[1].x, a[2].x}, {a[0].y, a[1].y, a[2].y}, {a[0].z, a[1].z, a[2].z}}, tr = m[0][0] + m[1][1] + m[2][2];
  if (tr > 0) { const double s = 2 * std::sqrt(tr + 1); t[3] = s / 4; t[0] = (m[2][1] - m[1][2]) / s; t[1] = (m[0][2] - m[2][0]) / s; t[2] = (m[1][0] - m[0][1]) / s; return; }
  const int i = m[0][0] > m[1][1] ? (m[0][0] > m[2][2] ? 0 : 2) : (m[1][1] > m[2][2] ? 1 : 2), j = (i + 1) % 3, k = (i + 2) % 3;
  const double s = 2 * std::sqrt(1 + m[i][i] - m[j][j] - m[k][k]);
  t[i] = s / 4; t[3] = (m[k][j] - m[j][k]) / s; t[j] = (m[j][i] + m[i][j]) / s; t[k] = (m[k][i] + m[i][k]) / s;
}
double least(const Piece& p) { return std::min({p.inertia.x, p.inertia.y, p.inertia.z}); }
}  // namespace

int World::addBody(Vec3 at, const double* turn, Vec3 half, double mass, int form) {
  const int i = addPiece(at, half, 0, mass, false);
  Piece& p = pieces[i]; p.form = form; for (int k = 0; k < 4; k++) p.turn[k] = turn[k];
  if (form == 3) { probes_.resize(p.firstProbe); p.endProbe = p.firstProbe; }  // its points are given one by one
  orient(p);
  return i;
}
void World::addBall(int piece, Vec3 at, double radius, double flesh) {
  Piece& p = pieces[piece];
  Probe o; o.at = at; o.radius = o.inner = radius; o.flesh = flesh; o.light = 1 / ease(p, at);
  probes_.push_back(o); p.endProbe = int(probes_.size()); p.share = p.mass / (p.endProbe - p.firstProbe);
  p.skin = std::max({p.skin, std::fabs(at.x) + radius - p.half.x, std::fabs(at.y) + radius - p.half.y, std::fabs(at.z) + radius - p.half.z}); orient(p);
}
void World::standPiece(int piece, double tilt, double ground) {
  Piece& p = pieces[piece]; p.ground = ground; const double c = std::cos(tilt / 2), s = std::sin(tilt / 2), z = p.turn[2], w = p.turn[3];
  p.turn[0] = w * s; p.turn[1] = z * s; p.turn[2] = z * c; p.turn[3] = w * c; orient(p);
}
void World::setForm(int piece, int form, int ends) {
  Piece& p = pieces[piece]; p.form = form; p.ends = ends;
  if (form != 2) return;
  // Its corners, from the foot up, a step at a time along it.
  const double at[][2] = {{0.305, -0.298}, {0.305, -0.223}, {0.127, 0.032}, {0.075, 0.512}};
  probes_.resize(p.firstProbe);
  const int n = std::max(2, int(std::ceil(p.half.y * 2 / 0.7)) + 1);
  for (int k = 0; k < n; k++) for (auto& q : at) for (int s = -1; s < 2; s += 2) { Probe o; o.at = {s * q[0], -p.half.y + 2 * p.half.y * k / (n - 1), q[1]}; o.light = 1 / ease(p, o.at); probes_.push_back(o); }
  p.endProbe = int(probes_.size()); p.share = p.mass / (2 * n);  // it stands on its foot alone
}

// ---- joints

void World::jointForces(double dt) {
  for (const Run r : liveJoints_) for (int at = r.from; at < r.to; at++) {
    Joint& j = joints[at];
    if (!j.held) continue;
    Piece *a = j.a < 0 ? nullptr : &pieces[j.a], &b = pieces[j.b];
    if (b.asleep && (!a || a->asleep)) continue;
    const Vec3 pa = a ? a->at + turned(*a, j.onA) : j.onA, pb = b.at + turned(b, j.onB), d = pa - pb, v = (a ? speedAt(*a, pa) : Vec3{}) - speedAt(b, pb);
    Vec3 f = d * j.k + v * j.c;
    if (a && j.kAlong > 0) {  // bolted splices slip: most of what stretched a rail does not come back
      const Vec3 u = turned(*a, j.along); const double x = dot(d, u), quick = std::min(2.5, 0.2 * std::min(a->mass, b.mass) / (dt * j.kAlong * std::max(std::fabs(x), 1e-9)));  // more than that within one step overshoots, and a rail under load would rattle for ever
      const double back = std::clamp(0.5 + dot(v, u) * (x > 0 ? quick : -quick), 0.0, 1.0);
      f = f + u * ((j.kAlong * (0.1 + 0.9 * back) - j.k) * x);
    }
    if (j.ribs > 0) {  // the breastbone against the spine
      const Vec3 u = a->axis[0]; const double x = dot(d, u), r = dot(v, u);
      double push = x > 0 ? j.ribs * x + j.ribsDamp * r * std::min(1.0, x / 0.01) : 4e5 * x + 100 * r;
      if (x > j.ribsMost) push += 5e5 * (x - j.ribsMost);
      f = f + u * (push - j.k * x - j.c * r); j.give = x; j.giveRate = r;
    }
    if (dot(f, f) > j.strength * j.strength) { j.held = false; j.f = j.m = {}; torn += 4; const double held = 0.5 * j.k * dot(d, d); e_.fracture += held; e_.damping -= held; rouse(b); if (a) rouse(*a); continue; }
    pushPiece(b, pb, f); if (a) pushPiece(*a, pa, f * -1);
    e_.damping += dot(f, v) * dt; j.f = f;

    static constexpr double kNone[4] = {0, 0, 0, 1};
    double from[4], back[4], q[4]; Vec3 e[3];
    times(a ? a->turn : kNone, j.rest, from); axes(from, e);
    back[0] = -from[0]; back[1] = -from[1]; back[2] = -from[2]; back[3] = from[3]; times(back, b.turn, q);
    if (q[3] < 0) for (double& o : q) o = -o;
    const double s = std::sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), far = 2 * std::atan2(s, q[3]), g = s > 1e-9 ? far / s : 2;
    double th[3] = {q[0] * g, q[1] * g, q[2] * g}, t[3];
    const Vec3 spin = (b.asleep ? Vec3{} : b.spin) - (a && !a->asleep ? a->spin : Vec3{}); const double w[3] = {dot(spin, e[0]), dot(spin, e[1]), dot(spin, e[2])};
    if (j.metal) {
      const double most = j.stiff * far;
      if (most > j.yield) {
        const double slip = 1 - j.yield / most, u = slip * far / 2, c = s > 1e-9 ? std::sin(u) / s : 0, more[4] = {q[0] * c, q[1] * c, q[2] * c, std::cos(u)};
        times(j.rest, more, j.rest); for (double& o : th) o *= 1 - slip;
        j.bent += slip * far; e_.plastic += j.yield * slip * far; e_.damping -= j.yield * slip * far;
        if (j.bent > j.snap) { j.held = false; j.f = j.m = {}; torn += 4; rouse(b); if (a) rouse(*a); continue; }
      }
      for (int i = 0; i < 3; i++) t[i] = -j.stiff * th[i];
    } else for (int i = 0; i < 3; i++) t[i] = -j.soft[i] * (th[i] - j.set[i]) - j.stop * (th[i] > j.hi[i] ? th[i] - j.hi[i] : th[i] < j.lo[i] ? th[i] - j.lo[i] : 0);
    const double fast = std::sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]), light = std::min(least(b), a ? least(*a) : 1e9);
    const double slow = std::min(j.damp + (j.rub > 0 ? j.rub / (fast + 0.3) : 0), 0.25 * light / dt);
    for (int i = 0; i < 3; i++) t[i] -= slow * w[i];
    const Vec3 m = e[0] * t[0] + e[1] * t[1] + e[2] * t[2];
    b.moment = b.moment + m; if (a) a->moment = a->moment - m;
    e_.damping -= dot(m, spin) * dt; j.m = m;
  }
}

// ---- what a dummy sits in

void World::readCarrier(Carrier& c, bool first) {
  double mass = 0; Vec3 at{}, v{};
  for (int i : c.nodes) { const double m = nodes[i].mass; mass += m; at = at + pos[i] * m; v = v + vel[i] * m; }
  c.at = at * (1 / mass); c.v = v * (1 / mass); c.mass = mass;
  if (first) { c.restAt = {}; for (size_t k = 0; k < c.nodes.size(); k++) c.restAt = c.restAt + c.rest[k] * (nodes[c.nodes[k]].mass / mass); }
  auto frame = [&](auto place, Vec3* out) {  // to the left, and along the longer of its other two sides
    Vec3 left{}, other{};
    for (size_t k = 0; k < c.nodes.size(); k++) { const Vec3 l = c.rest[k] - c.restAt, p = place(k); const double m = nodes[c.nodes[k]].mass; left = left + p * (l.y * m); other = other + p * ((c.tall ? l.z : l.x) * m); }
    out[0] = unit(left); out[1] = unit(other - out[0] * dot(other, out[0])); out[2] = cross(out[0], out[1]);
  };
  if (first) frame([&](size_t k) { return c.rest[k] - c.restAt; }, c.own);
  Vec3 now[3]; frame([&](size_t k) { return pos[c.nodes[k]] - c.at; }, now);
  auto along = [&](double Vec3::*q) { return now[0] * (c.own[0].*q) + now[1] * (c.own[1].*q) + now[2] * (c.own[2].*q); };
  c.axis[0] = along(&Vec3::x); c.axis[1] = along(&Vec3::y); c.axis[2] = along(&Vec3::z);
  double xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0; Vec3 L{};
  for (int i : c.nodes) {
    const Vec3 r = pos[i] - c.at; const double m = nodes[i].mass; L = L + cross(r, vel[i] - c.v) * m;
    xx += m * (r.y * r.y + r.z * r.z); yy += m * (r.x * r.x + r.z * r.z); zz += m * (r.x * r.x + r.y * r.y); xy -= m * r.x * r.y; xz -= m * r.x * r.z; yz -= m * r.y * r.z;
  }
  const double a = yy * zz - yz * yz, b = xz * yz - xy * zz, d = xy * yz - xz * yy, det = 1 / std::max(xx * a + xy * b + xz * d, 1e-9);
  double* q = c.inverse; q[0] = a * det; q[1] = b * det; q[2] = d * det; q[3] = (xx * zz - xz * xz) * det; q[4] = (xy * xz - xx * yz) * det; q[5] = (xx * yy - xy * xy) * det;
  c.w = {q[0] * L.x + q[1] * L.y + q[2] * L.z, q[1] * L.x + q[3] * L.y + q[4] * L.z, q[2] * L.x + q[4] * L.y + q[5] * L.z};
  c.f = c.m = {};
}

void World::startDummies() {
  for (Carrier& c : carriers) readCarrier(c, true);
  for (Dummy& d : dummies) {
    if (!d.inside) continue;
    const Carrier& c = carriers[d.carrier]; double own[4]; turnOf(c.axis, own);
    for (int i = d.first; i < d.first + d.count; i++) {
      Piece& p = pieces[i]; p.at = p.start = out(c, p.at); times(own, p.turn, p.turn); orient(p);
      p.inside = d.car; p.asleep = false; p.speed = c.v + cross(c.w, p.at - c.at); p.spin = c.w;
      for (int k = p.firstProbe; k < p.endProbe; k++) {  // a tight car leaves less room than the dummy is thick
        Probe& o = probes_[k]; const Vec3 at = p.at + turned(p, o.at);
        for (int q = cars[d.car].body; q < cars[d.car].endPart; q++) for (int t : parts[q].surface) {
          const Triangle& T = triangles[t]; bool within; const Vec3 u = nearestOn(at, pos[T.a], pos[T.b], pos[T.c], within); if (!within) continue;
          const Vec3 r = at - (pos[T.a] * u.x + pos[T.b] * u.y + pos[T.c] * u.z); const double s = dot(r, unit(cross(pos[T.b] - pos[T.a], pos[T.c] - pos[T.a])));
          if (std::fabs(s) < 0.25) o.inner = std::min(o.inner, -s - 0.004);
        }
      }
    }
    d.before = c.v;
    for (Belt& b : d.belts) b.rest = -1;
    for (SideBag& b : d.sides) {  // fills what is free between the body and the side of the car
      const Piece& p = pieces[d.first + b.piece]; double body = 0;
      if (b.form != SideBag::center) {
        const Vec3 at = out(c, b.at); const Car& k = cars[d.car]; const double far = b.wide + b.high + 0.35;
        for (int q = k.body; q < k.endPart; q++) for (int t : parts[q].surface) if (const Vec3 r = (pos[triangles[t].a] + pos[triangles[t].b] + pos[triangles[t].c]) * (1.0 / 3) - at; dot(r, r) < far * far) b.near.push_back({t, q});
      }
      lay(d, b); b.start = b.at;
      const Vec3 way = (c.axis[0] * b.out.x + c.axis[1] * b.out.y + c.axis[2] * b.out.z) * -1;
      for (int k = p.firstProbe; k < p.endProbe; k++) body = std::max(body, dot(turned(p, probes_[k].at), way) + probes_[k].radius);
      if (b.piece == kBack) body = std::max(body, 0.24);  // the arm is in between
      const double off = dot(in(c, p.at) - b.at, b.out);
      b.thick = std::clamp(off - body + 0.02, 0.05, b.most);
    }
  }
}

void World::findShell(Piece& p) {
  p.shell.clear();
  const Car& c = cars[p.inside]; const float m = 0.14f + float(1.3 * 10 * stepDt_ * (length(p.speed - parts[c.body].speed) + 3));
  const f4 wide{m, m, m, m}, lo = f4{float(p.box.lo.x), float(p.box.lo.y), float(p.box.lo.z), 0} - wide, hi = f4{float(p.box.hi.x), float(p.box.hi.y), float(p.box.hi.z), 0} + wide;
  for (int q = c.body; q < c.endPart; q++) {
    if (parts[q].surface.empty() || parts[q].state == PartState::off) continue;
    for (int t : parts[q].surface) if (__builtin_reduce_and((triangles[t].hi > lo) & (triangles[t].lo < hi)) && !(paneOf.size() > size_t(t) && paneOf[t] >= 0 && panes[paneOf[t]].open)) p.shell.push_back(t);
  }
}

// Doors, roof and windows, from inside.
void World::shellInside(Dummy& d, double dt) {
  for (int i = d.first; i < d.first + d.count; i++) {
    Piece& p = pieces[i];
    for (int k = p.firstProbe; k < p.endProbe; k++) {
      Probe& o = probes_[k];
      if (o.wait > 0) { o.wait--; continue; }  // nothing can have come near it yet
      if (p.shell.empty() && o.depth <= 0) continue;
      const Vec3 at = p.at + turned(p, o.at);
      double best = kGone * kGone, deep = 0; int on = -1; Vec3 w{}, way{};
      for (int t : p.shell) {
        const Triangle& T = triangles[t]; bool within; const Vec3 a = pos[T.a], b = pos[T.b], c = pos[T.c], u = nearestOn(at, a, b, c, within), r = at - (a * u.x + b * u.y + c * u.z);
        const double r2 = dot(r, r); if (r2 >= best) continue;
        if (paneOf.size() > size_t(t) && paneOf[t] >= 0 && panes[paneOf[t]].open) continue;
        best = r2; on = t; w = u; way = unit(cross(b - a, c - a)); deep = dot(r, way);
      }
      Pane* g = on >= 0 && paneOf.size() > size_t(on) && paneOf[on] >= 0 ? &panes[paneOf[on]] : nullptr;
      const double depth = on < 0 ? 0 : deep + o.inner - (g ? g->crushed : 0);
      if (depth <= 0 && o.depth <= 0) {
        const double gap = on < 0 ? kGone - o.inner : std::min(-depth, std::sqrt(best) - o.inner);
        if (gap > 0) o.wait = std::min(9, int(gap / (dt * 1.3 * (length(speedAt(p, at) - parts[cars[p.inside].body].speed) + 8))));
        continue;
      }
      if (on < 0) { e_.damping += 0.5 * o.k * o.depth * o.depth; o.depth = 0; continue; }
      const Triangle& T = triangles[on]; const int id[3] = {T.a, T.b, T.c}; const double part[3] = {w.x, w.y, w.z};
      double heavy = 0; Vec3 v = speedAt(p, at); for (int j = 0; j < 3; j++) { heavy += part[j] * nodes[id[j]].mass; v = v - vel[id[j]] * part[j]; }
      const double light = std::min(o.light, heavy); const Vec3 n = way * -1;
      if (o.depth <= 0) o.k = std::min({g ? kGlass : kTrim, 2.5e5 * light, o.flesh});
      double normal = press(o.depth, depth, o.k, dot(v, n), dt);
      if (normal <= 0) continue;
      if (g && normal > (g->wind ? kWindHolds : kPaneHolds)) {
        const double over = (normal - (g->wind ? kWindHolds : kPaneHolds)) / o.k;
        if (!g->wind || (g->crushed += over) > kWindGives) { g->open = true; e_.fracture += 0.5 * o.k * o.depth * o.depth; o.depth = 0; continue; }
        e_.fracture += normal * over; normal = kWindHolds;
      }
      const Vec3 f = rub(n, v, normal, std::min(70.0, 160 * light), light, 0.1, dt);
      pushPiece(p, at, f); for (int j = 0; j < 3; j++) push(id[j], f * -part[j]);
    }
  }
}

// Lays a bag flat along the side of the car as that is now: from nine places it looks how far off the side is, leans along with it, and stays inside of all nine.
bool World::lay(const Dummy& d, SideBag& b) {
  if (b.form == SideBag::center) return false;
  const Carrier& c = carriers[d.carrier]; const double s = b.side, back = 0.42; double y[9]; bool met[9]; const Vec3 way = c.axis[1] * -s;
  for (int k = 0; k < 9; k++) {
    const Vec3 from = out(c, {b.start.x + (k % 3 - 1) * 0.85 * b.wide, b.start.y + s * back, b.start.z + (k / 3 - 1) * 0.85 * b.high}); double best = back + 0.25; met[k] = false;
    for (const auto& [t, q] : b.near) {
      if (parts[q].state == PartState::off) continue;
      const Triangle& T = triangles[t]; const Vec3 a = pos[T.a], e = pos[T.b] - a, f = pos[T.c] - a, p = cross(way, f); const double det = dot(e, p); if (std::fabs(det) < 1e-9) continue;
      const Vec3 r = from - a; const double u = dot(r, p) / det; if (u < 0 || u > 1) continue;
      const Vec3 g = cross(r, e); const double v = dot(way, g) / det; if (v < 0 || u + v > 1) continue;
      if (const double l = dot(f, g) / det; l > 0 && l < best) { best = l; met[k] = true; }
    }
    y[k] = b.start.y + s * (back - best);
  }
  auto slope = [&](int step, int row, double far) { double sum = 0; int n = 0; for (int k = 0; k < 3; k++) if (const int i = k * row, j = i + 2 * step; met[i] && met[j]) { sum += (y[j] - y[i]) / (1.7 * far); n++; } return n ? std::clamp(sum / n, -0.7, 0.7) : 0; };
  const double along = slope(1, 3, b.wide), up = slope(3, 1, b.high); double in = -1;
  for (int k = 0; k < 9; k++) if (met[k]) in = std::max(in, s * (y[k] - b.start.y - along * (k % 3 - 1) * 0.85 * b.wide - up * (k / 3 - 1) * 0.85 * b.high));
  if (in <= -1) return false;
  b.at = b.start; b.at.y += s * std::min(in + 0.01, 0.3);
  b.out = unit(Vec3{-along, 1, -up} * s); b.along = unit(Vec3{1, along, 0}); b.up = cross(b.out, b.along);
  return true;
}

// The curtain at the window and the bag in the side of the seat. A hit from the side fires them, and a car rolling over the curtains alone.
void World::sideBags(Dummy& d, double dt) {
  const Carrier& c = carriers[d.carrier]; const double hit = dot((c.v - d.before) * (1 / dt), c.axis[1]) * d.sides[0].side / kG;
  d.sidePulse += (hit - d.sidePulse) * std::min(1.0, dt * 2 * M_PI * 80);
  for (int k = 0; k < 2; k++) d.sideFire[k] = std::max(0.0, d.sideFire[k] + ((k ? -d.sidePulse : d.sidePulse) - kSideFrom) * kG * dt);
  if (d.centerAt < 0 && time > 0.05 && std::max(d.sideFire[0], d.sideFire[1]) > kSideAt) d.centerAt = time;
  if (d.sideAt < 0 && time > 0.05) {
    if (d.sideFire[0] > kSideAt) d.sideAt = time;
    else if (const double tilt = c.axis[1].z; (std::fabs(tilt) > 0.8 && cross(c.w, c.axis[1]).z * tilt > 0.6) || c.axis[2].z < -0.2) { d.sideAt = time; d.rolled = true; }
  }
  for (SideBag& b : d.sides) {
    constexpr double kHolds[] = {kSeatBagHolds, kCurtainHolds, kCenterHolds}, kEmpties[] = {kSeatBagEmpty, kCurtainEmpty, kCenterEmpty};
    const double at = b.form == SideBag::center ? d.centerAt : d.sideAt, t = at < 0 ? -1 : time - at - 0.003, holds = kHolds[b.form], empty = kEmpties[b.form];
    b.full = t < 0 || (d.rolled && b.form == SideBag::seat) ? 0 : t < kSideInflate ? t / kSideInflate : t < holds ? 1 : std::max(0.12, 1 - (t - holds) / empty);
    if (t > 0.4) b.rate = 0;
    if (partTick_ % (t > 0.4 ? 200 : 20) || b.full <= 0 || t > 3) continue;
    const Vec3 was = b.at; if (lay(d, b) && t < 0.4) b.rate = std::clamp(dot(b.at - was, b.out) / (20 * dt), 0.0, 12.0);  // a side that is pushed in takes the bag along
  }
}

// Seat, floor, dashboard, steering wheel and airbags.
void World::sitting(Dummy& d, double dt) {
  Bag& bag = d.bag; if (!d.sides.empty()) sideBags(d, dt);
  if (bag.carrier >= 0) {
    const Carrier& c = carriers[d.carrier]; const Vec3 gained = (c.v - d.before) * (1 / dt); d.before = c.v; d.pulse += (-dot(gained, c.axis[0]) / kG - d.pulse) * std::min(1.0, dt * 2 * M_PI * 80);
    d.fire = std::max(0.0, d.fire + (d.pulse - kFireFrom) * kG * dt);
    if (d.armed && d.firedAt < 0 && d.fire > kFireAt) d.firedAt = time;
    const double t = d.firedAt < 0 ? -1 : time - d.firedAt - 0.004;
    bag.full = !d.armed || t < 0 ? 0 : t < kInflate ? t / kInflate : t < kHoldBag ? 1 : std::max(0.16, 1 - (t - kHoldBag) / kEmpty);
  } else if (d.carrier >= 0) { const Carrier& c = carriers[d.carrier]; const Vec3 gained = (c.v - d.before) * (1 / dt); d.before = c.v; d.pulse += (-dot(gained, c.axis[0]) / kG - d.pulse) * std::min(1.0, dt * 2 * M_PI * 80); }
  for (int i = d.first; i < d.first + d.count; i++) {
    Piece& p = pieces[i]; const int kind = kKind[i - d.first];
    for (int k = p.firstProbe; k < p.endProbe; k++) {
      const Probe& o = probes_[k]; const Vec3 at = p.at + turned(p, o.at), sp = speedAt(p, at);
      int seen = -1; Vec3 l{};
      auto meet = [&](Carrier& c, Vec3 n, double stiff, double depth, double most, double* crushed, double travel, bool soft, double comes) {
        const Vec3 v = sp - c.v - cross(c.w, at - c.at) - n * comes; const double vn = dot(v, n);
        double f = stiff * depth;
        if (most > 0 && f > most && *crushed < travel) { *crushed += (f - most) / stiff; f = most; }
        if (soft) f *= std::clamp(1 - 0.11 * vn, 0.2, 2.2); else f = std::max(0.0, f - 0.7 * std::sqrt(stiff * p.share) * vn);
        const Vec3 t = v - n * vn; const double fast = length(t), fr = std::min(kSkid * f, 0.2 * std::min(p.share, o.light) * fast / dt);
        const Vec3 all = n * f - t * (fast > 1e-9 ? fr / fast : 0);
        pushPiece(p, at, all); pushCarrier(c, at, all * -1); e_.damping -= dot(all, v) * dt;
      };
      for (int q : d.plates) {
        Plate& s = plates[q]; if (!(s.mask >> kind & 1)) continue;
        Carrier& c = carriers[s.carrier]; if (seen != s.carrier) { l = in(c, at); seen = s.carrier; }
        const Vec3 r = l - s.at; const double h = dot(r, s.out), depth = o.radius - h - s.crushed;
        if (depth <= 0 || h < -0.22 || std::fabs(dot(r, s.u)) > s.wide || std::fabs(dot(r, s.v)) > s.high) continue;
        meet(c, c.axis[0] * s.out.x + c.axis[1] * s.out.y + c.axis[2] * s.out.z, s.k, depth, s.yield, &s.crushed, s.travel, false, 0);
      }
      if (bag.full > 0 && (kind == kHead || kind == kBreast || kind == kBack || kind == kNeck)) {
        Carrier& c = carriers[bag.carrier]; const Vec3 r = in(c, at) - bag.at; const double h = dot(r, bag.out), across = length(r - bag.out * h) / bag.radius;
        if (across < 1 && h > -0.08) if (const double depth = o.radius + bag.thick * bag.full * std::sqrt(1 - across * across) - h; depth > 0)
          meet(c, c.axis[0] * bag.out.x + c.axis[1] * bag.out.y + c.axis[2] * bag.out.z, (kind == kHead ? 4200 : kind == kBreast ? 5200 : 2500) * bag.full, depth, 0, nullptr, 0, true, 0);
      }
      for (const SideBag& b : d.sides) if (b.full > 0 && (b.mask >> kind & 1)) {
        Carrier& c = carriers[d.carrier]; const Vec3 r = in(c, at) - b.at; const double h = dot(r, b.out), across = std::hypot(dot(r, b.along) / b.wide, dot(r, b.up) / b.high);
        if (across < 1 && h > -0.12) if (const double depth = o.radius + b.thick * b.full * std::sqrt(1 - across * across * across * across) - h; depth > 0)
          meet(c, c.axis[0] * b.out.x + c.axis[1] * b.out.y + c.axis[2] * b.out.z, b.k * b.full, depth, 0, nullptr, 0, true, b.rate);
      }
    }
  }
}

// One strap at a time: it runs over points on the body and pulls equally everywhere along its length.
void World::beltForces(Dummy& d, double dt) {
  for (Belt& b : d.belts) {
    const int n = int(b.way.size()); Vec3 at[6], v[6];
    for (int i = 0; i < n; i++) {
      const Spot3& s = b.way[i];
      if (s.body) { const Piece& p = pieces[d.first + s.on]; at[i] = p.at + turned(p, s.at); v[i] = speedAt(p, at[i]); }
      else { const Carrier& c = carriers[s.on]; at[i] = out(c, s.at); v[i] = c.v + cross(c.w, at[i] - c.at); }
    }
    double l = 0, rate = 0; Vec3 way[6];
    for (int i = 0; i + 1 < n; i++) { const Vec3 e = at[i + 1] - at[i]; const double r = length(e); way[i] = e * (1 / std::max(r, 1e-6)); l += r; rate += dot(way[i], v[i + 1] - v[i]); }
    if (b.rest < 0) b.rest = l - kReelPull / b.k;
    // The reel lets the strap out until the car brakes hard or the strap is pulled fast; slack it always winds in.
    const Carrier& c = carriers[d.carrier]; const double g = std::max(std::fabs(d.pulse), length(c.v - d.before));
    if (g > kLockG || rate > 0.8) { b.locked = true; b.calm = 0; } else if (b.locked && b.pull < 60 && (b.calm += dt) > 0.3) b.locked = false;
    if (const double fired = d.sideAt >= 0 && (d.firedAt < 0 || d.sideAt < d.firedAt) ? d.sideAt : d.firedAt; d.front && (d.armed || d.sideAt >= 0) && fired >= 0 && time - fired > 0.003 && b.wound < kPretension && b.pull < kPretensionMost) { const double more = std::min(kPretension - b.wound, 12 * dt); b.wound += more; b.rest -= more; b.locked = true; }
    if (!b.locked || b.rest > l) b.rest = std::min(b.locked ? b.rest : 1e9, l - kReelPull / b.k);
    b.pull = std::max(0.0, b.k * (l - b.rest) + 250 * rate);
    if (b.limit > 0 && b.pull > b.limit && b.paid < b.most) { const double more = (b.pull - b.limit) / b.k; b.rest += more; b.paid += more; b.pull = b.limit; }
    for (int i = 0; i < n; i++) {
      const Vec3 f = ((i + 1 < n ? way[i] : Vec3{}) - (i ? way[i - 1] : Vec3{})) * b.pull; const Spot3& s = b.way[i];
      if (s.body) pushPiece(pieces[d.first + s.on], at[i], f); else pushCarrier(carriers[s.on], at[i], f);
    }
    e_.damping += b.pull * rate * dt;
  }
}

void World::taped(Dummy& d, double dt) {
  if (d.wheel < 0) return;
  Carrier& c = carriers[d.wheel];
  for (int k = 0; k < 2; k++) if (d.holds[k]) {
    Piece& p = pieces[d.first + 6 + 2 * k]; const Vec3 at = p.at + turned(p, {0, 0, -0.14});
    if (!d.laid) { d.rim[k] = in(c, at); continue; }
    const Vec3 to = out(c, d.rim[k]), v = speedAt(p, at) - (c.v + cross(c.w, to - c.at)), f = (to - at) * kTape - v * 25.0;
    if (length(f) > kTapeHolds) { d.holds[k] = false; continue; }
    pushPiece(p, at, f); pushCarrier(c, to, f * -1); e_.damping -= dot(f, v) * dt;
  }
  d.laid = true;
}

void World::dummyForces(double dt) {
  bool any = false;
  for (Dummy& d : dummies) if (d.inside && !cars[d.car].asleep) any = true;
  if (!any) return;
  for (Carrier& c : carriers) if (!cars[c.car].asleep) readCarrier(c, false);
  for (Dummy& d : dummies) {
    if (!d.inside || cars[d.car].asleep) continue;
    sitting(d, dt); taped(d, dt); beltForces(d, dt); shellInside(d, dt);
    if (partTick_ % 10) continue;
    const Vec3 l = in(carriers[d.carrier], pieces[d.first + kBack].at); const double m = 0.12;
    if (l.x > d.lo.x - m && l.y > d.lo.y - m && l.z > d.lo.z - m && l.x < d.hi.x + m && l.y < d.hi.y + m && l.z < d.hi.z + m) continue;
    d.inside = false; d.thrown = true; d.belts.clear(); d.bag.full = 0; d.sides.clear();
    for (int i = d.first; i < d.first + d.count; i++) { pieces[i].inside = -1; pieces[i].stillFor = 0; pieces[i].shell.clear(); for (int k = pieces[i].firstProbe; k < pieces[i].endProbe; k++) probes_[k].depth = 0; }
  }
  for (Carrier& c : carriers) {
    if (cars[c.car].asleep || (dot(c.f, c.f) == 0 && dot(c.m, c.m) == 0)) continue;
    const double* q = c.inverse; const Vec3 a = c.f * (1 / c.mass), w{q[0] * c.m.x + q[1] * c.m.y + q[2] * c.m.z, q[1] * c.m.x + q[3] * c.m.y + q[4] * c.m.z, q[2] * c.m.x + q[4] * c.m.y + q[5] * c.m.z};
    for (int i : c.nodes) push(i, (a + cross(w, pos[i] - c.at)) * nodes[i].mass);
  }
}

// The instruments of a Hybrid III. `read`, in the order of READ in web/src/dummies.ts, holds the worst so far, and last what it feels right now.
void World::measure(double dt) {
  for (Dummy& d : dummies) {
    const Piece *p = &pieces[d.first], &head = p[kHead];
    if (head.asleep) { if (d.startedAt == 0) d.startedAt = -1; continue; }
    if (d.startedAt < 0) d.startedAt = time; // whoever stood there: counts from the touch
    if (d.inside && time < 0.05) continue;    // it still settles in its seat
    double* r = d.read; auto most = [&](int i, double v) { r[i] = std::max(r[i], v); };
    auto calm = [&](int i, double v, double hz) { const double u = 1 - std::exp(-2 * M_PI * hz * dt); d.smooth[i] += (v - d.smooth[i]) * u; return d.smooth[i]; };
    auto feels = [&](const Piece& q) { return q.force * (1 / q.mass) + Vec3{0, 0, kG}; };
    // Head: g over time, and the head injury criterion over the worst 15 and 36 ms.
    const double a = length(feels(head)) / kG; const unsigned n = d.tick++;
    d.sum += a * dt; d.head[n & 127] = d.sum;
    if (a > 12 || r[12] > 12) for (int k = 2; k <= int(0.036 / dt + 0.5) && k <= 126 && k <= int(n); k += k < 32 ? 1 : 2) {
      const double t = k * dt, mean = (d.sum - d.head[(n - k) & 127]) / t; if (mean < 12) continue;
      const double hic = t * mean * mean * std::sqrt(mean); most(1, hic); if (t < 0.01505) most(0, hic);
    }
    auto clip = [&](double* last, double v) { last[n % 7] = v; double least = 1e9; for (int k = 0; k < 7; k++) least = std::min(least, last[k]); return n < 7 ? 0 : least; };  // 3 ms on end
    most(2, clip(d.headLast, a));
    // Neck, where it carries the head.
    const Joint *neck = nullptr, *ribs = nullptr, *hip[2] = {};
    for (int j : head.joints) if (joints[j].b == d.first + kHead) neck = &joints[j];
    for (int j : p[kBreast].joints) if (joints[j].b == d.first + kBreast) ribs = &joints[j];
    for (int k = 0; k < 2; k++) for (int j : p[k ? kRightThigh : kLeftThigh].joints) if (joints[j].b == d.first + (k ? kRightThigh : kLeftThigh)) hip[k] = &joints[j];
    const double pull = calm(0, -dot(neck->f, head.axis[2]), 700), shear = calm(1, std::hypot(dot(neck->f, head.axis[0]), dot(neck->f, head.axis[1])), 700), bend = calm(2, -dot(neck->m, head.axis[1]), 700);
    most(3, pull); most(4, -pull); most(5, shear); most(7, -bend);
    most(6, std::fabs(pull) / (pull > 0 ? 6806 : 6160) + std::fabs(bend) / (bend > 0 ? 310 : 135));
    // Chest: g over 3 ms, how far it is pressed in, and how fast at the same time.
    const Vec3 c = feels(p[kBack]); const Vec3 s{calm(3, calm(4, c.x, 400), 400), calm(5, calm(6, c.y, 400), 400), calm(7, calm(8, c.z, 400), 400)}; const double chest = length(s) / kG;
    most(8, clip(d.chestLast, chest));
    const double in = std::max(0.0, calm(9, ribs->give, 300)), rate = calm(10, (in - d.wasGive) / dt, 300); d.wasGive = in;
    most(9, in * 1000); most(10, 1.3 * std::max(0.0, rate) * in / 0.229);
    double thigh[2]; for (int k = 0; k < 2; k++) { thigh[k] = calm(11 + k, -dot(hip[k]->f, p[k ? kRightThigh : kLeftThigh].axis[2]), 500); most(11 + k * 2, thigh[k]); }
    r[12] = a;  // now
    r[14] = chest; r[15] = pull; r[16] = in * 1000; r[17] = std::max({0.0, thigh[0], thigh[1]});
    double strap = 0; for (const Belt& b : d.belts) strap = std::max(strap, b.pull); r[18] = strap; most(19, strap);
    r[20] = d.firedAt; r[21] = d.thrown; r[22] = d.inside; r[23] = d.sideAt < 0 ? d.centerAt : d.sideAt;
  }
}
