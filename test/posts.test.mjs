import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { houseScene, postBases, postFoot } from "../game/houses.mjs";
import { coversOf, hidden, settlePosts } from "../game/posts.mjs";
import { shopBoxes } from "../game/shops.mjs";
import { stationScene } from "../game/stations.mjs";
import { cinemaScene } from "../game/cinema.mjs";
import { PROPS } from "../game/props.mjs";

const T = 32;
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const idAt = (c, r) => map.tileAt("ground", c, r)?.id, floorsAt = (c, r) => map.tileAt("buildings", c, r)?.properties.floors ?? 0;

test("an awning or a roof over its art hides a post; what is lower than it there, or beside it, does not", () => {
  const at = { x: 100, y: 100 }, over = (x0, y0, z1) => [{ x0, y0, x1: x0 + 20, y1: y0 + 8, z1 }];
  assert.ok(hidden(at, over(90, 62, 23)));
  assert.ok(!hidden(at, over(90, 62, 14)), "a wall lower than the post's top");
  assert.ok(!hidden(at, over(106, 62, 23)), "beside it");
  assert.ok(!hidden(at, over(90, 101, 23)), "before its foot");
});

test("in the city no post is left under anything: they go along their own pavement, never to a road or a crosswalk", () => {
  // as main.js does
  const atlas = paintAtlas({ canvas: {}, drawImage() {}, fillRect() {}, clearRect() {} }, 1024, 2048, 2048), signs = map.objects.filter((o) => o.type === "sign");
  const barrio = houseScene(map.objects.filter((o) => o.type !== "sign"), atlas, PROPS, { tile: T, floorH: T });
  const shops = shopBoxes(map.objects, atlas, { tile: T, floorH: T }), stations = stationScene(map.objects, atlas, { tile: T, ground: idAt }), cinema = cinemaScene(map.objects, atlas, { tile: T, floorH: T });
  const covers = coversOf({ cols: map.cols, rows: map.rows, floorH: T, floorsAt, boxes: shops.concat(barrio.boxes, stations.boxes, cinema.boxes), gables: barrio.gables, decals: barrio.decals.concat(stations.decals, cinema.decals), veils: barrio.veils });
  const city = { objects: map.objects, idAt, builtAt: (c, r) => floorsAt(c, r) > 0, covers, others: barrio.veils.concat(barrio.solids.map((q) => ({ x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h }))) };
  const before = signs.map(postFoot), said = settlePosts(city);
  assert.ok(said.hidden > 30 && said.moved === said.hidden, JSON.stringify(said));
  for (const [i, o] of signs.entries()) {
    const at = postFoot(o), name = `${o.properties.lines} at ${at.x},${at.y}`;
    assert.ok(!hidden(at, covers), name);
    if (!o.foot) continue;
    assert.ok(Math.max(Math.abs(at.x - before[i].x), Math.abs(at.y - before[i].y)) <= 80, name);
    for (const [x, y] of [[at.x - 6, at.y - 6], [at.x + 5.9, at.y - 6], [at.x - 6, at.y - 0.1], [at.x + 5.9, at.y - 0.1]]) assert.ok(![0, 3, 4].includes(idAt(Math.floor(x / T), Math.floor(y / T))), name);
  }
  // Kino's grid and the drawing are where the post was put
  const moved = signs.find((o) => o.foot), [base] = postBases([moved]), drawn = houseScene([moved], atlas, PROPS, { tile: T, floorH: T }).decals[0];
  assert.deepEqual([base.x + 4, base.y + 5], [moved.foot.x, moved.foot.y]);
  assert.deepEqual([(drawn.x0 + drawn.x1) / 2, drawn.y1].map(Math.round), [moved.foot.x, moved.foot.y].map(Math.round));
  const again = signs.map(postFoot);
  settlePosts(city);
  assert.deepEqual(signs.map(postFoot), again);
});
