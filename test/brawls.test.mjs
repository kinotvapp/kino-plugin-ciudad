import test from "node:test";
import assert from "node:assert/strict";
import { KIND, OUT_MS, POSE, createCitizens } from "../game/citizens.mjs";
import { createBrawls } from "../game/brawls.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { placed } from "../game/stance.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const { NONE, PUNCH, HURT, DOWN, GUARD, KICK } = POSE;
const hitting = (p) => p.pose === PUNCH || p.pose === KICK;
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": KIND.SOLID, ".": KIND.ROAD, w: KIND.WALK, X: KIND.CROSS, "~": KIND.WATER })[ch]);
const PLAZA = Array(24).fill("w".repeat(24));
const NOWHERE = { x: -9000, y: -9000, w: 0, h: 0 };
const copy = (e) => ({ ...e });

// Real citizens, Kino's fight and the brawls, updated as main.js does. The first two people stand at a and b.
function world({ rows = PLAZA, max = 2, seed = 1, dt = 10, angry = () => true, kin, nerveOf = () => "brave", a = [400, 208], b = [434, 208], perSector = 2, kicks } = {}) {
  const cols = rows[0].length, kinds = grid(rows), area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  const citizens = createCitizens({ cols, rows: rows.length, kinds, max, perSector, seed });
  citizens.fill(area);
  const w = { citizens, kinds, cols, area, seen: area, ms: 0, log: [], told: [], asked: 0, kino: { x: -5000, y: -5000, vx: 0, vy: 0, running: false, alive: true, dir: 0 } };
  w.brawls = createBrawls({ citizens, isAngry: (id) => { w.asked++; return angry(id); }, kin, nerveOf, seed, kicks, tell: (what, p, by) => w.told.push([what, p.id, by]) });
  w.fight = createFight({ citizens, seed, kicks, hitKino: () => true, tell: (what, p, by = "kino") => w.told.push([what, p.id, by]) });
  w.p = citizens.at(0); w.q = citizens.at(1);
  w.stand = (p, x, y, ms = 5000) => { citizens.hold(p); p.x = x; p.y = y; citizens.release(p); p.wait = ms; };
  w.stand(w.p, ...a); w.stand(w.q, ...b);
  w.run = (ms, each = () => {}) => {
    for (const end = w.ms + ms; w.ms < end;) {
      w.ms += dt;
      citizens.update(dt, w.kino, w.area, NOWHERE);
      w.fight.update(dt, w.kino);
      w.brawls.update(dt, w.kino, w.seen);
      for (let i = 0; i < w.brawls.count; i++) w.log.push({ ...copy(w.brawls.events[i]), ms: w.ms });
      if (each() === false) return;
    }
  };
  w.until = (when, most = 40000) => { w.run(most, () => !when()); assert.ok(when(), "never happened"); };
  w.start = () => { w.until(() => w.brawls.active, 300); w.t0 = w.ms; };
  w.of = (type) => w.log.filter((e) => e.type === type);
  w.free = () => { for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); assert.deepEqual([citizens.held(p), p.pose, p.by], [false, NONE, null], `${p.id} is still held`); } };
  w.other = (p) => p === w.p ? w.q : w.p;
  w.byId = (id) => w.p.id === id ? w.p : w.q;
  return w;
}

test("two angry people: they square up, trade blows, one falls and one stays on their feet", () => {
  const w = world(), { p, q, citizens } = w;
  assert.equal(w.brawls.against(p.id), -1);
  w.start();
  assert.deepEqual([w.brawls.against(p.id), w.brawls.against(q.id), w.brawls.against(-1)], [q.id, p.id, -1]);
  assert.deepEqual([p.pose, q.pose, p.dir, q.dir], [GUARD, GUARD, 2, 6], "on guard, face to face");
  let guard = 0, pose = GUARD;
  w.until(() => { if (p.pose === GUARD && q.pose === GUARD && !w.log.length) guard = w.ms - w.t0; return hitting(p) || hitting(q); });
  assert.ok(guard >= 550 && guard <= 610, `on guard for ${guard} ms`);
  const seen = new Set(), punches = [];
  let last = null;
  w.until(() => {
    seen.add(p.pose).add(q.pose);
    const who = hitting(p) ? p : hitting(q) ? q : null;
    assert.ok(!hitting(p) || !hitting(q), "both hit at once");
    if (who && who !== last) { punches.push([who.id, w.ms]); }
    if (who) last = who;
    return w.of("end").length > 0;
  });
  assert.deepEqual([...seen].sort(), [PUNCH, KICK, HURT, DOWN, GUARD].sort());
  for (let i = 1; i < punches.length; i++) {
    const gap = punches[i][1] - punches[i - 1][1];
    assert.ok(gap >= 690 && gap <= 1110 && punches[i][0] !== punches[i - 1][0], `blow ${i} by ${punches[i]} after ${gap} ms`);
  }
  const length = w.ms - w.t0, [end] = w.of("end"), winner = w.byId(end.winner), loser = w.byId(end.loser);
  assert.ok(length >= 5000 && length <= 12000, `${length} ms`);
  assert.notEqual(winner, loser);
  assert.deepEqual([loser.pose, winner.pose, citizens.held(loser), citizens.held(winner)], [DOWN, hitting(winner) ? winner.pose : PUNCH, true, true]);
  assert.deepEqual(w.log.slice(-3).map((e) => e.type), ["blow", "down", "end"]);
  assert.equal(w.log.at(-3).on, loser.id);
  assert.deepEqual(w.told, [["hit", loser.id, winner.id], ["lost_to_kino", loser.id, winner.id], ["beat_kino", winner.id, loser.id]]);
  // The winner stands a moment and walks off; the loser is out as after any other fight.
  const fell = w.ms;
  w.run(100);
  assert.deepEqual([winner.pose, citizens.held(winner)], [NONE, true]);
  w.until(() => !citizens.held(winner));
  assert.ok(w.ms - fell >= 1000 && w.ms - fell <= 2000, `${w.ms - fell} ms on their feet`);
  assert.deepEqual([loser.pose, loser.by, loser.energy, winner.energy, w.brawls.active], [DOWN, "out", 0, 100, false]);
  assert.deepEqual([w.brawls.against(loser.id), w.brawls.against(winner.id)], [-1, -1]);
  w.until(() => loser.pose !== DOWN);
  assert.ok(Math.abs(w.ms - fell - OUT_MS) <= 10, `${w.ms - fell} ms down`);
  w.run(1000);
  w.free();
  assert.equal(w.of("end").length, 1);
});

