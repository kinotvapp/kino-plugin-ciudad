// presence.mjs with a timetable of its own: a street, doors, a park and a stop, and people whose day is written here.
import test from "node:test";
import assert from "node:assert/strict";
import { DOORWAY, HABIT, KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { createHabits } from "../game/habits.mjs";
import { createPresence } from "../game/presence.mjs";
import { createWays } from "../game/ways.mjs";

const { SOLID, ROAD, WALK } = KIND, MIN = 1000, DAY = 1440 * MIN, NINE = 9 * 60 * MIN;
const COLS = 200, ROWS = 24, GROUND = new Uint8Array(COLS * ROWS).fill(SOLID);
for (let c = 0; c < COLS; c++) { GROUND[4 * COLS + c] = WALK; GROUND[5 * COLS + c] = ROAD; } // a street of houses, 200 cells long
for (let r = 6; r < 12; r++) for (let c = 90; c < 110; c++) GROUND[r * COLS + c] = WALK; // a park across the road
for (let c = 60; c < 90; c++) GROUND[7 * COLS + c] = WALK;
for (let r = 5; r < 8; r++) GROUND[r * COLS + 60] = WALK; // the way there: at column 60, no street to cross
const at = (c, r = 4) => ({ x: c * 32 + 16, y: r * 32 + 16 });
const house = (c) => ({ kind: "home", ...at(c) }), shop = (c) => ({ kind: "tienda", ...at(c), door: { x: at(c).x, y: 128 } }), PARK = { kind: "park", ...at(100, 9), cells: 120 }, STOP = { kind: "stop", ...at(110) };
const homes = Array.from({ length: 100 }, (_, i) => ({ ...house(2 * i), door: { x: at(2 * i).x, y: 128 }, face: "s" }));
const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
const stage = (what, place, from, to, more = {}) => ({ what, place, from: NINE + from * MIN, to: NINE + to * MIN, inside: false, ...more });
const indoors = (what, place, from, to) => stage(what, place, from, to, { inside: true });
const walk = (start, place, from, more = {}) => stage("way", place, from, from + Math.ceil((Math.abs(start.x - place.x) + Math.abs(start.y - place.y)) / 80), { start, for: { what: "work", place }, ...more });

// days: id -> stages; the first and the last go on for ever. known(id): is their day worked out? Kino's camera looks at column `cam`.
function world(days, { known = () => true, gone = () => false, asleep = false, cam = 100, limit = 32, mayCross, w = 960, cross = [], stalls = [], doors = [], bus, coming, soon, riders, looks = () => 0, walk: paved = [], sights = [] } = {}) {
  const kinds = Uint8Array.from(GROUND);
  for (const i of paved) kinds[i] = WALK;
  for (const c of cross) kinds[5 * COLS + c] = kinds[5 * COLS + c + 1] = KIND.CROSS; // and under it the lane beside the houses across
  if (cross.length) for (let c = 0; c < COLS; c++) kinds[6 * COLS + c] = WALK;
  const ways = createWays({ cols: COLS, rows: ROWS, kinds, stops: [] }), citizens = createCitizens({ cols: COLS, rows: ROWS, kinds, next: ways.nextCell, perSector: 3, fills: (id) => presence.fills(id), mayCross, habits: createHabits({ cols: COLS, rows: ROWS, kinds, sights }) });
  citizens.limit = limit;
  const { come } = citizens;
  citizens.come = (...a) => { const p = come.apply(citizens, a); if (p) asked.came++; return p; };
  const ids = Object.keys(days).map(Number), again = [], said = [], asked = { step: [], at: [], came: 0 };
  const routines = {
    stageAt({ id, whole }, ms) { assert.ok(!gone(id), "the day of somebody who drowned"); assert.ok(whole, `${id}: only whoIs says who they are, also after again()`); asked.at.push(ms); return known(id) ? days[id].find((s) => ms < s.to) ?? days[id].at(-1) : { what: asleep ? "sleep" : "home", place: days[id][0].place, from: 0, to: 1e12, inside: true, simple: true }; },
    dayOf({ id }) { return known(id) ? days[id] : [{ simple: true }]; },
    askWay({ id, whole }, s) { assert.ok(whole); let left = looks(); const out = { way: null, run() { if (left-- > 0) return false; out.way = ways.wayBetween(s.start, s.place, Math.min(id, s.with ?? id)); return true; } }; return out; },
    sayStage({ id }, ms) { said.push([id, ms]); return { es: `${id} ${this.stageAt({ id, whole: true }, ms).what}`, en: "" }; },
    timetable: () => ({ ready: () => ids.every(known), step(ms, n) { asked.step.push(n); }, again: (id) => again.push(id),
      near(x, y, r, ms, out) { let n = 0; for (const id of ids) if (!gone(id)) { const s = routines.stageAt({ id, whole: true }, ms); if (!s.inside && !s.simple) out[n++] = id; } return n; } }),
  };
  const view = { x: cam * 32 - w / 2, y: 0, w, h: 440 }, area = { x: view.x - 200, y: -200, w: w + 400, h: 840 }, stops = [at(20), at(110), at(180)];
  const presence = createPresence({ routines, ways, citizens, places: { homes: [...homes, ...doors], workplaces: () => [shop(80), shop(120), PARK, ...stalls] }, stops, ids, who: (id) => ({ id, whole: true }), gone, bus, coming, soon, riders, kinds, cols: COLS });
  const seen = (p) => p.x >= view.x && p.x < view.x + view.w && p.y >= view.y && p.y < view.y + view.h, shown = new Map(), bad = [];
  const g = { ms: NINE, kinds, ways, citizens, presence, view, area, days, again, said, asked, bad, seen,
    get people() { return Array.from({ length: citizens.count }, (_, i) => citizens.at(i)); }, find: (id) => g.people.find((p) => p.id === id),
    // Runs so long; whoever is in view must have walked there, or have come from behind a wall, and goes the same ways.
    run(ms, each = () => {}) {
      for (let t = 0; t < ms; t += 20) {
        if (!g.stopped) g.ms += 20; // while Kino talks the clock stands, and everybody goes on walking
        citizens.update(20, FAR, area, view); presence.update(20, g.ms, area, view); citizens.fill(area.x > view.x ? area : { x: -9, y: -9, w: 0, h: 0 });
        const now = new Set();
        for (const p of g.people) {
          const wall = kinds[Math.floor(p.y / 32) * COLS + Math.floor(p.x / 32)] === SOLID, was = shown.get(p.id);
          if (now.has(p.id)) bad.push(`${p.id} twice`);
          if (p.real && p.sink === 0 && presence.lives.get(p.id)?.p !== p) bad.push(`${p.id} is nobody's`);
          now.add(p.id);
          if (seen(p) && !wall && (!was || Math.hypot(p.x - was.x, p.y - was.y) > 8)) bad.push(`${p.id} pops up at ${p.x / 32 | 0},${p.y / 32 | 0}`);
          shown.set(p.id, { x: p.x, y: p.y, wall });
        }
        for (const [id, was] of shown) if (!now.has(id)) { if (seen(was) && !was.wall) bad.push(`${id} vanishes at ${was.x / 32 | 0},${was.y / 32 | 0}`); shown.delete(id); }
        if (each(t) === true) return t;
      }
      return -1;
    } };
  return g;
}
const toWork = (id, from, home, post) => { const way = walk(house(home), shop(post), from); return [indoors("home", house(home), -999, from), way, indoors("work", shop(post), (way.to - NINE) / MIN, 1e6)]; };

test("before their house in the morning: they come out of the door, walk to work and go in, late but by themselves", () => {
  const g = world({ 7: toWork(7, 5, 92, 120) });
  g.run(4500);
  assert.equal(g.people.length, 0, "out before it is time");
  assert.equal(g.presence.where(7).inside, true);
  assert.ok(g.run(2000, () => g.people.length > 0) >= 0);
  const p = g.find(7);
  assert.equal(p.move, DOORWAY);
  assert.ok(g.run(3000, () => p.move !== DOORWAY) > 0);
  g.run(4000);
  assert.deepEqual([g.presence.says(7).es, g.presence.where(7).x, g.presence.where(7).inside], ["7 way", p.x, false]);
  const r = g.presence.lives.get(7);
  assert.ok(g.ms - r.at > 1500 && g.ms - r.at < 9000, `${g.ms - r.at} ms behind`);
  assert.ok(g.run(60000, () => !g.people.length) > 0, "never gets there");
  assert.deepEqual([g.presence.where(7).inside, g.presence.where(7).stage.what], [true, "work"]);
  g.run(20000);
  assert.equal(g.presence.lives.size, 0, "whoever is in is remembered for good");
  assert.deepEqual(g.bad, []);
});

test("whoever is out already comes from out of view, on their way; none is put in the picture", () => {
  const days = {};
  for (let i = 0; i < 6; i++) days[i + 1] = toWork(i + 1, -14 - i, 40 + 2 * i, 182); // by now in view, or about to be
  const g = world(days);
  g.run(20000);
  assert.ok(g.people.length >= 4, `${g.people.length}`);
  assert.deepEqual(g.bad, []);
});

test("in a park in view: they walk in as they did when they came, and then it is the hour it is", () => {
  const way = walk(at(60, 7), PARK, -300, { start: { kind: "street", ...at(60, 7) } });
  const g = world({ 3: [indoors("home", house(60), -9999, -310), stage("way", at(60, 7), -310, -300, { start: house(60), for: { what: "goal" } }), way, stage("like", PARK, (way.to - NINE) / MIN, 90), indoors("home", house(60), 90, 1e6)] }, { w: 640 });
  const t = g.run(60000, () => g.presence.lives.get(3)?.s?.what === "like" && !!g.find(3)?.range);
  assert.ok(t > 3000, `${t}`);
  assert.ok(Math.abs(g.presence.lives.get(3).at - g.ms) < 25000, "as if they had just got there, hours late");
  assert.deepEqual(g.bad, []);
});

test("at the start and after a respawn everybody is there at once, in the picture too", () => {
  const g = world({ 7: toWork(7, -10, 88, 160), 8: [stage("near", house(100), -5, 60, { key: "chat" }), indoors("home", house(100), 60, 1e6)] });
  g.presence.update(20, g.ms, g.area, g.view);
  g.presence.fill(g.area, g.view);
  assert.deepEqual(g.people.map((p) => p.id).sort(), [7, 8]);
  assert.ok(g.people.every(g.seen));
});

test("out of view they catch up: level again before long, and at work in time for the next thing", () => {
  const g = world({ 7: toWork(7, 1, 112, 190) }, { cam: 112, w: 400 });
  g.run(9000);
  const r = g.presence.lives.get(7);
  assert.ok(r.p);
  assert.ok(g.run(30000, () => !r.p) > 0, "never leaves");
  const late = g.ms - r.at;
  assert.ok(late > 3000, `${late}`);
  assert.equal(r.p, null);
  g.run(late / 3 + 300);
  assert.ok(!g.presence.lives.has(7) || g.ms - r.at < 200, `${g.ms - r.at} ms behind still`);
  assert.deepEqual(g.bad, []);
});

test("the card never says that somebody on the street is indoors, at work or on the bus: where they are going, or nothing", () => {
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN;
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(180), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(120), end + 20, 1e6)], 5: toWork(5, 1, 90, 104),
    6: [indoors("home", house(94), -999, 1), indoors("work", { kind: "away", ...at(98) }, 1, 1e6)] });
  const said = new Set();
  g.run(50000, () => { for (const id of [4, 5]) if (g.find(id)) said.add(g.presence.says(id)?.es); });
  assert.deepEqual([...said].sort(), ["4 way", "5 way"]);
  const p = g.citizens.come(6, at(97).x, at(97).y);
  g.presence.lives.delete(6);
  g.presence.changed(6);
  const r = { id: 6, who: { id: 6, whole: true }, p, s: g.days[6][1], at: g.ms, stray: false };
  g.presence.lives.set(6, r);
  assert.equal(g.presence.says(6), null, "the stage before is indoors, too");
  r.p = null;
  assert.equal(g.presence.says(6).es, "6 work", "indoors they are at work");
});

