import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { FOV, Z_RUN, liveZ, placeRadius, keepRadius } from "../game/camera.mjs";
import { clampCamera } from "../game/kit/td-math.mjs";
import { KIND, cityKinds, createCitizens } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { CITY_AT } from "../tools/layout.mjs";

// Two-lane streets at cells 4-5, 14-15 and 24-25 both ways. The junction at 14-15 x 14-15 has crosswalks two cells deep on
// its north (rows 12-13) and south (rows 16-17) arms; row 8 is a crosswalk with no lights, half way up the street. Southbound is column 14, northbound 15, eastbound row 15.
const SIZE = 30, T = 32;
const street = (x) => x % 10 === 4 || x % 10 === 5;
const isCross = (c, r) => (c === 14 || c === 15) && (r === 8 || r === 12 || r === 13 || r === 16 || r === 17);
const lanes = buildLanes(SIZE, SIZE, (c, r) => c < SIZE && r < SIZE && c >= 0 && r >= 0 && (street(c) || street(r)));
const SIG = buildSignals(lanes, SIZE, SIZE, isCross);
const NORTH = lanes.at(14, 11, 2), SOUTH = lanes.at(15, 18, 0), WEST = lanes.at(13, 15, 1);
const MOTO = { length: 22, width: 12 }, CAR = { length: 48, width: 26 };

// lamps: { [stop node]: [straight and right, left] }, each a state or a function of the clock; red if not given.
function crossing(lamps = {}, scene = { lanes, signals: SIG, isCross }) {
  const read = (i, k, t) => { const l = lamps[i]?.[k] ?? 2; return typeof l === "function" ? l(t) : l; };
  return createCrossing({ ...scene, cols: SIZE, rows: SIZE, signals: { ...scene.signals, stateOf: (i, t) => read(i, 0, t), leftStateOf: (i, t) => read(i, 1, t) } });
}
// A car at the first node of a route given as [c, r, dir] cells, `past` units beyond its centre.
function car(speed, route, { past = 0, vehicle = CAR, cruise = 150, on = lanes } = {}) {
  const n = route.map(([c, r, d]) => { const i = on.at(c, r, d); assert.ok(i >= 0, `no lane at ${c},${r}`); return i; });
  const [hx, hy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][route[0][2]];
  const x = (route[0][0] + 0.5) * T + hx * past, y = (route[0][1] + 0.5) * T + hy * past;
  return { placed: true, speed, cruise, vehicle, x, y, tx: x, ty: y, hx, hy, to: n[1], ahead: Int32Array.from(n.slice(2)) };
}
const run = (c, r, dir, n) => Array.from({ length: n }, (_, k) => [c + [0, 1, 0, -1][dir] * k, r + [-1, 0, 1, 0][dir] * k, dir]);

test("the scene has its stop lines", () => {
  for (const i of [NORTH, SOUTH, WEST]) assert.ok(SIG.stopOf[i] >= 0);
});

test("waits while a car approaches on green", () => {
  const cars = [car(150, run(14, 6, 2, 10))];
  assert.equal(crossing({ [NORTH]: [0, 2] }).safe(14, 12, cars, 0), false);
  // Red, but it is still coming fast: not safe either. Far enough away it is.
  assert.equal(crossing().safe(14, 12, cars, 0), false);
  assert.equal(crossing().safe(14, 12, [car(20, run(14, 6, 2, 10))], 0), true);
});

test("crosses on red with the cars halted at the line", () => {
  const cars = [car(0, run(14, 10, 2, 10), { past: 22 }), car(0, run(14, 8, 2, 10), { past: 18 }), car(0, run(15, 19, 0, 10), { past: 22 })];
  const c = crossing();
  for (const col of [14, 15]) for (const r of [12, 13, 16, 17]) assert.equal(c.safe(col, r, cars, 0), true, `${col},${r}`);
});

