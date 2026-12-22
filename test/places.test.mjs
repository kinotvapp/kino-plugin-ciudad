import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { ZONES, createPlaces, flatOf, roomOf, wayTo, nearPhrase } from "../game/places.mjs";
import { KIND, cityKinds } from "../game/citizens.mjs";
import { solidGrid, touchesSolid, coverOf } from "../game/collide.mjs";
import { houseScene } from "../game/houses.mjs";
import { pumpCells } from "../game/shops.mjs";
import { PROPS } from "../game/props.mjs";

const url = new URL("../game/assets/city.tmj", import.meta.url);
const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
// The grid the people really walk on, as main.js builds it.
const atlas = { houseWalls: [], houseRoofs: [], roof: [], patios: {}, disc: {}, covers: {} };
const scene = houseScene(map.objects, atlas, PROPS, { tile: 32, floorH: 28 });
const pumps = pumpCells(map.objects, 32);
const solid = solidGrid(map.cols, map.rows, 32, (c, r) => pumps.has(`${c},${r}`) || map.layers.some((l) => { const g = map.tileAt(l.name, c, r); return g?.properties.solid === true && g.id !== 4; }), scene.solids);
const wet = solidGrid(map.cols, map.rows, 32, () => false, scene.water);
const walk = cityKinds(map, (c, r) => touchesSolid(solid, c, r), (c, r) => coverOf(wet, c, r));
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url)));
const places = createPlaces(map, { kinds: walk, settled });
const everybody = Object.keys(settled.people).map(Number);
const at = (c, r) => [c * 32 + 16, r * 32 + 16];
const zone = (c, r) => places.zoneAt(...at(c, r)).key;

test("zones are data with both languages", () => {
  assert.deepEqual(ZONES.map((z) => [z.key, z.stratum]).sort(), [["candelaria", 3], ["centro", 3], ["chapinero", 4], ["chico", 6], ["fontibon", 3], ["restrepo", 2], ["sancristobal", 1]]);
  for (const z of ZONES) for (const k of ["name", "tone", "about"]) assert.ok(z[k].es && z[k].en, `${z.key}.${k}`);
});

test("known spots give the right zone", () => {
  for (const [c, r, key] of [[54, 53, "chapinero"], [84, 66, "centro"], [57, 60, "chapinero"], [58, 60, "centro"], [54, 8, "chapinero"], [10, 60, "chapinero"], [54, 100, "chapinero"],
    [130, 46, "restrepo"], [86, 144, "chico"], [10, 120, "chico"], [165, 30, "sancristobal"], [108, 60, "centro"], [109, 60, "restrepo"],
    [60, 106, "centro"], [60, 107, "chico"], [162, 60, "restrepo"], [163, 60, "sancristobal"]]) {
    assert.equal(zone(c, r), key, `${c},${r}`);
  }
});

test("every walkable cell has a zone, side and ground", () => {
  const SIDES = /^(centre|north|south|east|west|(north|south)-(east|west))$/;
  const ON = new Set(["sidewalk", "crosswalk", "street", "park", "grass", "plaza", "path", "jetty", "bridge", "alley"]);
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    if (map.tileAt("buildings", c, r)) continue;
    const w = places.whereIs(...at(c, r));
    assert.ok(ZONES.some((z) => z.key === w.zone.key) && SIDES.test(w.side) && ON.has(w.on), `${c},${r} ${w.side} ${w.on}`);
  }
});

test("side and ground of known spots", () => {
  const w = (c, r) => places.whereIs(...at(c, r));
  // from the statue of the plaza
  for (const [c, r, side] of [[84, 66, "centre"], [70, 50, "centre"], [54, 53, "west"], [84, 20, "north"], [10, 60, "west"], [84, 100, "south"], [130, 47, "east"], [10, 10, "north-west"], [160, 160, "south-east"]]) assert.equal(w(c, r).side, side, `${c},${r}`);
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
  assert.deepEqual([g.dir, g.zone], ["east", "centro"]);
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
  assert.deepEqual([h.kind, h.zone, h.dir], ["hospital", "sancristobal", "east"]);
  assert.equal(p.whereIs(...at(84, 100)).side, "south");
});

