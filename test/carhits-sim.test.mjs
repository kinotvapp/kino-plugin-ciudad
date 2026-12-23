// Long runs on the real city with its lights, crosswalks and people: Kino goes from car to car and mashes the button, walks off, is switched
// off and comes back. Nobody is in two places, whoever is out has their car waiting with its door open, no car waits for somebody who never comes, four cars stopped at most, nobody let
// across a crosswalk is hit, and once he leaves them alone the streets flow again, his wrecks in view or not. And an hour of just walking. KINO_SIM_FULL=1 prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOV, Z_WALK, keepRadius, placeRadius } from "../game/camera.mjs";
import { createCarhits } from "../game/carhits.mjs";
import { KIND, cityKinds, createCitizens } from "../game/citizens.mjs";
import { boxSolid, moveBox, solidGrid } from "../game/collide.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { createDrivers } from "../game/drivers.mjs";
import { createDriving } from "../game/driving.mjs";
import { createFight } from "../game/fight.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { clampCamera, groundRect } from "../game/kit/td-math.mjs";
import { busways, buildLanes, laneRoad } from "../game/lanes.mjs";
import { createMemory } from "../game/memory.mjs";
import { createParked } from "../game/parked.mjs";
import { createPeople } from "../game/people.mjs";
import { createPlaces } from "../game/places.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createStanding } from "../game/standing.mjs";
import { createTaking } from "../game/taking.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { createTransit } from "../game/transit.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { dirIndex } from "../game/walker.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const FULL = !!process.env.KINO_SIM_FULL, T = 32, UNSEEN = 120000; // ms of the peace afterwards with the wrecks out of sight
const map = await loadMap(), { cols, rows } = map, kinds = cityKinds(map), cross = (c, r) => kinds[r * cols + c] === KIND.CROSS;
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8")), places = createPlaces(map, { settled });
const register = Object.keys(settled.people).map(Number), natural = kinds.slice(); // the ground without the parked cars
const parked = createParked(map.objects, VEHICLES); // nobody walks through them, as in main.js
for (const b of parked.solids) for (const k of [0, 0.5, 1]) kinds[Math.floor((b.y + k * b.h) / T) * cols + Math.floor((b.x + k * b.w) / T)] = KIND.SOLID;
const lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), signals = buildSignals(lanes, cols, rows, cross);

