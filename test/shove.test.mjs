// What he runs into is pushed (shove.mjs), with the real traffic, people, blows on cars and standing vehicles on a small city: two streets each way,
// sidewalk around, and a row of houses one cell back from the streets.
import test from "node:test";
import assert from "node:assert/strict";
import { createCarhits } from "../game/carhits.mjs";
import { KIND, createCitizens } from "../game/citizens.mjs";
import { solidGrid } from "../game/collide.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { massOf } from "../game/impact.mjs";
import { DIR, buildLanes } from "../game/lanes.mjs";
import { createParked } from "../game/parked.mjs";
import { createShove } from "../game/shove.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createStanding } from "../game/standing.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const N = 40, T = 32, DT = 1000 / 60, wide = (x) => x === 4 || x === 5 || x === 34 || x === 35, road = (c, r) => wide(c) || wide(r);
const lanes = buildLanes(N, N, (c, r) => c >= 0 && r >= 0 && c < N && r < N && road(c, r)), S = buildSignals(lanes, N, N, () => false), green = { ...S, stateOf: (i) => (S.stopOf[i] >= 0 ? 0 : -1), leftStateOf: (i) => (S.stopOf[i] >= 0 ? 0 : -1) };
const built = (c, r) => ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => road(c + i, r + j)));
const vehicle = (id) => VEHICLES.find((v) => v.id === id), NOWHERE = { x: -9000, y: -9000, w: 0, h: 0 }, VIEW = { x: 0, y: 0, w: N * T, h: N * T };
const STUBBORN = Array.from({ length: 900 }, (_, i) => i).filter((id) => limitOf(id, 1) === 0);

