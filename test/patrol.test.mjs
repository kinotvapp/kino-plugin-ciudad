// The patrol cars (patrol.mjs) with police.mjs on the real map's streets, among its traffic, its buses and its people, after a driver who stops, one
// who flees and one who goes on foot. KINO_SIM_FULL=1 prints the numbers and takes more starts.
import test from "node:test";
import assert from "node:assert/strict";
import { KIND, createCitizens, hash } from "../game/citizens.mjs";
import { solidGrid } from "../game/collide.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { createCutoff } from "../game/cutoff.mjs";
import { createDriving, PACE } from "../game/driving.mjs";
import { createClear, createEmergency } from "../game/emergency.mjs";
import { carDeep, carOverlaps } from "../game/hit.mjs";
import { impulse, massOf, ranInto } from "../game/impact.mjs";
import { createBusway } from "../game/busway.mjs";
import { buildLanes, busways, laneRoad, DIR } from "../game/lanes.mjs";
import { createMoney } from "../game/money.mjs";
import { createParked } from "../game/parked.mjs";
import { createPace, createPatrol, PATROLS, RAM, WAIT } from "../game/patrol.mjs";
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
const vehicle = VEHICLES.find((v) => v.id === "sedan");

function city(k, { stars = 2, how = "stops", dt = STEP } = {}) {
  const n = startOf(k), at = { x: (n.c + 0.5) * T, y: (n.r + 0.5) * T }, seed = k + 1;
  const signals = signalsAt(seed), transit = realTransit(map), crossing = createCrossing({ lanes, signals, cols, rows, isCross });
  for (const l of transit.lines) for (const leg of l.legs) for (const gate of leg.gates) gate.J = signals.junctions.find((J) => J.cells[0].c === gate.J.cells[0].c && J.cells[0].r === gate.J.cells[0].r);
  const view = { x: 0, y: 0, w: 844, h: 434 }, area = { x: 0, y: 0, w: 1100, h: 690 }, kino = { x: at.x, y: at.y, vx: 0, vy: 0, running: false, alive: true, dir: 0 };
  const look = () => { view.x = kino.x - 422; view.y = kino.y - 217; area.x = view.x - 128; area.y = view.y - 128; };
  look();
  const g = { fused: 0, backMs: 0, t: 100000 + seed * 7919, kino, view, signals, bad: { hit: 0, bus: 0, overlap: 0, popped: 0, wall: 0, more: 0 }, sirens: new Set(), bumps: 0, health: 100, rams: 0, bumpedAt: -Infinity, doneAt: Infinity, sides: false, least: Infinity, jam: 0, caughtAt: 0, fought: 0, had: false };
  const citizens = createCitizens({ cols, rows, kinds, seed, max: 40, mayCross: (c, r) => crossing.safe(c, r, traffic.cars, g.t) });
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count: 20, seed, signals, extra: [PATROL, PATROL, PATROL, PATROL, PATROL], fits: (car) => !transit.hits(car) && !crossing.endangers(car, citizens, g.t), walkers: () => crossing });
  traffic.setParked(parked);
  const clear = createClear({ lanes, signals, isCross, people: citizens, buses: transit.buses }), emergency = createEmergency({ traffic, lanes, signals, isCross, clear });
  const driving = createDriving({ grids: [grid], cars: [traffic.cars, transit.buses], weigh: (c) => (patrol.after(c) ? massOf(c) : Infinity) });
  // A patrol car's ram, as main.js takes it: it wears his car and pushes it.
  const push = {}, ram = (blow, c) => {
    if (g.t - g.bumpedAt < 500 || !driving.on) return;
    g.bumpedAt = g.t; g.rams++;
    g.health = Math.max(0, g.health - Math.max(0, Math.round((Math.min(blow, 1.5 * RAM[Math.max(2, police.heat)]) - 40) * 0.3)));
    impulse(driving, { x: c.x, y: c.y, nx: c.nx, ny: c.ny, blow }, 1, push);
    driving.shove(push.vx, push.vy, push.spin);
  };
  driving.enter(vehicle, at.x, at.y, n.dir * Math.PI / 2, 1e9);
  const clock = { ms: 9 * 60000 }, money = createMoney({ storage: { get: async () => null, set: async () => {} }, now: () => clock.ms, start: 200000, person: (id) => ({ id, lives: { stratum: 3 }, job: {} }) });
  const busway = createBusway({ lines: transit.lines, width: 28 });
  let patrol = null;
  const police = createPolice({ officers: () => OFFICERS.map((id, i) => ({ id, x: at.x + 2000, y: at.y + 40 * i, partner: OFFICERS[i ^ 1] })), citizens, see, seed, money, station: at, patrolSees: (q) => !!g.looking || patrol.sees(q), summon: () => !!g.walkers });
  patrol = createPatrol({ cars: traffic.cars, vehicle: PATROL, emergency, traffic, police, citizens, see, grids: [grid], others: [transit.buses], wet: (x, y) => !!g.wet?.(x, y), siren: { set: (id) => g.sirens.add(id), stop: (id) => g.sirens.delete(id) }, cutoff: createCutoff({ lanes, tile: T }), bump: (blow, c) => { g.bumps++; ram(blow, c); }, tile: T });
  const env = { kino: { x: 0, y: 0, alive: true, hurt: false, car: false, rolling: false, hidden: false, spotted: false, patrolled: false, expected: false }, clock, view, area, cars: traffic.cars };
  const chased = { kino: { x: 0, y: 0, alive: true, hidden: false, car: null, pace: 0 }, view }, pace = createPace();
  Object.assign(g, { traffic, emergency, police, patrol, driving, citizens, env, units: patrol.units, forget: (car) => was.delete(car) });
  // The driver who flees: along the lanes, taking at each fork the way that leads further from the patrols.
  let goal = -1, turns = 0, stood = 0, backing = 0, side = 1;
  const flee = () => {
    // Held by something: he backs off to one side, then to the other, as anybody would.
    stood = Math.abs(driving.speed) < 20 ? stood + dt : 0;
    if (stood > 600) { stood = 0; backing = 700; side = -side; goal = -1; }
    if (backing > 0) { backing -= dt; return [-driving.hx - side * driving.hy, -driving.hy + side * driving.hx]; }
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
    // Round whoever of the traffic is in the way (the game pushes them aside; here they are walls).
    let by = 0;
    const round = (x, y) => {
      const rx = x - driving.x, ry = y - driving.y, on = rx * driving.hx + ry * driving.hy, off = ry * driving.hx - rx * driving.hy;
      if (on > 0 && on < 110 && Math.abs(off) < 30) by = off > 0 ? -0.6 : 0.6;
    };
    for (const c of traffic.cars) if (c.placed && !patrol.after(c)) round(c.x, c.y);
    for (const p of solids) round(p.x + p.w / 2, p.y + p.h / 2);
    return [dx / d - by * dy / d, dy / d + by * dx / d];
  };
  let allowed = 0;
  const inside = new Map(), backs = [0, 0, 0, 0, 0]; // a loose car -> ms so deep in another; a unit -> ms on its way back
  const stuck = [0, 0, 0, 0, 0], was = new Map(), box = { x: 0, y: 0, w: 8, h: 8 };
  g.step = (ms = STEP) => { for (const end = g.t + ms - 1e-6; g.t < end;) {
    g.t += dt; clock.ms += dt;
    busway.update(driving.on ? driving : null, [], traffic.cars);
    transit.update(dt, g.t, 12, busway.list); crossing.watch(citizens, null, dt);
    traffic.setObstacle(driving.on ? { x: driving.x - 16, y: driving.y - 16, w: 32, h: 32 } : null);
    traffic.update(dt, kino.x, kino.y, 1000, 520, g.t);
    emergency.update(dt, g.t, view);
    if (driving.on) {
      const [dx, dy] = how !== "stops" && !g.had ? flee() : [0, 0];
      const v0 = driving.speed;
      driving.update(dt, dx, dy, dx || dy ? (how === "crawls" ? 0.35 : 1) : 0);
      for (let i = 0; i < driving.crashes.count; i++) {
        const c = driving.crashes[i], theirs = patrol.after(c.car), ran = theirs && ranInto(c.car, { hx: driving.hx, hy: driving.hy, speed: v0 }, -c.nx, -c.ny);
        if (ran) ram(Math.max(c.blow, RAM[police.heat]), { x: c.x, y: c.y, nx: -c.nx, ny: -c.ny });
        else if (theirs) patrol.hit(c.car, c, massOf(driving));
        if (ran) patrol.rammed(c.car);
        if (!ran && c.blow >= 60 && police.state === "chase") police.report({ what: "vehicle", p: { id: -1, x: c.x, y: c.y } });
      }
      kino.x = driving.x; kino.y = driving.y;
      if (!g.health) { g.doneAt = Math.min(g.doneAt, g.t); driving.dead = true; if (Math.abs(driving.speed) < 20) driving.leave(); }
    }
    look();
    citizens.update(dt, kino, area, view);
    const k = env.kino, c = chased.kino;
    k.x = c.x = kino.x; k.y = c.y = kino.y; k.alive = c.alive = kino.alive; c.hidden = k.hidden;
    c.pace = pace(kino.x, kino.y, dt);
    k.car = driving.on; k.rolling = driving.on && c.pace > 25; k.spotted = patrol.spotted; k.patrolled = patrol.patrolled; k.expected = patrol.expected;
    c.car = driving.on ? driving : null;
    police.update(dt, env);
    // Reached (cops.mjs and main.js are not here): somebody has fought him for 400 ms, or they get to him in his standing car.
    if (police.crew.some((m) => m.fights)) g.fought += dt;
    g.had ||= g.fought >= 400 || police.drags || police.state === "caught";
    patrol.update(dt, chased);
    // every police car there is: put on the street in the picture, gone from it, or jumping about in it
    for (const car of traffic.cars) {
      if (car.vehicle !== PATROL && car.vehicle.id !== "police") continue;
      const o = was.get(car), seen = (q) => Math.abs(q.x - kino.x) < 390 && Math.abs(q.y - kino.y) < 190;
      if (o !== undefined && kino.alive && !(o?.fade > 0.9 && !car.placed) && (!!o !== car.placed ? seen(o || car) : car.placed && seen(car) && Math.hypot(o.x - car.x, o.y - car.y) > 30)) { g.bad.popped++; g.gone = `${car.vehicle.id} ${JSON.stringify(o)} -> ${car.placed ? `${car.x | 0},${car.y | 0}` : "off"} him ${kino.x | 0},${kino.y | 0} reserved ${car.reserved}`; }
      was.set(car, car.placed ? { x: car.x, y: car.y, fade: car.fade } : null);
    }
    allowed = Math.max(allowed, PATROLS[police.heat]);
    const out = g.units.filter((u) => u.car.placed);
    if (out.length > allowed + 1) g.bad.more++;
    for (const u of out) {
      if (u.mode !== "off" && u.car.loose && built[Math.floor(u.car.y / T) * cols + Math.floor(u.car.x / T)]) g.bad.wall++;
      const ax = u.car.x - kino.x, ay = u.car.y - kino.y;
      if (Math.hypot(ax, ay) < 8 * T) for (const q of out) { const bx = q.car.x - kino.x, by = q.car.y - kino.y; if (Math.hypot(bx, by) < 8 * T && ax * bx + ay * by < 0) g.sides = true; }
    }
    for (const car of traffic.cars) {
      const deep = (o) => o !== car && o.placed && carDeep(car, o) > 8;
      const ms = car.placed && car.loose && (traffic.cars.some(deep) || transit.buses.some(deep) || (driving.on && deep(driving))) ? (inside.get(car) ?? 0) + dt : 0;
      inside.set(car, ms);
      g.fused = Math.max(g.fused, ms);
    }
    g.units.forEach((u, i) => {
      const { car } = u;
      backs[i] = car.placed && u.mode === "back" ? backs[i] + dt : 0;
      g.backMs = Math.max(g.backMs, backs[i]);
      if (!car.placed) { stuck[i] = 0; return; }
      const d = Math.hypot(car.x - kino.x, car.y - kino.y);
      g.least = Math.min(g.least, d);
      stuck[i] = car.speed < 5 && d > 10 * T && g.emergency.state(car) === "coming" && police.state === "chase" ? stuck[i] + dt : 0;
      g.jam = Math.max(g.jam, stuck[i]);
      if (car.speed > 30) {
        for (let j = 0; j < citizens.count; j++) { const p = citizens.at(j); box.x = p.x - 4; box.y = p.y - 4; if (p.by !== "police" && citizens.inStreet(p) && carOverlaps(car, box)) { g.bad.hit++; if (FULL) console.log("  hit", u.mode, g.emergency.state(car), Math.round(car.speed), p.move, p.pose); } }
        if (transit.hits(car)) { g.bad.bus++; if (FULL) (g.hits ??= new Set()).add(`${u.mode} ${g.emergency.state(car)} ${Math.round(car.speed)} at ${car.x / T | 0},${car.y / T | 0}`); }
      }
    });
  } };
  citizens.fill(area); g.step(5000);
  // One who flees was seen, the usual in the game: the others are called for, and their cars go to the scene first.
  g.alarm = () => {
    if (how !== "flees") return police.alarm(stars, kino);
    police.restore(stars);
    g.looking = true;
    for (let i = 0; i < 90 && police.state !== "chase"; i++) g.step();
    g.looking = false;
    assert.equal(police.state, "chase");
  };
  return g;
}
const until = (g, ms, done) => { const from = g.t; while (!done() && g.t < from + ms) g.step(); return done() ? (g.t - from) / 1000 : Infinity; };

