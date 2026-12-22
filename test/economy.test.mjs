// Everybody's own economy (money.mjs): rent, landlords, what is spent, odd jobs. Numbers are written out.
import test from "node:test";
import assert from "node:assert/strict";
import { createMoney } from "../game/money.mjs";
import { mealsOf, hobbyOn, HOBBIES } from "../game/needs.mjs";
import { priceOf } from "../game/prices.mjs";

const HOUR = 60000, DAY = 1440000;
const at = (day, h, m = 0) => day * DAY + (h * 60 + m) * 1000;
const who = (id, o = {}) => ({
  id, sex: o.sex ?? "f", first: o.first ?? "Ana", last: o.last ?? "Gómez Díaz", age: o.age ?? 30, spouse: o.spouse ?? null, pet: null, traits: [],
  lives: { stratum: o.stratum ?? 3, name: { es: o.barrio ?? "Centro", en: o.barrio ?? "Centro" } }, job: { kind: o.kind ?? "work", hours: o.kind && o.kind !== "work" ? "none" : "day" },
});
function city(people, tenure, o = {}) {
  const byId = new Map(people.map((p) => [p.id, p])), t = { ms: o.at ?? at(0, 6) }, drowned = new Set(o.drowned);
  const m = createMoney({ storage: { get: async () => null, set: async () => {} }, now: () => t.ms, tenure, person: (id) => byId.get(id) ?? null,
    homeOf: (id) => o.homes?.[id] ?? { kind: "apartments", back: false }, drowned: (id) => drowned.has(id) });
  return { m, t };
}
const landlord = who(9, { sex: "m", first: "Carlos", last: "López Ruiz", stratum: 6, barrio: "Chicó" });

test("tenure as settled", () => {
  const { m } = city([], { 1: "o", 2: 9, 3: "f" });
  assert.deepEqual([1, 2, 3, 4].map((id) => m.tenure(who(id))), ["own", "rent", "family", "family"]);
});

test("rent by stratum and home: a back room half, a tower flat 1.3, never above half of the home's earnings", () => {
  for (const [stratum, rent] of [[1, 450000], [2, 700000], [3, 1100000], [4, 1900000], [6, 5500000]]) {
    const p = who(2, { stratum }), { m } = city([p, landlord], { 2: 9 });
    assert.equal(m.budget(p, at(0, 7)).rent, rent, `stratum ${stratum}`);
  }
  const p = who(2, { stratum: 4 });
  assert.equal(city([p], { 2: 9 }, { homes: { 2: { kind: "house", back: true } } }).m.budget(p, 0).rent, 950000);
  assert.equal(city([p], { 2: 9 }, { homes: { 2: { kind: "tower" } } }).m.budget(p, 0).rent, 2470000);
  const student = who(2, { stratum: 6, kind: "study" }), { m } = city([student], { 2: 9 });
  const rent = m.budget(student, 0).rent;
  assert.ok(rent <= m.salary(student) / 2 && rent > m.salary(student) / 2 - 10000, String(rent));
  assert.equal(city([p], { 2: "o" }).m.budget(p, 0).rent, 0);
});

test("spouses share the rent", () => {
  const a = who(2, { spouse: 3 }), b = who(3, { spouse: 2, kind: "retired" }), { m } = city([a, b, landlord], { 2: 9, 3: 9 });
  const x = m.budget(a, 0).rent, y = m.budget(b, 0).rent;
  assert.equal(x + y, 1100000);
  assert.ok(Math.abs(x / y - m.salary(a) / m.salary(b)) < 0.02, `${x} ${y}`);
});

test("rent leaves on pay day, before anything else", () => {
  const p = who(2), { m } = city([p, landlord], { 2: 9 });
  const b = m.budget(p, at(0, 5 + 1));
  const owned = city([p], { 2: "o" }).m.budget(p, at(0, 6));
  assert.ok(Math.abs(owned.left + owned.spentToday - b.left - b.spentToday - 1100000) < 500);
  assert.equal(b.daysToPay, 0);
  assert.equal(b.salary, m.salary(p));
});

test("what is spent comes off: meals, hobbies that cost, the bus and home, day by day", () => {
  const p = who(2), { m, t } = city([p], { 2: "o" });
  const bought = (day, until = Infinity) => {
    let sum = Object.values(mealsOf(p, day)).filter((x) => x.at <= until).reduce((s, x) => s + x.price, 0);
    const h = hobbyOn(p, day);
    if (h && h.from <= until) { const hobby = HOBBIES.find((x) => x.key === h.key); sum += priceOf(hobby.place, hobby.thing, "Centro"); }
    return sum;
  };
  const home = m.budget(p, at(5, 6)).spentToday; // day 5 is a Saturday: nothing bought by 6:00, no bus
  assert.ok(home >= m.salary(p) * 0.35 / 30 - 500 && home <= m.salary(p) * 0.75 / 30 + 500, String(home));
  // what was at home when the day began
  const began = (day) => { const x = m.budget(p, at(day, 23, 59)); return x.left + x.spentToday; };
  for (const day of [0, 1, 5, 9]) {
    const bus = day % 7 < 5 ? 6400 : 0, spent = m.budget(p, at(day, 23, 59)).spentToday;
    assert.equal(spent, bought(day) + bus + home, `day ${day}`);
    assert.ok(Math.abs(began(day) - began(day + 1) - spent) < 1000, `day ${day}: ${began(day) - began(day + 1)} ${spent}`);
    t.ms = at(day, 23, 59);
    assert.equal(m.savings(p), m.budget(p, t.ms).left);
    assert.equal(m.savings(p) % 500, 0);
  }
});