function world({ cars = 1, kinds = ["taxi"], drivers = [], parked = [], water = () => false, view = VIEW, dt = DT, seed = 7, placeR = 1e9 } = {}) {
  const map = createParked(parked, VEHICLES), grid = solidGrid(N, N, T, built, map.solids);
  const ground = Uint8Array.from({ length: N * N }, (_, i) => { const c = i % N, r = Math.floor(i / N); return water(c, r) ? KIND.WATER : built(c, r) ? KIND.SOLID : road(c, r) ? KIND.ROAD : KIND.WALK; });
  const traffic = createTraffic({ lanes, tile: T, vehicles: kinds.map(vehicle), count: cars, seed, signals: green });
  const vehicles = traffic.cars.slice(), standing = createStanding({ parked: map, grid, kinds: ground, traffic, lists: [vehicles], tile: T });
  traffic.setParked(standing.list);
  const citizens = createCitizens({ cols: N, rows: N, kinds: ground, perSector: 0 }), given = new Map();
  const w = { traffic, citizens, standing, grid, vehicles, view, ms: 0, kino: { x: -9000, y: -9000, vx: 0, vy: 0, running: false, alive: false, dir: 0 } };
  w.hits = createCarhits({ traffic, citizens, vehicles, street: vehicles, parked: standing, driverOf: (car) => given.get(car) ?? (given.set(car, drivers[given.size] ?? -1), given.get(car)) });
  w.fight = createFight({ citizens, metal: w.hits, hitKino: () => true });
  w.shove = createShove({ traffic, standing, citizens, grids: [grid], others: [vehicles, standing.list], holds: (c) => w.hits.holds(c), wet: (x, y) => water(Math.floor(x / T), Math.floor(y / T)), tile: T });
  const area = { x: -64, y: -64, w: N * T + 128, h: N * T + 128 };
  w.people = () => Array.from({ length: citizens.count }, (_, i) => citizens.at(i));
  w.step = () => {
    w.ms += dt;
    traffic.setObstacle(w.kino.alive ? { x: w.kino.x - 4, y: w.kino.y - 4, w: 8, h: 8 } : null);
    traffic.update(dt, 640, 640, 1e9, placeR, w.ms); // only with a placeR does traffic.mjs place any by itself
    citizens.update(dt, w.kino, area, NOWHERE);
    w.shove.update(dt, w.kino, w.view);
    w.hits.update(dt, w.kino, w.view, w.fight);
    w.fight.update(dt, w.kino, traffic.cars);
    standing.update(dt);
  };
  w.run = (ms, until) => { for (const end = w.ms + ms; w.ms < end;) { w.step(); if (until?.()) return w.ms; } return -1; };
  w.car = (i, c, r, d, still = true) => {
    const [dx, dy] = DIR[d], car = traffic.cars[i];
    traffic.put(i, c * T + 16, r * T + 16, lanes.at(c, r, d), lanes.at(c + dx, r + dy, d), lanes.at(c + 2 * dx, r + 2 * dy, d));
    if (still) { car.cruise = 0; car.speed = 0; }
    return car;
  };
  // Run into from behind, `off` to the right of its middle; or from the side (dir: the way the blow goes), `ahead` of its middle. As main.js does it.
  w.ram = (car, blow, { off = 0, side = 0, ahead = 0, by = 1 } = {}) => {
    const { hx, hy, vehicle: v } = car, c = side
      ? { x: car.x + hx * ahead + hy * side * v.width / 2, y: car.y + hy * ahead - hx * side * v.width / 2, nx: hy * side, ny: -hx * side, blow }
      : { x: car.x - hx * v.length / 2 - hy * off, y: car.y - hy * v.length / 2 + hx * off, nx: -hx, ny: -hy, blow };
    if (!car.line && !car.empty) car.speed = 0;
    w.hits.crash(car, blow, c.x, c.y);
    return w.shove.hit(car, c, by);
  };
  return w;
}
// Is any of its corners in a house? A few units in: driving.mjs takes a body for circles, and its corners stick out of them.
const inWall = (w, c) => [-1, 1].some((i) => [-1, 1].some((j) => {
  const a = i * (c.vehicle.length / 2 - 6), b = j * (c.vehicle.width / 2 - 6), x = c.x + c.hx * a - c.hy * b, y = c.y + c.hy * a + c.hx * b;
  return x >= 0 && y >= 0 && x < N * T && y < N * T && !!w.grid.cells[Math.floor(y / T) * N + Math.floor(x / T)]; // the lanes run off this map
}));
const onLane = (car) => { const c = Math.floor(car.x / T), r = Math.floor(car.y / T), d = DIR.findIndex(([x, y]) => x === Math.round(car.hx) && y === Math.round(car.hy)); return d >= 0 && lanes.at(c, r, d) >= 0 && Math.abs(car.hx * car.hy) < 0.05; };

test("run into from behind: it is pushed ahead, then drives on in its lane, the same car with its dents", () => {
  const w = world(), car = w.car(0, 4, 14, 2, false), { uid } = car;
  w.run(500);
  const y = car.y, x = car.x;
  assert.ok(w.ram(car, 150));
  assert.ok(car.loose && w.shove.has(car));
  w.run(300);
  assert.ok(car.y > y + 15 && Math.abs(car.x - x) < 3 && car.speed === 0, `${car.x - x},${car.y - y} at ${car.speed}`);
  assert.ok(w.run(5000, () => !car.loose) > 0, "never back");
  assert.ok(!w.shove.has(car) && onLane(car) && Math.abs(car.x - x) < 1);
  const back = car.y;
  w.run(3000);
  assert.ok(car.y > back + 100 && car.uid === uid && w.hits.look(car).dents === 1, `${car.y - back}`);
});

test("one that stood halted is pushed: the others do not go round where it was, and it is back on its lane", () => {
  const w = world({ kinds: ["taxi"] }), car = w.car(0, 4, 18, 2);
  car.cruise = 100; w.traffic.halt(car);
  assert.ok(w.run(3000, () => car.halted) > 0);
  assert.ok(w.ram(car, 100));
  assert.ok(w.traffic.attach(car), "a ghost of it stays where it stood"); // before a frame has moved it
});

