import test from "node:test";
import assert from "node:assert/strict";
import { boxSolid, solidGrid, isSolidCell, moveBox, touchesSolid, withRects } from "../game/collide.mjs";
import { createWalker } from "../game/walker.mjs";

const size = 32, cols = 16, rows = 16, DT = 1000 / 60, WALK = 80;
const grid = (solid) => solidGrid(cols, rows, size, solid);
const overlap = (g, b) => {
  for (let c = 0; c < g.cols; c++) for (let r = 0; r < g.rows; r++) {
    if (isSolidCell(g, c, r) && b.x < (c + 1) * size - 1e-6 && b.x + b.w > c * size + 1e-6 && b.y < (r + 1) * size - 1e-6 && b.y + b.h > r * size + 1e-6) return `${c},${r}`;
  }
  return null;
};
// Walks the box with the real walker at strength 0.4 (walk speed, never runs), checking it never overlaps a solid cell.
function walk(g, b, dx, dy, steps, strength = 0.4, dt = DT) {
  const k = createWalker();
  for (let i = 0; i < steps; i++) {
    const s = k.update(dx, dy, strength, dt);
    moveBox(b, s.vx * dt / 1000, s.vy * dt / 1000, g);
    assert.equal(overlap(g, b), null, `step ${i} overlaps at ${b.x},${b.y}`);
  }
  return b;
}
const kino = (x, y) => ({ x, y, w: 14, h: 14 });

test("solidGrid samples the cells once; outside the map counts as solid", () => {
  const g = grid((c, r) => c === 2 && r === 3);
  assert.equal(isSolidCell(g, 2, 3), true);
  assert.equal(isSolidCell(g, 3, 3), false);
  assert.equal(isSolidCell(g, -1, 0), true);
  assert.equal(isSolidCell(g, 0, rows), true);
});

// Vertical wall: column 6 over every row (x 192..224), so a slide crosses many row seams.
// Horizontal wall: row 6 over every column (y 192..224).
const vwall = grid((c) => c === 6), hwall = grid((c, r) => r === 6);
const T = 120 * DT / 1000; // 2 s
for (const deg of [30, 45, 60]) {
  const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a); // angle from the horizontal
  // [name, grid, start, joystick, free axis, free component, blocked axis, resting coordinate]
  const cases = [
    ["wall on the right, moving up", vwall, [170, 300], [cs, -sn], "y", -sn, "x", 6 * size - 14],
    ["wall on the right, moving down", vwall, [170, 100], [cs, sn], "y", sn, "x", 6 * size - 14],
    ["wall on the left, moving up", vwall, [230, 300], [-cs, -sn], "y", -sn, "x", 7 * size],
    ["wall on the left, moving down", vwall, [230, 100], [-cs, sn], "y", sn, "x", 7 * size],
    ["wall above, moving left", hwall, [300, 230], [-sn, -cs], "x", -sn, "y", 7 * size],
    ["wall above, moving right", hwall, [100, 230], [sn, -cs], "x", sn, "y", 7 * size],
    ["wall below, moving left", hwall, [300, 170], [-sn, cs], "x", -sn, "y", 6 * size - 14],
    ["wall below, moving right", hwall, [100, 170], [sn, cs], "x", sn, "y", 6 * size - 14],
  ];
  for (const [name, g, [x, y], [dx, dy], free, comp, blocked, rest] of cases) {
    test(`slides along the ${name} at ${deg} deg: full travel on the free axis, pressed against the wall`, () => {
      const b = walk(g, kino(x, y), dx, dy, 120);
      const start = free === "x" ? x : y, travel = b[free] - start, want = WALK * comp * T;
      assert.ok(Math.abs(travel - want) < 0.5, `travelled ${travel.toFixed(2)}, want ${want.toFixed(2)}`);
      assert.ok(Math.abs(b[blocked] - rest) < 1e-9, `${blocked} ${b[blocked]}, want ${rest}`);
    });
  }
}

// Wall: column 6 for rows 0..9 (1 tile thick). Floor: rows >= 10. They meet at a concave corner (right of the wall).
const corner = grid((c, r) => (c === 6 && r < 10) || r >= 10);
test("diagonal into the concave corner rests there without jitter", () => {
  const b = kino(150, 230), hist = [], k = createWalker();
  for (let i = 0; i < 125; i++) {
    const s = k.update(1, 1, 1, 16);
    moveBox(b, s.vx * 16 / 1000, s.vy * 16 / 1000, corner);
    assert.equal(overlap(corner, b), null);
    hist.push([b.x, b.y]);
  }
  assert.ok(Math.abs(b.x - (6 * size - 14)) < 1e-9 && Math.abs(b.y - (10 * size - 14)) < 1e-9, `at ${b.x},${b.y}`);
  for (const [x, y] of hist.slice(-10)) assert.ok(x === b.x && y === b.y, "jitter");
});

test("diagonal up-left into a concave corner rests there too", () => {
  const g = grid((c, r) => (c === 6 && r > 5) || r <= 5); // wall below row 5 at column 6, ceiling rows 0..5
  const b = walk(g, kino(260, 260), -1, -1, 125, 1, 16);
  assert.ok(Math.abs(b.x - 7 * size) < 1e-9 && Math.abs(b.y - 6 * size) < 1e-9, `at ${b.x},${b.y}`);
});