test("wayTo and nearPhrase", () => {
  const from = { x: 0, y: 2000 }, to = (x, y, dir = "north") => ({ x, y, dir });
  assert.deepEqual(wayTo(from, to(533, 2000 - 1066)), { es: "dos cuadras al norte y una al oriente", en: "two blocks north and one east" });
  assert.deepEqual(wayTo({ x: 533, y: 0 }, to(0, 0)), { es: "una cuadra al occidente", en: "one block west" });
  assert.deepEqual(wayTo(from, to(0, 1970)), { es: "aquí no más, hacia el norte", en: "just here, to the north" });
  assert.deepEqual(wayTo(from, { x: 0, y: 1970 }), wayTo(from, to(0, 1970))); // no dir given
  assert.deepEqual(wayTo(from, to(0, 1998)), { es: "aquí mismo", en: "right here" });
  assert.deepEqual(wayTo(from, { x: 50, y: 2000, metres: 0 }), { es: "aquí mismo", en: "right here" });
  assert.equal(wayTo(from, to(533, 2000), "left").es, "una cuadra al sur"); // north is to the left of the screen
  assert.equal(wayTo(from, to(0, 1467), "left").en, "one block east");
  assert.equal(nearPhrase({ name: { es: "el banco", en: "the bank" }, metres: 0 }).en, "right here");
  assert.deepEqual(nearPhrase({ name: { es: "el banco", en: "the bank" } }), { es: "cerca del banco", en: "near the bank" });
  assert.equal(nearPhrase({ name: { es: "la plaza", en: "the plaza" } }).es, "cerca de la plaza");
});

test("San Cristóbal is a neighbourhood with its creek, bridges and homes", () => {
  assert.equal(zone(166, 60), "sancristobal");
  assert.equal(zone(200, 120), "sancristobal");
  for (const k of ["stream", "bridge"]) assert.equal(places.find(k, 171 * 32, 60 * 32).zone, "sancristobal");
  assert.ok(places.homes.filter((h) => h.zone === "sancristobal").length > 100);
});

test("every door is on walkable ground, a short way from its wall", () => {
  assert.ok(places.homes.length > 500);
  for (const [i, h] of places.homes.entries()) {
    assert.equal(h.index, i);
    // WALK already means joined to a sidewalk: closed yards are SOLID in cityKinds
    assert.equal(walk[h.r * map.cols + h.c], KIND.WALK, `door ${i} at ${h.c},${h.r}`);
    assert.deepEqual([Math.floor(h.x / 32), Math.floor(h.y / 32)], [h.c, h.r]);
    assert.ok(Math.hypot(h.x - h.door.x, h.y - h.door.y) <= 7 * 32, `door ${i} is ${h.x},${h.y} from ${h.door.x},${h.door.y}`);
    if (h.kind !== "flat") continue;
    assert.notEqual(h.zone, "chico");
    const back = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0] }[h.face];
    assert.ok(map.tileAt("buildings", h.c + back[0], h.r + back[1]), `door ${i} has no building behind`);
    for (const o of map.objects) if (o.type === "gasolinera") {
      const x = (h.c + back[0]) * 32, y = (h.r + back[1]) * 32;
      assert.ok(!(x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h), `flat ${i} above a petrol station`);
    }
  }
});

test("every house has its door, also behind a front garden", () => {
  const houses = map.objects.filter((o) => o.type === "house"), doors = places.homes.filter((h) => h.kind === "house");
  // three hillside houses have their front wall against another building: no way out, nobody lives there
  assert.equal(doors.length, houses.length - 3);
  const green = doors.filter((h) => h.zone === "chico");
  assert.equal(green.length, 59);
  assert.ok(green.filter((h) => h.garden).length > 40);
  assert.ok(green.some((h) => h.pool));
  assert.match(places.address({ ...green.find((h) => h.pool), floor: 1 }).text.es, /^la casa .+ con piscina, /);
});

test("the outskirts are told apart", () => {
  assert.deepEqual(ZONES.filter((z) => z.outskirts).map((z) => z.key).sort(), ["chico", "fontibon", "sancristobal"]);
  assert.equal(places.whereIs(...at(10, 120)).outskirts.es, "a las afueras, al sur de la ciudad");
  assert.equal(places.whereIs(...at(200, 60)).outskirts.en, "on the eastern outskirts");
  assert.equal(places.whereIs(...at(54, 53)).outskirts, null);
});

