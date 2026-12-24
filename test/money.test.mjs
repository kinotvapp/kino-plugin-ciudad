import test from "node:test";
import assert from "node:assert/strict";
import { createMoney } from "../game/money.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { ZONES } from "../game/places.mjs";

const HOUR = 60000, DAY = 1440000; // game ms: 1000 = one game minute
const who = (id, stratum = 3, kind) => ({ id, lives: { stratum }, job: kind ? { kind } : {} });
function setup(o = {}) {
  const disk = o.disk ?? new Map(), writes = [], t = { ms: o.at ?? 7 * HOUR, broken: false };
  const storage = {
    get: async (k) => { if (t.broken) throw new Error("no disk"); return disk.get(k) ?? null; },
    set: async (k, v) => { writes.push(v); disk.set(k, v); },
  };
  const m = createMoney({ storage, now: () => t.ms, start: o.start });
  return { m, t, disk, writes, storage };
}
const all = (m, person, days = 2000) => Array.from({ length: days }, (_, day) => m.carries(person, day));
// Days 7 to 22 of each month, where the table holds as it is.
const mid = (m, person) => all(m, person, 4000).filter((_, day) => day % 30 >= 7 && day % 30 <= 22);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

test("who goes to work by TransmiKino pays its fare, the others the bus's, there and back on weekdays", () => {
  const spent = (rides, day) => { const m = createMoney({ storage: { get: async () => null, set: async () => {} }, now: () => day * 24 * HOUR + 23 * HOUR, rides }); return m.budget(who(9, 3), day * 24 * HOUR + 23 * HOUR).spentToday; };
  assert.equal(spent(() => true, 1) - spent(() => false, 1), 2 * (3500 - 3200));
  assert.equal(spent(() => true, 5), spent(() => false, 5), "on a Saturday");
});

test("what somebody leaves home with goes by stratum, times 0.4 to 1.7 by the day", () => {
  const { m } = setup();
  for (const [stratum, low, high] of [[1, 6000, 25500], [2, 10000, 42500], [3, 18000, 76500], [4, 36000, 153000], [5, 60000, 255000], [6, 88000, 374000]]) {
    const days = mid(m, who(9, stratum));
    assert.ok(days.every((n) => n >= low && n <= high && n % 500 === 0), `stratum ${stratum}`);
    assert.ok(Math.min(...days) < low * 1.1 && Math.max(...days) > high * 0.95, `spread of stratum ${stratum}`);
  }
});

test("students carry about 0.4 of that, the retired 0.7, never nothing", () => {
  const { m } = setup();
  for (const [kind, low, high] of [["study", 7000, 30500], ["retired", 12500, 53500], ["home", 18000, 76500], ["work", 18000, 76500]]) {
    const days = mid(m, who(9, 3, kind));
    assert.ok(days.every((n) => n >= low && n <= high && n % 500 === 0), kind);
    assert.ok(Math.max(...days) > high * 0.95, kind);
  }
  assert.ok(all(m, who(9, 1, "study")).every((n) => n >= 1500)); // the poorest student, at the end of the month
});

test("stable for the same id and day, different between days and people", () => {
  const a = setup().m, b = setup().m;
  assert.deepEqual(all(a, who(5), 50), all(b, who(5), 50));
  assert.ok(new Set(all(a, who(5), 50)).size > 30);
  assert.notDeepEqual(all(a, who(5), 50), all(a, who(6), 50));
});

test("has: today's amount, and the day begins at 6:00", () => {
  const { m, t } = setup({ at: DAY + 6 * HOUR - 1 });
  assert.equal(m.has(who(3)), m.carries(who(3), 0));
  t.ms = DAY + 6 * HOUR;
  assert.equal(m.has(who(3)), m.carries(who(3), 1));
});

test("rob takes all they carry, once", () => {
  const { m, t } = setup();
  const p = who(3), n = m.has(p);
  assert.ok(n > 0);
  assert.equal(m.robbed(3), null);
  assert.equal(m.rob(p), n);
  assert.equal(m.wallet.balance, 20000 + n);
  assert.deepEqual(m.wallet.last, { n, what: "rob", at: 420000 });
  assert.deepEqual(m.robbed(3), { at: 420000, amount: n });
  assert.equal(m.has(p), 0);
  t.ms += HOUR;
  assert.equal(m.rob(p), 0);
  assert.equal(m.wallet.balance, 20000 + n);
  assert.deepEqual(m.robbed(3), { at: 420000, amount: n });
});

