import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { t } from "../game/kit/text.mjs";
import { PACE } from "../game/driving.mjs";
import { LINES, WORK, atKerb, createTaxi, fareOf, stopsOf, timeOf } from "../game/taxi.mjs";
import { buildLanes, busways, laneCells, laneRoad } from "../game/lanes.mjs";
import { createPlaces } from "../game/places.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const COLS = 160, ROWS = 16, SIZE = { x: 0, y: 0, w: COLS * 32, h: ROWS * 32 };
const at = (c) => c * 32 + 16;
// A street along rows 7 to 9, pavement on both sides.
const kinds = () => Uint8Array.from({ length: COLS * ROWS }, (_, i) => { const r = Math.floor(i / COLS); return r >= 7 && r <= 9 ? KIND.ROAD : KIND.WALK; });
const laneRows = (c, r) => r >= 7 && r <= 9;
const stop = (c, key = `s${c}`) => ({ key, name: { es: `el ${key}`, en: `the ${key}` }, x: at(c), y: at(7) });

// The cab at column 10, heading east; neighbour 40 on the pavement 5 cells ahead.
function street({ stops = [stop(70)], map = kinds(), who = [[40, 15, 6]], seed = 1, fits, see } = {}) {
  const citizens = createCitizens({ cols: COLS, rows: ROWS, kinds: map });
  for (const [id, c, r] of who) citizens.arrive(id, at(c), at(r));
  const cab = { x: at(10), y: at(7), hx: 1, hy: 0, speed: 0, vehicle: { width: 31, length: 57.5 } };
  const money = [], told = [], heard = [], input = { cab, working: true, calm: true, chased: false, view: SIZE };
  const taxi = createTaxi({ citizens, stops, seed, fits, see, isLane: laneRows, earn: (n) => money.push(n), tell: (what, p) => told.push([what, p.id]) });
  const g = {
    citizens, cab, money, told, heard, input, taxi,
    person: (id = 40) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i); return null; },
    step(ms = 50) {
      taxi.update(ms, input);
      for (let i = 0; i < taxi.count; i++) heard.push({ ...taxi.events[i] });
    },
    wait(ms, dt = 50) { for (let t = 0; t < ms; t += dt) g.step(dt); },
    until(state, most = 30000) { for (let t = 0; taxi.state !== state; t += 50) { assert.ok(t < most, `no ${state}: ${taxi.state}`); g.step(); } },
    types: () => heard.map((e) => e.type),
    // Stands beside whoever calls until they are in.
    pickUp() { g.until("hailing"); const p = taxi.client.p; cab.x = p.x; g.until("riding"); },
    goTo(s = taxi.ride.to) { cab.x = s.x; cab.y = s.y; cab.speed = 0; },
    // Gone from the streets and kept off them.
    inside: (id = 40) => !g.person(id) && !citizens.ready(id),
    back: (id = 40) => !!g.person(id),
  };
  return g;
}

test("fare and time", () => {
  assert.deepEqual([fareOf(40), timeOf(40), fareOf(100), timeOf(100)], [9000, 15000 + 16000 / PACE, 16000, 15000 + 40000 / PACE]);
});

test("the button says what he is doing", () => {
  assert.deepEqual(WORK.map((w) => [t(w, "es"), t(w, "en")]), [["Trabajar", "Work"], ["Trabajando", "Working"]]);
});

test("lines: six of each at least, in both languages", () => {
  for (const list of [LINES.hail, LINES.to({ es: "el cine", en: "the cinema" }), LINES.paid, LINES.late, LINES.scared, LINES.police, LINES.left]) {
    assert.ok(list.length >= 6);
    for (const l of list) assert.ok(l.es && l.en);
  }
  const cine = LINES.to({ es: "el cine", en: "the cinema" });
  assert.equal(cine[0].es, "Al cine, por favor");
  assert.ok(cine.every((l) => /(Al|el) cine/.test(l.es) && !/\ba el\b/i.test(l.es) && l.en.includes("the cinema")));
  assert.equal(LINES.to({ es: "la iglesia", en: "the church" })[0].es, "A la iglesia, por favor");
  assert.equal(LINES.to({ es: "El Buen Sabor", en: "the Buen Sabor" })[0].es, "A El Buen Sabor, por favor");
});

