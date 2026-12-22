// A day in everybody's life: the 1755 people of homes.json on the city's own map, with the ways they walk.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { mealsOf } from "../game/needs.mjs";
import { createPlaces } from "../game/places.mjs";
import { isOpen } from "../game/prices.mjs";
import { createRoutines } from "../game/routines.mjs";
import { avenueCorners, createWays, lawnOf } from "../game/ways.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const MIN = 1000, DAY = 1440 * MIN, HOUR = 60 * MIN, WEEK = 7;
const DAYS = Number(process.env.ROUTINE_DAYS ?? 14); // a fortnight has every kind of day; 60 were run once
const map = await loadMap(), kinds = walkKindsOf(map), stops = avenueCorners(map, kinds);
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { kinds, settled }), ways = createWays({ cols: map.cols, rows: map.rows, kinds, lawn: lawnOf(map), stops });
const lookOf = (id) => hash(1, id, 10) % LOOKS.length;
function ask(id, at = places) {
  const house = at.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
  return whoIs({ id, look: lookOf(id), home: at.zoneAt(house.x, house.y), seen: at.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: !!at.officerOf(id) });
}
const people = Object.keys(settled.people).map((id) => ask(+id)), byId = new Map(people.map((p) => [p.id, p])), person = (id) => byId.get(id) ?? null;
const make = (more) => createRoutines({ places, ways, stops, person, ...more });
const routines = make();
const same = (a, b) => a.x === b.x && a.y === b.y, mod = (n, m) => (n % m + m) % m;
const isHome = (p, place) => same(place, places.homeOf(p.id));
const DUTY = new Set(["work", "break"]);
const clock = (ms) => `day ${Math.floor(ms / DAY)} ${String(Math.floor(ms % DAY / HOUR)).padStart(2, "0")}:${String(Math.floor(ms % HOUR / MIN)).padStart(2, "0")}`;
const tell = (p, s) => `${p.id} ${p.job.key}: ${s.what} ${s.key ?? ""} ${clock(s.from)}-${clock(s.to)}`;

// Every day of everybody, in one go: what is wrong is kept by kind, with who and when.
const wrong = {}, bad = (what, p, s) => { (wrong[what] ??= []).push(tell(p, s)); };
const weeks = new Map(), then = (p, ms) => weeks.get(p.id)[Math.floor(ms / DAY)].find((s) => ms < s.to); // the first eight days are kept for the tests below
const slept = [], meals = { breakfast: 0, lunch: 0, supper: 0 }, goals = {}, liked = { done: 0, of: 0 };
for (const p of people) {
  let last = null, sleep = 0;
  weeks.set(p.id, []);
  for (let day = 0; day < DAYS; day++) {
    const list = routines.dayOf(p, day);
    if (day <= WEEK) weeks.get(p.id).push(list);
    const free = routines.freeDays(p).includes(mod(day, 14)), eaten = new Set();
    if (list[0].from !== day * DAY || list.at(-1).to !== (day + 1) * DAY) bad("does not fill the day", p, list[0]);
    for (const s of list) {
      if (!(s.to > s.from) || s.from % MIN || (last && s.from !== last.to)) bad("a gap or an overlap", p, s);
      if (!Number.isFinite(s.place.x + s.place.y) || typeof s.inside !== "boolean") bad("nowhere", p, s);
      // One place at a time: they are where they were, or on the way from there.
      const here = s.start ?? s.place, onTheWay = s.start && last?.start && s.from % DAY === 0 && same(last.start, s.start); // at midnight
      if (last && !onTheWay && !same(last.place, here)) bad("a jump", p, s);
      if (!s.start) {
        const minute = (s.from % DAY) / MIN, until = minute + (s.to - s.from) / MIN - 1, thing = s.place.kind === "stall" ? p.job.key : undefined;
        if (s.place.kind !== "home" && s.inside && !(isOpen(s.place.kind, thing, minute) && isOpen(s.place.kind, thing, until))) bad("at a closed place", p, s);
        if (s.place.kind === "banco" && s.inside && mod(day, 7) > 4) bad("at the bank at the weekend", p, s);
        if (s.what === "sleep") { sleep += s.to - s.from; if (!isHome(p, s.place) || !s.inside) bad("asleep away from home", p, s); }
      }
      if (s.what in meals) { eaten.add(s.what); if (s.from % DAY) meals[s.what]++; }
      last = s;
    }
    if (!free && p.job.kind !== "seeking" && !list.some((s) => DUTY.has(s.what))) bad("does not go to work", p, list[0]);
    if (free && p.job.hours !== "night" && list.some((s) => DUTY.has(s.what))) bad("works on a free day", p, list[0]);
    const goal = routines.goalOf(p, day);
    if (goal) goals[goal.key] = (goals[goal.key] ?? 0) + 1;
    if (goal && !list.concat(routines.dayOf(p, day + 1)).some((s) => s.key === goal.key && s.from >= goal.from && s.from < goal.until && same(s.place, goal.place))) bad("a goal they do not go to", p, list[0]);
  }
  slept.push(sleep / DAYS / HOUR);
}
const none = (...kinds) => { for (const what of kinds) assert.deepEqual((wrong[what] ?? []).slice(0, 5), [], `${what}: ${wrong[what]?.length}`); };

