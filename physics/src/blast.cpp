// What a bursting shell does around it: a front of pressure that runs outward and pushes on every face it meets, and splinters of its steel
// case, each followed along its own way through whatever it hits. The page is told about every hole, down to the smallest.
#include <algorithm>
#include <random>
#include "world.h"

namespace {
constexpr double kCharge = 3, kSound = 343, kAir = 0.101;                    // kg of TNT it is worth; m/s; MPa
constexpr double kFelt = 16, kNear = 6;                                      // m within which the pressure moves metal; and flings whole parts
constexpr double kPushMost = 42, kShade = 0.3, kLight = 2.6;                      // m/s one point can gain; share of the pressure that reaches what is behind other metal; the sheet a point stands for is lighter than the point, which carries what is mounted behind it too
constexpr int kSplinters = 3200, kPerStep = 70, kMostHoles = 1100;          // per shell; followed in one step; in one car
constexpr double kSplinterSpeed = 1050, kSplinterGram = 0.0016, kSplinterReach = 45;  // m/s, kg, m
constexpr double kSteel = 7800, kSlowed = 0.022, kBeamCut = 0.06;             // kg/m3; share of its speed 1 g loses per m of air; m from its way within which a heavy one cuts
constexpr double kStall = 45000;                                             // J of splinters in an engine that stop it
constexpr double kRip = 1.75, kPiece = 0.42;                                // m around the burst in which metal is torn to pieces; and how big those are, close to it
constexpr double kTearOff = 10;                                             // m/s that a door, hood or bumper must gain against the body to be torn off its hinges, give or take
constexpr int kSide = 14;                                                    // the space around a burst is looked at in 6 * 14 * 14 directions
}  // namespace

/** Pressure of the front at the distance r above that of the air, MPa (Henrych and others: fits to measured charges). */
static double pressureAt(double r) { const double z = std::max(r, 0.4) / std::cbrt(kCharge); return 0.085 / z + 0.3 / (z * z) + 0.8 / (z * z * z); }

static int directionOf(Vec3 d) {
  const double x = std::fabs(d.x), y = std::fabs(d.y), z = std::fabs(d.z), most = std::max({x, y, z, 1e-9});
  const int face = most == x ? (d.x > 0 ? 0 : 1) : most == y ? (d.y > 0 ? 2 : 3) : (d.z > 0 ? 4 : 5);
  const double u = face < 2 ? d.y : d.x, v = face < 4 ? d.z : d.y;
  auto cell = [&](double q) { return std::clamp(int((q / most + 1) * 0.5 * kSide), 0, kSide - 1); };
  return (face * kSide + cell(u)) * kSide + cell(v);
}

void World::mark(int triangle, Vec3 at, Vec3 way, double size, int kind, const Blast* from, double when) {
  const Triangle& t = triangles[triangle]; const int car = carOf_[t.a];
  const Vec3 e = pos[t.b] - pos[t.a], f = pos[t.c] - pos[t.a], d = at - pos[t.a], n = unit(cross(e, f));
  const double ee = dot(e, e), ff = dot(f, f), ef = dot(e, f), det = std::max(ee * ff - ef * ef, 1e-12);
  auto within = [&](Vec3 q, double& u, double& v) { const double a = dot(q, e), b = dot(q, f); u = (a * ff - b * ef) / det; v = (b * ee - a * ef) / det; };
  Hole h{when, car, triangle, 0, 0, 0, 0, dot(way, n), size, kind, at, from ? from->at : at, from ? from->born : -1};
  within(d, h.u, h.v); within(way, h.wayU, h.wayV);
  holes.push_back(h); holeCount++;
  if (holes.size() > 8000) holes.erase(holes.begin(), holes.begin() + 2000);
}