// So many chases of one kind; what came of them.
function chases(n, stars, how) {
  const out = { fused: 0, back: 0, caught: 0, away: 0, still: 0, reached: 0, seen: 0, times: [], jam: 0, bumps: 0, bad: { hit: 0, bus: 0, overlap: 0, popped: 0, wall: 0, more: 0 }, cars: 0, rammed: 0, done: [], sides: 0, two: 0 };
  for (let k = 0; k < n; k++) {
    const g = city(k, { stars, how });
    g.alarm();
    let most = 0;
    const from = g.t;
    const took = until(g, 100000, () => { most = Math.max(most, g.units.filter((u) => u.car.placed).length); return g.had || g.police.state === "calm"; });
    if (FULL && (g.least >= 6 * T || g.jam > 5000)) console.log("  start", k, stars, how, "least", Math.round(g.least / T), "jam", g.jam / 1000, g.police.state, g.units.map((u) => u.mode + " " + g.emergency.state(u.car) + (u.car.placed ? ` ${u.car.x / T | 0},${u.car.y / T | 0}` : "")).join(" | "), "him", g.kino.x / T | 0, g.kino.y / T | 0);
    if (g.had) { out.caught++; out.times.push(Math.round(took)); } else if (g.police.state === "calm") out.away++; else out.still++;
    if (g.least < 6 * T) out.reached++;
    out.cars = Math.max(out.cars, most);
    if (process.env.DIAG) console.log("DIAG", k, stars, g.police.state, "took", took.toFixed(0), "rams", g.rams, "hp", g.health, "on", g.driving.on, "spd", g.driving.speed | 0, g.units.filter((u) => u.car.placed).map((u) => `${u.mode}:${Math.hypot(u.car.x - g.kino.x, u.car.y - g.kino.y) | 0}`).join(" "), "crew", g.police.crew.length);
    if (g.rams) out.rammed++;
    if (g.sides) out.sides++;
    if (most >= 2) out.two++;
    out.done.push(Math.round((g.doneAt - from) / 1000));
    out.jam = Math.max(out.jam, g.jam / 1000);
    out.bumps += g.bumps;
    if (FULL && g.hits) console.log("  bus", k, [...g.hits].slice(0, 3).join("; "), g.hits.size);
    for (const key in out.bad) out.bad[key] += g.bad[key];
    if (how === "flees") g.step(25000); // and what is left on the street, a while after
    out.fused = Math.max(out.fused, g.fused / 1000); out.back = Math.max(out.back, g.backMs / 1000);
  }
  out.times.sort((a, b) => a - b);
  out.done.sort((a, b) => a - b);
  return out;
}
const N = FULL ? 60 : 15;
// Those who flee at so many stars: run once, asked by several tests.
const fled = new Map(), flees = (stars) => fled.get(stars) ?? fled.set(stars, chases(N, stars, "flees")).get(stars);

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
    until(g, 90000, () => g.had || g.police.state !== "chase");
    if (g.had) caught++;
    assert.equal(g.bad.hit + g.bad.popped, 0, `${k} ${JSON.stringify(g.bad)}`);
  }
  if (FULL) console.log("foot", caught, "of", N);
  assert.ok(caught >= N * 0.7, `${caught} of ${N}`);
});