test("its driver is called out: they get out once it is back in its lane", () => {
  const w = world({ drivers: STUBBORN }), car = w.car(0, 4, 18, 2, false);
  Object.assign(w.kino, { x: 6 * T, y: 18 * T, alive: true });
  w.run(300);
  assert.ok(w.ram(car, 150));
  assert.ok(w.run(8000, () => { if (car.loose) assert.equal(w.people().length, 0, "out of a car that slides"); return !car.loose; }) > 0);
  assert.ok(w.hits.holds(car));
  assert.ok(w.run(8000, () => w.people().length) > 0, "nobody got out");
  assert.ok(car.halted && onLane(car));
});

test("hit again with its driver out in the street: they stay its driver, and get back into it when it is at rest", () => {
  const w = world({ drivers: STUBBORN }), car = w.car(0, 4, 18, 2);
  car.cruise = 100;
  Object.assign(w.kino, { x: 7 * T, y: 18 * T, alive: true });
  w.ram(car, 100);
  assert.ok(w.run(9000, () => w.people().length) > 0, "nobody got out");
  const id = w.people()[0].id;
  assert.ok(w.run(6000, () => { const p = w.people()[0]; return Math.hypot(p.x - car.x, p.y - car.y) > 45; }) > 0, "they stay by the door");
  w.kino.alive = false; // he is gone: they go back to it
  w.run(50);
  assert.equal(w.hits.inCar(id), false);
  assert.ok(w.ram(car, 200));
  w.run(20000, () => { if (car.loose) assert.notEqual(w.hits.inCar(id), true, "into a car that slides"); return w.hits.inCar(id); });
  assert.equal(w.hits.inCar(id), true, "they never get back");
  w.run(8000);
  assert.ok(!car.loose && !car.halted && w.people().length === 0);
});

test("in the middle of a junction and against a wall: on a lane or off the street within 30 s", () => {
  for (const [c, r, d, opts] of [[4, 4, 2, { side: 1 }], [4, 5, 1, { side: -1 }], [5, 18, 2, { side: 1, ahead: 8 }], [4, 18, 0, { side: -1, ahead: -8 }]]) {
    const w = world(), car = w.car(0, d === 0 ? 5 : 4, 18, d === 0 ? 0 : 2, false);
    Object.assign(car, { x: c * T + 16, y: r * T + 16 });
    assert.ok(w.ram(car, 300, opts));
    car.cruise = 100;
    assert.ok(w.run(30000, () => { assert.ok(!inWall(w, car) || !car.placed, `in a wall at ${car.x},${car.y} ${car.hx},${car.hy} from ${c},${r},${d} ${w.ms}`); return !car.loose; }) > 0, `${c},${r}: still loose at ${car.x / T},${car.y / T}`);
    assert.ok(!car.placed || onLane(car), `${c},${r}: ${car.x / T},${car.y / T} ${car.hx},${car.hy}`);
  }
});

test("one that cannot get back: off the street when out of view, or dissolving before his eyes", () => {
  for (const view of [NOWHERE, VIEW]) {
    const w = world({ view }), car = w.car(0, 4, 18, 2);
    w.traffic.attach = () => false; // whatever is in its way stays there
    w.ram(car, 100);
    let faded = false;
    assert.ok(w.run(30000, () => { faded ||= car.fade > 0; return !car.placed; }) > 20000, "too soon, or never");
    assert.deepEqual([faded, car.loose, car.fade || 0, w.shove.has(car)], [view === VIEW, false, 0, false]);
  }
});

