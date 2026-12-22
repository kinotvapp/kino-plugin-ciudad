// Boots game/main.js on stand-ins (GL, DOM, clock, fetch from disk) and plays a fight, a fall into the lake, a
// switch-off and two more openings of the page: the wiring no unit test sees. Places come from the map's objects, never from fixed cells.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSolidCell } from "../game/collide.mjs";
import { limitOf } from "../game/fight.mjs";
import { toView } from "../game/fight-hud.mjs";
import { pesos } from "../game/prices.mjs";
import { KINO_FIGHT, MOODS } from "../game/vehicles.mjs";

const game = new URL("../game/", import.meta.url), noop = () => {};
const bars = []; // the y of every energy bar painted (a 34x6 box)
const written = []; // every text painted; "rob": the rob button, "fist": the punch button
let talkButton = null; // the card's button as last painted (44 high)
const store = new Map(), listeners = {}, paused = [], resumed = [], writes = [];
let broken = false, hung = false, slow = 0; // a storage that never answers, or takes its time (ms a read)
const unanswered = []; // what a hung one was asked: each may still be answered

const ctx2d = () => new Proxy({
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 10 }),
  fillRect: (x, y, w, h) => { if (w === 34 && h === 6) bars.push(y); if (h === 44 && w > 100) talkButton = { x, y, w, h }; }, fillText: (s) => written.push(s),
  drawImage: (img, ...a) => { if (a.length === 8 && a[6] === 60) written.push(img.url?.endsWith("rob.png") ? "rob" : "fist"); }, // a 60 px button
}, { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null },
  { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });
