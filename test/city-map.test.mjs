import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneCells, laneRoad } from "../game/lanes.mjs";
import { makeCity } from "../tools/make_city.mjs";

const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const N = 112;
const gid = (c, r) => map.tileAt("ground", c, r)?.id;
const bld = (c, r) => map.tileAt("buildings", c, r);
const isRoad = (c, r) => c >= 0 && r >= 0 && c < N && r < N && laneRoad(map)(c, r); // lane road: no corner aprons

test("deterministic", () => {
  assert.deepEqual(makeCity(7), makeCity(7));
  assert.notDeepEqual(makeCity(8), makeCity(7));
});

test("committed asset equals the generator output and records the seed", () => {
  const tmj = JSON.parse(readFileSync(new URL("../game/assets/city.tmj", import.meta.url)));
  assert.deepEqual(tmj, makeCity(7).tmj);
  assert.equal(map.properties.seed, 7);
});

test("112x112 with ground on every cell", () => {
  assert.equal(map.cols, N);
  assert.equal(map.rows, N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) assert.ok(map.tileAt("ground", c, r), `no ground ${c},${r}`);
});

test("tileset matches the Bogotá tileset", () => {
  const a = JSON.parse(readFileSync(new URL("../game/assets/city.tsj", import.meta.url)));
  const b = JSON.parse(readFileSync(new URL("../tools/maps/bogota_centro.tsj", import.meta.url)));
  assert.deepEqual(a.tiles, b.tiles);
});

test("outer ring is buildings", () => {
  for (let i = 0; i < N; i++) for (const [c, r] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) assert.ok(bld(c, r)?.properties.solid, `${c},${r}`);
});

test("every road cell is 2 or 3 wide across and straight", () => {
  // a road cell must sit in a full-length row band or column band (no staircases, no stubs)
  const colBand = new Set(), rowBand = new Set();
  for (let c = 0; c < N; c++) if ([...Array(N).keys()].filter((r) => r > 2 && r < N - 3).every((r) => isRoad(c, r))) colBand.add(c);
  for (let r = 0; r < N; r++) if ([...Array(N).keys()].filter((c) => c > 2 && c < N - 3).every((c) => isRoad(c, r))) rowBand.add(r);
  const widths = (bands) => { const w = []; let run = 0; for (let i = 0; i <= N; i++) { if (bands.has(i)) run++; else if (run) { w.push(run); run = 0; } } return w; };
  for (const w of [...widths(colBand), ...widths(rowBand)]) assert.ok(w === 2 || w === 3, `band width ${w}`);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (isRoad(c, r)) assert.ok(colBand.has(c) || rowBand.has(r), `stray road ${c},${r}`);
});

test("buildings never touch asphalt", () => {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!bld(c, r)) continue;
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const id = gid(c + dc, r + dr);
      assert.ok(id !== 0 && id !== 3, `building ${c},${r} touches road`);
    }
  }
});

test("spawn is a sidewalk with no lane beside it", () => {
  const lc = laneCells(buildLanes(N, N, isRoad));
  const { spawnCol: c, spawnRow: r } = map.properties;
  assert.equal(gid(c, r), 1);
  assert.equal(bld(c, r), null);
  for (const [dc, dr] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) assert.equal(lc[(r + dr) * N + c + dc], 0);
});

test("a park and a plaza exist", () => {
  let green = 0, plaza = 0, trees = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const id = gid(c, r); if (id === 2 || id === 6) green++; if (id === 6) trees++; if (id === 5) plaza++; }
  assert.ok(trees >= 15, `trees ${trees}`);
  assert.ok(green >= 60, `green ${green}`);
  assert.ok(plaza >= 60, `plaza ${plaza}`);
});

test("buildings vary", () => {
  const floors = new Set(), styles = new Set();
  let cells = 0, low = 0;
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) {
    const b = bld(c, r);
    if (!b) continue;
    floors.add(b.properties.floors); styles.add(b.properties.style);
    cells++; if (b.properties.floors <= 3) low++;
  }
  assert.ok(floors.size >= 6, `floors ${[...floors]}`);
  assert.equal(styles.size, 4);
  assert.ok(low / cells >= 0.3, `low share ${(low / cells).toFixed(2)}`);
});

test("building floors match the design: ring is 2 floors, tallest is 8, none is 1", () => {
  for (let i = 0; i < N; i++) for (const [c, r] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) assert.equal(bld(c, r).properties.floors, 2, `${c},${r}`);
  const hist = {};
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const b = bld(c, r); if (b) hist[b.properties.floors] = (hist[b.properties.floors] || 0) + 1; }
  assert.equal(Math.max(...Object.keys(hist).map(Number)), 8, JSON.stringify(hist));
  assert.equal(hist[1], undefined, JSON.stringify(hist));
});

test("a 2-wide ring road runs inside two edge-sidewalk rows on all four sides; aprons at its corners and Ts are flipped asphalt", () => {
  for (let i = 3; i < N - 3; i++) for (const k of [3, 4, N - 5, N - 4]) {
    assert.ok(isRoad(i, k), `row ${k} col ${i}`);
    assert.ok(isRoad(k, i), `col ${k} row ${i}`);
  }
  for (let i = 1; i < N - 1; i++) for (const [c, r] of [[i, 1], [i, N - 2], [1, i], [N - 2, i]]) assert.equal(gid(c, r), 1, `outer edge sidewalk ${c},${r}`);
  let aprons = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (map.tileAt("ground", c, r).flipH) { aprons++; assert.equal(gid(c, r), 0); assert.ok(!isRoad(c, r), "apron is not lane road"); assert.ok(c === 2 || r === 2 || c === N - 3 || r === N - 3); }
  assert.equal(aprons, 4 * 7 + 20 * 4 + 4 * 5, "7 apron cells per corner, 4 per T of a 2-wide street (20), 5 per avenue T (4)");
});
