// La Candelaria was rebuilt after the register was frozen: what the one exception may change, against the register of before.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { KIND } from "../game/citizens.mjs";
import { createPlaces, pointOf } from "../game/places.mjs";
import { loadMap, previousOf, resettle, walkKindsOf } from "../tools/settle_people.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const before = JSON.parse(read("fixtures/candelaria-before.json")), now = previousOf(read("../game/assets/homes.json"));
const map = await loadMap(), kinds = walkKindsOf(map), places = createPlaces(map, { kinds, settled: now });
const without = (o, gone) => Object.fromEntries(Object.entries(o).filter(([id]) => !(id in gone)));
const residents = Object.entries(before.residents);

// Everything one walks to from a street of another neighbourhood.
const seen = new Uint8Array(map.cols * map.rows), from = places.homes.find((h) => h.zone === "chapinero"), queue = [from.r * map.cols + from.c];
while (queue.length) {
  const i = queue.pop();
  for (const j of [i - 1, i + 1, i - map.cols, i + map.cols]) if (!seen[j] && (kinds[j] === KIND.WALK || kinds[j] === KIND.CROSS)) { seen[j] = 1; queue.push(j); }
}
const reached = ({ x, y }) => seen[Math.floor(y / 32) * map.cols + Math.floor(x / 32)] === 1;

// The new neighbours of the streets that opened: only added.
const added = Object.fromEntries([...before.newcomers, ...before.later].map((id) => [id, 1])); // later: those of the bigger San Cristóbal and of Fontibón

test("nothing changed but the homes of who lived there and the posts in it", () => {
  const old = (o) => without(o, added), rest = [without(old(now.people), before.residents), old(now.officers), old(now.tenure), without(without(old(now.posts), before.posts), Object.fromEntries(before.laterPosts.map((id) => [id, 1])))]; // laterPosts: who had none and got one in a new park or shop
  assert.equal(createHash("sha256").update(JSON.stringify(rest)).digest("hex"), before.rest);
});

test("each of them has a house of La Candelaria, reached on foot, as good as before", () => {
  let courts = 0;
  for (const [id, [unit, spouse, tenure, court]] of residents) {
    const home = places.homeOf(+id), [point, now_, mate, plate] = now.people[id];
    assert.equal(home.zone, "candelaria", id);
    assert.equal(`${pointOf(home)} ${home.plate}`, `${point} ${plate}`, id);
    assert.ok(reached(home), id);
    assert.deepEqual([now_, mate, now.tenure[id]], [unit, spouse, tenure], id); // a house or a second home as before, with whom, held alike
    if (court) courts += home.court;
  }
  assert.equal(courts, 19); // of 31: the streets drawn again have 8 such houses
  assert.ok(reached(places.homeOf(1662)));
});

test("whoever had a post in it has it still, together with the same people", () => {
  const moved = new Map();
  for (const [id, key] of Object.entries(before.posts)) {
    const is = now.posts[id][0];
    assert.equal(moved.get(key) ?? is, is, id);
    moved.set(key, is);
    assert.ok(reached(places.postOf(+id)), id);
    if (!/^(tienda|drogueria|taller|corrientazo|panaderia) /.test(key)) assert.equal(is, key, id);
  }
  assert.equal(new Set(moved.values()).size, moved.size);
  assert.equal(now.posts[616][0], "stall 7504,1770");
});

test("the step does nothing a second time", () => {
  assert.deepEqual(resettle(map, now), now);
});

test("the new neighbours live in La Candelaria, behind a door reached on foot", () => {
  for (const id of before.newcomers) {
    const home = places.homeOf(id);
    assert.equal(home.zone, "candelaria", `${id}`);
    assert.ok(reached(home), `${id}`);
  }
});
