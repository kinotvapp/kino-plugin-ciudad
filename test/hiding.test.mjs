// Where nobody sees him (hiding.mjs): the one rule for the police on foot, the patrols and the drawing.
import test from "node:test";
import assert from "node:assert/strict";
import { hidden, indoors, mayEnter, wanted, NEAR, SEEN } from "../game/hiding.mjs";

const calm = { heat: 0, state: "calm" }, stars = { heat: 1, state: "calm" }, chase = { heat: 2, state: "chase" };
const no = { away: false }, out = { inside: null }, shop = { inside: { kind: "tienda" } };

test("a film hides him; a shop only while he is wanted; the TransmiKino as ever", () => {
  assert.equal(wanted(calm), false);
  assert.ok(wanted(stars) && wanted(chase) && wanted({ heat: 0, state: "coming" }));
  assert.equal(indoors(no, shop, calm), false, "no stars: at the door, as ever");
  assert.ok(indoors(no, shop, stars) && indoors(no, shop, chase) && indoors({ away: true }, out, calm));
  assert.equal(indoors(no, out, chase), false, "a stall has no inside (shopping.inside is null)");
  assert.ok(hidden({ away: true }, no, out, calm) && hidden(no, no, shop, chase));
  assert.equal(hidden(no, no, out, chase), false);
});

test("he does not get in under the eyes of those who chase him", () => {
  assert.ok(mayEnter(chase, false, false));
  assert.ok(!mayEnter(chase, true, false) && !mayEnter(chase, false, true));
  assert.ok(mayEnter(stars, true, true) && mayEnter(calm, true, true), "nobody after him");
  assert.ok(mayEnter({ heat: 1, state: "pull" }, true, true));
  assert.deepEqual([NEAR.officer, NEAR.patrol], [3, 4]);
  assert.ok(SEEN.es && SEEN.en);
});
