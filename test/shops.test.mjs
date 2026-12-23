import test from "node:test";
import assert from "node:assert/strict";
import { shopBoxes, pumpCells } from "../game/shops.mjs";

const KINDS = ["tienda", "panaderia", "drogueria", "corrientazo", "banco", "cine", "taller", "gasolinera"];
let place = 0;
const uv = (n) => ({ n, u0: ++place, v0: place + 0.25, u1: place + 0.5, v1: place + 0.75 });
const set = (p) => Object.fromEntries(KINDS.map((k) => [k, uv(p + k)]));
const atlas = { signs: set("s"), awnings: set("h"), awningsV: set("v"), pump: uv("pump"), props: { dark: uv("dark") } };
const O = { tile: 32, floorH: 32 };
const shop = (type, x, y, w, h, faces = "", floors = 1) => ({ type, x, y, w, h, properties: { faces, floors } });
const rect = (b) => [b.x0, b.y0, b.x1, b.y1];

test("awnings: one thin piece per tile on each face, 7 out from the wall; on a south face under the heads of whoever stands there", () => {
  const boxes = shopBoxes([shop("tienda", 64, 64, 96, 64, "nsew")], atlas, O);
  const aw = boxes.filter((b) => b.top !== atlas.signs.tienda);
  assert.equal(aw.length, 3 + 3 + 2 + 2);
  for (const b of aw) assert.deepEqual([b.z0, b.z1], b.y0 === 128 ? [8, 11] : [20, 23]);
  const on = (f) => aw.filter(f).map(rect);
  assert.deepEqual(on((b) => b.y1 === 64), [[64, 57, 96, 64], [96, 57, 128, 64], [128, 57, 160, 64]]);
  assert.deepEqual(on((b) => b.y0 === 128), [[64, 128, 96, 135], [96, 128, 128, 135], [128, 128, 160, 135]]);
  assert.deepEqual(on((b) => b.x1 === 64), [[57, 64, 64, 96], [57, 96, 64, 128]]);
  assert.deepEqual(on((b) => b.x0 === 160), [[160, 64, 167, 96], [160, 96, 167, 128]]);
  // the cloth's first edge, which the wall shades, is at the wall on every face
  const { u0, v0, u1, v1 } = atlas.awnings.tienda, { awningsV: { tienda: across } } = atlas;
  for (const b of aw) {
    if (b.y0 === 128) assert.equal(b.top, atlas.awnings.tienda);
    else if (b.y1 === 64) assert.deepEqual(b.top, { u0, v0: v1, u1, v1: v0 });
    else if (b.x0 === 160) assert.equal(b.top, across);
    else assert.deepEqual(b.top, { u0: across.u1, v0: across.v0, u1: across.u0, v1: across.v1 });
  }
  assert.equal(shopBoxes([shop("banco", 0, 0, 64, 64, "s")], atlas, O).filter((b) => b.top === atlas.awnings.banco).length, 2);
});

test("roof sign: square, centred, inside the building, top at roof + 16, dark sides", () => {
  for (const [w, h, size] of [[160, 128, 52], [32, 96, 24], [96, 48, 40]]) {
    const [s, ...rest] = shopBoxes([shop("banco", 32, 64, w, h, "", 3)], atlas, O);
    assert.equal(rest.length, 0);
    assert.deepEqual(rect(s), [32 + (w - size) / 2, 64 + (h - size) / 2, 32 + (w + size) / 2, 64 + (h + size) / 2]);
    assert.deepEqual([s.z0, s.z1], [96, 112]);
    assert.equal(s.top, atlas.signs.banco);
    assert.equal(s.side, atlas.props.dark);
  }
});

test("pumps: a small box centred on the cell, which becomes solid; other objects are ignored", () => {
  const objects = [{ type: "pump", x: 64, y: 96, w: 32, h: 32, properties: {} }, { type: "spawn", x: 0, y: 0, w: 32, h: 32, properties: {} }];
  const boxes = shopBoxes(objects, atlas, O);
  assert.equal(boxes.length, 1);
  assert.deepEqual([...rect(boxes[0]), boxes[0].z0, boxes[0].z1], [75, 104, 85, 120, 0, 14]);
  assert.equal(boxes[0].top, atlas.pump);
  assert.deepEqual([...pumpCells(objects, 32)], ["2,3"]);
});
