// Wheels, tires, steering, brakes, engine and gearbox. The suspension itself is ordinary beams.
#include <algorithm>
#include "world.h"

namespace {
constexpr double kTireStiffness = 2e5, kTireDamping = 900;   // vertical
constexpr double kLeverGrip = 0.04;                       // realistic driving: share of the rear tires' grip that a pulled handbrake costs, so that it swings the tail out
constexpr double kLongGrip = 0.22;                         // realistic driving: tires grip better when braking than across, not when driven, so that a car can still drift with gas
constexpr double kTreadStiffness = 3e5, kTreadDamping = 2500, kRelaxLength = 0.3;
// How the car handles. Driving is tuned to be quick and forgiving; crash tests keep ordinary values, so tuning never changes them.
struct Handling {
  double peak, slide;    // tire grip before and while sliding
  double front, rear;    // and per axle: stickier rear tires, so the car runs wide before it spins
  double tipping;        // share of the sideways force's tipping effect that is kept; the full effect rolls the car on grippy tires
  double steerMax, steerRate, steerSlip;  // rad, rad/s, and the slip angle where the front tires grip best
  double yawGrip;        // m/s2, turning faster than this allows is a spin
};
constexpr Handling kDriving{1.5, 1.2, 1.08, 1.27, 0.2, 0.7, 6, 0.16, 13.5}, kTesting{1.4, 1.15, 1, 1.2, 0.4, 0.56, 3, 0.14, 12.5};
constexpr double kSlideSpeed = 2;  // grip fades over this sliding speed, m/s
// Air pressing the car down gives more grip at speed: none extra below 50 km/h, the most from 170 on. More than a real car of
// this kind gets, so that fast bends stay within reach of the keyboard. Tires also let go more gently the faster they roll.
constexpr double kFastGrip = 0.55, kFastFrom = 14, kFastFull = 48, kSlideShare = 0.1;
// Rolling over. In bends and held drifts most of the tipping is taken out, but a car that skids broadside feels all of it.
constexpr double kTripAngle = 0.75, kTripEarly = 0.35, kTripRange = 0.4, kTripSpeed = 15, kTripSoft = 7, kTripMore = 6;  // rad on asphalt, less on soft ground, until full; m/s on asphalt, on soft ground, and until it feels all of it
constexpr double kTripBite = 1.35;  // over 1: broadside, the tires fold under and the rims bite
constexpr double kDig = 0.5, kDigSpeed = 4;  // sideways tires dig into soft ground: extra force there, and the sliding speed it starts at
constexpr double kReady = 1.2;   // s
constexpr double kLockedGrip = 0.78;  // what a rear tire keeps once its wheel is locked and it only scrubs over the road
// Foot brake while driving: strong enough to use all the grip there is. In a bend the tires are also needed for turning, so the
// ABS holds each wheel at less slip, and the rear brakes let go as the tail starts to step out.
constexpr double kBrakePower = 1.75, kBrakeSlip = 0.13, kBendSlip = 0.06;
// Braking harder than the suspension arms can take: tires grip this much better under braking (less at high speed, where they already grip more), and this share of the braking
// goes straight into the body.
constexpr double kBrakeGrip = 0.4, kBodyBrake = 0.6;
constexpr double kTailFrom = 0.08, kTailFull = 0.2;  // rad
constexpr double kBrakeSteer = 0.5, kSteadyTurn = 0.75;
constexpr double kLeverRate = 8, kHandbrakeTorque = 2500;  // the lever takes a moment to pull
constexpr double kPadStiffness = 3e4, kPadDamping = 40;      // brake pads, N m/rad and N m s/rad
constexpr double kRollingResistance = 0.012;
// A tank's tracks press their bars into loose ground and shear it: they hold on grass and earth about as well as on asphalt. In the order of kGrounds.
constexpr double kTrackGrip[] = {1, 0.88, 0.92, 0.97, 0.78, 0.98, 0.8, 0.62, 0.3};
constexpr double kSoftGrip = 0.62, kSoftDrag = 5;  // grip kept, and extra rolling resistance, on the softest ground
constexpr double kDrowned = 0.35;       // m of water above the car's floor that stop the engine
constexpr double kTearsFrom = 0.008, kTearsFull = 0.1, kHole = 8e-4, kDeep = 0.25, kSputters = 0.6;  // lasting bends in the metal around the tank: backing into a wall at 40 km/h makes a small leak; the largest hole, m2; how deep a full tank is, m; L with which the pump draws air now and then
constexpr double kLeakFrom = 0.022, kLeakFull = 0.1, kDrains = 25;  // bending of the metal around the radiator; s until it is empty
constexpr double kSeizes = 126;        // degrees from which an engine is ruined
constexpr double kLands = 6;               // times its share of the weight from which a wheel comes down hard enough to bend what holds it
constexpr double kBurst = 0.06, kBurstDown = 0.18, kFlatRadius = 0.2, kFlatGrip = 0.4, kFlatTread = 0.6, kFlatDrag = 0.2, kTireHalfWidth = 0.08, kSteerPlay = 0.24, kSteerStop = 60000, kSteerDamp = 100, kFlatPull = 0.013;  // m a tire may be pressed in by an obstacle, and by the ground after a jump; what a flat one loses, how much harder it rolls, and rad by which it drags the steering to its side
constexpr double kGears[] = {3.6, 2.1, 1.4, 1.05, 0.85};
constexpr double kReverse = 3.5, kFinalDrive = 3.9, kEfficiency = 0.9, kUpshiftTime = 0.09, kDownshiftTime = 0.04;
constexpr double kTorqueCurve[][2] = {{0, 180}, {1000, 225}, {2500, 330}, {4000, 365}, {6000, 345}, {6800, 300}, {7300, 0}};  // rpm, N m
constexpr double kPower = 1.45;        // times the curve above: about 430 hp
constexpr double kCornerCut = 0.6;
constexpr double kEngineBraking = 28;  // N m at the crankshaft
constexpr double kSteerArm = 0.3;
constexpr double kRackForce = 11500, kRackGive = 0.012;  // N, m
constexpr double kYawAid = 0.6;    // s
constexpr double kYawSmooth = 25;   // 1/s
constexpr double kCalm = 0.12;     // s, how hard the front wheels stop the turning when no steering key is held
constexpr double kSwayFrom = 22, kSwayFull = 20, kSwaySmooth = 30, kTall = 1.5;  // m/s; 1/s, the shaking of the body must not get into it; tires, stops and steering that much stouter than a car's: a truck, which does not swing like that
constexpr double kCalmUntil = 0.2;  // rad
constexpr double kOwnWay = 0.35;   // share of the automatic countersteering held back while the player steers into a slide
// Drifting. Holding the steering into a slide with the gas on keeps the car sideways at about this angle: the front wheels
// steer against the slide just enough, and the traction control lets the rear wheels spin.
constexpr double kDriftAngle = 0.46, kHandbrakeAngle = 0.55, kSpinAngle = 0.9;  // rad; holding the handbrake for more than a second turns the car right across
// The help asks the front tires for a share of their grip, as they reach all of it within a few degrees: steering by angle
// alone would throw the car from full grip one way to full grip the other way, twice a second.
constexpr double kDriftBase = 0.64;                         // share of the front grip a steady drift needs
constexpr double kDriftHold = 1, kDriftCalm = 0.15;         // and more or less of it per rad off, and per rad/s
constexpr double kDriftFull = 0.25;                         // rad between where the front tires roll and where they grip fully
constexpr double kDriftFar = 1.2, kDriftStart = 0.15;       // rad, furthest the grip may point from the nose, and the slide where the help starts
constexpr double kDriftLead = 0.2;                          // s, looks this far ahead
constexpr double kDriftSpin = 1.2, kDriftGrip = 0.33;       // extra wheelspin allowed, and the sideways grip the spinning rear tires keep
// The handbrake at speed and off the gas is for slowing down: it holds the rear wheels just short of locking, so the tail
// stays behind the car. With gas, or pulled at low speed, it locks them and swings the tail round.
constexpr double kTurnSpeed = 13.5;                          // m/s
constexpr double kHandbrakeSlip = 0.12, kHandbrakeFront = 0.3;  // slip it allows then, and its share of the front brakes
// The simulated steering wheel: full lock takes about 0.6 s, a little longer at speed. It springs back faster.
constexpr double kWheelRate = 2.2, kWheelBack = 5, kWheelEase = 18, kWheelLet = 45, kWheelCalm = 60;  // 1/s, 1/s, 1/s2, 1/s2, m/s
// While a steering key is held the front wheels stay turned that way, this far and further in a slide. What the driving aids do
// against the slide goes into the direction of the tires' grip only: seen from outside, the wheels would swing to and fro.
constexpr double kHeldTurn = 0.2, kHeldSlide = 0.2, kHeldFull = 0.35;  // rad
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

// The gear a car would be in when it cruises at its present speed.
void World::matchGear(Car& c) {
  if (const Tune& t = c.tune; t.real > 0) {
    const double gears[] = {t.gear1, t.gear2, t.gear3, t.gear4, t.gear5, t.gear6, t.gear7, t.gear8}, road = std::fabs(c.forwardSpeed) / c.wheels[0].radius * t.final * 60 / (2 * M_PI);
    c.drive.gear = 1;
    while (c.drive.gear < std::clamp(int(t.gears), 1, 8) && road * gears[c.drive.gear - 1] > 0.5 * t.redline) c.drive.gear++;
    c.drive.rpm = std::max(t.idle, road * gears[c.drive.gear - 1]);
    c.drive.omega = c.drive.rpm * 2 * M_PI / 60;
    return;
  }
  auto rpm = [&](int gear) { return c.forwardSpeed / c.wheels[0].radius * kGears[gear - 1] * kFinalDrive * 9.5493; };
  c.drive.gear = 1;
  while (c.drive.gear < 5 && rpm(c.drive.gear) > 4000) c.drive.gear++;
  c.drive.rpm = std::max(900.0, rpm(c.drive.gear));
}

void World::addWheel(const Wheel& w) { cars.back().wheels.push_back(w); }

void World::setEngine(const std::vector<int>& ids) {
  Car& c = cars.back();
  c.engineBeams.clear();
  if (!ids.empty() && partOf_[ids[0]] != c.body) parts[partOf_[ids[0]]].isBlock = true;
  for (int i = c.firstBeam; i < c.endBeam; i++)
    if (partOf_[beams[i].a] != partOf_[beams[i].b])  // its mounts: the block itself does not give way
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

// The keys turn a simulated steering wheel.
void World::turnWheel(Car& car, double goal, double speed, double dt) {
  if (car.byHand) { car.wheel = goal; car.wheelRate = 0; return; }
  const bool back = goal == 0 || goal * car.wheel < 0;
  double most = (back ? kWheelBack : kWheelRate) / (1 + speed / kWheelCalm), ease = (back ? kWheelLet : kWheelEase) * dt;
  double rate = std::clamp((goal - car.wheel) * 10, -most, most);
  car.wheelRate += std::clamp(rate - car.wheelRate, -ease, ease);
  car.wheel = std::clamp(car.wheel + car.wheelRate * dt, -1.0, 1.0);
  if (goal == 0 && std::fabs(car.wheel) < 0.004) car.wheel = 0;
}

// At speed a car that is steered abruptly swings on its tires like a pendulum, left and right, for seconds. Whoever sits at the wheel
// stops that without thinking: a little less lock while the nose turns in faster than it did on average, a little more while it turns
// back. It changes neither how far the car turns in a long bend nor a drift.
double World::unsway(Car& car, double dt, double hand) {
  if (car.byAngle || car.heft > kTall) return 0;
  car.turns += (car.yaw - car.turns) * std::min(1.0, dt * kSwaySmooth); car.usual += (car.yaw - car.usual) * std::min(1.0, dt / swayMean);
  if (car.drift > 0 || car.ready > 0 || car.controls.handbrake > 0 || car.shoved > 0) return 0;
  return hand * swayHold * std::clamp((car.forwardSpeed - kSwayFrom) / kSwayFull, 0.0, 1.0) * (car.turns - car.usual);
}

// Turns the wheels by these angles, left and right, through their rods.
void World::steerWheels(Car& car, const double* angle, bool slack) {
  for (int k = 0; k < int(car.wheels.size()); k++) if (Wheel& w = car.wheels[k]; w.steered) pivotWheel(car, w, w.steerRod, angle[k & 1], slack);
}
void World::pivotWheel(Car& car, Wheel& w, int by, double turn, bool slack) {
  {
    Beam& rod = beams[by];
    // The change of length that turns the wheel by exactly this angle. The rod starts out square to its arm.
    double next = std::hypot(kSteerArm * (1 - std::cos(turn)), rod.originalLength + w.steerSign * kSteerArm * std::sin(turn)) - rod.originalLength, len = length(pos[rod.b] - pos[rod.a]);
    if (!slack) {  // the power steering gives way a little before the rod would bend; a crash pushes it further than that
      double over = len - rod.restLength - next, most = kRackForce * car.heft / rod.stiffness;
      next += std::clamp(over - std::clamp(over, -most, most), -kRackGive, kRackGive);
    }
    if (rod.alive) {  // moving the rod's rest length stores or releases energy: count it as work
      double a = len - rod.restLength - rod.actuation, b = len - rod.restLength - next;
      e_.work += 0.5 * rod.stiffness * (b * b - a * a);
    }
    rod.actuation = next;
    if (car.tune.steerDamp > 0 && rod.alive) {  // a steering damper: braked hard in a bend, a front wheel would flutter left and right and hop
      const Vec3 arm = pos[w.left] - pos[w.right];
      Vec3 turns = cross(arm, vel[w.left] - vel[w.right]) * (1 / dot(arm, arm)); turns.z -= car.yaw;
      const Vec3 back = turns * -car.tune.steerDamp;
      couple(w.right, w.left, back); couple(w.mountA, w.mountB, back * -1);
    }
  }
}

void World::checkWheels(Car& car, double dt) {
  const Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]);
  for (Wheel& w : car.wheels) {
    for (int l : w.links) if (!beams[l].alive) w.hiss = 1.6;  // torn suspension cuts the tire open
    if (std::fabs(car.steer) > 0.04 || std::fabs(car.aim) > 0.04 || std::fabs(car.tailSteer) > 0.04) continue;  // in a bend everything gives a little
    const Vec3 axle = unit(pos[w.left] - pos[w.right]);
    const double points = -std::asin(std::clamp(dot(axle, ahead), -1.0, 1.0)) - (w.steered ? car.steer : car.tailSteer);
    w.askew += (points - w.askew) * std::min(1.0, dt / 0.4);
  }
}

