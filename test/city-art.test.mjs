import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { paintAtlas, paintNormals, isVerticalStreet, surfaceAt } from "../game/city-art.mjs";
import { MARKS } from "../game/ground.mjs";
import { readPng } from "./png.mjs";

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
  const all = [...new Set(a.ground), ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props)]; // 3 is cell 0, 4 and 6 are cell 2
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

test("shop cells keep their places, inside the atlas, without overlap", () => {
  const a = paintAtlas(fakeCtx(), 1024);
  for (const set of [a.awnings, a.valances, a.cloths]) assert.deepEqual(Object.keys(set), KINDS);
  assert.deepEqual(Object.keys(a.signs), [...KINDS, "super", "iglesia"]); // the sites' have no awning
  const added = [...Object.values(a.signs), ...Object.values(a.awnings)];
  const all = [...a.ground, ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props), ...added];
  const index = (r) => Math.round((r.v0 * 1024 - 4) / 128) * 8 + Math.round((r.u0 * 1024 - 4) / 128);
  for (const r of added) assert.ok(index(r) > 24 && r.u1 <= 1 && r.v1 <= 1);
  assert.equal(new Set(all.map(index)).size, new Set(all).size); // ground 3 is cell 0, 4 and 6 are cell 2
  assert.equal(index(a.signs.tienda), 25, "nothing moved");
});

// An awning is 7 units deep and a cell long: its piece of the cell has that shape, or mipmaps blur the stripes.
test("each sign has its own background; awning stripes run outward from the wall, with folds, at the size they are drawn", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024), px = (r, x, y) => at(Math.round(r.u0 * 1024) + x, Math.round(r.v0 * 1024) + y);
  assert.equal(new Set(KINDS.map((k) => px(a.signs[k], 13, 13))).size, 8);
  const { calls } = (() => { const c = fakeCtx(); c.fillRect = (...r) => c.calls.push([c.fillStyle, ...r]); paintAtlas(c, 1024); return c; })();
  for (const k of KINDS) {
    assert.notEqual(px(a.signs[k], 1, 1), px(a.signs[k], 13, 13), `${k} has a border`);
    const q = a.awnings[k], size = (r) => [(r.u1 - r.u0) * 1024, (r.v1 - r.v0) * 1024].map(Math.round);
    assert.deepEqual([size(q), size(a.valances[k]), size(a.cloths[k])], [[120, 30], [120, 14], [120, 76]]);
    assert.ok(Math.abs(30 / 120 - 7 / 32) < 0.05);
    const x0 = Math.round(q.u0 * 1024), y0 = Math.round(q.v0 * 1024), tones = calls.filter(([c, x, y, w, h]) => c[0] === "#" && w === 20 && h === 120 && y === y0 && x >= x0 && x < x0 + 120);
    assert.equal(tones.length, 6);
    assert.equal(new Set(tones.map(([c]) => c)).size, 2, `${k} has two tones`);
  }
});

test("tree and water cells are painted as grass", () => {
  const { ctx, at } = rasterCtx(1024);
  const a = paintAtlas(ctx, 1024), px = (r, x, y) => at(Math.round(r.u0 * 1024) + x, Math.round(r.v0 * 1024) + y);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) for (const id of [4, 6]) assert.equal(px(a.ground[id], x, y), px(a.ground[2], x, y), `id ${id} pixel ${x},${y}`);
});

const inGround = (q) => [(q.u0 - 1) * 2048, q.v0 * 1024, (q.u1 - 1) * 2048, q.v1 * 1024];
test("a photographed ground takes its cell of the ground's own texture (u over 1), by the place in the map", () => {
  const a = paintAtlas(fakeCtx(), 1024, 2048, 2048);
  for (const [id, block] of [[0, 0], [2, 2], [3, 0], [4, 2], [5, 3], [6, 2]]) for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const x = block * 512 + (c % 4) * 128 + 8, y = (r % 4) * 128 + 8;
    assert.deepEqual(inGround(a.groundAt(id, c, r)), [x, y, x + 112, y + 112], `id ${id} at ${c},${r}`);
    assert.ok(a.groundAt(id, c, r).u0 > 1);
  }
  assert.deepEqual(inGround(a.groundAt(7, 3, 5)), [8 * 128 + 128 + 8, 6 * 128 + 128 + 8, 8 * 128 + 256 - 8, 1024 - 8]);
  assert.equal(surfaceAt("tile", 0, 0), undefined);
});

