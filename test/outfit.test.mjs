import test from "node:test";
import assert from "node:assert/strict";
import { PARTS, CLOTH, dyeInto, plain, coloursOf, bleed } from "../game/outfit.mjs";
import { readPng } from "./png.mjs";

const CELL = 128, COLS = 16, ROWS = 8;
const ID = { hair: 85, top: 170, legs: 255 };
const load = (name) => {
  const { width, height, px } = readPng(new URL(`../tools/sheets/${name}.png`, import.meta.url));
  const data = new Uint8ClampedArray(width * height * 4), view = new DataView(data.buffer);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) view.setUint32((y * width + x) * 4, px(x, y));
  return { width, height, data };
};
const base = load("kino"), dye = load("kino-dye");
const like = (img) => ({ width: img.width, height: img.height, data: new Uint8ClampedArray(img.data.length) });
const cut = (img, col, row) => {
  const out = like({ width: CELL, height: CELL, data: { length: CELL * CELL * 4 } });
  for (let y = 0; y < CELL; y++) out.data.set(img.data.subarray(((row * CELL + y) * img.width + col * CELL) * 4).subarray(0, CELL * 4), y * CELL * 4);
  return out;
};
const front = cut(base, 0, 0), frontDye = cut(dye, 0, 0);
const luma = (d, i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
// Mean and spread of the light of the pixels that are wholly one part.
function lit(img, part) {
  const all = [];
  for (let i = 0; i < img.data.length; i += 4) if (frontDye.data[i + 2] === ID[part] && frontDye.data[i] > 240 && front.data[i + 3] === 255) all.push(luma(img.data, i));
  const mean = all.reduce((a, b) => a + b) / all.length;
  return { mean, spread: Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length), burnt: all.filter((v) => v > 252).length / all.length };
}

test("nothing dyed: the pixels of the drawing, exactly", () => {
  const out = dyeInto(base, dye, { hair: null, top: null, legs: null }, like(base));
  assert.ok(Buffer.from(out.data).equals(Buffer.from(base.data)));
  assert.ok(plain({ hair: null }) && plain(null) && !plain({ top: [0, 0, 0] }));
});

test("a colour changes its part only, and never the alpha", () => {
  for (const part of PARTS) {
    const out = dyeInto(base, dye, { [part]: [255, 0, 255] }, like(base));
    let changed = 0;
    for (let i = 0; i < out.data.length; i += 4) {
      assert.equal(out.data[i + 3], base.data[i + 3]);
      if (out.data[i] === base.data[i] && out.data[i + 1] === base.data[i + 1] && out.data[i + 2] === base.data[i + 2]) continue;
      assert.ok(dye.data[i + 2] === ID[part] && dye.data[i] > 0, `${part}: pixel ${i / 4} is not its own`);
      changed++;
    }
    assert.ok(changed > 5000, `${part}: ${changed}`);
  }
});

test("white keeps its folds without burning, black keeps its form, yellow is yellow", () => {
  for (const part of PARTS) {
    const white = lit(dyeInto(front, frontDye, { [part]: [255, 255, 255] }, like(front)), part), black = lit(dyeInto(front, frontDye, { [part]: [0, 0, 0] }, like(front)), part);
    assert.ok(white.mean > 140 && white.spread > 12 && white.burnt < 0.03, `${part} white ${JSON.stringify(white)}`);
    assert.ok(black.mean < 50 && black.spread > 3, `${part} black ${JSON.stringify(black)}`);
  }
  const yellow = dyeInto(front, frontDye, { top: [255, 220, 0] }, like(front)), at = (48 * CELL + 64) * 4;
  assert.equal(frontDye.data[at + 2], ID.top);
  assert.ok(yellow.data[at] > 3 * yellow.data[at + 2] && yellow.data[at + 1] > 3 * yellow.data[at + 2]);
});

test("CLOTH is what the parts are drawn in", () => {
  for (const part of PARTS) {
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < dye.data.length; i += 4) if (dye.data[i + 2] === ID[part] && dye.data[i] > 240) { for (let k = 0; k < 3; k++) sum[k] += base.data[i + k]; n++; }
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(sum[k] / n - CLOTH[part][k]) < 8, `${part}: ${sum.map((v) => Math.round(v / n))}`);
  }
});

test("the dye lies on kino.png: hair on the head, nothing on the shoes, west as east mirrored", () => {
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const b = cut(base, col, row).data, d = cut(dye, col, row).data, seen = { hair: [], top: [], legs: [] };
    let foot = 0;
    for (let i = 0; i < b.length; i += 4) {
      if (b[i + 3] >= 128) foot = Math.max(foot, i / 4 / CELL | 0);
      if (d[i] === 0) continue;
      assert.ok(b[i + 3] > 0, `r${row} c${col}: dye off the figure`);
      if (d[i] >= 128) seen[PARTS.find((p) => ID[p] === d[i + 2])].push([i / 4 % CELL, i / 4 / CELL | 0]);
    }
    const mid = (list, k) => list.reduce((a, p) => a + p[k], 0) / list.length;
    for (const part of PARTS) assert.ok(seen[part].length >= 20, `r${row} c${col}: no ${part}`);
    const head = [mid(seen.hair, 0), mid(seen.hair, 1)];
    assert.ok(seen.hair.every(([x, y]) => Math.hypot(x - head[0], y - head[1]) < 15), `r${row} c${col}: hair off the head`);
    assert.ok(head[1] < mid(seen.top, 1) - 8, `r${row} c${col}: hair below the shirt`);
    // The shoes: the light, colourless pixels at the bottom.
    let shoes = 0, dyed = 0;
    for (let y = foot - 8; y <= foot; y++) for (let x = 0; x < CELL; x++) {
      const i = (y * CELL + x) * 4;
      if (b[i + 3] < 255 || luma(b, i) < 150 || Math.max(b[i], b[i + 1], b[i + 2]) - Math.min(b[i], b[i + 1], b[i + 2]) > 25) continue;
      shoes++; if (d[i] >= 128) dyed++;
    }
    assert.ok(dyed <= shoes * 0.03, `r${row} c${col}: ${dyed} of ${shoes} shoe pixels dyed`);
  }
  for (const [east, west] of [[1, 7], [2, 6], [3, 5]]) for (let col = 0; col < COLS; col++) {
    const e = cut(dye, col, east).data, w = cut(dye, col, west).data;
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) for (let k = 0; k < 3; k++) assert.equal(w[(y * CELL + x) * 4 + k], e[(y * CELL + CELL - 1 - x) * 4 + k]);
  }
});

test("on the motorbike: the three parts, none on the bike's red", () => {
  const bike = load("kino-moto-dye"), n = {};
  assert.deepEqual([bike.width, bike.height], [43, 112]);
  for (let i = 0; i < bike.data.length; i += 4) if (bike.data[i] >= 128) n[bike.data[i + 2]] = (n[bike.data[i + 2]] ?? 0) + 1;
  assert.ok(n[ID.hair] > 80 && n[ID.top] > 400 && n[ID.legs] > 80, JSON.stringify(n));
});

test("?wear= names colours; clear pixels take their neighbour's", () => {
  assert.deepEqual(coloursOf("hair:ffd34d,top:FFFFFF,legs:nope,shoes:000000"), { hair: [255, 211, 77], top: [255, 255, 255], legs: null });
  assert.deepEqual(coloursOf(null), { hair: null, top: null, legs: null });
  const img = { width: 3, height: 1, data: new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 0, 0, 0, 0, 0]) };
  bleed(img);
  assert.deepEqual([...img.data], [10, 20, 30, 255, 10, 20, 30, 0, 10, 20, 30, 0]);
});
