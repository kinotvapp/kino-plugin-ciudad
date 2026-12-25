// Boots game/main.js on stand-ins (GL, DOM, clock, fetch from disk) and plays a fight, a fall into the lake, a
// switch-off and two more openings of the page: the wiring no unit test sees. Places come from the map's objects, never from fixed cells.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HABIT, POSE } from "../game/citizens.mjs";
import { dyeOf } from "../game/clothes.mjs";
import { boxSolid, isSolidCell, moveBox, withRects } from "../game/collide.mjs";
import { limitOf } from "../game/fight.mjs";
import { KINO_SIZE } from "../game/camera.mjs";
import { PACE } from "../game/driving.mjs";
import { threat } from "../game/hit.mjs";
import { BODY } from "../game/stance.mjs";
import { toView } from "../game/fight-hud.mjs";
import { PHRASES } from "../game/fight-talk.mjs";
import { PHRASES as CRIES } from "../game/hawkers.mjs";
import { PHRASES as GOSSIP } from "../game/company.mjs";
import { neighbours } from "../game/identity.mjs";
import { isOpen, pesos } from "../game/prices.mjs";
import { attendant } from "../game/shopping.mjs";
import { dirIndex } from "../game/walker.mjs";
import { EFFECTS, MOODS, VEHICLES } from "../game/vehicles.mjs";
import { ARROW } from "../game/map-marks.mjs";
import { open as introPage } from "./intro-page.mjs";

const game = new URL("../game/", import.meta.url), noop = () => {};
const bars = []; // the y of every energy bar painted (a 34x6 box)
const written = []; // every text painted; "getout", "fist": the round button
const CAR_WORDS = ["Robar", "Steal", "Subir", "Get in"]; // the button over a vehicle
let sirenAt = null; // where the word of the button of a patrol car was last painted
let carAt = null; // where its word was last painted
let workAt = null; // where the word of the taxi's button was last painted
let cleared = 0; // how much of `written` was there at the last clear of a canvas
let talkButton = null; // the card's button as last painted (44 high)
const store = new Map(), listeners = {}, paused = [], resumed = [], writes = [];
const buzzes = []; // what the phone was asked to vibrate
const changed = []; // who asked to hear of a device that changes
let broken = false, hung = false, slow = 0; // a storage that never answers, or takes its time (ms a read)
const unanswered = []; // what a hung one was asked: each may still be answered

const ctx2d = () => new Proxy({
  createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 10 }),
  clearRect: () => { cleared = written.length; },
  fillRect: (x, y, w, h) => { if (w === 34 && h === 6) bars.push(y); }, fillText: (s, x, y) => { written.push(s); if (CAR_WORDS.includes(s)) carAt = { x, y }; if (s === "Sirena" || s === "Siren") sirenAt = { x, y }; if (s === "Trabajar" || s === "Work") workAt = { x, y }; if (/^(Saludar|Hablar|Say hello|Talk)$/.test(s)) talkButton = { x: x - 50, y: y - 22, w: 100, h: 44 }; },
  drawImage: (img, ...a) => { if (a.length === 8 && a[6] === 60) written.push(img.url?.match(/(\w+)\.(?:png|webp)$/)?.[1]); }, // a 60 px button
}, { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null },
  { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });
const element = () => {
  const two = ctx2d(), el = { width: 300, height: 150, style: {}, addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener: noop, getContext: (type) => (type === "2d" ? two : gl) };
  return el;
};
const els = { ui: element(), city: element(), mini: element() };
els.mini.getContext("2d").clearRect = noop; // `cleared` is about #ui
let frame = null, now = 0;
Object.assign(globalThis, {
  document: { getElementById: (id) => els[id], createElement: element },
  Image: class { set src(url) { this.url = String(url); this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
  fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
  location: { search: "?autostart" }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
  requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: () => { frame = null; },
  kino: {
    device: { width: 915, height: 412, dpr: 2, orientation: "landscape", onChange: (f) => changed.push(f) },
    haptics: { available: { device: true, gamepad: false }, vibrate: async (pattern, { strength }) => { buzzes.push([pattern, strength]); } },
    app: { exit: noop, onPause: (f) => paused.push(f), onResume: (f) => resumed.push(f), ready: noop }, input: { on: (f) => (listeners.input = f) },
    storage: { get: (k) => (hung ? new Promise((done) => unanswered.push(() => done(store.get(k) ?? null))) : slow ? new Promise((done) => setTimeout(() => done(store.get(k) ?? null), slow)) : Promise.resolve(store.get(k) ?? null)), set: async (k, v) => { if (broken) throw new Error("full"); writes.push(k); store.set(k, v); } },
  },
});
performance.now = () => now;
const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60 + 1e-6; const f = frame; frame = null; f?.(now); } };

// main.js as it is, with its imports made absolute and one line that hands its insides to the test.
const anchor = "  return {\n    enter() {";
const source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
assert.equal(source.split(anchor).length, 2, "the play scene moved: fix the anchor");
const hooked = source.replace(anchor,
  "  globalThis.__g = { get city() { return city; }, get problem() { return problem; }, health, stick, cam, view, hitKino, clock, memory, card, gl, sfx, talking, voices, fightTalk, story, get guide() { return guide; }, get missionsNow() { return missionsNow; }, get cityMap() { return cityMap; }, scaler };\n" + anchor);
// index.html's title, as this opening of the page has it (intro-page.mjs).
let shell = null;
async function titlePage() {
  shell = await introPage({ search: "?autostart", kino: !!globalThis.kino });
  globalThis.intro = shell.intro;
}
// Opens the page again: what was stored is all that is left.
let opened = 0;
async function open() {
  for (const type of Object.keys(listeners)) delete listeners[type];
  paused.length = resumed.length = changed.length = 0;
  globalThis.__g = null;
  await titlePage();
  await import("data:text/javascript," + encodeURIComponent(`${hooked}\n// ${opened++}`));
  // However long that takes on a busy machine; a city that never comes ends in a failure, not in a test that hangs.
  for (const t0 = Date.now(); Date.now() - t0 < 90000 && !__g.city && !__g.problem;) { step(); await new Promise((r) => setTimeout(r, 5)); }
  assert.ok(__g.city || __g.problem, "the city never comes");
  assert.ifError(__g.problem);
  __g.report = __g.city.police.report; // the real one, for a test that wants them told
  __g.city.police.report = () => {}; // not about them here: a catch would stop the world (police.test.mjs, police-hud.test.mjs)
  step(3);
  return __g;
}

let { city, health, stick, clock, memory, card } = await open();
let { me, citizens, grid, dip } = city;
const firstFill = Array.from({ length: citizens.count }, (_, i) => citizens.at(i).id);
const centre = () => ({ x: me.x + me.w / 2, y: me.y + me.h / 2 });
const put = (x, y) => { me.x = x - me.w / 2; me.y = y - me.h / 2; };
const hold = (dx, dy) => { stick.dx = dx; stick.dy = dy; stick.strength = dx || dy ? 1 : 0; };
// see(args) for everybody drawn, whole or in parts (at the first of the three): x, y, z and size come first in both. Put gl.person and gl.part back after.
function spyPeople(gl, see) {
  const { person, part } = gl;
  gl.person = (...a) => { see(a); person(...a); };
  gl.part = (...a) => { if (!a[13]) see(a); part(...a); };
}
// Frames until `done`, at most `max`.
const until = (done, max = 300) => { for (let i = 0; i < max && !done(); i++) step(); return done(); };
let obstacle;
const setObstacle = city.traffic.setObstacle.bind(city.traffic);
city.traffic.setObstacle = (o) => { obstacle = o; setObstacle(o); };

// Only those who are really about are in the streets, and by the lake or on a hillside they may be nobody: where he set out from there are always some.
const home = () => put((city.spawn.c + 0.5) * 32, (city.spawn.r + 0.5) * 32);
const about = (n = 8) => { if (citizens.count >= n) return; home(); assert.ok(until(() => citizens.count >= n, 1500), `${citizens.count} people about`); };
// Nobody else so near that he could hit them instead.
const byThemselves = (p) => { for (let i = 0; i < citizens.count; i++) { const q = citizens.at(i); if (q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 80) return false; } return true; };
// Somebody with nothing solid around, to stand next to.
function somebody(skip, tries = 0) {
  about();
  for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i), c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    let open = p !== skip && !p.yard && p.move < 2 && byThemselves(p); // walking or standing: not in a doorway
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    for (const [dx, dy] of [[-24, 0], [24, 0], [0, -24], [0, 24]]) open &&= !city.dip.wet(p.x + dx, p.y + dy); // where a test puts Kino beside them
    if (open) return p;
  }
  if (tries < 8) { home(); step(300); return somebody(skip, tries + 1); }
  return intoTheOpen((q) => q !== skip) ?? assert.fail("nobody in the open");
}
// Whoever stays somewhere stands beside things: one of those who fit is taken to open sidewalk near by.
function intoTheOpen(fits) {
  const p = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).find((q) => !q.yard && q.move < 2 && !q.sink && fits(q));
  for (let r = city.spawn.r - 12; p && r <= city.spawn.r + 12; r++) for (let c = city.spawn.c - 12; c <= city.spawn.c + 12; c++) {
    const was = [p.x, p.y];
    p.x = c * 32 + 16; p.y = r * 32 + 16;
    let open = citizens.standable(p.x, p.y, false) && byThemselves(p);
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    if (open) { p.move = 0; p.wait = 500; return p; }
    [p.x, p.y] = was;
  }
  return null;
}
// Kino `dy` under or over them, both standing still; nobody else's blows or stares in the way.
function faceOff(dx, dy, skip) {
  city.fight.reset();
  step(150); // the last fight's bar and knock-back are over
  const p = somebody(skip);
  citizens.hold(p);
  put(p.x + dx, p.y + dy);
  step(2);
  return p;
}
const barOver = (p) => toView(p.x, p.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 }).y;

test("inside Kino the UI is laid out as ever: nothing of the browser's", () => {
  // globalThis has no window here: had main.js taken this for a browser it would not have booted
  assert.deepEqual([__g.view.scale, __g.view.viewW, __g.view.viewH, els.ui.width, els.ui.height], [2, 915, 412, 1830, 824]);
});

test("a fight: the blow lands, he stands still while he throws it, and the bar stays off his face", () => {
  const p = faceOff(-11, 0); // still beside them after those 5 frames: no closing step
  const before = me.x;
  hold(-1, 0);
  step(5);
  assert.ok(me.x < before, "the stick moves him");
  city.fight.punch();
  assert.ok(until(() => city.fight.busy, 5), "the fight is not updated");
  const at = centre();
  for (let n = 0; n < 6 && city.fight.busy; n++) { step(); if (city.fight.busy) assert.deepEqual(centre(), at, "walked in the middle of a blow"); }
  hold(0, 0);
  assert.ok(until(() => p.energy < 100, 30), "the blow never landed");
  bars.length = 0;
  step();
  assert.ok(bars.at(-1) < barOver(p), "level with him: over their head");

  const low = faceOff(0, -22, p); // they are below him
  city.fight.punch();
  assert.ok(until(() => low.energy < 100, 60), "no second blow");
  bars.length = 0;
  step();
  assert.ok(centre().y < low.y && bars.at(-1) > barOver(low), "below him: the bar goes under their feet");
});

test("with a foe on guard he neither breathes nor sways; alone he does both", () => {
  const p = meet(true); // the timid would run
  city.fight.punch();
  assert.ok(until(() => city.fight.foe === p && !city.fight.busy, 120), "no foe");
  const { gl } = __g, { hero } = gl, drawn = [];
  gl.hero = (...a) => { drawn.push({ col: a[5], tall: a[4] / a[3], sway: a[10] }); hero(...a); };
  let guarded = 0;
  for (let n = 0; n < 150 && city.fight.foe; n++) { step(); guarded++; }
  assert.ok(guarded > 60, `the foe left after ${guarded} steps`);
  assert.ok(drawn.length > 60 && drawn.every((d) => (d.col === 9 || d.col === 12) && d.tall === 1 && d.sway === 0), "breathing or swaying in a fight");
  city.fight.reset();
  drawn.length = 0;
  step(250);
  gl.hero = hero;
  assert.ok(drawn.some((d) => d.tall > 1.01) && drawn.every((d) => d.tall <= 1.012 + 1e-9) && drawn.some((d) => d.sway !== 0), "not breathing at rest");
});

test("breathing he stands taller, his feet where they were", () => {
  city.fight.reset();
  hold(0, 0);
  const { gl } = __g, { hero } = gl, drawn = [];
  gl.hero = (...a) => { drawn.push({ y: a[1], w: a[3], h: a[4] }); hero(...a); };
  step(250);
  gl.hero = hero;
  const soles = drawn.map((d) => d.y + d.h * (113 / 128 - 0.5));
  assert.ok(Math.max(...drawn.map((d) => d.h / d.w)) > 1.01, "no breath");
  assert.ok(Math.max(...soles) - Math.min(...soles) < 1e-6, `${Math.min(...soles)} to ${Math.max(...soles)}`);
});

test("a car that reaches him right after a foe's blow hurts him", () => {
  step(150);
  assert.ok(until(() => !health.invulnerable, 300));
  assert.equal(__g.hitKino(9), true);
  step(6); // 100 ms
  const { traffic } = city, update = traffic.update, before = health.value;
  traffic.update = noop; // the car stays where it is put
  const car = traffic.cars[0];
  Object.assign(car, { placed: true, ...centre(), speed: 100, hx: 1, hy: 0 });
  step();
  Object.assign(car, { placed: false, x: -1e9, y: -1e9, speed: 0 });
  traffic.update = update;
  assert.ok(health.value < before, "the blow shielded him from the car");
});

test("what he feels: a punch that lands, a blow taken and a car that hits him vibrate once each", () => {
  const p = meet(true); // the timid would run
  step(150);
  health.heal(health.max); // it comes back slowly (health.mjs): with what the tests before leave him he would faint, and that is felt too
  buzzes.length = 0;
  city.fight.punch();
  assert.ok(until(() => buzzes.length, 60), "the punch is not felt");
  step(2);
  assert.deepEqual(buzzes, [[20, 0.4]]);
  buzzes.length = 0;
  assert.ok(until(() => buzzes.length, 600), "the foe never hits");
  step(2);
  assert.deepEqual(buzzes, [[45, 0.9]]);
  city.fight.reset();
  assert.ok(until(() => !health.invulnerable, 300));
  step(150);
  health.heal(health.max); // it comes back slowly (health.mjs): with what the tests before leave him he would faint, and that is felt too
  const { traffic } = city, update = traffic.update, car = traffic.cars[0];
  traffic.update = noop;
  buzzes.length = 0;
  Object.assign(car, { placed: true, ...centre(), speed: 100, hx: 1, hy: 0 });
  step();
  Object.assign(car, { placed: false, x: -1e9, y: -1e9, speed: 0 });
  traffic.update = update;
  step(30);
  assert.equal(buzzes.length, 1, JSON.stringify(buzzes));
  assert.ok(buzzes[0][0] > 100 && buzzes[0][1] > 0.6, JSON.stringify(buzzes));
});

// From the middle of a jetty, the way that ends in the water.
function fall() {
  const map = JSON.parse(readFileSync(new URL("assets/city.tmj", game)));
  const jetty = map.layers.flatMap((l) => l.objects ?? []).find((o) => o.type === "jetty");
  const x = jetty.x + jetty.width / 2, y = jetty.y + jetty.height / 2;
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    hold(0, 0);
    put(x, y);
    step(3);
    hold(dx, dy);
    if (until(() => dip.sinking, 150)) return { x, y };
  }
  assert.fail("no water off the jetty");
}

test("a fall: cars ignore him, it costs health even while protected, and he comes back on dry ground", () => {
  step(150);
  assert.equal(obstacle, me, "dry, the cars brake for him");
  health.restore(); // it comes back slowly (health.mjs): the tests before leave him too low to live through the fall
  health.hit(10, true); // protected from here on
  const before = health.value;
  fall();
  assert.equal(health.value, before - 30, "the protection saved him from the lake");
  step(2);
  assert.equal(obstacle, null, "the cars still brake for him under water");
  assert.ok(until(() => !dip.sinking, 60));
  step();
  assert.ok(Math.hypot(centre().x - dip.spot.x, centre().y - dip.spot.y) < 1, "not back on the dry spot");
  const at = centre();
  step(20); // the stick is still held: it counts for nothing until let go
  assert.deepEqual(centre(), at);
  hold(0, 0);
});

test("a switch-off: the foe is let go, he lies down, and respawns whole, with no stars", () => {
  step(150);
  const p = faceOff(-20, 0);
  city.fight.punch();
  until(() => p.energy < 100, 60);
  health.hit(health.value - 1, true);
  fall();
  hold(0, 0);
  assert.equal(health.phase, "off");
  const { fill } = city.presence;
  let filled = null;
  city.presence.fill = (area, view) => { filled = [centre(), { ...area }]; fill(area, view); };
  step(2);
  assert.equal(city.fight.foe, null);
  const fell = centre(), wards = JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.flatMap((l) => l.objects ?? []).filter((o) => o.type === "door" && o.properties?.some((q) => q.name === "use" && (q.value === "hospital" || q.value === "health-post")));
  const far = (o) => Math.hypot(o.x - fell.x, o.y - fell.y), ward = wards.sort((a, b) => far(a) - far(b))[0];
  assert.equal(wards.length, 2);
  city.police.restore(5);
  assert.ok(until(() => health.phase === "alive", 120), "never came back");
  assert.deepEqual([city.police.heat, city.police.state], [0, "calm"], "still wanted in hospital");
  const woke = centre();
  assert.ok(Math.hypot(woke.x - ward.x, woke.y - ward.y) <= 5 * 32, `${woke.x},${woke.y} is not by ${ward.x},${ward.y}`);
  assert.ok(city.isSidewalk(Math.floor(woke.x / 32), Math.floor(woke.y / 32)));
  step(2);
  assert.deepEqual([health.value, dip.sinking], [100, false]);
  city.presence.fill = fill;
  // Whoever is really about there, at once; by the lake it may be nobody.
  assert.ok(filled && Math.abs(filled[1].x + filled[1].w / 2 - __g.cam.x) < 1 && Math.hypot(filled[0].x - centre().x, filled[0].y - centre().y) < 1, "the streets are not filled where he comes back");
});

test("by the hospital the ambulance waits, silent; Kino cannot take it, and hitting it brings nobody out of it", () => {
  const { traffic, ambulance, taking, carhits, emergency } = city, car = traffic.cars.find((c) => c.vehicle.id === "ambulance"), door = city.wards.find((w) => w.kind === "hospital");
  put(door.x, door.y);
  assert.ok(until(() => car.placed && car.halted && emergency.state(car) === "there", 90 * 60), `${emergency.state(car)} at ${car.x},${car.y}`);
  assert.deepEqual([ambulance.state, car.siren], ["off", false]);
  carhits.bump(car, car.x, car.y, 30);
  put(car.x, car.y + car.vehicle.width / 2 + 8);
  step(5);
  assert.ok(taking.can !== car && !carhits.empty(car) && !carhits.holds(car));
  home(); step(3);
});

// A finger down and up where the person is drawn.
const tap = (p) => { const at = toView(p.x, p.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 }); tapAt(at.x, at.y); };
function tapAt(x, y) {
  const at = { x, y };
  const { scale, offsetX, offsetY } = __g.view, e = { pointerId: 7, pointerType: "touch", clientX: (at.x * scale + offsetX) / 2, clientY: (at.y * scale + offsetY) / 2, preventDefault: noop };
  for (const type of ["pointerdown", "pointerup"]) for (const f of listeners[type] ?? []) f(e);
}
// The button over a car: its word since the last repaint, and a tap where it is.
const carWord = () => written.slice(cleared).find((s) => CAR_WORDS.includes(s)) ?? null;
const tapCar = () => { assert.ok(carWord(), "no button over it"); tapAt(carAt.x, carAt.y); };
const drowned = [];
let struck = -1;

test("a tap opens the card of the person under the finger", () => {
  step(150);
  assert.ok(until(() => health.phase === "alive", 120));
  const p = faceOff(-60, 0);
  written.length = 0;
  tap(p);
  step(2);
  assert.equal(card.id, p.id, "no card");
  assert.ok(written.includes(city.people.card(p.id).card.name), "the card is not painted");
  tap(p);
  assert.equal(card.id, -1);
});

test("who drowns is told to the city", () => {
  step(150);
  const map = JSON.parse(readFileSync(new URL("assets/city.tmj", game)));
  const jetty = map.layers.flatMap((l) => l.objects ?? []).find((o) => o.type === "jetty");
  const x = jetty.x + jetty.width / 2, y = jetty.y + jetty.height / 2, p = somebody(), id = p.id;
  // Blows come from the side now, so they can only be thrown off it east or west.
  for (const [dx, dy] of [[1, 0], [-1, 0]]) {
    citizens.hold(p);
    p.x = x; p.y = y; // to the jetty, and off it blow by blow
    while (Math.abs(p.x - x) < 200 && !city.dip.wet(p.x + dx, p.y)) p.x += dx; // from its edge: their walk back to 18 u would undo each blow
    for (let n = 0; n < 30 && p.id === id && !p.sink; n++) {
      citizens.hold(p);
      p.energy = 100;
      const from = p.x * dx + p.y * dy;
      put(p.x - dx * 20, p.y - dy * 20);
      step();
      city.fight.punch();
      until(() => p.sink > 0 || p.energy < 100, 40);
      step(20);
      if (p.x * dx + p.y * dy <= from) break; // planks or a wall that way
    }
    if (p.id !== id || p.sink) break;
  }
  assert.ok(p.id !== id || p.sink > 0, "never fell in");
  drowned.push(id);
  step(90);
  assert.deepEqual(JSON.parse(store.get("ciudad.gone")), drowned);
});

test("the clock runs with play, is kept when the page is hidden, and stands still in pause and on the title", async () => {
  const before = clock.ms;
  step(60);
  assert.ok(clock.ms - before > 900, "the clock does not move");
  step(700); // longer than between two saves
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(JSON.parse(store.get("ciudad.clock")).ms > before, "not kept while playing");
  for (const f of paused) f();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(JSON.parse(store.get("ciudad.clock")).ms, clock.ms, "not kept on hiding");
  const at = clock.ms;
  step(60);
  assert.equal(clock.ms, at);
  for (const f of resumed) f();
});

test("after leaving and loading again: the blow is remembered and the drowned do not come back", async () => {
  step(150);
  const p = faceOff(-20, 0);
  struck = p.id;
  city.fight.punch();
  assert.ok(until(() => memory.of(struck).some((e) => e.what === "hit"), 60), "nobody remembers the blow");
  step(40);
  assert.ok(city.people.mood(struck), "how they feel is not looked at");
  listeners.input({ type: "down", key: "b" }); // back to the title
  step(60);
  await new Promise((r) => setTimeout(r, 5));
  const kept = clock.ms;
  step(30);
  assert.equal(clock.ms, kept, "the clock runs on the title");
  // One who was in the streets at the start is put among the dead, to see that they are not placed.
  const dead = firstFill.find((id) => id !== struck && !drowned.includes(id));
  store.set("ciudad.gone", JSON.stringify([...drowned, dead]));
  slow = 30; // the streets wait for who drowned
  ({ city, health, stick, clock, memory, card } = await open());
  slow = 0;
  assert.ok(clock.ms >= kept, "the clock started over");
  assert.ok(memory.of(struck).some((e) => e.what === "hit"), "forgotten");
  const now = Array.from({ length: city.citizens.count }, (_, i) => city.citizens.at(i).id);
  assert.ok(now.length > 5 && !now.includes(dead), "the dead walk");
});

// The page as the last test left it: what the other helpers hold is of the one before.
function here() { ({ me, citizens, grid, dip } = city); }
const toStreets = () => { listeners.input({ type: "down", key: "b" }); step(60); };
// The signs drawn in one frame.
function signsDrawn() {
  const { gl } = __g, quad = gl.quad, drawn = [];
  gl.quad = (...a) => { if (a[3] === 14 && a[4] === 14 * 38 / 32) drawn.push({ x: a[0], y: a[1] }); quad(...a); };
  step();
  gl.quad = quad;
  return drawn;
}
const over = (signs, p) => signs.some((s) => Math.abs(s.x - p.x) < 0.5 && s.y < p.y && p.y - s.y < 40); // not that of somebody further up
// Somebody who stays to fight, or one who runs, standing by Kino.
function meet(fights, tries = 0) {
  const fits = (p) => (limitOf(p.id, 1) !== 100) === fights && city.fight.foe !== p, beside = (p) => { citizens.hold(p); put(p.x - 17, p.y); step(2); return p; };
  step(150);
  city.fight.reset();
  about();
  for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i);
    if (!fits(p)) continue;
    const c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    let open = p.sink === 0 && p.move < 2 && byThemselves(p);
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    if (open) return beside(p);
  }
  if (tries < 8) { home(); step(300); return meet(fights, tries + 1); }
  return beside(intoTheOpen(fits) ?? assert.fail("nobody to meet"));
}

test("the register reaches the streets, and the walk asks how they feel", () => {
  here();
  step(60);
  about();
  const p = somebody();
  assert.ok(city.people.who(p.id).lives.address, "nobody has a home");
  // Somebody off the screen sees nothing.
  const far = somebody(p), { x } = far;
  far.x += 3000;
  const seen = memory.of(far.id).length;
  city.people.saw("saw_fight", far.x, far.y);
  assert.equal(memory.of(far.id).length, seen, "witnesses off screen");
  far.x = x;
  const { manner } = city.people, asked = new Set();
  city.people.manner = (id) => (asked.add(id), manner(id));
  step(2);
  city.people.manner = manner;
  assert.ok([...asked].filter((id) => city.people.find(id)).length > 3, "moods do not change the walk"); // whoever jumps aside or is held is not asked
});

test("after a blow a sign over their head; not over the foe, and the first to be left out", () => {
  here();
  const ran = meet(false), had = ran.energy; // they may be in a mood already, from the tests before
  city.fight.punch();
  assert.ok(until(() => ran.energy < had && city.people.mood(ran.id) && ran.pose === POSE.NONE, 120), "no mood"); // no sign over the face of who is being hit
  assert.ok(!over(signsDrawn(), ran), "a sign under what they shout");
  citizens.hold(ran); // where they are, in view
  step(110); // 1800 ms: the bubble is gone
  assert.ok(over(signsDrawn(), ran), "no sign");
  const foe = meet(true);
  city.fight.punch();
  assert.ok(until(() => city.fight.foe === foe && city.people.mood(foe.id), 120), "no foe with a mood");
  assert.ok(!over(signsDrawn(), foe), "a sign over the foe");
  // Everybody in a mood: nobody drowning has a sign, and as cars fill the batch the signs go, one by one.
  const { mood } = city.people;
  city.people.mood = () => "sad";
  const near = meet(false);
  near.sink = 0.5;
  assert.ok(!over(signsDrawn(), near), "a sign over the drowning");
  near.sink = 0;
  for (const pose of [POSE.GUARD, POSE.PUNCH, POSE.HURT]) { near.pose = pose; assert.ok(!over(signsDrawn(), near), `a sign over a fighter's face, pose ${pose}`); }
  near.pose = POSE.NONE;
  const other = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).find((q) => q !== near && q !== foe && q.pose === POSE.NONE && !q.sink && q.move < 2); // whoever else is about may be out of the picture
  citizens.hold(other); other.x = near.x - 60; other.y = near.y;
  assert.ok(signsDrawn().length >= 2);
  const { cars, update } = city.traffic, n = cars.length, counts = [];
  city.traffic.update = noop;
  try {
    // Again when a light turns, or a bird leaves the picture, in that very frame: they share the batch, and make room for more than one.
    for (let tries = 0; tries < 6 && counts.at(-1) !== 1; tries++) {
      cars.length = n;
      for (let i = 0; i < 200; i++) cars.push({ ...cars[0], placed: true, x: -5000, y: -5000, speed: 0 });
      assert.equal(signsDrawn().length, 0, "signs outside the budget");
      do { cars.pop(); counts.push(signsDrawn().length); } while (cars.length > n && !counts.at(-1));
    }
    assert.equal(counts.at(-1), 1, "signs outside the budget");
  } finally {
    cars.length = n;
    city.traffic.update = update;
    city.people.mood = mood;
  }
});

