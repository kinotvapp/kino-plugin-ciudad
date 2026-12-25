// Blows on cars and the driver who gets out, with the real traffic, people and fight on a small city: two streets each way, sidewalk around.
import test from "node:test";
import assert from "node:assert/strict";
import { cellFor, createCarhits } from "../game/carhits.mjs";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { DIR, buildLanes } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { PATROL, VEHICLES } from "../game/vehicles.mjs";
import { dirIndex } from "../game/walker.mjs";

const N = 40, T = 32, DT = 1000 / 60, wide = (x) => x === 4 || x === 5 || x === 34 || x === 35, road = (c, r) => wide(c) || wide(r);
const lanes = buildLanes(N, N, (c, r) => c >= 0 && r >= 0 && c < N && r < N && road(c, r)), S = buildSignals(lanes, N, N, () => false), green = { ...S, stateOf: (i) => (S.stopOf[i] >= 0 ? 0 : -1), leftStateOf: (i) => (S.stopOf[i] >= 0 ? 0 : -1) };
const vehicle = (id) => VEHICLES.find((v) => v.id === id), VIEW = { x: 0, y: 0, w: N * T, h: N * T }, NOWHERE = { x: -9000, y: -9000, w: 0, h: 0 };
const ids = Array.from({ length: 900 }, (_, i) => i), [SHY, BRAVE, STUBBORN] = [100, 30, 0].map((limit) => ids.filter((id) => limitOf(id, 1) === limit));

// drivers: whom driverOf gives to each car in turn; water: cells that are lake.
function world({ cars = 1, kinds = ["taxi"], drivers = STUBBORN, parked = null, clock = null, water = () => false, view = VIEW, fetched } = {}) {
  const ground = Uint8Array.from({ length: N * N }, (_, i) => water(i % N, Math.floor(i / N)) ? KIND.WATER : road(i % N, Math.floor(i / N)) ? KIND.ROAD : KIND.WALK);
  const traffic = createTraffic({ lanes, tile: T, vehicles: kinds.map(vehicle), count: cars, seed: 7, signals: green });
  const citizens = createCitizens({ cols: N, rows: N, kinds: ground, perSector: 0 });
  const w = { traffic, citizens, view, told: [], bills: [], log: [], ms: 0, hurt: 0, kino: { x: 1000, y: 200, vx: 0, vy: 0, running: false, alive: true, dir: 0 } };
  const given = new Map(), tell = (what, p, by) => w.told.push([what, p.id, by]);
  w.hits = createCarhits({ traffic, citizens, tell, fetched, bill: (id) => w.bills.push(id), parked, clock, driverOf: (car) => given.get(car) ?? (given.set(car, drivers[given.size] ?? -1), given.get(car)) });
  w.fight = createFight({ citizens, tell, metal: w.hits, hitKino: () => { w.hurt++; return w.kino.alive; } });
  const area = { x: -64, y: -64, w: N * T + 128, h: N * T + 128 };
  w.people = () => Array.from({ length: citizens.count }, (_, i) => citizens.at(i));
  w.driver = (i = 0) => w.people().find((p) => p.id === given.get(traffic.cars[i]));
  // One person is never in two places, and whoever is in a car is not in the street.
  w.check = () => {
    const seen = w.people().map((p) => p.id);
    assert.equal(new Set(seen).size, seen.length, "somebody is there twice");
    for (const id of seen) assert.notEqual(w.hits.inCar(id), true, `${id} is in a car and in the street`);
  };
  w.step = () => {
    w.ms += DT; if (clock) clock.ms += DT;
    traffic.setObstacle(w.kino.alive ? { x: w.kino.x - 4, y: w.kino.y - 4, w: 8, h: 8 } : null);
    traffic.update(DT, 640, 640, 1e9, 1e9, w.ms); // whoever is taken off is not placed again
    citizens.update(DT, w.kino, area, NOWHERE);
    w.hits.update(DT, w.kino, w.view, w.fight);
    w.fight.update(DT, w.kino, traffic.cars);
    for (let i = 0; i < w.hits.count; i++) w.log.push(w.hits.events[i].type);
    w.check();
  };
  w.run = (ms, until) => { for (const end = w.ms + ms; w.ms < end;) { w.step(); if (until?.()) return w.ms; } return -1; };
  w.car = (i, c, r, d, still = true) => {
    const [dx, dy] = DIR[d], car = traffic.cars[i];
    traffic.put(i, c * T + 16, r * T + 16, lanes.at(c, r, d), lanes.at(c + dx, r + dy, d), lanes.at(c + 2 * dx, r + 2 * dy, d));
    if (still) { w.pace ??= car.cruise; car.cruise = 0; car.speed = 0; }
    return car;
  };
  // Kino beside car i, on its right (1) or left (-1), looking at it.
  w.beside = (i, side = 1) => {
    const { x, y, hx, hy, vehicle: v } = traffic.cars[i], off = v.width / 2 + 8;
    w.kino.x = x - side * hy * off; w.kino.y = y + side * hx * off; w.kino.dir = dirIndex(side * hy, -side * hx);
    w.kino.vx = 1; w.fight.update(0, w.kino, []); w.kino.vx = 0; // he has just walked there
  };
  // Kicks one after another, without the fight: who stands in between does not take them.
  w.kick = (n = 1) => { for (let k = 0; k < n; k++) { w.hits.hit("kick", w.kino.x, w.kino.y, w.kino.dir); for (let i = 0; i < w.hits.count; i++) w.log.push(w.hits.events[i].type); w.hits.update(0, w.kino, w.view, w.fight); } };
  w.blow = (n = 1) => { for (let k = 0; k < n; k++) { w.fight.punch(); w.run(400); } };
  return w;
}
const count = (list, what) => list.filter((e) => (Array.isArray(e) ? e[0] : e) === what).length;

test("a car takes 8 of a punch and 14 of a kick, and shows it: dents and smoke; with nobody to get out it honks and drives on, however bad", () => {
  const w = world({ kinds: ["buseta"], drivers: [-1] }), car = w.car(0, 4, 20, 2);
  assert.deepEqual(w.hits.look(car), { dents: 0, smoke: 0, door: false, fallen: false });
  w.beside(0);
  w.blow(3); // 92, 84, 70
  assert.deepEqual([w.hits.look(car).dents, count(w.log, "metal"), count(w.log, "glass")], [0, 3, 0]);
  w.blow(); // 62
  assert.deepEqual([w.hits.look(car), count(w.log, "glass")], [{ dents: 1, smoke: 0, door: false, fallen: false }, 1]);
  w.fight.punch();
  assert.ok(w.run(400, () => w.hits.star) > 0, "a star where it landed");
  w.run(300); w.blow(2); // 54, 40, 32
  assert.deepEqual(w.hits.look(car), { dents: 1, smoke: 1, door: false, fallen: false });
  assert.ok(count(w.log, "horn-bus") >= 1);
  w.blow(4);
  assert.deepEqual(w.hits.look(car), { dents: 1, smoke: 2, door: false, fallen: false });
  w.run(500);
  assert.deepEqual([count(w.log, "breakdown"), car.halted, w.hits.star], [0, false, null]);
  assert.equal(w.people().length, 0);
});

