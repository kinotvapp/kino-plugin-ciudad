import test from "node:test";
import assert from "node:assert/strict";
import { lightVisible } from "../game/light-cull.mjs";

const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
test("lights cull against the view around the camera centre", () => {
  assert.ok(lightVisible(box(300, 300, 400, 400), 500, 500, 400, 300), "left of and above the centre, inside the view");
  assert.ok(lightVisible(box(310, 360, 330, 380), 500, 500, 400, 300), "just inside the left/top edge");
  assert.ok(!lightVisible(box(100, 100, 200, 200), 500, 500, 400, 300), "left of the view");
  assert.ok(!lightVisible(box(300, 0, 400, 340), 500, 500, 400, 300), "above the view");
  assert.ok(!lightVisible(box(710, 400, 760, 500), 500, 500, 400, 300), "right of the view");
  assert.ok(!lightVisible(box(400, 660, 500, 700), 500, 500, 400, 300), "below the view");
});