test("blows land, are stopped or miss, and say where, which way and on whom", () => {
  let swings = 0;
  const all = [];
  for (let seed = 1; seed <= 30; seed++) {
    const w = world({ seed }), { p, q } = w;
    w.start();
    let was = false;
    w.until(() => { const now = hitting(p) || hitting(q); if (now && !was) swings++; was = now; return w.of("end").length; });
    for (const e of w.log) {
      if (e.type === "end") { assert.equal(e.on, -1); continue; }
      const on = w.byId(e.on), from = w.other(on), d = Math.hypot(on.x - from.x, on.y - from.y);
      assert.ok(Math.hypot(e.x - on.x, e.y - on.y) < 8 && Math.abs(e.dx - (on.x - from.x) / d) < 0.05 && Math.abs(e.dy - (on.y - from.y) / d) < 0.05, JSON.stringify(e));
      assert.deepEqual([e.winner, e.loser], [-1, -1]);
    }
    all.push(...w.log);
  }
  const n = (type) => all.filter((e) => e.type === type).length, missed = swings - n("blow") - n("guard");
  assert.ok(n("blow") > swings * 0.4 && n("guard") > swings * 0.15 && missed > swings * 0.1, `${n("blow")} landed, ${n("guard")} stopped, ${missed} missed of ${swings}`);
  assert.deepEqual([n("down"), n("end")], [30, 30]);
});

test("they get side by side without leaving their own cells, and face each other", () => {
  // Beside (both ways round and across a cell's edge), one above the other, corner to corner.
  const layouts = [[[388, 208], [427, 208]], [[427, 208], [388, 208]], [[414, 208], [418, 208]], [[400, 188], [400, 220]], [[405, 214], [430, 240]], [[430, 214], [405, 240]]];
  for (const dt of [10, 100]) for (const [a, b] of layouts) {
    const w = world({ a, b, dt }), { p, q } = w, cells = () => [p, q].flatMap((o) => [Math.floor(o.x / 32), Math.floor(o.y / 32)]), before = cells();
    w.start();
    w.until(() => { assert.deepEqual(cells(), before); return w.ms - w.t0 >= 600 - dt; });
    assert.ok(placed(p.x - q.x, p.y - q.y), `${p.x - q.x}, ${p.y - q.y} from ${a} and ${b}, steps of ${dt}`);
    assert.deepEqual([p.dir, q.dir], p.x < q.x ? [2, 6] : [6, 2]);
    w.until(() => { assert.deepEqual(cells(), before); return w.of("end").length; });
    assert.ok(placed(p.x - q.x, p.y - q.y));
  }
});

test("a blow throws the striker 1.8 forward and the one hit 2.7 back; on guard, neither", () => {
  const w = world(), { p, q } = w;
  w.start();
  assert.deepEqual([p.jab, q.jab], [0, 0]);
  let most = 0, least = 0;
  w.until(() => {
    for (const o of [p, q]) {
      if (o.pose === PUNCH) most = Math.max(most, o.jab); else if (o.pose === KICK) assert.ok(o.jab >= 0 && o.jab <= 7.21, `${o.jab}`); else if (o.pose === HURT) least = Math.min(least, o.jab); else assert.equal(o.jab, 0, `pose ${o.pose}`);
      if (o.pose === HURT) assert.ok(o.jab <= 0 && o.jab >= -3);
    }
    return w.of("end").length;
  });
  assert.equal(most, 1.8);
  assert.ok(least < -2.5, `${least}`);
  w.run(3000);
  assert.deepEqual([p.jab, q.jab], [0, 0]);
});

