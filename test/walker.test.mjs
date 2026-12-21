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

test("diagonal speed equals straight speed; frames cycle 1-4", () => {
  const w = createWalker();
  const s = w.update(0.7, 0.7, 1, 16);
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 80) < 1e-9);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(w.update(1, 0, 1, 50).frame);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4]);
});

const size = 32, cols = 16, rows = 16;
// Wall: column 6 for rows 0..9 (1 tile thick). Floor: rows >= 10. They meet at a concave corner.
const solid = (c, r) => (c === 6 && r < 10) || r >= 10;
function setup(x, y) {
  const w = world({ cell: 1024 });
  w.add({ x: 0, y: 0, collider: tiles({ cols, rows, size, solid }), solid: true, group: "solid", collidesWith: ["player"] });
  const body = { x, y, w: 14, h: 14, collider: box({ w: 14, h: 14 }), solid: true, group: "player", collidesWith: ["solid"], vx: 0, vy: 0 };
  w.add(body);
  return { w, body, walker: createWalker() };
}
const inside = (b) => {
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    if (solid(c, r) && b.x < (c + 1) * size - 1e-6 && b.x + 14 > c * size + 1e-6 && b.y < (r + 1) * size - 1e-6 && b.y + 14 > r * size + 1e-6) return `${c},${r}`;
  }
  return null;
};
function drive(sim, dx, dy, steps, onStep) {
  for (let i = 0; i < steps; i++) {
    const s = sim.walker.update(dx, dy, 1, 16);
    sim.body.vx = s.vx; sim.body.vy = s.vy;
    sim.w.step(16);
    onStep?.(i);
  }
}

test("slides along the wall: real travel on the free axis, x held at the wall", () => {
  const sim = setup(100, 20);
  let yAtContact = null;
  drive(sim, 1, 1, 150, () => { if (yAtContact === null && sim.body.x > 6 * size - 14 - 1) yAtContact = sim.body.y; });
  assert.notEqual(yAtContact, null, "reached the wall");
  assert.ok(sim.body.y - yAtContact >= 30, `slid ${sim.body.y - yAtContact}`);
  assert.ok(Math.abs(sim.body.x - (6 * size - 14)) < 1.5, `x ${sim.body.x}`);
  assert.equal(inside(sim.body), null);
});

test("diagonal into the concave corner rests there without jitter", () => {
  const sim = setup(150, 230);
  const hist = [];
  drive(sim, 1, 1, 125, () => hist.push([sim.body.x, sim.body.y]));
  assert.equal(inside(sim.body), null);
  assert.ok(Math.abs(sim.body.x - (6 * size - 14)) < 1.5 && Math.abs(sim.body.y - (10 * size - 14)) < 1.5, `at ${sim.body.x},${sim.body.y}`);
  for (const [x, y] of hist.slice(-10)) assert.ok(Math.abs(x - sim.body.x) <= 0.5 && Math.abs(y - sim.body.y) <= 0.5, "jitter");
});

test("running at 160 u/s does not tunnel through a 1-tile wall", () => {
  const sim = setup(40, 20);
  drive(sim, 1, 0, 200, () => assert.equal(inside(sim.body), null));
  assert.equal(sim.walker.update(1, 0, 1, 0).running, true);
  assert.ok(sim.body.x <= 6 * size - 14 + 1e-6, `x ${sim.body.x}`);
});
