import test from "node:test";
import assert from "node:assert/strict";
import { houseScene } from "../game/houses.mjs";

const uv = (n) => ({ n });
const atlas = {
  houseWalls: Array.from({ length: 8 }, (_, i) => uv("w" + i)), houseRoofs: [uv("r0"), uv("r1"), uv("r2")],
  roof: Array.from({ length: 4 }, (_, i) => uv("roof" + i)), disc: { path: uv("path"), sand: uv("sand"), water: uv("water") }, ripple: uv("ripple"), planks: uv("planks"), planksV: uv("planksV"), door: uv("door"), garage: uv("garage"), fence: uv("fence"), court: uv("court"), line: uv("line"),
  zinc: uv("zinc"), slab: uv("slab"), chalk: uv("chalk"), props: { dark: uv("dark") },
  covers: { earth: uv("dirt"), stairs: uv("stairs"), cement: uv("cement"), asphalt: uv("road"), sidewalk: uv("walk") },
  patios: { grass: uv("grass"), tile: uv("tile"), earth: uv("earth"), asphalt: uv("asphalt"), soil: uv("soil") },
};
const cell = (u0) => ({ u0, v0: 0, u1: u0 + 120, v1: 60 });
const PROPS = {
  tree: { w: 64, h: 80, solid: { dx: -5, dy: 32, w: 10, h: 8 }, cells: [cell(4), cell(132)] },
  bush: { w: 26, h: 20, solid: null, cells: [cell(260)] },
  pot: { w: 14, h: 15, solid: null, cells: [cell(516)] },
  bike: { w: 12, h: 20, solid: null, cells: [cell(644)] },
  tank: { w: 22, h: 30, solid: { dx: -11, dy: -15, w: 22, h: 30 }, cells: [cell(388)] },
  duck: { w: 13, h: 12, solid: null, cells: [cell(1028)] },
  bridge: { w: 96, h: 60, solid: null, cells: [cell(1156)] },
};
const O = { tile: 32, floorH: 32 };
const obj = (type, x, y, w, h, properties = {}) => ({ type, x, y, w, h, properties });
const house = (p, x = 64, y = 96, w = 96, h = 96) => obj("house", x, y, w, h, { floors: 1, color: 3, roof: "gable", tiles: 1, ridge: "x", front: "s", garage: false, ...p });
const scene = (...o) => houseScene(o, atlas, PROPS, O);
const rect = (b) => [b.x0, b.y0, b.x1, b.y1];

test("no objects, or only other layers: empty results", () => {
  for (const s of [scene(), houseScene([obj("tienda", 0, 0, 64, 64), obj("pump", 0, 0, 32, 32)], {}, {}, O)]) {
    assert.equal(s.houseAt(0, 0), null);
    for (const k of ["boxes", "decals", "gables", "solids", "water"]) assert.deepEqual(s[k], []);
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
  assert.deepEqual(a.uv, { u0: 132 / 2048, v0: 1024 / 2048, u1: 252 / 2048, v1: 1084 / 2048 });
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

const centre = (d) => [(d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2];

test("path: discs of its width every 8 units at most along the polyline, end to end, under the water and the shadows", () => {
  const s = scene({ ...obj("path", 100, 200, 0, 0, { width: 30 }), polyline: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: -28 }] });
  const at = s.decals.map(centre);
  assert.deepEqual([at[0], at.at(-1)], [[100, 200], [140, 172]]);
  assert.ok(at.some(([x, y]) => x === 140 && y === 200), "a disc on the bend");
  for (let i = 1; i < at.length; i++) assert.ok(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]) <= 8 + 1e-9, `gap ${i}`);
  for (const d of s.decals) assert.deepEqual([d.x1 - d.x0, d.y1 - d.y0, d.uv, d.z], [30, 30, atlas.disc.path, 0.35]);
  assert.deepEqual([s.solids, s.water], [[], []]);
});

// Two overlapping circles and one that only just touches them, at uneven places.
const LAKE = [[401, 503, 210], [640, 531, 150], [650, 700, 90]];
const lake = () => scene(...LAKE.map(([x, y, r]) => ({ ...obj("lake", x - r, y - r, 2 * r, 2 * r), ellipse: true })));

