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
| Several cars | Resting cars sleep. Traffic far away is moved along the road without physics. So are police cars more than about 120 m away; in a chase they come before other traffic for the eight cars that can be real at once. Each kind of car has its own few in stock, because another kind would mean building the world again; those not in use cost no time. |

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

The structure, the time step, the tire's brush model and the collision system are sound and stay. The help is what has to go. As it was tuned on request, it is kept as **Easy** handling, unchanged; **Realistic** handling replaces the driver's help, engine, brakes and air on the same world, the same beams and the same tire model. Crash tests use neither.

## Heavy vehicles

Contacts, tires and brakes were tuned for 1.4 tonnes. Each vehicle file can carry `heft`, its weight compared with that, which scales these stiffnesses, and for easy handling `power`, `grip` and `tail` (the rear tires' share), so that tall and heavy vehicles neither tip in every bend nor spin when braking. The files of the ordinary cars leave out what they do not need.

The rally car showed two faults when braked hard in a bend. The pull of the brake acts beside the pivot of the front wheel and bent the loaded outer wheel straight, so the car stopped turning or even turned the other way; and that wheel fluttered about 20 times a second and hopped. Its file therefore carries `steerTrue` (how much of that pull goes past the steering) and `steerDamp` (a steering damper), plus a softer rear roll bar and slightly weaker brakes, further forward. In easy handling `steady` eases the brakes of one side to keep the turn even; full braking at full lock from 120 km/h then takes about 8 m longer. At 0 all three do nothing, and the other vehicles do not have them.

**Stutter in corners of the dune buggy and the Le Mans car.** It was not computing time: both cost no more in a bend than the sedan. In easy handling the front wheels follow where the front axle is heading, which is measured at a point of the frame. In these two light cars that point shook a little, the steering answered, and that kept the frame buzzing 73 and 126 times a second (up to 1 mm, and ±30° a second in the measured turning speed, which the camera goes by). At 60 pictures a second that looks like dropped frames. `aimCalm` in their files smooths that direction as long as the car does not slide, and the buzz is gone. In realistic handling the buggy also rolled in and out about once a second at full lock, now settled by firmer shock absorbers and a freer differential, and the Le Mans car shifted down in the middle of slow bends, for which its lowest gears are now closer together; at full gas in slow bends its traction control also cut and returned the power seven times a second, and now gives it back more gently (`tcBack`). The other vehicles are unchanged to the last digit. Tests: "the frame does not buzz" and "one even bend".

**Bus and fire truck.** Both are built with the truck's parts (`web/src/garage/heavy.ts`) and drive with the same physics; nothing in the C++ was changed for them. Four things did not carry over. Their front wheels turn further than the truck's, and past 43° a short steering rod folds over and flips the wheel: their rods reach to a bracket on the other rail, square to the wheel, and slope down toward it. A level one steered the outer wheel in further the more the body leaned, which tipped the fire truck over. Tires for 13 tonnes shake a light axle end, even at a standstill: each has 54 to 82 kg at every point. In realistic handling `aimCalm` stops the same buzz as in the buggy, here at 47 times a second. And their walls are flat and wide, so the skin's distance is measured straight through the wall, or two buses side by side would touch with 20 cm of air between them. In twenty drives with random gas, brake, steering and handbrake neither turned over (`physics/tests/parts.test.ts`); thrown broadside at 100 km/h, both do.

**Weaving at high speed.** After a tap of the steering wheel at more than about 200 km/h the sports car never came to rest: it swung 3.4° a second to and fro, 4.3 times a second, and so did opponents and tuned cars. The wheel carriers flexed, so the rear wheels turned and leaned by almost a degree each way and steered the car in time with its own swing. `carriers` in the vehicle's file says how many times stiffer they are, as built and on springs above 100%: 1.5 for the sports car always, and for hatchback, limousine and SUV on stiffer springs. Firmer shock absorbers, a steering damper or less downforce did not help. The sedan, the rally car and the truck did not weave and are unchanged. The test "at high speed it calms down" in `physics/tests/tuning.test.ts` watches over it. With the basic structure the sports car as built gets half of that: the full stiffness made it spin out of some drifts, and it is steady to about 250 km/h anyway.

**Swinging in fast bends.** Held in a bend at more than about 130 km/h, most cars swung on their tires like a pendulum: the sports car turned at 47 degrees a second, then minus 6, then 28, then 9, 1.3 times a second and for four seconds. Tires calm that less the faster a car goes, and a key is pressed more abruptly than any hand turns a wheel. `World::unsway` does what a driver's hands do: a little less lock while the nose turns in faster than it did on average over the last second, a little more while it turns back. It works from 80 km/h on, with the square of how far the wheel is turned, not in a drift, not with the handbrake and not in trucks. The first tenth of a second of a turn and how far the car turns in the end are as before. The test "held in a bend at high speed" watches over it.

**Wheels bent by driving.** Braking and steering hard at the same time loaded the metal behind the front wheels past the point where it stays bent: up to 25 degrees after a few stops, and a wheel could come off. As long as nothing strikes a car, its frame, suspension and engine mounts now bear three times as much (`Car::firm`, `World::brace`). From the first touch of an obstacle, another car, a blast, a strong jerk on a cable or a landing with six times a wheel's load, and for one second after it, everything gives way exactly as before; what holds a wheel that is already crooked stays weak. Crash tests give the same numbers to the last digit.

It also pushed wide at speed: only 1.03 g at 140 km/h, less on full gas, with the front tires sliding first and most of the downforce on the rear. It now has more grip (1.5 instead of 1.36 at both ends), as much downforce in front as behind, stiffer roll bars, and wheels 12 cm further apart (6 cm on each side), which gives about 14% more cornering at every speed from 80 to 170 km/h. More grip alone tipped it over on slicks. Its centre of mass was also 4 cm higher than its file asks, because no point of a body may lose more than 30% of its weight; `lightest` in `body` lets the rally car go to 35%. At 38% the panels already shook themselves out of shape at this time step, so it must not go lower.

A drift begun with the handbrake gets help in realistic handling as well, with every driver aid setting. With its rear wheels locked, every car was right round within about a second, faster than anyone can react. While the lever is pulled the clutch is open and the axles are parted, so that the front wheels keep rolling. Past the wanted angle (about 32 degrees with the steering held in, 17 with countersteering, plus what the car overshoots) the lever eases off, the front wheels turn to where the car is going, the gas closes and the outer front brake holds the nose. While the steering is held in, a tenth of that help is missing: a long pull at high speed swings far out, and who never countersteers can lose the car. Traction and stability control wait until the car runs straight. The help starts only with lever and steering together; driving, braking and power slides without the lever are as before.

## The tank

`Car::tracked` switches a vehicle from tires and driveshafts to `tankForces` in `physics/src/tank.cpp`; nothing else about the cars changes, and their tests give the same numbers to the last digit as before.

- **Tracks.** Every track is one speed that its wheels share. Engine, brake and steering push the two tracks; the wheels' tire model gives the grip. The track's side pieces are part of the collision surface and carry what they touch along, so it climbs and crosses cars.
- **Gun.** Turret and gun are parts of beams held by "motor" beams whose lengths follow two angles. The stabilizer turns both against the hull's own turning rate, as gyros report it, and takes what is left over from where the barrel really points. It also works on the gun directly, with an equal and opposite moment on the turret. `calmGun` damps only swinging that no motor asked for; before, it damped every movement of the gun against the turret and so dragged the gun along with the hull. Measured, how far the gun moves up and down: hard stop 87 → 2 mrad (hull 128), one shot 33 → 2, across a meadow in the park 89 → under 1 until it hits something. The sight looks along the line the stabilizer keeps, not along the barrel.
- **Mouse.** The page only keeps a direction seen from the ground. The worker compares it every 10 ms with where the stabilizer keeps the gun and turns the same two motors as the keys do (`follow` in `web/src/shells.ts`), slowing down early enough not to shoot past. Nothing in the physics changed for it.
- **Shells.** Checked along their whole way in every step, at most 0.8 m. High explosive gives every node within 6 m a speed that falls with distance and with the vehicle's weight. Armor piercing compares the steel along its way, thickness divided by the angle, with what it can still get through, and loses energy in each layer. The energy given to the metal is in the energy account.
- **Computing time.** Scraps blown far away used to make a part's box as big as their flight, which put every pole and every other part "near" it. Boxes now leave out scraps (`dropScraps`), beams near poles are listed once every 10 steps (`findPosts`) instead of tested in every step, and scraps come to rest (`slowScraps`). In one bad case, a wreck in many pieces, that took the load from about 175% of real time to 30%; a wreck that has come to rest costs almost nothing.
- **Pressure wave** (`physics/src/blast.cpp`). Worth 3 kg of TNT. Peak pressure in MPa `0.085/Z + 0.3/Z² + 0.8/Z³` with `Z = r / ∛W`; the front's speed follows from it (`c·√(1 + 6/7·p/p₀)`). Each surface triangle gets the reflected impulse `2 · 200 · W^⅔ / r` Pa·s times its area and how squarely it faces the burst, once the front is there. A map of 6 × 14 × 14 directions around the burst says what lies behind other metal (30 %) or behind a wall (12 %). Two things are set by eye: the impulse on cars is multiplied by 2.6, because a point of the structure also carries what is mounted behind the sheet, and within 6 m there is an extra push outward that throws parts.
- **Tearing** (`World::rip` in `blast.cpp`). Points within 1.75 m of the burst (less for heavier vehicles) are sorted by the closest of some scattered places, 0.4 to 0.7 m apart; the beams between two such cells are cut when the front gets there, a whole border at a time. Points connected to the car's middle stay; every other group gets the common speed and spin of its points, so that it leaves in one piece. Surface triangles between groups are taken out until the car is put back. Hinges and latches break when the part's gain against the body is over 10 m/s, give or take 40%. Nothing of this runs without a shell: crashes give the same numbers to the last digit.
- **Splinters.** 3,200 with masses after Mott, mean 3 g, at 1,050 m/s ± 20 %, slowed by the air, 55 % of them near the plane across the shell. Each is a straight ray checked once against walls and the triangles of every car, 70 per step, so the work is spread over some 20 ms of the run. A sheet costs `5.6·10⁹ · (size · thickness)^1.5` J, divided by how squarely it is met, and 2.5 times that on the way out. What it does to the metal happens when it would arrive. At most 1,100 hits per car and burst are kept.
- **Holes.** The physics reports triangle, place and way in the triangle's own terms. The page (`web/src/holes.ts`) puts that on the undamaged structure, follows the ray to the visible body and keeps the triangle found there. All holes of a car are one draw call. A hole is never drawn smaller than about two dots of the picture up to 9 m away, which fades out with distance.
- **Not modelled.** Reflections of the wave, torn armor, a track that is a chain of its own.

## Trailers

A trailer is another `Car` in the same world, after the ordinary cars and before the traffic; there is no second physics system. Without one, every car gives the same numbers to the last digit as before.

- **Coupling** (`Hitch` in `physics/src/trailer.cpp`). A stiff damped spring between two weighted groups of nodes, one on each vehicle, tuned from the masses that hang on them (520 rad/s). It passes forces on without moments, so it turns like a ball. The truck's fifth wheel also resists leaning sideways, which is what lets tractor and trailer hold each other up. It breaks when the smoothed pull exceeds its strength, 110 kN for the ball and 1,000 kN for the kingpin, or when it is bent too far. Its spring energy, damping and breaking are in the energy account.
- **Folding up.** Nodes around the coupling do not collide with the other vehicle's; everything else does. Beyond about 125° car and trailer touch.
- **Wheels.** They use the tire and suspension model of the cars. The brakes follow the pedals of the towing vehicle, held by a simple ABS on each wheel.
- **Contact of long vehicles.** Which way a node is pushed out was judged from the middle of the other car. For something 13.6 m long that is wrong near its ends, so it is now judged from the nearest cross-section (`reach`).
- **Computing time.** Truck and semi-trailer take about 15 to 20% of real time together on the machine this was measured on, a car with a trailer about 10%.

## Dummies and highway barriers

Both use the stiff pieces that breakable obstacles are made of (`physics/src/pieces.cpp`), with one addition, `Joint`: a point that two pieces share, with either body stiffness, limits and friction for each axis, or a metal hinge that yields, stays bent and snaps. There is no second physics system, and without dummies and barriers every car gives the same numbers to the last digit as before.

- **Barriers** (`web/src/breakable.ts`). The guardrail is a chain of 1 m pieces with hinges of 8 kNm that pull at 12 MN/m; posts stand on hinges of 10 kNm; posts and beam are held by bonds that let go. Pieces of a beam have no end faces, so nothing catches between them, its contact with bodywork is horizontal (`hook`) and its friction is 0.22 instead of 0.45. The concrete barrier's surface is the New Jersey profile itself.
- **Dummies** (`physics/src/dummy.cpp`, `web/src/dummies.ts`). Seated ones do not meet the car's outside. They meet plates (cushion, seat pan, backrest, head restraint, floor, toe board, dashboard, steering wheel, seat ahead) that go with two groups of the car's own nodes, so a cabin that deforms takes them along, and the car's surface from the inside. Plates of dashboard and wheel yield. Every force on a dummy acts back on the car.
- **Belts** run over points on the body and pull equally along their length. The reel locks at 0.45 g; in front a pretensioner takes in up to 9 cm and a limiter holds the shoulder belt at 4.5 kN. **Airbags** fire when the cabin has lost 1.2 m/s above 4 g, and are full 26 ms later. Side windows burst at 2.8 kN, a windscreen bulges first. **Side airbags**, where they are fitted, fire when the cabin has gained 0.7 m/s sideways above 3.5 g, and are full 16 ms later: a curtain from the window to the head, a bag out of the backrest to arm, chest and hips, both on the side that is hit, and one between the front seats that keeps whoever sits on the far side from being flung across. Each finds out at the start how much room there is, and the outer ones come in with a side that is pushed in. A car that rolls over fires the curtains alone, and they stay up for seconds. Their push goes into the floor of the cabin. Who leaves the car becomes an ordinary loose thing.
- **Instruments**: HIC over 15 and 36 ms, 3 ms values of head and chest, neck forces, moment and Nij, how far the chest is pressed in, V*C, thigh force. Accelerations are filtered.
- **Computing time.** One dummy costs 1 to 3% of real time on the machine this was measured on. Points of the body that are far from any wall are checked less often.
- **Tank on grass.** Tracks had the grip of tires on soft ground. Now each ground has its own share for tracks (`kTrackGrip`): sideways slip in a hard turn on grass fell from 5.7 to 0.3 m/s, against 0.2 on asphalt. Snow and ice stay slippery.

### Beside the park's roads

The signs and guardrails of the park are made of the same breakable pieces as those of the crash test center, about 3200 of them. Each sign or rail is a group with a box around it. A group takes part in the calculation only when a car that is awake is within 3 m of the box, or something in it still moves, and of a long rail only what is within 14 m of a car. So they cost nothing measurable while nobody touches them; a car sliding along a rail takes about 16 to 22 % of real time altogether.

A rail in a bend needs stronger bolts between beam and posts than the straight one (14 kN instead of 3.5 kN). The taut beam pulls at every post, and with the weaker bolts it tore from one after the other and snapped across the road. This is a choice made for the simulation, not a figure from a standard.

## Stages 2 to 6: what was built

Realistic handling is in `physics/src/realistic.cpp`. Every number that makes one vehicle differ from another is in `cars/vehicles.json`; the list of names is in `physics/src/tune.h`. Its shape, points and beams come from `web/src/garage`. A new car is an entry in `cars/vehicles.json` and one in `web/src/garage/forms.ts`, without touching the physics.

| Stage | Built |
| --- | --- |
| 2 Chassis, suspension | Full weight transfer through the suspension. Per axle: spring rate, stiffening spring, separate compression and rebound damping, anti-roll bar, camber, toe, and how far the arms lean (`propF`, `propR`): under power the driven tires then hold the nose down in front and the tail up behind, which takes away a quarter to a half of how far the car leans back. The load on the tires is the same with and without. Braking is as before, and the truck, the bus and the fire engine have level arms. So has the Le Mans car: its nose rises half a degree only, and with leaning arms it swung more in a bend at full lock and full gas. Per vehicle: mass, balance, centre of mass, ride height, track. Drag, lift and downforce per axle |
| 3 Tires, ground | Grip grows less than the load, tread stiffness by axle, 22% more grip when braking than across (not when driven, so that drifts stay possible), less grip on the tire's edge, road and off-road tires. Nine kinds of ground, each with grip, sliding grip, build-up, rolling drag, plowing and bumps. Tires start to float on standing water above about 75 km/h |
| 4 Drivetrain, brakes, steering | Flywheel, idle control, slipping clutch, engine braking, five to seven gears, automatic or manual. Front-, rear- and all-wheel drive with open or limited-slip differentials. Front and rear brake shares, ABS that finds each wheel's best slip and eases off in a bend, most at the rear, locking without it, discs that heat up and fade. The inner wheel turns further than the outer one. Traction and stability control. Each aid can be off |
| 5 Damage | Bent rods and arms change toe and camber, and so the handling; a torn strut, arm or wheel stops carrying, driving and braking; torn mounts cost engine power. All of it follows from the same beams that crumple |
| 6 Checking | Forces display (F), `physics/tests/real.test.ts` for all vehicles on both structures, cost measured |

A held key asks for as much steering as the front tires can use at that speed, on that ground, plus a little. In a slide the wheels follow the direction of travel when the keys are let go, as a real steering wheel does. Nothing else steers for the driver.

The player can change the driven wheels and the steering lock of each vehicle, also while driving (`Tuning` in `web/src/vehicles.ts`). A limited slip differential moves to the axle that is driven. The end stops in the front suspension move with the lock. The angle is the average of both front wheels; the inner one turns further, up to 62 degrees. Weight and balance stay the same: a converted car does not get other parts.

### Tuning and upgrades

`web/src/upgrades.ts` changes the numbers of a vehicle before they go to the physics: factors on the torque curve, the clutch, the gearbox, the differentials, the tires, the springs, the dampers, the anti-roll bars and the lift. Nothing chosen means the very same numbers as before, which a test checks. Height, springs and weight are part of the structure (`rebuilt`, then `adapt`), so for these the car is put together again. Slicks have one number of their own in the physics, `bald`: without grooves a tire loses up to 38% of its grip in the wet and on loose ground.

An engine from the workshop (`Upgrades.own`) replaces the eight torque values, redline, idle speed, flywheel, engine brake and clutch. The final drive is scaled with the redline, so the speeds in each gear stay. Five more numbers are 0 for every other car and then change nothing: `blown` and `lag` (share of the torque that waits for the turbo, and how long), `spool` (rpm at which it is awake), `warms` (heat made against heat the radiator takes, 1 is just in balance) and `frail` (share of the engine used up per second at full power). The eight engine points get its weight, and their beams and mounts grow stiffer by the same factor, so a heavy block does not bounce.

**Extra power.** Five numbers describe a hybrid's motor on the front axle: `eMotor` (W), `eTorque` (N m), `eFrom` (m/s from which it drives), `eStore` (J in the battery) and `eRegen` (W it may take back while braking), and `eShare` how much of it the car uses without the boost key. `nitro` and `nitroFor` are the share of torque that a bottle adds and the seconds it lasts. All are 0 for other cars and then change nothing. `physics/tests/boost.test.ts` checks both. From 180 km/h, 4 s of full gas bring the Le Mans car to 225 km/h without the motor, 246 balanced and 253 with all of it, and leave 80, 64 and 59% in the battery.

The limits of the sliders come from trials: dampers above 175% together with the stiffest springs and the lightest car made the sports car shake itself apart, so they end at 150%; slicks end at 14% more grip, because with 28% the sedan rolled over in an ordinary bend.

### Measured

| | Sedan | Sports car | Hatchback | Rally car | Electric limousine | SUV | Truck |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Weight, on the front wheels | 1450 kg, 52% | 1380 kg, 47% | 1200 kg, 57% | 1350 kg, 52% | 2450 kg, 51% | 2100 kg, 53% | 8100 kg, 63% |
| Drive | Rear | Rear, limited slip | Front | All, limited slip | All, two motors | All, limited slip | Rear |
| 0 to 100 km/h | 8.1 s | 4.0 s | 10.7 s | 3.5 s | 4.2 s | 7.8 s | 14.8 s |
| 100 to 0 km/h | 29 m | 23 m | 31 m | 26 m | 30 m | 34 m | 44 m |
| Most cornering | 1.2 g | 1.3 g | 1.05 g | 1.2 g | 1.15 g | 1.0 g | 0.76 g |
| Body roll there | 4.9° | 2.6° | 4.1° | 4.4° | 4.6° | 5.2° | 3.9° |

The first version was tuned to typical road cars (39 m, 0.9 g for the sedan). On request it now has the grip of very sticky tires, a centre of mass 6 to 13 cm lower than before, so that this grip does not tip them over, and some downforce. That is more than real cars of these kinds manage. The ranges in the tests are set from general knowledge, not from measurements of particular models.

| Ground | Braking | Cornering |
| --- | --- | --- |
| Dry asphalt | 1.4 g | 1.1 g |
| Wet asphalt | 1.1 g | 0.84 g |
| Gravel, dirt | 1.06, 1.13 g | 0.76, 0.87 g |
| Grass, sand | 0.88, 0.87 g | 0.68, 0.59 g |
| Mud | 0.73 g | 0.46 g |
| Snow | 0.52 g | 0.42 g |
| Ice | 0.14 g | 0.19 g |

Sedan, braking from 80 km/h, steady bend at 50 km/h. Computing time is the same as with easy handling, 12% of real time for one fine car on the test machine. In the park, wheels roll on a smooth surface through the corners of the ground's triangles, about a centimetre from what is drawn, and wild ground steeper than about 27° gives way.

An electric vehicle (`"electric": true` in `cars/vehicles.json`) runs through the same drivetrain code: a torque curve that is flat and then falls as power stays constant, one gear, no idle speed, and drag of the motors as the only engine braking. `spare` in `forms.ts` is the share of the power that is left when the block in the front is torn off. Both motors share one shaft in the model, with a limited slip coupling between the axles; real ones are steered separately.

### Still missing

- All use the same double wishbone suspension on every wheel, the truck too: a real one has rigid axles.
- The truck has one structure, coarser than the cars' for its size, and no trailer.
- Tires are rigid discs: they do not deform, heat up or wear. A burst one is a smaller disc with less grip.
- Springs, tires and roads are plausible, not fitted to measured data.
- In rough driving the energy account can be off by up to about 3%, most with the light hatchback; in the ordinary maneuvers of the tests it stays within 1%.
- The engine has no temperature, and a crushed radiator does not stop it.
- The dune buggy and the Le Mans car are light, so small faults weigh more: their energy account can be off by 2 to 3% in hard crashes. Neither is matched to a real crash test. Their frames give 5 to 6 cm in hard driving, more than a real one.
- Under full braking the wheels of both hopped 15 to 25 times a second. Weaker brakes and, on the buggy, stiffer suspension arms and front frame calmed that and shortened the stop from 100 km/h (buggy 31 m, Le Mans car 21 m). They still tremble a little more than those of the other cars. The buggy's thin plastic nose stays on in a wall crash up to 50 km/h and tears off at 56.
- The hybrid's battery is a number: it has no weight of its own, does not get hot and does not burn.
- Rain and snow change grip and color only: nothing falls from the sky, no puddles, no tracks.
- Crash tests and the crash test center use dry asphalt. Only the sedan's front is matched to a real crash test.

## Speed

Measured on the same machine, old and new in turn, lowest of several runs; share of one processor core that real time takes.

| Scene | Before | After |
| --- | --- | --- |
| Race with five opponents | 56% | 29% |
| Free drive, one fine car | 14.7% | 10.4% |
| Rock park | 13.7% | 12.1% |
| Car with the finest structure | 24.8% | 18.1% |
| Two cars crashing | 23.2% | 20.6% |
| Crash into a wall | 10.9% | 10.3% |
| Tank | 5.5% | 5.6% |

What was changed in the physics: beams far below their yield force skip the arithmetic of bending, and what a beam needs every step lies together in memory; walls and poles near a car are listed once every ten steps, for its wheels too, instead of walking through all of a race track's for every wheel in every step; the table of which side a beam met a pole from exists only for poles a car has come near. Driving gives the same numbers to the last bit. In a crash the order of additions differs, so the last digits do: dents by less than 0.1%, though a loose scrap can come to lie somewhere else.

In the picture, each part of a car's skin is compared only with obstacles whose outline it can reach. The skin is the same to the last bit; a picture of the race takes 8.7 ms of script instead of 13.5. The graphics card's own share could not be measured here.