test("never below a tenth; two neighbours with the same job end the month differently; full again on pay day", () => {
  const people = [2, 3, 4, 5].map((id) => who(id, { stratum: 3 })), { m, t } = city(people, {});
  t.ms = at(29, 20);
  const left = people.map((p) => m.savings(p) / m.salary(p));
  assert.ok(left.every((x) => x >= 0.099 && x < 0.75), String(left));
  assert.ok(new Set(left.map((x) => x.toFixed(2))).size > 2, String(left));
  t.ms = at(30, 6);
  for (const p of people) assert.ok(m.savings(p) > m.salary(p) * 0.9);
});

test("the landlord earns the rents, and tenants and landlord know each other", () => {
  const a = who(2, { first: "Ana", last: "Gómez Díaz" }), b = who(3, { first: "Luis", last: "Rojas Peña", sex: "m" }), { m } = city([a, b, landlord], { 2: 9, 3: 9, 9: "o" });
  assert.equal(m.rentIncome(landlord), 2200000);
  assert.equal(m.landlordOf(a), 9);
  assert.equal(m.sayHome(a).es, "Paga 1,1 millones de arriendo. La casa es de don Carlos López, el de Chicó");
  assert.equal(m.sayHome(a).en, "Pays 1.1 million pesos in rent. The house is don Carlos López's, from Chicó");
  assert.equal(m.sayHome(landlord).es, "La casa es propia, gracias a Dios; tiene 2 casas arrendadas: a Ana Gómez y Luis Rojas");
  assert.equal(m.sayHome(landlord).en, "Owns the house, thank God; rents 2 homes to Ana Gómez and Luis Rojas");
  const owned = city([landlord], { 9: "o" }).m.budget(landlord, at(0, 6)).left;
  assert.equal(m.budget(landlord, at(0, 6)).left - owned, 2200000);
});

test("married tenants pay between them; family homes say so", () => {
  const a = who(2, { spouse: 3, stratum: 2 }), b = who(3, { spouse: 2, stratum: 2 }), { m } = city([a, b, landlord], { 2: 9, 3: 9 });
  assert.equal(m.sayHome(a).es, "Pagan 700 mil de arriendo entre los dos. La casa es de don Carlos López, el de Chicó");
  assert.equal(m.rentIncome(landlord), 700000);
  assert.equal(city([], { 4: "f" }).m.sayHome(who(4)).es, "La casa es de la familia");
});

test("a landlord who drowns leaves the house to the spouse, or in succession", () => {
  const a = who(2), widow = who(10, { spouse: 9, first: "Marta", barrio: "Chicó" }), husband = { ...landlord, spouse: 10 };
  let { m } = city([a, husband, widow], { 2: 9 }, { drowned: [9] });
  assert.equal(m.landlordOf(a), 10);
  assert.equal(m.rentIncome(widow), 1100000);
  assert.match(m.sayHome(a).es, /La casa es de doña Marta Gómez, la de Chicó$/);
  ({ m } = city([a, husband, widow], { 2: 9 }, { drowned: [9, 10] }));
  assert.equal(m.landlordOf(a), null);
  assert.equal(m.sayHome(a).es, "Paga 1,1 millones de arriendo. La casa está en sucesión");
});

test("somebody looking for work: a third of the neighbourhood's salary, a bit each week, never on pay day", () => {
  const p = who(2, { kind: "seeking" }), { m, t } = city([p], { 2: "o" });
  assert.ok(m.salary(p) >= 800000 && m.salary(p) <= 1300000, String(m.salary(p)));
  const saved = (day) => { t.ms = at(day, 6); return m.savings(p); };
  assert.ok(saved(0) <= m.salary(p) / 10 + 500, "nothing comes on pay day");
  for (const day of [4, 11, 18, 25]) assert.ok(saved(day) > saved(day - 1), `day ${day}`);
  assert.ok(m.budget(p, at(1, 23)).spentToday < 6400 + m.salary(p) * 0.75 / 30 + 40000);
});

test("the spouse's salary carries the home of who is looking: rent at most a third", () => {
  const a = who(2, { spouse: 3, stratum: 3, kind: "seeking" }), b = who(3, { spouse: 2, stratum: 3 }), { m } = city([a, b], { 2: 9, 3: 9 });
  assert.equal(m.budget(a, 0).rent, 0);
  const rent = m.budget(b, 0).rent;
  assert.ok(rent > 0 && rent <= (m.salary(a) + m.salary(b)) / 3, String(rent));
});

