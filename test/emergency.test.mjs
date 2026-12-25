// A vehicle with somewhere to go (emergency.mjs) on the real map's streets, among its traffic, its buses and its people. KINO_SIM_FULL=1 prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { KIND, createCitizens, hash } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { createClear, createEmergency } from "../game/emergency.mjs";
import { PACE } from "../game/driving.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { buildLanes, busways, laneCells, laneRoad } from "../game/lanes.mjs";
import { createParked } from "../game/parked.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";
import { realTransit } from "./kerb.mjs";

const T = 32, STEP = 1000 / 30, FULL = !!process.env.KINO_SIM_FULL, map = await loadMap(), { cols, rows } = map, kinds = walkKindsOf(map), lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
const isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, parked = createParked(map.objects, VEHICLES).list;
const truck = VEHICLES.find((v) => v.id === "delivery-truck"), police = VEHICLES.find((v) => v.id === "police"), HALF = [422, 217]; // half of what the camera shows, and a little
const kind = (c, r) => (c >= 0 && r >= 0 && c < cols && r < rows ? kinds[r * cols + c] : -1), kerbs = [], driven = laneCells(lanes); // kerbs: of the lanes for cars, not of the runway nor of what only the big buses drive on
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (kind(c, r) === KIND.WALK && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => kind(c + x, r + y) === KIND.ROAD && driven[(r + y) * cols + c + x])) kerbs.push({ x: c * T + 16, y: r * T + 16 });
const corners = [48, 72].map((j) => buildSignals(lanes, cols, rows, isCross).junctions[j].cells[0]).map(({ c, r }) => ({ x: c * T, y: r * T })); // where many cross; at the first with the big buses
const some = (n, salt) => Array.from({ length: n }, (_, k) => kerbs[hash(7, k, salt) % kerbs.length]);

// how deep two bodies are in each other (traffic-sim.test.mjs)
function depth(a, b) {
  let min = Infinity;
  for (const [nx, ny] of [[a.hx, a.hy], [-a.hy, a.hx], [b.hx, b.hy], [-b.hy, b.hx]]) {
    const reach = (o) => o.vehicle.length / 2 * Math.abs(o.hx * nx + o.hy * ny) + o.vehicle.width / 2 * Math.abs(-o.hy * nx + o.hx * ny);
    min = Math.min(min, reach(a) + reach(b) - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
  }
  return min;
}

// The streets round a point as main.js runs them, with everything that must not happen counted.
function street(at, seed, { extra = [truck], people = true, count = 20, stand = parked } = {}) {
  const signals = buildSignals(lanes, cols, rows, isCross, { seed }), transit = realTransit(map), crossing = createCrossing({ lanes, signals, cols, rows, isCross });
  const view = { x: at.x - HALF[0], y: at.y - HALF[1], w: 2 * HALF[0], h: 2 * HALF[1] }, area = { x: view.x - 128, y: view.y - 128, w: view.w + 256, h: view.h + 256 }, far = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
  const g = { t: 100000 + seed * 7919, bad: { popped: 0, overlaps: 0, hit: 0, bus: 0, red: 0, breaker: 0 }, signals, view, slow: 0, transit };
  // the buses' own lights: those of kerb.mjs are not these
  for (const l of transit.lines) for (const leg of l.legs) for (const gate of leg.gates) gate.J = signals.junctions.find((J) => J.cells[0].c === gate.J.cells[0].c && J.cells[0].r === gate.J.cells[0].r);
  const citizens = createCitizens({ cols, rows, kinds, seed, perSector: people ? 3 : 0, mayCross: (c, r) => crossing.safe(c, r, traffic.cars, g.t) });
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals, extra, fits: (car) => !transit.hits(car) && !crossing.endangers(car, citizens, g.t), walkers: () => crossing });
  traffic.setParked(stand);
  const clear = createClear({ lanes, signals, isCross, people: citizens, buses: transit.buses }), emergency = createEmergency({ traffic, lanes, signals, isCross, clear });
  const was = new Map(), box = { x: 0, y: 0, w: 8, h: 8 };
  Object.assign(g, { traffic, emergency, citizens, cars: traffic.cars.slice(count) });
  g.step = (ms = STEP) => { for (const end = g.t + ms - 1e-6; g.t < end;) {
    g.t += STEP;
    transit.update(STEP, g.t, 12); crossing.watch(citizens, null, STEP);
    traffic.update(STEP, at.x, at.y, 1000, 520, g.t);
    const t0 = performance.now(); emergency.update(STEP, g.t, view); g.slow = Math.max(g.slow, performance.now() - t0);
    citizens.update(STEP, far, area, view);
    const { cars } = traffic;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], o = was.get(c);
      if (c.placed && (!o || Math.hypot(o.x - c.x, o.y - c.y) > 30) && Math.abs(c.x - at.x) < HALF[0] + c.vehicle.length / 2 && Math.abs(c.y - at.y) < HALF[1] + c.vehicle.length / 2) g.bad.popped++;
      was.set(c, c.placed ? { x: c.x, y: c.y } : null);
      if (!c.placed) continue;
      for (let j = i + 1; j < cars.length; j++) if (cars[j].placed && Math.abs(c.x - cars[j].x) < 90 && Math.abs(c.y - cars[j].y) < 90 && depth(c, cars[j]) > 2) g.bad.overlaps++;
      if (c.reserved && transit.hits(c)) g.bad.bus++;
      if (c.speed > 5) for (let k = 0; k < citizens.count; k++) { const p = citizens.at(k); box.x = p.x - 4; box.y = p.y - 4; if (citizens.inStreet(p) && carOverlaps(c, box)) g.bad.hit++; }
    }
    g.bad.red = traffic.stats.redEntries; g.bad.breaker = traffic.stats.breakerFires;
  } };
  citizens.fill(area); g.step(8000);
  return g;
}
const NONE = { popped: 0, overlaps: 0, hit: 0, bus: 0, red: 0, breaker: 0 };
const until = (g, ms, done) => { const from = g.t; while (!done() && g.t < from + ms) g.step(); return done() ? (g.t - from) / 1000 : Infinity; };

