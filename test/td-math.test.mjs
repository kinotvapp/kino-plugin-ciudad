import test from "node:test";
import assert from "node:assert/strict";
import { perspective, lookDown, mul, groundRect, easeTo, clampCamera, leanOf, LEAN_MOST } from "../game/kit/td-math.mjs";

const FOV = Math.PI / 3;
function project(m, x, y, z) {
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [cx / cw, cy / cw];
}
function vp(x, y, z) {
  return mul(new Float32Array(16), perspective(new Float32Array(16), FOV, 16 / 9, 10, 2000), lookDown(new Float32Array(16), x, y, z));
}

test("camera target lands at the NDC centre", () => {
  const [nx, ny] = project(vp(100, 200, 333), 100, 200, 0);
  assert.ok(Math.abs(nx) < 1e-5 && Math.abs(ny) < 1e-5);
});
test("world +x is right, world +y is down the screen", () => {
  const m = vp(100, 200, 333);
  assert.ok(project(m, 101, 200, 0)[0] > 0);
  assert.ok(project(m, 100, 201, 0)[1] < 0);
});
test("roof points lean outward", () => {
  const m = vp(100, 200, 333);
  assert.ok(Math.abs(project(m, 110, 200, 128)[0]) > Math.abs(project(m, 110, 200, 0)[0]));
});
test("groundRect is the visible ground, centred", () => {
  const r = groundRect({}, 50, 60, 333, FOV, 16 / 9);
  assert.ok(Math.abs(r.h - 384.5) <= 0.5);
  assert.ok(Math.abs(r.w - r.h * 16 / 9) < 1e-9);
  assert.ok(Math.abs(r.x + r.w / 2 - 50) < 1e-9 && Math.abs(r.y + r.h / 2 - 60) < 1e-9);
});
test("easeTo converges without overshoot", () => {
  assert.ok(Math.abs(easeTo(333, 533, 300, 300) - (333 + 200 * (1 - 1 / Math.E))) < 0.01);
  for (let dt = 0; dt <= 5000; dt += 50) {
    const v = easeTo(333, 533, dt, 300);
    assert.ok(v >= 333 && v <= 533);
  }
});
test("functions write into and return out", () => {
  const a = new Float32Array(16), b = new Float32Array(16), c = new Float32Array(16), r = {};
  assert.equal(perspective(a, FOV, 1, 1, 10), a);
  assert.equal(lookDown(b, 1, 2, 3), b);
  assert.equal(mul(c, a, b), c);
  assert.equal(groundRect(r, 0, 0, 100, FOV, 1), r);
  const Orig = globalThis.Float32Array;
  let n = 0;
  globalThis.Float32Array = new Proxy(Orig, { construct(t, args) { n++; return new t(...args); } });
  try {
    perspective(a, FOV, 1, 1, 10); lookDown(b, 1, 2, 3); mul(c, a, b); groundRect(r, 0, 0, 100, FOV, 1); easeTo(0, 1, 16, 300);
  } finally { globalThis.Float32Array = Orig; }
  assert.equal(n, 0);
});

// Map 2048 x 2048; at z 333, aspect 16/9 the visible ground is about 683.6 x 384.5.
test("clampCamera keeps the visible ground inside the map; the middle of the map is left alone", () => {
  const out = {}, M = 2048;
  const g = groundRect({}, 0, 0, 333, FOV, 16 / 9);
  assert.equal(clampCamera(out, 1000, 1100, 333, FOV, 16 / 9, M, M), out);
  assert.deepEqual([out.x, out.y], [1000, 1100]);
  clampCamera(out, 10, 20, 333, FOV, 16 / 9, M, M);
  assert.ok(Math.abs(out.x - g.w / 2) < 1e-9 && Math.abs(out.y - g.h / 2) < 1e-9, `top-left ${out.x},${out.y}`);
  clampCamera(out, M - 5, M + 50, 333, FOV, 16 / 9, M, M);
  assert.ok(Math.abs(out.x - (M - g.w / 2)) < 1e-9 && Math.abs(out.y - (M - g.h / 2)) < 1e-9, `bottom-right ${out.x},${out.y}`);
  // The clamp follows the camera height: higher shows more ground, so it stops farther in.
  const hi = groundRect({}, 0, 0, 533, FOV, 16 / 9);
  clampCamera(out, 0, 0, 533, FOV, 16 / 9, M, M);
  assert.ok(Math.abs(out.x - hi.w / 2) < 1e-9 && Math.abs(out.y - hi.h / 2) < 1e-9);
});

test("clampCamera centres an axis where the map is smaller than the view", () => {
  const out = {};
  clampCamera(out, 50, 900, 333, FOV, 16 / 9, 400, 2048); // view about 684 wide > 400
  assert.equal(out.x, 200);
  assert.equal(out.y, 900);
});

test("what is built leans north from 16 up, LEAN_MOST at most", () => {
  assert.deepEqual([0, 14, 16, 20, 30, 32, 256].map(leanOf), [0, 0, 0, 4, LEAN_MOST, LEAN_MOST, LEAN_MOST]);
});
