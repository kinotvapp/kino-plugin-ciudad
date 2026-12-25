// Kino on TransmiKino (game/ride.mjs), with the city's own map, lights and buses: boarding, the fare, getting off, what goes wrong on
// the way, and fast travel. The presses are fingers on what draw() has painted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClock } from "../game/clock.mjs";
import { solidGrid, touchesSolid } from "../game/collide.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createMoney } from "../game/money.mjs";
import { createRide } from "../game/ride.mjs";
import { buildSignals } from "../game/signals.mjs";
import { stationScene } from "../game/stations.mjs";
import { PACE } from "../game/driving.mjs";
import { createTransit } from "../game/transit.mjs";
import { standIn } from "../tools/settle_people.mjs";

const DT = 1000 / 60, FARE = 3500, W = 915, H = 412, storage = { get: async () => null, set: async () => {} };
const map = await loadTiled("city.tmj", { loadJson: async (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url))), loadImage: async () => null });
const { cols, rows, objects } = map, isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3;
const signals = buildSignals(buildLanes(cols, rows, laneRoad(map), busways(map)), cols, rows, isCross);
const grid = solidGrid(cols, rows, 32, () => false, stationScene(objects, standIn, { tile: 32 }).solids);

const anyAt = ({ transit }, at) => transit.openAt(at, 0) ?? transit.openAt(at, 1);