const times = [];
for (const part of [0, 1, 2, 3, 4, 5, 6, 7]) test(`it gets to the kerb where it is called, from out of the picture, and harms nobody (${part + 1} of 8)`, () => {
  for (let k = part * 5; k < part * 5 + 5; k++) {
    const at = some(40, 1)[k], g = street(at, k + 1), [car] = g.cars, { emergency } = g;
    const called = until(g, 15000, () => emergency.call(car, at.x, at.y, g.view));
    const s = called === Infinity ? Infinity : until(g, 80000, () => ["there", "near"].includes(emergency.state(car))), state = emergency.state(car);
    times.push(called + s); // from the first call
    if (FULL) console.log(k, `${at.x / T | 0},${at.y / T | 0}`, called.toFixed(1), s.toFixed(1), state, s < Infinity ? (Math.hypot(car.x - at.x, car.y - at.y) / T).toFixed(1) : `${car.x / T | 0},${car.y / T | 0} ${JSON.stringify(emergency.stop(car))}`, g.slow.toFixed(1), JSON.stringify(g.bad));
    assert.deepEqual(g.bad, NONE, `kerb ${k}`);
  }
});
test("nine of ten get there, half of them within 20 s", () => {
  const s = times.slice().sort((a, b) => a - b);
  if (FULL) console.log(s.map((x) => x.toFixed(0)).join(" "));
  assert.ok(s.length === 40 && s[35] < Infinity && s[20] < 20, s.map((x) => x.toFixed(0)).join(" "));
});

