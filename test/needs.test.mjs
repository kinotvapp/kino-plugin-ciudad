import test from "node:test";
import assert from "node:assert/strict";
import { HOBBIES, createBody, cheer, hobbyOn, hunger, likesOf, mealsOf, sayCheer, sayHunger, sayLikes, strength } from "../game/needs.mjs";
import { PRICES, isOpen, priceOf } from "../game/prices.mjs";

const HOUR = 60000, DAY = 1440000;
const BARRIOS = ["Restrepo", "Chapinero", "Chicó", "San Cristóbal", "Centro"];
const SHIFTS = { morning: [360, 840], day: [480, 1020], afternoon: [840, 1140], evening: [1110, 1410], night: [1320, 1800] };
const jobOf = (kind, hours, id) => ({ kind, hours: hours ?? (kind === "work" || kind === "study" ? Object.keys(SHIFTS)[id % 5] : "none") });
const who = (id, o = {}) => ({
  id, sex: id % 2 ? "f" : "m", age: o.age ?? 18 + (id * 7) % 60, spouse: o.spouse ?? null, pet: o.pet ?? null, traits: o.traits ?? [],
  lives: { stratum: o.stratum ?? 1 + id % 6, name: { es: o.barrio ?? BARRIOS[id % 5], en: "" } }, job: jobOf(o.kind ?? ["work", "study", "retired", "home"][id % 4], o.hours, id),
});
const many = Array.from({ length: 2000 }, (_, id) => who(id, id % 3 ? {} : { pet: { kind: "dog" } }));
const keys = (l) => [l.weekend, ...l.weekdays];
const gymmer = (o) => many.map((p) => who(p.id, o)).find((p) => likesOf(p).weekdays.includes("gym"));
const clock = (day, h, m = 0) => day * DAY + (h * 60 + m) * 1000;

test("the hobbies: both languages, priced from the list, open in their hours", () => {
  assert.ok(HOBBIES.length >= 16);
  assert.equal(new Set(HOBBIES.map((h) => h.key)).size, HOBBIES.length);
  for (const h of HOBBIES) {
    assert.ok(h.es && h.en && h.done.es && h.done.en && h.place && h.lift >= 1 && h.lift <= 3, h.key);
    assert.equal(h.cost, priceOf(h.place, h.thing), h.key);
    for (let m = h.hours[0]; m < h.hours[1]; m += 30) assert.ok(isOpen(h.place, h.thing, m), `${h.key} at ${m}`);
  }
  assert.equal(HOBBIES.find((h) => h.key === "cinema").cost, 15000);
});

test("three different likes, stable, no hobby over about 15 %, about 15 % at the gym", () => {
  const share = {};
  for (const p of many) {
    const l = likesOf(p);
    assert.equal(new Set(keys(l)).size, 3);
    assert.deepEqual(likesOf(p), l);
    for (const k of keys(l)) share[k] = (share[k] ?? 0) + 1 / many.length;
  }
  assert.ok(Math.max(...Object.values(share)) < 0.19, JSON.stringify(share));
  assert.equal(Object.keys(share).length, HOBBIES.length);
  assert.ok(share.gym > 0.12 && share.gym < 0.18, String(share.gym));
});

test("only who has a dog walks one; ages are respected", () => {
  for (const p of many) if (p.pet === null) assert.ok(!keys(likesOf(p)).includes("dog"));
  for (const p of many) if (p.age > 60) assert.ok(!keys(likesOf(p)).includes("football") && !keys(likesOf(p)).includes("gym"), String(p.age));
});

test("spouses share the weekend one two times in three, and its day", () => {
  let same = 0;
  for (let id = 0; id < 3000; id += 2) {
    const a = who(id, { spouse: id + 1, stratum: 3, age: 30 }), b = who(id + 1, { spouse: id, stratum: 3, age: 62 });
    if (likesOf(a).weekend !== likesOf(b).weekend) continue;
    same++;
    for (const day of [5, 6]) assert.equal(hobbyOn(a, day)?.key === likesOf(a).weekend, hobbyOn(b, day)?.key === likesOf(b).weekend);
  }
  assert.ok(same / 1500 > 0.62 && same / 1500 < 0.75, String(same / 1500));
});

test("each weekday one twice a week, the weekend one once", () => {
  for (const p of many.slice(0, 200)) {
    const l = likesOf(p), week = Array.from({ length: 7 }, (_, d) => hobbyOn(p, d + 7)?.key);
    for (const k of l.weekdays) assert.equal(week.slice(0, 5).filter((x) => x === k).length, 2);
    assert.equal(week.slice(5).filter((x) => x === l.weekend).length, 1);
    assert.equal(week.filter(Boolean).length, 5);
  }
});

