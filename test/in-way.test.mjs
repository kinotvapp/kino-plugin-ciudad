import test from "node:test";
import assert from "node:assert/strict";
import { createInWay } from "../game/in-way.mjs";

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