test("what the fight does reaches their memory by way of main.js, a car's blow by nobody", () => {
  here();
  const told = [], { tell } = city.people;
  city.people.tell = (what, p, by) => { told.push([what, p?.id, by]); tell(what, p, by); };
  // A calm person in the street, under a car: nobody's doing.
  city.fight.reset();
  step(240); // whoever he has just hit would be his doing
  const p = somebody(), { id } = p, car = city.traffic.cars[0], { update } = city.traffic, inStreet = citizens.inStreet;
  let open = onlyThese(p);
  city.traffic.update = noop;
  citizens.inStreet = (q) => q === p;
  put(p.x + 200, p.y);
  Object.assign(car, { placed: true, x: p.x, y: p.y, speed: 100, hx: 1, hy: 0 });
  step();
  Object.assign(car, { placed: false, x: -1e9, y: -1e9, speed: 0 });
  city.traffic.update = update;
  citizens.inStreet = inStreet;
  open();
  assert.deepEqual(told.find((t) => t[0] === "run_over" && t[1] === id), ["run_over", id, null]);

  const foe = meet(true);
  open = onlyThese(foe);
  city.fight.punch();
  assert.ok(until(() => city.fight.foe === foe, 120));
  const text = city.people.facts(foe.id);
  assert.match(text, /peleando con Kino|fighting Kino/i, text);
  health.hit(health.value - 5, true);
  step(70);
  told.length = 0; // somebody angry may have beaten him before
  assert.equal(__g.hitKino(9), true);
  assert.deepEqual(told.find((t) => t[0] === "beat_kino")?.slice(0, 2), ["beat_kino", foe.id]);
  assert.ok(until(() => health.phase === "alive", 200));
  open();
  city.people.tell = tell;
});

// A scene for these alone: everybody else goes and nobody comes, until what is returned is called. Whoever passes by may be angry, too, or in the way.
function onlyThese(...stay) {
  const { presence, cast } = city, { update, fills, fill } = presence, { update: summons } = cast;
  const { yards } = city, out = { update: yards.update, fill: yards.fill };
  yards.update = yards.fill = noop; // nor out into a patio
  presence.update = presence.fill = noop; presence.fills = () => false; cast.update = () => null; // whom a mission needs would be back at once
  for (let i = 0; i < citizens.count; i++) if (!stay.includes(citizens.at(i))) citizens.leave(citizens.at(i));
  step(2);
  assert.equal(citizens.count, stay.length, "somebody else is about");
  return () => { assert.ok(citizens.count <= stay.length, "somebody came"); Object.assign(presence, { update, fills, fill }); Object.assign(yards, out); cast.update = summons; };
}

// Who stands and fights, free to walk, with nothing to remember, the nearest first: those far off may leave the streets.
const away = (p) => Math.hypot(p.x - centre().x, p.y - centre().y);
const braves = () => Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).filter((p) => !p.yard && limitOf(p.id, 1) !== 100 && !p.sink && !(p.out > 0) && p.move !== 6 && p !== city.fight.foe && !memory.of(p.id).length).sort((a, b) => away(a) - away(b));
const free = (p, x, y) => { citizens.hold(p); p.x = x; p.y = y; p.energy = 100; citizens.release(p); p.wait = 2000; };
const alone = (p) => citizens.settled(p, { x: -99, y: -99 });
// Kino goes to the end of a row of four cells of wide sidewalk, away from water and crosswalks, with `n` of those about: the nth
// such place of the map. Returns the middle of its first cell.
let rowsUsed = 0;
function wideSidewalk(n) {
  city.fight.reset();
  for (let i = 0, found = 0; i < 4000; i++) {
    // All over the map, in the same order every time.
    const c = 3 + (i * 37) % (city.cols - 8), r = 3 + (i * 61) % (city.rows - 6), x = c * 32 + 16, y = r * 32 + 16, probe = citizens.at(0);
    if (![0, 1, 2, 3].every((k) => { free(probe, x + k * 32, y); return alone(probe); })) continue;
    if (found++ < rowsUsed) continue;
    rowsUsed = found;
    put(x + 96, y);
    step(60); // those of the last place are gone
    if (until(() => braves().length >= n, 400)) return { x, y };
  }
  assert.fail("no wide sidewalk with somebody brave about");
}

test("two who are angry fight: it is heard, one is out for half a minute, and both remember it", () => {
  here();
  const { ambulance } = city, rescue = ambulance.update;
  ambulance.update = () => {}; // none comes: they get up by themselves
  const at = wideSidewalk(3), [p, ...others] = braves(), q = others.find((o) => !city.people.kin(p.id, o.id)); // two who are married never do
  citizens.hold(p); citizens.hold(q);
  const open = onlyThese(p, q);
  for (const o of [p, q]) memory.note(o.id, "hit", "x", 3999); // by somebody who is not here: Kino is nothing to them
  assert.ok(until(() => city.people.mood(p.id) === "angry" && city.people.mood(q.id) === "angry", 120));
  step(1900); // the brawl of somebody who has gone, if there was one: half a minute until the next
  assert.ok(until(() => { free(p, at.x, at.y); free(q, at.x + 32, at.y); return citizens.settled(p, q) && citizens.settled(q, p); }), "somebody in the way");
  const played = [], { sfx } = __g, { play } = sfx, scared = [], { update } = city.pigeons;
  sfx.play = (name, place) => { if (place && !name.startsWith("pass")) played.push(name); };
  city.pigeons.update = (dt, k, scares, area) => { scared.push(...scares.map((e) => e.type)); update(dt, k, scares, area); };
  const { who, kin } = city.people, asked = new Set(), pairs = [];
  city.people.kin = (a, b) => (pairs.push(a, b), kin(a, b));
  city.people.who = (id) => (asked.add(id), who(id));
  const { brawls } = city, given = brawls.update;
  let where = null;
  brawls.update = (dt, k, seen) => { where = { ...seen }; given(dt, k, seen); };
  step();
  brawls.update = given;
  const { cam } = __g; // what the camera shows and 48 u more, not all the ground where people live
  assert.ok(Math.abs(where.w - cam.w - 96) < 2 && Math.abs(where.x - cam.x + cam.w / 2 + 48) < 2 && Math.abs(where.y - cam.y + cam.h / 2 + 48) < 2, JSON.stringify([where, cam]));
  assert.ok(until(() => p.by === "brawl" && q.by === "brawl", 200), "they do not fight");
  city.people.who = who; city.people.kin = kin;
  assert.ok(pairs.includes(p.id) && pairs.includes(q.id), "nobody asks whether they are married");
  assert.ok(asked.has(p.id) && asked.has(q.id), "their nerve is not asked");
  const says = (o) => city.people.facts(o.id);
  assert.match(says(p), new RegExp(`(peleando con|fighting with) ${who(q.id).first}`, "i"));
  assert.ok(until(() => p.out > 0 || q.out > 0, 800), "nobody falls");
  // A blow that is stopped: heard as a thud, and the birds stay.
  const heard = played.splice(0);
  city.brawls = { update() {}, count: 1, events: [{ type: "guard", ...centre(), dx: 0, dy: 0 }] };
  step();
  city.brawls = brawls;
  const thud = played.splice(0);
  assert.deepEqual([thud.includes("bump"), scared.includes("guard")], [true, false], thud.join());
  sfx.play = play; city.pigeons.update = update;
  assert.ok(heard.filter((n) => n === "punch").length > 2 && heard.includes("kick"), heard.join());
  assert.ok(scared.includes("blow") && scared.includes("down"), "the birds hear nothing");
  const [up, down] = p.out > 0 ? [q, p] : [p, q], of = (o, by) => memory.of(o.id).filter((e) => e.by === by.id).map((e) => e.what);
  assert.deepEqual([of(down, up), of(up, down)], [["lost_to_kino", "hit"], ["beat_kino"]]);
  assert.ok(until(() => city.people.mood(down.id) === "scared", 120));
  assert.ok(!over(signsDrawn(), down), "a sign over who is out");
  assert.match(says(down), /inconsciente|unconscious/i);
  const { x, y } = down, id = down.id, from = clock.ms;
  assert.ok(Math.hypot(x - at.x, y - at.y) < 60);
  until(() => down.pose !== 4, 2400);
  assert.ok(down.id === id && Math.abs(clock.ms - from - 30000) < 2600, `${clock.ms - from} ms on the floor`);
  assert.ok(until(() => !citizens.held(down), 80), "does not get up");
  open();
  ambulance.update = rescue;
});

test("who is angry with him comes for him, with the sign over their head, and the fight is on; not who is angry with another", () => {
  here();
  const at = wideSidewalk(2), two = braves().slice(0, 2);
  for (const p of two) citizens.hold(p);
  const open = onlyThese(...two);
  const chasing = (by) => {
    const p = two.pop();
    memory.note(p.id, "hit", "x", by);
    assert.ok(until(() => city.people.mood(p.id) === "angry", 120));
    let went = false;
    for (let n = 0; n < 12 && !went; n++) {
      // Three cells to his left.
      assert.ok(until(() => { free(p, at.x, at.y); return alone(p); }), "somebody in the way");
      p.dir = 2;
      step(3);
      went = p.after > 0;
      if (!went) city.fight.update(0, { x: -9000, y: -9000, vx: 0, vy: 0, alive: true }); // they part, to meet again
    }
    if (!went) p.x = 1e6; // out of the streets, with their anger: they would fight in the way of the next one
    return went && p;
  };
  assert.equal(chasing(3999), false, "after him for what somebody else did");
  const p = chasing("kino");
  assert.ok(p, "never comes");
  assert.ok(over(signsDrawn(), p), "no sign");
  assert.match(city.people.facts(p.id), /persiguiendo a Kino|going after Kino/i);
  assert.ok(until(() => city.fight.foe === p, 500), "never gets to him");
  city.fight.reset();
  open();
});

test("the card closes when they are gone, out of sight or on leaving, and a tap on nobody opens nothing", () => {
  here();
  const open = () => { const p = faceOff(-60, 0); tap(p); step(2); assert.equal(card.id, p.id); return p; };
  let p = open();
  const { find } = city.people;
  city.people.find = () => null;
  step(2);
  city.people.find = find;
  assert.equal(card.id, -1, "gone, and the card stays");
  p = open();
  city.people.find = (id) => ({ ...find(id), x: find(id).x + 2000 });
  step(2);
  city.people.find = find;
  assert.equal(card.id, -1, "out of sight, and the card stays");
  step(150);
  // A point of the right half that is well away from everybody.
  const on = (p) => toView(p.x, p.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 });
  let spot = null;
  for (let x = 340; x < 560 && !spot; x += 20) for (let y = 60; y < 260 && !spot; y += 20) {
    if (Array.from({ length: citizens.count }, (_, i) => on(citizens.at(i))).every((v) => Math.hypot(v.x - x, v.y - y) > 40)) spot = { x, y };
  }
  assert.equal(card.id, -1);
  tapAt(spot.x, spot.y);
  step(2);
  assert.equal(card.id, -1, "a tap on nobody opens a card");
  p = open();
  toStreets();
  assert.equal(card.id, -1, "left, and the card stays");
});

test("?hour keeps nothing, and a storage that never answers is not waited for", async () => {
  await new Promise((r) => setTimeout(r, 5));
  globalThis.location.search = "?autostart&hour=21";
  writes.length = 0;
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  assert.equal(clock.hour | 0, 21);
  const before = clock.ms;
  step(60);
  assert.ok(Math.abs(clock.ms - before - 1000) < 40, "the clock does not run as time does");
  meet(false);
  city.fight.punch();
  step(700);
  for (const f of paused) f();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(writes, []);
  globalThis.location.search = "?autostart";
  // What the start asks to wait is looked at, not how long this machine takes over it.
  hung = true;
  const later = globalThis.setTimeout, asked = [];
  globalThis.setTimeout = (f, ms, ...a) => { asked.push(ms); return later(f, ms, ...a); };
  ({ city } = await open());
  globalThis.setTimeout = later;
  hung = false;
  assert.ok(unanswered.length > 0 && Math.max(...asked) <= 2000, `waits ${Math.max(...asked)} ms`);
  unanswered.length = 0;
});

test("a drowning that could not be written is written when the page is hidden", async () => {
  ({ city, health, stick, clock, memory, card } = await open()); // the last page never read what was kept
  here();
  about();
  const settle = () => new Promise((r) => setTimeout(r, 5)), before = JSON.parse(store.get("ciudad.gone"));
  let p = null;
  for (let i = 0; i < citizens.count && !p; i++) if (!before.includes(citizens.at(i).id)) p = citizens.at(i);
  broken = true;
  city.people.tell("drowned", p);
  await settle();
  broken = false;
  for (const f of paused) f();
  await settle();
  assert.ok(JSON.parse(store.get("ciudad.gone")).includes(p.id));
  for (const f of resumed) f();
});

// The fist button, pressed where it is drawn (bottom right of a 915x412 page).
const punchButton = () => tapAt(__g.view.viewW - 46, __g.view.viewH - 46);

test("a robbery: the bills beside who lies unconscious are taken by themselves, once, remembered and saved", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  city.fight.reset();
  const p = faceOff(-60, 0), { money } = city.people, { sfx } = __g, { play } = sfx, heard = [];
  memory.note(p.id, "lost_to_kino", null); // as fight.mjs tells it: his blows
  p.pose = 4; p.energy = 0; p.out = 30000; // POSE.DOWN, out cold
  for (let i = 0; i < city.citizens.count; i++) { const q = city.citizens.at(i); if (q !== p && q.out > 0) q.out = 1; } // whoever else lies there, knocked down by the streets, gets up: his bills alone are asked about
  const had = money.wallet.balance, carried = money.has(city.people.who(p.id));
  assert.ok(carried > 0);
  step(40); // who falls in the street, or where it is crossed, slides to the pavement: maybe to his feet
  put(p.x - 60, p.y);
  step(100); // out of his reach: the bills stay
  assert.equal(money.wallet.balance, had);
  assert.equal(city.purse.count, 1, "no bills");
  sfx.play = (name, ...a) => { heard.push(name); play.call(sfx, name, ...a); };
  written.length = 0;
  put(p.x - 20, p.y); step(20);
  sfx.play = play;
  assert.equal(money.wallet.balance, had + carried);
  assert.equal(heard.filter((n) => n === "cash").length, 1);
  assert.equal(city.fight.busy, false, "it threw a punch");
  assert.ok(memory.of(p.id).some((e) => e.what === "robbed" && e.by === "kino"));
  assert.ok(written.includes(`+${pesos(carried)}`), "nothing floats");
  step(30);
  punchButton();
  step(2);
  assert.equal(city.fight.busy, true, "the fist is the fist: it punches");
  assert.equal(money.wallet.balance, had + carried, "robbed twice");
  assert.equal(city.purse.count, 0);
  assert.equal(memory.of(p.id).find((e) => e.what === "robbed").n, 1);
  for (const f of paused) f();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(JSON.parse(store.get("ciudad.money")).balance, had + carried);
  for (const f of resumed) f();
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  assert.equal(city.people.money.wallet.balance, had + carried);
});

test("who rents says so: the tenure reaches the money", () => {
  const settled = JSON.parse(readFileSync(new URL("assets/homes.json", game)));
  const id = Number(Object.keys(settled.tenure).find((k) => typeof settled.tenure[k] === "number"));
  assert.equal(city.people.money.tenure(city.people.who(id)), "rent");
});

test("leaving writes the money even right after the last write", async () => {
  const settle = () => new Promise((r) => setTimeout(r, 5)), { wallet } = city.people.money;
  const hide = async () => { for (const f of paused) f(); await settle(); for (const f of resumed) f(); };
  wallet.earn(100);
  await hide();
  wallet.earn(100);
  await hide();
  assert.equal(JSON.parse(store.get("ciudad.money")).balance, wallet.balance);
});

test("money read late: no balance and no bills until it is, then the balance is painted", async () => {
  const kept = JSON.parse(store.get("ciudad.money")).balance;
  hung = true; // until it is told to answer
  written.length = 0;
  ({ city, health, stick, clock, memory, card } = await open());
  hung = false;
  here();
  const p = faceOff(-20, 0);
  p.pose = 4; p.energy = 0;
  step(60);
  assert.ok(written.includes("…") && !written.some((w) => String(w).startsWith("$ ")) && city.purse.count === 0, "robbed before the money was read");
  p.pose = 0; p.energy = 100; // nothing else is to change on the screen
  step(60);
  for (const answer of unanswered.splice(0)) answer();
  await new Promise((r) => setTimeout(r, 5));
  written.length = 0;
  step();
  assert.ok(written.includes(pesos(kept)), "not repainted");
});

const people = () => Array.from({ length: citizens.count }, (_, i) => citizens.at(i));
// The stick pushed a little to the right, `k` of the way.
const push = (k) => Object.assign(stick, { dx: k, dy: 0, strength: k });
// Somebody calm on the pavement, Kino beside them, and the card's button pressed.
async function talkTo(skip = [], fits = () => true) {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  city.fight.reset();
  hold(0, 0);
  await new Promise((r) => setTimeout(r, 100)); // the words of the talks are loaded behind the walk
  step(60);
  for (let round = 0; round < 60; round++, step(60)) for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i);
    if (skip.includes(p.id) || citizens.held(p) || citizens.inStreet(p) || p.pose || p.scared > 0 || p.sink || !fits(p)) continue;
    if (citizens.inStreet({ x: p.x - 24, y: p.y })) continue; // where he is put: a car would run him over
    const s = city.presence.lives.get(p.id)?.s, own = city.presence.time(p.id);
    if (s && own !== null && s.to - own < 10000) continue; // about to get where they go, or in by a door: gone in the middle of the talk
    put(p.x - 24, p.y);
    step(1);
    if (!__g.talking.can(p.id)) continue;
    talkButton = null;
    tap(p);
    step(2);
    if (card.id !== p.id || !talkButton) continue;
    tapAt(talkButton.x + talkButton.w / 2, talkButton.y + talkButton.h / 2);
    step(2);
    assert.equal(__g.talking.on, true, "the button does not start a talk");
    assert.equal(card.id, -1, "the card stays");
    return p;
  }
  assert.fail("nobody to talk to");
}
const settle = () => new Promise((r) => setTimeout(r, 5));
// Frames until the options show, the line completed by a tap.
async function options() {
  for (let i = 0; i < 40 && __g.talking.on && !__g.talking.buttons.length; i++) {
    tapAt(__g.view.viewW / 2, __g.view.viewH - 30);
    await settle();
    step(20);
  }
  return __g.talking.buttons;
}
const press = (b) => { tapAt(b.x + b.w / 2, b.y + 4); step(2); };

test("a whole talk with ClaudIA at hand and never asked: the city's clock and Kino stand, and it is remembered after a reload", async () => {
  const asked = [];
  kino.plugins = { call: async (alias, call) => { asked.push(`${alias} ${call}`); throw new Error("no"); } };
  const p = await talkTo();
  step(20); // the push of a blow he took just before is over
  const at = clock.ms, stood = centre();
  assert.equal(citizens.held(p), true);
  const quad = __g.gl.quad, signs = [];
  __g.gl.quad = (...a) => { if (a[5] === MOODS.talking.x / 64 && a[6] === MOODS.talking.y / 64) signs.push(a); quad(...a); };
  step();
  __g.gl.quad = quad;
  assert.ok(signs.length === 1 && Math.abs(signs[0][0] - p.x) < 1, "no talking sign");
  punchButton();
  push(0.4); // above the stick's dead zone, not yet walking away
  step(60);
  hold(0, 0);
  assert.equal(__g.talking.on, true);
  assert.ok(toView(stood.x, stood.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 }).y < __g.view.viewH * 0.4, "the picture does not go up");
  tap(p);
  step(2);
  assert.equal(card.id, -1, "a card over the talk");
  assert.equal(clock.ms, at, "the clock runs while they talk");
  assert.equal(city.fight.busy, false, "the fist does not rest");
  assert.deepEqual(centre(), stood);
  let taken = 0;
  for (; __g.talking.on && taken < 20; taken++) {
    const list = await options();
    if (!list.length) break;
    press(list[0]);
  }
  for (let i = 0; i < 40 && __g.talking.on; i++) step(60);
  assert.equal(__g.talking.on, false, "never ends");
  assert.ok(taken >= 2, `${taken}`);
  assert.equal(citizens.held(p), false, "still held");
  assert.ok(memory.of(p.id).some((e) => e.what === "talked"), "not remembered");
  for (const f of paused) f();
  await settle();
  ({ city, health, stick, clock, memory, card } = await open());
  assert.ok(memory.records(p.id).some((e) => e.what === "talked" && e.about.topics.length), "forgotten after a reload");
  delete kino.plugins;
  assert.ok(asked.length && asked.every((call) => call === "claudia discover"), `only the films are asked for: ${asked}`);
});

test("a talk with somebody on their way: it is about the moment of the day they live, which waits with the clock, and then they go on", async () => {
  const p = await talkTo([], (q) => q.way && city.presence.time(q.id) !== null && city.presence.time(q.id) <= clock.ms && city.presence.lives.get(q.id).s.start), { presence, routines } = city;
  const r = presence.lives.get(p.id), stage = r.s, own = presence.time(p.id), at = clock.ms, asked = [], { stageAt } = routines;
  assert.ok(own <= at);
  routines.stageAt = (who, ms) => { asked.push([who.id, ms]); return stageAt(who, ms); };
  for (let k = 0; __g.talking.on && k < 20; k++) {
    const list = await options();
    if (!list.length) break;
    press(list[0]);
  }
  for (let i = 0; i < 40 && __g.talking.on; i++) step(60);
  assert.equal(__g.talking.on, false);
  assert.ok(asked.filter(([id]) => id === p.id).some(([, ms]) => ms === own), "the talk knows nothing of their day");
  assert.ok(presence.time(p.id) - own < 1000 && clock.ms - at < 3000 && r.s === stage, "their day went on without them");
  const from = { x: p.x, y: p.y };
  assert.ok(until(() => p.id !== r.id || Math.hypot(p.x - from.x, p.y - from.y) > 40, 1500), "stands there still");
  assert.ok(p.id !== r.id || r.p === p, "nobody's any more");
});

test("somebody walking by who is tapped waits for him to press the button", async () => {
  await talkTo([], (q) => q.move === 1);
  __g.talking.stop();
  const by = (q) => q.move === 1 && !q.pose && !citizens.inStreet(q) && !(q.wary > 0) && !(q.scared > 0) && !__g.memory.of(q.id).length; // not somebody he has hit before: they would fight him
  assert.ok(until(() => people().some(by), 1500));
  const p = people().find(by);
  put(p.x - 24, p.y);
  step(1);
  tap(p);
  step(90); // he takes his time
  assert.equal(card.id, p.id);
  assert.ok(__g.talking.can(p.id), `${Math.hypot(p.x - centre().x, p.y - centre().y)} away`);
  step(300);
  card.hide();
  const from = { x: p.x, y: p.y };
  assert.ok(until(() => p.id === -1 || p.curb >= 0 || Math.hypot(p.x - from.x, p.y - from.y) > 30, 1200), "waits for ever"); // at a kerb they wait to cross
});

test("while they talk both are over the box, level with it from any side, and the eye stays above them; the card knows where Kino is", async () => {
  const cameras = [], places = [];
  for (const south of [true, false]) {
    const p = await talkTo(), { gl } = __g;
    __g.talking.stop();
    put(p.x, p.y + (south ? -30 : 30));
    citizens.release(p);
    const place = card.place;
    card.place = (...a) => { places.push([a, toView(centre().x, centre().y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 })]); place.apply(card, a); };
    step(1);
    tap(p);
    step(3);
    card.place = place;
    if (!__g.talking.can(p.id)) continue;
    __g.talking.start(p.id);
    if (!__g.talking.on) continue;
    await options();
    const set = gl.setCamera;
    gl.setCamera = (...a) => { cameras.push(a); set.apply(gl, a); };
    step(90);
    const k = centre(), at = (y) => toView(k.x, y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 }).y, middle = (at(k.y) + at(p.y)) / 2, up = cameras.at(-1)[4];
    assert.ok(Math.abs(middle - __g.view.viewH * (0.5 - __g.talking.lift)) < 3, `the middle of the two is at ${middle.toFixed(0)}`);
    assert.ok(up > 0.08 * __g.cam.h && Math.abs(cameras.at(-1)[1] - up - k.y) < 1, `the eye is ${(cameras.at(-1)[1] - up - k.y).toFixed(0)} from him`);
    __g.talking.stop();
    step(120);
    assert.ok(Math.abs(cameras.at(-1)[4]) < 1, "and comes down again");
    gl.setCamera = set;
  }
  assert.ok(cameras.length > 100, "no talk");
  assert.ok(places.length && places.every(([a, k]) => Math.abs(a[3] - k.x) < 3 && Math.abs(a[4] - k.y) < 3), "the card is not told where he is");
});

test("leaving in the middle: a pull of the stick, a blow and a hidden page all close it", async () => {
  const ways = [() => { hold(1, 0); step(3); hold(0, 0); }, () => { health.hit(5, true); step(2); }, () => { for (const f of paused) f(); step(1); for (const f of resumed) f(); }];
  for (const [n, way] of ways.entries()) {
    const p = await talkTo([], (q) => !__g.memory.of(q.id).length); // not somebody he has hit before: they cut a talk short
    press((await options())[0]);
    await settle();
    step(2);
    way();
    assert.equal(__g.talking.on, false, `way ${n}`);
    assert.equal(citizens.held(p), false, `way ${n}: still held`);
    assert.ok(memory.of(p.id).some((e) => e.what === "talked" || e.what === "apologised"), `way ${n}: not kept`); // the first thing to say may be sorry
  }
});

test("the back key leaves the talk and nothing else", async () => {
  const p = await talkTo();
  listeners.input({ type: "down", key: "b" });
  step(2);
  assert.equal(__g.talking.on, false);
  assert.equal(citizens.held(p), false);
  const at = clock.ms, stood = centre();
  push(0.4);
  step(30);
  hold(0, 0);
  assert.ok(clock.ms > at, "left for the title");
  assert.notDeepEqual(centre(), stood, "that push never moved him");
});

