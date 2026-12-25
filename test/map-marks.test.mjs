import test from "node:test";
import assert from "node:assert/strict";
import { FILTERS, drawMe, drawMission, drawPin, drawSign, drawWay, signPictures, sitesOf, spread } from "../game/map-marks.mjs";
import { entrancesOf } from "../game/entrances.mjs";
import { createPlaces } from "../game/places.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";
import { fakeCtx } from "./fake-2d.mjs";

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
