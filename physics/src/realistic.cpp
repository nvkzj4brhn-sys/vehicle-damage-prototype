// Realistic driving: what the driver, the powertrain, the brakes, the dampers and the air do to a car. The suspension's arms
// and springs are ordinary beams, and the tires are those of vehicle.cpp. Nothing here steers, holds or turns the car by itself,
// except the driver aids a real car has too: ABS, traction control and stability control, each of which can be off.
#include <algorithm>
#include <cmath>

#include "world.h"

namespace {
constexpr double kBottleFills = 60, kCoastTorque = 260;  // s to fill an empty nitrous bottle; N m a hybrid's motor holds back when rolling
constexpr double kGravity = 9.81;
constexpr double kHandLag = 0.5;   // a hand on the wheel already takes its time, so the front wheels follow it more closely than a key
constexpr double kRoomGrows = 0.06, kRoomShrinks = 0.6;  // s
constexpr double kFarthest = 62 * M_PI / 180;            // the inner front wheel; further, the steering rod would lose its hold
constexpr double kWheelbaseLeast = 1.5;
constexpr double kSwayReal = 2;  // times as firm a hand on the wheel as in the easy handling, whose tires find their way back sooner; light cars answer too sharply for that
constexpr double kTailTime = 0.35, kLowBelow = 7;       // s the rear wheels take from straight to all the way; m/s below which the low range goes in
constexpr double kPedalRate = 12, kLeverRate = 8;        // 1/s: a foot, or a key, needs a moment
constexpr double kClutchRate = 9;                       // 1/s, how fast the clutch closes
constexpr double kTwistStiffness = 1500, kTwistDamping = 4;  // of the driveline seen from the gearbox input, N m/rad and N m s/rad
constexpr double kSlipLock = 250;                       // N m s/rad, how a limited slip differential resists a difference in speed
constexpr double kValveCalm = 0.03;                      // s
constexpr double kHoldSlip = 3.5, kBestSlip = 0.92;        // ABS: share of the load it adds per unit of slip still to go; aims a little below the slip with the most grip
constexpr double kBendFront = 0.6, kBendRear = 0.3;      // ABS: the least share of that slip it leaves in a bend
// A drift begun with the handbrake. Alone, a car with its rear wheels locked is right round within a second, too fast to catch.
// So the driver gets help until it runs straight again: past the wanted angle the lever eases off, the front wheels point where
// the car is going, the gas closes and the outer front brake holds the nose. Holding the lever for longer still turns the car across.
constexpr double kSlideHeld = 0.56, kSlideCaught = 0.3, kSlideLeft = 0.1;     // rad: the angle with the steering held into the slide, and with countersteering; share of the help missing while it is held in: who does not countersteer can spin
constexpr double kSlideLead = 0.38, kSlideFull = 0.25;        // s it looks ahead, and rad past that angle for all of the help
constexpr double kSlideAcross = 1, kSlideLong = 1;           // rad more once the lever has been pulled for longer than this, s
constexpr double kKeySlip = 0.65;                        // a held key turns the wheels to this share of the slip angle with the most grip
constexpr double kDiscHeat = 3700;                      // J/K of one brake disc
constexpr double kFadeFrom = 420, kFadeRange = 380, kFadeMost = 0.55;  // degrees Celsius; share of the brake lost when glowing
constexpr double kStabilityYaw = 0.1, kStabilityFull = 0.35;           // rad/s off the driver's wish
constexpr double kTreadBase = 3e5 * 0.3;                // as in vehicle.cpp: stiffness times relaxation length
double toward(double now, double goal, double step) { return now + std::clamp(goal - now, -step, step); }
constexpr double kPropCalm = 0.05;  // s, so that a tire that hops does not shake the body
}  // namespace

