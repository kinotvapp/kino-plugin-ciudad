import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paintAtlas, isVerticalStreet } from "../game/city-art.mjs";

function fakeCtx() {
  const calls = [];
  const ctx = { calls, canvas: {}, fillStyle: "", strokeStyle: "", lineWidth: 1 };
  for (const n of ["fillRect", "strokeRect", "beginPath", "rect", "fill", "drawImage"]) ctx[n] = (...a) => calls.push([n, ...a]);
  return ctx;
}

// A ctx that rasterises fillRect into colour indices (gutter drawImage calls are ignored).
function rasterCtx(size) {
  const px = new Int16Array(size * size).fill(-1), colours = [];
  const ctx = {
    canvas: {}, fillStyle: "",
    fillRect(x, y, w, h) {
      let k = colours.indexOf(ctx.fillStyle);
      if (k < 0) { k = colours.length; colours.push(ctx.fillStyle); }
      for (let j = Math.max(0, Math.round(y)); j < Math.min(size, Math.round(y + h)); j++) for (let i = Math.max(0, Math.round(x)); i < Math.min(size, Math.round(x + w)); i++) px[j * size + i] = k;
    },
    drawImage() {},
  };
  return { ctx, at: (x, y) => px[y * size + x] };
}

test("paintAtlas returns 8 ground, roof, wall and trim rects and 4 props, inside 0..1, non-overlapping, inner cell only", () => {
  const ctx = fakeCtx();
  const a = paintAtlas(ctx, 1024);
  assert.equal(a.ground.length, 8); assert.equal(a.roof.length, 4); assert.equal(a.wall.length, 4); assert.equal(a.trim.length, 4);
  assert.deepEqual(Object.keys(a.props).sort(), ["dark", "glass", "metal", "tank"]);
  const all = [...a.ground, ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props)];
  for (const r of all) {
    assert.deepEqual(Object.keys(r), ["u0", "v0", "u1", "v1"]);
    assert.ok(r.u0 >= 0 && r.v0 >= 0 && r.u1 <= 1 && r.v1 <= 1);
    assert.ok(Math.abs((r.u1 - r.u0) - 120 / 1024) < 1e-9);
    assert.ok(Math.abs((r.v1 - r.v0) - 120 / 1024) < 1e-9);
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const p = all[i], q = all[j];
    assert.ok(p.u1 <= q.u0 || q.u1 <= p.u0 || p.v1 <= q.v0 || q.v1 <= p.v0, `rects ${i},${j} overlap`);
  }
  assert.ok(ctx.calls.some((c) => c[0] === "fillRect"));
  assert.ok(ctx.calls.some((c) => c[0] === "drawImage"), "gutter strips are drawn");
});

// Seamless: shifting a roof cell by half a cell in both axes gives the same picture, so it has no frame and no
// centre mark, and neighbouring roof cells join without a grid. It still has a texture (more than one colour).
test("roof cells are seamless textures without a frame or a centre mark", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024);
  for (const [k, r] of a.roof.entries()) {
    const x0 = Math.round(r.u0 * 1024), y0 = Math.round(r.v0 * 1024), seen = new Set();
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) {
      const p = at(x0 + x, y0 + y);
      assert.ok(p >= 0, `roof ${k} pixel ${x},${y} painted`);
      assert.equal(p, at(x0 + ((x + 60) % 120), y0 + ((y + 60) % 120)), `roof ${k} pixel ${x},${y} repeats at half a cell`);
      seen.add(p);
    }
    assert.ok(seen.size >= 2, `roof ${k} has a texture`);
  }
});

// The parapet trim stretches along runs of any length: each row is one colour.
test("trim cells are constant along each row", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024);
  for (const [k, r] of a.trim.entries()) {
    const x0 = Math.round(r.u0 * 1024), y0 = Math.round(r.v0 * 1024);
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) assert.equal(at(x0 + x, y0 + y), at(x0, y0 + y), `trim ${k} row ${y}`);
  }
});

// Horizontal and vertical streets share the asphalt cell, so it carries no directional lane mark.
test("asphalt has no lane mark: only the base colour and its specks", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024), r = a.ground[0], seen = new Set();
  const x0 = Math.round(r.u0 * 1024), y0 = Math.round(r.v0 * 1024);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) seen.add(at(x0 + x, y0 + y));
  assert.equal(seen.size, 2);
});

test("gutter copies run without image smoothing, and the previous setting comes back", () => {
  const ctx = fakeCtx(), seen = new Set();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage = () => seen.add(ctx.imageSmoothingEnabled);
  paintAtlas(ctx, 1024);
  assert.deepEqual([...seen], [false]);
  assert.equal(ctx.imageSmoothingEnabled, true);
});

