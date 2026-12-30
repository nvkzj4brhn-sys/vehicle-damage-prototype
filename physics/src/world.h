// Node-beam world: point masses joined by springs that bend permanently and break.
// No graphics, no I/O. Units are SI; z is up; the car faces +x.
#pragma once
#include <atomic>
#include <algorithm>
#include <array>
#include <cmath>
#include <utility>
#include <unordered_map>
#include <vector>

#include "tune.h"

struct Vec3 { double x = 0, y = 0, z = 0; };
inline Vec3 operator-(Vec3 a, Vec3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline Vec3 operator+(Vec3 a, Vec3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline Vec3 operator*(Vec3 a, double s) { return {a.x * s, a.y * s, a.z * s}; }
inline Vec3 cross(Vec3 a, Vec3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline double dot(Vec3 a, Vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline double length(Vec3 a) { return std::sqrt(dot(a, a)); }
inline Vec3 unit(Vec3 a) { double l = length(a); return l > 1e-12 ? a * (1 / l) : Vec3{}; }

struct Node {
  double mass;
  double radius;     // clearance kept between the node and the ground
  double shell = 0;  // how far the visible skin lies outside the node: obstacles are met there
  double cover = 0;  // the same for other cars: more at the nose and tail, where the skin stands far out
  bool buckled = false;  // see World::buckle
  int axle = -1;     // for the outer end of an axle, which carries the tire: the other end
};

struct Beam {
  int a, b;
  double originalLength, restLength;
  double stiffness, damping, yieldForce, maxStretch;
  double strain = 0;  // accumulated permanent strain
  bool alive = true;
  double travel = 0;     // suspension struts: free movement either way before the bump stops; 0 = plain beam
  double stop = 0, stopDamping = 0;  // end stops of a suspension type of its own: how many times as stiff, and what they swallow, N s/m
  double actuation = 0;  // steering rods: commanded change of length
  double wear = 1e9;     // breaks once this much permanent strain has built up, whether stretched or crushed
  int joint = -1;        // hinge, latch or mount: when one of its beams breaks, the whole joint lets go
};

// Four numbers at once. Plain C++ to the compiler, which uses the processor's vector instructions where it may, see physics/build.sh.
typedef float f4 __attribute__((vector_size(16)));

// Four ordinary beams side by side, holding just what every step needs. Their `restLength` and `strain` live here while the
// simulation runs; `Beam` has the rest. Broken beams stay in place without any strength.
struct Quad {
  int a[4], b[4];
  f4 stiffness, rest, damping, drag, yield, longest, crushed;   // read every step
  f4 strain, wear, softness, perLength, squash, bears; int beam[4];    // only while it bends or is crushed
};

// Solid with flat faces standing on the ground (wall, block, ramp). A point is inside when dot(n, p) < d for all faces.
struct Face { Vec3 n; double d; };
struct Box { Vec3 lo, hi; };  // axis-aligned bounds
struct Solid { std::vector<Face> faces; bool isRamp; Box bounds{}; int mover = -1; };  // mover: its number among those that drive
struct Pole { double x, y, radius, height = 1e9, bottom = -1e9, vx = 0, vy = 0; };
// A stretch of a bridge: its middle from a to b, and how far it reaches to the left (hi) and right (lo, below 0). The rest is worked out from those.
struct Deck { Vec3 a, b; double lo, hi, under; double length = 0, steepA = 0, steepB = 0; Vec3 way{}; };
// A box that drives by itself, such as a train: nothing holds it up. And the boom of a level crossing.
struct Mover { int solid = 0, post = 0; Vec3 v{}, moved{}; };
struct Arm { int piece; Vec3 pivot; double yaw, angle, strength; bool held; };
// Numbers of many things by where they are.
constexpr int kMany = 400;  // solids or groups: from there on they are looked up by place
struct Squares {
  static constexpr double kSize = 24;
  std::unordered_map<long long, std::vector<int>> at;
  static long long key(int i, int j) { return (long long)(i) * 0x100000 + j; }
  void put(int id, double x0, double y0, double x1, double y1);
  void gather(const Box& b, double more, std::vector<int>& to) const;
  static void once(std::vector<int>& l);  // in order, each one time
};

// Hilly ground: heights on a square grid with flat triangles in between, exactly as drawn (see groundAt in web/src/land.ts).
struct Terrain {
  int side = 0, rows = 0; double cell = 1, half = 0;   // corners along x and along y, their distance, and half the whole width
  double left = 0, low = 0;                  // where the first corner is
  std::vector<float> height;
  std::vector<unsigned char> firm;           // 255 asphalt ... 40 grass
  int treeSide = 0; double treeCell = 1;
  std::vector<float> trees;                  // at most one per square: x, y, trunk radius; 0 = none
  double water = -1e9;
  struct Spot { double height; Vec3 up; double firm; };
  Spot at(double x, double y) const;
  Spot smoothAt(double x, double y) const;  // the same ground without the edges of its triangles, for wheels to roll on
  double highest(double x0, double y0, double x1, double y1) const;
  // For a city, see city.cpp: squares with a height every 25 cm on top of these, 128 + height if one is all level, else 256 + its number; and bridges.
  int fineSide = 0, fineCount = 0; double fineTile = 8, fineUnit = 0.002; std::vector<unsigned short> fineMap; std::vector<signed char> fineCells; std::vector<float> fineTop;
  std::vector<Deck> decks; int deckSide = 0; std::vector<int> deckStart, deckList;
  std::vector<Terrain> patches;  // finer ground in some places instead of this one, with rocks and ledges; they do not overlap
  // Which of them may lie in each square of 64 m: -1 none, -2 several, or its number.
  static constexpr double kPatchCell = 64; static constexpr int kPatchSide = 64; std::vector<short> patchMap;
  // Other lands beside this one, each with its own grid of the same width; their trees are given in the numbers of the world. Only the first land has some.
  std::vector<Terrain> beyond;
  const Terrain& here(double x, double y) const { for (const Terrain& t : beyond) if (t.covers(x, y, 0)) return t; return *this; }
  bool edge(double x, double y) const { return x < left + 3 || y < low + 3 || x > left + (side - 1) * cell - 3 || y > low + (rows - 1) * cell - 3; }
  Spot across(double x, double y) const;  // smoothAt where two lands meet
  void mapPatch() {
    const int k = int(patches.size()) - 1; const Terrain& p = patches[k]; if (!k) patchMap.assign(size_t(kPatchSide) * kPatchSide, -1);
    const auto to = [](double v, double from) { return std::clamp(int((v - from) / kPatchCell), 0, kPatchSide - 1); };
    for (int j = to(p.low, low); j <= to(p.low + (p.rows - 1) * p.cell, low); j++) for (int i = to(p.left, left); i <= to(p.left + (p.side - 1) * p.cell, left); i++) { short& m = patchMap[size_t(j) * kPatchSide + i]; m = m == -1 ? short(k) : short(-2); }
  }
  const Terrain* patchAt(double x, double y) const {
    const int i = int((x - left) / kPatchCell), j = int((y - low) / kPatchCell);
    if (i >= 0 && j >= 0 && i < kPatchSide && j < kPatchSide) { const int k = patchMap[size_t(j) * kPatchSide + i]; if (k == -1) return nullptr; if (k >= 0) return patches[k].covers(x, y, 0) ? &patches[k] : nullptr; }
    for (const Terrain& p : patches) if (p.covers(x, y, 0)) return &p; return nullptr;
  }
  void finish();
  double fineAt(double x, double y, double& sx, double& sy) const;
  bool uneven(double x, double y, double r) const;
  bool onDeck(double x, double y, double z, Spot& s) const;
  Spot cityAt(double x, double y, double z, bool smooth) const;
  double cityTop(double x0, double y0, double x1, double y1) const;
  // The ground for something at height z: a bridge only if that is not above it.
  Spot at(double x, double y, double z) const { if (!beyond.empty()) if (const Terrain& t = here(x, y); &t != this) return t.at(x, y, z); if (fineSide) return cityAt(x, y, z, false); if (!patches.empty()) if (const Terrain* p = patchAt(x, y)) return p->at(x, y); return at(x, y); }
  Spot smoothAt(double x, double y, double z) const { if (!beyond.empty()) { const Terrain& t = here(x, y); if (t.edge(x, y)) return across(x, y); if (&t != this) return t.smoothAt(x, y, z); } if (fineSide) return cityAt(x, y, z, true); if (!patches.empty()) if (const Terrain* p = patchAt(x, y)) return p->smoothAt(x, y); return smoothAt(x, y); }
  double top(double x0, double y0, double x1, double y1) const {
    if (beyond.empty()) return topHere(x0, y0, x1, y1);
    const auto meets = [&](const Terrain& t) { return x1 > t.left && y1 > t.low && x0 < t.left + (t.side - 1) * t.cell && y0 < t.low + (t.rows - 1) * t.cell; };
    double most = -1e9; for (const Terrain& t : beyond) if (meets(t)) most = std::max(most, t.topHere(x0, y0, x1, y1)); return most < -1e8 || meets(*this) ? std::max(most, topHere(x0, y0, x1, y1)) : most;
  }
  double topHere(double x0, double y0, double x1, double y1) const { if (fineSide) return cityTop(x0, y0, x1, y1); double most = highest(x0, y0, x1, y1); for (const Terrain& p : patches) if (x1 > p.left && y1 > p.low && x0 < p.left + (p.side - 1) * p.cell && y0 < p.low + (p.rows - 1) * p.cell) most = std::max(most, p.highest(x0, y0, x1, y1)); return most; }
  bool covers(double x, double y, double more) const { return x > left - more && y > low - more && x < left + (side - 1) * cell + more && y < low + (rows - 1) * cell + more; }
};
// Mud and sand: how deep it can be pressed, and how far it has been, every 10 cm, in tiles that are made where a wheel comes along. See soft.cpp.
struct Soft {
  static constexpr double kCell = 0.1; static constexpr int kTile = 40, kMany = 544, kSide = kTile * kMany;
  struct Kind { double depth = 0; bool mud = false; };
  double left = 0, low = 0, cell = 0.5; int side = 0, block = 64, many = 0; std::vector<short> blocks; std::vector<unsigned char> deep;  // cm; 100 more for mud; in blocks, of which only those exist that are needed
  std::vector<int> map = std::vector<int>(size_t(kMany) * kMany, -1); std::vector<std::array<short, kTile * kTile>> tiles;  // half millimetres down; less than 0: heaped up
  std::vector<unsigned short> news;  // since they were last asked for: column, row, depth + 32768
  void clear();
  Kind at(double x, double y) const;
  short cellAt(int i, int j) const;
  double press(double x, double y) const;
  bool around(double x, double y, double r) const;  // whether any of it may lie there, or has been pressed
  bool near(double x, double y, double r) const;  // whether anything was pressed around there
  void stamp(double x, double y, Vec3 way, double half, double depth);
};
struct Triangle { int a, b, c; f4 lo{}, hi{}; Vec3 facing{}; double size = 0; };  // piece of a car's outer surface, front side out

struct Energy {  // joules
  double start = 0, work = 0,  // work = energy added by the engine and steering
         kinetic = 0, elastic = 0, contact = 0, gravity = 0;
  double plastic = 0, damping = 0, fracture = 0, friction = 0, tires = 0, brakes = 0, drag = 0;
  void add(const Energy& o) { work += o.work; kinetic += o.kinetic; elastic += o.elastic; contact += o.contact; gravity += o.gravity; plastic += o.plastic; damping += o.damping; fracture += o.fracture; friction += o.friction; tires += o.tires; brakes += o.brakes; drag += o.drag; }
  double error() const {
    return start + work - (kinetic + elastic + contact + gravity + plastic + damping + fracture + friction +
                           tires + brakes + drag);
  }
};

struct Wheel {
  int right, left;        // axle nodes; the axle points from right to left, so forward rolling is positive spin
  int top, bottom;        // upright nodes that carry the brake torque
  int mountA, mountB;     // chassis nodes that carry the drive torque
  double radius, inertia, brakeTorque;
  bool driven, steered, handbrake;
  int steerRod = -1;      // beam that turns the wheel
  int tailRod = -1;       // the same for a rear wheel, where those can be steered too; `steered` still means a front wheel
  double steerSign = 1;
  std::vector<int> links; // suspension beams; the wheel is off once none is left
  double spin = 0, angle = 0;
  double slipLong = 0, slipLat = 0;  // tread deflection, m
  double padTwist = 0;                // brake pad spring, rad
  double most = 0;                   // N m, brake torque that uses all the grip it has without `brakePower`
  double braked = 0, bite = 0;       // how far the foot brake is pressed while driving, 0..1, and the share of the extra grip that brings
  double load = 0, slip = 0;         // last normal force (N) and slip ratio, for ABS and traction control
  int strut = -1;                     // its spring
  double prop = 0;                    // driving force that its leaning arms pass on to the body, N
  double pressed = 0, strutForce = 0;  // how far the spring is pressed in from ride height, m, and what it pushes with, N
  double valve = 1, heat = 20;        // how much the ABS lets through; brake disc, degrees Celsius
  double holding = 0, bearing = 0;    // braking force and load as the ABS sees them: without the wheel's own shaking, N
  double along = 0, across = 0, slipAngle = 0;  // tire forces, N, and slip angle, rad
  Vec3 touch{}, normal{0, 0, 1}, forward{1, 0, 0};
  Surface ground{};
  double skid = 0;                   // sliding speed of the loaded tread, m/s, for the sound
  double askew = 0;                  // rad it points away from where it should, however the metal around it is bent
  double sunk = 0, haul = 0, slid = 0, broad = 0.2; double caked = 0, dusty = 0; bool mired = false, muddy = false;  // in soft ground: how deep, m; the force that holds it back, N; how fast its tread slides lengthwise, m/s; its tire's width, m; how full of mud its tread is, and of sand, 0 to 1; more than a print, and in mud
  double printX = 1e9, printY = 1e9, printed = 0;  // where it last pressed the ground, and how deep
  double air = 1, hiss = 0;          // of the tire: 1 full, 0 flat; and how fast it goes, 1/s
};

// A group of nodes that holds together: a car's body, or something that can come off it.
enum class PartState { fixed, loose, off };
struct Part {
  int car = 0;
  bool isBody = false, isWheel = false, isBlock = false;  // a block: the engine, solid metal
  bool fitted = false;            // a turret, gun or track: never touches its own vehicle while it is on it
  bool isHull = false;            // a truck's cab: comes off like a part, but is a box like a car's body, not a sheet of metal
  bool solid() const { return isBody || isHull; }
  double wheelReach = 0;          // how far its tire reaches from the end of the axle
  PartState state = PartState::fixed;
  std::vector<int> nodes, links;  // links = beams to other parts
  std::vector<int> surface, whole;  // triangles; all of them, once a shell has torn some apart
  Box bounds{};
  double groundTop = 1e9;         // highest ground below it: nodes above that need no check
  Vec3 speed{}; double spread = 0;  // average velocity, and the most any node differs from it
};

struct Controls {
  double gas = 0, brake = 0, steer = 0, handbrake = 0;
  int tailWay = 0; double tail = 0; bool low = false;  // rear wheels: 0 straight, 1 by themselves, 2 against the front ones, 3 with them, 4 by hand, to `tail`; low range
};

struct Drivetrain {
  int gear = 1;           // -1 reverse, 1..5
  double rpm = 900, shiftTimer = 0, health = 1, boost = 0;  // boost: 0..1 of what the turbo can give
  double charge = 0.8, motor = 0, bottle = 1; bool more = false, low = false;  // hybrid: 0..1 of the battery, W its motor gives (below 0: takes back); 0..1 of the nitrous left; whether the driver asks for more
  double omega = 90, grab = 0, twist = 0;  // realistic driving: the engine's speed in rad/s, how far the clutch is closed, and the twist of the shafts
};

// A tank's track: all its wheels turn as one.
struct Track { int part = -1; double speed = 0, next = 0, inertia = 1, load = 0, pushed = 0, way = 0; bool broken = false; };  // way: how far it has run, m
// Beams whose length follows a motor: they carry a part that turns around `axis` through `at`, in the vehicle's own axes when new.
struct MotorBeam { int beam; Vec3 a, b; double length; };  // a: end on the part that turns
struct Motor { Vec3 axis; std::vector<MotorBeam> beams; int part = -1; double low = -1e9, high = 1e9, angle = 0, rate = 0, shift = 0, was = 0, wasShift = 0; };  // shift: how far the part has slid back
struct Gun {
  int front = -1, back = -1, kind = 0;     // muzzle and breech; 0 high explosive, 1 armor piercing
  double turn = 0, lift = 0; bool fire = false;  // what the player wants, -1 to 1
  double reload = 0, firedAt = -1, kick = 0; Vec3 push{};
  bool stable = true, hold = false, steady = false, level = false;  // stabilizer on; keeps the bearing too; its gyros have started
  double want = 0, bearing = 0, tilt = 0, wasHeading = 0, lifting = 0, turning = 0, tips = 0, swings = 0, off = 0, offSide = 0, pace = 0;  // height over the horizon and bearing it keeps, rad
};
struct Shell { Vec3 at, v; int kind = 0, owner = 0; double born = 0; bool gone = false; };
// 0, 1 fired; 2 burst, 7 on the ground; 3 through metal, 4 bounced, 5 dust, 6 ammunition, 8, 9 left or right track broken.
struct Shot { double time; int kind; Vec3 at, way; };

// Where a splinter or a shell went into metal. `u`, `v`: where on the triangle, `wayU`, `wayV`, `wayN`: which way, both in the triangle's own terms, so that
// the page can find the place on the undamaged car. Kinds: 0 in, 1 out again, 2 only a mark, 3 the pressure has reached this car (`size`: how much of it stands free).
struct Hole { double time; int car, triangle; double u, v, wayU, wayV, wayN, size; int kind; Vec3 at, from; double born; };
// A burst going on, see blast.cpp. `pushes`: what the front will do to each point once it gets there.
struct Blast {
  struct Push { float r; int node; Vec3 dv; };
  struct Late { double when; int car, a, b, c; Vec3 dv, at, way; double mass, energy; };  // what a splinter does once it is there
  struct Cut { float r; int beam; };                                    // a beam on a tear line
  std::vector<Cut> cuts; size_t cut = 0; std::vector<int> cell;         // cell: per node, the piece it belongs to, or -1
  std::vector<Late> late; Vec3 at, axis; double born = 0, front = 0; unsigned seed = 0; std::vector<Push> pushes; size_t next = 0; int thrown = 0;
};

// One vehicle. Its nodes, beams and parts sit next to each other in the world's lists.
// What a car feels from obstacles, other cars and the ground against its body: only for display, it changes nothing.
struct Impact {
  Vec3 axis[3];                         // ahead, left and up, of the step `axesAt`
  unsigned axesAt = ~0u;
  double raw[6]{}; Vec3 sum{}, where{}; double weight = 0;  // of this step: per side, together, and around which place
  // Smoothed. Sides: front, rear, left, right, roof, underneath.
  double side[6]{}, sidePeak[6]{}; Vec3 push{}, at{}; double peak = 0;
  Vec3 peakPush{}, peakAt{};            // when it was hardest, along the car's axes, from the middle of its frame
  double met = -1;                      // when something other than the ground was last touched
  double from = -1, last = -1; int hits = 0;  // the hit going on or the last one: when it began and was last felt
  Vec3 gained{}; double change = 0;     // how much it has changed the velocity, m/s
};

struct Car {
  int firstNode = 0, endNode = 0, firstBeam = 0, endBeam = 0, body = 0, endPart = 0;  // body = index of its body part, the first of its parts
  std::vector<Wheel> wheels;
  Controls controls;
  Drivetrain drive;
  Tune tune;
  double spare = 0;                                        // share of the power that comes from a second motor, far from the first: what is left once the block in the front is torn off
  double heft = 1, power = 1, grip = 1, tail = 1;           // how much stouter its tires, stops, steering and brakes are than a car's, and how much stronger the engine and the grip of the easy handling: tall vehicles would fall over in every quick bend with a sedan's. `tail`: the rear tires' share, for those that carry little weight there
  double gas = 0, brake = 0, held = 1;  // realistic driving: the pedals as they move, and what traction control leaves of the gas
  double brakePower = 1, extra = 0;     // how hard the foot brake slows the car, 1 is standard; and the force above that, N
  double shoved = 0;                    // share of the rear tires' grip that is gone because another car pushes the tail sideways, see `sim_shove`
  bool pushing = false;                 // it is the one that pushes: its own stability control would brake it out of the PIT
  int shifts = 0;                       // gears asked for by hand
  Surface ground{};                     // under the front wheels
  int frameFront = 0, frameBack = 0;  // cabin nodes that define "forward"
  double forwardSpeed = 0, mass = 0, steer = 0;
  double tailSteer = 0;             // rad the rear wheels are turned
  double aim = 0;                   // angle at which the front tires grip; `steer` is where the wheels point. They differ while a slide is held
  double lever = 0;                 // how far the handbrake is pulled, 0..1
  double trip = 0;                  // 0..1: how far it is skidding sideways, which lets it tip over
  double stick = 1;                 // extra tire grip at speed
  double ready = 0;                 // s left in which a slide counts as a drift, after a pull on the handbrake
  double pulled = 0;                // s it has been held
  double pulledAt = 0;              // speed when it was pulled, m/s
  bool byAngle = false;             // a traffic driver steers by the angle of the front wheels, rad
  double room = 0;                  // rad, how much further the front wheels may turn because the car slides, smoothed
  bool byHand = false;              // the steering wheel stands where the player's hand holds it; needs `smooth`
  bool smooth = false;              // steer through a simulated steering wheel that takes time to turn
  double wheel = 0, wheelRate = 0;  // its position, -1..1, and how fast it turns
  double heading = 0;                // rad, of the front axle, smoothed, see `aimCalm`
  double slide = 0, slideRate = 0;  // angle between nose and path, rad, and its smoothed change
  double yaw = 0;                   // smoothed turning speed, rad/s
  double drift = 0, loose = 0;      // 0..1: how much the driver is holding a slide, and how far the rear tires give way for it
  int firstQuad = 0, endQuad = 0;
  std::vector<int> special;  // beams with extras: suspension struts and steering rods
  std::vector<int> engineBeams;
  unsigned healthTick = 0;
  // Breakdowns, if wanted: the radiator leaks once the metal around it is bent, and a hard enough blow bursts a tire.
  bool suffers = false;
  std::vector<int> cooler;          // beams around the radiator
  double leak = 0, water = 1, heat = 90, cooked = 0;  // 0..1 how torn the radiator is; share of the water left; engine, degrees Celsius; 1 = seized
  // Fuel, if wanted. An electric car has its battery there: then all of it counts in kWh, and nothing can run out of it.
  bool fuels = false, electric = false;
  double tank = 0, fuel = 0, joule = 1;                // L it holds; L in it; work that a litre does inside the engine, friction included, J
  double haste = 1, work = 0, sips = 0;                // how many times faster than real it is used up; J since the last look; L/s really used, smoothed
  double hole = 0, tough = 1, drips = 0, fills = 0;     // m2; how much more the tank bears than an ordinary one; L/s running out; L/s that a pump puts in
  std::vector<int> tankBeams;                          // the metal around it
  double burnt = 0;                                    // 0..1: how much of its engine a fire has ruined
  Impact felt;
  Vec3 hit, filtered;      // force from obstacles and other cars, now and smoothed; ramps don't count
  double peakG = 0;        // peak of the smoothed force / weight
  double contact = 0;      // energy held in its contacts, kept while asleep
  bool touched = false;    // by an obstacle or another car
  // What the tires do never bends a car: until something hits it, frame and suspension bear `firm` times as much.
  double firm = 1, knockedAt = -9, metAt = -9;  // when something last struck it, and when it last touched anything but the road, s
  double touchedAt = -1;   // when that first happened, s
  Vec3 before{};           // its velocity then
  Vec3 pushed{}, earlier[30]{};  // how much hits have changed its velocity, without its own brakes, m/s; and the same over the last 0.15 s
  unsigned earlierAt = 0;
  double change = 0;       // the most within 0.15 s, as crash investigators state it
  bool rolls = false;      // crash test center: rolls on after a hit instead of braking
  int broken = 0;          // beams
  bool tumbles = false, drowned = false;
  int towedBy = -1, tows = -1;             // cars
  double towedAt = -9, firmAt = -9;        // when a cable last pulled it along, and when it last stood firm because its winch pulled something else
  double turns = 0, usual = 0;             // how fast it turns, without the shaking, and on average lately, rad/s
  double ledAt = -9, rein = 0, follow = 0; // when it last hung on a cable by its front with nobody driving; how hard it brakes then to keep the cable tight, and where it steers, rad
  double reach = 0;                        // m from its middle along which it is long and flat, 0 = like a car
  bool tracked = false, dead = false;      // a tank; and its engine has been shot
  Track tracks[2]; std::vector<Motor> motors; Gun gun;  // left and right; the turret, then the gun
  bool asleep = false;     // standing still with nothing near: skipped until something comes close
  double stillFor = 0, nearly = 0; bool manned = false;  // by the second player: every pedal and the steering wheel wake it
  bool blasted = false; double blastedAt = 0;  // by a shell
  int firstTriangle = 0, splinters = 0; double pierced = 0;  // holes from the last burst; J of splinters that went into its engine
  struct Post { int post, beam; }; std::vector<Post> nearPosts;  // the beams that could touch a pole before the next search
  std::vector<int> nearSolids, wheelSolids, wheelPoles;  // likewise, for its points and for its wheels
  Box bounds{};
};

// Breakable obstacles, see pieces.cpp. A point on a piece that is checked for contact, in the piece's own axes.
struct Probe {
  Vec3 at; double radius = 0, light = 0;     // light = mass it takes to move this point
  double depth = 0, k = 0; int wait = 0;     // how far it is pressed into a car
  double into = 0, kPiece = 0; int other = -1, side = 0; bool met = false;  // and into another piece
  double flesh = 0, inner = 0;               // on a dummy: N/m, 0 = as stiff as any piece; and its radius against the inside of a car
};
struct Piece {
  Vec3 at, start, half, speed, spin, inertia, force, moment, axis[3];  // half = half its size; round ones stand along their z
  double turn[4] = {0, 0, 0, 1}, mass = 1, share = 1, stillFor = 0, nearly = 0, pace = 0;
  bool round = false, asleep = true;         // at rest until something touches it
  int firstProbe = 0, endProbe = 0, firstNode = 0, endNode = 0, firstFace = 0, endFace = 0;
  double skin = 0;                           // how far its points reach beyond that size
  int form = 0, ends = 3;                    // 1: part of a rail, 2: of a concrete barrier, 3: of a dummy. ends: which ends along y are open, 1 the lower, 2 the upper
  int dummy = -1, inside = -1;               // whose body it is, and the car it sits in
  std::vector<int> bonds, joints, shell;     // shell: the car's surface close to someone inside
  Box box{}; double ground = 0;              // the height it stood on
};
// What stands beside a road: skipped as a whole until a car is close or something has set it moving.
struct Group { Box box{{1e9, 1e9, 1e9}, {-1e9, -1e9, -1e9}}; int piece = 0, endPiece = 0, bond = 0, endBond = 0, joint = 0, endJoint = 0; bool live = false, stirred = false; };
// Holds two pieces together, or one to the ground (b = -1), at four places that tear one by one.
struct Bond { int a, b; Vec3 onA[4], onB[4], across; double k = 0, c = 0, strength = 0; int whole = 15, held = 4; };

// Holds two pieces together at one place and lets them turn against each other: a dummy's joints, or metal that bends and stays bent. See dummy.cpp.
struct Joint {
  int a = -1, b = 0; Vec3 onA, onB;          // a = -1: the ground, onA is then a place in the world
  bool metal = false, held = true;
  double soft[3] = {}, lo[3] = {}, hi[3] = {}, set[3] = {}, stop = 0, damp = 0, rub = 0;  // of a dummy, around a's axes: Nm/rad, rad
  double stiff = 0, yield = 0, snap = 9, bent = 0;  // of metal
  double strength = 1e12;                    // N, before it tears
  Vec3 along{}; double kAlong = 0;           // the direction in which a rail is pulled, and how stiff it is then
  double ribs = 0, ribsDamp = 0, ribsMost = 0, give = 0, giveRate = 0;  // the breastbone gives way backwards: N/m, Ns/m, m
  double rest[4] = {0, 0, 0, 1}, k = 0, c = 0;
  Vec3 f{}, m{};                             // on b
};
// Nodes of a car that move as one, and carry its seats or its dashboard. Places are given in the car's own axes.
struct Carrier {
  int car = 0; std::vector<int> nodes; std::vector<Vec3> rest; bool tall = false;
  double mass = 0, inverse[6] = {}; Vec3 restAt{}, own[3], at{}, axis[3], v{}, w{}, f{}, m{};
};
struct Plate {  // something hard or soft inside a car
  int carrier = 0, mask = -1; Vec3 at, out, u, v; double wide = 0, high = 0, k = 0, yield = 0, travel = 0, crushed = 0;
};
struct Spot3 { int on = 0; bool body = false; Vec3 at{}; };
struct Belt {
  std::vector<Spot3> way; double k = 0, limit = 0, most = 0;           // N/m; N from which it gives way, and how far
  double rest = 0, was = 0, pull = 0, paid = 0, wound = 0; bool locked = false; double calm = 0;
};
struct Bag { int carrier = -1; Vec3 at{}, out{}; double radius = 0, thick = 0, full = 0; };
// Between a dummy and the side of the car: `piece` is the part of the body it is for. How far off the side is it finds out at the start, and later how far that has come in.
struct SideBag { int piece = 0, mask = 0; enum Form { seat, curtain, center } form = seat; double side = 0; Vec3 start{}, at{}, out{}, along{1, 0, 0}, up{0, 0, 1}; double wide = 0, high = 0, thick = 0, most = 0, k = 0, full = 0, rate = 0; std::vector<std::pair<int, int>> near; };
struct Dummy {
  int first = 0, count = 0, car = -1, carrier = -1; bool inside = false, thrown = false, front = false, armed = true;
  Vec3 lo{}, hi{}; std::vector<int> plates; std::vector<Belt> belts; Bag bag; std::vector<SideBag> sides;
  int wheel = -1; bool holds[2] = {true, true}, laid = false; Vec3 rim[2]{};  // the driver's hands are taped lightly to the steering wheel, which goes with this carrier
  double fire = 0, firedAt = -1; Vec3 before{}; double pulse = 0;        // of the car around it
  double sideFire[2] = {}, sideAt = -1, centerAt = -1, sidePulse = 0; bool rolled = false;  // the same for the bags at its side and the one towards the middle
  // What its instruments say: see `measure`.
  double head[128] = {}, chestLast[8] = {}, headLast[8] = {}; unsigned tick = 0; double sum = 0, smooth[16] = {};
  double read[24] = {}, wasGive = 0; double startedAt = 0;
};
// Holds a trailer to the vehicle in front of it, see trailer.cpp. car, at, clear, axes: first of the towing vehicle, then of the trailer.
struct Hitch {
  int car[2] = {}; std::vector<std::pair<int, double>> at[2];  // the coupling as the weighted middle of these nodes
  std::vector<int> clear[2];                 // nodes that lie in the coupling and must not collide with the other one, counted from its first
  int axes[2][4] = {};                       // of a fifth wheel: back and front, right and left of the plate and of the trailer's floor above it
  double strength = 0, rub = 0, lean = 0, leanCalm = 0;  // N; Nm; Nm per rad and Nms against leaning, 0 = a ball
  double k = 0, c = 0, pull = 0, brokeAt = -1; Vec3 gap{}, force{}; bool held = true;
};
// A cable, see rope.cpp. The first end is at the winch.
struct Rope {
  struct End { int kind = 0, index = -1; std::vector<std::pair<int, double>> at; Vec3 place{}; };  // 0 a fixed place, 1 the weighted middle of these nodes of a car, 2 a place on a piece, in its own axes
  End end[2], bar; bool held = false, stalled = false; double length = 0, turning = 0, reel = 0, pull = 0, most = 0, strength = 0, tightAt = -9, brokeAt = -1;  // reel: 1 in, -1 out; most: N the winch can pull; strength: N at which it snaps
};
struct Pane { int car = 0; bool wind = false, open = false; double crushed = 0; };

class World {
 public:
  World() { account_ = &all_; }
  void taped(Dummy& d, double dt);
  int addBody(Vec3 at, const double* turn, Vec3 half, double mass, int form);
  void addBall(int piece, Vec3 at, double radius, double flesh);
  void standPiece(int piece, double tilt, double ground);
  void setForm(int piece, int form, int ends);
  std::vector<Joint> joints; std::vector<Carrier> carriers; std::vector<Plate> plates; std::vector<Dummy> dummies; std::vector<Pane> panes; std::vector<int> paneOf;  // by triangle, or -1
  void hold(int piece, Vec3 v) { pieces[piece].speed = v; pieces[piece].spin = {}; pieces[piece].asleep = false; }  // for tests
  std::vector<Hitch> hitches; std::vector<Rope> ropes;  // ropes: by owner, 0 the player's car, 1 the second driver's
  Rope& newRope(int owner); void placeRope(Rope::End& e, int piece, Vec3 at); int partOf(int node) const { return partOf_[node]; } void tieRope(Rope& r, double slack); Vec3 endOf(const Rope::End& e) const;
  int addHitch(int front, int back);
  void addHitchNode(int hitch, int side, int node, double weight);
  int addPiece(Vec3 at, Vec3 half, double yaw, double mass, bool round);
  void addBond(int a, int b, Vec3 at, Vec3 u, Vec3 v, double strength);  // at = middle; the places are at +-u +-v; strength per place, N
  int addCar();  // everything added after this belongs to the new car
  int addNode(Vec3 p, double mass, double radius);
  void weigh(int car, const float* kg);  // what each of its nodes weighs from now on: people get in, goods are loaded
  int addBeam(int a, int b, double k, double c, double yieldForce, double maxStretch);
  void firm(int beam, double times, double hold);
  void addStrut(int a, int b, double k, double c, double preload, double travel, double maxStretch);
  void addWheel(const Wheel& w);
  void addRamp(double x, double y, double length, double halfWidth, double height, double yaw, double z = 0, double deep = 0);  // z: the ground where it begins; deep: how far it goes down from there, 0: endlessly
  void addBox(double x, double y, double halfX, double halfY, double height, double yaw);
  void addPole(double x, double y, double radius);
  void spanPole(double bottom, double top);  // the newest one: from there to there, instead of endlessly
  void addBlock(double x, double y, double halfX, double halfY, double bottom, double top, double yaw);
  void slopeBlock(double steep);
  int addMover();
  void setMover(int k, double x, double y, double lift, Vec3 v);  // how far it is from where it was built
  int addArm(int piece, Vec3 pivot, double yaw, double strength);
  void setArm(int k, double angle);
  void setHull(int part) { parts[cars.back().body + part].isHull = true; }
  void setPart(int node, int part);  // before start(); nodes are body (part 0 of their car) unless set
  void setEngine(const std::vector<int>& nodes);
  void setVelocity(int car, Vec3 v);
  void addTriangle(int a, int b, int c);  // outer surface of the newest car, counterclockwise seen from outside
  void setTumble(int car, Vec3 spin);  // also turning, rad/s; contact with the ground then counts as an impact
  void start();  // call once everything is added
  // For traffic: puts a car somewhere as good as new, `at` = xyz per node, moving at v and turning at `yaw` rad/s; or takes it out of the world.
  void place(int car, const float* at, Vec3 v, double yaw, const float* kept = nullptr);
  void putAway(int car);
  // The lasting harm on a car as plain numbers, and back onto a new one: see kept.cpp.
  int keptSize(int k) const; void keep(int k, float* out) const; void harm(int k, const float* kept);
  void step(double dt);
  Energy energy();
  const Energy& spent() const { return all_; }  // only what has been put in and used up so far
  double tornTank(const Car& c, double tough) const;  // m2 of the hole that the bends in the metal around it make
  void tankBeam(int car, int beam) { cars[car].tankBeams.push_back(beam); if (size_t(car) < newCars_.size()) newCars_[car].tankBeams.push_back(beam); }
  double strainOf(int beam) const { int l = lane_[beam]; return l < 0 ? beams[beam].strain : quads_[l / 4].strain[l % 4]; }
  double maxFrequency() const;  // highest natural frequency, rad/s; stable while dt < 2 / this

  std::vector<Vec3> pos, vel, force, pos0;
  std::vector<Node> nodes;
  std::vector<Beam> beams;
  std::vector<Solid> solids;
  std::vector<Pole> poles;
  std::vector<Triangle> triangles;
  std::vector<Mover> movers;
  std::vector<Arm> arms;

  std::vector<Car> cars;
  std::vector<Part> parts;
  std::vector<Piece> pieces;
  std::vector<Bond> bonds;
  std::vector<Group> groups;          // after all other pieces, one behind the other
  int torn = 0;                       // places of bonds
  std::vector<Shell> shells; std::vector<Shot> shots; int shotCount = 0;  // in the air; what they did, the last ones
  struct Met { double u = 2; int what = 0, index = 0; Vec3 n{}; };  // 1 ground, 2 solid, 3 pole, 4 piece, 5 triangle of a car, 6 tree
  Met aimed(const Car& c, Vec3& at) const;
  Met trace(Vec3 a, Vec3 b, int out) const;
  std::vector<Hole> holes; int holeCount = 0; std::vector<Blast> blasts;
  void shoot(int kind, Vec3 at, Vec3 v) { shells.push_back({at, v, kind, -1, time}); }  // for tests
  Soft* soft = nullptr;            // mud and sand on it
  const Terrain* terrain = nullptr;   // flat ground at 0 without one
  const Terrain* yard = nullptr;      // or a patch of bumps and rocks on the flat ground, which is 0 along its edge
  int ground = 0;                     // 0 dry asphalt; see kGrounds in realistic.cpp
  bool ice = false;                   // no friction with the ground and no air drag, to test that momentum is conserved
  bool coasting = false;              // crash test: no driver; tires glide until impact, then the brakes lock

  bool each = false;                  // crash test center: that goes for every car by itself, as cars may be hit one after another

  double swayHold = 0.2, swayMean = 1;  // see unsway
  double time = 0, firmness = 3;  // firmness: see Car::firm
  double impactTime = -1;  // first contact with an obstacle or another car, or -1
  std::atomic<int> brokenBeams{0};

  void tossEngine(int car, Vec3 by, Vec3 v);  // for tests: tears it out and throws it
 private:
  int sideOf(int node) const;
  Vec3 beltAt(int node, Vec3 out) const;
  void dragBelt(int node, Vec3 belt, Vec3 f);
  void startHitches();
  void ropeForces(double dt);
  bool rollsFree(const Car& c) const { return time - c.towedAt < 0.05; }
  double unsway(Car& car, double dt, double hand = 1);
  bool isLed(const Car& c) const { return time - c.ledAt < 0.05; }
  bool standsFirm(const Car& c) const { return time - c.firmAt < 0.05; }
  void hitchForces(double dt);
  void trailerForces(Car& c, double dt);
  Vec3 placeOf(const std::vector<std::pair<int, double>>& at) const;
  Vec3 twist(const std::vector<std::pair<int, double>>& at, Vec3 moment);
  std::vector<int> apart_;                   // by node: the car it must not touch because the coupling holds the two together, or -1
  void tankForces(Car& c, double dt);
  void gunForces(Car& c, double dt);
  void calmGun(const Car& c, double dt);
  void motorForces(Car& c, double dt);
  void note(int kind, Vec3 at, Vec3 way);
  void fire(Car& c);
  void kicked(Car& c, Vec3 at, Vec3 gained);
  void buckle(int node);
  void shove(int node, Vec3 dv);
  void tear(Bond& b);
  void burst(Vec3 at, Vec3 axis, double strength);
  void mark(int triangle, Vec3 at, Vec3 way, double size, int kind, const Blast* from, double when);
  void rip(Blast& b, Car& c, std::vector<Vec3>& gain, double most);
  void startBlast(Vec3 at, Vec3 axis, double strength);
  void stepBlasts(double dt);
  void splinters(Blast& b);
  void hurt(Car& c, Vec3 at, Vec3 way, double mass, double energy);
  void breakTracks(Car& c, Vec3 at, double reach);
  void cookOff(Car& c);
  bool pierce(Shell& s, Vec3 at, int triangle, Vec3 n);
  void stepShells(double dt);
  void knock(Car& c) { c.knockedAt = time; c.firm = 1; }
  void brace(Car& c);
  void beamForces(const Car& c, double dt);
  void specialForces(const Car& c, double dt);
  void packBeams();
  void matchGear(Car& c);
  double reachBefore(const Part& a, const Part& b) const;
  void settleParts(double dt);
  void groundForces(Car& c, double dt);
  bool looseBlock(int node) const { const Part& p = parts[partOf_[node]]; return p.isBlock && p.state == PartState::off; }
  void deadContact(int node, Vec3 n, double depth, double k, double dt);
  void solidForces(Car& c, double dt);
  Vec3 velocityOf(const Car& c) const;
  void vehicleForces(Car& c, double dt);
  void realForces(Car& c, double dt);
  void suspensionForces(Car& c, double dt);
  void turnWheel(Car& c, double goal, double speed, double dt);
  void steerWheels(Car& c, const double* angle, bool coasting);
  void pivotWheel(Car& c, Wheel& w, int rod, double turn, bool slack);
  void steerTail(Car& c, double dt);
  void engineHealth(Car& c, double dt);
  void coolEngine(Car& c, double dt);
  void useFuel(Car& c, double dt);
  void checkWheels(Car& c, double dt);
  Surface surfaceIn(int ground, double firm) const;
  /** How deep a tire sinks into the gravel beside the race track, 0 to 1. */
  static double deepIn(double firm) { return firm < 0.15 ? std::min(1.0, (0.15 - firm) / 0.08) : 0; }
  Surface surfaceAt(double firm) const { return surfaceIn(ground, firm); }
  double bumpAt(double x, double y, double rough, Vec3& up) const;
  void moreBraking(Car& c, double pedal, double dt);
  void sink(Car& car, Wheel& w, Vec3 hub, Vec3 v, Vec3 axis, double radius, double dt);
  void soil(Car& car, Wheel& w, Vec3 hub, double radius, double firm, double dt);
  void tireForces(Car& c, Wheel& w, double driveTorque, double brakeTorque, double dt);
  void push(int node, Vec3 f) { force[node] = force[node] + f; }
  void couple(int a, int b, Vec3 moment);
  void poleForces(Car& c, double dt);
  void findPosts(Car& c);
  void meetMover(int node, int solid, double dt);
  void dropScraps(Part& p);
  void slowScraps(Car& c);
  struct PoleHit { double depth, nx, ny, u; };  // u = position along the beam
  struct Side { float x = 0, y = 0; double depth = 0, energy = 0; };          // the side a beam met a pole from; 0, 0 = not touching
  double poleStiffness(const Beam& b) const;
  double solidStiffness(int node) const;
  std::pair<double, double> blockSize(size_t part) const;
  double heftOf(int node) const { return cars[carOf_[node]].heft; }
  PoleHit poleHit(const Pole& o, const Beam& b, Side& side) const;
  void surfaceForces(double dt);
  struct Pair { int a, b; double reach; bool cars; double held = 0; bool firm = false; };  // held: for two tires, how far they are pressed together
  void partForces(std::vector<Pair>& pairs, double dt);
  void findBlocks();
  void settle(double& held, double k, double dt);
  void blockForces(double dt);
  void updateParts();
  void findPairs();
  void findTrees();
  void refreshSurface(const Part& q);
  static Vec3 nearestOn(Vec3 p, Vec3 a, Vec3 b, Vec3 c, bool& inside);  // as weights of the corners
  void startPieces();
  void startDummies();
  void readCarrier(Carrier& c, bool first);
  void jointForces(double dt);
  void dummyForces(double dt);
  void sitting(Dummy& d, double dt);
  void sideBags(Dummy& d, double dt); bool lay(const Dummy& d, SideBag& b);
  void shellInside(Dummy& d, double dt);
  void beltForces(Dummy& d, double dt);
  void measure(double dt);
  void findShell(Piece& p);
  Vec3 out(const Carrier& c, Vec3 l) const { l = l - c.restAt; return c.at + c.axis[0] * l.x + c.axis[1] * l.y + c.axis[2] * l.z; }
  Vec3 in(const Carrier& c, Vec3 p) const { p = p - c.at; return Vec3{dot(c.axis[0], p), dot(c.axis[1], p), dot(c.axis[2], p)} + c.restAt; }
  void pushCarrier(Carrier& c, Vec3 at, Vec3 f) { c.f = c.f + f; c.m = c.m + cross(at - c.at, f); }
  Vec3 groundAt(Vec3 p, double& height) const;
  void rouse(Piece& p);
  void findPieces();
  void wakeGroups();
  bool pieceNear(const Box& b, double margin) const;
  double press(double& held, double depth, double k, double vn, double dt);
  void pushPiece(Piece& p, Vec3 at, Vec3 f);
  Vec3 rub(Vec3 n, Vec3 v, double normal, double damping, double light, double share, double dt, double grip = 0.45);
  void piecesAndCars(double dt);
  void pieceForces(double dt);
  void movePieces(double dt);
  void pieceEnergy(Energy& e) const;
  void sumPieces(Energy& e, int from, int to, int bond, int endBond) const;
  struct NearNode { int node; double reach, held = 0, k = 0; int side = 0; };  // a car's node close to a piece
  std::vector<Probe> probes_;
  struct Run { int from, to; };
  std::vector<Run> livePieces_, liveBonds_, liveJoints_;  // those of no group, and of the groups that are not skipped
  std::vector<NearNode> nearNodes_;
  std::vector<int> nearFaces_;
  std::vector<Vec3> middles_;                // of each part's car
  struct Two { int i, j; };
  std::vector<Two> touching_;
  std::vector<const Solid*> nearSolids_; std::vector<const Pole*> nearPoles_;
  // city.cpp
  int groupOf(int piece) const;
  void shiftMover(Mover& m, Vec3 by);
  void moveMovers(double dt);
  bool moverNear(const Box& b, double more) const;
  void poseArm(Arm& a);
  void holdArms();
  void makeProbes(Piece& p);
  Squares solidSquares_, postSquares_, groupSquares_; std::vector<int> looseSolids_, loosePosts_, found_, liveGroups_, closeSolids_;
  void sortSolids();
  const std::vector<int>& solidsNear(const Box& b, double more);
  const std::vector<int>& postsNear(const Box& b, double more);
  void sleepOrWake();
  double fitReach(int i, int j);
  float& reachOf(int i, int j);  // a part's node i and any node j of the same car
  double tireReach(int node, Vec3 n, double size) const;
  void breakBeam(Beam& b);
  void feel(Car& c, Vec3 f, Vec3 at, bool road = false);
  void impactStep(Car& c, double dt, double blend);
  void aim(Car& c);
  void contactAt(int i, Vec3 normal, double depth, double stiffness, double friction, double dt);

  std::vector<Pole> posts_;       // the poles, then the upright edges of the blocks: beams could slip past those between two nodes
  std::vector<std::vector<int>> metPosts_;  // by car: the posts it has a list of sides for, in order
  std::vector<std::vector<Side>> sides_;  // post x car, then its beams. Empty until that car comes near the post: most never do
  Side& sideOf(int post, int beam) { const Car& c = cars[carOf_[beams[beam].a]]; return sides_[size_t(post) * cars.size() + (&c - cars.data())][beam - c.firstBeam]; }
  int treePosts_ = -1, treePoles_ = -1;  // where the places for trees near a car start in those lists
  std::vector<int> nearTrees_;    // the tree square in each place, or -1
  struct Near { int node, part, first, count; double step; int wait = 0; Vec3 toward{}; };  // a node and the triangles of one part of the other car it could touch soon
  std::vector<Near> near_;
  struct Touch { const Triangle* on = nullptr; double damping = 0, contact = 0, friction = 0, normal = 0, w[3] = {}; Vec3 f{}, belt{}; int tracked = -1; };  // what has come of one of them in this step
  std::vector<Touch> met_; void meetSurface(Near& c, Touch& o, double dt);
  struct Want { int p, q; double margin, far; }; struct Listed { std::vector<Near> near; std::vector<int> triangles; };  // parts that could meet, and what was found for each two of them
  std::vector<Want> wanted_; std::vector<Listed> listed_; std::vector<char> fresh_; std::vector<int> stale_;
  struct Pressed { double depth = 0, energy = 0, damp = 0, rub = 0, k = 0; unsigned seen = 0; int last = -1; };  // how far a node is pressed into a part, and what that contact stores
  std::vector<std::vector<Pressed>> pressed_;  // by pair of cars: node of the one x part of the other
  Pressed& pressed(const Near& c);
  unsigned listTick_ = 0;
  std::vector<int> nearTriangles_; std::vector<unsigned char> unready_;
  // The engine's front and back faces against the body around it.
  struct Behind { double held = 0, k = 0; int side = 0; };  // side: 1 in front of the block, -1 behind it, 2 came in from the side and does not count
  std::vector<Behind> behind_;       // by node
  std::vector<std::vector<int>> nearBlock_;  // by part: nodes that could reach the block before the next search
  std::vector<Vec3> blockHalf_;      // by part: half its size
  std::vector<int> axleSlot_; int axles_ = 0;  // numbers of the nodes at the ends of axles
  std::vector<double> tireHeld_;  // solid x such a node: how far a tire is pressed into it
  std::vector<Pair> pairs_; std::vector<std::vector<Pair>> own_;  // nodes of different parts that are close enough to touch soon: tires of two cars, and by car those of its own
  std::vector<int> partOf_, carOf_, slot_;  // slot_ = where the row of a part's node starts in reach_, or -1 for body nodes
  std::vector<float> reach_;      // contact distance within one car, for every part node x node of its car; 0 = never touch
  unsigned partTick_ = 0;
  std::vector<double> valence_;  // beams per node
  std::vector<Quad> quads_;
  std::vector<int> lane_;         // place of each beam in quads_, or -1
  struct Light { f4 at, speed, force; };  // per node, for the quads: place relative to the car
  std::vector<Light> light_;
  std::vector<Car> newCars_; std::vector<Beam> newBeams_; std::vector<Quad> newQuads_;  // as they were at the start, for place()
  // Each car keeps its own account while several are worked out at the same time, see `step`; the one of the whole world is the usual one.
  Energy all_; std::vector<Energy> accounts_; static thread_local Energy* account_;
  std::vector<std::vector<int>> gangs_; std::vector<int> alone_; std::vector<char> awake_;  // cars that have to be worked out one after the other because they hang together; and those that wait until the others are done
  void share(); void forcesOn(Car& c, double dt); void moveCar(Car& c, double dt, double blend);
  double stepDt_ = 0;
};

#define e_ (*account_)  // what goes on in the car that is being worked out, in joules