test("the stages fill the 24 hours, each in one place, with the way between two places as one of its own", () => {
  none("does not fill the day", "a gap or an overlap", "nowhere", "a jump");
});
test("nobody is at a closed place, nor at the bank at the weekend", () => none("at a closed place", "at the bank at the weekend"));
test("everybody works on their days and rests on the others", () => none("does not go to work", "works on a free day"));
test("the goal of the day is something they really do that day", () => {
  none("a goal they do not go to");
  const all = Object.values(goals).reduce((a, b) => a + b);
  assert.ok(all > people.length * DAYS * 0.6, `${all} goals`);
});
test("everybody sleeps at home, some seven or eight hours a day", () => {
  none("asleep away from home");
  assert.ok(Math.min(...slept) >= 5.5, `${Math.min(...slept)} h`);
  const mean = slept.reduce((a, b) => a + b) / slept.length;
  assert.ok(mean > 7 && mean < 9, `${mean} h`);
});
test("everybody eats three times a day", () => {
  for (const [meal, n] of Object.entries(meals)) assert.ok(n > people.length * DAYS * 0.97 && n < people.length * DAYS * 1.03, `${meal}: ${n / people.length / DAYS} a day`);
});

const minutes = (s) => (s.to - s.from) / MIN;
test("nobody sleeps less than five hours in a row of a day and a half", () => {
  for (const p of people) for (let day = 1; day < WEEK; day++) {
    const list = weeks.get(p.id).slice(day - 1, day + 2).flat().filter((s) => s.what === "sleep" && s.to > day * DAY - 6 * HOUR && s.from < day * DAY + 30 * HOUR);
    assert.ok(list.reduce((n, s) => n + minutes(s), 0) >= 300, `${p.id} ${p.job.key} day ${day}`);
  }
});

test("a shift begins and ends when it should, at their post", () => {
  const SHIFTS = { morning: [360, 840], day: [480, 1020], afternoon: [840, 1140], evening: [1110, 1410], night: [1320, 1800] };
  for (const p of people) {
    const post = places.postOf(p.id);
    if (!post || p.job.kind !== "work" || p.job.at === "street") continue;
    for (let day = 0; day < WEEK; day++) {
      if (routines.freeDays(p).includes(day)) continue;
      const [from, to] = SHIFTS[p.job.hours], list = weeks.get(p.id).slice(day, day + 2).flat().filter((s) => DUTY.has(s.what) && s.from >= day * DAY + from * MIN - 1 && s.to <= day * DAY + to * MIN + 1);
      const open = (m) => isOpen(post.kind, p.job.key, m);
      let first = from, last = to;
      while (!open(first)) first++;
      while (!open(last - 1)) last--;
      assert.ok(list.length && same(list[0].place, post), `${p.id} ${p.job.key}`);
      assert.deepEqual([list[0].from, list.at(-1).to], [(day * 1440 + first) * MIN, (day * 1440 + last) * MIN], `${p.id} ${p.job.key} day ${day}`);
    }
  }
});

test("offices, schools and studies rest at the weekend; shops one weekday and every other Sunday; the night by turns", () => {
  const free = (p) => routines.freeDays(p), kindOf = (p) => places.postOf(p.id)?.kind;
  for (const p of people) {
    const days = free(p);
    if (["office", "banco", "class"].includes(kindOf(p)) && p.job.hours !== "night") assert.deepEqual(days, [5, 6, 12, 13], p.job.key);
    if (["tienda", "panaderia", "cine", "corrientazo"].includes(kindOf(p))) assert.deepEqual([days.filter((d) => d % 7 < 5).length, days.filter((d) => d % 7 === 6).length, days.length], [2, 1, 3], p.job.key);
    if (p.job.hours === "night" && p.job.kind === "work") assert.equal(days.length, 4, p.job.key);
    if (["retired", "home"].includes(p.job.kind)) assert.equal(days.length, 14);
  }
  const nights = people.filter((p) => p.job.hours === "night");
  for (let d = 0; d < 14; d++) assert.ok(nights.filter((p) => free(p).includes(d)).length < nights.length / 2, "not all of them at once");
});

