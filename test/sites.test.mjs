// The supermarkets, the Pentecostal churches and what they changed, on the real city (entrances.mjs, places.mjs, routines.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND } from "../game/citizens.mjs";
import { SITES, entrancesOf, movedDoors } from "../game/entrances.mjs";
import { facadeWalls } from "../game/facades.mjs";
import { postFoot } from "../game/houses.mjs";
import { createPlaces } from "../game/places.mjs";
import { PRICES, isOpen, priceOf, spansOf } from "../game/prices.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { listDoors } from "../game/doors.mjs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { sayLikes } from "../game/needs.mjs";
import { createRoutines } from "../game/routines.mjs";
import { createWays, lawnOf, stopsOf, waitsOf } from "../game/ways.mjs";
import { createRiders } from "../game/riders.mjs";
import { kerbOf, realTransit } from "./kerb.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const T = 32, map = await loadMap(), kinds = walkKindsOf(map), { cols } = map;
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const { objects, at } = entrancesOf(map, kinds), places = createPlaces({ ...map, objects }, { kinds, settled, entrances: at });
// the same city with the list emptied: what it was before the sites
const kept = SITES.splice(0), plain = entrancesOf(map, kinds), before = createPlaces({ ...map, objects: plain.objects }, { kinds, settled, entrances: plain.at });
SITES.push(...kept);
const sites = objects.filter((o) => o.type === "entrance" && o.properties.site);
const houseAt = (c, r) => map.objects.find((o) => o.type === "house" && c * T >= o.x && c * T < o.x + o.w && r * T >= o.y && r * T < o.y + o.h);
const aside = movedDoors(map.objects).filter((o) => o.exit?.moved); // the houses whose door moved
const cell = (x, y) => Math.floor(y / T) * cols + Math.floor(x / T), tile = (c, r) => map.tileAt("buildings", c, r), ground = (c, r) => map.tileAt("ground", c, r)?.id;

// The walking ground joined to the spawn: the city's.
function parts() {
  const open = (i) => kinds[i] === KIND.WALK || kinds[i] === KIND.CROSS, part = new Set([map.properties.spawnRow * cols + map.properties.spawnCol]), next = [...part];
  while (next.length) { const j = next.pop(); for (const k of [j - cols, j + cols, j - 1, j + 1]) if (!part.has(k) && open(k)) { part.add(k); next.push(k); } }
  return { part };
}

test("every site of the list is on the map, on a free front with pavement before it, and reached on foot", () => {
  assert.equal(sites.length, SITES.length);
  const gate = new Set(), used = new Set(), posts = new Set();
  for (const o of map.objects) {
    if (o.type === "door") gate.add(cell(o.x, o.y));
    if (o.type === "sign") { const f = postFoot(o); posts.add(cell(o.x, o.y)).add(cell(f.x, f.y - 1)); }
    if (o.type === "stop" || o.type === "stop-sign" || o.type === "station") posts.add(cell(o.x, o.y));
    if (o.w > 0 && o.properties.floors && o.type !== "barrio" && o.type !== "house") for (let r = Math.floor(o.y / T); r * T < o.y + o.h; r++) for (let c = Math.floor(o.x / T); c * T < o.x + o.w; c++) used.add(r * cols + c);
  }
  for (const o of objects) {
    if (o.type === "entrance" && !o.properties.site) gate.add(cell(o.x, o.y));
    if (o.moved) for (let c = o.x / T; c < (o.x + o.w) / T; c++) used.add(o.y / T * cols + c);
    if (o.exit) gate.add(o.exit.r * cols + o.exit.c);
  }
  const { part: seen } = parts();
  for (const [type, c, r, w] of SITES) {
    const name = `${type} ${c},${r}`;
    assert.ok(w >= (houseAt(c, r) ? 3 : 4) && w <= 6, name);
    for (let k = c; k < c + w; k++) {
      assert.ok(tile(k, r) && !tile(k, r + 1) && tile(k, r).id === tile(c, r).id, `${name}: a wall of one building`);
      assert.ok(!used.has(r * cols + k), `${name}: somebody's cell ${k}`);
      assert.equal(kinds[(r + 1) * cols + k], KIND.WALK, name);
      assert.ok([1, 5].includes(ground(k, r + 1)), `${name}: pavement`);
      assert.ok(!gate.has((r + 1) * cols + k), `${name}: somebody's door at ${k}`);
      assert.ok(!posts.has((r + 1) * cols + k) && !posts.has((r + 2) * cols + k), `${name}: a post or a stop before it`);
    }
    const d = c + ((w - 1) >> 1);
    assert.ok(seen.has((r + 1) * cols + d), `${name}: not reached on foot`);
    assert.ok(places.zoneAt(d * T, r * T), name);
  }
  for (const [a, i] of SITES.map((s, i) => [s, i])) for (const b of SITES.slice(i + 1)) if (a[0] === b[0]) assert.ok(Math.hypot(a[1] - b[1], a[2] - b[2]) >= 20, `two ${a[0]} side by side`);
  const zones = (type) => SITES.filter((s) => s[0] === type).map(([, c, r, w]) => places.zoneAt((c + ((w - 1) >> 1)) * T, r * T).key).sort(); // by their doors
  assert.deepEqual([zones("super"), zones("iglesia")], [["centro", "chapinero", "fontibon", "restrepo", "sancristobal"], ["chapinero", "fontibon", "restrepo"]]);
});

