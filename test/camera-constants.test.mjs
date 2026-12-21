import test from "node:test";
import assert from "node:assert/strict";
import { FOV_DEG, Z_WALK, Z_RUN } from "../game/camera.mjs";
import { CLIP } from "../game/kit/topdown-gl.mjs";

test("clip range covers the camera heights and roofs", () => {
  assert.ok(CLIP.NEAR < Z_WALK - 8 * 32);
  assert.ok(CLIP.FAR > Z_RUN + 64);
});

test("visible ground at walking height matches the old 60 degree camera within 2%", () => {
  const ground = 2 * Z_WALK * Math.tan((FOV_DEG * Math.PI / 180) / 2);
  const old = 2 * 380 * Math.tan(Math.PI / 6);
  assert.ok(Math.abs(ground / old - 1) < 0.02);
});
