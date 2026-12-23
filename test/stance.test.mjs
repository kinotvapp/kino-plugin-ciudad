import test from "node:test";
import assert from "node:assert/strict";
import { DEPTH, GAP, placed, sideOf, spotBeside, thrust } from "../game/stance.mjs";

test("placed: 12 to 24 apart left to right, 6 at most up or down", () => {
  assert.deepEqual([GAP, DEPTH], [18, 4]);
  for (const [dx, dy, yes] of [[12, 0, true], [-24, 6, true], [18, -6, true], [11.9, 0, false], [24.1, 0, false], [18, 6.1, false], [0, 18, false]]) assert.equal(placed(dx, dy), yes, `${dx}, ${dy}`);
});

test("sideOf: the sign of dx, the last one when about straight above or below", () => {
  assert.deepEqual([sideOf(6), sideOf(-6), sideOf(5.9, -1), sideOf(-5.9, 1), sideOf(0), sideOf(0, -1), sideOf(-30, 1)], [1, -1, -1, 1, 1, -1, -1]);
});

test("spotBeside: GAP to that side, and hardly up or down", () => {
  const out = {};
  assert.equal(spotBeside(100, 50, 30, 1, out), out);
  assert.deepEqual(out, { x: 118, y: 54 });
  assert.deepEqual(spotBeside(100, 50, -30, -1, out), { x: 82, y: 46 });
  assert.deepEqual(spotBeside(100, 50, 2, -1, out), { x: 82, y: 52 });
});

test("thrust: grows to the contact, holds it 50 ms, comes back", () => {
  assert.deepEqual([-1, 0, 40, 80, 130, 175, 220, 300].map((ms) => thrust(ms, 80, 220)), [0, 0, 0.5, 1, 1, 0.5, 0, 0]);
});
