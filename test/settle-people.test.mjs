import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND, PER_SECTOR, hash, personId, sectorOf } from "../game/citizens.mjs";
import { LOOKS } from "../game/looks.mjs";
import { couple } from "../game/identity.mjs";
import { createPlaces, doorFinder, pointOf } from "../game/places.mjs";
import { HOMES_PER_SECTOR, householdsOf, loadMap, previousOf, registerMap, sectorsOf, settle, settleMap, settleTenure, standIn, walkKindsOf, write } from "../tools/settle_people.mjs";

const file = readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8").replace(/\r/g, "");
const map = await loadMap(), kinds = walkKindsOf(map), places = createPlaces(map, { kinds }), sectors = sectorsOf(map, kinds, places);
const register = previousOf(file), committed = register.people, settled = settleMap(map);
const key = (point, plate) => `${point} ${plate ?? ""}`;
const doors = new Map(places.homes.map((h) => [key(pointOf(h), h.plate), h])), points = new Set(places.homes.map(pointOf));
// after the map is rearranged and until homes.json is settled again on it, most of its doors are nowhere
const stale = Object.values(committed).filter(([point]) => points.has(point)).length * 2 < Object.keys(committed).length && "homes.json is of another map: node tools/settle_people.mjs --fresh";
const zoneOf = new Map(sectors.map((s) => [`${s.sx},${s.sy}`, s.zone]));
const zone = (id) => zoneOf.get(`${sectorOf(id).sx},${sectorOf(id).sy}`);
const far = (id, h) => { const { sx, sy } = sectorOf(id); return Math.hypot(Math.max(sx * 8 - h.c, h.c - sx * 8 - 7, 0), Math.max(sy * 8 - h.r, h.r - sy * 8 - 7, 0)); };

test("homes.json is up to date: settling again changes no entry", { skip: stale }, () => {
  const again = settle(sectors, places.homes, { previous: committed });
  assert.deepEqual(again, committed);
  assert.deepEqual(registerMap(map, { previous: register }), register);
  assert.equal(write(register), file);
});

test("settling the map again changes no entry", () => {
  assert.deepEqual(settle(sectors, places.homes, { previous: settled }), settled);
});

test("everybody who can be seen is settled, behind a door of the map", () => {
  for (const s of sectors) for (let slot = 0; slot < HOMES_PER_SECTOR; slot++) assert.ok(settled[personId(s.sx, s.sy, slot)], `${s.sx},${s.sy},${slot}`);
  for (const [point, , , plate] of Object.values(settled)) assert.ok(doors.has(key(point, plate)), point);
});

const sexOf = (id) => LOOKS[hash(1, id, 10) % LOOKS.length].sex;

test("about half are married, to somebody who would marry them, in one home, some 6 % to their own sex", () => {
  let married = 0, alike = 0;
  for (const [id, [door, unit, spouse]] of Object.entries(settled)) {
    if (spouse === null) continue;
    married++;
    alike += sexOf(Number(id)) === sexOf(spouse);
    assert.deepEqual([...settled[spouse].slice(0, 3), settled[spouse][3]], [settled[id][0], unit, Number(id), settled[id][3]]);
    const [a, b] = [Number(id), spouse].map((n) => ({ id: n, look: hash(1, n, 10) % LOOKS.length }));
    assert.ok(couple(a, b), `${id} and ${spouse}`);
    assert.equal(zone(Number(id)), zone(spouse));
  }
  const share = married / Object.keys(settled).length;
  assert.ok(share > 0.45 && share < 0.55, `${share}`);
  assert.ok(alike / married > 0.02 && alike / married <= 0.07, `${alike / married}`);
});

test("one household a unit, two homes at most a house, six a building door, and who is sent far goes away from their neighbourhood", () => {
  const units = new Map();
  for (const [id, [point, unit, spouse, plate]] of Object.entries(settled)) {
    const door = key(point, plate), home = units.get(door) ?? units.set(door, new Map()).get(door), who = spouse === null ? Number(id) : Math.min(Number(id), spouse);
    assert.equal(home.get(unit) ?? who, who, `two households in ${door}`);
    home.set(unit, who);
    const h = doors.get(door);
    if (h.kind !== "tower" && far(Number(id), h) > 20 && spouse === null) assert.ok(h.zone !== "chico" && h.zone !== zone(Number(id)), `${id} far, in ${h.zone}`);
  }
  for (const [door, home] of units) {
    const h = doors.get(door);
    assert.ok(home.size <= (h.kind === "tower" ? h.homes : h.kind === "house" ? 2 : Math.min(6, 2 * h.floors)), door);
  }
});

