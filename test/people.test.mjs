// The people of homes.json, with their homes, told by describe(): how places, identity and describe go together.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { describe } from "../game/describe.mjs";
import { HAS, JOBS, LIKES, SEEKING, STORIES, WISHES, WORRIES } from "../game/identity-data.mjs";
import { couple, whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { createPlaces } from "../game/places.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const map = await loadMap(), settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { settled }), lookOf = (id) => hash(1, id, 10) % LOOKS.length;
function ask(id) {
  const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((other) => other !== id);
  return { id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, address: places.address(house), mate: mate === undefined ? null : { id: mate, look: lookOf(mate) } };
}
const asked = Object.keys(settled.people).map((id) => ask(+id)), people = asked.map(whoIs), byId = new Map(people.map((p) => [p.id, p]));

test("everybody lives where their door is, and is married to whom homes.json says", () => {
  people.forEach((p, i) => {
    const { house, home, seen, mate } = asked[i];
    assert.deepEqual([p.lives.key, p.lives.home, p.lives.name], [house.zone, house.index, home.name]);
    assert.equal(p.visitor, home.key !== seen.key);
    assert.equal(!!p.reason, p.visitor);
    assert.equal(p.spouse, settled.people[p.id][2] ?? null);
    if (!mate) return;
    const s = byId.get(p.spouse);
    assert.ok(couple(asked[i], mate) && s.spouse === p.id && Math.abs(s.age - p.age) <= 12);
    assert.deepEqual([s.pet, s.lives.address], [p.pet, p.lives.address]);
  });
});

test("the two cinemas have people for everything, and few projectionists", () => {
  const staff = (en) => people.filter((p) => p.job.title.en === en).length, projectionists = staff("cinema projectionist");
  assert.ok(projectionists >= 2 && projectionists <= 5, `${projectionists} projectionists`);
  for (const en of ["cinema ticket seller", "popcorn seller", "cinema usher", "cinema cleaner"]) assert.ok(staff(en) >= 2, `${staff(en)}: ${en}`);
  const all = people.filter((p) => p.job.place === "cine").length; // about what two cinemas can take
  assert.ok(all > people.length * 0.012 && all < people.length * 0.02, `${all} of ${people.length} at the cinemas`);
});

test("somebody for every kind of street stall, and cooks, waiters and cashiers for the restaurants", () => {
  const at = (...kinds) => people.filter((p) => kinds.includes(p.job.place)), stalls = at("stall"), tables = at("corrientazo", "panaderia", "cafe"), inside = (list, most = 0.05) => list.length > people.length * 0.03 && list.length < people.length * most;
  assert.ok(inside(stalls, 0.07), `${stalls.length} at the stalls`);
  assert.ok(inside(tables), `${tables.length} in the restaurants`);
  const goods = ["hot-dogs", "ice-cream", "arepas", "wafers", "fruit", "coffee", "empanadas", "sweets", "flowers"]; // what a stall `sells` on the map and in prices.mjs
  assert.deepEqual(new Set(stalls.map((p) => p.job.key)), new Set(goods));
  // Until 20:00 at the latest; coffee is gone by noon, and fruit, ice cream, wafers and flowers by 18:00.
  const shifts = { coffee: ["morning"], arepas: ["day", "afternoon"], empanadas: ["day", "afternoon"], "hot-dogs": ["day", "afternoon"], sweets: ["day", "afternoon"] };
  for (const p of stalls) assert.ok((shifts[p.job.key] ?? ["day"]).includes(p.job.hours), `${p.job.key} ${p.job.hours}`);
  for (const kind of ["corrientazo", "panaderia", "cafe"]) for (const what of [/^(coc|pan)/, /^mes/, /^caj/]) assert.ok(at(kind).some((p) => what.test(p.job.title.es)), `${kind} ${what}`);
  for (const p of at("corrientazo")) assert.equal(p.job.hours, "day", p.job.key); // it opens from 11:00 to 16:00
  for (const key of [...goods, "lunch-cashier", "cafe-cook", "cafe-waiter", "cafe-cashier", "bakery-waiter", "bakery-cashier"]) {
    const { tags } = JOBS.find((j) => j.key === key), own = [...STORIES, ...LIKES, ...WORRIES, ...WISHES].filter((l) => l.job?.some((t) => tags.includes(t) && t !== "work" && t !== "street"));
    assert.ok(own.length >= 2, `${key} has ${own.length} lines`);
  }
});

test("some have no job and look for one: more in the south, never both of a home, and nobody else changes", () => {
  const seekers = people.filter((p) => p.job.kind === "seeking"), about = { sancristobal: 45, centro: 38, restrepo: 30, chapinero: 12, chico: 12 };
  const lived = { sancristobal: 403, centro: 402, restrepo: 323, chapinero: 276, chico: 351 }; // who lived in each when counted
  const living = (key) => people.filter((p) => p.lives.key === key).length;
  for (const [key, counted] of Object.entries(about)) { const n = counted * living(key) / lived[key], here = seekers.filter((p) => p.lives.key === key).length; assert.ok(Math.abs(here - n) <= Math.max(5, n * 0.6), `${here} of ${n.toFixed(0)} in ${key}`); }
  const rate = (key) => seekers.filter((p) => p.lives.key === key).length / living(key);
  assert.ok(rate("sancristobal") > rate("chapinero") && rate("sancristobal") > rate("chico"));
  const grown = people.length / 1755;
  assert.ok(Math.abs(seekers.length - 143 * grown) <= 18 * grown, `${seekers.length} in all`);
  for (const p of seekers) assert.notEqual(byId.get(p.spouse)?.job.kind, "seeking", `both ${p.id} and ${p.spouse}`);
  // The same city where everybody has a job.
  const share = { ...SEEKING };
  for (const key in SEEKING) SEEKING[key] = 0;
  const busy = asked.map(whoIs);
  Object.assign(SEEKING, share);
  people.forEach((p, i) => {
    if (p.job.kind !== "seeking") return assert.deepEqual(p, busy[i]);
    const who = ({ job, reason, story, likes, worry, wish, speech, ...rest }) => ({ ...rest, form: speech.form });
    assert.deepEqual(who(p), who(busy[i]));
    assert.equal(p.job.trade.key, busy[i].job.key);
  });
  asked.forEach((q) => assert.equal(whoIs({ ...q, officer: true }).job.key, "police"));
  const own = [...STORIES, ...WORRIES, ...WISHES].filter((l) => l.job?.includes("seeking")), said = (p) => [p.story, p.worry, p.wish].map((t) => t.en);
  assert.ok(own.length >= 10 && own.length <= 12, `${own.length} lines`);
  assert.ok(seekers.filter((p) => said(p).some((t) => /CV|interview|first pay|start on Monday|phone|course|Mondays|bicycles|bring/.test(t))).length > seekers.length / 2);
});

test("described in both languages with what they are", () => {
  people.forEach((p, i) => {
    const { house } = asked[i], spouse = byId.get(p.spouse), where = places.whereIs(house.x, house.y);
    for (const lang of ["es", "en"]) {
      const { card, facts } = describe({ id: p.id, look: p.look }, { who: p, look: LOOKS[p.look], where, doing: "walking", memory: null, people: spouse ? [spouse] : [] }, lang);
      assert.ok(card.name === `${p.first} ${p.last.split(" ")[0]}` && card.hearts === 3 && facts.length <= 1400);
      for (const text of [p.job.title, p.story, p.lives.name]) assert.ok(facts.includes(text[lang].replace(/\.$/, "")), `${text[lang]}\n${facts}`);
      if (spouse) assert.ok(facts.includes(`${spouse.first} ${spouse.last}`), facts);
      if (p.pet) assert.ok(facts.includes(p.pet.name), facts); else assert.match(facts, /No tiene mascota|has no pet/);
      assert.doesNotMatch(facts, /undefined|null|\[object|[{}]/);
    }
  });
});

test("nobody works in a kind of shop their neighbourhood is said to have and has not", () => {
  const zones = {};
  for (const { type, x, y } of map.objects) if (HAS[type]) (zones[type] ??= new Set()).add(places.zoneAt(x + 16, y + 16).key);
  for (const kind of ["gasolinera", "cine", "drogueria", "panaderia", "corrientazo", "tienda", "banco", "taller", "court"]) for (const key of HAS[kind]) assert.ok(zones[kind].has(key), `HAS.${kind} says ${key}, the map does not`);
});
