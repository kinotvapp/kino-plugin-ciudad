import test from "node:test";
import assert from "node:assert/strict";
import { houseScene } from "../game/houses.mjs";

const uv = (n) => ({ n });
const atlas = {
  houseWalls: Array.from({ length: 8 }, (_, i) => uv("w" + i)), houseRoofs: [uv("r0"), uv("r1"), uv("r2")],
  roof: Array.from({ length: 4 }, (_, i) => uv("roof" + i)), door: uv("door"), garage: uv("garage"), fence: uv("fence"), court: uv("court"), line: uv("line"),
  patios: { grass: uv("grass"), tile: uv("tile"), earth: uv("earth"), asphalt: uv("asphalt"), soil: uv("soil") },
};
const cell = (u0) => ({ u0, v0: 0, u1: u0 + 120, v1: 60 });
const PROPS = {
  tree: { w: 64, h: 80, solid: { dx: -5, dy: 32, w: 10, h: 8 }, cells: [cell(4), cell(132)] },
  bush: { w: 26, h: 20, solid: null, cells: [cell(260)] },
  pot: { w: 14, h: 15, solid: null, cells: [cell(516)] },
  bike: { w: 12, h: 20, solid: null, cells: [cell(644)] },
  tank: { w: 22, h: 30, solid: { dx: -11, dy: -15, w: 22, h: 30 }, cells: [cell(388)] },
};
const O = { tile: 32, floorH: 32 };
const obj = (type, x, y, w, h, properties = {}) => ({ type, x, y, w, h, properties });
const house = (p, x = 64, y = 96, w = 96, h = 96) => obj("house", x, y, w, h, { floors: 1, color: 3, roof: "gable", tiles: 1, ridge: "x", front: "s", garage: false, ...p });
const scene = (...o) => houseScene(o, atlas, PROPS, O);
const rect = (b) => [b.x0, b.y0, b.x1, b.y1];

test("no objects, or only other layers: empty results", () => {
  for (const s of [scene(), houseScene([obj("tienda", 0, 0, 64, 64), obj("pump", 0, 0, 32, 32)], {}, {}, O)]) {
    assert.equal(s.houseAt(0, 0), null);
    for (const k of ["boxes", "decals", "gables", "solids"]) assert.deepEqual(s[k], []);
  }
});

test("gable house: its cells get wall, roof, trim and gable; one gable rect over it", () => {
  const s = scene(house({ floors: 2 }));
  const want = { wall: atlas.houseWalls[3], trim: atlas.houseWalls[3], roof: atlas.houseRoofs[1], gable: true };
  for (const [c, r] of [[2, 3], [4, 5]]) assert.deepEqual(s.houseAt(c, r), want);
  for (const [c, r] of [[1, 3], [5, 3], [2, 2], [2, 6]]) assert.equal(s.houseAt(c, r), null);
  assert.equal(s.gables.length, 1);
  const g = s.gables[0];
  assert.deepEqual([...rect(g), g.z, g.h, g.ridge, g.roof, g.wall], [64, 96, 160, 192, 64, 14, "x", atlas.houseRoofs[1], atlas.houseWalls[3]]);
});

test("flat house: wall and trim only (the tile keeps its roof), no gable", () => {
  const s = scene(house({ roof: "flat", color: 0 }));
  assert.deepEqual(s.houseAt(2, 3), { wall: atlas.houseWalls[0], trim: atlas.houseWalls[0] });
  assert.deepEqual(s.gables, []);
});

test("door and garage are thin boxes on the front face", () => {
  for (const front of ["n", "s"]) {
    const s = scene(house({ front, garage: true }));
    assert.deepEqual(s.boxes.map((b) => b.top), [atlas.door, atlas.garage]);
    for (const b of s.boxes) {
      assert.deepEqual([b.y0, b.y1], front === "n" ? [95, 96] : [192, 193]);
      assert.ok(b.x0 >= 64 && b.x1 <= 160 && b.z0 === 0 && b.z1 <= 20);
    }
    assert.ok(s.boxes[0].x1 <= s.boxes[1].x0, "door and garage do not overlap");
  }
  assert.equal(scene(house({})).boxes.length, 1);
});

