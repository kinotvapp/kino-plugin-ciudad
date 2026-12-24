// A day in everybody's life: the 1755 people of homes.json on the city's own map, with the ways they walk.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { yearDayOf } from "../game/calendar.mjs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { HOBBIES, hobbyOn, likesOf, mealsOf } from "../game/needs.mjs";
import { createPlaces } from "../game/places.mjs";
import { HOURS, isOpen } from "../game/prices.mjs";
import { createRoutines } from "../game/routines.mjs";
import { LENT } from "../game/routines-data.mjs";
import { createWays, lawnOf, stopsOf, waitsOf } from "../game/ways.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";
import { createRiders } from "../game/riders.mjs";
import { kerbOf, realTransit } from "./kerb.mjs";

const MIN = 1000, DAY = 1440 * MIN, HOUR = 60 * MIN, WEEK = 7;
const DAYS = Number(process.env.ROUTINE_DAYS ?? 14); // a fortnight has every kind of day; 60 were run once
const map = await loadMap(), kinds = walkKindsOf(map), stops = stopsOf(map, kinds, kerbOf(map));
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { kinds, settled }), ways = createWays({ cols: map.cols, rows: map.rows, kinds, lawn: lawnOf(map), waits: waitsOf(map), stops });
const lookOf = (id) => hash(1, id, 10) % LOOKS.length;
function ask(id, at = places) {
  const house = at.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
  return whoIs({ id, look: lookOf(id), home: at.zoneAt(house.x, house.y), seen: at.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: at.officerOf(id)?.beat ?? false });
}
const people = Object.keys(settled.people).map((id) => ask(+id)), byId = new Map(people.map((p) => [p.id, p])), person = (id) => byId.get(id) ?? null;
const transit = realTransit(map), riders = createRiders({ transit }), make = (more) => createRoutines({ places, ways, stops, riders, person, ...more });
const routines = make();
const same = (a, b) => a.x === b.x && a.y === b.y, mod = (n, m) => (n % m + m) % m;
const isHome = (p, place) => same(place, places.homeOf(p.id));
const DUTY = new Set(["work", "break"]);
const DUTY_HERE = new Set(["work", "break", "lunch"]); // a seller eats at the stall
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
  const POLICE = { day: [360, 1080], night: [1080, 1800] }, SHIFTS = { morning: [360, 840], day: [480, 1020], afternoon: [840, 1140], evening: [1110, 1410], night: [1320, 1800] };
  for (const p of people) {
    const post = places.postOf(p.id);
    if (!post || p.job.kind !== "work" || p.job.at === "street") continue;
    for (let day = 0; day < WEEK; day++) {
      if (routines.freeDays(p).includes(day)) continue;
      const [from, to] = post.turn ? HOURS.stall[post.sells] : (p.job.key === "police" ? POLICE : SHIFTS)[p.job.hours], list = weeks.get(p.id).slice(day, day + 2).flat().filter((s) => DUTY.has(s.what) && s.from >= day * DAY + from * MIN - 1 && s.to <= day * DAY + to * MIN + 1);
      const open = (m) => p.job.key === "police" || isOpen(post.kind, p.job.key, m);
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
    if (s.with == null || s.what === "host" || s.what === "visit" ) return;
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
  assert.equal(officers.length, 48 + 8 * ["candelaria", "fontibon"].filter((beat) => places.homes.some((h) => h.zone === beat)).length);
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

test("ward: in the hospital from since to at, over midnight too, and then home", () => {
  const hospital = places.workplaces().find((w) => w.kind === "hospital");
  let who, change;
  const told = make({ changes: (id) => id === who ? change : null }); // one for all: making one is dear
  for (const p of people.filter((_, i) => i % 7 === 0)) for (const [day, hour] of [[1, 11], [1, 23], [5, 3]]) {
    const since = day * DAY + hour * HOUR, out = since + 5 * HOUR;
    who = p.id; change = { what: "ward", since, at: out };
    for (let ms = since; ms < out; ms += 20 * MIN) {
      const s = told.stageAt(p, ms);
      assert.ok(s.what === "ward" && s.inside && same(s.place, hospital), `${tell(p, s)} at ${clock(ms)}`);
    }
    const after = told.stageAt(p, out);
    assert.ok(after.start ? isHome(p, after.for.place) : isHome(p, after.place), tell(p, after));
    assert.deepEqual([told.sayStage(p, since).es.includes("en el hospital"), /in hospital/i.test(told.sayStage(p, since).en)], [true, true], told.sayStage(p, since).en);
    assert.deepEqual(told.dayOf(p, day + 3), told.dayOf(p, day + 3, null)); // a night life day may begin before they are out
  }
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
    seen.set(`${!!s.start} ${s.what} ${s.key} ${s.for?.what} ${s.with != null} ${spoken} ${s.what === "work" ? p.job.key : ""} ${es.startsWith("Hoy")}`, es); // a day off is told apart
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
  const some = people.filter((_, i) => i % 4 === 0), ids = some.map((p) => p.id), table = make().timetable(ids), out = [];
  assert.equal(table.ready(3), false);
  while (!table.ready(3)) table.step(3 * DAY, 20000);
  for (const [x, y] of [[8300, 3800], [10200, 3400], [2600, 3900]]) for (const hour of [0.2, 7.5, 12.25, 18, 23.9]) {
    const ms = (72 + hour) * HOUR, r = 700, n = table.near(x, y, r, ms, out), found = new Set(out.slice(0, n));
    const expected = some.filter((p) => {
      const s = then(p, ms), { start = s.place, place } = s;
      const [x0, y0, x1, y1] = s.box ?? [Math.min(start.x, place.x), Math.min(start.y, place.y), Math.max(start.x, place.x), Math.max(start.y, place.y)];
      return !s.inside && x >= x0 - r && x <= x1 + r && y >= y0 - r && y <= y1 + r;
    }).map((p) => p.id);
    assert.deepEqual([...found].sort((a, b) => a - b), expected.sort((a, b) => a - b), `${x},${y} at ${hour}`);
  }
  // Tomorrow is worked out while today is used, and today stays until midnight.
  while (!table.ready(4)) table.step(3 * DAY + 20 * HOUR, 20000);
  assert.ok(table.ready(3));
  assert.ok(table.near(8300, 3800, 700, 4 * DAY + 12 * HOUR, out) > 0);
});

test("somebody whose day changed is changed in the timetable", () => {
  const p = people.find((q) => routines.dayOf(q, 2).some((s) => !s.inside && !s.start && s.from > 60 * 12 * MIN + 2 * DAY)), s = routines.dayOf(p, 2).find((x) => !x.inside && !x.start && x.from > 60 * 12 * MIN + 2 * DAY);
  let change = null;
  const told = make({ changes: (id) => id === p.id ? change : null }), table = told.timetable([p.id]), out = [];
  while (!table.ready(2)) table.step(2 * DAY, 4000);
  assert.equal(table.near(s.place.x, s.place.y, 10, s.from, out), 1);
  change = { what: "hurt", at: s.from - 200 * MIN };
  table.again(p.id);
  while (!table.ready(2)) table.step(2 * DAY, 4000);
  assert.equal(table.near(s.place.x, s.place.y, 10, s.from, out), told.outdoors(p, s.from) ? 1 : 0);
  assert.equal(told.outdoors(p, s.from), false);
});

test("meals are where needs.mjs has them, when there is such a place and it is on their way", () => {
  let bought = 0, there = 0, atStall = 0, wanted = 0; // 40 stalls of eight kinds are near only a few: counted apart
  for (const p of people) for (let day = 0; day < WEEK; day++) {
    const planned = mealsOf(p, day), list = weeks.get(p.id)[day];
    for (const name of ["breakfast", "lunch", "supper"]) {
      const s = list.find((x) => x.what === name && !x.start);
      if (!s || s.key === "lunch") continue; // out, on a day off
      if (planned[name].place === "home") assert.ok(["home", places.postOf(p.id)?.kind, "away", "stall"].includes(s.place.kind) || p.job.at === "street" || p.job.key === "police", tell(p, s));
      else if (planned[name].place === "stall" && s.place.kind !== "away") { wanted++; atStall += s.place.kind === "stall"; }
      else if (places.kinds.includes(planned[name].place) && s.place.kind !== "away") { bought++; there += s.place.kind === planned[name].place; }
    }
  }
  assert.ok(there > bought * 0.6, `${there} of ${bought}`);
  assert.ok(atStall > wanted * 0.1, `${atStall} of ${wanted} at a stall`);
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

test("no way at all (a car left across a door): the walk has no way, and whoever something happens to on it starts from where they set out", () => {
  let p, s;
  for (const q of people) if ((s = weeks.get(q.id)[2].find((x) => x.what === "way" && x.from % DAY && x.to % DAY && x.to - x.from > 3 * MIN))) { p = q; break; }
  let shut = false, change = null;
  const told = make({ ways: { ...ways, ask: (...a) => shut ? { trip: null, run: () => true } : ways.ask(...a) }, changes: (id) => id === p.id ? change : null });
  told.dayOf(p, 2);
  shut = true;
  assert.equal(told.wayOf(p, s), null);
  const [q, home] = people.flatMap((q) => weeks.get(q.id)[2].filter((x) => x.what === "way" && x.trip.back).slice(0, 1).map((x) => [q, x]))[0]; // back by the way they came: turned round
  assert.equal(told.wayOf(q, home), null);
  change = { what: "robbed", at: s.from + 2 * MIN };
  const after = told.dayOf(p, 2).find((x) => x.what === "way" && x.from === s.from);
  assert.deepEqual([after.place.x, after.place.y], [s.start.x, s.start.y]);
});

// ---- Second round
const hourOf = (s) => (s.from % DAY) / HOUR, endOf = (s) => hourOf(s) + (s.to - s.from) / HOUR;
const all = (f) => { for (const p of people) weeks.get(p.id).forEach((list, day) => list.forEach((s, i) => f(p, s, day, list, i))); };

test("each pair of officers walks its beat, past open doors only, and no beat is left alone for a day", () => {
  const BEATS = { central: ["centro", "candelaria"], centro: ["centro", "chapinero"] }, zonesOf = (beat) => BEATS[beat] ?? [beat];
  const seen = {}, beats = new Set();
  for (const p of people) {
    const o = places.officerOf(p.id);
    if (!o || p.id > (o.partner ?? Infinity)) continue;
    beats.add(`${o.beat} ${o.shift}`);
    for (let day = 0; day < WEEK; day++) {
      if (routines.freeDays(p).includes(day)) continue;
      const list = weeks.get(p.id).slice(day, day + 2).flat().filter((s) => s.what === "work" && s.from >= (day * 24 + (o.shift === "day" ? 6 : 18)) * HOUR && s.to <= (day * 24 + (o.shift === "day" ? 18 : 30)) * HOUR);
      const spots = new Set(list.map((s) => `${s.place.x},${s.place.y}`)), zones = {};
      assert.ok(spots.size >= 4, `${tell(p, list[0])}: ${spots.size} places`);
      for (const s of list) {
        zones[s.place.zone] = (zones[s.place.zone] ?? 0) + s.to - s.from;
        if (!["police", "police-post"].includes(s.place.kind)) for (const ms of [s.from, s.to - MIN]) assert.ok(isOpen(s.place.kind, null, (ms % DAY) / MIN), tell(p, s));
      }
      for (const beat of ["central", "centro", "restrepo", "sancristobal", "chico", "candelaria", "fontibon"]) {
        const there = zonesOf(beat).reduce((n, z) => n + (zones[z] ?? 0), 0);
        if (there > 3 * HOUR) (seen[`${beat} ${o.shift}`] ??= new Set()).add(day);
      }
    }
  }
  for (const beat of beats) assert.equal(seen[beat]?.size, WEEK, `${beat} on ${[...seen[beat] ?? []]}`);
});

test("the like of the day is done three times in four, when there is a place for it", () => {
  let of = 0, done = 0;
  const by = {}, has = (key) => { const { place } = HOBBIES.find((h) => h.key === key); return place === "home" || places.workplaces().some((w) => w.kind === place && (!w.sells || w.sells === key)); };
  for (const p of people) weeks.get(p.id).forEach((list, day) => {
    for (const s of list) if (s.what === "like" && s.from % DAY) assert.ok([...likesOf(p).weekdays, likesOf(p).weekend].includes(s.key), tell(p, s));
    const h = hobbyOn(p, day);
    if (!h || !has(h.key)) return;
    const did = list.some((s) => s.what === "like" && s.key === h.key), b = by[h.key] ??= [0, 0];
    of++; done += did; b[1]++; b[0] += did;
  });
  assert.ok(done > of * 0.72, `${done} of ${of}`);
  for (const [key, [n, all]] of Object.entries(by)) assert.ok(n > all * 0.4, `${key}: ${n} of ${all}`);
});

test("a day off in the week has the like of the weekend", () => {
  let of = 0, done = 0;
  for (const p of people) if (p.job.kind === "work") for (const day of [0, 1, 2, 3, 4]) if (routines.freeDays(p).includes(day) && !hobbyOn(p, day)) { of++; done += weeks.get(p.id)[day].some((s) => s.key === likesOf(p).weekend); }
  assert.ok(of > 50 && done > of * 0.4, `${done} of ${of}`);
});

test("nobody is by their door at night, and there is light for the sun, the paper, the broom and the plants", () => {
  all((p, s) => {
    if (s.what !== "near") return;
    assert.ok(hourOf(s) >= 5 && endOf(s) <= 22, tell(p, s));
    if (hourOf(s) < 6) assert.equal(s.key, "door", tell(p, s));
    if (["sun", "read", "sweep", "plants", "bike"].includes(s.key)) assert.ok(hourOf(s) >= 6 && endOf(s) <= 18, tell(p, s));
  });
});

test("a day off is not a pendulum: nothing twice by the door, the dog three times at most, and out of the block", () => {
  let off = 0, away = 0;
  for (const p of people) weeks.get(p.id).forEach((list, day) => {
    const keys = list.filter((s) => s.what === "near" && s.key !== "dog").map((s) => s.key), dog = list.filter((s) => s.key === "dog" && !s.start).length;
    assert.ok(dog <= 3, `${p.id} day ${day}: the dog ${dog} times`);
    if (p.job.hours !== "night") assert.equal(new Set(keys).size, keys.length, `${p.id} ${p.job.key} day ${day}: ${keys}`);
    if (!routines.freeDays(p).includes(day)) return;
    off++; away += list.reduce((n, s) => n + (!s.start && s.place.kind !== "home" ? minutes(s) : 0), 0) >= 60;
  });
  assert.ok(away > off * 0.8, `${away} of ${off} days off with an hour or more away from home`);
});

test("no more people at a place than it has room for", () => {
  // a square is one place, whichever of its spots they are at
  const key = (q) => q.kind === "plaza" ? q.name.es : `${q.x},${q.y}`, cells = new Map(), count = new Map();
  for (const w of places.workplaces()) if (w.cells !== undefined) cells.set(key(w), Math.max(w.cells, cells.get(key(w)) ?? 0));
  const roomFor = (q) => Math.max(3, Math.floor(cells.get(key(q)) / (q.kind === "court" ? 2 : 3)));
  all((p, s) => {
    if (s.start || s.inside || s.place.cells === undefined || s.what === "work") return;
    for (let m = Math.ceil(s.from / MIN / 15); m * 15 * MIN < s.to; m++) { const k = `${key(s.place)} ${m}`, e = count.get(k) ?? count.set(k, { n: 0, s, p }).get(k); e.n++; }
  });
  let over = 0, far = 0;
  for (const { n, s, p } of count.values()) { over += n > roomFor(s.place); far += n > roomFor(s.place) * 1.5 + 5; assert.ok(n <= roomFor(s.place) * 2.5 + 5, `${n} at ${s.place.name.es} of ${s.place.zone}, room for ${roomFor(s.place)}: ${tell(p, s)}`); }
  assert.ok(over < count.size * 0.06 && far < count.size * 0.002, `${over} and ${far} of ${count.size} quarters of an hour over their room`);
});

test("those who work from house to house go in when it is a repair, and never work at their own", () => {
  let n = 0;
  all((p, s) => {
    if (p.job.at !== "street" || s.what !== "work" || s.place.kind !== "home") return;
    n++;
    assert.ok(!isHome(p, s.place), tell(p, s));
    assert.equal(s.inside, ["plumber", "electrician", "manicurist"].includes(p.job.key), tell(p, s));
  });
  assert.ok(n > 500);
});

test("whose place the map has not leaves by a stop, or in the TransmiKino by a portal", () => {
  const portals = transit.stops.filter((q) => q.name.startsWith("Portal"));
  let n = 0, out = 0;
  all((p, s) => { if (s.place.kind === "away" && s.what === "work") { n++; const portal = portals.some((q) => same(q, s.place)); out += portal; assert.ok(portal || stops.some((q) => Math.hypot(q.x - s.place.x, q.y - s.place.y) < 32), tell(p, s)); } });
  assert.ok(n > 50 && out > 50 && out < n);
});

test("errands keep their hours where the place has none", () => {
  all((p, s) => { if (s.what === "goal" && s.key === "bench") assert.ok(hourOf(s) >= 7 && endOf(s) <= 18, tell(p, s)); });
});

test("couples have supper together when both are in", () => {
  let both = 0, same_ = 0;
  for (const p of people) if (p.spouse > p.id) weeks.get(p.id).forEach((list, day) => {
    const [a, b] = [list, weeks.get(p.spouse)[day]].map((l) => l.find((s) => s.what === "supper" && s.place.kind === "home"));
    if (!a || !b) return;
    both++; same_ += a.from < b.to && b.from < a.to;
  });
  assert.ok(same_ > both * 0.84, `${same_} of ${both}`);
});

test("robbed near a station they go there first, then home", () => {
  const spot = people.map((p) => ({ p, s: then(p, 2 * DAY + 11 * HOUR) })).find(({ p, s }) => s.what !== "sleep" && !s.start && s.place.kind !== "away" && !isHome(p, s.place));
  const near = places.workplaces().filter((w) => w.kind === "building").reduce((a, b) => Math.hypot(a.x - spot.s.place.x, a.y - spot.s.place.y) < Math.hypot(b.x - spot.s.place.x, b.y - spot.s.place.y) ? a : b);
  const station = { ...near, kind: "police", name: { es: "la estación de policía", en: "the police station" } };
  const told = make({ places: { ...places, workplaces: () => [...places.workplaces().filter((w) => w.kind !== "police"), station] }, changes: (id) => id === spot.p.id ? { what: "robbed", at: 2 * DAY + 11 * HOUR } : null });
  const after = told.dayOf(spot.p, 2).filter((s) => s.from >= 2 * DAY + 11 * HOUR && !s.start);
  assert.equal(after[0].what, "police"); assert.ok(same(after[0].place, station) && isHome(spot.p, after[1].place));
  assert.match(told.sayStage(spot.p, after[0].from).es, /poniendo una denuncia en la estación/);
});

test("the goal and the visitor are only told while they are still true", () => {
  let goals = 0, hosts = 0;
  for (const p of people) {
    const goal = routines.goalOf(p, 2), at = 2 * DAY + 10 * HOUR;
    if (then(p, at).what === "sleep") continue;
    if (goal && goal.from > at + 2 * HOUR && goals < 60) {
      goals++;
      const told = make({ changes: (id) => id === p.id ? { what: "hurt", at } : null });
      assert.equal(told.goalOf(p, 2), null, `${p.id} ${goal.key}`);
      assert.deepEqual(told.goalOf(p, 5), routines.goalOf(p, 5));
    }
    const visit = weeks.get(p.id)[2].find((s) => s.what === "visit" && s.from > at + 2 * HOUR);
    if (visit && hosts < 10) {
      hosts++;
      const host = byId.get(visit.with), told = make({ changes: (id) => id === p.id ? { what: "hurt", at } : null });
      assert.match(routines.sayStage(host, visit.from + MIN).es, /^Tiene visita/);
      assert.doesNotMatch(told.sayStage(host, visit.from + MIN).es, new RegExp(p.first));
    }
  }
  assert.ok(goals === 60 && hosts > 3, `${goals} ${hosts}`);
});

test("the drowned visit nobody, and nobody waits for them", () => {
  const visits = [];
  all((p, s, day) => { if (s.what === "visit" && s.from % DAY) visits.push([p, s, day]); });
  for (const [p, s, day] of visits.slice(0, 12)) {
    const told = make({ drowned: (id) => id === p.id });
    assert.ok(!told.dayOf(byId.get(s.with), day).some((x) => x.what === "host" && x.with === p.id), tell(p, s));
  }
});

test("again: a timetable forgets who is gone and what they had planned with others", () => {
  let gone = null;
  const pair = people.find((q) => q.spouse > q.id && weeks.get(q.id)[2].some((s) => s.with === q.spouse && !s.inside && !s.start && s.place.kind !== "home"));
  const s = weeks.get(pair.id)[2].find((x) => x.with === pair.spouse && !x.inside && !x.start && x.place.kind !== "home");
  const told = make({ drowned: (id) => id === gone }), ids = [pair.id, pair.spouse], table = told.timetable(ids), out = [];
  while (!table.ready(2)) table.step(2 * DAY, 4000);
  assert.equal(table.near(s.place.x, s.place.y, 10, s.from, out), 2);
  gone = pair.spouse;
  for (const id of ids) table.again(id);
  while (!table.ready(2)) table.step(2 * DAY, 4000);
  assert.ok(!out.slice(0, table.near(s.place.x, s.place.y, 10, s.from, out)).includes(gone));
  assert.ok(told.dayOf(pair, 2).every((x) => x.with !== gone));
});

test("on their birthday there is cake at home, at one hour or another, with their partner, and neighbours who bring theirs", () => {
  let parties = 0, of = 0, married = 0, couples = 0, together = 0, building = 0;
  const hours = {}, sizes = {};
  for (const p of people) {
    const day = yearDayOf(p.id);
    if (day > 40 || day < 1 || p.job.hours === "night") continue;
    of++;
    const s = routines.dayOf(p, day).find((x) => x.what === "party" && x.host === p.id);
    if (!s) continue; // or it is that of their partner, born on the same day
    parties++; hours[Math.floor(hourOf(s))] = (hours[Math.floor(hourOf(s))] ?? 0) + 1;
    assert.ok(isHome(p, s.place) && hourOf(s) >= 15 && minutes(s) >= 90, tell(p, s));
    const said = routines.sayStage(p, s.from + MIN);
    assert.match(said.es, /^Está celebrando su cumpleaños/); assert.match(said.es, /con torta$/);
    if (p.spouse != null) {
      couples++;
      const o = routines.dayOf(byId.get(p.spouse), day).find((x) => x.what === "party" && x.host === p.id);
      if (o) { married++; assert.ok(same(o.place, s.place) && o.from === s.from && o.with === p.id && s.with === p.spouse); assert.match(routines.sayStage(byId.get(p.spouse), o.from).es, /el cumpleaños de su espos/); }
    }
    let guests = 0;
    for (const q of people) if (q.id !== p.id && q.id !== p.spouse && Math.abs(sectorOf(q.id).sx - sectorOf(p.id).sx) < 3 && Math.abs(sectorOf(q.id).sy - sectorOf(p.id).sy) < 3) {
      const list = routines.dayOf(q, day), g = list.find((x) => x.what === "party" && x.host === p.id);
      if (!g) continue;
      guests++;
      assert.ok(same(g.place, s.place) && g.from >= s.from && g.to <= s.to, tell(q, g));
      assert.match(routines.sayStage(q, g.from + MIN).es, new RegExp(`cumpleaños de ${p.first}`));
      assert.match(routines.goalOf(q, day).why.es, new RegExp(`^al cumpleaños de ${p.first}`));
      if (isHome(q, g.place)) building++;
      if (g.with != null) {
        together++;
        const o = routines.dayOf(byId.get(g.with), day), way = list.find((x) => x.start && x.for.what === "party");
        assert.ok(g.with === q.spouse && o.some((x) => x.what === "party" && x.host === p.id && x.with === q.id && x.from === g.from));
        if (way) assert.ok(way.with === q.spouse && o.some((x) => x.start && x.from === way.from && same(x.start, way.start) && x.with === q.id), tell(q, way));
      }
    }
    sizes[guests] = (sizes[guests] ?? 0) + 1;
  }
  assert.ok(of > 60 && parties > of * 0.8, `${parties} parties of ${of}`);
  assert.ok(married > couples * 0.7, `${married} of ${couples} with their partner`);
  for (const h of [15, 16, 17, 18, 19, 20]) assert.ok(hours[h] > parties * 0.05 && hours[h] < parties * 0.35, `at ${h}:00 of ${JSON.stringify(hours)}`);
  assert.ok(Object.keys(sizes).every((n) => n <= 6) && [1, 2, 3, 4, 5].every((n) => sizes[n] > 0), JSON.stringify(sizes));
  assert.ok(together > parties * 0.3 && building > 0, `${together} came with their partner, ${building} from the same building`);
});

test("on pay day many go to the bank or do the shopping", () => {
  const share = (day) => people.filter((p) => routines.dayOf(p, day).some((s) => (s.key === "bank" || s.key === "groceries") && !s.start)).length / people.length;
  const pay = share(30), usual = share(37); // two Wednesdays
  assert.ok(pay > 0.25 && pay > usual * 1.7, `${pay} on pay day, ${usual} a week later`);
});

test("they leave later instead of waiting, and never go from a stop to the same stop", () => {
  let waits = 0, long = 0, longest = 0;
  all((p, s) => {
    if (s.start && s.what !== "stop") assert.ok(!same(s.start, s.place), tell(p, s));
    if (s.what !== "wait") return;
    waits++; long += minutes(s) > 30;
    if (s.from % DAY && s.to % DAY) longest = Math.max(longest, minutes(s));
  });
  assert.ok(longest <= 60, `a wait of ${longest} minutes`);
  assert.ok(waits < people.length * 8 * 0.06, `${waits} waits`);
  assert.ok(long < people.length * 8 * 0.01, `${long} of them over half an hour`);
});

test("whoever goes by bus waits at the stop for it, most of the time it takes and half an hour at most, and says so", () => {
  let rides = 0, waited = 0;
  for (const p of people.filter((_, i) => i % 5 === 0)) for (const day of [1, 5]) weeks.get(p.id)[day].forEach((s, i, list) => {
    if (s.what === "bus" && s.from % DAY && list[i - 1].from % DAY && minutes(s) > 5 && !s.ride) {
      const stop = list[i - 1];
      assert.ok(stop.what === "stop" && !stop.inside && same(stop.place, s.start) && stop.to === s.from && minutes(stop) <= 30 && minutes(s) >= 5, tell(p, s));
      rides++; waited += minutes(stop);
    }
    if (s.what === "stop") { const { es, en } = routines.sayStage(p, s.from); assert.match(es, s.ride ? /^Está esperando el TransmiKino\. V/ : /^Está esperando el bus\. \S/); assert.match(en, s.ride ? /^Waiting for the TransmiKino\. On (his|her) way / : /^Waiting for the bus\. \S/); }
  });
  assert.ok(rides > 100 && waited / rides > 15, `${rides} rides, ${waited / rides} minutes at the stop`);
});

test("who lives and works along a line takes it to work and back: on foot to the station, a wait there, the ride, on foot again", () => {
  const who = new Set(), from = {};
  let morning = 0, out = 0;
  for (const p of people) weeks.get(p.id)[1].forEach((s, i, list) => {
    if (s.what !== "bus" || !s.ride || !(s.from % DAY)) return;
    who.add(p.id);
    const { ride } = s, before = list[i - 1], after = list[i + 1], home = s.for.what !== "work" && s.for.what !== "break", hour = s.from % DAY / HOUR;
    assert.ok(home || same(s.for.place, routines.dayOf(p, 1).find((x) => x.what === "work").place), tell(p, s));
    assert.equal(minutes(s), ride.min);
    if (!same(s.start, ride.out && home ? ride.on : {})) assert.ok(before.what === "stop" && before.ride === ride && minutes(before) === 50 && same(before.place, ride.on), tell(p, s));
    if (ride.out) out++; else assert.ok(after.what === "way" && after.off === ride && same(after.start, ride.off) || same(s.place, s.for.place), tell(p, s));
    for (const w of [list[i - 2], after]) if (w?.what === "way" && w.for === s.for) assert.ok(routines.wayOf(p, w).length <= 100 * 32 && Math.abs(routines.wayOf(p, w).length / 80 - minutes(w)) <= 1, tell(p, w));
    if (hour >= 5 && hour < 9) { morning++; from[ride.on.name] = (from[ride.on.name] ?? 0) + 1; }
  });
  assert.ok(who.size > 45 && who.size < 300 && morning > 30 && out > 20, `${who.size} people, ${morning} in the morning, ${out} out of town or back: ${JSON.stringify(from)}`);
  assert.ok(people.filter((p) => who.has(p.id)).every((p) => !p.officer && p.job.hours !== "night"));
  for (const p of people) if (who.has(p.id)) { const s = weeks.get(p.id)[1].find((x) => x.what === "stop" && x.ride); if (s) assert.ok(hourOf(s) >= 4.4, `at the station before the buses run: ${tell(p, s)}`); }
});

test("small things that would sound odd", () => {
  all((p, s, day, list) => {
    if (s.key === "groceries" && s.n === 1) { const supper = list.find((x) => x.what === "supper" && !x.start && x.from % DAY); /* not the end of last night's */ assert.ok(!supper || s.from < supper.from, `shopping for supper after it: ${tell(p, s)}`); }
    if (s.key === "groceries" && !s.start) { const cooks = list.find((x) => x.key === "cooking"); assert.ok(!cooks || s.from < cooks.from, `shopping after cooking: ${tell(p, s)}`); }
  });
  for (const p of people.filter((_, i) => i % 2 === 0)) for (const day of [0, 5]) for (const s of weeks.get(p.id)[day]) {
    const { es, en } = routines.sayStage(p, s.from);
    assert.doesNotMatch(es, /(barriendo|patrullando|recogiendo|entregando).*bus|con (un amigo|una amiga).*con (su|mi) espos|; v[ao]/, es);
    assert.doesNotMatch(en, /, by bus|with a friend.*with (his|her)/, en);
    if (s.what === "bus") { assert.match(es, s.ride ? /en TransmiKino/ : /en el bus/); assert.match(en, s.ride ? /TransmiKino/ : /bus/); }
  }
});

test("the timetable finds those on a way that leaves the straight line", () => {
  const p = people.find((q) => weeks.get(q.id)[2].some((s) => far(q, s))), s = weeks.get(p.id)[2].find((x) => far(p, x)), table = make().timetable([p.id]), out = [];
  function far(q, s) { return s.what === "way" && s.from % DAY && outside(q, s) > 500; }
  function outside(q, s) { if (minutes(s) < 20) return 0; const m = middle(q, s); return Math.max(Math.min(s.start.x, s.place.x) - m.x, m.x - Math.max(s.start.x, s.place.x), Math.min(s.start.y, s.place.y) - m.y, m.y - Math.max(s.start.y, s.place.y)); }
  function middle(q, s) { return ways.alongWay(routines.wayOf(q, s), Math.floor(minutes(s) / 2) * 80, {}); }
  while (!table.ready(2)) table.step(2 * DAY, 4000);
  const m = middle(p, s);
  assert.equal(table.near(m.x, m.y, 200, s.from + Math.floor(minutes(s) / 2) * MIN, out), 1, tell(p, s));
});

test("a frame looks at no more states than it may, those near Kino first, and nobody asked for is worked out in between", () => {
  let looked = 0, atOnce = 0;
  const watched = { ...ways, wayBetween: (...a) => { atOnce++; return ways.wayBetween(...a); }, tripBetween: (...a) => { atOnce++; return ways.tripBetween(...a); }, ask: (...a) => { const q = ways.ask(...a); return { run: (n) => { looked += n; return q.run(n); }, get trip() { return q.trip; } }; } };
  const some = people.filter((_, i) => i % 12 === 0), told = make({ ways: watched }), table = told.timetable(some.map((p) => p.id)), out = [], kino = places.homeOf(some.at(-1).id);
  const first = [];
  for (let k = 0; !table.ready(2); k++) {
    looked = 0;
    table.step(2 * DAY + 9 * HOUR, 200, kino.x, kino.y);
    assert.ok(looked <= 200, `${looked} states in a frame`);
    if (first.length < 10) for (const p of some) if (!first.includes(p) && !told.stageAt(p, 2 * DAY + 9 * HOUR).simple) first.push(p);
    if (k % 400 === 0) for (const p of some.slice(0, 40)) { const { es, en } = told.sayStage(p, 2 * DAY + 9 * HOUR); assert.ok(es && en); told.goalOf(p, 2); table.near(kino.x, kino.y, 600, 2 * DAY + 9 * HOUR, out); }
    assert.ok(k < 1e6);
  }
  assert.equal(atOnce, 0, "a whole search at once");
  const off = (p) => Math.min(...[places.homeOf(p.id), places.postOf(p.id)].filter(Boolean).map((q) => Math.abs(q.x - kino.x) + Math.abs(q.y - kino.y))), median = some.map(off).sort((a, b) => a - b)[some.length >> 1];
  assert.ok(first.slice(0, 10).filter((p) => off(p) < median).length >= 8, "the nearest are not the first");
  for (const p of some.slice(0, 60)) for (const hour of [9, 12.5, 15, 18.2, 21]) {
    const [a, b] = [told.stageAt(p, 2 * DAY + hour * HOUR), then(p, 2 * DAY + hour * HOUR)];
    assert.deepEqual([a.what, a.key, a.from, a.place], [b.what, b.key, b.from, b.place], tell(p, b));
  }
});

test("whoever is not worked out yet is asleep, at work or at home", () => {
  const some = people.filter((_, i) => i % 5 === 0), told = make();
  told.timetable(some.map((p) => p.id));
  let right = 0;
  for (const p of some) {
    const list = told.dayOf(p, 2);
    assert.deepEqual([list[0].from, list.at(-1).to], [2 * DAY, 3 * DAY]);
    if (!list[0].simple) continue; // they do not go anywhere that day
    list.forEach((s, i) => assert.ok(s.simple && s.inside && s.to > s.from && (!i || s.from === list[i - 1].to) && ["sleep", "home", "work"].includes(s.what), tell(p, s)));
    right += ["sleep", "home", "work", "near", "break"].includes(then(p, 2 * DAY + 3 * HOUR).what) && told.stageAt(p, 2 * DAY + 3 * HOUR).what === then(p, 2 * DAY + 3 * HOUR).what;
    assert.equal(told.goalOf(p, 2), null);
  }
  assert.ok(right > some.length * 0.9, `${right} of ${some.length} right at three in the morning`);
});

test("before midnight the timetable has today and tomorrow, and after it goes on", () => {
  const ids = people.slice(0, 60).map((p) => p.id), table = make().timetable(ids);
  for (let k = 0; k < 200000 && !(table.ready(2) && table.ready(3)); k++) table.step(2 * DAY + 20 * HOUR, 2000);
  assert.ok(table.ready(2) && table.ready(3));
  table.step(3 * DAY, 200);
  assert.ok(table.ready(3) && !table.ready(2));
});

test("whoever works indoors all day goes out for some air, and sleeps before a first night", () => {
  let naps = 0;
  for (const p of people) {
    const post = places.postOf(p.id);
    for (let day = 1; day < WEEK; day++) {
      if (routines.freeDays(p).includes(day)) continue;
      const list = weeks.get(p.id)[day];
      if (post && p.job.at !== "street" && p.job.hours === "day" && ["office", "banco", "tienda", "drogueria"].includes(post.kind)) assert.ok(list.some((s) => (s.what === "break" || s.key === "kids") && !s.inside), `${p.id} ${p.job.key} day ${day}`);
      if (p.job.hours === "night" && routines.freeDays(p).includes(day - 1)) { naps++; assert.ok(list.some((s) => s.what === "sleep" && hourOf(s) >= 10 && minutes(s) >= 120), `${p.id} ${p.job.key} day ${day}: no nap`); }
    }
  }
  assert.ok(naps > 20);
});

test("a turn of work and air never runs past the lunch or the end of the shift", () => {
  // Rare: one day in some fifty thousand; days 120 to 139 have two in this city, by those who work at home.
  for (const p of people) if (p.job.at === "home" && p.job.kind === "work") {
    let last = null;
    for (let day = 120; day < 140; day++) for (const s of routines.dayOf(p, day)) { assert.ok(s.to > s.from && (!last || last.to === s.from), tell(p, s)); last = s; }
  }
});

// ---- Third round
test("on a working day four in ten are outdoors, and no more than one in six by their door", () => {
  let n = 0, out = 0, near = 0, night = 0, nights = 0;
  for (const p of people) for (const day of [1, 2, 3]) for (let m = 10; m < 1440; m += 20) {
    const s = then(p, day * DAY + m * MIN);
    if (m >= 420 && m < 1140) { n++; out += !s.inside; near += s.what === "near"; } else { nights++; night += !s.inside; }
  }
  // 37.9 with Fontibón: 38.0 of those before, 35.8 of its 175 newcomers, 13 of them drivers of airport taxis, who count as inside.
  assert.ok(out > n * 0.375, `${(out / n * 100).toFixed(1)} % outdoors`);
  assert.ok(near < n * 0.17, `${(near / n * 100).toFixed(1)} % by their door`);
  assert.ok(night < nights * 0.13, `${(night / nights * 100).toFixed(1)} % at night`);
});

test("open trades are half their shift at the front, crafts at their door by daylight, nannies in the park with the children", () => {
  const FRONT = ["mechanic", "workshop-owner", "cobbler", "florist", "market"], CRAFTS = ["tailor", "carpenter", "artisan", "restorer"], sum = {};
  for (const p of people) {
    const group = FRONT.includes(p.job.key) && places.postOf(p.id) ? "front" : CRAFTS.includes(p.job.key) ? "craft" : p.job.key === "nanny" ? "nanny" : null;
    if (group) for (let day = 0; day < WEEK; day++) for (const s of weeks.get(p.id)[day]) if (s.what === "work") {
      const e = sum[group] ??= { in: 0, out: 0 };
      e[s.inside ? "in" : "out"] += minutes(s);
      if (s.inside) continue;
      if (group === "nanny") assert.ok(["park", "playground"].includes(s.place.kind), tell(p, s));
      else assert.ok(s.key === "front" && (group === "craft" ? isHome(p, s.place) : same(s.place, places.postOf(p.id))), tell(p, s));
      if (group === "craft") assert.ok(hourOf(s) >= 6 && endOf(s) <= 18, tell(p, s));
      assert.doesNotMatch(routines.sayStage(p, s.from).es, /oficina|desde la casa/);
    }
  }
  for (const group of ["front", "craft"]) { const e = sum[group], share = e.out / (e.in + e.out); assert.ok(share > 0.4 && share < 0.6, `${group}: ${share}`); }
  assert.ok(sum.nanny.out / (sum.nanny.in + sum.nanny.out) > 0.17, JSON.stringify(sum.nanny));
});

test("the sellers of hot dogs are at the carts of the map while the stalls do not come", () => {
  const carts = places.workplaces().filter((w) => w.cart);
  assert.ok(carts.length >= 5 && carts.every((w) => w.sells === "hot-dogs"));
  let n = 0;
  for (const p of people) if (p.job.key === "hot-dogs") for (const list of weeks.get(p.id)) for (const s of list) if (s.what === "work") { n++; assert.ok(!s.inside && carts.some((w) => same(w, s.place)), tell(p, s)); }
  assert.ok(n > 30);
  for (const p of people) if (p.job.place === "stall" && p.job.key !== "hot-dogs" && !places.postOf(p.id)) assert.ok(weeks.get(p.id).flat().every((s) => s.place.kind !== "stall" || s.what !== "work"));
});

test("each has their own four or five things to do by the door, for good, and fit for their years", () => {
  const sets = new Set();
  for (const p of people.filter((_, i) => i % 4 === 0)) {
    const keys = new Set();
    for (const day of [...Array(WEEK + 1).keys(), 40, 41, 90, 91, 200, 201]) for (const s of day <= WEEK ? weeks.get(p.id)[day] : routines.dayOf(p, day)) if (s.what === "near" && s.key !== "dog") {
      keys.add(s.key);
      if (s.key === "bike") assert.ok(p.age <= 60 && hourOf(s) >= 8, tell(p, s));
      if (["game", "radio"].includes(s.key)) assert.ok(p.age >= 35, tell(p, s));
    }
    assert.ok(keys.size <= 5, `${p.id}: ${[...keys]}`);
    sets.add([...keys].sort().join());
  }
  assert.ok(sets.size > 60, `${sets.size} ways of being by the door`);
});

test("many hurt on their way at once are all told right again", () => {
  const at = 2 * DAY + 17 * HOUR + 12 * MIN, some = people.filter((p) => { const s = then(p, at); return s.what === "way" && s.to - at > 2 * MIN; }).slice(0, 90), hurt = new Set();
  assert.equal(some.length, 90);
  const told = make({ changes: (id) => hurt.has(id) ? { what: "hurt", at } : null }), table = told.timetable(some.map((p) => p.id));
  while (!table.ready(2)) table.step(at, 4000);
  for (const p of some) { hurt.add(p.id); table.again(p.id); }
  for (let k = 0; k < 20000 && !table.ready(2); k++) table.step(at, 400);
  assert.ok(table.ready(2));
  for (const p of some) for (const ms of [at + MIN, at + 2 * HOUR]) assert.ok(!told.stageAt(p, ms).simple, `${p.id} is lost`);
});

test("the order follows Kino when he moves", () => {
  const some = people.filter((_, i) => i % 6 === 0), told = make(), table = told.timetable(some.map((p) => p.id)), now = 2 * DAY + 9 * HOUR;
  const off = (p, k) => Math.min(...[places.homeOf(p.id), places.postOf(p.id)].filter(Boolean).map((q) => Math.abs(q.x - k.x) + Math.abs(q.y - k.y))), done = (p) => !told.stageAt(p, now).simple;
  const a = places.homes.find((h) => h.zone === "chico"), b = places.homes.find((h) => h.zone === "sancristobal");
  for (let k = 0; some.filter(done).length < 20; k++) table.step(now, 400, a.x, a.y);
  const left = some.filter((p) => !done(p)).sort((p, q) => off(p, b) - off(q, b)).slice(0, 15);
  for (let k = 0; k < 60000 && some.filter(done).length < 60; k++) table.step(now, 400, b.x, b.y);
  assert.ok(left.filter(done).length >= 12, `${left.filter(done).length} of the 15 nearest to where he is now`);
});

test("on days off the parks and courts have people all day, not all at one hour", () => {
  const by = Array(24).fill(0);
  let n = 0;
  all((p, s, day) => { if (s.what === "like" && s.place.cells !== undefined && s.with == null && routines.freeDays(p).includes(day)) { n++; by[Math.floor(hourOf(s) / 2)]++; } });
  for (const part of [4, 5, 6, 7, 8]) assert.ok(by[part] > n * 0.08, `${part * 2}:00: ${by[part]} of ${n}`);
});

test("whoever works at home steps out to the bakery, the shop or a bench in between", () => {
  let days = 0, trips = 0;
  const kinds = new Set();
  for (const p of people) if (p.job.at === "home" && p.job.hours === "day") for (let day = 0; day < WEEK; day++) if (!routines.freeDays(p).includes(day)) {
    days++;
    for (const s of weeks.get(p.id)[day]) if (s.what === "goal" && hourOf(s) >= 8 && endOf(s) <= 17) { trips++; kinds.add(s.key); }
  }
  assert.ok(trips > days * 0.7 && kinds.size >= 4, `${trips} in ${days} days: ${[...kinds]}`);
});

// ---- The 40 stalls of the map and their sellers, over the first week
const stalls = places.workplaces().filter((w) => w.kind === "stall" && !w.cart), crew = new Map(stalls.map((w) => [w.key, []]));
for (const p of people) { const post = places.postOf(p.id); if (post?.kind === "stall") crew.get(stalls.find((w) => same(w, post)).key).push(p); }
const openMs = (w, day) => { const [from, to] = HOURS.stall[w.sells]; return [day * DAY + from * MIN, day * DAY + to * MIN]; };
const stageOf = (p, day) => weeks.get(p.id)[day];

test("each stall is attended by turns through its hours, never by both; whoever sells stands at `seller`", () => {
  const share = { two: [0, 0], one: [0, 0] };
  for (const w of stalls) {
    const sellers = crew.get(w.key);
    for (let day = 0; day < WEEK; day++) {
      const [open, close] = openMs(w, day), there = sellers.map((p) => stageOf(p, day).filter((s) => !s.start && s.place.kind === "stall" && DUTY_HERE.has(s.what) && same(s.place, w.seller)));
      for (const [i, list] of there.entries()) for (const s of list) {
        assert.ok(s.from >= open && s.to <= close, `closed: ${tell(sellers[i], s)}`);
        for (const other of there.slice(i + 1).flat()) assert.ok(s.to <= other.from || other.to <= s.from, `two at once: ${tell(sellers[i], s)}`);
      }
      const attended = there.flat().reduce((sum, s) => sum + s.to - s.from, 0), turn = sellers.length === 2 ? "two" : "one";
      if (turn === "two" || attended) { share[turn][0] += attended; share[turn][1] += close - open; }
    }
  }
  assert.equal(stalls.length, 43);
  for (const [turn, [done, of]] of Object.entries(share)) assert.ok(!of || done / of >= 0.95, `${turn}: ${(done / of * 100).toFixed(1)} %`);
});

test("who buys stands at `buyers`, on the pavement, and only while the stall is open", () => {
  const byCell = (q) => `${q.x},${q.y}`, buyers = new Map(stalls.flatMap((w) => w.buyers.map((b) => [byCell(b), w]))), sellers = new Map(stalls.map((w) => [byCell(w.seller), w]));
  let bought = 0;
  for (const p of people) for (let day = 0; day < WEEK; day++) for (const s of stageOf(p, day)) {
    if (s.start || s.place.kind !== "stall") continue;
    const at = byCell(s.place), own = places.postOf(p.id);
    if (sellers.has(at)) assert.ok(own && same(own, s.place), `behind a counter: ${tell(p, s)}`);
    const w = buyers.get(at);
    if (!w) continue;
    bought++;
    const [open, close] = openMs(w, day);
    assert.ok(s.from >= open && s.to <= close, `closed: ${tell(p, s)}`);
  }
  assert.ok(bought > 100, String(bought));
});

test("the ten hot dog carts are lent by turns too: two sellers at most, never both", () => {
  const carts = places.workplaces().filter((w) => w.cart), sellers = people.filter((p) => p.job.key === "hot-dogs" && !places.postOf(p.id));
  assert.deepEqual([...LENT], sellers.map((p) => p.id).sort((a, b) => a - b), "LENT (game/routines-data.mjs) is out of date");
  let attended = 0, open = 0, borrowers = 0;
  for (const w of carts) {
    const crew = sellers.filter((p) => weeks.get(p.id).flat().some((s) => s.what === "work" && same(s.place, w)));
    borrowers += crew.length;
    assert.ok(crew.length >= 1 && crew.length <= 2, `${crew.length} at ${w.key}`);
    for (let day = 0; day < WEEK; day++) {
      const [from, to] = openMs(w, day), there = crew.map((p) => stageOf(p, day).filter((s) => !s.start && DUTY_HERE.has(s.what) && same(s.place, w)));
      for (const [i, list] of there.entries()) for (const s of list) {
        assert.ok(s.from >= from && s.to <= to, `closed: ${tell(crew[i], s)}`);
        for (const other of there.slice(i + 1).flat()) assert.ok(s.to <= other.from || other.to <= s.from, `two at once: ${tell(crew[i], s)}`);
      }
      const ms = there.flat().reduce((sum, s) => sum + s.to - s.from, 0);
      if (crew.length === 2) assert.equal(ms, to - from, `${w.key} day ${day}`);
      attended += ms; open += to - from;
    }
  }
  assert.equal(borrowers, Math.min(sellers.length, 2 * carts.length));
  assert.ok(attended / open >= 0.8, `${(attended / open * 100).toFixed(1)} %`);
});

// ---- Fix round of the stalls' review
const allStalls = places.workplaces().filter((w) => w.kind === "stall");
const everyStage = (f) => { for (const p of people) for (let day = 0; day < WEEK; day++) for (const s of stageOf(p, day)) f(p, s, day); };

test("when one of a crew drowns the other rests as anybody, at once and after a restart", () => {
  for (const w of [allStalls.find((x) => !x.cart && crew.get(x.key).length === 2), allStalls.find((x) => x.cart && people.filter((p) => p.job.key === "hot-dogs" && [0, 1].some((d) => stageOf(p, d).some((s) => s.what === "work" && same(s.place, x.seller)))).length === 2)]) {
    const two = people.filter((p) => places.postOf(p.id)?.turn === undefined ? w.cart && p.job.key === "hot-dogs" && stageOf(p, 0).concat(stageOf(p, 1)).some((s) => s.what === "work" && same(s.place, w.seller)) : same(places.postOf(p.id), w.seller));
    assert.equal(two.length, 2, w.key);
    const [a, b] = two, gone = new Set(), told = make({ drowned: (id) => gone.has(id) }), days = (r) => Array.from({ length: 14 }, (_, d) => r.dayOf(b, d).some((s) => s.what === "work" && same(s.place, w.seller)));
    const before = days(told);
    gone.add(a.id);
    told.timetable([a.id, b.id]).again(a.id);
    const after = days(told);
    assert.ok(after.filter(Boolean).length > before.filter(Boolean).length + 2, `${w.key}: ${after.filter(Boolean).length} days`);
    assert.deepEqual(days(make({ drowned: (id) => id === a.id })), after);
  }
});

test("over a fortnight every stall sees four buyers a week or more, and never a crowd", () => {
  const perStall = new Map(allStalls.map((w) => [w.key, []])), at = new Map(allStalls.flatMap((w) => w.buyers.map((b) => [`${b.x},${b.y}`, w.key])));
  for (const p of people) for (let day = 0; day < 2 * WEEK; day++) for (const s of routines.dayOf(p, day)) {
    if (s.start || s.place.kind !== "stall" || DUTY_HERE.has(s.what) && same(s.place, places.postOf(p.id) ?? {})) continue;
    perStall.get(at.get(`${s.place.x},${s.place.y}`))?.push([s.from, 1], [s.to, -1]);
  }
  const few = [], crowded = [];
  for (const [key, list] of perStall) {
    let n = 0, most = 0;
    for (const [, v] of list.sort((a, b) => a[0] - b[0] || a[1] - b[1])) most = Math.max(most, n += v);
    if (list.length / 2 < 8) few.push(`${key} ${list.length / 2}`);
    if (most > 10) crowded.push(`${key} ${most}`);
  }
  for (const key of ["stall 7824,1642", "stall 12688,2762", "stall 7344,234"]) if (perStall.get(key).length / 2 < 15) few.push(`${key} ${perStall.get(key).length / 2}`);
  assert.deepEqual([few, crowded], [[], []]);
});

test("a stall is named by what it sells", () => {
  const names = new Set(allStalls.filter((w) => !w.cart).map((w) => w.name.es));
  assert.equal(names.size, 8);
  assert.ok(names.has("el puesto de helados"), [...names].join());
});

test("nobody at a stall is said to eat in the street, and nobody has breakfast after lunch", () => {
  const late = [];
  for (const p of people) for (let day = 0; day < WEEK; day++) {
    const list = stageOf(p, day), lunch = list.find((s) => s.what === "lunch" && !s.start), breakfast = list.find((s) => s.what === "breakfast" && !s.start && s.from % DAY);
    if (lunch && breakfast && breakfast.from > lunch.from && lunch.from % DAY > 9 * HOUR) late.push(tell(p, breakfast));
    for (const s of list) if (!s.start && s.place.kind === "stall" && s.what in { breakfast: 1, lunch: 1, supper: 1 }) assert.doesNotMatch(routines.sayStage(p, s.from).es, /en la calle/, tell(p, s));
  }
  assert.deepEqual(late, []);
});

test("the first break of a shift is not everybody's at once", () => {
  const starts = new Map();
  for (const p of people) if (p.job.at !== "home") {
    const first = stageOf(p, 2).find((s) => s.what === "break" && !s.start && s.from % DAY < 12 * HOUR);
    if (first) { const q = Math.floor(first.from % DAY / (15 * MIN)); starts.set(q, (starts.get(q) ?? 0) + 1); }
  }
  const total = [...starts.values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.max(...starts.values()) < total * 0.25, `${Math.max(...starts.values())} of ${total}`);
});

test("who sells in the open at a plaza takes turns by day, and two pairs of police at most are in one view", () => {
  for (const p of people) if (places.postOf(p.id)?.kind === "plaza") assert.ok(routines.freeDays(p).length >= 7, `${p.id} ${p.job.key}`);
  let worst = "";
  let most = 0;
  for (let ms = 2 * DAY; ms < 4 * DAY; ms += 30 * MIN) {
    const out = [];
    for (const p of people) {
      const o = places.officerOf(p.id);
      if (!o) continue;
      const s = then(p, ms);
      if (s.what === "work" && !s.inside && !s.start) out.push([Math.min(p.id, o.partner ?? p.id), s.place]);
    }
    for (const [, at] of out) {
      const here = new Set(out.filter(([, q]) => Math.abs(q.x - at.x) <= 368 && Math.abs(q.y - at.y) <= 168).map(([pair]) => pair));
      if (here.size > most) { most = here.size; worst = `${clock(ms)} at ${at.x},${at.y}: ${[...here]}`; }
    }
  }
  assert.ok(most <= 2, worst);
});

// ---- Second look at the stalls
test("no time is without a stage between two things at the same stall", () => {
  const list = routines.dayOf(byId.get(2420), 47);
  list.forEach((s, i) => i && assert.equal(s.from, list[i - 1].to, tell(byId.get(2420), s)));
});

test("a night pair goes round at night, not only in its station", () => {
  const sat = [];
  for (const p of people) {
    const o = places.officerOf(p.id);
    if (o?.shift !== "night") continue;
    for (let day = 0; day < WEEK; day++) {
      if (routines.freeDays(p).includes(day)) continue;
      const night = [...routines.dayOf(p, day), ...routines.dayOf(p, day + 1)].filter((s) => s.from >= day * DAY + 23 * HOUR && s.from < (day + 1) * DAY + 5 * HOUR);
      if (!night.some((s) => s.what === "work" && !s.start && s.place.kind !== "police")) sat.push(`${p.id} day ${day}`);
    }
  }
  assert.deepEqual(sat, []);
});

test("a purchase in a break is told as one", () => {
  let told = 0;
  for (const p of people) {
    const list = stageOf(p, 2);
    list.forEach((s, i) => {
      if (s.what !== "break" || s.key !== "buy" || s.start || told > 20) return;
      told++;
      for (const at of [s, list[i - 1]]) if (at === s || at.start) assert.doesNotMatch(routines.sayStage(p, at.from).es, /trabajar|tomar aire/, tell(p, at));
      assert.match(routines.sayStage(p, s.from).es, /comprando/);
    });
  }
  assert.ok(told > 5);
});

test("the partner of a drowned seller starts the new turns the next day", () => {
  const w = allStalls.find((x) => !x.cart && crew.get(x.key).length === 2), [a, b] = people.filter((p) => same(places.postOf(p.id) ?? {}, w.seller));
  const works = (r, d) => r.dayOf(b, d).some((s) => s.what === "work" && !s.start && same(s.place, w.seller)), restarted = make({ drowned: (id) => id === a.id });
  const day = Array.from({ length: 14 }, (_, d) => d).find((d) => !works(routines, d) && works(restarted, d) && works(restarted, d + 1));
  const gone = new Set(), told = make({ drowned: (id) => gone.has(id) }), table = told.timetable([a.id, b.id]), out = [];
  const step = () => { do table.step(day * DAY + 11.5 * HOUR, 1e6); while (!table.ready(day) || !table.ready(day + 1)); }; // the timetable is all that searches outside a test
  const atStall = (d) => out.slice(0, table.near(w.seller.x, w.seller.y, 8, d * DAY + 13 * HOUR, out)).includes(b.id);
  step();
  assert.equal(atStall(day), false);
  gone.add(a.id);
  table.again(a.id);
  step();
  assert.deepEqual([atStall(day), atStall(day + 1)], [false, true]);
});

test("on duty is within the shift of a day they work, over midnight too; nobody else ever is", () => {
  const officers = people.filter((p) => places.officerOf(p.id)), at = (day, h) => day * DAY + h * HOUR;
  for (const p of officers) {
    const night = places.officerOf(p.id).shift === "night", free = new Set(routines.freeDays(p));
    for (let day = 14; day < 28; day++) {
      assert.equal(routines.onDuty(p.id, at(day, night ? 20 : 8)), !free.has(day % 14), `${p.id} ${day}`);
      assert.equal(routines.onDuty(p.id, at(day, night ? 26 : 8)), !free.has(day % 14), `${p.id} ${day}: the same shift`);
      assert.equal(routines.onDuty(p.id, at(day, night ? 12 : 3)), false, `${p.id} ${day}: between two`);
    }
  }
  assert.equal(routines.onDuty(people.find((p) => !places.officerOf(p.id) && p.job.key !== "police").id, at(14, 10)), false);
});
