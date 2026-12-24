import test from "node:test";
import assert from "node:assert/strict";
import { PROPS as GAME_PROPS } from "../game/props.mjs";
import { IN, OUT } from "../game/banks.mjs";
import { MARKS } from "../game/ground.mjs";
import { LEANING, houseScene, lampBases, leanZ, postBases, postFoot, reachOf, trunkBases } from "../game/houses.mjs";

const uv = (n) => ({ n });
const atlas = {
  houseWalls: Array.from({ length: 8 }, (_, i) => uv("w" + i)), houseRoofs: [uv("r0"), uv("r1"), uv("r2")],
  roof: Array.from({ length: 4 }, (_, i) => uv("roof" + i)), disc: { path: uv("path"), sand: uv("sand"), water: uv("water") }, planks: uv("planks"), planksV: uv("planksV"), door: uv("door"), garage: uv("garage"), fence: uv("fence"), coping: uv("coping"), doorTop: uv("door-top"), garageTop: uv("garage-top"), court: uv("court"), line: uv("line"),
  curtain: uv("curtain"), zinc: uv("zinc"), slab: uv("slab"), chalk: uv("chalk"), props: { dark: uv("dark") },
  covers: { earth: uv("dirt"), stairs: uv("stairs"), cement: uv("cement"), asphalt: uv("road"), sidewalk: uv("walk") },
  patios: { grass: uv("grass"), tile: uv("tile"), earth: uv("earth"), asphalt: uv("asphalt"), soil: uv("soil") },
  groundAt: (id, c, r) => { const u0 = id * 1000 + (c % 4) * 100, v0 = (r % 4) * 100; return { u0, v0, u1: u0 + 64, v1: v0 + 64 }; },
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
    assert.deepEqual(s.boxes.map((b) => [b.side, b.top]), [[atlas.door, atlas.doorTop], [atlas.garage, atlas.garageTop]]);
    for (const b of s.boxes) {
      assert.deepEqual([b.y0, b.y1], front === "n" ? [95, 96] : [192, 193]);
      assert.ok(b.x0 >= 64 && b.x1 <= 160 && b.z0 === 0);
    }
    assert.deepEqual(s.boxes.map((b) => [b.x1 - b.x0, b.z1]), [[12, 24], [30, 27]], "width and height of the door and the garage");
    assert.ok(s.boxes[0].x1 <= s.boxes[1].x0, "door and garage do not overlap");
  }
  assert.equal(scene(house({})).boxes.length, 1);
});

test("walls: a 14 high box and a solid each", () => {
  const s = scene(obj("wall", 30, 40, 4, 60));
  assert.deepEqual([...rect(s.boxes[0]), s.boxes[0].z0, s.boxes[0].z1, s.boxes[0].top, s.boxes[0].side], [30, 40, 34, 100, 0, 14, atlas.coping, atlas.fence]);
  assert.equal(s.boxes[0].every, 32, "the brick keeps its size");
  assert.deepEqual(s.solids, [{ x: 30, y: 40, w: 4, h: 60 }]);
});

test("patio and court are flat decals near the ground, the lines above the court", () => {
  const s = scene(obj("patio", 0, 0, 32, 32, { surface: "earth" }), obj("court", 100, 100, 288, 192));
  const [patio, ...rest] = s.decals, turf = rest.filter((d) => d.uv === atlas.court), lines = rest.filter((d) => d.uv !== atlas.court), court = turf[0];
  assert.deepEqual([...rect(patio), patio.uv], [0, 0, 32, 32, atlas.patios.earth]);
  assert.equal(turf.length, 54); // a cell each, or its grain would be blown up
  assert.deepEqual([rect(court), rect(turf.at(-1))], [[100, 100, 132, 132], [356, 260, 388, 292]]);
  assert.equal(lines.length, 5);
  for (const l of lines) { assert.equal(l.uv, atlas.line); assert.ok(l.z > court.z && l.z < 1); assert.ok(l.x0 >= 100 && l.x1 <= 388 && l.y0 >= 100 && l.y1 <= 292); } // below the ground shadows
  assert.ok(lines.some((l) => l.x0 === 243 && l.x1 === 245), "halfway line across the long side");
});

