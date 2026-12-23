import test from "node:test";
import assert from "node:assert/strict";
import { FOV_DEG, liveZ, Z_DRIVE, Z_WALK, Z_RUN } from "../game/camera.mjs";
import { CLIP } from "../game/kit/topdown-gl.mjs";

test("clip range covers the camera heights and roofs", () => {
  assert.ok(CLIP.NEAR < Z_WALK - 8 * 32);
  assert.ok(CLIP.FAR > Math.max(Z_RUN, Z_DRIVE) + 64);
});

test("visible ground at walking height is under 8 cells high, so that people are seen on a phone, the walls leaning no more", () => {
  const ground = 2 * Z_WALK * Math.tan((FOV_DEG * Math.PI / 180) / 2);
  assert.ok(ground > 7 * 32 && ground < 8 * 32, `${ground / 32} cells`);
  assert.ok(Math.abs(Z_WALK - 675) < 2);
});

test("the living city reaches further than what is seen on foot, and is all that is seen at the wheel", () => {
  for (const z of [Z_WALK, Z_RUN]) assert.ok(liveZ(z) > 1.3 * z);
  assert.equal(liveZ(Z_DRIVE), Z_DRIVE);
});
