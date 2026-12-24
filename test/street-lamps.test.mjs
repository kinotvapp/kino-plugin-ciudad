// The lamps along the kerbs: tools/street-lamps.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND } from "../game/citizens.mjs";
import { createPlaces } from "../game/places.mjs";
import { PROPS } from "../game/props.mjs";
import { createLights } from "../game/lights.mjs";
import { headCorner } from "../game/light-cull.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { QUARTER } from "../tools/candelaria.mjs";
import { makeCity } from "../tools/make_city.mjs";
import { beforeFontibon } from "./pieces.mjs";
import { walkKindsOf } from "../tools/settle_people.mjs";
import { signArt } from "../tools/street-names.mjs";

const OUT = ({ x, y }) => x < QUARTER[0] * 32 || x >= (QUARTER[0] + QUARTER[2]) * 32 || y >= QUARTER[3] * 32; // La Candelaria was redrawn later: what is in it has the numbers its old objects had
const MINE = ["streetlamp", "streetlantern"];
const SIDES = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }, AROUND = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y]));
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const cellsOf = (b) => { const out = []; for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) out.push([c, r]); return out; };
const art = (o) => ({ x: o.x - PROPS[o.type].w / 2, y: o.y - PROPS[o.type].h / 2, w: PROPS[o.type].w, h: PROPS[o.type].h });
const cell = (c, r) => ({ x: c * 32, y: r * 32, w: 32, h: 32 });