test("the city is lit for the hour of the clock", () => {
  const { draw } = city.night;
  let hour;
  city.night.draw = (...a) => { hour = a[1]; draw(...a); };
  step();
  city.night.draw = draw;
  assert.equal(hour, __g.clock.hour);
});

const DAY = 1440000, GOES = /trabaj|turno|clase|recoger|barr|recicl|work|shift|class|pick up|sweep|recycl/i;
// Everybody's day worked out at once, as nobody waits for in the game.
function knowAll() { const day = Math.floor(clock.ms / DAY); for (let k = 0; k < 4000 && !city.presence.table.ready(day); k++) city.presence.warm(clock.ms, me.x, me.y, 20000); }

test("in the morning somebody comes out of their door, goes to work and goes in; the card says so", async () => {
  store.set("ciudad.clock", JSON.stringify({ v: 1, ms: 8 * DAY + 6.6 * 3600 * 1000 / 60 })); // a Tuesday
  store.delete("ciudad.memory");
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  knowAll();
  // Whose door and whose work fit in one picture, a little later.
  let id = -1, way = null;
  const days = Object.keys(JSON.parse(readFileSync(new URL("assets/homes.json", game))).people).filter((key) => !city.people.gone(+key)) // drowned in the tests before: they have no day
    .map((key) => [key, city.routines.dayOf(city.people.who(+key), 8)]);
  // Not beside a shop: at that hour so many go in there that somebody may have to wait inside their own door for longer than is asked here.
  const shops = new Map(days.flatMap(([, day]) => day.filter((x) => x.place.kind !== "home").map((x) => [`${x.place.x},${x.place.y}`, x.place]))), quiet = (a) => [...shops.values()].every((b) => Math.hypot(a.x - b.x, a.y - b.y) > 100);
  for (const [key, day] of days) {
    const s = day.find((x, i, list) => x.what === "way" && x.for.what === "work" && x.start.kind === "home" && list[i - 1]?.inside);
    if (s && s.from > clock.ms + 15000 && s.from < clock.ms + 120000 && Math.abs(s.start.x - s.place.x) < 700 && Math.abs(s.start.y - s.place.y) < 250 && s.for.place.door && !s.with && s.place === s.for.place && (!way || s.to - s.from < way.to - way.from) && quiet(s.start)) { id = +key; way = s; }
  }
  assert.ok(way, "nobody works near home");
  let best = Infinity;
  const mx = (way.start.x + way.place.x) / 2, my = (way.start.y + way.place.y) / 2;
  for (let r = 0; r < city.rows; r++) for (let c = 0; c < city.cols; c++) { const x = c * 32 + 16, y = r * 32 + 16, d = Math.hypot(x - mx, y - my); if (d < best && city.isSidewalk(c, r)) { best = d; put(x, y); } }
  assert.ok(until(() => clock.ms >= way.from - 3000, 8000));
  // A neighbour who stops on the doorstep keeps them in, and after a while (WAIT_OUT in presence.mjs) they go unseen: who stands there hangs on
  // the traffic, so it is kept free.
  const doorstep = () => { for (let i = 0; i < city.citizens.count; i++) { const q = city.citizens.at(i); if (q.id !== id && Math.hypot(q.x - way.start.x, q.y - way.start.y) < 48) city.citizens.leave(q); } };
  assert.ok(until(() => { doorstep(); return city.people.find(id) && clock.ms >= way.from; }, 1200), "never comes out");
  const p = city.people.find(id), at = centre();
  assert.equal(p.move, 6, "not out of a door");
  assert.ok(Math.hypot(p.x - way.start.x, p.y - way.start.y) < 90);
  assert.ok(until(() => p.move !== 6, 300));
  step(30);
  memory.note(id, "talked");
  memory.records(id).find((e) => e.what === "talked").n = 7; // of many days: a stranger's card tells no errand
  const text = city.people.facts(id);
  assert.match(text, GOES, text);
  // How long they wait for the cars at a crosswalk hangs on the traffic, and then they go round by where nobody sees them: so no cars.
  const quietStreet = () => { for (const c of city.traffic.cars) if (c.placed) city.traffic.remove(c); };
  assert.ok(until(() => { quietStreet(); return !city.people.find(id); }, 120 * 60), "never gets there");
  assert.deepEqual([city.presence.where(id).inside, city.presence.where(id).stage.what], [true, "work"]);
  assert.deepEqual(centre(), at);
});

test("beaten, somebody on their way to work goes home instead, and is still at home after loading again", async () => {
  const { presence, people } = city, going = () => { for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i), s = presence.lives.get(p.id)?.s; if (s?.what === "way" && s.for.what === "work" && p.move < 2 && !p.mate) return p; } return null; };
  home();
  assert.ok(until(going, 3000), "nobody goes to work");
  const p = going(), { id } = p;
  p.energy = 1;
  citizens.knockOut(p);
  people.tell("lost_to_kino", p);
  assert.ok(until(() => { const s = presence.lives.get(id)?.s; return s && (s.what === "home" || s.for?.what === "home" || s.for?.place.kind === "home"); }, 2600), "goes to work all the same"); // once they are up again, 30 s later, if not at once
  for (const f of paused) f();
  await new Promise((r) => setTimeout(r, 5));
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  assert.equal(city.people.change(id)?.what, "hurt");
  knowAll();
  // On from there until they are at home, however far they live: some are on the bus for minutes; and never to work.
  const whose = city.people.who(id), went = [];
  let later = city.routines.stageAt(whose, clock.ms);
  for (let n = 0; n < 12 && (later.what === "way" || later.place?.kind !== "home"); n++) { went.push(`${later.what} at ${later.place?.kind ?? later.for?.place?.kind}`); assert.ok(later.what !== "work" && later.for?.what !== "work", went.join(", ")); later = city.routines.stageAt(whose, later.to); }
  assert.ok(later.place?.kind === "home" && !later.simple && later.from < clock.ms + 600000, `${went.join(", ")}, ${later.what} at ${later.place?.kind}`);
});

test("the people's batch is queued far to near, the animals among the people", () => {
  here();
  const { gl } = __g, person = gl.person, part = gl.part, update = city.pets.update, ys = [];
  const near = city.citizens.order({ x: me.x, y: me.y }).map((p) => p.y).sort((a, b) => a - b);
  const dog = { kind: "dog", coat: "golden", view: 0, frame: 0, sit: false, mirror: false, x: me.x, y: near[near.length >> 1] + 0.01 };
  city.pets.update = () => {};
  city.pets.list.length = 0; city.pets.list.push(dog); city.pets.count = 1;
  spyPeople(gl, (a) => { ys.push(a[1] + a[3] * 0.44); });
  step();
  gl.person = person; gl.part = part; city.pets.update = update;
  assert.ok(ys.length > 5 && ys.some((y) => Math.abs(y - dog.y - KINO_SIZE * 0.44) < 1e-6), `${ys.length}`);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] >= ys[i - 1] - 1e-6, `${i}`); // by their feet: the animals' pictures are smaller
});

test("a parked car is drawn where it stands, stops Kino without hurting him, and nobody walks into it", () => {
  here();
  step(150);
  const p = city.parked.list.find((q) => q.kind === "car"), box = city.parked.solids[city.parked.list.indexOf(p)], { gl } = __g, { quad } = gl, { update } = city.traffic;
  city.traffic.update = noop; // nobody drives over him meanwhile
  for (const car of city.traffic.cars) Object.assign(car, { placed: false, x: -1e9, y: -1e9 });
  put(box.x + box.w / 2, box.y - 12);
  const before = health.value;
  hold(0, 1);
  step(60);
  hold(0, 0);
  assert.ok(Math.abs(me.y + me.h + 10 * BODY - box.y) < 0.1, `stopped at ${me.y + me.h}, the car begins at ${box.y}: his feet, 9 under his box, are off it`);
  assert.ok(health.value >= before, "it hurt him");
  const drawn = [];
  gl.quad = (...a) => { drawn.push(a); quad(...a); };
  step();
  gl.quad = quad;
  city.traffic.update = update;
  assert.equal(drawn.filter((a) => a[0] === p.x && a[1] === p.y && a[2] === 2 && a[3] === p.h && a[4] === p.w && a[9] === p.angle).length, 1);
  assert.equal(city.parked.at(p.x, p.y), p);
  // somebody thrown at it stays outside
  const q = somebody(); // by the car there may be nobody about
  citizens.hold(q);
  q.x = p.x; q.y = box.y - 40;
  for (let i = 0; i < 20; i++) citizens.move(q, 0, 4);
  assert.ok(q.y > box.y - 40 && q.y <= box.y, `thrown to ${q.y}`);
  citizens.release(q);
});

test("a standing car: his blows show on it, its driver gets out and remembers, and it drives on when they are back", async () => {
  await open();
  ({ city, health, stick, clock, memory, card } = __g); ({ me, citizens, grid, dip } = city);
  const { traffic, carhits } = city, kinds = ["taxi", "sedan", "suv", "hatchback", "crossover", "sport", "convertible", "classic", "pickup", "jeep", "minivan"];
  // A car whose right side is free of walls for Kino to stand at.
  const side = (c) => ({ x: c.x - c.hy * (c.vehicle.width / 2 + 10), y: c.y + c.hx * (c.vehicle.width / 2 + 10) });
  let car;
  const fits = (c) => { const at = side(c); return c.placed && kinds.includes(c.vehicle.id) && Math.abs(c.hx * c.hy) < 0.01 && !isSolidCell(grid, Math.floor(at.x / 32), Math.floor(at.y / 32)) && !grid.buckets?.[Math.floor(at.y / 32) * grid.cols + Math.floor(at.x / 32)]; };
  assert.ok(until(() => (car = traffic.cars.find(fits)), 1200), "no car to hit");
  car.cruise = car.speed = 0;
  const own = car.vehicle;
  // Nobody in the way of his blows, the driver either (who may be out at the first one): they would take them.
  const beside = () => { const at = side(car); put(at.x, at.y); for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.hypot(p.x - at.x, p.y - at.y) < 60) aside(p); } city.fight.reset(); };
  // Out of the way of his blows, to open ground: shoved into a wall they could not walk back.
  const aside = (p) => { const to = [200, -200, 400, -400].flatMap((d) => [[d, 0], [0, d]]).find(([dx, dy]) => [1, 2, 3].includes(citizens.kindAt(p.x + dx, p.y + dy))); if (to) { p.x += to[0]; p.y += to[1]; } };
  const quads = [], quad = __g.gl.quad;
  __g.gl.quad = (...a) => { quads.push(a); quad(...a); };
  for (let n = 0; n < 6 && carhits.look(car).dents < 1; n++) {
    beside(); hold(car.hy, -car.hx); step(2); hold(0, 0); step(2);
    city.fight.punch(); step(40);
  }
  assert.ok(carhits.look(car).dents >= 1, "his blows do not reach it");
  const id = carhits.driver(car);
  assert.ok(id >= 0 && city.people.who(id).age >= 18);
  assert.ok(memory.of(id).some((e) => e.what === "car" && e.where));
  assert.ok(until(() => carhits.inCar(id) === false, 300), "nobody got out");
  quads.length = 0; step();
  const { dentedOpen: u } = own, q = quads.find((a) => a[5] === u.u0 && a[6] === u.v0);
  assert.ok(q, "not the dented one with its door open");
  assert.deepEqual([q[3], q[4]], [u.width, own.length]);
  assert.ok(Math.abs(q[0] - (car.x - car.hy * u.dx)) < 1e-6 && Math.abs(q[1] - (car.y + car.hx * u.dx)) < 1e-6, "its centre is to the left");
  assert.ok(!quads.some((a) => a[0] === car.x && a[1] === car.y), "drawn twice");
  assert.ok(carhits.look(car).door);
  __g.gl.quad = quad;
  const there = () => { let n = 0; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) n++; return n; };
  assert.equal(there(), 1);
  city.fight.reset(); put(city.spawn.c * 32 + 16, city.spawn.r * 32 + 16);
  const back = until(() => carhits.inCar(id) !== false, 3600);
  assert.ok(back, "they never came back");
  assert.equal(there(), 0);
});

test("a parked car: his blows land on it, with a star, its alarm and its dents; what has no drawing is shown another way", () => {
  const { carhits, standing, traffic } = city, quads = [], heard = [], { gl, sfx } = __g, { quad } = gl, { play } = sfx;
  for (const car of traffic.cars) if (car.placed) traffic.remove(car);
  const { update } = traffic; traffic.update = noop;
  gl.quad = (...a) => { quads.push(a); quad(...a); };
  sfx.play = (name, at) => { heard.push([name, at?.rate0]); play(name, at); };
  const p = standing.list.find((q) => q.kind === "car"), right = { x: Math.cos(p.angle), y: Math.sin(p.angle) }, off = p.h / 2 + 6;
  for (let i = 0; i < citizens.count; i++) citizens.at(i).x += 3000; // nobody within reach
  let star = false;
  for (const side of [1, -1]) for (let n = 0; n < 6 && !carhits.look(p).dents; n++) {
    put(p.x + side * right.x * off, p.y + side * right.y * off); hold(-side * right.x, -side * right.y); step(2); hold(0, 0); step(2);
    city.fight.punch(); quads.length = 0; step(40);
    star ||= quads.some((a) => a[5] === EFFECTS.star.u0 && a[3] === EFFECTS.star.w);
  }
  assert.ok(carhits.look(p).dents && star, "his blows do not reach it");
  assert.ok(heard.some(([name, rate]) => name === "horn-car" && rate > 1), "no alarm");
  quads.length = 0; step();
  assert.ok(quads.some((a) => a[0] === p.x && a[1] === p.y && a[5] === p.vehicle.dented.u0), "no dents drawn");
  // One of each that has fewer drawings, as carhits would describe them.
  const { look } = carhits, of = (id, l) => { const car = traffic.cars.find((c) => c.vehicle.id === id); Object.assign(car, { placed: true, x: me.x, y: me.y + 60, hx: 1, hy: 0, angle: Math.PI / 2 }); carhits.look = (c) => (c === car ? l : look(c)); quads.length = 0; step(); Object.assign(car, { placed: false, x: -1e9, y: -1e9 }); return quads; };
  const v = (id) => VEHICLES.find((o) => o.id === id), whole = { dents: 0, smoke: 0, door: false, fallen: false };
  const bus = of("buseta", { ...whole, dents: 1, door: true });
  assert.ok(bus.some((a) => a[5] === v("buseta").u0 && a[10] < 1) && bus.some((a) => a[3] === 3 && a[4] === 14), "the small bus shows neither dents nor door");
  const { fallen, zoom } = v("motorbike"), bike = of("motorbike", { ...whole, door: true, fallen: true }).find((a) => a[5] === fallen.u0);
  assert.deepEqual([bike[3], bike[4]], [fallen.width * zoom, fallen.length * zoom]);
  assert.ok(Math.abs(bike[9] - (Math.PI / 2 - 1.07)) < 0.01, "the drawing leans: turned back");
  assert.ok(!of("motorbike", { ...whole, door: true }).some((a) => a[3] === 3 && a[4] === 14), "a door beside a motorbike");
  assert.ok(of("taxi", { ...whole, smoke: 2 }).some((a) => a[5] === EFFECTS.smokeBig.u0));
  carhits.look = look; gl.quad = quad; sfx.play = play; traffic.update = update;
});

test("TransmiKino: from the platform onto a bus, the next stop, off again; then at once to the other end", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  step(150);
  const { ride, transit } = city, { wallet } = city.people.money, at = transit.stops.find((s) => s.name === "Calle 16"), { gl, view } = __g;
  wallet.earn(10000);
  const had = wallet.balance, x = view.viewW - 46, travelY = view.viewH - 46 - 76;
  // How many times Kino is drawn in a frame, and whether the joystick moves him.
  const shows = () => { const { hero } = gl; let n = 0; gl.hero = (...a) => { n++; hero(...a); }; step(); gl.hero = hero; return n; };
  const pushed = () => { const { x, y } = centre(); hold(0, 1); step(3); hold(0, 0); return Math.hypot(centre().x - x, centre().y - y); };
  const traffic = () => city.traffic.cars.some((c) => c.placed && Math.hypot(c.x - centre().x, c.y - centre().y) < 1200);
  health.hit(1, true); step(130); // a while without blinking
  assert.ok(until(() => !health.invulnerable, 300));
  put(at.x, at.y);
  step(2);
  assert.ok(written.includes("Fast travel") && shows() === 1);
  assert.ok(until(() => transit.openAt(at, 0) ?? transit.openAt(at, 1), 9000), "no bus comes");
  step();
  const up = transit.openAt(at, 0), rideY = travelY - (up ? 152 : 76), way = transit.terminal(up ?? transit.openAt(at, 1)).name;
  assert.ok(written.includes(`To ${way} · $3.500`));
  tapAt(x, rideY);
  step(2);
  const bus = transit.buses.find((b) => b.x === centre().x && b.y === centre().y);
  assert.ok(ride.aboard && bus && wallet.balance === had - 3500 && shows() === 0 && obstacleNow() === null);
  assert.ok(Math.hypot(__g.cam.x - at.x, __g.cam.y - at.y) < 40, "the camera jumps to the bus");
  const whole = health.value;
  assert.ok(until(() => !bus.doors, 3000)); // they stay open while its light is red
  const next = bus.next;
  step(60);
  tapAt(x, view.viewH - 46); // no fist on a bus
  tapAt(x, travelY); // he gets off at the next one: the button is over the fist
  hold(1, 0);
  step(120);
  hold(0, 0);
  assert.deepEqual([centre().x, city.fight.busy], [bus.x, false]);
  toStreets(); // to the title and back, on the bus
  const left = clock.ms;
  step(60);
  assert.equal(clock.ms, left);
  tapAtWalk();
  assert.ok(until(() => clock.ms > left, 120));
  for (const f of paused) f();
  step(30);
  for (const f of resumed) f();
  step(2);
  assert.ok(ride.aboard && Math.abs(__g.cam.x - bus.x) < 5 && __g.cam.w > 0 && traffic(), "the city does not come along");
  assert.ok(until(() => !ride.aboard, 9000), "never got off");
  assert.ok(bus.next === next && bus.doors && centre().x > next.wait.x && centre().x < next.wait.x + next.wait.w && Math.abs(centre().y - next.y) < 16);
  assert.ok(shows() === 1 && obstacleNow() === me && health.value >= whole && wallet.balance === had - 3500);

  // Fast travel, with a thumb on the stick: he does not walk while he chooses.
  const { stops } = transit.lines[0], far = Math.abs(stops[0].x - at.x) > Math.abs(stops.at(-1).x - at.x) ? 0 : stops.length - 1, before = clock.ms;
  tapAt(x, travelY);
  step(2);
  assert.ok(written.includes("You are here") && pushed() === 0);
  tapAt(view.viewW / 2, view.viewH / 2 - 4 * 44 + 44 * (far + 1.5));
  // The streets are filled once, after the jump of the clock and at the new place, and nothing has shown of it yet.
  const { fill } = citizens, fills = [];
  citizens.fill = (area) => { fills.push([clock.ms - before, Math.abs(centre().x - stops[far].x) < 8 * 32, area.x < centre().x && area.x + area.w > centre().x]); fill(area); };
  assert.ok(until(() => !ride.busy, 60));
  citizens.fill = fill;
  assert.ok(fills.length === 1 && fills[0][0] > 40000 && fills[0][1] && fills[0][2], `${fills}`);
  assert.ok(clock.ms - before < 41000 && wallet.balance === had - 7000);
  step(30);
  assert.ok(Math.abs(centre().y - stops[far].y) < 16 && Math.abs(centre().x - stops[far].x) < 8 * 32 && Math.abs(__g.cam.x - centre().x) < 700);
  assert.ok(traffic(), "an empty city there");
  for (let i = 0; i < citizens.count; i++) assert.ok(Math.hypot(citizens.at(i).x - centre().x, citizens.at(i).y - centre().y) > 8, "in somebody");
  assert.ok(pushed() > 0, "he cannot walk away");

  // From one station to the next, so near that some are in the streets of both: all of them where the new hour puts them, none twice.
  const { presence } = city, on = (name) => stops.find((s) => s.name === name);
  let met = 0;
  put(on("Calle 13").x, on("Calle 13").y);
  step(60);
  for (const name of ["Policía Central", "Calle 13", "Calle 11", "Calle 13"]) {
    let people = null;
    const was = clock.ms;
    tapAt(x, travelY);
    step(2);
    tapAt(view.viewW / 2, view.viewH / 2 - 4 * 44 + 44 * (stops.indexOf(on(name)) + 1.5));
    citizens.fill = (area) => { fill(area); people = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).map((p) => ({ id: p.id, real: p.real, life: { ...presence.lives.get(p.id) } })); };
    assert.ok(until(() => !ride.busy && people, 60));
    citizens.fill = fill;
    assert.ok(clock.ms - was > 5000 && new Set(people.map((p) => p.id)).size === people.length, "somebody twice");
    for (const { id, real, life } of people) if (real) {
      met++;
      assert.ok(!life.stray && !life.s.inside && Math.abs(clock.ms - life.at) < 5000, `${id} is ${clock.ms - life.at} ms late, at ${life.s.what}`);
    }
    step(30);
  }
  assert.ok(met > 5, `${met} people in four places`);
});

test("beside a TransmiKino in the street he says that he has to go to a station; once; on a platform, not", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { transit, ride } = city, { voices } = __g, { say } = voices, said = [];
  voices.say = (text, ...a) => { if (/station|\$ ?3\.500/.test(text)) said.push(text); return say.call(voices, text, ...a); };
  step(150);
  const far = () => transit.buses.find((b) => b.placed && transit.stops.every((s) => Math.hypot(b.x - s.x, b.y - s.y) > 600));
  let bus = far();
  assert.ok(bus, "every bus is at a station");
  // So far from its side, wherever it goes.
  const beside = (far, frames) => { for (let i = 0; i < frames; i++) { health.heal(health.max); put(bus.x - bus.hy * (bus.vehicle.width / 2 + far), bus.y + bus.hx * (bus.vehicle.width / 2 + far)); step(); } };
  beside(60, 5);
  assert.deepEqual(said, [], "from too far");
  beside(20, 5);
  assert.deepEqual(said, ["I have to go to a station to get on."]);
  written.length = 0; beside(20, 3);
  assert.ok(written.includes(said[0]), "no bubble over his head");
  beside(20, 1500);
  assert.equal(said.length, 1, "again without having gone away");
  beside(200, 3); bus = bus.placed ? bus : far(); beside(20, 3); // it may have ended its way meanwhile
  assert.equal(said.length, 2);
  assert.notEqual(said[1], said[0]);
  beside(200, 3); beside(20, 60);
  assert.equal(said.length, 2, "twice in 20 s");
  beside(200, 1300);
  const platform = Object.getOwnPropertyDescriptor(ride, "platform");
  Object.defineProperty(ride, "platform", { configurable: true, get: () => true });
  beside(20, 30);
  assert.equal(said.length, 2, "on a platform");
  Object.defineProperty(ride, "platform", platform ?? { configurable: true, get: () => false });
  voices.say = say;
});

test("TransmiKino and the talks: nobody to talk to from a bus or on the way, no ride buttons in a talk, and at once from a talk to the other end", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  await new Promise((r) => setTimeout(r, 100));
  step(150);
  const { ride, transit, presence } = city, { wallet } = city.people.money, { view, talking } = __g, x = view.viewW - 46, travelY = view.viewH - 46 - 76, at = transit.stops.find((s) => s.name === "Calle 16");
  wallet.earn(20000);
  // Somebody calm beside him, wherever he is: brought there.
  const beside = () => {
    const p = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).find((q) => q.move < 2 && !q.pose && !(q.wary > 0) && !(q.scared > 0));
    if (!p) return null;
    citizens.hold(p, "x");
    p.x = Math.floor(centre().x / 32) * 32 + 48; p.y = Math.floor(centre().y / 32) * 32 + 16;
    citizens.release(p);
    return p;
  };
  const p = beside();
  assert.ok(p);
  put(at.x, at.y); beside(); step(2);
  const q = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).find((o) => talking.can(o.id));
  assert.ok(q, "nobody on the platform");
  talking.start(q.id);
  assert.ok(talking.on);
  written.length = 0; step(90);
  assert.ok(!written.some((s) => /Fast travel|^To /.test(s)), "ride buttons over the talk");
  tapAt(x, travelY); step(2);
  assert.ok(talking.on && !ride.busy);
  talking.stop();
  assert.equal(citizens.held(q), false);

  // Straight on to the other end: the clock jumps, nobody is held there, and there he can talk again.
  const id = q.id, { stops } = transit.lines[0], far = Math.abs(stops[0].x - at.x) > Math.abs(stops.at(-1).x - at.x) ? 0 : stops.length - 1, before = clock.ms;
  step(2);
  tapAt(x, travelY); step(2);
  assert.ok(ride.busy && !talking.can(id), "talks while he chooses");
  talking.start(id);
  assert.equal(talking.on, false);
  tapAt(view.viewW / 2, view.viewH / 2 - 4 * 44 + 44 * (far + 1.5));
  let away = 0;
  assert.ok(until(() => { if (ride.away) { away++; assert.ok(!Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).some((o) => talking.can(o.id))); } return away && !ride.busy; }, 60));
  assert.ok(clock.ms - before > 20000);
  step(60);
  for (let i = 0; i < citizens.count; i++) assert.ok(citizens.at(i).by !== "talk", "held since the other end");
  assert.ok(presence.time(id) === null || Math.abs(presence.time(id) - clock.ms) < 60000, "lives before the jump");

  // Aboard: whoever stands on the platform as he passes is not to be talked to.
  assert.ok(until(() => transit.openAt(stops[far], 0) ?? transit.openAt(stops[far], 1), 9000), "no bus comes");
  step();
  tapAt(x, travelY - (transit.openAt(stops[far], 0) ? 152 : 76)); step(2);
  assert.ok(ride.aboard);
  assert.ok(!Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).some((o) => talking.can(o.id)));
  written.length = 0; step(5);
  ride.close();
});

// What the cars were last told to brake for.
function obstacleNow() {
  const { traffic } = city, set = traffic.setObstacle;
  let last;
  traffic.setObstacle = (o) => { last = o; set.call(traffic, o); };
  step();
  traffic.setObstacle = set;
  return last;
}
// "Sobrevivir": the first OK on a title may only bring its button; 400 ms later it takes a press.
const tapAtWalk = () => { listeners.input({ type: "down", key: "ok" }); shell.later(400); listeners.input({ type: "down", key: "ok" }); };