test("both lamps of every lane through the strip must be red", () => {
  assert.equal(crossing().safe(14, 12, [], 0), true);
  assert.equal(crossing({ [NORTH]: [1, 2] }).safe(14, 12, [], 0), false, "yellow");
  assert.equal(crossing({ [NORTH]: [2, 0] }).safe(14, 12, [], 0), false, "left arrow");
  assert.equal(crossing({ [NORTH]: [0, 2] }).safe(15, 12, [], 0), false, "the other cell of the strip");
  assert.equal(crossing({ [SOUTH]: [0, 2] }).safe(14, 12, [], 0), false, "traffic coming out of the junction");
  assert.equal(crossing({ [WEST]: [0, 0] }).safe(14, 12, [], 0), true, "a lane that does not run through it");
});

test("a crosswalk away from any junction has no lights to obey, only cars", () => {
  const c = crossing(Object.fromEntries(SIG.stopOf.reduce((all, s, i) => (s >= 0 ? [...all, [i, [0, 0]]] : all), [])));
  assert.equal(c.safe(14, 8, [], 0), true);
  assert.equal(c.safe(14, 8, [car(100, run(14, 6, 2, 8))], 0), false);
});

test("refuses when red is about to end", () => {
  const until = (end) => ({ [NORTH]: [(t) => (t < end ? 2 : 0), 2] });
  assert.equal(crossing(until(7400)).safe(14, 12, [], 5000), false);
  assert.equal(crossing(until(7600)).safe(14, 12, [], 5000), true);
});

// The same city with an avenue three cells wide (columns 14-16) crossed where the street is.
test("an avenue three cells wide takes 32 / 30 s longer to cross: lights and cars", () => {
  const wide = (c, r) => c >= 14 && c <= 16 && (r === 12 || r === 13 || r === 16 || r === 17);
  const on = buildLanes(SIZE, SIZE, (c, r) => c < SIZE && r < SIZE && c >= 0 && r >= 0 && ((c >= 14 && c <= 16) || street(r)));
  const scene = { lanes: on, signals: buildSignals(on, SIZE, SIZE, wide), isCross: wide }, stop = on.at(14, 11, 2);
  assert.ok(scene.signals.stopOf[stop] >= 0 && on.at(16, 12, 0) >= 0);
  const until = (end) => crossing({ [stop]: [(t) => (t < end ? 2 : 0), 2] }, scene);
  for (const c of [14, 15, 16]) {
    assert.equal(until(3500).safe(c, 12, [], 0), false, "red ends 3.5 s from now");
    assert.equal(until(3600).safe(c, 12, [], 0), true, "red ends 3.6 s from now");
  }
  // 320 u away at 90 u/s: 3.6 s.
  const coming = (on) => [car(90, run(14, 2, 2, 14), { cruise: 90, on })];
  assert.equal(crossing({}, scene).safe(16, 12, coming(on), 0), false);
  assert.equal(crossing().safe(15, 12, coming(lanes), 0), true, "two cells: there is time");
  // Setting off to 90 u/s, 288 u before a green light and 64 more round the corner.
  const starting = (on) => [car(4, run(4, 15, 1, 12), { cruise: 90, on })];
  assert.equal(crossing({ [on.at(13, 15, 1)]: [0, 2] }, scene).safe(16, 16, starting(on), 0), false);
  assert.equal(crossing({ [WEST]: [0, 2] }).safe(15, 16, starting(lanes), 0), true, "two cells: there is time");
});

test("refuses a car turning into the strip, ignores one going elsewhere or driving away", () => {
  const c = crossing();
  const turning = [[13, 15, 1], [14, 15, 1], [14, 15, 2], ...run(14, 16, 2, 5)];
  assert.equal(c.safe(14, 16, [car(60, turning)], 0), false);
  assert.equal(c.safe(14, 16, [car(60, run(13, 15, 1, 8))], 0), true, "straight on");
  assert.equal(c.safe(14, 16, [car(150, run(14, 19, 2, 5))], 0), true, "driving away");
  assert.equal(c.safe(14, 16, [{ ...car(60, turning), placed: false }], 0), true, "not on the map");
});