test("one who flees can get away at two stars; at five he is had far more often", () => {
  const two = flees(2), five = flees(5);
  if (FULL) console.log("flees 2", JSON.stringify(two), "\nflees 5", JSON.stringify(five));
  assert.ok(two.away >= N * (FULL ? 0.35 : 0.25), JSON.stringify(two)); // some 37 % over 60 chases: 15 are too few to ask for that
  assert.ok(two.caught + two.away + two.still === N && five.reached >= N * 0.7, JSON.stringify(five));
  assert.ok(five.caught >= two.caught, `${five.caught} < ${two.caught}`);
  for (const o of [two, five]) assert.ok(o.bad.hit === 0 && o.bad.popped === 0 && o.jam < 60, JSON.stringify(o)); // s a patrol far from him may wait in a queue
});

// The bounds hold over 12 chases and over 60 (KINO_SIM_FULL=1), with room to spare: there they gave 37 and 49 rammed, 29 done for, 42 from two sides.
test("one who flees at full speed is rammed: at two stars in 35 % of the chases, at five in 60 %", () => {
  assert.ok(flees(2).rammed >= N * 0.35 && flees(5).rammed >= N * 0.6, `${flees(2).rammed} and ${flees(5).rammed} of ${N}`);
});

test("at five stars his car is done for within 60 s in 30 % of the chases", () => {
  const { done } = flees(5);
  assert.ok(done.filter((s) => s <= 60).length >= N * 0.3, `${done}`);
});