test("at the wheel (?drive): the stick drives, the camera goes higher and ahead, he is out of everybody's way, and nobody appears or vanishes on the screen", async () => {
  location.search = "?autostart&drive=taxi&at=60,228"; // Carrera 30, eastwards
  ({ city, health, stick, clock, memory, card } = await open());
  location.search = "?autostart";
  ({ me, citizens, grid, dip } = city);
  const { driving, traffic, pets } = city, { cam, gl } = __g, { hero, quad } = gl, walking = cam.h;
  assert.ok(driving.on && driving.hx === 1 && Math.abs(driving.y - 227.5 * 32) < 1, `${driving.x / 32},${driving.y / 32}`);
  // Who is there, by name: the animals' objects are used again, so where they were counts too.
  const there = () => { const m = new Map(); for (let i = 0; i < citizens.count; i++) m.set(citizens.at(i).id, { ...citizens.at(i) }); traffic.cars.forEach((c, i) => { if (c.placed) m.set(`car ${i}`, { x: c.x, y: c.y }); }); for (let i = 0; i < pets.count; i++) if (pets.list[i].kind === "dog") m.set(pets.list[i], { x: pets.list[i].x, y: pets.list[i].y }); return m; };
  const shown = (o) => Math.abs(o.x - cam.x) < cam.w / 2 + 10 && Math.abs(o.y - cam.y) < cam.h / 2 + 10, moved = (a, b) => !b || Math.hypot(a.x - b.x, a.y - b.y) > 60;
  // Nobody in his lane: they are taken off it while they are out of sight.
  const clear = (all) => { for (const c of traffic.cars) if (c.placed && Math.abs(c.y - driving.y) < 20 && (all || !shown(c))) traffic.remove(c); };
  clear(true);
  step(30); // the animals of the start come over some frames
  let before = there(), seen = 0, sprites = 0;
  gl.hero = (...a) => { sprites++; hero(...a); };
  const { x } = driving, { value } = health;
  hold(1, 0);
  for (let k = 0; k < 900; k++) {
    clear();
    step();
    const now = there();
    for (const [id, o] of now) if (shown(o)) { seen++; assert.ok(!moved(o, before.get(id)), `${id.kind ?? id} appears at ${o.x - cam.x},${o.y - cam.y}, frame ${k}`); }
    for (const [id, o] of before) if (shown(o)) assert.ok(!moved(o, now.get(id)), `${id.kind ?? id} vanishes at ${o.x - cam.x},${o.y - cam.y}, frame ${k}`);
    before = now;
  }
  gl.hero = hero;
  assert.ok(seen > 900 * 3, `an empty city: ${seen}`); // people (16 at most in the area) and cars
  assert.ok(driving.speed > 200 * PACE && driving.x - x > 2600 * PACE, `${driving.speed} u/s, ${driving.x - x} u`);
  assert.deepEqual([centre().x, centre().y], [driving.x, driving.y]);
  assert.ok(cam.h > walking * 1.3 && cam.x > driving.x + 50, "the camera");
  assert.equal(sprites, 0, "Kino is drawn");
  assert.equal(health.value, value);
  const box = obstacleNow(), quads = [];
  assert.ok(box.w === driving.vehicle.length && Math.abs(box.x + box.w / 2 - driving.x) < 1, "the others do not brake for the car");
  gl.quad = (...a) => { quads.push(a); quad(...a); };
  written.length = 0;
  step();
  gl.quad = quad;
  assert.ok(quads.some((a) => a[0] === driving.x && a[1] === driving.y && a[5] === driving.vehicle.u0), "the car is not drawn");
  assert.ok(!written.includes("fist"), "a fist at the wheel");
  hold(0, 0);
  assert.ok(until(() => driving.speed === 0, 200));
});

test("a car whose driver is out: Robar over it, in, off with its dents, out again, in again; a crash; and a parked one, with its alarm", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { traffic, carhits, standing, driving, taking } = city, { view, gl, sfx } = __g, tap = () => tapAt(view.viewW - 46, view.viewH - 46), button = () => { step(2); return written.findLast((s) => ["fist", "getout"].includes(s)); };
  const side = (c, k = 1) => ({ x: c.x - k * c.hy * (c.vehicle.width / 2 + 9), y: c.y + k * c.hx * (c.vehicle.width / 2 + 9) }), nobodyNear = () => { for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.hypot(p.x - centre().x, p.y - centre().y) < 90) p.x += 250; } city.fight.reset(); };
  const open2 = (at) => !boxSolid(city.footGrid, { x: at.x - me.w / 2, y: at.y - me.h / 2, w: me.w, h: me.h }) && !isSolidCell(grid, Math.floor(at.x / 32), Math.floor(at.y / 32)) && !grid.buckets?.[Math.floor(at.y / 32) * grid.cols + Math.floor(at.x / 32)];
  let car;
  step(300); // who drives which car is found out one a frame
  assert.ok(until(() => (car = traffic.cars.find((c) => c.placed && c.vehicle.dentedOpen && c.vehicle.id !== "police" && Math.abs(c.hx * c.hy) < 0.01 && open2(side(c)) && open2(side(c, -1)))), 1200), "no car");
  car.cruise = car.speed = 0;
  put(side(car).x, side(car).y); nobodyNear(); step(3);
  assert.equal(button(), "fist", "the fist stays");
  assert.match(carWord(), /^(Robar|Steal)$/, "its driver is in it");
  const { uid, vehicle } = car;
  for (let n = 0; n < 5; n++) carhits.crash(car, 100, car.x, car.y);
  const id = carhits.driver(car);
  assert.ok(until(() => carhits.empty(car), 400), "nobody got out");
  for (let k = 0; k < 40; k++) { nobodyNear(); put(side(car).x, side(car).y); step(); }
  assert.ok(until(() => { nobodyNear(); return taking.can === car; }, 200), "he cannot get in");
  assert.equal(button(), "fist");
  assert.match(carWord(), /^(Robar|Steal)$/);
  tapCar(); step(); nobodyNear();
  assert.ok(taking.busy);
  assert.ok(until(() => { nobodyNear(); return driving.on; }, 300), "not in");
  assert.ok((!car.placed || car.uid !== uid) && driving.uid === uid && driving.vehicle === vehicle && carhits.look(driving).dents === 1 && !carhits.look(driving).door);
  assert.ok(carhits.inCar(id) === undefined && Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).some((p) => p.id === id), "its driver is not in the street");
  assert.equal(button(), "getout");
  const from = { x: driving.x, y: driving.y };
  for (const c of traffic.cars) if (c.placed && (c.x - from.x) * driving.hx + (c.y - from.y) * driving.hy > 0 && Math.hypot(c.x - from.x, c.y - from.y) < 300) traffic.remove(c); // the street ahead is free
  hold(driving.hx, driving.hy); step(80); hold(0, 0);
  assert.ok(Math.hypot(driving.x - from.x, driving.y - from.y) > 60);
  tap();
  assert.ok(until(() => !driving.on, 200), "still in");
  const left = standing.list.at(-1);
  assert.ok(left.uid === uid && Math.hypot(centre().x - left.x, centre().y - left.y) < 50 && carhits.look(left).dents === 1);
  assert.ok(until(() => taking.can === left, 60)); // his own again: no lock
  step(2); assert.match(carWord(), /^(Subir|Get in)$/);
  tapCar(); assert.ok(until(() => driving.on, 200) && driving.uid === uid && !standing.list.includes(left));

  // Into the back of one that stands.
  const other = traffic.cars.find((c) => c.placed && c.vehicle.dented && c.vehicle.id !== "police" && Math.abs(c.hx * c.hy) < 0.01);
  other.cruise = other.speed = 0;
  driving.enter(vehicle, other.x - other.hx * 200, other.y - other.hy * 200, other.angle, uid);
  const { quad } = gl; let stars = 0;
  gl.quad = (...a) => { if (a[5] === EFFECTS.star.u0) stars++; quad(...a); };
  const was = { x: other.x, y: other.y, hx: other.hx, hy: other.hy };
  buzzes.length = 0;
  hold(other.hx, other.hy);
  assert.ok(until(() => { other.speed = 0; return driving.crashes.count; }, 200), "he drives through it");
  const { blow } = driving.crashes[0];
  step(5);
  assert.ok(buzzes.length === 1 && buzzes[0][0] > 35, `the crash: ${JSON.stringify(buzzes)}`); hold(0, 0); gl.quad = quad;
  assert.ok(driving.speed < blow / 2 && stars > 0 && carhits.driver(other) >= 0, `${driving.speed} of ${blow}, ${stars}`);
  const gap = (other.x - driving.x) * other.hx + (other.y - driving.y) * other.hy;
  assert.ok(gap > (other.vehicle.length + vehicle.length) / 2 - 4, `${gap} apart`);
  const pushed = (other.x - was.x) * was.hx + (other.y - was.y) * was.hy;
  assert.ok(city.shove.has(other) && other.loose && pushed > 3, `pushed ${pushed}`);
  tap(); assert.ok(until(() => !driving.on, 200));

  // A parked one.
  const p = standing.list.find((q) => q.parked && q.kind === "car" && open2(side(q, 1.6)) ), heard = [], { play } = sfx;
  sfx.play = (name, at) => { heard.push([name, at?.rate0]); play(name, at); };
  put(side(p, 1.2).x, side(p, 1.2).y); step(2); nobodyNear();
  assert.ok(until(() => { nobodyNear(); return taking.can === p; }, 60));
  step(2); tapCar();
  let frames = 0;
  assert.ok(until(() => { nobodyNear(); frames++; return driving.on; }, 400), "locked for good");
  sfx.play = play;
  assert.ok(frames > 20 && frames < 90 && heard.some(([name, rate]) => name === "horn-car" && rate > 1), `${frames} frames, ${heard}`);
  assert.deepEqual([driving.uid, standing.list.includes(p), standing.at(p.x, p.y)], [p.uid, false, null]);
});

test("a car waiting at a light: Robar over it, the fist still a fist; its driver out, and off with it", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { traffic, carhits, driving, taking, fight } = city, { view } = __g;
  const side = (c) => ({ x: c.x - c.hy * (c.vehicle.width / 2 + 9), y: c.y + c.hx * (c.vehicle.width / 2 + 9) }), nobodyNear = () => { for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.hypot(p.x - centre().x, p.y - centre().y) < 90) p.x += 250; } };
  const open2 = (at) => !isSolidCell(grid, Math.floor(at.x / 32), Math.floor(at.y / 32)) && !grid.buckets?.[Math.floor(at.y / 32) * grid.cols + Math.floor(at.x / 32)];
  // One whose driver runs rather than fights (fight.mjs).
  const timid = (c) => { const id = city.drivers.of(c); return id >= 0 && limitOf(id, 1) === 100; };
  let car;
  step(300); // who drives which car is found out one a frame
  assert.ok(until(() => (car = traffic.cars.find((c) => c.placed && c.vehicle.kind === "car" && c.vehicle.id !== "police" && Math.abs(c.hx * c.hy) < 0.01 && open2(side(c)) && timid(c))), 1200), "no car");
  car.cruise = car.speed = 0;
  const { uid } = car; // the car object is used again once taken
  put(side(car).x, side(car).y); nobodyNear(); fight.reset(); step(3);
  assert.equal(taking.can, car);
  assert.match(carWord(), /^(Robar|Steal)$/);
  assert.ok(carAt.y < toView(car.x, car.y, __g.cam, view.viewW, view.viewH, { x: 0, y: 0 }).y, "over it");
  tapAt(view.viewW - 46, view.viewH - 46);
  assert.ok(until(() => fight.busy, 5) && !taking.busy, "the fist does not punch");
  assert.ok(until(() => !fight.busy && taking.can === car, 120), "not offered after the blow");
  const { rival } = city.cops, { press } = taking, { update } = city.movies;
  city.cops.rival = () => ({ id: -2, x: car.x, y: car.y }); step(2);
  assert.ok(!carWord(), "with an officer at him");
  city.cops.rival = rival; step(2);
  taking.press = () => false; tapCar(); step(2);
  assert.ok(!fight.busy, "a press that comes to nothing is no punch");
  taking.press = press;
  let back = true; // as when a film is over: the picture comes back from black
  city.movies.update = (...a) => { const did = update(...a); if (!back) return did; back = false; return true; };
  step(2);
  assert.ok(!carWord() && taking.can === car, "over the black");
  city.movies.update = update;
  assert.ok(until(() => carWord(), 120), "it does not come back");
  tapCar(); step();
  assert.ok(taking.busy && !carWord() && written.some((s) => /^(Robando…|Stealing…)$/.test(s)), "on his way to the door it says so");
  assert.ok(until(() => { nobodyNear(); return driving.on; }, 600), "not off with it");
  assert.equal(driving.uid, uid);
  driving.leave();
});

test("a patrol car at the station: its alarm, off in it, four stars, its siren", async () => {
  store.clear();
  location.search = "?autostart";
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  city.police.report = __g.report;
  city.cops.rival = () => null; // the officers of the station do not get between
  const { police, standing, taking, driving } = city, { sfx } = __g, heard = [], { play } = sfx;
  const p = standing.list.find((q) => q.parked && q.vehicle.id === "police"), stay = () => { health.heal(health.max); city.fight.reset(); };
  const side = [1, -1].map((s) => ({ x: p.x - s * p.hy * (p.vehicle.width / 2 + 9), y: p.y + s * p.hx * (p.vehicle.width / 2 + 9) })).find((q) => !isSolidCell(grid, Math.floor(q.x / 32), Math.floor(q.y / 32)) && !standing.at(q.x, q.y));
  sfx.play = (name, at) => { heard.push(name); play(name, at); };
  put(side.x, side.y);
  assert.ok(until(() => { stay(); return taking.can === p && !!carWord(); }, 300), "not offered");
  tapCar();
  assert.ok(until(() => { stay(); return driving.on; }, 600), "not in");
  sfx.play = play;
  assert.ok(heard.includes("horn-car"), "no alarm");
  assert.deepEqual([driving.uid, driving.vehicle.id, standing.list.includes(p)], [p.uid, "police", false]);
  step(2);
  assert.ok(police.heat >= 4 && police.state === "chase", `${police.heat} ${police.state}`);
  police.report = () => {};
  assert.ok(sirenAt && !driving.siren, "off when he gets in");
  tapAt(sirenAt.x, sirenAt.y); step(2);
  assert.ok(driving.siren);
  store.clear();
});

// A patrol car of the chase whose officers have got out of it beside him; he takes it.
async function intoPatrol() {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  city.police.report = __g.report;
  const { patrol, police, taking, driving } = city, out = () => patrol.units.find((u) => u.out && patrol.empty(u.car));
  police.alarm(2, centre());
  assert.ok(until(() => { health.heal(health.max); return !!out(); }, 5400), `${police.state} ${patrol.units.map((u) => u.mode)}`);
  const { car } = out(), { rival } = city.cops;
  city.cops.rival = () => null; // whoever is at him does not get between
  const side = [1, -1].map((s) => ({ x: car.x - s * car.hy * (car.vehicle.width / 2 + 9), y: car.y + s * car.hx * (car.vehicle.width / 2 + 9) })).find((p) => !isSolidCell(grid, Math.floor(p.x / 32), Math.floor(p.y / 32)));
  const stay = () => { health.heal(health.max); city.fight.reset(); };
  put(side.x, side.y);
  assert.ok(until(() => { stay(); return taking.can === car && !!carWord(); }, 300), "not offered");
  tapCar();
  assert.ok(until(() => { stay(); return driving.on; }, 600), "not in");
  city.cops.rival = rival;
}

test("a patrol car whose officers are after him: Robar over it, off with it, four stars, and it does not drive itself any more", async () => {
  await intoPatrol();
  const { police, driving, traffic } = city, { uid, x, y } = driving;
  assert.ok(police.heat >= 4 && police.state === "chase", `${police.heat} ${police.state}`);
  Object.defineProperty(police, "drags", { get: () => false, configurable: true }); // an officer beside it would have him out
  step(60);
  assert.ok(driving.on && driving.uid === uid && Math.hypot(driving.x - x, driving.y - y) < 40, "it goes off by itself");
  assert.ok(!traffic.cars.some((c) => c.placed && c.uid === uid), "somebody else has it too");
  assert.match(driving.vehicle.id, /^(patrol|police)$/);
  store.clear();
});

test("its siren: on and off by the button, silent once he is out of it", async () => {
  await intoPatrol();
  const { police, driving, patrol } = city, { siren } = __g.sfx, { set, stop } = siren, on = new Set();
  police.report = () => {};
  siren.set = (id) => on.add(id); siren.stop = (id) => on.delete(id);
  step(2);
  assert.ok(sirenAt && !driving.siren && !on.has("own"), "off when he gets in");
  tapAt(sirenAt.x, sirenAt.y); step(2);
  assert.ok(driving.siren && on.has("own"));
  tapAt(sirenAt.x, sirenAt.y); step(2);
  assert.ok(!driving.siren && !on.has("own"));
  tapAt(sirenAt.x, sirenAt.y); step(2);
  assert.ok(driving.on && driving.siren && on.has("own"));
  tapAt(__g.view.viewW - 46, __g.view.viewH - 46);
  assert.ok(until(() => !driving.on, 300), "still in");
  step(2);
  assert.ok(!driving.siren && !on.has("own"), "still wailing");

  // With somebody's card open there is no button.
  const open = Object.getOwnPropertyDescriptor(card, "id");
  driving.enter(VEHICLES.find((v) => v.id === "police"), centre().x, centre().y, 0, "first"); step(2);
  Object.defineProperty(card, "id", { configurable: true, get: () => 1e9 });
  step(2); tapAt(sirenAt.x, sirenAt.y); step(2);
  assert.ok(!driving.siren, "a tap under the card");
  Object.defineProperty(card, "id", open);
  driving.leave(); step(2);

  // Caught, into the lake and fainted at the wheel of one: off each time.
  const { policeHud, dip } = city, police2 = VEHICLES.find((v) => v.id === "police");
  const wail = () => { step(2); tapAt(sirenAt.x, sirenAt.y); step(2); assert.ok(driving.siren && on.has("own"), "not on"); };
  const off = (when) => assert.ok(!driving.siren && !on.has("own"), when);
  driving.enter(police2, centre().x, centre().y, 0, "second"); wail();
  const state = Object.getOwnPropertyDescriptor(police, "state"), { update } = police, { update: tick, draw } = policeHud, { stopAll } = siren;
  siren.stopAll = () => on.clear();
  police.update = (...a) => { update(...a); Object.defineProperty(police, "state", { configurable: true, get: () => "caught" }); };
  policeHud.update = () => null; policeHud.draw = () => {}; // there is no offer to show
  step(1);
  Object.defineProperty(police, "state", state); police.update = update; policeHud.update = tick; policeHud.draw = draw; siren.stopAll = stopAll;
  off("caught");
  driving.leave(); step(2);

  const jetty = JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.flatMap((l) => l.objects ?? []).find((o) => o.type === "jetty");
  for (let r = 4; r < 16 && !dip.sinking; r += 2) for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const x = jetty.x + jetty.width / 2 - dx * r * 32, y = jetty.y + jetty.height / 2 - dy * r * 32;
    if (dip.sinking || isSolidCell(city.grid, Math.floor(x / 32), Math.floor(y / 32))) continue;
    hold(0, 0); put(x, y); step(1); if (dip.sinking) { until(() => !dip.sinking, 100); step(2); continue; }
    driving.enter(police2, x, y, Math.atan2(dx, -dy), "third"); wail();
    hold(dx, dy);
    if (until(() => dip.sinking, 200)) break;
    driving.leave();
  }
  hold(0, 0);
  assert.ok(dip.sinking && !driving.on, "he never gets to the water");
  step(2); off("under water");
  assert.ok(until(() => !dip.sinking, 200)); step(60); // the picture is back from black

  driving.enter(police2, centre().x, centre().y, 0, "fourth"); wail();
  health.hit(1e6, true); step(2);
  assert.equal(health.phase, "off");
  off("fainted");
  siren.set = set; siren.stop = stop;
  store.clear();
});

test("beside a vehicle that can be taken: in a talk there is no button and no getting in; at the wheel nobody can be talked to", async () => {
  const p = await talkTo([], (q) => q.move < 2), { standing, taking, driving } = city, { view } = __g;
  assert.ok(__g.talking.on);
  const x = centre().x + 40, y = centre().y;
  standing.put(VEHICLES.find((v) => v.id === "motorbike"), x, y, 0, "beside him");
  written.length = 0; step(5);
  assert.ok(!taking.can && !written.some((s) => CAR_WORDS.includes(s)));
  tapAt(view.viewW - 46, view.viewH - 46); step(5);
  assert.ok(!taking.busy && !driving.on);
  __g.talking.stop(); step(3);
  assert.ok(taking.can, "not even after it");
  driving.enter(VEHICLES.find((v) => v.id === "taxi"), centre().x, centre().y, 0, "his"); step(2);
  p.x = centre().x + 30; p.y = centre().y;
  assert.ok(!__g.talking.can(p.id));
  driving.leave();
});

test("into the lake with it: it goes under and is gone, he swims and is back on the shore he drove off from; his next vehicle does not throw him out", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { driving, standing } = city, { gl } = __g, { quad } = gl, taxi = VEHICLES.find((v) => v.id === "taxi");
  const jetty = JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.flatMap((l) => l.objects ?? []).find((o) => o.type === "jetty");
  // From somewhere round the lake towards it, until one gets there.
  const tries = [];
  for (let r = 4; r < 16; r += 2) for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) tries.push([jetty.x + jetty.width / 2 - dx * r * 32, jetty.y + jetty.height / 2 - dy * r * 32, dx, dy]);
  let from = null;
  health.hit(10, true);
  const { value } = health;
  for (const [x, y, dx, dy] of tries) {
    hold(0, 0); if (dip.sinking) break;
    if (isSolidCell(grid, Math.floor(x / 32), Math.floor(y / 32)) || dip.spot.x === undefined) continue;
    put(x, y); step(1); if (dip.sinking) { until(() => !dip.sinking, 100); step(2); continue; }
    driving.enter(taxi, x, y, Math.atan2(dx, -dy), "lake");
    hold(dx, dy); from = { x, y };
    if (until(() => dip.sinking, 200)) break;
    driving.leave();
  }
  assert.ok(dip.sinking && !driving.on && health.value <= value - 30, "he never gets to the water");
  { const { x, y, hx, hy } = driving, l = taxi.length * 0.4; assert.ok(dip.wet(x, y) && (dip.wet(x + hx * l, y + hy * l) || dip.wet(x - hx * l, y - hy * l)), "only its middle was over the water"); }
  const at = centre(), drawn = [];
  gl.quad = (...q) => { if (q[5] === taxi.u0) drawn.push(q[10]); quad(...q); };
  step(3);
  assert.ok(drawn.some((shade) => shade > 4 && shade < 4.2), "it is not seen going under");
  step(70); drawn.length = 0; step(2); gl.quad = quad;
  hold(0, 0); step(2);
  assert.ok(!dip.sinking && !drawn.some((shade) => shade > 4) && !standing.list.some((t) => t.uid === "lake"));
  assert.ok(Math.hypot(centre().x - at.x, centre().y - at.y) < 120 && Math.hypot(centre().x - from.x, centre().y - from.y) < 600, "far from where he drove in");
  assert.ok(!isSolidCell(grid, Math.floor(centre().x / 32), Math.floor(centre().y / 32)));
  driving.enter(taxi, centre().x, centre().y, 0, "next"); step(3);
  assert.ok(driving.on);
  driving.leave();
});

test("at the wheel he runs somebody over: thrown, his doing in their memory, a thump, the car slower; those who see it coming jump", async () => {
  location.search = "?autostart&drive=taxi&at=60,228";
  ({ city, health, stick, clock, memory, card } = await open());
  location.search = "?autostart";
  ({ me, citizens, grid, dip } = city);
  const { driving, traffic } = city, { sfx } = __g, { play } = sfx, heard = [];
  step(30);
  sfx.play = (name, at) => { heard.push(name); play(name, at); };
  const ids = Object.keys(JSON.parse(readFileSync(new URL("assets/homes.json", game))).people).map(Number); // hardly anybody is about there
  let over = 0, clear = 0;
  for (let round = 0; round < 12; round++) {
    const p = citizens.arrive(ids[100 + 37 * round], driving.x + 230, driving.y);
    if (!p) continue;
    p.wait = 9000;
    hold(1, 0);
    let fast = 0, slower = false;
    assert.ok(until(() => { for (const c of traffic.cars) if (c.placed && Math.abs(c.y - driving.y) < 200) traffic.remove(c); if (p.pose === POSE.DOWN) slower ||= driving.speed < fast; else fast = driving.speed; return driving.x > p.x + 60 || p.pose === POSE.DOWN && slower; }, 400));
    if (p.pose === POSE.DOWN && !slower) continue; // a bus of the avenue, not his car
    if (p.pose === POSE.DOWN) { over++; assert.ok(p.energy < 100 && memory.records(p.id).some((e) => e.what === "run_over" && e.by === "kino" && e.wheel) && /Kino (l[ao] atropelló con un carro|ran (her|him) over with a car)/.test(city.people.facts(p.id)), "not his doing"); }
    else { clear++; assert.equal(p.energy, 100); }
  }
  hold(0, 0); sfx.play = play;
  assert.ok(over >= 2 && clear >= 2 && heard.filter((n) => n === "kick").length >= over, `${over} under it, ${clear} clear of it`);
  // His horn for who comes into his way, not at every one; his brakes when he brakes hard.
  const horns = heard.filter((n) => n === "horn-car").length;
  assert.ok(horns >= 2 && horns <= 12, `${horns} horns`);
  heard.length = 0; sfx.play = (name, at) => { heard.push(name); play(name, at); };
  hold(1, 0); until(() => driving.speed > 180, 200); hold(-1, 0); step(20); sfx.play = play; hold(0, 0);
  assert.equal(heard.filter((n) => n === "brake").length, 1, `${heard}`);
});

test("whoever waits at a stop in view gets into a buseta that stands there for them, and it drives on", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  const { traffic, presence, stops } = city, busetas = traffic.cars.filter((c) => c.vehicle.id === "buseta"), from = centre(), far = (s) => Math.hypot(s.x - from.x, s.y - from.y);
  let p = null, id = -1, r = null, stop = null;
  // One stop in twenty has long red lights before it: then another is tried.
  for (const at of [...stops].sort((a, b) => far(a) - far(b)).filter((_, i) => i % 6 === 0).slice(0, 4)) {
    home(); step(60);
    p = somebody(); ({ id } = p); r = presence.lives.get(id); stop = at;
    put(stop.x, stop.y + 8);
    Object.assign(p, { x: stop.x, y: stop.y, tx: stop.x, ty: stop.y });
    Object.assign(r, { s: { ...r.s, what: "bus", key: undefined, inside: true, with: undefined, ride: undefined, place: { kind: "stop", x: stop.x, y: stop.y }, start: undefined, from: clock.ms - 1, to: clock.ms + 1e6 }, way: null, ask: null, back: null, stray: false, at: clock.ms, waited: 0, stop: null });
    citizens.halt(p); // only now, or they would be sent on along the way they were on
    if (until(() => p.id !== id || (p.leaving && p.move === 6), 60 * 75) && p.id === id) break;
    p = null;
  }
  assert.ok(p, "nobody comes for them at four stops");
  const bus = busetas.find((c) => c.halted && c.speed === 0 && Math.hypot(c.x - stop.x, c.y - stop.y) < 5 * 32);
  assert.ok(bus, "gone, and no buseta stands there");
  assert.ok(until(() => p.id !== id, 300) && presence.where(id).inside && Math.hypot(r.x - bus.x, r.y - bus.y) < 60, "they are not in it");
  const { x, y } = bus;
  assert.ok(until(() => !bus.placed || Math.hypot(bus.x - x, bus.y - y) > 40, 60 * 50), "it never drives on");
});

