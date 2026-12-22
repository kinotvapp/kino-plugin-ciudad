// A 5-wide avenue (car lane, busway, median, busway, car lane) on a small city: signals, the buses' timetable
// functions, the crosswalk refuge and traffic, against the same city with the avenue 3 wide.
import test from "node:test";
import assert from "node:assert/strict";
import { buildLanes } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const W = 84, H = 52, T = 32, STEP = 16;
const span = (x, a, n) => x >= a && x < a + n;
// streets [first cell, width, last row]: the ring's sides, two 2-wide, a 3-wide avenue and one that ends at the avenue (a T)
function city(wide) {
  const [top, width] = wide === 5 ? [23, 5] : [24, 3];
  const vert = [[4, 2], [78, 2], [18, 2], [31, 3], [46, 2], [62, 2, top + width - 1]];
  const inX = (c, r) => vert.some(([x, w, end = 47]) => span(c, x, w) && r >= 4 && r <= end);
  const inY = (c, r) => c >= 4 && c < 80 && (span(r, 4, 2) || span(r, 46, 2) || span(r, top, width));
  // two cells of crosswalk before every crossing, on every arm
  const near = (v, a, w) => span(v, a - 2, 2) || span(v, a + w, 2);
  const cwA = (c, r) => span(r, top, width) && !inX(c, r) && vert.some(([x, w]) => near(c, x, w));
  const cwR = (c, r) => (span(r, 4, 2) || span(r, 46, 2)) && !inX(c, r) && vert.some(([x, w]) => near(c, x, w));
  const cwV = (c, r) => inX(c, r) && !inY(c, r) && (near(r, top, width) || near(r, 4, 2) || near(r, 46, 2));
  const refuge = (c, r) => wide === 5 && r === 25 && cwA(c, r);
  const isRoad = (c, r) => (inX(c, r) || inY(c, r)) && !refuge(c, r);
  const isCross = (c, r) => isRoad(c, r) && (cwA(c, r) || cwV(c, r) || cwR(c, r));
  const lanes = buildLanes(W, H, isRoad);
  return { lanes, signals: buildSignals(lanes, W, H, isCross), isCross, top, width };
}
const five = city(5), three = city(3);
const J = (s, c, r) => s.junctions.find((j) => j.cells.some((x) => x.c === c && x.r === r));

test("a crossing of the 5-wide avenue is one junction; same junctions and phases as with it 3 wide", () => {
  assert.equal(five.signals.junctions.length, three.signals.junctions.length);
  for (const c of [4, 18, 31, 46, 62, 78]) assert.equal(J(five.signals, c, 23), J(five.signals, c, 27), `col ${c}`);
  const shape = (s) => s.junctions.map((j) => JSON.stringify(j.phases.map((p) => [p.green, p.go, p.left]))).sort();
  assert.deepEqual(shape(five.signals), shape(three.signals));
});

test("a phase that drives across the 5 cells gets 1 s more of all-red", () => {
  const cross = J(five.signals, 18, 23);
  assert.deepEqual(cross.phases.map((p) => [p.at, p.go]), [[0, [0, 2]], [12000, [1, 3]]]);
  assert.equal(cross.cycle, 23000);
  const tee = J(five.signals, 62, 23); // through, arrow into the stem, stem: the last two cross
  assert.deepEqual(tee.phases.map((p) => p.at), [0, 11000, 19000]);
  assert.equal(tee.cycle, 31000);
  assert.equal(J(five.signals, 18, 4).cycle, 29000); // the ring is as before
});

test("greenAt and nextGreen agree with the lamps, cheaply and exactly far ahead", () => {
  const S = five.signals;
  for (const j of S.junctions) for (const a of j.approaches) {
    const node = a.stopNodes[0];
    for (const t0 of [0, 1234, 3600_000 * 24 * 30]) for (let t = t0; t < t0 + j.cycle; t += 250) {
      assert.equal(S.greenAt(j, a.dir, t), S.stateOf(node, t));
      const n = S.nextGreen(j, a.dir, t);
      assert.ok(n >= t && n - t < j.cycle && S.stateOf(node, n) === 0 && S.stateOf(node, n - 1) === 2, `next ${n} from ${t}`);
      assert.equal(S.nextGreen(j, a.dir, n), n);
    }
  }
  const tee = J(S, 62, 23);
  assert.equal(S.greenAt(tee, 0, 0), 2); // no northbound approach at this T
  assert.equal(S.nextGreen(tee, 0, 0), Infinity);
});

