// The vehicles parked in the streets: where tools/parked.mjs puts them, game/parked.mjs, and the traffic of the real city going
// round them. KINO_SIM_FULL=1 also prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, DIR, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { createParked } from "../game/parked.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { boxSolid, solidGrid } from "../game/collide.mjs";
import { houseScene } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { pumpCells } from "../game/shops.mjs";
import { loadMap, standIn } from "../tools/settle_people.mjs";
import { makeCity } from "../tools/make_city.mjs";
import { beforeFontibon } from "./pieces.mjs";

const FULL = !!process.env.KINO_SIM_FULL, T = 32;
const gap = (a, b) => Math.hypot(Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0), Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0)) / T;
const inside = (o, x, y) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h;
const cities = {};
for (const seed of [7, 8]) {
  const city = makeCity(seed), { tmj, tsj } = city, map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const { cols, rows, objects } = map, id = (c, r) => map.tileAt("ground", c, r)?.id, lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), signals = buildSignals(lanes, cols, rows, (c, r) => id(c, r) === 3), { nodes } = lanes;
  const inJ = new Uint8Array(cols * rows), parked = createParked(objects, VEHICLES), of = (...types) => objects.filter((o) => types.includes(o.type));
  for (const j of signals.junctions) for (const x of j.cells) inJ[x.r * cols + x.c] = 1;
  const junction = (n) => inJ[nodes[n].r * cols + nodes[n].c] === 1, straight = (n) => !junction(n) && nodes[n].next.length === 1 && nodes[n].prev.length === 1 && nodes[nodes[n].next[0]].dir === nodes[n].dir && nodes[nodes[n].prev[0]].dir === nodes[n].dir;
  const points = of("parked"), cars = parked.list.map((p, i) => {
    const c = Math.floor(p.x / T), r = Math.floor(p.y / T), { dir } = points[i].properties, where = (o) => inside(o, p.x, p.y);
    return { ...p, c, r, dir, box: parked.solids[i], node: lanes.at(c, r, dir), at: `${p.vehicle.id} ${c},${r}`, street: objects.find((o) => o.layer === "streets" && where(o))?.name, barrio: of("barrio").find(where).name };
  });
  cities[seed] = { tmj, map, cols, rows, lanes, signals, nodes, junction, straight, parked, cars, of };

  test(`parked: in the middle of a lane of an ordinary street, the way it goes, each kind where it belongs (seed ${seed})`, () => {
    for (const p of cars) {
      const [lx, ly] = DIR[(p.dir + 3) % 4];
      assert.deepEqual([p.x % T, p.y % T], [16, 16], p.at);
      assert.ok(p.node >= 0 && straight(p.node) && lanes.at(p.c + lx, p.r + ly, (p.dir + 2) % 4) >= 0, `${p.at}: no lane, or none beside it`);
      assert.ok(p.street && !["Avenida Primera de Mayo", "Avenida Caracas", "Avenida Carrera 30", "Avenida El Dorado"].includes(p.street), `${p.at} on ${p.street}`);
      assert.ok(!["police", "buseta"].includes(p.vehicle.id), p.at);
      if (p.vehicle.id === "delivery-truck") assert.ok([...objects.filter((o) => o.layer === "shops"), ...of("market")].some((o) => gap(p.box, o) < 5), `${p.at} far from any shop`);
    }
    const n = (barrio, ...ids) => cars.filter((p) => (!barrio || p.barrio === barrio) && (!ids.length || ids.includes(p.vehicle.id))).length;
    if (FULL) for (const by of ["barrio", "vehicle"]) console.log(seed, Object.entries(Object.groupBy(cars, (p) => p[by].id ?? p[by])).map(([k, l]) => `${k} ${l.length}`).join(", "));
    assert.ok(cars.length >= 75 && cars.length <= 120, `${cars.length}`);
    for (const other of ["Centro", "San Cristóbal", "La Candelaria"]) for (const first of ["Chicó", "Restrepo", "Chapinero"]) assert.ok(n(other) >= 4 && n(first) > n(other), `${first} ${n(first)}, ${other} ${n(other)}`);
    const share = (barrio, f) => cars.filter((p) => p.barrio === barrio && f(p.vehicle)).length / n(barrio), grand = (v) => ["suv", "sport", "convertible"].includes(v.id);
    assert.ok(share("Chicó", (v) => v.sober) >= 0.7, "dark and sober in Chicó");
    assert.ok(share("Chicó", grand) > share("San Cristóbal", grand), "more of the sporty and big ones in Chicó");
    for (const p of cars) if (p.vehicle.paint && p.vehicle.kind === "car") assert.ok(p.vehicle.length <= 57.65 && p.vehicle.width <= 31, `${p.at} is bigger than the map was laid out with`);
    assert.ok(n("San Cristóbal", "motorbike") / n("San Cristóbal") > 1.5 * n("", "motorbike") / cars.length, "motorbikes in San Cristóbal");
    assert.ok(n("", "motorbike") >= 5 && n("", "taxi") >= 2 && n("", "taxi") <= 12 && n("", "delivery-truck") >= 2 && n("", "delivery-truck") <= 12);
  });

  test(`parked: away from junctions, bends, crosswalks, one another and the doors to keep free (seed ${seed})`, () => {
    // straight cells from the node on, and whether they end at a junction's (or its line) or at a bend
    const run = (n, links) => { let k = 0; while (k < 12 && !(links === "next" && signals.stopOf[n] >= 0) && straight(nodes[n][links][0])) { n = nodes[n][links][0]; k++; } return [k, k === 12 || signals.stopOf[n] >= 0 || junction(nodes[n][links][0])]; };
    const boxes = signals.junctions.map(({ cells }) => { const c = cells.map((k) => k.c), r = cells.map((k) => k.r), x = Math.min(...c), y = Math.min(...r); return { x: x * T, y: y * T, w: (Math.max(...c) + 1 - x) * T, h: (Math.max(...r) + 1 - y) * T }; });
    const spawn = { x: map.properties.spawnCol * T, y: map.properties.spawnRow * T, w: T, h: T };
    for (const [i, p] of cars.entries()) {
      const [back, fromJunction] = run(p.node, "prev"), [on, toLine] = run(p.node, "next");
      assert.ok(back > (fromJunction ? 3 : 5), `${p.at}: ${back} after a ${fromJunction ? "junction" : "bend"}`);
      assert.ok(on >= (toLine ? 5 : 8), `${p.at}: ${on} before a ${toLine ? "line" : "bend"}`);
      for (let r = p.r - 5; r <= p.r + 5; r++) for (let c = p.c - 5; c <= p.c + 5; c++) if (id(c, r) === 3) assert.ok(gap(p.box, { x: c * T, y: r * T, w: T, h: T }) >= 2, `${p.at} by the crosswalk ${c},${r}`);
      for (const q of cars.slice(i + 1)) if (q.street === p.street || (q.dir % 2 === p.dir % 2 && Math.abs(p.dir % 2 ? p.r - q.r : p.c - q.c) < 3)) assert.ok(Math.hypot(p.c - q.c, p.r - q.r) >= 12, `${p.at} and ${q.at}`);
      for (const o of of("police", "police-post", "hospital", "health-post", "gasolinera", "booth")) assert.ok(gap(p.box, o) >= 4, `${p.at} by the ${o.type}`);
      for (const o of of("house")) if (o.properties.garage) {
        const y = o.properties.front === "n" ? o.y - 160 : o.y + o.h;
        assert.ok(gap(p.box, { x: o.x + o.w * 0.68 - 23, y, w: 46, h: 160 }) > 0, `${p.at} before the garage of ${o.x},${o.y}`);
      }
      assert.ok(gap(p.box, spawn) >= 8, `${p.at} by the spawn`);
    }
    for (const b of boxes) assert.ok(cars.filter((p) => gap(b, { x: p.c * T, y: p.r * T, w: T, h: T }) < 12).length <= 2, `three round the junction ${b.x / T},${b.y / T}`);
  });

  test(`parked: added after all but the stations, and nothing else in the map changed for them (seed ${seed})`, () => {
    const { tmj } = beforeFontibon(city); // its own came with it, later
    const props = tmj.layers.find((l) => l.name === "props").objects, mine = props.slice(-props.filter((o) => o.type === "parked").length), buses = tmj.layers.find((l) => l.name === "transit").objects, others = tmj.layers.filter((l) => l.name !== "park").flatMap((l) => l.objects ?? []).filter((o) => o.type !== "parked" && !buses.includes(o)).map((o) => o.id);
    const late = mine.filter((o) => o.x < 200 * T || o.x >= 301 * T || o.y >= 58 * T), ids = late.map((o) => o.id); // La Candelaria was redrawn later: its own have numbers of its old objects
    assert.ok(mine.every((o) => o.type === "parked") && ids[0] > Math.max(...others) && ids.every((id, k) => !k || id > ids[k - 1]));
    assert.ok(buses[0].id > ids.at(-1));
  });

  // Buses never get past one: they keep out of its street from the junction before it. By the graph, as in traffic-sim.test.mjs.
  test(`parked: from every street open to them buses reach every other, and none leads only into a closed one (seed ${seed})`, () => {
    const cell = (n) => nodes[n].r * cols + nodes[n].c;
    const out = nodes.map((_, i) => (junction(i) ? [] : nodes[i].next.flatMap((m) => (junction(m) ? [0, 1].map((k) => signals.exitOf(m, k)).filter((x) => x >= 0) : cell(m) === cell(i) ? nodes[m].next.filter((x) => nodes[x].dir === nodes[m].dir) : [m]))));
    const inn = nodes.map(() => []);
    out.forEach((list, i) => list.forEach((m) => inn[m].push(i)));
    const flood = (from, links, ok = () => true) => { const got = new Set(from); for (const n of got) for (const m of links(n)) if (ok(m)) got.add(m); return got; };
    const ids = cars.map((p) => p.node), closed = flood(ids, (n) => nodes[n].prev, (n) => !junction(n)), past = flood(ids, (n) => nodes[n].next, (n) => !junction(n));
    const main = nodes.findIndex((n, i) => !junction(i) && of("avenida").some((o) => o.name === "Avenida Caracas" && inside(o, n.c * T, n.r * T)));
    const both = (ok) => [flood([main], (n) => out[n], ok), flood([main], (n) => inn[n], ok)], [f0, b0] = both(), [f, b] = both((n) => !closed.has(n));
    let open = 0;
    // Carrera 23 came when cars stood already in the streets it leads to: traffic.mjs keeps buses and trucks out of the stretches that lead nowhere else, or that they only get to past one
    const { area, junction: { calle20, calle16, row } } = city.fontibon, shut = (n) => (n.r >= row && n.r < row + 2 && n.c > calle20) || (n.dir === 2 && n.c === calle16 && n.r < row && n.r > area.y - 4);
    nodes.forEach((n, i) => {
      if (!f0.has(i) || !b0.has(i) || closed.has(i)) return;
      if ((!b.has(i) || !(f.has(i) || past.has(i))) && shut(n)) return;
      assert.ok(b.has(i), `a bus at ${n.c},${n.r} dir ${n.dir} can only go where it is held up`);
      if (!past.has(i)) { assert.ok(f.has(i), `no bus gets to ${n.c},${n.r} dir ${n.dir} any more`); open++; }
    });
    if (FULL) console.log(`seed ${seed}: buses use ${open} of ${[...f0].filter((n) => b0.has(n)).length} lane cells`);
  });

  test(`parked: a car gets past each of them (seed ${seed})`, () => {
    const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES.filter((v) => v.id === "pickup"), count: 1, seed, signals }), [a] = tr.cars; // the longest car
    tr.setParked(parked.list);
    let clock = 0;
    for (const p of cars) {
      const [dx, dy] = DIR[p.dir], from = lanes.at(p.c - 4 * dx, p.r - 4 * dy, p.dir), to = nodes[from].next[0];
      tr.put(0, nodes[from].c * T + 16, nodes[from].r * T + 16, from, to, nodes[to].next[0]);
      let t = 0;
      while ((a.tx - p.x) * dx + (a.ty - p.y) * dy < 64 && t < 20000) { t += 16; tr.update(16, p.x, p.y, 1500, 1400, clock += 16); }
      assert.ok(t < 20000, `nobody gets past ${p.at}`);
    }
  });
}

