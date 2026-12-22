import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND, POSE, cityKinds, createCitizens } from "../game/citizens.mjs";
import { createBrawls } from "../game/brawls.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";

const { NONE, PUNCH, HURT, DOWN, STANCE } = POSE;
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": KIND.SOLID, ".": KIND.ROAD, w: KIND.WALK, X: KIND.CROSS, "~": KIND.WATER })[ch]);
const PLAZA = Array(24).fill("w".repeat(24));
const NOWHERE = { x: -9000, y: -9000, w: 0, h: 0 };
const copy = (e) => ({ ...e });

// Real citizens, Kino's fight and the brawls, updated as main.js does. The first two people stand at a and b.
function world({ rows = PLAZA, max = 2, seed = 1, dt = 10, angry = () => true, nerveOf = () => "brave", a = [400, 208], b = [434, 208], perSector = 2 } = {}) {
  const cols = rows[0].length, kinds = grid(rows), area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  const citizens = createCitizens({ cols, rows: rows.length, kinds, max, perSector, seed });
  citizens.fill(area);
  const w = { citizens, kinds, cols, area, seen: area, ms: 0, log: [], asked: 0, kino: { x: -5000, y: -5000, vx: 0, vy: 0, running: false, alive: true, dir: 0 } };
  w.brawls = createBrawls({ citizens, isAngry: (id) => { w.asked++; return angry(id); }, nerveOf, seed });
  w.fight = createFight({ citizens, seed, hitKino: () => true });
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
  w.start();
  assert.deepEqual([p.pose, q.pose, p.dir, q.dir], [STANCE, STANCE, 2, 6], "on guard, face to face");
  let guard = 0, pose = STANCE;
  w.until(() => { if (p.pose === STANCE && q.pose === STANCE && !w.log.length) guard = w.ms - w.t0; return p.pose === PUNCH || q.pose === PUNCH; });
  assert.ok(guard >= 550 && guard <= 610, `on guard for ${guard} ms`);
  const seen = new Set(), punches = [];
  let last = null;
  w.until(() => {
    seen.add(p.pose).add(q.pose);
    const who = p.pose === PUNCH ? p : q.pose === PUNCH ? q : null;
    assert.ok(p.pose !== PUNCH || q.pose !== PUNCH, "both hit at once");
    if (who && who !== last) { punches.push([who.id, w.ms]); }
    if (who) last = who;
    return w.of("end").length > 0;
  });
  assert.deepEqual([...seen].sort(), [PUNCH, HURT, DOWN, STANCE].sort());
  for (let i = 1; i < punches.length; i++) {
    const gap = punches[i][1] - punches[i - 1][1];
    assert.ok(gap >= 690 && gap <= 1110 && punches[i][0] !== punches[i - 1][0], `blow ${i} by ${punches[i]} after ${gap} ms`);
  }
  const length = w.ms - w.t0, [end] = w.of("end"), winner = w.byId(end.winner), loser = w.byId(end.loser);
  assert.ok(length >= 5000 && length <= 12000, `${length} ms`);
  assert.notEqual(winner, loser);
  assert.deepEqual([loser.pose, winner.pose, citizens.held(loser), citizens.held(winner)], [DOWN, PUNCH, true, true]);
  assert.deepEqual(w.log.slice(-3).map((e) => e.type), ["blow", "down", "end"]);
  assert.equal(w.log.at(-3).on, loser.id);
  // The winner stands a moment and walks off; the loser lies 6 s and leaves.
  const fell = w.ms;
  w.run(100);
  assert.deepEqual([winner.pose, citizens.held(winner)], [NONE, true]);
  w.until(() => !citizens.held(winner));
  assert.ok(w.ms - fell >= 1000 && w.ms - fell <= 2000, `${w.ms - fell} ms on their feet`);
  assert.equal(loser.pose, DOWN);
  const { x, y } = loser;
  w.until(() => loser.pose !== DOWN);
  assert.ok(Math.abs(w.ms - fell - 6000) <= 10, `${w.ms - fell} ms down`);
  assert.equal(w.brawls.active, false);
  w.free();
  w.run(2500);
  assert.ok(Math.hypot(loser.x - x, loser.y - y) > 100, "has not left");
  assert.equal(w.of("end").length, 1);
});

