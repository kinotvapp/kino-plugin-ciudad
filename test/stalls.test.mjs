// The owner's street stalls: tools/stalls.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND } from "../game/citizens.mjs";
import { createPlaces } from "../game/places.mjs";
import { PROPS } from "../game/props.mjs";
import { headCorner } from "../game/light-cull.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { makeCity } from "../tools/make_city.mjs";
import { beforeFontibon } from "./pieces.mjs";
import { walkKindsOf } from "../tools/settle_people.mjs";
import { signArt } from "../tools/street-names.mjs";

const LAMPS = ["streetlamp", "streetlantern"];
const SELLS = ["ice-cream", "arepas", "wafers", "fruit", "coffee", "empanadas", "sweets", "flowers"], SIDES = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const cellsOf = (b) => { const out = []; for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) out.push([c, r]); return out; };
const art = (o) => ({ x: o.x - PROPS[o.type].w / 2, y: o.y - PROPS[o.type].h / 2, w: PROPS[o.type].w, h: PROPS[o.type].h });
const cell = (c, r) => ({ x: c * 32, y: r * 32, w: 32, h: 32 });

for (const seed of [7, 8]) {
  const city = makeCity(seed), { tmj, tsj } = city, map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const kinds = walkKindsOf(map), places = createPlaces(map, { kinds }), W = map.cols;
  const ground = (c, r) => map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r), walk = (c, r) => kinds[r * W + c] === KIND.WALK;
  const of = (type) => map.objects.filter((o) => o.type === type);
  const stalls = of("stall").map((o) => {
    const s = PROPS.stall.solid, foot = { x: o.x + s.dx, y: o.y + s.dy, w: s.w, h: s.h }, [[c, r]] = cellsOf(foot), [dx, dy] = SIDES[o.properties.seller];
    return { ...o, ...o.properties, foot, c, r, zone: places.zoneAt(o.x, o.y).key, at: `${o.properties.sells} ${c},${r}`,
      from: [c + dx, r + dy], buyers: [[c, r + 1], [c - 1, r + 1], [c + 1, r + 1]].filter(([x, y]) => walk(x, y)) };
  });

  test(`35 to 45 stalls, all eight kinds, half of them in the Centro and La Candelaria (seed ${seed})`, () => {
    assert.ok(stalls.length >= 35 && stalls.length <= 45, String(stalls.length));
    for (const [i, sells] of SELLS.entries()) {
      const mine = stalls.filter((s) => s.sells === sells);
      assert.ok(mine.length >= 3 && mine.every((s) => s.variant === i), `${sells} ${mine.length}`);
    }
    const n = (...zones) => stalls.filter((s) => zones.includes(s.zone)).length, half = n("centro", "candelaria") / stalls.length;
    assert.ok(half >= 0.45 && half <= 0.6, `centre ${half}`);
    if (seed === 7) assert.deepEqual(["candelaria", "centro", "chapinero", "restrepo", "sancristobal", "chico"].map((z) => n(z)), [6, 14, 5, 5, 5, 5]);
    if (seed === 7) assert.equal(of("cart").length, 10, "the hot dogs stay");
  });

  test(`each blocks one cell, with a seller and buyers on walkable ground of their own (seed ${seed})`, () => {
    const spawn = map.properties, reached = new Set([spawn.spawnRow * W + spawn.spawnCol]), used = new Set();
    for (const i of reached) for (const j of [i - 1, i + 1, i - W, i + W]) if (kinds[j] === KIND.WALK || kinds[j] === KIND.CROSS) reached.add(j);
    for (const s of stalls) {
      assert.deepEqual(cellsOf(s.foot), [[Math.floor(s.x / 32), Math.floor(s.y / 32)]], s.at); // the cell of its own point
      assert.ok(!walk(s.c, s.r), s.at);
      assert.ok(["n", "e", "w"].includes(s.seller) && walk(s.c, s.r + 1), `${s.at}: buyers in front, the seller elsewhere`);
      for (const [c, r] of [[s.c, s.r], s.from, ...s.buyers]) {
        assert.ok(!used.has(`${c},${r}`), `${s.at} shares ${c},${r}`); used.add(`${c},${r}`);
        if (c !== s.c || r !== s.r) assert.ok(walk(c, r) && reached.has(r * W + c), `${s.at}: ${c},${r} is cut off`);
      }
    }
    assert.ok(stalls.filter((s) => s.buyers.length > 1).length >= stalls.length * 0.9, "room for two buyers");
    for (const [i, a] of stalls.entries()) for (const b of stalls.slice(i + 1)) assert.ok(Math.hypot(a.c - b.c, a.r - b.r) >= 5, `${a.at} by ${b.at}`);
    // where people walked before, the cells beside a stall still reach each other without going far round
    for (const s of stalls.filter((q) => ground(q.c, q.r) !== 6)) {
      const near = Object.values(SIDES).map(([x, y]) => [s.c + x, s.r + y]).filter(([c, r]) => walk(c, r)), seen = new Set([near[0].join()]), todo = [near[0]];
      for (const [c, r] of todo) for (const [x, y] of Object.values(SIDES)) { const q = [c + x, r + y]; if (walk(...q) && Math.max(Math.abs(q[0] - s.c), Math.abs(q[1] - s.r)) <= 2 && !seen.has(q.join())) { seen.add(q.join()); todo.push(q); } }
      assert.ok(near.every((q) => seen.has(q.join())), `${s.at} cuts a way`);
    }
  });

  test(`never on asphalt, on a pavement only with two free cells across beside it (seed ${seed})`, () => {
    for (const s of stalls) {
      for (const [c, r] of cellsOf(art(s))) assert.ok([1, 2, 5, 6].includes(ground(c, r)) && !built(c, r), `${s.at} over ${c},${r}`);
      if (ground(s.c, s.r) !== 1) continue;
      const free = (c, r) => walk(c, r) && [1, 5].includes(ground(c, r));
      assert.ok(Object.values(SIDES).some(([x, y]) => [1, 2].every((d) => [-1, 0, 1].every((k) => free(s.c + x * d + y * k, s.r + y * d + x * k)))), `${s.at} closes the pavement`);
    }
  });

  test(`clear of all other art, signs, traffic lights, doors and water (seed ${seed})`, () => {
    const boxes = map.objects.flatMap((o) => {
      if (o.type === "stall") return [];
      if (o.type === "sign") return Object.values(signArt(o.x, o.y, o.properties.lines.split("|")));
      if (o.point) return Object.hasOwn(PROPS, o.type) && o.properties.z === undefined ? [art(o)] : [];
      return o.layer === "civic" || ["wall", "booth", "pump", "court", "bridge", "jetty"].includes(o.type) ? [o] : [];
    });
    const sidewalk = (c, r) => ground(c, r) === 1 && !built(c, r);
    for (const J of buildSignals(buildLanes(W, map.rows, laneRoad(map), busways(map)), W, map.rows, (c, r) => ground(c, r) === 3).junctions) {
      const cs = J.cells.map((k) => k.c), rs = J.cells.map((k) => k.r);
      for (const a of J.approaches) { const h = headCorner(Math.min(...cs) * 32, Math.min(...rs) * 32, (Math.max(...cs) + 1) * 32, (Math.max(...rs) + 1) * 32, a.dir, 24, 32, sidewalk); boxes.push({ x: h.x - 10, y: h.y - 10, w: 24, h: 24 }); }
    }
    for (const [i, s] of stalls.entries()) {
      const b = art(s);
      for (const q of [...boxes, ...stalls.slice(i + 1).map(art)]) assert.ok(!hit(b, q), `${s.at} over ${q.type ?? "art"} ${q.x},${q.y}`);
      for (const q of of("lake")) assert.ok(Math.hypot(Math.max(b.x - q.x - q.w / 2, q.x + q.w / 2 - b.x - b.w, 0), Math.max(b.y - q.y - q.h / 2, q.y + q.h / 2 - b.y - b.h, 0)) >= q.w / 2, `${s.at} in the water`);
      // neither the stall nor its people before a door, a shop's least of all
      for (const [c, r] of [[s.c, s.r], s.from, [s.c, s.r + 1]]) {
        for (const d of of("door")) assert.ok(!hit(cell(c, r), { x: d.x - 48, y: d.y - 48, w: 96, h: 96 }), `${s.at} before a door`);
        for (const h of places.homes) assert.ok(c !== h.c || r !== h.r, `${s.at} on a doorstep`);
      }
    }
  });

  test(`they were added after the city, before the street lamps: every older object keeps its id (seed ${seed})`, () => {
    const before = beforeFontibon(city).tmj, all = before.layers.flatMap((l) => (l.objects ?? []).map((o) => ({ ...o, layer: l.name }))), n = all.filter((o) => o.type === "stall").length; // Fontibón's came with it, later
    const ids = all.filter((o) => !["park", "transit"].includes(o.layer) && !["stall", "parked", ...LAMPS].includes(o.type)).map((o) => o.id), mine = before.layers.find((l) => l.name === "props").objects.filter((o) => !["parked", ...LAMPS].includes(o.type)).slice(-n);
    assert.ok(mine.every((o) => o.type === "stall") && Math.min(...mine.map((o) => o.id)) > Math.max(...ids));
    assert.equal(Math.min(...all.filter((o) => LAMPS.includes(o.type)).filter((o) => places.zoneAt(o.x, o.y).key !== "candelaria").map((o) => o.id)), Math.max(...mine.map((o) => o.id)) + 1); // La Candelaria was redrawn later
  });
}
