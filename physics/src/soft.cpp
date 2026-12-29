// Ground that gives way: mud and sand. A wheel presses it down until it bears the load, a spinning one digs, and what was pressed stays so.
// Pressure grows evenly with depth (Bekker with exponent 1), which gives how far a wheel sinks and how much force it takes to roll on.
#include <algorithm>
#include <cmath>
#include "world.h"

constexpr double kMudHard = 0.26e6, kSandHard = 0.95e6;  // N/m3: how fast the pressure grows with depth
constexpr double kPress = 0.03;                    // s that the ground takes to give way: a fast wheel is gone before
constexpr double kPrint = 0.22, kPrintMore = 0.8;  // m of tire that lie on the ground, and how much more per m it sinks
constexpr double kDigFrom = 1.2, kDigs = 0.0075, kDigMost = 0.07;  // m/s the tread slides before it digs; m/s down per m/s more; at most
constexpr double kLip = 0.3, kLipMore = 1.6;       // m over which a wheel comes up again out of its hole, and how much more per m it is deep
constexpr double kCakedFor = 75;                   // m a tire full of mud rolls slowly until a third of it is left
constexpr double kUnit = 0.0005;                   // m per step of the stored depth

static double sq(double v) { return v * v; }
void Soft::clear() { std::fill(map.begin(), map.end(), -1); tiles.clear(); news.clear(); }
short Soft::cellAt(int i, int j) const {
  if (i < 0 || j < 0 || i >= kSide || j >= kSide) return 0;
  const int t = map[size_t(j / kTile) * kMany + i / kTile]; return t < 0 ? 0 : tiles[t][size_t(j % kTile) * kTile + i % kTile];
}
double Soft::press(double x, double y) const {
  if (tiles.empty()) return 0;
  const double gx = (x - left) / kCell, gy = (y - low) / kCell; if (gx < 1 || gy < 1 || gx > kSide - 2 || gy > kSide - 2) return 0;
  const int i = int(gx), j = int(gy); const double u = gx - i, v = gy - j;
  if (i % kTile < kTile - 1 && j % kTile < kTile - 1) {
    const int t = map[size_t(j / kTile) * kMany + i / kTile]; if (t < 0) return 0; const short* c = &tiles[t][size_t(j % kTile) * kTile + i % kTile];
    return kUnit * ((1 - v) * ((1 - u) * c[0] + u * c[1]) + v * ((1 - u) * c[kTile] + u * c[kTile + 1]));
  }
  return kUnit * ((1 - v) * ((1 - u) * cellAt(i, j) + u * cellAt(i + 1, j)) + v * ((1 - u) * cellAt(i, j + 1) + u * cellAt(i + 1, j + 1)));
}
bool Soft::near(double x, double y, double r) const {
  if (tiles.empty()) return false; const double t = kCell * kTile; const int i0 = int((x - r - left) / t), i1 = int((x + r - left) / t), j0 = int((y - r - low) / t), j1 = int((y + r - low) / t);
  if (x - r < left || y - r < low || i1 >= kMany || j1 >= kMany) return false;
  for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) if (map[size_t(j) * kMany + i] >= 0) return true;
  return false;
}
bool Soft::around(double x, double y, double r) const {
  if (near(x, y, r)) return true; if (!side) return false; const double b = cell * block; const int i0 = std::max(0, int(std::floor((x - r - left) / b))), i1 = std::min(many - 1, int(std::floor((x + r - left) / b))), j0 = std::max(0, int(std::floor((y - r - low) / b))), j1 = std::min(int(blocks.size()) / many - 1, int(std::floor((y + r - low) / b)));
  for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) if (blocks[size_t(j) * many + i] >= 0) return true;
  return false;
}
Soft::Kind Soft::at(double x, double y) const {
  const int i = int((x - left) / cell + 0.5), j = int((y - low) / cell + 0.5); if (side == 0 || x < left || y < low || i >= side || j >= side) return {};
  const int b = blocks[size_t(j / block) * many + i / block]; if (b < 0) return {};
  const int d = deep[(size_t(b) * block + j % block) * block + i % block]; return {d >= 100 ? (d - 100) * 0.01 : d * 0.01, d >= 100};
}
// Presses a stretch of a rut: as wide as the tire, with sloping sides, and what is pushed aside lies next to it.
void Soft::stamp(double x, double y, Vec3 way, double half, double depth) {
  const double reach = half + 0.24, lengthwise = 0.09; const Vec3 out{-way.y, way.x, 0};
  const int i0 = int((x - left - reach) / kCell), i1 = int((x - left + reach) / kCell) + 1, j0 = int((y - low - reach) / kCell), j1 = int((y - low + reach) / kCell) + 1;
  if (i0 < 1 || j0 < 1 || i1 > kSide - 2 || j1 > kSide - 2) return;
  for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) {
    const double dx = left + i * kCell - x, dy = low + j * kCell - y; if (std::fabs(dx * way.x + dy * way.y) > lengthwise) continue;
    const double d = std::fabs(dx * out.x + dy * out.y), in = std::clamp((half + 0.07 - d) / 0.09, 0.0, 1.0), bank = in > 0 ? 0 : std::max(0.0, 1 - std::fabs(d - half - 0.12) / 0.1);
    const int want = int(std::lround((in > 0 ? depth * in : -0.24 * depth * bank) / kUnit)); if (std::abs(want) < 3) continue;
    int& t = map[size_t(j / kTile) * kMany + i / kTile]; if (t < 0) { if (tiles.size() > 9000) continue; t = int(tiles.size()); tiles.emplace_back(); tiles.back().fill(0); }
    short& c = tiles[t][size_t(j % kTile) * kTile + i % kTile];
    if (want > 0 ? want < c + 3 : (c > 0 || want > c - 3)) continue;  // it is as deep, or a wheel has been there
    c = short(want); news.push_back((unsigned short)(i)); news.push_back((unsigned short)(j)); news.push_back((unsigned short)(want + 32768));
  }
}

