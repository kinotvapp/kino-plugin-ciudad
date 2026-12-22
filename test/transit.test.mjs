// TransmiKino on Carrera 30: where tools/transit.mjs puts its stations, the buses of game/transit.mjs on the real lights, and both
// with people and traffic. KINO_SIM_FULL=1 also prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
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

const FULL = !!process.env.KINO_SIM_FULL, T = 32, DT = 1000 / 60, DAY_DT = 50, L = 205, VEHICLE = { length: L, width: 28, kind: "heavy" };
const cities = {};
for (const seed of [7, 8]) {
  const { tmj, tsj, avenues: { trunk, dorado } } = makeCity(seed), map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const { cols, rows, objects } = map, id = (c, r) => map.tileAt("ground", c, r)?.id, isCross = (c, r) => id(c, r) === 3;
  const lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), signals = buildSignals(lanes, cols, rows, isCross), mid = trunk.y + 2;
  const fleet = () => createTransit({ objects, signals, isCross, vehicle: VEHICLE });
  cities[seed] = { map, trunk, lanes, signals, isCross, fleet, mid };
  const of = (type) => objects.filter((o) => o.type === type), kinds = walkKindsOf(map), walk = (c, r) => kinds[r * cols + c] === KIND.WALK;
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
    const layer = tmj.layers.at(-1), others = tmj.layers.slice(0, -1).flatMap((l) => l.objects ?? []).map((o) => o.id);
    assert.deepEqual([layer.name, layer.objects.length, tmj.nextlayerid], ["transit", 15, layer.id + 1]);
    layer.objects.forEach((o, k) => assert.equal(o.id, Math.max(...others) + 1 + k));
    assert.equal(tmj.nextobjectid, layer.objects.at(-1).id + 1);
    assert.equal(tmj.layers.slice(0, -1).flatMap((l) => l.objects ?? []).filter((o) => ["station", "portal", "stop"].includes(o.type)).length, 0);
    // as the avenue's own grass still tells: it was laid over asphalt
    const grass = objects.filter((o) => o.type === "cover" && o.properties.surface === "grass" && o.y / T === mid);
    let changed = 0;
    for (const o of grass) for (let c = o.x / T; c < (o.x + o.w) / T; c++) if (id(c, mid) !== 0) { assert.equal(id(c, mid), 1); changed++; }
    assert.equal(changed, 5 * 7 + 2 * 9);
  });

  test(`the glass stops Kino at the busway, on no cell people walk on; roofs stay low (seed ${seed})`, () => {
    const { solids, boxes } = stationScene(objects, standIn, { tile: T });
    for (const s of solids) for (let r = Math.floor(s.y / T); r * T < s.y + s.h; r++) for (let c = Math.floor(s.x / T); c * T < s.x + s.w; c++) assert.ok(!walk(c, r), `${c},${r}`);
    assert.ok(solids.length === 5 * 3 + 2 * 4 && Math.max(...boxes.map((b) => b.z1)) <= 56);
    for (const b of boxes) assert.ok(b.y0 >= (mid - 1) * T && b.y1 <= (mid + 2) * T, "over a car lane");
  });
}
const all = (tr, f) => { for (const b of tr.buses) if (b.placed) f(b); };