void World::startBlast(Vec3 at, Vec3 axis, double strength) {
  Blast b; b.cell.assign(nodes.size(), -1); b.at = at; b.axis = axis; b.born = time; b.seed = unsigned(shotCount) * 7919 + unsigned(time * 2000); b.front = 0;
  for (size_t k = 0; k < cars.size(); k++) {
    Car& c = cars[k]; const Box& o = c.bounds; c.splinters = 0;
    const Vec3 closest{std::clamp(at.x, o.lo.x, o.hi.x), std::clamp(at.y, o.lo.y, o.hi.y), std::clamp(at.z, o.lo.z, o.hi.z)};
    const double away = length(closest - at); if (away > kFelt * 1.8) continue;
    // How far one can see from the burst in each direction before metal is in the way, and whether a wall is.
    std::vector<float> clear(6 * kSide * kSide, 1e9f); std::vector<char> walled(clear.size(), 0);
    std::vector<int> own; for (int q = c.body; q < c.endPart; q++) own.insert(own.end(), parts[q].surface.begin(), parts[q].surface.end());
    for (int t : own) { const Vec3 p = pos[triangles[t].a] - at, e = pos[triangles[t].b] - at - p, f = pos[triangles[t].c] - at - p;
      for (int i = 0; i <= 4; i++) for (int j = 0; i + j <= 4; j++) { const Vec3 q = p + e * (i / 4.0) + f * (j / 4.0); float& v = clear[directionOf(q)]; v = std::min(v, float(length(q))); } }
    int open = 0, all = 0;
    for (size_t i = 0; i < clear.size(); i++) if (clear[i] < 1e8f) {
      const int face = int(i) / (kSide * kSide), a = int(i) / kSide % kSide, v = int(i) % kSide; const double x = (a + 0.5) / kSide * 2 - 1, y = (v + 0.5) / kSide * 2 - 1, s = face % 2 ? -1 : 1;
      const Vec3 way = unit(face < 2 ? Vec3{s, x, y} : face < 4 ? Vec3{x, s, y} : Vec3{x, y, s});
      walled[i] = clear[i] > 0.5 && trace(at, at + way * (clear[i] - 0.05), -2).what == 2; all++; open += !walled[i];
    }
    const double seen = all ? double(open) / all : 0;
    if (!own.empty()) { const Vec3 mid = (pos[c.frameFront] + pos[c.frameBack]) * 0.5; mark(own[0], mid, {}, seen, 3, &b, time); }  // for the windows, which the structure knows nothing of
    if (away > kFelt) continue;
    std::vector<Vec3> push(c.endNode - c.firstNode);
    for (int t : own) {
      const Triangle& q = triangles[t]; const Vec3 mid = (pos[q.a] + pos[q.b] + pos[q.c]) * (1.0 / 3), d = mid - at, wide = cross(pos[q.b] - pos[q.a], pos[q.c] - pos[q.a]) * 0.5;
      const double r = length(d), area = length(wide); if (r > kFelt || r < 1e-3 || area < 1e-6) continue;
      const Vec3 way = d * (1 / r), n = wide * (1 / area); const double square = dot(way, n); const int cell = directionOf(d);
      // Reflected impulse, Pa s: it falls with the distance, and is felt square to the face, whichever side the burst is on.
      const double impulse = (c.tracked ? 1 : kLight) * 2 * 200 * std::pow(kCharge, 2.0 / 3) / std::max(r, 0.5) * std::fabs(square) * (walled[cell] ? 0.12 : r > clear[cell] + 0.25 ? kShade : 1);
      const Vec3 each = n * ((square > 0 ? 1 : -1) * impulse * area / 3);
      for (int i : {q.a, q.b, q.c}) push[i - c.firstNode] = push[i - c.firstNode] + each;
    }
    const double most = 0.7 * strength / std::pow(c.heft, c.tracked ? 0.85 : 0.45);  // armor shrugs it off, a truck's sheet metal does not
    std::vector<Vec3> gain(push.size()); std::vector<float> when(push.size());
    for (int i = c.firstNode; i < c.endNode; i++) {
      const Vec3 d = pos[i] - at; const double r = length(d); Vec3 dv = push[i - c.firstNode] * (1 / nodes[i].mass);
      if (r < kNear) { const double u = r / 0.95, v = most * (1 / (1 + u * u) - 0.02) * (walled[directionOf(d)] ? 0.12 : 1); if (v > 0.05) dv = dv + unit(d + Vec3{0, 0, 0.12 + 0.2 * r}) * v; }
      const double v = length(dv); gain[i - c.firstNode] = dv * std::min(1.0, kPushMost / std::max(v, 1e-9)); when[i - c.firstNode] = float(r);
    }
    if (!c.tracked) rip(b, c, gain, seen);
    for (int i = c.firstNode; i < c.endNode; i++) if (const Vec3 dv = gain[i - c.firstNode]; dot(dv, dv) > 0.0009) b.pushes.push_back({when[i - c.firstNode], i, dv});
  }
  std::sort(b.pushes.begin(), b.pushes.end(), [](const Blast::Push& p, const Blast::Push& q) { return p.r < q.r; });
  std::sort(b.cuts.begin(), b.cuts.end(), [](const Blast::Cut& p, const Blast::Cut& q) { return p.r < q.r; });
  blasts.push_back(std::move(b));
}