test("missed: robbed or broke, and still so after 6:00 of the next morning", () => {
  const p = who(2), { m, t } = city([p], {}, { at: at(1, 14) });
  const meal = (day, h, price = 1000) => ({ at: at(day, h), price });
  assert.equal(m.missed(p, meal(1, 19)), false);
  m.rob(p);
  assert.equal(m.missed(p, meal(1, 19)), true);
  assert.equal(m.missed(p, meal(1, 12)), false);
  assert.equal(m.missed(p, meal(2, 7)), false);
  t.ms = at(2, 7);
  assert.equal(m.missed(p, meal(1, 19)), true);
  assert.equal(m.missed(p, meal(3, 12, 100000000)), true);
});

test("how the month is going, in words", () => {
  const p = who(2), { m } = city([p, landlord], { 2: "o" });
  assert.equal(m.sayBudget(p, at(0, 7)), null);
  const poor = who(3, { kind: "study", stratum: 1 });
  const said = city([poor], {}).m.sayBudget(poor, at(28, 20));
  assert.ok(["Ya no me queda casi nada del sueldo", "Ya se me fue medio sueldo", "Ya se me fue medio sueldo en almuerzos"].includes(said.es), said.es);
  assert.ok(said.en);
  assert.equal(m.sayBudget(who(4, { kind: "seeking" }), at(3, 8)).es, "Vive del rebusque mientras le sale trabajo");
});

test("nobody robbed and money at home: no bought meal is missed", () => {
  const people = Array.from({ length: 200 }, (_, id) => who(id + 100, { stratum: 1, barrio: "San Cristóbal", kind: ["work", "study", "seeking"][id % 3] }));
  const { m, t } = city(people, {});
  let bought = 0;
  for (const p of people) for (const day of [0, 3, 15, 28, 29]) {
    t.ms = at(day, 6);
    for (const meal of Object.values(mealsOf(p, day))) if (meal.price) { bought++; assert.equal(m.missed(p, meal), false, `${p.id} day ${day} ${meal.price} ${m.savings(p)}`); }
  }
  assert.ok(bought > 100, String(bought));
});

test("in words: \"del Centro\"", () => {
  const near = { ...landlord, lives: { stratum: 3, name: { es: "Centro", en: "Centro" } } };
  assert.match(city([who(2), near], { 2: 9 }).m.sayHome(who(2)).es, /don Carlos López, el del Centro$/);
});

test("\"en almuerzos\" only when lunches are a good part of what has been spent", () => {
  const people = Array.from({ length: 1500 }, (_, id) => who(id + 100, { stratum: 1 + id % 6 === 5 ? 6 : 1 + id % 6 })), { m } = city(people, {});
  const said = { with: 0, without: 0 };
  for (const p of people) {
    const s = m.sayBudget(p, at(25, 20));
    if (!s?.es.startsWith("Ya se me fue medio sueldo")) continue;
    let lunches = 0;
    for (let day = 0; day <= 25; day++) lunches += mealsOf(p, day).lunch.price;
    const start = m.budget(p, at(0, 6)), now = m.budget(p, at(25, 20));
    const spent = start.left + start.spentToday - now.left; // no rent here, nobody robbed
    const out = spent - 26 * m.budget(p, at(5, 6)).spentToday; // less the rest at home: day 5 at 6:00 is only that
    const on = s.es.endsWith("en almuerzos");
    said[on ? "with" : "without"]++;
    if (on) assert.ok(lunches > out / 2 - 500, `${lunches} of ${out}`);
    else assert.ok(lunches <= out / 2 + 500, `${lunches} of ${out}`);
  }
  assert.ok(said.with > 0 && said.without > 0, JSON.stringify(said));
});

test("rent is split by what each earns, not in halves", () => {
  const a = who(2, { spouse: 3 }), b = who(3, { spouse: 2, kind: "study" }), { m } = city([a, b], { 2: 9, 3: 9 });
  const x = m.budget(a, 0).rent, y = m.budget(b, 0).rent, total = x + y;
  assert.ok(x > y * 2, `${x} ${y}`); // a student earns 0.3 of a salary
  assert.equal(x, Math.round(total * m.salary(a) / (m.salary(a) + m.salary(b)) / 500) * 500);
});

test("a drowned landlord earns no more", () => {
  const { m } = city([who(2), landlord], { 2: 9 }, { drowned: [9] });
  assert.equal(m.rentIncome(landlord), 0);
});

test("the month worked out is renewed the next month", () => {
  const p = who(2), used = city([p], {}), fresh = city([p], {});
  used.m.budget(p, at(29, 20));
  for (const day of [30, 35, 59, 61]) assert.deepEqual(used.m.budget(p, at(day, 20)), fresh.m.budget({ ...p }, at(day, 20)), `day ${day}`);
});