test("stopsOf: named places with a lane within 3 cells, and the lane cell to stop in", () => {
  const isLane = (c, r) => r === 7;
  const place = (key, r, name = { es: key, en: key }) => ({ key, name, x: at(5), y: at(r) });
  assert.deepEqual(stopsOf([place("near", 4), place("far", 3), place("home", 6, null)], isLane), [{ key: "near", name: { es: "near", en: "near" }, x: at(5), y: at(7) }]);
});

test("put on, somebody hails within 1.5 to 4 s: held, facing the cab, arm out", () => {
  const g = street();
  g.wait(1500);
  assert.equal(g.taxi.state, "free");
  g.until("hailing", 2600);
  const p = g.person();
  assert.deepEqual([g.citizens.held(p), p.by, p.pose, p.blowMs, p.dir], [true, "taxi", POSE.PUNCH, -1, 6]);
  assert.equal(g.taxi.client.id, 40);
  const e = g.heard.at(-1);
  assert.deepEqual([e.type, e.id], ["hail", 40]);
  assert.ok(LINES.hail.some((l) => l.es === e.say.es));
});

test("who may not hail", () => {
  const no = (opts, spoil = () => {}) => { const g = street(opts); spoil(g); g.wait(30000); assert.equal(g.taxi.state, "free"); };
  no({ who: [[40, 12, 6]] }); // under 3 cells
  no({ who: [[40, 21, 6]] }); // over 9
  no({ who: [[40, 5, 6]] }, (g) => { g.cab.speed = 60; }); // behind him as he drives
  no({ who: [[40, 15, 4]] }); // the road 3 cells off
  no({ fits: () => false });
  no({ see: () => false });
  no({}, (g) => (g.input.view = { x: 0, y: 0, w: 100, h: 100 }));
  no({}, (g) => g.citizens.hold(g.person(), "talk"));
});

test("let go: 12 cells away, after 20 s, the police, no cab", () => {
  for (const spoil of [(g) => (g.cab.x = at(28)), (g) => g.wait(20000), (g) => (g.input.chased = true), (g) => (g.input.cab = null), (g) => g.taxi.end()]) {
    const g = street();
    g.until("hailing");
    spoil(g);
    g.step();
    const p = g.person();
    assert.deepEqual([g.taxi.client, g.citizens.held(p), p.pose], [null, false, POSE.NONE]);
    assert.ok(g.types().includes("gone"));
  }
});

test("after a ride, or after who gave up, the next one calls 3 to 6 s later", () => {
  for (const end of [(g) => { g.pickUp(); g.goTo(); g.step(); }, (g) => { g.until("hailing"); g.wait(20000); }]) {
    const g = street({ who: [[40, 15, 6], [41, 75, 6], [42, 16, 6]] });
    end(g);
    assert.equal(g.taxi.state, "free");
    g.cab.x = at(10);
    g.wait(2900);
    assert.equal(g.taxi.state, "free");
    g.until("hailing", 3200);
  }
});

test("the road 2 cells off is near enough: they hail, walk to the door and get in", () => {
  const g = street({ who: [[40, 15, 5]] });
  g.until("hailing");
  g.cab.x = g.person().x;
  g.until("riding", 3000);
});

test("driven past and more than 6 cells away for 1.5 s: they give up; standing or coming back, they go on calling", () => {
  for (const [speed, way, gone] of [[100, 1, true], [0, 1, false], [100, -1, false]]) {
    const g = street({ who: [[40, 15, 6]] });
    g.until("hailing");
    g.cab.x = g.person().x + (way > 0 ? 6 * 32 : 11 * 32);
    g.cab.speed = speed;
    for (let t = 0; t < 1400; t += 50) { g.cab.x += way * speed / 20; g.step(); }
    assert.equal(g.taxi.state, "hailing");
    for (let t = 0; t < 300; t += 50) { g.cab.x += way * speed / 20; g.step(); }
    assert.equal(g.taxi.state, gone ? "free" : "hailing", `${speed} ${way}`);
  }
});

test("driving, the one ahead with room to brake is preferred; standing, the nearest", () => {
  for (let seed = 1; seed < 8; seed++) {
    for (const [speed, id] of [[60, 41], [0, 40]]) {
      const g = street({ seed, who: [[40, 13, 6], [41, 16, 6], [42, 19, 6]] });
      g.cab.speed = speed;
      g.until("hailing");
      if (speed) assert.notEqual(g.taxi.client.id, 40, `seed ${seed}`);
      else assert.equal(g.taxi.client.id, id, `seed ${seed}`);
    }
  }
});

