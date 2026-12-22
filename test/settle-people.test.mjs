import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { KIND, hash } from "../game/citizens.mjs";
import { LOOKS } from "../game/looks.mjs";
import { couple, PER_SECTOR, personId, sectorOf } from "../game/identity.mjs";
import { createPlaces, doorId, roomOf } from "../game/places.mjs";
import { loadMap, sectorsOf, settle, settleMap, walkKindsOf, write } from "../tools/settle_people.mjs";

const file = readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8").replace(/\r/g, "");
const committed = JSON.parse(file).people;
const map = await loadMap(), kinds = walkKindsOf(map), places = createPlaces(map, { kinds }), sectors = sectorsOf(map, kinds, places);
const doors = new Map(places.homes.map((h) => [doorId(h), h]));
const zoneOf = new Map(sectors.map((s) => [`${s.sx},${s.sy}`, s.zone]));
const zone = (id) => zoneOf.get(`${sectorOf(id).sx},${sectorOf(id).sy}`);
const far = (id, h) => { const { sx, sy } = sectorOf(id); return Math.hypot(Math.max(sx * 8 - h.c, h.c - sx * 8 - 7, 0), Math.max(sy * 8 - h.r, h.r - sy * 8 - 7, 0)); };

test("homes.json is up to date: settling again changes no entry", () => {
  const again = settle(sectors, places.homes, { previous: committed });
  assert.deepEqual(again, committed);
  assert.equal(write(again), file);
});

test("everybody who can be seen is settled, behind a door of the map", () => {
  const all = sectors.flatMap((s) => Array.from({ length: PER_SECTOR }, (_, slot) => personId(s.sx, s.sy, slot)));
  assert.deepEqual(Object.keys(committed).map(Number), all.sort((a, b) => a - b));
  for (const [door] of Object.values(committed)) assert.ok(doors.has(door), door);
});

test("about half are married, to somebody who would marry them, in one home", () => {
  let married = 0;
  for (const [id, [door, unit, spouse]] of Object.entries(committed)) {
    if (!spouse) continue;
    married++;
    assert.deepEqual(committed[spouse], [door, unit, Number(id)]);
    const [a, b] = [Number(id), spouse].map((n) => ({ id: n, look: hash(1, n, 10) % LOOKS.length }));
    assert.ok(couple(a, b), `${id} and ${spouse}`);
    assert.equal(zone(Number(id)), zone(spouse));
  }
  const share = married / Object.keys(committed).length;
  assert.ok(share > 0.45 && share < 0.55, `${share}`);
});

test("one household a unit, no door over its room, and who is sent far goes to a neighbourhood that takes people in", () => {
  const units = new Map();
  for (const [id, [door, unit, spouse]] of Object.entries(committed)) {
    const home = units.get(door) ?? units.set(door, new Map()).get(door), who = [Number(id), spouse || Number(id)].sort().join();
    assert.equal(home.get(unit) ?? who, who, `two households in ${door}`);
    home.set(unit, who);
    const h = doors.get(door);
    if (far(Number(id), h) > 20 && !spouse) assert.ok(h.zone !== "chico" && h.zone !== zone(Number(id)), `${id} far, in ${h.zone}`);
  }
  for (const [door, home] of units) assert.ok(home.size <= roomOf(doors.get(door)), door);
});

// Hand-made doors and one sector; nobody marries unless said.
const S = [{ sx: 0, sy: 0, zone: "a" }];
const door = (name, c, r, z = "a") => ({ plate: name, c, r, zone: z, kind: "house", floors: 2, door: { x: c, y: r } });
const at = (list, options = {}, sector = S) => settle(sector, list, { couple: () => false, perSector: 1, ...options });

test("own neighbourhood first, near before far, an empty house before a second home, 20 cells", () => {
  assert.equal(at([door("other", 1, 1, "b"), door("own", 18, 4)])[0][0], "own");
  assert.equal(at([door("far", 24, 4), door("near", 19, 4)])[0][0], "near");
  const two = at([door("first", 4, 4), door("second", 9, 4)], { perSector: 2 });
  assert.deepEqual([two[0][0], two[1][0]], ["first", "second"]);
  const three = at([door("near", 4, 4), door("far", 22, 4)], { perSector: 2 });
  assert.deepEqual([three[0].slice(0, 2), three[1].slice(0, 2)], [["near", 0], ["near", 1]]); // a second home near beats an empty one far
  const away = at([door("park", 4, 40, "chico"), door("town", 90, 4, "restrepo")], {}, [{ sx: 0, sy: 0, zone: "chico" }]);
  assert.equal(away[0][0], "town"); // nothing within 20 cells
  assert.equal(at([door("edge", 27, 4, "b"), door("beyond", 30, 4)])[0][0], "edge"); // 20 cells is the limit, then anywhere
});

test("an entry never changes; new people take what is free; who lost the door moves, couple and all", () => {
  const options = { couple: () => true, perSector: 2 };
  const first = [door("x", 4, 4), door("y", 9, 4)];
  const before = settle(S, first, options);
  assert.deepEqual(before, { 0: ["x", 0, 1], 1: ["x", 0, 0] });
  const more = [...S, { sx: 1, sy: 0, zone: "a" }];
  const grown = settle(more, [door("better", 5, 4), ...first], { ...options, previous: before });
  assert.deepEqual([grown[0], grown[1]], [before[0], before[1]]);
  assert.deepEqual([grown[4][2], grown[5][2]], [5, 4]);
  const left = [door("better", 5, 4), ...first].filter((h) => h.plate !== grown[4][0]);
  const moved = settle(more, left, { ...options, previous: grown });
  assert.deepEqual([moved[4][2], moved[5][2], moved[4][0] === moved[5][0]], [5, 4, true]);
  assert.ok(left.some((h) => h.plate === moved[4][0]));
  assert.deepEqual([moved[0], moved[1]], [grown[0], grown[1]]);
});

test("on the real map: the city before La Ladera grows into today's, and only who lost a door moves", async () => {
  const old = await loadMap(undefined, () => execFileSync("git", ["show", "c910711:game/assets/city.tmj"], { maxBuffer: 1e8 }).toString());
  const before = settleMap(old), after = settleMap(map, { previous: before });
  let kept = 0, moved = 0;
  for (const [id, entry] of Object.entries(before)) {
    if (doors.has(entry[0])) { assert.deepEqual(after[id], entry, id); kept++; }
    else { assert.notEqual(after[id][0], entry[0]); moved++; }
  }
  assert.ok(kept > 700 && moved > 0, `${kept} ${moved}`); // the old east wall came down
  assert.ok(Object.entries(after).some(([id, [d]]) => !(id in before) && doors.get(d).c > 180), "nobody moved into the new houses");
});

test("the walkable grid: pumps and the lake are in the way", () => {
  const cell = (c, r) => kinds[r * map.cols + c];
  const pump = map.objects.find((o) => o.type === "pump");
  assert.equal(cell(Math.floor((pump.x + pump.w / 2) / 32), Math.floor((pump.y + pump.h / 2) / 32)), KIND.SOLID);
  assert.notEqual(cell(84, 137), KIND.WALK);
});
