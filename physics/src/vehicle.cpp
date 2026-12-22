// Wheels, tires, steering, brakes, engine and gearbox. The suspension itself is ordinary beams.
#include <algorithm>
#include "world.h"

namespace {
constexpr double kTireStiffness = 2e5, kTireDamping = 900;   // vertical
constexpr double kTreadStiffness = 3e5, kTreadDamping = 2500, kRelaxLength = 0.3;
constexpr double kGripPeak = 1.4, kGripSlide = 1.15, kSlideSpeed = 2;  // grip fades over this sliding speed, m/s
constexpr double kRearGrip = 1.2;    // stickier rear tires, so the car runs wide before it spins
constexpr double kHandbrakeGrip = 0.75;  // rear tires let go when the handbrake is pulled, for sharp turns
constexpr double kTipping = 0.4;     // share of the sideways tire force's tipping effect that is kept; the full effect rolls the car on grippy tires
constexpr double kPadStiffness = 3e4, kPadDamping = 40;      // brake pads, N m/rad and N m s/rad
constexpr double kRollingResistance = 0.012;
constexpr double kGears[] = {3.6, 2.1, 1.4, 1.05, 0.85};
constexpr double kReverse = 3.5, kFinalDrive = 3.9, kEfficiency = 0.9, kShiftTime = 0.12;
constexpr double kTorqueCurve[][2] = {{0, 180}, {1000, 225}, {2500, 330}, {4000, 365}, {6000, 330}, {6800, 0}};  // rpm, N m
constexpr double kEngineBraking = 28;  // N m at the crankshaft
constexpr double kSteerMax = 0.56, kSteerRate = 3, kSteerArm = 0.15;
constexpr double kSteerSlip = 0.14;  // the slip angle where the front tires grip best, rad
constexpr double kYawGrip = 12.5, kYawAid = 0.6;  // m/s2, s
constexpr double kDragArea = 0.4;  // half air density x drag coefficient x frontal area

double engineTorque(double rpm) {
  const int n = std::size(kTorqueCurve);
  for (int i = 1; i < n; i++) if (rpm < kTorqueCurve[i][0]) {
    double u = (rpm - kTorqueCurve[i - 1][0]) / (kTorqueCurve[i][0] - kTorqueCurve[i - 1][0]);
    return kTorqueCurve[i - 1][1] + u * (kTorqueCurve[i][1] - kTorqueCurve[i - 1][1]);
  }
  return 0;
}
}  // namespace

void World::addWheel(const Wheel& w) { cars.back().wheels.push_back(w); }

void World::setEngine(const std::vector<int>& ids) {
  Car& c = cars.back();
  c.engineBeams.clear();
  for (int i = c.firstBeam; i < c.endBeam; i++)
    for (int id : ids) if (beams[i].a == id || beams[i].b == id) { c.engineBeams.push_back(i); break; }
}

// Two opposite forces at a and b that together apply `moment` (its part along a-b cannot be applied).
void World::couple(int a, int b, Vec3 moment) {
  Vec3 d = pos[b] - pos[a];
  double l = length(d);
  if (l < 0.02) return;
  Vec3 f = cross(moment, d) * (1 / (l * l));
  push(b, f);
  push(a, f * -1);
  e_.work += dot(f, vel[b] - vel[a]) * stepDt_;
}

