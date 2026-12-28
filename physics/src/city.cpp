// What only the city needs: curbs and rails above the wide grid of heights, bridges, thousands of buildings and things beside the road, trains, and the booms of level crossings.
#include <algorithm>
#include <cmath>
#include "pieces.h"
#include "tune.h"

namespace {
constexpr double kBeyond = 0.25;  // m that each stretch of a bridge reaches past its ends, for the gaps in a bend
constexpr double kDeckCell = 16;
}

/** The fine heights at a place, with their slope. */
double Terrain::fineAt(double x, double y, double& sx, double& sy) const {
  const double gx = std::clamp((x - left) / fineTile, 0.0, fineSide - 1e-6), gy = std::clamp((y - low) / fineTile, 0.0, fineSide - 1e-6);
  const int i = int(gx), j = int(gy), what = fineMap[size_t(j) * fineSide + i];
  sx = sy = 0; if (what < 256) return (what - 128) * fineUnit;
  const int n = fineCount - 1; const double u = (gx - i) * n, v = (gy - j) * n; const int a = std::min(int(u), n - 1), b = std::min(int(v), n - 1);
  const signed char* c = &fineCells[size_t(what - 256) * fineCount * fineCount + size_t(b) * fineCount + a]; const double p = u - a, q = v - b, k = fineUnit * n / fineTile;
  const double c0 = c[0], c1 = c[1], c2 = c[fineCount], c3 = c[fineCount + 1];
  sx = ((c1 - c0) * (1 - q) + (c3 - c2) * q) * k; sy = ((c2 - c0) * (1 - p) + (c3 - c1) * p) * k;
  return ((c0 * (1 - p) + c1 * p) * (1 - q) + (c2 * (1 - p) + c3 * p) * q) * fineUnit;
}
/** Whether the fine heights differ within `r` of a place. */
bool Terrain::uneven(double x, double y, double r) const {
  const double step = fineTile / (fineCount - 1); int first = 1 << 20;
  const auto at = [&](int p, int q) {
    const int n = fineCount - 1, i = std::clamp(p / n, 0, fineSide - 1), j = std::clamp(q / n, 0, fineSide - 1), what = fineMap[size_t(j) * fineSide + i];
    return what < 256 ? what - 128 : int(fineCells[size_t(what - 256) * fineCount * fineCount + size_t(q - j * n) * fineCount + (p - i * n)]);
  };
  const int most = fineSide * (fineCount - 1), x0 = std::clamp(int((x - r - left) / step), 0, most), x1 = std::clamp(int((x + r - left) / step) + 1, 0, most), y0 = std::clamp(int((y - r - low) / step), 0, most), y1 = std::clamp(int((y + r - low) / step) + 1, 0, most);
  for (int q = y0; q <= y1; q++) for (int p = x0; p <= x1; p++) { const int h = at(p, q); if (first == 1 << 20) first = h; else if (h != first) return true; }
  return false;
}
/** Bridges at a place that are not above `z`: raises the spot to the highest. */
bool Terrain::onDeck(double x, double y, double z, Spot& s) const {
  if (decks.empty()) return false;
  const int i = int((x - left) / kDeckCell), j = int((y - low) / kDeckCell); if (i < 0 || j < 0 || i >= deckSide || j >= deckSide) return false;
  bool on = false;
  for (int k = deckStart[size_t(j) * deckSide + i], end = deckStart[size_t(j) * deckSide + i + 1]; k < end; k++) {
    const Deck& d = decks[deckList[k]]; if (z < std::min(d.a.z, d.b.z) - d.under) continue; const double dx = x - d.a.x, dy = y - d.a.y, s1 = dx * d.way.x + dy * d.way.y, aside = dy * d.way.x - dx * d.way.y;
    if (s1 < -kBeyond || s1 > d.length + kBeyond || aside < d.lo || aside > d.hi) continue;
    const double t = std::clamp(s1 / d.length, 0.0, 1.0), t2 = t * t, t3 = t2 * t, L = d.length;  // a smooth curve through both ends, as steep there as the next stretch
    const double h = (2 * t3 - 3 * t2 + 1) * d.a.z + (t3 - 2 * t2 + t) * L * d.steepA + (3 * t2 - 2 * t3) * d.b.z + (t3 - t2) * L * d.steepB;
    if (h < s.height || z < h - d.under) continue;
    const double g = ((6 * t2 - 6 * t) * d.a.z + (3 * t2 - 4 * t + 1) * L * d.steepA + (6 * t - 6 * t2) * d.b.z + (3 * t2 - 2 * t) * L * d.steepB) / L;
    s.height = h; s.up = unit({-g * d.way.x, -g * d.way.y, 1}); s.firm = 1; on = true;
  }
  return on;
}
Terrain::Spot Terrain::cityAt(double x, double y, double z, bool smooth) const {
  Spot s = smooth ? smoothAt(x, y) : at(x, y); double sx, sy; const double f = fineAt(x, y, sx, sy);
  s.height += f; if (sx != 0 || sy != 0) s.up = unit({s.up.x / s.up.z - sx, s.up.y / s.up.z - sy, 1});
  onDeck(x, y, z, s); return s;
}
double Terrain::cityTop(double x0, double y0, double x1, double y1) const {
  double top = highest(x0, y0, x1, y1), more = 0; const auto to = [](double v, double from, double cell, int many) { return std::clamp(int((v - from) / cell), 0, many - 1); };
  for (int j = to(y0, low, fineTile, fineSide); j <= to(y1, low, fineTile, fineSide); j++) for (int i = to(x0, left, fineTile, fineSide); i <= to(x1, left, fineTile, fineSide); i++) more = std::max(more, double(fineTop[size_t(j) * fineSide + i]));
  top += more;
  if (!decks.empty()) for (int j = to(y0, low, kDeckCell, deckSide); j <= to(y1, low, kDeckCell, deckSide); j++) for (int i = to(x0, left, kDeckCell, deckSide); i <= to(x1, left, kDeckCell, deckSide); i++) for (int k = deckStart[size_t(j) * deckSide + i]; k < deckStart[size_t(j) * deckSide + i + 1]; k++) { const Deck& d = decks[deckList[k]]; top = std::max(top, std::max(d.a.z, d.b.z) + 0.1); }
  return top;
}
/** Once the fine heights and the bridges are filled in. */
void Terrain::finish() {
  fineTop.resize(fineMap.size());
  for (size_t k = 0; k < fineMap.size(); k++) { const int w = fineMap[k]; if (w < 256) { fineTop[k] = float((w - 128) * fineUnit); continue; } const signed char* c = &fineCells[size_t(w - 256) * fineCount * fineCount]; fineTop[k] = float(*std::max_element(c, c + fineCount * fineCount) * fineUnit); }
  for (Deck& d : decks) { const Vec3 e = d.b - d.a; d.length = std::max(0.01, std::hypot(e.x, e.y)); d.way = {e.x / d.length, e.y / d.length, 0}; d.steepA = d.steepB = e.z / d.length; }
  for (size_t k = 0; k + 1 < decks.size(); k++) if (Deck &d = decks[k], &n = decks[k + 1]; std::hypot(d.b.x - n.a.x, d.b.y - n.a.y) < 0.01) { const double a = (d.b.z - d.a.z) / d.length, b = (n.b.z - n.a.z) / n.length; d.steepB = n.steepA = (a * n.length + b * d.length) / (d.length + n.length); }
  deckSide = int(std::ceil((side - 1) * cell / kDeckCell)); std::vector<std::vector<int>> in(size_t(deckSide) * deckSide);
  for (size_t k = 0; k < decks.size(); k++) { const Deck& d = decks[k]; const double r = std::max(-d.lo, d.hi) + 1; const auto to = [&](double v, double from) { return std::clamp(int((v - from) / kDeckCell), 0, deckSide - 1); };
    for (int j = to(std::min(d.a.y, d.b.y) - r, low); j <= to(std::max(d.a.y, d.b.y) + r, low); j++) for (int i = to(std::min(d.a.x, d.b.x) - r, left); i <= to(std::max(d.a.x, d.b.x) + r, left); i++) in[size_t(j) * deckSide + i].push_back(int(k)); }
  deckStart.assign(1, 0); deckList.clear(); for (const auto& l : in) { deckList.insert(deckList.end(), l.begin(), l.end()); deckStart.push_back(int(deckList.size())); }
}

