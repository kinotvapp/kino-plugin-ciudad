// Who works where and who the officers are: made-up places first, then the city's own homes.json.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND, hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { createPlaces } from "../game/places.mjs";
import { CAPACITY, assignPosts, chooseOfficers } from "../tools/staff.mjs";
import { loadMap, previousOf, registerMap, standIn, walkKindsOf } from "../tools/settle_people.mjs";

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
  const places = [place("building", 0, { floors: 9, zone: "restrepo" }), place("building", 10, { floors: 3 }), place("building", 20, { floors: 1, zone: "chapinero" })];
  const workers = [out(1), out(2), out(3, { what: "salon", ground: true }), ...[4, 5, 6, 7, 8, 9].map((id) => out(id))];
  const posts = assignPosts(workers, places);
  assert.deepEqual([1, 2, 3, 4].map((id) => posts[id]), [["building 10", "office", 2], ["building 10", "office", 3], ["building 10", "salon", 1], ["building 10", "office", 2]]);
  assert.deepEqual(workers.map((w) => posts[w.id]?.[0]), [...Array(6).fill("building 10"), "building 20", "building 20", undefined]); // two posts a floor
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
  return whoIs({ id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: places.officerOf(id)?.beat ?? false });
};
const who = new Map(ids.map((id) => [id, ask(id)]));

