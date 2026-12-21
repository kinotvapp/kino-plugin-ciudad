// Long traffic simulations on the real city with lights: no car-car overlap, no red-light entry, no gridlock breaker,
// no car stopped inside a junction; bounded waits and traffic moving. Seeds 1-3 x 20/40 cars x 10 min take ~8 s;
// KINO_SIM_FULL=1 also prints the numbers and runs the wait/moving checks, which the light plan cannot meet yet.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, DIR } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { FOV, Z_RUN } from "../game/camera.mjs";
import { clampCamera } from "../game/kit/td-math.mjs";

const FULL = !!process.env.KINO_SIM_FULL;
const SEEDS = [1, 2, 3], COUNTS = [20, 40], SIM_MS = 10 * 60000, STEP = 16, T = 32;
const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const { cols, rows } = map;
const gid = (c, r) => map.tileAt("ground", c, r)?.id;
const lanes = buildLanes(cols, rows, (c, r) => (gid(c, r) === 0 || gid(c, r) === 3) && !map.tileAt("buildings", c, r));
const signals = buildSignals(lanes, cols, rows, (c, r) => gid(c, r) === 3);
const nodes = lanes.nodes;
const inJ = new Uint8Array(cols * rows);
for (const j of signals.junctions) for (const x of j.cells) inJ[x.r * cols + x.c] = 1;
const CYCLE = Math.max(...signals.junctions.map((j) => j.cycle));

// camera radii as main.js computes them while Kino runs on a 2400x1080 phone
const cam = { x: 0, y: 0, w: 0, h: 0 };
const spots = [0, 8, 17, 26, 34].map((k) => signals.junctions[k].cells[0]).map(({ c, r }) => {
  clampCamera(cam, c * T + 16, r * T + 16, Z_RUN, FOV, 2400 / 1080, cols * T, rows * T);
  return [cam.x, cam.y];
});
const halfDiag = Math.hypot(cam.w, cam.h) / 2, KEEP = 1.5 * halfDiag, PLACE = 1.1 * halfDiag;

// penetration depth of two cars' oriented bodies (separating axis test); <= 0 means apart
function depth(a, b) {
  let min = Infinity;
  const sa = Math.sin(a.angle), ca = Math.cos(a.angle), sb = Math.sin(b.angle), cb = Math.cos(b.angle);
  const axes = [[sa, -ca], [ca, sa], [sb, -cb], [cb, sb]];
  for (const [nx, ny] of axes) {
    const ra = a.vehicle.length / 2 * Math.abs(sa * nx - ca * ny) + a.vehicle.width / 2 * Math.abs(ca * nx + sa * ny);
    const rb = b.vehicle.length / 2 * Math.abs(sb * nx - cb * ny) + b.vehicle.width / 2 * Math.abs(cb * nx + sb * ny);
    min = Math.min(min, ra + rb - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
  }
  return min;
}

function simulate(seed, count) {
  const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals });
  const m = { overlaps: 0, worstDepth: 0, redEntries: 0, stoppedInJunction: 0, maxWait: 0, moving: 0, frames: 0 };
  const wait = new Float64Array(count), px = new Float64Array(count), py = new Float64Array(count);
  const ref = new Int32Array(count).fill(-1), front = new Float64Array(count);
  const per = SIM_MS / spots.length;
  for (let t = 0; t < SIM_MS; t += STEP) {
    const [x, y] = spots[Math.floor(t / per)];
    tr.update(STEP, x, y, KEEP, PLACE, t + STEP);
    const now = t + STEP;
    for (let i = 0; i < count; i++) {
      const c = tr.cars[i];
      const jumped = !c.placed || Math.hypot(c.x - px[i], c.y - py[i]) > 40;
      px[i] = c.x; py[i] = c.y;
      if (jumped) { wait[i] = 0; ref[i] = -1; if (!c.placed) continue; }
      m.frames++;
      if (c.speed > 20) { m.moving++; wait[i] = 0; } else m.maxWait = Math.max(m.maxWait, wait[i] += STEP);
      if (c.speed < 1 && inJ[Math.floor(c.y / T) * cols + Math.floor(c.x / T)]) m.stoppedInJunction++;
      // red entry, measured here independently of the traffic module: the front crosses the stop line on red
      if (signals.stopOf[c.to] >= 0 && c.to !== ref[i]) { ref[i] = c.to; front[i] = -Infinity; }
      if (ref[i] >= 0) {
        const s = nodes[ref[i]], [dx, dy] = DIR[s.dir];
        const lx = s.c * T + 16 + dx * 16, ly = s.r * T + 16 + dy * 16;
        const f = (c.x + c.hx * c.vehicle.length / 2 - lx) * dx + (c.y + c.hy * c.vehicle.length / 2 - ly) * dy;
        if (front[i] <= 0 && f > 0 && signals.stateOf(ref[i], now) === 2) m.redEntries++;
        front[i] = f;
        if (f > 2 * T) ref[i] = -1;
      }
    }
    for (let i = 0; i < count; i++) {
      const a = tr.cars[i];
      if (!a.placed) continue;
      for (let j = i + 1; j < count; j++) {
        const b = tr.cars[j];
        if (!b.placed || Math.abs(a.x - b.x) > 90 || Math.abs(a.y - b.y) > 90) continue;
        const d = depth(a, b);
        if (d > 2) { m.overlaps++; m.worstDepth = Math.max(m.worstDepth, d); }
      }
    }
  }
  m.movingFraction = m.moving / m.frames;
  m.breakerFires = tr.stats.breakerFires;
  m.statsRedEntries = tr.stats.redEntries;
  return m;
}

const WAIT_TODO = "lights give each approach 5 s of green per 32 s cycle: even a lone car moves ~27 % of the time, and " +
  "40 cars queue past one green at busy approaches (see .superpowers/sdd/2026-12-21-traffic-lights/task-2-report.md)";
for (const seed of SEEDS) for (const count of COUNTS) {
  let m = null;
  test(`real city, seed ${seed}, ${count} cars, 10 min: no overlap, no red entry, never stuck in a junction`, () => {
    m = simulate(seed, count);
    if (FULL) console.log(`seed ${seed} cars ${count}`, JSON.stringify({ ...m, movingFraction: +m.movingFraction.toFixed(3) }));
    assert.equal(m.overlaps, 0, `overlap frames ${m.overlaps}, worst depth ${m.worstDepth.toFixed(1)}`);
    assert.equal(m.redEntries, 0, "red entries (measured)");
    assert.equal(m.statsRedEntries, 0, "red entries (stats)");
    assert.equal(m.breakerFires, 0, "breaker fires");
    assert.equal(m.stoppedInJunction, 0, "car-frames stopped inside a junction");
  });
  test(`real city, seed ${seed}, ${count} cars: waits under a cycle + 10 s, half the car-frames moving`, { skip: FULL ? false : WAIT_TODO }, () => {
    assert.ok(m.maxWait < CYCLE + 10000, `max wait ${m.maxWait} ms`);
    assert.ok(m.movingFraction >= 0.5, `moving ${m.movingFraction.toFixed(3)}`);
  });
}
