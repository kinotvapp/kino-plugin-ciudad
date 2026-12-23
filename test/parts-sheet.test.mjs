// The neighbours in parts (tools/citizen_parts.py): the pieces of people.png and how any set lies with any other.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { DYES, HEAD_AT, HEAD_PIECE, LOOKS, PARTS, PEOPLE_CELL, PEOPLE_H, PEOPLE_ROWS, PEOPLE_W, POLICE, UNIFORMS, WEAR } from "../game/looks.mjs";
import { hash } from "../game/citizens.mjs";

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

test("men and women each share out two torsos and eight heads; two legs, and a dress", () => {
  const [men, women] = sexes;
  assert.deepEqual(sexes.map((who) => [0, 1, 2].map((layer) => sets(who, layer).length)), [[2, 2, 8], [3, 2, 8]]);
  for (const who of sexes) for (const look of who) {
    const l = LOOKS[look], [legs, torso, head] = WEAR[look], [allLegs, torsos, heads] = [0, 1, 2].map((n) => sets(who, n));
    assert.equal(l.head === "cap", head === heads[5] || (who === men && head === heads[7]), `look ${look}: cap`);
    if (l.outfit === "shorts") assert.equal(legs, allLegs[1], `look ${look}: shorts`);
    if (l.outfit === "skirt") assert.equal(legs, allLegs[1], `look ${look}: skirt`);
    if (l.outfit === "dress") assert.deepEqual([legs, torso], [allLegs[2], torsos[1]], `look ${look}: dress`);
  }
  assert.ok(women.length && men.length);
});

test("every officer of the register wears a uniform: jacket or blouse, long trousers, the cap, in its own row of colours", () => {
  const officers = Object.keys(JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url))).officers);
  assert.ok(officers.length > 0);
  for (const id of officers) {
    const look = hash(1, Number(id), 10) % LOOKS.length; // createCitizens' seed
    const u = UNIFORMS[POLICE[look]];
    assert.ok(u, `look ${look} has no uniform: run python tools/make_citizens.py`);
    assert.equal(u.dye, LOOKS.length + POLICE[look]);
    const [men, women] = sexes, who = LOOKS[look].sex === "m" ? men : women, [legs, torso, head] = u.wear;
    assert.deepEqual([legs, torso, head], [sets(who, 0)[0], sets(who, 1)[1], sets(who, 2)[5]], `look ${look}`);
    assert.deepEqual([...DYES.slice(u.dye * 16, u.dye * 16 + 3)], [...DYES.slice(look * 16, look * 16 + 3)], "its own skin");
  }
  // jacket, trousers and cap: the same of every uniform
  assert.equal(new Set(UNIFORMS.map((u) => DYES.slice(u.dye * 16 + 4, u.dye * 16 + 16).join())).size, 1);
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

test("110 poses: a head piece each, already in its place", () => {
  assert.deepEqual(HEAD_PIECE, [...Array(110).keys()]);
  assert.deepEqual(HEAD_AT, Array(220).fill(0));
});

// The alpha of a person of three sets (the head drawn last), in the cell and a margin round it: its rows and columns.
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
  const rows = [], cols = [];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (out[y * S + x] >= 0.5) rows.push(y - M), cols.push(x - M);
  return { a: out, rows, cols, top: rows[0], bottom: rows.at(-1) + 1 };
}
// Each sex in its sets, every head with the first clothes and every clothes with the first head.
const worn = sexes.flatMap((who) => {
  const [legs, torsos, heads] = [0, 1, 2].map((n) => sets(who, n));
  return [...heads.map((head) => [legs[0], torsos[0], head]), ...legs.flatMap((l) => torsos.map((t) => [l, t, heads[0]]))];
});

test("any legs, torso and head of a sex: its height, feet on the line, whole from head to hips", () => {
  for (const sets_ of worn) for (let pose = 0; pose < 110; pose++) {
    if (pose >= 45 && pose < 70) continue; // blows and the floor
    const { a, rows, cols, top, bottom } = composed(sets_, pose), label = `${sets_} pose ${pose}`;
    if (pose >= 40 && pose < 45) assert.ok(Math.abs(bottom - 105) <= 2, `${label}: feet at ${bottom}`);
    else assert.ok(bottom >= 92 && bottom <= 122, `${label}: feet at ${bottom}`); // a step reaches lower, or is off the ground
    assert.ok(bottom - top >= 74 && bottom - top <= 122, `${label}: ${bottom - top} px tall`); // hats and buns add a few, leaning to run takes some
    // the middle of the neck and trunk has no hole, about the head's column
    const crown = rows.flatMap((y, i) => (y < top + 14 ? [cols[i]] : []));
    const mid = Math.round(crown.reduce((s, x) => s + x, 0) / crown.length);
    for (let y = top + 14; y < top + 40; y++) {
      let most = 0;
      for (let x = mid - 9; x <= mid + 9; x++) most = Math.max(most, a[(y + M) * S + x + M]);
      assert.ok(most >= 0.75, `${label}: a hole at row ${y}`);
    }
  }
});

test("nobody's head trembles from step to step, nor changes height on stopping", () => {
  for (const sets_ of worn) for (const d of [0, 1, 2, 3, 4]) {
    const stand = composed(sets_, 40 + d).top;
    for (const [from, play] of [[d * 8, 1], [70 + d * 8, 5]]) { // running they lean
      const tops = Array.from({ length: 8 }, (_, step) => composed(sets_, from + step).top);
      assert.ok(Math.max(...tops) - Math.min(...tops) <= 1, `${sets_} from ${from}: ${tops}`);
      assert.ok(Math.abs(tops[0] - stand) <= play, `${sets_} from ${from}: ${tops[0]} against ${stand} standing`);
    }
  }
});

test("a man stands as tall as Kino (27.7 u: 97 px of a 32 u cell of 112) to within 3 %, a woman some 5 % shorter", () => {
  const tall = (who) => {
    const set = [0, 1, 2].map((layer) => sets(who, layer)[0]); // the first of each: short hair, long hair
    return [0, 1, 2, 3, 4].reduce((sum, d) => { const { top, bottom } = composed(set, 40 + d); return sum + (bottom - top) / 5; }, 0);
  };
  const [man, woman] = sexes.map(tall);
  assert.ok(Math.abs(man / (27.7 * 112 / 32) - 1) <= 0.03, `${man} px`);
  assert.ok(woman / man >= 0.935 && woman / man <= 0.965, `${woman / man}`);
});