// Sheet metal does not fall into its points: it tears along lines, into pieces the size of a hand up close and of a fender farther out. So the points around
// the burst are sorted by which of some scattered places they are closest to, and beams between two such pieces break once the front is there. A piece that
// nothing holds any more flies as one. Doors, hoods and bumpers are torn off their hinges by what they gain against the body.
void World::rip(Blast& b, Car& c, std::vector<Vec3>& gain, double seen) {
  auto dice = [&](unsigned k) { unsigned h = b.seed * 31 + k * 2654435761u; h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16; return (h + 0.5) / 4294967296.0; };
  const double size = std::pow(c.heft, 0.2), reach = kRip / std::pow(c.heft, 0.1) * (seen > 0.3 ? 1 : 0.5); const int first = c.firstNode;
  auto whole = [&](const Part& p) { return p.isWheel || p.isBlock || p.fitted; };
  auto dv = [&](int i) -> Vec3& { return gain[i - first]; };
  // The middle of the car, from its front to its back, stays in one piece: that is what the rest is torn off.
  const Vec3 back = pos[c.frameBack], spine = pos[c.frameFront] - back; const double along = dot(spine, spine);
  auto core = [&](Vec3 p) { return length(p - back - spine * std::clamp(dot(p - back, spine) / along, 0.0, 1.0)); };
  struct Piece { Vec3 at; int part; double wide; }; std::vector<Piece> places;
  for (int q = c.body; q < c.endPart; q++) if (!whole(parts[q])) {
    std::vector<int> near; for (int i : parts[q].nodes) if (length(pos[i] - b.at) < reach + 0.7) near.push_back(i);
    std::sort(near.begin(), near.end(), [&](int i, int j) { return dice(i) < dice(j); });
    const size_t from = places.size();
    for (int i : near) { const double wide = kPiece * size * (0.7 + 0.6 * dice(i + 7)) * (0.8 + 0.5 * length(pos[i] - b.at) / reach); bool room = !parts[q].isBody || core(pos[i]) > 0.35;
      for (size_t k = from; k < places.size() && room; k++) room = length(places[k].at - pos[i]) > 0.5 * (wide + places[k].wide) * 1.25;
      if (room) places.push_back({pos[i], q, wide}); }
    for (int i : near) { double best = parts[q].isBody ? std::max(0.0, core(pos[i]) - 0.1) : 1e9; int at = -1;
      for (size_t k = from; k < places.size(); k++) if (const double d = length(places[k].at - pos[i]); d < best) { best = d; at = int(k); }
      b.cell[i] = at; }
  }
  std::vector<char> cut(c.endBeam - c.firstBeam, 0);
  auto drop = [&](int l) { if (beams[l].alive && !cut[l - c.firstBeam]) { cut[l - c.firstBeam] = 1; b.cuts.push_back({float(length((pos[beams[l].a] + pos[beams[l].b]) * 0.5 - b.at)), l}); } };
  for (int l = c.firstBeam; l < c.endBeam; l++) if (const Beam& o = beams[l]; o.alive && partOf_[o.a] == partOf_[o.b] && b.cell[o.a] != b.cell[o.b]) {
    const int low = std::min(b.cell[o.a], b.cell[o.b]), high = std::max(b.cell[o.a], b.cell[o.b]);  // the whole line gives way or none of it: some pieces stay hanging on one side
    if (length((pos[o.a] + pos[o.b]) * 0.5 - b.at) < reach * (0.6 + 0.4 * dice(unsigned(low + 2) * 977 + high))) drop(l);
  }
  // Hinges, latches and mounts.
  auto mean = [&](const Part& p) { Vec3 v{}; double m = 0; for (int i : p.nodes) { v = v + dv(i) * nodes[i].mass; m += nodes[i].mass; } return v * (1 / std::max(m, 1e-9)); };
  const Vec3 body = mean(parts[c.body]);
  for (int q = c.body; q < c.endPart; q++) if (const Part& p = parts[q]; !p.isBody && !p.isHull && !whole(p)) {
    const double v = length(mean(p) - body);
    for (int l : p.links) if (v > kTearOff * (0.6 + 0.8 * dice(beams[l].joint >= 0 ? beams[l].joint : l))) drop(l);
  }
  // Which pieces hang on nothing any more? Those fly as one, with what the wave gives them all together.
  std::vector<int> up(c.endNode - first); for (size_t i = 0; i < up.size(); i++) up[i] = int(i);
  auto top = [&](int i) { while (up[i] != i) i = up[i] = up[up[i]]; return i; };
  for (int l = c.firstBeam; l < c.endBeam; l++) if (beams[l].alive && !cut[l - c.firstBeam] && !(whole(parts[partOf_[beams[l].a]]) || whole(parts[partOf_[beams[l].b]]))) up[top(beams[l].a - first)] = top(beams[l].b - first);
  const int main = top(c.frameFront - first);
  std::vector<std::vector<int>> flying(up.size());
  for (int i = first; i < c.endNode; i++) if (!whole(parts[partOf_[i]]) && top(i - first) != main) flying[top(i - first)].push_back(i);
  int count = 0;
  for (const std::vector<int>& own : flying) if (own.size() >= 3) {
    Vec3 mid{}, push{}, turn{}; double mass = 0, wide = 0; bool new_ = false;
    for (int i : own) { const double m = nodes[i].mass; mid = mid + pos[i] * m; push = push + dv(i) * m; mass += m; new_ = new_ || b.cell[i] >= 0; }
    if (!new_ || length(mid * (1 / mass) - b.at) > reach + 1) continue;  // torn off by an earlier shell, and lies elsewhere
    mid = mid * (1 / mass); push = push * (1 / mass);
    for (int i : own) { const Vec3 d = pos[i] - mid; turn = turn + cross(d, dv(i)) * nodes[i].mass; wide += dot(d, d) * nodes[i].mass; }
    turn = turn * (1 / std::max(wide, 1e-6)); if (const double w = length(turn); w > 22) turn = turn * (22 / w);
    push = push + Vec3{0, 0, 1.5 + 2 * dice(unsigned(own[0]))};
    for (int i : own) dv(i) = push + cross(turn, pos[i] - mid);
    if (const Part& p = parts[partOf_[own[0]]]; p.solid() && own.size() < p.nodes.size() / 2) count++;
  }
  // A wheel or the engine does not go along with a loose piece of sheet metal.
  for (int q = c.body; q < c.endPart; q++) if (whole(parts[q])) for (int l : parts[q].links) { const int i = partOf_[beams[l].a] == q ? beams[l].b : beams[l].a; if (!whole(parts[partOf_[i]]) && top(i - first) != main) drop(l); }
  // Metal between two pieces is gone: nothing can touch it any more.
  for (int q = c.body; q < c.endPart; q++) { Part& p = parts[q]; if (whole(p)) continue; const std::vector<int> before = p.surface;
    std::erase_if(p.surface, [&](int t) { const Triangle& o = triangles[t]; return top(o.a - first) != top(o.b - first) || top(o.b - first) != top(o.c - first); });
    if (p.surface.size() != before.size() && p.whole.empty()) p.whole = before; }
  if (count) mark(triangles.empty() ? 0 : c.firstTriangle, b.at, {}, count, 4, &b, time);
}

