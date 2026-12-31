// What the game can do and which keys do it: one list, shown in the menu of both looks. It opens at what the player is doing right now (F1), and can be searched.
type Item = [name: string, keys: string, about: string];
export type Topic = 'start' | 'drive' | 'view' | 'gears' | 'cable' | 'trailer' | 'care' | 'police' | 'career' | 'fire' | 'tank' | 'replay' | 'go' | 'map' | 'build' | 'compete' | 'crash' | 'duo';
/** Keys: a space between two of them, `+` for held together, `_` for a space inside a name, `/` alone for "or". `@Code` is a key named by its place on the keyboard, because its sign differs from country to country. */
const TOPICS: { id: Topic; name: string; about: string; items: Item[] }[] = [
  { id: 'start', name: 'The basics', about: 'With these you can play everything. On a phone or tablet the same things are buttons on the picture.', items: [
    ['Drive', 'W A S D', 'Gas, left, brake, right. The arrow keys do the same. S brakes first and then drives backwards.'],
    ['Handbrake', 'Space', 'Off the gas it slows the car. With gas and steering it swings the tail out.'],
    ['Repair', 'R', 'Everything is whole again and the tank is full. In the park, the city and the canyon you stand on the nearest road. In the career R opens the help instead.'],
    ['Menu', 'Esc', 'Holds the game and opens this menu. Esc also closes any window.'],
    ['This help', 'F1 / ?', 'Opens these pages at what you are doing at the moment.'],
    ['Panel', 'Tab', 'New look: numbers, damage and settings slide in at the right, and out again.'],
    ['Pause', 'P', 'Stops everything. P again goes on.'],
    ['Sound', 'M', 'On and off.'],
  ] },
  { id: 'drive', name: 'Steering and signals', about: 'How the car reacts, and everything it shows to others.', items: [
    ['Handling', 'H', 'Realistic: real grip, weight and engine. Easy: forgiving, without tuning.'],
    ['Way of steering', 'V', 'Four ways in turn: direct, smooth, the mouse left and right, or the mouse on the steering wheel in the picture.'],
    ['Speed limit first', 'W', 'If you choose this above, holding W keeps the posted limit. Tap W twice for full power, once for the limit again.'],
    ['Indicators', 'Q E', 'Left and right; the same key again switches them off. With manual gears it is the comma and the full stop instead.'],
    ['Hazard lights', '@Slash', 'Both sides blink. It is the key right of the full stop.'],
    ['Rear-wheel steering', '@BracketLeft', 'If it is fitted in the garage: automatic, tight turns, crab, by hand (left and right arrow) or straight. It is the key right of P.'],
    ['Bus doors', 'O', 'Open and shut while the bus stands. During bus work they open by themselves at the stops.'],
  ] },
  { id: 'view', name: 'Cameras and forces', about: 'Look at the car from everywhere, or into it.', items: [
    ['Camera', 'C', 'Behind the car, driver’s seat, hood, free. Drag to look around and scroll to get closer.'],
    ['Free camera', 'Z', 'Leaves the car, in the nature park, the city and the canyon, and in every replay. Z again goes back.'],
    ['Fly', 'W A S D E Q', 'In the free camera: E up, Q down, Shift is fast, the mouse wheel sets the speed. The arrow keys still drive.'],
    ['Body or structure', 'B', 'The body, the body with its beams, or only the beams the physics calculates with. Colors show the load.'],
    ['Slow motion', 'T', 'From real time in steps down to 1/500.'],
    ['Driving forces', 'F', 'Arrows and numbers for grip, weight and air. Beside a gas pump F fills the tank.'],
    ['Impact forces', 'I', 'What the last hit did to the car: force, change of speed, duration.'],
    ['Dummy forces', 'Y', 'What the hit did to the crash test dummies in the seats: head, chest, belts and airbags.'],
    ['Load of the computer', 'F2', 'How many cores the game uses, and how busy they are.'],
  ] },
  { id: 'gears', name: 'Gears and boost', about: 'For cars that are tuned, or driven with manual gears. They need realistic handling.', items: [
    ['Change gear', 'E Q', 'Up and down, with manual gears. You choose those in the panel, under Car.'],
    ['Low range', '@Semicolon', 'If it is fitted in the garage: very short gears for rocks and steep slopes, below 25 km/h. It is the key right of L.'],
    ['Nitrous oxide', 'Shift / L', 'Hold it with the gas down. Bottles come from the garage and are full again after a repair.'],
    ['Electric boost', 'Shift / L', 'In the Le Mans car: calls up the electric motor.'],
    ['Garage', 'G', 'Engine, gears, tires, suspension, body parts and paint. In the career you have to drive to the garage for it.'],
    ['Stronger suspension', '', 'In the garage under Suspension: reinforced or heavy duty arms bend less and keep the wheels on. Worn out ones do the opposite.'],
    ['Engine workshop', '', 'Build an engine of your own, test it and put it into a car. In the menu under Your car.'],
  ] },
  { id: 'cable', name: 'Tow cable', about: 'Every vehicle has a cable with a winch, in free drive and on all large maps. It pulls you out of a ditch, or others.', items: [
    ['Hook on', 'Enter', 'Then point at something within 40 m and click: a car, a tree, a rock, the ground. Enter again takes the nearest thing, Esc stops.'],
    ['Pull in', '.', 'Hold it: the winch pulls. Loose things come to you, fixed ones pull you there.'],
    ['Let out', ',', 'Hold it: the cable gets longer.'],
    ['Let go', 'Enter', 'While the cable holds, it is taken off.'],
    ['Tow truck', 'Enter .', 'Back up to a car, press Enter twice and hold the full stop until its front wheels hang in the air. Then drive off with it.'],
  ] },
  { id: 'trailer', name: 'Trailers', about: 'Cargo trailer, caravan and car trailer for cars, a semi-trailer for the truck. Choose one in the menu under Your car, or buy one in the career.', items: [
    ['Hitch and unhitch', 'L', 'Unhitching: stand still first. Hitching: back up until the hitch is close to the trailer.'],
    ['Ramps', 'U', 'Car trailer: sets it down and lets two ramps out at the back. U again puts them up.'],
    ['Take a car along', 'X', 'Ramps down, drive the car up slowly, then X straps it down. For unloading: U, then X, and you sit in that car.'],
    ['Backing up', 'S', 'The trailer swings the other way than you steer. Use small corrections, and drive forward when it folds up.'],
  ] },
  { id: 'care', name: 'Fuel, fire, breakdowns', about: 'What can go wrong after a hit. Each of these can be switched off in the menu under World.', items: [
    ['Fill up', 'F', 'Stop beside a pump. It ends by itself when the tank is full or you drive off. Gas stations are the green signs on the map.'],
    ['Leaks and fire', '', 'A bent tank loses fuel, and that can catch fire. A fire truck comes to put it out in the city and the park.'],
    ['Breakdowns', '', 'After a hard hit the engine can overheat or a tire go flat. A box at the left says what is wrong.'],
    ['Start afresh', 'R', 'Repairs the car and fills the tank, except in the career.'],
  ] },
  { id: 'police', name: 'Police', about: 'They chase whoever speeds. In the police chase, under Compete, you run from them or are the police yourself.', items: [
    ['Run', 'W A S D', 'Each star brings more cars, road blocks and spike strips. Stay out of sight to get away. No repairs during the chase.'],
    ['Crash bar', '', 'Every police car has one: it pushes without bending its nose, and the radiator stays whole. For your own car it is in the garage, under Frame.'],
    ['Road block', '1', 'As the police: cars close the road ahead of the runaway.'],
    ['Spike strip', '2', 'As the police: lies on the way they are about to take, and their tires go flat.'],
    ['Siren, blue lights', 'O', 'Siren and lights, lights only, off.'],
    ['Stop them', '', 'Keep beside the runaway until the car stands. More than 460 m away, it gets lost.'],
    ['In the career', '', 'A police shift pays by how many you stop. Damage costs you nothing; if the patrol car comes back undamaged, you get 25% more.'],
    ['Another police car', 'R', 'If yours is wrecked. It costs 300 points.'],
  ] },
  { id: 'career', name: 'Career', about: 'Start with an old hatchback and little money, take jobs all over the map, buy cars, repair them, and get known.', items: [
    ['Career window', 'N', 'Money, cars, reputation, and what comes next.'],
    ['Jobs and contracts', 'J', 'Deliveries, taxi, rescue, races, drag races, rivals, police shifts and more. The violet line leads to the one you take.'],
    ['Go in', 'X', 'When you stand at the garage, a dealer or the scrapyard. X also straps down a car on your trailer.'],
    ['When you are stuck', 'R', 'Back onto the road, a tow to the garage, a can of fuel, or give the job up.'],
    ['Tuning', '', 'Only at the garage: drive there and press X. Damage stays until it is repaired there.'],
    ['Pay and saves', '', 'Jobs and contracts has a switch for 1 to 10 times the pay. The menu keeps several careers side by side.'],
  ] },
  { id: 'fire', name: 'Fire truck', about: 'Choose it under Your car, or take the fire brigade work in the city.', items: [
    ['Water cannon', 'L / Shift', 'Hold it. The water goes where the camera looks, so drag the picture to aim.'],
    ['Siren, blue lights', 'O', 'Siren and lights, lights only, off.'],
    ['Water', '', 'The bar shows how much is left. Stop beside a hydrant and it fills up.'],
  ] },
  { id: 'tank', name: 'Tank', about: 'Steers with its tracks and turns on the spot. Click the picture first, then the mouse aims; Esc gives the mouse back.', items: [
    ['Fire', 'Click / Space', 'Loading takes 3 seconds. The ring shows where the shell would hit, red means a vehicle.'],
    ['Aim', 'Mouse / Arrows', 'The turret follows the yellow mark. The arrow keys turn it finely.'],
    ['Gunner’s sight', 'Q / Right_click', 'Q also zooms: 2, 4, 8 and 16 times. Mouse wheel, + and − do it too.'],
    ['Other shell', 'E', 'High explosive wrecks and tears apart, armor piercing goes through.'],
    ['Stabilizer', 'L', 'Keeps the gun on its height while the tank pitches.'],
    ['Mouse aim', 'O', 'On and off.'],
    ['See the hits', 'J', 'The camera flies to what the last shell did. J again goes back.'],
    ['Mark the holes', 'U', 'Rings around every hole.'],
  ] },
  { id: 'replay', name: 'Replay', about: 'The last crash again, from just before the hit, as slow as you like. The game waits meanwhile.', items: [
    ['Open and close', 'K', 'Works at any time. Esc closes it as well.'],
    ['Play', 'Space', 'Plays and pauses; P does the same.'],
    ['Step', '← →', 'One small step back or ahead. Home and End jump to the ends.'],
    ['Speed', 'T', 'Down to 1/500 of real time.'],
    ['Look', 'C Z', 'Other cameras, or fly freely around the crash.'],
  ] },
  { id: 'go', name: 'Places', about: 'Every place is open from the start. In the career the number keys rest, and N, J and X do what stands there.', items: [
    ['Free drive', '0', 'The test area with walls, ramps, and nine kinds of ground.'],
    ['Nature park, city', 'N', 'The park; pressed again, the city, and back.'],
    ['Crash tests', '1 – 9', 'Wall, offset, small overlap, pole, angled wall, side, rear, rollover, head-on.'],
    ['Crash test center', 'X', 'Set up a crash of your own.'],
    ['Whole region', '', 'City, park, canyon, race track and drag strip on one map, joined by the ring highway. In the menu under Drive.'],
  ] },
  { id: 'map', name: 'Map', about: 'A click on the small map opens the large one.', items: [
    ['Whole map', 'Shift+M', 'Opens it; M or Esc closes it.'],
    ['Waypoint', 'Click', 'Click anywhere on it: a violet line on the maps and arrows on the road lead there. Click on the pin to remove it.'],
    ['Move and zoom', 'Arrows + −', 'Or drag, and turn the mouse wheel.'],
  ] },
  { id: 'build', name: 'Building', about: 'Put cars, walls, ramps, barriers and dummies onto the map you are on, then drive there.', items: [
    ['Build here', '+', 'Starts building. + or Enter again: drive.'],
    ['Move the map', 'W A S D', 'Or drag the ground. C tilts it, the mouse wheel zooms.'],
    ['Move a thing', 'Arrows', 'What is chosen moves 10 cm, with Shift 1 m. Or drag it.'],
    ['Turn it', 'Q E', 'In steps of 5 degrees.'],
    ['Remove it', 'Del', 'Clear all, in the panel, removes everything.'],
    ['Undo', 'Ctrl+Z', 'Takes back the last change.'],
  ] },
  { id: 'compete', name: 'Races and contests', about: 'All of them are in the menu under Compete.', items: [
    ['Race', 'W A S D', 'On the race track, in the park or through the city. R puts you back on the road, the clock goes on.'],
    ['Drag strip', 'W', 'Go when the lights turn green, not before. With manual gears, E changes up.'],
    ['Demolition derby', '', 'The last car that still moves wins. No repairs until it is over.'],
    ['Crash challenges', '', 'One run, as much damage as possible. The repair bill of everything you hit is your score.'],
  ] },
  { id: 'crash', name: 'Crash test center', about: 'Up to eight cars and twenty obstacles, each car with its own speed and direction.', items: [
    ['Open it', 'X', 'Place things with the buttons in the panel, and drag them.'],
    ['Start, change', 'Enter', 'Starts the crash; Enter again goes back to the plan.'],
    ['Move and turn', 'Arrows Q E', 'The same keys as for building.'],
    ['Look closely', 'K T B', 'Replay, slow motion, and the beams under the body.'],
  ] },
  { id: 'duo', name: 'Two players', about: 'Each on their own computer. One hosts and sends the other a code, both under Multiplayer in the menu.', items: [
    ['Together', '', 'Free drive, nature park, canyon, race track and the city with its traffic. All driving keys work as usual.'],
    ['Against each other', '', 'Races, police chase, drag strip and demolition derby.'],
    ['Repair', 'R', 'Repairs both cars and puts them next to whoever pressed it. Not during a chase.'],
    ['Tow each other', 'Enter', 'The tow cable holds on to your friend’s car too.'],
    ['Not for two', '', 'Pause, slow motion, trailers, building and the career.'],
  ] },
];