test("those who work at night sleep by day", () => {
  for (const p of people) if (p.job.hours === "night") for (let day = 1; day <= WEEK; day++) {
    if (routines.freeDays(p).includes(day - 1)) continue;
    assert.equal(then(p, day * DAY + 11 * HOUR).what, "sleep", `${p.id} ${p.job.key} day ${day}`);
    assert.notEqual(then(p, day * DAY + 3 * HOUR).what, "sleep");
  }
});

test("two who are together are at the same place at the same minute, on the way too", () => {
  let n = 0;
  for (const p of people) weeks.get(p.id).forEach((list, day) => list.forEach((s) => {
    if (s.with == null || s.what === "host" || s.what === "visit") return;
    n++;
    const other = weeks.get(s.with)[day].find((o) => o.from === s.from);
    assert.ok(other && other.to === s.to && other.what === s.what && other.with === p.id && same(other.place, s.place) && (!s.start || same(other.start, s.start)), `${tell(p, s)} with ${s.with}`);
  }));
  assert.ok(n > 2500, `${n} stages together`);
});

test("whoever gets a visit is at home, and the visitor knows them", () => {
  let n = 0;
  for (const p of people) for (const list of weeks.get(p.id)) for (const s of list) if (s.what === "visit") {
    n++;
    const host = byId.get(s.with), { sx, sy } = sectorOf(p.id), at = sectorOf(host.id);
    assert.deepEqual([at.sx, at.sy], [sx, sy]);
    for (let ms = s.from; ms < s.to; ms += 5 * MIN) assert.equal(then(host, ms).what, "host", tell(p, s));
  }
  assert.ok(n > 150, `${n} visits`);
});

test("one dog is never in two places", () => {
  let n = 0;
  for (const p of people) if (p.pet?.kind === "dog" && p.spouse > p.id) for (let day = 0; day <= WEEK; day++) {
    const out = (who) => weeks.get(who.id)[day].filter((s) => s.key === "dog");
    for (const a of out(p)) for (const b of out(byId.get(p.spouse))) { n++; if (a.from < b.to && b.from < a.to) assert.ok(a.with === p.spouse && a.from === b.from, tell(p, a)); }
  }
  assert.ok(n > 0);
});

test("the two officers of a pair walk their shift together, in their beat", () => {
  const officers = people.filter((p) => places.officerOf(p.id));
  assert.equal(officers.length, 48);
  for (const p of officers) {
    const { partner } = places.officerOf(p.id);
    assert.deepEqual(routines.freeDays(p), routines.freeDays(byId.get(partner)));
    for (const list of weeks.get(p.id)) for (const s of list) if (s.what === "work") {
      const other = then(byId.get(partner), s.from);
      assert.ok(other.what === "work" && same(other.place, s.place) && s.with === partner, tell(p, s));
    }
  }
});

test("the same person on the same day, always the same; asked in another order too", () => {
  const again = make();
  for (const p of people.filter((_, i) => i % 9 === 0).reverse()) for (const day of [11, 3]) {
    assert.deepEqual(again.dayOf(p, day), routines.dayOf(p, day));
    assert.deepEqual(again.goalOf(p, day), routines.goalOf(p, day));
  }
});

test("a new place takes some people for some days, and changes nobody else's", () => {
  const near = places.homes.find((h) => h.zone === "restrepo"), church = { key: "church", kind: "church", name: { es: "la iglesia", en: "the church" }, x: near.x, y: near.y, door: null, floors: 1, plate: null, zone: near.zone };
  const grown = make({ places: { ...places, workplaces: () => [...places.workplaces(), church] } });
  let changed = 0, n = 0;
  const brief = (list, only = () => true) => list.filter(only).map((s) => [s.what, s.from, s.to, s.place.x, s.place.y].join()).join(";");
  for (const p of people.filter((_, i) => i % 3 === 0)) for (const day of [2, 6]) {
    n++;
    const a = weeks.get(p.id)[day], b = grown.dayOf(p, day);
    if (brief(a) !== brief(b)) changed++;
    if (!places.officerOf(p.id)) assert.equal(brief(a, (s) => s.what === "work"), brief(b, (s) => s.what === "work"), "they keep their shift"); // the police go by the church too
  }
  assert.ok(changed > 0 && changed < n * 0.15, `${changed} of ${n} days`);
});

