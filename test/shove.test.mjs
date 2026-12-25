// What he runs into is pushed (shove.mjs), with the real traffic, people, blows on cars and standing vehicles on a small city: two streets each way,
// sidewalk around, and a row of houses one cell back from the streets.
import test from "node:test";
import assert from "node:assert/strict";
import { createCarhits } from "../game/carhits.mjs";
import { KIND, createCitizens } from "../game/citizens.mjs";
import { solidGrid } from "../game/collide.mjs";
import { createDriving } from "../game/driving.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { carDeep, carOverlaps } from "../game/hit.mjs";
import { massOf } from "../game/impact.mjs";
import { DIR, buildLanes } from "../game/lanes.mjs";
import { createLaneBack } from "../game/lane-back.mjs";
import { createParked } from "../game/parked.mjs";
import { createShove } from "../game/shove.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createStanding } from "../game/standing.mjs";
import { createTaking } from "../game/taking.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const N = 40, T = 32, DT = 1000 / 60, wide = (x) => x === 4 || x === 5 || x === 34 || x === 35, road = (c, r) => wide(c) || wide(r);
const lanes = buildLanes(N, N, (c, r) => c >= 0 && r >= 0 && c < N && r < N && road(c, r)), S = buildSignals(lanes, N, N, () => false), green = { ...S, stateOf: (i) => (S.stopOf[i] >= 0 ? 0 : -1), leftStateOf: (i) => (S.stopOf[i] >= 0 ? 0 : -1) };
const built = (c, r) => ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => road(c + i, r + j)));
const vehicle = (id) => VEHICLES.find((v) => v.id === id), NOWHERE = { x: -9000, y: -9000, w: 0, h: 0 }, VIEW = { x: 0, y: 0, w: N * T, h: N * T };
const STUBBORN = Array.from({ length: 900 }, (_, i) => i).filter((id) => limitOf(id, 1) === 0);

