// What is wrong at the wheel (offences.mjs), on the real map's streets.
import test from "node:test";
import assert from "node:assert/strict";
import { createOffences, KINDS, LIMITS } from "../game/offences.mjs";
import { buildLanes, busways, laneRoad, DIR } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const T = 32, map = await loadMap(), { cols, rows } = map, lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
const idAt = (c, r) => map.tileAt("ground", c, r)?.id, signals = buildSignals(lanes, cols, rows, (c, r) => idAt(c, r) === 3);
const pavement = (x, y) => idAt(Math.floor(x / T), Math.floor(y / T)) === 1;
const make = (more = {}) => createOffences({ lanes, signals, pavement, busways: busways(map), tile: T, ...more });
const vehicle = { length: 48, width: 26, kind: "car" };
const inJ = new Set(signals.junctions.flatMap((J) => J.cells.map(({ c, r }) => r * cols + c)));
// A car at (x, y) heading d.
const car = (x, y, d, speed = 120) => ({ x, y, hx: DIR[d][0], hy: DIR[d][1], speed, vehicle });
// Drives it for so long; the kinds it was at, in order, each told as seen.
function drive(o, c, ms, t = 0, dt = 50) {
  const out = [];
  for (let k = 0; k < ms; k += dt) {
    c.x += c.hx * c.speed * dt / 1000; c.y += c.hy * c.speed * dt / 1000;
    const kind = o.update(dt, c, t + k);
    if (kind) { out.push(kind); o.done(kind); }
  }
  return out;
}
// A straight stretch of lane eight cells long, with no junction on it.
const straight = (() => {
  for (const n of lanes.nodes) {
    let ok = !n.wide && !n.oneWay;
    for (let k = -1; k <= 8 && ok; k++) { const c = n.c + DIR[n.dir][0] * k, r = n.r + DIR[n.dir][1] * k; ok = lanes.at(c, r, n.dir) >= 0 && !inJ.has(r * cols + c) && [0, 1, 2, 3].every((d) => d === n.dir || lanes.at(c, r, d) < 0); }
    if (ok) return { x: (n.c + 0.5) * T, y: (n.r + 0.5) * T, d: n.dir };
  }
})();

test("in one's own lane nothing; against it, after 1.2 s; a short swerve, nothing", () => {
  const { x, y, d } = straight;
  assert.deepEqual(drive(make(), car(x, y, d), 1800), []);
  const back = () => car(x + DIR[d][0] * 7 * T, y + DIR[d][1] * 7 * T, (d + 2) % 4, 120);
  assert.deepEqual(drive(make(), back(), LIMITS.wrong - 100), []);
  assert.deepEqual(drive(make(), back(), 1600), ["wrong_way"]);
  assert.deepEqual(drive(make(), { ...back(), speed: 20 }, 4000), [], "crawling: a manoeuvre");
});

test("round something that stands in his lane is no offence", () => {
  const { x, y, d } = straight, at = car(x + DIR[d][0] * 7 * T, y + DIR[d][1] * 7 * T, (d + 2) % 4, 100);
  assert.deepEqual(drive(make({ blocked: () => true }), at, 1800), []);
});

test("the pavement, after 0.8 s; not a wheel on it", () => {
  const at = () => car(1000, 1000, 1, 100), o = make({ pavement: () => true });
  assert.deepEqual(drive(make({ pavement: () => true }), at(), 700), []);
  assert.deepEqual(drive(o, at(), 1000), ["pavement"]);
  assert.deepEqual(drive(o, at(), 2000, 1000), [], "not again for a while");
  assert.deepEqual(drive(o, at(), 2000, 1000 + LIMITS.cooldown), ["pavement"]);
});

test("the buses' red lane, after 2.2 s", () => {
  const [b] = busways(map), along = b.w > b.h, o = make({ pavement: () => false });
  let at = null;
  for (let k = 0; k < (along ? b.w : b.h) - 14 && !at; k++) if (Array.from({ length: 12 }, (_, i) => i + k).every((i) => !inJ.has(along ? b.y * cols + b.x + i : (b.y + i) * cols + b.x))) at = along ? car((b.x + k + 0.5) * T, (b.y + 0.5) * T, 1, 110) : car((b.x + 0.5) * T, (b.y + k + 0.5) * T, 2, 110);
  assert.ok(at);
  assert.deepEqual(drive(make(), { ...at }, 2100), []);
  assert.deepEqual(drive(o, at, 2600), ["bus_lane"]);
});

test("a red light: the nose past the line on red, and only then", () => {
  const seen = { red: 0, green: 0 };
  signals.junctions.slice(0, 40).forEach((J, j) => {
    const a = J.approaches[0], n = lanes.nodes[a.stopNodes[0]], d = n.dir, x = (n.c + 0.5) * T - DIR[d][0] * 60, y = (n.r + 0.5) * T - DIR[d][1] * 60;
    for (let t = j * 137; t < j * 137 + 60000; t += 2100) {
      // at 150 u/s the nose goes past the line, and 16 more, 0.45 s on
      const got = drive(make({ pavement: () => false, busways: [] }), car(x, y, d, 150), 900, t), red = got.includes("red");
      const lit = (at) => signals.stateOf(a.stopNodes[0], at) !== 2 || signals.leftStateOf(a.stopNodes[0], at) !== 2;
      if (!lit(t - 100) && !lit(t + 900)) { assert.ok(red, `junction ${j} at ${t}`); seen.red++; }
      else if (lit(t + 400) && lit(t + 450)) { assert.ok(!red, `green or yellow, junction ${j} at ${t}`); seen.green++; }
    }
  });
  assert.ok(seen.red > 100 && seen.green > 50, JSON.stringify(seen));
});

test("standing at the line, or not at the wheel, nothing", () => {
  const o = make();
  assert.equal(o.update(50, null, 0), null);
  assert.equal(o.update(50, car(1000, 1000, 1, 0), 0), null);
  assert.deepEqual(KINDS, ["red", "wrong_way", "pavement", "bus_lane"]);
});