test("with two or more out they come from different sides", () => {
  const o = flees(4);
  if (FULL) console.log("flees 4", JSON.stringify(o), "\nflees 3", JSON.stringify(flees(3)));
  assert.ok(o.sides >= N * 0.45, `${o.sides} of ${N}, ${o.two} with two out`);
});

test("at 33 and at 50 ms a frame: nobody run over, nothing popped, no patrol car through a wall, never more cars than PATROLS says and one", () => {
  for (const o of [2, 3, 4, 5].map(flees)) assert.deepEqual([o.bad.hit, o.bad.popped, o.bad.wall, o.bad.more], [0, 0, 0, 0], JSON.stringify(o.bad));
  for (let k = 0; k < N / 2; k++) {
    const g = city(k, { stars: 5, how: "flees", dt: 50 });
    g.alarm();
    until(g, 60000, () => g.had || g.police.state === "calm");
    assert.deepEqual([g.bad.hit, g.bad.popped, g.bad.wall, g.bad.more], [0, 0, 0, 0], `${k} ${g.gone}`);
  }
});

test("no loose car stays in another, and none is on its way back for ever", () => {
  for (const stars of [2, 3, 4, 5]) {
    const { fused, back } = flees(stars);
    if (FULL) console.log("fused", stars, fused.toFixed(2), "back", back.toFixed(2));
    assert.ok(fused <= 1 && back <= 21, `${stars} stars: ${fused.toFixed(1)} s in another, ${back.toFixed(1)} s on its way back`);
  }
});