test("asphalt and soil patios; a stripe is a white decal just above them", () => {
  const s = scene(obj("patio", 0, 0, 32, 32, { surface: "asphalt" }), obj("patio", 64, 0, 32, 32, { surface: "soil" }), obj("stripe", 10, 8, 2, 40));
  const [a, b, line] = s.decals;
  assert.deepEqual([a.uv, b.uv], [atlas.groundAt(0, 0, 0), atlas.patios.soil]); // a painted patio takes its whole cell
  assert.deepEqual([...rect(line), line.uv], [10, 8, 12, 48, atlas.line]);
  assert.ok(line.z > a.z && line.z < 2);
  assert.deepEqual(s.solids, []);
});

test("a patio or a cover of the ground itself is cut along the grid, each piece the ground of its cell", () => {
  const s = scene(obj("patio", 16, 0, 32, 32, { surface: "grass" }), obj("cover", 160, 32, 32, 64, { surface: "sidewalk" }));
  const [a, b, c, d] = s.decals, left = atlas.groundAt(2, 0, 0), right = atlas.groundAt(2, 1, 0), mid = (q) => (q.u0 + q.u1) / 2;
  assert.deepEqual([rect(a), rect(b)], [[16, 0, 32, 32], [32, 0, 48, 32]]);
  assert.deepEqual([a.uv, b.uv], [{ ...left, u0: mid(left) }, { ...right, u1: mid(right) }]);
  assert.deepEqual([c.uv, d.uv], [atlas.groundAt(1, 5, 1), atlas.groundAt(1, 5, 2)]);
});

test("booth: a 24 high box with its own top and side, and a solid", () => {
  const s = scene(obj("booth", 30, 40, 28, 28));
  assert.deepEqual(s.boxes, [{ x0: 30, y0: 40, x1: 58, y1: 68, z0: 0, z1: 24, top: atlas.roof[3], side: atlas.houseWalls[0] }]);
  assert.deepEqual(s.solids, [{ x: 30, y: 40, w: 28, h: 28 }]);
});

test("the kerb's lamps lean: the foot under people, the arm over the cars, no solid", () => {
  const CAR = 2, PEOPLE = 4; // z in main.js: the cars, and the lower edge of people
  for (const [type, tall] of [["streetlamp", 96], ["streetlantern", 64]]) {
    const s = houseScene([obj(type, 200, 300, 0, 0)], atlas, GAME_PROPS, O), [{ quad }] = s.decals, { w, h, rise } = GAME_PROPS[type], [l, r] = reachOf(GAME_PROPS[type]);
    assert.ok(Math.abs(h + rise - tall) < 1e-9, `${type} foot to top`);
    assert.deepEqual([s.decals.length, s.solids], [1, []]);
    const [a, b, c, d] = quad;
    for (const [q, x, y] of [[a, -w / 2 - l, -h / 2 - rise], [b, w / 2 + r, -h / 2 - rise], [c, w / 2 + r, h / 2], [d, -w / 2 - l, h / 2]]) assert.ok(Math.hypot(q[0] - 200 - x, q[1] - 300 - y) < 1e-9, "a flat quad's corners");
    assert.ok(c[2] === d[2] && c[2] < PEOPLE && c[2] > 1, "the foot: under people, over the shadows");
    assert.ok(a[2] === b[2] && a[2] === leanZ(tall) && a[2] > CAR + 5);
  }
});
test("what stands up leans: the foot stays on the ground where it was, the top is high, what rises included", () => {
  for (const type of LEANING) {
    if (type === "flag") continue; // on its mast's foot: below
    const s = houseScene([obj(type, 200, 300, 0, 0)], atlas, GAME_PROPS, O), [{ quad }] = s.decals, { w, h, rise = 0, solid } = GAME_PROPS[type];
    const [a, b, c, d] = quad, [l, r] = reachOf(GAME_PROPS[type]);
    for (const [q, x, y] of [[a, -w / 2 - l, -h / 2 - rise], [b, w / 2 + r, -h / 2 - rise], [c, w / 2 + r, h / 2], [d, -w / 2 - l, h / 2]]) assert.ok(Math.hypot(q[0] - 200 - x, q[1] - 300 - y) < 1e-9, `${type} corner`);
    assert.deepEqual([a[2], b[2], c[2], d[2]].map((z) => z.toFixed(6)), [leanZ(h + rise), leanZ(h + rise), 1.5, 1.5].map((z) => z.toFixed(6)), type);
    assert.deepEqual(s.solids, solid ? [{ x: 200 + solid.dx, y: 300 + solid.dy, w: solid.w, h: solid.h }] : [], `${type}: its foot blocks as before`);
  }
  // up on a roof, it stays as it was
  assert.deepEqual(houseScene([obj("tank", 200, 300, 0, 0, { z: 64 })], atlas, GAME_PROPS, O).veils, []);
});