// Hand-made doors and one sector; nobody marries unless said.
const S = [{ sx: 0, sy: 0, zone: "a" }];
const door = (name, c, r, z = "a", extra = {}) => ({ name, c, r, zone: z, kind: "house", floors: 2, door: { x: c, y: r }, ...extra });
const at = (list, options = {}, sector = S) => settle(sector, list, { couple: () => false, perSector: 1, ...options });
const where = (people, id) => people[id][0];
const units = (people) => new Set(Object.values(people).map(([d, u]) => `${d}/${u}`)).size;

test("own neighbourhood first, near before far, an empty house before a second home", () => {
  assert.equal(where(at([door("other", 1, 1, "b"), door("own", 18, 4)]), 0), "18,4");
  assert.equal(where(at([door("far", 24, 4), door("near", 19, 4)]), 0), "19,4");
  const two = at([door("first", 4, 4), door("second", 9, 4)], { perSector: 2 });
  assert.deepEqual([where(two, 0), where(two, 1)], ["4,4", "9,4"]);
});

test("12 cells is near, 20 is the limit", () => {
  // 12 cells off (column 19) is near: a second home there beats an empty house 13 off
  const two = at([door("near", 19, 4), door("far", 20, 4)], { perSector: 2 });
  assert.deepEqual([two[0].slice(0, 2), two[1].slice(0, 2)], [["19,4", 0], ["19,4", 1]]);
  // 20 off (column 27) still counts, 21 does not, even in their own neighbourhood
  assert.equal(where(at([door("theirs", 27, 4, "b"), door("own", 28, 4), door("away", 90, 4, "restrepo")]), 0), "27,4");
});

test("two homes a house, six a building door", () => {
  assert.equal(Object.keys(at([door("near", 4, 4)], { perSector: 4 })).length, 2); // four households, room for two
  const sectors = [0, 1].map((sx) => ({ sx, sy: 0, zone: "a" }));
  const full = at([door("block", 7, 4, "a", { kind: "flat", floors: 8 })], { perSector: 4 }, sectors);
  assert.equal(Object.keys(full).length, 6); // eight households, room for six
  const flats = at([door("block", 7, 4, "a", { kind: "flat", floors: 8 }), door("other", 9, 4, "a", { kind: "flat", floors: 1 })], { perSector: 4 }, sectors);
  const per = (d) => Object.values(flats).filter(([p]) => p === d).length;
  assert.deepEqual([per("7,4"), per("9,4")], [6, 2]);
});

test("whoever is sent away is never sent to their own neighbourhood", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const people = at([door("own", 90, 4, "restrepo"), door("other", 90, 8, "chapinero")], { seed }, [{ sx: 0, sy: 0, zone: "restrepo" }]);
    assert.equal(where(people, 0), "90,8", `${seed}`);
  }
});

test("they court within three sectors", () => {
  const apart = (sx) => at([door("x", 4, 4)], { couple: () => true, sameSex: 1 }, [S[0], { sx, sy: 0, zone: "a" }])[0][2];
  assert.deepEqual([apart(3), apart(4)], [12, null]);
});

test("person 0 is somebody, and nobody is null", () => {
  const options = { couple: (a, b) => a.id + b.id === 1, perSector: 4, sameSex: 1 };
  const before = at([door("x", 4, 4), door("y", 9, 4)], options);
  assert.deepEqual([before[0][2], before[1][2], before[2][2], before[3][2]], [1, 0, null, null]);
  const after = at([door("new", 5, 4), door("newer", 6, 4)], { ...options, previous: before });
  assert.deepEqual([after[0][2], after[1][2], after[2][2], after[3][2]], [1, 0, null, null]);
  assert.equal(units(after), 3);
});

test("they marry the nearest one they would", () => {
  const sectors = [0, 1, 3].map((sx) => ({ sx, sy: 0, zone: "a" }));
  for (let seed = 1; seed <= 20; seed++) { // 0 and 12 are three sectors apart, each has 4 nearer
    const people = at([door("x", 4, 4), door("y", 9, 4)], { couple: () => true, sameSex: 1, seed }, sectors);
    assert.equal(people[4][2] === null, false, `${seed}`);
  }
});

test("6 % of the marriages are of one's own sex", () => {
  const sectors = Array.from({ length: 100 }, (_, i) => ({ sx: i % 10, sy: Math.floor(i / 10), zone: "a" }));
  const doors = Array.from({ length: 200 }, (_, i) => door(`${i}`, 200 + i, 4, "restrepo"));
  const people = settle(sectors, doors, { couple: () => true });
  const married = Object.entries(people).filter(([, e]) => e[2] !== null);
  assert.deepEqual([married.length, married.filter(([id, e]) => sexOf(Number(id)) === sexOf(e[2])).length], [150, 10]); // 5 couples of 75
});

