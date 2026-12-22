import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { createFight, limitOf } from "../game/fight.mjs";
import { createHealth } from "../game/health.mjs";

const { NONE, GUARD, PUNCH, HURT, DOWN, KICK } = POSE;
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": KIND.SOLID, ".": KIND.ROAD, w: KIND.WALK, X: KIND.CROSS })[ch]);
const PLAZA = Array(24).fill("w".repeat(24));
const NOWHERE = { x: -100, y: -100, w: 0, h: 0 };
const MEEK = 100, FIGHTER = 30, STUBBORN = 0; // what limitOf gives: the energy at which they have had enough

// Real citizens on a grid and a fight, in steps of 10 ms so every time in the rules is exact. `limit`: the character of the first person.
function world({ rows = PLAZA, max = 1, limit = FIGHTER, hitKino = () => true } = {}) {
  const cols = rows[0].length, kinds = grid(rows), area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  const citizens = createCitizens({ cols, rows: rows.length, kinds, max });
  citizens.fill(area);
  const people = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)), p = people[0];
  let seed = 1;
  while (limitOf(p.id, seed) !== limit) seed++;
  const w = { citizens, people, p, area, kinds, cols, ms: 0, log: [], hits: [], kino: { x: 400, y: 400, vx: 0, vy: 0, running: false, alive: true } };
  w.fight = createFight({ citizens, seed, hitKino: (damage) => { w.hits.push([w.ms, damage]); return hitKino(w); } });
  w.run = (ms, each = () => {}) => {
    for (const end = w.ms + ms; w.ms < end;) {
      w.ms += 10;
      citizens.update(10, w.kino, area, NOWHERE);
      w.fight.update(10, w.kino);
      for (let i = 0; i < w.fight.count; i++) w.log.push({ ...w.fight.events[i], ms: w.ms });
      each();
    }
  };
  // Takes somebody to a point, relative to Kino, and leaves them held there: they do not wander off before the test starts.
  w.put = (dx, dy, q = p) => {
    citizens.hold(q);
    for (let i = 0; i < 100; i++) citizens.move(q, w.kino.x + dx - q.x, w.kino.y + dy - q.y);
    assert.ok(Math.hypot(q.x - w.kino.x - dx, q.y - w.kino.y - dy) < 1e-9);
  };
  w.types = () => w.log.map((e) => e.type);
  w.walk = (vx, vy = 0, running = false) => { w.kino.vx = vx; w.kino.vy = vy; w.kino.running = running; };
  w.dist = (q = p) => Math.hypot(q.x - w.kino.x, q.y - w.kino.y);
  // A punch that lands; ends with the person hurt, 80 ms after it began.
  w.land = () => { w.fight.punch(); w.run(90); assert.equal(p.pose, HURT); };
  // A fight with one blow already given and the foe back on guard.
  w.brawl = () => { w.put(26, 0); w.land(); w.run(800); assert.equal(w.fight.foe, p); assert.equal(p.pose, GUARD); w.log.length = w.hits.length = 0; };
  return w;
}

test("walking into somebody: they stand 2 s looking at him, then walk on", () => {
  const w = world(), { p, citizens, kino } = w;
  w.put(0, 13);
  citizens.release(p);
  w.walk(0, 60);
  const { x, y } = p;
  w.run(10);
  assert.deepEqual(w.types(), ["bump"]);
  const [e] = w.log, d = Math.hypot(kino.x - x, kino.y - y);
  assert.ok(Math.hypot(e.x - x, e.y - y) < 1 && Math.abs(e.dx - (kino.x - p.x) / w.dist()) < 1e-9 && e.dy < -0.95, `from the person to Kino, ${d} apart`);
  assert.deepEqual([citizens.held(p), p.pose, p.dir], [true, NONE, 4]);
  const at = [p.x, p.y];
  // He walks round them: they turn to look.
  w.walk(0);
  kino.x = p.x + 60; kino.y = p.y;
  w.run(1980, () => assert.deepEqual([p.x, p.y, p.phase], [...at, 0]));
  assert.deepEqual([citizens.held(p), p.dir], [true, 2]);
  w.run(20);
  assert.equal(citizens.held(p), false);
  w.run(6000);
  assert.notDeepEqual([p.x, p.y], at);
  assert.equal(w.log.length, 1, "bumped again");
});

