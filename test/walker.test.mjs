import test from "node:test";
import assert from "node:assert/strict";
import { RUN_SPEED } from "../game/police.mjs";
import { DIRS, dirIndex, createWalker, restOf, kinoCell, KNEE, RAMP_MS } from "../game/walker.mjs";

test("dirIndex covers the 8 unit directions", () => {
  const v = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
  v.forEach(([x, y], i) => assert.equal(dirIndex(x, y), i, DIRS[i]));
});

test("runs after 500 ms held, speed 160", () => {
  const w = createWalker();
  let s = w.update(1, 0, 1, 499);
  assert.equal(s.running, false); assert.equal(s.vx, 80);
  s = w.update(1, 0, 1, 1);
  assert.equal(s.running, true);
  assert.equal(w.update(1, 0, 1, RAMP_MS).vx, 160);
});

test("a turn neither puts off the run nor ends it", () => {
  const w = createWalker({ walkSpeed: 60, runSpeed: RUN_SPEED });
  w.update(1, 0, 1, 400);
  assert.equal(w.update(0, 1, 1, 100).running, true);
  w.update(0, 1, 1, RAMP_MS);
  for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [Math.SQRT1_2, Math.SQRT1_2]]) {
    const s = w.update(x, y, 1, 16);
    assert.ok(s.running && s.strides && Math.abs(Math.hypot(s.vx, s.vy) - RUN_SPEED) < 1e-9, `${x},${y}`);
  }
});

test("strength 0.4 walks at 80 but never runs, even after 5000 ms", () => {
  const w = createWalker();
  let s;
  for (let i = 0; i < 50; i++) s = w.update(1, 0, 0.4, 100);
  assert.equal(s.moving, true); assert.equal(s.running, false); assert.equal(s.vx, 80);
});

test("strength exactly 0.5 never runs; 0.51 runs after 500 ms", () => {
  let w = createWalker(), s;
  for (let i = 0; i < 50; i++) s = w.update(1, 0, 0.5, 100);
  assert.equal(s.running, false);
  w = createWalker();
  assert.equal(w.update(1, 0, 0.51, 499).running, false);
  assert.equal(w.update(1, 0, 0.51, 1).running, true);
});

test("a hold at weak strength does not count toward running", () => {
  const w = createWalker();
  w.update(1, 0, 0.4, 1900);
  assert.equal(w.update(1, 0, 1, 200).running, false);
});

test("release stops at once", () => {
  const w = createWalker();
  w.update(1, 0, 1, 3000);
  const s = w.update(0, 0, 0, 16);
  assert.equal(s.running, false); assert.equal(s.vx, 0); assert.equal(s.vy, 0); assert.equal(s.frame, 0);
});

test("diagonal speed equals straight speed; frames cycle 1-8", () => {
  const w = createWalker();
  const s = w.update(0.7, 0.7, 1, 16);
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 80) < 1e-9);
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(w.update(1, 0, 1, 50).frame);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("a walking cycle takes 514 ms", () => {
  const w = createWalker(), seen = [];
  for (let t = 0; t < 990; t += 10) seen.push(w.update(1, 0, 0.4, 10).frame);
  const starts = seen.flatMap((f, i) => (f === 1 && seen[i - 1] !== 1 ? [i * 10] : []));
  assert.equal(starts.length, 2);
  assert.ok(Math.abs(starts[1] - starts[0] - 514) <= 10, `${starts}`);
});

// Collision (sliding, corners, tunnelling) is tested with the walker in collide.test.mjs.

test("chased he runs at once and keeps running through turns; a weak push still walks", () => {
  const w = createWalker();
  assert.equal(w.update(1, 0, 1, 16, true).running, true);
  assert.equal(w.update(0, 1, 1, RAMP_MS, true).vy, 160);
  assert.equal(w.update(0, 1, 0.3, 16, true).running, false);
  assert.equal(w.update(-1, 0, 1, 16, false).running, false);
});

test("standing he breathes and sways: softly from rest, by little, smoothly, and it ends as he walks", () => {
  const w = createWalker(), out = {}, at = (ms) => ({ ...restOf(ms, out) }), seen = [];
  assert.deepEqual([Math.abs(at(0).sway), at(0).chest], [0, 0]);
  let last = at(0), most = 0;
  for (let ms = 16; ms < 60000; ms += 16) {
    const r = at(ms);
    assert.ok(Math.abs(r.sway - last.sway) < 0.0006 && Math.abs(r.sway) <= 0.02, `${ms}`);
    assert.ok(r.chest >= 0 && r.chest <= 1 && Math.abs(r.chest - last.chest) < 0.05, `${ms}: ${r.chest}`);
    most = Math.max(most, Math.abs(r.sway)); last = r;
  }
  assert.ok(most > 0.006 && most < 0.01, "it shows, and does not bend him");
  // One breath in 2700 ms: empty, in, full, out.
  assert.deepEqual([500, 1850, 3200, 4550].map((ms) => at(ms).chest), [0, 1, 0, 1]);
  assert.ok(at(1250).chest > 0 && at(1250).chest < 1 && at(2400).chest > 0 && at(2400).chest < 1);
  w.update(0, 0, 0, 500); assert.equal(w.update(0, 0, 0, 500).still, 1000);
  assert.equal(w.update(1, 0, 1, 16).still, 0);
});

