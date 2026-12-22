// people.mjs on the real city and homes, with stand-in citizens; and what fight.mjs and citizens.mjs tell and take.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCitizens, hash, KIND, sectorOf } from "../game/citizens.mjs";
import { DAY, yearDayOf } from "../game/calendar.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { whoIs } from "../game/identity.mjs";
import { createMemory } from "../game/memory.mjs";
import { createPeople } from "../game/people.mjs";
import { createPlaces } from "../game/places.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const map = await loadMap(), settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { settled });
const married = Number(Object.keys(settled.people).find((id) => settled.people[id][2] != null));

function city(ids, { saved = {} } = {}) {
  const home = places.homeOf(married);
  const list = ids.map((id, i) => ({ id, look: hash(1, id, 10) % 60, x: home.x + i * 20, y: home.y, pose: 0, sink: 0, move: 0, curb: -1, scared: 0 }));
  const drowned = [];
  const citizens = { get count() { return list.length; }, at: (i) => list[i], lookOf: (id) => hash(1, id, 10) % 60, drown: (id) => drowned.push(id) };
  const store = { ...saved }, storage = { get: async (k) => store[k] ?? null, set: async (k, v) => { store[k] = v; } };
  const clock = { ms: 5_000_000, weekdayName: () => "lunes", minuteOfDay: 600, partName: () => "de la mañana", text: () => "10:00 a. m." };
  const memory = createMemory({ storage, now: () => clock.ms });
  const people = createPeople({ places, memory, clock, citizens, storage, lang: "es" });
  return { people, memory, clock, list, drowned, store, turn: () => { for (let i = 0; i < ids.length; i++) people.update(); } };
}
const mate = settled.people[married][2], others = Object.keys(settled.people).map(Number).filter((id) => id !== married && id !== mate);

test("who somebody is: their home, their address and whom they married, the same every time", () => {
  const { people } = city([married]), p = people.who(married);
  assert.equal(p.spouse, mate);
  assert.equal(p.lives.key, places.homeOf(married).zone);
  assert.ok(p.lives.address);
  assert.equal(people.who(married), p);
});

test("a blow: remembered once, with the name of the place, and seen by at most six near by", () => {
  const ids = [married, ...others.slice(0, 9)], { people, memory, list, turn } = city(ids);
  list[9].x += 400; // too far to see it
  people.tell("hit", list[0]);
  people.tell("hit", list[0]);
  const [mine] = memory.of(married);
  assert.deepEqual([memory.of(married).length, mine.what, mine.n], [1, "hit", 2]);
  assert.ok(mine.where, "no place");
  const saw = ids.filter((id) => memory.of(id).some((e) => e.what === "saw_fight"));
  assert.equal(saw.length, 6);
  assert.ok(!saw.includes(married) && !saw.includes(ids[9]));
  for (const id of saw) assert.equal(memory.of(id)[0].n, 1, "one fight, seen once");
  turn();
  assert.ok(["angry", "scared"].includes(people.mood(married)), "no sign over their head");
  assert.equal(people.manner(married), people.mood(married));
  assert.equal(people.mood(ids[9]), null);
});

test("their card says it, with how they feel", () => {
  const { people, list } = city([married]);
  assert.equal(people.card(others[0]), null);
  people.tell("hit", list[0]);
  const { card, mood } = people.card(married);
  assert.ok(card[0].startsWith(people.who(married).first));
  assert.equal(mood, limitOf(married, 1) === 100 ? "scared" : "angry");
  assert.match(card[1], /Brava?o? con Kino|miedo a Kino/);
});

test("who drowns is kept: their neighbours and their spouse hear of it, once, and they stay dead", async () => {
  const c = city([married, others[0]]);
  await c.people.load();
  c.people.tell("drowned", c.list[0]);
  c.people.tell("drowned", c.list[0]);
  const { sx, sy, slot } = sectorOf(married), neighbour = (sy * 64 + sx) * 4 + (1 - slot);
  for (const id of new Set([mate, neighbour])) assert.deepEqual(c.memory.of(id).map((e) => [e.what, e.by, e.n]), [["neighbour_drowned", married, 1]], `${id}`);
  assert.deepEqual(c.drowned, [married]);
  assert.deepEqual(JSON.parse(c.store["ciudad.gone"]), [married]);
  const again = city([], { saved: c.store });
  await again.people.load();
  assert.deepEqual(again.drowned, [married]);
});