test("Kino is elsewhere all at once, forty minutes later: nobody stays as they were, everybody is where the new hour puts them", () => {
  const door = (c, to) => [stage("near", house(c), -5, to, { key: "door" }), indoors("home", house(c), to, 1e6)];
  // 1 to 3 are in by then, 4 to 6 have come out, 7 is there all the time; the place is so near that all of them are in both areas.
  const days = { 1: door(98, 10), 2: door(100, 12), 3: door(102, 14), 7: door(104, 900), 8: door(106, 900) };
  for (let i = 4; i < 7; i++) days[i] = [indoors("home", house(90 + 2 * i), -999, 20 + i), stage("near", house(90 + 2 * i), 20 + i, 900, { key: "door" }), indoors("home", house(90 + 2 * i), 900, 1e6)];
  const g = world(days), tick = () => { g.citizens.update(20, FAR, g.area, g.view); g.presence.update(20, g.ms, g.area, g.view); };
  tick(); g.presence.fill(g.area, g.view); g.run(3000);
  assert.deepEqual(g.people.map((p) => p.id).sort(), [1, 2, 3, 7, 8]);
  g.citizens.knockOut(g.find(8)); // out cold: still lying there afterwards
  tick();
  g.ms += 40 * MIN; g.view.x += 64; g.area.x += 64;
  g.presence.clear(g.ms, g.view.x + 480, 200); tick(); g.presence.fill(g.area, g.view);
  assert.deepEqual(g.people.map((p) => p.id).sort(), [4, 5, 6, 7, 8]);
  for (const id of [4, 5, 6, 7]) assert.ok(Math.abs(g.presence.lives.get(id).at - g.ms) < 100 && !g.presence.lives.get(id).stray, `${id} lives in the past`);
});

test("at a stop they stay by it; on to the next one, also when they lose their way, and not to where the bus would have gone", () => {
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN; // the bus goes to column 20; the next stop is at 180
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(20), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(80), end + 20, 1e6)] }, { cam: 140, w: 3600 });
  assert.ok(g.run(60000, () => g.presence.waiting([]).length === 1) > 0);
  let far = 0;
  g.run(30000, () => { const [w] = g.presence.waiting([]); if (w) { far = Math.max(far, Math.abs(g.find(4).x - STOP.x)); assert.deepEqual([w.x, w.y], [STOP.x, STOP.y]); } });
  assert.ok(far <= 48, `${far} from it`);
  assert.ok(g.run(90000, () => !!g.find(4).way && g.find(4).x > at(125).x) > 0, "never walks on");
  g.find(4).way = null; g.find(4).lost = true;
  assert.ok(g.run(120000, () => Math.abs(g.find(4).x - at(180).x) < 40 && g.presence.waiting([]).length === 1) > 0, `at ${g.find(4)?.x / 32}`);
  assert.deepEqual(g.bad, []);
});

test("nobody walks away from a stop while a bus is on its way there; for ever they do not wait either", () => {
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN, asked = [];
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(20), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(80), end + 20, 1e6)] }, { cam: 140, w: 3600, coming: (x, y) => asked.push([x, y]) > 0 });
  assert.ok(g.run(60000, () => g.presence.waiting([]).length === 1) > 0);
  g.run(140000);
  assert.ok(g.presence.waiting([]).length === 1 && Math.abs(g.find(4).x - STOP.x) < 60, "walked away from it");
  assert.deepEqual(asked[0], [STOP.x, STOP.y]);
  assert.ok(g.run(30000, () => !!g.find(4).way) > 0);
});

test("in full view at the stop: they wait, and are gone with the next bus that comes by, not before", () => {
  let by = null; // where a bus is
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN, bus = (x, y) => (by !== null && Math.abs(x - by) < 64 ? { x: by, y: at(0, 5).y - 6 } : null);
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(180), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(120), end + 20, 1e6)] }, { bus });
  by = at(104).x; // one that passes while they are on the way there takes nobody
  assert.ok(g.run(60000, () => g.presence.lives.get(4)?.s?.what === "bus" && !g.find(4)?.way && g.find(4)?.move === 0) > 0);
  by = null;
  g.run(5000);
  assert.ok(g.find(4), "gone without a bus");
  by = at(110).x;
  g.run(100);
  assert.equal(g.find(4).move, DOORWAY, "not on their way in");
  assert.ok(g.run(3000, () => !g.find(4)) > 0 && g.presence.where(4).inside);
  assert.deepEqual(g.bad.map((b) => b.replace(/ at .*/, "")), ["4 vanishes"], "in at its door, on the road");
  assert.ok(/ at 110,5$/.test(g.bad[0]));
});

test("Kino makes off with the buseta while somebody is stepping in: they turn back and wait for the next", () => {
  let by = null;
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN, bus = (x) => (by && Math.abs(x - by.x) < 64 ? { x: by.x, y: at(0, 5).y - 6, stand: by } : null);
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(180), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(120), end + 20, 1e6)] }, { bus });
  assert.ok(g.run(60000, () => g.presence.lives.get(4)?.s?.what === "bus" && !g.find(4)?.way && g.find(4)?.move === 0) > 0);
  const his = by = { x: at(110).x, gone: false };
  assert.ok(g.run(1000, () => g.find(4).move === DOORWAY) >= 0);
  by = null; his.gone = true;
  g.run(5000);
  const p = g.find(4);
  assert.ok(p && p.move !== DOORWAY && Math.floor(p.y / 32) === 4, "gone into thin air");
  assert.deepEqual(g.bad, []);
  by = { x: at(110).x, gone: false };
  assert.ok(g.run(5000, () => !g.find(4)) > 0, "not in by the next");
});

test("Kino talks with whoever waits at the stop: a bus may go by meanwhile, they take the next", () => {
  let by = null;
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN, bus = (x) => by !== null && Math.abs(x - by) < 64;
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(180), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(120), end + 20, 1e6)] }, { bus });
  assert.equal(g.presence.atStop(4), false);
  assert.ok(g.run(60000, () => g.presence.lives.get(4)?.s?.what === "bus" && !g.find(4)?.way && g.find(4)?.move === 0) > 0);
  assert.deepEqual([g.presence.atStop(4), g.presence.says(4).es], [true, "4 way"]);
  assert.equal(g.presence.time(4), way.to - 1, "on the street they are still on the way there");
  g.citizens.hold(g.find(4), "talk"); g.stopped = true;
  g.run(1000); by = at(110).x; g.run(3000); by = null; g.run(1000);
  assert.ok(g.find(4), "the bus took them out of the talk");
  g.citizens.release(g.find(4)); g.stopped = false;
  g.run(5000);
  assert.ok(g.find(4), "gone without a bus");
  by = at(110).x; g.run(100);
  assert.ok(!g.find(4));
});

test("whoever talks with Kino and whom they are with give up their place to nobody, in view or not", () => {
  const two = (other) => [stage("near", house(100), -5, 900, { key: "door", with: other }), indoors("home", house(100), 900, 1e6)], days = { 7: two(8), 8: two(7) };
  for (let i = 0; i < 18; i++) { const h = house(92 + 2 * (i >> 1)); days[i + 20] = [indoors("home", h, -999, 12), stage("near", h, 12, 900, { key: "door" }), indoors("home", h, 900, 1e6)]; } // later they all come out
  const g = world(days, { limit: 16, w: 640 }), left = [], { leave } = g.citizens;
  assert.ok(g.run(9000, () => g.find(8)?.mate && g.find(8).mate === g.find(7)) > 0, "not together");
  g.citizens.hold(g.find(7), "talk");
  Object.assign(g.find(8), { x: at(113).x, y: at(113).y, move: 0 }); // left behind, out of the picture
  g.citizens.leave = (p) => { left.push(p.id); leave(p); };
  g.run(25000);
  assert.ok(g.people.length >= 10 && g.find(7) && g.find(8), `${g.people.map((p) => p.id)}`);
  assert.deepEqual(left.filter((id) => id < 10), []);
});