test("hit again while it slides: further; taken off the street meanwhile: let go", () => {
  const far = (again) => {
    const w = world(), car = w.car(0, 4, 14, 2), { y } = car;
    w.ram(car, 120);
    w.run(200);
    if (again) assert.ok(w.ram(car, 120));
    w.run(600);
    return car.y - y;
  };
  assert.ok(far(true) > far(false) + 15);
  const w = world(), car = w.car(0, 4, 14, 2);
  w.ram(car, 120);
  w.run(100);
  w.traffic.remove(car);
  w.step();
  assert.ok(!w.shove.has(car));
});

test("people beside it: nobody hurt, nobody under it", () => {
  const w = world(), car = w.car(0, 4, 14, 2);
  const folk = [[18, 0], [-18, 0], [0, 30], [8, 40], [-16, 34]].map(([x, y], k) => w.citizens.arrive(100 + k, car.x + x, car.y + y));
  assert.ok(folk.every(Boolean));
  w.ram(car, 250, { off: 4 });
  w.run(4000, () => {
    assert.equal(car.speed, 0);
    for (const p of folk) assert.ok(!carOverlaps(car, { x: p.x - 1, y: p.y - 1, w: 2, h: 2 }), `under it at ${p.x - car.x},${p.y - car.y}`);
    return !car.loose;
  });
  assert.equal(w.citizens.count, 5);
});

test("the water is a wall to it", () => {
  const w = world({ water: (c, r) => r >= 17 && r <= 20 }), car = w.car(0, 4, 14, 2);
  w.ram(car, 400);
  w.run(3000, () => { if (!car.loose) return true; assert.ok(car.y + car.vehicle.length / 2 <= 17 * T + 1, `in the water: ${car.y}`); });
});

test("a parked one: moved, locked, solid where it is now and not where it was, back in its place another day", () => {
  const w = world({ kinds: ["taxi"], cars: 0, parked: [{ id: 7, type: "parked", x: 6 * T + 16, y: 14 * T + 16, properties: { vehicle: "taxi", dir: 0 } }] }), t = w.standing.list[0];
  const { x, y } = t, at = (px, py) => Math.floor(py / T) * N + Math.floor(px / T), was = at(x, y);
  assert.ok(w.grid.buckets[was]?.length);
  assert.ok(w.ram(t, 200));
  assert.ok(w.shove.has(t) && w.standing.list.includes(t));
  assert.equal(w.grid.buckets[was]?.length ?? 0, 0, "solid where it was while it slides");
  w.run(4000);
  assert.ok(!w.shove.has(t) && w.standing.list[0] === t && t.y < y - 30 && !t.parked && t.locked, `${t.y - y} ${t.parked} ${t.locked}`);
  assert.ok(w.vehicles.includes(t) && !w.standing.at(x, y));
  const tidy = (day) => w.standing.tidy(() => false, day);
  tidy(1); tidy(1);
  assert.equal(w.standing.list.length, 1, "it does not come back while the moved one is about");
  tidy(2); tidy(2); tidy(2);
  assert.equal(w.standing.list.length, 1);
  const home = w.standing.list[0];
  assert.ok(home !== t && home.parked && home.x === x && home.y === y && w.grid.buckets[was].length === 1);
  tidy(3);
  assert.equal(w.standing.list.length, 1, "not twice");
});

test("a parked one taken or tidied away while it slides is let go of", () => {
  const w = world({ cars: 0, parked: [{ id: 7, type: "parked", x: 6 * T + 16, y: 14 * T + 16, properties: { vehicle: "taxi", dir: 0 } }] }), t = w.standing.list[0];
  w.ram(t, 200);
  w.run(100);
  assert.ok(w.standing.take(t));
  w.step();
  assert.ok(!w.shove.has(t) && !w.vehicles.includes(t));
});