test("a flag stands on its point, three phases of two drawings to and fro, one shadow; the public buildings' too", () => {
  const s = houseScene([obj("flag", 200, 300, 0, 0)], atlas, GAME_PROPS, O), { w, h } = GAME_PROPS.flag;
  assert.deepEqual(s.decals.map((q) => q.phase), [0, 1, 2]);
  const [a, b, c] = s.decals;
  assert.deepEqual([a.uv, c.uv.u0 !== a.uv.u0], [b.uv, true]);
  for (const q of s.decals) assert.deepEqual([q.x0, q.y0, q.x1, q.y1, q.quad[2][2]], [200 - w / 2, 300 - h, 200 + w / 2, 300, 1.5]);
  assert.deepEqual([s.veils.length, s.veils[0].sheer, s.casts.length, s.boxes, s.solids], [3, true, 1, [], []]);
  const police = houseScene([obj("police", 0, 0, 256, 96, { part: "forecourt", floors: 0, front: "n" })], { civic: {} }, GAME_PROPS, O);
  assert.deepEqual([police.decals.length, police.decals[0].y1], [3, 85.5]);
});

test("a pump stands in the middle of its rectangle, its foot where the box had it, and blocks nothing here", () => {
  const s = houseScene([obj("pump", 64, 96, 32, 32)], atlas, GAME_PROPS, O), [q, ...more] = s.decals;
  assert.equal(more.length, 0);
  assert.ok(Math.abs((q.x0 + q.x1) / 2 - 80) < 1e-9 && q.y1 === 120 && q.y1 - q.y0 >= 26 && q.y1 - q.y0 <= 30);
  assert.deepEqual([s.casts.length, s.veils.length, s.solids], [1, 1, []]);
});

test("a bike keeps inside its cell, and short of the wall south of it", () => {
  const { w } = GAME_PROPS.bike, at = (x, y) => houseScene([obj("bike", x, y, 0, 0)], atlas, GAME_PROPS, O).decals[0];
  for (const [x, y, mid, foot] of [[322, 330, 332, 340], [336, 342, 336, 348], [349, 338, 340, 348]]) {
    const q = at(x, y);
    assert.ok(Math.abs((q.x0 + q.x1) / 2 - mid) < 1e-9 && Math.abs(q.y1 - foot) < 1e-9, `${x},${y}: ${q.x0} ${q.y1}`);
    assert.ok(Math.abs(q.x1 - q.x0 - w) < 1e-9 && q.x0 >= 320 && q.x1 <= 352);
  }
});

test("a tree just south of a building ends at its wall, its foot and what it blocks where they were; elsewhere it keeps its size", () => {
  const { w, h, rise } = GAME_PROPS.tree, top = 300 - h / 2 - rise, foot = 300 + h / 2, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  const plant = (...more) => houseScene([...more, obj("tree", 200, 300, 0, 0)], atlas, GAME_PROPS, O), of = (s) => s.veils[0], alone = plant();
  const s = plant(house({}, 128, 160, 128, top + 11 - 160)), q = of(s), k = (foot - top - 12) / (foot - top);
  near(q.y0, top + 12); near(q.y1, foot); near(q.x1 - q.x0, w * k); near((q.x0 + q.x1) / 2, 200); near(q.quad[0][2], leanZ(foot - top - 12)); near(q.quad[2][2], 1.5);
  assert.deepEqual(s.solids, alone.solids);
  for (const b of [house({}, 128, 160, 128, top - 160), house({}, 300, 160, 96, 96), house({}, 128, foot, 128, 96)]) assert.deepEqual([of(plant(b)).x0, of(plant(b)).y0], [200 - w / 2, top]);
});