// Kerbs in the picture round `at`.
const about = (at, n, salt) => { const near = kerbs.filter((k) => Math.abs(k.x - at.x) < 360 && Math.abs(k.y - at.y) < 160); return Array.from({ length: n }, (_, k) => near[hash(7, k, salt) % near.length]); };
const busy = map.objects.filter((o) => o.type === "stop" && o.properties.kind === "transmikino" && kerbs.some((k) => Math.hypot(k.x - o.x, k.y - o.y) < 200));
for (const [n, at] of [...corners, busy[busy.length >> 1]].entries()) test(`ten calls one after the other among buses and people (${n + 1} of 3): nobody is run over, the lights are on their round again, and the others drive as before`, () => {
  const g = street(at, 40 + n), { emergency, traffic, signals, citizens } = g, [car] = g.cars, own = new Map(traffic.cars.map((c) => [c, c.cruise])), jumped = new Set(), s = [];
  let hurried = 0, crossing = 0, buses = 0;
  const step = () => {
    const before = signals.junctions.map((J) => J.offset);
    g.step();
    signals.junctions.forEach((J, j) => { if (J.offset !== before[j]) jumped.add(j); });
    for (const c of traffic.cars) if (!c.reserved && c.cruise > own.get(c)) hurried++;
    for (let k = 0; k < citizens.count; k++) if (citizens.inStreet(citizens.at(k))) crossing++;
    buses += g.transit.buses.filter((b) => b.placed && Math.hypot(b.x - at.x, b.y - at.y) < 500).length;
  };
  const wait = (ms, done) => { const from = g.t; while (!done() && g.t < from + ms) step(); return g.t - from; };
  for (const to of about(at, 10, n)) {
    wait(10000, () => emergency.call(car, to.x, to.y, g.view));
    const took = wait(90000, () => ["there", "near", "off"].includes(emergency.state(car))) / 1000;
    s.push(/there|near/.test(emergency.state(car)) ? took : Infinity);
    wait(3000, () => false);
    emergency.leave(car);
    const went = wait(120000, () => emergency.state(car) === "off");
    assert.ok(went < 120000 && !car.placed, `still about after ${went} ms, at ${car.x / T | 0},${car.y / T | 0}`);
    assert.deepEqual(g.bad, NONE);
  }
  if (FULL) console.log(s.map((x) => x.toFixed(0)).join(" "), "lights", jumped.size, "hurried", hurried, "crossing", crossing, "buses", buses, "slowest", g.slow.toFixed(1));
  // at the third a queue longer than the eight cells from which the lights hurry stands before one of 33 s
  assert.ok(s.filter((x) => x < Infinity).length >= (n === 2 ? 7 : 9), s.map((x) => x.toFixed(0)).join(" "));
  assert.ok(hurried && crossing > 1000 && (jumped.size || n === 2));
  const offsets = signals.junctions.map((J) => J.offset);
  g.step(60000);
  assert.deepEqual(signals.junctions.map((J) => J.offset), offsets);
  assert.ok(signals.junctions.every((J) => !J.held));
  for (const c of traffic.cars) assert.equal(c.reserved ? own.get(c) : c.cruise, own.get(c));
  assert.deepEqual(g.bad, NONE);
});
test("without a call the traffic is what it would be without it", () => {
  const run = (extra) => {
    const signals = buildSignals(lanes, cols, rows, isCross), traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count: 20, seed: 3, signals, extra }), at = some(1, 2)[0], view = { x: at.x - 422, y: at.y - 217, w: 844, h: 434 }, out = [];
    traffic.setParked(parked);
    const emergency = createEmergency({ traffic, lanes, signals, isCross });
    for (let t = 0; t < 60000; t += STEP) { traffic.update(STEP, at.x, at.y, 1000, 520, t); emergency.update(STEP, t, view); if (Math.round(t / STEP) % 30 === 0) for (const c of traffic.cars.slice(0, 20)) out.push(c.x, c.y, c.speed, c.uid, c.cruise); }
    if (extra.length) assert.deepEqual(traffic.cars.slice(20).map((c) => [c.reserved, c.placed, c.vehicle]), [[true, false, truck], [true, false, police]]);
    return out;
  };
  assert.deepEqual(run([truck, police]), run([]));
});