test("the crosswalk has two strips with the refuge between, each granted on its own", () => {
  const { lanes, signals, isCross } = five;
  const crossing = createCrossing({ lanes, signals, cols: W, rows: H, isCross });
  const car = (r) => ({ placed: true, speed: 0, cruise: 150, vehicle: VEHICLES[0], x: 16.5 * T, y: (r + 0.5) * T, tx: 16.5 * T, ty: (r + 0.5) * T, hx: 1, hy: 0, to: lanes.at(17, 27, 1), ahead: new Int32Array(0) });
  assert.equal(isCross(16, 25), false);
  const free = { 23: 0, 24: 0, 26: 0, 27: 0 };
  for (let t = 0; t < 60000; t += 250) for (const r of Object.keys(free)) if (crossing.safe(16, +r, [], t)) free[r]++;
  for (const r in free) assert.ok(free[r] > 0, `row ${r} never granted`);
  // a car standing on one half blocks that half only
  const t = [...Array(240).keys()].map((k) => k * 250).find((x) => crossing.safe(16, 23, [], x) && crossing.safe(16, 27, [], x));
  assert.ok(t !== undefined);
  for (const r of [23, 24]) assert.equal(crossing.safe(16, r, [car(23)], t), false);
  for (const r of [26, 27]) assert.equal(crossing.safe(16, r, [car(23)], t), true);
});

// penetration depth of two cars' bodies (separating axis test)
function depth(a, b) {
  let min = Infinity;
  const sa = Math.sin(a.angle), ca = Math.cos(a.angle), sb = Math.sin(b.angle), cb = Math.cos(b.angle);
  for (const [nx, ny] of [[sa, -ca], [ca, sa], [sb, -cb], [cb, sb]]) {
    const ra = a.vehicle.length / 2 * Math.abs(sa * nx - ca * ny) + a.vehicle.width / 2 * Math.abs(ca * nx + sa * ny);
    const rb = b.vehicle.length / 2 * Math.abs(sb * nx - cb * ny) + b.vehicle.width / 2 * Math.abs(cb * nx + sb * ny);
    min = Math.min(min, ra + rb - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
  }
  return min;
}

function simulate({ lanes, signals }, seed, count, ms = 10 * 60000) {
  const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals });
  const inJ = new Uint8Array(W * H);
  for (const j of signals.junctions) for (const x of j.cells) inJ[x.r * W + x.c] = 1;
  const wait = new Float64Array(count), m = { overlaps: 0, inJunction: 0, maxWait: 0, maxWaitHeavy: 0, moving: 0, frames: 0, onJog: 0 };
  for (let t = 0; t < ms; t += STEP) {
    tr.update(STEP, W * T / 2, H * T / 2, 1e9, 0, t + STEP);
    for (let i = 0; i < count; i++) {
      const c = tr.cars[i];
      if (!c.placed) { wait[i] = 0; continue; }
      m.frames++;
      if (lanes.jogs.has(Math.floor(c.y / T) * W + Math.floor(c.x / T))) m.onJog++;
      if (c.speed > 20) { m.moving++; wait[i] = 0; } else {
        m.maxWait = Math.max(m.maxWait, wait[i] += STEP);
        if (c.vehicle.kind === "heavy") m.maxWaitHeavy = Math.max(m.maxWaitHeavy, wait[i]);
        const h = c.vehicle.length / 2 - 2;
        if ([0, h, -h].some((k) => inJ[Math.floor((c.y + c.hy * k) / T) * W + Math.floor((c.x + c.hx * k) / T)])) m.inJunction++;
      }
      for (let j = i + 1; j < count; j++) {
        const b = tr.cars[j];
        if (b.placed && Math.abs(c.x - b.x) < 90 && Math.abs(c.y - b.y) < 90 && depth(c, b) > 2) m.overlaps++;
      }
    }
  }
  return { ...m, ...tr.stats, fraction: m.moving / m.frames };
}