// Without water an engine gets hot under load. Driven gently it lasts, as the air takes a little heat away too.
void World::coolEngine(Car& car, double dt) {
  double strain = 0;
  for (int i : car.cooler) strain += beams[i].alive ? std::min(std::fabs(strainOf(i)), 0.4) : 0.4;
  Drivetrain& drive = car.drive;
  if (!car.cooler.empty()) car.leak = std::max(car.leak, std::clamp((strain / car.cooler.size() - kLeakFrom) / kLeakFull, 0.0, 1.0));
  const double redline = car.tune.real > 0 ? car.tune.redline : 6800, turning = std::min(1.2, drive.rpm / redline), speed = std::fabs(car.forwardSpeed);
  const double gas = car.tune.real > 0 ? car.gas * car.held : drive.gear < 0 ? car.controls.brake : car.controls.gas;
  const bool runs = drive.health > 0;
  car.water = std::max(0.0, car.water - dt * (car.leak / kDrains + (car.heat > 118 ? 0.02 : 0)));
  const double warms = car.tune.real > 0 && car.tune.warms > 0 ? 0.35 + 5.4 * car.tune.warms * gas * std::min(1.0, turning) : 0.35 + 3 * gas * turning;  // at 1 the radiator just keeps up
  double change = runs ? warms : 0;
  change -= 0.004 * (car.heat - 20) * (1 + speed / 15);                                     // air around it
  change -= 6 * std::min(1.0, car.water / 0.4) * std::clamp((car.heat - 88) / 10, 0.0, 1.0);  // the radiator, behind its thermostat
  if (runs && car.heat < 90 && car.water > 0.4) change = std::max(change, 0.0);  // it stays warm
  car.heat = std::clamp(car.heat + change * dt, 20.0, 150.0);
  if (runs && car.tune.real > 0 && car.tune.frail > 0) car.cooked = std::min(1.0, car.cooked + dt * car.tune.frail * gas * std::pow(std::min(1.05, drive.rpm / redline), 3));  // parts that bear more than they can
  if (car.heat > kSeizes) car.cooked = std::min(1.0, car.cooked + dt * (car.heat - kSeizes) / 10 / 12);
  drive.health *= car.cooked >= 1 ? 0 : (1 - 0.5 * car.cooked) * std::clamp(1 - (car.heat - 115) / 28, 0.4, 1.0);
}