test("who does not fight: the calm, the far, the held, the scared, whoever the camera does not see", () => {
  const none = (opts, before = () => {}) => {
    const w = world(opts);
    before(w);
    w.run(1500, () => { w.stand(w.p, ...(opts.a ?? [400, 208])); w.stand(w.q, ...(opts.b ?? [434, 208])); before(w); assert.equal(w.brawls.active, false); });
    assert.equal(w.log.length, 0);
    w.brawls.update(0, w.kino, w.seen);
  };
  world().start(); // control
  none({ angry: () => false });
  none({ b: [441, 208] });
  none({ a: [402, 208], b: [410, 208] }); // one of them in the other's cell
  none({}, (w) => w.citizens.hold(w.q));
  none({}, (w) => w.citizens.flee(w.q, 0, 0, 3000));
  none({}, (w) => { w.seen = { x: 0, y: 0, w: 420, h: 768 }; });
  none({}, (w) => { w.seen = { x: 420, y: 0, w: 348, h: 768 }; });
});

test("one who is angry fights whoever they bump into, unless that one is shy; nobody does when both are calm", () => {
  // Whether they fight, `d` apart, each angry or not and with their nerve.
  const fights = (d, angryP, angryQ, nerveP = "brave", nerveQ = "brave") => {
    const at = [[416 - d / 2, 208], [416 + d / 2, 208]];
    const w = world({ a: at[0], b: at[1], angry: (id) => (id === w.p.id ? angryP : angryQ), nerveOf: (id) => (id === w.p.id ? nerveP : nerveQ) });
    w.run(1500, () => { if (w.brawls.active) return false; w.stand(w.p, ...at[0]); w.stand(w.q, ...at[1]); });
    if (w.brawls.active) { w.until(() => w.of("end").length); assert.notEqual(w.of("end")[0].winner, -1); }
    return w.brawls.active || w.of("end").length > 0;
  };
  for (const nerve of ["brave", "stubborn"]) assert.deepEqual([fights(18, true, false, "brave", nerve), fights(18, false, true, nerve, "brave")], [true, true]);
  assert.deepEqual([fights(18, true, false, "brave", "shy"), fights(18, false, true, "shy", "brave")], [false, false], "with somebody shy");
  assert.deepEqual([fights(38, true, false), fights(38, false, true), fights(42, true, false), fights(42, false, true)], [true, true, false, false], "side by side, and no further");
  assert.deepEqual([fights(18, false, false), fights(4, false, false)], [false, false], "calm");
  // The shy who are angry fight with who is angry too.
  assert.deepEqual([fights(38, true, true), fights(38, true, true, "shy", "shy"), fights(18, true, true, "shy", "shy")], [true, true, true]);
});

test("two who are married to each other never fight, however angry", () => {
  const w = world({ kin: (a, b) => [w.p.id, w.q.id].includes(a) && [w.p.id, w.q.id].includes(b) });
  w.run(1500, () => { w.stand(w.p, 400, 208); w.stand(w.q, 434, 208); assert.equal(w.brawls.active, false); });
});

test("not who has hardly any energy, nor who has just come round", () => {
  for (const [energy, dazed, yes] of [[30, 0, true], [29, 0, false], [100, 500, false]]) {
    const w = world();
    w.run(1500, () => { if (w.brawls.active) return false; w.stand(w.p, 400, 208); w.stand(w.q, 434, 208); w.q.energy = energy; w.q.dazed = dazed; });
    assert.equal(w.brawls.active, yes, `${energy} ${dazed}`);
  }
});

test("only where people may stop: never on the road, a crosswalk, a jetty, a bridge or near the water", () => {
  const at = (row, ch, n = 1) => PLAZA.map((r, i) => i >= row && i < row + n ? ch.repeat(24) : r);
  const jetty = PLAZA.map((r, i) => i === 6 ? r : i > 2 && i < 10 ? "~".repeat(24) : r), alley = jetty.map((r) => r.replaceAll("~", "#"));
  const fights = (rows) => {
    const w = world({ rows });
    w.run(1500, () => { if (w.brawls.active) return false; w.stand(w.p, 400, 208); w.stand(w.q, 434, 208); });
    return w.brawls.active;
  };
  assert.deepEqual([at(6, "."), at(6, "X"), jetty, alley, at(7, "~"), at(8, "~")].map(fights), Array(6).fill(false));
  assert.deepEqual([PLAZA, at(7, "."), at(9, "~")].map(fights), [true, true, true]);
});