test("shadows: what stands casts its own drawing from its foot, turned to the sun unless it is as wide as a wall; low things a short one; nothing up on a roof", () => {
  const cast = (type, p) => houseScene([obj(type, 200, 300, 0, 0, p)], atlas, GAME_PROPS, O);
  for (const type of LEANING) {
    if (type === "flag") continue;
    const { casts: [c, more], decals: [{ uv, y0, y1 }] } = cast(type), [tl, tr, br, bl] = c.quad;
    assert.equal(more, undefined);
    assert.deepEqual([tl[3], tl[4], br[3], br[4]], [uv.u0, uv.v0, uv.u1, uv.v1], type);
    assert.deepEqual([br[2], bl[2], tl[2] === tr[2]], [0, 0, true]);
    assert.ok(tl[2] > 0.8 * (y1 - y0) && tl[2] <= y1 - y0, `${type}: as high as it is drawn`);
    assert.ok(c.quad.every((q) => q[1] < y1 && q[1] > y1 - 4), "at its foot");
    const width = (l, r) => r[0] + r[5] - l[0] - l[5];
    const [l, r] = reachOf(GAME_PROPS[type]), drawn = GAME_PROPS[type].w + l + r;
    assert.ok(Math.abs(width(tl, tr) - drawn) < 1e-9 && Math.abs(width(bl, br) - drawn) < 1e-9);
  }
  for (const type of ["tree", "lamp"]) assert.ok(cast(type).casts[0].quad.every((q) => q[0] === 200 + GAME_PROPS[type].solid.dx + GAME_PROPS[type].solid.w / 2 && q[5] !== 0), "round its trunk");
  assert.ok(cast("stall").casts[0].quad.every((q) => q[5] === 0));
  const foot = (variant) => cast("streetlamp", { variant }).casts[0].quad[0][0] - 200;
  assert.ok(foot(0) > 5 && Math.abs(foot(0) + foot(1)) < 1e-9, "the kerb's lamp on either hand");
  const bench = cast("bench").casts[0].quad;
  assert.ok(bench.every((q) => q[2] === bench[0][2] && q[2] < 10));
  assert.equal(cast("fountain").casts.length, 1, "one for its three drawings");
  assert.deepEqual(cast("tank", { z: 64 }).casts.concat(cast("bush", { z: 64 }).casts), []);
});

// The depth buffer against gl.person in main.js: 32 wide, its head (y - 16) at z 16 and the lower edge (y + 16) at z 4, feet at y + 14.
test("somebody 3 units south of a trunk's foot is drawn over the tree, 6 north is hidden by it", () => {
  for (const type of ["tree", "tree-small", "pine", "palm"]) {
    const [{ quad }] = houseScene([obj(type, 200, 300, 0, 0)], atlas, GAME_PROPS, O).decals, [[, top, topZ], , [, foot, footZ]] = quad;
    const tree = (y) => footZ + (topZ - footZ) * (foot - y) / (foot - top);
    const over = (feet) => { // of the part of them over the tree's drawing, the share that is drawn on it
      let on = 0, all = 0;
      for (let y = feet - 30; y <= Math.min(feet, foot); y += 0.5) if (y >= top) { all++; on += 4 + 12 * (feet + 2 - y) / 32 > tree(y); }
      return on / all;
    };
    assert.equal(over(foot + 3), 1, `${type}: all of them, 3 south`);
    assert.ok(over(foot - 6) < 0.2, `${type}: ${over(foot - 6)} of them, 6 north`);
  }
});

