#include "world.h"
#include "cores.h"
#include <algorithm>

// Written out, these become one instruction each. The ready-made ones take several, to handle NaN.
inline f4 least(f4 a, f4 b) { return a < b ? a : b; }
inline f4 most4(f4 a, f4 b) { return a > b ? a : b; }
namespace {
constexpr double kGravity = 9.81;
constexpr double kGroundStiffness = 2e5, kGroundDamping = 600, kGroundFriction = 0.5;
constexpr double kSolidStiffness = 1e6, kSolidPerKg = 4e5, kPoleStiffness = 3e5, kPolePerKg = 3.5e4, kObstacleFriction = 0.4;
// An engine that has come off is a lump of cast iron: it lands with a thud, digs in and stays. As damping per kg of each corner.
constexpr double kBlockThud = 220, kBlockDrag = 0.75, kBlockOnMetal = 260;
constexpr double kHardening = 0.8;        // yield force gain at 100% permanent strain
// Steel gives way more easily when bent slowly: the share of its yield force it keeps then, what a very fast hit adds, and the
// rate (lengths per second) halfway. At the 56 km/h of most crash tests this comes to about 1.
constexpr float kSlowYield = 0.8f, kFastYield = 0.35f, kHalfRate = 8;
constexpr double kApartFor = 0.3, kBlow = 1, kWeakFor = 1, kCrooked = 0.07;  // s without any touch until the next one is a new blow; g of a push that is one; s that metal gives way as usual after it; rad
constexpr double kDensifyAt = 0.3;        // fraction of original length where a beam is fully crushed
constexpr double kDensifyStiffness = 1.5e6;
constexpr double kBuckles = 1500, kBuckled = 0.3;  // N on one point per car's heft; what the beams there still hold
constexpr double kBumpStop = 2.5e5;       // stiffness of the suspension's end stops
// Parts touch each other and the body as if every node were a ball. Structure nodes sit about 0.3 m apart, so balls that
// meet at 0.2 m leave no gap a part could fall through.
constexpr double kFrictionShare = 0.06;  // less for the light nodes of a fine mesh, which have more neighbours
constexpr double kPartReach = 0.2, kPartStiffness = 1e5, kPartDamping = 60, kPartFriction = 0.4, kTrackFriction = 0.9;
constexpr double kBlockWide = 0.52, kBlockTall = 0.34;  // half the width and height of the engine with all that is bolted to it, which pushes the firewall
constexpr double kRestForce = 2500;       // N: metal pressed against the engine gives way until only this push is left
constexpr double kBlockSlip = 0.08;        // a node that turns up deeper than this came in from the side
constexpr double kBlockFirmness = 3;       // the engine against sheet metal, compared with sheet against sheet
constexpr double kPairMargin = 0.3;       // with a new list every 10 steps, enough for 60 m/s closing speed; the most that is ever needed
constexpr unsigned kPairSteps = 10;
constexpr double kWhole = 9;                // m: no part is as long as this, unless scraps of it lie far away
// Two cars touch where a node of one meets the surface of the other. The surface only ever pushes outward, so cars that have
// crushed into each other can slide apart again. Wheels reach further, for their tires.
constexpr double kWheelReach = 0.28, kCarStiffness = 6e5, kCarPerKg = 2e5, kMostCover = 0.25, kCarDeepest = 0.45, kSheetDeepest = 0.2;
constexpr double kTireSide = 0.02;        // how far a tire stands out beyond the end of its axle, sideways
constexpr double kBlockDeepest = 0.2;     // no deeper than this may metal creep into the engine as the pressure fades
constexpr double kSettleRate = 60;        // per second: how fast the pressure between crushed metal and the engine fades
constexpr int kSettleSteps = 5;
constexpr double kPanelSettle = 120, kHingeSettle = 5;  // share of the wobble lost per second: within a panel, and swinging on what still holds it
constexpr double kFacing = 0.2;         // cosine of the angle between a surface and the direction of the other car
constexpr double kEdgeRadius = 0.05;      // rounding of a block's upright edges
constexpr double kPoleDeepest = 0.6;
constexpr double kStillEnergy = 0.05, kStillTime = 0.3;  // a car this quiet (J) for this long (s) may sleep
constexpr int kTreePlaces = 48;            // trees that can be near the cars at once
constexpr double kTreeSide = 2.5;         // a tree gets a place when this close to a part, m, trunk included
constexpr double kWaterDrag = 2.5, kFloat = 0.45;  // 1/s, and the share of its weight a car loses under water
constexpr double kLanding = 3;             // g from which hitting the ground is one too: a wreck that scrapes along must not replace the crash
constexpr double kFelt = 0.3, kHitApart = 0.4;  // g from which a push counts as an impact, and s without one after which the next is another hit
constexpr double kFilterHz = 60;          // low-pass for the deceleration reading

// A light node cannot take the full push: it would swing faster than the time step can follow.
double groundStiffness(double mass, double heft) { return std::min(kGroundStiffness * heft, 4.5e5 * mass); }
double groundDamping(double mass) { return std::min(kGroundDamping, 1340 * mass); }
double partDamping(double mass) { return std::min(kPartDamping, 130 * mass); }
// The most the skin of a part stands outside its nodes, see tools/fit-shell.ts.
double coverOf(const Part& p) { return p.fitted ? 0.4 : p.solid() ? kMostCover : 0.13; }
double partStiffness(double mass) { return std::min(kPartStiffness, 2.4e5 * mass); }
double carStiffness(double light) { return std::clamp(kCarPerKg * light, partStiffness(light), kCarStiffness); }
// Many beams of one crumpled corner can be squashed at once, so each gets a small share.
double densifyStiffness(double a, double b) { return std::min(kDensifyStiffness, 2.2e6 * a * b / (a + b)); }

bool isNear(const Box& a, const Box& b, double margin) {
  return a.lo.x < b.hi.x + margin && b.lo.x < a.hi.x + margin && a.lo.y < b.hi.y + margin && b.lo.y < a.hi.y + margin &&
         a.lo.z < b.hi.z + margin && b.lo.z < a.hi.z + margin;
}
bool isNear(const Box& a, const Pole& o) {
  double m = o.radius + 0.15 + kPairMargin;
  return a.lo.x < o.x + m && a.hi.x > o.x - m && a.lo.y < o.y + m && a.hi.y > o.y - m && a.hi.z > o.bottom - 0.5;
}
bool isNear(const Box& a, const Solid& o) {  // could any corner be inside every face?
  for (const Face& f : o.faces) {
    double least = std::min(f.n.x * a.lo.x, f.n.x * a.hi.x) + std::min(f.n.y * a.lo.y, f.n.y * a.hi.y) + std::min(f.n.z * a.lo.z, f.n.z * a.hi.z);
    if (least > f.d + 0.15 + kPairMargin) return false;
  }
  return true;
}
void grow(Box& b, Vec3 p) {
  b.lo = {std::min(b.lo.x, p.x), std::min(b.lo.y, p.y), std::min(b.lo.z, p.z)};
  b.hi = {std::max(b.hi.x, p.x), std::max(b.hi.y, p.y), std::max(b.hi.z, p.z)};
}
// Closest point of triangle abc to p, as weights of the corners (Ericson, Real-Time Collision Detection).
struct Closest { double u, v, w; bool inside; };
Closest closest(Vec3 p, Vec3 a, Vec3 b, Vec3 c) {
  Vec3 ab = b - a, ac = c - a, ap = p - a;
  double d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return {1, 0, 0, false};
  Vec3 bp = p - b;
  double d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return {0, 1, 0, false};
  double vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { double v = d1 / (d1 - d3); return {1 - v, v, 0, false}; }
  Vec3 cp = p - c;
  double d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return {0, 0, 1, false};
  double vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { double w = d2 / (d2 - d6); return {1 - w, 0, w, false}; }
  double va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { double w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return {0, 1 - w, w, false}; }
  double k = 1 / (va + vb + vc);
  return {1 - vb * k - vc * k, vb * k, vc * k, true};
}
const Box kNowhere{{1e9, 1e9, 1e9}, {-1e9, -1e9, -1e9}};
}  // namespace

Terrain::Spot Terrain::at(double x, double y) const {
  double gx = std::clamp((x - left) / cell, 0.0, side - 1.001), gy = std::clamp((y - low) / cell, 0.0, rows - 1.001);
  int i = int(gx), j = int(gy), o = j * side + i;
  double u = gx - i, v = gy - j, b = height[o + 1], c = height[o + side], h, sx, sy;
  if (u + v < 1) { double a = height[o]; sx = b - a; sy = c - a; h = a + sx * u + sy * v; }
  else { double d = height[o + side + 1]; sx = d - c; sy = d - b; h = d - sx * (1 - u) - sy * (1 - v); }
  double f = (1 - v) * ((1 - u) * firm[o] + u * firm[o + 1]) + v * ((1 - u) * firm[o + side] + u * firm[o + side + 1]);
  return {h, unit({-sx / cell, -sy / cell, 1}), f / 255};
}
// A quadratic B-spline through the heights. On the flat triangles a fast wheel would hit an edge about every metre and hop.
Terrain::Spot Terrain::smoothAt(double x, double y) const {
  const double gx = std::clamp((x - left) / cell, 1.0, side - 2.001), gy = std::clamp((y - low) / cell, 1.0, rows - 2.001);
  const int i = int(gx + 0.5), j = int(gy + 0.5);
  const double u = gx - i, v = gy - j;
  const double wx[] = {0.5 * (0.5 - u) * (0.5 - u), 0.75 - u * u, 0.5 * (0.5 + u) * (0.5 + u)}, dx[] = {u - 0.5, -2 * u, u + 0.5};
  const double wy[] = {0.5 * (0.5 - v) * (0.5 - v), 0.75 - v * v, 0.5 * (0.5 + v) * (0.5 + v)}, dy[] = {v - 0.5, -2 * v, v + 0.5};
  double h = 0, sx = 0, sy = 0;
  for (int b = 0; b < 3; b++) for (int a = 0; a < 3; a++) {
    const double z = height[(j + b - 1) * side + i + a - 1];
    h += z * wx[a] * wy[b]; sx += z * dx[a] * wy[b]; sy += z * wx[a] * dy[b];
  }
  return {h, unit({-sx / cell, -sy / cell, 1}), at(x, y).firm};
}
Terrain::Spot Terrain::across(double x, double y) const {
  const double gx = (x - left) / cell, gy = (y - low) / cell; const int i = int(std::floor(gx + 0.5)), j = int(std::floor(gy + 0.5)); const double u = gx - i, v = gy - j;
  const double wx[] = {0.5 * (0.5 - u) * (0.5 - u), 0.75 - u * u, 0.5 * (0.5 + u) * (0.5 + u)}, dx[] = {u - 0.5, -2 * u, u + 0.5};
  const double wy[] = {0.5 * (0.5 - v) * (0.5 - v), 0.75 - v * v, 0.5 * (0.5 + v) * (0.5 + v)}, dy[] = {v - 0.5, -2 * v, v + 0.5};
  double h = 0, sx = 0, sy = 0;
  for (int b = 0; b < 3; b++) for (int a = 0; a < 3; a++) {
    const double X = left + (i + a - 1) * cell, Y = low + (j + b - 1) * cell; const Terrain& t = here(X, Y);
    const double z = t.height[size_t(std::clamp(int(std::lround((Y - t.low) / cell)), 0, rows - 1)) * side + std::clamp(int(std::lround((X - t.left) / cell)), 0, side - 1)];
    h += z * wx[a] * wy[b]; sx += z * dx[a] * wy[b]; sy += z * wx[a] * dy[b];
  }
  return {h, unit({-sx / cell, -sy / cell, 1}), here(x, y).at(x, y).firm};
}
double Terrain::highest(double x0, double y0, double x1, double y1) const {
  auto to = [&](double v, double from, int many, int up) { return std::clamp(int(std::floor((v - from) / cell)) + up, 0, many - 1); };
  double top = -1e9;
  for (int j = to(y0, low, rows, 0); j <= to(y1, low, rows, 1); j++) for (int i = to(x0, left, side, 0); i <= to(x1, left, side, 1); i++) top = std::max(top, double(height[j * side + i]));
  return top;
}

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

void World::firm(int i, double times, double hold) {
  Beam& b = beams[i]; b.yieldForce *= times; b.maxStretch *= hold; b.wear *= hold;
  if (const int l = lane_[i]; l >= 0) { Quad& q = quads_[size_t(l / 4)]; q.yield[l % 4] *= float(times); q.longest[l % 4] = float(b.originalLength * (1 + b.maxStretch)); q.wear[l % 4] = float(b.wear); }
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
  const double rx = std::fabs(u.x) * hx + std::fabs(v.x) * hy, ry = std::fabs(u.y) * hx + std::fabs(v.y) * hy; solids.back().bounds = {{x - rx, y - ry, -1e9}, {x + rx, y + ry, height}};
  for (int i : {-1, 1}) for (int j : {-1, 1}) {
    Vec3 e = c + u * (i * (hx - kEdgeRadius)) + v * (j * (hy - kEdgeRadius));
    posts_.push_back({e.x, e.y, kEdgeRadius, height});
  }
}