test("one brawl at a time, one every 30 s, and the same two not again for 2 game hours", () => {
  const w = world({ max: 4, perSector: 4 }), others = [w.citizens.at(2), w.citizens.at(3)], begun = [];
  let was = false, last = "";
  const pair = () => [w.p, w.q, ...others].filter((p) => p.by === "brawl").map((p) => p.id).sort().join();
  w.run(400000, () => {
    // Everybody waits where they are, two by two, unless somebody has them.
    [[w.p, 400, 208], [w.q, 434, 208], [others[0], 400, 400], [others[1], 434, 400]].forEach(([p, x, y]) => { if (!w.citizens.held(p)) w.stand(p, x, y); });
    const { active } = w.brawls, held = [w.p, w.q, ...others].filter((p) => p.by === "brawl").length;
    assert.ok(held <= 2, `${held} held`);
    if (active && !was) { last = pair(); begun.push([w.ms, last]); }
    if (!active && was) begun.at(-1).push(w.ms);
    was = active;
  });
  assert.ok(begun.length >= 5, JSON.stringify(begun));
  for (let i = 1; i < begun.length; i++) assert.ok(begun[i][0] - begun[i - 1][0] >= 30000, "too soon");
  assert.ok(begun[1][0] - begun[0][0] < 31000, "the other two wait too long");
  for (const id of new Set(begun.map((b) => b[1]))) {
    const mine = begun.filter((b) => b[1] === id);
    assert.ok(mine.length > 1);
    for (let i = 1; i < mine.length; i++) assert.ok(mine[i][0] - mine[i - 1][2] >= 119900 && mine[i][0] - mine[i - 1][2] < 160000, `again after ${mine[i][0] - mine[i - 1][2]}`);
  }
  // Nor when they are found the other way round.
  const v = world();
  v.start();
  v.until(() => !v.brawls.active);
  [v.p.id, v.q.id] = [v.q.id, v.p.id];
  v.run(119000, () => { v.stand(v.p, 400, 208); v.stand(v.q, 434, 208); assert.equal(v.brawls.active, false); });
});

// One brawl to its end; ids: whom to take the two for.
function duel(seed, nerves, dt = 50, swap = false, ids = null) {
  const w = world({ seed, dt, nerveOf: (id) => nerves(id, w), a: swap ? [434, 208] : [400, 208], b: swap ? [400, 208] : [434, 208] });
  if (ids) [w.p.id, w.q.id] = ids;
  w.start();
  w.until(() => w.of("end").length);
  const [{ winner, loser }] = w.of("end");
  return { winner, loser, first: winner === w.p.id, length: w.ms - w.t0 };
}

test("the brave beat the shy about 65 times in 100; between equals it is even", () => {
  // In the game the seed is always 1 and the people change.
  const ids = (n) => [n % 2 ? n * 3 : n * 7 + 1, n % 2 ? n * 5 + 2 : n * 2];
  const share = (nerves) => { let n = 0; for (let i = 1; i <= 1500; i++) if (duel(1, nerves, 100, false, ids(i)).first) n++; return n / 1500; };
  const first = (yes, no) => (id, w) => id === w.p.id ? yes : no;
  const near = (got, want) => assert.ok(Math.abs(got - want) < 0.04, `${got}, not ${want}`);
  near(share(first("brave", "shy")), 0.65);
  near(share(first("shy", "stubborn")), 0.35);
  near(share(first("shy", "shy")), 0.5);
  near(share(first("brave", "stubborn")), 0.5);
});

test("the same two do not always end alike", () => {
  const w = world(), won = new Set();
  w.run(1500000, () => { for (const [p, x] of [[w.p, 400], [w.q, 434]]) if (!w.citizens.held(p)) w.stand(p, x, 208); });
  const ends = w.of("end");
  for (const e of ends) won.add(e.winner);
  assert.ok(ends.length >= 9 && won.size === 2, `${ends.length} times, always ${[...won]}`);
});

test("the outcome does not depend on the step, nor on who stands where", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const nerves = (id) => (id & 4 ? "brave" : "shy"), one = duel(seed, nerves, 10);
    for (const dt of [16.67, 33, 100]) {
      const it = duel(seed, nerves, dt);
      assert.deepEqual([it.winner, it.loser], [one.winner, one.loser], `seed ${seed}, steps of ${dt}`);
      assert.ok(Math.abs(it.length - one.length) <= dt + 10, `${it.length} ms, not ${one.length}`);
    }
    assert.equal(duel(seed, nerves, 16.67, true).winner, one.winner, "seen from the other side");
    assert.equal(duel(1, nerves, 100, false, [seed * 5, seed]).winner, duel(1, nerves, 100, false, [seed, seed * 5]).winner, "whoever is found first");
  }
});

test("Kino hits one of the two: he has them, the other walks off and nobody has won", () => {
  let fought = 0, fled = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const w = world({ seed }), { p, q, kino, citizens, fight } = w;
    w.start();
    w.run(seed * 80);
    kino.x = p.x - 20; kino.y = p.y;
    fight.punch();
    w.until(() => !w.brawls.active, 200); // a blow never stops at their guard: it is not against him
    assert.deepEqual(w.log.at(-1).type, "end");
    assert.deepEqual([w.log.at(-1).winner, w.log.at(-1).loser], [-1, -1]);
    assert.deepEqual([citizens.held(q), q.pose, p.pose, q.dir], [false, NONE, HURT, 2], "q walks away from p");
    w.run(300);
    if (limitOf(p.id, seed) === 100) { assert.equal(citizens.held(p), false); assert.ok(p.scared > 0); fled++; } else { assert.equal(fight.foe, p); fought++; }
    kino.x = kino.y = -5000;
    w.run(45000);
    w.free();
    assert.equal(w.of("end").length, 1);
    assert.ok(w.told.length && w.told.every((t) => t[1] === p.id && t[2] === "kino"), JSON.stringify(w.told));
  }
  assert.ok(fought > 10 && fled > 10);
});

