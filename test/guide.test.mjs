import test from "node:test";
import assert from "node:assert/strict";
import { KIND } from "../game/citizens.mjs";
import { createGuide, createPaths, wayMarks } from "../game/guide.mjs";
import { DIR, buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createWays, lawnOf, waitsOf } from "../game/ways.mjs";
import { entrancesOf } from "../game/entrances.mjs";
import { metres, sitesOf } from "../game/map-marks.mjs";
import { createPlaces } from "../game/places.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const { SOLID, ROAD, WALK, CROSS, WATER } = KIND, T = 32;
const map = await loadMap(), kinds = walkKindsOf(map), { cols, rows } = map;
const lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
// where Kino can step: not a building, not water
const open = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !map.tileAt("buildings", c, r) && kinds[r * cols + c] !== WATER;
const paths = createPaths({ cols, rows, kinds, ways: createWays({ cols, rows, kinds, lawn: lawnOf(map), waits: waitsOf(map) }), lanes, open });

const mid = (c, r) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T });
const m = (route) => route.length * 3 / 32;
const cellOf = (p) => [Math.floor(p.x / T), Math.floor(p.y / T)];
const kindAt = (c, r) => kinds[r * cols + c];
const run = (question) => { assert.equal(question.run(Infinity), true); return question.route; };
// every cell gone over, in order
function over({ points }) {
  let [c, r] = cellOf(points[0]);
  const out = [[c, r]];
  for (const p of points.slice(1)) {
    const [tc, tr] = cellOf(p);
    assert.ok(c === tc || r === tr, "a slant");
    while (c !== tc || r !== tr) { c += Math.sign(tc - c); r += Math.sign(tr - r); out.push([c, r]); }
  }
  return out;
}
const sound = (route) => route.points.forEach((p, k, all) => assert.equal(p.s, k ? all[k - 1].s + Math.abs(p.x - all[k - 1].x) + Math.abs(p.y - all[k - 1].y) : 0));
// From one point of a route to the next there is a chain of links of the lanes that never leaves the stretch between them.
function lawful({ points }) {
  const key = (p) => cellOf(p).join();
  let here = lanes.nodes.map((n, i) => i).filter((i) => `${lanes.nodes[i].c},${lanes.nodes[i].r}` === key(points[0]));
  points.slice(1).forEach((q, k) => {
    const [c0, r0] = cellOf(points[k]), [c1, r1] = cellOf(q), seen = new Set(here);
    const far = (n) => Math.abs(n.c - c0) + Math.abs(n.r - r0), within = (n) => (n.c - c0) * (n.c - c1) <= 0 && (n.r - r0) * (n.r - r1) <= 0;
    for (const i of seen) for (const j of lanes.nodes[i].next) if (within(lanes.nodes[j]) && far(lanes.nodes[j]) >= far(lanes.nodes[i])) seen.add(j);
    here = [...seen].filter((i) => lanes.nodes[i].c === c1 && lanes.nodes[i].r === r1);
    assert.ok(here.length, `no lane from ${c0},${r0} to ${c1},${r1}`);
  });
}

test("on foot from don Carlos to doña Esperanza", () => {
  const route = run(paths.ask(mid(230, 66), mid(377, 129), false));
  sound(route);
  assert.ok(m(route) >= 690 && m(route) <= 760, `${m(route)} m`);
  for (const [c, r] of over(route)) assert.ok(kindAt(c, r) === WALK || kindAt(c, r) === CROSS, `${c},${r}`);
});

test("at the wheel from the plaza to San Cristóbal", () => {
  const route = run(paths.ask({ ...mid(267, 118), angle: Math.PI }, mid(377, 129), true));
  sound(route);
  assert.ok(m(route) >= 780 && m(route) <= 820, `${m(route)} m`); // 798 m, the shortest by the lanes from where the car stands
  lawful(route);
});

test("at the wheel it sets off the way the car points", () => {
  const { points } = run(paths.ask({ ...mid(267, 118), angle: Math.PI }, mid(377, 129), true));
  assert.ok(points[1].y > points[0].y);
});