test("meals: at home or bought where it is open, at their neighbourhood's price", () => {
  for (const p of many.slice(0, 300)) for (let day = 0; day < 30; day++) {
    const meals = mealsOf(p, day);
    assert.deepEqual(Object.keys(meals), ["breakfast", "lunch", "supper"]);
    for (const m of Object.values(meals)) {
      if (m.place === "home") { assert.deepEqual([m.thing, m.price], [null, 0]); continue; }
      assert.ok(PRICES[m.place][m.thing] > 0);
      assert.equal(m.price, priceOf(m.place, m.thing, p.lives.name.es));
      assert.ok(isOpen(m.place, m.thing, (m.at % DAY) / 1000), `${m.place} ${m.thing} ${(m.at % DAY) / 1000}`);
    }
  }
});

test("lunch out on working days for many, less at the end of the month and at weekends", () => {
  const out = (days) => {
    let n = 0, all = 0;
    for (const p of many.filter((p) => p.job.kind === "work")) for (const d of days) { all++; n += mealsOf(p, d).lunch.place !== "home"; }
    return n / all;
  };
  const first = out([0, 1, 2, 3, 4]), end = out([28, 24, 25, 29, 53]), weekend = out([5, 6, 12, 13]);
  assert.ok(first > 0.45, String(first));
  assert.ok(end < first * 0.65, String(end));
  assert.ok(weekend < 0.35, String(weekend));
});

test("hunger rises over six hours awake, is 0 after a meal and does not rise asleep", () => {
  const p = who(4), { breakfast, lunch, supper } = mealsOf(p, 8);
  assert.equal(hunger(p, breakfast.at), 0);
  assert.equal(hunger(p, breakfast.at + 3 * HOUR), 0.5);
  assert.equal(hunger(p, lunch.at), 0);
  assert.equal(hunger(p, supper.at), 0);
  assert.equal(hunger(p, clock(9, 2)), hunger(p, clock(9, 4)));
  assert.ok(hunger(p, clock(9, 4)) < 0.8);
});

test("who cannot pay misses the bought meals until they eat at home", () => {
  const p = many.find((p) => { const m = mealsOf(p, 1); return m.breakfast.place === "home" && m.lunch.place !== "home" && m.supper.place === "home"; });
  const { breakfast, lunch, supper } = mealsOf(p, 1);
  for (const missed of [true, () => true, (meal) => meal.at >= lunch.at]) {
    assert.equal(hunger(p, breakfast.at + 6 * HOUR, { missed }), 1);
    assert.ok(hunger(p, lunch.at + HOUR, { missed }) > 0.8);
    assert.equal(hunger(p, supper.at, { missed }), 0);
  }
  assert.ok(hunger(p, lunch.at + HOUR, { missed: false }) < 0.2);
  assert.equal(sayHunger(p, breakfast.at + 7 * HOUR, { missed: true }).es, "Tiene hambre: no ha almorzado");
  assert.equal(sayHunger(p, breakfast.at + 7 * HOUR, { missed: true }).en, "Hungry: no lunch yet");
  assert.equal(sayHunger(p, breakfast.at + HOUR), null);
});

test("strength: 1 for most, 0.9 over 55, the gym regulars 1.25 to 1.4, hunger up to 0.35 off", () => {
  const plain = many.find((p) => p.age < 50 && !keys(likesOf(p)).includes("gym"));
  const old = who(plain.id, { age: 70 });
  const fed = (p, day = 8) => mealsOf(p, day).lunch.at;
  assert.equal(strength(plain, fed(plain)), 1);
  assert.equal(strength(old, fed(old)), 0.9);
  const g = gymmer({ age: 30 }), s = strength(g, fed(g, 11));
  assert.ok(s >= 1.25 && s <= 1.4, String(s));
  for (let day = 7; day < 21; day++) assert.equal(strength(g, fed(g, day)), s, `day ${day}`);
  const home = many.find((p) => p.age < 50 && !keys(likesOf(p)).includes("gym") && mealsOf(p, 8).breakfast.place === "home" && mealsOf(p, 8).lunch.place !== "home" && mealsOf(p, 8).supper.place !== "home");
  const b = mealsOf(home, 8).breakfast.at;
  assert.equal(strength(home, b + 7 * HOUR, { missed: true }), 1); // a late meal is no weakness
  assert.equal(strength(home, b + 9 * HOUR, { missed: true }), 0.83);
  assert.equal(strength(home, b + 10.5 * HOUR, { missed: () => true }), 0.65);
  assert.equal(strength(who(home.id, { age: 70 }), b + 10.5 * HOUR, { missed: true }), 0.6);
});

