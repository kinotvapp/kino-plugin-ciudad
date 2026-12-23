import test from "node:test";
import assert from "node:assert/strict";
import { partsOf, newParts } from "../game/parts.mjs";
import { POSE } from "../game/citizens.mjs";

// A fake of looks.mjs: look 0 in parts (legs from piece 0, torso from 61, head from 122), look 1 a woman. Piece i is at
// x = i, 40 x 30, its top left at (30, 20) in the cell; a head's piece is the pose's number mod 5.
const PIECES = 183;
const TABLES = {
  PARTS: Int16Array.from({ length: PIECES * 6 }, (_, k) => [Math.floor(k / 6), 500, 40, 30, 30, 20][k % 6]),
  HEAD_PIECE: Array.from({ length: 61 }, (_, pose) => pose % 5),
  HEAD_AT: Array.from({ length: 122 }, (_, k) => (k % 2 ? -(k >> 1) : k >> 1) % 7), // x: pose % 7, y: -(pose % 7)
  WEAR: [[0, 61, 122], null],
};
const who = (more = {}) => ({ look: 0, dir: 0, pose: POSE.NONE, phase: 0, gait: -1, ...more });
const of = (p, onDuty = false) => partsOf(p, onDuty, newParts(), TABLES);
const pieces = (got) => got.layers.map((l) => l.x);

test("the pose number: walking d*8 + step, standing 40 + d, fighting 45 + d*3 + k, down 60; a kick is a punch", () => {
  assert.equal(of(who({ dir: 2, gait: 5 })).pose, 21);
  assert.equal(of(who({ dir: 6, gait: 0 })).pose, 16, "dir 6 is view e, mirrored");
  assert.equal(of(who({ dir: 3 })).pose, 43);
  assert.equal(of(who({ dir: 1, pose: POSE.GUARD, gait: 3 })).pose, 48);
  assert.equal(of(who({ dir: 4, pose: POSE.PUNCH })).pose, 58);
  assert.equal(of(who({ dir: 4, pose: POSE.KICK })).pose, 58);
  assert.equal(of(who({ dir: 7, pose: POSE.HURT })).pose, 50, "dir 7 is view se");
  assert.equal(of(who({ dir: 3, pose: POSE.DOWN })).pose, 60);
});

test("nobody in parts on duty, without a WEAR entry, or while looks.mjs has none", () => {
  assert.equal(of(who(), true), null);
  assert.equal(of(who({ look: 1 })), null);
  assert.equal(partsOf(who(), false, newParts(), {}), null);
});

test("layers: legs, torso, head; the torso last for fists before the face, seen from the front", () => {
  // standing, dir d: pose 40 + d; legs = pose, torso = 61 + pose, head = 122 + pose % 5
  for (const d of [0, 1, 2, 3, 4]) assert.deepEqual(pieces(of(who({ dir: d }))), [40 + d, 101 + d, 122 + (40 + d) % 5]);
  assert.deepEqual(pieces(of(who({ dir: 4, pose: POSE.DOWN }))), [60, 121, 122]);
  for (const [pose, k] of [[POSE.GUARD, 0], [POSE.PUNCH, 1], [POSE.KICK, 1], [POSE.HURT, 2]]) for (const d of [0, 2, 3, 4]) {
    const n = 45 + d * 3 + k, torso = 61 + n, head = 122 + n % 5;
    assert.deepEqual(pieces(of(who({ dir: d, pose }))), d < 3 && k < 2 ? [n, head, torso] : [n, torso, head], `${pose} ${d}`);
  }
});

test("each layer: its rect, its place, the head moved by HEAD_AT, and the row of their colours", () => {
  const got = of(who({ dir: 2 }));
  const [legs, , head] = got.layers;
  assert.deepEqual([legs.x, legs.y, legs.w, legs.h, legs.dx, legs.dy], [42, 500, 40, 30, 30, 20]);
  assert.deepEqual([head.dx, head.dy], [30 + 42 % 7, 20 - 42 % 7]);
  assert.deepEqual([got.mirror, got.dye], [false, 0]);
});

test("mirrored past view n: each place flipped about the middle of the cell, HEAD_AT's x with it", () => {
  const got = of(who({ dir: 6 })), [legs, , head] = got.layers;
  assert.equal(got.mirror, true);
  assert.equal(legs.dx, 112 - 30 - 40);
  assert.equal(head.dx, 112 - (30 + 42 % 7) - 40);
  assert.equal(head.dy, 20 - 42 % 7);
  assert.equal(of(who({ dir: 0, gait: 6 })).mirror, false, "no mirrored step: the eight are drawn");
});
