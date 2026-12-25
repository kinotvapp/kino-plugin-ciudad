import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readPng } from "./png.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { MARKS, footingOf, groundScene, groundShade, mark, paintLine } from "../game/ground.mjs";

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
  for (const x of [86, 106]) for (const m of foot) for (const p of m.quad) if (p[0] === x) assert.equal(p[5], 0, "nothing of it shows there");
  assert.equal(Math.max(...foot.flatMap((m) => m.quad.map((p) => p[5]))), 1);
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

// The normal maps: n.x, n.y in R and G (128 flat, 127 a unit), the gloss in B.
const sheet = (name) => readPng(new URL(`../tools/sheets/${name}.png`, import.meta.url));
const rgb = (p) => [p >>> 24, (p >>> 16) & 255, (p >>> 8) & 255];
for (const name of ["ground", "roofs", "props"]) test(`${name}-normal.png: the size of ${name}.png, opaque, no normal longer than 1`, () => {
  const a = sheet(name), n = sheet(`${name}-normal`);
  assert.deepEqual([n.width, n.height], [a.width, a.height]);
  for (let y = 0; y < n.height; y++) for (let x = 0; x < n.width; x++) {
    const p = n.px(x, y), [r, g] = rgb(p);
    if ((p & 255) !== 255 || Math.hypot(r - 128, g - 128) > 127.8) assert.fail(`${x},${y}: ${p.toString(16)}`);
  }
});

test("ground-normal.png: its gutters go on with the neighbouring normals", () => {
  const { px } = sheet("ground-normal");
  for (const [i0, j0, n] of [[0, 0, 4], [4, 0, 4], [8, 0, 4], [12, 0, 4], [0, 4, 4], [4, 4, 4], [8, 4, 2], [10, 4, 2], [8, 6, 2], [10, 6, 1], [11, 6, 1], [10, 7, 1], [11, 7, 1]]) {
    const side = n * 112, art = (u, v) => { const [i, j] = [(u + side) % side, (v + side) % side]; return px((i0 + Math.floor(i / 112)) * 128 + 8 + (i % 112), (j0 + Math.floor(j / 112)) * 128 + 8 + (j % 112)); };
    for (let y = 0; y < n * 128; y++) for (let x = 0; x < n * 128; x++)
      if (px(i0 * 128 + x, j0 * 128 + y) !== art(Math.floor(x / 128) * 112 + (x % 128) - 8, Math.floor(y / 128) * 112 + (y % 128) - 8)) assert.fail(`surface at ${i0},${j0}, pixel ${x},${y}`);
  }
});

// Each surface by itself: across surfaces the count of each side differs with their tone. Glass, dark by nature, aside.
test("no light is baked in: on every surface, what faces up-left is no brighter than what faces down-right", () => {
  const blocks = [...[0, 1, 2, 3, 4, 5].map((i) => [(i % 4) * 512, Math.floor(i / 4) * 512, 512]),
    ...[[0, 0, 2], [2, 0, 2], [0, 2, 2], [2, 2, 1], [3, 2, 1], [2, 3, 1], [3, 3, 1]].map(([i, j, n]) => [1024 + i * 128, 512 + j * 128, n * 128])];
  const pieces = [120, 120, 120, 120, 56, 56, 120, 120, 56, 120, 120, 120, 120, ...Array(24).fill(120), 56, 56, 56];
  let x = 0;
  const roofs = pieces.map((side) => [(x += side) - side, 0, side]);
  // then the facades: the city's eleven, and the barrio's, two to a column
  for (let i = 0; i < 11; i++, x += 120) roofs.push([x, 0, 120]);
  for (let i = 0; i < 24; i++, x += 120) roofs.push([x, 0, 120, 56], [x, 56, 120, 56]);
  for (let i = 0; i < 2; i++, x += 120) roofs.push([x, 0, 120]); // the owner's signs
  assert.equal(x, sheet("roofs").width);
  for (const [name, list] of [["ground", blocks], ["roofs", roofs]]) {
    const a = sheet(name), n = sheet(`${name}-normal`);
    for (const [x0, y0, side, high = side] of list) {
      const sum = [0, 0], count = [0, 0];
      for (let y = y0; y < y0 + high; y++) for (let x = x0; x < x0 + side; x++) {
        const p = a.px(x, y), [r, g] = rgb(n.px(x, y)), lean = r + g - 256;
        if ((p & 255) < 255 || Math.abs(lean) < 13) continue;
        const [R, G, B] = rgb(p), way = lean < 0 ? 0 : 1;
        sum[way] += 0.299 * R + 0.587 * G + 0.114 * B; count[way]++;
      }
      if (Math.min(...count) < 50) continue;
      const off = sum[0] / count[0] / (sum[1] / count[1]) - 1;
      assert.ok(Math.abs(off) < 0.02, `${name} at ${x0},${y0}: ${(100 * off).toFixed(1)} %`);
    }
  }
});

test("what is underfoot: the ground, what is laid over it, and how much of a park is round it", () => {
  const ids = [0, 1, 2, 3, 5, 6, 7], cols = 40, rows = 40;
  // the first row has one of each ground; from row 10 down all is grass, the right half of it built over
  const at = (x, y, w, h, type, properties = {}) => ({ type, x: x * 32, y: y * 32, w: w * 32, h: h * 32, properties });
  const f = footingOf({ cols, rows, tile: 32, idAt: (c, r) => (r >= 10 ? 2 : r === 0 ? ids[c] ?? 1 : 1), builtAt: (c, r) => r >= 10 && c >= 30,
    objects: [at(0, 2, 1, 1, "cover", { surface: "slab" }), at(1, 2, 1, 1, "cover", { surface: "cobble" }), at(2, 2, 1, 1, "cover", { surface: "soil" }), at(3, 2, 1, 1, "cover", { surface: "grass" }),
      at(4, 2, 1, 1, "cover", { surface: "asphalt" }), at(5, 2, 1, 1, "court"), at(6, 2, 1, 1, "court", { dirt: true }), at(7, 2, 1, 1, "cover", { surface: "stairs" }),
      { type: "path", x: 16, y: 4 * 32 + 16, properties: { width: 32 }, polyline: [{ x: 0, y: 0 }, { x: 160, y: 0 }] }] });
  const on = (c, r) => f.at(c * 32 + 5, r * 32 + 27);
  assert.deepEqual(ids.map((_, c) => on(c, 0)), ["road", "tile", "grass", "road", "tile", "grass", "earth"]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((c) => on(c, 2)), ["tile", "tile", "earth", "grass", "road", "grass", "earth", "tile"]);
  assert.deepEqual([on(0, 4), on(5, 4), on(7, 4), on(0, 5)], ["earth", "earth", "tile", "tile"]);
  const share = (c, r) => f.park(c * 32 + 16, r * 32 + 16);
  assert.equal(share(15, 25), 1, "the middle of a lawn");
  assert.equal(share(15, 5), 0, "paving, with a little green near");
  assert.ok(share(15, 10) > 0.2 && share(15, 10) < 0.9, `its edge ${share(15, 10)}`);
  assert.equal(share(35, 25), 0, "built over");
  assert.equal(f.park(-50, 9999), f.park(0, 39 * 32), "off the map");
});

