// C interface used by the browser and the tests. One world at a time.
#include <emscripten/emscripten.h>
#include <algorithm>
#include <memory>
#include "world.h"

static std::unique_ptr<World> w;
static Soft soft;  // mud and sand on the land, and what is left of the wheels in it
static Terrain land, yard;  // kept between worlds: they are large and never change
static Terrain* bed = &land;  // the one being filled in: the land, or another one beside it
static std::vector<float> outPos, outStrain;
static std::vector<int> engineNodes, outParts;
static double stats[64];

#define API extern "C" EMSCRIPTEN_KEEPALIVE
API void sim_create() { w = std::make_unique<World>(); engineNodes.clear(); }
// Room for the hilly ground; the caller fills it in once, then every world can use it.
API void land_size(int side, double cell, double half, int treeSide, double treeCell, double water) {
  bed = &land; land.beyond.clear(); land.side = land.rows = side; land.left = land.low = -half; land.cell = cell; land.half = half; land.treeSide = treeSide; land.treeCell = treeCell; land.water = water;
  land.height.resize(size_t(side) * side); land.firm.resize(size_t(side) * side); land.trees.resize(size_t(treeSide) * treeSide * 3);
  land.fineSide = 0; land.fineMap.clear(); land.fineCells.clear(); land.decks.clear(); land.patches.clear(); soft.clear(); soft.side = 0;
}
// Another land of the same size beside it, with its middle there; what is filled in from now on belongs to that one.
API void land_beside(double x, double y, double water) {
  Terrain t; t.side = t.rows = land.side; t.cell = land.cell; t.half = land.half; t.left = x - land.half; t.low = y - land.half; t.treeSide = land.treeSide; t.treeCell = land.treeCell; t.water = water;
  t.height.resize(land.height.size()); t.firm.resize(land.firm.size()); t.trees.resize(land.trees.size()); land.beyond.push_back(std::move(t)); bed = &land.beyond.back();
}
// A city on it: `side` squares each way, `many` of them with `count` x `count` heights in steps of `unit`; and room for bridges. Then city_done.
API void city_size(int side, double tile, int count, double unit, int many) { land.fineSide = side; land.fineTile = tile; land.fineCount = count; land.fineUnit = unit; land.fineMap.assign(size_t(side) * side, 128); land.fineCells.assign(size_t(many) * count * count, 0); }
API unsigned short* city_map() { return land.fineMap.data(); }
API signed char* city_cells() { return land.fineCells.data(); }
API void city_deck(double ax, double ay, double az, double bx, double by, double bz, double lo, double hi, double under) { land.decks.push_back({{ax, ay, az}, {bx, by, bz}, lo, hi, under}); }
API void city_done() { land.finish(); }
API double land_height_at(double x, double y, double z) { return land.at(x, y, z).height; }
API float* land_height() { return bed->height.data(); }
/** Finer ground in one place; the heights go where this points, how firm it is where the next one does. */
API float* land_patch(int along, int across, double cell, double left, double low) {
  Terrain p; p.side = along; p.rows = across; p.cell = cell; p.left = left; p.low = low; p.height.assign(size_t(along) * across, 0); p.firm.assign(size_t(along) * across, 255);
  bed->patches.push_back(std::move(p)); bed->mapPatch(); return bed->patches.back().height.data();
}
API unsigned char* land_patch_firm() { return bed->patches.back().firm.data(); }
API unsigned char* land_firm() { return bed->firm.data(); }
API float* land_trees() { return bed->trees.data(); }
API void sim_land() { w->terrain = &land; w->soft = soft.side ? &soft : nullptr; }
/** Where the land gives way: `many` x `many` blocks of `block` x `block` places `cell` apart, see Soft. What was pressed is gone. Which block is where goes to land_soft_map, the `count` blocks to where this points. */
API unsigned char* land_soft(int block, int many, double cell, double left, double low, int count) { soft.clear(); soft.side = block * many; soft.block = block; soft.many = many; soft.cell = cell; soft.left = left; soft.low = low; soft.blocks.assign(size_t(many) * many, -1); soft.deep.assign(size_t(count) * block * block, 0); return soft.deep.data(); }
API short* land_soft_map() { return soft.blocks.data(); }
API void soft_clear() { soft.clear(); if (w) for (Car& c : w->cars) for (Wheel& x : c.wheels) x.printX = 1e9; }  // those that stand in it press their hollow anew
/** What wheels have pressed since the last time: how many numbers, and where they are. */
API int soft_news() { return int(soft.news.size()); }
API unsigned short* soft_list() { return soft.news.data(); }
API void soft_told() { soft.news.clear(); }
API double soft_press(double x, double y) { return soft.press(x, y); }
/** What sticks to the first four tires: up to 1 mud, down to -1 sand. */
API float* sim_soiled(int car) { static float a[4]; const Car& c = w->cars[car]; for (int k = 0; k < 4; k++) { const Wheel& x = c.wheels[k % c.wheels.size()]; a[k] = c.tracked ? 0 : float(x.caked > 0.03 || x.caked > x.dusty ? x.caked : -x.dusty); } return a; }
API void sim_soil(int car, int wheel, double mud) { w->cars[car].wheels[wheel].caked = mud; }  // for tests
API double sim_sunk(int car, int wheel) { return w->cars[car].wheels[wheel].sunk; }
API void sim_wheel_broad(int wheel, double by) { w->cars.back().wheels[wheel].broad = by; }
// The same for the patch of bumps and rocks on the flat map: `left`, `low` is its first corner.
API float* yard_size(int along, int across, double cell, double left, double low) {
  yard.side = along; yard.rows = across; yard.cell = cell; yard.left = left; yard.low = low;
  yard.height.assign(size_t(along) * across, 0); yard.firm.assign(size_t(along) * across, 255);
  return yard.height.data();
}
API void sim_yard() { w->yard = &yard; }
API int sim_car() { engineNodes.clear(); return w->addCar(); }
API int sim_node(double x, double y, double z, double mass, double radius) { return w->addNode({x, y, z}, mass, radius); }
// What the nodes of a car weigh from now on, kg: written to the place that the first gives.
API float* sim_weights(int car) { static std::vector<float> kg; kg.resize(w->cars[car].endNode - w->cars[car].firstNode); return kg.data(); }
API void sim_weigh(int car) { w->weigh(car, sim_weights(car)); }
API void sim_shell(int node, double shell, double cover) { w->nodes[node].shell = shell; w->nodes[node].cover = cover; }
API void sim_triangle(int a, int b, int c) { w->addTriangle(a, b, c); }
API int sim_beam(int a, int b, double k, double c, double fy, double stretch) { return w->addBeam(a, b, k, c, fy, stretch); }
API void sim_box(double x, double y, double hx, double hy, double h, double yaw) { w->addBox(x, y, hx, hy, h, yaw); }
API void sim_block(double x, double y, double hx, double hy, double bottom, double top, double yaw) { w->addBlock(x, y, hx, hy, bottom, top, yaw); }
API void sim_slope(double steep) { w->slopeBlock(steep); }
// The newest block drives by itself: a train. Later, how far it is from where it was built, and its speed.
API int sim_mover() { return w->addMover(); }
API void sim_move(int mover, double x, double y, double lift, double vx, double vy, double vz) { w->setMover(mover, x, y, lift, {vx, vy, vz}); }
// The boom of a level crossing turns about one end; rad above level. Then: whether it is still whole.
API int sim_arm(int piece, double x, double y, double z, double yaw, double strength) { return w->addArm(piece, {x, y, z}, yaw, strength); }
API int sim_arm_turn(int arm, double angle) { w->setArm(arm, angle); return w->arms[arm].held; }
API int sim_strut(int a, int b, double k, double c, double preload, double travel, double stretch) {
  w->addStrut(a, b, k, c, preload, travel, stretch);
  return int(w->beams.size()) - 1;
}
API void sim_ramp(double x, double y, double len, double hw, double h, double yaw, double z, double deep) { w->addRamp(x, y, len, hw, h, yaw, z, deep); }
API void sim_wheel(int right, int left, int top, int bottom, int mountA, int mountB, double radius, double inertia,
                   double brake, int driven, int handbrake, int steerRod, double steerSign) {
  Wheel x{};
  x.right = right; x.left = left; x.top = top; x.bottom = bottom; x.mountA = mountA; x.mountB = mountB;
  x.radius = radius; x.inertia = inertia; x.brakeTorque = brake; x.driven = driven; x.handbrake = handbrake;
  x.steerRod = steerRod; x.steered = steerRod >= 0; x.steerSign = steerSign;
  w->addWheel(x);
}
API void sim_wheel_link(int wheel, int beam) { w->cars.back().wheels[wheel].links.push_back(beam); }
API void sim_part(int node, int part) { w->setPart(node, part); }
// The last car's part holds together like a body of its own: a truck's cab.
API void sim_hull(int part) { w->setHull(part); }
// The last car is this many times as stout as a passenger car, with this many times the power and grip in easy handling.
API void sim_heft(double heft, double power, double grip, double tail, double spare) { w->cars.back().spare = spare; w->cars.back().heft = heft; w->cars.back().power = power; w->cars.back().grip = grip; w->cars.back().tail = tail; }
API void sim_wear(int beam, double limit) { w->beams[beam].wear = limit; }
API void sim_joint(int beam, int joint) { w->beams[beam].joint = joint; }
API void sim_frame(int front, int back) { w->cars.back().frameFront = front; w->cars.back().frameBack = back; }
API void sim_engine_node(int node) { engineNodes.push_back(node); w->setEngine(engineNodes); }
// A trailer behind another car, see `Hitch` in world.h. Nodes are counted from the first of their own car.
API int sim_hitch(int front, int back, double strength, double rub, double lean, double leanCalm) {
  const int h = w->addHitch(front, back); Hitch& o = w->hitches[h]; o.strength = strength; o.rub = rub; o.lean = lean; o.leanCalm = leanCalm; return h;
}
API void sim_hitch_node(int hitch, int side, int node, double weight) { w->addHitchNode(hitch, side, node, weight); }
API void sim_hitch_clear(int hitch, int side, int node) { w->hitches[hitch].clear[side].push_back(node); }
API void sim_hitch_axis(int hitch, int side, int which, int node) { w->hitches[hitch].axes[side][which] = w->cars[w->hitches[hitch].car[side]].firstNode + node; }
API int sim_hitched(int hitch) { return w->hitches[hitch].held; }
API double sim_hitch_pull(int hitch) { return w->hitches[hitch].pull; }
// What lies first on a line: what (see `Met`), its number, the car and part it belongs to, the place, and the node there.
API double* sim_trace(double ax, double ay, double az, double bx, double by, double bz, int out) {
  static double r[9]; const Vec3 a{ax, ay, az}, b{bx, by, bz}; const World::Met m = w->trace(a, b, out); const Vec3 p = a + (b - a) * std::min(m.u, 1.0);
  int car = -1, part = -1, node = -1;
  if (m.what == 5) { const Triangle& t = w->triangles[m.index]; node = t.a; for (int i : {t.b, t.c}) if (length(w->pos[i] - p) < length(w->pos[node] - p)) node = i; for (size_t k = 0; k < w->cars.size(); k++) if (node >= w->cars[k].firstNode && node < w->cars[k].endNode) { car = int(k); node -= w->cars[k].firstNode; } part = w->partOf(t.a) - w->cars[car].body; }
  const double s[] = {double(m.what), double(m.index), double(car), double(part), p.x, p.y, p.z, double(node), 0}; std::copy(std::begin(s), std::end(s), r); return r;
}
// A cable of the first or second driver. First its two ends: `end` 0 at the winch, 1 at what it holds, 2 the bar below a tow truck's boom; nodes are counted from the first of their car.
API void sim_rope(int owner, double most, double strength) { Rope& r = w->newRope(owner); r.most = most; r.strength = strength; }
API void sim_rope_node(int owner, int end, int car, int node, double weight) { auto& e = end > 1 ? w->ropes[owner].bar : w->ropes[owner].end[end]; e.kind = 1; e.at.push_back({w->cars[car].firstNode + node, weight}); }
API void sim_rope_place(int owner, int end, int piece, double x, double y, double z) { w->placeRope(w->ropes[owner].end[end], piece, {x, y, z}); }
API void sim_rope_tie(int owner, double slack) { w->tieRope(w->ropes[owner], slack); }
API void sim_rope_drop(int owner) { if (owner < int(w->ropes.size())) w->ropes[owner].held = false; }
API void sim_rope_reel(int owner, double way) { if (owner < int(w->ropes.size())) w->ropes[owner].reel = way; }
// Whether it holds, when it snapped, both ends, its length, the pull in it, whether the winch can pull no harder, and how hard it could.
API double* sim_rope_state(int owner) {
  static double r[12]; for (double& v : r) v = 0; r[1] = -1; if (owner >= int(w->ropes.size())) return r;
  const Rope& o = w->ropes[owner]; const Vec3 a = o.held ? w->endOf(o.end[0]) : Vec3{}, b = o.held ? w->endOf(o.end[1]) : Vec3{};
  const double s[] = {double(o.held), o.brokeAt, a.x, a.y, a.z, b.x, b.y, b.z, o.length, o.pull, double(o.stalled), o.strength}; std::copy(std::begin(s), std::end(s), r); return r;
}
API void sim_long(double reach) { w->cars.back().reach = reach; }
API void sim_coast() { w->coasting = true; }
// Crash test center: every car glides until something hits it, and then brakes, or rolls on if `rolls`.
API void sim_each() { w->coasting = w->each = true; }
API void sim_rolls(int car, int on) { w->cars[car].rolls = on; }
API void sim_ice() { w->ice = true; }
API void sim_controls(int car, double gas, double brake, double steer, double hand) {
  Car& c = w->cars[car]; const bool news = c.manned && (gas != c.controls.gas || brake != c.controls.brake || steer != c.controls.steer || hand != c.controls.handbrake);
  c.controls = {gas, brake, steer, hand};
  if (gas > 0 || news) { if (c.asleep || news) c.stillFor = 0; c.asleep = false; }
}
API void sim_manned(int car) { w->cars[car].manned = true; }
API void sim_axles(int car, int way, double by, int low) { Controls& c = w->cars[car].controls; c.tailWay = way; c.tail = std::clamp(by, -1.0, 1.0); c.low = low; }
API void sim_tail_rod(int wheel, int beam) { w->cars.back().wheels[wheel].tailRod = beam; }
API void sim_boost(int car, int on) { w->cars[car].drive.more = on; }
API const char* sim_tune_names() { return kTuneNames; }
// One number of the car's tune, by its place in that list.
// Steering given as the angle of the front wheels, rad, instead of -1 to 1. Realistic driving only.
API void sim_by_angle(int car) { w->cars[car].byAngle = true; }
API void sim_tune(int car, int field, double v) { reinterpret_cast<double*>(&w->cars[car].tune)[field] = v; }
// How far a strut can move before it meets its stop, m.
// End stops of their own: how many times as stiff as usual, and their damping, N s/m.
API void sim_stop(int beam, double times, double damping) { w->beams[beam].stop = times; w->beams[beam].stopDamping = damping; }
API void sim_travel(int beam, double travel) { w->beams[beam].travel = travel; }
API void sim_ground(int kind) { w->ground = kind; }
// A tire shoved sideways past its limit lets go: police use it for a PIT, for as long as they push.
API void sim_shove(int car, double share) { w->cars[car].shoved = share; }
API void sim_brakes(int car, double power) { w->cars[car].brakePower = power; }
// Breakdowns of one car: on or off, and the beams around its radiator.
API void sim_suffers(int car, int on) { w->cars[car].suffers = on && !w->cars[car].tracked; }
// The last car is a tank: the parts of its left and right track.
API void sim_tracks(int left, int right) { Car& c = w->cars.back(); c.tracked = true; c.tracks[0].part = c.body + left; c.tracks[1].part = c.body + right; }
// A part of it that a motor turns around an axis, between two angles; then its beams, with both ends counted from that axis in the car's own axes.
API void sim_motor(int part, double x, double y, double z, double low, double high) { Motor m; m.axis = {x, y, z}; m.part = w->cars.back().body + part; m.low = low; m.high = high; w->cars.back().motors.push_back(m); }
API void sim_motor_beam(int beam, double ax, double ay, double az, double bx, double by, double bz) { const Vec3 a{ax, ay, az}, b{bx, by, bz}; w->cars.back().motors.back().beams.push_back({beam, a, b, length(a - b)}); }
API void sim_gun_nodes(int front, int back) { w->cars.back().gun.front = front; w->cars.back().gun.back = back; }
API void sim_stabilizer(int car, int on, int hold) { Gun& g = w->cars[car].gun; g.stable = on; g.hold = hold; }
API void sim_gun(int car, double turn, double lift, int fire, int kind) { Gun& g = w->cars[car].gun; g.turn = turn; g.lift = lift; g.fire = fire; g.kind = kind; }
API void sim_shoot(int kind, double x, double y, double z, double vx, double vy, double vz) { w->shoot(kind, {x, y, z}, {vx, vy, vz}); }  // for tests
// Of a tank: turret angle, gun angle, s until it is loaded, shell chosen, how far each track has run, whether each is broken, dead, and with `aim` what the gun points at (0: too far away) and where.
API double* sim_tank(int car, int aim) {
  const Car& c = w->cars[car]; static double out[16]; if (!c.tracked) return nullptr;
  Vec3 at{}; const int what = aim && c.gun.front >= 0 ? w->aimed(c, at).what : 0;
  double s[] = {c.motors.empty() ? 0 : c.motors[0].angle, c.motors.empty() ? 0 : c.motors[1].angle, c.gun.reload, double(c.gun.kind), c.tracks[0].way, c.tracks[1].way, double(c.tracks[0].broken), double(c.tracks[1].broken), double(c.dead), double(what), at.x, at.y, at.z, c.gun.want, c.gun.bearing};
  std::copy(std::begin(s), std::end(s), out); return out;
}
API int sim_shells() { return int(w->shells.size()); }
// Seven numbers per shell in the air: place, velocity, kind. Then eight per thing that shells have done: time, kind, place, way.
API double* sim_shell_list() { static std::vector<double> out; out.clear(); for (const Shell& s : w->shells) for (double v : {s.at.x, s.at.y, s.at.z, s.v.x, s.v.y, s.v.z, double(s.kind)}) out.push_back(v); out.push_back(0); return out.data(); }
API int sim_shots() { return int(w->shots.size()); }
API int sim_shot_count() { return w->shotCount; }  // ever
API double* sim_shot_list() { static std::vector<double> out; out.clear(); for (const Shot& s : w->shots) for (double v : {s.time, double(s.kind), s.at.x, s.at.y, s.at.z, s.way.x, s.way.y, s.way.z}) out.push_back(v); out.push_back(0); return out.data(); }
API int sim_hole_count() { return w->holeCount; }  // ever
API int sim_holes() { return int(w->holes.size()); }
// Of each 18 numbers. The triangle counts from the first of its car.
API double* sim_hole_list(int from) {
  static std::vector<double> out; out.clear();
  for (size_t i = size_t(from); i < w->holes.size(); i++) { const Hole& h = w->holes[i]; const int first = w->cars[h.car].firstTriangle;
    for (double v : {h.time, double(h.car), double(h.triangle - first), h.u, h.v, h.wayU, h.wayV, h.wayN, h.size, double(h.kind), h.at.x, h.at.y, h.at.z, h.born, h.from.x, h.from.y, h.from.z, 0.0}) out.push_back(v); }
  out.push_back(0); return out.data();
}
// Fuel: on or off, L the tank holds (kWh of a battery), work of a litre in J, how many times faster than real it is used up, and how much its metal bears. It starts full.
API void sim_fuel(int car, int on, double tank, double joule, double haste, double tough, int electric) {
  Car& c = w->cars[car]; if (c.tank != tank) c.fuel = tank;
  c.fuels = on && !c.tracked && tank > 0; c.tank = tank; c.joule = joule; c.haste = haste; c.tough = tough; c.electric = electric; c.work = 0; c.asleep = false; c.stillFor = 0;
}
// What a fire needs to know about a car: hole in the tank, m2, also of one that is not filled; L/s running out; L left (-1: no fuel wanted); degrees of the engine; whether it runs; height of its middle.
API double* sim_tinder(int car, double tough) {
  const Car& c = w->cars[car]; static double out[6]; out[0] = std::max(c.hole, w->tornTank(c, tough)); out[1] = c.fuels ? c.drips : 0; out[2] = c.fuels ? c.fuel : -1; out[3] = c.heat; out[4] = c.drive.health; out[5] = (w->pos[c.frameFront].z + w->pos[c.frameBack].z) * 0.5; return out;
}
// What a fire does to a car: how much of its engine is ruined, 0..1, which tires burst (bits), and how large the hole in its tank has become.
API void sim_sway(double hold, double mean) { w->swayHold = hold; w->swayMean = mean; }
API void sim_firmness(double times) { w->firmness = times; }
API void sim_burn(int car, double engine, int tires, double hole) {
  Car& c = w->cars[car]; c.burnt = std::max(c.burnt, engine); if (c.fuels) c.hole = std::max(c.hole, hole);
  for (size_t k = 0; k < c.wheels.size(); k++) if (tires >> k & 1 && c.wheels[k].air > 0) { c.wheels[k].air = std::max(0.0, c.wheels[k].air - 0.12); c.asleep = false; c.stillFor = 0; }  // called 20 times a second
}
API void sim_tank_beam(int car, int beam) { w->tankBeam(car, beam); }
API void sim_fill(int car, double rate) { Car& c = w->cars[car]; c.fills = rate; if (rate > 0) { c.asleep = false; c.stillFor = 0; } }  // L/s
API void sim_drain(int car, double left) { Car& c = w->cars[car]; c.fuel = std::clamp(left, 0.0, c.tank); c.asleep = false; c.stillFor = 0; }  // what is in it, at most what it holds
API void sim_cooler(int car, int beam) { w->cars[car].cooler.push_back(beam); }
API void sim_puncture(int car, int wheel) { w->cars[car].wheels[wheel].hiss = 1.6; }  // for tests
API void sim_push(int car, int on) { w->cars[car].pushing = on; }
API void sim_shift(int car, int up) { w->cars[car].shifts = up; }
// 0: the keys turn the front wheels, 1: they turn a steering wheel, 2: the steering is the position of that wheel.
API void sim_smooth(int car, int how) { w->cars[car].smooth = how > 0; w->cars[car].byHand = how > 1; }
API void sim_pole(double x, double y, double r) { w->addPole(x, y, r); }
/** The newest pole stands from there to there: it neither goes on through a bridge nor reaches into the sky. */
API void sim_pole_span(double bottom, double top) { w->spanPole(bottom, top); }
// Breakable obstacles: pieces, half their size in metres, and the bonds between them (b = -1: the ground), strength in N for each of four places at +-u +-v.
API int sim_piece(double x, double y, double z, double hx, double hy, double hz, double yaw, double mass, int round) { return w->addPiece({x, y, z}, {hx, hy, hz}, yaw, mass, round); }
API void sim_bond(int a, int b, double x, double y, double z, double ux, double uy, double uz, double vx, double vy, double vz, double strength) { w->addBond(a, b, {x, y, z}, {ux, uy, uz}, {vx, vy, vz}, strength); }
// ---- dummies and barriers, see dummy.cpp and web/src/dummies.ts. Longer lists of numbers are left in sim_args first.
static double args[64];
static const Vec3 at3(int i) { return {args[i], args[i + 1], args[i + 2]}; }
API double* sim_args() { return args; }
// Everything added from here on, up to the next call, is one group that stands beside the road and sleeps until a car comes near.
API void sim_group() { Group g; g.piece = g.endPiece = int(w->pieces.size()); g.bond = g.endBond = int(w->bonds.size()); g.joint = g.endJoint = int(w->joints.size()); w->groups.push_back(g); }
// Tilts a piece about its own x axis, and says how high the ground is where it stands.
API void sim_stand(int piece, double tilt, double ground) { w->standPiece(piece, tilt, ground); }
// Of the pieces in groups that have ever moved: number, place, turn. The count comes first.
API float* sim_stirred() {
  static std::vector<float> out; out.assign(1, 0);
  for (const Group& g : w->groups) if (g.stirred) for (int i = g.piece; i < g.endPiece; i++) { const Piece& p = w->pieces[i]; out[0]++; for (double v : {double(i - w->groups[0].piece), p.at.x, p.at.y, p.at.z, p.turn[0], p.turn[1], p.turn[2], p.turn[3]}) out.push_back(float(v)); }
  return out.data();
}
API int sim_body(int form) { return w->addBody(at3(0), args + 3, at3(7), args[10], form); }           // place, turn, half, mass
API void sim_ball(int piece, double x, double y, double z, double radius, double flesh) { w->addBall(piece, {x, y, z}, radius, flesh); }
API void sim_form(int piece, int form, int ends) { w->setForm(piece, form, ends); }
// How b is turned against a: rails that follow a bend are not bent by it.
static void turnBetween(const double* a, const double* b, double* o) {
  o[0] = a[3] * b[0] - a[0] * b[3] - a[1] * b[2] + a[2] * b[1]; o[1] = a[3] * b[1] - a[1] * b[3] - a[2] * b[0] + a[0] * b[2];
  o[2] = a[3] * b[2] - a[2] * b[3] - a[0] * b[1] + a[1] * b[0]; o[3] = a[3] * b[3] + a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
// Places on both, then for metal: stiffness, yield, snap, strength, direction and stiffness along; else 3 x (soft, lo, hi, set), stop, damp, rub, ribs, their damping and most.
API int sim_link(int a, int b, int metal) {
  Joint j; j.a = a; j.b = b; j.metal = metal; j.onA = at3(0); j.onB = at3(3); const double* q = args + 6;
  if (metal) { j.stiff = q[0]; j.yield = q[1]; j.snap = q[2]; j.strength = q[3]; j.along = at3(10); j.kAlong = q[7]; if (a < 0) for (int k = 0; k < 4; k++) j.rest[k] = w->pieces[b].turn[k]; else if (!w->groups.empty()) turnBetween(w->pieces[a].turn, w->pieces[b].turn, j.rest); }
  else { for (int k = 0; k < 3; k++) { j.soft[k] = q[k * 4]; j.lo[k] = q[k * 4 + 1]; j.hi[k] = q[k * 4 + 2]; j.set[k] = q[k * 4 + 3]; } j.stop = q[12]; j.damp = q[13]; j.rub = q[14]; j.ribs = q[15]; j.ribsDamp = q[16]; j.ribsMost = q[17]; }
  w->joints.push_back(j); return int(w->joints.size()) - 1;
}
API int sim_carrier(int car, int tall) { Carrier c; c.car = car; c.tall = tall; w->carriers.push_back(c); return int(w->carriers.size()) - 1; }
API void sim_carrier_node(int carrier, int node, double x, double y, double z) { Carrier& c = w->carriers[carrier]; c.nodes.push_back(w->cars[c.car].firstNode + node); c.rest.push_back({x, y, z}); }
// Place, way out, a direction along it, half its size that way and across, stiffness, yield, travel.
API int sim_plate(int carrier, int mask) { Plate s; s.carrier = carrier; s.mask = mask; s.at = at3(0); s.out = unit(at3(3)); s.v = unit(cross(s.out, at3(6))); s.u = cross(s.v, s.out); s.wide = args[9]; s.high = args[10]; s.k = args[11]; s.yield = args[12]; s.travel = args[13]; w->plates.push_back(s); return int(w->plates.size()) - 1; }
// The last `count` pieces are one dummy. Sitting: in a car, on a carrier, within lo and hi.
API int sim_dummy(int count, int car, int carrier, int front, int armed) {
  Dummy d; d.count = count; d.first = int(w->pieces.size()) - count; d.car = car; d.carrier = carrier; d.inside = car >= 0; d.front = front; d.armed = armed; d.lo = at3(0); d.hi = at3(3);
  for (int i = d.first; i < d.first + count; i++) w->pieces[i].dummy = int(w->dummies.size());
  w->dummies.push_back(d); return int(w->dummies.size()) - 1;
}
API void sim_dummy_plate(int plate) { w->dummies.back().plates.push_back(plate); }
API void sim_belt(double k, double limit, double most) { Belt b; b.k = k; b.limit = limit; b.most = most; w->dummies.back().belts.push_back(b); }
API void sim_belt_spot(int on, int body, double x, double y, double z) { w->dummies.back().belts.back().way.push_back({on, bool(body), {x, y, z}}); }
API void sim_bag(int carrier) { Bag& b = w->dummies.back().bag; b.carrier = carrier; b.at = at3(0); b.out = unit(at3(3)); b.radius = args[6]; b.thick = args[7]; }
// Place, to which side it opens (1: left), half its length and height, how thick it may get, stiffness.
API void sim_side_bag(int piece, int mask, int form) { SideBag b; b.piece = piece; b.mask = mask; b.form = SideBag::Form(form); b.at = b.start = at3(0); b.side = args[3]; b.out = {0, b.side, 0}; b.wide = args[4]; b.high = args[5]; b.most = args[6]; b.k = args[7]; w->dummies.back().sides.push_back(b); }
API void sim_tape(int carrier) { w->dummies.back().wheel = carrier; }
API int sim_pane(int car, int wind) { Pane p; p.car = car; p.wind = wind; w->panes.push_back(p); return int(w->panes.size()) - 1; }
API void sim_pane_triangle(int pane, int triangle) { w->paneOf.resize(w->triangles.size(), -1); w->paneOf[triangle] = pane; }
API int sim_triangles() { return int(w->triangles.size()); }
API int sim_pane_open(int pane) { return w->panes[pane].open ? 2 : w->panes[pane].crushed > 0; } // 1: cracked
API void sim_hold(int piece, double x, double y, double z) { w->hold(piece, {x, y, z}); }  // for tests: gives it this speed
API double* sim_link_read(int j) { const Joint& q = w->joints[j]; static double o[10]; const double v[] = {q.f.x, q.f.y, q.f.z, q.m.x, q.m.y, q.m.z, q.give, q.bent, double(q.held), 0}; std::copy(v, v + 10, o); return o; }
// Of each dummy: place and turn of its 15 pieces, 5 points of the shoulder belt and 4 of the lap belt, the airbag (place, way out, radius, thickness), what its instruments say, and the three bags at its sides (place, way in, way ahead, half its length and height, thickness).
API float* sim_dummies() {
  static std::vector<float> o; o.clear(); auto put = [&](Vec3 v) { o.push_back(float(v.x)); o.push_back(float(v.y)); o.push_back(float(v.z)); };
  for (const Dummy& d : w->dummies) {
    for (int i = d.first; i < d.first + d.count; i++) { const Piece& p = w->pieces[i]; put(p.at); for (double t : p.turn) o.push_back(float(t)); }
    for (size_t b = 0; b < 2; b++) for (size_t k = 0; k < (b ? 4 : 5); k++) {
      if (b >= d.belts.size()) { put({}); continue; }
      const Spot3& s = d.belts[b].way[k]; if (s.body) { const Piece& p = w->pieces[d.first + s.on]; put(p.at + p.axis[0] * s.at.x + p.axis[1] * s.at.y + p.axis[2] * s.at.z); } else { const Carrier& c = w->carriers[s.on]; const Vec3 l = s.at - c.restAt; put(c.at + c.axis[0] * l.x + c.axis[1] * l.y + c.axis[2] * l.z); }
    }
    if (d.bag.carrier >= 0 && d.inside) { const Carrier& c = w->carriers[d.bag.carrier]; const Vec3 l = d.bag.at - c.restAt; put(c.at + c.axis[0] * l.x + c.axis[1] * l.y + c.axis[2] * l.z); put(c.axis[0] * d.bag.out.x + c.axis[1] * d.bag.out.y + c.axis[2] * d.bag.out.z); o.push_back(float(d.bag.radius * std::sqrt(d.bag.full))); o.push_back(float(d.bag.thick * d.bag.full)); }
    else { put({}); put({}); o.push_back(0); o.push_back(0); }
    for (double v : d.read) o.push_back(float(v));
    for (size_t k = 0; k < 3; k++) {
      if (k >= d.sides.size() || !d.inside || d.sides[k].full <= 0) { o.insert(o.end(), 12, 0.f); continue; }
      const SideBag& b = d.sides[k]; const Carrier& c = w->carriers[d.carrier]; const Vec3 l = b.at - c.restAt; auto turn = [&](Vec3 v) { return c.axis[0] * v.x + c.axis[1] * v.y + c.axis[2] * v.z; };
      const double open = std::sqrt(b.full); put(c.at + turn(l)); put(turn(b.out)); put(turn(b.along)); o.push_back(float(b.wide * (0.5 + 0.5 * open))); o.push_back(float(b.high * open)); o.push_back(float(b.thick * b.full));
    }
  }
  return o.data();
}
// place and turn (quaternion x y z w) of each piece, float32
API float* sim_pieces() {
  static std::vector<float> out;
  out.clear();
  for (const Piece& p : w->pieces) for (double v : {p.at.x, p.at.y, p.at.z, p.turn[0], p.turn[1], p.turn[2], p.turn[3]}) out.push_back(float(v));
  out.push_back(0);
  return out.data();
}
API int sim_torn() { return w->torn; }
API double sim_time() { return w->time; }
API int sim_moving() { int n = 0; for (const Piece& p : w->pieces) n += !p.asleep; return n; }
API void sim_velocity(int car, double vx, double vy, double vz) { w->setVelocity(car, {vx, vy, vz}); }
API void sim_toss_engine(int car, double x, double y, double z, double vx, double vy, double vz) { w->tossEngine(car, {x, y, z}, {vx, vy, vz}); }
API void sim_tumble(int car, double wx, double wy) { w->setTumble(car, {wx, wy, 0}); }
// Traffic: fill in xyz per node, then place the car there.
API float* sim_spot(int car) { static std::vector<float> at; at.resize((w->cars[car].endNode - w->cars[car].firstNode) * 3); return at.data(); }
API void sim_place(int car, double vx, double vy, double vz, double yaw) { w->place(car, sim_spot(car), {vx, vy, vz}, yaw); }
// This beam bears so many times as much from now on, and gives `hold` times as far before it tears, until its car is put somewhere as good as new.
API void sim_firm(int beam, double times, double hold) { w->firm(beam, times, hold); }
API void sim_away(int car) { w->putAway(car); }
// The lasting harm on a car: `sim_keep` fills a list with it, and `sim_place_kept` puts a car into the world with what is in that list now. See kept.cpp.
static std::vector<float>& kept(int car) { static std::vector<float> l; l.resize(size_t(w->keptSize(car))); return l; }
API int sim_kept_size(int car) { return w->keptSize(car); }
API float* sim_kept(int car) { return kept(car).data(); }
API float* sim_keep(int car) { auto& l = kept(car); w->keep(car, l.data()); return l.data(); }
API void sim_place_kept(int car, double yaw) { w->place(car, sim_spot(car), {}, yaw, kept(car).data()); }
// front and back of the frame, velocity, how upright, touched, peak g, broken beams, asleep, time of the first hit, speed then, most change of velocity by hits, g of the hit going on
API double* sim_where(int car) {
  const Car& c = w->cars[car];
  Vec3 f = w->pos[c.frameFront], b = w->pos[c.frameBack], v = (w->vel[c.frameFront] + w->vel[c.frameBack]) * 0.5;
  Vec3 left = w->pos[c.wheels[0].mountA] - w->pos[c.wheels[1].mountA], up = cross(f - b, left);  // of the body: a bent wheel does not turn it over
  static double out[18];
  double s[] = {f.x, f.y, f.z, b.x, b.y, b.z, v.x, v.y, v.z, up.z / std::max(length(up), 1e-9), double(c.touched), c.peakG, double(c.broken), double(c.asleep), c.touchedAt, length(c.before), c.change, length(c.filtered) / (c.mass * 9.81)};
  std::copy(std::begin(s), std::end(s), out);
  return out;
}
API float* sim_angles(int car) { static float a[4]; for (int k = 0; k < 4; k++) a[k] = float(w->cars[car].wheels[k % w->cars[car].wheels.size()].angle); return a; }
// How fast each tire slides over hard ground, m/s: what leaves marks.
API float* sim_skids(int car) { static float a[4]; const Car& c = w->cars[car]; for (int k = 0; k < 4; k++) a[k] = c.tracked ? 0 : float(c.wheels[k % c.wheels.size()].skid); return a; }
// The forces at work on a car, for display: centre of mass, velocity, turning speed (all three xyz, along the car's own axes for the
// turning: roll, pitch, yaw), acceleration without gravity is left to the page, clutch, brake temperatures and 20 numbers per wheel.
API double* sim_forces(int car) {
  const Car& c = w->cars[car];
  static double out[100];
  int n = 0;
  auto add = [&](Vec3 v) { out[n++] = v.x; out[n++] = v.y; out[n++] = v.z; };
  Vec3 at{}, go{};
  for (int i = c.firstNode; i < c.endNode; i++) { at = at + w->pos[i] * w->nodes[i].mass; go = go + w->vel[i] * w->nodes[i].mass; }
  at = at * (1 / c.mass); go = go * (1 / c.mass);
  // Turning speed from the angular momentum of the frame and the four suspension mounts, which move as one while the car is whole.
  const Vec3 ahead = unit(w->pos[c.frameFront] - w->pos[c.frameBack]), along = w->vel[c.frameFront] - w->vel[c.frameBack];
  const Vec3 wide = w->pos[c.wheels[0].mountA] - w->pos[c.wheels[1].mountA], left = unit(wide - ahead * dot(wide, ahead)), up = cross(ahead, left);
  const double reach = length(w->pos[c.frameFront] - w->pos[c.frameBack]);
  add(at); add(go);
  add({dot(w->vel[c.wheels[0].mountA] - w->vel[c.wheels[1].mountA], up) / length(wide), -dot(along, up) / reach, dot(along, left) / reach});
  add(ahead); add(left);
  out[n++] = c.drive.grab;
  for (int k = 0; k < 4; k++) {
    const Wheel& q = c.wheels[k];
    const Beam* b = q.strut < 0 ? nullptr : &w->beams[q.strut];
    double pressed = 0, push = 0;
    if (b && b->alive) { pressed = b->originalLength - length(w->pos[b->b] - w->pos[b->a]); push = c.tune.real > 0 ? q.strutForce : b->stiffness * (b->restLength - b->originalLength + pressed); }
    add(q.touch); add(q.normal); add(q.forward);
    for (double v : {q.load, q.along, q.across, q.slip, q.slipAngle, q.spin * q.radius, pressed, push, q.heat, double(b && b->alive), dot(unit(w->pos[q.left] - w->pos[q.right]), q.normal)}) out[n++] = v;
  }
  return out;
}
// What hits do to a car, for display. In N, 6 sides each (front, rear, left, right, roof, underneath): 0 now, 6 the hardest of the last hit; 12 together now, 13 the hardest;
// 14 when the last hit began, 15 when it was last felt, 16 change of velocity m/s, 17 mass, 18 push now, 21 where, 24 the hardest push, 27 where that was, 30 hits so far.
API double* sim_impact(int car) {
  const Car& c = w->cars[car]; const Impact& m = c.felt;
  static double out[32]; int n = 0;
  for (double v : m.side) out[n++] = v;
  for (double v : m.sidePeak) out[n++] = v;
  for (double v : {length(m.push), m.peak, m.from, m.last, m.change, c.mass}) out[n++] = v;
  Vec3 a = unit(w->pos[c.frameFront] - w->pos[c.frameBack]), wide = w->pos[c.wheels[0].mountA] - w->pos[c.wheels[1].mountA], l = unit(wide - a * dot(wide, a)), u = cross(a, l);
  auto world = [&](Vec3 v) { return a * v.x + l * v.y + u * v.z; };
  for (Vec3 v : {m.push, m.at, world(m.peakPush), world(m.peakAt) + (w->pos[c.frameFront] + w->pos[c.frameBack]) * 0.5}) { out[n++] = v.x; out[n++] = v.y; out[n++] = v.z; }
  out[n++] = m.hits;
  return out;
}
API void sim_start() { w->start(); }
API void sim_step(double dt, int n) { while (n-- > 0) w->step(dt); }
API double sim_max_frequency() { return w->maxFrequency(); }

// xyz per node, float32. Only the nodes from `from` up to `to` are brought up to date: the park holds 22 cars, and most are not shown.
API float* sim_positions(int from, int to) {
  outPos.resize(w->pos.size() * 3);
  for (int i = from; i < to; i++) {
    outPos[i * 3] = float(w->pos[i].x); outPos[i * 3 + 1] = float(w->pos[i].y); outPos[i * 3 + 2] = float(w->pos[i].z);
  }
  return outPos.data();
}
// permanent strain per beam, or -1 if broken. Only of the beams from `from` up to `to`.
API float* sim_strain(int from, int to) {
  outStrain.resize(w->beams.size());
  for (int i = from; i < to; i++) outStrain[i] = w->beams[i].alive ? float(w->strainOf(i)) : -1;
  return outStrain.data();
}
// one state per part: 0 fixed, 1 loose, 2 off
API int* sim_parts() {
  outParts.clear();
  for (const Part& p : w->parts) outParts.push_back(int(p.state));
  return outParts.data();
}
// 1 while a car is asleep: its positions are not changing
API int sim_asleep(int car) { return w->cars[car].asleep; }
// order must match STATS in web/src/sim.ts. `all`: also what has to be summed up over everything there is, which takes a while: kinetic and stored energy, the
// error and the total momentum. Otherwise these stay 0.
// Seen from one car: the numbers that are about a single car are this one's.
API double* sim_stats(int all, int mine_) {
  Energy e = all ? w->energy() : w->spent();
  auto momentum = [](const Car& c) {
    Vec3 p{};
    for (int i = c.firstNode; i < c.endNode; i++) p = p + w->vel[i] * w->nodes[i].mass;
    return p;
  };
  const Car& car = w->cars[mine_]; auto pair = [&](int k) -> const Car& { return w->cars[k == 0 ? mine_ : k == mine_ ? 0 : k]; };
  Vec3 total{}, mine = momentum(car) * (1 / car.mass);
  if (all) for (const Car& c : w->cars) total = total + momentum(c);
  double skid = 0;  // how hard the worst tire slides, m/s
  for (const Car& c : w->cars) if (Vec3 d = w->pos[c.frameFront] - w->pos[car.frameFront]; w->each || dot(d, d) < 3600) for (const Wheel& q : c.wheels) skid = std::max(skid, q.skid);
  const int broken = car.broken + (w->cars.size() > 1 ? w->cars[1].broken : 0), everywhere = w->brokenBeams;  // not traffic
  double s[] = {w->time, w->impactTime, car.peakG, double(w->each ? everywhere : broken), mine.x, mine.y, e.start + e.work, e.kinetic,
                e.elastic + e.contact + e.gravity, e.plastic, e.damping + e.tires + e.brakes + e.drag, e.fracture, e.friction,
                all ? e.error() : 0, car.forwardSpeed, car.drive.rpm, double(car.drive.gear), car.drive.health, total.x, total.y, skid, car.wheel, car.heat, car.water, car.leak, car.cooked};
  int n = 0;
  for (double v : s) stats[n++] = v;
  for (int k = 0; k < 8; k++) stats[n++] = k / 4 < int(w->cars.size()) && k % 4 < int(pair(k / 4).wheels.size()) ? pair(k / 4).wheels[k % 4].angle : 0;
  for (int k = 0; k < 4; k++) stats[n++] = k < int(car.wheels.size()) ? car.wheels[k].air : 1;
  for (int k = 0; k < 4; k++) stats[n++] = k < int(car.wheels.size()) ? car.wheels[k].askew * 57.3 : 0;
  stats[n++] = car.drive.boost;
  stats[n++] = car.drive.charge; stats[n++] = car.drive.motor / 1000; stats[n++] = car.drive.bottle;
  stats[n++] = car.fuels ? car.fuel : -1; stats[n++] = car.drips; stats[n++] = car.sips;
  return stats;
}
