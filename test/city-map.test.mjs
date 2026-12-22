import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneCells, laneRoad } from "../game/lanes.mjs";
import { makeCity, PROP_BOX } from "../tools/make_city.mjs";
import { PROPS } from "../game/props.mjs";

const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const N = 112, W = 168, CITY = 107; // rows, columns, columns that are still the old centre
const gid = (c, r) => map.tileAt("ground", c, r)?.id;
const bld = (c, r) => map.tileAt("buildings", c, r);
const isRoad = (c, r) => c >= 0 && r >= 0 && c < W && r < N && laneRoad(map)(c, r); // lane road: no corner aprons

test("deterministic", () => {
  assert.deepEqual(makeCity(7), makeCity(7));
  assert.notDeepEqual(makeCity(8), makeCity(7));
});

test("committed asset equals the generator output and records the seed", () => {
  const tmj = JSON.parse(readFileSync(new URL("../game/assets/city.tmj", import.meta.url)));
  assert.deepEqual(tmj, makeCity(7).tmj);
  assert.equal(map.properties.seed, 7);
});

test("168x112 with ground on every cell", () => {
  assert.equal(map.cols, W);
  assert.equal(map.rows, N);
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) assert.ok(map.tileAt("ground", c, r), `no ground ${c},${r}`);
});

test("tileset matches the Bogotá tileset", () => {
  const a = JSON.parse(readFileSync(new URL("../game/assets/city.tsj", import.meta.url)));
  const b = JSON.parse(readFileSync(new URL("../tools/maps/bogota_centro.tsj", import.meta.url)));
  assert.deepEqual(a.tiles, b.tiles);
});

// the cells `d` in from the map's border
const edge = (d) => [
  ...Array.from({ length: W - 2 * d }, (_, i) => [[i + d, d], [i + d, N - 1 - d]]),
  ...Array.from({ length: N - 2 * d }, (_, i) => [[d, i + d], [W - 1 - d, i + d]]),
].flat();

test("outer ring is buildings", () => {
  for (const [c, r] of edge(0)) assert.ok(bld(c, r)?.properties.solid, `${c},${r}`);
});

test("every road cell is 2 or 3 wide across and straight", () => {
  // a road cell must sit in a full-length row band or column band (no staircases, no stubs)
  const colBand = new Set(), rowBand = new Set();
  for (let c = 0; c < W; c++) if ([...Array(N).keys()].filter((r) => r > 2 && r < N - 3).every((r) => isRoad(c, r))) colBand.add(c);
  for (let r = 0; r < N; r++) if ([...Array(W).keys()].filter((c) => c > 2 && c < W - 3).every((c) => isRoad(c, r))) rowBand.add(r);
  const widths = (bands) => { const w = []; let run = 0; for (let i = 0; i <= W; i++) { if (bands.has(i)) run++; else if (run) { w.push(run); run = 0; } } return w; };
  for (const w of [...widths(colBand), ...widths(rowBand)]) assert.ok(w === 2 || w === 3, `band width ${w}`);
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) if (isRoad(c, r)) assert.ok(colBand.has(c) || rowBand.has(r), `stray road ${c},${r}`);
});

test("buildings never touch asphalt", () => {
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) {
    if (!bld(c, r)) continue;
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const id = gid(c + dc, r + dr);
      assert.ok(id !== 0 && id !== 3, `building ${c},${r} touches road`);
    }
  }
});

test("spawn is a sidewalk with no lane beside it", () => {
  const lc = laneCells(buildLanes(W, N, isRoad));
  const { spawnCol: c, spawnRow: r } = map.properties;
  assert.equal(gid(c, r), 1);
  assert.equal(bld(c, r), null);
  for (const [dc, dr] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) assert.equal(lc[(r + dr) * W + c + dc], 0);
});

test("a park and a plaza exist", () => {
  let green = 0, plaza = 0, trees = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) { const id = gid(c, r); if (id === 2 || id === 6) green++; if (id === 6) trees++; if (id === 5) plaza++; }
  assert.ok(trees >= 15, `trees ${trees}`);
  assert.ok(green >= 60, `green ${green}`);
  assert.ok(plaza >= 60, `plaza ${plaza}`);
});