test("props: decals centred on the point, atlas uv below y 1024, one height above the walls, solids from the footprint", () => {
  const s = scene(obj("tree", 200, 300, 0, 0, { variant: 1 }), obj("bush", 200, 500, 0, 0), obj("tree", 200, 3500, 0, 0));
  assert.deepEqual(s.veils, s.decals); // canopy.mjs may draw each again over Kino
  assert.deepEqual(s.veils.map((q) => q.sheer), [true, false, true]);
  const [a, b, c] = s.decals;
  assert.deepEqual(rect(a), [168, 260, 232, 340]);
  assert.deepEqual(a.uv, { u0: 132 / 2048, v0: 1024 / 2048, u1: 252 / 2048, v1: 1084 / 2048 });
  assert.deepEqual([a.quad[3][2], b.quad[3][2], c.quad[3][2]], [1.5, 1.5, 1.5]); // they stand: see below
  const [{ z }] = scene(obj("pot", 200, 300, 0, 0)).decals;
  assert.ok(z > 1 && z < 4, "a pot under the people");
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

// The blended marks of water and paths: the picture's mark each corner is in, and how deep it is told.
const [SX, , SW] = MARKS.shore, deepAt = (p) => ((p[3] - 1) * 2048 - 1536 - SX) / SW * (OUT + IN) - OUT;
const bed = (s) => s.decals.filter((d) => d.soft && !d.mark && d.z === 0.55);
// How deep the drawn water is at a point, or -OUT where nothing is drawn: as the two triangles of its quad tell it.
function drawn(quads, x, y) {
  const d = quads.find((q) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1);
  if (!d) return -OUT;
  const [a, b, c, e] = d.quad.map(deepAt), u = (x - d.x0) / (d.x1 - d.x0), v = (y - d.y0) / (d.y1 - d.y0);
  return u > v ? a + (b - a) * u + (c - b) * v : a + (c - e) * u + (e - a) * v;
}

test("lake: one layer over the ground, deeper towards the middle, with a few glints inside it, the same every time", () => {
  const s = lake(), quads = bed(s), glints = s.decals.filter((d) => /^ripple/.test(d.mark));
  for (const [i, a] of quads.entries()) for (const b of quads.slice(i + 1)) assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), "drawn twice");
  for (let y = 281.5; y < 820; y += 7) for (let x = 181.5; x < 810; x += 7) {
    const out = Math.min(...LAKE.map(([cx, cy, r]) => Math.hypot(x - cx, y - cy) - r));
    if (out < -3) assert.ok(drawn(quads, x, y) > 0, `dry at ${x},${y}`);
    if (out > 6) assert.ok(drawn(quads, x, y) < 0, `wet at ${x},${y}`);
  }
  assert.ok(Math.abs(drawn(quads, 401, 503) - IN) < 1e-6);
  assert.ok(glints.length >= LAKE.length * 2 && glints.length <= LAKE.length * 4);
  for (const g of glints) assert.ok(LAKE.some(([cx, cy, r]) => Math.hypot((g.x0 + g.x1) / 2 - cx, (g.y0 + g.y1) / 2 - cy) < r), "a glint on land");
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

test("stream and pond: their water keeps to the drawn shore, with no dry seam between them", () => {
  const s = scene(STREAM, POND), along = [];
  for (let i = 1; i < STREAM.polyline.length; i++) for (let k = 0; k <= 8; k++) along.push([0, 1].map((j) => [STREAM.x, STREAM.y][j] + [STREAM.polyline[i - 1], STREAM.polyline[i]].map((p) => [p.x, p.y][j]).reduce((a, b) => a + (b - a) * k / 8)));
  // one water: none of it shallow where the stream comes into the pond
  for (const [x, y] of along) assert.ok(drawn(bed(s), x, y) > IN / 2, `a seam at ${x},${y}`);
  const circles = [...along.map((p) => [...p, 20]), [620, 750, 70]];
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
  const deck = s.decals.filter((d) => d.uv?.u0 === 1156 / 2048);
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
  const deck = s.decals.filter((d) => d.z === 0.85);
  assert.equal(deck.length, 6);
  for (const d of deck) assert.deepEqual(d.uv, atlas.groundAt(0, d.x0 / 32, d.y0 / 32));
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

const near = (v) => (typeof v === "number" ? +v.toFixed(3) : v);

test("sign: a post that stands and leans where the plate's post was, never past its pavement cell, solid for Kino alone", () => {
  const signs = [obj("sign", 100, 200, 0, 0, { lines: "CL 16|AV KINO" })], s = houseScene(signs, atlas, GAME_PROPS, O), [post, ...more] = s.decals;
  assert.deepEqual([...rect(post), more.length].map(near), [96.6, 182, 107.4, 218, 0], "6 off the edge of its cell");
  assert.deepEqual(post.quad.map((v) => near(v[2])), [leanZ(36), leanZ(36), leanZ(0), leanZ(0)]);
  assert.deepEqual([s.solids, s.boxes], [[], []]);
  assert.deepEqual([s.veils.length, s.veils[0].sheer, s.veils[0].back, s.veils[0].sx0, s.veils[0].sx1], [1, false, 213, 98, 106]);
  assert.deepEqual(postBases([...signs, obj("lamp", 0, 0, 0, 0)]), [{ x: 98, y: 213, w: 8, h: 5 }]);
  // its shadow turns to the sun from its own foot, not from the map's point
  assert.deepEqual([s.casts.length, s.casts[0].x, s.casts[0].y], [1, 102, 216]);
  assert.deepEqual(postFoot({ x: 176, y: 88 }), { x: 176, y: 96 }, "the road begins beyond the cell");
});

test("door points and the streets layer draw nothing", () => {
  const kinds = ["door", "calle", "carrera", "avenida", "diagonal", "transversal", "callejon", "escalera", "paseo"];
  const s = scene(...kinds.map((k) => ({ ...obj(k, 0, 0, 64, 32, { plate: "Calle 10 # 11-12", shop: "tienda" }), polyline: [{ x: 0, y: 0 }, { x: 9, y: 9 }] })));
  for (const k of ["boxes", "decals", "gables", "solids", "water"]) assert.deepEqual(s[k], []);
});

const inks = { base: [..."01234567"].map((i) => uv("base" + i)), wood: [..."01234567"].map((i) => uv("wood" + i)), plaster: uv("plaster"), stone: uv("stone"), stoneDark: uv("stoneDark"), iron: uv("iron") };
const cell01 = { u0: 0, v0: 0, u1: 1, v1: 1 };
const oldTown = {
  ...atlas, wall: [uv("wall0")], signs: {}, temple: uv("banco"), civic: { signs: { school: uv("book") } },
  covers: { ...atlas.covers, cobble: cell01, slab: cell01, cement: uv("cement") },
  colonial: { wall: uv("whitewash"), teja: cell01, bloom: uv("bloom"), beams: uv("beams"), ink: inks },
};
const town = (...o) => houseScene(o, oldTown, PROPS, O);
const colonial = (p, c = 2, r = 3, w = 3, h = 3) => obj("house", c * 32, r * 32, w * 32, h * 32, { style: "colonial", color: 2, floors: 1, front: "s", roof: "gable", ...p });
// shoelace in plan: a flat quad wound like the mesher's has a positive area, so it faces up
const area = (q) => q.reduce((n, a, i) => { const b = q[(i + 1) % q.length]; return n + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

test("colonial house: whitewash, tile gable with eaves over front and back only, beam ends within 5 units", () => {
  const s = town(colonial({}));
  assert.deepEqual(s.houseAt(2, 3), { wall: oldTown.colonial.wall, trim: oldTown.colonial.wall, roof: oldTown.colonial.teja, gable: true });
  assert.deepEqual(s.gables.map((g) => [...rect(g), g.ridge]), [[64, 92, 160, 196, "x"]]);
  const beams = s.decals.filter((d) => d.uv === oldTown.colonial.beams);
  assert.equal(beams.length, 6);
  for (const d of beams) assert.ok(d.y0 >= 91 && d.y1 <= 197 && d.z < s.gables[0].z);
  const [base, door] = s.boxes;
  assert.deepEqual([base.top, door.top, base.z1, door.z1], [inks.base[2], inks.wood[2], 8, 19]);
  assert.equal(s.boxes.length, 2, "one floor: no balcony");
  assert.equal(town(colonial({ front: "w" })).gables[0].ridge, "y");
});

test("colonial balcony: at the second floor, 6 deep, on the front, whichever way it faces", () => {
  for (const [front, out] of [["s", (b) => b.y1 - 192], ["n", (b) => 96 - b.y0], ["e", (b) => b.x1 - 160], ["w", (b) => 64 - b.x0]]) {
    const up = town(colonial({ floors: 2, balcony: true, front })).boxes.filter((b) => b.z0 >= 32);
    assert.equal(up.length, 4);
    assert.equal(Math.max(...up.map(out)), 6, front);
  }
});

test("court house: the patio carries no cell, the roof falls both ways and meets in mitres, facing up", () => {
  const s = town(colonial({ roof: "court", court: "4,5,3,2", floors: 2 }, 2, 3, 7, 6));
  assert.equal(s.houseAt(4, 5), null);
  assert.ok(s.houseAt(3, 5) && s.houseAt(7, 5) && s.houseAt(4, 4));
  assert.ok(s.gables.every((g) => g.quad));
  let sum = 0;
  for (const g of s.gables) {
    assert.ok(area(g.quad) >= 0);
    sum += area(g.quad);
    for (const [x, y, z, u, v] of g.quad) assert.ok(u >= -1e-9 && u <= 1 + 1e-9 && v >= 0 && v <= 1 && z >= 62 && z <= 76 && !(x > 4 * 32 + 3 && x < 7 * 32 - 3 && y > 5 * 32 + 3 && y < 7 * 32 - 3));
  }
  // eave rectangle (front and back stand 4 out) less the patio's (3 in): the eight slopes cover it once
  assert.equal(Math.round(sum), 224 * 200 - 90 * 58);
});

test("yard wall and statue base", () => {
  const s = town(obj("wall", 0, 0, 96, 6, { style: "colonial", flowers: true }), obj("statue-base", 320, 320, 96, 96));
  assert.deepEqual([s.boxes[0].z1, s.boxes[0].top], [14, inks.plaster]);
  assert.ok(s.decals.some((d) => d.uv === oldTown.colonial.teja) && s.decals.some((d) => d.uv === oldTown.colonial.bloom));
  const steps = s.boxes.slice(1, 4);
  assert.deepEqual(steps.map((b) => [b.x1 - b.x0, b.z1]), [[92, 4], [68, 8], [44, 12]]);
  assert.equal(s.solids.length, 2);
  assert.equal(town(obj("wall", 0, 0, 96, 6)).boxes[0].side, atlas.fence, "other walls stay brick");
});

test("cobble and slab covers: a quarter turn per cell by position for the flags, none for the photographed cobbles, slab above cobble", () => {
  const s = town(obj("cover", 0, 0, 320, 320, { surface: "cobble" }), obj("cover", 0, 0, 320, 32, { surface: "slab" }));
  assert.equal(s.decals.length, 110);
  const turns = (list) => new Set(list.map((d) => String(d.quad[0].slice(3)))).size;
  assert.equal(turns(s.decals.slice(0, 100)), 1);
  assert.ok(turns(s.decals.slice(100)) > 1);
  for (const d of s.decals) { assert.ok(area(d.quad) > 0); assert.equal(area(d.quad.map((q) => q.slice(3))), 1, "turned, never mirrored"); }
  assert.ok(s.decals[100].z - s.decals[0].z >= 0.1);
});

test("public colonial buildings: cross on the church, dome on its tower, columns before the congress, signs on museum and library", () => {
  const civ = (type, part, p = {}, w = 7, h = 9) => town(obj(type, 64, 64, w * 32, h * 32, { part, floors: 3, front: "s", ...p }));
  const church = civ("church", "main");
  assert.equal(church.gables[0].ridge, "y", "the nave runs back from the facade");
  assert.equal(church.decals.filter((d) => d.uv === inks.iron).length, 2);
  assert.equal(church.houseAt(2, 2).wall, oldTown.wall[0]);
  assert.deepEqual(civ("church", "tower", { floors: 5 }, 2, 2).decals.filter((d) => d.uv === atlas.disc.sand || d.uv === atlas.disc.path).length, 2);
  const columns = civ("congress", "columns", {}, 14, 1);
  assert.ok(columns.boxes.length > 12 && columns.solids.length > 10);
  assert.equal(columns.houseAt(2, 2), null);
  assert.equal(civ("congress", "main", {}, 14, 3).decals.filter((d) => d.uv === oldTown.covers.cement).length, 42);
  assert.equal(civ("city-hall", "main", { balcony: true, front: "e" }, 5, 14).boxes.filter((b) => b.z0 >= 32).length, 8, "balconies on both upper floors");
  for (const [type, art] of [["museum", "banco"], ["library", "book"]]) assert.ok(civ(type, "main", { court: "4,4,2,2" }, 6, 7).boxes.some((b) => b.top.n === art));
});

test("the sign of a museum or a library goes on the south front when that is free, else on the roof", () => {
  for (const [type, art] of [["museum", "banco"], ["library", "book"]]) for (const free of [true, false]) {
    const o = obj(type, 64, 64, 192, 224, { part: "main", floors: 2, front: "n", court: "4,4,2,2" }), asked = [];
    const s = houseScene([o], oldTown, PROPS, { tile: 32, floorH: 32, facade: (q, uv) => (asked.push([q, uv.n]), free) });
    assert.deepEqual(asked, [[o, art]]);
    assert.equal(s.boxes.some((q) => q.top.n === art), !free);
  }
});

test("tower: its cells take the glass walls and a flat roof, a lobby door on the front, a tank and plants on the roof, nothing else", () => {
  const tower = (front) => houseScene([house({ style: "tower", floors: 6, roof: "flat", color: 2, front }, 64, 96, 192, 160)], { roof: atlas.roof, curtain: atlas.curtain, door: atlas.door, slab: atlas.slab }, PROPS, O);
  for (const front of ["n", "s"]) {
    const s = tower(front), [door, tank] = s.boxes;
    assert.deepEqual(s.houseAt(2, 3), { roof: atlas.roof[0], wall: atlas.curtain });
    assert.equal(s.houseAt(8, 3), null);
    assert.deepEqual([door.top, door.y0, door.y1, door.z0], [atlas.door, ...(front === "n" ? [95, 96] : [256, 257]), 0]);
    assert.deepEqual([tank.z0, tank.z1], [192, 206]);
    assert.ok(s.decals.length >= 3 && s.decals.every((d) => d.z > 192 && d.x0 >= 64 && d.x1 <= 256 && d.y0 >= 96 && d.y1 <= 256));
    assert.deepEqual([s.gables, s.solids, s.water], [[], [], []]);
  }
});

test("the map's four bushes show all twelve of the sheet, each place always the same one", () => {
  const cells = Array.from({ length: 12 }, (_, i) => cell(i));
  const shown = (x, variant) => houseScene([obj("bush", x, 96, 0, 0, { variant })], atlas, { bush: { w: 26, h: 20, solid: null, cells } }, O).decals[0].uv;
  const seen = new Set();
  for (let x = 16; x < 2000; x += 32) for (let v = 0; v < 4; v++) {
    assert.deepEqual(shown(x, v), shown(x, v));
    seen.add(JSON.stringify(shown(x, v)));
  }
  assert.equal(seen.size, 12);
});

test("path: with the ground's photographs, one layer of its earth that fades into the grass, and stones on it", () => {
  const surfaceAt = (name) => ({ u0: 1.25, v0: 0.5, u1: 1.3, v1: 0.6, name });
  const s = houseScene([{ ...obj("path", 100, 100, 0, 0, { width: 48 }), polyline: [{ x: 0, y: 0 }, { x: 200, y: 0 }] }], { ...atlas, surfaceAt }, PROPS, O);
  const earth = s.decals.filter((d) => d.soft && !d.mark), stones = s.decals.filter((d) => d.mark === "pebbles");
  assert.ok(earth.length && stones.length && earth.every((d) => d.z === 0.35 && d.quad.every((p) => p[3] >= 1.25 - 1e-9 && p[3] <= 1.3 + 1e-9)));
  const shown = (x, y) => earth.find((d) => x >= d.x0 && x < d.x1 && y >= d.y0 && y < d.y1)?.quad.map((p) => p[5]);
  assert.deepEqual(shown(200, 101), [1, 1, 1, 1], "whole in its middle");
  assert.equal(shown(200, 148), undefined, "nothing well off it");
  assert.ok(earth.some((d) => d.quad.some((p) => p[5] > 0 && p[5] < 1)), "a soft edge");
});

test("the feet of the lamp posts, under where they are drawn, and of the trunks, as the scene has them", () => {
  const [a, b, c] = lampBases([obj("streetlamp", 200, 300, 0, 0), obj("streetlamp", 200, 300, 0, 0, { variant: 1 }), obj("streetlantern", 200, 300, 0, 0), obj("lamp", 0, 0, 0, 0)], GAME_PROPS), { w, h } = GAME_PROPS.streetlamp;
  assert.ok(Math.abs(a.x + 3 - (200 + 0.29 * w)) < 1e-9 && Math.abs(b.x + 3 - (200 - 0.29 * w)) < 1e-9 && c.x + 3 === 200);
  for (const q of [a, b]) assert.ok(Math.abs(q.y + q.h - (300 + h / 2)) < 1e-9);
  const trees = ["tree", "tree-small", "pine", "palm", "lamp"].map((type) => obj(type, 200, 300, 0, 0));
  assert.deepEqual(trunkBases([...trees, obj("bench", 200, 300, 0, 0)], GAME_PROPS), houseScene(trees, atlas, GAME_PROPS, O).solids);
});

test("a house with the wooden door on its wall has no door box before it", () => {
  const atlas = { houseWalls: Array.from({ length: 10 }, (_, i) => ({ i })), door: { d: 1 }, doorTop: {} };
  const o = { type: "house", x: 0, y: 0, w: 96, h: 64, properties: { floors: 1, color: 2, roof: "flat", front: "s" } };
  const with_ = houseScene([o], atlas, {}, { tile: 32, floorH: 32 }), without = houseScene([o], atlas, {}, { tile: 32, floorH: 32, wooden: () => true });
  assert.equal(with_.boxes.length, 1);
  assert.equal(without.boxes.length, 0);
});
