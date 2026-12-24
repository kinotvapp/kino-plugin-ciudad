import test from "node:test";
import assert from "node:assert/strict";
import { createInset } from "../game/kit/inset.mjs";
import { shopBoxes, frontSigns, pumpCells } from "../game/shops.mjs";

const KINDS = ["tienda", "panaderia", "drogueria", "corrientazo", "banco", "cine", "taller", "gasolinera"];
let place = 0;
const uv = (n) => ({ n, u0: ++place, v0: place + 0.25, u1: place + 0.5, v1: place + 0.75 });
const set = (p) => Object.fromEntries(KINDS.map((k) => [k, uv(p + k)]));
const atlas = { signs: set("s"), awnings: set("h"), props: { dark: uv("dark") } };
const O = { tile: 32, floorH: 32 };
const shop = (type, x, y, w, h, faces = "", floors = 1) => ({ type, x, y, w, h, properties: { faces, floors } });
const rect = (b) => [b.x0, b.y0, b.x1, b.y1];

test("awnings: over the south front alone, one thin piece per tile, 7 out from the wall, over the door", () => {
  const boxes = shopBoxes([shop("tienda", 64, 64, 96, 64, "nsew")], atlas, O);
  const aw = boxes.filter((b) => b.top !== atlas.signs.tienda);
  assert.deepEqual(aw.map(rect), [[64, 128, 96, 135], [96, 128, 128, 135], [128, 128, 160, 135]]);
  for (const b of aw) assert.deepEqual([b.z0, b.z1, b.top], [24, 27, atlas.awnings.tienda]);
  assert.equal(shopBoxes([shop("banco", 0, 0, 64, 64, "s")], atlas, O).filter((b) => b.top === atlas.awnings.banco).length, 2);
  assert.equal(shopBoxes([shop("banco", 0, 0, 64, 64, "new")], atlas, O).filter((b) => b.top === atlas.awnings.banco).length, 0);
});

test("a front free to the ground takes the sign, under an awning whatever the faces say, and the roof has none", () => {
  const boxes = shopBoxes([shop("banco", 0, 0, 64, 64, "n")], atlas, { ...O, facade: () => true });
  assert.deepEqual(boxes.map((b) => b.top), [atlas.awnings.banco, atlas.awnings.banco]);
});

test("the sign on a front: its frame and its picture, square on screen over the awning; none where a house stands against it", () => {
  const made = (floors) => frontSigns(atlas, { ...O, inset: createInset({ cols: 3, rows: 4, tile: 32, floorH: 32, floorsAt: floors, sameAt: (c, r) => r }), person: 28 });
  const free = made((c, r) => (r === 1 ? 1 : 0)), o = { x: 0, y: 32, w: 96, h: 32 };
  assert.equal(free(o, atlas.signs.banco, true), true);
  assert.equal(free.decals.length, 2);
  const [frame, sign] = free.decals;
  for (const d of free.decals) assert.ok(d.placed && d.quad.every((p) => p[1] === 64.5), "on the wall, its true place");
  assert.deepEqual([sign.quad[1][0] - sign.quad[0][0], sign.up[0] - sign.up[2]], [28, 28], "square");
  assert.ok(sign.up[2] > 0 && frame.up[0] > sign.up[0], "lifted, its frame round it");
  assert.ok(frame.z - sign.z < 0.7 * 1.5, "and behind it: at the same height of the screen it is half a unit lower");
  const shut = made((c, r) => (r === 1 || r === 2 ? 1 : 0));
  assert.equal(shut(o, atlas.signs.banco, true), false);
  assert.deepEqual(shut.decals, []);
});

test("roof sign: square, centred, inside the building, top at roof + 16, dark sides", () => {
  for (const [w, h, size] of [[160, 128, 52], [32, 96, 24], [96, 48, 40]]) {
    const [s, ...rest] = shopBoxes([shop("banco", 32, 64, w, h, "", 3)], atlas, O);
    assert.equal(rest.length, 0);
    assert.deepEqual(rect(s), [32 + (w - size) / 2, 64 + (h - size) / 2, 32 + (w + size) / 2, 64 + (h + size) / 2]);
    assert.deepEqual([s.z0, s.z1], [96, 112]);
    assert.equal(s.top, atlas.signs.banco);
    assert.equal(s.side, atlas.props.dark);
    assert.equal(s.rigid, true, "not squashed with the roof");
  }
});

test("pumps: no box, a prop stands there (houses.mjs); their cell is solid; other objects are ignored", () => {
  const objects = [{ type: "pump", x: 64, y: 96, w: 32, h: 32, properties: {} }, { type: "spawn", x: 0, y: 0, w: 32, h: 32, properties: {} }];
  assert.deepEqual(shopBoxes(objects, atlas, O), []);
  assert.deepEqual([...pumpCells(objects, 32)], ["2,3"]);
});
