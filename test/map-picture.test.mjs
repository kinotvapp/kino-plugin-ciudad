// The map's picture (tools/make_map.py) is baked: it must be of the city as it is now.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url));

test("the picture was painted from the city as it is", () => {
  const layers = Object.fromEntries(JSON.parse(read("game/assets/city.tmj")).layers.map((l) => [l.name, l]));
  const rects = (name, type) => layers[name].objects.filter((o) => o.type === type).map((o) => [o.x, o.y, o.width, o.height]);
  const of = [layers.ground.data, layers.buildings.data, rects("streets", "avenida"), rects("transit", "busway"), rects("transit", "portal")];
  assert.equal(createHash("sha256").update(JSON.stringify(of)).digest("hex"), read("tools/map-picture.sha256").toString().trim(), "the city changed: run python tools/make_map.py");
});

test("the picture is 6 px a cell", () => {
  const b = read("game/sprites/map.webp");
  assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 16), "RIFFWEBPVP8 ");
  assert.deepEqual([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], [2400, 1632]);
});
