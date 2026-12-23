import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { MARKS, groundScene, groundShade, mark, paintLine } from "../game/ground.mjs";

const T = 32;
// A map of text: # building, 1 pavement, 0 road, 3 crosswalk, 2 grass.
const scene = (text, objects = [], stops = []) => {
  const g = text.trim().split("\n").map((l) => l.trim()), at = (c, r) => g[r]?.[c];
  return groundScene({ cols: g[0].length, rows: g.length, tile: T, idAt: (c, r) => (at(c, r) === undefined ? undefined : at(c, r) === "#" ? 1 : Number(at(c, r))), builtAt: (c, r) => at(c, r) === "#",
    objects: objects.map((o) => ({ w: 0, h: 0, properties: {}, ...o })), stops });
};
const kerbs = (marks) => marks.filter((m) => m.mark.startsWith("kerb"));
const area = (m) => Math.abs(m.quad.reduce((n, a, i) => { const b = m.quad[(i + 1) % 4]; return n + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const total = (list) => list.reduce((n, m) => n + area(m), 0);
// Is the point in the mark? They are convex.
const covers = (m, x, y) => {
  const s = m.quad.map((a, i) => { const b = m.quad[(i + 1) % 4]; return Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])); });
  return s.every((v) => v >= 0) || s.every((v) => v <= 0);
};
const WIDE = 16 / 3.5, IN = 11 / 3.5, OUT = 5 / 3.5;

test("a kerb runs along the border of pavement and road, all along, and nowhere else", () => {
  const marks = kerbs(scene("22222222\n11111111\n00000000\n00000000\n11111111\n22222222"));
  assert.ok(Math.abs(total(marks) - 2 * 8 * T * WIDE) < 1e-6);
  for (const m of marks) assert.deepEqual([m.y0, m.y1].map((v) => +v.toFixed(3)), (m.mark === "kerbShade" ? [2 * T - IN, 2 * T + OUT] : [4 * T - OUT, 4 * T + IN]).map((v) => +v.toFixed(3)));
  assert.deepEqual(kerbs(scene("2200\n2200")), [], "grass by a road has none");
  assert.deepEqual(kerbs(scene("1122\n1122")), []);
});

test("kerbs close at corners, both ways round, without a hole or a double", () => {
  for (const [name, text, corner] of [["round the pavement's", "0000\n0000\n1100\n1100", [2 * T, 2 * T, 1, -1]], ["round the road's", "1111\n1111\n0011\n0011", [2 * T, 2 * T, -1, 1]]]) {
    const marks = kerbs(scene(text)), [x, y] = corner;
    assert.equal(marks.length, 2);
    // every point near the corner within a kerb's width of the border is under exactly one of the two
    for (let dx = -2.9; dx <= 2.9; dx += 0.37) for (let dy = -2.9; dy <= 2.9; dy += 0.41) {
      const px = x + dx, py = y + dy, paved = name.includes("pavement") ? dx < 0 && dy > 0 : !(dx < 0 && dy > 0);
      const d = name.includes("pavement") ? (paved ? Math.min(-dx, dy) : Math.max(dx, -dy)) : (paved ? Math.max(dx, -dy) : Math.min(-dx, dy));
      const want = paved ? d < IN - 0.01 : d < OUT - 0.01, on = marks.filter((m) => covers(m, px, py)).length;
      if (Math.abs(d - (paved ? IN : OUT)) > 0.02) assert.equal(on > 0, want, `${name}: ${dx.toFixed(2)},${dy.toFixed(2)}`);
      if (Math.abs(Math.abs(dx) - Math.abs(dy)) > 0.05) assert.ok(on < 2, "one over the other");
    }
  }
});