test("the slabs lie in any order, always the same: nothing comes back every 4 cells", () => {
  const cells = [], at = (c, r) => inGround(surfaceAt("sidewalk", c, r)).join();
  for (let r = 0; r < 40; r++) for (let c = 0; c < 40; c++) cells.push(at(c, r));
  assert.deepEqual(new Set(cells).size, 16);
  for (const q of new Set(cells)) { const [x, y] = q.split(",").map(Number); assert.ok(x > 512 && x < 1024 && y < 512); }
  let same = 0;
  for (let r = 0; r < 36; r++) for (let c = 0; c < 36; c++) same += at(c, r) === at(c + 4, r) ? 1 : 0;
  assert.ok(same < 36 * 36 / 8, `${same} of ${36 * 36} as four cells on`);
  assert.equal(at(7, 9), at(7, 9));
});

// Each gutter pixel is the neighbour cell's art, round the texture's edges too, so there is no seam anywhere.
test("ground.png: opaque surfaces whose gutters go on with the neighbouring art, then the marks", () => {
  const { width, height, px } = readPng(new URL("../tools/sheets/ground.png", import.meta.url));
  assert.deepEqual([width, height], [2048, 1024]);
  const surfaces = [[0, 0, 4], [4, 0, 4], [8, 0, 4], [12, 0, 4], [0, 4, 4], [4, 4, 4], [8, 4, 2], [10, 4, 2], [8, 6, 2], [10, 6, 1], [11, 6, 1], [10, 7, 1], [11, 7, 1]]; // where, in cells, and how many
  for (const [i0, j0, n] of surfaces) {
    const side = n * 112, art = (u, v) => { const [i, j] = [(u + side) % side, (v + side) % side]; return px((i0 + Math.floor(i / 112)) * 128 + 8 + (i % 112), (j0 + Math.floor(j / 112)) * 128 + 8 + (j % 112)); };
    for (let y = 0; y < n * 128; y++) for (let x = 0; x < n * 128; x++) {
      const p = px(i0 * 128 + x, j0 * 128 + y);
      if ((p & 255) !== 255 || p !== art(Math.floor(x / 128) * 112 + (x % 128) - 8, Math.floor(y / 128) * 112 + (y % 128) - 8)) assert.fail(`surface at ${i0},${j0}, pixel ${x},${y}`);
    }
  }
  // the marks: something in each, nothing further than 4 px from one
  const near = new Uint8Array(512 * 512);
  for (const [name, [x, y, w, h]] of Object.entries(MARKS)) {
    let seen = 0;
    for (let j = y - 4; j < y + h + 4; j++) for (let i = x - 4; i < x + w + 4; i++) {
      if (i < 0 || j < 0) continue;
      if (j >= y && j < y + h && i >= x && i < x + w) { seen += px(1536 + i, 512 + j) & 255 ? 1 : 0; assert.equal(near[j * 512 + i] & 2, 0, `${name} lies on another`); near[j * 512 + i] |= 2; }
      near[j * 512 + i] |= 1;
    }
    assert.ok(seen > w * h * 0.02, `${name}: ${seen} px`);
  }
  for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) if (!near[j * 512 + i]) assert.equal(px(1536 + i, 512 + j), 0, `a stray pixel at ${i},${j}`);
});

test("the tool and the game agree on where the marks are", () => {
  const tool = readFileSync(new URL("../tools/ground_marks.py", import.meta.url), "utf8"), table = tool.slice(tool.indexOf("MARKS = {"), tool.indexOf("}", tool.indexOf("MARKS = {")));
  assert.deepEqual(Object.fromEntries([...table.matchAll(/"(\w+)": \((\d+), (\d+), (\d+), (\d+)\)/g)].map(([, k, ...n]) => [k, n.map(Number)])), MARKS);
});