test("lake: sand under water under ripples, a few ripples inside each circle, the same every time", () => {
  const s = lake(), of = (uv) => s.decals.filter((d) => d.uv === uv);
  const sand = of(atlas.disc.sand), water = of(atlas.disc.water), ripples = of(atlas.ripple);
  assert.deepEqual(sand.map(rect), LAKE.map(([x, y, r]) => [x - r - 10, y - r - 10, x + r + 10, y + r + 10]));
  assert.deepEqual(water.map(rect), LAKE.map(([x, y, r]) => [x - r, y - r, x + r, y + r]));
  assert.ok(ripples.length >= LAKE.length * 2);
  for (const d of ripples) {
    const [x, y] = centre(d), half = (d.x1 - d.x0) / 2;
    assert.ok(LAKE.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) + half <= r), "ripple on the water");
  }
  // sand < path (0.35) < water, the court lines at 0.75 and the shadows at 1 above all of it; 0.1 apart for 16 bit depth
  const z = [0, sand[0].z, 0.35, water[0].z, ripples[0].z, 1];
  for (let i = 1; i < z.length; i++) assert.ok(z[i] - z[i - 1] >= 0.1, `heights ${z}`);
  assert.deepEqual(s.decals, lake().decals);
});

const hit = (list, x, y) => list.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);

test("lake: its water comes apart from the solids, in merged rects that keep to the drawn shore", () => {
  const { solids, water } = lake();
  assert.deepEqual(solids, []);
  assert.ok(water.length < 300, `${water.length} rects`);
  for (const q of water) assert.ok(q.h > 0 && q.h % 4 === 0 && q.y % 4 === 0 && q.w > 0);
  for (const a of water) for (const b of water) if (a !== b) {
    assert.ok(a.y + a.h <= b.y || b.y + b.h <= a.y || a.x + a.w < b.x || b.x + b.w < a.x, "unmerged side by side");
    assert.ok(a.y + a.h !== b.y || a.x !== b.x || a.w !== b.w, "unmerged one above the other");
  }
  let wet = 0, dry = 0;
  for (let y = 280.5; y < 820; y++) for (let x = 180.5; x < 810; x++) {
    const out = Math.min(...LAKE.map(([cx, cy, r]) => Math.hypot(x - cx, y - cy) - r)); // < 0: that deep in the water
    if (out < -1.5) { wet++; assert.ok(hit(water, x, y), `dry water at ${x},${y}`); }
    if (out > 3.5) { dry++; assert.ok(!hit(water, x, y), `wet shore at ${x},${y}`); }
  }
  assert.ok(wet > 1000 && dry > 1000);
});

test("jetty: planks tiled per cell above the water, and the lake's water leaves out exactly its cells", () => {
  const J = { x: 384, y: 256, w: 64, h: 192 }; // over the north shore of the first circle
  const lakes = LAKE.map(([x, y, r]) => obj("lake", x - r, y - r, 2 * r, 2 * r));
  const s = scene(obj("jetty", J.x, J.y, J.w, J.h), ...lakes), planks = s.decals.filter((d) => d.uv === atlas.planks);
  assert.equal(planks.length, 12);
  for (const d of planks) assert.deepEqual([d.x1 - d.x0, d.y1 - d.y0, d.x0 % 32, d.y0 % 32, d.z], [32, 32, 0, 0, 0.85]);
  assert.equal(new Set(planks.map((d) => `${d.x0},${d.y0}`)).size, 12);
  for (const q of s.water) assert.ok(Math.ceil((q.x + q.w) / 32) <= J.x / 32 || Math.floor(q.x / 32) >= (J.x + J.w) / 32
    || Math.ceil((q.y + q.h) / 32) <= J.y / 32 || Math.floor(q.y / 32) >= (J.y + J.h) / 32, `water in a jetty cell at ${q.x},${q.y}`);
  const open = scene(...lakes).water;
  assert.ok(hit(open, 416.5, 400.5), "the jetty is over water");
  for (let y = 250.5; y < 460; y++) for (let x = 350.5; x < 480; x++)
    assert.equal(hit(s.water, x, y), hit(open, x, y) && !(x > J.x && x < J.x + J.w && y > J.y && y < J.y + J.h), `${x},${y}`);
  assert.deepEqual(s.solids, []);
});

test("a jetty that runs east-west gets the turned planks, so the boards still lie across it", () => {
  const d = scene(obj("jetty", 0, 0, 128, 64)).decals;
  assert.equal(d.length, 8);
  assert.ok(d.every((q) => q.uv === atlas.planksV));
});

test("pigeons are not baked into the ground: they are alive (pigeons.mjs)", () => {
  const s = houseScene([obj("pigeons", 100, 100, 0, 0)], atlas, { ...PROPS, pigeons: { w: 24, h: 20, solid: null, cells: [cell(772)] } }, O);
  assert.deepEqual([s.decals, s.solids], [[], []]);
});

const STREAM = { ...obj("stream", 600, 600, 0, 0, { width: 40 }), polyline: [{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 40, y: 80 }, { x: 40, y: 120 }, { x: 10, y: 150 }] };
const POND = obj("lake", 550, 680, 140, 140);