test("the city is made behind the title, once, also when he sets out before it is done; the day of those about is worked out there", async () => {
  const { fetch: get } = globalThis, { search } = location, asked = [], calls = [];
  kino.plugins = { call: async (...a) => { calls.push(a.slice(0, 2).join(" ")); throw new Error("no"); } };
  globalThis.fetch = (url) => { asked.push(String(url).split("/").at(-1)); return get(url); };
  location.search = "";
  try {
    const g = await open(); // nobody has touched anything
    assert.deepEqual(asked.filter((f) => f === "homes.json"), ["homes.json"]);
    const { clock, city } = g, { table } = city.presence, left = clock.ms, { step: more } = table;
    let states = 0;
    table.step = (ms, n, ...a) => { states += n; more(ms, n, ...a); };
    step(60);
    table.step = more;
    assert.ok(clock.ms === left && states > 60 * 1000, `${states} states behind the title`);
    await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual(calls, [], "other plugins are asked before anybody has touched anything");
    tapAtWalk();
    assert.ok(until(() => clock.ms > left, 120) && g.city === city, "the city he sees is another");
    await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual(calls, ["claudia discover"]);
    asked.length = 0;
    for (const type of Object.keys(listeners)) delete listeners[type];
    globalThis.__g = null;
    await titlePage();
    await import("data:text/javascript," + encodeURIComponent(`${hooked}\n// ${opened++}`));
    step(5);
    tapAtWalk(); // at once
    for (const t0 = Date.now(); Date.now() - t0 < 90000 && !__g.city && !__g.problem;) { step(); await new Promise((r) => setTimeout(r, 5)); }
    assert.ifError(__g.problem);
    const from = __g.clock.ms;
    assert.ok(until(() => __g.clock.ms > from, 120), "he never sets out");
    assert.deepEqual(asked.filter((f) => f === "homes.json"), ["homes.json"]);
  } finally { globalThis.fetch = get; location.search = search; delete kino.plugins; }
});

test("no car is put on the street where it would run over somebody who is crossing", () => {
  const { traffic, citizens, lights } = city, crowd = [];
  // Somebody on every crosswalk at a light, for the traffic alone.
  for (const { bars } of lights) for (const b of bars) for (const [dx, dy] of [[0, -48], [0, 48], [-48, 0], [48, 0]]) crowd.push({ x: b.x + dx, y: b.y + dy, move: 0 });
  // How many are put down round some lights all over the city.
  const placed = (people) => {
    let n = 0;
    for (let i = 0; i < lights.length; i += 5) {
      const { x, y } = lights[i].bars[0], R = 500;
      city.citizens = { count: 0 };
      for (let k = 0; k < 3; k++) traffic.update(16, -9999, -9999, R, R - 100, 0); // nobody left from the last one
      city.citizens = people;
      for (let k = 0; k < 10; k++) traffic.update(16, x, y, R, R - 100, 0);
      n += traffic.cars.filter((c) => c.placed && Math.hypot(c.x - x, c.y - y) < R).length;
    }
    city.citizens = citizens;
    return n;
  };
  const free = placed({ count: 0 }), among = placed({ count: crowd.length, at: (i) => crowd[i] });
  assert.ok(free >= 50 && among <= free * 0.7, `${free} cars, ${among} with somebody on every crosswalk`);
});

test("running, the camera goes up and everybody keeps their size in the city: Kino, people and birds", async () => {
  ({ city, health, stick } = await open()); // a new game: nobody has moved him
  here();
  const { gl } = __g, { hero, person, part, setCamera } = gl, seen = { kino: new Set(), people: new Set(), z: new Set() }, { x } = me;
  gl.hero = (...a) => { seen.kino.add(a[3]); hero(...a); };
  spyPeople(gl, (a) => { seen.people.add(a[3]); });
  gl.setCamera = (...a) => { seen.z.add(Math.round(a[2])); setCamera(...a); };
  try {
    for (let i = 0; i < 260; i++) { hold(1, 0); if (me.x > x + 60) me.x = x; step(); }
  } finally { hold(0, 0); Object.assign(gl, { hero, person, part, setCamera }); }
  assert.ok(Math.max(...seen.z) - Math.min(...seen.z) > 100, `the camera stays at ${[...seen.z].slice(0, 5)}`);
  assert.deepEqual([[...seen.kino], [...seen.people].filter((s) => s !== KINO_SIZE * 0.8 && s !== KINO_SIZE * 0.6 && !(s >= KINO_SIZE * 0.88 && s < KINO_SIZE))], [[KINO_SIZE * 1.12], [KINO_SIZE]]); // but for a dog or a cat, or somebody going into a door (doors.mjs cross), always of that size; Kino's picture is HERO_SCALE of it
});

test("running west he is drawn with the east's run cells mirrored; standing again, with his own row", () => {
  const { gl } = __g, { hero } = gl, x = me.x, drawn = [];
  hold(0, 0); step(3); // from rest: coming out of a run he would slow down first
  gl.hero = (...a) => { drawn.push({ col: a[5], row: a[6], mirror: a[11] }); hero(...a); };
  try {
    for (let i = 0; i < 200; i++) { hold(-1, 0); if (me.x < x - 60) me.x = x; step(); }
    const runs = drawn.splice(0);
    assert.ok(runs.slice(0, 100).every((d) => d.row === 2 && d.mirror && d.col <= 8), "walking west: the east row, mirrored");
    assert.ok(runs.slice(-40).every((d) => d.row === 6 && d.mirror && d.col <= 7), `running: ${JSON.stringify(runs.at(-1))}`);
    assert.equal(new Set(runs.slice(-40).map((d) => d.col)).size, 8, "all eight steps");
    hold(0, 0); step(3);
    assert.deepEqual([drawn.at(-1).row, drawn.at(-1).mirror], [2, true]);
  } finally { hold(0, 0); gl.hero = hero; }
});

test("the street he comes into is named on screen, but not while a panel needs the place", () => {
  const streets = JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.find((l) => l.name === "streets").objects;
  const comeTo = (name) => { // on its kerb, between two corners
    const s = streets.find((o) => o.name === name), y = s.y + s.height + 16;
    const across = streets.filter((o) => o.height > o.width && o.x > s.x && o.y < s.y && o.y + o.height > y).sort((p, q) => p.x - q.x);
    written.length = 0;
    put((across[0].x + across[0].width + across[1].x) / 2, y);
    step(75);
    return written.includes(name);
  };
  step(150);
  assert.ok(comeTo("Carrera 14"));
  const busy = Object.getOwnPropertyDescriptor(city.ride, "busy");
  Object.defineProperty(city.ride, "busy", { get: () => true, configurable: true });
  assert.ok(!comeTo("Carrera 15"));
  Object.defineProperty(city.ride, "busy", busy);
  step(2);
  assert.ok(written.includes("Carrera 15"), "told once the place is free");
  home();
});

test("the errand, from don Carlos to the pay: there at once if the page opens in front of him, kept halfway, paid once", async () => {
  const { search } = location, saved = () => JSON.parse(store.get("ciudad.story") ?? "null");
  const at = async (c, r) => { location.search = `?autostart&at=${c},${r}`; ({ city, health, stick, clock, memory, card } = await open()); ({ me, citizens } = city); hold(0, 0); };
  const find = (id) => people().find((p) => p.id === id);
  // Beside them, their card, its button.
  const talk = (p) => {
    put(p.x - 24, p.y);
    step(2);
    talkButton = null;
    tap(p);
    step(2);
    assert.equal(card.id, p.id);
    tapAt(talkButton.x + talkButton.w / 2, talkButton.y + talkButton.h / 2);
    step(2);
    assert.equal(__g.talking.on, true, "no talk");
  };
  const through = async () => {
    for (let k = 0; __g.talking.on && k < 10; k++) { const list = await options(); if (!list.length) break; press(list[0]); }
    for (let i = 0; i < 40 && __g.talking.on; i++) step(60);
    assert.equal(__g.talking.on, false, "never ends");
  };
  store.clear();
  await at(231, 66);
  const carlos = find(2416);
  assert.equal(carlos?.by, "story", "nobody there");
  step(600);
  assert.equal(find(2416), carlos, "he does not wait");
  talk(carlos);
  assert.ok((await options()).length);
  __g.talking.stop(); // off in the middle of it
  step(2);
  assert.equal(saved()?.mission ?? null, null, "accepted by walking off");
  assert.equal(carlos.by, "story");
  talk(carlos);
  await through();
  assert.deepEqual([saved().mission, saved().step], ["mandado", 0]);
  assert.ok(memory.of(2416).some((e) => e.what === "talked"), "not known the next day");
  step(30);
  assert.ok(written.some((w) => /^(Lleve el|Take the)/.test(w)), "the goal is not on the screen");
  assert.notEqual(carlos.by, "story", "his part is over");

  await at(377, 120); // some way off: she must be there by the time he comes
  step(5);
  assert.equal(saved().step, 1, "he is in San Cristóbal");
  const esperanza = find(6257), { wallet } = city.people.money, before = wallet.balance;
  assert.equal(esperanza?.by, "story");
  talk(esperanza);
  await through();
  assert.equal(wallet.balance, before + 15000);
  await settle();
  assert.deepEqual([saved().done, saved().mission], [["mandado"], null]);
  for (const f of paused) f();
  await settle();

  await at(231, 66);
  step(60);
  assert.equal(city.people.money.wallet.balance, before + 15000);
  assert.notEqual(find(2416)?.by, "story", "offered again");
  location.search = search;
  store.clear();
});

test("caught: the box stops the clock and whatever he was at; a tap takes him to the station, at 7:00 and healthy; the page closed keeps the heat", async () => {
  store.clear();
  ({ city, health, stick, clock } = await open());
  ({ me } = city);
  const { police, policeHud, taking, ride, movies, shopping, station } = city, stopped = [];
  const spy = (of, name, key) => { const real = of[name].bind(of); of[name] = (...a) => { if (a[0] === 0 || name === "stop") stopped.push(key); return real(...a); }; };
  spy(taking, "stop", "taking"); spy(ride, "update", "ride"); spy(movies, "update", "movies"); spy(shopping, "update", "shopping");
  hold(0, 0);
  const heard = listen();
  police.alarm(2, centre());
  for (let i = 0; i < 5400 && police.state !== "caught"; i++) { const who = police.crew[0]?.p; if (who) __g.fightTalk.hear({ who, says: "dare" }); step(); } // a bubble up at the catch
  assert.equal(police.state, "caught");
  assert.equal(__g.fightTalk.showing, false, "a bubble frozen over the catch box");
  step(2);
  const { officer, crooked } = police.offer, line = heard.at(-1);
  assert.deepEqual([line.who.id, line.who.sex, line.mood], [officer, city.people.who(officer).sex, crooked ? "calm" : "angry"]);
  assert.ok(line.place.gain >= 0.85 && __g.voices.talking(officer), "the officer is not heard");
  assert.deepEqual([...new Set(stopped)].sort(), ["movies", "ride", "shopping", "taking"]);
  const at = clock.ms;
  step(120);
  assert.equal(clock.ms, at, "the clock stands");
  for (const f of paused) f();
  assert.equal(store.get("ciudad.police"), "2");
  for (const f of resumed) f();
  health.hit(30);
  step(2);
  const go = policeHud.buttons.find((b) => b.key === "go");
  tapAt(go.x + go.w / 2, go.y + go.h / 2);
  assert.deepEqual([heard.at(-1).who.id, heard.at(-1).text], ["kino", go.text]);
  assert.ok(!__g.voices.talking(officer), "he goes on over Kino's answer");
  step(400);
  assert.ok(!policeHud.jailing && !__g.voices.talking("kino"), "still heard when released");
  assert.equal(Math.floor(clock.hour), 7);
  assert.equal(health.value, health.max);
  assert.ok(Math.hypot(centre().x - station.x, centre().y - station.y) < 8);
  police.restore(3);
  for (const f of paused) f();
  ({ city } = await open());
  step(3);
  assert.deepEqual([city.police.heat, city.police.state], [3, "calm"]);
  store.clear();
});

test("one error does not end the game: an update that throws every frame is logged once, and the screen goes on being drawn", () => {
  const { presence, fight } = city, { update } = presence, f = fight.update, { quad } = __g.gl, { error } = console, said = [];
  let drawn = 0;
  city.police.answer?.("go");
  console.error = (...a) => said.push(a);
  __g.gl.quad = (...a) => { drawn++; quad(...a); };
  try {
    presence.update = () => { throw new TypeError("people broke"); };
    step(20);
    assert.ok(drawn > 0, "nothing drawn");
    presence.update = update;
    drawn = 0;
    fight.update = () => { throw new TypeError("something else broke"); };
    step(20);
    assert.ok(drawn > 0, "nothing drawn when the update stops halfway");
    assert.equal(said.length, 2);
    let n = 0;
    fight.update = () => { throw new TypeError(`broke at ${n++}`); };
    step(80);
    assert.ok(n >= 80 && said.length <= 50, `${said.length} kinds logged`);
  } finally { presence.update = update; fight.update = f; __g.gl.quad = quad; console.error = error; }
});

test("a goal in the running game: those about say it in bubbles, which go, and #ui is cleared", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { football } = city, ball = football.list[0], goal = { x: ball.homeX, line: ball.court.y + 36 };
  assert.equal(football.list.length, 3);
  put(ball.homeX + 90, ball.homeY);
  step(5);
  for (const [i, id] of firstFill.slice(0, 3).entries()) {
    const p = citizens.arrive(id, goal.x + 60 + 20 * i, goal.line + 40);
    if (p) citizens.hold(p);
  }
  Object.assign(ball, { x: goal.x, y: goal.line + 40, vx: 0, vy: -270 });
  written.length = 0;
  const said = /GOOOA|What a goal|Goal, goal/;
  assert.ok(until(() => written.filter((s) => said.test(s)).length > 3, 90), "nobody says it");
  assert.ok(until(() => !football.showing, 400), "it never goes");
  step(3);
  const at = written.findLastIndex((s) => said.test(s));
  assert.ok(cleared > at, "left on the screen");
  assert.ok(until(() => ball.x === ball.homeX && ball.y === ball.homeY, 300), "not back on its spot");
});

test("a slow device loses first the shadows of what moves, then the wear of the ground, then the lit windows, then the city's shadows", () => {
  step(130); // the scene's grace
  const { gl } = __g, { sun, wear, windows } = gl, seen = [];
  let args = null;
  const at = (hour) => clock.skipTo((Math.floor(clock.ms / 1440000) + 1) * 1440000 + hour * 60000);
  gl.sun = (s, still = true, moving = true) => { args = [moving, null, null, still]; sun(s, still, moving); };
  gl.wear = (on) => { args[1] = on; wear(on); };
  gl.windows = (part) => { args[2] = part > 0; if (String(args) !== String(seen.at(-1))) seen.push(args); windows(part); };
  const run = (ms, frames) => { for (let i = 0; i < frames; i++) { now += ms; const f = frame; frame = null; f?.(now); } };
  try {
    at(21);
    run(30, 500);
    assert.deepEqual(seen, [[true, true, true, true], [false, true, true, true], [false, false, true, true], [false, false, false, true], [false, false, false, false]]);
  } finally { Object.assign(gl, { sun, wear, windows }); }
});

// Frames until their energy drops; `each` is looked at in every one.
const punched = (p, each = noop) => { const had = p.energy; city.fight.punch(); assert.ok(until(() => { each(); return p.energy < had; }, 60), "the blow never landed"); };

test("his closing step: a foe north of him is hit from beside them, and against a wall he never steps into it", () => {
  here(); home(); step(150);
  const p = faceOff(0, 22);
  punched(p);
  assert.ok(Math.abs(centre().x - p.x) >= 12 && Math.abs(centre().y - p.y) <= 6, `${centre().x - p.x}, ${centre().y - p.y}: not beside them`);
  // A wall east of him: the spot beside them is inside it by a few units, for his box.
  step(150); city.fight.reset(); home(); step(3);
  const g = city.footGrid, free = (c, r) => !isSolidCell(g, c, r) && !g.buckets?.[r * g.cols + c];
  let wall = null;
  for (let d = 1; d < 40 && !wall; d++) for (let r = city.spawn.r - d; r <= city.spawn.r + d && !wall; r++) for (let c = city.spawn.c - d; c <= city.spawn.c + d; c++) {
    if (free(c, r) && free(c, r - 1) && free(c - 1, r) && free(c - 1, r - 1) && isSolidCell(g, c + 1, r) && isSolidCell(g, c + 1, r - 1)) { wall = { x: (c + 1) * 32, y: r * 32 + 16 }; break; }
  }
  assert.ok(wall, "no wall to stand against");
  put(wall.x - me.w / 2 - 1, wall.y);
  step(30);
  const q = somebody(p);
  for (let i = 0; i < citizens.count; i++) if (citizens.at(i) !== q) citizens.at(i).x += 3000;
  citizens.hold(q); q.x = wall.x - 17; q.y = wall.y - 20;
  put(wall.x - me.w / 2 - 1, wall.y);
  const from = me.x;
  punched(q, () => assert.ok(!boxSolid(g, me), "into the wall"));
  assert.ok(me.x > from && me.x + me.w <= wall.x, `${me.x - from}: did not step up to the wall`);
});

test("a fighter south of him is drawn after him, over him; one north, before", () => {
  here(); home(); step(150);
  const { gl } = __g, { hero, person, part } = gl;
  for (const dy of [-22, 22]) { // where Kino is from them
    const p = faceOff(0, dy), drawn = [];
    p.pose = POSE.GUARD;
    gl.hero = (...a) => { drawn.push("kino"); hero(...a); };
    spyPeople(gl, (a) => { if (a[0] === p.x && a[1] === p.y) drawn.push("them"); });
    step();
    gl.hero = hero; gl.person = person; gl.part = part;
    assert.deepEqual(drawn, dy < 0 ? ["kino", "them"] : ["them", "kino"]);
  }
});

test("a punch goes through its drawings, the fist out as it lands", () => {
  here(); home(); step(150);
  const p = faceOff(-20, 0), { gl } = __g, { hero } = gl, cols = [];
  gl.hero = (...a) => { if (cols.at(-1) !== a[5]) cols.push(a[5]); hero(...a); };
  punched(p);
  const landed = cols.at(-1);
  step(30);
  gl.hero = hero;
  assert.equal(landed, 10);
  assert.deepEqual(cols.slice(cols.indexOf(14), cols.indexOf(14) + 5), [14, 15, 10, 15, 9], `${cols}`);
});

test("a punch throws his drawing forward, lights up whom it hits for 100 ms and leaves a spark, gone after 160 ms", () => {
  here(); home(); step(150);
  const p = faceOff(-20, 0), { gl } = __g, { quad, hero, stand } = gl;
  let sparks = [], thrown = 0, at = null, on = 0, flash = false, lit = 0;
  gl.stand = (...a) => { flash ||= a[1] > 1; stand(...a); };
  gl.quad = (...a) => { if (a[5] === EFFECTS.star.u0 && a[2] === 20) { sparks.push(a[3]); at ??= a[0]; on ||= p.x; } quad(...a); };
  gl.hero = (...a) => { thrown = a[0] - centre().x; hero(...a); };
  punched(p);
  assert.ok(Math.abs(thrown - 2) < 0.5, `${thrown}: not thrown forward`);
  const sizes = [];
  for (let n = 0; n < 30; n++, sparks = [], flash = false, step()) { if (sparks.length) sizes.push(sparks[0]); lit += flash; }
  gl.quad = quad; gl.hero = hero; gl.stand = stand;
  assert.equal(lit, 6, `lit for ${lit} frames of 16.7 ms`);
  assert.ok(at > on - 2 && at < on + 2, `the spark at ${at - on} of them: not at the fist`); // pushed 4 since, so 3 ahead of where they were
  assert.equal(sizes.length, 10, `${sizes.length} frames of 16.7 ms`);
  assert.ok(sizes[0] > sizes.at(-1), "largest as it lands, not once the fist is back");
});

test("a blow they stop leaves a spark too, smaller than one that lands", () => {
  const p = meet(true), { gl } = __g, { quad } = gl, most = {};
  let spark = 0;
  gl.quad = (...a) => { if (a[5] === EFFECTS.star.u0 && a[2] === 20) spark = Math.max(spark, a[3]); quad(...a); };
  for (let n = 0; n < 1500 && !(most.punch && most.block); n++) {
    __g.health.restore(); p.energy = 100;
    if (!city.fight.busy) city.fight.punch();
    spark = 0;
    step();
    const { events, count } = city.fight;
    for (let i = 0; i < count; i++) most[events[i].type] ??= spark;
  }
  gl.quad = quad;
  city.fight.reset();
  assert.ok(most.block > 0 && most.block < 0.7 * most.punch, `${most.block} stopped, ${most.punch} landed`);
});

test("a blow: they shout over their head, help or a dare by their nerve, it goes, and #ui is cleared", () => {
  here(); home(); step(150);
  const p = faceOff(-20, 0), group = PHRASES[limitOf(p.id, 1) === 100 ? "help" : "dare"].map((w) => w.en);
  // nobody else about: with another on him already, one of an old fight say, whoever is hit only calls for help
  for (let i = 0; i < citizens.count; i++) if (citizens.at(i) !== p) citizens.at(i).x += 3000;
  // nor does whom an earlier test left in the middle of a fight come back with a dare of their own
  const { angry } = city.people;
  city.people.angry = () => false;
  city.fight.reset(); citizens.hold(p);
  written.length = 0;
  punched(p);
  step();
  assert.ok(written.some((s) => group.includes(s)), "nothing said");
  city.fight.reset();
  step(150);
  const at = written.findLastIndex((s) => group.includes(s)), after = written.length;
  step(3);
  city.people.angry = angry;
  assert.equal(written.slice(after).some((s) => group.includes(s)), false, "it never goes");
  assert.ok(cleared > at, "left on the screen");
});

const CORNER = [8508.48, 1872.62, 8514.47, 1850.3]; // found on the map: the straight step passes over the street
// A punch from (x, y) at somebody held at (tx, ty), both by the city's own places, nobody else about; `each` in every frame.
function punchAt(x, y, tx, ty, each) {
  here(); city.fight.reset(); hold(0, 0); put(x, y); step(150);
  const p = somebody();
  for (let i = 0; i < citizens.count; i++) if (citizens.at(i) !== p) citizens.at(i).x += 3000;
  citizens.hold(p); p.x = tx; p.y = ty; put(x, y);
  const had = p.energy;
  city.fight.punch();
  for (let n = 0; n < 30; n++) { step(); each(); }
  assert.ok(p.energy < had, "the blow never landed");
}

test("by the shore his closing step does not take him into the lake", () => {
  step(150);
  const before = health.value;
  punchAt(2354, 3886, 2339, 3872, () => assert.ok(!dip.sinking, `into the lake at ${centre().x}, ${centre().y}`));
  assert.ok(health.value >= before, `health ${before} -> ${health.value}`);
});

test("his closing step does not cut a corner into the street", () => {
  step(150);
  punchAt(...CORNER, () => assert.ok(!citizens.inStreet(centre()), `in the street at ${centre().x}, ${centre().y}`));
});

test("his closing step stops at a post and a trunk, and leaves his feet off a parked car", () => {
  clock.skipTo((Math.floor(clock.ms / 1440000) + 1) * 1440000 + 12 * 60000); // at noon there are people about
  step(150);
  const { footGrid: g, traffic, parked } = city, { update } = traffic, all = new Set(g.buckets.flatMap((l) => l ?? []));
  const walk = (x, y) => citizens.standable(x, y, false) && !isSolidCell(g, Math.floor(x / 32), Math.floor(y / 32));
  const alone = (q, x0, x1) => [...all].every((o) => o === q || o.x > x1 || o.x + o.w < x0 || o.y > q.y + 40 || o.y + o.h < q.y - 30);
  // A trunk stops everybody, lower down (its foot); a post, only him.
  const trunk = (q) => city.grid.buckets[Math.floor((q.y + 10 * BODY) / 32) * g.cols + Math.floor(q.x / 32)]?.some((o) => o.x === q.x && Math.abs(o.y - q.y - 10 * BODY) < 1e-6 && o.w === q.w);
  traffic.update = noop; // nobody drives over them meanwhile
  for (const car of traffic.cars) Object.assign(car, { placed: false, x: -1e9, y: -1e9 });
  try {
    for (const [what, is] of [["post", (q) => q.w === 6 && q.h === 5 && !trunk(q)], ["trunk", trunk]]) {
      const q = [...all].find((o) => is(o) && alone(o, o.x - 30, o.x + o.w + 30) && [-20, 0, o.w / 2, o.w + 20].every((d) => walk(o.x + d, o.y + o.h / 2)));
      assert.ok(q, `no ${what} in the open`);
      const x = q.x - 6, y = q.y + q.h / 2; // 2 from it, and the spot beside them is its middle
      punchAt(x, y, q.x + q.w / 2 + 14, y, () => assert.ok(!boxSolid(g, me), `inside the ${what}`));
      assert.ok(Math.abs(me.x + me.w - q.x) < 0.01, `${what}: ${q.x - me.x - me.w} from it, not up against it`);
    }
    const box = parked.solids.find((b, i) => parked.list[i].kind === "car" && [0, 24, 40].every((d) => walk(b.x + b.w / 2 - 12 + d, b.y - 15)) && alone(b, b.x - 20, b.x + b.w + 20));
    assert.ok(box, "no parked car with a sidewalk north of it");
    const x = box.x + box.w / 2 - 12, y = box.y - 14.5; // his feet just off it; they are nearer the car
    punchAt(x, y, x + 24, y + 8, () => assert.ok(me.y + me.h + 10 * BODY <= box.y + 0.1, `his feet ${me.y + me.h + 10 * BODY - box.y} into the car`));
  } finally { traffic.update = update; }
});

test("whoever is nearer the camera than a fighter drawn after him is drawn after that fighter", () => {
  here(); home(); step(150);
  const p = faceOff(0, -22); // Kino north of them
  p.pose = POSE.GUARD;
  let q = null;
  for (let i = 0; i < citizens.count && !q; i++) if (citizens.at(i) !== p) q = citizens.at(i);
  citizens.hold(q); q.x = p.x + 10; q.y = p.y + 8;
  const { gl } = __g, { hero, person, part } = gl, drawn = [];
  gl.hero = (...a) => { drawn.push("kino"); hero(...a); };
  spyPeople(gl, (a) => { if (a[0] === p.x && a[1] === p.y) drawn.push("fighter"); if (a[0] === q.x && a[1] === q.y) drawn.push("bystander"); });
  step();
  gl.hero = hero; gl.person = person; gl.part = part;
  assert.deepEqual(drawn, ["kino", "fighter", "bystander"]);
});