test("a car on the strip blocks it even when it stands", () => {
  assert.equal(crossing().safe(15, 12, [car(0, run(14, 12, 2, 8))], 0), false);
  assert.equal(crossing().safe(15, 12, [car(0, run(14, 18, 2, 5))], 0), true);
});

// Traffic may draw a halted car's route again and send it round the corner once it has green.
test("refuses while a car at a green light could still turn into the strip", () => {
  const waiting = [car(0, run(12, 15, 1, 9), { past: 22 })];
  assert.equal(crossing().safe(14, 16, waiting, 0), true, "red");
  assert.equal(crossing({ [WEST]: [0, 2] }).safe(14, 16, waiting, 0), false, "green");
  assert.equal(crossing({ [WEST]: [(t) => (t < 2000 ? 2 : 0), 2] }).safe(14, 16, waiting, 0), false, "green soon");
  assert.equal(crossing({ [WEST]: [0, 2] }).safe(14, 12, waiting, 0), true, "right turns do not lead north");
});

test("a slow car that speeds up counts as coming", () => {
  // 20 u/s would cover 50 u in 2.5 s; the strip is about 190 away, past a turn.
  const route = [[11, 15, 1], [12, 15, 1], [13, 15, 1], [14, 15, 1], [14, 15, 2], ...run(14, 16, 2, 5)];
  assert.equal(crossing({ [WEST]: [0, 2] }).safe(14, 16, [car(20, route, { vehicle: MOTO })], 0), false);
  assert.equal(crossing().safe(14, 16, [car(20, route, { vehicle: MOTO })], 0), true, "held by a red");
});

// People and traffic as the game runs them, the camera still over a junction. Counted once per car and crossing: moving
// cars that touch somebody who was let across. Not counted: cars put on the map after that, off screen and at full
// speed, which can reach people near the edge (traffic.mjs places them without looking at people).
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
// junction: its first cell [c, r] in the city; junction numbers move when the map grows.
function simulate({ junction, seed, count = 20, looks = true, parked = [] }) {
  const { cols, rows } = map, kinds = cityKinds(map), cross = (c, r) => kinds[r * cols + c] === KIND.CROSS;
  const lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), signals = buildSignals(lanes, cols, rows, cross);
  const at = signals.junctions.map((j) => j.cells[0]).find((k) => k.c === junction[0] + CITY_AT[0] && k.r === junction[1] + CITY_AT[1]), cam = { x: 0, y: 0, w: 0, h: 0 };
  clampCamera(cam, at.c * T, at.r * T, liveZ(Z_RUN), FOV, 2400 / 1080, cols * T, rows * T);
  const half = Math.hypot(cam.w, cam.h) / 2, area = { x: cam.x - cam.w / 2 - 128, y: cam.y - cam.h / 2 - 128, w: cam.w + 256, h: cam.h + 256 };
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, seed, count, signals }), crossing = createCrossing({ lanes, signals, cols, rows, isCross: cross });
  traffic.setParked(parked);
  let clock = 0, rounds = 0;
  const wasOut = traffic.cars.map(() => false); // going round a parked one
  const citizens = createCitizens({ cols, rows, kinds, seed, perSector: 3, mayCross: looks ? (c, r) => crossing.safe(c, r, traffic.cars, clock) : undefined });
  const kino = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, view = { x: cam.x - cam.w / 2, y: cam.y - cam.h / 2, w: cam.w, h: cam.h };
  // let: when each person on their way across was let onto the crosswalk; placed: when each car was last put on the map
  const letAt = new Map(), hits = new Set(), box = { x: 0, y: 0, w: 8, h: 8 }, placed = traffic.cars.map(() => ({ at: 0, x: 0, y: 0 }));
  const crossed = { 2: 0, 3: 0 }, width = (c, r) => { let n = 1; for (const [dc, dr] of [[1, 0], [0, 1]]) { let k = 1; for (let i = 1; cross(c + dc * i, r + dr * i); i++) k++; for (let i = 1; cross(c - dc * i, r - dr * i); i++) k++; n = Math.max(n, k); } return n; };
  citizens.fill(area);
  while (clock < 180000) {
    clock += 16;
    traffic.update(16, cam.x, cam.y, keepRadius(half), placeRadius(half), clock);
    traffic.cars.forEach((car, i) => { const p = placed[i]; if (Math.hypot(car.x - p.x, car.y - p.y) > 30) p.at = clock; p.x = car.x; p.y = car.y; const out = car.placed && !car.arc && Math.hypot(car.x - car.tx, car.y - car.ty) > 8; if (out && !wasOut[i]) rounds++; wasOut[i] = out; });
    citizens.update(16, kino, area, view);
    for (const p of citizens.order(kino)) {
      if (p === kino) continue;
      const c = Math.floor(p.x / T), r = Math.floor(p.y / T);
      if (!cross(c, r)) {
        const tc = Math.floor(p.tx / T), tr = Math.floor(p.ty / T);
        if (p.move !== 1 || !cross(tc, tr)) { const l = letAt.get(p.id); if (l?.on) crossed[l.width]++; letAt.delete(p.id); }
        else if (!letAt.has(p.id)) letAt.set(p.id, { at: clock, on: false, width: width(tc, tr) });
        continue;
      }
      const l = letAt.get(p.id);
      l.on = true; box.x = p.x - 4; box.y = p.y - 4;
      traffic.cars.forEach((car, i) => { if (car.placed && car.speed > 0 && placed[i].at <= l.at && carOverlaps(car, box)) hits.add(`${p.id} ${l.at} ${i}`); });
    }
  }
  return { crossed, overlaps: hits.size, rounds };
}

