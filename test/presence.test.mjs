// presence.mjs with a timetable of its own: a street, doors, a park and a stop, and people whose day is written here.
import test from "node:test";
import assert from "node:assert/strict";
import { DOORWAY, KIND, POSE, createCitizens } from "../game/citizens.mjs";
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
function world(days, { known = () => true, gone = () => false, asleep = false, cam = 100, limit = 32, mayCross, w = 960, cross = [], stalls = [] } = {}) {
  const kinds = Uint8Array.from(GROUND);
  for (const c of cross) kinds[5 * COLS + c] = kinds[5 * COLS + c + 1] = KIND.CROSS; // and under it the lane beside the houses across
  if (cross.length) for (let c = 0; c < COLS; c++) kinds[6 * COLS + c] = WALK;
  const ways = createWays({ cols: COLS, rows: ROWS, kinds, stops: [] }), citizens = createCitizens({ cols: COLS, rows: ROWS, kinds, next: ways.nextCell, perSector: 3, fills: (id) => presence.fills(id), mayCross });
  citizens.limit = limit;
  const { come } = citizens;
  citizens.come = (...a) => { const p = come.apply(citizens, a); if (p) asked.came++; return p; };
  const ids = Object.keys(days).map(Number), again = [], said = [], asked = { step: [], at: [], came: 0 };
  const routines = {
    stageAt({ id, whole }, ms) { assert.ok(!gone(id), "the day of somebody who drowned"); assert.ok(whole || known(id), `${id} is not worked out: only whoIs says who they are`); asked.at.push(ms); return known(id) ? days[id].find((s) => ms < s.to) ?? days[id].at(-1) : { what: asleep ? "sleep" : "home", place: days[id][0].place, from: 0, to: 1e12, inside: true, simple: true }; },
    dayOf({ id }) { return known(id) ? days[id] : [{ simple: true }]; },
    askWay({ id }, s) { const out = { way: null, run() { out.way = ways.wayBetween(s.start, s.place, Math.min(id, s.with ?? id)); return true; } }; return out; },
    sayStage({ id }, ms) { said.push([id, ms]); return { es: `${id} ${this.stageAt({ id }, ms).what}`, en: "" }; },
    timetable: () => ({ ready: () => ids.every(known), step(ms, n) { asked.step.push(n); }, again: (id) => again.push(id),
      near(x, y, r, ms, out) { let n = 0; for (const id of ids) if (!gone(id)) { const s = routines.stageAt({ id, whole: true }, ms); if (!s.inside && !s.simple) out[n++] = id; } return n; } }),
  };
  const view = { x: cam * 32 - w / 2, y: 0, w, h: 440 }, area = { x: view.x - 200, y: -200, w: w + 400, h: 840 }, stops = [at(20), at(110), at(180)];
  const presence = createPresence({ routines, ways, citizens, places: { homes, workplaces: () => [shop(80), shop(120), PARK, ...stalls] }, stops, ids, who: (id) => ({ id, whole: true }), gone, kinds, cols: COLS });
  const seen = (p) => p.x >= view.x && p.x < view.x + view.w && p.y >= view.y && p.y < view.y + view.h, shown = new Map(), bad = [];
  const g = { ms: NINE, citizens, presence, view, area, days, again, said, asked, bad, seen,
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
  assert.ok(g.run(60000, () => { const p = g.find(4); if (p) last = p.x; return !p; }) > 0, "waits for ever");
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

test("no more than the limit: the nearest stay, the furthest out of view gives way", () => {
  const days = {};
  for (let i = 0; i < 20; i++) days[i + 1] = [stage("near", house(70 + 2 * i), -5, 900, { key: "door" }), indoors("home", house(70 + 2 * i), 900, 1e6)];
  const g = world(days, { limit: 16, w: 640 });
  g.run(15000);
  assert.ok(g.citizens.count <= 16);
  assert.ok(g.asked.came < 40, `${g.asked.came} times: they push each other out`);
  for (let i = 0; i < 20; i++) if (Math.abs(70 + 2 * i - 100) < 9) assert.ok(g.find(i + 1), `${70 + 2 * i} is missing`);
  assert.deepEqual(g.bad, []);
});

test("a short walk in view is not missed for want of room: they come out as soon as there is some", () => {
  const days = { 99: toWork(99, 3, 100, 104) };
  for (let i = 0; i < 20; i++) days[i + 1] = [stage("near", house(66 + 4 * i), -5, 900, { key: "door" }), indoors("home", house(66 + 4 * i), 900, 1e6)];
  const g = world(days, { limit: 16, w: 1600 });
  g.run(2500);
  assert.equal(g.citizens.count, 16);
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

test("whoever is more than half a minute behind hurries", () => {
  const days = { 7: toWork(7, 1, 92, 120) }, g = world(days);
  g.run(3000);
  const p = g.find(7);
  assert.equal(p.haste, 1);
  g.citizens.hold(p);
  g.run(40000);
  g.citizens.release(p);
  g.run(3000);
  assert.ok(p.haste > 1.2);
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
  const g = world(days, { limit: 16, w: 640 }); // in view from 90 to 110
  g.run(16000);
  assert.equal(g.citizens.count, 16);
  const out = () => g.people.filter((p) => !g.seen(p)), left = [], { leave } = g.citizens;
  g.citizens.leave = (p) => { left.push(p.id); leave(p); };
  g.run(4000);
  assert.deepEqual(left, [], "for nobody");
  const filler = out()[0], other = out().find((p) => p !== filler && Math.abs(p.x - 3216) > Math.abs(filler.x - 3216)) ?? out().at(-1);
  filler.real = false;
  g.presence.lives.get(other.id).ahead = 1;
  g.days[99] = near(100);
  const near2 = g.presence.table.near;
  g.presence.table.near = (x, y, r, ms, list) => { const n = near2(x, y, r, ms, list); list[n] = 99; return n + 1; };
  g.run(3000);
  assert.equal(left[0], filler.id, `${left} for ${filler.id}, other ${other.id}, ${g.people.map((p) => p.id + "@" + (p.x / 32 | 0)).join(" ")}`);
  assert.ok(!left.includes(other.id));
});