test("from a yard", () => {
  const plan = ["#######", "#...###", "#...###", "##.####", "wwwwwww"], w = 7, h = 5;
  const ground = Uint8Array.from(plan.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK })[ch]);
  const free = (c, r) => c >= 0 && r >= 0 && c < w && r < h && plan[r][c] !== "#";
  const yard = createPaths({ cols: w, rows: h, kinds: ground, ways: createWays({ cols: w, rows: h, kinds: ground }), lanes: { nodes: [] }, open: free });
  const route = run(yard.ask(mid(1, 1), mid(6, 4), false)), cells = over(route);
  const pavement = cells.findIndex(([c, r]) => ground[r * w + c] === WALK);
  for (const [c, r] of cells.slice(0, pavement)) assert.ok(free(c, r), `${c},${r}`);
  assert.ok(cells.some(([c, r]) => c === 2 && r === 3), "by the gap");
  assert.deepEqual(cells.at(-1), [6, 4]);
});

test("a car in a car park or against the traffic starts at the nearest lane", () => {
  let asked = 0;
  for (let i = 0; asked < 60; i += 1117) {
    const c = i % cols, r = Math.floor(i / cols) % rows;
    if (!open(c, r) || !lanes.nodes.some((n) => Math.abs(n.c - c) + Math.abs(n.r - r) <= 8)) continue;
    const route = run(paths.ask({ ...mid(c, r), angle: asked++ * Math.PI / 2 }, mid(377, 129), true));
    assert.ok(route, `from ${c},${r}`);
    const [pc, pr] = cellOf(route.points[0]);
    assert.ok(Math.abs(pc - c) + Math.abs(pr - r) <= 8, `from ${c},${r}: ${pc},${pr}`);
  }
});

test("to the middle of the lake and to a roof", () => {
  const all = [...kinds.keys()], lake = all.filter((i) => kinds[i] === WATER), roof = all.find((i) => map.tileAt("buildings", i % cols, Math.floor(i / cols)));
  for (const i of [lake[lake.length >> 1], roof]) {
    const route = run(paths.ask(mid(230, 66), mid(i % cols, Math.floor(i / cols)), false));
    assert.ok(route);
    assert.equal(kindAt(...cellOf(route.points.at(-1))), WALK);
  }
  const there = paths.snap(...Object.values(mid(roof % cols, Math.floor(roof / cols))));
  assert.equal(kindAt(...cellOf(there)), WALK);
});

test("it stops at the edge of a park", () => {
  const whole = over(run(paths.ask(mid(230, 66), mid(377, 129), false))), [c, r] = whole.at(-1);
  const box = { x0: (c - 6) * T, y0: (r - 6) * T, x1: (c + 7) * T, y1: (r + 7) * T };
  const cells = over(run(paths.ask(mid(230, 66), { ...mid(c, r), box }, false)));
  const inside = ([a, b]) => { const p = mid(a, b); return p.x >= box.x0 && p.x < box.x1 && p.y >= box.y0 && p.y < box.y1; };
  assert.ok(inside(cells.at(-1)) && !inside(cells.at(-2)));
});

test("little by little it is the same", () => {
  for (const [driving, nodes] of [[false, 1], [true, 200]]) {
    const from = { ...mid(267, 118), angle: Math.PI }, slow = paths.ask(from, mid(377, 129), driving); // first: ways keeps what it has found
    let runs = 0;
    while (!slow.run(nodes)) { assert.equal(slow.route, null); runs++; }
    assert.ok(runs > 1, `${driving ? "at the wheel" : "on foot"} it paused ${runs} times`);
    assert.deepEqual(slow.route, run(paths.ask(from, mid(377, 129), driving)));
    assert.equal(slow.run(1), true);
  }
});

// A: a `turns` strand lies on the cells of the lane that goes straight on
test("asked from the lane where one turns off, the way turns off", () => {
  const { nodes } = lanes, on = (i, dir) => nodes[i].next.find((j) => nodes[j].dir === dir);
  const length = (c, r, dir, to) => run(paths.ask({ ...mid(c, r), angle: dir * Math.PI / 2 }, to, true)).length;
  let cells = 0;
  nodes.forEach((n) => {
    if (!n.turns) return;
    // to the end of the strand that leads out by a turn, and some cells past it
    let end = n, aside;
    for (let k = 0; end && aside === undefined && k < 20; k++) { aside = end.next.find((j) => nodes[j].dir !== end.dir); if (aside === undefined) end = nodes[on(nodes.indexOf(end), end.dir)]; }
    if (aside === undefined) return;
    let past = aside;
    for (let k = 0; k < 6 && on(past, nodes[aside].dir) !== undefined; k++) past = on(past, nodes[aside].dir);
    const to = mid(nodes[past].c, nodes[past].r), [dc, dr] = DIR[n.dir];
    cells++;
    const here = length(n.c, n.r, n.dir, to), before = length(n.c - 4 * dc, n.r - 4 * dr, n.dir, to);
    assert.ok(here <= before, `from ${n.c},${n.r} heading ${n.dir}: ${here / T} cells, ${before / T} from 4 before`);
  });
  assert.ok(cells > 10, `${cells}`);
});

