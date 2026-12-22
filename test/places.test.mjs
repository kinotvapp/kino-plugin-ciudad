import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { ZONES, createPlaces, wayTo, nearPhrase } from "../game/places.mjs";

const url = new URL("../game/assets/city.tmj", import.meta.url);
const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const places = createPlaces(map);
const at = (c, r) => [c * 32 + 16, r * 32 + 16];
const zone = (c, r) => places.zoneAt(...at(c, r)).key;

test("zones are data with both languages", () => {
  assert.deepEqual(ZONES.map((z) => [z.key, z.stratum]).sort(), [["cancha", 2], ["centro", 3], ["ladera", 1], ["lago", 6], ["norte", 5], ["occidente", 3], ["sur", 2]]);
  for (const z of ZONES) for (const k of ["name", "tone", "about"]) assert.ok(z[k].es && z[k].en, `${z.key}.${k}`);
});

test("known spots give the right zone", () => {
  for (const [c, r, key] of [[54, 53, "centro"], [78, 59, "centro"], [90, 68, "centro"], [54, 8, "norte"], [10, 60, "occidente"], [54, 100, "sur"],
    [130, 46, "cancha"], [86, 144, "lago"], [10, 120, "lago"], [165, 30, "ladera"], [108, 42, "norte"], [108, 43, "centro"],
    [38, 60, "occidente"], [39, 60, "centro"], [60, 82, "centro"], [60, 83, "sur"], [60, 106, "sur"], [60, 107, "lago"], [108, 60, "centro"], [109, 60, "cancha"]]) {
    assert.equal(zone(c, r), key, `${c},${r}`);
  }
});

test("every walkable cell has a zone, side and ground", () => {
  const SIDES = /^(centre|north|south|east|west|(north|south)-(east|west))$/;
  const ON = new Set(["sidewalk", "crosswalk", "street", "park", "plaza", "path", "jetty", "bridge", "alley"]);
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    if (map.tileAt("buildings", c, r)) continue;
    const w = places.whereIs(...at(c, r));
    assert.ok(ZONES.includes(w.zone) && SIDES.test(w.side) && ON.has(w.on), `${c},${r} ${w.side} ${w.on}`);
  }
});

test("side and ground of known spots", () => {
  const w = (c, r) => places.whereIs(...at(c, r));
  assert.equal(w(84, 66).side, "centre");
  assert.equal(w(10, 10).side, "north-west");
  assert.equal(w(160, 160).side, "south-east");
  assert.equal(w(80, 60).on, "plaza");
  assert.equal(w(86, 144).on, "bridge");
  assert.equal(w(72, 136).on, "jetty");
  assert.equal(w(3, 30).on, "street");
  assert.equal(places.whereIs(3104, 4384).on, "path");
  for (const [id, on] of [[1, "sidewalk"], [3, "crosswalk"], [7, "alley"]]) {
    const i = [...Array(map.cols * map.rows).keys()].find((k) => map.tileAt("ground", k % map.cols, Math.floor(k / map.cols))?.id === id);
    assert.equal(w(i % map.cols, Math.floor(i / map.cols)).on, on);
  }
});

test("near: distinct kinds, closest first, distances and directions", () => {
  const [x, y] = at(84, 69), list = places.near(x, y, 4);
  assert.equal(list[0].kind, "plaza");
  assert.equal(new Set(list.map((l) => l.kind)).size, list.length);
  assert.deepEqual(list.map((l) => l.metres), list.map((l) => l.metres).sort((a, b) => a - b));
  assert.ok(list.every((l) => l.metres <= 45 && l.zone && l.name.es && l.name.en));
  // the statue plaza seen from well south of it: 11 cells below its edge (y 2208) is 33 m
  const p = places.find("plaza", 84 * 32 + 16, 80 * 32);
  assert.equal(p.dir, "north");
  assert.equal(p.metres, 33);
  assert.equal(p.blocks, 1);
  const g = places.find("gasolinera", ...at(90, 23));
  assert.deepEqual([g.dir, g.zone], ["east", "norte"]);
  assert.equal(places.find("hospital", 0, 0), null);
  assert.equal(places.near(x, y, 2).length, 2);
  assert.deepEqual(places.near(x, y, 3, 20).map((l) => l.kind), ["plaza"]);
});

test("every landmark kind of the city", () => {
  for (const k of ["gasolinera", "cine", "drogueria", "panaderia", "corrientazo", "tienda", "banco", "taller", "plaza", "park", "court", "lake", "stream", "bridge", "jetty", "playground", "gym"]) {
    assert.ok(places.kinds.includes(k), k);
    assert.ok(places.find(k, 0, 0), k);
  }
  assert.ok(!places.kinds.includes("hospital") && !places.kinds.includes("pump"));
});

test("a hospital and a wider map work the day they exist", () => {
  const wide = { ...map, cols: 250, width: 250 * 32, objects: [...map.objects, { type: "hospital", x: 200 * 32, y: 320, w: 128, h: 128 }] };
  const p = createPlaces(wide), h = p.near(...at(199, 11))[0];
  assert.deepEqual([h.kind, h.zone, h.dir], ["hospital", "ladera", "east"]);
  assert.equal(p.whereIs(...at(80, 84)).side, "west");
});

test("wayTo and nearPhrase", () => {
  const from = { x: 0, y: 2000 }, to = (x, y, dir = "north") => ({ x, y, dir });
  assert.deepEqual(wayTo(from, to(533, 2000 - 1066)), { es: "dos cuadras al norte y una al oriente", en: "two blocks north and one east" });
  assert.deepEqual(wayTo({ x: 533, y: 0 }, to(0, 0)), { es: "una cuadra al occidente", en: "one block west" });
  assert.deepEqual(wayTo(from, to(0, 1990)), { es: "aquí no más, hacia el norte", en: "just here, to the north" });
  assert.deepEqual(nearPhrase({ name: { es: "el banco", en: "the bank" } }), { es: "cerca del banco", en: "near the bank" });
  assert.equal(nearPhrase({ name: { es: "la plaza", en: "the plaza" } }).es, "cerca de la plaza");
});