test("kerbs stop at a crosswalk, before a garage, and by what covers the ground", () => {
  const road = "11111111\n11111111\n00330000\n00330000";
  const marks = kerbs(scene(road));
  assert.ok(Math.abs(total(marks) - 6 * T * WIDE) < 1e-6);
  assert.ok(marks.every((m) => m.x1 <= 2 * T || m.x0 >= 4 * T));
  const house = { type: "house", x: 0, y: 0, w: 4 * T, h: T, properties: { front: "s", garage: true } }, way = 4 * T * 0.68;
  const open = kerbs(scene("####1111\n11111111\n00000000", [house]));
  assert.ok(open.every((m) => m.x1 <= way - 18 + 1e-9 || m.x0 >= way + 18 - 1e-9), "18 to each side of its middle");
  assert.ok(Math.abs(total(open) - (8 * T - 36) * WIDE) < 1e-6);
  assert.deepEqual(kerbs(scene("1111\n0000", [{ type: "station", x: 0, y: 0, w: 4 * T, h: T }])), []);
  assert.deepEqual(kerbs(scene("1111\n0000", [{ type: "cover", x: 0, y: 0, w: 4 * T, h: 2 * T, properties: { surface: "cobble" } }])), [], "one square of cobbles");
});

test("a parking bay beside the road is roadway to the kerb, a car park behind the pavement is not", () => {
  const bay = { type: "patio", x: T, y: T, w: 2 * T, h: T, properties: { surface: "asphalt" } }, map = "1111\n1111\n0000";
  const marks = kerbs(scene(map, [bay]));
  assert.ok(marks.some((m) => m.x1 - m.x0 > T && m.y0 < T && m.y1 > T), "behind the bay");
  assert.ok(!marks.some((m) => covers(m, 2 * T, 2 * T)), "open to the road");
  assert.ok(Math.abs(total(marks) - total(kerbs(scene("1111\n1001\n0000")))) < 1e-6);
  const park = kerbs(scene("1111\n1111\n1111\n0000", [{ ...bay, y: 0 }]));
  assert.ok(park.every((m) => m.y0 > 2 * T));
});

test("crosswalks: a mark every two cells of depth, turned with the street", () => {
  const across = scene("1111\n0330\n0330\n1111").filter((m) => m.mark === "zebra");
  assert.deepEqual(across.map((m) => [m.x0, m.y0, m.x1, m.y1]), [[T, T, 3 * T, 2 * T], [T, 2 * T, 3 * T, 3 * T]]);
  const down = scene("1001\n1331\n1331\n1001").filter((m) => m.mark === "zebra");
  assert.deepEqual(down.map((m) => [m.x0, m.y0, m.x1, m.y1].map(Math.round)), [[T, T, 2 * T, 3 * T], [2 * T, T, 3 * T, 3 * T]]);
});

test("the dirt at the foot of a wall leaves the doors clean, and fades beside them", () => {
  const house = { type: "house", x: 0, y: 0, w: 6 * T, h: T, properties: { front: "s" } };
  const foot = scene("######\n111111", [house]).filter((m) => m.mark === "foot");
  assert.ok(foot.every((m) => m.y0 === T && (m.x1 <= 86 || m.x0 >= 106)));
  assert.deepEqual([Math.min(...foot.map((m) => m.x0)), Math.max(...foot.map((m) => m.x1))], [0, 6 * T]);
  for (const x of [86, 106]) for (const m of foot) for (const p of m.quad) if (p[0] === x) assert.equal(p[5], 10, "nothing of it shows there");
  assert.equal(Math.max(...foot.flatMap((m) => m.quad.map((p) => p[5]))), 11);
});

test("the ground's brightness: smooth, within 6 %, by place alone", () => {
  let low = 2, high = 0;
  for (let y = 0; y < 272 * T; y += 97) for (let x = 0; x < 400 * T; x += 89) {
    const s = groundShade(x, y);
    low = Math.min(low, s); high = Math.max(high, s);
    assert.ok(Math.abs(groundShade(x + 1, y) - s) < 0.0015 && Math.abs(groundShade(x, y + 1) - s) < 0.0015);
  }
  assert.ok(low >= 0.94 && low < 0.96 && high <= 1.06 && high > 1.04, `${low} to ${high}`);
  for (let x = 0; x < 40; x++) assert.ok(Math.abs(groundShade(288 * x - 1e-6, 500) - groundShade(288 * x, 500)) < 1e-6, "over the noise's own borders too");
});