test("empty until 6:00 of the next morning", () => {
  const { m, t } = setup({ at: 15 * HOUR });
  m.rob(who(3));
  t.ms = DAY + 5 * HOUR + 59000;
  assert.equal(m.has(who(3)), 0);
  assert.ok(m.robbed(3));
  t.ms = DAY + 6 * HOUR;
  assert.equal(m.robbed(3), null);
  assert.equal(m.has(who(3)), m.carries(who(3), 1));
  assert.ok(m.rob(who(3)) > 0);
});

test("robbed after midnight: full again at 6:00 that same morning", () => {
  const { m, t } = setup({ at: DAY + 30000 });
  m.rob(who(3));
  t.ms = DAY + 5 * HOUR + 59000;
  assert.equal(m.has(who(3)), 0);
  t.ms = DAY + 6 * HOUR;
  assert.ok(m.has(who(3)) > 0);
});

test("the wallet pays, earns and loses whole pesos, never below 0", () => {
  const { m, t } = setup();
  const w = m.wallet;
  assert.equal(w.balance, 20000);
  assert.equal(w.last, null);
  assert.deepEqual([w.has(20000), w.has(20001)], [true, false]);
  assert.equal(w.pay(20001, "boleta"), false);
  assert.equal(w.pay(3500, "gaseosa"), true);
  assert.deepEqual([w.balance, w.last], [16500, { n: -3500, what: "gaseosa", at: 420000 }]);
  t.ms += 1000;
  assert.equal(w.earn(500, "tip"), true);
  assert.deepEqual([w.balance, w.last], [17000, { n: 500, what: "tip", at: 421000 }]);
  assert.equal(w.pay(0, "alimentador"), true);
  assert.equal(w.balance, 17000);
  assert.equal(w.lose(0.5), 8500);
  assert.deepEqual([w.balance, w.last], [8500, { n: -8500, what: "lose", at: 421000 }]);
  assert.equal(w.lose(0.3333), 2833);
  assert.equal(w.lose(1), 5667);
  assert.deepEqual([w.balance, w.lose(1), w.pay(1, "x")], [0, 0, false]);
});

test("nonsense is refused", () => {
  const { m } = setup();
  const w = m.wallet;
  for (const bad of [NaN, -1, 1.5, Infinity, "100", undefined, null]) {
    assert.deepEqual([w.has(bad), w.pay(bad, "x"), w.earn(bad, "x")], [false, false, false], String(bad));
  }
  for (const bad of [NaN, -0.5, 1.5, Infinity, "1", undefined]) assert.equal(w.lose(bad), 0, String(bad));
  assert.deepEqual([w.balance, w.last], [20000, null]);
});

test("saved and loaded, at most every 10 s, and on leaving", async () => {
  const a = setup();
  await a.m.load();
  assert.equal(a.m.save(true), undefined); // nothing to write
  const n = a.m.rob(who(3));
  await a.m.save();
  a.m.wallet.pay(1000, "pan");
  a.t.ms += 9999;
  assert.equal(a.m.save(), undefined);
  a.t.ms += 1;
  await a.m.save();
  assert.equal(a.writes.length, 2);
  a.m.wallet.pay(1000, "pan");
  await a.m.save(true);
  assert.equal(a.writes.length, 3);
  const b = setup({ disk: a.disk, at: a.t.ms });
  await b.m.load();
  assert.equal(b.m.wallet.balance, 18000 + n);
  assert.deepEqual(b.m.robbed(3), { at: 420000, amount: n });
});

test("a read that fails writes nothing; what was done meanwhile is added later", async () => {
  const disk = new Map([["ciudad.money", '{"v":1,"balance":50000,"robbed":[[4,420000,9000,9000]]}']]);
  const { m, t, writes } = setup({ disk });
  t.broken = true;
  await m.load();
  m.wallet.pay(3000, "tinto");
  const n = m.rob(who(3));
  await m.save(true);
  assert.equal(writes.length, 0);
  t.broken = false;
  await m.save(true);
  assert.equal(m.wallet.balance, 47000 + n);
  assert.deepEqual(m.robbed(4), { at: 420000, amount: 9000 });
  assert.deepEqual(m.robbed(3), { at: 420000, amount: n });
  assert.equal(JSON.parse(writes[0]).balance, 47000 + n);
});

