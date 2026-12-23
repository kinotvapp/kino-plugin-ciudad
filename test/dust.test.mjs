import test from "node:test";
import assert from "node:assert/strict";
import { createDust } from "../game/dust.mjs";

const car = (kind = "car") => ({ x: 100, y: 100, hx: 1, hy: 0, speed: 0, vehicle: { kind, length: 48, width: 26 } });
const drive = (dust, c, speeds, own) => { for (const v of speeds) { c.speed = v; c.x += v * 0.016; dust.wheels(c, 16, own); dust.update(16); } };
const on = (dust) => dust.list.filter((p) => p.on);
const start = [...Array(10).fill(0), ...Array.from({ length: 40 }, (_, k) => k)]; // stands, then pulls away

test("dust as it pulls away, from behind it, and gone soon after", () => {
  const dust = createDust(), c = car();
  drive(dust, c, start);
  assert.ok(on(dust).length >= 6, `${on(dust).length}`);
  for (const p of on(dust)) assert.ok(p.x < c.x - 8 && Math.abs(p.y - c.y) < 22 && p.t >= 0 && p.t < 1 && p.k > 0);
  for (let k = 0; k < 75; k++) { dust.wheels(c, 16); dust.update(16); }
  assert.equal(on(dust).length, 0, "it goes on without any");
});

test("none while it stands or cruises, nor from one that comes into view at speed; again after it has stood", () => {
  const dust = createDust(), c = car();
  drive(dust, c, Array(100).fill(0)); assert.equal(on(dust).length, 0);
  const fast = car(); drive(dust, fast, Array(100).fill(30)); assert.equal(on(dust).length, 0);
  drive(dust, fast, start); assert.ok(on(dust).length > 0);
});

test("backing it flies ahead; a motorbike has one wheel; his own car throws up more; never more than the pool", () => {
  const dust = createDust(), c = car();
  drive(dust, c, start.map((v) => -v));
  assert.ok(on(dust).every((p) => p.x > c.x + 8));
  const moto = createDust(), m = car("moto"); drive(moto, m, start);
  assert.ok(on(moto).length > 0 && on(moto).length < on(dust).length);
  const own = createDust(), k = car(); drive(own, k, start, true);
  assert.ok(Math.max(...on(own).map((p) => p.size)) > 1.3);
  const few = createDust({ max: 4 }); for (let i = 0; i < 9; i++) drive(few, car(), start);
  assert.ok(few.list.length === 4 && on(few).length <= 4);
});