// A line along the street: a stop at columns 98 to 103 and one at 140 to 145, on the pavement; the buses drive on row 5, 6 cells long.
function line() {
  const stop = (c) => ({ name: `${c}`, x: at(c + 3).x, y: at(0).y, wait: { x: c * 32, y: 128, w: 192, h: 32 } }), here = stop(98), there = stop(140), cells = (s) => [5, 4, 3, 2, 1, 0].map((k) => ({ x: s.wait.x + k * 32 + 16, y: 144 }));
  const ride = { on: here, off: there, min: 40, out: false }, back = { on: there, off: here, min: 40, out: false }, buses = [];
  const riders = {
    spots: cells, openFor: (r) => buses.find((b) => b.doors && b.way === r && b.next === r.on) ?? null, openAt: (r, b) => b.doors && b.way === r && b.next === r.off, opensAt: (r) => buses.find((b) => riders.openAt(r, b)) ?? null,
    gone: (r, b) => b.way !== r || !b.placed, faces: () => 0, door: (b, s, x, y, out = {}) => { out.x = Math.max(b.x - 70, Math.min(b.x + 70, x)); out.y = 176; return out; },
  };
  const bus = (way) => { const b = { placed: true, doors: false, way, next: way.on, x: way.on.x, y: 176, hx: 1, hy: 0 }; buses.push(b); return b; };
  const station = (s) => ({ kind: "station", name: null, x: s.x, y: s.y });
  // From a house by the first stop to a shop by the second.
  const day = (home, from, wait = 20) => {
    const first = walk(house(home), station(here), from), a = (first.to - NINE) / MIN, last = walk(station(there), shop(120), a + wait + 40, { off: ride });
    return [indoors("home", house(home), -999, from), first, stage("stop", station(here), a, a + wait, { start: station(here), ride, for: first.for }), stage("bus", station(there), a + wait, a + wait + 40, { inside: true, start: station(here), ride, for: first.for }), last, indoors("work", shop(120), (last.to - NINE) / MIN, 1e6)];
  };
  return { here, there, ride, back, buses, riders, bus, day };
}

test("at the station: each at a place of their own, the far end first; into the bus one after the other while its doors are open, and out of it where they go", () => {
  const l = line(), days = {};
  for (let i = 0; i < 4; i++) days[i + 1] = l.day(90 - 2 * i, 1 + i);
  const g = world(days, { riders: l.riders, w: 1400, cam: 110 });
  assert.ok(g.run(60000, () => g.people.length === 4 && g.people.every((p) => p.move === 0 && !p.way)) > 0, "they do not get to their places");
  const col = () => g.people.map((p) => Math.floor(p.x / 32)).sort((a, b) => b - a);
  assert.deepEqual(col(), [103, 102, 101, 100]);
  g.run(30000); // later than the timetable has them on the bus
  assert.deepEqual(col(), [103, 102, 101, 100]);
  let looks = 0;
  g.run(10000, () => { for (const p of g.people) if (p.dir === 0) looks++; });
  assert.ok(looks > 2000 * 0.4, `they look for the bus ${looks / 20} % of the time`); // and at whatever else is there, a moment
  const b = l.bus(l.ride), into = [];
  g.run(3000);
  assert.equal(g.people.filter((p) => p.move === DOORWAY).length, 0, "through closed doors");
  b.doors = true;
  g.run(7000, () => { for (const p of g.people) if (p.move === DOORWAY && !into.some(([id]) => id === p.id)) into.push([p.id, g.ms]); });
  assert.ok(into.length === 4 && into.every(([, t], i) => !i || t - into[i - 1][1] >= 300), `${into}`);
  assert.equal(g.people.length, 0);
  b.doors = false; b.x = at(120).x;
  g.run(20000);
  assert.deepEqual([g.people.length, g.presence.where(1).inside, g.presence.where(1).x], [0, true, b.x], "on the bus, wherever it is");
  assert.equal(g.presence.summon(1, at(108).x, at(108).y, "police", true), false, "on the bus and in the street");
  g.run(30000); // it is late: nobody is anywhere else in the meantime
  assert.equal(g.people.length, 0);
  g.view.x += 1100; g.area.x += 1100; // he has ridden along
  g.run(500);
  assert.equal(g.people.length, 0);
  b.x = l.there.x; b.next = l.there; b.doors = true;
  const out = [];
  g.run(6000, () => { for (const p of g.people) if (!out.some(([id]) => id === p.id)) { out.push([p.id, g.ms]); assert.equal(p.move, DOORWAY, "not out of the bus"); } });
  assert.ok(out.length === 4 && out.every(([, t], i) => !i || t - out[i - 1][1] >= 300), `${out}`);
  b.doors = false; b.placed = false;
  assert.ok(g.run(60000, () => g.people.length === 0 && [1, 2, 3, 4].every((id) => g.presence.where(id).stage.what === "work")) > 0, "they do not get to work");
  assert.deepEqual(g.bad.filter((x) => !/vanishes at \d+,5|pops up at \d+,5/.test(x)), [], "in and out at the bus, on the road");
});

test("doors that close before somebody is in: they turn round and wait for the next bus", () => {
  const l = line(), g = world({ 1: l.day(90, 1) }, { riders: l.riders, w: 1400, cam: 110 });
  assert.ok(g.run(60000, () => g.find(1)?.move === 0 && !g.find(1).way && g.find(1).x > at(102).x) > 0);
  const b = l.bus(l.ride);
  b.doors = true;
  assert.ok(g.run(3000, () => g.find(1).move === DOORWAY) > 0);
  b.doors = false;
  g.run(4000);
  const p = g.find(1);
  assert.ok(p && p.move === 0 && Math.floor(p.y / 32) === 4 && !p.leaving, "in through closed doors");
  b.doors = true;
  assert.ok(g.run(5000, () => !g.find(1)) > 0);
});

const waits = (g, id) => g.find(id)?.move === 0 && !g.find(id).way && !g.find(id).lost && g.find(id).x > at(100).x;
const drive = (g, p, c) => { Object.assign(p, { wary: 60000, fromX: at(96).x, fromY: at(96).y, dir: 2 }); /* their back to him, as mind() has it */ assert.ok(g.run(20000, () => p.x > at(c).x) > 0, "not driven off"); p.wary = 0; };

test("whoever Kino has driven off the platform walks back to it, and only from there into the bus", () => {
  const l = line(), g = world({ 1: l.day(90, 1), 2: l.day(88, 1) }, { riders: l.riders, w: 1400, cam: 110 });
  assert.ok(g.run(60000, () => waits(g, 1) && waits(g, 2)) > 0);
  const b = l.bus(l.ride), p = g.find(1), from = [];
  drive(g, p, 111);
  b.doors = true;
  g.run(20000, () => { if (p.id === 1 && p.move === DOORWAY && !from.length) from.push((p.x - l.here.x) / 32); });
  assert.ok(from.length === 1 && from[0] < 5, `in from ${from[0]} cells off the stop`);
  assert.equal(g.people.length, 0, "not in");
  assert.deepEqual(g.bad.filter((x) => !/vanishes at \d+,5/.test(x)), []);
});

test("no way back to the platform: they do not stand there for good, but walk about, and are gone when nobody looks", () => {
  const l = line(), g = world({ 1: l.day(90, 1) }, { riders: l.riders, w: 1400, cam: 110 });
  assert.ok(g.run(60000, () => waits(g, 1)) > 0);
  const b = l.bus(l.ride), p = g.find(1);
  drive(g, p, 111);
  g.ways.ask = () => ({ way: null, run: () => true });
  b.doors = true;
  const cells = new Set();
  g.run(40000, () => { cells.add(Math.floor(p.x / 32)); assert.notEqual(p.move, DOORWAY, "in from there"); });
  assert.ok(cells.size > 5, `stands there: ${[...cells]}`);
  g.view.x -= 2200; g.area.x -= 2200;
  assert.ok(g.run(20000, () => !g.find(1)) >= 0, "still there");
  assert.deepEqual(g.bad, []);
});

test("one who cannot come out of the bus, with the police or in hospital, keeps nobody else in it", () => {
  const l = line(), days = {};
  for (let i = 0; i < 4; i++) days[i + 1] = l.day(20 + i, -60, 5);
  const g = world(days, { riders: l.riders, w: 900, cam: 143 }), b = l.bus(l.ride);
  g.citizens.absent(1, true); g.citizens.absent(2, true);
  g.run(Math.max(...[1, 2, 3, 4].map((id) => days[id][3].to)) - g.ms + 1000);
  b.x = l.there.x; b.next = l.there; b.doors = true;
  const out = new Set();
  g.run(4000, () => { for (const p of g.people) out.add(p.id); });
  assert.deepEqual([...out].sort(), [3, 4]);
});

test("Kino talks and the clock stands: they get into the open bus and out of it all the same", () => {
  const l = line(), g = world({ 1: l.day(90, 1), 2: l.day(88, 1) }, { riders: l.riders, w: 1400, cam: 110 });
  assert.ok(g.run(60000, () => waits(g, 1) && waits(g, 2)) > 0);
  const b = l.bus(l.ride);
  g.stopped = true;
  b.doors = true;
  assert.ok(g.run(6000, () => g.people.length === 0) > 0, `${g.people.length} still wait`);
});

test("out of the bus onto a platform full of people: by the walls behind it, and one after the other", () => {
  const l = line(), days = {}, wide = [], until = (day) => day[3].to;
  for (let i = 0; i < 6; i++) days[i + 1] = l.day(20 + i, -60, 5); // six come by bus
  for (let i = 0; i < 6; i++) days[i + 11] = [stage("stop", { kind: "station", name: null, x: l.there.x, y: l.there.y }, -5, 900, { start: { kind: "station", name: null, x: l.there.x, y: l.there.y }, ride: l.back, for: { what: "work" } }), indoors("home", house(90), 900, 1e6)];
  for (let c = 138; c < 148; c++) wide.push(3 * COLS + c); // the pavement is two cells wide there
  const g = world(days, { riders: l.riders, w: 900, cam: 143, walk: wide }), b = l.bus(l.ride);
  g.presence.warm(g.ms, 0, 0); g.citizens.update(20, FAR, g.area, g.view); g.presence.fill(g.area, g.view);
  assert.equal(g.people.filter((p) => p.id > 10).length, 6, "the platform is not full");
  g.run(Math.max(...[1, 2, 3, 4, 5, 6].map((id) => until(days[id]))) - g.ms + 1000);
  b.x = l.there.x; b.next = l.there; b.doors = true;
  const out = new Set();
  g.run(6500, () => { for (const p of g.people) if (p.id < 10) out.add(p.id); });
  assert.equal(out.size, 6);
});