test("broken saved data starts over", async () => {
  for (const text of ["", "{", "null", "7", '{"v":2,"balance":1}', '{"v":1,"balance":-5,"robbed":[]}', '{"v":1,"balance":1.5}', '{"v":1,"balance":"9"}']) {
    const { m } = setup({ disk: new Map([["ciudad.money", text]]) });
    await m.load();
    assert.equal(m.wallet.balance, 20000, text);
  }
  const { m } = setup({ disk: new Map([["ciudad.money", '{"v":1,"balance":10,"robbed":[null,[1],["2",1,5,5],[3,"x",5,5],[5,420000,-1,5],[7,420000,5],[6,420000,500,500]]}']]) });
  await m.load();
  assert.equal(m.wallet.balance, 10);
  assert.deepEqual([1, 2, 3, 5, 7, 6].map((id) => m.robbed(id)?.amount), [undefined, undefined, undefined, undefined, undefined, 500]);
});

test("only this month's robberies are kept", async () => {
  const { m, t, writes } = setup();
  await m.load();
  for (let day = 0; day < 90; day++) {
    t.ms = day * DAY + 12 * HOUR;
    m.rob(who(100 + day));
    await m.save(true);
  }
  const kept = JSON.parse(writes.at(-1)).robbed;
  assert.deepEqual([kept.length, kept[0][0], kept.at(-1)[0]], [30, 160, 189]);
  t.ms += DAY;
  m.wallet.pay(1, "x");
  await m.save(true);
  assert.deepEqual(JSON.parse(writes.at(-1)).robbed, []);
});

test("a salary by where they live, stable, 0.8 to 1.3 by person", () => {
  const { m } = setup();
  for (const [stratum, low, high] of [[1, 1200000, 1950000], [2, 1600000, 2600000], [3, 2400000, 3900000], [4, 4400000, 7150000], [5, 7200000, 11700000], [6, 14400000, 23400000]]) {
    const pay = Array.from({ length: 500 }, (_, id) => m.salary(who(id, stratum)));
    assert.ok(pay.every((n) => n >= low && n <= high && n % 10000 === 0), `stratum ${stratum}`);
    assert.ok(Math.min(...pay) < low * 1.05 && Math.max(...pay) > high * 0.95, `spread of stratum ${stratum}`);
    assert.equal(setup().m.salary(who(7, stratum)), m.salary(who(7, stratum)));
  }
  for (const [kind, low, high] of [["study", 720000, 1170000], ["retired", 1920000, 3120000], ["home", 2400000, 3900000]]) {
    const pay = Array.from({ length: 500 }, (_, id) => m.salary(who(id, 3, kind)));
    assert.ok(pay.every((n) => n >= low && n <= high), kind);
  }
});

test("pay day is every 30 days at 6:00", () => {
  const { m } = setup();
  for (const [ms, days] of [[6 * HOUR, 0], [DAY + 5 * HOUR + 59000, 0], [DAY + 6 * HOUR, 29], [29 * DAY + 6 * HOUR, 1], [30 * DAY + 5 * HOUR + 59000, 1],
    [30 * DAY + 6 * HOUR, 0], [31 * DAY + 6 * HOUR, 29], [60 * DAY + 6 * HOUR, 0], [0, 1]]) assert.equal(m.payday(ms), days, String(ms));
});

test("savings start the month at the salary, never go under a tenth, and are full again on pay day", () => {
  const { m, t } = setup({ at: 6 * HOUR });
  const p = who(3), pay = m.salary(p);
  assert.ok(m.savings(p) <= pay && m.savings(p) > pay * 0.9);
  t.ms = 30 * DAY + 5 * HOUR + 59000;
  const end = m.savings(p);
  assert.ok(end >= pay * 0.1 - 500 && end < pay * 0.75, String(end / pay));
  t.ms = 30 * DAY + 6 * HOUR;
  assert.ok(m.savings(p) > pay * 0.9);
});

test("more in the pocket after pay day, less at the end of the month", () => {
  const { m } = setup();
  const days = all(m, who(9, 3), 6000);
  const [first, middle, last] = [[0, 6], [7, 22], [23, 29]].map(([a, b]) => mean(days.filter((_, d) => d % 30 >= a && d % 30 <= b)));
  assert.ok(first / middle > 1.2 && first / middle < 1.4, String(first / middle));
  assert.ok(last / middle > 0.5 && last / middle < 0.7, String(last / middle));
});

test("robberies come out of this month's savings, never carrying more than what is left", () => {
  const { m, t } = setup();
  const p = who(3);
  let before = m.savings(p);
  const first = m.rob(p);
  assert.equal(m.savings(p), before - first);
  t.ms = DAY + 7 * HOUR;
  before = m.savings(p);
  const second = m.rob(p);
  assert.ok(second >= 18000 * 1.3 - 500);
  assert.equal(m.savings(p), before - second);
  t.ms = 30 * DAY + 6 * HOUR;
  assert.ok(m.savings(p) > m.salary(p) * 0.9);
});