double World::tornTank(const Car& car, double tough) const {
  double strain = 0; if (car.tankBeams.empty()) return 0;
  for (int i : car.tankBeams) strain += beams[i].alive ? std::min(std::fabs(strainOf(i)), 0.4) : 0.4;
  return kHole * std::clamp((strain / car.tankBeams.size() / tough - kTearsFrom) / kTearsFull, 0.0, 1.0);
}

// What the engine has done since the last look is taken from the tank, and what runs out through a hole.
void World::useFuel(Car& car, double dt) {
  car.hole = std::max(car.hole, tornTank(car, car.tough));
  const double used = car.work / car.joule; car.work = 0;
  car.sips += (used / dt - car.sips) * std::min(1.0, dt / 0.5);
  car.drips = car.fuel > 0 ? 1000 * 0.6 * car.hole * std::sqrt(2 * 9.81 * kDeep * std::max(0.02, car.fuel / car.tank)) : 0;  // Torricelli
  car.fuel = std::clamp(car.fuel + dt * (car.fills - car.drips) - used * car.haste, 0.0, car.tank);
  if (car.fuel <= (car.electric ? 5e-4 * car.tank : 0)) car.drive.health = 0;
  else if (car.electric) car.drive.health *= std::min(1.0, 0.15 + car.fuel / (0.03 * car.tank));  // a nearly empty battery gives less
  else if (car.fuel < kSputters && std::sin(time * 17) + std::sin(time * 7.3) > 1.6 * car.fuel / kSputters - 0.4) car.drive.health = 0;
}

void World::engineHealth(Car& car, double dt) {
  Drivetrain& drive = car.drive;
  if (terrain && pos[car.frameFront].z < terrain->here(pos[car.frameFront].x, pos[car.frameFront].y).water - kDrowned) car.drowned = true;
  if (!car.engineBeams.empty() && ++car.healthTick % 40 == 1) {  // it runs worse with each torn mount, and not at all without any
    double strain = 0;
    for (int i : car.engineBeams) strain += beams[i].alive ? std::min(strainOf(i), 0.5) : 1;
    drive.health = car.drowned || car.dead ? 0 : car.spare + (1 - car.spare) * std::clamp(1 - (strain / car.engineBeams.size() - 0.03) / 0.9, 0.0, 1.0);
    if (car.burnt > 0) drive.health *= 1 - car.burnt;
    if (car.suffers) { coolEngine(car, dt * 40); checkWheels(car, dt * 40); }
    if (car.fuels) useFuel(car, dt * 40);
  }
}

