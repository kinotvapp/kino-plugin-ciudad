// Who works where and who the officers are: made-up places first, then the city's own homes.json.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { createPlaces } from "../game/places.mjs";
import { assignPosts, chooseOfficers } from "../tools/staff.mjs";
import { loadMap, previousOf, walkKindsOf } from "../tools/settle_people.mjs";

const place = (kind, x, extra = {}) => ({ key: `${kind} ${x}`, kind, x, y: 0, zone: "centro", ...extra });
const worker = (id, x, kind, extra = {}) => ({ id, x, y: 0, kind, ...extra });

test("the nearest place with a post free, so many a place, kept for good", () => {
  const places = [place("tienda", 0), place("tienda", 100)];
  const folk = [1, 2, 3, 4].map((id) => worker(id, id, "tienda")).concat(worker(9, 0, "cine"));
  const posts = assignPosts(folk, places);
  assert.deepEqual(posts, { 1: ["tienda 0"], 2: ["tienda 0"], 3: ["tienda 0"], 4: ["tienda 100"] }); // three a shop; no cinema yet
  const more = [place("tienda", 4), ...places, place("cine", 50)];
  assert.deepEqual(assignPosts(folk, more, posts), { ...posts, 9: ["cine 50"] }); // a nearer shop moves nobody
  assert.deepEqual(assignPosts(folk, more.slice(0, 2), posts)[4], ["tienda 4"]); // their shop is gone
  const one = [worker(1, 0, "panaderia")];
  assert.deepEqual(assignPosts(one, [place("tienda", 0)], { 1: ["tienda 0"] }), {}); // another trade now
});

test("whoever works out of the map's places gets a door of a building in Chapinero or the Centro, with a floor", () => {
  const out = (id, extra = {}) => worker(id, 0, "building", { what: "office", ...extra });
  const places = [place("building", 0, { floors: 9, zone: "restrepo" }), place("building", 10, { floors: 4 }), place("building", 20, { floors: 1, zone: "chapinero" })];
  const posts = assignPosts([out(1), out(2), out(3, { what: "salon", ground: true }), out(4), out(5), out(6)], places);
  assert.deepEqual([1, 2, 3, 4].map((id) => posts[id]), [["building 10", "office", 2], ["building 10", "office", 3], ["building 10", "salon", 1], ["building 10", "office", 4]]); // four floors, four posts
  assert.deepEqual([posts[5], posts[6]], [["building 20", "office", 1], undefined]);
  assert.deepEqual(assignPosts([out(1), out(2)], places, { 1: posts[1], 2: posts[2] }), { 1: posts[1], 2: posts[2] });
});

const folk = (n, extra = () => ({})) => new Map(Array.from({ length: n }, (_, i) => [i, { spouse: null, age: 30, working: true, shift: i % 2 ? "day" : "night", ...extra(i) }]));

test("48 officers in pairs by shift and beat, working people of 21 to 55, never both spouses, chosen once", () => {
  const people = folk(400, (i) => ({ spouse: i < 200 ? i ^ 3 : null, age: i % 10 === 0 ? 60 : i % 11 === 0 ? 20 : 30, working: i % 7 !== 0 }));
  const officers = chooseOfficers(people), list = Object.entries(officers).map(([id, o]) => [+id, ...o]);
  assert.equal(list.length, 48);
  for (const shift of ["day", "night"]) {
    const here = list.filter((o) => o[1] === shift), per = (beat) => here.filter((o) => o[2] === beat).length;
    assert.deepEqual(["central", "centro", "restrepo", "sancristobal", "chico"].map(per), [8, 8, 2, 2, 4], shift);
  }
  for (const [id, shift, beat, partner] of list) {
    const p = people.get(id);
    assert.ok(p.shift === shift && p.working && p.age === 30 && !officers[p.spouse], `${id}`);
    assert.deepEqual(officers[partner], [shift, beat, id]);
  }
  assert.deepEqual(chooseOfficers(people, officers), officers);
  const [gone] = list[0];
  people.delete(gone);
  const after = chooseOfficers(people, officers), kept = Object.keys(officers).filter((id) => +id !== gone);
  assert.equal(Object.keys(after).length, 48);
  for (const id of kept) assert.deepEqual(after[id].slice(0, 2), officers[id].slice(0, 2), id);
});

