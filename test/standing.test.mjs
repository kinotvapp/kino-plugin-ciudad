import test from "node:test";
import assert from "node:assert/strict";
import { KIND } from "../game/citizens.mjs";
import { isSolidCell, moveBox, solidGrid } from "../game/collide.mjs";
import { createParked } from "../game/parked.mjs";
import { buildLanes } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createStanding } from "../game/standing.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const T = 32, N = 20, taxi = VEHICLES.find((v) => v.id === "taxi");
function street({ onWay, driven } = {}) {
  const parked = createParked([{ id: 7, type: "parked", x: 5 * T + 16, y: 5 * T + 16, properties: { vehicle: "taxi", dir: 1 } }, { id: 8, type: "parked", x: 12 * T + 16, y: 5 * T + 16, properties: { vehicle: "motorbike", dir: 0 } }], VEHICLES);
  const grid = solidGrid(N, N, T, () => false, parked.solids), kinds = new Uint8Array(N * N).fill(KIND.WALK), log = [], shut = new Set(), lists = [[], []];
  const traffic = { take: (t) => log.push(["take", t.uid]), giveBack: (t) => log.push(["giveBack", t.uid]), passable: (t) => !shut.has(t.uid) };
  const s = createStanding({ parked, grid, kinds, traffic, onWay, driven, lists }), closed = () => kinds.reduce((n, k) => n + (k === KIND.SOLID ? 1 : 0), 0);
  const stops = (x, y) => { const b = { x: x - 60, y: y - 4, w: 8, h: 8 }; moveBox(b, 200, 0, grid); return b.x < x + 60; };
  return { s, kinds, log, shut, lists, closed, stops, parked, traffic };
}

test("the map's parked ones: found by a point, shut to people, solid; taken, nothing of them is left", () => {
  const w = street(), t = w.s.at(5 * T + 30, 5 * T + 16);
  assert.deepEqual([t.uid, t.parked, t.empty, t.hx, w.s.list.length], ["p7", true, true, 1, 2]);
  assert.ok(w.closed() >= 2 && w.stops(t.x, t.y));
  assert.equal(w.kinds[5 * N + 5], KIND.SOLID);
  assert.ok(w.s.take(t) && !w.s.take(t));
  assert.deepEqual([w.s.at(t.x, t.y), w.kinds[5 * N + 5], w.stops(t.x, t.y), w.s.list.length], [null, KIND.WALK, false, 1]);
  assert.deepEqual(w.log, [["take", "p7"]]);
  assert.equal(w.s.at(12 * T + 16, 5 * T + 16).uid, "p8", "the other one");
});

test("one that Kino leaves: in everybody's list under its own name, people walk round it; taken again, as if it had never been", () => {
  const w = street(), before = w.closed(), t = w.s.put(taxi, 300, 420, 0.7, "p7");
  assert.deepEqual([w.lists[0], w.lists[1], w.log], [[t], [t], [["giveBack", "p7"]]]);
  assert.ok(w.closed() > before && w.closed() <= before + 4 && w.kinds[Math.floor(420 / T) * N + Math.floor(300 / T)] === KIND.SOLID);
  assert.equal(w.s.at(300, 420), null);
  w.s.take(t);
  assert.deepEqual([w.lists[0].length, w.lists[1].length, w.closed()], [0, 0, before]);
});

test("two over the same cells: the cell opens when both are gone", () => {
  const w = street(), a = w.s.put(taxi, 300, 420, 0, 1), b = w.s.put(taxi, 312, 420, 0, 2), i = Math.floor(420 / T) * N + Math.floor(300 / T);
  w.s.take(b); assert.equal(w.kinds[i], KIND.SOLID);
  w.s.take(a); assert.equal(w.kinds[i], KIND.WALK);
  const c = w.s.put(taxi, 300, 420, 0, 3), d = w.s.put(taxi, 312, 420, 0, 4);
  w.s.take(c); assert.equal(w.kinds[i], KIND.SOLID, "under the second");
  w.s.take(d); assert.equal(w.kinds[i], KIND.WALK);
});

test("tidying up: unseen, one that shuts the street goes, and the oldest of more than six; the map's never", () => {
  const w = street(), seen = new Set();
  const left = Array.from({ length: 7 }, (_, i) => w.s.put(taxi, 100 + 60 * i, 500, 0, i + 1));
  left.forEach((t) => seen.add(t));
  assert.equal(w.s.tidy((t) => seen.has(t)), null);
  w.shut.add(3); seen.delete(left[2]); seen.delete(left[4]);
  assert.equal(w.s.tidy((t) => seen.has(t)), left[2]);
  assert.equal(w.s.tidy((t) => seen.has(t)), null, "six may stay");
  w.s.put(taxi, 100, 560, 0, 9); seen.delete(left[0]);
  assert.equal(w.s.tidy((t) => seen.has(t)), left[0]);
  w.shut.add("p7");
  for (let k = 0; k < 9; k++) w.s.tidy(() => false);
  assert.ok(w.s.list.some((t) => t.uid === "p7"));
});