// B
test("from the depth of the woods too, little by little", () => {
  const four = (i) => [i - cols, i + cols, i % cols ? i - 1 : -1, (i + 1) % cols ? i + 1 : -1].filter((j) => j >= 0 && j < kinds.length);
  const people = (i) => kinds[i] === WALK || kinds[i] === CROSS, city = new Set([66 * cols + 230]);
  for (const i of city) for (const j of four(i)) if (people(j)) city.add(j);
  const reached = new Set([...city].filter((i) => kinds[i] === WALK));
  let deepest;
  for (const i of reached) { deepest = i; for (const j of four(i)) if (open(j % cols, Math.floor(j / cols))) reached.add(j); }
  const from = mid(deepest % cols, Math.floor(deepest / cols)), question = paths.ask(from, mid(230, 66), false);
  let runs = 1;
  while (!question.run(200)) runs++;
  assert.ok(question.route, `no way from ${cellOf(from)}`);
  assert.deepEqual(cellOf(question.route.points[0]), cellOf(from));
  assert.ok(runs > 3, `${runs}`);
});

test("nowhere to go from", () => {
  const shut = createPaths({ cols, rows, kinds, ways: createWays({ cols, rows, kinds }), lanes, open: () => false });
  const off = [...kinds.keys()].find((i) => kinds[i] === ROAD), question = shut.ask(mid(off % cols, Math.floor(off / cols)), mid(377, 129), false);
  assert.equal(question.run(Infinity), true);
  assert.equal(question.route, null);
});

// A paths by hand that counts its questions: the way goes east and then north or south, from where he asks. `slow`: unanswered.
function fake() {
  const asked = [], paths = {
    slow: false, none: false, aside: 0, short: 0, // short: how far before the place the way ends
    ask(from, to, driving) {
      asked.push({ x: from.x, y: from.y, tx: to.x, ty: to.y, driving });
      const y = from.y + paths.aside, a = { x: from.x, y, s: 0 }, b = { x: to.x, y, s: Math.abs(to.x - from.x) }, c = { x: to.x, y: to.y - paths.short, s: b.s + Math.abs(to.y - paths.short - y) };
      const question = { route: null, run() { if (!paths.slow && !paths.none) question.route = { points: c.s > b.s ? [a, b, c] : [a, b], length: c.s }; return !paths.slow; } };
      return question;
    },
  };
  return { paths, asked };
}
const START = { x: 1000, y: 1000 };
function setup() {
  const { paths, asked } = fake(), guide = createGuide({ paths }), me = { ...START, angle: 0, driving: false, away: false };
  return { guide, asked, me, paths, go: (dt = 100, mission = null) => guide.update(dt, me, mission) };
}
const place = (x, y, more) => ({ x, y, name: { es: "Sitio", en: "Place" }, ...more });
const MISSION = { id: "uno.0", x: 3000, y: 1000, name: { es: "Don Carlos", en: "Don Carlos" } };

test("a chosen place wins over the mission, and the mission comes back when it is reached or dropped", () => {
  const { guide, me, go } = setup(), park = place(2000, 2000);
  go(100, MISSION);
  assert.deepEqual([guide.to.x, guide.to.y, guide.to.mission], [3000, 1000, true]);
  guide.set(park);
  assert.equal(guide.to, park);
  go(100, MISSION);
  assert.equal(guide.to, park);
  guide.drop();
  assert.equal(guide.to.x, 3000);
  guide.set(park);
  Object.assign(me, { x: 1900, y: 2000 });
  assert.equal(go(100, MISSION), null, "set down there this very update");
  assert.equal(go(100, MISSION), "there");
  assert.equal(guide.to.x, 3000);
  assert.ok(guide.route);
});

