import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneCells, laneRoad } from "../game/lanes.mjs";
import { makeCity, PROP_BOX } from "../tools/make_city.mjs";
import { buildSignals } from "../game/signals.mjs";
import { PROPS } from "../game/props.mjs";

const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const N = 168, W = 224, CITY = 107; // rows, columns, columns that are still the old centre
const OW = 168; // the city before the hillside barrio: its ring road still closes it at columns 163-164
const ZONE = 109; // first row of the green suburb
const APRONS = 286; // 8 corners and bends x 7, plus the Ts, plus 14 hillside bends; less two Ts that are now 4-ways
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

test("224x168 with ground on every cell", () => {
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
  // above the suburb a road cell must sit in a full-length row or column band (no staircases, no stubs)
  const colBand = new Set(), rowBand = new Set();
  for (let c = 0; c < W; c++) if ([...Array(ZONE).keys()].filter((r) => r > 2).every((r) => isRoad(c, r))) colBand.add(c);
  for (let r = 0; r < ZONE; r++) if ([...Array(W).keys()].filter((c) => c > 2 && c < OW - 3).every((c) => isRoad(c, r))) rowBand.add(r);
  const widths = (bands) => { const w = []; let run = 0; for (let i = 0; i <= W; i++) { if (bands.has(i)) run++; else if (run) { w.push(run); run = 0; } } return w; };
  for (const w of [...widths(colBand), ...widths(rowBand)]) assert.ok(w === 2 || w === 3, `band width ${w}`);
  for (let r = 0; r < ZONE; r++) for (let c = 0; c < W; c++) if (c < OW && isRoad(c, r)) assert.ok(colBand.has(c) || rowBand.has(r), `stray road ${c},${r}`);
  // the suburb's streets bend, so: every road cell lies in a 2x2 of road and no 3x3 is all road
  const square = (c, r, n) => Array.from({ length: n * n }, (_, i) => isRoad(c + i % n, r + Math.floor(i / n))).every(Boolean);
  for (let r = 0; r < N; r++) for (let c = r < ZONE ? OW : 0; c < W; c++) {
    if (isRoad(c, r)) assert.ok([[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([dc, dr]) => square(c + dc, r + dr, 2)), `narrow road ${c},${r}`);
    assert.ok(!square(c, r, 3), `wide road ${c},${r}`);
  }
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
  for (let r = 0; r < ZONE; r++) for (let c = 0; c < CITY; c++) { const b = bld(c, r); if (b) hist[b.properties.floors] = (hist[b.properties.floors] || 0) + 1; }
  assert.equal(Math.max(...Object.keys(hist).map(Number)), 8, JSON.stringify(hist));
  assert.equal(hist[1], undefined, JSON.stringify(hist));
});

test("a 2-wide ring road runs inside two edge-sidewalk rows on all four sides; aprons at its corners and Ts are flipped asphalt", () => {
  for (let i = 3; i < OW - 3; i++) for (const k of [3, 4, N - 5, N - 4]) assert.ok(isRoad(i, k), `row ${k} col ${i}`);
  for (let i = 3; i < N - 3; i++) for (const k of [3, 4, OW - 5, OW - 4]) assert.ok(isRoad(k, i), `col ${k} row ${i}`);
  for (const [c, r] of edge(1)) if (c < OW - 2) assert.equal(gid(c, r), 1, `outer edge sidewalk ${c},${r}`);
  let aprons = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) if (map.tileAt("ground", c, r).flipH) { aprons++; assert.equal(gid(c, r), 0); assert.ok(!isRoad(c, r), "apron is not lane road"); assert.ok(c === 2 || r === 2 || c === OW - 3 || c >= OW || r === N - 3 || r === ZONE || (r > ZONE && c > 5), `apron ${c},${r}`); }
  assert.equal(aprons, APRONS, "7 per corner and suburb bend, 4 per T of a 2-wide street, 5 per avenue T");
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
  for (let r = 1; r < ZONE; r++) for (let c = 1; c < CITY; c++) if (floorsOf(c, r)) built++;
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
  const houses = layer("houses").filter((o) => o.y < ZONE * 32 && o.x < OW * 32), shops = layer("shops").filter((o) => o.x >= CITY * 32 && o.x < OW * 32);
  const all = layer("props").filter((o) => o.type !== "sign" && o.x >= CITY * 32 && o.x < 165 * 32 && o.y < ZONE * 32), of = (t) => all.filter((o) => o.type === t);
  const walls = of("wall"), patios = of("patio"), court = of("court"), points = all.filter((o) => o.point);

  // houses cover exactly the barrio's building cells inside the ring, and each front is a sidewalk
  const covered = houses.flatMap(cells).map(String);
  assert.equal(new Set(covered).size, covered.length, "houses overlap");
  const built = [];
  for (let r = 1; r < ZONE; r++) for (let c = CITY; c < OW - 1; c++) if (solidTile(c, r)) built.push(String([c, r]));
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
  for (let r = 0; r < ZONE; r++) for (let c = CITY; c < OW; c++) if (ground(c, r) === 2) green++;
  assert.ok(green > 30, `park grass ${green}`);
});