test("only what is in front of him, within reach, and nobody else: a moving car takes the damage and drives on", () => {
  const w = world(), car = w.car(0, 4, 20, 2);
  w.beside(0); w.kino.dir = (w.kino.dir + 4) % 8; w.kino.vx = 1; w.fight.update(0, w.kino, []); w.kino.vx = 0;
  w.blow();
  w.beside(0); w.kino.x -= 30; w.blow();
  assert.deepEqual(w.log, []);
  const m = world(), moving = m.car(0, 4, 10, 2, false);
  m.kino.x = 4 * T - 6; m.kino.y = 14 * T; m.kino.dir = 2;
  m.run(5000, () => { if (moving.y > 13.2 * T && !m.fight.busy) m.fight.punch(); return m.log.includes("metal"); });
  assert.ok(m.log.includes("metal"));
  m.run(3000);
  assert.ok(!moving.halted && moving.y > 20 * T && m.people().length === 0, `at ${moving.y / T}`);
  assert.equal(count(m.told, "car"), 1, "its driver knows");
});

test("a standing car: its driver looks, gets out by the left door, and fights; the car waits open and the others go round it", () => {
  const w = world({ cars: 2 }), car = w.car(0, 4, 18, 2), other = w.car(1, 4, 9, 2);
  w.beside(0, 1);
  w.fight.punch(); w.run(90);
  assert.deepEqual(w.told[0], ["car", STUBBORN[0], "kino"]);
  const at = w.run(3000, () => w.driver());
  assert.ok(at > 0, "nobody got out");
  const p = w.driver();
  assert.ok(p.x > car.x + car.vehicle.width / 2 && Math.abs(p.y - car.y) < 14, `out at ${p.x - car.x},${p.y - car.y}: she drives on the right, so left is east`);
  assert.ok(car.halted && w.hits.look(car).door);
  other.cruise = 150;
  assert.ok(w.run(6000, () => w.fight.foe === p) > 0, "no fight");
  const inside = () => carOverlaps(car, { x: p.x - 1, y: p.y - 1, w: 2, h: 2 });
  assert.equal(inside(), false, "she came round the car");
  assert.ok(w.run(9000, () => w.hurt > 0) > 0, "she hits him");
  w.kino.y -= 300; w.kino.x = 3 * T;
  w.run(15000, () => other.y > car.y + 100);
  assert.ok(other.y > car.y + 100, "the next one waits for ever");
});

test("Kino walks off: she goes back to the car, gets in, closes the door and drives on; hit again, it is the same driver", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.blow();
  w.run(6000, () => w.fight.foe);
  const { id } = w.driver();
  assert.ok(w.hits.holds(car), "somebody else might tell it to drive on");
  w.kino.x = 20 * T; w.kino.y = 30 * T; // 19 cells away
  const at = w.run(40000, () => w.hits.inCar(id));
  assert.ok(at > 0, `she is at ${w.driver()?.x / T},${w.driver()?.y / T}`);
  assert.deepEqual([w.people().length, w.hits.look(car).door], [0, false]);
  car.pace = 150;
  w.run(8000, () => car.y > 24 * T);
  assert.ok(!car.halted && car.y > 24 * T, "the car stays there");
  assert.equal(w.hits.holds(car), false);
  car.cruise = 0;
  w.run(2000);
  w.beside(0); w.blow();
  assert.ok(w.run(4000, () => w.driver()) > 0 && w.driver().id === id);
});

test("who is shy runs off, and is back in the car after 40 s though he stands there", () => {
  const w = world({ drivers: SHY }), car = w.car(0, 4, 18, 2);
  w.beside(0); w.blow();
  w.run(3000, () => w.driver());
  const p = w.driver();
  assert.ok(p.scared > 0);
  assert.deepEqual(w.told.filter(([what]) => what !== "car"), [["ran_away", SHY[0], "kino"]]);
  w.run(4000);
  assert.ok(Math.hypot(p.x - w.kino.x, p.y - w.kino.y) > 100, "he ran");
  w.kino.x = 2 * T; w.kino.y = car.y; // he waits by the car
  const at = w.run(60000, () => w.hits.inCar(p.id === -1 ? SHY[0] : p.id));
  assert.ok(at > 38000 && at < 60000, `${at}`);
  assert.equal(w.fight.foe, null);
});

test("she wins: back in the car; he knocks her out: she lies, gets up and goes back", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.blow(); w.run(6000, () => w.fight.foe);
  w.kino.alive = false; // switched off
  assert.ok(w.run(20000, () => w.hits.inCar(STUBBORN[0])) > 0);
  const k = world(), taxi = k.car(0, 4, 18, 2);
  k.beside(0); k.blow(); k.run(6000, () => k.fight.foe);
  const p = k.driver();
  for (let n = 0; n < 60 && !(p.out > 0); n++) { k.kino.x = p.x - 24; k.kino.y = p.y; k.fight.punch(); k.run(260); }
  assert.ok(p.out > 0, "still on her feet");
  k.kino.x = 12 * T; // near enough to be seen, not in her way
  k.run(5000);
  assert.ok(taxi.halted && k.hits.look(taxi).door, "the car waits");
  assert.ok(k.run(60000, () => k.hits.inCar(STUBBORN[0])) > 0, `she is at ${k.driver()?.x / T},${k.driver()?.y / T}`);
  assert.ok(car && !k.people().length);
});