for (const [seed, from] of [[7, 777777], [8, 12345]]) test(`24 hours of buses (seed ${seed}, lights from ${from}): lights, distance, stops, frequency`, () => {
  const { signals, fleet, trunk, isCross } = cities[seed], tr = fleet(), n = tr.buses.length;
  // the junctions with their crosswalks, along the avenue
  const crossings = signals.junctions.filter((J) => J.cells.some((k) => k.r === trunk.y)).map((J) => {
    let a = Math.min(...J.cells.map((k) => k.c)), b = Math.max(...J.cells.map((k) => k.c)) + 1;
    while (isCross(a - 1, trunk.y + 1)) a--;
    while (isCross(b, trunk.y + 1)) b++;
    return { J, a: a * T, b: b * T };
  });
  const was = tr.buses.map(() => ({ placed: false, x: 0, y: 0, speed: 0, doors: false, since: 0, at: 0, seen: 0 })), left = [[], []], calls = new Map(), service = Array(24).fill(0), trips = [];
  const open = [];
  let nearest = Infinity, shut = 0;
  for (let k = 0; k < 24 * 60000 / DAY_DT; k++) {
    const clock = from + k * DAY_DT, hour = clock === from ? 0 : (k * DAY_DT / 60000) % 24;
    tr.update(k ? DAY_DT : 0, clock, hour);
    let on = 0;
    for (let i = 0; i < n; i++) {
      const b = tr.buses[i], w = was[i], x0 = b.x - L / 2, x1 = b.x + L / 2;
      if (b.placed) {
        on++;
        assert.ok(b.y === (b.hx > 0 ? (trunk.y + 3) * T + 14 : (trunk.y + 2) * T - 14) && Math.abs(b.hx) === 1 && b.speed >= 0 && b.speed <= 170.001);
        if (w.placed) {
          assert.ok(Math.abs(b.x - w.x) <= Math.max(b.speed, w.speed) * DAY_DT / 1000 + 0.6 && b.y === w.y && (b.x - w.x) * b.hx >= -1e-6, `jumped from ${w.x} to ${b.x}`);
          assert.ok(Math.abs(b.speed - w.speed) < 25, `speed ${w.speed} to ${b.speed}`);
        } else if (k) { left[b.hx > 0 ? 0 : 1].push(k * DAY_DT); w.at = k; assert.equal(b.speed, 0); }
        for (const { J, a, b: end } of crossings) if (x1 > a && x0 < end) {
          assert.ok(signals.greenAt(J, b.hx > 0 ? 1 : 3, clock) < 2, `on the crossing at ${a / T} with the light red`);
          assert.ok(b.speed > 0 || (Math.min(x1 - a, end - x0) <= 0), "stands on a crossing");
        }
        for (let j = 0; j < i; j++) { const o = tr.buses[j]; if (o.placed && o.y === b.y) nearest = Math.min(nearest, Math.abs(o.x - b.x) - L); }
        if (b.doors) {
          const hall = cities[seed].map.objects.find((o) => ["station", "portal"].includes(o.type) && o.name === b.next.name);
          assert.ok(b.speed === 0 && Math.abs(b.x - hall.x - hall.w / 2) < 0.01, `${b.next.name}: not at the platform`);
          if (!w.doors) { w.since = k; calls.set(b.next.name, (calls.get(b.next.name) ?? 0) + 1); }
        } else if (w.doors && w.since) { const ms = (k - w.since) * DAY_DT; assert.ok(ms > 6940 && ms < 90000, `doors open ${ms}`); open.push(ms); }
        // shut, but still standing by the platform it just served
        if (!b.doors && b.speed === 0 && w.placed && !w.doors) { const o = cities[seed].map.objects.find((q) => q.type === "station" && Math.abs((b.x - q.x - q.w / 2) * b.hx - 32) <= 32); if (o && o.name !== b.next.name) shut++; }
      } else if (w.placed) {
        if (w.at) trips.push((k - w.at) * DAY_DT / 1000);
        assert.ok(cities[seed].map.objects.some((o) => o.type === "portal" && w.x - L / 2 >= o.x && w.x + L / 2 <= o.x + o.w), "turns in the street");
      }
      w.placed = b.placed; w.x = b.x; w.y = b.y; w.speed = b.speed; w.doors = b.placed && b.doors;
    }
    service[Math.floor(hour)] = Math.max(service[Math.floor(hour)], on);
  }
  const between = (list, a, b) => list.filter((t) => t >= a * 60000 && t < b * 60000).length;
  if (FULL) console.log(`seed ${seed}: one way ${Math.min(...trips).toFixed(0)}-${Math.max(...trips).toFixed(0)} s, mean ${(trips.reduce((a, b) => a + b) / trips.length).toFixed(0)}; in service by hour ${service.join(" ")}; each way by hour ${service.map((_, h) => between(left[0], h, h + 1)).join(" ")}`);
  assert.ok(nearest >= L - 0.5, `${nearest} between two`);
  // 331 to 365 at most, 222 to 243 on average, over ten starts of the lights
  assert.ok(Math.max(...trips) < 375, `${Math.max(...trips)} s one way`);
  assert.equal(calls.size, 7, "every station is served");
  assert.equal(shut, 0, "stood by a platform with its doors shut");
  if (FULL) console.log(`doors open ${(open.reduce((a, b) => a + b) / open.length / 1000).toFixed(1)} s on average, at most ${Math.max(...open) / 1000}`);
  for (const list of left) {
    // From the portal in the east one bus leaves with each green of its first light: 6 or 7 of the 9 due in three rush hours.
    for (const [a, b, least, most] of [[6, 9, 6, 10], [16, 19, 6, 10], [9, 16, 9, 13], [0, 4.5, 2, 4]]) assert.ok(between(list, a, b) >= least && between(list, a, b) <= most, `${between(list, a, b)} buses from ${a} to ${b}`);
  }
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

test("nobody steps before a bus: whoever sets foot on the avenue's crosswalks is across before one comes", () => {
  const { map, lanes, signals, isCross, fleet, trunk } = cities[7], tr = fleet(), crossing = createCrossing({ lanes, signals, cols: map.cols, rows: map.rows, isCross });
  const cells = [];
  for (let c = trunk.x; c < trunk.x + trunk.w; c++) for (const r of [trunk.y, trunk.y + 1, trunk.y + 3, trunk.y + 4]) if (isCross(c, r)) cells.push({ c, r, until: -1, box: { x: c * T, y: (r < trunk.y + 2 ? trunk.y : trunk.y + 3) * T, w: T, h: 2 * T } });
  let steps = 0;
  for (let k = 0; k < 20 * 60 * 20; k++) {
    const clock = k * 50;
    tr.update(k ? 50 : 0, clock, 17);
    for (const q of cells) {
      if (k % 4 === 0 && crossing.safe(q.c, q.r, [], clock)) { q.until = clock + 2 * T / 30 * 1000; steps++; } // two cells at the slowest pace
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
          assert.ok(d <= (Math.abs(q.hy) > 0.02 && beside ? 4 : 2), `${q.vehicle.id} at ${q.x / T},${q.y / T} on the bus at ${b.x / T}, ${d} deep, clock ${start + t}`); // 4: the corner of a tail in a turn
        }
      });
    }
    assert.equal(cars.stats.redEntries, 0);
  }
  if (FULL) console.log(`seed ${seed}: ${near} near a bus, ${moved} of them moving, ${heavies} frames of small buses and trucks on the avenue`);
  assert.ok(near > 1000 && moved > 300 && heavies > 1000, `${near} ${moved} ${heavies}`);
});