test("the lights: every junction, for every way in, hurries to that green, but every yellow and the clearing after it last as ever", () => {
  const signals = buildSignals(lanes, cols, rows, isCross), DT = 20, kinds = new Set(), waits = [];
  signals.junctions.forEach((J, j) => { for (const a of J.approaches) for (const left of [false, true]) {
    if ((left ? a.leftAt : a.goAt) < 0) continue;
    const key = `${JSON.stringify(J.phases)} ${a.dir} ${left}`;
    if (kinds.has(key)) continue;
    kinds.add(key);
    const lamps = J.approaches.flatMap((q) => [q.stopNodes.length && [q, false], [q, true]]).map(([q, l]) => ({ q, l, at: l ? q.leftAt : q.goAt, ms: l ? q.leftMs : q.goMs })).filter((l) => l.at >= 0);
    const shown = (l, t) => { const p = ((t + J.offset - l.at) % J.cycle + J.cycle) % J.cycle; return p < l.ms ? 0 : p < l.ms + 2000 ? 1 : 2; };
    // every start of the round
    for (let from = 0; from < J.cycle; from += 500) {
      J.offset = from; signals.release(J);
      const was = lamps.map((l) => shown(l, 0)), since = lamps.map(() => -1e9);
      let got = -1, over = -1;
      const green = lamps.some((l) => l.q === a && l.l === left && shown(l, 0) === 0);
      for (let t = DT; t < 60000 && over < 0; t += DT) {
        signals.favour(J, a.dir, t - DT, DT, () => true, left);
        lamps.forEach((l, i) => {
          const s = shown(l, t);
          if (s === was[i]) return;
          assert.equal(s, (was[i] + 1) % 3, `junction ${j}: from ${was[i]} to ${s}`);
          if (s === 2 && since[i] > 0) assert.ok(t - since[i] >= 2000 - DT, `yellow for ${t - since[i]} ms`);
          if (s === 0) lamps.forEach((o, k) => { if (k !== i && was[k] === 2 && since[k] > 0 && !J.phases.some((p) => [[l, p], [o, p]].every(([x, y]) => (x.l ? y.left : y.go).includes(x.q.dir)))) assert.ok(t - since[k] >= 1000 - DT, `cleared for ${t - since[k]} ms: junction ${j} from ${from} for ${a.dir} ${left}, ${o.q.dir}${o.l} then ${l.q.dir}${l.l} ${JSON.stringify(J.phases)}`); });
          was[i] = s; since[i] = t;
          if (l.q === a && l.l === left) { if (s === 0 && got < 0) got = t; else if (s === 1 && got >= 0) over = t; }
        });
      }
      assert.ok(got < 0 || over - got <= (left ? a.leftMs : a.goMs) + 12000 + DT, `held for ${over - got} ms`);
      if (got > 0 && !green) waits.push(got); // from red or yellow
    }
  } });
  if (FULL) console.log(kinds.size, "ways in; longest wait", Math.max(...waits));
  assert.ok(kinds.size > 8 && Math.max(...waits) < 15000);
  const J = signals.junctions[0], { offset } = J;
  for (let t = 0; t < J.cycle; t += 100) { signals.favour(J, J.approaches[0].dir, t, 100, () => false); assert.equal(J.offset, offset, "somebody is on the crosswalk"); }
});

test("clear: nobody on that junction's crosswalks or stepping onto them, no bus in it or let into it", () => {
  const signals = buildSignals(lanes, cols, rows, isCross), J = signals.junctions.find((q) => isCross(q.cells[0].c, q.cells[0].r - 1) || isCross(q.cells[0].c - 1, q.cells[0].r)), { c, r } = J.cells[0], [x, y] = isCross(c, r - 1) ? [c, r - 1] : [c - 1, r];
  const p = { x: -99, y: -99, tx: 0, ty: 0, move: 0 }, b = { placed: true, s: 0, leg: 0, gate: 0, vehicle: { length: 205 }, line: { legs: [{ gates: [{ J, line: 400, end: 700 }] }] } }, clear = createClear({ lanes, signals, isCross, people: { count: 1, at: () => p }, buses: [b] }), at = { x: x * T + 16, y: y * T + 16 };
  assert.ok(clear(J));
  Object.assign(p, at); assert.ok(!clear(J)); assert.ok(clear(signals.junctions.find((q) => q !== J)));
  Object.assign(p, { x: -99, y: -99, tx: at.x, ty: at.y }); assert.ok(clear(J)); p.move = 1; assert.ok(!clear(J)); p.move = 0;
  b.gate = 1; assert.ok(!clear(J)); b.s = 800; assert.ok(!clear(J)); b.s = 1000; assert.ok(clear(J));
});

