// Node-beam world: point masses joined by springs that bend permanently and break.
// No graphics, no I/O. Units are SI; z is up; the car faces +x.
#pragma once
#include <cmath>
#include <vector>

struct Vec3 { double x = 0, y = 0, z = 0; };
inline Vec3 operator-(Vec3 a, Vec3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline double dot(Vec3 a, Vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }

struct Node {
  double mass;
  double radius;  // height at which the node rests on the ground (stand-in for wheels)
};

struct Beam {
  int a, b;
  double originalLength, restLength;
  double stiffness, damping, yieldForce, maxStretch;
  double strain = 0;  // accumulated permanent strain
  bool alive = true;
};

// Box standing on the ground, turned by `yaw` about the vertical axis.
struct Box { double x, y, halfX, halfY, height, cosYaw, sinYaw; };
struct Pole { double x, y, radius; };

struct Energy {  // joules
  double start = 0, kinetic = 0, elastic = 0, contact = 0, gravity = 0;
  double plastic = 0, damping = 0, fracture = 0, friction = 0;
  double error() const {
    return start - (kinetic + elastic + contact + gravity + plastic + damping + fracture + friction);
  }
};

class World {
 public:
  int addNode(Vec3 p, double mass, double radius);
  int addBeam(int a, int b, double k, double c, double yieldForce, double maxStretch);
  void addBox(double x, double y, double halfX, double halfY, double height, double yaw);
  void addPole(double x, double y, double radius);
  void start(Vec3 velocity);  // sets every node's velocity and the energy reference
  void step(double dt);
  Energy energy();
  double maxFrequency() const;  // highest natural frequency, rad/s; stable while dt < 2 / this

  std::vector<Vec3> pos, vel, force, pos0;
  std::vector<Node> nodes;
  std::vector<Beam> beams;
  std::vector<Box> boxes;
  std::vector<Pole> poles;

  double time = 0;
  double impactTime = -1;  // first obstacle contact, or -1
  double peakG = 0;        // peak of the filtered obstacle force / weight
  int brokenBeams = 0;

 private:
  void beamForces(double dt);
  void groundForces(double dt);
  void boxForces(double dt);
  void poleForces(double dt);
  void contactAt(int i, Vec3 normal, double depth, double stiffness, double friction, double dt);

  std::vector<double> valence_;  // beams per node
  Energy e_;
  Vec3 obstacleForce_, filtered_;
  double totalMass_ = 0;
};
