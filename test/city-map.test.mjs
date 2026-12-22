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

const KINDS = ["tienda", "panaderia", "drogueria", "corrientazo", "banco", "cine", "taller", "gasolinera"];
for (const seed of [7, 8]) test(`shops (seed ${seed})`, async () => {
  const city = makeCity(seed);
  const m = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? city.tmj : city.tsj, loadImage: async () => null });
  const floorsOf = (c, r) => m.tileAt("buildings", c, r)?.properties.floors;
  const ground = (c, r) => m.tileAt("ground", c, r).id;
  const cells = (o) => { const out = []; for (let r = o.y / 32; r < (o.y + o.h) / 32; r++) for (let c = o.x / 32; c < (o.x + o.w) / 32; c++) out.push([c, r]); return out; };
  const beside = (o, f) => {
    const [dc, dr] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[f];
    const inside = cells(o), has = new Set(inside.map(String));
    return inside.map(([c, r]) => [c + dc, r + dr]).filter((p) => !has.has(String(p)));
  };
  const walkFaces = (o) => [..."nsew"].filter((f) => beside(o, f).every(([c, r]) => ground(c, r) === 1 && !floorsOf(c, r))).join("");
  const shops = m.objects.filter((o) => o.type !== "pump"), pumps = m.objects.filter((o) => o.type === "pump");
  const of = (k) => shops.filter((o) => o.type === k);
  assert.deepEqual([...new Set(shops.map((o) => o.type))].sort(), [...KINDS].sort());
  assert.equal(of("cine").length, 2);
  assert.equal(of("gasolinera").length, 2);
  assert.equal(pumps.length, 4);
  for (const o of shops) {
    const at = `${o.type} ${o.x / 32},${o.y / 32}`;
    for (const [c, r] of cells(o)) assert.equal(floorsOf(c, r), o.properties.floors, at);
    assert.match(o.properties.faces, /^(?=.)n?s?e?w?$/, at);
    if (o.type === "gasolinera") {
      for (const f of o.properties.faces) for (const [c, r] of beside(o, f)) assert.ok(ground(c, r) === 7 && !floorsOf(c, r), `forecourt ${at}`);
    } else {
      assert.equal(o.properties.faces, walkFaces(o), at);
      const low = ["tienda", "taller"].includes(o.type), high = o.type === "banco";
      if (low) assert.ok(o.properties.floors <= 3, at);
      if (high) assert.ok(o.properties.floors >= 4, at);
      if (o.type === "cine") assert.ok(o.properties.floors >= 3, at);
    }
  }
  for (const p of pumps) {
    assert.deepEqual([p.w, p.h], [32, 32]);
    assert.ok(ground(p.x / 32, p.y / 32) === 7 && !floorsOf(p.x / 32, p.y / 32), `pump ${p.x / 32},${p.y / 32}`);
  }
  for (const [i, a] of pumps.entries()) for (const b of pumps.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 32, "adjacent pumps");
  const apart = ([a, b]) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2) / 32;
  assert.ok(apart(of("cine")) > 30 && apart(of("gasolinera")) > 30, `${apart(of("cine"))} ${apart(of("gasolinera"))}`);

  // Eligible = the generator's building lots with a sidewalk side; the lots themselves are checked to be every building inside the ring.
  const lotCells = city.lots.flatMap((l) => cells({ x: l.x * 32, y: l.y * 32, w: l.w * 32, h: l.h * 32 }));
  const kiosks = of("gasolinera").flatMap(cells);
  let built = 0;
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) if (floorsOf(c, r)) built++;
  assert.equal(new Set([...lotCells, ...kiosks].map(String)).size, built);
  assert.equal(lotCells.length + kiosks.length, built);
  const eligible = city.lots.filter((l) => walkFaces({ x: l.x * 32, y: l.y * 32, w: l.w * 32, h: l.h * 32 })).length;
  const share = (shops.length - 2) / eligible;
  assert.ok(share >= 0.25 && share <= 0.45, `share ${share}`);
});