test("however often robbed, a tenth of the salary stays at home", async () => {
  const p = who(3);
  const pay = setup().m.salary(p), tenth = Math.round(pay / 5000) * 500;
  const disk = new Map([["ciudad.money", JSON.stringify({ v: 1, balance: 0, robbed: [[3, 7 * HOUR, 500, pay]] })]]);
  const { m, t } = setup({ disk, at: DAY + 7 * HOUR });
  await m.load();
  for (const day of [1, 15, 29]) {
    t.ms = day * DAY + 7 * HOUR;
    assert.equal(m.savings(p), tenth, `day ${day}`);
    assert.ok(m.has(p) >= 500 && m.has(p) <= tenth, `day ${day}`);
  }
  assert.ok(m.rob(p) >= 500);
  assert.equal(m.savings(p), tenth);
});

test("the same person robbed in two months: only this month's counts", async () => {
  const { m, t, writes } = setup();
  await m.load();
  m.rob(who(3));
  t.ms = 30 * DAY + 7 * HOUR;
  const n = m.rob(who(3));
  const fresh = setup({ at: 30 * DAY + 7 * HOUR }).m;
  assert.equal(m.savings(who(3)), fresh.savings(who(3)) - n);
  await m.save(true);
  assert.deepEqual(JSON.parse(writes[0]).robbed, [[3, 30 * DAY + 7 * HOUR, n, n]]);
});

test("robbed before and after a late read: the month's sum has both, an older month is not added", async () => {
  const later = DAY + 7 * HOUR;
  for (const [savedAt, sum] of [[7 * HOUR, 9000], [-20 * DAY, 0]]) {
    const disk = new Map([["ciudad.money", JSON.stringify({ v: 1, balance: 0, robbed: [[3, savedAt, 9000, 9000], [4, 7 * HOUR, 1000, 1000]] })]]);
    const { m, t, writes } = setup({ disk, at: later });
    t.broken = true;
    await m.load();
    const n = m.rob(who(3));
    t.broken = false;
    await m.save(true);
    assert.deepEqual(JSON.parse(writes[0]).robbed, [[3, later, n, n + sum], [4, 7 * HOUR, 1000, 1000]]);
  }
});

test("a failed read is tried again though nothing changed", async () => {
  const disk = new Map([["ciudad.money", '{"v":1,"balance":50000,"robbed":[[3,420000,9000,9000]]}']]);
  const { m, t, writes } = setup({ disk });
  t.broken = true;
  await m.load();
  t.broken = false;
  await m.save();
  assert.equal(m.wallet.balance, 50000);
  assert.equal(m.has(who(3)), 0);
  assert.equal(writes.length, 0);
});

test("a write that fails is tried again", async () => {
  const { m, storage, writes } = setup();
  await m.load();
  m.wallet.pay(1000, "pan");
  const set = storage.set;
  storage.set = async () => { throw new Error("full"); };
  await m.save(true);
  storage.set = set;
  await m.save(true);
  assert.equal(JSON.parse(writes[0]).balance, 19000);
});

test("a clock that did not load does not wipe the robberies of a later month", async () => {
  const at = 90 * DAY + 7 * HOUR;
  const disk = new Map([["ciudad.money", JSON.stringify({ v: 1, balance: 0, robbed: [[3, at, 500, 500]] })]]);
  const { m, writes } = setup({ disk });
  await m.load();
  m.rob(who(4));
  await m.save(true);
  assert.deepEqual(JSON.parse(writes[0]).robbed.map((r) => r[0]), [3, 4]);
});

test("carries around the first and the last week", () => {
  const { m } = setup();
  assert.deepEqual([6, 7, 22, 23].map((day) => m.carries(who(3), day)), [29500, 23500, 76500, 13500]);
});

test("a real person from whoIs", (t) => {
  const people = Array.from({ length: 600 }, (_, id) => whoIs({ id, look: id % LOOKS.length, home: ZONES[0] }));
  if (people[0].job.kind === undefined) return t.skip("whoIs gives no job.kind yet");
  const { m } = setup();
  const range = { study: [0.3 * 0.8, 0.3 * 1.3], retired: [0.8 * 0.8, 0.8 * 1.3], home: [0.8, 1.3], work: [0.8, 1.3], seeking: [0.8 / 3, 1.3 / 3] };
  const base = [1500000, 2000000, 3000000, 5500000, 9000000, 18000000][ZONES[0].stratum - 1];
  for (const p of people) {
    const [low, high] = range[p.job.kind] ?? assert.fail(`unknown kind ${p.job.kind}`);
    assert.ok(m.salary(p) >= base * low - 5000 && m.salary(p) <= base * high + 5000, p.job.kind);
  }
  for (const kind of ["study", "retired", "work", "seeking"]) assert.ok(people.some((p) => p.job.kind === kind), kind);
});