function world({ cars = 1, kinds = ["taxi"], drivers = [], parked = [], water = () => false, view = VIEW, dt = DT, seed = 7, placeR = 1e9, fetched } = {}) {
  const map = createParked(parked, VEHICLES), grid = solidGrid(N, N, T, built, map.solids);
  const ground = Uint8Array.from({ length: N * N }, (_, i) => { const c = i % N, r = Math.floor(i / N); return water(c, r) ? KIND.WATER : built(c, r) ? KIND.SOLID : road(c, r) ? KIND.ROAD : KIND.WALK; });
  const traffic = createTraffic({ lanes, tile: T, vehicles: kinds.map(vehicle), count: cars, seed, signals: green });
  const vehicles = traffic.cars.slice(), standing = createStanding({ parked: map, grid, kinds: ground, traffic, lists: [vehicles], tile: T });
  traffic.setParked(standing.list);
  const citizens = createCitizens({ cols: N, rows: N, kinds: ground, perSector: 0 }), given = new Map();
  const w = { traffic, citizens, standing, grid, vehicles, view, ms: 0, kino: { x: -9000, y: -9000, vx: 0, vy: 0, running: false, alive: false, dir: 0 } };
  w.hits = createCarhits({ traffic, citizens, vehicles, street: vehicles, parked: standing, fetched, still: (c) => w.shove.still(c), driverOf: (car) => given.get(car) ?? (given.set(car, drivers[given.size] ?? -1), given.get(car)) });
  w.fight = createFight({ citizens, metal: w.hits, hitKino: () => true });
  w.shove = createShove({ traffic, standing, citizens, grids: [grid], others: [vehicles, standing.list], holds: (c) => w.hits.holds(c), empty: (c) => w.hits.idle(c), coming: (c) => w.hits.coming(c), wet: (x, y) => water(Math.floor(x / T), Math.floor(y / T)), tile: T });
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
// Watches every car, frame by frame: none moves more than its speed allows + 1 u, nor turns over 3 degrees at 16 ms (9 at 50). One that is pushed
// slides; one that shove.mjs steers or eases over shows speed 0 and goes at 90 u/s at the most.
function jumps(w, dt) {
  const was = new Map(), most = dt > 20 ? 9 : 3;
  return () => {
    for (const c of w.traffic.cars) {
      const o = was.get(c), sliding = w.shove.has(c) && !w.shove.still(c);
      if (o && c.placed && c.uid === o.uid && !sliding && !o.sliding) {
        const moved = Math.hypot(c.x - o.x, c.y - o.y), turn = Math.abs(((c.angle - o.angle) / Math.PI * 180 + 540) % 360 - 180);
        const speed = c.loose || o.loose ? Math.max(90, c.speed) : c.speed;
        const curve = c.speed * dt / 1000 / 16 * 180 / Math.PI + 0.5; // what its own bend, of 16 u radius, turns it
        assert.ok(moved <= speed * dt / 1000 + 1 && turn <= Math.max(most, curve), `${c.vehicle.id} jumps ${moved.toFixed(1)} u and ${turn.toFixed(1)} degrees at ${c.speed.toFixed(0)} u/s, loose ${o.loose} -> ${c.loose}, ${dt} ms`);
      }
      was.set(c, { uid: c.uid, x: c.x, y: c.y, angle: c.angle, loose: c.loose, sliding });
    }
  };
}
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
  w.run(20000, () => { if (car.loose && !w.shove.still(car)) assert.notEqual(w.hits.inCar(id), true, "into a car that slides"); return w.hits.inCar(id); });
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
    w.run(1500); // as it drives it eases onto the lane's line
    assert.ok(!car.placed || !(car.ox || car.oy || car.oa), `${c},${r}: still ${car.ox},${car.oy},${car.oa} off the line, at ${car.x / T},${car.y / T}`); // on it, bend or not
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

test("eased over to its lane it goes no deeper into a car, a wall or the water; out of one it is in it may", () => {
  const taxi = vehicle("taxi"), at = (x, y) => ({ vehicle: taxi, x, y, hx: 0, hy: 1, angle: Math.PI, speed: 0, placed: true });
  const lane = { x: 100, y: 200, hx: 0, hy: 1 }, traffic = { lane: (car, out) => Object.assign(out, lane, { y: car.y }) };
  const glide = (spoil, from = 140) => {
    const o = { cars: [], grids: [], wet: () => false, ...spoil }, back = createLaneBack({ traffic, blocked: () => !!o.cars.length, ...o }), car = at(from, 200), body = at(from, 200);
    for (let i = 0; i < 200; i++) back.step(car, body, 33, 9000, { wait: 0, attach: () => false, strength: 0, steer: () => {} });
    return body;
  };
  assert.ok(Math.abs(glide({}).x - 100) < 1);
  const other = at(100, 200), half = taxi.width / 2;
  assert.ok(glide({ cars: [[other]] }).x >= 100 + taxi.width - 1.5, "into a car");
  const grid = { size: 32, cols: 10, rows: 20, cells: new Uint8Array(200) };
  for (let r = 0; r < 20; r++) grid.cells[r * 10 + 2] = 1; // x 64..96
  lane.x = 80;
  assert.ok(glide({ grids: [grid] }).x >= 96 + half - 1.5, "into a wall");
  assert.ok(glide({ wet: (x) => x < 96 }).x >= 96 + half - 1.5, "into the water");
  lane.x = 160;
  assert.ok(glide({ cars: [[other]] }, 110).x > 159, "never out of the one it is in");
});

test("barred too long it is eased through what is on its way, but never onto one that stands on its lane: neither would get out", () => {
  const taxi = vehicle("taxi"), at = (x, y) => ({ vehicle: taxi, x, y, hx: 0, hy: 1, angle: Math.PI, speed: 0, placed: true }), patience = 3000;
  const traffic = { lane: (car, out) => Object.assign(out, { x: 100, y: car.y, hx: 0, hy: 1 }) };
  const glide = (...others) => {
    const back = createLaneBack({ traffic, blocked: () => true, cars: [others] }), car = at(200, 200), body = at(200, 200);
    for (let i = 0; i < 400; i++) back.step(car, body, 33, 9000, { wait: 0, patience, attach: () => false, strength: 0, steer: () => {} });
    return body;
  };
  assert.ok(Math.abs(glide(at(150, 200)).x - 100) < 1, "past one between");
  assert.ok(carDeep(glide(at(100, 200)), at(100, 200)) < 1.5, "onto one that stands there");
  assert.ok(carDeep(glide(at(100, 230)), at(100, 230)) < 1.5, "half there");
});

test("seven at once: the seventh stays", () => {
  const w = world({ cars: 7 }), cars = [8, 11, 14, 17, 20, 23, 26].map((r, i) => w.car(i, 4, r, 2)), six = [true, true, true, true, true, true, false];
  assert.deepEqual(cars.map((c) => w.shove.weigh(c) !== Infinity), six, "whoever is told a weight moves");
  assert.deepEqual(cars.map((c) => w.ram(c, 100)), six);
  assert.equal(w.shove.weigh(cars[0]), 1, "one it has can be hit again");
  w.run(8000);
  assert.ok(w.ram(cars[6], 100), "and when one is done there is room");
});

test("100 crashes at random among 20 cars, at 16 and 50 ms: none stays in a wall or in another, none loose 40 s later, the traffic moves", () => {
  let stuck = 0; // over 144 seeds: one in twenty has a car over 4 s in another, held in a knot; a corner grazes a house's for 0.4 s at the most
  const never = { 0: [0, 0], 2000: [0, 0] }; // by seed: of those that left their lane, never back; all of them
  for (const [dt, extra] of [[16, 0], [50, 0], [16, 2000], [50, 2000]]) {
    const seed = dt + extra;
    let a = seed;
    const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647;
    const w = world({ cars: 20, kinds: ["taxi", "sedan-red", "motorbike", "buseta"], dt, placeR: 0, view: { x: 0, y: 0, w: N * T / 2, h: N * T } });
    w.run(3000);
    let crashes = 0, faded = 0, removed = 0, back = 0;
    const out = new Map(), inside = new Map(), walled = new Map(); // loose -> its uid then; -> ms deeper than 8 u in another; -> ms in a wall
    let fused = 0;
    const frame = jumps(w, dt);
    const watch = () => {
      frame();
      for (const c of w.traffic.cars) {
        const ms = c.placed && c.loose && w.traffic.cars.some((o) => o !== c && o.placed && carDeep(c, o) > 8) ? (inside.get(c) ?? 0) + dt : 0;
        inside.set(c, ms); fused = Math.max(fused, ms);
        const wall = c.placed && c.loose && inWall(w, c) ? (walled.get(c) ?? 0) + dt : 0;
        walled.set(c, wall);
        if (c.loose) { out.set(c, c.uid); assert.ok(wall <= 500, `${c.vehicle.id} in a wall at ${c.x / T},${c.y / T}, ${dt} ms`); if (c.fade) c.faded = true; }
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
    never[extra][0] += removed + faded; never[extra][1] += back + removed + faded;
    if (fused > 4000) stuck++;
  }
  assert.ok(stuck <= 1, `${stuck} of 4 runs with a car over 4 s in another`);
  for (const [gone, all] of Object.values(never)) assert.ok(gone <= 0.06 * all, `${gone} of ${all} never back`);
});

test("far from the camera while it slides: traffic.mjs leaves it, it is shove.mjs that takes it off", () => {
  const w = world(), car = w.car(0, 4, 14, 2);
  car.cruise = 100;
  w.ram(car, 120);
  w.traffic.update(DT, -5000, -5000, 100, 1e9, w.ms);
  assert.ok(car.placed && car.loose && w.shove.has(car));
});

// Its driver out in the street by it, Kino beside them, and the car standing.
function left(opts = {}) {
  const w = world({ drivers: STUBBORN, ...opts }), car = w.car(0, 4, 18, 2);
  car.cruise = 100;
  Object.assign(w.kino, { x: 7 * T, y: 18 * T, alive: true });
  w.ram(car, 100);
  assert.ok(w.run(9000, () => car.halted && w.people().length) > 0, "nobody got out");
  w.who = () => w.people()[0];
  w.id = w.who().id;
  return { w, car };
}
// Runs while watching that nobody's car moves by itself: with nobody in it and not sliding, no step longer than 1 u.
function still(w, car, ms, until) {
  let x = car.x, y = car.y, most = 0;
  const t = w.run(ms, () => {
    const moved = Math.hypot(car.x - x, car.y - y), nobody = w.hits.inCar(w.id) !== true && (!car.loose || w.shove.still(car));
    if (nobody && car.placed) most = Math.max(most, moved);
    x = car.x; y = car.y;
    return until?.();
  });
  assert.ok(most <= 1, `it moved ${most.toFixed(1)} u by itself in a frame`);
  return t;
}

test("an empty car hit off its middle stays askew, its driver walks to it, gets in and it drives to its lane, the same driver and the same car", () => {
  for (const front of [false, true]) {
    const { w, car } = left(), { uid } = car;
    w.fight.reset(); // the fight they had is over
    assert.ok(w.ram(car, 250, { side: 1, ahead: 20 }));
    if (front) Object.assign(w.who(), { x: car.x, y: car.y + car.vehicle.length }); // on the road in front of it
    let askew = 0;
    const t = w.ms, x = car.x, frame = jumps(w, DT);
    assert.ok(still(w, car, 15000, () => { frame(); assert.equal(w.fight.foe, null, "after him, not to their car"); if (w.hits.inCar(w.id) !== true && car.loose && w.shove.still(car)) askew = Math.abs(car.hx); return w.hits.inCar(w.id) === true; }) > 0, "they never get in");
    assert.ok(askew > 0.3 && car.loose, `askew ${askew}, after ${w.ms - t} ms, ${car.x - x}`);
    assert.ok(w.run(20000, () => { frame(); return !car.loose; }) > 0);
    w.run(4000, () => { frame(); });
    assert.ok(onLane(car) && !car.halted && car.uid === uid && car.y > 20 * T, `${car.x / T},${car.y / T}`);
    assert.equal(w.hits.driver(car), w.id);
  }
});

test("an empty one on its lane is halted just where it lies: the others go round it, and it does not step", () => {
  const { w, car } = left();
  w.kino.alive = false;
  assert.ok(w.ram(car, 90, { off: 3 }));
  assert.ok(still(w, car, 8000, () => !car.loose) > 0, "still loose");
});

test("a motorbike on its side stays on its side until its rider is back", () => {
  const { w, car } = left({ kinds: ["motorbike"] });
  assert.ok(w.hits.look(car).fallen);
  w.fight.reset();
  assert.ok(w.ram(car, 200, { side: 1, ahead: 6 }));
  assert.ok(still(w, car, 15000, () => { if (w.hits.inCar(w.id) !== true) assert.ok(w.hits.look(car).fallen); return w.hits.inCar(w.id) === true; }) > 0, "never back");
  assert.ok(!w.hits.look(car).fallen);
});

test("a wreck and one whose driver is gone: never moves by itself; off the street by 25 s", () => {
  for (const gone of [false, true]) {
    let drowned = false;
    const { w, car } = left({ fetched: () => drowned });
    w.kino.alive = false;
    if (gone) { drowned = true; w.who().id = -5; } // fetched by an ambulance
    else { w.hits.crash(car, 400, car.x, car.y); assert.ok(w.hits.broken(car), "no wreck"); }
    assert.ok(w.ram(car, 200, { side: 1, ahead: 20 }));
    w.id = -1;
    assert.ok(still(w, car, 25000, () => !car.placed) > 0, `${gone}: still there at ${car.x},${car.y}, loose ${car.loose}`);
  }
});

test("its driver in a fight: the car waits for them, however long", () => {
  const { w, car } = left();
  assert.ok(w.run(9000, () => w.fight.foe === w.who()) > 0, "no fight");
  w.kino.alive = true;
  assert.ok(w.ram(car, 250, { side: 1, ahead: 20 }));
  const fighting = () => { Object.assign(w.kino, { x: w.who().x + 14, y: w.who().y }); return false; };
  assert.equal(still(w, car, 25000, fighting), -1);
  assert.ok(car.placed && car.loose && w.hits.inCar(w.id) === false, "it did not wait");
  w.kino.alive = false;
  assert.ok(still(w, car, 30000, () => w.hits.inCar(w.id) === true) > 0, "never back");
  assert.ok(w.run(20000, () => !car.loose) > 0);
});

test("driven into, a parked one is dented and moves", () => {
  const w = world({ cars: 0, parked: [{ id: 7, type: "parked", x: 6 * T + 16, y: 14 * T + 16, properties: { vehicle: "taxi", dir: 0 } }] }), t = w.standing.list[0], { y } = t;
  const d = createDriving({ grids: [w.grid], cars: [w.standing.list], weigh: (c) => w.shove.weigh(c) });
  d.enter(vehicle("taxi"), t.x + 4, y + 300, 0);
  let walls = 0;
  for (let n = 0; n < 200 && !w.shove.has(t); n++) {
    d.update(DT, 0, -1, 1);
    if (d.hit) walls++;
    for (let i = 0; i < d.crashes.count; i++) { const c = d.crashes[i]; w.hits.crash(c.car, c.blow, c.x, c.y); w.shove.hit(c.car, c, 1); }
  }
  w.run(3000);
  assert.ok(!walls && w.hits.look(t).dents === 1 && t.y < y - 20, `${walls} walls, ${t.y - y}, ${w.hits.look(t).dents}`);
});

test("a parked one that comes to rest where people stand: nobody is left inside what it shuts", () => {
  const at = () => world({ cars: 0, parked: [{ id: 7, type: "parked", x: 6 * T + 16, y: 14 * T + 16, properties: { vehicle: "taxi", dir: 0 } }] });
  const ahead = at(), first = ahead.standing.list[0];
  ahead.ram(first, 150, { off: 8 });
  ahead.run(4000);
  const w = at(), t = w.standing.list[0];
  w.ram(t, 150, { off: 8 });
  const folk = [];
  for (let i = -1; i <= 1; i++) for (let j = -3; j <= 3; j++) folk.push(w.citizens.arrive(100 + folk.length, first.x + i * 22, first.y + j * 12));
  assert.ok(folk.filter(Boolean).length > 15);
  w.run(5000);
  const stuck = folk.filter((p) => p && [KIND.SOLID, KIND.WATER].includes(w.citizens.kindAt(p.x, p.y)));
  assert.equal(stuck.length, 0, `${stuck.length} stuck`);
});

test("a wreck with its driver still in, askew: they get out where it lies, and it never finds its lane", () => {
  const w = world({ drivers: STUBBORN }), car = w.car(0, 4, 18, 2);
  Object.assign(w.kino, { x: 7 * T, y: 18 * T, alive: true });
  car.cruise = 100; w.traffic.halt(car);
  assert.ok(w.run(3000, () => car.halted) > 0);
  assert.ok(w.ram(car, 450, { side: 1, ahead: 20 }));
  assert.ok(w.hits.broken(car) && !w.people().length);
  assert.ok(w.run(9000, () => w.people().length) > 0, "shut in");
  assert.ok(car.loose && Math.abs(car.hx) > 0.3, "it has found its lane");
});

test("an empty car askew can be taken by Kino, where it lies; its driver stays in the street", () => {
  const { w, car } = left();
  w.fight.reset();
  assert.ok(w.ram(car, 250, { side: 1, ahead: 20 }));
  const me = { x: 0, y: 0, w: 8, h: 8 }, driving = createDriving({ grids: [w.grid] });
  const taking = createTaking({ driving, standing: w.standing, traffic: w.traffic, carhits: w.hits, me, free: () => true, still: (c) => w.shove.still(c) });
  const beside = () => { me.x = car.x - car.hy * (car.vehicle.width / 2 + 8) - 4; me.y = car.y + car.hx * (car.vehicle.width / 2 + 8) - 4; };
  beside(); taking.update(DT, true, 0);
  assert.equal(taking.can, null, "not while it slides");
  w.run(3000, () => w.shove.still(car));
  w.kino.alive = false;
  beside(); taking.update(DT, true, 0);
  assert.ok(car.loose && Math.abs(car.hx) > 0.3 && taking.can === car && taking.press(), "he cannot get in");
  const { x, y, angle, uid } = car;
  for (let k = 0; k < 400 && !driving.on; k++) { taking.update(DT, true, 0); me.x += taking.dx; me.y += taking.dy; }
  assert.deepEqual([driving.on, driving.x, driving.y, driving.uid, car.placed], [true, x, y, uid, false]);
  assert.ok(Math.abs(Math.sin(driving.angle - angle)) < 1e-9);
  w.step();
  assert.ok(!w.shove.has(car) && w.people().some((p) => p.id === w.id) && w.hits.inCar(w.id) === undefined, "its driver is not in the street");
});
