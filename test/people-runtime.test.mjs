// people.mjs on the real city and homes, with stand-in citizens; and what fight.mjs and citizens.mjs tell and take.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCitizens, hash, KIND, sectorOf } from "../game/citizens.mjs";
import { DAY, yearDayOf } from "../game/calendar.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { neighbours, whoIs } from "../game/identity.mjs";
import { createMemory } from "../game/memory.mjs";
import { createMoney } from "../game/money.mjs";
import { hobbyOn } from "../game/needs.mjs";
import { createPeople } from "../game/people.mjs";
import { createPlaces } from "../game/places.mjs";
import { reserveOf } from "../game/trust.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const map = await loadMap(), settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { settled });
// Married, both of them in the streets (slots 0 and 1: the third of a block is only in the register).
const married = Number(Object.keys(settled.people).find((id) => id % 4 < 2 && settled.people[id][2] != null && settled.people[id][2] % 4 < 2));

function city(ids, { saved = {}, fails = {}, spared } = {}) {
  const home = places.homeOf(married);
  const list = ids.map((id, i) => ({ id, look: hash(1, id, 10) % 60, x: home.x + i * 20, y: home.y, pose: 0, sink: 0, move: 0, curb: -1, scared: 0 }));
  const drowned = [], pulled = [];
  const citizens = { get count() { return list.length; }, at: (i) => list[i], lookOf: (id) => hash(1, id, 10) % 60, drown: (id) => drowned.push(id), spare: (id) => pulled.push(id) };
  const store = { ...saved }, storage = { get: async (k) => { if (fails.get === true || fails.get === k) throw 1; return store[k] ?? null; }, set: async (k, v) => { if (fails.set) throw 1; store[k] = v; } };
  const clock = { ms: 5_000_000, weekdayName: () => "lunes", minuteOfDay: 600, partName: () => "de la mañana", text: () => "10:00 a. m." };
  const memory = createMemory({ storage, now: () => clock.ms });
  const people = createPeople({ places, memory, clock, citizens, storage, lang: "es", tenure: settled.tenure, spared });
  return { people, memory, clock, list, drowned, pulled, store, fails, turn: () => { for (let i = 0; i < ids.length; i++) people.update(); } };
}
// He talked with them on each of the days before this one: they know him.
function befriend(c, id, days = 1, memory = c.memory) {
  const at = c.clock.ms;
  for (let d = days; d > 0; d--) { c.clock.ms = at - d * DAY; memory.note(id, "talked"); }
  c.clock.ms = at;
}
const mate = settled.people[married][2], others = Object.keys(settled.people).map(Number).filter((id) => id !== married && id !== mate);

test("who somebody is: their home, their address and whom they married, the same every time", () => {
  const { people } = city([married]), p = people.who(married);
  assert.equal(p.spouse, mate);
  assert.deepEqual([people.kin(married, mate), people.kin(mate, married), people.kin(married, others[0]), people.kin(others[0], married)], [true, true, false, false]);
  assert.equal(p.lives.key, places.homeOf(married).zone);
  assert.ok(p.lives.address);
  assert.equal(people.who(married), p);
  assert.equal(people.glance(married), p);
  assert.deepEqual(people.glance(others[0]), people.who(others[0]));
  for (const id of others.slice(1, 80)) people.glance(id);
  assert.equal(people.who(married), p, "pushed out by some who were only looked at");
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
  assert.equal(people.manner(married), `sad ${people.mood(married)}`);
  assert.equal(people.mood(ids[9]), null);
});

test("their card says it, with how they feel", () => {
  const { people, list } = city([married]);
  assert.equal(people.card(others[0]), null);
  people.tell("hit", list[0]);
  const { card, mood } = people.card(married, true);
  assert.ok(card[0].startsWith(people.who(married).first));
  assert.equal(mood, limitOf(married, 1) === 100 ? "scared" : "angry");
  assert.match(card[1], /Brava?o? con Kino|miedo a Kino/);
});