test("a mark: its place in the picture, turned and mirrored, always wound the same way", () => {
  const [x, y, w, h] = MARKS.drain, U = (n) => 1 + (1536 + n) / 2048, V = (n) => (512 + n) / 1024;
  assert.deepEqual(mark("drain", 100, 50, 12, 6).quad.map((p) => p.slice(0, 5)), [[94, 47, 0.8, U(x), V(y)], [106, 47, 0.8, U(x + w), V(y)], [106, 53, 0.8, U(x + w), V(y + h)], [94, 53, 0.8, U(x), V(y + h)]]);
  for (let turn = 0; turn < 4; turn++) for (const flip of [false, true]) {
    const q = mark("drain", 100, 50, 12, 6, { turn, flip }).quad;
    assert.ok(q.reduce((n, a, i) => { const b = q[(i + 1) % 4]; return n + a[0] * b[1] - b[0] * a[1]; }, 0) > 0);
  }
  const line = paintLine("line", 10, 0, 12, 150);
  assert.deepEqual(line.map((m) => [m.x0, m.y0, m.x1, m.y1]), [[10, 0, 12, 50], [10, 50, 12, 100], [10, 100, 12, 150]]);
});

const files = (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url)));
const map = await loadTiled("city.tmj", { loadJson: async (u) => files(u), loadImage: async () => null });
const city = () => groundScene({ cols: map.cols, rows: map.rows, tile: T, idAt: (c, r) => map.tileAt("ground", c, r)?.id, builtAt: (c, r) => !!map.tileAt("buildings", c, r), objects: map.objects, stops: [] });
test("the city: wear always the same, never on a crosswalk, a building or before a door; the kerbs between pavement and road", () => {
  const marks = city(), id = (c, r) => map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r);
  assert.deepEqual(marks, city());
  const doors = new Set(map.objects.filter((o) => o.type === "door").map((o) => { const [dx, dy] = { s: [0, 4], n: [0, -4], e: [4, 0], w: [-4, 0] }[o.properties.face] ?? [0, 0]; return `${Math.floor((o.x + dx) / T)},${Math.floor((o.y + dy) / T)}`; }));
  const wear = marks.filter((m) => !/^(kerb|foot|zebra)/.test(m.mark));
  assert.ok(wear.length > 2000 && marks.length < 16000, `${wear.length} of ${marks.length}`);
  for (const m of wear) for (let r = Math.floor(m.y0 / T); r * T < m.y1; r++) for (let c = Math.floor(m.x0 / T); c * T < m.x1; c++)
    if (id(c, r) === 3 || built(c, r) || doors.has(`${c},${r}`)) assert.fail(`${m.mark} at ${c},${r}`);
  const bays = new Set(map.objects.filter((o) => ["patio", "cover"].includes(o.type) && o.properties.surface === "asphalt").flatMap((o) => { const out = []; for (let y = o.y; y < o.y + o.h; y += T) for (let x = o.x; x < o.x + o.w; x += T) out.push(`${Math.floor(x / T)},${Math.floor(y / T)}`); return out; }));
  for (const m of kerbs(marks)) {
    const x = (m.x0 + m.x1) / 2, y = (m.y0 + m.y1) / 2, flat = m.x1 - m.x0 > m.y1 - m.y0, by = (d) => { const c = Math.floor((x + (flat ? 0 : d)) / T), r = Math.floor((y + (flat ? d : 0)) / T); return id(c, r) === 0 || bays.has(`${c},${r}`) ? "road" : id(c, r) === 1 || id(c, r) === 5 ? "pavement" : id(c, r); };
    assert.deepEqual([by(-6), by(6)].sort(), ["pavement", "road"], `kerb at ${x},${y}`);
  }
});