test("homeOf is a lookup in homes.json", () => {
  for (const id of everybody) {
    const h = places.homeOf(id), [door, unit, spouse] = settled.people[id];
    assert.deepEqual([h.flat, places.residents(h).includes(id), places.residents(h).length], [unit + 1, true, spouse === null ? 1 : 2], `${id} at ${door}`);
  }
  assert.equal(places.homeOf(-1), null);
  assert.equal(createPlaces(map, { kinds: walk }).homeOf(everybody[0]), null); // nothing settled
  assert.deepEqual(places.residents(null), []);
});

test("units, floors and visitors follow from the entry", () => {
  const p = (entry, id = 4) => createPlaces(tiny([house(64, 64), house(384, 64, { floors: 1 })]), { settled: { version: 2, people: { [id]: entry } } }).homeOf(id);
  assert.deepEqual([p(["128,160", 0, null]).floor, p(["128,160", 1, null]).floor, p(["128,160", 1, null]).back], [1, 2, false]);
  assert.deepEqual([p(["448,160", 1, 0]).floor, p(["448,160", 1, 0]).back, p(["448,160", 0, 0]).back], [1, true, false]);
  assert.deepEqual(p(["128,160", 0, 9]).residents, [4, 9]);
  assert.equal(p(["gone", 0, 0]), null);
  assert.deepEqual(p(["128,160", 0, 0]).residents, [0, 4]); // person 0 is somebody
  assert.deepEqual(p(["128,160", 0, null]).residents, [4]);
  assert.equal(p(["128,160", 0, null], 0).residents[0], 0);
  assert.deepEqual([p(["128,160"]).floor, p(["128,160"]).flat, p(["128,160"]).residents], [1, 1, [4]]); // an entry cut short
  for (const settled of [{ version: 1, people: { 4: ["128,160", 0, null] } }, {}, { version: 2 }]) assert.equal(createPlaces(tiny([house(64, 64)]), { settled }).homeOf(4), null);
  // the tiny map is Chapinero; id 236 is seen in its column 59, the Centro
  assert.deepEqual([p(["128,160", 0, 0]).visitor, p(["128,160", 0, 0], 236).visitor], [false, true]);
});

test("an address in both languages, no plate while the map has none", () => {
  for (const h of everybody.map((id) => places.homeOf(id))) {
    const a = places.address(h);
    assert.equal(a.plate, h.plate);
    for (const lang of ["es", "en"]) assert.ok(a.text[lang] && !/undefined|null|NaN|\bde el\b|\ba el\b/.test(a.text[lang]), a.text[lang]);
  }
  assert.match(places.address({ ...places.homes.find((h) => h.kind === "house"), floor: 1 }).text.en, /^the .+ (one|two|three)-storey house( with [a-z ]+)?, /);
  assert.match(places.address({ ...places.homes.find((h) => h.kind === "flat"), floor: 2 }).text.es, /^un apartamento en el segundo piso, /);
});

test("doors, plates and streets of the map are used the day it has them", () => {
  const house = map.objects.find((o) => o.type === "house");
  const flat = places.homes.find((h) => h.kind === "flat" && h.floors > 1 && h.face === "s");
  const low = places.homes.find((h) => h.kind === "flat" && h !== flat);
  const door = (h, extra) => ({ layer: "doors", type: "door", name: "", x: h.x, y: h.y, w: 0, h: 0, properties: { x0: h.c * 32, y0: (h.r - 1) * 32, w: 32, h: 32, face: "s", plate: "Calle 16 # 11-34", ...extra } });
  const street = (name, x, y, w, h, polyline) => ({ layer: "streets", type: polyline ? "paseo" : "calle", name, x, y, w, h, polyline, properties: {} });
  const plated = { ...house, properties: { ...house.properties, plate: "Calle 17 # 9-02" } };
  const fixture = [...map.objects.map((o) => o === house ? plated : o),
    door(flat, { shop: "tienda" }),
    door(low, { shop: "banco", x0: 3 * 32, y0: 3 * 32 }), // no floors above the shop
    street("Calle 12", 0, 3200, 1000, 64), street("Carrera 5", 640, 3000, 64, 600),
    street("Paseo del Lago", 3000, 5000, 0, 0, [{ x: 0, y: 0 }, { x: 200, y: 0 }])];
  const p = createPlaces({ ...map, objects: fixture });
  const flats = p.homes.filter((h) => h.kind === "flat" && h.zone !== "chico");
  assert.deepEqual(flats.map((h) => [h.c, h.r, h.plate]), [[flat.c, flat.r, "Calle 16 # 11-34"]]); // the one-floor shop takes nobody
  assert.equal(p.address(flats[0]).plate, "Calle 16 # 11-34");
  assert.ok(p.homes.some((h) => h.kind === "house" && h.plate === "Calle 17 # 9-02"));
  assert.ok(p.homes.some((h) => h.kind === "house" && p.address(h).plate === null));
  assert.equal(p.whereIs(100, 3232).street.es, "Calle 12");
  assert.equal(p.whereIs(100, 3170).street.es, "Calle 12"); // its sidewalk
  assert.deepEqual(p.whereIs(600, 3180).street, { es: "Calle 12 con Carrera 5", en: "Calle 12 and Carrera 5" });
  assert.equal(p.whereIs(3100, 5020).street.en, "Paseo del Lago");
  assert.equal(p.whereIs(2000, 2000).street, null);
  assert.equal(places.whereIs(100, 3232).street, null);
});

