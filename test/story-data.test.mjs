import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND, hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { createPlaces } from "../game/places.mjs";
import { CAST, MISSIONS } from "../game/story-data.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const map = await loadMap(), settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { settled }), lookOf = (id) => hash(1, id, 10) % LOOKS.length;
function ask(id) {
  const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((other) => other !== id);
  return { id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, address: places.address(house), mate: mate === undefined ? null : { id: mate, look: lookOf(mate) } };
}

test("the cast are two who live in the city", () => {
  for (const [who, name] of [["carlos", "Carlos Arbeláez Rodríguez"], ["esperanza", "Esperanza Peña Valencia"]]) {
    const { id } = CAST[who];
    assert.ok(id in settled.people, who);
    const p = whoIs(ask(id));
    assert.equal(`${p.first} ${p.last}`, name);
  }
  assert.deepEqual([CAST.carlos.id, CAST.esperanza.id], [2416, 6257]);
});

test("every spot can be walked to from where the game begins", () => {
  const kinds = walkKindsOf(map), { cols, rows } = map, { spawnCol, spawnRow } = map.properties;
  const open = (i) => kinds[i] !== KIND.SOLID && kinds[i] !== KIND.WATER;
  const start = spawnRow * cols + spawnCol, seen = new Uint8Array(kinds.length), queue = [start];
  seen[start] = 1;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k], c = i % cols;
    for (const j of [i - cols, i + cols, c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1]) {
      if (j >= 0 && j < cols * rows && !seen[j] && open(j)) { seen[j] = 1; queue.push(j); }
    }
  }
  const spots = [...Object.values(CAST), ...MISSIONS.flatMap((m) => m.steps.filter((s) => s.kind === "ir"))];
  for (const { c, r } of spots) assert.ok(open(r * cols + c) && seen[r * cols + c], `${c},${r}`);
});

test("every text in both languages, short enough for its place", () => {
  const check = (t, most = Infinity) => {
    for (const lang of ["es", "en"]) assert.ok(t[lang]?.length > 0 && t[lang].length <= most, `${lang}: ${t[lang]}`);
    assert.doesNotMatch(`${t.es} ${t.en}`, /conectad|connected|inteligencia artificial/i);
  };
  const option = (o) => { check(o.text, 40); check(o.reply, 110); };
  for (const m of MISSIONS) {
    check(m.name);
    if (m.thing) check(m.thing);
    m.offer.forEach((l) => check(l, 110));
    option(m.accept);
    option(m.decline);
    for (const s of m.steps) {
      check(s.goal, 44);
      s.lines?.forEach((l) => check(l, 110));
      s.options?.forEach(option);
    }
  }
});

test("missions are sound", () => {
  assert.equal(new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
  for (const m of MISSIONS) {
    assert.ok(m.giver in CAST, m.giver);
    assert.ok(Number.isInteger(m.pay) && m.pay > 0);
    for (const s of m.steps) {
      assert.ok(["ir", "hablar", "entregar"].includes(s.kind), s.kind);
      if (s.kind === "ir") assert.ok(s.near > 0);
      else assert.ok(s.who in CAST, s.who);
    }
  }
});