test("real traffic for 3 minutes: people cross and no moving car touches them", () => {
  // The last two are by avenues three cells wide, with seeds in which cars that set off late reach the last lane if
  // people allow only the time for two cells: tried so (more = 0 in crossing.mjs), 8 of seeds 1 to 40 catch it at the first, on Avenida Caracas, only 19 at the other.
  // They have to be looked for again whenever the lights or the traffic change.
  for (const [junction, seed, count, avenue] of [[[56, 16], 1, 20, 0], [[91, 30], 2, 20, 0], [[20, 70], 3, 20, 0], [[56, 55], 33, 40, 1], [[56, 94], 19, 20, 1]]) {
    const { crossed, overlaps } = simulate({ junction, seed, count });
    assert.ok(crossed[2] > 50 && crossed[3] >= avenue * 30, `junction ${junction}: only ${JSON.stringify(crossed)} crossed`);
    assert.equal(overlaps, 0, `junction ${junction}: overlaps in ${JSON.stringify(crossed)} crossings`);
  }
  const blind = simulate({ junction: [56, 16], seed: 1, looks: false });
  assert.ok(blind.overlaps > 5, `control: ${blind.overlaps} overlaps when nobody looks`);
});

// A car that goes round a parked one drives on the other side of the road; its route (tx, ty, to, ahead) stays in its lane.
test("a car on the wrong side of the road counts: over the strip, and coming to it", () => {
  const wrong = (c) => ({ ...c, x: c.x + T }), c = crossing(); // southbound, in the northbound lane
  for (const col of [14, 15]) {
    assert.equal(c.safe(col, 12, [wrong(car(0, run(14, 12, 2, 8)))], 0), false, `${col}: it stands on the strip`);
    assert.equal(c.safe(col, 8, [wrong(car(70, run(14, 3, 2, 9)))], 0), false, `${col}: it comes to the crosswalk with no lights`);
    assert.equal(c.safe(col, 8, [wrong(car(70, run(14, 11, 2, 9)))], 0), true, `${col}: it drives away`);
  }
});