test("left on another day, and unseen: its owner has it back", () => {
  const { s } = street(), t = s.put(taxi, 300, 300, 0, "x");
  assert.equal(s.tidy(() => false, 5), null);
  assert.equal(s.tidy(() => false, 5), null, "the same day");
  assert.equal(s.tidy(() => true, 6), null, "he sees it");
  assert.equal(s.tidy(() => false, 6), t);
});

test("one that holds the traffic up: gone after 40 s, after 80 s also while he looks; not beside cars that move now and then; on the busway as soon as he does not", () => {
  const { s, traffic } = street(), CAR = { vehicle: taxi, x: 300, y: 240, placed: true, halted: false, speed: 0 };
  traffic.cars = [CAR];
  const after = (seen, each = () => {}) => { const t = s.put(taxi, 300, 300, 0, "j"); for (let ms = 500; ms <= 200000; ms += 500) { each(ms); if (s.tidy(() => seen, 1, 500)) return ms; } s.take(t); return -1; };
  assert.deepEqual([after(false), after(true)], [40500, 80500]);
  s.update(1000); // the last one is gone, too
  // Before his eyes it dissolves within a second: whole until then, its street shut.
  const t = s.put(taxi, 300, 300, 0, "f");
  for (let ms = 500; ms <= 80500; ms += 500) s.tidy(() => true, 1, 500);
  for (let ms = 0; ms < 960; ms += 40) { s.update(40); assert.ok(s.list.includes(t) && t.fade > 0 && t.fade < 1); }
  s.update(60); assert.ok(!s.list.includes(t) && !t.placed);
  s.update(40);
  assert.equal(after(true, (ms) => { CAR.speed = ms % 30000 < 500 ? 50 : 0; }), -1, "a red light");
  CAR.speed = 0; CAR.y = 100;
  assert.equal(after(true), -1, "it waits for something else");
  const bus = street({ onWay: () => true });
  bus.s.put(taxi, 300, 300, 0, "b");
  assert.equal(bus.s.tidy(() => true), null);
  assert.ok(bus.s.tidy(() => false));
});

test("a parked one that he drove off in is back in its place on another day, whole and under a new name: not in view, nor onto somebody, nor while it is still about", () => {
  let at = "p7";
  const { s, stops, traffic, closed } = street({ driven: () => at }), [p] = s.list, { x, y } = p, shut = closed(), here = () => s.list.includes(p), by = { x: x + 40, y, placed: true, uid: 99, speed: 50 };
  traffic.cars = [];
  s.take(p);
  s.tidy(() => false, 3, 500); s.tidy(() => false, 3, 500); assert.ok(!here(), "the same day");
  s.tidy(() => false, 4, 500); assert.ok(!here(), "he is driving it");
  at = null;
  const left = s.put(p.vehicle, 300, 300, 0, "p7");
  s.tidy(() => true, 4, 500); assert.ok(!here(), "it stands elsewhere");
  s.take(left);
  s.tidy(() => true, 4, 500); assert.ok(!here(), "he would see it come");
  traffic.cars = [by]; s.tidy(() => false, 4, 500); assert.ok(!here(), "onto a car");
  traffic.cars = []; s.tidy(() => false, 4, 500);
  assert.deepEqual([here(), p.placed, p.parked, p.uid, s.at(x, y) === p, stops(x, y), closed()], [true, true, true, "p7'", true, true, shut]);
  assert.ok(s.take(p) && !s.at(x, y) && !stops(x, y), "and he can drive off in it again");
});

test("two in bays side by side, as in the lots: the one taken is back the next day beside the other, unless something stands in its bay", () => {
  const car = (id, x) => ({ id, type: "car", x, y: 10 * T, properties: {} });
  const parked = createParked([car(1, 10 * T + 16), car(2, 11 * T + 16)], VEHICLES, { solid: () => false, road: (c, r) => r === 0 });
  const s = createStanding({ parked, grid: solidGrid(N, N, T, () => false, parked.solids), kinds: new Uint8Array(N * N).fill(KIND.WALK), traffic: { cars: [], take() {}, giveBack() {}, passable: () => true } });
  const [a, b] = s.list, next = (day) => { s.tidy(() => false, day, 500); return s.list.includes(a); };
  assert.equal(b.x - a.x, T);
  s.take(a);
  assert.ok(!next(1), "the same day");
  assert.ok(next(2), "beside its neighbour");
  s.take(a);
  const askew = s.put(taxi, a.x + 20, a.y - 30, 0.8, "left");
  next(2);
  assert.ok(!next(3), "into the one he left across its bay");
  s.take(askew);
  assert.ok(next(3));
});

