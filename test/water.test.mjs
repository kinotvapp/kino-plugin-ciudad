import test from "node:test";
import assert from "node:assert/strict";
import { createDip } from "../game/water.mjs";

const lake = () => createDip({ rects: [{ x: 100, y: 100, w: 50, h: 40 }, { x: 150, y: 110, w: 10, h: 10 }] });
const run = (dip, ms, x, y) => { let ev = null; for (let t = 0; t < ms; t += 16) ev = dip.update(16, x, y) ?? ev; return ev; };

test("defaults", () => {
  const dip = lake();
  assert.deepEqual([dip.damage, dip.sink, dip.sinking], [30, 0, false]);
});

test("splashes when the centre enters any rect, once", () => {
  const dip = lake();
  assert.equal(dip.update(16, 99.9, 120), null);
  assert.equal(dip.update(16, 100, 120), "splash");
  assert.equal(dip.sinking, true);
  assert.equal(dip.update(16, 101, 120), null);
  const other = lake();
  assert.equal(other.update(16, 155, 115), "splash");
});

test("sinks in 700 ms, wherever he is told to be, then comes back", () => {
  const dip = lake();
  dip.update(16, 20, 20);
  dip.update(16, 120, 120);
  assert.equal(dip.update(350, 0, 0), null);
  assert.equal(dip.sink, 0.5);
  assert.equal(dip.update(349, 0, 0), null);
  assert.equal(dip.update(1, 0, 0), "back");
  assert.deepEqual([dip.sink, dip.sinking], [1, false]);
  assert.deepEqual([dip.spot.x, dip.spot.y], [20, 20]);
  assert.equal(dip.update(16, 20, 20), null);
  assert.equal(dip.sink, 0);
});

test("goes back to the last spot 14 u or more from the water, not to the edge", () => {
  const dip = lake(), spot = dip.spot;
  dip.update(16, 40, 120);
  dip.update(16, 86, 120); // 14 away: still safe
  dip.update(16, 86.1, 120);
  dip.update(16, 92, 94); // 10 from the corner
  assert.equal(dip.update(16, 100, 120), "splash");
  assert.equal(dip.update(700, 100, 120), "back");
  assert.deepEqual([spot.x, spot.y], [86, 120]);
  assert.equal(dip.spot, spot, "one object, reused");
});

test("with no safe spot yet, the first dry one serves", () => {
  const dip = lake();
  dip.update(16, 95, 120);
  dip.update(16, 98, 120);
  dip.update(16, 120, 120);
  assert.deepEqual([dip.spot.x, dip.spot.y], [95, 120]);
});

test("no water, no splash", () => {
  const dip = createDip({ rects: [] });
  assert.equal(run(dip, 1000, 0, 0), null);
});

test("after coming back the stick is ignored until it has been let go once", () => {
  const dip = lake();
  assert.equal(dip.steer(1), 1);
  dip.update(16, 20, 20);
  dip.update(16, 120, 120);
  assert.equal(dip.update(700, 120, 120), "back");
  assert.equal(dip.steer(1), 0);
  assert.equal(dip.steer(0.4), 0);
  assert.equal(dip.steer(0), 0);
  assert.equal(dip.steer(0.8), 0.8);
});
