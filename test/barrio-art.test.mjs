import test from "node:test";
import assert from "node:assert/strict";
import { paintAtlas } from "../game/city-art.mjs";

function ctx() {
  const fills = [];
  const c = { canvas: {}, fillStyle: "", drawImage() {}, fillRect: (x, y, w, h) => fills.push([c.fillStyle, x, y, w, h]) };
  return { c, fills };
}
const barrio = (a) => [...a.houseWalls, ...a.houseRoofs, a.door, a.garage, a.fence, a.patios.grass, a.patios.tile, a.patios.earth, a.patios.soil, a.court, a.line];
const old = (a) => [...a.ground, ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props), a.crossV,
  ...Object.values(a.signs), ...Object.values(a.awnings), ...Object.values(a.awningsV), a.pump];

test("barrio cells: in the upper 1024 px of a 1024x2048 atlas, no overlap, and no old cell moves", () => {
  const a = paintAtlas(ctx().c, 1024, 2048), b = paintAtlas(ctx().c, 1024);
  assert.equal(a.houseWalls.length, 8);
  assert.equal(a.houseRoofs.length, 3);
  const px = (r) => [r.u0 * 1024, r.v0 * 2048, r.u1 * 1024, r.v1 * 2048];
  assert.deepEqual(old(a).map(px), old(b).map((r) => [r.u0 * 1024, r.v0 * 1024, r.u1 * 1024, r.v1 * 1024]));
  const all = [...old(a), ...barrio(a)];
  const full = [...a.houseWalls, ...a.houseRoofs, a.door];
  for (const r of barrio(a)) {
    const [x0, y0, x1, y1] = px(r), side = full.includes(r) ? 120 : 56;
    assert.deepEqual([x1 - x0, y1 - y0], [side, side]);
    assert.ok(x0 >= 4 && x1 <= 1020 && y1 <= 1020);
  }
  for (const [i, p] of all.entries()) for (const q of all.slice(i + 1))
    assert.ok(p.u1 < q.u0 || q.u1 < p.u0 || p.v1 < q.v0 || q.v1 < p.v0, "overlap");
});

test("the asphalt patio is the asphalt ground cell", () => {
  const a = paintAtlas(ctx().c, 1024, 2048);
  assert.equal(a.patios.asphalt, a.ground[0]);
});

test("house walls have a plain top band (gable ends sample it); house roofs are seamless", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048);
  const cell = (r) => {
    const x0 = r.u0 * 1024, y0 = r.v0 * 2048, px = new Array(120 * 120);
    for (const [col, x, y, w, h] of fills) for (let j = Math.max(y, y0); j < Math.min(y + h, y0 + 120); j++)
      for (let i = Math.max(x, x0); i < Math.min(x + w, x0 + 120); i++) px[(j - y0) * 120 + i - x0] = col;
    return px;
  };
  const walls = a.houseWalls.map(cell);
  for (const w of walls) assert.equal(new Set(w.slice(0, 24 * 120)).size, 1);
  assert.equal(new Set(walls.map((w) => w[0])).size, 8);
  for (const r of a.houseRoofs.map(cell))
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) assert.equal(r[y * 120 + x], r[((y + 60) % 120) * 120 + ((x + 60) % 120)]);
});