const SIGNS: Record<string, string> = { Slash: '/', BracketLeft: '[', Semicolon: ';' };
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const sign = (name: string) => { const k = el('kbd', '', name[0] === '@' ? SIGNS[name.slice(1)] : name.replace('_', ' ')); if (name[0] === '@') k.dataset.code = name.slice(1); return k; };
function shown(keys: string) {
  const box = el('dt'); for (const part of keys.split(' ').filter(Boolean)) {
    if (part === '/' || part === '–') box.append(el('span', '', part === '/' ? 'or' : 'to'));
    else if (part.length > 1 && part.includes('+')) part.split('+').forEach((k, i) => box.append(...(i ? [el('span', '', '+')] : []), sign(k)));
    else box.append(sign(part));
  }
  return box;
}

export class KeyGuide {
  private at: Topic = 'start'; private find = document.createElement('input'); private tabs = el('div', 'guideTabs'); private list = el('div', 'guideList');
  private box: HTMLElement;
  constructor(box: HTMLElement) {
    this.box = box; this.find.type = 'search'; this.find.placeholder = 'Search: trailer, siren, Shift …'; this.find.setAttribute('aria-label', 'Search the features and keys'); this.find.autocomplete = 'off';
    this.tabs.setAttribute('role', 'group'); this.tabs.setAttribute('aria-label', 'Topics'); this.list.setAttribute('aria-live', 'polite');
    for (const t of TOPICS) { const b = el('button', '', t.name) as HTMLButtonElement; b.type = 'button'; b.dataset.v = t.id; b.onclick = () => { this.show(t.id); if (innerWidth <= 700) this.list.scrollIntoView({ block: 'start' }); }; // on a phone the topics fill the screen
      this.tabs.append(b); }
    this.find.oninput = () => this.draw(); box.append(this.find, this.tabs, this.list); this.draw();
    // The signs on the keys, as this keyboard has them; where the browser does not tell, as the language suggests.
    if (/^de/.test(navigator.language)) Object.assign(SIGNS, { Slash: '-', BracketLeft: 'Ü', Semicolon: 'Ö' });
    const board = (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    void (async () => { try { const map = await board?.getLayoutMap?.(); for (const c of Object.keys(SIGNS)) { const s = map?.get(c); if (s) SIGNS[c] = s.toUpperCase(); } } catch { /* not allowed inside another page */ } this.draw(); })();
  }
  show(topic: Topic) { this.at = topic; this.find.value = ''; this.draw(); }
  /** Brings it into view, where it is only a part of a long menu. */
  reveal() { this.box.scrollIntoView({ block: 'start' }); }
  private draw() {
    const words = this.find.value.trim().toLowerCase().split(/\s+/).filter(Boolean), parts: HTMLElement[] = [];
    for (const b of this.tabs.children) b.setAttribute('aria-pressed', String(!words.length && (b as HTMLElement).dataset.v === this.at));
    for (const t of TOPICS) {
      if (!words.length && t.id !== this.at) continue; const dl = el('dl');
      for (const [name, keys, about] of t.items) {
        const box = shown(keys), text = `${t.name} ${name} ${box.textContent} ${keys} ${about}`.toLowerCase(), pressed = [...box.querySelectorAll('kbd')].map(k => k.textContent!.toLowerCase());
        if (!words.every(w => (w.length < 2 ? pressed.includes(w) : text.includes(w)))) continue; // a single letter is looked for among the keys
        const row = el('div'), dd = el('dd'); dd.append(el('b', '', name), el('p', '', about)); if (!keys) box.append(el('span', '', 'no key')); row.append(box, dd); dl.append(row);
      }
      if (dl.children.length) { const s = el('section'); s.append(el('h4', '', t.name)); if (!words.length) s.append(el('p', 'guideAbout', t.about)); s.append(dl); parts.push(s); }
    }
    this.list.replaceChildren(...(parts.length ? parts : [el('p', 'guideAbout', 'Nothing found. Try another word, or a single key such as L.')]));
  }
}
