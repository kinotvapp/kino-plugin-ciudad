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
  for (let i = 0; i < indices.length; i += 3) if (v[6 * indices[i] + 3] !== -2) out.push([at(indices[i]), at(indices[i + 1]), at(indices[i + 2])]); // not the contact strips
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
  for (let i = 0; i < v.length; i += 6) if (!v[i + 2] && v[i + 3] !== -2) assert.ok([100, 130].includes(v[i]) && [100, 120].includes(v[i + 1]));
  assert.ok(v.every((n, i) => i % 6 !== 3 || n < 0), "solid");
});
// The triangles that are not contact strips.
const cast = (chunks) => chunks.reduce((n, c) => n + c.tris - c.contact / 3, 0);
test("what hangs casts one quad off its foot; what stands on a roof casts from the roof up; what is stuck to a wall none", () => {
  const box = (x0, y0, x1, y1, z0, z1) => ({ x0, y0, x1, y1, z0, z1 });
  assert.equal(cast(city(12, 12, none, { boxes: [box(40, 40, 80, 60, 44, 48)] })), 2);
  const roof = (c, r) => (c === 5 && r === 5 ? 1 : 0), alone = cast(city(12, 12, roof));
  assert.equal(alone, 6);
  assert.equal(cast(city(12, 12, roof, { boxes: [box(170, 192, 180, 193, 0, 20)] })), alone);
  const [c] = city(12, 12, roof, { boxes: [box(165, 165, 185, 185, 32, 48)] });
  assert.equal(cast([c]), alone + 6);
  const own = []; // the box's three sides
  for (let i = c.vertices.length - 3 * 4 * 6; i < c.vertices.length; i += 6) own.push(c.vertices[i + 2]);
  assert.deepEqual([Math.min(...own), Math.max(...own)], [32, 48]);
});
test("a gable's ridge reaches further than its walls", () => {
  const g = { x0: 160, y0: 160, x1: 192, y1: 192, z: 32, h: 14 }, reach = (more) => Math.max(...laid(city(12, 12, (c, r) => (c === 5 && r === 5 ? 1 : 0), more), { dx: 0, dy: 2 }).flat().map((p) => p[1]));
  assert.deepEqual([reach({}), reach({ gables: [{ ...g, ridge: "x" }] })], [256, 268]);
  assert.equal(reach({ gables: [{ ...g, ridge: "y" }] }), 284);
});
test("runs of one height are one quad, cut at the chunk's border", () => {
  assert.equal(cast(city(40, 4, (c, r) => (r === 1 && c >= 2 && c <= 9 ? 2 : 0))), 6);
  assert.deepEqual(city(40, 4, (c, r) => (r === 1 && c >= 10 && c <= 19 ? 2 : 0)).map((c) => cast([c])), [4, 4]);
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

// The renderer's rule, on the CPU: the heights' map keeps at each point of the ground the greatest height that lands on it, and a
// point is in shade when what is kept where its own ray meets the ground is over it by more than 1.5.
const height = (chunks, { dx, dy }, x, y) => {
  let high = 0;
  for (const { vertices: v, indices } of chunks) for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const j = 6 * indices[i + k]; return v[j + 3] === -2 ? null : [v[j] + v[j + 2] * dx, v[j + 1] + v[j + 2] * dy, v[j + 2]]; });
    if (!a) continue;
    const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (!det) continue;
    const s = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det, t = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det;
    if (s >= -1e-9 && t >= -1e-9 && s + t <= 1 + 1e-9) high = Math.max(high, a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]));
  }
  return high;
};
const shaded = (chunks, s, x, y, z) => height(chunks, s, x + z * s.dx, y + z * s.dy) > z + 1.5;

test("a tower's shadow falls on a lower roof and not on a higher one", () => {
  // a tower of 4 floors, south of it a roof of 1 floor, then one of 6
  const floors = (c, r) => (c === 5 ? (r === 3 ? 4 : r === 4 ? 1 : r === 8 ? 6 : 0) : 0), chunks = city(12, 12, floors), s = { dx: 0, dy: 1 };
  assert.ok(shaded(chunks, s, 176, 140, 32), "the low roof, by the tower's foot");
  assert.ok(!shaded(chunks, s, 176, 140, 128), "a roof as high as the tower, at the same place");
  assert.ok(!shaded(chunks, s, 176, 270, 192), "the higher roof further south");
  assert.ok(!shaded(chunks, s, 176, 100, 128), "the tower's own roof");
  assert.ok(shaded(chunks, s, 176, 232, 0), "and the ground beyond the low roof");
});

test("a parapet's north edge shades its own roof just south of it, from the roof up", () => {
  const roof = (c, r) => (c === 5 && r === 5 ? 1 : 0), chunks = city(12, 12, roof, { parapetH: 3 }), s = { dx: 0, dy: 1 };
  assert.ok(shaded(chunks, s, 176, 162, 32));
  assert.ok(!shaded(chunks, s, 176, 170, 32));
});

test("contact strips: 14 wide out of every side on the ground, 1 at the wall and 0 at the rim, first in the chunk", () => {
  const [c] = city(12, 12, (c, r) => (c === 5 && r === 5 ? 1 : 0)), v = c.vertices;
  assert.equal(c.contact, 4 * 6);
  const at = Array.from(c.indices.slice(0, c.contact), (i) => [...v.slice(6 * i, 6 * i + 6)]);
  assert.ok(at.every(([x, y, z, u, w, side]) => z === 0 && u === -2 && side === 0 && (w === 1 || w === 0)));
  for (const [x, y, , , w] of at) {
    const out = Math.max(160 - x, x - 192, 160 - y, y - 192, 0);
    assert.equal(out, w === 1 ? 0 : 14, `${x},${y}`);
  }
  // the whole ring is covered, corners too
  const xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [146, 206, 146, 206]);
  // none between two buildings, whatever their height
  assert.equal(city(12, 12, (c, r) => (r === 5 && (c === 5 || c === 6) ? c - 4 : 0))[0].contact, 4 * 6, "one run a side");
});