test("cheer: what they did, for 8 game hours", () => {
  const p = gymmer({ age: 30 });
  const day = [7, 8, 9, 10, 11].find((d) => hobbyOn(p, d)?.key === "gym"), { to } = hobbyOn(p, day);
  assert.deepEqual(cheer(p, to), { key: "gym", since: to });
  assert.deepEqual(cheer(p, to + 8 * HOUR - 1), { key: "gym", since: to });
  assert.notEqual(cheer(p, to - 1)?.since, to);
  assert.notEqual(cheer(p, to + 8 * HOUR)?.since, to);
  assert.deepEqual(sayCheer(p, to), { es: "Viene del gimnasio", en: "Just back from the gym" });
});

test("what they like, in words", () => {
  for (const p of many.slice(0, 300)) {
    const { es, en } = sayLikes(p);
    assert.match(es, /^Le gusta .+ [ye] .+ entre semana, [ye] .+ los (sábados|domingos)$/);
    assert.match(en, /^Likes .+ and .+ on weekdays, and .+ on (Saturdays|Sundays)$/);
    assert.ok(!/[{|}]/.test(es + en), es);
  }
  for (const [sex, friend] of [["f", "una amiga"], ["m", "un amigo"]]) {
    const p = many.find((p) => p.sex === sex && keys(likesOf(p)).includes("coffee"));
    assert.ok(sayLikes(p).es.includes(`echar un tinto con ${friend}`), sayLikes(p).es);
  }
});

function body(disk = new Map(), ms = clock(0, 7)) {
  const writes = [], t = { ms, broken: false };
  const storage = {
    get: async (k) => { if (t.broken) throw new Error("no disk"); return disk.get(k) ?? null; },
    set: async (k, v) => { writes.push(v); disk.set(k, v); },
  };
  return { b: createBody({ storage, now: () => t.ms }), t, writes, disk };
}

test("Kino: hungry in six hours, a bite fills a third, a lunch all", async () => {
  const { b, t } = body();
  await b.load();
  assert.deepEqual([b.hunger, b.strength], [0, 1]);
  t.ms += 3 * HOUR;
  assert.equal(b.hunger, 0.5);
  t.ms += 9 * HOUR;
  assert.deepEqual([b.hunger, b.strength], [1, 0.7]);
  assert.equal(b.eat("empanada"), true);
  assert.ok(Math.abs(b.hunger - 2 / 3) < 1e-9);
  assert.equal(b.strength, 1);
  assert.equal(b.eat("almuerzo"), true);
  assert.equal(b.hunger, 0);
  for (const thing of ["boleta", "mercado", undefined, "toString"]) assert.equal(b.eat(thing), false, String(thing));
});

test("Kino: each day of gym of the last three adds a tenth, one a day", async () => {
  const { b, t } = body();
  await b.load();
  for (const [day, want] of [[0, 1.1], [1, 1.2], [2, 1.3], [3, 1.3]]) {
    t.ms = clock(day, 8);
    b.eat("desayuno"); b.train(); b.train();
    assert.equal(b.strength, want, `day ${day}`);
  }
  t.ms = clock(5, 8); b.eat("desayuno");
  assert.equal(b.strength, 1.1);
  t.ms = clock(6, 8); b.eat("desayuno");
  assert.equal(b.strength, 1);
});

test("Kino: what he did cheers him for 8 hours", async () => {
  const { b, t } = body();
  await b.load();
  assert.equal(b.cheer, null);
  b.read();
  assert.deepEqual(b.cheer, { key: "library", since: clock(0, 7) });
  t.ms += HOUR; b.train();
  assert.deepEqual(b.cheer, { key: "gym", since: clock(0, 8) });
  t.ms += 8 * HOUR;
  assert.equal(b.cheer, null);
});

test("Kino: saved and loaded; a failed read writes nothing and is tried again; broken data starts over", async () => {
  const a = body();
  await a.b.load();
  await a.b.save(true);
  a.t.ms += 6 * HOUR; a.b.eat("pan"); a.b.train();
  await a.b.save(true);
  assert.equal(a.writes.length, 2);
  assert.equal(a.b.save(true), undefined);
  const b = body(a.disk, a.t.ms);
  b.t.broken = true;
  await b.b.load();
  b.b.read();
  await b.b.save(true);
  assert.equal(b.writes.length, 0);
  b.t.broken = false; b.t.ms += 10000;
  await b.b.save();
  assert.ok(Math.abs(b.b.hunger - (2 / 3 + 10 / 360)) < 1e-9, String(b.b.hunger));
  assert.equal(b.b.strength, 1.1);
  assert.equal(JSON.parse(b.writes[0]).gym.length, 1);
  for (const text of ["{", "null", '{"v":2}', '{"v":1,"h":7,"at":0,"gym":[]}', '{"v":1,"h":"1","at":0}']) {
    const c = body(new Map([["ciudad.body", text]]));
    await c.b.load();
    assert.equal(c.b.hunger, 0, text);
  }
});