test("dropping the mission's way keeps it off until its next step", () => {
  const { guide, asked, go } = setup();
  go(100, MISSION);
  guide.drop();
  assert.equal(guide.to, null);
  assert.equal(guide.route, null);
  go(100, MISSION);
  assert.equal(guide.to, null);
  assert.equal(guide.left, 0);
  assert.equal(asked.length, 1);
  go(100, { ...MISSION, id: "uno.1" });
  assert.equal(guide.to.x, 3000);
  guide.drop();
  guide.set({ ...MISSION, id: "uno.1", mission: true });
  go(100, { ...MISSION, id: "uno.1" });
  assert.equal(guide.to.x, 3000);
  assert.ok(guide.route);
});

test("there at 160 units, or once inside the box", () => {
  const { guide, me, go } = setup();
  guide.set(place(START.x + 161, START.y));
  assert.equal(go(), null);
  me.x += 1;
  assert.equal(go(), "there");
  assert.equal(guide.to, null);
  assert.equal(go(), null);
  guide.set(place(2000, 2000, { box: { x0: 900, y0: 900, x1: 1500, y1: 1500 } }));
  assert.equal(go(), "there");
  me.x = 2900;
  me.y = 1000;
  for (let k = 0; k < 3; k++) assert.equal(go(100, MISSION), null);
});

test("a little aside is not astray", () => {
  const { guide, asked, me, go } = setup();
  guide.set(place(3000, 1000));
  go();
  me.y += 3 * T;
  for (let k = 0; k < 50; k++) go();
  assert.equal(asked.length, 1);
  me.y += 2 * T;
  for (let k = 0; k < 6; k++) go();
  assert.equal(asked.length, 1, "not yet 700 ms");
  go();
  assert.equal(asked.length, 2);
  go();
  assert.equal(guide.version, 2, "answered the next frame");
  for (let k = 0; k < 20; k++) go();
  assert.equal(asked.length, 2);
  // running away from every new route: never two within 1000 ms
  const times = [];
  for (let k = 1; k <= 60; k++) { me.y += 3 * T; const n = asked.length; go(); if (asked.length > n) times.push(k * 100); }
  assert.ok(times.length > 3);
  times.forEach((t, k) => k && assert.ok(t - times[k - 1] >= 1000, `${times}`));
});

test("getting into the car and out of it asks at once, and the old route is gone the same update", () => {
  const { guide, asked, me, paths, go } = setup();
  guide.set(place(3000, 1000));
  go();
  for (const driving of [true, false]) {
    paths.slow = true;
    me.driving = driving;
    go(16);
    assert.equal(asked.at(-1).driving, driving);
    assert.equal(guide.route, null);
    assert.equal(guide.turn, null);
    assert.equal(guide.left, 2000);
    paths.slow = false;
    go(16);
    assert.ok(guide.route);
  }
  assert.equal(asked.length, 3);
});

test("put elsewhere asks at once, and is not \"there\"", () => {
  const { guide, asked, me, go } = setup();
  guide.set(place(3000, 1000));
  go();
  me.x = 2950;
  assert.equal(go(16), null);
  assert.equal(asked.length, 2);
  assert.equal(asked[1].x, 2950);
});

test("away: no route, no questions, not there", () => {
  const { guide, asked, me, go } = setup();
  guide.set(place(3000, 1000));
  go();
  me.away = true;
  for (let k = 0; k < 30; k++) { me.x = 1000 + k * 70; assert.equal(go(), null); assert.equal(guide.route, null); }
  assert.equal(asked.length, 1);
  me.away = false;
  me.x = 1500;
  for (let k = 0; k < 30; k++) go();
  assert.equal(asked.length, 2);
  assert.ok(guide.route);
});

test("the mission's person walks about", () => {
  for (const [step, most] of [[T, 5], [0, 1]]) {
    const { asked, go } = setup();
    for (let k = 0; k <= 100; k++) go(100, { ...MISSION, x: MISSION.x + step * Math.floor(k / 10) });
    assert.ok(asked.length <= most && asked.length >= Math.min(most, 2), `${asked.length}`);
  }
});