test("three at once to one place: no two on top of each other, nor all in one lane where there is another", () => {
  let lanesUsed = 0, all = 0; // not all 18: two that stand, or one and a parked car, may close a street to the third
  // three samples of six: with one, a single late car decided it, at either pace
  for (let v = 0; v < 3; v++) for (const [k, at] of some(6, 1 + 10 * v).entries()) {
    const g = street(at, k + 60 + 100 * v, { extra: [truck, police, police] }), { emergency } = g, state = (c) => emergency.state(c);
    for (const c of g.cars) until(g, 5000, () => emergency.call(c, at.x, at.y, g.view));
    until(g, 80000, () => g.cars.every((c) => ["there", "near"].includes(state(c))));
    const there = g.cars.filter((c) => ["there", "near"].includes(state(c)));
    all += there.length;
    const used = new Set(there.map((c) => { const { x, y, dir } = emergency.stop(c); return `${dir} ${Math.round((dir & 1 ? y : x) / T)}`; }));
    if (FULL) console.log(k, g.cars.map(state).join(" "), [...used].join(", "), JSON.stringify(g.bad));
    if (used.size > 1) lanesUsed++;
    assert.deepEqual(g.bad, NONE);
  }
  assert.ok(all >= 42 && lanesUsed >= 12, `${all} of 54 there, ${lanesUsed} of 18 in more than one lane`);
});

test("five aimed anew in the same frame: one way worked out in each", () => {
  const at = some(40, 1)[9], g = street(at, 10, { extra: [police, police, police, police, police], people: false }), { emergency, traffic, cars } = g;
  for (const car of cars) assert.ok(until(g, 20000, () => emergency.call(car, at.x, at.y, g.view)) < Infinity);
  g.step(1000);
  const routed = new Set(), ever = new Set(), { reroute } = traffic, { update } = emergency;
  let most = 0;
  traffic.reroute = (car) => { routed.add(car); ever.add(car); reroute(car); };
  emergency.update = (...a) => { routed.clear(); update(...a); most = Math.max(most, routed.size); };
  for (const car of cars) emergency.aim(car, at.x + 1500, at.y + 900);
  g.step(12000);
  assert.deepEqual([most, ever.size], [1, 5]);
});

test("five called in the same frame: one way worked out in each", () => {
  let five = 0; // at eight places: at some a street is shut to the last of them, at either pace
  for (let k = 0; k < 8; k++) {
    const at = some(40, 1)[k], g = street(at, 10 + k, { extra: [police, police, police, police, police], people: false }), { emergency, cars } = g;
    const called = () => cars.filter((car) => car.placed).length, all = () => cars.filter((car) => !car.placed && emergency.call(car, at.x, at.y, g.view)).length;
    assert.ok(all() <= 1);
    for (let i = 0; i < 300 && called() < 5; i++) { g.step(); assert.ok(all() <= 1); }
    if (called() === 5) five++;
  }
  assert.ok(five >= 5, `all five at ${five} of 8 places`);
});

test("speed by the call; a point that moves is followed, and the way looked for only when another lane is the nearest", () => {
  const at = some(40, 1)[9], g = street(at, 10, { extra: [police], people: false }), [car] = g.cars, { emergency } = g;
  let looked = 0;
  const { reroute } = g.traffic;
  g.traffic.reroute = (c) => { looked++; reroute(c); };
  assert.ok(emergency.call(car, at.x, at.y, g.view, { speed: 190 }));
  assert.equal(car.cruise, Math.min(190, PACE * Math.sqrt(2 * 400 * (2.25 * T - police.length / 2)))); // no faster than it can stop for, its nose being that far on
  assert.ok(until(g, 80000, () => emergency.state(car) === "there") < 80);
  const first = emergency.stop(car);
  for (let k = 0; k < 60; k++) { emergency.aim(car, at.x + (k % 2), at.y); g.step(); }
  assert.equal(looked, 0);
  assert.deepEqual([emergency.state(car), emergency.stop(car)], ["there", first], "the same place: it stays");
  const to = about(at, 40, 3).find((k) => Math.hypot(k.x - at.x, k.y - at.y) > 150);
  let n = 0;
  for (let k = 0; k <= 300; k++) { emergency.aim(car, at.x + (to.x - at.x) * k / 300, at.y + (to.y - at.y) * k / 300); g.step(); if (car.placed && car.speed > 0) n++; }
  assert.ok(n > 20 && looked > 0 && looked <= 3 * 20, `drove for ${n} frames, looked ${looked} times in 10 s`);
  assert.ok(until(g, 90000, () => emergency.state(car) === "there") < 90, `${emergency.state(car)}`);
  assert.ok(Math.hypot(car.x - to.x, car.y - to.y) < 6 * T);
  assert.deepEqual(g.bad, NONE);
});

