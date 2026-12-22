import test from "node:test";
import assert from "node:assert/strict";
import { PRICES, priceOf, taxiFare, pesos } from "../game/prices.mjs";

test("every price is a whole number of pesos, rounded to 50, and never negative", () => {
  for (const [place, things] of Object.entries(PRICES)) for (const [thing, n] of Object.entries(things)) assert.ok(Number.isInteger(n) && n >= 0 && n % 50 === 0, `${place} ${thing} ${n}`);
});
test("priceOf: unknown places and things cost nothing", () => {
  assert.equal(priceOf("corrientazo", "almuerzo"), 16000);
  assert.equal(priceOf("corrientazo", "avion"), 0);
  assert.equal(priceOf("luna", "queso"), 0);
});
test("taxiFare: the minimum for a short ride, then by the block, in hundreds", () => {
  assert.equal(taxiFare(0), PRICES.taxi.minima);
  assert.equal(taxiFare(50), PRICES.taxi.minima);
  assert.ok(taxiFare(200) > taxiFare(100) && taxiFare(200) % 100 === 0);
});
test("pesos: dots for thousands", () => {
  assert.deepEqual([0, 950, 16000, 1280000].map(pesos), ["$ 0", "$ 950", "$ 16.000", "$ 1.280.000"]);
});
