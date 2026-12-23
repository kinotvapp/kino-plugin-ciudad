import test from "node:test";
import assert from "node:assert/strict";
import { STARS, drawStars, starsKey } from "../game/stars-hud.mjs";

const paint = (key) => { const fills = []; const ctx = { save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() { fills.push([this.fillStyle, this.globalAlpha]); } }; drawStars(ctx, key); return fills; };

test("no stars while he is not wanted; else five, as many lit as the heat", () => {
  assert.deepEqual(paint(starsKey(0, "calm", 0)), []);
  for (let heat = 1; heat <= STARS; heat++) {
    const fills = paint(starsKey(heat, "chase", 0));
    assert.equal(fills.length, STARS);
    assert.equal(fills.filter(([f]) => f === "#f5c518").length, heat);
  }
});

test("they blink only while nobody is after him", () => {
  const keys = (state) => new Set(Array.from({ length: 20 }, (_, k) => starsKey(3, state, k * 100)));
  assert.deepEqual([keys("chase").size, keys("coming").size, keys("calm").size], [1, 1, 2]);
  assert.ok(paint(starsKey(3, "calm", 500)).some(([, a]) => a < 1));
});