test("married to person 0, who moves too: moved once, into one home", () => {
  const options = { couple: (a, b) => a.id + b.id === 1, perSector: 2, sameSex: 1 };
  const after = at([door("new", 5, 4)], { ...options, previous: at([door("x", 4, 4)], options) });
  assert.deepEqual([after[0], after[1]], [["5,4", 0, 1], ["5,4", 0, 0]]);
});

test("two doors on one wall point are told apart by their plates", () => {
  const twins = [door("a", 4, 4, "a", { plate: "# 10-44" }), door("b", 4, 4, "a", { plate: "# 10-46" })];
  const people = at(twins, { perSector: 4 });
  assert.deepEqual(Object.values(people).map((e) => `${e[3]} ${e[1]}`).sort(), ["# 10-44 0", "# 10-44 1", "# 10-46 0", "# 10-46 1"]);
  const moved = [];
  assert.deepEqual(at(twins, { perSector: 4, previous: people, moved }), people);
  assert.deepEqual(moved, []);
  const find = doorFinder(twins, people);
  for (const e of Object.values(people)) assert.equal(find(e).plate, e[3]);
});

test("an entry never changes; new people take what is free; who lost the door moves, couple and all", () => {
  const options = { couple: () => true, perSector: 2, sameSex: 1 };
  const first = [door("x", 4, 4), door("y", 9, 4)];
  const before = settle(S, first, options);
  assert.deepEqual(before, { 0: ["4,4", 0, 1], 1: ["4,4", 0, 0] });
  const more = [...S, { sx: 1, sy: 0, zone: "a" }];
  const grown = settle(more, [door("better", 5, 4), ...first], { ...options, previous: before });
  assert.deepEqual([grown[0], grown[1]], [before[0], before[1]]);
  assert.deepEqual([grown[4][2], grown[5][2]], [5, 4]);
  const tight = settle(more, [first[0]], { ...options, previous: before });
  assert.deepEqual([tight[4][0], tight[4][1], units(tight)], ["4,4", 1, 2]); // the unit taken stays taken
  const left = [door("better", 5, 4), ...first].filter((h) => pointOf(h) !== grown[4][0]);
  const moved = [], after = settle(more, left, { ...options, previous: grown, moved });
  assert.deepEqual([after[4][2], after[5][2], after[4][0] === after[5][0]], [5, 4, true]);
  assert.ok(left.some((h) => pointOf(h) === after[4][0]));
  assert.deepEqual([after[0], after[1]], [grown[0], grown[1]]);
  assert.deepEqual(moved, [[4, "their door is gone"], [5, "their door is gone"]]);
});

test("plates arriving, a renumbering and a rearrangement move nobody", () => {
  const spots = [[4, 4], [9, 4], [14, 4]], plated = (plates, dx = 0) => spots.map(([c, r], i) => door(`${i}`, c + dx, r, "a", { plate: plates[i] }));
  const options = { perSector: 3 }, plain = at(plated([]), options);
  const named = at(plated(["a", "b", "c"]), { ...options, previous: plain });
  assert.deepEqual(named, Object.fromEntries(Object.entries(plain).map(([id, e], i) => [id, [...e, "abc"[spots.findIndex(([c]) => e[0] === `${c},4`)]]])));
  const renumbered = at(plated(["b", "c", "d"]), { ...options, previous: named }); // old plates on other doors
  assert.deepEqual(Object.values(renumbered).map((e) => e[0]), Object.values(named).map((e) => e[0]));
  const rearranged = at(plated(["a", "b", "c"], 2), { ...options, previous: named }); // old points under other doors
  assert.deepEqual(Object.values(rearranged).map((e) => e[3]), Object.values(named).map((e) => e[3]));
  // one door lands on another's old point, the other two on none: the plate still rules
  const shuffled = [[9, 4], [20, 4], [30, 4]].map(([c, r], i) => door(`${i}`, c, r, "a", { plate: "abc"[i] }));
  for (const e of Object.values(named)) assert.equal(doorFinder(shuffled, named)(e).plate, e[3]);
  const find = doorFinder(plated(["b", "c", "d"]), named);
  for (const e of Object.values(named)) assert.equal(pointOf(find(e)), e[0]);
});