test("a bus that is early: they get out of it there and then, though the timetable has them on it still and their way has yet to be found", () => {
  let slow = 0; // so often it is asked whether the way is found
  const l = line(), g = world({ 1: l.day(90, 1, 3) }, { riders: l.riders, w: 1400, cam: 110, looks: () => slow }), b = l.bus(l.ride);
  assert.ok(g.run(60000, () => g.find(1)?.move === 0 && !g.find(1).way && !g.find(1).lost && !!g.presence.lives.get(1).s.ride) > 0);
  b.doors = true;
  assert.ok(g.run(8000, () => g.people.length === 0) > 0);
  b.doors = false;
  g.view.x += 1100; g.area.x += 1100; b.x = at(120).x;
  g.run(3000);
  slow = 200;
  b.x = l.there.x; b.next = l.there; b.doors = true; // before its time
  assert.ok(g.ms > g.days[1][3].from && g.ms < g.days[1][3].to - 15000);
  g.run(200); // out of it, and their way not found yet
  assert.ok(Math.abs(g.presence.where(1).x - l.there.x) < 200, `said to be at ${g.presence.where(1).x / 32}`);
  assert.ok(g.run(3000, () => g.people.length === 1) >= 0, "still inside");
  b.doors = false;
  assert.ok(g.run(30000, () => g.presence.where(1).stage.what === "work" || g.find(1)?.x > at(118).x) >= 0);
});

test("their day changes, or is not known, while they are in the door of the bus: in all the same, or back when it shuts", () => {
  for (const how of ["changed", "unknown"]) for (const shut of [false, true]) {
    let known = true;
    const l = line(), g = world({ 1: l.day(90, 1, 200) }, { riders: l.riders, w: 1400, cam: 110, known: () => known }), b = l.bus(l.ride);
    assert.ok(g.run(60000, () => g.find(1)?.move === 0 && !g.find(1).way && !g.find(1).lost && g.presence.lives.get(1).s.what === "stop" && g.find(1).x > at(102).x) > 0);
    b.doors = true;
    if (how === "unknown") known = false; // the timetable has not got to it
    assert.ok(g.run(4000, () => g.find(1).move === DOORWAY) >= 0, how);
    if (how === "changed") g.presence.changed(1);
    if (shut) b.doors = false;
    g.run(2500);
    if (!shut) { assert.ok(!g.bad.some((x) => /twice/.test(x)) && g.presence.lives.get(1)?.on == null, how); continue; } // in; what they do next, the timetable says
    known = true;
    const p = g.find(1);
    assert.ok(p && Math.floor(p.y / 32) === 4 && !p.leaving, `${how}: in through closed doors`);
    g.run(5000);
    assert.ok(g.find(1), how);
  }
});

test("whoever rode unseen comes out of a bus of theirs, not out of the air: held until one stands there", () => {
  const l = line(), g = world({ 1: l.day(20, -60, 5) }, { riders: l.riders, w: 700, cam: 143 }); // by the second stop, to look at
  const until = g.days[1][4].from + 5000;
  g.run(until - g.ms);
  assert.equal(g.people.length, 0, "there without a bus");
  const other = l.bus(l.back); other.x = l.there.x; other.doors = true; // the other way
  g.run(3000);
  assert.equal(g.people.length, 0, "out of a bus they were never on");
  other.placed = other.doors = false;
  const b = l.bus(l.ride); b.x = l.there.x; b.next = l.there; b.doors = true;
  assert.ok(g.run(3000, () => g.find(1)?.move === DOORWAY) >= 0);
  assert.deepEqual(g.bad.filter((x) => !/pops up at \d+,5/.test(x)), []);
});

test("a bus that is no more, or a clock set anew: nobody is lost, and nobody is there twice", () => {
  const l = line(), g = world({ 1: l.day(90, 1), 2: l.day(88, 2) }, { riders: l.riders, w: 1400, cam: 110 });
  g.run(40000);
  const b = l.bus(l.ride); b.doors = true;
  assert.ok(g.run(8000, () => g.people.length === 0) > 0);
  b.placed = b.doors = false; // begun anew
  g.run(2000);
  assert.ok([1, 2].every((id) => ["way", "work", "bus"].includes(g.presence.where(id).stage.what)));
  assert.ok(g.run(120000, () => [1, 2].every((id) => g.presence.where(id).stage.what === "work" && g.presence.where(id).inside)) > 0);
  assert.deepEqual(g.bad.filter((x) => /twice/.test(x)), []);
});

test("who waits at a station does not pass: ten more may", () => {
  const l = line(), days = {};
  for (let i = 0; i < 6; i++) days[i + 1] = l.day(96, -30, 900);
  for (let i = 0; i < 14; i++) days[i + 30] = byTheDoor(104 + 2 * i);
  const g = world(days, { riders: l.riders, limit: 16, w: 1300, cam: 112 });
  g.presence.warm(g.ms, 0, 0); g.citizens.update(20, FAR, g.area, g.view);
  g.presence.fill(g.area, g.view);
  assert.deepEqual([g.people.filter((p) => p.id < 30).length, g.people.filter((p) => p.id >= 30).length], [6, 10]);
});

test("a stray says nothing of a day that is not where they are", () => {
  const g = world({ 7: toWork(7, 1, 92, 120) });
  g.run(5000);
  assert.ok(g.presence.says(7));
  g.presence.lives.get(7).stray = true;
  assert.deepEqual([g.presence.says(7), g.presence.withDog(7)], [null, undefined]);
});

test("whoever is held is left alone: their stay does not end, and nobody takes them away behind his back", () => {
  const g = world({ 7: [stage("near", house(100), -5, 8, { key: "door" }), indoors("home", house(100), 8, 1e6)] });
  g.run(4000);
  const p = g.find(7), r = g.presence.lives.get(7), then = r.at;
  g.citizens.hold(p, "somebody");
  g.run(9000);
  assert.deepEqual([r.at, r.s.what, p.id, p.by], [then, "near", 7, "somebody"]);
  r.stray = true; // even one who is out of place, out of view
  g.view.x += 2000;
  g.run(1000);
  assert.deepEqual([p.id, p.by], [7, "somebody"]);
});

test("a park just below the picture does not take the places of the street in it", () => {
  const days = {};
  for (let i = 0; i < 20; i++) days[i + 1] = [stage("like", PARK, -5, 900, { key: "chess" }), indoors("home", house(90), 900, 1e6)];
  const g = world(days, { limit: 16, w: 900 });
  g.view.h = 220; // the park, from 60 further down on, is nearer to the middle than the ends of the street
  g.run(8000);
  assert.equal(g.people.length, 16);
  for (let i = 0; i < 10; i++) g.days[i + 40] = byTheDoor(i < 5 ? 86 + 2 * i : 106 + 2 * (i - 5));
  const { near } = g.presence.table;
  g.presence.table.near = (x, y, r, ms, list) => { let n = near(x, y, r, ms, list); for (let i = 0; i < 10; i++) list[n++] = i + 40; return n; };
  g.run(30000);
  assert.ok(g.people.filter((p) => p.id >= 40).length === 10, `${g.people.filter((p) => p.id >= 40).length} in the street`);
});

test("near the edge of the view: put beside it, never in it", () => {
  const days = {};
  for (let i = 0; i < 8; i++) { days[i + 1] = byTheDoor(84); days[i + 11] = byTheDoor(116); } // in view from 85 to 115, and they stay two cells about
  const g = world(days, { limit: 16 });
  g.run(3000);
  assert.ok(g.people.length > 3);
  assert.deepEqual(g.bad, []);
});

test("whoever only fills the streets counts among the ten, too", () => {
  const days = {};
  for (let i = 0; i < 12; i++) days[i + 1] = byTheDoor(90 + 2 * i);
  for (let id = 40; id < 400; id++) days[id] = byTheDoor(100);
  const g = world(days, { known: (id) => id < 40 }), of = () => Object.keys(days).filter((id) => g.presence.fills(+id)).length;
  g.presence.warm(g.ms, 0, 0);
  assert.ok(of() > 0, "none may");
  g.presence.fill(g.area, g.view);
  assert.ok(g.people.length === 10 && of() === 0, `${g.people.length} about and ${of()} may`);
});

test("filled at once: in full view, too; but from then on nobody is put there", () => {
  const days = {};
  for (let i = 0; i < 6; i++) days[i + 1] = byTheDoor(96 + 2 * i);
  const g = world(days);
  g.citizens.update(20, FAR, g.area, g.view); g.presence.warm(g.ms, 0, 0);
  g.presence.fill(g.area, g.view);
  assert.ok(g.people.filter((p) => g.seen(p) && p.move !== DOORWAY).length >= 5, "nobody in the picture");
  days[50] = [stage("goal", { kind: "street", ...at(100) }, -5, 900), indoors("home", house(90), 900, 1e6)];
  const { near } = g.presence.table;
  g.presence.table.near = (x, y, r, ms, list) => { const n = near(x, y, r, ms, list); list[n] = 50; return n + 1; };
  g.run(3000);
  assert.ok(!g.find(50), "put in the picture after it was painted");
});

test("two doors on one bit of pavement: each goes in by their own", () => {
  // The second home's door is to the side: its cell is the same.
  const own = { ...house(100), own: { x: at(100).x, y: 128 } }, other = { ...house(100), own: { x: at(100).x + 16, y: at(100).y } }, end = {};
  const day = (home, to) => [stage("near", home, -5, to, { key: "door" }), indoors("home", home, to, 1e6)];
  const g = world({ 7: day(own, 15), 8: day(other, 20) }, { doors: [{ ...other, door: other.own, face: "w" }] });
  g.run(40000, () => { for (const p of g.people) if (p.move === DOORWAY && p.leaving) end[p.id] = [p.tx - at(100).x, p.ty - at(100).y]; });
  assert.ok(end[7][1] < -20 && end[7][0] === 0, `${end[7]}`);
  assert.ok(end[8][0] > 20 && end[8][1] === 0, `${end[8]}`);
});

test("a stay is over when it is: less of it for whoever comes late; then in by the door", () => {
  const way = walk(shop(80), house(96), 1), end = (way.to - NINE) / MIN;
  const g = world({ 5: [indoors("work", shop(80), -999, 1), way, stage("near", house(96), end, end + 30, { key: "radio" }), indoors("home", house(96), end + 30, 1e6)] });
  let came = 0;
  assert.ok(g.run(60000, () => { if (g.presence.lives.get(5)?.s?.what === "near" && !came) came = g.ms; return came && !g.people.length; }) > 0);
  assert.ok(came > NINE + end * MIN + 2000, "not late");
  assert.ok(g.ms - (NINE + (end + 30) * MIN) < 6000 && g.ms - came > 12000, `${(g.ms - NINE) / MIN} for ${end + 30}`);
  assert.deepEqual(g.bad, []);
});

