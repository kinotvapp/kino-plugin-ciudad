import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createBusway } from "../game/busway.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTransit } from "../game/transit.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const lanes = buildLanes(map.cols, map.rows, laneRoad(map), busways(map)), isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, signals = buildSignals(lanes, map.cols, map.rows, isCross);
const transit = createTransit({ objects: map.objects, signals, isCross, vehicle: { length: 205, width: 30, kind: "heavy" } });
const taxi = VEHICLES.find((v) => v.id === "taxi"), car = (x, y, o = {}) => ({ x, y, angle: 0.3, hx: Math.sin(0.3), hy: -Math.cos(0.3), vehicle: taxi, placed: true, halted: false, speed: 0, ...o });

test("what stands or is driven on a busway, in one array that is used again; the lanes beside it are none", () => {
  const b = createBusway({ lines: transit.lines, width: 30 }), { list } = b;
  // Wherever a bus drives is a busway; no lane for cars is, but where they cross.
  for (let t = 0, seen = 0; t < 120000 || !seen; t += 500) { transit.update(500, t, 12); for (const bus of transit.buses) if (bus.placed) { seen++; assert.ok(b.on(car(bus.x, bus.y)), `${bus.x},${bus.y}`); } }
  const inJ = new Set(signals.junctions.flatMap((j) => j.cells.map((k) => k.r * lanes.cols + k.c)));
  for (const n of lanes.nodes) if (!inJ.has(n.r * lanes.cols + n.c)) { const a = n.dir * Math.PI / 2; if (b.on(car(n.c * 32 + 16, n.r * 32 + 16, { angle: a, hx: Math.sin(a), hy: -Math.cos(a) }))) assert.ok(isCross(n.c, n.r) || lanes.nodes.some((m) => m !== n && Math.hypot(m.c - n.c, m.r - n.r) < 3 && inJ.has(m.r * lanes.cols + m.c)), `the lane at ${n.c},${n.r}`); }
  const { x, y } = transit.buses.find((o) => o.placed), at = (o) => car(x, y, o);
  b.update(null, [], []); assert.deepEqual(list, []);
  b.update(at({ speed: 200 }), [at({ parked: true }), at({})], [at({ halted: true }), at({}), at({ speed: 100 }), at({ placed: false })]);
  assert.equal(list.length, 4, "driven, left, and two of the traffic that stand");
  assert.deepEqual(list[0], { x, y, w: taxi.length, h: taxi.width, angle: 0.3 });
  const [first] = list;
  b.update(null, [], [at({})]);
  assert.ok(b.list === list && list.length === 1 && list[0] === first);
  b.update(car(16, 16), [], []); assert.equal(list.length, 0);
});
