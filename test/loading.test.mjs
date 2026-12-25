// The city in steps (game/loading.mjs): the order, how far it says it is, when it breathes; and main.js's city made with a
// breath at every chance against the same made without one.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLoading, drain } from "../game/loading.mjs";

function* count(n, seen) { for (let i = 0; i < n; i++) { seen?.push(i); yield; } return n; }

test("the steps go in order and progress never goes back", async () => {
  const go = createLoading({ a: 1, b: 2, c: 1 }, { breathe: async () => {} }), seen = [go.progress];
  for (const name of ["a", "b", "c"]) { await go.step(name); seen.push(go.progress); }
  go.end();
  assert.deepEqual([...seen, go.progress], [0, 0, 0.25, 0.75, 1]);
  await assert.rejects(go.step("b"), /out of order/);
  await assert.rejects(go.step("nothing"), /out of order/);
  assert.equal(go.progress, 1);
});

test("it breathes only once a slice of time has gone by, between steps and inside them", async () => {
  let now = 0, breaths = 0;
  const go = createLoading({ a: 1, b: 1 }, { now: () => now, breathe: async () => { breaths++; }, slice: 12 });
  await go.step("a");
  now = 11; await go.pause();
  assert.equal(breaths, 0);
  now = 12; await go.pause();
  assert.equal(breaths, 1);
  const long = (function* () { for (let i = 0; i < 10; i++) { now += 5; yield; } return "made"; })();
  assert.equal(await go.run(long), "made");
  assert.equal(breaths, 4); // 50 ms of work, a breath each 15
});

test("an error stops it where it is", async () => {
  const go = createLoading({ a: 1, b: 1 }, { breathe: async () => {} });
  await go.step("a");
  await go.step("b");
  await assert.rejects(go.run((function* () { yield; throw new Error("no"); })()), /no/);
  assert.equal(go.progress, 0.5);
});

test("a hidden page is not waited on: no frame is asked for", async () => {
  globalThis.document = { hidden: true };
  globalThis.requestAnimationFrame = () => assert.fail("waits for a frame");
  const seen = [], go = createLoading({ a: 1 }, { slice: 0 });
  await go.step("a");
  assert.equal(await go.run(count(50, seen)), 50);
  assert.equal(seen.length, 50);
  assert.equal(drain(count(3)), 3);
});

// ---- main.js, on stand-ins (as main-smoke.test.mjs's, only what the start needs)
const game = new URL("../game/", import.meta.url), noop = () => {};
const ctx2d = () => new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 10 }) },
  { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null }, { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });
const element = () => { const two = ctx2d(); return { width: 300, height: 150, style: {}, addEventListener: noop, removeEventListener: noop, getContext: (type) => (type === "2d" ? two : gl) }; };

async function boot(slice) {
  const els = { ui: element(), city: element(), mini: element() }, store = new Map();
  let frame = null, now = 0, breaths = 0;
  const Channel = globalThis.MessageChannel;
  Object.assign(globalThis, {
    document: { getElementById: (id) => els[id], createElement: element },
    Image: class { set src(url) { this.url = String(url); this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
    fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
    location: { search: "?autostart" }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
    requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: noop,
    kino: { device: { width: 915, height: 412, dpr: 2, orientation: "landscape", onChange: noop }, app: { exit: noop, onPause: noop, onResume: noop, ready: noop }, input: { on: noop },
      storage: { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); } } },
    MessageChannel: class extends Channel { constructor() { super(); breaths++; } },
    __slice: slice, __g: null,
  });
  // The kit's loop runs, so that title and play do; nobody moves, the clock of performance.now being the real one only for the breaths.
  let source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
  for (const [at, to] of [
    ["createLoading(STEPS, {", "createLoading(STEPS, { slice: globalThis.__slice,"],
    ["gl.uploadSteps(chunks, shades)", "gl.uploadSteps(globalThis.__chunks = chunks, globalThis.__shades = shades)"],
    ["const places = createPlaces(", "const places = globalThis.__places = createPlaces("],
    ["const walk = cityKinds(", "const walk = globalThis.__walk = cityKinds("],
    ["  return {\n    enter() {", "  globalThis.__g = { get city() { return city; }, get problem() { return problem; } };\n  return {\n    enter() {"],
  ]) { assert.equal(source.split(at).length, 2, `main.js moved: ${at}`); source = source.replace(at, () => to); }
  await import("data:text/javascript," + encodeURIComponent(`${source}\n// ${slice}`));
  for (const t0 = Date.now(); Date.now() - t0 < 90000 && !__g.city && !__g.problem;) {
    const f = frame; frame = null; f?.(now += 17);
    await new Promise((r) => setTimeout(r, 2));
  }
  assert.ifError(__g.problem);
  const { city } = __g, people = Array.from({ length: city.citizens.count }, (_, i) => { const p = city.citizens.at(i); return [p.id, p.x, p.y, p.dir, p.look, p.variant]; });
  globalThis.MessageChannel = Channel;
  return { breaths, people, chunks: __chunks, shades: __shades, walk: __walk, junctions: city.signals.junctions, homes: __places.homes, work: __places.workplaces() };
}

test("the city made in steps is the one made at once: meshes, the ground people walk on, signals, places and the first people", async () => {
  const once = await boot(Infinity), steps = await boot(0);
  assert.equal(once.breaths, 0);
  assert.ok(steps.breaths > 200, `${steps.breaths} breaths`);
  assert.equal(steps.chunks.length, once.chunks.length);
  for (let i = 0; i < once.chunks.length; i++) { assert.deepEqual(steps.chunks[i].vertices, once.chunks[i].vertices, `chunk ${i}`); assert.deepEqual(steps.chunks[i].indices, once.chunks[i].indices, `chunk ${i}`); }
  assert.deepEqual(steps.shades, once.shades);
  assert.deepEqual(steps.walk, once.walk);
  assert.deepEqual(steps.junctions, once.junctions);
  assert.deepEqual(steps.homes, once.homes);
  assert.deepEqual(steps.work, once.work);
  assert.ok(once.people.length > 0, "nobody about");
  assert.deepEqual(steps.people, once.people);
});
