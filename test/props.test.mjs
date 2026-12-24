import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { PROPS } from "../game/props.mjs";

// id: variants, size in world units, axis the size refers to
// the lamps, foot to top: taller than their box, in cells of 128 x 256 over the ground textures' place
const TALL = { lamp: 70, streetlamp: 96, lantern: 64, streetlantern: 64 };
const PLAN = {
  tree: [3, 64, "w"], "tree-small": [3, 44, "w"], bush: [12, 26, "w"], pot: [1, 14, "w"], clothesline: [3, 46, "w"],
  tank: [2, 22, "w"], doghouse: [3, 22, "w"], table: [2, 34, "w"], bin: [2, 14, "w"], bench: [1, 30, "w"],
  bike: [3, 24, "w"], slide: [1, 48, "h"], swing: [1, 50, "w"], goal: [1, 56, "w"],
  fountain: [3, 72, "w"], statue: [2, 44, "w"], cart: [3, 34, "w"], parasol: [3, 46, "w"], pigeons: [1, 24, "w"],
  gym: [2, 24, "w"], mixer: [1, 42, "w"], lettuce: [2, 11, "w"], "goal-back": [1, 56, "w"], dog: [3, 18, "w"],
  cat: [3, 11, "w"], moto: [3, 25, "h"], ball: [1, 7, "w"], lamp: [1, 44, "h"], car: [5, 48, "h"],
  pine: [2, 50, "w"], palm: [1, 52, "w"], mailbox: [3, 14, "w"], grill: [1, 18, "w"], pool: [1, 92, "w"],
  bridge: [1, 96, "w"], duck: [3, 18, "w"], rock: [2, 30, "w"],
  pole: [1, 30, "w"], tyres: [1, 16, "w"], dish: [1, 16, "w"], hen: [3, 15, "w"], recycler: [1, 32, "w"], stew: [1, 22, "w"],
  sofa: [3, 30, "w"], basin: [1, 28, "w"],
  shelter: [1, 72, "w"], "stop-sign": [3, 15, "w"], "taxi-sign": [1, 15, "w"], "shelter-wood": [1, 60, "w"],
  "route-map": [1, 28, "w"], "taxi-booth": [1, 44, "w"],
  "fountain-stone": [1, 60, "w"], lantern: [1, 13, "w"], well: [1, 30, "w"], "cafe-table": [1, 32, "w"], crafts: [1, 38, "w"],
  geraniums: [3, 20, "w"], bell: [1, 34, "w"], easel: [1, 28, "w"],
  patrol: [1, 48, "h"], "patrol-moto": [1, 25, "h"],
  airliner: [2, 250, "h"], "airliner-mid": [1, 200, "h"], "light-plane": [2, 78, "w"], "fire-engine": [1, 66, "h"],
  luggage: [1, 74, "h"], stairs: [1, 48, "h"],
  stall: [8, 37, "w"], streetlamp: [2, 44, "h"], streetlantern: [1, 13, "w"], sign: [1, 10.8, "w"],
  pump: [1, 13.4, "w"], flag: [2, 60, "h"], aircon: [1, 9, "w"], skylight: [1, 12, "w"], yagi: [1, 17, "w"],
};
const png = readFileSync(new URL("../tools/sheets/props.png", import.meta.url));
const W = png.readUInt32BE(16), H = png.readUInt32BE(20);
const cells = Object.values(PROPS).flatMap((p) => p.cells);

test("PNG is 2048 wide and a multiple of 128 up to 1024 high", () => {
  assert.equal(W, 2048);
  assert.ok(H % 128 === 0 && H > 0 && H <= 1024, `height ${H}`);
});

test("all ids, variant counts and sizes from the plan", () => {
  assert.deepEqual(Object.keys(PROPS).sort(), Object.keys(PLAN).sort());
  for (const [id, [variants, size, axis]] of Object.entries(PLAN)) {
    const p = PROPS[id];
    assert.equal(p.cells.length, variants, id);
    assert.equal(p[axis], size, id);
    const [l, r] = p.wide ?? [0, 0], drawn = p.w + l + r;
    if (id in TALL) assert.ok(Math.abs(p.h + p.rise - TALL[id]) < 1e-9, `${id} foot to top`);
    for (const c of p.cells) assert.ok(Math.abs((c.u1 - c.u0) * (p.h + (p.rise ?? 0)) / drawn - (c.v1 - c.v0)) <= 1, `${id} aspect`); // to the pixel
  }
});

