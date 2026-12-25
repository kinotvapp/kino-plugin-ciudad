import test from "node:test";
import assert from "node:assert/strict";
import { createTopdown } from "../game/kit/topdown-gl.mjs";
import { UP, buildChunks } from "../game/kit/td-mesh.mjs";
import { buildShadows } from "../game/kit/td-shadow.mjs";
import { sunAt } from "../game/sun.mjs";
import { CITY_FRAG, SPRITE_FRAG } from "../game/kit/td-glsl.mjs";
import { fakeCanvas } from "./fake-gl.mjs";

const FOV = Math.PI / 3;
const UV = { u0: 0, v0: 0, u1: 0.125, v1: 0.125 };
// In an order in which no two seen together follow each other, so that each is a draw of its own; that neighbours are joined has its own test.
const apart = (list) => [...list.filter((c) => Math.round(c.x0 / 512) % 2), ...list.filter((c) => !(Math.round(c.x0 / 512) % 2))];
const row = buildChunks({
  cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 16,
  groundAt: () => UV,
  buildingAt: (c, r) => ((c + r) % 3 === 0 ? { floors: 1 + ((c * r) % 8), roof: UV, wall: UV } : null),
});
const chunks = apart(row);
// How many shared pairs of buffers a list takes: as many chunks each as 65536 vertices hold.
const packs = (list) => list.reduce(([n, left], c) => { const v = c.vertices.length / 6; return v > left ? [n + 1, 65536 - v] : [n, left - v]; }, [0, 0])[0];
const atlas = { width: 1024, height: 1024 }, sheet = { width: 320, height: 512 };

function setup() {
  const canvas = fakeCanvas(), gl = canvas.gl;
  const td = createTopdown(canvas, { kino: null });
  td.setAtlas(atlas);
  td.setSprites(sheet, 5, 8);
  td.upload(chunks);
  td.resize(800, 400, 1);
  return { canvas, gl, td };
}
// Camera at the map centre, z 333, aspect 2: ground rect x 640..1408, y 832..1216 -> chunk cols 1-2, rows 1-2.
const CENTRE = [1024, 1024, 333];
const centreChunks = chunks.filter((c) => c.x0 >= 512 && c.x1 <= 1536 && c.y0 >= 512 && c.y1 <= 1536);

test("context: WebGL 1 with a depth buffer, depth test and back-face culling with clockwise fronts", () => {
  const { canvas, gl, td } = setup();
  assert.equal(td.available, true);
  assert.equal(canvas.contextOptions.depth, true);
  assert.equal(canvas.contextOptions.antialias, false);
  const enabled = gl.named("enable").map((c) => c.args[0]);
  assert.ok(enabled.includes(gl.DEPTH_TEST) && enabled.includes(gl.CULL_FACE));
  assert.equal(gl.last("frontFace").args[0], gl.CW); // proven against lookDown's mirror in td-mesh.test.mjs
  assert.equal(gl.last("cullFace").args[0], gl.BACK);
  assert.equal(gl.named("useProgram").length, 2); // the city's and the sprites', told their units
});

test("textures: atlas, sheet and hero mipmapped LINEAR_MIPMAP_LINEAR, people LINEAR without mipmaps, all clamped", () => {
  const canvas = fakeCanvas(), gl = canvas.gl, td = createTopdown(canvas, {});
  let m = gl.mark();
  td.setAtlas(atlas);
  const params = (from) => Object.fromEntries(gl.since(from, "texParameteri").map((c) => [c.args[1], c.args[2]]));
  assert.equal(gl.since(m, "generateMipmap").length, 1);
  assert.equal(params(m)[gl.TEXTURE_MIN_FILTER], gl.LINEAR_MIPMAP_LINEAR);
  assert.equal(params(m)[gl.TEXTURE_WRAP_S], gl.CLAMP_TO_EDGE);
  m = gl.mark();
  td.setSprites(sheet, 5, 8);
  assert.equal(gl.since(m, "generateMipmap").length, 1);
  assert.equal(params(m)[gl.TEXTURE_MIN_FILTER], gl.LINEAR_MIPMAP_LINEAR);
  assert.equal(gl.since(m, "pixelStorei").length, 0);
  m = gl.mark();
  td.setHero(sheet, 16, 8); // premultiplied, and the setting put back for the textures that come after
  assert.deepEqual(gl.since(m, "pixelStorei").map((c) => c.args), [[gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false]]);
  assert.equal(params(m)[gl.TEXTURE_MIN_FILTER], gl.LINEAR_MIPMAP_LINEAR);
  assert.equal(params(m)[gl.TEXTURE_MAG_FILTER], gl.LINEAR);
  m = gl.mark();
  td.setPeople(sheet, dye, COLOURS, 4, 2); // not powers of two
  assert.deepEqual(gl.since(m, "pixelStorei").map((c) => c.args), [ // the figures premultiplied; the dye as it is, for it holds amounts
    [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false],
    [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL]]);
  assert.deepEqual(gl.since(m, "activeTexture").map((c) => c.args[0]), [gl.TEXTURE1, gl.TEXTURE2, gl.TEXTURE0], "each on its own unit, and back");
  assert.equal(gl.since(m, "generateMipmap").length, 0);
  assert.equal(params(m)[gl.TEXTURE_WRAP_S], gl.CLAMP_TO_EDGE);
  assert.equal(params(m)[gl.TEXTURE_WRAP_T], gl.CLAMP_TO_EDGE);
  // The figures and the dye smooth, the table of colours exact.
  assert.deepEqual(gl.since(m, "texParameteri").filter((c) => c.args[1] === gl.TEXTURE_MAG_FILTER).map((c) => c.args[2]), [gl.LINEAR, gl.LINEAR, gl.NEAREST]);
});

test("draw: one drawElements per visible chunk plus one for the sprite batch, and stats match", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  td.sprite(1040, 1024, 12, 32, 32, 1, 0);
  const m = gl.mark();
  td.draw();
  const draws = gl.since(m, "drawElements");
  assert.equal(centreChunks.length, 4);
  assert.equal(draws.length, 5);
  assert.equal(td.stats.drawCalls, 5);
  assert.equal(td.stats.tris, centreChunks.reduce((s, c) => s + c.tris, 0) + 4);
  assert.deepEqual(draws.slice(0, 4).map((d) => d.args[1]).sort(), centreChunks.map((c) => c.indices.length).sort());
  assert.equal(draws[4].args[1], 12);
  assert.deepEqual(gl.errors, []);
  // The batch was flushed: the next frame without sprite() draws only chunks.
  td.draw();
  assert.equal(td.stats.drawCalls, 4);
});

// Kino's quad reaches past his collider; roofs next to him must not clip it, so sprite() ignores depth.
test("draw: chunks with the depth test on, the sprite batch with it off, then back on", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  const m = gl.mark();
  td.draw();
  const after = gl.calls.slice(m), depth = (c) => (c.fn === "enable" || c.fn === "disable") && c.args[0] === gl.DEPTH_TEST;
  const draws = after.map((c, i) => [c, i]).filter(([c]) => c.fn === "drawElements").map(([, i]) => i);
  const off = after.findIndex((c) => c.fn === "disable" && c.args[0] === gl.DEPTH_TEST);
  const on = after.findLastIndex((c) => c.fn === "enable" && c.args[0] === gl.DEPTH_TEST);
  assert.equal(after.filter(depth).length, 2);
  assert.ok(off > draws.at(-2) && off < draws.at(-1), "disabled after the chunks, before the sprites");
  assert.ok(on > draws.at(-1), "re-enabled after the sprites");
  // A frame without sprites leaves the depth state alone.
  const m2 = gl.mark();
  td.draw();
  assert.equal(gl.calls.slice(m2).filter(depth).length, 0);
});

test("off-screen chunks issue no draw calls", () => {
  const { gl, td } = setup();
  td.setCamera(-5000, -5000, 533, FOV);
  const m = gl.mark();
  td.draw();
  assert.equal(gl.since(m, "drawElements").length, 0);
  assert.deepEqual(td.stats, { drawCalls: 0, tris: 0 });
});

test("sprite: screen-aligned ground quad of the sheet cell, wound to survive culling, capped at 192", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.sprite(1000, 1010, 12, 20, 40, 2, 3);
  td.draw();
  const d = gl.last("bufferSubData").args[2], vp = gl.last("uniformMatrix4fv").args[2];
  assert.equal(d.length, 24);
  const xs = [0, 6, 12, 18].map((o) => d[o]), ys = [0, 6, 12, 18].map((o) => d[o + 1]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [990, 1010, 990, 1030]);
  assert.ok([0, 6, 12, 18].every((o) => d[o + 2] === 12));
  const us = [0, 6, 12, 18].map((o) => d[o + 3]), vs = [0, 6, 12, 18].map((o) => d[o + 4]);
  assert.deepEqual([Math.min(...us), Math.max(...us)], [Math.fround(0.4), Math.fround(0.6)]);
  assert.deepEqual([Math.min(...vs), Math.max(...vs)], [3 / 8, 4 / 8]);
  // The first triangle of the quad (indices 0,1,2) lands clockwise on screen, like the roofs.
  const idx = gl.named("bufferData").find((c) => c.args[0] === gl.ELEMENT_ARRAY_BUFFER && c.args[1].length === 256 * 6).args[1];
  const ndc = (o) => { const [x, y, z] = [d[o], d[o + 1], d[o + 2]], w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [(vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w, (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w]; };
  const [a, b, c] = [ndc(idx[0] * 6), ndc(idx[1] * 6), ndc(idx[2] * 6)];
  assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) < 0);
  for (let i = 0; i < 200; i++) td.sprite(1000, 1000, 12, 8, 8, 0, 0);
  td.draw();
  assert.equal(gl.last("drawElements").args[1], 192 * 6);
});

const flat = (td, gl) => { td.setCamera(...CENTRE, FOV); td.draw(); return gl.last("bufferSubData").args[2]; };
const O = [0, 6, 12, 18];
test("quad at angle 0 spans w along x and h along y", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.quad(100, 50, 12, 10, 40, 0, 0, 1, 1);
  const d = flat(td, gl);
  assert.deepEqual([Math.min(...O.map((o) => d[o])), Math.max(...O.map((o) => d[o])), Math.min(...O.map((o) => d[o + 1])), Math.max(...O.map((o) => d[o + 1]))], [95, 105, 30, 70]);
  assert.ok(O.every((o) => (d[o + 4] === 0) === (d[o + 1] === 30)));
});
test("quad at pi/2 swaps the extents", () => {
  const { gl, td } = setup();
  td.quad(100, 50, 12, 10, 40, 0, 0, 1, 1, Math.PI / 2);
  const d = flat(td, gl);
  const near = (a, b) => Math.abs(a - b) < 1e-4;
  assert.ok(near(Math.min(...O.map((o) => d[o])), 80) && near(Math.max(...O.map((o) => d[o])), 120));
  assert.ok(near(Math.min(...O.map((o) => d[o + 1])), 45) && near(Math.max(...O.map((o) => d[o + 1])), 55));
  assert.ok(O.every((o) => (d[o + 4] === 0) === near(d[o], 120)));
});
test("shade reaches the vertex", () => {
  const { gl, td } = setup();
  td.quad(100, 50, 12, 10, 40, 0, 0, 1, 1, 0.3, 1.7);
  td.sprite(0, 0, 12, 8, 8, 0, 0, 2.5);
  const d = flat(td, gl);
  assert.deepEqual(O.map((o) => d[o + 5]), Array(4).fill(Math.fround(1.7)));
  assert.deepEqual(O.map((o) => d[24 + o + 5]), Array(4).fill(2.5));
});
test("192 sprites fit, the 193rd is dropped", () => {
  const { td } = setup();
  td.setCamera(...CENTRE, FOV);
  for (let i = 0; i < 193; i++) td.quad(1000, 1000, 12, 8, 8, 0, 0, 1, 1, i);
  td.draw();
  assert.equal(td.stats.tris, centreChunks.reduce((s, c) => s + c.tris, 0) + 384);
});
test("sprite and quad share one draw call", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.sprite(1000, 1000, 12, 8, 8, 0, 0);
  td.quad(1000, 1000, 12, 8, 8, 0, 0, 1, 1, 1);
  const m = gl.mark();
  td.draw();
  assert.equal(gl.since(m, "drawElements").length, 5);
  assert.equal(gl.last("drawElements").args[1], 12);
});

