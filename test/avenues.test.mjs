// Carrera 30, Primera de Mayo, El Dorado's new part and the streets that lead to them: tools/avenues.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { composed, makeCity, PROP_BOX } from "../tools/make_city.mjs";
import { beforeFontibon } from "./pieces.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, DIR, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { CARRERA_30, CITY_AT, elDorado, OLD } from "../tools/layout.mjs";

const T = 32, prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const cellsOf = (b) => { const out = []; for (let r = Math.floor(b.y / T); r * T < b.y + b.h; r++) for (let c = Math.floor(b.x / T); c * T < b.x + b.w; c++) out.push([c, r]); return out; };
const foot = (o) => { const s = PROP_BOX[o.type]?.solid; return s && { x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] }; };

for (const seed of [7, 8]) {
  const city = beforeFontibon(makeCity(seed)), { tmj, avenues: { trunk, mayo, down } } = city, W = tmj.width, H = tmj.height; // Carrera 23 came later: fontibon.test.mjs
  const map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : city.tsj), loadImage: async () => null });
  const layer = (n) => tmj.layers.find((l) => l.name === n).objects, props = layer("props"), points = props.filter((o) => o.point && PROP_BOX[o.type] && prop(o, "z") === undefined);
  const id = (c, r) => map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r), road = laneRoad(map);
  const lanes = buildLanes(W, H, road, busways(map)), signals = buildSignals(lanes, W, H, (c, r) => id(c, r) === 3), mid = trunk.y + 2, dorado = down.find((s) => s.w === 3);

  test(`where the avenues run (seed ${seed})`, () => {
    assert.ok(trunk.y > CARRERA_30[0] && trunk.y + trunk.h - 1 < CARRERA_30[1] && trunk.h === 5);
    assert.equal(trunk.x + trunk.w, mayo.x + mayo.w, "from Chicó's first calle to Primera de Mayo");
    assert.equal(dorado.x, elDorado(composed(seed).pieces.cols)[0] + 3);
    assert.equal(down.length, 6, "three calles of the city, El Dorado and Chicó's two");
    for (const { x, w, y } of down) for (let r = y; r < trunk.y; r++) for (let c = x; c < x + w; c++) assert.ok(road(c, r), `street ${c},${r}`);
    // two cells of sidewalk along the avenues, one along the calles; the inner one of Carrera 30 behind the kerb lane
    const walk = (c, r) => id(c, r) === 1 && !built(c, r);
    for (const { x, w, y } of down) for (let r = y + 3; r < trunk.y - 3; r++) for (let k = 1; k <= w - 1; k++) assert.ok(walk(x - k, r) && walk(x + w - 1 + k, r), `sidewalk by ${x},${r}`);
    for (let c = trunk.x; c < mayo.x; c++) for (const r of [trunk.y - 3, trunk.y - 2, trunk.y + trunk.h + 1, trunk.y + trunk.h + 2]) if (!road(c, r)) assert.ok(walk(c, r) || (id(c, r) === 3), `sidewalk ${c},${r}`);
    for (let r = mayo.y; r < trunk.y; r++) assert.ok(walk(mayo.x + mayo.w + 1, r) || road(mayo.x + mayo.w + 1, r), `sidewalk by Primera de Mayo ${r}`);
  });

  test(`every arm of every junction has its crosswalk, no lane shifts, no dead end (seed ${seed})`, () => {
    for (const j of signals.junctions) for (const a of j.approaches) {
      assert.equal(new Set(a.stopNodes.map((i) => `${lanes.nodes[i].c},${lanes.nodes[i].r}`)).size, 1); // two on one cell where a busway's avenue has two strands
      const n = lanes.nodes[a.stopNodes[0]], [dx, dy] = DIR[n.dir];
      for (const k of [1, 2]) assert.equal(id(n.c + dx * k, n.r + dy * k), 3, `arm ${n.dir} of ${j.cells[0].c},${j.cells[0].r}`);
    }
    // Carrera 30's crossings, each one junction over both halves
    const on = signals.junctions.filter((j) => j.cells.some((x) => x.r === trunk.y));
    assert.equal(on.length, 7);
    for (const j of on) assert.ok(j.cells.some((x) => x.r === trunk.y + 4), "both halves");
    assert.equal(lanes.jogs.size, 0);
    for (const n of lanes.nodes) for (const m of n.next) assert.notEqual(lanes.nodes[m].dir, (n.dir + 2) % 4, `U-turn at ${n.c},${n.r}`);
  });

  test(`green medians with room to pass a stopped car, kerb lanes clear of the crossings (seed ${seed})`, () => {
    const grass = props.filter((o) => o.type === "cover" && prop(o, "surface") === "grass"), solids = points.map(foot).filter(Boolean);
    const covered = new Set(grass.flatMap((o) => cellsOf({ x: o.x, y: o.y, w: o.width, h: o.height })).map(String));
    const platform = (c, r) => r === mid && id(c, r) === 1 && layer("transit").some((o) => { const out = o.type === "portal" ? T : 0; return prop(o, "gate") && c * T >= o.x - out && c * T < o.x + o.width + out && id(c, mid - 1) === 0; }); // a station's cells and the open one before a portal
    for (const k of covered) { const [c, r] = k.split(",").map(Number); assert.ok(platform(c, r) || (id(c, r) === 0 && road(c, r) && !signals.junctions.some((j) => j.cells.some((x) => x.c === c && x.r === r))), `green ${k}`); }
    for (const o of grass) {
      const flat = o.y / T === mid, n = Math.max(o.width, o.height) / T, x = o.x / T, y = o.y / T;
      const free = Array.from({ length: n }, (_, k) => !solids.some((s) => hit(s, { x: (flat ? x + k : x) * T, y: (flat ? y : y + k) * T, w: T, h: T })));
      let gaps = 0, run = 0;
      for (const f of [...free, false]) { if (f) run++; else { gaps += Math.floor(run / 6); run = 0; } }
      assert.ok(gaps >= (n >= 20 ? 2 : n >= 6 ? 1 : 0), `median ${x},${y} of ${n}: ${gaps} gaps`);
      if (flat) assert.ok(free.slice(0, 8).every(Boolean) && free.slice(-8).every(Boolean), "room for a station at both crosswalks");
    }
    for (let c = trunk.x; c < trunk.x + trunk.w; c++) assert.equal(covered.has(`${c},${mid}`), (id(c, mid) === 0 || platform(c, mid)) && !road(c, trunk.y - 1) && !road(c, trunk.y + trunk.h) && c > trunk.x + 1 && c < mayo.x, `median ${c}`);
    let bays = 0;
    for (const r of [trunk.y - 1, trunk.y + trunk.h]) for (let c = trunk.x; c < mayo.x; c++) if (id(c, r) === 7) {
      bays++;
      for (let k = -3; k <= 3; k++) assert.ok(id(c + k, r) !== 3 && !road(c + k, r) && id(c + k, trunk.y) !== 3, `kerb lane ${c},${r} near a crossing`);
      assert.ok(props.some((o) => o.type === "cover" && prop(o, "surface") === "asphalt" && c * T >= o.x && c * T < o.x + o.width && r * T === o.y));
    }
    assert.ok(bays > 250, `bays ${bays}`);
  });

  test(`trees and lamps along the avenues, none in anybody's way (seed ${seed})`, () => {
    const box = (o) => ({ x: o.x - PROP_BOX[o.type].w / 2, y: o.y - PROP_BOX[o.type].h / 2, w: PROP_BOX[o.type].w, h: PROP_BOX[o.type].h });
    const strip = (x, y, w, h) => points.filter((o) => o.x >= x * T && o.x < (x + w) * T && o.y >= y * T && o.y < (y + h) * T);
    const south = CITY_AT[1] + OLD.SOUTH + 2, areas = { "Carrera 30": strip(trunk.x, trunk.y - 5, trunk.w, trunk.h + 10), "El Dorado": strip(dorado.x - 5, south, 13, trunk.y - south), "Primera de Mayo": strip(mayo.x, mayo.y, mayo.w + 5, mayo.h) };
    for (const [name, list] of Object.entries(areas)) {
      const lamps = list.filter((o) => o.type === "lamp").length, trees = list.filter((o) => /^(tree|palm|pine)/.test(o.type)).length;
      assert.ok(lamps >= 8 && trees >= 8, `${name}: ${lamps} lamps, ${trees} trees`);
      for (const o of list) {
        const f = foot(o);
        if (f && o.type !== "stall") for (const [c, r] of cellsOf(f)) assert.ok(![1, 2, 3, 5].includes(id(c, r)), `${o.type} ${o.x},${o.y} stands on ${c},${r}`);
        for (const [c, r] of cellsOf(box(o))) assert.ok(!built(c, r), `${o.type} ${o.x},${o.y} in a building`);
      }
    }
  });

  test(`people walk from the city to all of it (seed ${seed})`, () => {
    const walk = (i) => !map.tileAt("buildings", i % W, Math.floor(i / W)) && [1, 2, 3, 5].includes(id(i % W, Math.floor(i / W)));
    const at = (c, r) => r * W + c, seen = new Set([at(map.properties.spawnCol, map.properties.spawnRow)]);
    for (const i of seen) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && !seen.has(j) && walk(j)) seen.add(j);
    for (const x of [trunk.x + 8, trunk.x + trunk.w - 9, dorado.x + 8]) for (const r of [trunk.y - 3, trunk.y + trunk.h + 2]) assert.ok(seen.has(at(x, r)), `Carrera 30 ${x},${r}`);
    const [cx, cy] = CITY_AT;
    for (let r = cy + OLD.SOUTH + 2; r < H; r++) for (let c = 0; c < cx + OLD.HILL; c++) if (walk(at(c, r))) assert.ok(seen.has(at(c, r)), `walkable pocket ${c},${r}`);
    assert.ok(layer("doors").every((o) => seen.has(at(Math.floor(o.x / T), Math.floor(o.y / T)))), "a door nobody reaches");
    const beside = (o) => cellsOf({ x: o.x - T, y: o.y - T, w: o.width + 2 * T, h: o.height + 2 * T });
    for (const o of layer("streets").filter((q) => q.name === "Transversal de la Loma")) assert.ok(beside(o).filter(([c, r]) => seen.has(at(c, r))).length >= Math.max(o.width, o.height) / T, `San Cristóbal ${o.x / T},${o.y / T}`);
  });
}