void World::vehicleForces(Car& car, double dt) {
  if (car.tracked) return tankForces(car, dt);
  if (car.towedBy >= 0) return trailerForces(car, dt);
  if (car.tune.real > 0 && !coasting && car.wheels.size() == 4) return realForces(car, dt);
  std::vector<Wheel>& wheels = car.wheels;
  Drivetrain& drive = car.drive;
  if (wheels.empty()) return;
  Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]);
  Vec3 v = (vel[car.frameFront] + vel[car.frameBack]) * 0.5;
  car.forwardSpeed = dot(v, ahead);
  double speed = std::fabs(car.forwardSpeed);

  double aside = std::sqrt(std::max(0.0, v.x * v.x + v.y * v.y - car.forwardSpeed * car.forwardSpeed));
  double soft = terrain ? 1 - terrain->at(pos[car.frameFront].x, pos[car.frameFront].y, pos[car.frameFront].z).firm : 0, from = kTripSpeed - (kTripSpeed - kTripSoft) * soft;
  double trip = coasting ? 0 : std::clamp((std::atan2(aside, speed) - kTripAngle + kTripEarly * soft) / kTripRange, 0.0, 1.0) * std::clamp((aside - from) / kTripMore, 0.0, 1.0);
  car.trip += (trip - car.trip) * std::min(1.0, dt * (trip > car.trip ? 12 : 1.5));  // once it tips, it keeps tipping

  // Pedals. The brake pedal selects reverse once the car has stopped, and the gas pedal selects first again.
  Controls c = car.controls;
  const bool hit = each ? car.touched : impactTime >= 0;
  if (coasting) { c = {}; c.brake = hit && !car.rolls ? 1 : 0; }
  bool wantsReverse = c.brake > 0 && c.gas == 0 && !coasting;
  if (drive.gear > 0 && wantsReverse && car.forwardSpeed < 0.5) drive.gear = -1;
  if (drive.gear < 0 && c.gas > 0 && car.forwardSpeed > -0.5) drive.gear = 1;
  double throttle = drive.gear > 0 ? c.gas : c.brake, braking = drive.gear > 0 ? c.brake : c.gas;
  if (!coasting && throttle == 0 && braking == 0 && speed < 0.4 && !rollsFree(car)) braking = standsFirm(car) ? 1 : 0.6;  // hold still when parked
  if (isLed(car) && !coasting) { braking = std::max(braking, car.rein); c.steer = std::clamp(car.follow / kDriving.steerMax, -1.0, 1.0); }

  if (car.lever == 0) car.pulledAt = speed;
  car.pulled = c.handbrake > 0 ? car.pulled + dt : 0;
  car.ready = c.handbrake > 0 ? kReady : std::max(0.0, car.ready - dt);
  car.stick = coasting ? 1 : 1 + kFastGrip * std::clamp((car.grip - 0.7) / 0.3, 0.0, 1.0) * std::clamp((speed - kFastFrom) / (kFastFull - kFastFrom), 0.0, 1.0);  // not for tall vehicles
  const bool slowing = c.handbrake > 0 && c.gas == 0 && car.pulledAt > kTurnSpeed;

  if (car.smooth && !coasting) {  // the keys turn a steering wheel; the wheel steers
    turnWheel(car, std::clamp(c.steer, -1.0, 1.0), speed, dt);
    c.steer = car.wheel;
  } else car.wheel = car.wheelRate = 0;
  const double turned = std::fabs(c.steer);

  // Steering: a key is either up or fully down, so stop turning the wheels where the front tires grip best. Past that
  // angle, measured from where the front axle is actually heading, they only slide. In a skid this also steers into it.
  const Handling& feel = coasting ? kTesting : kDriving;
  double target = std::clamp(c.steer, -1.0, 1.0) * feel.steerMax, spinRoom = 0;
  if (car.forwardSpeed > 3) {
    Vec3 front = vel[car.frameFront], left = unit(cross({0, 0, 1}, ahead));
    double heading = std::atan2(dot(front, left), dot(front, ahead));
    // A light car shakes a little in a bend. Steering by each shake of the axle would keep the car shaking. Catching a slide has to be quick, though.
    if (car.tune.aimCalm > 0 && !coasting) {
      const bool slides = car.drift > 0 || car.ready > 0 || std::fabs(heading) > kCalmUntil;
      heading = car.heading = slides ? heading : car.heading + (heading - car.heading) * std::min(1.0, dt * car.tune.aimCalm);
    }
    // Stability aid: steer back when the car turns faster than its grip can bend its path, which is how a spin starts.
    double yaw = dot(front - vel[car.frameBack], left) / length(pos[car.frameFront] - pos[car.frameBack]);
    car.yaw += (yaw - car.yaw) * std::min(1.0, dt * kYawSmooth);  // the body's own shaking must not reach the steering, or both would shake
    double extra = std::fabs(yaw) - feel.yawGrip * car.grip * car.stick / car.forwardSpeed;
    // Sliding sideways: a loose steering wheel turns into the slide by itself, which catches the car. Whoever keeps steering
    // the other way holds part of that back, and the slide lasts longer.
    double slide = c.steer * heading < 0 ? std::clamp((std::fabs(heading) - 0.25) / 0.25, 0.0, 1.0) : 0;
    // With no key held the front wheels work against whatever turning is left, so the car straightens out at once. In a
    // slide, or with locked rear wheels that let the tail wander, they also follow the road.
    double most = feel.steerSlip + (feel.steerMax - feel.steerSlip) * std::clamp((8 - car.forwardSpeed) / 5, 0.0, 1.0);
    // Braking presses the front tires down and lifts the rear ones: at speed the nose would then turn in too hard for the tail to follow.
    if (!coasting && c.handbrake == 0) most *= 1 - kBrakeSteer * braking * std::clamp((car.forwardSpeed - 20) / 30, 0.0, 1.0);
    // The steering wheel's whole travel covers just what the front tires can use, so half a turn is half a bend.
    if (car.smooth && !coasting) target = c.steer * most + heading * turned
        + (1 - turned) * heading * std::max(car.lever, std::clamp((std::fabs(heading) - 0.2) / 0.3, 0.0, 1.0)) - std::max(0.0, 1 - 4 * turned) * kCalm * car.yaw;
    else if (c.steer == 0 && !coasting) target = heading * std::max(car.lever, std::clamp((std::fabs(heading) - 0.2) / 0.3, 0.0, 1.0)) - kCalm * car.yaw;
    if (extra > 0 && (c.handbrake == 0 || slowing)) target -= std::copysign(extra * kYawAid * (1 - slide), yaw);
    if (car.shoved > 0) target = c.steer * most;  // pushed round by another car: only the driver can catch that
    double best = std::clamp(target, heading - most, heading + most);
    target = std::clamp(best * (1 - kOwnWay * slide), -feel.steerMax, feel.steerMax);
    if (c.steer == 0) target *= 1 - 0.7 * car.trip;  // nor does the steering catch such a skid by itself
    target -= coasting ? 0 : unsway(car, dt, turned * turned);
    double was = car.slide;
    car.slide = std::fabs(heading);
    car.slideRate += ((car.slide - was) / dt - car.slideRate) * std::min(1.0, dt * 25);
    // A slide counts as a drift from a clear angle on, and until the driver ends it or the car has straightened out.
    car.loose = 0;
    if (c.steer * heading > 0) car.drift = 0;  // swinging over to the other side: that slide has to build up first
    bool held = !coasting && !slowing && (!car.smooth || turned > 0.1) && c.steer * heading < 0 && (throttle > 0 || c.handbrake > 0) && (car.drift > 0 || car.ready > 0) && car.slide > (car.drift > 0 || c.handbrake > 0 ? 0.03 : kDriftStart);
    car.drift = std::clamp(car.drift + (held ? 25 : -4) * dt, 0.0, 1.0);
    if (held) {
      double off = (c.handbrake > 0 ? kHandbrakeAngle + kSpinAngle * std::clamp((car.pulled - 1) / 0.6, 0.0, 1.0) : kDriftAngle) * (0.35 + 0.65 * turned) - car.slide;
      const double share = std::clamp(kDriftBase + kDriftHold * off - kDriftCalm * car.slideRate, -1.0, 1.0);
      const double into = std::copysign(kDriftFull * (1 - std::cbrt(1 - std::fabs(share))), share);  // a tire's grip against its angle, the other way round
      const double hold = std::clamp(heading + (c.steer > 0 ? into : -into), -kDriftFar, kDriftFar);
      const double help = car.drift * (1 - car.trip);  // none any more once the car is right across the road
      target += (hold - target) * help;
      car.loose = help * std::clamp(1.1 + 2.4 * (off - kDriftLead * car.slideRate), 0.0, 1.0);
      spinRoom = kDriftSpin * car.loose;
    }
  }
  car.aim += std::clamp(target - car.aim, -feel.steerRate * dt, feel.steerRate * dt);
  double shown = target;
  if (!coasting && turned > 0 && car.forwardSpeed > 3) {
    const double least = turned * (kHeldTurn + kHeldSlide * std::min(1.0, car.slide / kHeldFull));
    shown = c.steer > 0 ? std::max(target, least) : std::min(target, -least);
  }
  car.steer += std::clamp(shown - car.steer, -feel.steerRate * dt, feel.steerRate * dt);
  const double both[2] = {car.steer, car.steer};
  steerWheels(car, both, coasting);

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
    auto rpmIn = [&](int gear) { return roadRpm * kGears[gear - 1] / kGears[drive.gear - 1]; };
    int gear = drive.gear;
    // Off the gas it stays in gear, ready to pull again; on the gas it drops straight to the gear that pulls hardest.
    if (roadRpm > (braking > 0 ? 5900 : 4200 + 1700 * throttle) && gear < 5) gear++;
    else while (gear > 1 && rpmIn(gear - 1) < 2100 + 2900 * throttle) gear--;
    if (gear != drive.gear) { drive.shiftTimer = gear > drive.gear ? kUpshiftTime : kDownshiftTime; drive.gear = gear; }
    wheelRpm = std::fabs(spin * ratio()) * 9.5493;
  }
  double rpm = std::max(wheelRpm, 900 + 1600 * throttle);  // the clutch slips below this
  drive.rpm += (std::min(rpm, 7400.0) - drive.rpm) * std::min(1.0, dt * 25);
  engineHealth(car, dt);
  // Full gas in a bend would only push the car wide, so the engine is held back there, but not in a drift.
  double pull = 1 - kCornerCut * std::fabs(c.steer) * (1 - car.drift) * std::clamp((car.forwardSpeed - 5) / 5, 0.0, 1.0);
  double crank = drive.shiftTimer > 0 || coasting ? 0
      : throttle > 0 ? pull * kPower * car.power * engineTorque(rpm) * throttle * drive.health : rollsFree(car) ? 0 : -kEngineBraking * car.heft * std::min(1.0, std::fabs(spin) / 10);
  if (car.fuels) {
    const double turns = rpm / 9.5493, rubs = car.electric ? 0 : kEngineBraking * car.heft * (0.35 + 0.65 * rpm / 6800);
    if (car.electric || throttle > 0 || speed < 2) car.work += (std::max(crank, car.electric ? -1e9 : 0.0) + (drive.health > 0 ? rubs : 0)) * turns * dt;  // coasting in gear needs none
  }
  double axle = driven ? crank * std::fabs(ratio()) * kEfficiency / driven : 0;
  double direction = throttle > 0 ? (drive.gear > 0 ? 1 : -1) : (spin >= 0 ? 1 : -1);

  car.lever += std::clamp(c.handbrake - car.lever, -kLeverRate * dt, kLeverRate * dt);
  const double steady = slowing && speed > 3 ? std::clamp((0.3 - car.slide) / 0.2, 0.0, 1.0) : 1;  // the rear brakes let go as the tail steps out
  const double bend = std::clamp((speed - 5) / 5, 0.0, 1.0) * std::min(1.0, std::max(turned, car.slide * 5));
  const double tail = std::clamp((speed - 5) / 5, 0.0, 1.0) * std::clamp((car.slide - kTailFrom) / (kTailFull - kTailFrom), 0.0, 1.0);
  // Braked in a bend, the car would swing: turn less, then too much. How far it is off a steady turn, rad/s, times how hard that is met.
  const double off = car.tune.steady * braking * turned * std::clamp((speed - 8) / 6, 0.0, 1.0) * (car.yaw - c.steer * kSteadyTurn * feel.yawGrip * car.grip * car.stick / std::max(speed, 8.0));
  for (Wheel& w : wheels) {
    bool attached = isOn(w);
    double torque = w.driven && attached ? axle * direction : 0;
    if (throttle > 0) torque *= std::clamp(1 - (std::fabs(w.slip) - 0.17 - spinRoom) / 0.12, 0.0, 1.0);  // traction control
    double brake = braking * w.brakeTorque * (coasting ? 1 : kBrakePower + (1 - kBrakePower) * bend);
    if (speed > 2 && !coasting) {  // ABS
      brake *= std::clamp(1 - (std::fabs(w.slip) - (kBrakeSlip + (kBendSlip - kBrakeSlip) * bend)) / 0.1, 0.0, 1.0);
      if (!w.steered) brake *= 1 - tail;
    }
    if (off != 0) brake *= std::clamp(1 - ((&w - wheels.data()) % 2 ? -off : off), 0.15, 1.0);
    if (!coasting && car.brakePower < 1) brake = std::min(brake, car.brakePower * braking * w.most);
    // Far turned wheels, as when countersteering, brake less: the pulsing of the ABS would shake them and bend the steering.
    if (w.steered && !coasting) brake *= 1 - 0.65 * std::clamp((std::max(std::fabs(car.steer), std::fabs(car.aim)) - 0.18) / 0.2, 0.0, 1.0);
    if (w.handbrake) brake = std::max(brake, car.lever * steady * kHandbrakeTorque * car.heft * (slowing ? std::clamp(1 - (std::fabs(w.slip) - kHandbrakeSlip) / 0.1, 0.0, 1.0) : 1));
    else if (slowing) brake = std::max(brake, car.lever * kHandbrakeFront * w.brakeTorque);
    if (!attached) brake = 0;
    w.braked = attached && !coasting && speed > 1 ? braking * std::min(1.0, (speed - 1) / 2) * (drive.gear > 0) : 0;
    w.bite = w.braked * (w.steered ? 1 - bend : 1); w.braked *= 1 - bend;
    if (slowing && attached) w.braked = std::max(w.braked, car.lever);  // in a bend only the rear tires get it, which keeps the tail in line
    tireForces(car, w, torque, brake, dt);
  }
  if (!coasting) moreBraking(car, braking, dt);

  double k = ice || (each && !hit) ? 0 : kDragArea * length(v) / car.mass;
  for (int i = car.firstNode; i < car.endNode; i++) {
    Vec3 f = vel[i] * (-k * nodes[i].mass);
    push(i, f);
    e_.drag -= dot(f, vel[i]) * dt;
  }
}