test("context lost then restored: unavailable while lost, then draws again from re-created objects (Review Focus 2)", () => {
  const { canvas, gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  const e = canvas.fire("webglcontextlost");
  assert.equal(e.defaultPrevented, true);
  assert.equal(td.available, false);
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  let m = gl.mark();
  td.draw();
  assert.equal(gl.since(m, "drawElements").length, 0);
  m = gl.mark();
  canvas.fire("webglcontextrestored");
  assert.equal(td.available, true);
  assert.equal(gl.since(m, "createProgram").length, 2);
  assert.equal(gl.since(m, "createBuffer").length, packs(chunks) * 2 + 2);
  assert.equal(gl.since(m, "texImage2D").length, 5); // the atlas, the sheet, the two stand-ins and the ripples
  assert.ok(gl.since(m, "viewport").some((c) => c.args[2] === 800 && c.args[3] === 400));
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  td.draw();
  assert.equal(td.stats.drawCalls, 5);
  assert.deepEqual(gl.errors, []); // nothing from before the loss was used
});

test("a patch of the sheet: painted over it, again after a lost context, and off with null", () => {
  const { canvas, gl, td } = setup(), patch = { width: 43, height: 112 };
  let m = gl.mark();
  td.patchSprites(patch, 8, 16);
  assert.deepEqual(gl.since(m, "texSubImage2D").map((c) => [c.args[2], c.args[3], c.args.at(-1)]), [[8, 16, patch]]);
  assert.equal(gl.since(m, "generateMipmap").length, 1);
  canvas.fire("webglcontextlost");
  m = gl.mark();
  canvas.fire("webglcontextrestored");
  assert.equal(gl.since(m, "texSubImage2D").length, 1);
  m = gl.mark();
  td.patchSprites(null);
  assert.equal(gl.since(m, "texSubImage2D").length, 0);
  assert.equal(gl.since(m, "texImage2D").at(-1).args.at(-1), sheet, "the drawn sheet again");
  m = gl.mark();
  td.patchSprites(null);
  assert.equal(gl.since(m, "texImage2D").length, 0, "nothing to take off");
  assert.deepEqual(gl.errors, []);
});

test("a failed restore reports through onError, releases the context and stays unavailable", () => {
  const canvas = fakeCanvas(), gl = canvas.gl, errors = [];
  const td = createTopdown(canvas, { kino: null, onError: (e) => errors.push(e) });
  td.setAtlas(atlas); td.upload(chunks);
  canvas.fire("webglcontextlost");
  gl.getProgramParameter = () => false;
  const m = gl.mark();
  canvas.fire("webglcontextrestored");
  assert.equal(td.available, false);
  assert.equal(errors.length, 1);
  assert.match(String(errors[0].message), /link/);
  assert.match(td.error, /link/);
  assert.equal(gl.since(m, "loseContext").length, 1);
});

test("resize(800, 400, 1) sets the viewport and the next projection uses aspect 2 (Review Focus 4)", () => {
  const { canvas, gl, td } = setup();
  assert.deepEqual(gl.last("viewport").args, [0, 0, 800, 400]);
  assert.equal(canvas.width, 800);
  assert.equal(canvas.height, 400);
  td.setCamera(...CENTRE, FOV);
  td.draw();
  let vp = gl.last("uniformMatrix4fv").args[2];
  assert.ok(Math.abs(-vp[5] / vp[0] - 2) < 1e-5);
  td.resize(300, 600, 0.5);
  assert.deepEqual(gl.last("viewport").args, [0, 0, 150, 300]);
  assert.deepEqual([canvas.width, canvas.height, canvas.style.width, canvas.style.height], [150, 300, "300px", "600px"]);
  td.draw();
  vp = gl.last("uniformMatrix4fv").args[2];
  assert.ok(Math.abs(-vp[5] / vp[0] - 0.5) < 1e-5);
});

test("draw, sprite and setCamera create no typed arrays over 100 frames", () => {
  const { td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.draw();
  const Real = globalThis.Float32Array;
  let made = 0;
  globalThis.Float32Array = new Proxy(Real, { construct(t, a, nt) { made++; return Reflect.construct(t, a, nt); } });
  try {
    for (let i = 0; i < 100; i++) {
      td.setCamera(1024 + i, 1024 + i, 333 + i, FOV);
      td.sprite(1024 + i, 1024, 12, 32, 32, i % 5, i % 8);
      td.draw();
    }
  } finally {
    globalThis.Float32Array = Real;
  }
  assert.equal(made, 0);
});

test("no WebGL: available false and every method is a safe no-op", () => {
  const canvas = fakeCanvas({ noContext: true });
  const td = createTopdown(canvas, {});
  assert.equal(td.available, false);
  td.setAtlas(atlas); td.setSprites(sheet, 5, 8); td.upload(chunks); td.resize(800, 400, 1);
  td.setCamera(...CENTRE, FOV); td.sprite(0, 0, 12, 32, 32, 0, 0); td.draw(); td.destroy();
  assert.deepEqual(td.stats, { drawCalls: 0, tris: 0 });
});

test("upload replaces the chunk buffers; destroy frees everything and releases the context", () => {
  const { canvas, gl, td } = setup();
  let m = gl.mark();
  td.upload(chunks.slice(0, 2));
  assert.equal(gl.since(m, "deleteBuffer").length, packs(chunks) * 2);
  assert.equal(gl.since(m, "createBuffer").length, 2, "the two share one pair");
  m = gl.mark();
  td.destroy();
  assert.equal(td.available, false);
  assert.equal(gl.since(m, "loseContext").length, 1);
  assert.equal(gl.since(m, "deleteProgram").length, 2);
  assert.equal(gl.since(m, "deleteTexture").length, 5);
  assert.equal((canvas.listeners.webglcontextlost ?? []).length, 0);
  assert.equal((canvas.listeners.webglcontextrestored ?? []).length, 0);
  td.draw();
});

const people = { width: 256, height: 128 }, dye = { width: 256, height: 128 };
const COLOURS = Uint8Array.from({ length: 2 * 16 }, (_, i) => i); // two rows of four colours
function peopleSetup() {
  const s = setup();
  s.td.setPeople(people, dye, COLOURS, 4, 2);
  s.td.setCamera(...CENTRE, FOV);
  return s;
}
// The state that was in force at each draw call recorded after `from` (draw() leaves the default state behind).
function passes(gl, from) {
  const state = { depth: true, write: true, blend: false, tex: null }, out = [];
  for (const { fn, args } of gl.calls.slice(from)) {
    if ((fn === "enable" || fn === "disable") && args[0] === gl.DEPTH_TEST) state.depth = fn === "enable";
    if ((fn === "enable" || fn === "disable") && args[0] === gl.BLEND) state.blend = fn === "enable";
    if (fn === "depthMask") state.write = args[0];
    if (fn === "bindTexture") state.tex = args[1];
    if (fn === "drawElements") out.push({ count: args[1], ...state });
  }
  return { draws: out, state };
}

test("people pass: chunks, shadows, people, then sprites, each with its state, and the state restored", () => {
  const { gl, td } = peopleSetup();
  td.person(1024, 1024, 2, 32, 0, 0);
  td.person(1050, 1024, 2, 32, 1, 0);
  td.shadow(1024, 1034, 20, 10);
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  const m = gl.mark();
  td.draw();
  const { draws, state } = passes(gl, m), [shadows, folk, sprites] = draws.slice(4);
  assert.equal(draws.length, 7);
  assert.deepEqual([shadows.count, shadows.depth, shadows.write, shadows.blend], [6, true, false, true]);
  assert.deepEqual([folk.count, folk.depth, folk.write, folk.blend], [12, true, false, true], "soft edges over what is behind, roofs still hiding them");
  assert.deepEqual([sprites.count, sprites.depth, sprites.write, sprites.blend], [6, false, false, false]);
  assert.notEqual(folk.tex, draws[0].tex);
  assert.notEqual(folk.tex, sprites.tex);
  assert.deepEqual([state.depth, state.write, state.blend], [true, true, false]);
  assert.deepEqual(gl.since(m, "blendFunc").map((c) => c.args), [[gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA], [gl.ONE, gl.ONE_MINUS_SRC_ALPHA]], "the people premultiplied");
  assert.equal(td.stats.drawCalls, 7);
  assert.equal(td.stats.tris, centreChunks.reduce((s, c) => s + c.tris, 0) + 8);
  assert.deepEqual(gl.errors, []);
  // Flushed: the next frame has only chunks and touches no pass state.
  const m2 = gl.mark();
  td.draw();
  assert.equal(gl.since(m2, "drawElements").length, 4);
  for (const fn of ["enable", "disable", "depthMask", "bufferSubData"]) assert.equal(gl.since(m2, fn).filter((c) => c.args[0] !== gl.CULL_FACE).length, 0, fn); // culling is switched around the city every frame
});

// Vertex order of a quad: top-left, top-right, bottom-right, bottom-left.
const column = (d, k) => O.map((o) => d[o + k]);
const queuedData = (gl, td, queue) => { queue(); const m = gl.mark(); td.draw(); return gl.since(m, "bufferSubData")[0].args[2]; };

test("person: square ground quad of the people cell, upper edge raised by lean", () => {
  const { gl, td } = peopleSetup();
  const d = queuedData(gl, td, () => td.person(100, 50, 2, 40, 1, 1, false, 6));
  assert.deepEqual(column(d, 0), [80, 120, 120, 80]);
  assert.deepEqual(column(d, 1), [30, 30, 70, 70]);
  assert.deepEqual(column(d, 2), [8, 8, 2, 2]);
  assert.deepEqual(column(d, 3), [0.25, 0.5, 0.5, 0.25]);
  assert.deepEqual(column(d, 4), [0.5, 0.5, 1, 1]);
  assert.deepEqual(column(d, 5), [-16, -16, -16, -16]); // the first row of colours
});

test("person: the row of their colours goes to the shader in the shade", () => {
  const { gl, td } = peopleSetup();
  const d = queuedData(gl, td, () => td.person(100, 50, 2, 40, 1, 1, false, 0, 61));
  assert.deepEqual(column(d, 5), [-77, -77, -77, -77]);
});

test("person: mirror swaps u only, so the winding stays; no lean is flat", () => {
  const { gl, td } = peopleSetup();
  const d = queuedData(gl, td, () => td.person(100, 50, 2, 40, 1, 1, true));
  assert.deepEqual(column(d, 0), [80, 120, 120, 80]);
  assert.deepEqual(column(d, 2), [2, 2, 2, 2]);
  assert.deepEqual(column(d, 3), [0.5, 0.25, 0.25, 0.5]);
});

test("person: sway takes the upper corners aside and leaves the feet; without it, the same bytes", () => {
  const { gl, td } = peopleSetup();
  const d = (...more) => [...queuedData(gl, td, () => td.person(100, 50, 2, 40, 1, 1, false, 6, 3, ...more))];
  const still = d();
  assert.deepEqual(d(0), still);
  const moved = d(0.5);
  assert.deepEqual(column(moved, 0), [80.5, 120.5, 120, 80]);
  assert.deepEqual(moved.filter((_, i) => i % 6), still.filter((_, i) => i % 6), "nothing but x");
});

test("shadow: ellipse quad at z 1, uv 0..1, negative shade", () => {
  const { gl, td } = peopleSetup();
  const d = queuedData(gl, td, () => td.shadow(100, 50, 20, 10));
  assert.deepEqual(column(d, 0), [90, 110, 110, 90]);
  assert.deepEqual(column(d, 1), [45, 45, 55, 55]);
  assert.deepEqual(column(d, 2), [1, 1, 1, 1]);
  assert.deepEqual(column(d, 3), [0, 1, 1, 0]);
  assert.deepEqual(column(d, 4), [0, 0, 1, 1]);
  assert.deepEqual(column(d, 5), [-1, -1, -1, -1]);
});

test("192 people quads and 192 shadows fit, the rest are dropped", () => {
  const { gl, td } = peopleSetup();
  for (let i = 0; i < 200; i++) { td.person(1024, 1024, 2, 32, 0, 0); td.shadow(1024, 1024, 20, 10); }
  const m = gl.mark();
  td.draw();
  assert.deepEqual(gl.since(m, "drawElements").slice(4).map((c) => c.args[1]), [192 * 6, 192 * 6]);
});

test("people texture: LINEAR and clamped without mipmaps, rebuilt after a context loss, freed by destroy", () => {
  const { canvas, gl, td } = setup();
  let m = gl.mark();
  td.setPeople(people, dye, COLOURS, 4, 2);
  const params = Object.fromEntries(gl.since(m, "texParameteri").slice(0, 4).map((c) => [c.args[1], c.args[2]])); // the figures'
  assert.equal(gl.since(m, "generateMipmap").length, 0);
  assert.equal(params[gl.TEXTURE_MIN_FILTER], gl.LINEAR);
  assert.equal(params[gl.TEXTURE_MAG_FILTER], gl.LINEAR);
  assert.equal(params[gl.TEXTURE_WRAP_S], gl.CLAMP_TO_EDGE);
  assert.equal(params[gl.TEXTURE_WRAP_T], gl.CLAMP_TO_EDGE);
  canvas.fire("webglcontextlost");
  td.person(0, 0, 2, 32, 0, 0); td.shadow(0, 0, 8, 8); td.draw();
  m = gl.mark();
  canvas.fire("webglcontextrestored");
  const images = gl.since(m, "texImage2D").map((c) => c.args.at(-1));
  assert.ok(images.includes(people) && images.includes(dye));
  const table = images.find((d) => ArrayBuffer.isView(d) && d.length === 4 * 256 * 4);
  assert.equal(table.length, 4 * 256 * 4);
  assert.deepEqual([...table.slice(0, COLOURS.length)], [...COLOURS], "the colours are there again");
  td.setCamera(...CENTRE, FOV);
  td.person(1024, 1024, 2, 32, 0, 0);
  td.draw();
  assert.equal(td.stats.drawCalls, 5);
  assert.deepEqual(gl.errors, []);
  m = gl.mark();
  td.destroy();
  assert.equal(gl.since(m, "deleteTexture").length, 8);
});

test("person and shadow create no typed arrays over 100 frames", () => {
  const { td } = peopleSetup();
  td.draw();
  const Real = globalThis.Float32Array;
  let made = 0;
  globalThis.Float32Array = new Proxy(Real, { construct(t, a, nt) { made++; return Reflect.construct(t, a, nt); } });
  const sub = Real.prototype.subarray;
  Real.prototype.subarray = function (...a) { made++; return sub.apply(this, a); };
  try {
    for (let i = 0; i < 100; i++) {
      td.person(1024 + i, 1024, 2, 32, i % 4, i % 2, i % 2 === 0, 4);
      td.shadow(1024 + i, 1024, 20, 10);
      td.draw();
    }
  } finally {
    globalThis.Float32Array = Real;
    Real.prototype.subarray = sub;
  }
  assert.equal(made, 0);
});

test("no WebGL: the people calls are safe no-ops", () => {
  const td = createTopdown(fakeCanvas({ noContext: true }), {});
  td.setPeople(people, dye, COLOURS, 4, 2); td.person(0, 0, 2, 32, 0, 0); td.shadow(0, 0, 8, 8); td.draw(); td.destroy();
  assert.equal(td.available, false);
});

test("people queued without a people texture issue no draw call", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.person(1024, 1024, 2, 32, 0, 0);
  const m = gl.mark();
  td.draw();
  assert.equal(gl.since(m, "drawElements").length, 4);
  assert.equal(gl.since(m, "bufferSubData").length, 0);
});

// What each draw call after `from` draws: index count and byte offset, attribute base, texture and depth test; for sprite
// calls also the z of each quad as it sits in the buffer at that moment.
function drawn(gl, from) {
  const vbo = [], s = { base: 0, depth: true, tex: null }, out = [];
  for (const { fn, args } of gl.calls.slice(from)) {
    if (fn === "bufferSubData") args[2].forEach((v, i) => (vbo[args[1] / 4 + i] = v));
    if (fn === "vertexAttribPointer" && args[0] === 0) s.base = args[5];
    if (fn === "bindTexture") s.tex = args[1];
    if ((fn === "enable" || fn === "disable") && args[0] === gl.DEPTH_TEST) s.depth = fn === "enable";
    if (fn !== "drawElements") continue;
    const [, count, , offset] = args;
    const z = Array.from({ length: count / 6 }, (_, i) => vbo[s.base / 4 + (offset / 12 + i) * 24 + 2]);
    out.push({ count, offset, ...s, z });
  }
  return out.slice(centreChunks.length);
}
const mark = (td, z) => td.quad(1024, 1024, z, 8, 8, 0, 0, 1, 1);
const frame = (gl, td, queue) => { queue(); const m = gl.mark(); td.draw(); return { calls: drawn(gl, m), m }; };
const shape = (calls) => calls.map((c) => [c.count, c.offset, c.depth]);

test("ground marks: sprites queued before people draw under them, the rest on top, from one upload", () => {
  const { gl, td } = peopleSetup();
  const { calls, m } = frame(gl, td, () => {
    mark(td, 1.5); mark(td, 1.4); td.shadow(1024, 1024, 20, 10); td.person(1024, 1024, 2, 32, 0, 0);
    mark(td, 2); mark(td, 20); mark(td, 12);
  });
  assert.deepEqual(shape(calls), [[12, 0, true], [6, 0, true], [6, 0, true], [18, 24, true]]);
  const [early, shadowCall, folk, late] = calls;
  assert.equal(early.tex, late.tex);
  assert.notEqual(folk.tex, late.tex);
  assert.deepEqual([early.base, late.base], [0, 0]);
  assert.ok(shadowCall.base > 0 && folk.base > shadowCall.base);
  assert.deepEqual(early.z, [1.5, 1.4].map(Math.fround));
  assert.deepEqual(late.z, [2, 20, 12]);
  assert.equal(gl.since(m, "bufferSubData").filter((c) => c.args[1] === 0).length, 1);
  assert.equal(td.stats.drawCalls, centreChunks.length + 4);
  assert.equal(td.stats.tris, centreChunks.reduce((s, c) => s + c.tris, 0) + 14);
  assert.equal(passes(gl, m).state.depth, true);
});

// Cars, bars and heads go under a roof that leans over the street; Kino never does.
test("roofs hide every quad(), and nothing from the first sprite() on; the marker resets", () => {
  const { gl, td } = peopleSetup();
  const queue = () => { mark(td, 1.5); td.person(1024, 1024, 2, 32, 0, 0); mark(td, 2); td.sprite(1024, 1024, 12, 32, 32, 0, 0); };
  for (let i = 0; i < 2; i++) {
    const { calls, m } = frame(gl, td, queue);
    assert.deepEqual(shape(calls), [[6, 0, true], [6, 0, true], [6, 12, true], [6, 24, false]]);
    assert.ok(passes(gl, m).draws.slice(centreChunks.length).every((d) => !d.write), "nobody writes depth, so the queue order rules");
    assert.deepEqual([passes(gl, m).state.depth, passes(gl, m).state.write], [true, true]);
  }
  assert.deepEqual(shape(frame(gl, td, () => mark(td, 2)).calls), [[6, 0, true]]);
});

test("ground marks: only early or only late sprites make one sprite call", () => {
  const { gl, td } = peopleSetup();
  let { calls } = frame(gl, td, () => { mark(td, 1.5); td.person(1024, 1024, 2, 32, 0, 0); });
  assert.deepEqual(shape(calls), [[6, 0, true], [6, 0, true]]);
  assert.deepEqual(calls[0].z, [1.5]);
  ({ calls } = frame(gl, td, () => { td.shadow(1024, 1024, 20, 10); mark(td, 12); }));
  assert.deepEqual(shape(calls), [[6, 0, true], [6, 0, true]]);
  assert.deepEqual(calls[1].z, [12]);
  // Nothing queued before the people: chunks, shadows, people, sprites.
  ({ calls } = frame(gl, td, () => { td.person(1024, 1024, 2, 32, 0, 0); td.shadow(1024, 1024, 20, 10); mark(td, 12); }));
  assert.deepEqual(shape(calls), [[6, 0, true], [6, 0, true], [6, 0, true]]);
});

test("ground marks: the marker resets every frame, also through a lost context", () => {
  const { canvas, gl, td } = peopleSetup();
  const one = () => shape(frame(gl, td, () => { mark(td, 1.5); mark(td, 12); }).calls);
  frame(gl, td, () => { mark(td, 1.5); td.person(1024, 1024, 2, 32, 0, 0); });
  assert.deepEqual(one(), [[12, 0, true]]);
  canvas.fire("webglcontextlost");
  mark(td, 1.5); td.shadow(1024, 1024, 20, 10); td.draw();
  canvas.fire("webglcontextrestored");
  td.setCamera(...CENTRE, FOV);
  assert.deepEqual(one(), [[12, 0, true]]);
});

test("ground marks: without a people texture both sprite ranges still draw", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  const { calls } = frame(gl, td, () => { mark(td, 1.5); td.person(1024, 1024, 2, 32, 0, 0); mark(td, 12); });
  assert.deepEqual(shape(calls), [[6, 0, true], [6, 12, true]]);
  assert.deepEqual(calls.map((c) => c.z), [[1.5], [12]]);
});