void World::vehicleForces(Car& car, double dt) {
  std::vector<Wheel>& wheels = car.wheels;
  Drivetrain& drive = car.drive;
  if (wheels.empty()) return;
  Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]);
  Vec3 v = (vel[car.frameFront] + vel[car.frameBack]) * 0.5;
  car.forwardSpeed = dot(v, ahead);
  double speed = std::fabs(car.forwardSpeed);

  // Pedals. The brake pedal selects reverse once the car has stopped, and the gas pedal selects first again.
  Controls c = car.controls;
  if (coasting) { c = {}; c.brake = impactTime >= 0 ? 1 : 0; }
  bool wantsReverse = c.brake > 0 && c.gas == 0 && !coasting;
  if (drive.gear > 0 && wantsReverse && car.forwardSpeed < 0.5) drive.gear = -1;
  if (drive.gear < 0 && c.gas > 0 && car.forwardSpeed > -0.5) drive.gear = 1;
  double throttle = drive.gear > 0 ? c.gas : c.brake, braking = drive.gear > 0 ? c.brake : c.gas;
  if (!coasting && throttle == 0 && braking == 0 && speed < 0.4) braking = 0.6;  // hold still when parked

  // Steering: a key is either up or fully down, so stop turning the wheels where the front tires grip best. Past that
  // angle, measured from where the front axle is actually heading, they only slide. In a skid this also steers into it.
  double target = std::clamp(c.steer, -1.0, 1.0) * kSteerMax;
  if (car.forwardSpeed > 3) {
    Vec3 front = vel[car.frameFront], left = unit(cross({0, 0, 1}, ahead));
    double heading = std::atan2(dot(front, left), dot(front, ahead));
    // Stability aid: steer back when the car turns faster than its grip can bend its path, which is how a spin starts.
    double yaw = dot(front - vel[car.frameBack], left) / length(pos[car.frameFront] - pos[car.frameBack]);
    double extra = std::fabs(yaw) - kYawGrip / car.forwardSpeed;
    if (extra > 0 && c.handbrake == 0) target -= std::copysign(extra * kYawAid, yaw);
    double most = kSteerSlip + (kSteerMax - kSteerSlip) * std::clamp((8 - car.forwardSpeed) / 5, 0.0, 1.0);
    target = std::clamp(std::clamp(target, heading - most, heading + most), -kSteerMax, kSteerMax);
  }
  car.steer += std::clamp(target - car.steer, -kSteerRate * dt, kSteerRate * dt);
  for (Wheel& w : wheels) if (w.steered) {
    Beam& rod = beams[w.steerRod];
    double next = w.steerSign * kSteerArm * std::sin(car.steer), len = length(pos[rod.b] - pos[rod.a]);
    if (rod.alive) {  // moving the rod's rest length stores or releases energy: count it as work
      double a = len - rod.restLength - rod.actuation, b = len - rod.restLength - next;
      e_.work += 0.5 * rod.stiffness * (b * b - a * a);
    }
    rod.actuation = next;
  }

  // Engine, automatic gearbox and open differential.
  double spin = 0; int driven = 0, turning = 0;
  auto isOn = [&](const Wheel& w) { for (int l : w.links) if (beams[l].alive) return true; return false; };
  for (const Wheel& w : wheels) if (w.driven) { driven++; if (isOn(w)) { spin += w.spin; turning++; } }
  if (turning) spin /= turning;
  auto ratio = [&] { return (drive.gear > 0 ? kGears[drive.gear - 1] : -kReverse) * kFinalDrive; };
  double wheelRpm = std::fabs(spin * ratio()) * 9.5493;
  drive.shiftTimer = std::max(0.0, drive.shiftTimer - dt);
  if (drive.gear > 0 && drive.shiftTimer == 0) {
    // Judge by road speed: wheelspin would otherwise look like high speed and make the gearbox hunt.
    double roadRpm = speed / wheels[0].radius * ratio() * 9.5493;
    if (roadRpm > (braking > 0 ? 5700 : 2600 + 3100 * throttle) && drive.gear < 5) { drive.gear++; drive.shiftTimer = kShiftTime; }
    else if (roadRpm < 1300 + 1200 * throttle && drive.gear > 1) { drive.gear--; drive.shiftTimer = kShiftTime; }
    wheelRpm = std::fabs(spin * ratio()) * 9.5493;
  }
  double rpm = std::max(wheelRpm, 900 + 1600 * throttle);  // the clutch slips below this
  drive.rpm += (rpm - drive.rpm) * std::min(1.0, dt * 25);
  if (!car.engineBeams.empty() && ++car.healthTick % 40 == 1) {  // crushing around the engine costs power
    double strain = 0;
    for (int i : car.engineBeams) strain += beams[i].alive ? std::min(beams[i].strain, 0.5) : 0.5;
    drive.health = std::clamp(1 - (strain / car.engineBeams.size() - 0.03) / 0.17, 0.0, 1.0);
  }
  double crank = drive.shiftTimer > 0 || coasting ? 0
      : throttle > 0 ? engineTorque(rpm) * throttle * drive.health : -kEngineBraking * std::min(1.0, std::fabs(spin) / 10);
  double axle = driven ? crank * std::fabs(ratio()) * kEfficiency / driven : 0;
  double direction = throttle > 0 ? (drive.gear > 0 ? 1 : -1) : (spin >= 0 ? 1 : -1);

  for (Wheel& w : wheels) {
    bool attached = isOn(w);
    double torque = w.driven && attached ? axle * direction : 0;
    if (throttle > 0) torque *= std::clamp(1 - (std::fabs(w.slip) - 0.14) / 0.12, 0.0, 1.0);  // traction control
    double brake = braking * w.brakeTorque;
    if (speed > 2 && !coasting) brake *= std::clamp(1 - (std::fabs(w.slip) - 0.14) / 0.12, 0.0, 1.0);  // ABS
    if (w.handbrake) brake = std::max(brake, c.handbrake * 2500);
    if (!attached) brake = 0;
    tireForces(car, w, torque, brake, dt);
  }

  double k = ice ? 0 : kDragArea * length(v) / car.mass;
  for (int i = car.firstNode; i < car.endNode; i++) {
    Vec3 f = vel[i] * (-k * nodes[i].mass);
    push(i, f);
    e_.drag -= dot(f, vel[i]) * dt;
  }
}

