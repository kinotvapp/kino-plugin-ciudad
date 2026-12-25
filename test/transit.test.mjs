// TransmiKino on Carrera 30 (line K) and Avenida Caracas (line B): where tools/transit.mjs puts their stations, the buses of game/transit.mjs on the real lights, and both
// with people and traffic. KINO_SIM_FULL=1 also prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { PACE } from "../game/driving.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createLights } from "../game/lights.mjs";
import { PROPS } from "../game/props.mjs";
import { buildSignals } from "../game/signals.mjs";
import { stationScene } from "../game/stations.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { createTransit, headway } from "../game/transit.mjs";
import { BUSES, VEHICLES } from "../game/vehicles.mjs";
import { makeCity } from "../tools/make_city.mjs";
import { standIn, walkKindsOf } from "../tools/settle_people.mjs";
import { dayBefore } from "./pieces.mjs";

const FULL = !!process.env.KINO_SIM_FULL, T = 32, DT = 1000 / 60, DAY_DT = 50, L = 205, VEHICLE = { length: L, width: 28, kind: "heavy" };
const cities = {};
for (const seed of [7, 8]) {
  const city = makeCity(seed), { tmj, tsj, avenues: { trunk, dorado, down } } = city, map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const { cols, rows, objects } = map, id = (c, r) => map.tileAt("ground", c, r)?.id, isCross = (c, r) => id(c, r) === 3;
  const lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), signals = buildSignals(lanes, cols, rows, isCross), mid = trunk.y + 2;
  const fleet = () => createTransit({ objects, signals, isCross, vehicle: VEHICLE });
  const way = busways(map)[0], lineOf = (name) => objects.filter((o) => o.properties?.lines === name);
  cities[seed] = { map, trunk, lanes, signals, isCross, fleet, mid, way, axis: { K: mid, B: way.y + 1 }, lineOf };
  const of = (type, line = "K") => lineOf(line).filter((o) => o.type === type), kinds = walkKindsOf(map), walk = (c, r) => kinds[r * cols + c] === KIND.WALK;
  const halls = [...of("station"), ...of("portal")];

  test(`stations: on the median, named after the city, a portal at each end (seed ${seed})`, () => {
    assert.deepEqual(of("portal").map((o) => o.name), ["Portal Chicó", "Portal Primera de Mayo"]);
    const names = of("station").map((o) => o.name), streets = new Set(objects.filter((o) => o.layer === "streets").map((o) => o.name));
    assert.deepEqual(names, ["Calle 20", "Calle 16", "Policía Central", "Calle 13", "Calle 11"]);
    assert.ok(names.every((n) => n === "Policía Central" || streets.has(n)));
    for (const o of of("station")) assert.deepEqual([o.y / T, o.h / T, o.w / T], [mid, 1, 7]);
    for (const o of of("portal")) assert.deepEqual([o.y / T, o.h / T, o.w / T], [mid - 1, 3, 8], "over the busways, not the car lanes");
    for (const o of halls) { // its turnstiles by the crosswalk
      const out = o.type === "portal" ? 2 : 1, c = o.properties.gate === "w" ? o.x / T - out : (o.x + o.w) / T + out - 1;
      assert.ok(id(c, mid) === 1 && isCross(c, mid - 1) && isCross(c, mid + 1), `${o.name} by no crosswalk`);
    }
    const police = objects.find((o) => o.type === "police"), at = halls.find((o) => o.name === "Policía Central");
    assert.ok(at.x / T - dorado < 7 && Math.abs(at.x - police.x) < 3 * T);
  });

  test(`stops: one each in the layer, waiting off everybody's way, reached from the street (seed ${seed})`, () => {
    const stops = of("stop"), spawn = map.properties, seen = new Set([spawn.spawnRow * cols + spawn.spawnCol]);
    for (const i of seen) for (const j of [i - 1, i + 1, i - cols, i + cols]) if (kinds[j] === KIND.WALK || kinds[j] === KIND.CROSS) seen.add(j);
    assert.deepEqual(stops.map((o) => o.name).sort(), halls.map((o) => o.name).sort());
    for (const o of stops) {
      const p = o.properties, c = Math.floor(o.x / T), [x, y, w, h] = p.wait.split(",").map(Number), mine = halls.find((q) => q.name === o.name);
      assert.deepEqual([o.point, o.layer, p.name, p.kind, p.lines, Math.floor(o.y / T)], [true, "transit", o.name, "transmikino", "K", mid]);
      assert.ok(w >= 6 && w <= 8 && h === 1 && y === mid && (c === x || c === x + w - 1), o.name);
      for (let k = x; k < x + w; k++) {
        assert.ok(walk(k, mid) && seen.has(mid * cols + k) && k * T >= mine.x && k * T < mine.x + mine.w, `${o.name}: ${k}`);
        assert.ok(!isCross(k, mid - 1) && !isCross(k, mid + 1), "on the crosswalk's way");
      }
      const gate = p.wait && (c === x ? c - 1 : c + 1); // between them and the refuge: the turnstiles' cell stays free
      assert.ok(walk(gate, mid) && !isCross(gate, mid - 1), `${o.name}: they wait by the turnstiles`);
    }
  });

  test(`added last, and nothing else changed but median cells (seed ${seed})`, () => {
    const { tmj } = dayBefore(city), layer = tmj.layers.at(-1), others = tmj.layers.slice(0, -1).flatMap((l) => l.objects ?? []).map((o) => o.id);
    assert.deepEqual([layer.name, layer.objects.length, tmj.nextlayerid], ["transit", 29, layer.id + 1]);
    // the Carrera 30's keep the ids they had; seed 8's numbers skip those La Candelaria held
    const ids = layer.objects.map((o) => o.id);
    assert.ok(layer.objects.slice(0, 14).every((o) => o.properties.some((p) => p.name === "lines" && p.value === "K")) && layer.objects[14].type === "busway");
    if (seed === 7) assert.deepEqual(ids, ids.map((_, k) => Math.max(...others) + 1 + k));
    assert.ok(ids.every((n, k) => !others.includes(n) && (!k || n > ids[k - 1])) && tmj.nextobjectid > Math.max(...ids, ...others));
    assert.equal(tmj.layers.slice(0, -1).flatMap((l) => l.objects ?? []).filter((o) => ["station", "portal", "stop"].includes(o.type)).length, 0);
    // as the avenue's own grass still tells: it was laid over asphalt
    const grass = objects.filter((o) => o.type === "cover" && o.properties.surface === "grass" && o.y / T === mid);
    let changed = 0;
    for (const o of grass) for (let c = o.x / T; c < (o.x + o.w) / T; c++) if (id(c, mid) !== 0) { assert.equal(id(c, mid), 1); changed++; }
    assert.equal(changed, 5 * 7 + 2 * 9);
  });

  test(`the glass stops Kino at the busway, on no cell people walk on; roofs stay low (seed ${seed})`, () => {
    const { solids, boxes } = stationScene(lineOf("K"), standIn, { tile: T });
    for (const s of solids) for (let r = Math.floor(s.y / T); r * T < s.y + s.h; r++) for (let c = Math.floor(s.x / T); c * T < s.x + s.w; c++) assert.ok(!walk(c, r), `${c},${r}`);
    assert.ok(solids.length === 5 * 3 + 2 * 4 && Math.max(...boxes.map((b) => b.z1)) <= 56);
    for (const b of boxes) assert.ok(b.y0 >= (mid - 1) * T && b.y1 <= (mid + 2) * T, "over a car lane");
  });

  test(`Avenida Caracas: a stop for each way on the kerb, by the calles that lead to line K, and a portal over each end (seed ${seed})`, () => {
    const mine = lineOf("B"), stations = of("station", "B"), stops = of("stop", "B"), portals = of("portal", "B"), top = way.y, names = ["Caracas - Calle 16", "Caracas - Calle 13"];
    assert.deepEqual(portals.map((o) => [o.name, o.y / T, o.w / T, o.h / T]), [["Portal Norte", top, 8, 3], ["Portal Sur", top, 8, 3]]);
    assert.deepEqual(stations.map((o) => o.name), ["Portal Norte", ...names.flatMap((n) => [n, n]), "Portal Sur"]);
    assert.equal(new Set([...names, ...lineOf("K").filter((o) => o.type === "stop").map((o) => o.name)]).size, names.length + 7, "a name of both lines");
    assert.deepEqual(stops.map((o) => o.name), stations.map((o) => o.name));
    const spawn = map.properties, seen = new Set([spawn.spawnRow * cols + spawn.spawnCol]);
    for (const i of seen) for (const j of [i - 1, i + 1, i - cols, i + cols]) if (kinds[j] === KIND.WALK || kinds[j] === KIND.CROSS) seen.add(j);
    const heads = signals.junctions.flatMap((J) => J.cells), art = objects.filter((o) => o.layer === "props" && o.point && PROPS[o.type]).map((o) => { const { w, h } = PROPS[o.type]; return { x0: o.x - w / 2, x1: o.x + w / 2, y0: o.y - h / 2, y1: o.y + h / 2, type: o.type }; });
    stations.forEach((o, i) => {
      const { road, sign } = o.properties, r = o.y / T, c = o.x / T, wall = r + (road === "s" ? -1 : 1), stop = stops[i], p = stop.properties;
      assert.ok(r === (road === "s" ? top - 1 : top + 3) && o.w === 6 * T && o.h === T);
      assert.deepEqual([p.kind, p.lines, p.wait, stop.layer, stop.point], ["transmikino", "B", `${c},${r},6,1`, "transit", true]);
      assert.ok(Math.floor(stop.y / T) === r && stop.x === o.x + o.w / 2 && (road === "s") === (stop.y > (r + 0.5) * T), "they look at the road");
      for (let k = c - 1; k <= c + 6; k++) for (const v of [r, wall]) assert.ok(walk(k, v) && seen.has(v * cols + k), `${o.name}: ${k},${v}`);
      for (let k = c - 1; k <= c + 6; k++) assert.ok(!isCross(k, top) && !heads.some((q) => q.c === k), "at a crosswalk");
      for (const a of art) assert.ok(a.x1 <= o.x || a.x0 >= o.x + o.w || a.y1 <= o.y || a.y0 >= o.y + T, `${o.name} on a ${a.type}`);
      assert.ok(objects.some((q) => q.type === "sign" && q.properties.lines.split("|").includes(sign)), `${sign}: a plate the atlas has not`);
    });
    // both ways near each other; the calle one of them stands by leads down to Carrera 30
    for (const n of names) { const [a, b] = stations.filter((o) => o.name === n); assert.ok(Math.abs(a.x - b.x) <= 3 * T && a.y !== b.y); assert.ok(down.some((s) => objects.some((q) => q.layer === "streets" && q.name.endsWith(n.slice(10)) && q.x / T === s.x && Math.abs(s.x * T - a.x) < 12 * T)), n); }
    // the portals hide a bus, a cell clear of the crosswalks
    for (const o of portals) for (let c = o.x / T - 1; c <= (o.x + o.w) / T; c++) assert.ok(!isCross(c, top) && id(c, top) === 0, `${o.name}: ${c}`);
    const { solids, boxes } = stationScene(mine, standIn, { tile: T });
    assert.ok(solids.length === 0 && Math.max(...boxes.map((b) => b.z1)) <= 56);
    for (const b of boxes) if (b.z0 === 0) assert.ok(b.y1 <= top * T || b.y0 >= (top + 3) * T, "a post on the road");
  });

  test(`the transfer: on foot, no stop of line B is nearer to line K than "Caracas - Calle 13" (seed ${seed})`, () => {
    const cell = (o) => Math.floor(o.y / T) * cols + Math.floor(o.x / T), goals = of("stop").map(cell), far = {};
    for (const o of of("stop", "B")) {
      const d = new Map([[cell(o), 0]]);
      for (const [i, n] of d) for (const j of [i - 1, i + 1, i - cols, i + cols]) if ((kinds[j] === KIND.WALK || kinds[j] === KIND.CROSS) && !d.has(j)) d.set(j, n + 1);
      far[o.name] = Math.min(far[o.name] ?? Infinity, ...goals.map((g) => d.get(g) ?? Infinity));
    }
    assert.equal(Object.keys(far).reduce((a, b) => (far[b] < far[a] ? b : a)), "Caracas - Calle 13");
    assert.ok(far["Caracas - Calle 13"] * T / 160 < 60, "too far to run in the time of a transfer");
  });
}
const all = (tr, f) => { for (const b of tr.buses) if (b.placed) f(b); };

