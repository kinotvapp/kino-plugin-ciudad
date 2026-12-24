import test from "node:test";
import assert from "node:assert/strict";
import { POSE } from "../game/citizens.mjs";
import { createPurse } from "../game/purse.mjs";

const out = (id, x) => ({ id, x, y: 0, pose: POSE.DOWN, energy: 0, sink: 0, out: 1000 });
function setup(list) {
  const clock = { ms: 1000 }, taken = [], robbed = new Set(), fight = { foe: null, busy: false }, kino = { x: 0, y: 0 };
  const wallet = { balance: 20000, last: null };
  const people = {
    money: { read: true, wallet, has: (who) => (robbed.has(who.id) ? 0 : 14500) },
    who: (id) => ({ id }),
    rob(p) {
      if (robbed.has(p.id)) return 0;
      robbed.add(p.id); taken.push(p.id);
      wallet.balance += 14500; wallet.last = { n: 14500, at: clock.ms };
      return 14500;
    },
  };
  const citizens = { get count() { return list.length; }, at: (i) => list[i] };
  const purse = createPurse({ people, citizens, fight, kino, clock });
  purse.update(false); // they go down now
  clock.ms += 700;
  return { purse, clock, taken, robbed, fight, wallet, money: people.money };
}
// What is painted: every text.
function painted(purse) {
  const texts = [], ctx = new Proxy({ fillText: (s) => texts.push(s) }, { get: (o, k) => (k in o ? o[k] : () => ({})), set: () => true });
  purse.draw(ctx);
  return texts;
}

test("the hand shows only beside somebody unconscious: in reach, not merely down, not under water", () => {
  const p = out(1, 30), { purse } = setup([p]);
  assert.ok(purse.hand);
  for (const [key, value] of [["x", 31], ["energy", 5], ["pose", POSE.GUARD], ["sink", 0.5], ["out", 0]]) {
    const was = p[key];
    p[key] = value;
    assert.ok(!purse.hand, `${key} ${value}`);
    assert.equal(purse.press(), false, "the button hits");
    p[key] = was;
  }
});

test("never in the middle of a fight: with a foe standing or a blow under way the button hits", () => {
  const { purse, fight, taken } = setup([out(1, 10)]);
  fight.foe = { pose: POSE.GUARD };
  assert.ok(!purse.hand && !purse.press());
  fight.foe = null; fight.busy = true;
  assert.ok(!purse.hand && !purse.press());
  fight.busy = false; fight.foe = { pose: POSE.DOWN };
  assert.ok(purse.press());
  assert.deepEqual(taken, [1]);
});

test("one press takes it and Kino bends for 0.4 s; beside the robbed or the penniless the button stays the fist", () => {
  const { purse, clock, taken, robbed } = setup([out(1, 5), out(2, 20)]);
  robbed.add(1);
  assert.ok(purse.press());
  assert.deepEqual(taken, [2], "the nearest has nothing");
  clock.ms += 399;
  assert.ok(purse.bending && purse.press(), "a press while bending does nothing");
  clock.ms += 1;
  assert.ok(!purse.bending && !purse.hand);
  assert.equal(purse.press(), false, "the button hits");
  assert.deepEqual(taken, [2]);
  assert.ok(!painted(purse).includes("0"));
});

test("the hand comes 0.7 s after they have gone down, once the finger has been lifted", () => {
  const p = out(1, 10), { purse, clock } = setup([p]);
  const downAgain = () => { p.pose = POSE.GUARD; purse.update(true); p.pose = POSE.DOWN; purse.update(true); };
  downAgain();
  clock.ms += 5000;
  purse.update(true);
  assert.ok(!purse.hand && !purse.press(), "the finger never left");
  purse.update(false);
  assert.ok(purse.hand);
  downAgain();
  purse.update(false);
  clock.ms += 699;
  assert.ok(!purse.hand && !purse.press(), "a mash right after the knock-out");
  clock.ms += 1;
  assert.ok(purse.hand && purse.press());
});

test("Kino's pesos, with what came in or went out floating for a second", () => {
  const { purse, clock, wallet } = setup([]);
  assert.deepEqual(painted(purse), ["$ 20.000"]);
  assert.equal(purse.moving, false);
  wallet.last = { n: -3500, at: clock.ms };
  assert.deepEqual(painted(purse), ["$ 20.000", "-$ 3.500"]);
  assert.equal(purse.moving, true);
  wallet.last = { n: 14500, at: clock.ms };
  assert.ok(painted(purse).includes("+$ 14.500"));
  clock.ms += 1000;
  assert.deepEqual([painted(purse), purse.moving], [["$ 20.000"], false]);
});

test("until the money is read: no hand, and no balance", () => {
  const { purse, money, taken } = setup([out(1, 10)]);
  money.read = false;
  assert.ok(!purse.hand && !purse.press());
  assert.deepEqual([painted(purse), purse.balance, taken], [["…"], "…", []]);
  money.read = true;
  assert.ok(purse.hand);
  assert.equal(purse.balance, "$ 20.000");
});

test("with the sheet, the coin and the bundle of an amount that floats are its cells 3 and 2", () => {
  const p = out(1, 20), { purse } = setup([p]), drawn = [];
  const ctx = new Proxy({ drawImage: (...a) => drawn.push(a.slice(0, 3)) }, { get: (o, k) => (k in o ? o[k] : () => ({})), set: () => true });
  purse.draw(ctx, "rob");
  assert.deepEqual(drawn, [["rob", 576, 0]]);
  purse.press();
  drawn.length = 0;
  purse.draw(ctx, "rob");
  assert.deepEqual(drawn, [["rob", 576, 0], ["rob", 384, 0]]);
});


test("an officer is not to be robbed, though he lies there", () => {
  const list = [out(1, 20), out(2, 30)], clock = { ms: 1000 };
  const people = { money: { read: true, wallet: { balance: 0, last: null }, has: () => 100 }, who: (id) => ({ id }), rob: () => 100 };
  const purse = createPurse({ people, citizens: { get count() { return list.length; }, at: (i) => list[i] }, fight: { foe: null, busy: false }, kino: { x: 0, y: 0 }, clock, untouchable: (id) => id === 1 });
  purse.update(false); clock.ms += 700;
  assert.ok(purse.hand, "the neighbour");
  list.pop();
  assert.ok(!purse.hand);
});
