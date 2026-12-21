import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";

test("the shipped Bogota map is a valid game map", async () => {
  const url = new URL("../game/assets/bogota_centro.tmj", import.meta.url);
  const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  assert.equal(map.cols, 112); assert.equal(map.rows, 112);
  const p = map.properties;
  assert.ok(String(p.fuente).includes("OpenStreetMap"));
  assert.equal(p.spawnCol, 40); assert.equal(p.spawnRow, 56);
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
    const g = map.tileAt("ground", c, r);
    assert.ok(g && Number.isInteger(g.id) && g.id >= 0 && g.id <= 7, `ground ${c},${r}`);
    if (g.id === 4) assert.equal(g.properties.solid, true, `water ${c},${r} solid`);
    const b = map.tileAt("buildings", c, r);
    if (b) {
      const bp = b.properties;
      assert.ok(Number.isInteger(bp.floors) && bp.floors >= 1 && bp.floors <= 8, `floors ${c},${r}`);
      assert.ok(Number.isInteger(bp.style) && bp.style >= 0 && bp.style <= 3, `style ${c},${r}`);
      assert.equal(bp.solid, true);
    }
  }
  assert.equal(map.tileAt("buildings", 40, 56), null);
  assert.notEqual(map.tileAt("ground", 40, 56).properties.solid, true);
});