test("by night: two lights a bus outside the portals, stations lit until 23:30, all within the renderer's batches", () => {
  const { map, lanes, signals, fleet, trunk } = cities[7], night = createLights(map.objects, PROPS), tr = fleet(), cars = createTraffic({ lanes, tile: T, vehicles: VEHICLES, signals });
  const vehicles = cars.cars.concat(tr.buses), count = (hour, list, x) => { let n = 0; night.draw({ ambient() {}, light() { n++; } }, hour, x, (trunk.y + 2) * T, 1280, 576, list, x, 0, 32, [], signals, 0); return n; };
  const ids = map.objects.filter((o) => ["station", "portal"].includes(o.type)).map((o) => o.id), mine = night.list.filter((q) => ids.includes(q.id));
  assert.ok(mine.length === 7 && mine.every((q) => q.until === 23.5));
  tr.update(0, 1000, 21);
  const out = tr.buses.find((b) => b.placed && !b.inside), hidden = tr.buses.find((b) => b.placed && b.inside);
  assert.equal(count(21, [out], out.x) - count(21, [], out.x), 2);
  if (hidden) assert.equal(count(21, [hidden], hidden.x) - count(21, [], hidden.x), 0);
  let most = 0;
  for (let c = trunk.x; c < trunk.x + trunk.w; c += 6) for (let k = 0, t = c * 1000; k < 20; k++) { // running, the camera at its highest
    for (let j = 0; j < 30; j++) { t += DT; cars.update(DT, c * T, (trunk.y + 2) * T, 1000, 700, t); tr.update(DT, t, 18.9); }
    most = Math.max(most, count(18.9, vehicles, c * T));
  }
  if (FULL) console.log(`lights on Carrera 30: ${most} at most`);
  assert.ok(most <= 64);
  // the drawing: both halves lap over the bellows, and end to end they are as long as the bus
  const { front, rear, bellows } = BUSES, gap = L - front.length - rear.length;
  assert.ok(gap > 10 && gap < bellows.length && front.width === 28 && rear.width === 28);
});
