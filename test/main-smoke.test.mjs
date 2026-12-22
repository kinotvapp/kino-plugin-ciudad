// Boots game/main.js on stand-ins (GL, DOM, clock, fetch from disk) and plays a fight, a fall into the lake, a
// switch-off and two more openings of the page: the wiring no unit test sees. Places come from the map's objects, never from fixed cells.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POSE } from "../game/citizens.mjs";
import { isSolidCell } from "../game/collide.mjs";
import { limitOf } from "../game/fight.mjs";
import { toView } from "../game/fight-hud.mjs";
import { pesos } from "../game/prices.mjs";
import { EFFECTS, KINO_FIGHT, VEHICLES } from "../game/vehicles.mjs";

const game = new URL("../game/", import.meta.url), noop = () => {};
const bars = []; // the y of every energy bar painted (a 34x6 box)
const written = []; // every text painted; "rob", "wheel", "getout", "fist": the round button
const store = new Map(), listeners = {}, paused = [], resumed = [], writes = [];
let broken = false, hung = false, slow = 0; // a storage that never answers, or takes its time (ms a read)

const ctx2d = () => new Proxy({
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 10 }),
  fillRect: (x, y, w, h) => { if (w === 34 && h === 6) bars.push(y); }, fillText: (s) => written.push(s),
  drawImage: (img, ...a) => { if (a.length === 8 && a[6] === 60) written.push(img.url?.match(/(\w+)\.png$/)?.[1]); }, // a 60 px button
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
    storage: { get: (k) => (hung ? new Promise(noop) : slow ? new Promise((done) => setTimeout(() => done(store.get(k) ?? null), slow)) : Promise.resolve(store.get(k) ?? null)), set: async (k, v) => { if (broken) throw new Error("full"); writes.push(k); store.set(k, v); } },
  },
});
performance.now = () => now;
const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60 + 1e-6; const f = frame; frame = null; f?.(now); } };

// main.js as it is, with its imports made absolute and one line that hands its insides to the test.
const anchor = "  return {\n    enter() {";
const source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
assert.equal(source.split(anchor).length, 2, "the play scene moved: fix the anchor");
const hooked = source.replace(anchor,
  "  globalThis.__g = { get city() { return city; }, get problem() { return problem; }, health, stick, cam, view, hitKino, clock, memory, card, gl, sfx };\n" + anchor);
// Opens the page again: what was stored is all that is left.
let opened = 0;
async function open() {
  for (const type of Object.keys(listeners)) delete listeners[type];
  paused.length = resumed.length = 0;
  globalThis.__g = null;
  await import("data:text/javascript," + encodeURIComponent(`${hooked}\n// ${opened++}`));
  for (let i = 0; i < 1000 && !__g.city && !__g.problem; i++) { step(); await new Promise((r) => setTimeout(r, 5)); }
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

// Somebody with nothing solid around and nobody else within reach of a blow, to stand next to.
function somebody(skip) {
  for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i), c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    let open = p !== skip;
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    for (let j = 0; j < citizens.count; j++) open &&= j === i || Math.hypot(citizens.at(j).x - p.x, citizens.at(j).y - p.y) > 80;
    if (open) return p;
  }
  assert.fail("nobody in the open");
}
// Kino `dy` under or over them, both standing still; nobody else's blows or stares in the way.
function faceOff(dx, dy, skip) {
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
  step(2);
  assert.equal(city.fight.foe, null);
  assert.ok(until(() => health.phase === "alive", 120), "never came back");
  step(2);
  assert.deepEqual([health.value, dip.sinking], [100, false]);
  assert.ok(citizens.count > 0, "an empty city after the respawn");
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
  const x = jetty.x + jetty.width / 2, y = jetty.y + jetty.height / 2, p = citizens.at(0), id = p.id;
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
const over = (signs, p) => signs.some((s) => Math.abs(s.x - p.x) < 0.5 && s.y < p.y);
// Somebody who stays to fight, or one who runs, standing by Kino.
function meet(fights) {
  step(150);
  city.fight.reset();
  for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i);
    if ((limitOf(p.id, 1) !== 100) !== fights || city.fight.foe === p) continue;
    const c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    let open = p.sink === 0;
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
    if (!open) continue;
    citizens.hold(p);
    put(p.x - 20, p.y);
    step(2);
    return p;
  }
  assert.fail("nobody to meet");
}