test("once one has fallen, whatever happens to one of them is nothing to the other", () => {
  for (const side of ["winner", "loser"]) for (const way of ["hit", "recycled"]) {
    if (side === "loser" && way === "hit") continue; // nobody hits who is down
    const w = world(), { citizens } = w;
    w.start();
    w.until(() => w.of("end").length);
    const [end] = w.of("end"), p = w.byId(end[side]), o = w.other(p), fell = w.ms;
    w.run(300);
    if (way === "hit") { w.kino.x = p.x + (p.x > o.x ? 20 : -20); w.kino.y = p.y; w.fight.punch(); w.until(() => p.pose === HURT, 200); w.run(100); assert.equal(p.pose, HURT); }
    else { p.x = -500; w.run(10); citizens.fill(w.area); assert.equal(p.by, null); w.run(500, () => assert.equal(p.pose, NONE, "somebody new, in the pose of who was here")); }
    w.run(fell + 5900 - w.ms, () => { if (side === "winner") assert.deepEqual([o.pose, o.by], [DOWN, "out"]); });
    w.kino.x = w.kino.y = -5000;
    w.run(45000);
    w.free();
    assert.equal(w.of("end").length, 1);
  }
});

test("whoever stands when the other is knocked down by somebody else has won", () => {
  for (const side of ["p", "q"]) {
    const w = world(), down = w[side], up = w.other(down);
    w.start();
    w.run(1500);
    w.citizens.knockOut(down); // what fight.mjs does with a car
    w.run(10);
    assert.deepEqual([w.log.at(-1).type, w.log.at(-1).winner, w.log.at(-1).loser], ["end", up.id, down.id]);
    assert.deepEqual([w.brawls.active, w.citizens.held(up), down.by, down.pose], [false, false, "out", DOWN], "not ours to pick up");
    assert.deepEqual(w.told.map((t) => t[0]), ["hit", "lost_to_kino", "beat_kino"]);
  }
  const w = world();
  w.start();
  for (const p of [w.p, w.q]) w.citizens.knockOut(p);
  w.run(10);
  assert.deepEqual([w.log.at(-1).winner, w.log.at(-1).loser, w.brawls.active], [-1, -1, false], "both down: nobody");
  assert.deepEqual(w.told, []);
});

test("recycled, in the water or taken with stop: over at once for both, at any moment", () => {
  const ways = {
    recycled: (w, p) => { p.x = -500; },
    water: (w, p) => { w.kinds[Math.floor(p.y / 32) * w.cols + Math.floor(p.x / 32) + (p === w.p ? -1 : 1)] = KIND.WATER; w.citizens.move(p, p === w.p ? -32 : 32, 0); },
    stop: (w, p) => { w.brawls.stop(p); assert.equal(w.citizens.held(p), false); },
  };
  for (const [name, way] of Object.entries(ways)) for (const at of [10, 700, 3300, 5000]) for (const side of ["p", "q"]) {
    const w = world(), p = w[side], other = w.other(p), id = p.id;
    w.start();
    w.run(at);
    const { x, y } = other;
    way(w, p);
    w.run(10);
    assert.equal(w.brawls.active, false, `${name} after ${at}`);
    assert.deepEqual([w.citizens.held(other), other.pose, Math.hypot(other.x - x, other.y - y) < 3], [false, NONE, true]);
    if (name === "stop") assert.equal(w.of("end").length, 0, "whoever stops it knows"); else assert.deepEqual([w.of("end").length, w.log.at(-1).winner], [1, -1]);
    w.run(20000, () => { if (name === "recycled" && p.id === id) assert.equal(p.by, null); });
    w.free();
  }
  // Stopped in the very update it began, the two are still kept apart.
  const s = world();
  s.start();
  s.brawls.stop(s.p);
  s.run(119000, () => { s.stand(s.p, 400, 208); s.stand(s.q, 434, 208); assert.equal(s.brawls.active, false); });
  // After the fall each is on their own.
  for (const side of ["winner", "loser"]) {
    const w = world();
    w.start();
    w.until(() => w.of("end").length);
    const [end] = w.of("end"), p = w.byId(end[side]), other = w.other(p);
    w.brawls.stop(p);
    assert.deepEqual([w.brawls.active, w.citizens.held(other)], [side === "loser", true]);
    w.brawls.stop(null);
    w.run(OUT_MS + 1000);
    assert.deepEqual([w.brawls.active, w.of("end").length], [false, 1]);
    w.free();
  }
});

