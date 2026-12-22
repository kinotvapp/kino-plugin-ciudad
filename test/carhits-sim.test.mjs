// Long runs on the real city with its lights, crosswalks and people: Kino goes from car to car and mashes the button, walks off, is switched
// off and comes back. Nobody is in two places, whoever is out has their car waiting with its door open, no car waits for somebody who never comes, four cars stopped at most, nobody let
// across a crosswalk is hit, and once he leaves them alone the streets flow again. KINO_SIM_FULL=1 prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOV, Z_WALK, keepRadius, placeRadius } from "../game/camera.mjs";
import { createCarhits, driverFor } from "../game/carhits.mjs";
import { KIND, cityKinds, createCitizens } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { createFight } from "../game/fight.mjs";
import { clampCamera, groundRect } from "../game/kit/td-math.mjs";
import { buildLanes, laneRoad } from "../game/lanes.mjs";
import { createMemory } from "../game/memory.mjs";
import { createPeople } from "../game/people.mjs";
import { createPlaces } from "../game/places.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { dirIndex } from "../game/walker.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const FULL = !!process.env.KINO_SIM_FULL, T = 32, DT = 1000 / 60, ACTIVE = 5 * 60000, QUIET = 240000, UNSEEN = 120000; // ms he goes on for, of peace afterwards, and of those with the wrecks out of sight
const map = await loadMap(), { cols, rows } = map, kinds = cityKinds(map), cross = (c, r) => kinds[r * cols + c] === KIND.CROSS;
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8")), places = createPlaces(map, { settled });
const register = Object.keys(settled.people).map(Number);
const lanes = buildLanes(cols, rows, laneRoad(map)), signals = buildSignals(lanes, cols, rows, cross);

