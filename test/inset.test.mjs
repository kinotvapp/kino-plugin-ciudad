import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MOST_FLOORS } from "../game/camera.mjs";
import { capped, createInset, roofDepth, sameWarp, zAt } from "../game/kit/inset.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { UP, buildChunks } from "../game/kit/td-mesh.mjs";

const T = 32;
const make = (rows, o = {}) => createInset({ cols: rows[0].length, rows: rows.length, tile: T, floorH: T,
  floorsAt: (c, r) => (rows[r][c] === "." ? 0 : 1), sameAt: (c, r) => rows[r][c], ...o });

test("the north edge stays, the roof's south edge goes up T: 48 for one floor three cells deep", () => {
  const inset = make(["a", "a", "a", "."]), q = inset.rectAt(0, 0);
  assert.equal(q.T, 48);
  assert.equal(roofDepth(q), 48);
  assert.equal(inset.y(q, 0, T), 0);
  assert.equal(inset.y(q, 96, T), 48);
  assert.equal(inset.y(q, 96, 0), 96);
  assert.equal(inset.y(q, 103, 16), 79); // hung on the south: moved as the wall at its height
});

test("zAt is S backwards, and one to one over the roof", () => {
  const q = createInset({ cols: 1, rows: 5, tile: T, floorH: T, floorsAt: (c, r) => (r < 4 ? 3 : 0), sameAt: () => 1 }).rectAt(0, 0);
  for (const z of [1, 20, 32, 50, 96]) assert.ok(Math.abs(zAt(q, q.S(z)) - z) < 1e-9, `${z}`);
  assert.equal(zAt(q, q.T + 10), 3 * T + 10);
});

test("the mesh keeps true places; how far up each is drawn rides on its shade", () => {
  const uv = { u0: 0, v0: 0, u1: 1, v1: 1 }, floorsAt = (c, r) => (r < 3 ? 1 : 0);
  const mesh = { cols: 1, rows: 4, tile: T, floorH: T, chunk: 16, groundAt: () => null, buildingAt: (c, r) => (floorsAt(c, r) ? { floors: 1, roof: uv, wall: uv, gable: true } : null) };
  const [plain] = buildChunks(mesh), [drawn] = buildChunks({ ...mesh, inset: createInset({ cols: 1, rows: 4, tile: T, floorH: T, floorsAt, sameAt: () => 1 }) });
  const roofFoot = ({ vertices: v }) => { for (let o = 0; o < v.length; o += 6) if (v[o + 1] === 96 && v[o + 2] === T) return { up: Math.floor(v[o + 5] / UP) / 4, y: v[o + 1] }; };
  assert.deepEqual(roofFoot(plain), { up: 0, y: 96 });
  assert.deepEqual(roofFoot(drawn), { up: 48, y: 96 });
});

test("a front deeper than most * D takes the building north; alike lots warp the same", () => {
  const inset = make(["ab", ".."]);
  assert.equal(inset.rectAt(0, 0).T, 48);
  assert.equal(inset.rectAt(0, 0).L, 48 - 0.8 * T);
  assert.ok(sameWarp(inset.rectAt(0, 0), inset.rectAt(1, 0)));
  assert.notEqual(inset.rectAt(0, 0), inset.rectAt(1, 0));
});

const column = (floorsOf, ids, o = {}) => createInset({ cols: 1, rows: ids.length, tile: T, floorH: T, floorsAt: (c, r) => (ids[r] === "." ? 0 : floorsOf[ids[r]]), sameAt: (c, r) => ids[r], ...o });

test("seven floors: every one over the first as high as the next", () => {
  const q = column({ a: 7 }, "a.", { out: Infinity }).rectAt(0, 0);
  for (let f = 1; f < 7; f++) assert.equal(q.S((f + 1) * T) - q.S(f * T), 27);
  assert.equal(q.T, 48 + 6 * 27);
  assert.ok(Math.abs(roofDepth(q) - 0.2 * T) < 1e-9);
});

test("behind one of its height a building starts as high as that one ends, roofs together; behind a tall one a low one still overlaps", () => {
  const inset = column({ a: 7, b: 7, c: 2 }, "cab."), low = inset.rectAt(0, 0), back = inset.rectAt(0, 1), front = inset.rectAt(0, 2);
  assert.equal(back.T, front.L);
  assert.equal(back.L, Math.max(0, back.T - 0.8 * T), "its own roof takes the lift in: it is not handed on from lot to lot");
  assert.equal(inset.y(back, back.y1, 7 * T), inset.y(front, front.y0, 7 * T));
  assert.ok(roofDepth(back) > 0.2 * T - 1e-9);
  assert.ok(inset.y(low, low.y1, 2 * T) >= inset.y(back, back.y0, 7 * T));
});

test("up to 350 and more, the sixth float still tells the shade, the facing and the height", () => {
  for (const up of [0.25, 350, 700.75]) for (const facing of [0, 7, 9, 13]) for (const shade of [1, 0.9, 1.06]) {
    const packed = Math.fround(shade + 8 * facing + UP * 4 * up), got = Math.floor(packed / UP) / 4, sh = packed - 4 * UP * got;
    assert.equal(got, up);
    assert.equal(Math.floor(sh / 8), facing);
    assert.ok(Math.abs(sh - 8 * facing - shade) < 0.02);
  }
});

test("an L is cut into rectangles that cover its cells once", () => {
  const rows = ["a..", "a..", "aaa"], inset = make(rows), rects = new Map();
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    const q = inset.rectAt(c, r);
    assert.equal(!!q, ch === "a");
    if (q) rects.set(q, (rects.get(q) ?? 0) + 1);
  }));
  // a column of three, then the two cells beside its foot
  assert.deepEqual([...rects].map(([q, n]) => [q.y0, q.y1, n]), [[0, 96, 3], [64, 96, 2]]);
});

test("the cap of floors is of what is drawn: the map that places.mjs is given keeps its own", async () => {
  const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const before = JSON.stringify(map.objects), tall = map.objects.filter((o) => o.properties?.floors > MOST_FLOORS);
  const shown = capped(map.objects, MOST_FLOORS);
  assert.ok(tall.length > 0 && shown.every((o) => !(o.properties?.floors > MOST_FLOORS)));
  assert.equal(shown.filter((o, i) => o !== map.objects[i]).length, tall.length, "the rest are the map's own");
  assert.equal(JSON.stringify(map.objects), before);
  assert.ok(tall.some((o) => map.tileAt("buildings", o.x / 32, o.y / 32)?.properties.floors > MOST_FLOORS));
});

test("no building goes more than a cell out of its lot: what is too tall has all its floors lower by the same share", () => {
  const front = column({ a: 2 }, "a.").rectAt(0, 0), whole = column({ a: 2 }, "a.", { out: Infinity }).rectAt(0, 0);
  assert.ok(whole.L > T, "it would hide the pavement and the road");
  assert.ok(Math.abs(front.L - T) < 1e-9);
  assert.ok(Math.abs(front.S(T) / whole.S(T) - front.T / whole.T) < 1e-9);
  const row = column({ a: 2, b: 2, c: 2, d: 2 }, "dcba.");
  for (let r = 0; r < 4; r++) assert.ok(row.rectAt(0, r).L <= T + 1e-9, `lot ${r}`);
  for (let r = 0; r < 3; r++) assert.ok(Math.abs(row.rectAt(0, r).T - row.rectAt(0, r + 1).L) < 1e-9, "their roofs join");
});