// Every draw call after `from`: count, the framebuffer, blend and viewport it had, and which of the lights' or the heights'
// channel it was drawn into.
function passed(gl, from) {
  const s = { fb: null, prog: null, tex: null, blend: false, fn: null, eq: null, view: null, depth: true, cull: true, channel: null }, out = [];
  const flags = { [gl.BLEND]: "blend", [gl.DEPTH_TEST]: "depth", [gl.CULL_FACE]: "cull" };
  for (const { fn, args } of gl.calls.slice(from)) {
    if (fn === "bindFramebuffer") s.fb = args[1];
    if (fn === "useProgram") s.prog = args[0];
    if (fn === "bindTexture") s.tex = args[1];
    if (fn === "blendFunc") s.fn = args;
    if (fn === "blendEquation") s.eq = args[0];
    if (fn === "viewport") s.view = args;
    if (fn === "uniform4f" && args[0].name === "uChannel") s.channel = args.slice(1).join();
    if (fn === "enable" || fn === "disable") s[flags[args[0]]] = fn === "enable";
    if (fn === "drawElements") out.push({ count: args[1], ...s, fn: s.blend ? s.fn : null });
  }
  return { out, end: s };
}
const unit = (gl, from, n) => { // the texture left on unit n
  let active = gl.TEXTURE0, tex;
  for (const { fn, args } of gl.calls.slice(from)) {
    if (fn === "activeTexture") active = args[0];
    if (fn === "bindTexture" && active === gl.TEXTURE0 + n) tex = args[1];
  }
  return tex;
};
const lampAt = (td, x = 1024, y = 1024, ...more) => td.light(x, y, 0, 200, 200, 1, 0.8, 0.4, ...more);

test("lamps: none queued, nothing made and nothing drawn for them", () => {
  const { gl, td } = peopleSetup();
  td.draw(); // the first says what the device lacks
  const m = gl.mark();
  td.draw();
  assert.equal(gl.named("createFramebuffer").length, 0);
  assert.equal(gl.since(m, "bindFramebuffer").length, 0);
  assert.equal(td.stats.drawCalls, 4);
  assert.ok(unit(gl, m, 6), "a stand-in of zeros");
});

test("lamps: the lights in one added call into a third-size map, which the city then reads", () => {
  const { gl, td } = peopleSetup();
  lampAt(td); td.light(1100, 1024, 0, 60, 120, 1, 1, 1, 1, 1);
  td.shadow(1024, 1024, 20, 10); mark(td, 12);
  const m = gl.mark();
  td.draw();
  const { out, end } = passed(gl, m), first = out[0];
  assert.deepEqual([first.count, first.fn, first.view], [12, [gl.ONE, gl.ONE], [0, 0, 267, 134]]);
  assert.ok(first.fb && !first.depth);
  assert.ok(out.slice(1).every((c) => c.fb === null && c.prog !== first.prog && c.view[2] === 800));
  assert.equal(unit(gl, m, 6), gl.last("framebufferTexture2D").args[3]);
  assert.deepEqual([end.blend, end.depth, end.cull, end.fb], [false, true, true, null]);
  assert.equal(td.stats.drawCalls, 7);
  assert.equal(td.stats.tris, centreChunks.reduce((s, c) => s + c.tris, 0) + 4 + 2 + 2);
  assert.deepEqual(gl.errors, []);
  // The next frame with them makes nothing, and without them there is no pass.
  lampAt(td);
  const m2 = gl.mark();
  td.draw();
  for (const fn of ["createFramebuffer", "createProgram", "createBuffer", "createTexture", "createRenderbuffer", "texImage2D"]) assert.equal(gl.since(m2, fn).length, 0, fn);
  const m3 = gl.mark();
  td.draw();
  assert.equal(gl.since(m3, "bindFramebuffer").length, 0);
});

test("lamps: a cone and a roof's light tell the shader so", () => {
  const { gl, td } = peopleSetup();
  td.light(1024, 1024, 0, 50, 50, 1, 1, 1); td.light(1024, 1024, 0, 50, 50, 1, 1, 1, 0, 2); td.light(1024, 1024, 60, 50, 50, 1, 1, 1, 0, 0, 1);
  const m = gl.mark();
  td.draw();
  const d = gl.since(m, "bufferSubData")[0].args[2];
  assert.deepEqual([d[5], d[36 + 5], d[72 + 5]], [0, 2, 4]);
});

test("lamps: whoever is under a wide round one casts a shadow away from the strongest, fainter by its share of the light", () => {
  const { gl, td } = peopleSetup();
  lampAt(td, 964, 1000); // 60 to the left of who stands at (1024, 1000)
  td.light(1070, 1000, 0, 100, 100, 0.2, 0.2, 0.2); // too small to throw one, but it lights him too
  td.person(1024, 1000, 4, 32, 0, 0, false, 12);
  const m = gl.mark();
  td.draw();
  const cast = passed(gl, m).out.filter((d) => d.fb && d.fn?.[0] === gl.ZERO);
  assert.equal(cast.length, 1);
  assert.deepEqual([cast[0].fn, cast[0].depth], [[gl.ZERO, gl.ONE_MINUS_SRC_ALPHA], true]);
  const d = gl.since(m, "bufferSubData").map((c) => c.args[2]).find((q) => q.length === 24 && q[5] > 0);
  const top = [d[0], d[6]], foot = [d[12], d[18]];
  assert.ok((top[0] + top[1]) / 2 > (foot[0] + foot[1]) / 2 + 20, "away from the lamp: to the right");
  assert.ok([2, 8, 14, 20].every((o) => d[o] === 0), "on the ground");
  assert.ok(d[5] > 0.2 && d[5] < 0.65, `${d[5]}: less than 0.65 by the other light's share`);
  // A car casts too; nobody does under a cone, a roof's light or a small one, nor when what moves casts nothing.
  const casts = (queue) => { queue(); const k = gl.mark(); td.draw(); return passed(gl, k).out.filter((q) => q.fn?.[0] === gl.ZERO).length; };
  assert.equal(casts(() => { lampAt(td, 964, 1000); td.cast(1024, 1000, 24, 48, 0, 13); }), 1);
  assert.equal(casts(() => { lampAt(td, 964, 1000, 0, 1); lampAt(td, 964, 1000, 0, 0, 1); td.light(1000, 1000, 0, 100, 100, 1, 1, 1); td.person(1024, 1000, 4, 32, 0, 0, false, 12); }), 0);
  assert.equal(casts(() => { td.light(964, 1000, 0, 400, 400, 1, 1, 1, 0, 0, 0, 1); td.person(1024, 1000, 4, 32, 0, 0, false, 12); }), 0, "a junction's");
  td.sun(sunAt(21), true, false);
  assert.equal(casts(() => { lampAt(td, 964, 1000); td.person(1024, 1000, 4, 32, 0, 0, false, 12); }), 0);
});

test("lamps: the map follows the canvas size", () => {
  const { gl, td } = peopleSetup();
  for (let i = 0; i < 140; i++) td.light(1024, 1024, 0, 50, 50, 1, 1, 1);
  let m = gl.mark();
  td.draw();
  assert.equal(gl.since(m, "drawElements")[0].args[1], 128 * 6);
  td.resize(300, 602, 0.5);
  td.light(1024, 1024, 0, 50, 50, 1, 1, 1);
  m = gl.mark();
  td.draw();
  assert.deepEqual(gl.since(m, "texImage2D").map((c) => c.args.slice(3, 5)), [[50, 101]]);
  assert.deepEqual(gl.since(m, "renderbufferStorage").map((c) => c.args.slice(2)), [[50, 101]]);
  assert.deepEqual(gl.since(m, "viewport").map((c) => c.args), [[0, 0, 50, 101], [0, 0, 150, 301]]);
});

test("night with shadows: everything comes back after a lost context, and destroy frees it", () => {
  const { canvas, gl, td } = peopleSetup();
  gl.minmax = true;
  const frameAtNight = () => { lampAt(td, 964, 1000); td.person(1024, 1000, 4, 32, 0, 0, false, 12); td.draw(); return td.stats.drawCalls; };
  const before = frameAtNight();
  canvas.fire("webglcontextlost");
  frameAtNight();
  canvas.fire("webglcontextrestored");
  td.setCamera(...CENTRE, FOV);
  assert.equal(frameAtNight(), before);
  assert.deepEqual(gl.errors, []);
  const m = gl.mark();
  td.destroy();
  assert.equal(gl.since(m, "deleteFramebuffer").length, 3);
  assert.equal(gl.since(m, "deleteRenderbuffer").length, 1);
  assert.equal(gl.since(m, "deleteProgram").length, 6);
});

test("a device without the MAX blend or without framebuffers draws the city, lit, says so once and does not try again (Review Focus 1)", () => {
  for (const [lack, said, shadowless] of [[(gl) => { gl.minmax = false; }, /blend_minmax/, true], [(gl) => { gl.minmax = true; gl.checkFramebufferStatus = () => 0; }, /framebuffer/, false]]) {
    const canvas = fakeCanvas(), gl = canvas.gl, said_ = [];
    const td = createTopdown(canvas, { kino: { log: (t) => said_.push(t) } });
    lack(gl);
    td.setAtlas(atlas); td.upload(chunks); td.resize(800, 400, 1); td.setCamera(...CENTRE, FOV); td.sun(sunAt(15));
    for (let i = 0; i < 3; i++) {
      lampAt(td);
      const m = gl.mark();
      td.draw();
      const out = passed(gl, m).out;
      assert.equal(out.filter((d) => d.fb === null).length, 4, "the whole city");
      assert.equal(gl.since(m, "uniform1f").find((c) => c.args[0].name === "uCast").args[1], 0, "and no shade read from a map that is not there");
    }
    assert.equal(td.available, true);
    assert.equal(said_.filter((t) => said.test(t)).length, shadowless ? 1 : 2, "once each: the shadows' and the lamps'");
    assert.equal(gl.named("createFramebuffer").length, shadowless ? 1 : 2, "tried once");
    assert.equal(gl.bound[gl.FRAMEBUFFER], null);
    assert.deepEqual(gl.errors, []);
  }
});