test("no bump unless he walks into them", () => {
  const bumped = (dx, dy, set = () => {}) => {
    const w = world();
    w.put(dx, dy);
    w.walk(60);
    set(w);
    w.run(10);
    return w.types().includes("bump");
  };
  assert.equal(bumped(13.9, 0), true);
  assert.equal(bumped(3, 13), true);
  assert.equal(bumped(14.2, 0), false, "too far");
  assert.equal(bumped(-10, 0), false, "behind him");
  assert.equal(bumped(-3, 13), false, "behind him, to one side");
  assert.equal(bumped(10, 0, (w) => w.walk(0)), false, "standing");
  assert.equal(bumped(10, 0, (w) => w.walk(120, 0, true)), false, "running");
  assert.equal(bumped(10, 0, (w) => { w.kino.alive = false; }), false, "switched off");
  assert.equal(bumped(10, 0, (w) => w.fight.punch()), false, "punching");
});

test("the same person is not bumped again until 3 s after being let go; somebody else is", () => {
  const w = world({ max: 2 }), { p, citizens } = w, [, q] = w.people;
  w.put(300, 0, q);
  w.put(10, 0);
  w.walk(60);
  w.run(2010);
  assert.equal(citizens.held(p), false);
  w.put(10, 0); // back in his way, held by the test
  w.run(2980);
  assert.deepEqual(w.types(), ["bump"]);
  w.run(30);
  assert.deepEqual(w.types(), ["bump", "bump"]);
  assert.ok(w.log[1].ms - w.log[0].ms >= 5000);
  // One still staring, or behind him, does not hide the one further on.
  w.put(12, 5, q);
  w.run(10);
  assert.equal(w.log.length, 3);
  assert.ok(Math.hypot(w.log[2].x - q.x, w.log[2].y - q.y) < 1e-9);
});

test("no bumps during a fight", () => {
  const w = world({ max: 2 }), [, q] = w.people;
  w.brawl();
  w.put(10, 0, q);
  w.walk(60);
  w.run(100);
  assert.deepEqual(w.types(), []);
});