test("blows land, are stopped or miss, and say where, which way and on whom", () => {
  let swings = 0;
  const all = [];
  for (let seed = 1; seed <= 30; seed++) {
    const w = world({ seed }), { p, q } = w;
    w.start();
    let was = false;
    w.until(() => { const now = p.pose === PUNCH || q.pose === PUNCH; if (now && !was) swings++; was = now; return w.of("end").length; });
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

test("they come within a blow of each other without leaving their own cells", () => {
  for (const dt of [10, 100]) for (const [a, b] of [[[388, 208], [427, 208]], [[414, 208], [418, 208]], [[400, 190], [400, 228]], [[405, 214], [430, 240]]]) {
    const w = world({ a, b, dt }), { p, q } = w, cells = () => [p, q].flatMap((o) => [Math.floor(o.x / 32), Math.floor(o.y / 32)]), before = cells();
    w.start();
    w.until(() => { assert.deepEqual(cells(), before); return w.of("end").length; });
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    assert.ok(d > 24 && d <= 34, `${d} apart from ${a} and ${b}`); // 34 is as far as Kino's fist goes
  }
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
  const { p } = world();
  none({ angry: (id) => id === p.id });
  none({ b: [441, 208] });
  none({ a: [402, 208], b: [410, 208] }); // one of them in the other's cell
  none({}, (w) => w.citizens.hold(w.q));
  none({}, (w) => w.citizens.flee(w.q, 0, 0, 3000));
  none({}, (w) => { w.seen = { x: 0, y: 0, w: 420, h: 768 }; });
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
  const pair = () => [w.p, w.q, ...others].filter((p) => p.by && p.pose !== DOWN).map((p) => p.id).sort().join();
  w.run(400000, () => {
    // Everybody waits where they are, two by two, unless somebody has them.
    [[w.p, 400, 208], [w.q, 434, 208], [others[0], 400, 400], [others[1], 434, 400]].forEach(([p, x, y]) => { if (!w.citizens.held(p)) w.stand(p, x, y); });
    const { active } = w.brawls, held = [w.p, w.q, ...others].filter((p) => w.citizens.held(p)).length;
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
});

// Who wins between person i and person j of a crowd, by the ids alone.
function duel(seed, nerves, dt = 50, swap = false) {
  const w = world({ seed, dt, nerveOf: (id) => nerves(id, w), a: swap ? [434, 208] : [400, 208], b: swap ? [400, 208] : [434, 208] });
  w.start();
  w.until(() => w.of("end").length);
  const [{ winner, loser }] = w.of("end");
  return { winner, loser, first: winner === w.p.id, length: w.ms - w.t0 };
}

test("the brave beat the shy about 65 times in 100; between equals it is even", () => {
  const share = (nerves) => { let n = 0; for (let seed = 1; seed <= 1500; seed++) if (duel(seed, nerves, 100).first) n++; return n / 1500; };
  const first = (yes, no) => (id, w) => id === w.p.id ? yes : no;
  const near = (got, want) => assert.ok(Math.abs(got - want) < 0.04, `${got}, not ${want}`);
  near(share(first("brave", "shy")), 0.65);
  near(share(first("shy", "stubborn")), 0.35);
  near(share(first("shy", "shy")), 0.5);
  near(share(first("brave", "stubborn")), 0.5);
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
    assert.deepEqual([citizens.held(q), q.pose, p.pose], [false, NONE, HURT]);
    w.run(300);
    if (limitOf(p.id, seed) === 100) { assert.equal(citizens.held(p), false); assert.ok(p.scared > 0); fled++; } else { assert.equal(fight.foe, p); fought++; }
    kino.x = kino.y = -5000;
    w.run(20000);
    w.free();
    assert.equal(w.of("end").length, 1);
  }
  assert.ok(fought > 10 && fled > 10);
});

test("whoever stands when the other is knocked down by somebody else has won", () => {
  for (const side of ["p", "q"]) {
    const w = world(), down = w[side], up = w.other(down);
    w.start();
    w.run(1500);
    w.citizens.hold(down); down.pose = DOWN; // what fight.mjs does with a car
    w.run(10);
    assert.deepEqual([w.log.at(-1).type, w.log.at(-1).winner, w.log.at(-1).loser], ["end", up.id, down.id]);
    assert.deepEqual([w.brawls.active, w.citizens.held(up), w.citizens.held(down), down.pose], [false, false, true, DOWN], "not ours to pick up");
  }
  const w = world();
  w.start();
  for (const p of [w.p, w.q]) { w.citizens.hold(p); p.pose = DOWN; }
  w.run(10);
  assert.deepEqual([w.log.at(-1).winner, w.log.at(-1).loser, w.brawls.active], [-1, -1, false], "both down: nobody");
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
  // After the fall each is on their own.
  for (const side of ["winner", "loser"]) {
    const w = world();
    w.start();
    w.until(() => w.of("end").length);
    const [end] = w.of("end"), p = w.byId(end[side]), other = w.other(p);
    w.brawls.stop(p);
    assert.deepEqual([w.citizens.held(p), w.citizens.held(other)], [false, true]);
    w.brawls.stop(null);
    w.run(6100);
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
      for (let i = 0; i < w.fight.count; i++) if (w.fight.events[i].type === "bump") bumped++;
      out.push([p, q].map((o) => o.by ? [o.pose, o.dir, o.x, o.y] : "free").join());
    });
    kino.x = kino.y = -5000;
    w.run(5000);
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
  assert.ok(bumped > 40, `only ${bumped} bumps`);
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
