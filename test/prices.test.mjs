import test from "node:test";
import assert from "node:assert/strict";
import { PRICES, HOURS, BARRIO, priceOf, taxiFare, pesos, isOpen } from "../game/prices.mjs";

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
test("isOpen: from the first minute to the last, fast food until 20:00, unknown places always", () => {
  assert.deepEqual([659, 660, 1199, 1200].map((m) => isOpen("stall", "arepas", m)), [false, true, true, false]);
  assert.deepEqual([479, 480, 959, 960].map((m) => isOpen("banco", null, m)), [false, true, true, false]);
  assert.equal(isOpen("hospital", null, 180), true);
  assert.equal(isOpen("cine", null, 1439), true);
  assert.equal(isOpen("cine", null, 0), false);
});
test("every priced stall has hours and every stall with hours has a price", () => {
  assert.deepEqual(Object.keys(HOURS.stall).sort(), Object.keys(PRICES.stall).sort());
});
test("the north is dearer: the same lunch costs most in Chicó and least in San Cristóbal", () => {
  const lunch = (b) => priceOf("corrientazo", "almuerzo", b);
  assert.deepEqual(["Chicó", "Chapinero", "Centro", "Restrepo", "San Cristóbal"].map(lunch), [28800, 20800, 16000, 13600, 11200]);
  assert.equal(lunch(undefined), 16000);
  assert.deepEqual(["chico", "CHICÓ", "san cristobal", "Atlantis"].map(lunch), [28800, 28800, 11200, 16000]);
  for (const [place, things] of Object.entries(PRICES)) for (const thing of Object.keys(things)) for (const b of Object.keys(BARRIO)) assert.ok(priceOf(place, thing, b) % 50 === 0 && (priceOf(place, thing) === 0 || priceOf(place, thing, b) > 0), `${place} ${thing} ${b}`);
});
test("fares and hospitals cost the same everywhere", () => {
  for (const [p, th] of [["transit", "transmikino"], ["hospital", "urgencias"]]) assert.equal(priceOf(p, th, "Chicó"), priceOf(p, th, "San Cristóbal"));
});