test("who drowns is kept: their neighbours and their spouse hear of it, once, and they stay dead", async () => {
  const c = city([married, others[0]]);
  await c.people.load();
  c.people.tell("drowned", c.list[0]);
  c.people.tell("drowned", c.list[0]);
  for (const id of new Set([mate, ...neighbours(married)])) assert.deepEqual(c.memory.of(id).map((e) => [e.what, e.by, e.n]), [["neighbour_drowned", married, 1]], `${id}`);
  assert.deepEqual(c.drowned, [married]);
  assert.deepEqual(JSON.parse(c.store["ciudad.gone"]), [married]);
  const again = city([], { saved: c.store });
  await again.people.load();
  assert.deepEqual(again.drowned, [married]);
});

test("a spared person comes out of the water", async () => {
  const c = city([married, mate], { spared: (id) => id === married });
  let changed = 0;
  const writes = [];
  const people = createPeople({ places, memory: c.memory, clock: c.clock, storage: { get: async () => null, set: async (k) => writes.push(k) },
    citizens: { count: 2, at: (i) => c.list[i], lookOf: () => 0, drown: () => assert.fail("drowned"), spare: (id) => c.pulled.push(id) }, spared: (id) => id === married, days: { changed: () => changed++ } });
  await people.load();
  people.tell("drowned", c.list[0]);
  await people.save(true);
  assert.deepEqual([c.pulled, people.gone(married), changed, writes], [[married], false, 0, []]);
  for (const id of new Set([mate, ...neighbours(married)])) assert.deepEqual(c.memory.records(id), [], `${id}`);
});

test("an old save brings them back", async () => {
  const noted = city([]);
  await noted.memory.load();
  noted.memory.note(1, "neighbour_drowned", null, 2416);
  noted.memory.note(1, "neighbour_drowned", null, 500);
  noted.memory.note(2, "neighbour_drowned", null, 2416);
  await noted.memory.save(true);
  const saved = { "ciudad.gone": "[2416,500]", "ciudad.memory": noted.store["ciudad.memory"] };
  // memory read first, read last, and the drowned read only when they are first written.
  for (const order of ["memory first", "memory last", "read failed"]) {
    const c = city([], { saved, fails: { get: order === "read failed" }, spared: (id) => id === 2416 });
    if (order === "memory first") await c.memory.load();
    await c.people.load();
    if (order === "read failed") { c.fails.get = false; c.clock.ms += 6000; } else {
      await c.memory.load();
      assert.deepEqual([c.people.gone(2416), c.people.gone(500), c.drowned], [false, true, [500]], order);
    }
    await c.people.save();
    await c.memory.load();
    assert.deepEqual(JSON.parse(c.store["ciudad.gone"]), [500], order);
    assert.deepEqual([1, 2].map((id) => c.memory.records(id).map((e) => e.by)), [[500], []], order);
    await c.memory.save(true);
    assert.doesNotMatch(c.store["ciudad.memory"], /2416/, order);
  }
});

test("only the memory could not be read: the forgetting is tried again by itself", async () => {
  const noted = city([]);
  await noted.memory.load();
  noted.memory.note(1, "neighbour_drowned", null, 2416);
  noted.memory.note(1, "neighbour_drowned", null, 500);
  noted.memory.note(2, "hit", "x");
  await noted.memory.save(true);
  const old = noted.store["ciudad.memory"];
  const c = city([], { saved: { "ciudad.gone": "[2416,500]", "ciudad.memory": old }, fails: { get: "ciudad.memory" }, spared: (id) => id === 2416 });
  await Promise.all([c.memory.load(), c.people.load()]);
  await c.people.save();
  await c.memory.save(true);
  assert.deepEqual([c.store["ciudad.gone"], c.store["ciudad.memory"]], ["[500]", old]);
  c.fails.get = false;
  c.clock.ms += 6000;
  await c.memory.save();
  const again = createMemory({ storage: { get: async () => c.store["ciudad.memory"] }, now: () => c.clock.ms });
  await again.load();
  for (const m of [c.memory, again]) assert.deepEqual([1, 2].map((id) => m.records(id).map((e) => [e.what, e.by])), [[["neighbour_drowned", 500]], [["hit", "kino"]]]);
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
  assert.equal(c.people.card(married).mood, null, "a stranger's card has no birthday line");
  c.people.tell("hit", c.list[0]);
  const sore = c.people.card(married);
  assert.match(sore.card[1], /Kino/);
  assert.ok(["angry", "scared"].includes(sore.mood), sore.mood);
  befriend(c, married);
  const { card, mood } = c.people.card(married);
  assert.match(card[1], /cumple/i);
  assert.equal(mood, "happy");
});

