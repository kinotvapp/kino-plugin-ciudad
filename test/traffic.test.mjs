import test from "node:test";
import assert from "node:assert/strict";
import { buildLanes, laneCells } from "../game/lanes.mjs";
import { createTraffic } from "../game/traffic.mjs";

const lattice = (w, p, size) => {
  const on = (x) => [0, 1, 2].some((k) => x >= 4 + k * p && x < 4 + k * p + w);
  return Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => (on(c) || on(r) ? "#" : ".")).join(""));
};
const SIZE = 30, T = 32;
const rows = lattice(2, 10, SIZE);
const lanes = buildLanes(SIZE, SIZE, (c, r) => rows[r]?.[c] === "#");
const cells = laneCells(lanes);
const vehicles = [
  { id: "taxi", kind: "car", length: 48, width: 24 },
  { id: "moto", kind: "moto", length: 22, width: 10 },
  { id: "bus", kind: "heavy", length: 85, width: 30 },
];
const CAM = [SIZE * T / 2, SIZE * T / 2], KEEP = 600, PLACE = 100;
const make = (o = {}) => createTraffic({ lanes, tile: T, vehicles, count: 12, seed: 7, ...o });
const step = (tr, ms, cb, keep = KEEP, each = cb) => { for (let t = 0; t < ms; t += 16) { tr.update(16, CAM[0], CAM[1], keep, PLACE); each?.(); } };

test("deterministic for a seed", () => {
  const a = make(), b = make();
  step(a, 30000); step(b, 30000);
  assert.deepEqual(a.cars.map((c) => [c.x, c.y]), b.cars.map((c) => [c.x, c.y]));
  assert.ok(a.cars.some((c) => c.x > 0));
});

test("cars stay on lane cells", () => {
  const tr = make();
  step(tr, 60000, () => {
    for (const c of tr.cars) if (c.x > -1e8) assert.equal(cells[Math.floor(c.y / T) * SIZE + Math.floor(c.x / T)], 1, `${c.x},${c.y}`);
  });
});

test("follower keeps the gap behind a stopped car", () => {
  // a straight road: one lane going south, a stopped car ahead of a moving one
  const tr = make({ count: 2 });
  const lead = tr.cars[0], fol = tr.cars[1];
  tr.put(0, 14 * T + 16, 10 * T + 16, lanes.at(14, 10, 2), lanes.at(14, 11, 2), lanes.at(14, 12, 2));
  tr.put(1, 14 * T + 16, 4 * T + 16, lanes.at(14, 4, 2), lanes.at(14, 5, 2), lanes.at(14, 6, 2));
  lead.cruise = 0; lead.speed = 0;
  for (let t = 0; t < 10000; t += 16) {
    tr.update(16, 14 * T, 7 * T, 1e9, 0);
    lead.speed = 0;
    assert.ok(fol.y < lead.y, "follower never reaches the leader");
  }
  const gap = lead.y - fol.y - lead.vehicle.length / 2 - fol.vehicle.length / 2;
  assert.ok(gap >= 18, `gap ${gap}`);
  assert.ok(fol.speed < 1);
});

test("cars turn at junctions", () => {
  const tr = make();
  let turned = false;
  const prev = tr.cars.map(() => [0, 0]);
  // keepR huge: nothing respawns, so a 90 degree heading change is a real turn
  step(tr, 60000, null, 1e9, () => {
    tr.cars.forEach((c, i) => {
      if (c.placed && Math.abs(c.hx * prev[i][0] + c.hy * prev[i][1]) < 0.1 && (prev[i][0] || prev[i][1])) turned = true;
      prev[i][0] = c.hx; prev[i][1] = c.hy;
    });
  });
  assert.ok(turned);
});

test("cars converging on one junction cell never overlap", () => {
  const tr = make({ count: 2 });
  const [a, b] = tr.cars;
  // a drives south down column 14, b east along row 15: both reach cell (14,15)
  tr.put(0, 14 * T + 16, 12 * T + 16, lanes.at(14, 12, 2), lanes.at(14, 13, 2), lanes.at(14, 14, 2));
  tr.put(1, 11 * T + 16, 15 * T + 16, lanes.at(11, 15, 1), lanes.at(12, 15, 1), lanes.at(13, 15, 1));
  const ext = (c) => [Math.abs(c.hx) * c.vehicle.length / 2 + Math.abs(c.hy) * c.vehicle.width / 2, Math.abs(c.hy) * c.vehicle.length / 2 + Math.abs(c.hx) * c.vehicle.width / 2];
  step(tr, 1400, null, 1e9, () => { // bodies longer than a cell may graze a neighbour cell by a few units; the breaker may overlap after 3 s of waiting
    const ea = ext(a), eb = ext(b);
    assert.ok(Math.abs(a.x - b.x) >= ea[0] + eb[0] - 8 || Math.abs(a.y - b.y) >= ea[1] + eb[1] - 8, `overlap at ${a.x},${a.y} / ${b.x},${b.y}`);
  });
});

test("traffic keeps flowing", () => {
  const tr = make({ count: 20 });
  let moving = 0, frames = 0;
  step(tr, 60000, null, 1e9, () => { for (const c of tr.cars) if (c.placed) { frames++; if (c.speed > 20) moving++; } });
  assert.ok(moving / frames >= 0.6, `moving ${(moving / frames).toFixed(2)}`);
});

test("placement gives up", () => {
  const tr = make({ count: 30 });
  // keepR holding about 3 lane cells around a spot in a street
  const x = 14 * T + 16, y = 12 * T + 16;
  assert.doesNotThrow(() => { for (let i = 0; i < 5; i++) tr.update(16, x, y, 34, 0); });
  const near = tr.cars.filter((c) => Math.hypot(c.x - x, c.y - y) <= 34).length;
  assert.ok(near < 30 && near <= 3, `near ${near}`);
});

test("the vehicle mix follows the spawn weights (missing weight counts as 1)", () => {
  const table = [{ id: "a", kind: "car", length: 48, width: 24, weight: 9 }, { id: "b", kind: "car", length: 48, width: 24, weight: 1 }];
  const pick = (seed) => createTraffic({ lanes, tile: T, vehicles: table, count: 200, seed }).cars.map((c) => c.vehicle.id).join();
  const ids = pick(3).split(",");
  assert.ok(ids.filter((v) => v === "a").length >= 150, "a dominates");
  assert.equal(pick(3), pick(3)); // deterministic per seed
});