// --- Many things in squares ------------------------------------------------------------------------------------------------
void Squares::put(int id, double x0, double y0, double x1, double y1) {
  for (int j = int(std::floor(y0 / kSize)); j <= int(std::floor(y1 / kSize)); j++) for (int i = int(std::floor(x0 / kSize)); i <= int(std::floor(x1 / kSize)); i++) at[key(i, j)].push_back(id);
}
void Squares::gather(const Box& b, double more, std::vector<int>& to) const {
  const double x0 = b.lo.x - more, y0 = b.lo.y - more, x1 = b.hi.x + more, y1 = b.hi.y + more; if (!(x1 - x0 < 4e3 && y1 - y0 < 4e3)) return;
  for (int j = int(std::floor(y0 / kSize)); j <= int(std::floor(y1 / kSize)); j++) for (int i = int(std::floor(x0 / kSize)); i <= int(std::floor(x1 / kSize)); i++) if (auto f = at.find(key(i, j)); f != at.end()) to.insert(to.end(), f->second.begin(), f->second.end());
}
void Squares::once(std::vector<int>& l) { std::sort(l.begin(), l.end()); l.erase(std::unique(l.begin(), l.end()), l.end()); }

/** A box that starts at some height: the side of a bridge, a roof, a train. */
void World::addBlock(double x, double y, double hx, double hy, double bottom, double top, double yaw) {
  addBox(x, y, hx, hy, top, yaw); solids.back().faces.push_back({{0, 0, -1}, -bottom});
  for (size_t k = posts_.size() - 4; k < posts_.size(); k++) posts_[k].bottom = bottom;
}
/** Tilts the newest block: top and bottom rise by this much per metre along y. */
void World::slopeBlock(double steep) {
  Solid& o = solids.back(); const double y = (o.bounds.lo.y + o.bounds.hi.y) / 2; double most = 0;
  for (size_t k = 4; k < 6; k++) { Face& f = o.faces[k]; const double side = f.n.z, z = f.d * side; f.n = unit({0, -steep * side, side}); f.d = dot(f.n, Vec3{0, y, z}); }
  for (size_t k = posts_.size() - 4; k < posts_.size(); k++) { const double up = (posts_[k].y - y) * steep; posts_[k].bottom += up; posts_[k].height += up; most = std::max(most, up); }
  o.bounds.hi.z += most + 0.05;
}
/** The newest solid can move from now on. */
int World::addMover() { Mover m; m.solid = int(solids.size()) - 1; m.post = int(posts_.size()) - 4; solids.back().mover = int(movers.size()); movers.push_back(m); return int(movers.size()) - 1; }
/** Puts it somewhere, and says how fast it goes. */
void World::setMover(int k, double x, double y, double lift, Vec3 v) { Mover& m = movers[k]; shiftMover(m, Vec3{x, y, lift} - m.moved); m.v = v; for (int i = 0; i < 4; i++) { posts_[m.post + i].vx = v.x; posts_[m.post + i].vy = v.y; } }
void World::shiftMover(Mover& m, Vec3 by) {
  m.moved = m.moved + by; for (Face& f : solids[m.solid].faces) f.d += dot(f.n, by);
  for (int i = 0; i < 4; i++) { Pole& p = posts_[m.post + i]; p.x += by.x; p.y += by.y; p.height += by.z; p.bottom += by.z; }
}
void World::moveMovers(double dt) { for (Mover& m : movers) if (m.v.x != 0 || m.v.y != 0 || m.v.z != 0) shiftMover(m, m.v * dt); }
/** Whether something that drives by itself is that close. */
bool World::moverNear(const Box& b, double more) const {
  for (const Mover& m : movers) { if (m.v.x == 0 && m.v.y == 0) continue; bool near = true; for (const Face& f : solids[m.solid].faces) if (std::min(f.n.x * b.lo.x, f.n.x * b.hi.x) + std::min(f.n.y * b.lo.y, f.n.y * b.hi.y) + std::min(f.n.z * b.lo.z, f.n.z * b.hi.z) > f.d + more) { near = false; break; } if (near) return true; }
  return false;
}
/** Puts solids and posts into squares once there are many. Those that move, and the places for trees, are looked at every time. */
void World::sortSolids() {
  solidSquares_ = {}; postSquares_ = {}; looseSolids_.clear(); loosePosts_.clear();
  std::vector<bool> loose(posts_.size()); for (const Mover& m : movers) for (int i = 0; i < 4; i++) loose[m.post + i] = true;
  if (treePosts_ >= 0) for (size_t k = treePosts_; k < posts_.size(); k++) loose[k] = true;
  for (size_t k = 0; k < solids.size(); k++) { const Box& b = solids[k].bounds; if (solids[k].mover >= 0) looseSolids_.push_back(int(k)); else solidSquares_.put(int(k), b.lo.x, b.lo.y, b.hi.x, b.hi.y); }
  for (size_t k = 0; k < posts_.size(); k++) { const Pole& o = posts_[k]; if (loose[k]) loosePosts_.push_back(int(k)); else postSquares_.put(int(k), o.x - o.radius, o.y - o.radius, o.x + o.radius, o.y + o.radius); }
}
/** Numbers of the solids that could be within `more` of a box, in order. */
const std::vector<int>& World::solidsNear(const Box& b, double more) { found_.clear(); solidSquares_.gather(b, more, found_); found_.insert(found_.end(), looseSolids_.begin(), looseSolids_.end()); Squares::once(found_); return found_; }
const std::vector<int>& World::postsNear(const Box& b, double more) { found_.clear(); postSquares_.gather(b, more, found_); found_.insert(found_.end(), loosePosts_.begin(), loosePosts_.end()); Squares::once(found_); return found_; }