const settle = () => new Promise((r) => setTimeout(r, 0));

test("a drowning that could not be written, or before the list was read, is written later", async () => {
  const gone = JSON.stringify([others[5]]);
  for (const fail of ["set", "get"]) {
    const c = city([married], { saved: { "ciudad.gone": gone }, fails: { [fail]: true } });
    await c.people.load();
    c.people.tell("drowned", c.list[0]);
    await settle();
    assert.equal(c.store["ciudad.gone"], gone, `${fail}: nothing written`);
    c.fails[fail] = false;
    c.clock.ms += 6000;
    await c.people.save();
    assert.deepEqual(JSON.parse(c.store["ciudad.gone"]).sort(), [married, others[5]].sort(), fail);
    assert.ok(c.drowned.includes(others[5]));
    assert.equal(c.people.save(), undefined, "nothing owed");
  }
});

test("widowed for good: the card says so when the memory of the drowning is gone", async () => {
  const c = city([married, mate]);
  await c.people.load();
  c.people.tell("drowned", c.list[0]);
  const memory = createMemory({ storage: { get: async () => null, set: async () => {} }, now: () => c.clock.ms });
  const fresh = createPeople({ places, memory, clock: c.clock,
    citizens: { count: 1, at: () => c.list[1], lookOf: (id) => hash(1, id, 10) % 60, drown() {} }, storage: { get: async () => c.store["ciudad.gone"], set: async () => {} }, lang: "es" });
  await fresh.load();
  befriend(c, mate, 6, memory);
  const card = fresh.card(mate).card.join(" | ");
  assert.match(card, /viud[ao]/);
  assert.doesNotMatch(card, /casad[ao]/);
});

test("who holds a drowning is the last to be forgotten", () => {
  const memory = createMemory({ storage: null, now: () => 0, max: 3 });
  memory.note(1, "neighbour_drowned", null, 9);
  for (let id = 2; id < 8; id++) memory.note(id, "bumped", null);
  assert.deepEqual([1, 5, 6, 7].map((id) => memory.records(id).length), [1, 0, 1, 1]);
});

test("run over by nobody: remembered without a word of Kino and without weight on him", async () => {
  const c = city([married, others[0]]);
  c.people.tell("run_over", c.list[0], null);
  assert.deepEqual(c.memory.of(married).map((e) => [e.what, e.by]), [["run_over", null]]);
  assert.deepEqual(c.memory.of(others[0]).map((e) => [e.what, e.by]), [["saw_run_over", null]]);
  assert.equal(c.memory.feels(married), 0);
  const card = c.people.card(married).card.join(" | ");
  assert.doesNotMatch(card, /Con Kino/);
  await c.memory.load();
  await c.memory.save(true);
  const again = createMemory({ storage: { get: async () => c.store["ciudad.memory"], set: async () => {} }, now: () => c.clock.ms });
  await again.load();
  assert.equal(again.records(married)[0].by, null, "not kept");
});

test("a witness remembers where it happened", () => {
  const c = city([married, others[0]]), [a, b] = c.list;
  // Two points within sight of each other that go by different names.
  const name = (x) => JSON.stringify(places.near(x, a.y, 1, 160)[0]?.name ?? places.whereIs(x, a.y)?.street ?? places.zoneAt(x, a.y)?.name);
  while (name(a.x) === name(a.x + 140)) a.x += 64;
  b.y = a.y;
  b.x = a.x + 140;
  c.people.tell("hit", a);
  assert.deepEqual(c.memory.of(others[0])[0].where, c.memory.of(married)[0].where);
});

test("who has nothing to feel is not looked up", () => {
  const c = city([married]);
  let asked = 0;
  const homeOf = places.homeOf, counted = { ...places, address: (h) => { asked++; return places.address(h); } };
  const people = createPeople({ places: counted, memory: c.memory, clock: c.clock, citizens: { count: 1, at: () => c.list[0], lookOf: () => 0 }, storage: null });
  people.update();
  assert.deepEqual([asked, homeOf === counted.homeOf], [0, true]);
});

test("the police know they are police", () => {
  const id = Number(Object.keys(settled.officers).find((n) => n % 4 < 2)), { people } = city([id]);
  assert.equal(people.who(id).job.key, "police");
});