test("how far along, what is left and the turn ahead", () => {
  const { guide, me, go } = setup(), out = {};
  guide.set(place(2000, 1600));
  go();
  assert.deepEqual([guide.at, guide.left, guide.turn], [0, 1600, Math.PI]);
  me.x = 1300;
  go();
  assert.deepEqual([guide.at, guide.left], [300, 1300]);
  me.x = 1600; go(); me.x = 1900; go(); me.x = 2000; me.y = 1200; go();
  assert.deepEqual([guide.at, guide.left, guide.turn], [1200, 400, Math.PI]);
  assert.equal(guide.along(500, out), out);
  assert.deepEqual(out, { x: 1500, y: 1000, angle: Math.PI / 2 });
});

test("the arrows stay put on the ground", () => {
  for (const [driving, near, gap] of [[false, 18, 22], [true, 44, 40]]) {
    const { guide, me, go } = setup(), out = Array.from({ length: 14 }, () => ({ x: 0, y: 0, angle: 0 }));
    me.driving = driving;
    assert.equal(wayMarks(guide, driving, out), 0);
    guide.set(place(1601, 1000));
    go();
    const marks = () => out.slice(0, wayMarks(guide, driving, out)).map((p) => p.x);
    const first = marks();
    me.x += 10;
    go();
    const second = marks();
    assert.equal(first.length, 14);
    assert.ok(first[0] - START.x >= near && second[0] - me.x >= near);
    first.slice(1).forEach((x, k) => assert.equal(x - first[k], gap));
    assert.deepEqual(second.filter((x) => first.includes(x)), first.slice(first.indexOf(second[0])));
    assert.ok(first.indexOf(second[0]) <= 1);
    me.x = 1500;
    go();
    assert.equal(marks().at(-1), 1601);
  }
});

// D
test("a car far from the lane its way starts at does not ask again while it stands", () => {
  const { guide, asked, me, paths, go } = setup();
  paths.aside = 9 * T;
  me.driving = true;
  guide.set(place(3000, 2000));
  for (let k = 0; k < 100; k++) go();
  assert.equal(asked.length, 1);
});

test("who joined the way and came back near where he asked gets a new one", () => {
  const { guide, asked, me, go } = setup();
  guide.set(place(3000, 1000));
  go();
  for (const x of [1150, 1300]) { me.x = x; go(); }
  me.x = 1100; // 200 from what is left of the way, 100 from where he asked
  for (let k = 0; k < 20; k++) go();
  assert.equal(asked.length, 2);
});

// E
test("with no way the guide points straight and asks again once he has moved on", () => {
  const { guide, asked, me, paths, go } = setup(), out = Array.from({ length: 14 }, () => ({ x: 0, y: 0, angle: 0 }));
  paths.none = true;
  guide.set(place(START.x + 600, START.y + 800));
  for (let k = 0; k < 40; k++) assert.equal(go(), null);
  assert.deepEqual([guide.route, guide.left, guide.turn, guide.along(0, out[0]), wayMarks(guide, false, out)], [null, 1000, null, null, 0]);
  assert.equal(asked.length, 1);
  me.x += 5 * T;
  for (let k = 0; k < 10; k++) go();
  assert.equal(asked.length, 2);
});

test("searching: while a question is out, not with its answer, not when there is no way", () => {
  const asks = [];
  const guide = createGuide({ paths: { ask: () => { const q = { done: false, route: null, run: () => q.done }; asks.push(q); return q; } } });
  const me = { x: 0, y: 0, angle: 0, driving: false, away: false }, go = () => guide.update(20, me, null);
  assert.equal(guide.searching, false);
  guide.set({ x: 3000, y: 0, name: null });
  go();
  assert.deepEqual([guide.searching, guide.route], [true, null]);
  asks[0].done = true; // no way at all
  go();
  assert.deepEqual([guide.searching, guide.route], [false, null]);
});

test("an errand wins over the chosen place and the mission, and gives each back as it was", () => {
  const { guide, asked, me, go } = setup(), park = place(2000, 2000), fare = place(5000, 1000);
  go(100, MISSION);
  guide.set(park);
  go(100, MISSION);
  guide.errand(fare);
  assert.deepEqual([guide.to, guide.route, guide.onErrand], [fare, null, true]);
  go(100, MISSION);
  assert.deepEqual([guide.to, guide.route?.length, asked.at(-1).tx], [fare, 4000, 5000]);
  guide.drop(); // nothing of the errand
  go(100, MISSION);
  assert.equal(guide.to, fare);
  guide.errand(null);
  assert.deepEqual([guide.to.x, guide.onErrand], [3000, false], "the chosen place was dropped underneath");
  guide.set(park);
  guide.errand(fare);
  guide.set(park);
  assert.equal(guide.to, fare, "chosen during the errand: kept for after it");
  Object.assign(me, { x: 2000, y: 2000 });
  go(100, MISSION);
  assert.equal(go(100, MISSION), null, "at the chosen place during an errand");
  me.x = 5000; me.y = 1000;
  go(100, MISSION);
  assert.equal(go(100, MISSION), null, "at the errand's place: who sent him there says when");
  guide.errand(null);
  assert.equal(guide.to, park);
  assert.equal(guide.route, null, "the errand's way went with it");
  go(100, MISSION);
  assert.ok(guide.route);
});

