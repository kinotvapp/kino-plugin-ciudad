import test from "node:test";
import assert from "node:assert/strict";
import { createSun, sunAt, windowsLit } from "../game/sun.mjs";
import { lampsOn } from "../game/lights.mjs";

const long = (s) => Math.hypot(s.dx, s.dy);
// Facings: 0 flat, slopes 1 to 4 and walls 5 to 8, each n, e, s, w.
const face = (s, i) => (s.faces[3 * i] + s.faces[3 * i + 1] + s.faces[3 * i + 2]) / 3;

test("shadows fall down the screen all day: to the left in the morning, straight at noon, to the right in the evening", () => {
  for (let h = 0; h < 24; h += 0.05) assert.ok(sunAt(h).dy > 0.25, `up at ${h}`);
  for (const h of [6.5, 8, 10]) assert.ok(sunAt(h).dx < -0.1, h);
  for (const h of [14, 16, 18]) assert.ok(sunAt(h).dx > 0.1, h);
  assert.ok(Math.abs(sunAt(12.2).dx) < 0.01);
});
test("short at noon and longer and longer towards both ends", () => {
  assert.ok(Math.abs(long(sunAt(12.2)) - 0.27) < 0.01);
  for (let h = 12.2; h < 18.4; h += 0.1) assert.ok(long(sunAt(h + 0.1)) > long(sunAt(h)), h);
  for (let h = 12.2; h > 6; h -= 0.1) assert.ok(long(sunAt(h - 0.1)) > long(sunAt(h)), h);
  for (const h of [5.9, 18.5]) assert.ok(Math.abs(long(sunAt(h)) - 2.2) < 0.01);
});
test("full by day, none at night, and none left when every lamp is on", () => {
  for (const h of [7.2, 12, 17.3]) assert.equal(sunAt(h).strength, 1);
  for (const h of [18.5, 21, 0, 3, 5.9, 24, 27]) assert.equal(sunAt(h).strength, 0, h);
  assert.ok(sunAt(18).strength < 0.6 && lampsOn(18.5, 3));
});
test("no jumps in what can be seen of it, midnight included", () => {
  let last = sunAt(24 - 1 / 600);
  for (let h = 0; h < 24; h += 1 / 600) {
    const s = sunAt(h), near = (a, b, most, what) => assert.ok(Math.abs(a - b) < most, `${what} jumps at ${h}`);
    near(s.strength, last.strength, 0.01, "strength");
    if (s.strength > 0 && last.strength > 0) { near(s.dx, last.dx, 0.01, "dx"); near(s.dy, last.dy, 0.01, "dy"); }
    s.faces.forEach((v, i) => near(v, last.faces[i], 0.01, "a face"));
    last = s;
  }
});
test("what faces the sun is brighter than what looks away; no wall is too dark by day; flat ground is always 1", () => {
  const morning = sunAt(8), noon = sunAt(12), evening = sunAt(17.3);
  for (const first of [1, 5]) {
    const [n, e, s, w] = [0, 1, 2, 3].map((i) => first + i);
    assert.ok(face(morning, e) > face(morning, w) && face(evening, w) > face(evening, e));
    for (const at of [morning, noon, evening]) assert.ok(face(at, n) > face(at, s));
  }
  assert.ok(face(evening, 4) > 1.05 && face(evening, 2) < 0.9);
  assert.ok(evening.faces[12] > evening.faces[14] + 0.1, "warm");
  for (let h = 7.2; h <= 17.3; h += 0.1) for (let i = 5; i < 9; i++) assert.ok(face(sunAt(h), i) > 0.6, `wall ${i} at ${h}`);
  for (let h = 0; h < 24; h += 0.5) assert.deepEqual([...sunAt(h).faces.slice(0, 3)], [1, 1, 1]);
});
test("with no sun the faces are as they always were", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((i) => +face(sunAt(21), i).toFixed(3)), [0.75, 0.9, 1, 0.72, 0.55, 0.7, 0.85, 0.7]);
});
test("it writes into the one given", () => { const s = createSun(), { faces } = s; assert.equal(sunAt(9, s), s); assert.equal(s.faces, faces); });

test("windows: none by day, some 45 % in the evening, fewer after midnight, a few till dawn", () => {
  for (const h of [6.3, 7, 12, 17.5]) assert.equal(windowsLit(h), 0, h);
  for (const h of [19.5, 21, 22.5]) assert.equal(windowsLit(h), 0.45, h);
  assert.ok(windowsLit(0.5) < 0.25 && windowsLit(0.5) > 0.1);
  for (const h of [2.5, 4, 5]) assert.equal(windowsLit(h), 0.06, h);
});
test("each window has its own moment: the part that is lit goes up once and down once, a little at a time", () => {
  let ups = 0, downs = 0, way = 0, last = windowsLit(12);
  for (let h = 12; h < 36; h += 1 / 60) {
    const now = windowsLit(h), d = Math.sign(now - last);
    assert.ok(Math.abs(now - last) < 0.01, h);
    if (d && d !== way) { way = d; if (d > 0) ups++; else downs++; }
    last = now;
  }
  assert.deepEqual([ups, downs], [1, 1]);
});