test("sad also when fear or anger is what shows", () => {
  const c = city([married]);
  c.people.tell("hit", c.list[0]);
  c.turn();
  assert.match(c.people.manner(married), /^sad (scared|angry)$/);
  c.clock.ms += 9 * 60000; // nine game hours: the sadness is gone, the rest is not
  c.turn();
  assert.match(c.people.manner(married), /^(scared|angry)$/);
});

// Two sidewalks joined by a crosswalk six cells long, and somebody for Kino to stand in front of.
function crossingRun(manner, watch) {
  const cols = 18, rows = 12, kinds = new Uint8Array(cols * rows).fill(KIND.WALK), area = { x: 0, y: 0, w: cols * 32, h: rows * 32 };
  for (let r = 0; r < rows; r++) for (let c = 6; c < 12; c++) kinds[r * cols + c] = KIND.CROSS;
  const citizens = createCitizens({ cols, rows, kinds, manner: () => manner, perSector: 4 }), kind = (x, y) => kinds[Math.floor(y / 32) * cols + Math.floor(x / 32)];
  citizens.fill(area);
  const kino = { x: -999, y: -999, vx: 0, vy: 0, running: false };
  for (let t = 0; t < 120000; t += 20) {
    // Somebody on their way over: Kino stands where they are going.
    let p = null;
    for (let i = 0; i < citizens.count && !p; i++) { const q = citizens.at(i); if (q.move === 1 && (kind(q.x, q.y) === KIND.CROSS || kind(q.tx, q.ty) === KIND.CROSS)) p = q; }
    if (p) { kino.x = p.x + Math.sign(p.tx - p.x) * 30; kino.y = p.y; }
    const was = p && { x: p.x, tx: p.tx, ty: p.ty };
    citizens.update(20, kino, area, area);
    if (p) watch(p, was);
  }
}

test("over a crosswalk nobody turns back, stops to look or walks sadly", () => {
  for (const manner of ["sad", "sad scared", "sad angry", "scared", "angry"]) {
    let steps = 0;
    crossingRun(manner, (p, was) => {
      if (Math.abs(was.tx - was.x) < 2) return;
      steps++;
      const went = (p.x - was.x) * Math.sign(was.tx - was.x), full = Math.min(p.pace * 0.02, Math.abs(was.tx - was.x));
      assert.ok(went > full * 0.9, `${manner}: ${went} of ${full}`);
    });
    assert.ok(steps > 100, `${manner}: ${steps} steps watched`);
  }
});

test("who sees it: on their feet and on screen", () => {
  const c = city([married, others[0], others[1], others[2]]), [a, wet, off, near] = c.list;
  wet.sink = 0.5;
  const people = createPeople({ places, memory: c.memory, clock: c.clock, citizens: { count: 4, at: (i) => c.list[i], lookOf: () => 0 }, storage: null, seen: { x: a.x - 10, y: a.y - 10, w: 80, h: 20 } });
  off.y += 30;
  near.x = a.x + 5;
  people.saw("saw_fight", a.x, a.y, "kino", a.id);
  assert.deepEqual([wet, off, near].map((p) => c.memory.records(p.id).length), [0, 0, 1]);
});

test("at most 64 identities are kept; the drowned mourn nobody; others do not make them mind Kino", () => {
  const c = city([married, mate]), first = c.people.who(others[0]);
  for (const id of others.slice(1, 66)) c.people.who(id);
  assert.notEqual(c.people.who(others[0]), first);
  c.people.tell("drowned", c.list[1]);
  c.people.tell("drowned", c.list[0]);
  assert.equal(c.memory.records(mate).filter((e) => e.by === married).length, 0);
  const d = city([married]);
  d.memory.note(married, "hit", "x", others[0]);
  d.turn();
  assert.equal(d.people.manner(married), "sad");
});

