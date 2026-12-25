import test from "node:test";
import assert from "node:assert/strict";
import { ARROW, ARROW_ALPHA, FILTERS, distance, drawMe, drawMission, drawPin, drawSign, drawWay, metres, signPictures, sitesOf, spread } from "../game/map-marks.mjs";
import { entrancesOf } from "../game/entrances.mjs";
import { createPlaces } from "../game/places.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { KIND } from "../game/citizens.mjs";
import { createPaths } from "../game/guide.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createWays, lawnOf, waitsOf } from "../game/ways.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";
import { fakeCtx } from "./fake-2d.mjs";
import { PICTURE } from "../game/purse.mjs";
import { readPng } from "./png.mjs";

const map = await loadMap(), kinds = walkKindsOf(map), e = entrancesOf(map, kinds);
const places = createPlaces({ ...map, objects: e.objects }, { kinds, entrances: e.at });
const sites = sitesOf({ places, objects: map.objects });
const atlasCtx = new Proxy({ canvas: {} }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const atlas = paintAtlas(atlasCtx, 1024, 2048, 2048);
const made = [], canvas = { width: 2048, height: 2048 };
const signs = signPictures({ canvas, atlas, make: () => { const ctx = fakeCtx(), c = { ctx, getContext: () => ctx }; made.push(c); return c; } });
const ONCE = ["park", "plaza", "court", "lake", "station"];

test("six filters, in the spec's order, each with a sign", () => {
  assert.deepEqual(FILTERS.map((f) => [f.id, f.name.es, f.name.en]), [["shops", "Tiendas", "Shops"], ["food", "Comida", "Food"],
    ["health", "Salud", "Health"], ["transit", "Transporte", "Transport"], ["parks", "Parques", "Parks"], ["more", "Más", "More"]]);
  for (const f of FILTERS) assert.ok(signs.has(f.sign), f.id);
});

test("every place of the table is there, and no other", () => {
  const table = FILTERS.flatMap((f) => f.kinds), city = new Set([...places.workplaces().map((w) => w.kind), "station"]);
  assert.deepEqual([...new Set(sites.map((s) => s.kind))].sort(), table.filter((k) => city.has(k)).sort());
  for (const k of ["stall", "playground", "gym", "jetty", "warehouse", "building"]) assert.ok(!sites.some((s) => s.kind === k), k);
  assert.equal(new Set(sites.map((s) => s.id)).size, sites.length);
  assert.ok(sites.filter((s) => s.kind === "super").length >= 5 && sites.filter((s) => s.kind === "iglesia").length >= 3);
});

test("a park, a plaza, a lake or a station is told once", () => {
  const told = sites.filter((s) => ONCE.includes(s.kind)).map((s) => `${s.kind} ${s.name.es} ${s.zone}`);
  assert.equal(new Set(told).size, told.length);
  assert.equal(sites.filter((s) => s.kind === "station").length, 11);
  const names = sites.filter((s) => s.kind === "station").map((s) => s.name.es);
  assert.ok(names.includes("Portal Norte") && names.includes("Portal Sur") && !names.includes("Estación Portal Norte"));
  assert.ok(names.includes("Estación Calle 13"));
  // businesses of one name are not one place
  assert.ok(sites.filter((s) => s.kind === "drogueria" && s.name.es === "Droguería").length > 1);
});

test("the largest piece is the one kept, and it has a box", () => {
  for (const s of sites.filter((q) => ONCE.includes(q.kind))) {
    const b = s.box;
    assert.ok(b && b.x1 >= b.x0 && b.y1 >= b.y0, s.id);
    if (s.kind === "station") continue;
    const pieces = places.workplaces().filter((w) => w.kind === s.kind && w.zone === s.zone);
    assert.equal(pieces.find((w) => w.key === s.id).cells, Math.max(...pieces.filter((w) => w.name.es === pieces.find((q) => q.key === s.id).name.es).map((w) => w.cells)), s.id);
  }
});

test("everything has its name in both languages and a sign", () => {
  for (const s of sites) {
    for (const lang of ["es", "en"]) assert.ok(s.name[lang] && !/^(el|la|the) /i.test(s.name[lang]) && s.name[lang][0] === s.name[lang][0].toUpperCase(), `${s.id} ${s.name[lang]}`);
    assert.ok(signs.has(s.kind), s.kind);
    assert.ok(Number.isFinite(s.x + s.y + s.rank) && s.zone, s.id);
  }
  for (const c of signs.values()) assert.deepEqual([c.width, c.height], [48, 48]);
});

test("the hospital's is the street's", () => {
  const civic = atlas.civic.signs;
  const want = { hospital: civic.hospital, "health-post": civic.health, police: civic.police, "police-post": civic.police, market: civic.market,
    school: civic.school, library: civic.school, museum: atlas.temple, tienda: atlas.signs.tienda, super: atlas.signs.super };
  for (const [kind, uv] of Object.entries(want)) {
    const [from, sx, sy, sw, sh] = signs.get(kind).ctx.images[0];
    assert.equal(from, canvas);
    assert.deepEqual([sx, sy, sw, sh], [uv.u0 * 2048, uv.v0 * 2048, (uv.u1 - uv.u0) * 2048, (uv.v1 - uv.v0) * 2048], kind);
  }
});

test("spread: none nearer than the gap, and no fewer up close", () => {
  const far = spread(sites, 2, 18), close = spread(sites, 4, 18);
  for (const a of far) for (const b of far) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) / 32 * 2 >= 18);
  assert.ok(far.length > 0 && close.length >= far.length);
  assert.equal(far[0], sites.find((s) => s.kind === "hospital"));
});