test("buildings vary", () => {
  const floors = new Set(), styles = new Set();
  let cells = 0, low = 0;
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < W - 1; c++) {
    const b = bld(c, r);
    if (!b) continue;
    floors.add(b.properties.floors); styles.add(b.properties.style);
    cells++; if (b.properties.floors <= 3) low++;
  }
  assert.ok(floors.size >= 6, `floors ${[...floors]}`);
  assert.equal(styles.size, 4);
  assert.ok(low / cells >= 0.3, `low share ${(low / cells).toFixed(2)}`);
});

test("building floors match the design: ring is 2 floors, tallest is 8, the centre has no 1", () => {
  for (const [c, r] of edge(0)) assert.equal(bld(c, r).properties.floors, 2, `${c},${r}`);
  const hist = {};
  for (let r = 0; r < N; r++) for (let c = 0; c < CITY; c++) { const b = bld(c, r); if (b) hist[b.properties.floors] = (hist[b.properties.floors] || 0) + 1; }
  assert.equal(Math.max(...Object.keys(hist).map(Number)), 8, JSON.stringify(hist));
  assert.equal(hist[1], undefined, JSON.stringify(hist));
});

test("a 2-wide ring road runs inside two edge-sidewalk rows on all four sides; aprons at its corners and Ts are flipped asphalt", () => {
  for (let i = 3; i < W - 3; i++) for (const k of [3, 4, N - 5, N - 4]) assert.ok(isRoad(i, k), `row ${k} col ${i}`);
  for (let i = 3; i < N - 3; i++) for (const k of [3, 4, W - 5, W - 4]) assert.ok(isRoad(k, i), `col ${k} row ${i}`);
  for (const [c, r] of edge(1)) assert.equal(gid(c, r), 1, `outer edge sidewalk ${c},${r}`);
  let aprons = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) if (map.tileAt("ground", c, r).flipH) { aprons++; assert.equal(gid(c, r), 0); assert.ok(!isRoad(c, r), "apron is not lane road"); assert.ok(c === 2 || r === 2 || c === W - 3 || r === N - 3); }
  assert.equal(aprons, 4 * 7 + 26 * 4 + 4 * 5, "7 apron cells per corner, 4 per T of a 2-wide street (26), 5 per avenue T (4)");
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
  const inShops = m.objects.filter((o) => o.layer === "shops");
  const shops = inShops.filter((o) => o.type !== "pump"), pumps = inShops.filter((o) => o.type === "pump");
  const centre = shops.filter((o) => o.x < CITY * 32);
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
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < CITY; c++) if (floorsOf(c, r)) built++;
  assert.equal(new Set([...lotCells, ...kiosks].map(String)).size, built);
  assert.equal(lotCells.length + kiosks.length, built);
  const eligible = city.lots.filter((l) => walkFaces({ x: l.x * 32, y: l.y * 32, w: l.w * 32, h: l.h * 32 })).length;
  const share = (centre.length - 2) / eligible;
  assert.ok(share >= 0.25 && share <= 0.45, `share ${share}`);
});