for (const [seed, from] of [[7, 777777], [8, 12345]]) test(`24 hours of buses (seed ${seed}, lights from ${from}): lights, distance, stops, frequency`, () => {
  const { signals, fleet, isCross, axis, lineOf } = cities[seed], tr = fleet(), n = tr.buses.length;
  assert.deepEqual(tr.lines.map((l) => l.name), ["K", "B"]);
  // the junctions with their crosswalks, along each avenue; where its buses drive, going east and west; its platforms
  const of = Object.fromEntries(tr.lines.map(({ name }) => {
    const row = axis[name], lane = name === "K" ? 30 : 34, mine = lineOf(name), portals = mine.filter((o) => o.type === "portal");
    const crossings = signals.junctions.filter((J) => J.cells.some((k) => k.r === row + 1 || k.r === row + 2) && J.cells.some((k) => k.r === row - 1 || k.r === row - 2) && J.cells.some((k) => k.c * T > portals[0].x && k.c * T < portals[1].x)).map((J) => {
      let a = Math.min(...J.cells.map((k) => k.c)), b = Math.max(...J.cells.map((k) => k.c)) + 1;
      while (isCross(a - 1, row + 1)) a--;
      while (isCross(b, row + 1)) b++;
      return { J, a: a * T, b: b * T };
    });
    const halls = [1, -1].map((hx) => mine.filter((o) => o.type === "portal" || (o.type === "station" && !portals.some((q) => q.name === o.name) && (!o.properties.road || (o.properties.road === "n") === (hx > 0)))));
    return [name, { crossings, y: [1, -1].map((hx) => (row + 0.5) * T + hx * lane), halls, portals, left: [[], []], calls: new Map(), service: Array(24).fill(0), trips: [], open: [], on: 0 }];
  }));
  assert.deepEqual([of.K.crossings.length, of.B.crossings.length], [5, 8]);
  const was = tr.buses.map(() => ({ placed: false, x: 0, y: 0, speed: 0, doors: false, since: 0, at: 0 }));
  let nearest = Infinity, shut = 0;
  for (let k = 0; k < 24 * 60000 / DAY_DT; k++) {
    const clock = from + k * DAY_DT, hour = clock === from ? 0 : (k * DAY_DT / 60000) % 24;
    tr.update(k ? DAY_DT : 0, clock, hour);
    of.K.on = of.B.on = 0;
    for (let i = 0; i < n; i++) {
      const b = tr.buses[i], w = was[i], x0 = b.x - L / 2, x1 = b.x + L / 2, line = of[b.line.name], way = b.hx > 0 ? 0 : 1;
      if (b.placed) {
        line.on++;
        assert.ok(b.y === line.y[way] && Math.abs(b.hx) === 1 && b.speed >= 0 && b.speed <= 170 * PACE + 0.001);
        if (w.placed) {
          assert.ok(Math.abs(b.x - w.x) <= Math.max(b.speed, w.speed) * DAY_DT / 1000 + 0.6 && b.y === w.y && (b.x - w.x) * b.hx >= -1e-6, `jumped from ${w.x} to ${b.x}`);
          assert.ok(Math.abs(b.speed - w.speed) < 25, `speed ${w.speed} to ${b.speed}`);
        } else if (k) { line.left[way].push(k * DAY_DT); w.at = k; assert.equal(b.speed, 0); }
        for (const { J, a, b: end } of line.crossings) if (x1 > a && x0 < end) {
          assert.ok(signals.greenAt(J, b.hx > 0 ? 1 : 3, clock) < 2, `on the crossing at ${a / T} with the light red`);
          assert.ok(b.speed > 0 || (Math.min(x1 - a, end - x0) <= 0), "stands on a crossing");
        }
        for (let j = 0; j < i; j++) { const o = tr.buses[j]; if (o.placed && o.y === b.y) nearest = Math.min(nearest, Math.abs(o.x - b.x) - L); }
        if (b.doors) {
          const hall = line.halls[way].find((o) => o.name === b.next.name);
          assert.ok(b.speed === 0 && Math.abs(b.x - hall.x - hall.w / 2) < 0.01, `${b.next.name}: not at the platform`);
          if (!w.doors) { w.since = k; line.calls.set(b.next, (line.calls.get(b.next) ?? 0) + 1); }
        } else if (w.doors && w.since) { const ms = (k - w.since) * DAY_DT; assert.ok(ms > 6940 && ms < 90000, `doors open ${ms}`); line.open.push(ms); }
        // shut, but still standing by the platform it just served
        if (!b.doors && b.speed === 0 && w.placed && !w.doors) { const o = line.halls[way].find((q) => q.type === "station" && Math.abs((b.x - q.x - q.w / 2) * b.hx - 32) <= 32); if (o && o.name !== b.next.name) shut++; }
      } else if (w.placed) {
        if (w.at) line.trips.push((k - w.at) * DAY_DT / 1000);
        assert.ok(line.portals.some((o) => w.x - L / 2 >= o.x && w.x + L / 2 <= o.x + o.w), "turns in the street");
      }
      w.placed = b.placed; w.x = b.x; w.y = b.y; w.speed = b.speed; w.doors = b.placed && b.doors;
    }
    for (const { name } of tr.lines) { const q = of[name], h = Math.floor(hour); q.service[h] = Math.max(q.service[h], q.on); }
  }
  assert.ok(nearest >= L - 0.5, `${nearest} between two`);
  assert.equal(shut, 0, "stood by a platform with its doors shut");
  const between = (list, a, b) => list.filter((t) => t >= a * 60000 && t < b * 60000).length;
  if (FULL) for (const { name } of tr.lines) {
    const { trips, service, left, open } = of[name], gaps = left.map((l) => l.slice(1).map((t, i) => (t - l[i]) / 1000));
    console.log(`seed ${seed}, line ${name}: one way ${Math.min(...trips).toFixed(0)}-${Math.max(...trips).toFixed(0)} s, mean ${(trips.reduce((a, b) => a + b) / trips.length).toFixed(0)}; in service by hour ${service.join(" ")}; each way by hour ${service.map((_, h) => between(left[0], h, h + 1)).join(" ")} / ${service.map((_, h) => between(left[1], h, h + 1)).join(" ")}; between two ${gaps.map((g) => `${Math.min(...g)}-${Math.max(...g)}`).join(" / ")} s`);
    console.log(`doors open ${(open.reduce((a, b) => a + b) / open.length / 1000).toFixed(1)} s on average, at most ${Math.max(...open) / 1000}`);
  }
  // K: 331 to 365 at most, 222 to 243 on average, over ten starts of the lights; B: 147 to 149 and 134 to 136. Carrera 23's three lights gave all that are
  // numbered after them another start: 376 with seed 8
  assert.ok(Math.max(...of.K.trips) < 385 / PACE && Math.max(...of.B.trips) < 160, `${Math.max(...of.K.trips)}, ${Math.max(...of.B.trips)} s one way`);
  assert.deepEqual([of.K.calls.size, of.B.calls.size], [7, 6], "every stop is served");
  // From the portal in the east one bus leaves with each green of its first light: 6 or 7 of the 9 due in three rush hours.
  for (const list of of.K.left) for (const [a, b, least, most] of [[6, 9, 6, 10], [16, 19, 6, 10], [9, 16, 9, 13], [0, 4.5, 2, 4]]) assert.ok(between(list, a, b) >= least && between(list, a, b) <= most, `${between(list, a, b)} buses from ${a} to ${b}`);
  // Avenida Caracas takes one every 30 minutes each way, not 20, and none falls behind.
  for (const list of of.B.left) for (const [a, b, least, most] of [[6, 9, 5, 7], [16, 19, 5, 7], [9, 16, 9, 12], [0, 4.5, 2, 4]]) assert.ok(between(list, a, b) >= least && between(list, a, b) <= most, `B: ${between(list, a, b)} buses from ${a} to ${b}`);
  assert.deepEqual([3, 5, 7, 12, 17, 21, 23.5].map(headway), [90, 40, 20, 40, 20, 40, 90]);
});