// Everything said from here on: { text, who, mood, as }.
function listen() {
  const heard = [], { voices } = __g, { say } = voices;
  voices.say = (text, who, mood, place, o) => { heard.push({ text, who, mood, as: o?.as, place: place && (typeof place === "function" ? { ...place(who.id) } : place) }); return say(text, who, mood, place, o); };
  return heard;
}

test("they are heard: a fight bubble, the police and a goal, each with whose voice it is; muted, nothing", async () => {
  store.clear(); // as a first opening: the hour and how wanted he is are those of the tests before
  ({ city, health, stick, clock, memory, card } = await open());
  here(); home(); step(150);
  const p = faceOff(-20, 0), helps = limitOf(p.id, 1) === 100;
  let heard = listen();
  punched(p);
  step();
  const cry = heard.find((h) => h.as === "fight");
  assert.ok(cry, "the bubble is mute");
  assert.deepEqual([cry.who.id, cry.who.sex, cry.mood], [p.id, city.people.who(p.id).sex, helps ? "scared" : "angry"]);
  assert.ok(cry.place.gain > 0.8);
  __g.sfx.setMuted(true);
  city.fight.reset(); step(150);
  heard.length = 0;
  punched(faceOff(-20, 0));
  step(2);
  assert.deepEqual(heard, []);
  __g.sfx.setMuted(false);

  city.fight.reset(); step(150);
  heard = listen();
  city.police.alarm(2, centre());
  assert.ok(until(() => heard.some((h) => h.as === "call"), 1800), "the police shout without a voice");
  const shout = heard.find((h) => h.as === "call");
  assert.equal(shout.mood, "angry");
  assert.ok(city.police.crew.some((m) => m.p.id === shout.who.id) && shout.place.gain > 0, "not an officer's");

  ({ city, health, stick, clock, memory, card } = await open());
  here();
  const { football } = city, ball = football.list[0], goal = { x: ball.homeX, line: ball.court.y + 36 };
  put(ball.homeX + 90, ball.homeY);
  step(5);
  for (const [i, id] of firstFill.slice(0, 3).entries()) {
    const q = citizens.arrive(id, goal.x + 60 + 20 * i, goal.line + 40);
    if (q) citizens.hold(q);
  }
  heard = listen();
  Object.assign(ball, { x: goal.x, y: goal.line + 40, vx: 0, vy: -270 });
  step(120);
  const cheers = heard.filter((h) => h.as === "call");
  assert.deepEqual([cheers.length, cheers.every((h) => h.mood === "happy")], [2, true], JSON.stringify(heard));
  assert.deepEqual(cheers.map((h) => h.who.id).sort(), [football.shouts[0].id, football.shouts[1].id].sort());
});

test("they are heard in a talk: their line, the option Kino picks in his voice, their answer", async () => {
  const p = await talkTo();
  __g.talking.stop();
  const heard = listen();
  put(p.x - 24, p.y);
  step(1);
  __g.talking.start(p.id);
  const list = await options();
  press(list[0]);
  for (let i = 0; i < 20 && heard.length < 4; i++) { await settle(); step(20); }
  __g.talking.stop();
  assert.deepEqual(heard.slice(0, 4).map((h) => h.who.id), ["kino", p.id, "kino", p.id], JSON.stringify(heard));
  assert.equal(heard[1].who.sex, city.people.who(p.id).sex);
  assert.ok(heard[1].place.gain >= 0.85);
});

test("the voices go on once a drawn frame with the time gone by, however many steps it took; a pause is no time", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  const { voices } = __g, { update } = voices, got = [];
  voices.update = (dt) => { got.push(dt); update(dt); };
  const frameAfter = (ms) => { now += ms; const f = frame; frame = null; f?.(now); };
  step(2);
  got.length = 0;
  frameAfter(50);
  assert.equal(got.length, 1, "once a step");
  assert.ok(Math.abs(got[0] - 50) < 1, `${got}`);
  for (const f of paused) f();
  now += 60000;
  for (const f of resumed) f();
  got.length = 0;
  step();
  step();
  assert.ok(got.length && got.every((ms) => ms < 20), `${got}`);
  voices.update = update;
});

test("a seller of the street cries as Kino walks up, in their own voice; he buys, and is thanked", async () => {
  store.clear();
  store.set("ciudad.clock", JSON.stringify({ v: 1, ms: 8 * DAY + 12 * 3600 * 1000 / 60 })); // a Tuesday at noon
  ({ city, health, stick, clock, memory, card } = await open());
  here(); knowAll();
  const { hawkers, shopping } = city, cries = Object.values(CRIES).flat().map((p) => p.en);
  // The first open stall where, once the city is filled, somebody is serving.
  let stall = null, at = null;
  for (const s of hawkers.stalls) {
    if (!isOpen("stall", s.place.sells, clock.minuteOfDay) || !s.place.buyers[0]) continue;
    at = s.place.buyers[0];
    put(at.x, at.y); step(); // the eye is there: the streets are filled as after a fast travel
    const { x, y, w, h } = __g.cam, area = { x: x - w, y: y - h, w: 2 * w, h: 2 * h };
    city.presence.clear(clock.ms, at.x, at.y, 20000); city.presence.fill(area, area); citizens.fill(area); step(3);
    if (attendant(citizens, s.place.seller)) { stall = s; break; }
  }
  assert.ok(stall, "nobody serves at any stall");
  const heard = listen(), { seller } = stall.place;
  written.length = 0;
  put(at.x, at.y + 80);
  hold(0, -1);
  assert.ok(until(() => heard.some((h) => h.as === "call"), 60), "no cry");
  hold(0, 0);
  const cry = heard.find((h) => h.as === "call"), who = attendant(citizens, seller);
  assert.ok(cries.includes(cry.text), cry.text);
  assert.deepEqual([cry.who.id, cry.who.sex, cry.mood], [who.id, city.people.who(who.id).sex, "happy"]);
  step(2);
  assert.ok(written.includes(cry.text), "not painted");
  assert.equal(who.dir, dirIndex(centre().x - who.x, centre().y - who.y), "their back to him");
  put(at.x, at.y);
  step(200);
  assert.equal(shopping.at, stall.place);
  tapAt(__g.view.viewW - 46, __g.view.viewH - 46 - 76);
  step(2);
  assert.ok(shopping.busy, "no panel");
  written.length = 0;
  heard.length = 0;
  const { viewW, viewH } = __g.view, had = city.people.money.wallet.balance;
  tapAt(viewW / 2, viewH / 2); // the only card, in the middle
  step(2);
  assert.ok(city.people.money.wallet.balance < had, "not bought");
  const thanks = CRIES.thanks.map((p) => p.en);
  assert.ok(heard.some((h) => thanks.includes(h.text) && h.who.id === who.id), JSON.stringify(heard));
  assert.ok(written.some((s) => thanks.includes(s)), "not painted over the panel");
  store.clear();
});

test("who lies on the ground is walked round, not over, and covers him when nearer the camera", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  here();
  city.fight.reset();
  const p = faceOff(-20, 0), { gl } = __g, { hero, person, part } = gl, order = [];
  p.pose = POSE.DOWN; p.energy = 0;
  let least = Infinity;
  hold(-1, 0.05);
  for (let i = 0; i < 90; i++) { step(); const c = centre(); least = Math.min(least, Math.hypot((c.x - p.x) / 15, (c.y - p.y) / 8)); }
  hold(0, 0);
  assert.equal(p.pose, POSE.DOWN);
  assert.ok(least > 0.99, `over them: ${least}`);
  assert.ok(centre().x < p.x - 10, "they stop him for good");
  gl.hero = (...a) => { order.push("kino"); hero(...a); };
  spyPeople(gl, (a) => { if (Math.abs(a[0] - p.x) < 0.1 && Math.abs(a[1] - p.y) < 0.1) order.push("them"); });
  for (const [dy, want] of [[-9, "kino,them"], [9, "them,kino"]]) {
    put(p.x, p.y + dy); step(); order.length = 0; step();
    assert.equal(order.join(), want, `${dy}`);
  }
  gl.hero = hero; gl.person = person; gl.part = part;
});

// Two neighbours who are nowhere to be seen, put on open sidewalk near where he set out, side by side, and Kino beside them.
const placed = JSON.parse(readFileSync(new URL("assets/city.tmj", game), "utf8")).layers.flatMap((l) => l.objects ?? []);
const inBarrio = (name, { x, y }) => placed.some((o) => o.type === "barrio" && o.name === name && x >= o.x && x < o.x + o.width && y >= o.y && y < o.y + o.height);
function twoNeighbours(at = city.spawn) {
  here(); put((at.c + 0.5) * 32, (at.r + 0.5) * 32); step(150);
  const ids = Object.keys(JSON.parse(readFileSync(new URL("assets/homes.json", game), "utf8")).people).map(Number), about = new Set(Array.from({ length: citizens.count }, (_, i) => citizens.at(i).id));
  const a = ids.find((id) => { const b = neighbours(id)[0]; return ids.includes(b) && !about.has(id) && !about.has(b) && !city.people.gone(id) && !city.people.gone(b); }), b = neighbours(a)[0];
  for (let d = 1; d < 14; d++) for (let r = at.r - d; r <= at.r + d; r++) for (let c = at.c - d; c <= at.c + d; c++) {
    if (!citizens.room((c + 1) * 32 + 16, r * 32 + 16)) continue;
    citizens.limit = 64;
    const p = citizens.come(a, c * 32 + 16, r * 32 + 16), q = p && citizens.come(b, (c + 1) * 32 + 16, r * 32 + 16);
    citizens.limit = 16;
    if (!q || !citizens.abreast(p, q)) { for (const o of [p, q]) if (o) citizens.dismiss(o, 0); continue; }
    put(p.x, p.y + 44);
    step(2);
    return [p, q];
  }
  assert.fail("no room for two");
}

test("two who stop to talk are heard and their words painted; Kino's punch ends it, and both are free", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  const [p, q] = twoNeighbours(), { company } = city, chat = () => company.chats.find((c) => c.on && c.until >= 0 && [c.a, c.b].includes(p));
  citizens.keep(p, p.x, p.y, 0.5, 2, HABIT.WAIT); citizens.keep(q, q.x, q.y, 0.5, 2, HABIT.WAIT);
  const heard = listen(), words = [GOSSIP.chat, GOSSIP.chat_m, GOSSIP.chat_f, GOSSIP.early, GOSSIP.noon, GOSSIP.late].flat().map((w) => w.en);
  let turn = null;
  assert.ok(until(() => { turn = heard.find((h) => h.as === "murmur" && typeof h.text === "number" && [p.id, q.id].includes(h.who.id)); return chat() && turn; }, 9000), "they never talk");
  assert.ok(turn.text >= 4 && turn.text <= 9 && turn.place.gain > 0.5);
  assert.deepEqual([p.dir, q.dir], [dirIndex(q.x - p.x, q.y - p.y), dirIndex(p.x - q.x, p.y - q.y)]);
  let said = null;
  assert.ok(until(() => (said = company.said.find((s) => s.on && s.as === "chat" && words.includes(s.text))) && chat(), 15000), "not a word");
  written.length = 0;
  step();
  assert.ok(written.includes(said.text), "not painted");
  assert.ok(heard.some((h) => h.text === said.text && h.as === "murmur"), "not heard");
  put(p.x - 16, p.y);
  punched(p);
  assert.equal(chat(), undefined);
  assert.deepEqual([p.chat, q.chat, company.said.some((s) => s.on && s.as === "chat")], [null, null, false]);
  city.fight.reset();
});

test("in a barrio a neighbour who passes near him says good morning; among the offices nobody does", async () => {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  const court = placed.find((o) => o.type === "court" && inBarrio("Restrepo", o));
  const heard = listen(), words = [...GOSSIP.morning, ...GOSSIP.morning_m, ...GOSSIP.morning_f, ...GOSSIP.afternoon, ...GOSSIP.night].map((w) => w.en);
  const [p, q] = twoNeighbours({ c: Math.floor(court.x / 32), r: Math.floor(court.y / 32) });
  citizens.keep(p, p.x, p.y, 0.5, 2, HABIT.POST); citizens.keep(q, p.x, p.y, 3, 2, HABIT.BEAT);
  // Theirs or a passer-by's, there is one every 40 s in all: the first that is painted.
  let hello;
  assert.ok(until(() => { hello ??= city.company.said.find((s) => s.on && s.as === "greet" && written.includes(s.text))?.text; written.length = 0; return hello; }, 9000), "no greeting");
  assert.ok(words.includes(hello), hello);
  assert.ok(heard.some((h) => h.text === hello && h.as === "murmur"), "not heard");
  const [a, b] = twoNeighbours();
  assert.ok(inBarrio("Centro", a));
  citizens.keep(a, a.x, a.y, 0.5, 2, HABIT.POST); citizens.keep(b, a.x, a.y, 3, 2, HABIT.BEAT);
  step(150); // what was being said
  assert.equal(until(() => city.company.said.some((s) => s.on && s.as === "greet"), 3000), false, "a greeting downtown");
});

test("leaving a fight he runs at once: his foe comes after him with no guard up", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  here();
  const q = faceOff(-20, 0), { fight } = city;
  assert.ok(until(() => braves().length > 0, 6000), "only the timid about"); // who never take him on
  const [p] = braves();
  if (p !== q) { citizens.hold(p); [p.x, p.y, q.x, q.y] = [q.x, q.y, p.x, p.y]; }
  assert.ok(fight.provoke(p));
  step(5);
  assert.deepEqual([fight.foe === p, p.pose, fight.pursued], [true, POSE.GUARD, false]);
  const from = me.x, off = Math.sign(me.x - p.x);
  hold(off, 0);
  step(60); // a second: half of what a run takes to begin otherwise
  hold(0, 0);
  assert.ok(fight.pursued && p.pose === POSE.NONE, `pose ${p.pose}`);
  assert.ok((me.x - from) * off > 75, `${me.x - from} units: walking it is 60`);
});

test("somebody lies out cold where he set out: an ambulance comes and takes them, in hospital within 90 s; the wheel is not offered, a blow on its crew is grave", async () => {
  ({ city, clock } = await open());
  ({ me, citizens } = city);
  home(); hold(0, 0);
  const { ambulance, people, traffic, taking } = city, car = traffic.cars.find((c) => c.vehicle.id === "ambulance"), told = [], sirens = [], { set } = __g.sfx.siren;
  assert.ok(car.reserved && city.vehicles.includes(car), "it runs people over as any other");
  city.police.report = ({ what, p }) => told.push([what, p.id]);
  __g.sfx.siren.set = (id, v) => { sirens.push(ambulance.state); set(id, v); };
  about(1);
  const near = (p) => Math.hypot(p.x - centre().x, p.y - centre().y), all = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).filter((p) => p.move < 2 && !p.sink && !people.change(p.id));
  const p = all.sort((a, b) => near(a) - near(b))[0], { id } = p, crew = new Set(), from = clock.ms;
  citizens.knockOut(p);
  let dyed = false;
  const { part } = __g.gl;
  __g.gl.part = (...a) => { for (const c of crew) { const q = people.find(c); if (q && Math.abs(q.x - a[0]) < 1 && Math.abs(q.y - a[1]) < 1 && a[13] === 0 && a[12] === dyeOf(q.look, q.variant, true)) dyed = true; } part(...a); };
  assert.ok(until(() => {
    for (let i = 0; i < citizens.count; i++) if (ambulance.busy(citizens.at(i).id)) crew.add(citizens.at(i).id);
    assert.notEqual(taking.can, car);
    return people.change(id)?.what === "ward";
  }, 90 * 60), `still ${ambulance.state}`);
  __g.gl.part = part;
  assert.ok(clock.ms - from < 90000 && !people.find(id));
  assert.equal(crew.size, 2);
  assert.ok(dyed, "drawn in what they wear at work");
  assert.ok(until(() => ambulance.state === "off", 60 * 60), `still ${ambulance.state}`);
  for (const c of crew) assert.ok(!people.find(c) && !ambulance.busy(c));
  for (let i = 0; i < citizens.count; i++) assert.notEqual(citizens.at(i).by, "ambulance");
  assert.deepEqual([...new Set(sirens)], ["coming", "leaving"]);
  // again, and he hits one of them
  about(1);
  citizens.knockOut(Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).filter((q) => q.move < 2 && !q.sink).sort((a, b) => near(a) - near(b))[0]);
  const one = () => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).by === "ambulance" && ambulance.busy(citizens.at(i).id)) return citizens.at(i); return null; };
  assert.ok(until(one, 90 * 60));
  const m = one();
  for (let i = 0; i < 120 && !told.some(([what]) => what === "medic"); i++) { put(m.x - 18, m.y); if (i % 40 === 0) city.fight.punch(); step(); }
  assert.ok(told.some(([what, who]) => what === "medic" && ambulance.crewOnDuty(who)), JSON.stringify(told));
  __g.sfx.siren.set = set;
  city.fight.reset(); home();
  assert.ok(until(() => ambulance.state === "off", 200 * 60), `still ${ambulance.state}`);
  for (let i = 0; i < citizens.count; i++) assert.notEqual(citizens.at(i).by, "ambulance");
});

test("chased at the wheel: patrol cars come with their siren; fainting and waking far away, they let him go", async () => {
  store.clear();
  const { search } = location;
  location.search = "?autostart&drive=taxi&police=3";
  ({ city, health, stick, clock } = await open());
  ({ me } = city);
  location.search = search;
  hold(0, 0);
  const { patrol, police, driving } = city, on = () => patrol.units.filter((u) => u.car.placed), sirens = new Set(), { set, stop } = __g.sfx.siren;
  assert.ok(driving.on, "?drive put him at the wheel");
  assert.ok(until(() => police.state === "chase", 600), police.state);
  assert.ok(until(() => on().length > 0 && on().every((u) => u.car.siren) || police.state === "caught", 3600), `no patrol: ${police.state}`);
  assert.ok(on().length > 0);
  health.hit(1000, false, 0);
  assert.ok(until(() => health.phase === "alive" && health.value === health.max, 1200), health.phase);
  step(120);
  assert.equal(police.state, "calm");
  assert.ok(patrol.units.every((u) => !u.car.siren), "still wailing");
  step(600);
  assert.deepEqual([police.state, on().filter((u) => Math.hypot(u.car.x - centre().x, u.car.y - centre().y) < 400).length], ["calm", 0]);
  for (let i = 0; i < citizens.count; i++) assert.notEqual(city.citizens.at(i).by, "police");
  store.clear();
});

// A chase on foot, two stars, at a door: its officers on their way.
async function chasedAt(door, hour = 12) {
  store.clear();
  store.set("ciudad.clock", JSON.stringify({ v: 1, ms: 8 * DAY + hour * 60000 })); // a Tuesday
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  city.police.report = () => {};
  put(door.x, door.y); step();
  const { x, y, w, h } = __g.cam, area = { x: x - w, y: y - h, w: 2 * w, h: 2 * h };
  city.presence.clear(clock.ms, door.x, door.y, 20000); city.presence.fill(area, area); citizens.fill(area); step(3);
  city.police.alarm(2, centre());
  assert.ok(until(() => city.police.state === "chase", 600), city.police.state);
}
const theButton = () => { tapAt(__g.view.viewW - 46, __g.view.viewH - 46 - 76); step(2); };
const back = () => { listeners.input({ type: "down", key: "b" }); step(2); };
const drawnKino = () => { const { gl } = __g, { hero } = gl; let n = 0; gl.hero = (...a) => { n++; hero(...a); }; step(2); gl.hero = hero; return n > 0; };
const doorsOf = (kind) => JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.flatMap((l) => l.objects ?? []).filter((o) => o.type === "door" && o.properties?.some((q) => q.name === "shop" && q.value === kind));
const placesAt = (kind) => doorsOf(kind)[0];
// A shop's door where the button is up.
async function chasedAtShop() {
  for (const door of doorsOf("tienda").slice(0, 8)) {
    await chasedAt(door);
    if (city.shopping.at?.kind === "tienda") return;
  }
  assert.fail("no shop");
}

test("chased into a shop: not under their eyes; unseen he goes in, is not drawn, and they lose him; out too soon they see him again", async () => {
  await chasedAtShop();
  const { police, shopping } = city;
  const near = police.officerNear;
  police.officerNear = () => true;
  written.length = 0;
  theButton();
  assert.deepEqual([shopping.busy, shopping.inside], [false, null]);
  assert.ok(written.some((s) => s === "They can see you: lose them first" || s === "Lo están viendo: piérdalos primero"), "nothing says why");
  police.officerNear = () => false;
  theButton();
  assert.equal(shopping.inside?.kind, "tienda");
  assert.equal(drawnKino(), false, "drawn inside");
  step(120);
  back();
  assert.ok(drawnKino() && police.state === "chase", police.state);
  theButton();
  assert.ok(until(() => police.state === "calm", 30 * 60), police.state);
  assert.equal(shopping.busy, true, "the panel shut itself");
  assert.equal(police.heat, 2);
  police.officerNear = near;
  back();
  assert.ok(drawnKino());
  store.clear();
});

test("a stall hides nobody", async () => {
  await chasedAtShop();
  const { police, shopping, hawkers } = city;
  let found = false;
  for (const s of hawkers.stalls) {
    const at = s.place.buyers[0];
    if (!at || !isOpen("stall", s.place.sells, clock.minuteOfDay)) continue;
    put(at.x, at.y); step(); // the streets filled as after a fast travel: a stall is there only with its seller
    const { x, y, w, h } = __g.cam, area = { x: x - w, y: y - h, w: 2 * w, h: 2 * h };
    city.presence.clear(clock.ms, at.x, at.y, 20000); city.presence.fill(area, area); citizens.fill(area); step(3);
    if (shopping.at !== s.place) continue;
    police.officerNear = () => true; // it serves him all the same
    police.alarm(2, centre()); step(2);
    theButton();
    assert.ok(shopping.busy);
    assert.equal(shopping.inside, null);
    assert.ok(drawnKino(), "gone from sight at a stall");
    found = true;
    break;
  }
  assert.ok(found, "no open stall");
  store.clear();
});

test("chased into the cinema: the film ends the chase, nobody waits at the door and the stars are fewer", async () => {
  kino.plugins = { call: async (alias, call) => { if (call === "discover") return { items: [{ tmdb: 1, title: "La Noche", year: new Date().getUTCFullYear() }] }; throw new Error("no"); } };
  try {
    const door = placesAt("cine");
    await chasedAt(door, 14.5);
    await settle();
    step(5);
    const { police, movies, patrol } = city, at = clock.ms;
    police.officerNear = () => false;
    patrol.watching = () => false;
    theButton();
    assert.ok(movies.busy, "no listings");
    // the card of the film on sale
    for (let y = __g.view.viewH / 2; y < __g.view.viewH && !movies.away; y += 8) for (let x = __g.view.viewW / 2 - 280; x <= __g.view.viewW / 2 + 140 && !movies.away; x += 60) if (movies.busy) tapAt(x, y);
    assert.ok(movies.away, "no ticket");
    assert.ok(until(() => movies.watching, 120));
    assert.deepEqual([police.state, police.heat < 2, patrol.units.every((u) => !u.car.placed && !u.car.siren)], ["calm", true, true]);
    assert.ok(clock.ms - at > 60 * 1000);
    for (let i = 0; i < citizens.count; i++) assert.notEqual(citizens.at(i).by, "police");
    assert.ok(until(() => !movies.away, 600));
    step(60);
    assert.ok(drawnKino() && police.state === "calm");
  } finally { delete kino.plugins; store.clear(); }
});

test("the patrol wrecks his car: he gets out by himself and they catch him", async () => {
  store.clear();
  const { search } = location;
  location.search = "?autostart&drive=taxi&police=5";
  ({ city, health, stick, clock } = await open());
  ({ me, citizens } = city);
  location.search = search;
  const { patrol, police, driving, carhits } = city, loose = () => patrol.units.find((u) => u.mode === "loose");
  assert.ok(until(() => police.state === "chase", 600), police.state);
  carhits.bump(driving, driving.x, driving.y, 99); // one more blow and it is done for
  let bumped = false;
  const bump = carhits.crash;
  carhits.crash = (thing, ...a) => { if (thing === driving && loose()) bumped = true; bump(thing, ...a); };
  // he dawdles up the street, so that it goes for his car
  hold(driving.hx, driving.hy);
  assert.ok(until(() => { stick.strength = driving.on && !carhits.broken(driving) ? 0.25 : 0; return !driving.on || police.state === "caught"; }, 90 * 60), `${police.state} ${patrol.units.map((u) => u.mode)}`);
  hold(0, 0);
  assert.ok(bumped, "the patrol never touched him");
  assert.ok(!driving.on, "still at the wheel");
  assert.ok(until(() => police.state === "caught", 90 * 60), police.state);
  carhits.crash = bump;
  store.clear();
});

test("calm, he drives into an ordinary police car: two stars at once, and once he stands its two officers get out", async () => {
  store.clear();
  const { search } = location;
  location.search = "?autostart&drive=taxi&at=60,228"; // Carrera 30, eastwards
  ({ city, health, stick, clock } = await open());
  ({ me, citizens } = city);
  location.search = search;
  const { police, driving, traffic } = city;
  police.report = __g.report;
  step(600);
  assert.deepEqual([police.state, police.heat], ["calm", 0]);
  const car = traffic.cars.find((c) => c.placed && !c.reserved && c.vehicle.kind === "car" && Math.abs(c.hx * c.hy) < 0.01);
  car.vehicle = VEHICLES.find((v) => v.id === "police");
  car.cruise = car.speed = 0;
  driving.enter(driving.vehicle, car.x - car.hx * 200, car.y - car.hy * 200, car.angle, "his");
  for (const c of traffic.cars) if (c !== car && c.placed && Math.hypot(c.x - driving.x, c.y - driving.y) < 300) traffic.remove(c); // the street between them is free
  hold(car.hx, car.hy);
  let fast = 0;
  assert.ok(until(() => { car.speed = 0; if (driving.crashes.count) return true; fast = Math.abs(driving.speed); return false; }, 200), "he never reaches it");
  hold(0, 0);
  step(2);
  assert.ok(fast >= 100, `${fast}`);
  assert.deepEqual([police.state, police.heat], ["chase", 2]);
  const near = () => police.crew.filter((m) => Math.hypot(m.p.x - car.x, m.p.y - car.y) < 96).length;
  assert.ok(until(() => Math.abs(driving.speed) < 25, 300), "he never stands");
  assert.ok(until(() => near() >= 2, 300), `${near()} out, ${police.crew.length} after him, ${police.state}, car ${car.placed} ${car.loose} ${car.halted}`);
  assert.ok(until(() => !driving.on, 600), `still at the wheel, ${police.state}`); // they pull him out of it
  store.clear();
});