test("by weight: a motorbike goes far, a car less, a truck little; a TransmiKino and an ambulance nothing", () => {
  const moved = (id, spoil = () => {}) => {
    const w = world({ kinds: [id] }), car = w.car(0, 4, 12, 2), { y } = car;
    spoil(car);
    const hit = w.ram(car, 200);
    assert.equal(w.shove.weigh(car) !== Infinity, hit);
    w.run(600);
    return hit ? car.y - y : 0;
  };
  const moto = moved("motorbike"), car = moved("taxi"), truck = moved("buseta");
  assert.ok(moto > car + 10 && car > truck + 10 && truck > 2, `${moto} ${car} ${truck}`);
  assert.equal(massOf({ line: {}, vehicle: vehicle("buseta") }), Infinity);
  assert.equal(moved("taxi", (c) => { c.line = {}; }), 0);
  assert.equal(moved("taxi", (c) => { c.reserved = true; }), 0);
});

test("five at once: the fifth stays", () => {
  const w = world({ cars: 5 }), cars = [8, 12, 16, 20, 24].map((r, i) => w.car(i, 4, r, 2));
  assert.deepEqual(cars.map((c) => w.shove.weigh(c) !== Infinity), [true, true, true, true, false], "whoever is told a weight moves");
  assert.deepEqual(cars.map((c) => w.ram(c, 100)), [true, true, true, true, false]);
  assert.equal(w.shove.weigh(cars[0]), 1, "one it has can be hit again");
  w.run(8000);
  assert.ok(w.ram(cars[4], 100), "and when one is done there is room");
});

test("100 crashes at random among 20 cars, at 16 and 50 ms: none in a wall, none loose 40 s later, the traffic moves", () => {
  for (const dt of [16, 50]) {
    let a = dt;
    const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647;
    const w = world({ cars: 20, kinds: ["taxi", "sedan-red", "motorbike", "buseta"], dt, placeR: 0, view: { x: 0, y: 0, w: N * T / 2, h: N * T } });
    w.run(3000);
    let crashes = 0, faded = 0, removed = 0, back = 0;
    const out = new Map(); // loose -> its uid then
    const watch = () => {
      for (const c of w.traffic.cars) {
        if (c.loose) { out.set(c, c.uid); assert.ok(!inWall(w, c), `${c.vehicle.id} in a wall at ${c.x / T},${c.y / T}, ${dt} ms`); if (c.fade) c.faded = true; }
        else if (out.has(c)) { if (c.faded) faded++; else if (!c.placed || c.uid !== out.get(c)) removed++; else back++; out.delete(c); c.faded = false; }
      }
    };
    while (crashes < 100) {
      w.run(100 + rnd() * 500, () => { watch(); return false; });
      const c = w.traffic.cars[Math.floor(rnd() * 20)], side = Math.floor(rnd() * 3) - 1;
      if (c.placed && w.ram(c, 40 + rnd() * 260, { side, off: (rnd() - 0.5) * c.vehicle.width, ahead: (rnd() - 0.5) * c.vehicle.length, by: [0.35, 1, 4][Math.floor(rnd() * 3)] })) crashes++;
      watch();
    }
    w.run(40000, () => { watch(); return false; });
    assert.equal(w.traffic.cars.filter((c) => c.loose).length, 0, `${dt} ms: still loose`);
    const from = w.traffic.cars.map((c) => ({ x: c.x, y: c.y }));
    w.run(5000);
    const moving = w.traffic.cars.filter((c, i) => c.placed && Math.hypot(c.x - from[i].x, c.y - from[i].y) > 100).length;
    console.log(`${dt} ms: ${back} back, ${removed} removed, ${faded} dissolved; ${moving} of 20 moving`);
    assert.ok(moving >= 12 && back > removed + faded, `${moving} moving`);
  }
});

test("far from the camera while it slides: traffic.mjs leaves it, it is shove.mjs that takes it off", () => {
  const w = world(), car = w.car(0, 4, 14, 2);
  car.cruise = 100;
  w.ram(car, 120);
  w.traffic.update(DT, -5000, -5000, 100, 1e9, w.ms);
  assert.ok(car.placed && car.loose && w.shove.has(car));
});