test("frames with shadows and lamps create no typed arrays", () => {
  const { gl, td } = peopleSetup();
  gl.minmax = true;
  td.upload(chunks, STILL);
  td.setHero(sheet, 16, 8);
  const s = sunAt(18);
  const frame = (i) => {
    td.sun(s); lampAt(td, 960 + i, 1000); td.person(1024, 1000, 4, 32, 0, 0, false, 12); td.cast(1060 + i, 1000, 24, 48, i, 13);
    td.hero(1024, 1024, 12, 32, 32, 2, 3); td.draw();
  };
  frame(0);
  const Real = globalThis.Float32Array, sub = Real.prototype.subarray;
  let made = 0;
  globalThis.Float32Array = new Proxy(Real, { construct(t, a, nt) { made++; return Reflect.construct(t, a, nt); } });
  Real.prototype.subarray = function (...a) { made++; return sub.apply(this, a); };
  try { for (let i = 0; i < 100; i++) frame(i); } finally { globalThis.Float32Array = Real; Real.prototype.subarray = sub; }
  assert.equal(made, 0);
});

// The corner and the size of the shadows' map, as the city's program is told them.
const mapOf = (gl, td) => { const m = gl.mark(); td.draw(); const [, x, y, w, h] = gl.since(m, "uniform4f").findLast((c) => c.args[0].name === "uMap").args; return { x, y, w: 1 / w, h: 1 / h }; };

test("the shadows' map covers the view and what shades it, and outside it everything is lit (Review Focus 2)", () => {
  const { gl, td } = peopleSetup();
  for (const hour of [7, 12, 17.75]) {
    const s = sunAt(hour);
    td.sun(s);
    for (const [x, y] of [[0, 0], [1024, 1024], [2048, 2048]]) { // the map's edges too
      td.setCamera(x, y, 333, FOV);
      const map = mapOf(gl, td), h = 2 * 333 * Math.tan(FOV / 2), view = { x0: x - h, x1: x + h, y0: y - h / 2, y1: y + h / 2 };
      for (const z of [0, 160]) {
        assert.ok(map.x <= view.x0 + z * s.dx && map.x + map.w >= view.x1 + z * s.dx, `x at ${hour}`);
        assert.ok(map.y <= view.y0 + z * s.dy && map.y + map.h >= view.y1 + z * s.dy, `y at ${hour}`);
      }
    }
  }
  for (const [, src] of gl.named("shaderSource").map((c) => c.args).filter(([, src]) => src.includes("softAt("))) assert.match(src, /step\(vec2\(0\.0\), at\) \* step\(at, vec2\(1\.0\)\)/);
});

test("the shadows' map moves only in whole texels and keeps its size while the camera moves: no shadow swims (Review Focus 5)", () => {
  const { gl, td } = peopleSetup();
  gl.minmax = true;
  td.sun(sunAt(9));
  const sizes = new Set();
  for (let i = 0; i < 60; i++) {
    td.setCamera(1024 + i * 0.37, 1024 + i * 0.21, 333, FOV);
    const map = mapOf(gl, td);
    sizes.add(`${map.w}x${map.h}`);
    for (const [at, size] of [[map.x, map.w], [map.y, map.h]]) for (const texels of [1024, 768]) assert.ok(Math.abs((at / (size / texels)) % 1) < 1e-6 || Math.abs((at / (size / texels)) % 1) > 1 - 1e-6, `${at} of ${size}`);
  }
  assert.equal(sizes.size, 1);
});

test("the eye further up than the picture's middle: the ground stays where it is, and nothing leans over who stands under the eye", () => {
  const { td, gl } = setup();
  const seen = (off, x, y, z) => {
    td.setCamera(...CENTRE, FOV, off); td.draw();
    const m = Float32Array.from(gl.last("uniformMatrix4fv").args[2]), p = [x, y, z, 1], at = (r) => p.reduce((sum, v, c) => sum + m[c * 4 + r] * v, 0);
    return [at(0) / at(3), at(1) / at(3)];
  };
  const [cx, cy] = CENTRE, near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-5, `${a} ${b}`));
  for (const [x, y] of [[cx, cy], [cx - 200, cy - 90], [cx + 150, cy + 120]]) near(seen(80, x, y, 0), seen(0, x, y, 0));
  near(seen(80, cx, cy - 80, 100), seen(80, cx, cy - 80, 0));
  assert.ok(seen(0, cx, cy - 80, 100)[1] > seen(0, cx, cy - 80, 0)[1] + 0.02, "from the middle it leans");
});

test("the hero: one quad of his own texture, drawn after everything, blended and over whatever is there, and only that frame", () => {
  const { gl, td } = peopleSetup();
  td.setHero({ width: 2048, height: 1024 }, 16, 8);
  td.person(1024, 1024, 2, 32, 0, 0);
  td.hero(1024, 1024, 12, 32, 32, 9, 3);
  let m = gl.mark();
  td.draw();
  const { draws, state } = passes(gl, m), last = draws.at(-1);
  assert.deepEqual([last.count, last.depth, last.blend, last.write], [6, false, true, false]);
  assert.ok(!draws.slice(0, -1).some((d) => d.tex === last.tex), "a texture of his own");
  assert.deepEqual(gl.since(m, "blendFunc").at(-1).args, [gl.ONE, gl.ONE_MINUS_SRC_ALPHA]);
  assert.deepEqual([state.depth, state.write, state.blend], [true, true, false]);
  const quad = gl.since(m, "bufferSubData").at(-1).args[2];
  assert.deepEqual([quad[3], quad[4], quad[5]], [9 / 16, 3 / 8, -3], "cell (9, 3), and shade 1 as the shader reads it");
  m = gl.mark();
  td.draw();
  assert.ok(!passes(gl, m).draws.some((d) => d.tex === last.tex), "drawn again without being asked");
});

test("a puff of dust: among the shadows, blended, and its shade says how thick it is", () => {
  const { gl, td } = peopleSetup();
  td.puff(1024, 1024, 30, 26, 0.5);
  const m = gl.mark();
  td.draw();
  const quad = gl.since(m, "bufferSubData").map((c) => c.args[2]).find((q) => q.length === 24);
  assert.deepEqual([quad[0], quad[1], quad[5]], [1009, 1011, -12.5]);
});

test("a mark on the ground: among the shadows, turned as a quad, the sheet's even with no sprite in the frame, and see-through", () => {
  const { gl, td } = peopleSetup();
  td.setSprites(sheet, 5, 8);
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  let m = gl.mark();
  td.draw();
  const ofSheet = passes(gl, m).draws.at(-1).tex;
  td.quad(1024, 1024, 1.25, 20, 20, 0, 0, 0.5, 0.5, Math.PI / 2);
  m = gl.mark();
  td.draw();
  const quad = gl.since(m, "bufferSubData")[0].args[2];
  td.person(1024, 1024, 2, 32, 0, 0); // leaves another texture bound
  td.draw();
  td.mark(1024, 1024, 20, 20, 0, 0, 0.5, 0.5, Math.PI / 2, 0.55);
  m = gl.mark();
  td.draw();
  const { draws, state } = passes(gl, m), marked = draws.at(-1), sent = gl.since(m, "bufferSubData")[0].args[2];
  assert.deepEqual([marked.count, marked.depth, marked.write, marked.blend], [6, true, false, true]);
  assert.equal(marked.tex, ofSheet);
  assert.equal(sent.length, 24);
  sent.forEach((v, i) => (i % 6 === 5 ? assert.ok(Math.abs(v + 14.55) < 1e-5, `shade ${v}`) : assert.equal(v, quad[i], `float ${i}`)));
  assert.deepEqual([state.depth, state.write, state.blend], [true, true, false]);
});

test("marks leave the ground marks as they were, and take no shadow's place", () => {
  const { gl, td } = peopleSetup();
  const flat = () => td.quad(1024, 1024, 1.25, 8, 8, 0, 0, 1, 1), arrow = () => td.mark(1024, 1024, 8, 8, 0, 0, 1, 1, 0, 0.5);
  flat(); arrow(); flat(); td.shadow(1024, 1034, 20, 10);
  let m = gl.mark();
  td.draw();
  const [marks, shade] = passes(gl, m).draws.slice(4);
  assert.deepEqual([marks.count, marks.blend, shade.count, shade.blend], [12, false, 12, true], "both ground marks under the arrow and the shadow");
  for (let i = 0; i < 14; i++) arrow();
  for (let i = 0; i < 96; i++) td.shadow(1024, 1024, 20, 10);
  m = gl.mark();
  td.draw();
  assert.equal(passes(gl, m).draws.at(-1).count, 6 * 110);
});

test("the hero at rest: his head aside, his feet where they were, cut by a line or not", () => {
  const { gl, td } = peopleSetup();
  td.setHero({ width: 2048, height: 1024 }, 16, 8);
  const quads = (...more) => { td.hero(1024, 1024, 12, 32, 32, 0, 0, 1, ...more); const m = gl.mark(); td.draw(); return gl.since(m, "bufferSubData").at(-1).args[2].slice(); };
  const [a, b] = [quads(), quads(Infinity, false, 0.02)];
  assert.ok(Math.abs(b[0] - a[0] - 0.02 * (32 - 32 / 12)) < 1e-3 && b[1] === a[1], "the top");
  assert.ok(Math.abs(b[12] - a[12]) < 0.06 && b[13] === a[13], "the feet");
  const cut = quads(1030, false, 0.02);
  assert.ok(Math.abs(cut[12] - cut[18 + 6 + 6]) < 1e-4 || Math.abs(cut[12] - cut[24 + 6]) < 1e-4, "the two parts meet");
});

test("the hero mirrored: every quad of him, in the open or cut by a line, and his shadow", () => {
  const { gl, td } = sunny();
  const sent = (cut, mirror) => { td.hero(1024, 1024, 12, 32, 32, 2, 3, 1, cut, false, 0.01, mirror); const m = gl.mark(); td.draw(); return gl.since(m, "bufferSubData").map((c) => c.args[2].slice()); };
  for (const cut of [Infinity, 1028, 1008]) {
    const plain = sent(cut, false), back = sent(cut, true);
    assert.equal(back.length, plain.length);
    let hero = 0;
    plain.forEach((data, k) => {
      for (let o = 0; o < data.length; o += 6) {
        const u = data[o + 3], mine = Math.abs(u - 2 / 16) < 1e-6 ? 3 / 16 : Math.abs(u - 3 / 16) < 1e-6 ? 2 / 16 : null;
        if (mine === null) continue;
        hero++;
        assert.ok(Math.abs(back[k][o + 3] - mine) < 1e-6 && back[k][o] === data[o] && back[k][o + 4] === data[o + 4], `cut ${cut}, vertex ${o / 6}`);
      }
    });
    assert.ok(hero >= 8, "his quads and his shadow");
  }
});

test("the hero's texture comes back after a context loss", () => {
  const { canvas, gl, td } = setup();
  const img = { width: 2048, height: 1024 };
  td.setHero(img, 16, 8);
  canvas.fire("webglcontextlost");
  const m = gl.mark();
  canvas.fire("webglcontextrestored");
  assert.ok(gl.since(m, "texImage2D").some((c) => c.args.at(-1) === img));
  td.setCamera(...CENTRE, FOV);
  td.hero(1024, 1024, 12, 32, 32, 0, 0);
  const n = gl.mark();
  td.draw();
  assert.equal(gl.since(n, "drawElements").at(-1).args[1], 6);
  assert.deepEqual(gl.errors, []);
});

test("phase: of the chunks of a moving picture only the current one is drawn, the others always", () => {
  const { gl, td } = setup(), at = { x0: 1000, y0: 1000, x1: 1040, y1: 1040, z: 16, uv: UV };
  td.upload(apart(buildChunks({ cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 16, groundAt: () => UV, buildingAt: () => null, decals: [0, 1, 2].map((phase) => ({ ...at, phase })) })));
  td.setCamera(...CENTRE, FOV);
  for (const n of [0, 2, 1]) {
    td.phase(n);
    td.draw();
    assert.equal(td.stats.drawCalls, 5, `phase ${n}`);
  }
  assert.deepEqual(gl.errors, []);
});

test("ghosts: one more draw call after the hero, the atlas blended and depth tested, only in the frame they are queued, also after a context loss", () => {
  const { canvas, gl, td } = setup();
  td.setHero(sheet, 16, 8);
  td.setPeople(sheet, dye, COLOURS, 4, 2);
  td.setCamera(...CENTRE, FOV);
  const queue = () => {
    td.person(1024, 1024, 4, 32, 0, 0, false, 12);
    td.hero(1024, 1024, 12, 32, 32, 0, 0);
    td.ghost(1000, 1000, 1040, 1060, 30, 2, 0, 0, 0.1, 0.1, 0.6);
    td.ghost(1001, 1000, 1041, 1060, 30, 2, 0, 0, 0.1, 0.1, 1);
  };
  for (const restored of [false, true]) {
    if (restored) { canvas.fire("webglcontextlost"); canvas.fire("webglcontextrestored"); }
    queue();
    const m = gl.mark();
    td.draw();
    assert.equal(td.stats.drawCalls, centreChunks.length + 3);
    const calls = gl.calls.slice(m), draws = calls.flatMap((c, i) => (c.fn === "drawElements" ? [i] : [])), last = draws.at(-1), people = draws.at(-3);
    const state = (at, fn) => calls.slice(0, at).findLast((c) => c.fn === fn)?.args;
    assert.equal(calls[last].args[1], 12);
    assert.deepEqual(state(last, "blendFunc"), [gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA]);
    assert.equal(calls.slice(0, last).findLast((c) => (c.fn === "enable" || c.fn === "disable") && c.args[0] === gl.DEPTH_TEST).fn, "enable");
    assert.deepEqual([state(people, "depthMask"), state(last, "depthMask")], [[true], [false]], "people write depth, for the ghosts to stay behind them");
    const data = state(last, "bufferSubData")[2];
    assert.deepEqual([data.length, data[2], data[14]], [48, 30, 2]);
    assert.ok(Math.abs(data[5] + 10.6) < 1e-5 && Math.abs(data[29] + 11) < 1e-5, "how see-through, in the shade");
    assert.deepEqual(gl.errors, []);
  }
  td.person(1024, 1024, 4, 32, 0, 0, false, 12);
  const m = gl.mark();
  td.draw();
  assert.equal(td.stats.drawCalls, centreChunks.length + 1);
  assert.deepEqual(gl.since(m, "depthMask").map((c) => c.args[0]), [false, true], "no ghost, no depth from the people");
});

