// The shops' entrances on the south front (game/entrances.mjs), on the real city.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND } from "../game/citizens.mjs";
import { entrancesOf } from "../game/entrances.mjs";
import { facadeWalls } from "../game/facades.mjs";
import { postFoot } from "../game/houses.mjs";
import { createPlaces } from "../game/places.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const T = 32, SHOPS = new Set(["tienda", "panaderia", "drogueria", "corrientazo", "banco", "taller"]);
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const map = await loadMap(), kinds = walkKindsOf(map), { cols } = map;
// The best of three: the suite runs other files beside this one.
const times = [], [{ objects, at }] = [0, 1, 2].map(() => { const t0 = performance.now(), out = entrancesOf(map, kinds); times.push(performance.now() - t0); return out; }), took = Math.min(...times);
const cell = (x, y) => Math.floor(y / T) * cols + Math.floor(x / T), tile = (c, r) => map.tileAt("buildings", c, r), ground = (c, r) => map.tileAt("ground", c, r)?.id;
const entrances = objects.filter((o) => o.type === "entrance" && !o.properties.site), // the sites' are tested in sites.test.mjs
   doors = map.objects.filter((o) => o.type === "door" && o.properties.shop);
const shops = map.objects.map((s, i) => [s, objects[i]]).filter(([s]) => SHOPS.has(s.type))
  .map(([s, now]) => ({ s, now, door: doors.find(({ properties: p }) => p.shop === s.type && p.x0 <= s.x && p.x0 + p.w >= s.x + s.w && p.y0 <= s.y && p.y0 + p.h >= s.y + s.h) }))
  .filter((q) => q.door);
const keyOf = ({ door }) => `${door.properties.shop} ${door.x},${door.y}`;

// Which part of the walking ground each WALK or CROSS cell is of.
const part = new Int32Array(kinds.length), open = (i) => kinds[i] === KIND.WALK || kinds[i] === KIND.CROSS;
for (let i = 0, n = 0; i < part.length; i++) {
  if (part[i] || !open(i)) continue;
  const next = [i];
  part[i] = ++n;
  while (next.length) {
    const j = next.pop(), x = j % cols;
    for (const k of [j - cols, j + cols, x ? j - 1 : -1, x < cols - 1 ? j + 1 : -1]) if (k >= 0 && k < part.length && !part[k] && open(k)) { part[k] = n; next.push(k); }
  }
}

test("all but a few of the 104 shops are entered from the south", (t) => {
  const count = { south: 0, pavement: 0, grass: 0, stretch: 0, house: 0, left: 0 }, left = [];
  for (const q of shops) {
    const e = at.get(keyOf(q)), p = q.door.properties;
    const what = p.face === "s" ? "south" : !e ? "left" : e.moved ? (q.now.w === T && map.objects.some((h) => h.type === "house" && h.x <= q.now.x && q.now.x < h.x + h.w && h.y <= q.now.y && q.now.y < h.y + h.h) ? "house" : "stretch") : ground(Math.floor(e.x / T), Math.floor(e.y / T)) === 2 ? "grass" : "pavement";
    count[what]++;
    if (what === "left") left.push(`${q.s.type} ${q.s.x},${q.s.y}`);
  }
  t.diagnostic(`${JSON.stringify(count)} left: ${left.join("; ")}`);
  assert.equal(shops.length, 104);
  assert.deepEqual([count.south, count.pavement, count.grass], [39, 17, 2]);
  assert.ok(count.left <= 4, left.join("; "));
  assert.equal(entrances.length, 104 - count.south - count.left);
  const houseIds = new Set(map.objects.filter((o) => o.type === "house").map((o) => o.id)); // their slabs are counted apart
  assert.equal(objects.filter((o) => o.type === "cover" && !houseIds.has(o.id)).length - map.objects.filter((o) => o.type === "cover").length, count.grass);
  assert.equal(objects.filter((o) => o.type === "door").length, map.objects.filter((o) => o.type === "door").length);
});

test("each is on a walkable cell of its own, under its wall, with no post in the way, and reached on foot as before", () => {
  const posts = new Set();
  for (const o of map.objects) {
    if (o.type === "sign") { const f = postFoot(o); posts.add(cell(o.x, o.y)).add(cell(f.x, f.y - 1)); }
    if (["streetlamp", "streetlantern", "lamp"].includes(o.type)) posts.add(cell(o.x, o.y));
  }
  const used = new Set(map.objects.filter((o) => o.type === "door" && o.properties.face === "s").map((o) => cell(o.x, o.y)));
  for (const e of entrances) {
    const i = cell(e.x, e.y), c = i % cols, r = (i - c) / cols, name = e.properties.key, door = at.get(name).door;
    assert.equal(kinds[i], KIND.WALK, name);
    assert.ok(tile(c, r - 1) && !tile(c, r), name);
    assert.ok(door.y === r * T && door.x > c * T && door.x < (c + 1) * T, name);
    assert.ok(!used.has(i), `${name} shares its cell`);
    used.add(i);
    assert.ok(!posts.has(i), `${name} behind a post`);
    const before = doors.find((d) => `${d.properties.shop} ${d.x},${d.y}` === name);
    assert.equal(part[i], part[cell(before.x, before.y)], name);
  }
});