test("the generator's prop boxes cover the cut art and its footprints", () => {
  assert.deepEqual(Object.keys(PROP_BOX).sort(), Object.keys(PROPS).sort());
  for (const [type, p] of Object.entries(PROPS)) {
    const b = PROP_BOX[type];
    assert.ok(p.w <= b.w && p.h <= b.h, `${type} art`);
    assert.equal(b.variants, p.cells.length, `${type} variants`);
    if (!p.solid) continue;
    const [dx, dy, w, h] = b.solid;
    assert.ok(p.solid.dx >= dx && p.solid.dy >= dy && p.solid.dx + p.solid.w <= dx + w && p.solid.dy + p.solid.h <= dy + h, `${type} solid`);
  }
});

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// Floods an 8x8 box from the sidewalks in 2 u steps; returns a check that nearly all free room of a rect is reached.
function flood(ground, solidTile, rects) {
  const S = 2, cw = (W * 32) / S, ch = (N * 32) / S, blocked = new Uint8Array(cw * ch), seen = new Uint8Array(cw * ch), todo = [];
  // a box centred on a node hits a rect when the node is within 4 u of it
  const block = (r) => { for (let y = Math.max(0, Math.floor((r.y - 4) / S) + 1); y * S < r.y + r.h + 4 && y < ch; y++) for (let x = Math.max(0, Math.floor((r.x - 4) / S) + 1); x * S < r.x + r.w + 4 && x < cw; x++) blocked[y * cw + x] = 1; };
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) if (solidTile(c, r)) block({ x: c * 32, y: r * 32, w: 32, h: 32 });
  rects.forEach(block);
  const go = (i) => { if (!blocked[i] && !seen[i]) { seen[i] = 1; todo.push(i); } };
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (ground(Math.floor((x * S) / 32), Math.floor((y * S) / 32)) === 1) go(y * cw + x);
  while (todo.length) {
    const i = todo.pop(), x = i % cw;
    if (x) go(i - 1);
    if (x < cw - 1) go(i + 1);
    if (i >= cw) go(i - cw);
    if (i < cw * (ch - 1)) go(i + cw);
  }
  return (p, at) => {
    let free = 0, reached = 0;
    for (let y = p.y / S; y < (p.y + p.h) / S; y++) for (let x = p.x / S; x < (p.x + p.w) / S; x++) { const i = y * cw + x; if (!blocked[i]) { free++; reached += seen[i]; } }
    assert.ok(free > 0 && reached > 0.9 * free, `${at}: ${reached} of ${free}`);
  };
}