// Kino and one of a field, for what the fight tells.
function brawl(limit, hitKino = () => true) {
  const area = { x: 0, y: 0, w: 768, h: 768 }, citizens = createCitizens({ cols: 24, rows: 24, kinds: new Uint8Array(576).fill(KIND.WALK) });
  citizens.fill(area);
  const told = [], fight = createFight({ citizens, hitKino, tell: (what, q, by) => told.push([what, q.id, by]) });
  let p = null;
  for (let i = 0; i < citizens.count && !p; i++) if (limitOf(citizens.at(i).id, 1) === limit) p = citizens.at(i);
  const kino = { x: p.x - 14, y: p.y, vx: 0, vy: 0, running: false, alive: true, dir: 2 };
  const run = (ms, cars) => { for (let t = 0; t < ms; t += 20) { citizens.update(20, kino, area, area); fight.update(20, kino, cars); } };
  return { citizens, fight, told, p, kino, run, said: () => told.filter((t) => t[1] === p.id).map((t) => t[0]) };
}

test("a bump, and a defeat without a flight of the one who was down, are told", () => {
  const a = brawl(100);
  a.kino.x = a.p.x - 10; a.kino.vx = 60;
  a.run(20);
  assert.deepEqual(a.said(), ["bumped"]);
  const b = brawl(0, () => false);
  for (let n = 0; n < 60 && b.p.pose !== 4; n++) { b.kino.x = b.p.x - 20; b.kino.y = b.p.y; b.fight.punch(); b.run(1200); }
  b.run(12000);
  assert.ok(b.said().includes("lost_to_kino"));
  assert.ok(!b.said().includes("ran_away"), "down, and told as running");
});

test("run over: nobody's doing, unless his blow or his chasing put them there", () => {
  const car = { placed: true, speed: 100, hx: 1, hy: 0, vehicle: { length: 48, width: 26, kind: "car" } };
  for (const [why, by] of [["calm", null], ["hit", "kino"], ["scared", "kino"]]) {
    const b = brawl(100, () => false);
    if (why === "hit") { b.fight.punch(); b.run(100); }
    if (why === "scared") b.citizens.flee(b.p, b.kino.x, b.kino.y, 4000);
    b.citizens.inStreet = (q) => q === b.p;
    b.run(20, [{ ...car, get x() { return b.p.x; }, get y() { return b.p.y; } }]);
    assert.deepEqual(b.told.find((t) => t[0] === "run_over"), ["run_over", b.p.id, by], why);
  }
});

test("scared once every few seconds, not of who is behind, and a hold forgets it", () => {
  const { citizens, p, kino, run } = field("scared");
  run(100);
  p.dir = 2; kino.x = p.x - 60; kino.y = p.y;
  citizens.update(20, kino, { x: 0, y: 0, w: 768, h: 768 }, { x: 0, y: 0, w: 768, h: 768 });
  assert.ok(!(p.wary > 0), "seen from behind");
  kino.x = p.x + 30;
  run(100);
  assert.ok(p.wary > 0);
  citizens.hold(p);
  assert.equal(p.wary, 0);
  citizens.release(p);
  kino.x = p.x + 20;
  run(100);
  assert.ok(!(p.wary > 0), "minded him again at once");
});

test("a brawl: who lost, who won, who saw it, and what they and theirs feel", () => {
  // Somebody married who stands and fights, against another who does.
  const brave = (id) => limitOf(id, 1) !== 100, loser = Number(Object.keys(settled.people).find((id) => brave(id) && settled.people[id][2] != null));
  const winner = others.find((id) => brave(id) && id !== loser && settled.people[loser][2] !== id), spouse = settled.people[loser][2], witness = others.find((id) => ![loser, winner, spouse].includes(id));
  const c = city([loser, winner, witness, spouse]), [a, b] = c.list, of = (id) => c.memory.of(id).map((e) => [e.what, e.by]);
  c.list[3].x += 900;
  c.people.tell("hit", a, winner);
  c.people.tell("lost_to_kino", a, winner);
  c.people.tell("beat_kino", b, loser);
  assert.deepEqual([of(loser), of(winner), of(witness), of(spouse)], [[["lost_to_kino", winner], ["hit", winner]], [["beat_kino", loser]], [["saw_fight", winner]], []]);
  assert.deepEqual([loser, winner, witness, spouse].map((id) => c.memory.feels(id)), [0, 0, 0, 0], "held against Kino");
  c.turn();
  assert.deepEqual([loser, winner, witness, spouse].map(c.people.mood), ["scared", "angry", null, "sad"]);
  assert.deepEqual([loser, winner].map(c.people.manner), ["sad", "sad"], "neither is about Kino");
  // Ready for a brawl is who shows it; for Kino, only who is angry with him.
  assert.deepEqual([loser, winner, witness].map((id) => [c.people.angry(id), c.people.angry(id, "kino")]), [[false, false], [true, false], [false, false]]);
  c.people.tell("hit", c.list[2]);
  c.turn();
  const fights = brave(witness);
  assert.deepEqual([c.people.angry(witness), c.people.angry(witness, "kino")], [fights, fights]);
  assert.match(c.people.card(winner).card.join(" "), new RegExp(c.people.who(loser).first), "the card does not say with whom");
});

