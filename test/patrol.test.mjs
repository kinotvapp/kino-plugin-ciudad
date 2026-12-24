// The patrol cars (patrol.mjs) with police.mjs on the real map's streets, among its traffic, its buses and its people, after a driver who stops, one
// who flees and one who goes on foot. KINO_SIM_FULL=1 prints the numbers and takes more starts.
import test from "node:test";
import assert from "node:assert/strict";
import { KIND, createCitizens, hash } from "../game/citizens.mjs";
import { solidGrid } from "../game/collide.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { createDriving } from "../game/driving.mjs";
import { createClear, createEmergency } from "../game/emergency.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { createBusway } from "../game/busway.mjs";
import { buildLanes, busways, laneRoad, DIR } from "../game/lanes.mjs";
import { createMoney } from "../game/money.mjs";
import { createParked } from "../game/parked.mjs";
import { createPatrol, PATROLS, WAIT } from "../game/patrol.mjs";
import { createPolice } from "../game/police.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { PATROL, VEHICLES } from "../game/vehicles.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";
import { realTransit } from "./kerb.mjs";

const T = 32, STEP = 1000 / 30, FULL = !!process.env.KINO_SIM_FULL, map = await loadMap(), { cols, rows } = map, kinds = walkKindsOf(map), lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
const isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, parked = createParked(map.objects, VEHICLES).list;
const built = new Uint8Array(cols * rows);
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) built[r * cols + c] = map.tileAt("buildings", c, r) ? 1 : 0;
const see = (a, b) => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16);
  for (let i = 1; i < n; i++) if (built[Math.floor((a.y + (b.y - a.y) * i / n) / T) * cols + Math.floor((a.x + (b.x - a.x) * i / n) / T)]) return false;
  return true;
};
const solids = createParked(map.objects, VEHICLES).solids, grid = solidGrid(cols, rows, T, (c, r) => kinds[r * cols + c] === KIND.SOLID, solids);
const signalsAt = (seed) => buildSignals(lanes, cols, rows, isCross, { seed });
const inJ = new Set(signalsAt(1).junctions.flatMap((J) => J.cells.map(({ c, r }) => r * cols + c)));
// Where to start: lane cells in the city, well away from its edges, not on an avenue.
const starts = lanes.nodes.filter((n) => !n.wide && !n.oneWay && n.next.length === 1 && n.prev.length === 1 && n.c > 30 && n.c < cols - 30 && n.r > 30 && n.r < rows - 30 && !inJ.has(n.r * cols + n.c));
const startOf = (k) => starts[hash(11, k, 3) % starts.length];
const OFFICERS = [1, 2, 3, 4, 5, 6];
const vehicle = VEHICLES.find((v) => v.id === "sedan-red");