test("createParked: the list as setParked takes it, and who stands at a point", () => {
  const { list, solids, at } = createParked([{ id: 5, type: "bush", x: 0, y: 0, properties: {} }, { id: 9, type: "parked", x: 48, y: 80, properties: { vehicle: "taxi", dir: 1 } }, { id: 12, type: "parked", x: 208, y: 80, properties: { vehicle: "motorbike", dir: 2 } }], VEHICLES);
  const taxi = VEHICLES.find((v) => v.id === "taxi");
  assert.deepEqual(list[0], { id: 9, x: 48, y: 80, w: taxi.length, h: taxi.width, angle: Math.PI / 2, kind: "car", vehicle: taxi });
  assert.deepEqual(solids[0], { x: 48 - taxi.length / 2, y: 80 - taxi.width / 2, w: taxi.length, h: taxi.width });
  assert.equal(at(75, 80), list[0]);
  assert.equal(at(48, 92), list[0]);
  assert.equal(at(48, 96), null); // off its side, though as near as its nose
  assert.equal(at(78, 80), null);
  assert.equal(at(208, 90), list[1]); // this one stands along y
  assert.equal(at(218, 80), null);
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
// The camera stays a while by some of the parked cars, as in the game with more cars than it has. `vehicles`: all, or only heavy ones.
function drive(city, seed, { count = 30, places = 6, ms = 120000, vehicles = VEHICLES } = {}) {
  const { lanes, signals, parked, cars: standing } = city, bodies = standing.map((p) => ({ ...p, hx: DIR[p.dir][0], hy: DIR[p.dir][1] })), DT = 1000 / 60;
  const m = { passes: 0, overlaps: 0, onParked: 0, longest: 0, heavyLongest: 0, heavyBehind: 0, moving: 0, frames: 0, heavies: 0, breakerFires: 0, redEntries: 0 };
  for (let k = 0; k < places; k++) {
    const here = standing[Math.floor((k + (seed % 7) / 7) * standing.length / places)], tr = createTraffic({ lanes, tile: T, vehicles, count, seed: seed * 10 + k, signals }), wait = new Float64Array(count), out = new Uint8Array(count), px = new Float64Array(count), py = new Float64Array(count);
    tr.setParked(parked.list);
    for (let t = DT; t < ms; t += DT) {
      tr.update(DT, here.x, here.y, 900, 520, t);
      for (let i = 0; i < count; i++) {
        const c = tr.cars[i], heavy = c.vehicle.kind === "heavy";
        if (!c.placed) { wait[i] = out[i] = 0; continue; }
        m.frames++;
        if (heavy) m.heavies++;
        if (c.speed > 20) m.moving++;
        wait[i] = c.speed > 20 || Math.hypot(c.x - px[i], c.y - py[i]) > 20 ? 0 : wait[i] + DT;
        px[i] = c.x; py[i] = c.y;
        m.longest = Math.max(m.longest, wait[i]);
        if (heavy) m.heavyLongest = Math.max(m.heavyLongest, wait[i]);
        if (c.go >= 0 && !out[i]) m.passes++;
        out[i] = c.go >= 0 ? 1 : 0;
        for (const b of bodies) {
          if (Math.abs(b.x - c.x) > 130 || Math.abs(b.y - c.y) > 130) continue;
          if (depth(c, b) > 0) m.onParked++;
          const ahead = (b.x - c.x) * c.hx + (b.y - c.y) * c.hy;
          if (heavy && ahead > 0 && Math.abs((b.x - c.x) * c.hy - (b.y - c.y) * c.hx) < 8) m.heavyBehind++;
        }
        for (let j = 0; j < i; j++) { const b = tr.cars[j]; if (b.placed && Math.abs(c.x - b.x) < 90 && Math.abs(c.y - b.y) < 90 && depth(c, b) > 2) m.overlaps++; }
      }
    }
    m.breakerFires += tr.stats.breakerFires; m.redEntries += tr.stats.redEntries;
  }
  m.moving = +(m.moving / m.frames).toFixed(3);
  return m;
}
function check(m) {
  assert.equal(m.onParked, 0, "a car on a parked one");
  assert.equal(m.overlaps, 0, "two cars overlap");
  assert.equal(m.redEntries, 0, "red entries");
  assert.equal(m.breakerFires, 0, "breaker fires");
  assert.equal(m.heavyBehind, 0, "a bus or truck behind a parked one");
}
for (const [map, seed] of [[7, 1], [7, 2], [7, 3], [8, 4]]) test(`traffic of the real city round all of them (map ${map}, seed ${seed}): cars pass, nothing touches, nobody waits for good`, () => {
  const m = drive(cities[map], seed);
  if (FULL) console.log(`map ${map}, seed ${seed}`, JSON.stringify(m));
  check(m);
  assert.ok(m.passes >= 10, `${m.passes} passes`);
  assert.ok(m.longest < 75000, `${m.longest} ms standing`);
  assert.ok(m.moving >= 0.35, `moving ${m.moving}`);
});
test("only buses and trucks: they find their way", () => {
  const m = drive(cities[7], 5, { count: 10, vehicles: VEHICLES.filter((v) => v.kind === "heavy") });
  if (FULL) console.log("heavy", JSON.stringify(m));
  check(m);
  assert.ok(m.heavyLongest < 60000 && m.moving >= 0.35, `${m.heavyLongest} ms standing, moving ${m.moving}`);
});
test("the parked cars are worked out once: with one more halted anywhere, who can pass is what it is when all are worked out anew", () => {
  const { lanes, signals, parked } = cities[7], { nodes } = lanes, inJ = new Set(signals.junctions.flatMap((j) => j.cells.map((k) => k.r * lanes.cols + k.c)));
  const tr = createTraffic({ lanes, tile: T, vehicles: [VEHICLES[0]], count: 1, seed: 1, signals }), [car] = tr.cars, seen = [0, 0];
  tr.setParked(parked.list);
  nodes.forEach((n, i) => {
    if (i % 211 !== 5 || n.next.length !== 1 || inJ.has(n.r * lanes.cols + n.c) || parked.at((n.c + 0.5) * T, (n.r + 0.5) * T)) return;
    const x = (n.c + 0.5) * T, y = (n.r + 0.5) * T;
    tr.put(0, x, y, i, n.next[0], nodes[n.next[0]].next[0]); car.cruise = car.speed = 0;
    tr.halt(car);
    for (let k = 0; k < 500 && !car.halted; k++) tr.update(16, x, y, 1e9, 1e9, k * 16);
    if (!car.halted) return;
    const can = tr.passable(car);
    tr.setParked(parked.list);
    assert.equal(tr.passable(car), can, `at ${n.c},${n.r}`);
    seen[can ? 1 : 0]++;
    tr.remove(car);
  });
  assert.ok(seen[0] > 5 && seen[1] > 5, `${seen}`);
});
test("trucks and small buses are not left to drive round one block: at 331,66 they were", () => {
  const { lanes, signals, parked } = cities[7], tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES.filter((v) => v.kind === "heavy"), count: 12, seed: 3, signals });
  tr.setParked(parked.list);
  for (let t = 16; t < 40000; t += 16) {
    tr.update(16, 331 * T, 66 * T, 900, 0, t);
    // up column 322, along row 60, down 340 and back along 72, between the corners
    const on = (c, x, y, dx, dy) => c.hx * dx + c.hy * dy > 0.95 && (x ? Math.abs(c.x / T - x - 0.5) < 0.25 && c.y / T > 63 && c.y / T < 70 : Math.abs(c.y / T - y - 0.5) < 0.25 && c.x / T > 325 && c.x / T < 338);
    for (const c of tr.cars) if (c.placed) assert.ok(![[322, 0, 0, -1], [0, 60, 1, 0], [340, 0, 0, 1], [0, 72, -1, 0]].some((w) => on(c, ...w)), `a ${c.vehicle.id} at ${c.x / T},${c.y / T}`);
  }
});
test("taken and given back: cars drive where one stood, go round one that is left, and it is as if all had been set anew", () => {
  const { lanes, signals, parked } = cities[7], tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES.filter((v) => v.kind === "car"), count: 20, seed: 2, signals }), [first] = parked.list;
  tr.setParked(parked.list);
  const uids = new Set(), dir = first.angle / (Math.PI / 2), n = lanes.at(Math.floor(first.x / T), Math.floor(first.y / T), dir);
  // How many drive over the spot where it stands, and how many go round.
  const passing = (ms, from) => { let over = 0; for (let t = from; t < from + ms; t += 16) { tr.update(16, first.x, first.y, 900, 0, t); for (const c of tr.cars) { if (!c.placed) continue; uids.add(c.uid); if (Math.hypot(c.x - first.x, c.y - first.y) < 12) over++; } } return over; };
  assert.equal(passing(40000, 0), 0, "through it");
  tr.take(first);
  assert.ok(passing(60000, 40000) > 0, "nobody drives where it stood");
  for (const c of tr.cars) if (c.placed && Math.hypot(c.x - first.x, c.y - first.y) < 160) tr.remove(c);
  const left = { ...first, halted: true };
  tr.giveBack(left);
  assert.equal(tr.passable(left), true);
  assert.equal(passing(40000, 100000), 0, "through the one that was left");
  const [car] = tr.cars, { uid } = car;
  tr.take(car);
  assert.ok(!car.placed);
  passing(3000, 140000);
  assert.ok(!car.placed || car.uid !== uid, "the same one again");
  assert.ok(uids.size > 20 && n >= 0);
  // One across a street with no room beside it shuts it.
  const across = { x: first.x, y: first.y, w: 80, h: 26, angle: first.angle + Math.PI / 2, halted: true };
  tr.take(left); tr.giveBack(across);
  assert.equal(tr.passable(across), false);
});
test("one car that stands, on every eleventh lane cell of the map in turn (FULL: on every one): who may go where is settled each time", () => {
  for (const { lanes, signals } of Object.values(cities)) {
    const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, signals });
    for (const n of lanes.nodes.filter((_, i) => FULL || i % 11 === 0)) tr.setParked([{ x: (n.c + 0.5) * T, y: (n.r + 0.5) * T, w: 48, h: 26, angle: n.dir * Math.PI / 2, kind: "car" }]); // an endless loop here is what this is about
  }
});

