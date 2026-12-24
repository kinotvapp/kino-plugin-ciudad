import test from "node:test";
import assert from "node:assert/strict";
import { createSun, sunAt, windowsLit } from "../game/sun.mjs";
import { lampsOn } from "../game/lights.mjs";

const long = (s) => Math.hypot(s.dx, s.dy);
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
// What a surface of normal n gets, as the shader has it, without shade or lamps.
const lit = (s, n, c) => s.sun[c] * Math.min(Math.max(n[0] * s.to[0] + n[1] * s.to[1] + n[2] * s.to[2], 0) / Math.max(s.to[2], 0.3), 2.2) + s.sky[c] * (0.74 + 0.26 * n[2]) + s.sun[c] * 0.12 * (1 - n[2]);
const T = 0.5, Z = Math.sqrt(1 - T * T), NORMALS = [[0, 0, 1], [T, 0, Z], [-T, 0, Z], [0, T, Z], [0, -T, Z]]; // flat, and 30 degrees each way
test("no jumps in the light on flat or tilted ground, nor in the sky, midnight and the swaps to the moon included", () => {
  let last = sunAt(24 - 0.005);
  for (let h = 0; h < 24; h += 0.005) {
    const s = sunAt(h), near = (a, b, what) => assert.ok(Math.abs(a - b) <= 0.021, `${what} jumps at ${h}: ${a - b}`);
    near(s.strength, last.strength, "strength");
    for (let c = 0; c < 3; c++) {
      for (const n of NORMALS) near(lit(s, n, c), lit(last, n, c), `light on ${n}`);
      for (const key of ["sun", "sky", "zenith", "horizon"]) near(s[key][c], last[key][c], key);
    }
    last = s;
  }
});
test("towards the sun is against its shadows, a unit long; with no sun it is the moon's, up and to the left", () => {
  for (const h of [6.5, 9, 12, 17]) {
    const s = sunAt(h), far = Math.hypot(s.dx, s.dy, 1);
    [-s.dx, -s.dy, 1].forEach((v, i) => assert.ok(Math.abs(s.to[i] - v / far) < 1e-9, h));
  }
  for (const h of [0, 5.9, 18.5, 21]) {
    const [x, y, z] = sunAt(h).to;
    assert.ok(x < 0 && y < 0 && z === 0.8 && Math.abs(Math.hypot(x, y, z) - 1) < 1e-9, h);
  }
});
test("the light of each hour: white enough at noon, warm at sunset, blue by the moon", () => {
  const r = (v) => v.map((x) => +x.toFixed(6)), noon = sunAt(12), dusk = sunAt(17.6), night = sunAt(22);
  assert.deepEqual([r(noon.sun), r(noon.sky)], [[0.56, 0.52, 0.44], [0.5, 0.54, 0.61]]);
  assert.deepEqual([r(dusk.sun), r(dusk.horizon)], [[0.74, 0.38, 0.15], [1, 0.52, 0.22]]);
  assert.deepEqual([night.sun, night.sky, night.zenith, night.horizon].map(r), [[0.09, 0.115, 0.19], [0.16, 0.19, 0.3], [0.02, 0.035, 0.09], [0.1, 0.11, 0.18]]);
});
test("it writes into the one given", () => {
  const s = createSun(), { to, sun, sky, zenith, horizon } = s;
  assert.equal(sunAt(9, s), s);
  assert.ok(s.to === to && s.sun === sun && s.sky === sky && s.zenith === zenith && s.horizon === horizon);
});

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