function play({ start = FARE * 10, hour = 7, h = H, w = W } = {}) {
  const clock = createClock({ storage, start: hour * 60 }), { wallet } = createMoney({ storage, now: () => clock.ms, start });
  const transit = createTransit({ objects, signals, isCross, vehicle: { length: 205, width: 28, kind: "heavy" } });
  const people = [], me = { x: 0, y: 0, w: 8, h: 8 }, citizens = { get count() { return people.length; }, at: (i) => people[i] };
  const ride = createRide({ transit, wallet, clock, citizens, me }), written = [], centre = () => ({ x: me.x + 4, y: me.y + 4 });
  const ctx = new Proxy({ measureText: (s) => ({ width: 7 * s.length }), fillText: (s, x, y) => written.push({ s, x, y }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  let lights = 0, sat = 0, events = [], ready = true;
  const g = {
    clock, wallet, transit, people, me, ride, centre, events, stop: (name, row) => transit.stops.find((s) => s.name === name && (row === undefined || Math.floor(s.y / 32) === row)), set ready(v) { ready = v; },
    step(ms = DT) { for (let t = 0; t < ms - 1e-6; t += DT) { lights += DT; clock.advance(DT); transit.update(DT, lights, clock.hour); const e = ride.update(DT, ready); if (e) events.push(e); } },
    until(done, ms = 300000) { for (let t = 0; t < ms && !done(); t += DT) g.step(); assert.ok(done(), String(done)); },
    set(ms) { lights += ms; },
    put(at) { me.x = at.x - 4; me.y = at.y - 4; g.step(); },
    painted() { written.length = 0; ride.draw(ctx, w, h, 1); return written.map((q) => q.s); },
    tap(x, y) { ride.draw(ctx, w, h, 1); const took = ride.down(x, y, 1); ride.up(1); return took; },
    here: () => transit.stops.find((s) => centre().x >= s.wait.x && centre().x < s.wait.x + s.wait.w && centre().y >= s.wait.y && centre().y < s.wait.y + s.wait.h),
    // side: 0 the upper button, 1 the lower; else the one that shows
    board(side = ride.aboard ? sat : +!transit.openAt(g.here(), 0)) { if (!ride.aboard) sat = side; return g.tap(w - 46, h - 46 - 76 * (ride.aboard && side === sat ? 1 : 3 - side)); }, travel: () => g.tap(w - 46, h - 46 - 76),
    choose(name) { g.painted(); const q = written.find((o) => o.s === name); return g.tap(q.x + 5, q.y); },
    open: (at) => g.until(() => anyAt(g, at)),
    getOn(name = "Calle 16") { const at = g.stop(name); g.put(at); g.open(at); g.step(); g.board(); g.step(); assert.ok(ride.aboard); g.step(600); return at; },
    bus: () => transit.buses.find((b) => b.placed && Math.hypot(b.x - centre().x, b.y - centre().y) < 1),
  };
  return g;
}
// On a cell of the stop's platform, touching neither anybody nor the glass, looking to the turnstiles.
function stands({ me, people, ride }, at) {
  const x = me.x + 4, y = me.y + 4, { wait } = at;
  assert.ok(x > wait.x && x < wait.x + wait.w && y > wait.y && y < wait.y + wait.h, `not at ${at.name}`);
  assert.ok(!touchesSolid(grid, Math.floor(x / 32), Math.floor(y / 32)), "in the glass");
  for (const p of people) assert.ok(Math.hypot(p.x - x, p.y - y) >= 16, "in somebody");
  assert.equal(ride.dir, at.x > wait.x + wait.w / 2 ? 2 : 6);
}

test("the buttons: fast travel on a platform only, boarding while a bus is open there", () => {
  const g = play(), at = g.stop("Calle 16");
  g.put({ x: at.x, y: at.y + 200 });
  assert.deepEqual(g.painted(), []);
  assert.equal(g.travel(), false, "a finger taken by nothing");
  g.put(at);
  g.until(() => !anyAt(g, at)); g.step();
  assert.deepEqual(g.painted(), ["Fast travel"]);
  assert.equal(g.board(), false);
  g.open(at); g.step();
  assert.deepEqual(g.painted().filter((q) => !/^To Portal .* · \$3\.500$/.test(q)), ["Fast travel"]);
  assert.ok(g.painted().length > 1);
  g.ready = false; g.step();
  assert.deepEqual(g.painted(), []);
  assert.equal(g.board(), false);
});

test("he boards, pays once, is where the bus is, and the terminal puts him off", () => {
  const g = play(), at = g.getOn(), bus = g.bus(), end = g.transit.terminal(bus), names = bus.line.stops.map((s) => s.name), calls = [];
  assert.deepEqual([g.events, g.wallet.balance, g.wallet.last.what, g.ride.away, g.ride.busy], [["on"], FARE * 9, "transit", true, true]);
  assert.notEqual(bus.next === at && bus.doors ? g.transit.following(bus) : bus.next, at);
  g.until(() => {
    if (!g.ride.aboard) return true;
    assert.deepEqual(g.centre(), { x: bus.x, y: bus.y });
    const [pill] = g.painted().slice(-1), next = g.transit.following(bus);
    if (calls.at(-1) !== pill) calls.push(pill);
    assert.ok(pill === `K · ${end.name} · ${g.transit.arriving(bus) ? "Arriving at" : "Next:"} ${next.name}`, pill);
  });
  const way = names.indexOf(end.name) ? names : names.toReversed(), rest = way.slice(way.indexOf(at.name) + 1);
  assert.deepEqual(calls.map((s) => s.split(" · ")[2]), rest.flatMap((n) => [`Next: ${n}`, `Arriving at ${n}`]));
  assert.deepEqual([g.events, g.wallet.balance], [["on", "off"], FARE * 9]);
  stands(g, end);
  assert.ok(!g.painted().some((q) => q.startsWith(`To ${end.name}`)), "aboard a bus that goes nowhere");
});

test("two directions: a button each, saying where it goes, at its own place; he boards the bus of the one he presses", () => {
  const says = ["To Portal Chicó · $3.500", "To Portal Primera de Mayo · $3.500"];
  const both = (o) => { const g = play(o), at = g.stop("Calle 16"); g.put(at); g.until(() => g.transit.openAt(at, 0) && g.transit.openAt(at, 1)); g.step(); return { g, at }; };
  for (const side of [0, 1]) {
    const { g, at } = both(), bus = g.transit.openAt(at, side);
    assert.deepEqual(g.painted(), [...says, "Fast travel"]);
    assert.ok(side ? bus.y > at.y : bus.y < at.y);
    g.board(side); g.board(side); g.step();
    assert.deepEqual([g.ride.aboard, g.bus() === bus, g.wallet.balance], [true, true, FARE * 9]);
    assert.ok(g.painted().at(-1).startsWith(`K · ${says[side].slice(3, -9)} · `));
    assert.equal(g.board(1 - side), false);
    assert.ok(g.painted().includes("Get off"));
    // with one bus only its own button is there, where it was
    const q = play(), there = q.stop("Calle 16");
    q.put(there); q.until(() => q.transit.openAt(there, side) && !q.transit.openAt(there, 1 - side)); q.step();
    assert.deepEqual(q.painted(), [says[side], "Fast travel"]);
    assert.equal(q.board(1 - side), false);
    q.board(side); q.step();
    assert.ok(q.ride.aboard);
  }
  const { g } = both({ start: 0 });
  g.board(1); g.step();
  assert.deepEqual(g.painted(), [says[0], "Not enough money: $3.500", "Fast travel"]);
});

test("not enough money: it says so for two seconds and nothing happens", () => {
  const g = play({ start: FARE - 1 }), at = g.stop("Calle 16");
  g.put(at); g.open(at); g.step(); g.board(); g.step();
  assert.deepEqual([g.ride.aboard, g.wallet.balance, g.events], [false, FARE - 1, []]);
  assert.ok(g.painted().includes("Not enough money: $3.500"));
  g.step(2000);
  assert.ok(!g.painted().includes("Not enough money: $3.500"));
  g.travel(); g.step(); g.choose("Calle 11"); g.step(1000);
  assert.ok(g.painted().includes("Not enough money: $3.500") && g.centre().x === at.x, "travelled for nothing");
});

test("getting off: at once with the doors open, else at the next stop, unless taken back; a double tap is one", () => {
  const g = play(), at = g.stop("Calle 16");
  g.put(at); g.open(at); g.step(); g.board(); g.board(); g.step(); g.board(); g.step();
  assert.ok(g.ride.aboard, "off again by the second tap");
  g.step(500); g.board(); g.step();
  assert.deepEqual([g.ride.aboard, g.events], [false, ["on", "off"]]);
  stands(g, at);

  g.step(600);
  g.getOn();
  const bus = g.bus(), paid = g.wallet.balance;
  g.until(() => !bus.doors); g.step(500);
  const first = bus.next;
  g.board(); g.step();
  assert.ok(g.painted().includes(`Getting off at ${first.name}`));
  g.board(); g.step();
  assert.ok(g.painted().includes("Get off"));
  g.until(() => bus.doors); g.step(1000);
  assert.ok(g.ride.aboard && bus.next === first, "put off though he took it back");
  g.until(() => !bus.doors);
  const second = bus.next;
  g.board();
  g.until(() => !g.ride.aboard);
  assert.ok(bus.doors && bus.next === second && g.wallet.balance === paid);
  stands(g, second);
});

test("off onto a free cell, the nearest one; on a full platform where there is most room", () => {
  const g = play(), at = g.getOn(), { wait } = at, cells = Array.from({ length: wait.w / 32 }, (_, i) => wait.x + 16 + 32 * i);
  for (const x of cells.slice(1)) g.people.push({ x: x + 5, y: wait.y + 12 });
  g.board(); g.step();
  stands(g, at);
  assert.equal(g.centre().x, cells[0]);
  g.people.push({ x: cells[0], y: wait.y + 16 }, { x: cells[2], y: wait.y + 16 });
  g.people[2].x += 11; // the one of the fourth cell stands at its edge
  g.step(600); g.open(at); g.step(); g.board(); g.step(600); g.board(); g.step();
  assert.deepEqual([g.ride.aboard, g.centre().x], [false, cells[3]]);
});

test("the clock set anew or a bus gone: he stands at the nearest stop; who may not act for a while stays aboard", () => {
  for (const upset of [(g) => g.set(500000), (g) => g.set(-20000), (g) => { const b = g.bus(), { update } = g.transit; g.transit.update = () => { b.placed = false; }; g.step(); g.transit.update = update; }]) {
    const g = play(); g.getOn();
    const bus = g.bus(); g.until(() => !bus.doors && bus.speed > 100);
    const { x } = g.centre(), near = g.transit.stops.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    upset(g); g.step();
    assert.deepEqual([g.ride.aboard, g.events], [false, ["on", "moved"]]);
    stands(g, near);
  }
  const g = play(); g.getOn(); g.ready = false; g.step(1000); g.ready = true; g.step();
  assert.ok(g.ride.aboard);
});

test("fast travel: the panel, the fare, the fade, the clock, the other platform", () => {
  const g = play({ hour: 12 }), from = g.stop("Portal Chicó"), to = g.stop("Portal Primera de Mayo");
  g.put(from);
  g.travel(); g.step();
  assert.ok(g.ride.busy && !g.ride.away);
  const names = g.transit.lines[0].stops.map((s) => s.name), said = g.painted();
  assert.deepEqual(said.filter((s) => names.includes(s)), names);
  assert.ok(said[0] === "Fast travel · $3.500" && said.filter((s) => s === "You are here").length === 1);
  assert.equal(g.tap(5, 5), true, "a finger beside the panel moves him");
  g.choose(from.name); g.step();
  assert.ok(g.ride.busy && g.wallet.balance === FARE * 10, "paid to stay");
  const before = g.clock.ms, takes = g.transit.travelMs(from, to, g.clock.hour);
  assert.ok(takes > 200000 / PACE && takes < 260000 / PACE, `${takes}`); // 20 s of waiting and some 200 on the way: more than the clock may jump
  g.choose(to.name);
  assert.equal(g.wallet.balance, FARE * 9);
  g.step(100);
  assert.ok(g.clock.ms - before < 150, "the clock jumps before it is dark");
  assert.ok(g.ride.away && g.ride.dark > 0.3 && g.ride.dark < 0.6 && g.centre().x === from.x);
  g.people.push({ x: to.x, y: to.y });
  let late = 0;
  g.until(() => { if (g.ride.away) late = g.clock.ms - before; return !g.ride.away; });
  assert.ok(late < 300 && Math.abs(g.clock.ms - before - late - 40000) < 20, `${late} ${g.clock.ms - before}`);
  assert.deepEqual([g.ride.busy, g.ride.dark, g.events, g.ride.lead], [false, 0, ["moved"], { x: 0, y: 0 }]);
  stands(g, to);
  g.people.push({ ...g.centre() }); // the streets are filled after he is there
  g.step(); g.step();
  stands(g, to);
});

test("a short hop moves the clock by what it takes, not by the most it may", () => {
  const g = play(), from = g.stop("Calle 16"), to = g.stop("Policía Central"), takes = g.transit.travelMs(from, to, 7);
  g.put(from); g.travel(); g.step(); g.choose(to.name);
  const before = g.clock.ms;
  g.until(() => !g.ride.away);
  assert.ok(takes < 38000 / PACE && Math.abs(g.clock.ms - before - takes) < 300, `${takes} ${g.clock.ms - before}`);
});

test("the panel closes by its cross, off the platform and on leaving; it fits a phone with seven stations and with twenty", () => {
  const g = play(), at = g.stop("Calle 16"), shut = (f) => { g.put(at); g.travel(); g.step(); assert.ok(g.ride.busy); f(); g.step(); assert.ok(!g.ride.busy); };
  shut(() => g.tap(W / 2 + 128, (H - 8 * 44) / 2 + 22));
  shut(() => g.put({ x: at.x, y: at.y + 100 }));
  shut(() => { g.ready = false; g.step(); g.ready = true; });
  shut(() => g.ride.close());
  for (const n of [7, 20]) {
    const line = g.transit.lines[0], own = line.stops, ys = [];
    line.stops = Array.from({ length: n }, (_, i) => own[i] ?? { ...own[0], name: `${i}` });
    g.put(at); g.travel(); g.step();
    const boxes = []; // of the separators, one a station
    g.ride.draw(new Proxy({ measureText: () => ({ width: 50 }), fillRect: (x, y, w, h) => { if (h === 1) boxes.push([x - 8, y, w + 16]); } }, { get: (o, k) => o[k] ?? (() => {}), set: () => true }), W, H, 1);
    assert.equal(boxes.length, n);
    for (const [x, y, w] of boxes) assert.ok(x >= 0 && x + w <= W && y >= 44 && y + 44 <= H, `${n}: ${x},${y}`);
    line.stops = own; g.ride.close(); g.step();
  }
});

test("nothing is painted anew while nothing changes", () => {
  const g = play(), at = g.stop("Calle 16");
  g.put(at); g.until(() => !anyAt(g, at)); g.step(); g.painted();
  for (let i = 0; i < 20; i++) { g.step(); assert.equal(g.ride.dirty, !!anyAt(g, at)); if (g.ride.dirty) break; }
  g.getOn();
  const bus = g.bus(); g.until(() => !bus.doors && bus.speed > 100); g.painted();
  g.step(300);
  assert.equal(g.ride.dirty, false);
  g.board(); g.step();
  assert.equal(g.ride.dirty, true);
});

// Line B: a stop for each direction, on the pavements of Avenida Caracas.
test("at the kerb one direction stops, so there is one button; the bus, the pill, the portal where it turns", () => {
  for (const [row, to, says] of [[110, "Portal Norte", "To Portal Norte · $3.500"], [114, "Portal Sur", "To Portal Sur · $3.500"]]) {
    const g = play(), at = g.stop("Caracas - Calle 13", row);
    g.put(at); g.open(at); g.step();
    assert.deepEqual(g.painted(), [says, "Fast travel"]);
    g.board(); g.step();
    assert.deepEqual([g.ride.aboard, g.wallet.balance, g.bus().line.name], [true, FARE * 9, "B"]);
    assert.ok(g.painted().at(-1).startsWith(`B · ${to} · `));
    g.until(() => !g.ride.aboard);
    const { me, transit } = g, end = g.stop(to);
    assert.ok(g.centre().y > end.wait.y && g.centre().y < end.wait.y + 32 && g.centre().x > end.wait.x && g.centre().x < end.wait.x + end.wait.w && !touchesSolid(grid, Math.floor(me.x / 32), Math.floor(me.y / 32)), "not where the buses leave from");
    assert.equal(g.ride.dir, to === "Portal Norte" ? 4 : 0, "he looks at the road");
    assert.ok(transit.stops.filter((s) => s.name === to).length === 1);
  }
});

test("fast travel at the kerb: the places of its own line, once each; here is here on either side", () => {
  const places = ["Portal Norte", "Caracas - Calle 16", "Caracas - Calle 13", "Portal Sur"];
  for (const row of [110, 114]) {
    const g = play(), at = g.stop("Caracas - Calle 16", row);
    g.put(at); g.travel(); g.step();
    const said = g.painted();
    assert.deepEqual(said.filter((s) => g.transit.stops.some((q) => q.name === s)), places);
    assert.equal(said.filter((s) => s === "You are here").length, 1);
    g.choose("Caracas - Calle 16"); g.step();
    assert.ok(g.ride.busy && g.wallet.balance === FARE * 10);
    g.choose("Portal Sur"); g.until(() => !g.ride.away);
    assert.equal(g.here().name, "Portal Sur");
  }
});

test("a transfer: within 60 game minutes of getting off the next boarding is free, once; after them it is not", () => {
  // from line K's Calle 13 to the stop of line B by the same calle, and back
  for (const [a, b] of [[["Calle 13"], ["Caracas - Calle 13", 110]], [["Caracas - Calle 13", 114], ["Calle 13"]]]) for (const late of [false, true]) {
    const g = play({ hour: 12 }), from = g.stop(...a), to = g.stop(...b);
    g.put(from); g.open(from); g.step(); g.board(); g.step(600); g.board();
    g.until(() => !g.ride.aboard);
    assert.equal(g.wallet.balance, FARE * 9);
    const off = g.clock.ms;
    if (late) g.clock.advance(60000 - 100); // it runs out while he looks on
    g.step(600);
    g.put(to); g.open(to); g.step();
    if (late) g.until(() => g.clock.ms >= off + 60000 && anyAt(g, to));
    else g.clock.advance(Math.max(0, off + 58000 - g.clock.ms)); // the last moment
    g.step();
    const said = g.painted().filter((s) => s.startsWith("To "));
    assert.ok(said.length && said.every((s) => s.endsWith(late ? " · $3.500" : " · Free transfer")), said.join());
    g.board(); g.step();
    assert.deepEqual([g.ride.aboard, g.wallet.balance], [true, FARE * (late ? 8 : 9)]);
    if (late) continue;
    g.step(600); g.board(); g.until(() => !g.ride.aboard); g.step(600);
    const at = g.here(); g.open(at); g.step();
    assert.ok(g.painted().some((s) => s.startsWith("To ") && s.endsWith(" · $3.500")), "a transfer after a transfer");
  }
});

test("a long ride does not eat up the transfer; with no money left it still takes him; fast travel is always paid", () => {
  const g = play({ start: FARE }), from = g.stop("Portal Norte");
  g.put(from); g.open(from); g.step(); g.board(); g.step();
  const on = g.clock.ms;
  g.until(() => !g.ride.aboard);
  assert.ok(g.clock.ms - on > 60000 && g.wallet.balance === 0);
  g.travel(); g.step(); g.choose("Portal Norte"); g.step();
  assert.ok(!g.ride.away && g.wallet.balance === 0);
  g.ride.close();
  const at = g.stop("Portal Sur");
  g.step(600); g.until(() => anyAt(g, at), 55000); g.step(); g.board(); g.step();
  assert.deepEqual([g.ride.aboard, g.wallet.balance], [true, 0]);
});

test("a bus held up on its way: he stays aboard, and gets there", () => {
  const g = play(), { transit } = g, { update } = transit, wall = [];
  transit.update = (dt, clock, hour) => update(dt, clock, hour, wall);
  g.getOn(); const bus = g.bus();
  g.until(() => !bus.doors && bus.speed > 100);
  wall.push({ x: bus.x + bus.hx * 400, y: bus.y, w: 48, h: 24, angle: bus.angle });
  g.step(90000);
  assert.ok(g.ride.aboard && bus.speed === 0 && Math.abs(g.centre().x - bus.x) < 1);
  wall.length = 0; g.board();
  g.until(() => !g.ride.aboard);
  assert.ok(g.here());
});

test("for the keys: the button nearest the corner, a station by its number, the panel shut", () => {
  const g = play(), at = g.stop("Calle 16");
  g.put(at); g.open(at); g.step(); g.painted();
  assert.deepEqual([g.ride.act.x, g.ride.act.y], [W - 46, H - 46 - 76], "fast travel, over the fist");
  g.ride.act.go(); g.step(); g.painted();
  assert.equal(g.ride.act, null);
  assert.equal(g.ride.back(), true);
  assert.equal(g.ride.back(), false);
  assert.equal(g.ride.option(0), false);
});

test("on the bus the button to get off is over the fist whichever side he boarded by", () => {
  for (const [name, side] of [["Calle 16", 0], ["Calle 16", 1]]) {
    const g = play(), at = g.stop(name);
    g.put(at);
    g.until(() => g.transit.openAt(at, side)); g.step();
    g.painted();
    assert.deepEqual([g.ride.act.y], [H - 46 - 76], "on the platform nothing moves: fast travel");
    assert.ok(g.tap(W - 46, H - 46 - 76 * (3 - side)));
    g.step(600);
    assert.ok(g.ride.aboard);
    g.painted();
    assert.deepEqual([g.ride.act.x, g.ride.act.y], [W - 46, H - 46 - 76], `side ${side}`);
  }
});