test("the register reaches the streets, and the walk asks how they feel", () => {
  here();
  step(60);
  const p = citizens.at(0);
  assert.ok(city.people.who(p.id).lives.address, "nobody has a home");
  // Somebody off the screen sees nothing.
  const far = citizens.at(1), { x } = far;
  far.x += 3000;
  const seen = memory.of(far.id).length;
  city.people.saw("saw_fight", far.x, far.y);
  assert.equal(memory.of(far.id).length, seen, "witnesses off screen");
  far.x = x;
  const { manner } = city.people, asked = new Set();
  city.people.manner = (id) => (asked.add(id), manner(id));
  step(2);
  city.people.manner = manner;
  assert.ok(asked.has(p.id), "moods do not change the walk");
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
  const foe = meet(true);
  city.fight.punch();
  assert.ok(until(() => city.fight.foe === foe, 120));
  const text = city.people.card(foe.id).card.join(" ");
  assert.match(text, /peleando con Kino|fighting Kino/i, text);
  health.hit(health.value - 5, true);
  step(70);
  assert.equal(__g.hitKino(9), true);
  assert.deepEqual(told.find((t) => t[0] === "beat_kino")?.slice(0, 2), ["beat_kino", foe.id]);
  assert.ok(until(() => health.phase === "alive", 200));
  // A calm person in the street, under a car: nobody's doing.
  const car = city.traffic.cars[0], { update } = city.traffic, inStreet = citizens.inStreet;
  city.traffic.update = noop;
  let p = null;
  for (let i = 0; i < citizens.count && !p; i++) { const q = citizens.at(i); if (q.scared <= 0 && q.sink === 0 && q.pose === 0) p = q; }
  citizens.inStreet = (q) => q === p;
  put(p.x + 200, p.y);
  Object.assign(car, { placed: true, x: p.x, y: p.y, speed: 100, hx: 1, hy: 0 });
  step();
  Object.assign(car, { placed: false, x: -1e9, y: -1e9, speed: 0 });
  city.traffic.update = update;
  citizens.inStreet = inStreet;
  city.people.tell = tell;
  assert.deepEqual(told.find((t) => t[0] === "run_over" && t[1] === p.id), ["run_over", p.id, null]);
});

// Who stands and fights, free to walk, with nothing to remember, the nearest first: those far off may leave the streets.
const away = (p) => Math.hypot(p.x - centre().x, p.y - centre().y);
const braves = () => Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).filter((p) => limitOf(p.id, 1) !== 100 && !p.sink && !(p.out > 0) && p !== city.fight.foe && !memory.of(p.id).length).sort((a, b) => away(a) - away(b));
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
  const at = wideSidewalk(2), [p, q] = braves();
  for (const o of [p, q]) memory.note(o.id, "hit", "x", 3999); // by somebody who is not here: Kino is nothing to them
  assert.ok(until(() => city.people.mood(p.id) === "angry" && city.people.mood(q.id) === "angry", 120));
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
});