test("a repair: paid from home, not taken from them: what they carry and their meals stay", async () => {
  const { m, t, writes } = setup(), p = who(3, 4), before = m.savings(p), carried = m.has(p);
  m.bill(p, 90000);
  assert.equal(before - m.savings(p), 90000);
  assert.deepEqual([m.has(p), m.robbed(3)], [carried, null]);
  assert.equal(m.missed(p, { at: t.ms + 1000, price: 1000 }), false);
  const n = m.rob(p); // robbed later that day: both count, and only the robbery empties them
  assert.deepEqual([m.robbed(3).amount, m.has(p), before - m.savings(p)], [n, 0, 90000 + n]);
  m.bill(p, 60000); // and dented again after it
  assert.deepEqual([m.robbed(3).amount, before - m.savings(p)], [n, 150000 + n]);
  assert.equal(m.wallet.balance, 20000 + n, "the repair is not Kino's money");
  await m.save(true); await m.load(); await m.save(true);
  const again = setup({ disk: new Map([["ciudad.money", writes.at(-1)]]) });
  await again.m.load();
  assert.equal(before - again.m.savings(p), 150000 + n);
  t.ms += 31 * DAY;
  assert.equal(m.savings(p), setup({ at: t.ms }).m.savings(p), "next month it is over");
});

test("give and giveBack: never more than he carries, nothing to the drowned, kept after loading", async () => {
  const disk = new Map(), t = { ms: 9 * HOUR }, storage = { get: async (k) => disk.get(k) ?? null, set: async (k, v) => { disk.set(k, v); } };
  const make = (dead = () => false) => createMoney({ storage, now: () => t.ms, start: 50000, drowned: dead });
  const m = make((id) => id === 2);
  await m.load();
  const a = who(1), b = who(2), officer = who(3), before = m.savings(officer);
  assert.equal(m.give(3, 60000), false);
  assert.equal(m.give(3, 20000), true);
  await m.save(true);
  const again = make();
  await again.load();
  assert.equal(again.savings(officer), before + 20000);
  assert.equal(again.wallet.balance, 30000);
  const mine = m.rob(a);
  m.rob(b);
  assert.deepEqual(m.giveBack(), [{ id: 1, amount: mine }]); // nothing to the drowned
  const again1 = m.rob(a);
  m.wallet.pay(m.wallet.balance - 100, "x");
  assert.deepEqual(m.giveBack(), [{ id: 1, amount: Math.min(100, again1) }]);
  assert.equal(m.wallet.balance, 0);
});

test("the bank: what is saved is not taken by a catch, a bribe or giving back; kept across a reload, and an older game reads as none saved", async () => {
  const disk = { "ciudad.money": JSON.stringify({ v: 1, balance: 30500, robbed: [] }) }, storage = { get: async (k) => disk[k] ?? null, set: async (k, v) => { disk[k] = v; } };
  const make = () => createMoney({ storage, now: () => 12 * 60000, start: 20000 });
  const a = make();
  assert.equal(a.wallet.deposit(1000), false, "not before it is read");
  await a.load();
  assert.deepEqual([a.wallet.balance, a.wallet.savings], [30500, 0]);
  assert.deepEqual([a.wallet.deposit(31000), a.wallet.deposit(0), a.wallet.deposit(2.5), a.wallet.withdraw(1000)], [false, false, false, false]);
  assert.equal(a.wallet.deposit(30000), true);
  a.wallet.lose(1);
  assert.equal(a.give(1, 1000), false);
  a.giveBack();
  assert.deepEqual([a.wallet.balance, a.wallet.savings], [0, 30000]);
  await a.save(true);
  assert.equal(JSON.parse(disk["ciudad.money"]).savings, 30000);
  const b = make();
  await b.load();
  assert.deepEqual([b.wallet.balance, b.wallet.savings], [0, 30000]);
  assert.equal(b.wallet.withdraw(15000), true);
  assert.deepEqual([b.wallet.balance, b.wallet.savings], [15000, 15000]);
});