// The game does not look (it takes long on a phone, and the map stays as it is): a new map must not shut one in.
test("parked: every vehicle of the lots has a way out to a road", async () => {
  const map = await loadMap(), tiles = map.layers.filter((l) => l.type === "tilelayer"), pumps = pumpCells(map.objects, T);
  const solid = (c, r) => pumps.has(`${c},${r}`) || tiles.some((l) => { const g = map.tileAt(l.name, c, r); return g?.properties.solid === true && g.id !== 4; });
  const road = (x, y) => { const id = map.tileAt("ground", Math.floor(x / T), Math.floor(y / T))?.id; return id === 0 || id === 3; };
  const { solids, lots } = createParked(map.objects, VEHICLES, { solid, road: (c, r) => road(c * T, r * T) }), taken = new Set(lots.map((q) => q.id));
  const grid = solidGrid(map.cols, map.rows, T, solid, houseScene(map.objects.filter((o) => !taken.has(o.id)), standIn, PROPS, { tile: T, floorH: 28 }).solids.concat(solids));
  // By places it has room to turn in, a square as wide as it is, 16 apart and as far as 420.
  const leaves = ({ box: own, vehicle }) => {
    const w = vehicle.width, x = own.x + own.w / 2, y = own.y + own.h / 2, todo = [[0, 0]], seen = new Set(["0,0"]), others = { ...grid, buckets: grid.buckets.map((l) => l.filter((q) => q !== own)) };
    for (const [i, j] of todo) for (const [u, v] of [[i, j - 1], [i, j + 1], [i - 1, j], [i + 1, j]]) {
      const px = x + u * 16, py = y + v * 16;
      if (seen.has(`${u},${v}`) || Math.abs(px - x) > 420 || Math.abs(py - y) > 420 || boxSolid(others, { x: px - w / 2, y: py - w / 2, w, h: w })) continue;
      if (road(px, py)) return true;
      seen.add(`${u},${v}`); todo.push([u, v]);
    }
    return false;
  };
  assert.ok(lots.length >= 60, `${lots.length}`);
  assert.deepEqual(lots.filter((q) => !leaves(q)).map((q) => q.id), []);
});

