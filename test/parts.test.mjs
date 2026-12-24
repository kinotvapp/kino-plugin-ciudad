import test from "node:test";
import assert from "node:assert/strict";
import { dyeOf } from "../game/clothes.mjs";
import { partsOf, newParts } from "../game/parts.mjs";
import { POSE } from "../game/citizens.mjs";

// A fake of looks.mjs: look 0 in parts (legs from piece 0, torso from 110, head from 220), look 1 with no WEAR, look 2 an
// officer (uniform 0: legs 330, torso 440, head 550, dye 60). Piece i is at x = i, 40 x 30, its top left at (30, 20) in the
// cell; a head's piece is the pose's number mod 5.
const PIECES = 660;
const TABLES = {
  PARTS: Int16Array.from({ length: PIECES * 6 }, (_, k) => [Math.floor(k / 6), 500, 40, 30, 30, 20][k % 6]),
  HEAD_PIECE: Array.from({ length: 125 }, (_, pose) => pose % 5),
  HEAD_AT: Array.from({ length: 220 }, (_, k) => (k % 2 ? -(k >> 1) : k >> 1) % 7), // x: pose % 7, y: -(pose % 7)
  WEAR: [[0, 110, 220], null, [0, 110, 220]],
  POLICE: { 2: 0 },
  UNIFORMS: [{ dye: 60, wear: [330, 440, 550] }],
};
const who = (more = {}) => ({ look: 0, dir: 0, pose: POSE.NONE, phase: 0, gait: -1, run: false, ...more });
const of = (p, how) => partsOf(p, how, newParts(), TABLES);
const pieces = (got) => got.layers.map((l) => l.x);

test("the pose number: walking d*8 + step, standing 40 + d, fighting 45 + d*4 + k, down 65 + d; a kick is a kick", () => {
  assert.equal(of(who({ dir: 2, gait: 5 })).pose, 21);
  assert.equal(of(who({ dir: 6, gait: 0 })).pose, 16, "dir 6 is view e, mirrored");
  assert.equal(of(who({ dir: 3 })).pose, 43);
  assert.equal(of(who({ dir: 1, pose: POSE.GUARD, gait: 3 })).pose, 49);
  assert.equal(of(who({ dir: 4, pose: POSE.PUNCH })).pose, 62);
  assert.equal(of(who({ dir: 4, pose: POSE.KICK })).pose, 63);
  assert.equal(of(who({ dir: 7, pose: POSE.HURT })).pose, 52, "dir 7 is view se");
  for (const dir of [0, 1, 2, 3, 4]) assert.equal(of(who({ dir, pose: POSE.DOWN })).pose, 65 + dir);
  assert.equal(of(who({ dir: 5, pose: POSE.DOWN })).pose, 68);
});

test("who runs: 70 + d*8 + step; standing or fighting, running is nothing", () => {
  assert.equal(of(who({ dir: 0, gait: 0, run: true })).pose, 70);
  assert.equal(of(who({ dir: 4, gait: 7, run: true })).pose, 109);
  assert.equal(of(who({ dir: 6, gait: 2, run: true })).pose, 88);
  assert.equal(of(who({ dir: 2, run: true })).pose, 42);
  assert.equal(of(who({ dir: 2, gait: 2, run: true, pose: POSE.PUNCH })).pose, 54);
});

test("on duty: the uniform's pieces and row of colours; stop is the punch held; angry is drawn the same", () => {
  const off = of(who({ look: 2, dir: 2 }), { onDuty: false, stop: true });
  assert.deepEqual([off.dye, off.pose, pieces(off)], [2, 42, [42, 152, 222]]);
  const on = of(who({ look: 2, dir: 2 }), { onDuty: true });
  assert.deepEqual([on.dye, on.pose, pieces(on)], [60, 42, [372, 482, 552]]);
  assert.equal(of(who({ look: 2, dir: 2, gait: 1 }), { onDuty: true, stop: true }).pose, 54);
  assert.equal(of(who({ look: 2, dir: 6 }), { onDuty: true, stop: true }).mirror, true);
  assert.equal(of(who({ look: 2, dir: 0, pose: POSE.GUARD }), { onDuty: true, stop: true }).pose, 45, "a blow is a blow");
  assert.equal(of(who({ look: 2, dir: 0, gait: 3, run: true }), { onDuty: true, angry: true }).pose, 73);
  assert.equal(of(who({ look: 0 }), { onDuty: true }).dye, 0, "no uniform: as ever");
  assert.equal(partsOf(who({ look: 30, variant: 2 }), { crew: true }, newParts()).dye, dyeOf(30, 2, true), "an ambulance's");
});

test("nobody without a WEAR entry, or while looks.mjs has none", () => {
  assert.equal(of(who({ look: 1 })), null);
  assert.equal(partsOf(who(), undefined, newParts(), {}), null);
});

test("layers: legs, torso, head, in a blow too", () => {
  // standing, dir d: pose 40 + d; legs = pose, torso = 110 + pose, head = 220 + pose % 5
  for (const d of [0, 1, 2, 3, 4]) assert.deepEqual(pieces(of(who({ dir: d }))), [40 + d, 150 + d, 220 + (40 + d) % 5]);
  for (const [pose, k] of [[POSE.GUARD, 0], [POSE.PUNCH, 1], [POSE.KICK, 2], [POSE.HURT, 3]]) for (const d of [0, 1, 2, 3, 4]) {
    const n = 45 + d * 4 + k;
    assert.deepEqual(pieces(of(who({ dir: d, pose }))), [n, 110 + n, 220 + n % 5], `${pose} ${d}`);
  }
});

test("a blow in time: a punch drawn back, half way, out as it lands, half way, on guard; a kick by its knee", () => {
  const at = (pose, blowMs) => of(who({ dir: 2, pose, blowMs })).pose;
  const guard = 45 + 2 * 4, punch = guard + 1, kick = guard + 2, cocked = 110 + 2 * 3, half = cocked + 1, knee = cocked + 2;
  assert.deepEqual([0, 59, 60, 104, 105, 120, 149, 150, 169, 170].map((ms) => at(POSE.PUNCH, ms)),
    [cocked, cocked, half, half, punch, punch, punch, half, half, guard]);
  assert.deepEqual([0, 124, 125, 259, 260, 304, 305].map((ms) => at(POSE.KICK, ms)), [knee, knee, kick, kick, knee, knee, guard]);
  // without a time, as it lands
  for (const blowMs of [undefined, -1]) assert.deepEqual([at(POSE.PUNCH, blowMs), at(POSE.KICK, blowMs)], [punch, kick]);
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