test("neighbourhoods come from the map's `barrios` when it has them", () => {
  const barrio = (name, x, y, w, h, properties = {}) => ({ layer: "barrios", type: "barrio", name, x: x * 32, y: y * 32, w: w * 32, h: h * 32, properties });
  const p = createPlaces({ ...map, objects: [...map.objects, barrio("Chapinero", 0, 0, 58, 109, { estrato: 5 }), barrio("Centro", 58, 0, 42, 109),
    barrio("Restrepo", 100, 0, 66, 109), barrio("", 0, 109, 166, 59, { estrato: 5, afueras: false }),
    barrio("San Cristóbal", 166, 0, 30, 168), barrio("San Cristóbal", 196, 0, 28, 168)] });
  const z = (c, r) => p.zoneAt(...at(c, r));
  assert.deepEqual([z(54, 53).key, z(54, 53).stratum, z(54, 53).tone], ["chapinero", 5, places.zoneAt(...at(54, 53)).tone]);
  assert.deepEqual([z(103, 60).key, z(60, 108).key, z(164, 60).key, z(200, 60).key], ["restrepo", "centro", "restrepo", "sancristobal"]);
  assert.deepEqual([z(10, 120).stratum, z(10, 120).outskirts, p.whereIs(...at(10, 120)).outskirts], [5, false, null]); // unnamed: by its middle
  assert.equal(p.find("stream", 171 * 32, 60 * 32).zone, "sancristobal");
});

test("a name the table does not know is a neighbourhood of its own", () => {
  const p = createPlaces({ ...map, objects: [...map.objects, { layer: "barrios", type: "barrio", name: "Teusaquillo", x: 0, y: 0, w: 640, h: 640, properties: { estrato: 4 } }] });
  const z = p.zoneAt(...at(5, 5));
  assert.deepEqual([z.key, z.name.es, z.stratum, z.outskirts], ["teusaquillo", "Teusaquillo", 4, false]);
  assert.equal(p.zoneAt(...at(40, 5)).key, "teusaquillo"); // no rect there: the nearest
});

test("directions and where a neighbourhood lies follow the map's `north`", () => {
  const p = createPlaces({ ...map, properties: { ...map.properties, north: "left" } });
  assert.equal(p.whereIs(...at(10, 64)).side, "north");
  assert.equal(p.whereIs(...at(84, 20)).side, "east");
  assert.equal(p.find("plaza", 84 * 32 + 16, 80 * 32).dir, "east"); // up on the screen
  assert.equal(p.wayTo({ x: 533, y: 0 }, { x: 0, y: 0 }).es, "una cuadra al norte");
  assert.equal(places.zoneAt(...at(10, 120)).where.es, "a las afueras, al sur de la ciudad");
  assert.equal(p.zoneAt(...at(10, 120)).where.es, "a las afueras, al occidente de la ciudad"); // down the screen is west
  assert.equal(p.zoneAt(...at(200, 60)).where.en, "on the southern outskirts");
});