test("nobody's home, post, shift, crew or landlord changed, and no shop moved", () => {
  const ids = Object.keys(settled.people).map(Number), strip = (p) => p && { ...p, address: undefined }; // an address may name a site now
  assert.equal(places.homes.length, before.homes.length);
  for (const id of ids) {
    const a = before.homeOf(id), b = places.homeOf(id), moved = aside.find((o) => o.exit.x === b.x && o.exit.r === b.r);
    assert.deepEqual([b.floor, b.flat, b.plate, b.colour, b.zone, b.kind], [a.floor, a.flat, a.plate, a.colour, a.zone, a.kind], `home of ${id}`);
    if (!moved) assert.deepEqual(b.door, a.door, `home of ${id}`);
    else assert.deepEqual([b.door, a.door.y], [{ x: moved.exit.x, y: moved.exit.r * T }, b.door.y], `home of ${id}`);
    const post = places.postOf(id), old = before.postOf(id);
    assert.equal(post?.kind, old?.kind, `post of ${id}`);
    assert.equal(post?.name?.es, old?.name?.es, `post of ${id}`);
    assert.deepEqual([places.officerOf(id), places.crewOf(id)], [before.officerOf(id), before.crewOf(id)], `${id}`);
  }
  // the shops are where they were
  for (const [key, e] of plain.at) assert.deepEqual(at.get(key), e, key);
  assert.deepEqual(objects.slice(0, plain.objects.length).map((o) => (o.exit?.moved ? map.objects.find((m) => m.id === o.id && m.type === "house") : o)), plain.objects);
});

test("a house a site took the front of is entered by its moved door, and whoever lives there gets to work from it", () => {
  assert.equal(aside.length, 3);
  const { part } = parts(), moved = [];
  for (const o of aside) {
    const { c, r, x } = o.exit, i = r * cols + c;
    assert.equal(kinds[i], KIND.WALK);
    assert.ok([1, 5].includes(ground(c, r)) && tile(c, r - 1) && !tile(c, r));
    assert.ok(!SITES.some(([, a, row, w]) => row === r - 1 && c >= a && c < a + w), "under the site");
    const living = Object.keys(settled.people).map(Number).filter((id) => { const h = places.homeOf(id); return h.x === x && h.r === r; });
    assert.ok(living.length, `nobody at ${c},${r}`);
    for (const id of living) {
      const post = places.postOf(id);
      assert.ok(part.has(i) && (!post || part.has(cell(post.x, post.y)) === part.has(cell(before.homeOf(id).x, before.homeOf(id).y))), `${id} has no way`);
    }
    moved.push(...living);
  }
  assert.ok(moved.length >= 4);
});

test("each is a place of work with its name, and a landmark", () => {
  const all = places.workplaces();
  for (const e of sites) {
    const w = all.find((q) => q.key === e.properties.key);
    assert.deepEqual([w.kind, w.x, w.y, w.name.es], [e.properties.shop, e.x, e.y, e.properties.shop === "super" ? "el D1" : "la iglesia pentecostal"]);
    assert.equal(w.door.y, e.y - T / 2);
    assert.equal(all.filter((q) => q.kind === w.kind && Math.hypot(q.x - w.x, q.y - w.y) < 8 * T).length, 1, "told twice");
    const found = places.find(w.kind, w.x, w.y);
    assert.ok(found.metres < 30, w.key);
    assert.equal(found.name.en, w.kind === "super" ? "the D1" : "the Pentecostal church");
  }
});