test("a file that is not a settled city is refused, not forgotten", () => {
  assert.throws(() => previousOf("null"), /--fresh/);
  for (const text of ["{}", '{"version":1,"people":{"1":["1,1",0,0]}}', '{"version":2,"people":{}}', ""]) assert.throws(() => previousOf(text), undefined, text);
});

test("on the real map: houses come down, and only who lost a door moves", () => {
  let n = 0;
  const fewer = { ...map, objects: map.objects.filter((o) => o.type !== "house" || n++ % 7) };
  const standing = new Set(createPlaces(fewer, { kinds: walkKindsOf(fewer) }).homes.map((h) => key(pointOf(h), h.plate)));
  const after = settleMap(fewer, { previous: settled });
  let kept = 0, moved = 0;
  for (const [id, entry] of Object.entries(settled)) {
    if (standing.has(key(entry[0], entry[3]))) { assert.deepEqual(after[id], entry, id); kept++; }
    else { assert.ok(standing.has(key(after[id][0], after[id][3])), id); moved++; }
  }
  assert.ok(kept > 800 && moved > 0, `${kept} ${moved}`);
});

test("the walkable grid: pumps and the lakes are in the way", () => {
  const cell = (o) => kinds[Math.floor((o.y + o.h / 2) / 32) * map.cols + Math.floor((o.x + o.w / 2) / 32)];
  assert.equal(cell(map.objects.find((o) => o.type === "pump")), KIND.SOLID);
  for (const lake of map.objects.filter((o) => o.type === "lake")) assert.notEqual(cell(lake), KIND.WALK);
});

test("a tower takes the households it says, and Chicó moves there before being sent away", () => {
  const tower = (c, homes, z = "a") => door("tower", c, c === 4 ? 4 : 9, z, { kind: "tower", homes, floors: 10 });
  assert.equal(Object.keys(at([tower(4, 5)], { perSector: 4 }, [S[0], { sx: 1, sy: 0, zone: "a" }])).length, 5);
  const chico = [{ sx: 0, sy: 0, zone: "chico" }], doorsOf = (people) => Object.values(people).map((e) => e[0]);
  const all = ["95,9", "95,9", "95,9", "95,9"];
  assert.deepEqual(doorsOf(at([door("away", 90, 4, "restrepo"), tower(85, 9, "chapinero"), tower(95, 9, "chico")], { perSector: 4 }, chico)), all);
  // also before a house of another neighbourhood that is near
  assert.deepEqual(doorsOf(at([door("near", 10, 4, "restrepo"), tower(95, 9, "chico")], { perSector: 4 }, chico)), all);
});

test("a flat number is kept for good, and no two households get one", () => {
  const tower = (homes, floors) => [door("t", 4, 4, "a", { kind: "tower", homes, floors })];
  const flats = (people) => Object.values(people).map((e) => e[4]);
  const before = at(tower(8, 4), { perSector: 4 });
  assert.deepEqual(flats(before), [101, 102, 201, 202]);
  assert.deepEqual(at(tower(8, 2), { perSector: 4, previous: before }), before);
  const more = at(tower(8, 2), { perSector: 4, previous: before }, [S[0], { sx: 1, sy: 0, zone: "a" }]);
  assert.deepEqual(flats(more), [101, 102, 201, 202, 103, 104, 203, 204]);
  const moved = [], less = at(tower(2, 4), { perSector: 4, previous: before, moved });
  assert.deepEqual(less, { 0: before[0], 1: before[1] });
  assert.deepEqual(moved, [[2, "their unit no longer exists"], [3, "their unit no longer exists"]]);
});

test("the tool reads a map with street signs", () => {
  const sign = { type: "sign", x: 64, y: 64, w: 0, h: 0, properties: { lines: "CALLE 21|CARRERA 11" } };
  assert.equal(walkKindsOf({ cols: 20, rows: 20, layers: [], objects: [sign], tileAt: () => null }).length, 400);
});

const households = householdsOf(map, committed, { officers: register.officers }), held = register.tenure, of = (h) => held[h.ids[0]];

test("everybody's home is held some way, spouses alike", () => {
  assert.deepEqual(Object.keys(held), Object.keys(committed));
  for (const h of households) for (const id of h.ids) assert.equal(held[id], of(h), String(id));
});