test("crossV is one extra cell with vertical stripes that overlaps no other rect", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024), q = a.crossV;
  assert.equal(a.ground.length, 8);
  assert.ok(Math.abs((q.u1 - q.u0) - 120 / 1024) < 1e-9 && Math.abs((q.v1 - q.v0) - 120 / 1024) < 1e-9);
  for (const p of [...a.ground, ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props)])
    assert.ok(p.u1 <= q.u0 || q.u1 <= p.u0 || p.v1 <= q.v0 || q.v1 <= p.v0);
  // It is the horizontal crosswalk transposed.
  const h = a.ground[3], px = (r, x, y) => at(Math.round(r.u0 * 1024) + x, Math.round(r.v0 * 1024) + y);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) assert.equal(px(q, x, y), px(h, y, x), `pixel ${x},${y}`);
});

test("isVerticalStreet tells which way a crosswalk's street runs", () => {
  // 1 sidewalk, 3 crosswalk, 0 asphalt: a two-lane street between two sidewalks.
  const vertical = [[1, 3, 3, 1], [1, 0, 0, 1]];
  const horizontal = [[1, 1], [3, 0], [3, 0], [1, 1]];
  const at = (g) => (c, r) => g[r]?.[c];
  for (const c of [1, 2]) assert.equal(isVerticalStreet(at(vertical), c, 0), true);
  for (const r of [1, 2]) assert.equal(isVerticalStreet(at(horizontal), 0, r), false);
});

test("isVerticalStreet looks past the other crosswalk cells of a three-lane street", () => {
  const vertical = [[1, 3, 3, 3, 1]];
  const horizontal = [[1, 1], [3, 0], [3, 0], [3, 0], [1, 1]];
  const at = (g) => (c, r) => g[r]?.[c];
  for (const c of [1, 2, 3]) assert.equal(isVerticalStreet(at(vertical), c, 0), true, `vertical, column ${c}`);
  for (const r of [1, 2, 3]) assert.equal(isVerticalStreet(at(horizontal), 0, r), false, `horizontal, row ${r}`);
});

test("city.tmj: no run of adjacent crosswalk cells mixes stripe directions", () => {
  const { width: w, height: h, layers } = JSON.parse(readFileSync(new URL("../game/assets/city.tmj", import.meta.url), "utf8"));
  const data = layers.find((l) => l.name === "ground").data; // gid = tile id + 1, and the flip bit, which the game reads apart (two crosswalk cells have it)
  const id = (c, r) => (c >= 0 && r >= 0 && c < w && r < h ? (data[r * w + c] & 0x1fffffff) - 1 : undefined);
  const mixed = [];
  let seen = 0;
  for (const [dc, dr] of [[1, 0], [0, 1]]) for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    if (id(c, r) !== 3 || id(c - dc, r - dr) === 3) continue; // only the first cell of each run
    seen++;
    const first = isVerticalStreet(id, c, r);
    for (let i = 1; id(c + i * dc, r + i * dr) === 3; i++)
      if (isVerticalStreet(id, c + i * dc, r + i * dr) !== first) { mixed.push(`${c},${r} ${dc ? "row" : "column"}`); break; }
  }
  assert.ok(seen > 0);
  assert.deepEqual(mixed, []);
});

const KINDS = ["tienda", "panaderia", "drogueria", "corrientazo", "banco", "cine", "taller", "gasolinera"];

test("shop cells are appended after crossV, inside the atlas, without overlap", () => {
  const a = paintAtlas(fakeCtx(), 1024);
  assert.deepEqual([a.crossV.u0 * 1024, a.crossV.v0 * 1024], [4, 3 * 128 + 4]); // cell 24: nothing moved
  for (const set of [a.signs, a.awnings, a.awningsV]) assert.deepEqual(Object.keys(set), KINDS);
  const added = [...Object.values(a.signs), ...Object.values(a.awnings), ...Object.values(a.awningsV), a.pump];
  const all = [...a.ground, ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props), a.crossV, ...added];
  const index = (r) => ((r.v0 * 1024 - 4) / 128) * 8 + (r.u0 * 1024 - 4) / 128;
  for (const r of added) assert.ok(index(r) > 24 && r.u1 <= 1 && r.v1 <= 1);
  assert.equal(new Set(all.map(index)).size, all.length);
});

test("each sign has its own background; awning stripes run outward from the wall", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024), px = (r, x, y) => at(Math.round(r.u0 * 1024) + x, Math.round(r.v0 * 1024) + y);
  assert.equal(new Set(KINDS.map((k) => px(a.signs[k], 13, 13))).size, 8);
  for (const k of KINDS) {
    assert.notEqual(px(a.signs[k], 1, 1), px(a.signs[k], 13, 13), `${k} has a border`);
    assert.notEqual(px(a.awnings[k], 5, 60), px(a.awnings[k], 25, 60), `${k} has two tones`);
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) {
      assert.equal(px(a.awnings[k], x, y), px(a.awnings[k], x, 0));
      assert.equal(px(a.awningsV[k], x, y), px(a.awnings[k], y, x));
    }
  }
});

test("tree and water cells are painted as grass", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024), px = (r, x, y) => at(Math.round(r.u0 * 1024) + x, Math.round(r.v0 * 1024) + y);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) for (const id of [4, 6]) assert.equal(px(a.ground[id], x, y), px(a.ground[2], x, y), `id ${id} pixel ${x},${y}`);
});
