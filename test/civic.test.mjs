import test from "node:test";
import assert from "node:assert/strict";
import { civicScene } from "../game/civic.mjs";
import { houseScene } from "../game/houses.mjs";

const uv = (n) => ({ n });
const set = (...k) => Object.fromEntries(k.map((n) => [n, uv(n)]));
const atlas = {
  school: uv("schoolWall"),
  civic: { signs: set("police", "hospital", "health", "school", "market"), ...set("wallPolice", "wallWhite", "roof", "green", "red", "blue", "fruit", "veg", "helipad") },
  awnings: set("tienda", "panaderia", "drogueria", "corrientazo", "banco", "cine", "taller", "gasolinera"),
  props: set("dark", "metal"), covers: set("cement"), houseWalls: Array.from({ length: 10 }, (_, i) => uv("w" + i)),
  houseRoofs: [uv("r0"), uv("r1"), uv("r2")], door: uv("door"), court: uv("court"), line: uv("line"),
};
const O = { tile: 32, floorH: 32 };
// cells, not px
const obj = (type, name, part, c, r, w, h, floors, front = "n") => ({ type, name, x: c * 32, y: r * 32, w: w * 32, h: h * 32, properties: { part, floors, front } });
const scene = (...o) => civicScene(o, atlas, O);
const size = (b) => [b.x1 - b.x0, b.y1 - b.y0];
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const police = () => [obj("police", "P", "main", 52, 113, 8, 4, 4), obj("police", "P", "tower", 55, 113, 2, 2, 6), obj("police", "P", "forecourt", 52, 111, 8, 2, 0)];

test("nothing civic: nothing drawn, and the atlas is not needed", () => {
  const s = civicScene([obj("house", "h", "main", 0, 0, 2, 2, 1)], {}, O);
  assert.deepEqual([s.cells.size, s.boxes.length, s.decals.length], [0, 0, 0]);
});

test("police: white walls, roof painted here with green bands only on the outer edges", () => {
  const s = scene(...police());
  assert.equal(s.cells.size, 32);
  assert.deepEqual(s.cells.get("52,113"), { wall: atlas.civic.wallPolice, trim: atlas.civic.wallPolice, roof: atlas.civic.roof, gable: true });
  const bands = s.decals.filter((d) => d.uv === atlas.civic.green && d.z > 128 && d.z < 160);
  assert.ok(bands.length >= 20);
  for (const d of bands) assert.ok(d.x0 === 52 * 32 || d.x1 === 60 * 32 || d.y0 === 113 * 32 || d.y1 === 117 * 32, "no band across the middle");
  assert.equal(s.decals.filter((d) => d.uv === atlas.civic.roof).length, 32);
  assert.equal(s.decals.find((d) => d.uv === atlas.civic.roof && d.x0 === 55 * 32 && d.y0 === 113 * 32).z > 192, true, "tower roof at 6 floors");
});

test("police: the biggest sign, clear of the tower; beacon and aerial on the tower; flag in the forecourt", () => {
  const s = scene(...police()), sign = s.boxes.find((b) => b.top === atlas.civic.signs.police);
  assert.ok(size(sign)[0] >= 100 && size(sign)[0] <= 112 && size(sign)[0] === size(sign)[1], `${size(sign)}`);
  assert.equal(sign.z0, 128);
  assert.ok(!overlaps(sign, { x0: 55 * 32, y0: 113 * 32, x1: 57 * 32, y1: 115 * 32 }));
  for (const uv of [atlas.civic.blue, atlas.civic.red]) assert.ok(s.boxes.some((b) => b.top === uv && b.z0 === 192));
  assert.ok(s.boxes.some((b) => b.top === atlas.props.dark && b.z1 - b.z0 >= 40 && b.z0 === 192), "aerial");
  // the flag's mast, for houses.mjs: in the forecourt, its 60 of height clear of the building when that stands behind it
  assert.deepEqual(s.flags.map((f) => [f.type, f.x, f.y]), [["flag", 52 * 32 + 7.5, 111 * 32 + 53.5]]);
  const south = scene(obj("police", "P", "forecourt", 52, 117, 8, 3, 0, "s")).flags[0];
  assert.equal(south.y, 117 * 32 + 62);
});