// Wedge rising along `yaw` from ground level at (x, y) to `height` above it, then a sheer drop.
void World::addRamp(double x, double y, double len, double hw, double height, double yaw, double z, double deep) {
  Vec3 u{std::cos(yaw), std::sin(yaw), 0}, v{-u.y, u.x, 0}, c{x, y, z};
  Vec3 slope = unit({-u.x * height, -u.y * height, len});
  solids.push_back({{{slope, dot(slope, c)}, {u, dot(u, c) + len}, {v, dot(v, c) + hw}, {v * -1, -dot(v, c) + hw}}, true});
  Box& b = solids.back().bounds; b = {{1e9, 1e9, -1e9}, {-1e9, -1e9, z + std::max(height, 0.0)}}; for (double s : {0.0, len}) for (double t : {-hw, hw}) { const Vec3 e = c + u * s + v * t; b.lo.x = std::min(b.lo.x, e.x); b.lo.y = std::min(b.lo.y, e.y); b.hi.x = std::max(b.hi.x, e.x); b.hi.y = std::max(b.hi.y, e.y); }
  if (deep > 0) { solids.back().faces.push_back({{0, 0, -1}, deep - z}); b.lo.z = z - deep; }
}
void World::addPole(double x, double y, double radius) { poles.push_back({x, y, radius}); posts_.push_back({x, y, radius}); }
void World::spanPole(double bottom, double top) { for (Pole* p : {&poles.back(), &posts_.back()}) { p->bottom = bottom; p->height = top; } }

void World::addTriangle(int a, int b, int c) { triangles.push_back({a, b, c}); }

void World::setVelocity(int car, Vec3 v) {
  Car& c = cars[car];
  for (int i = c.firstNode; i < c.endNode; i++) vel[i] = v;
  Vec3 ahead = unit(pos[c.frameFront] - pos[c.frameBack]);
  for (Wheel& w : c.wheels) w.spin = dot(v, ahead) / w.radius;
}

void World::setTumble(int car, Vec3 spin) {
  Car& c = cars[car];
  Vec3 middle{};
  for (int i = c.firstNode; i < c.endNode; i++) middle = middle + pos[i] * (nodes[i].mass / c.mass);
  for (int i = c.firstNode; i < c.endNode; i++) vel[i] = vel[i] + cross(spin, pos[i] - middle);
  c.tumbles = true;
}

void World::start() {
  for (Car& c : cars) for (Wheel& w : c.wheels) for (int i = c.firstBeam; i < c.endBeam && w.strut < 0; i++) if (beams[i].travel > 0 && beams[i].a == w.top) w.strut = i;
  for (const Car& c : cars) for (const Wheel& w : c.wheels) nodes[nodes[w.left].shell > nodes[w.right].shell ? w.left : w.right].axle = nodes[w.left].shell > nodes[w.right].shell ? w.right : w.left;
  for (Car& c : cars) if (c.tracked) {
    for (Track& t : c.tracks) parts[t.part].fitted = true;
    for (Motor& m : c.motors) parts[m.part].fitted = true;
    for (const Wheel& w : c.wheels) { nodes[w.left].axle = w.right; nodes[w.right].axle = w.left; }
  } else for (const Wheel& w : c.wheels) if (partOf_[w.left] != c.body) { Part& p = parts[partOf_[w.left]]; p.isWheel = true; p.wheelReach = std::max({kWheelReach, nodes[w.left].shell, nodes[w.right].shell}); }
  for (size_t p = 0; p < parts.size(); p++) cars[parts[p].car].endPart = int(p) + 1;
  int room = 0;
  for (size_t i = 0; i < nodes.size(); i++) {
    parts[partOf_[i]].nodes.push_back(int(i));
    if (!parts[partOf_[i]].isBody) { slot_[i] = room; room += cars[carOf_[i]].endNode - cars[carOf_[i]].firstNode; }
  }
  for (size_t i = 0; i < beams.size(); i++) {
    int p = partOf_[beams[i].a], q = partOf_[beams[i].b];
    if (p != q) for (int k : {p, q}) if (!parts[k].isBody && !(parts[k].isHull && !parts[p].isBody && !parts[q].isBody)) parts[k].links.push_back(int(i));  // what hangs on a cab does not hold it
  }
  // Parts that fit snugly start closer than the contact distance, so each pair only touches once pressed closer than new.
  reach_.assign(room, 0);
  for (size_t i = 0; i < nodes.size(); i++) if (slot_[i] >= 0) for (int j = cars[carOf_[i]].firstNode; j < cars[carOf_[i]].endNode; j++) {
    int p = partOf_[i], q = partOf_[j];
    if (p == q || parts[p].isWheel || parts[q].isWheel || parts[p].fitted || parts[q].fitted) continue;  // fitted wheels: see updateParts
    reachOf(int(i), j) = float(std::min(kPartReach, 0.95 * length(pos[i] - pos[j])));
  }
  for (size_t i = 0; i < triangles.size(); i++) parts[partOf_[triangles[i].a]].surface.push_back(int(i));
  for (size_t i = triangles.size(); i-- > 0;) cars[carOf_[triangles[i].a]].firstTriangle = int(i);
  if (terrain) {  // empty places, filled by findTrees
    treePosts_ = int(posts_.size()); treePoles_ = int(poles.size());
    nearTrees_.assign(kTreePlaces, -1);
    for (int i = 0; i < kTreePlaces; i++) addPole(1e9, 1e9, 0);
  }
  pressed_.assign(cars.size() * cars.size(), {});
  sides_.assign(posts_.size() * cars.size(), {}); metPosts_.assign(cars.size(), {});
  axleSlot_.assign(nodes.size(), -1); axles_ = 0; for (size_t i = 0; i < nodes.size(); i++) if (nodes[i].axle >= 0) axleSlot_[i] = axles_++;
  tireHeld_.assign(solids.size() * axles_, 0);
  sortSolids();
  behind_.assign(nodes.size(), {}); nearBlock_.assign(parts.size(), {}); blockHalf_.assign(parts.size(), {});
  packBeams();
  startPieces();
  startHitches();
  e_ = {};
  Energy now = energy();
  e_.start = now.kinetic + now.elastic;
  newCars_ = cars; newBeams_ = beams; newQuads_ = quads_;
}

void World::place(int k, const float* at, Vec3 v, double yaw, const float* kept) {
  auto held = [&] { Energy e = energy(); return e.kinetic + e.elastic + e.gravity; };
  Car& c = cars[k];
  for (Rope& r : ropes) for (auto& e : r.end) if (e.kind == 1 && e.index == k) r.held = false;
  const double before = held() + c.contact;
  c = newCars_[k];
  auto mine = [&](int node) { return node >= c.firstNode && node < c.endNode; };
  for (int i = c.firstBeam; i < c.endBeam; i++) beams[i] = newBeams_[i];
  for (int i = c.firstNode; i < c.endNode; i++) nodes[i].buckled = false;
  std::copy(newQuads_.begin() + c.firstQuad, newQuads_.begin() + c.endQuad, quads_.begin() + c.firstQuad);
  if (kept) harm(k, kept);
  for (int p : metPosts_[k]) { auto& all = sides_[size_t(p) * cars.size() + k]; for (const Side& s : all) e_.damping += s.energy; all.clear(); }
  metPosts_[k].clear();
  for (size_t p = 0; p < parts.size(); p++) {
    const bool own = parts[p].car == k;
    if (own) parts[p].state = PartState::fixed;
    if (own && parts[p].isWheel) for (int a : parts[p].nodes) for (int b = c.firstNode; b < c.endNode; b++) {  // fitted wheels touch nothing of their own car
      reachOf(a, b) = 0;
      if (slot_[b] >= 0) reachOf(b, a) = 0;
    }
  }
  for (const Near& n : near_) if (mine(n.node) || parts[n.part].car == k) { Pressed& o = pressed(n); e_.damping += o.energy; o = {}; }  // all others are empty, see findPairs
  Vec3 middle = Vec3{at[(c.frameFront - c.firstNode) * 3], at[(c.frameFront - c.firstNode) * 3 + 1], 0};
  c.bounds = kNowhere;
  for (int i = c.firstNode; i < c.endNode; i++) {
    const float* p = at + (i - c.firstNode) * 3;
    pos[i] = {p[0], p[1], p[2]};
    vel[i] = v + cross({0, 0, yaw}, {p[0] - middle.x, p[1] - middle.y, 0});
    light_[i].force = {};
    grow(c.bounds, pos[i]);
  }
  for (Part& p : parts) if (p.car == k) { p.bounds = kNowhere; for (int i : p.nodes) if (mine(i)) grow(p.bounds, pos[i]); }
  Vec3 ahead = unit(pos[c.frameFront] - pos[c.frameBack]);
  c.forwardSpeed = dot(v, ahead);
  for (Wheel& w : c.wheels) w.spin = c.forwardSpeed / w.radius;
  matchGear(c);
  e_.work += held() - before;
  near_.clear(); pairs_.clear(); if (size_t(k) < own_.size()) own_[k].clear();
  for (Part& p : parts) if (p.car == k && !p.whole.empty()) { p.surface = p.whole; p.whole.clear(); }
  c.blasted = false;
  partTick_ = 0;  // look for contacts at once
  if (kept) updateParts();
}

void World::putAway(int k) {
  static thread_local std::vector<float> at;
  at.clear();
  for (int i = newCars_[k].firstNode; i < newCars_[k].endNode; i++) { at.push_back(float(pos0[i].x)); at.push_back(float(pos0[i].y)); at.push_back(float(pos0[i].z)); }
  place(k, at.data(), {}, 0);
  cars[k].asleep = true;
}

void World::setPart(int node, int part) {
  int car = carOf_[node], index = cars[car].body + part;
  while (int(parts.size()) <= index) { parts.push_back({}); parts.back().car = car; }
  partOf_[node] = index;
}

// Whatever the spring still held, and any pole's push on the beam, is lost as fracture energy.
void World::breakBeam(Beam& b) {
  if (int l = lane_[&b - beams.data()]; l >= 0) {
    Quad& q = quads_[l / 4];
    int i = l % 4;
    b.restLength = q.rest[i]; b.strain = q.strain[i];
    q.stiffness[i] = q.softness[i] = q.damping[i] = q.squash[i] = 0;
    q.longest[i] = q.wear[i] = 1e9f;
  }
  double len = length(pos[b.b] - pos[b.a]), x = len - b.restLength - b.actuation;
  double over = std::fabs(len - b.originalLength) - b.travel, q = kDensifyAt * b.originalLength - len;
  b.alive = false;
  brokenBeams++;
  cars[carOf_[b.a]].broken++;
  e_.fracture += 0.5 * b.stiffness * x * x;
  if (b.travel > 0 && over > 0) e_.fracture += 0.5 * kBumpStop * (b.stop > 0 ? b.stop : heftOf(b.a)) * over * over;
  if (q > 0) e_.fracture += 0.5 * densifyStiffness(nodes[b.a].mass, nodes[b.b].mass) * q * q;
  const int id = int(&b - beams.data()), car = carOf_[b.a];
  for (int k : metPosts_[car]) if (auto& all = sides_[size_t(k) * cars.size() + car]; !all.empty()) { Side& s = all[id - cars[car].firstBeam]; e_.fracture += s.energy; s = {}; }
}

// How far a tire reaches from the outer end of its axle in direction n: a disc, not a ball, or cars side by side would meet on thin air.
double World::tireReach(int node, Vec3 n, double size) const {
  if (nodes[node].axle < 0) return size;
  double across = std::min(1.0, std::fabs(dot(n, unit(pos[node] - pos[nodes[node].axle]))));
  return size * (1 - across * across) + kTireSide * across;  // squared: a body leaning a little toward the tire is not met by its rim, which the wheel arch covers
}

// Contact distance of two nodes in the same car. Only one of them has a row unless both are in parts; then the later part's row counts.
float& World::reachOf(int i, int j) { return reach_[slot_[i] + j - cars[carOf_[i]].firstNode]; }
double World::fitReach(int i, int j) {
  if (slot_[i] < 0 || (slot_[j] >= 0 && partOf_[j] > partOf_[i])) std::swap(i, j);
  return slot_[i] < 0 ? 0 : reachOf(i, j);
}