test("at a stop nobody vanishes while somebody looks: they wait, walk on, and take the bus out of view", () => {
  const way = walk(house(100), STOP, 1), end = (way.to - NINE) / MIN;
  const g = world({ 4: [indoors("home", house(100), -999, 1), way, stage("bus", at(180), end, end + 20, { inside: true, start: STOP, for: { what: "work" } }), indoors("work", shop(120), end + 20, 1e6)] });
  assert.ok(g.run(30000, () => g.presence.lives.get(4)?.s?.what === "bus") > 0);
  g.run(12000);
  assert.ok(g.find(4) && g.seen(g.find(4)), "gone in full view");
  let last = null;
  assert.ok(g.run(90000, () => { const p = g.find(4); if (p) last = p.x; return !p; }) > 0, "waits for ever");
  assert.ok(last >= g.view.x + g.view.w && last < g.view.x + g.view.w + 40, `still about where nobody looks: ${last} of ${g.view.x + g.view.w}`);
  assert.deepEqual(g.bad, []);
});

test("while nobody knows their day some of the block walk about; known, they go where they should be and leave unseen", () => {
  let known = false;
  const days = {};
  for (let sx = 0; sx < 25; sx++) for (let slot = 0; slot < 3; slot++) days[sx * 4 + slot] = [indoors("home", house(sx * 8 + 2), -999, 1e6)];
  const g = world(days, { known: () => known });
  g.citizens.update(20, FAR, g.area, g.view);
  g.presence.update(20, g.ms, g.area, g.view);
  g.citizens.fill(g.area);
  const n = g.people.length;
  assert.ok(n >= 2 && n <= 12, `${n} of ${3 * g.area.w / 256}`);
  assert.equal(g.presence.says(g.people[0].id), null, "tells what nobody knows");
  g.people.forEach((p) => assert.equal(g.presence.withDog(p.id), undefined));
  known = true;
  const ok = g.run(120000, () => !g.people.length);
  assert.ok(ok > 0, `${g.people.length} still about`);
  assert.deepEqual(g.bad.filter((b) => !/pops/.test(b)), []); // they were filled in view, before the first picture
  assert.equal(g.presence.fills(1), false);
});

test("nobody asleep fills the streets, nor somebody who lives too far to have walked there", () => {
  const days = { 40: [indoors("home", house(80), -999, 1e6)], 41: [indoors("home", house(190), -999, 1e6)] };
  for (let id = 0; id < 90; id++) days[id] ??= [indoors("home", house(8 * (id >> 2) + 2), -999, 1e6)];
  const g = world(days, { known: () => false }), of = () => Object.keys(days).map(Number).filter((id) => g.presence.fills(id));
  g.presence.update(20, g.ms, g.area, g.view);
  const some = of();
  assert.ok(some.length > 90 * 0.2 && some.length < 90 * 0.6, `${some.length}`);
  days[some[0]][0].place = house(some[0] > 45 ? 2 : 198);
  const h = world(days, { known: () => false });
  h.presence.update(20, h.ms, h.area, h.view);
  assert.ok(!h.presence.fills(some[0]) && h.presence.fills(some[1]));
});

test("what happens to them changes their day: as soon as it is known they turn round", () => {
  const g = world({ 7: toWork(7, 1, 92, 120) });
  g.run(9000);
  const p = g.find(7), x = p.x, home = walk(at(100), house(92), 9);
  const old = g.days[7];
  g.days[7] = [{ ...old[0] }, { ...old[1], to: g.ms }, { ...home, from: g.ms, to: g.ms + 8000 }, indoors("home", house(92), 17, 1e6)];
  g.citizens.hold(p, "out");
  g.presence.changed(7);
  assert.deepEqual(g.again, [7]);
  g.run(1000);
  g.citizens.release(p);
  assert.ok(g.asked.at.includes(NINE + 9000), "asked for another moment than that of the blow");
  assert.ok(g.run(40000, () => !g.find(7)) > 0, "never home");
  assert.ok(g.presence.where(7).inside && g.presence.where(7).stage.what === "home" && x > at(92).x);
  assert.deepEqual(g.bad, []);
});

test("while the clock stands nobody's day goes on: those who stay stay, and nothing begins before its time", () => {
  const way = walk(PARK, house(48), 6), g = world({ 7: [stage("park", PARK, -999, 6), way, indoors("home", house(48), (way.to - NINE) / MIN, 1e6)], 48: [stage("near", house(96), -999, 20), indoors("home", house(96), 20, 1e6)] });
  g.presence.warm(g.ms, 3200, 200);
  g.presence.fill(g.area, g.view);
  g.run(2000);
  const [a, b] = [7, 48].map((id) => g.presence.lives.get(id));
  assert.ok(a.p && b.p);
  g.stopped = true;
  g.run(60000, () => { for (const r of [a, b]) { assert.ok(r.at <= g.ms, `${r.id} is ${r.at - g.ms} ms ahead of the clock`); assert.ok(r.s.from <= g.ms); } });
  assert.deepEqual([a.s.what, b.s.what], ["park", "near"]);
  g.stopped = false;
  const left = g.run(8000, () => a.s.what === "way");
  assert.ok(left >= 3900 && left < 4300, `set off after ${left} ms of the four that were left`);
  assert.deepEqual(g.bad.filter((x) => /twice|nobody|vanish/.test(x)), []);
});

test("held for a talk while the clock stands, they are at the same moment of their day afterwards, and go on to where they were going", () => {
  const g = world({ 7: toWork(7, 5, 92, 120) });
  assert.equal(g.presence.time(7), null, "nobody knows yet");
  g.run(9000);
  const p = g.find(7), r = g.presence.lives.get(7), at0 = g.presence.time(7);
  assert.ok(at0 > NINE && at0 <= g.ms && r.s.what === "way");
  g.citizens.hold(p, "talk"); g.stopped = true;
  g.run(45000);
  assert.deepEqual([g.presence.time(7), g.find(7) === p, p.way !== null], [at0, true, true]);
  g.citizens.release(p); g.stopped = false;
  assert.ok(g.run(60000, () => !g.find(7)) > 0, "never got there");
  g.run(9000);
  assert.deepEqual([g.presence.where(7).stage.what, g.presence.where(7).inside, g.bad], ["work", true, []]);
  r.stray = true;
  assert.equal(g.presence.time(7), null, "somebody on their way to where they should be does not live it yet");
});

test("the drowned have no day, no place and no record", () => {
  const dead = new Set(), g = world({ 7: toWork(7, 1, 90, 120) }, { gone: (id) => dead.has(id) });
  g.run(5000);
  dead.add(7);
  g.citizens.drown(7);
  g.presence.changed(7);
  g.find(7).sink = 1;
  g.run(2000);
  assert.deepEqual([g.presence.lives.size, g.citizens.count, g.presence.where(7), g.presence.liked(7, 0), g.presence.says(7)], [0, 0, null, undefined, null]);
});

test("somebody who drowns before their day is worked out is not asked about", () => {
  const dead = new Set(), g = world({ 48: [indoors("home", house(100), -999, 1e6)] }, { known: () => false, gone: (id) => dead.has(id) });
  const p = g.citizens.come(48, at(100).x, at(100).y);
  p.real = false; // as the streets fill them
  g.run(300);
  dead.add(48);
  g.citizens.drown(48);
  g.citizens.hold(p);
  p.move = 5; p.sink = 0.1; // sinking
  g.run(3000);
  assert.equal(g.citizens.count, 0);
});

test("knocked over or driven off, they take up their way again from where they are", () => {
  const g = world({ 7: toWork(7, 1, 90, 120) });
  g.run(7000);
  const p = g.find(7);
  g.citizens.flee(p, p.x + 40, p.y, 4000);
  g.run(4000);
  assert.ok(p.x < at(93).x, "did not run");
  assert.ok(g.run(60000, () => !g.find(7)) > 0);
  assert.equal(g.presence.where(7).stage.what, "work");
  assert.deepEqual(g.bad, []);
});

test("whoever lies unconscious when he leaves lies there when he is back in time", () => {
  const g = world({ 7: toWork(7, 1, 90, 120) });
  g.run(5000);
  const p = g.find(7), away = { x: 90000, y: 0, w: 10, h: 10 };
  g.citizens.knockOut(p);
  g.run(1000);
  const { x } = p;
  g.citizens.update(20, FAR, away, away); g.presence.update(20, g.ms += 20, away, away);
  assert.equal(g.find(7), undefined);
  for (let k = 0; k < 20; k++) { g.citizens.update(20, FAR, g.area, away); g.presence.update(20, g.ms += 20, g.area, away); }
  assert.deepEqual([g.find(7)?.pose, g.find(7)?.x], [POSE.DOWN, x]);
});

// Those by their doors, on a way or at a shop are passers-by; at a park, a court, a plaza, in a queue or at a stall they are not.
const byTheDoor = (c, to = 900) => [stage("near", house(c), -5, to, { key: "door" }), indoors("home", house(c), to, 1e6)];

test("ten passers-by at most, however many are due; those of a park, a queue and a stall come on top, up to the limit", () => {
  const days = {}, seller = at(99, 7), stall = { kind: "stall", seller, buyers: [at(99, 8)], ...seller }, passing = (p) => p.id < 30;
  for (let i = 0; i < 20; i++) days[i + 1] = byTheDoor(82 + 2 * i);
  for (let i = 0; i < 3; i++) days[30 + i] = [stage("like", PARK, -5, 900, { key: "chess" }), indoors("home", house(90), 900, 1e6)];
  days[40] = [stage("queue", shop(120), -5, 900, { key: "cinema" }), indoors("home", house(90), 900, 1e6)];
  days[41] = [stage("work", stall, -5, 900), indoors("home", house(90), 900, 1e6)];
  const g = world(days, { limit: 16, stalls: [stall] });
  g.view.y = 9000; // nobody looks
  let most = 0;
  g.run(20000, () => { most = Math.max(most, g.people.filter(passing).length); });
  assert.equal(most, 10);
  assert.deepEqual(g.people.map((p) => p.id).filter((id) => id >= 30).sort(), [30, 31, 32, 40, 41]);
  assert.ok(g.presence.fills(1) === false);
});

test("nobody in view gives up their place, not even for somebody nearer", () => {
  const days = {};
  for (let i = 0; i < 16; i++) days[i + 1] = byTheDoor(86 + 2 * i); // 86 to 116, and two cells about: all in view
  const g = world(days, { limit: 16, w: 1300 });
  g.citizens.update(20, FAR, g.area, g.view); g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  const there = g.people.map((p) => p.id), gone = [];
  assert.ok(there.length >= 10);
  const { leave } = g.citizens;
  g.citizens.leave = (p) => { gone.push(p.id); leave(p); };
  for (let id = 50; id < 60; id++) g.days[id] = [indoors("home", house(100), -999, 1), ...byTheDoor(100).map((s, k) => (k ? s : { ...s, from: NINE + 1000 }))];
  const { near } = g.presence.table;
  g.presence.table.near = (x, y, r, ms, list) => { let n = near(x, y, r, ms, list); for (let id = 50; id < 60; id++) list[n++] = id; return n; };
  g.run(20000);
  assert.deepEqual(gone, []);
  assert.deepEqual(g.bad.filter((b) => /vanishes/.test(b)), []);
});