test("the same clock gives the same buses however the frames fall, and a clock set anew leaves none out of place", () => {
  const a = cities[7].fleet(), b = cities[7].fleet(), c = cities[7].fleet(), look = (tr) => tr.buses.map((q) => [q.placed, q.x, q.y, q.speed, q.doors, q.next.name]);
  a.update(0, 5000, 8); b.update(0, 5000, 8);
  let t = 5000;
  for (const dt of [16, 16, 400, 7, 33, 1000, 5]) { t += dt; a.update(dt, t, 8 + (t - 5000) / 60000); }
  b.update(t - 5000, t, 8 + (t - 5000) / 60000);
  look(a).forEach((q, i) => q.forEach((v, k) => (typeof v === "number" ? assert.ok(Math.abs(v - look(b)[i][k]) < 1e-6) : assert.equal(v, look(b)[i][k]))));
  a.update(16, 900000, 3); c.update(0, 900000, 3); // a jump: as if it began there
  assert.deepEqual(look(a), look(c));
  a.update(0, 900000, 3); // a pause
  assert.deepEqual(look(a), look(c));
  assert.ok(a.buses.some((q) => q.placed));
});

for (const name of ["K", "B"]) test(`nobody steps before a bus: whoever sets foot on the avenue's crosswalks is across before one comes (line ${name})`, () => {
  const { map, lanes, signals, isCross, fleet, trunk, way } = cities[7], tr = fleet(), crossing = createCrossing({ lanes, signals, cols: map.cols, rows: map.rows, isCross });
  const cells = [];
  if (name === "K") { for (let c = trunk.x; c < trunk.x + trunk.w; c++) for (const r of [trunk.y, trunk.y + 1, trunk.y + 3, trunk.y + 4]) if (isCross(c, r)) cells.push({ c, r, until: -1, box: { x: c * T, y: (r < trunk.y + 2 ? trunk.y : trunk.y + 3) * T, w: T, h: 2 * T } }); }
  else for (let c = way.x; c < way.x + way.w; c++) for (let r = way.y; r < way.y + 3; r++) if (isCross(c, r)) cells.push({ c, r, until: -1, box: { x: c * T, y: way.y * T, w: T, h: 3 * T } });
  let steps = 0;
  for (let k = 0; k < 20 * 60 * 20; k++) {
    const clock = k * 50;
    tr.update(k ? 50 : 0, clock, 17);
    for (const q of cells) {
      if (k % 4 === 0 && crossing.safe(q.c, q.r, [], clock)) { q.until = clock + (name === "K" ? 2 : 3) * T / 30 * 1000; steps++; } // all of it at the slowest pace
      if (clock < q.until) all(tr, (b) => assert.ok(!carOverlaps(b, q.box), `${b.x / T} runs over ${q.c},${q.r} at ${clock}`));
    }
  }
  assert.ok(steps > 1000);
});

