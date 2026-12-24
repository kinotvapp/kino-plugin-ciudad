// The city as it is built: what is drawn leaning north (td-math.mjs's leanOf) and what stands on its foot.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cinemaScene } from "../game/cinema.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { houseScene } from "../game/houses.mjs";
import { LEAN_FROM } from "../game/kit/td-math.mjs";
import { FACING, buildChunks } from "../game/kit/td-mesh.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { markStanding } from "../game/kit/topdown-gl.mjs";
import { PROPS } from "../game/props.mjs";
import { shopBoxes } from "../game/shops.mjs";
import { stationScene } from "../game/stations.mjs";

const T = 32, O = { tile: T, floorH: T };
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });

test("in the whole city the renderer keeps on their foot the trees, posts and stalls, all of them and nothing else", () => {
  const atlas = paintAtlas({ canvas: {}, drawImage() {}, fillRect() {}, clearRect() {} }, 1024, 2048, 2048);
  const barrio = houseScene(map.objects, atlas, PROPS, O), stations = stationScene(map.objects, atlas, { tile: T, ground: (c, r) => map.tileAt("ground", c, r)?.id }), cinema = cinemaScene(map.objects, atlas, O);
  const chunks = buildChunks({
    cols: map.cols, rows: map.rows, ...O, chunk: 16, props: atlas.props, groundAt: () => null,
    boxes: [...shopBoxes(map.objects, atlas, O), ...barrio.boxes, ...stations.boxes, ...cinema.boxes], gables: barrio.gables, decals: barrio.decals.concat(stations.decals, cinema.decals),
    buildingAt: (c, r) => { const p = map.tileAt("buildings", c, r)?.properties; return p ? { floors: p.floors, roof: atlas.roof[p.style], wall: atlas.wall[p.style], ...barrio.houseAt(c, r), ...cinema.cells.get(`${c},${r}`) } : null; },
  });
  const at = (q) => `${Math.fround(q[0][0])},${Math.fround(q[0][1])},${Math.fround(q[0][2])}`, tall = barrio.veils.filter((q) => q.quad?.[0][2] > LEAN_FROM), found = [];
  for (const { vertices } of chunks) {
    const v = Float32Array.from(vertices), n = markStanding(v), before = found.length;
    for (let o = 0; o < v.length; o += 24) if (v[o + 5] >= 9 * FACING) { found.push(`${v[o]},${v[o + 1]},${v[o + 2]}`); assert.equal(v[o + 5] - 9 * FACING, vertices[o + 5], "its shade is kept"); }
    assert.equal(found.length - before, n);
  }
  assert.ok(tall.length > 1000, `${tall.length}`);
  assert.deepEqual(found.sort(), tall.map((q) => at(q.quad)).sort());
});