test("roofs.png: each photographed surface copies its piece into its cell, over the painted ones", () => {
  const ctx = fakeCtx(), photos = {};
  const a = paintAtlas(ctx, 1024, 2048, 2048, photos), png = readFileSync(new URL("../tools/sheets/roofs.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [8856, 120]);
  const copies = ctx.calls.filter(([n, img]) => n === "drawImage" && img === photos).map(([, , x, y, w, h, dx, dy, dw, dh]) => ({ x, y, w, h, dx, dy, dw, dh }));
  const into = (q, x, side) => copies.some((c) => c.x === x && c.w === side && c.h === side && c.dx === q.u0 * 2048 && c.dy === q.v0 * 2048 && c.dw === side && c.dh === side);
  assert.ok(into(a.houseRoofs[0], 0, 120) && into(a.houseRoofs[1], 120, 120) && into(a.houseRoofs[2], 240, 120) && into(a.roof[2], 0, 120));
  assert.ok(into(a.covers.cobble, 360, 120) && into(a.colonial.teja, 480, 56) && into(a.court, 536, 56) && into(a.covers.cement, 592, 120));
  assert.ok(into(a.slab, 712, 120) && into(a.civic.roof, 832, 56) && into(a.zinc, 888, 120) && into(a.roof[3], 1008, 120));
  // the owner's things: doors, gate, brick (under its concrete coping), boards, steps and the canvas over every cloth
  assert.ok(into(a.door, 1368, 120) && into(a.garage, 1488, 120) && into(a.planks, 1728, 120) && into(a.planksV, 1848, 120) && into(a.covers.stairs, 1968, 120));
  assert.ok(into(a.fence, 592, 120) && copies.some((c) => c.x === 1608 && c.dy === a.coping.v0 * 2048 + 16 && c.dh === 104));
  assert.deepEqual([2088, 2208].map((x) => copies.filter((c) => c.x === x && c.dw === 120 && c.dh === 120).length), [8, 0], "the canvas turned is not drawn: no awning is on a side");
  // the walls, after them: the city's four, the barrio's ten, the curtain and the school, then the three small ones
  const walls = [...a.wall, ...a.houseWalls, a.curtain, a.school], small = [a.colonial.wall, a.civic.wallPolice, a.civic.wallWhite];
  for (const [i, q] of walls.entries()) assert.ok(into(q, 2328 + 120 * i, 120), `wall ${i}`);
  for (const [i, q] of small.entries()) assert.ok(into(q, 2328 + 120 * walls.length + 56 * i, 56), `small wall ${i}`);
  // then the facades: the city's eleven, and the barrio's six in eight colours, half as tall and two to a column
  const city = Object.values(a.facade.city), house = Object.values(a.facade.house).flat();
  assert.deepEqual([city.length, house.length], [11, 48]);
  for (const [i, q] of city.entries()) assert.ok(into(q, 4416 + 120 * i, 120), `city facade ${i}`);
  for (const [i, q] of house.entries()) assert.ok(copies.some((c) => c.x === 5736 + 120 * (i >> 1) && c.y === (i % 2) * 56 && c.h === 56 && c.dx === q.u0 * 2048 && c.dy === q.v0 * 2048 && c.dw === 120 && c.dh === 56), `house facade ${i}`);
  // and the owner's two signs, the last
  assert.ok(into(a.signs.super, 8616, 120) && into(a.signs.iglesia, 8736, 120));
  assert.equal(copies.length, 48 + 59 + 2);
  assert.ok(into(a.roof[0], 1128, 120) && into(a.roof[1], 1248, 120));
  // the walls' cells are cleared before their photograph, so that its glass keeps its alpha
  const clears = ctx.calls.filter(([n]) => n === "clearRect");
  assert.equal(clears.length, 19 + 59);
  for (const [, x, y] of clears) assert.ok([...walls, ...small, ...city, ...house].some((q) => q.u0 * 2048 === x && q.v0 * 2048 === y));
  const none = fakeCtx();
  paintAtlas(none, 1024, 2048, 2048);
  assert.ok(!none.calls.some(([n, img]) => n === "drawImage" && img === undefined));
});

// Glass is marked for windows lit at night later: alpha 204, anything opaque 255, nothing below the shader's cut.
test("roofs.png: only the walls have glass, at alpha 204", () => {
  const png = readFileSync(new URL("../tools/sheets/roofs.png", import.meta.url)), idat = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString("latin1", at + 4, at + 8) === "IDAT") idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const rows = inflateSync(Buffer.concat(idat)), w = png.readUInt32BE(16);
  const alphas = (x0, side) => { const seen = []; for (let y = 0; y < side; y++) for (let x = x0; x < x0 + side; x++) seen.push(rows[y * (w * 4 + 1) + 1 + x * 4 + 3]); return seen; };
  assert.ok(alphas(0, 120).every((a) => a === 255));
  const curtain = alphas(2328 + 14 * 120, 120), beige = alphas(2328, 120);
  // the canvas is shade only, see-through where the cloth is lit; the other things are opaque
  for (let x = 1368; x < 2088; x += 120) assert.ok(alphas(x, 120).every((a) => a === 255), `piece ${x}`);
  for (const x of [2088, 2208]) assert.ok(alphas(x, 120).every((a) => a <= 128) && alphas(x, 120).some((a) => a > 30), `canvas ${x}`);
  assert.ok(curtain.filter((a) => a === 204).length > curtain.length * 0.8);
  assert.ok(beige.includes(204) && beige.includes(255) && beige.every((a) => a >= 204));
});

test("paintNormals lays the same photographs on the same cells as paintAtlas, flat everywhere else", () => {
  const photos = {}, log = () => {
    const ctx = fakeCtx(), inks = new Set();
    ctx.fillRect = () => inks.add(ctx.fillStyle);
    return { ctx, inks, copies: () => ctx.calls.filter(([n, img]) => n === "drawImage" && img === photos).map(([, , ...at]) => at) };
  };
  const albedo = log(), normal = log();
  paintAtlas(albedo.ctx, 1024, 2048, 2048, photos);
  paintNormals(normal.ctx, 1024, 2048, 2048, photos);
  assert.deepEqual(normal.copies(), albedo.copies());
  const sliced = log(), cells = [];
  paintNormals(sliced.ctx, 1024, 2048, 2048, photos, cells);
  assert.equal(sliced.copies().length, 0, "nothing painted yet");
  cells.forEach((cell) => cell());
  assert.deepEqual(sliced.copies(), normal.copies());
  assert.equal(normal.copies().length, 48 + 59 + 2); // the facades and the signs too
  assert.deepEqual([...normal.inks], ["rgb(128,128,0)"]);
});

// The city's facades take the atlas's last rows, which props.png (drawn at y 1024) must leave empty; the barrio's, the rows the
// street plates stop above. None lies on another, nor on a cell of before, gutters included.
test("the facades' cells are inside the atlas and clear of everything else", () => {
  const a = paintAtlas(fakeCtx(), 1024, 2048, 2048);
  const box = (q) => [q.u0 * 2048 - 4, q.v0 * 2048 - 4, q.u1 * 2048 + 4, q.v1 * 2048 + 4];
  const facades = [...Object.values(a.facade.city), ...Object.values(a.facade.house).flat()].map(box);
  const others = [...a.houseWalls, ...a.houseRoofs, ...a.wall, a.curtain, a.school, a.door, a.garage, a.fence, a.zinc, a.planks, a.civic.roof, a.colonial.wall, a.colonial.bloom, ...Object.values(a.civic.signs)].map(box);
  for (const [i, p] of facades.entries()) {
    assert.ok(p[0] >= 0 && p[1] >= 0 && p[2] <= 2048 && p[3] <= 2048);
    for (const q of [...facades.slice(i + 1), ...others]) assert.ok(p[2] <= q[0] || q[2] <= p[0] || p[3] <= q[1] || q[3] <= p[1], `facade ${i}`);
  }
  const props = readPng(new URL("../tools/sheets/props.png", import.meta.url)), top = Math.min(...Object.values(a.facade.city).map((q) => q.v0 * 2048)) - 4 - 1024;
  for (let y = top; y < props.height; y++) for (let x = 0; x < props.width; x++) if (props.px(x, y) & 255) assert.fail(`props.png reaches ${x},${y}`);
});