test("broken down: nobody goes back; it stands, smoking, until nobody sees it, and is another car afterwards", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0, 1); w.kick(1); w.run(500);
  const p = w.driver();
  w.citizens.hold(p, "police"); p.x = p.y = 900;
  w.beside(0, 1); w.kick(7);
  assert.deepEqual([w.hits.look(car).smoke, w.hits.look(car).door, count(w.log, "breakdown")], [2, true, 1]);
  assert.deepEqual([w.bills.length, count(w.told, "car")], [3, 4], "a repair for each stage; told at the first blow and at each");
  w.kick(3); w.run(50);
  assert.deepEqual([w.bills.length, count(w.told, "car"), count(w.log, "breakdown")], [3, 4, 1], "it cannot get worse");
  w.citizens.release(p);
  w.kino.x = 1200; w.kino.y = 1200;
  w.run(50000);
  assert.ok(car.placed && car.halted && w.driver(), "it goes while it is seen, or she got in");
  w.view = { x: 20 * T, y: 20 * T, w: 100, h: 100 };
  w.run(100);
  assert.equal(car.placed, false);
  assert.deepEqual(w.hits.look(car), { dents: 0, smoke: 0, door: false, fallen: false });
  assert.ok(w.driver(), "she is still about, on foot");
});

test("where the others cannot get past it does not break down: it smokes, and its driver, once back, drives it off", () => {
  const w = world({ cars: 2, kinds: ["taxi"] }), car = w.car(0, 4, 32, 2); // at the line of a junction
  w.beside(0, 1); w.kick(1); w.run(500);
  const p = w.driver();
  w.citizens.hold(p, "police"); p.x = p.y = 900;
  w.beside(0, 1); w.kick(12); w.run(50);
  assert.deepEqual([w.traffic.passable(car), w.hits.look(car).smoke, count(w.log, "breakdown"), w.bills.length], [false, 2, 0, 3]);
  w.citizens.release(p); p.x = car.x + 60; p.y = car.y - 60;
  w.kino.x = 200; w.kino.y = 200;
  assert.ok(w.run(60000, () => w.hits.inCar(STUBBORN[0])) > 0, "she does not come back");
  car.pace = 150; w.run(9000);
  assert.ok(!car.halted && w.hits.look(car).smoke === 2, "off she goes, smoking");
});

test("broken while its driver walks back: they are let go, and nobody drives it", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.hits.hit("kick", w.kino.x, w.kino.y, w.kino.dir); w.run(3000, () => w.driver());
  const p = w.driver();
  w.kino.x = 1200; w.kino.y = 1200;
  w.citizens.hold(p, "car"); p.x = 14 * T; p.y = 18 * T; // ten cells from it
  w.run(1000);
  assert.ok(p.by === "car" && p.x < 14 * T, "on the way back");
  for (let k = 0; k < 7; k++) w.hits.hit("kick", car.x - 20, car.y, 2);
  w.run(60000);
  assert.deepEqual([w.hits.look(car).smoke, car.halted, w.hits.inCar(STUBBORN[0]), w.citizens.held(p)], [2, true, undefined, false]);
});

test("four cars stopped at most: a fifth only takes dents, and never breaks down", () => {
  const w = world({ cars: 5 });
  const cars = [12, 14, 16, 18, 20].map((r, i) => w.car(i, 4, r, 2));
  for (let i = 0; i < 4; i++) { w.beside(i); w.blow(); }
  w.run(100);
  assert.equal(cars.filter((c) => c.halted).length, 4);
  for (let k = 0; k < 14; k++) { for (const p of w.people()) { w.citizens.hold(p, "police"); p.x = p.y = 900; } w.beside(4); w.blow(); }
  assert.deepEqual([cars[4].halted, w.hits.look(cars[4]).smoke], [false, 2], "it did not break down");
  assert.equal(w.people().length, 4);
});

test("police cars that stand do not count among the four", () => {
  for (const id of ["police", "patrol"]) {
    const w = world({ cars: 5 });
    const cars = [12, 14, 16, 18, 20].map((r, i) => w.car(i, 4, r, 2));
    for (const c of cars.slice(0, 4)) { c.vehicle = VEHICLES.find((v) => v.id === id) ?? PATROL; w.traffic.halt(c); }
    w.beside(4); w.blow();
    w.run(100);
    assert.ok(cars[4].halted || cars[4].halting, id);
  }
});

test("two drivers: the second waits by their car on guard until he is done with the first", () => {
  const w = world({ cars: 2 }), a = w.car(0, 4, 16, 2), b = w.car(1, 4, 19, 2);
  w.beside(0); w.blow(); w.run(6000, () => w.fight.foe);
  const first = w.fight.foe, at = { x: w.kino.x, y: w.kino.y };
  w.citizens.move(first, 0, -60); w.kino.x = b.x - 21; w.kino.y = b.y; // to the other car, while she comes after him
  w.hits.near(w.kino.x, w.kino.y, 2); w.hits.hit("punch", w.kino.x, w.kino.y, 2);
  w.run(3000, () => w.driver(1));
  const second = w.driver(1);
  w.kino.x = at.x; w.kino.y = at.y + 30;
  w.run(50);
  const stood = [second.x, second.y];
  w.run(500);
  assert.equal(w.fight.foe, first);
  assert.deepEqual([second.x, second.y], stood, "by their own car");
  assert.ok(second.by === "car" && w.citizens.held(second), "she waits for her turn");
  first.energy = 5; w.kino.x = first.x - 20; w.kino.y = first.y;
  w.fight.punch(); w.run(400);
  assert.ok(first.out > 0);
  assert.ok(w.run(8000, () => w.fight.foe === second) > 0, "and then takes him on");
  assert.ok(a.halted && b.halted);
});

test("in somebody else's hands the car waits, and nobody is pulled out of them", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.blow(); w.run(3000, () => w.driver());
  const p = w.driver();
  w.citizens.hold(p, "police");
  w.kino.x = 1200;
  w.run(50000, () => { assert.equal(p.by, "police"); });
  assert.ok(car.halted && p.id === STUBBORN[0]);
  w.citizens.dismiss(p, 600000); // taken to the station
  w.view = NOWHERE;
  w.run(5000);
  assert.ok(!car.halted, "nobody sees it: it drives on, as if somebody had come for it");
});

test("run over beside the car: on the floor, the car waits, and then back in", () => {
  const w = world({ cars: 2 }), car = w.car(0, 4, 20, 2), other = w.car(1, 5, 33, 0, false);
  other.cruise = 0; other.speed = 0;
  w.beside(0); w.blow(); w.run(3000, () => w.driver());
  const p = w.driver();
  w.kino.x = 1200; w.kino.y = 1200;
  w.citizens.hold(p, "car"); p.x = 5 * T + 16; p.y = 24 * T; // in the other lane
  other.cruise = 150; other.speed = 150; w.car(1, 5, 27, 0, false); other.speed = 150;
  assert.ok(w.run(3000, () => p.pose === POSE.DOWN) > 0, "it missed");
  assert.equal(count(w.told, "run_over"), 1);
  assert.ok(car.halted);
  assert.ok(w.run(60000, () => w.hits.inCar(STUBBORN[0])) > 0);
  w.run(5000);
  assert.ok(!car.halted);
});

