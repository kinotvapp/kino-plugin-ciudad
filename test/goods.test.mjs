// The pictures of what is bought (game/goods.mjs), on stand-in canvases.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createGoods, GOODS, SHEET } from "../game/goods.mjs";
import { PRICES } from "../game/prices.mjs";

function stand() {
  const made = [], asked = [];
  const canvas = () => {
    const drawn = [], c = { drawn, getContext: () => new Proxy({ fillText: (s) => drawn.push(s), drawImage: (...a) => drawn.push(a.slice(1)) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true }) };
    made.push(c);
    return c;
  };
  class Picture { set src(url) { asked.push(url); this.done = () => this.onload(); asked.last = this; } }
  return { made, asked, canvas, Picture };
}

test("everything sold in the city has a picture, two names of a thing the same one, made once", () => {
  const s = stand(), goods = createGoods({ canvas: s.canvas, Picture: s.Picture });
  const sold = ["tienda", "super", "panaderia", "drogueria", "corrientazo", "market", "crafts", "cafe", "hospital", "health-post", "gasolinera", "stall"].flatMap((k) => Object.keys(PRICES[k]));
  for (const thing of [...sold, "crispetas", "savings"]) assert.ok(goods.pictureOf(thing), thing);
  assert.equal(goods.pictureOf("coffee"), goods.pictureOf("tinto"));
  assert.equal(goods.pictureOf("fruit"), goods.pictureOf("fruta"));
  assert.equal(goods.pictureOf("empanadas"), goods.pictureOf("empanada"));
  const made = s.made.length;
  goods.pictureOf("tinto");
  assert.equal(s.made.length, made);
  assert.notEqual(goods.pictureOf("camiseta", [176, 52, 52]), goods.pictureOf("camiseta"));
  assert.equal(goods.pictureOf("nothing"), null);
});

test("with no sheet nothing asks for it; with one, its cell once it has come, until then the emoji", () => {
  const s = stand(), none = createGoods({ sheet: false, canvas: s.canvas, Picture: s.Picture });
  none.pictureOf("pan");
  assert.deepEqual([s.asked.length, none.ready], [0, false]);
  const goods = createGoods({ sheet: true, canvas: s.canvas, Picture: s.Picture });
  assert.deepEqual(goods.pictureOf("desayuno").drawn, [GOODS.desayuno]);
  assert.equal(s.asked.length, 1);
  s.asked.last.done();
  assert.ok(goods.ready);
  assert.deepEqual(goods.pictureOf("desayuno").drawn, [[0, 128, 128, 128, 0, 0, 128, 128]]);
});

test("SHEET says whether sprites/goods.webp is in the game; the table is the sheet's order", () => {
  assert.equal(SHEET, existsSync(new URL("../game/sprites/goods.webp", import.meta.url)));
  assert.equal(Object.keys(GOODS).length, 28);
  assert.ok(readFileSync(new URL("../tools/make_goods.py", import.meta.url), "utf8").includes("boleta, crispetas, savings, mercado"));
});