test("the city's officers know they are police, on the shift of their pair", () => {
  const officers = ids.filter((id) => places.officerOf(id));
  assert.equal(officers.length, 48 + 8 * ["candelaria", "fontibon"].filter((beat) => places.homes.some((h) => h.zone === beat)).length);
  for (const id of officers) {
    const o = places.officerOf(id), w = who.get(id);
    assert.deepEqual([w.job.key, w.job.hours, w.job.place], ["police", o.shift, o.beat === "restrepo" || o.beat === "sancristobal" ? "police-post" : "police"]);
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
    if (post.kind === "stall") assert.equal(places.workplaces().find((w) => w.x === post.x && w.y === post.y && w.kind === "stall").sells, job.key, `${id}`);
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
  assert.equal(say([at("building").key, "office", 4]).address.es, "en una oficina del segundo piso de la Carrera 16");
  assert.equal(say([at("building").key, "office", 4]).address.en, "in an office on the second floor, on Carrera 16");
  assert.equal(say([at("building").key, "salon", 1]).address.es, "en una peluquería de la Carrera 16");
  const shop = say([at("panaderia").key]);
  assert.deepEqual([shop.kind, shop.name.es, shop.address.es, shop.plate, shop.floor], ["panaderia", "la panadería", "en la panadería de la Carrera 16", "Carrera 16 # 11-34", 1]);
  assert.equal(say(["panaderia 0,0"]), null);
});

test("a post whose place is gone goes to the nearest of its kind to where it was, before anybody new", () => {
  const park = (x, extra) => place("park", x, extra), folk = [worker(1, 0, "park"), worker(2, 0, "park")];
  const key = (x) => ({ key: `park ${x},0` });
  const before = assignPosts(folk, [park(1000, key(1000))]);
  const moved = assignPosts([...folk, worker(0, 0, "park")], [park(1010, key(1010)), park(0, key(0))], before);
  assert.deepEqual([moved[1], moved[2]], [["park 1010,0"], ["park 1010,0"]]); // near where they were, not near home
  assert.deepEqual(moved[0], ["park 0,0"]);
});

test("a door is found by its plate too, a floor that is gone and posts over capacity are given anew", () => {
  const shop = (x, plate) => place("tienda", x, { key: `tienda ${x},0`, plate }), folk = [1, 2, 3].map((id) => worker(id, 0, "tienda"));
  const posts = assignPosts(folk, [shop(10, "A"), shop(900, "B")]);
  assert.deepEqual(posts[1], ["tienda 10,0", null, 1, "A"]);
  // rearranged: every door somewhere else, the plates go with them
  assert.deepEqual(assignPosts(folk, [shop(20, "Z"), shop(700, "A")], posts)[1], ["tienda 700,0", null, 1, "A"]);
  // renumbered: the door where it was keeps its people
  assert.deepEqual(assignPosts([...folk, worker(4, 0, "tienda")], [shop(10, "C"), shop(900, "A")], posts)[1], ["tienda 10,0", null, 1, "C"]);
  const office = (floors) => [place("building", 10, { floors })], out = [worker(1, 0, "building", { what: "office" })];
  assert.deepEqual(assignPosts(out, office(3), { 1: ["building 10", "office", 6] }), { 1: ["building 10", "office", 2] });
  const many = Object.fromEntries([1, 2, 3, 4].map((id) => [id, ["tienda 10,0", null, 1, "A"]]));
  const over = assignPosts([...folk, worker(4, 0, "tienda")], [shop(10, "A"), shop(900, "B")], many);
  assert.deepEqual([1, 2, 3, 4].map((id) => over[id][3]), ["A", "A", "A", "B"]);
});

test("each new neighbourhood brings its beats", () => {
  const officers = Object.values(chooseOfficers(folk(600), {}, 1, ["candelaria", "fontibon", "centro"]));
  assert.equal(officers.length, 64); // 48 and two pairs a shift each
  assert.deepEqual(["candelaria", "fontibon"].map((beat) => officers.filter((o) => o[1] === beat).length), [8, 8]);
});

test("a post that cannot be read is no post", () => {
  const post = (entry) => createPlaces(map, { kinds, settled: { ...settled, posts: { 4: entry } } }).postOf(4);
  const building = places.workplaces().find((w) => w.kind === "building");
  for (const entry of [7, "x", {}, [], [1], [building.key], [building.key, "throne", 2]]) assert.equal(post(entry), null, JSON.stringify(entry));
  assert.equal(post([building.key, "office", 1]).address.es.includes("piso"), false); // the ground floor goes unsaid
});

test("the tool's stand-in art answers whatever a scene asks of it", () => {
  assert.deepEqual([+standIn.civic.flag.u0, +standIn.awnings.not.there(3)[0], +standIn.signLine("x").w], [0, 0, 0]);
});

test("registering again keeps what was there: a post, the police, a section the tool does not know", () => {
  const posts = Object.entries(settled.posts), [a, one] = posts.find(([, e]) => e[0].startsWith("panaderia")), [b, other] = posts.find(([, e]) => e[0].startsWith("panaderia") && e[0] !== one[0]);
  const officers = Object.entries(settled.officers), [c, here] = officers.find(([, o]) => o[1] === "central"), [d, there] = officers.find(([, o]) => o[0] === here[0] && o[1] === "chico");
  const previous = { ...settled, posts: { ...settled.posts, [a]: other, [b]: one }, officers: { ...settled.officers, [c]: [there[0], there[1], there[2]], [there[2]]: [there[0], there[1], +c], [d]: [here[0], here[1], here[2]], [here[2]]: [here[0], here[1], +d] }, extra: { 1: 2 } };
  const again = registerMap(map, { previous });
  assert.deepEqual([again.posts[a], again.posts[b], again.extra], [other, one, { 1: 2 }]);
  assert.deepEqual(again.officers, previous.officers);
});

test("the officers of a CAI work in the CAI of their beat", () => {
  const zoneOf = (o) => places.zoneAt(o.x, o.y).key; // a station before the door of some house of each neighbourhood
  const objects = [...map.objects, ...[["restrepo", "police-post"], ["sancristobal", "police-post"], ["centro", "police"]].map(([zone, use]) => {
    const h = places.homes.find((h) => h.zone === zone);
    return { layer: "doors", type: "door", name: "", x: h.x, y: h.y, w: 0, h: 0, properties: { use, x0: h.x - 16, y0: h.y - 48, w: 32, h: 32, face: "s" } };
  })];
  const town = { ...map, objects }, next = registerMap(town, { previous: settled }), p = createPlaces(town, { kinds: walkKindsOf(town), settled: next });
  for (const [id, [, beat]] of Object.entries(next.officers)) {
    const post = p.postOf(+id), cai = beat === "restrepo" || beat === "sancristobal";
    assert.equal(post.kind, cai ? "police-post" : "police", `${id} ${beat}`);
    if (cai) assert.equal(zoneOf(post), beat, id);
  }
});

// A door and the thing that stands for the same place further along the block, as the public buildings come.
const sign = (use, x, name) => ({ layer: "doors", type: "door", name: "", x: x + 16, y: 176, w: 0, h: 0, properties: { use, name, x0: x, y0: 64, w: 96, h: 96, face: "s" } });
const town = (...objects) => createPlaces({ cols: 60, rows: 20, layers: [], properties: {}, objects, tileAt: (layer) => layer === "buildings" ? null : { id: 1, properties: {} } }).workplaces();

test("a landmark that has a door of its name is one place, and a Plaza takes its own article", () => {
  const station = { layer: "civic", type: "police", name: "Estación Central de Policía", x: 1500, y: 64, w: 96, h: 96, properties: {} };
  assert.deepEqual(town(sign("police", 64, station.name), station).map((w) => w.door ? "door" : "spot"), ["door"]);
  assert.deepEqual(town(sign("police", 64, "Otra Estación"), station).length, 2);
  for (const [name, es] of [["Plaza de Mercado", "la Plaza de Mercado"], ["Casa Cural", "la Casa Cural"], ["Mercado Viejo", "el Mercado Viejo"]]) assert.equal(town(sign("school", 64, name))[0].name.es, es);
});

test("the public buildings take as many as work there", () => {
  assert.deepEqual(["school", "health-post", "church", "museum", "library", "city-hall", "police", "hospital"].map((kind) => CAPACITY[kind]), [50, 14, 8, 14, 12, 18, 60, 60]);
});

test("a stall takes two who sell just that, the nearest home first", () => {
  const places = [place("stall", 0, { sells: "arepas" }), place("stall", 500, { sells: "coffee" }), place("stall", 1, { sells: "hot-dogs", cart: true })];
  const folk = [[1, 300, "arepas"], [2, 10, "arepas"], [3, 20, "arepas"], [4, 0, "coffee"], [5, 0, "hot-dogs"]].map(([id, x, job]) => worker(id, x, "stall", { job }));
  assert.deepEqual(assignPosts(folk, places), { 2: ["stall 0"], 3: ["stall 0"], 4: ["stall 500"] });
});

test("the 43 stalls and the ten carts, with a free cell for whoever sells and for whoever buys", () => {
  const kinds = walkKindsOf(map), list = createPlaces(map, { kinds }).workplaces();
  const free = ({ x, y }) => kinds[Math.floor(y / 32) * map.cols + Math.floor(x / 32)] === KIND.WALK, cell = (q) => [Math.floor(q.x / 32), Math.floor(q.y / 32)];
  const stalls = map.objects.filter((o) => o.type === "stall"), carts = map.objects.filter((o) => o.type === "cart");
  assert.deepEqual([list.filter((w) => w.kind === "stall" && !w.cart).length, list.filter((w) => w.cart).length], [stalls.length, carts.length]);
  assert.equal(stalls.length, 43);
  const taken = new Set();
  for (const o of [...stalls, ...carts]) {
    const w = list.find((w) => w.key === `stall ${Math.round(o.x)},${Math.round(o.y)}`), at = w.key;
    assert.equal(w.sells, o.type === "cart" ? "hot-dogs" : o.properties.sells, at);
    assert.ok(w.name.es && w.name.en && w.buyers.length >= 1 && [w.seller, ...w.buyers].every(free), at);
    for (const q of [w.seller, ...w.buyers]) { assert.ok(!taken.has(`${cell(q)}`), `${at} shares ${cell(q)}`); taken.add(`${cell(q)}`); }
    assert.deepEqual([w.x, w.y], [w.seller.x, w.seller.y]);
    if (o.type === "cart") continue;
    const [c, r] = cell(o), [dx, dy] = { n: [0, -1], e: [1, 0], w: [-1, 0] }[o.properties.seller];
    assert.deepEqual(cell(w.seller), [c + dx, r + dy], at);
    for (const q of w.buyers) assert.ok(cell(q)[1] === r + 1 && Math.abs(cell(q)[0] - c) <= 1, at);
  }
});

test("every stall gets a first seller before any gets a second", () => {
  const places = [0, 100, 900].map((x) => place("stall", x, { sells: "fruit" })), folk = [1, 2, 3, 4].map((id) => worker(id, id, "stall", { job: "fruit" }));
  const posts = assignPosts(folk, places), at = (key) => Object.values(posts).filter(([k]) => k === key).length;
  assert.deepEqual(places.map((p) => at(p.key)), [2, 1, 1]);
  assert.deepEqual(posts[1], ["stall 0"]);
});

test("nobody who was settled before becomes an officer: a new beat is manned by the newcomers", () => {
  const people = folk(600), settled = new Set([...people.keys()].filter((id) => id % 3));
  const officers = chooseOfficers(people, {}, 1, ["fontibon"], settled);
  assert.equal(Object.keys(officers).length, 56);
  for (const id of Object.keys(officers)) assert.ok(!settled.has(+id), id);
});
