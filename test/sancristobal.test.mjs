// San Cristóbal's crosswalks and feeder stops (tools/sancris.mjs) and its park (tools/park.mjs). How cars give way at the crosswalks: yield.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createPlaces } from "../game/places.mjs";
import { buildSignals } from "../game/signals.mjs";
import { stationScene } from "../game/stations.mjs";
import { createTransit } from "../game/transit.mjs";
import { stopsOf } from "../game/ways.mjs";
import { makeCity, PROP_BOX } from "../tools/make_city.mjs";
import { standIn, walkKindsOf } from "../tools/settle_people.mjs";
import { cellsOf } from "../tools/stalls.mjs";
import { beforeFontibon, dayBefore } from "./pieces.mjs";

const T = 32, hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a, b) => Math.hypot(Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0), Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0)) / T;
const art = (o) => { const { w, h } = PROP_BOX[o.type]; return { x: o.x - w / 2, y: o.y - h / 2, w, h }; };

for (const seed of [7, 8]) {
  const city = makeCity(seed), { tmj, tsj, late } = city, map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const { cols: W, rows: H, objects } = map, kinds = walkKindsOf(map), id = (c, r) => map.tileAt("ground", c, r)?.id, walk = (c, r) => kinds[r * W + c] === KIND.WALK, isCross = (c, r) => id(c, r) === 3;
  const lanes = buildLanes(W, H, laneRoad(map), busways(map)), signals = buildSignals(lanes, W, H, isCross), places = createPlaces(map, { kinds });
  const far = (from, k = kinds) => { const d = new Map([[from, 0]]); for (const [i, n] of d) for (const j of [i - 1, i + 1, i - W, i + W]) if ((k[j] === KIND.WALK || k[j] === KIND.CROSS) && !d.has(j)) d.set(j, n + 1); return d; };
  const spawn = map.properties.spawnRow * W + map.properties.spawnCol, reached = far(spawn);
  const mine = objects.filter((o) => o.layer === "park"), of = (type) => mine.filter((o) => o.type === type), stops = objects.filter((o) => o.type === "stop" && o.properties.kind === "bus");
  const ring = objects.filter((o) => o.type === "transversal"), onRing = (c, r) => ring.some((o) => hit(o, { x: c * T, y: r * T, w: T, h: T }));
  const zebra = [...late.cells.keys()].filter((i) => id(i % W, Math.floor(i / W)) === 3).map((i) => [i % W, Math.floor(i / W)]), corners = zebra.filter(([c, r]) => onRing(c, r) && !isCross(c - 1, r) && !isCross(c, r - 1));
  const parks = of("park"), inPark = (c, r) => parks.some((o) => c * T >= o.x && c * T < o.x + o.w && r * T >= o.y && r * T < o.y + o.h);

  test(`the ring street has four crosswalks without lights, pavement at both ends, in sight on its earth (seed ${seed})`, () => {
    assert.deepEqual([zebra.length, corners.length], [16, 4]);
    const crossing = createCrossing({ lanes, signals, cols: W, rows: H, isCross });
    for (const [c, r] of corners) {
      for (const y of [r, r + 1]) assert.ok(isCross(c, y) && isCross(c + 1, y) && walk(c - 1, y) && walk(c + 2, y) && id(c - 1, y) === 1 && id(c + 2, y) === 1, `${c},${y}`);
      for (let y = r - 4; y <= r + 5; y++) assert.ok(laneRoad(map)(c, y) && laneRoad(map)(c + 1, y), `${c},${y}: a bend too near`);
      assert.ok(crossing.zoneOf(r * W + c) >= 0 && crossing.zoneOf(r * W + c) === crossing.zoneOf((r + 1) * W + c + 1), `${c},${r}: the cars do not know`);
      assert.equal(of("stripe").filter((o) => o.x >= c * T && o.x + o.w <= (c + 2) * T && o.y >= r * T && o.y + o.h <= (r + 2) * T).length, 4);
    }
    // on both sides of the barrio, one by the court and one by each shop
    const cells = corners.map(([c, r]) => ({ x: c * T, y: r * T, w: 2 * T, h: 2 * T })), near = (o) => Math.min(...cells.map((q) => gap(q, o)));
    const [bakery, shop] = ["panaderia", "tienda"].map((t) => objects.find((o) => o.type === t && o.x > 340 * T)), court = objects.find((o) => o.type === "court" && o.layer === "props" && o.x > 340 * T);
    assert.ok(near(court) <= 8, `court ${near(court)}`);
    if (seed === 7) assert.ok(near(bakery) <= 2 && near(shop) <= 8, `${near(bakery)}, ${near(shop)}`);
    assert.ok(corners.filter(([c]) => c < 370).length === 2 && corners.filter(([c]) => c > 380).length === 2);
  });

  test(`they shorten the way between San Cristóbal's doors by a fifth at least (seed ${seed})`, () => {
    const homes = places.homes.filter((h) => h.zone === "sancristobal").filter((_, i) => i % 6 === 0).map((h) => h.r * W + h.c), before = kinds.slice();
    for (const [c, r] of zebra) if (onRing(c, r)) before[r * W + c] = KIND.ROAD;
    const mean = (k) => { let sum = 0, n = 0; for (const a of homes) { const d = far(a, k); for (const b of homes) if (d.has(b)) { sum += d.get(b); n++; } } return sum / n; };
    const [was, is] = [mean(before), mean(kinds)];
    assert.ok(is < 0.8 * was, `${was} -> ${is}`);
  });

  test(`the feeder's stops: people wait on cells of their own, in nobody's way (seed ${seed})`, () => {
    assert.equal(stops.length, 5);
    assert.equal(new Set(stops.map((o) => o.name)).size, 5);
    const without = kinds.slice();
    for (const o of stops) {
      const { name, lines, wait } = o.properties, [x, y, w, h] = wait.split(",").map(Number), c = Math.floor(o.x / T), r = Math.floor(o.y / T);
      assert.deepEqual([o.layer, o.point, name, lines, w * h], ["transit", true, o.name, "Alimentador", 2]);
      assert.ok(c >= x && c < x + w && r >= y && r < y + h, name);
      assert.ok([[2, 0], [-2, 0], [0, 2], [0, -2]].some(([i, j]) => onRing(c + i, r + j) && walk(c + i / 2, r + j / 2)), `${name}: not behind the kerb`);
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { assert.ok(walk(i, j) && reached.has(j * W + i) && id(i, j) === 1, `${name}: ${i},${j}`); without[j * W + i] = KIND.SOLID; }
      const box = { x: x * T, y: y * T, w: w * T, h: h * T };
      assert.ok([...of("shelter-wood"), ...of("stop-sign")].some((q) => gap(art(q), box) < 1), `${name}: no shelter, no sign`);
    }
    // whoever walks past goes exactly as far as if nobody could stand there
    const round = far(spawn, without);
    for (const [i, d] of reached) if (without[i] !== KIND.SOLID) assert.equal(round.get(i), d, `${i % W},${Math.floor(i / W)}`);
    assert.ok(places.homes.every((h) => !late.cells.has(h.r * W + h.c)), "a front door gives onto one of them now");
    // Until the feeder's buses run nobody waits for them (stopsOf of ways.mjs): turn this round when they do.
    assert.ok(stops.every((o) => !stopsOf(map, kinds).some((q) => Math.abs(q.x - o.x) < T && Math.abs(q.y - o.y) < T)), "people wait where no bus comes");
  });

  test(`TransmiKino's lines do not see them (seed ${seed})`, () => {
    const transit = createTransit({ objects, signals, isCross, vehicle: { length: 205, width: 28, kind: "heavy" } });
    assert.deepEqual(transit.lines.map((l) => l.name), ["K", "B"]);
    assert.ok(transit.stops.length === 13 && transit.stops.every((s) => !stops.some((o) => o.name === s.name)));
  });

  test(`Parque San Cristóbal: what is in it, by its name, and all of it reached (seed ${seed})`, () => {
    for (const [type, least] of [["court", 1], ["goal", 1], ["goal-back", 1], ["slide", 2], ["swing", 2], ["gym", 2], ["bench", 14], ["lamp", 10], ["booth", 1], ["parasol", 4], ["bush", 30], ["dog", 3], ["pigeons", 1], ["bridge", 2]]) assert.ok(of(type).length >= least, `${type} ${of(type).length}`);
    assert.ok(["tree", "tree-small", "pine", "palm"].reduce((n, t) => n + of(t).length, 0) >= 20);
    const kiosk = of("booth")[0], here = places.near(kiosk.x, kiosk.y + 80, 3).find((q) => q.kind === "park");
    assert.deepEqual([here.name.es, here.zone], ["el Parque San Cristóbal", "sancristobal"]);
    let ground = 0;
    for (const i of late.cells.keys()) { const c = i % W, r = Math.floor(i / W); if (inPark(c, r) && [1, 2, 5].includes(id(c, r))) { ground++; assert.ok(kinds[i] === KIND.SOLID || reached.has(i), `${c},${r} cannot be reached`); } }
    assert.ok(ground > 300, `${ground}`);
    // ways in: from the avenue over the creek, from the footpath over it, and from the barrio's alleys
    const outside = [...late.cells.keys()].flatMap((i) => [i - 1, i + 1, i - W, i + W]).filter((i) => !late.cells.has(i) && kinds[i] === KIND.WALK && Math.floor(i / W) > 175 && i % W < 376);
    assert.ok(outside.some((i) => i % W === 343) && outside.some((i) => id(i % W, Math.floor(i / W)) === 2) && new Set(outside.filter((i) => i % W > 354).map((i) => i % W)).size >= 2);
    const { decals, boxes } = stationScene(parks, standIn, { tile: T });
    assert.ok(decals.length > 60 && boxes.length === 2, "its name by the gate");
  });

  test(`nothing of it stands where people walk, on anything else or on the water (seed ${seed})`, () => {
    const solid = mine.filter((o) => o.point && PROP_BOX[o.type].solid && o.type !== "parasol");
    for (const o of solid) { const [x, y, w, h] = PROP_BOX[o.type].solid; for (const [c, r] of cellsOf({ x: o.x + x, y: o.y + y, w, h })) if (o.type !== "slide") assert.ok(![1, 2, 3, 5].includes(id(c, r)), `${o.type} blocks ${c},${r}`); }
    const things = objects.filter((o) => o.point && PROP_BOX[o.type] && o.properties.z === undefined && o.x > 330 * T);
    for (const o of mine.filter((q) => q.point)) {
      const b = art(o);
      for (const q of things) assert.ok(q === o || !hit(b, art(q)), `${o.type} ${o.x / T},${o.y / T} on a ${q.type}`);
      for (const [c, r] of cellsOf(b)) assert.ok(!map.tileAt("buildings", c, r) && ![0, 3, 4].includes(id(c, r)), `${o.type} on ${c},${r}`);
      for (const h of places.homes) assert.ok(!hit(b, { x: h.c * T, y: h.r * T, w: T, h: T }), `${o.type} before a door`);
    }
  });

  test(`only added: new numbers after all others, and what went were plants of the park's own ground (seed ${seed})`, () => {
    const all = beforeFontibon(city).tmj.layers.flatMap((l) => l.objects ?? []), fresh = new Set([...mine, ...stops].map((o) => o.id)), others = all.map((o) => o.id).filter((n) => !fresh.has(n));
    assert.equal(new Set(all.map((o) => o.id)).size, all.length);
    assert.ok(Math.min(...fresh) > Math.max(...others) && tmj.nextobjectid > Math.max(...fresh));
    for (const [, o] of late.gone) assert.ok(["tree", "tree-small", "pine", "bush", "rock"].includes(o.type) && parks.some((q) => gap(art(o), q) < 7), `${o.type} ${o.x / T},${o.y / T}`);
    for (const i of late.cells.keys()) { const c = i % W, r = Math.floor(i / W), a = id(c, r); if (a === 3) assert.ok(onRing(c, r)); else assert.ok(inPark(c, r) || (c >= 343 && c < 376 && r > 175) || stops.some((o) => { const [x, y, w, h] = o.properties.wait.split(",").map(Number); return c >= x && c < x + w && r >= y && r < y + h; }), `${c},${r}`); }
    if (seed !== 7) return;
    // the city of the day before, to the last number: whoever changes that one on purpose takes a new hash
    assert.equal(createHash("sha256").update(JSON.stringify(dayBefore(city).tmj)).digest("hex"), "e156c6bf027c9009bfeaf68277f595bc4965c32a28c88667013615f60c93a3cb");
  });
}

test("in the big letters an accent stands above its letter, which keeps its size", () => {
  const ink = new Proxy({}, { get: (_, k) => k }), atlas = new Proxy(standIn, { get: (o, k) => (k === "colonial" ? { ink } : o[k]) });
  const heights = (name) => {
    const portal = { type: "portal", name, x: 0, y: 0, w: 256, h: 96, properties: { sign: "x", lines: "B" } };
    const dots = stationScene([portal], atlas, { tile: 32 }).decals.filter((d) => d.uv === "ivory" && d.y1 - d.y0 < 4);
    return [Math.min(...dots.map((d) => d.y0)), Math.max(...dots.map((d) => d.y1))];
  };
  const [top, low] = heights("PORTAL"), [accent, foot] = heights("CHICÓ");
  assert.deepEqual([foot, accent], [low, top - 9]);
});