// blows: false: the same walk without them. queue: he goes for the cars that wait in line first. fits: does the game ask before it puts a car
// on the street?
// drives: he gets into whatever stands with nobody in it, drives about for a while, runs into things and leaves it anywhere.
function play({ junction, seed, blows = true, queue = false, drives = false, fits = true, active: ACTIVE = 5 * 60000, quiet: QUIET = 240000, dt: DT = 1000 / 60 }) {
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, seed, signals, fits: fits ? (car) => !crossing.endangers(car, citizens, clock) : null }), crossing = createCrossing({ lanes, signals, cols, rows, isCross: cross });
  const transit = createTransit({ objects: map.objects, signals, isCross: cross, vehicle: { length: 205, width: 28, kind: "heavy" } }), vehicles = traffic.cars.concat(transit.buses);
  const lit = vehicles.slice(), ground = drives ? natural.slice() : kinds, grid = drives && solidGrid(cols, rows, T, (c, r) => natural[r * cols + c] === KIND.SOLID || natural[r * cols + c] === KIND.WATER, parked.solids.slice());
  const standing = drives && createStanding({ parked, grid, kinds: ground, traffic, lists: [vehicles, lit] });
  traffic.setParked(drives ? standing.list : parked.list);
  let clock = 0, hp = 100, off = 0, target = null, busy = 0, dice = seed * 7919;
  const rnd = () => (dice = (dice * 1103515245 + 12345) % 2147483648) / 2147483648;
  const citizens = createCitizens({ cols, rows, kinds: ground, seed, mayCross: (c, r) => crossing.safe(c, r, traffic.cars, clock) });
  citizens.limit = 32;
  const time = { ms: 23 * 60000, weekdayName: () => "lunes", minuteOfDay: 0, partName: () => "", text: () => "" }, memory = createMemory({ storage: null, now: () => time.ms });
  const people = createPeople({ places, memory, clock: time, citizens, storage: null, lang: "es", tenure: settled.tenure });
  const at = signals.junctions[junction].cells[0], home = { x: at.c * T, y: at.r * T }, cam = { x: 0, y: 0, w: 0, h: 0 }, seen = {}, area = {};
  const kino = { x: home.x - 2 * T, y: home.y - 2 * T, vx: 0, vy: 0, running: false, alive: true, dir: 0 };
  const me = { x: kino.x - 4, y: kino.y - 4, w: 8, h: 8 }, driving = createDriving({ grids: [grid], cars: drives ? [lit, standing.list] : [] });
  lit.push(driving);
  const m = { taken: 0, parkedOnes: 0, gotOut: 0, stays: 0, crashes: 0, blows: 0, out: 0, back: 0, fights: 0, broken: 0, left: 0, most: 0, runOver: 0, driversHit: 0, walkersHit: 0, byNew: 0, off: 0, drowned: 0 };
  const inStreets = (id) => { let n = 0; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) n++; return n; };
  // Who is on their way over a crosswalk -> when they were let on it, -1 once somebody has troubled them; and when each car was last put on the
  // map: near the edge of the view that can be right before somebody who is crossing.
  const walkers = new Map(), born = traffic.cars.map(() => 0);
  const newborn = (p) => traffic.cars.some((c, i) => c.placed && Math.hypot(c.x - p.x, c.y - p.y) < 60 && born[i] > walkers.get(p.id));
  const tell = (what, p, by) => { people.tell(what, p, by); if (what === "drowned") m.drowned++; if (what !== "run_over") return; m.runOver++; if (hits.inCar(p.id) === false) m.driversHit++; else if (walkers.get(p.id) >= 0) { m[newborn(p) ? "byNew" : "walkersHit"]++; if (FULL) console.log("hit on a crosswalk", junction, seed, blows, Math.round(clock), newborn(p) ? "by a car just placed" : "", p.id, Math.round(p.x / T * 10) / 10, Math.round(p.y / T * 10) / 10, "kino", Math.round(Math.hypot(p.x - kino.x, p.y - kino.y))); } };
  const crew = createDrivers({ cars: traffic.cars, ids: register, who: people.glance, free: (id) => !inStreets(id) && !people.gone(id) && hits.inCar(id) === undefined });
  const hits = createCarhits({ traffic, vehicles, street: lit, citizens, tell, clock: time, parked: standing || parked, bill: people.repair, driverOf: crew.of });
  const fight = createFight({ citizens, tell, metal: hits, hitKino: (n) => { if (!kino.alive) return false; hp -= n; if (hp <= 0) { kino.alive = false; off = 3000; m.off++; } return true; } });
  const around = (out, margin) => { groundRect(out, cam.x, cam.y, Z_WALK, FOV, 2400 / 1080); out.x -= margin; out.y -= margin; out.w += 2 * margin; out.h += 2 * margin; };
  const look = (x, y) => { clampCamera(cam, x, y, Z_WALK, FOV, 2400 / 1080, cols * T, rows * T); around(seen, 48); around(area, 128); };
  look(kino.x, kino.y); citizens.fill(area);
  const half = Math.hypot(cam.w, cam.h) / 2, stands = traffic.cars.map(() => 0), was = traffic.cars.map(() => ({ x: 0, y: 0, px: 0, py: 0 })), wasIn = new Map();

  const taking = drives && createTaking({ driving, standing, traffic, carhits: hits, me, free: (x, y) => { const b = { x: x - 4, y: y - 4, w: 8, h: 8 }; return !boxSolid(grid, b) && !lit.some((c) => c.placed && carOverlaps(c, b)); } });
  let route = [], until = 0, last = null, ram = false; // the one he has just left; does he go for the other cars?
  // At the wheel: along the lanes, now and then straight across whatever there is; then out.
  function driver() {
    const { nodes } = lanes, near = (n) => Math.hypot((nodes[n].c + 0.5) * T - driving.x, (nodes[n].r + 0.5) * T - driving.y);
    if (!route.length || near(route[0]) > 160) route = [nodes.reduce((b, _, n) => (near(n) < near(b) ? n : b), 0)];
    while (route.length < 6) { const { next } = nodes[route.at(-1)]; if (!next.length) break; route.push(next[Math.floor(rnd() * next.length)]); }
    while (route.length > 2 && near(route[0]) < 44) route.shift();
    const q = nodes[route[Math.min(1, route.length - 1)]], prey = ram && traffic.cars.find((c) => c.placed && Math.hypot(c.x - driving.x, c.y - driving.y) < 260), to = prey || { x: (q.c + 0.5) * T, y: (q.r + 0.5) * T };
    const dx = to.x - driving.x, dy = to.y - driving.y, d = Math.hypot(dx, dy) || 1;
    if (clock > until) taking.press();
    driving.update(DT, dx / d, dy / d, 1);
    for (let k = 0; k < driving.crashes.count; k++) { const c = driving.crashes[k]; m.crashes++; if (!c.car.line && !c.car.empty) c.car.speed = 0; hits.crash(c.car, c.blow, c.x, c.y); hits.crash(driving, c.blow, c.x, c.y); }
    if (driving.hit) hits.crash(driving, driving.hit * 0.7, driving.x, driving.y);
    me.x = driving.x - 4; me.y = driving.y - 4;
  }
  function takes() {
    me.x = driving.on ? me.x : kino.x - 4; me.y = driving.on ? me.y : kino.y - 4;
    const parkedOne = taking.can?.parked, e = taking.update(DT, kino.alive && !fight.foe && !fight.busy, 0);
    if (e === "in") { m.taken++; if (parkedOne) m.parkedOnes++; until = clock + 4000 + rnd() * 16000; route = []; ram = rnd() < 0.6; }
    if (e === "out") { m.gotOut++; last = standing.list.at(-1).uid; }
    if (e === "stays") { m.stays++; until = clock + 1500; }
    if (taking.can && !taking.busy && !driving.on && (taking.can.uid !== last || rnd() < 0.002)) taking.press();
    if (driving.on) driver(); else if (taking.busy) moveBox(me, taking.dx * 60 * DT / 1000, taking.dy * 60 * DT / 1000, grid);
    kino.x = me.x + 4; kino.y = me.y + 4;
    return driving.on || taking.busy;
  }
  const nowhere = { x: -1e6, y: -1e6, w: 0, h: 0 };
  function bot() {
    if (off > 0) { if ((off -= DT) <= 0) { kino.alive = true; hp = 100; kino.x = home.x + (rnd() - 0.5) * 300; kino.y = home.y + (rnd() - 0.5) * 300; target = null; } return; }
    busy -= DT;
    if (busy <= 0) { // the next one: near him, at random or first in line; now and then he walks off for a while
      target = null;
      const near = (drives && rnd() < 0.5 ? standing.list : traffic.cars).filter((c) => c.placed && Math.hypot(c.x - kino.x, c.y - kino.y) < (drives ? 900 : 420) && (!queue || c.speed < 5)).sort((a, b) => Math.hypot(a.x - kino.x, a.y - kino.y) - Math.hypot(b.x - kino.x, b.y - kino.y));
      busy = 1500 + rnd() * 9000;
      if (near.length && (queue || rnd() < 0.7)) target = near[Math.floor(rnd() * Math.min(near.length, 4))];
    }
    const side = target && ((kino.x - target.x) * -target.hy + (kino.y - target.y) * target.hx >= 0 ? 1 : -1);
    const goal = target?.placed ? { x: target.x - side * target.hy * (target.vehicle.width / 2 + 7), y: target.y + side * target.hx * (target.vehicle.width / 2 + 7) } : home;
    const dx = goal.x - kino.x, dy = goal.y - kino.y, d = Math.hypot(dx, dy), step = Math.min(d, 130 * DT / 1000);
    if (d > 3 && !fight.busy) { kino.x += dx / d * step; kino.y += dy / d * step; kino.vx = dx / d * 130; kino.vy = dy / d * 130; kino.dir = dirIndex(dx, dy); return; }
    kino.vx = kino.vy = 0;
    if (!target?.placed) return;
    if (!fight.foe && !fight.busy) kino.dir = dirIndex(target.x - kino.x, target.y - kino.y);
    if (blows && !fight.busy) { fight.punch(); m.blows++; }
  }

  while (clock < ACTIVE + QUIET) {
    clock += DT; time.ms += DT;
    const active = clock < ACTIVE;
    if (clock > ACTIVE + QUIET - UNSEEN && m.waiting === undefined) { // two minutes after he left
      m.waiting = traffic.cars.filter((c) => c.placed && c.halted && hits.inCar(hits.driver(c)) !== undefined).length; // still to be fetched
      m.wrecks = traffic.cars.filter((c) => c.placed && c.halted).length;
      m.behind = Math.max(...traffic.cars.map((c, i) => (c.placed && !c.halted ? stands[i] : 0)));
    }
    if (drives && (active || driving.on)) { // at the end he gets out first
      if (!active && clock < until) until = clock;
      kino.vx = kino.vy = 0;
      if (!takes() && active) bot();
      kino.wheel = driving.on;
    } else if (active) bot();
    kino.alive = active && !(off > 0) && !driving.on; // and then he is gone
    if (active || driving.on) look(kino.x, kino.y);
    if (drives) standing.update(DT);
    if (drives) standing.tidy((t) => clock < ACTIVE + QUIET - UNSEEN && t.x > seen.x - 64 && t.x < seen.x + seen.w + 64 && t.y > seen.y - 64 && t.y < seen.y + seen.h + 64, 0, DT);
    traffic.setObstacle(driving.on ? { x: driving.x - 20, y: driving.y - 20, w: 40, h: 40 } : kino.alive ? { x: kino.x - 4, y: kino.y - 4, w: 8, h: 8 } : null);
    traffic.update(DT, cam.x, cam.y, keepRadius(half), placeRadius(half), clock); transit.update(DT, clock, 12);
    traffic.cars.forEach((c, i) => { if (!c.placed || Math.hypot(c.x - was[i].px, c.y - was[i].py) > 30) born[i] = clock; was[i].px = c.x; was[i].py = c.y; });
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i), on = cross(Math.floor(p.x / T), Math.floor(p.y / T)), calm = !citizens.held(p) && !(p.scared > 0) && p.pose === 0 && !(p.after > 0);
      if (!on && !(p.move === 1 && cross(Math.floor(p.tx / T), Math.floor(p.ty / T)))) walkers.delete(p.id);
      else walkers.set(p.id, calm ? walkers.get(p.id) ?? (ground[Math.floor(p.y / T) * cols + Math.floor(p.x / T)] === KIND.WALK ? clock : -1) : -1); // not from the pavement: thrown into the street in a fight
    }
    citizens.update(DT, kino, area, seen);
    crew.update();
    hits.update(DT, kino, clock > ACTIVE + QUIET - UNSEEN ? nowhere : seen, fight); // the camera stays, so the cars that waited are the same ones
    fight.update(DT, kino, vehicles);
    for (let i = 0; i < hits.count; i++) if (hits.events[i].type === "breakdown") m.broken++;
    if (fight.foe && hits.inCar(fight.foe.id) === false) m.fights++;

    const ids = Array.from({ length: citizens.count }, (_, i) => citizens.at(i).id), say = `at ${Math.round(clock)} ms`;
    assert.equal(new Set(ids).size, ids.length, `somebody is there twice ${say}`);
    if (drives) {
      const uids = [...traffic.cars.filter((c) => c.placed), ...standing.list, ...(driving.on ? [driving] : [])].map((c) => c.uid);
      assert.equal(new Set(uids).size, uids.length, `a vehicle is there twice ${say}`);
      assert.ok(standing.list.filter((t) => !t.parked).every((t) => vehicles.includes(t) && lit.includes(t)));
    }
    const drivers = new Set();
    let stopped = 0;
    traffic.cars.forEach((car, i) => {
      if (car.halted || car.halting) stopped++;
      const id = hits.driver(car), state = id < 0 ? undefined : hits.inCar(id), open = hits.look(car).door;
      if (id >= 0) {
        assert.ok(!drivers.has(id), `${id} drives two cars ${say}`); drivers.add(id);
        if (state === true) assert.ok(!ids.includes(id), `${id} is in the car and in the street ${say}`);
        if (state === false) { assert.ok(ids.includes(id), `${id} is nowhere ${say}`); assert.ok(open && car.halted, `the car of ${id} did not wait ${say}`); }
        const before = wasIn.get(id);
        if (before === true && state === false) m.out++;
        if (before === false && state === true) m.back++;
        if (before === false && state === undefined) m.left++;
        wasIn.set(id, state);
      }
      // Whoever drives on has somebody in it.
      if (!car.halted) assert.ok(!open, `it drives with its door open ${say}`);
      const p = was[i];
      if (!car.placed || Math.hypot(car.x - p.x, car.y - p.y) > 16) { stands[i] = 0; p.x = car.x; p.y = car.y; } else { stands[i] += DT; }
    });
    m.most = Math.max(m.most, stopped);
  }
  m.longest = Math.max(...traffic.cars.map((c, i) => (c.placed ? stands[i] : 0)));
  m.standing = drives ? standing.list.filter((t) => !t.parked).length : 0;
  m.halted = traffic.cars.filter((c) => c.placed && (c.halted || c.halting)).length;
  m.outside = traffic.cars.filter((c) => hits.inCar(hits.driver(c)) === false).length;
  return { ...m, red: traffic.stats.redEntries, breaker: traffic.stats.breakerFires };
}

