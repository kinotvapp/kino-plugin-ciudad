import test from "node:test";
import assert from "node:assert/strict";
import { DIRS, dirIndex, createWalker, restOf } from "../game/walker.mjs";

test("dirIndex covers the 8 unit directions", () => {
  const v = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
  v.forEach(([x, y], i) => assert.equal(dirIndex(x, y), i, DIRS[i]));
});

test("runs after 2000 ms held in one sector, speed 160", () => {
  const w = createWalker();
  let s = w.update(1, 0, 1, 1999);
  assert.equal(s.running, false); assert.equal(s.vx, 80);
  s = w.update(1, 0, 1, 1);
  assert.equal(s.running, true); assert.equal(s.vx, 160);
});

test("switching sector resets the timer", () => {
  const w = createWalker();
  w.update(1, 0, 1, 1900);
  assert.equal(w.update(0, 1, 1, 200).running, false);
});

test("strength 0.4 walks at 80 but never runs, even after 5000 ms", () => {
  const w = createWalker();
  let s;
  for (let i = 0; i < 50; i++) s = w.update(1, 0, 0.4, 100);
  assert.equal(s.moving, true); assert.equal(s.running, false); assert.equal(s.vx, 80);
});

test("strength exactly 0.5 never runs; 0.51 runs after 2000 ms", () => {
  let w = createWalker(), s;
  for (let i = 0; i < 50; i++) s = w.update(1, 0, 0.5, 100);
  assert.equal(s.running, false);
  w = createWalker();
  assert.equal(w.update(1, 0, 0.51, 1999).running, false);
  assert.equal(w.update(1, 0, 0.51, 1).running, true);
});

test("a hold at weak strength does not count toward running", () => {
  const w = createWalker();
  w.update(1, 0, 0.4, 1900);
  assert.equal(w.update(1, 0, 1, 200).running, false);
});

test("release stops at once", () => {
  const w = createWalker();
  w.update(1, 0, 1, 3000);
  const s = w.update(0, 0, 0, 16);
  assert.equal(s.running, false); assert.equal(s.vx, 0); assert.equal(s.vy, 0); assert.equal(s.frame, 0);
});

test("diagonal speed equals straight speed; frames cycle 1-8", () => {
  const w = createWalker();
  const s = w.update(0.7, 0.7, 1, 16);
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 80) < 1e-9);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(w.update(1, 0, 1, 50).frame);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("a walking cycle takes 500 ms", () => {
  const w = createWalker(), seen = [];
  for (let t = 0; t < 990; t += 10) seen.push(w.update(1, 0, 0.4, 10).frame);
  const starts = seen.flatMap((f, i) => (f === 1 && seen[i - 1] !== 1 ? [i * 10] : []));
  assert.equal(starts.length, 2);
  assert.ok(Math.abs(starts[1] - starts[0] - 500) <= 10, `${starts}`);
});

// Collision (sliding, corners, tunnelling) is tested with the walker in collide.test.mjs.

test("chased he runs at once and keeps running through turns; a weak push still walks", () => {
  const w = createWalker();
  assert.equal(w.update(1, 0, 1, 16, true).running, true);
  assert.equal(w.update(0, 1, 1, 16, true).vy, 160);
  assert.equal(w.update(0, 1, 0.3, 16, true).running, false);
  assert.equal(w.update(-1, 0, 1, 16, false).running, false);
});

test("standing he breathes and sways: softly from rest, by little, smoothly, and it ends as he walks", () => {
  const w = createWalker(), out = {}, at = (ms) => ({ ...restOf(ms, out) }), seen = [];
  assert.deepEqual([Math.abs(at(0).sway), at(0).frame], [0, 0]);
  let last = at(0), most = 0;
  for (let ms = 16; ms < 60000; ms += 16) {
    const r = at(ms);
    assert.ok(Math.abs(r.sway - last.sway) < 0.0006 && Math.abs(r.sway) <= 0.02, `${ms}`);
    if (r.frame !== last.frame) seen.push(r.frame);
    most = Math.max(most, Math.abs(r.sway)); last = r;
  }
  assert.ok(most > 0.006 && most < 0.01, "it shows, and does not bend him");
  assert.deepEqual(seen.slice(0, 5), [14, 15, 14, 0, 14]);
  w.update(0, 0, 0, 500); assert.equal(w.update(0, 0, 0, 500).still, 1000);
  assert.equal(w.update(1, 0, 1, 16).still, 0);
});
