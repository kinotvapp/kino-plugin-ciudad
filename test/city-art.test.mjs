import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { paintAtlas, isVerticalStreet } from "../game/city-art.mjs";

function fakeCtx() {
  const calls = [];
  const ctx = { calls, canvas: {}, fillStyle: "", strokeStyle: "", lineWidth: 1 };
  for (const n of ["clearRect", "fillRect", "strokeRect", "beginPath", "rect", "fill", "drawImage"]) ctx[n] = (...a) => calls.push([n, ...a]);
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
  const all = [...new Set(a.ground), ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props)]; // 4 and 6 are cell 2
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
  assert.equal(new Set(all.map(index)).size, new Set(all).size); // ground 4 and 6 are cell 2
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

test("a photographed ground takes its cell by (c mod 4, r mod 4); the rest keeps its painted cell", () => {
  const a = paintAtlas(fakeCtx(), 1024, 2048, 2048);
  const px = (q) => [q.u0 * 2048, q.v0 * 2048, q.u1 * 2048, q.v1 * 2048];
  for (const [id, block] of [[0, 0], [1, 1], [2, 2], [4, 2], [5, 3], [6, 2]]) for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const x = block * 256 + (c % 4) * 64 + 4, y = 1792 + (r % 4) * 64 + 4;
    assert.deepEqual(px(a.groundAt(id, c, r)), [x, y, x + 56, y + 56], `id ${id} at ${c},${r}`);
  }
  for (const id of [3, 7]) assert.equal(a.groundAt(id, 5, 6), a.ground[id]);
});

test("the crosswalks and the bus lane copy their asphalt from ground.png's place in the atlas", () => {
  const ctx = fakeCtx();
  paintAtlas(ctx, 1024, 2048, 2048);
  assert.equal(ctx.calls.filter(([n, , x, y, w, h]) => n === "drawImage" && x === 4 && y === 1796 && w === 56 && h === 56).length, 3);
});

// Each gutter pixel is the neighbour cell's art, round the texture's edges too, so there is no seam anywhere.
test("ground.png: four opaque blocks whose gutters go on with the neighbouring art", () => {
  const png = readFileSync(new URL("../game/sprites/ground.png", import.meta.url));
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), idat = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString("latin1", at + 4, at + 8) === "IDAT") idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const rows = inflateSync(Buffer.concat(idat)); // tools/cut_ground.py writes RGBA rows without a filter
  assert.deepEqual([w, h], [1024, 256]);
  const px = (x, y) => rows.readUInt32BE(y * (w * 4 + 1) + 1 + x * 4);
  for (let block = 0; block < 4; block++) {
    // the pixel u, v of the 224 px texture as the art of its own cell has it
    const art = (u, v) => { const [i, j] = [(u + 224) % 224, (v + 224) % 224]; return px(block * 256 + Math.floor(i / 56) * 64 + 4 + (i % 56), Math.floor(j / 56) * 64 + 4 + (j % 56)); };
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const p = px(block * 256 + x, y);
      assert.equal(p & 255, 255);
      assert.equal(p, art(Math.floor(x / 64) * 56 + (x % 64) - 4, Math.floor(y / 64) * 56 + (y % 64) - 4), `block ${block} pixel ${x},${y}`);
    }
  }
});

test("roofs.png: each photographed surface copies its piece into its cell, over the painted ones", () => {
  const ctx = fakeCtx(), photos = {};
  const a = paintAtlas(ctx, 1024, 2048, 2048, photos), png = readFileSync(new URL("../game/sprites/roofs.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [3456, 120]);
  const copies = ctx.calls.filter(([n, img]) => n === "drawImage" && img === photos).map(([, , x, , w, h, dx, dy, dw, dh]) => ({ x, w, h, dx, dy, dw, dh }));
  const into = (q, x, side) => copies.some((c) => c.x === x && c.w === side && c.h === side && c.dx === q.u0 * 2048 && c.dy === q.v0 * 2048 && c.dw === side && c.dh === side);
  assert.ok(into(a.houseRoofs[0], 0, 120) && into(a.houseRoofs[1], 120, 120) && into(a.houseRoofs[2], 240, 120) && into(a.roof[2], 0, 120));
  assert.ok(into(a.covers.cobble, 360, 120) && into(a.colonial.teja, 480, 56) && into(a.court, 536, 56) && into(a.covers.cement, 592, 120));
  assert.ok(into(a.slab, 712, 120) && into(a.civic.roof, 832, 56) && into(a.zinc, 888, 120) && into(a.roof[3], 1008, 120));
  // the walls, after them: the city's four, the barrio's ten, the curtain and the school, then the three small ones
  const walls = [...a.wall, ...a.houseWalls, a.curtain, a.school], small = [a.colonial.wall, a.civic.wallPolice, a.civic.wallWhite];
  for (const [i, q] of walls.entries()) assert.ok(into(q, 1368 + 120 * i, 120), `wall ${i}`);
  for (const [i, q] of small.entries()) assert.ok(into(q, 1368 + 120 * walls.length + 56 * i, 56), `small wall ${i}`);
  assert.equal(copies.length, 33);
  assert.ok(into(a.roof[0], 1128, 120) && into(a.roof[1], 1248, 120));
  // the walls' cells are cleared before their photograph, so that its glass keeps its alpha
  const clears = ctx.calls.filter(([n]) => n === "clearRect");
  assert.equal(clears.length, 19);
  for (const [, x, y] of clears) assert.ok([...walls, ...small].some((q) => q.u0 * 2048 === x && q.v0 * 2048 === y));
  const none = fakeCtx();
  paintAtlas(none, 1024, 2048, 2048);
  assert.ok(!none.calls.some(([n, img]) => n === "drawImage" && img === undefined));
});

// Glass is marked for windows lit at night later: alpha 204, anything opaque 255, nothing below the shader's cut.
test("roofs.png: only the walls have glass, at alpha 204", () => {
  const png = readFileSync(new URL("../game/sprites/roofs.png", import.meta.url)), idat = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString("latin1", at + 4, at + 8) === "IDAT") idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const rows = inflateSync(Buffer.concat(idat)), w = png.readUInt32BE(16);
  const alphas = (x0, side) => { const seen = []; for (let y = 0; y < side; y++) for (let x = x0; x < x0 + side; x++) seen.push(rows[y * (w * 4 + 1) + 1 + x * 4 + 3]); return seen; };
  assert.ok(alphas(0, 120).every((a) => a === 255));
  const curtain = alphas(1368 + 14 * 120, 120), beige = alphas(1368, 120);
  assert.ok(curtain.filter((a) => a === 204).length > curtain.length * 0.8);
  assert.ok(beige.includes(204) && beige.includes(255) && beige.every((a) => a >= 204));
});