test("stream: sand 6 wider under water discs of its width, 8 units apart at most, end to end", () => {
  const s = scene(STREAM), sand = s.decals.filter((d) => d.uv === atlas.disc.sand), water = s.decals.filter((d) => d.uv === atlas.disc.water);
  assert.equal(sand.length + water.length, s.decals.length);
  assert.deepEqual(sand.map(centre), water.map(centre));
  for (const d of sand) assert.deepEqual([d.x1 - d.x0, d.z], [52, 0.2]);
  for (const d of water) assert.deepEqual([d.x1 - d.x0, d.z], [40, 0.55]);
  const at = water.map(centre);
  assert.deepEqual([at[0], at.at(-1)], [[600, 600], [610, 750]]);
  for (let i = 1; i < at.length; i++) assert.ok(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]) <= 8 + 1e-9, `gap ${i}`);
  assert.deepEqual(s.solids, []);
});

test("stream and pond: their water keeps to the drawn shore, with no dry seam between them", () => {
  const s = scene(STREAM, POND), circles = s.decals.filter((d) => d.uv === atlas.disc.water).map((d) => [...centre(d), (d.x1 - d.x0) / 2]);
  let wet = 0, dry = 0;
  for (let y = 560.5; y < 840; y++) for (let x = 530.5; x < 710; x++) {
    const out = Math.min(...circles.map(([cx, cy, r]) => Math.hypot(x - cx, y - cy) - r));
    if (out < -1.5) { wet++; assert.ok(hit(s.water, x, y), `dry water at ${x},${y}`); }
    if (out > 3.5) { dry++; assert.ok(!hit(s.water, x, y), `wet shore at ${x},${y}`); }
  }
  assert.ok(wet > 1000 && dry > 1000);
});

test("bridge: its art centred on the rectangle above the water, and the water leaves out exactly its cells", () => {
  const B = { x: 576, y: 640, w: 96, h: 64 };
  const s = scene(obj("bridge", B.x, B.y, B.w, B.h), STREAM), open = scene(STREAM).water;
  const deck = s.decals.filter((d) => d.uv.u0 === 1156 / 2048);
  assert.deepEqual(deck.map((d) => [...rect(d), d.z]), [[576, 642, 672, 702, 0.85]]);
  assert.ok(hit(open, 635.5, 660.5), "the bridge is over water");
  for (let y = 560.5; y < 780; y++) for (let x = 560.5; x < 690; x++)
    assert.equal(hit(s.water, x, y), hit(open, x, y) && !(x > B.x && x < B.x + B.w && y > B.y && y < B.y + B.h), `${x},${y}`);
  assert.deepEqual(s.solids, []);
});

test("a duck sits on the water, under the shadows", () => {
  const [d] = scene(obj("duck", 100, 100, 0, 0)).decals;
  assert.equal(d.z, 0.9);
});

test("zinc roof: a low gable with the corrugated cell, whatever its tiles", () => {
  const s = scene(house({ roof: "zinc", floors: 2 }));
  assert.deepEqual(s.houseAt(2, 3), { wall: atlas.houseWalls[3], trim: atlas.houseWalls[3], roof: atlas.zinc, gable: true });
  assert.deepEqual(s.gables.map((g) => [g.z, g.h, g.roof]), [[64, 5, atlas.zinc]]);
});

test("unfinished house: no parapet, a slab per cell at roof height, thin columns at the corners and every 2 cells", () => {
  const s = scene(house({ roof: "flat", unfinished: true, floors: 2 }, 64, 96, 160, 96)); // 5 x 3 cells
  assert.equal(s.houseAt(2, 3).gable, true); // what makes the mesher leave the parapet and the roof off
  assert.deepEqual(s.gables, []);
  assert.equal(s.decals.length, 15);
  for (const d of s.decals) assert.deepEqual([d.z, d.uv, d.x1 - d.x0, d.y1 - d.y0], [64, atlas.slab, 32, 32]);
  const cols = s.boxes.filter((b) => b.z0 === 64);
  for (const b of cols) assert.deepEqual([b.x1 - b.x0, b.y1 - b.y0, b.z1, b.top, b.side], [3, 3, 76, atlas.props.dark, atlas.slab]);
  assert.deepEqual(cols.map((b) => `${b.x0},${b.y0}`).sort(), [
    "64,96", "126.5,96", "190.5,96", "221,96", "64,158.5", "221,158.5", "64,189", "126.5,189", "190.5,189", "221,189",
  ].sort());
});