test("driving down a long street with people about, they call: the first before 6 s, 8 or more in 2 minutes", () => {
  const cols = 448, map = Uint8Array.from({ length: cols * ROWS }, (_, i) => { const r = Math.floor(i / cols); return r >= 7 && r <= 9 ? KIND.ROAD : KIND.WALK; });
  const citizens = createCitizens({ cols, rows: ROWS, kinds: map });
  const cab = { x: at(12), y: at(7), hx: 1, hy: 0, speed: 100, vehicle: { width: 31, length: 57.5 } };
  const view = { x: 0, y: 0, w: 640, h: ROWS * 32 }, area = { x: 0, y: 0, w: 1600, h: ROWS * 32 }, calls = [];
  const taxi = createTaxi({ citizens, stops: [stop(70)], isLane: laneRows, earn() {}, tell() {} }), input = { cab, working: true, calm: true, chased: false, view };
  for (let t = 50; t <= 120000; t += 50) {
    cab.x += 5;
    view.x = cab.x - 320; area.x = cab.x - 800;
    citizens.update(50, cab, area, view);
    taxi.update(50, input);
    for (let i = 0; i < taxi.count; i++) if (taxi.events[i].type === "hail") calls.push(t / 1000);
  }
  assert.ok(calls[0] < 6 && calls.length >= 8, `${calls.length} calls, first at ${calls[0]} s: ${calls}`);
});

test("standing still, anybody around may hail him, behind him too", () => {
  const g = street({ who: [[40, 5, 6]] });
  g.until("hailing");
});

