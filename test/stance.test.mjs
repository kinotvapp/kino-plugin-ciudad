import test from "node:test";
import assert from "node:assert/strict";
import { DEPTH, GAP, placed, recoil, sideOf, spotBeside, thrust } from "../game/stance.mjs";

test("placed: 10 to 20 apart left to right, 3 at most up or down", () => {
  assert.deepEqual([GAP, DEPTH], [14, 2]);
  for (const [dx, dy, yes] of [[10, 0, true], [-20, 3, true], [18, -3, true], [9.9, 0, false], [20.1, 0, false], [14, 3.1, false], [0, 18, false]]) assert.equal(placed(dx, dy), yes, `${dx}, ${dy}`);
});

test("sideOf: the sign of dx, the last one when about straight above or below", () => {
  assert.deepEqual([sideOf(6), sideOf(-6), sideOf(5.9, -1), sideOf(-5.9, 1), sideOf(0), sideOf(0, -1), sideOf(-30, 1)], [1, -1, -1, 1, 1, -1, -1]);
});

test("spotBeside: GAP to that side, and hardly up or down", () => {
  const out = {};
  assert.equal(spotBeside(100, 50, 30, 1, out), out);
  assert.deepEqual(out, { x: 114, y: 52 });
  assert.deepEqual(spotBeside(100, 50, -30, -1, out), { x: 86, y: 48 });
  assert.deepEqual(spotBeside(100, 50, 1, -1, out), { x: 86, y: 51 });
});

test("thrust: grows to the contact, holds it 50 ms, comes back", () => {
  assert.deepEqual([-1, 0, 40, 80, 130, 175, 220, 300].map((ms) => thrust(ms, 80, 220)), [0, 0, 0.5, 1, 1, 0.5, 0, 0]);
});

test("recoil: nothing at the contact, all of it 60 ms later, back at the end", () => {
  assert.deepEqual([-1, 0, 30, 60, 130, 200, 300].map((ms) => recoil(ms, 200)), [0, 0, 0.5, 1, 0.5, 0, 0]);
});