for (const seed of [7, 8]) test(`empty lots, park and plaza (seed ${seed})`, async () => {
  const city = makeCity(seed);
  const m = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? city.tmj : city.tsj, loadImage: async () => null });
  const ground = (c, r) => m.tileAt("ground", c, r).id, built = (c, r) => !!m.tileAt("buildings", c, r);
  const all = m.objects.filter((o) => o.layer === "props" && o.type !== "sign"), points = all.filter((o) => o.point && o.properties.z === undefined);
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

for (const seed of [7, 8]) test(`green suburb (seed ${seed})`, async () => {
  const W = 165; // east of here is the hillside's creek strip
  const city = makeCity(seed);
  const m = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? city.tmj : city.tsj, loadImage: async () => null });
  const ground = (c, r) => m.tileAt("ground", c, r).id, built = (c, r) => !!m.tileAt("buildings", c, r);
  const road = (c, r) => ground(c, r) === 0 || ground(c, r) === 3;
  const raw = (name) => city.tmj.layers.find((l) => l.name === name).objects.filter((o) => o.y >= ZONE * 32 && o.x < 165 * 32);
  const prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
  const cells = (o) => { const out = []; for (let r = Math.floor(o.y / 32); r * 32 < o.y + o.h; r++) for (let c = Math.floor(o.x / 32); c * 32 < o.x + o.w; c++) out.push([c, r]); return out; };
  const size = (o) => ({ x: o.x, y: o.y, w: o.width, h: o.height });
  const houses = raw("houses").map((o) => ({ ...size(o), front: prop(o, "front"), garage: prop(o, "garage") }));
  const all = raw("props").filter((o) => o.type !== "sign"), of = (t) => all.filter((o) => o.type === t), points = all.filter((o) => o.point);
  assert.equal(raw("shops").length, 0, "no shops");

  assert.ok(houses.length >= 50 && houses.length <= 70, `houses ${houses.length}`);
  const setback = (h) => [1, 2, 3].find((s) => Array.from({ length: h.w / 32 }, (_, i) => ground(h.x / 32 + i, h.front === "n" ? h.y / 32 - 1 - s : (h.y + h.h) / 32 + s)).every((id) => id === 1));
  const drives = of("patio").filter((p) => p.width === 32 && prop(p, "surface") !== "sidewalk").map(size), used = new Set();
  for (const [i, h] of houses.entries()) {
    const at = `house ${h.x / 32},${h.y / 32}`, s = setback(h);
    assert.ok([4, 5, 6].includes(h.w / 32) && [4, 5].includes(h.h / 32), at);
    assert.ok(s, `${at} fronts no sidewalk`);
    for (const q of houses.slice(i + 1)) assert.ok(!overlap({ x: h.x - 64, y: h.y - 64, w: h.w + 128, h: h.h + 128 }, q), `${at} too close to a neighbour`);
    if (!h.garage) continue;
    const d = drives.find((p) => Math.abs(p.x + 16 - (h.x + h.w * 0.68)) <= 1 && (h.front === "n" ? p.y + p.h === h.y : p.y === h.y + h.h));
    assert.ok(d && !used.has(d), `${at} has no drive`);
    used.add(d);
    assert.equal(ground(Math.floor((d.x + 16) / 32), h.front === "n" ? d.y / 32 - 1 : (d.y + d.h) / 32), 1, `${at} drive misses the sidewalk`);
  }
  assert.equal(used.size, drives.length, "a drive without a garage");

  // the lake's circles are 180 units or more, the pond's smaller
  const all_ = of("lake").map((o) => { assert.ok(o.ellipse && o.width === o.height && o.width >= 110 && o.width <= 420); return { x: o.x + o.width / 2, y: o.y + o.width / 2, r: o.width / 2 }; });
  const circles = all_.filter((l) => l.r >= 90), pond = all_.filter((l) => l.r < 90);
  assert.ok(circles.length >= 5 && circles.length <= 9);
  assert.ok(pond.length >= 1 && pond.length <= 2 && pond.every((l) => l.r <= 85));
  for (const set of [circles, pond]) {
    const joined = new Set([set[0]]);
    for (const a of joined) for (const b of set) if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) joined.add(b);
    assert.equal(joined.size, set.length, "one piece");
  }
  assert.equal(of("stream").length, 1);
  const [stream] = of("stream"), sw = prop(stream, "width"), course = stream.polyline.map((p) => [stream.x + p.x, stream.y + p.y]), flow = [];
  assert.ok(Number.isInteger(sw) && sw >= 36 && sw <= 44, `stream width ${sw}`);
  for (let i = 1; i < course.length; i++) {
    const len = Math.hypot(course[i][0] - course[i - 1][0], course[i][1] - course[i - 1][1]);
    assert.ok(len >= 20 && len <= 48, `stream step ${len}`);
    for (let k = 0; k <= 8; k++) { const [x, y] = [0, 1].map((j) => course[i - 1][j] + (course[i][j] - course[i - 1][j]) * k / 8); flow.push({ x, y, r: sw / 2 }); }
  }
  const inAny = (set, [x, y]) => set.some((l) => Math.hypot(x - l.x, y - l.y) < l.r);
  assert.ok(inAny(circles, course[0]) && inAny(pond, course.at(-1)), "from the lake to the pond");
  const water = [...all_, ...flow], bridges = of("bridge").map(size);
  const nearRect = (x, y, r) => Math.hypot(x - Math.max(r.x, Math.min(x, r.x + r.w)), y - Math.max(r.y, Math.min(y, r.y + r.h)));
  const wet = (r) => water.some((l) => nearRect(l.x, l.y, r) < l.r);
  // water is every cell whose centre is in the lake, stream or pond, but for the jetties and bridges
  const jetties = of("jetty").map(size), inside = (j, c, r) => c * 32 >= j.x && c * 32 < j.x + j.w && r * 32 >= j.y && r * 32 < j.y + j.h;
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) {
    const under = inAny(water, [c * 32 + 16, r * 32 + 16]), deck = [...jetties, ...bridges].some((j) => inside(j, c, r));
    assert.equal(ground(c, r) === 4, under && !deck, `water ${c},${r}`);
    if (r >= ZONE) assert.equal(ground(c, r) === 5, jetties.some((j) => inside(j, c, r)), `jetty ground ${c},${r}`);
  }
  for (const h of houses) assert.ok(!wet(h), "water against a house");
  for (const d of drives) assert.ok(!wet(d), "water on a drive");
  for (const { x, y, r } of flow) for (const [c, cr] of cells({ x: x - r, y: y - r, w: 2 * r, h: 2 * r })) if (nearRect(x, y, { x: c * 32, y: cr * 32, w: 32, h: 32 }) < r) assert.ok(![0, 1, 3].includes(ground(c, cr)) && !built(c, cr), `stream on ${c},${cr}`);

  // paths as dense dots [x, y, half width]
  const paths = of("path").map((o) => {
    const w = prop(o, "width"), pts = o.polyline.map((p) => [o.x + p.x, o.y + p.y]), dots = [];
    assert.ok(w >= 28 && w <= 36, `path width ${w}`);
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      assert.ok(len >= 20 && len <= 48, `path step ${len}`);
      for (let k = 0; k <= 8; k++) dots.push([0, 1].map((j) => pts[i - 1][j] + (pts[i][j] - pts[i - 1][j]) * k / 8).concat(w / 2));
    }
    return { pts, dots };
  });
  assert.ok(paths.length >= 8, `paths ${paths.length}`);
  const covered = new Set();
  const patches = of("patio").filter((p) => prop(p, "surface") === "sidewalk");
  const patched = new Set(patches.map((p) => { assert.ok(p.width === 32 && p.height === 32 && ground(p.x / 32, p.y / 32) === 1, `patch ${p.x},${p.y}`); return (p.y / 32) * W + p.x / 32; }));
  for (const { dots } of paths) for (const [x, y, r] of dots) {
    assert.ok(circles.every((l) => Math.hypot(x - l.x, y - l.y) >= l.r + r), `path in the lake ${x},${y}`);
    for (let cr = Math.floor((y - r) / 32); cr * 32 < y + r; cr++) for (let c = Math.floor((x - r) / 32); c * 32 < x + r; c++) if (nearRect(x, y, { x: c * 32, y: cr * 32, w: 32, h: 32 }) < r) {
      const deck = bridges.some((b) => inside(b, c, cr));
      assert.ok((deck || ground(c, cr) === 1 || ground(c, cr) === 2) && !built(c, cr), `path cell ${c},${cr} is ${ground(c, cr)}`);
      if (ground(c, cr) === 1) assert.ok(patched.has(cr * W + c), `path shows on the sidewalk at ${c},${cr}`);
      covered.add(cr * W + c);
    }
  }
  for (const [i, { pts }] of paths.entries()) for (const [x, y] of [pts[0], pts.at(-1)]) {
    assert.ok(ground(Math.floor(x / 32), Math.floor(y / 32)) === 1 || pts[0].join() === pts.at(-1).join() || paths.some((q, j) => j !== i && q.dots.some((d) => Math.hypot(d[0] - x, d[1] - y) < 40)), `path end ${x},${y} goes nowhere`);
  }
  const seen = new Set(), todo = [];
  const go = (c, r) => { const k = r * W + c; if (!seen.has(k) && !built(c, r) && [1, 2, 5].includes(ground(c, r))) { seen.add(k); todo.push([c, r]); } };
  for (let r = ZONE; r < N; r++) for (let c = 0; c < W; c++) if (ground(c, r) === 1) go(c, r);
  for (const [c, r] of todo) for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) go(c + dc, r + dr);
  for (const k of covered) assert.ok(seen.has(k), `path cell ${k % W},${Math.floor(k / W)} cut off`);
  for (let r = ZONE; r < N - 5; r++) for (let c = 5; c < W - 5; c++) if (ground(c, r) === 2 || ground(c, r) === 5) assert.ok(seen.has(r * W + c), `walkable pocket ${c},${r}`);
  assert.ok(bridges.length >= 1);
  for (const b of bridges) {
    const at = `bridge ${b.x / 32},${b.y / 32}`;
    assert.ok([b.x, b.y].every((v) => v % 32 === 0) && b.w === 96 && b.h === 64, at);
    for (const [c, r] of cells(b)) assert.equal(ground(c, r), 2, at);
    for (const c of [b.x / 32 - 1, (b.x + b.w) / 32]) assert.ok([b.y / 32, b.y / 32 + 1].some((r) => covered.has(r * W + c)), `${at} no path at column ${c}`);
    const mine = flow.filter((f) => f.y >= b.y && f.y <= b.y + b.h);
    assert.ok(mine.length && mine.every((f) => f.x - f.r > b.x && f.x + f.r < b.x + b.w), `${at} does not span the stream`);
  }
  // off the bridge the stream touches no path
  for (const f of flow) for (const { dots } of paths) for (const [x, y, half] of dots) if (Math.hypot(x - f.x, y - f.y) < half + f.r) assert.ok(bridges.some((b) => nearRect(x, y, b) <= half), `stream over a path at ${x},${y}`);

  const box = (o) => ({ x: o.x - PROP_BOX[o.type].w / 2, y: o.y - PROP_BOX[o.type].h / 2, w: PROP_BOX[o.type].w, h: PROP_BOX[o.type].h });
  const onPath = (r) => paths.some((p) => p.dots.some(([x, y, half]) => nearRect(x, y, r) < half));
  for (const o of points) {
    const s = PROP_BOX[o.type].solid, at = `${o.type} ${o.x},${o.y}`, b = box(o);
    const duck = o.type === "duck";
    for (const [c, r] of cells(b)) assert.ok(!built(c, r) && !road(c, r) && (ground(c, r) === 4) === duck, `${at} on ${c},${r}`);
    if (!o.type.startsWith("tree")) for (const [c, r] of cells(b)) assert.notEqual(ground(c, r), 1, `${at} over a sidewalk`);
    assert.ok(jetties.every((j) => !overlap(b, j)), `${at} on a jetty`);
    if (duck) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1]]) assert.ok(inAny(all_, [b.x + dx * b.w, b.y + dy * b.h]), `${at} on the shore`);
    else assert.ok(!wet(b), `${at} in the water`);
    assert.ok(bridges.every((j) => !overlap(b, j)), `${at} on a bridge`);
    if (s) assert.ok(!onPath({ x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] }), `${at} solid on a path`);
    if (["bench", "lamp", "bin"].includes(o.type)) assert.ok(!onPath(b), `${at} on a path`);
  }
  for (const t of ["tree", "tree-small", "bush", "bench", "lamp", "bin", "table", "clothesline", "doghouse", "dog", "cat", "pigeons"]) assert.ok(of(t).length, t);

  const ducks = of("duck"), afloat = (set) => ducks.filter((d) => inAny(set, [d.x, d.y])).length;
  for (const [what, n, min, max] of [["palm", of("palm").length, 6, 10], ["pool", of("pool").length, 8, 12], ["rock", of("rock").length, 10, 16], ["lake ducks", afloat(circles), 6, 9], ["pond ducks", afloat(pond), 2, 3], ["mailbox", of("mailbox").length, houses.length * 0.7, houses.length], ["grill", of("grill").length, 10, houses.length]]) assert.ok(n >= min && n <= max, `${what} ${n}`);
  const pines = of("pine").length / (of("pine").length + of("tree").length + of("tree-small").length);
  assert.ok(pines > 0.2 && pines < 0.45, `pines ${pines.toFixed(2)}`);
  assert.equal(points.filter((o) => o.type === "bridge").length, 0);

  assert.equal(jetties.length, 2);
  const feet = points.map((o) => { const f = PROP_BOX[o.type].solid; return f && { x: o.x + f[0], y: o.y + f[1], w: f[2], h: f[3] }; }).filter(Boolean);
  const reach = flood(ground, (c, r) => built(c, r) || ground(c, r) === 4, feet), sides = new Set();
  for (const j of jetties) {
    const across = j.w > j.h, long = Math.max(j.w, j.h) / 32, at = `jetty ${j.x / 32},${j.y / 32}`;
    assert.ok([j.x, j.y, j.w, j.h].every((v) => v % 32 === 0) && Math.min(j.w, j.h) === 64 && long >= 4 && long <= 5, at);
    reach(j, at);
    for (const side of [-1, 2]) assert.ok(Array.from({ length: long }, (_, i) => (across ? ground(j.x / 32 + i, j.y / 32 + side) : ground(j.x / 32 + side, j.y / 32 + i))).filter((id) => id === 4).length >= 2, `${at} in the water`);
    assert.ok(cells(j).some(([c, r]) => [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dc, dr]) => covered.has((r + dr) * W + c + dc))), `${at} off the path`);
    sides.add(across ? (j.x < circles[0].x ? "w" : "e") : (j.y < circles[0].y ? "n" : "s"));
  }
  assert.equal(sides.size, 2, "two sides");

  let green = 0, land = 0;
  for (let r = ZONE; r < N - 5; r++) for (let c = 5; c < W - 5; c++) { land++; if (!built(c, r) && (ground(c, r) === 2 || ground(c, r) === 6)) green++; }
  assert.ok(green > land / 2, `green ${(green / land).toFixed(2)}`);
});

