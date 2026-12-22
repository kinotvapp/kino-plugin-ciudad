// Boots game/main.js on stand-ins (GL, DOM, clock, fetch from disk) and plays a fight, a fall into the lake and a
// switch-off: the wiring no unit test sees. Places come from the map's objects, never from fixed cells.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSolidCell } from "../game/collide.mjs";
import { toView } from "../game/fight-hud.mjs";

const game = new URL("../game/", import.meta.url), noop = () => {};
const bars = []; // the y of every energy bar painted (a 34x6 box)

const ctx2d = () => new Proxy({
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 10 }),
  fillRect: (x, y, w, h) => { if (w === 34 && h === 6) bars.push(y); },
}, { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null },
  { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });
const element = () => {
  const two = ctx2d(), el = { width: 300, height: 150, style: {}, addEventListener: noop, removeEventListener: noop, getContext: (type) => (type === "2d" ? two : gl) };
  return el;
};
const els = { ui: element(), city: element() };
let frame = null, now = 0;
Object.assign(globalThis, {
  document: { getElementById: (id) => els[id], createElement: element },
  Image: class { set src(url) { this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
  fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
  location: { search: "?autostart" }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
  requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: () => { frame = null; },
  kino: {
    device: { width: 915, height: 412, dpr: 2, orientation: "landscape", onChange: noop },
    app: { exit: noop, onPause: noop, onResume: noop, ready: noop }, input: { on: noop }, storage: { get: async () => null, set: async () => {} },
  },
});
performance.now = () => now;
const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60 + 1e-6; const f = frame; frame = null; f?.(now); } };

// main.js as it is, with its imports made absolute and one line that hands its insides to the test.
const anchor = "  return {\n    enter() {";
const source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
assert.equal(source.split(anchor).length, 2, "the play scene moved: fix the anchor");
await import("data:text/javascript," + encodeURIComponent(source.replace(anchor,
  "  globalThis.__g = { get city() { return city; }, get problem() { return problem; }, health, stick, cam, view, hitKino };\n" + anchor)));
for (let i = 0; i < 1000 && !__g.city && !__g.problem; i++) { step(); await new Promise((r) => setTimeout(r, 5)); }
assert.ifError(__g.problem);
step(3);

const { city, health, stick } = __g, { me, citizens, grid, dip } = city;
const centre = () => ({ x: me.x + me.w / 2, y: me.y + me.h / 2 });
const put = (x, y) => { me.x = x - me.w / 2; me.y = y - me.h / 2; };
const hold = (dx, dy) => { stick.dx = dx; stick.dy = dy; stick.strength = dx || dy ? 1 : 0; };
// Frames until `done`, at most `max`.
const until = (done, max = 300) => { for (let i = 0; i < max && !done(); i++) step(); return done(); };
let obstacle;
const setObstacle = city.traffic.setObstacle.bind(city.traffic);
city.traffic.setObstacle = (o) => { obstacle = o; setObstacle(o); };

// Somebody with nothing solid around, to stand next to.
function somebody(skip) {
  for (let i = 0; i < citizens.count; i++) {
    const p = citizens.at(i), c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    let open = p !== skip;
    for (let y = r - 1; y <= r + 1; y++) for (let x = c - 2; x <= c + 2; x++) open &&= !isSolidCell(grid, x, y) && !grid.buckets?.[y * grid.cols + x];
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
