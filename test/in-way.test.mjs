import test from "node:test";
import assert from "node:assert/strict";
import { carOverlaps } from "../game/hit.mjs";
import { createInWay } from "../game/in-way.mjs";
import { buildLanes } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

test("Kino in the way: braked for while he moves and for 6 s after that; then as something parked, until he moves or is gone; on the pavement never", () => {
  const log = [], kept = new Set();
  let road = true, ob = "none";
  const inWay = createInWay({ setObstacle: (b) => { ob = b; }, giveBack: (t) => { if (road) { kept.add(t); log.push(t); } return road; }, take: (t) => kept.delete(t) }), box = { x: 100, y: 200, w: 48, h: 26 };
  const run = (ms, each = () => {}) => { for (let t = 0; t < ms; t += 16) { each(); inWay.update(16, box); } };
  run(5000, () => { box.x += 2; });
  assert.deepEqual([ob, inWay.parked], [box, false]);
  run(5900); assert.equal(ob, box);
  run(300);
  assert.deepEqual([ob, inWay.parked, kept.size, log.length], [null, true, 1, 1]);
  assert.deepEqual(log[0], { x: box.x + 24, y: 213, w: 48, h: 26, angle: Math.PI / 2 });
  run(20000); assert.equal(log.length, 1);
  box.y += 3; run(16);
  assert.deepEqual([ob, inWay.parked, kept.size], [box, false, 0]);
  run(6200); inWay.update(16, null);
  assert.deepEqual([ob, inWay.parked, kept.size], [null, false, 0], "he is on a bus");
  road = false; run(20000);
  assert.deepEqual([ob, inWay.parked, log.length], [box, false, 2]);
});

// A long street down columns 4 and 5 between two junctions.
const T = 32, LONG = 40, wide = (x) => x === 4 || x === 5 || x === 34 || x === 35;
const lanes = buildLanes(LONG, LONG, (c, r) => c >= 0 && r >= 0 && c < LONG && r < LONG && (wide(c) || wide(r))), lit = buildSignals(lanes, LONG, LONG, () => false), green = { ...lit, stateOf: (i) => (lit.stopOf[i] >= 0 ? 0 : -1), leftStateOf: (i) => (lit.stopOf[i] >= 0 ? 0 : -1) };
test("whoever goes round him, wherever in the lane he stands, on foot or in a car, is past him with its tail before it comes back: nobody is touched", () => {
  const passed = {};
  for (const id of ["taxi", "suv-black", "motorbike"]) for (const [w, h] of [[8, 8], [26, 48]]) for (let off = -14; off <= 17; off++) for (const dt of off % 5 ? [16] : [16, 50, 100]) {
    const traffic = createTraffic({ lanes, tile: T, vehicles: [VEHICLES.find((v) => v.id === id)], count: 1, seed: 3, signals: green }), inWay = createInWay(traffic), [car] = traffic.cars;
    const x = 4 * T + 16 - off, y = 20 * T, box = { x: x - w / 2, y: y - h / 2, w, h }; // off: to the right of the lane's middle, which goes down
    if (box.x + w <= 4 * T + 1) continue; // on the pavement
    traffic.put(0, 4 * T + 16, 10 * T + 16, lanes.at(4, 10, 2), lanes.at(4, 11, 2), lanes.at(4, 12, 2));
    let gone = false;
    for (let t = dt; t < 40000 && !gone; t += dt) {
      inWay.update(dt, box); traffic.update(dt, 20 * T, 20 * T, 1e9, 0, t);
      gone = car.y > 26 * T;
      assert.ok(!carOverlaps(car, box), `${id} into ${w}x${h} at ${off}, ${dt} ms: at ${(car.x / T).toFixed(2)},${(car.y / T).toFixed(2)}`);
    }
    const k = `${id} ${w}`; passed[k] = (passed[k] ?? 0) + (gone ? 1 : 0);
  }
  for (const [k, n] of Object.entries(passed)) assert.ok(n >= 25, `${k}: only ${n} got past`);
});