test("the card in a brawl says with whom, though they had never met", () => {
  const c = city([married, others[0]]), [a, b] = c.list;
  const people = createPeople({ places, memory: c.memory, clock: c.clock, citizens: { count: 2, at: (i) => c.list[i], lookOf: () => 0 }, storage: null, lang: "es",
    brawls: { against: (id) => (id === a.id ? b.id : id === b.id ? a.id : -1) } });
  a.by = b.by = "brawl"; a.move = b.move = 4;
  for (const [p, q] of [[a, b], [b, a]]) assert.ok(people.card(p.id).card.join(" | ").includes(`Peleando con ${people.who(q.id).first}`), people.card(p.id).card.join(" | "));
  a.by = null; a.move = 1; a.after = 900;
  assert.match(people.card(a.id).card.join(" | "), /Persiguiendo a Kino/);
});

test("after many drownings the old ones give up their places like everybody else", () => {
  let ms = 0;
  const memory = createMemory({ storage: null, now: () => ms, max: 10 });
  for (let id = 0; id < 10; id++) memory.note(id, "neighbour_drowned", null, 100 + id);
  const kept = () => Array.from({ length: 5 }, (_, i) => memory.records(20 + i).length).reduce((a, b) => a + b);
  for (let id = 20; id < 25; id++) memory.note(id, "hit", null);
  assert.equal(kept(), 1, "while it is fresh, a drowning stays");
  ms = 3 * DAY;
  for (let id = 20; id < 25; id++) memory.note(id, "hit", null);
  assert.equal(kept(), 5);
});

test("nobody turns back into a cell somebody has taken", () => {
  const { citizens, p, kino, run } = field("scared"), all = { x: 0, y: 0, w: 768, h: 768 };
  for (let n = 0; n < 500 && p.move !== 1; n++) run(20);
  const q = citizens.at(1), { tx, ty } = p;
  citizens.hold(q);
  q.x = p.x; q.y = p.y;
  kino.x = p.x + Math.sign(tx - p.x) * 30; kino.y = p.y + Math.sign(ty - p.y) * 30;
  p.cool = 0;
  citizens.update(20, kino, all, all);
  assert.ok(p.wary > 0, "not scared");
  assert.deepEqual([p.move, p.tx, p.ty], [1, tx, ty]);
});

test("one who drowned while still in the streets is not placed again once they are gone", () => {
  const { citizens, p, kino } = field(null), id = p.id, all = { x: 0, y: 0, w: 768, h: 768 }, away = { x: 5000, y: 5000, w: 10, h: 10 };
  citizens.drown(id);
  citizens.update(20, kino, away, away);
  assert.equal(citizens.count, 0);
  citizens.fill(all);
  assert.ok(citizens.count > 0);
  for (let i = 0; i < citizens.count; i++) assert.notEqual(citizens.at(i).id, id);
});

test("a robbery: Kino takes all they carry once, they and those who see it remember, and it is kept", async () => {
  const c = city([married, others[0], others[1]]);
  await c.people.load();
  const [p, near, out] = c.list, { money } = c.people;
  near.x = p.x + 40;
  out.x = p.x + 60; out.pose = 4; out.energy = 0; // unconscious: sees nothing
  p.pose = 4; p.energy = 0;
  const carried = money.has(c.people.who(married));
  assert.ok(carried >= 500);
  assert.equal(c.people.rob(p), carried);
  assert.equal(c.people.rob(p), 0);
  assert.equal(money.wallet.balance, 20000 + carried);
  assert.deepEqual(c.memory.of(married).map((e) => [e.what, e.by, e.n]), [["robbed", "kino", 1]]);
  assert.deepEqual(c.memory.of(others[0]).map((e) => [e.what, e.by]), [["saw_robbery", married]]);
  assert.deepEqual(c.memory.of(others[1]), []);
  assert.doesNotMatch(c.people.card(married).card.join("\n"), /Le robaron/, "a stranger does not say it");
  befriend(c, married);
  assert.match(c.people.card(married).card.join("\n"), /Le robaron, anda sin un peso/);
  await c.people.save(true);
  await new Promise((r) => setTimeout(r, 5));
  const again = city([married], { saved: c.store });
  await again.people.load();
  assert.equal(again.people.money.wallet.balance, 20000 + carried);
  assert.equal(again.people.rob(again.list[0]), 0, "robbed again after loading");
});

