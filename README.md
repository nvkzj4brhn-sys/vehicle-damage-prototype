# vehicle-damage-prototype

A browser-based car crash simulator. Damage comes from a node-beam (soft-body) physics simulation written in C++ and compiled to WebAssembly.

**Status: milestone 6 of 6, polish. All planned milestones are built.** Drive a sedan, a sports car, a hatchback, an SUV, a pickup, a dune buggy, a Le Mans hybrid, a city bus, a fire truck with a water cannon, a large European cab-over truck or a tank with a working gun, each with its own body and its own structure of points and beams, that dent, crumple and crack their windows around walls, poles, a ramp and a parked second vehicle, explore a large nature park, set up your own crashes with up to eight cars in the crash test center, or run eleven crash tests, including a rollover and three between two cars, with adjustable speed and slow motion. The hood, trunk lid, doors, bumpers and wheels hang loose or come off when their hinges, latches, mounts or suspension arms break. A small picture of each car shows where it is damaged, and engine, tire and crash sounds follow the physics.

Drive with W A S D or the arrow keys (Space is the handbrake), or the on-screen pedals on a touch screen. Esc opens the menu, N the nature park (and, pressed again, the city), X the crash test center, C changes the camera (behind the car, driver's seat, hood, free), + builds on the map you are on, Z starts the free camera in the park (W A S D fly, E and Q climb and sink, Shift is fast, drag to look around, the arrow keys still drive), V switches the steering (keys, smooth keys, mouse), M switches the sound, Q and E are the indicators. With [rear wheels that steer](#four-wheel-steering) the key right of P changes how they do it, with a low range the key right of L switches it. In the bus O opens and shuts the doors. In the fire truck Shift or L opens the water cannon and O switches siren and blue lights.

H switches between two kinds of handling, F opens the window "Driving forces" (beside a gas pump it fills the tank) and I the window "Impact forces", G opens the garage, where there is also the way into the engine workshop: driven wheels (FWD, RWD, AWD with adjustable share), the largest steering angle (15 to 55 degrees), tuning, upgrades, body parts and paint. It is remembered for each car and works with realistic handling. The "Braking power" slider in the side panel and the menu goes from 25 to 200% and works with both kinds of handling, also while driving.

| Handling | What it is |
| --- | --- |
| Realistic (default) | Twelve vehicles with real grip, weight transfer, suspension, engine and brakes: a sedan, a 450 hp sports car, a front-wheel drive hatchback, a 335 hp rally car, a 630 hp electric limousine, an all-wheel drive SUV, a 285 hp rear-wheel drive pickup, a 140 hp dune buggy, a Le Mans car with a 595 hp V8 and an electric motor, a city bus, a fire truck, and a cab-over truck. Driver aids and automatic gears can be switched off. Nine kinds of ground in free drive; rain, snow and frost in the park |
| Easy | Any of the vehicles with extra grip and power, and help with drifting. The table below describes it |

[How the vehicle physics works, and how close it comes](docs/VEHICLE-PHYSICS.md). The numbers for driving are in `cars/vehicles.json`; the shapes and structures are in `web/src/garage`.

## Two looks

The game has two complete faces, and one click switches between them at any time, without starting anything anew: in the new one with **Classic look** at the bottom left of the menu or under Settings, in the classic one with **New look** at the top of the menu. The choice is remembered. A new player gets the new one.

| | New | Classic |
| --- | --- | --- |
| Picture | Fills the window | Beside a fixed panel |
| Speed, gear, engine speed, damage, fuel | Instruments in the corner of the picture | Numbers in the panel |
| Panel with numbers and settings | Slides in and out with **Tab** or the button "Panel", sorted into Car, World and View. In crash tests it starts open, while driving it starts shut | Always there |
| Menu | Nine pages (Drive, Build, Compete, Multiplayer, Crash tests, Your car, World, Controls, Settings) with a picture of every place, vehicle and test, and your car beside them | One long page |

Both are the same page with the same buttons: the new look moves them to other places and puts them back when it is switched off, so whatever is added to the game works in both. All rules of the new look are in `web/src/face.css` and count only while it is on. The pictures were taken in the game itself. On a computer the new look draws a picture that is about a quarter wider, so a slow graphics chip has more to do; the automatic graphics setting counts that in.

### Features and keys

**F1** (or **?**) opens the Controls page of the menu from anywhere, at what you are doing: in the tank at the tank, in the replay at the replay, in the career at the career. Eighteen topics explain every feature and name its keys, and a search looks through all of them; a single letter finds everything that key does. Keys that are called differently on other keyboards are shown as they are on yours, where the browser tells. How the vehicle steers, brakes and takes the gas is set in the box above.

`web/src/keyguide.ts` holds the whole text as one list for both looks: whoever adds a key adds a line there.

## The vehicles

Pick one in the menu under Vehicles, for driving, for the crash tests and, one by one, in the crash test center. In a crash between two, the other one can be picked too.

| Vehicle | Weight | Length | Structure (Fine) |
| --- | --- | --- | --- |
| Sedan | 1.4 t | 4.40 m | 864 nodes, 4,742 beams |
| Sports car | 1.4 t | 4.44 m | 814 nodes, 4,508 beams |
| Hatchback | 1.2 t | 4.04 m | 890 nodes, 4,876 beams |
| Rally car | 1.35 t | 4.04 m | 890 nodes, 4,868 beams |
| Electric limousine | 2.45 t | 5.20 m | 864 nodes, 4,732 beams |
| SUV | 2.05 t | 4.72 m | 890 nodes, 4,840 beams |
| Pickup | 2.15 t | 5.36 m | 786 nodes, 4,139 beams |
| Muscle car | 1.74 t | 4.84 m | 814 nodes, 4,492 beams |
| Van | 2.05 t | 5.10 m | 804 nodes, 4,434 beams |
| Tow truck | 2.85 t | 5.36 m, 6.1 with the boom | 786 nodes, 4,139 beams |
| Dune buggy | 0.82 t | 3.80 m | 692 nodes, 3,954 beams |
| Le Mans hybrid | 1.08 t | 4.90 m | 778 nodes, 4,334 beams |
| City bus | 11.2 t | 10.7 m | 726 nodes, 4,147 beams |
| Fire truck | 13.6 t | 7.7 m | 785 nodes, 4,257 beams |
| Truck | 8.1 t | 6.10 m | 648 nodes, 3,611 beams |
| Tank | 45 t | 7.2 m, 9.6 with the gun | 255 nodes, 2,244 beams |

The truck is a two-axle tractor for semi-trailers: a ladder frame with cross-members, a double-walled cab on four braced mounts with the engine under it, a bumper, steps, tanks, wind panels and a fifth wheel. Behind the cab everything gives way where it is hit: the frame's end folds, and the tanks, the side panels, the rear mudguards, the tail bar and the trailer plate have points and beams of their own. A frontal crash pushes the cab's front wall toward the driver, as there is no hood to crush. It has one structure, whatever the settings under Crash detail and Car structure say.

**Rally car.** A stripped hatchback with 335 hp on all four wheels, long soft suspension, a roll cage and gravel tires. The tires grip less than the sports car's on asphalt and far more than the others' on gravel, dirt and grass, and the soft springs take jumps and ruts. It drives in the traffic only if you choose it there.

**Electric limousine.** 5.2 m long, with a motor on each axle: 630 hp together, full torque from standstill, one gear and no pause for shifting. It slows by itself when you let go of the gas. The battery lies in the floor, so the car is the heaviest of the passenger cars but its weight sits low: it leans little and is hard to tip over. If a crash tears off the front motor, the rear one still drives with up to 60% of the power. The battery itself is only weight: it does not run empty, get hot or burn. It drives in the traffic only if you choose it there.

**Pickup.** Four doors, an open load bed and a 5.0-litre V8 that drives the rear wheels. The bed is hollow: its walls, its floor over the frame and its tailgate have points of their own, so a hit from behind folds the bed and leaves the cab alone. The tailgate hangs on two hinges at the bottom and falls open when its latches give. With little weight over the driven wheels the tail steps out easily in the wet; crates, a spare wheel, fuel cans, a toolbox, a cover or a roll bar for the bed are in the garage and weigh nothing. It drives in the traffic only if you choose it there.

**Muscle car.** A long hood with a scoop, a 6.4-litre V8 with 465 hp on the rear wheels, a short cabin far back and two black stripes in any color. Less grip than the sports car and more torque, so the tail steps out when you ask for it. It fits on the car trailer.

**Van.** A panel van with a diesel and driven front wheels: a short nose, a tall closed box behind the front seats, a tailgate up to the roof. It leans in bends and is the usual thing for deliveries besides the truck.

**Tow truck.** The pickup on stronger axles, with four driven wheels, a big diesel, amber lights, and a boom over the tail. Back up to a car, hook the cable to it (**Enter** twice) and hold **full stop**: the cable runs over the end of the boom, so it lifts the nose of the other car until its front wheels hang in the air. Wound in all the way, the car sits on the bar below the boom and follows without swinging, round corners and when you brake. The bar is a spring of 90 kN/m in `physics/src/rope.cpp`; the boom itself hangs on the frame of the truck as one rigid piece (`boomOf` in `web/src/cable.ts`).

**City bus.** A low-floor bus with two double doors and a 330 hp diesel at the back. The floor, the posts between the windows, the roof and the walls are one structure and bend together. Its underside is sheet metal between the frame, cross-beams and the tubes along the sides: a post, a boulder or a shell leaves a dent there or tears a hole, while the frame holds. There is no hood in front to crumple, so in a frontal crash the front wall comes in toward the driver, who sits right behind the glass; a hit from behind folds the engine bay. It weighs as much as eight cars, so it needs room to stop and pushes other cars far more than they push it.

Its doors open and shut with **O** or the button beside the indicators. Each has two leaves that swing inward, so nothing reaches out to the people on the sidewalk, and one hears the air, and three beeps before they shut. They only open while the bus stands, and shut by themselves when it drives off; in the bus job they open by themselves at the stop. A door that a crash has broken stays as it is. The code is `web/src/doors.ts`, the tests are in `physics/tests/doors.test.ts`.

**Fire truck.** A crew cab for five, lockers with roller shutters, a ladder on the roof and 2,150 L of water in a tank of its own, high up in the middle: 13.6 t with 450 hp. Hold **Shift** or **L** (Water on a touch screen) for the water cannon on the roof. It aims at the nearest fire between 4 and 52 m away by itself, or straight ahead when there is none, but it does not shoot through walls. A full tank lasts 65 s. Stop beside a hydrant and it fills up again in half a minute. **O** switches the siren on, then to the blue lights alone, then off. With the siren on, drivers ahead move over to the right and slow down, and the police do not chase you for speeding. All of it works for the second player too. The rules for the water are in `web/src/water.ts`, not a simulation of flowing water; the picture is made by `web/src/waterview.ts`.

**Dune buggy.** An open tub with a cage of tubes, 140 hp behind the seats, big rear wheels and long, soft springs. No doors and no windows. The cage is strong: a rollover hardly bends it. The wheels stand free, so they are the first thing a crash tears off. It drives in the traffic only if you choose it there.

**Le Mans hybrid.** A closed racing car with a 595 hp V8 at the rear and a 270 hp electric motor on the front wheels, which joins in above 120 km/h. The battery holds 4 MJ. Full gas empties it, braking fills it again. By itself the car uses three quarters of the motor; hold Shift or L (Boost on a touch screen) for all of it. At top speed the air presses it down with more than its own weight. It comes on slicks, so it is weak in the wet and off the road, it is too low to roll over in a skid, and its wheels stay on in the crash tests, as with the tethers of a real one. It drives in the traffic only if you choose it there.

**Driver's seat.** Under Camera, or with C, you sit inside and drive from there; drag to look around. Every vehicle has its own seats, a bench or bunks, a dashboard with working speed and rev needles, a steering wheel that turns with the front wheels, sun visors, door panels and a lining. All of it hangs on the same structure as the body, so it bends along in a crash. The interiors share one picture sheet of 2048 x 1024 (about 260 KB with its relief) and one material. Only the cars you drive or crash have them; traffic keeps plain seats. The mirrors, the map and the fuel gauge are painted on and show nothing real, and nobody sits in the seats.

**Doors.** A shut door hangs on its hinges and latch and is held against its frame all around by seals, so doors and windows stay within about 3 cm in hard corners (`physics/tests/drive.test.ts`); the truck's window tops can still move about 5 cm against the cab as a whole. The seals let go together with the latch in a crash.

`web/src/garage/forms.ts` describes the passenger cars by their outline and measures; `car.ts` makes the points and beams from that and `body.ts` the metal. `truck.ts` is the truck; `bus.ts` and `firetruck.ts` share its workshop (`heavy.ts`) and a picture sheet made by `tools/service-textures.py`. To make another car, copy an entry in `forms.ts`. The buggy and the Le Mans car have bodies of their own in `special.ts` and share a picture sheet made by `tools/special-textures.py`.

| Control | What it does |
| --- | --- |
| Handbrake off the gas | Above about 50 km/h it slows the car, with the tail held in line. Slower than that it swings the car round |
| Handbrake with gas and steering | Starts a drift (easy handling). Keep holding steering and gas to stay in it. Holding the handbrake for more than a second turns the car across the road, and from about 120 km/h it then rolls over |
| Handbrake while steering | Starts a drift (realistic handling). Pull it for about half a second, then give gas: hold the steering for a wide slide, steer the other way to catch it. The car helps a little, but who pulls long at high speed and never countersteers can spin. Holding the handbrake for more than a second still turns the car across the road |
| Direct steering | The front wheels turn at once (default) |
| Mouse left/right | Just move the mouse: the middle of the picture is straight ahead, and toward the left or right edge the wheels turn fully. No button and no pulling down; a bar at the bottom shows where you are. A and D still work and take over until the mouse moves again. Gas, brakes and handbrake stay on the keyboard |
| Mouse wheel | Grab the steering wheel at the bottom of the screen with the mouse and turn it around its middle: half a turn is full lock. It stays where it is held and springs back when let go. Gas, brakes and handbrake stay on the keyboard |
| Smooth steering | A and D turn a simulated steering wheel, shown on the screen. It takes about half a second to turn fully and springs back when let go |
| Gas pedal: full power | Hold W for all the engine has (default) |
| Gas pedal: speed limit first | In the menu under "Gas pedal (W)". Where a limit is posted (city and nature park), holding W drives up to it, keeps it uphill and downhill and slows down gently where less is posted. Tap W twice and hold: full power, until you tap W once. The label under the sign says which one is on. Beside the road the last limit still counts; in races and on the test grounds W is always full power |

**Indicators.** **Q** left, **E** right, or the three buttons at the lower left; the same again switches them off, and the key to the right of the full stop (or the triangle) is for the hazard lights. As in a real car they go out by themselves once the corner or the change of lanes is over and the wheels are straight; the hazard lights stay on. The amber part of the lamps flashes 88 times a minute at the front, at the back and at the back of a trailer, dents along with the lamp and dies when the car burns out. In the driver's seat a green arrow flashes on the dials and the relay ticks under the dashboard; from outside you hear nothing. With manual gears Q and E change gear: use comma and full stop, which do it everywhere except while the tow cable holds something. The tank has none.

**Brake lights.** Whenever the brake is on, everything red in the rear lamps lights up: on your car and its trailer, your friend's car, opponents, traffic and police. Not with the handbrake or when you only take your foot off the gas, as in a real car. Backwards, S is the gas and W the brake.

**Other drivers** use both. They blink before they turn off, about three seconds ahead or right after the junction before, on ramps, and at least three flashes for a change of lanes or while overtaking; they show red while they slow down or wait at a light; and whoever is stranded after a crash puts the hazard lights on. Police on a chase do not blink. Code: `web/src/signals.ts` (beat and stalk), `web/src/signalview.ts` (lamps).

**Their engines** can be heard when they are close: traffic, police, opponents, and the car of the second player, each with the engine of its vehicle. They get louder as they come nearer, come from the side they are on, drop in pitch as they pass, and rev up, shift and idle as the car drives. Cars are heard from about 85 m, trucks and buses from 125 m, and the five that matter most at once.

## Trailers

Choose one under Vehicles in the panel or in the menu. The choice is remembered, once for the cars and once for the truck. In the crash test center every car has its own choice.

| Trailer | Behind | Weight | Length of the box | Structure |
| --- | --- | --- | --- | --- |
| Semi-trailer | Truck | 10.6 t with its load | 13.6 m, 3 axles | 393 nodes, 2,241 beams |
| Cargo trailer | Cars | 0.76 t | 2.5 m, 1 axle | 200 nodes, 1,045 beams |
| Caravan | Cars | 1.1 t | 4.7 m, 1 axle | 288 nodes, 1,485 beams |

A trailer is a vehicle of its own, of points and beams like the cars, so it dents, tears and gets hit by others. It hangs on a coupling that turns freely, pulls and pushes, and can break. It brakes together with the vehicle in front of it, with ABS, and also when it has been torn off.

- **Driving.** Starts are slower, and corners need more room: the trailer cuts them. When backing up it swings the other way and folds up if you keep going; then the two bodies touch.
- **Crashes.** A light trailer pushes from behind. Straight into a wall, the coupling holds the cargo trailer behind the sedan up to about 100 km/h; a caravan behind the stiff, heavy SUV tears off from about 30, the semi-trailer from about 40, and then pushes on into the cab.
- **Replay, repair, damage picture and traffic** know it: other drivers and the police see how long you are.

- **On and off.** **L** unhitches the trailer where it stands, and hitches it up again when you have backed up to it, in free drive and in the career.
- **The car trailer.** **U** sets it down and lets two ramps out at the back; **U** again puts them up. Drive a car up slowly and strap it down with **X**: you go on in the car that pulls it, and the other one rides along with its weight. For unloading, **U** and then **X**: you sit in that car again, behind the ramps. In the career the cars are your own, in free drive you choose one. The rules are in `web/src/trailers.ts`.

What it leaves out: wheels hang on single arms, not on solid axles; the load is part of the frame and cannot shift; traffic has no trailers. With easy handling, a violent swerve at about 90 km/h tips the truck over with its trailer. There is no trailer for the tank and none in the rollover test.

`web/src/garage/trailer.ts` has structure and body, `web/src/hitch.ts` puts the two together, `physics/src/trailer.cpp` has the coupling and the brakes, `physics/tests/trailer.test.ts` checks it. The three share one picture sheet, made by `tools/trailer-textures.py`.

## The tank

Pick it under Vehicles, as your car or as the other one. It belongs to no real army and no real model.

| Key | What it does |
| --- | --- |
| W A S D | Drive. It steers with its tracks and can turn on the spot |
| Mouse | Click the picture, then move the mouse: turret and gun follow the yellow mark as fast as they can. Click fires, right click opens or closes the gunner's sight, the wheel zooms, Esc lets the mouse go. O or the button turns it off |
| Arrow keys | Turn the turret, lift and lower the gun. Slowly at first, for fine aiming |
| Space | Fire. Loading takes 3 s |
| E | Change the shell |
| Q | Gunner's sight, then zoom: 2, 4, 8 and 16 times. In the sight also the mouse wheel, + and − |
| L | Stabilizer on or off |
| C | Behind the gun, gunner's sight, commander's hatch, free |

The stabilizer keeps the gun at its height while the tank pitches and brakes, and in the gunner's sight also in its direction while the tank turns. In the other views the turret turns along with the tank, so that you keep looking where you drive. The sight has marks for the range of the shell that is loaded, in metres, and the closer you zoom, the slower the gun turns.

On a touch screen there are buttons for all of this. The ring shows where a shell fired now would hit; it is red on a vehicle. The panel says how far away that is and what the last shell did.

| Shell | How it flies | What it does |
| --- | --- | --- |
| High explosive | 17 kg at 900 m/s | Goes off on what it meets, with a pressure wave and about 3,200 splinters: wrecks a car, buckles doors and breaks windows of one it misses by a few metres, knocks down breakable things, breaks a tank's track, but only pits its armor |
| Armor piercing | 8 kg at 1,550 m/s | Goes through cars and leaves a hole, also through several. A tank stops it in front, or it bounces off the sloped plate; through the side or the rear it gets in, and if it meets the ammunition the turret is thrown off |

A shell is a point with a weight that flies under gravity and air drag; every step of 0.5 ms checks its way against the ground, walls, trees, loose things and every triangle of every vehicle. The barrel slides back and the recoil rocks the tank. Turret and gun are parts of the same beam structure on motors, and the gun keeps its height while the hull pitches. Slow motion and the replay show the shell in flight. What a shell tears off is slowed by the air and lies still after a few seconds, so that wrecks cost no computing time. The tank rolls over cars and flattens them. With a broken track it limps and turns around that side.

**Pressure and splinters.** The wave runs outward faster than sound and pushes on every panel when it gets there: hard up close, on the side that faces it, and weaker behind other metal or a wall. Windows break up to about 12 m away. Each splinter weighs between 0.03 and 80 g and flies its own way at about 1 km/s: into one side of a car, through what is inside and perhaps out of the other. It can let the air out of a tire, open the radiator or stop the engine. **Every hole shows**, at its true size from about 2 mm on, with bare metal around it, and stays in its place on the metal however that bends. A small window counts them. **J** or **See hits** flies the camera to them, and **U** or **Mark holes** puts a ring around each: red went through, yellow is only a pit. In slow motion from 1/50 on you can watch the wave and the splinters.

**Torn to pieces.** A direct hit tears the body along lines, into pieces the size of a hand close to the burst and of a fender farther out, up to about 1.7 m from it: the beams across those lines break, and what nothing holds any more flies off as one piece and crumples where it lands. Doors, hoods and bumpers are ripped off their hinges when the wave pushes them away from the body hard enough, also by a shell that lands within about 2 m; at 4 m they only hang loose. Wheels come off up close. The small window counts the pieces of the body, and the panel lists the parts. The middle of the car always stays in one piece, so a car is not blown in half, and single pieces do not touch the car they came from. Armor is not torn.

What it leaves out: holes are drawn onto the metal, so one cannot look through them, and they do not weaken it, except where a heavy splinter cuts a beam; the armor has thicknesses, but is not cut open; the case of a real shell breaks into more and smaller pieces; the wave does not bounce off walls or the ground; splinters leave no marks on walls, ground and loose things, and the tracks of a tank show none; the crew does not exist; walls, trees and rocks stop shells but stay whole; the track is drawn around the wheels and only its side pieces are part of the structure. Nobody but you fires: another tank just stands there. In crash tests the tank rolls like the other vehicles and has no gun. It drives the same with both kinds of handling. The window "Driving forces" shows the first four of its sixteen wheels.

`physics/src/tank.cpp` has the tracks, the gun and the shells, `web/src/garage/tank.ts` the structure and the metal, `web/src/tracks.ts` and `gunfire.ts` draw tracks, fire and smoke. `physics/src/blast.cpp` has the wave and the splinters, `web/src/holes.ts` the holes, and `physics/tests/blast.test.ts` checks both. `tools/tank-textures.py` paints the camouflage. `physics/tests/tank.test.ts` checks it.

## Bumps and rocks

To the right of the wall and the ramp of the free drive. "Start at" in the side panel puts the car right in front of them, and Repair then brings it back there.

| Lane | What is on it |
| --- | --- |
| Waves | Long waves, three speed bumps and a low table |
| Washboard | Ripples 1 m apart, then cobbles |
| Twist | Humps left and right in turn, 18 and then 30 cm high, which leave a wheel in the air. In the realistic sedan the last ones need a run-up |
| Potholes | 26 holes, 7 to 16 cm deep, and two pairs of curbs |
| Jumps | A round crest and a table 95 cm high |

Behind the lanes three ways lead through boulders and up a hill 3 m high: easy, medium with ledges of 18 cm, and hard with ledges of 30 cm at the steepest. Every vehicle gets up the easy one. The hard one is for the all-wheel drive SUV; the others mostly get stuck there.

### The rock park

Behind that hill, 132 by 112 m full of boulders, from rubble to giants about 5 m high, with room to find your own way between them. Four trails lead through it. "Start at" puts the car in front of any of them.

| Trail | What is on it | Who gets through |
| --- | --- | --- |
| Creek bed | A winding bed of small stones between big ones | Every vehicle |
| Boulders | Stones up to about 40 cm close together and a rise in the middle | SUV, rally car, tank |
| The gaps | Five crevasses 30 to 75 cm wide, two of them slanted, craters left and right in turn, a long crevasse to straddle, four steps down. Rubble fills the crevasses on the left side | SUV, with care |
| Mountain | 8 m high. Straight ahead over two slabs, the upper one at 26 degrees; to the right over ledges of 34 cm | SUV over the ledges. The slabs want a locked differential, all-terrain tires and more ride height; with these even the sedan gets up |

Slow is right: 8 to 10 km/h, and look where the wheels go. `web/src/crawl.ts` lays the stones out, the same ones every time. The picture uses fewer points further away and is put together piece by piece while the game runs. Nothing overhangs, and the stones neither roll nor break.

`web/src/yard.ts` holds the shape as plain formulas over a grid of 20 cm, `web/src/yardview.ts` draws it. On this ground a wheel is a round disc as wide as its tire that touches wherever it is nearest to its hub (`tireForces` in `physics/src/vehicle.cpp`), so it meets the face of a stone before it is on top of it. `physics/tests/yard.test.ts` drives all of it. The stones do not move or break.

## Tow cable and winch

In free drive and the nature park every vehicle carries a cable with a winch. Press **Enter** (or **Hook on the cable** in the panel), point at something within 40 m and click or tap it; **Enter** again takes the nearest thing. It holds on to other cars, traffic, trailers, single doors and lids, trees, poles, rocks, barriers, barrels and the ground itself. Hold **full stop** to pull in and **comma** to let out; **Enter** lets go.

- A cable only pulls. Hooked to a loose thing the winch brings it here while your car stands braked with chocks under its wheels; hooked to something fixed it pulls you there, also out of the rock park.
- A towed car rolls freely, with someone at its wheel: it steers after the cable and brakes as much as it takes to keep it tight. The cable gives way softly at first, like a recovery rope, and only gets stiff after 30 cm. So it follows evenly on and off the gas, through bends and when you brake, instead of being snatched along. Towed backwards, it is not steered.
- The winch pulls with 4.6 t, more in heavy vehicles (65 % of their weight). Beyond that it stalls. The cable snaps at 2.7 times that: a hard jerk does it.
- It pulls at the structure of the car. Hooked to a door, the door comes off.
- In a game for two, both have one, and you can tow each other. Loose barrels and barriers are left out there.

The cable runs in a straight line. It does not bend round corners or touch what lies between, and the winch is quicker than a real one. Code: `physics/src/rope.cpp`, `web/src/cable.ts`, `web/src/cableview.ts`.

## Tire marks

A tire that slides on a paved road leaves a black line, darker and longer the faster it slides; on a wet road it is fainter, on ice there is none. The marks stay after a repair and go when you change the place or when 7000 newer pieces have been laid. In a replay they appear when they were made (`web/src/marks.ts`).

## Breakdowns

What breaks stays broken until you repair the car (R). A panel at the lower left says what it is. It can be switched off in the menu.

| What happens | When | What it does |
| --- | --- | --- |
| Radiator leaks | A hit bends the metal around it, for a sedan from about 20 km/h into a wall | The water runs out within half a minute to a few minutes, with steam from the hood. Without water and flat out, the engine loses power after about a minute and is then ruined; driven gently it lasts |
| Flat tire | A wheel is pushed hard against a pole, a block or a wall, its suspension tears, or a very hard landing | The corner drops by 6 to 10 cm, the car pulls to that side, brakes itself a little and grips less |
| Bent wheel | A crash, a kerb or a hard landing bends the metal that holds it by more than 4 degrees. Driving alone never does, however hard you brake, steer or drift | The car pulls to one side. This comes from the bent structure itself; the panel only names the wheel |

Only the player's car breaks down like this, not traffic, police or the cars of the crash tests. The code is `coolEngine`, `checkWheels` and the tire part of `tireForces` in `physics/src/vehicle.cpp`, the words are in `web/src/faults.ts`, the steam in `web/src/steam.ts`. The heat is a simple balance of gas, engine speed, water and wind, not a model of a real cooling system.

## Fuel

In free driving (test area, nature park, city, race track without opponents) every car has a tank that runs empty and can leak. The switch **Fuel** is in the panel and in the menu, next to it how fast fuel is used up: as in reality, 10 times faster (default) or 30 times faster. Both are remembered. Races, the drag strip, the derby and the crash tests go without. How a car drives and crashes is the same with and without fuel.

- **The gauge** is at the lower right of the picture. The panel shows what is left, what the car really uses per 100 km and how far that lasts. A sedan needs about 8 L at 100 km/h, a truck 35 L of diesel, the electric limousine 24 kWh; full gas several times as much. An engine from the workshop uses its own fuel, so one on methanol empties the tank twice as fast.
- **Empty.** With the last half liter the engine sputters, then it stops and the car rolls out. An electric car first loses power. **Repair (R)** also fills the tank.
- **Leaks.** The tank hangs under the floor in front of the rear axle; you see it when the car lies on its roof. When the metal around it is bent, it tears: backing into a wall at 50 km/h costs a sedan about 13 L a minute, at 100 km/h about 60 L. A hit at the front does nothing to it. Splinters from the armored tank's shells make holes too. Racing cars have tougher tanks. What runs out leaves a wet trail on the road and a puddle where you stop, also in the replay.
- **Other cars leak too** when they are hit in the city or the nature park: traffic, police and parked cars, from the tank when the metal around it bends, or from a fuel line after a hard hit from any side (their speed has to change by some 9 to 25 km/h at once). They can burn like your own.
- **Gas stations.** The city has 17, the nature park 3, the canyon 2, and the whole region all of these and one more on the canyon pass. They are shown on the small map as green signs; when you run low the nearest one turns yellow and stays at the edge of the map. Stop beside a pump, within about 4 m, and press **F** or the button. It stops by itself when the tank is full or you drive off. The electric limousine charges there. A pump that has been knocked over gives nothing.
- **Two players** each have their own tank and their own setting, and the other one sees the trail and the hose.

**What it does not do.** Spilled fuel is not slippery, a full tank is not heavier than an empty one, and pumps are about six times as quick as real ones. Traffic and police never need fuel.

### Fire

Fuel that runs out of a torn tank can be lit: by sparks from the crash or from scraping metal, by a hot engine, by a shell, or by a fire nearby. Flames run back along the trail at about 3 m/s, puddles burn as fast as gasoline really does (about 0.075 liters a second on a square meter), and a car needs about ten seconds until it is all in flames. Its paint blackens in patches, the windows burst, the tires blow one after the other, the end with the tank first, and the engine dies. After about two minutes only a burnt-out shell is left. A car that stands right beside it catches fire as well. Driving into deep water puts a fire out. Diesel is much harder to light than gasoline. The electric limousine smokes first, and only after a very hard crash. **Repair** (R) gives you a new car, as always.

**Leaks catch fire** under the fuel switch says how often: never, rarely as in reality (about one torn tank in thirty), sometimes (about two in five, as it is set), or nearly always. For two players the choice of the one who invited counts.

**The fire brigade comes.** When a car burns after a crash in the city or the nature park, yours or anybody else's, a fire truck sets out a few seconds later. It drives there over the roads with blue lights and siren, goes over red lights with care and past queues on the left. It stops where its water reaches, 9 to 44 m away, puts the fire out, covers spilled fuel with foam and drives off again without its lights. From the first flame to the last one it usually takes 25 to 65 seconds, so your car is badly burnt but often not a mere shell. Short messages say what it does, and the small map shows it as a dot that blinks red and blue, at the edge while it is far away.

**The others make way for a siren**, for this truck and for yours when its siren is on (**O**). Whoever is ahead of it or comes towards it pulls over to the right and stops until it is past. Where there are two lanes, a gap opens in the middle. On the highway they slow down but do not stop. At junctions the crossing traffic holds, even at a green light, and those who stand at a red light in front of it move on over the line when the junction is clear. Each driver takes 0.4 to 1.3 s to notice. If it stands for more than 6 s, they drive on. For police sirens they only move over a little, as before. `web/src/siren.ts`, `physics/tests/siren.test.ts`.

It is one real truck of the traffic: 13.6 t, as solid as all the others, and it starts out of sight, 240 to 1,000 m of road away. It says so when no road leads close enough, for instance deep in the woods. When it is badly hit on the way, another one is called. In a dead end or on a forest track it stays where it is until you have left, as it cannot turn round. It does not come in races, during the fire brigade job, or while you drive a fire truck yourself: then the fire is yours. **A fire truck comes** beside the choice above switches it off. For two players in the city both see it, and the one who invited decides. `web/src/brigade.ts` finds the way and drives; `physics/tests/brigade.test.ts` and `node web/tests/browser.mjs brigade duobrigade` check it.

These are simple rules (`web/src/fire.ts`), not a simulation of heat and gas: there is no explosion, metal does not get weaker as it heats, houses and trees do not burn, and the people in a car are not affected. The physics only learns that engine and tires fail and that the hole in the tank grows (`sim_burn`); without a leak nothing changes. `web/src/fireview.ts` draws flames, smoke and scorched ground from the time alone, so slow motion and the replay show the same. There is no fire where there is no fuel: crash tests, races, the drag strip and the derby. You can also put fires out yourself with the [fire truck](#the-vehicles).

The physics of the fuel is `useFuel` in `physics/src/vehicle.cpp`: the work the engine does, divided by what a liter gives, and an outflow after Torricelli through a hole that grows with the bent metal. `web/src/fuel.ts` holds the tanks, `web/src/stations.ts` the pumps, `web/src/fuelpanel.ts` the gauge and the box at the pump, `web/src/fuelview.ts` trail, drops and hose. `physics/tests/fuel.test.ts` and `physics/tests/stations.test.ts` check it.

## Impact forces

I or the button under Show opens the window, in every mode and also in the replay. It gives the force now and at its hardest for each side of the car, and for the last hit the g, the change of speed and how long it lasted. A red arrow is the push at this moment; an orange one stays where the last hit was hardest. Both end where the car is hit.

It counts obstacles, other cars and the ground against the body, but not the tires on the road. Forces are smoothed over a few milliseconds, as in crash tests. A hit begins at 0.3 g, one with the ground at 3 g, and another one counts as new after 0.4 s without. When a car is squeezed from two sides at once the total is small, but the sides still show it.

## Replay and slow motion

K or the Replay button shows the last crash again, starting just before its first hit. It works at any time, however long you have been driving. The run waits meanwhile.

| In the replay | How |
| --- | --- |
| Move through it | Drag the slider; red marks are hits. Left and right arrow step, Home and End jump, Space or P plays and pauses |
| Speed | Real time, 1/2, 1/4, 1/10, 1/25, 1/50, 1/100, 1/250 or 1/500, also with T. The same speeds work while driving and in the crash tests |
| Camera | Drag and scroll, C for the other cameras, Z to fly freely |
| Go on | K, Esc or Close goes back to where the run stopped |

Kept are the last crash, from 2 s before to 3 s after it, no matter how long ago it was, and the last seconds of the drive, together up to 20 s; or the first 30 s of a crash test. All of it takes at most 90 MB, so it is less with many real cars around. A car that stands still is not recorded any more after 2 s, so a crash is not lost while one looks at it. The replay computes no physics: `web/src/tape.ts` keeps snapshots the physics sent, every 8 ms and up to every 4 ms while metal bends, and draws smooth curves through them. So in between it is an estimate, at 1/500 noticeably. Slow motion while driving computes every step (0.5 ms) for real. A repair or a new test clears the recording, and it cannot be saved.

## The garage

G opens it, also while driving. Everything is remembered for each vehicle, and one button brings back the standard.

| Tab | What there is |
| --- | --- |
| Drive | Driven wheels, most steering angle, [rear-wheel steering](#four-wheel-steering) up to 25° |
| Engine | The way into the [engine workshop](#the-engine-workshop), eight ready-made sets (street, track, time attack, drift, off-road, desert, rock crawler, monster), three stages of more power, one or two bottles of nitrous oxide (25% more for 8 seconds or 45% more for 10), and for the Le Mans car how its electric motor helps: balanced, attack, save or off |
| Gearbox | [Every gear by itself](#gears), 2 to 8 of them, final drive, low range, quicker gear changes, differential, gear spacing |
| Tires and brakes | Sport, slicks, all-terrain, drift; sport and carbon ceramic brakes; brake balance |
| Suspension | [Suspension type](#taller-suspension) up to 42 cm higher, ride height, springs, rear springs against the front ones, shock absorbers, both anti-roll bars, and how much it bears before it bends or tears off: worn out, standard, reinforced or heavy duty |
| Wheel angles | Camber front and rear, rear toe-in, wheel spacers, steering speed |
| Frame and weight | Weight, half or full roll cage, crash bar (push bar or heavy ram bar), wing angle |
| Body parts | Eight ready-made kits (street, track, wide body, drift, muscle, rally, off-road, expedition), or part by part: rear wings, fronts, rear bumpers, hoods, 8 roofs, 4 grilles, hood pins and straps, windscreen strip and visor, tow points, light under the car, louvres and visor, skirts, blades and steps, arches, flaps, exhausts, flag whips, a snorkel, cargo and nets. The rally car, the truck, the buggy and the Le Mans car take only some of them, and the electric limousine has no exhaust or blower |
| Wheels | 18 designs besides the standard one, rim size, tire height and tire width by slider, color, color of the rim's edge, two-tone rims, brake calipers, lines on the side of the tire. The truck's wheels take a color and the tire sizes |
| Paint | Colors, also one for each panel: roof, hood, trunk, doors, bumpers. Finishes up to candy and rust, patterns from stripes to camouflage, color of the added parts, also carbon |
| Lamps and lettering | Race number and what it stands on, stickers of made-up sponsors, number plate with your own text, color of the lamps and tail lights, window tint |
| Interior | Color of the seats, the dashboard and the roll cage |

### Taller suspension

| Type | Body | Each side wider | Travel either way | Largest tires | Weighs (2 t car) |
| --- | --- | --- | --- | --- | --- |
| Standard | as built | | 9 cm | 116% | |
| Lift kit | + 8 cm | 2 cm | 12 cm | 124% | 35 kg |
| Long travel | + 13 cm | 10 cm | 19 cm | 130% | 80 kg |
| Portal axles | + 24 cm | 12 cm | 20 cm | 140% | 240 kg |
| Monster | + 42 cm | 30 cm | 22 cm | 150% | 500 kg |

All vehicles but the tank take them, and the buggy is too light for the monster axles. The structure is really built that way: with portal axles and monster axles the hub sits below the arms, so the arms stay level and the belly clears rocks. From long travel up, the car also gets a tubular chassis: the points where an axle and its springs are bolted on are joined by welded tubes, and rails run from axle to axle. Rubber blocks end the travel of the arms before a hard landing can swing them past their springs, and stops do the same for the steering. So full braking, a jump off a ramp of 3 m at 60 km/h and a square block of 25 cm at 45 km/h leave the wheels within 3 degrees of straight. A block of 40 cm in front of one wheel still tears that wheel off at 60 km/h, and the body itself crumples as before. The extra weight is in the axles and the chassis, so the middle of the weight rises by about half as much as the body. Ride height, springs, dampers and anti-roll bars work on top of it. Under a raised car the arms, springs, housings and shafts are drawn where they are in the structure.

Under full power the nose of a tall car rises more than that of a low one: 3 to 5 degrees on monster axles with a turbo, 1 to 2 on ordinary cars. That is so with any driven wheels, because the tires push at the road and the weight is high above it. Arms that lean take away part of it, as in real cars.

A tall car falls over before its tires slide. With the driver aids all on, it therefore only steers as sharply at speed as it can stand; with them off nothing stops it from tipping over.

### Four-wheel steering

Rear-wheel steering is set in the garage under Drive, 0 to 25°. While driving, the key right of P (`[`, on a German keyboard Ü) or the button at the bottom left chooses what the rear wheels do:

| Way | Rear wheels |
| --- | --- |
| Automatic | against the front ones when slow, straight from about 50 km/h |
| Tight turns | the same, but fading only at 90 km/h: agile, and the tail comes round |
| Crab | the same way as the front ones: the car moves sideways without turning |
| By hand | the left and right arrow keys, or two buttons, while A and D steer the front ones |
| Straight | not at all |

Measured at 14 km/h: the circle of the SUV shrinks from 8.6 to 5.8 m across the middle of the car with 15°, that of the sedan from 7.8 to 4.2 m with 25°, that of the truck from 9.5 to 6.0 m with 15°.

### Gears

Every gear has a slider that shows its ratio and its speed at the redline; a picture shows how they follow each other. Each gear is at least 4% longer than the one before. The low range (2, 2.7 or 4 to 1) shortens all of them while it is on: the key right of L (`;`, on a German keyboard Ö) or its button, below 25 km/h. The electric limousine has one gear, so only the final drive can be set there.

Tire height and width change how the car drives, so they count as tuning: a tall tire lifts the whole car, clears rougher ground and makes every gear longer, a low one is quicker away; half as wide again grips about 6% better in a bend, but costs some speed and floats sooner in the wet. The size of the rim is for the looks only. Not included: tires rubbing in the arches, and extra weight.

Tuning works with realistic handling only; looks work everywhere except in the crash test center, where each car keeps the color it is known by. Wings and splitters press the car down more the faster it goes, and slow it a little. The added parts bend and come off with the panel they sit on, but the structure does not know them: a bull bar does not protect, a roof box weighs nothing, and a blower adds no power. Wheels only change how the car looks, too; grip is under Tires. Front, Side, Rear and Wheel in the window walk the camera around the car. Extreme settings are allowed to be bad: high up, on soft springs and sticky tires, a car tips over in a fast bend, and the window says so.

`web/src/upgrades.ts` holds the settings and what they do, `web/src/garage/extras.ts` the body parts, kits and paint, `web/src/garage/wheels.ts` the wheels, `web/src/garageview.ts` the window, `web/src/legs.ts` draws the suspension of raised cars. Tested in `physics/tests/chassis.test.ts`.

**Le Mans hybrid.** The electric motor can be set to Balanced, Attack, Save, Unlimited (all of it all the time, from a battery that never runs empty) or Off.

**Nitrous.** Hold Shift or L with the gas down. The bottle is full again after a restart (R). Electric cars and the tank take none.

### My cars

"My cars", in the menu and in the garage, keeps up to 60 cars under a name of your own: tuning, body parts, paint and the engine from the workshop. They stay in this browser. "Copy code" gives a text that starts with `CTLCAR1.`; whoever pastes it into their "My cars" has the same car. What comes in is checked like anything else from outside, so a changed code can't bring in a car that the garage wouldn't allow (`web/src/saved.ts`).

## The engine workshop

A window of its own, from the menu or from Engine in the garage. Choose one of six cars, then build an engine for it from nothing or from one of thirteen ideas between a three-cylinder turbo and a W16.

| Step | What there is to decide |
| --- | --- |
| Quick tuning | Whole packages for boost, engine map, intake, exhaust, camshaft, revs, flywheel, nitrous, cooling and life, with boost pressure, rev limit and idle speed beside them. *Strengthen what is overloaded* finds the cheapest parts that hold |
| Block | Inline, V, boxer or W, 2 to 16 cylinders, angle, bore, stroke, five metals, open or closed deck, gasket, head studs, main bearing caps |
| Crank and pistons | Crankshaft, flat or cross plane, rods, pistons, balance shafts, rod length, compression, flywheel, vibration damper, belt pulleys |
| Pistons and walls | Ceramic crowns, coated skirts, rings, cylinder walls, oil jets under the pistons: less wear, more pressure |
| Head and valves | Pushrods to five valves, ports, variable timing, springs, valve metal and size, cam drive, duration, lift, cam profile, angle between the cams |
| Intake | Pipe length, manifold, throttles, filter, air duct, size of the collector |
| Boost | Three blowers, five kinds of turbo, pressure, size, charge cooler, water injection, bearings, anti-lag, wastegate, compressor wheel, turbine housing |
| Nitrous | Dry, wet or straight into each cylinder, and the bottles |
| Fuel and spark | Six fuels with diesel and methanol, fuel system, ignition, timing, mixture, engine map, rev limit, idle speed up to 3,500 rpm |
| Exhaust | Manifold, pipe length and width, silencer, catalytic converter, heat coating, connection between the banks |
| Oil and cooling | Sump, oil grade, oil coolers, radiators, fans, coolant, pressure in the system, water pump, thermostat |

**From the garage.** The window opens with the engine the car has now: turbo stage, intake, exhaust, camshaft, rev limit, flywheel, idle speed and nitrous from the garage come along as parts of it, stronger inside where that is needed, and can be changed further. Once the engine is put in, it takes the place of those garage parts. A diesel cannot have nitrous here, but keeps a bottle from the garage. Damper, studs, thermostat, coatings and the other small parts are worked out, but not all are drawn.

The engine is drawn from these measures and can be looked into, taken apart or seen in the car. Beside it stand power and torque over the revs against the car's own engine, whether it fits, how much of its strength each part uses, the price, and what the car would do with it. *Test at full power* runs it up on the bench, and if something is overloaded, that part breaks. *Start the engine* lets you play with the gas. Designs can be saved.

**Under the hood** you see the engine that is really in the car: the one from the workshop, or the car's own with the parts from the garage. In the garage, under Engine, *Open the hood* shows it; the hood shuts when you drive off. Trucks and the bus have no hood, so their body turns transparent instead. The engine moves with its block in a crash and can be seen once the hood is gone or in the X-ray view. *Plain block* brings back the simple engine all cars had before. It sits right behind the radiator and in front of the cabin wall. What would be too long, wide or high for the bay is drawn a little smaller, and nothing sticks through the hood. Only your own car shows it, and its parts do not turn there. The code is `web/src/motor.ts`.

**In the car** its torque, weight, revs, flywheel, turbo delay and sound are used. A heavy engine weighs on the front wheels. With breakdowns on, a radiator that is too small lets it overheat, and overloaded parts wear out until it breaks.

**Piston wear and cooling** each have a bar of their own. Skirts, rings, walls and oil let the pistons run up to about a quarter faster before they wear out, and the engine lasts longer. Oil jets, ceramic crowns and water injection let them bear more pressure. Everything for cooling together carries off about six times the heat of the plain radiator. How much each part helps is an estimate.

**How true it is.** `web/src/engine/model.ts` works out the average over each turn, not the waves in the pipes. For nine engines of the kinds found in real cars, from a 1.8 to a 12.7 litre truck diesel, power and torque come out within 11% of the usual figures; far from those it is an educated guess. Strength limits, life, fuel use and prices are rough. Money is only shown, there is no budget. The electric limousine and the tank take no engine. The times to 100 km/h in the window are estimates.

`web/src/engine/design.ts` has the parts and prices, `packages.ts` quick tuning and what comes from the garage, `shape.ts` the picture, `view.ts` the window, `fit.ts` the room in each car; `physics/tests/engine.test.ts` checks it.

## The race track

3.5 km with twelve corners, one way round, over hills. Choose it in the menu. Outside of the corners lies deep gravel that slows a car down hard, then a concrete barrier. Boards count down 150, 100 and 50 m to the hardest corners.

The clock starts at the line. A lap counts if the car goes all the way round and its middle stays on the asphalt. The best lap is remembered for every vehicle and each way of handling, and while you drive the clock shows how far you are ahead of it or behind. R puts the car back onto the track; the clock then waits for the line again. Nobody else drives there.

The curbs are only painted: a car does not feel them. The barriers cannot move or break. `web/src/circuit.ts` holds the corners, the barriers and the clock, `web/src/circuitview.ts` the picture; to change the course, move the corners in the list at the top.

## Races

Race opponents on the race track, on the closed roads of the nature park or through the open streets of the city: in the menu, or under Racing beside the picture.

| What to choose | |
| --- | --- |
| Course | The race track, a street race in the park (two sprints, the highway ring, a grand loop, a mixed rally loop with gravel) or one in the city, see below. 1 to 10 laps where it goes round |
| Opponents | 1 to 11 |
| How they drive | From polite to ruthless. Polite ones leave room and wait for a safe gap; aggressive ones brake later, dive into gaps, close the door and lean on you |
| Cars | Any mix of sedan, hatchback, SUV, sports car, rally car, electric limousine and truck |
| Tuning class | Like your car, standard, street, track, extreme, off-road, or mixed |
| Your place at the start | Front, middle or back |

**How they drive.** Each course has a racing line, the least bent way through the width of the road, and every opponent works out how fast its own car, with its own tuning, can take each part of it: grip, power, brakes, hills, brows and loose ground. It then drives there with the same pedals and steering wheel as you, through the same physics, and is dented and slowed by the same crashes. Nobody is given extra grip or speed to catch up.

**What it leaves out.** At most 7 opponents at a time, the nearest, are such full cars, fewer if the device cannot keep up. The others glide along their line at the same pace and turn into full cars as they come near; one that falls far behind looks repaired when it comes back. Someone stuck backs out or is lifted back onto the road after a while; whoever lies on the roof is out. There are no pit stops, tire wear or flags, and no traffic or police in the races in the park.

**In the city** the streets stay open. There are five courses: a downtown circuit (2.5 km), a loop over the boulevard and the highway (2.4 km), a sprint across town (2.7 km), a dash straight through downtown (1.4 km) and the highway ring (7.4 km). Yellow arrows on the road and arrow boards show where to turn, and the map shows the way. You choose how much traffic there is and whether the police join in.

- The opponents look for gaps in the traffic, wait behind a queue where there is none, and drive less fast the more is going on. Each of them can hit something, too.
- Traffic lights along the course are green for longer, and other drivers look out for racers before they pull out. No course crosses the railway.
- The police go after whoever they see speeding: you or one of the opponents, shown by a flashing dot in the standings. They take twice as long as usual to send more cars. Whoever they stop is out of the race.
- Two players cannot race in the city yet.

`web/src/courses.ts` holds the courses, racing lines and speeds, `web/src/race.ts` the drivers, `web/src/raceview.ts` the windows, `web/src/courseview.ts` the gates and arrow boards.

## Police chase

A game of its own, under **Compete** in the menu, in the city, the nature park or the whole region. Three levels of difficulty; the best score of each is remembered.

**Run from the police.** After a few seconds a patrol car is behind you. The wanted level climbs from one to six stars, and with it the number of cars, up to six at once. From level three (two on hard) they block the road, and spike strips lie on one side of it: a tire that rolls over one goes flat. You get 10 points a second for each star while you move, 250 for every police car that is ruined, and a bonus if you stay out of their sight for 15 to 30 seconds. Standing beside them for 3.5 seconds is the end. There are no repairs.

**Be the police.** Five runaways, one after another, each with a red mark over it and a red dot on the map. They pick their way at every junction, avoid dead ends, go round others and turn back when the road is closed. One is caught when it stands beside you or your support for 2.6 seconds, and gone when it is more than 460 m away for 12. **1** calls for a road block, **2** for a spike strip on the way it is about to take (every 25 and 18 s); good drivers sometimes steer round the spikes. **O** switches siren and blue lights; with the siren on the others make way. Choose a patrol sedan, SUV or sports car with a tuned engine, or your own car with blue lights, and up to three cars that help. **R** brings another car for 300 points; the runaway of the moment is then replaced by a new one.

The rest of the game knows it too: damage, traffic, replay and the map work as always. In the career there is police work too, and for two there is a chase of its own, see below. A runaway's strength, its flat tires (at most 47 km/h) and how it chooses its way are simple rules. `web/src/pursuit.ts` has the rules, `web/src/police.ts` the driving, `web/src/pursuitview.ts` the window, `web/src/spikes.ts` strips and mark; `physics/tests/pursuit.test.ts` checks it.

The patrol cars have more power, sport tires and brakes, and a suspension that is lower, stiffer and wider (`PATROL_KIT` in `pursuit.ts`): the tall SUV would tip over in every swerve otherwise. All police cars, also those the computer drives and your own car while you are the police, have a **crash bar** on the nose (`crashbar.ts`, drawn by `barview.ts`): bumper, crush zone, frame and engine mounts bear more, and what carries the bar may bend without the radiator leaking. A sedan that would lose its water at 15 km/h against a wall and its engine at 45 drives on. The garage has it for every car but trucks, buses, the tank and the Le Mans car. What counts as upside down is measured at the body, so a police car with a bent wheel goes on chasing.

**For two.** With a friend, one runs away and the other one is the police, each in their own car; the police car gets blue lights. The one who runs starts five seconds earlier and has to stay free for three minutes, or more than 420 m away for 12 seconds. It is an arrest when the car stands still beside the police for 2.6 seconds, and also over for whoever lies on the roof or does not get any further. There are no repairs. Afterwards you swap roles. In the city there is traffic, and up to three police cars of the computer can help; in the nature park you are alone. The host starts it. `web/src/pairchase.ts`, `physics/tests/pairchase.test.ts`.

## Crash challenges

Also under **Compete**: one run, as much damage as possible. Six of them: rush hour on the boulevard, one single crash, the city highway, the truck, the tank, and the highway of the nature park. Every car that is hit is examined as in the workshop of the career, and what its repair would cost is what it counts; each further car gives 10% more on everything. Your own car does not count, but you get the bill for it. The run ends when the time is up, or when your car does not move any more; what still rolls then may hit something. There are bronze, silver and gold, and your best result is kept. The police stay away. `web/src/crush.ts` has the rules, `web/src/crushview.ts` the window, `physics/tests/crush.test.ts` lets a robot play.

## Demolition derby

A round arena, 54 m across, with 1 to 7 computer drivers. Whoever does not get 1.5 m away within 10 s is out (6 s after the first four minutes), and the last one left wins. There are no repairs. You choose how many there are, how boldly they drive and which cars they have.

Every car is a complete soft body like yours, with its own engine, cooling and tires, so they break down for the same reasons: a torn radiator and an overheated engine, a flat tire, a bent wheel. The computer drivers look for somebody near and in line, take a run-up, hit, back off and come again, also backwards. The rules and the drivers are in `web/src/derby.ts`, without any graphics; `derby.test.ts` lets them fight until one is left.

Measured on the development machine (one core), as a share of real time, on average and in the worst tenth of a second:

| Cars | Fine | Basic |
| --- | --- | --- |
| 4 | 52%, 85% | 26%, 54% |
| 6 | 78%, 188% | 40%, 69% |
| 8 | 118%, 233% | about 50%, 115% |

So four are the default. With more, or on a slower device, the game takes the basic cars by itself, which bend less finely.

## Two players

In the menu under **Multiplayer**, each on their own computer.

1. One of the two presses **Host a game** there and sends the other one the code or the link.
2. The other one presses **Join a game** and enters the code, or opens the link and presses **Join**.

The host's computer calculates both cars, the guest's only draws them. Both can drive any car, realistic or easy, with their own tuning, and crash into each other. The host chooses the place: free drive, the nature park, the city, the race track, the off-road canyon, the drag strip or the derby, or a police chase. **R** repairs both cars and puts them next to whoever pressed it.

Things to know:

- **The two computers connect directly.** There is no game server. Each can see the other's internet address, so play only with people you know. To find each other they use public Nostr relays, which only see an encrypted greeting, and a public STUN server that tells each its own address.
- **It does not work in every network.** Some company, school and mobile networks forbid direct connections, and there is no relay server that would help out. The same Wi-Fi is the safest. If the code does not work, **Connect by hand** does without the relays: the two of you exchange two long codes yourselves.
- **The host needs about 3 Mbit/s of upload** and the faster computer. The host feels no delay. The guest does: the time over the line and back, and about 80 ms for smooth pictures.
- Traffic, trains and police are only in the city, see below. No computer opponents (except in the derby), trailers, dummies, pause or slow motion for two. The friend sees your color and tire size, but not your body kit or stickers.
- Both need the same version of the game: reload the page if it says so.

How it works: `web/src/net.ts` (the line), `web/src/stream.ts` (pictures: places as quarter millimetres, 30 times a second and allowed to get lost; damage: only what has changed, never lost), `web/src/duo.ts` (who tells whom what). `physics/tests/duo.test.ts` compares both drivers' cars and the guest's picture with the real one; `node web/tests/browser.mjs duo` plays with two browsers.

The host can also start a **race for two**: on the drag strip, on the race track over 1 to 10 laps, or on the streets of the nature park. The countdown waits until the other computer has built the landscape and shows the cars. Both get the same lights, the same clocks and the same result, and either can ask for another run. A repair during a race puts both cars back on the road where each of them was, and the clock goes on.

In the **demolition derby** both of you fight in one arena, against up to six computer drivers. Every further car needs more upload: about 1 Mbit/s each.

In the **city** both drive in the same traffic: the same cars, lights, trains, parked cars and knocked-over lamps on both screens. The host sets how many cars there are and whether there are police. When the two of you are far apart, the traffic is shared out between you. The police watch both and go after whoever speeds, one chase at a time; only the one they are after sees it as a chase. The city needs 3 to 5 Mbit/s of upload from the host: the more cars are really being calculated near the guest, the more. The guest sees dents in traffic cars up to 220 m away, and no traffic at all beyond 800 m. `web/src/townstream.ts` packs the streets, `physics/tests/cityduo.test.ts` compares both pictures, `node web/tests/browser.mjs duocity` plays it with two browsers.

The guest sees everything a little later (the way over the network and the smoothing of the picture, together mostly 0.1 to 0.2 s), and what they do arrives later, too. On the drag strip, where hundredths count, their clock is set back by just that, so both have the same chance; the winner is whoever is ahead after this correction (`Drag.lag`). On the race track the start does not depend on it, because one can hold the gas down before.

## The drag strip

Two cars side by side in a straight line: in the menu under **Drag strip**.

| | |
| --- | --- |
| Beat the rivals | Thirteen opponents with cars, engines, tuning and colors of their own: a plain hatchback, an electric limousine, a seven-tonne truck, a sixteen-cylinder sports car, a Le Mans car. The quarter mile takes them between 17.1 and 8.3 s. Each has a time to beat for every distance; whoever is beaten is marked, and after a win one button leads to the next |
| Any opponent | You are in the left lane, any car you choose in the right one. Three yellow lights, then green: whoever moves before that gets a red light and has lost. The opponent reacts sleepily, awake or like a professional |
| Compare cars | The computer drives both cars in exactly the same way and starts both at the same moment, so only the cars count. Less than 5 ms between them is a tie |
| Each lane | Any car except the tank; any engine that fits: standard, stage 1 and 2, big turbo, those you built in the workshop and the workshop's ideas; everything else as built, as in your garage, or in a tuning class |
| Gears | As the car is set up, or gears of your own for the strip: a slider for each gear, the number of gears and the final drive. Below stand the time to expect, and the gear and revs at the finish. *Find good gears for this distance* suggests some. They are kept for each car and leave the garage as it is |
| Distance | 1/8 mile, 1/4 mile or 1000 m |
| Afterwards | A time slip for both lanes: start after green, times at 18 m, 1/8 and 1/4 mile, time and speed at the finish, 0–100 and 0–200 km/h, and the differences. The best run of every car with every engine is remembered in a list |

As at a real strip, a lane's clock starts when its car has rolled one foot (30 cm), and whoever is first over the finish line wins, whatever the clocks say. Times are worked out between two steps of the physics. The strip always uses realistic handling. The air is calm, the tires are always warm and the track grips evenly, so times come out more regular than on a real one, and turbo cars cannot build up pressure before the start.

The expected time is worked out without driving. In the runs compared it was within 8% of the simulation, mostly within 2%. Standard gears are often good already: then it says so and leaves them. For two players the gears from the garage count.

`web/src/rivals.ts` has the rivals, `web/src/dragtune.ts` the gears. `web/src/drag.ts` holds the lights, clocks and drivers, `web/src/dragview.ts` the windows, `web/src/stripview.ts` the picture; `physics/tests/drag.test.ts` checks them.

## The whole map

On every map with a small map in the corner, a click or tap on it opens the whole map, large. **Shift + M** does the same.

- The mouse wheel, two fingers or **+** and **−** zoom, dragging or the arrow keys move it, **Whole map** goes back to everything. **Esc**, **M**, **Close** or a click beside it closes it.
- It shows your car as a red arrow, traffic, police, gas stations, the way of a job or race, street names in the city, and in the canyon the start of each trail in its color and every obstacle on the long road. Names that find no room appear when you zoom in.
- Alone, the game waits while the map is open. With two players it goes on.
- While you build on a map, a click on the small map jumps there, as before. There **Shift + M** opens the large one, and a click on it jumps to that place.

### Places beside the road

The city has its own, see [Sights and workplaces](#sights-and-workplaces). Outside it there are places to go to, each on a level yard with two ways in. They have a name board at the road, a sign on both maps and their name on the large one.

| | Nature park | Off-road canyon | Whole region, as well as all of these |
|---|---|---|---|
| Gas stations | West Gate Fuel, East Gate Fuel, Lake Road Fuel | Base Camp Fuel, Long Haul Fuel | Canyon Pass Fuel |
| Food and beds | Lakeview Diner, Pine Motel | | Pass Inn, Desert Motel |
| Work | Park Freight Depot, South Ridge Sawmill, Hill Farm | Red Rock Garage, Long Haul Quarry | |
| Sights | Ranger Station | Dry Creek Ghost Town, Old Silver Mine | |

- Everything on them is solid. Pumps, price signs, lamps, benches, bins and fences break off when they are hit; buildings, containers and stacks of logs do not move.
- The heaps of rubble in the quarry and at the mine can be driven up.
- They are for driving to and crashing into. Nobody works there, there are no jobs, and the traffic drives past.

### Waypoints

A click or tap on the large map sets a waypoint, and the way there is shown.

- **On both maps** as a violet line that follows the roads, with a pin at the end. A dashed line leads from the last road to a place beside it.
- **On the road** as violet arrows in your lane for the next 270 m, and as a column of light where it ends.
- **In a box** at the top left: the next turn, the name of the road you turn into, and how far it is.
- Whoever takes another road gets a new way. One-way ramps, the highway's two sides and all trails count; paved roads are preferred, and the Long Haul only comes up when there is no other way.
- A click close to a gas station, one of the [places](#places-beside-the-road), the base camp or the start of a trail picks exactly that.
- To remove it: click on it, press **Remove waypoint** above the map, or **Remove** in the box. It goes away by itself when you arrive or change the map.
- It works in the nature park, the city, the canyon and the whole region, for each of two players on their own. During a race and on the race track there is none. While you do a job, the box shows the job; the waypoint stays on the maps and on the road.

`web/src/waypoint.ts` finds the way, `web/src/signpost.ts` holds the box and the line on the maps, `web/src/wayview.ts` draws the arrows; `physics/tests/waypoint.test.ts` tries 150 random trips on each of the four maps and follows some of them.

## The career

**Start a career** is on the first page of the menu. It is played on the whole region, with the same cars, damage, traffic, police, jobs, races and trails as everywhere else. Free drive and all other maps stay as they are: what you have chosen there is put aside while the career goes on and comes back afterwards.

You begin with $2,500, a rusty hatchback with 187,400 km on it and no reputation. The box at the top shows your balance, your level and the time; a click on it, or **N**, opens the career window. **Jobs and contracts** has its own button below that box and in the menu; **J** opens it too.

| Page | What it is for |
|---|---|
| Overview | What you are working on, reputation, the car you drive |
| Jobs and contracts | About 48 offers a day on the whole map, sorted by kind and by area; the ones you cannot take yet say why |
| My cars | Repair, tires, service, brake pads, parts, insurance, history, changing cars (only at Speedline Garage) |
| Dealers | Used and new cars, and selling yours (only at Eastside Used Cars and Prestige Motors) |
| Scrapyard | Wrecks, repairs with used parts, taking cars apart (only at the City Recycling Yard) |
| Money | What a day costs, your credit, the account |

- **Contracts.** Taxi rides, deliveries, parcels, car tests, recovery with the tow cable, time trials, off-road trails, car deliveries, races, drag races, supply runs, guest shuttles, ranger patrols, mountain rescue, rally stages, bus shifts, fire calls, police shifts, hot cars and risky parcels with the police behind you. Hard ones need a better reputation (ten levels). During car tests and time trials the police let you be fast. What is far and hard pays more; four stars bring the agreed pay, five a tip, fewer cost something, and so does arriving with a battered car. A borrowed vehicle has to come back in one piece: its damage is taken from your pay, except on a police shift. Where a contract begins far away, a transporter takes you and your car there for a fee.
- **Pay.** *Contracts pay*, above the list of work and under Money, sets how much they bring: from the normal money up to ten times as much, at any time and for each career by itself. Tips, prizes, start money and the bonus of a racing contract grow with it; repairs, fines and prices do not. The contract in hand stays as agreed, and so do the start money and bonus of a racing contract that is already signed.
- **Drag races.** On the strip of the motor park, against one tuned car, whose power you see before you accept. Only the winner is paid. Now and then the loser hands over the keys, more often of a cheap car than of a dear one; if your garage is full, you sell it on the spot.
- **Rivals.** Seven named drivers with a car of their own, from Rico and his hatchback to The Count and his Le Mans car. They take you seriously one after the other, as your reputation grows. Each race is on another course and against a better tuned car; win three times and the car is yours. The overview shows how it stands. `web/src/foes.ts`.
- **Police shift.** At the police headquarters you get a patrol car and stop two to five runaways, with the rules of the police chase: road blocks, spike strips and siren included. It pays by how many you stop. Damage to the patrol car costs nothing; if it comes back undamaged, there is 25% on top.
- **Hot cars.** Somebody has a stolen car and wants it brought to a buyer. The police know, and come at once. Shake them off, then deliver it; scratches cost, and if they get you there is a fine of $1,500.
- **Racing contracts.** You sign for three to five races with a team, the race track and other courses in turn. It pays for every start, and a bonus if you are third or better on average. Leaving the team costs reputation.
- **Trailers.** Prestige Motors sells a cargo trailer, a caravan, a car trailer and, for a truck, a semi-trailer. **L** hitches the trailer up when you have backed up to it, and unhitches it when you stand still; then it stays there until you come back. Trailer hauls, holiday trips, heavy freight and transfers need one of your own.
- **Transfer.** Come with your car trailer. You get into the customer's car, drive it up the ramps, strap it down with **X**, and bring it to its new owner. It is part of the load then: the trailer gets as heavy as the car is.
- **Damage stays.** The bent shape of the car, torn off parts and every fault are stored and put back the next time you get in. Only the garage repairs them. **R** asks what to do when you are stuck: back onto the road, a tow to the garage, a can of fuel, or giving the contract up.
- **Used cars.** Those that were hit have really been crashed: the game does it in the background, and you buy the car as it came out.
- **Scrapyard.** At the City Recycling Yard lie about six wrecks a day, really crashed at 38 to 60 km/h. The list says what the repair there costs and what the car is worth afterwards. Used parts cost 40% of a repair in the garage, but take 6% off what the car is worth each time. A tow truck brings a wreck to your garage; on your own empty car trailer it costs nothing, and you unload it in the garage under My cars. It lies on the trailer with all its dents. If you come with your own tow truck, bringing it home costs nothing either. A car taken apart gives parts that pay up to three quarters of the next repair of the same kind of car, or can be sold.
- **Selling privately.** Put an advertisement in the paper for a car in your garage, from a quick price to a dream price. While you drive, people call and make an offer: more than a dealer pays, but it takes time.
- **Upkeep.** Tires, oil and brake pads wear with distance and with how hard you drive, and worn ones hold, pull and brake less. Gas, fines, insurance ($18 and more a day) and a second place in the garage cost money. A day lasts 20 minutes at the wheel.
- **Tuning.** It is done in your garage: drive to Speedline Garage, stop, and press **X**. From anywhere else the garage button, or **G**, marks the way there. The garage and the engine workshop show a bill: buy what you have chosen, or undo it.
- **The maps** show the garage (house), the dealers ($) and everybody who has work for you.

**Saved careers**, in the menu and at the bottom of the overview, keeps up to five side by side: play one, begin another, start one over or delete it. Everything is stored in the browser, on this computer only. A contract that is not finished when you close the page is simply gone, without a penalty. The career is for one player.

It is made of `web/src/career.ts` (money, cars, wear), `web/src/contracts.ts` (who offers what, and the bill), `web/src/errand.ts` (contracts outside the streets), `web/src/carrier.ts` (loading the car trailer), `web/src/kept.ts` with `physics/src/kept.cpp` (keeping the damage of a car) and `web/src/careerview.ts` (window and flow).

## The whole region

City, nature park, canyon and motor park in one map of about 8 by 8 km, with no loading on the way. In the menu under **Whole region**. The single maps are still there, exactly as they were.

- **East Pass Road**, 1.6 km: Grand Boulevard goes on over the mountains in the east, up to 63 m above the city, and ends at the highway of the nature park.
- **Canyon Pass Road**, 3.7 km: Central Boulevard goes on over the mountains in the south. Behind the top the woods thin out, the ground turns red, and the road ends at the base camp of the canyon.
- **Four Corners Highway**, a ring of 7 km around the point where the four parts meet, never steeper than 3%. City Link, Park Link, Canyon Link and Raceway Link lead from it into each part.
- **The motor park** between nature park and canyon: the race track, and a drag strip of 402 m that is dead level, with walls, stands and start lights. Raceway Road leads past both.
- Everything of the single maps works in it: traffic, police, trains, gas stations, jobs, the fire truck, trails with their clock, mud, sand and ruts, building, and the whole map. The traffic uses both pass roads both ways, and a police chase goes on over them.
- In the canyon the traffic drives on the dirt roads: Canyon Loop, East Road and the lower end of Crest Road. It is quieter there than in the city. Trucks, buses and everything else that is big stay out of it, and the trails, the hills and the long road with its obstacles are for you alone. The single canyon map has no traffic, as before.
- What it does not do: jobs stay in the city, races outside the career start on the single maps, and two players use those too.
- Building it takes about 13 s the first time, against 4 s for the city alone, and it needs about 200 MB more memory.

`web/src/region.ts` puts the four side by side: every map keeps its own ground and its own numbers, and near a border both follow the same hills. `web/src/crossways.ts` joins their roads for the traffic. `physics/tests/region.test.ts` checks that there is no step at the borders, drives across both passes, counts the traffic there and on the highway, checks how steep the new roads are, and lets a car burn on a pass.

## The nature park

A second map of 4 by 4 km with about 32 km of roads: a 10 km highway loop, winding asphalt roads over a 211 m high pass, dirt roads and narrow forest tracks, with some 139,000 trees, rocks, a lake and a lodge. Trees and rocks are solid. Dirt and grass grip less than asphalt. Deep water stops the engine. Repairing puts the car on the nearest road.

**Signs and guardrails.** Warning signs stand before sharp bends, double bends and crests, for each direction. Where the ground falls away behind a bend there are red and white arrow boards, and on 19 of the steepest stretches a steel guardrail, 1.7 km in all. Signs shear off their posts when you hit them and hardly slow you. The guardrail bends and leads the car along: in the tests, at 70 km/h and 20 degrees, it gave way by 0.1 to 0.9 m and let no sedan through. Much faster, steeper or heavier hits were not measured everywhere. They are placed by `web/src/roadside.ts` from the shape of the roads and drawn by `web/src/roadsideview.ts`; repairing the car puts them back up.

In the city there is only as much traffic as fits around you: it is spread 600 m to 940 m around the car, the more the faster you drive. A car appears or vanishes only where you cannot notice it: at speed at least 700 m ahead or 340 m to the side or behind, and if there is no such place at the moment, it waits.

**Which vehicles drive.** Under the Traffic slider, in the menu and beside the picture, open **Which vehicles drive** and tick them: any of the fifteen, from the sedan to the Le Mans hybrid. The usual ones are sedan, hatchback, SUV, sports car, truck and city bus. The choice holds for the nature park, the city and its street races, and is remembered. In a game for two in the city the host's choice counts for both. After a change the streets fill anew around your car, which is repaired by that. Police always drive sedans, and the cars parked in the city stay as they are.

**City buses** in the traffic keep to the big streets with bus stops, and in the nature park to the two paved country roads. Before a stop a bus indicates to the right, slows down gently because people stand inside, pulls in at the curb and stops with its front door where people wait. It stands for 6 to 15 seconds, longer the more people get on and off, waits for somebody who is nearly there, then indicates to the left and pulls out once nobody drives past. Others go around it while it stands, when there is room. The people come along the sidewalk, wait, get on at the front, get off in the middle and walk away; whoever misses the bus waits for the next one. There are about 80 stops in the city and 22 in the park. The doors open when the bus stands and shut before it pulls out, and people walk in and out through them. They step aside for your car and cannot be hit. **Whoever gets on sits down** in the bus and can be seen through its windows, and is gone from the seat at the moment somebody steps out through the middle door; people take a free pair of seats first, then one beside somebody, and once all 22 seats are taken five more can stand in the aisle. It is the same in your own bus while you drive the bus line. The code is `web/src/aboard.ts` (who sits where), `web/src/seatview.ts` (their picture), `web/src/busstops.ts` (where the stops are, and who stands where at any time), `serve` in `web/src/traffic.ts` (the driver) and `web/src/stopview.ts` (the picture).

Traffic is a mix: of the usual vehicles, out of 100 about 34 are sedans, 22 hatchbacks, 21 SUVs, 7 sports cars, 10 trucks and 6 buses. Trucks do at most 88 km/h, speed up and take bends gently, stay on the highway and the main roads, and pass only what stands still. Traffic follows the roads: it keeps to its lane, slows for bends, gives way at junctions, turns off onto other roads, overtakes whoever is clearly slower, you included, when the other lane is free, and drives around whatever stands in the way. Drivers are not perfect: they need 0.6 to 3 s to react when you cut in, brake with 4.5 to 7 m/s², and after a hit they do nothing for a moment, then drive on or pull up. Pushed at the tail (a PIT maneuver) they spin around. In rain, snow and frost they drive more slowly. The Traffic slider, in the menu and in the panel, sets how many cars there are, from none to 150; blue dots on the map show them. Cars far away only glide along their lane (`web/src/traffic.ts`). One that might touch something turns into a full car of beams in time, up to 8 at once, and is driven through its pedals like yours, so it can be dented, wrecked or pushed off the road. Wrecks stay until you are far away.

Police cars patrol among the traffic. The round sign under the map shows the speed limit (130, 80, 60 or 40 km/h). If one sees you more than 12 km/h over it, or you hit one, it chases you with lights and siren. It follows, pushes your tail around (a PIT), or overtakes and brakes in front of you. The longer it takes, the more cars come, up to four, some from ahead, and later two more block the road. In the city they keep clear of the rows of parked cars: they follow in your track where there is no room beside you, and put a road block only where both cars fit. They box you in when you stop: 3.5 seconds beside them and you are caught, then let go. Stay out of their sight for 15 to 24 seconds and you get away. Other drivers pull over for the siren. The "Police" switch under the traffic slider turns it all off.

The land is computed when the park first opens (`web/src/land.ts`), so physics and picture use exactly the same ground. `maps/park.json` holds the course of the roads. To change them, edit and run `node tools/make-park.ts`. Adding `#at=x,y,degrees` to the address starts the park at that spot, for trying out places.

## The off-road canyon

A map for driving where there is no road: a red desert canyon with a base camp in the middle twenty trails around it and a dirt road of 4.4 km full of obstacles. No traffic and no police.

| Kind | Trails |
|---|---|
| Hill climbs | Five hills, each 42 m high, at 17, 23, 28, 32 and 36 degrees, and The Wall, 94 m that get steeper from 14 to 56 degrees: how high can you get? |
| Rock crawling | Pebble creek, boulder alley, stairs, slick rock and Hammer canyon, a gorge with boulders and four waterfalls up to 75 cm |
| Lanes | Logs, twister, whoops, side slope, ditches, mud and a bog, all about 135 m long and harder towards the end |
| Sand and water | A round through the dunes and a ford through the creek |
| Long road | [The Long Haul](#the-long-haul), 4.4 km along the north cliffs with 27 obstacles |

Every trail has a colored sign, line and dot on the map: green is easy, blue medium, orange hard, red very hard and black for experts. A click in the list in the panel (in the new look: Tab, World) takes you to its start. The clock starts at the first line and stops at the last one. The best time is kept for each vehicle, on a climb you have not finished the greatest height. Repair puts you back to the start of the trail.

What it takes, measured with a simple driver who only follows the way:

| | Gets up |
|---|---|
| Hatchback, standard | Hill 2, and more than half of Hill 3 |
| Sedan, standard | Hill 3 |
| SUV, standard | Hill 4, the easier rock trails, the mud, the bog, the dunes and the ford |
| SUV with the "Rock crawler" set | Hammer canyon, the logs and the ditches |
| Rally car with the "Desert" set and a run-up | Hill 5 |

The sets are a click in the garage. Rock crawler: portal axles, a locked differential, tall all-terrain tires, a 4:1 low range and rear wheels that steer. Desert: long-travel suspension, quick gear changes, all-terrain tires. Nobody has reached the top of The Wall or the end of the side slope yet.

The rocks are part of the ground, in squares of 20 cm. They do not roll away.

### The Long Haul

A dirt road of 4.4 km. It leaves Rim Trail in the east, runs around the lookout and below the north cliffs, and comes back to Rim Trail in the west. In the list under the trails it is **Long road: The long haul**. A sign stands about 20 m before each obstacle and says what comes, others count the kilometers.

| Obstacle | How many | What it is |
|---|---|---|
| Mud | 9 | A shallow hole, rows of three holes, old ruts, two bogs with one better side, and stretches of 60 and 70 m |
| Sand | 6 | Pits, waves, and a dune that lies across the road |
| Fallen logs | 5 | Thin ones and thick ones to climb over, and half ones to drive around |
| Rocks | 4 | Up to 14 cm, and up to 24 cm high |
| Boulders | 3 | Two slaloms and a narrow gate |

The clock runs from one end to the other. **Repair** puts the car back onto the road before the obstacle and costs 10 seconds, so nobody has to start again from the beginning.

Which cars get through, measured one obstacle at a time with a run-up of 20 to 25 km/h, over rocks and logs 11 km/h:

| | Gets through |
|---|---|
| SUV, pickup, rally car | All 27, without damage |
| Sedan with all-terrain tires and a [lift kit or portal axles](#taller-suspension) | All 27 |
| Sedan with all-terrain tires | 23. Two stretches of old ruts, the thick logs and one row of sand waves are too much |
| Sedan, standard | 16. It gets stuck in most of the mud, in the sand waves and on the thick logs |
| Truck | 9. It is too heavy for mud and sand and too low for the logs. With portal axles and all-terrain tires 13, now also over the logs and boulders |

The logs and boulders are fixed, like the rocks. `web/src/longroad.ts` lays out the road, and `physics/tests/longroad.test.ts` drives parts of it.

### Mud, sand and ruts

In the mud, the bog and the dunes the ground gives way under the wheels, and what they press down stays.

- **How deep** depends on the weight on the wheel, the width of the tire and the speed: a standing SUV sinks about 16 cm into the mud, 14 cm on wide tires, 18 cm on narrow ones, and 8 cm into the sand.
- **Pressing down new ground costs power.** Rolling through a rut that is already there is easier, for the second car as well.
- **Who spins the wheels digs in.** Mud clogs the tread, the wheel digs deeper, and in the end the car rests on its belly. Coarse off-road tires clog less. Getting out: back and forth gently, or with the winch.
- **The ruts stay**, also after a repair, until another map is chosen or **Smooth out all ruts** is pressed below the trails. The replay shows them as they came to be, and a second player sees the same ones.

With a run-up of 14 to 25 km/h, SUV, pickup and rally car get through the bog. Sedan, hatchback and truck get stuck in it. The round through the dunes needs a run-up: SUV and rally car manage it at 30 km/h, the dune buggy at 50, the pickup not at all.

**What mud and sand do to the tires:**

- **Grip.** Wheels that are sunk in hold less when they pull, brake and steer, and still less when they spin. How much depends on the tread: slicks and road tires suffer most, all-terrain tires least. Full gas from a standstill for three seconds in the sand: the sedan stays at 0 km/h on its own tires and reaches 22 on all-terrain tires (road: 47 to 49).
- **Mud sticks.** It fills the tread, and afterwards the car is slippery on firm ground too: a sedan with full tires needs about 1.8 times the distance to stop. After some 80 m most of it has flown off, sooner at speed, and water washes it off. Sand sticks only a little.
- **It can be seen**: brown tires, clods that fly off, and dirty tracks on the road. The card of the trail says how full the tires are.
- **Traction control** lets the wheels spin more in mud and sand than on the road. Otherwise it would throttle the engine until the car stands still.

Only the tires get dirty, not the body.

How it works: the pressure under a tire grows evenly with depth (a simple form of Bekker's formula from the study of vehicles on soft ground). From this come the depth and the force that holds the wheel back. The ruts are kept every 10 cm. What is simplified: the ground is only pressed down and heaped up beside the wheel, it does not flow back, and mud does not dry. Only wheels and tracks leave a mark, not a body that slides along. The numbers are chosen to feel right, not measured on real soil. All other maps are as firm as before.

`web/src/offroad.ts` lays out the canyon and its trails, `web/src/offroadview.ts` draws the fine ground and the signs, `web/src/trails.ts` is the clock, and `physics/tests/offroad.test.ts` drives nine of them. The long road is in `web/src/longroad.ts`. The soft ground is in `physics/src/soft.cpp`, its picture in `web/src/ruts.ts`, and its tests in `physics/tests/ruts.test.ts`.

## The city

A map of its own: downtown with towers and shops, blocks of flats, a park, an industrial area, a shopping mall, 17 gas stations (see [Fuel](#fuel)), and suburbs with 1,984 houses, all within a highway ring of about 7 km and with a second highway across the middle. In the menu under **City**, or press **N** in the nature park.

| | |
| --- | --- |
| Streets | 59 named streets, 57 km in all: boulevards with a planted middle, avenues, side streets, curved streets in the suburbs with speed bumps. Curbs are 15 cm high and are felt when you drive over them; they are lowered at crosswalks and driveways |
| Junctions | 61 with traffic lights, the others with stop signs or right of way. Crosswalks, stop lines, arrows, manholes, drains, street names |
| Highways | A ring with ramps, on pillars where streets pass below. You can drive on it and under it. The **Downtown Expressway**, 2.8 km, leads from the west of the ring over a lake, past the industrial area, over the railway and between the towers to the east of the ring, with two exits on the way and ramps in all directions at both ends |
| Bridge | A cable-stayed bridge carries the expressway over the lake: two towers of 46 m above the road, 350 m long. The parapet holds a car; the water below is real water |
| Sights and works | 23 places with a name, see [Sights and workplaces](#sights-and-workplaces) |
| Railway | Two tracks, a station and two tunnels. A passenger train stops at the station, a freight train passes through. Five level crossings with lights, bell and booms |
| Parking | Lots and roadside bays with about 6,800 parked cars. Whichever you drive into becomes a real car and deforms like yours |
| Parking garages | Seven that you can drive into and up to the roof, see [Parking garages](#parking-garages) |
| Beside the street | About 8,500 things that give way when hit: lamp posts, traffic lights, signs, parking meters, hydrants, benches, mailboxes, bins, bus shelters, fences. Power lines hang between their poles and vanish with them |

The traffic stops for red lights, stop signs, closed crossings and each other, leaves junctions clear and turns off as on a real street. It stays within about 700 m of you, so the slider for traffic says how many cars are around you, not in the whole city. In the tests, with 100 cars over two minutes, none drove through a red light, got under a train or touched another. With 150 cars on small streets now and then two do. The police patrol as in the park, with the city's own limits: 50 km/h, 30 in the suburbs, 60 on ramps, 130 on the ring.

**What it does not do.** Trains are unstoppable boxes: they brake for what stands on the track, but nothing derails or dents them. Buildings do not break. There are no people on foot apart from those of the [jobs](#jobs), and it is always day.

`web/src/cityplan.ts` lays out the streets, `web/src/citylots.ts` what stands between them, `web/src/city.ts` turns both into the ground for the physics (`physics/src/city.cpp`). `web/src/cityview.ts` draws it, with walls, roofs and ground painted by the graphics card instead of from pictures. `web/src/cityways.ts` holds the rules of the road, `web/src/rail.ts` the trains. `physics/tests/city.test.ts` checks them.

### Sights and workplaces

Each has a sign on both maps, its name on the large one, name boards on its buildings and a yard one can drive onto. Click its sign on the large map for the way there.

| | |
|---|---|
| Sights | Skyline Tower (172 m), City Hall, City Museum, Grand Theatre, City Arena (drive in through the gates in the north and south), Lakeside Fun Fair with a big wheel that turns, City High School |
| Services | Central Hospital, Police Headquarters, Fire Station, Grand Hotel, Old Market Hall |
| Cars | Prestige Motors and Eastside Used Cars, Speedline Garage with a tire center and a car wash |
| Industry | Foundry Power Station, Atlas Motors Factory, Eastport Container Terminal, Parcel Express Center, Golden Hop Brewery, City Recycling Yard, Northgate Building Site, City Bus Depot |

- They are solid like all buildings and do not break. Lamps, benches, fences and gas pumps on their ground do.
- They took the place of ordinary blocks; the other blocks, streets and houses are where they were.
- `web/src/citysights.ts` says what stands where, `web/src/citysightview.ts` draws the shapes that are no boxes. `physics/tests/sights.test.ts` checks that every place can be reached from the street, that the expressway is free and that traffic uses it.

### Parking garages

Seven garages, marked with a blue **P** on the small map: five in the inner city with 48 to 96 spaces, and two large ones at the stores in the east with about 500 spaces each, on five floors and the roof.

| | |
| --- | --- |
| Way in | Through the gate with the sign PARKING, then follow the arrows. It is one-way: a ramp along one side leads up, the one along the other side leads down to the exit |
| Height | 2.3 m at the gate, as in real ones. Cars, the SUV and the pickup fit; the truck, the bus and the fire truck hit the beam above the gate |
| Inside | Walls, columns, railings and ceilings are solid. Parked cars stand on every floor and become real ones when touched. The camera comes closer and lower, so that it stays below the ceiling |

What they do not have: barriers and tickets, people, and traffic. The computer's cars and the police stay outside. Things placed in build mode at a garage end up on its roof.

`web/src/carpark.ts` plans a garage and says what is solid, `web/src/carparkview.ts` draws it, `physics/tests/carpark.test.ts` measures its floors and drives four cars up and down.

### Jobs

Five jobs in the city, for one player: under **Jobs in the city** in the menu, or under **Jobs** beside the picture. If your vehicle does not fit, the usual one for the job is taken. A box at the top left says what to do next, with the next turn, the street and how far it is; the way is a blue line on the small map and the goal a yellow dot and a column of light. Stop on the yellow marks and wait until the green bar is full.

| Job | With | What to do | What counts |
| --- | --- | --- | --- |
| Taxi | Any car | Fetch somebody at the curb and bring them 500 to 1,500 m to an address | Time, crashes, and a smooth ride: from about 0.75 g on the passenger complains |
| Deliveries | Truck or car, with a trailer if you like | Load pallets, and bring them 600 to 1,900 m to a customer | Time, and how much of the goods is whole |
| Tow service | Any car, truck or bus | Drive past a car that broke down, stop in front of it, press Enter twice for the [tow cable](#tow-cable-and-winch), and tow it to a garage | Time, and new dents on that car. If the cable comes off, go back and hook it on again |
| City bus | City bus | Drive from shelter to shelter; people get on and off | Time, and a smooth ride: they stand, so from 0.55 g on |
| Fire brigade | Fire truck | Get to a burning car and put it out with the water cannon (Shift or L) | How much of the car is left |

Each order gives one to five stars. A repair (R) does not end the job, but costs one of them. How many orders you have done and the average are kept in the browser. There is no money. The traffic, the lights and the police go on as always; nobody has to obey them, but the police may see it differently.

**What is on board has weight.** A pallet for the truck weighs 200 kg (flowers) to 1,100 kg (tiles), a small one for cars 35 to 200 kg, a passenger 50 to 95 kg. The box says how much it is. The trailer is empty when a delivery starts, rides higher and pulls away easily; pallet by pallet it sinks on its springs, up to 8.8 t on the semi-trailer, and then the truck gathers speed more slowly, leans more in bends and uses more fuel. In a car one passenger makes little difference, a full bus is slower and leans more. When the goods are unloaded or the job is over, everything is as it was. Without a job nothing changes: a trailer then has its usual load.

What it does not do: goods do not slide or fall over, people are pictures that step aside and cannot be hit, and only people who wait or have just got out are there, no other pedestrians.

`web/src/route.ts` finds places and the way to them over the network of streets, `web/src/jobs.ts` has the jobs, `web/src/jobview.ts` the marks, people and goods, `web/src/jobpanel.ts` the box and the line on the map. `web/src/payload.ts` spreads weight over the points of a vehicle so that its middle lies where the goods or the people are, `weigh` in `physics/src/world.cpp` makes these points heavier, and everything else follows from the physics; `physics/tests/payload.test.ts` checks it on the wheels. The cars that broke down or burn are ordinary cars of the traffic without a driver (`strand` in `web/src/traffic.ts`). In `physics/tests/jobs.test.ts` somebody who only follows the box does each job from the call to the stars. `&seed=1` behind `#at=` in the address always gives the same orders.

## The crash test center

Another map: an empty space for replaying real crashes. Up to 8 cars and 20 obstacles (walls, barriers, poles, ramps, standing dummies, highway guardrails and concrete barriers, and breakable brick walls, fences, street lights, barrels and crates) can be placed anywhere within 150 m of the middle.

| Step | How |
| --- | --- |
| Place things | Add them in the panel and drag them on the plan. The round handle, or Q and E, turns them. Exact numbers can be typed |
| Set each car | Speed up to 200 km/h, direction, how far the body is turned against its way (90 slides sideways, 180 goes backwards), and whether it brakes or rolls on after its first hit |
| Check the plan | Lines show where every car goes, dashed outlines where it will be at the first hit. The panel says when that is and between what |
| Start | The panel then lists for every car the speed at its first hit, the change of speed, the force and the dent. Click a car for its damage |
| Keep it | The plan is remembered. Setups can also be saved under a name, in this browser only. Sixteen examples are included |

Until something hits a car, it keeps exactly the speed and direction it was given: no driver, tire grip or air drag. The change of speed is the most that hits, without the car's own brakes, have changed its velocity within 0.15 s, which is close to what crash investigators call delta-v. Breakable obstacles are solid pieces held together by bonds that tear one by one (`physics/src/pieces.cpp`; what each is made of is in `web/src/breakable.ts`). Their strength can be set from 25% to 400%, a barrel's weight from 10 to 300 kg. Pieces hit cars, the ground and each other, and cost nothing while they lie still.

### Building on the maps

The same can be done in free drive, the nature park, the city, the off-road canyon and on the race track, and then you drive there yourself. Press **+** while driving, click **Build**, or pick a map under **Build** in the menu.

| Step | How |
| --- | --- |
| Look around | W A S D or dragging the ground moves the map, the mouse wheel zooms, C tilts it. A click on the small map jumps there |
| Place things | As in the crash test center: up to 7 more cars with trailers and 60 other things. New ones land in the middle of the picture. Your own car can be moved too; that is where you go on |
| Cars | **Stay parked**, **join the traffic**, or drive as in a **crash test** |
| Joins the traffic | Keeps to the same rules as all others: right-hand lane, speed limit, red lights, slower in bends and behind others, with indicators. The plan shows its way. After a hit it stops or drives on, as you choose |
| Crash test | Goes the way you point it, at the speed you set, and ignores roads, lights and everybody else. It has this speed from the first moment on, or sets off once you are as close as you say (10 to 200 m). It can also go round in a circle of 20 to 200 m |
| Who gets hit | For every crash test car the plan draws the way up to the first thing on it, with a star there and the words, for example "Blue car hits your car, 2.6 s". It knows everything you placed, your own car as long as it stays there, houses, trees, street furniture and parked cars. |
| Moving traffic | The plan also looks up to 15 s ahead at the traffic and warns in orange, for example "Watch out: a white truck from the traffic gets in its way first, after 3.1 s", with the way that truck takes. Close passes are named too. For cars that wait for you or go in a circle it can only say that traffic may come |
| Drive | **Drive**, Enter or + again. Your car is repaired for it. R later repairs everything and puts every placed thing back |
| Keep it | Every map remembers what you put there, also after closing the page, and has its own saved setups. **Clear all** removes everything |

Walls, barriers and ramps follow the ground, also on slopes and on bridges. Cars, dummies and breakable things cannot stand in houses, trees, street furniture, the lake or each other; the panel says what is in the way. The traffic drives round what stands on the road or waits behind it, nobody is parked where you have put something, and no car of the traffic appears within 16 m of it. During races and with two players the things are not there.

A car in the traffic has the same driver as the others (`Host` in `web/src/traffic.ts`), but is always calculated in full, as you put it there to be hit. For each one the traffic gets one such place less, down to three. It needs a road within 30 m, else it stays parked, and the panel says so. Where there is no traffic, on the race track and in the canyon, the choice is called "Follows the road", and only the speed you set limits it. It turns off at random at junctions. On roads too narrow for two it moves over to the verge. A loaded semi-trailer cannot pull away on the steepest hills of the park (18 %).

Who hits whom is worked out in `web/src/forecast.ts`, geometrically, as in the crash test center. Tried from 20 random places on the streets of the city and the park at 40 to 90 km/h: all 13 that were to hit something solid within 9 s did so, 0.02 to 0.3 s later than foretold. Parked cars have a test of their own.

For the moving traffic, `web/src/foresee.ts` lets the same traffic drive ahead without the physics. That only works because with a crash test car on the map the traffic begins the same way at every start, so tries can also be compared with each other. In the last comparison all 22 foretold hits came, 0 to 0.3 s later than foretold. In the one before, one that was foretold after 7 s did not come, so from 5 s on the plan says "probably". It cannot know what you do: whoever makes way for you or stops behind you is somewhere else then. Trains and the fire brigade are not looked at. Traffic that a placed car is about to hit is solid everywhere, not only near you.

### Highway barriers

| Barrier | How it works | Measured: sedan, 110 km/h, 20° |
| --- | --- | --- |
| Steel guardrail | A W-beam, 31 cm high with its top at 75 cm, on posts every 2 m, both ends anchored. Posts bend over at the ground, bolts let go of the beam, and the beam bends, stays in one piece and leads the car along | Pushed out about 2 m, the car goes on along it at 30 to 55 km/h |
| Concrete barrier | New Jersey profile, 81 cm high, 4 m units of 2.4 t that hang together and are held by their weight only. The slope lifts the wheels and turns the car back | Pushed about 0.4 m, the car goes on at about 80 km/h |

They have their limits, as real ones do: the truck and the tank break through the guardrail, and so does a car at 150 km/h and 45°. The beam only pushes sideways while it is up, because its W hooks into the bodywork; without that rule it slid over the hood. The strengths are typical values, not those of a certified product.

## Crash test dummies

The panel has a switch for them, remembered for each map: on at first in the crash tests and the crash test center, off for driving. For all maps together you choose how many sit in each car (1 to 5; the sports car and the truck have two seats, the tank none), and turn seat belts, airbags and side airbags on or off. Side airbags are off at first; see below. In the crash test center a dummy can also be placed standing on the ground. The Dummy forces window (Y) shows for one dummy the highest value of each instrument beside its limit. While it is open, body parts turn green, orange (above 80% of a limit) or red (above it).

The dummy is modelled on the Hybrid III for a man of average size, 77.7 kg, the one that UN R94 and the US FMVSS 208 use for frontal crashes: 15 stiff pieces with joints, ribs that give way and padding. The tests repeat the checks each real one has to pass (49 CFR 572, subpart E):

| Check | Real dummy | This one |
| --- | --- | --- |
| Head dropped 376 mm | 225 to 275 g | 236 g |
| 23.4 kg into the chest at 6.7 m/s | 5,160 to 5,894 N, 63.5 to 72.6 mm | 5,294 N, 62 mm |
| 5 kg into the knee at 2.1 m/s | 4,715 to 5,782 N | 5,274 N |
| Neck forward on the pendulum | 64 to 78°, 88 to 108 Nm | 77°, 105 Nm |
| Neck back on the pendulum | 81 to 106°, 53 to 80 Nm | 81°, 52 Nm |

**Side airbags** can be added to every vehicle: a curtain along the window for the head, a bag out of the backrest for arm, chest and hips, and one between the front seats that keeps whoever sits on the far side from being flung across the car into the smashed side. They fire in a hit from the side, and the curtains also when the car rolls over. They stay in when only the front or the rear is hit. Highest injury value of the head (HIC over 36 ms, the limit is 1,000) of whoever sits on the side that is hit, driver and passenger aboard:

| Crash | Without | With |
| --- | --- | --- |
| Sedan sideways into a pole, 42 km/h | 560 | 149 |
| SUV, the same | 1,040 | 232 |
| Sports car, the same | 750 | 98 |
| Truck, the same | 1,832 | 121 |
| Sedan hit in the door by a sedan at 50 km/h | 489 | 59 |
| SUV, the same | 182 | 68 |
| Sports car, the same | 194 | 243 |

They cannot do much for the chest where a pole pushes the door in: there it stays about the same. In the low sports car the room between head and door is so small that a hit in the door is no milder with them. The middle of the back seat has none. When they fire and how hard they push are set to plausible values, not to those of a certain product.

The limits and these ranges were written down from memory of the rules, not copied from their text, so check them before relying on them. What it is not: the same frontal dummy is used in side and rear crashes, where real tests use other ones (WorldSID, BioRID), so its numbers mean less there. Seats, belts and all airbags are simple models set to typical values (the airbags are drawn a little smaller than they work, so that they stay behind the glass), dummies in one car pass through each other, and traffic and police cars have none. A dummy adds its weight to the car, so the car drives and crashes slightly differently with one.

`web/src/center.ts` holds the setups and the look ahead, `web/src/planner.ts` the setup screen.

## Crash detail

| Setting | Structure | Use |
| --- | --- | --- |
| Fine | 864 nodes, 4,742 beams (sedan): twice as fine in the front, rear, hood, trunk, doors and bumpers | Sharper dents. Needs about 1.3 times the computing time of the car before this setting existed |
| Basic | 463 nodes, 2,667 beams | Slow devices: about half the load of Fine |
| Auto | Fine if a short trial on this device is fast enough, else Basic. Steps down if the physics falls behind | Default |

## Car structure

Four builds of the player's car to compare; the truck and the tank have only one. The numbers are the sedan's. Switching repeats the current crash. The body, the engine and the driving are the same, and traffic and police keep the basic build.

| Setting | Structure | Difference | Computing time |
| --- | --- | --- | --- |
| Current | as set under Crash detail | | 1 |
| 1: More nodes | 1,308 nodes, 6,900 beams | Hood, trunk, doors and bumpers three times instead of twice as fine as the basic car; extra points in the fenders, corners, nose and tail | about 1.6 |
| 2: Crumple zones | 864 nodes, 4,742 beams, as Fine | Weak and stiff sections take turns along the front and rear; the lids have a fold line, the doors a bar | about 1 |
| 3: Both together | 1,308 nodes, 6,900 beams | The finer metal of 1 with the weak and stiff sections of 2 | 1.4 to 1.9 |

`web/src/garage/car.ts` makes all of them (`nodes`, `zones`, `both`); `web/src/structures.ts` lists them. The new builds pass the same tests as the current one, including the 56 km/h wall crash against measurements: 64, 66 and 65 cm of crush, 65 cm measured. One limit differs: with crumple zones one door latch less springs in the side and front crashes.

## Metal wrinkles

Bent metal gets creases finer than the points of the body can show (`WRINKLES` in `web/src/scene.ts`). Every skin point knows how far the structure under it has been bent for good; the more, the deeper the creases, the darker their valleys and the more paint cracks along their crests. This changes only the shading: the physics and the outline stay the same.

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run build` writes the whole app to one file, `dist/index.html`.

## Repaint the car

Paint details, lamps, seat cloth, tires and wheels are modelled and baked in [Blender](https://www.blender.org) by `tools/textures.py`. The results are in the repository, so this is only needed after changing the car's body or the script. It needs Python 3.13 and takes several minutes. After changing only the shape of a vehicle, add `--wheels`: that redoes just the soft shadows, in seconds. Without them its parts get the wrong shade.

```bash
pip install bpy==5.3.1 pillow
```

```bash
npm run build:car && python tools/textures.py truck
```

Bus and fire truck share one small sheet for lettering, stripes and equipment, drawn without Blender by `python tools/service-textures.py`.

The van, the muscle car and the tow truck get their pictures from those of the SUV, the sports car and the pickup, also without Blender: `python tools/moved-textures.py`.

Leave out the name for the sedan; the others are `sports`, `hatch` and `suv`.

## Parts for the engine

Besides its stages and the supercharger, the engine a car comes with takes an air intake, an exhaust system, a camshaft, a higher rev limit and a lighter flywheel, each by itself (`BOLTS` in `web/src/upgrades.ts`). The idle speed can be set up to 1,500 rpm higher, but not above 45% of the redline. The rev counter, the sound, the drag strip and the prices in the career follow. An engine from the workshop has all of this inside already; only its idle speed can be raised here.

## Several cores

The physics runs in a worker of its own, and shares each step's work on the cars with up to six helpers (`physics/src/cores.cpp`, `web/src/cores.ts`): the forces and movement of every car, and its search for contacts. A car and its trailer stay together; the search for contacts between cars and what they come to is shared out as well, and only applied on one core. Tanks and cars in mud take turns with each other, beside all the rest. The result is the same to the last digit however many help, which `cores.test.ts` checks. Now and then it tries one helper more or less, and keeps what is faster, as a core that is busy with something else would hold up the others. When it suddenly gets busy, all of them come at once.

Browsers allow this only on a page that is closed off from others by two headers. GitHub Pages cannot send them, so `web/public/isolate.js`, a service worker, adds them; the page reloads once on the first visit. Where that is not possible, for example when `index.html` is used by itself, everything runs on one core.

`npm run build:physics` makes three programs: `cores` (several cores), `fast` (one core) and `plain` (one core, for browsers without SIMD).

F2 (or the button under Settings, Speed check) shows on the screen how many cores the physics uses, how hard it works and how many pictures a second there are.

Measured with two cores, as a share of real time: four fine cars around the player 62% on one and 40% on two, eight 148% and 113%. The player alone gains nothing. A tank that drives through eight fine cars takes a quarter less time on two cores than when contacts were worked out on one; about 16% of that work still is.

Under Settings, *Crashed cars at the same time* sets how many of the other cars are real ones at once, which crash and bend: 4 to 20, normally 8, and half as many again with two players. About half as many more, at least six, may lie there once they rest. All others glide along their way and become real as they come close; if none is free, one can be driven through. The number falls by itself when the computer cannot keep up, down to 2; without the tick *Fewer when the computer can't keep up* it stays, and time runs slower instead. It counts from the next crash on, in the traffic of the nature park, the city and the whole region. Crash tests, the derby and the opponents in a race have their own numbers.

Cars that stand still rest and cost nothing, also in a heap of wrecks: one that rests is like a wall for the others, and whatever moves close to it wakes it. After a tank has driven through eight cars the physics takes 270% of real time on one core, and 58% once they have come to rest, burnt out or not. A tire that bursts in a fire wakes its car for a moment. The same goes for loose pieces and guardrails; what only trembles, wedged in or dangling, is put to rest after three seconds. Parked cars that have been hit count towards the limit of real cars for as long as they are awake.

## Test it

- `npm test`: runs everything for each vehicle and for every build of the sedan. That takes a long time; `CAR=truck node --test physics/tests/*.test.ts` runs one, `CAR=sedan-basic` one build. Some limits differ by vehicle, and the tests say where. It checks that nothing passes through a pole, that cars come apart again after a crash, and that the roof and cabin give way when they should; crash checks (energy balance, repeatability, time-step accuracy) and driving checks (parking, acceleration, braking, steering, ramp, damaged steering), and that the body follows every crash without holes or spikes. Parts checks: each kind comes off in a crash and stays on in hard driving. Park checks: road slopes, standing on hills, driving each sort of road, hitting trees and rocks at up to 160 km/h, the lake and the edges
- After changing the body, repaint it (below); a test checks that body and textures still fit
- `npm run build && npm run test:browser`: runs every crash in a real browser; needs Playwright. It also checks the menu, the damage pictures and that crashes can be heard. Add names after `--` to run a part, such as `npm run test:browser -- wall drive`. These tests use the classic look; `look` checks the new one on six window sizes (nothing overlaps, everything can be read) and that the classic one is back exactly as it was after switching. Screenshots go to `build/shots`

## Layout

| Path | Contents |
| --- | --- |
| `physics/src` | C++ physics. Changing it requires [Emscripten](https://emscripten.org) and `npm run build:physics` |
| `web/src/skin.cpp` | The fast loops that place the visible body on the structure. Also built by `npm run build:physics` |
| `physics/tests` | Physics tests, run against the same WebAssembly build the page uses |
| `maps` | Course of the nature park's roads |
| `web/src/townstream.ts` | Traffic, trains and lights of the city for the second player |
| `web/src/police.ts`, `web/src/patrol.ts` | Police: patrols and chases; their markings and lights |
| `web/src/garage/cabin.ts`, `web/src/garage/sheet.ts`, `tools/cabin.py` | The interiors: their shapes, where each picture lies on the sheet, and the script that paints it (Python with numpy and Pillow, no Blender) |
| `web/src/fuel.ts`, `web/src/stations.ts`, `web/src/fuelpanel.ts`, `web/src/fuelview.ts` | Fuel: tanks, gas stations, the gauge, and trail and hose |
| `web/src/venues.ts`, `web/src/venueview.ts` | Gas stations, motels, farms and so on outside the city: where they are, their ground and what is solid, and their picture |
| `web/src/fire.ts`, `web/src/fireview.ts` | Fire: what lights fuel and how a car burns out, and how it looks |
| `web/src/brigade.ts` | The fire truck that comes to burning cars: finding a way, driving there, putting the fire out |
| `web/src/limiter.ts` | The gas pedal that keeps to the posted speed: what taps mean, and the gas and brakes it gives |
| `web/src/traffic.ts`, `web/src/crowd.ts` | The traffic in the park: its drivers, and how many cars are drawn at once |
| `web/src/fleet.ts` | Which vehicles can drive in the traffic: how many of each kind, how big they are and how people drive them |
| `web/src/busstops.ts`, `stopview.ts` | The bus stops and the people at them |
| `web/src/site.ts`, `web/src/placed.ts` | Building on the maps: how things stand on the ground there and what is in their way; and what they do while you drive |
| `web/src/aboard.ts`, `seatview.ts` | The people inside the buses |
| `web/src/doors.ts` | The doors of the bus: how the leaves swing, and when they open and shut |
| `web/src/circuit.ts`, `web/src/circuitview.ts` | The race track, its clock, and how it is drawn |
| `web/src/land.ts`, `web/src/nature.ts` | The nature park: its ground, roads and trees, and how they are drawn |
| `web/src/offroad.ts`, `web/src/longroad.ts`, `web/src/offroadview.ts`, `web/src/trails.ts` | The off-road canyon: its ground, trails and long road, how they look, and the clock |
| `web/src/atlas.ts` | The whole map, large |
| `web/src/region.ts`, `web/src/crossways.ts` | The whole region: four maps side by side, the pass roads and the highway around their middle, and how all roads meet |
| `web/src/cityplan.ts`, `web/src/citylots.ts`, `web/src/city.ts`, `web/src/cityprops.ts`, `web/src/carpark.ts` | The city: streets, what stands between them, the ground for the physics, and the things that can be knocked over |
| `web/src/cityview.ts`, `web/src/citymesh.ts`, `web/src/citypaint.ts`, `web/src/cityshapes.ts`, `web/src/parkedview.ts`, `web/src/trainview.ts` | How the city is drawn |
| `web/src/cityways.ts`, `web/src/rail.ts` | Rules of the road in the city, and its trains and level crossings |
| `web/src/jobs.ts`, `web/src/route.ts`, `web/src/jobview.ts`, `web/src/jobpanel.ts` | The jobs in the city, the way through the streets, and how both are shown |
| `web/src/career.ts`, `web/src/scrapyard.ts`, `web/src/contracts.ts`, `web/src/errand.ts`, `web/src/careerview.ts`, `web/src/career.css` | The career: money and cars, contracts, driving them, and its window |
| `web/src/kept.ts`, `physics/src/kept.cpp` | Keeps the damage of a car and puts it back |
| `web/src/payload.ts` | What goods and passengers weigh, and which points of a vehicle carry it |
| `web/src/others.ts` | The engines of other cars: which are heard, how loud, from where and at what pitch |
| `web/src/face.ts`, `web/src/face.css`, `web/src/pictures` | The new look: what it moves where, its colours and sizes, and the pictures in its menu |
| `web/src/signals.ts`, `signalview.ts` | Indicators and brake lights: beat, stalk, the traffic's lamps, and their light |
| `web/src/garage` | Shapes, bodies and structures of all vehicles. The page makes them itself |
| `cars` | The same as files, for the tests, for Blender and for reading, generated by `npm run build:car`; and `vehicles.json`, the numbers for driving |
| `web/src` | Page, 3D view, the skin that follows the structure (`skin.ts`), the damage picture (`damage.ts`), the sound (`sound.ts`), and the background worker that runs the physics |
| `tools` | Writes the vehicle files, makes the park's roads, and the Blender script for textures and wheels |
| `spike` | The first headless solver, kept for reference |

## Known limits

- The front is matched to one real test: a Toyota Camry into a full-width wall at 56 km/h (NHTSA test 8545, from the validation report of George Mason University's CCSA), with its forces scaled to this lighter car. Crush (64 to 65 cm against 65), stopping time and peak deceleration agree. The engine's jolt is only 53 to 73 g against about 175, the force when the engine meets the wall is 7 to 16% too low, and the car bounces back at 12 to 16% of its speed against 11%. In slow crashes, around 25 km/h, it bounces back at 29 to 39%. `physics/tests/lab.test.ts` checks this.
- Other speeds, offset, side, rear and roof crashes are not matched to measurements; their strengths are set by eye. The same goes for how much more the metal resists fast hits.
- The engine and gearbox are one rigid block on three mounts. Its front and back push the metal around it, so it cannot pass through the firewall. It does not burn or break apart.
- Only the sedan's front is matched to that test. The other vehicles use the same metal, scaled to their weight and shape; how they crumple is plausible, not measured.
- The truck is simplified: all wheels hang on separate arms, where a real one has rigid axles and leaf or air springs, its double rear tires are one wide wheel, and the cab does not tilt. When one truck hits another in the side, the thin wind panels can sink into each other by up to about 30 cm for a moment.
- The SUV and above all the truck tip over more easily than the cars, as they should.
- The fine and the basic car crush about equally far, but not identically: parts can come off in one and stay on in the other.
- Panels lose their wobble through an added settling force, set by eye, because the beam dampers alone let them shake for seconds.
- Folded panels in one car can pass through each other.
- Both sides of the car share one texture, and dirt does not build up as you drive. Paint scratched down to metal appears where the structure is strained, not exactly where something touched.
- Fine crumples in the paint are a visual effect added where the structure is strained; the larger dents come from the physics.
- Two cars, and loose parts, press against each other's outer surfaces. In a side crash at 50 km/h the paint overlaps by up to about 10 cm for a moment. In a head-on, crumpled sheets reach deeper into each other. Attached wheels pass through loose parts.
- The pole, walls, trees and rocks never bend, break or fall.
- In the park, grass, ferns and branches are only drawn; the car drives through them. There are no bridges. Bumps on dirt roads are gentle, and wheels leave no tracks.
- Braking power above 100% is more than tires can really hold: the extra force slows the whole car evenly, so it doesn't make the nose dive further. Only the player's foot brake changes, not the handbrake.
- Police cars are the same sedan with 2.5 times the engine power and up to 20% more grip. They are not faster in bends than a good driver. Support cars appear on a road out of view, or as a dot at least 480 m ahead, and cars that are out of sight take bends faster than they really could, to catch up. On a slow device at most two chase you and there are no road blocks. While a police car pushes your tail, your rear tires have less grip than they really would, or modern tires would mostly shrug a PIT off. Below about 50 km/h a PIT may still fail. A chase has been tested with simulated drivers only.
- Traffic comes in ten colors, with the basic structure; trucks have no trailer. The cars drive with realistic handling, without stability control. A car that ends up facing the wrong way or far off the road stays there. Now and then one runs into something by itself. At most 8 can be real at once: of the usual vehicles 7 sedans, 4 hatchbacks, 4 SUVs, 2 sports cars, 3 trucks and 3 buses stand ready, and 2 or 3 of each kind if you choose more. If more pile up near you, further ones wait or pass through.
- On the narrow park roads, a driver who overtakes something that stands sometimes meets somebody coming the other way and overlaps with them: in 8 test runs of two minutes with 100 cars this happened to 8 pairs, by 0.1 to 0.8 m and once by 2 m. Cars that drive by themselves only collide for real once they are near you.
- There is only one fire truck at a time, and nobody gets out of it: the water comes from the cannon on its roof. It neither reverses nor turns round in the street, and it may take a detour for that. If a pile-up or a jam blocks the road before the water reaches the fire, for instance on an on-ramp, it gives up after 45 seconds and another one is called; a jam that no player can see dissolves by itself. In the heaviest traffic it can come too late. No ambulance and no tow truck come.
- In the crash test center the ground is always flat dry asphalt, and walls, plain barriers, poles and ramps never move. Breakable obstacles use typical strengths, and a brick or plank cannot itself bend or split. So results show what kind of damage to expect, not evidence for a real case. With more than two cars, Auto usually picks the basic car. Many cars crashing at once can play slower than real time.
- Cars you place on a map drive straight ahead only, without looking where they go. With several of them the ones that are not yours use the basic structure, and every one that moves costs computing time; parked ones cost next to nothing until something hits them. A wall across a whole road stops the traffic there for good.
- Above 120 km/h, crashes are computed less exactly: up to about 3% of the energy goes missing at 160 km/h, against under 1% at 50 km/h.
- Only the doors of the bus can be opened; other doors and lids open through damage. The open doors are only in the picture: for the physics they stay shut, so nothing can be pushed or shot in through them, and the leaves do not swing with a crash.
- The passengers in a bus are only a picture as well. They go along with the body when it bends and duck under a dented roof, but they are not thrown about in a crash and cannot be hurt. They appear in their seat once they are through the door instead of walking to it, and are drawn up to 85 m away. Test dummies are what shows the forces in a crash.
- Tires are rigid discs with a slip-based grip model; they cannot burst or deform.
- Realistic handling: see the list at the end of `docs/VEHICLE-PHYSICS.md`.
- Easy handling is tuned to be quick and forgiving, not to match a real car: in bends and drifts sideways tire forces tip the body at most 20% as much as they really would, while a car skidding broadside feels a third more than that full force, so that it rolls over, the engine holds back in bends, tire grip grows by up to 55% with speed, far more than air pressure gives a normal car, and a stability aid steers against spins. Off the gas at speed, the handbrake keeps the rear wheels just short of locking and adds some front braking, which a real one does not. Drifting is assisted: after a pull on the handbrake, holding steering and gas keeps the car sideways, and the program does the countersteering. It does so through the grip of the front tires only: the wheels you see stay turned the way you steer, where a real drifting car's would point the other way. Letting go straightens the car.
- Sounds are computed (`web/src/tones.ts`), not recorded, so they are recognizable rather than lifelike. Each vehicle has its own engine: 3 cylinders in the hatchback, 4 in the sedan, 6 in the SUV, 8 in the sports car and a 6-cylinder diesel in the truck. The engine speed of other cars is estimated from how they move.
- With easy handling the brakes are stronger than a real car's: from 100 km/h the car stops in about 22 m, where a good road car needs 32 to 38 m. To keep the wheels on, part of the braking acts on the body directly.
- In crash tests the tires have no grip until impact, so the car arrives straight; then the brakes lock.
