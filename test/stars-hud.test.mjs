import test from "node:test";
import assert from "node:assert/strict";
import { SLIDE_MS, STARS, drawStars, starsKey } from "../game/stars-hud.mjs";

const paint = (key) => {
  const stars = [];
  let points = 0;
  const own = { beginPath() { points = 0; }, lineTo() { points++; }, fill() { if (points === 9) stars.push([own.fillStyle, own.globalAlpha]); } };
  drawStars(new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } }), key);
  return stars;
};
// The key once the capsule is all the way out.
const out = (heat, state, ms) => { starsKey(heat, state, ms - 1000); return starsKey(heat, state, ms); };

test("no stars while he is not wanted; else five, as many lit as the heat", () => {
  assert.deepEqual(paint(starsKey(0, "calm", 0)), []);
  for (let heat = 1; heat <= STARS; heat++) {
    const fills = paint(out(heat, "chase", heat * 10000));
    assert.equal(fills.length, STARS);
    assert.equal(fills.filter(([f]) => f === "#ffd34d").length, heat);
  }
});

test("they blink only while nobody is after him", () => {
  out(3, "chase", 100000);
  const keys = (state) => new Set(Array.from({ length: 20 }, (_, k) => starsKey(3, state, 100000 + k * 100)));
  assert.deepEqual([keys("chase").size, keys("coming").size, keys("calm").size], [1, 1, 2]);
  assert.ok(paint(starsKey(3, "calm", 100500)).some(([, a]) => a < 1));
});

test("the capsule slides in and out, and then nothing is left", () => {
  starsKey(0, "calm", 200000); starsKey(0, "calm", 201000);
  const at = (heat, from) => Array.from({ length: 30 }, (_, k) => starsKey(heat, "chase", from + k * 16));
  const come = at(2, 300000);
  assert.equal(new Set(come).size, 4);
  assert.equal(come.at(-1), starsKey(2, "chase", 300000 + SLIDE_MS * 3));
  const go = at(0, 400000);
  assert.ok(paint(come[0])[0][1] < 1 && paint(go[0]).length === STARS);
  assert.equal(go.at(-1), 0);
});