// Springs that stiffen, dampers that resist rebound more than compression, and anti-roll bars. They act along the struts.
void World::suspensionForces(Car& car, double dt) {
  const Tune& t = car.tune;
  for (size_t i = 0; i + 1 < car.wheels.size(); i += 2) {
    const bool front = i == 0;
    const double progress = front ? t.progressF : t.progressR, bar = front ? t.barF : t.barR;
    const double extra = front ? t.reboundF - t.compressF : t.reboundR - t.compressR;
    double pressed[2] = {}, rate[2] = {};
    Vec3 along[2]; const Beam* strut[2] = {};
    for (int k = 0; k < 2; k++) {
      Wheel& w = car.wheels[i + k];
      w.pressed = w.strutForce = 0;
      if (w.strut < 0 || !beams[w.strut].alive) continue;
      const Beam& b = beams[w.strut];
      Vec3 d = pos[b.b] - pos[b.a];
      double len = length(d);
      strut[k] = &b; along[k] = d * (1 / len);
      pressed[k] = b.originalLength - len; rate[k] = -dot(vel[b.b] - vel[b.a], along[k]);
      w.pressed = pressed[k];
      double deep = std::max(pressed[k], 0.0), f = progress * deep * deep, damp = rate[k] < 0 ? extra * rate[k] : 0;
      e_.contact += progress * deep * deep * deep / 3 + f * rate[k] * dt;
      e_.damping += damp * rate[k] * dt;
      push(b.b, along[k] * (f + damp)); push(b.a, along[k] * -(f + damp));
      w.strutForce = b.stiffness * (b.restLength - len) + b.damping * rate[k] + f + damp;
    }
    // The arms do not lie level. So the tires that drive the car also pull the nose down in front and push the tail up behind, which takes away part of
    // how far it leans back under power. The load on the tires stays the same: that depends only on how hard the car accelerates and how high its weight is.
    if (const double slope = front ? t.propF : t.propR; slope > 0) for (int k = 0; k < 2; k++) {
      Wheel& w = car.wheels[i + k];
      const double way = car.drive.gear < 0 ? -1 : 1, drives = strut[k] && (front ? t.driveF > 0 || t.eMotor > 0 : t.driveF < 1) ? std::max(0.0, w.along * way) * way : 0;
      w.prop += (drives - w.prop) * std::min(1.0, dt / kPropCalm);
      if (!strut[k]) continue;
      const double f = (front ? -slope : slope) * w.prop / std::max(0.5, along[k].z);
      e_.contact += f * rate[k] * dt;
      push(strut[k]->b, along[k] * f); push(strut[k]->a, along[k] * -f);
    }
    if (!strut[0] || !strut[1] || bar <= 0) continue;
    const double lean = pressed[0] - pressed[1], f = bar * lean;
    e_.contact += 0.5 * bar * lean * lean + f * (rate[0] - rate[1]) * dt;
    for (int k = 0; k < 2; k++) {
      Vec3 p = along[k] * (k ? -f : f);
      push(strut[k]->b, p); push(strut[k]->a, p * -1);
      car.wheels[i + k].strutForce += k ? -f : f;
    }
  }
}

// Rear wheels that steer. Against the front ones the car turns in a much smaller circle, with them it moves sideways like a crab. The faster it goes the
// less they turn against the front ones, as that would throw the tail round.
void World::steerTail(Car& car, double dt) {
  const Tune& t = car.tune; const Controls& c = car.controls; const double v = std::fabs(car.forwardSpeed);
  auto fades = [&](double from, double to) { return std::clamp((to - v) / (to - from), 0.0, 1.0); };
  double goal = 0;
  if (c.tailWay == 1) goal = -car.steer / t.steerMax * t.tailMax * fades(5, 14);
  else if (c.tailWay == 2) goal = -car.steer / t.steerMax * t.tailMax * fades(8, 25);
  else if (c.tailWay == 3) goal = std::clamp(car.steer, -t.tailMax, t.tailMax);
  else if (c.tailWay == 4) goal = c.tail * t.tailMax * (0.1 + 0.9 * fades(8, 28));
  car.tailSteer = toward(car.tailSteer, goal, t.tailMax / kTailTime * dt);
  for (int k = 2; k < 4; k++) if (Wheel& w = car.wheels[k]; w.tailRod >= 0) pivotWheel(car, w, w.tailRod, car.tailSteer, false);
}

