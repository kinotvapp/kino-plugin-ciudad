import test from "node:test";
import assert from "node:assert/strict";
import { BODY, DEPTH, GAP, placed, recoil, sideOf, spotBeside, thrust } from "../game/stance.mjs";

test("placed: 9 to 18 apart left to right, 2.7 at most up or down (a body 0.9 of 32)", () => {
  assert.deepEqual([BODY, +GAP.toFixed(6), DEPTH], [0.9, 12.6, 1.8]);
  for (const [dx, dy, yes] of [[9.01, 0, true], [-17.9, 2.69, true], [16, -2.69, true], [8.9, 0, false], [18.1, 0, false], [12.6, 2.8, false], [0, 16, false]]) assert.equal(placed(dx, dy), yes, `${dx}, ${dy}`);
});

test("sideOf: the sign of dx, the last one when about straight above or below", () => {
  assert.deepEqual([sideOf(5.5), sideOf(-5.5), sideOf(5.3, -1), sideOf(-5.3, 1), sideOf(0), sideOf(0, -1), sideOf(-30, 1)], [1, -1, -1, 1, 1, -1, -1]);
});

test("spotBeside: GAP to that side, and hardly up or down", () => {
  const out = {};
  assert.equal(spotBeside(100, 50, 30, 1, out), out);
  assert.deepEqual(out, { x: 100 + GAP, y: 50 + DEPTH });
  assert.deepEqual(spotBeside(100, 50, -30, -1, out), { x: 100 - GAP, y: 50 - DEPTH });
  assert.deepEqual(spotBeside(100, 50, 1, -1, out), { x: 100 - GAP, y: 51 });
});

test("thrust: grows to the contact, holds it 50 ms, comes back", () => {
  assert.deepEqual([-1, 0, 40, 80, 130, 175, 220, 300].map((ms) => thrust(ms, 80, 220)), [0, 0, 0.5, 1, 1, 0.5, 0, 0]);
});

test("recoil: nothing at the contact, all of it 60 ms later, back at the end", () => {
  assert.deepEqual([-1, 0, 30, 60, 130, 200, 300].map((ms) => recoil(ms, 200)), [0, 0, 0.5, 1, 0.5, 0, 0]);
});