// Junctions and parking places from the lane graph: a street with room for somebody to go round before the stop line, six cells
// from it, on as many arms as there are.
test("with cars parked in the lanes near the crosswalks, cars go round them and touch nobody who was let across", () => {
  const { cols, rows } = map, kinds = cityKinds(map), lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), { nodes } = lanes;
  const signals = buildSignals(lanes, cols, rows, (c, r) => kinds[r * cols + c] === KIND.CROSS), inJ = new Set(signals.junctions.flatMap((j) => j.cells.map((k) => k.r * cols + k.c)));
  const plain = (i) => i >= 0 && !inJ.has(nodes[i].r * cols + nodes[i].c) && nodes[i].next.length === 1 && nodes[i].prev.length === 1 && nodes[nodes[i].next[0]].dir === nodes[i].dir && nodes[nodes[i].prev[0]].dir === nodes[i].dir;
  const places = signals.junctions.filter((j) => j.cells.every((k) => k.c > 20 && k.r > 10 && k.c < cols - 20 && k.r < rows - 10)).map((j) => ({ cell: j.cells[0], parked: j.approaches.flatMap(({ dir, stopNodes: [stop] }) => {
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir], [lx, ly] = [[0, -1], [1, 0], [0, 1], [-1, 0]][(dir + 3) % 4], n = nodes[stop];
    for (let k = 0; k <= 12; k++) if (!plain(lanes.at(n.c - dx * k, n.r - dy * k, dir)) || lanes.at(n.c - dx * k + lx, n.r - dy * k + ly, (dir + 2) % 4) < 0) return [];
    return [{ x: (n.c - dx * 6 + 0.5) * T, y: (n.r - dy * 6 + 0.5) * T, w: 48, h: 26, angle: dir * Math.PI / 2, kind: "car" }];
  }) })).filter((p) => p.parked.length >= 2);
  assert.ok(places.length >= 4, `${places.length} junctions`);
  let rounds = 0, crossed = 0;
  for (let k = 0; k < 4; k++) {
    const { cell, parked } = places[Math.floor(k * places.length / 4)], m = simulate({ junction: [cell.c - CITY_AT[0], cell.r - CITY_AT[1]], seed: k + 1, parked });
    assert.equal(m.overlaps, 0, `junction ${cell.c},${cell.r}: overlaps in ${JSON.stringify(m.crossed)} crossings`);
    rounds += m.rounds; crossed += m.crossed[2] + m.crossed[3];
  }
  assert.ok(rounds >= 10 && crossed > 200, `${rounds} went round, ${crossed} crossed`);
});

test("a car about to be put on the street endangers whoever is on a crosswalk it touches or gets to, or is stepping onto it; nobody else", () => {
  const c = crossing(), at = (x, y, o = {}) => ({ x: (x + 0.5) * T, y: (y + 0.5) * T, tx: (x + 0.5) * T, ty: (y + 0.5) * T, move: 0, ...o }), people = (...list) => ({ count: list.length, at: (i) => list[i] });
  const coming = car(150, run(14, 5, 2, 6)), leaving = car(150, run(14, 10, 2, 2)), onIt = car(0, run(14, 8, 2, 3));
  assert.equal(c.endangers(coming, people(at(15, 8)), 0), true);
  assert.equal(c.endangers(coming, people(at(13, 8, { move: 1, tx: 14.5 * T })), 0), true, "stepping onto it");
  assert.equal(c.endangers(coming, people(at(13, 8)), 0), false, "waiting beside it");
  assert.equal(c.endangers(coming, people(at(5, 5), at(14, 5)), 0), false, "elsewhere");
  assert.equal(c.endangers(coming, people(), 0), false);
  assert.equal(c.endangers(leaving, people(at(15, 8)), 0), false);
  assert.equal(c.endangers(onIt, people(at(15, 8)), 0), true, "it stands on it");
});