test("a wide main block with no tower takes a 112 sign; a police post a small one", () => {
  assert.equal(size(scene(obj("police", "P", "main", 0, 0, 8, 4, 4)).boxes.find((b) => b.top === atlas.civic.signs.police))[0], 112);
  const post = scene(obj("police-post", "CAI", "main", 0, 0, 2, 2, 1)).boxes.find((b) => b.top === atlas.civic.signs.police);
  assert.ok(size(post)[0] <= 40);
});

test("hospital: white walls, blue cross sign, helipad with its mark at its own height", () => {
  const s = scene(obj("hospital", "H", "main", 81, 111, 8, 4, 4), obj("hospital", "H", "helipad", 89, 111, 4, 4, 2));
  assert.equal(s.cells.get("81,111").wall, atlas.civic.wallWhite);
  const pad = s.decals.find((d) => d.uv === atlas.civic.helipad);
  assert.ok(pad.z > 64 && pad.z < 66 && pad.x0 >= 89 * 32 && pad.x1 <= 93 * 32);
  assert.equal(s.decals.filter((d) => d.uv === atlas.covers.cement).length, 16, "grey slab");
  assert.ok(s.boxes.some((b) => b.top === atlas.civic.signs.hospital && size(b)[0] >= 64));
});

test("health post: white with a green cross", () => {
  const s = scene(obj("health-post", "S", "main", 208, 23, 3, 2, 1));
  assert.ok(s.boxes.some((b) => b.top === atlas.civic.signs.health));
  assert.equal(s.cells.get("208,23").wall, atlas.civic.wallWhite);
});

test("school: brick, book sign, cement yard with a lined court inside it", () => {
  const s = scene(obj("school", "C", "main", 41, 85, 5, 3, 3), obj("school", "C", "yard", 41, 88, 5, 2, 0));
  assert.equal(s.cells.get("41,85").wall, atlas.school);
  assert.ok(s.boxes.some((b) => b.top === atlas.civic.signs.school));
  assert.equal(s.decals.filter((d) => d.uv === atlas.covers.cement).length, 10);
  const court = s.decals.find((d) => d.z === 0.6), lines = s.decals.filter((d) => d.uv === atlas.line);
  assert.ok(court.x0 > 41 * 32 && court.x1 < 46 * 32 && court.y0 > 88 * 32 && court.y1 < 90 * 32);
  assert.ok(lines.length >= 5 && lines.every((l) => l.z > court.z));
});

test("market hall: raised awnings of several colours on posts, crates at their edges, no building cells", () => {
  const s = scene(obj("market", "M", "hall", 14, 36, 5, 3, 0));
  assert.equal(s.cells.size, 0);
  const cloth = s.boxes.filter((b) => Object.values(atlas.awnings).includes(b.top));
  assert.equal(cloth.length, 15);
  assert.ok(new Set(cloth.map((b) => b.top)).size >= 4 && cloth.every((b) => b.z0 > 16));
  for (const [i, a] of cloth.entries()) for (const b of cloth.slice(i + 1)) assert.ok(!overlaps(a, b));
  for (const uv of [atlas.civic.fruit, atlas.civic.veg]) assert.ok(s.boxes.some((b) => b.top === uv && cloth.some((c) => b.y1 > c.y1)), "shows past the awning");
  assert.ok(s.boxes.every((b) => b.x0 >= 14 * 32 && b.x1 <= 19 * 32 && b.y0 >= 36 * 32 && b.y1 <= 39 * 32));
});

test("houseScene draws the civic objects too", () => {
  const s = houseScene(police(), atlas, {}, O), c = scene(...police());
  assert.deepEqual(s.houseAt(52, 113), c.cells.get("52,113"));
  assert.deepEqual([s.boxes, s.decals], [c.boxes, c.decals]);
});
