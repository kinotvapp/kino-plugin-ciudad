import test from "node:test";
import assert from "node:assert/strict";
import { ripples } from "../game/kit/td-water.mjs";

const N = 128, map = ripples(), at = (x, y, c) => map[4 * (((y + N) % N) * N + ((x + N) % N)) + c] - 128;

test("it tiles: no step over an edge is larger than the steps inside", () => {
  assert.equal(map.length, N * N * 4);
  for (const c of [0, 1]) {
    let inside = 0, across = 0, down = 0, right = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (x < N - 1) inside = Math.max(inside, Math.abs(at(x + 1, y, c) - at(x, y, c)));
      else across = Math.max(across, Math.abs(at(x + 1, y, c) - at(x, y, c)));
      if (y < N - 1) down = Math.max(down, Math.abs(at(x, y + 1, c) - at(x, y, c)));
      else right = Math.max(right, Math.abs(at(x, y + 1, c) - at(x, y, c)));
    }
    assert.ok(across <= inside && right <= down, `${across} ${inside} ${right} ${down}`);
  }
});

test("flat on the whole, and as steep as a slope of 1 at the most", () => {
  let mx = 0, my = 0, most = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { mx += at(x, y, 0); my += at(x, y, 1); most = Math.max(most, Math.hypot(at(x, y, 0), at(x, y, 1))); }
  assert.ok(Math.abs(mx) / N / N < 0.6 && Math.abs(my) / N / N < 0.6, `${mx / N / N} ${my / N / N}`);
  assert.ok(most > 125 && most < 128, `${most}`);
});

test("no direction stands out: no eighth of a half turn holds over a quarter of the energy", () => {
  const sectors = new Array(8).fill(0), cos = Array.from({ length: N }, (_, i) => Math.cos(2 * Math.PI * i / N)), sin = Array.from({ length: N }, (_, i) => Math.sin(2 * Math.PI * i / N));
  for (let ky = 0; ky <= 12; ky++) for (let kx = -12; kx <= 12; kx++) { // half the plane: a wave and its opposite are one
    if (ky === 0 && kx <= 0) continue;
    let energy = 0;
    for (const c of [0, 1]) {
      let re = 0, im = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = ((kx * x + ky * y) % N + N) % N, v = at(x, y, c); re += v * cos[p]; im += v * sin[p]; }
      energy += re * re + im * im;
    }
    sectors[Math.floor(Math.atan2(ky, kx) / (Math.PI / 8)) % 8] += energy;
  }
  const all = sectors.reduce((a, b) => a + b);
  assert.ok(Math.max(...sectors) / all <= 0.25, sectors.map((s) => (s / all).toFixed(2)).join(" "));
});