test("cover: its surface tiled per cell between the ground and the paths, the water untouched", () => {
  const s = scene(obj("cover", 32, 64, 96, 64, { surface: "stairs" }));
  assert.equal(s.decals.length, 6);
  for (const d of s.decals) assert.deepEqual([d.x1 - d.x0, d.y1 - d.y0, d.z, d.uv], [32, 32, 0.3, atlas.covers.stairs]);
  assert.deepEqual([s.solids, s.boxes], [[], []]);
});

test("a deck cover is a bridge deck: at jetty height, with the water cut out exactly under it", () => {
  const D = { x: 576, y: 640, w: 96, h: 64 };
  const s = scene(obj("cover", D.x, D.y, D.w, D.h, { surface: "asphalt", deck: true }), STREAM), open = scene(STREAM).water;
  const deck = s.decals.filter((d) => d.uv === atlas.covers.asphalt);
  assert.equal(deck.length, 6);
  for (const d of deck) assert.equal(d.z, 0.85);
  assert.ok(hit(open, 635.5, 660.5));
  for (let y = 560.5; y < 780; y++) for (let x = 560.5; x < 690; x++)
    assert.equal(hit(s.water, x, y), hit(open, x, y) && !(x > D.x && x < D.x + D.w && y > D.y && y < D.y + D.h), `${x},${y}`);
});

test("a dirt court: earth per cell, so it is not blown up, and faded lines", () => {
  const s = scene(obj("court", 0, 0, 256, 160, { dirt: true }));
  const ground = s.decals.filter((d) => d.z === 0.5), lines = s.decals.filter((d) => d.z === 0.75);
  assert.equal(ground.length, 40);
  for (const d of ground) assert.deepEqual([d.x1 - d.x0, d.y1 - d.y0, d.uv], [32, 32, atlas.covers.earth]);
  assert.equal(lines.length, 5);
  assert.ok(lines.every((l) => l.uv === atlas.chalk));
});

const signAtlas = { ...atlas, signPost: uv("post"), signLine: (t) => ({ uv: uv(t), w: t.length > 5 ? 56 : 40 }) };
const sign = (lines) => houseScene([obj("sign", 100, 200, 0, 0, { lines })], signAtlas, PROPS, O);

test("sign: stacked plates over people's heads on a post under them, not solid", () => {
  const s = sign("CL 16|AV KINO"), [post, a, b] = s.decals;
  assert.deepEqual([...rect(post), post.z, post.uv.n], [98.5, 200, 101.5, 218, 3, "post"]);
  assert.deepEqual([...rect(a), a.z, a.uv.n], [80, 182, 120, 194, 16.5, "CL 16"]);
  assert.deepEqual([...rect(b), b.z, b.uv.n], [72, 194, 128, 206, 16.5, "AV KINO"]);
  assert.deepEqual([s.decals.length, s.solids, s.boxes], [3, [], []]);
});

test("a one line sign keeps its foot and hangs its plate where the lower line would be", () => {
  const [post, plate, ...more] = sign("LA LOMA").decals;
  assert.deepEqual([post.y1, plate.y0, plate.y1, more], [218, 194, 206, []]);
});

test("door points and the streets layer draw nothing", () => {
  const kinds = ["door", "calle", "carrera", "avenida", "diagonal", "transversal", "callejon", "escalera", "paseo"];
  const s = scene(...kinds.map((k) => ({ ...obj(k, 0, 0, 64, 32, { plate: "Calle 10 # 11-12", shop: "tienda" }), polyline: [{ x: 0, y: 0 }, { x: 9, y: 9 }] })));
  for (const k of ["boxes", "decals", "gables", "solids", "water"]) assert.deepEqual(s[k], []);
});

test("tower: its cells only swap the roof, a lobby door on the front, a tank and plants on the roof, no atlas of its own", () => {
  const tower = (front) => houseScene([house({ style: "tower", floors: 6, roof: "flat", color: 2, front }, 64, 96, 192, 160)], { roof: atlas.roof, door: atlas.door, slab: atlas.slab }, PROPS, O);
  for (const front of ["n", "s"]) {
    const s = tower(front), [door, tank] = s.boxes;
    assert.deepEqual(s.houseAt(2, 3), { roof: atlas.roof[0] });
    assert.equal(s.houseAt(8, 3), null);
    assert.deepEqual([door.top, door.y0, door.y1, door.z0], [atlas.door, ...(front === "n" ? [95, 96] : [256, 257]), 0]);
    assert.deepEqual([tank.z0, tank.z1], [192, 206]);
    assert.ok(s.decals.length >= 3 && s.decals.every((d) => d.z > 192 && d.x0 >= 64 && d.x1 <= 256 && d.y0 >= 96 && d.y1 <= 256));
    assert.deepEqual([s.gables, s.solids, s.water], [[], [], []]);
  }
});