test("full or not, whoever sets off by a door in view comes out of it", () => {
  const days = { 99: toWork(99, 3, 100, 140) };
  for (let i = 0; i < 16; i++) days[i + 1] = byTheDoor(86 + 2 * i); // all in view: nobody can make room
  const g = world(days, { limit: 16, w: 1100 });
  g.citizens.update(20, FAR, g.area, g.view); g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  assert.ok(g.run(16000, () => !!g.find(99)) > 0, "kept indoors by the crowd");
  assert.ok(g.citizens.count <= 20);
});

test("when all doors in view open at once no more than fourteen are out; then, when he looks elsewhere, only ten stay", () => {
  const days = {}, doors = Array.from({ length: 24 }, (_, i) => ({ ...house(86 + i), door: { x: at(86 + i).x, y: 128 }, face: "s" }));
  for (let i = 0; i < 24; i++) days[i + 1] = toWork(i + 1, 1 + (i % 3), 86 + i, 190);
  const g = world(days, { limit: 16, w: 1300, doors });
  let most = 0;
  g.run(9000, () => { most = Math.max(most, g.people.length); });
  assert.ok(most > 10 && most <= 14, `${most}`);
  // The same with fourteen in all: nobody else is due, for whom one of them would have to go.
  const few = world(Object.fromEntries(Object.entries(days).slice(0, 14)), { limit: 16, w: 1300, doors });
  assert.ok(few.run(9000, () => few.people.length === 14) > 0, `${few.people.length}`);
  Object.assign(few.area, { x: 0, w: COLS * 32 }); // all of them stay in the area, out of the picture
  few.view.x = -2000;
  few.run(3000);
  assert.equal(few.people.length, 10);
});

test("for a passer-by only a passer-by gives up their place, not somebody at the park", () => {
  const days = {};
  for (let i = 0; i < 10; i++) days[i + 1] = byTheDoor(92 + 2 * i); // in view, all ten
  for (let i = 0; i < 3; i++) days[20 + i] = [stage("like", PARK, -5, 900, { key: "chess" }), indoors("home", house(90), 900, 1e6)]; // below the picture
  const g = world(days, { limit: 16, w: 900 }), left = [], { leave } = g.citizens;
  g.view.h = 180;
  g.run(12000);
  assert.deepEqual(g.people.map((p) => p.id).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21, 22]);
  g.citizens.leave = (p) => { left.push(p.id); leave(p); };
  g.days[40] = byTheDoor(100);
  const { near } = g.presence.table;
  g.presence.table.near = (x, y, r, ms, list) => { const n = near(x, y, r, ms, list); list[n] = 40; return n + 1; };
  g.run(6000);
  assert.deepEqual(left, []);
});

test("whom Kino follows keeps their place out of view, however many are nearer", () => {
  const days = { 7: toWork(7, -2, 88, 190) };
  for (let i = 0; i < 60; i++) days[i + 20] = byTheDoor(90 + 2 * (i >> 1)); // two at every door
  const g = world(days, { limit: 16, w: 640 }), follow = (x) => { g.view.x = x - 320; g.area.x = x - 520; };
  assert.ok(g.run(20000, () => !!g.find(7)) > 0);
  g.run(9000, () => follow(g.find(7).x - 60));
  const { x } = g.find(7);
  // He stays behind: they go on, out of view, until they are out of the area.
  let last = x, gone = 0;
  g.run(20000, () => { follow(x); const p = g.find(7); if (p) last = p.x; else if (last < x + 450) gone++; });
  assert.ok(last > x + 450 && gone === 0, `given up at ${(last - x).toFixed(0)}, for ${gone} frames`);
});

test("whom Kino follows is there again when he meets them, though ten passers-by are in view", () => {
  const days = { 7: toWork(7, -2, 88, 190) };
  for (let i = 0; i < 12; i++) days[i + 20] = byTheDoor(150 + 2 * i);
  const g = world(days, { limit: 16, w: 640 }), look = (x, w) => { g.view.x = x - w / 2; g.view.w = w; g.area.x = x - w / 2 - 200; g.area.w = w + 400; };
  assert.ok(g.run(20000, () => !!g.find(7)) > 0);
  g.run(9000, () => look(g.find(7).x - 60, 640));
  look(at(160).x, 1300); // he runs on ahead: the crowd is all in view
  g.run(3000);
  assert.ok(!g.find(7) && g.people.length === 10, `${g.people.length}`);
  assert.ok(g.run(30000, () => !!g.find(7)) > 0, "lost in the crowd");
});

test("no more than the limit: the nearest stay, the furthest out of view gives way", () => {
  const days = {};
  for (let i = 0; i < 20; i++) days[i + 1] = [stage("near", house(70 + 2 * i), -5, 900, { key: "door" }), indoors("home", house(70 + 2 * i), 900, 1e6)];
  const g = world(days, { limit: 16, w: 640 });
  g.run(15000);
  assert.ok(g.citizens.count <= 16);
  assert.ok(g.asked.came < 40, `${g.asked.came} times: they push each other out`);
  for (let i = 0; i < 20; i++) if (Math.abs(70 + 2 * i - 100) < 5) assert.ok(g.find(i + 1), `${70 + 2 * i} is missing`);
  assert.deepEqual(g.bad, []);
});

test("a short walk in view is not missed for want of room: they come out as soon as there is some", () => {
  const days = { 99: toWork(99, 3, 100, 104) };
  for (let i = 0; i < 20; i++) days[i + 1] = [stage("near", house(66 + 4 * i), -5, 900, { key: "door" }), indoors("home", house(66 + 4 * i), 900, 1e6)];
  const g = world(days, { limit: 16, w: 1600 });
  g.run(2500);
  assert.equal(g.citizens.count, 10);
  assert.ok(g.run(16000, () => !!g.find(99)) > 0, "never seen");
  assert.ok(g.run(30000, () => !g.find(99)) > 0);
  assert.equal(g.presence.where(99).stage.what, "work");
  assert.deepEqual(g.bad, []);
});

test("two who go together set off together and are never far apart", () => {
  const pair = (id, mate) => toWork(id, 1, 88, 120).map((s) => ({ ...s, with: mate }));
  const g = world({ 7: pair(7, 8), 8: pair(8, 7) });
  let most = 0, n = 0;
  g.run(14000, () => { const p = g.find(7), q = g.find(8); if (p?.way && q?.way) { n++; most = Math.max(most, Math.hypot(p.x - q.x, p.y - q.y)); } });
  assert.ok(n > 300 && most < 110, `${n} ${most}`);
  // Seen from half way, where only one of them is due at first: the other is brought along, at the same hour of theirs.
  const h = world({ 7: pair(7, 8), 8: pair(8, 7) }, { cam: 110, w: 320 });
  const { room } = h.citizens;
  let full = true;
  h.citizens.room = (x, y) => (full && h.citizens.count ? false : room(x, y));
  h.run(9000);
  assert.equal(h.citizens.count, 1);
  h.run(4000);
  full = false;
  h.run(300);
  const [a, b] = [7, 8].map((id) => h.presence.lives.get(id));
  assert.ok(a?.p && b?.p, "one of them alone");
  assert.ok(Math.abs(a.at - b.at) < 2500, `${a.at - b.at} ms apart`);
  assert.deepEqual(h.bad, []);
  assert.equal(g.find(8).mate, g.find(7));
  // Each on their own once their days part.
  g.days[7] = g.days[7].map((x) => ({ ...x, with: undefined })); g.days[8] = g.days[8].map((x) => ({ ...x, with: undefined }));
  g.presence.changed(7); g.presence.changed(8);
  g.run(1000);
  assert.deepEqual([g.find(8).mate, g.find(7).mate, g.find(7).leads], [null, null, false]);
});

test("the other of two is not worked out yet: the first goes alone, and is joined once it is known", () => {
  let known = false;
  const pair = (id, mate) => toWork(id, 1, 60, 140).map((s) => ({ ...s, with: mate }));
  const g = world({ 7: pair(7, 8), 8: pair(8, 7) }, { known: (id) => known || id === 7, cam: 76, w: 640 });
  g.run(5000);
  assert.ok(g.find(7) && !g.find(8));
  known = true;
  assert.ok(g.run(12000, () => !!g.find(8)) > 0, "never comes");
});

test("the dog is out when the stage says so, and on the way home", () => {
  const out = walk(house(92), house(104), 1, { for: { what: "like", key: "dog" } }), back = walk(house(104), house(92), 40);
  const g = world({ 7: [indoors("home", house(92), -999, 1), out, stage("like", house(104), (out.to - NINE) / MIN, 40, { key: "dog" }), back, indoors("home", house(92), (back.to - NINE) / MIN, 1e6)], 8: toWork(8, 1, 96, 120) });
  g.run(3000);
  assert.deepEqual([g.presence.withDog(7), g.presence.withDog(8), g.presence.withDog(9)], [true, false, undefined]);
  assert.ok(g.run(60000, () => g.presence.lives.get(7)?.s === back) > 0);
  assert.equal(g.presence.withDog(7), true);
  assert.deepEqual(g.presence.liked(7, 0), g.days[7][2]);
  assert.deepEqual([g.presence.liked(8, 0), g.presence.liked(7, 9)], [false, undefined]);
});

test("at a stall the seller stays in their own cell, and who buys never stands in it nor waits in it, the seller there or not", () => {
  // The stall is at (100, 7) in the park: who sells stands to its left, who buys below it.
  const seller = at(99, 7), buyers = [at(99, 8), at(100, 8), at(101, 8)], stall = { kind: "stall", key: "stall 1", sells: "coffee", seller, buyers, ...seller }, cell = (p) => `${Math.floor(p.x / 32)},${Math.floor(p.y / 32)}`;
  const at2 = (spot) => ({ ...stall, ...spot }), days = {};
  for (let i = 0; i < 7; i++) days[10 + i] = [stage("goal", at2(buyers[i % 3]), -5, 200, { key: "coffee" }), indoors("home", house(90), 200, 1e6)];
  days[7] = [stage("work", stall, 40, 400), indoors("home", house(90), 400, 1e6)];
  days[7].unshift(indoors("home", house(90), -999, 40));
  const g = world(days, { stalls: [stall] }), where = new Set(), bought = new Set();
  g.view.x += 9000; // nobody looks: they are there at once
  g.run(150000, () => {
    for (const p of g.people) {
      if (p.id === 7) { if (!p.way && p.move === 0) where.add(cell(p)); continue; }
      if (!p.way && p.range) { bought.add(p.id); assert.notEqual(cell(p), "99,7", `${p.id} stands where the seller does`); }
    }
  });
  assert.deepEqual([...where], ["99,7"]);
  assert.ok(bought.size >= 5, `${bought.size} of 7 bought`);
});