void World::stepBlasts(double dt) {
  for (Blast& b : blasts) {
    b.front += dt * kSound * std::sqrt(1 + 6.0 / 7 * std::min(pressureAt(b.front), 10.0) / kAir);  // it outruns sound while it is strong
    for (; b.cut < b.cuts.size() && b.cuts[b.cut].r <= b.front; b.cut++) if (Beam& o = beams[b.cuts[b.cut].beam]; o.alive) breakBeam(o);
    std::vector<Vec3> gained(cars.size());
    for (; b.next < b.pushes.size() && b.pushes[b.next].r <= b.front; b.next++) { const Blast::Push& p = b.pushes[b.next]; shove(p.node, p.dv); gained[carOf_[p.node]] = gained[carOf_[p.node]] + p.dv * nodes[p.node].mass; }
    for (size_t k = 0; k < cars.size(); k++) if (dot(gained[k], gained[k]) > 1) { kicked(cars[k], b.at, gained[k]); cars[k].blasted = true; cars[k].blastedAt = b.born; }
    splinters(b);
    for (size_t i = 0; i < b.late.size();) {
      const Blast::Late q = b.late[i]; if (q.when > time) { i++; continue; }
      for (int n : {q.a, q.b, q.c}) shove(n, q.dv);
      hurt(cars[q.car], q.at, q.way, q.mass, q.energy); b.late[i] = b.late.back(); b.late.pop_back();
    }
  }
  blasts.erase(std::remove_if(blasts.begin(), blasts.end(), [](const Blast& b) { return b.next >= b.pushes.size() && b.thrown >= kSplinters && b.late.empty(); }), blasts.end());
}