// A walker that has walked ms in one direction (east), at the real speeds, dt a frame.
function held(ms, dt = 10, w = createWalker({ walkSpeed: 60, runSpeed: RUN_SPEED })) {
  let s;
  for (let t = 0; t < ms; t += dt) s = w.update(1, 0, 1, dt);
  return { w, s };
}

test("walking to running: the speed climbs straight over RAMP_MS, the running cells from the middle on", () => {
  assert.equal(RAMP_MS, 220);
  const { w } = held(490), seen = [];
  for (let t = 0; t <= 300; t += 10) { const s = w.update(1, 0, 1, 10); seen.push([s.vx, s.strides, s.running]); }
  assert.ok(seen.every(([v, , r]) => r && v > 60 && v <= RUN_SPEED), "running is told at the same moment as ever");
  assert.ok(Math.abs(seen[10][0] - (60 + RUN_SPEED) / 2) < 1e-9 && Math.abs(seen[11][0] - seen[10][0] - (RUN_SPEED - 60) * 10 / 220) < 1e-9, "straight");
  assert.equal(seen.at(-1)[0], RUN_SPEED);
  for (const [v, strides] of seen) assert.equal(strides, v >= (60 + RUN_SPEED) / 2 - 1e-9);
  assert.equal(seen.filter(([, s], i) => i && s !== seen[i - 1][1]).length, 1, "one threshold, no flicker");
});

test("a weak push while running: down to walking by the same ramp, not at once", () => {
  const { w } = held(2500), seen = [];
  for (let t = 0; t < 300; t += 10) { const s = w.update(0, 1, 0.4, 10); seen.push([s.vy, s.strides, s.running]); }
  assert.ok(!seen[0][2] && seen[0][0] > RUN_SPEED - 10 && seen[0][1], "still nearly at a run");
  assert.ok(seen.every(([v], i) => !i || v <= seen[i - 1][0]), "only down");
  assert.deepEqual([seen.at(-1)[0], seen.at(-1)[1]], [60, false]);
  assert.equal(seen.filter(([, s], i) => i && s !== seen[i - 1][1]).length, 1);
});

test("letting go stops him at once and he sets off walking at once, chased or not", () => {
  const { w } = held(2500);
  const s = w.update(0, 0, 0, 10);
  assert.deepEqual([s.vx, s.vy, s.strides, s.running], [0, 0, false, false]);
  assert.equal(w.update(1, 0, 1, 10).vx, 60);
  const c = createWalker({ walkSpeed: 60, runSpeed: RUN_SPEED });
  assert.equal(c.update(1, 0, 1, 16, true).vx, 60);
  assert.equal(c.update(1, 0, 1, RAMP_MS, true).vx, RUN_SPEED);
});

test("the step goes on across the change, a run cycle of 8 steps in 450 ms", () => {
  const { w, s: first } = held(300);
  let last = first.frame;
  for (let t = 0; t < 1500; t += 10) {
    const f = w.update(1, 0, 1, 10).frame;
    assert.ok((f - last + 8) % 8 <= 1, `${t}: ${last} to ${f}`);
    last = f;
  }
  const seen = [];
  for (let t = 0; t < 890; t += 10) seen.push(w.update(1, 0, 1, 10).frame);
  const starts = seen.flatMap((f, i) => (f === 1 && i && seen[i - 1] !== 1 ? [i * 10] : []));
  assert.equal(starts.length, 2);
  assert.ok(Math.abs(starts[1] - starts[0] - 450) <= 10, `${starts}`);
});

test("at 16 ms and at 33 ms a frame he gets as far", () => {
  const gone = (dt) => {
    const w = createWalker({ walkSpeed: 60, runSpeed: RUN_SPEED });
    let x = 0, t = 0;
    for (; t + dt <= 3000; t += dt) x += w.update(1, 0, 1, dt).vx * dt / 1000;
    return x + w.update(1, 0, 1, 3000 - t).vx * (3000 - t) / 1000;
  };
  assert.ok(Math.abs(gone(16) - gone(33)) < 2, `${gone(16)} ${gone(33)}`);
});

test("his cell: rows 0-4 a view each, west mirrored; running, the 40 cells from row 5", () => {
  const out = {}, of = (...a) => { const c = kinoCell(...a, out); assert.equal(c, out); return [c.col, c.row, c.mirror]; };
  for (const column of [0, 1, 8, 9, 13, 14, 15]) {
    for (let d = 0; d < 5; d++) assert.deepEqual(of(d, column, false), [column, d, false]);
    for (const d of [5, 6, 7]) assert.deepEqual(of(d, column, false), [column, 8 - d, true]);
  }
  assert.deepEqual(of(0, 1, true), [0, 5, false]);
  assert.deepEqual(of(1, 8, true), [15, 5, false]);
  assert.deepEqual(of(2, 1, true), [0, 6, false]);
  assert.deepEqual(of(4, 8, true), [7, 7, false]);
  assert.deepEqual(of(6, 3, true), [2, 6, true]);
  for (const column of [0, 9, 13, 14, 15]) assert.deepEqual(of(2, column, true), [column, 2, false], "no run cell but of a step");
  // The knee up is after the run cells, one a view.
  for (let d = 0; d < 8; d++) assert.deepEqual(of(d, KNEE, false), [8 + Math.min(d, 8 - d), 7, d > 4]);
});