test("driven past whoever calls: the mark at the edge of the screen with an arrow to them; points() says so", () => {
  const g = street(), words = [], turns = [];
  const ctx = new Proxy({ fillText: (s, x, y) => words.push([String(s), x, y]), rotate: (a) => turns.push(a), createLinearGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: s.length * 7 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  g.until("hailing");
  const p = g.person(), near = { x: p.x, y: p.y, w: 640, h: 360 }, far = { x: p.x + 500, y: p.y, w: 640, h: 360 };
  assert.equal(g.taxi.points(near, 640, 360), false);
  g.taxi.draw(ctx, near, 640, 360);
  assert.equal(turns.length, 0);
  words.length = 0;
  assert.equal(g.taxi.points(far, 640, 360), true);
  g.taxi.draw(ctx, far, 640, 360);
  const [s, x, y] = words.find(([w]) => /Taxi!/.test(w)) ?? assert.fail("no mark");
  assert.ok(x >= 28 && x < 100 && y > 0 && y < 360, `${s} at ${x},${y}`);
  assert.ok(Math.abs(Math.abs(turns[0]) - Math.PI) < 0.3, `${turns[0]}`); // west, at them
  g.cab.x = p.x; g.until("riding");
  assert.equal(g.taxi.points(far, 640, 360), true);
});

test("working off: nobody calls, nothing drawn", () => {
  const g = street();
  g.input.working = false;
  g.wait(30000);
  assert.equal(g.taxi.state, "off");
  g.taxi.draw(null, null, 640, 360); // touches nothing
});

test("put off while they call or walk up: they go their way", () => {
  for (const near of [false, true]) {
    const g = street();
    g.until("hailing");
    if (near) { g.cab.x = g.person().x; g.step(); assert.equal(g.taxi.state, "boarding"); }
    g.input.working = false;
    g.step();
    assert.deepEqual([g.taxi.state, g.citizens.held(g.person())], ["off", false]);
  }
});

test("put off with a passenger: the ride goes on to its pay, and nobody calls after it", () => {
  const g = street({ who: [[40, 15, 6], [41, 75, 6]] });
  g.pickUp();
  g.input.working = false;
  g.wait(1000);
  assert.equal(g.taxi.state, "riding");
  g.goTo();
  g.step();
  assert.equal(g.money.length, 1);
  g.wait(30000);
  assert.equal(g.taxi.state, "off");
});

test("standing beside them they walk to the door and get in; driving off 3 cells they call again", () => {
  const g = street();
  g.until("hailing");
  const p = g.person();
  g.cab.x = p.x; g.cab.speed = 20; g.step();
  assert.equal(g.taxi.state, "hailing", "not while it moves");
  g.cab.speed = 0; g.step();
  assert.equal(g.taxi.state, "boarding");
  const x = p.x, y = p.y;
  g.step(100);
  assert.ok(Math.abs(Math.hypot(p.x - x, p.y - y) - 7) < 0.1 && p.pose === POSE.NONE, "70 u/s");
  g.cab.x += 3 * 32 + 8; g.cab.speed = 60; g.step();
  assert.deepEqual([g.taxi.state, p.pose], ["hailing", POSE.PUNCH]);
  g.cab.x = p.x; g.cab.speed = 0;
  g.until("riding");
  assert.deepEqual([g.inside(), g.taxi.client, g.types().filter((t) => t === "board").length], [true, { id: 40, p: null }, 1]);
  assert.ok(g.heard.find((e) => e.type === "board").say.es.match(/(Al|el) s70/));
});

test("the stop: 40 to 110 cells, else the farthest", () => {
  for (let seed = 1; seed < 6; seed++) {
    const g = street({ seed, stops: [stop(30), stop(70), stop(140)] });
    g.pickUp();
    assert.equal(g.taxi.ride.to.key, "s70");
  }
  const g = street({ stops: [stop(30), stop(40), stop(2)] });
  g.pickUp();
  assert.equal(g.taxi.ride.to.key, "s40");
  const { fare, total, left, knocks } = g.taxi.ride;
  const cells = Math.abs(40 - Math.floor(g.cab.x / 32));
  assert.deepEqual([fare, total, left, knocks], [fareOf(cells), timeOf(cells), timeOf(cells), 0]);
});

test("on time: the fare and a tip, once, out by the door, and a good ride", () => {
  const g = street();
  g.pickUp();
  const { fare } = g.taxi.ride;
  g.goTo();
  g.cab.speed = 30; g.step();
  assert.equal(g.money.length, 0, "not standing");
  g.cab.speed = 0;
  g.wait(3000); // waiting at the door, or round beside it
  g.cab.x += 40; g.wait(1000);
  const n = fare + Math.round(fare / 4 / 500) * 500;
  assert.deepEqual([g.money, g.told, g.taxi.state, g.taxi.ride, g.taxi.client], [[n], [["good_ride", 40]], "free", null, null]);
  assert.ok(g.back() && !g.citizens.held(g.person()));
  assert.equal(g.heard.find((e) => e.type === "paid").n, n);
  assert.ok(g.types().includes("door"));
});

test("late: half, no tip, nothing to remember", () => {
  const g = street();
  g.pickUp();
  const { fare, total } = g.taxi.ride;
  g.wait(total + 1000, 500);
  assert.deepEqual([g.taxi.state, g.taxi.ride.left], ["riding", 0]);
  g.goTo(); g.step();
  assert.deepEqual([g.money, g.told], [[fare / 2], []]);
  assert.equal(g.heard.find((e) => e.type === "late").n, fare / 2);
});

test("hard knocks: a tenth each, one a second; two make it no good ride", () => {
  const g = street();
  g.pickUp();
  const { fare } = g.taxi.ride;
  g.taxi.knock(69);
  g.taxi.knock(70); g.taxi.knock(200);
  g.wait(1000);
  g.taxi.knock(90);
  assert.equal(g.taxi.ride.knocks, 2);
  g.goTo(); g.step();
  assert.deepEqual([g.money, g.told], [[fare + Math.round(fare / 4 / 500) * 500 - fare / 5], []]);
});

test("at the fifth knock: frightened, out at the next halt, unpaid, a bad ride", () => {
  const g = street();
  g.pickUp();
  g.cab.speed = 100;
  for (let i = 0; i < 5; i++) { g.taxi.knock(80); g.wait(1000); }
  assert.deepEqual([g.taxi.state, g.taxi.ride, g.told], ["leaving", null, [["bad_ride", 40]]]);
  assert.ok(LINES.scared.some((l) => l.es === g.heard.find((e) => e.type === "scared").say.es));
  g.cab.speed = 0; g.step();
  assert.deepEqual([g.taxi.state, g.money, g.back()], ["free", [], true]);
});

test("the police after him: out at the next halt, unpaid, nothing told", () => {
  const g = street();
  g.pickUp();
  g.cab.speed = 100; g.input.calm = false; g.input.chased = true; g.wait(500);
  assert.equal(g.taxi.state, "leaving");
  assert.ok(LINES.police.some((l) => l.es === g.heard.find((e) => e.type === "scared").say.es));
  g.cab.speed = 0; g.step();
  assert.deepEqual([g.money, g.told, g.back()], [[], [], true]);
});

test("a fine is no chase: whoever rides stays, whoever calls goes on calling, and nobody new calls", () => {
  const g = street();
  g.until("hailing");
  g.input.calm = false; g.wait(500);
  assert.equal(g.taxi.state, "hailing");
  g.input.calm = true; g.pickUp();
  g.input.calm = false; g.cab.speed = 0; g.wait(500);
  assert.equal(g.taxi.state, "riding");
  const h = street();
  h.input.calm = false; h.wait(30000);
  assert.equal(h.taxi.state, "free");
});

test("he leaves them in the middle of a ride, or the taxi is a wreck: they say so, get out and do not pay", () => {
  for (const spoil of [(g) => (g.input.cab = null), (g) => { g.cab.dead = true; g.cab.speed = 0; }]) {
    const g = street();
    g.pickUp();
    spoil(g);
    g.step();
    const e = g.heard.find((q) => q.type === "left");
    assert.ok(e && LINES.left.some((l) => l.es === e.say.es), "nothing said");
    assert.deepEqual([g.money, g.told, g.taxi.client, g.back()], [[], [], null, true]);
  }
  const g = street();
  g.pickUp(); g.cab.dead = true; g.cab.speed = 100; g.step();
  assert.equal(g.taxi.state, "riding"); // not out of a car that still rolls
  const h = street();
  h.pickUp(); h.taxi.end(); h.step();
  assert.ok(!h.types().includes("left"), "a catch or a faint has its own words");
});

test("he gets out, or it is over: out where the car stands, unpaid", () => {
  for (const spoil of [(g) => (g.input.cab = null), (g) => g.taxi.end()]) {
    const g = street();
    g.pickUp();
    const x = g.cab.x;
    spoil(g);
    g.step();
    assert.ok(Math.abs(g.person().x - x) < 40);
    assert.deepEqual([g.money, g.taxi.client, g.taxi.ride], [[], null, null]);
  }
});

test("no room by one door, the other; none at all: paid, and absent no more", () => {
  for (const [shut, out] of [[[6], true], [[6, 7, 8], false]]) {
    const map = kinds(), g = street({ map });
    g.pickUp();
    g.goTo();
    g.cab.y = at(7);
    for (const r of shut) map.fill(KIND.WATER, r * COLS, (r + 1) * COLS);
    g.step();
    assert.equal(g.money.length, 1);
    assert.equal(g.back(), out);
    assert.equal(g.citizens.ready(40), !out);
    if (out) assert.ok(g.person().y > g.cab.y);
  }
});

test("whoever calls or walks up and is somebody else's, or gone, is not touched", () => {
  const spoils = [
    (g, p) => g.citizens.hold(p, "fight"), (g, p) => g.citizens.knockOut(p), (g, p) => g.citizens.flee(p, 0, 0, 1000),
    (g, p) => g.citizens.dismiss(p, 1000),
  ];
  for (const boarding of [false, true]) for (const spoil of spoils) {
    const g = street();
    g.until("hailing");
    const p = g.person();
    if (boarding) { g.cab.x = p.x; g.step(); }
    spoil(g, p);
    const was = [p.id, p.by, p.pose, p.x, p.y];
    g.step();
    assert.deepEqual([g.taxi.client, g.taxi.state, p.id, p.by, p.pose, p.x, p.y], [null, "free", ...was]);
    assert.ok(g.types().includes("gone"));
  }
});

test("draws: the mark over who hails, then the arrow and the panel, inside the screen", () => {
  for (const w of [640, 360]) {
    const g = street(), words = [], boxes = [];
    const ctx = new Proxy({ fillText: (s, x, y) => words.push(String(s)), arcTo: (x, y) => boxes.push([x, y]), createLinearGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: s.length * 7 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    const cam = { x: at(15), y: at(7), w: 640, h: 360 };
    g.until("hailing");
    g.taxi.draw(ctx, cam, w, 360);
    assert.ok(words.some((s) => /Taxi!/.test(s)));
    g.cab.x = g.person().x; g.until("riding");
    words.length = boxes.length = 0;
    g.taxi.draw(ctx, cam, w, 360);
    assert.ok(words.some((s) => s.includes("s70")) && words.some((s) => /^\d:\d\d$/.test(s)));
    for (const [x, y] of boxes) assert.ok(x >= 0 && x <= w && y >= 0 && y <= 360 && (x >= 190 || y >= 40), `${x},${y}`);
  }
});

test("whoever falls in the water, calling or walking up, is not touched", () => {
  for (const boarding of [false, true]) {
    const map = kinds(), g = street({ map });
    g.until("hailing");
    const p = g.person();
    if (boarding) { g.cab.x = p.x; g.step(); }
    map.fill(KIND.WATER, 5 * COLS, 6 * COLS);
    g.citizens.move(p, 0, -32);
    g.step();
    assert.deepEqual([g.taxi.client, g.taxi.state, p.by], [null, "free", null]);
  }
});

test("the slot of who calls is somebody else by then: not touched", () => {
  const g = street();
  g.until("hailing");
  const p = g.taxi.client.p;
  p.id = 41;
  g.step();
  assert.deepEqual([g.taxi.client, g.citizens.held(p), p.by, p.pose], [null, true, "taxi", POSE.PUNCH]);
});

test("no door to stand at while they walk up: the arm comes down and they wait", () => {
  const map = kinds(), g = street({ map });
  g.until("hailing");
  const p = g.person();
  map[6 * COLS + 16] = map[8 * COLS + 16] = KIND.WATER;
  g.cab.x = p.x + 40;
  g.step();
  assert.deepEqual([g.taxi.state, p.pose, p.x], ["boarding", POSE.NONE, at(15)]);
});

test("something in between on their way to the door: in all the same after 3 s, once it stands", () => {
  const map = kinds(), g = street({ map });
  g.until("hailing");
  const p = g.person();
  map[6 * COLS + 14] = KIND.SOLID;
  g.cab.x = p.x - 40;
  g.wait(2900);
  assert.equal(g.taxi.state, "boarding");
  g.wait(200);
  assert.deepEqual([g.taxi.state, g.citizens.held(p)], ["riding", false]);
});

test("one knock and on time is still a good ride", () => {
  const g = street();
  g.pickUp();
  g.taxi.knock(80);
  g.goTo(); g.step();
  assert.deepEqual(g.told, [["good_ride", 40]]);
});

test("in a ride: a way on the ground hides the edge arrow, the destination in view is ringed and pinned, the panel keeps off the minimap", () => {
  const g = street();
  g.pickUp();
  const turns = [], tips = [], rings = [], boxes = [];
  const ctx = new Proxy({ rotate: (a) => turns.push(a), moveTo: (x, y) => tips.push([x, y]), arc: (x, y, r) => rings.push([x, y, r]), arcTo: (x, y) => boxes.push([x, y]), createLinearGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: s.length * 7 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  const to = g.taxi.ride.to, away = { x: to.x - 2000, y: to.y, w: 640, h: 360 }, there = { x: to.x, y: to.y, w: 640, h: 360 };
  g.taxi.draw(ctx, away, 640, 360, false);
  assert.equal(turns.length, 1, "no way yet: the arrow");
  g.taxi.draw(ctx, away, 640, 360, true);
  assert.equal(turns.length, 1, "a way on the ground: no arrow");
  tips.length = rings.length = 0;
  g.taxi.draw(ctx, there, 640, 360, true);
  assert.ok(rings.some(([x, y, r]) => x === 320 && y === 180 && r === 16), "no ring");
  assert.ok(tips.some(([x, y]) => x === 320 && y < 180 - 16), "no pin over the ring");
  for (const [w, h] of [[640, 360], [844, 390]]) {
    boxes.length = 0;
    g.taxi.draw(ctx, { ...there, w, h }, w, h, true);
    assert.ok(boxes.length && boxes.every(([x]) => x <= w - 156), `${w}x${h}: under the minimap`);
  }
});

test("up to the right the arrow and its word keep off the minimap: who calls out of view, and a ride with no way yet", () => {
  const spots = [], words = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === "translate" ? (x, y) => spots.push([x, y]) : k === "fillText" ? (s, x, y) => words.push([s, x, y]) : k === "measureText" ? (s) => ({ width: 6 * s.length }) : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const g = street(), clear = ([x, y]) => x < 640 - 156 || y > 170;
  g.until("hailing");
  const p = g.person(), cam = (at) => ({ x: at.x - 2000, y: at.y + 1200, z: 400, w: 640, h: 360, angle: 0 });
  g.taxi.draw(ctx, cam(p), 640, 360);
  assert.ok(spots.length === 1 && clear(spots[0]), `the arrow at ${spots}`);
  assert.ok(words.every(([, x, y]) => clear([x, y])), `the word at ${words}`);
  spots.length = 0;
  g.pickUp();
  g.taxi.draw(ctx, cam(g.taxi.ride.to), 640, 360);
  assert.ok(spots.length === 1 && clear(spots[0]), `the ride's at ${spots}`);
});

test("on the real map every destination, and every cell one hails from, has a lane within 96 units", async () => {
  const map = await loadMap(), kinds = walkKindsOf(map), { cols, rows } = map, lane = laneCells(buildLanes(cols, rows, laneRoad(map), busways(map)));
  const isLane = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && lane[r * cols + c] === 1;
  const kindAt = (x, y) => kinds[Math.floor(y / 32) * cols + Math.floor(x / 32)];
  const laneNear = ({ x, y }) => { for (let r = Math.floor(y / 32) - 3; r <= Math.floor(y / 32) + 3; r++) for (let c = Math.floor(x / 32) - 3; c <= Math.floor(x / 32) + 3; c++) if (isLane(c, r) && Math.hypot(at(c) - x, at(r) - y) <= 96) return true; return false; };
  const stops = stopsOf(createPlaces(map, { kinds }).workplaces(), isLane);
  assert.ok(stops.length >= 150, `${stops.length} stops`);
  for (const s of stops) assert.ok(laneNear(s), s.key);
  let from = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = { x: at(c), y: at(r) };
    if (!atKerb(p, kindAt, isLane)) continue;
    from++;
    assert.ok(laneNear(p), `${c},${r}`);
  }
  assert.ok(from > 5000, `${from} cells to hail from`);
});

test("out by the pavement's door; with none on either, by the right one, not into the other lane", () => {
  for (const [row, south] of [[7, false], [9, true], [8, true]]) { // eastwards: his left is north, his right south
    const g = street();
    g.pickUp();
    g.goTo();
    g.cab.y = at(row);
    g.step();
    assert.equal(g.person().y > g.cab.y, south, `row ${row}`);
  }
  const g = street({ map: new Uint8Array(COLS * ROWS).fill(KIND.WALK), who: [[40, 15, 6]] });
  g.pickUp();
  g.goTo();
  g.step();
  assert.ok(g.person().y > g.cab.y, "pavement on both sides");
});

test("the last client does not hail again until another has ridden or given up", () => {
  const g = street({ who: [[40, 15, 6], [41, 75, 6]] });
  g.pickUp();
  g.goTo();
  g.step();
  g.cab.x = g.person().x - 5 * 32;
  g.wait(30000);
  assert.equal(g.taxi.state, "free");
  g.citizens.arrive(42, g.person().x + 32, at(6));
  g.until("hailing");
  assert.equal(g.taxi.client.id, 42);
  g.wait(20000); // 42 gives up: 40 may call again
  g.citizens.dismiss(g.person(42), Infinity);
  g.until("hailing");
  assert.equal(g.taxi.client.id, 40);
});

test("the way found is long: the ride gets the time for it, once", () => {
  const g = street();
  g.taxi.reach(1e5); // no ride: nothing
  g.pickUp();
  g.wait(1000);
  const { total, left } = g.taxi.ride;
  g.taxi.reach(100);
  assert.deepEqual([g.taxi.ride.total, g.taxi.ride.left], [total, left], "a short way takes nothing off");
  const h = street();
  h.pickUp();
  h.wait(1000);
  const was = { ...h.taxi.ride }, more = 15000 + 8000 / (80 * PACE) * 1000 - was.total;
  h.taxi.reach(8000);
  h.taxi.reach(20000);
  assert.deepEqual([h.taxi.ride.total, h.taxi.ride.left], [was.total + more, was.left + more]);
});
