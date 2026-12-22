import test from "node:test";
import assert from "node:assert/strict";
import { lightVisible } from "../game/light-cull.mjs";

const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
test("lights cull against the view around the camera centre", () => {
  assert.ok(lightVisible(box(300, 300, 400, 400), 500, 500, 400, 300), "left of and above the centre, inside the view");
  assert.ok(lightVisible(box(310, 360, 330, 380), 500, 500, 400, 300), "just inside the left/top edge");
  assert.ok(!lightVisible(box(100, 100, 200, 200), 500, 500, 400, 300), "left of the view");
  assert.ok(!lightVisible(box(300, 0, 400, 340), 500, 500, 400, 300), "above the view");
  assert.ok(!lightVisible(box(710, 400, 760, 500), 500, 500, 400, 300), "right of the view");
  assert.ok(!lightVisible(box(400, 660, 500, 700), 500, 500, 400, 300), "below the view");
});

import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { headCorner } from "../game/light-cull.mjs";

test("every light head of the real city stands on a sidewalk cell", async () => {
  const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const { cols, rows } = map, T = 32;
  const layers = map.layers.filter((L) => L.type === "tilelayer");
  const walk = (c, r) => map.tileAt("ground", c, r)?.id === 1 && !layers.some((L) => map.tileAt(L.name, c, r)?.properties.solid === true);
  const sg = buildSignals(buildLanes(cols, rows, laneRoad(map), busways(map)), cols, rows, (c, r) => map.tileAt("ground", c, r)?.id === 3);
  const bad = [];
  for (const J of sg.junctions) {
    let c0 = cols, c1 = -1, r0 = rows, r1 = -1;
    for (const k of J.cells) { c0 = Math.min(c0, k.c); c1 = Math.max(c1, k.c); r0 = Math.min(r0, k.r); r1 = Math.max(r1, k.r); }
    for (const a of J.approaches) {
      const h = headCorner(c0 * T, r0 * T, (c1 + 1) * T, (r1 + 1) * T, a.dir, T * 0.75, T, walk);
      if (!walk(Math.floor(h.x / T), Math.floor(h.y / T))) bad.push(`${c0},${r0} dir ${a.dir}`);
    }
  }
  assert.deepEqual(bad, []);
});
