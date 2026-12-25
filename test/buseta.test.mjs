// The busetas stop for who waits: the real map's streets, lights and traffic, with somebody standing at a stop.
import test from "node:test";
import assert from "node:assert/strict";
import { createBerths, createBusetas, fleetOf } from "../game/buseta.mjs";
import { hash } from "../game/citizens.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { stopsOf } from "../game/ways.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const T = 32, map = await loadMap(), { cols, rows } = map, kinds = walkKindsOf(map), lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
const isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, signals = buildSignals(lanes, cols, rows, isCross), berths = createBerths({ lanes, signals, isCross }), kerb = (x, y) => berths(x, y).length > 0;
const stops = stopsOf(map, kinds, kerb), VIEW = [374, 169]; // half of what the camera shows

// Somebody waits at `stop` in the middle of the picture. As the game does it: whoever is offered a door walks there, and is in.
function street(stop, seed, { count = 20, holds = () => false } = {}) {
  const traffic = createTraffic({ lanes, tile: T, vehicles: fleetOf(VEHICLES), count, seed, signals }), view = { x: stop.x - VIEW[0] - 48, y: stop.y - VIEW[1] - 48, w: 2 * VIEW[0] + 96, h: 2 * VIEW[1] + 96 };
  const busetas = createBusetas({ traffic, lanes, berths, holds }), waiting = [{ x: stop.x, y: stop.y, waited: 0 }], g = { traffic, busetas, waiting, view, t: 0, boarded: null, by: null, popped: [] }, was = new Map();
  g.step = (n = 1) => { for (let k = 0; k < n; k++) {
    g.t += 1000 / 30;
    traffic.update(1000 / 30, stop.x, stop.y, 1000, 520, g.t + seed * 7919);
    for (const w of waiting) w.waited += 1000 / 30;
    busetas.update(1000 / 30, waiting, view);
    for (const c of traffic.cars) { const o = was.get(c), here = c.placed && c.x > view.x && c.x < view.x + view.w && c.y > view.y && c.y < view.y + view.h; if (here && (!o || Math.hypot(o.x - c.x, o.y - c.y) > 30)) g.popped.push(c.vehicle.id); was.set(c, c.placed ? { x: c.x, y: c.y } : null); }
    for (const w of [...waiting]) { const door = busetas.door(w.x, w.y); if (!door) continue; g.by = traffic.cars.find((c) => c.vehicle.id === "buseta" && c.halted && Math.hypot(c.x - door.x, c.y - door.y) < 60); /* not one that only passes */ g.boarded = { t: g.t, door: { ...door }, w, speed: g.by?.speed, halted: g.by?.halted }; waiting.splice(waiting.indexOf(w), 1); }
  } };
  return g;
}
const some = (n, salt) => Array.from({ length: n }, (_, k) => stops[hash(3, k, salt) % stops.length]);

test("a stop has a lane for cars at its kerb: not where only the big buses pass", () => {
  assert.ok(stops.length > 300 && stops.every((s) => kerb(s.x, s.y)));
  for (const s of stops) for (const b of berths(s.x, s.y)) for (const d of [-42, -20, 0, 20, 42]) {
    const x = b.x + (b.dir & 1 ? d : 0), y = b.y + (b.dir & 1 ? 0 : d), c = Math.floor(x / T), r = Math.floor(y / T);
    assert.ok(lanes.at(c, r, b.dir) >= 0 && !isCross(c, r) && !signals.junctions.some((j) => j.cells.some((k) => k.c === c && k.r === r)), "part of it on a crosswalk or in a junction");
  }
  const all = stopsOf(map, kinds), caracas = map.objects.find((o) => o.type === "busway");
  const left = all.filter((s) => !kerb(s.x, s.y));
  assert.ok(left.length > 40 && left.some((s) => Math.abs(s.y - caracas.y) < 3 * T));
});

test("it comes within 80 s to most, and people get in only where it stands: its door by them, at their kerb", () => {
  const waits = [];
  for (const [k, stop] of some(24, 1).entries()) {
    const g = street(stop, k + 1);
    while (!g.boarded && g.t < 80000) g.step();
    assert.deepEqual(g.popped, [], "put in the picture");
    waits.push(g.boarded ? g.t / 1000 : Infinity);
    if (!g.boarded) continue; // held up at the lights: they walk on (presence.mjs)
    const { door, w, speed, halted } = g.boarded;
    assert.deepEqual([speed, halted], [0, true]);
    assert.ok(Math.hypot(door.x - w.x, door.y - w.y) < 3.5 * T, `${Math.hypot(door.x - w.x, door.y - w.y)} away`);
  }
  waits.sort((a, b) => a - b);
  assert.ok(waits[12] < 40 && waits[20] <= 80, `${waits.map((s) => s.toFixed(0)).join(" ")} s`); // 95 of 100 stops; the others have long red lights before them, or every lane that leads there in the picture
});