// The case of a shell breaks into thousands of pieces: many tiny ones and few heavy ones, most of them off to its sides.
void World::splinters(Blast& b) {
  auto dice = [&](unsigned k) { unsigned h = b.seed + unsigned(b.thrown) * 2654435761u + k * 40503u; h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16; return (h + 0.5) / 4294967296.0; };
  const Vec3 side = unit(cross(b.axis, std::fabs(b.axis.z) < 0.9 ? Vec3{0, 0, 1} : Vec3{1, 0, 0})), top = cross(side, b.axis);
  struct Meet { double u; int triangle, wheel, car; }; static thread_local std::vector<Meet> met;
  for (int followed = 0; b.thrown < kSplinters && followed < kPerStep; b.thrown++) {
    const double turn = 2 * 3.14159265 * dice(1), lean = dice(2) < 0.55 ? 0.5 * (dice(3) + dice(4) - 1) : 2 * dice(3) - 1, flat = std::sqrt(1 - lean * lean);
    const Vec3 way = side * (flat * std::cos(turn)) + top * (flat * std::sin(turn)) + b.axis * lean;
    const double l = std::log(1 / dice(5)), mass = std::clamp(kSplinterGram * l * l, 0.00003, 0.08), size = std::cbrt(6 * mass / (3.14159265 * kSteel)) * (1 + 0.4 * dice(6)), drag = kSlowed / std::cbrt(mass * 1000);
    Vec3 to = b.at + way * kSplinterReach; met.clear();
    auto reaches = [&](const Box& o) {  // whether its way passes through this box
      double in = 0, out = 1; const double p[] = {b.at.x, b.at.y, b.at.z}, d[] = {to.x - b.at.x, to.y - b.at.y, to.z - b.at.z}, lo[] = {o.lo.x, o.lo.y, o.lo.z}, hi[] = {o.hi.x, o.hi.y, o.hi.z};
      for (int k = 0; k < 3; k++) { if (std::fabs(d[k]) < 1e-9) { if (p[k] < lo[k] || p[k] > hi[k]) return false; continue; } double s = (lo[k] - p[k]) / d[k], e = (hi[k] - p[k]) / d[k]; if (s > e) std::swap(s, e); in = std::max(in, s); out = std::min(out, e); }
      return in <= out;
    };
    bool any = false; for (const Car& c : cars) any = any || (c.splinters < kMostHoles && reaches(c.bounds));
    if (!any) continue;
    followed++;
    if (const Met wall = trace(b.at, to, -2); wall.what) to = b.at + (to - b.at) * wall.u;
    const Vec3 d = to - b.at; const double far = length(d); if (far < 0.01) continue;
    for (size_t k = 0; k < cars.size(); k++) if (const Car& c = cars[k]; reaches(c.bounds)) {
      for (int q = c.body; q < c.endPart; q++) if (!parts[q].surface.empty() && reaches(parts[q].bounds)) for (int t : parts[q].surface) {
        const Vec3 p = pos[triangles[t].a], e = pos[triangles[t].b] - p, f = pos[triangles[t].c] - p, h = cross(d, f); const double det = dot(e, h); if (std::fabs(det) < 1e-12) continue;
        const Vec3 s = b.at - p; const double u = dot(s, h) / det; if (u < 0 || u > 1) continue;
        const Vec3 w = cross(s, e); const double v = dot(d, w) / det, at = dot(f, w) / det; if (v < 0 || u + v > 1 || at < 0 || at > 1) continue;
        met.push_back({at, t, -1, int(k)});
      }
      for (size_t q = 0; q < c.wheels.size(); q++) { const Wheel& w = c.wheels[q]; const Vec3 n = unit(pos[w.left] - pos[w.right]), hub = (pos[w.left] + pos[w.right]) * 0.5; const double e = dot(n, d); if (std::fabs(e) < 1e-9) continue;
        const double u = dot(n, hub - b.at) / e; if (u > 0 && u < 1) if (const double r = length(b.at + d * u - hub); r < w.radius) met.push_back({u, -1, int(q), int(k)}); }
    }
    std::sort(met.begin(), met.end(), [](const Meet& p, const Meet& q) { return p.u < q.u; });
    double speed = kSplinterSpeed * (0.8 + 0.4 * dice(7)), gone = 0, when = b.born; bool first = true;
    for (const Meet& m : met) {
      Car& c = cars[m.car]; const double step = far * m.u - gone, was = speed; gone = far * m.u;
      speed *= std::exp(-drag * step); when += step / std::max(0.5 * (was + speed), 1.0);
      const double energy = 0.5 * mass * speed * speed; if (energy < 1) break;
      const Vec3 at = b.at + d * m.u;
      if (m.wheel >= 0) { if (!c.tracked && energy > 25) c.wheels[m.wheel].hiss = std::max(c.wheels[m.wheel].hiss, std::min(1.6, 60 * size)); speed *= 0.4; if (c.tracked) break; continue; }
      const Triangle& t = triangles[m.triangle]; const Vec3 n = unit(cross(pos[t.b] - pos[t.a], pos[t.c] - pos[t.a])); const double square = dot(way, n), thick = c.tracked ? 0.04 : 0.0009 * std::pow(c.heft, 0.3);
      const double cost = 5.6e9 * std::pow(size * thick, 1.5) / std::max(std::fabs(square), 0.3) * (square > 0 ? 2.5 : 1);  // what is inside takes its share before it comes out again
      const bool through = energy > cost;
      if (c.splinters < kMostHoles) { c.splinters++; mark(m.triangle, at, way, size * (through ? 1.15 : 0.9), through ? (square > 0 ? 1 : 0) : 2, first ? &b : nullptr, when); }
      first = false;
      const double after = through ? std::sqrt(2 * (energy - cost) / mass) : 0; const Vec3 dv = way * (mass * (speed - after) / (nodes[t.a].mass + nodes[t.b].mass + nodes[t.c].mass));
      b.late.push_back({when, m.car, t.a, t.b, t.c, dv, at, way, mass, c.tracked ? 0 : energy - cost});
      if (!through) break;
      speed = after;
    }
  }
}