test("with no errand, errand(null) keeps the way as it is", () => {
  const { guide, asked, go } = setup();
  go(100, MISSION);
  const { route } = guide;
  guide.errand(null);
  assert.equal(guide.route, route);
  go(100, MISSION);
  assert.equal(asked.length, 1);
});

// At the wheel the lane may end short of the place.
test("at the wheel, a way that ends short: what is left counts the rest, and near its end he is to go on on foot", () => {
  const { guide, me, paths, go } = setup();
  paths.short = 300; // the way: 1000 east, 300 south; the place 300 further south
  me.driving = true;
  guide.set(place(2000, 1600));
  go();
  assert.deepEqual([guide.left, guide.turn, guide.afoot], [1600, Math.PI, false], "what is left counts the rest; the first stretch turns as ever");
  for (const x of [1500, 2000]) { me.x = x; go(); }
  me.y = 1203; go();
  assert.deepEqual([guide.left, guide.turn, guide.afoot], [397, Math.PI, false], "97 of the way left");
  me.y = 1204; go();
  assert.deepEqual([guide.left, guide.afoot], [396, true], "96 left");
  me.y = 1350;
  assert.equal(go(), null);
  assert.deepEqual([guide.left, guide.afoot], [300, true], "past the end");
  guide.set(place(2000, 1600));
  assert.equal(guide.afoot, false, "until a new way is asked");
});

test("on the last stretch the turn is from the way's end to the place", () => {
  const me = { ...START, angle: 0, driving: true, away: false };
  const paths = { ask: () => ({ route: { points: [{ ...START, s: 0 }, { x: 2000, y: 1000, s: 1000 }], length: 1000 }, run: () => true }) }; // east
  const short = createGuide({ paths });
  short.set(place(2000, 1400));
  short.update(100, me, null);
  assert.deepEqual([short.turn, short.left, short.afoot], [Math.PI, 1400, false]);
});

test("no rest to walk on foot, nor where the way ends at the place", () => {
  const { guide, me, paths, go } = setup();
  paths.short = 300;
  guide.set(place(2000, 1600));
  go();
  assert.deepEqual([guide.left, guide.afoot], [1300, false], "on foot");
  paths.short = 160;
  me.driving = true;
  go();
  assert.deepEqual([guide.left, guide.afoot], [1440, false], "160 short is there");
});

test("to the Plaza de Bolívar by car: the lane ends short of it, and on foot the way goes on to it", () => {
  const e = entrancesOf(map, kinds), places = createPlaces({ ...map, objects: e.objects }, { kinds, entrances: e.at });
  const plaza = sitesOf({ places, objects: map.objects }).find((s) => s.name.es === "Plaza de Bolívar");
  const guide = createGuide({ paths }), me = { ...mid(230, 66), angle: Math.PI, driving: true, away: false };
  const go = () => guide.update(100, me, null);
  // along the way, a little each update
  const follow = () => { const { route } = guide; for (let s = 0; ; s += 2 * T) { guide.along(Math.min(s, route.length), me); const said = go(); if (said || s >= route.length) return said; } };
  guide.set(plaza);
  while (!guide.route) go();
  const { route } = guide, end = route.points.at(-1), missing = Math.hypot(plaza.x - end.x, plaza.y - end.y);
  assert.ok(missing > 160, `${missing}`);
  assert.equal(follow(), null, "there is not said");
  assert.equal(guide.route, route);
  assert.equal(metres(guide.left), metres(missing));
  assert.equal(guide.afoot, true);
  me.driving = false;
  go();
  assert.equal(guide.afoot, false);
  while (!guide.route) go();
  assert.equal(follow(), "there");
});
