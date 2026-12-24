import test from "node:test";
import assert from "node:assert/strict";
import { MASS, massOf, impulse, ranInto } from "../game/impact.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const vehicle = (id) => VEHICLES.find((v) => v.id === id);
const car = (id, angle = Math.PI / 2, speed = 0) => ({ vehicle: vehicle(id), x: 500, y: 500, angle, hx: Math.sin(angle), hy: -Math.cos(angle), speed });
// Hit on its tail by one going east, `off` to the right of its middle.
const tail = (c, off = 0, blow = 200) => ({ x: c.x - c.vehicle.length / 2, y: c.y + off, nx: -1, ny: 0, blow });
const hit = (c, off, by = 1) => impulse(c, tail(c, off), by, {});

test("straight into the back of a car at 200: it goes off at 125, without turning", () => {
  const out = {}, c = car("taxi");
  assert.equal(impulse(c, tail(c), 1, out), out);
  assert.ok(Math.abs(out.vx - 125) < 1e-9 && Math.abs(out.vy) < 1e-9 && Math.abs(out.spin) < 1e-9, JSON.stringify(out));
});

test("a bike goes further than a car, a truck hardly, a TransmiKino not at all", () => {
  assert.deepEqual([MASS.moto, MASS.car, MASS.heavy], [0.35, 1, 4]);
  const bus = { ...car("buseta"), line: {} };
  assert.equal(massOf(bus), Infinity);
  const bike = hit(car("motorbike")).vx, taxi = hit(car("taxi")).vx, truck = hit(car("delivery-truck")).vx;
  assert.ok(bike > taxi && truck < 0.5 * taxi && truck > 0, `${bike} ${taxi} ${truck}`);
  assert.deepEqual(hit(bus, 10), { vx: 0, vy: 0, spin: 0 });
  assert.ok(Math.abs(hit(car("taxi"), 0, Infinity).vx - 250) < 1e-9, "struck by one that does not give");
});

test("on its corner it turns the way it was hit, and goes slower than hit in the middle", () => {
  const middle = hit(car("taxi"));
  for (const off of [-15, 15]) {
    const c = car("taxi"), out = hit(c, off);
    assert.ok(out.vx < middle.vx && out.vx > 0 && Math.abs(out.spin) > 0 && Math.abs(out.spin) <= 5, JSON.stringify(out));
    // Pushed east on one side of its tail, the nose swings away from that side.
    assert.ok(Math.sign(-Math.cos(c.angle + out.spin * 0.1)) === -Math.sign(off), `${off}: ${out.spin}`);
  }
  assert.equal(impulse(car("motorbike"), { ...tail(car("motorbike"), 7), blow: 2000 }, 4, {}).spin, -5);
});

test("who ran into whom: from behind, head on, standing", () => {
  const E = Math.PI / 2, W = -Math.PI / 2;
  // a on the left of b: the normal from b to a points west.
  const behind = [car("taxi", E, 150), car("taxi", E, 50)];
  assert.equal(ranInto(behind[0], behind[1], -1, 0), true);
  assert.equal(ranInto(behind[1], behind[0], 1, 0), false);
  assert.equal(ranInto(car("taxi", E, 100), car("taxi", W, 60), -1, 0), true);
  assert.equal(ranInto(car("taxi", E, 60), car("taxi", W, 100), -1, 0), false);
  assert.equal(ranInto(car("taxi", E, 30), car("taxi"), -1, 0), true);
  assert.equal(ranInto(car("taxi"), car("taxi", W, 30), -1, 0), false);
});