test("how far from their place they stay: at a stall in their cell, at the front of a shop by the door, a patrol all about", () => {
  const far = (place, key) => {
    const g = world({ 7: [stage("work", place, -5, 900, { key }), indoors("home", house(90), 900, 1e6)] }, { cam: 120, w: 400, stalls: place.seller ? [place] : [] });
    g.view.x += 9000; // nobody looks
    let most = 0;
    g.run(90000, () => { const p = g.find(7); if (p) most = Math.max(most, Math.abs(Math.floor(p.x / 32) - 120)); });
    return most;
  };
  const stall = far({ kind: "stall", seller: at(120), ...at(120) }), front = far(shop(120), "front"), beat = far(shop(120));
  assert.ok(stall === 0 && front === 2 && beat > 4, `${stall} ${front} ${beat}`);
});

test("the timetable gets a share of each frame: more on the first day, far more when nobody can see it", () => {
  let known = false;
  const g = world({ 7: toWork(7, 1, 90, 120) }, { known: () => known });
  g.presence.update(20, g.ms, g.area, g.view);
  g.presence.update(20, g.ms, g.area, g.view, true);
  known = true;
  g.presence.update(20, g.ms, g.area, g.view);
  g.presence.warm(g.ms, 0, 0, 5);
  assert.deepEqual(g.asked.step, [400, 4000, 200, 5]);
});

test("whoever is behind hurries, but does not run however late", () => {
  const days = { 7: toWork(7, 1, 92, 120) }, g = world(days);
  g.run(3000);
  const p = g.find(7);
  assert.equal(p.haste, 1);
  g.citizens.hold(p);
  g.run(22000);
  g.citizens.release(p);
  g.run(1000);
  assert.equal(p.haste, 1.4);
  g.citizens.hold(p);
  g.run(30000);
  g.citizens.release(p);
  g.run(1000);
  assert.equal(p.haste, 1.4);
  const x = p.x;
  g.run(1000);
  assert.ok(p.x - x > p.pace * 1.2, `${p.x - x} of ${p.pace}`);
});

test("whoever gets off at a stop in view comes walking from another", () => {
  const g = world({ 4: [indoors("work", shop(120), -999, -10), stage("bus", STOP, -10, 1, { inside: true, start: at(180), for: { what: "home" } }), walk(STOP, house(96), 1), indoors("home", house(96), 40, 1e6)] });
  let first = null;
  assert.ok(g.run(40000, () => { first ??= g.find(4) && { x: g.find(4).x }; return !!first; }) > 0, "never comes");
  assert.ok(first.x > g.view.x + g.view.w || first.x < g.view.x);
  assert.ok(g.run(90000, () => !g.find(4)) > 0);
  assert.deepEqual(g.bad, []);
});

test("a stay in view whose way there was in view as well: from the way before it", () => {
  const first = walk(house(160), { kind: "street", ...at(104) }, -60), second = walk({ kind: "street", ...at(104) }, { kind: "street", ...at(98) }, -20);
  const g = world({ 6: [indoors("home", house(160), -999, -60), first, stage("goal", { kind: "street", ...at(104) }, (first.to - NINE) / MIN, -20), second, stage("goal", { kind: "street", ...at(98) }, (second.to - NINE) / MIN, 200), indoors("home", house(98), 200, 1e6)] });
  assert.ok(g.run(60000, () => !!g.find(6)?.range) > 0, "never seen");
  assert.ok(Math.abs(g.find(6).x - at(98).x) < 100 && g.ms - g.presence.lives.get(6).at < 25000);
  assert.deepEqual(g.bad, []);
});

test("driven off from where they stay, they come back to it", () => {
  const g = world({ 5: [stage("near", house(100), -5, 400, { key: "door" }), indoors("home", house(100), 400, 1e6)] });
  g.run(8000);
  const p = g.find(5);
  g.citizens.flee(p, p.x - 40, p.y, 3000);
  g.run(3000);
  assert.ok(p.x > at(107).x, "did not run");
  assert.ok(g.run(40000, () => Math.abs(p.x - at(100).x) < 80 && p.range === 2) > 0, "stays where he drove them");
});

test("a filler whose place is near goes there and lives their day from then on", () => {
  let known = false;
  const g = world({ 48: [stage("near", house(100), -5, 400, { key: "door" }), indoors("home", house(100), 400, 1e6)] }, { known: () => known });
  const p = g.citizens.come(48, at(96).x, at(96).y);
  p.real = false; // as the streets fill them
  g.run(1500);
  known = true;
  g.presence.fill(g.area, g.view); // asks who is about before anybody has looked at them
  assert.equal(g.presence.lives.size, 1);
  assert.ok(g.run(30000, () => p.range === 2) > 0);
  const r = g.presence.lives.get(48);
  assert.deepEqual([r.stray, r.s.what, g.presence.says(48).es, g.bad.filter((b) => !/96,4/.test(b))], [false, "near", "48 near", []]); // at 96,4 they were put in view, here
});

test("the clock set to another hour: those in the street go where they should be, nobody else is remembered", () => {
  const g = world({ 7: toWork(7, 1, 92, 120), 8: toWork(8, 2, 40, 60) });
  g.run(4000);
  assert.ok(g.find(7) && !g.find(8));
  g.ms += 200 * MIN;
  g.run(200);
  assert.ok(g.presence.lives.get(7).stray);
  assert.ok(g.run(60000, () => !g.find(7)) > 0);
  assert.deepEqual([g.presence.lives.size, g.bad], [0, []]);
});

test("a crosswalk that does not get safe is avoided by whoever asks next", () => {
  let shut = true;
  const over = { kind: "street", ...at(98, 6) }, g = world({ 7: [indoors("home", house(98), -999, 1), walk(house(98), over, 1), stage("goal", over, 4, 900), indoors("home", house(98), 900, 1e6)] }, { cross: [97, 120], mayCross: (c) => c > 110 || !shut });
  let where = 0;
  assert.ok(g.run(120000, () => { const p = g.find(7); if (p && p.y > 5 * 32 && p.y < 6 * 32) where = Math.floor(p.x / 32); return !!p?.range; }) > 0, "never over");
  assert.ok(where >= 120, `over at ${where}`);
  assert.deepEqual(g.bad, []);
});

test("known at last, nobody fills the streets as well; nor in their sleep", () => {
  let known = false;
  const days = {};
  for (let id = 48; id < 80; id++) { days[id] = [indoors("home", house(96), -999, 60), walk(house(96), house(110), 60), indoors("work", house(110), 65, 1e6)]; }
  const g = world(days, { known: (id) => known && id !== 79 });
  g.presence.update(20, g.ms, g.area, g.view);
  const some = Object.keys(days).map(Number).filter((id) => g.presence.fills(id));
  assert.ok(some.length > 1);
  known = true;
  g.presence.lives.set(some[0], {});
  assert.equal(g.presence.fills(some[0]), false, "twice in the streets");
  const h = world(days, { known: () => false, asleep: true });
  h.presence.update(20, h.ms, h.area, h.view);
  assert.ok(Object.keys(days).every((id) => !h.presence.fills(+id)));
});

test("with the children at rest more than on patrol, and nobody at rest on a doorstep", () => {
  const rest = (what, key) => { const g = world({ 7: [stage(what, PARK, -5, 900, { key }), indoors("home", house(90), 900, 1e6)] }); g.view.x += 9000; g.run(1000); return g.find(7).rest; };
  assert.deepEqual([rest("work", "kids"), rest("work"), rest("like", "chess"), rest("like", "dog")], [3, 8, 3, 8]);
  const g = world({ 5: [stage("near", house(100), -5, 900, { key: "door" }), indoors("home", house(100), 900, 1e6)] });
  let still = 0;
  g.run(120000, () => { const p = g.find(5); if (p?.move === 0 && p.wait > 400 && Math.floor(p.x / 32) % 2 === 0) still++; });
  assert.equal(still, 0);
});

test("who gives way: whoever only fills the streets first, never somebody walking in to where they are due, nobody for a few steps", () => {
  const near = (c) => [stage("near", house(c), -5, 900, { key: "door" }), indoors("home", house(c), 900, 1e6)], days = {};
  for (let i = 0; i < 16; i++) days[i + 1] = near(84 + 2 * i);
  days[17] = near(86); days[18] = near(114);
  const g = world(days, { limit: 16, w: 320 }); // in view from 95 to 105, the ten passers-by from 90 to 110
  g.run(16000);
  assert.equal(g.citizens.count, 10);
  const out = () => g.people.filter((p) => !g.seen(p)), left = [], { leave } = g.citizens;
  g.citizens.leave = (p) => { left.push(p.id); leave(p); };
  g.run(4000);
  assert.deepEqual(left, [], "for nobody");
  assert.ok(out().length > 1);
  const filler = out()[0], other = out().find((p) => p !== filler && Math.abs(p.x - 3216) > Math.abs(filler.x - 3216)) ?? out().at(-1);
  const first = filler.id, never = other.id; // their objects serve others once they are gone
  filler.real = false;
  g.presence.lives.get(never).ahead = 1;
  g.days[99] = near(100);
  const near2 = g.presence.table.near;
  g.presence.table.near = (x, y, r, ms, list) => { const n = near2(x, y, r, ms, list); list[n] = 99; return n + 1; };
  g.run(3000);
  assert.equal(left[0], first, `${left} for ${first}, other ${never}, ${g.people.map((p) => p.id + "@" + (p.x / 32 | 0)).join(" ")}`);
  assert.ok(!left.includes(never));
});