test("public places of the map's doors", () => {
  const flat = places.homes.find((h) => h.kind === "flat");
  const kinds = ["police", "police-post", "church", "congress", "city-hall", "museum", "library", "airport", "hotel"];
  const p = createPlaces({ ...map, objects: [...map.objects, ...kinds.map((use, i) => ({ layer: "doors", type: "door", name: use === "church" ? "Catedral Primada" : "", x: i * 640, y: flat.y, w: 0, h: 0, properties: { use, x0: i * 640, y0: flat.y - 80, w: 96, h: 64 } }))] });
  for (const k of kinds) assert.ok(p.find(k, 0, 0).name.es && p.find(k, 0, 0).name.en, k);
  assert.equal(nearPhrase(p.find("church", 0, 0)).es, "cerca de la Catedral Primada");
  assert.equal(p.find("city-hall", 0, 0).name.es, "la Alcaldía");
});

test("Fontibón comes with its `barrios` rect", () => {
  const p = createPlaces({ ...map, rows: 272, objects: [...map.objects, { layer: "barrios", type: "barrio", name: "Fontibón", x: 0, y: 200 * 32, w: 100 * 32, h: 72 * 32, properties: {} }] });
  const z = p.zoneAt(...at(50, 230));
  assert.deepEqual([z.key, z.outskirts, z.where.es], ["fontibon", true, "a las afueras, al sur de la ciudad"]);
});

test("La Candelaria comes with new rows or with its name in `barrios`", () => {
  assert.equal(createPlaces({ ...map, rows: 200 }).zoneAt(...at(60, 180)).key, "candelaria");
  assert.equal(zone(60, 167), "chico");
  // by name first: this rect sits where Chapinero is
  const p = createPlaces({ ...map, objects: [...map.objects, { layer: "barrios", type: "barrio", name: "La Candelaria", x: 0, y: 0, w: 640, h: 640, properties: {} }] });
  const z = p.zoneAt(...at(5, 5));
  assert.deepEqual([z.key, z.stratum, z.outskirts], ["candelaria", 3, false]);
});

test("a door with a `use` is a landmark and nobody's home", () => {
  const flat = places.homes.find((h) => h.kind === "flat");
  const door = (use, name, x) => ({ layer: "doors", type: "door", name: "", x: x * 32 + 16, y: flat.y, w: 0, h: 0, properties: { use, name, x0: x * 32, y0: flat.y - 80, w: 96, h: 64, face: "s", plate: "Calle 1 # 1-01" } });
  const p = createPlaces({ ...map, objects: [...map.objects, door("hospital", "Hospital Kino", 40), door("health-post", "Puesto de Salud San Cristóbal", 200),
    door("school", "Colegio del Centro", 60), door("market", undefined, 80)] });
  assert.equal(nearPhrase(p.find("hospital", 40 * 32, flat.y)).es, "cerca del Hospital Kino");
  assert.equal(p.find("health-post", 200 * 32, flat.y).name.en, "Puesto de Salud San Cristóbal");
  assert.equal(p.find("school", 60 * 32, flat.y).name.es, "el Colegio del Centro");
  assert.equal(p.find("market", 80 * 32, flat.y).name.es, "la plaza de mercado");
  assert.equal(p.homes.filter((h) => h.kind === "flat").length, 0); // the only doors of this fixture are public ones
});

test("standing in two places, the smaller or more special one is told", () => {
  const first = (c, r) => places.near(c * 32 + 16, r * 32 + 16).map((l) => [l.kind, l.metres]);
  for (const [c, r, kind, not] of [[86, 144, "bridge", "stream"], [72, 136, "jetty", "lake"], [132, 48, "court", "park"]]) {
    const list = first(c, r);
    assert.equal(list[0][0], kind, `${c},${r}: ${list}`);
    assert.ok(!list.some(([k, m]) => k === not && !m), `${c},${r}: ${list}`);
    assert.equal(list.filter(([, m]) => !m).length, 1);
  }
});

// A made-up map, all sidewalk unless `ground` says otherwise: for what the real one cannot pin.
const tiny = (objects = [], ground = () => 1, buildings = () => null, cols = 40, rows = 40) => ({
  cols, rows, layers: [], objects, properties: {},
  tileAt: (layer, c, r) => c < 0 || r < 0 || c >= cols || r >= rows ? null : layer === "buildings" ? buildings(c, r) : buildings(c, r) ? null : { id: ground(c, r), properties: {} },
});
const shop = (type, x, y, w = 64, h = 64) => ({ layer: "shops", type, x, y, w, h, properties: {} });
const house = (x, y, properties = {}, w = 128, h = 96) => ({ type: "house", x, y, w, h, properties: { front: "s", floors: 2, color: 0, ...properties } });
const home = (extra) => ({ kind: "house", x: 320, y: 320, face: "s", floor: 1, floors: 2, colour: { es: "azul", en: "blue" }, plate: null, zone: "chapinero", ...extra });

