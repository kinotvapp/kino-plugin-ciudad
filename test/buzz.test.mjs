import test from "node:test";
import assert from "node:assert/strict";
import { PACE } from "../game/driving.mjs";
import { createBuzz } from "../game/buzz.mjs";

function make({ kept = null, can = true, vibrate } = {}) {
  const felt = [], stored = new Map(kept === null ? [] : [["ciudad.buzz", kept]]);
  let t = 0;
  const haptics = { available: { device: can }, vibrate: vibrate ?? (async (pattern, o) => { felt.push([pattern, o.strength]); }) };
  const storage = { get: async (k) => stored.get(k) ?? null, set: async (k, v) => { stored.set(k, v); } };
  const buzz = createBuzz({ haptics, storage, now: () => t });
  return { buzz, felt, stored, wait: (ms) => { t += ms; } };
}

test("each name's pattern and strength", () => {
  const { buzz, felt, wait } = make();
  for (const [name, force] of [["punch"], ["hurt"], ["block"], ["down"], ["crash", 0], ["crash", 1], ["pass", 0], ["pass", 1]]) { buzz.feel(name, force); wait(2000); }
  assert.deepEqual(felt, [[20, 0.4], [45, 0.9], [15, 0.35], [[80, 60, 80], 1], [35, 0.3], [260, 1], [20, 0.25], [60, 0.5]]);
  buzz.feel("crash", 7);
  assert.deepEqual(felt.at(-1), [260, 1], "force over 1");
});

test("within 120 ms only a stronger one; after that, any", () => {
  const { buzz, felt, wait } = make();
  buzz.feel("hurt"); wait(50); buzz.feel("punch"); buzz.feel("hurt");
  assert.equal(felt.length, 1);
  buzz.feel("down");
  assert.equal(felt.length, 2);
  wait(120); buzz.feel("block");
  assert.equal(felt.length, 3);
});

test("never more than 8 in any second", () => {
  const { buzz, felt, wait } = make();
  for (let i = 0; i < 40; i++) { buzz.feel("punch"); wait(120); }
  assert.ok(felt.length <= 40 * 8 / 9 + 8);
  const fresh = make();
  for (let i = 0; i < 9; i++) { fresh.buzz.feel("punch"); fresh.wait(121); }
  assert.equal(fresh.felt.length, 8, "the ninth is under 1000 ms after the first... ");
  fresh.buzz.feel("punch");
  assert.equal(fresh.felt.length, 9);
});

test("the setting is kept, on by default, and read without holding up the start", async () => {
  const off = make({ kept: "0" });
  assert.equal(off.buzz.on, true, "not read yet");
  await new Promise((r) => setImmediate(r));
  assert.equal(off.buzz.on, false);
  off.buzz.feel("down");
  assert.equal(off.felt.length, 0);
  off.buzz.set(true);
  assert.equal(off.stored.get("ciudad.buzz"), "1");
  off.buzz.set(false);
  assert.equal(off.stored.get("ciudad.buzz"), "0");
  const early = make({ kept: "0" });
  early.buzz.set(true); // chosen before the read ends
  await new Promise((r) => setImmediate(r));
  assert.equal(early.buzz.on, true);
});

test("no haptics, no motor, and a vibrate or storage that fails: nothing breaks", async () => {
  const broken = { get: () => { throw new Error("no"); }, set: async () => { throw new Error("full"); } };
  const none = createBuzz({ haptics: undefined, storage: broken, now: () => 0 });
  assert.equal(none.can, false);
  none.feel("down"); none.set(false); none.near(16, 0, 0, []);
  const off = make({ can: false });
  off.buzz.feel("down");
  assert.deepEqual([off.buzz.can, off.felt.length], [false, 0]);
  for (const vibrate of [() => { throw new Error("no"); }, async () => { throw new Error("too many"); }]) assert.doesNotThrow(() => make({ vibrate }).buzz.feel("down"));
  await new Promise((r) => setImmediate(r)); // an unhandled rejection would fail the test
});

const car = (o = {}, kind = "car") => ({ placed: true, x: -300, y: 25, hx: 1, hy: 0, speed: 150, vehicle: { kind, length: 57, width: 31 }, ...o });
// Cars driving past a man standing at (0, 0), 16 ms a step.
function drive(cars, ms = 5000, b = make()) {
  for (let t = 0; t < ms; t += 16) {
    b.buzz.near(16, 0, 0, cars); b.wait(16);
    for (const c of cars) c.x += c.speed * 0.016;
  }
  return b.felt;
}

test("near: a car that passes close and fast is felt once, at its nearest", () => {
  const b = make(), c = car();
  let at = null;
  for (let i = 0; i < 300; i++) { b.buzz.near(16, 0, 0, [c]); c.x += 2.4; b.wait(16); if (b.felt.length && at === null) at = c.x; }
  assert.equal(b.felt.length, 1);
  assert.ok(at > 0 && at < 10, `${at}`);
});

test("near: slow, far, parked, unplaced and one that hits him are not felt", () => {
  assert.equal(drive([car({ speed: 70 * PACE })], 9000).length, 0, "slow");
  assert.equal(drive([car({ y: 45 })]).length, 0, "far");
  assert.equal(drive([car({ speed: 0, x: 0 })]).length, 0, "parked");
  assert.equal(drive([car({ placed: false })]).length, 0);
  assert.equal(drive([car({ y: 10 })]).length, 0, "over him");
});

test("near: the same car not again within 3 s, one every 700 ms in all, a bus more than a moto", () => {
  const b = make(), c = car();
  drive([c], 3000, b);
  c.x = -100;
  drive([c], 1000, b);
  assert.equal(b.felt.length, 1, "the same car, 2 s later");
  c.x = -300;
  drive([c], 3000, b);
  assert.equal(b.felt.length, 2);
  assert.equal(drive([car(), car({ y: -25 })]).length, 1, "two at once");
  assert.equal(drive([car(), car({ x: -500, y: -25 })]).length, 2, "1.3 s apart");
  const [bus] = drive([car({ speed: 110 }, "heavy")]), [moto] = drive([car({ speed: 110 }, "moto")]);
  assert.ok(bus[0] > moto[0] && bus[1] > moto[1], `${bus} ${moto}`);
});
