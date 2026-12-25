import test from "node:test";
import assert from "node:assert/strict";
import { createTailor } from "../game/tailor.mjs";

// Canvases that hold no picture: who is given what is what counts here.
const context = () => ({
  imageSmoothingEnabled: false, drawn: [], drawImage(img) { this.drawn.push(img); }, putImageData() {},
  getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
});
globalThis.document = { createElement: () => { const two = context(); return { getContext: () => two }; } };

const hero = { name: "hero" }, sheet = { width: 1024, height: 1024 }, rider = { u0: 0.25, v0: 0.5, u1: 0.3, v1: 0.6 };
function make(load) {
  const seen = { hero: [], patch: [], faces: [], errors: [], loads: [] };
  const gl = { setHero: (img) => seen.hero.push(img), patchSprites: (img, x, y) => seen.patch.push(img && { x, y, w: img.width, h: img.height }) };
  const tailor = createTailor({ gl, hero, sheet, rider, changed: (f) => seen.faces.push(f), report: (what) => seen.errors.push(what),
    load: (url) => { seen.loads.push(url); return load(url); } });
  return { tailor, seen };
}
const red = [200, 0, 0];

test("nothing dyed: the drawn pictures, and the dye is never loaded", async () => {
  const { tailor, seen } = make(async () => ({}));
  tailor.dress();
  assert.equal(await tailor.wear({ hair: null, top: null, legs: null }), true);
  tailor.preview(context(), 0, 0, 64, {});
  assert.deepEqual([seen.hero, seen.patch, seen.faces, seen.loads], [[hero], [null], [null], []]);
});

test("in colours: his sheet, the rider's cell and his face; off again, the drawn ones", async () => {
  const { tailor, seen } = make(async () => ({}));
  assert.equal(await tailor.wear({ top: red }), true);
  assert.equal(seen.hero.at(-1).width, 2048);
  assert.deepEqual(seen.patch.at(-1), { x: 256, y: 512, w: 51, h: 102 });
  assert.ok(seen.faces.at(-1));
  await tailor.wear({});
  assert.deepEqual([seen.hero.at(-1), seen.patch.at(-1), seen.faces.at(-1)], [hero, null, null]);
  assert.equal(seen.loads.length, 2);
});

test("of two calls that cross, the later wins", async () => {
  let go;
  const wait = new Promise((done) => (go = done)), { tailor, seen } = make(() => wait);
  const first = tailor.wear({ top: red }), second = tailor.wear({ legs: red });
  go({});
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.equal(seen.hero.length, 1);
  const third = tailor.wear({ hair: red }), none = tailor.wear({});
  assert.deepEqual(await Promise.all([third, none]), [false, true]);
  assert.equal(seen.hero.at(-1), hero);
});

test("a dye that does not load: he stays as he is, it is reported, and tried again", async () => {
  let fail = true;
  const { tailor, seen } = make(async () => { if (fail) throw new Error("no"); return {}; });
  assert.equal(await tailor.wear({ top: red }), false);
  assert.deepEqual([seen.hero, seen.errors], [[], ["dye"]]);
  fail = false;
  assert.equal(await tailor.wear({ top: red }), true);
});

test("preview: as drawn until the dye is here, then in colours, made once for each", async () => {
  const { tailor, seen } = make(async () => ({})), ctx = context();
  tailor.preview(ctx, 0, 0, 64, { top: red });
  assert.equal(ctx.drawn.at(-1), hero);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(seen.faces.length, 1, "told to draw again");
  tailor.preview(ctx, 0, 0, 64, { top: red });
  tailor.preview(ctx, 0, 0, 64, { top: red });
  assert.notEqual(ctx.drawn.at(-1), hero);
  assert.equal(ctx.drawn.at(-1), ctx.drawn.at(-2));
  assert.equal(ctx.imageSmoothingEnabled, false, "left as it was");
});

test("on a motorbike of another colour: left to the shader as drawn, painted here when he is dyed", async () => {
  const { tailor, seen } = make(async () => ({}));
  assert.equal(tailor.ride(3), 3);
  await tailor.wear({ top: red });
  const n = seen.patch.length;
  assert.deepEqual([tailor.ride(3), seen.patch.length], [0, n]);
  assert.deepEqual([tailor.ride(5), tailor.ride(5), seen.patch.length], [0, 0, n + 1]);
});