test("Kino walking into them changes nothing", () => {
  const story = (bumps, seed) => {
    const w = world({ seed }), { p, q, kino } = w, out = [];
    let bumped = 0;
    w.start();
    w.run(20000, () => {
      if (!w.brawls.active) return false;
      const on = w.ms % 1400 < 700 ? p : q;
      if (bumps) { kino.x = on.x + 10 * Math.cos(w.ms / 900); kino.y = on.y + 10 * Math.sin(w.ms / 900); kino.vx = (on.x - kino.x) * 4; kino.vy = (on.y - kino.y) * 4; }
      if (Math.hypot(kino.x - on.x, kino.y - on.y) < 14) bumped++;
      assert.equal(w.fight.count, 0, "he is told to have bumped into them");
      out.push([p, q].map((o) => o.by ? [o.pose, o.dir, o.x, o.y] : "free").join());
    });
    kino.x = kino.y = -5000;
    w.run(45000);
    w.free();
    return { out, bumped, log: w.log };
  };
  let bumped = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const quiet = story(false, seed), pushed = story(true, seed);
    assert.deepEqual(pushed.out, quiet.out);
    assert.deepEqual(pushed.log, quiet.log);
    bumped += pushed.bumped;
  }
  assert.ok(bumped > 40, `only ${bumped} steps on them`);
});

test("some of those who are near stop to look; nobody walks into them", () => {
  let facing = 0, passing = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const w = world({ max: 16, seed, perSector: 4, angry: (id) => id === w.p.id || id === w.q.id });
    w.start();
    w.until(() => {
      for (let i = 0; i < w.citizens.count; i++) {
        const o = w.citizens.at(i), d = Math.hypot(o.x - 417, o.y - 208);
        if (o === w.p || o === w.q) continue;
        assert.ok(!w.citizens.held(o) && [w.p, w.q].every((f) => Math.floor(f.x / 32) !== Math.floor(o.x / 32) || Math.floor(f.y / 32) !== Math.floor(o.y / 32)), "in their cell");
        if (d > 80) continue;
        if (o.wait > 0 && Math.abs(Math.atan2(208 - o.y, 417 - o.x) - Math.atan2([1, 1, 0, -1, -1, -1, 0, 1][o.dir], [0, 1, 1, 1, 0, -1, -1, -1][o.dir])) % 6 < 0.5) facing++; else passing++;
      }
      return w.of("end").length;
    });
  }
  assert.ok(facing > 2000 && passing > 500, `${facing} steps looking, ${passing} passing`);
});

test("nobody angry, nothing done: hardly a question, no events, no new records", () => {
  const w = world({ max: 64, perSector: 4, angry: () => false });
  w.run(60000, () => assert.equal(w.brawls.count, 0));
  assert.ok(w.asked < 60 * 40, `${w.asked} questions in a minute`);
  const alone = world({ b: [600, 600], max: 2 });
  alone.run(1000);
  assert.equal(alone.asked, 0, "asked about people with nobody near");
  // The records of the events are used again.
  const v = world(), { events } = v.brawls, records = new Set();
  v.start();
  v.until(() => { for (let i = 0; i < v.brawls.count; i++) records.add(events[i]); return !v.brawls.active; });
  assert.ok(records.size <= 3 && v.brawls.events === events, `${records.size} records`);
});