void World::realForces(Car& car, double dt) {
  const Tune& t = car.tune;
  Drivetrain& drive = car.drive;
  const Vec3 ahead = unit(pos[car.frameFront] - pos[car.frameBack]), left = unit(cross({0, 0, 1}, ahead));
  const Vec3 v = (vel[car.frameFront] + vel[car.frameBack]) * 0.5;
  car.forwardSpeed = dot(v, ahead);
  const double speed = std::fabs(car.forwardSpeed);
  const double gears[] = {t.gear1, t.gear2, t.gear3, t.gear4, t.gear5, t.gear6, t.gear7, t.gear8};
  const int top = std::clamp(int(t.gears), 1, 8);
  const double rps = 2 * M_PI / 60, idle = t.idle * rps, redline = t.redline * rps;
  auto isOn = [&](const Wheel& w) { for (int l : w.links) if (beams[l].alive) return true; return false; };

  // Pedals. With an automatic, the brake pedal selects reverse once the car has stopped, and the gas selects first again.
  Controls c = car.controls;
  const bool manual = t.manual > 0;
  if (!manual) {
    if (drive.gear > 0 && c.brake > 0 && c.gas == 0 && car.forwardSpeed < 0.5) drive.gear = -1;
    if (drive.gear < 0 && c.gas > 0 && car.forwardSpeed > -0.5) drive.gear = 1;
    car.shifts = 0;
  }
  const bool back = !manual && drive.gear < 0;
  double gas = back ? c.brake : c.gas, brake = back ? c.gas : c.brake;
  if (!manual && gas == 0 && brake == 0 && speed < 0.4 && !rollsFree(car)) brake = standsFirm(car) ? 1 : 0.6;  // hold still when parked
  if (isLed(car)) { brake = std::max(brake, car.rein); c.steer = std::clamp(car.follow / (car.byAngle ? 1 : t.steerMax), -1.0, 1.0); }
  car.gas = toward(car.gas, gas, kPedalRate * dt);
  car.brake = toward(car.brake, brake, (brake > car.brake ? kPedalRate : 2 * kPedalRate) * dt);
  car.lever = toward(car.lever, c.handbrake, kLeverRate * dt);

  // Steering. A key is either up or down, so it asks for as much lock as the front tires can use at this speed and on this
  // ground, and a little more. In a slide that is counted from where the car is heading, as countersteering needs it.
  const double wheelbase = std::max(kWheelbaseLeast, length(pos[car.wheels[0].right] - pos[car.wheels[2].right]));
  const double heading = car.forwardSpeed > 2 ? std::atan2(dot(vel[car.frameFront], left), car.forwardSpeed) : 0;
  const double mu = t.gripF * std::max(car.ground.grip, 0.1), best = 3 * mu * t.loadRef / (kTreadBase * t.treadF * std::max(car.ground.stiff, 0.2));
  double wish = std::clamp(c.steer, -1.0, 1.0);
  if (car.smooth) { turnWheel(car, wish, speed, dt); wish = car.wheel; } else car.wheel = car.wheelRate = 0;
  double useful = std::min(t.steerMax, wheelbase * mu * kGravity / std::max(speed * speed, 1.0) + kKeySlip * best);
  // It grows at once and shrinks slowly: else the wheels would swing to and fro with every small movement of the nose.
  const double room = wish * heading > 0 ? std::fabs(heading) : 0;
  car.room = wish * car.aim < 0 ? room : car.room + (room - car.room) * std::min(1.0, dt / (room > car.room ? kRoomGrows : kRoomShrinks));
  useful = std::min(t.steerMax, useful + car.room);
  if (t.tall > 0 && t.esc > 0) {  // tall ones fall over before their tires slide: with the driver aids on they only turn as sharply as they can stand
    const double stands = 0.5 * length(pos[car.wheels[0].left] - pos[car.wheels[1].right]) / (t.tall + t.taller * car.wheels[0].radius), most = std::clamp(1.2 * stands - 1.05, 0.3, 1.5);
    if (most < mu) useful = std::min(useful, (wheelbase * most * kGravity / std::max(speed * speed, 1.0) + kKeySlip * best * most / mu * most / mu) / (1 + (c.tailWay == 1 || c.tailWay == 2 ? t.tailMax / t.steerMax * std::clamp((25 - speed) / 17, 0.0, 1.0) : 0)));
  }
  // Let go, the wheels trail behind their steering axis: they turn to where the car is heading.
  // A hand that holds the wheel off its middle holds the front wheels too.
  const double free = car.byHand ? std::max(0.0, 1 - std::fabs(wish) / 0.08) : 1 - std::fabs(wish);
  const double loose = free * heading * std::clamp((std::fabs(heading) - 0.02) / 0.06, 0.0, 1.0);
  const bool tailed = t.tailMax > 0 && car.wheels[2].tailRod >= 0;
  double goal = std::clamp(car.byAngle ? c.steer : wish * useful + loose, -t.steerMax, t.steerMax);
  if (tailed && std::fabs(car.tailSteer) > 0.02 && !car.byAngle && car.drift == 0) goal = wish * useful;  // the rear wheels push it sideways: the driver holds the front ones where they are
  // How far the tail is out, + when the car moves to the left of its nose, and whether that is a drift the driver wanted.
  const double before = car.slide, out = car.forwardSpeed > 2 ? std::atan2(dot(v, left), car.forwardSpeed) : 0;
  car.slide = out; car.slideRate += ((out - before) / dt - car.slideRate) * std::min(1.0, dt * 25);
  car.pulled = c.handbrake > 0 ? car.pulled + dt : 0;
  const bool own = car.shoved == 0 && !car.pushing && car.forwardSpeed > 4;
  if (own && c.handbrake > 0 && std::fabs(wish) > 0.05) car.drift = 1;
  else if (!own || (c.handbrake == 0 && std::fabs(out) < 0.1 && std::fabs(car.slideRate) < 0.5)) car.drift = std::max(0.0, car.drift - 3 * dt);
  else if (car.drift > 0) car.drift = std::min(1.0, car.drift + 10 * dt);  // it slid again while the help was ending
  double over = 0;
  if (car.drift > 0) {
    const double side = out < 0 ? -1 : 1, into = std::clamp(-wish * side, 0.0, 1.0);
    const double most = kSlideCaught + (kSlideHeld - kSlideCaught) * into + kSlideAcross * std::clamp((car.pulled - kSlideLong) / 0.5, 0.0, 1.0);
    over = (1 - kSlideLeft * into) * car.drift * std::clamp((side * (out + kSlideLead * car.slideRate) - most) / kSlideFull, 0.0, 1.0);
    const double caught = heading + side * 0.8 * best;
    if (over > 0 && (caught - goal) * side > 0) goal += (caught - goal) * over;
    goal = std::clamp(goal, -t.steerMax, t.steerMax);
  }
  goal = std::clamp(goal - unsway(car, dt, wish * wish * (t.aimCalm > 0 ? 1 : kSwayReal)), -t.steerMax, t.steerMax);
  if (tailed && c.tailWay == 3) goal = std::clamp(goal, -t.tailMax, t.tailMax);  // sideways like a crab only works if all four point the same way
  car.steer = car.aim = toward(car.steer, goal, std::max({useful, std::fabs(goal), 0.12}) / std::max(t.steerTime * (car.byHand ? kHandLag : 1), 0.02) * dt);
  const double wide = 0.5 * length(pos[car.wheels[0].left] - pos[car.wheels[1].right]), bend = std::tan(car.steer) / wheelbase;
  double angle[2];
  for (int k = 0; k < 2; k++) angle[k] = std::atan(wheelbase * bend / (1 - (k ? -1 : 1) * t.ackermann * wide * bend));
  for (double& a : angle) a = std::clamp(a, -kFarthest, kFarthest);
  steerWheels(car, angle, false);
  if (tailed) steerTail(car, dt);

  // How the car turns against how the driver wants it to turn.
  const double turning = dot(vel[car.frameFront] - vel[car.frameBack], left) / length(pos[car.frameFront] - pos[car.frameBack]);
  car.yaw += (turning - car.yaw) * std::min(1.0, dt * 40);
  double tooMuch = 0, tooLittle = 0;
  if (t.esc > 0 && car.forwardSpeed > 6 && car.lever == 0 && car.drift == 0 && car.shoved == 0 && !car.pushing) {
    const double most = 0.95 * mu * kGravity / car.forwardSpeed;
    double want = std::clamp(car.forwardSpeed * car.steer / (wheelbase + 0.0025 * wheelbase * speed * speed), -most, most);
    if (tailed) want = std::clamp(car.forwardSpeed * (car.steer - car.tailSteer) / (wheelbase + 0.0025 * wheelbase * speed * speed), -most, most);
    const double off = car.yaw - want;
    const double much = std::clamp((std::fabs(off) - std::min(kStabilityYaw, 0.4 * most)) / kStabilityFull, 0.0, 1.0);
    (off * car.yaw > 0 ? tooMuch : tooLittle) = much;
  }

  // Wheels, differentials and gearbox. The driven axles' speeds, weighted by their share of the torque, turn the gearbox.
  double axleSpin[2] = {}; bool on[4] = {};
  for (int k = 0; k < 4; k++) { on[k] = isOn(car.wheels[k]); axleSpin[k / 2] += 0.5 * car.wheels[k].spin; }
  if (t.low > 0 && c.low != drive.low && drive.shiftTimer <= 0 && (drive.low || speed < kLowBelow)) { drive.low = c.low; if (drive.gear > 1) drive.gear = drive.low ? std::min(2, top) : 1; drive.shiftTimer = std::max(t.shiftTime, 0.3); }
  const double range = t.low > 0 && drive.low ? t.low : 1;
  auto ratioOf = [&](int gear) { const double r = (gear > 0 ? gears[gear - 1] : gear < 0 ? -t.reverse : 0) * t.final; return range > 1 ? r * range : r; };
  drive.shiftTimer = std::max(0.0, drive.shiftTimer - dt);
  if (manual) {
    if (car.shifts != 0 && drive.shiftTimer == 0) {
      const int next = std::clamp(drive.gear + (car.shifts > 0 ? 1 : -1), -1, top);  // 0 is neutral
      const bool over = next > 0 && speed / car.wheels[0].radius * ratioOf(next) > 1.05 * redline, wrongWay = (next < 0 && car.forwardSpeed > 2) || (next > 0 && car.forwardSpeed < -2);
      if (next != drive.gear && !over && !wrongWay) { drive.gear = next; drive.shiftTimer = t.shiftTime; }
      car.shifts = 0;
    }
  } else if (drive.gear > 0 && drive.shiftTimer == 0) {
    // Judged by road speed: wheelspin would look like high speed and make the gearbox hunt.
    const double road = speed / car.wheels[0].radius, part = car.gas;
    auto spinIn = [&](int gear) { return road * ratioOf(gear); };
    int gear = drive.gear;
    // At the limiter with the tires slipping a little it shifts as well.
    if (gear < top && (spinIn(gear) > redline * (brake > 0 ? 0.8 : 0.42 + 0.53 * part) || (drive.omega > 0.96 * redline && spinIn(gear) > 0.8 * redline))) gear++;
    else while (gear > 1 && spinIn(gear - 1) < redline * (0.2 + 0.5 * part)) gear--;
    if (gear != drive.gear) { drive.shiftTimer = t.shiftTime; drive.gear = gear; }
  }
  const double ratio = ratioOf(drive.gear), input = (t.driveF * axleSpin[0] + (1 - t.driveF) * axleSpin[1]) * ratio;

  // Traction control closes the throttle when a driven wheel spins faster than its tire can use.
  double spinning = 0;
  for (int k = 0; k < 4; k++) if (on[k] && (k < 2 ? t.driveF > 0 || t.eMotor > 0 : t.driveF < 1)) spinning = std::max(spinning, std::fabs(car.wheels[k].slip) * (car.wheels[k].slip * car.forwardSpeed < 0));
  double bogged = 0; for (const Wheel& w : car.wheels) if (w.mired) bogged = std::max(bogged, std::min(1.0, w.sunk / 0.05));  // in mud and sand it lets them spin: throttled down there the car would stay where it is
  const double allowed = std::clamp(1.2 * best, 0.05, 0.2);
  double keep = t.tc > 0 && car.gas > 0 && car.drift == 0 ? std::clamp(1 - (spinning - allowed) / 0.1, 0.0, 1.0) : 1;
  if (bogged > 0 && keep < 1) keep = std::clamp(1 - (spinning - allowed - 0.3 * bogged) / (0.1 + 0.4 * bogged), 0.0, 1.0);
  car.held += (keep - car.held) * std::min(1.0, dt * (keep < car.held ? 60 : t.tcBack > 0 ? t.tcBack : 8));
  const double throttle = car.gas * car.held * (1 - 0.9 * std::max(tooMuch, 0.6 * tooLittle)) * (1 - 0.9 * over) * (drive.shiftTimer > 0 ? 0 : 1);

  // Engine: gas against friction, with a flywheel. An idle control keeps it from stalling.
  engineHealth(car, dt);
  const double curve[] = {t.torque0, t.torque1, t.torque2, t.torque3, t.torque4, t.torque5, t.torque6, t.torque7};
  const double at = std::clamp(drive.omega / redline * 7, 0.0, 6.999); const int low = int(at);
  double full = drive.omega > redline ? 0 : curve[low] + (at - low) * (curve[low + 1] - curve[low]);
  if (t.blown > 0) {  // a turbo spins up when there is gas, sooner at high revs; off the gas the pressure is gone at once
    const double awake = std::clamp(drive.omega / std::max(1.0, t.spool * rps), 0.15, 2.5), wants = throttle * std::min(1.0, 0.25 + awake), rate = wants > drive.boost ? awake / t.lag : 1 / (0.25 + 0.5 * t.lag);
    drive.boost += (wants - drive.boost) * std::min(1.0, dt * rate * 2.3);
    full *= 1 - t.blown * (1 - std::min(1.0, drive.boost * 1.02));
  }
  if (t.nitro > 0) {  // lasts for some seconds of full gas, and the bottle fills up again slowly
    const bool uses = drive.more && drive.bottle > 0 && throttle > 0.3 && drive.omega > 0.25 * redline && drive.gear > 0;
    if (uses) full *= 1 + t.nitro;
    drive.bottle = std::clamp(drive.bottle + (uses ? -dt / t.nitroFor : drive.more ? 0 : dt / kBottleFills), 0.0, 1.0);
  }
  const double rubbing = t.engineBrake * (0.35 + 0.65 * drive.omega / redline);
  double torque = drive.health > 0 ? (full + rubbing) * throttle * drive.health - rubbing : -rubbing;
  if (drive.health > 0 && drive.omega < idle) torque = std::max(torque, (idle - drive.omega) * 4 * car.heft + rubbing * 0.1);
  if (car.fuels) car.work += (car.electric ? torque : std::max(0.0, torque + rubbing)) * drive.omega * dt;  // an electric motor also takes back what it brakes
  // Clutch: open while shifting and at a standstill. Moving off, it lets through more the faster the engine turns.
  const double turns = std::fabs(input), launch = idle + 0.3 * (redline - idle) * std::max(0.3, car.gas);
  double grab = drive.gear == 0 || drive.shiftTimer > 0 ? 0 : turns > 1.15 * idle ? 1 : car.gas > 0.02 ? std::clamp((drive.omega - idle) / (launch - idle), 0.0, 1.0) : 0;
  if (car.gas == 0 && rollsFree(car)) grab = 0;
  if (car.drift > 0 && car.lever > 0) grab *= 1 - car.lever;  // the lever opens the clutch, else the engine would keep the rear wheels turning
  drive.grab = grab < drive.grab && (drive.shiftTimer > 0 || drive.gear == 0 || (car.drift > 0 && car.lever > 0)) ? grab : toward(drive.grab, grab, kClutchRate * dt);
  const double can = t.clutch * drive.grab, apart = drive.omega - input;
  drive.twist += apart * dt;
  double pass = kTwistStiffness * car.heft * drive.twist + kTwistDamping * car.heft * apart;
  if (std::fabs(pass) > can) { pass = std::copysign(can, pass); drive.twist = pass / (kTwistStiffness * car.heft); }
  drive.omega = std::max(0.0, drive.omega + (torque - pass) / t.flywheel * dt);
  drive.rpm = drive.omega / rps;

  // Differentials: an open one halves the torque; a limited slip one moves some to the slower side.
  const double shaft = pass * ratio * 0.92;
  auto split = [&](double total, double share, double fast, double slow, double pre, double ramp, double& a, double& b) {
    const double lock = std::clamp(kSlipLock * (fast - slow), -(pre + ramp * std::fabs(total)), pre + ramp * std::fabs(total));
    a = total * share - lock; b = total * (1 - share) + lock;
  };
  const double apartC = car.drift > 0 ? 1 - car.lever : 1;  // and parts the axles, else it would lock the front wheels too
  double axle[2], wheelTorque[4];
  if (t.driveF <= 0 || t.driveF >= 1) { axle[0] = shaft * t.driveF; axle[1] = shaft - axle[0]; }
  else split(shaft, t.driveF, axleSpin[0], axleSpin[1], t.preC * apartC, t.rampC * apartC, axle[0], axle[1]);
  for (int k : {0, 1}) {
    const bool driven = k ? t.driveF < 1 : t.driveF > 0;
    if (driven) split(axle[k], 0.5, car.wheels[2 * k].spin, car.wheels[2 * k + 1].spin, k ? t.preR : t.preF, k ? t.rampR : t.rampF, wheelTorque[2 * k], wheelTorque[2 * k + 1]);
    else wheelTorque[2 * k] = wheelTorque[2 * k + 1] = 0;
  }

  // A hybrid: a motor turns the front wheels as well once the car is fast enough, for as long as its battery lasts. The driver can ask for all of it.
  double motor = 0;
  if (t.eMotor > 0) {
    const double front = std::max(0.0, axleSpin[0]), share = drive.more ? 1 : t.eShare > 0 ? t.eShare : 0.75, from = std::max(1.0, t.eFrom);
    const bool forward = drive.gear > 0 && drive.health > 0;
    if (forward && car.gas > 0 && car.brake == 0) {
      const double in = std::clamp((car.forwardSpeed - from) / 4, 0.0, 1.0), left = std::clamp(drive.charge / 0.03, 0.0, 1.0), bend = 1 - 0.7 * std::min(1.0, std::fabs(car.yaw) * speed / (0.8 * mu * kGravity));
      motor = std::min(t.eTorque, share * t.eMotor / std::max(front, 1.0)) * in * left * bend * car.gas * car.held * (1 - std::max({tooMuch, tooLittle, over}));
    } else if (forward && car.gas == 0 && car.brake == 0 && drive.charge < 1 && car.forwardSpeed > 5) motor = -std::min(kCoastTorque, 0.4 * t.eRegen / std::max(front, 1.0));  // rolling, it brakes a little and fills the battery
    for (int k : {0, 1}) wheelTorque[k] += 0.5 * motor;
    drive.motor = motor * front;
    drive.charge = std::clamp(drive.charge - drive.motor * (motor > 0 ? 1.08 : 0.88) * dt / t.eStore, 0.0, 1.0);
  }

  suspensionForces(car, dt);
  Surface ground{}; double loads = 0; ground.grip = ground.stiff = 0;
  for (int k = 0; k < 4; k++) {
    Wheel& w = car.wheels[k];
    const bool front = k < 2;
    double part = t.brakes * 0.5 * (front ? t.brakeF : 1 - t.brakeF), press = part * car.brake;
    if (car.brakePower < 1) press = std::min(press, car.brakePower * car.brake * w.most);
    if (t.abs > 0 && speed > 1.5) {
      // Holds each wheel near the slip with the most grip: as much brake as the tire is passing on now, and more or less by how far it is off.
      const double calm = std::min(1.0, dt / kValveCalm);
      w.bearing += (w.load - w.bearing) * calm; w.holding += (-w.along * (car.forwardSpeed > 0 ? 1 : -1) - w.holding) * calm;
      const double load = std::max(w.bearing, 300.0), most = std::clamp(3 * mu * load / (kTreadBase * t.treadF * std::max(w.ground.stiff, 0.2) * std::sqrt(load / t.loadRef)), 0.05, 0.2);
      // In a bend the tire also has to hold the car sideways, at the rear above all, or braking would make it slide.
      const double across = std::min(1.0, std::fabs(w.slipAngle) / most), left = std::max(front ? kBendFront : kBendRear, std::sqrt(1 - across * across));
      const double braking = std::copysign(1.0, car.forwardSpeed), hold = std::max(0.0, w.holding + kHoldSlip * load * (kBestSlip * most * left - w.slip * braking)) * w.radius;
      w.valve = press > hold ? hold / press : 1;
    } else w.valve = 1;
    press *= w.valve;
    // Stability control brakes the outer front wheel against a spin, and the inner rear wheel against running wide.
    const bool outer = (k % 2 == 0) == (car.yaw < 0);
    if (front && outer) press = std::max(press, std::max(tooMuch * 0.8, over * 0.8) * part * w.valve);
    if (!front && !outer) press = std::max(press, tooLittle * 0.5 * part * w.valve);
    if (!front) press = std::max(press, car.lever * t.handbrake * 0.5 * (1 - over));
    press *= 1 - kFadeMost * std::clamp((w.heat - kFadeFrom) / kFadeRange, 0.0, 1.0);
    if (!on[k]) press = 0;
    w.braked = w.bite = 0;
    const double before = e_.brakes;
    tireForces(car, w, on[k] ? wheelTorque[k] : 0, press, dt);
    double heat = e_.brakes - before;
    if (t.eMotor > 0 && front && car.brake > 0 && drive.charge < 1) {  // the motor does part of the front brakes' work, just as hard, and what it takes goes into the battery
      const double took = std::min(heat, 0.5 * t.eRegen * dt); heat -= took;
      drive.motor -= took / dt; drive.charge = std::min(1.0, drive.charge + 0.85 * took / t.eStore);
    }
    w.heat += heat / (kDiscHeat * car.heft * (t.discs > 0 ? t.discs : 1)) - (w.heat - 20) * (0.012 + 0.0012 * speed) * dt;
    if (front) { ground.grip += w.ground.grip * (w.load + 1); ground.stiff += w.ground.stiff * (w.load + 1); loads += w.load + 1; }
  }
  moreBraking(car, car.brake, dt);
  const double blend = std::min(1.0, dt * 20);
  car.ground.grip += (ground.grip / loads - car.ground.grip) * blend; car.ground.stiff += (ground.stiff / loads - car.ground.stiff) * blend;

  // Air: drag on the whole car, lift or downforce over each axle.
  const double fast = length(v), k = ice ? 0 : t.drag * fast / car.mass;
  for (int i = car.firstNode; i < car.endNode; i++) { Vec3 f = vel[i] * (-k * nodes[i].mass); push(i, f); e_.drag -= dot(f, vel[i]) * dt; }
  if (car.forwardSpeed > 5) for (int q = 0; q < 4; q++) {
    const int at2 = car.wheels[q].mountA; const Vec3 f{0, 0, 0.5 * (q < 2 ? t.liftF : t.liftR) * car.forwardSpeed * car.forwardSpeed};
    push(at2, f); e_.drag -= dot(f, vel[at2]) * dt;
  }
}