// A street down columns 14 and 15 with a crosswalk two cells deep in the middle of a block, and one at a light.
const MID = (c, r) => (c === 14 || c === 15) && (r === 20 || r === 21);
test("where there are no lights: who waits at the kerb is seen, who is on it more so; Kino at its end too, unless he only stands there", () => {
  const scene = { lanes, signals: SIG, isCross: (c, r) => isCross(c, r) || MID(c, r) }, c = crossing({}, scene), k = (x, y) => y * SIZE + x, z = c.zoneOf(k(14, 20));
  assert.ok(z >= 0 && [[15, 20], [14, 21], [15, 21]].every(([x, y]) => c.zoneOf(k(x, y)) === z), "both rows are one crosswalk");
  assert.equal(c.zoneOf(k(14, 12)), -1, "at a light");
  // Another one, far from it (row 8): near each of them, not between or beside the two.
  assert.ok(c.near(14.5 * T, 20 * T, 50) && c.near(15 * T, 8.5 * T, 50) && !c.near(15 * T, 14 * T, 50) && !c.near(9 * T, 14 * T, 50));
  const at = (x, y, o) => ({ x: (x + 0.5) * T, y: (y + 0.5) * T, tx: (x + 0.5) * T, ty: (y + 0.5) * T, move: 0, curb: -1, ...o }), look = (list, kino = null, ms = 16) => { c.watch({ count: list.length, at: (i) => list[i] }, kino, ms); return c.wanted(z); };
  assert.deepEqual([look([]), look([at(13, 20)]), look([at(13, 20, { curb: k(14, 20) })]), look([at(13, 21, { move: 1, tx: 14.5 * T })]), look([at(15, 20, { move: 1 })]), look([at(15, 20)])], [0, 0, 1, 2, 2, 0]);
  const EAST = 2, SOUTH = 0, kino = { x: 14 * T - 10, y: 20.5 * T, vx: 0, vy: 0, dir: EAST };
  assert.equal(look([], kino), 1);
  for (let t = 0; t < 7000; t += 100) look([], kino, 100);
  assert.equal(look([], kino), 0, "he only stands there");
  assert.equal(look([], { ...kino, vx: 60 }), 1, "he moves");
  // Along the pavement, not facing it: for a moment; and on it he counts until he has stood there for a while.
  look([]);
  assert.equal(look([], { ...kino, vy: 60, dir: SOUTH }), 1, "he has just come");
  for (let t = 0; t < 2000; t += 100) look([], { ...kino, vy: 60, dir: SOUTH }, 100);
  assert.equal(look([], { ...kino, vy: 60, dir: SOUTH }), 0, "he goes by");
  assert.equal(look([], { ...kino, dir: EAST }), 1, "he turns to the street");
  for (let t = 0; t < 3500; t += 100) assert.equal(look([], { ...kino, x: 14.5 * T, vy: 0 }, 100), 2);
  for (let t = 0; t < 1000; t += 100) look([], { ...kino, x: 14.5 * T }, 100);
  assert.equal(look([], { ...kino, x: 14.5 * T }), 0, "he stands about on it");
  assert.equal(look([], { ...kino, x: 14.5 * T, vx: 60 }), 2);
  look([]);
  assert.deepEqual([look([], { ...kino, x: 14 * T - 40 }), look([], { ...kino, x: 14 * T + 4 }), look([], { ...kino, y: 19 * T })], [0, 2, 0]);
});

test("a car that gives way there does not count as coming; one that does not, does", () => {
  const scene = { lanes, signals: SIG, isCross: (c, r) => isCross(c, r) || MID(c, r) }, c = crossing({}, scene), a = car(150, run(14, 15, 2, 9), { on: lanes }), z = c.zoneOf(20 * SIZE + 14);
  assert.equal(c.safe(14, 20, [a], 0), false);
  a.yieldTo = z; assert.equal(c.safe(14, 20, [a], 0), true);
  assert.equal(c.safe(14, 20, [a, { ...a, yieldTo: -1 }], 0), false, "the next one does not");
  a.y = a.ty = 20 * T; assert.equal(c.safe(14, 20, [a], 0), false, "it is on it");
});
