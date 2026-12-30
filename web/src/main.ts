import { offered } from './upgrades.ts';
import { KeyGuide } from './keyguide.ts';
import { isHeavy } from './garage/heavy.ts';
import { HoleLog } from './holes.ts';
import { carOf, STRUCTURES, trailersFor, type Build, type Structure } from './structures.ts';
import { Laps, lapTime } from './circuit.ts';
import { ASPHALT, HALF, HIGHWAY, SIDE, SIZE, WATER, type Land } from './land.ts';
import { COLORS } from './center.ts';
import { airOf, styled, type Style } from './garage/extras.ts';
import { GarageView } from './garageview.ts';
import { anew, cleaned, bottled, electric, loudness, redlineOf, BOLTED } from './upgrades.ts';
import { taken } from './engine/packages.ts';
import { blendAngle, mixed } from './crowd.ts';
import { hasCannon, TANKFUL, FLOW } from './water.ts';
import { LOCKED } from './doors.ts';
import { Stalk } from './signals.ts';
import { DamageMap } from './damage.ts';
import { lead } from './city.ts';
import { JobPanel } from './jobpanel.ts';
import { jobOf, type JobKind } from './jobs.ts';
import { crowded, mapOf, PRESETS, type Preset } from './presets.ts';
import { GasPedal } from './limiter.ts';
import { Atlas, trailheads } from './atlas.ts';
import { doorOf, TINT, venuesOf, type Sort } from './venues.ts';
import { sightsOf } from './citysights.ts';
import { Signpost } from './signpost.ts';
import { drawCityChart, tone } from './citychart.ts';
import { Planner, type MapSite } from './planner.ts';
import { buildsOf, heightOf, keepOn, reachOf, SITES, spaces, Taken, wayAlong } from './site.ts';
import { Scene, type View, type Quality, SEATS } from './scene.ts';
import { IMPACT, NO_INPUT, type CarFile, type Controls, type Place } from './sim.ts';
import { Sound } from './sound.ts';
import { Others } from './others.ts';
import { drop, lastShot, RELOAD, SHELLS, sightAngle, ZOOMS, shellsAt, ShotLog, T, tanksAt } from './shells.ts';
import { faults } from './faults.ts';
import { FuelPanel, isDry } from './fuelpanel.ts';
import { Face, type Look } from './face.ts';
import { tankOf } from './fuel.ts';
import { Stations } from './stations.ts';
import { between, cramped, EACH, LIMITS, MOST_RIDERS, R, READ, seatName, valueOf, type Riders } from './dummies.ts';
import { Tape, type Moment } from './tape.ts';
import { cast, cleanMix, KINDS, USUAL } from './fleet.ts';
import { buildCourse, COURSES, spot as onCourse, type Course } from './courses.ts';
import { COATS, RACERS, type RaceSetup, type Rival } from './race.ts';
import { DragView } from './dragview.ts';
import { DerbyView } from './derbyview.ts';
import { CrushView } from './crushview.ts';
import { PATROL_KIT } from './pursuit.ts';
import { PursuitView, type ChaseSetup } from './pursuitview.ts';
import { arenaWalls, derbyCars, wreckers, type DerbySetup } from './derby.ts';
import { Duo, FOR_TWO, type Player } from './duo.ts';
import { SOUTH } from './region.ts';
import { SavedCars } from './saved.ts';
import type { MateMove } from './worker.ts';
import { rivalOf, type DragSetup } from './drag.ts';
import type { Upgrades } from './upgrades.ts';
import { RaceView } from './raceview.ts';
import { stripLights } from './stripview.ts';
import { onto, riderOf, rigOf, staged, weightOf, type Rider, type Stage } from './carrier.ts';
import { canRide, riderOn, stageOf, tidy, Trailers, type Id, type Trailer } from './trailers.ts';
import { MOST, PACK, REAL, REALS } from './traffic.ts';
import { SIDES, writeForces, writeImpact } from './forces.ts';
import { keepIn, placeIn, setFine } from './land.ts';
import { backOn, HUES, LEVELS, PLACES, TRIALS } from './offroad.ts';
import { COST, Trails } from './trails.ts';
import { STARTS } from './yard.ts';
import { GROUNDS, LOCK, standard, vehicleOf, VEHICLES, WEATHER, type Tuning, type Aids, type Setup } from './vehicles.ts';
import type { Detail, FromWorker, Kept1, Snapshot, ToWorker } from './worker.ts';
import { money as moneyOf } from './career.ts';
import { nearestRoad } from './land.ts';
import type { Kept } from './kept.ts';
import { Workshop } from './engine/view.ts';
import { CHASSIS, type EngineDesign } from './engine/design.ts';
import { engineFor } from './engine/fit.ts';
import { voiceOf } from './engine/model.ts';
import { CareerView, pickRide, type Work } from './careerview.ts';
import { isolate } from './isolate.ts';
import PhysicsWorker from './worker.ts?worker&inline';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RATES = [1, 1 / 2, 1 / 4, 1 / 10, 1 / 25, 1 / 50, 1 / 100, 1 / 250, 1 / 500], rateName = (r: number) => (r === 1 ? 'Real time' : `1/${Math.round(1 / r)}`);
const STEP = 0.5; // ms: one step of the physics
const DELAY = 20; // ms: draw slightly in the past so there is always a snapshot on both sides