// ---- The ground ----
namespace {
//                                grip  slide stiff roll  dig   water rough
constexpr Surface kGrounds[] = {{1,    1,    1,    1,    0,    0,    0},        // dry asphalt
                                {0.74, 0.88, 0.9,  1.3,  0,    1,    0},        // wet asphalt
                                {0.64, 1.12, 0.5,  2.2,  0.25, 0,    0.006},    // gravel
                                {0.7,  1.08, 0.6,  2,    0.15, 0,    0.012},    // dirt
                                {0.42, 1.05, 0.35, 7,    0.4,  0,    0.018},    // mud
                                {0.52, 1.02, 0.5,  3.5,  0.2,  0,    0.014},    // grass
                                {0.5,  1.2,  0.3,  11,   0.5,  0,    0.014},    // sand
                                {0.3,  1.05, 0.45, 2.5,  0.25, 0,    0.008},    // snow
                                {0.097,0.9,  0.7,  1,    0,    0,    0}};       // ice
Surface mix(const Surface& a, const Surface& b, double u) {
  auto m = [u](double p, double q) { return p + (q - p) * u; };
  return {m(a.grip, b.grip), m(a.slide, b.slide), m(a.stiff, b.stiff), m(a.roll, b.roll), m(a.dig, b.dig), m(a.water, b.water), m(a.rough, b.rough)};
}
}  // namespace

