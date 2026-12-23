import test from "node:test";
import assert from "node:assert/strict";
import { PER_SECTOR, hash, personId, sectorOf } from "../game/citizens.mjs";
import { limitOf } from "../game/fight.mjs";
import { LOOKS } from "../game/looks.mjs";
import * as data from "../game/identity-data.mjs";
import { couple, neighbours, whoIs } from "../game/identity.mjs";
import { ZONES } from "../game/places.mjs";

const { FAMOUS, FIRST, HAS, JOBS, KIN } = data;
const NAMED = ["RELATIVES", "REASONS", "TRAITS", "LIKES", "WORRIES", "WISHES", "STORIES", "WORDS", "PACES"]; // the lists of texts
const lookOf = (id) => hash(1, id, 10) % 60; // as citizens.mjs
const zone = (key) => ZONES.find((z) => z.key === key);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}`);
const inside = (n, [from, to]) => n >= from && n <= to;

// A city of 21x21 sectors, four people in each: two by two they are married when they may be, 30 % of the homes are in another
// neighbourhood than the one their people are seen in, half of them are in houses, and a third of those are only a rented floor.
const asked = [];
for (let sy = 0; sy < 21; sy++) for (let sx = 0; sx < 21; sx++) for (const slots of [[0, 1], [2, 3]]) {
  const pair = slots.map((slot) => personId(sx, sy, slot)).map((id) => ({ id, look: lookOf(id) })), at = (sx + sy) % ZONES.length;
  for (const residents of couple(...pair) ? [pair] : pair.map((p) => [p])) {
    const visitor = hash(9, residents[0].id, 0) % 100 < 30, home = ZONES[(at + (visitor ? 1 + hash(9, residents[0].id, 1) % (ZONES.length - 1) : 0)) % ZONES.length];
    const house = { index: asked.length, zone: home.key, visitor, kind: hash(9, residents[0].id, 2) & 1 ? "house" : "flat", unit: hash(9, residents[0].id, 3) % 3 ? 0 : 1 }, address = { text: { es: "la casa", en: "the house" }, plate: null };
    residents.forEach((p, i) => asked.push({ ...p, home, seen: ZONES[at], house, address, mate: residents[1 - i] ?? null }));
  }
}
const people = asked.map(whoIs), byId = new Map(people.map((p) => [p.id, p]));
const married = people.filter((p) => p.civil === "married"), single = people.filter((p) => p.civil === "single");
const everybody = [...people]; // and the same city with other seeds, for what is rare
for (let seed = 2; seed < 5; seed++) for (const q of asked) everybody.push(whoIs({ ...q, seed }));
const officers = asked.map((q) => whoIs({ ...q, officer: true }));

// The template of a line as an expression of everything it can become; {child} and the like are captured by their name.
const plain = (t) => t.replace(/[.*+?^$()[\]\\|]/g, "\\$&");
const source = (s) => {
  const seen = new Set();
  return s.split(/(\{[^}]*\})/).map((part, i) => {
    if (!(i % 2)) return plain(part).replace(/ y $/, " [ye] "); // "casados e Iván"
    if (part.includes("|")) return `(?:${part.slice(1, -1).replace(/^\w+:/, "").split("|").map(plain).join("|")})`;
    const name = part.slice(1, -1);
    return seen.has(name) ? `\\k<${name}>` : (seen.add(name), `(?<${name}>\\p{Lu}[^;,.]*?)`);
  }).join("");
};
const matchers = Object.fromEntries([...NAMED, "JOBS", "ANIMALS", "FOODS"].map((list) => [list, data[list].map((line) => [line, new RegExp(`^${source(line.es)}$`, "u")])]));
const relatives = data.RELATIVES.map((line) => [line, new RegExp(`(?:^|; )${source(line.es)}(?:;|$)`, "u")]);
const linesOf = (list, text) => matchers[list].filter(([, m]) => m.test(text.es)).map(([line]) => line);
const jobsOf = (p) => linesOf("JOBS", p.job.title), isA = (p, tag) => jobsOf(p).some((j) => j.tags.includes(tag));
const partsOf = (p) => p.family.es.split("; "), childrenOf = (p) => partsOf(p).filter((s) => /^(un|una|dos|tres) (hij|niet)/.test(s));
const agesIn = (part) => [...part.matchAll(/\((\d+)\)/g)].map((m) => +m[1]);
const told = (p) => [p.story, p.likes, p.worry, p.wish];

test("what each look wears is what its person wears; sex and who wears a cap are as the city was settled", () => {
  assert.equal(LOOKS.length, 60);
  const colours = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "white"];
  LOOKS.forEach((l, i) => {
    const kind = i % 4, head = (i >> 2) % 4; // make_citizens.py OUTFITS and HEADS: names and ages rest on them
    assert.equal(l.sex, kind === 1 || kind === 2 || head === 1 ? "f" : "m");
    assert.equal(l.head === "cap", head === 3);
    assert.ok((l.sex === "f" ? ["pants", "dress", "skirt"] : ["pants", "shorts"]).includes(l.outfit), `${i} ${l.outfit}`);
    assert.ok(["short", "long", "curly", "cap"].includes(l.head));
    assert.ok(["very light", "light", "tan", "brown", "dark brown", "black"].includes(l.skin) && colours.includes(l.top));
    assert.ok(["navy", "charcoal", "brown", "khaki", "wine", "olive"].includes(l.bottom));
    assert.ok(l.head === "cap" ? colours.includes(l.cap) && !("hair" in l) : ["black", "dark brown", "brown", "blond", "red", "grey"].includes(l.hair) && !("cap" in l));
  });
});

test("they are who they look like, and the same whenever they are asked", () => {
  people.forEach((p, i) => {
    const l = LOOKS[p.look], range = l.hair === "grey" ? [60, 82] : l.head === "cap" ? [18, 45] : [18, 59];
    assert.equal(p.sex, l.sex);
    assert.ok(inside(p.age, range), `look ${p.look} is ${p.age}`);
    assert.ok(FIRST[p.sex].find(([oldest]) => p.age <= oldest)[1].includes(p.first), `${p.first}, ${p.age}`);
    if (i % 7 === 0) assert.deepEqual(whoIs(asked[i]), p);
  });
});

test("a new line in any list of texts leaves everybody who they are", () => {
  const sample = asked.filter((_, i) => i % 4 === 0), who = ({ first, last, age, civil, spouse, job, traits, nerve, pet, favourites, speech: { form } }) => ({ first, last, age, civil, spouse, job, traits, nerve, pet, favourites, form });
  const before = sample.map((q) => whoIs(q));
  for (const list of NAMED) {
    const line = { es: "Una línea nueva que cualquiera puede decir.", en: "A new line anybody may say.", topic: list };
    data[list].splice(3, 0, line);
    const after = sample.map((q) => whoIs(q));
    data[list].splice(3, 1);
    let changed = 0;
    after.forEach((p, i) => {
      const old = before[i], mine = JSON.stringify(p).includes(line.es);
      if (mine) changed++;
      else assert.deepEqual(p, old, `${list}: ${p.id} changed for a line they do not say`);
      if (list !== "TRAITS") assert.deepEqual(who(p), who(old), list);
      if (list !== "RELATIVES") assert.deepEqual(p.family, old.family, list);
      assert.deepEqual(childrenOf(p), childrenOf(old), list);
    });
    assert.ok(changed > 0 && changed < sample.length / 2, `${list}: ${changed}`);
  }
});

test("the married tell the same from both sides, but not the same story; the single live alone", () => {
  for (const p of married) {
    const s = byId.get(p.spouse), years = (q) => q.family.en.match(/married for (a year|\d+ years)/)?.[1];
    assert.ok(s && s !== p && s.spouse === p.id && s.civil === "married");
    assert.deepEqual(p.lives.with, [s.id]);
    assert.deepEqual({ ...p.lives, with: 0 }, { ...s.lives, with: 0 });
    assert.ok(Math.abs(p.age - s.age) <= 12 && p.age >= 22, `${p.age} and ${s.age}`);
    assert.ok(p.family.es.startsWith(`su ${s.sex === "f" ? "esposa" : "esposo"} ${s.first}, `), p.family.es);
    assert.equal(years(p), years(s));
    assert.deepEqual([childrenOf(p), p.pet], [childrenOf(s), s.pet]);
    told(p).forEach((t, i) => assert.notEqual(t.es, told(s)[i].es));
    const together = years(p) === "a year" ? 1 : parseInt(years(p)), eldest = Math.max(0, ...childrenOf(p).filter((part) => /hij/.test(part)).flatMap(agesIn));
    assert.ok(together >= Math.max(1, eldest) && together <= Math.min(p.age, s.age) - 20, `${together} years together, a child of ${eldest}`);
  }
  for (const p of single) {
    assert.deepEqual([p.spouse, p.lives.with], [null, []]);
    assert.doesNotMatch(`${p.family.es} ${p.family.en}`, /espos|husband|wife|married|casad|viven? con|lives? with|en la casa(?! de sus)|at home:/);
    assert.ok(!isA(p, "home"), "only the married keep the house");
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
  const seen = { small: 0, grown: 0, grand: 0 };
  for (const p of everybody) for (const part of childrenOf(p)) {
    const ages = agesIn(part), s = p.spouse !== null && whoOf(p), parents = s ? [p, s] : [p], youngest = Math.min(...parents.map((q) => q.age));
    assert.ok(ages.length > 0 && Math.min(...ages) >= 1, part);
    if (/niet/.test(part)) { seen.grand++; assert.ok(youngest - Math.max(...ages) >= 40, `${p.age}: ${part}`); continue; }
    assert.ok(youngest - Math.max(...ages) >= 18, `${p.age}: ${part}`);
    const mothers = parents.filter((q) => q.sex === "f");
    if (mothers.length) assert.ok(Math.max(...mothers.map((q) => q.age)) - Math.min(...ages) <= 42, `a mother of ${mothers[0].age}: ${part}`);
    if (/aparte/.test(part)) { seen.grown++; assert.ok(Math.min(...ages) >= 18, part); } else { seen.small++; assert.ok(Math.max(...ages) < 18 && Math.min(...ages) >= (s ? 1 : 5), part); } // no baby comes only at weekends
  }
  assert.ok(seen.small > 50 && seen.grown > 50 && seen.grand > 20, JSON.stringify(seen));
});
// The husband or wife of somebody in `everybody`: they stand as far from each other as in `people`.
const place = new Map(people.map((p, i) => [p.id, i]));
const spot = new Map(everybody.map((p, i) => [p, i]));
function whoOf(p) { return everybody[Math.floor(spot.get(p) / people.length) * people.length + place.get(p.spouse)]; }

test("nobody has the name of somebody known, nor two in a family the same", () => {
  for (const name of ["Esperanza Gómez", "Jhon Jairo Velásquez", "Beatriz González", "Juliana Velásquez", "Fabián Vargas", "Víctor Cuesta", "Duván Zapata", "Freddy Rincón", "César Rincón", "Carlos Cuesta", "Daniela Ospina", "Teresa Gutiérrez", "Gloria Valencia", "Andrés López",
    "Juan Camilo Hernández", "Mauricio Molina", "Diego Torres", "Natalia Jiménez", "Mario Montoya", "Nicolás Rodríguez", "Daniel Barrera", "Luis Fernando Díaz",
    "Yaneth García", "Amparo Muñoz", "Edwin Díaz", "Laura García", "Paola Rojas", "Jorge Sánchez", "Yolanda Díaz", "Sergio García", "Luis Fernando Herrera", "Luis Fernando López", "Gabriel Medina", "Graciela Torres", "Andrea Guerrero", "Jorge Bernal", "Natalia Ramírez", "Paula Peña", "Jeison Jiménez"]) assert.ok(FAMOUS.has(name), name);
  const names = Object.values(FIRST).flat().flatMap(([, list]) => list).sort((a, b) => b.length - a.length), any = new RegExp(`(?<!\\p{L})(?:${names.join("|")})(?!\\p{L})`, "gu");
  for (const p of everybody) {
    assert.ok(!FAMOUS.has(`${p.first} ${p.last.split(" ")[0]}`), `${p.first} ${p.last}`);
    const family = [p.first, ...p.family.es.match(any) ?? []];
    assert.equal(new Set(family).size, family.length, `${p.first}: ${p.family.es}`);
  }
  const count = new Map();
  for (const p of people.slice(0, 500)) { const n = `${p.first} ${p.last.split(" ")[0]}`; count.set(n, (count.get(n) ?? 0) + 1); }
  assert.ok(Math.max(...count.values()) <= 3);
});

test("they live at home; whoever is seen elsewhere has a reason, mostly their job, and works there only if there is such a place", () => {
  people.forEach((p, i) => {
    const { home, house, address } = asked[i];
    assert.deepEqual([p.lives.key, p.lives.name, p.lives.stratum], [home.key, home.name, home.stratum]);
    assert.deepEqual([p.lives.home, p.lives.address, p.visitor, !!p.reason], [house.index, address, house.visitor, house.visitor]);
  });
  let work = 0, visitors = 0;
  everybody.forEach((p, i) => {
    if (!p.reason) return;
    const [reason] = linesOf("REASONS", p.reason), { seen } = asked[i % asked.length];
    visitors++;
    if (reason.job) work++;
    if (reason.at) assert.ok(reason.at.includes(seen.key));
    if (/por aquí/.test(p.reason.es) && HAS[p.job.place]) assert.ok(HAS[p.job.place].includes(seen.key), `${p.job.title.es} ${p.reason.es}, in ${seen.key}`);
  });
  assert.ok(work / visitors > 0.5, `${work} of ${visitors}`);
  const p = whoIs({ id: 8, look: 0, home: { key: "chico", name: { es: "Otro nombre", en: "Another name" }, stratum: 5 } });
  assert.deepEqual([p.lives.name.es, p.lives.stratum, p.lives.home, p.lives.address, p.visitor, p.reason], ["Otro nombre", 5, null, null, false, null]);
  for (const [what, where] of Object.entries(HAS)) assert.ok(where.length && where.every(zone), what);
  assert.deepEqual(HAS.hotel, ["fontibon"]);
});

test("jobs fit age, stratum and hours", () => {
  for (const p of people) {
    if (p.job.kind === "seeking") {
      const { trade, ...job } = p.job, known = JOBS.find((j) => j.key === trade.key);
      assert.deepEqual({ ...job, title: 0 }, { key: "seeking", title: 0, kind: "seeking", at: "home", place: null, hours: "none" });
      assert.ok(inside(p.age, [20, 62]) && inside(p.age, known.age) && inside(p.lives.stratum, known.s) && trade.place === known.place && !known.tags.some((t) => ["study", "retired", "home", "own", "street"].includes(t)), `${p.age}: ${trade.key}`);
      assert.equal(job.title.es, `busca trabajo de ${trade.title.es}`);
      assert.match(job.title.en, new RegExp(`^looking for work as an? ${trade.title.en}$`));
      assert.doesNotMatch(trade.title.es, /dueñ|capitolio|catedral|del lago|alcaldía|un corrientazo|un café/i);
      continue;
    }
    assert.ok(!("trade" in p.job));
    assert.ok(jobsOf(p).some((j) => inside(p.age, j.age) && inside(p.lives.stratum, j.s) && j.shifts.includes(p.job.hours) && j.place === p.job.place && j.key === p.job.key), `${p.age}, ${p.lives.key}: ${p.job.title.es}`);
    if (isA(p, "retired")) assert.ok(p.age >= 60);
    assert.equal(p.job.kind, ["study", "retired", "home"].find((tag) => isA(p, tag)) ?? "work", p.job.title.es);
  }
  assert.deepEqual(new Set(people.map((p) => p.job.hours)), new Set(["morning", "day", "afternoon", "evening", "night", "none"]));
  const cinema = JOBS.filter((j) => j.tags.includes("cinema"));
  assert.deepEqual(new Set(cinema.map((j) => j.en)), new Set(["cinema ticket seller", "popcorn seller", "cinema usher", "cinema cleaner", "cinema projectionist"]));
  for (const j of cinema) assert.deepEqual([j.place, j.shifts], ["cine", ["afternoon", "evening"]], j.key); // the showings are at 15:00, 18:00 and 21:00
  for (const p of people) assert.equal(p.job.hours === "none", ["retired", "home", "seeking"].includes(p.job.kind));
  assert.deepEqual(new Set(people.map((p) => p.job.kind)), new Set(["study", "retired", "home", "work", "seeking"]));
});

test("every job says where it is done", () => {
  const where = new Map();
  for (const { job } of [...people, ...officers]) {
    assert.ok(["place", "home", "street", "out"].includes(job.at), `${job.key} ${job.at}`);
    assert.equal(where.get(job.key) ?? job.at, job.at, job.key);
    where.set(job.key, job.at);
    if (job.at === "place") assert.ok(job.place, job.key);
    if (job.at === "out" || job.at === "home") assert.equal(job.place, null, job.key);
    if (job.kind === "home" || job.kind === "retired") assert.equal(job.at, "home", job.key);
  }
  for (const p of everybody) if (p.job.at === "home") {
    assert.doesNotMatch(p.reason?.es ?? "", /^(trabaja|dicta|estudia)/, `${p.job.key} works at home`);
    assert.doesNotMatch(p.worry.es, /el bus no perdona/, p.job.key);
  }
  const all = { software: "home", designer: "home", translator: "home", tailor: "home", courier: "street", plumber: "street", electrician: "street", taxi: "street", bus: "street", delivery: "street", coffee: "place", baker: "place", nurse: "place", police: "place", lawyer: "out", "law-student": "out" };
  assert.deepEqual(Object.fromEntries(Object.keys(all).map((key) => [key, where.get(key)])), all);
});

test("character: the one they fight with, two traits, and a way of talking that goes with them", () => {
  const FAST = /rápido|atropellado/, SLOW = /tranquilo|pausado|despacio|sin afán/, LOUD = /fuerte/;
  for (const p of everybody.slice(0, people.length * 2)) {
    const traits = p.traits.map((t) => t.en), pace = p.speech.pace.es, is = (...list) => traits.some((t) => list.includes(t));
    if (p.nerve === "shy") assert.ok(!is("straight-talking", "talkative", "determined"), `shy and ${traits}`);
    else assert.ok(!is("easily startled"), `${p.nerve} and ${traits}`);
    assert.equal(new Set(traits).size, 2);
    if (is("quiet", "calm", "patient", "a good listener")) assert.doesNotMatch(pace, FAST, traits.join());
    if (is("always in a hurry", "easily startled")) assert.doesNotMatch(pace, SLOW, traits.join());
    if (is("quiet", "calm") || p.nerve === "shy") assert.doesNotMatch(pace, LOUD, traits.join());
    const { form, words } = p.speech;
    assert.ok(["tu", "usted"].includes(form) && [2, 3].includes(words.length));
    assert.equal(new Set(words.map((w) => w.es)).size, words.length);
    if (form === "tu") assert.ok(!words.some((w) => /usted|sumercé|imagínese|cuénteme|hágale|bien pueda|sí pilla/.test(w.es)));
  }
  for (const p of people) assert.equal(p.nerve, { 100: "shy", 30: "brave", 0: "stubborn" }[limitOf(p.id, 1)]);
  const tu = (list) => list.filter((p) => p.speech.form === "tu").length / list.length;
  assert.ok(tu(people.filter((p) => p.lives.stratum > 3 && p.age < 60)) > 0.6 && tu(people.filter((p) => p.age >= 60)) < 0.2);
});

test("a pet, or none, and nothing they say goes against it", () => {
  assert.ok(!Object.values(data.PETS).some(({ m, f }) => [...m, ...f].includes("Félix")), "a cat of the films");
  const owners = people.filter((p) => p.pet), cats = (list) => list.filter((p) => p.pet.kind === "cat").length / list.length;
  near(owners.length / people.length, 0.4, 0.05, "with a pet");
  assert.ok(cats(owners.filter((p) => HAS.cats.includes(p.lives.key))) > 0.35 && cats(owners.filter((p) => !HAS.cats.includes(p.lives.key))) < 0.25);
  const coats = { dog: ["brown", "black", "spotted", "golden", "grey"], cat: ["grey", "orange", "black", "spotted", "siamese"] };
  for (const kind of ["dog", "cat"]) assert.deepEqual(new Set(owners.filter((p) => p.pet.kind === kind).map((p) => p.pet.coat.key)), new Set(coats[kind]));
  for (const p of everybody) {
    const { pet } = p, own = told(p).map((t) => t.es).join(" ");
    for (const list of ["STORIES", "LIKES", "WORRIES", "WISHES"]) for (const [line, m] of matchers[list]) {
      if (!line.pet) continue;
      const said = told(p).map((t) => m.exec(t.es)).find(Boolean);
      if (said) assert.deepEqual([said.groups.pet, line.pet], [pet?.name, pet?.kind], own);
    }
    if (!pet) assert.doesNotMatch(own, /(?<!\p{L})su (perr|gat)/u);
    else {
      assert.equal(p.favourites.animal.en, `${pet.kind}s`);
      assert.doesNotMatch(own, pet.sex === "f" ? /su (perro|gato)(?!\p{L})/u : /su (perra|gata)(?!\p{L})/u);
      assert.match(`${pet.coat.es}/${pet.coat.en}`, /^[\p{L} ]+\/[\p{L} ]+$/u);
    }
  }
});

test("lines about a child, a relative or a favourite are said only by whoever has them", () => {
  let checked = 0;
  for (const p of people) for (const list of ["STORIES", "LIKES", "WORRIES", "WISHES"]) for (const [line, m] of matchers[list]) {
    const kin = ["child", "childAway", "grandchild"].filter((k) => k in line), said = (kin.length || line.kin || line.animal || line.food) && told(p).map((t) => m.exec(t.es)).find(Boolean);
    if (!said) continue;
    checked++;
    for (const k of kin) {
      const age = +p.family.es.match(new RegExp(`${said.groups[k]} \\((\\d+)\\)`))?.[1], among = childrenOf(p).find((part) => part.includes(`${said.groups[k]} (`));
      assert.ok(inside(age, line[k]) && (k === "grandchild") === /niet/.test(among) && (k === "childAway") === /aparte/.test(among), `${said[0]} / ${p.family.es}`);
    }
    if (line.kin) assert.ok(p.family.es.includes(said.groups[line.kin]), said[0]);
    if (line.animal) assert.equal(data.ANIMALS.find((a) => a.key === line.animal).es, p.favourites.animal.es);
    if (line.food) assert.equal(data.FOODS.find((f) => f.key === line.food).es, p.favourites.food.es);
  }
  assert.ok(checked > 200, `${checked}`);
});

test("nobody says what does not fit them", () => {
  const said = { STORIES: (p) => [p.story], LIKES: (p) => [p.likes], WORRIES: (p) => [p.worry], WISHES: (p) => [p.wish], REASONS: (p) => p.reason ? [p.reason] : [], WORDS: (p) => p.speech.words };
  people.forEach((p, i) => {
    const { home, seen, house } = asked[i], [job = { key: "seeking", tags: ["seeking"] }] = jobsOf(p), tags = [...job.tags, ...["study", "retired", "home", "seeking"].some((t) => job.tags.includes(t)) ? [] : ["work"]];
    const fits = (l) => (!l.age || inside(p.age, l.age)) && (!l.s || inside(home.stratum, l.s)) && (!l.zone || l.zone.includes(home.key)) && (!l.dwelling || l.dwelling === (house.unit ? "flat" : house.kind)) && (!l.sex || l.sex === p.sex)
      && (!l.job || l.job.some((t) => tags.includes(t))) && (!l.nojob || !l.nojob.some((t) => tags.includes(t))) && (!l.hours || l.hours.includes(p.job.hours)) && (!l.outskirts || home.outskirts) && (!l.inCity || !seen.outskirts)
      && (l.married === undefined || l.married === (p.civil === "married")) && (!l.past || l.past.some((past) => p.family.es.includes({ separated: "separad", widowed: "viud" }[past])));
    for (const [list, of] of Object.entries(said)) for (const t of of(p)) assert.ok(linesOf(list, t).some(fits), `${p.age}, ${home.key}, ${house.kind}, ${job.key}: ${t.es}`);
    if (/viud/.test(p.family.es)) assert.ok(p.age >= 62, `a widow of ${p.age}`);
  });
});

test("an officer is the same person, with another job", () => {
  const police = [...matchers.STORIES, ...matchers.LIKES, ...matchers.WORRIES].filter(([line]) => line.job?.includes("police")), own = (p) => police.some(([, m]) => told(p).some((t) => m.test(t.es)));
  officers.forEach((p, i) => {
    const { job, reason, story, likes, worry, wish, speech: { form, ...speech }, ...same } = p, { job: job0, reason: r0, story: s0, likes: l0, worry: w0, wish: h0, speech: { form: form0, ...speech0 }, ...civilian } = people[i];
    assert.deepEqual([same, form], [civilian, form0]);
    assert.deepEqual([job.title, job.kind], [{ es: "policía", en: "police officer" }, "work"]);
    assert.equal(job.place, HAS["police-post"].includes(asked[i].seen.key) ? "police-post" : "police");
    assert.equal(!!reason, p.visitor);
    assert.doesNotMatch(JSON.stringify(told(p)), /(?<!\p{L})(armas?|pistola|ladr[oó]n(es)?|crimen|guns?|weapons?|thief|thieves|crimes?)(?!\p{L})/iu);
  });
  const nights = officers.filter((p) => p.job.hours === "night").length;
  assert.ok(officers.every((p) => ["day", "night"].includes(p.job.hours)));
  near(nights / officers.length, 0.5, 0.05, "by night");
  assert.ok(police.length >= 8 && officers.filter(own).length > officers.length / 3 && !people.some(own));
  for (const [line, m] of police) assert.ok(officers.some((p) => told(p).some((t) => m.test(t.es))), line.es);
  assert.ok(!people.some((p) => p.job.title.es === "policía"), "only they are police");
  assert.deepEqual(whoIs({ ...asked[0], officer: false }), people[0]);
});

test("favourites go with what they wear and with their job", () => {
  const worn = people.filter((p) => [LOOKS[p.look].top, LOOKS[p.look].cap].some((k) => k && data.COLOURS[k] === p.favourites.colour)).length;
  near(worn / people.length, 0.6, 0.05, "wears the favourite colour");
  const bakers = everybody.filter((p) => isA(p, "bakery"));
  assert.ok(bakers.filter((p) => /pan caliente/.test(p.favourites.food.es)).length > bakers.length * 0.5);
  assert.ok(data.ANIMALS.length >= 15 && data.FOODS.length >= 25);
});

test("every line is somebody's, and none is everybody's", () => {
  const said = { STORIES: (p) => p.story, LIKES: (p) => p.likes, WORRIES: (p) => p.worry, WISHES: (p) => p.wish, TRAITS: (p) => p.traits, JOBS: (p) => p.job.title, REASONS: (p) => p.reason ?? [],
    WORDS: (p) => p.speech.words, PACES: (p) => p.speech.pace, ANIMALS: (p) => p.favourites.animal, FOODS: (p) => p.favourites.food };
  for (const [list, of] of Object.entries(said)) {
    const texts = [...new Set([...everybody, ...officers].flatMap(of).map((t) => t.es))];
    for (const [line, m] of matchers[list]) assert.ok(texts.some((t) => m.test(t)), `${list}: nobody says ${line.es}`);
  }
  const most = (list, of, max, what) => {
    const n = new Map();
    for (const p of list) for (const key of of(p)) n.set(key, (n.get(key) ?? 0) + 1);
    for (const [key, times] of n) assert.ok(times <= list.length * max, `${what}: ${times} of ${list.length} say ${key}`);
  };
  most(people, (p) => [linesOf("STORIES", p.story)[0].es], 0.03, "in the city");
  for (const z of ZONES) most(everybody.filter((p) => p.lives.key === z.key), (p) => [linesOf("STORIES", p.story)[0].es], 0.05, z.key);
  const texts = new Map(people.flatMap(partsOf).map((part) => [part, relatives.find(([, m]) => m.test(part))?.[0].es]));
  most(people, (p) => partsOf(p).map((part) => texts.get(part)).filter(Boolean), 0.05, "of their family");
  for (const [line] of relatives) assert.ok([...texts.values()].includes(line.es), `nobody says ${line.es}`);
  assert.ok(data.STORIES.length >= 40 && data.RELATIVES.every((line) => (line.brings ?? []).every((k) => KIN[k] && line.es.includes(`{${k}}`))));
});

test("both languages complete, every form filled in, nothing too long", () => {
  const check = (v, path) => {
    if (typeof v === "string") return assert.doesNotMatch(v, /[{}|]|undefined|null|NaN| {2}|^\s*$| y H?[IÍ]/, `${path}: ${v}`);
    if (!v || typeof v !== "object") return;
    if ("es" in v || "en" in v) assert.ok(v.es && v.en, path);
    for (const k in v) check(v[k], `${path}.${k}`);
  };
  for (const p of people) {
    check(p, p.id);
    for (const lang of ["es", "en"]) assert.ok(p.family[lang].length <= 260 && p.story[lang].length <= 175, `${p.family[lang]}\n${p.story[lang]}`);
  }
  assert.ok(everybody.some((p) => / e I/.test(p.family.es)), "Ana e Isabella");
});

test("neighbours(): the others of their sector", () => {
  const id = personId(3, 2, 0);
  assert.deepEqual(sectorOf(id), { sx: 3, sy: 2, slot: 0 });
  assert.equal(neighbours(id).length, PER_SECTOR - 1);
  assert.ok(neighbours(id).every((n) => n !== id && sectorOf(n).sx === 3 && sectorOf(n).sy === 2 && neighbours(n).includes(id)));
});
