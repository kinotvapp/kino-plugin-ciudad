// The stalls that come and go with their seller: game/stalls.mjs, and what goes with each.
import test from "node:test";
import assert from "node:assert/strict";
import { createStalls, pageOf, poseOf, turned } from "../game/stalls.mjs";
import { houseScene } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { createCanopy } from "../game/canopy.mjs";
import { createLights } from "../game/lights.mjs";
import { createShopping } from "../game/shopping.mjs";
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

test("shutting: it falls ever faster, rebounds once, lies, then goes; opening: it comes lying, rises and overshoots a little", () => {
  const at = (open, t) => poseOf(open, t);
  assert.deepEqual([at(false, 0), at(false, 1100)], [{ lie: 0, alpha: 1 }, { lie: 1, alpha: 0 }]);
  assert.ok(at(false, 150).lie < at(false, 300).lie - at(false, 150).lie, "speeding up");
  assert.ok(at(false, 450).lie === 1 && at(false, 500).lie < 0.95 && at(false, 550).lie === 1, "one rebound");
  for (const t of [550, 700, 850]) assert.deepEqual(at(false, t), { lie: 1, alpha: 1 });
  assert.ok(at(false, 1000).alpha > 0 && at(false, 1000).alpha < 1 && at(false, 1000).lie === 1);
  assert.deepEqual([at(true, 0), at(true, 200), at(true, 750)], [{ lie: 1, alpha: 0 }, { lie: 1, alpha: 1 }, { lie: 0, alpha: 1 }]);
  assert.ok(at(true, 550).lie < 0 && at(true, 550).lie > -0.08, "overshoot");
});

test("turned round midway it goes on from where it is", () => {
  for (const open of [true, false]) for (let t = 0; t <= (open ? 750 : 1100); t += 10) {
    const a = poseOf(open, t), b = poseOf(!open, turned(open, t));
    if (open && a.lie < 0) { assert.ok(b.lie === 0, "from the overshoot, upright"); continue; }
    if (!open && t > 450 && t < 550) { assert.ok(Math.abs(a.lie - b.lie) < 0.1); continue; } // the rebound
    assert.ok(Math.abs(a.lie - b.lie) < 1e-3 && Math.abs(a.alpha - b.alpha) < 1e-3, `${open} ${t}: ${a.lie} ${b.lie}`);
  }
});

test("its foot line never moves; upright it is the drawing as it was, flat it is lower and narrower at the far edge", () => {
  const q = make().scene.veils[0], high = q.y1 - q.y0, wide = q.x1 - q.x0;
  for (const lie of [-0.05, 0, 0.3, 0.7, 1]) {
    const [foot] = pageOf(q, lie);
    assert.deepEqual([foot.y, foot.x0, foot.x1], [q.y1, q.x0, q.x1], String(lie));
  }
  const near = (a, b, off = 1e-9) => assert.ok(Math.abs(a - b) < off, `${a} ${b}`);
  for (const [i, r] of pageOf(q, 0).entries()) {
    near(r.y, q.y1 - high * i / 6); near(r.x0, q.x0); near(r.x1, q.x1); near(r.z, q.quad[2][2] + (q.quad[0][2] - q.quad[2][2]) * i / 6);
  }
  const flat = pageOf(q, 1), far = flat.at(-1);
  near((q.y1 - far.y) / high, 0.43, 0.01); near((far.x1 - far.x0) / wide, 0.82, 0.01);
  assert.ok(flat.every((r) => r.z < 1), "on the ground, under the shadows of the people");
});

test("it opens with its seller and shuts after the wait; it stops him from the start of its rise until it is flat", () => {
  const c = make(), now = () => [c.solid(), c.stalls.there("stall 208,208"), c.s.whole];
  c.run(100);
  assert.deepEqual(now(), [false, false, false]);
  c.set([{ ...c.seller, seller: false }]); c.run(1000);
  assert.deepEqual(now(), [false, false, false], "a passer-by brings no stall");
  c.set([{ ...c.seller, y: SELLER.y - 60 }]); c.run(200); // on their way, two cells short: it lies there
  assert.deepEqual([...now(), c.s.light, c.s.tall < 1e-9], [false, false, false, 0, true]);
  c.set([c.seller]); c.run(50);
  assert.deepEqual(now(), [true, true, false]);
  c.run(500);
  assert.deepEqual([...now(), c.s.light, c.s.tall], [true, true, true, 1, 1]);
  c.set([]); c.run(2900);
  assert.ok(c.s.whole, "no blink");
  c.set([c.seller]); c.run(100); c.set([]); c.run(2900);
  assert.ok(c.s.whole, "the wait begins again");
  c.run(350);
  assert.ok(!c.s.whole && c.solid() && c.s.light > 0 && c.s.light < 1, "falling");
  c.run(300);
  assert.deepEqual(now(), [false, false, false]);
  c.run(1000);
  assert.deepEqual([c.s.open, c.s.t], [false, 1100]);
});

test("the seller back while it falls: it rises from where it is", () => {
  const c = make();
  c.set([c.seller]); c.run(800); c.set([]); c.run(3250);
  const before = poseOf(c.s.open, c.s.t).lie;
  assert.ok(before > 0.05 && before < 0.9, String(before));
  c.set([c.seller]); c.stalls.update(1, { citizens: { count: 1, at: () => c.seller }, sells: () => true, me: FAR, view: VIEW });
  assert.ok(c.s.open && c.solid() && Math.abs(poseOf(true, c.s.t).lie - before) < 0.02);
});