// Everybody angry on `kinds`, for `ms`, while Kino walks into them and, with `trouble`, at random moments he hits one, a car knocks one
// down, all are recycled, one falls in the water, somebody else wants one or he is switched off. The rules are checked at every step.
function soak({ kinds, cols, rows, seed, dt, ms, trouble = true, spots = null }) {
  const citizens = createCitizens({ cols, rows, kinds, seed, perSector: 4, max: 40, mayCross: () => true });
  const nerveOf = (id) => ({ 100: "shy", 30: "brave", 0: "stubborn" })[limitOf(id, seed)];
  let angry = true, rnd = seed * 7919 + dt | 1, t = 0, wander = 0, brawl = null, was = false;
  const rand = (n) => { rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5; return (rnd >>> 0) % n; };
  const brawls = createBrawls({ citizens, isAngry: () => angry, nerveOf, seed }), fight = createFight({ citizens, seed, hitKino: () => true, angry: () => angry });
  const kino = { x: cols * 16, y: rows * 16, vx: 0, vy: 0, running: false, alive: true, dir: 0 }, camera = { x: kino.x, y: kino.y };
  const rect = (w, h) => ({ x: camera.x - w / 2, y: camera.y - h / 2, w, h });
  const cellOf = (p) => Math.floor(p.y / 32) * cols + Math.floor(p.x / 32), long = new Map();
  const n = { brawls: 0, whole: 0, cut: 0, stopped: 0, bumps: 0, blows: 0, knocks: 0, water: 0, recycled: 0, off: 0, shortest: Infinity, longest: 0, mostHeld: 0, boldVsShy: 0, boldWon: 0, places: [] };
  const mine = () => { const out = []; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).by === "brawl") out.push(citizens.at(i)); return out; };
  const step = () => {
    t += dt;
    citizens.update(dt, kino, rect(1556, 841), rect(975, 439));
    fight.update(dt, kino);
    for (let i = 0; i < fight.count; i++) { const { type } = fight.events[i]; if (type === "bump") n.bumps++; else if (type === "punch" || type === "kick") n.blows++; else if (type === "down" && was) brawl.knocked = "by Kino"; }
    brawls.update(dt, kino, rect(1071, 535));
    const ours = mine();
    assert.ok(ours.length <= 2 && (brawls.active || !ours.length), "somebody left behind");
    if (brawls.active && !was) {
      assert.equal(ours.length, 2);
      brawl = { pair: ours, ids: ours.map((p) => p.id), cells: ours.map(cellOf), began: t, touched: false, ends: 0 };
      n.brawls++; n.places.push([ours[0].x, ours[0].y], [ours[1].x, ours[1].y]);
    }
    for (const p of ours) assert.ok(kinds[cellOf(p)] === KIND.WALK && brawl.cells[brawl.pair.indexOf(p)] === cellOf(p), "out of their cell");
    assert.ok(ours.every((p) => p.pose !== DOWN), "down, and still fighting");
    for (let i = 0; i < brawls.count; i++) {
      const e = brawls.events[i];
      if (e.type !== "end") continue;
      brawl.ends++;
      if (e.winner < 0) { assert.ok(brawl.touched && e.loser < 0 && !ours.length, "nobody won and nobody interfered"); n.cut++; continue; }
      const up = brawl.pair[brawl.ids.indexOf(e.winner)], down = brawl.pair[brawl.ids.indexOf(e.loser)];
      assert.ok(up !== down && up.pose !== DOWN && down.pose === DOWN, `${e.winner} beat ${e.loser}`);
      if (brawl.knocked) { n.knocks++; continue; }
      n.whole++;
      n.shortest = Math.min(n.shortest, t - brawl.began); n.longest = Math.max(n.longest, t - brawl.began);
      if ((nerveOf(e.winner) === "shy") !== (nerveOf(e.loser) === "shy")) { n.boldVsShy++; if (nerveOf(e.loser) === "shy") n.boldWon++; }
    }
    if (was && !brawls.active) assert.equal(brawl.ends, brawl.stopped ? 0 : 1, "ends");
    was = brawls.active;
    // Nobody is held for longer than a brawl lasts, down and all, but Kino's own foe.
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i), held = citizens.held(p) && p !== fight.foe ? (long.get(p) ?? 0) + dt : 0;
      long.set(p, held); n.mostHeld = Math.max(n.mostHeld, held);
    }
  };
  citizens.fill(rect(1556, 841));
  while (t < ms) {
    if ((wander -= dt) <= 0) {
      wander = 40000;
      if (spots) { const [x, y] = spots[rand(spots.length)]; camera.x = kino.x = x; camera.y = kino.y = y; kino.vx = kino.vy = 0; citizens.update(dt, kino, rect(1556, 841), NOWHERE); citizens.fill(rect(1556, 841)); if (brawl) brawl.touched = true; }
    }
    const ours = mine(), p = ours[rand(ours.length)];
    if (p) {
      // Kino wanders through the two of them.
      const a = t / 700; kino.vx = 60 * Math.cos(a); kino.vy = 60 * Math.sin(a);
      kino.x = p.x - kino.vx / 6; kino.y = p.y - kino.vy / 6;
      if (trouble && rand(Math.round(9000 / dt)) === 0) {
        const way = rand(6);
        brawl.touched = true;
        if (way === 0) { kino.vx = kino.vy = 0; fight.punch(); }
        else if (way === 1) { brawl.knocked = p; citizens.knockOut(p); }
        else if (way === 2) { citizens.update(dt, kino, NOWHERE, NOWHERE); citizens.fill(rect(1556, 841)); n.recycled++; }
        else if (way === 3) { const i = cellOf(p), k = kinds[i]; kinds[i] = KIND.WATER; citizens.move(p, 0.01, 0); kinds[i] = k; n.water++; }
        else if (way === 4) { brawls.stop(p); brawl.stopped = brawl.ends === 0; was = brawls.active; n.stopped++; }
        else { fight.punch(); step(); kino.alive = false; fight.reset(); step(); kino.alive = true; n.off++; }
      }
    } else { kino.vx = kino.vy = 0; kino.x = camera.x; kino.y = camera.y; }
    step();
  }
  angry = false; kino.x = kino.y = -9000; kino.vx = kino.vy = 0;
  for (let k = 0; k < 50000; k += dt) step();
  for (let i = 0; i < citizens.count; i++) assert.deepEqual([citizens.held(citizens.at(i)), citizens.at(i).pose, citizens.at(i).by], [false, NONE, null]);
  return n;
}

// Blocks of houses, sidewalks two cells wide, streets with crosswalks, a park and a pond with a jetty.
const TOWN = Array.from({ length: 48 }, (_, r) => Array.from({ length: 48 }, (_, c) => {
  const x = c % 16, y = r % 16;
  if (x > 12 || y > 12) return (x > 12 && y > 12) ? "." : (x > 12 && y === 5) || (y > 12 && x === 5) ? "X" : ".";
  if (c > 16 && c < 32 && r > 16 && r < 32) return x > 3 && x < 10 && y > 3 && y < 10 && !(x === 6 && y < 8) ? "~" : "w";
  return x > 1 && x < 11 && y > 1 && y < 11 ? "#" : "w";
}).join(""));