test("in the lake: nobody comes back; the car goes once nobody sees it", () => {
  const w = world({ water: (c) => c >= 8 && c < 12 }), car = w.car(0, 4, 18, 2);
  w.beside(0); w.blow(); w.run(3000, () => w.driver());
  const p = w.driver();
  w.citizens.hold(p); p.x = 7.9 * T; p.y = 18 * T; w.citizens.move(p, 20, 0);
  w.run(3000);
  assert.equal(w.people().length, 0);
  assert.ok(car.halted && car.placed && w.hits.look(car).door);
  w.view = NOWHERE; w.run(50);
  assert.equal(car.placed, false);
});

test("they look before they open, two seconds at most", () => {
  const w = world({ cars: 3 }), car = w.car(0, 4, 20, 2);
  w.beside(0);
  for (const i of [1, 2]) w.car(i, 34, 10 + 6 * i, 2);
  const pass = (i, r) => { w.car(i, 5, r, 0, false); w.traffic.cars[i].speed = w.traffic.cars[i].cruise = 150; };
  pass(1, 25);
  w.hits.near(w.kino.x, w.kino.y, w.kino.dir); w.hits.hit("punch", w.kino.x, w.kino.y, w.kino.dir);
  const at = w.run(5000, () => w.driver()), y = w.traffic.cars[1].y;
  assert.ok(at > 0 && y < car.y, `out while it passes, at ${y - car.y}`);
  // One after another, for ever: out all the same.
  const s = world({ cars: 1 }), taxi = s.car(0, 4, 20, 2), ghost = { ...s.traffic.cars[0], placed: true, x: taxi.x + 32, y: taxi.y + 100, hx: 0, hy: -1, speed: 150, vehicle: vehicle("taxi"), halted: false };
  s.beside(0); s.blow(0);
  s.hits.hit("punch", s.kino.x, s.kino.y, s.kino.dir);
  s.traffic.cars.push(ghost); const update = s.traffic.update;
  s.traffic.update = (...a) => { s.traffic.cars.pop(); update(...a); s.traffic.cars.push(ghost); };
  const out = s.run(5000, () => s.driver());
  assert.ok(out > 1900 && out < 2700, `${out}`);
});

test("a car placed elsewhere is another one, whole, and whoever drove it is free to be about", () => {
  const w = world(), car = w.car(0, 4, 18, 2, false);
  w.beside(0); w.hits.hit("kick", w.kino.x, w.kino.y, w.kino.dir);
  const id = w.hits.driver(car);
  assert.equal(w.citizens.arrive(id, 300, 300), null, "she is in the car");
  w.car(0, 34, 20, 2, false);
  w.run(20);
  assert.equal(w.hits.driver(car), -1);
  assert.ok(w.citizens.arrive(id, 300, 300));
});

test("a parked car: dents and an alarm by its id, nobody gets out, Kino's side only; whole the next day", () => {
  const clock = { ms: 1000 }, own = { id: 7, x: 320, y: 320, w: 48, h: 26, angle: 0, kind: "car", vehicle: vehicle("sedan-red") };
  const parked = { list: [own], at: (x, y) => (Math.abs(x - own.x) <= 13 && Math.abs(y - own.y) <= 24 ? { ...own } : null) };
  const w = world({ parked, clock });
  w.kino.x = own.x - 22; w.kino.y = own.y; w.kino.dir = 2;
  w.blow(4);
  assert.deepEqual([w.hits.look(own), count(w.log, "metal"), count(w.log, "glass")], [{ dents: 1, smoke: 0, door: false, fallen: false }, 4, 1]);
  assert.ok(count(w.log, "alarm") >= 2);
  w.run(8000);
  const beeps = count(w.log, "alarm");
  w.run(3000);
  assert.equal(count(w.log, "alarm"), beeps, "it stops");
  w.blow(12);
  assert.equal(w.hits.look(own).smoke, 2);
  assert.deepEqual([w.people().length, w.told.length, w.bills.length], [0, 0, 0]);
  assert.deepEqual(w.hits.look({ ...own, id: 8 }), { dents: 0, smoke: 0, door: false, fallen: false });
  clock.ms += 1_440_000;
  assert.deepEqual(w.hits.look(own), { dents: 0, smoke: 0, door: false, fallen: false });
});

test("the small bus and the truck: their drivers get out at the front, and are back and off again", () => {
  for (const kind of ["buseta", "delivery-truck"]) {
    const w = world({ kinds: [kind] }), car = w.car(0, 4, 18, 2);
    w.beside(0); w.blow();
    assert.ok(w.run(4000, () => w.driver()) > 0, kind);
    const p = w.driver();
    assert.ok(p.x > car.x + 15 && p.y > car.y + 5, `${kind}: out at ${p.x - car.x},${p.y - car.y}`);
    assert.ok(w.run(6000, () => w.fight.foe === p) > 0, kind);
    w.kino.x = 1200; w.kino.y = 1200;
    assert.ok(w.run(40000, () => w.hits.inCar(STUBBORN[0])) > 0, kind);
    w.run(5000);
    assert.ok(!car.halted, kind);
  }
});

test("the car changes hands while its driver is out: they stay in the street, nobody's; what it has taken stays on it", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0);
  for (let k = 0; k < 3; k++) w.hits.hit("kick", w.kino.x, w.kino.y, w.kino.dir);
  w.run(3000, () => w.driver());
  const p = w.driver(), dents = w.hits.look(car).dents;
  assert.ok(dents > 0);
  w.kino.x = 1200; w.kino.y = 1200;
  w.citizens.hold(p, "car"); p.x = p.y = 900; // too far to be back before it goes
  car.pace = 150; w.traffic.resume(car); // somebody else at the wheel
  w.run(5000);
  assert.ok(!car.halted && car.y > 18.6 * T);
  assert.deepEqual([w.hits.driver(car), w.hits.inCar(p.id), w.hits.look(car), w.citizens.held(p) && p.by === "car"], [-1, undefined, { dents, smoke: 0, door: false, fallen: false }, false]);
  const { x, y } = car;
  w.car(0, 34, 20, 2); w.run(50); // that one is gone, and another put on the street in its place
  assert.ok(Math.hypot(car.x - x, car.y - y) > 300 && w.hits.look(car).dents === 0, "the dents of the one before");
  assert.equal(w.driver(), p, "still about");
  const gone = world(), other = gone.car(0, 4, 18, 2); // or it is taken off the street
  gone.beside(0); gone.blow(); gone.run(3000, () => gone.driver());
  gone.traffic.remove(other); gone.run(100);
  assert.ok(gone.driver());
  assert.deepEqual([gone.hits.inCar(STUBBORN[0]), gone.hits.look(other)], [undefined, { dents: 0, smoke: 0, door: false, fallen: false }]);
});

