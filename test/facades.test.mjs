// Which ground floor or window each cell of a wall shows (game/facades.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { facadeRun, facadeWalls, woodenDoor } from "../game/facades.mjs";

const cell = (more) => ({ paved: true, door: false, shop: false, front: false, ...more });
const run = (n, more = () => ({})) => Array.from({ length: n }, (_, i) => cell(more(i)));
const seeds = Array.from({ length: 200 }, (_, i) => [i, i * 7 + 3, i % 4]);
const DOORS = ["portalBeige", "portalCream", "office", "door", "wood", "shop"];

test("stable: the same side always shows the same", () => {
  for (const family of ["beige", "brick", "offices", "flats", "house"]) for (const floor of [0, 1, 3])
    assert.deepEqual(facadeRun(family, floor, run(9), [4, 5, 1]), facadeRun(family, floor, run(9), [4, 5, 1]));
});

test("upper floors: about a third of the cells, never the same twice in a row, offices none", () => {
  for (const family of ["beige", "brick", "flats", "house"]) {
    let some = 0;
    for (const seed of seeds) {
      const out = facadeRun(family, 2, run(10), seed);
      out.forEach((name, i) => { if (name) { some++; assert.notEqual(name, out[i - 1]); } });
    }
    assert.ok(some > 2000 * 0.2 && some < 2000 * 0.4, `${family}: ${some}`);
  }
  for (const seed of seeds) assert.ok(facadeRun("offices", 1, run(10), seed).every((n) => n === null));
});

test("only a side with pavement before it has doors and shop fronts", () => {
  for (const family of ["beige", "brick", "offices", "flats", "house"]) for (const seed of seeds)
    assert.ok(facadeRun(family, 0, run(6, (i) => ({ paved: false, door: i === 2, shop: true })), seed).every((n) => n === null));
});

test("a city building's true door is its one entrance", () => {
  const entrance = { beige: "portalBeige", brick: "shopBrick", offices: "office", flats: "portalCream" };
  for (const [family, name] of Object.entries(entrance)) for (const shop of [false, true]) for (const seed of seeds) {
    const out = facadeRun(family, 0, run(8, (i) => ({ door: i === 3, shop })), seed);
    assert.equal(out[3], name);
    assert.equal(out.filter((n) => DOORS.includes(n)).length, family === "brick" ? 0 : 1);
    out.forEach((n, i) => { if (n) assert.notEqual(n, out[i - 1], `${family} ${seed} ${i}`); });
    if (family === "brick") assert.deepEqual([out[2], out[4]], [null, null], "no other glass door beside the true one");
  }
});

test("shop faces show shop windows or closed shutters; without a shop or a door, a brick or office wall stays plain", () => {
  assert.ok(facadeRun("brick", 0, run(8, () => ({ shop: true })), [1, 2, 0]).includes("shopBrick"));
  assert.ok(facadeRun("flats", 0, run(8, () => ({ shop: true })), [1, 2, 0]).includes("shutterCream"));
  for (const family of ["brick", "offices"]) for (const seed of seeds) assert.ok(facadeRun(family, 0, run(8), seed).every((n) => n === null));
});

test("a house: the wooden door where its true one is and no other on its front; off it, a door and a garage at most, never side by side", () => {
  for (const seed of seeds) {
    const front = facadeRun("house", 0, run(4, (i) => ({ front: true, door: i === 1 })), seed);
    assert.deepEqual(front, [null, "wood", null, null]);
    assert.ok(facadeRun("house", 0, run(4, () => ({ front: true })), seed).every((n) => n === null));
  }
  const seen = new Set();
  for (const seed of seeds) {
    const out = facadeRun("house", 0, run(5), seed);
    for (const name of ["door", "garage", "shop"]) assert.ok(out.filter((n) => n === name).length <= 1);
    out.forEach((n, i) => { if (n) { seen.add(n); assert.ok(!out[i + 1]); } });
    if (out.includes("shop")) assert.ok([0, 4].includes(out.indexOf("shop")), "a corner shop at an end");
  }
  assert.deepEqual([...seen].sort(), ["door", "garage", "shop"]);
});

const house = (more, props) => ({ type: "house", x: 32, y: 32, w: 96, h: 64, properties: { front: "s", color: 2, floors: 2, ...props }, ...more });
const pave = { tile: 32, groundId: () => 1, floorsAt: () => 0 };

test("the wooden door replaces the house's own only in the middle of a cell, on pavement, on a house with a facade colour", () => {
  assert.equal(woodenDoor(house(), pave), true);
  assert.equal(woodenDoor(house({ w: 128 }), pave), false, "between two cells");
  assert.equal(woodenDoor(house({}, { color: 8 }), pave), false);
  assert.equal(woodenDoor(house(), { ...pave, groundId: () => 7 }), false, "a yard");
  assert.equal(woodenDoor(house(), { ...pave, floorsAt: () => 2 }), false);
});

test("facadeWalls: the true doors of the map take their cells, each floor of each side on its own", () => {
  const plain = { u0: 0 }, atlas = { wall: [{}, plain, {}, {}], facade: { city: { shopBrick: "brickDoor", windowBrick: "w" }, house: {} } };
  const built = (c, r) => c >= 1 && c < 5 && r === 1;
  const wallAt = facadeWalls({ cols: 6, rows: 3, tile: 32, atlas, groundId: () => 1, floorsAt: (c, r) => (built(c, r) ? 3 : 0),
    buildingAt: (c, r) => (built(c, r) ? { floors: 3, wall: plain } : null),
    objects: [{ type: "door", x: 112, y: 70, properties: { face: "s", x0: 32, y0: 32, w: 128, h: 32 } }] });
  assert.equal(wallAt(3, 1, "s", 0), "brickDoor");
  for (const c of [1, 2, 4]) assert.equal(wallAt(c, 1, "s", 0), undefined);
  assert.equal(wallAt(3, 1, "n", 0), undefined);
  const upper = [1, 2, 3, 4].flatMap((c) => ["n", "s"].flatMap((s) => [1, 2].map((f) => wallAt(c, 1, s, f))));
  assert.ok(upper.every((q) => q === undefined || q === "w") && upper.includes("w"));
});