// Calm, no stars, on foot beside an ordinary police car that stands, nobody else in the way of his blow.
async function besidePolice(wait = 0, moving = false) {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  city.police.report = __g.report;
  hold(0, 0); step(wait);
  const { traffic } = city;
  const side = (c) => ({ x: c.x - c.hy * (c.vehicle.width / 2 + 10), y: c.y + c.hx * (c.vehicle.width / 2 + 10) });
  const clear = (c) => { const at = side(c), col = Math.floor(at.x / 32), row = Math.floor(at.y / 32); return c.placed && Math.abs(c.hx * c.hy) < 0.01 && !isSolidCell(grid, col, row) && !grid.buckets?.[row * grid.cols + col]; };
  let car;
  for (let i = 0; i < 40 && !car; i++) { // by one place and another until there is one
    until(() => (car = traffic.cars.find((c) => c.vehicle.id === "police" && clear(c))), 600);
    if (!car) { const other = traffic.cars.filter((c) => c.placed)[i % 7]; if (other) put(other.x, other.y); }
  }
  assert.ok(car, "no police car to hit");
  if (!moving) car.cruise = car.speed = 0;
  const at = side(car);
  put(at.x, at.y);
  for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.hypot(p.x - at.x, p.y - at.y) < 60) { p.x += 200; } }
  hold(car.hy, -car.hx); step(2); hold(0, 0); // facing it
  if (!moving) step(2);
  return car;
}
const officersBy = (car) => city.police.crew.filter((m) => m.p && Math.hypot(m.p.x - car.x, m.p.y - car.y) < 3 * 32).length;

test("he hits a police car: two officers get out of it and come after him", async () => {
  const car = await besidePolice(), { police } = city, { dismount } = police;
  let fromCars = 0; // not those who were on their way on foot
  police.dismount = (doors) => { const n = dismount(doors); fromCars += n; return n; };
  assert.deepEqual([police.state, police.heat, city.driving.on], ["calm", 0, false]);
  city.fight.punch();
  assert.ok(until(() => police.state === "chase", 60), police.state);
  assert.equal(police.heat, 2);
  assert.ok(until(() => officersBy(car) === 2, 300), `${police.crew.length} out`);
  assert.equal(fromCars, 2, "not out of the car");
  assert.ok(until(() => police.state === "caught", 900), police.state);
  store.clear();
});

// A new page at home, calm, and two officers sent for him.
async function soughtOnFoot(off) { // off: [cells east, cells south] of where he starts
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  hold(0, 0);
  if (off) {
    const c0 = Math.floor(centre().x / 32) + off[0], r0 = Math.floor(centre().y / 32) + off[1];
    spot: for (let far = 0; far < 12; far++) for (let r = -far; r <= far; r++) for (let q = -far; q <= far; q++) if (citizens.kindAt((c0 + q + 0.5) * 32, (r0 + r + 0.5) * 32) === 2) { put((c0 + q + 0.5) * 32, (r0 + r + 0.5) * 32); break spot; }
    step(200);
  }
  city.police.alarm(2, centre());
}

test("chased on foot: they hit him, he falls, the box opens with him lying there; he pays and is on his feet with 30", async () => {
  await soughtOnFoot();
  const { police, policeHud } = city, { gl, sfx } = __g, { hero } = gl, { play } = sfx, ui = els.ui.getContext("2d"), shade = ui.createRadialGradient;
  const heard = [];
  let lies = null, darkened = 0;
  sfx.play = (name, at) => { heard.push(name); play(name, at); };
  assert.ok(until(() => police.state === "caught", 5400), `${police.state}, ${health.value}`);
  assert.deepEqual([health.value, health.phase], [0, "off"], "caught on his feet");
  assert.ok(heard.filter((n) => n === "hit").length >= 8, "they never hit him"); // their blows, as fight.mjs's are heard
  gl.hero = (...a) => { lies = a[9]; hero(...a); };
  const { viewW, viewH } = __g.view;
  ui.createRadialGradient = (...a) => { if (a[0] === viewW / 2 && a[1] === viewH / 2) darkened++; return shade(...a); }; // the dark about the whole screen, not the glow of a panel's picture
  const at = clock.ms;
  step(120);
  assert.deepEqual([lies, darkened, health.phase, clock.ms - at], [true, 0, "off", 0], "not lying there, in the light, with the clock standing");
  assert.ok(!heard.includes("fall"), "heard as a fall to the hospital");
  gl.hero = hero; ui.createRadialGradient = shade; sfx.play = play;
  police.offer.crooked = police.offer.canPay = true; // whoever got there: one who takes money
  step(2);
  const pay = policeHud.buttons.find((b) => b.key === "pay") ?? assert.fail(JSON.stringify(policeHud.buttons.map((b) => b.key)));
  tapAt(pay.x + pay.w / 2, pay.y + pay.h / 2);
  step(2);
  assert.deepEqual([police.state, health.phase, Math.floor(health.value)], ["calm", "alive", 30]);
  store.clear();
});

test("an officer he knocks out drops no money", async () => {
  await soughtOnFoot();
  const { police, cops, fight, purse } = city, { money } = city.people, { has } = money;
  money.has = () => true; // whoever else lay there would leave their bills
  const met = new Set(), down = () => [...met].find((p) => p.pose === POSE.DOWN && p.energy === 0 && p.out > 0); // out of the crew once down
  assert.ok(until(() => cops.rival(centre().x, centre().y), 3600), "nobody at him");
  let officer = null;
  for (let i = 0; i < 3600 && !officer; i++) { if (i % 24 === 0) fight.punch(); health.heal(health.max); step(); for (const m of police.crew) met.add(m.p); officer = down(); }
  assert.ok(officer, "none knocked out");
  for (let i = 0; i < 360; i++) { health.heal(health.max); step(); assert.equal(purse.count, 0, "his bills are out"); }
  assert.ok(officer.pose === POSE.DOWN && officer.out > 0, "he did not lie long enough");
  money.has = has;
  store.clear();
});

test("with an officer on him he does not go into a shop", async () => {
  await chasedAtShop();
  const { police, cops, shopping } = city, { officerNear } = police, { rival } = cops;
  police.officerNear = () => false; // only the one on him is in the way
  cops.rival = () => police.crew[0].p;
  step(2);
  theButton();
  assert.deepEqual([shopping.busy, shopping.inside], [false, null]);
  cops.rival = rival;
  step(2);
  theButton();
  assert.equal(shopping.inside?.kind, "tienda");
  police.officerNear = officerNear;
  store.clear();
});

// Every few frames, on to the cell he can walk to that is furthest from the officers; stopped by something, a step aside; before what is coming, he waits.
function lookingRunner() {
  const W = 101, H = 50, AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  let path = [], goal = 0, frame = 0, dodge = 0, way = 0, was = centre(), waits = false;
  function press(d) {
    const c = centre(), [x, y] = AROUND[way = d], n = Math.hypot(x, y), at = (far) => threat(city.vehicles, c.x + x / n * far, c.y + y / n * far, null, 32);
    waits = [32, 64].some(at) && !at(0); // a bus would knock him out: not into its way, though out of it if he is in it
    if (waits) hold(0, 0); else hold(x / n, y / n);
  }
  const free = (c, r) => [1, 2, 3].includes(city.citizens.kindAt((c + 0.5) * 32, (r + 0.5) * 32)) && !boxSolid(city.footGrid, { x: (c + 0.5) * 32 - me.w / 2, y: (r + 0.5) * 32 - me.h / 2, w: me.w, h: me.h });
  function plan() {
    const k = centre(), c0 = Math.floor(k.x / 32) - H, r0 = Math.floor(k.y / 32) - H, came = new Int32Array(W * W).fill(-2), far = new Int32Array(W * W), todo = [H * W + H];
    const crew = city.police.crew.map((m) => [Math.floor(m.p.x / 32) - c0, Math.floor(m.p.y / 32) - r0]), off = (c, r) => Math.min(99, ...crew.map(([u, v]) => Math.hypot(u - c, v - r)));
    let best = todo[0], most = -Infinity;
    came[best] = -1;
    for (const n of todo) {
      const c = n % W, r = (n - c) / W, worth = Math.min(off(c, r), 45) - far[n] * 0.15;
      if (far[n] < 60 && worth > most) { most = worth; best = n; }
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = c + dc, b = r + dr, m = b * W + a;
        if (a < 0 || b < 0 || a >= W || b >= W || came[m] !== -2 || !free(c0 + a, r0 + b) || (far[n] < 3 && off(a, b) < 1.2)) continue;
        came[m] = n; far[m] = far[n] + 1; todo.push(m);
      }
    }
    path = []; goal = 0;
    for (let n = best; n >= 0; n = came[n]) path.unshift([(c0 + n % W + 0.5) * 32, (r0 + Math.floor(n / W) + 0.5) * 32]);
  }
  return () => {
    if (frame++ % 4) return;
    const c = centre();
    if (frame % 32 === 1) { if (frame > 1 && !dodge && !waits && !city.fight.busy && Math.hypot(c.x - was.x, c.y - was.y) < 14) { dodge = 10; way = (way + (frame % 64 === 1 ? 2 : 6)) % 8; } was = c; }
    if (dodge) { if (!--dodge) path = []; return press(way); }
    if (goal >= path.length - 2 || frame % 360 === 1) plan();
    while (goal < path.length - 1 && Math.hypot(path[goal][0] - c.x, path[goal][1] - c.y) < 20) goal++;
    press((Math.round(Math.atan2(path[goal][1] - c.y, path[goal][0] - c.x) / (Math.PI / 4)) + 8) % 8);
  };
}

test("he knocks one out, runs, and gets away", async () => {
  await soughtOnFoot([-30, 10]); // a place he gets clear from at once: every city opened here weighs on a file already near its 8 GB
  const { police, cops, fight } = city;
  police.report = __g.report;
  assert.ok(until(() => cops.rival(centre().x, centre().y), 3600), "nobody at him");
  const { update } = city.taking, free = new Set(); // what taking was told while officers were at him
  city.taking.update = (dt, ready, push) => { if (!fight.foe && cops.rival(centre().x, centre().y)) free.add(ready); return update(dt, ready, push); };
  const met = new Set();
  for (let i = 0; i < 3600 && !police.lull && police.state === "chase"; i++) {
    for (const m of police.crew) met.add(m.id);
    if (i % 24 === 0) fight.punch();
    step();
  }
  assert.deepEqual([police.state, police.heat, police.lull, health.value > 0], ["chase", 4, 1, true]);
  assert.ok([...met].some((id) => memory.records(id).some((e) => e.what === "lost_to_kino" && e.by === "kino")), "not remembered");
  assert.deepEqual([...free], [false], "his hands are free with officers at him");
  city.taking.update = update;
  // He looks where he goes: run blind down the street he meets one head on. Whether officers or a bus lay him out on the way hangs on where everybody
  // happens to be (some half of the runs, at this pace and the old one): from a few places, one of which has to get him clear.
  let away = false;
  for (const off of [null, [40, 0], [3, -40], [25, 25], [-10, -20]]) { // null: where he already is
    if (away) break;
    if (off) {
      store.clear();
      await soughtOnFoot(off);
      const { police: p, cops: c } = city;
      p.report = __g.report;
      assert.ok(until(() => c.rival(centre().x, centre().y), 3600), "nobody at him");
      for (let i = 0; i < 3600 && !p.lull && p.state === "chase"; i++) { if (i % 24 === 0) city.fight.punch(); step(); }
    }
    const from = centre(), runner = lookingRunner(), now = city.police;
    assert.ok(until(() => { runner(); return now.state !== "chase"; }, 90 * 60), "no end to it");
    away = now.state === "calm" && now.heat === 4 && health.phase === "alive" && Math.hypot(centre().x - from.x, centre().y - from.y) > 500;
    hold(0, 0);
  }
  assert.ok(away, "he never got away");
  store.clear();
});

test("a punch on somebody else's car, no police about: as before", async () => {
  await besidePolice();
  const { police, traffic, carhits } = city, car = traffic.cars.find((c) => c.placed && c.vehicle.id === "taxi" && Math.abs(c.hx * c.hy) < 0.01);
  assert.ok(car, "no taxi");
  car.cruise = car.speed = 0;
  city.patrol.sees = () => false;
  const told = [];
  police.report = ({ what, p }) => told.push([what, p.id]);
  put(car.x - car.hy * (car.vehicle.width / 2 + 10), car.y + car.hx * (car.vehicle.width / 2 + 10));
  for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.hypot(p.x - centre().x, p.y - centre().y) < 60) p.x += 200; }
  hold(car.hy, -car.hx); step(2); hold(0, 0); step(2);
  city.fight.punch();
  assert.ok(until(() => carhits.star, 40), "the punch never landed");
  step(40);
  const id = carhits.driver(car);
  assert.ok(told.every(([, who]) => who === id) && told.length > 0 === id >= 0, `told of more than its driver: ${JSON.stringify(told)}`);
  store.clear();
});

// At the wheel, nobody else on the move: a crash of his into that car, as driving.mjs would tell it, taken by main.js in the next frame.
async function atWheel() {
  store.clear();
  const { search } = location;
  location.search = "?autostart&drive=taxi&at=60,228"; // Carrera 30, eastwards
  ({ city, health, stick, clock } = await open());
  ({ me, citizens } = city);
  location.search = search;
  hold(0, 0); step(600);
  city.traffic.update = noop;
  return city;
}
// `ahead` of him, so far, and coming at him when `speed`.
function ahead(car, { speed = 0, far = 50 } = {}) {
  const { driving } = city;
  Object.assign(car, { placed: true, x: driving.x + driving.hx * far, y: driving.y + driving.hy * far, hx: -driving.hx, hy: -driving.hy, angle: driving.angle + Math.PI, speed });
  return car;
}
function crashInto(car, blow) {
  const { driving } = city, { update } = driving;
  driving.update = (...a) => {
    update(...a);
    driving.update = update;
    driving.crashes[0] = { car, blow, x: driving.x + driving.hx * 25, y: driving.y + driving.hy * 25, nx: -driving.hx, ny: -driving.hy };
    driving.crashes.count = 1;
  };
  step(1);
  assert.equal(driving.update, update, "no update at the wheel");
}
const taxiAbout = () => city.traffic.cars.find((c) => c.placed && c.vehicle.id === "taxi");

test("a hard crash into a car with a driver is told twice and drawn once", async () => {
  await atWheel();
  const { police, carhits, driving } = city, car = ahead(taxiAbout()), told = [], real = __g.report;
  police.report = (r) => { told.push(r.what); real(r); };
  city.patrol.sees = () => false;
  let seer = null; // somebody who sees it, on the pavement or wherever beside him
  for (let id = 1; !seer && id < 900; id++) seer = citizens.arrive(id, driving.x - driving.hx * 30, driving.y - driving.hy * 30);
  assert.ok(seer, "nobody can be brought");
  const draws = police.draws;
  crashInto(car, 200);
  assert.deepEqual(told, ["vehicle", "vehicle"], `driver ${carhits.driver(car)}`);
  assert.equal(police.draws - draws, police.state === "coming" ? 2 : 1, police.state); // called in, there is one more draw: how long they take
  store.clear();
});

test("theirs runs into him: patrol.rammed; the damage goes by no more than 1.5 RAM of the stars; and what he hits sliding from it is not his offence", async () => {
  await atWheel();
  const { police, carhits, patrol, driving, shove } = city, theirs = patrol.units[0].car, rammed = [];
  patrol.rammed = (car) => rammed.push(car);
  patrol.update = noop; police.update = noop;
  const takes = { 1: [6, 20], 2: [9, 20], 3: [14, 26], 4: [18, 33], 5: [24, 42] };
  const health = () => { let h = 100; const { crash } = carhits; carhits.crash = (thing, blow, x, y) => { if (thing !== driving) return crash(thing, blow, x, y); h = 100 - Math.max(0, Math.round((blow - 40) * 0.3)); }; /* his is only read: twelve rams would end it */ return () => { carhits.crash = crash; return 100 - h; }; };
  for (const [heat, [low, high]] of Object.entries(takes)) for (const blow of [60, 150, 350]) {
    Object.defineProperty(police, "heat", { get: () => +heat, configurable: true });
    step(40); // past the last bump
    const taken = health();
    driving.speed = 0;
    crashInto(ahead(theirs, { speed: 120 }), blow);
    const took = taken();
    assert.ok(took >= low && took <= high && (blow > 60 || took === low) && (blow < 350 || took === high), `${heat} stars at ${blow}: ${took}`);
  }
  assert.equal(rammed.length, 15);
  Object.assign(theirs, { placed: false, x: -1e9, y: -1e9 });
  // sliding from that ram, into somebody's car
  assert.ok(driving.sliding, "not pushed");
  const told = [], car = ahead(taxiAbout()), dents = carhits.look(car).dents;
  police.report = (r) => told.push(r.what);
  let pushed = false;
  const { hit } = shove;
  shove.hit = (...a) => { pushed = true; return hit(...a); };
  crashInto(car, 200);
  assert.deepEqual([told, carhits.look(car).dents > dents, pushed], [[], true, true]);
  // at rest again, it is
  step(120);
  crashInto(ahead(taxiAbout()), 200);
  assert.ok(told.includes("vehicle"), `${told}`);
  store.clear();
});

test("rammed into the car just ahead of his: no report, and that one is dented and pushed", async () => {
  await atWheel();
  const { police, carhits, patrol, driving, shove } = city, told = [];
  patrol.update = noop; police.update = noop;
  for (const c of city.traffic.cars) if (c.placed && Math.hypot(c.x - driving.x, c.y - driving.y) < 300 && c.vehicle.id !== "taxi") city.traffic.remove(c);
  const next = taxiAbout(), car = ahead(next, { far: (driving.vehicle.length + next.vehicle.length) / 2 + 6 }), theirs = patrol.units[0].car;
  Object.assign(theirs, { placed: true, x: driving.x - driving.hx * ((driving.vehicle.length + theirs.vehicle.length) / 2 - 6), y: driving.y - driving.hy * ((driving.vehicle.length + theirs.vehicle.length) / 2 - 6), hx: driving.hx, hy: driving.hy, angle: driving.angle, speed: 380 });
  driving.speed = 190; // on his way, as one who flees
  police.report = (r) => told.push(r.what);
  let pushed = 0, hit = shove.hit;
  shove.hit = (c, ...a) => { pushed += c === car; return hit(c, ...a); };
  const dents = carhits.look(car).dents;
  step(1); // the ram: driving.mjs tells it, and he is pushed
  Object.assign(theirs, { placed: false, x: -1e9, y: -1e9 }); // it hangs back
  step(19);
  assert.ok(pushed && carhits.look(car).dents > dents, `never into it: pushed ${pushed}`);
  assert.deepEqual(told, []);
  store.clear();
});

test("from 90 units off the button is there at once, they stop, and pressing it begins the talk", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  city.fight.reset();
  hold(0, 0);
  await new Promise((r) => setTimeout(r, 100)); // the words of the talks are loaded behind the walk
  step(60);
  const fits = (q) => q.move === 1 && !q.pose && !q.sink && !(q.out > 0) && !(q.scared > 0) && !(q.after > 0) && !(q.wary > 0) && !citizens.held(q) && !citizens.inStreet(q) && citizens.atEase(q) && !(q.curb >= 0);
  let p = null;
  for (let round = 0; round < 60 && !p; round++, step(60)) for (const q of people().filter(fits)) {
    put(q.x - 90, q.y);
    step(1);
    if (!fits(q) || !__g.talking.can(q.id)) continue;
    talkButton = null;
    tap(q);
    step(2);
    if (card.id === q.id) { p = q; break; }
  }
  assert.ok(p, "nobody walking 90 units from him");
  assert.ok(talkButton, "no button in the two frames after the tap");
  const from = { x: p.x, y: p.y };
  step(90);
  assert.ok(Math.hypot(p.x - from.x, p.y - from.y) <= 32, `walked on ${Math.hypot(p.x - from.x, p.y - from.y)}`);
  tapAt(talkButton.x + talkButton.w / 2, talkButton.y + talkButton.h / 2);
  step(2);
  assert.equal(__g.talking.on, true, "the button does not start a talk");
  __g.talking.stop();
});

test("the cars and bikes in the lots between buildings are real ones: the button beside them, and one driven out to the road", async () => {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { standing, taking, driving, footGrid } = city, objects = JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.flatMap((l) => l.objects ?? []);
  const lots = objects.filter((o) => o.type === "car" || o.type === "moto"), real = [], none = [];
  // Beside it, on a side where he can stand.
  const beside = (t) => [1, -1].map((s) => ({ x: t.x + s * (t.vehicle.width / 2 + 7), y: t.y })).find((p) => !boxSolid(grid, { x: p.x - me.w / 2, y: p.y - me.h / 2, w: me.w, h: me.h }));
  for (const o of lots) {
    const t = standing.list.find((t) => t.parked && Math.hypot(t.x - o.x, t.y - o.y) < 8), p = t && beside(t);
    if (!t) continue;
    real.push(t);
    assert.equal(t.kind, o.type);
    // nothing solid is under it but its own box
    assert.ok(!boxSolid(withRects(grid, [], (q) => q.x === t.x - t.h / 2 && q.y === t.y - t.w / 2 && q.w === t.h), { x: t.x - t.h / 2 + 0.01, y: t.y - t.w / 2 + 0.01, w: t.h - 0.02, h: t.w - 0.02 }), `${o.type} ${o.x},${o.y} on something`);
    if (!p) continue;
    put(p.x, p.y); taking.update(16, true, 0);
    if (!taking.can || Math.hypot(taking.can.x - p.x, taking.can.y - p.y) > 40) none.push(`${o.x},${o.y}`);
  }
  assert.ok(real.length >= 60, `${real.length} of ${lots.length}`);
  assert.deepEqual(none, []);
  // One of them, with a straight way to a lane ahead or behind.
  const way = (t) => [-1, 1].find((s) => { for (let d = 0; d < 300; d += 4) { const y = t.y + s * d; if (city.isLane(Math.floor(t.x / 32), Math.floor(y / 32))) return true; if (d >= 60 && boxSolid(grid, { x: t.x - 15.5, y: y - 29, w: 31, h: 58 })) return false; } return false; });
  const t = real.find((t) => t.kind === "car" && beside(t) && way(t)), s = t && way(t);
  assert.ok(t, "none with a straight way out");
  const from = beside(t);
  put(from.x, from.y); step(2);
  assert.ok(until(() => taking.can === t, 60));
  assert.ok(taking.press());
  assert.ok(until(() => driving.on, 400), "never got in");
  assert.equal(driving.uid, t.uid);
  hold(0, s);
  assert.ok(until(() => city.isLane(Math.floor(driving.x / 32), Math.floor(driving.y / 32)), 400), `stuck at ${driving.x},${driving.y}`);
  hold(0, 0);
  driving.leave();
  // Each of them, one at a time: whoever is offered its wheel gets in, and it is back the next day.
  let day = 100;
  const back = (q) => { for (let k = 0; k < 2; k++) standing.tidy(() => false, day++, 500); return standing.list.includes(q); }, gone = [], stuck = [], entered = [];
  back(t);
  for (const q of real) { if (!standing.list.includes(q)) { gone.push(`${q.x},${q.y}`); continue; }
    const at = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => ({ x: q.x + i * (q.vehicle.width / 2 + 7), y: q.y + j * (q.vehicle.length / 2 + 7) }))
      .find((p) => { if (boxSolid(footGrid, { x: p.x - me.w / 2, y: p.y - me.h / 2, w: me.w, h: me.h })) return false; put(p.x, p.y); taking.update(16, true, 0); return taking.can === q; });
    if (at) {
      taking.press();
      for (let k = 0; k < 400 && !driving.on; k++) { taking.update(16, true, 0); moveBox(me, taking.dx, taking.dy, footGrid); }
      if (driving.on) { entered.push(q); driving.leave(); } else { stuck.push(`${q.x},${q.y}`); taking.stop(); }
    }
    standing.take(q);
    if (!back(q)) gone.push(`${q.x},${q.y}`);
  }
  console.log(`lots: ${entered.length} of ${city.parked.lots.length} entered, ${city.parked.lots.length - gone.length} back`);
  assert.ok(entered.length >= 60, `${entered.length} entered`);
  assert.deepEqual([stuck, gone], [[], []]);
  store.clear();
});

// The title, from the city: its button is back on the page.
function atTitle(back) {
  back();
  step(30);
  assert.ok(shell.enter.parent && shell.intro.up === false, "not at the title");
  assert.ok(shell.el("go"), "no button");
}

// At the wheel of a taxi with "Trabajar" put on, standing on a long road until somebody calls and has got in.
async function fare(before) {
  store.clear();
  location.search = "?autostart&drive=taxi";
  ({ city, health, stick, clock, memory, card } = await open());
  before?.();
  location.search = "?autostart";
  ({ me, citizens, grid, dip } = city);
  const { driving, taxi } = city;
  written.length = 0; step(2);
  assert.ok(workAt && !driving.working, "off when he gets in");
  assert.ok(written.some((w) => /^(Con este taxi podría trabajar un rato\.|I could work a while with this taxi\.)$/.test(w)), "Kino says nothing of the taxi");
  written.length = 0; tapAt(workAt.x, workAt.y); step(2);
  assert.ok(written.some((w) => /^(A ver quién necesita taxi\.|Let's see who needs a taxi\.)$/.test(w)), "nothing said as he puts it on");
  assert.ok(driving.working, "the button does not put it on");
  assert.ok(written.some((w) => /^(Trabajando|Working)$/.test(w)), "the button does not say he is at it");
  assert.ok(until(() => taxi.state === "hailing", 3600), `nobody calls: ${taxi.state}`);
  const p = taxi.client.p, id = taxi.client.id, seen = toView(p.x, p.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 });
  assert.ok(seen.x >= 40 && seen.x <= __g.view.viewW - 40 && seen.y >= 40 && seen.y <= __g.view.viewH - 40, `who calls is not in sight: ${seen.x},${seen.y} of ${__g.view.viewW}x${__g.view.viewH}`);
  written.length = 0; step(2);
  assert.ok(written.some((w) => /Taxi!/.test(w)), "no mark over who calls");
  // Stopped on the road beside them.
  const c = Math.floor(p.x / 32), r = Math.floor(p.y / 32), [dx, dy] = [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 2], [0, -2], [2, 0], [-2, 0]].find(([x, y]) => citizens.kindAt((c + x + 0.5) * 32, (r + y + 0.5) * 32) === 1);
  driving.x = (c + dx + 0.5) * 32; driving.y = (r + dy + 0.5) * 32; driving.speed = 0;
  assert.ok(until(() => taxi.state === "riding", 600), `not in: ${taxi.state}`);
  return { driving, taxi, id };
}

const inStreet = (id) => Array.from({ length: citizens.count }, (_, i) => citizens.at(i).id).includes(id);

test("at the wheel of a taxi: somebody calls, gets in, is taken there on time and pays; the taxi takes three times the knocks", async () => {
  const chosen = { x: 100, y: 100, name: { es: "Allá", en: "There" } }; // what he had chosen on the map before
  const { driving, taxi, id } = await fare(() => __g.guide.set(chosen)), { wallet } = city.people.money, { to, fare: meter } = taxi.ride;
  assert.deepEqual([__g.guide.to.x, __g.guide.to.y, __g.guide.to.name], [to.x, to.y, to.name], "not led to where they go");
  written.length = 0; step(30);
  assert.ok(__g.guide.route, "no way to where they go");
  assert.ok(taxi.ride.total >= 15000 + __g.guide.route.length / 80 * 1000, "no time for the way there is");
  assert.ok(!inStreet(id), "in the taxi and in the street");
  assert.ok(written.includes(to.name.es) || written.includes(to.name.en), "no panel");
  city.carhits.bump(driving, driving.x, driving.y, 40); // any other car is dented by that
  assert.equal(city.carhits.look(driving).dents, 0);
  const { update } = driving;
  driving.update = (...a) => { update(...a); driving.hit = 120; };
  step();
  driving.update = update;
  assert.equal(taxi.ride.knocks, 1, "a knock of his is not told to the ride");
  const had = wallet.balance;
  driving.x = to.x; driving.y = to.y; driving.speed = 0;
  assert.ok(until(() => !taxi.client, 60), "not there");
  assert.equal(__g.guide.to, chosen, "what he had chosen does not come back");
  assert.equal(wallet.balance - had, meter + Math.round(meter / 4 / 500) * 500 - meter / 10);
  assert.ok(inStreet(id), "not out into the street");
  // One after another, without touching the button; with two stars and the police only on their way too.
  assert.ok(driving.working);
  const law = Object.getOwnPropertyDescriptor(city.police, "state");
  Object.defineProperty(city.police, "state", { configurable: true, enumerable: true, get: () => "coming" });
  assert.ok(until(() => taxi.state === "hailing", 3600), `nobody after the first: ${taxi.state}`);
  Object.defineProperty(city.police, "state", law);
  driving.leave(); step(2);
  driving.enter(VEHICLES.find((v) => v.id === "taxi"), driving.x, driving.y, 0, "again"); step(2);
  assert.ok(!driving.working, "still on after getting in again");
  store.clear();
});

test("who may hail a taxi: not whoever goes about looking for the car he took, nor who is behind the minimap", async () => {
  const { id } = await fare(), { viewW } = __g.view, p = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).find((q) => q.id !== id && city.mayHail(q));
  assert.ok(p, "nobody to try with");
  const { onFoot } = city.carhits, { x, y } = p;
  city.carhits.onFoot = (who) => who === p.id;
  assert.equal(city.mayHail(p), false, "the robbed driver hails him");
  city.carhits.onFoot = onFoot;
  // Somebody whose mark would be in that part of the screen, by the view's own measure.
  const stand = (fits) => {
    for (let dx = -700; dx <= 700; dx += 4) for (let dy = -500; dy <= 500; dy += 4) {
      p.x = x + dx; p.y = y + dy;
      const at = toView(p.x, p.y, __g.cam, viewW, __g.view.viewH, { x: 0, y: 0 }), top = toView(p.x, p.y, __g.cam, viewW, __g.view.viewH, { x: 0, y: 0 }, 26 * BODY).y - 30;
      if (fits(at.x, top)) return true;
    }
    return false;
  };
  assert.ok(stand((vx, top) => vx > viewW - 150 && vx < viewW - 130 && top > 90 && top < 160));
  assert.equal(city.mayHail(p), false, "under the minimap");
  assert.ok(stand((vx, top) => vx > viewW - 220 && vx < viewW - 170 && top > 20 && top < 60));
  assert.equal(city.mayHail(p), true, "left of the minimap, high up");
  p.x = x; p.y = y;
  store.clear();
});