// Which parts hang loose or have come off.
void World::updateParts() {
  for (const Car& c : cars) if (!c.tracked) for (const Wheel& w : c.wheels) {  // a wheel that has lost an arm tears off the rest
    size_t held = 0;
    for (int l : w.links) held += beams[l].alive;
    if (held * 3 < w.links.size() * 2) for (int l : parts[partOf_[w.left]].links) if (beams[l].alive) breakBeam(beams[l]);
  }
  for (Part& part : parts) {
    if (part.isBody || part.state == PartState::off) continue;
    size_t held = 0;
    for (int l : part.links) held += beams[l].alive;
    if (held == part.links.size()) continue;
    part.state = held ? PartState::loose : PartState::off;
    if (held || !(part.isWheel || part.fitted)) continue;
    // A wheel that has just come off starts to collide. Its current gaps are the limit, so nothing is pushed apart suddenly.
    for (const Part& other : parts) {
      if (&other == &part || other.car != part.car || ((other.isWheel || other.fitted) && other.state != PartState::off)) continue;
      for (int a : part.nodes) for (int b : other.nodes) {
        bool mine = other.isBody || partOf_[a] > partOf_[b];
        reachOf(mine ? a : b, mine ? b : a) = float(std::min(kPartReach, length(pos[a] - pos[b])));
      }
    }
  }
}

// A forest has far too many trees to check. Those near a part get a place among the poles, and keep it until they are far away again.
void World::findTrees() {
  const auto landOf = [&](int k) -> const Terrain& { return k ? terrain->beyond[size_t(k - 1)] : *terrain; }; const int lands = 1 + int(terrain->beyond.size()), many = terrain->treeSide * terrain->treeSide;
  auto gap = [&](const Part& p, const float* tree) {
    return std::max({p.bounds.lo.x - tree[0], tree[0] - p.bounds.hi.x, p.bounds.lo.y - tree[1], tree[1] - p.bounds.hi.y});
  };
  auto put = [&](int place, const float* tree) {
    Pole o = tree ? Pole{tree[0], tree[1], tree[2]} : Pole{1e9, 1e9, 0};
    poles[treePoles_ + place] = posts_[treePosts_ + place] = o;
    for (size_t k = 0; k < cars.size(); k++) sides_[(treePosts_ + place) * cars.size() + k].clear();
  };
  for (int k = 0; k < kTreePlaces; k++) if (nearTrees_[k] >= 0) {
    const float* tree = &landOf(nearTrees_[k] / many).trees[size_t(nearTrees_[k] % many) * 3];
    bool wanted = false;
    for (const Part& p : parts) if (gap(p, tree) < kTreeSide + 0.5) { wanted = true; break; }
    if (!wanted) { nearTrees_[k] = -1; put(k, nullptr); }
  }
  for (const Part& p : parts) {
    if (cars[p.car].asleep) continue;
    for (int l = 0; l < lands; l++) {
      const Terrain& t = landOf(l); if (lands > 1 && !(t.covers(p.bounds.lo.x, p.bounds.lo.y, 60) || t.covers(p.bounds.hi.x, p.bounds.hi.y, 60))) continue;
    auto to = [&](double v, double from) { return std::clamp(int(std::floor((v - from) / t.treeCell)), 0, t.treeSide - 1); };
    for (int j = to(p.bounds.lo.y - kTreeSide, t.low); j <= to(p.bounds.hi.y + kTreeSide, t.low); j++)
      for (int i = to(p.bounds.lo.x - kTreeSide, t.left); i <= to(p.bounds.hi.x + kTreeSide, t.left); i++) {
        const int place_ = j * t.treeSide + i, id = l * many + place_;
        const float* tree = &t.trees[size_t(place_) * 3];
        if (tree[2] <= 0 || gap(p, tree) > kTreeSide || std::find(nearTrees_.begin(), nearTrees_.end(), id) != nearTrees_.end()) continue;
        auto place = std::find(nearTrees_.begin(), nearTrees_.end(), -1);
        if (place == nearTrees_.end()) return;
        *place = id;
        put(int(place - nearTrees_.begin()), tree);
      }
    }
  }
}

// How far two parts can close in before the next search: at their present speeds, with a reserve for being pushed faster.
double World::reachBefore(const Part& a, const Part& b) const {
  return 0.04 + 1.3 * kPairSteps * stepDt_ * (length(a.speed - b.speed) + a.spread + b.spread);
}

void World::refreshSurface(const Part& q) {
  auto place = [](Vec3 v) { return f4{float(v.x), float(v.y), float(v.z), 0}; };
  for (int t : q.surface) {
    Triangle& o = triangles[t];
    Vec3 a = pos[o.a], b = pos[o.b], c = pos[o.c], m = (a + b + c) * (1 / 3.0);
    o.facing = unit(cross(b - a, c - a));
    o.size = 1.15 * std::sqrt(std::max({dot(a - m, a - m), dot(b - m, b - m), dot(c - m, c - m)})) + 0.01;  // with room for stretching until the next search
    o.lo = least(least(place(a), place(b)), place(c)); o.hi = most4(most4(place(a), place(b)), place(c));
  }
}
Vec3 World::nearestOn(Vec3 p, Vec3 a, Vec3 b, Vec3 c, bool& inside) { Closest q = closest(p, a, b, c); inside = q.inside; return {q.u, q.v, q.w}; }

// A scrap that has been blown far off its part would make the part look as big as the way it has flown, and everything on it near everything there.
// So its place counts no longer: the box is that of the nodes around the middle one.
void World::dropScraps(Part& p) {
  static thread_local std::vector<double> at;
  double mid[3]; int k = 0;
  for (double Vec3::*axis : {&Vec3::x, &Vec3::y, &Vec3::z}) {
    at.clear(); for (int i : p.nodes) at.push_back(pos[i].*axis);
    std::nth_element(at.begin(), at.begin() + at.size() / 2, at.end()); mid[k++] = at[at.size() / 2];
  }
  p.bounds = kNowhere;
  for (int i : p.nodes) if (const Vec3 d = pos[i] - Vec3{mid[0], mid[1], mid[2]}; std::max({std::fabs(d.x), std::fabs(d.y), std::fabs(d.z)}) < 0.65 * kWhole) grow(p.bounds, pos[i]);
  if (p.bounds.lo.x > p.bounds.hi.x) for (int i : p.nodes) grow(p.bounds, pos[i]);
}

// Lists the nodes of different parts or cars that could touch before the next update.
void World::findPairs() {
  cores::each(int(cars.size()), [&](int k) { Car& c = cars[k]; if (c.asleep) return; c.bounds = kNowhere; for (int q = c.body; q < c.endPart; q++) {
    Part& p = parts[q];
    p.bounds = kNowhere;
    p.speed = {}; p.spread = 0;
    for (int i : p.nodes) { grow(p.bounds, pos[i]); p.speed = p.speed + vel[i]; }
    const Box all = p.bounds;
    if (const Vec3 size = p.bounds.hi - p.bounds.lo; std::max({size.x, size.y, size.z}) > kWhole) dropScraps(p);
    p.speed = p.speed * (1.0 / p.nodes.size());
    for (int i : p.nodes) { Vec3 v = vel[i] - p.speed; p.spread = std::max(p.spread, dot(v, v)); }
    p.spread = std::sqrt(p.spread);
    grow(c.bounds, all.lo); grow(c.bounds, all.hi);
    if (yard) p.groundTop = all.hi.x > yard->left && all.lo.x < yard->left + yard->side * yard->cell && all.hi.y > yard->low && all.lo.y < yard->low + yard->rows * yard->cell
        ? yard->highest(all.lo.x - 0.5, all.lo.y - 0.5, all.hi.x + 0.5, all.hi.y + 0.5) : 0;
    if (terrain) p.groundTop = terrain->top(all.lo.x - 0.5, all.lo.y - 0.5, all.hi.x + 0.5, all.hi.y + 0.5);
  } });
  if (terrain) findTrees();
  sleepOrWake();
  for (Car& c : cars) if (!c.asleep) { findPosts(c); if (c.blasted) slowScraps(c); }
  findPieces();
  static thread_local std::vector<Pair> tires;  // those that were touching
  tires.clear();
  for (const Pair& c : pairs_) if (c.held > 0) tires.push_back(c);  // and the engine's
  pairs_.clear();
  findBlocks();
  static thread_local std::vector<Near> before;
  before.swap(near_);
  near_.clear(); nearTriangles_.clear();
  wanted_.clear(); fresh_.assign(parts.size(), 0); std::vector<int>& stale = stale_; stale.clear();  // whose triangles have to be brought up to date
  auto place = [](Vec3 v) { return f4{float(v.x), float(v.y), float(v.z), 0}; };
  for (const Part& p : parts) for (const Part& q : parts) {  // nodes of p against the surface of q
    if (p.car == q.car || q.surface.empty() || (cars[p.car].asleep && cars[q.car].asleep)) continue;
    double margin = reachBefore(p, q), far = margin + coverOf(q) + (p.isWheel ? p.wheelReach : coverOf(p));
    if (!isNear(p.bounds, q.bounds, far)) continue;
    if (const int k = int(&q - parts.data()); !fresh_[k]) { fresh_[k] = 1; stale.push_back(k); }
    wanted_.push_back({int(&p - parts.data()), int(&q - parts.data()), margin, far});
  }
  cores::each(int(stale.size()), [&](int k) { refreshSurface(parts[stale[k]]); });
  if (listed_.size() < wanted_.size()) listed_.resize(wanted_.size());
  cores::each(int(wanted_.size()), [&](int want) {
    const Part &p = parts[wanted_[want].p], &q = parts[wanted_[want].q]; const double margin = wanted_[want].margin, far = wanted_[want].far;
    std::vector<Near>& found = listed_[want].near; std::vector<int>& around_ = listed_[want].triangles; found.clear(); around_.clear();
    // Only surface that faces the other car counts. Metal folded back on itself would otherwise pull the cars into each other.
    auto middle = [&](const Part& o) { const Box& b = o.state == PartState::off || o.isHull ? o.bounds : parts[cars[o.car].body].bounds; return (b.lo + b.hi) * 0.5; };
    Vec3 from = middle(p), at0 = middle(q);
    // A tank is long and drives over things: seen from its nearest cross-section, what lies below it is below it.
    auto along = [&](const Car& c, Vec3 other) { const Vec3 x = pos[c.frameFront] - pos[c.frameBack], m = (pos[c.frameFront] + pos[c.frameBack]) * 0.5; const double l = length(x), far = c.tracked ? 2.6 : c.reach; return m + x * (std::clamp(dot(other - m, x) / l, -far, far) / l); };
    const bool coupled = !hitches.empty() && (cars[p.car].towedBy == q.car || cars[q.car].towedBy == p.car);
    if (cars[q.car].tracked || cars[q.car].reach > 0) at0 = along(cars[q.car], from); else if (cars[p.car].tracked || cars[p.car].reach > 0) from = along(cars[p.car], at0);
    Vec3 toward = unit(from - at0);
    static thread_local std::vector<int> facing;
    facing.clear();
    static thread_local std::vector<int> close;
    close.clear();
    Box around = kNowhere;
    for (int i : p.nodes) {
      if (coupled && apart_[i] == q.car) continue;
      Vec3 v = pos[i];
      if (v.x < q.bounds.lo.x - far || v.x > q.bounds.hi.x + far || v.y < q.bounds.lo.y - far || v.y > q.bounds.hi.y + far ||
          v.z < q.bounds.lo.z - far || v.z > q.bounds.hi.z + far) continue;
      close.push_back(i); grow(around, v);
    }
    const f4 widest = f4{1, 1, 1, 1} * float(std::max(q.solid() || q.fitted ? kCarDeepest : kSheetDeepest, coverOf(q) + (p.isWheel ? p.wheelReach : coverOf(p))) + margin);
    const f4 low = place(around.lo) - widest, high = place(around.hi) + widest;
    bool first = true;
    for (int i : close) {
      Vec3 v = pos[i];
      if (first) {
        for (int t : q.surface) if (dot(triangles[t].facing, toward) >= kFacing && __builtin_reduce_and((triangles[t].hi > low) & (triangles[t].lo < high))) facing.push_back(t);
      }
      first = false;
      // Inside the car the nearest surface can be up to the deepest contact away.
      double reach = std::max(q.solid() || q.fitted ? kCarDeepest : kSheetDeepest, nodes[i].cover + coverOf(q)) + margin;
      int from = int(around_.size());
      const f4 at = place(v), wide = f4{1, 1, 1, 1} * float(reach);
      for (int t : facing) {
        const Triangle& o = triangles[t];
        if (__builtin_reduce_and((at > o.lo - wide) & (at < o.hi + wide))) around_.push_back(t);
      }
      if (int(around_.size()) > from) found.push_back({i, int(&q - parts.data()), from, int(around_.size()) - from,
          0.004 + 1.3 * stepDt_ * (length(vel[i] - q.speed) + q.spread), 0, toward});
    }
  });
  // `unready_`: the step, counted from this search, before which a triangle need not be looked at again.
  for (size_t k = 0; k < wanted_.size(); k++) { const int from = int(nearTriangles_.size()); nearTriangles_.insert(nearTriangles_.end(), listed_[k].triangles.begin(), listed_[k].triangles.end()); for (Near n : listed_[k].near) { n.first += from; near_.push_back(n); } }
  unready_.assign(nearTriangles_.size(), 0);
  listTick_++;
  for (const Near& c : near_) pressed(c).seen = listTick_;
  for (const Near& c : before) if (Pressed& o = pressed(c); o.seen != listTick_) { e_.damping += o.energy; o = {}; }
  static thread_local std::vector<int> near;
  struct Four { f4 x, y, z; };
  static thread_local std::vector<Four> places;  // of `near`, four at a time
  // Within a car every pair of parts, on as many cores as there are; between two cars only wheels against wheels.
  auto search = [&](const Part& a, const Part& b, std::vector<Pair>& pairs, std::vector<Pair>& tires) {
    bool two = a.car != b.car;
    if (two && !(a.isWheel && b.isWheel)) return;  // see surfaceForces
    if (!two && (((a.isWheel || a.fitted) && a.state != PartState::off) || ((b.isWheel || b.fitted) && b.state != PartState::off))) return;
    double most = two && (a.isWheel || b.isWheel) ? 0.5 * (a.wheelReach + b.wheelReach) : kPartReach, far = most + std::min(kPairMargin, reachBefore(a, b));
    if (!isNear(a.bounds, b.bounds, far)) return;
    auto inside = [&](Vec3 v, const Box& o) {
      return v.x > o.lo.x - far && v.x < o.hi.x + far && v.y > o.lo.y - far && v.y < o.hi.y + far && v.z > o.lo.z - far && v.z < o.hi.z + far;
    };
    near.clear();
    for (int j : a.nodes) if (inside(pos[j], b.bounds)) near.push_back(j);
    if (near.empty()) return;
    places.assign((near.size() + 3) / 4, {f4{} + 1e9f, f4{} + 1e9f, f4{} + 1e9f});
    for (size_t k = 0; k < near.size(); k++) { Vec3 v = pos[near[k]]; Four& o = places[k / 4]; o.x[k % 4] = float(v.x); o.y[k % 4] = float(v.y); o.z[k % 4] = float(v.z); }
    for (int i : b.nodes) {
      Vec3 v = pos[i];
      if (!inside(v, a.bounds)) continue;
      const f4 x = f4{} + float(v.x), y = f4{} + float(v.y), z = f4{} + float(v.z);
      for (size_t k = 0; k < near.size(); k += 4) {
        const Four& o = places[k / 4];
        const f4 dx = o.x - x, dy = o.y - y, dz = o.z - z;
        const auto close = dx * dx + dy * dy + dz * dz < float(far * far);
        if (__builtin_reduce_or(close)) for (int n = 0; n < 4; n++) if (close[n]) {
          int j = near[k + n];
          double reach = two ? most : fitReach(i, j);
          if (reach > 0) pairs.push_back({i, j, reach, two, 0, a.isBlock || b.isBlock});
          if (two || pairs.back().firm) for (Pair& c : tires) if (c.a == i && c.b == j) { pairs.back().held = c.held; c.held = 0; }
        }
      }
    }
  };
  for (size_t q = 1; q < parts.size(); q++) if (parts[q].isWheel) for (size_t p = 0; p < q; p++) if (parts[p].isWheel && parts[p].car != parts[q].car && !(cars[parts[q].car].asleep && cars[parts[p].car].asleep)) search(parts[p], parts[q], pairs_, tires);
  own_.resize(cars.size()); accounts_.resize(cars.size());
  cores::each(int(cars.size()), [&](int k) {
    static thread_local std::vector<Pair> held; const Car& c = cars[k]; std::vector<Pair>& mine = own_[k]; held.clear(); for (const Pair& q : mine) if (q.held > 0) held.push_back(q); mine.clear(); if (c.asleep && held.empty()) return;
    if (!c.asleep) for (int q = c.body + 1; q < c.endPart; q++) for (int p = c.body; p < q; p++) search(parts[p], parts[q], mine, held);
    double lost = 0; for (const Pair& q : held) if (q.held > 0) lost += 0.5 * partStiffness(std::min(nodes[q.a].mass, nodes[q.b].mass)) * kBlockFirmness * q.held * q.held; accounts_[k].damping = lost;
  });
  for (size_t k = 0; k < cars.size(); k++) { e_.damping += accounts_[k].damping; accounts_[k].damping = 0; }
  for (const Pair& c : tires) if (c.held > 0) { double light = std::min(nodes[c.a].mass, nodes[c.b].mass), k = c.cars ? carStiffness(light) : partStiffness(light) * kBlockFirmness; e_.damping += 0.5 * k * c.held * c.held; }
}