// how deep two bodies are in each other (separating axes); 0 or less: apart
function depth(a, b) {
  let min = Infinity;
  for (const [nx, ny] of [[a.hx, a.hy], [-a.hy, a.hx], [b.hx, b.hy], [-b.hy, b.hx]]) {
    const reach = ({ hx, hy, vehicle: v }) => (v.length * Math.abs(hx * nx + hy * ny) + v.width * Math.abs(hx * ny - hy * nx)) / 2;
    min = Math.min(min, reach(a) + reach(b) - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
  }
  return min;
}
// A small bus or a truck that turned right off the avenue or onto it would swing up to 17 u over the busway: they do not (traffic.mjs, wideTurn).
for (const seed of [7, 8]) test(`cars and buses on Carrera 30 keep apart, and no small bus or truck is ever over a busway (seed ${seed})`, () => {
  const { map: { cols }, lanes, signals, fleet, trunk } = cities[seed], inJ = new Set(signals.junctions.flatMap((j) => j.cells.map((q) => q.r * cols + q.c)));
  const busway = (x, y) => { const c = Math.floor(x / T), r = Math.floor(y / T); return (r === trunk.y + 1 || r === trunk.y + 3) && !inJ.has(r * cols + c); };
  let near = 0, moved = 0, heavies = 0;
  for (const [k, c] of [45, 126, 214, 233, 267, 302, 330].entries()) {
    const tr = fleet(), cars = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count: 20, seed: seed * 10 + k, signals });
    for (let t = DT, start = k * 50000; t < 90000; t += DT) {
      cars.update(DT, c * T, (trunk.y + 2) * T, 900, 520, start + t); tr.update(DT, start + t, 17);
      for (const q of cars.cars) if (q.placed && q.vehicle.kind === "heavy" && Math.abs(q.y - (trunk.y + 2.5) * T) < 160) {
        heavies++;
        for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0.5]) {
          const { length: l, width: w } = q.vehicle, x = q.x + q.hx * a * l - q.hy * b * w, y = q.y + q.hy * a * l + q.hx * b * w;
          assert.ok(!busway(x, y), `${q.vehicle.id} at ${q.x / T},${q.y / T} is over the busway, clock ${start + t}`);
        }
      }
      all(tr, (b) => {
        if (Math.abs(b.x - c * T) > 1000) return;
        for (const q of cars.cars) if (q.placed && Math.abs(q.x - b.x) < 170 && Math.abs(q.y - b.y) < 90) {
          near++; if (q.speed > 20) moved++;
          const d = depth(q, b), beside = Math.abs(q.y - b.y) > 24; // out of the lane beside, not across the busway
          assert.ok(d <= (Math.abs(q.hy) > 0.02 && beside ? 7 : 2), `${q.vehicle.id} at ${q.x / T},${q.y / T} on the bus at ${b.x / T}, ${d} deep, clock ${start + t}`); // 7: the corner of a tail in a turn, further out since the cars are 57 long, not 48
        }
      });
    }
    assert.equal(cars.stats.redEntries, 0);
  }
  if (FULL) console.log(`seed ${seed}: ${near} near a bus, ${moved} of them moving, ${heavies} frames of small buses and trucks on the avenue`);
  assert.ok(near > 1000 && moved > 300 && heavies > 1000, `${near} ${moved} ${heavies}`);
});