test("who is angry with him comes for him, with the sign over their head, and the fight is on; not who is angry with another", () => {
  here();
  const at = wideSidewalk(2);
  const chasing = (by) => {
    const [p] = braves();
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
  hung = true;
  const t0 = Date.now();
  ({ city } = await open());
  hung = false;
  assert.ok(city && Date.now() - t0 < 6000);
});

test("a drowning that could not be written is written when the page is hidden", async () => {
  ({ city, health, stick, clock, memory, card } = await open()); // the last page never read what was kept
  here();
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
  slow = 2500; // longer than the start waits
  written.length = 0;
  ({ city, health, stick, clock, memory, card } = await open());
  slow = 0;
  here();
  const p = faceOff(-20, 0);
  p.pose = 4; p.energy = 0;
  step(60);
  assert.ok(written.includes("…") && !written.includes("$"), "robbed before the money was read");
  p.pose = 0; p.energy = 100; // nothing else is to change on the screen
  step(60);
  await new Promise((r) => setTimeout(r, 800));
  written.length = 0;
  step();
  assert.ok(written.includes(pesos(kept)), "not repainted");
});

test("the city is lit for the hour of the clock", () => {
  const { draw } = city.night;
  let hour;
  city.night.draw = (...a) => { hour = a[1]; draw(...a); };
  step();
  city.night.draw = draw;
  assert.equal(hour, __g.clock.hour);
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
  const q = citizens.at(0);
  citizens.hold(q);
  q.x = p.x; q.y = box.y - 40;
  for (let i = 0; i < 20; i++) citizens.move(q, 0, 4);
  assert.ok(q.y > box.y - 40 && q.y <= box.y, `thrown to ${q.y}`);
  citizens.release(q);
});

test("a standing car: his blows show on it, its driver gets out and remembers, and it drives on when they are back", async () => {
  await open();
  ({ city, health, stick, clock, memory, card } = __g); ({ me, citizens, grid, dip } = city);
  const { traffic, carhits } = city, kinds = ["taxi", "sedan-red", "sedan-blue", "sedan-silver", "suv-black"];
  // A car whose right side is free of walls for Kino to stand at.
  const side = (c) => ({ x: c.x - c.hy * (c.vehicle.width / 2 + 10), y: c.y + c.hx * (c.vehicle.width / 2 + 10) });
  let car;
  const fits = (c) => { const at = side(c); return c.placed && kinds.includes(c.vehicle.id) && Math.abs(c.hx * c.hy) < 0.01 && !isSolidCell(grid, Math.floor(at.x / 32), Math.floor(at.y / 32)) && !grid.buckets?.[Math.floor(at.y / 32) * grid.cols + Math.floor(at.x / 32)]; };
  assert.ok(until(() => (car = traffic.cars.find(fits)), 1200), "no car to hit");
  car.cruise = car.speed = 0;
  const own = car.vehicle;
  // Nobody else in the way of his blows: they would take them.
  const beside = () => { const at = side(car); put(at.x, at.y); for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (p.id !== carhits.driver(car) && Math.hypot(p.x - at.x, p.y - at.y) < 60) { p.x += 200; } } city.fight.reset(); };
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
  const { fallen } = v("motorbike"), bike = of("motorbike", { ...whole, door: true, fallen: true }).find((a) => a[5] === fallen.u0);
  assert.deepEqual([bike[3], bike[4]], [fallen.width * 1.2, fallen.length * 1.2]);
  assert.ok(Math.abs(bike[9] - (Math.PI / 2 - 1.12)) < 0.01, "the drawing leans: turned back");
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
  const shows = () => { const { sprite } = gl; let n = 0; gl.sprite = (...a) => { n++; sprite(...a); }; step(); gl.sprite = sprite; return n; };
  const pushed = () => { const { x, y } = centre(); hold(0, 1); step(3); hold(0, 0); return Math.hypot(centre().x - x, centre().y - y); };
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
  assert.ok(ride.aboard && Math.abs(__g.cam.x - bus.x) < 5 && __g.cam.w > 0 && citizens.count > 5, "the city does not come along");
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
  assert.ok(citizens.count > 5 && city.traffic.cars.some((c) => c.placed && Math.hypot(c.x - centre().x, c.y - centre().y) < 1200), "an empty city there");
  for (let i = 0; i < citizens.count; i++) assert.ok(Math.hypot(citizens.at(i).x - centre().x, citizens.at(i).y - centre().y) > 8, "in somebody");
  assert.ok(pushed() > 0, "he cannot walk away");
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

test("at the wheel (?drive): the stick drives, the camera goes higher and ahead, he is out of everybody's way, and nobody appears or vanishes on the screen", async () => {
  location.search = "?autostart&drive=taxi&at=60,228"; // Carrera 30, eastwards
  ({ city, health, stick, clock, memory, card } = await open());
  location.search = "?autostart";
  ({ me, citizens, grid, dip } = city);
  const { driving, traffic, pets } = city, { cam, gl } = __g, { sprite, quad } = gl, walking = cam.h;
  assert.ok(driving.on && driving.hx === 1 && Math.abs(driving.y - 227.5 * 32) < 1, `${driving.x / 32},${driving.y / 32}`);
  // Who is there, by name: the animals' objects are used again, so where they were counts too.
  const there = () => { const m = new Map(); for (let i = 0; i < citizens.count; i++) m.set(citizens.at(i).id, { ...citizens.at(i) }); traffic.cars.forEach((c, i) => { if (c.placed) m.set(`car ${i}`, { x: c.x, y: c.y }); }); for (let i = 0; i < pets.count; i++) if (pets.list[i].kind === "dog") m.set(pets.list[i], { x: pets.list[i].x, y: pets.list[i].y }); return m; };
  const shown = (o) => Math.abs(o.x - cam.x) < cam.w / 2 + 10 && Math.abs(o.y - cam.y) < cam.h / 2 + 10, moved = (a, b) => !b || Math.hypot(a.x - b.x, a.y - b.y) > 60;
  // Nobody in his lane: they are taken off it while they are out of sight.
  const clear = (all) => { for (const c of traffic.cars) if (c.placed && Math.abs(c.y - driving.y) < 20 && (all || !shown(c))) traffic.remove(c); };
  clear(true);
  step(30); // the animals of the start come over some frames
  let before = there(), seen = 0, sprites = 0;
  gl.sprite = (...a) => { sprites++; sprite(...a); };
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
  gl.sprite = sprite;
  assert.ok(seen > 900 * 5, "an empty city");
  assert.ok(driving.speed > 200 && driving.x - x > 2600, `${driving.speed} u/s, ${driving.x - x} u`);
  assert.deepEqual([centre().x, centre().y], [driving.x, driving.y]);
  assert.ok(cam.h > walking * 1.3 && cam.x > driving.x + 50, "the camera");
  assert.equal(sprites, 0, "Kino is drawn");
  assert.equal(health.value, value);
  const box = obstacleNow(), quads = [];
  assert.ok(box.w === 48 && Math.abs(box.x + box.w / 2 - driving.x) < 1, "the others do not brake for the car");
  gl.quad = (...a) => { quads.push(a); quad(...a); };
  written.length = 0;
  step();
  gl.quad = quad;
  assert.ok(quads.some((a) => a[0] === driving.x && a[1] === driving.y && a[5] === driving.vehicle.u0), "the car is not drawn");
  assert.ok(!written.includes("fist"), "a fist at the wheel");
  hold(0, 0);
  assert.ok(until(() => driving.speed === 0, 200));
});

test("a car whose driver is out: the wheel, in, off with its dents, out again, in again; a crash; and a parked one, with its alarm", async () => {
  ({ city, health, stick, clock, memory, card } = await open());
  ({ me, citizens, grid, dip } = city);
  const { traffic, carhits, standing, driving, taking } = city, { view, gl, sfx } = __g, tap = () => tapAt(view.viewW - 46, view.viewH - 46), button = () => { step(2); return written.findLast((s) => ["fist", "rob", "wheel", "getout"].includes(s)); };
  const side = (c, k = 1) => ({ x: c.x - k * c.hy * (c.vehicle.width / 2 + 9), y: c.y + k * c.hx * (c.vehicle.width / 2 + 9) }), nobodyNear = () => { for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.hypot(p.x - centre().x, p.y - centre().y) < 90) p.x += 250; } city.fight.reset(); };
  const open2 = (at) => !isSolidCell(grid, Math.floor(at.x / 32), Math.floor(at.y / 32)) && !grid.buckets?.[Math.floor(at.y / 32) * grid.cols + Math.floor(at.x / 32)];
  let car;
  assert.ok(until(() => (car = traffic.cars.find((c) => c.placed && c.vehicle.dentedOpen && c.vehicle.id !== "police" && Math.abs(c.hx * c.hy) < 0.01 && open2(side(c)) && open2(side(c, -1)))), 1200), "no car");
  car.cruise = car.speed = 0;
  put(side(car).x, side(car).y); nobodyNear(); step(3);
  assert.equal(button(), "fist", "its driver is in it");
  const { uid, vehicle } = car;
  for (let n = 0; n < 5; n++) carhits.crash(car, 100, car.x, car.y);
  const id = carhits.driver(car);
  assert.ok(until(() => carhits.empty(car), 400), "nobody got out");
  for (let k = 0; k < 40; k++) { nobodyNear(); put(side(car).x, side(car).y); step(); }
  assert.ok(until(() => { nobodyNear(); return taking.can === car; }, 200), "he cannot get in");
  assert.equal(button(), "wheel");
  tap(); step(); nobodyNear();
  assert.ok(taking.busy);
  assert.ok(until(() => { nobodyNear(); return driving.on; }, 300), "not in");
  assert.ok(!car.placed && driving.uid === uid && driving.vehicle === vehicle && carhits.look(driving).dents === 1 && !carhits.look(driving).door);
  assert.ok(carhits.inCar(id) === undefined && Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).some((p) => p.id === id), "its driver is not in the street");
  assert.equal(button(), "getout");
  const from = { x: driving.x, y: driving.y };
  hold(driving.hx, driving.hy); step(80); hold(0, 0);
  assert.ok(Math.hypot(driving.x - from.x, driving.y - from.y) > 60);
  tap();
  assert.ok(until(() => !driving.on, 200), "still in");
  const left = standing.list.at(-1);
  assert.ok(left.uid === uid && Math.hypot(centre().x - left.x, centre().y - left.y) < 50 && carhits.look(left).dents === 1);
  assert.ok(until(() => taking.can === left, 60)); // his own again: no lock
  tap(); assert.ok(until(() => driving.on, 200) && driving.uid === uid && !standing.list.includes(left));

  // Into the back of one that stands.
  const other = traffic.cars.find((c) => c.placed && c.vehicle.dented && c.vehicle.id !== "police" && Math.abs(c.hx * c.hy) < 0.01);
  other.cruise = other.speed = 0;
  driving.enter(vehicle, other.x - other.hx * 200, other.y - other.hy * 200, other.angle, uid);
  const { quad } = gl; let stars = 0;
  gl.quad = (...a) => { if (a[5] === EFFECTS.star.u0) stars++; quad(...a); };
  hold(other.hx, other.hy);
  assert.ok(until(() => { other.speed = 0; return driving.crashes.count; }, 200), "he drives through it");
  step(5); hold(0, 0); gl.quad = quad;
  assert.ok(driving.speed < 30 && stars > 0 && carhits.driver(other) >= 0, `${driving.speed} ${stars}`);
  const gap = (other.x - driving.x) * other.hx + (other.y - driving.y) * other.hy;
  assert.ok(gap > (other.vehicle.length + vehicle.length) / 2 - 4, `${gap} apart`);
  tap(); assert.ok(until(() => !driving.on, 200));

  // A parked one.
  const p = standing.list.find((q) => q.parked && q.kind === "car" && open2(side(q, 1.6)) ), heard = [], { play } = sfx;
  sfx.play = (name, at) => { heard.push([name, at?.rate0]); play(name, at); };
  put(side(p, 1.2).x, side(p, 1.2).y); step(2); nobodyNear();
  assert.ok(until(() => { nobodyNear(); return taking.can === p; }, 60));
  tap();
  let frames = 0;
  assert.ok(until(() => { nobodyNear(); frames++; return driving.on; }, 400), "locked for good");
  sfx.play = play;
  assert.ok(frames > 110 && heard.some(([name, rate]) => name === "horn-car" && rate > 1), `${frames} frames, ${heard}`);
  assert.deepEqual([driving.uid, standing.list.includes(p), standing.at(p.x, p.y)], [p.uid, false, null]);
});