test("a seller knocked out: it stays until the wait is over", () => {
  const c = make();
  c.set([c.seller]); c.run(800); c.set([{ ...c.seller, out: 5000 }]); c.run(2900);
  assert.ok(c.s.whole);
  c.run(1400);
  assert.deepEqual([c.s.open, c.s.t], [false, 1100]);
});

test("it does not rise under Kino, lying or gone; off screen or as the streets fill, at once", () => {
  const c = make();
  c.set([c.seller]); c.run(1000, { me: c.inside });
  assert.deepEqual([c.solid(), poseOf(c.s.open, c.s.t).alpha], [false, 0]);
  c.run(100); c.run(1000, { me: c.inside }); // he steps on it as it comes: it waits, lying
  assert.deepEqual([c.solid(), poseOf(c.s.open, c.s.t)], [false, { lie: 1, alpha: 1 }]);
  c.run(600);
  assert.ok(c.s.whole);
  const d = make();
  d.set([d.seller]); d.run(50, { jump: true });
  assert.ok(d.s.whole && d.solid());
  d.set([]); d.run(50, { view: { x: 2000, y: 0, w: 640, h: 360 } });
  assert.ok(!d.solid() && poseOf(d.s.open, d.s.t).alpha === 0);
});

test("its veil is there while it is whole, its bulb goes out as it falls", () => {
  const c = make(), seen = [], bulbs = [];
  const canopy = createCanopy(c.scene.veils), night = createLights([O], PROPS, null, new Set(), 0, c.stalls.of);
  const gl = { ghost: (...a) => seen.push(a[10]), light: (...a) => bulbs.push(a[5]) };
  const look = () => { seen.length = bulbs.length = 0; canopy.draw(gl, O.x, c.scene.veils[0].y1 - 24, 40, 0); night.draw(gl, 20, O.x, O.y, 640, 360, [], [], null, 0); };
  c.run(50); look();
  assert.deepEqual([seen.length, bulbs.length], [0, 0]);
  c.set([c.seller]); c.run(800); look();
  assert.deepEqual([seen, bulbs.length], [[1], 1]);
  const full = bulbs[0];
  c.set([]); c.run(3300); look();
  assert.ok(!seen.length && bulbs[0] < full && bulbs[0] > 0);
});

test("on its way it is a page of the city, darker as it lies; whole or gone, nothing of its own", () => {
  const c = make(), drawn = [], gl = { page: (rows, u0, u1, shade, alpha) => drawn.push([rows.length, shade, alpha]) };
  c.stalls.draw(gl);
  c.set([c.seller]); c.run(100); c.stalls.draw(gl);
  assert.deepEqual(drawn, [[7, 0.75, 0.5]]);
  c.run(700); drawn.length = 0; c.stalls.draw(gl);
  assert.deepEqual(drawn, []);
});

// ---- The craft tables: by day.
const TABLE = { id: 9, type: "crafts", x: 208, y: 208, w: 0, h: 0, properties: {} };
function table() {
  const stalls = createStalls([TABLE]), scene = houseScene([TABLE], {}, PROPS, { tile: 32, floorH: 32, live: stalls.of }), stands = stalls.take(scene);
  const walk = solidGrid(20, 20, 32, () => false, scene.solids), grid = withRects(walk, stands.solids, stands.ours), at = scene.solids[0], inside = { x: at.x + 4, y: at.y + 4, w: 8, h: 8 };
  const run = (hour, ms, more = {}) => { for (let t = 0; t < ms; t += 50) stalls.update(50, { citizens: { count: 0 }, sells: () => false, minute: hour * 60, me: FAR, view: VIEW, ...more }); };
  return { stalls, s: stalls.list[0], run, solid: () => boxSolid(grid, inside), peopleStopped: () => boxSolid(walk, inside), inside };
}

test("a craft table is there at noon and gone at nine at night, when the people still walk round it", () => {
  const c = table();
  c.run(12, 50, { jump: true });
  assert.deepEqual([c.s.whole, c.solid(), c.peopleStopped(), c.stalls.there("crafts 208,208")], [true, true, true, true]);
  c.run(21, 50, { jump: true });
  assert.deepEqual([c.s.whole, c.solid(), c.peopleStopped(), c.stalls.there("crafts 208,208")], [false, false, true, false]);
});

test("it falls at the closing hour with somebody watching, never open outside the hours of buying", () => {
  const c = table();
  c.run(17, 1000);
  assert.ok(c.s.whole);
  c.run(18, 3250); // the wait, then the fall
  assert.ok(!c.s.whole && !c.s.open && poseOf(false, c.s.t).lie > 0);
  c.run(18, 1500);
  assert.equal(c.solid(), false);
  c.run(8.9, 1000);
  assert.equal(c.s.open, false);
  c.run(9.2, 1000); // past the latest of them
  assert.ok(c.s.whole);
});

test("no button before a table that is not there", () => {
  const c = table(), me = { x: TABLE.x - 4, y: TABLE.y + 30, w: 8, h: 8 };
  const shopping = createShopping({ objects: [TABLE], places: { workplaces: () => [], zoneAt: () => null }, citizens: { count: 0 }, transit: { stops: [] }, me, there: c.stalls.there,
    clock: { minuteOfDay: 720 }, health: {}, body: {}, wallet: {}, wardrobe: {}, tailor: {} });
  c.run(12, 50, { jump: true }); shopping.update(50, true);
  assert.equal(shopping.at?.kind, "crafts");
  c.run(21, 50, { jump: true }); shopping.update(50, true);
  assert.equal(shopping.at, null);
});