function city(k, { stars = 2, how = "stops" } = {}) {
  const n = startOf(k), at = { x: (n.c + 0.5) * T, y: (n.r + 0.5) * T }, seed = k + 1;
  const signals = signalsAt(seed), transit = realTransit(map), crossing = createCrossing({ lanes, signals, cols, rows, isCross });
  for (const l of transit.lines) for (const leg of l.legs) for (const gate of leg.gates) gate.J = signals.junctions.find((J) => J.cells[0].c === gate.J.cells[0].c && J.cells[0].r === gate.J.cells[0].r);
  const view = { x: 0, y: 0, w: 844, h: 434 }, area = { x: 0, y: 0, w: 1100, h: 690 }, kino = { x: at.x, y: at.y, vx: 0, vy: 0, running: false, alive: true, dir: 0 };
  const look = () => { view.x = kino.x - 422; view.y = kino.y - 217; area.x = view.x - 128; area.y = view.y - 128; };
  look();
  const g = { t: 100000 + seed * 7919, kino, view, signals, bad: { hit: 0, bus: 0, overlap: 0, popped: 0 }, sirens: new Set(), bumps: 0, least: Infinity, jam: 0, caughtAt: 0 };
  const citizens = createCitizens({ cols, rows, kinds, seed, max: 40, mayCross: (c, r) => crossing.safe(c, r, traffic.cars, g.t) });
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count: 20, seed, signals, extra: [PATROL, PATROL, PATROL], fits: (car) => !transit.hits(car) && !crossing.endangers(car, citizens, g.t), walkers: () => crossing });
  traffic.setParked(parked);
  const clear = createClear({ lanes, signals, isCross, people: citizens, buses: transit.buses }), emergency = createEmergency({ traffic, lanes, signals, isCross, clear });
  const driving = createDriving({ grids: [grid], cars: [traffic.cars, transit.buses] });
  driving.enter(vehicle, at.x, at.y, n.dir * Math.PI / 2, 1e9);
  const clock = { ms: 9 * 60000 }, money = createMoney({ storage: { get: async () => null, set: async () => {} }, now: () => clock.ms, start: 200000, person: (id) => ({ id, lives: { stratum: 3 }, job: {} }) });
  const busway = createBusway({ lines: transit.lines, width: 28 });
  let patrol = null;
  const police = createPolice({ officers: () => OFFICERS.map((id, i) => ({ id, x: at.x + 2000, y: at.y + 40 * i, partner: OFFICERS[i ^ 1] })), citizens, see, seed, money, station: at, patrolSees: (q) => patrol.sees(q), summon: () => !!g.walkers });
  patrol = createPatrol({ cars: traffic.cars, vehicle: PATROL, emergency, traffic, police, citizens, see, grids: [grid], others: [transit.buses], siren: { set: (id) => g.sirens.add(id), stop: (id) => g.sirens.delete(id) }, bump: () => g.bumps++, tile: T });
  const env = { kino: { x: 0, y: 0, alive: true, hurt: false, car: false, rolling: false, hidden: false, spotted: false, patrolled: false, expected: false }, clock, view, area, cars: traffic.cars };
  const chased = { kino: { x: 0, y: 0, alive: true, hidden: false, car: null }, view };
  Object.assign(g, { traffic, emergency, police, patrol, driving, citizens, env, units: patrol.units, forget: (car) => was.delete(car) });
  // The driver who flees: along the lanes, taking at each fork the way that leads further from the patrols.
  let goal = -1, turns = 0;
  const flee = () => {
    const near = () => {
      const car = g.units.find((u) => u.car.placed)?.car;
      return car ?? { x: kino.x - driving.hx * 100, y: kino.y - driving.hy * 100 };
    };
    const off = (i) => Math.hypot((lanes.nodes[i].c + 0.5) * T - driving.x, (lanes.nodes[i].r + 0.5) * T - driving.y);
    if (goal < 0 || off(goal) > 6 * T) goal = lanes.nodes.reduce((a, m, i) => (DIR[m.dir][0] * driving.hx + DIR[m.dir][1] * driving.hy > 0.5 && (a < 0 || off(i) < off(a)) ? i : a), -1);
    while (off(goal) < 2 * T) {
      const next = lanes.nodes[goal].next;
      if (next.length === 1) { goal = next[0]; continue; }
      // a few cells on along each way
      const end = (i) => { for (let s = 0; s < 6; s++) i = lanes.nodes[i].next.find((m) => lanes.nodes[m].dir === lanes.nodes[i].dir) ?? lanes.nodes[i].next[0]; const p = near(); return Math.hypot((lanes.nodes[i].c + 0.5) * T - p.x, (lanes.nodes[i].r + 0.5) * T - p.y) + hash(seed, ++turns, i) % 200; };
      goal = next.reduce((a, b) => (end(b) > end(a) ? b : a));
    }
    const m = lanes.nodes[goal], dx = (m.c + 0.5) * T - driving.x, dy = (m.r + 0.5) * T - driving.y, d = Math.hypot(dx, dy);
    return [dx / d, dy / d];
  };
  const stuck = [0, 0, 0], was = new Map(), box = { x: 0, y: 0, w: 8, h: 8 };
  g.step = (ms = STEP) => { for (const end = g.t + ms - 1e-6; g.t < end;) {
    g.t += STEP; clock.ms += STEP;
    busway.update(driving.on ? driving : null, [], traffic.cars);
    transit.update(STEP, g.t, 12, busway.list); crossing.watch(citizens, null, STEP);
    traffic.setObstacle(driving.on ? { x: driving.x - 16, y: driving.y - 16, w: 32, h: 32 } : null);
    traffic.update(STEP, kino.x, kino.y, 1000, 520, g.t);
    emergency.update(STEP, g.t, view);
    if (driving.on) {
      const [dx, dy] = how !== "stops" && police.state !== "caught" ? flee() : [0, 0];
      driving.update(STEP, dx, dy, dx || dy ? (how === "crawls" ? 0.35 : 1) : 0);
      kino.x = driving.x; kino.y = driving.y;
    }
    look();
    citizens.update(STEP, kino, area, view);
    const k = env.kino, c = chased.kino;
    k.x = c.x = kino.x; k.y = c.y = kino.y; k.alive = c.alive = kino.alive; c.hidden = k.hidden;
    k.car = driving.on; k.rolling = driving.on && Math.abs(driving.speed) > 25; k.spotted = patrol.spotted; k.patrolled = patrol.patrolled; k.expected = patrol.expected;
    c.car = driving.on ? driving : null;
    police.update(STEP, env);
    patrol.update(STEP, chased);
    // every police car there is: put on the street in the picture, gone from it, or jumping about in it
    for (const car of traffic.cars) {
      if (car.vehicle !== PATROL && car.vehicle.id !== "police") continue;
      const o = was.get(car), seen = (q) => Math.abs(q.x - kino.x) < 390 && Math.abs(q.y - kino.y) < 190;
      if (o !== undefined && kino.alive && (!!o !== car.placed ? seen(o || car) : car.placed && seen(car) && Math.hypot(o.x - car.x, o.y - car.y) > 30)) { g.bad.popped++; g.gone = `${car.vehicle.id} ${JSON.stringify(o)} -> ${car.placed ? `${car.x | 0},${car.y | 0}` : "off"} him ${kino.x | 0},${kino.y | 0} reserved ${car.reserved}`; }
      was.set(car, car.placed ? { x: car.x, y: car.y } : null);
    }
    g.units.forEach((u, i) => {
      const { car } = u;
      if (!car.placed) { stuck[i] = 0; return; }
      const d = Math.hypot(car.x - kino.x, car.y - kino.y);
      g.least = Math.min(g.least, d);
      stuck[i] = car.speed < 5 && d > 10 * T && g.emergency.state(car) === "coming" && police.state === "chase" ? stuck[i] + STEP : 0;
      g.jam = Math.max(g.jam, stuck[i]);
      if (car.speed > 30) {
        for (let j = 0; j < citizens.count; j++) { const p = citizens.at(j); box.x = p.x - 4; box.y = p.y - 4; if (p.by !== "police" && citizens.inStreet(p) && carOverlaps(car, box)) { g.bad.hit++; if (FULL) console.log("  hit", u.mode, g.emergency.state(car), Math.round(car.speed), p.move, p.pose); } }
        if (transit.hits(car)) { g.bad.bus++; if (FULL) (g.hits ??= new Set()).add(`${u.mode} ${g.emergency.state(car)} ${Math.round(car.speed)} at ${car.x / T | 0},${car.y / T | 0}`); }
      }
    });
  } };
  citizens.fill(area); g.step(5000);
  g.alarm = () => police.alarm(stars, kino);
  return g;
}
const until = (g, ms, done) => { const from = g.t; while (!done() && g.t < from + ms) g.step(); return done() ? (g.t - from) / 1000 : Infinity; };