test("at the wheel he runs somebody over: thrown, his doing in their memory, a thump, the car slower; those who see it coming jump", async () => {
  location.search = "?autostart&drive=taxi&at=60,228";
  ({ city, health, stick, clock, memory, card } = await open());
  location.search = "?autostart";
  ({ me, citizens, grid, dip } = city);
  const { driving, traffic } = city, { sfx } = __g, { play } = sfx, heard = [];
  step(30);
  sfx.play = (name, at) => { heard.push(name); play(name, at); };
  let over = 0, clear = 0;
  for (let round = 0; round < 12; round++) {
    const p = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)).find((q) => q.pose === 0 && !q.sink && !q.met);
    p.met = true;
    citizens.release(p); p.scared = 0; p.x = driving.x + 230; p.y = driving.y; p.wait = 9000;
    hold(1, 0);
    let fast = 0, slower = false;
    assert.ok(until(() => { for (const c of traffic.cars) if (c.placed && Math.abs(c.y - driving.y) < 200) traffic.remove(c); if (p.pose === POSE.DOWN) slower ||= driving.speed < fast; else fast = driving.speed; return driving.x > p.x + 60 || p.pose === POSE.DOWN && slower; }, 400));
    if (p.pose === POSE.DOWN && !slower) continue; // a bus of the avenue, not his car
    if (p.pose === POSE.DOWN) { over++; assert.ok(p.energy < 100 && memory.records(p.id).some((e) => e.what === "run_over" && e.by === "kino"), "not his doing"); }
    else { clear++; assert.equal(p.energy, 100); }
  }
  hold(0, 0); sfx.play = play;
  assert.ok(over >= 2 && clear >= 2 && heard.filter((n) => n === "kick").length >= over, `${over} under it, ${clear} clear of it`);
});