test("pages: by the city's program, its shade as what stands, the upright row on its foot and as much see-through as asked", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  const rows = Array.from({ length: 7 }, (_, i) => ({ y: 1060 - 5 * i, z: 1.5 + 2.5 * i, x0: 1000, x1: 1040, v: 0.1 - 0.01 * i }));
  const m = gl.mark();
  td.page(rows, 0, 0.1, 1, 0.5);
  td.draw();
  assert.equal(td.stats.drawCalls, centreChunks.length + 1);
  assert.deepEqual(gl.since(m, "blendColor").map((c) => c.args), [[0, 0, 0, 0.5]]);
  const data = gl.since(m, "bufferSubData").at(-1).args[2];
  assert.equal(data.length, 6 * 4 * 6);
  const up = (o) => Math.floor(data[o + 5] / UP) / 4;
  assert.deepEqual([up(12), up(0)], [0, 5]);
  assert.deepEqual(gl.errors, []);
});

test("the hero behind a building has his legs hidden by it; all of him under a roof, he shows faintly through it", () => {
  const { gl, td } = setup();
  td.setHero(sheet, 16, 8);
  td.setCamera(...CENTRE, FOV);
  const frame = (...more) => {
    td.hero(1024, 1024, 12, 32, 32, 0, 0, 1, ...more);
    const m = gl.mark();
    td.draw();
    const calls = gl.calls.slice(m), depth = (at) => calls.slice(0, at).findLast((c) => (c.fn === "enable" || c.fn === "disable") && c.args[0] === gl.DEPTH_TEST).fn;
    const draws = calls.flatMap((c, i) => (c.fn === "drawElements" && i > calls.findLastIndex((q) => q.fn === "bufferSubData") ? [[c.args[1], c.args[3], depth(i)]] : []));
    return { draws, data: gl.since(m, "bufferSubData").at(-1).args[2] };
  };
  assert.deepEqual(frame().draws, [[6, 0, "disable"]]); // in the open: one call, as it was
  const cut = frame(1028); // his box's south edge: 20 of his 32 above it
  assert.deepEqual(cut.draws, [[6, 0, "disable"], [6, 12, "enable"]]); // above the line over everything, below it only where nothing is in front
  const corner = (q, i) => [cut.data[q * 24 + i * 6 + 1], cut.data[q * 24 + i * 6 + 2], cut.data[q * 24 + i * 6 + 5]];
  assert.equal(cut.data.length, 2 * 24, "no faint copy of his legs");
  assert.deepEqual([corner(0, 0), corner(0, 2)], [[1008, 8.5, -3], [1028, 8.5, -3]]);
  assert.deepEqual([corner(1, 0), corner(1, 2)], [[1028, 8.5, -3], [1040, 4, -3]]);
  const whole = frame(1008); // under a station's roof: all of him, as people stand
  assert.deepEqual(whole.draws, [[6, 0, "disable"], [6, 12, "enable"]]);
  assert.deepEqual([whole.data[2], whole.data[5], whole.data[26], whole.data[38], whole.data[29]], [16, -7, 16, 4, -3]);
  assert.deepEqual(gl.errors, []);
});

// The day: what the static city and those who move cast on the ground, in one pass.
const STILL = apart(buildShadows({ cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 16, buildingAt: (c, r) => ((c + r) % 3 === 0 ? { floors: 2 } : null) }));
function sunny(hour = 15) {
  const s = peopleSetup();
  s.td.setHero(sheet, 16, 8);
  s.gl.minmax = true;
  s.td.upload(chunks, STILL);
  s.sun = sunAt(hour);
  s.td.sun(s.sun);
  s.td.draw(); // the view is known from here on
  s.folk = () => { s.td.shadow(1024, 1034, 20, 10, 0.4); s.td.person(1000, 1000, 4, 32, 1, 1, false, 12); s.td.hero(1024, 1024, 12, 32, 32, 2, 3); s.td.cast(1060, 1000, 24, 48, 0, 13); };
  return s;
}
// What the soft map's quad is made of is not of the frame's.
const sends = (gl, m) => gl.since(m, "bufferSubData").map((c) => c.args[2]).filter((d) => !(d.length === 24 && d[0] === -1 && d[1] === -1));
// The quads of who moves that went into the heights' map: a count per draw.
const moved = (gl, m) => passed(gl, m).out.filter((d) => d.fb && d.channel === "0,1,0,0" && d.view[2] === 1024 && d.eq !== gl.FUNC_ADD).map((d) => d.count);

test("shadows: heights by MAX into their map, that blurred into another, then the picture, and the state put back", () => {
  const { gl, td, folk } = sunny();
  folk();
  const m = gl.mark();
  td.draw();
  const { out, end } = passed(gl, m), high = out.filter((d) => d.view[2] === 1024), soft = out.filter((d) => d.view[2] === 768), seen = out.filter((d) => d.fb === null);
  assert.deepEqual(out, [...high, ...soft, ...seen]);
  assert.ok(high.every((d) => d.fb === high[0].fb && d.blend && d.eq === 32776 && !d.depth && !d.cull));
  assert.deepEqual(high.slice(-2).map((d) => d.count), [18, 6], "the car's two sides and the person, then the hero from his own texture");
  assert.notEqual(high.at(-1).tex, high.at(-2).tex);
  assert.ok(high.length > 2 && high.slice(0, -2).every((d) => d.channel === "1,0,0,0"));
  assert.equal(soft.length, 1);
  assert.ok(!soft[0].blend && soft[0].fb !== high[0].fb);
  assert.equal(seen.length, 4 + 3, "the city, the ellipse, the people and the hero: no shadow is painted on the picture");
  assert.deepEqual([end.eq, end.blend, end.cull, end.depth, end.fb], [gl.FUNC_ADD, false, true, true, null]);
  assert.equal(gl.since(m, "uniform1f").find((c) => c.args[0].name === "uCast").args[1], 1);
  assert.deepEqual(gl.errors, []);
});
test("shadows: he and the people are laid down from their feet, out along the sun and as wide as they are across it", () => {
  const { gl, td, folk, sun } = sunny();
  folk();
  const m = gl.mark();
  td.draw();
  const sent = sends(gl, m).find((d) => d.length === 4 * 24), shift = gl.since(m, "uniform4f").find((c) => c.args[0].name === "uShift").args.slice(1);
  const quad = (i) => [0, 1, 2, 3].map((k) => sent.slice(i * 24 + k * 6, i * 24 + k * 6 + 6));
  for (const [i, x, foot] of [[2, 1000, 1000 + 16], [3, 1024, 1024 + 16]]) {
    const [tl, tr, br, bl] = quad(i);
    for (const v of [tl, tr, br, bl]) { assert.equal(v[0], x); assert.ok(v[1] < foot && v[1] > foot - 4, "at the feet"); }
    assert.deepEqual([br[2], bl[2], tl[5], tr[5]], [0, 0, -16, 16]);
    assert.ok(tl[2] > 28 && tl[2] === tr[2] && tl[3] < tr[3] && tl[4] < bl[4]);
  }
  assert.deepEqual(shift.slice(0, 2), [sun.dx, sun.dy]);
  assert.ok(Math.abs(shift[0] * shift[2] + shift[1] * shift[3]) < 1e-9 && Math.abs(Math.hypot(shift[2], shift[3]) - 1) < 1e-9);
  // The car: from its outline, out to its height; only the sides that look away from the sun. Its foot is as high as the map
  // needs to read a shadow (SOLE), and lands on the outline: no strip of sun between the two.
  const lands = (v) => (v[2] === 3 ? [v[0] + 3 * sun.dx, v[1] + 3 * sun.dy] : [v[0], v[1]]);
  for (const v of [...quad(0), ...quad(1)]) { const [x, y] = lands(v); assert.ok(Math.abs(Math.abs(x - 1060) - 12) < 1e-3 && Math.abs(Math.abs(y - 1000) - 24) < 1e-3 && [3, 13].includes(v[2]) && v[3] < 0); }
  assert.ok(quad(0).every((v) => Math.abs(lands(v)[0] - 1072) < 1e-3) && quad(1).every((v) => Math.abs(lands(v)[1] - 1024) < 1e-3), "to the right and down in the afternoon");
});
test("a car has its soft dark under it, all round it and turned with it, whatever the light; none far from the view", () => {
  const { gl, td } = peopleSetup();
  td.draw(); // from here on it knows what is in view
  const under = (...a) => queuedData(gl, td, () => td.cast(...a));
  const d = under(1024, 1024, 20, 40, 0, 13);
  assert.deepEqual([column(d, 0).map(Math.round), column(d, 1).map(Math.round)], [[1008, 1040, 1040, 1008], [998, 998, 1050, 1050]]);
  assert.deepEqual([column(d, 3), column(d, 4)], [[-1, -2, -2, -1], [0, 0, 1, 1]]);
  assert.ok(column(d, 5).every((k) => k < 0 && k > -1), "read as a shadow");
  const turned = under(1024, 1024, 20, 40, Math.PI / 2, 13);
  assert.deepEqual(column(turned, 0).map(Math.round), [1050, 1050, 998, 998]);
  const m = gl.mark(); td.cast(9000, 9000, 20, 40, 0, 13); td.draw();
  assert.equal(gl.since(m, "drawElements").filter((c) => c.args[1] === 6).length, 0);
});
test("shadows: who sways casts it with the head aside and the feet where they were", () => {
  const { gl, td } = sunny(), cast = (...more) => { td.person(1000, 1000, 4, 32, 1, 1, false, 12, 0, ...more); const m = gl.mark(); td.draw(); return [...gl.since(m, "bufferSubData").map((c) => c.args[2]).find((d) => d.length === 24)]; };
  const still = cast(), moved = cast(0.5);
  assert.deepEqual(cast(0), still);
  assert.deepEqual(column(moved, 5), [-15.5, 16.5, 16, -16]);
  assert.deepEqual(moved.filter((_, i) => i % 6 !== 5), still.filter((_, i) => i % 6 !== 5));
});
test("shadows: with his legs behind something he still casts all of himself", () => {
  const { gl, td } = sunny(), cast = (cut) => { td.hero(1024, 1024, 12, 32, 32, 2, 3, 1, cut); const m = gl.mark(); td.draw(); return gl.since(m, "bufferSubData").map((c) => c.args[2]).find((d) => d.length === 24); };
  const whole = cast(Infinity);
  for (const cut of [1028, 1008]) assert.deepEqual(cast(cut), whole);
});
test("shadows: none without sun, of those who lie or swim, or of what is told not to; the contact strips stay", () => {
  const { gl, td, folk, sun } = sunny(), pass = () => { const m = gl.mark(); td.draw(); return moved(gl, m); };
  const city = () => { const m = gl.mark(); td.draw(); return passed(gl, m).out.filter((d) => d.view[2] === 1024 && d.channel === "1,0,0,0").reduce((n, d) => n + d.count, 0); };
  const whole = city();
  td.sun(sun, false, true);
  folk();
  assert.deepEqual(pass(), [18, 6]);
  const strips = city();
  assert.ok(strips > 0 && strips < whole, `${strips} of ${whole}`);
  td.sun(sun, false, true);
  td.person(1000, 1000, 4, 32, 1, 1, false, 0); td.hero(1024, 1024, 12, 32, 32, 2, 3, 1, Infinity, true);
  assert.deepEqual(pass(), []);
  td.sun(sun, true, false);
  folk();
  assert.deepEqual(pass(), []);
  assert.equal(city(), whole);
  td.sun(sunAt(21));
  folk();
  const dusk = city(); // a wider map at night: more chunks
  assert.ok(dusk > 0 && dusk < whole, "at night, only contact");
  folk();
  assert.deepEqual(pass(), []);
  td.sun(sun, false, true);
  td.cast(9000, 1000, 24, 48, 0, 13); // off the screen
  assert.deepEqual(pass(), []);
});
test("with castFolk off no person throws a shadow of their shape; the cars still do", () => {
  const { gl, td, folk } = sunny(), pass = () => { folk(); const m = gl.mark(); td.draw(); return moved(gl, m); };
  td.castFolk(false);
  assert.deepEqual(pass(), [12], "the car's two sides, without the person nor the hero");
  td.castFolk(true);
  assert.deepEqual(pass(), [18, 6]);
});
test("the sun and the sky of the hour reach both programs, also after a context loss; what sun() is not told is a plain day", () => {
  const { canvas, gl, td, folk, sun } = sunny();
  const told = () => { folk(); const m = gl.mark(); td.draw(); return ["uTo", "uSun", "uSky"].map((n) => gl.since(m, "uniform3fv").filter((c) => c.args[0].name === n).map((c) => c.args[1])); };
  const close = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));
  const given = { dx: 0.3, dy: 0.5, strength: 0.8, to: [0.1, -0.2, 0.97], sun: [0.1, 0.2, 0.3], sky: [0.4, 0.5, 0.6], zenith: [1, 0, 0], horizon: [0, 1, 0] };
  td.sun(given);
  for (const [n, of] of [[0, given.to], [1, given.sun], [2, given.sky]]) { const got = told()[n]; assert.equal(got.length, 2); got.forEach((v) => close(v, of)); }
  td.sun({ dx: 0.3, dy: 0.5, strength: 1 });
  const [to, sunlight, sky] = told();
  assert.ok(to[0][0] < 0 && to[0][1] < 0 && to[0][2] > 0.8 && Math.abs(Math.hypot(...to[0]) - 1) < 1e-6);
  close(sunlight[0], [0.66, 0.62, 0.54]); close(sky[0], [0.4, 0.45, 0.54]);
  td.sun(sun);
  const before = told();
  canvas.fire("webglcontextlost");
  folk(); td.draw();
  canvas.fire("webglcontextrestored");
  assert.deepEqual(told(), before);
  assert.deepEqual(gl.errors, []);
  const m = gl.mark();
  td.destroy();
  assert.equal(gl.since(m, "deleteBuffer").length, 2 * packs(chunks) + 2 * packs(STILL) + 2);
  assert.equal(gl.since(m, "deleteProgram").length, 4);
});
test("a device that cannot make the shadows' programs goes on without them", () => {
  const { gl, td } = peopleSetup();
  gl.minmax = true;
  td.upload(chunks, STILL); td.sun(sunAt(15));
  gl.getProgramParameter = () => false;
  for (let i = 0; i < 2; i++) { td.draw(); assert.equal(td.stats.drawCalls, 4); }
  assert.equal(gl.named("createProgram").length, 3, "tried once");
  assert.equal(td.available, true);
  assert.equal(gl.bound[gl.FRAMEBUFFER], null);
});
test("the normals: as they are, on the city's units 1 and 2, and flat without them; they come back after a loss", () => {
  const { canvas, gl, td } = setup(), ground = { width: 2048, height: 1024 }, roofs = { width: 2048, height: 2048 };
  td.setCamera(...CENTRE, FOV);
  let m = gl.mark();
  td.draw();
  const flat = [unit(gl, m, 1), unit(gl, m, 2)];
  assert.ok(flat[0] && flat[0] === flat[1], "one stand-in for both");
  assert.deepEqual([...gl.named("texImage2D").find((c) => c.args.length === 9 && c.args[3] === 1).args[8]], [128, 128, 0, 255]);
  m = gl.mark();
  td.setNormals({ ground });
  td.setAtlas(atlas, roofs);
  for (let i = 0; i < 4; i++) td.draw(); // a step a frame: each uploaded, then its mipmaps
  assert.ok(gl.since(m, "pixelStorei").some((c) => c.args[0] === gl.UNPACK_COLORSPACE_CONVERSION_WEBGL && c.args[1] === gl.NONE));
  m = gl.mark();
  td.draw();
  assert.ok(unit(gl, m, 1) !== flat[0] && unit(gl, m, 2) !== flat[0] && unit(gl, m, 1) !== unit(gl, m, 2));
  canvas.fire("webglcontextlost");
  m = gl.mark();
  canvas.fire("webglcontextrestored");
  for (let i = 0; i < 4; i++) td.draw();
  const images = gl.since(m, "texImage2D").map((c) => c.args.at(-1));
  assert.ok(images.includes(ground) && images.includes(roofs));
  assert.deepEqual(gl.errors, []);
});
test("the normals: a canvas goes up in bands, a step a frame, and is swapped in only when whole; a loss half way starts it again", () => {
  const { canvas, gl, td } = setup();
  const roofs = { width: 2048, height: 2048, getContext: () => ({ getImageData: (x, y, w, h) => ({ y, h }) }) };
  td.setCamera(...CENTRE, FOV);
  const frame = () => { const m = gl.mark(); td.draw(); return m; };
  const flat = unit(gl, frame(), 1);
  td.setNormals({ atlas: roofs });
  frame(); frame(); // allocated, and a first band
  canvas.fire("webglcontextlost");
  td.draw();
  canvas.fire("webglcontextrestored");
  const from = gl.mark();
  for (let i = 0; i < 9; i++) {
    const m = frame();
    assert.ok(gl.since(m, "texSubImage2D").length <= 1);
    assert.equal(gl.since(m, "generateMipmap").length, 0);
  }
  assert.deepEqual(gl.since(from, "texSubImage2D").map((c) => [c.args[3], c.args[6].h]), [0, 256, 512, 768, 1024, 1280, 1536, 1792].map((y) => [y, 256]));
  let m = frame(); // the mipmaps, and only now it is used
  assert.equal(gl.since(m, "generateMipmap").length, 1);
  assert.notEqual(unit(gl, m, 1), flat);
  assert.deepEqual(gl.errors, []);
});
test("night: the shadows' map is kept while its rect, the city and the sun stand; by day it is made each frame", () => {
  const { canvas, gl, td, sun } = sunny();
  const night = sunAt(21);
  let x = CENTRE[0];
  const made = (move = 0) => {
    td.setCamera((x += move), CENTRE[1], CENTRE[2], FOV);
    const m = gl.mark();
    td.draw();
    const out = passed(gl, m).out.filter((d) => d.fb);
    return [out.filter((d) => d.view[2] === 1024).length > 0, out.filter((d) => d.view[2] === 768).length];
  };
  td.sun(night);
  assert.deepEqual(made(), [true, 1], "dusk");
  for (let i = 0; i < 4; i++) assert.deepEqual(made(i % 2 ? -5 : 5), [false, 0]);
  assert.deepEqual(made(100), [true, 1]);
  td.upload(chunks, STILL);
  assert.deepEqual(made(), [true, 1]);
  td.sun(night, false);
  assert.deepEqual(made(), [true, 1]);
  td.resize(800, 400, 1);
  assert.deepEqual(made(), [true, 1]);
  canvas.fire("webglcontextlost");
  canvas.fire("webglcontextrestored");
  assert.deepEqual(made(), [true, 1]);
  td.sun(sun);
  assert.deepEqual([made(), made()], [[true, 1], [true, 1]], "by day");
  td.sun(night);
  assert.deepEqual([made(), made()], [[true, 1], [false, 0]]);
  assert.deepEqual(gl.errors, []);
});
test("lamps: a car throws one soft box, at most 0.45 dark, that covers where it stands", () => {
  const { gl, td } = peopleSetup();
  td.draw(); // the view is known from here on
  lampAt(td, 964, 1000);
  td.cast(1024, 1000, 24, 48, 0, 13);
  const m = gl.mark();
  td.draw();
  const d = gl.since(m, "bufferSubData").map((c) => c.args[2]).find((q) => q.length === 24 && q[3] === -1);
  assert.deepEqual([0, 6, 12, 18].map((o) => [d[o + 3], d[o + 4]]), [[-1, 0], [-2, 0], [-2, 1], [-1, 1]]);
  assert.ok(Math.abs(d[0] - 1012) < 0.01 && d[6] > 1036, "from its far side to past its near one");
  assert.ok(d[5] > 0 && d[5] <= 0.4500001, `${d[5]}`);
});
test("lamps: the beacon on a car's own roof does not take the shadow a street lamp throws from it", () => {
  const { gl, td } = peopleSetup();
  td.draw(); // the view is known from here on
  lampAt(td, 964, 1000);
  td.light(1024, 1000, 0, 170, 170, 0, 0.3, 1.5); // brighter there than the lamp
  td.cast(1024, 1000, 24, 48, 0, 13);
  const m = gl.mark();
  td.draw();
  const d = gl.since(m, "bufferSubData").map((c) => c.args[2]).find((q) => q.length === 24 && q[3] === -1);
  assert.ok(d && d[5] > 0 && d[6] > 1036, "it still falls away from the lamp");
});
test("the ripples do not jump when the clock starts over: by then each scroll has gone whole pictures", () => {
  const { gl, td } = peopleSetup();
  const seen = (ms) => { td.time(ms); const m = gl.mark(); td.draw(); return gl.since(m, "uniform1f").find((c) => c.args[0].name === "uTime").args[1]; };
  const turn = 1000; // s
  assert.ok(seen(turn * 1000 - 1) > turn - 0.01 && seen(turn * 1000 + 1) < 0.01);
  const frag = gl.named("shaderSource").map((c) => c.args[1]).find((t) => t.includes("uTime * vec2("));
  const speeds = [...frag.matchAll(/uTime \* vec2\((-?[\d.]+), (-?[\d.]+)\)/g)].flatMap((q) => [+q[1], +q[2]]);
  assert.equal(speeds.length, 4);
  for (const v of speeds) assert.ok(Math.abs(v * turn - Math.round(v * turn)) < 1e-9, `${v}`);
});
test("the windows and the water: told to the city's program, with no pass of their own", () => {
  const { gl, td } = peopleSetup();
  td.windows(0.45); td.time(1500);
  const m = gl.mark();
  td.draw();
  const told = (n) => gl.since(m, "uniform1f").find((c) => c.args[0].name === n).args[1];
  assert.deepEqual([told("uLit"), told("uTime")], [0.45, 1.5]);
  assert.equal(td.stats.drawCalls, 4);
});
test("a day's frames create no typed arrays", () => {
  const { td, folk, sun } = sunny();
  folk(); td.draw();
  const Real = globalThis.Float32Array, sub = Real.prototype.subarray;
  let made = 0;
  globalThis.Float32Array = new Proxy(Real, { construct(t, a, nt) { made++; return Reflect.construct(t, a, nt); } });
  Real.prototype.subarray = function (...a) { made++; return sub.apply(this, a); };
  try { for (let i = 0; i < 100; i++) { sunAt(7 + i / 10, sun); td.sun(sun); folk(); td.draw(); } } finally { globalThis.Float32Array = Real; Real.prototype.subarray = sub; }
  assert.equal(made, 0);
});