// The first car is the player's and never sleeps.
// Others rest once they are quiet, also when they lean on each other: a car that rests is like a wall for those that do not. Whatever moves close to it wakes it, and it wakes the next one only by moving itself.
void World::sleepOrWake() {
  static thread_local std::vector<char> moves; moves.assign(cars.size(), 0);
  for (size_t k = 0; k < cars.size(); k++) if (Car& c = cars[k]; !c.asleep) {
    for (int q = c.body; q < c.endPart; q++) if (const Part& p = parts[q]; p.isWheel && p.state == PartState::off && !p.nodes.empty()) {  // a wheel that has come off would wobble on its edge for ever, like a top
      Vec3 v{}; double m = 0; for (int i : p.nodes) { v = v + vel[i] * nodes[i].mass; m += nodes[i].mass; } v = v * (1 / m); double most = dot(v, v), lost = 0;
      for (int i : p.nodes) most = std::max(most, dot(vel[i], vel[i])); if (most > 4) continue;
      for (int i : p.nodes) { const double was = dot(vel[i], vel[i]); vel[i] = v + (vel[i] - v) * 0.98; lost += 0.5 * nodes[i].mass * (was - dot(vel[i], vel[i])); } e_.damping += lost;
    }
    double kinetic = 0;
    for (int i = c.firstNode; i < c.endNode; i++) kinetic += 0.5 * nodes[i].mass * dot(vel[i], vel[i]);
    const bool idle = c.controls.gas == 0 && !(c.manned && (c.controls.brake > 0 || c.controls.steer != 0));
    if (idle && !c.manned && (k || each) && kinetic < kStillEnergy * c.heft * c.heft) for (Wheel& w : c.wheels) { const double was = w.spin; w.spin *= 0.98; e_.damping += 0.5 * w.inertia * (was * was - w.spin * w.spin); }  // one that hangs in the air or has come off would turn for ever
    for (const Wheel& w : c.wheels) kinetic += 0.5 * w.inertia * w.spin * w.spin;
    c.nearly = idle && kinetic < (c.broken > 20 ? 100 : 8) * kStillEnergy * c.heft * c.heft ? c.nearly + kPairSteps * stepDt_ : 0;  // in a heap one can tremble a little for ever, and what dangles from a torn one swings on and on
    moves[k] = !(kinetic < kStillEnergy * c.heft * c.heft && idle) && c.nearly < 3;
    c.stillFor = moves[k] ? 0 : c.stillFor + kPairSteps * stepDt_;
  }
  for (size_t k = each ? 0 : 1; k < cars.size(); k++) {  // the player's car stays awake
    Car& c = cars[k];
    if (!c.asleep && moves[k]) continue;
    bool calm = true; const Vec3 size = c.bounds.hi - c.bounds.lo; const bool strewn = std::max(size.x, size.y) > 2 * kWhole;  // its parts lie far apart
    auto close = [&](const Part& p) {
      if (!isNear(p.bounds, c.bounds, kWheelReach + 2 * kPairMargin)) return false;
      if (strewn) { for (int q = c.body; q < c.endPart; q++) if (isNear(p.bounds, parts[q].bounds, kWheelReach + 2 * kPairMargin)) return true; return false; }
      return true;
    };
    int mate = -1; for (const Hitch& h : hitches) if (h.held && (h.car[0] == int(k) || h.car[1] == int(k))) mate = h.car[h.car[0] == int(k)];  // a trailer rests together with the car in front, or not at all
    if (mate == 0 && !each) calm = false; if (mate >= 0 && !cars[mate].asleep && cars[mate].stillFor == 0) c.asleep = false;
    for (size_t o = 0; o < cars.size() && calm; o++) if (moves[o] && o != k && int(o) != mate && isNear(cars[o].bounds, c.bounds, kWheelReach + 2 * kPairMargin))
      for (int q = cars[o].body; q < cars[o].endPart && calm; q++) if (close(parts[q])) calm = false;
    if (calm && pieceNear(c.bounds, kWheelReach)) calm = false;
    if (calm && !movers.empty() && moverNear(c.bounds, 2)) calm = false;
    if (!calm || (c.fuels && (c.fills > 0 || c.drips > 0))) { c.asleep = false; c.stillFor = 0; continue; }  // fuel runs in or out only while it is awake
    if (c.asleep) continue;
    if (c.stillFor < (c.manned ? 5 : 1) * kStillTime || (mate >= 0 && !cars[mate].asleep && cars[mate].stillFor < kStillTime)) continue;
    c.asleep = true;
    for (int i = c.firstNode; i < c.endNode; i++) vel[i] = {};
    for (int q = c.body; q < c.endPart; q++) { parts[q].speed = {}; parts[q].spread = 0; }
    for (Wheel& w : c.wheels) w.spin = 0;
  }
}

void World::partForces(std::vector<Pair>& pairs, double dt) {
  for (Pair& c : pairs) {
    Vec3 d = pos[c.a] - pos[c.b];
    double r2 = dot(d, d);
    if ((r2 >= c.reach * c.reach && c.held <= 0) || r2 < 1e-10) continue;
    double light = std::min(nodes[c.a].mass, nodes[c.b].mass);
    double k = c.cars ? carStiffness(light) : partStiffness(light) * (c.firm ? kBlockFirmness : 1);
    double r = std::sqrt(r2), reach = c.reach;
    Vec3 n = d * (1 / r);
    if (c.cars) reach = std::min(reach, tireReach(c.a, n, reach / 2) + tireReach(c.b, n, reach / 2));  // two tires
    double depth = reach - r;
    if (depth <= 0 && c.held <= 0) continue;
    Vec3 v = vel[c.a] - vel[c.b];
    double vn = dot(v, n), normal = k * depth;
    if (c.cars || c.firm) {
      normal = press(c.held, depth, k, vn, dt);
      if (!c.cars) settle(c.held, k, dt);
      if (normal <= 0) continue;
    }
    else e_.contact += 0.5 * k * depth * depth - normal * vn * dt;
    double damp = vn < 0 ? -partDamping(light) * vn : 0;  // only while closing, so parts never stick
    if (c.firm && (looseBlock(c.a) || looseBlock(c.b))) damp = std::max(-kBlockOnMetal * light * vn, -normal);  // nor throw a loose engine back
    e_.damping -= damp * vn * dt;
    Vec3 t = v - n * vn;
    double speed = length(t);
    // One node can touch many at once, so each contact may use only a small share of what would stop it.
    double fr = std::min(kPartFriction * normal, kFrictionShare * std::min(1.0, light / 0.45) * light * speed / dt);
    e_.friction += fr * speed * dt;
    Vec3 f = n * (normal + damp) - t * (speed > 1e-9 ? fr / speed : 0);
    push(c.a, f); push(c.b, f * -1);
    if (c.cars) { feel(cars[carOf_[c.a]], f, pos[c.a]); feel(cars[carOf_[c.b]], f * -1, pos[c.a]); }
  }
}

namespace {
struct Frame { Vec3 mid, x, y, z; };
}
// The block's eight nodes come in the order back/front, right/left, low/high.
static Frame blockFrame(const std::vector<int>& n, const std::vector<Vec3>& pos) {
  Vec3 mid{}, x{}, y{};
  for (int k = 0; k < 8; k++) { Vec3 p = pos[n[k]]; mid = mid + p * 0.125; x = x + p * (k & 4 ? 1 : -1); y = y + p * (k & 2 ? 1 : -1); }
  x = unit(x);
  Vec3 z = unit(cross(x, y));
  return {mid, x, cross(z, x), z};
}

// Half the width and height of what pushes the metal around it. A truck's engine is taken as it is, with its bigger surroundings.
std::pair<double, double> World::blockSize(size_t part) const {
  if (cars[parts[part].car].heft == 1) return {kBlockWide, std::max(kBlockTall, blockHalf_[part].z + 0.18)};
  return {blockHalf_[part].y + 0.1, blockHalf_[part].z + 0.1};
}