test("at five stars one who dawdles is bumped", () => {
  const o = chases(N, 5, "crawls");
  if (FULL) console.log("crawls 5", JSON.stringify(o));
  assert.ok(o.bumps > 0 && o.bad.hit === 0 && o.bad.popped === 0, JSON.stringify(o));
});

// Each of these from a chase with a patrol beside him, loose from its lane if it can be.
function upTo(stars = 3, from = 0) {
  for (let k = from; k < from + 40; k++) {
    const g = city(k, { stars, how: "stops" });
    g.alarm();
    if (until(g, 60000, () => g.units.some((u) => u.mode === "loose")) < Infinity) return g;
  }
  assert.fail("never off the lane");
}

test("off the lane it is an obstacle to the traffic, and back on it when the chase ends, never gone before his eyes", () => {
  const g = upTo(3, 120), u = g.units.find((x) => x.mode === "loose");
  assert.ok(u.car.loose && u.car.placed && g.sirens.has(u.id));
  g.police.restore(0);
  g.police.update(0, { ...g.env, kino: { ...g.env.kino, alive: false } });
  assert.equal(g.police.state, "calm");
  assert.ok(until(g, 90000, () => g.units.every((x) => x.mode === "off" && !x.car.placed)) < 90, g.units.map((x) => x.mode).join());
  assert.deepEqual([g.sirens.size, g.bad.popped], [0, 0]);
});

test("a ram that main.js feels first makes that unit hang back too", () => {
  const g = upTo(), u = g.units.find((x) => x.mode === "loose");
  assert.equal(u.hang <= 0, true);
  g.patrol.rammed(u.car);
  assert.ok(u.hang > 1000, `${u.hang}`);
});

test("he drives off: the unit beside him will let its officers out again, and what it counted starts over", () => {
  const g = upTo(), u = g.units.find((x) => x.mode === "loose"), { driving } = g;
  Object.assign(u, { out: true, halting: 900, nearest: 40 });
  driving.enter(vehicle, driving.x, driving.y, driving.angle, 1e9);
  const [hx, hy] = [driving.hx, driving.hy];
  for (let i = 0; i < 40 && u.out; i++) { driving.update(STEP, hx, hy, 1); g.kino.x = driving.x; g.kino.y = driving.y; g.step(); }
  assert.deepEqual([u.out, u.halting, u.nearest], [false, 0, Infinity]);
});

test("nobody gets out of a car that is still sliding", () => {
  const g = upTo(), u = g.units.find((x) => x.mode === "loose");
  u.still = 250;
  u.body.shove(0, 0, 5);
  g.step();
  assert.ok(u.body.sliding && u.still === 0 && !u.out, `${u.still} ${u.out}`);
});

test("out of sight they drive to where he was heading, and on past it: never standing there while the chase is on", () => {
  const g = city(3, { stars: 5 }), { emergency, police, kino } = g;
  g.alarm();
  until(g, 20000, () => police.state === "chase");
  const guess = { x: kino.x + 8 * T, y: kino.y, vx: 180, vy: 0 };
  for (const [key, value] of Object.entries({ state: "chase", heat: 5, guess })) Object.defineProperty(police, key, { get: () => value, configurable: true });
  g.driving.leave();
  Object.assign(kino, { x: kino.x > cols * T / 2 ? kino.x - 4000 : kino.x + 4000 });
  g.env.kino.hidden = true;
  const aimed = [], { aim, call } = emergency;
  emergency.aim = (car, x, y) => { aimed.push([x - guess.x, y - guess.y]); aim(car, x, y); };
  emergency.call = (car, x, y, ...a) => { aimed.push([x - guess.x, y - guess.y]); return call(car, x, y, ...a); };
  g.step(60000);
  assert.ok(aimed.some(([x, y]) => x === 0 && y === 0), "never to where he is taken to be");
  assert.ok(aimed.some(([x, y]) => x >= 8 * T && y === 0), "never on past it");
});