test("calm it goes as one car more: no light is hurried nor held, nobody before it is made to hurry; called without it, as ever", () => {
  const at = some(40, 1)[9], g = street(at, 10, { people: false }), [car] = g.cars, { emergency, signals, traffic } = g;
  const offsets = signals.junctions.map((J) => J.offset), own = traffic.cars.map((c) => c.cruise);
  assert.ok(emergency.call(car, at.x, at.y, g.view, { speed: 110, calm: true }));
  assert.ok(until(g, 90000, () => ["there", "near"].includes(emergency.state(car))) < Infinity, emergency.state(car));
  assert.deepEqual(signals.junctions.map((J) => J.offset), offsets);
  assert.ok(signals.junctions.every((J) => !J.held));
  traffic.cars.forEach((c, i) => c.reserved || assert.equal(c.cruise, own[i]));
  const to = some(40, 1)[3];
  assert.ok(emergency.call(car, to.x, to.y, g.view));
  assert.deepEqual([emergency.state(car), emergency.stop(car)], ["coming", null], "another place: neither there nor the old stop");
  let held = false;
  assert.ok(until(g, 90000, () => { held ||= signals.junctions.some((J) => J.held); return ["there", "near"].includes(emergency.state(car)); }) < Infinity, emergency.state(car));
  assert.ok(held || signals.junctions.some((J, j) => J.offset !== offsets[j]), "the lights were not asked");
});

test("where no lane comes near it goes to the nearest, and says so; none at all: false", () => {
  let best = null, far = 0; // the pavement or lawn furthest from a lane, but not so far that none is looked for
  for (let r = 40; r < rows - 40; r += 3) for (let c = 40; c < cols - 40; c += 3) if (kind(c, r) === KIND.WALK) { let d = 30; for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) if (driven[(r + y) * cols + c + x]) d = Math.min(d, Math.hypot(x, y)); if (d > far && d < 13) { far = d; best = { x: c * T + 16, y: r * T + 16 }; } }
  assert.ok(far > 7);
  const g = street(best, 5, { people: false }), [car] = g.cars;
  assert.ok(until(g, 10000, () => g.emergency.call(car, best.x, best.y, g.view)) < 10);
  until(g, 90000, () => g.emergency.state(car) === "near");
  assert.equal(g.emergency.state(car), "near");
  assert.equal(g.emergency.call(g.traffic.cars[0], best.x, best.y, g.view), false, "one of the others");
  const h = street(best, 5, { people: false });
  assert.equal(h.emergency.call(h.cars[0], -90000, -90000, h.view), false);
  assert.equal(h.emergency.state(h.cars[0]), "off");
});

test("off the street: 160 out of the picture when it leaves, at its edge when called off; and one that is taken is off", () => {
  const at = some(40, 1)[3], out = (g, c) => Math.max(Math.abs(c.x - at.x) - HALF[0], Math.abs(c.y - at.y) - HALF[1]);
  for (const [how, least, most] of [["leave", 160, 170], ["cancel", truck.length / 2, truck.length / 2 + 10]]) {
    const g = street(at, 4, { people: false }), [car] = g.cars, { emergency } = g;
    assert.ok(emergency.call(car, at.x, at.y, g.view));
    until(g, 80000, () => emergency.state(car) === "there");
    emergency[how](car);
    assert.deepEqual([emergency.state(car), emergency.stop(car)], ["leaving", null]);
    let last = 0;
    until(g, 120000, () => { if (car.placed) last = out(g, car); return emergency.state(car) === "off"; });
    assert.ok(!car.placed && last > least - 10 && last < most, `${how}: ${last}`);
    assert.ok(until(g, 30000, () => emergency.call(car, at.x, at.y, g.view)) < 30);
    g.traffic.take(car); g.step();
    assert.equal(emergency.state(car), "off");
  }
});