test("an address leaves out what it does not know", () => {
  const p = createPlaces(tiny());
  assert.equal(p.address(home({ colour: null })).text.es, "la casa de dos pisos");
  assert.equal(p.address(home({ floors: undefined })).text.es, "la casa azul");
  assert.equal(p.address(home({ colour: null, floors: undefined })).text.en, "the house");
  assert.equal(p.address(home({ floors: 7 })).text.en, "the blue 7-storey house");
});

test("opposite, next to, near and blocks away", () => {
  const where = (x, y, face = "s") => createPlaces(tiny([shop("banco", x, y)])).address(home({ face, colour: null, floors: 0 })).text;
  assert.equal(where(288, 384).es, "la casa, frente al banco"); // 6 m, the way the door faces
  assert.equal(where(288, 384, "n").es, "la casa, al lado del banco");
  assert.equal(where(288, 384, "n").en, "the house, next to the bank");
  assert.equal(where(288, 512).es, "la casa, cerca del banco"); // 18 m
  assert.equal(where(288, 672).es, "la casa, a una cuadra del banco"); // 33 m
  assert.equal(where(288, 1152).en, "the house, two blocks from the bank"); // 78 m
});

test("a back room, an upper floor, a guest house in Chicó, a flat above a shop", () => {
  const p = createPlaces(tiny([shop("banco", 288, 384)])), bare = { colour: null, floors: 0 };
  assert.match(p.address(home({ ...bare, back: true })).text.es, /^una pieza al fondo de la casa,/);
  assert.match(p.address(home({ ...bare, back: true, zone: "chico" })).text.es, /^la casita de huéspedes de la casa,/);
  assert.match(p.address(home({ ...bare, floor: 2 })).text.en, /^the second floor of the house,/);
  assert.equal(p.address(home({ kind: "flat", floor: 2, shop: "panaderia" })).text.es, "un apartamento en el segundo piso, encima de la panadería");
  assert.equal(p.address(home({ kind: "flat", floor: 3, shop: "tienda" })).text.en, "a flat on the third floor, above the corner shop");
  assert.ok(places.homes.filter((h) => h.shop).length > 50);
});

test("doors: by `face`, past a garage, with a garden that is lawn and a pool close by", () => {
  const doorOf = (objects, ground) => createPlaces(tiny(objects, ground)).homes[0];
  for (const [face, at] of [["n", [80, 64]], ["s", [80, 160]], ["w", [64, 100]], ["e", [160, 100]]]) {
    const h = doorOf([{ layer: "doors", type: "door", x: face === "w" ? 40 : face === "e" ? 180 : 80, y: face === "n" ? 40 : face === "s" ? 180 : 100, w: 0, h: 0, properties: { x0: 64, y0: 64, w: 96, h: 96, face } }]);
    assert.deepEqual([h.door.x, h.door.y], at, face);
  }
  assert.equal(doorOf([house(64, 64)]).door.x, 128);
  assert.equal(doorOf([house(64, 64, { garage: true })]).door.x, 96);
  const behind = (id) => doorOf([house(64, 64)], (c, r) => r === 5 || r === 6 ? id : 1);
  assert.equal(behind(1).garden, false);
  const walkAll = createPlaces(tiny([house(64, 64)], (c, r) => r === 5 || r === 6 ? 7 : 1), { kinds: Uint8Array.from({ length: 1600 }, (_, i) => i >= 200 && i < 280 ? KIND.SOLID : KIND.WALK) }).homes[0];
  assert.deepEqual([walkAll.garden, walkAll.r], [false, 7]); // an alley or a yard is no garden
  const lawn = createPlaces(tiny([house(64, 64)], (c, r) => r === 5 || r === 6 ? 6 : 1), { kinds: Uint8Array.from({ length: 1600 }, (_, i) => i >= 200 && i < 280 ? KIND.SOLID : KIND.WALK) }).homes[0];
  assert.equal(lawn.garden, true);
  const pool = (x) => doorOf([house(64, 64), { type: "pool", x, y: 100, w: 0, h: 0, properties: {} }]).pool;
  assert.deepEqual([pool(270), pool(300)], [true, false]); // three cells of the walls
});

