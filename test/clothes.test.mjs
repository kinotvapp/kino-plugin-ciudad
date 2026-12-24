import test from "node:test";
import assert from "node:assert/strict";
import { DYES, LOOKS } from "../game/looks.mjs";
import { COLOURS, VARIANTS, dressAmong, dyeOf, outfitKey, pickVariant, wornBy } from "../game/clothes.mjs";

const all = LOOKS.map((_, look) => look), variants = [...Array(VARIANTS).keys()];
const row = (table, i) => [...table.slice(i * 16, i * 16 + 16)];

test("the original rows stay, and the whole table fits the renderer's 256", () => {
  assert.equal(VARIANTS, 4);
  assert.deepEqual([...COLOURS.slice(0, DYES.length)], [...DYES]);
  assert.ok(COLOURS.length >= DYES.length + LOOKS.length * 3 * 16); // the crews' rows go behind (crews.test.mjs)
  assert.ok(COLOURS.length / 16 <= 256);
  const rows = all.flatMap((look) => variants.map((v) => dyeOf(look, v)));
  assert.equal(new Set(rows).size, rows.length, "a row each");
});

test("a variant keeps skin and hair, and wears another look's shirt and trousers", () => {
  for (const look of all) {
    assert.equal(dyeOf(look, 0), look);
    assert.equal(wornBy(look, 0), LOOKS[look]);
    for (const v of variants) {
      const got = row(COLOURS, dyeOf(look, v)), worn = wornBy(look, v), { top, bottom, ...rest } = LOOKS[look];
      assert.deepEqual(got.slice(0, 8), row(DYES, look).slice(0, 8), "skin and hair");
      assert.deepEqual(worn, { ...rest, top: worn.top, bottom: worn.bottom });
      assert.equal(wornBy(look, v), worn, "no new object a call");
      // what is told is what is seen: the bytes of a look that wears just that
      assert.ok(all.some((o) => LOOKS[o].top === worn.top && LOOKS[o].bottom === worn.bottom && `${row(DYES, o).slice(8)}` === `${got.slice(8)}`), `look ${look} variant ${v}`);
    }
  }
});

test("the four variants of a look are seen apart", () => {
  for (const look of all) assert.equal(new Set(variants.map((v) => outfitKey(look, v))).size, VARIANTS, `look ${look}`);
});

test("dressed alike: sex, clothes and cap, never hair or skin, nor the bottom under a dress", () => {
  const seen = (l) => [l.sex, l.outfit, l.cap, l.top, l.outfit === "dress" ? "" : l.bottom].join();
  const worn = all.flatMap((look) => variants.map((v) => [outfitKey(look, v), seen(wornBy(look, v))]));
  for (const [a, x] of worn) for (const [b, y] of worn) assert.equal(a === b, x === y);
});

test("their own clothes unless somebody wears them; then the first free, or the least worn", () => {
  const look = 5, keys = variants.map((v) => outfitKey(look, v));
  assert.equal(pickVariant(look, () => 0), 0);
  assert.equal(pickVariant(look, (k) => (k === keys[0] || k === keys[1] ? 1 : 0)), 2);
  assert.equal(pickVariant(look, () => 1), 0);
  assert.equal(pickVariant(look, (k) => (k === keys[3] ? 1 : 2)), 3);
  const p = { look, variant: 0 }, other = { look, variant: 0 };
  assert.equal(dressAmong(p, [other, p], 2), 1);
  assert.equal(dressAmong(p, [p, other], 1), 0, "only those in the streets count");
});