test("owners by the stratum of where they live", () => {
  for (const [stratum, share] of [[1, 0.4], [2, 0.45], [3, 0.45], [4, 0.55], [6, 0.85]]) {
    const here = households.filter((h) => h.stratum === stratum), own = here.filter((h) => of(h) === "o").length / here.length;
    assert.ok(Math.abs(own - share) < 0.01, `stratum ${stratum}: ${own}`);
  }
  const owns = (list) => list.filter((h) => of(h) === "o").length / list.length;
  const old = owns(households.filter((h) => h.age > 50)), young = owns(households.filter((h) => h.age < 35));
  assert.ok(old > young + 0.15, `${old} ${young}`);
  const students = households.filter((h) => h.student);
  assert.ok(students.filter((h) => of(h) === "f").length > students.length * 0.6);
});

test("every rented home has a landlord who owns theirs, 1 to 5 each, many of them in Chicó", () => {
  const byId = new Map(households.flatMap((h) => h.ids.map((id) => [id, h]))), letting = new Map();
  for (const h of households) if (typeof of(h) === "number") letting.set(of(h), (letting.get(of(h)) ?? 0) + 1);
  for (const [id, n] of letting) {
    assert.equal(held[id], "o", String(id));
    assert.ok(n >= 1 && n <= 5, `${id}: ${n}`);
  }
  const chico = [...letting.keys()].filter((id) => byId.get(id).zone === "chico").length;
  assert.ok(chico > households.filter((h) => h.zone === "chico" && of(h) === "o").length * 0.45, String(chico));
});

test("tenure once settled stays, and newcomers get theirs", () => {
  const some = Object.fromEntries(Object.entries(held).filter((_, i) => i % 3));
  const again = settleTenure(households, { previous: some });
  for (const h of households) {
    const was = h.ids.map((id) => some[id]).find((v) => v !== undefined);
    for (const id of h.ids) assert.ok(again[id] !== undefined && (was === undefined || again[id] === was), String(id));
  }
  assert.deepEqual(settleTenure(households, { previous: held }), held);
});

// Made-up households: a `previous` that no fresh draw would give, the shifts, the most one lets.
const made = (n, from, o = {}) => Array.from({ length: n }, (_, i) => {
  const id = from + i * 2, one = { zone: "restrepo", stratum: 2, age: 40, student: false, ...o };
  return { ...one, ids: o.alone ? [id] : [id, id + 1] };
});
const owners = (held, list) => list.filter((h) => held[h.ids[0]] === "o").length;

test("what was settled stays, however unlikely, and counts for the newcomers' share", () => {
  const old = made(100, 0, { age: 20, alone: true }), before = Object.fromEntries(old.map((h) => [h.ids[0], "o"]));
  const newcomers = made(100, 1000, { age: 70 });
  const held = settleTenure([...old, ...newcomers], { previous: before });
  for (const h of old) assert.equal(held[h.ids[0]], "o");
  assert.equal(owners(held, newcomers), 0); // 45 % of 200 is 90: there are 100 owners already
  const some = settleTenure([...made(20, 0), ...newcomers], { previous: before });
  assert.equal(owners(some, newcomers), 34); // 45 % of 120 is 54, less the 20 there are
  const tenant = settleTenure(old, { previous: { 0: "o", 2: 0, 4: "f" } });
  assert.deepEqual([tenant[0], tenant[2], tenant[4]], ["o", 0, "f"]);
});

test("the older own more, and so do those who do not live alone", () => {
  const old = made(500, 0, { age: 60 }), young = made(500, 2000, { age: 25 });
  assert.ok(owners(settleTenure([...old, ...young]), old) > 320);
  const two = made(500, 0), alone = made(500, 2000, { alone: true }), held = settleTenure([...two, ...alone]);
  assert.ok(owners(held, two) - owners(held, alone) > 60, `${owners(held, two)} ${owners(held, alone)}`);
});

test("nobody lets more than 5 homes, even when more are wanted", () => {
  const held = settleTenure(made(500, 0, { stratum: 1 })), letting = new Map();
  for (const v of Object.values(held)) if (typeof v === "number") letting.set(v, (letting.get(v) ?? 0) + 0.5); // two to a home
  assert.equal(Math.max(...letting.values()), 5);
});

test("the tool's stand-in atlas serves whatever a scene asks of it", () => {
  const house = { type: "house", x: 64, y: 64, w: 128, h: 128, properties: { style: "colonial", floors: 2, color: 3, front: "s", balcony: true, court: "3,3,2,2" } };
  assert.equal(walkKindsOf({ cols: 20, rows: 20, layers: [], objects: [house], tileAt: () => null }).length, 400);
  const { u0 } = standIn.not.drawn["yet"](1).at[0];
  assert.deepEqual([+u0, +standIn.signLine("x").w, standIn.houseWalls[7 % standIn.houseWalls.length] != null], [0, 0, true]);
});