// The ground's own texture, and the marks blended over it.
const soft = { x0: 1000, y0: 1000, x1: 1040, y1: 1040, z: 0.8, soft: true, quad: [[1000, 1000, 0.8, 1.8, 0.6, 1], [1040, 1000, 0.8, 1.9, 0.6, 1], [1040, 1040, 0.8, 1.9, 0.7, 1], [1000, 1040, 0.8, 1.8, 0.7, 1]] };
test("the ground's texture: on unit 3, premultiplied, mipmapped; the city's chunks alone may take it, by a u over 1", () => {
  const { gl, td } = setup();
  let m = gl.mark();
  td.setGround({ width: 2048, height: 1024 });
  assert.deepEqual(gl.since(m, "activeTexture").map((c) => c.args[0]), [gl.TEXTURE3, gl.TEXTURE0], "unit 0 is what the rest binds to");
  assert.deepEqual(gl.since(m, "pixelStorei").map((c) => c.args[1]), [true, false]);
  assert.equal(gl.since(m, "generateMipmap").length, 1);
  assert.ok(gl.since(m, "texParameteri").some((c) => c.args[1] === gl.TEXTURE_MIN_FILTER && c.args[2] === gl.LINEAR_MIPMAP_LINEAR));
  const units = gl.named("uniform1i").map((c) => [c.args[0].name, c.args[1]]);
  assert.deepEqual(units, [["uTex", 0], ["uNormals", 1], ["uGroundNormals", 2], ["uGroundTex", 3], ["uSoft", 5], ["uLamps", 6], ["uRipple", 7], ["uTex", 0], ["uDye", 1], ["uColours", 2], ["uShine", 4], ["uSoft", 5], ["uLamps", 6], ["uNormals", 7]]);
  td.setCamera(...CENTRE, FOV);
  td.sprite(1024, 1024, 12, 32, 32, 0, 0);
  m = gl.mark();
  td.draw();
  const flags = gl.calls.slice(m).filter((c) => (c.fn === "uniform1f" && c.args[0].name === "uGround") || c.fn === "drawElements").map((c) => (c.fn === "uniform1f" ? c.args[1] : "draw"));
  assert.deepEqual(flags, [1, "draw", "draw", "draw", "draw", "draw"], "only the city's program knows the ground: a sprite whose u is 1 at its edge stays on its sheet");
  // the coordinate is worked out where floats have 32 bits
  const [vert, frag] = gl.named("shaderSource").map((c) => c.args[1]);
  assert.match(vert, /vUv = vec4\(aUv\.x - ground/);
  assert.match(frag, /varying P vec4 vUv/);
  td.setGround({ width: 2048, height: 1024 });
  td.destroy();
  assert.deepEqual(gl.errors, []);
  assert.equal(gl.named("deleteTexture").filter((c) => c.args[0]).length, 7, "the first ground's, then all five");
});

test("the marks: after the city's chunks and before all else, blended premultiplied, writing no depth, and the state put back", () => {
  const { gl, td } = peopleSetup();
  td.setGround({ width: 2048, height: 1024 });
  const cells = { cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 16, groundAt: () => UV, buildingAt: () => null };
  td.upload(apart(buildChunks({ ...cells, decals: [soft] })));
  td.person(1024, 1024, 2, 32, 0, 0);
  const m = gl.mark();
  td.draw();
  const { draws, state } = passes(gl, m);
  assert.deepEqual(draws.map((d) => [d.count, d.write, d.blend, d.depth]), [...Array(4).fill([1536, true, false, true]), [6, false, true, true], [6, false, true, true]]);
  assert.deepEqual(gl.since(m, "blendFunc")[0].args, [gl.ONE, gl.ONE_MINUS_SRC_ALPHA]);
  assert.deepEqual([state.write, state.blend, state.depth], [true, false, true]);
  assert.equal(td.stats.drawCalls, 6);
  td.setCamera(300, 300, 333, FOV); // out of view: no pass at all
  const m2 = gl.mark();
  td.draw();
  assert.equal(gl.since(m2, "enable").filter((c) => c.args[0] !== gl.CULL_FACE).length, 0);
});

test("a lost context: the ground's texture comes back on its unit", () => {
  const { canvas, gl, td } = setup();
  const img = { width: 2048, height: 1024 };
  td.setGround(img);
  canvas.fire("webglcontextlost");
  const m = gl.mark();
  canvas.fire("webglcontextrestored");
  assert.ok(gl.since(m, "texImage2D").some((c) => c.args.at(-1) === img));
  assert.deepEqual(gl.since(m, "activeTexture").map((c) => c.args[0]), [gl.TEXTURE0, gl.TEXTURE3, gl.TEXTURE0]);
  td.setCamera(...CENTRE, FOV);
  td.draw();
  assert.deepEqual(gl.errors, []);
});

test("sharper filtering across is asked for only where there is the extension", () => {
  const { gl, td } = setup(), set = [];
  gl.texParameterf = (...a) => set.push(a);
  td.setGround({ width: 2048, height: 1024 });
  assert.equal(set.length, 0);
  gl.getExtension = (name) => (name === "EXT_texture_filter_anisotropic" ? { TEXTURE_MAX_ANISOTROPY_EXT: 34046, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 34047 } : null);
  gl.getParameter = () => 16;
  td.setGround({ width: 2048, height: 1024 });
  assert.deepEqual(set, [[gl.TEXTURE_2D, 34046, 2]]);
});

test("chunks side by side in view are one draw, out of shared buffers that hold the same triangles", () => {
  const { gl, td } = setup(), cells = { cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 16, groundAt: () => UV, buildingAt: (c, r) => (c === 20 && r === 20 ? { floors: 3, roof: UV, wall: UV } : null) }, list = buildChunks(cells);
  let m = gl.mark();
  td.upload(list);
  const [v, idx] = gl.since(m, "bufferData").map((c) => c.args[1]);
  assert.equal(gl.since(m, "createBuffer").length, 2);
  td.setCamera(...CENTRE, FOV);
  m = gl.mark();
  td.draw();
  const draws = gl.since(m, "drawElements").map((d) => [d.args[1], d.args[3]]), seen = [5, 6, 9, 10].map((i) => list[i]);
  assert.deepEqual(draws.map((d) => d[0]), [seen[0].indices.length + seen[1].indices.length, seen[2].indices.length + seen[3].indices.length], "a row of the map each");
  const corners = (vertices, indices) => Array.from(indices, (k) => Array.from(vertices.slice(k * 6, k * 6 + 6)).join());
  assert.deepEqual(draws.flatMap(([n, at]) => corners(v, idx.slice(at / 2, at / 2 + n))), seen.flatMap((c) => corners(c.vertices, c.indices)));
  assert.equal(td.stats.tris, seen.reduce((n, c) => n + c.tris, 0));
  assert.deepEqual(gl.errors, []);
});

test("a slow device: the marks of wear go, the paint stays; with neither there is no pass", () => {
  const { gl, td } = setup(), cells = { cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 16, groundAt: () => UV, buildingAt: () => null };
  const draws = (decals, on) => { td.upload(buildChunks({ ...cells, decals })); td.setCamera(...CENTRE, FOV); td.wear(on); const m = gl.mark(); td.draw(); return gl.since(m, "drawElements").slice(2).map((d) => d.args[1]); };
  const worn = { ...soft, wear: true };
  assert.deepEqual(draws([soft, worn, worn], true), [18]);
  assert.deepEqual(draws([soft, worn, worn], false), [6]);
  assert.deepEqual(draws([worn], false), []);
});

test("the marks take their light as the ground does: the same program, after its surfaces", () => {
  const { gl, td, folk } = sunny();
  td.setGround({ width: 2048, height: 1024 });
  td.upload(chunks.concat(buildChunks({ cols: 64, rows: 64, tile: 32, floorH: 16, chunk: 64, groundAt: () => null, buildingAt: () => null, decals: [soft] }).slice(1)), STILL);
  folk();
  const m = gl.mark();
  td.draw();
  const out = passed(gl, m).out.filter((d) => d.fb === null), marks = out.findIndex((d) => d.blend);
  assert.equal(marks, 4);
  assert.equal(out[marks].prog, out[0].prog);
  assert.deepEqual(out[marks].fn, [gl.ONE, gl.ONE_MINUS_SRC_ALPHA]);
});

// Who stands south of the hero is queued after hero() and drawn over him, and so is the spark of a blow.
function fighting() {
  const s = peopleSetup();
  s.td.setHero(sheet, 16, 8);
  s.before = () => { mark(s.td, 1.5); s.td.person(1000, 1000, 4, 32, 0, 0, false, 12); mark(s.td, 2); };
  s.hero = () => s.td.hero(1024, 1024, 12, 32, 32, 0, 0);
  s.after = () => { s.td.person(1024, 1040, 4, 32, 1, 0, false, 12); s.td.person(1040, 1040, 4, 32, 1, 0, false, 12); mark(s.td, 16); };
  return s;
}
// What is drawn after the city: [quads, byte offset in the indices, depth tested], with the calls made.
const layers = (gl, td, queue) => { const { calls, m } = frame(gl, td, queue); return { calls, m, shape: calls.map((c) => [c.count / 6, c.offset, c.depth]) }; };

test("after hero(): people and quads over him, depth tested, people sent once; the next frame starts afresh", () => {
  const { gl, td, before, hero, after } = fighting();
  for (let i = 0; i < 2; i++) {
    const { calls, m, shape: got } = layers(gl, td, () => { before(); hero(); after(); });
    // ground mark, early person, mark, hero, two late people, late quad
    assert.deepEqual(got, [[1, 0, true], [1, 0, true], [1, 12, true], [1, 0, false], [2, 12, true], [1, 24, true]]);
    assert.equal(calls[1].base, calls[4].base);
    assert.equal(calls[4].tex, calls[1].tex);
    assert.deepEqual(calls[5].z, [16]);
    assert.equal(gl.since(m, "bufferSubData").filter((c) => c.args[1] === calls[1].base).length, 1);
    assert.deepEqual([passes(gl, m).state.depth, passes(gl, m).state.write, passes(gl, m).state.blend], [true, true, false]);
  }
  assert.deepEqual(layers(gl, td, () => { before(); td.person(1024, 1040, 4, 32, 1, 0, false, 12); }).shape, [[1, 0, true], [2, 0, true], [1, 12, true]]);
  assert.deepEqual(gl.errors, []);
});

test("after hero(): with nothing early, still after him, and the people are sent", () => {
  const { gl, td, hero, after } = fighting();
  const { calls, m, shape: got } = layers(gl, td, () => { mark(td, 2); hero(); after(); });
  assert.deepEqual(got, [[1, 0, true], [1, 0, false], [2, 0, true], [1, 12, true]]);
  assert.equal(gl.since(m, "bufferSubData").filter((c) => c.args[1] === calls[2].base).length, 1);
});

test("after hero(): nothing late issues the calls of a frame without the split", () => {
  const { gl, td, before, hero } = fighting();
  const { calls, shape: got } = layers(gl, td, () => { before(); hero(); });
  assert.deepEqual(got, [[1, 0, true], [1, 0, true], [1, 12, true], [1, 0, false]]);
  assert.equal(calls.length, 4);
});

test("after hero(): before the ghosts, writing depth for them as the others, and casting as they do", () => {
  const { gl, td, before, hero, after } = fighting();
  gl.minmax = true;
  td.sun(sunAt(15));
  td.draw();
  before(); hero(); after();
  td.ghost(1000, 1000, 1040, 1060, 30, 2, 0, 0, 0.1, 0.1, 0.6);
  const m = gl.mark();
  td.draw();
  const { out } = passed(gl, m);
  const writes = gl.since(m, "depthMask").map((c) => c.args[0]);
  assert.deepEqual(writes, [false, true, false, true, false, true], "for the people before him and after");
  assert.deepEqual(out.slice(-5).map((d) => [d.count / 6, d.depth]), [[1, true], [1, false], [2, true], [1, true], [1, true]]);
  assert.ok(moved(gl, m).includes(18), "three people's shadows");
  assert.deepEqual(gl.errors, []);
});

// A person in parts: peopleSetup's sheet is 256 x 128 and 4 x 2 cells, so a cell is 64 px of it. Square of 64 at (100, 50)
// standing: x 68..132, y 18..82.
const legs = (td, x = 100, y = 50, mirror = false, lean = 16) => td.part(x, y, 2, 64, 8, 64, 32, 16, 16, 44, mirror, lean, 3, 0);

test("part: a quad of its rect and place in the square, on the square's leaning plane, each layer a little nearer", () => {
  const { gl, td } = peopleSetup();
  const d = queuedData(gl, td, () => legs(td));
  assert.deepEqual(column(d, 0), [84, 116, 116, 84]);
  assert.deepEqual(column(d, 1), [62, 62, 78, 78]);
  // the square's plane: z 18 at y 18, 2 at y 82
  assert.deepEqual(column(d, 2), [7, 7, 3, 3]);
  assert.deepEqual(column(d, 3), [8 / 256, 40 / 256, 40 / 256, 8 / 256]);
  assert.deepEqual(column(d, 4), [0.5, 0.5, 0.625, 0.625]);
  assert.deepEqual(column(d, 5), [-19, -19, -19, -19]);
  const two = queuedData(gl, td, () => { legs(td, 100, 50, true); td.part(100, 50, 2, 64, 0, 0, 64, 64, 0, 0, false, 16, 3, 2); });
  assert.deepEqual(column(two, 0).slice(0, 4), [84, 116, 116, 84], "mirror swaps u only: the place is the caller's");
  assert.deepEqual(column(two, 3), [40 / 256, 8 / 256, 8 / 256, 40 / 256]);
  const whole = two.slice(24);
  [18.3, 18.3, 2.3, 2.3].forEach((z, i) => assert.ok(Math.abs(column(whole, 2)[i] - z) < 1e-5, "two layers up"));
});

test("part: sway bends every layer by its height over the feet, so their edges stay together; without it, the same bytes", () => {
  const { gl, td } = peopleSetup();
  // square 64 at (100, 50): y 18..82; legs 50..82 under a torso 18..50
  const d = (...more) => [...queuedData(gl, td, () => {
    td.part(100, 50, 2, 64, 0, 32, 32, 32, 16, 32, false, 16, 3, 0, ...more);
    td.part(100, 50, 2, 64, 0, 0, 32, 32, 16, 0, true, 16, 3, 1, ...more);
  })];
  const still = d();
  assert.deepEqual(d(0), still);
  const moved = d(0.5);
  assert.deepEqual(column(moved, 0), [84.25, 116.25, 116, 84]);
  assert.deepEqual(column(moved.slice(24), 0), [84.5, 116.5, 116.25, 84.25]);
  assert.deepEqual(moved.filter((_, i) => i % 6), still.filter((_, i) => i % 6), "nothing but x");
});

test("part: in the people's one batch and draw call, in queue order, three to a person and all depth-written with ghosts", () => {
  const { gl, td } = peopleSetup();
  const queue = () => { for (let i = 0; i < 70; i++) for (let layer = 0; layer < 3; layer++) td.part(1024, 1024, 2, 32, 0, 0, 64, 64, 0, 0, false, 12, 0, layer); };
  queue();
  let m = gl.mark();
  td.draw();
  assert.deepEqual(gl.since(m, "drawElements").slice(4).map((c) => c.args[1]), [192 * 6]);
  assert.equal(passed(gl, m).out.at(-1).tex, unit(gl, m, 0), "the people's, bound last");
  queue(); td.ghost(0, 0, 8, 8, 0, 0, 0, 0, 1, 1, 0.5);
  m = gl.mark();
  td.draw();
  assert.deepEqual(gl.since(m, "depthMask").map((c) => c.args[0]), [false, true, false, true], "written only for the people");
});

test("part: shadows stand at each part's height over the figure's feet, and write depth so the layers make one shape", () => {
  const { gl, td, sun } = sunny();
  // square 32 at (1000, 1000): y 984..1016, feet 1016, shadow anchor 1016 - 32 * 0.11; of a 64 px cell
  td.part(1000, 1000, 4, 32, 0, 0, 32, 32, 16, 0, false, 12, 0, 0);
  td.part(1000, 1000, 4, 32, 64, 0, 16, 32, 24, 32, true, 12, 0, 1);
  assert.ok(sun.strength > 0);
  const m = gl.mark();
  td.draw();
  const sent = sends(gl, m).find((d) => d.length === 2 * 24 && d[2] > 20);
  const quad = (i) => [0, 1, 2, 3].map((k) => sent.slice(i * 24 + k * 6, i * 24 + k * 6 + 6));
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${a} is not ${b}`));
  const y = 1016 - 32 * 0.11;
  const [upper, lower] = [quad(0), quad(1)];
  for (const v of [...upper, ...lower]) near(v.slice(0, 2), [1000, y]);
  near(upper.map((v) => v[2]), [32 * 0.93, 32 * 0.93, 32 * 0.43, 32 * 0.43]); // rows 0 to half of the square
  near(upper.map((v) => v[5]), [-8, 8, 8, -8]);
  near(lower.map((v) => v[2]), [32 * 0.43, 32 * 0.43, 0, 0]); // from half down, cut at the feet
  near(lower.map((v) => v[5]), [-4, 4, 4, -4]);
  near(lower.map((v) => v[3]), [80 / 256, 64 / 256, 64 / 256, 80 / 256]); // mirrored
  near(lower.map((v) => v[4]), [0, 0, 0.25 * 0.86, 0.25 * 0.86]); // 0.43 of its 0.5 of the square
  assert.deepEqual(moved(gl, m), [12]);
});

test("part: the shadow of who sways follows each layer, the feet where they were", () => {
  const { gl, td } = sunny(), cast = (...more) => {
    td.part(1000, 1000, 4, 32, 0, 0, 32, 32, 16, 0, false, 12, 0, 0, ...more);
    td.part(1000, 1000, 4, 32, 64, 0, 16, 32, 24, 32, true, 12, 0, 1, ...more);
    const m = gl.mark();
    td.draw();
    return [...gl.since(m, "bufferSubData").map((c) => c.args[2]).find((d) => d.length === 2 * 24 && d[2] > 20)];
  };
  const still = cast(), moved = cast(0.5);
  assert.deepEqual(cast(0), still);
  const aside = moved.filter((_, i) => i % 6 === 5).map((v, i) => v - still[i * 6 + 5]);
  // by the height over the figure's feet: all at the top of the square, half at its middle, 0.07 at the shadow's cut
  [0.5, 0.5, 0.25, 0.25, 0.25, 0.25, 0.035, 0.035].forEach((want, i) => assert.ok(Math.abs(aside[i] - want) < 1e-3, `${aside}`));
  assert.deepEqual(moved.filter((_, i) => i % 6 !== 5), still.filter((_, i) => i % 6 !== 5));
});

test("part: who lies casts nothing, a whole person after a part keeps its own shadow, and neither makes typed arrays", () => {
  const { gl, td } = sunny(), sent = () => { const m = gl.mark(); td.draw(); return sends(gl, m); };
  legs(td, 1000, 1000, false, 0);
  assert.equal(sent().length, 1, "only the people themselves");
  legs(td, 1000, 1000); td.draw();
  td.person(1000, 1000, 4, 32, 1, 1, false, 12);
  const d = sent().find((q) => q.length === 24 && q[2] > 20);
  assert.ok(Math.abs(d[2] - 32 * 0.93) < 1e-3 && d[5] === -16);
  const Real = globalThis.Float32Array;
  let made = 0;
  globalThis.Float32Array = new Proxy(Real, { construct(t, a, nt) { made++; return Reflect.construct(t, a, nt); } });
  const sub = Real.prototype.subarray;
  Real.prototype.subarray = function (...a) { made++; return sub.apply(this, a); };
  try {
    for (let i = 0; i < 100; i++) { legs(td, 1000 + i, 1000); td.draw(); }
  } finally {
    globalThis.Float32Array = Real;
    Real.prototype.subarray = sub;
  }
  assert.equal(made, 0);
});

// The vehicles' shine: a second picture of the sheet's layout on unit 4, and a shade that says the drawing and how it is turned.
const shineImg = { width: 512, height: 512 };
const queued = (td, gl) => { td.draw(); return gl.since(0, "bufferSubData").findLast((c) => c.args[1] === 0).args[2]; };
// The shader's own reading of a shade under -999 (see VERT).
const read = (code) => { const k = -code - 1000, turn = Math.floor(k / 8); return { angle: turn * 2 * Math.PI / 256, shade: k - 8 * turn }; };
const car = (td, angle, shade) => td.quad(1024, 1024, 2, 26, 48, 0, 0, 0.1, 0.1, angle, shade, true);

test("shine: on unit 4, not mipmapped, smooth, clamped, its bytes as they are, and back to unit 0", () => {
  const { gl, td } = setup();
  const m = gl.mark();
  td.setShine(shineImg);
  assert.deepEqual(gl.since(m, "activeTexture").map((c) => c.args[0]), [gl.TEXTURE4, gl.TEXTURE0]);
  assert.deepEqual(gl.since(m, "pixelStorei").map((c) => c.args), [[gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL]]);
  assert.equal(gl.since(m, "generateMipmap").length, 0);
  const params = Object.fromEntries(gl.since(m, "texParameteri").map((c) => [c.args[1], c.args[2]]));
  assert.deepEqual([params[gl.TEXTURE_MIN_FILTER], params[gl.TEXTURE_WRAP_S], params[gl.TEXTURE_WRAP_T]], [gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE]);
});

test("shine: a vehicle's shade says how it is turned and the shade it had: whole, broken and dissolving", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.setShine(shineImg);
  for (const angle of [0, 1, Math.PI, -Math.PI / 2, 7]) for (const shade of [1, 0.75, 4.5]) {
    car(td, angle, shade);
    const got = read(queued(td, gl)[5]), off = Math.atan2(Math.sin(got.angle - angle), Math.cos(got.angle - angle));
    assert.ok(Math.abs(off) <= Math.PI / 256 + 1e-6, `angle ${angle}: ${got.angle}`);
    assert.ok(Math.abs(got.shade - shade) < 1e-3, `shade ${shade}: ${got.shade}`);
  }
});

test("shine: what is no vehicle keeps its shade, and so do vehicles with no picture of it or too few texture units", () => {
  const plain = (prepare, metal) => {
    const { gl, td } = setup();
    td.setCamera(...CENTRE, FOV);
    prepare(gl, td);
    td.quad(1024, 1024, 2, 26, 48, 0, 0, 0.1, 0.1, 1, 0.75, metal);
    return queued(td, gl)[5];
  };
  assert.equal(plain((gl, td) => td.setShine(shineImg), false), 0.75);
  assert.equal(plain(() => {}, true), 0.75);
  assert.equal(plain((gl, td) => { gl.units = 4; td.setShine(shineImg); }, true), 0.75);
});

test("shine: the sun of the hour, half way to the eye, its light by its strength, and the sky's; none of the sun's at night", () => {
  const { gl, td } = setup();
  const sent = (hour) => {
    const s = sunAt(hour);
    td.sun(s); td.sprite(1024, 1024, 12, 8, 8, 0, 0);
    const m = gl.mark();
    td.draw();
    return { s, ...Object.fromEntries(gl.since(m, "uniform3fv").map((c) => [c.args[0].name, c.args[1]])) };
  };
  const noon = sent(8), at = noon.uHalf;
  assert.ok(Math.abs(Math.hypot(...at) - 1) < 1e-6, "a unit vector");
  assert.ok(at[0] * noon.s.dx + at[1] * noon.s.dy < 0 && at[2] > 0.8, "against the way the shadows fall, and mostly up");
  assert.ok(noon.uGlint.every((v) => v > 0.3));
  const night = sent(21);
  assert.deepEqual(night.uGlint, [0, 0, 0]);
  assert.ok(night.uSheen.every((v, i) => v > 0 && v < noon.uSheen[i]), "the sky is fainter, never gone");
});

test("shine: a lost context brings it back, and destroy frees it", () => {
  const { canvas, gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.setShine(shineImg);
  canvas.fire("webglcontextlost");
  const m = gl.mark();
  canvas.fire("webglcontextrestored");
  assert.ok(gl.since(m, "activeTexture").some((c) => c.args[0] === gl.TEXTURE4));
  car(td, 0, 1);
  assert.equal(read(queued(td, gl)[5]).shade, 1);
  const d = gl.mark();
  td.destroy();
  assert.equal(gl.since(d, "deleteTexture").length, 6, "atlas, sheet, shine and the stand-ins");
  assert.deepEqual(gl.errors, []);
});

test("the city is drawn lifted by what each vertex says, in perspective no higher than one floor; what stands keeps its height", () => {
  const { gl } = setup();
  const [vert] = gl.named("shaderSource").map((c) => c.args[1]);
  // with the picture turned, up the screen is a little west of north; uTurn (0, 0): not turned, all as is
  assert.match(vert, /vec3 p = stands \? vec3\(aPos\.x - up \* uTurn\.x, aPos\.y \+ up \* uTurn\.y, aPos\.z\) : vec3\(aPos\.x - up \* uTurn\.x, aPos\.y - up \* \(1\.0 - uTurn\.y\), min\(aPos\.z, 32\.0\)\);/);
  assert.match(vert, /gl_Position = uVP \* vec4\(p, 1\.0\);/);
});

test("a roof takes its light and its shadow at its true place, wherever it is drawn", () => {
  const { gl, td } = setup();
  const [vert, frag] = gl.named("shaderSource").map((c) => c.args[1]);
  assert.match(vert, /vWorld = aPos;/);
  assert.match(vert, /vTrue = \(uVP \* vec4\(stands \? vec3\(p\.xy, aPos\.z\) : aPos, 1\.0\)\)\.xyw;/); // a post: where it is drawn
  assert.match(frag, /g = vWorld\.xy \+ vN\.xy \* 1\.5 \+ vWorld\.z \* uShift;/);
  assert.match(frag, /at = vTrue\.xy \/ vTrue\.z \* 0\.5 \+ 0\.5;/);
  assert.ok(!frag.split("void main")[1].replace("floor(gl_FragCoord.xy)", "").includes("gl_FragCoord"), "nothing of the city is read by where it is drawn, but for the window's dither");
  // and what is uploaded is the true place
  const m = gl.mark();
  td.upload(buildChunks({ cols: 16, rows: 16, tile: 32, floorH: 32, chunk: 16, groundAt: () => null, buildingAt: (c, r) => (c === 5 && r === 5 ? { floors: 2, roof: UV, wall: UV } : null) }));
  const v = gl.since(m, "bufferData")[0].args[1], roof = [];
  for (let o = 0; o < v.length; o += 6) if (v[o + 2] === 64 && v[o + 5] < 8) roof.push(v[o + 1]);
  assert.deepEqual([Math.min(...roof), Math.max(...roof)], [160, 192]);
});

test("a chunk is drawn while its rect is in view, and not just south of it", () => {
  const { td } = setup(), south = 1024 + 333 * Math.tan(FOV / 2), at = (y0) => ({ ...centreChunks[0], x0: 960, x1: 1088, y0, y1: y0 + 512 });
  td.setCamera(...CENTRE, FOV);
  for (const [gap, drawn] of [[-1, 1], [1, 0]]) { td.upload([at(south + gap)]); td.draw(); assert.equal(td.stats.drawCalls, drawn, `${gap} south`); }
});

test("the lamps' sum is softened before it lights, in the city and on the sprites", () => {
  assert.match(CITY_FRAG, /return soften\(4\.0 \* l\.rgb\) \* k;/);
  assert.match(SPRITE_FRAG, /light\(vec3\(0\.0, 0\.0, 1\.0\), sunlit, 1\.0, soften\(lamps\)\)/);
});


// The corners (x, y, z) of the last batch of `quads` quads sent since the mark.
const corners = (gl, m, quads) => {
  const d = gl.since(m, "bufferSubData").map((c) => c.args[2]).find((x) => x.length === 24 * quads);
  return Array.from({ length: 4 * quads }, (_, i) => d.slice(6 * i, 6 * i + 3));
};
// Where on screen a ground point is from another, with the picture turned (the world's scale).
const seen = (a, [x, y], [px, py]) => [Math.cos(a) * (x - px) - Math.sin(a) * (y - py), Math.sin(a) * (x - px) + Math.cos(a) * (y - py)];

test("turned: who stands keeps their foot on its ground point, and the head is straight over it on screen", () => {
  const { gl, td } = setup(), a = 0.12, foot = [100, 214];
  td.setPeople({ width: 448, height: 112 }, {}, new Uint8Array(4), 4, 1);
  const drawn = (turned) => {
    td.setCamera(0, 0, 333, FOV, 0, turned);
    const m = gl.mark();
    td.foot(...foot);
    td.person(100, 200, 4, 32, 0, 0, false, 12);
    td.foot();
    td.draw();
    return corners(gl, m, 1);
  };
  const still = drawn(0), turned = drawn(a);
  for (let i = 0; i < 4; i++) {
    const [dx, dy] = seen(a, turned[i], foot);
    assert.ok(Math.hypot(dx - (still[i][0] - foot[0]), dy - (still[i][1] - foot[1])) < 1e-3, `corner ${i}`);
  }
  assert.deepEqual(drawn(0), still, "not turned, as before");
});

test("turned: a see-through piece leans as the city draws what stands, and without its foot it does not", () => {
  const { gl, td } = setup(), a = 0.12;
  const drawn = (turned, ground) => {
    td.setCamera(0, 0, 333, FOV, 0, turned);
    const m = gl.mark();
    td.ghost(10, 50, 30, 90, 40, 2, 0, 0, 1, 1, 1, ground);
    td.draw();
    return corners(gl, m, 1);
  };
  const flat = drawn(0, 90);
  assert.deepEqual(drawn(a), flat, "no foot: it lies with the ground");
  // CITY_VERT's for STANDS: x - up * sin, y + up * (1 - cos), with up the height drawn over the foot
  drawn(a, 90).forEach(([x, y], i) => {
    const up = 90 - flat[i][1];
    assert.ok(Math.abs(x - (flat[i][0] - up * Math.sin(a))) < 1e-4 && Math.abs(y - (flat[i][1] + up * (1 - Math.cos(a)))) < 1e-4, `corner ${i}`);
  });
});

test("turned: what is looked for is the box round the screen, not a circle", () => {
  const { td } = setup(), a = 0.12, w = 1024, h = 2 * 333 * Math.tan(FOV / 2), aspect = 800 / 400, sw = h * aspect;
  td.resize(800, 400, 1);
  const far = (sw * Math.cos(a) + h * Math.sin(a)) / 2;
  const at = (x0) => ({ ...centreChunks[0], x0, x1: x0 + 64, y0: 1000, y1: 1040 });
  td.setCamera(w, w, 333, FOV, 0, a);
  for (const [gap, drawn] of [[-1, 1], [1, 0]]) { td.upload([at(w + far + gap)]); td.draw(); assert.equal(td.stats.drawCalls, drawn, `${gap} east`); }
});

test("panel: a vertical piece of the atlas, moved as the city moves what is lifted, drawn with the atlas and the rest with the sheet", () => {
  const { gl, td } = setup(), turn = 7 * Math.PI / 180, sin = Math.sin(turn), cos = Math.cos(turn);
  const frame = () => {
    td.setCamera(...CENTRE, FOV, 0, turn);
    td.quad(1000, 1000, 2, 10, 10, 0, 0, 1, 1);
    td.panel(1000, 1040, 1010, 1042, 0, 30, 1.6, 20, 0.1, 0.2, 0.3, 0.4, 11);
    const m = gl.mark();
    td.draw();
    return m;
  };
  const m = frame(), d = gl.since(m, "bufferSubData")[0].args[2].slice(24), want = [
    [1000 - 30 * sin, 1040 - 30 * cos, 20, 0.1, 0.2, 11], [1010 - 30 * sin, 1042 - 30 * cos, 20, 0.3, 0.2, 11],
    [1010, 1042, 1.6, 0.3, 0.4, 11], [1000, 1040, 1.6, 0.1, 0.4, 11]];
  d.forEach((v, i) => assert.ok(Math.abs(v - want[i / 6 | 0][i % 6]) < 1e-3, `${i}: ${v}`));
  // Which texture is bound at each draw of the sprites' batch.
  const bound = [];
  let tex = null;
  for (const c of gl.calls.slice(m)) {
    if (c.fn === "bindTexture") tex = c.args[1];
    else if (c.fn === "drawElements") bound.push([tex, c.args[1]]);
  }
  const [first, second] = bound.slice(-2);
  assert.notEqual(first[0], second[0]);
  assert.deepEqual([first[1], second[1]], [6, 6]);
  const n = frame();
  assert.equal(gl.since(n, "drawElements").length, bound.length, "the marks are forgotten each frame");
});

test("paint: a painted quad's shade says its colour, 4096 under the rest, which stays", () => {
  const { gl, td } = setup();
  td.setCamera(...CENTRE, FOV);
  td.setPaints([[1, 0, 0], [0, 0, 1]]);
  const shade = (angle, s, paint) => { td.quad(1024, 1024, 2, 26, 48, 0, 0, 0.1, 0.1, angle, s, true, paint); return queued(td, gl)[5]; };
  const back = (code) => { const p = Math.floor((8 - code) / 4096); return [p, code + 4096 * p]; }; // as SPRITE_VERT reads it
  for (const s of [1, 0.75, 4.5]) assert.deepEqual(back(shade(0, s, 17)), [17, s]);
  td.setShine(shineImg);
  for (const s of [1, 0.75, 4.5]) {
    const [p, rest] = back(shade(Math.PI, s, 17));
    assert.equal(p, 17);
    assert.ok(Math.abs(read(rest).shade - s) < 0.01, `${read(rest).shade}`);
  }
  assert.deepEqual([...gl.since(0, "uniform4fv").at(-1).args[1]].slice(0, 12), [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1]);
});