test("their fronts are painted over the whole run, their doors slide", () => {
  const ctx = new Proxy({ canvas: {} }, { get: (o, k) => o[k] ?? (() => {}), set: () => true }), atlas = paintAtlas(ctx, 1024, 2048, 2048);
  const floorsAt = (c, r) => Math.min(2, tile(c, r)?.properties.floors ?? 0);
  const buildingAt = (c, r) => { const b = tile(c, r), h = b && houseAt(c, r); return b && { floors: floorsAt(c, r), wall: h ? atlas.houseWalls[h.properties.color] : atlas.wall[b.properties.style] }; };
  const wallAt = facadeWalls({ cols: map.cols, rows: map.rows, tile: T, groundId: ground, floorsAt, buildingAt, objects, atlas });
  for (const [type, c, r, w] of SITES) for (let k = 0; k < w; k++) {
    assert.equal(wallAt.nameAt(c + k, r, "s", 0).name, `${type}${k === (w - 1) >> 1 ? "Door" : "Window"}`);
    const upper = wallAt.nameAt(c + k, r, "s", 1)?.name;
    if (!houseAt(c, r)) assert.equal(upper, `${type}Top`);
    else assert.ok(upper === undefined || (k !== (w - 1) >> 1 && /balcony|washing/.test(upper)), `${upper} over a house`);
  }
  const doors = listDoors({ objects, atlas, tile: T, floorH: T, nameAt: wallAt.nameAt, wallAt, plain: () => undefined, floorsAt, lift: (c, r, z) => z });
  for (const [type, c, r, w] of SITES) assert.equal(doors.filter((d) => d.c === c + ((w - 1) >> 1) && d.r === r && d.kind === type && d.leaves.length === 2).length, 1);
  for (const o of aside) assert.equal(doors.filter((d) => d.c === o.exit.c && d.r === o.exit.r - 1 && d.kind === "wood").length, 1, "the moved door opens");
});

test("the D1 is cheaper than the corner shop, the bakery, the drugstore and the market", () => {
  const elsewhere = { gaseosa: "tienda", empanada: "tienda", pan: "panaderia", curitas: "drogueria", fruta: "market", jugo: "market", camiseta: "market", pantalon: "market" };
  assert.deepEqual(Object.keys(PRICES.super).sort(), Object.keys(elsewhere).sort());
  for (const [thing, kind] of Object.entries(elsewhere)) for (const barrio of ["Chapinero", "Centro", "Fontibón", "Restrepo"]) {
    const off = 1 - priceOf("super", thing, barrio) / priceOf(kind, thing, barrio);
    assert.ok(off >= 0.14 && off <= 0.26, `${thing} in ${barrio}: ${off}`);
  }
});

test("hours: the D1 from 7 to 21; the church every evening, and on Sunday mornings too", () => {
  const at = (h) => h * 60, open = (place, h, day) => isOpen(place, null, at(h), day);
  assert.deepEqual([6.9, 7, 20.9, 21].map((h) => open("super", h, 0)), [false, true, true, false]);
  for (let day = 0; day < 7; day++) {
    assert.deepEqual([18, 18.5, 20, 20.5].map((h) => open("iglesia", h, day)), [false, true, true, false], `day ${day}`);
    assert.equal(open("iglesia", 10, day), day === 6);
  }
  assert.equal(spansOf("iglesia", null, 13).length, 2);
});

test("people's errands reach the new places, in their hours, and are told in their words", () => {
  const stops = stopsOf(map, kinds, kerbOf(map)), ways = createWays({ cols, rows: map.rows, kinds, lawn: lawnOf(map), waits: waitsOf(map), stops }), lookOf = (id) => hash(1, id, 10) % LOOKS.length, cache = new Map();
  const person = (id) => {
    if (!cache.has(id)) {
      const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
      cache.set(id, whoIs({ id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: places.officerOf(id)?.beat ?? false }));
    }
    return cache.get(id);
  };
  const routines = createRoutines({ places, ways, stops, riders: createRiders({ transit: realTransit(map) }), person }), there = { super: new Set(), iglesia: new Set() }, days = new Set();
  let culto = null;
  for (const id of Object.keys(settled.people).map(Number).filter((id, i) => i % 4 === 0)) for (let day = 0; day < 7; day++) for (const s of routines.dayOf(person(id), day)) {
    const { kind } = s.place;
    if (!there[kind] || s.what === "way" || s.what === "bus" || s.what === "stop" || s.what === "wait") continue; // early ones wait at the door
    const from = s.from / 1000 % 1440, to = from + (s.to - s.from) / 1000, open = spansOf(kind, null, Math.floor(s.from / 1440000));
    assert.ok(open.some(([a, b]) => from >= a && to <= b), `${id} day ${day}: ${kind} ${from}-${to}`);
    there[kind].add(s.place.name.es);
    if (kind === "iglesia" && s.key === "mass") { days.add(day === 6 ? "sunday" : "week"); culto ??= { id, s }; }
  }
  assert.deepEqual([[...there.super], [...there.iglesia], [...days].sort()], [["el D1"], ["la iglesia pentecostal"], ["sunday", "week"]]);
  const who = person(culto.id), said = routines.sayStage(who, culto.s.from);
  assert.ok(routines.culto(who));
  assert.match(said.es, /culto/);
  assert.doesNotMatch(said.es, /misa/);
  assert.equal(sayLikes(who, true).es, sayLikes(who).es.replace("ir a misa", "ir al culto"));
});