test("a relocated shop stays near, its rect on its new front", (t) => {
  const far = [];
  for (const q of shops) {
    if (!q.now.moved) { assert.equal(q.now, q.s); continue; }
    const e = at.get(keyOf(q)), { x, y, w, h, properties: p } = q.now;
    far.push(Math.hypot(e.x - (q.s.x + q.s.w / 2), e.y - (q.s.y + q.s.h)) / T);
    assert.ok(far.at(-1) <= 14.5, `${keyOf(q)} ${far.at(-1)}`);
    assert.ok(q.now.id === q.s.id && h === T && w <= Math.max(T, Math.min(4 * T, q.s.w)) && p.faces === "s", keyOf(q));
    assert.ok(e.x > x && e.x < x + w && e.y === y + h + T / 2, keyOf(q));
  }
  t.diagnostic(`${far.length} moved, ${(far.reduce((a, b) => a + b, 0) / far.length).toFixed(1)} cells on average, ${Math.max(...far).toFixed(1)} at most`);
});

test("everybody keeps their home, job and way to work", () => {
  const before = createPlaces(map, { kinds, settled }), after = createPlaces({ ...map, objects }, { kinds, settled, entrances: at });
  // But for the door on this side: the same homes, in the same order, on the same plates.
  const same = ({ exit, x, y, c, r, door, face, ...h }) => h;
  assert.deepEqual(after.homes.map(same), before.homes.map(same));
  assert.deepEqual(after.homes.filter((h) => h.exit?.kind !== "street").map(({ exit, ...h }) => h), before.homes.filter((_, i) => after.homes[i].exit?.kind !== "street"));
  assert.deepEqual(after.workplaces().map((w) => w.key).filter((k) => !/^(super|iglesia) /.test(k)), before.workplaces().map((w) => w.key)); // the sites are new
  assert.deepEqual([after.officers(), after.crews()], [before.officers(), before.crews()]);
  const way = (places, id) => { const h = places.homeOf(id), w = places.postOf(id); return !w || !h || part[cell(h.x, h.y)] === part[cell(w.x, w.y)]; };
  for (const key of Object.keys(settled.people)) {
    const id = Number(key), was = before.postOf(id), is = after.postOf(id);
    assert.deepEqual(same(after.homeOf(id) ?? {}), same(before.homeOf(id) ?? {}), key);
    assert.deepEqual(after.officerOf(id), before.officerOf(id), key);
    assert.deepEqual(after.crewOf(id), before.crewOf(id), key);
    assert.deepEqual(is && [is.kind, is.floor], was && [was.kind, was.floor], key);
    if (way(before, id)) assert.ok(way(after, id), `${key} has no way to work`);
  }
  for (const w of after.workplaces()) if (at.has(w.key)) assert.deepEqual([w.x, w.y, w.door], [at.get(w.key).x, at.get(w.key).y, at.get(w.key).door]);
});

test("the facades show a door on each of them: the city's own, or the house's shop", () => {
  const atlas = { wall: ["beige", "brick", "offices", "flats"], houseWalls: Array.from({ length: 8 }, (_, i) => `h${i}`),
    facade: { city: Object.fromEntries(["portalBeige", "shopBrick", "office", "portalCream", "shutterBeige", "shutterGrey", "shutterCream", "windowBeige", "windowBrick", "windowCream", "washingCream"].map((k) => [k, k])),
      house: Object.fromEntries(["wood", "door", "shop", "garage", "balcony", "washing"].map((k) => [k, Array(8).fill(k)])), site: {} } };
  const house = (c, r) => objects.find((o) => o.type === "house" && !o.properties.style && o.properties.color < 8 && c >= o.x / T && c < (o.x + o.w) / T && r >= o.y / T && r < (o.y + o.h) / T);
  const wallAt = facadeWalls({ cols, rows: map.rows, tile: T, groundId: ground, floorsAt: (c, r) => Math.min(tile(c, r)?.properties.floors ?? 0, 2), objects, atlas,
    buildingAt: (c, r) => { const p = tile(c, r)?.properties, h = p && house(c, r); return p ? { floors: Math.min(p.floors, 2), wall: h ? atlas.houseWalls[h.properties.color] : atlas.wall[p.style] } : null; } });
  const none = [];
  for (const e of entrances) {
    const c = Math.floor(e.x / T), r = Math.floor(e.y / T) - 1, name = wallAt(c, r, "s", 0);
    if (!name) none.push(e.properties.key); else assert.match(name, /^(portalBeige|shopBrick|office|portalCream|shop)$/, e.properties.key);
  }
  assert.deepEqual(none, []);
});