void World::findBlocks() {
  for (size_t q = 0; q < parts.size(); q++) {
    const Part& b = parts[q];
    if (!b.isBlock || b.nodes.size() != 8 || cars[b.car].asleep) continue;
    const Frame f = blockFrame(b.nodes, pos);
    if (blockHalf_[q].x == 0) for (int n : b.nodes) { Vec3 d = pos[n] - f.mid; blockHalf_[q] = blockHalf_[q] + Vec3{std::fabs(dot(d, f.x)), std::fabs(dot(d, f.y)), std::fabs(dot(d, f.z))} * 0.125; }
    const auto [wide, tall] = blockSize(q);
    auto& near = nearBlock_[q];
    near.clear();
    const Part& body = parts[cars[b.car].body];
    const double far = 0.05 + 1.3 * kPairSteps * stepDt_ * (length(b.speed - body.speed) + b.spread + body.spread);
    for (int i : body.nodes) {
      Vec3 d = pos[i] - f.mid;
      if (behind_[i].side || (std::fabs(dot(d, f.x)) < blockHalf_[q].x + far && std::fabs(dot(d, f.y)) < wide + far && std::fabs(dot(d, f.z)) < tall + far)) near.push_back(i);
    }
  }
}

// Lets the pressure of a contact fade, as crushed metal does, instead of throwing both sides apart again.
void World::settle(double& held, double k, double dt) {
  const double over = held - kRestForce / k;
  if (over <= 0) return;
  const double less = held - over * std::min(1.0, kSettleRate * dt);
  e_.damping += 0.5 * k * (held * held - less * less);
  held = less;
}

// The engine only has nodes at its corners, so sheet metal would slip between them. Its front and back push whatever lies before them.
void World::blockForces(double dt) {
  for (size_t q = 0; q < parts.size(); q++) {
    const Part& b = parts[q];
    if (nearBlock_[q].empty() || cars[b.car].asleep) continue;
    const Frame f = blockFrame(b.nodes, pos);
    const Vec3 half = blockHalf_[q];
    const auto [wide, tall] = blockSize(q);
    for (int i : nearBlock_[q]) {
      Behind& c = behind_[i];
      const Vec3 d = pos[i] - f.mid;
      const double x = dot(d, f.x);
      if (!c.side && std::fabs(x) >= half.x) continue;  // most of them
      const double y = dot(d, f.y), z = dot(d, f.z);
      const bool beside = std::fabs(y) > wide || std::fabs(z) > tall;
      double depth = c.side == 1 || c.side == -1 ? half.x - c.side * x : half.x - std::fabs(x);
      if (beside || (depth <= 0 && c.held <= 0)) {
        if (c.held > 0) e_.damping += 0.5 * c.k * c.held * c.held;
        c = {};
        continue;
      }
      if (!c.side) {
        c.side = depth > kBlockSlip ? 2 : x > 0 ? 1 : -1;
        c.k = partStiffness(nodes[i].mass) * kBlockFirmness;
      }
      if (c.side == 2) continue;
      double part[8];  // how much of the push each corner takes
      const double u = std::clamp(0.5 + 0.5 * x / half.x, 0.0, 1.0), v = std::clamp(0.5 + 0.5 * y / half.y, 0.0, 1.0), w = std::clamp(0.5 + 0.5 * z / half.z, 0.0, 1.0);
      Vec3 speed = vel[i];
      for (int k = 0; k < 8; k++) { part[k] = (k & 4 ? u : 1 - u) * (k & 2 ? v : 1 - v) * (k & 1 ? w : 1 - w); speed = speed - vel[b.nodes[k]] * part[k]; }
      const Vec3 n = f.x * c.side;
      const double vn = dot(speed, n), normal = press(c.held, depth, c.k, vn, dt), damp = b.state == PartState::off ? std::max(-kBlockOnMetal * nodes[i].mass * vn, -normal) : vn < 0 && depth > 0 ? -partDamping(nodes[i].mass) * vn : 0;
      if (depth < kBlockDeepest) settle(c.held, c.k, dt);
      e_.damping -= damp * vn * dt;
      const Vec3 push1 = n * (normal + damp);
      push(i, push1);
      for (int k = 0; k < 8; k++) push(b.nodes[k], push1 * -part[k]);
    }
  }
}

World::Pressed& World::pressed(const Near& c) {  // most pairs of cars never meet, so there is room only for those that did
  const Car &a = cars[carOf_[c.node]], &b = cars[parts[c.part].car];
  auto& all = pressed_[carOf_[c.node] * cars.size() + parts[c.part].car];
  const int count = b.endPart - b.body;
  if (all.empty()) all.assign(size_t(a.endNode - a.firstNode) * count, {});
  return all[size_t(c.node - a.firstNode) * count + c.part - b.body];
}

// Pushes a node of one car out through the nearest point of the other car's surface.
// Each contact is worked out by itself, on as many cores as there are: that only looks at the cars. What comes of it is then applied in turn.
void World::surfaceForces(double dt) {
  constexpr int kBunch = 24; const int many = int(near_.size()); met_.resize(near_.size());
  cores::each((many + kBunch - 1) / kBunch, [&](int bunch) { for (int i = bunch * kBunch, end = std::min(many, i + kBunch); i < end; i++) { Touch& o = met_[i]; o.on = nullptr; o.damping = o.contact = o.friction = 0; meetSurface(near_[i], o, dt); } });
  for (int i = 0; i < many; i++) {
    const Near& c = near_[i]; const Touch& o = met_[i]; e_.damping += o.damping; if (!o.on) continue;
    e_.contact += o.contact; e_.friction += o.friction; const int id[3] = {o.on->a, o.on->b, o.on->c}; const double normal = o.normal, *w = o.w; const Vec3 f = o.f;
    const int tracked = o.tracked;
    if (dot(o.belt, o.belt) > 0) { const Vec3 g = tracked == c.node ? f : f * -1; dragBelt(tracked, o.belt, g); }
    if (tracked >= 0) { // what a tank presses on
      if (tracked != c.node) { if (normal > kBuckles * heftOf(c.node) && !nodes[c.node].buckled) buckle(c.node); }
      else for (int i = 0; i < 3; i++) if (normal * w[i] > kBuckles * heftOf(id[i]) && !nodes[id[i]].buckled) buckle(id[i]);
    }
    push(c.node, f);
    for (int i = 0; i < 3; i++) push(id[i], f * -w[i]);
    feel(cars[carOf_[c.node]], f, pos[c.node]); feel(cars[carOf_[id[0]]], f * -1, pos[c.node]);
  }
}
void World::meetSurface(Near& c, Touch& o, double dt) {
  {
    if (c.wait > 0) { c.wait--; return; }  // too far away to have arrived yet
    Vec3 p = pos[c.node], n{};
    double best = 1e9; Closest at{}; const Triangle* on = nullptr;
    bool behind = false;
    Pressed& was = pressed(c);
    double close = 1e9; const unsigned now = (partTick_ - 1) % kPairSteps;
    // Last step's nearest triangle goes first: then most others are clearly farther away and need no exact look.
    int start = 0;
    while (start < c.count && nearTriangles_[c.first + start] != was.last) start++;
    for (int i = -1; i < c.count; i++) {
      if (i < 0 ? start == c.count : i == start) continue;
      const int which = c.first + (i < 0 ? start : i); if (i >= 0 && start < c.count && now < unready_[which]) continue;
      const Triangle& t = triangles[nearTriangles_[which]];
      Vec3 a = pos[t.a], b = pos[t.b], d = pos[t.c], off = p - (a + b + d) * (1 / 3.0);
      double far = close + t.size;
      if (const double apart = dot(off, off); apart > far * far) { unready_[which] = static_cast<unsigned char>(now + std::min(double(kPairSteps), 1 + (std::sqrt(apart) - far) / (2 * c.step))); continue; }  // both can have come closer by one step's way: until then it cannot be the nearest
      Closest q = closest(p, a, b, d);
      Vec3 away = p - (a * q.u + b * q.v + d * q.w);
      double r2 = dot(away, away);
      if (r2 > best + 1e-9) { unready_[which] = static_cast<unsigned char>(now + std::min(double(kPairSteps), 1 + std::max(0.0, std::sqrt(r2) - close - 1e-6) / (2 * c.step))); continue; }
      // On a shared edge or corner the triangles can disagree; it is outside if any of them says so.
      bool back = dot(away, cross(b - a, d - a)) < 0;
      behind = r2 < best - 1e-9 ? back : behind && back;
      if (r2 < best) { best = r2; close = std::sqrt(r2); at = q; on = &t; n = away; }
    }
    was.last = on ? int(on - triangles.data()) : -1;
    auto letGo = [&] { o.damping += was.energy; was.depth = was.energy = was.damp = was.rub = 0; };
    if (!on || best < 1e-14) { letGo(); return; }
    double r = std::sqrt(best);
    bool sheet = !parts[partOf_[on->a]].solid() && !parts[partOf_[on->a]].fitted;
    if (behind && sheet && !at.inside) { letGo(); return; }  // beside a door or lid, not under it
    if (double deepest = sheet ? kSheetDeepest : kCarDeepest; behind && r > deepest) { letGo(); c.wait = int((r - deepest) / c.step); return; }
    n = n * ((behind ? -1 : 1) / r);
    if (dot(n, c.toward) < 0) { letGo(); return; }  // past an edge: pushing the cars together would hook them into each other
    double depth = tireReach(c.node, n, nodes[c.node].cover) + at.u * nodes[on->a].cover + at.v * nodes[on->b].cover + at.w * nodes[on->c].cover - (behind ? -r : r);  // blended, so it never jumps from one triangle to the next
    if (depth <= 0 && was.depth <= 0) { c.wait = int(-depth / c.step); return; }
    double w[3] = {at.u, at.v, at.w}; int id[3] = {on->a, on->b, on->c};
    double heavy = 0; Vec3 v = vel[c.node];
    for (int i = 0; i < 3; i++) { heavy += w[i] * nodes[id[i]].mass; v = v - vel[id[i]] * w[i]; }
    const int tracked = cars[carOf_[c.node]].tracked ? c.node : cars[carOf_[on->a]].tracked ? on->a : -1;
    Vec3 belt{};
    if (tracked >= 0) { belt = beltAt(tracked, tracked == c.node ? n * -1 : n); v = tracked == c.node ? v + belt : v - belt; }
    double light = std::min(nodes[c.node].mass, heavy), vn = dot(v, n);
    if (was.depth <= 0) was.k = carStiffness(light);  // stays the same while they touch
    // Folding metal can bring a different piece of surface closest from one step to the next. The contact may only tighten as
    // fast as the two are really closing in, or that jump would create energy. What it suddenly lets go of is lost.
    double k = was.k, expected = std::max(0.0, was.depth - vn * dt);
    depth = std::clamp(depth, 0.0, expected);
    o.damping += 0.5 * k * (expected * expected - depth * depth);
    double normal = k * depth, energy = 0.5 * k * depth * depth;
    was.depth = depth; was.energy = energy;
    if (depth <= 0) { was.damp = was.rub = 0; return; }
    o.contact += energy - normal * vn * dt;
    double damp = vn < 0 ? -partDamping(light) * vn : 0;
    o.damping -= 0.5 * (damp + was.damp) * vn * dt;  // as with beams: half of the work is done at the speed after the step
    Vec3 t = v - n * vn;
    double speed = length(t), fr = std::min((tracked >= 0 && sideOf(tracked) >= 0 ? kTrackFriction : kPartFriction) * normal, 0.06 * light * speed / dt);
    o.friction += 0.5 * (fr + was.rub) * speed * dt;
    was.damp = damp; was.rub = fr;
    Vec3 f = n * (normal + damp) - t * (speed > 1e-9 ? fr / speed : 0);
    o.on = on; o.f = f; o.belt = belt; o.tracked = tracked; o.normal = normal; for (int i = 0; i < 3; i++) o.w[i] = w[i];
  }
}

