import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneCells, laneRoad, DIR } from "../game/lanes.mjs";
import { CARRERA_30 } from "../tools/layout.mjs";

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

test("5-wide road: lanes on the outer columns", () => {
  const { L } = build(lattice(5, 14, 40));
  assert.ok(has(L, 18, 10, 2)); assert.ok(has(L, 22, 10, 0));
  for (const c of [19, 20, 21]) for (let d = 0; d < 4; d++) assert.ok(!has(L, c, 10, d));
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
  const isRoad = laneRoad(map);
  const L = buildLanes(map.cols, map.rows, isRoad, busways(map));
  const lc = laneCells(L);
  let road = 0, hit = 0;
  // Carrera 30's busway and median carry no lane on purpose, so they are counted on their own
  const top = CARRERA_30[0] + 2, inner = (c, r) => r >= top && r < top + 3;
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    if (inner(c, r)) { if (lc[r * map.cols + c]) assert.ok(L.nodes.every((n) => n.c !== c || n.r !== r || n.dir % 2 === 0), `a lane along the busway ${c},${r}`); } else if (isRoad(c, r)) { road++; if (lc[r * map.cols + c]) hit++; } else assert.equal(lc[r * map.cols + c], 0, `node off road ${c},${r}`);
  }
  assert.ok(hit / road >= 0.9, `coverage ${(100 * hit / road).toFixed(1)}%`);
});

test("City: no dead ends, so no U-turn links in the lane graph", async () => {
  const url = new URL("../game/assets/city.tmj", import.meta.url);
  const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const L = buildLanes(map.cols, map.rows, laneRoad(map), busways(map));
  const uturns = L.nodes.filter((n) => n.next.some((m) => L.nodes[m].dir === (n.dir + 2) % 4));
  assert.equal(uturns.length, 0, `${uturns.length} nodes link to the opposite direction`);
});

// A horizontal avenue on rows 6-10: `dots` are the refuges in its median (row 8), with up-down streets 2 and 3 wide.
const avenue = (W, refuges, cross) => Array.from({ length: 20 }, (_, r) => Array.from({ length: W }, (_, c) =>
  (cross.some(([x, w]) => c >= x && c < x + w) || (r >= 6 && r <= 10 && !(r === 8 && refuges.includes(c))) ? "#" : ".")).join(""));
// the streets run off the map's edges, where lanes turn around
const noUturn = (L) => assert.ok(L.nodes.every((n) => n.c === 0 || n.c === L.cols - 1 || n.r === 0 || n.r === L.rows - 1 || n.next.every((m) => L.nodes[m].dir !== (n.dir + 2) % 4)));

test("5-wide road: lanes on the outer cells, refuges in the median included", () => {
  const { L } = build(avenue(60, [12, 13, 18, 19, 40, 41, 46, 47], [[14, 2], [42, 3]]));
  for (let c = 0; c < 60; c++) {
    assert.ok(has(L, c, 6, 3) && has(L, c, 10, 1), `col ${c}`);
    if ([14, 15, 42, 43, 44].includes(c)) continue; // a junction: the cross street's lanes run through
    for (const r of [7, 8, 9]) for (let d = 0; d < 4; d++) assert.ok(!has(L, c, r, d), `${c},${r},${d}`);
    assert.ok(!has(L, c, 6, 1) && !has(L, c, 10, 3), `one way at ${c}`);
  }
  noUturn(L);
  assert.equal(L.jogs.size, 0);
});

// 5 wide up to column `end`, 3 wide (rows 7-9, centred) after it
const narrowing = (end, cross) => Array.from({ length: 20 }, (_, r) => Array.from({ length: 60 }, (_, c) =>
  (cross.some(([x, w]) => c >= x && c < x + w) || (r >= 7 && r <= 9) || (c < end && (r === 6 || r === 10)) ? "#" : ".")).join(""));
const reaches = (L, from, to) => { const seen = new Set([from]), todo = [from]; while (todo.length) for (const m of L.nodes[todo.pop()].next) if (!seen.has(m)) { seen.add(m); todo.push(m); } return seen.has(to); };
const turnsJogFree = (L) => L.nodes.forEach((n) => { if (L.jogs.has(n.r * L.cols + n.c)) for (const m of n.next) for (const x of L.nodes[m].next) assert.ok(!(L.nodes[x].c === n.c && L.nodes[x].r === n.r && L.nodes[x].dir === n.dir), "no wiggle"); });

for (const [name, end, cross] of [["mid-block", 30, [[4, 2], [52, 2]]], ["at a junction", 32, [[4, 2], [30, 2], [52, 2]]]]) {
  test(`5-wide meets 3-wide ${name}: each lane shifts one cell, both ways`, () => {
    for (const flip of [false, true]) {
      const rows = narrowing(end, cross).map((s) => (flip ? [...s].reverse().join("") : s));
      const { L } = build(rows), x = (c) => (flip ? 59 - c : c);
      noUturn(L); turnsJogFree(L);
      const [w5, w3] = [x(18), x(42)];
      // eastbound keeps to the south, westbound to the north, on whichever side the 5 wide is
      const [south, north] = [[L.at(w5, 10, 1), L.at(w3, 9, 1)], [L.at(w3, 7, 3), L.at(w5, 6, 3)]];
      for (const [from, to] of flip ? [south.reverse(), north.reverse()] : [south, north]) assert.ok(from >= 0 && to >= 0 && reaches(L, from, to), `flip ${flip}: ${from} to ${to}`);
      assert.ok(L.jogs.size > 0);
    }
  });
}