test("worked out as the game loads, in a moment", (t) => {
  t.diagnostic(`${times.map((n) => n.toFixed(1)).join(", ")} ms`);
  assert.ok(took < 200, `${took}`); // 37 ms alone; the machine may be busy with other suites
  assert.deepEqual(entrancesOf(map, kinds), { objects, at });
});

// ---- The houses that turn their back.
const backs = objects.filter((o) => o.exit && !o.exit.moved), // those of a site's house: sites.test.mjs
  houseKey = (o) => `${o.x / T},${o.y / T}`;

test("a house that turns its back has a door on this side: onto the street, into its yard, or none", (t) => {
  const count = { turned: 0, street: 0, grass: 0, patio: 0, bare: 0, none: 0 };
  for (const o of map.objects) if (o.type === "house" && (o.properties.front ?? "s") !== "s" && o.properties.style !== "tower") count.turned++;
  for (const o of backs) {
    const { kind, x, c, r, yard } = o.exit;
    count[kind === "street" ? ground(c, r) === 2 ? "grass" : "street" : yard ? "patio" : "bare"]++;
    assert.ok(o.properties.front !== "s" && r === (o.y + o.h) / T && x === c * T + T / 2 && x > o.x && x < o.x + o.w && !tile(c, r), houseKey(o));
    assert.equal(kinds[r * cols + c] === KIND.WALK, kind === "street", houseKey(o));
  }
  count.none = count.turned - backs.length;
  t.diagnostic(JSON.stringify(count));
  assert.ok(count.street >= 36 && count.patio >= 130 && count.bare >= 50, JSON.stringify(count));
});

test("those with a street door are entered from there, live where they lived, and reach it on foot", () => {
  const before = createPlaces(map, { kinds, settled }), after = createPlaces({ ...map, objects }, { kinds, settled, entrances: at });
  let moved = 0;
  for (const [i, h] of before.homes.entries()) {
    const is = after.homes[i];
    if (is.exit?.kind !== "street") continue;
    moved++;
    assert.ok(is.face === "s" && is.door.y === is.r * T && kinds[cell(is.x, is.y)] === KIND.WALK, `${is.x},${is.y}`);
    assert.equal(part[cell(is.x, is.y)], part[cell(h.x, h.y)], `${h.x},${h.y}`);
    assert.equal(is.plate, h.plate);
  }
  assert.ok(moved >= 36, `${moved}`);
});

test("the facades, the boxes and the doors that open agree on each of them", async () => {
  const { paintAtlas } = await import("../game/city-art.mjs");
  const { backDoors, houseScene } = await import("../game/houses.mjs");
  const { listDoors } = await import("../game/doors.mjs");
  const { PROPS } = await import("../game/props.mjs");
  const { standIn } = await import("../tools/settle_people.mjs");
  const atlas = paintAtlas(standIn, 1024, 2048, 2048, standIn), floorsAt = (c, r) => Math.min(tile(c, r)?.properties.floors ?? 0, 2);
  const barrio = houseScene(objects, atlas, PROPS, { tile: T, floorH: 24, wooden: () => true });
  const wallAt = facadeWalls({ cols, rows: map.rows, tile: T, groundId: ground, floorsAt, objects, atlas,
    buildingAt: (c, r) => { const b = tile(c, r); return b ? { floors: floorsAt(c, r), wall: atlas.wall[b.properties.style], trim: atlas.trim[b.properties.style], ...barrio.houseAt(c, r) } : null; } });
  const doors = listDoors({ objects, atlas, tile: T, floorH: 24, nameAt: wallAt.nameAt, wallAt, plain: (c, r) => barrio.houseAt(c, r)?.wall, floorsAt, lift: (c, r, z) => z });
  const byCell = new Set(doors.map((d) => `${d.c},${d.r}`)), boxes = backDoors(objects, atlas);
  for (const o of backs) {
    const { c, r, x } = o.exit, p = o.properties;
    assert.ok(byCell.has(`${c},${r - 1}`), `${houseKey(o)} does not open`);
    if (p.style || !(p.color < 8)) assert.ok(boxes.some((b) => b.y0 === r * T && b.x0 < x && b.x1 > x), `${houseKey(o)} has no door drawn`);
    else assert.equal(wallAt.nameAt(c, r - 1, "s", 0)?.name, "wood", houseKey(o));
  }
});