test("hours of brawls with everything in the way: one winner and one loser or a clean end, and nobody stays held", () => {
  let whole = 0, brawls = 0;
  for (const [seed, dt] of [[1, 16.67], [2, 100], [3, 33]]) {
    const n = soak({ kinds: grid(TOWN), cols: 48, rows: 48, seed, dt, ms: 40 * 60000 });
    assert.ok(n.brawls > 60 && n.whole > 15 && [n.cut, n.knocks, n.stopped, n.bumps, n.blows, n.water, n.recycled, n.off].every((v) => v > 0), JSON.stringify({ ...n, places: 0 }));
    assert.ok(n.shortest >= 5000 && n.longest <= 12000 && n.mostHeld < 43000, JSON.stringify({ ...n, places: 0 }));
    whole += n.whole; brawls += n.brawls;
  }
  assert.ok(whole < brawls * 0.9, "hardly any was interrupted");
});

test("in the real city, wherever people may stop, and far enough from the lake", async () => {
  const map = await loadMap(), kinds = walkKindsOf(map);
  const { cols, rows } = map, id = (c, r) => map.tileAt("ground", c, r)?.id;
  // One place in every 200 where people walk, all over the map, and more of them by the water.
  const walks = [...kinds.keys()].filter((i) => kinds[i] === KIND.WALK), centre = (i) => [i % cols * 32 + 16, Math.floor(i / cols) * 32 + 16];
  const shore = walks.filter((i) => [-3, 3, -3 * cols, 3 * cols].some((d) => kinds[i + d] === KIND.WATER));
  const spots = [...walks.filter((_, k) => k % 200 === 0), ...shore.filter((_, k) => k % 5 === 0)].map(centre);
  const n = soak({ kinds, cols, rows, seed: 1, dt: 33, ms: 60 * 60000, spots });
  assert.ok(n.whole > 30 && n.shortest >= 5000 && n.longest <= 12000 && n.mostHeld < 43000, JSON.stringify({ ...n, places: 0 }));
  const water = [...kinds.keys()].filter((i) => kinds[i] === KIND.WATER).map((i) => ({ x: i % cols * 32, y: Math.floor(i / cols) * 32 }));
  for (const [x, y] of n.places) {
    assert.ok([1, 2, 5].includes(id(Math.floor(x / 32), Math.floor(y / 32))), `on ground ${id(Math.floor(x / 32), Math.floor(y / 32))}`);
    for (const q of water) assert.ok(Math.hypot(Math.max(q.x - x, 0, x - q.x - 32), Math.max(q.y - y, 0, y - q.y - 32)) >= 40, `by the water at ${x},${y}`);
  }
});

test("officers are left out of brawls", () => {
  const w = world();
  const brawls = createBrawls({ citizens: w.citizens, isAngry: () => true, nerveOf: () => "brave", seed: 1, untouchable: (id) => id === w.p.id });
  for (let t = 0; t < 2000; t += 10) brawls.update(10, w.kino, w.seen);
  assert.equal(brawls.active, false);
});

test("who is hit has not recoiled at the contact", () => {
  const w = world({ dt: 10 }), { p, q } = w;
  w.start();
  w.until(() => w.of("blow").length);
  const on = w.byId(w.of("blow")[0].on);
  assert.equal(on.pose, HURT);
  assert.ok(on.jab <= 0 && on.jab > -0.6, `${on.jab}`); // told within 10 ms of the contact
  w.run(60);
  assert.ok(on.jab < -2.5, `${on.jab}`);
});

test("the third blow of each is a kick, and nothing else changes: the same blows, events and times", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const run = (kicks) => {
      const w = world({ seed, kicks }), { p, q } = w, blows = [];
      let was = null;
      w.start();
      w.until(() => { const who = hitting(p) ? p : hitting(q) ? q : null; if (who && who !== was) blows.push([who.id, who.pose, w.ms]); was = who; return w.of("end").length; });
      return { blows, log: w.log, officer: p.id };
    };
    const kicked = run(() => true), plain = run(() => false), thrown = {};
    for (const [id, pose] of kicked.blows) assert.equal(pose, (thrown[id] = (thrown[id] ?? 0) + 1) % 3 === 0 ? KICK : PUNCH, `${seed}: ${thrown[id]} of ${id}`);
    assert.ok(kicked.blows.some((b) => b[1] === KICK) && plain.blows.every((b) => b[1] === PUNCH));
    const when = (r) => r.blows.map(([id, , ms]) => [id, ms]);
    assert.deepEqual(when(kicked), when(plain));
    assert.deepEqual(kicked.log, plain.log);
    // an officer or a paramedic only punches, and whoever they fight still kicks
    const half = run((id) => id !== kicked.officer);
    assert.ok(half.blows.every(([id, pose]) => id !== kicked.officer || pose === PUNCH) && half.blows.some((b) => b[1] === KICK), `${seed}`);
  }
});