test("walls: a 14 high box and a solid each", () => {
  const s = scene(obj("wall", 30, 40, 4, 60));
  assert.deepEqual([...rect(s.boxes[0]), s.boxes[0].z0, s.boxes[0].z1, s.boxes[0].top, s.boxes[0].side], [30, 40, 34, 100, 0, 14, atlas.fence, atlas.fence]);
  assert.deepEqual(s.solids, [{ x: 30, y: 40, w: 4, h: 60 }]);
});

test("patio and court are flat decals near the ground, the lines above the court", () => {
  const s = scene(obj("patio", 0, 0, 64, 64, { surface: "earth" }), obj("court", 100, 100, 288, 192));
  const [patio, court, ...lines] = s.decals;
  assert.deepEqual([...rect(patio), patio.uv], [0, 0, 64, 64, atlas.patios.earth]);
  assert.deepEqual([...rect(court), court.uv], [100, 100, 388, 292, atlas.court]);
  assert.equal(lines.length, 5);
  for (const l of lines) { assert.equal(l.uv, atlas.line); assert.ok(l.z > court.z && l.z < 1); assert.ok(l.x0 >= 100 && l.x1 <= 388 && l.y0 >= 100 && l.y1 <= 292); } // below the ground shadows
  assert.ok(lines.some((l) => l.x0 === 243 && l.x1 === 245), "halfway line across the long side");
});

test("asphalt and soil patios; a stripe is a white decal just above them", () => {
  const s = scene(obj("patio", 0, 0, 64, 64, { surface: "asphalt" }), obj("patio", 64, 0, 64, 64, { surface: "soil" }), obj("stripe", 10, 8, 2, 40));
  const [a, b, line] = s.decals;
  assert.deepEqual([a.uv, b.uv], [atlas.patios.asphalt, atlas.patios.soil]);
  assert.deepEqual([...rect(line), line.uv], [10, 8, 12, 48, atlas.line]);
  assert.ok(line.z > a.z && line.z < 2);
  assert.deepEqual(s.solids, []);
});

test("booth: a 24 high box with its own top and side, and a solid", () => {
  const s = scene(obj("booth", 30, 40, 28, 28));
  assert.deepEqual(s.boxes, [{ x0: 30, y0: 40, x1: 58, y1: 68, z0: 0, z1: 24, top: atlas.roof[3], side: atlas.houseWalls[0] }]);
  assert.deepEqual(s.solids, [{ x: 30, y: 40, w: 28, h: 28 }]);
});

test("props: decals centred on the point, atlas uv below y 1024, one height above the walls, solids from the footprint", () => {
  const s = scene(obj("tree", 200, 300, 0, 0, { variant: 1 }), obj("bush", 200, 500, 0, 0), obj("tree", 200, 3500, 0, 0));
  const [a, b, c] = s.decals;
  assert.deepEqual(rect(a), [168, 260, 232, 340]);
  assert.deepEqual(a.uv, { u0: 132 / 1024, v0: 1024 / 2048, u1: 252 / 1024, v1: 1084 / 2048 });
  assert.deepEqual([a.z, b.z, c.z], [16, 16, 16]);
  for (const t of ["pot", "bike"]) { const z = scene(obj(t, 200, 300, 0, 0)).decals[0].z; assert.ok(z > 1 && z < 4, `${t} under the people`); }
  assert.deepEqual(s.solids, [{ x: 195, y: 332, w: 10, h: 8 }, { x: 195, y: 3532, w: 10, h: 8 }]);
});

test("a roof tank sits just above its roof and is not solid; on the ground it is", () => {
  const up = scene(obj("tank", 100, 100, 0, 0, { z: 64 }));
  assert.ok(up.decals[0].z > 78 && up.decals[0].z < 82);
  assert.deepEqual(up.solids, []);
  assert.equal(scene(obj("tank", 100, 100, 0, 0)).solids.length, 1);
});