const element = () => {
  const two = ctx2d(), el = { width: 300, height: 150, style: {}, addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener: noop, getContext: (type) => (type === "2d" ? two : gl) };
  return el;
};
const els = { ui: element(), city: element() };
let frame = null, now = 0;
Object.assign(globalThis, {
  document: { getElementById: (id) => els[id], createElement: element },
  Image: class { set src(url) { this.url = String(url); this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
  fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
  location: { search: "?autostart" }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
  requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: () => { frame = null; },
  kino: {
    device: { width: 915, height: 412, dpr: 2, orientation: "landscape", onChange: noop },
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
  "  globalThis.__g = { get city() { return city; }, get problem() { return problem; }, health, stick, cam, view, hitKino, clock, memory, card, gl, sfx, talking };\n" + anchor);
// Opens the page again: what was stored is all that is left.
let opened = 0;
async function open() {
  for (const type of Object.keys(listeners)) delete listeners[type];
  paused.length = resumed.length = 0;
  globalThis.__g = null;
  await import("data:text/javascript," + encodeURIComponent(`${hooked}\n// ${opened++}`));
  // However long that takes on a busy machine; a city that never comes ends in a failure, not in a test that hangs.
  for (const t0 = Date.now(); Date.now() - t0 < 90000 && !__g.city && !__g.problem;) { step(); await new Promise((r) => setTimeout(r, 5)); }
  assert.ok(__g.city || __g.problem, "the city never comes");
  assert.ifError(__g.problem);
  step(3);
  return __g;
}

let { city, health, stick, clock, memory, card } = await open();
let { me, citizens, grid, dip } = city;
const firstFill = Array.from({ length: citizens.count }, (_, i) => citizens.at(i).id);
const centre = () => ({ x: me.x + me.w / 2, y: me.y + me.h / 2 });
const put = (x, y) => { me.x = x - me.w / 2; me.y = y - me.h / 2; };
const hold = (dx, dy) => { stick.dx = dx; stick.dy = dy; stick.strength = dx || dy ? 1 : 0; };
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
    let open = p !== skip && p.move < 2 && byThemselves(p); // walking or standing: not in a doorway
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    if (open) return p;
  }
  if (tries < 8) { home(); step(300); return somebody(skip, tries + 1); }
  assert.fail("nobody in the open");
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

test("a fight: the blow lands, he stands still while he throws it, and the bar stays off his face", () => {
  const p = faceOff(-20, 0);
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

test("a switch-off: the foe is let go, he lies down, and respawns whole", () => {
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
  assert.ok(until(() => health.phase === "alive", 120), "never came back");
  step(2);
  assert.deepEqual([health.value, dip.sinking], [100, false]);
  city.presence.fill = fill;
  // Whoever is really about there, at once; by the lake it may be nobody.
  assert.ok(filled && Math.abs(filled[1].x + filled[1].w / 2 - __g.cam.x) < 1 && Math.hypot(filled[0].x - centre().x, filled[0].y - centre().y) < 1, "the streets are not filled where he comes back");
});

// A finger down and up where the person is drawn.
const tap = (p) => { const at = toView(p.x, p.y, __g.cam, __g.view.viewW, __g.view.viewH, { x: 0, y: 0 }); tapAt(at.x, at.y); };
function tapAt(x, y) {
  const at = { x, y };
  const { scale, offsetX, offsetY } = __g.view, e = { pointerId: 7, pointerType: "touch", clientX: (at.x * scale + offsetX) / 2, clientY: (at.y * scale + offsetY) / 2, preventDefault: noop };
  for (const type of ["pointerdown", "pointerup"]) for (const f of listeners[type] ?? []) f(e);
}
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
  assert.ok(written.some((s) => s.startsWith(city.people.who(p.id).first)), "the card is not painted");
  tap(p);
  assert.equal(card.id, -1);
});

test("who drowns is told to the city", () => {
  step(150);
  const map = JSON.parse(readFileSync(new URL("assets/city.tmj", game)));
  const jetty = map.layers.flatMap((l) => l.objects ?? []).find((o) => o.type === "jetty");
  const x = jetty.x + jetty.width / 2, y = jetty.y + jetty.height / 2, p = somebody(), id = p.id;
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    citizens.hold(p);
    p.x = x; p.y = y; // to the middle of the jetty, and off it blow by blow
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
  step(150);
  city.fight.reset();
  about();
  for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i);
    if ((limitOf(p.id, 1) !== 100) !== fights || city.fight.foe === p) continue;
    const c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    let open = p.sink === 0 && p.move < 2 && byThemselves(p);
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    if (!open) continue;
    citizens.hold(p);
    put(p.x - 20, p.y);
    step(2);
    return p;
  }
  if (tries < 8) { home(); step(300); return meet(fights, tries + 1); }
  assert.fail("nobody to meet");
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
  const ran = meet(false);
  city.fight.punch();
  assert.ok(until(() => city.people.mood(ran.id), 120), "no mood");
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
  assert.ok(signsDrawn().length >= 2);
  const { cars, update } = city.traffic, n = cars.length, counts = [];
  city.traffic.update = noop;
  for (let i = 0; i < 200; i++) cars.push({ ...cars[0], placed: true, x: -5000, y: -5000, speed: 0 });
  assert.equal(signsDrawn().length, 0, "signs outside the budget");
  while (cars.length > n && counts.at(-1) !== 1) { cars.pop(); counts.push(signsDrawn().length); if (counts.at(-1)) break; }
  assert.equal(counts.at(-1), 1, "signs outside the budget");
  cars.length = n;
  city.traffic.update = update;
  city.people.mood = mood;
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
  const text = city.people.card(foe.id).card.join(" ");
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
  const { presence } = city, { update, fills, fill } = presence;
  presence.update = presence.fill = noop; presence.fills = () => false;
  for (let i = 0; i < citizens.count; i++) if (!stay.includes(citizens.at(i))) citizens.leave(citizens.at(i));
  step(2);
  assert.equal(citizens.count, stay.length, "somebody else is about");
  return () => { assert.ok(citizens.count <= stay.length, "somebody came"); Object.assign(presence, { update, fills, fill }); };
}

// Who stands and fights, free to walk, with nothing to remember, the nearest first: those far off may leave the streets.
const away = (p) => Math.hypot(p.x - centre().x, p.y - centre().y);
const braves = () => Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).filter((p) => limitOf(p.id, 1) !== 100 && !p.sink && !(p.out > 0) && p.move !== 6 && p !== city.fight.foe && !memory.of(p.id).length).sort((a, b) => away(a) - away(b));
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
  const says = (o) => city.people.card(o.id).card.join(" | ");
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
  assert.match(city.people.card(p.id).card.join(" | "), /persiguiendo a Kino|going after Kino/i);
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

test("a robbery: the hand beside who lies unconscious, one press takes it all, once, remembered and saved", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  city.fight.reset();
  const p = faceOff(-20, 0), { money } = city.people;
  p.pose = 4; p.energy = 0; // POSE.DOWN
  const had = money.wallet.balance;
  written.length = 0;
  step(2);
  assert.ok(!written.includes("rob"), "the rob button at once");
  step(45);
  assert.ok(written.includes("rob"), "the button does not show it robs");
  const carried = money.has(city.people.who(p.id));
  assert.ok(carried > 0);
  punchButton();
  step(2);
  assert.equal(money.wallet.balance, had + carried);
  assert.equal(city.fight.busy, false, "it threw a punch");
  const stood = centre();
  hold(1, 0);
  step(3);
  hold(0, 0);
  assert.deepEqual(centre(), stood, "walked off while bending");
  const { gl } = __g, { sprite } = gl, drawn = [];
  gl.sprite = (...a) => { drawn.push(`${a[5]} ${a[6]}`); sprite(...a); };
  step();
  gl.sprite = sprite;
  const guard = Array.from({ length: 8 }, (_, d) => `${KINO_FIGHT.col + d * 5 % KINO_FIGHT.cols} ${KINO_FIGHT.row + Math.floor(d * 5 / KINO_FIGHT.cols)}`);
  assert.ok(guard.includes(drawn.at(-1)), `not bending: ${drawn.at(-1)}`);
  assert.ok(memory.of(p.id).some((e) => e.what === "robbed" && e.by === "kino"));
  assert.ok(written.includes(`+${pesos(carried)}`), "nothing floats");
  step(30);
  written.length = 0;
  punchButton();
  step(2);
  assert.equal(city.fight.busy, true, "the fist is back: it punches");
  assert.equal(money.wallet.balance, had + carried, "robbed twice");
  assert.ok(!written.includes("rob") && !written.includes("0"));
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

test("money read late: no balance and no hand until it is, then the balance is painted", async () => {
  const kept = JSON.parse(store.get("ciudad.money")).balance;
  hung = true; // until it is told to answer
  written.length = 0;
  ({ city, health, stick, clock, memory, card } = await open());
  hung = false;
  here();
  const p = faceOff(-20, 0);
  p.pose = 4; p.energy = 0;
  step(60);
  assert.ok(written.includes("…") && !written.includes("$"), "robbed before the money was read");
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
  const p = await talkTo(), at = clock.ms, stood = centre();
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
  const p = await talkTo([], (q) => q.way && city.presence.time(q.id) !== null && city.presence.lives.get(q.id).s.start), { presence, routines } = city;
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
  assert.ok(until(() => people().some((q) => q.move === 1 && !q.pose && !citizens.inStreet(q) && !(q.wary > 0) && !(q.scared > 0)), 1500));
  const p = people().find((q) => q.move === 1 && !q.pose && !citizens.inStreet(q) && !(q.wary > 0) && !(q.scared > 0));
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
    assert.ok(up > 40 && Math.abs(cameras.at(-1)[1] - up - k.y) < 1, `the eye is ${(cameras.at(-1)[1] - up - k.y).toFixed(0)} from him`);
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
    const p = await talkTo();
    press((await options())[0]);
    await settle();
    step(2);
    way();
    assert.equal(__g.talking.on, false, `way ${n}`);
    assert.equal(citizens.held(p), false, `way ${n}: still held`);
    assert.ok(memory.of(p.id).some((e) => e.what === "talked"), `way ${n}: not kept`);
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
  assert.ok(until(() => city.people.find(id) && clock.ms >= way.from, 1200), "never comes out");
  const p = city.people.find(id), at = centre();
  assert.equal(p.move, 6, "not out of a door");
  assert.ok(Math.hypot(p.x - way.start.x, p.y - way.start.y) < 90);
  assert.ok(until(() => p.move !== 6, 300));
  step(30);
  const text = city.people.card(id).card.join(" | ");
  assert.match(text, GOES, text);
  assert.ok(until(() => !city.people.find(id), 120 * 60), "never gets there");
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
  assert.ok(until(() => { const s = presence.lives.get(id)?.s; return s && (s.what === "home" || s.for?.what === "home" || s.for?.place.kind === "home"); }, 400), "goes to work all the same");
  for (const f of paused) f();
  await new Promise((r) => setTimeout(r, 5));
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  assert.equal(city.people.change(id)?.what, "hurt");
  knowAll();
  const later = city.routines.stageAt(city.people.who(id), clock.ms + 90000);
  assert.ok(later.place.kind === "home" && !later.simple, `${later.what} at ${later.place.kind}`);
});

test("the people's batch is queued far to near, the animals among the people", () => {
  here();
  const { gl } = __g, person = gl.person, update = city.pets.update, ys = [];
  const near = city.citizens.order({ x: me.x, y: me.y }).map((p) => p.y).sort((a, b) => a - b);
  const dog = { kind: "dog", coat: "golden", view: 0, frame: 0, sit: false, mirror: false, x: me.x, y: near[near.length >> 1] + 0.01 };
  city.pets.update = () => {};
  city.pets.list.length = 0; city.pets.list.push(dog); city.pets.count = 1;
  gl.person = (...a) => { ys.push(a[1]); person(...a); };
  step();
  gl.person = person; city.pets.update = update;
  assert.ok(ys.length > 5 && ys.includes(dog.y), `${ys.length}`);
  assert.deepEqual(ys, [...ys].sort((a, b) => a - b));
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
  assert.ok(Math.abs(me.y + me.h - box.y) < 0.01, `stopped at ${me.y + me.h}, the car begins at ${box.y}`);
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

test("TransmiKino: from the platform onto a bus, the next stop, off again; then at once to the other end", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  step(150);
  const { ride, transit } = city, { wallet } = city.people.money, at = transit.stops.find((s) => s.name === "Calle 16"), { gl, view } = __g;
  wallet.earn(10000);
  const had = wallet.balance, x = view.viewW - 46, travelY = view.viewH - 46 - 76;
  // How many times Kino is drawn in a frame, and whether the joystick moves him.
  const shows = () => { const { sprite } = gl; let n = 0; gl.sprite = (...a) => { n++; sprite(...a); }; step(); gl.sprite = sprite; return n; };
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
  assert.ok(until(() => !bus.doors, 600));
  const next = bus.next;
  step(60);
  tapAt(x, view.viewH - 46); // no fist on a bus
  tapAt(x, rideY); // he gets off at the next one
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
// "Walk", the first button of the title.
const tapAtWalk = () => { listeners.input({ type: "down", key: "ok" }); };

test("whoever waits at a stop in view is gone when the buseta is beside them: not one that is still coming, nor one across the street", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  here();
  const p = somebody(), { id } = p, { traffic, presence } = city, { update } = traffic, r = presence.lives.get(id), bus = traffic.cars.find((c) => c.vehicle.id === "buseta");
  put(p.x + 60, p.y);
  Object.assign(r, { s: { ...r.s, what: "bus", key: undefined, inside: true, with: undefined, place: { kind: "stop", x: p.x, y: p.y }, from: clock.ms - 1, to: clock.ms + 1e6 }, way: null, ask: null, back: null, stray: false, at: clock.ms, waited: 0 });
  const there = () => p.id === id && !p.gone, at = (dx, dy) => { Object.assign(bus, { placed: true, speed: 150, hx: 1, hy: 0, x: p.x + dx, y: p.y + dy }); step(3); return there(); };
  traffic.update = () => {}; // it stands where it is put
  try {
    for (const c of traffic.cars) c.placed = false;
    citizens.halt(p); // only now, or they would be sent on along the way they were on
    assert.ok(until(() => p.move === 0 && !p.way && !p.lost && !r.ask, 600) && there(), "they do not stand and wait");
    r.stray = false; // where they were put there may be no way to it, and they would be taken for somebody who is only passing
    assert.ok(at(-75, 32) && at(-40, 32) && at(75, 32) && at(-20, 32), "gone, and the bus is not there yet");
    assert.ok(at(0, 64), "gone with one across the street");
    assert.ok(!at(-10, 32), "still waiting beside the bus");
  } finally { traffic.update = update; }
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
  const { gl } = __g, { sprite, person, setCamera } = gl, seen = { kino: new Set(), people: new Set(), z: new Set() }, { x } = me;
  gl.sprite = (...a) => { seen.kino.add(a[3]); sprite(...a); };
  gl.person = (...a) => { seen.people.add(a[3]); person(...a); };
  gl.setCamera = (...a) => { seen.z.add(Math.round(a[2])); setCamera(...a); };
  try {
    for (let i = 0; i < 260; i++) { hold(1, 0); if (me.x > x + 60) me.x = x; step(); }
  } finally { hold(0, 0); Object.assign(gl, { sprite, person, setCamera }); }
  assert.ok(Math.max(...seen.z) - Math.min(...seen.z) > 100, `the camera stays at ${[...seen.z].slice(0, 5)}`);
  assert.deepEqual([[...seen.kino], [...seen.people]], [[32], [32]]);
});