test("a bike: nobody on it while its rider is off; on its side when they were kicked off or ran; up again when they are back", () => {
  for (const [type, drivers, fallen] of [["punch", STUBBORN, false], ["kick", STUBBORN, true], ["punch", SHY, true]]) {
    const w = world({ kinds: ["motorbike"], drivers }), car = w.car(0, 4, 18, 2);
    w.beside(0); w.hits.hit(type, w.kino.x, w.kino.y, w.kino.dir);
    assert.deepEqual([w.hits.look(car).door, w.hits.look(car).fallen], [false, false]);
    assert.ok(w.run(4000, () => w.driver()) > 0);
    assert.deepEqual([w.hits.look(car).door, w.hits.look(car).fallen], [true, fallen], type);
    w.kino.x = 1200; w.kino.y = 1200;
    assert.ok(w.run(60000, () => w.hits.inCar(drivers[0])) > 0);
    assert.deepEqual(w.hits.look(car), { dents: 0, smoke: 0, door: false, fallen: false });
  }
});

test("the drawing for each look: the nearest the sheet has, at worst the vehicle's own", () => {
  const car = { open: "open", dented: "dented", dentedOpen: "dentedOpen" }, truck = { open: "open", dented: "dented" }, bike = { empty: "empty", fallen: "fallen", kino: "kino" }, bus = {};
  const of = (v) => [[0, false], [1, false], [0, true], [1, true]].map(([dents, door]) => cellFor(v, { dents, door, smoke: 0, fallen: false }));
  assert.deepEqual(of(car), [car, "dented", "open", "dentedOpen"]);
  assert.deepEqual(of(truck), [truck, "dented", "open", "open"]);
  assert.deepEqual(of({ dented: "dented" }).slice(2), [{ dented: "dented" }, "dented"]);
  assert.deepEqual(of(bus), [bus, bus, bus, bus]);
  assert.deepEqual(of(bike), [bike, bike, "empty", "empty"]);
  assert.equal(cellFor(bike, { dents: 1, door: true, smoke: 0, fallen: true }), "fallen");
  assert.equal(cellFor(bike, { dents: 0, door: false, smoke: 0, fallen: false }, true), "empty", "parked: nobody on it");
});

// Whether that person could turn up in the streets now, asked with somebody else's hands.
const canTurnUp = (w, id) => { const p = w.citizens.arrive(id, 900, 900); if (p) w.citizens.dismiss(p, 0); return !!p; };

test("never twice: once back in the car, and when they could not get out, nobody else brings them to the streets", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.kick(1); w.run(3000, () => w.driver());
  w.kino.x = 1200; w.kino.y = 1200;
  assert.ok(w.run(40000, () => w.hits.inCar(STUBBORN[0])) > 0);
  assert.equal(canTurnUp(w, STUBBORN[0]), false, "back in the car and in the streets");
  w.run(3000);
  assert.equal(canTurnUp(w, STUBBORN[0]), false);
  // Water on both sides: no door opens.
  const lake = world({ water: (c) => c !== 4 && c !== 5 && c < 9 }), taxi = lake.car(0, 4, 18, 2), bus = { ...lake.traffic.cars[0], x: taxi.x + 32, y: taxi.y, speed: 0, halted: false, vehicle: vehicle("buseta") };
  lake.traffic.cars.push(bus); const { update } = lake.traffic;
  lake.traffic.update = (...a) => { lake.traffic.cars.pop(); update(...a); lake.traffic.cars.push(bus); };
  lake.beside(0); lake.kick(1);
  let tried = 0;
  assert.ok(lake.run(8000, () => { assert.equal(canTurnUp(lake, STUBBORN[0]), false, "she failed to get out and is in the streets"); tried ||= taxi.halted ? 1 : 0; return tried && !taxi.halted; }) > 0, "it stays there");
  assert.equal(lake.people().length, 0);
});

test("what a fight has cost them is still gone the next time they get out", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.kick(1); w.run(3000, () => w.driver());
  w.driver().energy = 55;
  w.kino.x = 1200; w.kino.y = 1200;
  assert.ok(w.run(40000, () => w.hits.inCar(STUBBORN[0])) > 0);
  w.run(4000); car.speed = 0;
  w.beside(0); w.kick(1);
  assert.ok(w.run(6000, () => w.driver()) > 0);
  assert.ok(w.driver().energy < 60, `${w.driver().energy}`);
});

test("on the way back: round the car, not onto the road while one comes, and 60 s at most", () => {
  const w = world({ cars: 2 }), car = w.car(0, 4, 18, 2), other = w.car(1, 34, 10, 2);
  w.beside(0, 1); w.kick(1); w.run(3000, () => w.driver());
  const p = w.driver(), inside = () => carOverlaps(car, { x: p.x - 1, y: p.y - 1, w: 2, h: 2 });
  w.citizens.hold(p, "car"); p.x = 3 * T + 16; p.y = car.y; // on the pavement at its right: the door is on the other side
  w.kino.x = 1200; w.kino.y = 1200;
  // one comes down her side of the road, past the car, all the time
  other.cruise = other.speed = 0; Object.assign(other, { x: p.x + 20, y: car.y - 90, hx: 0, hy: 1 });
  const { update } = w.traffic, stands = [];
  w.traffic.update = (...a) => { update(...a); Object.assign(other, { x: p.x + 20, y: car.y - 90, hx: 0, hy: 1, speed: 150, placed: true }); };
  w.run(3000, () => { stands.push(p.x); assert.ok(!inside()); return false; });
  assert.ok(Math.max(...stands) < 4 * T, `she stepped in front of it, at ${Math.max(...stands) / T}`);
  assert.equal(w.hits.inCar(STUBBORN[0]), false);
  assert.ok(w.run(70000, () => w.hits.inCar(STUBBORN[0])) > 0, "she waits there for ever");
  assert.ok(w.ms > 58000 && w.ms < 66000, `${w.ms}`);
  const free = world(), taxi = free.car(0, 4, 18, 2);
  free.beside(0, 1); free.kick(1); free.run(3000, () => free.driver());
  const q = free.driver(); free.citizens.hold(q, "car"); q.x = 3 * T + 16; q.y = taxi.y;
  free.kino.x = 1200; free.kino.y = 1200;
  assert.ok(free.run(10000, () => { assert.ok(!carOverlaps(taxi, { x: q.x - 1, y: q.y - 1, w: 2, h: 2 }), "through the car"); return free.hits.inCar(STUBBORN[0]); }) > 0);
});