test("a door's way out crosses no water, a lake is measured to its shore, nobody lives above petrol pumps", () => {
  const solid = Uint8Array.from({ length: 1600 }, (_, i) => i >= 200 && i < 280 ? KIND.SOLID : KIND.WALK);
  const out = (ground) => createPlaces(tiny([house(64, 64)], ground), { kinds: solid }).homes;
  assert.equal(out(() => 1).length, 1);
  assert.equal(out((c, r) => r === 5 ? 4 : 1).length, 0);
  const lake = createPlaces(tiny([{ type: "lake", x: 320, y: 320, w: 320, h: 320, properties: {} }])).find("lake", 0, 480);
  assert.deepEqual([lake.metres, lake.x], [30, 320]); // 320 units to the shore, not 480 to the middle
  const block = (c, r) => c >= 5 && c < 9 && r >= 5 && r < 9 ? { id: 8, properties: { floors: 3 } } : null;
  assert.ok(createPlaces(tiny([], () => 1, block)).homes.length > 0);
  assert.equal(createPlaces(tiny([shop("gasolinera", 160, 160, 128, 128)], () => 1, block)).homes.length, 0);
});

test("somewhere that is no point, and lawns", () => {
  assert.equal(places.zoneAt(NaN, 3), null);
  assert.equal(places.whereIs(NaN, NaN), null);
  assert.deepEqual(places.near(NaN, 1), []);
  assert.equal(places.whereIs(...at(20, 120)).on, "grass"); // a lawn of Chicó, no park
  assert.equal(createPlaces(tiny([], () => 2)).whereIs(80, 80).on, "park");
});

test("parks are grass outside Chicó, wherever Chicó lies", () => {
  const barrio = (name, y) => ({ layer: "barrios", type: "barrio", name, x: 0, y, w: 1280, h: 640, properties: {} });
  const p = createPlaces(tiny([barrio("Chico", 0), barrio("Centro", 640)], () => 2));
  assert.deepEqual([p.zoneAt(80, 80).key, p.zoneAt(80, 80).name.es], ["chico", "Chicó"]); // the name without its accent
  assert.deepEqual([p.whereIs(80, 80).on, p.whereIs(80, 1200).on], ["grass", "park"]);
  assert.equal(p.zoneAt(80, 5000).key, "centro"); // outside every rect: the nearest
  assert.equal(createPlaces(tiny([barrio("Fontibon", 0)])).zoneAt(80, 80).key, "fontibon");
});

test("no flats in Chicó nor above the pumps, also when the map has `doors`", () => {
  const door = (x, y) => ({ layer: "doors", type: "door", x, y, w: 0, h: 0, properties: { x0: x - 16, y0: y - 80, w: 64, h: 64, face: "s" } });
  const block = () => ({ id: 8, properties: { floors: 3 } });
  const objects = [{ layer: "barrios", type: "barrio", name: "Chicó", x: 0, y: 640, w: 1280, h: 640, properties: {} },
    { layer: "barrios", type: "barrio", name: "Centro", x: 0, y: 0, w: 1280, h: 640, properties: {} },
    shop("gasolinera", 384, 80, 128, 64), door(80, 176), door(400, 176), door(80, 816)];
  const p = createPlaces(tiny(objects, () => 1, (c, r) => r === 3 || r === 23 ? block() : null));
  assert.deepEqual(p.homes.map((h) => [h.x, h.y]), [[80, 176]]);
});