/** What a splinter meets behind the metal it has gone through. */
void World::hurt(Car& c, Vec3 at, Vec3 way, double mass, double energy) {
  if (energy <= 0) return;
  auto beside = [&](Vec3 p, double& along) { const Vec3 d = p - at; along = dot(d, way); return length(d - way * along); };
  double along;
  if (mass > 0.015) for (int i = c.firstBeam; i < c.endBeam; i++) if (Beam& b = beams[i]; b.alive && beside((pos[b.a] + pos[b.b]) * 0.5, along) < kBeamCut && std::fabs(along) < 0.2) breakBeam(b);
  for (int i : c.cooler) if (beside((pos[beams[i].a] + pos[beams[i].b]) * 0.5, along) < 0.12 && along > 0 && along < 1.2) { c.leak = std::min(1.0, c.leak + 0.12 + 6 * std::cbrt(mass)); break; }
  if (c.fuels) for (int i : c.tankBeams) if (beside((pos[beams[i].a] + pos[beams[i].b]) * 0.5, along) < 0.1 && along > 0 && along < 1.2) { c.hole = std::min(8e-4, c.hole + 2e-5 + 3e-4 * std::cbrt(mass)); break; }
  for (int q = c.body; q < c.endPart; q++) if (parts[q].isBlock) {
    Vec3 mid{}; for (int i : parts[q].nodes) mid = mid + pos[i] * (1.0 / parts[q].nodes.size());
    if (beside(mid, along) < 0.32 && along > 0 && along < 2.5 && (c.pierced += energy) > kStall * c.heft) c.dead = true;
  }
}
