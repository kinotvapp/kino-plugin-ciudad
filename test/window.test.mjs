// The window that opens round Kino (window.mjs): only over a street that a building south of it hides.
import test from "node:test";
import assert from "node:assert/strict";
import { createCovered } from "../game/window.mjs";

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