test("of two on one spot the special one first, whatever the map lists first; 15 m is still next door", () => {
  const rect = (type, x, y, w, h) => ({ type, x, y, w, h, properties: {} });
  const on = (objects) => createPlaces(tiny(objects)).near(320, 320).map((l) => l.kind);
  assert.deepEqual(on([rect("lake", 160, 160, 320, 320), rect("jetty", 288, 288, 64, 64)]), ["jetty"]);
  assert.deepEqual(on([rect("stream", 0, 0, 0, 0), rect("bridge", 288, 288, 64, 64)].map((o) => o.type === "stream" ? { ...o, polyline: [{ x: 320, y: 320 }], properties: { width: 40 } } : o)), ["bridge"]);
  assert.deepEqual(on([rect("lake", 160, 160, 320, 320), rect("court", 288, 288, 64, 64)]), ["court"]);
  const where = (y) => createPlaces(tiny([shop("banco", 288, y)])).address(home({ colour: null, floors: 0 })).text.es;
  assert.deepEqual([where(480), where(491)], ["la casa, frente al banco", "la casa, cerca del banco"]);
  assert.equal(wayTo({ x: NaN, y: 0 }, { x: 1, y: 1 }), null);
});

test("streets come from the `streets` layer: a neighbourhood's text names none, but for El Dorado in Fontibón", () => {
  for (const z of ZONES) if (z.key !== "fontibon") for (const t of [z.about, z.tone]) assert.doesNotMatch(`${t.es} ${t.en}`, /avenida|avenue|(calle|carrera) [0-9]/i, z.key);
});

test("a tower, also in Chicó: the households it says, each with a flat number by floor and place", () => {
  const lake = { type: "lake", x: 64, y: 420, w: 256, h: 128, properties: {} };
  const plate = "Calle 21 # 11-74";
  const chico = { layer: "barrios", type: "barrio", name: "Chico", x: 0, y: 0, w: 1280, h: 1280, properties: {} };
  const map = (properties, name) => tiny([{ ...house(64, 64, { style: "tower", homes: 12, floors: 6, color: 7, plate, ...properties }), name }, lake, chico]);
  const p = createPlaces(map(), { settled: { version: 2, people: { 4: ["128,160", 9, null, plate] } } });
  assert.deepEqual([p.zoneAt(128, 176).key, p.homes.length, p.homes[0].kind, roomOf(p.homes[0])], ["chico", 1, "tower", 12]);
  const h = p.homeOf(4);
  assert.deepEqual([h.floor, h.flat, h.unit, h.back], [5, 502, 9, false]);
  assert.deepEqual(p.address(h), { plate: `${plate}, apto 502`, text: { es: "el apartamento 502, en el quinto piso de la torre roja, cerca del lago", en: "apartment 502, on the fifth floor of the red tower, near the lake" } });
  assert.equal(createPlaces(map({}, "Torre Los Cerezos")).address({ ...h, name: "Torre Los Cerezos" }).text.en, "apartment 502, on the fifth floor of the Los Cerezos tower, near the lake");
  const say = (floor) => Object.values(p.address({ ...h, floor }).text).join(" | ");
  assert.match(say(6), /en el sexto piso.*on the sixth floor/);
  assert.match(say(10), /en el décimo piso.*on the tenth floor/);
  assert.match(say(14), /en el piso 14 de.*on floor 14 of/);
  assert.equal(createPlaces(map({}, "Torre Los Cerezos"), { settled: { version: 2, people: { 4: ["128,160", 0, null, plate, 304] } } }).homeOf(4).floor, 3); // the number kept rules
  const named = createPlaces(map({}, "Torre Los Cerezos"), { settled: { version: 2, people: { 4: ["128,160", 0, null, plate] } } });
  assert.match(named.address(named.homeOf(4)).text.es, /de la torre Los Cerezos,/);
  assert.doesNotMatch(createPlaces(tiny([house(64, 64), lake])).address(home({ x: 128, y: 176 })).text.es, /lago/);

  const flats = (properties) => {
    const [t] = createPlaces(map(properties)).homes;
    return Array.from({ length: t.homes ?? 0 }, (_, unit) => flatOf(t, unit));
  };
  assert.deepEqual([3, 4, 16].map((u) => flats({ homes: 17, floors: 5 })[u]), [104, 201, 501]);
  assert.deepEqual([0, 9].map((u) => flats({ lobby: true })[u]), [201, 501]);
  for (const odd of [{ homes: 250, floors: 2 }, { homes: 250, floors: 2, lobby: true }]) assert.equal(new Set(flats(odd)).size, 250);
  for (const floors of [0, undefined]) assert.equal(createPlaces(map({ homes: 10, floors })).homes[0].floors, 3);
  for (const homes of [0, undefined, -1]) assert.equal(createPlaces(map({ homes })).homes[0]?.kind ?? "house", "house");
});