test("running at 160 u/s does not tunnel through a 1-tile wall", () => {
  const b = walk(vwall, kino(40, 20), 1, 0, 200, 1, 16);
  assert.ok(b.x === 6 * size - 14, `x ${b.x}`);
});

test("one huge step stops at the first solid cell instead of tunnelling, in all four directions", () => {
  const g = grid((c, r) => c === 6 || r === 6);
  assert.equal(moveBox(kino(100, 100), 500, 0, g).x, 6 * size - 14);
  assert.equal(moveBox(kino(300, 100), -500, 0, g).x, 7 * size);
  assert.equal(moveBox(kino(100, 100), 0, 500, g).y, 6 * size - 14);
  assert.equal(moveBox(kino(100, 300), 0, -500, g).y, 7 * size);
});

test("the map edge stops the box", () => {
  const g = grid(() => false);
  const b = moveBox(kino(10, 10), -50, -50, g);
  assert.deepEqual([b.x, b.y], [0, 0]);
  moveBox(b, 5000, 5000, g);
  assert.deepEqual([b.x, b.y], [cols * size - 14, rows * size - 14]);
});

test("moveBox returns the box it moved", () => {
  const g = grid((c) => c === 6), b = kino(170, 300);
  assert.equal(moveBox(b, 1, -1, g), b);
});

const open = (rects) => solidGrid(cols, rows, size, () => false, rects);
const post = { x: 100, y: 100, w: 4, h: 60 }; // thinner than a cell

test("rects stop the box flush on all four sides, however large the step", () => {
  const g = open([post]);
  for (const step of [20, 900]) {
    assert.equal(moveBox(kino(80, 120), step, 0, g).x, 100 - 14);
    assert.equal(moveBox(kino(110, 120), -step, 0, g).x, 104);
    assert.equal(moveBox(kino(95, 80), 0, step, g).y, 100 - 14);
    assert.equal(moveBox(kino(95, 170), 0, -step, g).y, 160);
  }
  const b = moveBox(kino(80, 120), 500, 0, g);
  assert.equal(moveBox(b, 3, 0, g).x, 86);
});

test("the nearest rect wins, and a rect across a cell seam is still found", () => {
  const g = open([{ x: 300, y: 0, w: 4, h: 200 }, { x: 160, y: 30, w: 4, h: 4 }]);
  assert.equal(moveBox(kino(10, 25), 500, 0, g).x, 160 - 14);
  assert.equal(moveBox(kino(10, 40), 500, 0, g).x, 300 - 14);
});

test("slides along a rect and passes beside it", () => {
  const b = moveBox(kino(86, 100), 5, 20, open([post]));
  assert.deepEqual([b.x, b.y], [86, 120]);
  assert.equal(moveBox(kino(50, 160), 100, 0, open([post])).x, 150); // touching its bottom edge only
});

test("a box already overlapping a rect can leave it in any direction", () => {
  const g = open([post]);
  for (const [dx, dy] of [[40, 0], [-40, 0], [0, 80], [0, -80]]) {
    const b = moveBox(kino(95, 120), dx, dy, g);
    assert.deepEqual([b.x, b.y], [95 + dx, 120 + dy]);
  }
});

test("an empty rect list moves exactly like no rects", () => {
  const a = grid((c) => c === 6), b = solidGrid(cols, rows, size, (c) => c === 6, []);
  for (const [dx, dy] of [[500, 3], [-500, -7], [2.5, 900]]) assert.deepEqual(moveBox(kino(100, 100), dx, dy, a), moveBox(kino(100, 100), dx, dy, b));
});

test("boxSolid: a cell, a rect or the edge of the grid under any of the box; touching is not in it", () => {
  const g = solidGrid(10, 10, 32, (c, r) => c === 3 && r === 3, [{ x: 200, y: 200, w: 6, h: 6 }]), at = (x, y) => boxSolid(g, { x, y, w: 8, h: 8 });
  assert.deepEqual([at(90, 100), at(88, 100), at(128, 100), at(196, 196), at(192, 192), at(206, 200), at(-2, 50), at(50, 50)], [true, false, false, true, false, false, true, false]);
});

test("withRects: more rects and without some, the first grid as it was", () => {
  const a = { x: 40, y: 40, w: 10, h: 8 }, b = { x: 50, y: 50, w: 4, h: 4 }, g = solidGrid(4, 4, 32, () => false, [a, b]), up = withRects(g, [{ ...a, y: 30 }], (q) => q === a);
  const at = (grid, x, y) => boxSolid(grid, { x, y, w: 2, h: 2 });
  assert.deepEqual([at(g, 44, 45), at(g, 44, 31), at(g, 51, 51)], [true, false, true]);
  assert.deepEqual([at(up, 44, 45), at(up, 44, 31), at(up, 51, 51)], [false, true, true]);
});

test("withRects: where the only rect goes, nothing is left that touches", () => {
  const lone = { x: 40, y: 40, w: 10, h: 10 }, g = solidGrid(4, 4, 32, () => false, [lone, { x: 70, y: 70, w: 5, h: 5 }]), without = withRects(g, [], (q) => q === lone);
  assert.deepEqual([touchesSolid(g, 1, 1), touchesSolid(without, 1, 1), touchesSolid(without, 2, 2)], [true, false, true]);
});
