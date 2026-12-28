// What makes one vehicle drive differently from another. Filled in by name from cars/vehicles.json (see web/src/vehicles.ts).
// F and R: front and rear axle.
#pragma once

#define TUNE_FIELDS(X) \
  X(real)          /* 1: realistic driving, 0: the easy handling, which ignores everything below */ \
  X(abs) X(tc) X(esc) X(manual) X(tcBack) /* driver aids, and shifting by hand; 1/s, how soon traction control gives the power back, 0 = as usual */ \
  X(steerMax) X(steerTime) X(ackermann) X(steerDamp) X(steerTrue) X(steady) X(aimCalm) /* rad; s from straight to as far as is useful; 0 parallel wheels, 1 both follow the same bend; N m s/rad against fluttering front wheels; how much of the brakes' pull on them goes past the steering, 1 = all; easy handling: how hard the brakes of one side ease off to keep it turning evenly; easy handling: 1/s, how soon the steering follows where the front axle is heading, 0 = at once (light cars: their own shaking would keep itself going through it) */ \
  X(springF) X(springR) X(progressF) X(progressR) /* N/m at the strut, and N/m2 more the further it is pressed in */ \
  X(compressF) X(compressR) X(reboundF) X(reboundR) /* dampers, N s/m */ \
  X(barF) X(barR)  /* anti-roll bars, N/m between the two struts of an axle */ \
  X(propF) X(propR) /* how far the arms lean, as a slope: the share of the driving force that holds the nose down at the front and the tail up at the rear; 0: level arms */ \
  X(gripF) X(gripR) X(slide) /* friction at `loadRef`; share of it left when sliding fast */ \
  X(loadSense) X(loadRef) /* share of grip lost per doubling of the load; N */ \
  X(treadF) X(treadR) X(loose) X(bald) X(knobs) /* stiffness of the tread, 1 = ordinary; 0 road tire, 1 off-road tire; 1 no grooves to let water out; 1 deep blocks that bite into mud and sand */ \
  X(torque0) X(torque1) X(torque2) X(torque3) X(torque4) X(torque5) X(torque6) X(torque7) /* N m at full gas, evenly spaced from 0 to redline */ \
  X(blown) X(lag) X(spool) X(warms) X(frail) /* share of the torque that waits for a turbo; s it takes; rpm where it is awake; heat made against heat the radiator takes, 0 = as built; share of an overloaded engine used up per s at full power */ \
  X(nitro) X(nitroFor) /* share of torque that nitrous oxide adds while the driver asks for it; s a full bottle lasts */ \
  X(eMotor) X(eTorque) X(eFrom) X(eStore) X(eRegen) X(eShare) /* a hybrid's motor on the front axle: W, N m at both wheels together, m/s from where it helps, J in the battery, W it takes back under braking, how much of it is used without asking (0: three quarters) */ \
  X(idle) X(redline) X(flywheel) X(clutch) X(engineBrake) /* rpm, rpm, kg m2, N m it can pass on, N m */ \
  X(gears) X(gear1) X(gear2) X(gear3) X(gear4) X(gear5) X(gear6) X(gear7) X(gear8) X(reverse) X(final) X(shiftTime) \
  X(low)           /* how many times shorter every gear is in the low range; 0: there is none */ \
  X(tall) X(taller) /* on a tall suspension: m that the middle of its weight is above the road on tires of its own size, and share of the tire's radius that is more than those; 0: not looked at */ \
  X(tailMax)       /* rad the rear wheels can be steered; 0: not at all */ \
  X(driveF)        /* share of the torque that goes to the front: 1 front-, 0 rear-wheel drive */ \
  X(preF) X(preR) X(preC) X(rampF) X(rampR) X(rampC) /* limited slip front, rear and between the axles: N m always, and share of the torque; 0 = open */ \
  X(discs) X(brakes) X(brakeF) X(handbrake) /* how many times the heat the discs take, 0 = as built; N m of all four together, share of the front, N m of both rear */ \
  X(drag) X(liftF) X(liftR) /* N per (m/s)2; negative lift presses the car down */

struct Tune {
#define X(name) double name = 0;
  TUNE_FIELDS(X)
#undef X
};
inline constexpr char kTuneNames[] =
#define X(name) #name " "
    TUNE_FIELDS(X)
#undef X
    ;

// How the ground grips. All relative to dry asphalt.
struct Surface {
  double grip = 1, slide = 1, stiff = 1;  // most grip; what sliding keeps of it, times the tire's own; how soon it builds up
  double roll = 1, dig = 0;               // rolling resistance; extra side force of tires that plow through it
  double water = 0, rough = 0;            // 0..1; height of its bumps, m
};
