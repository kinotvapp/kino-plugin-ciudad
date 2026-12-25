// Kino Ciudad: Kino walks a top-down city drawn with WebGL (#city); menus, joystick and HUD go on a 2D canvas above (#ui).
// Everything the page needs is inside this folder (the page has no network): the kit lives in ./kit.
import { fitScreen, loadAssets, loop } from "./kit/engine.mjs";
import { loadTiled } from "./kit/tiled.mjs";
import { pointers, joystick } from "./kit/touch.mjs";
import { scenes } from "./kit/scenes.mjs";
import { t } from "./kit/text.mjs";
import { fpsMeter } from "./kit/debug.mjs";
import { cameraFx } from "./kit/fx.mjs";
import { chunkSteps } from "./kit/td-mesh.mjs";
import { createInset, roofDepth, capped } from "./kit/inset.mjs";
import { createCovered, createWalled } from "./window.mjs";
import { buildShadows } from "./kit/td-shadow.mjs";
import { createTopdown } from "./kit/topdown-gl.mjs";
import { FOV, LEAD_S, Z_DRIVE, Z_WALK, Z_RUN, KINO_SIZE, MOST_FLOORS, TURNED, liveZ, placeRadius, keepRadius } from "./camera.mjs";
import { BODY } from "./stance.mjs";
import { easeTo, clampCamera, groundRect, boxRound } from "./kit/td-math.mjs";
import { paintAtlas, paintNormals } from "./city-art.mjs";
import { createLoading } from "./loading.mjs";
import { groundSteps, groundShade, footingOf } from "./ground.mjs";
import { cityKinds, createCitizens, POSE, DOORWAY, walkStep } from "./citizens.mjs";
import { createCrossing } from "./crossing.mjs";
import { shopBoxes, frontSigns, pumpCells } from "./shops.mjs";
import { facadeSteps, woodenDoor } from "./facades.mjs";
import { coversOf, postSteps } from "./posts.mjs";
import { cinemaScene } from "./cinema.mjs";
import { backDoors, houseSteps, lampBases, postBases, roofDetails, trunkBases } from "./houses.mjs";
import { createCanopy } from "./canopy.mjs";
import { createStalls } from "./stalls.mjs";
import { createDoors, listDoors } from "./doors.mjs";
import { createBehind } from "./behind.mjs";
import { PROPS } from "./props.mjs";
import { createWalker, dirIndex, restOf, kinoCell } from "./walker.mjs";
import { solidGrid, withRects, moveBox, boxSolid, isSolidCell, touchesSolid, coverOf } from "./collide.mjs";
import { createScaler } from "./res-scale.mjs";
import { laneSteps, busways, laneCells, laneRoad } from "./lanes.mjs";
import { createTraffic } from "./traffic.mjs";
import { createClear, createEmergency } from "./emergency.mjs";
import { createAmbulance } from "./ambulance.mjs";
import { KINDS, createOffences } from "./offences.mjs";
import { createPace, createPatrol, RAM } from "./patrol.mjs";
import { createCutoff } from "./cutoff.mjs";
import { NEAR as KEPT_OUT, hidden as unseen, indoors, mayEnter } from "./hiding.mjs";
import { createParked } from "./parked.mjs";
import { signalSteps } from "./signals.mjs";
import { AMBULANCE, BUSES, EFFECTS, PATROL, SHEET, VEHICLES, LIGHTS, PIGEON, BALL } from "./vehicles.mjs";
import { BUBBLES as GOAL_BUBBLES, createFootball, goalSolids } from "./football.mjs";
import { createPets, farToNear, poseOf, strayHomes } from "./pets.mjs";
import { PETS, PET_PARTS, PET_POSES, PEOPLE_CELL } from "./looks.mjs";
import { COLOURS, dressAmong } from "./clothes.mjs";
import { HIT_MIN_SPEED, carOverlaps, hitDamage, knockback, offFeet, pushOut, nearestFree, offBody, respawnCell, gapTo } from "./hit.mjs";
import { lightVisible } from "./light-cull.mjs";
import { createHealth } from "./health.mjs";
import { CORNER, drawHealthMeter, meterKey, paintFace } from "./health-hud.mjs";
import { art } from "./art.mjs";
import { createSfx } from "./sfx.mjs";
import { createTitleSiren } from "./title-siren.mjs";
import { createBuzz } from "./buzz.mjs";
import { formatAudioDiag } from "./audio-diag.mjs";
import { createSoundEvents, HORN } from "./sound-events.mjs";
import { createFistButton, createCarButton, drawEnergy, toView, fromView, MARGIN, R } from "./fight-hud.mjs";
import { createBrowser } from "./browser.mjs";
import { cellFor, createCarhits } from "./carhits.mjs";
import { createDrivers } from "./drivers.mjs";
import { createDriving, topOf, PACE } from "./driving.mjs";
import { createShove } from "./shove.mjs";
import { impulse, MASS, massOf, ranInto } from "./impact.mjs";
import { engineOf } from "./engine-sound.mjs";
import { createStanding, fades } from "./standing.mjs";
import { createTaking } from "./taking.mjs";
import { blowColumn, createFight } from "./fight.mjs";
import { MOST as FIGHT_BUBBLES, PHRASES, createFightTalk } from "./fight-talk.mjs";
import { createBubbles } from "./bubbles.mjs";
import { PHRASES as CRIES, createHawkers } from "./hawkers.mjs";
import { createBrawls } from "./brawls.mjs";
import { createPigeons, createFlap, inView } from "./pigeons.mjs";
import { createDip } from "./water.mjs";
import { createPolice, RUN_SPEED } from "./police.mjs";
import { createCops } from "./cops.mjs";
import { createPoliceHud } from "./police-hud.mjs";
import { ZONES, createPlaces } from "./places.mjs";
import { entrancesOf, movedDoors } from "./entrances.mjs";
import { createYards } from "./yards.mjs";
import { HAS } from "./identity-data.mjs";
import { DAY, createMemory } from "./memory.mjs";
import { createClock } from "./clock.mjs";
import { createPeople } from "./people.mjs";
import { createHabits, sightsOf } from "./habits.mjs";
import { createPresence } from "./presence.mjs";
import { createRoutines } from "./routines.mjs";
import { createBerths, createBusetas, fleetOf } from "./buseta.mjs";
import { createWays, lawnOf, stopsOf, waitsOf } from "./ways.mjs";
import { createCard, GREET, TALK } from "./card.mjs";
import { createFaces } from "./faces.mjs";
import { drawStars, starsKey } from "./stars-hud.mjs";
import { PICTURE, billsPicture, createPurse } from "./purse.mjs";
import { createTalking } from "./talking.mjs";
import { KINO, createVoices } from "./voice.mjs";
import { MOST as COMPANY_BUBBLES, PHRASES as GOSSIP, createCompany } from "./company.mjs";
import { createFilms } from "./films.mjs";
import { MOODS } from "./vehicles.mjs";
import { PAINTS, paintOf } from "./paint.mjs";
import { createLights, headsOn } from "./lights.mjs";
import { createDust } from "./dust.mjs";
import { createSun, sunAt, windowsLit } from "./sun.mjs";
import { createTransit } from "./transit.mjs";
import { createInWay } from "./in-way.mjs";
import { createBusway } from "./busway.mjs";
import { stationScene } from "./stations.mjs";
import { SHEET_COLS, SHEET_ROWS, newParts, partsOf } from "./parts.mjs";
import { createRide } from "./ride.mjs";
import { createTailor } from "./tailor.mjs";
import { thumb } from "./ui-look.mjs";
import { coloursOf } from "./outfit.mjs";
import { createRiders } from "./riders.mjs";
import { createMovies } from "./movies.mjs";
import { createBody } from "./needs.mjs";
import { attendant, createShopping } from "./shopping.mjs";
import { createWardrobe } from "./wardrobe.mjs";
import { createStreetPill } from "./street-pill.mjs";
import { createAddressPanel } from "./address-panel.mjs";
import { createStory } from "./story.mjs";
import { createStoryCast } from "./story-cast.mjs";
import { BOX_END, MINI, createStoryHud } from "./story-hud.mjs";
import { createScript } from "./script.mjs";
import { pesos, PRICES } from "./prices.mjs";
import { WORK, createTaxi, stopsOf as cabStops } from "./taxi.mjs";
import { createGuide, createPaths, wayMarks } from "./guide.mjs";
import { ARROW, ARROW_ALPHA, arrowPicture, sitesOf, signPictures } from "./map-marks.mjs";
import { createBoxWords, createMinimap } from "./minimap.mjs";
import { createCityMap } from "./city-map.mjs";
import { CAST } from "./story-data.mjs";

// Kino's WebView always provides `kino`; a browser does not, and there browser.mjs stands in for it and for what the app does by itself.
const pc = globalThis.kino ? null : createBrowser(window);
globalThis.kino ??= pc.kino;

const TILE = 32, FLOOR_H = 32, KINO_BOX = 8, FEET_UNDER = 10 * BODY, STEP_BACK = 0.24; // his shoes are drawn so far under his box; u/ms he goes back when a car would be under them
const ROUND = 160; // u/s, how fast who lies on the ground moves him off them: faster than he runs
const KNOCK_MS = 250, FLASH_MS = 100, OFF_MS = 1000, FADE_IN_MS = 300;
const STORAGE_MS = 2000; // the longest the start waits for what was kept
const START_STATES = 100000; // of the timetable, worked out before the first picture (presence.mjs)
const TAP_NEAR = 22, SIGN_W = 14; // view units around a person that are theirs; the sign over a head, in world units
const PET_SIZE = { dog: 0.8, cat: 0.6 }; // of a person's picture
// A first floor is sized by its door, a person and a bit (owner). PERSON: how much of KINO_SIZE one is; DOOR_OVER: the door's height
// over theirs; HOUSE_DOOR, TOWN_DOOR: the share of a first floor its door takes in a house's drawing and in the others';
// UPPER_FLOOR: each floor over it, of the first.
const PERSON = 0.9, DOOR_OVER = 1.12, HOUSE_DOOR = 0.72, TOWN_DOOR = 0.58, UPPER_FLOOR = 0.75;
const LEAN = 12 * BODY, MAX_CITIZENS = 16, BIRD_MARGIN = 16, CAR_MARGIN = 48, BUS_MARGIN = 110; // u past the camera's ground: the shake and half a bird, half a truck, half a bus of two parts
const BUS = { length: 205, width: BUSES.front.width, kind: "heavy" };
// The sound of each event of his fights and of the brawls, how far Kino is pushed (u/s) by those that hit him, what the pigeons hear.
const FIGHT_SOUND = { swing: "swing", punch: "punch", kick: "kick", bump: "bump", fell: "fall", splash: "splash", block: "bump", stomp: "kick", down: "kick", hurt: "hit", blow: "punch", guard: "bump", over: "kick",
  metal: "thud", glass: "splash", breakdown: "thud", door: "bump", alarm: "horn-car", "horn-car": "horn-car", "horn-bus": "horn-bus" };
const CAR_H = { car: 13, moto: 12, heavy: 24 }, BUS_H = 26, BUS_WIDE = 1.1; // for their shadows
const FALLEN = Math.atan2(157, 86); // how far the drawing of the bike on its side is turned from facing up
// How fast some are played, so higher or lower.
const WEIGHT = { car: 1, moto: 1.3, heavy: 0.75 }; // of a crash
const PITCH = { metal: 1.7, glass: 2.6, breakdown: 0.6, alarm: 1.5 };
const CONTACT = 0.7; // how much of the soft shadow under their feet is left by day: with none they float, or look as if they lay there
// Kino's drawing (tools/cut_kino.py): HERO_SCALE times as large as KINO_SIZE, HERO_FEET the row of his cell under his soles (its
// FEET), which are drawn HERO_GROUND of KINO_SIZE below where he is.
const HERO_SCALE = 1.12, HERO_FEET = 113, HERO_GROUND = 0.4375;
const BREATHES = 0.012; // how much taller he stands with his chest full
const FAST = 180 * PACE; // u/s
const PUSH = { bump: 60, hurt: 90 }, LOUD = { punch: true, kick: true, stomp: true, down: true, splash: true, blow: true, over: true, metal: true, alarm: true };
// How who speaks takes their place (voice.mjs), and the mood their voice has for the one on their card.
const BUSY_ZONES = new Set([...HAS.offices, ...HAS.airport]); // offices, tall buildings and travellers: nobody greets there in passing
const NO_CREW = []; // out of a chase nobody fights him
const AS_FIGHT = { as: "fight" }, AS_CALL = { as: "call" }, AS_MURMUR = { as: "murmur", loud: 0.5 }, AFTER_KINO = { after: "kino" }, KINO_SAYS = { ms: 700 };
const TONE = { angry: "angry", scared: "scared", happy: "happy", love: "happy" };
const FARE_MS = 2600, BOARD_MS = 3500, FARE_MOOD = { paid: "happy", late: "angry", left: "angry", scared: "scared" };
const SIREN = { es: "Sirena", en: "Siren" }, OWN_SIREN = "own", WAIL = { gain: 1, pan: 0, tone: "yelp" }; // of the patrol car he drives, at his ears
const BUS_FARE = pesos(PRICES.transit.transmikino).replace(" ", ""); // as the station's panel writes it (ride.mjs)
// What he says of the taxi under him: with "Trabajar" off, and on.
const AT_CAB = [{ es: "Con este taxi podría trabajar un rato.", en: "I could work a while with this taxi." }, { es: "A ver quién necesita taxi.", en: "Let's see who needs a taxi." }];
// What he says beside a TransmiKino in the street; the first time the first one, which says what to do.
const BY_BUS = [
  ["Para subirme tengo que ir a una estación.", "I have to go to a station to get on."],
  ["¿{price} el pasaje? ¡Está muy caro!", "{price} a ride? That's so expensive!"],
  ["Aquí no para. Toca ir hasta la estación.", "It doesn't stop here. I have to go to the station."],
  ["{price}... con eso me como una empanada.", "{price}... I could get an empanada for that."],
  ["¡Uy, {price}! Cada año lo suben más.", "Ouch, {price}! It goes up every year."],
  ["Si quiero montar, es por la estación.", "If I want a ride, it's through the station."],
  ["Por {price} mejor me voy caminando.", "For {price} I'd rather walk."],
  ["Ni modo de colarme: a la estación y a pagar.", "No sneaking in: to the station, and pay."],
].map(([es, en]) => ({ es: es.replace("{price}", BUS_FARE), en: en.replace("{price}", BUS_FARE) }));
const BUS_NEAR = 40, BUS_GONE = 120, BUS_AGAIN_MS = 20000, BUS_SHOWN_MS = 2600; // from its side; so far from all of them he comes up anew
const ROB = { es: "Robar", en: "Steal" }, ROBBING = { es: "Robando…", en: "Stealing…" }, GET_IN = { es: "Subir", en: "Get in" }; // over a vehicle he can take; the second, one he has driven
const NOBODY = { x: -1e9, y: -1e9, vx: 0, vy: 0, running: false }; // whom the people see while Kino is on a bus or at the wheel
// The unit vector of each of the 8 directions (walker.mjs DIRS), along which a fighter's drawing is thrown.
const D = Math.SQRT1_2, DX = [0, D, 1, D, 0, -D, -1, -D], DY = [1, D, 0, -D, -1, -D, 0, D];
// The fight events that show a spark: how large, how far past the middle of who is hit, along the blow, and how far below it. Of a
// blow that is stopped, at their hands.
const SPARK_MS = 160, SPARKS = { punch: [1, 3, -8], kick: [1, 3, 3], stomp: [1, 0, 7], hurt: [1, 2, -8], blow: [1, 2, -8], block: [0.6, -4, -8], guard: [0.6, -4, -8] };
const HIS = { punch: true, kick: true, stomp: true }; // his blows that hurt somebody
const HIT_LIGHT = 2.5; // of who has just been hit by him, as a room's light (gl.stand)
const SEEN = { punch: true, kick: true, stomp: true, hurt: true, blow: true, guard: true }; // those that make people say there is a fight
const FELT = { punch: "punch", kick: "punch", stomp: "punch", metal: "punch", hurt: "hurt", block: "block" }; // what he feels of the fight
const uiCanvas = document.getElementById("ui"), ctx = uiCanvas.getContext("2d");
const view = fitScreen(uiCanvas, pc ? pc.sizes : { landscape: { w: 640, h: 360 }, portrait: { w: 360, h: 640 }, mode: "fill" }, pc ? { kino: pc.ui } : {});
pc?.bind(uiCanvas, view);
const dpr = () => kino.device.dpr || 1;
// A finger or the mouse, from css px of the screen to the UI's units. The one place where a turned page is turned back.
const toUi = (cx, cy) => {
  const [x, y] = pc ? pc.page(cx, cy) : [cx, cy];
  return { x: (x * dpr() - view.offsetX) / view.scale, y: (y * dpr() - view.offsetY) / view.scale };
};
const P = pointers({ target: uiCanvas, toLogical: toUi });
// Preview only: ?autostart skips the title, ?hud starts with the HUD on, ?t=ms sets the light clock, ?at=col,row places Kino, ?light=hour the light alone, ?hour=21 and
// ?day=3 set the city's clock, which then saves nothing (the app never opens the page with a query).
const PREVIEW = new URLSearchParams(location.search);
// index.html's: the presentation and the title; a test without a page has none.
const intro = globalThis.intro;
// The cover of index.html is up, with its bar: Kino's own can go.
kino.app.ready();
const cover = document.getElementById("cover"), say = (es, en) => t({ es, en });
const failed = () => say("No se pudo dibujar la ciudad en este aparato.", "The city could not be drawn on this device.");
// The steps of the start (loading.mjs), each weighed by about what it takes a phone.
const STEPS = { images: 10, map: 3, atlas: 6, houses: 12, textures: 8, posts: 4, lanes: 4, marks: 4, mesh: 14, town: 12, days: 8, duty: 4, streets: 9, sheets: 2 };
const go = createLoading(STEPS, { slow: Number(PREVIEW.get("slow")) || 0 });
const IMAGES = STEPS.images / Object.values(STEPS).reduce((a, b) => a + b);
// Only what the title and the still city need: the ground's and the people's sheets come with the city (play's load).
const assets = await loadAssets({ images: { sheet: art("sprites/sheet.webp"), kino: art("sprites/kino.webp"), props: art("sprites/props.webp"), roofs: art("sprites/roofs.webp"), fist: art("sprites/fist.png"), rob: art("sprites/rob.png"), getout: art("sprites/getout.png") } }, (done, total) => cover?.style.setProperty("--done", IMAGES * done / total))
  .catch((e) => { cover?.setAttribute("data-failed", failed()); throw e; });
// Sound loads in the background: the title does not wait for it, and a sound that failed to load just stays silent.
const sfx = createSfx({ kino });
for (const ev of ["pointerdown", "touchstart"]) uiCanvas.addEventListener(ev, () => sfx.unlock(), { passive: true }); // a real gesture: resume the context, start the ambience (again after a focus loss; else a no-op)
const buzz = createBuzz({ haptics: kino.haptics, storage: kino.storage, now: () => performance.now() });
const voices = createVoices({ play: (d, o) => sfx.playSamples(d, o) });
const manager = scenes({ size: () => view });
const FADE = { type: "fade", duration: 250 };

// --- Title: index.html's picture, letters and buttons (window.intro); here what they do ---
const title = (() => {
  let came = false;
  const siren = createTitleSiren({ sfx, storage: kino.storage, touched: () => !!intro?.touched });
  kino.app.onPause?.(() => siren.stop());
  const walk = () => {
    if (manager.current !== "title" || manager.busy) return;
    sfx.unlock(); buzz.feel("punch"); siren.stop(); intro.going(); pc?.walk();
    manager.switch("play", null, FADE);
  };
  // A touch on them is not "Caminar": the siren may take it.
  const press = (does) => () => { sfx.unlock(); does(); siren.touch(); };
  intro?.wire({ walk, sound: press(() => sfx.setMuted(!sfx.muted)), buzz: buzz.can ? press(() => { buzz.set(!buzz.on); buzz.feel("punch"); }) : null,
    saved: pc ? t({ es: "Su partida se guarda en este navegador.", en: "Your game is saved in this browser." }) : "" });
  sfx.ready.catch((e) => console.warn("sound", e));
  return {
    update: () => {
      play.idle();
      if (!intro) return;
      intro.tell({ muted: sfx.muted, buzzing: buzz.on, goal: play.goal ? t(play.goal) : "" });
      if (!came && !intro.up) { came = true; siren.came(); }
    },
    enter() { intro?.enter(); },
    exit() { siren.stop(); intro?.leave(); },
    draw() { ctx.clearRect(0, 0, view.viewW, view.viewH); }, // the title is under and over the canvas
    input: (e) => {
      if (!intro) return;
      if (intro.up) { if (!pc && e.type === "down") intro.key(e.key); return; }
      if (e.type === "down" && e.key === "b") { if (!pc) kino.app.exit(); return; } // a page is left by closing it
      const touch = e.type === "tap" || e.type === "down";
      if (!touch) return;
      if (!intro.shown) intro.reveal(); // the first one only brings the buttons
      else if (e.type === "down") intro.key(e.key);
      if (!manager.busy) siren.touch(); // busy: he has set off
    },
  };
})();