for (const seed of [7, 8]) {
  const city = makeCity(seed), { tmj, tsj } = city, map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const kinds = walkKindsOf(map), places = createPlaces(map, { kinds }), road = laneRoad(map), W = map.cols;
  const ground = (c, r) => map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r), zone = (c, r) => places.zoneAt(c * 32, r * 32).key;
  const of = (...types) => map.objects.filter((o) => types.includes(o.type)), bulbs = new Map(createLights(of(...MINE), PROPS).list.map((l) => [l.id, l]));
  const lamps = of(...MINE).map((o) => {
    // the foot: the right end of the art, the left one when mirrored; a lantern's is in the middle
    const x = o.x + (o.type === "streetlantern" ? 0 : (o.properties.variant ? -1 : 1) * (PROPS.streetlamp.w / 2 - 5.5)), y = o.y + PROPS[o.type].h / 2, foot = { x: x - 5.5, y: y - 8, w: 11, h: 8 }, c = Math.floor(x / 32), r = Math.floor((y - 1) / 32);
    const roads = Object.entries(SIDES).filter(([, [dx, dy]]) => road(c + dx, r + dy)).map(([side]) => side);
    return { ...o, foot, c, r, roads, bulb: bulbs.get(o.id), at: `${c},${r}` };
  });

  test(`every neighbourhood has lamps, both ways round, and La Candelaria lanterns (seed ${seed})`, () => {
    const n = (z) => lamps.filter((q) => zone(q.c, q.r) === z).length;
    assert.ok(n("chapinero") > 40 && n("centro") > 70 && n("restrepo") > 80 && n("sancristobal") > 45 && n("chico") > 110);
    for (const q of lamps) assert.equal(q.type === "streetlantern", zone(q.c, q.r) === "candelaria", q.at);
    assert.ok(n("candelaria") >= 10);
    if (seed === 7) assert.equal(lamps.filter((q) => OUT(q) && !["fontibon", "lamps"].includes(q.layer)).length, 453); // two made room for Carrera 23
    for (const v of [0, 1]) assert.ok(lamps.filter((q) => q.properties.variant === v).length > lamps.length / 4);
  });

  test(`99 % of the pavement along the streets lies within 7 cells of a light, and the next one is in sight (seed ${seed})`, () => {
    const lights = of("lamp", "lantern", "pole", ...MINE).map((o) => [o.x / 32 - 0.5, o.y / 32 - 0.5]);
    let all = 0, lit = 0;
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < W; c++) {
      if (ground(c, r) !== 1 || built(c, r) || !Object.values(SIDES).some(([x, y]) => road(c + x, r + y))) continue;
      const d = Math.min(...lights.map(([x, y]) => Math.hypot(x - c, y - r)));
      all++; lit += d <= 7;
      assert.ok(d <= 12, `${c},${r} is dark`);
    }
    assert.ok(all > 7000 && lit / all >= 0.99, `${lit / all}`); // 99.8 % with both seeds
  });

  test(`never two together, nor by a light that was there (seed ${seed})`, () => {
    const old = of("lamp", "lantern", "pole");
    for (const [i, a] of lamps.entries()) {
      for (const b of lamps.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 4 * 32, `${a.at} by ${b.at}`);
      for (const b of old) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 5 * 32, `${a.at} by a ${b.type}`);
    }
  });

  test(`the foot is on free pavement at the kerb, off the crosswalks, their waiting cells and the corners (seed ${seed})`, () => {
    for (const q of lamps) {
      for (const [c, r] of cellsOf(q.foot)) assert.ok(c === q.c && r === q.r, `${q.at}: the foot in two cells`);
      assert.ok([1, 5].includes(ground(q.c, q.r)) && kinds[q.r * W + q.c] === KIND.WALK, q.at);
      assert.ok(!AROUND.some(([x, y]) => ground(q.c + x, q.r + y) === 3), `${q.at} by a crosswalk`);
      assert.ok(q.roads.length < 2, `${q.at} on a corner`);
      if (!q.roads.length && q.layer !== "lamps") assert.ok(["sancristobal", "candelaria", "fontibon"].includes(zone(q.c, q.r)), `${q.at} away from the road`); // "lamps": the dark corners, wherever they are
      for (const [c, r] of cellsOf(art(q))) assert.ok(!built(c, r) && ground(c, r) !== 3, `${q.at} over ${c},${r}`);
    }
  });

  test(`beside a vertical street the bulb hangs over the road (seed ${seed})`, () => {
    const beside = lamps.filter((q) => q.type === "streetlamp" && ["e", "w"].includes(q.roads[0]));
    assert.ok(beside.length > 150);
    for (const q of beside) assert.ok(road(Math.floor(q.bulb.x / 32), q.r) && Math.sign(q.bulb.x - q.foot.x - 5.5) === SIDES[q.roads[0]][0], q.at);
  });

  test(`clear of all other art, signs, traffic lights, awnings, doors and the stalls' people (seed ${seed})`, () => {
    const boxes = map.objects.flatMap((o) => {
      const p = o.properties;
      if (MINE.includes(o.type)) return [];
      if (o.type === "sign") return Object.values(signArt(o.x, o.y, p.lines.split("|")));
      if (o.type === "door") return [{ x: o.x - 16, y: o.y - 16, w: 32, h: 32 }];
      if (o.type === "stall") { const c = Math.floor(o.x / 32), r = Math.floor(o.y / 32), [x, y] = SIDES[p.seller]; return [art(o), cell(c + x, r + y), ...[-1, 0, 1].map((k) => cell(c + k, r + 1))]; }
      if (o.point) return Object.hasOwn(PROPS, o.type) && p.z === undefined ? [art(o)] : [];
      if (p.faces) return [...p.faces].map((f) => ({ x: o.x + SIDES[f][0] * 10, y: o.y + SIDES[f][1] * 10, w: o.w, h: o.h }));
      return o.layer === "civic" || ["wall", "booth", "pump", "court", "bridge", "jetty"].includes(o.type) ? [o] : [];
    });
    for (const h of places.homes) boxes.push(cell(h.c, h.r));
    const sidewalk = (c, r) => ground(c, r) === 1 && !built(c, r);
    for (const J of buildSignals(buildLanes(W, map.rows, road, busways(map)), W, map.rows, (c, r) => ground(c, r) === 3).junctions) {
      const cs = J.cells.map((k) => k.c), rs = J.cells.map((k) => k.r);
      for (const a of J.approaches) { const h = headCorner(Math.min(...cs) * 32, Math.min(...rs) * 32, (Math.max(...cs) + 1) * 32, (Math.max(...rs) + 1) * 32, a.dir, 24, 32, sidewalk); boxes.push({ x: h.x - 10, y: h.y - 10, w: 24, h: 24 }); }
    }
    for (const q of lamps) for (const b of boxes) assert.ok(!hit(art(q), b), `${q.at} over ${b.type ?? "art"} ${b.x},${b.y}`);
  });

  test(`they were added after the stalls, before the parked cars, and close no cell (seed ${seed})`, () => {
    // Fontibón's came with it, later
    const before = beforeFontibon(city).tmj.layers.flatMap((l) => (l.objects ?? []).map((o) => ({ ...o, layer: l.name }))), n = before.filter((o) => MINE.includes(o.type)).length;
    const mine = before.filter((o) => o.layer === "props" && o.type !== "parked").slice(-n), late = mine.filter(OUT), ids = before.filter((o) => !["park", "transit"].includes(o.layer) && ![...MINE, "parked"].includes(o.type)).map((o) => o.id);
    assert.ok(mine.every((o) => MINE.includes(o.type)) && Math.min(...late.map((o) => o.id)) > Math.max(...ids));
    assert.ok(Math.min(...before.filter((o) => o.type === "parked" && OUT(o)).map((o) => o.id)) > Math.max(...late.map((o) => o.id)));
    assert.deepEqual(walkKindsOf({ ...map, objects: map.objects.filter((o) => !MINE.includes(o.type)), tileAt: map.tileAt }), kinds);
  });
}