// So many chases of one kind; what came of them.
function chases(n, stars, how) {
  const out = { caught: 0, away: 0, still: 0, reached: 0, seen: 0, times: [], jam: 0, bumps: 0, bad: { hit: 0, bus: 0, overlap: 0, popped: 0 }, cars: 0 };
  for (let k = 0; k < n; k++) {
    const g = city(k, { stars, how });
    g.alarm();
    let most = 0;
    const took = until(g, 100000, () => { most = Math.max(most, g.units.filter((u) => u.car.placed).length); return g.police.state === "caught" || g.police.state === "calm"; });
    if (FULL && (g.least >= 6 * T || g.jam > 5000)) console.log("  start", k, stars, how, "least", Math.round(g.least / T), "jam", g.jam / 1000, g.police.state, g.units.map((u) => u.mode + " " + g.emergency.state(u.car) + (u.car.placed ? ` ${u.car.x / T | 0},${u.car.y / T | 0}` : "")).join(" | "), "him", g.kino.x / T | 0, g.kino.y / T | 0);
    if (g.police.state === "caught") { out.caught++; out.times.push(Math.round(took)); } else if (g.police.state === "calm") out.away++; else out.still++;
    if (g.least < 6 * T) out.reached++;
    out.cars = Math.max(out.cars, most);
    out.jam = Math.max(out.jam, g.jam / 1000);
    out.bumps += g.bumps;
    if (FULL && g.hits) console.log("  bus", k, [...g.hits].slice(0, 3).join("; "), g.hits.size);
    for (const key in out.bad) out.bad[key] += g.bad[key];
  }
  out.times.sort((a, b) => a - b);
  return out;
}
const N = FULL ? 60 : 12;

