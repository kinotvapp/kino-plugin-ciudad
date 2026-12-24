// The stalls that come and go with their seller: game/stalls.mjs, and what goes with each.
import test from "node:test";
import assert from "node:assert/strict";
import { createStalls } from "../game/stalls.mjs";
import { houseScene } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { createCanopy } from "../game/canopy.mjs";
import { createLights } from "../game/lights.mjs";
import { boxSolid, solidGrid, withRects } from "../game/collide.mjs";

const O = { id: 5, type: "stall", x: 208, y: 208, w: 0, h: 0, properties: { variant: 0, sells: "fruit", seller: "n" } };
const SELLER = { x: 208, y: 176 }, FAR = { x: 0, y: 0, w: 8, h: 8 }, VIEW = { x: 0, y: 0, w: 640, h: 360 };

function make() {
  const stalls = createStalls([O]);
  stalls.serve([{ key: "stall 208,208", seller: SELLER }]);
  const scene = houseScene([O], {}, PROPS, { tile: 32, floorH: 32, live: stalls.of }), stands = stalls.take(scene);
  const grid = withRects(solidGrid(20, 20, 32, () => false, scene.solids), stands.solids, stands.ours), at = scene.solids[0];
  const inside = { x: at.x + 4, y: at.y + 4, w: 8, h: 8 };
  let who = [];
  const citizens = { get count() { return who.length; }, at: (i) => who[i] };
  const run = (ms, more = {}) => { for (let t = 0; t < ms; t += 50) stalls.update(50, { citizens, sells: (p) => !!p.seller, me: FAR, view: VIEW, ...more }); };
  const seller = { ...SELLER, sink: 0, out: 0, seller: true };
  return { stalls, scene, grid, s: stalls.list[0], run, seller, set: (list) => { who = list; }, solid: () => boxSolid(grid, inside), inside };
}

test("it comes with its seller and goes after the wait, with a fade, and stops him only while it is there", () => {
  const c = make();
  c.run(100);
  assert.deepEqual([c.s.k, c.solid(), c.stalls.there("stall 208,208")], [0, false, false]);
  c.set([{ ...c.seller, seller: false }]); c.run(1000);
  assert.equal(c.s.k, 0, "a passer-by brings no stall");
  c.set([{ ...c.seller, y: SELLER.y - 60 }]); c.run(250); // on their way, two cells short
  assert.ok(c.s.k > 0 && c.s.k < 1, `fading ${c.s.k}`);
  assert.ok(c.solid() && c.stalls.there("stall 208,208"));
  c.set([c.seller]); c.run(500);
  assert.equal(c.s.k, 1);
  c.set([]); c.run(2900);
  assert.equal(c.s.k, 1, "no blink");
  c.set([c.seller]); c.run(100); c.set([]); c.run(2900);
  assert.equal(c.s.k, 1, "the wait begins again");
  c.run(350);
  assert.ok(c.s.k > 0 && c.s.k < 1 && c.solid());
  c.run(600);
  assert.deepEqual([c.s.k, c.solid()], [0, false]);
});

test("a seller knocked out: it stays until the wait is over", () => {
  const c = make();
  c.set([c.seller]); c.run(600); c.set([{ ...c.seller, out: 5000 }]); c.run(2900);
  assert.equal(c.s.k, 1);
  c.run(800);
  assert.equal(c.s.k, 0);
});

test("it waits until Kino has left where it stands; off screen or as the streets fill, no fade and no wait", () => {
  const c = make();
  c.set([c.seller]); c.run(1000, { me: c.inside });
  assert.deepEqual([c.s.k, c.solid()], [0, false]);
  c.run(50);
  assert.ok(c.s.k > 0);
  const d = make();
  d.set([d.seller]); d.run(50, { jump: true });
  assert.equal(d.s.k, 1);
  d.set([]); d.run(50, { view: { x: 2000, y: 0, w: 640, h: 360 } });
  assert.equal(d.s.k, 0);
});

test("its veil and its bulb follow", () => {
  const c = make(), seen = [], bulbs = [];
  const canopy = createCanopy(c.scene.veils), night = createLights([O], PROPS, null, new Set(), 0, c.stalls.of);
  const gl = { ghost: (...a) => seen.push(a[10]), light: (...a) => bulbs.push(a[5]) };
  const look = () => { seen.length = bulbs.length = 0; canopy.draw(gl, O.x, c.scene.veils[0].y1 - 24, 40, 0); night.draw(gl, 20, O.x, O.y, 640, 360, [], [], null, 0); };
  c.run(50); look();
  assert.deepEqual([seen.length, bulbs.length], [0, 0]);
  c.set([c.seller]); c.run(600); look();
  assert.deepEqual([seen, bulbs.length], [[1], 1]);
  const full = bulbs[0];
  c.set([]); c.run(3200); look();
  assert.ok(seen[0] < 1 && seen[0] > 0 && bulbs[0] < full);
});

test("half there it is drawn see-through, right after the city; whole, the city draws it", () => {
  const c = make(), drawn = [], gl = { ghost: (...a) => drawn.push([a[10], a[12]]) };
  c.set([c.seller]); c.run(250); c.stalls.draw(gl);
  assert.deepEqual(drawn, [[0.5, true]]);
  c.run(600); drawn.length = 0; c.stalls.draw(gl);
  assert.deepEqual(drawn, []);
});
