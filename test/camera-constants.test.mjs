import test from "node:test";
import assert from "node:assert/strict";
import { FOV_DEG, MOST_FLOORS, liveZ, Z_DRIVE, Z_WALK, Z_RUN } from "../game/camera.mjs";
import { CLIP } from "../game/kit/topdown-gl.mjs";

test("clip range covers what stands, from wherever the camera looks", () => {
  assert.ok(CLIP.NEAR < Z_WALK - CLIP.TALLEST, "the near plane goes with the camera, on foot too");
  assert.ok(CLIP.TALLEST > MOST_FLOORS * 32 + 64 && CLIP.UNDER > 0, "over the tallest roof and its sign, and under the ground");
});

test("visible ground at walking height is under 8 cells high, so that people are seen on a phone, through a narrow lens from far", () => {
  const ground = 2 * Z_WALK * Math.tan((FOV_DEG * Math.PI / 180) / 2);
  assert.ok(ground > 7 * 32 && ground < 8 * 32, `${ground / 32} cells`);
  assert.ok(Math.abs(ground - 250) < 1, "the ground that was seen before the fronts");
  assert.ok(FOV_DEG < 7, `${FOV_DEG}: the walls stand straight`);
});

test("the living city reaches further than what is seen on foot, and is all that is seen at the wheel", () => {
  for (const z of [Z_WALK, Z_RUN]) assert.ok(liveZ(z) > 1.3 * z);
  assert.equal(liveZ(Z_DRIVE), Z_DRIVE);
});