test("one who stands: the patrol reaches him from out of view, two officers get out and he is had; nobody is run over", () => {
  for (const stars of [2, 5]) {
    const o = chases(N, stars, "stops");
    if (FULL) console.log("stands", stars, JSON.stringify(o));
    assert.ok(o.caught >= N * 0.75 && o.reached >= N * 0.5, JSON.stringify(o)); // the others: held up short of him, and the officers walk
    assert.ok(o.bad.hit === 0 && o.bad.bus === 0 && o.bad.popped === 0, JSON.stringify(o.bad));
    assert.ok(o.cars >= 1 && o.cars <= PATROLS[stars] + 1, `${o.cars} cars`); // one of the traffic may join as the called one still leaves
  }
});

test("one who leaves his car and stands, far from any officer, is still come for", () => {
  let caught = 0;
  for (let k = 0; k < N; k++) {
    const g = city(k, { stars: 3 });
    g.alarm();
    until(g, 20000, () => g.units.some((u) => u.car.placed));
    g.driving.leave();
    if (until(g, 90000, () => g.police.state !== "chase") < Infinity && g.police.state === "caught") caught++;
    assert.equal(g.bad.hit + g.bad.popped, 0, `${k} ${JSON.stringify(g.bad)}`);
  }
  if (FULL) console.log("foot", caught, "of", N);
  assert.ok(caught >= N * 0.7, `${caught} of ${N}`);
});

test("one who flees can get away at two stars; at five he is had far more often", () => {
  const two = chases(N, 2, "flees"), five = chases(N, 5, "flees");
  if (FULL) console.log("flees 2", JSON.stringify(two), "\nflees 5", JSON.stringify(five));
  assert.ok(two.away >= N * 0.4, JSON.stringify(two));
  assert.ok(two.caught + two.away + two.still === N && five.reached >= N * 0.7, JSON.stringify(five));
  assert.ok(five.caught >= two.caught, `${five.caught} < ${two.caught}`);
  for (const o of [two, five]) assert.ok(o.bad.hit === 0 && o.bad.popped === 0 && o.jam < 60, JSON.stringify(o)); // s a patrol far from him may wait in a queue
});

test("at five stars one who dawdles is bumped", () => {
  const o = chases(N, 5, "crawls");
  if (FULL) console.log("crawls 5", JSON.stringify(o));
  assert.ok(o.bumps > 0 && o.bad.hit === 0 && o.bad.popped === 0, JSON.stringify(o));
});

// Each of these from a chase with a patrol beside him, loose from its lane if it can be.
function upTo(stars = 3) {
  for (let k = 0; k < 40; k++) {
    const g = city(k, { stars, how: "stops" });
    g.alarm();
    if (until(g, 60000, () => g.units.some((u) => u.mode === "loose")) < Infinity) return g;
  }
  assert.fail("never off the lane");
}

test("off the lane it is an obstacle to the traffic, and back on it when the chase ends, never gone before his eyes", () => {
  const g = upTo(), u = g.units.find((x) => x.mode === "loose");
  assert.ok(u.car.loose && u.car.placed && g.sirens.has(u.id));
  g.police.restore(0);
  g.police.update(0, { ...g.env, kino: { ...g.env.kino, alive: false } });
  assert.equal(g.police.state, "calm");
  assert.ok(until(g, 90000, () => g.units.every((x) => x.mode === "off" && !x.car.placed)) < 90, g.units.map((x) => x.mode).join());
  assert.deepEqual([g.sirens.size, g.bad.popped], [0, 0]);
});