test("the money knows their homes and who has drowned", async () => {
  const tenants = Object.keys(settled.tenure).map(Number).filter((id) => typeof settled.tenure[id] === "number");
  const c = city([married]), who = c.people.who, { money } = c.people;
  const rent = (homeOf, id) => createMoney({ storage: null, now: () => 0, tenure: settled.tenure, person: who, homeOf }).budget(who(id), c.clock.ms).rent;
  const sized = tenants.find((id) => rent(places.homeOf, id) !== rent(() => null, id));
  assert.ok(sized !== undefined, "no home whose size shows in the rent");
  assert.equal(money.budget(who(sized), c.clock.ms).rent, rent(places.homeOf, sized));
  const tenant = tenants[0], landlord = settled.tenure[tenant], d = city([landlord]);
  await d.people.load();
  assert.equal(d.people.money.landlordOf(d.people.who(tenant)), landlord);
  d.people.tell("drowned", d.list[0]);
  assert.notEqual(d.people.money.landlordOf(d.people.who(tenant)), landlord);
});

test("a dented car: its driver remembers it where it happened, though inside, and pays for the repair", async () => {
  const c = city([others[0]]), who = c.people.who(married);
  await c.people.load();
  const home = places.homeOf(married), before = c.people.money.savings(who);
  c.people.tell("car", { id: married, x: home.x, y: home.y }, "kino");
  assert.deepEqual(c.memory.of(married).map((e) => [e.what, e.by]), [["car", "kino"]]);
  assert.ok(c.memory.of(married)[0].where);
  c.people.repair(married);
  assert.ok(before - c.people.money.savings(who) >= 42000, "a repair at the prices of where they live");
  assert.equal(c.people.gone(married), false);
  c.people.tell("drowned", { id: married, x: home.x, y: home.y });
  assert.equal(c.people.gone(married), true);
});

test("what changes somebody's day is told at once, and read from what they remember", async () => {
  const told = [], c = city([married, others[0]]), days = { changed: (id, at) => told.push([id, at]), says: (id) => ({ es: `Va para la casa ${id}`, en: "x" }), liked: (id, day) => (day === 3 ? undefined : false) };
  const people = createPeople({ places, memory: c.memory, clock: c.clock, citizens: { count: 2, at: (i) => c.list[i], lookOf: (id) => hash(1, id, 10) % 60, drown() {} }, storage: { get: async () => null, set: async () => {} }, lang: "es", days });
  const [p, q] = c.list;
  people.tell("hit", p);
  assert.deepEqual([told, people.change(p.id)], [[], null]);
  people.tell("lost_to_kino", p);
  assert.deepEqual([told.pop(), people.change(p.id)], [[p.id, 5_000_000], { what: "hurt", at: 5_000_000 }]);
  c.clock.ms += 2000;
  c.memory.note(p.id, "robbed", null);
  assert.deepEqual(people.change(p.id), { what: "robbed", at: 5_002_000 });
  c.clock.ms += 3 * DAY;
  assert.equal(people.change(p.id), null, "days ago");
  people.tell("run_over", q, null);
  assert.equal(people.change(q.id).what, "hurt");
  befriend(c, q.id, 6);
  assert.match(people.card(q.id).card.join(" | "), new RegExp(`Va para la casa ${q.id}`));
  told.length = 0;
  people.tell("drowned", p);
  assert.deepEqual(told.map(([id]) => id), [married, mate]);
  assert.deepEqual([people.gone(married), people.gone(mate)], [true, false]);
  assert.equal(people.did(people.who(q.id), 4), null);
  assert.deepEqual(people.did(people.who(q.id), 3), hobbyOn(people.who(q.id), 3));
});

