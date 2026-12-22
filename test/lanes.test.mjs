import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneCells, DIR } from "../game/lanes.mjs";

const grid = (rows) => {
  const f = (c, r) => rows[r]?.[c] === "#";
  return { cols: rows[0].length, rows: rows.length, f };
};
const build = (rows) => { const g = grid(rows); return { ...g, L: buildLanes(g.cols, g.rows, g.f) }; };
const has = (L, c, r, d) => L.at(c, r, d) >= 0;
// lattice of w-wide streets starting at 4, 4+p, 4+2p ... on a size x size grid
const lattice = (w, p, size) => {
  const on = (x) => [0, 1, 2].some((k) => x >= 4 + k * p && x < 4 + k * p + w);
  return Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => (on(c) || on(r) ? "#" : ".")).join(""));
};

test("DIR order", () => assert.deepEqual(DIR, [[0, -1], [1, 0], [0, 1], [-1, 0]]));

test("2-wide street ring: west column drives south, east column north", () => {
  const { L } = build(lattice(2, 10, 30));
  // vertical street at cols 14,15, rows between the crossings
  assert.ok(has(L, 14, 10, 2)); assert.ok(!has(L, 14, 10, 0));
  assert.ok(has(L, 15, 10, 0)); assert.ok(!has(L, 15, 10, 2));
  // horizontal street at rows 14,15: north row drives west, south row east
  assert.ok(has(L, 10, 14, 3)); assert.ok(has(L, 10, 15, 1));
});

test("3-wide street: middle column has no node", () => {
  const { L } = build(lattice(3, 12, 36));
  assert.ok(has(L, 16, 10, 2)); assert.ok(has(L, 18, 10, 0));
  for (let d = 0; d < 4; d++) assert.ok(!has(L, 17, 10, d));
});

test("5-wide road: lanes on the two centre columns", () => {
  const { L } = build(lattice(5, 14, 40));
  assert.ok(has(L, 19, 10, 2)); assert.ok(has(L, 20, 10, 0));
  for (const c of [18, 21, 22]) for (let d = 0; d < 4; d++) assert.ok(!has(L, c, 10, d));
});

test("plus junction of two 2-wide streets: straight, right, left, never U-turn", () => {
  const { L } = build(lattice(2, 10, 30));
  const reach = new Set();
  const walk = (i, depth) => { const nd = L.nodes[i]; if (depth > 0) reach.add(`${nd.c},${nd.r},${nd.dir}`); if (depth < 5) nd.next.forEach((j) => walk(j, depth + 1)); };
  const start = L.at(14, 13, 2);
  assert.ok(start >= 0);
  walk(start, 0);
  assert.ok(reach.has("14,16,2"), "straight");
  assert.ok(reach.has("13,14,3"), "right (west)");
  assert.ok(reach.has("16,15,1"), "left (east)");
  for (const j of L.nodes[start].next) assert.notEqual(L.nodes[j].dir, 0);
  // only dead-end turnarounds may reverse; a node with a straight successor never does
  for (const nd of L.nodes) if (nd.next.some((j) => L.nodes[j].dir === nd.dir)) for (const j of nd.next) assert.notEqual(L.nodes[j].dir, (nd.dir + 2) % 4);
});

test("dead-end street turns around onto the opposite lane", () => {
  const rows = Array.from({ length: 14 }, (_, r) => (r < 12 ? "..##.." : "......"));
  const { L } = build(rows);
  assert.ok(L.nodes.length > 0);
  const last = L.nodes[L.at(2, 11, 2)];
  assert.deepEqual(last.next, [L.at(3, 11, 0)]);
  assert.ok(L.at(3, 0, 0) >= 0 && L.at(2, 0, 2) >= 0);
});

test("northbound dead end turns around looking west", () => {
  const rows = Array.from({ length: 14 }, (_, r) => (r < 12 ? "..##.." : "......"));
  const { L } = build(rows);
  assert.deepEqual(L.nodes[L.at(3, 0, 0)].next, [L.at(2, 0, 2)]);
});

test("prev is the exact inverse of next", () => {
  const { L } = build(lattice(2, 10, 30));
  L.nodes.forEach((n, i) => {
    for (const j of n.next) assert.ok(L.nodes[j].prev.includes(i));
    for (const j of n.prev) assert.ok(L.nodes[j].next.includes(i));
  });
});

test("every node has next and prev and sits on a road cell", () => {
  const rows = Array.from({ length: 24 }, (_, r) => Array.from({ length: 24 }, (_, c) => (c >= 5 && c < 7) || (c >= 16 && c < 18) || (r >= 5 && r < 7) || (r >= 16 && r < 18) ? "#" : ".").join(""));
  const { L, f } = build(rows);
  assert.ok(L.nodes.length > 0);
  for (const n of L.nodes) { assert.ok(n.next.length && n.prev.length); assert.ok(f(n.c, n.r)); }
  const lc = laneCells(L);
  assert.equal(lc.length, 24 * 24);
  assert.equal(lc[5 + 24 * 10], 1);
});

test("City: at least 90% of asphalt cells hold a node and no node is on a building, sidewalk or lot cell", async () => {
  const url = new URL("../game/assets/city.tmj", import.meta.url);
  const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const isRoad = (c, r) => { if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return false; const id = map.tileAt("ground", c, r)?.id; return (id === 0 || id === 3) && !map.tileAt("buildings", c, r); };
  const L = buildLanes(map.cols, map.rows, isRoad);
  const lc = laneCells(L);
  let road = 0, hit = 0;
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    if (isRoad(c, r)) { road++; if (lc[r * map.cols + c]) hit++; } else assert.equal(lc[r * map.cols + c], 0, `node off road ${c},${r}`);
  }
  assert.ok(hit / road >= 0.9, `coverage ${(100 * hit / road).toFixed(1)}%`);
});

test("City: no dead ends, so no U-turn links in the lane graph", async () => {
  const url = new URL("../game/assets/city.tmj", import.meta.url);
  const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const isRoad = (c, r) => { if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return false; const id = map.tileAt("ground", c, r)?.id; return (id === 0 || id === 3) && !map.tileAt("buildings", c, r); };
  const L = buildLanes(map.cols, map.rows, isRoad);
  const uturns = L.nodes.filter((n) => n.next.some((m) => L.nodes[m].dir === (n.dir + 2) % 4));
  assert.equal(uturns.length, 0, `${uturns.length} nodes link to the opposite direction`);
});