test("who has run off stops and waits off the road; gone from the area altogether, the car is off again after 40 s, or once nobody sees it", () => {
  const w = world({ drivers: SHY }), car = w.car(0, 4, 18, 2);
  w.beside(0); w.kick(1); w.run(3000, () => w.driver());
  const p = w.driver();
  w.run(6000);
  const at = [p.x, p.y];
  w.run(5000);
  assert.deepEqual([p.x, p.y], at, "wandering about");
  assert.ok(!road(Math.floor(p.x / T), Math.floor(p.y / T)));
  w.citizens.hold(p, "car"); p.x = 5 * T; p.y = 26 * T; w.run(50);
  assert.ok(!(w.citizens.held(p) && p.by === "car"), "kept standing in the road");
  w.citizens.dismiss(p, 0); // out of the area
  w.run(5000);
  assert.ok(car.halted && w.hits.look(car).door, "it waits");
  w.run(60000 - w.ms);
  assert.ok(!car.halted && w.hits.inCar(SHY[0]) === true, "it stays for ever");
  const u = world({ drivers: SHY }), taxi = u.car(0, 4, 18, 2);
  u.beside(0); u.kick(1); u.run(3000, () => u.driver());
  u.citizens.dismiss(u.driver(), 0);
  u.view = NOWHERE; u.run(5000);
  assert.ok(!taxi.halted);
});

test("a long vehicle is hit anywhere along it", () => {
  const w = world({ kinds: ["buseta"] }), bus = w.car(0, 4, 18, 2);
  bus.vehicle = { ...bus.vehicle, length: 189 };
  for (const along of [-90, 0, 90]) assert.ok(w.hits.near(bus.x - 22, bus.y + along, 2), `${along}`);
  assert.equal(w.hits.near(bus.x - 22, bus.y + 125, 2), null);
});

test("a TransmiKino among the vehicles: a blow makes it honk, no more; and who gets out of a car looks out for it", () => {
  const w = world({ kinds: ["taxi"] }), car = w.car(0, 4, 18, 2), bus = { x: 400, y: 400, hx: 1, hy: 0, angle: Math.PI / 2, placed: true, speed: 0, line: { name: "K" }, vehicle: { length: 205, width: 28, kind: "heavy" } }, away = { ...bus, placed: false, x: -1e9, y: -1e9 };
  const log = [], hits = createCarhits({ traffic: w.traffic, vehicles: [...w.traffic.cars, bus, away], citizens: w.citizens, tell: (...a) => log.push(a), driverOf: () => STUBBORN[0] });
  const run = (ms) => { const seen = []; for (let t = 0; t < ms; t += DT) { hits.update(DT, w.kino, VIEW, w.fight); for (let i = 0; i < hits.count; i++) seen.push(hits.events[i].type); } return seen; };
  const kick = (x, y, dir) => { hits.hit("kick", x, y, dir); return Array.from({ length: hits.count }, (_, i) => hits.events[i].type); };
  assert.deepEqual(kick(490, 378, 0), ["metal", "horn-bus"]);
  assert.ok(hits.star);
  run(100);
  for (let k = 0; k < 20; k++) { kick(490, 378, 0); run(100); }
  assert.deepEqual([hits.look(bus), hits.driver(bus), log.length, w.people().length], [{ dents: 0, smoke: 0, door: false, fallen: false }, -1, 0, 0]);
  // It comes down beside the car: the door stays shut until it has passed, or for two seconds.
  Object.assign(bus, { x: car.x + 32, y: car.y - 150, hx: 0, hy: 1, speed: 150 });
  w.kino.x = car.x - 21; w.kino.y = car.y; run(50);
  hits.hit("kick", w.kino.x, w.kino.y, 2);
  for (let t = 0; t < 1000; t += DT) { w.traffic.update(DT, 640, 640, 1e9, 1e9, t); hits.update(DT, w.kino, VIEW, w.fight); }
  assert.ok(car.halted && w.people().length === 0, "she got out in front of it");
});

// Kino in a car of his own, as driving.mjs has it.
const his = (x, y, o = {}) => ({ uid: "his", on: true, vehicle: vehicle("suv-black"), x, y, hx: 0, hy: 1, angle: Math.PI, speed: 0, placed: true, ...o });

test("a crash: both take by the blow, a brush only makes it honk; its driver gets out and waits beside it while Kino sits in his", () => {
  const w = world(), car = w.car(0, 4, 18, 2), mine = his(car.x, car.y - 60);
  w.hits.crash(car, 35, car.x, car.y - 24);
  assert.deepEqual([w.hits.look(car).dents, w.told.length, w.hits.driver(car)], [0, 0, -1]);
  w.hits.crash(car, 180, car.x, car.y - 24); w.hits.crash(mine, 180, car.x, car.y - 24);
  assert.deepEqual([w.hits.look(car).dents, w.hits.look(mine).dents, w.told[0]], [1, 1, ["car", STUBBORN[0], "kino"]]);
  Object.assign(w.kino, { x: mine.x, y: mine.y, alive: false, wheel: true });
  assert.ok(w.run(4000, () => w.driver()) > 0, "they stay in");
  const p = w.driver();
  w.run(6000);
  assert.ok(w.driver() === p && !w.fight.foe && Math.hypot(p.x - car.x, p.y - car.y) < 60 && car.halted, "they wait there");
  Object.assign(w.kino, { x: mine.x - 30, y: mine.y, alive: true, wheel: false }); // he gets out
  assert.ok(w.run(8000, () => w.fight.foe === p) > 0, "nothing to say to him");
  for (let k = 0; k < 3; k++) w.hits.crash(mine, 240, 0, 0);
  assert.ok(w.hits.broken(mine) && w.hits.look(mine).smoke === 2);
});

test("driven off while Kino crashed it: they get in again and go", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  Object.assign(w.kino, { x: car.x, y: car.y - 60, alive: false, wheel: true });
  w.hits.crash(car, 150, car.x, car.y - 24); w.run(3000, () => w.driver());
  w.kino.x = 1200; w.kino.y = 1200;
  assert.ok(w.run(20000, () => w.hits.inCar(STUBBORN[0])) > 0);
  w.run(5000);
  assert.ok(!car.halted);
});