const changedAt = (p, ms, what, more = {}) => routines.dayOf(p, Math.floor(ms / DAY), { what, at: ms, ...more });
test("robbed: to the police or home, and no bought meals; hurt: home; free: out of the station and home", () => {
  let out = 0;
  for (const p of people.filter((_, i) => i % 7 === 0)) for (const day of [1, 5]) {
    const at = day * DAY + 11 * HOUR + 20 * MIN, before = routines.dayOf(p, day), was = routines.stageAt(p, at);
    for (const what of ["robbed", "hurt"]) {
      const list = changedAt(p, at, what);
      assert.equal(list[0].from, day * DAY); assert.equal(list.at(-1).to, (day + 1) * DAY);
      list.forEach((s, i) => assert.ok(!i || (s.from === list[i - 1].to && same(s.start ?? s.place, list[i - 1].place)), tell(p, s)));
      if (was.what === "sleep") { assert.deepEqual(list, before); continue; }
      out++;
      assert.deepEqual(list.filter((s) => s.to < at), before.filter((s) => s.to < at));
      const after = list.filter((s) => s.from >= at);
      assert.ok(isHome(p, after.at(-1).place));
      for (const s of after) assert.ok(s.start || isHome(p, s.place) || s.what === "police", tell(p, s));
      if (what === "hurt") assert.ok(after.every((s) => s.start || s.inside), "a hurt one stays in");
    }
    const night = (day - 1) * DAY + 22 * HOUR, seven = day * DAY + 7 * HOUR, list = changedAt(p, seven, "free", { since: night });
    for (const s of list) assert.equal(s.what === "held", s.from < seven);
    assert.ok(isHome(p, list.find((s) => s.from >= seven && !s.start).place) && list.slice(1).every((s, i) => same(s.start ?? s.place, list[i].place)));
    assert.equal(routines.dayOf(p, day - 1, { what: "free", since: night, at: seven }).at(-1).what, "held");
    assert.deepEqual(routines.dayOf(p, day + 2, { what: "free", since: night, at: seven }), routines.dayOf(p, day + 2));
  }
  assert.ok(out > 200);
});

test("the changes of everybody can be given once, for all who ask", () => {
  const p = people.find((q) => q.spouse != null && routines.stageAt(q, DAY + 11 * HOUR).what !== "sleep"), change = { what: "hurt", at: DAY + 11 * HOUR };
  const told = make({ changes: (id) => id === p.id ? change : null });
  assert.deepEqual(told.dayOf(p, 1), routines.dayOf(p, 1, change));
  assert.deepEqual(told.dayOf(byId.get(p.spouse), 1), routines.dayOf(byId.get(p.spouse), 1));
});

test("whoever lost their partner does not go out with them", () => {
  const p = people.find((q) => q.spouse != null && [0, 1, 2, 3, 4, 5, 6].some((d) => routines.goalOf(q, d)?.with === q.spouse));
  const alone = make({ drowned: (id) => id === p.spouse });
  for (let day = 0; day < 14; day++) for (const s of alone.dayOf(p, day)) assert.notEqual(s.with, p.spouse);
});

