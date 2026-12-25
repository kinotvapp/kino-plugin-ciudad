import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE } from "../game/citizens.mjs";
import { createPurse } from "../game/purse.mjs";
import { fakeCtx } from "./fake-2d.mjs";

const out = (id, x, y = 0) => ({ id, x, y, pose: POSE.DOWN, energy: 0, sink: 0, out: 1000 });
function setup(list, { kindAt = () => KIND.WALK, untouchable } = {}) {
  const clock = { ms: 1000 }, taken = [], robbed = new Set(), kino = { x: 500, y: 0 }, his = new Set(list.map((p) => p.id));
  const wallet = { balance: 20000, last: null };
  const people = {
    money: { read: true, wallet, has: (who) => (robbed.has(who.id) ? 0 : 14500) },
    who: (id) => ({ id }),
    felledByKino: (id) => his.has(id),
    rob(p, mine) {
      if (robbed.has(p.id)) return 0;
      robbed.add(p.id); taken.push([p.id, mine]);
      wallet.balance += 14500; wallet.last = { n: 14500, at: clock.ms };
      return 14500;
    },
  };
  const citizens = { get count() { return list.length; }, at: (i) => list[i], kindAt };
  const purse = createPurse({ people, citizens, kino, clock, untouchable });
  const run = (ms, able = true) => { let got = 0; for (let t = 0; t < ms; t += 50) { clock.ms += 50; got += purse.update(able); } return got; };
  // Every quad of the bills as [x, y].
  const bills = () => { const q = []; purse.ground({ quad: (x, y, z, w) => w === 17 && q.push([x, y]) }); return q; };
  return { purse, clock, taken, robbed, wallet, kino, his, people, run, bills };
}
// What is painted: every text.
const context = () => Object.assign(fakeCtx(), { createRadialGradient: () => ({ addColorStop() {} }) });
function painted(purse) {
  const ctx = context();
  purse.draw(ctx);
  return ctx.texts.map((t) => t.s).filter((s) => s !== "$");
}
const near = (s, x, y = 0) => { s.kino.x = x; s.kino.y = y; };

test("the bills come out beside who lies unconscious, 16 to 20 units off, once they lie still", () => {
  const p = out(1, 0), s = setup([p]);
  s.run(200);
  assert.equal(s.purse.count, 0, "still falling");
  for (let i = 0; i < 10; i++) { p.x += 3; s.run(50); }
  assert.equal(s.purse.count, 0, "still sliding");
  s.run(800);
  const [[x, y]] = s.bills(), d = Math.hypot(x - p.x, y - p.y);
  assert.ok(d >= 16 && d <= 20, `${d}`);
});

test("never in a wall or water; in the roadway only when there is pavement on no side", () => {
  const rest = (kindAt) => { const s = setup([out(1, 0)], { kindAt }); s.run(1000); return s.bills()[0]; };
  assert.ok(rest((x, y) => (y > 2 ? KIND.SOLID : KIND.WALK))[1] <= 0, "a wall below");
  assert.ok(rest((x, y) => (y > -6 ? KIND.ROAD : KIND.WALK))[1] < -10, "the pavement is above");
  assert.ok(rest((x) => (x > -6 ? KIND.WATER : KIND.WALK))[0] < -10, "the water");
  assert.ok(rest(() => KIND.ROAD)[1] > 10, "all road: below them");
});

test("taken by itself near the bills or near the person, not before 0.9 s on the ground, never twice", () => {
  for (const at of [(x, y) => [x, y + 25], (x, y) => [x, y - 18 - 25]]) { // beyond the bills; beyond the person
    const s = setup([out(1, 0)]);
    s.run(800); // on the ground for 0.4 s, the hop over
    const [[x, y]] = s.bills();
    near(s, ...at(x, y));
    assert.equal(s.run(450), 0, "before it was seen");
    assert.equal(s.run(100), 14500);
    assert.deepEqual(s.taken, [[1, true]]);
    s.run(1000);
    assert.equal(s.purse.count, 0);
    assert.deepEqual(s.taken, [[1, true]]);
  }
  const far = setup([out(1, 0)]);
  far.run(800);
  near(far, 0, 18 + 27);
  assert.equal(far.run(2000), 0);
});

test("not while driving or knocked out himself", () => {
  const s = setup([out(1, 0)]);
  near(s, 0);
  assert.equal(s.run(3000, false), 0);
  assert.equal(s.run(50), 14500);
});

test("officers, the penniless and the unread money drop nothing", () => {
  const officer = setup([out(1, 0)], { untouchable: () => true });
  officer.run(2000);
  assert.equal(officer.purse.count, 0);
  const poor = setup([out(1, 0)]);
  poor.robbed.add(1);
  poor.run(2000);
  assert.equal(poor.purse.count, 0);
  const unread = setup([out(1, 0)]);
  unread.people.money.read = false;
  near(unread, 0);
  assert.equal(unread.run(2000), 0);
  assert.equal(unread.purse.balance, "…");
  unread.people.money.read = true;
  assert.equal(unread.run(2000), 14500);
});

test("whom somebody else left down is found money, not a robbery", () => {
  const s = setup([out(1, 0)]);
  s.his.clear();
  near(s, 0);
  assert.equal(s.run(2000), 14500);
  assert.deepEqual(s.taken, [[1, false]]);
});

test("who gets up, is carried off or leaves the streets keeps theirs", () => {
  for (const change of [(p) => { p.pose = POSE.HURT; }, (p) => { p.out = 0; }, (p, list) => { list.length = 0; }]) {
    const p = out(1, 0), list = [p], s = setup(list);
    s.run(1000);
    assert.equal(s.purse.count, 1);
    change(p, list);
    near(s, 0);
    assert.equal(s.run(1000), 0);
    assert.equal(s.purse.count, 0);
    assert.deepEqual([s.taken, s.bills()], [[], []]);
  }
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

test("with the sheet, the bundle of an amount that floats is its cell 2; lower while the stars are there", () => {
  const { purse, clock, wallet } = setup([]), ctx = context(), drawn = () => ctx.images.splice(0).map((a) => a.slice(0, 3));
  purse.draw(ctx, "rob");
  assert.deepEqual(drawn(), [], "the coin is drawn, not taken from the sheet");
  wallet.last = { n: 14500, at: clock.ms };
  purse.draw(ctx, "rob");
  const y = ctx.texts.at(-1).y;
  assert.deepEqual(drawn(), [["rob", 384, 0]]);
  purse.draw(ctx, "rob", true);
  assert.equal(ctx.texts.at(-1).y, y + 20);
});
