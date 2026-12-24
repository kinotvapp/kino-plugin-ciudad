import test from "node:test";
import assert from "node:assert/strict";
import { createBehind } from "../game/behind.mjs";
import { LEAN_MOST, leanOf } from "../game/kit/td-math.mjs";

const O = { tile: 32, floorH: 32 }, EYE = 676;
// Cells: a house of 1 floor in row 10, columns 10 to 12; a tower of 8 floors in row 20, the same columns.
const floorsAt = (c, r) => (c >= 10 && c <= 12 ? (r === 10 ? 1 : r === 20 ? 8 : 0) : 0);
const of = (rects = []) => createBehind(rects, floorsAt, O);
const at = (cut, x, y, eyeX = x, eyeY = y) => cut(x, y, eyeX, eyeY, EYE);
const X = 368, NORTH = 320, SOUTH = 352; // of the house

test("behind a building south of him he is cut where its roof is drawn, leaning north; in the open, not at all", () => {
  const cut = of(), k = EYE / (EYE - 32), seen = (y) => y + (NORTH - leanOf(32) - y) * k; // the eye over him
  for (const y of [NORTH - 4, NORTH - 12]) assert.ok(Math.abs(at(cut, X, y) - seen(y)) < 1e-9, `${NORTH - y} from its back wall`);
  assert.ok(at(cut, X, NORTH - 4) < NORTH - 4, "against it, over his middle: his legs are not painted on the roof");
  assert.equal(at(cut, X, NORTH - 20), NORTH - 16, "never lower than the foot of his box");
  assert.equal(at(cut, X, NORTH - 32), Infinity, "too far north for it to reach his picture");
  assert.equal(at(cut, 600, NORTH - 4), Infinity);
});

test("a building north of him or beside him never cuts him, wherever the eye is", () => {
  const cut = of();
  for (const eyeY of [0, 360, 500, 900]) assert.equal(at(cut, X, SOUTH + 4, X, eyeY), Infinity, `against its front wall, the eye at ${eyeY}`);
  for (const x of [320 - 12, 416 + 12]) assert.equal(at(cut, x, 340), Infinity, `beside it at ${x}`);
});

test("a roof that leans over him from further south leaves his head", () => {
  const cut = of(), y = 640 - 40; // the tower's north edge 40 south of him: on flat ground it would miss him
  assert.equal(at(cut, X, y - 8), Infinity);
  assert.equal(at(cut, X, y, X, y + 130), y - LEAN_MOST, "the eye south of him, as at the map's north edge");
  assert.equal(at(cut, X, y, X, y - 130), Infinity, "and north of him it leans away");
});

test("yard walls, booths and the awnings on a north face count, by their own height; what is north does not", () => {
  const wall = { x0: 96, y0: 206, x1: 160, y1: 210, z1: 14 }, eaves = { x0: 640, y0: 217, x1: 704, y1: 262, z: 32, h: 14 };
  const cut = of([wall, eaves]);
  assert.equal(at(cut, 128, 200), 204);
  assert.equal(at(cut, 128, 214), Infinity);
  assert.equal(at(cut, 672, 211 - 14), 201, "eaves lean as roofs do");
});
