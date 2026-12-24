// The city as it is built: a building is drawn inside its lot but for what rises (inset.mjs), and what stands on the ground stays put.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cinemaScene } from "../game/cinema.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { houseScene } from "../game/houses.mjs";
import { createInset } from "../game/kit/inset.mjs";
import { FACING, UP, buildChunks } from "../game/kit/td-mesh.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { STANDING_Z, markStanding } from "../game/kit/topdown-gl.mjs";
import { PROPS } from "../game/props.mjs";
import { shopBoxes } from "../game/shops.mjs";
import { stationScene } from "../game/stations.mjs";

const T = 32, O = { tile: T, floorH: T };
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });

test("in the whole city the trees, posts and stalls are kept on their foot, all of them and nothing else, fronts lifted or not", () => {
  const atlas = paintAtlas({ canvas: {}, drawImage() {}, fillRect() {}, clearRect() {} }, 1024, 2048, 2048);
  const barrio = houseScene(map.objects, atlas, PROPS, O), stations = stationScene(map.objects, atlas, { tile: T, ground: (c, r) => map.tileAt("ground", c, r)?.id }), cinema = cinemaScene(map.objects, atlas, O);
  const mesh = {
    cols: map.cols, rows: map.rows, ...O, chunk: 16, props: atlas.props, groundAt: () => null,
    boxes: [...shopBoxes(map.objects, atlas, O), ...barrio.boxes, ...stations.boxes, ...cinema.boxes], gables: barrio.gables, decals: barrio.decals.concat(stations.decals, cinema.decals),
    buildingAt: (c, r) => { const p = map.tileAt("buildings", c, r)?.properties; return p ? { floors: p.floors, roof: atlas.roof[p.style], wall: atlas.wall[p.style], ...barrio.houseAt(c, r), ...cinema.cells.get(`${c},${r}`) } : null; },
  };
  const floorsAt = (c, r) => Math.min(map.tileAt("buildings", c, r)?.properties.floors ?? 0, 2);
  const inset = createInset({ cols: map.cols, rows: map.rows, ...O, floorsAt, sameAt: (c, r) => map.tileAt("buildings", c, r).id });
  const at = (q) => `${Math.fround(q[0][0])},${Math.fround(q[0][1])},${Math.fround(q[0][2])}`, tall = barrio.veils.filter((q) => q.quad?.[0][2] > STANDING_Z);
  for (const chunks of [buildChunks(mesh), buildChunks({ ...mesh, inset })]) {
  const found = [];
  for (const { vertices } of chunks) {
    const v = Float32Array.from(vertices), n = markStanding(v), before = found.length;
    for (let o = 0; o < v.length; o += 24) if (v[o + 5] !== vertices[o + 5]) { found.push(`${v[o]},${v[o + 1]},${v[o + 2]}`); assert.ok(vertices[o + 5] < UP, "none is lifted: the shader turns what stands about its foot"); assert.equal((v[o + 5] % UP) - 9 * FACING, vertices[o + 5], "its shade is kept"); }
    assert.equal(found.length - before, n);
  }
  assert.ok(tall.length > 1000, `${tall.length}`);
  assert.deepEqual(found.sort(), tall.map((q) => at(q.quad)).sort());
  }
});

test("a building is drawn inside its lot but for what rises to the north; the ground and what stands on it do not move", () => {
  const uv = { u0: 0, v0: 0, u1: 0.1, v1: 0.1 }, floorsAt = (c, r) => (c === 1 && r >= 2 && r <= 3 ? 2 : 0);
  const tree = (y) => ({ x0: 40, y0: y - 8, x1: 56, y1: y, z: 24, shade: 1, quad: [[40, y - 8, 24, 0, 0], [56, y - 8, 24, 0.1, 0], [56, y, 2, 0.1, 0.1], [40, y, 2, 0, 0.1]] });
  const inset = createInset({ cols: 3, rows: 6, ...O, floorsAt, sameAt: () => 1 }), rect = inset.rectAt(1, 2);
  const chunks = buildChunks({ cols: 3, rows: 6, ...O, chunk: 16, inset, groundAt: () => uv, decals: [tree(56), tree(152)],
    buildingAt: (c, r) => (floorsAt(c, r) ? { floors: 2, roof: uv, wall: uv } : null) });
  assert.ok(rect.L > 0, "too tall for its two cells");
  let lifted = 0;
  for (const { vertices: v, y0 } of chunks) for (let o = 0; o < v.length; o += 6) {
    const x = v[o], y = v[o + 1], z = v[o + 2], up = Math.floor(v[o + 5] / UP) / 4;
    if (z === 0 || x === 40 || x === 56) assert.equal(up, 0, `ground or tree at ${x},${y},${z}`);
    if (!up) continue;
    lifted++;
    assert.ok(x >= 32 && x <= 64 && y >= rect.y0 && y <= rect.y1, `only the building's own: ${x},${y}`);
    assert.ok(y - up >= rect.y0 - rect.L - 0.25 && y - up <= y && y - up >= y0, `drawn at ${y - up}`);
  }
  assert.ok(lifted > 0);
});