for (const seed of [7, 8]) test(`barrio (seed ${seed})`, async () => {
  const city = makeCity(seed);
  const m = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? city.tmj : city.tsj, loadImage: async () => null });
  const solidTile = (c, r) => !!m.tileAt("buildings", c, r);
  const ground = (c, r) => m.tileAt("ground", c, r).id;
  const layer = (name) => m.objects.filter((o) => o.layer === name);
  const cells = (o) => { const out = []; for (let r = Math.floor(o.y / 32); r * 32 < o.y + o.h; r++) for (let c = Math.floor(o.x / 32); c * 32 < o.x + o.w; c++) out.push([c, r]); return out; };
  const houses = layer("houses"), shops = layer("shops").filter((o) => o.x >= CITY * 32);
  const all = layer("props").filter((o) => o.x >= CITY * 32), of = (t) => all.filter((o) => o.type === t);
  const walls = of("wall"), patios = of("patio"), court = of("court"), points = all.filter((o) => o.point);

  // houses cover exactly the barrio's building cells inside the ring, and each front is a sidewalk
  const covered = houses.flatMap(cells).map(String);
  assert.equal(new Set(covered).size, covered.length, "houses overlap");
  const built = [];
  for (let r = 1; r < N - 1; r++) for (let c = CITY; c < W - 1; c++) if (solidTile(c, r)) built.push(String([c, r]));
  assert.deepEqual(covered.sort(), built.sort());
  assert.ok(houses.length > 100, `houses ${houses.length}`);
  for (const o of houses) {
    const p = o.properties, at = `house ${o.x / 32},${o.y / 32}`;
    for (const [c, r] of cells(o)) assert.equal(m.tileAt("buildings", c, r).properties.floors, p.floors, at);
    assert.ok([3, 4].includes(o.w / 32) && [3, 4].includes(o.h / 32) && [1, 2].includes(p.floors), at);
    const row = p.front === "n" ? o.y / 32 - 1 : (o.y + o.h) / 32;
    for (let c = o.x / 32; c < (o.x + o.w) / 32; c++) assert.ok(ground(c, row) === 1 && !solidTile(c, row), `${at} front`);
  }

  assert.ok(shops.length >= 6 && shops.length <= 8, `shops ${shops.length}`);
  for (const s of shops) {
    assert.ok(["tienda", "panaderia", "drogueria"].includes(s.type));
    const h = houses.find((o) => o.x === s.x && o.y === s.y && o.w === s.w && o.h === s.h);
    assert.deepEqual([h?.properties.floors, h?.properties.roof, h?.properties.garage, s.properties.floors], [2, "flat", false, 2]);
    assert.ok(s.properties.faces.includes(h.properties.front) && s.properties.faces.length === 2, `corner ${s.properties.faces}`);
  }

  assert.equal(patios.length, houses.length);
  for (const p of patios) {
    assert.ok(["grass", "tile", "earth"].includes(p.properties.surface));
    for (const [c, r] of cells(p)) assert.ok(ground(c, r) === 7 && !solidTile(c, r), `patio ${c},${r}`);
  }
  for (const w of walls) {
    assert.equal(Math.min(w.w, w.h), 4);
    for (const [c, r] of cells(w)) assert.ok(!solidTile(c, r) && ground(c, r) === 7, `wall ${c},${r}`);
  }

  // ground props: clear of each other, walls and buildings; off the road; solid parts off the sidewalk
  const box = (o) => ({ x: o.x - PROP_BOX[o.type].w / 2, y: o.y - PROP_BOX[o.type].h / 2, w: PROP_BOX[o.type].w, h: PROP_BOX[o.type].h });
  const foot = (o) => { const s = PROP_BOX[o.type].solid; return s && { x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] }; };
  const onGround = points.filter((o) => o.properties.z === undefined);
  for (const [i, o] of onGround.entries()) {
    const b = box(o), at = `${o.type} ${o.x},${o.y}`;
    for (const q of onGround.slice(i + 1)) assert.ok(!overlap(b, box(q)), `${at} overlaps ${q.type}`);
    for (const w of walls) assert.ok(!overlap(b, w), `${at} in a wall`);
    for (const [c, r] of cells(b)) assert.ok(!solidTile(c, r) && ground(c, r) !== 0 && ground(c, r) !== 3, `${at} on ${c},${r}`);
    if (foot(o)) for (const [c, r] of cells(foot(o))) assert.notEqual(ground(c, r), 1, `${at} solid on a sidewalk`);
  }
  for (const t of of("tank")) {
    const h = houses.find((o) => t.x > o.x && t.x < o.x + o.w && t.y > o.y && t.y < o.y + o.h);
    assert.ok(h && h.properties.roof === "flat" && t.properties.z === h.properties.floors * 32, `tank ${t.x},${t.y}`);
    const b = box(t);
    assert.ok(b.x >= h.x && b.y >= h.y && b.x + b.w <= h.x + h.w && b.y + b.h <= h.y + h.h, "tank inside its roof");
    assert.ok(!shops.some((s) => s.x === h.x && s.y === h.y), "no tank on a shop");
  }

  const reach = flood(ground, solidTile, [...walls, ...onGround.map(foot).filter(Boolean)]);
  for (const p of patios) reach(p, `patio ${p.x / 32},${p.y / 32}`);

  // the park: one court about 9x6, its goal at the north end, playground, benches, bins and trees
  assert.equal(court.length, 1);
  assert.deepEqual([court[0].w, court[0].h], [9 * 32, 6 * 32]);
  for (const t of ["goal", "slide", "swing"]) assert.equal(of(t).length, 1, t);
  const goal = of("goal")[0];
  assert.deepEqual([goal.x, goal.y < court[0].y + 32], [court[0].x + court[0].w / 2, true]);
  assert.ok(of("bench").length >= 2 && of("bin").length >= 1 && of("tree").length + of("tree-small").length >= 6);
  let green = 0;
  for (let r = 0; r < N; r++) for (let c = CITY; c < W; c++) if (ground(c, r) === 2) green++;
  assert.ok(green > 30, `park grass ${green}`);
});