// Speed and spin of a group of nodes taken as one solid piece.
struct Motion {
  double mass = 0;
  Vec3 middle, speed, spin;
  Vec3 inertia[3];  // rows of the inverse inertia tensor
  Vec3 at(Vec3 p) const { return speed + cross(spin, p - middle); }
  Vec3 turn(Vec3 l) const { return {dot(inertia[0], l), dot(inertia[1], l), dot(inertia[2], l)}; }
};
static Motion motionOf(const std::vector<int>& list, const std::vector<Node>& nodes, const std::vector<Vec3>& pos, const std::vector<Vec3>& vel) {
  Motion o;
  for (int i : list) { double m = nodes[i].mass; o.mass += m; o.middle = o.middle + pos[i] * m; o.speed = o.speed + vel[i] * m; }
  o.middle = o.middle * (1 / o.mass); o.speed = o.speed * (1 / o.mass);
  double xx = 1e-6, yy = 1e-6, zz = 1e-6, xy = 0, xz = 0, yz = 0;
  Vec3 l;
  for (int i : list) {
    double m = nodes[i].mass;
    Vec3 r = pos[i] - o.middle;
    l = l + cross(r, vel[i] - o.speed) * m;
    xx += m * (r.y * r.y + r.z * r.z); yy += m * (r.x * r.x + r.z * r.z); zz += m * (r.x * r.x + r.y * r.y);
    xy -= m * r.x * r.y; xz -= m * r.x * r.z; yz -= m * r.y * r.z;
  }
  Vec3 a{xx, xy, xz}, b{xy, yy, yz}, c{xz, yz, zz};
  double inv = 1 / dot(a, cross(b, c));
  o.inertia[0] = cross(b, c) * inv; o.inertia[1] = cross(c, a) * inv; o.inertia[2] = cross(a, b) * inv;  // symmetric
  o.spin = o.turn(l);
  return o;
}

// Sheet metal does not ring on after a hit. Beam dampers hardly slow the lazy, large wobbles that catch the eye, so panels
// also lose speed relative to their own overall motion, and to the body they hang on. The body takes the opposite push.
void World::settleParts(double dt) {
  accounts_.resize(cars.size());
  cores::each(int(cars.size()), [&](int number) {
    const Car& c = cars[number]; accounts_[number].damping = 0; if (c.asleep) return;
    Motion body = motionOf(parts[c.body].nodes, nodes, pos, vel);
    Vec3 push, twist;
    double lost = 0;
    for (int k = c.body; k < c.endPart; k++) {
      const Part& p = parts[k]; if (p.solid() || p.isWheel || p.fitted) continue;
      Motion own = motionOf(p.nodes, nodes, pos, vel);
      double hang = p.state == PartState::fixed ? kPanelSettle : p.state == PartState::loose ? kHingeSettle : 0;
      for (int i : p.nodes) {
        double m = nodes[i].mass;
        Vec3 whole = own.at(pos[i]), v = vel[i], away = (whole - body.at(pos[i])) * (hang * dt);
        vel[i] = v - (v - whole) * (kPanelSettle * dt) - away;
        lost += 0.5 * m * (dot(v, v) - dot(vel[i], vel[i]));
        push = push + away * m;
        twist = twist + cross(pos[i] - body.middle, away) * m;
      }
    }
    Vec3 speed = push * (1 / body.mass), spin = body.turn(twist);
    for (int i : parts[c.body].nodes) {
      Vec3 v = vel[i];
      vel[i] = v + speed + cross(spin, pos[i] - body.middle);
      lost += 0.5 * nodes[i].mass * (dot(v, v) - dot(vel[i], vel[i]));
    }
    accounts_[number].damping = lost;
  });
  for (Energy& a : accounts_) { e_.damping += a.damping; a.damping = 0; }
}

// Sheet metal and tubes that are dented by a heavy load on one spot carry much less from then on: they fold. A beam between two
// points knows no such thing and would hold up a tank. So those that end at a point the tank presses on give way sooner.
void World::buckle(int node) {
  nodes[node].buckled = true;
  const Car& c = cars[carOf_[node]];
  if (c.tracked) return;
  for (int i = c.firstBeam; i < c.endBeam; i++) if ((beams[i].a == node || beams[i].b == node) && lane_[i] >= 0 && !parts[partOf_[beams[i].a]].isBlock) quads_[lane_[i] / 4].yield[lane_[i] % 4] *= float(kBuckled);
}

// Weight that comes on board moves as the car does, and brings its energy along.
void World::weigh(int car, const float* kg) {
  Car& c = cars[car]; c.mass = 0;
  for (int i = c.firstNode; i < c.endNode; i++) {
    const double m = std::max(1e-3, double(kg[i - c.firstNode])), more = m - nodes[i].mass;
    e_.work += more * (0.5 * dot(vel[i], vel[i]) + kGravity * (pos[i].z - pos0[i].z));
    nodes[i].mass = m; c.mass += m;
  }
  for (int i = c.firstQuad; i < c.endQuad; i++) for (int k = 0; k < 4; k++) if (Quad& q = quads_[i]; q.beam[k] >= 0 && q.squash[k] > 0) q.squash[k] = float(densifyStiffness(nodes[q.a[k]].mass, nodes[q.b[k]].mass));
  c.asleep = false; c.stillFor = 0;
}

// Sorts the beams into quads. Those with extra behaviour stay on their own.
void World::packBeams() {
  quads_.clear();
  lane_.assign(beams.size(), -1);
  light_.assign(nodes.size(), {});
  for (Car& c : cars) {
    std::vector<bool> rod(beams.size()), motor(beams.size());
    for (const Motor& m : c.motors) for (const MotorBeam& q : m.beams) motor[q.beam] = true;
    for (const Wheel& w : c.wheels) { if (w.steerRod >= 0) rod[w.steerRod] = true; if (w.tailRod >= 0) rod[w.tailRod] = true; }
    c.special.clear();
    c.firstQuad = int(quads_.size());
    int n = 0;
    for (int i = c.firstBeam; i < c.endBeam; i++) {
      const Beam& b = beams[i];
      if (motor[i]) continue;  // see motorForces
      if (b.travel > 0 || rod[i]) { c.special.push_back(i); continue; }
      if (n % 4 == 0) {  // unused places: a beam from the first node to itself, without strength
        Quad q{};
        for (int k = 0; k < 4; k++) { q.a[k] = q.b[k] = c.firstNode; q.beam[k] = -1; q.longest[k] = q.wear[k] = 1e9f; }
        quads_.push_back(q);
      }
      Quad& q = quads_.back();
      int k = n++ % 4;
      lane_[i] = int(quads_.size() - 1) * 4 + k;
      q.a[k] = b.a; q.b[k] = b.b; q.beam[k] = i;
      q.stiffness[k] = float(b.stiffness); q.softness[k] = float(1 / b.stiffness); q.damping[k] = float(b.damping); q.yield[k] = float(b.yieldForce);
      q.rest[k] = float(b.restLength); q.strain[k] = float(b.strain); q.perLength[k] = float(1 / b.originalLength);
      q.longest[k] = float(b.originalLength * (1 + b.maxStretch)); q.wear[k] = float(b.wear);
      const Part &p1 = parts[partOf_[b.a]], &p2 = parts[partOf_[b.b]]; q.bears[k] = !c.tracked && (p1.isBody || p1.isWheel || p1.isBlock || p1.isHull) && (p2.isBody || p2.isWheel || p2.isBlock || p2.isHull);
      q.crushed[k] = float(kDensifyAt * b.originalLength); q.squash[k] = float(densifyStiffness(nodes[b.a].mass, nodes[b.b].mass));
    }
    c.endQuad = int(quads_.size());
  }
}

// The same as specialForces, for the thousands of beams without extras.
void World::beamForces(const Car& c, double dt) {
  const Vec3 from = pos[c.firstNode];
  for (int i = c.firstNode; i < c.endNode; i++) {
    const Vec3 p = pos[i] - from, v = vel[i];
    light_[i] = {{float(p.x), float(p.y), float(p.z), 0}, {float(v.x), float(v.y), float(v.z), 0}, {}};
  }
  const f4 one{1, 1, 1, 1}, none{};
  f4 plastic{}, damped{};
  const float more = float(c.firm - 1);
  auto turn = [](f4 (&m)[4]) {  // rows to columns
    f4 a = __builtin_shufflevector(m[0], m[1], 0, 4, 1, 5), b = __builtin_shufflevector(m[2], m[3], 0, 4, 1, 5);
    f4 c = __builtin_shufflevector(m[0], m[1], 2, 6, 3, 7), d = __builtin_shufflevector(m[2], m[3], 2, 6, 3, 7);
    m[0] = __builtin_shufflevector(a, b, 0, 1, 4, 5); m[1] = __builtin_shufflevector(a, b, 2, 3, 6, 7);
    m[2] = __builtin_shufflevector(c, d, 0, 1, 4, 5); m[3] = __builtin_shufflevector(c, d, 2, 3, 6, 7);
  };
  for (int i = c.firstQuad; i < c.endQuad; i++) {
    Quad& q = quads_[i];
    f4 d[4], v[4], way[4];
    for (int k = 0; k < 4; k++) {
      const Light &a = light_[q.a[k]], &b = light_[q.b[k]];
      d[k] = way[k] = b.at - a.at; v[k] = b.speed - a.speed;
    }
    turn(d); turn(v);
    const f4 len = __builtin_elementwise_sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2] + 1e-12f), inv = one / len;
    f4 f = q.stiffness * (len - q.rest);
    const f4 rate = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) * inv;
    auto gone = len > q.longest;
    if (__builtin_reduce_or(__builtin_elementwise_abs(f) > q.yield * float(kSlowYield * 0.9999))) {  // most never come near: below this none can bend for good
      const f4 pace = __builtin_elementwise_abs(rate) * q.perLength;
      const f4 most = q.yield * (one + more * q.bears) * (one + float(kHardening) * least(q.strain, one)) * (kSlowYield + kFastYield * pace / (pace + kHalfRate));
      const f4 held = most4(least(f, most), -most);
      const f4 slip = (f - held) * q.softness, bent = __builtin_elementwise_abs(slip);  // permanent: the rest length follows
      q.rest += slip; q.strain += bent * q.perLength;
      plastic += most * bent;
      f = held;
      gone |= q.strain > q.wear;
    }
    if (__builtin_reduce_or(len < q.crushed)) f += q.squash * least(len - q.crushed, none);
    const f4 drag = q.damping * rate;
    // A drag acts from the speed before the step to the speed after it, so its work is half this step's and half the last one's.
    f4 g = (f + drag) * inv, lost = 0.5f * (drag + q.drag) * rate;
    q.drag = drag;
    if (__builtin_reduce_or(gone)) for (int k = 0; k < 4; k++) {
      if (!(len[k] > q.longest[k] + (more > 0 ? more * q.bears[k] * (q.longest[k] - 1 / q.perLength[k]) : 0) || q.strain[k] > q.wear[k])) continue;
      Beam& b = beams[q.beam[k]];
      breakBeam(b);
      if (b.joint >= 0) for (Beam& o : beams) if (o.alive && o.joint == b.joint) breakBeam(o);
      g[k] = lost[k] = q.drag[k] = 0;
    }
    damped += lost;
    const f4 push[4] = {way[0] * __builtin_shufflevector(g, g, 0, 0, 0, 0), way[1] * __builtin_shufflevector(g, g, 1, 1, 1, 1), way[2] * __builtin_shufflevector(g, g, 2, 2, 2, 2), way[3] * __builtin_shufflevector(g, g, 3, 3, 3, 3)};
    for (int k = 0; k < 4; k++) { light_[q.a[k]].force += push[k]; light_[q.b[k]].force -= push[k]; }
  }
  e_.plastic += double(plastic[0]) + plastic[1] + plastic[2] + plastic[3];
  e_.damping += (double(damped[0]) + damped[1] + damped[2] + damped[3]) * dt;
}