// Whoever turns off the avenue or into it crosses the buses' lane while they have red; heavy ones too.
for (const seed of [7, 8]) test(`cars and buses on Avenida Caracas keep apart (seed ${seed})`, () => {
  const { lanes, signals, fleet, axis, way } = cities[seed];
  let near = 0, crossed = 0, worst = -Infinity;
  for (let k = 0; k < 9; k++) {
    const c = way.x + 17 + 18 * k, tr = fleet(), cars = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count: 20, seed: seed * 10 + k, signals, fits: (car) => !tr.hits(car) });
    for (let t = DT, start = k * 50000; t < 120000; t += DT) {
      tr.update(DT, start + t, 17); cars.update(DT, c * T, (axis.B + 0.5) * T, 900, 520, start + t);
      all(tr, (b) => {
        if (b.line.name !== "B" || Math.abs(b.x - c * T) > 1000) return;
        for (const q of cars.cars) if (q.placed && Math.abs(q.x - b.x) < 220 && Math.abs(q.y - b.y) < 90) {
          near++; if (Math.abs(q.hy) > 0.5 && q.speed > 20) crossed++;
          const d = depth(q, b); worst = Math.max(worst, d);
          assert.ok(d <= 0, `${q.vehicle.id} at ${q.x / T},${q.y / T} on the bus at ${b.x / T},${b.y / T}, ${d} deep, clock ${start + t}`);
        }
      });
    }
    assert.equal(cars.stats.redEntries, 0);
  }
  if (FULL) console.log(`seed ${seed}: ${near} near a bus of line B, ${crossed} across its way, ${worst} deep at most`);
  assert.ok(near > 1000 && crossed > 100, `${near} ${crossed}`);
});

