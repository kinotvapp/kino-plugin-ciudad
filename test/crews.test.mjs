// The ambulance's crews: eight of the hospital's nurses, only added to homes.json.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { COLOURS, dyeOf, wornBy } from "../game/clothes.mjs";
import { whoIs } from "../game/identity.mjs";
import { JOBS } from "../game/identity-data.mjs";
import { DYES, LOOKS } from "../game/looks.mjs";
import { createPlaces } from "../game/places.mjs";
import { CAST } from "../game/story-data.mjs";
import { loadMap, previousOf, walkKindsOf, write } from "../tools/settle_people.mjs";

const text = readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"), register = previousOf(text);
const map = await loadMap(), places = createPlaces(map, { kinds: walkKindsOf(map), settled: register });
const lookOf = (id) => hash(1, id, 10) % LOOKS.length;
const ask = (id) => {
  const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
  return { id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, address: places.address(house), mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: places.officerOf(id)?.beat ?? false };
};
const ids = places.crews();

test("only a section was added to homes.json, and the tool writes it back", () => {
  const without = text.replace(/\},"crews":\{\n[^}]*\n(?=\},)/, "");
  assert.equal(createHash("sha256").update(without).digest("hex"), "81f3eea2e6abfeeeb9eac24a520a6b0b236aadb26b89206c24924367ec6f3408");
  assert.equal(write(register), text);
});

test("a driver and a nurse in each of four teams, two by day and two by night, all nurses of the hospital until now", () => {
  assert.equal(ids.length, 8);
  assert.deepEqual(ids.map((id) => places.crewOf(id).join(" ")).sort(), [1, 2, 3, 4].flatMap((n) => [`driver ${n}`, `medic ${n}`]).sort());
  for (const id of ids) {
    const [role, team] = places.crewOf(id), was = whoIs(ask(id));
    assert.deepEqual([was.job.key, was.job.hours], ["nurse", team < 3 ? "day" : "night"], `${id}`);
    assert.ok(role !== "driver" || (was.age >= 25 && was.age <= 58), `${id} drives at ${was.age}`);
    assert.ok(!places.officerOf(id) && !Object.values(CAST).some((c) => c.id === id), `${id}`);
  }
  for (const n of [1, 2, 3, 4]) assert.equal(new Set(ids.filter((id) => places.crewOf(id)[1] === n).map((id) => LOOKS[lookOf(id)].sex)).size, 2, `team ${n}`);
  assert.equal(places.crewOf(-1), null);
});

test("they are who they were, with another job on the same shift; everybody else is untouched", () => {
  const TITLES = { driver: ["ambulance-driver", { m: "conductor de ambulancia", f: "conductora de ambulancia" }, "ambulance driver"], medic: ["paramedic", { m: "enfermero de ambulancia", f: "enfermera de ambulancia" }, "ambulance nurse"] };
  for (const id of Object.keys(register.people).map(Number)) {
    const q = ask(id), was = whoIs(q), is = whoIs({ ...q, crew: places.crewOf(id) });
    if (!ids.includes(id)) { assert.deepEqual(is, was, `${id}`); continue; }
    const [key, es, en] = TITLES[places.crewOf(id)[0]];
    assert.deepEqual(is.job, { ...was.job, key, title: { es: es[is.sex], en } }, `${id}`);
    for (const k of ["first", "last", "sex", "age", "look", "lives", "civil", "spouse", "family", "pet", "speech"]) assert.deepEqual(is[k], was[k], `${id} ${k}`);
  }
  assert.ok(!JOBS.some((j) => j.key === "paramedic" || j.key === "ambulance-driver"), "nobody draws them");
});

test("the crews' uniform: their skin and hair, white shirt and navy trousers, within the renderer's 256 rows", () => {
  const row = (table, i) => [...table.slice(i * 16, i * 16 + 16)], white = LOOKS.findIndex((l) => l.top === "white"), navy = LOOKS.findIndex((l) => l.bottom === "navy");
  assert.ok(COLOURS.length / 16 <= 256, `${COLOURS.length / 16}`);
  for (const id of ids) {
    const look = lookOf(id), got = row(COLOURS, dyeOf(look, 2, true));
    assert.deepEqual(got, [...row(DYES, look).slice(0, 8), ...row(DYES, white).slice(8, 12), ...row(DYES, navy).slice(12)], `${id}, look ${look}`);
    assert.deepEqual(wornBy(look, 2, true), { ...LOOKS[look], top: "white", bottom: "navy" });
    assert.equal(wornBy(look, 2, true), wornBy(look, 0, true), "no new object a call");
  }
});