test("a punch: 220 ms standing still, lands at 80 ms, 14 energy, hurt 300 ms, 8 units back", () => {
  const w = world(), { p, fight, kino } = w;
  w.put(18, 18);
  assert.deepEqual([fight.busy, fight.pose, fight.dir, fight.foe, fight.energy], [false, NONE, -1, null, 0]);
  const d = w.dist();
  fight.punch();
  w.run(80);
  assert.deepEqual([fight.busy, fight.pose, fight.dir, p.pose, w.dist()], [true, PUNCH, 1, NONE, d]);
  w.run(10);
  assert.deepEqual(w.types(), ["swing", "punch"]);
  assert.equal(w.log[1].ms - w.log[0].ms, 80);
  assert.ok(Math.abs(w.log[1].dx - Math.SQRT1_2) < 1e-9 && Math.abs(w.log[1].dy - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(w.dist() - d - 8) < 1e-9, "pushed " + (w.dist() - d));
  assert.deepEqual([p.pose, p.dir, p.energy, fight.foe, fight.energy], [HURT, 5, 86, p, 0.86]);
  w.run(130);
  assert.deepEqual([fight.busy, fight.pose], [true, PUNCH]);
  w.run(10);
  assert.equal(fight.busy, false);
  w.run(150);
  assert.equal(p.pose, HURT);
  w.run(10);
  assert.equal(p.pose, GUARD);
});

test("nobody within 34 units: a swing and nothing else", () => {
  for (const [far, hit] of [[33.9, true], [34.1, false]]) {
    const w = world(), { p, fight } = w;
    w.put(-far, 0);
    fight.punch();
    w.run(20);
    assert.deepEqual([fight.pose, fight.dir], [PUNCH, hit ? 6 : -1]);
    w.run(500);
    assert.deepEqual(w.types(), hit ? ["swing", "punch"] : ["swing"]);
    assert.equal(p.energy, hit ? 86 : 100);
  }
});

test("he hits the nearest, but the foe first", () => {
  const w = world({ max: 3 }), { p, fight } = w, [, q, r] = w.people;
  w.put(0, 200, p); w.put(20, 0, q); w.put(0, 24, r);
  fight.punch();
  w.run(200);
  assert.deepEqual([p.energy, q.energy, r.energy], [100, 86, 100]);
  const v = world({ max: 2 }), [, s] = v.people;
  v.put(200, 0, s);
  v.brawl();
  v.put(0, 10, s);
  v.fight.punch();
  v.run(200);
  assert.deepEqual([v.p.energy, s.energy], [72, 100]);
});

test("the third punch in a row is a kick: 320 ms, lands at 140 ms, 26 energy, 16 units back", () => {
  const w = world({ limit: STUBBORN }), { p, fight } = w;
  const blow = () => {
    w.put(20, 0);
    p.energy = 100;
    const from = w.ms;
    fight.punch();
    w.run(10);
    const pose = fight.pose;
    while (fight.busy) w.run(10);
    return [pose, w.log.at(-1).type, w.log.at(-1).ms - from - 10, w.ms - from - 10, 100 - p.energy, Math.round(w.dist() - 20)];
  };
  const PUNCHED = [PUNCH, "punch", 80, 220, 14, 8], KICKED = [KICK, "kick", 140, 320, 26, 16];
  assert.deepEqual([blow(), blow(), blow(), blow(), blow(), blow()], [PUNCHED, PUNCHED, KICKED, PUNCHED, PUNCHED, KICKED]);
});

test("a kick needs each punch within 700 ms of the one before", () => {
  const third = (gap1, gap2) => {
    const { fight, run } = world();
    fight.punch(); run(gap1); fight.punch(); run(gap2); fight.punch(); run(10);
    return fight.pose;
  };
  assert.equal(third(700, 700), KICK);
  assert.equal(third(710, 300), PUNCH);
  assert.equal(third(300, 710), PUNCH);
});

test("a punch asked for while busy is remembered 200 ms", () => {
  const started = (after) => {
    const w = world();
    w.fight.punch();
    w.run(10 + after); // it began 10 ms in and lasts 220
    w.fight.punch();
    w.run(400);
    return w.log.map((e) => e.ms);
  };
  assert.deepEqual(started(20), [10, 230]);
  assert.deepEqual(started(200), [10, 230]);
  assert.deepEqual(started(10), [10], "asked 210 ms before he was free");
  assert.deepEqual(started(0), [10]);
});

test("somebody gone before the blow lands is not hit, nor whoever takes their place", () => {
  for (const swap of [false, true]) {
    const w = world(), { p, citizens, fight } = w;
    w.put(20, 0);
    fight.punch();
    w.run(40);
    citizens.update(10, w.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
    assert.equal(citizens.count, 0);
    if (swap) {
      // Another person in the same object, at the same place.
      citizens.fill(w.area);
      assert.equal(citizens.at(0), p);
      p.id += 1000;
      w.put(20, 0);
    } else p.x = w.kino.x + 20;
    w.run(300);
    assert.deepEqual(w.types(), ["swing"]);
    assert.deepEqual([fight.foe, p.pose, p.energy], [null, NONE, 100]);
  }
});

test("Kino taken away before his blow lands hits nobody", () => {
  const w = world(), { p, fight } = w;
  w.put(20, 0);
  fight.punch();
  w.run(40);
  w.kino.x -= 60;
  w.run(300);
  assert.deepEqual([w.types(), p.energy], [["swing"], 100]);
});

test("half run at the first blow, for 4 s", () => {
  const w = world({ limit: MEEK }), { p, citizens, fight } = w;
  w.put(20, 0);
  w.land();
  assert.equal(fight.foe, null);
  w.run(290);
  assert.deepEqual([citizens.held(p), p.pose], [true, HURT]);
  w.run(10);
  assert.deepEqual([citizens.held(p), p.pose], [false, NONE]);
  const d = w.dist();
  w.run(1000);
  assert.ok(w.dist() - d > 110, "ran " + (w.dist() - d));
  assert.ok(p.scared > 2900 && p.scared <= 3000, p.scared + " ms left");
});

test("the fighters go on until 30 energy or less, then run 4 s", () => {
  const w = world({ limit: FIGHTER, hitKino: () => false }), { p, citizens, fight } = w, energies = [];
  for (let i = 0; i < 20 && (i === 0 || fight.foe); i++) {
    w.put(20, 0);
    w.land();
    energies.push(p.energy);
    if (p.energy > 30) assert.equal(fight.foe, p);
    w.run(710); // too slow for a kick
  }
  assert.deepEqual(energies, [86, 72, 58, 44, 30]);
  assert.equal(citizens.held(p), false);
  assert.ok(p.scared > 3500, "not running");
  assert.ok(!w.types().includes("down"));
});

test("the stubborn go on to 0, lie 3.5 s out of reach, then run 2.5 s", () => {
  const w = world({ limit: STUBBORN }), { p, citizens, fight } = w;
  for (let i = 0; i < 20 && p.energy > 0; i++) {
    w.put(20, 0);
    fight.punch();
    w.run(90);
    if (p.energy > 0) w.run(710);
  }
  assert.deepEqual([p.pose, fight.foe, fight.energy], [DOWN, p, 0]);
  assert.deepEqual(w.types().slice(-2), ["punch", "down"]);
  assert.equal(w.types().filter((t) => t === "down").length, 1);
  const at = [p.x, p.y], n = w.log.length;
  w.run(710);
  fight.punch();
  w.run(2780, () => assert.deepEqual([p.x, p.y, p.pose], [...at, DOWN]));
  assert.deepEqual(w.log.slice(n).map((e) => e.type), ["swing"]);
  w.run(10);
  assert.deepEqual([p.pose, citizens.held(p), fight.foe], [NONE, false, null]);
  assert.ok(p.scared > 2400 && p.scared <= 2500, p.scared + " ms");
});

test("a foe lying down does not take the blows meant for somebody else", () => {
  const w = world({ max: 2, limit: STUBBORN }), { p, fight } = w, [, q] = w.people;
  w.put(200, 0, q);
  p.energy = 20;
  w.brawl();
  w.put(20, 0);
  w.fight.punch(); w.run(100);
  assert.deepEqual([p.pose, fight.foe], [DOWN, p]);
  w.put(0, 30, q);
  w.run(200);
  fight.punch();
  w.run(90);
  assert.deepEqual([q.pose, q.energy, fight.dir], [HURT, 86, 0]);
});

test("characters: about 50, 35 and 15 %, always the same for the same person", () => {
  for (const seed of [1, 2, 3]) {
    const n = { [MEEK]: 0, [FIGHTER]: 0, [STUBBORN]: 0 };
    for (let id = 0; id < 600; id++) { n[limitOf(id, seed)]++; assert.equal(limitOf(id, seed), limitOf(id, seed)); }
    assert.ok(Math.abs(n[MEEK] - 300) < 40 && Math.abs(n[FIGHTER] - 210) < 40 && Math.abs(n[STUBBORN] - 90) < 30, JSON.stringify(n));
  }
  assert.ok(Array.from({ length: 50 }, (_, id) => limitOf(id, 1) === limitOf(id, 2)).includes(false), "the seed changes nothing");
});

test("only one foe: anybody else who is hit runs", () => {
  const w = world({ max: 12, limit: STUBBORN }), { p, citizens, fight } = w;
  const others = w.people.slice(1);
  others.forEach((q, i) => w.put(-200 + i * 10, 300, q));
  w.brawl();
  let fighters = 0;
  for (const q of others) {
    if (limitOf(q.id, 1) !== MEEK) fighters++;
    w.put(60, 0); // the foe out of reach
    w.put(0, 20, q);
    fight.punch();
    w.run(90);
    assert.deepEqual([q.pose, q.energy, fight.foe], [HURT, 86, p]);
    w.run(300);
    assert.deepEqual([citizens.held(q), q.pose, q.scared > 3500, fight.foe], [false, NONE, true, p]);
    w.run(400);
  }
  assert.ok(fighters > 2, "nobody who would have fought");
});

test("the foe comes at 70 units/s up to 24 and stays on guard facing him", () => {
  const w = world(), { p, kino } = w;
  w.brawl();
  assert.ok(Math.abs(w.dist() - 24) < 1e-6, "at " + w.dist());
  kino.y -= 36;
  const d = w.dist();
  w.run(100);
  assert.ok(Math.abs(d - w.dist() - 7) < 1e-6, "came " + (d - w.dist()));
  assert.deepEqual([p.pose, p.dir], [GUARD, 5]);
  w.run(400);
  assert.ok(Math.abs(w.dist() - 24) < 1e-6);
  kino.x = p.x + 10; kino.y = p.y;
  const x = p.x;
  w.run(100);
  assert.deepEqual([p.x, p.dir], [x, 2], "too near is not a reason to step back");
});

test("the foe hits every 900 to 1500 ms, landing at 120 ms for 8", () => {
  const w = world(), { p, fight, kino } = w, starts = [];
  w.brawl();
  let was = GUARD, ended = 0;
  w.run(60000, () => {
    if (p.pose === PUNCH && was !== PUNCH) starts.push(w.ms);
    if (p.pose !== PUNCH && was === PUNCH) { ended++; assert.equal(w.ms - starts.at(-1), 260); }
    was = p.pose;
  });
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  assert.ok(gaps.length > 35 && ended > 35);
  assert.ok(Math.min(...gaps) >= 900 && Math.max(...gaps) <= 1510, `${Math.min(...gaps)} to ${Math.max(...gaps)}`);
  assert.ok(Math.min(...gaps) < 1000 && Math.max(...gaps) > 1400, "hardly random");
  assert.deepEqual(w.hits.slice(0, starts.length - 1), starts.slice(0, -1).map((t) => [t + 120, 8]));
  const hurts = w.log.filter((e) => e.type === "hurt");
  assert.equal(hurts.length, w.hits.length);
  assert.deepEqual([hurts[0].x, hurts[0].y], [kino.x, kino.y]);
  assert.ok(Math.abs(hurts[0].dx + 1) < 1e-9 && Math.abs(hurts[0].dy) < 1e-9, "from the foe to Kino");
  assert.equal(fight.foe, p);
});

test("a blow that lands hurts Kino 250 ms; blocked or out of 34 units it does nothing", () => {
  const upTo = (w, pose) => { for (let i = 0; i < 300 && w.p.pose !== pose; i++) w.run(10); assert.equal(w.p.pose, pose); };
  const w = world(), { fight } = w;
  w.brawl();
  upTo(w, PUNCH);
  w.run(110);
  assert.deepEqual([fight.pose, fight.busy, w.hits.length], [GUARD, false, 0]);
  w.run(10);
  assert.deepEqual([fight.pose, fight.busy, fight.dir, w.hits.length], [HURT, true, 2, 1]);
  w.run(240);
  assert.deepEqual([fight.pose, fight.busy], [HURT, true]);
  w.run(10);
  assert.deepEqual([fight.pose, fight.busy], [GUARD, false]);
  // Kino gets away in time.
  upTo(w, PUNCH);
  w.kino.x -= 11;
  w.run(200);
  assert.equal(w.hits.length, 1);
  // His health says no (still blinking from the last blow).
  const v = world({ hitKino: () => false });
  v.brawl();
  upTo(v, PUNCH);
  v.run(120);
  assert.deepEqual([v.hits.length, v.fight.pose, v.log.length], [1, GUARD, 0]);
});

test("hitting the foe cancels their blow; being hit cancels his", () => {
  const w = world({ limit: STUBBORN }), { p, fight } = w;
  w.brawl();
  for (let i = 0; i < 300 && p.pose !== PUNCH; i++) w.run(10);
  fight.punch();
  w.run(400);
  assert.deepEqual(w.hits, []);
  assert.deepEqual(w.types(), ["swing", "punch"]);
  w.log.length = 0;
  for (let i = 0; i < 300 && p.pose !== PUNCH; i++) w.run(10);
  w.run(80);
  fight.punch(); // 80 ms to land, theirs lands in 40
  w.run(300);
  assert.equal(w.hits.length, 1);
  assert.deepEqual(w.types(), ["swing", "hurt"]);
});

test("the foe strikes only from 30 units or less", () => {
  // A wall keeps them 32 apart.
  const rows = [...Array(24)].map((_, r) => r === 12 ? "#".repeat(24) : "w".repeat(24));
  const w = world({ rows }), { p, citizens } = w;
  w.kino.y = 370;
  w.brawl();
  w.kino.y = 383; w.kino.x = p.x;
  citizens.hold(p); p.pose = GUARD;
  p.y = 416.5; // the other side
  w.run(2500, () => assert.notEqual(p.pose, PUNCH));
  assert.equal(w.fight.foe, p);
});

test("beyond 64 units the foe follows for 160 units in all, then gives up", () => {
  const w = world(), { p, citizens, fight, kino } = w;
  w.brawl();
  const follow = (ahead, ms) => { const { x } = p; kino.x = x + ahead; w.run(ms, () => { if (fight.foe) kino.x = p.x + ahead; }); return Math.abs(p.x - x); };
  assert.ok(follow(-63, 4500) > 300, "63 ahead is no reason to give up, however long");
  assert.equal(fight.foe, p);
  assert.ok(Math.abs(follow(100, 1000) - 70) < 1e-6);
  // Back within reach for a while: what they have followed still counts.
  follow(40, 100);
  assert.ok(Math.abs(follow(100, 1270) - 89) < 1);
  assert.equal(fight.foe, p, "gave up too soon");
  w.run(20);
  assert.deepEqual([fight.foe, citizens.held(p), p.pose, p.scared > 0], [null, false, NONE, false], "let go, not scared");
  // The next fight starts with all their patience.
  kino.x = p.x - 26; kino.y = p.y;
  w.brawl();
  follow(100, 1500);
  assert.equal(fight.foe, p);
});

test("a foe with something in between gives up after 3 s, near or far", () => {
  for (const gap of [45, 100]) {
    const rows = [...Array(24)].map((_, r) => r === 12 ? "#".repeat(24) : "w".repeat(24));
    const w = world({ rows }), { p, citizens, fight, kino } = w;
    kino.y = 340;
    w.brawl();
    kino.x = p.x; kino.y = 383;
    p.y = kino.y + gap;
    w.run(2900);
    assert.equal(fight.foe, p, "gave up at once");
    w.run(900); // a gap of 100 leaves some way to walk first
    assert.deepEqual([fight.foe, citizens.held(p), p.pose], [null, false, NONE], `${gap} units`);
    assert.ok(p.y >= 416);
  }
});

test("Kino's pose: on guard facing the foe while he stands, nothing while he walks", () => {
  const w = world(), { fight, kino } = w;
  w.brawl();
  w.run(10);
  assert.deepEqual([fight.pose, fight.dir], [GUARD, 2]);
  w.walk(0, 60);
  w.run(10);
  assert.deepEqual([fight.pose, fight.dir], [NONE, -1]);
  w.walk(0);
  kino.x += 60;
  w.run(10);
  assert.deepEqual([fight.pose, fight.dir], [GUARD, 6]);
});

test("switched off, the foe is let go and everything starts over", () => {
  // His health calls reset() itself, in the middle of the blow, or only reports it later.
  for (const inside of [true, false]) {
    const w = world({ hitKino: (v) => { if (inside) v.fight.reset(); v.kino.alive = false; return true; } }), { p, citizens, fight, kino } = w;
    w.brawl();
    for (let i = 0; i < 300 && !w.hits.length; i++) w.run(10);
    assert.deepEqual(w.types(), ["hurt"]);
    fight.punch();
    w.run(10);
    assert.deepEqual([fight.foe, fight.energy, fight.pose, fight.dir, fight.busy, citizens.held(p), p.pose], [null, 0, NONE, -1, false, false, NONE]);
    kino.alive = true;
    w.run(500);
    assert.deepEqual(w.types(), ["hurt"], "an old punch");
  }
});

test("somebody down when Kino is switched off stays down their time", () => {
  const w = world({ limit: STUBBORN }), { p, citizens, fight } = w;
  p.energy = 20;
  w.put(20, 0);
  fight.punch(); w.run(250); w.put(20, 0); fight.punch(); w.run(100);
  assert.equal(p.pose, DOWN);
  w.kino.alive = false;
  w.run(3300);
  assert.deepEqual([p.pose, fight.foe], [DOWN, null]);
  w.run(300);
  assert.deepEqual([p.pose, citizens.held(p)], [NONE, false]);
});

test("let go while hurt, they are not bumped for 3 s either", () => {
  const w = world(), { p, kino } = w;
  w.put(12, 0);
  w.land();
  kino.alive = false;
  w.run(10);
  kino.alive = true;
  w.log.length = 0;
  w.put(12, 0);
  w.walk(60);
  w.run(2900);
  assert.deepEqual(w.types(), []);
  w.run(200);
  assert.deepEqual(w.types(), ["bump"]);
});

test("a foe who is recycled is no foe, and the next person in their place is a stranger", () => {
  const w = world(), { p, citizens, fight } = w;
  w.brawl();
  // Kino is taken far away; in the same update the object goes to somebody else.
  citizens.update(10, w.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
  citizens.fill(w.area);
  assert.equal(citizens.at(0), p);
  p.id += 1000;
  w.put(20, 0);
  fight.update(10, w.kino);
  assert.deepEqual([fight.foe, fight.energy, fight.pose], [null, 0, NONE]);
  assert.deepEqual([p.pose, p.energy], [NONE, 100]);
  // Nor does it matter that the last one, or they themselves before they left, had just been bumped.
  for (const more of [0, 1000]) {
    const v = world();
    v.put(10, 0);
    v.citizens.release(v.p);
    v.walk(60);
    v.run(500);
    v.citizens.update(10, v.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
    v.citizens.fill(v.area);
    v.p.id += more;
    v.p.x = v.kino.x + 10; v.p.y = v.kino.y;
    v.run(10);
    assert.deepEqual(v.types(), ["bump", "bump"], "can be bumped");
  }
});

test("hurt before, they start the next fight from what they have left", () => {
  const w = world(), { p, fight } = w;
  w.brawl();
  w.kino.alive = false;
  w.run(10);
  w.kino.alive = true;
  assert.deepEqual([fight.foe, p.energy], [null, 86]);
  w.put(20, 0);
  w.land();
  assert.deepEqual([fight.foe, fight.energy], [p, 0.72]);
});

// Ten minutes of somebody playing at random among walls, roads and crosswalks.
test("random play: one foe at most, nobody in a wall, nobody left behind, events once", () => {
  const rows = Array.from({ length: 24 }, (_, r) => Array.from({ length: 24 }, (_, c) => {
    const x = c % 12, y = r % 12;
    if (x > 8 || y > 8) return (x > 8 && y === 4) || (y > 8 && x === 4) ? "X" : ".";
    return x > 1 && x < 7 && y > 1 && y < 7 && !(x === 4 && y > 3) ? "#" : "w";
  }).join(""));
  const cols = 24, kinds = grid(rows), area = { x: 0, y: 0, w: 768, h: 768 };
  const citizens = createCitizens({ cols, rows: 24, kinds }), health = createHealth({ max: 24 }); // three blows
  const kino = { x: 16, y: 16, vx: 0, vy: 0, running: false, alive: true };
  const fight = createFight({ citizens, hitKino: (d) => health.hit(d) });
  citizens.fill(area);
  assert.ok(citizens.count > 20);
  let rnd = 5, left = 0, speed = 0, a = 0, mash = 0;
  const rand = (n) => { rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5; return (rnd >>> 0) % n; };
  const solid = (x, y) => x < 0 || y < 0 || x >= 768 || y >= 768 || kinds[Math.floor(y / 32) * cols + Math.floor(x / 32)] === KIND.SOLID;
  const n = { bump: 0, swing: 0, punch: 0, kick: 0, hurt: 0, down: 0 }, events = fight.events, records = new Set();
  let deaths = 0, foes = new Set();
  const step = () => {
    citizens.update(16, kino, area, NOWHERE);
    fight.update(16, kino);
    for (let i = 0; i < fight.count; i++) { n[events[i].type]++; records.add(events[i]); }
    let angry = 0;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (solid(p.x, p.y)) assert.fail(`${p.id} in a wall at ${p.x},${p.y}`);
      if (p.pose === GUARD || p.pose === PUNCH) { angry++; if (p !== fight.foe) assert.fail("a second foe"); }
    }
    if (angry > 1) assert.fail("two foes");
    if (fight.foe) foes.add(fight.foe.id);
  };
  for (let ms = 0; ms < 600000; ms += 16) {
    if ((left -= 16) <= 0) {
      // Off to somebody, past them, and now and then nowhere.
      const q = citizens.at(rand(citizens.count));
      left = 200 + rand(2500); a = rand(4) ? Math.atan2(q.y - kino.y, q.x - kino.x) : rand(628) / 100; speed = [0, 60, 60, 120][rand(4)]; mash = rand(3);
    }
    // Everybody is recycled in the middle of whatever they do: the same objects, somebody else or all their energy back.
    if (rand(2000) === 0) { citizens.update(16, kino, NOWHERE, NOWHERE); citizens.fill(area); }
    const v = fight.busy || !kino.alive ? 0 : speed;
    kino.vx = Math.cos(a) * v; kino.vy = Math.sin(a) * v; kino.running = v > 100;
    if (!solid(kino.x + kino.vx * 0.016, kino.y)) kino.x += kino.vx * 0.016;
    if (!solid(kino.x, kino.y + kino.vy * 0.016)) kino.y += kino.vy * 0.016;
    if (mash && rand(mash === 1 ? 12 : 40) === 0) fight.punch();
    if (health.update(16) === "respawn") { do { kino.x = rand(768); kino.y = rand(768); } while (solid(kino.x, kino.y)); fight.reset(); deaths++; }
    kino.alive = health.phase === "alive";
    step();
  }
  assert.ok(Object.values(n).every((v) => v > 3) && foes.size > 5 && deaths > 0, JSON.stringify([n, foes.size, deaths]));
  assert.ok(records.size <= 4 && fight.events === events && events.length === records.size, "records are not reused: " + records.size);
  // Left alone, they all go back to their walk.
  kino.x = kino.y = -5000; kino.vx = kino.vy = 0;
  for (let i = 0; i < 1000; i++) step();
  assert.equal(fight.foe, null);
  for (let i = 0; i < citizens.count; i++) assert.deepEqual([citizens.held(citizens.at(i)), citizens.at(i).pose], [false, NONE]);
});