test("parked: the patrol cars at the station are the police's, on nothing solid, and the grid people walk on is as with the props", async () => {
  const map = await loadMap(), tiles = map.layers.filter((l) => l.type === "tilelayer"), pumps = pumpCells(map.objects, T);
  const solid = (c, r) => pumps.has(`${c},${r}`) || tiles.some((l) => { const g = map.tileAt(l.name, c, r); return g?.properties.solid === true && g.id !== 4; });
  const road = (c, r) => { const id = map.tileAt("ground", c, r)?.id; return id === 0 || id === 3; };
  const { list, solids, lots } = createParked(map.objects, VEHICLES, { solid, road }), marked = map.objects.filter((o) => o.type === "patrol"), mine = lots.filter((q) => q.vehicle.id === "police");
  assert.deepEqual(mine.map((q) => q.id), marked.map((o) => o.id)); // all five have room: side by side, none on another
  for (const q of mine) {
    const o = marked.find((o) => o.id === q.id), s = PROPS.patrol.solid, { x, y, w, h } = q.box;
    assert.deepEqual(q.was, { x: o.x + s.dx, y: o.y + s.dy, w: s.w, h: s.h });
    for (let r = Math.floor(y / T); r * T < y + h; r++) for (let c = Math.floor(x / T); c * T < x + w; c++) assert.ok(!solid(c, r) && !road(c, r), `${q.id} on ${c},${r}`);
    for (const b of solids) assert.ok(b === q.box || !(b.x < x + w && x < b.x + b.w && b.y < y + h && y < b.y + b.h), `${q.id} on another`);
    assert.equal(list.find((p) => p.id === q.id).vehicle, VEHICLES.find((v) => v.id === "police"));
  }
  assert.ok(!lots.some((q) => map.objects.find((o) => o.id === q.id).type === "patrol-moto"));
});