test("the marks draw without a blur, and a kind with no sign draws nothing", () => {
  const ctx = fakeCtx();
  drawSign(ctx, signs.get("cafe"), 0, 0, 15);
  assert.equal(ctx.images.length, 0);
  drawSign(ctx, signs.get("park"), 20, 30, 16);
  assert.deepEqual(ctx.images[0].slice(1), [12, 22, 16, 16]);
  drawMission(ctx, 10, 10, 14, true); drawMission(ctx, 10, 10, 14, false); drawPin(ctx, 5, 5, 15); drawMe(ctx, 5, 5, 13, 1);
  assert.notEqual(typeof ctx.shadowBlur, "number"); // never set
});

test("the way starts where he has got to", () => {
  const route = { points: [{ x: 0, y: 0, s: 0 }, { x: 100, y: 0, s: 100 }, { x: 100, y: 100, s: 200 }], length: 200 };
  const toMap = (x, y, out) => { out.x = x; out.y = y; };
  const ctx = fakeCtx();
  drawWay(ctx, route, 40, toMap, 4);
  assert.deepEqual(ctx.points[0], [40, 0]);
  assert.deepEqual(ctx.points.at(-1), [100, 100]);
  const none = fakeCtx();
  drawWay(none, route, 200, toMap, 4); drawWay(none, null, 0, toMap, 4);
  assert.equal(none.points.length, 0);
});

test("a lake's box is its water, not its middle", () => {
  const lake = sites.find((s) => s.kind === "lake"), rects = map.objects.filter((o) => o.type === "lake").map((o) => ({ x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h }));
  assert.ok(rects.some((r) => Object.keys(r).every((k) => r[k] === lake.box[k])), JSON.stringify(lake.box));
});

test("his arrow points where he does: up at 0, right at a quarter turn", () => {
  for (const [angle, hx, hy] of [[0, 0, -1], [Math.PI / 2, 1, 0]]) {
    const ctx = fakeCtx(), at = [];
    let turn = 0, size = 1, ox = 0, oy = 0; // drawMe moves, turns and then scales
    ctx.translate = (x, y) => { ox = x; oy = y; };
    ctx.rotate = (a) => { turn = a; };
    ctx.scale = (k) => { size = k; };
    ctx.moveTo = ctx.lineTo = (x, y) => at.push([ox + size * (x * Math.cos(turn) - y * Math.sin(turn)), oy + size * (x * Math.sin(turn) + y * Math.cos(turn))]);
    drawMe(ctx, 100, 100, 20, angle);
    const ahead = at.map(([x, y]) => (x - 100) * hx + (y - 100) * hy), aside = at.map(([x, y]) => (x - 100) * -hy + (y - 100) * hx);
    const nose = ahead.indexOf(Math.max(...ahead));
    assert.ok(ahead[nose] > 10 && Math.abs(aside[nose]) < 1e-9, `${angle}: ${at[nose]}`);
    assert.equal(ahead.filter((a) => a > 0).length, 1, "one nose, the rest behind");
  }
});