test("it stands for two or three seconds and drives on; the others wait or go round, and nothing jams", () => {
  for (const [k, stop] of some(6, 1).entries()) {
    const g = street(stop, k + 1);
    while (!g.boarded && g.t < 100000) g.step();
    const c = g.by, { x, y } = c, from = g.t;
    let stood = 0, moved = 0;
    while (!moved && g.t < from + 45000) { g.step(); if (!stood && !c.halted) stood = g.t - from; if (!c.placed || Math.hypot(c.x - x, c.y - y) > 40) moved = g.t - from; }
    assert.ok(stood > 2000 && stood < 8000, `stood for ${stood} ms`); // 2.5 s, and what traffic.mjs takes to set off
    assert.ok(moved, "never drove on"); // it may have a red light ahead of it
    g.step(30 * 60);
    assert.deepEqual([g.traffic.stats.breakerFires, g.traffic.stats.redEntries], [0, 0]);
  }
});

test("people at three corners at once, others after them: half within 45 s, nine of ten within 80", () => {
  const waits = [];
  for (let k = 0; k < 10; k++) {
    const mid = stops[hash(3, k, 9) % stops.length], near = stops.filter((s) => Math.abs(s.x - mid.x) < 330 && Math.abs(s.y - mid.y) < 150), three = new Set([mid, near[hash(3, k, 10) % near.length], near[hash(3, k, 11) % near.length]]);
    const g = street(mid, k + 1), later = [];
    g.waiting.length = 0;
    for (const s of three) g.waiting.push({ x: s.x, y: s.y, waited: 0 });
    for (let f = 0; f < 30 * 180; f++) {
      const was = [...g.waiting];
      g.step();
      for (const w of was) if (!g.waiting.includes(w)) { waits.push(w.waited / 1000); later.push([f + 600, w]); }
      if (later[0]?.[0] === f) { const [, w] = later.shift(); g.waiting.push({ x: w.x, y: w.y, waited: 0 }); }
    }
    for (const w of g.waiting) if (w.waited > 80000) waits.push(w.waited / 1000);
    assert.deepEqual([g.popped, g.traffic.stats.redEntries, g.traffic.stats.breakerFires], [[], 0, 0]);
  }
  waits.sort((a, b) => a - b);
  assert.ok(waits.length > 50 && waits[waits.length >> 1] < 45 && waits[Math.floor(waits.length * 0.88)] <= 80, waits.map((x) => x.toFixed(0)).join(" "));
});

test("who stands a step back from the kerb, behind others, gets in too, and it waits for them", () => {
  let n = 0;
  for (const [k, stop] of some(8, 1).entries()) {
    const g = street(stop, k + 1), [berth] = berths(stop.x, stop.y), [hx, hy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][berth.dir], back = { x: stop.x - hy * T, y: stop.y + hx * T };
    g.waiting.length = 0;
    const w = { x: stop.x, y: stop.y, waited: 0 }, { door } = g.busetas;
    g.waiting.push(w);
    g.busetas.door = (x, y) => door(back.x, back.y); // they stand there
    while (!g.boarded && g.t < 100000) g.step();
    if (g.boarded) n++;
  }
  assert.ok(n >= 7, `${n} of 8`);
});

test("at every stop one can be sent for them: some lane out of the picture leads there, the way a bus may turn", () => {
  const traffic = createTraffic({ lanes, tile: T, vehicles: fleetOf(VEHICLES), count: 20, seed: 5, signals }), i = traffic.cars.findIndex((c) => c.vehicle.id === "buseta"), car = traffic.cars[i], { nodes } = lanes, never = [];
  const leads = (stop, b) => {
    const todo = [b.node], seen = new Set(todo);
    for (let k = 0, left = 1; k < 24 && todo.length; left--) {
      if (!left) { k++; left = todo.length; }
      const n = todo.shift(), [to] = nodes[n].next, x = nodes[n].c * T + 16, y = nodes[n].r * T + 16;
      for (const m of nodes[n].prev) if (!seen.has(m)) { seen.add(m); todo.push(m); }
      if (nodes[n].next.length > 1 || nodes[to].next.length > 1 || (Math.abs(x - stop.x) < VIEW[0] + 90 && Math.abs(y - stop.y) < VIEW[1] + 90)) continue;
      for (let q = 0; q < 12; q++) { traffic.put(i, x, y, n, to, nodes[to].next[0]); if (car.ahead.includes(b.node)) return true; }
    }
    return false;
  };
  for (const s of stops) if (!berths(s.x, s.y).some((b) => leads(s, b))) never.push(`${s.x / T | 0},${s.y / T | 0}`);
  assert.deepEqual(never, []);
});

