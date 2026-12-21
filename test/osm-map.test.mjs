import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";

test("generated Bogota map loads through the real kit", async () => {
  const url = new URL("../tools/maps/bogota_centro.tmj", import.meta.url);
  const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  assert.equal(map.cols % 16, 0);
  assert.equal(map.rows % 16, 0);
  const names = map.layers.map((l) => l.name);
  assert.deepEqual(names, ["ground", "buildings"]);
  assert.ok(map.tileAt("ground", 5, 5));
  assert.ok(map.tileAt("buildings", 0, 0).properties.solid);
  const p = map.properties;
  assert.equal(map.tileAt("buildings", p.spawnCol, p.spawnRow), null);
});