void World::tireForces(Car& car, Wheel& w, double driveTorque, double brakeTorque, double dt) {
  Vec3 hub = (pos[w.right] + pos[w.left]) * 0.5, v = (vel[w.right] + vel[w.left]) * 0.5;
  Vec3 axis = unit(pos[w.left] - pos[w.right]);

  // Every surface the wheel touches pushes back; the most loaded one also provides grip.
  Vec3 normal{}; double reach = w.radius, best = 0, load = 0;
  Vec3 across = pos[w.left] - pos[w.right], turning = vel[w.left] - vel[w.right];
  double width = length(across);
  auto reachToward = [&](Vec3 n) { double c = dot(n, axis); return w.radius * std::sqrt(std::max(0.0, 1 - c * c)); };  // tilted wheels reach less far
  auto touch = [&](Vec3 n, double dist, bool obstacle) {
    double depth = reachToward(n) - dist;
    if (depth <= 0) return;
    double vn = dot(v, n), damp = -kTireDamping * vn, push0 = kTireStiffness * depth, f = push0 + damp;
    if (f < 0) { damp -= f; f = 0; }
    // Pressing on the rim also tips the wheel flat against the surface.
    double c = dot(n, axis), flat = std::max(reachToward(n) / w.radius, 1e-3);
    Vec3 tip = (n - axis * c) * (push0 * w.radius * c / (flat * width));
    push(w.left, tip); push(w.right, tip * -1);
    e_.contact += 0.5 * kTireStiffness * depth * depth - (push0 * vn + dot(tip, turning)) * dt;
    e_.tires -= damp * vn * dt;
    push(w.right, n * (f / 2)); push(w.left, n * (f / 2));
    if (obstacle) car.hit = car.hit + n * f;
    if (f > best) { best = load = f; normal = n; reach = std::max(dist, 0.1); }
  };
  touch({0, 0, 1}, hub.z, false);
  for (const Solid& o : solids) {  // out through the face the wheel is least deep in, so rounding a corner is smooth
    double least = 1e9, dist = 0; Vec3 n{};
    for (const Face& f : o.faces) {
      double d = dot(f.n, hub) - f.d, depth = reachToward(f.n) - d;
      if (depth < least) { least = depth; dist = d; n = f.n; }
      if (least <= 0) break;
    }
    if (least > 0) touch(n, dist, !o.isRamp);
  }
  for (const Pole& o : poles) {
    Vec3 d{hub.x - o.x, hub.y - o.y, 0};
    if (length(d) < o.radius + w.radius) touch(unit(d), length(d) - o.radius, true);
  }
  w.load = load;

  // Tread as a spring that is dragged by sliding and released by rolling. It grips at a standstill as well as at speed.
  double tireTorque = 0;
  double grip = ice || (coasting && impactTime < 0) ? 0 : w.steered ? 1 : car.controls.handbrake > 0 ? kHandbrakeGrip : kRearGrip;
  Vec3 forward = unit(cross(axis, normal));
  if (load > 0 && grip > 0 && dot(forward, forward) > 0.5) {
    Vec3 side = cross(normal, forward);
    double roll = std::fabs(w.spin) * reach;
    // Sliding is measured where the tire meets the ground, including the upright's own tilting. The tire force tilts the
    // upright, so leaving that motion out would feed energy into the suspension.
    Vec3 arm = pos[w.left] - pos[w.right];
    Vec3 tilt = cross(arm, vel[w.left] - vel[w.right]) * (1 / dot(arm, arm));
    Vec3 patch = v + cross(tilt, normal * (-reach * kTipping));
    double sLong = dot(patch, forward) - w.spin * reach, sLat = dot(patch, side);
    double decay = 1 / (1 + roll * dt / kRelaxLength);
    w.slipLong = (w.slipLong + sLong * dt) * decay;
    w.slipLat = (w.slipLat + sLat * dt) * decay;
    // A rolling tire first flexes; only slip beyond what the tread can stretch is real sliding, which costs grip.
    double flex = 3 * kGripPeak * load / kTreadStiffness * roll / kRelaxLength;
    double sliding = std::max(0.0, std::hypot(sLong, sLat) - flex);
    double mu = kGripSlide + (kGripPeak - kGripSlide) / (1 + (sliding / kSlideSpeed) * (sliding / kSlideSpeed));
    mu *= grip;
    double bend = std::hypot(w.slipLong, w.slipLat), full = 3 * mu * load / kTreadStiffness;
    if (bend > full) { w.slipLong *= full / bend; w.slipLat *= full / bend; bend = full; }
    double q = bend / full, f = bend > 1e-12 ? mu * load * (1 - (1 - q) * (1 - q) * (1 - q)) / bend : 0;
    double damp = kTreadDamping * (1 - q);  // steadies a parked car; gone once the tire slides
    double fLong = -f * w.slipLong - damp * sLong * std::min(1.0, 0.5 / std::max(roll, 0.5));
    double fLat = -f * w.slipLat - damp * sLat * std::min(1.0, 0.5 / std::max(roll, 0.5));
    Vec3 ft = forward * fLong + side * fLat;
    push(w.right, ft * 0.5); push(w.left, ft * 0.5);
    e_.tires -= (fLong * sLong + fLat * sLat) * dt;
    tireTorque = -fLong * reach - kRollingResistance * load * reach * std::clamp(w.spin, -1.0, 1.0);
    e_.tires += kRollingResistance * load * reach * std::clamp(w.spin, -1.0, 1.0) * w.spin * dt;
    // The force acts at the ground, so it also tilts the upright (its part about the axle spins the wheel instead).
    Vec3 m = cross(normal * (-reach * kTipping), ft);
    m = m - axis * dot(m, axis);
    double before = e_.work;
    couple(w.right, w.left, m);
    e_.work = before;
    double vRoll = dot(v, forward);
    w.skid = sliding * std::min(1.0, load / 3000);
    w.slip = std::fabs(vRoll) > 1 || roll > 1 ? sLong / std::max({std::fabs(vRoll), roll, 2.0}) : 0;
  } else {
    w.slipLong = w.slipLat = w.slip = w.skid = 0;
  }

  // Brake pads grip the disc through a stiff spring that slips at the brake's limit. They act between the wheel and its
  // upright, not the world, so a locked wheel follows the suspension.
  Vec3 post = pos[w.top] - pos[w.bottom];
  double upright = dot(cross(post, vel[w.top] - vel[w.bottom]), axis) / std::max(dot(post, post), 1e-4);
  double rub = w.spin - upright;
  w.padTwist += rub * dt;
  double used = kPadStiffness * w.padTwist + kPadDamping * rub;
  if (std::fabs(used) > brakeTorque) {
    used = std::copysign(brakeTorque, used);
    w.padTwist = used / kPadStiffness;
  }
  double next = w.spin + (driveTorque + tireTorque - used) * dt / w.inertia, mid = 0.5 * (w.spin + next);
  e_.work += driveTorque * mid * dt;
  e_.brakes += used * mid * dt;
  w.spin = next;
  w.angle = std::fmod(w.angle + w.spin * dt, 2 * M_PI);

  if (used != 0) couple(w.bottom, w.top, axis * used);
  if (driveTorque != 0) couple(w.mountA, w.mountB, axis * -driveTorque);
}