// `firm` is what the park's map says: 1 asphalt, 0.59 gravel road, 0.43 dirt track, 0.16 grass, 0.06 the deep gravel beside the race track.
// `ground` counts through kGrounds on the flat map; in the park 1, 7 and 8 are the weather: rain, snow and frost.
Surface World::surfaceIn(int ground, double firm) const {
  if (!terrain) return kGrounds[ground];
  if (const double d = deepIn(firm); d > 0) return mix(surfaceIn(ground, 0.15), {0.55, 1.2, 0.4, 32, 0.6, 0, 0}, d);
  const bool wet = ground == 1, snow = ground == 7, frost = ground == 8;
  if (snow) return kGrounds[7];
  const Surface road = kGrounds[wet ? 1 : frost ? 8 : 0], gravel = kGrounds[2], dirt = wet ? mix(kGrounds[3], kGrounds[4], 0.6) : kGrounds[3];
  Surface grass = kGrounds[5]; if (wet || frost) grass.grip *= 0.72;
  Surface s = firm > 0.59 ? mix(gravel, road, (firm - 0.59) / 0.41) : firm > 0.43 ? mix(dirt, gravel, (firm - 0.43) / 0.16) : mix(grass, dirt, std::max(0.0, (firm - 0.16) / 0.27));
  s.rough = 0;  // the park's ground has bumps of its own
  return s;
}

// Small bumps of loose ground on the flat map. Only wheels feel them.
double World::bumpAt(double x, double y, double rough, Vec3& up) const {
  const double a = 2.1 * x + 1.3 * y, b = 1.7 * y - 0.9 * x, p = 5.3 * x + 0.7 * y, q = 4.7 * y - 1.1 * x;
  const double sa = std::sin(a), ca = std::cos(a), sb = std::sin(b), cb = std::cos(b), sp = std::sin(p), cp = std::cos(p), sq = std::sin(q), cq = std::cos(q);
  const double dx = rough * (2.1 * ca * sb - 0.9 * sa * cb + 0.5 * (5.3 * cp * sq - 1.1 * sp * cq)), dy = rough * (1.3 * ca * sb + 1.7 * sa * cb + 0.5 * (0.7 * cp * sq + 4.7 * sp * cq));
  up = unit({-dx, -dy, 1});
  return rough * (sa * sb + 0.5 * sp * sq);
}