test("a police car of the traffic that has seen him goes where they take him to be, not where he is", () => {
  const g = passed(0, { stars: 5 }), { emergency, police, kino, beat } = g, guess = { x: kino.x + 40 * T, y: kino.y, vx: 0, vy: 0 };
  Object.defineProperty(police, "guess", { get: () => guess, configurable: true });
  const aimed = [], { aim, attach } = emergency;
  emergency.aim = (car, x, y) => { if (car === beat) aimed.push(x === guess.x && y === guess.y); aim(car, x, y); };
  emergency.attach = (car, x, y, o) => { if (car === beat) aimed.push(x === guess.x && y === guess.y); return attach(car, x, y, o); };
  until(g, 6000, () => aimed.length > 3);
  assert.ok(aimed.length && aimed.every(Boolean), `${aimed}`);
});

test("he faints, and wakes far away: they let him go, the patrols drive off, the officers are free, and nothing starts again there", () => {
  const g = upTo(5, 40);
  until(g, 15000, () => g.police.crew.length > 0);
  g.kino.alive = false; // health.phase off
  g.env.kino.wet = true; // in the water: none of those near takes him (police.test.mjs has the one taken on the ground)
  g.driving.leave();
  g.step(1100);
  assert.equal(g.police.state, "calm");
  assert.ok(g.units.every((u) => !u.car.siren));
  assert.equal(g.sirens.size, 0);
  for (let i = 0; i < g.citizens.count; i++) assert.notEqual(g.citizens.at(i).by, "police");
  Object.assign(g.kino, { x: g.kino.x > cols * T / 2 ? 1200 : cols * T - 1200, y: g.kino.y > rows * T / 2 ? 1200 : rows * T - 1200, alive: true });
  g.env.kino.wet = false;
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
function passed(k, { stars = 5, how = "foot", back = 4, node = startOf(k) } = {}) {
  const g = city(k, { stars, how: "stops" }), { traffic, driving, kino } = g, n = lanes.nodes.indexOf(node), [hx, hy] = DIR[node.dir];
  Object.assign(kino, { x: (node.c + 0.5) * T, y: (node.r + 0.5) * T });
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
      const got = until(g, 8000, () => officers(g).length > 0 || g.had);
      if (got < Infinity) out.out.push(+(t + got).toFixed(1));
      const had = until(g, 20000, () => g.had);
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
  for (let k = 40; k < 52; k++) {
    const g = passed(k, { stars: 3, how: "stops" }), { driving, beat } = g;
    if (until(g, 6000, () => g.units.some((u) => u.car === beat)) === Infinity) continue;
    tried++;
    assert.ok(beat.reserved && beat.siren);
    const [hx, hy] = [driving.hx, driving.hy], from = { x: beat.x, y: beat.y };
    for (let i = 0; i < 90 / PACE; i++) { driving.update(STEP, hx, hy, 0.8); g.kino.x = driving.x; g.kino.y = driving.y; g.step(); }
    if (beat.placed && beat.speed > 30 && Math.hypot(beat.x - from.x, beat.y - from.y) > T) followed++;
    g.police.slip(1e9); // over, stars and all: or whoever sees him again after the truce would be after him anew
    until(g, 30000, () => !beat.reserved);

    assert.ok(!beat.reserved && !beat.siren, `${k}: ${g.units.map((u) => u.mode)}`);
    assert.equal(g.bad.popped, 0, `${k}: ${g.gone}`);
  }
  assert.ok(tried >= 8 && followed >= tried * 0.5, `${followed} of ${tried}`);
});


// Where it may not stand (a crossing, a bend) a car told to halt rolls on: it must not drive away with its officers.
test("one who stands with a police car of the traffic beside him at two stars: two officers out within 5 s in all of 20 places, and the car back to its rounds", () => {
  const failed = [];
  const crossings = lanes.nodes.filter((n) => isCross(n.c, n.r) && !n.wide && !n.oneWay && n.next.length === 1 && n.prev.length === 1 && n.c > 30 && n.c < cols - 30 && n.r > 30 && n.r < rows - 30);
  for (let k = 0; k < 20; k++) {
    const g = passed(k, { stars: 2, how: "stops", node: crossings[hash(17, k, 3) % crossings.length] }), { beat } = g;
    if (until(g, 8000, () => g.police.state === "chase" || g.police.state === "caught") === Infinity) { failed.push(`${k} no chase`); continue; }
    if (until(g, 5000, () => officers(g).length >= 2) === Infinity) failed.push(`${k} ${officers(g).length} out, car ${Math.hypot(beat.x - g.kino.x, beat.y - g.kino.y) | 0} off`);
    g.police.slip(1e9);
    g.driving.leave(); g.kino.x += 6 * T; // he is taken away: nobody is left in its way
    if (until(g, 30000, () => !beat.reserved) === Infinity || beat.loose) failed.push(`${k} not back`);
    assert.equal(g.bad.popped, 0, `${k}: ${g.gone}`);
  }
  assert.deepEqual(failed, []);
});

test("a chase ends and a unit beside him is leaving: hit, it stops and its two officers get out", () => {
  const failed = [];
  let tried = 0;
  for (let k = 0; k < 40 && tried < 6; k++) {
    const g = city(k, { stars: 2, how: "stops" });
    g.alarm();
    const near = () => g.units.find((u) => u.car.placed && Math.hypot(u.car.x - g.kino.x, u.car.y - g.kino.y) < 6 * T && see(u.car, g.kino));
    if (until(g, 40000, near) === Infinity) continue;
    g.police.slip(1e9);
    if (until(g, 3000, () => near()?.mode === "leaving") === Infinity) continue;
    const u = near(), { car } = u;
    tried++;
    g.police.report({ what: "vehicle", p: { id: -1, x: car.x, y: car.y } });
    assert.equal(g.police.state, "chase", `${k}`);
    if (until(g, 5000, () => officers({ police: g.police, beat: car }).length >= 2) === Infinity) failed.push(`${k} ${officers({ police: g.police, beat: car }).length} out, ${u.mode}, ${Math.hypot(car.x - g.kino.x, car.y - g.kino.y) | 0} off`);
  }
  assert.ok(tried >= 4, `${tried}`);
  assert.deepEqual(failed, []);
});

// On its way back to a lane it never gets to: whatever stops it, it does not stay.
function stranded(stars = 3) {
  const g = upTo(stars), u = g.units.find((x) => x.mode === "loose");
  g.police.restore(0);
  g.police.update(0, { ...g.env, kino: { ...g.env.kino, alive: false } });
  g.traffic.attach = () => false;
  g.emergency.attach = () => false;
  return { g, u, car: u.car };
}
const around = (car) => ({ kino: { x: car.x, y: car.y, alive: false, hidden: false, car: null, pace: 0 }, view: { x: car.x - 400, y: car.y - 200, w: 800, h: 400 } });

test("20 s on its way back with no lane: off the street out of view, dissolving before his eyes; one of the traffic is the traffic's again", () => {
  for (const seen of [true, false]) {
    const { g, u, car } = stranded();
    let faded = false, ms = 0;
    for (; car.placed && ms < 30000; ms += STEP) {
      g.patrol.update(STEP, seen ? around(car) : { ...around(car), view: { x: -9000, y: -9000, w: 0, h: 0 } });
      faded ||= car.fade > 0;
    }
    assert.ok(seen ? ms > 20000 && ms <= 21100 && faded : ms < 200 && !faded, `${ms} ${faded} ${seen}`);
    assert.deepEqual([u.mode, car.placed, car.fade || 0, g.emergency.state(car)], ["off", false, 0, "off"]);
  }
  const { g, u } = stranded(), beat = g.traffic.cars.find((c) => c.placed && c !== u.car && c.vehicle.id !== "police" && c.vehicle !== PATROL), own = u.car, cruise = beat.cruise;
  // as one taken from the traffic (patrol.mjs adopt)
  g.traffic.detach(beat); beat.reserved = true; beat.cruise = 196; u.car = beat; u.cruise = cruise; u.body.enter(beat.vehicle, beat.x, beat.y, beat.angle, beat.uid);
  for (let ms = 0; beat.placed && ms < 30000; ms += STEP) g.patrol.update(STEP, around(beat));
  assert.deepEqual([beat.placed, beat.reserved, beat.cruise, u.car === own, u.mode], [false, false, cruise, true, "off"]);
});

test("a unit that goes leaves emergency.mjs no run for its car", () => {
  const g = city(1, { stars: 3 });
  g.alarm();
  until(g, 30000, () => g.units.some((u) => u.mode === "coming" && u.car.placed));
  const u = g.units.find((x) => x.mode === "coming"), { car } = u;
  assert.notEqual(g.emergency.state(car), "off");
  g.traffic.remove(car);
  g.patrol.update(STEP, { ...around(car), view: g.view });
  assert.deepEqual([u.mode, g.emergency.state(car)], ["off", "off"]);
});

test("the water is a wall to a pushed patrol car", () => {
  const g = upTo(), u = g.units.find((x) => x.mode === "loose"), { body, car } = u, edge = body.y + car.vehicle.length / 2 + 6;
  g.wet = (x, y) => y > edge;
  body.shove(0, 300, 0);
  for (let i = 0; i < 30; i++) {
    g.patrol.update(STEP, { ...around(car), kino: { x: car.x, y: car.y, alive: true, hidden: false, car: null, pace: 0 } });
    const deepest = body.y + Math.abs(body.hy) * car.vehicle.length / 2 + Math.abs(body.hx) * car.vehicle.width / 2;
    assert.ok(deepest <= edge + 1, `${deepest - edge} into the water at frame ${i}`);
  }
});

// Kino stealing one (taking.mjs): what a police car is to him.
test("a police car of the traffic with its officers in: he has them out of it, it is empty and stays, and taking it leaves nobody's", () => {
  let tried = 0;
  for (let k = 0; k < 12 && tried < 3; k++) {
    const g = passed(k, { stars: 2, how: "stops" }), { beat, patrol, police, traffic, kino } = g;
    police.slip(1e9); police.restore(0); // nobody is after him
    for (let i = 0; i < 30; i++) g.step();
    if (police.state !== "calm" || !beat.placed || beat.reserved) continue;
    tried++;
    assert.deepEqual([patrol.crewed(beat), patrol.empty(beat), patrol.idle(beat)], [true, false, true], `${k}`);
    traffic.halt(beat);
    assert.ok(until(g, 8000, () => beat.halted) < Infinity);
    const before = police.crew.length;
    assert.equal(patrol.raid(beat), true, `${k}`);
    assert.deepEqual([police.state, police.heat, police.crew.length - before, patrol.crewed(beat), patrol.empty(beat), patrol.idle(beat), patrol.raid(beat)], ["chase", 3, 2, false, true, false, false]);
    // longer than one that rests of itself stands (the police are not run on: they would have him)
    for (let i = 0; i < 15; i++) patrol.update(1000, { kino: { x: kino.x, y: kino.y, alive: true, hidden: false, car: null, pace: 0 }, view: g.view });
    assert.equal(police.state, "chase", `${k}`);
    assert.ok(patrol.empty(beat) && beat.halted, "it has driven off");
    patrol.taken(beat);
    assert.deepEqual([patrol.idle(beat), beat.siren], [true, false]);
  }
  assert.equal(tried, 3);
});

test("a unit whose officers are out is empty; taken, it is free for the next call and its siren stops", () => {
  const g = city(0, { stars: 2 });
  g.alarm();
  const out = () => g.units.find((u) => u.out && g.patrol.empty(u.car));
  assert.ok(until(g, 90000, out) < Infinity, g.units.map((u) => u.mode).join());
  const u = out(), { car } = u;
  assert.ok(!g.patrol.crewed(car), "they are in none of theirs for him to have out");
  g.traffic.take(car); g.patrol.taken(car);
  assert.deepEqual([u.mode, u.out, car.siren, g.emergency.state(car), g.sirens.has(u.id), g.patrol.after(car) && u.mode !== "off"], ["off", false, false, "off", false, false]);
});

test("nobody gets out of none: with no officer to be had raid is false, and it costs him no star", () => {
  const g = passed(1, { stars: 2, how: "stops" }), { beat, patrol, police } = g;
  police.slip(1e9); police.restore(0);
  police.dismount = () => 0;
  assert.equal(patrol.raid(beat), false);
  assert.deepEqual([police.state, police.heat], ["calm", 0]);
});

test("a raid during a chase is three stars all the same", () => {
  const g = passed(1, { stars: 1, how: "stops" }), { beat, patrol, police, traffic } = g;
  g.looking = true; // a fight that is seen for long: one star and a chase
  const hit = () => police.report({ what: "blow", p: { id: 999, x: g.kino.x, y: g.kino.y } });
  hit(); for (let i = 0; i < 100; i++) g.step(); hit();
  g.looking = false;
  assert.equal(police.heat, 1);
  traffic.halt(beat);
  assert.equal(patrol.raid(beat), true);
  assert.deepEqual([police.state, police.heat], ["chase", 3]);
});

test("a car nobody got out of is not empty: a unit's, nor one that rests", () => {
  const g = city(0, { stars: 2 });
  g.police.dismount = () => 0;
  g.alarm();
  assert.ok(until(g, 90000, () => g.units.some((u) => u.out && u.car.speed < 25)) < Infinity, g.units.map((u) => u.mode).join());
  assert.deepEqual(g.units.filter((u) => g.patrol.empty(u.car)), []);
  const r = passed(1, { stars: 2, how: "stops" }), { beat, patrol, police } = r;
  police.dismount = () => 0;
  const busy = () => { for (const u of r.units) u.mode = "leaving"; }; // none is free for it
  busy();
  assert.ok(until(r, 8000, () => { busy(); return !patrol.idle(beat) && !patrol.after(beat) && beat.halted; }) < Infinity, "it does not rest");
  for (let i = 0; i < 30; i++) r.step();
  assert.deepEqual([patrol.empty(beat), patrol.crewed(beat)], [false, true]);
});