test("who knows whom: neighbours, who is married and who works at one place; nobody else", () => {
  const { people } = city([married]), crews = new Map();
  assert.deepEqual([people.knows(married, mate), people.knows(married, neighbours(married)[0])], [true, true]);
  for (const id of others) { const post = places.postOf(id); if (post) { const key = `${post.x} ${post.y} ${post.name.en}`; crews.set(key, [...(crews.get(key) ?? []), id]); } }
  const [a, b] = [...crews.values()].find((l) => l.length > 1 && !neighbours(l[0]).includes(l[1]) && !people.kin(l[0], l[1]));
  assert.equal(people.knows(a, b), true);
  const stranger = others.find((id) => id !== a && !neighbours(a).includes(id) && !people.kin(a, id) && places.postOf(id)?.name.en !== places.postOf(a).name.en);
  assert.equal(people.knows(a, stranger), false);
});

test("fetched by an ambulance: noted, off the street, some hours in hospital, over a reload and whatever comes next", async () => {
  const gone = [], told = [], c = city([married, others[0]]);
  const citizens = { count: 2, at: (i) => c.list[i], lookOf: (id) => hash(1, id, 10) % 60, drown() {}, dismiss: (p, ms) => gone.push([p.id, ms]) };
  const make = (memory) => createPeople({ places, memory, clock: c.clock, citizens, storage: { get: async () => null, set: async () => {} }, lang: "es", days: { changed: (id) => told.push(id), says: () => null, liked: () => false } });
  const people = make(c.memory), [p] = c.list, since = c.clock.ms;
  await c.memory.load();
  people.tell("run_over", p, null);
  told.length = 0;
  people.admit(p);
  const ward = people.change(married);
  assert.deepEqual([ward.what, ward.since], ["ward", since]);
  assert.ok(ward.at - since >= 180_000 && ward.at - since <= 360_000 && ward.at % 1000 === 0, `${ward.at - since}`);
  assert.deepEqual([told, gone], [[married], [[married, ward.at - since]]]);
  assert.equal(c.memory.of(married)[0].what, "hospital");
  assert.match(c.memory.of(married)[0].where.es, /Hospital Kino/);
  c.clock.ms += 5000;
  c.memory.note(married, "lost_to_kino", null); // whatever is noted of them while they are in
  assert.deepEqual(people.change(married), ward);
  await c.memory.save(true);
  const again = createMemory({ storage: { get: async () => c.store["ciudad.memory"], set: async () => {} }, now: () => c.clock.ms });
  await again.load();
  assert.deepEqual(make(again).change(married), ward, "after a reload");
  c.clock.ms = ward.at + 60_000;
  assert.deepEqual(people.change(married), ward, "home for the rest of the day");
  c.memory.note(married, "robbed", null);
  assert.equal(people.change(married).what, "robbed", "what comes after they are out");
  c.clock.ms += 3 * DAY;
  assert.equal(people.change(married), null);
});

test("the card goes up with the days he talks with them, and a blow does not take their name back", () => {
  const id = others.find((o) => { const who = city([married]).people.who(o); return reserveOf(who) === "usual" && who.job?.title; });
  const at = (days) => { const c = city([id]); befriend(c, id, days); return c; };
  const stranger = at(0), me = stranger.people.who(id), name = `${me.first} ${me.last}`;
  assert.doesNotMatch(stranger.people.card(id).card.join(" | "), new RegExp(me.first));
  assert.match(stranger.people.card(id).card[0], /^(Mujer|Hombre) de unos \d0 años$/);
  assert.ok(stranger.people.card(id, true).card[0].startsWith(name));
  for (const [days, word] of [[1, /Con Kino: conocid[ao]/], [2, /Con Kino: de confianza/], [4, /Con Kino: amig[ao]/]]) {
    const c = at(days), card = c.people.card(id).card;
    assert.ok(card[0].startsWith(name), card.join(" | "));
    assert.match(card.join(" | "), word);
    c.people.tell("hit", c.list[0]);
    assert.ok(c.people.card(id).card[0].startsWith(name), "a blow made him forget");
  }
  const c = at(0);
  assert.equal(c.people.facts(id, "es", 0).includes("Oficio"), false);
  assert.ok(c.people.facts(id, "es", 1).includes("Oficio"));
  assert.equal(c.people.facts(id, "es"), c.people.facts(id, "es", 3));
});