test("summon: brought to a point out of view, never twice; let go, they go on with their day from there", () => {
  const work = shop(120);
  const g = world({ 1: [indoors("sleep", house(20), -600, 600)], 2: [stage("work", work, -600, 600)] });
  g.run(1000);
  const p = at(116);
  assert.equal(g.find(1), undefined);
  assert.equal(g.presence.summon(1, at(100).x, at(100).y, "story"), false, "never in view");
  assert.equal(g.presence.summon(1, p.x, p.y, "story"), true);
  assert.equal(g.find(1).by, "story");
  assert.equal(g.presence.summon(1, p.x, p.y, "police"), false, "somebody else has them");
  g.run(3000);
  assert.equal(g.find(1).x, p.x, "held");
  assert.equal(g.people.filter((q) => q.id === 1).length, 1);
  g.presence.changed(1);
  g.citizens.release(g.find(1));
  g.days[1] = [stage("work", work, -600, 600)];
  assert.ok(g.run(40000, () => g.find(1).x > p.x + 64) > 0, "walks on to where their day has them"); // from the near corner of their beat to the far one
  assert.deepEqual(g.bad, []);
});

test("summon while the screen is black: in view as well, once, and nothing else is let through", () => {
  const g = world({ 1: [indoors("sleep", house(20), -600, 600)] });
  g.run(1000);
  assert.equal(g.presence.summon(1, at(100).x, at(100).y, "story"), false);
  assert.equal(g.presence.summon(1, at(100).x, at(100).y, "story", true), true);
  assert.equal(g.presence.summon(1, at(100).x, at(100).y, "story", true), false, "held already");
  assert.equal(g.people.filter((q) => q.id === 1).length, 1);
  assert.equal(g.find(1).by, "story");
});

test("summoned, they give up their place to nobody, however far they are and however full the streets", () => {
  const days = { 1: [indoors("sleep", house(20), -600, 600)] };
  for (let i = 2; i < 30; i++) days[i] = [indoors("sleep", house(20), -600, 3), stage("near", house(2 * (40 + i % 4)), 3, 600)];
  const g = world(days, { limit: 16 });
  g.run(1000);
  assert.equal(g.presence.summon(1, at(120).x, at(120).y, "police"), true);
  g.run(5000);
  assert.equal(g.find(1)?.by, "police");
});

test("summon: not into a wall or the road, nor where the streets do not reach", () => {
  const g = world({ 1: [indoors("sleep", house(20), -600, 600)] });
  g.run(1000);
  for (const [p, why] of [[at(116, 5), "road"], [at(116, 2), "wall"], [at(150), "out of the streets"]]) {
    assert.equal(g.presence.summon(1, p.x, p.y, "story"), false, why);
    assert.equal(g.presence.summon(1, p.x, p.y, "story", true), false, why);
  }
  assert.equal(g.find(1), undefined);
});

test("a car left across the door they are walking to: they do not stand on it for ever, and leave when nobody looks", () => {
  const g = world({ 7: toWork(7, 0, 100, 120) }, { cam: 110 });
  assert.ok(g.run(60000, () => !!g.find(7)?.way) >= 0);
  g.kinds[4 * COLS + 120] = SOLID; // the pavement before the shop
  g.run(60000);
  const r = g.presence.lives.get(7);
  assert.ok(!r?.p || r.stray, "still waiting for the door");
  g.view.x = g.area.x = 0;
  g.run(5000);
  assert.equal(g.find(7), undefined);
});

// What each does where they are: habits.mjs.
test("each about what they came for: by the door, at the park, running; never standing in a doorway, and gone in on time", () => {
  const days = { 1: [stage("near", house(100), -5, 100, { key: "door" }), indoors("home", house(100), 100, 1e6)], 2: [stage("goal", PARK, -5, 900, { key: "walk" })], 3: [stage("like", PARK, -5, 900, { key: "running" })], 4: [stage("like", PARK, -5, 900, { key: "dancing" })] };
  const g = world(days, { sights: [{ kind: "bench", ...at(97, 8) }, { kind: "statue", ...at(103, 10) }, { kind: "swing", ...at(98, 11) }, { kind: "easel", ...at(104, 7) }] });
  g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  g.run(20); g.bad.length = 0; // they were put in the picture
  const still = {}, spots = { 1: new Set(), 2: new Set(), 3: new Set(), 4: new Set() };
  g.run(90000, () => { for (const p of g.people) {
    const c = Math.floor(p.x / 32), r = Math.floor(p.y / 32);
    still[p.id] = p.move === 0 ? (still[p.id] ?? 0) + 20 : 0;
    if (r === 4 && c % 2 === 0) assert.ok(still[p.id] < 2500, `${p.id} stands in the doorway of ${c}`);
    if (still[p.id] === 1000) spots[p.id].add(`${c},${r}`);
    assert.equal(g.kinds[r * COLS + c], WALK);
  } });
  assert.deepEqual([1, 2, 3, 4].map((id) => g.find(id)?.habit), [HABIT.PORCH, HABIT.TOUR, HABIT.LAPS, HABIT.DANCE]);
  assert.equal(g.find(3).brisk, 1.7);
  assert.ok(spots[2].size >= 4, `${spots[2].size} places seen`);
  assert.ok(g.run(25000, () => !g.find(1)) > 0, "does not go in when it is time");
  assert.deepEqual(g.bad, []);
});

test("whoever waits at a stop looks out for the bus from there, minutes long, and gets in when it comes", () => {
  let by = null;
  const g = world({ 4: [stage("stop", STOP, -5, 5, { for: { what: "work", place: STOP } }), stage("bus", STOP, 5, 60, { inside: true, start: STOP, for: { what: "work", place: STOP } }), indoors("work", STOP, 60, 1e6)] }, { bus: (x) => (by !== null && Math.abs(x - by) < 112 ? { x: by, y: at(0, 5).y, stand: {} } : null), coming: () => true });
  g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  const dirs = new Set();
  g.run(70000, () => { const p = g.find(4); assert.ok(p && Math.abs(p.x - at(110).x) < 112, "wanders off"); assert.equal(p.habit, HABIT.WAIT); dirs.add(p.dir); });
  assert.ok(dirs.has(2), "never looks where it comes from"); // the street is to the south: from the east
  by = at(110).x;
  assert.ok(g.run(6000, () => !g.find(4)) >= 0, "not in");
});

test("sent somewhere from the middle of a lap they walk at their own pace, with nothing left of it", () => {
  const g = world({ 3: [stage("like", PARK, -5, 20, { key: "running" }), walk(PARK, house(60), 20), indoors("home", house(60), 60, 1e6)] });
  g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  g.run(12000);
  assert.deepEqual([g.find(3).habit, g.find(3).haste], [HABIT.LAPS, 1.7]);
  assert.ok(g.run(20000, () => !!g.find(3)?.way) > 0, "runs on for ever");
  const p = g.find(3);
  assert.deepEqual([p.habit, p.haste, p.goal, p.sway < 1], [0, 1, -1, true]);
});

test("a park whose gate is in a lane: they are about where there is room, not sent back to the gate, and leave from there on time", () => {
  const GATE = { kind: "park", ...at(84, 7), cells: 120 }, back = walk(GATE, at(60, 7), 60, { for: { what: "goal" } });
  const g = world({ 2: [stage("goal", GATE, -5, 60, { key: "walk" }), back, stage("goal", { kind: "street", ...at(60, 7) }, (back.to - NINE) / MIN, 1e6)], 3: [stage("like", GATE, -5, 60, { key: "dancing" }), back, stage("goal", { kind: "street", ...at(60, 7) }, (back.to - NINE) / MIN, 1e6)] });
  g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  let lane = 0;
  g.run(58000, () => { for (const p of g.people) {
    const r = g.presence.lives.get(p.id);
    assert.ok(!p.lost && !p.way && r.s.what !== "way", "sent back to the gate");
    lane = p.move === 0 && g.citizens.lane(p.x, p.y) ? lane + 20 : 0;
    assert.ok(lane < 1500, "stands in the lane");
  } });
  assert.deepEqual([g.find(2).habit, g.find(3).habit, g.presence.lives.get(2).spot.moved], [HABIT.TOUR, HABIT.DANCE, true]);
  assert.ok(g.people.every((p) => p.x > at(88).x));
  assert.ok(g.run(20000, () => !!g.find(2)?.way && !!g.find(3)?.way) > 0, "do not leave when it is time");
});

test("how long they can spare to talk: on their way until they would have to hurry, at a place until they leave, at a stop until a bus is nearly there", () => {
  let on = false;
  const wait = stage("stop", STOP, -5, 50, { for: { what: "work", place: STOP } });
  const g = world({ 3: [stage("goal", PARK, -5, 40, { key: "walk" }), walk(PARK, house(60), 40), indoors("home", house(60), 90, 1e6)], 4: [wait, stage("bus", STOP, 50, 1e6, { inside: true, start: STOP, for: wait.for })], 7: toWork(7, 1, 92, 120) }, { coming: () => true, soon: () => on });
  g.presence.update(20, g.ms, g.area, g.view); g.presence.fill(g.area, g.view);
  g.run(3000);
  const left = (id) => g.presence.spare(id), late = () => g.ms - g.presence.lives.get(7).at;
  assert.ok(Math.abs(left(3) - (NINE + 40 * MIN - g.ms)) < 200, `${left(3)}`);
  const r = g.presence.lives.get(3), { at: was } = r; // behind the clock their time runs twice as fast
  r.at = r.s.to - 90000; assert.equal(left(3), 45000); r.at = was;
  assert.equal(left(4), Infinity);
  on = true; assert.equal(left(4), 0);
  assert.ok(Math.abs(left(7) - (15000 - late())) < 1, `${left(7)}`);
  assert.equal(left(99), Infinity);
  // Held up for as long as they said, they still have no need to run.
  const p = g.find(7), other = { x: p.x + 32, y: p.y }, can = left(7);
  p.chat = other;
  g.run(can - 200, () => assert.equal(p.haste, 1));
  assert.ok(left(7) >= 0);
});

test("carried: neither let go, nor taken off by a jump of the clock, nor there twice", () => {
  const g = world({ 7: toWork(7, -5, 92, 120) });
  g.run(200);
  g.presence.fill(g.area, g.view);
  g.run(4000); // out of the door
  const p = g.find(7);
  g.citizens.knockOut(p);
  g.run(400);
  assert.equal(g.citizens.lift(p, "crew"), true);
  g.run(2000);
  g.presence.clear(g.ms, p.x, p.y);
  g.run(2000);
  assert.deepEqual([g.find(7) === p, g.citizens.lifted(p), g.people.length], [true, true, 1]);
  assert.deepEqual(g.bad, []);
});