test("told in both languages, of somebody and by themselves", () => {
  const seen = new Map();
  for (const p of people.filter((_, i) => i % 3 === 0)) for (const day of [0, 4, 6]) for (const s of weeks.get(p.id)[day]) for (const spoken of [false, true]) {
    const { es, en } = routines.sayStage(p, s.from, { spoken });
    for (const text of [es, en]) assert.ok(text && !/undefined|null|NaN|\[|\]|[{}%|/]| {2}|\ba el\b|\bde el\b/.test(text), text);
    assert.match(es, /^[A-ZÁÉÍÓÚ]/); assert.match(en, /^[A-Z]/);
    if (spoken) { assert.doesNotMatch(es, /\b([Vv]a|[Ee]stá|[Ss]alió|[Ll]leva|su espos[oa])\b/, es); assert.doesNotMatch(en, /\b(his|her)\b/, en); }
    else { assert.doesNotMatch(es, /\b([Vv]oy|[Ee]stoy|[Ss]alí|mi espos[oa])\b/, es); assert.doesNotMatch(en, /\b(I'm|my)\b/, en); assert.doesNotMatch(en, p.sex === "f" ? /\bhis\b/ : /\bher\b/, en); }
    seen.set(`${!!s.start} ${s.what} ${s.key} ${s.for?.what} ${s.with != null} ${spoken} ${s.what === "work" ? p.job.key : ""}`, es);
  }
  const all = [...seen.values()].join("\n");
  assert.ok(seen.size > 200, `${seen.size} different ones`);
  for (const text of [/Va para .* con su espos[oa]/, /Está trabajando en la panadería/, /Salió a sacar el perro/, /Hoy descansa/, /Lleva una hoja de vida a/, /Voy para .* con mi espos[oa]/, /en el bus/]) assert.match(all, text);
});

test("they say they are together only when the other one is there", () => {
  const p = people.find((q) => q.spouse != null && routines.dayOf(q, 5).some((s) => s.start && s.with === q.spouse));
  const s = routines.dayOf(p, 5).find((x) => x.start && x.with === p.spouse);
  assert.match(routines.sayStage(p, s.from).es, /con su espos[oa]/);
  const told = make({ changes: (id) => id === p.spouse ? { what: "hurt", at: s.from - 30 * MIN } : null });
  assert.doesNotMatch(told.sayStage(p, s.from).es, /con su espos[oa]/);
});

test("the timetable of the streets says who is outdoors near a place, as asking everybody would", () => {
  const some = people.filter((_, i) => i % 4 === 0), ids = some.map((p) => p.id), table = routines.timetable(ids), out = [];
  assert.equal(table.ready(3), false);
  while (!table.ready(3)) table.step(3 * DAY, 50);
  for (const [x, y] of [[8300, 3800], [10200, 3400], [2600, 3900]]) for (const hour of [0.2, 7.5, 12.25, 18, 23.9]) {
    const ms = (72 + hour) * HOUR, r = 700, n = table.near(x, y, r, ms, out), found = new Set(out.slice(0, n));
    const expected = some.filter((p) => {
      const s = then(p, ms), { start = s.place, place } = s;
      return !s.inside && x >= Math.min(start.x, place.x) - r && x <= Math.max(start.x, place.x) + r && y >= Math.min(start.y, place.y) - r && y <= Math.max(start.y, place.y) + r;
    }).map((p) => p.id);
    assert.deepEqual([...found].sort((a, b) => a - b), expected.sort((a, b) => a - b), `${x},${y} at ${hour}`);
  }
  // Tomorrow is worked out while today is used, and today stays until midnight.
  while (!table.ready(4)) table.step(3 * DAY + 20 * HOUR, 50);
  assert.ok(table.ready(3));
  assert.ok(table.near(8300, 3800, 700, 4 * DAY + 12 * HOUR, out) > 0);
});

test("somebody whose day changed is changed in the timetable", () => {
  const p = people.find((q) => routines.dayOf(q, 2).some((s) => !s.inside && !s.start && s.from > 60 * 12 * MIN + 2 * DAY)), s = routines.dayOf(p, 2).find((x) => !x.inside && !x.start && x.from > 60 * 12 * MIN + 2 * DAY);
  let change = null;
  const told = make({ changes: (id) => id === p.id ? change : null }), table = told.timetable([p.id]), out = [];
  while (!table.ready(2)) table.step(2 * DAY, 1);
  assert.equal(table.near(s.place.x, s.place.y, 10, s.from, out), 1);
  change = { what: "hurt", at: s.from - 200 * MIN };
  table.again(p.id);
  assert.equal(table.near(s.place.x, s.place.y, 10, s.from, out), told.outdoors(p, s.from) ? 1 : 0);
  assert.equal(told.outdoors(p, s.from), false);
});

test("meals are where needs.mjs has them, when there is such a place and it is on their way", () => {
  let bought = 0, there = 0;
  for (const p of people) for (let day = 0; day < WEEK; day++) {
    const planned = mealsOf(p, day), list = weeks.get(p.id)[day];
    for (const name of ["breakfast", "lunch", "supper"]) {
      const s = list.find((x) => x.what === name && !x.start);
      if (!s) continue;
      if (planned[name].place === "home") assert.ok(["home", places.postOf(p.id)?.kind, "away"].includes(s.place.kind) || p.job.at === "street" || p.job.key === "police", tell(p, s));
      else if (places.kinds.includes(planned[name].place) && s.place.kind !== "away") { bought++; there += s.place.kind === planned[name].place; }
    }
  }
  assert.ok(there > bought * 0.6, `${there} of ${bought}`);
});

test("a stage on the way has its way, from where they are to where they go, in the time it takes", () => {
  let n = 0;
  const cell = ({ x, y }) => Math.floor(y / 32) * map.cols + Math.floor(x / 32);
  for (const p of people.filter((_, i) => i % 9 === 0)) for (const s of weeks.get(p.id)[2]) if (s.what === "way" && s.from % DAY && s.to % DAY) {
    const way = routines.wayOf(p, s);
    n++;
    assert.deepEqual([way.cells[0], way.cells.at(-1)], [cell(s.start), cell(s.place)], tell(p, s));
    assert.equal(minutes(s), Math.max(1, Math.ceil(way.length / 80)), tell(p, s));
  }
  assert.ok(n > 500);
});