test("by night: three lights a bus outside the portals, stations lit until 23:30, all within the renderer's batches", () => {
  const { map, lanes, signals, fleet, trunk, axis, way } = cities[7], night = createLights(map.objects, PROPS), tr = fleet(), cars = createTraffic({ lanes, tile: T, vehicles: VEHICLES, signals });
  const vehicles = cars.cars.concat(tr.buses), count = (hour, list, x, y = (trunk.y + 2) * T) => { let n = 0; night.draw({ light() { n++; } }, hour, x, y, 1280, 576, list, [], signals, 0); return n; };
  const ids = map.objects.filter((o) => ["station", "portal"].includes(o.type)).map((o) => o.id), mine = night.list.filter((q) => ids.includes(q.id));
  assert.ok(mine.length === 7 + 8 && mine.every((q) => q.until === 23.5));
  tr.update(0, 1000, 21);
  const out = tr.buses.find((b) => b.placed && !b.inside), hidden = tr.buses.find((b) => b.placed && b.inside);
  assert.equal(count(21, [out], out.x) - count(21, [], out.x), 3); // headlights, tail and the lit inside
  if (hidden) assert.equal(count(21, [hidden], hidden.x) - count(21, [], hidden.x), 0);
  for (const [name, row, { x, w }, step] of [["Carrera 30", trunk.y + 2, trunk, 6], ["Avenida Caracas", axis.B + 0.5, way, 6]]) {
    let most = 0;
    for (let c = x; c < x + w; c += step) for (let k = 0, t = c * 1000; k < 20; k++) { // running, the camera at its highest
      for (let j = 0; j < 30; j++) { t += DT; cars.update(DT, c * T, row * T, 1000, 700, t); tr.update(DT, t, 18.9); }
      most = Math.max(most, count(18.9, vehicles, c * T, row * T));
    }
    if (FULL) console.log(`lights on ${name}: ${most} at most`);
    assert.ok(most <= 64);
  }
  // a car driving through the hall over Avenida Caracas does not shine through its roof
  const hall = map.objects.find((o) => o.name === "Portal Norte" && o.type === "portal"), at = { ...cars.cars[0], placed: true, x: hall.x + hall.w / 2, y: hall.y + hall.h / 2 };
  assert.equal(count(21, [at], at.x, at.y), count(21, [], at.x, at.y));
  // the drawing: both halves lap over the bellows, and end to end they are as long as the bus
  const { front, rear, bellows } = BUSES, gap = L - front.length - rear.length;
  assert.ok(gap > 10 && gap < bellows.length && front.width === 28 && rear.width === 28);
});