test("Kino takes it: its driver stays in the street, nobody's; the dents go with it by its name, wherever it is; the one put in its place is whole", () => {
  const w = world(), car = w.car(0, 4, 18, 2), { uid } = car;
  w.beside(0);
  assert.equal(w.hits.empty(car), false);
  w.kick(3); w.run(3000, () => w.driver());
  assert.ok(w.hits.empty(car));
  const p = w.driver();
  w.hits.take(car); w.traffic.take(car);
  const mine = his(300, 300, { uid });
  assert.deepEqual([w.hits.look(mine), w.hits.inCar(p.id), w.citizens.held(p) && p.by === "car"], [{ dents: 1, smoke: 0, door: false, fallen: false }, undefined, false]);
  w.run(200);
  assert.equal(w.driver(), p);
  w.car(0, 34, 20, 2); w.run(100);
  assert.ok(car.uid !== uid && w.hits.look(car).dents === 0 && w.hits.look(mine).dents === 1);
  const left = { ...mine, on: false, empty: true, halted: true };
  w.hits.alarm(left); w.log.length = 0; w.run(1000);
  assert.ok(w.log.includes("alarm") && w.hits.look(left).dents === 1);
});

test("he takes the car of somebody who is out: they remember it, and drive none until the next day; a parked one is nobody's", () => {
  const clock = { ms: 1000 }, w = world({ clock }), car = w.car(0, 4, 18, 2), id = STUBBORN[0];
  w.beside(0); w.kick(3); w.run(3000, () => w.driver());
  assert.equal(w.hits.onFoot(id), false);
  w.told.length = 0;
  w.hits.take(car); w.traffic.take(car);
  assert.deepEqual([w.told, w.hits.onFoot(id)], [[["stole_car", id, "kino"]], true]);
  w.hits.take(his(300, 300, { uid: car.uid, empty: true })); // out, and in again
  assert.equal(w.told.length, 1);
  clock.ms += 1_440_000;
  assert.equal(w.hits.onFoot(id), false);
});

test("a wreck by which a car stands while he looks: after 80 s it dissolves within a second, and is gone, also when that car gets away meanwhile; one that holds nobody up stays", () => {
  for (const [waits, leaves] of [[true, false], [true, true], [false, false]]) {
    const w = world({ cars: 2 }), car = w.car(0, 4, 18, 2);
    w.beside(0);
    for (let k = 0; k < 30 && !w.hits.broken(car); k++) { for (const p of w.people()) { w.citizens.hold(p, "police"); p.x = p.y = 900; } w.beside(0); w.kick(1); w.run(100); }
    assert.ok(w.hits.broken(car) && car.halted);
    for (const p of w.people()) w.citizens.release(p); // and nobody comes back for it
    w.car(1, waits ? 5 : 35, 17, 0); // it stands beside it, for whatever reason
    let faded = 0;
    const from = w.ms;
    w.run(100000, () => { if (car.fade > 0) { faded++; assert.ok(car.placed); if (leaves && faded === 5) w.traffic.remove(w.traffic.cars[1]); } return !car.placed; });
    assert.equal(car.placed, !waits);
    if (waits) assert.ok(faded > 50 && faded < 66 && !car.fade && w.ms - from > 80000, `${faded} frames, ${w.ms - from} ms`);
  }
});

test("a driver an ambulance has fetched is not put back at the wheel, nor let out of hospital with the car", () => {
  const ward = new Set(), w = world({ fetched: (id) => ward.has(id) }), car = w.car(0, 4, 20, 2);
  w.beside(0); w.kick();
  assert.ok(w.run(10000, () => w.driver()) > 0);
  const p = w.driver(), { id } = p;
  w.citizens.knockOut(p); w.run(500);
  assert.ok(w.citizens.lift(p, "ambulance")); w.run(1000);
  assert.equal(p.by, "ambulance");
  ward.add(id); w.citizens.dismiss(p, 60000);
  w.run(1000);
  assert.ok(car.halted && w.hits.inCar(id) === undefined, "the car stands there, nobody's");
  w.view = NOWHERE; w.run(1000);
  assert.ok(!car.placed && !w.citizens.ready(id));
});

test("struck: every punch and kick on a car, with the car; not on a bus, nor in the air", () => {
  const w = world(), car = w.car(0, 4, 18, 2), bus = { x: 400, y: 400, hx: 1, hy: 0, angle: Math.PI / 2, placed: true, speed: 0, line: { name: "K" }, vehicle: { length: 205, width: 28, kind: "heavy" } };
  const struck = [], hits = createCarhits({ traffic: w.traffic, vehicles: [...w.traffic.cars, bus], citizens: w.citizens, struck: (c) => struck.push(c) });
  w.beside(0);
  hits.hit("punch", w.kino.x, w.kino.y, w.kino.dir);
  hits.hit("kick", w.kino.x, w.kino.y, w.kino.dir);
  assert.deepEqual(struck.map((c) => c === car), [true, true]);
  hits.hit("kick", 490, 378, 0); // the bus
  hits.hit("punch", 200, 200, 0); // the air
  hits.crash(car, 100, car.x, car.y); // not a blow of his
  assert.equal(struck.length, 2);
});

// Car 0 standing, Kino at its door, its driver sought.
function sought(opts) {
  const w = world(opts), car = w.car(0, 4, 18, 2);
  w.beside(0); w.step();
  assert.ok(w.hits.robbable(car) && w.hits.rob(car));
  return { w, car };
}

test("robbable: standing or nearly; not a fast one, a pushed one, a buseta or a police car; who drives it is asked at the door", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  let asked = 0;
  const hits = createCarhits({ traffic: w.traffic, citizens: w.citizens, driverOf: () => { asked++; return -1; } });
  car.speed = 24; assert.equal(hits.robbable(car), true);
  car.speed = 25; assert.deepEqual([hits.robbable(car), hits.rob(car)], [false, false]);
  car.speed = 0; car.loose = true; assert.equal(hits.robbable(car), false);
  car.loose = false; assert.deepEqual([hits.robbable(car), asked, hits.inCar(STUBBORN[0]), hits.holds(car)], [true, 0, undefined, false]);
  const b = world({ kinds: ["buseta"] }); assert.equal(b.hits.robbable(b.car(0, 4, 18, 2)), false);
  car.vehicle = PATROL; assert.equal(hits.robbable(car), false);
});