// --- Booms of level crossings ----------------------------------------------------------------------------------------------
/** A piece that turns up and down about one end, until something breaks it off. */
int World::addArm(int piece, Vec3 pivot, double yaw, double strength) { arms.push_back({piece, pivot, yaw, 0, strength, true}); return int(arms.size()) - 1; }
void World::setArm(int k, double angle) { Arm& a = arms[k]; if (!a.held || a.angle == angle) return; a.angle = angle; poseArm(a); }
void World::poseArm(Arm& a) {
  Piece& p = pieces[a.piece]; const double c = std::cos(a.angle), s = std::sin(a.angle), u = std::cos(a.yaw / 2), v = std::sin(a.yaw / 2), d = std::cos(a.angle / 2), e = -std::sin(a.angle / 2);
  p.at = a.pivot + Vec3{std::cos(a.yaw) * c, std::sin(a.yaw) * c, s} * p.half.x; p.speed = p.spin = {};
  p.turn[0] = -v * e; p.turn[1] = u * e; p.turn[2] = v * d; p.turn[3] = u * d; orient(p);  // first about its own y axis, then about z
}
/** Before the pieces move: a boom gives way to a push that is too much for it, and otherwise stays where it is. */
void World::holdArms() {
  for (Arm& a : arms) if (a.held) { Piece& p = pieces[a.piece]; if (p.asleep) continue; const Vec3 f = p.force + Vec3{0, 0, p.mass * 9.81}; if (length(f) > a.strength) { a.held = false; torn++; } else p.force = p.moment = p.speed = p.spin = {}; }
}
