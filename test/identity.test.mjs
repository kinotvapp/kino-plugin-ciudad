import test from "node:test";
import assert from "node:assert/strict";
import { hash } from "../game/citizens.mjs";
import { limitOf } from "../game/fight.mjs";
import { LOOKS } from "../game/looks.mjs";
import * as data from "../game/identity-data.mjs";
import { couple, neighbours, personId, sectorOf, whoIs, PER_SECTOR } from "../game/identity.mjs";

const { ZONES, JOBS, KINDS } = data;
const lookOf = (id) => hash(1, id, 10) % 60; // as citizens.mjs
const zone = (key) => ZONES.find((z) => z.key === key);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}`);

// A city of 21x21 sectors, four people in each: two by two they are married when they may be, and 30 % of the homes are in
// another neighbourhood than the one their people are seen in.
const asked = [], people = [];
for (let sy = 0; sy < 21; sy++) for (let sx = 0; sx < 21; sx++) for (const slots of [[0, 1], [2, 3]]) {
  const pair = slots.map((slot) => personId(sx, sy, slot)).map((id) => ({ id, look: lookOf(id) })), at = (sx + sy) % ZONES.length;
  for (const residents of couple(...pair) ? [pair] : pair.map((p) => [p])) {
    const visitor = hash(9, residents[0].id, 0) % 100 < 30, lives = ZONES[(at + (visitor ? 1 + hash(9, residents[0].id, 1) % (ZONES.length - 1) : 0)) % ZONES.length];
    const address = { text: { es: `la casa ${asked.length}`, en: `house ${asked.length}` }, plate: null };
    residents.forEach((p, i) => {
      const mate = residents[1 - i] ?? null;
      asked.push({ ...p, home: ZONES[at], address, mate, house: { index: asked.length - i, zone: lives.key, visitor, spouse: mate?.id ?? null } });
    });
  }
}
for (const q of asked) people.push(whoIs(q));
const byId = new Map(people.map((p) => [p.id, p])), married = people.filter((p) => p.civil === "married"), single = people.filter((p) => p.civil === "single");

// The template of a line as an expression of everything it can become.
const plain = (t) => t.replace(/[.*+?^$()[\]\\|]/g, "\\$&");
const slot = (s) => s.includes("|") ? `(?:${s.slice(1, -1).replace(/^\w+:/, "").split("|").map(plain).join("|")})` : ".+";
const matcher = (s) => new RegExp(`^${s.split(/(\{[^}]*\})/).map((part, i) => i % 2 ? slot(part) : plain(part)).join("")}$`);
const jobMatchers = JOBS.map((j) => [j, matcher(j.es)]);
const jobsOf = (p) => jobMatchers.filter(([, m]) => m.test(p.job.title.es)).map(([j]) => j);
const isA = (p, tag) => jobsOf(p).some((j) => j.tags.includes(tag));

test("what each look wears follows the order of make_citizens.py", () => {
  assert.equal(LOOKS.length, 60);
  const colours = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "white"];
  LOOKS.forEach((l, i) => {
    assert.equal(l.outfit, ["pants", "dress", "skirt", "shorts"][i % 4]);
    assert.equal(l.head, ["short", "long", "curly", "cap"][(i >> 2) % 4]);
    assert.equal(l.sex, l.outfit === "dress" || l.outfit === "skirt" || l.head === "long" ? "f" : "m");
    assert.ok(["very light", "light", "tan", "brown", "dark brown", "black"].includes(l.skin) && colours.includes(l.top));
    assert.ok(["navy", "charcoal", "brown", "khaki", "wine", "olive"].includes(l.bottom));
    assert.ok(l.head === "cap" ? colours.includes(l.cap) && !("hair" in l) : ["black", "dark brown", "brown", "blond", "red", "grey"].includes(l.hair) && !("cap" in l));
  });
});

test("they are who they look like, and the same whenever they are asked", () => {
  people.forEach((p, i) => {
    const l = LOOKS[p.look], [from, to] = l.hair === "grey" ? [60, 82] : l.head === "cap" ? [18, 45] : [18, 59];
    assert.equal(p.sex, l.sex);
    assert.ok(p.age >= from && p.age <= to, `look ${p.look} is ${p.age}`);
    assert.ok(data.FIRST[p.sex].some(([, names]) => names.includes(p.first)));
    if (i % 7 === 0) assert.deepEqual(whoIs(asked[i]), p);
  });
});

test("the married tell the same from both sides; the single live alone", () => {
  const children = (p) => p.family.es.split("; ").filter((s) => /^(un|una|dos|tres) /.test(s));
  const years = (p) => p.family.en.match(/married for (a year|\d+ years)/)?.[1];
  for (const p of married) {
    const s = byId.get(p.spouse);
    assert.ok(s && s !== p && s.spouse === p.id && s.civil === "married");
    assert.deepEqual(p.lives.with, [s.id]);
    assert.deepEqual({ ...p.lives, with: 0 }, { ...s.lives, with: 0 });
    assert.ok(Math.abs(p.age - s.age) <= 12 && p.age >= 22, `${p.age} and ${s.age}`);
    assert.ok(p.family.es.startsWith(`su ${s.sex === "f" ? "esposa" : "esposo"} ${s.first}, `), p.family.es);
    assert.ok(years(p) && years(p) === years(s));
    assert.deepEqual(children(p), children(s));
  }
  for (const p of single) {
    assert.deepEqual([p.spouse, p.lives.with], [null, []]);
    assert.doesNotMatch(`${p.family.es} ${p.family.en}`, /espos|husband|wife|married|casad|viven? con|lives? with|en la casa|at home/);
  }
  assert.ok(single.some((p) => /viud/.test(p.family.es)) && single.some((p) => /separad/.test(p.family.es)));
});

test("couple(): the same from both sides, near in age, now and then of one sex", () => {
  let same = 0, all = 0;
  for (let i = 0; i < 6000; i++) {
    const a = { id: i * 3, look: lookOf(i) }, b = { id: 50000 - i, look: lookOf(i + 9000) };
    assert.equal(couple(a, b), couple(b, a));
    if (couple(a, b)) { all++; if (LOOKS[a.look].sex === LOOKS[b.look].sex) same++; }
  }
  near(same / all, 0.06, 0.02, "couples of the same sex");
  const look = (hair, head, sex) => LOOKS.findIndex((l) => (l.hair === hair || l.head === head) && l.sex === sex);
  assert.equal(couple({ id: 1, look: look("grey", 0, "m") }, { id: 2, look: look(0, "cap", "f") }), false);
  assert.equal(couple({ id: 1, look: look("grey", 0, "m") }, { id: 2, look: look("black", 0, "f") }), true);
});

test("children fit their parents", () => {
  let small = 0, grown = 0, grand = 0;
  for (const p of people) for (const part of p.family.es.split("; ")) {
    if (!/^(un|una|dos|tres) (hij|niet)/.test(part)) continue;
    const ages = [...part.matchAll(/\((\d+)\)/g)].map((m) => +m[1]), youngest = Math.min(p.age, byId.get(p.spouse)?.age ?? p.age);
    assert.ok(ages.length > 0 && Math.min(...ages) >= 1, part);
    if (/niet/.test(part)) { grand++; assert.ok(youngest - Math.max(...ages) >= 40, `${p.age}: ${part}`); continue; }
    assert.ok(youngest - Math.max(...ages) >= 18, `${p.age}: ${part}`);
    if (/aparte/.test(part)) { grown++; assert.ok(Math.min(...ages) >= 18, part); } else { small++; assert.ok(Math.max(...ages) < 18 && Math.min(...ages) >= (p.civil === "single" ? 5 : 1), part); } // no baby comes only at weekends
  }
  assert.ok(small > 50 && grown > 50 && grand > 20, `${small} ${grown} ${grand}`);
});

test("they live in their house; whoever is seen elsewhere has a reason, mostly their job", () => {
  people.forEach((p, i) => {
    const { house, address } = asked[i], { name, stratum } = zone(house.zone);
    assert.deepEqual([p.lives.key, p.lives.name, p.lives.stratum], [house.zone, name, stratum]);
    assert.deepEqual([p.lives.home, p.lives.address, p.visitor, !!p.reason], [house.index, address, house.visitor, house.visitor]);
  });
  const visitors = people.filter((p) => p.visitor), forWork = data.REASONS.filter((r) => r.job).map((r) => matcher(r.es));
  const work = visitors.filter((p) => forWork.some((m) => m.test(p.reason.es))).length;
  assert.ok(work / visitors.length > 0.55, `${work} of ${visitors.length}`);
  const p = whoIs({ id: 8, look: 0, home: zone("chico") });
  assert.deepEqual([p.lives.key, p.lives.home, p.lives.address, p.visitor, p.reason], ["chico", null, null, false, null]);
});

test("jobs fit age, stratum and the places there are", () => {
  for (const p of people) {
    const { age, lives: { stratum, key }, job } = p, inside = (n, [from, to]) => n >= from && n <= to;
    assert.ok(jobsOf(p).some((j) => inside(age, j.age) && inside(stratum, j.s) && j.shifts.includes(job.hours) && j.place === job.place), `${age}, ${key}: ${job.title.es}`);
    if (isA(p, "retired")) assert.ok(age >= 60);
  }
  for (const q of asked.slice(0, 400)) assert.ok([null, "tienda", "banco"].includes(whoIs({ ...q, kinds: ["tienda", "banco"] }).job.place));
  for (const j of JOBS) assert.ok(j.place === null || KINDS.includes(j.place), j.key);
  assert.deepEqual(new Set(people.map((p) => p.job.hours)), new Set(["morning", "day", "evening", "night", "none"]));
});

test("character: the one they fight with, two traits, a way of talking", () => {
  for (const p of people) {
    assert.equal(p.nerve, { 100: "shy", 30: "brave", 0: "stubborn" }[limitOf(p.id, 1)]);
    assert.equal(new Set(p.traits.map((t) => t.en)).size, 2);
    assert.ok(["tu", "usted"].includes(p.speech.form) && [2, 3].includes(p.speech.words.length));
    assert.equal(new Set(p.speech.words.map((w) => w.es)).size, p.speech.words.length);
    if (p.speech.form === "tu") assert.ok(!p.speech.words.some((w) => /usted|sumercé|imagínese|cuénteme|hágale/.test(w.es)));
  }
  const tu = (list) => list.filter((p) => p.speech.form === "tu").length / list.length;
  assert.ok(tu(people.filter((p) => p.lives.stratum > 3 && p.age < 60)) > 0.6 && tu(people.filter((p) => p.age >= 60)) < 0.2);
});

test("favourites go with what they wear, their pet, their job and their story", () => {
  let worn = 0;
  for (const p of people) {
    const { colour, animal, food } = p.favourites, { top, cap } = LOOKS[p.look], said = p.story.es + p.likes.es;
    if ([top, cap].some((k) => k && data.COLOURS[k] === colour)) worn++;
    if (/Se le escapó|hizo amistad con/.test(p.story.es)) assert.equal(animal.en, "dogs", p.story.es);
    if (/Ramón/.test(said)) assert.equal(animal.en, "ducks");
    if (/ajiaco/.test(said)) assert.equal(food.en, "ajiaco soup");
  }
  near(worn / people.length, 0.6, 0.05, "wears the favourite colour");
  const sellers = people.filter((p) => isA(p, "bakery"));
  assert.ok(sellers.filter((p) => /pan caliente/.test(p.favourites.food.es)).length > sellers.length * 0.5);
  assert.ok(data.ANIMALS.length >= 15 && data.FOODS.length >= 25);
});

test("hardly anybody shares a name, and every line of the data is somebody's", () => {
  const names = new Map(), stories = new Map();
  for (const p of people.slice(0, 500)) {
    const name = `${p.first} ${p.last.split(" ")[0]}`;
    names.set(name, (names.get(name) ?? 0) + 1);
    assert.ok(!data.FAMOUS.has(name), name);
  }
  assert.ok(Math.max(...names.values()) <= 3);
  for (const p of people) stories.set(p.story.es, (stories.get(p.story.es) ?? 0) + 1);
  assert.ok(data.STORIES.length >= 40 && Math.max(...stories.values()) < people.length * 0.03, "one story is everywhere");

  const said = { STORIES: (p) => p.story, LIKES: (p) => p.likes, WORRIES: (p) => p.worry, WISHES: (p) => p.wish, TRAITS: (p) => p.traits, JOBS: (p) => p.job.title, REASONS: (p) => p.reason ?? [],
    WORDS: (p) => p.speech.words, PACES: (p) => p.speech.pace, ANIMALS: (p) => p.favourites.animal, FOODS: (p) => p.favourites.food };
  const many = [...people]; // and the same city with other seeds, so that a rare line has its chance
  for (let seed = 2; seed < 7; seed++) for (const q of asked) many.push(whoIs({ ...q, seed }));
  for (const [list, of] of Object.entries(said)) {
    const texts = [...new Set(many.flatMap(of).map((t) => t.es))];
    for (const line of data[list]) { const m = matcher(line.es); assert.ok(texts.some((t) => m.test(t)), `${list}: nobody says ${line.es}`); }
  }
});

test("both languages complete, every form filled in, nothing too long", () => {
  const check = (v, path) => {
    if (typeof v === "string") return assert.doesNotMatch(v, /[{}|]|undefined|null|NaN| {2}|^\s*$/, `${path}: ${v}`);
    if (!v || typeof v !== "object") return;
    if ("es" in v || "en" in v) assert.ok(v.es && v.en, path);
    for (const k in v) check(v[k], `${path}.${k}`);
  };
  for (const p of people) {
    check(p, p.id);
    for (const lang of ["es", "en"]) assert.ok(p.family[lang].length <= 260 && p.story[lang].length <= 170, `${p.family[lang]}\n${p.story[lang]}`);
  }
});

test("neighbours(): the others of their sector", () => {
  const id = personId(3, 2, 0);
  assert.deepEqual(sectorOf(id), { sx: 3, sy: 2, slot: 0 });
  assert.equal(neighbours(id).length, PER_SECTOR - 1);
  assert.ok(neighbours(id).every((n) => n !== id && sectorOf(n).sx === 3 && sectorOf(n).sy === 2 && neighbours(n).includes(id)));
});