test("he faints, and wakes far away: they let him go, the patrols drive off, the officers are free, and nothing starts again there", () => {
  const g = upTo(5);
  until(g, 15000, () => g.police.crew.length > 0);
  g.kino.alive = false; // health.phase off
  g.driving.leave();
  g.step(1100);
  assert.equal(g.police.state, "calm");
  assert.ok(g.units.every((u) => !u.car.siren));
  assert.equal(g.sirens.size, 0);
  for (let i = 0; i < g.citizens.count; i++) assert.notEqual(g.citizens.at(i).by, "police");
  Object.assign(g.kino, { x: g.kino.x > cols * T / 2 ? 1200 : cols * T - 1200, y: g.kino.y > rows * T / 2 ? 1200 : rows * T - 1200, alive: true });
  g.step(3000);
  assert.ok(g.units.every((u) => u.mode === "off" && !u.car.placed), g.units.map((u) => u.mode).join());
  g.step(60000);
  assert.deepEqual([g.police.state, g.sirens.size, g.units.filter((u) => u.car.placed).length], ["calm", 0, 0]);
});

test("on the TransmiKino nobody of them sees him: the chase ends and the patrols leave", () => {
  const g = upTo(3);
  g.env.kino.hidden = true;
  g.driving.leave();
  assert.ok(until(g, 30000, () => g.police.state === "calm") < 30);
  assert.ok(until(g, 90000, () => g.units.every((u) => !u.car.siren)) < 90);
});

test("no patrol is called at one star, nor at once", () => {
  const g = city(1, { stars: 2 });
  g.alarm();
  g.step(WAIT[2] - 500);
  assert.ok(g.units.every((u) => !u.car.placed));
  const one = city(2, { stars: 1 });
  one.alarm();
  one.step(20000);
  assert.ok(one.units.every((u) => !u.car.placed));
});

// Calm and wanted, on foot or stopped on the pavement by a lane, and a police car of the ordinary traffic coming down it.
function passed(k, { stars = 5, how = "foot", back = 4 } = {}) {
  const g = city(k, { stars, how: "stops" }), { traffic, driving, kino } = g, n = lanes.nodes.indexOf(startOf(k)), [hx, hy] = DIR[lanes.nodes[n].dir];
  // to the right of its lane, on the pavement if there is one
  let side = 1;
  while (side < 3 && kinds[Math.floor(kino.y / T + hx * side) * cols + Math.floor(kino.x / T - hy * side)] !== KIND.WALK) side++;
  const at = { x: kino.x - hy * side * T, y: kino.y + hx * side * T };
  if (how === "foot") driving.leave();
  else driving.enter(vehicle, at.x, at.y, lanes.nodes[n].dir * Math.PI / 2, 1e9);
  Object.assign(kino, at);
  let from = n;
  for (let q = 0; q < back && lanes.nodes[from].prev.length === 1; q++) from = lanes.nodes[from].prev[0];
  const i = Math.max(0, traffic.cars.findIndex((c) => !c.reserved && c.vehicle.id === "police")), m = lanes.nodes[from], [to] = m.next;
  traffic.cars[i].vehicle = VEHICLES.find((v) => v.id === "police");
  traffic.put(i, (m.c + 0.5) * T, (m.r + 0.5) * T, from, to, lanes.nodes[to].next[0]);
  g.forget(traffic.cars[i]); // put there by the test
  g.police.restore(stars);
  return Object.assign(g, { beat: traffic.cars[i] });
}
const officers = (g) => g.police.crew.filter((m) => Math.hypot(m.p.x - g.beat.x, m.p.y - g.beat.y) < 3 * T);
// What becomes of so many of those.
function known(n, o) {
  const out = { places: 0, chase: 0, out: [], caught: [], bad: { hit: 0, bus: 0, overlap: 0, popped: 0 } };
  for (let k = 0; k < n; k++) {
    const g = passed(k, o);
    out.places++;
    const trace = [];
    const t = until(g, 6000, () => { if (FULL && Math.round(g.t / STEP) % 15 === 0) trace.push(`${Math.round(Math.hypot(g.beat.x - g.kino.x, g.beat.y - g.kino.y))}${see(g.beat, g.kino) ? "s" : ""}${g.beat.placed ? "" : "x"}:${Math.round(g.beat.speed)}`); return g.police.state === "chase" || g.police.state === "caught"; });
    if (FULL && t === Infinity) console.log("  none", k, g.police.state, g.police.heat, trace.join(" "));
    if (t < Infinity) {
      out.chase++;
      const got = until(g, 8000, () => officers(g).length > 0 || g.police.state === "caught");
      if (got < Infinity) out.out.push(+(t + got).toFixed(1));
      const had = until(g, 20000, () => g.police.state === "caught");
      if (had < Infinity) out.caught.push(+(t + got + had).toFixed(1));
    }
    for (const key in out.bad) out.bad[key] += g.bad[key];
  }
  out.out.sort((a, b) => a - b); out.caught.sort((a, b) => a - b);
  return out;
}

