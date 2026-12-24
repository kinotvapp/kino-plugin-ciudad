// The window that opens round Kino (window.mjs): only over a street that a building south of it hides.
import test from "node:test";
import assert from "node:assert/strict";
import { createCovered, createWalled } from "../game/window.mjs";

const T = 32;
// '#' a building; a point is given by its cell.
const city = (...rows) => {
  const covered = createCovered((c, r) => (rows[r]?.[c] === "#" ? 2 : 0), T);
  return (c, r) => ({ ...covered(c * T + 16, r * T + 16) });
};

test("beside a building, with none south of the street, it stays shut", () => {
  assert.equal(city("#...#", "#...#", "#...#")(2, 1).on, false);
});

test("against the back of a building it opens, from its west end to its east one, down to the building", () => {
  assert.deepEqual(city("#...#", ".###.")(2, 0), { on: true, west: T, east: 4 * T, bottom: T });
});

test("at a crossing the nearest building south of any of the whole stretch is the one", () => {
  const at = city("..........", "........##", "..........", "####..####");
  assert.deepEqual(at(5, 0), { on: true, west: -10 * T + 5 * T, east: (5 + 10 + 1) * T, bottom: T });
});

test("inside a building, or with the next one too far south, it stays shut; the object is one, reused", () => {
  assert.equal(city("###", "###")(1, 0).on, false);
  assert.equal(city("...", ...Array(8).fill("..."), "###")(1, 0).on, false);
  const covered = createCovered(() => 0, T);
  assert.equal(covered(0, 0), covered(64, 64));
});

test("who fights against the back of a building is seen; who is in it is not; who comes out shows in the doorway", () => {
  const rows = ["...", "###", "..."], FEET = 14, walled = createWalled((c, r) => (rows[r]?.[c] === "#" ? 2 : 0), T, FEET), at = (y) => walled({ x: T + 16, y });
  assert.equal(at(T - 4), false, "behind it, only their shoes on its lot");
  assert.equal(at(T + 16), true, "within");
  assert.equal(at(2 * T - 4), false, "at its south door, their shoes out");
  assert.equal(at(2 * T + 4), false, "before it");
});
