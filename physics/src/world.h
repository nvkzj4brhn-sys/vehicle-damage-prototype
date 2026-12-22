// Node-beam world: point masses joined by springs that bend permanently and break.
// No graphics, no I/O. Units are SI; z is up; the car faces +x.
#pragma once
#include <cmath>
#include <vector>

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
  double radius;  // clearance kept between the node and the ground
};

struct Beam {
  int a, b;
  double originalLength, restLength;
  double stiffness, damping, yieldForce, maxStretch;
  double strain = 0;  // accumulated permanent strain
  bool alive = true;
  double travel = 0;     // suspension struts: free movement either way before the bump stops; 0 = plain beam
  double actuation = 0;  // steering rods: commanded change of length
  double wear = 1e9;     // breaks once this much permanent strain has built up, whether stretched or crushed
  int joint = -1;        // hinge, latch or mount: when one of its beams breaks, the whole joint lets go
};

// Solid with flat faces standing on the ground (wall, block, ramp). A point is inside when dot(n, p) < d for all faces.
struct Face { Vec3 n; double d; };
struct Solid { std::vector<Face> faces; bool isRamp; };
struct Pole { double x, y, radius; };

struct Energy {  // joules
  double start = 0, work = 0,  // work = energy added by the engine and steering
         kinetic = 0, elastic = 0, contact = 0, gravity = 0;
  double plastic = 0, damping = 0, fracture = 0, friction = 0, tires = 0, brakes = 0, drag = 0;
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
  double steerSign = 1;
  std::vector<int> links; // suspension beams; the wheel is off once none is left
  double spin = 0, angle = 0;
  double slipLong = 0, slipLat = 0;  // tread deflection, m
  double padTwist = 0;                // brake pad spring, rad
  double load = 0, slip = 0;         // last normal force (N) and slip ratio, for ABS and traction control
};

// A detachable group of nodes. Part 0 is the car body; a part is off once no beam joins it to another part.
enum class PartState { fixed, loose, off };
struct Part {
  bool isWheel = false;
  PartState state = PartState::fixed;
  std::vector<int> nodes, links;  // links = beams to other parts
};

struct Controls { double gas = 0, brake = 0, steer = 0, handbrake = 0; };

struct Drivetrain {
  int gear = 1;           // -1 reverse, 1..5
  double rpm = 900, shiftTimer = 0, health = 1;
};

class World {
 public:
  int addNode(Vec3 p, double mass, double radius);
  int addBeam(int a, int b, double k, double c, double yieldForce, double maxStretch);
  void addStrut(int a, int b, double k, double c, double preload, double travel, double maxStretch);
  void addWheel(const Wheel& w);
  void addRamp(double x, double y, double length, double halfWidth, double height, double yaw);
  void addBox(double x, double y, double halfX, double halfY, double height, double yaw);
  void addPole(double x, double y, double radius);
  void setPart(int node, int part);  // before start(); nodes are body (part 0) unless set
  void setEngine(const std::vector<int>& nodes);
  void start(Vec3 velocity);  // sets every node's velocity and the energy reference
  void step(double dt);
  Energy energy();
  double maxFrequency() const;  // highest natural frequency, rad/s; stable while dt < 2 / this

  std::vector<Vec3> pos, vel, force, pos0;
  std::vector<Node> nodes;
  std::vector<Beam> beams;
  std::vector<Solid> solids;
  std::vector<Pole> poles;

  std::vector<Wheel> wheels;
  std::vector<Part> parts;
  Controls controls;
  Drivetrain drive;
  int frameFront = 0, frameBack = 0;  // cabin nodes that define "forward"
  bool coasting = false;              // crash test: no driver; tires glide until impact, then the brakes lock
  double forwardSpeed = 0;

  double time = 0;
  double impactTime = -1;  // first obstacle contact, or -1
  double peakG = 0;        // peak of the filtered obstacle force / weight
  int brokenBeams = 0;

 private:
  void beamForces(double dt);
  void groundForces(double dt);
  void solidForces(double dt);
  void vehicleForces(double dt);
  void tireForces(Wheel& w, double driveTorque, double brakeTorque, double dt);
  void push(int node, Vec3 f) { force[node] = force[node] + f; }
  void couple(int a, int b, Vec3 moment);
  void poleForces(double dt);
  struct PoleHit { double depth, nx, ny, u; };  // u = position along the beam
  double poleStiffness(const Beam& b) const;
  PoleHit poleHit(const Pole& o, const Beam& b) const;
  void partForces(double dt);
  void updateParts();
  void breakBeam(Beam& b);
  void contactAt(int i, Vec3 normal, double depth, double stiffness, double friction, double dt);

  struct Pair { int a, b; double reach; };
  std::vector<Pair> pairs_;       // nodes of different parts that are close enough to touch soon
  std::vector<int> partOf_, partNodes_;
  std::vector<float> reach_;      // contact distance for every part node x node; 0 = never touch
  unsigned partTick_ = 0;
  std::vector<double> valence_;  // beams per node
  Energy e_;
  Vec3 obstacleForce_, filtered_;  // obstacleForce_ leaves out ramps
  double steer_ = 0, stepDt_ = 0;
  unsigned healthTick_ = 0;
  std::vector<int> engineBeams_;
  double totalMass_ = 0;
};