test("uv boxes are inside the PNG and their own cell's 4 px gutter, without overlap", () => {
  const used = new Set(), seen = new Set(); // quarters of a cell, 64 px
  let blocks = 0;
  for (const [id, p] of Object.entries(PROPS)) for (const c of p.cells) {
    if (seen.has(`${c.u0},${c.v0}`)) { assert.equal(id, "streetlantern"); continue; } // the lantern's own
    seen.add(`${c.u0},${c.v0}`);
    if (id in TALL) {
      const x = Math.floor(c.u0 / 128);
      assert.ok(c.u0 >= x * 128 + 4 && c.u1 <= x * 128 + 124 && c.v0 >= 644 && c.v1 <= 892, JSON.stringify(c));
      for (let i = 0; i < 8; i++) used.add(`${x * 2 + (i % 2)},${10 + Math.floor(i / 2)}`);
      blocks += 8;
      continue;
    }
    // the big planes take 2x2 cells, small props a quarter of one unless they are thin
    const n = id === "airliner" || id === "airliner-mid" ? 4 : Math.max(p.w, p.h) <= 35 && !["bike", "pump", "yagi"].includes(id) ? 1 : 2, s = n * 64;
    assert.ok(c.u0 >= 0 && c.v0 >= 0 && c.u0 < c.u1 && c.v0 < c.v1 && c.u1 <= W && c.v1 <= H, JSON.stringify(c));
    const x = Math.floor(c.u0 / s), y = Math.floor(c.v0 / s);
    assert.ok(c.u0 >= x * s + 4 && c.v0 >= y * s + 4 && c.u1 <= x * s + s - 4 && c.v1 <= y * s + s - 4, JSON.stringify(c));
    for (let i = 0; i < n * n; i++) used.add(`${x * n + (i % n)},${y * n + Math.floor(i / n)}`);
    blocks += n * n;
  }
  assert.equal(used.size, blocks, "one art per block");
  for (const c of cells) assert.ok(Math.max(c.u1 - c.u0, c.v1 - c.v0) >= 56, `too small ${JSON.stringify(c)}`);
});

test("the garden, ladera, transit, colonial, patrol, airport, stall and street lamp ids sit in the second half, all the older ones in the first", () => {
  const second = ["pine", "palm", "mailbox", "grill", "pool", "bridge", "duck", "rock",
    "pole", "tyres", "dish", "hen", "recycler", "stew", "sofa", "basin",
    "shelter", "stop-sign", "taxi-sign", "shelter-wood", "route-map", "taxi-booth",
    "fountain-stone", "well", "cafe-table", "crafts", "geraniums", "bell", "easel", "patrol", "patrol-moto",
    "airliner", "airliner-mid", "light-plane", "fire-engine", "luggage", "stairs", "stall", "sign",
    "pump", "flag", "aircon", "skylight", "yagi"];
  for (const [id, p] of Object.entries(PROPS)) for (const c of p.cells) assert.equal(c.u0 >= 1024, second.includes(id), id); // the lamps: see TALL
});

test("the lamp's solid is the post base only, right of centre", () => {
  const { w, h, solid } = PROPS.lamp;
  assert.ok(solid.dx > 0 && solid.w < w / 2 && solid.h < h / 4);
});

test("the street lamp stands in the lamp's box, both ways", () => {
  assert.deepEqual([PROPS.streetlamp.w, PROPS.streetlamp.h], [PROPS.lamp.w, PROPS.lamp.h]);
  const [a, b] = PROPS.streetlamp.cells.map((q) => [q.u1 - q.u0, q.v1 - q.v0]);
  assert.deepEqual(a, b);
});