for (const seed of [7, 8]) test(`empty lots, park and plaza (seed ${seed})`, async () => {
  const city = makeCity(seed);
  const m = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? city.tmj : city.tsj, loadImage: async () => null });
  const ground = (c, r) => m.tileAt("ground", c, r).id, built = (c, r) => !!m.tileAt("buildings", c, r);
  const all = m.objects.filter((o) => o.layer === "props"), points = all.filter((o) => o.point && o.properties.z === undefined);
  const box = (o) => ({ x: o.x - PROP_BOX[o.type].w / 2, y: o.y - PROP_BOX[o.type].h / 2, w: PROP_BOX[o.type].w, h: PROP_BOX[o.type].h });
  const foot = (o) => { const s = PROP_BOX[o.type].solid; return s && { x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] }; };
  const inArea = (a, o) => { const x = o.point ? o.x : o.x + o.w / 2, y = o.point ? o.y : o.y + o.h / 2; return x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h; };
  const px = (l) => ({ x: l.x * 32, y: l.y * 32, w: l.w * 32, h: l.h * 32 });
  const within = (a, area) => a.x >= area.x && a.y >= area.y && a.x + a.w <= area.x + area.w && a.y + a.h <= area.y + area.h;
  const rects = all.filter((o) => o.type === "wall" || o.type === "booth");

  assert.deepEqual([...new Set(city.uses.map((u) => u.use))].filter((u) => u !== "trees").sort(), ["food", "garden", "gym", "parking", "pocket", "site"]);
  for (const { lot, use } of city.uses) {
    const area = px(lot), at = `${use} ${lot.x},${lot.y}`, mine = all.filter((o) => inArea(area, o));
    assert.equal(use === "trees", !lot.faces, at);
    assert.ok(mine.some((o) => o.point), `${at} empty`);
    for (const o of mine) assert.ok(within(o.point ? box(o) : o, area), `${at} ${o.type} leaves the lot`);
  }
  for (const [name, area] of [["park", px(city.park)], ["plaza", px(city.plaza)]]) for (const o of all.filter((o) => inArea(area, o))) assert.ok(within(box(o), area), `${name} ${o.type}`);
  const inPlaza = (t) => points.filter((o) => o.type === t && inArea(px(city.plaza), o));
  const statue = inPlaza("statue")[0];
  assert.deepEqual([statue.x, statue.y], [(city.plaza.x + city.plaza.w / 2) * 32, (city.plaza.y + city.plaza.h / 2) * 32]);
  assert.equal(inPlaza("fountain").length, 2);
  const trees = points.filter((o) => (o.type === "tree" || o.type === "tree-small") && inArea(px(city.park), o));
  assert.ok(trees.length >= 10 && trees.length <= 16, `park trees ${trees.length}`);
  for (const o of trees) { const f = foot(o); assert.ok([f.y, f.y + f.h - 1].every((y) => ground(Math.floor(o.x / 32), Math.floor(y / 32)) === 6), `trunk ${o.x},${o.y}`); }
  for (const { lot } of city.uses.filter((u) => u.use === "parking")) {
    const n = points.filter((o) => (o.type === "car" || o.type === "moto") && inArea(px(lot), o)).length;
    assert.ok(n < lot.w && n >= 0.6 * lot.w && n <= 0.8 * lot.w, `parking ${lot.x},${lot.y}: ${n} of ${lot.w}`);
  }
  for (const t of ["slide", "swing"]) assert.ok(points.some((o) => o.type === t && inArea(px(city.park), o)), `park ${t}`);
  assert.ok(points.some((o) => o.type === "goal") && points.some((o) => o.type === "goal-back"));

  const solids = [...points.map(foot).filter(Boolean), ...rects];
  for (const [i, a] of solids.entries()) {
    for (const b of solids.slice(i + 1)) assert.ok(!overlap(a, b), `solids overlap at ${a.x},${a.y}`);
    for (let r = Math.floor(a.y / 32); r * 32 < a.y + a.h; r++) for (let c = Math.floor(a.x / 32); c * 32 < a.x + a.w; c++) assert.ok(!built(c, r) && ground(c, r) !== 1, `solid on ${c},${r}`);
  }
  // the barrio test covers the walls between patios, which meet on purpose
  for (const [i, o] of points.entries()) for (const q of points.slice(i + 1)) assert.ok(!overlap(box(o), box(q)), `${o.type} ${o.x},${o.y} overlaps ${q.type}`);

  const reach = flood(ground, built, solids);
  for (const { lot, use } of city.uses) if (lot.faces) reach(px(lot), `${use} ${lot.x},${lot.y}`);
});
