import test from "node:test";
import assert from "node:assert/strict";
import { DIRS, dirIndex, createWalker } from "../game/walker.mjs";
import { world, tiles, box } from "../game/kit/index.mjs";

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

test("strength 0.4 never runs", () => {
  const w = createWalker();
  for (let i = 0; i < 100; i++) assert.equal(w.update(1, 0, 0.4, 100).running, false);
});

test("release stops at once", () => {
  const w = createWalker();
  w.update(1, 0, 1, 3000);
  const s = w.update(0, 0, 0, 16);
  assert.equal(s.running, false); assert.equal(s.vx, 0); assert.equal(s.vy, 0); assert.equal(s.frame, 0);
});

test("diagonal speed equals straight speed; frames cycle 1-4", () => {
  const w = createWalker();
  const s = w.update(0.7, 0.7, 1, 16);
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 80) < 1e-9);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(w.update(1, 0, 1, 50).frame);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4]);
});

test("body slides along an L corner and never ends inside a solid tile", () => {
  const size = 32, cols = 12, rows = 12;
  const solid = (c, r) => (c >= 6 && r < 8) || r >= 8;
  const w = world({ cell: 1024 });
  w.add({ x: 0, y: 0, collider: tiles({ cols, rows, size, solid }), solid: true, group: "solid", collidesWith: ["player"] });
  const body = { x: 100, y: 20, w: 14, h: 14, collider: box({ w: 14, h: 14 }), solid: true, group: "player", collidesWith: ["solid"], vx: 0, vy: 0 };
  w.add(body);
  const walker = createWalker();
  for (let i = 0; i < 125; i++) {
    const s = walker.update(1, 1, 1, 16);
    body.vx = s.vx; body.vy = s.vy;
    w.step(16);
  }
  assert.ok(body.y > 100, `slid along y: ${body.y}`);
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    if (!solid(c, r)) continue;
    const ov = body.x < (c + 1) * size - 1e-6 && body.x + 14 > c * size + 1e-6 && body.y < (r + 1) * size - 1e-6 && body.y + 14 > r * size + 1e-6;
    assert.ok(!ov, `inside tile ${c},${r} at ${body.x},${body.y}`);
  }
});