// Brakes set stronger than standard. The tires already hold all they can, so what is more than that slows the whole car evenly:
// it can't turn the car, tip it over or tear the suspension off. As it follows what the tires do, there is less of it on ice and none in the air.
void World::moreBraking(Car& car, double pedal, double dt) {
  double held = 0;
  if (car.brakePower > 1 && pedal > 0) for (const Wheel& w : car.wheels) held += std::max(0.0, car.forwardSpeed > 0 ? -w.along : w.along);
  car.extra += (held * std::max(0.0, car.brakePower - 1) - car.extra) * std::min(1.0, dt * 30);
  if (car.extra < 1 || pedal <= 0) { car.extra = 0; return; }
  Vec3 v = (vel[car.frameFront] + vel[car.frameBack]) * 0.5; v.z = 0;
  const double k = car.extra / (car.mass * std::max(length(v), 1.0));
  for (int i = car.firstNode; i < car.endNode; i++) { Vec3 f = vel[i] * (-k * nodes[i].mass); f.z = 0; push(i, f); e_.brakes -= dot(f, vel[i]) * dt; }
}

void World::tireForces(Car& car, Wheel& w, double driveTorque, double brakeTorque, double dt) {
  Vec3 hub = (pos[w.right] + pos[w.left]) * 0.5, v = (vel[w.right] + vel[w.left]) * 0.5;
  Vec3 axis = unit(pos[w.left] - pos[w.right]);

  const bool kReal = car.tune.real > 0 && !coasting;
  // Every surface the wheel touches pushes back; the most loaded one also provides grip.
  const double lost = 1 - w.air, radius = w.radius * (1 - kFlatRadius * lost);
  Vec3 normal{}; double reach = radius, best = 0, load = 0;
  Vec3 across = pos[w.left] - pos[w.right], turning = vel[w.left] - vel[w.right];
  double width = length(across);
  auto reachToward = [&](Vec3 n) { double c = dot(n, axis); return radius * std::sqrt(std::max(0.0, 1 - c * c)); };  // tilted wheels reach less far
  bool stone = false;
  auto touch = [&](Vec3 n, double dist, bool obstacle) {
    double depth = reachToward(n) - dist;
    if (depth <= 0) return;
    double vn = dot(v, n), damp = -kTireDamping * car.heft * vn, push0 = kTireStiffness * car.heft * depth, f = push0 + damp;
    if (f < 0) { damp -= f; f = 0; }
    // Pressing on the rim also tips the wheel flat against the surface.
    double c = dot(n, axis), flat = std::max(reachToward(n) / radius, 1e-3);
    Vec3 tip = (n - axis * c) * (push0 * radius * c / (flat * width));
    push(w.left, tip); push(w.right, tip * -1);
    e_.contact += 0.5 * kTireStiffness * car.heft * depth * depth - (push0 * vn + dot(tip, turning)) * dt;
    e_.tires -= damp * vn * dt;
    if (stone && w.steered) {  // from ahead it pushes next to the pivot of the steering, as on real cars, or every stone would tear the wheel around
      const int inner = dot(pos[w.left] - pos[w.top], pos[w.left] - pos[w.top]) < dot(pos[w.right] - pos[w.top], pos[w.right] - pos[w.top]) ? w.left : w.right;
      const Vec3 up{0, 0, n.z * f}, back{n.x * f, n.y * f, 0};
      push(w.right, up * 0.5); push(w.left, up * 0.5); push(inner, back);
    } else { push(w.right, n * (f / 2)); push(w.left, n * (f / 2)); }
    if (obstacle) feel(car, n * f, hub - n * dist);
    if (f > best) { best = load = f; normal = n; reach = std::max(dist, 0.1); }
  };
  double firm = 1;  // 1 asphalt, about 0.6 gravel, 0.16 grass
  // Holes, rocks and curbs smaller than the wheel: it is a round disc that meets them wherever they are nearest to its hub, in up to
  // two places, one below and one ahead. As wide as the tire: the highest ground under its middle and its two edges counts.
  const auto disc = [&](auto&& height, double rough) {
    const double half = kTireHalfWidth * (car.heft > 2 ? 1.6 : 1);
    const Vec3 along = cross(axis, {0, 0, 1}), way = length(along) > 0.05 ? unit(along) : Vec3{1, 0, 0}, out = cross({0, 0, 1}, way);
    constexpr int kLooks = 19;
    const double step = 2.1 * radius / (kLooks - 1);
    if (w.steered && !coasting && beams[w.steerRod].alive && std::fabs(w.askew) < 0.1) {
      // The stop of the steering. At full lock a stone could press the wheel past the point where its rod folds over to the other side.
      const Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]);
      const double off = std::atan2(ahead.x * way.y - ahead.y * way.x, ahead.x * way.x + ahead.y * way.y) - car.steer, over = std::fabs(off) - kSteerPlay;
      if (over > 0 && over < 1.5) {
        const Vec3 arm = pos[w.left] - pos[w.right];
        const double turning = cross(arm, vel[w.left] - vel[w.right]).z / dot(arm, arm);
        const Vec3 back{0, 0, car.heft * (-kSteerStop * std::copysign(std::min(over, 0.4), off) - kSteerDamp * turning)};
        couple(w.right, w.left, back); couple(w.mountA, w.mountB, back * -1);
      }
    }
    double at[kLooks], high[kLooks], lean[kLooks];
    for (int i = 0; i < kLooks; i++) {
      at[i] = (i - (kLooks - 1) / 2) * step;
      const double x = hub.x + way.x * at[i], y = hub.y + way.y * at[i];
      const double a = height(x + out.x * half, y + out.y * half), b = height(x - out.x * half, y - out.y * half);
      high[i] = std::max({a, b, height(x, y)}); lean[i] = std::clamp((a - b) / (2 * half), -1.0, 1.0);
      if (Vec3 up; rough > 0) high[i] += bumpAt(x, y, rough, up);
    }
    // The nearest point of each straight piece between two of these places; then the pieces nearer than both their neighbours.
    double far[kLooks - 1], where[kLooks - 1];
    for (int i = 0; i + 1 < kLooks; i++) {
      const double dz = high[i + 1] - high[i], u = std::clamp((-at[i] * step + (hub.z - high[i]) * dz) / (step * step + dz * dz), 0.0, 1.0);
      where[i] = u; far[i] = std::hypot(at[i] + u * step, high[i] + u * dz - hub.z);
    }
    int found = 0; double last = -1e9;
    for (int i = 0; i + 1 < kLooks && found < 3; i++) {
      if (far[i] >= radius || (i > 0 && far[i - 1] < far[i]) || (i + 2 < kLooks && far[i + 1] <= far[i])) continue;
      const double u = where[i], s = at[i] + u * step, z = high[i] + u * (high[i + 1] - high[i]);
      if (s - last < 0.25 * radius || far[i] < 1e-3) continue;  // the same place once more
      Vec3 n = (way * -s + Vec3{0, 0, hub.z - z}) * (1 / far[i]);
      const double tilt = lean[i] + u * (lean[i + 1] - lean[i]);
      const Vec3 to = way * s + Vec3{0, 0, z - hub.z};
      n = unit(n - out * (tilt * std::max(n.z, 0.0)));
      const double c = dot(n, axis), most = half / radius;  // the push meets the tread, so its lever is no longer than half the tire's width
      if (std::fabs(c) > most) n = unit(n - axis * (c - std::copysign(most, c)));
      stone = true; touch(n, -dot(to, n), false); stone = false;
      last = s; found++;
    }
  };
  if (terrain) {
    const Terrain& here = terrain->here(hub.x, hub.y); Terrain::Spot s = terrain->smoothAt(hub.x, hub.y, hub.z);
    firm = s.firm; double a, b;
    if (soft) { sink(car, w, hub, v, axis, radius, dt); soil(car, w, hub, radius, firm, dt); }
    if (Terrain::Spot under{-1e9, {}, 0}; !here.fineSide || !here.uneven(hub.x, hub.y, 1.1 * radius) || here.onDeck(hub.x, hub.y, hub.z, under)) {
      const Terrain* const p = here.patches.empty() ? nullptr : here.patchAt(hub.x, hub.y);
      if (soft && (w.sunk > 0 || soft->near(hub.x, hub.y, 1.1 * radius))) {  // as deep as it stands itself, or as others have pressed it
        const double sx = -s.up.x / s.up.z, sy = -s.up.y / s.up.z;
        disc([&](double x, double y) { return (p ? p->smoothAt(x, y).height : s.height + sx * (x - hub.x) + sy * (y - hub.y)) - std::max(w.sunk, soft->press(x, y)); }, 0);
      } else if (p) disc([&](double x, double y) { return p->smoothAt(x, y).height; }, 0);
      else touch(s.up, (hub.z - s.height) * s.up.z, false);
    } else {  // near a curb: the wide ground is as good as level under one wheel
      const Terrain::Spot wide = terrain->smoothAt(hub.x, hub.y); const double sx = -wide.up.x / wide.up.z, sy = -wide.up.y / wide.up.z;
      disc([&](double x, double y) { return wide.height + sx * (x - hub.x) + sy * (y - hub.y) + terrain->fineAt(x, y, a, b); }, 0);
    }
  } else if (yard && yard->covers(hub.x, hub.y, 1) && hub.z < 6 + yard->highest(hub.x - 0.8, hub.y - 0.8, hub.x + 0.8, hub.y + 0.8) && yard->highest(hub.x - 0.8, hub.y - 0.8, hub.x + 0.8, hub.y + 0.8) > 0) {
    disc([&](double x, double y) { return yard->smoothAt(x, y).height; }, kReal ? surfaceAt(1).rough : 0);
  } else if (const double rough = kReal ? surfaceAt(1).rough : 0; rough > 0) {
    Vec3 up; double h = bumpAt(hub.x, hub.y, rough, up);
    touch(up, (hub.z - h) * up.z, false);
  } else touch({0, 0, 1}, hub.z, false);
  for (int near : car.wheelSolids) {  // out through the face the wheel is least deep in, so rounding a corner is smooth
    const Solid& o = solids[near];
    double least = 1e9, dist = 0; Vec3 n{};
    for (const Face& f : o.faces) {
      double d = dot(f.n, hub) - f.d, depth = reachToward(f.n) - d;
      if (depth < least) { least = depth; dist = d; n = f.n; }
      if (least <= 0) break;
    }
    if (least > 0 && o.mover >= 0) { const Vec3 by = movers[o.mover].v, was = v, before = force[w.left] + force[w.right]; v = v - by; touch(n, dist, true); v = was; e_.work += dot(force[w.left] + force[w.right] - before, by) * dt; }
    else if (least > 0) touch(n, dist, !o.isRamp || (each && std::fabs(n.z) < 0.1));
  }
  for (int near : car.wheelPoles) {
    const Pole& o = poles[near]; if (hub.z - radius > o.height || hub.z + radius < o.bottom) continue;
    Vec3 d{hub.x - o.x, hub.y - o.y, 0};
    if (length(d) < o.radius + radius) touch(unit(d), length(d) - o.radius, true);
  }
  w.load = load; if (load > kLands * car.mass * 9.81 / double(car.wheels.size())) knock(car);
  if (car.suffers) {
    if (load > (normal.z < 0.5 ? kBurst : kBurstDown) * kTireStiffness * car.heft) w.hiss = 1.6;
    w.air = std::max(0.0, w.air - w.hiss * dt);
  }

  // Tread as a spring that is dragged by sliding and released by rolling. It grips at a standstill as well as at speed.
  double tireTorque = 0;
  Handling tires = coasting ? kTesting : kDriving;
  double tread = kTreadStiffness, dig = kDig * (1 - firm);
  Surface on = ground || kReal ? surfaceAt(firm) : Surface{};
  if (w.mired && kReal && firm < 0.15) on.roll = surfaceAt(0.15).roll;  // how hard it is to press through is known better there, see soft.cpp
  if (!kReal) tread *= car.heft;
  tread *= 1 - (kReal || w.steered ? kFlatTread : 0.2) * lost;
  if (kReal) {
    const Tune& t = car.tune;
    const double relative = std::max(load, 50.0) / t.loadRef, soft = std::clamp((1 - on.grip) / 0.4, 0.0, 1.0) * (on.water > 0.5 || on.grip < 0.2 ? 0 : 1);
    tires.tipping = 1;
    tires.peak = (w.steered ? t.gripF : t.gripR) * on.grip * (1 + 0.25 * t.loose * soft) * (1 - 0.38 * t.bald * std::max(on.water, soft));
    tires.slide = tires.peak * std::min(1.0, t.slide * on.slide);
    tires.front = tires.rear = std::clamp(1 - t.loadSense * std::log2(relative), 0.6, 1.25);  // more load, but less than that more grip
    const double lean = dot(axis, normal); tires.front *= 1 - std::min(0.5, 1.5 * lean * lean); tires.rear *= 1 - std::min(0.5, 1.5 * lean * lean);  // on its edge it has less tread down
    // On standing water a fast tire starts to float, a lightly loaded one sooner.
    if (on.water > 0) { const double from = 21 * std::sqrt(std::min(relative, 1.5)); const double lost = on.water * std::clamp((std::fabs(car.forwardSpeed) - from) / 40, 0.0, 0.6); tires.front *= 1 - lost; tires.rear *= 1 - lost; }
    tread *= (w.steered ? t.treadF : t.treadR) * std::sqrt(std::min(relative, 3.0)) * on.stiff;
    dig = on.dig * (1 - 0.4 * t.loose);
    w.ground = on;
    car.trip = 0; car.stick = 1; car.loose = 0;
  }
  if (w.mired) dig += 1.4 * std::min(1.0, w.sunk / 0.15);  // the sides of its rut hold it
  if (car.tracked) { tires.tipping = 1; tires.rear = 1; }
  const double tipping = tires.tipping / (car.stick * car.stick) * (1 - car.trip);
  // What tips a skidding car goes straight into its body, from side to side: through the suspension it would tear the arms off.
  const Wheel& opposite = car.wheels[(&w - car.wheels.data()) ^ 1];
  const int rollA = w.mountA, rollB = opposite.mountA;
  const double bodily = kTripBite * car.trip;
  double grip = ice || (coasting && !(each ? car.touched : impactTime >= 0)) ? 0 : w.steered ? tires.front : tires.rear;
  // Only a wheel that has stopped turning loses grip, and it gets it back as it rolls again.
  if (w.handbrake && !coasting && !kReal) grip *= 1 - (1 - kLockedGrip) * std::clamp((std::fabs(w.slip) - 0.3) / 0.5, 0.0, 1.0);
  if (!kReal) grip *= (car.tracked ? 1 : kSoftGrip + (1 - kSoftGrip) * firm) * car.stick * car.grip * (w.steerRod < 0 ? car.tail : 1) * (1 + (car.heft > 2 ? 0 : kBrakeGrip) * w.bite * firm * (2 - car.stick));
  if (car.tracked) grip *= ground == 1 || ground > 6 || !terrain ? kTrackGrip[ground] : 1 - 0.02 * (1 - firm);
  else if (ground && !kReal && !coasting) grip *= on.grip / Surface(terrain ? surfaceIn(0, firm) : Surface{}).grip;
  // Steep earth gives way under the wheels, so that the hills around the park keep everyone in. Roads are never that steep.
  // The tail that is pushed lets go. The easy tires hold on much harder, and would trip the car over once it is across the road: there all four slide.
  if (car.shoved > 0 && (!w.steered || (!kReal && car.slide > 0.6))) grip *= 1 - car.shoved * (kReal ? 1 : 1.2);
  if (terrain && firm < 0.5) grip *= std::clamp((normal.z - 0.78) / 0.1, 0.25, 1.0);
  grip *= 1 - (kReal || w.steered ? kFlatGrip : 0.15) * lost;  // the easy handling does not let the tail go
  if (w.mired && !car.tracked) {  // mud fills the tread of a spinning tire, sand runs away under it; coarse tread throws the mud out again
    const double coarse = kReal ? car.tune.loose : 0.3; const double in = std::min(1.0, w.sunk / 0.12);
    grip *= (1 - (w.muddy ? 0.32 - 0.16 * coarse : 0.34 - 0.22 * coarse) * in) * (1 - (w.muddy ? 0.52 - 0.24 * coarse : 0.45 - 0.15 * coarse) * in * std::clamp((std::fabs(w.slid) - 0.6) / 4, 0.0, 1.0)) * (kReal ? 1 + 0.26 * car.tune.knobs * in : 1);
  }
  else if ((w.caked > 0 || w.dusty > 0) && !car.tracked) {  // on firm ground it runs on what still sticks to it
    const double coarse = kReal ? car.tune.loose : 0.3; grip *= (1 - (0.42 - 0.15 * coarse - (kReal ? 0.1 * car.tune.knobs : 0)) * w.caked) * (1 - 0.12 * w.dusty);
  }
  const double inBody = kBodyBrake * w.braked;
  w.most = tires.peak * grip * (kReal ? 1 + kLongGrip * std::min(1.0, on.grip / 0.3) : 1) * load * reach;
  const double rolling = kRollingResistance * (kReal ? on.roll : 1 + kSoftDrag * (1 - firm) + (w.mired ? 0 : 26 * deepIn(firm))) + kFlatDrag * lost;
  Vec3 forward = unit(cross(axis, normal));
  if (const double off = car.aim - car.steer; w.steered && off != 0 && beams[w.steerRod].alive) forward = forward * std::cos(off) + cross(normal, forward) * std::sin(off);
  // The steering is dragged to the side of the flat tire, and both front wheels with it.
  if (const double drag = opposite.air - w.air; drag != 0 && w.steered) forward = forward + cross(normal, forward) * (kFlatPull * (car.heft > 2 ? 2.5 : 1) * drag * ((&w - car.wheels.data()) % 2 ? -1 : 1));
  if (load > 0 && grip > 0 && dot(forward, forward) > 0.5) {
    Vec3 side = cross(normal, forward);
    double roll = std::fabs(w.spin) * reach;
    // Sliding is measured where the tire meets the ground, including the upright's own tilting. The tire force tilts the
    // upright, so leaving that motion out would feed energy into the suspension.
    Vec3 arm = pos[w.left] - pos[w.right];
    Vec3 tilt = cross(arm, vel[w.left] - vel[w.right]) * (1 / dot(arm, arm));
    Vec3 patch = v + cross(tilt, normal * (-reach * tipping));
    if (bodily > 0) {
      Vec3 wide = pos[rollA] - pos[rollB];
      patch = patch + cross(cross(wide, vel[rollA] - vel[rollB]) * (1 / std::max(dot(wide, wide), 0.05)), normal * (-reach * bodily));
    }
    double sLong = dot(patch, forward) - w.spin * reach, sLat = dot(patch, side);
    w.slid = sLong;
    double decay = 1 / (1 + roll * dt / kRelaxLength);
    w.slipLong = (w.slipLong + sLong * dt) * decay;
    w.slipLat = (w.slipLat + sLat * dt) * decay;
    // A rolling tire first flexes; only slip beyond what the tread can stretch is real sliding, which costs grip.
    double flex = 3 * tires.peak * load / tread * roll / kRelaxLength;
    double sliding = std::max(0.0, std::hypot(sLong, sLat) - flex);
    const double fade = coasting ? kSlideSpeed : std::max(kSlideSpeed, kSlideShare * roll);
    double mu = tires.slide + (tires.peak - tires.slide) / (1 + (sliding / fade) * (sliding / fade));
    mu *= grip;
    const double lever = kReal && !w.steered ? car.lever : 0;
    mu *= 1 - kLeverGrip * lever;
    double bend = std::hypot(w.slipLong, w.slipLat);
    if (kReal && bend > 1e-9 && w.slipLong * dot(v, forward) > 0) mu *= 1 + kLongGrip * (1 - lever) * std::min(1.0, on.grip / 0.3) * std::fabs(w.slipLong) / bend;
    double full = 3 * mu * load / tread;
    if (bend > full) { w.slipLong *= full / bend; w.slipLat *= full / bend; bend = full; }
    double q = bend / full, f = bend > 1e-12 ? mu * load * (1 - (1 - q) * (1 - q) * (1 - q)) / bend : 0;
    double damp = kTreadDamping * car.heft * (1 - q);  // steadies a parked car; gone once the tire slides
    double fLong = -f * w.slipLong - damp * sLong * std::min(1.0, 0.5 / std::max(roll, 0.5));
    double fLat = -f * w.slipLat - damp * sLat * std::min(1.0, 0.5 / std::max(roll, 0.5));
    if (!w.steered) fLat *= 1 - (1 - kDriftGrip) * car.loose;
    if (!coasting) fLat *= 1 + dig * std::clamp((std::fabs(sLat) - kDigSpeed) / 5, 0.0, 1.0);
    Vec3 ft = forward * fLong + side * fLat;
    const Vec3 direct = forward * (fLong * inBody), hubs = ft - direct;
    push(w.right, hubs * 0.5); push(w.left, hubs * 0.5);
    if (w.steered && car.tune.steerTrue != 0) {  // the pull along the wheel acts beside its pivot and turns it: in a bend the loaded one straightened under braking
      const Vec3 mid = (pos[w.top] + pos[w.bottom]) * 0.5; const double beside = dot(hub - mid, axis);
      couple(w.right, w.left, normal * (car.tune.steerTrue * beside * fLong * (1 - inBody)));
    }
    push(w.mountA, direct * 0.5); push(w.mountB, direct * 0.5);
    e_.work += dot(direct, (vel[w.mountA] + vel[w.mountB] - vel[w.right] - vel[w.left]) * 0.5) * dt;
    e_.tires -= (fLong * sLong + fLat * sLat) * dt;
    tireTorque = -fLong * reach - rolling * load * reach * std::clamp(w.spin, -1.0, 1.0);
    e_.tires += rolling * load * reach * std::clamp(w.spin, -1.0, 1.0) * w.spin * dt;
    // The force acts at the ground, so it also tilts the upright (its part about the axle spins the wheel instead).
    Vec3 m = cross(normal * (-reach * tipping), ft);
    m = m - axis * dot(m, axis);
    double before = e_.work;
    couple(w.right, w.left, m);
    if (bodily > 0) couple(rollA, rollB, cross(normal * (-reach * bodily), ft));
    e_.work = before;
    double vRoll = dot(v, forward);
    w.along = fLong; w.across = fLat; w.slipAngle = std::atan2(sLat, std::max(std::fabs(vRoll), 0.5)); w.forward = forward; w.normal = normal; w.touch = hub + normal * -reach;
    w.skid = sliding * std::min(1.0, load / 3000) * std::clamp((firm - 0.6) / 0.3, 0.12, 1.0);  // tires only squeal on asphalt
    w.slip = std::fabs(vRoll) > 1 || roll > 1 ? sLong / std::max({std::fabs(vRoll), roll, 2.0}) : 0;
  } else {
    w.slipLong = w.slipLat = w.slip = w.skid = w.along = w.across = w.slipAngle = w.slid = 0;
  }

  // Brake pads grip the disc through a stiff spring that slips at the brake's limit. They act between the wheel and its
  // upright, not the world, so a locked wheel follows the suspension.
  Vec3 post = pos[w.top] - pos[w.bottom];
  double upright = dot(cross(post, vel[w.top] - vel[w.bottom]), axis) / std::max(dot(post, post), 1e-4);
  double rub = w.spin - upright;
  w.padTwist += rub * dt;
  const double pad = kPadStiffness * car.heft;
  double used = pad * w.padTwist + kPadDamping * car.heft * rub;
  if (std::fabs(used) > brakeTorque) {
    used = std::copysign(brakeTorque, used);
    w.padTwist = used / pad;
  }
  double next = w.spin + (driveTorque + tireTorque - used) * dt / w.inertia, mid = 0.5 * (w.spin + next);
  e_.work += driveTorque * mid * dt;
  e_.brakes += used * mid * dt;
  w.spin = next;
  w.angle = std::fmod(w.angle + w.spin * dt, 2 * M_PI);

  if (used != 0) {
    couple(w.bottom, w.top, axis * (used * (1 - inBody)));
    if (inBody > 0) {
      couple(w.mountA, w.mountB, axis * (used * inBody));
    }
  }
  if (driveTorque != 0) couple(w.mountA, w.mountB, axis * -driveTorque);
}
