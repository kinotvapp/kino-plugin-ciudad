import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { loadTiled } from "../game/kit/tiled.mjs";
import { ZONES, createPlaces, wayTo, nearPhrase } from "../game/places.mjs";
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
const places = createPlaces(map, { kinds: walk });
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

const idOf = (sx, sy, slot) => (sy * 64 + sx) * 4 + slot;
// The map before La Ladera, from git.
const loadOld = () => loadTiled(url.href, { loadJson: async (u) => u.endsWith(".tmj") ? JSON.parse(execFileSync("git", ["show", "c910711:game/assets/city.tmj"], { maxBuffer: 1e8 })) : JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const walkableSectors = [];
for (let sy = 0; sy * 8 < map.rows; sy++) for (let sx = 0; sx * 8 < map.cols; sx++) {
  if ([...Array(64).keys()].some((i) => sx * 8 + (i & 7) < map.cols && walk[(sy * 8 + (i >> 3)) * map.cols + sx * 8 + (i & 7)] === KIND.WALK)) walkableSectors.push({ sx, sy });
}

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

test("at most two homes in a house and six in a building door, empty houses first", () => {
  const p = createPlaces(map), doors = new Map();
  for (const { sx, sy } of walkableSectors) for (let slot = 0; slot < 3; slot++) {
    const h = p.homeOf(idOf(sx, sy, slot)), key = h.index;
    (doors.get(key) ?? doors.set(key, new Set()).get(key)).add(h.flat);
  }
  for (const [i, units] of doors) {
    const h = p.homes[i];
    assert.ok(units.size <= (h.kind === "house" ? 2 : Math.min(6, 2 * h.floors)), `${h.kind} ${h.c},${h.r}: ${units.size}`);
  }
});

test("everybody of a walkable sector has a home, the same every time and near", () => {
  const off = (sx, sy, o) => Math.hypot(Math.max(sx * 8 - o.c, o.c - sx * 8 - 7, 0), Math.max(sy * 8 - o.r, o.r - sy * 8 - 7, 0));
  for (const perSector of [2, 4]) {
    const p = createPlaces(map, { perSector }), again = createPlaces(map, { perSector });
    for (const { sx, sy } of walkableSectors) for (let slot = 0; slot < perSector; slot++) {
      const id = idOf(sx, sy, slot), h = p.homeOf(id);
      assert.ok(h, `id ${id} has no home`);
      assert.deepEqual(again.homeOf(id), h);
      // 20 cells with two per sector, but for round the lake, whose 59 houses do not hold everybody who walks there
      if (perSector === 2 && zone(sx * 8, sy * 8) !== "chico") assert.ok(off(sx, sy, h) <= 20, `id ${id}: ${off(sx, sy, h)} cells`);
    }
  }
  assert.equal(places.homeOf(-1), null);
  assert.equal(places.homeOf(idOf(walkableSectors[0].sx, walkableSectors[0].sy, 3)), null); // three per sector by default
});

test("a home holds one or two: two are a couple, about half of the people live so", () => {
  for (const perSector of [2, 3]) {
    const p = createPlaces(map, { perSector }), units = new Map();
    let people = 0, paired = 0;
    for (const { sx, sy } of walkableSectors) for (let slot = 0; slot < perSector; slot++) {
      const id = idOf(sx, sy, slot), h = p.homeOf(id), ids = p.residents(h), unit = `${h.index},${h.flat}`;
      assert.ok(ids.includes(id) && (ids.length === 1 || ids.length === 2), `${id}: ${ids}`);
      assert.equal(units.get(unit) ?? ids.join(), ids.join(), `two households in ${unit}`);
      units.set(unit, ids.join());
      people++;
      if (ids.length === 2) paired++;
    }
    assert.ok(paired / people > 0.35 && paired / people < 0.6, `${perSector}: ${paired / people}`);
  }
  assert.ok([...new Set(walkableSectors.map(({ sx, sy }) => places.homeOf(idOf(sx, sy, 0))))].length > 500);
  assert.deepEqual(places.residents(null), []);
});

test("who finds no home within 20 cells lives in another neighbourhood and is a visitor", () => {
  const away = {};
  let n = 0;
  for (const { sx, sy } of walkableSectors) for (let slot = 0; slot < 3; slot++) {
    const h = places.homeOf(idOf(sx, sy, slot)), here = zone(sx * 8, sy * 8);
    assert.equal(h.visitor, h.zone !== here);
    if (Math.hypot(Math.max(sx * 8 - h.c, h.c - sx * 8 - 7, 0), Math.max(sy * 8 - h.r, h.r - sy * 8 - 7, 0)) <= 20) continue;
    assert.ok(h.visitor && h.zone !== "chico", `sector ${sx},${sy}: far, in ${h.zone}`);
    if (here === "chico") { away[h.zone] = (away[h.zone] ?? 0) + 1; n++; }
  }
  assert.deepEqual(Object.keys(away).sort(), ["centro", "chapinero", "restrepo", "sancristobal"]);
  for (const count of Object.values(away)) assert.ok(count / n > 0.12 && count / n < 0.4, JSON.stringify(away));
});

test("a map that grows past today's edges sends nobody elsewhere", () => {
  const wide = createPlaces({ ...map, cols: 280, rows: 200 });
  for (const { sx, sy } of walkableSectors) for (let slot = 0; slot < 3; slot++) {
    const a = places.homeOf(idOf(sx, sy, slot)), b = wide.homeOf(idOf(sx, sy, slot));
    assert.deepEqual([b.x, b.y, b.flat, b.residents], [a.x, a.y, a.flat, a.residents]);
  }
});

test("only those `couple` allows share a home", () => {
  const couple = (a, b) => (a + b) % 4 === 1; // slots 0+1 and 2+3 refused, some stand-ins allowed
  for (const [rule, some] of [[() => false, false], [couple, true]]) {
    const p = createPlaces(map, { perSector: 4, couple: rule });
    let pairs = 0;
    for (const { sx, sy } of walkableSectors) for (let slot = 0; slot < 4; slot++) {
      const ids = p.residents(p.homeOf(idOf(sx, sy, slot)));
      if (ids.length === 2) { pairs++; assert.ok(rule(...ids)); }
    }
    assert.equal(pairs > 0, some);
  }
});

test("homes west of the hillside stay when the map grows to the east", async () => {
  // the 168-wide map of before La Ladera (git c910711). Its east wall (columns 163 up) was taken down: sectors with that wall in reach had to move.
  const old = createPlaces(await loadOld());
  const gist = (h) => h && [h.x, h.y, h.kind, h.floor, h.flat, h.residents];
  let n = 0;
  const near = (sx, sy, h) => Math.hypot(Math.max(sx * 8 - h.c, h.c - sx * 8 - 7, 0), Math.max(sy * 8 - h.r, h.r - sy * 8 - 7, 0)) <= 20;
  for (const { sx, sy } of walkableSectors) if (sx * 8 + 8 + 20 <= 163) for (let slot = 0; slot < 3; slot++) {
    const a = old.homeOf(idOf(sx, sy, slot)), b = places.homeOf(idOf(sx, sy, slot));
    if (!near(sx, sy, a) || !near(sx, sy, b)) continue; // sent further than 20 cells: whatever is free, anywhere
    n++;
    assert.deepEqual(gist(a), gist(b), `sector ${sx},${sy} slot ${slot}`);
  }
  assert.ok(n > 800, `${n}`);
});

test("the outskirts are told apart", () => {
  assert.deepEqual(ZONES.filter((z) => z.outskirts).map((z) => z.key).sort(), ["chico", "fontibon", "sancristobal"]);
  assert.equal(places.whereIs(...at(10, 120)).outskirts.es, "a las afueras, al sur de la ciudad");
  assert.equal(places.whereIs(...at(200, 60)).outskirts.en, "on the eastern outskirts");
  assert.equal(places.whereIs(...at(54, 53)).outskirts, null);
});

test("an address in both languages, no plate while the map has none", () => {
  for (const h of [...walkableSectors.flatMap(({ sx, sy }) => [0, 1, 2].map((slot) => places.homeOf(idOf(sx, sy, slot))))]) {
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
  assert.equal(p.zoneAt(...at(40, 5)).key, "chapinero");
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
