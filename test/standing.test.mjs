import test from "node:test";
import assert from "node:assert/strict";
import { KIND } from "../game/citizens.mjs";
import { isSolidCell, moveBox, solidGrid } from "../game/collide.mjs";
import { createParked } from "../game/parked.mjs";
import { createStanding } from "../game/standing.mjs";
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