test("the flag's two drawings are one mast, pixel for pixel, and two cloths", () => {
  const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33))), [a, b] = PROPS.flag.cells, w = a.u1 - a.u0;
  assert.deepEqual([b.u1 - b.u0, b.v1 - b.v0], [w, a.v1 - a.v0]);
  const part = (c, y, x0, x1) => rows.subarray((c.v0 + y) * (W * 4 + 1) + 1 + (c.u0 + x0) * 4, (c.v0 + y) * (W * 4 + 1) + 1 + (c.u0 + x1) * 4);
  const mid = w >> 1, lines = [...Array(a.v1 - a.v0).keys()];
  for (const y of lines) assert.ok(part(a, y, 0, mid + 2).equals(part(b, y, 0, mid + 2)), `mast, row ${y}`);
  assert.ok(lines.some((y) => !part(a, y, mid, w).equals(part(b, y, mid, w))), "the cloth differs");
});

test("the pole's solid is the post base only, left of centre", () => {
  const { w, h, solid } = PROPS.pole;
  assert.ok(solid.dx < 0 && solid.dx + solid.w < w / 4 && solid.w < w / 4 && solid.h < h / 4);
});

test("the sign and lantern posts' solid is the post base only", () => {
  for (const id of ["stop-sign", "taxi-sign", "lantern"]) {
    const { h, solid } = PROPS[id];
    assert.deepEqual([solid.dx, solid.w, solid.h, solid.dy + solid.h], [-2.5, 5, 4, h / 2], id);
  }
});

test("planes block along the fuselage only", () => {
  for (const id of ["airliner", "airliner-mid", "light-plane"]) {
    const { w, h, solid } = PROPS[id];
    assert.ok(Math.abs(solid.w / w - 0.24) < 0.01 && Math.abs(solid.dx + solid.w / 2) < 0.02 && solid.h === h, id);
  }
});

test("solids sit inside the art box, only where the plan has one", () => {
  const none = ["bush", "pot", "clothesline", "bike", "swing", "goal", "pigeons", "lettuce", "goal-back", "dog", "cat", "ball", "bridge", "duck", "dish", "hen", "shelter", "shelter-wood", "geraniums", "streetlamp", "streetlantern", "sign", "pump", "flag", "aircon", "skylight", "yagi"];
  for (const [id, { w, h, solid }] of Object.entries(PROPS)) {
    if (none.includes(id)) { assert.equal(solid, null, id); continue; }
    assert.ok(solid.w > 0 && solid.h > 0, id);
    assert.ok(solid.dx >= -w / 2 && solid.dy >= -h / 2 && solid.dx + solid.w <= w / 2 + 1e-9 && solid.dy + solid.h <= h / 2 + 1e-9, id);
  }
});

test("a stall's solid is the cart at the bottom, small enough for one map cell", () => {
  const { h, solid } = PROPS.stall;
  assert.ok(solid.w <= 30 && solid.h <= 20 && solid.dy > 0 && Math.abs(solid.dy + solid.h - h / 2) < 0.02);
});

test("patrol car and bike block like the car and the bike", () => {
  for (const id of ["patrol", "patrol-moto"]) assert.deepEqual(PROPS[id].solid, { dx: -PROPS[id].w / 2, dy: -PROPS[id].h / 2, w: PROPS[id].w, h: PROPS[id].h }, id);
});

test("the ground textures' place in the city atlas stays empty", () => {
  for (const [id, p] of Object.entries(PROPS)) for (const c of p.cells) assert.ok(c.u0 >= 1024 || c.v1 <= 768 || id in TALL && c.u0 >= 512 && c.v1 <= 896, JSON.stringify(c));
});

test("the fountain's basin keeps its pixels in the three drawings, only the water moves", () => {
  // png_bytes writes one IDAT of unfiltered RGBA rows
  const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  const row = (c, y) => rows.subarray((c.v0 + y) * (W * 4 + 1) + 1 + c.u0 * 4, (c.v0 + y) * (W * 4 + 1) + 1 + c.u1 * 4);
  const [a, ...others] = PROPS.fountain.cells, height = a.v1 - a.v0;
  for (const b of others) {
    assert.deepEqual([b.u1 - b.u0, b.v1 - b.v0], [a.u1 - a.u0, height]);
    for (let y = Math.round(height * 0.82); y < height; y++) assert.ok(row(a, y).equals(row(b, y)), `front wall, row ${y}`);
    assert.ok([...Array(height).keys()].some((y) => !row(a, y).equals(row(b, y))), "the water differs");
  }
});
