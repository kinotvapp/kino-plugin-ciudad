import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { FOV, Z_RUN, placeRadius, keepRadius } from "../game/camera.mjs";
import { clampCamera } from "../game/kit/td-math.mjs";
import { KIND, cityKinds, createCitizens } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";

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
function crossing(lamps = {}) {
  const read = (i, k, t) => { const l = lamps[i]?.[k] ?? 2; return typeof l === "function" ? l(t) : l; };
  return createCrossing({ lanes, cols: SIZE, rows: SIZE, isCross, signals: { ...SIG, stateOf: (i, t) => read(i, 0, t), leftStateOf: (i, t) => read(i, 1, t) } });
}
// A car at the first node of a route given as [c, r, dir] cells, `past` units beyond its centre.
function car(speed, route, { past = 0, vehicle = CAR } = {}) {
  const n = route.map(([c, r, d]) => { const i = lanes.at(c, r, d); assert.ok(i >= 0, `no lane at ${c},${r}`); return i; });
  const [hx, hy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][route[0][2]];
  const x = (route[0][0] + 0.5) * T + hx * past, y = (route[0][1] + 0.5) * T + hy * past;
  return { placed: true, speed, cruise: 150, vehicle, x, y, tx: x, ty: y, hx, hy, to: n[1], ahead: Int32Array.from(n.slice(2)) };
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

// People and traffic as the game runs them, the camera still over a junction. Overlaps are counted once per car and
// crossing. A car placed off screen at full speed just after somebody set off can still reach them (about 1 crossing in
// 1000 over long runs, all from that): traffic.mjs places cars without looking at people.
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
function simulate(junction, seed, looks) {
  const { cols, rows } = map, kinds = cityKinds(map), cross = (c, r) => kinds[r * cols + c] === KIND.CROSS;
  const lanes = buildLanes(cols, rows, laneRoad(map)), signals = buildSignals(lanes, cols, rows, cross);
  const at = signals.junctions[junction].cells[0], cam = { x: 0, y: 0, w: 0, h: 0 };
  clampCamera(cam, at.c * T, at.r * T, Z_RUN, FOV, 2400 / 1080, cols * T, rows * T);
  const half = Math.hypot(cam.w, cam.h) / 2, area = { x: cam.x - cam.w / 2 - 128, y: cam.y - cam.h / 2 - 128, w: cam.w + 256, h: cam.h + 256 };
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, seed, signals }), crossing = createCrossing({ lanes, signals, cols, rows, isCross: cross });
  let clock = 0;
  const citizens = createCitizens({ cols, rows, kinds, seed, mayCross: looks ? (c, r) => crossing.safe(c, r, traffic.cars, clock) : undefined });
  const kino = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, view = { x: cam.x - cam.w / 2, y: cam.y - cam.h / 2, w: cam.w, h: cam.h };
  const since = new Map(), hits = new Set(), box = { x: 0, y: 0, w: 8, h: 8 };
  let crossed = 0;
  citizens.fill(area);
  while (clock < 180000) {
    clock += 16;
    traffic.update(16, cam.x, cam.y, keepRadius(half), placeRadius(half), clock);
    citizens.update(16, kino, area, view);
    for (const p of citizens.order(kino)) {
      if (p === kino) continue;
      if (!cross(Math.floor(p.x / T), Math.floor(p.y / T))) { if (since.delete(p.id)) crossed++; continue; }
      if (!since.has(p.id)) since.set(p.id, clock);
      box.x = p.x - 4; box.y = p.y - 4;
      traffic.cars.forEach((car, i) => { if (car.placed && car.speed > 0 && carOverlaps(car, box)) hits.add(`${p.id} ${since.get(p.id)} ${i}`); });
    }
  }
  return { crossed, overlaps: hits.size };
}

test("real traffic for 3 minutes: people cross and no moving car touches them", () => {
  for (const [junction, seed] of [[8, 1], [17, 2], [34, 3]]) {
    const { crossed, overlaps } = simulate(junction, seed, true);
    assert.ok(crossed > 50, `junction ${junction}: only ${crossed} crossed`);
    assert.equal(overlaps, 0, `junction ${junction}: overlaps in ${crossed} crossings`);
  }
  const blind = simulate(8, 1, false);
  assert.ok(blind.overlaps > 5, `control: ${blind.overlaps} overlaps when nobody looks`);
});