function start() {
  let scene: Scene, preset = PRESETS[0];
  /** What the player put on each kind of car; undefined: nothing. */
  const styles: Record<string, Style | undefined> = {}, dressed = () => (preset.center || lent() ? undefined : styles[vehicles[0]]);
  const picks = { handling: 'realistic', vehicle: 'sedan', other: 'sedan', aids: 'all', gears: 'automatic', ground: '0', weather: '0', spot: 'start' };
  let tuned: Record<string, Tuning> = {}; // what the player changed, for each car
  /** The sizes of the player's tires, wherever the physics has them too: driving, with realistic handling. */
  const sized = (m?: Upgrades) => (m?.tireSize || m?.tireWide || m?.kit ? { tall: (m.tireSize ?? 100) / 100, wide: (m.tireWide ?? 100) / 100, kit: m.kit } : undefined);
  /** Whether the player's car drives the realistic way: always on the drag strip. */
  const real = () => !!drag || lent() || picks.handling === 'realistic', moreNow = () => (drag ? drag.lanes[0].more : issued() ? PATROL_KIT : lent() ? undefined : tuned[vehicles[0]]?.more);
  /** The cars the player has put on this map. */
  const putCars = () => (preset.placed ?? []).filter(i => i.kind === 'car');
  /** Whoever is the police has a crash bar on the car, also on one of their own. */
  const barred = <T extends Setup>(s: T): T => (offered(vehicleOf(s.vehicle), 'guard') && !s.more?.guard ? { ...s, more: { ...s.more, guard: 'push' } } : s), against = () => !!duo?.role && hunt?.role === 'run'; // against: the friend is the police
  const barOn = (i: number) => (!preset.drive ? undefined : i > 1 || i && !drag && !duo?.role ? undefined : i && !drag ? duo!.friend.easy ? undefined : (against() ? barred(duo!.friend.setup) : duo!.friend.setup).more?.guard : drag ? drag.lanes[i]?.more?.guard : real() ? issued() ? PATROL_KIT.guard : lent() ? undefined : (tuned[picks.vehicle]?.more?.guard ?? (patrolling() && offered(vehicleOf(picks.vehicle), 'guard') ? 'push' : undefined)) : undefined);
  const models = () => vehicles.map((vehicle, i) => ({ vehicle, car: cars[i], guard: barOn(i), police: !i && issued(), style: i ? (i === 1 && drag?.rival ? rivalOf(drag.rival)?.style : undefined) : dressed(), tone: !i && issued() ? '#e9ebec' : i === 1 && duo?.role ? duo.friend.color : i === 1 && drag?.rival ? rivalOf(drag.rival)?.style.color : (c => c && COLORS[c.paint!][1])(putCars()[i - (preset.other ? 2 : 1)]), tires: i === 1 && duo?.role ? duo.friend.easy && !drag ? undefined : sized(duo.friend.setup.more) : drag ? sized(drag.lanes[i]?.more) : i || !preset.drive || !real() || lent() ? undefined : sized(tuned[picks.vehicle]?.more) }));
  let duo: Duo | undefined; // a game for two
  let career: CareerView | undefined, byCareer = false, begins: Place | undefined, asks = 0, freePlay: (() => void) | undefined; const asked1 = new Map<number, (k?: Kept1) => void>(), working = () => (career?.on && preset.region ? career : undefined); // the career; where its next drive begins; and what brings back how it was before
  try { const old = JSON.parse(localStorage.getItem('freePlay') ?? 'null'); if (old) { for (const [k, v] of Object.entries(old)) if (typeof v === 'string') localStorage.setItem(k, v); else localStorage.removeItem(k); localStorage.removeItem('freePlay'); } } catch { /* private window */ } // the page was closed in the middle of a career
  let kinds = USUAL, playing = '', fleetShown = ''; // which kinds of vehicles drive in the traffic; those of this run, and those that can be drawn
  let derby: DerbySetup | undefined; // in the arena
  let hunt: ChaseSetup | undefined; const onShift = () => !!working() && career!.work?.kind === 'shift', patrolling = () => (hunt?.role === 'police' || onShift()) && !!preset.drive, issued = () => patrolling() && hunt?.car !== 'own', patrol = () => hunt?.car ?? picks.vehicle, lent = () => issued() || !!preset.drive && hunt?.role === 'crash' && hunt.car !== 'own'; // lent: whatever is driven is not the player's own // the police chase; whether the player is the police, and in one of their cars
  let drag: DragSetup | undefined; // both cars on the drag strip
  let quality: Quality = 'auto', detail: Detail = 'auto', structure: Structure = 'current', build: Build = 'fine';
  let workshop: Workshop | undefined;
  let vehicles = ['sedan', 'sedan'], cars = vehicles.map(v => carOf(v, build)), car = cars[0]; // what is on the screen; the player's comes first
  try { const d = localStorage.getItem('detail'); if (d === 'fine' || d === 'basic') detail = d; const s = localStorage.getItem('structure'); if (s && s in STRUCTURES) structure = s as Structure; } catch { /* private window */ }
  const STEERINGS = ['direct', 'smooth', 'mouse', 'slide'] as const; type Steering = typeof STEERINGS[number];
  let steering: Steering = 'direct'; // the keys turn the front wheels, or a steering wheel, or the mouse holds that wheel, or it only moves left and right
  try { steering = STEERINGS.find(s => s === localStorage.getItem('steering')) ?? 'direct'; } catch { /* private window */ }
  try { const q = localStorage.getItem('graphics'); if (q === 'full' || q === 'simple') quality = q; } catch { /* private window */ }
  try { scene = new Scene($<HTMLCanvasElement>('view'), models(), quality); }
  catch { return fail('This browser could not start 3D graphics. Turn on hardware acceleration or try another browser.'); }

  const worker = new PhysicsWorker();
  const send = (m: ToWorker) => { if (duo?.role === 'guest') duo.relay(m); else worker.postMessage(duo?.role && m.type === 'rate' ? { ...m, rate: 1 } : m); }; // a guest's car is calculated on the other computer
  let run = 0, rate = 1, paused = false, view: View = 'body', maxDent = 0, otherDent = 0;
  const lands: (Land | undefined)[] = [], charts: Chart[] = [], here = () => mapOf(preset); // the park, the race track and the city
  let laps: Laps | undefined;
  let race: RaceSetup | undefined, course: Course | undefined, fielded = false, fieldOf = -1; // the race going on, whether a field can be seen, and of which run: after a race it is still that of the last one for a while
  let snaps: Snapshot[] = [];
  // What was recorded, and the replay while one is shown: `t` in s of the recording.
  const tape = new Tape();
  let replay: { t: number; playing: boolean; speed: number; jumped: boolean; shown?: { t: number; m: Moment } } | undefined, slow = 1 / 10;
  const ages: number[] = []; // how old the latest snapshots were on arrival. The physics has its own clock, which can drift from the page's.
  const pierced = new HoleLog(), shots = new ShotLog(); let told0 = -1; // up to when what shells have done has been heard
  const others = new Others(), sound = new Sound(), menu = $<HTMLDialogElement>('menu');
  const stalk = new Stalk(); // of the indicators
  const face: Face = new Face({ side: covered => { if (covered === undefined) { scene.endSide(); sync(); } else scene.showSide('front', covered); }, cover: (right, below) => scene.setCovered(right, below, document.body.classList.contains('new')), changed: () => sync() }); // how the page looks
  let maps: DamageMap[], roof: number, floor: number, nose = 0, tail = 0; // places in the list of positions
  /** Where the trailer of the car whose values are shown is in the list of cars, or -1. */
  const trailerOf = () => { const k = (preset.tows ?? []).findIndex(t => t.behind === focus); return k < 0 ? -1 : vehicles.length - preset.tows!.length + k; };
  const learn = () => {
    maps = [...document.querySelectorAll<SVGSVGElement>('#cars svg')].map((s, i) => new DamageMap(s, cars[[focus, 1, trailerOf()][i]] ?? car));
    roof = car.nodes.reduce((m, n, i) => (n.pos[2] > car.nodes[m].pos[2] ? i : m), 0) * 3 + 2;
    nose = car.nodes.findIndex(n => n.id === car.frame.front) * 3; tail = car.nodes.findIndex(n => n.id === car.frame.back) * 3; floor = nose + 2;
  };
  document.body.dataset.vehicle = vehicles.join(' ');
  /** Shows these cars, if they are others than now. */
  const wear = (list: string[], as: Build, each?: Build[]) => {
    if (as === build && list.length === vehicles.length && list.every((v, i) => v === vehicles[i]) && each?.join() === bodies?.join()) return;
    vehicles = list; build = as; bodies = each; cars = list.map((v, i) => carOf(v, each?.[i] ?? as)); car = cars[0]; document.body.dataset.build = as; document.body.dataset.vehicle = list.join(' ');
    focus = Math.min(focus, list.length - 1); scene.setCars(models()); learn();
  };
  let bodies: Build[] | undefined; // how each car is built, if they differ
  /** What the player has put on this map. It is there while driving as usual, not in a race and not with two players. */
  const putOn = (p: Preset) => (SITES.includes(p.id) && !race && !duo?.role ? planner.placedOn(p.id) : []);
  /** What the career has put on the map: trailers, and a car on one of them. */
  let slowFrom = 0, stage: Stage | undefined, rider: Rider | undefined; const heightAt = () => { if (preset.yard && !preset.park) return heightOf(preset, undefined); const l = lands[here()]; return l && heightOf(preset, l); }, staging = () => !race && !duo?.role && !derby && !drag && !hunt && !preset.center && (working() || !!preset.drive);
  const setStage = () => { const h = heightAt(), on = staging(), set = on && stage && h ? staged(stage, h) : undefined; scene.setStage(set?.stills ?? [], on ? rider : undefined, vehicles.length - (preset.tows?.length ?? 0), set?.slopes); };
  const eachBuild = () => buildsOf(wanted(), build, detail, preset.other ? 2 : 1, putCars().length, preset.tows);
  /** What the cars of the chosen test are. */
  const wanted = () => [...(derby ? [picks.vehicle, ...(duo?.role ? [duo.friend.vehicle] : []), ...derby.rivals.map(r => r.vehicle)] : preset.center ? preset.cars!.map(c => c.vehicle ?? 'sedan') : duo?.role ? [picks.vehicle, duo.friend.vehicle] : drag ? drag.lanes.map(l => l.vehicle) : preset.other ? [picks.vehicle, picks.other] : [lent() ? patrol() : picks.vehicle]), ...putCars().map(i => i.vehicle ?? 'sedan'), ...(preset.tows ?? []).map(t => t.trailer)];
  /** The trailer the player chose, for the truck and for all cars. */
  const towing: Record<string, string> = {}, towKind = () => (picks.vehicle === 'truck' ? 'truck' : 'car'), towed = () => (trailersFor(picks.vehicle).some(t => t.id === towing[towKind()]) ? towing[towKind()] : '');
  /** A test with the player's trailer. Nothing hangs on a car that is thrown onto its roof. */
  const withTrailer = (p: Preset): Preset => (p.derby ? { ...p, duo: !!duo?.role, tows: [], cars: derbyCars(derby ? wanted() : [picks.vehicle]), boxes: arenaWalls(), ramps: [] } : duo?.role ? { ...p, duo: true, breakables: [], tows: [], other: p.other ?? { x: 0, y: 0, heading: 0 } } : p.center ? p : withPlaced({ ...p, tows: towed() && !p.tumble && !p.drag && !race && !hunt ? [{ behind: 0, trailer: towed() }] : [] }));
  const withPlaced = (p: Preset): Preset => { const put = putOn(p); return { ...p, placed: put.length ? put : undefined, tows: [...p.tows!, ...put.filter(i => i.kind === 'car').flatMap((i, k) => (i.trailer ? [{ behind: (p.other ? 2 : 1) + k, trailer: i.trailer }] : []))] }; };
  let focus = 0; // the car whose values are shown
  learn();
  const own = (): Setup => ({ vehicle: picks.vehicle, aids: picks.aids as Aids, manual: picks.gears === 'manual', ...tuned[picks.vehicle], air: airOf(styles[picks.vehicle] ?? {}) });
  const setup = (): Setup => (drag && !duo?.role ? drag.lanes[0] : lent() ? { vehicle: patrol(), aids: picks.aids as Aids, manual: picks.gears === 'manual', more: issued() ? PATROL_KIT : undefined } : patrolling() ? barred(own()) : own());
  const ground = () => preset.derby ? 0 : Number(preset.park ? picks.weather : picks.ground), showGround = () => scene.setGround(Number(picks.ground), Number(picks.weather));
  let forces = false, impact = false, felt: { f: Float64Array; time: number } | undefined;
  const planner = new Planner(scene, PRESETS.find(p => p.center)!, v => carOf(v, build));

  /** How far the gas is down. */
  const pedal = (s: Snapshot) => (drag?.auto ? s.drag?.gas ?? 0 : Math.max(+held.gas, +(held.brake && s.stats.gear < 0)));

  worker.onerror = () => fail('The physics could not start in this browser.');
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (data.type === 'error') return fail(data.message);
    if (data.type === 'land') { const k = data.land.map; lands[k] = data.land; setFine(data.land); scene.setLand(data.land); charts[k] = chartOf(data.land); setStage(); if (k === 1) { laps = new Laps(data.land.roads[0]); newLaps(); } return; }
    if (data.type === 'fleet') { cast(data.mix); scene.setTraffic(data.settled); fleetShown = data.mix.join(); return; }
    if (data.type === 'foreseen') return planner.foreseen(data);
    if (data.type === 'taken') { takens[data.preset] = new Taken(data.list, data.preset === 'region' ? 'outside' : ['park', 'offroad'].includes(data.preset)); planner.know(); return; }
    if (data.type === 'forged') return; if (data.type === 'refused') return note(data.text);
    if (data.type === 'kept') { asked1.get(data.ask ?? -1)?.(data.run === run ? data : undefined); asked1.delete(data.ask ?? -1); if (data.run === run && data.ask === undefined && !replay) void career?.told(data); return; }
    if (data.run !== run && data.type === 'snapshot' && data.ruts && data.run >= leveled && duo?.role !== 'guest') scene.ruts.add(data.ruts, 0); // the last ones of a drive that is over
    if (data.run !== run || duo?.role === 'guest') return;
    if (data.type === 'field') { if (!race) return; const land = lands[here()]!; course = buildCourse(COURSES.find(c => c.id === race!.course)!, land); scene.setField(race.rivals, data.settled, course, land, data.posts); lead(land.city?.lights ?? [], data.leads); fielded = true; fieldOf = data.run; pictures = 0; return; }
    arrived(data); duo?.forward(data, preset.id, ground());
  };
  const arrived = (data: Snapshot) => {
    wear(data.vehicles, data.build, data.builds);
    ages.push(performance.now() - data.at); if (ages.length > 60) ages.shift();
    if (data.ruts || data.whole) scene.ruts.add(data.ruts ?? new Uint16Array(), data.stats.time, data.whole);
    scene.layMarks(data, [1, 0.4][ground()] ?? 0); scene.layMud(data); scene.layFuel(data);
    shots.add(data.shots); pierced.add(data.holes, data.asleep.length, data.slots); snaps.push(data);
    if (snaps.length > 40) snaps.shift();
    maxDent = Math.max(maxDent, data.stats.dent); otherDent = Math.max(otherDent, data.stats.otherDent);
    if (preset.race && laps) lapOn(data); if (hasTrails()) trailOn(data); jobs.hear(data.job);
    if (!replay) tape.add(data, !!preset.drive, [maxDent, otherDent], pedal(data));
  };

  // The crash test dummies: whether there are any is remembered for each map, the rest counts everywhere.
  const crew = { on: {} as Record<string, boolean>, riders: { count: 2, belts: true, bags: true, sides: false } as Riders, seen: false, which: 0 }, manned = () => crew.on[preset.id] ?? !preset.drive;
  try {
    const kept = JSON.parse(localStorage.getItem('dummies') ?? '{}'); for (const p of PRESETS) if (typeof kept?.on?.[p.id] === 'boolean') crew.on[p.id] = kept.on[p.id];
    const n = Number(kept?.count); if (n >= 1 && n <= MOST_RIDERS) crew.riders.count = Math.round(n); if (kept?.belts === false) crew.riders.belts = false; if (kept?.bags === false) crew.riders.bags = false; if (kept?.sides === true) crew.riders.sides = true;
  } catch { /* private window, or not ours */ }

  const speed = $<HTMLInputElement>('speed');
  const auto = $<HTMLInputElement>('auto');
  // For trying out places: `#at=x,y,degrees` in the address starts the park there. `&seed=1` always gives the same jobs.
  const spot = /^#at=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)(?:,([\d.]+))?(?:&seed=(\d+))?$/.exec(location.hash), asked = spot ? { x: +spot[1], y: +spot[2], heading: +spot[3] * Math.PI / 180 } : undefined;
  /** Building on a map: what stands there anyway, once the physics has told; where the player put their own car, which is where a new one begins; and whether to begin building as soon as the map can be seen. */
  const takens: Record<string, Taken> = {}; let home: Place | undefined, wantsSite = false;
  const crash = (here = true, by = 0, put?: Place) => {
    if (planner.editing && planner.site) return shutSite();
    if (replay) leave();
    if (duo?.role === 'guest' && !following) return duo.again();
    if (preset.center) {
      if (!planner.editing && !here) return edit();
      if (planner.editing) {
        if (!planner.ready) return;
        preset = planner.preset(); planner.close(); document.body.classList.remove('editing'); scene.setPreset(preset); fillResults();
        if (!planner.aimed) scene.switchCamera(); // nothing to look at but the car itself
      }
    }
    if (preset.derby && derby) { const list = wanted(), guest = duo?.role === 'guest'; derbyView.begin(derby, +guest, guest ? [list[1], list[0], ...list.slice(2)] : list); }
    if (hunt) huntView.begin(hunt, false, !!duo?.role); else if (onShift()) { blue = 2; huntView.begin({ role: 'police', ...career!.work!.task!.hunt!, where: 'region', car: vehicles[0] }, true); } else if (huntView.quiet) { blue = 0; huntView.begin(); }
    if (preset.drag) { drag = dragView.make(); dragView.begin(drag); scene.strip?.setLength(drag.length); }
    if (!planner.editing) wear(wanted(), build, eachBuild());
    scene.setCars(models()); showEngine(); scene.repair(); setStage(); sound.reset(); others.reset(); sound.learn([...kinds.map(k => KINDS[k]), ...vehicles, ...race?.rivals.map(r => r.vehicle) ?? []]); shots.clear(); pierced.clear(); told0 = -1;
    if (!race && fielded) { fielded = false; scene.setField(); lead(lands[mapOf(preset)]?.city?.lights ?? []); }
    if (race && !here) raceView.begin(race); if (duo?.role === 'host') duo.game = { bold: derby?.bold, course: race?.course, laps: race?.laps, length: drag?.length, hunt: hunt && { run: hunt.role === 'run', help: hunt.help }, mix: kinds, anew: !here || duo.game.anew };
    if (crowded(preset) && !lands[0] && !lands[2] && !lands[4]) kinds.forEach((id, k) => setTimeout(() => scene.expect(KINDS[id]), 60 + k * 30)); // the cars of the traffic, while the park is being built
    const again = here && hasTrails() && !put ? trailBack(by) : undefined; if (again && !by) trails.resume(again.x - dry()[0], again.y - dry()[1]); else trails.reset(); showTrail();
    pictures = 0; tape.clear(); snaps = []; maxDent = otherDent = 0; paused = false; run++; newLaps(); if (stalk.way || ajarWish) { stalk.reset(); ajarWish = false; steerCar(); }
    tell(); if (following) return sync();
    playing = kinds.join(); jobs.begin(); const level = scene.ruts.fresh; if (level) { scene.ruts.fresh = false; leveled = run; } send({ type: 'start', level, mix: kinds, job: working() && !race ? asJob(career!.work) : jobs.kind && preset.city && !race && !duo?.role ? { kind: jobs.kind, anew: !here, seed: spot?.[5] ? +spot[5] : undefined } : undefined, left: working() ? career!.left : !here && spot?.[4] ? +spot[4] : undefined, duo: duo?.role ? { setup: duo.friend.easy && !drag ? undefined : against() ? barred(duo.friend.setup) : duo.friend.setup, by } : undefined, riders: manned() && !duo?.role && !derby ? crew.riders : undefined, vehicles: wanted(), tows: preset.tows, derby, pursuit: hunt ?? (onShift() ? { role: 'police' as const, ...career!.work!.task!.hunt! } : undefined), layout: preset.center || preset.derby ? { cars: preset.cars, boxes: preset.boxes, poles: preset.poles, ramps: preset.ramps, breakables: preset.breakables, people: preset.people } : undefined, placed: preset.placed, stage: staging() ? stage : undefined, aboard: staging() && rider && preset.tows?.length ? weightOf(carOf(rider.vehicle, 'fine'), rider) : undefined, preset: preset.id, speed: preset.drive ? 0 : Number(speed.value), run, detail, structure: working() ? 'current' : structure, owned: working() && { kept: career!.kept }, task: working() && !race ? career!.work?.task : undefined, drag, setup: preset.drive && real() ? setup() : undefined, ground: ground(), here: here && !!preset.park, at: put ?? begins ?? (preset.yard ? home ?? { ...STARTS.find(s => s.id === picks.spot)!, heading: 0 } : here ? again : asked), race: race?.mate ? { ...race, rivals: [] } : race }); begins = undefined;
    sync();
  };
  const asJob = (w?: Work) => (w && !w.task ? { kind: w.kind as JobKind, plan: w.plan, seed: w.seed } : undefined);
  /** Repair, where the car can be repaired by itself; in the career that costs money and is done elsewhere. */
  const fix = () => { if (hunt) { const on = !['over', ''].includes(document.body.dataset.hunt ?? ''); if (!on) return duo?.role === 'guest' ? duo.again(true) : choose(PRESETS.findIndex(p => p.id === preset.id), undefined, undefined, duo?.role ? swapped(hunt) : hunt); if (hunt.role === 'crash') return note('No repairs during a crash challenge.'); if (duo?.role) return note('No repairs in a chase for two.'); if (hunt.role === 'run') return note('No repairs while they are after you.'); note('You get another police car. That costs 300 points.'); return crash(); } const c = working(); if (c && snaps.length) void c.stuck(); else crash(); };
  function storedKinds() { try { const l = JSON.parse(localStorage.getItem('trafficKinds') ?? 'null'); return cleanMix(Array.isArray(l) ? l.map(id => KINDS.indexOf(id)) : l); } catch { return USUAL; } }
  /** Other kinds of vehicles have been chosen for the traffic: they begin to drive, around the same place. */
  function recast() { if (kinds.join() === playing || !preset.park || preset.race || preset.rough || (race && !preset.city) || duo?.role === 'guest' || menu.open || raceView.dialog.open || (preset.duo && !preset.city)) return; crash(); }
  /** How fast the physics should run. */
  const tell = () => send({ type: 'rate', rate: duo?.role ? 1 : paused || replay || planner.editing || menu.open || atlas.open || raceView.dialog.open || dragView.dialog.open || derbyView.dialog.open || huntView.dialog.open || crushView.dialog.open || document.querySelector<HTMLDialogElement>('#savedCars')!.open || career?.busy || workshop?.open || document.hidden ? 0 : rate });
  document.addEventListener('visibilitychange', tell); // nobody watches: the car waits, and the processor rests
  /** Build mode on a map: the drive waits, everything can be put where one likes, and then it goes on from there. */
  const canBuild = () => SITES.includes(preset.id) && !race && !duo?.role;
  const siteHere = (): MapSite => {
    const p = PRESETS.find(q => q.id === preset.id)!, land = p.park ? lands[mapOf(p)] : undefined, height = heightOf(p, land), pos = snaps.at(-1)?.pos, me: MapSite['me'] = { kind: 'car', me: true, vehicle: picks.vehicle, trailer: towed() || undefined, x: 0, y: 0, dir: 90, speed: 0 };
    if (pos) { // from where its front and its back are now
      const [f, b] = [nose, tail].map(o => car.nodes[o / 3].pos), way = Math.atan2(pos[nose + 1] - pos[tail + 1], pos[nose] - pos[tail]) - Math.atan2(f[1] - b[1], f[0] - b[0]), c = Math.cos(way), s = Math.sin(way);
      me.x = Math.round(((pos[nose] + pos[tail]) / 2 - (f[0] + b[0]) / 2 * c + (f[1] + b[1]) / 2 * s) * 10) / 10; me.y = Math.round(((pos[nose + 1] + pos[tail + 1]) / 2 - (f[0] + b[0]) / 2 * s - (f[1] + b[1]) / 2 * c) * 10) / 10; me.dir = ((Math.round(90 - way * 180 / Math.PI) % 360) + 360) % 360;
      const under = height(me.x, me.y, pos[nose + 2] + 0.5); if (height(me.x, me.y) - under > 1.5) me.z = under; // below a bridge
    }
    return { id: p.id, name: p.name, height, half: reachOf(p), keep: keepOn(p), taken: () => takens[p.id], me, color: styles[picks.vehicle]?.color ?? COLORS[0][1], other: p.other && (land?.parked ?? p.other), busy: crowded(p), ask: (n, items, me, ends) => { if (!crowded(p) || jobs.kind) return false; send({ type: 'foresee', ask: n, preset: p.id, items, me, ends, ground: ground() }); return true; }, stalls: land?.city?.stalls, way: land && (i => wayAlong(land, i.x, i.y, (90 - i.dir) * Math.PI / 180, height(i.x, i.y))), show: () => {
      preset = withTrailer(p); wear(wanted(), build, eachBuild()); scene.setCars(models()); scene.place(preset); if (land?.city) scene.setCity({ empty: spaces(land.city.stalls, planner.placedOn(p.id)) }); return { cars, tows: preset.tows ?? [] };
    } };
  };
  const openSite = () => {
    if (planner.editing) return; if (working()) return note('Building is for free drive, not for the career.'); if (!canBuild()) return note(duo?.role ? 'With two players nothing can be built on the maps so far.' : race ? 'Nothing can be built during a race.' : 'Things can be placed in free drive, the nature park, the city and on the race track.');
    if (!snaps.length || (preset.park && !lands[here()])) { wantsSite = true; return; } // as soon as there is something to see
    wantsSite = false; const site = siteHere(); if (replay) leave(); if (menu.open) menu.close(); if (tune.open) tune.close(); if (workshop?.open) workshop.dialog.close(); aimCable(false); letAim(); release(); if (scene.flying) setFlying(false);
    tape.clear(); run++; snaps = []; paused = false; sound.hush(); $('status').textContent = ''; document.body.classList.add('editing', 'building'); document.body.dataset.run = `${preset.id}-build`;
    if (!takens[preset.id]) send({ type: 'taken', preset: preset.id });
    scene.setPreset(preset); scene.repair(); scene.updateTraffic(undefined, { traffic: undefined, slots: [] }, 1); scene.setStirred(); scene.setDummies(undefined); scene.setCables(undefined, undefined, 1); scene.setSeats(undefined, undefined); planner.open(site); planner.know(); tell(); sync();
  };
  /** Drives on, from where the player's car stands on the plan now. */
  const shutSite = () => {
    if (!planner.ready) return note('Something is in the way. See the red text in the panel.'); const { x, y, dir, z } = planner.me!, at = { x, y, heading: (90 - dir) * Math.PI / 180, z }; home = preset.yard ? at : undefined;
    planner.close(); document.body.classList.remove('editing', 'building'); $<HTMLButtonElement>('crash').disabled = false; preset = withTrailer(PRESETS.find(p => p.id === preset.id)!); wear(wanted(), build, eachBuild()); scene.setPreset(preset); showFlying(); crash(true, 0, at);
  };
  /** From the menu: to that map, and there straight to building. */
  const buildOn = (id: string) => { const k = PRESETS.findIndex(p => p.id === id); if (PRESETS[k].center) return choose(k); if (preset.id === id && canBuild()) { if (menu.open) menu.close(); return openSite(); } choose(k); if (preset.id === id) openSite(); };
  /** The setup screen of the crash test center. */
  const edit = () => {
    if (replay) leave();
    tape.clear(); run++; snaps = []; paused = false; sound.hush(); $('status').textContent = ''; // whatever still runs belongs to the past
    document.body.classList.add('editing'); document.body.dataset.run = `${preset.id}-edit`;
    scene.setPreset(PRESETS.find(p => p.center)!); scene.repair(); planner.open(); tell(); sync();
  };
  const setFocus = (i: number) => { focus = i; learn(); scene.setFocus(i); for (const [k, b] of [...$('results').querySelectorAll('button')].entries()) b.setAttribute('aria-pressed', String(k === i)); if (snaps.length) readout(snaps.at(-1)!); };
  const fillResults = () => {
    focus = 0; learn();
    $('results').querySelector('tbody')!.replaceChildren(...preset.cars!.map((c, k) => {
      const row = document.createElement('tr'), first = document.createElement('td'), b = button(COLORS[c.paint][0], () => setFocus(k), String(k)), dot = document.createElement('i');
      dot.style.background = COLORS[c.paint][1]; b.prepend(dot); b.setAttribute('aria-pressed', String(!k)); b.setAttribute('aria-label', `${COLORS[c.paint][0]} car: show its damage`); first.append(b);
      row.append(first, ...Array.from({ length: 4 }, () => document.createElement('td')));
      return row;
    }));
  };
  const choose = (i: number, against?: RaceSetup, wrecks?: DerbySetup, flight?: ChaseSetup) => {
    if (hunt && !flight) { hunt = undefined; blue = 0; huntView.begin(); } hunt = flight; if (flight?.role === 'police') blue = 2;
    if (career?.on && !byCareer) { if (duo?.role && following) byCareer = false; career.end(); note('The career is saved. You find it in the menu.'); }
    if (jobs.kind && (!PRESETS[i].city || against || duo?.role)) { jobs.kind = undefined; jobs.sync(); }
    if (PRESETS[i].derby && !wrecks) return openDerby();
    if (duo?.role && !following) { if (menu.open) menu.close(); if (duo.role === 'guest') return note('The host chooses the place.'); if (!FOR_TWO.includes(PRESETS[i].id)) return note('For two there are free drive, the nature park, the city, the race track, the off-road canyon, the drag strip and the derby so far.'); }
    if (!byCareer && PRESETS[i].id !== preset.id) { loose.list = []; restage(); } race = against; if (!race) raceView.begin(); if (derby && !wrecks) derbyView.begin(); derby = wrecks;
    home = undefined; wantsSite = false; if (planner.editing) { planner.close(); document.body.classList.remove('editing', 'building'); $<HTMLButtonElement>('crash').disabled = false; }
    preset = withTrailer(PRESETS[i]); focus = 0; if (preset.drag) drag = dragView.make(); else if (drag) { drag = undefined; dragView.begin(); }
    document.body.classList.toggle('center', !!preset.center);
    if (menu.open && run) menu.close();
    if (!preset.drive) speed.value = String(preset.speed);
    document.body.classList.toggle('drive', !!preset.drive);
    send({ type: 'autoSlow', on: auto.checked && !preset.drive });
    document.body.classList.toggle('park', !!preset.park); document.body.classList.toggle('race', !!preset.race); document.body.classList.toggle('rough', !!preset.rough); document.body.classList.toggle('trailed', hasTrails()); document.body.classList.toggle('town', !!preset.city);
    if (preset.park && !lands[here()]) { $('status').classList.remove('usual'); $('status').textContent = preset.region ? 'Building the city, the park, the canyon and the motor park' : preset.city ? 'Building the city' : preset.race ? 'Building the race track' : preset.rough ? 'Building the canyon' : 'Building the nature park'; }
    if (!preset.center) { wear(wanted(), build, eachBuild()); scene.setPreset(preset); }
    showFlying();
    crash(false); const n = preset.placed?.length; if (n && !following) note(`What you placed here is still there: ${n} ${n > 1 ? 'things' : 'thing'}. ${armed() ? 'The Build button changes it.' : 'Press + to change it.'}`);
  };
  // A game for two. The host plays as always, only that somebody else drives the second car. The guest's page is told what to show.
  let following = false, noted = 0; // following: the guest's page does what the host's says
  const note = (t: string) => { $('note').textContent = t; clearTimeout(noted); noted = window.setTimeout(() => { $('note').textContent = ''; }, 4500); };
  const follows = (f: () => void) => { following = true; try { f(); } finally { following = false; } };
  duo = new Duo({
    me: () => ({ vehicle: picks.vehicle, setup: own(), easy: picks.handling !== 'realistic', color: styles[picks.vehicle]?.color }),
    wishes: () => [{ type: 'smooth', how: byMouse() ? 'mouse' : steering === 'smooth' }, { type: 'brakes', power: brakes / 100 }, { type: 'breakdowns', on: breakdowns }, { type: 'fuel', on: gauge.on, haste: gauge.haste }] as MateMove[],
    ready2: (r, lag) => { if (r === run) worker.postMessage({ type: 'set', run, lag } satisfies ToWorker); }, delay: () => delay / 1000,
    restart: (by, anew) => { if (hunt && by) { const on = !['over', ''].includes(document.body.dataset.hunt ?? ''); if (!on || vehicles[1] !== duo!.friend.vehicle) choose(PRESETS.findIndex(p => p.id === preset.id), undefined, undefined, on ? hunt : swapped(hunt)); return; } if (!FOR_TWO.includes(preset.id) || (race && !by) || (preset.derby && (!derby || [picks.vehicle, duo!.friend.vehicle].includes('tank'))) || (preset.drag && ![picks.vehicle, duo!.friend.vehicle].every(v => RACERS.includes(v)))) choose(0); else if (race) { const other = vehicles[1] !== duo!.friend.vehicle; race = { ...race, rivals: [mateRival()], mate: duo!.friend.vehicle }; preset = withTrailer(preset); wear(wanted(), build); scene.setPreset(preset); crash(!anew && !other, by); } else { preset = withTrailer(preset); wear(wanted(), build); scene.setPreset(preset); showFlying(); crash(by > 0, by); } },
    ruts: () => scene.ruts.whole(), mate: does => worker.postMessage({ type: 'mate', does } satisfies ToWorker),
    begin: r => follows(() => {
      const i = PRESETS.findIndex(p => p.id === r.preset), same = preset.id === r.preset && !!preset.duo; kinds = r.game.mix ?? USUAL; showKinds(); worker.postMessage({ type: 'watch', preset: r.preset, mix: kinds } satisfies ToWorker);
      const next: RaceSetup | undefined = r.game.course ? { course: r.game.course, laps: r.game.laps!, rivals: [mateRival()], mate: duo!.friend.vehicle, aggression: 0, place: 0 } : undefined; stripLength = r.game.length;
      picks[PRESETS[i].park ? 'weather' : 'ground'] = String(r.ground); wear(r.vehicles, r.build); const chase: ChaseSetup | undefined = r.game.hunt ? { role: r.game.hunt.run ? 'police' : 'run', hard: 1, help: r.game.hunt.help, count: 0, where: r.preset, car: 'own' } : undefined; if (same && !chase && !hunt && !preset.derby && !!race === !!next && !(next && r.game.anew)) { if (next) race = next; preset = withTrailer(preset); wear(r.vehicles, r.build); scene.setPreset(preset); crash(true); } else choose(i, next, PRESETS[i].derby ? { rivals: wreckers(r.vehicles.length - 2, r.vehicles.slice(2), 2), bold: r.game.bold ?? 0.5, duo: true } : undefined, chase); showGround();
    }),
    snapshot: s => { if (preset.park && !lands[here()]) { if (!$('note').textContent) note('Building the landscape.'); return false; } if (preset.city && fleetShown !== kinds.join()) return false; s.run = run; arrived(s); return true; }, weather: kind => follows(() => pick(preset.park ? 'weather' : 'ground', String(kind))),
    started: role => { if (replay) leave(); if (menu.open) menu.close(); if (tune.open) tune.close(); drag = undefined; dragView.begin(); race = undefined; raceView.begin(); derby = undefined; derbyView.begin(); if (hunt) { hunt = undefined; blue = 0; huntView.begin(); } note(role === 'host' ? 'Your friend is here.' : 'You are in. The game is starting.'); if (role === 'guest') { sent = ''; run++; snaps = []; } },
    ended: role => { paused = false; if (role === 'guest') { kinds = storedKinds(); showKinds(); } choose(role === 'host' && !drag && !derby ? PRESETS.findIndex(p => p.id === preset.id) : 0); send({ type: 'smooth', how: byMouse() ? 'mouse' : steering === 'smooth' }); }, note, ready: () => tell(),
  });
  let stripLength: number | undefined; const mateRival = (): Rival => ({ name: 'Your friend', vehicle: duo!.friend.vehicle, more: {}, coat: 0, color: duo!.friend.color ?? COLORS[1][1] });
  const raceView = new RaceView({ button, other: what => { if (hunt) { if (duo?.role === 'guest') what === 'again' ? duo.again(true) : note('The host chooses what comes next.'); else if (what === 'again') choose(PRESETS.findIndex(p => p.id === preset.id), undefined, undefined, duo?.role ? swapped(hunt) : hunt); else if (what === 'open') hunt.role === 'crash' ? openCrush() : openHunt(); else choose(PRESETS.findIndex(p => p.id === preset.id)); return true; } if (!derby) return false; if (what === 'again') { if (duo?.role === 'guest') duo.again(true); else crash(); } else if (what === 'open') openDerby(); else choose(0); return true; }, friend: () => (duo?.role ? mateRival() : undefined), mine: () => ({ vehicle: picks.vehicle, more: tuned[picks.vehicle]?.more }), open: () => openRace(), go: (setup, def) => duo?.role === 'guest' ? duo.again(true) : choose(PRESETS.findIndex(p => !!p.park && mapOf(p) === mapOf(def)), setup), leave: () => choose(PRESETS.findIndex(p => p.id === preset.id)) });
  raceView.dialog.addEventListener('close', () => { tell(); recast(); });
  const openRace = () => { if (replay) leave(); if (duo?.role === 'guest') return note('The host chooses the race.'); if (menu.open) menu.close(); duo?.dialog.close(); sound.hush(); send({ type: 'rate', rate: 0 }); raceView.open(preset.race ? 'circuit' : preset.city ? 'downtown' : preset.park ? 'summit' : undefined); };
  const dragView = new DragView({ button, two: () => { if (!duo?.role) return; const me: Player = { vehicle: picks.vehicle, setup: own() }, guest = duo.role === 'guest'; return { me: +guest, players: guest ? [duo.friend, me] : [me, duo.friend], length: guest ? stripLength : undefined }; }, open: () => openDrag(), leave: () => choose(0), workshop: () => openWorkshop(), vehicle: () => picks.vehicle, player: () => ({ aids: picks.aids as Aids, manual: picks.gears === 'manual' }),
    mine: id => ({ ...tuned[id], air: airOf(styles[id] ?? {}) }), go: id => { if (duo?.role) return duo.role === 'guest' ? duo.again(true) : choose(PRESETS.findIndex(p => p.drag)); picks.vehicle = id; try { localStorage.setItem('vehicle', id); } catch { /* private window */ } choose(PRESETS.findIndex(p => p.drag)); } });
  dragView.dialog.addEventListener('close', () => tell());
  const openDrag = () => { if (replay) leave(); if (duo?.role === 'guest') return note('The host chooses the place.'); if (duo?.role && ![picks.vehicle, duo.friend.vehicle].every(v => RACERS.includes(v))) return note('There is no place for a tank on the drag strip.'); if (menu.open) menu.close(); duo?.dialog.close(); sound.hush(); send({ type: 'rate', rate: 0 }); dragView.open(); };
  const derbyView = new DerbyView({ button, open: () => openDerby(), leave: () => choose(0), vehicle: () => picks.vehicle, friend: () => (duo?.role ? duo.friend : undefined), go: d => choose(PRESETS.findIndex(p => p.derby), undefined, d) });
  derbyView.dialog.addEventListener('close', () => tell());
  const huntView = new PursuitView({ button, note: t => note(t), vehicle: () => picks.vehicle, siren: () => flash(), call: what => send({ type: 'backup', what }), leave: () => choose(PRESETS.findIndex(p => p.id === preset.id)), open: () => openHunt(), two: () => !!duo?.role, go: s => { if (duo?.role) { if ([picks.vehicle, duo.friend.vehicle].includes('tank')) return note('No tanks in a chase for two.'); if (s.where === 'region') s = { ...s, where: 'city' }; s = { ...s, car: 'own' }; } if (s.role === 'run' && picks.vehicle === 'tank') { picks.vehicle = 'sedan'; note('No tanks here: you get the sedan.'); } choose(PRESETS.findIndex(p => p.id === s.where), undefined, undefined, s); } });
  huntView.dialog.addEventListener('close', () => tell());
  const crushView = new CrushView({ button, vehicle: () => picks.vehicle, open: () => openCrush(), go: c => choose(PRESETS.findIndex(p => p.id === c.where), undefined, undefined, { role: 'crash', crush: c.id, hard: 1, help: 0, count: 0, where: c.where, car: c.vehicle ?? 'own' }) });
  crushView.dialog.addEventListener('close', () => tell());
  const openCrush = () => { if (replay) leave(); if (duo?.role) return note('Crash challenges are for one player.'); if (menu.open) menu.close(); sound.hush(); send({ type: 'rate', rate: 0 }); crushView.show(); };
  /** For two, everybody has their turn as the police. */
  const swapped = (h: ChaseSetup): ChaseSetup => ({ ...h, role: h.role === 'run' ? 'police' : 'run' });
  const openHunt = () => { if (replay) leave(); if (duo?.role === 'guest') return note('The host chooses the chase.'); duo?.dialog.close(); if (menu.open) menu.close(); sound.hush(); send({ type: 'rate', rate: 0 }); huntView.open(); };
  const openDerby = () => { if (replay) leave(); if (duo?.role === 'guest') return note('The host chooses the place.'); if (duo?.friend.vehicle === 'tank' && duo.role) return note('No tanks in the derby, your friend has one.'); duo?.dialog.close(); if (menu.open) menu.close(); if (picks.vehicle === 'tank') { picks.vehicle = 'sedan'; note('No tanks in the derby: you get the sedan.'); } sound.hush(); send({ type: 'rate', rate: 0 }); derbyView.open(); };
  const setRate = (r: number) => { if (duo?.role && !replay) return note('With two players the game always runs in real time.'); if (replay) replay.speed = slow = r; else { rate = r; tell(); } sync(); };
  // The replay: the run waits meanwhile. It starts a moment before the last crash, or else a few seconds back.
  const watch = () => {
    if (replay) return leave();
    if (planner.editing || !tape.ready) return;
    release(); sound.hush(); if (tune.open) tune.close();
    replay = { t: Math.max(tape.start, tape.crash !== undefined ? tape.crash - 0.3 : tape.end - 5), playing: true, speed: slow, jumped: true };
    $('track').querySelector('span')!.replaceChildren(...tape.hits.map(h => { const i = document.createElement('i'), f = (h - tape.start) / tape.length; i.style.left = `calc(8px + ${f} * (100% - 16px))`; i.title = 'Hit'; return i; }));
    document.body.classList.add('replaying'); tell(); sync(); ($('tapePlay')).focus({ preventScroll: true }); ($('tapePlay')).blur();
  };
  const leave = () => {
    replay = undefined; document.body.classList.remove('replaying'); sound.hush(); release();
    if (scene.flying && !preset.park) { scene.resetCamera(); showFlying(); }
    if (snaps.length) { const s = snaps.at(-1)!; scene.setClock(s.stats.time, false); sound.skipTo(s.stats, scene.glassDamage); }
    scene.rewind(); told0 = -1; tell(); sync();
  };
  const seek = (t: number, stop = true) => { if (!replay) return; replay.t = Math.max(tape.start, Math.min(tape.end, t)); replay.jumped = true; if (stop && replay.playing) { replay.playing = false; sound.hush(); sync(); } };
  const play = () => { if (!replay) return; replay.playing = !replay.playing; if (replay.playing && replay.t >= tape.end - 1e-6) seek(tape.start, false); if (!replay.playing) sound.hush(); sync(); };
  /** One picture's worth back or forward: less in slower motion. */
  const nudge = (way: number) => { if (replay) seek(replay.t + way * Math.max(0.0005, replay.speed / 12)); };
  const pause = () => { if (replay) return play(); if (duo?.role) return note('With two players the game cannot be paused.'); if (planner.editing) return; paused = !paused; if (paused) sound.hush(); tell(); sync(); };
  const setView = (v: View) => { view = v; scene.setView(v); sync(); };

  for (const [id, wanted] of [['go', PRESETS.filter(p => (p.drive && !p.drag && !p.derby) || p.center)], ['walls', PRESETS.filter(p => !p.drive && !p.other && !p.center)], ['others', PRESETS.filter(p => !p.drive && p.other)]] as const)
    $(id).append(...wanted.map(p => button(p.name, () => choose(PRESETS.indexOf(p)), p.id, p.about)));
  $('duoPlaces').append(...PRESETS.flatMap((p, k) => (['drive', 'park', 'city', 'track', 'offroad'].includes(p.id) ? [button(p.name, () => choose(k), p.id)] : [])));
  $('buildMenu').append(...PRESETS.filter(p => SITES.includes(p.id) || p.center).map(p => button(p.name, () => buildOn(p.id), p.id, 'Nothing placed yet')));
  // Work in the city. Who has the right car for it, and is there already, just begins.
  const jobs: JobPanel = new JobPanel(button, kind => {
    if (working()) { $('jobQuit').blur(); if (!kind) career!.giveUp(); else { if (menu.open) menu.close(); career!.open('work'); } return; }
    if (duo?.role) { if (menu.open) menu.close(); return note('Jobs are for one player so far.'); } if (planner.editing && planner.site) { if (menu.open) menu.close(); shutSite(); if (planner.editing) return; } if (replay) leave(); $('jobQuit').blur(); $('jobStop').blur(); jobs.kind = kind; jobs.begin(); jobs.sync();
    if (!kind) { send({ type: 'job' }); return; } const j = jobOf(kind)!, was = [picks.vehicle, towed()].join(); if (!j.fits.includes(picks.vehicle)) picks.vehicle = j.usual;
    if (kind === 'cargo' && !towed()) towing[towKind()] = trailersFor(picks.vehicle)[0]?.id ?? ''; else if (kind === 'tow' && towed()) towing[towKind()] = ''; // the cable needs the rear
    if (preset.city && !race && was === [picks.vehicle, towed()].join()) { if (menu.open) menu.close(); send({ type: 'job', kind: kind as JobKind }); } else if (preset.city && !race) { if (menu.open) menu.close(); changed(); } else choose(PRESETS.findIndex(p => p.city)); // with another vehicle, but at the same place
  });
  // The menu holds the car still while it is open, except at the very start, when nothing moves yet.
  const openMenu = (hold = true) => { if (menu.open) return; if (hold) { sound.hush(); send({ type: 'rate', rate: 0 }); } menu.showModal(); if (face.look === 'new') face.opened(); else $('go').querySelector('button')!.focus(); };
  /** The features and keys, at what the player is doing right now. */
  const keyGuide = new KeyGuide($('guide')), openGuide = () => {
    if (document.querySelector('dialog[open]:not(#menu)')) return;
    if (!menu.open) { keyGuide.show(replay ? 'replay' : planner.editing ? (planner.site ? 'build' : 'crash') : armed() ? 'tank' : hosing() ? 'fire' : hunt || onShift() ? (hunt?.role === 'crash' ? 'compete' : 'police') : cable.held ? 'cable' : working() ? 'career' : preset.center ? 'crash' : 'start'); face.page = 'controls'; openMenu(); }
    if (face.look === 'new') { face.page = 'controls'; face.opened(); } else keyGuide.reveal();
  };
  document.querySelector<HTMLButtonElement>('.guideOpen')!.onclick = openGuide;
  menu.onclose = () => { tell(); recast(); };
  menu.onclick = e => { if (e.target === menu) menu.close(); }; // outside the box
  $('menuOpen').onclick = () => openMenu();
  $('menuClose').onclick = () => menu.close();
  const mute = () => { sound.toggle(); sync(); };
  for (const b of document.querySelectorAll<HTMLElement>('.mute')) b.onclick = mute;
  for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, () => sound.unlock(), { capture: true });
  $('rates').append(...RATES.map(r => button(rateName(r), () => setRate(r), String(r))));
  $('views').append(...(['body', 'both', 'beams'] as View[]).map(v => button({ body: 'Body', both: 'X-ray', beams: 'Beams' }[v], () => setView(v), v)));
  const setQuality = (q: Quality) => { quality = q; scene.setQuality(q); try { localStorage.setItem('graphics', q); } catch { /* private window */ } sync(); };
  $('quality').append(...(['auto', 'full', 'simple'] as Quality[]).map(q => button({ auto: 'Auto', full: 'Full', simple: 'Simple' }[q], () => setQuality(q), q)));
  const byMouse = () => steering === 'mouse' || steering === 'slide';
  let gasWay: 'full' | 'limit' = 'full'; try { if (localStorage.getItem('gas') === 'limit') gasWay = 'limit'; } catch { /* private window */ }
  const setGas = (how: 'full' | 'limit') => { gasWay = how; taps.full = false; steerCar(); try { localStorage.setItem('gas', how); } catch { /* private window */ } sync(); };
  for (const id of ['gasWay', 'gasWayMenu']) $(id).append(button('Full power', () => setGas('full'), 'full', id === 'gasWay' ? '' : 'Hold W: all the engine has'), button('Speed limit first', () => setGas('limit'), 'limit', id === 'gasWay' ? '' : 'Hold W: keeps the posted limit. Tap W twice: full power. Tap once: the limit again'));
  const setSteering = (how: Steering) => { steering = how; hand.grab = -1; hand.turn = hand.goal = 0; hand.keys = false; send({ type: 'smooth', how: byMouse() ? 'mouse' : how === 'smooth' }); steerCar(); try { localStorage.setItem('steering', how); } catch { /* private window */ } sync(); };
  for (const id of ['steering', 'steeringMenu']) $(id).append(button('Direct', () => setSteering('direct'), 'direct', id === 'steering' ? '' : 'The wheels turn at once'), button('Smooth', () => setSteering('smooth'), 'smooth', id === 'steering' ? '' : 'The keys turn a steering wheel'), button('Mouse left/right', () => setSteering('slide'), 'slide', id === 'steering' ? '' : 'Just move the mouse to the side'), button('Mouse wheel', () => setSteering('mouse'), 'mouse', id === 'steering' ? '' : 'Grab the wheel and turn it'));
  send({ type: 'smooth', how: byMouse() ? 'mouse' : steering === 'smooth' });
  // What the player drives, and on what. Remembered from visit to visit, except the ground.
  const LISTS: Record<keyof typeof picks, [string, string, string?][]> = {
    handling: [['realistic', 'Realistic', 'Real grip, weight and suspension'], ['easy', 'Easy', 'Extra grip and power, and help with drifting']],
    vehicle: VEHICLES.map(v => [v.id, v.name, v.about]), other: VEHICLES.map(v => [v.id, v.name]),
    aids: [['all', 'All on'], ['abs', 'Only ABS'], ['none', 'None']], gears: [['automatic', 'Automatic'], ['manual', 'Manual (E, Q)']],
    ground: GROUNDS.map((n, i) => [String(i), n]), weather: WEATHER.map(([n, i]) => [String(i), n]), spot: STARTS.map(s => [s.id, s.name]),
  };
  /** Another car or handling: the same test again, seen from where that car needs it. A race begins anew. */
  const changed = () => { restage(); if (duo?.role === 'guest') { sync(); return duo.again(); } if (planner.editing && planner.site) { planner.anew(picks.vehicle, towed() || undefined); sync(); face.present(); return; } preset = withTrailer(preset); wear(wanted(), build, eachBuild()); scene.setPreset(preset); showFlying(); crash(!race); face.present(); };
  const pick = (id: keyof typeof picks, v: string) => {
    if (!LISTS[id].some(o => o[0] === v) || picks[id] === v) return;
    if (working() && !byCareer && (id === 'vehicle' || id === 'handling')) { sync(); return note(id === 'vehicle' ? 'In the career you drive your own cars. Change them in your garage.' : 'The career is always driven the realistic way.'); }
    if (derby && id === 'vehicle' && v === 'tank') { sync(); return note('No tanks in the derby.'); }
    if (drag && id === 'vehicle' && duo?.role !== 'guest') { if (!RACERS.includes(v)) return choose((picks.vehicle = v, 0)); dragView.entries[0].vehicle = v; } // the tank has no place on the strip
    if (drag && id === 'handling' && !duo?.role) return;
    if ((id === 'ground' || id === 'weather') && duo?.role === 'guest' && !following) { sync(); return note('The host chooses the weather.'); }
    picks[id] = v; if (id === 'vehicle') listTrails(); if (id === 'vehicle' && jobs.kind && !jobOf(jobs.kind)!.fits.includes(v)) { note(`${jobOf(jobs.kind)!.name}: not with this vehicle. The job ends here.`); jobs.kind = undefined; jobs.sync(); }
    if (id !== 'ground' && id !== 'weather' && id !== 'spot') try { localStorage.setItem(id, v); } catch { /* private window */ }
    if (id === 'spot') { home = undefined; return crash(); }
    if (id === 'ground' || id === 'weather') { send({ type: 'ground', kind: ground() }); duo?.ground(ground()); showGround(); }
    else if (id === 'aids' || id === 'gears') sendTuning();
    else if (id === 'vehicle' ? !preset.center : id === 'other' ? preset.other : preset.drive) return changed();
    sync();
  };
  const selects = [...document.querySelectorAll<HTMLSelectElement>('[data-pick]')];
  for (const s of selects) {
    const id = s.dataset.pick as keyof typeof picks;
    s.append(...LISTS[id].map(([v, n]) => new Option(n, v)));
    s.onchange = () => { pick(id, s.value); s.blur(); }; // or the driving keys would keep choosing in the list
  }
  const hang = $<HTMLSelectElement>('trailer');
  const tow = (id: string) => { if (id === towed()) return; if (!working()) { loose.list = loose.list.filter(t => !t.on); restage(); } towing[towKind()] = id; try { localStorage.setItem('trailers', JSON.stringify(towing)); } catch { /* private window */ } if (preset.center) sync(); else changed(); };
  hang.onchange = () => { tow(hang.value); hang.blur(); };
  try { const kept = JSON.parse(localStorage.getItem('trailers') ?? '{}'); for (const k of ['car', 'truck']) if (typeof kept?.[k] === 'string') towing[k] = kept[k]; } catch { /* private window, or not ours */ }
  let hangs = '';
  const showTrailers = () => {
    const some = trailersFor(picks.vehicle), key = some.map(t => t.id).join();
    if (key !== hangs) {
      hangs = key; hang.replaceChildren(new Option('None', ''), ...some.map(t => new Option(t.name, t.id)));
      $('trailerMenu').replaceChildren(button('None', () => tow(''), ''), ...some.map(t => button(t.name, () => tow(t.id), t.id, t.about)));
    }
    hang.value = towed(); $('trailerPick').hidden = !some.length || !!preset.tumble; $('towMenu').hidden = !some.length;
    for (const b of $('trailerMenu').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === towed()));
  };
  for (const [box, id] of [['handlingMenu', 'handling'], ['vehicleMenu', 'vehicle']] as const) $(box).append(...LISTS[id].map(([v, n, about]) => button(n, () => pick(id, v), v, about)));
  for (const id of ['handling', 'vehicle', 'other', 'aids', 'gears'] as const) try { const v = localStorage.getItem(id); if (LISTS[id].some(o => o[0] === v)) picks[id] = v!; } catch { /* private window */ }
  // The window for the driven wheels and the steering angle. The car stays drivable while it is open.
  const tune = $<HTMLDialogElement>('tune'), share = $<HTMLInputElement>('share'), lock = $<HTMLInputElement>('lock'), DRIVES = [['fwd', 'FWD', 'Front wheels'], ['rwd', 'RWD', 'Rear wheels'], ['awd', 'AWD', 'All wheels']];
  try {
    const kept = JSON.parse(localStorage.getItem('tuning') ?? '{}'), number = (v: unknown, a: number, b: number) => (typeof v === 'number' && v >= a && v <= b ? v : undefined);
    for (const v of VEHICLES) if (kept?.[v.id]) tuned[v.id] = { front: number(kept[v.id].front, 0, 1), lock: number(kept[v.id].lock, LOCK.least, LOCK.most), more: cleaned(v, kept[v.id].more) };
    const worn = JSON.parse(localStorage.getItem('style') ?? '{}'); for (const v of VEHICLES) { const s = styled(v.id, worn?.[v.id]); if (Object.keys(s).length) styles[v.id] = s; }
  } catch { /* private window, or not ours */ }
  const now = () => { const s = standard(vehicleOf(picks.vehicle)), t = tuned[picks.vehicle]; return { front: t?.front ?? s.front, lock: t?.lock ?? s.lock }; };
  // The engine one sees in the car: the one that is really in it, or the plain block all cars had before.
  let plainEngine = false; try { plainEngine = localStorage.getItem('engineLook') === 'old'; } catch { /* private window */ }
  let seenEngine = '', fitting = 0, seeThrough = false;
  const showEngine = () => { clearTimeout(fitting); fitting = window.setTimeout(() => { const id = vehicles[0], m = moreNow() ?? {}, off = plainEngine || !!preset.center || !CHASSIS.includes(id), key = off ? '' : JSON.stringify([id, m.engine, m.own, ...BOLTED.map(k => m[k]), m.nitro]); if (key !== seenEngine) { seenEngine = key; scene.setMotor(off ? undefined : taken(id, { ...m, idle: undefined })); } }, 120); };
  const setEngineLook = (old: boolean) => { plainEngine = old; try { localStorage.setItem('engineLook', old ? 'old' : 'new'); } catch { /* private window */ } showEngine(); showTuning(); };
  const lookAtEngine = (on: boolean) => { if (!scene.hasHood) { if (on && view === 'body') { seeThrough = true; setView('both'); } if (!on) seeThrough = false; } scene.openHood(on); if (on) scene.showSide('engine', innerWidth > 700 && tune.offsetWidth < innerWidth * 0.6 ? tune.offsetWidth : 0); showTuning(); };
  const sendTuning = () => { showEngine(); if (drag) drag = dragView.make(); const { vehicle: _, ...rest } = setup(); send({ type: 'aids', ...rest }); };
  let restart = false, heard: { d: EngineDesign; name: string } | undefined;
  /** Whose engine is heard: the car's, or the one built for it. */
  const voice = () => { const own = preset.center || !real() ? undefined : moreNow()?.own; if (!own) return vehicles[0]; if (heard?.d !== own) heard = { d: own, name: sound.own('own ' + JSON.stringify(own), voiceOf(own, engineFor(vehicles[0], own))) }; return heard.name; };
  const change = (t?: Tuning, done = true) => {
    const was = tuned[picks.vehicle]?.more ?? {}; if (t) tuned[picks.vehicle] = { ...tuned[picks.vehicle], ...t }; else delete tuned[picks.vehicle];
    try { localStorage.setItem('tuning', JSON.stringify(tuned)); } catch { /* private window */ }
    restart ||= anew(was, tuned[picks.vehicle]?.more ?? {}); sendTuning(); showTuning(); steerCar();
    if (done && restart && real()) { restart = false; crash(); } // another weight or height: put together again
  };
  const garage = new GarageView({ engineLook: { old: () => plainEngine, set: setEngineLook, open: () => scene.hoodOpen || (!scene.hasHood && view === 'both'), see: on => { if (!on && !scene.hasHood) setView('body'); lookAtEngine(on); } }, button, turned: () => showTuning(), side: s => { scene.showSide(s, innerWidth > 700 && tune.offsetWidth < innerWidth * 0.6 ? tune.offsetWidth : 0); sync(); }, tune: (u, done) => (u ? change({ more: cleaned(vehicleOf(picks.vehicle), u) }, done) : change()), style: s => {
    const v = picks.vehicle, next = styled(v, s ?? {}); styles[v] = Object.keys(next).length ? next : undefined;
    try { localStorage.setItem('style', JSON.stringify(styles)); } catch { /* private window */ }
    scene.setCars(models()); scene.setPreset(preset); sendTuning(); showTuning();
  } });
  const showTuning = () => {
    garage.show(vehicleOf(picks.vehicle), tuned[picks.vehicle]?.more ?? {}, styles[picks.vehicle] ?? {}); career?.parts();
    const { front, lock: angle } = now(), all = front > 0 && front < 1, v = vehicleOf(picks.vehicle);
    $('tuneCar').textContent = `${v.name}. Most changes work at once, also while driving; for the suspension, rear-wheel steering, weight and tire size the car is set down anew.`;
    for (const b of $('driven').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === (front === 1 ? 'fwd' : front === 0 ? 'rwd' : 'awd')));
    $('sharing').hidden = !all; if (all) share.value = String(Math.round(front * 100));
    $('shareOut').textContent = `${Math.round(front * 100)}%`; lock.value = String(angle); $('lockOut').textContent = `${angle}°`;
    $<HTMLButtonElement>('tuneReset').disabled = garage.looks ? !styles[v.id] && !garage.sized : JSON.stringify(now()) === JSON.stringify(standard(v)) && !Object.keys(tuned[v.id]?.more ?? {}).length;
  };
  lock.min = String(LOCK.least); lock.max = String(LOCK.most);
  $('driven').append(...DRIVES.map(([v, n, about]) => button(n, () => { const own = standard(vehicleOf(picks.vehicle)).front; change({ front: v === 'fwd' ? 1 : v === 'rwd' ? 0 : own > 0 && own < 1 ? own : 0.4 }); }, v, about)));
  share.oninput = () => change({ front: Number(share.value) / 100 });
  lock.oninput = () => change({ lock: Number(lock.value) });
  $('tuneReal').onclick = () => pick('handling', 'realistic');
  workshop = new Workshop({ button, sound, own: id => tuned[id]?.more?.own, more: id => tuned[id]?.more ?? {}, closed: () => { heard = undefined; tell(); sync(); }, install: (id, d) => {
    if (working() && id !== picks.vehicle) return note('That engine is for another car. Build one for the car you are in.');
    const { engine: _, idle: _i, nitro, ...left } = tuned[id]?.more ?? {}, rest = nitro && d.fuel === 'diesel' ? { ...left, nitro } : left; /* The workshop took idle and nitrous over; a diesel keeps the bottle from the garage. */ tuned[id] = { ...tuned[id], more: cleaned(vehicleOf(id), { ...rest, own: d }) }; try { localStorage.setItem('tuning', JSON.stringify(tuned)); } catch { /* private window */ }
    const other = picks.vehicle !== id; if (picks.handling !== 'realistic') pick('handling', 'realistic'); if (other) pick('vehicle', id); if (!preset.drive || race) choose(PRESETS.findIndex(p => p.drive)); else if (!other) crash(); sendTuning(); showTuning();
  } });
  /** In the career that is done in the garage, and one drives there. */
  const toGarage = (engine = false) => { if (menu.open) menu.close(); career!.tune(engine); };
  const openWorkshop = () => { if (working() && !career!.fits) return toGarage(true); if (replay) leave(); if (menu.open) menu.close(); if (tune.open) tune.close(); release(); sound.hush(); send({ type: 'rate', rate: 0 }); workshop!.enter(picks.vehicle); };
  for (const b of document.querySelectorAll<HTMLElement>('.worksOpen')) b.onclick = openWorkshop;
  const openTune = () => { if (tune.open) return tune.close(); if (working() && !career!.fits) return toGarage(); if (!preset.drive) choose(0); if (menu.open) menu.close(); showTuning(); tune.show(); document.body.classList.add('tuning'); (document.activeElement as HTMLElement)?.blur(); }; tune.addEventListener('close', () => document.body.classList.remove('tuning')); tune.addEventListener('close', () => { if (!workshop?.open) career?.leaveParts(); });
  tune.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b && e.detail) b.blur(); }); // else Space, the handbrake, would press it again
  $('tuneClose').onclick = () => tune.close(); tune.addEventListener('close', () => { if (seeThrough) { seeThrough = false; setView('body'); scene.openHood(false); } scene.endSide(); sync(); });
  for (const b of document.querySelectorAll<HTMLElement>('.tuneOpen')) b.onclick = openTune;
  // Cars the player keeps.
  const saved = new SavedCars({
    button, ready: () => tell(), now: () => { const { more, ...rest } = tuned[picks.vehicle] ?? {}; return { vehicle: picks.vehicle, tuning: { ...rest, more }, style: styles[picks.vehicle] ?? {} }; },
    load: c => {
      const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } }, v = c.vehicle; if (Object.keys(c.tuning).length) tuned[v] = structuredClone(c.tuning); else delete tuned[v]; styles[v] = Object.keys(c.style).length ? { ...c.style } : undefined;
      picks.vehicle = v; if (Object.keys(c.tuning).length) picks.handling = 'realistic'; keep('tuning', JSON.stringify(tuned)); keep('style', JSON.stringify(styles)); keep('vehicle', v); keep('handling', picks.handling); restart = false;
      if (tune.open) showTuning(); if ((!preset.drive || race || drag) && !derby && !duo?.role) choose(0); else changed(); sendTuning(); sync(); note(`${c.name} is ready.`);
    },
  });
  for (const b of document.querySelectorAll<HTMLElement>('.savedOpen')) b.onclick = () => { if (working()) { if (menu.open) menu.close(); return career!.open('cars'); } if (replay) leave(); if (menu.open) menu.close(); release(); sound.hush(); saved.open(); };
  // The forces on the car.
  const cells = new Map<string, HTMLElement>();
  for (const [id, name] of [['load', 'Load, kN'], ['grip', 'Grip force, kN'], ['slip', 'Slip, %'], ['angle', 'Slip angle, °'], ['speed', 'Wheel speed, km/h'], ['travel', 'Spring pressed in, mm'], ['heat', 'Brake disc, °C']]) {
    const row = $('forces').querySelector('tbody')!.insertRow(), th = document.createElement('th'); th.textContent = name; row.append(th);
    for (let k = 0; k < 4; k++) cells.set(id + k, row.insertCell());
  }
  for (const [id, name] of [['gLong', 'Speeding up, g'], ['gSide', 'Sideways, g'], ['roll', 'Roll, °'], ['pitch', 'Pitch, °'], ['yaw', 'Turning, °/s'], ['drift', 'Sliding, °']]) {
    const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = name; dd.textContent = '0'; d.append(dt, dd); $('forces').querySelector('dl')!.append(d); cells.set(id, dd);
  }
  const blows = new Map<string, HTMLElement>([['when', $('impactWhen')]]);
  for (const [id, name] of [['now', 'Now, kN'], ['most', 'Hardest, kN']]) {
    const row = $('impact').querySelector('tbody')!.insertRow(), th = document.createElement('th'); th.textContent = name; row.append(th);
    SIDES.forEach((_, k) => blows.set(id + k, row.insertCell()));
  }
  $('impact').querySelector('thead tr')!.append(...SIDES.map(s => { const th = document.createElement('th'); th.textContent = s; return th; }));
  for (const [id, name] of [['gNow', 'Now, g'], ['gMost', 'Hardest, g'], ['knMost', 'Hardest, kN'], ['change', 'Speed change, km/h'], ['lasted', 'Lasted, ms'], ['hits', 'Hits']]) {
    const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = name; dd.textContent = '0'; d.append(dt, dd); $('impact').querySelector('dl')!.append(d); blows.set(id, dd);
  }
  const small = matchMedia('(max-width:640px)'); // room for one of the two windows
  const alone = () => { if (small.matches) forces = impact = crew.seen = false; };
  const showForces = (on: boolean) => { alone(); forces = on; sync(); }, showImpact = (on: boolean) => { alone(); impact = on; sync(); }, showDummies = (on: boolean) => { alone(); crew.seen = on; sync(); };
  $('dummiesOn').onclick = () => showDummies(!crew.seen);
  $('forcesOn').onclick = () => showForces(!forces); $('impactOn').onclick = () => showImpact(!impact);
  const seats = $<HTMLSelectElement>('whichDummy'), scores = LIMITS.map((l, k) => {
    const row = $('dummies').querySelector('tbody')!.insertRow(), th = document.createElement('th'), first = LIMITS[k - 1]?.part !== l.part; th.textContent = `${l.part}: ${l.name}${l.unit ? ', ' + l.unit : ''}`; row.className = first ? 'first' : ''; row.append(th);
    const value = row.insertCell(); row.insertCell().textContent = l.us === undefined ? '–' : String(l.us); row.insertCell().textContent = l.un === undefined ? '–' : String(l.un);
    const i = document.createElement('i'), b = document.createElement('b'); i.append(b); row.insertCell().append(i); return { row, value, b, l, least: Math.min(l.us ?? Infinity, l.un ?? Infinity) };
  });
  seats.onchange = () => { crew.which = Number(seats.value); seats.blur(); if (snaps.length) writeDummy(replay?.shown?.m.s ?? snaps.at(-1)!); };
  let listed = '';
  const writeDummy = (s: Snapshot) => {
    const d = s.dummies, n = (d?.length ?? 0) / EACH, inCars = (s.aboard ?? []).flatMap((c, k) => Array.from({ length: c }, (_, i) => `${s.aboard!.length > 1 ? `${preset.cars ? COLORS[preset.cars[k].paint][0] : k ? 'Blue' : dressed()?.color ? 'Your' : 'Red'} car: ` : ''}${seatName(vehicles[k] ?? '', i)}`)).map(t => t[0].toUpperCase() + t.slice(1)), names = [...inCars, ...Array.from({ length: n - inCars.length }, (_, i) => `Standing${n - inCars.length > 1 ? ` ${i + 1}` : ''}`)], key = names.join();
    if (key !== listed) { listed = key; crew.which = inCars.length < n ? inCars.length : Math.min(crew.which, Math.max(0, n - 1)); seats.replaceChildren(...names.map((t, i) => new Option(t, String(i)))); seats.value = String(crew.which); }
    $('dummies').querySelector('table')!.hidden = seats.hidden = !n;
    if (!n) return say('dummySays', vehicles.every(v => v === 'tank') ? 'Nobody sits in the tank.' : 'No dummies here. Turn them on in the panel.');
    const o = crew.which * EACH; let over = 0; const most = new Map<string, [number, HTMLElement]>();
    for (const { row, value, b, l, least } of scores) { const v = valueOf(d!, o, l), text = v.toFixed(l.digits), share = v / least; if (value.textContent !== text) value.textContent = text; b.style.width = `${Math.min(100, share * 100).toFixed(0)}%`; row.classList.toggle('over', share > 1); row.classList.toggle('near', share > 0.8 && share <= 1); over += +(share > 1); if (share >= (most.get(l.part)?.[0] ?? 0)) most.set(l.part, [share, row]); }
    for (const { row, l } of scores) row.classList.toggle('most', most.get(l.part)?.[1] === row); // small screens show only these
    let hit = s.stats.impactTime; for (let k = 0, from = 0; k < (s.aboard?.length ?? 0); from += s.aboard![k++]) if (s.cars && crew.which >= from && crew.which < from + s.aboard![k]) hit = s.cars[k].hitAt;
    const r = (k: keyof typeof R) => d![o + READ + R[k]]; const after = (t: number) => (hit >= 0 && t >= hit ? ` ${((t - hit) * 1000).toFixed(0)} ms after the hit` : '');
    say('dummySays', [over ? `Over ${over} of ${LIMITS.length} limits.` : 'Within all limits.', r('fired') >= 0 && `Airbag fired${after(r('fired'))}.`, r('side') >= 0 && `Side airbags fired${after(r('side'))}.`, r('belt') > 300 && `Belt pulled with up to ${(r('belt') / 1000).toFixed(1)} kN.`, r('thrown') > 0 && 'Thrown out of the car.'].filter(Boolean).join(' '));
  };
  // Who sits in the cars.
  const box = document.querySelector<HTMLElement>('.crew')!, [manning, belting, bagging, siding] = ['.crewOn', '.crewBelts', '.crewBags', '.crewSides'].map(c => box.querySelector<HTMLInputElement>(c)!), many = box.querySelector<HTMLSelectElement>('.crewCount')!;
  many.append(...Array.from({ length: MOST_RIDERS }, (_, i) => new Option(['1, the driver', '2, both front seats', '3', '4', '5, every seat'][i], String(i + 1))));
  const crewed = () => { try { localStorage.setItem('dummies', JSON.stringify({ on: crew.on, ...crew.riders })); } catch { /* private window */ } if (planner.editing) sync(); else crash(); };
  manning.onchange = () => { crew.on[preset.id] = manning.checked; crewed(); }; belting.onchange = () => { crew.riders.belts = belting.checked; crewed(); }; bagging.onchange = () => { crew.riders.bags = bagging.checked; crewed(); }; siding.onchange = () => { crew.riders.sides = siding.checked; crewed(); };
  many.onchange = () => { crew.riders.count = Number(many.value); many.blur(); crewed(); };
  const showCrew = () => { manning.checked = manned(); manning.nextElementSibling!.textContent = preset.center ? 'In the cars of the test center' : preset.drive ? 'In your car on this map' : 'In the cars of this test'; belting.checked = crew.riders.belts; bagging.checked = crew.riders.bags; siding.checked = !!crew.riders.sides; many.value = String(crew.riders.count); box.classList.toggle('off', !manned()); };
  let traffic = 60;
  try { const n = Number(localStorage.getItem('traffic') ?? NaN); if (n >= 0 && n <= MOST) traffic = n; } catch { /* private window */ }
  const sliders = document.querySelectorAll<HTMLInputElement>('.traffic input[type=range]');
  const setTraffic = (n: number, tell = true) => {
    traffic = n;
    for (const s of sliders) { s.value = String(n); s.setAttribute('aria-valuetext', inWords(n)); s.closest('.traffic')!.querySelector('output')!.textContent = inWords(n); }
    if (!tell) return;
    send({ type: 'traffic', count: n }); try { localStorage.setItem('traffic', String(n)); } catch { /* private window */ }
  };
  const inWords = (n: number) => (n ? `${n} cars` : 'None');
  for (const s of sliders) { s.oninput = () => setTraffic(Number(s.value), false); s.onchange = () => setTraffic(Number(s.value)); }
  setTraffic(traffic);
  // Which kinds of vehicles drive in it. The world is built anew for others, so that waits until the menu is closed, or for a moment after the last tick.
  kinds = storedKinds(); let soon = 0;
  const showKinds = () => { for (const d of document.querySelectorAll('.kinds')) { d.querySelector('output')!.textContent = kinds.length === KINDS.length ? 'All' : kinds.length > 2 ? `${kinds.length} of ${KINDS.length}` : kinds.map(k => vehicleOf(KINDS[k]).name).join(', '); d.querySelectorAll<HTMLInputElement>('input').forEach((o, k) => { o.checked = kinds.includes(k); }); d.querySelectorAll<HTMLElement>('button').forEach((b, k) => b.setAttribute('aria-pressed', String((k ? KINDS.map((_, i) => i) : USUAL).join() === kinds.join()))); } };
  const setKinds = (list: number[]) => { if (duo?.role === 'guest') { showKinds(); return note('The host chooses which vehicles drive.'); } if (list.length) kinds = cleanMix(list); showKinds(); try { localStorage.setItem('trafficKinds', JSON.stringify(kinds.map(k => KINDS[k]))); } catch { /* private window */ } clearTimeout(soon); soon = window.setTimeout(recast, 1100); }; // the last one stays
  for (const d of document.querySelectorAll('.kinds')) {
    const set = d.querySelector('.set')!, list = d.querySelector('div:last-child')!; [USUAL, KINDS.map((_, k) => k)].forEach((all, k) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = k ? 'All of them' : 'The usual ones'; b.onclick = () => setKinds(all); set.append(b); });
    KINDS.forEach((id, k) => { const l = document.createElement('label'), o = document.createElement('input'); l.className = 'check'; o.type = 'checkbox'; o.value = id; o.onchange = () => setKinds(o.checked ? [...kinds, k] : kinds.filter(q => q !== k)); l.append(o, ` ${vehicleOf(id).name}`); list.append(l); });
  }
  showKinds();
  // How hard the foot brake slows the car, in percent of standard.
  let brakes = 100; try { const n = Number(localStorage.getItem('brakes') ?? NaN); if (n >= 25 && n <= 200) brakes = n; } catch { /* private window */ }
  const stops = document.querySelectorAll<HTMLInputElement>('.brakes input');
  const setBrakes = (n: number) => {
    brakes = n; const says = n === 100 ? '100%, standard' : `${n}%`;
    for (const s of stops) { s.value = String(n); s.setAttribute('aria-valuetext', says); s.closest('.brakes')!.querySelector('output')!.textContent = says; }
    send({ type: 'brakes', power: n / 100 }); try { localStorage.setItem('brakes', String(n)); } catch { /* private window */ }
  };
  for (const s of stops) s.oninput = () => setBrakes(Number(s.value));
  setBrakes(brakes);
  let cops = true; try { cops = localStorage.getItem('police') !== 'off'; } catch { /* private window */ }
  const switches = document.querySelectorAll<HTMLInputElement>('.cops');
  const setCops = (on: boolean) => { cops = on; for (const s of switches) s.checked = on; send({ type: 'police', on }); try { localStorage.setItem('police', on ? 'on' : 'off'); } catch { /* private window */ } };
  for (const s of switches) s.onchange = () => setCops(s.checked);
  setCops(cops);
  let breakdowns = true; try { breakdowns = localStorage.getItem('breakdowns') !== 'off'; } catch { /* private window */ }
  const lasting = document.querySelectorAll<HTMLInputElement>('.breakdowns');
  const setBreakdowns = (on: boolean) => { breakdowns = on; for (const s of lasting) s.checked = on; send({ type: 'breakdowns', on }); try { localStorage.setItem('breakdowns', on ? 'on' : 'off'); } catch { /* private window */ } };
  for (const s of lasting) s.onchange = () => setBreakdowns(s.checked);
  setBreakdowns(breakdowns); $('faultsFix').onclick = () => fix();
  const gauge = new FuelPanel(send), spotted = new Map<Land, { x: number; y: number; name: string; sort: Sort }[]>(), stationsOf = new Map<Land, Stations>(), stations = () => { const l = lands[here()]; if (!preset.park || preset.race || !l) return; let s = stationsOf.get(l); if (!s) stationsOf.set(l, s = new Stations(l)); return s; };
  // How many of the others are real cars at once, those that can crash and bend. The rest glide along.
  const heaps = $<HTMLInputElement>('wreckCount'), easing = $<HTMLInputElement>('wreckEase'); heaps.min = String(REALS.least); heaps.max = String(REALS.most); heaps.value = String(REAL); easing.checked = true;
  try { const w = JSON.parse(localStorage.getItem('wrecks') ?? '{}'); if (typeof w?.count === 'number' && w.count >= REALS.least && w.count <= REALS.most) heaps.value = String(w.count); easing.checked = w?.ease !== false; } catch { /* private window, or not ours */ }
  const showWrecks = () => { const n = Number(heaps.value); $('wreckOut').textContent = `${n}${n === REAL ? ' (normal)' : ''}`; heaps.setAttribute('aria-valuetext', `${n} cars`); $('wreckSays').textContent = `${n < REAL ? 'Easier for the processor. In a big pile-up you may drive right through a car when all the real ones are in use.' : n > REAL ? 'For big pile-ups. Needs a fast processor with several cores.' : 'Suits most computers.'} ${easing.checked ? '' : 'If it gets too much, time runs slower instead.'}`; };
  const setWrecks = () => { showWrecks(); send({ type: 'wrecks', count: Number(heaps.value), ease: easing.checked }); try { localStorage.setItem('wrecks', JSON.stringify({ count: Number(heaps.value), ease: easing.checked })); } catch { /* private window */ } };
  heaps.oninput = showWrecks; heaps.onchange = setWrecks; easing.onchange = setWrecks; setWrecks();
  const setDetail = (d: Detail) => { detail = d; try { localStorage.setItem('detail', d); } catch { /* private window */ } if (planner.editing) sync(); else crash(); };
  $('detail').append(...(['auto', 'fine', 'basic'] as Detail[]).map(d => button({ auto: 'Auto', fine: 'Fine', basic: 'Basic' }[d], () => setDetail(d), d)));
  const builds = document.querySelectorAll<HTMLElement>('.structure');
  const showStructure = () => {
    for (const b of document.querySelectorAll('.structure button')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === structure));
    for (const p of document.querySelectorAll('.structureAbout')) p.textContent = STRUCTURES[structure].about + (isHeavy(picks.vehicle) || picks.vehicle === 'tank' ? ` The ${vehicleOf(picks.vehicle).name.toLowerCase()} has only one structure, so this changes the other cars only.` : '');
  };
  const setStructure = (s: Structure) => { structure = s; showStructure(); try { localStorage.setItem('structure', s); } catch { /* private window */ } if (planner.editing) sync(); else crash(); };
  for (const g of builds) g.append(...(Object.keys(STRUCTURES) as Structure[]).map(s => button(STRUCTURES[s].name, () => setStructure(s), s)));
  showStructure();
  $('test').onclick = () => {
    $('result').textContent = 'Testing for about two seconds';
    setTimeout(() => { // let that text appear first
      const t = scene.measure(), load = snaps.at(-1)?.load ?? 0, ms = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)} ms`;
      const help = scene.noCard ? 'The browser does not use a graphics card: turning on hardware acceleration will help most.' : t.simple < t.now * 0.8 ? 'Simple graphics will help.' : 'A smaller window will help.';
      const why = load > 0.8 ? 'The physics is the bottleneck: the processor is too slow or busy.' + (build === 'nodes' || build === 'both' ? ' The car structure with more nodes needs the most: choose another one.' : build === 'basic' ? '' : structure === 'current' ? ' Basic crash detail will help.' : '')
        : t.now < 12 ? 'The graphics are fast enough. If it stutters, something else is using this computer.'
        : t.quarter < t.now * 0.6 ? 'The graphics are the bottleneck, mainly the number of pixels. ' + help
        : 'The graphics are the bottleneck, mainly the detail. ' + help;
      $('result').textContent = `${why} One picture takes ${ms(t.now)} to draw (60 a second need less than 16), ${ms(t.quarter)} with a quarter of the pixels, ${ms(t.simple)} with simple graphics. Physics ${(load * 100).toFixed(0)}%. ${innerWidth} × ${innerHeight} at ${devicePixelRatio}.`;
    }, 100);
  };
  $('crash').onclick = () => { $('crash').blur(); if (planner.editing) crash(); else fix(); };
  const slide = $<HTMLInputElement>('tapeSlide'), speeds = $<HTMLSelectElement>('tapeSpeed');
  speeds.append(...RATES.map(r => new Option(rateName(r), String(r)))); speeds.onchange = () => { setRate(Number(speeds.value)); speeds.blur(); };
  slide.oninput = () => seek(tape.start + Number(slide.value) * tape.length); slide.onchange = () => slide.blur();
  $('replay').onclick = watch; $('tapeClose').onclick = leave; $('tapePlay').onclick = play; $('tapeBack').onclick = () => nudge(-1); $('tapeOn').onclick = () => nudge(1);
  $('pause').onclick = pause;
  $('change').onclick = () => edit(); $('build').onclick = () => { $('build').blur(); openSite(); };
  $('stabilizer').onclick = () => { stabilize(!stable); $('stabilizer').blur(); }; $('mouseAim').onclick = () => { setMousing(!mousing); $('mouseAim').blur(); }; $('zoom').onclick = () => { zoom(0); $('zoom').blur(); };
  $('shell').onclick = () => { arm(1 - kind); $('shell').blur(); };
  $('camera').onclick = () => { scene.switchCamera(); showFlying(); };
  $('cameras').append(...SEATS.map(p => button({ chase: 'Behind', seat: 'Driver’s seat', hood: 'Hood', free: 'Free' }[p], () => { scene.setCamera(p); showFlying(); }, p)));
  $('fly').onclick = () => setFlying(!scene.flying);
  auto.onchange = () => send({ type: 'autoSlow', on: auto.checked && !preset.drive });
  speed.oninput = sync;
  speed.onchange = () => crash();
  addEventListener('keydown', e => {
    if (e.key === 'F2' && !e.repeat) { e.preventDefault(); return meter(!metered); }
    if (e.key === 'F1') { e.preventDefault(); if (!e.repeat && !atlas.open) openGuide(); return; }
    if (atlas.open) return atlas.key(e);
    const typing = (e.target as HTMLElement).matches?.('input:not([type=range],[type=checkbox]),select'), sliding = (e.target as HTMLElement).matches?.('input[type=range]') && /^(Arrow|Page|Home|End)/.test(e.key);
    if (typing || sliding && !replay) return;
    if (replay && !menu.open && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, onButton = (e.target as HTMLElement).matches?.('button');
      if (way) { e.preventDefault(); return nudge(way); }
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); return seek(e.key === 'Home' ? tape.start : tape.end); }
      if (!e.repeat && ((e.key === ' ' && !onButton) || e.key.toLowerCase() === 'p')) { e.preventDefault(); return play(); }
      if (!e.repeat && e.key === 'Escape') { e.preventDefault(); return leave(); }
    }
    if (planner.editing && !menu.open && planner.key(e)) return e.preventDefault();
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; // held down, a key counts once
    if (e.key === '?') { e.preventDefault(); return openGuide(); }
    const plus = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd'; if (planner.editing && planner.site && !document.querySelector('dialog[open]')) { // the keys for driving mean nothing here
      if (plus || (e.key === 'Enter' && !(e.target as HTMLElement).matches?.('button')) || e.key.toLowerCase() === 'r') { e.preventDefault(); return crash(); } if (e.key.toLowerCase() === 'c') return planner.tilt(); if (!/^[nmx\d]$|^Escape$/i.test(e.key)) return;
    }
    if (plus && !armed() && !document.querySelector('dialog[open]') && canBuild()) { e.preventDefault(); return openSite(); }
    if (e.key === 'Enter' && preset.center && !menu.open && !(e.target as HTMLElement).matches?.('button')) return planner.editing ? crash() : edit();
    if (e.key === 'Enter' && canCable() && !document.querySelector('dialog[open]') && !(e.target as HTMLElement).matches?.('button,select,input')) { e.preventDefault(); return cableKey(); }
    if (e.key === 'Escape' && cable.aiming) { e.preventDefault(); return aimCable(false); }
    const k = e.key.toLowerCase(), i = Number(k); // 0 is free drive
    if (working() && (/^\d$/.test(k) && !(onShift() && (k === '1' || k === '2')) || k === 'n' || k === 'x' || k === 'h' || k === 'j')) { if (k === 'n') career!.open(); else if (k === 'j') career!.open('work'); else if (k === 'x' && !replay) career!.visit(); }
    else if ((hunt || onShift()) && (k === '1' || k === '2')) { if (patrolling() && !replay) send({ type: 'backup', what: k === '1' ? 'block' : 'spike' }); }
    else if (/^\d$/.test(k) && PRESETS[i]) choose(i);
    else if (k === 'r') { if (derby && snaps.at(-1)?.derby?.phase === 'run' && snaps.at(-1)!.derby!.cars[+(duo?.role === 'guest')].out === undefined) note('No repairs in the derby. The button in the panel starts a new one.'); else fix(); }
    else if (k === 'n') choose(PRESETS.findIndex(p => p.id === (preset.id === 'park' ? 'city' : 'park')));
    else if (k === 'l' && towing1()) void rigs().couple();
    else if (k === 'u' && towing1() && !pierced.cars.size) void rigs().ramps();
    else if (k === 'x' && !working() && !$('visit').hidden && document.body.classList.contains('rigging')) $('visitGo').click();
    else if (k === 'x') choose(PRESETS.findIndex(p => p.center));
    else if (k === 'p') pause();
    else if (k === 't') setRate(RATES[(RATES.indexOf(replay ? replay.speed : rate) + 1) % RATES.length]);
    else if (k === 'b') setView(view === 'body' ? 'both' : view === 'both' ? 'beams' : 'body');
    else if (k === 'c') { if (planner.editing) planner.tilt(); else { scene.switchCamera(); showFlying(); } }
    else if (k === 'k' && !menu.open) watch();
    else if (k === 'z' && (preset.park || replay)) setFlying(!scene.flying);
    else if (k === 'j' && (pierced.cars.size || scene.flying)) seeHits();
    else if (k === 'u') markHoles();
    else if (k === 'm') { if (e.shiftKey) openAtlas(); else mute(); }
    else if (k === 'v') setSteering(STEERINGS[(STEERINGS.indexOf(steering) + 1) % STEERINGS.length]);
    else if (k === 'h' && preset.drive) pick('handling', picks.handling === 'easy' ? 'realistic' : 'easy');
    else if (k === 'g' && hunt) note(hunt.role === 'crash' ? 'The garage is closed during a crash challenge.' : 'The garage is closed during the chase.');
    else if (k === 'g' && preset.drive) openTune();
    else if (k === 'escape' && tune.open) { e.preventDefault(); tune.close(); }
    else if (k === 'f' && !replay && gauge.press()) { /* beside a gas pump */ }
    else if (k === 'f' && preset.drive) showForces(!forces);
    else if (k === 'i' && !planner.editing) showImpact(!impact);
    else if (k === 'y' && !planner.editing) showDummies(!crew.seen);
    else if (k === 'e' && armed() && !scene.flying && !replay) arm(1 - kind);
    else if (k === 'q' && armed() && !scene.flying && !replay) zoom(0);
    else if ((k === '+' || k === '=' || k === '-') && armed() && !scene.flying && !replay) zoom(k === '-' ? -1 : 1);
    else if (k === 'l' && armed() && !replay) stabilize(!stable);
    else if (k === 'o' && armed() && !replay) setMousing(!mousing);
    else if (k === 'o' && (hosing() || patrolling()) && !replay) flash();
    else if (k === 'o' && hasDoors()) pressDoors();
    else if (e.code === 'BracketLeft' && axles().tail && !replay && !planner.editing) { e.preventDefault(); nextTail(); }
    else if (e.code === 'Semicolon' && axles().low && !replay && !planner.editing) { e.preventDefault(); shiftRange(); }
    else if (k === 'escape' && aim.on && !menu.open) { e.preventDefault(); letAim(); }
    else if (canBlink() && !scene.flying && (k === 'q' || k === 'e') && !shiftsSelf()) blink(k === 'q' ? 1 : 2);
    else if (canBlink() && (e.code === 'Slash' || !cable.held && (e.code === 'Comma' || e.code === 'Period'))) { e.preventDefault(); blink(e.code === 'Slash' ? 3 : e.code === 'Comma' ? 1 : 2); } // some browsers search with the slash
    else if ((k === 'e' || k === 'q') && preset.drive && !scene.flying && !replay) send({ type: 'shift', up: k === 'e' ? 1 : -1 });
    else if (k === 'tab' && face.look === 'new' && !e.shiftKey && !document.querySelector('dialog[open]') && [document.body, view3d].includes(document.activeElement as HTMLElement)) { e.preventDefault(); face.slide(undefined, true); }
    else if (k === 'escape' && !document.querySelector('dialog[open]') && !e.repeat) { e.preventDefault(); if (face.panel && document.querySelector('aside')!.contains(document.activeElement)) face.slide(false); else openMenu(); }
  });

  // The cable: first the driver points at something, then a click hooks it on. While it holds, the winch reels it in or lets it out.
  const cable = { aiming: false, x: -1, y: -1, sent: 0, sentAt: '', way: 0, held: false, told: 0, run: -1, mine: false, down: undefined as [number, number] | undefined };
  const canCable = () => !!preset.drive && !race && !drag && !derby && !replay && !planner.editing, cableNow = () => snaps.at(-1)?.cables?.[0];
  const pull = (way: number) => { if (way !== cable.way && (way === 0 || cable.held)) { cable.way = way; send({ type: 'cable', does: 'reel', way }); for (const b of document.querySelectorAll<HTMLElement>('[data-reel]')) b.classList.toggle('on', Number(b.dataset.reel) === way); } };
  const aimCable = (on: boolean) => { if (on === cable.aiming) return; cable.aiming = on; cable.x = cable.y = -1; cable.sentAt = ''; if (on) letAim(); else send({ type: 'cable', does: 'blind' }); document.body.classList.toggle('hooking', on); showCable(); };
  const cableKey = () => { if (!canCable()) return; if (cable.held) { cable.mine = true; pull(0); send({ type: 'cable', does: 'drop' }); } else if (cable.aiming) send({ type: 'cable', does: 'nearest' }); else aimCable(true); };
  const hookAt = (x: number, y: number) => send({ type: 'cable', does: 'hook', ...scene.lineAt(x, y) });
  /** Once per picture. */
  const showCable = () => {
    const c = canCable() ? cableNow() : undefined, now = performance.now(); if (!canCable() && cable.aiming) return aimCable(false);
    if (cable.run !== run) { cable.run = run; cable.told = c?.told ?? 0; cable.held = false; cable.way = 0; pull(0); }
    if (c && c.told !== cable.told) { cable.told = c.told; if (c.says) note(c.says); }
    if (!!c?.held !== cable.held && c) { cable.held = c.held; if (c.held) { aimCable(false); cable.mine = false; } else { pull(0); if (!cable.mine) { note(c.snapped >= 0 ? 'The cable has snapped.' : 'The cable has come off.'); if (c.snapped >= 0) safely(() => sound.bang()); } } } else if (!c && cable.held) { cable.held = false; }
    document.body.dataset.cable = cable.aiming ? 'aiming' : c?.held ? 'held' : ''; $('cable').hidden = !(cable.aiming || c?.held); const ring = $('cableAt'), seen = cable.aiming ? c?.seen : undefined, at = seen && scene.spotOf(seen.at); ring.hidden = !at;
    if (seen && at) { ring.style.transform = `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px)`; ring.classList.toggle('far', !seen.ok); ring.classList.toggle('left', at[0] > view3d.clientWidth * 0.6); say('cableSees', `${seen.name}, ${seen.far.toFixed(0)} m${seen.ok ? '' : ': too far'}`); }
    if (cable.aiming && cable.x >= 0 && now - cable.sent > 90) { const l = scene.lineAt(cable.x, cable.y), text = [...l.from, ...l.to].map(v => v.toFixed(1)).join(); if (text !== cable.sentAt) { cable.sentAt = text; cable.sent = now; send({ type: 'cable', does: 'look', ...l }); } }
    $('cableHeld').hidden = cable.aiming; $('cableAim').hidden = !cable.aiming; $('cableOn').textContent = cable.held ? 'Let go of the cable' : cable.aiming ? 'Hook to the nearest' : 'Hook on the cable';
    if (c?.held) { say('cableName', c.name); say('cableLong', `${c.length.toFixed(1)} m`); say('cablePull', `${(c.pull / 9810).toFixed(1)} t`); const share = Math.min(1, c.pull / c.strength); $('cableBar').style.width = `${(share * 100).toFixed(0)}%`; $('cableBar').style.background = share > 0.7 ? 'var(--red)' : ''; say('cableSays', c.stalled ? 'The winch cannot pull any harder.' : share > 0.7 ? 'It is about to snap.' : vehicles[0] === 'towtruck' && !race && c.b[2] < c.a[2] - 0.8 && Math.hypot(c.a[0] - c.b[0], c.a[1] - c.b[1]) < 14 && c.length > 1.2 ? 'Reel it in all the way: the boom lifts the car.' : ''); }
  };
  $('cableOn').onclick = $('cableDrop').onclick = () => { ($('cableOn') as HTMLElement).blur(); $('cableDrop').blur(); cableKey(); }; $('cableNear').onclick = () => { $('cableNear').blur(); cableKey(); }; $('cableStop').onclick = () => aimCable(false);
  for (const b of document.querySelectorAll<HTMLElement>('[data-reel]')) { const way = Number(b.dataset.reel); b.onpointerdown = e => { b.setPointerCapture(e.pointerId); pull(way); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => pull(0); b.oncontextmenu = e => e.preventDefault(); b.onkeydown = e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.stopPropagation(); pull(way); } }; b.onkeyup = () => pull(0); }
  $('view').addEventListener('pointermove', e => { if (cable.aiming) { cable.x = e.offsetX; cable.y = e.offsetY; } }, { capture: true });
  $('view').addEventListener('pointerdown', e => { if (!cable.aiming || e.button) return; cable.x = e.offsetX; cable.y = e.offsetY; cable.down = [e.clientX, e.clientY]; }, { capture: true }); // a drag still looks around
  $('view').addEventListener('pointerup', e => { const d = cable.down; cable.down = undefined; if (cable.aiming && d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) < 8) hookAt(e.offsetX, e.offsetY); if (d) $('view').blur(); }, { capture: true });

  // Driving: held keys and held on-screen pedals feed the same controls.
  const KEYS: Record<string, keyof typeof held> = {
    KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand', ShiftLeft: 'boost', ShiftRight: 'boost', KeyL: 'boost',
  };
  const AIMS: typeof KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'port', ArrowRight: 'starboard', Space: 'fire' }; // in a tank they have another job
  const TAILS: typeof KEYS = { ArrowLeft: 'tailL', ArrowRight: 'tailR' }; // while the rear wheels are steered by hand
  const held = { tailL: false, tailR: false, gas: false, brake: false, left: false, right: false, hand: false, boost: false, up: false, down: false, port: false, starboard: false, fire: false };
  /** Whether the player sits in a tank. */
  const armed = () => !!preset.drive && !!cars[0].tank;
  const view3d = $('view');
  let kind = 0, pointing = 0, pointedAt = 0, gunSent = ''; // the shell, and for how long the turret has been turning
  const arm = (k: number) => { kind = k; showShell(); marked = ''; };
  let stable = true; try { stable = localStorage.getItem('stabilizer') !== 'off'; } catch { /* private window */ }
  const stabilize = (on: boolean) => { stable = on; try { localStorage.setItem('stabilizer', on ? 'on' : 'off'); } catch { /* private window */ } point(performance.now()); sync(); };
  /** The sight's next magnification; from another camera, first of all the sight. `way` 0: on to the next, and from the last back to the first. */
  const zoom = (way: number) => {
    if (!scene.seated) { if (way >= 0) { scene.setCamera('seat'); showFlying(); } return; }
    if (aim.on && way < 0 && scene.zoom === ZOOMS[0]) { scene.setCamera('chase'); return showFlying(); } // and back out of it with the wheel
    const i = ZOOMS.indexOf(scene.zoom as typeof ZOOMS[number]) + (way || 1); scene.zoom = ZOOMS[way ? Math.max(0, Math.min(ZOOMS.length - 1, i)) : i % ZOOMS.length]; sync();
  };
  /** Marks for the range in the sight: this far below the line of the barrel the shell comes down. */
  let marked = '';
  const markSight = () => {
    if (!armed() || !scene.seated) return;
    const high = $('sight').clientHeight, now = `${kind} ${high} ${scene.magnified.toFixed(2)}`; if (now === marked) return; marked = now;
    const pixels = (a: number) => Math.tan(a) / Math.tan(sightAngle(scene.magnified) * Math.PI / 360) * high / 2; let last = 0;
    $('ladder').replaceChildren(...[500, 1000, 1500, 2000, 2500, 3000].flatMap(m => { const y = pixels(drop(kind, m)); if (y - last < 15 || y > high * 0.42) return []; last = y; const i = document.createElement('i'); i.style.top = `${y.toFixed(1)}px`; i.textContent = String(m); return [i]; }));
    say('sightZoom', `${Math.round(scene.magnified * 10) / 10}×`);
  };
  const showShell = () => { $('shell').textContent = SHELLS[kind]; $('shell').setAttribute('aria-label', `Shell: ${SHELLS[kind]}. Press for the other kind (E)`); };
  showShell();
  // The mouse aims: a click on the picture catches it, then it moves a mark that turret and gun follow. Where a page may not catch the mouse, it works while it is over the picture.
  let mousing = true; try { mousing = localStorage.getItem('aiming') !== 'keys'; } catch { /* private window */ }
  const aim = { on: false, locked: false, edge: 0, run: -1, caught: 0, at: undefined as { way: number; up: number } | undefined }, canAim = () => armed() && !cable.aiming && mousing && !replay && !scene.flying && !menu.open && scene.camera1 !== 'free';
  const letAim = () => { if (!aim.on) return; aim.on = false; aim.at = scene.wanted = undefined; aim.edge = 0; held.fire = false; document.body.classList.remove('aiming'); if (document.pointerLockElement) document.exitPointerLock(); point(performance.now()); sync(); };
  const catchMouse = () => {
    aim.on = true; aim.run = -1; document.body.classList.add('aiming'); (document.activeElement as HTMLElement)?.blur(); sync();
    try { (view3d.requestPointerLock() as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* not allowed here: it stays a pointer */ }
  };
  const setMousing = (on: boolean) => { mousing = on; try { localStorage.setItem('aiming', on ? 'mouse' : 'keys'); } catch { /* private window */ } if (!on) letAim(); sync(); };
  document.addEventListener('pointerlockchange', () => { const now = !!document.pointerLockElement; if (aim.locked && !now) letAim(); aim.locked = now; aim.edge = 0; aim.caught = performance.now(); });
  /** Moves the mark, by angles; the gun can be a good way behind, but never more than half a turn. */
  const moveAim = (left: number, up: number) => {
    const t = snaps.at(-1)?.tanks?.[0]; if (!aim.at || !t) return;
    const ahead = Math.atan2(Math.sin(aim.at.way + left - t[T.bearing]), Math.cos(aim.at.way + left - t[T.bearing])); if (Math.abs(ahead) < 2.8 || Math.abs(left) < 1e-9) aim.at.way += left;
    aim.at.up = Math.max(-0.15, Math.min(0.4, aim.at.up + up));
  };
  /** Once per picture, before `point`. */
  const aimMouse = (dt: number) => {
    if (aim.on && !canAim()) letAim(); const t = snaps.at(-1)?.tanks?.[0];
    if (aim.on && t && aim.run !== run) { aim.run = run; aim.at = { way: t[T.bearing], up: t[T.height] }; } // from where the gun is now
    if (aim.on && t?.[T.dead]) aim.at = undefined;
    if (aim.edge) moveAim(-aim.edge * dt * (scene.seated ? 0.8 / scene.magnified : 1), 0);
    scene.wanted = aim.at;
  };
  const showAim = () => { const at = aim.at && scene.wantedAt(), dot = $('aimDot'); dot.hidden = !at; if (at) dot.style.transform = `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px)`; };
  view3d.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || !canAim()) return;
    e.preventDefault(); e.stopImmediatePropagation(); // neither the camera nor the head turns
    if (!aim.on) { if (!e.button) catchMouse(); return; }
    if (e.button === 0) { held.fire = true; point(performance.now()); } else if (e.button === 2) { if (scene.seated) { scene.setCamera('chase'); showFlying(); } else zoom(0); }
  }, { capture: true });
  addEventListener('pointerup', e => { if (aim.on && e.button === 0 && held.fire) { held.fire = false; point(performance.now()); } });
  view3d.addEventListener('contextmenu', e => { if (aim.on) e.preventDefault(); });
  view3d.addEventListener('pointermove', e => {
    if (!aim.on) return; e.stopImmediatePropagation();
    const k = 0.0018 * (scene.seated ? sightAngle(scene.magnified) / 38 : 1); if (performance.now() - aim.caught > 120 && Math.abs(e.movementX) + Math.abs(e.movementY) < 400) moveAim(-e.movementX * k, -e.movementY * k); // while catching the mouse, browsers report leaps
    if (aim.locked) return; const u = e.offsetX / view3d.clientWidth; aim.edge = u < 0.1 ? u / 0.1 - 1 : u > 0.9 ? (u - 0.9) / 0.1 : 0; // at the edge it keeps turning
  }, { capture: true });
  view3d.addEventListener('pointerleave', () => { aim.edge = 0; });
  /** Once per picture: turret and gun start slowly, so that a tap moves them only a little; through the sight even less. */
  const point = (now: number) => {
    const dt = Math.min(0.1, (now - pointedAt) / 1000); pointedAt = now; if (!armed()) return;
    const turn = +held.port - +held.starboard, lift = +held.up - +held.down; pointing = turn || lift ? pointing + dt : 0;
    const pace = Math.round(200 * Math.min(1, 0.15 + pointing * 1.5) * (scene.seated ? 0.35 * (ZOOMS[0] / scene.zoom) ** 0.8 : 1)) / 200, g = { turn: turn * pace, lift: lift * pace, fire: held.fire, kind, stable, hold: scene.seated || !!aim.at, at: aim.at && { way: Math.round(aim.at.way * 2e4) / 2e4, up: Math.round(aim.at.up * 2e4) / 2e4 } }, text = JSON.stringify(g);
    if (aim.at && (turn || lift)) moveAim(turn * pace * 0.7 * dt, lift * pace * 0.16 * dt); // the keys move the same mark
    if (text !== gunSent) { gunSent = text; send({ type: 'gun', ...g }); }
  };
  /** What the boost key works on: nitrous, or a hybrid's motor. */
  const extraPower = () => { const v = vehicleOf(vehicles[0]), on = !!preset.drive && real(), more = moreNow(); return { nitro: on && !!more && bottled(v, more), motor: on && !!v.hybrid && more?.hybrid !== 'off' }; }, boosts = () => { const p = extraPower(); return p.nitro || p.motor; };
  const between2 = (a: { x: number; y: number } | undefined, b: { x: number; y: number }, u: number) => (a && Math.hypot(a.x - b.x, a.y - b.y) < 20 ? { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u } : b);
  // The fire truck: the boost key opens the water, O goes from the siren to the blue lights alone and to none.
  let blue = 0; const LIGHTS = ['Siren (O)', 'Blue lights on (O)', 'Siren on (O)'], hosing = () => !!preset.drive && hasCannon(vehicles[0]);
  const flash = () => { blue = blue ? blue - 1 : 2; $('lights').blur(); steerCar(); }; $('lights').onclick = flash;
  let called = ''; const CALLS: Partial<Record<string, (far: number) => string>> = { drive: far => `A fire truck is on its way${far > 60 ? `: ${Math.round(far / 10) * 10} m` : ''}.`, spray: () => 'The fire truck is here.', done: () => 'The fire is out.', lost: () => 'No road leads close enough to the fire for the fire truck.' };
  /** What the fire brigade does: told once each time it changes. */
  const showBrigade = (s: Snapshot) => { const b = s.brigade, now = b ? `${b.n} ${b.phase}` : ''; document.body.dataset.brigade = b?.phase ?? ''; if (now === called || (b?.phase === 'drive' && !b.far)) return; called = now; const says = b && CALLS[b.phase]; if (says && !replay) note(says(b!.far)); };
  const showWater = (s: Snapshot) => {
    showBrigade(s);
    const w = s.water?.[0], box = $('tender'); box.hidden = !w || !!replay; document.body.dataset.water = w ? w.left.toFixed(0) : ''; if (!w) return; const l = $('lights'), runs = w.on > w.off;
    say('waterLeft', `${Math.round(w.left / 10) * 10} L`); $('waterBar').style.width = `${(w.left / TANKFUL * 100).toFixed(1)}%`; box.classList.toggle('low', w.left < TANKFUL * 0.15 && !w.hydrant); say('waterSays', w.hydrant ? (w.left < TANKFUL - 1 ? 'The hydrant fills it up' : 'Full') : w.left <= 0 ? 'Empty: stop by a hydrant' : runs && w.hot ? 'It hits the fire' : runs ? `Lasts ${Math.ceil(w.left / FLOW)} s` : '');
    say('lights', LIGHTS[blue]); l.setAttribute('aria-pressed', String(blue > 0));
  };
  // The indicators: Q and E, unless those change gear, comma and full stop, unless those move the winch, and the key beside them for the hazard lights.
  const canBlink = () => !!preset.drive && !armed() && !replay && !planner.editing, shiftsSelf = () => real() && picks.gears === 'manual', blink = (way: number) => { stalk.press(way); steerCar(); };
  const showBlinks = (way: number, lit: boolean) => { const now = `${way}${+lit}`, box = $('signals'); if (box.dataset.now === now) return; box.dataset.now = now; for (const b of box.querySelectorAll<HTMLElement>('[data-way]')) { const w = Number(b.dataset.way); b.setAttribute('aria-pressed', String(way === w)); b.classList.toggle('lit', lit && (way === w || way === 3)); } };
  for (const b of $('signals').querySelectorAll<HTMLElement>('[data-way]')) b.onclick = () => { b.blur(); if (canBlink()) blink(Number(b.dataset.way)); };
  // The doors of a bus: O, or the button beside the indicators. At the stops of the bus job they open by themselves, and they shut as soon as the bus drives off.
  let ajarWish = false; const hasDoors = () => canBlink() && vehicles[0] === 'bus', doorsNow = () => snaps.at(-1)?.doors?.[0]?.way ?? 0;
  const pressDoors = () => { const t = snaps.at(-1)?.stats; if (!t) return; if (!ajarWish && !doorsNow() && Math.hypot(t.vx, t.vy) > LOCKED * 0.8) return note('The doors only open while the bus stands still.'); ajarWish = !ajarWish && !doorsNow(); steerCar(); };
  const showDoors = (speed?: number) => { // speed: only while driving
    if (speed !== undefined) { if (scene.hoodOpen && speed > LOCKED) { scene.openHood(false); showTuning(); } if (ajarWish && speed > LOCKED) { ajarWish = false; steerCar(); } const b = $('doors'), on = String(!!doorsNow()); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); }
    const all = scene.doorsShown; if (document.body.dataset.doors !== all) document.body.dataset.doors = all; // for the tests
  };
  $('doors').onclick = () => { $('doors').blur(); if (hasDoors()) pressDoors(); };
  // Rear wheels that steer, and the low range: both are fitted in the garage and used while driving.
  const TAIL_WAYS = ['Rear wheels: straight', 'Rear wheels: automatic', 'Rear wheels: tight turns', 'Rear wheels: crab', 'Rear wheels: by hand']; let tailWay = 1, crawls = false; try { const n = Number(localStorage.getItem('tailWay') ?? 1); if (TAIL_WAYS[n]) tailWay = n; } catch { /* private window */ }
  const axles = () => { const m = preset.drive && real() && !armed() ? moreNow() : undefined; return { tail: !!m?.tail, low: !!m?.range && m.range !== 'stock' }; }, byTail = () => tailWay === 4 && axles().tail;
  const nextTail = () => { if (!axles().tail) return; tailWay = (tailWay + 1) % TAIL_WAYS.length; held.tailL = held.tailR = false; try { localStorage.setItem('tailWay', String(tailWay)); } catch { /* private window */ } steerCar(); showAxles(); if (tailWay === 4) note(matchMedia('(pointer:coarse)').matches ? 'The two small arrows now steer the rear wheels.' : 'The left and right arrow keys now steer the rear wheels, A and D the front ones.'); };
  const shiftRange = () => { if (!axles().low) return; const t = snaps.at(-1)?.stats; if (!crawls && t && Math.hypot(t.vx, t.vy) > 6.9) return note('The low range only goes in below 25 km/h.'); crawls = !crawls; steerCar(); showAxles(); };
  const showAxles = () => { const { tail, low } = axles(), on = (tail || low) && !replay && !planner.editing, now = `${on} ${tail} ${low} ${tailWay} ${crawls}`, box = $('axles'); if (box.dataset.now === now) return; box.dataset.now = now; box.hidden = !on; $('tailWay').hidden = !tail; $('lowRange').hidden = !low; box.classList.toggle('byHand', tail && tailWay === 4); say('tailWay', TAIL_WAYS[tailWay]); say('lowRange', `Low range ${crawls ? 'on' : 'off'}`); $('lowRange').setAttribute('aria-pressed', String(crawls)); $('tailWay').setAttribute('aria-pressed', String(tailWay > 0)); };
  $('tailWay').onclick = () => { $('tailWay').blur(); nextTail(); }; $('lowRange').onclick = () => { $('lowRange').blur(); shiftRange(); };
  let sent = JSON.stringify(NO_INPUT);
  const taps = new GasPedal(), gasAims = () => gasWay === 'limit' && crowded(preset) && !race && !!preset.drive; // where nothing is posted, W is what it always was
  const steerCar = (at = performance.now()) => { // at: when the key was really pressed, however late the page gets to it
    taps.press(held.gas, at);
    const c: Controls = { gas: +held.gas, brake: +held.brake, steer: byMouse() && !aim.on ? Math.round(hand.turn * 1000) / 1000 : +held.left - +held.right, handbrake: +held.hand, ...(held.boost && (boosts() || hosing()) ? { boost: 1 } : {}), ...(patrolling() && !hosing() && blue ? { lights: blue } : {}), ...(hosing() ? { ...(blue ? { lights: blue } : {}), ...(held.boost ? { look: Math.round(scene.bearing * 20) / 20 } : {}) } : {}), ...(gasAims() && !taps.full ? { limit: 1 } : {}), ...(axles().tail ? { tailWay, tail: +held.tailL - +held.tailR } : {}), ...(axles().low && crawls ? { low: 1 } : {}), ...(stalk.way ? { blink: stalk.way } : {}), ...(ajarWish && vehicles[0] === 'bus' ? { doors: 1 } : {}) };
    if (JSON.stringify(c) !== sent) { sent = JSON.stringify(c); send({ type: 'controls', controls: c }); }
  };
  // Steering with the mouse: grab the wheel on the screen and turn it around its middle. Let go, it springs back.
  const wheel = document.getElementById('wheel') as unknown as SVGSVGElement, hand = { grab: -1, turn: 0, angle: 0, at: 0, goal: 0, keys: false }; // turn: 1 is full lock to the left
  const HALF_TURN = Math.PI; // of the wheel, from the middle to full lock
  const around = (e: PointerEvent) => { const r = wheel.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2; return Math.hypot(x, y) < r.width * 0.07 ? undefined : Math.atan2(y, x); };
  wheel.onpointerdown = e => {
    if (steering !== 'mouse' || e.button || hand.grab >= 0) return;
    e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); wheel.setPointerCapture(e.pointerId); hand.grab = e.pointerId; hand.angle = around(e) ?? NaN; document.body.classList.add('turning');
  };
  wheel.onpointermove = e => {
    if (e.pointerId !== hand.grab) return;
    const angle = around(e);
    if (angle === undefined) { hand.angle = NaN; return; } // too close to the middle to tell; carries on from where the mouse comes out
    if (!Number.isNaN(hand.angle)) hand.turn = Math.max(-1, Math.min(1, hand.turn - Math.atan2(Math.sin(angle - hand.angle), Math.cos(angle - hand.angle)) / HALF_TURN));
    hand.angle = angle; steerCar();
  };
  const letGo = () => { hand.grab = -1; document.body.classList.remove('turning'); };
  wheel.onpointerup = wheel.onpointercancel = wheel.onlostpointercapture = letGo; wheel.oncontextmenu = e => e.preventDefault();
  // Or the mouse only moves left and right: the middle of the picture is straight ahead, three quarters of the way to its edge is full lock. No button, and up and down do nothing.
  const SLIDE = 0.75, STILL = 0.03; // of half the width; around the middle the wheel stays straight
  addEventListener('pointermove', e => {
    if (steering !== 'slide' || e.pointerType !== 'mouse' || e.buttons || menu.open || aim.on) return; // a pressed button looks around, and the wheel stays as it is
    const r = view3d.getBoundingClientRect(), x = (e.clientX - r.x) / r.width * 2 - 1, far = Math.max(0, Math.min(1, (Math.abs(x) - STILL) / (SLIDE - STILL)));
    hand.goal = -Math.sign(x) * far ** 1.4; hand.keys = false; // finer near the middle
  });
  /** Once per picture: the wheel springs back when nobody holds it, or follows the keys or the place of the mouse. */
  const turnHand = (now: number) => {
    const dt = Math.min(0.05, (now - hand.at) / 1000); hand.at = now;
    if (hand.grab < 0 && !paused && !menu.open) {
      const keys = +held.left - +held.right; if (keys) hand.keys = true; // the keys take over until the mouse moves again
      const slides = steering === 'slide' && !hand.keys && !aim.on, goal = slides ? hand.goal : keys, most = (slides ? 8 : goal ? 2.2 : 3.5) * dt;
      hand.turn += Math.max(-most, Math.min(most, goal - hand.turn)); steerCar();
    }
    $('rim').style.transform = `rotate(${(-180 * hand.turn).toFixed(1)}deg)`;
    if (steering === 'slide') $('slideAt').style.left = `${(50 - 50 * Math.sign(hand.turn) * Math.abs(hand.turn) ** (1 / 1.4)).toFixed(2)}%`;
  };
  // The free camera in the park: W A S D fly it, Q and E sink and climb, Shift is fast. The arrow keys still drive the car.
  const AIR: Record<string, [number, number, number]> = { KeyW: [1, 0, 0], KeyS: [-1, 0, 0], KeyD: [0, 1, 0], KeyA: [0, -1, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1] };
  const air = { keys: new Set<string>(), fast: false, pace: 15, at: 0, speed: [0, 0, 0], fingers: new Map<number, [number, number]>() }; // pace: m/s
  const showFlying = () => {
    const on = scene.flying; air.keys.clear(); air.fingers.clear(); air.speed = [0, 0, 0]; document.body.classList.toggle('flying', on); document.body.dataset.flying = String(on);
    $('fly').setAttribute('aria-pressed', String(on)); sync();
  };
  const setFlying = (on: boolean) => { if (on === scene.flying || (on && !preset.park && !replay)) return; air.pace = 15; release(); $('fly').blur(); if (on) scene.setFlying(true); else scene.resetCamera(); showFlying(); };
  /** The free camera goes to what the last shell did, or back. */
  const seeHits = () => {
    $('seeHits').blur(); if (scene.flying) { scene.resetCamera(); return showFlying(); }
    const w = pierced.worst(replay ? replay.shown?.m.s.stats.time ?? 0 : snaps.at(-1)?.stats.time ?? 0); if (!w) return;
    release(); scene.lookAtHoles(w.key, w.holes); air.pace = 2.5; showFlying();
  };
  const markHoles = () => { scene.markHoles = !scene.markHoles; $('markHoles').setAttribute('aria-pressed', String(scene.markHoles)); $('markHoles').blur(); };
  $('seeHits').onclick = seeHits; $('markHoles').onclick = markHoles;
  const flyOn = (now: number) => {
    const dt = Math.min(0.1, (now - air.at) / 1000); air.at = now;
    if (!scene.flying) return;
    const want = [0, 0, 0]; if (!menu.open) for (const k of air.keys) AIR[k].forEach((v, i) => { want[i] += v * air.pace * (air.fast ? 5 : 1); });
    air.speed = air.speed.map((v, i) => v + (want[i] - v) * (1 - Math.exp(-dt * 9))); // starts and stops softly
    scene.fly(air.speed[0] * dt, air.speed[1] * dt, air.speed[2] * dt);
  };
  const LOOK = 0.0032; // radians per pixel
  view3d.addEventListener('pointerdown', e => { if (!(scene.flying || scene.seated) || air.fingers.size > 1) return; view3d.setPointerCapture(e.pointerId); air.fingers.set(e.pointerId, [e.clientX, e.clientY]); });
  view3d.addEventListener('pointermove', e => {
    const was = air.fingers.get(e.pointerId); if (!was || !(scene.flying || scene.seated)) return;
    const dx = e.clientX - was[0], dy = e.clientY - was[1], other = [...air.fingers].find(([id]) => id !== e.pointerId)?.[1];
    air.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (scene.seated) return scene.turnHead(dx * LOOK, -dy * LOOK);
    if (!other) return scene.turnFlight(dx * LOOK, -dy * LOOK);
    // Two fingers: apart flies ahead, together back, and both the same way slides the picture.
    const apart = Math.hypot(e.clientX - other[0], e.clientY - other[1]) - Math.hypot(was[0] - other[0], was[1] - other[1]);
    scene.fly(apart * 0.15, -dx * 0.03, dy * 0.03);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) view3d.addEventListener(type, e => { air.fingers.delete(e.pointerId); if (!air.fingers.size) scene.releaseHead(); if (preset.drive) sync(); });
  let rolled = 0;
  view3d.addEventListener('wheel', e => {
    if (armed() && (scene.seated || aim.on) && !scene.flying) { e.preventDefault(); if (e.timeStamp - rolled > 90) { rolled = e.timeStamp; zoom(e.deltaY < 0 ? 1 : -1); } return; } // a touchpad sends many small ones
    if (!scene.flying) return; e.preventDefault(); air.pace = Math.max(3, Math.min(120, air.pace * Math.exp(-Math.sign(e.deltaY) * 0.2))); }, { passive: false });
  const release = () => { taps.drop(); pull(0); air.keys.clear(); air.fast = false; letGo(); for (const k in held) held[k as keyof typeof held] = false; steerCar(); point(performance.now()); };
  const key = (e: KeyboardEvent, down: boolean) => {
    if (e.key === 'Shift') air.fast = down;
    const reel = e.code === 'Period' ? 1 : e.code === 'Comma' ? -1 : 0; if (reel && canCable()) { if (!down) { if (cable.way === reel) pull(0); } else if (!e.repeat && !menu.open && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT)$/.test((e.target as HTMLElement).tagName)) pull(reel); return; }
    if (!down) { // letting go always counts, also while the menu is open or after another test was chosen
      const all = [KEYS[e.code], AIMS[e.code], TAILS[e.code]].filter(k => k && held[k]);
      if (!air.keys.delete(e.code) && all.length) { for (const k of all) held[k] = false; steerCar(e.timeStamp); point(performance.now()); if (preset.drive && !menu.open) e.preventDefault(); }
      return;
    }
    if (scene.flying && AIR[e.code] && !menu.open && !e.ctrlKey && !e.metaKey && !e.altKey) { if (/^(INPUT|SELECT)$/.test((e.target as HTMLElement).tagName)) (e.target as HTMLElement).blur(); e.preventDefault(); air.keys.add(e.code); return; }
    const k = (armed() && AIMS[e.code]) || (byTail() && TAILS[e.code]) || KEYS[e.code];
    if (!k || replay || !preset.drive || planner.editing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (menu.open) { if (e.repeat || !/^Key/.test(e.code)) return; menu.close(); } // W A S D drive off; arrows and Space work the menu
    e.preventDefault(); // Space would press the focused button, arrows would scroll or move the slider
    held[k] = true; steerCar(e.timeStamp); point(performance.now());
  };
  addEventListener('keydown', e => key(e, true));
  addEventListener('keyup', e => key(e, false));
  addEventListener('blur', () => { release(); letAim(); });
  for (const b of document.querySelectorAll<HTMLElement>('#pedals button,#aimPads button,#fire,#axles [data-k]')) {
    const k = b.dataset.k as keyof typeof held;
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); held[k] = true; steerCar(e.timeStamp); point(performance.now()); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = e => { held[k] = false; steerCar(e.timeStamp); point(performance.now()); };
    b.oncontextmenu = e => e.preventDefault();
  }

  function sync() {
    face.sync();
    document.body.classList.toggle('shared', duo?.role === 'host' && !!preset.city); // there the host sets the traffic for both
    document.body.classList.toggle('canCable', canCable());
    const press = (id: string, on: string) => { for (const b of $(id).children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === on)); };
    for (const id of ['go', 'walls', 'others']) press(id, preset.id); press('rates', String(replay ? replay.speed : rate)); press('views', view); press('quality', quality); press('detail', detail); press('cameras', scene.flying ? '' : scene.camera1);
    document.body.classList.toggle('seated', scene.seated); document.body.classList.toggle('tank', armed());
    for (const b of $('cameras').children) if (/seat|hood/.test((b as HTMLElement).dataset.v!)) b.textContent = (b as HTMLElement).dataset.v === 'seat' ? (armed() ? 'Gunner’s sight' : 'Driver’s seat') : armed() ? 'Commander' : 'Hood';
    $('stabilizer').textContent = `Stabilizer ${stable ? 'on' : 'off'}`; $('stabilizer').setAttribute('aria-pressed', String(stable)); $('mouseAim').textContent = `Mouse aim ${mousing ? 'on' : 'off'}`; $('mouseAim').setAttribute('aria-pressed', String(mousing)); $('zoom').textContent = scene.seated ? `Zoom ${scene.zoom}×` : 'Sight';
    for (const id of ['steering', 'steeringMenu']) press(id, steering); for (const id of ['gasWay', 'gasWayMenu']) press(id, gasWay);
    showAxles(); $('signals').hidden = !canBlink() || !!hunt || !!race || !!drag || !!derby; $('doors').hidden = !hasDoors();
    document.body.classList.toggle('smooth', steering !== 'direct'); document.body.classList.toggle('mouse', steering === 'mouse'); document.body.classList.toggle('slide', steering === 'slide');
    scene.setLift(replay ? 0.1 : steering === 'mouse' && preset.drive && !matchMedia('(pointer:coarse)').matches ? 0.1 : 0);
    $('replay').textContent = replay ? 'Close the replay' : 'Replay'; $('replay').setAttribute('aria-pressed', String(!!replay)); if (replay) { $('tapePlay').textContent = replay.playing ? 'Pause' : 'Play'; speeds.value = String(replay.speed); }
    $('hint').textContent = replay ? (scene.flying ? 'Free camera: W A S D fly, E up, Q down, Shift fast, drag to look around. Z goes back.' : 'Replay: drag to look around, C changes the camera, Z flies freely. Space plays, left and right step.') : armed() && !scene.flying ? aim.on ? 'The mouse aims, click fires, right click opens the sight, the wheel zooms. W A S D drive, E changes the shell. Esc lets the mouse go.' : canAim() && !matchMedia('(pointer:coarse)').matches ? 'Click the picture to aim with the mouse. W A S D drive, the arrow keys aim too, Space fires, E changes the shell, Q sight, C the view.' : 'W A S D drive, the arrow keys aim, Space fires, E changes the shell, Q sight and zoom, C the view.' : scene.seated && steering !== 'mouse' ? 'Drive with W A S D or the arrow keys. Drag to look around, C changes the camera.' + (boosts() ? ' Shift or L gives extra power.' : hosing() ? ' Hold Shift or L for water, O switches the siren.' : '') : scene.flying ? matchMedia('(pointer:coarse)').matches ? 'Free camera: drag to look around, two fingers to fly.' : 'Free camera: W A S D fly, E up, Q down, Shift fast, drag to look around, scroll for speed. The arrow keys drive the car. Z goes back.' : steering === 'mouse' ? 'Turn the wheel with the mouse. W is gas, S brakes, Space is the handbrake.' + (boosts() ? ' Shift or L gives extra power.' : hosing() ? ' Hold Shift or L for water, O switches the siren.' : '') : 'Drive with W A S D or the arrow keys. Space is the handbrake.' + (boosts() ? ' Shift or L gives extra power.' : hosing() ? ' Hold Shift or L for water, O switches the siren.' : ''); document.body.classList.toggle('boosts', boosts() || hosing()); $('boostPedal').textContent = hosing() ? 'Water' : 'Boost'; document.body.classList.toggle('realistic', picks.handling === 'realistic');
    for (const s of document.querySelectorAll<HTMLSelectElement>('[data-pick]')) s.value = picks[s.dataset.pick as keyof typeof picks];
    press('handlingMenu', picks.handling); press('vehicleMenu', picks.vehicle); $('otherPick').hidden = !preset.other || !!drag || !!derby || !!duo?.role; showTrailers(); showStructure();
    if (!preset.drive) tune.close(); showTuning();
    const seen = forces && !!preset.drive; $('forces').hidden = !seen; scene.showForces(seen); $('forcesOn').setAttribute('aria-pressed', String(forces));
    const struck = impact && !planner.editing; $('impact').hidden = !struck; scene.showImpact(struck); $('impactOn').setAttribute('aria-pressed', String(impact));
    showCrew(); const judged = crew.seen && !planner.editing; $('dummies').hidden = !judged; scene.markDummies(judged); $('dummiesOn').setAttribute('aria-pressed', String(crew.seen)); if (judged && snaps.length) writeDummy(replay?.shown?.m.s ?? snaps.at(-1)!);
    $('speedOut').textContent = `${speed.value} km/h`; const n = canBuild() ? preset.placed?.length ?? 0 : 0; for (const b of $('buildMenu').children) { const id = (b as HTMLElement).dataset.v!, n = SITES.includes(id) ? planner.placedOn(id).length : -1; b.querySelector('small')!.textContent = n < 0 ? 'A flat area where the crash runs by itself' : n ? `${n} ${n > 1 ? 'things' : 'thing'} placed` : 'Nothing placed yet'; } document.body.classList.toggle('site', canBuild()); $('build').textContent = n ? `Build (${n})` : 'Build';
    $('now').textContent = preset.name; $('crash').textContent = planner.editing ? (planner.site ? 'Drive' : 'Start the crash') : preset.drag ? 'Run again' : preset.derby ? 'Start again' : hunt ? (hunt.role === 'police' ? 'Another car (R)' : 'Repair car') : working() ? 'Help (R)' : preset.drive ? 'Repair car' : 'Crash again';
    for (const b of document.querySelectorAll('.mute')) b.textContent = sound.on ? 'Sound on' : 'Sound off';
    $('pause').textContent = paused ? 'Resume' : 'Pause';
  }

  // Speed check: how many pictures a second, and the longest wait between two, over the last two seconds.
  let shown = 0, placed = 0, count = 0, slowest = 0, since = 0, previous = 0;
  function pace(now: number) {
    count++; slowest = Math.max(slowest, now - previous); previous = now;
    if (now - since < 2000) return;
    if (now - since < 4000) $('pace').textContent = `${(count * 1000 / (now - since)).toFixed(0)} pictures a second, longest wait ${slowest.toFixed(0)} ms, physics ${((snaps.at(-1)?.load ?? 0) * 100).toFixed(0)}% on ${(snaps.at(-1)?.cores ?? 1) > 1 ? `${snaps.at(-1)!.cores} cores` : 'one core'}, sharpness ${scene.sharpness}, ${scene.graphics}, ${{ fine: 'fine crash detail', basic: 'basic crash detail', nodes: 'car with more nodes', zones: 'car with crumple zones', both: 'car with more nodes and crumple zones' }[build]}`;
    if (metered) showMeter(count * 1000 / (now - since)); count = slowest = 0; since = now;
  }
  /** The same while driving, on the screen: how many cores the physics uses, out of those there are. */
  let metered = false; try { metered = localStorage.getItem('meter') === 'on'; } catch { /* private window */ }
  function showMeter(rate?: number) {
    const s = snaps.at(-1), all = navigator.hardwareConcurrency || 1, on = s?.cores ?? 1; $('meterCores').textContent = `${on} of ${all}`; $('meterLoad').textContent = `${((s?.load ?? 0) * 100).toFixed(0)}%`; if (rate !== undefined) $('meterRate').textContent = `${rate.toFixed(0)} a second`;
    $('meterRow').replaceChildren(...Array.from({ length: Math.min(all, 32) }, (_, i) => { const e = document.createElement('i'); e.classList.toggle('on', i < on); return e; }));
    $('meterSays').textContent = duo?.role === 'guest' ? 'The other computer works out the physics' : !globalThis.crossOriginIsolated ? 'This page may use only one core' : all < 3 ? 'With so few cores, the physics gets one' : '';
  }
  function meter(on: boolean) { metered = on; $('meter').hidden = !on; $('meterKey').setAttribute('aria-pressed', String(on)); $('meterKey').textContent = on ? 'Hide it while driving (F2)' : 'Show it while driving (F2)'; try { localStorage.setItem('meter', on ? 'on' : 'off'); } catch { /* private window */ } if (on) showMeter(); }
  meter(metered); $('meterKey').onclick = () => meter(!metered);
  $('noCard').hidden = !scene.noCard;

  /** Sound, map and numbers must never keep the picture from being drawn. */
  const told = new Set<string>();
  const safely = (f: () => void) => { try { f(); } catch (e) { const m = String(e); if (!told.has(m)) { told.add(m); console.error(e); } } };

  function frame(now: number) {
    requestAnimationFrame(frame);
    pace(now);
    if (workshop?.open) { drawn = now; return; } // it has a picture of its own
    if (planner.editing) { planner.draw(); scene.render(now); planner.overlay(); if (planner.site && preset.park && charts[here()] && now - placed > 45) { placed = now; safely(() => place(new Float32Array(0), scene.middle as [number, number])); } return; } if (wantsSite && snaps.length > 2 && !menu.open) openSite();
    const gap = Math.min(100, now - drawn); drawn = now;
    // In very slow motion the steps of the physics are far apart in real time: draw later, so that there still is one on both sides. Slows down into it instead of jumping back.
    const need = Math.max(duo?.role === 'guest' ? 80 : DELAY, STEP / (snaps.at(-1)?.rate ?? 1) + 12); delay = need > delay ? Math.min(need, delay + gap * 0.8) : need;
    if (replay) return again(now, gap / 1000);
    const at = now - Math.min(...ages) - delay; // `now` is when the screen refreshes: even, unlike the moment this code gets to run
    const b = snaps.find(s => s.at >= at) ?? snaps.at(-1), before = b && snaps[snaps.indexOf(b) - 1], between0 = before ? Math.min(1, Math.max(0, (at - before.at) / (b.at - before.at))) : 1;
    if (b) {
      const a = snaps[snaps.indexOf(b) - 1];
      let pos = b.pos;
      if (a && at > a.at && at < b.at) {
        const u = (at - a.at) / (b.at - a.at);
        pos = mixed(a.pos, b.pos, u);
      }
      scene.setClock(b.stats.time, false);
      const t = b.stats, was = a?.stats ?? t, u = a ? Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))) : 1;
      const kmh = Math.hypot(was.vx + (t.vx - was.vx) * u, was.vy + (t.vy - was.vy) * u) * 3.6, turns = was.rpm + (t.rpm - was.rpm) * u; scene.setGauges(kmh, turns); face.tick(kmh, turns, redline(), gearName(t.gear), now);
      scene.setTanks(tanksAt(a, b, u), was.time + (t.time - was.time) * u); scene.setFaults(t); sound.voice(voice()); sound.pipes = !preset.center && real() ? loudness(moreNow() ?? {}) : 1; sound.inside(scene.seated);
      scene.setDoors(b.doors, b.visits, was.time + (t.time - was.time) * u); showDoors(Math.hypot(t.vx, t.vy));
      scene.update(pos, b.strain, b.spin.map((v, k) => (a ? blendAngle(a.spin[k], v, u) : v)), b.asleep, t.vx, t.vy); scene.setSteam(t, pos); scene.setFuel(b.fuel, was.time + (t.time - was.time) * u, pos, b.leaks); fireworks(a, b, was.time + (t.time - was.time) * u, b.rate);
      if (b.pieces) scene.setPieces(b.pieces, a?.pieces, u); scene.setStirred(b.stirred, a?.stirred, u); scene.setCity(b, a, u); if (hasTrails()) scene.throwMud(was.time + (t.time - was.time) * u, { ...b, pos }, a ?? b, [t.gear < 0, (b.mate?.stats.gear ?? 0) < 0]);
      if (b.dummies) { scene.setDummies(between(a?.dummies, b.dummies, u), cramped(b.vehicles, b.aboard)); scene.setPanes(b.panes); } else scene.setDummies(undefined);
      if (b.cars) scene.setHits(b.cars.flatMap((c, k) => (c.hitAt >= 0 ? [k] : [])));
      if (b.forces) scene.setForces(b.forces, a?.forces, u);
      scene.setImpact(b.impacts, t.time);
      if (race?.mate && lands[here()] && (!fielded || course?.def.id !== race.course)) { const land = lands[here()]!; course = buildCourse(COURSES.find(c => c.id === race!.course)!, land); scene.setField([], [], course, land); fielded = true; } // only the course: the friend's car is the second one
      if (race) { raceView.update(b.race, course); if (race.course === 'strip' && b.race) scene.quarter?.show(stripLights(b.race)); }
      if (hunt || onShift()) { huntView.update(b.pursuit, b.police?.level ?? 0, blue); scene.setHunt(b.pursuit?.strips ?? [], b.pursuit?.who && between2(a?.pursuit?.who, b.pursuit.who, u), b.pursuit?.pair ? 2 : patrolling() ? blue : undefined, pos, b.pursuit?.pair && !b.pursuit.pair.runner ? 1 : 0); } else scene.setHunt(undefined, undefined, undefined, pos);
      if (derby) derbyView.update(b.derby);
      if (drag) { dragView.update(b.drag); scene.strip?.show(b.drag); }
      if (preset.park && !!race === fielded && !race?.mate) scene.updateTraffic(a, b, u);
      scene.setFire(b.flames, was.time + (t.time - was.time) * u, pos, t.vx, t.vy); sound.flames = scene.flames;
      scene.setWater(a ?? b, b, u, was.time + (t.time - was.time) * u, pos); sound.water = scene.spraying; if (held.boost && hosing()) steerCar(); scene.setJob((jobs.kind || jobs.hired) && b.job || undefined, pos, now); scene.setStops(b.visits, was.time + (t.time - was.time) * u, t.vx, t.vy, now, (jobs.kind || jobs.hired) && b.job || undefined); scene.setSeats(b.seats, b.buses); jobs.show(b.job, false); guide(pos, t, now); const bay = b.job?.bay; if (bay) { const w = Math.atan2(pos[nose + 1] - pos[tail + 1], pos[nose] - pos[tail]); document.body.dataset.ahead = ((bay.x - (pos[nose] + pos[tail]) / 2) * Math.cos(w) + (bay.y - (pos[nose + 1] + pos[tail + 1]) / 2) * Math.sin(w)).toFixed(1); } // m to the middle of the marks, below 0 behind the car: for the tests
      const time = was.time + (t.time - was.time) * u, lit = scene.setSignals(b.signals, time, b.hitched, b.brakes); if (stalk.way && stalk.follow(Math.atan2(pos[nose + 1] - pos[tail + 1], pos[nose] - pos[tail]), Math.max(Math.abs(t.wheel), byMouse() && !aim.on ? Math.abs(hand.turn) : +(held.left !== held.right)), Math.hypot(t.vx, t.vy), time)) steerCar(); showBlinks(stalk.way, lit); const all = b.signals?.map(q => q?.way ?? 0).join('') ?? ''; if (document.body.dataset.signals !== all) document.body.dataset.signals = all; const red = b.brakes?.map(Number).join('') ?? ''; if (document.body.dataset.brakes !== red) document.body.dataset.brakes = red;
      scene.setHoles(pierced, was.time + (t.time - was.time) * u);
      // Once per picture, so that hits between two pictures add up. What is still on its way when the car is held stays silent.
      const { stats, rate } = snaps.at(-1)!;
      if (paused || menu.open || atlas.open && !duo?.role) safely(() => sound.hush());
      else safely(() => { sound.doors(scene.doorsHeard(), rate); sound.tick(scene.seated && b.signals?.[0] ? lit : undefined, rate); sound.update(stats, !!preset.drive, pedal(snaps.at(-1)!), rate, scene.glassDamage); const own = stats && snaps.at(-1)!.water?.some(w => w?.lights === 2) || patrolling() && blue === 2; sound.siren(own ? 1 : preset.park ? scene.siren(pos) : 0, rate, own); sound.rails(preset.city ? scene.rails(pos) : undefined, rate); engines(snaps.at(-1)!, time, rate); });
      if (byMouse() && preset.drive) turnHand(now);
      else if (steering === 'smooth' && preset.drive) $('rim').style.transform = `rotate(${(-120 * (was.wheel + (t.wheel - was.wheel) * u)).toFixed(1)}deg)`;
      if (charts[here()] && preset.park && now - placed > 45) { placed = now; safely(() => place(pos)); if (preset.race) safely(showLaps); if (hasTrails()) safely(showTrail); }
      if (now - shown > 90) { shown = now; safely(() => readout(b)); }
    }
    if (taps.tick(now)) steerCar(); flyOn(now); aimMouse(Math.min(0.1, (now - pointedAt) / 1000)); point(now); markSight();
    scene.setCables(b?.cables, before?.cables, between0); scene.render(now); showAim(); safely(showCable);
    if (race && fieldOf === run && !duo?.role && ready !== run && ++pictures > 2) { ready = run; send({ type: 'set', run, lag: 0 }); } // the countdown can be seen now
  }

  /** Shells and what they do, seen and heard. */
  function fireworks(a: Snapshot | undefined, b: Snapshot, t: number, speed: number, silent = false) {
    scene.setShells(shots.all, b.tanks || shots.all.length ? shellsAt(a, b, t, shots) : [], t, speed, armed() && !replay && !scene.flying, pierced);
    if (!silent && !paused && !menu.open && told0 >= 0 && t > told0) for (const s of shots.between(told0, t)) safely(() => sound.shot(s.kind, scene.awayFrom(s.at), speed));
    told0 = t;
  }
  let leveled = 0; // the run in which the last ruts were smoothed
  let drawn = 0, delay = DELAY, ready = -1, pictures = 0; // ready: the last run of which the page is known to draw pictures, and how many it had drawn before
  /** One picture of the replay. */
  /** The engines of the others: the traffic, opponents, and the cars of this test that somebody else drives. */
  function engines(s: Snapshot, t: number, rate: number) {
    const driven = duo?.role ? [1] : putCars().flatMap((c, k) => (c.speed ? [k + (preset.other ? 2 : 1)] : [])), n = vehicles.length - (preset.tows?.length ?? 0); if (drag) driven[0] = 1; if (s.derby) for (let k = 1; k < n; k++) if (s.derby.cars[k === 1 && duo?.role === 'guest' ? 0 : k]?.out === undefined) driven.push(k); // a guest sees their own car first
    const list = others.hear(scene.motors([...new Set(driven)], s.brakes), scene.ear, t); sound.others(list, rate); const all = list.map(h => h.vehicle).join(' '); if (document.body.dataset.engines !== all) document.body.dataset.engines = all; // for the tests
  }
  function again(now: number, dt: number) {
    const r = replay!;
    if (r.playing && !menu.open) { r.t += dt * r.speed; if (r.t >= tape.end) { r.t = tape.end; r.playing = false; sound.hush(); sync(); } }
    const same = r.shown?.t === r.t, m = same ? r.shown!.m : tape.at(r.t), s = m.s, t = s.stats; r.shown = { t: r.t, m };
    scene.setClock(t.time, true); if (r.jumped) scene.rewind();
    scene.setGauges(Math.hypot(t.vx, t.vy) * 3.6, t.rpm); face.tick(Math.hypot(t.vx, t.vy) * 3.6, t.rpm, redline(), gearName(t.gear), now);
    if (s.cars) scene.setHits(s.cars.flatMap((c, k) => (c.hitAt >= 0 && c.hitAt <= t.time ? [k] : [])));
    scene.setCables(m.b.cables, m.a.cables, m.u); safely(showCable);
    scene.setTanks(s.tanks, t.time); scene.setFaults(t); scene.setDoors(m.b.doors, m.b.visits, t.time); showDoors(); scene.update(s.pos, s.strain, s.spin, s.asleep, t.vx, t.vy); scene.setSteam(t, s.pos); scene.setFuel(m.b.fuel, t.time, s.pos, m.b.leaks); fireworks(m.a, m.b, t.time, r.speed, !r.playing || r.jumped);
    if (m.b.pieces) scene.setPieces(m.b.pieces, m.a.pieces, m.u); scene.setStirred(m.b.stirred, m.a.stirred, m.u); scene.setCity(m.b, m.a, m.u); if (hasTrails()) scene.throwMud(t.time, m.b, m.a, [t.gear < 0, (m.b.mate?.stats.gear ?? 0) < 0]);
    scene.setDummies(m.b.dummies && between(m.a.dummies, m.b.dummies, m.u), cramped(m.b.vehicles, m.b.aboard));
    if (m.b.forces) scene.setForces(m.b.forces, m.a.forces, m.u);
    scene.setImpact(m.a.impacts, t.time);
    if (race) raceView.update(s.race, course, true);
    if (hunt || onShift()) { huntView.update(s.pursuit, s.police?.level ?? 0, blue, true); scene.setHunt(s.pursuit?.strips ?? [], s.pursuit?.who, s.pursuit?.pair ? 2 : patrolling() ? blue : undefined, s.pos, s.pursuit?.pair && !s.pursuit.pair.runner ? 1 : 0); }
    if (derby) derbyView.update(s.derby, true);
    if (drag) { dragView.update(s.drag, true); scene.strip?.show(s.drag); }
    if (preset.park && !!race === fielded && !race?.mate) scene.updateTraffic({ traffic: m.far.a.traffic, slots: [] }, { traffic: m.far.b.traffic, slots: s.slots }, m.far.u);
    scene.setFire(m.b.flames, t.time, s.pos, t.vx, t.vy); sound.flames = scene.flames;
    scene.setWater(m.a, m.b, m.u, t.time, s.pos); sound.water = scene.spraying; scene.setJob(undefined, s.pos, now); scene.setStops(m.b.visits, t.time, t.vx, t.vy, now); scene.setSeats(m.b.seats, m.far.b.buses); jobs.show(undefined, true); guide(s.pos, t, now, true);
    const lit = scene.setSignals(m.b.signals, t.time, m.b.hitched, m.b.brakes);
    scene.setHoles(pierced, t.time);
    safely(() => { sound.tick(r.playing && !r.jumped && !menu.open && scene.seated && m.b.signals?.[0] ? lit : undefined, r.speed); sound.doors(scene.doorsHeard(), r.speed, r.jumped || !r.playing); if (r.jumped) sound.skipTo(t, scene.glassDamage); else if (r.playing && !menu.open) { sound.update(t, !!preset.drive, m.gas, r.speed, scene.glassDamage); const own = m.b.water?.some(w => w?.lights === 2) || patrolling() && blue === 2; sound.siren(own ? 1 : preset.park ? scene.siren(s.pos) : 0, r.speed, own); sound.rails(preset.city ? scene.rails(s.pos) : undefined, r.speed); engines(m.b, t.time, r.speed); } });
    r.jumped = false;
    if (charts[here()] && preset.park && now - placed > 45) { placed = now; safely(() => place(s.pos)); }
    if (document.activeElement !== slide || r.playing) slide.value = String((r.t - tape.start) / (tape.length || 1));
    say('tapeAt', `${(r.t - tape.start).toFixed(r.speed < 0.05 ? 3 : 2)} of ${tape.length.toFixed(1)} s`); document.body.dataset.replay = r.t.toFixed(4);
    if (now - shown > 90) { shown = now; safely(() => readout(s, m.dents)); }
    flyOn(now); scene.render(now);
  }

  /** Where the small map shows what, while building: `across` metres around `cx`, `cy`. */
  let mapped = { cx: 0, cy: 0, across: 1 };
  const atlas = new Atlas(() => { tell(); if (atlas.open && charts[here()] && lately) safely(() => place(...lately!)); }, (x, y) => {
    if (planner.editing && planner.site) { planner.look(x, y); return true; } const land = lands[here()]; if (!land || !routes()) return false; const near = atlas.across / atlas.canvas.clientWidth * 15, g = signpost.goal, close = (q: { x: number; y: number }) => Math.hypot(q.x - x, q.y - y) < near;
    if (g && (close(g) || close({ x: g.x, y: g.y + near * 1.3 }))) signpost.remove(); else { const known = landmarks(land).filter(close).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]; signpost.set(land, known?.x ?? x, known?.y ?? y, known?.name); } return false;
  });
  /** The waypoint: picked on the large map, where there are roads to choose from. */
  const routes = () => !!preset.park && !preset.race && !race, signpost = new Signpost(() => note('You have arrived.')), landmarks = (land: Land) => { const all = spotsOf(land); return [...all, ...(stations()?.places ?? []).filter(([x, y]) => !all.some(v => Math.hypot(v.x - x, v.y - y) < 30)).map(([x, y]) => ({ x, y, name: 'Gas station' })), ...trailheads(land)]; };
  $('jobQuit').addEventListener('click', e => { if (!jobs.lent) return; e.stopImmediatePropagation(); signpost.remove(); }, { capture: true });
  signpost.redraw = () => { if (!atlas.open) return; $('atlasSays').textContent = hint(); if (lately) safely(() => place(...lately!)); };
  const hint = () => `${planner.editing ? 'Click a place to go there.' : routes() ? signpost.says() : ''} ${planner.editing ? '' : duo?.role ? 'The game goes on while the map is open.' : 'The game waits while the map is open.'}`.trim();
  /** Every picture: where the car is on its way there. */
  function guide(pos: Float32Array, t: { vx: number; vy: number }, now: number, still = false) {
    signpost.on(lands[here()]); const l = Math.hypot(pos[nose] - pos[tail], pos[nose + 1] - pos[tail + 1]) || 1, at = [pos[nose], pos[nose + 1], pos[nose + 2]]; signpost.follow({ x: at[0], y: at[1], z: at[2], hx: (pos[nose] - pos[tail]) / l, hy: (pos[nose + 1] - pos[tail + 1]) / l, v: Math.hypot(t.vx, t.vy) }, now, still || atlas.open && !duo?.role);
    const on = routes() && !still; jobs.lent = on && !jobs.kind && !jobs.hired && !!signpost.goal; signpost.show(on && !jobs.kind && !jobs.hired); scene.setWay(on ? signpost.goal : undefined, signpost.pilot, at);
  }
  let lately: [Float32Array, [number, number]?] | undefined; // what the maps showed last
  const openAtlas = () => { const land = lands[here()]; if (!land || !preset.park || !charts[here()] || !planner.editing && !snaps.length || document.querySelector('dialog[open]')) return; letAim(); atlas.show(land, preset.region ? 'Whole region' : preset.city ? 'City' : preset.rough ? 'Off-road canyon' : preset.race ? 'Race track' : 'Nature park', hint()); };
  $('map').addEventListener('click', e => { if (!planner.editing || !planner.site) return openAtlas(); const r = $('map').getBoundingClientRect(), { cx, cy, across } = mapped; planner.look(cx + ((e.clientX - r.left) / r.width - 0.5) * across, cy - ((e.clientY - r.top) / r.height - 0.5) * across); });
  /** The small map: north up, with the car as an arrow. `view`: while building, the place that is looked at, and what is there. */
  function place(pos: Float32Array, view?: [number, number]) {
    lately = [pos, view]; const c = $<HTMLCanvasElement>('map'), sharp = Math.min(devicePixelRatio, 2), size = Math.round(c.clientWidth * sharp), x = view ? view[0] : pos[nose], y = view ? view[1] : pos[nose + 1], part = lands[here()]?.areas && placeIn(lands[here()]!, x, y).land, town = part ? !!part.city : preset.city, trails = part ? !!part.patches : preset.rough, across = view ? SIZE * (preset.region ? 1 : town ? 0.6 : trails ? 0.4 : 1) : town ? 760 : trails ? 640 : preset.region ? 1000 : 1500, [cx, cy] = keepIn(!!preset.region, HALF - across / 2, x, y);
    if (size) { paintMap(c, size, size, cx, cy, across, pos, view); mapped = { cx, cy, across }; }
    if (atlas.open) { const big = atlas.canvas, wide = Math.round(big.clientWidth * sharp); if (wide) paintMap(big, wide, 300 * sharp, atlas.cx, atlas.cy, atlas.across, pos, view, sharp); }
  }
  /** One of the maps: `size` pixels wide, its signs as on a map of `mark` pixels. `names`: with names, and how many pixels are one of the page. */
  function paintMap(c: HTMLCanvasElement, size: number, mark: number, cx: number, cy: number, across: number, pos: Float32Array, view?: [number, number], names = 0) {
    if (c.width !== size) c.width = c.height = size;
    const g = c.getContext('2d')!, scale = size / across, f = nose, b = tail, x = view ? view[0] : pos[f], y = view ? view[1] : pos[f + 1], to = (px: number, py: number): [number, number] => [(px - cx) * scale + size / 2, (cy - py) * scale + size / 2];
    g.imageSmoothingQuality = names ? 'high' : 'low'; const parts = charts[here()]; if (parts.length > 1) { g.fillStyle = '#d3d8c6'; g.fillRect(0, 0, size, size); }
    for (const { c, x, y } of parts) if (Math.abs(x - cx) < HALF + across / 2 && Math.abs(y - cy) < HALF + across / 2) { const k = c.width / SIZE; g.drawImage(c, (cx - x - across / 2 + HALF) * k, (HALF - cy + y - across / 2) * k, across * k, across * k, 0, 0, size, size); }
    const spots = (r: number) => { g.strokeStyle = '#fff'; g.lineWidth = mark / 200; let c = preset.other ? 2 : 1; for (const i of planner.placedOn(preset.id)) { const now = i.kind === 'car' && !i.me && c++ && i.speed && !planner.editing ? scene.spot(c - 1) : undefined, u = ((now?.[0] ?? i.x) - cx) * scale + size / 2, v = (cy - (now?.[1] ?? i.y)) * scale + size / 2; g.fillStyle = i.kind === 'car' ? COLORS[i.paint!][1] : '#e2700f'; g.beginPath(); g.rect(u - r, v - r, 2 * r, 2 * r); g.fill(); g.stroke(); } };
    if (view) { // the whole map, with a frame around what the picture shows
      spots(mark / 70); const me = planner.me!, u = (me.x - cx) * scale + size / 2, v = (cy - me.y) * scale + size / 2, w = Math.max(mark / 40, scene.away * 0.45 * scale), a = (x - cx) * scale + size / 2, b = (cy - y) * scale + size / 2; g.fillStyle = '#d8261c'; g.beginPath(); g.arc(u, v, mark / 45, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#1b1b1b'; g.lineWidth = mark / 70; g.strokeRect(a - w, b - w, 2 * w, 2 * w); g.strokeStyle = '#fff'; g.lineWidth = mark / 140; g.strokeRect(a - w, b - w, 2 * w, 2 * w); if (names) atlas.names(g, to, size, names, [[me.x, me.y], [x, y]]); return;
    }
    if (preset.placed) spots(mark / 55);
    for (const [k, p] of (stations()?.places ?? []).entries()) if (across < 5000 || (gauge.low && k === nearest())) pumpSign(g, p, cx, cy, scale, size, mark, gauge.low && k === nearest());
    if (preset.park && !preset.race) for (const v of spotsOf(lands[here()]!)) { const [u, w] = to(v.x, v.y), far = across >= 5000; if (v.sort !== 'gas') placeSign(g, v.sort, u, w, mark / (far ? 46 : 28), size); else if (far) pumpSign(g, [v.x, v.y], cx, cy, scale, size, mark / 1.6, false); }
    if (routes()) signpost.draw(g, to, mark, size);
    working()?.drawOn(g, to, mark, size, !!names); jobs.draw(g, to, mark, size);
    if (race && course) drawRoute(g, course, to, mark);
    g.fillStyle = '#1f5fa8'; g.strokeStyle = '#fff'; g.lineWidth = mark / 160; const dots: [number, number, number, string?][] = []; if (!race || race.rivals.length && preset.city) for (const [x, y, cop] of scene.trafficSpots()) dots.push([x, y, cop]); const flees = (hunt || onShift()) && snaps.at(-1)?.pursuit?.who; if (flees) dots.push([flees.x, flees.y, 0, '#ff3b2e'], [flees.x, flees.y, 0, '#ff3b2e']); if (race) for (const [x, y] of scene.rivalSpots()) dots.push([x, y, 0, COATS[dots.reduce((n, d) => n + +!!d[3], 0)]]);
    for (const [tx, ty, cop, coat] of dots) {
      if (cop) g.fillStyle = cop > 1 ? (performance.now() % 700 < 350 ? '#d8261c' : '#0b63ce') : '#1b1b1b'; else g.fillStyle = coat ?? (race ? '#7e8a94' : '#1f5fa8'); const u = (tx - cx) * scale + size / 2, v = (cy - ty) * scale + size / 2; if (u < -4 || v < -4 || u > size + 4 || v > size + 4) continue; g.beginPath(); g.arc(u, v, mark / (cop > 1 ? 34 : cop ? 48 : coat ? 40 : 62), 0, 7); g.fill(); g.stroke(); }
    if (names) atlas.names(g, to, size, names, [[x, y], ...(across < 5000 ? stations()?.places ?? [] : [])], preset.park && !preset.race ? spotsOf(lands[here()]!) : []);
    const e = scene.engine; if (e?.blue) { const edge = (v: number) => Math.max(8, Math.min(size - 8, v)), u = edge((e.x - cx) * scale + size / 2), v = edge((cy - e.y) * scale + size / 2); g.fillStyle = performance.now() % 700 < 350 ? '#d8261c' : '#0b63ce'; g.beginPath(); g.arc(u, v, mark / 30, 0, 7); g.fill(); g.stroke(); } // the fire truck that is on its way, at the edge when farther away
    const arrow = (px: number, py: number, way: number, u: number, color: string) => { g.save(); g.translate(px, py); g.rotate(-way); g.beginPath(); g.moveTo(u * 1.1, 0); g.lineTo(-u * 0.8, u * 0.75); g.lineTo(-u * 0.4, 0); g.lineTo(-u * 0.8, -u * 0.75); g.closePath(); g.fillStyle = color; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = mark / 110; g.stroke(); g.restore(); };
    if (duo?.role && cars[1]) { const at = (id: string) => (car.nodes.length + cars[1].nodes.findIndex(n => n.id === id)) * 3, o = at(cars[1].frame.front), q = at(cars[1].frame.back), edge = (v: number) => Math.max(8, Math.min(size - 8, v)), u = edge((pos[o] - cx) * scale + size / 2), v = edge((cy - pos[o + 1]) * scale + size / 2); arrow(u, v, Math.atan2(pos[o + 1] - pos[q + 1], pos[o] - pos[q]), mark / 19, duo.friend.color ?? COLORS[1][1]); } // the friend, at the edge when farther away
    arrow((x - cx) * scale + size / 2, (cy - y) * scale + size / 2, Math.atan2(pos[f + 1] - pos[b + 1], pos[f] - pos[b]), mark / 22, '#d8261c');
  }

  /** Which gas station is the nearest one, by its number. */
  const nearest = () => { const p = snaps.at(-1)?.pos, all = stations(), n = p && all?.nearest(p[nose], p[nose + 1], snaps.at(-1)!.stirred); return n ? all!.places.findIndex(q => q[0] === n.at[0] && q[1] === n.at[1]) : -1; };
  /** A gas station on the small map. `wanted`: it is shown at the edge even when it is farther away. */
  function pumpSign(g: CanvasRenderingContext2D, [x, y]: [number, number], cx: number, cy: number, scale: number, size: number, mark: number, wanted: boolean) {
    const r = mark / 26, edge = (v: number) => (wanted ? Math.max(r + 3, Math.min(size - r - 3, v)) : v), u = edge((x - cx) * scale + size / 2), v = edge((cy - y) * scale + size / 2); if (u < -r || v < -r || u > size + r || v > size + r) return;
    g.save(); g.translate(u, v); g.scale(r / 10, r / 10); g.beginPath(); g.rect(-10, -10, 20, 20); g.fillStyle = wanted ? '#e0a800' : '#1f7a3a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.fillRect(-6, -6, 8, 13); g.fillStyle = wanted ? '#e0a800' : '#1f7a3a'; g.fillRect(-4.2, -4, 4.4, 3.6); g.beginPath(); g.moveTo(2, 0); g.lineTo(5, 0.5); g.lineTo(5, 5); g.moveTo(5, 0.5); g.lineTo(5.6, -3); g.lineTo(3, -6); g.lineWidth = 1.7; g.strokeStyle = '#fff'; g.stroke(); g.restore();
  }

  /** The gas stations, motels, farms, sights and works of a map, where one turns in to them. */
  function spotsOf(land: Land) { let l = spotted.get(land); if (!l) spotted.set(land, l = venuesOf(land).map(v => { const [x, y] = doorOf(v); return { x, y, name: v.name, sort: v.sort }; }).concat(sightsOf(land))); return l; }
  /** One of them on the maps: a knife and fork, a bed, a works or a star. */
  function placeSign(g: CanvasRenderingContext2D, sort: Sort, u: number, v: number, r: number, size: number) {
    if (u < -r || v < -r || u > size + r || v > size + r) return; g.save(); g.translate(u, v); g.scale(r / 10, r / 10); g.beginPath(); g.rect(-10, -10, 20, 20); g.fillStyle = TINT[sort]; g.fill(); g.lineWidth = 2; g.strokeStyle = g.fillStyle = '#fff'; g.stroke(); g.lineCap = 'round';
    if (sort === 'food') { g.lineWidth = 1.8; g.beginPath(); for (const x of [-5.4, -3.4, -1.4]) { g.moveTo(x, -6); g.lineTo(x, -2); } g.moveTo(-5.4, -2); g.lineTo(-1.4, -2); g.moveTo(-3.4, -2); g.lineTo(-3.4, 6.5); g.moveTo(3.6, 6.5); g.lineTo(3.6, -6); g.stroke(); g.beginPath(); g.ellipse(4.2, -2.6, 1.7, 3.8, 0, 0, 7); g.fill(); }
    else if (sort === 'stay') { g.fillRect(-7, -5, 2, 11); g.fillRect(-7, 1, 14, 2.6); g.fillRect(5, 1, 2, 5); g.fillRect(-1.4, -2.4, 8.4, 3); g.beginPath(); g.arc(-3.3, -1.2, 1.7, 0, 7); g.fill(); }
    else if (sort === 'work') { g.beginPath(); for (const [x, y] of [[-7, 6], [-7, -1], [-3, -4], [-3, -1], [1, -4], [1, -1], [3, -1], [3.6, -7], [5.8, -7], [6.6, 6]]) g.lineTo(x, y); g.fill(); }
    else { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? 3 : 7; g.lineTo(q * Math.cos(a), q * Math.sin(a)); } g.fill(); } g.restore();
  }

  /** The way of a race on the small map, and where it ends. */
  function drawRoute(g: CanvasRenderingContext2D, c: Course, to: (x: number, y: number) => number[], size: number) {
    g.beginPath(); for (let i = 0; i < c.n; i += 4) { const [u, v] = to(c.x[i], c.y[i]); g.lineTo(u, v); } if (c.loop) g.closePath();
    g.lineWidth = size / 44; g.lineJoin = 'round'; g.strokeStyle = '#d8261ccc'; g.stroke();
    const p = onCourse(c, c.loop ? 0 : c.finish, 0), [u, v] = to(p.x, p.y), r = size / 36; for (let k = 0; k < 9; k++) { g.fillStyle = k % 2 ? '#fff' : '#1b1b1b'; g.fillRect(u - r * 1.5 + k % 3 * r, v - r * 1.5 + Math.floor(k / 3) * r, r, r); }
  }

  // ---- laps on the race track. The best one is remembered for every car and way of handling.
  const lapKey = () => `${picks.vehicle} ${picks.handling}`;
  let bests: Record<string, { time: number; trace: number[] }> = {}, praised = 0;
  try { const kept = JSON.parse(localStorage.getItem('laps') ?? '{}'); for (const [k, v] of Object.entries(kept ?? {}) as [string, any][]) if (v?.time > 0 && Array.isArray(v.trace) && v.trace.every((n: unknown) => typeof n === 'number')) bests[k] = v; } catch { /* private window, or not ours */ }
  function newLaps() { if (!laps) return; laps.reset(); laps.best = bests[lapKey()]; praised = 0; showLaps(); }
  function lapOn(s: Snapshot) {
    const p = s.pos, x = (p[nose] + p[tail]) / 2, y = (p[nose + 1] + p[tail + 1]) / 2;
    if (!laps!.update(x, y, s.stats.time)) return;
    const best = laps!.best!; bests[lapKey()] = { time: best.time, trace: best.trace.map(v => Math.round(v * 100) / 100) }; praised = performance.now() + 6000;
    try { localStorage.setItem('laps', JSON.stringify(bests)); } catch { /* private window */ }
  }
  function showLaps() {
    if (!laps) return; const t = laps.times, ahead = t.ahead ?? 0, e = $('lapGap');
    say('lapNumber', t.lap ? `Lap ${t.lap}` : 'Warm-up lap'); say('lapNow', t.lap ? lapTime(t.now).slice(0, -2) : '0:00.0');
    say('lapGap', t.ahead === undefined ? '' : `${ahead < 0 ? '−' : '+'}${Math.abs(ahead).toFixed(2)}`); e.className = ahead < 0 ? 'fast' : 'slow';
    say('lapLast', lapTime(t.last) + (t.last !== undefined && t.lastCut ? ' *' : '')); say('lapBest', lapTime(t.best));
    say('lapSays', t.wrong ? 'Wrong way' : performance.now() < praised ? 'New best lap' : t.cut ? 'Off the track: this lap does not count' : t.lap ? '' : 'The clock starts at the line');
  }
  $('lapForget').onclick = () => { delete bests[lapKey()]; if (laps) laps.best = undefined; try { localStorage.setItem('laps', JSON.stringify(bests)); } catch { /* private window */ } showLaps(); $('lapForget').blur(); };

  // ---- the trails of the off-road map
  const trails = new Trails(); try { trails.restore(JSON.parse(localStorage.getItem('trails') ?? 'null')); } catch { /* private window, or not ours */ }
  /** Whether there are trails on this map, and where their middle lies: in the region the canyon is only a part of it. */
  function hasTrails() { return !!(preset.rough || preset.region); }
  function dry() { return preset.region ? SOUTH : [0, 0]; }
  const shifted = (p: Place): Place => ({ ...p, x: p.x + dry()[0], y: p.y + dry()[1] });
  /** Repair goes back to the start of the trail that was being tried; on the long road only to before the last obstacle. */
  function trailBack(by: number): Place | undefined { const p = snaps.at(-1)?.pos, f = by && cars[1] ? (car.nodes.length + cars[1].nodes.findIndex(n => n.id === cars[1].frame.front)) * 3 : nose, x = p ? p[f] - dry()[0] : 0, y = p ? p[f + 1] - dry()[1] : 0, t = p && (f === nose ? trails.near(x, y) : Trails.on(x, y)), at = t && PLACES.find(q => q.id === t.id); if (t?.kind === 'road') return shifted(backOn(x, y)); return at && shifted({ x: at.x, y: at.y, heading: at.heading }); }
  let pointed = false; // where the trails are, once a visit
  function trailOn(s: Snapshot) {
    if (!pointed && preset.rough && s.stats.time > 0.4) { pointed = true; note(`Follow the colored signs, or pick a trail in the panel${document.body.classList.contains('new') ? ' (Tab, World)' : ''}.`); }
    const p = s.pos; if (!trails.update((p[nose] + p[tail]) / 2 - dry()[0], (p[nose + 1] + p[tail + 1]) / 2 - dry()[1], (p[nose + 2] + p[tail + 2]) / 2, s.stats.time, picks.vehicle)) return;
    try { localStorage.setItem('trails', JSON.stringify(trails.bests)); } catch { /* private window */ } listTrails();
  }
  const bestOf = (t: typeof TRIALS[number]) => { const b = trails.best(picks.vehicle, t); return b.time !== undefined ? lapTime(b.time).slice(0, -2) : b.high ? `${b.high.toFixed(0)} of ${t.climb!.toFixed(0)} m` : ''; };
  function showTrail() {
    const r = trails.run; $('trail').classList.toggle('seen', !!r); if (!r) return; const t = r.trail;
    say('trailName', t.name.charAt(0) + t.name.slice(1).toLowerCase()); say('trailLevel', LEVELS[t.level]); say('trailNow', lapTime(r.time).slice(0, -2)); say('trailWhat', t.climb ? 'Height' : 'Way'); say('trailFar', t.climb ? `${Math.max(0, r.high).toFixed(0)} of ${t.climb.toFixed(0)} m` : `${Math.round(r.part * 100)} %`); say('trailBest', bestOf(t) || '–');
    say('trailSays', r.state === 'done' ? (r.record ? 'Done. Your best with this vehicle' : 'Done') : r.state === 'over' ? (r.record ? 'Your highest climb with this vehicle. R: try again' : t.kind === 'road' ? `Off the road. R: back onto it, for ${COST} s` : 'Off the trail. R: back to its start') : r.time < 6 ? t.about : soiled(snaps.at(-1)?.soil));
  }
  /** What sticks to the tires, and what that does on firm ground. */
  function soiled(soil?: Float32Array) { if (!soil) return ''; let mud = 0, sand = 0; for (let k = 0; k < 4; k++) { mud += Math.max(0, soil[k]) / 4; sand += Math.max(0, -soil[k]) / 4; } return mud > 0.25 ? `Tires full of mud, ${Math.round(mud * 100)} %: slippery until it has flown off` : sand > 0.5 ? 'Sand on the tires: a little less grip' : ''; }
  /** All of them in the panel, with the best result of this vehicle. */
  function smoothGround() {
    if (duo?.role === 'guest') return note('The host smooths the ground.'); scene.ruts.clear(); scene.ruts.fresh = false; leveled = run; worker.postMessage({ type: 'level' } satisfies ToWorker); duo?.smoothed(); note('Mud and sand are smooth again.');
  }
  function listTrails() {
    const go = (id: string) => { if (duo?.role === 'guest') return note('The host chooses the trail.'); const p = PLACES.find(q => q.id === id)!; crash(true, 0, shifted({ x: p.x, y: p.y, heading: p.heading })); (document.activeElement as HTMLElement | null)?.blur(); }, set = (...b: HTMLElement[]) => { const d = document.createElement('div'); d.className = 'set'; d.append(...b); return d; };
    const rows = (kind: string) => set(...TRIALS.filter(t => t.kind === kind).map(t => { const b = button('', () => go(t.id), t.id), dot = document.createElement('i'), best = document.createElement('span'); dot.style.background = HUES[t.level]; best.textContent = bestOf(t); b.append(dot, t.name.charAt(0) + t.name.slice(1).toLowerCase(), best); b.title = `${LEVELS[t.level]}. ${t.about}`; return b; })), head = (s: string) => { const h = document.createElement('h3'); h.textContent = s; return h; };
    $('trailList').replaceChildren(set(button('Base camp', () => go('camp'), 'camp')), head('Long road'), rows('road'), head('Hill climbs'), rows('climb'), head('Rock crawling'), rows('crawl'), head('Logs, mud, sand and water'), rows('lane'), set(button('Smooth out all ruts', smoothGround, 'level', 'They stay until then, also after a repair')));
  }
  listTrails();

  /** Writes a text only when it has changed: every change makes the browser lay out the page again. */
  const say = (id: string, text: string) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };
  /** Whether the player's car is an electric one, and what sits at the front of any. */
  const gearName = (g: number) => (g < 0 ? 'R' : g === 0 ? 'N' : current() ? 'D' : String(g)), redline = () => { const more = preset.drive && real() ? moreNow() : undefined; if (spins.more !== more || spins.of !== vehicles[0]) Object.assign(spins, { more, of: vehicles[0], red: redlineOf(vehicleOf(vehicles[0]), more ?? {}) }); return spins.red; };
  const spins: { more?: Upgrades; of: string; red: number } = { of: '', red: 6000 }; // where the red part of the dial begins
  const current = (which = 0) => electric(vehicleOf(vehicles[which])), blockOf = (which: number) => (current(which) ? 'Front motor' : 'Engine');
  function readout(s: Snapshot, [dent, other] = [maxDent, otherDent]) {
    const t = s.stats, e = t.startEnergy || 1, mine = s.cars?.[focus];
    say('v', ((mine ? mine.speed : Math.hypot(t.vx, t.vy)) * 3.6).toFixed(0));
    say('dent', dentCm(mine ? mine.dent : dent));
    say('g', (mine ?? t).peakG.toFixed(0));
    say('broken', String(mine ? mine.broken : t.brokenBeams));
    const rows = $('results').querySelectorAll('tbody tr');
    s.cars?.forEach((c, k) => { const hit = c.hitAt >= 0; [hit ? (c.hitSpeed * 3.6).toFixed(0) : '–', hit ? (c.change * 3.6).toFixed(0) : '–', hit ? c.peakG.toFixed(0) : '–', dentCm(c.dent)].forEach((v, i) => { const d = rows[k]?.children[i + 1]; if (d && d.textContent !== v) d.textContent = v; }); });
    say('mine', `${mine && !derby ? COLORS[preset.cars![focus].paint][0] : dressed()?.color ? 'Your' : 'Red'} ${vehicles[mine ? focus : 0] === 'tank' ? 'tank' : 'car'}`); say('theirs', `${duo?.role ? 'Your friend\'s' : 'Blue'} ${vehicles[1] === 'tank' ? 'tank' : 'car'}`);
    say('gear', gearName(t.gear)); showAxles();
    say('turnsName', current() ? 'Motor speed' : 'Engine speed'); say('powerName', current() ? 'Motor power' : 'Engine power'); say('heatName', current() ? 'Motors' : 'Engine');
    if (tune.open && s.forces) { const f = s.forces, a = [0, 1].map(k => Math.asin(Math.max(-1, Math.min(1, f[22 + k * 20] * f[12] + f[23 + k * 20] * f[13] + f[24 + k * 20] * f[14]))) * 57.3); say('turned', `${Math.abs((a[0] + a[1]) / 2).toFixed(0)}°`); }
    if (crew.seen) writeDummy(s);
    if (impact) writeImpact(s.impacts, focus * IMPACT, t.time, blows);
    if (forces && s.forces) { writeForces(s.forces, felt, t.time, cells); felt = { f: s.forces, time: t.time }; }
    const p = extraPower(); $('extraPower').hidden = !(p.nitro || p.motor); if (p.nitro || p.motor) { $('hasMotor').hidden = $('hasBattery').hidden = !p.motor; $('hasNitro').hidden = !p.nitro; if (p.motor) { say('battery', moreNow()?.hybrid === 'endless' ? '∞' : `${Math.round(t.charge * 100)}%`); const kw = Math.round(t.motor / 5) * 5; say('motor', kw < 0 ? `+${-kw}` : String(kw)); say('motorName', kw < 0 ? 'Recharging' : 'Electric motor'); } if (p.nitro) say('nitro', `${Math.round(t.nitro * 100)}%`); }
    say('rpm', String(Math.round(t.rpm / 50) * 50));
    say('engine', `${Math.round(t.engine * 100)}%`);
    const partsLine = (which: number) => {
      const car = cars[which];
      const named = (state: number) => car.parts.filter((p, i) => s.parts[which][i] === state && p.id !== 'engine').map(p => p.label).join(', ');
      const loose = named(1), off = named(2);
      return [off && `Came off: ${off}.`, loose && `Hanging loose: ${loose}.`, ['', `${blockOf(which)} partly torn from its mounts.`, `${blockOf(which)} torn from its mounts.`][s.parts[which][car.parts.findIndex(p => p.id === 'engine')]]].filter(Boolean).join(' ') || 'All parts attached.';
    };
    say('parts', partsLine(mine ? focus : 0));
    const at = [0]; for (const c of cars) at.push(at.at(-1)! + c.beams.length + c.struts.length);
    if (mine) maps[0].update(s.strain.subarray(at[focus], at[focus + 1]), s.parts[focus]);
    else s.parts.slice(0, preset.other ? 2 : 1).forEach((p, c) => maps[c].update(s.strain.subarray(at[c], at[c + 1]), p));
    $('other').hidden = !preset.other || !!mine;
    const hung = trailerOf(), on = s.hitched?.[hung - (vehicles.length - (preset.tows?.length ?? 0))]; $('towed').hidden = hung < 0; document.body.dataset.hitched = s.hitched?.map(Number).join('') ?? '';
    if (hung >= 0 && s.parts[hung]) { maps[2].update(s.strain.subarray(at[hung], at[hung + 1]), s.parts[hung]); say('towedSays', `${on === false ? 'Torn off the coupling.' : 'On the coupling.'} ${partsLine(hung)}`); }
    if (preset.other && !mine) say('otherCar', `Dent ${dentCm(other)} cm. ${partsLine(1)}`);
    showWater(s); const wants = gauge.update(s, preset.drive && !planner.editing && !drag && !derby ? tankOf(vehicles[0], real() ? moreNow()?.own : undefined) : undefined, !replay, s.pos[nose], s.pos[nose + 1], stations()), dry = isDry(t, current());
    const bad = preset.drive && !planner.editing ? faults(t, car, s.parts[0], breakdowns, s.tanks?.[0], current(), wants, dry) : undefined, warn = !!bad && (bad.list.length > 0 || bad.heat !== undefined);
    $('faults').hidden = !warn; document.body.dataset.faults = bad?.list.join(' ') ?? '';
    if (bad && warn) {
      say('faultsText', bad.list.join('\n')); $('faults').classList.toggle('hot', bad.hot); $('faultsHeat').hidden = bad.heat === undefined;
      if (bad.heat !== undefined) { say('faultsDegrees', `${bad.heat.toFixed(0)} °C`); $('faultsBar').style.width = `${Math.max(4, Math.min(100, (bad.heat - 60) / 0.9)).toFixed(0)}%`; }
    }
    const front = car.parts.flatMap((p, i) => (/^wheelF/.test(p.id) ? [s.parts[0][i]] : []));
    const over = s.pos[roof] - s.pos[floor] < 0.3;
    const mine0 = s.tanks?.[0], gone = mine0 && (mine0[T.dead] || (mine0[T.broken] && mine0[T.broken + 1]));
    if (mine0 && preset.drive) { const left = mine0[T.reload], far = mine0[T.what] ? Math.hypot(mine0[T.at] - s.pos[floor - 2], mine0[T.at + 1] - s.pos[floor - 1]) : 0; say('gunState', mine0[T.dead] ? 'Destroyed' : left > 0 ? `Loading ${left.toFixed(1)} s` : 'Loaded'); document.body.dataset.aim = String(mine0[T.what]); say('gunFar', far ? `${far.toFixed(0)} m` : 'Out of range'); say('gunDid', lastShot(shots.all, s.stats.time)); $('loading').style.width = `${(100 - left / RELOAD * 100).toFixed(0)}%`; $('gun').classList.toggle('ready', left <= 0 && !mine0[T.dead]); }
    const holed = pierced.count(s.stats.time), some = holed.through + holed.marks + holed.pieces > 0; $('holes').hidden = !some; $('seeHits').textContent = scene.flying ? 'Back (J)' : 'See hits (J)'; document.body.dataset.holes = `${holed.through} ${holed.marks}`;
    if (some) { say('holeCount', `${holed.through} hole${holed.through === 1 ? '' : 's'}`); say('holeSizes', holed.through ? (holed.big - holed.small < 1 ? `${holed.big.toFixed(0)} mm` : `${holed.small.toFixed(1)} to ${holed.big.toFixed(0)} mm`) : ''); say('holePits', holed.marks ? `${holed.marks} pits, not through` : ''); say('ripped', holed.pieces ? `${holed.pieces} piece${holed.pieces === 1 ? '' : 's'} of the body torn off` : ''); }
    const wet = !!(preset.park || preset.city) && s.pos[floor] < WATER - 0.2;
    $('stuck').hidden = !preset.drive || !!derby || !(over || wet || (t.engine < 0.05 && !dry) || (front.length > 0 && front.every(v => v === 2)) || !!gone);
    const what = car.tank ? 'tank' : 'car';
    if (working()) say('stuck', `${wet ? `The ${what} is in the lake.` : over ? `The ${what} is on its side or roof.` : `The ${what} cannot drive any more.`} Press R for help.`); else say('stuck', `${wet ? `The ${what} is in the lake.` : over ? `The ${what} is on its side or roof.` : `The ${what} cannot drive any more.`} ${preset.park ? preset.race ? 'Press R to go back onto the track.' : preset.rough ? 'Press R to go back to the start of the trail, or to the nearest road.' : 'Press R to go on from the nearest road.' : 'Repair it to go on.'}`);
    const energy = { moving: t.kinetic, bent: t.plastic + t.fracture, heat: t.damping + t.friction + Math.max(t.stored, 0) };
    for (const [id, v] of Object.entries(energy)) {
      const pct = Math.min(100, Math.max(0, v / e * 100));
      $(id).style.width = `${pct}%`; say(id + 'Out', `${pct.toFixed(0)}%`);
    }
    slowFrom = s.behind && !paused ? slowFrom || performance.now() : 0; const late = slowFrom > 0 && performance.now() - slowFrom > 2500; // a short hitch is nothing to talk about
    say('status', paused ? 'Paused'
      : late ? `A lot is happening: time runs a little slower. The physics works on ${(s.cores ?? 1) > 1 ? `${s.cores} processor cores, and they are` : 'one processor core, and that one is'} busy`
      : `${s.rate === 1 ? 'Real time' : `Slow motion, 1/${Math.round(1 / s.rate)}`}. Physics uses ${(s.load * 100).toFixed(0)}% of real time on ${(s.cores ?? 1) > 1 ? `${s.cores} cores` : 'one core'}`); document.body.dataset.cores = String(s.cores ?? 1); $('status').classList.toggle('usual', $('status').textContent!.startsWith('Real time'));
    let civil = 0, sorts = 0; if (s.traffic) for (let o = 15; o < s.traffic.length; o += PACK) if (!s.traffic[o]) { civil++; sorts |= 1 << s.traffic[o + 1]; }
    document.body.dataset.traffic = String(civil); document.body.dataset.kinds = KINDS.filter((_, k) => sorts >> k & 1).join(); document.body.dataset.waiting = String(scene.waiting); document.body.dataset.seats = scene.seatsShown; showChase(s);
    $<HTMLButtonElement>('replay').disabled = !replay && !tape.ready;
    document.body.dataset.tape = `${tape.frames.length} moments, ${(tape.size / 1e6).toFixed(0)} MB`;
    document.body.dataset.marks = String(scene.tireMarks.quads); document.body.dataset.ruts = `${scene.ruts.tiles.size} ${scene.rutted}`; document.body.dataset.wet = String(scene.wet); document.body.dataset.time = t.time.toFixed(3);
    if (career?.on && duo?.role) { career.end(); note('The career is saved. You find it in the menu.'); }
    if (!working()) freely(s); showKeys(s);
    if (working() && !replay && s.run === run) career!.drives(s, s.pos[nose], s.pos[nose + 1], Math.atan2(s.pos[nose + 1] - s.pos[tail + 1], s.pos[nose] - s.pos[tail]), s.pos[nose + 2] - 0.4);
    document.body.dataset.run = `${preset.id}-${s.run}`; // lets the browser test tell runs apart
  }

  /** The speed limit, and what the police are doing. */
  function showChase(s: Snapshot) {
    const p = s.police, box = $('police'), sign = $('limit'), kmh = Math.hypot(s.stats.vx, s.stats.vy) * 3.6, on = !!p && p.state !== 'calm';
    const aims = gasAims(), top = race ? 0 : p?.limit || (aims ? s.posted : 0) || 0, way = $('gasSays'); way.hidden = !aims || !!replay; if (aims) { const says = taps.full ? 'Full power' : 'To the limit'; if (way.textContent !== says) { way.textContent = says; way.title = taps.full ? 'Tap W once: it keeps to the limit again' : 'Tap W twice: full power'; } way.classList.toggle('full', taps.full); document.body.dataset.gas = taps.full ? 'full' : 'limit'; } else delete document.body.dataset.gas;
    sign.hidden = !top; if (top) { sign.textContent = String(top); sign.setAttribute('aria-label', `Speed limit ${top}`); sign.classList.toggle('over', kmh > top + 5); }
    document.body.classList.toggle('wanted', on); document.body.dataset.police = p?.state ?? 'off'; box.hidden = !on;
    if (!p || !on) return;
    box.classList.toggle('on', p.state !== 'away');
    const title = { chase: 'Police chase', lost: 'Out of sight', busted: 'Busted', away: 'You got away', calm: '' }[p.state], n = `${p.units} police car${p.units === 1 ? '' : 's'} after you`;
    const text = p.state === 'chase' ? p.note || n : p.state === 'lost' ? `Stay hidden for ${Math.ceil(p.left)} s` : p.state === 'busted' ? (race ? 'That was your race.' : working() ? 'You have to pay a fine. Drive on.' : 'They let you go with a warning. Drive on.') : 'The police have lost you.';
    const [b, span] = [box.querySelector('b')!, box.querySelector('span')!]; if (b.textContent !== title) b.textContent = title; if (span.textContent !== text) span.textContent = text;
    box.querySelector('em')!.textContent = p.level ? '●'.repeat(p.level) + '○'.repeat(Math.max(0, (hunt ? 6 : 4) - p.level)) : '';
  }

  // Trailers in free drive: those that have been set down on this map, and the one behind the car. The career has its own.
  const loose = { list: [] as Trailer[], picked: undefined as ((c: Id | undefined) => void) | undefined, at: undefined as { x: number; y: number; v: number; heading: number } | undefined, prompt: undefined as ReturnType<Trailers['prompt']> };
  const ofLoose = () => { const t = towed(), on = loose.list.find(q => q.on); if (on && on.kind !== t) loose.list = loose.list.filter(q => q !== on); if (t && !loose.list.some(q => q.on)) loose.list.push({ kind: t, on: true }); return loose.list; }, tinted = (id: Id) => styles[id]?.color ?? COLORS[0][1], looseCar = { all: ofLoose, vehicle: (id: Id) => String(id), color: tinted };
  const restage = () => { if (working()) return; tidy(ofLoose(), picks.vehicle, () => true); stage = stageOf(looseCar); const on = loose.list.find(t => t.on); rider = on && riderOn(on, looseCar); };
  const looseRigs = new Trailers({
    ...looseCar, here: () => loose.at, me: () => picks.vehicle, name: id => `the ${vehicleOf(String(id)).name}`, others: () => { const l = ofLoose(); return VEHICLES.map(v => v.id).filter(v => v !== picks.vehicle && canRide(v) && !l.some(t => t.load?.car === v || t.front?.car === v)); }, busy: () => (jobs.kind ? 'Not while you work.' : menu.open || replay || !staging() ? 'Not now.' : false),
    ask: () => new Promise(done => { const n = ++asks; asked1.set(n, done); send({ type: 'keep', ask: n }); setTimeout(() => { if (asked1.delete(n)) done(undefined); }, 2500); }), note, height: heightAt, body: () => (cars[0] && snaps.at(-1) ? { file: cars[0], pos: snaps.at(-1)!.pos } : undefined),
    choose: (title, list) => pickRide(title, list, f => { loose.picked = f; }),
    go: (id, at) => {
      const on = loose.list.find(t => t.on); picks.vehicle = String(id); towing.car = towing.truck = ''; if (on) towing[towKind()] = on.kind; restage(); home = preset.yard ? at : undefined; preset = withTrailer(PRESETS.find(p => p.id === preset.id)!); wear(wanted(), build, eachBuild()); scene.setPreset(preset); showFlying(); sendTuning(); crash(true, 0, at); face.present(); sync();
    },
  });
  $('ridePick').addEventListener('close', () => { loose.picked?.(undefined); loose.picked = undefined; });
  const rigs = () => (working() ? career!.rigs : looseRigs), towing1 = () => !armed() && !replay && !planner.editing && !document.querySelector('dialog[open]') && staging();
  $('trailerOff').onclick = () => { $('trailerOff').blur(); void rigs().couple(); }; $('trailerRamps').onclick = () => { $('trailerRamps').blur(); void rigs().ramps(); };
  /** In free drive: where the car is, and what can be done with the trailer beside it. */
  const freely = (s: Snapshot) => {
    const p = s.pos, may = staging() && s.run === run && !replay && !preset.tumble; loose.at = may ? { x: p[nose], y: p[nose + 1], v: Math.hypot(s.stats.vx, s.stats.vy), heading: Math.atan2(p[nose + 1] - p[tail + 1], p[nose] - p[tail]) } : undefined;
    const q = may && loose.list.some(t => t.at) ? looseRigs.prompt() : undefined; loose.prompt = q; document.body.classList.toggle('rigging', !!q); $('visit').hidden = !q; if (!q) return;
    say('visitName', q.title.replace(/^Your /, 'The ')); say('visitSays', q.text); say('visitGo', `${q.go} (X)`); $('visitGo').hidden = !q.go; $('visitMore').hidden = true;
  };
  $('visitGo').addEventListener('click', () => { if (!working()) loose.prompt?.act?.(); });
  /** The buttons for the trailer behind the car, whenever it stands still. */
  const showKeys = (s: Snapshot) => {
    const slow = Math.hypot(s.stats.vx, s.stats.vy) < 2.5 && staging() && !replay && s.hitched?.[0] !== false, t = working() ? career!.hooked ? career!.rigs.on : undefined : jobs.kind ? undefined : looseRigs.on; const show = slow && !!t; $('trailerKeys').hidden = !show; if (t) $('trailerRamps').hidden = t.kind !== 'carrier';
  };

  // The career: its own cars and money, on the map of the whole region. While it goes on, what the player has chosen for free drive is put aside, and it comes back afterwards.
  const KEPT = ['tuning', 'style', 'vehicle', 'handling'];
  career = new CareerView({
    note, land: () => (preset.region ? lands[here()] : undefined), hire: w => { jobs.hired = w ? `Pays about ${career!.now ? moneyOf(career!.now.q.pay) : ''}` : ''; jobs.begin(); jobs.sync(); send(w ? { type: 'job', kind: w.task ? undefined : w.kind as JobKind, plan: w.plan, task: w.task, seed: w.seed } : { type: 'job' }); },
    start: d => {
      if (tune.open) tune.close(); if (replay) leave(); picks.vehicle = d.vehicle; picks.handling = 'realistic'; tuned[d.vehicle] = structuredClone(d.tuning); styles[d.vehicle] = Object.keys(d.style).length ? { ...d.style } : undefined; towing.car = towing.truck = ''; if (d.trailer) towing[towKind()] = d.trailer; stage = d.stage; rider = d.rider; restart = false; begins = d.race ? undefined : d.at; const w = career!.work; jobs.hired = w ? `Pays about ${moneyOf(career!.now!.q.pay)}` : ''; jobs.sync();
      if (vehicles[0] === d.vehicle) scene.setCars(models()); byCareer = true; try { choose(PRESETS.findIndex(p => p.region), d.race); } finally { byCareer = false; } sendTuning();
    },
    rig: (vehicle, at) => { const h = heightAt()!; return rigOf(carOf(vehicle, 'fine'), h, at); }, onto: rig => onto(rig, cars[0], snaps.at(-1)?.pos ?? new Float32Array(cars[0].nodes.length * 3)), rider: (rig, color) => riderOf(rig, cars[0], vehicles[0], color, snaps.at(-1)!.pos),
    ask: () => new Promise(done => { const n = ++asks; asked1.set(n, done); send({ type: 'keep', ask: n }); setTimeout(() => { if (asked1.delete(n)) done(undefined); }, 2500); }),
    way: (x, y, name) => { const l = lands[here()]; if (l) signpost.set(l, x, y, name); }, noWay: () => signpost.remove(), garage: () => openTune(), workshop: () => openWorkshop(), shut: () => { if (tune.open) tune.close(); else career?.leaveParts(); }, road: (x, y, heading, z) => nearestRoad(lands[here()]!, x, y, heading, z),
    look: () => { const t = tuned[picks.vehicle]; return { more: t?.more ?? {}, style: styles[picks.vehicle] ?? {}, front: t?.front }; },
    put: (t, s) => { tuned[picks.vehicle] = structuredClone(t); styles[picks.vehicle] = Object.keys(s).length ? { ...s } : undefined; restart = false; scene.setCars(models()); scene.setPreset(preset); sendTuning(); showTuning(); crash(); },
    opened: () => { $('faultsFix').textContent = career?.on ? 'Help (R)' : 'Repair (R)'; if (!freePlay && career?.on) { const old = { picks: { ...picks }, tuned, styles: { ...styles }, towing: { ...towing } }, stored: Record<string, string | null> = {}; try { for (const k of KEPT) stored[k] = localStorage.getItem(k); localStorage.setItem('freePlay', JSON.stringify(stored)); } catch { /* private window */ }
        freePlay = () => { Object.assign(picks, { vehicle: old.picks.vehicle, handling: old.picks.handling }); tuned = old.tuned; for (const v of VEHICLES) styles[v.id] = old.styles[v.id]; Object.assign(towing, { car: '', truck: '' }, old.towing); try { for (const [k, v] of Object.entries(stored)) if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); localStorage.removeItem('freePlay'); } catch { /* private window */ } };
        tuned = {}; for (const v of VEHICLES) styles[v.id] = undefined; send({ type: 'police', on: true }); send({ type: 'breakdowns', on: true }); send({ type: 'fuel', on: true, haste: gauge.haste }); }
      if (menu.open) menu.close(); release(); sound.hush(); tell(); },
    closed: () => { const w = career?.wear; if (w && working()) { tuned[picks.vehicle] = { ...tuned[picks.vehicle], worn: w }; sendTuning(); } tell(); sync(); },
    height: heightAt, body: () => (cars[0] && snaps.at(-1) ? { file: cars[0], pos: snaps.at(-1)!.pos } : undefined),
    leave: () => { stage = rider = undefined; loose.list = []; scene.setStage([]); freePlay?.(); freePlay = undefined; $('faultsFix').textContent = 'Repair (R)'; scene.setCars(models()); jobs.hired = ''; jobs.sync(); signpost.remove(); if (tune.open) tune.close(); send({ type: 'police', on: cops }); send({ type: 'breakdowns', on: breakdowns }); gauge.set(gauge.on, gauge.haste); sendTuning(); },
    used: how => { if (how < 0) choose(PRESETS.findIndex(p => p.id === 'region')); else crash(); },
    forge: o => new Promise(done => { const w = new PhysicsWorker(), end = (k?: Kept) => { clearTimeout(late); w.terminate(); done(k); }, late = setTimeout(end, 40000); w.onerror = () => end(); w.onmessage = ({ data }: MessageEvent<FromWorker>) => { if (data.type === 'forged') end(data.kept); }; w.postMessage({ type: 'forge', vehicle: o.vehicle, how: o.hit!.how, speed: o.hit!.speed } satisfies ToWorker); }),
  });
  addEventListener('pagehide', () => career?.leaving()); document.addEventListener('visibilitychange', () => { if (document.hidden) career?.leaving(); });

  let look: Look = 'new'; try { if (localStorage.getItem('look') === 'classic') look = 'classic'; } catch { /* private window */ }
  face.set(look, false); choose(0);
  openMenu(false); duo.invited();
  requestAnimationFrame(frame);
  setTimeout(() => sound.prepare(), 300);
}

/** A map from above in square pieces, and where the middle of each lies. */
type Chart = { c: HTMLCanvasElement; x: number; y: number }[];
function chartOf(land: Land): Chart {
  if (!land.areas) return [{ c: land.city ? drawCityChart(land) : drawChart(land), x: 0, y: 0 }]; const all: Chart = [{ c: drawCityChart(land), x: 0, y: 0 }, ...land.areas.map(a => ({ c: drawChart(a.land, true, a.dy), x: a.dx, y: a.dy }))], passes = [...land.roads.slice(land.areas[0].road - 2, land.areas[0].road), ...land.roads.slice(land.areas[2].road)];
  for (const { c, x, y } of all) { const g = c.getContext('2d')!, k = c.width / SIZE; g.lineJoin = g.lineCap = 'round'; for (const [wide, color] of [[7, '#4b4a45'], [5, '#ffffff']] as const) for (const r of passes) { g.beginPath(); for (let i = 0; i < r.points.length; i += 9) g.lineTo((r.points[i] - x + HALF) * k, (HALF - r.points[i + 1] + y) * k); g.lineWidth = wide * c.width / 2048; g.strokeStyle = r.kind === HIGHWAY && color === '#ffffff' ? '#f7c600' : color; g.stroke(); } }
  return all;
}
/** The whole park from above. `at`: it is a part of the region; `south`: where its middle lies there. */
function drawChart(land: Land, at = false, south = 0) {
  const N = land.patches ? 2048 : 1024, step = (SIDE - 1) / N, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!, img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = Math.min(SIDE - 2, (N - 1 - y) * step + 1) * SIDE + x * step, h = land.height[o], light = Math.max(0.7, Math.min(1.25, 1 - (land.height[o + 1] - h - land.height[o + SIDE] + h) * 0.3)), wood = land.woods[o] / 255, q = (y * N + x) * 4;
    const [r, v, b] = south || at ? tone(wood, light, h < WATER, (y / N - 0.5) * SIZE - south) : land.patches ? (h < WATER ? [120, 170, 196] : [(222 + 18 * wood) * light, (186 + 36 * wood) * light, (146 + 34 * wood) * light]) : h < WATER ? [120, 170, 196] : [(214 - 74 * wood) * light, (219 - 42 * wood) * light, (180 - 64 * wood) * light];
    img.data[q] = r; img.data[q + 1] = v; img.data[q + 2] = b; img.data[q + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.lineJoin = g.lineCap = 'round';
  for (const casing of [true, false]) for (const r of [...land.roads].reverse()) {
    g.beginPath(); for (let i = 0; i < r.points.length; i += 9) g.lineTo((r.points[i] + HALF) / SIZE * N, (HALF - r.points[i + 1]) / SIZE * N);
    const wide = r.kind === HIGHWAY ? 7 : r.kind === ASPHALT ? 4.4 : 3;
    g.lineWidth = wide + (casing ? 2 : 0); g.strokeStyle = casing ? '#4b4a45' : r.kind === HIGHWAY ? '#f7c600' : r.kind === ASPHALT ? '#ffffff' : land.patches ? '#fff3dd' : '#c79a62'; g.stroke();
  }
  if (land.patches) for (const t of TRIALS) { // each trail in its color, with a dot at its start
    const to = ([x, y]: number[]): [number, number] => [(x + HALF) / SIZE * N, (HALF - y) / SIZE * N]; g.beginPath(); for (const p of t.way) g.lineTo(...to(p)); g.lineWidth = 3.4; g.strokeStyle = HUES[t.level]; g.stroke(); g.beginPath(); g.arc(...to(t.way[0]), 3.6, 0, 7); g.fillStyle = HUES[t.level]; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#fff'; g.stroke();
  }
  return c;
}

/** Whole centimetres. Settling on its springs and full gas also move a car's structure by up to 2 cm: that is no dent. */
const dentCm = (m: number) => (m < 0.02 ? '0' : (m * 100).toFixed(0));

function button(label: string, act: () => void, v: string, about = '') {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label; b.dataset.v = v; b.onclick = act;
  if (about) { const s = document.createElement('small'); s.textContent = about; b.append(s); }
  return b;
}
function fail(message: string) { $('fail').textContent = message; $('fail').hidden = false; }

void isolate().then(start);
