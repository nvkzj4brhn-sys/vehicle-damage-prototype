# Vehicle physics: assessment and upgrade

## Stage 1: what was there

There is one physics engine, written for this project in C++ (`physics/src`) and compiled to WebAssembly. It runs in a background worker. The page (TypeScript, Three.js) sends it the pedals and draws the positions it sends back.

| Part | How it works |
| --- | --- |
| Time | Fixed steps of 0.5 ms (2000 a second), whatever the frame rate. A slow device plays slower; it never skips steps (`web/src/pace.ts`). |
| Car | About 865 point masses and 4,700 beams (basic car: fewer). There is no separate rigid chassis: mass, centre of mass and inertia follow from the points. |
| Suspension | Four independent corners. Each has an upright on two A-arms (real beams that bend and tear), a spring strut with a bump stop, and a steering or toe rod. Camber and toe follow from that geometry, also when it is bent. |
| Tires | A brush model with relaxation: slip along and across the tire share one grip limit, and grip fades progressively once the tread slides. |
| Drivetrain | Torque curve, five gears, automatic shifting, open differential, rear-wheel drive. |
| Damage | Beams yield, harden and tear. The same beams carry the suspension, so damage changes the handling without extra code. |
| Several cars | Resting cars sleep. Traffic far away is moved along the road without physics. |

Measured on the original car, against what a family sedan does:

| | Original | Real sedan |
| --- | --- | --- |
| Cornering | 1.36 g at 60 km/h, 1.55 g at 100 km/h | 0.85 to 0.95 g, falling slightly with speed |
| 0 to 100 km/h | 3.2 s | 7 to 9 s |
| Braking from 100 km/h | 22 m, 1.7 g | 36 to 40 m, about 1.0 g |
| Centre of mass, yaw inertia | 0.52 m, 2450 kg m² | 0.50 to 0.55 m, 2300 to 2700 kg m² |
| Body bounce | 1.9 Hz, well damped | 1.2 to 1.6 Hz |

### Biggest limitations

1. **Hidden help.** Only 20% of the sideways force's tipping effect reached the body, grip rose by up to 55% with speed, part of the braking bypassed the suspension, and the front tires' grip was steered by the program in slides. All this was tuned for an easy keyboard drive, and it is what makes the car feel weightless.
2. **Tires.** Grip was simply proportional to load, so weight transfer cost nothing and anti-roll bars could not have changed the balance. Only one kind of "softness" described every surface.
3. **Suspension.** One spring rate and one damping value for all wheels and both directions; no anti-roll bars; no progressive springs.
4. **Drivetrain.** Engine speed was tied to the wheels by a formula: no flywheel, no clutch, only an open differential, rear-wheel drive only.
5. **Brakes.** ABS and traction control could not be switched off; no fade.
6. **Aerodynamics.** Drag only; "downforce" was faked as grip.
7. **Hardcoded.** One set of constants for every car.
8. **No way to look inside.** No display of loads, slip or forces.

### Decision

The structure, the time step, the tire's brush model and the collision system are sound and stay. The help is what has to go. As it was tuned on request, it is kept as **Easy** handling, bit for bit; **Realistic** handling is a second set of driving code over the same world, the same beams and the same tires. Crash tests use neither.