// A street round a block, with a bend at each corner; the outer lane goes round to the left: west along the top, then down.
const RING = 40, ring = (c, r) => c >= 4 && r >= 4 && c < 36 && r < 36 && (c < 6 || r < 6 || c > 33 || r > 33);
test("who waits for it further off counts too: before a bend, which a car does not block; it goes after 40 s where nobody can pass, also while he looks", () => {
  const lanes = buildLanes(RING, RING, ring), traffic = createTraffic({ lanes, tile: T, vehicles: [taxi], count: 2, seed: 3, signals: buildSignals(lanes, RING, RING, () => false) }), [car, far] = traffic.cars;
  const grid = solidGrid(RING, RING, T, () => false, []), s = createStanding({ parked: { list: [], solids: [] }, grid, kinds: new Uint8Array(RING * RING).fill(KIND.ROAD), traffic });
  const put = (i, c, r, d, dx, dy) => traffic.put(i, c * T + 16, r * T + 16, lanes.at(c, r, d), lanes.at(c + dx, r + dy, d), lanes.at(c + 2 * dx, r + 2 * dy, d));
  put(0, 20, 4, 3, -1, 0); put(1, 20, 35, 1, 1, 0);
  const t = s.put(taxi, 3.7 * T, 9.1 * T, -2.1, "left"); // across the lane that goes down, as in a long run of thefts
  assert.equal(traffic.passable(t), false);
  let stood = 0, gone = 0;
  for (let ms = 16; ms < 120000 && !gone; ms += 16) {
    traffic.update(16, 20 * T, 20 * T, 1e9, 0, ms); s.update(16);
    far.cruise = far.speed = 0; // it stands about elsewhere, and waits for nobody
    if (car.speed < 1) stood += 16;
    if (ms % 512 === 0) s.tidy(() => true, 1, 512);
    if (!s.list.includes(t)) gone = ms;
    else if (stood > 2000) assert.ok(car.x > 6 * T && Math.hypot(car.x - t.x, car.y - t.y) > 150, `it does not wait before the bend: ${car.x / T},${car.y / T}`);
  }
  assert.ok(gone && stood > 38000 && stood < 44000, `gone after ${gone} ms, a car stood for ${stood}`);
  traffic.giveBack(t); // with nobody who waits for it, it may stay
  car.cruise = car.speed = 0; put(0, 4, 30, 2, 0, 1); car.cruise = 0;
  traffic.update(16, 20 * T, 20 * T, 1e9, 0, 130000);
  assert.equal(traffic.waitsFor(t), false);
});
test("one that nobody can get past goes 40 s after somebody has first had to wait for it, whatever holds that car up meanwhile (a red light, another way it has drawn); one that can be passed only if it is waited for all along", () => {
  for (const [passable, gone] of [[false, 41000], [true, -1]]) {
    const { s, traffic, shut } = street(), t = s.put(taxi, 300, 300, 0, "w");
    if (!passable) shut.add("w");
    let waited = false, at = -1;
    traffic.cars = []; traffic.waitsFor = () => waited;
    for (let ms = 500; ms <= 200000 && at < 0; ms += 500) {
      waited = ms > 500 && ms % 30000 <= 8000; // on green, a third of the time
      s.tidy(() => true, 1, 500); s.update(500);
      if (!s.list.includes(t)) at = ms;
    }
    assert.ok(gone < 0 ? at < 0 : at >= gone && at <= gone + 1500, `${passable}: ${at}`);
  }
});

test("lifted (shove.mjs pushes it): nothing of it on the grids nor the ground, still in the list and among Kino's; dropped it stands there, a parked one locked", () => {
  const w = street(), t = w.s.list[0], { x, y } = t, before = w.closed();
  w.s.lift(t); w.s.lift(t);
  assert.deepEqual([w.s.list.includes(t), w.s.at(x, y), w.stops(x, y), w.lists[0], t.lifted], [true, null, false, [t], true]);
  const open = w.closed();
  assert.ok(open < before);
  t.x += 40; t.y += 64;
  w.s.drop(t);
  assert.deepEqual([t.parked, t.locked, t.lifted, w.closed() > open, w.s.at(x, y)], [false, true, false, true, null]);
  assert.equal(w.kinds[Math.floor(t.y / T) * N + Math.floor(t.x / T)], KIND.SOLID);
  assert.deepEqual(w.log, [["take", "p7"], ["giveBack", "p7"]]);
  w.s.lift(t); w.s.drop(t); // pushed again: still locked, and not put by twice
  assert.ok(t.locked && w.s.take(t));
  w.s.tidy(() => false, 1); w.s.tidy(() => false, 2); w.s.tidy(() => false, 3);
  assert.equal(w.s.list.filter((o) => o.parked && o.x === x && o.y === y).length, 1);
});
