import test from "node:test";
import assert from "node:assert/strict";
import { createBehind } from "../game/behind.mjs";
import { Z_WALK } from "../game/camera.mjs";
import { SEEN_HIGH } from "../game/kit/td-math.mjs";

const O = { tile: 32, floorH: 32 };
// Cells: a house of 1 floor in row 10, columns 10 to 12; a tower of 8 floors in row 20, the same columns.
const floorsAt = (c, r) => (c >= 10 && c <= 12 ? (r === 10 ? 1 : r === 20 ? 8 : 0) : 0);
const of = (rects = []) => createBehind(rects, floorsAt, O);
const at = (cut, x, y, eyeX = x, eyeY = y) => cut(x, y, eyeX, eyeY, Z_WALK);
const X = 368, NORTH = 320, SOUTH = 352; // of the house

test("just behind a building south of him his legs are hidden from the foot of his box down; in the open, not at all", () => {
  const cut = of();
  for (const y of [NORTH - 8, NORTH - 12, NORTH - 14]) assert.equal(at(cut, X, y), y + 4, `${NORTH - y} from its back wall`);
  const y = NORTH - 3, k = Z_WALK / (Z_WALK - SEEN_HIGH);
  assert.ok(Math.abs(at(cut, X, y) - (y + 3 * k)) < 1e-9, "against it, where its back wall is seen");
  assert.equal(at(cut, X, NORTH - 20), Infinity, "too far north for it to reach his picture");
  assert.equal(at(cut, 600, NORTH - 4), Infinity);
});

test("a building north of him or beside him never cuts him, wherever the eye is", () => {
  const cut = of();
  for (const eyeY of [0, 360, 500, 900]) assert.equal(at(cut, X, SOUTH + 4, X, eyeY), Infinity, `against its front wall, the eye at ${eyeY}`);
  for (const x of [320 - 12, 416 + 12]) assert.equal(at(cut, x, 340), Infinity, `beside it at ${x}`);
});

test("a tower is seen over him no further than a house: one further south never reaches him", () => {
  const cut = of(), y = 640 - 40; // the tower's north edge 40 south of him
  for (const eyeY of [y - 130, y, y + 130, y + 400]) assert.equal(at(cut, X, y, X, eyeY), Infinity, `the eye at ${eyeY}`);
  for (const d of [3, 12, 20]) assert.equal(at(cut, X, 640 - d), at(cut, X, NORTH - d) + (640 - NORTH), `${d} from it as from the house`);
});

test("yard walls, booths and roofs that are not tiles count; what is north does not", () => {
  const wall = { x0: 96, y0: 206, x1: 160, y1: 210, z1: 14 }, eaves = { x0: 640, y0: 217, x1: 704, y1: 262, z: 32, h: 14 };
  const cut = of([wall, eaves]);
  assert.equal(at(cut, 128, 200), 204);
  assert.equal(at(cut, 128, 214), Infinity);
  assert.equal(at(cut, 672, 205), 209);
  assert.equal(at(cut, 672, 197), Infinity);
});
