// The neighbours in parts (tools/citizen_parts.py): the pieces of people.png and how any set lies with any other.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { HEAD_AT, HEAD_PIECE, LOOKS, PARTS, PEOPLE_CELL, PEOPLE_H, PEOPLE_ROWS, PEOPLE_W, WEAR } from "../game/looks.mjs";

// The alpha of people.png.
function alphaOf() {
  const b = readFileSync(new URL("../tools/sheets/people.png", import.meta.url)), idat = [];
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), row = w * 4;
  assert.ok(b[24] === 8 && b[25] === 6, "people.png is not RGBA");
  for (let o = 8; o < b.length; o += 12 + b.readUInt32BE(o)) {
    if (b.toString("latin1", o + 4, o + 8) === "IDAT") idat.push(b.subarray(o + 8, o + 8 + b.readUInt32BE(o)));
  }
  const raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= 4 ? px[y * row + x - 4] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= 4 && y ? px[(y - 1) * row + x - 4] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pu = Math.abs(p - u), pc = Math.abs(p - c);
      px[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pu && pa <= pc ? a : pu <= pc ? u : c][f];
    }
  }
  return { h, at: (x, y) => px[y * row + x * 4 + 3] };
}

const img = alphaOf();
const sexes = ["m", "f"].map((sex) => LOOKS.flatMap((l, look) => (l.sex === sex ? [look] : [])));
const sets = (looks, layer) => [...new Set(looks.map((look) => WEAR[look][layer]))].sort((a, b) => a - b);

test("men and women each share out four torsos and eight heads; four legs, and a dress", () => {
  const [men, women] = sexes;
  assert.deepEqual(sexes.map((who) => [0, 1, 2].map((layer) => sets(who, layer).length)), [[4, 4, 8], [5, 4, 8]]);
  for (const who of sexes) for (const look of who) {
    const l = LOOKS[look], [legs, torso, head] = WEAR[look], [allLegs, torsos, heads] = [0, 1, 2].map((n) => sets(who, n));
    assert.equal(l.head === "cap", head === heads[5] || (who === men && head === heads[7]), `look ${look}: cap`);
    if (l.outfit === "shorts") assert.equal(legs, allLegs[1], `look ${look}: shorts`);
    if (l.outfit === "skirt") assert.equal(legs, allLegs[1], `look ${look}: skirt`);
    if (l.outfit === "dress") assert.deepEqual([legs, torso], [allLegs[4], torsos[1]], `look ${look}: dress`);
  }
  assert.ok(women.length && men.length);
});

test("the pieces: inside the sheet, under the cells, apart or the very same drawing, with a clear border", () => {
  assert.ok(Number.isInteger(PARTS.length / 6) && PEOPLE_W <= 4096 && PEOPLE_H <= 4096);
  assert.equal(img.h, PEOPLE_H);
  const rects = new Set();
  for (let i = 0; i < PARTS.length; i += 6) rects.add(PARTS.slice(i, i + 4).join());
  const used = new Uint8Array(PEOPLE_W * PEOPLE_H);
  for (const rect of rects) {
    const [x, y, w, h] = rect.split(",").map(Number);
    assert.ok(x >= 0 && y >= PEOPLE_ROWS * PEOPLE_CELL && x + w <= PEOPLE_W && y + h <= PEOPLE_H, `${rect} outside`);
    let seen = 0;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      assert.equal(used[(y + v) * PEOPLE_W + x + u]++, 0, `${rect} overlaps`);
      const a = img.at(x + u, y + v);
      if (u < 2 || v < 2 || u >= w - 2 || v >= h - 2) assert.equal(a, 0, `${rect} border`);
      seen += a >= 128;
    }
    assert.ok(seen > 20, `${rect} has ${seen} pixels`);
  }
});

test("61 poses: a head piece each, already in its place", () => {
  assert.deepEqual(HEAD_PIECE, [...Array(61).keys()]);
  assert.deepEqual(HEAD_AT, Array(122).fill(0));
});

// The alpha of a person of three sets standing or walking (head drawn last), in the cell and a margin round it.
const M = 24, S = PEOPLE_CELL + 2 * M;
function composed([legs, torso, head], pose) {
  const out = new Float32Array(S * S);
  for (const n of [legs + pose, torso + pose, head + HEAD_PIECE[pose]]) {
    const [x, y, w, h, dx, dy] = PARTS.subarray(n * 6, n * 6 + 6);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const a = img.at(x + u, y + v) / 255, at = (dy + M + v) * S + dx + M + u;
      if (a) out[at] = a + out[at] * (1 - a);
    }
  }
  return out;
}

test("any legs, torso and head of a sex: its height, feet on the line, whole from head to hips", () => {
  for (const who of sexes) {
    for (const legs of sets(who, 0)) for (const torso of sets(who, 1)) for (const head of sets(who, 2)) for (let pose = 0; pose < 45; pose++) {
      const a = composed([legs, torso, head], pose), label = `${legs} ${torso} ${head} pose ${pose}`;
      const rows = [], cols = [];
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (a[y * S + x] >= 0.5) rows.push(y - M), cols.push(x - M);
      const top = rows[0], bottom = rows.at(-1) + 1;
      assert.ok(Math.abs(bottom - 105) <= 2, `${label}: feet at ${bottom}`);
      assert.ok(bottom - top >= 89 && bottom - top <= 110, `${label}: ${bottom - top} px tall`); // hats and buns add a few
      // the middle of the neck and trunk has no hole, about the head's column
      const crown = rows.flatMap((y, i) => (y < top + 14 ? [cols[i]] : []));
      const mid = Math.round(crown.reduce((s, x) => s + x, 0) / crown.length);
      for (let y = top + 14; y < top + 46; y++) {
        let most = 0;
        for (let x = mid - 5; x <= mid + 5; x++) most = Math.max(most, a[(y + M) * S + x + M]);
        assert.ok(most >= 0.75, `${label}: a hole at row ${y}`);
      }
    }
  }
});