test("two who wait get in one after the other, and it waits for both", () => {
  const stop = some(1, 4)[0], g = street(stop, 5), times = [];
  g.waiting.push({ x: stop.x + 6, y: stop.y, waited: 0 });
  while (times.length < 2 && g.t < 120000) { const n = g.waiting.length; g.step(); if (g.waiting.length < n) times.push(g.t); }
  assert.ok(times.length === 2 && times[1] - times[0] >= 300 && times[1] - times[0] < 4000, `${times}`);
});

test("one that Kino has stopped stays his: it is not told to drive on, and nobody gets in", () => {
  const stop = some(1, 1)[0];
  let his = null;
  const g = street(stop, 1, { holds: (c) => c === his });
  while (!g.traffic.cars.some((c) => c.vehicle.id === "buseta" && c.halted) && g.t < 100000) { g.step(); if (g.boarded) break; }
  his = g.traffic.cars.find((c) => c.vehicle.id === "buseta" && c.halted);
  g.boarded = null; g.waiting.push({ x: stop.x, y: stop.y, waited: 0 });
  g.step(30 * 20);
  assert.ok(his.halted && !g.boarded);
});

test("Kino makes off with one while somebody is stepping in: whoever was shown its door can tell", () => {
  const stop = some(1, 1)[0];
  let his = null, stand = null;
  const g = street(stop, 1, { holds: (c) => c === his }), { door } = g.busetas;
  g.busetas.door = (x, y) => { const d = door(x, y); if (d) stand = d.stand; return d; };
  while (!stand && g.t < 100000) g.step();
  assert.ok(stand && !stand.gone);
  g.step(3);
  assert.ok(!stand.gone);
  his = g.by;
  g.step();
  assert.equal(stand.gone, true);
});

test("one is said to be nearly there only a few seconds before, not since it was sent; and while it stands", () => {
  let early = 0, late = 0;
  const before = [];
  for (const [k, stop] of some(16, 1).entries()) {
    const g = street(stop, k + 1);
    let on = -1;
    while (!g.boarded && g.t < 80000) { g.step(); const soon = g.busetas.soon(stop.x, stop.y); if (soon && !g.busetas.coming(stop.x, stop.y)) assert.fail("there, but not on its way"); if (g.busetas.coming(stop.x, stop.y) && !soon) early++; if (!soon) on = -1; else if (on < 0) on = g.t; }
    if (!g.boarded) continue;
    if (on < 0) late++; else before.push((g.t - on) / 1000);
  }
  before.sort((a, b) => a - b);
  assert.ok(early > 100 && late === 0, `${early} ${late}`);
  assert.ok(before[before.length >> 1] > 2 && before.at(-1) < 14, before.map((s) => s.toFixed(0)).join(" ")); // it brakes, or waits at a light
});

test("one that is run into while people get on is off its stop: whoever was shown its door can tell, and nobody else is", () => {
  let tried = 0, back = 0; // at eight stops: it is let back on its lane only with nobody near, at either pace
  for (const [k, stop] of some(8, 1).entries()) {
    const g = street(stop, k + 1);
    while (!g.boarded && g.t < 80000) g.step();
    if (!g.boarded) continue;
    const c = g.by, { w } = g.boarded;
    g.step(20);
    const shown = g.busetas.door(w.x, w.y);
    if (!shown) continue;
    assert.ok(!shown.stand.gone, "it still stands");
    g.traffic.detach(c); // shove.mjs takes it
    g.step();
    assert.ok(shown.stand.gone, "its stop is left hung");
    assert.equal(g.busetas.door(w.x, w.y), null);
    tried++;
    if (g.traffic.attach(c)) back++;
  }
  assert.ok(tried >= 6 && back >= tried * 0.6, `back where it stood at ${back} of ${tried} stops`);
});

test("in a full street one is sent, too: there is room for it where traffic.mjs would put a car itself", () => {
  const waits = [];
  for (const [k, stop] of some(12, 1).entries()) {
    const g = street(stop, k + 1, { count: 45 });
    while (!g.boarded && g.t < 90000) g.step();
    waits.push(g.boarded ? g.t / 1000 : Infinity);
    assert.deepEqual([g.popped, g.traffic.stats.redEntries, g.traffic.stats.breakerFires], [[], 0, 0]);
  }
  assert.ok(waits.filter((s) => s <= 90).length >= 11, waits.map((s) => s.toFixed(0)).join(" "));
});