// blows: false: the same walk without them. queue: he goes for the cars that wait in line first.
function play({ junction, seed, blows = true, queue = false }) {
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, seed, signals }), crossing = createCrossing({ lanes, signals, cols, rows, isCross: cross });
  let clock = 0, hp = 100, off = 0, target = null, busy = 0, dice = seed * 7919;
  const rnd = () => (dice = (dice * 1103515245 + 12345) % 2147483648) / 2147483648;
  const citizens = createCitizens({ cols, rows, kinds, seed, mayCross: (c, r) => crossing.safe(c, r, traffic.cars, clock) });
  citizens.limit = 32;
  const time = { ms: 23 * 60000, weekdayName: () => "lunes", minuteOfDay: 0, partName: () => "", text: () => "" }, memory = createMemory({ storage: null, now: () => time.ms });
  const people = createPeople({ places, memory, clock: time, citizens, storage: null, lang: "es", tenure: settled.tenure });
  const at = signals.junctions[junction].cells[0], home = { x: at.c * T, y: at.r * T }, cam = { x: 0, y: 0, w: 0, h: 0 }, seen = {}, area = {};
  const kino = { x: home.x - 2 * T, y: home.y - 2 * T, vx: 0, vy: 0, running: false, alive: true, dir: 0 };
  const m = { blows: 0, out: 0, back: 0, fights: 0, broken: 0, left: 0, most: 0, runOver: 0, driversHit: 0, walkersHit: 0, byNew: 0, off: 0, drowned: 0 };
  const inStreets = (id) => { let n = 0; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) n++; return n; };
  // Who is on their way over a crosswalk -> when they were let on it, -1 once somebody has troubled them; and when each car was last put on the
  // map: near the edge of the view that can be right before somebody who is crossing.
  const walkers = new Map(), born = traffic.cars.map(() => 0);
  const newborn = (p) => traffic.cars.some((c, i) => c.placed && Math.hypot(c.x - p.x, c.y - p.y) < 60 && born[i] > walkers.get(p.id));
  const tell = (what, p, by) => { people.tell(what, p, by); if (what === "drowned") m.drowned++; if (what !== "run_over") return; m.runOver++; if (hits.inCar(p.id) === false) m.driversHit++; else if (walkers.get(p.id) >= 0) { m[newborn(p) ? "byNew" : "walkersHit"]++; if (FULL) console.log("hit on a crosswalk", junction, seed, blows, Math.round(clock), newborn(p) ? "by a car just placed" : "", p.id, Math.round(p.x / T * 10) / 10, Math.round(p.y / T * 10) / 10, "kino", Math.round(Math.hypot(p.x - kino.x, p.y - kino.y))); } };
  const hits = createCarhits({ traffic, citizens, tell, bill: people.repair, driverOf: (car) => driverFor(car, traffic.cars.indexOf(car), { ids: register, who: people.who, free: (id) => !inStreets(id) && !people.gone(id) && hits.inCar(id) === undefined }) });
  const fight = createFight({ citizens, tell, metal: hits, hitKino: (n) => { if (!kino.alive) return false; hp -= n; if (hp <= 0) { kino.alive = false; off = 3000; m.off++; } return true; } });
  const around = (out, margin) => { groundRect(out, cam.x, cam.y, Z_WALK, FOV, 2400 / 1080); out.x -= margin; out.y -= margin; out.w += 2 * margin; out.h += 2 * margin; };
  const look = (x, y) => { clampCamera(cam, x, y, Z_WALK, FOV, 2400 / 1080, cols * T, rows * T); around(seen, 48); around(area, 128); };
  look(kino.x, kino.y); citizens.fill(area);
  const half = Math.hypot(cam.w, cam.h) / 2, stands = traffic.cars.map(() => 0), was = traffic.cars.map(() => ({ x: 0, y: 0, px: 0, py: 0 })), wasIn = new Map();

  const nowhere = { x: -1e6, y: -1e6, w: 0, h: 0 };
  function bot() {
    if (off > 0) { if ((off -= DT) <= 0) { kino.alive = true; hp = 100; kino.x = home.x + (rnd() - 0.5) * 300; kino.y = home.y + (rnd() - 0.5) * 300; target = null; } return; }
    busy -= DT;
    if (busy <= 0) { // the next one: near him, at random or first in line; now and then he walks off for a while
      target = null;
      const near = traffic.cars.filter((c) => c.placed && Math.hypot(c.x - kino.x, c.y - kino.y) < 420 && (!queue || c.speed < 5)).sort((a, b) => Math.hypot(a.x - kino.x, a.y - kino.y) - Math.hypot(b.x - kino.x, b.y - kino.y));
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
    if (active) bot();
    else kino.alive = false; // he is gone
    if (active) look(kino.x, kino.y);
    traffic.setObstacle(kino.alive ? { x: kino.x - 4, y: kino.y - 4, w: 8, h: 8 } : null);
    traffic.update(DT, cam.x, cam.y, keepRadius(half), placeRadius(half), clock);
    traffic.cars.forEach((c, i) => { if (!c.placed || Math.hypot(c.x - was[i].px, c.y - was[i].py) > 30) born[i] = clock; was[i].px = c.x; was[i].py = c.y; });
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i), calm = !citizens.held(p) && !(p.scared > 0) && p.pose === 0 && !(p.after > 0);
      if (!cross(Math.floor(p.x / T), Math.floor(p.y / T)) && !(p.move === 1 && cross(Math.floor(p.tx / T), Math.floor(p.ty / T)))) walkers.delete(p.id);
      else walkers.set(p.id, calm ? walkers.get(p.id) ?? clock : -1);
    }
    citizens.update(DT, kino, area, seen);
    hits.update(DT, kino, clock > ACTIVE + QUIET - UNSEEN ? nowhere : seen, fight); // the camera stays, so the cars that waited are the same ones
    fight.update(DT, kino, traffic.cars);
    for (let i = 0; i < hits.count; i++) if (hits.events[i].type === "breakdown") m.broken++;
    if (fight.foe && hits.inCar(fight.foe.id) === false) m.fights++;

    const ids = Array.from({ length: citizens.count }, (_, i) => citizens.at(i).id), say = `at ${Math.round(clock)} ms`;
    assert.equal(new Set(ids).size, ids.length, `somebody is there twice ${say}`);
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
  assert.ok(m.longest < CYCLE + 30000, `a car has stood for ${Math.round(m.longest / 1000)} s`);
  assert.equal(m.walkersHit, 0, "somebody let across a crosswalk was hit");
  assert.deepEqual([m.red, m.breaker], [0, 0]);
});
test("... and there were enough of them", () => assert.ok(all.out >= 30 && all.back >= 10 && all.fights > 0, JSON.stringify(all)));
