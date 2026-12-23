import test from "node:test";
import assert from "node:assert/strict";
import { buildShadows, visibleShadows } from "../game/kit/td-shadow.mjs";
import { sunAt } from "../game/sun.mjs";

const T = 32, F = 32;
const city = (cols, rows, floors, more = {}) => buildShadows({ cols, rows, tile: T, floorH: F, chunk: 16, parapetH: 0, buildingAt: (c, r) => (floors(c, r) ? { floors: floors(c, r) } : null), ...more });
const none = () => 0;
// The triangles on the ground with the sun's shift, as the vertex shader leaves them.
const laid = (chunks, { dx, dy }) => chunks.flatMap(({ vertices: v, indices }) => {
  const at = (i) => [v[6 * i] + v[6 * i + 2] * dx, v[6 * i + 1] + v[6 * i + 2] * dy], out = [];
  for (let i = 0; i < indices.length; i += 3) out.push([at(indices[i]), at(indices[i + 1]), at(indices[i + 2])]);
  return out;
});
const inside = (tris, x, y) => tris.some((t) => {
  const s = [0, 1, 2].map((i) => { const [a, b] = [t[i], t[(i + 1) % 3]]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); });
  return s.every((n) => n >= -1e-6) || s.every((n) => n <= 1e-6);
});
// By rays: is the sun hidden at (x, y) on the ground?
const hidden = (solid, x, y, { dx, dy }, high) => { for (let z = 0.25; z < high; z += 0.5) if (solid(x - dx * z, y - dy * z, z)) return true; return false; };

for (const [name, floors] of [["one building", (c, r) => (c === 5 && r === 5 ? 2 : 0)],
  ["an L with a tower and a yard inside", (c, r) => (c >= 3 && c <= 7 && r >= 3 && r <= 7 && !(c === 5 && r === 5) && !(c > 5 && r > 5) ? (c === 3 && r < 5 ? 3 : 1) : 0)]])
  test(`${name}: the ground is dark exactly where the building hides the sun, all day`, () => {
    const chunks = city(12, 12, floors), solid = (x, y, z) => z < F * floors(Math.floor(x / T), Math.floor(y / T));
    for (const h of [7, 9, 12, 15, 17.5]) {
      const s = sunAt(h), tris = laid(chunks, s);
      for (let y = 3; y < 384; y += 7) for (let x = 3; x < 384; x += 7) {
        if (floors(Math.floor(x / T), Math.floor(y / T))) continue; // it covers its own ground
        const want = hidden(solid, x, y, s, 96), near = [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([i, j]) => hidden(solid, x + i, y + j, s, 96) !== want);
        if (!near) assert.equal(inside(tris, x, y), want, `${x},${y} at ${h}`);
      }
    }
  });

test("a box's sweep covers its outline moved by the sun, and its foot stays", () => {
  const box = { x0: 100, y0: 100, x1: 130, y1: 120, z0: 0, z1: 40 }, chunks = city(12, 12, none, { boxes: [box] }), v = chunks[0].vertices;
  for (const h of [8, 12, 17]) {
    const s = sunAt(h), tris = laid(chunks, s);
    for (let y = 100.5; y < 120; y += 2) for (let x = 100.5; x < 130; x += 2) {
      const X = x + 40 * s.dx, Y = y + 40 * s.dy;
      if (!(X > 100 && X < 130 && Y > 100 && Y < 120)) assert.ok(inside(tris, X, Y), `${X},${Y} at ${h}`);
    }
  }
  for (let i = 0; i < v.length; i += 6) if (!v[i + 2]) assert.ok([100, 130].includes(v[i]) && [100, 120].includes(v[i + 1]));
  assert.ok(v.every((n, i) => i % 6 !== 3 || n < 0), "solid");
});
test("what hangs casts one quad off its foot; what is on a roof or stuck to a wall none", () => {
  const box = (x0, y0, x1, y1, z0, z1) => ({ x0, y0, x1, y1, z0, z1 });
  assert.equal(city(12, 12, none, { boxes: [box(40, 40, 80, 60, 44, 48)] })[0].tris, 2);
  const roof = (c, r) => (c === 5 && r === 5 ? 1 : 0), alone = city(12, 12, roof)[0].tris;
  assert.equal(alone, 6);
  assert.equal(city(12, 12, roof, { boxes: [box(165, 165, 185, 185, 32, 48), box(170, 192, 180, 193, 0, 20)] })[0].tris, alone);
});
test("a gable's ridge reaches further than its walls", () => {
  const g = { x0: 160, y0: 160, x1: 192, y1: 192, z: 32, h: 14 }, reach = (more) => Math.max(...laid(city(12, 12, (c, r) => (c === 5 && r === 5 ? 1 : 0), more), { dx: 0, dy: 2 }).flat().map((p) => p[1]));
  assert.deepEqual([reach({}), reach({ gables: [{ ...g, ridge: "x" }] })], [256, 268]);
  assert.equal(reach({ gables: [{ ...g, ridge: "y" }] }), 284);
});
test("runs of one height are one quad, cut at the chunk's border", () => {
  assert.equal(city(40, 4, (c, r) => (r === 1 && c >= 2 && c <= 9 ? 2 : 0))[0].tris, 6);
  assert.deepEqual(city(40, 4, (c, r) => (r === 1 && c >= 10 && c <= 19 ? 2 : 0)).map((c) => c.tris), [4, 4]);
});
test("a picture keeps its uv, its side and its reach", () => {
  const quad = [[50, 90, 60, 0.1, 0.2, -10], [50, 90, 60, 0.3, 0.2, 10], [50, 90, 0, 0.3, 0.4, 10], [50, 90, 0, 0.1, 0.4, -10]];
  const [c] = city(12, 12, none, { casts: [{ x: 50, y: 90, r: 20, quad }] });
  assert.deepEqual([...c.vertices], quad.flat().map(Math.fround));
  assert.deepEqual([c.x0, c.y0, c.x1, c.y1, c.high], [30, 70, 70, 110, 60]);
});
test("culling: a long shadow is drawn while any of it is in the view, though its building is not", () => {
  const chunks = city(48, 48, (c, r) => (c === 15 && r === 15 ? 8 : 0)), out = []; // x and y 480 to 512, 256 high
  const seen = (h, rect) => { const s = sunAt(h); return visibleShadows(chunks, rect, s.dx, s.dy, out); };
  const right = { x: 700, y: 600, w: 100, h: 100 }, left = { x: 200, y: 600, w: 100, h: 100 }, up = { x: 480, y: 300, w: 100, h: 100 };
  assert.deepEqual([seen(17.5, right), seen(12, right), seen(7, right)], [1, 0, 0]);
  assert.deepEqual([seen(17.5, left), seen(12, left), seen(7, left)], [0, 0, 1]);
  for (const h of [7, 12, 17.5]) assert.equal(seen(h, up), 0);
  // Never dropped while it touches the view: no popping.
  for (let h = 6.2; h < 18.4; h += 0.3) {
    const pts = laid(chunks, sunAt(h)).flat();
    for (const [x, y] of pts) assert.equal(seen(h, { x: x - 1, y: y - 1, w: 2, h: 2 }), 1);
  }
});