test("no sentence says \"y i\"", () => {
  let e = 0;
  for (const p of many) { const { es } = sayLikes(p); assert.ok(!/ y h?i(?![ae])/.test(es), es); e += / e ir /.test(es); }
  assert.ok(e > 100, String(e));
});

test("hunger names only a meal that was due and missed", () => {
  const p = many.find((p) => { const m = mealsOf(p, 1); return m.breakfast.place === "home" && m.lunch.place === "home" && m.supper.place !== "home"; });
  const { lunch, supper } = mealsOf(p, 1);
  assert.deepEqual(sayHunger(p, supper.at - 1, { missed: true }), { es: "Tiene hambre", en: "Hungry" });
  assert.deepEqual(sayHunger(p, lunch.at + 5 * HOUR), { es: "Tiene hambre", en: "Hungry" });
  assert.equal(sayHunger(p, supper.at + HOUR, { missed: true }).es, "Tiene hambre: no ha cenado");
});

test("nobody goes to a hobby during their shift", () => {
  for (const p of many) {
    const shift = SHIFTS[p.job.hours];
    for (let day = 7; day < 14; day++) {
      const h = hobbyOn(p, day);
      if (!h) continue;
      const from = (h.from - day * DAY) / 1000, to = (h.to - day * DAY) / 1000, o = HOBBIES.find((x) => x.key === h.key);
      assert.ok(from >= o.hours[0] && to <= o.hours[1], `${h.key} at ${from}`);
      if (shift && day % 7 < 5) for (const [a, b] of [shift, [shift[0] - 1440, shift[1] - 1440]]) assert.ok(to <= a || from >= b, `${p.job.hours} ${h.key} at ${from}`);
      if (h.key === "cinema") assert.ok([900, 1080, 1260].includes(from), String(from));
    }
  }
  for (const p of many.filter((p) => p.job.hours === "day")) for (const k of likesOf(p).weekdays) assert.ok(!["museum", "market"].includes(k), k);
});

test("coffee is at the bakery", () => {
  const c = HOBBIES.find((h) => h.key === "coffee");
  assert.deepEqual([c.place, c.thing, c.cost], ["panaderia", "tinto", 1800]);
});

test("only the gym of the week days makes a regular", () => {
  const p = many.filter((p) => p.age < 50).find((p) => likesOf(p).weekend === "gym");
  for (let day = 7; day < 21; day++) assert.ok(strength(p, mealsOf(p, day).lunch.at) <= 1, `day ${day}`);
});

test("Kino: a clock set back does not freeze him", async () => {
  const saved = JSON.stringify({ v: 1, h: 0.5, at: clock(40, 8), gym: [39, 40], trained: clock(40, 8), studied: clock(40, 8) });
  const { b, t } = body(new Map([["ciudad.body", saved]]), clock(2, 8));
  await b.load();
  assert.deepEqual([b.hunger, b.strength, b.cheer], [0.5, 1, null]);
  t.ms += 3 * HOUR;
  assert.equal(b.hunger, 1);
  t.ms = clock(40, 8);
  assert.equal(b.cheer, null);
  assert.ok(b.strength <= 1);
});

test("somebody looking for work has no shift: hobbies and meals as at home", () => {
  for (let id = 0; id < 300; id++) {
    const a = who(id, { kind: "seeking", age: 30 }), b = who(id, { kind: "home", age: 30 });
    for (let day = 0; day < 14; day++) {
      assert.deepEqual(hobbyOn(a, day), hobbyOn(b, day));
      assert.deepEqual(mealsOf(a, day), mealsOf(b, day));
    }
  }
});

test("likes are remembered for the same person object", () => {
  const p = who(5);
  assert.equal(likesOf(p), likesOf(p));
});

test("cheer and strength go by what was really done, when somebody knows", () => {
  const p = who(5), day = 8, to = day * 24 * HOUR + 15 * HOUR, did = (_, d) => d === day ? { key: "gym", from: to - HOUR, to } : null;
  assert.deepEqual(cheer(p, to + HOUR, { did }), { key: "gym", since: to });
  assert.equal(cheer(p, to + HOUR, { did: () => null }), null);
  const g = gymmer({ age: 30 }), ms = mealsOf(g, 11).lunch.at;
  assert.ok(strength(g, ms) > 1.2);
  assert.equal(strength(g, ms, { did: () => null }), 1);
});