for (const how of ["foot", "stops"]) test(`wanted and ${how === "foot" ? "on foot" : "stopped"} in front of an ordinary patrol: it brakes, two officers get out and he is had`, () => {
  const o = known(FULL ? 60 : 16, { how });
  if (FULL) console.log(how, JSON.stringify(o));
  const quick = o.out.filter((s) => s <= 3.5).length;
  assert.ok(o.chase >= o.places * 0.85 && quick >= o.chase * 0.75 && o.caught.length >= o.chase * 0.85, JSON.stringify(o));
  assert.deepEqual([o.bad.hit, o.bad.popped], [0, 0]);
});

test("at one star nobody bothers, nor when he is hidden, nor through a building", () => {
  for (let k = 0; k < 8; k++) {
    const one = passed(k, { stars: 1 });
    one.step(5000);
    assert.equal(one.police.state, "calm", `one star ${k}`);
    const away = passed(k);
    away.env.kino.hidden = true;
    away.step(5000);
    assert.equal(away.police.state, "calm", `hidden ${k}`);
  }
  let walled = 0;
  for (let k = 0; k < 40 && walled < 3; k++) {
    const g = passed(k, { stars: 1 }), { beat } = g;
    g.traffic.halt(beat);
    g.step(3000);
    if (!beat.placed || beat.speed > 0) continue;
    // a spot near the car with something built between them
    let spot = null;
    for (let r = 3; r < 9 && !spot; r++) for (const [dx, dy] of DIR) { const q = { x: beat.x + dx * r * T, y: beat.y + dy * r * T }; if (!see(beat, q) && g.units.every((u) => !u.car.placed) && !g.traffic.cars.some((c) => c.placed && c.vehicle.id === "police" && see(c, q) && Math.hypot(c.x - q.x, c.y - q.y) < 9 * T)) spot = q; }
    if (!spot) continue;
    g.driving.leave();
    Object.assign(g.kino, spot);
    g.police.restore(5);
    g.step(2000);
    assert.equal(g.police.state, "calm", `through a wall ${k}`);
    walled++;
  }
  assert.ok(walled >= 3, `${walled}`);
});

test("driving past one at three stars: that very car goes after him, and goes back to its rounds when it is over", () => {
  let followed = 0, tried = 0;
  for (let k = 0; k < 12; k++) {
    const g = passed(k, { stars: 3, how: "stops" }), { driving, beat } = g;
    if (until(g, 6000, () => g.units.some((u) => u.car === beat)) === Infinity) continue;
    tried++;
    assert.ok(beat.reserved && beat.siren);
    const [hx, hy] = [driving.hx, driving.hy], from = { x: beat.x, y: beat.y };
    for (let i = 0; i < 90; i++) { driving.update(STEP, hx, hy, 0.8); g.kino.x = driving.x; g.kino.y = driving.y; g.step(); }
    if (beat.placed && beat.speed > 30 && Math.hypot(beat.x - from.x, beat.y - from.y) > T) followed++;
    g.police.slip(1e9); // over, stars and all: or whoever sees him again after the truce would be after him anew
    until(g, 30000, () => !beat.reserved);

    assert.ok(!beat.reserved && !beat.siren, `${k}: ${g.units.map((u) => u.mode)}`);
    assert.equal(g.bad.popped, 0, `${k}: ${g.gone}`);
  }
  assert.ok(tried >= 8 && followed >= tried * 0.5, `${followed} of ${tried}`);
});