void World::specialForces(const Car& c, double dt) {
  for (int i : c.special) {
    Beam& b = beams[i];
    if (!b.alive) continue;
    Vec3 d = pos[b.b] - pos[b.a];
    double len = std::sqrt(dot(d, d)), inv = 1 / len;
    double f = b.stiffness * (len - b.restLength - b.actuation);
    double fy = b.yieldForce * (1 + kHardening * std::min(b.strain, 1.0)) * c.firm;
    if (std::fabs(f) > fy) {  // permanent deformation: move the rest length until force == yield
      double sign = f > 0 ? 1 : -1, slip = (std::fabs(f) - fy) / b.stiffness;
      b.restLength += sign * slip;
      b.strain += slip / b.originalLength;
      f = sign * fy;
      e_.plastic += fy * slip;
    }
    // Steering lengthens the rod on purpose; only stretch beyond that is damage.
    if (len - b.actuation > b.originalLength * (1 + b.maxStretch * c.firm) || b.strain > b.wear) {
      breakBeam(b);
      if (b.joint >= 0) for (Beam& o : beams) if (o.alive && o.joint == b.joint) breakBeam(o);
      continue;
    }
    double crushed = kDensifyAt * b.originalLength;
    if (len < crushed) f += densifyStiffness(nodes[b.a].mass, nodes[b.b].mass) * (len - crushed);
    if (b.travel > 0) {
      double x = len - b.originalLength;
      if (std::fabs(x) > b.travel) {
        if (b.stop > 0) f += kBumpStop * b.stop * (x - std::copysign(b.travel, x)) + b.stopDamping * dot(vel[b.b] - vel[b.a], d) * inv;
        else f += kBumpStop * heftOf(b.a) * (x - std::copysign(b.travel, x));
      }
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

void World::tossEngine(int car, Vec3 by, Vec3 v) {
  for (Part& p : parts) if (p.car == car && p.isBlock) {
    for (int l : p.links) if (beams[l].alive) breakBeam(beams[l]);
    for (int i : p.nodes) { pos[i] = pos[i] + by; vel[i] = v; }
  }
  updateParts();
}

// A contact that swallows the blow instead of giving it back. It never pulls.
void World::deadContact(int i, Vec3 n, double depth, double k, double dt) {
  const double vn = dot(vel[i], n), damp = std::max(-kBlockThud * nodes[i].mass * vn, -k * depth), normal = k * depth + damp;
  contactAt(i, n, depth, k, 0, dt);
  force[i] = force[i] + n * damp;
  e_.damping -= damp * vn * dt;
  const Vec3 t = vel[i] - n * vn;
  const double speed = length(t), fr = std::min(kBlockDrag * normal, 0.5 * nodes[i].mass * speed / dt);
  if (speed > 1e-9) force[i] = force[i] - t * (fr / speed);
  e_.friction += fr * speed * dt;
}

void World::groundForces(Car& c, double dt) {
  for (int i = c.firstNode; i < c.endNode; i++) {
    force[i].z -= nodes[i].mass * kGravity;
    if (terrain || (yard && parts[partOf_[i]].groundTop > 0 && yard->covers(pos[i].x, pos[i].y, 0))) {
      const Terrain& t = terrain ? terrain->here(pos[i].x, pos[i].y) : *yard;
      if (pos[i].z < t.water) {  // the water carries part of the weight and slows everything down
        double lift = kFloat * nodes[i].mass * kGravity, k = kWaterDrag * nodes[i].mass;
        force[i] = force[i] - vel[i] * k; force[i].z += lift;
        e_.drag += k * dot(vel[i], vel[i]) * dt; e_.work += lift * vel[i].z * dt;
      }
      if (pos[i].z - nodes[i].radius > parts[partOf_[i]].groundTop + (soft ? 0.12 : 0.02)) continue;
      Terrain::Spot s = t.at(pos[i].x, pos[i].y, pos[i].z);
      if (soft) s.height -= soft->press(pos[i].x, pos[i].y);
      double depth = nodes[i].radius - (pos[i].z - s.height) * s.up.z;
      if (depth <= 0) continue;
      if (!ice && looseBlock(i)) { deadContact(i, s.up, depth, groundStiffness(nodes[i].mass, c.heft), dt); continue; }
      const Vec3 was = force[i];
      contactAt(i, s.up, depth, groundStiffness(nodes[i].mass, c.heft), ice ? 0 : kGroundFriction, dt);
      double damping = groundDamping(nodes[i].mass), rate = dot(vel[i], s.up);
      force[i] = force[i] - s.up * (damping * rate);
      e_.damping += damping * rate * rate * dt;
      feel(c, force[i] - was, pos[i], true);
      continue;
    }
    double depth = nodes[i].radius - pos[i].z;
    if (depth <= 0) continue;
    if (!ice && looseBlock(i)) { deadContact(i, {0, 0, 1}, depth, groundStiffness(nodes[i].mass, c.heft), dt); continue; }
    Vec3 was = force[i];
    contactAt(i, {0, 0, 1}, depth, groundStiffness(nodes[i].mass, c.heft), ice ? 0 : kGroundFriction, dt);
    double damping = groundDamping(nodes[i].mass);
    force[i].z -= damping * vel[i].z;
    e_.damping += damping * vel[i].z * vel[i].z * dt;
    feel(c, force[i] - was, pos[i], !c.tumbles);
  }
}

void World::solidForces(Car& c, double dt) {
  for (int near : c.nearSolids) for (int i = c.firstNode; i < c.endNode; i++) {
    const Solid& o = solids[near];
    if (o.mover >= 0) { meetMover(i, near, dt); continue; }
    // Push out through the nearest face, so entering from the side adds no energy.
    double best = -1e9; const Face* face = nullptr;
    for (const Face& f : o.faces) {
      double dist = dot(f.n, pos[i]) - f.d - (o.isRamp ? nodes[i].radius : tireReach(i, f.n, nodes[i].shell));
      if (dist > best) { best = dist; face = &f; }
      if (best >= 0) break;
    }
    double* held = nodes[i].axle >= 0 && !o.isRamp ? &tireHeld_[size_t(&o - solids.data()) * axles_ + axleSlot_[i]] : nullptr;
    if (best >= 0 && !(held && *held > 0)) continue;
    Vec3 was = force[i];
    if (held) {  // a tire's reach changes as it turns, which must not add energy
      const double m = nodes[i].mass, vn = dot(vel[i], face->n), normal = press(*held, -best, solidStiffness(i), vn, dt);
      if (normal <= 0) continue;
      const Vec3 slip = vel[i] - face->n * vn;
      const double speed = length(slip), fr = std::min(kObstacleFriction * normal, 0.5 * m * speed / dt);
      e_.friction += fr * speed * dt;
      force[i] = force[i] + face->n * normal - slip * (speed > 1e-9 ? fr / speed : 0);
      feel(c, force[i] - was, pos[i]);
      continue;
    }
    if (!ice && looseBlock(i)) { deadContact(i, face->n, -best, solidStiffness(i), dt); continue; }
    // Light panel nodes get a softer push: a stiffer one would swing faster than the time step can follow.
    contactAt(i, face->n, -best, solidStiffness(i), kObstacleFriction, dt);
    if (!o.isRamp || (each && std::fabs(face->n.z) < 0.1)) feel(c, force[i] - was, pos[i]);
  }
}

// The same against something that drives by itself: as seen from there. What it does to the car is work.
void World::meetMover(int i, int near, double dt) {
  const Solid& o = solids[near]; const Vec3 v = movers[o.mover].v; double best = -1e9; const Face* face = nullptr;
  for (const Face& f : o.faces) { const double dist = dot(f.n, pos[i]) - f.d - tireReach(i, f.n, nodes[i].shell); if (dist > best) { best = dist; face = &f; } if (best >= 0) return; }
  const Vec3 was = force[i]; vel[i] = vel[i] - v; const double k = solidStiffness(i), vn = dot(vel[i], face->n);
  contactAt(i, face->n, -best, k, kObstacleFriction, dt);
  const double damp = vn < 0 ? -std::min(0.12 * nodes[i].mass / dt, 0.4 * std::sqrt(k * nodes[i].mass)) * vn : 0; force[i] = force[i] + face->n * damp; e_.damping -= damp * vn * dt;  // it swallows part of the blow
  vel[i] = vel[i] + v; const Vec3 f = force[i] - was; e_.work += dot(f, v) * dt; feel(cars[carOf_[i]], f, pos[i]);
}

double World::solidStiffness(int i) const { return std::min(kSolidStiffness * heftOf(i), kSolidPerKg * nodes[i].mass); }
double World::poleStiffness(const Beam& b) const { return std::min(kPoleStiffness * heftOf(b.a), kPolePerKg * (nodes[b.a].mass + nodes[b.b].mass)); }

// A beam keeps being pushed back to the side it came from, however deep the pole gets. Judging the side afresh each step would
// push it out behind the pole once its middle has passed the pole's.
World::PoleHit World::poleHit(const Pole& o, const Beam& b, Side& side) const {
  Vec3 A = pos[b.a], B = pos[b.b];
  bool touching = side.x != 0 || side.y != 0;
  double reach = o.radius + std::max(nodes[b.a].shell, nodes[b.b].shell) + (touching ? kPoleDeepest : 0);
  if (std::max(A.x, B.x) < o.x - reach || std::min(A.x, B.x) > o.x + reach ||
      std::max(A.y, B.y) < o.y - reach || std::min(A.y, B.y) > o.y + reach) { side = {}; return {}; }
  double ex = B.x - A.x, ey = B.y - A.y, l2 = ex * ex + ey * ey;
  double u = l2 > 1e-9 ? std::clamp(((o.x - A.x) * ex + (o.y - A.y) * ey) / l2, 0.0, 1.0) : 0.5;
  double dx = A.x + u * ex - o.x, dy = A.y + u * ey - o.y, r = std::sqrt(dx * dx + dy * dy);
  const Vec3 way = touching ? Vec3{side.x, side.y, 0} : Vec3{dx / std::max(r, 1e-6), dy / std::max(r, 1e-6), 0};
  double size = o.radius + (1 - u) * tireReach(b.a, way, nodes[b.a].shell) + u * tireReach(b.b, way, nodes[b.b].shell);
  if (A.z + u * (B.z - A.z) > o.height || A.z + u * (B.z - A.z) < o.bottom || (!touching && (r >= size || r < 1e-6))) { side = {}; return {}; }
  double ahead = dx * side.x + dy * side.y;
  if (!touching || (ahead > 0.5 * size && r > 1e-6)) { side = {float(dx / r), float(dy / r)}; ahead = r; }  // slides around freely while shallow
  double depth = size - ahead;
  if (depth <= 0 || depth > kPoleDeepest || std::fabs(dx * side.y - dy * side.x) > size) { side = {}; return {}; }
  return {depth, side.x, side.y, u};
}

// Lists the beams that could touch a pole before the next search, with a reserve for being pushed much faster.
void World::findPosts(Car& c) {
  // Walls and poles of a whole race course are too many to look at every step. A wheel reaches out of the car's box by its radius, and moves on until the next search.
  constexpr double kRoom = 2;
  const Box wide{c.bounds.lo - Vec3{kRoom, kRoom, kRoom}, c.bounds.hi + Vec3{kRoom, kRoom, kRoom}};
  c.nearSolids.clear(); c.wheelSolids.clear(); c.wheelPoles.clear();
  for (int i : solidsNear(wide, 0.5)) { if (isNear(c.bounds, solids[i])) c.nearSolids.push_back(i); if (isNear(wide, solids[i])) c.wheelSolids.push_back(i); }
  for (size_t i = 0; i < poles.size(); i++) if (const Pole& o = poles[i]; o.x + o.radius > wide.lo.x && o.x - o.radius < wide.hi.x && o.y + o.radius > wide.lo.y && o.y - o.radius < wide.hi.y) c.wheelPoles.push_back(int(i));
  c.nearPosts.clear();
  const Vec3 size = c.bounds.hi - c.bounds.lo; const bool strewn = std::max(size.x, size.y) > 2 * kWhole;
  auto close = [&](const Pole& o) {  // of a car whose parts lie far apart, to any of them
    if (!strewn) return true;
    for (int q = c.body; q < c.endPart; q++) { Box b = parts[q].bounds; b.lo = b.lo - Vec3{1, 1, 1}; b.hi = b.hi + Vec3{1, 1, 1}; if (isNear(b, o)) return true; }
    return false;
  };
  std::vector<int>& met = metPosts_[&c - cars.data()]; std::vector<int> now;
  for (int p : postsNear(c.bounds, 1)) if (isNear(c.bounds, posts_[p]) && close(posts_[p])) {
    now.push_back(p);
    const Pole& o = posts_[p]; const double steps = kPairSteps * stepDt_;
    auto& all = sides_[size_t(p) * cars.size() + (&c - cars.data())]; if (all.empty()) all.resize(c.endBeam - c.firstBeam);
    const double drives = steps * std::hypot(o.vx, o.vy);
    for (int i = c.firstBeam; i < c.endBeam; i++) if (beams[i].alive) {
      const Beam& b = beams[i]; const Side& s = all[i - c.firstBeam];
      const Vec3 A = pos[b.a], B = pos[b.b];
      const double reach = o.radius + std::max(nodes[b.a].shell, nodes[b.b].shell) + 0.4 + steps * std::sqrt(std::max(dot(vel[b.a], vel[b.a]), dot(vel[b.b], vel[b.b]))) + drives;
      if (s.x != 0 || s.y != 0 || s.depth != 0 || !(std::max(A.x, B.x) < o.x - reach || std::min(A.x, B.x) > o.x + reach || std::max(A.y, B.y) < o.y - reach || std::min(A.y, B.y) > o.y + reach)) c.nearPosts.push_back({int(p), i});
    }
  }
  for (int p : met) if (!std::binary_search(now.begin(), now.end(), p)) {  // no longer near: forgotten, once nothing is left of it
    auto& all = sides_[size_t(p) * cars.size() + (&c - cars.data())]; if (all.empty()) continue;
    if (posts_.size() > 500 && std::none_of(all.begin(), all.end(), [](const Side& s) { return s.x != 0 || s.y != 0 || s.depth != 0; })) std::vector<Side>().swap(all); else now.push_back(p);
  }
  Squares::once(now); met.swap(now);
}

// Poles are tested against beams, not nodes: a thin pole would slip between nodes.
void World::poleForces(Car& c, double dt) {
  for (const auto& [p, i] : c.nearPosts) {
    const Beam& b = beams[i];
    if (!b.alive || sides_[p * cars.size() + (&c - cars.data())].empty()) continue;  // empty: a tree went away while the car slept
    Side& was = sideOf(p, i);
    double held = was.depth, stored = was.energy;
    auto [depth, nx, ny, u] = poleHit(posts_[p], b, was);
    if (depth <= 0) { e_.damping += stored; was = {}; continue; }
    double tx = -ny, ty = nx, w = 1 - u, k = poleStiffness(b);
    const double px = posts_[p].vx, py = posts_[p].vy;
    double vn = (w * vel[b.a].x + u * vel[b.b].x - px) * nx + (w * vel[b.a].y + u * vel[b.b].y - py) * ny;
    // As in surfaceForces: when a folding beam slips around the pole, its depth may jump, but the push may only grow as fast as it moves in.
    double expected = std::max(0.0, held - vn * dt);
    depth = std::min(depth, expected);
    e_.damping += 0.5 * k * (expected * expected - depth * depth);
    double normal = k * depth;
    was.depth = depth; was.energy = 0.5 * k * depth * depth;
    e_.contact += 0.5 * k * depth * depth - normal * vn * dt;
    double vt = (w * vel[b.a].x + u * vel[b.b].x - px) * tx + (w * vel[b.a].y + u * vel[b.b].y - py) * ty;
    // Same cap as contactAt, shared between every beam that meets at these nodes.
    double mass = std::min(nodes[b.a].mass / valence_[b.a], nodes[b.b].mass / valence_[b.b]);
    double fr = -std::copysign(std::min(kObstacleFriction * normal, 0.5 * mass * std::fabs(vt) / dt), vt);
    e_.friction -= fr * vt * dt;
    double fx = normal * nx + fr * tx, fy = normal * ny + fr * ty;
    e_.work += (fx * px + fy * py) * dt;
    feel(c, {fx, fy, 0}, pos[b.a] * w + pos[b.b] * u);
    force[b.a].x += w * fx; force[b.a].y += w * fy;
    force[b.b].x += u * fx; force[b.b].y += u * fy;
  }
}

// A push on the car's body at a place. `road`: from the ground, which does not count as a crash but is shown.
void World::feel(Car& c, Vec3 f, Vec3 at, bool road) {
  Impact& m = c.felt;
  if (!road) { c.hit = c.hit + f; m.met = time; }
  if (m.axesAt != partTick_) { m.axesAt = partTick_; aim(c); }
  const double much = length(f), a = dot(f, m.axis[0]), l = dot(f, m.axis[1]), u = dot(f, m.axis[2]);
  m.raw[a < 0 ? 0 : 1] += std::fabs(a); m.raw[l < 0 ? 2 : 3] += std::fabs(l); m.raw[u < 0 ? 4 : 5] += std::fabs(u);
  m.sum = m.sum + f; m.where = m.where + at * much; m.weight += much;
}
// Something that is hit counts from the first touch, and as long as it goes on with some force. The road only does when the car
// comes down on it: a low nose that scrapes along under the brakes does not weaken a car.
void World::brace(Car& c) {
  if (dot(c.hit, c.hit) > 1) { if (time - c.metAt > kApartFor) c.knockedAt = time; c.metAt = time; }
  if (c.felt.weight > 0 && length(c.felt.push) > kBlow * c.mass * kGravity) c.knockedAt = time;
  bool crooked = false; for (const Wheel& w : c.wheels) crooked |= std::fabs(w.askew) > kCrooked;  // what holds a wheel that a crash has bent stays weak
  c.firm = c.tracked || crooked || time - c.knockedAt < kWeakFor ? 1 : firmness;
}
void World::aim(Car& c) {
  Impact& m = c.felt;
  m.axis[0] = unit(pos[c.frameFront] - pos[c.frameBack]);
  const Vec3 wide = pos[c.wheels[0].mountA] - pos[c.wheels[1].mountA];
  m.axis[1] = unit(wide - m.axis[0] * dot(wide, m.axis[0])); m.axis[2] = cross(m.axis[0], m.axis[1]);
}
void World::impactStep(Car& c, double dt, double blend) {
  Impact& m = c.felt;
  if (m.weight == 0 && length(m.push) < 1) { m.push = {}; std::fill(std::begin(m.side), std::end(m.side), 0); return; }
  m.push = m.push + (m.sum - m.push) * blend;
  if (m.weight > 0) m.at = m.where * (1 / m.weight);
  const double now = length(m.push);
  const bool going = m.last >= 0 && time - m.last < kHitApart, met = m.met >= 0 && time - m.met < 0.05;
  if (now > (going || met ? kFelt : kLanding) * c.mass * kGravity) {
    if (!going) { m.hits++; m.from = time; m.peak = m.change = 0; m.gained = {}; std::fill(std::begin(m.sidePeak), std::end(m.sidePeak), 0); }
    m.last = time;
  }
  const bool on = m.last >= 0 && time - m.last < kHitApart;
  if (on) { m.gained = m.gained + m.sum * (dt / c.mass); m.change = std::max(m.change, length(m.gained)); }
  for (int k = 0; k < 6; k++) { m.side[k] += (m.raw[k] - m.side[k]) * blend; if (on) m.sidePeak[k] = std::max(m.sidePeak[k], m.side[k]); m.raw[k] = 0; }
  if (on && now > m.peak) {
    if (m.axesAt != partTick_) { m.axesAt = partTick_; aim(c); }
    const Vec3 off = m.at - (pos[c.frameFront] + pos[c.frameBack]) * 0.5; m.peak = now;
    m.peakPush = {dot(m.push, m.axis[0]), dot(m.push, m.axis[1]), dot(m.push, m.axis[2])}; m.peakAt = {dot(off, m.axis[0]), dot(off, m.axis[1]), dot(off, m.axis[2])};
  }
  m.sum = m.where = {}; m.weight = 0;
}

thread_local Energy* World::account_ = nullptr;
void World::forcesOn(Car& c, double dt) {
  vehicleForces(c, dt);
  beamForces(c, dt);
  specialForces(c, dt);
  if (!c.motors.empty()) motorForces(c, dt);
  groundForces(c, dt);
  solidForces(c, dt);
  poleForces(c, dt);
  if (const size_t k = &c - cars.data(); k < own_.size()) partForces(own_[k], dt);
}
void World::moveCar(Car& c, double dt, double blend) {
  c.filtered.x += (c.hit.x - c.filtered.x) * blend;
  c.filtered.y += (c.hit.y - c.filtered.y) * blend;
  c.peakG = std::max(c.peakG, length(c.filtered) / (c.mass * kGravity));
  brace(c); impactStep(c, dt, blend);
  if (dot(c.hit, c.hit) > 1) {
    if (!c.touched) { c.touchedAt = time; c.before = velocityOf(c); }
    c.touched = true;
  }
  if (each && c.touched) {
    c.pushed = c.pushed + c.hit * (dt / c.mass);
    if (partTick_ % kPairSteps == 0) {
      Vec3& oldest = c.earlier[c.earlierAt++ % std::size(c.earlier)];
      c.change = std::max(c.change, length(c.pushed - oldest));
      oldest = c.pushed;
    }
  }
  for (int i = c.firstNode; i < c.endNode; i++) {
    double h = dt / nodes[i].mass;
    Vec3 &v = vel[i], &p = pos[i];
    const f4 f = light_[i].force;
    v.x += (force[i].x + f[0]) * h; v.y += (force[i].y + f[1]) * h; v.z += (force[i].z + f[2]) * h;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  }
}
// Which cars go together. A trailer comes right after what pulls it, as it looks at that one's pedals. Tanks fire into the world, and mud is pressed by whoever comes: they take turns, beside the others, who touch neither.
void World::share() {
  bool same = partTick_ % kPairSteps != 1 && awake_.size() == cars.size(); for (size_t k = 0; k < cars.size() && same; k++) same = awake_[k] == !cars[k].asleep;
  if (same) return; gangs_.clear(); alone_.clear(); awake_.resize(cars.size()); for (size_t k = 0; k < cars.size(); k++) awake_[k] = !cars[k].asleep;
  for (size_t k = 0; k < cars.size(); k++) {
    const Car& c = cars[k]; if (c.asleep || c.towedBy >= 0) continue; const double r = 0.5 * std::max(c.bounds.hi.x - c.bounds.lo.x, c.bounds.hi.y - c.bounds.lo.y) + 1;
    const bool turns = c.tracked || (soft && (r > 12 || soft->around((c.bounds.lo.x + c.bounds.hi.x) / 2, (c.bounds.lo.y + c.bounds.hi.y) / 2, r + (c.tows >= 0 ? 14 : 0))));
    std::vector<int> gang{int(k)}; if (c.tows >= 0) gang.push_back(c.tows); if (turns) alone_.insert(alone_.end(), gang.begin(), gang.end()); else gangs_.push_back(gang);
  }
  for (size_t k = 0; k < cars.size(); k++) if (const Car& c = cars[k]; c.towedBy >= 0 && !c.asleep && cars[c.towedBy].asleep) alone_.push_back(int(k));
  if (!alone_.empty()) gangs_.insert(gangs_.begin(), alone_);  // first, as there is most to do
}

void World::step(double dt) {
  stepDt_ = dt;
  if (partTick_++ % kPairSteps == 0) { updateParts(); findPairs(); }
  e_.contact = 0;
  // The cars do not touch each other here, so each can be worked out on another core. What they do to each other comes afterwards.
  share(); accounts_.resize(cars.size());
  auto work = [&](int k) { Car& c = cars[k]; c.hit = {}; if (c.asleep) return; std::fill(force.begin() + c.firstNode, force.begin() + c.endNode, Vec3{}); Energy own; account_ = &own; forcesOn(c, dt); c.contact = own.contact; accounts_[k] = own; };  // counted on this core's own stack: side by side in one list, the cores would keep taking it from each other
  cores::each(int(gangs_.size()), [&](int g) { for (int k : gangs_[g]) work(k); });
  account_ = &all_; for (size_t k = 0; k < cars.size(); k++) if (cars[k].asleep) e_.contact += cars[k].contact; else e_.add(accounts_[k]);
  partForces(pairs_, dt);  // tires of two cars
  blockForces(dt);
  surfaceForces(dt);
  if (!hitches.empty()) hitchForces(dt);
  if (!ropes.empty()) ropeForces(dt);
  pieceForces(dt);
  if (!shells.empty()) stepShells(dt);
  if (!blasts.empty()) stepBlasts(dt);
  if (partTick_ % kSettleSteps == 0) settleParts(dt * kSettleSteps);
  double blend = std::min(1.0, dt * 2 * M_PI * kFilterHz);
  cores::each(int(gangs_.size()), [&](int g) { for (int k : gangs_[g]) if (!cars[k].asleep) { Energy own; account_ = &own; moveCar(cars[k], dt, blend); accounts_[k] = own; } });
  account_ = &all_; for (const Car& c : cars) if (!c.asleep) { e_.add(accounts_[&c - cars.data()]); if (c.touched && impactTime < 0) impactTime = time; }
  if (!arms.empty()) holdArms();
  movePieces(dt);
  if (!movers.empty()) moveMovers(dt);
  time += dt;
}

/** Of its middle of mass. */
Vec3 World::velocityOf(const Car& c) const {
  Vec3 p{};
  for (int i = c.firstNode; i < c.endNode; i++) p = p + vel[i] * nodes[i].mass;
  return p * (1 / c.mass);
}

Energy World::energy() {
  for (const Quad& q : quads_) for (int k = 0; k < 4; k++) if (q.beam[k] >= 0 && beams[q.beam[k]].alive) beams[q.beam[k]].restLength = q.rest[k];
  Energy e = e_;
  for (size_t i = 0; i < nodes.size(); i++) {
    e.kinetic += 0.5 * nodes[i].mass * dot(vel[i], vel[i]);
    e.gravity += nodes[i].mass * kGravity * (pos[i].z - pos0[i].z);
  }
  pieceEnergy(e);
  for (const Car& c : cars) for (const Wheel& w : c.wheels) e.kinetic += 0.5 * w.inertia * w.spin * w.spin;
  for (const Beam& b : beams) {
    if (!b.alive) continue;
    Vec3 d = pos[b.b] - pos[b.a];
    double len = std::sqrt(dot(d, d)), x = len - b.restLength - b.actuation, q = kDensifyAt * b.originalLength - len;
    e.elastic += 0.5 * b.stiffness * x * x;
    if (q > 0) e.elastic += 0.5 * densifyStiffness(nodes[b.a].mass, nodes[b.b].mass) * q * q;
    double over = std::fabs(len - b.originalLength) - b.travel;
    if (b.travel > 0 && over > 0) e.elastic += 0.5 * kBumpStop * (b.stop > 0 ? b.stop : heftOf(b.a)) * over * over;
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