test("nobody known at the wheel, or they are in hospital: it honks and is not stopped", () => {
  for (const opts of [{ drivers: [-1] }, { fetched: () => true }]) {
    const w = world(opts), car = w.car(0, 4, 18, 2);
    w.step(); w.log.length = 0;
    assert.equal(w.hits.rob(car), false);
    w.step();
    assert.deepEqual([count(w.log, "horn-car"), w.hits.holds(car), car.halting], [1, false, false]);
  }
});

test("robbed: the driver does not get out until he is at the door, then at once, running or fighting by their nerve", () => {
  for (const [drivers, how] of [[STUBBORN, "fights"], [SHY, "fled"]]) {
    const { w, car } = sought({ drivers });
    w.run(5000);
    assert.deepEqual([car.halted, w.hits.holds(car), w.people().length, w.hits.robbable(car)], [true, true, 0, true]);
    assert.equal(w.hits.haul(car), how);
    assert.deepEqual([w.people().length, w.hits.empty(car), w.hits.robbable(car)], [1, true, false]);
    w.step();
    assert.ok(w.log.includes("door"));
    assert.equal(w.told.some(([what]) => what === "ran_away"), how === "fled");
  }
});

test("four stopped already: one more stops for him", () => {
  const w = world({ cars: 5 }), cars = [12, 14, 16, 18, 20].map((r, i) => w.car(i, 4, r, 2));
  for (let i = 0; i < 4; i++) { w.beside(i); w.blow(); }
  w.beside(4); assert.ok(w.hits.rob(cars[4]));
  w.run(100);
  assert.ok(cars[4].halted && w.hits.haul(cars[4]));
});

test("no room by the doors: null, and `unrob` sends it on", () => {
  const { w, car } = sought();
  w.run(100);
  w.citizens.arrive = () => null;
  assert.equal(w.hits.haul(car), null);
  assert.equal(w.hits.inCar(STUBBORN[0]), true);
  car.pace = 150; w.hits.unrob(car); w.run(8000);
  assert.deepEqual([w.hits.holds(car), car.halted, w.people().length], [false, false, 0]);
});

test("beaten, it can be taken, and they remember it once", () => {
  const { w, car } = sought();
  w.run(100); w.hits.haul(car);
  assert.ok(w.run(6000, () => w.fight.foe) > 0, "no fight");
  const p = w.driver();
  for (let n = 0; n < 60 && !(p.out > 0); n++) { w.kino.x = p.x - 24; w.kino.y = p.y; w.fight.punch(); w.run(260); }
  assert.ok(p.out > 0, "still on her feet");
  assert.equal(w.hits.wants(car), false);
  w.hits.take(car); w.traffic.take(car); w.run(100);
  assert.equal(count(w.told, "stole_car"), 1);
});

test("he falls or goes away: they get back in and drive on", () => {
  for (const leave of [(w) => { w.kino.alive = false; }, (w) => { w.kino.x = 20 * T; w.kino.y = 30 * T; }]) {
    const { w, car } = sought();
    w.run(100); w.hits.haul(car);
    assert.ok(w.run(6000, () => w.fight.foe) > 0, "no fight");
    leave(w);
    assert.ok(w.run(40000, () => w.hits.inCar(STUBBORN[0])) > 0);
    car.pace = 150; w.run(8000);
    assert.deepEqual([w.hits.holds(car), car.halted, w.hits.wants(car), count(w.told, "stole_car")], [false, false, false, 0]);
  }
});

test("who fights wants their car until the fight is on", () => {
  const { w, car } = sought();
  w.run(100);
  assert.equal(w.hits.wants(car), false);
  w.hits.haul(car);
  assert.equal(w.hits.wants(car), true);
  w.run(6000, () => { if (!w.fight.foe) assert.equal(w.hits.wants(car), true); return w.fight.foe; });
  assert.deepEqual([!!w.fight.foe, w.hits.wants(car)], [true, false]);
});

test("they give up wanting it: no fight in 8 s, scared, in other hands, dazed, or he is far", () => {
  const spoils = [
    [(w) => { w.fight.provoke = () => false; }, 9000],
    [(w, p) => w.citizens.flee(p, w.kino.x, w.kino.y, 2500), 50],
    [(w, p) => w.citizens.hold(p, "police"), 50],
    [(w, p) => { p.dazed = 3000; }, 50],
    [(w) => { w.kino.x = 20 * T; w.kino.y = 30 * T; }, 50],
  ];
  for (const [spoil, ms] of spoils) {
    const { w, car } = sought();
    w.run(100); w.hits.haul(car);
    w.fight.provoke = () => false;
    spoil(w, w.driver()); w.run(ms);
    assert.equal(w.hits.wants(car), false, `${spoil}`);
    if (ms > 8000) assert.equal(w.hits.empty(car), true, "still open: offered again, as an empty one");
  }
});

test("given up at the door of one hit before: the driver still gets out, as after any blow", () => {
  const w = world(), car = w.car(0, 4, 18, 2);
  w.beside(0); w.kick(1); w.step();
  assert.ok(w.hits.rob(car));
  w.run(5000);
  w.hits.unrob(car);
  assert.equal(w.hits.holds(car), true);
  assert.ok(w.run(4000, () => w.driver()) > 0);
});

test("stole_car is told once, when he drives off", () => {
  const { w, car } = sought({ drivers: SHY });
  w.run(100); w.hits.haul(car); w.run(400);
  assert.equal(w.told.some(([what]) => what === "stole_car"), false);
  w.hits.take(car); w.traffic.take(car); w.run(100);
  assert.deepEqual([w.told.filter(([what]) => what === "stole_car"), w.hits.onFoot(SHY[0])], [[["stole_car", SHY[0], "kino"]], true]);
});

test("the taxi he drives takes three times as much to wreck, by soft blows and hard ones; another car of his, and a taxi he has left, take it all", () => {
  // How many of those blows until it is wrecked.
  const lasts = (thing, blow) => { const w = world(); let n = 0; while (!w.hits.broken(thing) && n < 1000) { blow(w, thing); n++; } return n; };
  const taxi = () => his(300, 300, { vehicle: vehicle("taxi") }), others = [() => his(500, 300, { uid: "other" }), () => his(700, 300, { uid: "left", vehicle: vehicle("taxi"), on: false, empty: true })];
  for (const [blow, n] of [[(w, c) => w.hits.bump(c, c.x, c.y, 1), 100], [(w, c) => w.hits.bump(c, c.x, c.y, 5), 20], [(w, c) => w.hits.crash(c, 123.4, c.x, c.y), 4]]) {
    for (const other of others) assert.equal(lasts(other(), blow), n);
    assert.equal(lasts(taxi(), blow), 3 * n);
  }
});
