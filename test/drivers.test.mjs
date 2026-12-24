import test from "node:test";
import assert from "node:assert/strict";
import { createDrivers } from "../game/drivers.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const ids = Array.from({ length: 900 }, (_, i) => i * 4), vehicle = (id) => VEHICLES.find((v) => v.id === id);
const who = (id) => ({ id, age: 10 + id / 4 % 80, job: { key: id % 100 === 48 ? "taxi" : id % 200 === 96 ? "bus" : id % 28 === 0 ? "police" : "cook" }, lives: { stratum: 1 + id / 4 % 6 } });
// kinds: a car of each; placed(i): put on the street again, somewhere else.
function streets(kinds, { free = () => true } = {}) {
  let far = 0, asked = 0;
  const cars = kinds.map((k) => ({ vehicle: vehicle(k), placed: false, x: -1e9, y: -1e9 })), place = (i) => Object.assign(cars[i], { placed: true, x: (far += 500), y: 0, uid: far });
  const drivers = createDrivers({ cars, ids, who: (id) => { asked++; return who(id); }, free });
  cars.forEach((_, i) => place(i));
  return { cars, drivers, place, get asked() { return asked; }, run: (n) => { for (let k = 0; k < n; k++) { const before = asked; drivers.update(); assert.ok(asked - before <= 1, "more than one looked up in a frame"); } } };
}

test("somebody else for every car that is put on the street, old enough and fit for it", () => {
  const kinds = VEHICLES.map((v) => v.id), s = streets(kinds), seen = new Set(), taxis = [], buses = [];
  let n = 0;
  for (let round = 0; round < 12; round++) {
    s.run(round ? 60 : 1000);
    const now = s.cars.map((c) => s.drivers.of(c));
    assert.deepEqual(s.cars.map((c) => s.drivers.of(c)), now, "the same while it is about");
    kinds.forEach((k, i) => {
      if (k === "police") return assert.equal(now[i], -1);
      const w = who(now[i]);
      assert.ok(w.age >= 18 && w.age <= 75 && w.job.key !== "police", `${k}: ${w.age}, ${w.job.key}`);
      if (k === "suv-black") assert.ok(w.lives.stratum >= 4);
      if (k === "taxi") return taxis.push(w);
      if (k === "buseta") return buses.push(w);
      seen.add(now[i]); n++;
    });
    s.cars.forEach((_, i) => s.place(i));
  }
  assert.equal(seen.size, n, "somebody drove twice");
  assert.ok(taxis.every((w) => w.job.key === "taxi") && new Set(taxis).size === 12, "taxi drivers for the taxis, in turn");
  assert.ok(buses.every((w) => w.job.key === "bus"));
});

test("a car that stays has the driver it had; nobody is looked up once all have one", () => {
  const s = streets(["sedan-red", "sedan-blue"]);
  s.run(200);
  const [a, b] = s.cars.map((c) => s.drivers.of(c)), { asked } = s;
  s.cars[0].x += 5;
  s.run(100);
  assert.deepEqual([s.drivers.of(s.cars[0]), s.drivers.of(s.cars[1]), s.asked], [a, b, asked]);
  s.place(1); s.run(50);
  assert.ok(s.drivers.of(s.cars[0]) === a && s.drivers.of(s.cars[1]) !== b);
});

test("hit before one was found, or with theirs out for a walk: whoever was seen last and is free; more taxis than taxi drivers: others", () => {
  const out = new Set(), s = streets(["taxi", "sedan-red"], { free: (id) => !out.has(id) });
  s.run(12);
  const id = s.drivers.of(s.cars[0]);
  assert.ok(id >= 0, "nobody at the wheel");
  out.add(id);
  const other = s.drivers.of(s.cars[0]);
  assert.ok(other >= 0 && other !== id && other !== s.drivers.of(s.cars[1]));
  const many = streets(Array(40).fill("taxi"));
  many.run(1200);
  const all = many.cars.map((c) => many.drivers.of(c));
  assert.ok(!all.includes(-1) && new Set(all).size === 40);
  const nobody = streets(["taxi"], { free: () => false });
  nobody.run(100);
  assert.equal(nobody.drivers.of(nobody.cars[0]), -1);
});

test("nobody gets out of a car kept for a crew of its own (ambulance.mjs)", () => {
  const s = streets(["delivery-truck", "taxi"]);
  s.cars[0].reserved = true;
  s.run(1000);
  assert.equal(s.drivers.of(s.cars[0]), -1);
  assert.ok(s.drivers.of(s.cars[1]) >= 0);
});