test("a read that fails writes nothing over the drowned", async () => {
  const c = city([married]);
  let wrote = false;
  const people = createPeople({ places, memory: c.memory, clock: c.clock, citizens: { count: 0, drown: () => {}, lookOf: () => 0 }, storage: { get: async () => { throw 1; }, set: async () => { wrote = true; } } });
  await people.load();
  people.tell("drowned", c.list[0]);
  assert.equal(wrote, false);
});

// A field of sidewalk, and somebody in the middle of it.
function field(manner) {
  const cols = 24, kinds = new Uint8Array(cols * cols).fill(KIND.WALK), area = { x: 0, y: 0, w: cols * 32, h: cols * 32 };
  const citizens = createCitizens({ cols, rows: cols, kinds, manner: () => manner });
  citizens.fill(area);
  const p = citizens.at(0), kino = { x: -999, y: -999, vx: 0, vy: 0, running: false };
  const run = (ms) => { for (let t = 0; t < ms; t += 20) citizens.update(20, kino, area, area); };
  return { citizens, p, kino, run };
}
const walked = (manner) => {
  const { citizens, kino, area = { x: 0, y: 0, w: 768, h: 768 } } = field(manner);
  let sum = 0;
  const last = new Map();
  for (let t = 0; t < 20000; t += 20) {
    citizens.update(20, kino, area, area);
    for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i), q = last.get(p); if (q) sum += Math.hypot(p.x - q[0], p.y - q[1]); last.set(p, [p.x, p.y]); }
  }
  return sum;
};

test("sad: slower, and more time standing", () => {
  const sad = walked("sad"), calm = walked(null);
  assert.ok(sad < calm * 0.75, `${sad} of ${calm}`);
});

test("scared of Kino: walks away from him, without running; angry: stops to look at him", () => {
  for (const manner of ["scared", "angry"]) {
    const { p, kino, run } = field(manner);
    run(100);
    const x = p.x, y = p.y;
    kino.x = x + 30; kino.y = y;
    if (manner === "scared") {
      p.dir = 2; // facing him
      run(2400);
      const d = Math.hypot(p.x - kino.x, p.y - kino.y);
      assert.ok(d > 60 && d < 30 + 2.4 * 55, `${d}`);
    } else {
      run(1000);
      assert.deepEqual([p.x, p.y, p.dir], [x, y, 2]);
    }
  }
});

test("the drowned are never placed again", () => {
  const { citizens, kino, p } = field(null), id = p.id, area = { x: 0, y: 0, w: 768, h: 768 };
  const fresh = createCitizens({ cols: 24, rows: 24, kinds: new Uint8Array(576).fill(KIND.WALK) });
  fresh.drown(id);
  fresh.fill(area);
  assert.ok(fresh.count > 0);
  for (let i = 0; i < fresh.count; i++) assert.notEqual(fresh.at(i).id, id);
  assert.equal(citizens.lookOf(id), p.look);
});

test("the fight tells what happens to whom, once", () => {
  const area = { x: 0, y: 0, w: 768, h: 768 };
  const citizens = createCitizens({ cols: 24, rows: 24, kinds: new Uint8Array(576).fill(KIND.WALK) });
  citizens.fill(area);
  const told = [], fight = createFight({ citizens, hitKino: () => true, tell: (what, q) => told.push([what, q.id]) });
  let p = null;
  for (let i = 0; i < citizens.count && !p; i++) if (limitOf(citizens.at(i).id, 1) === 100) p = citizens.at(i);
  const kino = { x: 0, y: 0, vx: 0, vy: 0, running: false, alive: true, dir: 2 };
  const run = (ms) => { for (let t = 0; t < ms; t += 20) { citizens.update(20, kino, area, area); fight.update(20, kino); } };
  citizens.hold(p);
  kino.x = p.x - 20; kino.y = p.y;
  fight.punch();
  run(1000);
  assert.deepEqual(told, [["hit", p.id], ["ran_away", p.id]]);
});

test("put together as identity wants it: where they live, where they are seen, whom they married", () => {
  const { people } = city([married]), house = places.homeOf(married), { sx, sy } = sectorOf(married), look = (id) => hash(1, id, 10) % 60;
  assert.deepEqual(people.who(married), whoIs({ id: married, look: look(married), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256),
    house, address: places.address(house), mate: { id: mate, look: look(mate) } }));
});

test("on their birthday they are happy, and their spouse too, with nothing remembered", () => {
  const c = city([married, mate]);
  c.clock.ms = yearDayOf(married) * DAY + DAY / 2;
  c.turn();
  assert.deepEqual([c.people.mood(married), c.people.mood(mate), c.people.manner(married)], ["happy", "happy", null]);
  const { card, mood } = c.people.card(married);
  assert.match(card[1], /cumple/i);
  assert.equal(mood, "happy");
});