// What sticks to the tire: mud fills the tread and stays there until the turning wheel has thrown it off; sand trickles out soon. Water washes both away.
void World::soil(Car& car, Wheel& w, Vec3 hub, double radius, double firm, double dt) {
  const double turns = std::fabs(w.spin) * radius, coarse = car.tune.real > 0 ? car.tune.loose : 0.3;
  if (car.tracked) return;
  if (w.mired && w.load > 60) {
    const double much = std::min(1.0, w.sunk / 0.07) * turns * dt;
    if (w.muddy) { w.caked += (1 - w.caked) * std::min(1.0, much / 1.6); w.dusty = 0; } else { w.dusty += (1 - w.dusty) * std::min(1.0, much / 1.6); w.caked -= w.caked * std::min(1.0, much / 14); }
    return;
  }
  if (w.caked < 1e-3 && w.dusty < 1e-3) { w.caked = w.dusty = 0; return; }
  if (terrain && hub.z - radius < terrain->here(hub.x, hub.y).water - 0.03) { w.caked -= w.caked * std::min(1.0, turns * dt / 5); w.dusty -= w.dusty * std::min(1.0, turns * dt / 2); return; }
  const double thrown = turns / kCakedFor * (1 + sq(turns / 14)) * (0.75 + 0.9 * coarse) + (firm > 0.3 ? std::fabs(w.slid) / 9 : 0);  // the faster it turns, the harder it throws
  w.caked -= w.caked * std::min(1.0, thrown * dt); w.dusty -= w.dusty * std::min(1.0, turns * dt / 14);
}

// How deep the wheel stands in the ground, and with what force that holds it back.
void World::sink(Car& car, Wheel& w, Vec3 hub, Vec3 v, Vec3 axis, double radius, double dt) {
  Soft& soft = *this->soft; const Soft::Kind kind = soft.at(hub.x, hub.y); w.haul = 0; w.mired = kind.depth > 0.05; w.muddy = kind.mud;
  const Vec3 flat = cross(axis, {0, 0, 1}); const double level = length(flat); if (level < 0.3) { w.sunk = 0; return; }  // lies on its side
  const Vec3 way = flat * (1 / level); const double along = dot(v, way), load = w.load;
  if (load < 60) { w.sunk = std::max(0.0, soft.press(hub.x, hub.y)); return; }  // in the air: it will land in what is there
  if (kind.depth == 0 && w.sunk < 1e-4) { w.sunk = 0; return; }
  const double ahead = (std::fabs(along) > 0.05 ? along : w.spin) < 0 ? -0.34 : 0.34, before = std::max(0.0, soft.press(hub.x + way.x * ahead, hub.y + way.y * ahead));
  const double wide = car.tracked ? 0.5 : w.broad, print = car.tracked ? 0.9 : kPrint;
  double rest = 0; const double hard = kind.mud ? kMudHard * std::min(1.2, 0.0729 / (kind.depth * kind.depth)) /* deep mud is the wettest */ : kSandHard;
  if (kind.depth > 0) {
    const double a = kPrintMore * hard * wide, b = print * hard * wide; rest = (std::sqrt(b * b + 4 * a * load) - b) / (2 * a);
    rest = kind.depth * (1 - std::exp(-rest / kind.depth));
    rest *= 1 - std::exp(-(print + kPrintMore * rest) / (std::max(std::fabs(along), 0.01) * kPress));
  }
  const double to = std::max(rest, std::min(before, kind.depth + 0.12)); const double lip = kLip + kLipMore * w.sunk, was = w.sunk;
  if (to > w.sunk) w.sunk += (to - w.sunk) * std::min(1.0, dt * (12 + std::fabs(along) / 0.12)); else w.sunk += (to - w.sunk) * std::min(1.0, std::fabs(along) * dt / lip);
  if (kind.depth > 0.05 && !car.tracked) if (const double slides = std::fabs(w.slid) - kDigFrom; slides > 0 && w.sunk < std::min(kind.depth + 0.06, 0.85 * radius)) w.sunk += std::min(kDigMost, kDigs * slides) * std::min(1.0, load / 1500) * dt;
  // The force that presses new ground, and that lifts the wheel out of a hole it has dug.
  const double fresh = 0.5 * hard * wide * std::max(0.12 * w.sunk * w.sunk, w.sunk * w.sunk - before * before) * (kind.depth > 0 ? 1 : 0), climb = load * std::max(0.0, w.sunk - to) / lip;
  const double thick = (kind.mud ? 0.5 : 0.9) * load * w.sunk;  // mud sticks to the wheel and has to be pushed along, sand piles up before it
  w.haul = std::min(fresh + climb + thick, 1.1 * load) * std::clamp(along / 0.05, -1.0, 1.0);
  const Vec3 back = way * (-0.5 * w.haul); push(w.right, back); push(w.left, back); e_.tires += w.haul * along * dt + load * std::max(0.0, w.sunk - was);
  if (const double gone = std::hypot(hub.x - w.printX, hub.y - w.printY); gone > 0.04 || w.sunk > w.printed + 0.004) { w.printX = hub.x; w.printY = hub.y; w.printed = w.sunk; soft.stamp(hub.x, hub.y, way, 0.5 * wide, w.sunk); }
}