const busyOnes = signals.junctions.map((j, i) => i).filter((i) => signals.junctions[i].approaches.length === 4), pick = (k) => busyOnes[Math.floor(k * busyOnes.length)];
const CYCLE = Math.max(...signals.junctions.map((j) => j.cycle));
const all = { out: 0, back: 0, fights: 0, broken: 0 };
for (const [name, options] of [
  ["from car to car", { junction: pick(0.1), seed: 1 }], ["from car to car, elsewhere", { junction: pick(0.45), seed: 2 }], ["a third place", { junction: pick(0.8), seed: 3 }],
  ["mashing on a queue", { junction: pick(0.3), seed: 4, queue: true }], ["another queue", { junction: pick(0.6), seed: 5, queue: true }],
]) test(`real city, ${name}: nobody twice, every driver who is out has a car waiting, and the streets flow again`, () => {
  const m = play(options);
  if (FULL) console.log(name, JSON.stringify(m), "\n  without blows", JSON.stringify(play({ ...options, blows: false })));
  for (const k of Object.keys(all)) all[k] += m[k];
  assert.ok(m.blows > 50 && m.out > 0, `${m.blows} blows, ${m.out} got out`);
  assert.ok(m.most <= 4, `${m.most} stopped at once`);
  assert.equal(m.waiting, 0, "a car still waits for its driver");
  assert.deepEqual([m.halted, m.outside], [0, 0], "once nobody looks there is no car left stopped");
  for (const [ms, what] of [[m.behind, "with his wrecks in view"], [m.longest, "after them"]]) assert.ok(ms < CYCLE + 40000, `a car has stood for ${Math.round(ms / 1000)} s ${what}`);
  assert.deepEqual([m.walkersHit, m.byNew], [0, 0], "somebody let across a crosswalk was hit");
  assert.deepEqual([m.red, m.breaker], [0, 0]);
});
for (const [name, options] of [["the Centro", { junction: pick(0.45), seed: 11 }], ["the suburb", { junction: pick(0.1), seed: 14 }], ["by the avenue", { junction: pick(0.7), seed: 13 }]]) test(`real city, he steals and drives, ${name}: no vehicle twice or lost, nobody twice, and the streets flow again`, () => {
  const m = play({ ...options, drives: true });
  if (FULL) console.log("drives,", name, JSON.stringify(m));
  assert.ok(m.taken >= 4 && m.taken - m.gotOut === 0 && m.crashes > 3, `${m.taken} taken, ${m.gotOut} left, ${m.crashes} crashes`);
  assert.ok(m.most <= 4 && m.standing <= 6);
  assert.deepEqual([m.halted, m.outside], [0, 0]);
  // With what he left in view, and after that. Queued behind his wrecks a seed now and then waits a little over two minutes (124 and 132 s
  // seen, with either register of people), so that one has more room.
  for (const [ms, most] of [[m.behind, 150000], [m.longest, 120000]]) assert.ok(ms < most, `a car has stood for ${Math.round(ms / 1000)} s`);
  assert.deepEqual([m.red, m.breaker], [0, 0]);
});
test("... and there were enough of them", () => assert.ok(all.out >= 30 && all.back >= 10 && all.fights > 0, JSON.stringify(all)));

test("an hour of walking about, no blows: nobody who was let across a crosswalk is hit by a car that was put on the street after that", () => {
  const sum = { runOver: 0, byNew: 0, walkersHit: 0 };
  for (let k = 0; k < 10; k++) {
    const m = play({ junction: pick(k / 10 + 0.05), seed: 20 + k, blows: false, active: 6 * 60000, quiet: 0, dt: 1000 / 30 });
    for (const w of Object.keys(sum)) sum[w] += m[w];
  }
  if (FULL) console.log("an hour of walking", JSON.stringify(sum));
  assert.deepEqual([sum.byNew, sum.walkersHit], [0, 0]);
});