for (const seed of [7, 8]) test(`hillside barrio (seed ${seed})`, async () => {
  const city = makeCity(seed);
  const m = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? city.tmj : city.tsj, loadImage: async () => null });
  const ground = (c, r) => m.tileAt("ground", c, r).id, built = (c, r) => !!m.tileAt("buildings", c, r);
  const walk = (c, r) => !built(c, r) && [1, 2, 5].includes(ground(c, r));
  const raw = (name) => city.tmj.layers.find((l) => l.name === name).objects.filter((o) => o.x >= 165 * 32);
  const prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
  const size = (o) => ({ x: o.x, y: o.y, w: o.width, h: o.height });
  const cells = (o) => { const out = []; for (let r = Math.floor(o.y / 32); r * 32 < o.y + o.h; r++) for (let c = Math.floor(o.x / 32); c * 32 < o.x + o.w; c++) out.push([c, r]); return out; };
  const all = raw("props").filter((o) => o.type !== "sign"), of = (t) => all.filter((o) => o.type === t), points = all.filter((o) => o.point);
  const houses = raw("houses").map((o) => ({ ...size(o), ...Object.fromEntries(o.properties.map((p) => [p.name, p.value])) }));

  assert.ok(houses.length >= 230 && houses.length <= 260, `houses ${houses.length}`);
  const sideOpen = (h, f) => cells(h).every(([c, r]) => {
    const [dc, dr] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[f], x = c + dc, y = r + dr;
    return (x * 32 >= h.x && x * 32 < h.x + h.w && y * 32 >= h.y && y * 32 < h.y + h.h) || (ground(x, y) === 1 && !built(x, y));
  });
  const covered = houses.flatMap(cells).map(String);
  assert.equal(new Set(covered).size, covered.length, "houses overlap");
  let builtCells = 0;
  for (let r = 1; r < N - 1; r++) for (let c = 165; c < W - 1; c++) if (built(c, r)) builtCells++;
  assert.equal(builtCells, covered.length);
  for (const h of houses) {
    const at = `house ${h.x / 32},${h.y / 32}`;
    assert.ok([2, 3, 4].includes(h.w / 32) && [2, 3].includes(h.h / 32) && [1, 2].includes(h.floors) && h.color >= 0 && h.color <= 9, at);
    assert.ok([..."nswe"].some((f) => sideOpen(h, f)), `${at} shut in`);
    if (sideOpen(h, "n") || sideOpen(h, "s")) assert.ok(sideOpen(h, h.front), `${at} front`);
    assert.ok(!h.unfinished || h.roof === "flat", at);
  }
  const share = (list, f) => list.filter(f).length / list.length;
  for (const [what, v, lo, hi] of [["bare walls", share(houses, (h) => h.color >= 8), 0.35, 0.65], ["zinc", share(houses, (h) => h.roof === "zinc"), 0.35, 0.65],
    ["unfinished", share(houses.filter((h) => h.roof === "flat"), (h) => h.unfinished), 0.1, 0.45], ["one floor", share(houses, (h) => h.floors === 1), 0.55, 0.9]]) assert.ok(v >= lo && v <= hi, `${what} ${v.toFixed(2)}`);
  const shops = raw("shops");
  assert.deepEqual(shops.map((o) => o.type).sort(), ["panaderia", "tienda"]);
  for (const s of shops) {
    const h = houses.find((o) => o.x === s.x && o.y === s.y && o.w === s.width && o.h === s.height);
    assert.ok(h && h.floors === 2 && h.roof === "flat" && h.w >= 96 && h.h >= 96, s.type);
  }

  // people: every walkable cell is reached from the city's sidewalks, over crosswalks; no solid stands on one
  const seen = new Set(), todo = [];
  const go = (c, r) => { const k = r * W + c; if (c >= 0 && r >= 0 && c < W && r < N && !seen.has(k) && !built(c, r) && [1, 2, 3, 5].includes(ground(c, r))) { seen.add(k); todo.push([c, r]); } };
  go(map.properties.spawnCol, map.properties.spawnRow);
  for (const [c, r] of todo) for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) go(c + dc, r + dr);
  for (let r = 0; r < N; r++) for (let c = 165; c < W; c++) if (walk(c, r)) assert.ok(seen.has(r * W + c), `walkable pocket ${c},${r}`);
  const walls = of("wall").map(size);
  const feet = points.filter((o) => o.properties.every((p) => p.name !== "z")).flatMap((o) => { const s = PROP_BOX[o.type].solid; return s ? [{ x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3], type: o.type }] : []; });
  for (const f of [...feet, ...walls]) for (const [c, r] of cells(f)) assert.ok(!walk(c, r), `${f.type ?? "wall"} blocks ${c},${r}`);

  // street: dirt exactly on its asphalt; lanes hold together and no junction inside
  const covers = of("cover"), on = (test) => new Set(covers.filter(test).flatMap((o) => cells(size(o))).map(String));
  const earth = on((o) => prop(o, "surface") === "earth"), decks = on((o) => prop(o, "deck")), stairs = on((o) => prop(o, "surface") === "stairs");
  for (let r = 0; r < N; r++) for (let c = 180; c < W; c++) assert.equal(earth.has(String([c, r])), !built(c, r) && ground(c, r) === 0, `earth ${c},${r}`);
  for (const k of stairs) { const [c, r] = k.split(",").map(Number); assert.ok(walk(c, r), `stairs ${k}`); }
  assert.ok(stairs.size > 30 && on((o) => prop(o, "surface") === "cement").size >= 36);
  const lanes = buildLanes(W, N, laneRoad(m)), sig = buildSignals(lanes, W, N, (c, r) => ground(c, r) === 3);
  assert.ok(sig.junctions.every((j) => j.cells.every((k) => k.c < 166)), "a junction in the hillside");
  for (const side of ["next", "prev"]) {
    const got = new Set([0]);
    for (const i of got) for (const j of lanes.nodes[i][side]) got.add(j);
    assert.equal(got.size, lanes.nodes.length, `lanes ${side}`);
  }

  // creek: decks over every street cell it touches, water under its course elsewhere, bridges on the two paths
  const [stream] = of("stream"), sw = prop(stream, "width"), flow = [], course = stream.polyline.map((p) => [stream.x + p.x, stream.y + p.y]);
  for (let i = 1; i < course.length; i++) {
    const len = Math.hypot(course[i][0] - course[i - 1][0], course[i][1] - course[i - 1][1]);
    assert.ok(len >= 20 && len <= 48, `stream step ${len}`);
    for (let k = 0; k <= 16; k++) flow.push([0, 1].map((j) => course[i - 1][j] + (course[i][j] - course[i - 1][j]) * k / 16));
  }
  assert.ok(course[0][1] <= 64 && course.at(-1)[1] >= (N - 1) * 32 - 32, "north to south");
  const bridges = of("bridge").map(size), patched = new Set(of("patio").filter((p) => prop(p, "surface") === "sidewalk").map((p) => String([p.x / 32, p.y / 32])));
  const under = (c, r) => bridges.some((b) => c * 32 >= b.x && c * 32 < b.x + b.w && r * 32 >= b.y && r * 32 < b.y + b.h);
  const near = (x, y, c, r) => Math.hypot(x - Math.max(c * 32, Math.min(x, c * 32 + 32)), y - Math.max(r * 32, Math.min(y, r * 32 + 32)));
  for (let r = 1; r < N - 1; r++) for (let c = 165; c < 182; c++) {
    const street = [0, 1, 3].includes(ground(c, r)) && !patched.has(String([c, r]));
    assert.equal(decks.has(String([c, r])), street && flow.some(([x, y]) => near(x, y, c, r) < sw / 2), `deck ${c},${r}`);
    const wet = flow.some(([x, y]) => Math.hypot(c * 32 + 16 - x, r * 32 + 16 - y) < sw / 2);
    assert.equal(ground(c, r) === 4, wet && !street && !under(c, r), `water ${c},${r}`);
  }
  assert.ok(bridges.length >= 1 && of("path").length === bridges.length);
  for (const b of bridges) for (const c of [b.x / 32 - 1, (b.x + b.w) / 32]) assert.ok([0, 1].some((d) => walk(c, b.y / 32 + d)), `bridge end ${c}`);

  // packed: little lawn left between the thinner edges, and vegetable patches on soil
  let lawn = 0, inner = 0;
  for (let r = 9; r < 158; r++) for (let c = 182; c < 217; c++) { inner++; if (!built(c, r) && ground(c, r) === 6) lawn++; }
  assert.ok(lawn / inner < 0.15, `lawn ${(lawn / inner).toFixed(2)}`);
  const plots = of("patio").filter((p) => prop(p, "surface") === "soil").map(size);
  assert.ok(plots.length >= 4 && of("lettuce").length >= 8 * plots.length, `plots ${plots.length}`);
  for (const p of plots) for (const [c, r] of cells(p)) assert.ok(!built(c, r) && ground(c, r) === 7, `plot ${c},${r}`);

  const [court] = of("court");
  assert.ok(prop(court, "dirt") === true && court.width === 8 * 32 && court.height === 5 * 32);
  for (const [c, r] of cells(size(court))) assert.equal(ground(c, r), 5);
  for (const t of ["goal", "goal-back"]) assert.equal(of(t).length, 1, t);

  const box = (o) => ({ x: o.x - PROP_BOX[o.type].w / 2, y: o.y - PROP_BOX[o.type].h / 2, w: PROP_BOX[o.type].w, h: PROP_BOX[o.type].h });
  const ground_ = points.filter((o) => prop(o, "z") === undefined), roof = points.filter((o) => prop(o, "z") !== undefined);
  for (const [i, o] of ground_.entries()) {
    const b = box(o), at = `${o.type} ${o.x},${o.y}`;
    for (const q of ground_.slice(i + 1)) assert.ok(!overlap(b, box(q)), `${at} overlaps ${q.type}`);
    for (const w of walls) assert.ok(!overlap(b, w), `${at} in a wall`);
    for (const [c, r] of cells(b)) assert.ok(!built(c, r) && ![0, 3, 4].includes(ground(c, r)), `${at} on ${c},${r}`);
  }
  for (const [i, o] of roof.entries()) {
    const b = box(o), h = houses.find((q) => b.x >= q.x && b.y >= q.y && b.x + b.w <= q.x + q.w && b.y + b.h <= q.y + q.h);
    assert.ok(["tank", "dish"].includes(o.type) && h && prop(o, "z") === h.floors * 32, `${o.type} ${o.x},${o.y}`);
    for (const q of roof.slice(i + 1)) assert.ok(!overlap(b, box(q)), `${o.type} ${o.x},${o.y} overlaps`);
  }
  for (const [t, lo, hi] of [["pole", 12, 18], ["tyres", 6, 10], ["dish", 15, 25], ["hen", 8, 12], ["recycler", 2, 4], ["stew", 2, 3], ["sofa", 4, 6], ["basin", 10, 14], ["tank", 20, 90]]) assert.ok(of(t).length >= lo && of(t).length <= hi, `${t} ${of(t).length}`);
  for (const t of ["clothesline", "doghouse", "dog", "cat", "pot", "bush", "tree-small", "bin", "bike", "moto", "table", "ball", "pigeons", "rock", "wall"]) assert.ok(of(t).length, t);
});
