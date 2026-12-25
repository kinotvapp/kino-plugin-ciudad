import test from "node:test";
import assert from "node:assert/strict";
import { PAINTS, paintOf, paintInto, hashOf } from "../game/paint.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { PAINT_SLOTS, SPRITE_FRAG, SPRITE_VERT } from "../game/kit/td-glsl.mjs";

const vehicle = (id) => VEHICLES.find((v) => v.id === id), N = 20000;
// The share of each colour among N cars of a kind.
function shares(v) {
  const n = {};
  for (let uid = 1; uid <= N; uid++) { const id = PAINTS[paintOf(v, uid) - 1].id; n[id] = (n[id] ?? 0) + 1 / N; }
  return (...ids) => ids.reduce((a, id) => a + (n[id] ?? 0), 0);
}

test("what has its own colour, and only that", () => {
  for (const v of VEHICLES) assert.equal(!!v.paint, !["taxi", "police", "buseta"].includes(v.id), v.id);
  for (const id of ["taxi", "police", "buseta"]) assert.equal(paintOf(vehicle(id), 7), 0);
  assert.ok(PAINTS.length < PAINT_SLOTS);
});

test("as in Bogotá: two thirds white, grey, silver and black; bright bikes, white trucks, no sedan passes for a taxi", () => {
  const plain = ["white", "silver", "grey", "graphite", "black"], crossover = shares(vehicle("crossover"))(...plain);
  assert.ok(crossover > 0.63 && crossover < 0.72, `${crossover}`);
  for (const id of ["motorbike", "sport", "convertible"]) assert.ok(shares(vehicle(id))(...plain) < 0.5, id);
  assert.ok(shares(vehicle("delivery-truck"))("white") > 0.6);
  assert.equal(shares(vehicle("sedan"))("yellow"), 0);
  const sober = shares({ ...vehicle("sedan"), sober: true });
  assert.ok(sober("black", "graphite", "grey", "navy", "blue", "wine") > 0.8);
});

test("a car's colour is its name's alone: the same after it comes back, another for others", () => {
  const sedan = vehicle("sedan");
  assert.equal(paintOf(sedan, "p41'"), paintOf(sedan, "p41"));
  assert.equal(paintOf(sedan, "p41''"), paintOf(sedan, "p41"));
  assert.equal(paintOf({ ...sedan }, 41), paintOf(sedan, 41));
  assert.notEqual(hashOf("p41"), hashOf("p42"));
  assert.ok(new Set(Array.from({ length: 200 }, (_, i) => paintOf(sedan, i + 1))).size > 10);
});

test("the paint: the green is taken for the colour, what is not green stays", () => {
  const px = Uint8ClampedArray.from([10, 110, 10, 255, 200, 50, 40, 255, 90, 90, 90, 255]);
  paintInto(px, [1, 0.5, 0]);
  assert.deepEqual([...px], [180, 95, 10, 255, 200, 50, 40, 255, 90, 90, 90, 255]);
  // the shader's: the same, before the light and the shine
  assert.match(SPRITE_FRAG, /c\.rgb \+= max\(0\.0, c\.g - max\(c\.r, c\.b\)\) \* vPaint\.a \* \(1\.7 \* vPaint\.rgb - vec3\(0\.0, 1\.0, 0\.0\)\);\s+vec3 l = scene/);
  assert.match(SPRITE_VERT, /float paint = floor\(\(8\.0 - aShade\) \/ 4096\.0\);[^\n]*\n\s*float shade = aShade \+ 4096\.0 \* paint;/);
});