test("the police come: they get out and do not pay", async () => {
  const { taxi, id } = await fare(), { wallet } = city.people.money, had = wallet.balance;
  city.police.alarm(2, centre()); step(3);
  assert.deepEqual([taxi.client, wallet.balance - had, inStreet(id)], [null, 0, true]);
  store.clear();
});

test("a taxi's rider stays through a fine; into the lake, out they get and the ride is over", async () => {
  const { driving, taxi, id } = await fare(), { wallet } = city.people.money, had = wallet.balance;
  city.police.pullOver("red"); step(3);
  assert.equal(taxi.state, "riding", "a fine frightens who rides");
  const jetty = JSON.parse(readFileSync(new URL("assets/city.tmj", game))).layers.flatMap((l) => l.objects ?? []).find((o) => o.type === "jetty");
  const { end } = taxi;
  let ended = 0;
  taxi.end = () => { ended++; end(); };
  for (let r = 4; r < 16 && !city.dip.sinking; r += 2) for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const x = jetty.x + jetty.width / 2 - dx * r * 32, y = jetty.y + jetty.height / 2 - dy * r * 32;
    if (city.dip.sinking || isSolidCell(grid, Math.floor(x / 32), Math.floor(y / 32))) continue;
    driving.enter(driving.vehicle, x, y, Math.atan2(dx, -dy), "lake");
    hold(dx, dy);
    until(() => city.dip.sinking, 200);
    hold(0, 0);
  }
  step(2);
  taxi.end = end;
  assert.ok(!driving.on, "he never gets to the water");
  assert.deepEqual([ended, taxi.client, wallet.balance - had, citizens.ready(id) || inStreet(id)], [1, null, 0, true]);
  until(() => !city.dip.sinking, 100);
  store.clear();
});

test("who serves at a stall does not leave it to hail a taxi", async () => {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  let p = null;
  for (const s of city.hawkers.stalls) {
    const at = s.place.buyers[0];
    if (!isOpen("stall", s.place.sells, clock.minuteOfDay) || !at) continue;
    put(at.x, at.y); step(); // the eye is there: the streets are filled as after a fast travel
    const { x, y, w, h } = __g.cam, area = { x: x - w, y: y - h, w: 2 * w, h: 2 * h };
    city.presence.clear(clock.ms, at.x, at.y, 20000); city.presence.fill(area, area); citizens.fill(area); step(3);
    if ((p = attendant(citizens, s.place.seller))) break;
  }
  assert.ok(p, "nobody serves at any stall");
  assert.equal(city.mayHail(p), false);
  const { x } = p;
  p.x += 40;
  assert.equal(city.mayHail(p), true, "the same one, away from the stall, may not either: the test proves nothing");
  p.x = x;
});

test("inside Kino back leaves from the title, and its plugins are Kino's own", async () => {
  const own = { call: async () => { throw new Error("none here"); } }, { exit } = kino.app;
  let exits = 0;
  kino.plugins = own;
  kino.app.exit = () => exits++;
  await open();
  atTitle(() => listeners.input({ type: "down", key: "b" }));
  listeners.input({ type: "down", key: "b" });
  assert.equal(exits, 1);
  assert.equal(kino.plugins, own);
  kino.app.exit = exit;
});

test("vibration is on the title only with a motor; with a Kino that has no haptics the game goes as before", async () => {
  await open();
  atTitle(() => listeners.input({ type: "down", key: "b" }));
  assert.ok(shell.el("buzz"), "no button");
  const haptics = kino.haptics;
  delete kino.haptics;
  const g = await open();
  g.city.fight.punch();
  step(60);
  atTitle(() => listeners.input({ type: "down", key: "b" }));
  assert.ok(!shell.el("buzz"), "a button with no motor");
  kino.haptics = haptics;
});

test("the minimap: no arrow to don Carlos while he only offers, the way once the errand is taken, hidden on a platform", async () => {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  const { story } = __g, ui = els.ui.getContext("2d");
  // The arrows on the edge painted over some frames, with #ui painted again.
  const onEdge = () => { let n = 0; ui.moveTo = (x, y) => { if (x === 14 && y === 0) n++; }; for (const f of changed) f(kino.device); step(3); delete ui.moveTo; return n; };
  step(30);
  assert.equal(onEdge(), 0, "an arrow on the edge to a mission only offered");
  assert.deepEqual([story.offered.who, __g.guide.to, __g.guide.route], [2416, null, null]);
  assert.equal(els.mini.style.display, "block");
  written.length = 0;
  story.talked(2416, 0);
  step(90);
  assert.equal(__g.guide.to?.mission, true);
  assert.ok(__g.guide.route, "no way");
  assert.ok(written.some((w) => /^(Lleve el mercado|Take the groceries)/.test(w)), "the box does not say the goal");
  // The arrows on the ground: how many of a frame's are queued before its first shadow, and how many in all.
  const arrows = () => {
    const { gl } = __g, { mark, shadow } = gl;
    let under = 0, all = 0, shaded = false;
    gl.mark = (...q) => { if (q[4] === ARROW.x / 1024 && q[5] === ARROW.y / 1024) { all++; if (!shaded) under++; } mark(...q); };
    gl.shadow = (...q) => { shaded = true; shadow(...q); };
    step();
    Object.assign(gl, { mark, shadow });
    return [under, all];
  };
  const [under, all] = arrows();
  assert.ok(under >= 1 && under <= 14 && all === under, `${under} of ${all} arrows under the people`);
  for (const [who, key] of [[city.ride, "away"], [city.movies, "away"]]) { // travelling, indoors
    const own = Object.getOwnPropertyDescriptor(who, key);
    Object.defineProperty(who, key, { get: () => true, configurable: true });
    step();
    assert.deepEqual(arrows(), [0, 0]);
    Object.defineProperty(who, key, own);
  }
  step(90);
  assert.ok(arrows()[0] > 0, "the arrows do not come back");
  assert.equal(onEdge(), 0, "an arrow on the edge with a way on the ground");
  Object.defineProperty(__g.guide, "afoot", { get: () => true, set: noop, configurable: true }); // to be walked from here: it points at her again
  assert.ok(onEdge() > 0, "no arrow on the edge while he is to go on on foot");
  const { x, y } = __g.guide.to;
  __g.guide.set({ x, y, name: { es: "Sitio", en: "Place" } }); // a chosen place: the arrow would point at another thing
  assert.equal(onEdge(), 0, "an arrow to the mission on the way to a chosen place");
  __g.guide.drop();
  delete __g.guide.afoot;
  const at = city.transit.stops.find((s) => s.name === "Calle 16");
  put(at.x, at.y);
  step(3);
  assert.equal(els.mini.style.display, "none");
  store.clear();
});

test("the maps' missions: offered, then under way; the minimap hidden in a talk, fainted and on the title", async () => {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  step(30);
  const { story, talking } = __g, shown = () => els.mini.style.display;
  const now = () => { const list = __g.missionsNow(); assert.equal(list.length, 1); return list[0]; };
  const carlos = { es: "Don Carlos", en: "Don Carlos" }, at = (c, r) => [(c + 0.5) * 32, (r + 0.5) * 32];
  const offered = now();
  assert.deepEqual([offered.id, offered.name.es, offered.who, offered.main, offered.active], ["mandado", "El mandado", carlos, true, false]);
  assert.deepEqual([offered.x, offered.y], at(230, 66));
  story.talked(2416, 0);
  step(2);
  const under = now();
  // its first step is a place, its neighbourhood; the next, doña Esperanza
  assert.deepEqual([under.id, under.who.es, under.main, under.active], ["mandado", "San Cristóbal", true, true]);
  assert.deepEqual([under.x, under.y], at(377, 129));
  story.reach(under.x, under.y);
  assert.equal(now().who.es, "Doña Esperanza");
  assert.equal(shown(), "block");
  const on = Object.getOwnPropertyDescriptor(talking, "on");
  Object.defineProperty(talking, "on", { get: () => true, configurable: true });
  step(2);
  assert.equal(shown(), "none", "in a talk");
  Object.defineProperty(talking, "on", on);
  step(2);
  assert.equal(shown(), "block");
  health.hit(health.max, true);
  step(2);
  assert.equal(shown(), "none", "fainted");
  assert.ok(until(() => health.phase === "alive", 900));
  step(60);
  assert.equal(shown(), "block");
  toStreets();
  assert.equal(shown(), "none", "on the title");
  store.clear();
});

// The full screen map (city-map.mjs), by real fingers. The view is 915 x 412 and the map opens on him, 3 units a cell.
const finger = (type, x, y, id = 7, more = {}) => {
  const { scale, offsetX, offsetY } = __g.view, e = { pointerId: id, pointerType: "touch", clientX: (x * scale + offsetX) / 2, clientY: (y * scale + offsetY) / 2, preventDefault: noop, ...more };
  for (const f of listeners[`pointer${type}`] ?? []) f(e);
};
const MINI = [855, 60], CROSS = [888, 25], GOLDEN = [580, 375], FIST = [869, 366];
const openMap = () => { tapAt(...MINI); step(2); assert.ok(__g.cityMap.on, "the minimap does not open it"); };
const closeMap = () => { tapAt(...CROSS); step(2); assert.ok(!__g.cityMap.on, "the X does not close it"); };
const fresh = async () => {
  store.clear();
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens } = city);
  step(30);
  assert.equal(els.mini.style.display, "block");
};
// The arrows of one frame on the ground.
const arrowsNow = () => {
  const { gl } = __g, { mark } = gl;
  let n = 0;
  gl.mark = (...q) => { if (q[4] === ARROW.x / 1024 && q[5] === ARROW.y / 1024) n++; mark(...q); };
  step();
  gl.mark = mark;
  return n;
};

test("the map: its finger and the one that closes it are the map's; no card, no punch, nobody walks; Back closes it", async () => {
  await fresh();
  const stood = centre();
  finger("down", ...MINI);
  assert.ok(__g.cityMap.on);
  finger("move", 200, 250); finger("up", 200, 250); // dragged over the stick's half
  step(2);
  assert.equal(els.mini.style.display, "none");
  const p = citizens.at(0), at = toView(p.x, p.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 });
  tapAt(at.x, at.y); tapAt(...FIST);
  step(2);
  assert.deepEqual([card.id, city.fight.busy, stick.strength], [-1, false, 0]);
  if (!__g.cityMap.on) openMap();
  finger("down", ...CROSS);
  assert.ok(!__g.cityMap.on);
  finger("move", CROSS[0] - 60, CROSS[1]); finger("up", CROSS[0] - 60, CROSS[1]);
  listeners.input({ type: "tap", x: 444, y: 12 });
  step(5);
  assert.deepEqual([card.id, city.fight.busy, stick.strength, __g.cityMap.on], [-1, false, 0, false]);
  assert.deepEqual(centre(), stood);
  step(20); // just closed, it does not open
  openMap();
  listeners.input({ type: "down", key: "b" });
  step(60);
  assert.equal(__g.cityMap.on, false);
  assert.equal(els.mini.style.display, "block", "left for the title");
});

test("the map: while it is on the world stands still, also in a chase, and no time is owed on closing", async () => {
  await fresh();
  city.police.alarm(2, centre());
  assert.ok(until(() => city.police.crew.length > 0, 1800), "no police come");
  const moving = () => JSON.stringify([clock.ms, city.clock, city.traffic.cars.filter((c) => c.placed).map((c) => [c.x, c.y]), city.police.crew.map((c) => [c.p?.x, c.p?.y]), Array.from({ length: citizens.count }, (_, i) => [citizens.at(i).x, citizens.at(i).y]), centre(), __g.guide.left]);
  assert.equal(city.police.state, "chase");
  openMap();
  const was = moving(), at = clock.ms, { gl } = __g, { draw } = gl;
  let drawn = 0;
  gl.draw = () => { drawn++; draw(); };
  written.length = 0;
  step(60);
  assert.equal(moving(), was);
  assert.deepEqual([drawn, written.length], [0, 0], "nothing is drawn while nothing of the map changes");
  for (const f of paused) f();
  now += 60000;
  for (const f of resumed) f();
  step(2);
  assert.ok(__g.cityMap.on, "gone with the pause");
  gl.draw = draw;
  closeMap();
  assert.ok(clock.ms - at < 100, `${clock.ms - at} ms gone by`);
  step(30);
  assert.notEqual(moving(), was, "the city does not go on");
});

test("the map: opening it hushes the voices and stops the sounds; closing it holds the scaler", async () => {
  await fresh();
  const done = [], { voices, sfx, scaler } = __g;
  for (const [who, name] of [[voices, "hushAll"], [sfx, "stopAll"], [scaler, "hold"]]) {
    const own = who[name];
    who[name] = (...a) => { done.push(name); return own.apply(who, a); };
  }
  tapAt(...MINI);
  assert.ok(__g.cityMap.on);
  assert.deepEqual(done, ["hushAll", "stopAll"]);
  step(2);
  done.length = 0;
  tapAt(...CROSS);
  assert.deepEqual(done, ["hold"]);
  step(2); // the minimap is there again
  tapAt(...CROSS); // the × lies over the minimap: a double tap
  assert.equal(__g.cityMap.on, false, "it opens again");
  step(20);
  tapAt(...CROSS);
  assert.ok(__g.cityMap.on, "it does not open again later");
});

test("the map: a card over the minimap keeps its taps; beside it the minimap opens the map", async () => {
  await fresh();
  __g.story.talked(2416, 0); // the errand's box under the minimap: the card's button comes over it
  step(5);
  const { place } = card, on = [820, 60]; // on the minimap's circle
  const home = centre(); // where the page opens: no platform there, on which the minimap is hidden
  // The card as if they stood where it reaches over the minimap: held there, placeCard runs every frame.
  const show = () => {
    card.place = place;
    const p = faceOff(-60, 0);
    p.x = home.x; p.y = home.y;
    citizens.release(p); // whoever is held cannot be talked to: the card would have no button
    put(home.x - 60, home.y);
    step(2);
    assert.equal(els.mini.style.display, "block", "no minimap where they stand");
    tap(p);
    step(2);
    assert.equal(card.id, p.id, "no card");
    card.place = () => place(750, 0, 0, 100, 300);
    step(2);
    assert.ok(card.covers(...on), "the card is not over the minimap");
    assert.ok(card.act, "no button on the card");
  };
  show();
  let bottom = on[1];
  while (card.covers(on[0], bottom)) bottom++;
  tapAt(on[0], bottom - 32); // its button, 44 high and 10 from the bottom
  step(1);
  assert.equal(__g.cityMap.on, false, "its button opens the map");
  assert.ok(__g.talking.on, "no talk");
  listeners.input({ type: "down", key: "b" });
  step(2);
  show();
  tapAt(...on); // a tap on the card closes it
  step(1);
  assert.equal(__g.cityMap.on, false, "a tap on the card opens the map");
  assert.equal(card.id, -1);
  show();
  assert.ok(!card.covers(902, 60));
  tapAt(902, 60); // the minimap beside it
  assert.ok(__g.cityMap.on, "the minimap beside the card does not open the map");
  card.place = place;
});

test("the map: a city that cannot be drawn closes it", async () => {
  await fresh();
  openMap();
  // The context comes back and nothing can be built in it.
  const context = els.city.getContext("webgl"), { error } = console, own = Object.getOwnPropertyDescriptor(context, "createShader");
  console.error = noop;
  try {
    context.createShader = () => { throw new Error("gone"); };
    for (const f of listeners.webglcontextlost ?? []) f({ preventDefault: noop });
    for (const f of listeners.webglcontextrestored ?? []) f();
    step(2);
    assert.equal(__g.gl.available, false);
    assert.equal(__g.cityMap.on, false, "the map stays in control, unseen");
  } finally {
    if (own) Object.defineProperty(context, "createShader", own); else delete context.createShader;
    console.error = error;
  }
});

test("the map: the stick let go while it was open counts for nothing; held on, he walks on", async () => {
  await fresh();
  for (const letGo of [true, false]) {
    put((city.spawn.c + 0.5) * 32, (city.spawn.r + 0.5) * 32);
    step(5);
    finger("down", 200, 250, 5); finger("move", 260, 250, 5);
    step(10);
    openMap();
    if (letGo) finger("up", 260, 250, 5);
    step(20);
    const stood = centre();
    closeMap();
    step(20);
    if (letGo) assert.deepEqual([stick.strength, centre()], [0, stood]);
    else { assert.ok(centre().x > stood.x, "he stands"); finger("up", 260, 250, 5); }
    step(30);
  }
});

test("the map: it does not open fainted, in a talk, indoors, on a platform nor over a panel", async () => {
  await fresh();
  assert.equal(city.ride.aboard, false); // so ride.busy, faked here, is the stations' panel or a fast travel
  for (const [who, key] of [[__g.talking, "on"], [city, "indoors"], [city.ride, "platform"], [city.ride, "busy"], [city.shopping, "busy"], [city.movies, "busy"]]) {
    const own = Object.getOwnPropertyDescriptor(who, key);
    Object.defineProperty(who, key, { get: () => true, set: noop, configurable: true });
    step();
    tapAt(...MINI);
    assert.equal(__g.cityMap.on, false, key);
    Object.defineProperty(who, key, own);
    step(2);
  }
  // Caught, with the minimap still on the screen: no frame has gone by to hide it.
  const state = Object.getOwnPropertyDescriptor(city.police, "state");
  Object.defineProperty(city.police, "state", { get: () => "caught", configurable: true });
  tapAt(...MINI);
  assert.equal(__g.cityMap.on, false, "caught");
  Object.defineProperty(city.police, "state", state);
  step(2);
  health.hit(health.max, true);
  step(2);
  tapAt(...MINI);
  assert.equal(__g.cityMap.on, false, "fainted");
});

test("the map: it opens on the bus, which waits, and then goes on", async () => {
  await fresh();
  const { ride, transit } = city, at = transit.stops.find((s) => s.name === "Calle 16"), x = __g.view.viewW - 46, travelY = __g.view.viewH - 46 - 76;
  city.people.money.wallet.earn(10000);
  put(at.x, at.y);
  step(2);
  assert.ok(until(() => transit.openAt(at, 0) ?? transit.openAt(at, 1), 9000), "no bus comes");
  step();
  tapAt(x, travelY - (transit.openAt(at, 0) ? 152 : 76));
  step(2);
  assert.ok(ride.aboard && ride.busy);
  const bus = transit.buses.find((b) => b.x === centre().x && b.y === centre().y);
  assert.ok(until(() => !bus.doors, 3000));
  step(60);
  assert.equal(els.mini.style.display, "block");
  openMap();
  const was = [bus.x, bus.y];
  step(120);
  assert.deepEqual([bus.x, bus.y], was, "the bus goes on under the map");
  closeMap();
  assert.ok(until(() => bus.x !== was[0] || bus.y !== was[1], 3000), "the ride does not go on");
  assert.ok(ride.aboard);
  ride.close();
});

test("the map: Llévame leads there with the box and the arrows, arriving ends it, Quitar gives the mission's way back; no arrows when caught; a turned device", async () => {
  const errors = [], { error } = console;
  console.error = (...a) => errors.push(a.join(" "));
  try {
    await fresh();
    __g.story.talked(2416, 0);
    step(60);
    assert.equal(__g.guide.to?.mission, true);
    const there = [457 + 30, 206]; // some 10 cells off
    const choose = () => { openMap(); tapAt(...there); step(2); tapAt(...GOLDEN); step(2); assert.equal(__g.cityMap.on, false); };
    written.length = 0;
    choose();
    const to = __g.guide.to;
    assert.ok(to && !to.mission && Math.hypot(to.x - centre().x, to.y - centre().y) > 5 * 32, "no place chosen");
    step(60);
    assert.ok(__g.guide.route, "no way");
    assert.ok(written.some((w) => / m$/.test(w)), "no metres in the box");
    assert.ok(arrowsNow() > 0, "no arrows");
    Object.defineProperty(city.policeHud, "jailing", { get: () => true, configurable: true });
    assert.equal(arrowsNow(), 0, "arrows while the police have him");
    delete city.policeHud.jailing;
    step(2);
    tapAt(MINI[0], 125); // the box under the minimap
    assert.ok(__g.cityMap.on, "the box does not open it");
    written.length = 0;
    const { width } = kino.device;
    for (const w of [700, width]) { kino.device.width = w; for (const f of changed) f(kino.device); step(2); }
    assert.ok(written.length > 0, "not drawn again");
    closeMap();
    step(20);
    openMap(); // on the place chosen: Quitar
    written.length = 0;
    tapAt(...there);
    step(2);
    assert.ok(written.some((w) => /^(Quitar|Remove)$/.test(w)), "no Quitar");
    tapAt(...GOLDEN);
    step(2);
    assert.equal(__g.guide.to?.mission, true, "the mission's way does not come back");
    step(20);
    choose();
    step(5);
    written.length = 0;
    put(__g.guide.to.x, __g.guide.to.y);
    step(10);
    assert.ok(written.some((w) => /^(Llegó|You have arrived)/.test(w)), "not said");
    assert.notEqual(__g.guide.to && !__g.guide.to.mission, true, "still chosen");
  } finally { console.error = error; }
  assert.deepEqual(errors, []);
});

// Last: from here on there is no `kino`.
test("in a browser: no way out of the title, and leaving the page saves all of it before the handler returns", async () => {
  const kept = new Map(), on = {}, hear = (type, f) => (on[type] ??= []).push(f), fire = (type, e = {}) => { for (const f of on[type] ?? []) f({ preventDefault() {}, ...e }); };
  Object.assign(document, { body: null, documentElement: {}, visibilityState: "visible", addEventListener: hear });
  delete globalThis.kino;
  globalThis.window = {
    document, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2, navigator: { language: "es-CO", maxTouchPoints: 0 }, matchMedia: () => ({ matches: false }), addEventListener: hear,
    localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
  };
  const g = await open();
  await new Promise((r) => setTimeout(r, 20)); // what was kept is read
  const { city, clock, memory, story } = g, p = city.citizens.at(0);
  kept.clear();
  clock.advance(60000);
  city.people.money.wallet.earn(700, "test");
  city.body.eat("almuerzo");
  city.wardrobe.buy("top", "red");
  memory.note(p.id, "talked");
  city.people.tell("drowned", city.citizens.at(1));
  story.talked(story.target.id, 0);
  city.police.alarm(2, city.me);
  await new Promise((r) => setImmediate(r));
  document.visibilityState = "hidden";
  fire("visibilitychange");
  // nothing awaited from here: the page may be gone
  assert.deepEqual(["clock", "money", "body", "story", "memory", "gone", "wardrobe", "police"].filter((k) => !kept.has(`ciudad.${k}`)), []);
  assert.equal(frame, null, "the loop goes on");
  const left = clock.ms;
  now += 3600000;
  document.visibilityState = "visible";
  fire("visibilitychange");
  step(1);
  assert.ok(clock.ms - left < 100, `${clock.ms - left} ms gone by`);
  const press = (code) => { fire("keydown", { code }); fire("keyup", { code }); step(3); };
  step(10);
  written.length = 0;
  city.me.x += 40;
  step(10);
  assert.ok(written.includes("M"), "no key on the minimap");
  press("KeyM");
  assert.ok(g.cityMap.on, "M does not open the map");
  const wheel = { deltaY: -200, clientX: 400, clientY: 200 };
  let taken = 0;
  fire("wheel", { ...wheel, preventDefault: () => taken++ });
  press("KeyM");
  assert.equal(g.cityMap.on, false, "M does not close it");
  fire("wheel", { ...wheel, preventDefault: () => taken++ });
  assert.equal(taken, 1, "the wheel is the map's only while it is on");
  press("KeyM");
  press("Escape");
  assert.equal(g.cityMap.on, false, "Escape does not close it");
  step(30);
  assert.equal(els.mini.style.display, "block", "Escape went to the title");
  atTitle(() => fire("keydown", { code: "Escape" }));
  fire("keydown", { code: "Escape" }); // at the title, back does nothing
  step(30);
  assert.ok(shell.enter.parent);
  assert.equal(shell.el("saved").textContent, "Su partida se guarda en este navegador.");
  assert.ok(!shell.el("buzz"), "a computer: no vibration");
});