const gaps = []; // how much less of the time they move on the 5-wide one
for (const seed of [1, 2, 3]) for (const count of [20, 24]) {
  test(`seed ${seed}, ${count} cars, 10 min: the 5-wide avenue flows like the 3-wide one`, () => {
    const a = simulate(three, seed, count), b = simulate(five, seed, count);
    const cycle = Math.max(...five.signals.junctions.map((j) => j.cycle));
    if (process.env.KINO_SIM_FULL) for (const [w, m] of [[3, a], [5, b]]) console.log(`wide ${w} seed ${seed} cars ${count} moving ${(100 * m.fraction).toFixed(1)}% wait ${m.maxWait} heavy ${m.maxWaitHeavy}`);
    assert.equal(b.overlaps, 0, "overlap frames");
    assert.equal(b.redEntries, 0, "red entries");
    assert.equal(b.breakerFires, 0, "breaker fires");
    assert.equal(b.inJunction, 0, "car-frames stopped in a junction");
    gaps.push(a.fraction - b.fraction);
    assert.ok(b.maxWait < cycle + 10000, `longest wait ${b.maxWait}`);
  });
}
// One run differs from the next by up to 0.03 of luck: 0.0225 on average before motorbikes and trucks were in the fleet, 0.0135 with them.
test("... and they move as much of the time, over the six", () => assert.ok(gaps.length === 6 && gaps.reduce((n, g) => n + g) / 6 < 0.025, gaps.map((g) => g.toFixed(3)).join(" ")));

// a lane shift (5 wide to 3 wide mid-avenue) is a pair of bends: it must carry traffic no worse than 3 wide all along.
// shortcut: compared, not bounded: this ring with two junctions starves a car for ~170 s even with no shift (traffic.mjs).
test("traffic drives through a 5-to-3 lane shift", () => {
  const run = (end) => {
    const isRoad = (c, r) => c >= 4 && c < 80 && r >= 4 && r < 48 && (span(c, 4, 2) || span(c, 78, 2) || span(r, 4, 2) || span(r, 46, 2) || span(r, 24, 3) || (c < end && (r === 23 || r === 27)));
    const cw = (c, r) => isRoad(c, r) && (((span(r, 4, 2) || span(r, 46, 2) || span(r, 23, 5)) && (span(c, 6, 2) || span(c, 76, 2))) || ((span(c, 4, 2) || span(c, 78, 2)) && [6, ...(c < end ? [21, 28] : [22, 27]), 44].some((y) => span(r, y, 2))));
    const lanes = buildLanes(W, H, isRoad), signals = buildSignals(lanes, W, H, cw);
    const runs = [1, 2, 3, 4].map((seed) => simulate({ lanes, signals }, seed, 16, 3 * 60000)), all = (k) => runs.reduce((n, q) => n + q[k], 0);
    return { jogs: lanes.jogs.size, onJog: all("onJog"), overlaps: all("overlaps"), breakerFires: all("breakerFires"), redEntries: all("redEntries"), inJunction: all("inJunction"), fraction: all("fraction") / 4, maxWait: all("maxWait") / 4, worst: Math.max(...runs.map((q) => q.maxWait)) };
  };
  const plain = run(4), m = run(40);
  assert.deepEqual([plain.jogs, m.jogs], [0, 4]);
  assert.ok(m.onJog > 500, `car-frames on the shift ${m.onJog}`);
  assert.deepEqual([m.overlaps, m.breakerFires, m.redEntries, m.inJunction], [0, 0, 0, 0]);
  assert.ok(m.fraction >= plain.fraction - 0.03 && m.maxWait <= plain.maxWait * 1.25 && m.worst < 60000, `moving ${m.fraction.toFixed(3)} vs ${plain.fraction.toFixed(3)}, mean longest wait ${m.maxWait} vs ${plain.maxWait}, worst ${m.worst}`);
});