// --- Play: walk the city ---
// One error must not end the game (the kit asks for the next frame only after update and draw): each kind is logged once, 50 at most (a message may hold an id), and on it goes.
const broke = new Set(), report = (what, e) => { const key = `${what} ${e?.message}`; if (!broke.has(key) && broke.size < 50) { broke.add(key); console.error(`${what}:`, e?.stack ?? e); } };
const play = (() => {
  let city = null, problem = null;
  // While the city is made (load): what draws it still; whether the living one has had its first update; when it was
  // ready; when the still one was last drawn; whether the streets were filled by the load.
  let still = null, live = false, shown = false, readyAt = 0, stillAt = -Infinity, jumped = false, hourRead = false;
  const BAR_MS = 200, STILL_MS = 250;
  const RAW = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
  // A picture decoded off the main thread where it can be. A bitmap takes no pixelStorei: it is made as it is to be uploaded.
  const picture = async (url, options) => {
    if (typeof createImageBitmap !== "function") return new Promise((done, fail) => { const image = new Image(); image.onload = () => done(image); image.onerror = () => fail(new Error(url)); image.src = url; });
    const got = await fetch(url);
    if (!got.ok) throw new Error(`${url}: ${got.status}`);
    return createImageBitmap(await got.blob(), options);
  };
  // A context restore that fails leaves the renderer dead: show the same message as a failed start.
  const gl = createTopdown(document.getElementById("city"), { kino, onError: (e) => { problem = e; cityMap?.close(); sfx.ambience(false); } }); // a map over a broken city would hold the taps unseen
  // The city's clock (not city.clock, the lights'): it moves with play, and memories run on it.
  const timed = PREVIEW.has("hour") || PREVIEW.has("day");
  // Such a preview keeps nothing: neither the hour, nor what is remembered, nor who drowned.
  const storage = timed ? { get: async () => null, set: async () => {} } : kino.storage;
  const clock = createClock({ storage, start: timed ? (Number(PREVIEW.get("day")) || 0) * 1440 + (Number(PREVIEW.get("hour") ?? 7)) * 60 : undefined });
  const lightHour = PREVIEW.has("light") ? () => Number(PREVIEW.get("light")) : () => clock.hour; // the hour the city is lit for
  const memory = createMemory({ storage, now: () => clock.ms });
  const films = createFilms({ storage, source: pc?.films });
  const story = createStory({ storage, onEvent: onStory }), storyHud = createStoryHud();
  const mark = { id: -1, x: 0, y: 0, person: false }, told = { goal: null, target: null, cam: null, headY: null, platform: false, noArrow: false, guided: false }; // for storyHud
  let needed = null, storySeen = false, storyShown = -1; // whom the mission needs, if they are in the streets; is it read and were they put there; what #ui last showed of it
  // The way to where he wants to go (guide.mjs), what the maps mark (map-marks.mjs) and the minimap top right. What it is told, reused.
  let guide = null, sites = [], signs = null, arrived = 0; // arrived: ms left of saying he is there
  let errand = null; // the guide's, while somebody rides his taxi
  let cityMap = null; // the full screen one (city-map.mjs): while it is on the city waits
  let zones = null, shutAt = -Infinity; // places.mjs's, for the neighbourhood of a mission's step; when the map was last closed
  const arrows = Array.from({ length: 14 }, () => ({ x: 0, y: 0, angle: 0 })); // of the way on the ground (wayMarks)
  const mini = createMinimap({ canvas: document.getElementById("mini"), lang: kino.device.lang });
  const going = { x: 0, y: 0, angle: 0, driving: false, away: false }, sought = { id: "", x: 0, y: 0, name: null };
  let soughtOf = null, soughtStep = -1;
  const marked = { x: 0, y: 0, main: true }, boxWords = createBoxWords({ lang: kino.device.lang });
  const miniState = { x: 0, y: 0, angle: 0, driving: false, guide: null, sites: null, signs: null, missions: [], box: null, key: null };
  const saveAll = (leaving) => { if (leaving) { talking.stop(); voices.hushAll(); } clock.save(leaving); memory.save(leaving); story.save(leaving); city?.people.save(leaving); city?.body.save(leaving); city?.wardrobe.save(leaving); saveHeat(); };
  // How wanted he is, so that closing the page does not get him out of it: written when it changes.
  let keptHeat = 0;
  const HEAT = "ciudad.police", saveHeat = () => { const h = city?.police.heat ?? keptHeat; if (h !== keptHeat) { keptHeat = h; storage.set(HEAT, String(h)).catch(() => {}); } };
  kino.app.onPause?.(() => { lastDraw = 0; saveAll(true); }); // the pause is no time gone by
  const walker = createWalker({ walkSpeed: 60, runSpeed: RUN_SPEED }), scaler = createScaler({ max: Math.max(1, Math.min(2, dpr())) }), cam = { x: 0, y: 0, w: 0, h: 0 };
  const sun = createSun();
  const motor = { hz: 0, cut: 0, gain: 0 };
  let hornMs = 0, brakeMs = 0; // until his horn, and his brakes, are heard again
  let sinceTidy = 0, sunk = null; // sunk: the vehicle he has driven into the lake, while it goes under
  const ahead = { x: 0, y: 0 }, box = { x: 0, y: 0, w: 0, h: 0 }; // where the camera looks ahead of the car he drives; the box around that car
  let camZ = Z_WALK, state = walker.update(0, 0, 0, 0);
  const moodSigns = {}; // the mood signs' places in the sheet
  let hud = PREVIEW.has("hud"), uiDirty = true, meter = fpsMeter(), lastDraw = 0;
  // Hits: knockback velocity decays to zero over KNOCK_MS; the shake offsets the camera, not Kino.
  const health = createHealth({ offMs: OFF_MS }), shake = cameraFx({ x: 0, y: 0 }, { kino, size: () => view });
  let knockVx = 0, knockVy = 0, knockLeft = 0, flashLeft = 0, hitLeft = 0, hitId = -1, offT = 0, fadeIn = 0, lastKey = null, starsShown = 0, face = null;
  const sounds = createSoundEvents({ tile: TILE }), rest = { chest: 0, sway: 0 }, heroCell = { col: 0, row: 0, mirror: false }, dust = createDust();
  gl.setPaints?.(PAINTS.map((p) => p.rgb));
  // His colours: tailor.wear({ hair, top, legs }), tailor.preview(ctx, x, y, h, colours).
  const tailor = createTailor({ gl, hero: assets.images.kino, sheet: assets.images.sheet, rider: VEHICLES.find((v) => v.id === "motorbike").kino, report,
    changed: (colours) => {
      uiDirty = true;
      if (face) paintFace(face, assets.images.rob, colours);
    } });
  if (PREVIEW.has("wear")) tailor.wear(coloursOf(PREVIEW.get("wear"))); // preview only: ?wear=hair:ffd34d,top:ffffff,legs:202020
  // Mutated in place: Kino at his centre, what the camera shows and where people live.
  const waiting = []; // at the stops
  const kinoState = { x: 0, y: 0, vx: 0, vy: 0, running: false, alive: true, dir: 0 };
  const onFoot = { x: 0, y: 0, w: KINO_BOX, h: KINO_BOX, angle: 0 }; // as the things of onBusway
  const seen = { x: 0, y: 0, w: 0, h: 0 }, area = { x: 0, y: 0, w: 0, h: 0 };
  const queue = []; // people and animals of a frame, far to near
  const late = []; // those of them drawn after Kino, so over him
  const sparks = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, ms: 0, size: 1 })); // where blows landed
  let nextSpark = 0;
  const placer = createBubbles(FIGHT_BUBBLES + GOAL_BUBBLES + 1 + COMPANY_BUBBLES + 1 + 1); // one for the shouts of fights and goals, the sellers' cries, what people say to each other, Kino by a bus and who takes his taxi: none over another
  const fare = { text: "", id: -1, x: 0, y: 0, w: 0, ms: 0, t: 0 }; // what who takes his taxi is saying
  const shift = { cab: null, working: false, calm: true, chased: false, view: null }; // taxi.update's
  const fightTalk = createFightTalk({ placer, words: Object.fromEntries(Object.entries(PHRASES).map(([k, list]) => [k, list.map((p) => t(p))])), seed: Date.now() }); // what the hit shout
  const duty = { onDuty: false, stop: false, crew: false }; // partsOf's
  const dressed = newParts(); // partsOf's
  let bumpedAt = -Infinity; // the last touch with a patrol car
  const BUMP_MS = 500;
  const CRASH = 60; // u/s: a lighter blow is not spoken of
  const pace = createPace(), pushed = { vx: 0, vy: 0, spin: 0 }, wasAt = { hx: 0, hy: 0, speed: 0, sliding: false }; // how far he gets; a ram's push; how he drove before the touch
  const ROLLING = 25; // u/s: faster than this at the wheel, nobody can have him
  let refill = true; // fill the streets once the camera is known, and again when the device changes size
  // Reused: loud things the pigeons hear, a sound's place, where the foe's bar goes.
  const scares = [], place = { pan0: 0, pan1: 0, gain: 1 }, barAt = { x: 0, y: 0 }, wings = createFlap();
  // Whoever has this to do does not shout a goal.
  const busy = (p) => p.pose !== POSE.NONE || p.out > 0 || p.sink > 0 || p.move === DOORWAY || p.by === "talk" || p.id === talking.id || p === city.fight.foe || city.brawls.against(p.id) >= 0;
  kino.app.onResume?.(() => { scaler.hold(); if (cityMap) cityMap.dirty = true; mini.layout(view, dpr()); }); // Android may drop the 2D canvases in a pause
  // Who speaks is heard from where they are, as the street sounds are; a talk, never faint. One object, reused: voices.mjs only reads it.
  const mouth = { pan: 0, gain: 1 };
  function hearAt(id, least) {
    const p = city.people.find(id), dx = p ? p.x - kinoState.x : 0;
    mouth.pan = Math.max(-1, Math.min(1, dx / (3 * TILE)));
    mouth.gain = Math.max(least, p ? 1 - Math.hypot(dx, p.y - kinoState.y) / (12 * TILE) : 0);
    return mouth;
  }
  const placeOf = (id) => hearAt(id, 0), placeNear = (id) => hearAt(id, 0.85), placeSeen = (id) => hearAt(id, 0.55); // anywhere on the screen, still over the ambience
  const toneOf = (id) => TONE[city.people.mood(id)] ?? "calm";
  const quietened = () => sfx.muted || city.movies.watching;
  const speak = (text, id, as, mood, place = placeOf) => !quietened() && voices.say(text, city.people.who(id), mood, place, as);
  const kinoSays = (text) => !quietened() && voices.say(text, KINO, "calm", null, KINO_SAYS);
  // At a catch (police-hud.mjs): his answer cuts the officer short, and what they say next waits for it.
  function policeSays(text, id, mood) {
    if (id !== "kino") return speak(text, id, AFTER_KINO, mood, placeNear);
    voices.hushAll();
    kinoSays(text);
  }

  // Beside a TransmiKino in the street he says why he does not get on: once each time he comes up to one.
  const byBus = { line: -1, come: true, wait: 0, ms: BUS_SHOWN_MS, w: 0, text: "", cab: false }; // cab: said at the wheel, so it stays up there
  const cabSaid = [false, false]; // of AT_CAB, once each
  function kinoSaysUp(words, cab) { byBus.text = t(words); byBus.cab = cab; byBus.ms = byBus.w = 0; kinoSays(byBus.text); }
  function busTalk(dt) {
    const { transit, driving, ride, movies, shopping, taking, fight, police, policeHud } = city;
    byBus.ms += dt; byBus.wait -= dt;
    if (byBus.cab && !driving.on) byBus.ms = BUS_SHOWN_MS; // out of the taxi it is said of
    let gap = Infinity;
    for (let i = 0; i < transit.buses.length; i++) if (transit.buses[i].placed) gap = Math.min(gap, gapTo(transit.buses[i], kinoState.x, kinoState.y));
    if (gap > BUS_GONE) byBus.come = true;
    if (!canPunch() || driving.on || ride.busy || movies.busy || shopping.busy || taking.busy || fight.busy || fought() || card.id !== -1 || policeHud.on || police.state === "chase") { if (!(byBus.cab && driving.on)) byBus.ms = BUS_SHOWN_MS; return; }
    if (!byBus.come || byBus.wait > 0 || gap > BUS_NEAR || ride.platform) return;
    byBus.come = false; byBus.wait = BUS_AGAIN_MS;
    byBus.line = byBus.line < 0 ? 0 : (byBus.line + 1 + Math.floor(Math.random() * (BY_BUS.length - 1))) % BY_BUS.length; // never the last one again
    kinoSaysUp(BY_BUS[byBus.line], false);
  }
  function drawByBus() {
    if (byBus.ms >= BUS_SHOWN_MS) return;
    const { text } = byBus;
    toView(kinoState.x, kinoState.y, cam, view.viewW, view.viewH, at2, KINO_SIZE / 2);
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round"; ctx.font = "bold 12px sans-serif";
    byBus.w ||= ctx.measureText(text).width + 14;
    placer.draw(ctx, text, byBus.w, at2.x, at2.y, view.viewW, byBus.ms, 6);
    ctx.restore();
  }

  // How far north he has to go for his feet to be off the cars that stand; 0 when they are.
  function feetIn() {
    let back = 0;
    for (const list of city.bodies) for (let i = 0; i < list.length; i++) if (list[i].placed && !(list[i].speed >= HIT_MIN_SPEED)) back = Math.max(back, offFeet(list[i], city.me, FEET_UNDER));
    return back;
  }

  // The joystick (left half, floating) and the HUD corner both listen to #ui; the corner registers first and claims its finger.
  P.onDown((q) => {
    if (manager.current !== "play") { q.claimed = true; return; } // menus take taps through kino.input; no joystick there
    if (cityMap?.on) { cityMap.down(q.x, q.y, q.id); q.claimed = true; mapClosed(); return; } // every finger is the map's
    // The card is drawn over the minimap; the × lies over it too, so a tap right after closing is a double tap on the ×.
    if (!card.covers(q.x, q.y) && mini.hit(q.x, q.y) && (performance.now() - shutAt < 300 || openMap())) { q.claimed = true; return; }
    if ((q.x * view.scale + view.offsetX) / dpr() < 48 && (q.y * view.scale + view.offsetY) / dpr() < 48) { hud = !hud; uiDirty = true; q.claimed = true; }
  });
  P.onMove((q) => cityMap?.move(q.x, q.y, q.id));
  P.onUp((q) => cityMap?.up(q.id, q.cancelled));
  pc?.onWheel((dy, x, y) => manager.current === "play" && !!cityMap?.wheel(dy, (x * dpr() - view.offsetX) / view.scale, (y * dpr() - view.offsetY) / view.scale)); // x, y: of the page already
  function openMap() {
    if (!cityMap || !live || manager.busy || !miniOn() || (city.ride.busy && !city.ride.aboard) || city.movies.busy || city.shopping.busy) return false; // on a bus it opens
    voices.hushAll(); sfx.stopAll(); mini.show(false);
    cityMap.open({ x: city.me.x + KINO_BOX / 2, y: city.me.y + KINO_BOX / 2, angle: going.angle, driving: city.driving.on }, missionsNow(), pc?.kind === "keys");
    return true;
  }
  // After whatever may have closed it: #ui holds the map still.
  function mapClosed() { if (!cityMap.on) { shutAt = performance.now(); uiDirty = true; scaler.hold(); } }
  // Who is on the card, in the talk or in the police's box, as they are seen in the street.
  const faces = createFaces();
  function faceOf(id) {
    const p = city?.people.find(id);
    return p ? faces.faceOf(p.look, p.variant ?? 0, { uniform: city.onDuty(id) ? "police" : city.ambulance.crewOnDuty(id) ? "crew" : null }) : null;
  }
  // The fist button claims its finger before the joystick sees it.
  const talking = createTalking({ pointers: P, city: () => city, kino: kinoState, health, memory, clock, films, speaking: voices.talking, named: story.isCast, face: faceOf,
    onSay: (text, id) => { if (id === "kino") kinoSays(text); else speak(text, id, AFTER_KINO, toneOf(id), placeNear); },
    onHush: (id) => { voices.hush(id); voices.hush(KINO.id); } });
  let lift = 0;
  const halted = () => !!city && (city.police.state === "caught" || city.policeHud.jailing); // by the police: the world stands still
  // Somebody he fights: his foe, or an officer at him (cops.mjs).
  const fought = () => city.fight.foe || city.cops.rival(kinoState.x, kinoState.y);
  const canAct = () => manager.current === "play" && !!city && !problem && health.phase === "alive" && !city.dip.sinking && !halted();
  const canPunch = () => canAct() && !city.ride.away && !city.indoors && !talking.on;
  P.onDown((q) => { if (!q.claimed && (city?.ride.down(q.x, q.y, q.id) || city?.movies.down(q.x, q.y, q.id) || city?.shopping.down(q.x, q.y, q.id))) q.claimed = true; }); // the cinema, boarding and fast travel, before the fist: the panel covers it
  P.onUp((q) => { city?.ride.up(q.id); city?.movies.up(q.id); city?.shopping.up(q.id); });
  // Over the car or motorbike he can take; at the wheel the way out is the round button's.
  const carShown = () => canPunch() && !fadeIn && !city.driving.on && !!city.taking.can && !city.taking.busy && !fought() && card.id === -1 && !city.ride.busy && !city.movies.busy && !city.shopping.busy;
  const take = () => city.taking.press(); // false, nobody to have out of it: it honks, and the touch is spent
  const atDoor = () => canPunch() && !fadeIn && city.taking.busy && !!city.taking.can; // it stays, dark: he sees that he was heard while the door gives way
  const carButton = createCarButton({ pointers: P, onPress: take, visible: () => carShown() || atDoor(), label: () => t(city.taking.kind === "own" ? GET_IN : city.taking.busy ? ROBBING : ROB), lit: () => !city.taking.busy });
  // At the wheel of a police car, over the way out: its siren and its lights.
  const sirenShown = () => canPunch() && !fadeIn && card.id === -1 && city.driving.on && (city.driving.vehicle.id === "police" || city.driving.vehicle === PATROL);
  const toggleSiren = () => { if (!(city.driving.siren = !city.driving.siren)) sfx.siren.stop(OWN_SIREN); };
  const sirenButton = createCarButton({ pointers: P, onPress: toggleSiren, visible: sirenShown, label: () => t(SIREN), lit: () => !!city.driving.siren });
  // At the wheel of a taxi, in the same place (it has no siren): whether he takes fares. Off each time he gets in.
  const workShown = () => canPunch() && !fadeIn && card.id === -1 && city.driving.on && city.driving.vehicle.id === "taxi";
  const toggleWork = () => { city.driving.working = !city.driving.working; };
  const workButton = createCarButton({ pointers: P, onPress: toggleWork, visible: workShown, label: () => t(WORK[city.driving.working ? 1 : 0]), lit: () => !!city.driving.working });
  const fist = createFistButton({ pointers: P, image: assets.images.fist, visible: canPunch, onPunch: press, other: () => assets.images[buttonNow()] ?? null });
  // What the round button is for: out of the car he drives, or his fists.
  const buttonNow = () => city.driving.on ? "getout" : "fist";
  function press() { if (city.driving.on) city.taking.press(); else city.fight.punch(); }
  fist.layout(view.viewW, view.viewH);
  mini.layout(view, dpr());
  let pesosShown = null;
  let fistShown = 0; // 0 hidden, 1 up, 2 held: what #ui last showed
  let sirenDrawn = 0; // the same of the siren's button or the taxi's, and whether it was on
  // A tap shows who somebody is. After the buttons, which claim their fingers, and before the stick, which claims the left half.
  const at2 = { x: 0, y: 0 };
  function personAt(vx, vy) {
    const tap = fromView(vx, vy, cam, view.viewW, view.viewH, at2), tx = tap.x, ty = tap.y, k = view.viewW / (cam.vw ?? cam.w);
    let best = -1, bestD = TAP_NEAR * (pc ? Math.max(1, view.viewH / 360) : 1); // a browser with more units to the screen: the person is larger in them
    for (let i = 0; i < city.citizens.count; i++) {
      const p = city.citizens.at(i);
      const d = Math.hypot(p.x - tx, p.y - ty) * k;
      if (d < bestD && p.sink === 0) { bestD = d; best = p.id; }
    }
    return best;
  }
  const card = createCard({ pointers: P, visible: () => manager.current === "play" && !!city && !problem && !talking.on && !halted() && !cityMap?.on, face: faceOf,
    action: { label: (c) => t(c.hearts ? TALK : GREET), can: (id) => talking.can(id, isNeeded(id)), run: (id) => talking.start(id, isNeeded(id) ? createScript({ ...story.talkWith(id), onEnd: (i) => { story.talked(id, i); memory.note(id, "talked"); } }) : null) }, onOpen: (id) => talking.call(id, isNeeded(id)), personAt, lines: (id) => city.people.card(id, story.isCast(id)) });
  // The card follows its person; gone, under water or out of the view, it closes.
  function placeCard() {
    if (card.id === -1) return;
    const p = city.people.find(card.id);
    if (!p || p.sink > 0) return card.hide();
    toView(p.x, p.y, cam, view.viewW, view.viewH, at2);
    const x = at2.x, y = at2.y;
    if (x < 0 || y < 0 || x > view.viewW || y > view.viewH) return card.hide();
    toView(p.x, p.y, cam, view.viewW, view.viewH, at2, KINO_SIZE / 2);
    const head = at2.y;
    toView(kinoState.x, kinoState.y, cam, view.viewW, view.viewH, at2);
    card.place(x, y, head, at2.x, at2.y);
  }
  // Its middle 8 over the vehicle's drawing: half of what the drawing takes up and down the screen, above its middle.
  function placeCarButton() {
    const car = city.taking.can, { vehicle: v, hx, hy } = car, c = Math.cos(cam.angle ?? 0), s = Math.sin(cam.angle ?? 0);
    toView(car.x, car.y, cam, view.viewW, view.viewH, at2, (v.zoom ?? 1) * (v.length * Math.abs(hx * s + hy * c) + v.width * Math.abs(hy * s - hx * c)) / 2);
    carButton.place(at2.x, at2.y - 8, view.viewW, view.viewH);
  }
  const stick = joystick({ pointers: P, side: "left", viewW: () => view.viewW, radius: 48 });

  // The screen has more pixels than the page: up to twice as many a side are drawn, fewer on a slow device.
  const resize = () => gl.resize(kino.device.width, kino.device.height, scaler.scale);
  kino.device.onChange?.(() => { resize(); fist.layout(view.viewW, view.viewH); mini.layout(view, dpr()); uiDirty = true; refill = true; stillAt = -Infinity; if (cityMap) cityMap.dirty = true; });
  pc?.onRelay(() => { fist.layout(view.viewW, view.viewH); mini.layout(view, dpr()); uiDirty = true; stillAt = -Infinity; if (cityMap) cityMap.dirty = true; }); // fingers or keys: only the UI
  // E is for the other button: the round one by the corner has Space, and is E's too only when there is no other.
  const other = () => city.ride.act ?? city.movies.act ?? city.shopping.act ?? card.act;
  const moment = () => other() ?? (sirenShown() ? { go: toggleSiren } : workShown() ? { go: toggleWork } : canPunch() && city.driving.on ? { go: press } : carShown() ? { go: take } : null);

  let started = false, wanted = Number(PREVIEW.get("police")) || 0, fined = PREVIEW.get("fine"); // preview only: ?fine=red (or wrong_way, pavement, bus_lane): told to pull over for it
  const held = PREVIEW.get("go")?.split(",").map(Number); // preview only: ?go=1,0 holds the stick
  const start = () => { if (!started && !problem) { started = true; load().catch((e) => { problem = e; console.error(e); }); } };
  async function load() {
    if (!gl.available) throw new Error("webgl " + (gl.error || ""));
    // The hour that was kept lights the still city; the people's sheets, large, are decoded meanwhile.
    const clocked = clock.load().then(() => { hourRead = true; });
    const folk = Promise.all([picture(art("sprites/people.webp"), { premultiplyAlpha: "premultiply" }), picture(art("sprites/people-dye.webp"), RAW)]);
    // As a bitmap the ground goes up in a tenth of the time.
    const soil = picture(art("sprites/ground.webp"), { premultiplyAlpha: "premultiply" });
    folk.catch(() => {}); soil.catch(() => {}); // awaited further on, where a failure is told
    await go.step("map");
    const map = await loadTiled(art("assets/city.tmj"), { loadImage: async () => null });
    await go.step("atlas");
    const atlasCanvas = document.createElement("canvas"); atlasCanvas.width = 2048; atlasCanvas.height = 2048;
    const atlasCtx = atlasCanvas.getContext("2d");
    // Each picture is painted on a small canvas and goes whole into the atlas: else the browser copies its 16 MB a thousand times over.
    const desk = document.createElement("canvas"); desk.width = desk.height = 128;
    const deskCtx = desk.getContext("2d", { willReadFrequently: true }), cells = [];
    const atlas = paintAtlas(atlasCtx, 1024, 2048, 2048, assets.images.roofs, deskCtx, cells);
    atlasCtx.imageSmoothingEnabled = deskCtx.imageSmoothingEnabled = false; // as paintAtlas has them while it paints
    for (const cell of cells) { cell(); await go.pause(); }
    atlasCtx.imageSmoothingEnabled = true;
    atlasCtx.drawImage(assets.images.props, 0, 1024); // houses.mjs maps prop uv to this spot
    await go.step("houses");
    // What is drawn has MOST_FLOORS at most; places.mjs is given the map itself.
    const base = capped(movedDoors(map.objects), MOST_FLOORS); // a house a site took the front of has its door aside
    const groundId = (c, r) => map.tileAt("ground", c, r)?.id, low = (n) => Math.min(n, MOST_FLOORS), floorsAt = (c, r) => low(map.tileAt("buildings", c, r)?.properties.floors ?? 0);
    // The 3/4 view: a building is one map object.
    const lots = new Map(), person = KINO_SIZE * PERSON;
    for (const o of base) if (o.properties?.floors) for (let y = o.y; y < o.y + o.h; y += TILE) for (let x = o.x; x < o.x + o.w; x += TILE) lots.set(`${x / TILE},${y / TILE}`, o);
    const first = (c, r) => { const o = lots.get(`${c},${r}`); return (DOOR_OVER * person) / (o?.type === "house" && o.properties.style !== "tower" ? HOUSE_DOOR : TOWN_DOOR); };
    const inset = createInset({ cols: map.cols, rows: map.rows, tile: TILE, floorH: FLOOR_H, floorsAt, sameAt: (c, r) => lots.get(`${c},${r}`) ?? map.tileAt("buildings", c, r).id,
      ground: first, upper: (c, r) => UPPER_FLOOR * first(c, r) });
    await go.pause();
    const hang = frontSigns(atlas, { tile: TILE, floorH: FLOOR_H, inset, person });
    const stalls = createStalls(base);
    // A cell is solid when its tile in any tile layer has the property solid (every building tile). Not the water tile (id 4): he can walk into the lake,
    // and falls in (water.mjs).
    const tileLayers = map.layers.filter((L) => L.type === "tilelayer"), pumps = pumpCells(map.objects, TILE);
    const solidAt = (c, r) => pumps.has(`${c},${r}`) || tileLayers.some((L) => { const g = map.tileAt(L.name, c, r); return g?.properties.solid === true && g.id !== 4; });
    const parked = createParked(map.objects, VEHICLES, { solid: solidAt, road: (c, r) => { const id = map.tileAt("ground", c, r)?.id; return id === 0 || id === 3; } });
    const taken = new Set(parked.lots.map((q) => q.id)); // those of the lots that are vehicles: no longer props
    // No water tanks on the roofs (owner); the two on the ground stay, people walk round them.
    const houses = (objects) => houseSteps(objects, atlas, PROPS, { tile: TILE, floorH: FLOOR_H, facade: hang, live: stalls.of, wooden: (o) => woodenDoor(o, { tile: TILE, groundId, floorsAt }) }), barrio = await go.run(houses(base.filter((o) => o.type !== "sign" && !taken.has(o.id) && !(o.type === "tank" && o.properties.z !== undefined)))), stations = stationScene(base, atlas, { tile: TILE, ground: (c, r) => map.tileAt("ground", c, r)?.id });
    await go.pause();
    const grid = solidGrid(map.cols, map.rows, TILE, solidAt, barrio.solids.concat(parked.solids, stations.solids));
    const wet = solidGrid(map.cols, map.rows, TILE, () => false, barrio.water); // the lake's rects by cell, for people and pigeons
    const { cols, rows } = map;
    // The cells the parked cars stand on: three in a row at most.
    const parkedOn = new Set(parked.solids.slice(0, parked.solids.length - parked.lots.length).flatMap((b) => [0, 0.5, 1].map((k) => Math.floor((b.y + k * b.h) / TILE) * cols + Math.floor((b.x + k * b.w) / TILE))));
    await go.pause();
    // The ground people walk on: the homes were settled on this same grid (tools/settle_people.mjs), with the cars of the lots as the props they were.
    const lotBoxes = new Set(parked.lots.map((q) => q.box)), stood = withRects(grid, parked.lots.map((q) => q.was), (q) => lotBoxes.has(q));
    const walk = cityKinds(map, (c, r) => touchesSolid(stood, c, r) && !parkedOn.has(r * cols + c), (c, r) => coverOf(wet, c, r));
    await go.pause();
    // Where each shop is entered now (entrances.mjs), and what is drawn with it: what did not change is the same object as in base.
    const entrances = entrancesOf(map, walk), shown = entrances.objects.map((o, i) => (o === map.objects[i] ? base[i] : capped([o], MOST_FLOORS)[0]));
    await go.pause();
    const shops = shopBoxes(shown, atlas, { tile: TILE, floorH: FLOOR_H, facade: hang, roofDepthAt: (x, y) => { const q = inset.rectAt(Math.floor(x / TILE), Math.floor(y / TILE)); return q ? roofDepth(q) : Infinity; } }), cinema = cinemaScene(shown, atlas, { tile: TILE, floorH: FLOOR_H });
    await go.step("textures");
    const ground = await soil;
    await assets.images.sheet.decode?.().catch(() => {}); // off the main thread, not in the upload
    gl.castFolk?.(false); // people keep only the soft shadow under their feet (owner)
    gl.setAtlas(atlasCanvas); await go.pause(); gl.setGround(ground); await go.pause(); gl.setSprites(assets.images.sheet, SHEET.cols, SHEET.rows);
    // The vehicles' shine comes when it comes: the city does not wait for it, and without it they are drawn as they are.
    const shine = new Image(); shine.onload = () => gl.setShine(shine); shine.src = art("sprites/sheet-shine.webp");
    const idAt = (c, r) => map.tileAt("ground", c, r)?.id; // undefined off the map
    const footing = footingOf({ cols: map.cols, rows: map.rows, tile: TILE, idAt, builtAt: (c, r) => !!map.tileAt("buildings", c, r), objects: shown }); // what his feet and a park sound like
    await go.step("posts");
    // The street names' posts last: they keep clear of whatever else would hide them.
    await go.run(postSteps({ objects: shown, idAt, builtAt: (c, r) => !!map.tileAt("buildings", c, r),
      covers: coversOf({ cols: map.cols, rows: map.rows, floorH: FLOOR_H, floorsAt: floorsAt, boxes: shops.concat(barrio.boxes, stations.boxes, cinema.boxes), gables: barrio.gables, decals: barrio.decals.concat(stations.decals, cinema.decals), veils: barrio.veils }),
      others: barrio.veils.concat(barrio.solids.concat(parked.lots.map((q) => q.was)).map((q) => ({ x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h }))) }));
    const signed = await go.run(houses(shown.filter((o, i) => o.type === "sign" || i >= map.objects.length))); // and the slabs before a door on grass
    barrio.decals.push(...signed.decals); barrio.veils.push(...signed.veils); barrio.casts.push(...signed.casts);
    barrio.boxes.push(...backDoors(shown, atlas)); // the doors of the houses that turn their back
    await go.step("lanes");
    const lanes = await go.run(laneSteps(map.cols, map.rows, laneRoad(map), busways(map)));
    // A light at every junction; crosswalks (ground id 3) put the stop line before them.
    const signals = await go.run(signalSteps(lanes, map.cols, map.rows, (c, r) => map.tileAt("ground", c, r)?.id === 3));
    await go.step("marks");
    const marks = await go.run(groundSteps({ cols: map.cols, rows: map.rows, tile: TILE, idAt, builtAt: (c, r) => !!map.tileAt("buildings", c, r), objects: shown,
      stops: signals.junctions.flatMap((J) => J.approaches.flatMap((a) => a.stopNodes.map((i) => lanes.nodes[i]))) }));
    await go.step("mesh");
    const behind = createBehind([...shops, ...barrio.boxes, ...cinema.boxes, ...barrio.gables], floorsAt, { tile: TILE, floorH: FLOOR_H });
    const mesh = {
      cols: map.cols, rows: map.rows, tile: TILE, floorH: FLOOR_H, chunk: 16, props: { ...atlas.props, ...roofDetails(PROPS, atlas.props.metal) },
      boxes: [...shops, ...barrio.boxes, ...stations.boxes, ...cinema.boxes], gables: barrio.gables, decals: barrio.decals.concat(stations.decals, cinema.decals, marks, hang.decals), groundShade,
      groundAt: (c, r) => { const g = map.tileAt("ground", c, r); return g ? atlas.groundAt(g.id, c, r) : null; },
      buildingAt: (c, r) => { const b = map.tileAt("buildings", c, r); if (!b) return null; const p = b.properties; return { floors: low(p.floors), roof: atlas.roof[p.style], wall: atlas.wall[p.style], trim: atlas.trim[p.style], ...barrio.houseAt(c, r), ...cinema.cells.get(`${c},${r}`) }; },
    };
    mesh.wallAt = await go.run(facadeSteps({ cols: map.cols, rows: map.rows, tile: TILE, groundId, floorsAt, buildingAt: mesh.buildingAt, objects: shown, atlas }));
    const chunks = await go.run(chunkSteps({ ...mesh, inset, narrow: Math.sin(TURNED) || 1 }));
    await go.pause();
    const shades = buildShadows({ ...mesh, casts: barrio.casts });
    await go.pause();
    await go.run(gl.uploadSteps(chunks, shades));
    // Preview only: ?doors=0.5 holds every door on screen that much open.
    const doors = createDoors(listDoors({ objects: shown, atlas, tile: TILE, floorH: FLOOR_H, nameAt: mesh.wallAt.nameAt, wallAt: mesh.wallAt, plain: (c, r) => mesh.buildingAt(c, r)?.wall, floorsAt, lift: (c, r, z) => inset.rectAt(c, r)?.S(z) ?? z }),
      { inside: atlas.facade.inside, held: PREVIEW.has("doors") ? Number(PREVIEW.get("doors")) : null });
    resize();
    const me = { x: map.properties.spawnCol * TILE + TILE / 2 - KINO_BOX / 2, y: map.properties.spawnRow * TILE + TILE / 2 - KINO_BOX / 2, w: KINO_BOX, h: KINO_BOX };
    const isSidewalk = (c, r) => map.tileAt("ground", c, r)?.id === 1 && !isSolidCell(grid, c, r);
    const lane = laneCells(lanes);
    const isLane = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && lane[r * cols + c] === 1;
    const spawn = { c: map.properties.spawnCol, r: map.properties.spawnRow };
    const at = respawnCell(cols, rows, spawn, isSidewalk, isLane, spawn); // safety net: the spawn is lane-free by construction
    me.x = at.c * TILE + TILE / 2 - KINO_BOX / 2; me.y = at.r * TILE + TILE / 2 - KINO_BOX / 2;
    const pv = PREVIEW.get("at")?.split(",").map(Number); if (pv?.length === 2) { me.x = pv[0] * TILE + TILE / 2 - KINO_BOX / 2; me.y = pv[1] * TILE + TILE / 2 - KINO_BOX / 2; } // preview only: ?at=col,row
    // Kino's face for the meter; the tailor draws it, with his sheet, in what he wears.
    face = document.createElement("canvas"); face.width = face.height = 96;
    tailor.dress();
    const settled = await (await fetch(art("assets/homes.json"))).json();
    await go.pause();
    const places = createPlaces({ ...map, objects: entrances.objects }, { kinds: walk, settled, entrances: entrances.at });
    stalls.serve(places.workplaces());
    const night = createLights(shown, PROPS, places.zoneAt, hang.hung, TURNED, stalls.of);
    // The city can be seen: still, with him standing and the lamps of the hour, while the life of it is made.
    still = { me, mapW: cols * TILE, mapH: rows * TILE, behind, night };
    await go.step("town");
    // Kino on foot, and only he, walks round the goals and the street names' posts: the people's routes are frozen and the ball goes in.
    // Posts and trunks are narrow: he goes round them by his feet, which are drawn under his box, so for him they stand that much further up.
    const poles = postBases(map.objects).concat(lampBases(map.objects, PROPS)), trunks = trunkBases(map.objects, PROPS), spotOf = (q) => `${q.x},${q.y}`, thin = new Set(trunks.map(spotOf));
    // The stalls stop him and what he drives only while they are there (stalls.mjs): their rects are swapped for copies that go.
    const stands = stalls.take(barrio);
    const driveGrid = withRects(grid, poles.concat(stands.solids), stands.ours), footGrid = withRects(grid, goalSolids(map.objects.filter((o) => o.type === "goal"), map.objects.filter((o) => o.type === "goal-back")).concat(poles.concat(trunks).map((q) => ({ ...q, y: q.y - FEET_UNDER })), stands.solids), (q) => thin.has(spotOf(q)) || stands.ours(q));
    await go.pause();
    // Per junction: a ground rect for culling and stop bars (one per stop node).
    const lights = signals.junctions.map((J) => {
      let c0 = cols, c1 = -1, r0 = rows, r1 = -1;
      for (const k of J.cells) { c0 = Math.min(c0, k.c); c1 = Math.max(c1, k.c); r0 = Math.min(r0, k.r); r1 = Math.max(r1, k.r); }
      const x0 = c0 * TILE, y0 = r0 * TILE, x1 = (c1 + 1) * TILE, y1 = (r1 + 1) * TILE, bars = [];
      for (const a of J.approaches) {
        for (const i of a.stopNodes) {
          if (lanes.nodes[i].turns) continue; // the other one there draws its arrow
          const n = lanes.nodes[i], [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][n.dir];
          bars.push({ x: n.c * TILE + TILE / 2 + dx * (TILE / 2 - 2), y: n.r * TILE + TILE / 2 + dy * (TILE / 2 - 2), angle: n.dir * Math.PI / 2, node: i });
        }
      }
      if (J.buses !== undefined) { // the buses' own bars: on the right of the cars' one, and across the junction for those that come the other way
        const b = bars.find((q) => lanes.nodes[q.node].dir === J.buses), x = b.x + Math.cos(b.angle) * TILE, y = b.y + Math.sin(b.angle) * TILE;
        bars.push({ x, y, angle: b.angle, J, dir: J.buses }, { x: x0 + x1 - x, y: y0 + y1 - y, angle: b.angle + Math.PI, J, dir: (J.buses + 2) % 4 });
      }
      return { x0: x0 - 3 * TILE, y0: y0 - 3 * TILE, x1: x1 + 3 * TILE, y1: y1 + 3 * TILE, bars, both: J.buses === undefined ? 0 : 2 }; // padded: stop bars lie outside the cell bbox; both: its arrows are for left and right, beside the green
    });
    const traffic = createTraffic({ lanes, tile: TILE, vehicles: fleetOf(VEHICLES), extra: [AMBULANCE, PATROL, PATROL, PATROL, PATROL, PATROL], signals, fits: (car) => !transit.hits(car) && !crossing.endangers(car, city.citizens, city.clock), walkers: () => crossing }); // no car appears on a bus, nor where it would run over somebody who is crossing
    // The buses keep to their lights as strictly as the cars, so mayCross needs no word of them. vehicles: all that can run somebody over.
    const transit = createTransit({ objects: map.objects, signals, isCross: (c, r) => idAt(c, r) === 3, vehicle: BUS, tile: TILE }), vehicles = traffic.cars.concat(transit.buses), lit = vehicles.slice(); // lit: those, and the one Kino drives; both, and those he leaves standing
    await go.pause();
    // A cell is clear when no placed car overlaps it (the unpin fallback); the probe box is reused.
    const cell = { x: 0, y: 0, w: TILE, h: TILE };
    const clearOfCars = (c, r) => {
      cell.x = c * TILE; cell.y = r * TILE;
      if (standing.at(cell.x + TILE / 2, cell.y + TILE / 2)) return false;
      for (let i = 0; i < vehicles.length; i++) if (vehicles[i].placed && carOverlaps(vehicles[i], cell)) return false;
      return true;
    };
    const clearOffLane = (c, r) => clearOfCars(c, r) && !isLane(c, r);
    const crossing = createCrossing({ lanes, signals, cols, rows, isCross: (c, r) => map.tileAt("ground", c, r)?.id === 3 });
    // Asked while people walk (never during load), so city is set and its clock is the one the lights and traffic run on.
    const mayCross = (c, r) => crossing.safe(c, r, traffic.cars, city.clock);
    await go.pause();
    // People walk cell to cell, so a cell with any solid in it is closed to them.
    const berths = createBerths({ lanes, signals, isCross: (c, r) => idAt(c, r) === 3 }), stops = stopsOf(map, walk, (x, y) => berths(x, y).length > 0), ways = createWays({ cols, rows, kinds: walk, lawn: lawnOf(map), waits: waitsOf(map), stops });
    await go.pause();
    const citizens = createCitizens({ cols, rows, kinds: walk, mayCross, dress: dressAmong, manner: (id) => city.people.manner(id), next: ways.nextCell, perSector: 3, fills: (id) => city.presence.fills(id),
      habits: createHabits({ kinds: walk, cols, rows, tile: TILE, sights: sightsOf(map.objects, walk, cols, rows, TILE) }) });
    await go.pause();
    // Nobody runs or is thrown through a parked car. Only now: to the citizens the pavement beside a wall would be a closed-in strip.
    const busway = createBusway({ lines: transit.lines, width: BUS.width });
    const standing = createStanding({ parked, grid, also: [driveGrid, footGrid], kinds: walk, traffic, onWay: busway.on, driven: () => (driving.on ? driving.uid : null), lists: [vehicles, lit], tile: TILE });
    traffic.setParked(standing.list);
    citizens.limit = Math.round(MAX_CITIZENS * Math.min(1, scaler.scale));
    await go.pause();
    // Pigeons stand on open ground: not solid, not road (ids 0, 3), not water (id 4). Sampled once: tileAt allocates.
    const open = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const id = map.tileAt("ground", c, r)?.id;
      open[r * cols + c] = id !== undefined && id !== 0 && id !== 3 && id !== 4 && !isSolidCell(grid, c, r) ? 1 : 0;
    }
    const inRect = (list, x, y) => {
      if (list) for (let i = 0; i < list.length; i++) { const q = list[i]; if (x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) return true; }
      return false;
    };
    const isFree = (x, y) => {
      const c = Math.floor(x / TILE), r = Math.floor(y / TILE), i = r * cols + c;
      return c >= 0 && r >= 0 && c < cols && r < rows && open[i] === 1 && !inRect(grid.buckets?.[i], x, y) && !inRect(wet.buckets?.[i], x, y);
    };
    const pigeons = createPigeons({ spots: map.objects.filter((o) => o.type === "pigeons"), isFree, max: 60 });
    const dip = createDip({ rects: barrio.water });
    await go.pause();
    // Kino crosses streets and lawns; into the water he would sink.
    const paths = createPaths({ cols, rows, kinds: walk, ways, lanes, open: (c, r) => !isSolidCell(footGrid, c, r) && !dip.wet((c + 0.5) * TILE, (r + 0.5) * TILE) });
    paths.snap(me.x, me.y); // its one flood of the city, here rather than at the first way asked for
    guide = createGuide({ paths });
    sites = sitesOf({ places, objects: map.objects });
    zones = places;
    await go.pause(); // signPictures reads the atlas's canvas back
    signs = signPictures({ canvas: atlasCanvas, atlas, make: () => document.createElement("canvas") }); // the atlas's cells are painted by now
    cityMap = createCityMap({ sites, signs, zones: ZONES, places, paths, guide, cols, rows, lang: kino.device.lang });
    await go.pause();
    // Under a car or in the water a ball goes back to its spot.
    const spot = { x: 0, y: 0, w: 6, h: 6 }, lost = (x, y) => {
      spot.x = x - 3; spot.y = y - 3;
      return dip.wet(x, y) || !!standing.at(x, y) || lit.some((c) => c.placed && carOverlaps(c, spot));
    };
    const ofType = (type) => map.objects.filter((o) => o.type === type);
    const football = createFootball({ placer, courts: ofType("court"), balls: ofType("ball"), goals: ofType("goal"), backs: ofType("goal-back"), grid, gone: lost,
      words: { big: t({ es: "¡GOOOL!", en: "GOOOAL!" }), said: t({ es: ["¡GOOOL!", "¡Goooolazo!", "¡Golazo!", "¡Gol, gol, gol!"], en: ["GOOOAL!", "What a goal!", "Goal, goal, goal!"] }) } });
    let police = null; // made below, once there is everything it asks
    const report = { what: "", p: null }, offence = (what, p) => { if (city?.hushed) return; report.what = what; report.p = p; police?.report(report); };
    // What Kino does to them is remembered, and the police may hear of it.
    const OFFENCE = { hit: "blow", run_over: "run_over", car: "vehicle", stole_car: "vehicle" };
    const nursing = (id) => !!city?.ambulance.crewOnDuty(id), inWard = (id) => { const c = people.change(id); return c?.what === "ward" && clock.ms < c.at; };
    const tell = (what, p, by = "kino", wheel) => { city.people.tell(what, p, by, wheel); if (what === "run_over") city.company.event("crash", p.x, p.y); if (p && by === "kino" && OFFENCE[what]) offence(what === "hit" && nursing(p.id) ? "medic" : OFFENCE[what], p); // medic: the police know no such word, and take it as grave
      if (what === "lost_to_kino" && by === "kino" && police?.untouchable(p.id)) offence("felled", p); };
    const untouchable = (id) => !!police?.untouchable(id);
    const free = (id) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return false; return !people.gone(id) && carhits.inCar(id) === undefined && !carhits.onFoot(id) && !inWard(id) && !city?.ambulance.busy(id) && city?.taxi?.client?.id !== id; };
    await go.pause();
    const drivers = createDrivers({ cars: traffic.cars, ids: Object.keys(settled.people).map(Number), who: (id) => people.glance(id), free });
    const carhits = createCarhits({ traffic, still: (c) => city.shove.still(c), vehicles, street: lit, citizens, tell, clock, fetched: inWard, parked: standing, bill: (id) => people.repair(id), driverOf: drivers.of, struck: (c) => { if (c.vehicle?.id === "police" || c.vehicle === PATROL) offence("vehicle", { id: -1, x: c.x, y: c.y }); } });
    const kicks = (id) => !city.onDuty(id) && !city.ambulance.crewOnDuty(id); // police and paramedics at work do not
    const cops = createCops({ citizens, hitKino, flinch: (dx, dy) => fight.flinch(dx, dy) });
    const fight = createFight({ citizens, hitKino, tell, officers: cops, metal: carhits, untouchable, kicks, angry: (id) => city.people.angry(id, "kino") });
    const brawls = createBrawls({ citizens, tell, untouchable, kicks, isAngry: (id) => city.people.angry(id), kin: (a, b) => city.people.kin(a, b), nerveOf: (id) => city.people.who(id).nerve });
    const people = createPeople({ places, memory, clock, citizens, fight, brawls, storage, seen, tenure: settled.tenure, spared: story.isCast, uniformed: nursing,
      days: { changed: (id, at) => city.presence.changed(id, at), says: (id) => city.yards.says(id) ?? city.presence.says(id), liked: (id, day) => city.presence.liked(id, day), rides: (id) => routines.rides(people.who(id)) } });
    await go.pause();
    const riders = createRiders({ transit }), routines = createRoutines({ places, ways, stops, riders, person: people.who, drowned: people.gone, changes: people.change });
    const busetas = createBusetas({ traffic, lanes, berths, holds: (car) => city.carhits.holds(car), fits: (car) => !transit.hits(car) && !crossing.endangers(car, citizens, city.clock) });
    const presence = createPresence({ bus: busetas.door, coming: busetas.coming, soon: busetas.soon, riders, routines, ways, citizens, places, stops, ids: Object.keys(settled.people).map(Number), who: people.who, gone: people.gone, kinds: walk, cols,
      roofed: (c, r) => !!map.tileAt("buildings", c, r) });
    const yards = createYards({ citizens, routines, places, who: people.who, gone: people.gone, ids: Object.keys(settled.people).map(Number), tile: TILE });
    await go.pause();
    const markets = map.objects.filter((o) => o.type === "door" && o.properties.use === "market");
    const pets = createPets({ petOf: (id) => people.who(id).pet, people: settled.people, zoneAt: places.zoneAt, kinds: walk, cols, rows,
      strays: strayHomes({ kinds: walk, cols, rows, people: Object.keys(settled.people).length, markets }) });
    const { withDog } = pets;
    pets.withDog = (id) => presence.withDog(id) ?? withDog(id); // some of those whose day is not known yet, too
    const body = createBody({ storage, now: () => clock.ms }); // read after the clock, which says how long ago he ate
    const wardrobe = createWardrobe({ storage, now: () => clock.ms, onChange: (look) => { if (!PREVIEW.has("wear")) tailor.wear(look); } });
    // What was kept, the drowned before the streets are filled. A storage that never answers is not waited for: unread, nothing is written over it.
    await Promise.race([Promise.all([clocked.then(body.load), memory.load(), people.load(), story.load(), wardrobe.load()]), new Promise((done) => setTimeout(done, STORAGE_MS))]);
    await go.step("days");
    await go.run(presence.warming(clock.ms, me.x, me.y, START_STATES));
    // clock: game time in ms (sum of the play scene's dt); the lights run on it, so they freeze while the game is paused
    const { width, height } = assets.images.sheet;
    for (const kind of ["sad", "angry", "scared", "happy", "talking"]) { const s = MOODS[kind]; moodSigns[kind] = { u0: s.x / width, v0: s.y / height, u1: (s.x + s.w) / width, v1: (s.y + s.h) / height }; }
    const driving = createDriving({ grids: [driveGrid], cars: [lit, standing.list], weigh: (c) => (city.patrol.after(c) ? massOf(c) : city.shove.weigh(c)) });
    const shove = createShove({ traffic, standing, citizens, grids: [driveGrid], others: [lit, standing.list], holds: carhits.holds, empty: carhits.idle, coming: carhits.coming, wet: (x, y) => dip.wet(x, y), tile: TILE });
    const wheels = VEHICLES.find((v) => v.id === PREVIEW.get("drive")); // preview only: at the wheel from the start, on the nearest lane, along it
    if (wheels) {
      const far = (n) => Math.hypot((n.c + 0.5) * TILE - me.x, (n.r + 0.5) * TILE - me.y) + (parked.at((n.c + 0.5) * TILE, (n.r + 0.5) * TILE) ? 1e9 : 0), n = lanes.nodes.reduce((a, b) => (far(b) < far(a) ? b : a));
      driving.enter(wheels, (n.c + 0.5) * TILE, (n.r + 0.5) * TILE, n.dir * Math.PI / 2, "drive");
    }
    lit.push(driving);
    const box = { x: 0, y: 0, w: KINO_BOX, h: KINO_BOX }, roomAt = (x, y) => {
      box.x = x - KINO_BOX / 2; box.y = y - KINO_BOX / 2;
      return !boxSolid(footGrid, box) && !boxSolid(wet, box) && !lit.some((c) => c.placed && carOverlaps(c, box));
    };
    const robbed = Object.create(people, { rob: { value: (p, his) => { const amount = people.rob(p, his); if (amount > 0 && his) offence("robbed", p); return amount; } } });
    const purse = createPurse({ people: robbed, untouchable, citizens, kino: kinoState, clock });
    gl.stamp?.(billsPicture(document.createElement("canvas")), PICTURE.x, PICTURE.y);
    gl.stamp?.(arrowPicture(document.createElement("canvas")), ARROW.x, ARROW.y);
    const ride = createRide({ transit, wallet: people.money.wallet, clock, citizens, me });
    await go.step("duty");
    const officers = new Set(places.officers()), onDuty = (id) => officers.has(id) && routines.onDuty(id, clock.ms);
    for (const id of officers) { routines.onDuty(id, 0); await go.pause(); } // who they are, told now: else the first offence stops the frame for it
    // Those on duty, asked again once a second: where they are, or where they were last known to be.
    const posts = places.workplaces().filter((w) => w.kind === "police" || w.kind === "police-post"), station = { x: posts[0].x, y: posts[0].y }, wards = places.workplaces().filter((w) => w.kind === "hospital" || w.kind === "health-post");
    let duty = [], dutyAt = -Infinity;
    const onBeat = () => {
      if (city.clock - dutyAt < 1000) return duty;
      dutyAt = city.clock; duty = [];
      for (const id of officers) {
        if (!onDuty(id) || people.gone(id) || police.detained(id)) continue;
        const r = presence.lives.get(id);
        duty.push({ id, x: r?.x || station.x, y: r?.y || station.y, partner: places.officerOf(id).partner });
      }
      return duty;
    };
    const built = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) built[r * cols + c] = map.tileAt("buildings", c, r) ? 1 : 0;
    const see = (a, b) => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16);
      for (let i = 1; i < n; i++) if (built[Math.floor((a.y + (b.y - a.y) * i / n) / TILE) * cols + Math.floor((a.x + (b.x - a.x) * i / n) / TILE)]) return false;
      return true;
    };
    police = createPolice({ officers: onBeat, summon: presence.summon, citizens, see, money: people.money, station, tell: (what, p, by) => people.tell(what, p, by), patrolSees: (at) => city.patrol.sees(at),
      stop: (p) => { if (fight.foe === p) fight.reset(); brawls.stop(p); }, tile: TILE });
    storage.get(HEAT).then((v) => { if (!police.heat) { police.restore(Number(v)); keptHeat = police.heat; } }, () => {});
    const policeHud = createPoliceHud({ police, pointers: P, choose: answered, onSay: policeSays, face: faceOf, cash: () => city.purse.balance }), copEnv = { kino: { x: 0, y: 0, alive: true, hurt: false, wet: false, car: false, rolling: false, hidden: false, indoors: false, spotted: false, patrolled: false, expected: false }, clock, view: seen, area, cars: traffic.cars };
    const emergency = createEmergency({ traffic, lanes, signals, isCross: (c, r) => idAt(c, r) === 3, clear: createClear({ lanes, signals, isCross: (c, r) => idAt(c, r) === 3, buses: transit.buses,
      people: { get count() { return citizens.count + (kinoState.alive ? 1 : 0); }, at: (i) => (i < citizens.count ? citizens.at(i) : kinoState) } }) }); // he is on the crosswalks too
    const ambulance = createAmbulance({ citizens, emergency, traffic, car: traffic.cars.find((c) => c.vehicle === AMBULANCE), places, people, cast: story.isCast, hourOf: () => clock.hour, tile: TILE,
      siren: { set: (id, v) => { if (city.movies.watching) sfx.siren.stop(id); else sfx.siren.set(id, v); }, stop: sfx.siren.stop } }), rescue = { kino: kinoState, view: seen, area, cars: lit };
    const patrol = createPatrol({ cars: traffic.cars, vehicle: PATROL, emergency, traffic, police, citizens, see, grids: [driveGrid], others: [transit.buses, standing.list], wet: (x, y) => dip.wet(x, y), tile: TILE,
      siren: { set: (id, v) => { if (city.movies.watching) sfx.siren.stop(id); else sfx.siren.set(id, v); }, stop: sfx.siren.stop }, bump: (blow, c) => bumped(blow, c),
      cutoff: createCutoff({ lanes, tile: TILE }) }), chased = { kino: { x: 0, y: 0, alive: true, hidden: false, car: null, pace: 0 }, view: seen };
    const taking = createTaking({ driving, standing, traffic, carhits, me, free: roomAt, patrol, still: shove.still });
    const offences = createOffences({ lanes, signals, busways: busways(map), tile: TILE, pavement: (x, y) => idAt(Math.floor(x / TILE), Math.floor(y / TILE)) === 1,
      blocked: (x, y) => !!standing.at(x, y) || vehicles.some((c) => c.placed && c.speed <= 5 && Math.hypot(c.x - x, c.y - y) < 40) });
    const may = () => mayEnter(police, police.officerNear(kinoState, KEPT_OUT.officer), city.patrol.watching(kinoState, KEPT_OUT.patrol * TILE));
    const movies = createMovies({ objects: map.objects, films, wallet: people.money.wallet, clock, health, me, may });
    const shopping = createShopping({ objects: map.objects, places, citizens, transit, wallet: people.money.wallet, body, clock, health, me, wardrobe, tailor, may, there: stalls.there,
      face: faceOf, says: (place) => city?.hawkers?.lineOf(place) ?? "" });
    const covered = createCovered(floorsAt, TILE);
    city = { shove, doors, covered, walled: createWalled(floorsAt, TILE, KINO_SIZE * 0.44), patrol, chased, offences, emergency, ambulance, rescue, bodies: [vehicles, standing.list], hides: stations.hides, under: stations.under, behind, police, policeHud, copEnv, offence, posts, station, wards, onDuty, ride, movies, body, wardrobe, shopping, presence, yards, busetas, stops, routines, driving, taking, standing, busway, onBusway: busway.list, crossing, inWay: createInWay(traffic), lit, pets, purse, night, stalls, canopy: createCanopy(barrio.veils), people, citizens, drivers, carhits, fight, cops, brawls, pigeons, football, dip, lights, parked, grid, footGrid, me, mapW: cols * TILE, mapH: rows * TILE, cols, rows, traffic, transit, vehicles, signals, clock: Number(PREVIEW.get("t")) || 0, clearOfCars, clearOffLane, isSidewalk, isLane, spawn };
    city.footing = footing;
    city.hawkers = createHawkers({ places, citizens, clock, placer, seed: Date.now(), words: Object.fromEntries(Object.entries(CRIES).map(([k, list]) => [k, list.map((p) => t(p))])),
      say: (b) => speak(b.text, b.id, AS_CALL, "happy"), hush: (id) => { if (!talking.on && !fightTalk.has(id)) voices.hush(id); } }); // not over the words of a fight or a talk
    shopping.onBuy = (place) => city.hawkers.thank(place);
    // Who may hail a cab: nobody the story, a talk or a bubble has, nor who would shut their stall by going; and in sight.
    const sellers = places.workplaces().filter((w) => w.seller);
    city.mayHail = (p) => !untouchable(p.id) && !story.isCast(p.id) && !isNeeded(p.id) && !busy(p) && card.id !== p.id && !fightTalk.has(p.id) && !city.hawkers.has(p.id) && !city.company.has(p.id) && !carhits.onFoot(p.id)
      && !sellers.some((w) => attendant(citizens, w.seller) === p) && inSight(p);
    city.taxi = createTaxi({ citizens, stops: cabStops(places.workplaces(), isLane), isLane, see, seed: Date.now(), earn: (n) => people.money.wallet.earn(n, "taxi"), tell,
      fits: city.mayHail });
    // Who is about talks: two who stop, who greets in passing, who has seen something, the couples who walk together. Its dice, as those of the habits, are always the same: they move people.
    city.company = createCompany({ citizens, placer, words: Object.fromEntries(Object.entries(GOSSIP).map(([k, list]) => [k, list.map((p) => t(p))])),
      hour: () => clock.hour, sexOf: (id) => people.who(id).sex, knows: people.knows, homely: (p) => !BUSY_ZONES.has(places.zoneAt(p.x, p.y)?.key), spare: presence.spare, visible: (p) => inView(p, cam, 0),
      fit: (p) => !busy(p) && !citizens.held(p) && !fightTalk.has(p.id) && !city.hawkers.has(p.id),
      say: (text, id, as) => sfx.muted || (as === "event" ? speak(text, id, AS_CALL, "scared") : speak(text, id, AS_MURMUR, as === "greet" ? "happy" : toneOf(id), placeSeen)), // muted: only seen
      speaking: voices.talking, hush: (id) => { if (!talking.on && !fightTalk.has(id) && !city.hawkers.has(id)) voices.hush(id); } });
    city.pill = createStreetPill({ places });
    city.address = createAddressPanel({ map, places });
    city.cast = createStoryCast({ citizens, summon: presence.summon, story });
    // Preview only: ?patrol brings a police car of the traffic down the lane by him.
    if (PREVIEW.has("patrol")) city.beside = () => {
      const off = (i) => Math.hypot((lanes.nodes[i].c + 0.5) * TILE - me.x, (lanes.nodes[i].r + 0.5) * TILE - me.y);
      let n = lanes.nodes.reduce((a, q, i) => (q.next.length === 1 && q.prev.length === 1 && (a < 0 || off(i) < off(a)) ? i : a), -1);
      for (let k = 0; k < 4 && lanes.nodes[n].prev.length === 1; k++) n = lanes.nodes[n].prev[0];
      const i = Math.max(0, traffic.cars.findIndex((c) => !c.reserved && c.vehicle.id === "police")), at = lanes.nodes[n], [to] = at.next;
      traffic.cars[i].vehicle = VEHICLES.find((v) => v.id === "police");
      traffic.put(i, (at.c + 0.5) * TILE, (at.r + 0.5) * TILE, n, to, lanes.nodes[to].next[0]);
    };
    // Preview only: ?drive=taxi puts him at the wheel of one, in the nearest lane.
    const mount = VEHICLES.find((v) => v.id === PREVIEW.get("drive"));
    if (mount) {
      const off = (n) => Math.hypot((n.c + 0.5) * TILE - me.x, (n.r + 0.5) * TILE - me.y), open = lanes.nodes.filter((n) => n.next.length === 1 && n.prev.length === 1 && !signals.junctions.some((J) => J.cells.some((q) => q.c === n.c && q.r === n.r)));
      const n = open.reduce((a, b) => (off(b) < off(a) ? b : a));
      driving.enter(mount, (n.c + 0.5) * TILE, (n.r + 0.5) * TILE, n.dir * Math.PI / 2, 1e9);
      me.x = driving.x - KINO_BOX / 2; me.y = driving.y - KINO_BOX / 2;
    }
    // Set, and taken back at once: the streets are filled before anything may see the city, and what their making asks
    // of it is asked of `city`, which is there only while a slice of that runs.
    const made = city; city = null;
    const asMade = (work) => { city = made; try { return work(); } finally { city = null; } };
    await go.step("streets");
    aim(made); around(seen, Z_WALK, 48); around(area, Math.max(liveZ(Z_RUN), Z_WALK), 128);
    refill = false; // a device that changes size from here on asks again
    const filling = made.presence.filling(area, seen);
    while (!asMade(() => filling.next()).done) await go.pause();
    asMade(() => made.yards.fill(clock.ms, area, seen)); await go.pause();
    asMade(() => made.citizens.fill(area)); await go.pause();
    await go.step("sheets");
    const [crowd, dye] = await folk; // the city is not alive without them
    gl.setPeople(crowd, dye, COLOURS, SHEET_COLS, SHEET_ROWS);
    await go.pause();
    go.end();
    city = made; jumped = true; readyAt = performance.now();
    picture(art("sprites/map.webp"), { premultiplyAlpha: "premultiply" }).then((image) => { mini.picture = cityMap.picture = image; }, (e) => report("map", e));
    faces.load().then(() => { uiDirty = true; }); // behind the walk: until then a silhouette
    // The normal maps come when they come, like the shine: until then all is flat.
    // Decoded off the main thread where it can be, painted a step at a time and uploaded a step a frame (topdown-gl.mjs),
    // or they freeze the game as they arrive.
    const late = (name) => picture(art(`sprites/${name}-normal.webp`), RAW);
    const breath = (ms = 50) => new Promise((done) => setTimeout(done, ms)); // some frames go by
    Promise.all(["ground", "roofs", "props"].map(late)).then(async ([ground, roofs, props]) => {
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 2048;
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); // uploaded band by band, read back from here
      await breath(1000); // past the city's own first frames
      const cells = [];
      paintNormals(ctx, 1024, 2048, 2048, roofs, cells);
      ctx.imageSmoothingEnabled = false;
      while (cells.length) {
        for (const t = performance.now(); cells.length && performance.now() - t < 25;) cells.shift()();
        await breath();
      }
      ctx.drawImage(props, 0, 0, 2048, 896, 0, 1024, 2048, 896); // where props.png is in the atlas; under it, the facades
      await breath();
      gl.setNormals?.({ ground, atlas: canvas });
    }).catch((e) => console.warn("no normal maps:", e)); // lit all the same, and flat
  }

  // Where the camera is over him when he stands.
  function aim({ me, mapW, mapH }) { clampCamera(cam, me.x + KINO_BOX / 2, me.y + KINO_BOX / 2, Z_WALK, FOV, kino.device.width / kino.device.height, mapW, mapH, TURNED); }
  // The city before its life: the mesh, Kino standing where he will be and the light of the hour, day until that is
  // known. Nothing moves in it, so it is drawn only now and then: for a new size or a context got back.
  function drawStill() {
    if (!still) { ctx.fillStyle = "#10131c"; ctx.fillRect(0, 0, view.viewW, view.viewH); return; }
    ctx.clearRect(0, 0, view.viewW, view.viewH);
    const now = performance.now();
    if (now - stillAt < STILL_MS) return;
    stillAt = now;
    aim(still);
    const { me, behind, night } = still, x = me.x + KINO_BOX / 2, y = me.y + KINO_BOX / 2, size = KINO_SIZE, hour = hourRead ? lightHour() : 12, { spare } = scaler;
    sunAt(hour, sun);
    gl.sun(sun, spare < 4, spare < 1); gl.wear(spare < 2); gl.windows(spare < 3 ? windowsLit(hour) : 0);
    gl.setCamera(cam.x, cam.y, Z_WALK, FOV, 0, TURNED);
    gl.see(x, y, y, x, x, 0);
    gl.shadow(x, y + size * 0.44, size * 0.62, size * 0.26, Math.max(CONTACT, spare < 1 ? 1 - 2 * sun.strength : 1));
    kinoCell(state.dir, state.frame, false, heroCell);
    const large = size * HERO_SCALE;
    gl.foot?.(x, y + size * HERO_GROUND);
    gl.hero(x, y + size * HERO_GROUND - large * (HERO_FEET / 128 - 0.5), 12, large, large, heroCell.col, heroCell.row, 1, behind(x, y, cam.x, cam.y, Z_WALK), false, 0, heroCell.mirror);
    gl.foot?.();
    night.draw(gl, hour, cam.x, cam.y, cam.w, cam.h, [], [], null, 0); // the lamps of the street and the windows, no car nor traffic light yet
    gl.draw();
    if (!performance.getEntriesByName?.("city:still").length) performance.mark?.("city:still");
  }
  // How far the city is, along the bottom; why it is not coming, there too. It fades once the city is ready.
  function drawBar() {
    const alpha = readyAt ? 1 - (performance.now() - readyAt) / BAR_MS : 1;
    if (alpha <= 0 && !problem) return;
    const w = view.viewW, wide = Math.min(240, w * 0.6), x = (w - wide) / 2, y = view.viewH - 22;
    const text = problem ? t({ es: "No se pudo dibujar la ciudad en este aparato.", en: "The city could not be drawn on this device." }) : t({ es: "Armando la ciudad…", en: "Building the city…" });
    ctx.save();
    ctx.globalAlpha = problem ? 1 : alpha; ctx.font = "11px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const panel = Math.max(wide, ctx.measureText(text).width) + 16;
    ctx.fillStyle = "rgba(16,19,28,0.82)"; ctx.fillRect((w - panel) / 2, y - 20, panel, 30);
    ctx.fillStyle = "#fff"; ctx.fillText(text, w / 2, y - 10);
    if (!problem) {
      ctx.fillStyle = "#3a4156"; ctx.fillRect(x, y, wide, 3);
      ctx.fillStyle = "#ffd34d"; ctx.fillRect(x, y, wide * go.progress, 3);
    }
    ctx.restore();
  }

  return {
    enter() { uiDirty = true; lastKey = null; stillAt = -Infinity; scaler.hold(); if (!problem) sfx.ambience(true); start(); films.load(); talking.load(); }, // these two behind the walk, not from the title: the films ask other plugins
    update(dt) {
      if (!city || live && !shown) return; // one update before the first picture: the loop catching up would stack them in one frame
      if (!live) { live = true; uiDirty = true; lastKey = null; scaler.hold(); performance.mark?.("city:alive"); }
      if (cityMap?.on) { cityMap.update(dt, pc?.push() ?? null); saveAll(); return; } // the world stands still
      city.clock += dt;
      clock.advance(talking.on || city.movies.watching || halted() ? 0 : dt); // a minute of talk would be an hour
      card.update(dt);
      if (quietened()) voices.hushAll();
      city.people.update();
      saveAll();
      scares.length = 0;
      if (halted()) { shake.update(dt); if (city.policeHud.update(dt) === "there") release(); return; }
      const { fight } = city;
      const { me, grid, traffic, dip, ride, movies, shopping, driving, taking } = city, alive = health.phase === "alive";
      city.busway.update(driving.on ? driving : null, city.standing.list, traffic.cars);
      if (alive && !dip.sinking && !ride.away && !city.indoors && !driving.on) { onFoot.x = me.x + KINO_BOX / 2; onFoot.y = me.y + KINO_BOX / 2; city.onBusway.push(onFoot); } // the buses brake for him too
      city.transit.update(dt, city.clock, clock.hour, city.onBusway); // before him: he may be on one of them
      const wound = clock.ms; // a film winds it on
      const went = ride.update(dt, canAct() && !driving.on && !talking.on && !city.cops.rival(kinoState.x, kinoState.y)), handsFree = canAct() && !driving.on && !talking.on && !ride.busy && !taking.busy && !fought() && !fight.busy, film = movies.update(dt, handsFree && !shopping.busy), did = shopping.update(dt, handsFree && !movies.busy), inside = city.indoors = indoors(movies, shopping, city.police), away = ride.away || inside || driving.on; // before he gets in or out in this frame
      if (went) { knockLeft = 0; state.dir = ride.dir; }
      if (film) { knockLeft = 0; state.dir = movies.dir; fadeIn = FADE_IN_MS + dt; }
      if (film === "moved") { city.police.slip(clock.ms - wound); city.patrol.clear(); } // lost for good while the film ran; nobody waits at the door
      if (went === "moved" || film === "moved" || did === "moved") { fadeIn = FADE_IN_MS + dt; refill = true; city.presence.clear(clock.ms, me.x, me.y, START_STATES); } // as after a respawn; dt: it is taken off below, and this frame is all black
      const took = taking.update(dt, canAct() && !away && !talking.on && !ride.busy && !movies.busy && !shopping.busy && !fought() && !fight.busy && knockLeft <= 0, pc?.push()?.strength ?? stick.strength);
      if (took === "out") state.dir = dirIndex(me.x + KINO_BOX / 2 - driving.x, me.y + KINO_BOX / 2 - driving.y);
      if (took === "honk") playAt("horn-car", me.x, me.y);
      else if (took && took !== "locked" && took !== "fight") playAt(FIGHT_SOUND.door, me.x, me.y);
      if (took === "in") city.offence(taking.patrolCar ? "patrol_car" : "vehicle", { id: -1, x: driving.x, y: driving.y });
      if (driving.siren) {
        if (driving.on && alive && !dip.sinking) sfx.siren.set(OWN_SIREN, WAIL);
        else { driving.siren = false; sfx.siren.stop(OWN_SIREN); }
      }
      if (held) { stick.dx = held[0]; stick.dy = held[1]; stick.strength = 1; }
      const pad = pc?.push() ?? stick; // the keys held are a stick pushed all the way
      const strength = dip.steer(pad.strength); // asked every update, so that letting go is always seen
      if (dip.sinking) { // going under: no control, still sliding in
        state = walker.update(0, 0, 0, dt);
        moveBox(me, knockVx * dt / 1000, knockVy * dt / 1000, city.footGrid);
      } else if (driving.on) { // he goes along in the middle of it
        state = walker.update(0, 0, 0, dt);
        wasAt.speed = driving.speed; wasAt.sliding = driving.sliding;
        driving.update(dt, pad.dx, pad.dy, strength);
        me.x = driving.x - KINO_BOX / 2; me.y = driving.y - KINO_BOX / 2;
        state.dir = dirIndex(driving.hx, driving.hy);
        if (driving.hit) crash(null, driving.hit, driving.x + driving.hx * driving.vehicle.length / 2, driving.y + driving.hy * driving.vehicle.length / 2);
        for (let i = 0; i < driving.crashes.count; i++) { const c = driving.crashes[i]; crash(c.car, c.blow, c.x, c.y, c); }
      } else if (alive && knockLeft > 0) {
        const k = knockLeft / KNOCK_MS;
        state = walker.update(0, 0, 0, dt);
        moveBox(me, knockVx * k * dt / 1000, knockVy * k * dt / 1000, city.footGrid);
        knockLeft -= dt;
      } else if (alive) {
        const door = taking.busy, push = door ? (taking.dx || taking.dy ? 1 : 0) : fight.busy || ride.busy || movies.busy || shopping.busy || talking.on ? 0 : strength; // he runs to the door; no walking in the middle of a blow
        state = walker.update(push ? (door ? taking : pad).dx : 0, push ? (door ? taking : pad).dy : 0, push, dt, city.police.state === "chase" || fight.pursued);
        moveBox(me, state.vx * dt / 1000, state.vy * dt / 1000, city.footGrid);
      }
      camZ = easeTo(camZ, driving.on ? Z_DRIVE : state.running || ride.aboard ? Z_RUN : Z_WALK, dt, 300);
      ahead.x = easeTo(ahead.x, driving.hx * driving.speed * LEAD_S, dt, 500); ahead.y = easeTo(ahead.y, driving.hy * driving.speed * LEAD_S, dt, 500);
      // The camera stops at the map edge (no void beyond it); Kino keeps walking up to the edge.
      lift = easeTo(lift, talking.lift * (cam.vh ?? cam.h) + talking.middle, dt, 200);
      clampCamera(cam, me.x + KINO_BOX / 2 + ride.lead.x + ahead.x, me.y + KINO_BOX / 2 + ride.lead.y + ahead.y + lift, camZ, FOV, kino.device.width / kino.device.height, city.mapW, city.mapH, TURNED);
      const halfDiag = Math.hypot(cam.vw, cam.vh) / 2 * liveZ(camZ) / camZ;
      city.inWay.update(dt, driving.on ? boxOf(driving) : alive && !dip.sinking && !away ? me : null); // cars brake for Kino in their way, or for his car; switched off, under water or on a bus, he is not there
      city.crossing.watch(city.citizens, alive && !dip.sinking && !away ? kinoState : null, dt); // where there are no lights the cars give way
      traffic.update(dt, cam.x, cam.y, keepRadius(halfDiag), placeRadius(halfDiag), city.clock);
      city.emergency.update(dt, city.clock, seen);
      city.busetas.update(dt, city.presence.waiting(waiting), seen);
      city.shove.update(dt, kinoState, seen); // what he has run into slides, and finds its lane
      for (let i = 0; i < city.vehicles.length; i++) { const c = city.vehicles[i]; if (c.placed && !c.empty && inView(c, cam, CAR_MARGIN)) dust.wheels(c, dt); }
      if (driving.on) dust.wheels(driving, dt, true);
      dust.update(dt);
      if (canAct() && !away) buzz.near(dt, me.x + KINO_BOX / 2, me.y + KINO_BOX / 2, city.vehicles); // before the hits: who reaches him is not one that passes
      if (alive && !dip.sinking && !away) {
        for (let i = 0; i < city.vehicles.length; i++) {
          const car = city.vehicles[i];
          if (!car.placed || !carOverlaps(car, me)) continue;
          const dmg = hitDamage(car.speed, car.vehicle.kind);
          if (dmg > 0 && health.hit(dmg)) {
            const kb = knockback(car, me);
            knockVx = kb.vx; knockVy = kb.vy; knockLeft = KNOCK_MS; flashLeft = FLASH_MS;
            shake.shake(6, 200);
            sfx.play("hurt");
            buzz.feel("crash", dmg / 45);
            if (health.phase === "off") sfx.play("faint");
            if (health.phase === "off") buzz.feel("down");
          } else if (dmg === 0 && !car.halted) sounds.touch(i); // a slow car pushing Kino: a horn
          const g = city.footGrid;
          if (!pushOut(car, me, g) && !nearestFree(g, me, city.clearOffLane)) nearestFree(g, me, city.clearOfCars);
        }
        if (!taking.busy) { // behind a car that stands he keeps his feet off it; to its door he walks as close as it takes
          const back = feetIn();
          if (back > 0) moveBox(me, 0, -Math.min(back, STEP_BACK * dt), city.footGrid);
        }
        for (let i = 0; i < city.citizens.count; i++) { // he goes round who lies on the ground
          const p = city.citizens.at(i), { x, y } = me;
          if (p.pose !== POSE.DOWN || p.sink > 0) continue;
          offBody(p, me, city.footGrid, ROUND * dt / 1000);
          if (dip.wet(me.x + KINO_BOX / 2, me.y + KINO_BOX / 2)) { me.x = x; me.y = y; }
        }
      }
      // The lake. Not asked while he is switched off: he stays under until the respawn.
      if (dip.sinking || (health.phase === "alive" && (driving.on ? !onShore(driving) : !away))) {
        const ev = dip.update(dt, me.x + KINO_BOX / 2, me.y + KINO_BOX / 2);
        if (ev === "splash") {
          if (driving.on) sinkCar();
          buzz.feel("down");
          // He slides on the way he was going (this update's move), clear of the planks.
          const mx = me.x + KINO_BOX / 2 - kinoState.x, my = me.y + KINO_BOX / 2 - kinoState.y, k = 12 / (Math.hypot(mx, my) || 1);
          knockVx = mx * k; knockVy = my * k; knockLeft = 0;
          fight.reset();
          scares.push(kinoState); // updated below, before the pigeons hear it: where he went in
          sfx.play("splash"); sfx.play("hurt");
          if (health.hit(dip.damage, true) && health.phase === "off") sfx.play("faint");
        } else if (ev === "back" && health.phase === "alive") {
          me.x = dip.spot.x - KINO_BOX / 2; me.y = dip.spot.y - KINO_BOX / 2;
          fadeIn = FADE_IN_MS;
        }
      }
      if (sunk) { // it rolls on a little
        sunk.x += sunk.hx * sunk.speed * dt / 1000; sunk.y += sunk.hy * sunk.speed * dt / 1000; sunk.speed *= Math.exp(-dt / 150);
        if (fades(sunk, dt)) sunk = null;
      }
      flashLeft -= dt; hitLeft -= dt; shake.update(dt);
      const offBefore = offT;
      offT = health.phase === "off" ? offT + dt : 0;
      if (!offBefore && offT) { fight.reset(); city.taxi.end(); } // switched off just now, by a car, a blow or the lake
      if (offBefore < OFF_MS / 2 && offT >= OFF_MS / 2) sfx.play("fall"); // as the black closes in
      fadeIn = Math.max(0, fadeIn - dt);
      const hpBefore = health.value;
      if (health.update(dt) === "respawn") {
        sfx.play("wake");
        voices.hushAll();
        city.police.slip(Infinity); // the faint was the price: he wakes with no stars
        // He wakes before the door of the nearest hospital or health post, looking at the street.
        const far = (w) => Math.hypot(w.x - me.x, w.y - me.y), ward = city.wards.length ? city.wards.reduce((a, b) => (far(b) < far(a) ? b : a)) : null, from = ward ?? { x: me.x + KINO_BOX / 2, y: me.y + KINO_BOX / 2 };
        const at = respawnCell(city.cols, city.rows, { c: Math.floor(from.x / TILE), r: Math.floor(from.y / TILE) }, city.isSidewalk, city.isLane, city.spawn);
        if (city.driving.on) city.driving.leave();
        if (ward) state.dir = dirIndex(ward.x - ward.door.x, ward.y - ward.door.y);
        me.x = at.c * TILE + TILE / 2 - KINO_BOX / 2; me.y = at.r * TILE + TILE / 2 - KINO_BOX / 2;
        knockLeft = 0; fadeIn = FADE_IN_MS;
        // He may be far away: move the camera now and fill the streets there, under the fade from black.
        clampCamera(cam, me.x + KINO_BOX / 2, me.y + KINO_BOX / 2, camZ, FOV, kino.device.width / kino.device.height, city.mapW, city.mapH, TURNED);
        refill = true;
        city.pets.reset(); // a new place: its animals are there at once
        fight.reset();
        dropSparks();
      } else if (alive && hpBefore < health.max && health.value >= health.max) sfx.play("blip");
      sounds.update(dt, sfx.muted || movies.watching, health.phase === "alive", me.x + KINO_BOX / 2, me.y + KINO_BOX / 2, traffic.cars, state, city.footing.at(me.x + KINO_BOX / 2, me.y + KINO_BOX / 2), away ? 0 : city.footing.park(me.x + KINO_BOX / 2, me.y + KINO_BOX / 2));
      for (let k = 0; k < sounds.count; k++) sfx.play(sounds.events[k].name, sounds.events[k]);
      sfx.ambienceLevel(movies.watching ? 0 : sounds.level, movies.watching ? 0 : sounds.park, clock.minuteOfDay);
      // People: Kino stands still for them while knocked back or switched off.
      const moving = alive && knockLeft <= 0 && !dip.sinking, pace = driving.on ? driving.speed : 0;
      kinoState.x = me.x + KINO_BOX / 2; kinoState.y = me.y + KINO_BOX / 2;
      kinoState.vx = pace ? driving.hx * pace : moving ? state.vx : 0; kinoState.vy = pace ? driving.hy * pace : moving ? state.vy : 0; kinoState.running = moving && state.running || Math.abs(pace) > 60; // the birds and the animals mind the car
      kinoState.dir = state.dir;
      around(seen, camZ, 48);
      around(area, Math.max(liveZ(Z_RUN), camZ), 128); // higher up, at the wheel, it goes along: nobody may appear in view
      kinoState.alive = health.phase === "alive" && !dip.sinking && !ride.away && !inside && !driving.on; kinoState.wheel = driving.on;
      city.citizens.update(dt, away ? NOBODY : kinoState, area, seen);
      try { city.yards.update(dt, clock.ms, area, seen, offT > OFF_MS * 0.9); } catch (e) { report("people", e); }
      try { city.presence.update(dt, clock.ms, area, seen, offT > OFF_MS * 0.9); } catch (e) { report("people", e); } // the rest of the city goes on
      needed = city.cast.update(dt, area, refill || !storySeen); // both times the screen is black; read late, once in view
      storySeen = story.read;
      if (alive) story.reach(kinoState.x, kinoState.y);
      going.x = kinoState.x; going.y = kinoState.y; going.driving = driving.on;
      going.angle = driving.on ? driving.angle : Math.atan2(DX[state.dir], -DY[state.dir]);
      going.away = ride.away || inside || !canAct();
      arrived -= dt;
      if (guide.update(dt, going, missionNow()) === "there") { arrived = 2000; sfx.play("blip"); }
      if (storyOn()) storyHud.update(dt);
      city.drivers.update();
      city.carhits.update(dt, kinoState, seen, fight);
      const met = driving.on && city.citizens.beware(driving, dt);
      hornMs -= dt; brakeMs -= dt;
      sfx.engine(driving.on ? engineOf(driving.vehicle.kind, driving.speed, topOf(driving.vehicle.kind), motor) : null);
      if (met && hornMs <= 0) { hornMs = 3000; playAt(HORN[driving.vehicle.kind], driving.x, driving.y, 0.7); }
      if (driving.on && driving.braking && brakeMs <= 0) { brakeMs = 1500; playAt("brake", driving.x, driving.y, 0.25, 1.25); }
      fight.update(dt, kinoState, city.vehicles, driving);
      // His step to their side of whom he hits, before the events: a knock-back that starts now moves him from the next update.
      const { vx, vy } = fight.step;
      if ((vx || vy) && knockLeft <= 0 && !dip.sinking && health.phase === "alive") {
        const { x, y } = me, was = city.citizens.inStreet(kinoState), under = feetIn();
        moveBox(me, vx * dt / 1000, vy * dt / 1000, city.footGrid);
        kinoState.x = me.x + KINO_BOX / 2; kinoState.y = me.y + KINO_BOX / 2;
        // Never into the lake, nor off the sidewalk into the street, nor with his feet under a car that stands: put back, the step ends by itself.
        if (dip.wet(kinoState.x, kinoState.y) || !was && city.citizens.inStreet(kinoState) || feetIn() > under) {
          me.x = x; me.y = y;
          kinoState.x = x + KINO_BOX / 2; kinoState.y = y + KINO_BOX / 2;
        }
      }
      for (let i = 0; i < sparks.length; i++) sparks[i].ms -= dt; // before this update's are lit
      if (city.purse.update(canPunch() && !driving.on)) sfx.play("cash");
      if (fight.dir >= 0) state.dir = fight.dir; // the walker keeps it while he stands: he stays facing where he hit
      for (let i = 0; i < fight.count; i++) { // not the brawls'
        const e = fight.events[i];
        onFight(e);
        const s = fightTalk.hear(e);
        if (s) speak(s.text, s.id, AS_FIGHT, e.says === "help" || e.says === "give_up" ? "scared" : "angry");
      }
      fightTalk.update(dt, city.citizens, voices.hush);
      const { brawls, carhits } = city;
      for (let i = 0; i < carhits.count; i++) onFight(carhits.events[i]);
      brawls.update(dt, kinoState, seen); // after the fight, which may have taken one of them
      for (let i = 0; i < brawls.count; i++) onFight(brawls.events[i]);
      policing(dt);
      busTalk(dt);
      working(dt); // after the driving and the police, who have their say in the ride
      city.ambulance.update(dt, city.rescue);
      city.standing.update(dt);
      if ((sinceTidy += dt) >= 500) { city.standing.tidy((t) => inView(t, cam, 2 * CAR_MARGIN), Math.floor(clock.ms / DAY), sinceTidy); sinceTidy = 0; }
      talking.update(dt, pc?.push() ?? stick);
      if (talking.on) state.dir = talking.dir;
      const quiet = canAct() && !ride.busy && !movies.busy && !city.shopping.busy && !talking.on && !fight.bar && card.id === -1;
      city.address.update(dt, kinoState.x, kinoState.y, quiet && !driving.on && !ride.away && !inside && !fight.foe && !city.policeHud.on);
      city.pill.update(dt, kinoState.x, kinoState.y, quiet && !city.address.on && !city.taxi.ride); // it would say the same; the ride's panel is where it goes
      const filled = refill || jumped; jumped = false;
      if (refill) { refill = false; city.presence.fill(area, seen); city.yards.fill(clock.ms, area, seen); city.citizens.fill(area); } // after update, which first drops everybody left outside
      city.stalls.update(dt, { citizens: city.citizens, sells: serves, minute: clock.minuteOfDay, me: driving.on ? boxOf(driving) : me, view: seen, jump: filled });
      if (wanted) { city.police.alarm(wanted, kinoState); wanted = 0; } // preview only: ?police=2
      if (city.beside) { city.beside(); city.beside = null; }
      if (fined) { if (KINDS.includes(fined)) { city.police.pullOver(fined); city.policeHud.notice(fined); } fined = null; }
      const { pigeons, pets } = city;
      pets.update(dt, { kino: ride.away || inside ? NOBODY : kinoState, citizens: city.citizens, view: seen, area, pigeons, car: driving.on ? driving : null });
      for (let i = 0; i < pets.scares.length; i++) scares.push(pets.scares[i]);
      if (pets.bark) playAt("bark", pets.bark.x, pets.bark.y, 0.7);
      pigeons.update(dt, kinoState, scares, area);
      if (wings(dt, pigeons.took) && health.phase === "alive") {
        let sx = 0, sy = 0, n = 0;
        for (let i = 0; i < pigeons.count; i++) if (pigeons.list[i].flying) { sx += pigeons.list[i].x; sy += pigeons.list[i].y; n++; }
        if (n) playAt("flap", sx / n, sy / n, 0.8);
      }
      const { football } = city;
      football.update(dt, kinoState, city.citizens, area, seen, busy);
      for (let i = 0; i < 2; i++) { // the two nearest the goal are heard, each as their bubble comes up
        const s = football.shouts[i];
        if (s.on && s.t >= 0 && s.t < dt) speak(s.text, s.id, AS_CALL, "happy");
      }
      // After the fights and the talk, whose words go first.
      city.doors.update(dt, city.citizens, shopping.inside);
      city.hawkers.update(dt, kinoState, cam, shopping.at, canAct() && !talking.on && !driving.on && !ride.busy && !movies.busy && !movies.watching && !taking.busy && !fight.foe && !fight.busy && !fight.bar && city.police.state !== "chase", shopping.busy, talking.id);
      city.company.update(dt, kinoState, canAct() && !talking.on && !movies.busy && !movies.watching && !shopping.busy, !fight.foe && !fight.busy && !fightTalk.showing && !football.showing && !city.hawkers.showing);
      if (football.kick) playAt("thud", football.kickX, football.kickY, football.kick, 1.3);
    },
    draw() {
      const now = performance.now(), elapsed = lastDraw ? now - lastDraw : 0;
      // The map is all there is, painted when something of it changed; the city's picture stays as it was, and its time is not counted.
      if (cityMap?.on && !problem) { lastDraw = 0; mini.show(false); cityMap.draw(ctx, view.viewW, view.viewH, dpr() / view.scale); return; }
      if (lastDraw && live) frameTiming(elapsed); // a city still being made is not render load
      lastDraw = now;
      voices.update(elapsed); // once a frame, not once a step: a syllable a frame at most; also while a talk or a catch holds the world
      if (!live) { drawStill(); drawBar(); return; } // until the first update of the living city
      drawMini(now);
      const telling = pc?.telling(elapsed) ?? false;
      shown = true;
      if (problem) { overlayMessage(t({ es: "No se pudo dibujar la ciudad en este aparato.", en: "The city could not be drawn on this device." })); return; }
      const x = city.me.x + KINO_BOX / 2, y = city.me.y + KINO_BOX / 2, cars = city.traffic.cars;
      meter.drawStart();
      // What a slow device goes without once it draws no more than the page's pixels, in this order (res-scale.mjs): the shadows of what moves, the wear of the ground, the lit windows, the shadows of the city.
      const hour = lightHour(), { spare } = scaler;
      sunAt(hour, sun);
      gl.sun(sun, spare < 4, spare < 1);
      gl.time?.(city.clock); // moves the water
      gl.wear(spare < 2);
      gl.windows(spare < 3 ? windowsLit(hour) : 0);
      const contact = Math.max(CONTACT, spare < 1 ? 1 - 2 * sun.strength : 1); // under their feet: faint while the sun lays a shadow of theirs
      gl.setCamera(cam.x + shake.offsetX, cam.y + shake.offsetY, camZ, FOV, lift, TURNED); // the eye stays over Kino, the picture moved for the two who talk
      // The window through the fronts south of him, while the camera follows him.
      const seeX = city.driving.on ? city.driving.x : x, seeY = city.driving.on ? city.driving.y : y + KINO_SIZE * 0.44;
      const over = city.covered(seeX, city.driving.on ? seeY : y); // where he stands: his shoes are drawn under it, over the lot of a building he touches
      gl.see(seeX, Math.min(seeY, over.bottom - 1), over.bottom, over.west, over.east, !over.on || city.ride.aboard || city.ride.away || city.movies.away ? 0 : camZ / Z_WALK);
      // Sprite batch holds 192: cars + pigeons come first in the budget, lights only get what is left (a bar may drop).
      const { lights, signals, clock } = city, camX = cam.x + shake.offsetX, camY = cam.y + shake.offsetY;
      const vis = lights.filter((L) => lightVisible(L, camX, camY, cam.w, cam.h));
      const { pigeons, standing } = city, bird = 16; // the standing bird fills 22 of its 32 px: 11 u
      // Only the birds on screen are queued, so those elsewhere take nothing from the lights.
      let birds = 0, stand = 0;
      const { buses } = city.transit;
      for (let i = 0; i < buses.length; i++) if (buses[i].placed && inView(buses[i], cam, BUS_MARGIN)) stand += 3;
      for (let i = 0; i < standing.list.length; i++) if (inView(standing.list[i], cam, CAR_MARGIN)) stand++;
      for (let i = 0; i < pigeons.count; i++) if (inView(pigeons.list[i], cam, BIRD_MARGIN)) birds++;
      const balls = city.football.list;
      for (let i = 0; i < balls.length; i++) if (inView(balls[i], cam, BIRD_MARGIN)) birds++; // counted with them
      const doorways = city.doors.plan(cam, hour);
      const free = 191 - birds - cars.reduce((n, c) => n + (c.placed ? 1 : 0), 0) - stand - doorways - 1 - 2 * city.purse.count; // 1: the car he drives
      let room = free; // what is left for the bars and what comes after them
      // Birds on the ground are ground marks (under people); flying ones go after the cars.
      for (let i = 0; i < pigeons.count; i++) { const b = pigeons.list[i]; if (!b.flying && inView(b, cam, BIRD_MARGIN)) drawBird(b, bird); }
      for (let i = 0; i < balls.length; i++) { // on the ground, as they
        const b = balls[i], s = 8 * b.size;
        if (inView(b, cam, BIRD_MARGIN)) gl.quad(b.x, b.y, 2, s, s, BALL.u0, BALL.v0, BALL.u1, BALL.v1, b.angle);
      }
      city.doors.under(gl);
      const glow = hour >= 18 || hour < 6 ? 1.5 : 1; // what is brighter than the hour leaves it
      city.purse.ground(gl, glow);
      const wide = city.driving.on ? 22 : 13;
      // Blended among the shadows, so over the bars of the lights; those queued after lie over them. Not of the sprites' room.
      for (let i = 0, n = halted() ? 0 : wayMarks(guide, city.driving.on, arrows); i < n; i++) {
        const m = arrows[i];
        if (inView(m, cam, BIRD_MARGIN)) gl.mark(m.x, m.y, wide, wide, ARROW.x / 1024, ARROW.y / 1024, (ARROW.x + ARROW.w) / 1024, (ARROW.y + ARROW.h) / 1024, m.angle, ARROW_ALPHA);
      }
      const LAMP_BAR = 1.7; // the bars are lamps: brighter than what the hour's light leaves them
      // An arrow and its mirror image, side by side; left: where along the mark's own x the driver's left is.
      const turns = (m, z, w, h, u, left) => {
        const x = Math.cos(m.angle) * left, y = Math.sin(m.angle) * left;
        gl.quad(m.x + x, m.y + y, z, w, h, u.u0, u.v0, u.u1, u.v1, m.angle, LAMP_BAR);
        gl.quad(m.x - x, m.y - y, z, w, h, u.u1, u.v0, u.u0, u.v1, m.angle, LAMP_BAR);
      };
      // bars under the cars, only for junctions on screen
      for (let j = 0; j < vis.length; j++) {
        const L = vis[j];
        for (let k = 0; k < L.bars.length && room > 0; k++, room--) {
          const b = L.bars[k], g = b.J ? signals.greenAt(b.J, b.dir, clock) : signals.stateOf(b.node, clock), l = !b.J && (g === 2 || L.both) ? signals.leftStateOf(b.node, clock) : 2;
          const u = l < 2 ? LIGHTS.arrowBar[l] : LIGHTS.bar[2 - g]; // a left arrow on its own phase shows an arrow mark
          if (l < 2 && L.both && room > 2) { turns(b, 1.5, 9, 8, u, -9.5); room -= 2; const s = LIGHTS.bar[2 - g]; gl.quad(b.x, b.y, 1.5, 10, 8, s.u0, s.v0, s.u1, s.v1, b.angle, LAMP_BAR); }
          else gl.quad(b.x, b.y, 1.5, 28, l < 2 ? 8 : 4, u.u0, u.v0, u.u1, u.v1, b.angle, LAMP_BAR);
        }
      }
      // Order matters: sprites queued before the first shadow() or person() are ground marks and draw under people.
      // People and every shadow have their own batches; a shadow stays on the ground when its owner jumps.
      const size = KINO_SIZE, feet = size * 0.44, shadowW = size * 0.62, shadowH = size * 0.26;
      const afloat = 1 - city.dip.sink; // Kino shrinks away as he sinks
      // No blinking while he goes under, nor while he fights (his guard must be seen: drawKino flickers his shade instead).
      const hidden = city.ride.aboard || city.driving.on || city.indoors || health.blink && !city.dip.sinking && !city.fight.foe;
      if (!hidden && afloat === 1 && contact > 0.02) gl.shadow(x, y + feet, shadowW, shadowH, contact);
      // Who stands is kept upright on the turned picture, over their feet (gl.foot); who lies goes with the ground.
      const order = city.citizens.order(kinoState), { pets } = city;
      late.length = 0;
      farToNear(queue, order, pets.list, pets.count);
      for (let i = 0; i < queue.length; i++) { // far to near: the later one covers
        const p = queue[i];
        const through = p === kinoState || p.kind ? null : city.doors.cross(p); // going through a door: seen there, whatever walled says
        if (p === kinoState || !through && city.walled(p)) continue; // Kino is in the sprite batch; indoors, a front would not hide them
        if (p.kind) { drawPet(p, size, feet); continue; } // a dog or a cat: in the same batch, flat, so it casts no shadow of the sun's
        const flown = p.pose === POSE.HURT ? Math.max(0, p.jab) : 0; // a kick's push: their shadow goes with them
        if (through) { drawThrough(p, through, size, shadowW, shadowH, contact); continue; }
        if (p.sink === 0 && contact > 0.02) gl.shadow(p.x + DX[p.dir] * flown, p.y + DY[p.dir] * flown + feet, shadowW, shadowH, contact);
        // A fighter, or who lies there, nearer the camera than Kino covers him: after him, and so is whoever near him is nearer still than that fighter.
        const under = late.length ? late[late.length - 1] : kinoState; // over whoever was put off last too, though Kino is out of their reach
        if (!hidden && afloat === 1 && (late.length > 0 || p.pose !== POSE.NONE || p === city.fight.foe) && p.y > kinoState.y && Math.abs(p.x - under.x) < size && p.y - under.y < size) late.push(p);
        else drawPerson(p, size);
      }
      city.doors.over(gl);
      for (let i = 0; i < pigeons.count; i++) {
        const b = pigeons.list[i], k = 1 - b.z / 180; // the shadow shrinks as the bird climbs
        if (inView(b, cam, BIRD_MARGIN)) gl.shadow(b.x, b.y + bird * 0.3, bird * 0.5 * k, bird * 0.22 * k);
      }
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (inView(b, cam, BIRD_MARGIN)) gl.shadow(b.x + 1, b.y + 3, 8 * b.size, 4.5 * b.size);
      }
      const { carhits } = city, { star, glass } = carhits;
      for (let i = 0; i < cars.length; i++) if (cars[i].placed) drawCar(cars[i]);
      if (city.driving.on) drawCar(city.driving, city.driving.vehicle.kino); else if (sunk) drawCar(sunk);
      for (let i = 0; i < buses.length; i++) if (buses[i].placed && inView(buses[i], cam, BUS_MARGIN)) drawBus(buses[i]);
      for (let i = 0; i < standing.list.length; i++) if (inView(standing.list[i], cam, CAR_MARGIN)) drawCar(standing.list[i]);
      // Their lamps, and the dust of those that pull away, with what is left of the batch; a slow device goes without the dust.
      if (hour >= 17 || hour < 7) for (let i = 0; i < city.lit.length && room > 2; i++) {
        const c = city.lit[i];
        if (c.placed && !c.inside && !c.empty && inView(c, cam, BUS_MARGIN) && headsOn(hour, i)) room -= drawHeads(c);
      }
      if (spare < 2) for (let i = 0; i < dust.list.length; i++) { const p = dust.list[i]; if (p.on) gl.puff(p.x, p.y, 30 * p.k, 26 * p.k, 0.85 * (1 - p.t) ** 1.3); }
      // What Kino has done to them, with what is left of the batch.
      for (let i = 0; i < cars.length && room > 0; i++) if (cars[i].placed) room -= drawHurt(cars[i], room);
      for (let i = 0; i < standing.list.length && room > 0; i++) if (inView(standing.list[i], cam, CAR_MARGIN)) room -= drawHurt(standing.list[i], room);
      if (city.driving.on && room > 0) room -= drawHurt(city.driving, room);
      if (glass && room > 0) { drawEffect(EFFECTS.glass, glass.x, glass.y, 5); room--; }
      if (star && room > 0) { drawEffect(EFFECTS.star, star.x, star.y, 14); room--; }
      for (let i = 0; i < pigeons.count; i++) { const b = pigeons.list[i]; if (b.flying && inView(b, cam, BIRD_MARGIN)) drawBird(b, bird); }
      // Signs over the heads, with what is left of the batch: the first to be left out.
      for (let i = 0; i < order.length && room > 0; i++) {
        const p = order[i], sign = p !== kinoState && p !== city.fight.foe && p.id !== talking.id && p.id !== city.taxi.client?.id && !fightTalk.has(p.id) && !city.hawkers.has(p.id) && !city.company.has(p.id) && (p.pose === POSE.NONE || p.pose === POSE.DOWN) && p.sink === 0 && !(p.out > 0) && moodSigns[city.people.mood(p.id)];
        if (!sign || city.walled(p) || !inView(p, cam, BIRD_MARGIN)) continue;
        gl.foot?.(p.x, p.y + feet);
        gl.quad(p.x, p.y - size * 0.55 + Math.sin(city.clock / 300 + p.id), p.z + 4, SIGN_W, SIGN_W * 38 / 32, sign.u0, sign.v0, sign.u1, sign.v1);
        gl.foot?.();
        room--;
      }
      const speaker = talking.sign, bubble = moodSigns.talking;
      if (speaker) { gl.foot?.(speaker.x, speaker.y + feet); gl.quad(speaker.x, speaker.y - size * 0.55, 16, SIGN_W, SIGN_W * 38 / 32, bubble.u0, bubble.v0, bubble.u1, bubble.v1); gl.foot?.(); }
      if (!hidden && afloat > 0) drawKino(x, y, size * afloat);
      for (let i = 0; i < late.length; i++) drawPerson(late[i], size);
      for (let i = 0; i < sparks.length && room > 0; i++) {
        const s = sparks[i];
        if (s.ms <= 0 || !inView(s, cam, BIRD_MARGIN)) continue;
        drawEffect(EFFECTS.star, s.x, s.y, 20, s.size * (0.2 + 0.25 * s.ms / SPARK_MS)); // largest at the contact; over a crown, which is at 16
        room--;
      }
      // What he stands behind is drawn again over him, the crowns of trees see-through. Also while he blinks.
      const fountain = [0, 2, 1, 2][(city.clock / 180 | 0) % 4]; // low, full, tall, full
      if (afloat === 1 && !city.ride.aboard && !city.ride.away && !city.indoors && !city.driving.on) city.canopy.draw(gl, x, y, size, fountain);
      city.night.draw(gl, hour, camX, camY, cam.w, cam.h, city.lit, vis, signals, clock, city.doors.spills);
      city.stalls.draw(gl);
      gl.phase(fountain);
      gl.draw();
      meter.drawEnd();
      // #ui is only repainted while something shows on it or the meter changes, plus once to clear it when that stops.
      const key = meterKey(health.value, health.max, health.blink, city.clock), stars = starsKey(city.police.heat, city.police.state, city.clock);
      const foe = city.fight.bar;
      const off = health.phase === "off" || fadeIn > 0 || city.ride.dark > 0 || city.movies.dark > 0 || city.shopping.dark > 0, show = telling || performance.now() - readyAt < BAR_MS || stick.active || hud || off || !!foe || city.purse.moving || city.policeHud.moving || city.football.showing || fightTalk.showing || city.hawkers.showing || city.company.showing || byBus.ms < BUS_SHOWN_MS;
      const fistNow = canPunch() ? (fist.held ? 2 : 1) + 2 * ["fist", "getout"].indexOf(buttonNow()) : 0;
      placeCard();
      const carUp = carShown() || atDoor(); // it follows its vehicle: repainted while up, and once more when gone
      if (carUp) placeCarButton();
      const sirenNow = sirenShown() ? (city.driving.siren ? 3 : 1) + (sirenButton.held ? 1 : 0) : workShown() ? (city.driving.working ? 7 : 5) + (workButton.held ? 1 : 0) : 0;
      const fareUp = !!city.taxi.client || fare.ms > 0; // it follows them: repainted while up, and once more when gone
      city.address.place(ctx, cam, view.viewW, view.viewH, x, y, size);
      if (city.pill.dirty || city.address.dirty) uiDirty = true;
      const storyNow = storyOn() ? storyHud.key(tellStory()) : -1;
      if (show || carUp || fareUp || uiDirty || storyNow !== storyShown || key !== lastKey || stars !== starsShown || fistNow !== fistShown || sirenNow !== sirenDrawn || card.dirty || talking.dirty || city.policeHud.dirty || city.ride.dirty || city.movies.dirty || city.shopping.dirty || city.purse.balance !== pesosShown) {
        pesosShown = city.purse.balance;
        fistShown = fistNow; sirenDrawn = sirenNow; storyShown = storyNow;
        ctx.clearRect(0, 0, view.viewW, view.viewH);
        uiDirty = show || carUp || fareUp; lastKey = key;
        if (foe) {
          // Over their head, or under their feet when they are below him: there it would cover his face.
          toView(foe.x, foe.y, cam, view.viewW, view.viewH, barAt, foe.y > y ? -size / 2 - 2 : size / 2 + 6);
          drawEnergy(ctx, barAt.x, barAt.y, city.fight.energy);
        }
        placer.clear();
        fightTalk.draw(ctx, cam, view.viewW, view.viewH, foe && foe.y <= y ? foe : null); // above the bar when that is over their head
        city.football.draw(ctx, cam, view.viewW, view.viewH);
        if (off) drawFaint();
        if (stick.active && !talking.on && pc?.kind !== "keys") thumb(ctx, stick); // no thumb to show where it pushes
        carButton.draw(ctx);
        fist.draw(ctx);
        if (sirenNow) { sirenButton.above(view.viewW, view.viewH); workButton.above(view.viewW, view.viewH); }
        sirenButton.draw(ctx);
        workButton.draw(ctx);
        drawHealthMeter(ctx, 4, 4, health.value, health.max, face, health.blink);
        drawStars(ctx, starsShown = stars);
        city.purse.draw(ctx, assets.images.rob, stars > 0);
        city.policeHud.draw(ctx, x, y, cam, view.viewW, view.viewH);
        city.pill.draw(ctx, view.viewW);
        city.address.draw(ctx);
        if (storyNow !== -1) storyHud.draw(ctx, told, view.viewW, view.viewH);
        const ride = !off && storyOn(); // nothing of it in a talk, a panel or the dark
        if (ride) city.taxi.draw(ctx, cam, view.viewW, view.viewH, !!guide.route);
        card.draw(ctx, view.viewW, view.viewH);
        talking.draw(ctx, view.viewW, view.viewH);
        city.shopping.draw(ctx, view.viewW, view.viewH, dpr() / view.scale);
        city.hawkers.draw(ctx, cam, view.viewW, view.viewH); // over the buying panel: the thanks come while it is open
        city.company.draw(ctx, cam, view.viewW, view.viewH);
        drawByBus();
        if (ride) drawFare();
        city.ride.draw(ctx, view.viewW, view.viewH, dpr() / view.scale);
        city.movies.draw(ctx, view.viewW, view.viewH, dpr() / view.scale);
        if (pc) drawKeys(telling);
        if (hud) drawHud();
        drawBar();
      }
    },
    // A key of a computer; true when it was for the walk, else it is a menu's (or Back).
    key(name) {
      if (!city || !live) return false;
      if (cityMap?.on) { cityMap.key(name); mapClosed(); return true; }
      if (name === "map") return openMap();
      if (name === "back") return city.ride.back(); // the stations' list, which the back of a remote does not shut
      if (name === "punch" || name === "act") {
        if (talking.on) talking.key(-1);
        else if (name === "act" || city.movies.away) moment()?.go();
        else if (canPunch() && !city.shopping.busy && !city.movies.busy) press(); // not behind a panel
        return true;
      }
      if (typeof name !== "number") return false; // walking reads the keys held
      if (talking.on) talking.key(name - 1);
      else if (city.police.state === "caught") city.policeHud.key(name - 1);
      else if (!city.shopping.option(name - 1) && !city.movies.option(name - 1)) city.ride.option(name - 1);
      return true;
    },
    input(e) {
      if (e.type !== "down" || e.key !== "b") return;
      if (cityMap?.on) { cityMap.key("back"); mapClosed(); }
      else talking.on ? talking.stop() : city?.movies.back() || city?.shopping.back() || manager.switch("title", null, FADE);
    },
    exit() { cityMap?.close(); mini.show(false); uiDirty = true; lastDraw = 0; dropSparks(); card.hide(); lift = 0; city?.ride.close(); city?.movies.close(); city?.shopping.close(); saveAll(true); sfx.ambience(false); sfx.stopAll(); },
    markDirty() { uiDirty = true; },
    get goal() { return story.goal; },
    get failed() { return !!problem; },
    // On the title nothing moves: the city is made there, and the timetable goes on, faster.
    idle() { if (city) city.presence.warm(clock.ms, city.me.x, city.me.y); else start(); },
  };

  // Is it at this stall that their stage of the day has them sell?
  function serves(p, { seller }) { const at = city.presence.lives.get(p.id)?.s?.place; return at?.x === seller.x && at.y === seller.y; }
  // The mission: does it need them now, does it show, and what storyHud is to show: the mark follows whom it needs once they are about.
  function isNeeded(id) { const to = story.target; return !!to?.person && to.id === id; }
  function storyOn() { return canAct() && !talking.on && !city.ride.busy && !city.movies.busy && !city.shopping.busy; }
  function tellStory() {
    const to = story.target;
    told.guided = !!(guide.route || guide.searching) && !(guide.afoot && guide.to.mission) && miniOn(); told.goal = story.goal; told.cam = cam; told.headY = null; told.platform = city.ride.platform; told.target = to && mark; told.noArrow = city.taxi.points(cam, view.viewW, view.viewH);
    if (!to) return told;
    const at = standsAt(to);
    mark.id = to.id; mark.person = to.person; mark.x = at.x; mark.y = at.y;
    if (at === needed) { toView(at.x, at.y, cam, view.viewW, view.viewH, at2, KINO_SIZE / 2); told.headY = at2.y; }
    return told;
  }
  // Where the mission's way leads: after the person, once they are in the streets. A new step is a new way.
  function missionNow() {
    const m = story.mission, to = story.target;
    if (!m || !to) return null;
    if (soughtOf !== m || soughtStep !== story.step) { soughtOf = m; soughtStep = story.step; sought.id = `${m.id}.${story.step}`; sought.name = m.name; }
    const at = standsAt(to);
    sought.x = at.x; sought.y = at.y;
    return sought;
  }
  // Where the target is: they themselves once they are in the streets.
  function standsAt(to) { return needed?.id === to.id ? needed : to; }
  function missionsNow() {
    const to = story.target, m = story.mission, o = story.offered;
    if (!to || !(m || o)) return [];
    // who: the person of the step under way, or its neighbourhood when it is a place; of an offer, who makes it
    const at = standsAt(to), who = m && !to.person ? zones.zoneAt(to.x, to.y).name : Object.values(CAST).find((q) => q.id === (m ? to.id : o.who)).name;
    return [{ id: (m ?? o).id, name: (m ?? o).name, who, x: at.x, y: at.y, main: true, active: !!m }];
  }
  function miniOn() { return canAct() && !talking.on && !city.indoors && !city.movies.watching && !city.ride.platform; }
  function drawMini(now) {
    const on = !problem && miniOn();
    mini.show(on);
    if (!on) return;
    const to = story.target, n = to ? 1 : 0;
    if (to) {
      const at = standsAt(to);
      marked.x = at.x; marked.y = at.y;
    }
    if (miniState.missions.length !== n) { if (n) miniState.missions[0] = marked; else miniState.missions.length = 0; }
    miniState.box = boxWords(guide, story, arrived > 0);
    miniState.x = city.me.x + KINO_BOX / 2; miniState.y = city.me.y + KINO_BOX / 2; miniState.angle = going.angle; miniState.driving = city.driving.on;
    miniState.guide = guide; miniState.sites = sites; miniState.signs = signs; miniState.key = pc?.kind === "keys" ? "M" : null;
    mini.update(now, miniState);
  }
  // Within a talk: nothing here may end it. The story is written before the money: cut off in between, it is not paid twice (it is if only the story could not be written).
  function onStory({ type, mission }) {
    if (type === "start") return storyHud.show(mission.name);
    storyHud.show(mission.name, `+ ${pesos(mission.pay)}`);
    city.people.money.wallet.earn(mission.pay, mission.id);
    sfx.play("blip");
    story.save(true); city.people.save(true);
  }
  // A blow from the foe; false when Kino cannot be hurt now (fight.mjs).
  function hitKino(damage, p = city.fight.foe) {
    // No window: whoever a punch throws under a car is run over (fight.mjs keeps their blows apart).
    if (!health.hit(damage, false, 0)) return false;
    flashLeft = FLASH_MS;
    shake.shake(3, 150);
    if (health.phase === "off") buzz.feel("down");
    if (health.phase === "off") { sfx.play("faint"); city.people.tell("beat_kino", p); }
    return true;
  }
  // After the fights: who is after him, and what they shout.
  function policing(dt) {
    const { police, policeHud, copEnv, driving, ride, dip, fight, cops, chased } = city, k = copEnv.kino;
    k.x = kinoState.x; k.y = kinoState.y; k.alive = health.phase === "alive";
    k.hurt = health.blink || dip.sinking || knockLeft > 0;
    k.wet = dip.sinking;
    chased.kino.pace = pace(k.x, k.y, dt);
    k.car = driving.on; k.rolling = driving.on && chased.kino.pace > ROLLING; // by how far he gets: held between two cars he only shuttles
    k.hidden = unseen(ride, city.movies, city.shopping, police); k.indoors = indoors(city.movies, city.shopping, police);
    if (fight.foe) city.offence("attack", fight.foe);
    const { patrol, offences } = city, wrong = offences.update(dt, driving.on ? driving : null, city.clock);
    if (wrong && police.traffic(driving, wrong)) { offences.done(wrong); policeHud.notice(wrong); }
    k.spotted = patrol.spotted; k.patrolled = patrol.patrolled; k.expected = patrol.expected;
    police.update(dt, copEnv);
    if (police.drags) city.taking.press(); // out of the car he drives
    cops.update(dt, kinoState, police.state === "chase" ? police.crew : NO_CREW); // after fight.update, which takes everybody's jab off
    for (let i = 0; i < cops.count; i++) onFight(cops.events[i]);
    const c = chased.kino;
    c.x = k.x; c.y = k.y; c.alive = k.alive; c.hidden = k.hidden; c.car = driving.on ? driving : null;
    patrol.update(dt, chased);
    if (police.state === "caught") arrest();
    if (policeHud.update(dt) === "shout") { const cop = policeHud.nearest(k.x, k.y); if (cop) speak(t(police.say), cop.id, AS_CALL, "angry"); }
  }
  // The taxi he works (taxi.mjs): what happens in the ride is heard, and what they say is over their head.
  function working(dt) {
    const { taxi, driving } = city;
    if (!driving.on) driving.working = false;
    shift.cab = driving.on && driving.vehicle.id === "taxi" ? driving : null;
    const { state: law, offer } = city.police;
    shift.working = !!driving.working; shift.calm = law === "calm" || law === "coming"; // stealing the cab brings them: until they are at him he may work
    shift.chased = law === "chase" || law === "caught" && !offer?.fine; shift.view = seen;
    taxi.update(dt, shift);
    // The way on the ground leads where who rides goes (guide.mjs), however the ride ends: a place of its own for each one.
    const ride = taxi.ride;
    if (!ride !== !errand) guide.errand(errand = ride && { x: ride.to.x, y: ride.to.y, name: ride.to.name });
    if (ride && guide.route) taxi.reach(guide.route.length);
    const on = shift.working ? 1 : 0; // the button is up: he has a taxi under him, and nothing else going on
    if (!cabSaid[on] && !shift.chased && workShown()) { cabSaid[on] = true; kinoSaysUp(AT_CAB[on], true); }
    if (fare.ms > 0) { fare.ms -= dt; fare.t += dt; }
    for (let i = 0; i < taxi.count; i++) {
      const e = taxi.events[i];
      if (e.type === "door") playAt(FIGHT_SOUND.door, e.x, e.y);
      if (e.type === "paid" || e.type === "late") sfx.play("cash");
      if (e.type === "gone" && fare.id === e.id) fare.ms = 0;
      if (!e.say) continue;
      fare.text = t(e.say); fare.id = e.id; fare.x = e.x; fare.y = e.y; fare.w = fare.t = 0; fare.ms = e.type === "board" ? BOARD_MS : FARE_MS;
      speak(fare.text, e.id, AS_CALL, FARE_MOOD[e.type] ?? "calm");
    }
  }
  // Whole on the screen with the mark over them, and under nothing of the corners: only such a one hails him.
  function inSight(p) {
    const { viewW: w, viewH: h } = view, { x, y } = toView(p.x, p.y, cam, w, h, at2), top = toView(p.x, p.y, cam, w, h, at2, 26 * BODY).y - 30;
    return x >= 40 && x <= w - 40 && top >= 0 && y <= h - 40
      && !(top < CORNER.h && x < CORNER.w + 28) && !(top < BOX_END && x > w - MINI) // health and money; the minimap and its box
      && !(x > w - 120 && y > h - 150); // the round button and the one over it
  }
  // Over them; over the car while they are in it; over the gold mark while they call.
  function drawFare() {
    if (fare.ms <= 0) return;
    const calls = city.taxi.state === "hailing" && city.taxi.client?.id === fare.id, on = city.people.find(fare.id) ?? (city.driving.on ? city.driving : fare);
    toView(on.x, on.y, cam, view.viewW, view.viewH, at2, calls ? 26 * BODY : KINO_SIZE / 2);
    if (at2.x < 0 || at2.x > view.viewW || at2.y < 0 || at2.y > view.viewH) return;
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.font = "bold 12px sans-serif";
    fare.w ||= ctx.measureText(fare.text).width + 14;
    placer.draw(ctx, fare.text, fare.w, at2.x, at2.y - (calls ? 32 : 0), view.viewW, fare.t);
    ctx.restore();
  }
  // Caught: whatever he was at is over, and the box asks.
  function arrest() {
    const { fight, ride, posts, station } = city, far = (w) => Math.hypot(w.x - kinoState.x, w.y - kinoState.y), near = posts.reduce((a, b) => (far(b) < far(a) ? b : a));
    station.x = near.x; station.y = near.y;
    buzz.feel("down");
    fight.reset(); city.cops.reset(); offT = 0; dropSparks(); talking.stop(); voices.hushAll(); sfx.siren.stopAll(); card.hide(); knockLeft = 0; flashLeft = 0;
    ride.update(0, false); city.movies.update(0, false); city.shopping.update(0, false); city.taking.stop(); // their buttons and panels too
    city.driving.siren = false;
    if (!city.police.offer?.fine) city.taxi.end(); // for a fine they wait in the car
  }
  function answered(choice) {
    const out = city.police.answer(choice);
    if (!out) return;
    uiDirty = true;
    if (!out.station) { if (health.phase === "off") health.rise(30); return; } // taken off the ground, and let go
    city.night0 = out.station;
    city.policeHud.jail(out.offended, out.station.returned);
  }
  // The next morning, before the station's door: healthy, and the city as it is at that hour.
  function release() {
    const { me, driving, presence, pets, night0: at } = city;
    voices.hushAll();
    clock.skipTo(at.until);
    if (driving.on) driving.leave(); // a stolen car goes back
    me.x = at.x - KINO_BOX / 2; me.y = at.y - KINO_BOX / 2;
    health.restore(); knockLeft = 0; fadeIn = FADE_IN_MS; refill = true; uiDirty = true;
    presence.clear(clock.ms, at.x, at.y, START_STATES);
    pets.reset();
    dropSparks();
    clampCamera(cam, at.x, at.y, camZ, FOV, kino.device.width / kino.device.height, city.mapW, city.mapH, TURNED);
    kinoState.x = at.x; kinoState.y = at.y;
  }
  // Is its middle over the water, but neither its nose nor its tail? Then it does not sink yet.
  function onShore({ x, y, hx, hy, vehicle: v }) {
    const { dip } = city, l = v.length * 0.4;
    return dip.wet(x, y) && !dip.wet(x + hx * l, y + hy * l) && !dip.wet(x - hx * l, y - hy * l);
  }
  // Into the lake with it: it goes under, and he swims. Whoever it was taken from has it back the next day (carhits.mjs), as any other.
  function sinkCar() {
    const { x, y, hx, hy, angle, vehicle, uid, speed } = city.driving;
    sunk = { x, y, hx, hy, angle, vehicle, uid, speed, fade: 0 };
    city.taxi.end();
    city.driving.leave();
  }
  // A patrol car has rammed his (patrol.mjs): his takes it, and is pushed. One touch is one bump, whichever of the two felt it first.
  // c: { x, y, nx, ny }, (nx, ny) from his to the patrol car.
  function bumped(blow, c) {
    if (city.clock - bumpedAt < BUMP_MS) return;
    bumpedAt = city.clock;
    const { driving } = city, { x, y, nx, ny } = c, { vx, vy, spin } = impulse(driving, { x, y, nx, ny, blow }, MASS.car, pushed);
    city.carhits.crash(driving, Math.min(blow, 1.5 * RAM[Math.max(2, city.police.heat)]), x, y); // what wears it: harder with each star, however fast they meet
    city.taxi.knock(blow);
    driving.shove(vx, vy, spin);
    playAt("crash", x, y, Math.min(1, blow / 150), WEIGHT[city.driving.vehicle.kind]);
    buzz.feel("crash", blow / 150);
    shake.shake(Math.min(6, blow / 30), 150);
  }
  // His car against another one, or against something solid (car: null).
  function crash(car, blow, x, y, c) {
    const { carhits, driving, police } = city;
    const theirs = !!car && city.patrol.after(car), cop = theirs || (!!car && (car.vehicle === PATROL || car.vehicle.id === "police"));
    let ran = false; // a car of the police drove into him: nothing of his doing
    if (cop) { wasAt.hx = driving.hx; wasAt.hy = driving.hy; ran = ranInto(car, wasAt, -c.nx, -c.ny); }
    if (blow >= CRASH) city.company.event("crash", x, y);
    if (car) {
      city.hushed = (wasAt.sliding || driving.sliding) && city.clock - bumpedAt < 1000; // rammed into it: not his offence (this update's touch may have taken the push)
      if (!car.line && !car.empty) car.speed = 0;
      const before = carhits.look(car);
      carhits.crash(car, blow, x, y);
      if (theirs && ran) city.patrol.rammed(car); // felt here first: it hangs back all the same
      else if (theirs) city.patrol.hit(car, c, massOf(driving));
      else city.shove.hit(car, c, massOf(driving)); // after carhits.mjs, which may have told it to stop for its driver
      // he has dented it; or a hard blow on the police, or on anybody while they are after him, dent or no dent
      if (!ran && (carhits.look(car) !== before || (blow >= CRASH && (cop || police.state === "chase")))) city.offence("vehicle", { id: -1, x, y });
      city.hushed = false;
      if (theirs && ran) return bumped(Math.max(blow, RAM[police.heat]), { x, y, nx: -c.nx, ny: -c.ny });
      if (theirs && city.clock - bumpedAt < BUMP_MS) return;
      if (theirs) bumpedAt = city.clock;
    } else blow *= 0.7; // walls are softer: a thumb runs into many
    carhits.crash(driving, blow, x, y);
    city.taxi.knock(blow);
    playAt("crash", x, y, Math.min(1, blow / 150), WEIGHT[driving.vehicle.kind]);
    buzz.feel("crash", blow / 150);
    shake.shake(Math.min(6, blow / 30), 150);
  }
  // A sound at (x, y): panned as the street sounds are, gone 12 tiles from Kino.
  function playAt(name, x, y, loud = 1, pitch = 1) {
    const dx = x - kinoState.x, gain = loud * (1 - Math.hypot(dx, y - kinoState.y) / (12 * TILE));
    if (gain <= 0) return;
    place.pan0 = place.pan1 = Math.max(-1, Math.min(1, dx / (3 * TILE)));
    place.gain = gain; place.rate0 = place.rate1 = pitch;
    sfx.play(name, place);
  }
  function onFight(e) {
    if (SEEN[e.type]) city.company.event("fight", e.x, e.y);
    if (FIGHT_SOUND[e.type]) playAt(FIGHT_SOUND[e.type], e.x, e.y, 1, PITCH[e.type]);
    if (LOUD[e.type]) scares.push(e);
    if (FELT[e.type]) buzz.feel(FELT[e.type]);
    if (PUSH[e.type]) { knockVx = e.dx * PUSH[e.type]; knockVy = e.dy * PUSH[e.type]; knockLeft = KNOCK_MS; }
    if (e.type === "punch") shake.shake(1.2, 70);
    if (e.type === "kick" || e.type === "stomp") shake.shake(2, 120);
    if (e.who && HIS[e.type]) { hitId = e.who.id; hitLeft = FLASH_MS; }
    if (SPARKS[e.type]) {
      const s = sparks[nextSpark++ % sparks.length], [large, past, below] = SPARKS[e.type]; // told before the push
      s.x = e.x + e.dx * past * BODY; s.y = e.y + below * BODY; s.ms = SPARK_MS; s.size = large;
    }
    if (e.type === "over") { // under his own car: it slows down, and at full speed gets a scratch
      const { driving, carhits } = city, fast = Math.abs(driving.speed) > FAST;
      carhits.bump(driving, e.x, e.y, fast ? 5 : 0);
      driving.speed *= driving.vehicle.kind === "heavy" ? 0.93 : 0.82;
      shake.shake(4, 160);
    }
  }
  function dropSparks() { for (let i = 0; i < sparks.length; i++) sparks[i].ms = 0; fightTalk.clear(); city?.hawkers.clear(); city?.company.clear(); fare.ms = 0; }
  // One of the people, thrown along the way they face while they hit or are hit, in parts.
  // An animal's drawing (PET_PARTS), in a square PET_SIZE of a person's with its paws on their line, over a soft shadow as
  // long and wide as the drawing lies on the ground: along it, which seen from in front or behind is up and down. Walking,
  // the shadow of it standing, or it would change with every step.
  function drawPet(p, size, feet) {
    const small = PET_SIZE[p.kind], own = size * small, u = own / PEOPLE_CELL, first = PETS[p.kind][p.coat], n = first + poseOf(p);
    const under = (p.gait >= 0 && !p.sit ? first + PET_POSES[p.kind].stand[p.view] : n) * 6, w = PET_PARTS[under + 2] * u, h = PET_PARTS[under + 3] * u;
    if (p.view === 2) gl.shadow(p.x, p.y + feet - w * 0.1, w * 0.8, w * 0.3);
    else {
      const slant = p.view === 1 || p.view === 3, long = h * (slant ? 0.5 : 0.7);
      gl.shadow(p.x, p.y + feet - long * 0.4, w * (slant ? 0.8 : 1.1), long);
    }
    const o = n * 6, wide = PET_PARTS[o + 2], dx = PET_PARTS[o + 4];
    gl.foot?.(p.x, p.y + feet);
    gl.part(p.x, p.y + feet * (1 - small), 4, own, PET_PARTS[o], PET_PARTS[o + 1], wide, PET_PARTS[o + 3],
      p.mirror ? PEOPLE_CELL - dx - wide : dx, PET_PARTS[o + 5], p.mirror);
    gl.foot?.();
  }
  function drawPerson(p, size) {
    duty.onDuty = city.onDuty(p.id); duty.crew = city.ambulance.crewOnDuty(p.id);
    const left = size * Math.max(0, 1 - p.sink); // shrinking as they drown
    const jab = p.pose === POSE.PUNCH || p.pose === POSE.HURT || p.pose === POSE.KICK ? p.jab : 0;
    const x = p.x + DX[p.dir] * jab, y = p.y + DY[p.dir] * jab, z = p.z - 8, lean = p.pose === POSE.DOWN || p.sink > 0 ? 0 : LEAN;
    // Who stands sways: p.sway is the 0..1 phase of it.
    const sway = p.sway && p.pose === POSE.NONE && p.sink === 0 && walkStep(p) < 0 ? 0.5 * Math.sin(2 * Math.PI * p.sway) : 0;
    const parts = partsOf(p, duty, dressed);
    if (!parts) return;
    const hit = hitLeft > 0 && p.id === hitId;
    if (hit) gl.stand?.(0, HIT_LIGHT);
    if (lean) gl.foot?.(x, y + size * 0.44);
    for (let i = 0; i < parts.layers.length; i++) {
      const l = parts.layers[i];
      gl.part(x, y, z, left, l.x, l.y, l.w, l.h, l.dx, l.dy, parts.mirror, lean, parts.dye, i, sway);
    }
    if (hit) gl.stand?.();
    gl.foot?.();
  }
  // Somebody going through a door (doors.mjs cross): past the wall's line they stand on it, a little smaller, and low in depth, so
  // that the leaves and the front at the sides hide them.
  function drawThrough(p, to, size, shadowW, shadowH, contact) {
    const { x, y, z } = p, large = size * to.scale;
    p.x = to.x; p.y = to.y;
    if (to.behind) p.z = 9.5;
    if (contact > 0.02) gl.shadow(p.x, p.y + large * 0.44, shadowW, shadowH, contact);
    gl.stand?.(to.line + 2, to.room); // the shade of the pavement before the door; by night, the room's light
    drawPerson(p, large);
    gl.stand?.();
    p.x = x; p.y = y; p.z = z;
  }
  // His walking or running cell, facing whoever he fights; in a fight pose (or switched off: down) the fight cell.
  function drawKino(x, y, size) {
    const { fight } = city, pose = health.phase === "off" ? POSE.DOWN : fight.pose, dir = state.dir;
    const shade = flashLeft > 0 ? 2.5 : health.blink && fight.foe ? 1.7 : 1;
    const jab = fight.jab; // only his drawing: what hides him is asked where he stands
    // In a fight he neither breathes nor sways, between blows either.
    const calm = pose === POSE.NONE && !city.dip.sinking && !fight.foe && !fight.busy;
    const { chest, sway } = restOf(calm ? state.still : 0, rest);
    const lies = pose === POSE.DOWN || city.dip.sinking;
    kinoCell(dir, pose === POSE.NONE ? state.frame : blowColumn(pose, fight.blowMs), pose === POSE.NONE && !lies && state.strides, heroCell);
    // Breathing in he is a little taller, his feet where they are.
    const large = size * HERO_SCALE, tall = large * (1 + BREATHES * chest);
    const drop = size * HERO_GROUND - tall * (HERO_FEET / 128 - 0.5); // the picture's middle below his
    if (!lies) gl.foot?.(x, y + size * HERO_GROUND);
    gl.hero(x + DX[dir] * jab, y + DY[dir] * jab + drop, 12, large, tall, heroCell.col, heroCell.row, shade,
      city.under(x, y, size) ? y + drop - tall / 2 : city.behind(x, y, cam.x + shake.offsetX, cam.y + shake.offsetY - lift, camZ), lies, sway, heroCell.mirror);
    gl.foot?.();
  }
  // A car, or a parked one, as Kino has left it. An open door makes the drawing wider: its centre is dx to the right of the car's.
  // cell: its drawing, if it is to be another (Kino on the motorbike).
  function drawCar(car, cell) {
    const v = car.vehicle, look = city.carhits.look(car), still = cell ?? cellFor(v, look, car.empty), paint = paintOf(v, car.uid);
    const u = still === v && car.siren && v.lit && city.clock % 500 >= 250 ? v.lit : still, { dx = 0, width = v.width, length = v.length } = u, { zoom = 1 } = v;
    const plain = look.dents && !v.dented; // no drawing of its dents (the small bus, the motorbike): darker
    if (!car.fade) gl.cast(car.x, car.y, v.width * 0.9, v.length * 0.94, car.angle, u === v.fallen ? 5 : CAR_H[v.kind]);
    gl.quad(car.x + Math.cos(car.angle) * dx, car.y + Math.sin(car.angle) * dx, 2, width * zoom, length * zoom, u.u0, u.v0, u.u1, u.v1, car.angle - (u === v.fallen ? FALLEN : 0), car.fade ? 4 + car.fade : plain ? 0.75 : 1, true, cell && paint ? tailor.ride(paint) : paint); // 4: it dissolves; true: it shines
  }
  function drawEffect(u, x, y, z, k = 1) { gl.quad(x, y, z, u.w * k, u.h * k, u.u0, u.v0, u.u1, u.v1); }
  // Its headlamps, lit; how many sprites they took.
  function drawHeads(car) {
    const { hx, hy, angle, vehicle: v } = car, u = EFFECTS.headlamp, at = v.length / 2 - 2.5, w = v.kind === "moto" ? 0 : v.width * 0.33;
    for (let s = w ? -1 : 1; s <= 1; s += 2) gl.quad(car.x + hx * at - hy * w * s, car.y + hy * at + hx * w * s, 2.4, u.w, u.h, u.u0, u.v0, u.u1, u.v1, angle, 2.6); // lamps, as the traffic bars
    return w ? 2 : 1;
  }
  // Its smoke and, where there is no drawing of it (the small bus), its open door, in at most `room` sprites; how many it took.
  function drawHurt(car, room) {
    const { x, y, angle, vehicle: v } = car, look = city.carhits.look(car), { smoke } = look, hx = Math.sin(angle), hy = -Math.cos(angle);
    let n = 0;
    if (look.door && !v.open && !v.empty) { // a strip of its own paint, hinged at the front
      const w = v.width / 2 + 5, f = v.length * 0.3, u = v.u0 + (v.u1 - v.u0) * 0.4, t = v.v0 + (v.v1 - v.v0) * 0.1;
      gl.quad(x + hy * w + hx * f, y - hx * w + hy * f, 3, 3, 14, u, t, u + 0.01, t + 0.01, angle + 1, 0.8); n++;
    }
    for (let k = 0; k < smoke * 2 && n < room; k++, n++) {
      const at = (city.clock / 1400 + k / (smoke * 2)) % 1, l = v.length * 0.36;
      drawEffect(smoke > 1 ? EFFECTS.smokeBig : EFFECTS.smoke, x + hx * l + Math.sin(k * 2 + at * 3) * 4, y + hy * l - at * 22, 6 + 12 * at, (0.4 + 0.6 * at) * Math.min(1, (1 - at) * 4));
    }
    return n;
  }
  // The bellows first: both halves lap over it.
  function drawBus(b) {
    const { front, rear, bellows } = BUSES, half = b.vehicle.length / 2;
    part(b, (rear.length - front.length) / 2, bellows); part(b, half - front.length / 2, front); part(b, rear.length / 2 - half, rear);
  }
  function part(b, along, u) { gl.cast(b.x + b.hx * along, b.y + b.hy * along, u.width * BUS_WIDE * 0.94, u.length, b.angle, BUS_H); gl.quad(b.x + b.hx * along, b.y + b.hy * along, 2, u.width * BUS_WIDE, u.length, u.u0, u.v0, u.u1, u.v1, b.angle, 1, true); }
  // Birds face right in the sheet: mirrored by swapping u.
  function drawBird(b, size) {
    const u = PIGEON[b.cell];
    gl.foot?.(b.x, b.y + size * 0.3);
    gl.quad(b.x, b.y, 2 + b.z, size, size, b.mirror ? u.u1 : u.u0, u.v0, b.mirror ? u.u0 : u.u1, u.v1);
    gl.foot?.();
  }
  // The box along the axes around a car.
  function boxOf({ x, y, hx, hy, vehicle: v }) {
    box.w = Math.abs(hx) * v.length + Math.abs(hy) * v.width; box.h = Math.abs(hy) * v.length + Math.abs(hx) * v.width;
    box.x = x - box.w / 2; box.y = y - box.h / 2;
    return box;
  }
  // Ground rect at height z around the camera centre (clamped to the map, not Kino), grown by margin; written into out.
  function around(out, z, margin) {
    boxRound(groundRect(out, cam.x, cam.y, z, FOV, kino.device.width / kino.device.height), TURNED);
    out.x -= margin; out.y -= margin; out.w += 2 * margin; out.h += 2 * margin;
  }
  // Real frame time feeds the HUD meter and the resolution governor (res-scale.mjs).
  function frameTiming(ms) {
    if (ms <= 500) meter.frame(ms); // a load or pause gap is not render load
    if (scaler.frame(ms)) { resize(); if (city) city.citizens.limit = Math.round(MAX_CITIZENS * Math.min(1, scaler.scale)); }
  }
  // On a computer: the key under each round button, and for some seconds, once, all of them.
  function drawKeys(telling) {
    if (canPunch()) pc.tag(ctx, view.viewW - MARGIN, view.viewH - MARGIN, "Space");
    const at = other();
    if (at && at.x >= 0 && !(card.act && at.x === card.act.x && at.y === card.act.y)) pc.tag(ctx, at.x, at.y, "E"); // the card's is no round button
    if (!at && sirenShown()) pc.tag(ctx, sirenButton.at.x, sirenButton.at.y + 15 - R, "E");
    if (!at && workShown()) pc.tag(ctx, workButton.at.x, workButton.at.y + 15 - R, "E");
    if (!at && carShown()) pc.tag(ctx, carButton.at.x, carButton.at.y + 15 - R, "E"); // tag() writes under a round button: here, under the pill
    if (telling && !talking.on && city.police.state !== "caught" && !city.shopping.busy && !city.movies.busy && !city.ride.busy) pc.drawHint(ctx, view.viewW, view.viewH);
  }
  function drawHud() {
    meter.draw(ctx, 4, 28);
    const s = gl.stats;
    ctx.save();
    const line = `${t({ es: "llamadas", en: "draw calls" })} ${s.drawCalls}  ${t({ es: "triáng.", en: "tris" })} ${s.tris}  ${t({ es: "escala", en: "scale" })} ${scaler.scale}  ${t({ es: "gente", en: "people" })} ${city.citizens.count}`;
    ctx.font = "10px monospace";
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(4, 43, Math.min(view.viewW - 8, ctx.measureText(line).width + 4), 14);
    const a = formatAudioDiag(sfx.diagState(), t({ es: "audio", en: "audio" }));
    ctx.fillRect(4, 57, Math.min(view.viewW - 8, ctx.measureText(a).width + 4), 14);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "top"; ctx.fillText(a, 6, 59);
    ctx.fillText(line, 6, 45);
    ctx.restore();
  }
  // He faints: the dark closes in from the edges, then black fades to opaque; after the respawn black fades out.
  function drawFaint() {
    ctx.save();
    if (offT > 0) {
      const p = offT / OFF_MS;
      const w = view.viewW, h = view.viewH, far = Math.hypot(w, h) / 2, open = Math.max(0, 1 - 1.4 * p);
      const g = ctx.createRadialGradient(w / 2, h / 2, far * open * 0.6, w / 2, h / 2, far * (0.25 + open));
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.95)");
      ctx.globalAlpha = Math.min(1, 4 * p); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = Math.min(1, Math.max(0, 2 * p - 1));
    } else ctx.globalAlpha = Math.max(fadeIn / FADE_IN_MS, city.ride.dark, city.movies.dark, city.shopping.dark);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, view.viewW, view.viewH);
    ctx.restore();
  }
  function overlayMessage(text) {
    ctx.fillStyle = "#10131c"; ctx.fillRect(0, 0, view.viewW, view.viewH);
    ctx.fillStyle = "#fff"; ctx.font = "14px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, view.viewW / 2, view.viewH / 2);
  }
})();

manager.add("title", title); manager.add("play", play);
manager.switch(PREVIEW.has("autostart") ? "play" : "title", null, {});
kino.input.on((e) => manager.input(e));
const MENU_KEY = { act: "ok", punch: "ok", back: "b" }; // as a TV remote says them
pc?.onKey((name) => {
  if (!intro?.up) sfx.unlock(); // a key is a gesture too; the presentation is silent
  if (!(manager.current === "play" && !manager.busy && play.key(name))) manager.input({ type: "down", key: MENU_KEY[name] ?? name });
});
// The kit's loop pauses itself when Kino pauses the page and resumes it after.
let faded = false;
loop({
  update: (dt) => { try { manager.update(dt); } catch (e) { report("update", e); } },
  // one more clear after the fade ends: its last frame would stay on #ui, half dark after a slow load
  draw: () => { try { if (manager.busy || faded) play.markDirty(); faded = manager.busy; manager.draw(ctx); if (intro) intro.frame(Math.max(IMAGES, go.progress), play.failed && failed()); else cover?.remove(); } catch (e) { report("draw", e); } },
});