test("every place can be reached", (t) => {
  const { cols, rows } = map, T = 32, lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
  const open = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !map.tileAt("buildings", c, r) && kinds[r * cols + c] !== KIND.WATER;
  const paths = createPaths({ cols, rows, kinds, ways: createWays({ cols, rows, kinds, lawn: lawnOf(map), waits: waitsOf(map) }), lanes, open });
  const spawn = { x: (map.properties.spawnCol + 0.5) * T, y: (map.properties.spawnRow + 0.5) * T };
  const away = (n) => Math.hypot((n.c + 0.5) * T - spawn.x, (n.r + 0.5) * T - spawn.y), lane = lanes.nodes.reduce((a, b) => (away(b) < away(a) ? b : a));
  const car = { x: (lane.c + 0.5) * T, y: (lane.r + 0.5) * T, angle: lane.dir * Math.PI / 2 };
  const way = (from, to, driving) => { const q = paths.ask(from, to, driving); q.run(Infinity); return q.route; };
  const far = [];
  for (const s of sites) {
    assert.ok(way(spawn, s, false), `on foot to ${s.id}`);
    // within 12 cells; where no lane passes that near (the old centre, the parks) as near as the lanes go
    const cells = (x, y) => Math.abs(Math.floor(x / T) - Math.floor(s.x / T)) + Math.abs(Math.floor(y / T) - Math.floor(s.y / T));
    const nearest = lanes.nodes.reduce((a, n) => Math.min(a, cells(n.c * T, n.r * T)), Infinity), end = way(car, s, true)?.points.at(-1);
    assert.ok(end && cells(end.x, end.y) <= (nearest <= 12 ? 12 : nearest + 1), `at the wheel to ${s.id}: ${end && cells(end.x, end.y)} cells, a lane at ${nearest}`);
    if (cells(end.x, end.y) > 12) far.push(`${s.name.es} ${cells(end.x, end.y)}`);
  }
  t.diagnostic(`further than 12 cells from any lane: ${far.join(", ")}`);
});

test("the arrow's place in the sheet is free, and so is the bills'", () => {
  assert.deepEqual(ARROW, { x: 192, y: 320, w: 64, h: 64 });
  const sheet = readPng(new URL("../tools/sheets/sheet.png", import.meta.url));
  for (const at of [ARROW, PICTURE]) for (let y = at.y; y < at.y + at.h; y++) for (let x = at.x; x < at.x + at.w; x++) assert.equal(sheet.px(x, y) & 0xff, 0, `${x},${y}`);
  assert.ok(ARROW.x >= PICTURE.x + PICTURE.w || PICTURE.x >= ARROW.x + ARROW.w || ARROW.y >= PICTURE.y + PICTURE.h || PICTURE.y >= ARROW.y + ARROW.h);
});

test("the arrows are see-through, and still to be seen", () => {
  assert.ok(ARROW_ALPHA >= 0.4 && ARROW_ALPHA <= 0.7, `${ARROW_ALPHA}`);
});

test("one way of saying a distance: tens of metres, never less than 10, in km from 1000", () => {
  assert.deepEqual([metres(1004), metres(40), metres(0), metres(10600), metres(12800)], [90, 10, 10, 990, 1200]);
  assert.deepEqual([distance(90, "es"), distance(990, "en"), distance(1000, "es-419"), distance(1200, "en")], ["90 m", "990 m", "1,0 km", "1.2 km"]);
});