// the city's own file
const map = await loadMap(), kinds = walkKindsOf(map);
const settled = previousOf(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { kinds, settled }), ids = Object.keys(settled.people).map(Number);
const lookOf = (id) => hash(1, id, 10) % LOOKS.length;
const ask = (id) => {
  const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
  return whoIs({ id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: !!places.officerOf(id) });
};
const who = new Map(ids.map((id) => [id, ask(id)]));

test("the city's officers know they are police, on the shift of their pair", () => {
  const officers = ids.filter((id) => places.officerOf(id));
  assert.equal(officers.length, 48);
  for (const id of officers) {
    const o = places.officerOf(id), w = who.get(id);
    assert.deepEqual([w.job.key, w.job.hours], ["police", o.shift]);
    assert.ok(w.age >= 21 && w.age <= 55, `${id} is ${w.age}`);
    assert.deepEqual(places.officerOf(o.partner), { shift: o.shift, beat: o.beat, partner: id });
  }
  assert.equal(places.officerOf(-1), null);
});

test("everybody's post is of their trade, with a name and an address", () => {
  let posted = 0, offices = 0;
  for (const id of ids) {
    const post = places.postOf(id), { job } = who.get(id);
    if (!post) continue;
    posted++;
    const fromPlace = job.at === "place" || ["delivery", "school-bus"].includes(job.key);
    assert.ok(fromPlace || job.at === "out", `${id} ${job.key} ${job.at}`);
    if (fromPlace) assert.equal(post.kind, job.place, `${id} ${job.key}`);
    else {
      offices++;
      assert.ok(["office", "salon", "flowers", "bookshop", "vet", "class"].includes(post.kind), post.kind);
      assert.ok(["chapinero", "centro"].includes(places.zoneAt(post.x, post.y).key) && post.floor >= 1 && post.door, `${id}`);
    }
    for (const lang of ["es", "en"]) assert.ok(post.name[lang] && post.address[lang] && !/undefined|null|NaN|\bde el\b|\ba el\b/.test(post.address[lang]), `${post.address[lang]}`);
    assert.ok(Number.isFinite(post.x + post.y));
  }
  assert.ok(posted > 600 && offices > 300, `${posted} ${offices}`);
  assert.equal(places.postOf(-1), null);
});

test("an office, a salon and a shop, as people say them", () => {
  const door = (x, extra) => ({ layer: "doors", type: "door", name: "", x: x + 16, y: 176, w: 0, h: 0, properties: { x0: x, y0: 64, w: 96, h: 96, face: "s", plate: "Carrera 16 # 11-34", ...extra } });
  const map = { cols: 40, rows: 40, layers: [], properties: {}, objects: [door(64, {}), door(384, { shop: "panaderia" })], tileAt: (layer, c, r) => layer === "buildings" ? r >= 2 && r < 5 ? { id: 8, properties: { floors: 4 } } : null : { id: 1, properties: {} } };
  const places = createPlaces(map), at = (kind) => places.workplaces().find((w) => w.kind === kind);
  const say = (entry) => createPlaces(map, { settled: { version: 2, people: {}, posts: { 4: entry } } }).postOf(4);
  assert.equal(say([at("building").key, "office", 4]).address.es, "en una oficina del cuarto piso de la Carrera 16");
  assert.equal(say([at("building").key, "office", 4]).address.en, "in an office on the fourth floor, on Carrera 16");
  assert.equal(say([at("building").key, "salon", 1]).address.es, "en una peluquería de la Carrera 16");
  const shop = say([at("panaderia").key]);
  assert.deepEqual([shop.kind, shop.name.es, shop.address.es, shop.plate, shop.floor], ["panaderia", "la panadería", "en la panadería de la Carrera 16", "Carrera 16 # 11-34", 1]);
  assert.equal(say(["panaderia 0,0"]), null);
});
