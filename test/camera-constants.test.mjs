import test from "node:test";
import assert from "node:assert/strict";
import { FOV_DEG, Z_WALK, Z_RUN, kinoDrawSize } from "../game/camera.mjs";
import { CLIP } from "../game/kit/topdown-gl.mjs";

test("clip range covers the camera heights and roofs", () => {
  assert.ok(CLIP.NEAR < Z_WALK - 8 * 32);
  assert.ok(CLIP.FAR > Z_RUN + 64);
});

test("visible ground at walking height is 10.5 cells high: 30 % closer than the first camera, the walls leaning no more", () => {
  const ground = 2 * Z_WALK * Math.tan((FOV_DEG * Math.PI / 180) / 2);
  const old = 2 * 380 * Math.tan(Math.PI / 6);
  assert.ok(Math.abs(old / ground - 1.3) < 0.02);
  assert.ok(Math.abs(Z_WALK - 675) < 2);
});

test("Kino keeps his on-screen size: draw size scales with camera height", () => {
  assert.equal(kinoDrawSize(Z_WALK), 32);
  assert.equal(kinoDrawSize(Z_RUN), 32 * Z_RUN / Z_WALK);
  assert.ok(kinoDrawSize(Z_RUN) > kinoDrawSize((Z_WALK + Z_RUN) / 2) && kinoDrawSize((Z_WALK + Z_RUN) / 2) > kinoDrawSize(Z_WALK));
});
