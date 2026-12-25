import test from "node:test";
import assert from "node:assert/strict";
import { RUN_SPEED } from "../game/police.mjs";
import { FLEE_SPEED, KIND, OUT_MS, POSE, createCitizens } from "../game/citizens.mjs";
import { blowColumn, createFight, limitOf } from "../game/fight.mjs";
import { KNEE } from "../game/walker.mjs";
import { createHealth } from "../game/health.mjs";
import { BODY, DEPTH, GAP, placed } from "../game/stance.mjs";
import { hitDamage } from "../game/hit.mjs";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { clampCamera } from "../game/kit/td-math.mjs";
import { cityKinds } from "../game/citizens.mjs";
import { FOV, Z_RUN, liveZ, placeRadius, keepRadius } from "../game/camera.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { CITY_AT } from "../tools/layout.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const { NONE, GUARD, PUNCH, HURT, DOWN, KICK } = POSE;
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": KIND.SOLID, ".": KIND.ROAD, w: KIND.WALK, X: KIND.CROSS, "~": KIND.WATER })[ch]);
const PLAZA = Array(24).fill("w".repeat(24));
const NOWHERE = { x: -100, y: -100, w: 0, h: 0 };
// What game/fight.mjs takes off: his punch, kick and stomp, and a blow of theirs off him.
const PUNCH_DMG = 11, KICK_DMG = 20, STOMP_DMG = 11, FOE_DMG = 18;
const MEEK = 100, FIGHTER = 30, STUBBORN = 0; // what limitOf gives: the energy at which they have had enough

// What main.js does with his step: walls stop him.
function moveKino(kino, { vx, vy }, dt, kinds, cols) {
  const solid = (x, y) => kinds[Math.floor(y / 32) * cols + Math.floor(x / 32)] === KIND.SOLID;
  if (!solid(kino.x + vx * dt / 1000, kino.y)) kino.x += vx * dt / 1000;
  if (!solid(kino.x, kino.y + vy * dt / 1000)) kino.y += vy * dt / 1000;
}

// Real citizens on a grid and a fight, in steps of 10 ms so every time in the rules is exact. `limit`: the character of the first person.
function world({ rows = PLAZA, max = 1, limit = FIGHTER, hitKino = () => true, seed = 1, angry = () => false, metal, kicks, officers, untouchable } = {}) {
  const cols = rows[0].length, kinds = grid(rows), area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  const citizens = createCitizens({ cols, rows: rows.length, kinds, max });
  citizens.fill(area);
  const people = Array.from({ length: citizens.count }, (_, i) => citizens.at(i)), p = people[0];
  while (limitOf(p.id, seed) !== limit) seed++;
  const w = { seed, citizens, people, p, area, kinds, cols, ms: 0, log: [], told: [], hits: [], cars: [], kino: { x: 400, y: 400, vx: 0, vy: 0, running: false, alive: true } };
  w.fight = createFight({ citizens, seed, angry, metal, kicks, officers, untouchable, hitKino: (damage) => { w.hits.push([w.ms, damage]); return hitKino(w); }, tell: (what, q, by) => w.told.push([what, q.id, by]) });
  w.run = (ms, each = () => {}) => {
    for (const end = w.ms + ms; w.ms < end;) {
      w.ms += 10;
      citizens.update(10, w.kino, area, NOWHERE);
      for (const car of w.cars) { car.x += car.hx * car.speed / 100; car.y += car.hy * car.speed / 100; }
      w.fight.update(10, w.kino, w.cars);
      if (!w.pinned) moveKino(w.kino, w.fight.step, 10, kinds, cols); // pinned: his box cannot move, he hits from where he is
      for (let i = 0; i < w.fight.count; i++) w.log.push({ ...w.fight.events[i], ms: w.ms });
      each();
    }
  };
  // Puts somebody at a point, relative to Kino, and leaves them held there: they do not wander off before the test starts.
  w.put = (dx, dy, q = p) => { citizens.hold(q); q.x = w.kino.x + dx; q.y = w.kino.y + dy; };
  w.types = () => w.log.map((e) => e.type);
  w.walk = (vx, vy = 0, running = false) => { w.kino.vx = vx; w.kino.vy = vy; w.kino.running = running; };
  w.dist = (q = p) => Math.hypot(q.x - w.kino.x, q.y - w.kino.y);
  // A punch that lands; ends with the person hurt, 80 ms after it began.
  w.land = () => { w.fight.punch(); w.run(90); assert.equal(p.pose, HURT); };
  // For w.run: whoever would be on guard is caught off it, so that nothing is blocked.
  w.offGuard = () => { if (p.pose === GUARD) p.pose = HURT; };
  // A fight with one blow already given and the foe back on guard.
  w.brawl = () => { w.put(16 * BODY, 0); w.land(); w.run(800); assert.equal(w.fight.foe, p); assert.equal(p.pose, GUARD); w.log.length = w.hits.length = 0; };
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

test("in the street they do not stand there for 2 s: 600 ms", () => {
  for (const [ground, ms] of [["w", 2000], [".", 600], ["X", 600]]) {
    const w = world({ rows: PLAZA.map((row, r) => (r === 12 ? ground.repeat(24) : row)) }), { p, citizens } = w;
    w.put(10, 0);
    w.walk(60); w.run(10); w.walk(0);
    assert.deepEqual(w.types(), ["bump"]);
    w.run(ms - 10);
    assert.equal(citizens.held(p), true, ground);
    w.run(10);
    assert.equal(citizens.held(p), false, ground);
  }
});

test("let go, they turn away from him: nobody walks on over him", () => {
  // After a bump, and a foe who gives up or whose fight he leaves by being switched off.
  for (const how of ["bump", "give up", "off"]) for (let i = 0; i < 8; i++) {
    const w = world(), { p, citizens, kino, fight } = w, a = i * Math.PI / 4, ux = Math.cos(a), uy = Math.sin(a);
    if (how === "bump") { w.put(10 * ux, 10 * uy); w.walk(60 * ux, 60 * uy); w.run(10); w.walk(0); w.run(2000); } else {
      w.brawl();
      w.put(20 * ux, 20 * uy); p.pose = GUARD;
      if (how === "off") kino.alive = false; else { kino.x = p.x - 100 * ux; kino.y = p.y - 100 * uy; for (let t = 0; t < 9000 && fight.foe; t += 10) w.run(10, () => { if (fight.foe) { kino.x = p.x - 100 * ux; kino.y = p.y - 100 * uy; } }); }
      w.run(10);
    }
    assert.equal(citizens.held(p), false);
    const d = w.dist();
    w.run(1500, () => assert.ok(w.dist() > d - 9, `${how} ${i}: came back at him, ${d} to ${w.dist()}`));
  }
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
  assert.equal(bumped(10, 0, (w) => w.walk(120, 0, true)), false, "running: they fall instead");
  assert.equal(bumped(10, 0, (w) => { w.kino.alive = false; }), false, "switched off");
  assert.equal(bumped(10, 0, (w) => w.fight.punch()), false, "punching");
});

test("running into somebody: they fall the way he goes, sit up, stand looking at him and walk on, with all their energy", () => {
  const w = world(), { p, citizens } = w, energy = p.energy;
  w.put(10, 0);
  const { x, y } = p;
  w.walk(120, 0, true); w.run(10); w.walk(0);
  assert.deepEqual([w.types(), w.log[0].dx, p.pose, citizens.held(p)], [["fell"], 1, DOWN, true]);
  const seen = [];
  w.run(2290, () => { if (seen.at(-1) !== p.pose) seen.push(p.pose); assert.equal(p.jab, 0); });
  assert.deepEqual(seen, [DOWN, HURT, NONE]);
  assert.ok(p.x - x > 5 && p.x - x < 14 && Math.abs(p.y - y) < 1e-9, `moved ${p.x - x}`);
  w.run(20);
  assert.deepEqual([citizens.held(p), p.energy, w.fight.foe], [false, energy, null]);
  // Not again for 3 s; in a fight with somebody else, too; never an officer, nor from his car.
  w.put(10, 0); w.walk(120, 0, true); w.run(1000);
  assert.deepEqual(w.types(), ["fell"]);
});

test("whom he runs into is not thrown into the water nor off the pavement, and who has fallen is not run over", () => {
  for (const [next, by] of [["w", 11], [".", 0], ["~", 0]]) {
    const w = world({ rows: PLAZA.map((row) => row.slice(0, 13) + next.repeat(11)) }), { p } = w, edge = 13 * 32;
    w.kino.x = edge - 14; w.put(10, 0);
    const { x } = p;
    w.walk(120, 0, true); w.run(10); w.walk(0); w.run(300);
    assert.equal(p.pose, DOWN, next);
    assert.ok(Math.abs(p.x - x - by) < 2, `${next}: ${p.x - x}`);
  }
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

test("a punch: 220 ms standing still, lands at 80 ms, 11 energy, hurt 200 ms, 4 units back", () => {
  const w = world(), { p, fight, kino } = w;
  w.put(12 * BODY, 3 * BODY); // side by side already
  assert.deepEqual([fight.busy, fight.pose, fight.dir, fight.foe, fight.energy], [false, NONE, -1, null, 0]);
  const d = w.dist();
  fight.punch();
  w.run(80);
  assert.deepEqual([fight.busy, fight.pose, fight.dir, p.pose, w.dist()], [true, PUNCH, 2, NONE, d]);
  w.run(10);
  assert.deepEqual(w.types(), ["swing", "punch"]);
  assert.equal(w.log[1].ms - w.log[0].ms, 80);
  assert.ok(Math.abs(w.log[1].dx - 4 / Math.sqrt(17)) < 1e-9 && Math.abs(w.log[1].dy - 1 / Math.sqrt(17)) < 1e-9);
  assert.ok(Math.abs(w.dist() - d - 4) < 1e-9, "pushed " + (w.dist() - d));
  assert.deepEqual([p.pose, p.dir, p.energy, fight.foe, fight.energy], [HURT, 6, 100 - PUNCH_DMG, p, (100 - PUNCH_DMG) / 100]);
  w.run(130);
  assert.deepEqual([fight.busy, fight.pose], [true, PUNCH]);
  w.run(10);
  assert.equal(fight.busy, false);
  w.run(50);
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
    assert.deepEqual([fight.pose, fight.dir], hit ? [GUARD, 6] : [PUNCH, -1]); // too far to reach: he steps up first
    w.run(500);
    assert.deepEqual(w.types(), hit ? ["swing", "punch"] : ["swing"]);
    assert.equal(p.energy, hit ? 100 - PUNCH_DMG : 100);
  }
});

test("with a foe, a blow that reaches nobody faces them, however far", () => {
  for (const [dx, dy, dir] of [[-50, 0, 6], [0, -300, 4], [60, 60, 1]]) {
    const w = world(), { fight, kino } = w;
    w.brawl();
    kino.dir = 0;
    w.put(dx, dy);
    fight.punch();
    w.run(10);
    assert.deepEqual([w.types(), fight.pose, fight.dir], [["swing"], PUNCH, dir]);
  }
  // Not one lying down, out of reach.
  const w = world({ limit: STUBBORN }), { p, fight, kino } = w;
  p.energy = 20;
  w.brawl();
  w.put(20 * BODY, 0); fight.punch(); w.run(300);
  assert.equal(p.pose, DOWN);
  p.x += 40;
  w.walk(0, 60); w.run(10); w.walk(0);
  kino.dir = 7;
  fight.punch();
  w.run(10);
  assert.equal(fight.dir, 7);
});

test("without a foe, a blow that reaches nobody faces where he was going", () => {
  const w = world(), { fight, kino } = w;
  w.put(0, 300);
  for (const dir of [0, 3, 6]) {
    kino.dir = dir;
    w.walk(60); w.run(10); w.walk(0);
    fight.punch();
    w.run(10);
    assert.deepEqual([fight.pose, fight.dir], [PUNCH, dir]);
    w.run(800);
  }
  // Nobody says where: as before.
  delete kino.dir;
  fight.punch();
  w.run(10);
  assert.equal(fight.dir, 6);
  w.walk(60); w.run(400); w.walk(0);
  fight.punch();
  w.run(10);
  assert.equal(fight.dir, -1);
});

test("after a blow he goes on facing that way until he moves", () => {
  const w = world({ limit: MEEK }), { p, fight, kino } = w;
  kino.dir = 0;
  w.put(20 * BODY, 0);
  fight.punch();
  w.run(5000, () => assert.equal(fight.dir, 2));
  assert.deepEqual([fight.pose, fight.foe, p.pose], [NONE, null, NONE]);
  // A blow in the air does not turn him back to where he last walked.
  fight.punch();
  w.run(500, () => assert.equal(fight.dir, 2));
  w.walk(0, 60);
  w.run(10);
  assert.equal(fight.dir, -1);
  w.walk(0);
  w.run(10);
  assert.equal(fight.dir, -1);
});

test("he hits the nearest, but the foe first", () => {
  const w = world({ max: 3 }), { p, fight } = w, [, q, r] = w.people;
  w.put(0, 200, p); w.put(20 * BODY, 0, q); w.put(0, 24, r);
  fight.punch();
  w.run(200);
  assert.deepEqual([p.energy, q.energy, r.energy], [100, 100 - PUNCH_DMG, 100]);
  const v = world({ max: 2 }), [, s] = v.people;
  v.put(200, 0, s);
  v.brawl();
  v.put(0, 10, s);
  v.offGuard();
  v.fight.punch();
  v.run(200);
  assert.deepEqual([v.p.energy, s.energy], [100 - 2 * PUNCH_DMG, 100]);
});

test("the third punch in a row is a kick: 320 ms, lands at 140 ms, 20 energy, 16 units back", () => {
  const w = world({ limit: STUBBORN }), { p, fight } = w;
  const blow = () => {
    w.put(20 * BODY, 0);
    p.energy = 100;
    const from = w.ms;
    fight.punch();
    w.run(10);
    const pose = fight.pose;
    while (fight.busy) w.run(10);
    const busy = w.ms - from - 10, back = Math.round(w.dist() - 20 * BODY);
    while (p.pose !== GUARD) w.run(10);
    return [pose, w.log.at(-1).type, w.log.at(-1).ms - from - 10, busy, 100 - p.energy, back];
  };
  const PUNCHED = [PUNCH, "punch", 80, 220, PUNCH_DMG, 4], KICKED = [KICK, "kick", 140, 320, KICK_DMG, 16];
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
    w.put(20 * BODY, 0);
    fight.punch();
    w.run(40);
    citizens.update(10, w.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
    assert.equal(citizens.count, 0);
    if (swap) {
      // Another person in the same object, at the same place.
      citizens.fill(w.area);
      assert.equal(citizens.at(0), p);
      p.id += 1000;
      w.put(20 * BODY, 0);
    } else p.x = w.kino.x + 20;
    w.run(300);
    assert.deepEqual(w.types(), ["swing"]);
    assert.deepEqual([fight.foe, p.pose, p.energy], [null, NONE, 100]);
  }
});

test("Kino taken away before his blow lands hits nobody", () => {
  const w = world(), { p, fight } = w;
  w.put(20 * BODY, 0);
  fight.punch();
  w.run(40);
  w.kino.x -= 60;
  w.run(300);
  assert.deepEqual([w.types(), p.energy], [["swing"], 100]);
});

test("whoever ran is not bumped until 3 s after they stop", () => {
  const w = world({ limit: MEEK }), { p } = w;
  w.put(12, 0);
  w.land();
  w.run(200); // hurt; now they run, for 4 s
  assert.ok(p.scared > 3900);
  w.log.length = 0;
  w.walk(60);
  w.put(12, 0); // caught at once
  w.run(6900);
  assert.deepEqual(w.types(), []);
  w.run(120);
  assert.deepEqual(w.types(), ["bump"]);
});

test("half run at the first blow, for 4 s", () => {
  const w = world({ limit: MEEK }), { p, citizens, fight } = w;
  w.put(20 * BODY, 0);
  w.land();
  assert.equal(fight.foe, null);
  w.run(190);
  assert.deepEqual([citizens.held(p), p.pose], [true, HURT]);
  w.run(10);
  assert.deepEqual([citizens.held(p), p.pose], [false, NONE]);
  const d = w.dist();
  w.run(1000);
  assert.ok(w.dist() - d > 110 * FLEE_SPEED / 130, "ran " + (w.dist() - d));
  assert.ok(p.scared > 2900 && p.scared <= 3000, p.scared + " ms left");
});

test("the fighters go on until 30 energy or less, then run 4 s", () => {
  const w = world({ limit: FIGHTER, hitKino: () => false }), { p, citizens, fight } = w, energies = [];
  for (let i = 0; i < 20 && (i === 0 || fight.foe); i++) {
    w.put(20 * BODY, 0);
    w.land();
    energies.push(p.energy);
    if (p.energy > 30) assert.equal(fight.foe, p);
    w.run(710); // too slow for a kick
  }
  assert.deepEqual(energies, [1, 2, 3, 4, 5, 6, 7].map((n) => 100 - n * PUNCH_DMG));
  assert.equal(citizens.held(p), false);
  assert.ok(p.scared > 3450 && p.scared <= 3500, `${p.scared} ms left`);
  assert.ok(!w.types().includes("down"));
});

test("the stubborn go on to 0 and are out for half a minute, nobody's foe; then they walk off", () => {
  const w = world({ limit: STUBBORN, hitKino: () => false }), { p, citizens, fight } = w; // never hurt, so each blow lands when thrown
  for (let i = 0; i < 20 && p.energy > 0; i++) {
    w.put(20 * BODY, 0);
    fight.punch();
    w.run(90);
    if (p.energy > 0) w.run(710);
  }
  assert.deepEqual([p.pose, fight.foe, fight.bar, fight.energy], [DOWN, null, p, 0]);
  assert.deepEqual(w.types().slice(-2), ["punch", "down"]);
  assert.equal(w.types().filter((t) => t === "down").length, 1);
  w.run(310); // thrown and settled clear of the cell's edge
  const at = [p.x, p.y], n = w.log.length;
  w.run(400);
  assert.equal(fight.pose, NONE, "on guard against somebody who is out");
  w.run(OUT_MS - 750, () => assert.deepEqual([p.x, p.y, p.pose], [...at, DOWN]));
  assert.equal(w.log.length, n);
  w.run(100);
  assert.deepEqual([p.pose, citizens.held(p)], [HURT, true], "sitting up");
  w.run(800);
  assert.deepEqual([p.pose, citizens.held(p), p.scared], [NONE, false, 0]);
});

test("whoever is left without energy is out, by a blow or a car, and told as beaten only by him", () => {
  for (const limit of [MEEK, FIGHTER, STUBBORN]) {
    const w = world({ limit }), { p, fight } = w;
    p.energy = PUNCH_DMG;
    w.put(20 * BODY, 0);
    fight.punch(); w.run(100);
    assert.deepEqual([p.pose, p.energy, p.by, fight.foe], [DOWN, 0, "out", null]);
    assert.deepEqual(w.told, [["hit", p.id, undefined], ["lost_to_kino", p.id, undefined]]);
    w.run(8000);
    assert.equal(p.pose, DOWN);
    const v = world({ rows: STREET, limit }), q = v.p;
    q.energy = 40;
    v.put(0, 40);
    v.cars.push(car(380, 440, 150));
    const { x, y } = q;
    v.run(250);
    assert.ok(Math.abs(q.x - x - 15) < 1.5 && Math.abs(Math.abs(q.y - y) - 15) < 1.5, `the car's throw first: ${q.x - x}, ${q.y - y}`);
    assert.deepEqual([q.pose, q.energy, v.types(), v.told], [DOWN, 0, ["down"], [["run_over", q.id, null]]]);
    v.run(2000);
    assert.deepEqual([q.pose, v.citizens.inStreet(q)], [DOWN, false], "left lying in the street");
    v.run(OUT_MS);
    assert.deepEqual([q.pose, v.citizens.held(q), q.scared], [NONE, false, 0]);
  }
});

test("a blow at somebody who is sitting up after being out does not reach them", () => {
  const w = world(), { p, citizens, fight } = w;
  w.put(20 * BODY, 0);
  citizens.knockOut(p);
  w.run(OUT_MS + 100);
  assert.equal(p.pose, HURT);
  fight.punch();
  w.run(300);
  assert.deepEqual([w.types(), p.pose, w.told], [["swing"], HURT, []]);
  w.run(600);
  assert.deepEqual([p.pose, citizens.held(p), p.energy], [NONE, false, 30]);
  w.put(20 * BODY, 0);
  fight.punch(); w.run(100);
  assert.deepEqual(w.types(), ["swing", "swing", "punch"], "up, he can hit them");
});

test("who lies there out cold can be hit on: they stay out for longer, and it is told as a blow", () => {
  const w = world({ limit: STUBBORN }), { p, citizens, fight } = w, drawn = new Set();
  w.put(20 * BODY, 0);
  citizens.knockOut(p);
  const { dir } = p;
  w.run(OUT_MS - 1000);
  fight.punch();
  w.run(320, () => drawn.add(blowColumn(fight.pose, fight.blowMs)));
  assert.deepEqual([w.types(), w.log[1].who, w.told], [["swing", "stomp"], p, [["hit", p.id, undefined]]]);
  assert.deepEqual([...drawn].sort((a, b) => a - b), [9, KNEE].sort((a, b) => a - b), "the knee up, and down on them");
  assert.deepEqual([p.pose, p.dir, p.energy, fight.foe], [DOWN, dir, 0, null]);
  w.run(OUT_MS - 1000);
  assert.equal(p.pose, DOWN, "up as if nobody had touched them");
  w.run(3000);
  assert.deepEqual([p.pose, citizens.held(p)], [NONE, false]);
});

test("who has only fallen stays down while he hits them, until they are out; left alone they get up to fight, or run", () => {
  const fallen = (limit) => { const w = world({ limit }); w.put(-10, 0); w.citizens.release(w.p); w.walk(-120, 0, true); w.run(10); w.walk(0); assert.deepEqual([w.types(), w.p.pose], [["fell"], DOWN]); w.log.length = w.told.length = 0; return w; };
  const w = fallen(FIGHTER);
  for (let i = 0; i < 40 && w.p.energy > 0; i++) { w.fight.punch(); w.run(350); assert.equal(w.p.pose, DOWN); }
  assert.deepEqual([w.p.energy, w.p.out > 0, w.fight.foe], [0, true, null]);
  assert.equal(w.told.filter(([what]) => what === "lost_to_kino").length, 1);
  assert.ok(!w.types().includes("block") && w.types().filter((type) => type === "stomp").length === Math.ceil(100 / STOMP_DMG), `${w.types()}`);
  const v = fallen(FIGHTER);
  v.fight.punch(); v.run(1500);
  assert.deepEqual([v.p.energy, v.fight.foe, v.p.pose === GUARD || v.p.pose === PUNCH], [100 - STOMP_DMG, v.p, true]);
  const u = fallen(MEEK);
  u.fight.punch(); u.run(1500);
  assert.deepEqual([u.p.scared > 0, u.fight.foe], [true, null]);
});

test("whom somebody carries, lying, is not hit", () => {
  const w = world(), { p, citizens, fight } = w;
  w.put(20 * BODY, 0);
  citizens.knockOut(p);
  assert.ok(citizens.lift(p, "crew"));
  fight.punch(); w.run(300);
  assert.deepEqual([w.types(), p.by], [["swing"], "crew"]);
});

test("with one out he can take on somebody else at once", () => {
  const w = world({ max: 2, limit: STUBBORN }), { p, fight } = w, [, q] = w.people;
  while (limitOf(q.id, w.seed) === MEEK) q.id++;
  w.put(200, 0, q);
  p.energy = PUNCH_DMG;
  w.put(16 * BODY, 0);
  fight.punch(); w.run(300);
  w.put(-16, 0, q);
  fight.punch(); w.run(100);
  assert.deepEqual([p.pose, fight.foe], [DOWN, q]);
});

test("whoever somebody else holds: he does not bump into them, nor do they guard against him", () => {
  let blocked = 0;
  for (let i = 0; i < 40; i++) {
    const w = world({ seed: i * 50 + 1 }), { p, fight, citizens } = w;
    citizens.hold(p, "somebody");
    p.x = w.kino.x + 12; p.y = w.kino.y; p.pose = GUARD;
    w.walk(60);
    w.run(50);
    assert.deepEqual([w.types(), w.told, p.by, p.pose], [[], [], "somebody", GUARD]);
    w.walk(0);
    fight.punch();
    w.run(100);
    if (w.types().includes("block")) blocked++;
    assert.equal(p.by, null, "hit, they are his");
  }
  assert.equal(blocked, 0);
});

test("whoever lies there does not take the blows meant for somebody else", () => {
  const w = world({ max: 2, limit: STUBBORN }), { p, fight } = w, [, q] = w.people;
  w.put(200, 0, q);
  p.energy = 20;
  w.brawl();
  w.put(16 * BODY, 0);
  w.fight.punch(); w.run(100);
  assert.deepEqual([p.pose, fight.foe], [DOWN, null]);
  w.put(-16, 0, q);
  w.run(200);
  fight.punch();
  w.run(90);
  assert.deepEqual([q.pose, q.energy, fight.dir], [HURT, 100 - PUNCH_DMG, 6]);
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
    w.put(-20 * BODY, 0, q);
    fight.punch();
    w.run(90);
    assert.deepEqual([q.pose, q.energy, fight.foe], [HURT, 100 - PUNCH_DMG, p]);
    w.run(300);
    assert.deepEqual([citizens.held(q), q.pose, q.scared > 3500, fight.foe], [false, NONE, true, p]);
    w.run(400);
  }
  assert.ok(fighters > 2, "nobody who would have fought");
});

test("the foe comes at 70 units/s to 14 beside him and stays on guard facing him", () => {
  const w = world(), { p, kino } = w;
  w.brawl();
  assert.ok(Math.abs(w.dist() - GAP) < 1e-6, "at " + w.dist());
  kino.y -= 36;
  const { x, y } = p;
  w.run(100);
  assert.ok(Math.abs(Math.hypot(p.x - x, p.y - y) - 7) < 1e-6, "came " + Math.hypot(p.x - x, p.y - y));
  assert.deepEqual([p.pose, p.dir], [GUARD, 5]);
  w.run(600);
  assert.ok(Math.abs(p.x - kino.x - GAP) < 1e-6 && Math.abs(p.y - kino.y - DEPTH) < 1e-6, `at ${p.x - kino.x}, ${p.y - kino.y}`);
  kino.x = p.x + 11; kino.y = p.y;
  const at = p.x;
  w.run(100);
  assert.deepEqual([p.x, p.dir], [at, 2], "a little near is not a reason to step back");
});

test("the foe hits every 2200 to 2800 ms, landing at 120 ms for 18", () => {
  const w = world({ kicks: () => false }), { p, fight, kino } = w, starts = []; // punches only: a kick lands 20 ms later (below)
  w.brawl();
  let was = GUARD, ended = 0;
  w.run(150000, () => {
    if (p.pose === PUNCH && was !== PUNCH) starts.push(w.ms);
    if (p.pose !== PUNCH && was === PUNCH) { ended++; assert.equal(w.ms - starts.at(-1), 180); }
    was = p.pose;
  });
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  assert.ok(gaps.length > 35 && ended > 35);
  assert.ok(Math.min(...gaps) >= 2200 && Math.max(...gaps) <= 2810, `${Math.min(...gaps)} to ${Math.max(...gaps)}`);
  assert.ok(Math.min(...gaps) < 2300 && Math.max(...gaps) > 2700, "hardly random");
  assert.deepEqual(w.hits.slice(0, starts.length - 1), starts.slice(0, -1).map((t) => [t + 120, FOE_DMG]));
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
  w.kino.x -= 35 - GAP; // 35 away: out of reach
  w.run(200);
  assert.equal(w.hits.length, 1);
  // His health says no (still blinking from the last blow).
  const v = world({ hitKino: () => false });
  v.brawl();
  upTo(v, PUNCH);
  v.run(120);
  assert.deepEqual([v.hits.length, v.fight.pose, v.log.length], [1, GUARD, 0]);
});

// Blows `gap` ms apart on a foe on guard 20 units away, all their energy back each time; `then` sees each one once it has landed or been blocked.
function spar(limit, times, gap, then, before = () => {}) {
  const w = world({ limit, hitKino: () => false }), { p, fight } = w;
  w.brawl();
  for (let i = 0; i < times; i++) {
    w.run(Math.max(0, gap - (i ? w.ms - w.began : 0)));
    w.put(20 * BODY, 0);
    p.pose = GUARD; p.energy = 100;
    before(w);
    w.log.length = 0; w.began = w.ms;
    fight.punch();
    while (w.log.length < 2) w.run(10);
    then(w);
  }
}

test("a foe on guard blocks the more the faster he strikes, the stubborn more than the fighters, and never three in a row", () => {
  // Of those they may stop: `easy` % with 1000 ms or more between blows, `rushed` % with 300 or less, a straight line between.
  for (const [limit, easy, rushed] of [[FIGHTER, 25, 55], [STUBBORN, 35, 80]]) for (const gap of [1000, 650, 330]) {
    let blocked = 0, row = 0, most = 0;
    spar(limit, 1000, gap, ({ p, log }) => {
      if (log[1].type === "block") { blocked++; most = Math.max(most, ++row); } else row = 0;
      assert.deepEqual([log.length, p.energy], [2, { block: 99, punch: 100 - PUNCH_DMG, kick: 100 - KICK_DMG }[log[1].type]]);
    });
    // The one after two stopped is not stopped, so of all of them: (q + q²) / (1 + q + q²).
    const q = (easy + Math.min(1, Math.max(0, (1000 - gap) / 700)) * (rushed - easy)) / 100, share = (q + q * q) / (1 + q + q * q);
    assert.ok(Math.abs(blocked / 1000 - share) < 0.05, `${limit}, every ${gap} ms: ${blocked} of 1000 blocked, wanted ${share}`);
    if (gap === 330) assert.equal(most, 2); else assert.ok(most <= 2, `${most} in a row`);
  }
});

test("a blow they stop is seen to reach them: they are rocked back, and hit back from there", () => {
  const w = world({ limit: STUBBORN, hitKino: () => false }), { p, fight } = w, at = [];
  w.brawl();
  for (let i = 0; i < 40 && !w.types().includes("block"); i++) { w.run(1000); while (p.pose !== GUARD) w.run(10); w.put(GAP, 0); p.pose = GUARD; p.energy = 100; w.log.length = 0; fight.punch(); w.run(90); }
  assert.ok(w.types().includes("block") && p.pose !== HURT);
  w.run(120, () => at.push(p.jab));
  assert.ok(Math.min(...at) < -1.5 * BODY, `${at}: not rocked`);
  assert.ok(Math.abs(at.at(-1) - 2 * BODY) < 0.01, `${at.at(-1)}: their blow does not reach as far as any other`);
  while (p.pose !== GUARD) w.run(10);
  while (p.pose === GUARD) w.run(10);
  w.run(100, () => assert.ok(p.jab >= 0, "rocked by nothing"));
});

test("blocked: not hurt nor pushed, and they hit back at once", () => {
  const w = world({ limit: STUBBORN }), { p, fight, kino } = w;
  w.brawl();
  for (let i = 0; i < 40 && !w.types().includes("block"); i++) { w.put(GAP, 0); p.pose = GUARD; p.energy = 100; w.log.length = w.hits.length = 0; fight.punch(); w.run(90); if (!w.types().includes("block")) w.run(1000); }
  const e = w.log.at(-1), t = w.ms;
  assert.deepEqual([e.type, e.x, e.y, e.dx, e.dy, e.ms], ["block", p.x, p.y, 1, 0, t]);
  assert.deepEqual([p.pose, +w.dist().toFixed(6), p.energy, fight.foe, w.hits.length], [PUNCH, +GAP.toFixed(6), 99, p, 0]);
  fight.punch(); // he goes on mashing
  w.run(110);
  assert.equal(w.hits.length, 0);
  w.run(10);
  assert.deepEqual([w.hits, fight.pose, w.types()], [[[t + 120, FOE_DMG]], HURT, ["swing", "block", "hurt"]]);
  assert.deepEqual([kino.x, p.pose], [400, PUNCH]);
});

test("caught hitting or hurt they do not block, nor is the blow that would finish them, nor the first of a fight", () => {
  spar(STUBBORN, 100, 1000, ({ log }) => assert.equal(log[1].type, "punch"), (w) => w.offGuard());
  const v = world({ limit: STUBBORN, hitKino: () => false });
  v.brawl();
  for (let i = 0; i < 50; i++) {
    while (v.p.pose !== PUNCH) v.run(10);
    v.p.energy = 100; v.log.length = 0;
    v.fight.punch();
    v.run(90);
    assert.deepEqual([v.types(), v.p.pose], [["swing", "punch"], HURT]);
  }
  spar(FIGHTER, 100, 330, ({ log }) => assert.notEqual(log[1].type, "block"), ({ p }) => { p.energy = 30 + PUNCH_DMG; });
  for (let i = 0; i < 60; i++) {
    const w = world({ limit: STUBBORN, hitKino: () => false });
    w.run(10 * i);
    w.put(16 * BODY, 0);
    w.land();
    assert.deepEqual(w.types(), ["swing", "punch"]);
  }
});

test("three quick blows that get through: the kick still reaches, whatever the first two pushed", () => {
  const w = world({ limit: STUBBORN }), { fight } = w;
  w.put(GAP, 0);
  for (let k = 0; k < 3; k++) { fight.punch(); do w.run(10, w.offGuard); while (fight.busy); }
  assert.deepEqual(w.types(), ["swing", "punch", "swing", "punch", "swing", "kick"]);
  assert.ok(Math.abs(w.dist() - GAP - 16) < 1, "at " + w.dist()); // pushed 4 and 4 from GAP, he steps back to it before the kick, which throws 16
});

// Fights on open ground as main.js plays them: his real health, and 90 units/s of knock-back fading over 250 ms when he is hit.
// style: "mash" (as fast as it goes), a number (ms between taps), "timed" (one a second, never into their blow) or "once".
function duel(seed, limit, style, dt) {
  const w = world({ limit, seed: seed * 1000 }), { p, citizens, kino, area } = w, health = createHealth(), log = {};
  const fight = createFight({ citizens, seed: w.seed, hitKino: (damage) => health.hit(damage, false, 0) });
  let knock = 0, next = 0, met = false;
  w.put(14 + seed % 12, 0);
  for (let t = 0; t < 90000; t += dt) {
    const open = style !== "timed" || t === 0 || (p.pose !== PUNCH && !fight.busy && w.dist() <= 34);
    if (t >= next && open) { fight.punch(); next = style === "once" ? Infinity : t + (style === "timed" ? 1000 : style === "mash" ? 150 : style); }
    if (knock > 0) { kino.x -= 90 * knock / 250 * dt / 1000; knock -= dt; }
    health.update(dt);
    kino.alive = health.phase === "alive";
    citizens.update(dt, kino, area, NOWHERE);
    fight.update(dt, kino);
    moveKino(kino, fight.step, dt, w.kinds, w.cols);
    for (let i = 0; i < fight.count; i++) { const { type } = fight.events[i]; log[type] = (log[type] ?? 0) + 1; if (type === "hurt") knock = 250; }
    met ||= fight.foe !== null;
    if (!kino.alive || (met && (!fight.foe || p.pose === DOWN))) return { won: kino.alive, s: t / 1000, health: health.value, log };
  }
  assert.fail("never ended");
}
// The street has 35 fighters for every 15 stubborn; those who run at once are no fight.
function duels(style, dt = 16, n = 300) {
  const total = (list, ...types) => list.reduce((sum, d) => sum + types.reduce((n, type) => n + (d.log[type] ?? 0), 0), 0);
  const of = (list) => { const won = list.filter((d) => d.won), s = list.map((d) => d.s).sort((a, b) => a - b); return { win: won.length / list.length, s: s[s.length >> 1], health: won.reduce((sum, d) => sum + d.health, 0) / won.length, lands: total(list, "punch", "kick") / total(list, "punch", "kick", "block") }; };
  const fighters = Array.from({ length: n * 0.7 }, (_, i) => duel(i + 1, FIGHTER, style, dt)), stubborn = Array.from({ length: n * 0.3 }, (_, i) => duel(i + 1, STUBBORN, style, dt));
  return { all: of([...fighters, ...stubborn]), fighters: of(fighters), stubborn: of(stubborn), say: JSON.stringify([of(fighters), of(stubborn)]) };
}
const within = (v, lo, hi, what) => assert.ok(v >= lo && v <= hi, `${what}: ${v}, wanted ${lo} to ${hi}`);

test("balance: whoever keeps hitting wins, at any pace, the stubborn cost more, doing nothing loses", () => {
  // The same whatever the step: their blows and his must neither overlap nor cancel each other by a few ms.
  for (const dt of [1000 / 60, 22.2, 25, 28, 33, 40]) {
    const mash = duels("mash", dt), timed = duels("timed", dt, 200);
    within(mash.all.win, 0.9, 1, `mashing wins, ${dt} ms frames`); within(mash.all.s, 2, 6, "in seconds"); within(mash.all.health, 40, 65, "with health");
    within(timed.all.win, 0.7, 1, `one a second wins, ${dt} ms frames`); within(timed.all.s, 6, 12, "in seconds");
    for (const d of [mash, timed]) assert.ok(d.fighters.health - d.stubborn.health > 5 && d.stubborn.s > d.fighters.s * 1.3, "the stubborn are hardly harder: " + d.say);
    // Most of what he throws lands: he sees himself hit (owner).
    for (const [d, least] of [[mash.fighters, 0.5], [mash.stubborn, 0.45]]) assert.ok(d.lands > least, `${d.lands} of his blows land`);
  }
  const once = duels("once");
  assert.equal(once.all.win, 0);
  within(once.all.s, 12, 25, "one punch and nothing else loses in");
  // No pace between the two is a trap.
  for (const ms of [400, 550, 700, 850]) within(duels(ms, 1000 / 60, 200).all.win, 0.75, 1, `a blow every ${ms} ms wins`);
});

// Kino `dx` to the foe's left or right for ms, keeping that far from them as they come.
const keep = (w, dx, ms, each = () => {}) => w.run(ms, () => { if (w.fight.foe) w.kino.x = w.p.x + dx; each(); });
// Kino moves on his own feet for ms.
const go = (w, ms, vx, each = () => {}) => { w.walk(vx, 0, Math.abs(vx) > 60); w.run(ms, () => { w.kino.x += vx / 100; each(); }); };
const LONG = Array(24).fill("w".repeat(200));
// A fight, and then Kino 50 units east of them.
const left = (opts) => { const w = world({ rows: LONG, ...opts }); w.brawl(); w.kino.x = w.p.x + 50; return w; };

test("Kino farther than 42 units: they drop their guard and go after him, stepping, facing where they go", () => {
  const w = left(), { p, fight } = w, { x } = p;
  w.run(100);
  assert.equal(fight.foe, p);
  assert.ok(p.pose === NONE && p.gait >= 0 && p.dir === 2, `pose ${p.pose}, gait ${p.gait}, dir ${p.dir}`);
  assert.ok(Math.abs(p.x - x - 8) < 0.01, "80 units/s: " + (p.x - x));
  const steps = new Set();
  keep(w, 50, 1000, () => steps.add(p.gait));
  assert.equal(steps.size, 8, "every step of the walk");
  // Caught up with him: on guard again, standing.
  w.run(500);
  assert.ok(p.pose === GUARD && p.gait === -1 && w.dist() <= 30);
});

test("no flicker at the border: on guard up to 42 units, after him until within 30", () => {
  const w = world({ rows: LONG }), { p } = w;
  w.brawl();
  for (const d of [31, 36, 41.9, 33, 41.9]) keep(w, d, 300, () => assert.notEqual(p.pose, NONE, `${d} units`));
  w.run(2000);
  w.kino.x = p.x + 50;
  while (p.pose !== NONE) w.run(10, () => { w.kino.x = p.x + 50; }); // a blow of theirs is finished first
  for (const d of [50, 41, 36, 31]) keep(w, d, 300, () => assert.equal(p.pose, NONE, `${d} units`));
  w.kino.x = p.x + 29;
  w.run(10);
  assert.equal(p.pose, GUARD);
});

test("after him at 80 units/s, at 7/8 of his run while he runs, from one to the other in 200 ms", () => {
  const w = left(), { p, kino } = w;
  const speed = (ms) => { let x = p.x; keep(w, 100, ms - 10); x = p.x; keep(w, 100, 10); return (p.x - x) * 100; };
  assert.ok(Math.abs(speed(200) - 80) < 0.01);
  kino.running = true;
  const half = speed(100);
  const up = RUN_SPEED * 7 / 8 - 80;
  assert.ok(half > 80 + 0.32 * up && half < 80 + 0.68 * up, "half way: " + half);
  assert.ok(Math.abs(speed(200) - RUN_SPEED * 7 / 8) < 0.01);
  kino.running = false;
  assert.ok(Math.abs(speed(300) - 80) < 0.01);
});

test("while he walks away they stay at his heels, 20 to 24 units, guard down, and hit on the move", () => {
  const w = left({ hitKino: () => true }), { p, fight } = w, poses = [];
  w.hits.length = 0;
  go(w, 1000, 60);
  go(w, 6800, 60, () => {
    // Stepping, but in the frame their blow ends.
    if (p.pose !== PUNCH && p.pose !== KICK) assert.ok(p.pose === NONE && (p.gait >= 0 || poses.at(-1) === PUNCH || poses.at(-1) === KICK) && w.dist() > 20 && w.dist() < 36, `pose ${p.pose}, gait ${p.gait}, ${w.dist()} units`);
    if (p.pose !== poses.at(-1)) poses.push(p.pose);
  });
  assert.equal(fight.foe, p);
  assert.ok(poses.every((q) => q === NONE || q === PUNCH || q === KICK), `guard up and down: ${poses}`);
  assert.ok(w.hits.length >= 3, `${w.hits.length} blows`);
  assert.ok(w.hits.slice(1).every(([t], i) => t - w.hits[i][0] >= 2200), "the usual gap between blows");
  // He stops: on guard, and the fight goes on with the energy they had.
  w.walk(0);
  w.run(2000);
  assert.deepEqual([fight.foe, p.energy, w.dist() <= 30], [p, 100 - PUNCH_DMG, true]);
  assert.ok(p.pose === GUARD || p.pose === PUNCH);
});

test("on guard while he stands, comes at them or goes round, and for a tap of the stick", () => {
  const w = world({ rows: LONG, hitKino: () => false }), { p, kino } = w;
  w.brawl();
  const guard = (ms, vx, vy) => { w.walk(vx, vy); w.run(ms, () => assert.notEqual(p.pose, NONE, `walking ${vx}, ${vy}`)); w.walk(0); };
  guard(500, 10, 0); // at them
  guard(500, 0, 10); // round them
  for (let i = 0; i < 20; i++) { guard(140, -60, 0); guard(20, 0, 0); }
  w.walk(-60);
  w.run(200);
  assert.notEqual(p.pose, GUARD, "gone");
});

test("thrown back by their blow he is not taken to have stopped", () => {
  const w = left({ hitKino: () => true }), { p } = w;
  go(w, 1000, 60);
  w.hits.length = 0;
  for (let i = 0; i < 2000 && !w.hits.length; i++) go(w, 10, 60);
  w.run(10);
  w.walk(0);
  w.run(280, () => assert.notEqual(p.pose, GUARD));
});

test("got farther than 42 units and reached again, they wait 600 ms before they hit, however long their blow had been due", () => {
  const w = left({ hitKino: () => false }), { p } = w;
  keep(w, 50, 3000);
  w.kino.x = p.x + 30;
  const t = w.ms;
  let at = 0, struck = 0;
  w.run(1500, () => { if (!at && p.pose === GUARD) at = w.ms; if (!struck && p.pose === PUNCH) struck = w.ms; });
  assert.equal(at, t + 10);
  assert.ok(struck >= at + 590 && struck <= at + 620, `${struck - at} ms after`);
});

test("running gets him away: they give up, and not one blow lands", () => {
  const w = left({ hitKino: () => true }), { p, fight, citizens } = w;
  w.hits.length = 0;
  let t = 0;
  for (; fight.foe && t < 20000; t += 100) go(w, 100, 120);
  assert.deepEqual([fight.foe, citizens.held(p), p.pose, p.scared > 0, w.hits.length], [null, false, NONE, false, 0]);
  assert.ok(t <= 8100, `${t} ms`);
});

test("they give up after 8 s of going after him without catching him", () => {
  const w = left(), { p, fight, citizens } = w;
  keep(w, 100, 7990);
  assert.equal(fight.foe, p);
  keep(w, 100, 20);
  assert.deepEqual([fight.foe, citizens.held(p), p.pose, p.scared > 0], [null, false, NONE, false], "let go, not scared");
  assert.equal(p.dir, 6, "turned away from him");
});

test("catching him starts their patience anew, but a fight's pursuing ends at 8 s", () => {
  const w = left({ hitKino: () => false }), { p, fight, citizens } = w;
  let pursued = 0, times = 0;
  while (fight.foe && times < 10) {
    w.kino.x = p.x + 100;
    keep(w, 100, 5000, () => { if (fight.foe && p.pose === NONE) pursued += 10; });
    if (!fight.foe) break;
    times++;
    w.kino.x = p.x + 20;
    w.run(500);
    assert.equal(fight.foe, p);
  }
  assert.equal(times, 1);
  assert.ok(Math.abs(pursued - 8000) <= 50, `${pursued} ms`);
  assert.deepEqual([citizens.held(p), p.pose], [false, NONE]);
  // The next fight starts with all their patience.
  w.kino.x = p.x + 26; w.kino.y = p.y;
  w.brawl();
  w.kino.x = p.x + 50;
  keep(w, 100, 7000);
  assert.equal(fight.foe, p);
});

test("who only walks away is followed 8 s and gets out alive, the guard dropping once", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const health = createHealth(), w = world({ rows: LONG, limit: STUBBORN, seed: seed * 50, hitKino: () => health.hit(FOE_DMG, false, 0) }), { p, fight, citizens } = w;
    w.brawl();
    let changes = 0, was = true, t = 0;
    for (; fight.foe && t < 20000; t += 10) go(w, 10, 60, () => {
      health.update(10);
      if (fight.foe && (p.pose === GUARD || p.pose === NONE) && (p.pose === GUARD) !== was) { was = !was; changes++; }
    });
    assert.deepEqual([health.phase, fight.foe, citizens.held(p), changes], ["alive", null, false, 1], `seed ${seed}, ${t} ms`);
    assert.ok(t >= 8000 && t <= 8600, `${t} ms`);
  }
});

test("stopping and leaving again, over and over, does not make the fight last for ever", () => {
  const w = left({ limit: STUBBORN, hitKino: () => false }), { p, fight, citizens } = w;
  let t = 0;
  for (; fight.foe && t < 60000; t += 2000) { go(w, 1000, 60); w.walk(0); w.run(1000); }
  assert.deepEqual([fight.foe, citizens.held(p)], [null, false]);
  assert.ok(t <= 28000, `${t} ms`);
});

test("240 units away or more they give up at once", () => {
  for (const [far, stays] of [[239, true], [241, false]]) {
    const w = left(), { p, fight, citizens } = w;
    w.kino.x = p.x + far;
    w.run(10);
    assert.deepEqual([fight.foe, citizens.held(p)], stays ? [p, true] : [null, false], `${far} units`);
  }
});

test("going after him is the same at 60 and 30 frames a second", () => {
  const after = (dt) => {
    const w = world({ rows: LONG, hitKino: () => false }), { p, kino, fight, citizens, area } = w;
    w.brawl();
    kino.x = p.x + 30;
    for (let t = 0; t < 11000 - 1e-6; t += dt) {
      kino.vx = t < 5000 ? 60 : 120; kino.running = t >= 5000;
      kino.x += kino.vx * dt / 1000;
      citizens.update(dt, kino, area, NOWHERE);
      fight.update(dt, kino);
      if (t < 5000 && t + dt >= 5000 - 1e-6) assert.equal(fight.foe, p);
    }
    return { x: p.x, on: fight.foe !== null };
  };
  const a = after(1000 / 60), b = after(1000 / 30);
  assert.equal(a.on, b.on);
  assert.ok(Math.abs(a.x - b.x) < 8, `${a.x} and ${b.x}`);
});

test("going after him they are hurt as anybody and do not block", () => {
  for (let i = 0; i < 30; i++) {
    const w = left({ limit: STUBBORN, seed: i * 50 + 1, hitKino: () => false }), { p, fight } = w;
    keep(w, 50, 200);
    assert.equal(p.pose, NONE);
    w.kino.x = p.x + 33;
    w.pinned = true;
    p.energy = 100;
    fight.punch();
    w.run(100);
    assert.ok(!w.types().includes("block"), "blocked");
  }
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

test("a foe held up by something in between for 3 s in a row gives up, near or far", () => {
  for (const gap of [45, 100]) {
    const rows = [...Array(24)].map((_, r) => r === 12 ? "#".repeat(24) : "w".repeat(24));
    const w = world({ rows }), { p, citizens, fight, kino } = w;
    kino.y = 340;
    w.brawl();
    kino.x = p.x + 5; kino.y = 383; // not quite in line: they slide along the wall a little
    p.y = kino.y + gap;
    w.run(2900);
    assert.equal(fight.foe, p, "gave up at once");
    w.run(1600); // a gap of 100 leaves some way to walk first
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
  // With them far, standing is not on guard; he is again as they come within 60.
  kino.x = w.p.x + 100;
  w.run(10);
  assert.deepEqual([fight.pose, fight.dir], [NONE, -1]);
  w.run(700, () => { if (fight.pose === NONE) assert.ok(w.dist() > 59); else assert.deepEqual([fight.pose, fight.dir], [GUARD, 6]); });
  assert.equal(fight.pose, GUARD);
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
    assert.deepEqual([fight.foe, fight.pose, fight.dir, fight.busy, citizens.held(p), p.pose], [null, NONE, -1, false, false, NONE]);
    kino.alive = true;
    w.run(500);
    assert.deepEqual(w.types(), ["hurt"], "an old punch");
  }
});

test("somebody down when Kino is switched off stays down their time", () => {
  const w = world({ limit: STUBBORN }), { p, citizens, fight } = w;
  p.energy = 20;
  w.put(GAP, 0);
  fight.punch(); w.run(250); fight.punch(); w.run(100);
  assert.equal(p.pose, DOWN);
  w.kino.alive = false;
  w.run(OUT_MS - 200);
  assert.equal(p.pose, DOWN);
  w.run(1100);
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
  p.x = w.kino.x + 20; p.y = w.kino.y; p.dir = 6;
  fight.reset(); // as after a respawn, before the next update
  assert.equal(p.dir, 6, "a stranger was turned round");
  w.put(20 * BODY, 0);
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
  assert.deepEqual([fight.foe, p.energy], [null, 100 - PUNCH_DMG]);
  w.put(20 * BODY, 0);
  w.land();
  assert.deepEqual([fight.foe, fight.energy], [p, (100 - 2 * PUNCH_DMG) / 100]);
});

// A street three cells wide (rows 13 to 15, y 416 to 512) below the sidewalk Kino is on, and cars along it, heading east.
const STREET = Array.from({ length: 24 }, (_, r) => (r >= 13 && r <= 15 ? "." : "w").repeat(24));
const SEDAN = { kind: "car", length: 48, width: 26 }, BUS = { kind: "heavy", length: 200, width: 30 };
const car = (x, y, speed, vehicle = SEDAN) => ({ placed: true, x, y, hx: 1, hy: 0, speed, vehicle });

test("a punch into the street, in front of a car: down 2 s, the damage plus 10, 15 units along and 15 aside", () => {
  const w = world({ rows: STREET, limit: STUBBORN }), { p, citizens, fight, kino } = w;
  w.pinned = true; // straight down on them
  kino.y = 402;
  w.put(0, 12);
  assert.equal(citizens.inStreet(p), false);
  // It gets there as the punch lands: y 418, the car's edge at 417.
  w.cars.push(car(400 - 24 - 4 - 150 * 0.12, 430, 150));
  fight.punch(); w.run(100); // the step he cannot take costs one update more
  assert.deepEqual([citizens.inStreet(p), p.energy], [true, 100 - PUNCH_DMG]);
  const { x, y } = p;
  w.run(20);
  assert.deepEqual(w.types(), ["swing", "punch", "down"]);
  assert.equal(p.pose, DOWN);
  assert.equal(p.energy, 100 - PUNCH_DMG - hitDamage(150, "car") - 10);
  const e = w.log.at(-1);
  assert.ok(Math.abs(e.dx - Math.SQRT1_2) < 1e-9 && Math.abs(e.dy + Math.SQRT1_2) < 1e-9, "the way they slide");
  w.run(250);
  const at = [p.x, p.y];
  assert.ok(Math.abs(p.x - x - 15) < 1 && Math.abs(y - p.y - 15) < 1, `slid ${p.x - x}, ${p.y - y}`);
  w.run(1730, () => assert.deepEqual([p.x, p.y, p.pose], [...at, DOWN]));
  assert.equal(fight.foe, p);
  w.run(20);
  assert.ok(fight.foe === p && (p.pose === GUARD || p.pose === PUNCH), "back to the fight");
});

test("run over, the foe leaves if that was enough for them, else comes back at him", () => {
  for (const [limit, energy, stays] of [[FIGHTER, 90, true], [FIGHTER, 70, false], [STUBBORN, 41, true], [STUBBORN, 40, false], [STUBBORN, 5, false]]) {
    const w = world({ rows: STREET, limit }), { p, citizens, fight } = w;
    w.brawl();
    p.energy = energy;
    w.put(0, 40);
    p.pose = GUARD;
    w.cars.push(car(380, 440, 150));
    w.run(10);
    assert.deepEqual([p.pose, p.energy], [DOWN, Math.max(0, energy - 40)]);
    w.run(2000);
    assert.equal(fight.foe, stays ? p : null, `${limit}: ${energy}`);
    assert.equal(p.pose, stays || p.energy ? NONE : DOWN); // thrown far: one who stays is on the way to him
    if (stays) { w.run(1500); assert.ok((p.pose === GUARD || p.pose === PUNCH) && w.dist() <= 42, "did not come back"); }
    if (!stays && p.energy) assert.ok(!citizens.held(p) && p.scared > 2400 && p.scared <= 2500);
  }
});

test("anybody else run over gets up after 2 s and leaves", () => {
  // Kino is far, near or switched off: it makes no difference.
  for (const alive of [true, false]) {
    const w = world({ rows: STREET, limit: FIGHTER }), { p, citizens, fight, kino } = w;
    kino.alive = alive;
    w.put(-200, 40);
    citizens.release(p);
    w.cars.push(car(170, 440, 150, BUS));
    w.run(10);
    assert.deepEqual([p.pose, p.energy, fight.foe], [DOWN, 100 - hitDamage(150, "heavy") - 10, null]);
    w.run(1990);
    assert.equal(p.pose, DOWN);
    w.run(10);
    assert.deepEqual([p.pose, citizens.held(p), p.scared], [NONE, false, 2500]);
    w.run(1000);
    assert.equal(citizens.inStreet(p), false);
  }
});

test("a car that stands, is off the map or beside the sidewalk hurts nobody", () => {
  const over = (dy, make) => {
    const w = world({ rows: STREET });
    w.put(0, dy);
    w.cars.push(make());
    w.run(100);
    return w.types().length;
  };
  assert.equal(over(30, () => car(400, 440, 100)), 1);
  assert.equal(over(30, () => car(400, 440, 0)), 0, "stopped");
  assert.equal(over(30, () => car(400, 440, 19)), 0, "too slow to hurt");
  assert.equal(over(30, () => ({ ...car(400, 440, 100), placed: false })), 0);
  // Its side is at y 427; people are 8 wide.
  assert.equal(over(22, () => car(400, 440, 100)), 0, "1 unit short of them");
  assert.equal(over(24, () => car(400, 440, 100)), 1);
  // Its side reaches over the curb: 2 units into the sidewalk, and into the box of whoever stands at the edge.
  assert.equal(over(15, () => car(400, 427, 100)), 0, "on the sidewalk");
  assert.equal(over(17, () => car(400, 427, 100)), 1, "a step further");
});

test("down, they are not hit again by cars, only by Kino; up, not by cars for 2 s", () => {
  const w = world({ rows: STREET, limit: STUBBORN }), { p, fight, kino } = w;
  const pass = () => { w.put(0, 30); if (fight.foe) p.pose = GUARD; w.cars[0] = car(p.x, p.y, 25); w.run(10); w.cars[0].placed = false; };
  const downs = () => w.log.filter((e) => e.type === "down").length;
  w.brawl();
  pass();
  assert.equal(downs(), 1);
  const { energy } = p;
  kino.y = p.y - 20; kino.x = p.x;
  fight.punch();
  w.cars[0] = car(p.x, p.y, 25);
  w.run(300);
  w.cars[0].placed = false;
  assert.deepEqual([p.energy, w.types().at(-1), downs()], [energy - STOMP_DMG, "stomp", 1]);
  w.run(1700);
  assert.ok(p.pose === GUARD || p.pose === PUNCH, `${p.pose}: not up and fighting`);
  pass();
  w.run(1900);
  pass();
  assert.equal(downs(), 1);
  w.run(100);
  pass();
  assert.equal(downs(), 2);
});

test("a blow on its way does not land on somebody who has just been run over", () => {
  const w = world({ rows: STREET }), { p, fight } = w;
  w.put(0, 30);
  fight.punch();
  w.run(50);
  w.cars.push(car(400, 440, 150));
  w.run(200);
  assert.deepEqual([w.types(), p.energy, p.pose], [["swing", "down"], 60, DOWN]);
});

test("nobody is hit twice by the same pass, however slow and long the bus", () => {
  const w = world({ rows: STREET, limit: STUBBORN }), { p, fight, kino } = w;
  w.brawl();
  w.put(0, 40);
  p.pose = GUARD;
  kino.x = p.x - GAP; kino.y = p.y; // beside him: the foe stays where they are, under the bus
  w.cars.push(car(400 - 104, 440, 21, { ...BUS, width: 60 }));
  let under = 0;
  w.run(12000, () => { if (Math.abs(w.cars[0].x - p.x) < 100) under = w.ms; kino.x = p.x - GAP; kino.y = p.y; });
  const downs = () => w.log.filter((e) => e.type === "down");
  assert.ok(under - downs()[0].ms > 6000, "it was gone too soon to prove anything");
  assert.equal(downs().length, 1);
  assert.equal(fight.foe, p);
  w.cars[0].x = p.x - 110;
  w.run(1000);
  assert.equal(downs().length, 2, "the next pass counts");
});

test("several down at once, each their own time", () => {
  const w = world({ rows: STREET, max: 4 });
  w.people.forEach((q, i) => { w.put(-150 + i * 100, 40, q); w.cars.push(car(250 + i * 100 - 24 - i * 45, 440, 150)); });
  const down = () => w.people.filter((q) => q.pose === DOWN).length;
  w.run(1000);
  assert.equal(down(), 4);
  assert.equal(w.log.length, 4);
  const at = w.log.map((e) => e.ms);
  assert.ok(new Set(at).size > 2);
  w.run(at[0] + 2000 - w.ms);
  assert.ok(down() < 4 && down() > 0);
  w.run(1500);
  assert.equal(down(), 0);
});

test("a slide never ends in a building", () => {
  const rows = STREET.map((row, r) => (r === 12 ? "#".repeat(24) : row));
  const w = world({ rows }), { p } = w;
  w.people.length = 1;
  w.citizens.hold(p);
  p.x = 400; p.y = 418;
  w.cars.push(car(400, 430, 180, BUS));
  w.run(500);
  assert.equal(p.pose, DOWN);
  assert.ok(p.x > 410 && p.y >= 416 && p.y <= 418, `at ${p.x},${p.y}`);
  // Nor does it get longer when a frame takes long: 36 units at most (144 units/s for 250 ms).
  const v = world({ rows: STREET });
  v.put(0, 40);
  v.cars.push(car(400, 440, 180));
  v.run(10);
  v.fight.update(1000, v.kino);
  assert.ok(v.p.x > 415 && v.p.x <= 436.1, "at " + v.p.x);
});

// The street, with a lake (y 512 on) along its south side.
const SHORE = STREET.map((row, r) => (r > 15 && r < 20 ? "~".repeat(24) : row));

test("pushed into the water by the third blow: a splash, and the fight is over", () => {
  const w = world({ rows: SHORE, max: 6, limit: STUBBORN }), { p, citizens, fight, kino } = w, { id } = p, n = citizens.count;
  w.pinned = true; // straight down on them
  w.people.slice(1).forEach((q, i) => w.put(-300 + 50 * i, -300, q));
  w.put(0, 91); // y 491
  while (w.ms < 3000 && !w.types().includes("splash")) {
    if (!fight.busy) { kino.x = p.x; kino.y = p.y - 20; fight.punch(); }
    w.run(10, w.offGuard);
  }
  assert.deepEqual(w.types(), ["swing", "punch", "swing", "punch", "swing", "kick", "splash"]);
  assert.ok(Math.abs(w.log.at(-1).x - p.x) < 1e-9 && Math.abs(w.log.at(-1).y - p.y) < 1e-9 && p.y >= 512);
  assert.deepEqual([fight.foe, fight.bar, fight.energy, citizens.held(p)], [null, null, 0, false]);
  assert.ok(p.energy > 0);
  // Nobody can hit or bump them while they sink.
  const at = [p.x, p.y, p.energy];
  w.run(250);
  kino.y = p.y - 10;
  fight.punch();
  w.run(240);
  w.walk(0, 60);
  w.run(200);
  w.walk(0);
  assert.deepEqual([p.x, p.y, p.energy], at);
  assert.ok(p.sink > 0.7 && p.sink < 1);
  assert.deepEqual([citizens.count, p.id], [n, id]);
  w.run(220);
  assert.notEqual(p.id, id);
  assert.deepEqual(w.types().slice(7), ["swing"], "splashed once");
  // Somebody else moves in.
  w.run(300);
  assert.equal(citizens.count, n);
  for (let k = 0; k < n; k++) assert.notEqual(citizens.at(k).id, id);
});

test("run over and thrown into the water: anybody, in a fight or not", () => {
  for (const fighting of [false, true]) {
    const w = world({ rows: SHORE, limit: STUBBORN }), { p, fight } = w, { id } = p;
    if (fighting) w.brawl();
    w.put(0, 105); // y 505, the car's middle to their north
    if (fighting) p.pose = GUARD;
    w.cars.push(car(370, 495, 150));
    w.run(20);
    assert.deepEqual([w.types(), fight.bar, fight.foe], [["down"], p, fighting ? p : null]);
    w.run(280);
    assert.deepEqual([w.types(), fight.bar, fight.foe], [["down", "splash"], null, null]);
    assert.ok(p.sink > 0 && p.pose === DOWN);
    w.run(1000);
    assert.notEqual(p.id, id);
    assert.deepEqual(w.types(), ["down", "splash"]);
  }
});

test("the foe never goes through water after him", () => {
  for (const gap of [1, 3]) {
    const rows = PLAZA.map((row, r) => (r > 12 && r <= 12 + gap ? "~".repeat(24) : row));
    const w = world({ rows }), { p, citizens, fight, kino } = w;
    w.brawl();
    kino.y = (13 + gap) * 32 + 4; kino.x = p.x + 5;
    let far = 0;
    w.run(5000, () => { if (fight.foe) far = Math.max(far, p.y); assert.equal(p.sink, 0); });
    assert.ok(far > 410 && far < 416, "stopped at " + far);
    assert.deepEqual([fight.foe, citizens.held(p), citizens.count], [null, false, 1], "gave up");
    assert.ok(!w.types().includes("splash"));
  }
});

test("the slide is as long at any frame rate", () => {
  // 120 units/s along and 120 aside, fading over 250 ms: 21.2 units.
  for (const dt of [16, 33, 60, 100, 170, 249, 300]) {
    const w = world({ rows: STREET }), { p, fight, kino } = w;
    w.put(0, 40);
    const c = car(400, 440, 150), { x, y } = p;
    fight.update(dt, kino, [c]);
    c.placed = false;
    for (let t = 0; t < 600; t += dt) fight.update(dt, kino);
    assert.ok(Math.abs(Math.hypot(p.x - x, p.y - y) - 21.2) < 1, `${dt} ms: ${Math.hypot(p.x - x, p.y - y)}`);
  }
});

test("the bar shows the foe, else the last one hurt for 2 s", () => {
  const w = world({ max: 2, limit: MEEK, rows: STREET }), { p, fight, citizens } = w, [, q] = w.people;
  w.put(250, 0, q);
  assert.deepEqual([fight.bar, fight.energy], [null, 0]);
  w.put(20 * BODY, 0);
  w.land();
  assert.deepEqual([fight.foe, fight.bar, fight.energy], [null, p, (100 - PUNCH_DMG) / 100]);
  w.run(1990);
  assert.equal(fight.bar, p);
  w.run(10);
  assert.deepEqual([fight.bar, fight.energy], [null, 0]);
  // Somebody run over, though Kino has nothing to do with it.
  w.put(250, 40, q);
  w.cars.push(car(650, 440, 150));
  w.run(10);
  assert.deepEqual([fight.bar, fight.energy], [q, 0.6]);
  // Recycled, even if the object is somebody else's already.
  citizens.update(10, w.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
  assert.equal(fight.bar, null);
  // The foe goes first, whoever was hurt last.
  const v = world({ max: 2, rows: STREET }), [, r] = v.people;
  v.put(250, 0, r);
  v.brawl();
  v.run(3000);
  assert.deepEqual([v.fight.bar, v.fight.energy], [v.p, (100 - PUNCH_DMG) / 100]);
  v.put(250, 40, r);
  v.cars.push(car(650, 440, 150));
  v.run(10);
  assert.deepEqual([r.pose, v.fight.bar], [DOWN, v.p]);
});

test("whoever comes back to the street comes back whole", () => {
  const w = world({ rows: STREET }), { p, citizens, fight } = w, { id } = p;
  w.put(0, 40);
  w.cars.push(car(400, 440, 150));
  w.run(100);
  assert.equal(p.energy, 60);
  w.cars.length = 0;
  citizens.update(10, w.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
  citizens.fill(w.area);
  assert.deepEqual([p.id, p.energy, p.pose, citizens.held(p), fight.bar], [id, 100, NONE, false, p]);
  const { x, y } = p;
  w.run(20);
  assert.ok(Math.hypot(p.x - x, p.y - y) < 2, "still sliding");
  assert.equal(p.pose, NONE);
  // Somebody else in their place neither slides on nor is left alone by the cars.
  for (const [ms, slides] of [[100, true], [2100, false]]) {
    const v = world({ rows: STREET }), q = v.p, hit = () => { v.put(0, 40, q); v.cars[0] = car(400, 440, 150); v.run(10); v.cars[0].placed = false; };
    hit();
    v.run(ms);
    v.citizens.update(10, v.kino, { x: -9000, y: 0, w: 1, h: 1 }, NOWHERE);
    v.citizens.fill(v.area);
    q.id += 1000;
    if (slides) { v.put(0, 40, q); v.run(50); assert.equal(q.x, 400); }
    v.log.length = 0;
    hit();
    assert.deepEqual(v.types(), ["down"]);
  }
});

// Kino stands at `dx, dy` from somebody angry, once for every seed; `each` runs the rest. A fight's dice are its seed's.
function meetings(n, opts, dx, dy, each) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const w = world({ angry: () => true, seed: i * 97 + 1, ...opts });
    w.put(dx, dy); w.p.dir = 2; w.citizens.release(w.p);
    out.push(each(w));
  }
  return out;
}

test("angry with him: half of the times they go after him, and the fight is on when they reach him", () => {
  const went = meetings(120, {}, -120, 0, (w) => {
    const { p, fight } = w;
    w.run(100);
    if (!(p.after > 0)) { w.run(3000, () => { w.kino.x = p.x + 100; w.kino.y = p.y; }); assert.ok(!(p.after > 0) && !fight.foe, "asked twice in one meeting"); return 0; }
    let ms = 0;
    w.run(6000, () => { if (!fight.foe) ms += 10; });
    assert.equal(fight.foe, p, "never reached him");
    assert.ok(ms > 1200 && ms < 3500, `${ms} ms for 90 u`);
    const first = w.log.find((e) => e.type === "hurt");
    assert.ok(first && !w.types().includes("bump"), "nobody hit him: " + w.types());
    return 1;
  }).reduce((a, b) => a + b);
  assert.ok(went > 40 && went < 80, `${went} of 120`);
});

test("they give up after 8 s, when he is away, busy or switched off, and never catch him walking", () => {
  const chases = (how, dx = -120) => meetings(24, {}, dx, 0, (w) => {
    const { p, fight, kino } = w;
    w.run(50);
    if (!(p.after > 0)) return null;
    w.log.length = 0;
    how(w);
    return { p, fight, w };
  }).filter(Boolean);
  for (const { fight, p } of chases((w) => { w.walk(60); let ms = 0; w.run(9000, () => { w.kino.x += 0.6; if (w.kino.x > 700) { w.kino.x -= 400; w.p.x -= 400; w.p.tx -= 400; } if (w.p.after > 0) ms += 10; }); assert.ok(ms > 7800 && ms <= 8000, `${ms} ms`); })) assert.ok(!fight.foe && !(p.after > 0));
  for (const { p, fight } of chases((w) => { w.kino.alive = false; w.run(20); })) assert.ok(!(p.after > 0) && !fight.foe);
});

test("when who is after him leaves the streets, somebody else may come", () => {
  let came = 0;
  for (let i = 0; i < 20; i++) {
    const w = world({ max: 2, seed: i * 71 + 1, angry: () => true }), { p, citizens } = w, [, q] = w.people;
    while (limitOf(q.id, w.seed) === MEEK) q.id++;
    w.put(300, 300, q);
    w.put(-120, 0); p.dir = 2; citizens.release(p);
    w.run(100);
    if (!(p.after > 0)) continue;
    p.x = p.tx = 9000; p.y = p.ty = 9000; // out of the area
    w.run(10);
    w.put(-120, 0, q); q.dir = 2; citizens.release(q);
    w.run(50);
    if (q.after > 0) came++;
  }
  assert.ok(came > 1, `${came} came`);
});

test("one at a time, none while he fights, and only who has the energy, sees him and is near", () => {
  // Four of them round him.
  let most = 0, chasers = 0;
  for (let i = 0; i < 30; i++) {
    const w = world({ max: 4, seed: i * 31 + 1, angry: () => true }), n = () => w.people.filter((q) => q.after > 0).length;
    w.people.forEach((q, k) => { w.put(-130 + (k % 2) * 260, -40 + (k >> 1) * 80, q); q.dir = 2 + (k % 2) * 4; w.citizens.release(q); });
    w.run(9000, () => { most = Math.max(most, n()); if (n()) chasers++; if (w.fight.foe) assert.equal(n(), 0, "after him while he fights"); });
  }
  assert.deepEqual([most, chasers > 100], [1, true]);
  const never = (opts, dx, before = () => {}) => meetings(20, opts, dx, 0, (w) => { before(w); w.run(60); return w.p.after > 0; }).filter(Boolean).length;
  assert.ok(never({}, -150) > 3, "control");
  assert.equal(never({}, -170), 0, "too far");
  assert.equal(never({ angry: () => false }, -100), 0, "calm");
  assert.equal(never({}, -100, (w) => { w.p.energy = 30; }), 0, "has had enough");
  assert.equal(never({}, -100, (w) => { w.p.dir = 6; w.p.wait = 900; }), 0, "with their back to him");
  assert.equal(never({ rows: PLAZA.map((r, i) => r.slice(0, 11) + "#" + r.slice(12)) }, -100), 0, "a wall between");
  assert.equal(never({}, -100, (w) => { w.kino.alive = false; }), 0, "switched off");
});

test("whom he left in the middle of a fight does not forget: not at once, but every time they see him after they have parted", () => {
  let again = 0, seen = 0;
  for (let i = 0; i < 20; i++) {
    const w = world({ seed: i * 13 + 1, angry: () => true }), { p, fight, kino } = w;
    w.brawl();
    // He walks off; they follow and give up.
    w.walk(60); w.run(9000, () => { if (fight.foe) kino.x = p.x + 90; });
    assert.equal(fight.foe, null);
    w.walk(0);
    w.run(8000, () => { kino.x = p.x + 100 * [0, 1, 1, 1, 0, -1, -1, -1][p.dir]; kino.y = p.y + 100 * [1, 1, 0, -1, -1, -1, 0, 1][p.dir]; assert.ok(!(p.after > 0), "at once"); });
    kino.x = -5000; w.run(100);
    w.put(-120, 0); kino.x = 400; kino.y = 400; w.put(-120, 0); p.dir = 2; w.citizens.release(p); p.wait = 500; // looking his way
    w.log.length = 0;
    w.run(100);
    seen++;
    if (p.after > 0 && w.log.some((e) => e.type === "again" && e.who === p && e.says === "dare")) again++;
  }
  assert.equal(again, seen, `${again} of ${seen} the next time`);
});

test("they have him again too when he comes back to them, without having been out of their sight", () => {
  for (let i = 0; i < 12; i++) {
    const w = world({ seed: i * 17 + 1, angry: () => true }), { p, fight, kino } = w;
    w.brawl();
    w.walk(60); w.run(9000, () => { if (fight.foe) kino.x = p.x + 90; });
    assert.equal(fight.foe, null);
    w.walk(0); w.run(4000, () => { kino.x = p.x + 100; kino.y = p.y; });
    assert.ok(!(p.after > 0) && !fight.foe, "he only stood there");
    w.run(3000, () => { if (!fight.foe && !(p.after > 0)) { kino.x = p.x + 38; kino.y = p.y; } });
    assert.equal(fight.foe, p, `seed ${i}`);
  }
});

test("who had enough and ran from him has nothing pending: by luck, as anybody angry", () => {
  const back = (end) => {
    let n = 0;
    for (let i = 0; i < 20; i++) {
      const w = world({ seed: i * 13 + 1, angry: () => true }), { p, fight, kino } = w;
      w.brawl(); end(w); fight.reset();
      kino.x = -5000; w.run(8000);
      kino.x = 400; kino.y = 400; p.energy = 100; w.put(-120, 0); p.dir = 2; w.citizens.release(p); p.wait = 500;
      w.run(100);
      if (p.after > 0) n++;
    }
    return n;
  };
  assert.equal(back(() => {}), 20, "control: left in the middle");
  const some = back((w) => { for (let k = 0; w.fight.foe && k < 20; k++) { w.offGuard(); w.fight.punch(); w.run(400); } assert.equal(w.fight.foe, null); });
  assert.ok(some > 3 && some < 17, `${some} of 20`);
});

test("who cannot get to him gives up for good; who was not free to come is still asked", () => {
  // Across a street with no crosswalk.
  const wide = PLAZA.map((r, i) => i > 9 && i < 13 ? ".".repeat(24) : r);
  let went = 0, later = 0;
  for (let i = 0; i < 20; i++) {
    const w = world({ rows: wide, seed: i * 41 + 1, angry: () => true }), { p, kino } = w;
    kino.y = 430; w.put(0, -128); p.dir = 0; w.citizens.release(p); p.wait = 500;
    let ms = 0;
    w.run(20000, () => { if (p.after > 0) ms += 10; });
    if (ms) { went++; assert.ok(ms <= 8010, `${ms} ms in one meeting`); }
  }
  assert.ok(went > 4 && went < 16, `${went} of 20`);
  // While he fights somebody else, or is switched off, nobody is asked: they may come when it is over.
  for (const why of ["fights", "off"]) {
    let came = 0;
    for (let i = 0; i < 24; i++) {
      const w = world({ max: 2, seed: i * 59 + 1, angry: (id) => id === w.q.id }), { p, fight, kino } = w;
      w.q = w.people[1];
      while (limitOf(w.q.id, w.seed) === MEEK) w.q.id++;
      const wait = () => { w.put(-120, 0, w.q); w.q.dir = 2; w.citizens.release(w.q); w.q.wait = 9000; };
      if (why === "fights") w.brawl(); else { w.put(300, 300); kino.alive = false; }
      wait();
      w.run(500, () => assert.ok(!(w.q.after > 0)));
      fight.reset(); kino.alive = true;
      wait();
      w.run(50);
      if (w.q.after > 0) came++;
    }
    assert.ok(came > 5 && came < 19, `${why}: ${came} of 24 came afterwards`);
  }
});

// People and traffic as the game runs them for 3 minutes, the camera still over a junction and Kino out of it all.
const cityMap = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
// junction: its cell in the city.
function runOverInTheCity(junction, seed, looks = true) {
  const { cols, rows } = cityMap, kinds = cityKinds(cityMap), cross = (c, r) => kinds[r * cols + c] === KIND.CROSS;
  const lanes = buildLanes(cols, rows, laneRoad(cityMap), busways(cityMap)), signals = buildSignals(lanes, cols, rows, cross), cam = { x: 0, y: 0, w: 0, h: 0 };
  clampCamera(cam, (junction[0] + CITY_AT[0]) * 32, (junction[1] + CITY_AT[1]) * 32, liveZ(Z_RUN), FOV, 2400 / 1080, cols * 32, rows * 32);
  const half = Math.hypot(cam.w, cam.h) / 2, around = (m) => ({ x: cam.x - cam.w / 2 - m, y: cam.y - cam.h / 2 - m, w: cam.w + 2 * m, h: cam.h + 2 * m }), area = around(128), view = around(0);
  const traffic = createTraffic({ lanes, tile: 32, vehicles: VEHICLES, seed, count: 40, signals, fits: (car) => !crossing.endangers(car, citizens, clock) }), crossing = createCrossing({ lanes, signals, cols, rows, isCross: cross });
  let clock = 0, down = 0, steps = 0;
  const citizens = createCitizens({ cols, rows, kinds, seed, perSector: 3, mayCross: looks ? (c, r) => crossing.safe(c, r, traffic.cars, clock) : undefined });
  const kino = { x: -9000, y: -9000, vx: 0, vy: 0, running: false, alive: true }, fight = createFight({ citizens, hitKino: () => false });
  citizens.fill(area);
  while (clock < 180000) {
    clock += 16;
    traffic.update(16, cam.x, cam.y, keepRadius(half), placeRadius(half), clock);
    citizens.update(16, kino, area, view);
    fight.update(16, kino, traffic.cars);
    for (let i = 0; i < fight.count; i++) if (fight.events[i].type === "down") down++;
    for (let i = 0; i < citizens.count; i++) if (citizens.inStreet(citizens.at(i))) steps++;
  }
  return { down, crossingS: steps * 0.016 };
}

test("real traffic for 3 minutes: nobody who crosses is run over", () => {
  // Over 20 seeds nobody in 5674 s spent in the street, 68 in 1000 s when nobody looks. Without `fits`, which keeps cars from appearing where
  // they would run over somebody, some are.
  const over = (seeds, looks) => { let down = 0, s = 0; for (const seed of seeds) { const r = runOverInTheCity([56, 55], seed, looks); assert.ok(r.crossingS > 170, `only ${r.crossingS} s spent in the street`); down += r.down; s += r.crossingS; } return [down, 1000 * down / s]; };
  assert.equal(over([19, 1, 2, 3], true)[0], 0, "run over");
  const [, blind] = over([19, 1], false);
  assert.ok(blind > 50, `control: ${blind.toFixed(1)} in 1000 s when nobody looks`);
});

// Ten minutes of somebody playing at random among walls, crosswalks and roads with cars.
test("random play: one foe at most, nobody in a wall, nobody left behind, events once", () => {
  const rows = Array.from({ length: 24 }, (_, r) => Array.from({ length: 24 }, (_, c) => {
    const x = c % 12, y = r % 12;
    if (x > 8 || y > 8) return (x > 8 && y === 4) || (y > 8 && x === 4) ? "X" : ".";
    return x > 1 && x < 7 && y > 1 && y < 7 && !(x === 4 && y > 3) ? "#" : "w";
  }).join(""));
  const cols = 24, kinds = grid(rows), area = { x: 0, y: 0, w: 768, h: 768 };
  const citizens = createCitizens({ cols, rows: 24, kinds, perSector: 4 }), health = createHealth({ max: 24 }); // three blows
  const kino = { x: 16, y: 16, vx: 0, vy: 0, running: false, alive: true };
  const fight = createFight({ citizens, hitKino: (d) => health.hit(d), angry: (id) => id % 3 === 0 }); // some come for him
  citizens.fill(area);
  assert.ok(citizens.count > 20);
  let rnd = 5, left = 0, speed = 0, a = 0, mash = 0;
  const rand = (n) => { rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5; return (rnd >>> 0) % n; };
  const solid = (x, y) => x < 0 || y < 0 || x >= 768 || y >= 768 || kinds[Math.floor(y / 32) * cols + Math.floor(x / 32)] === KIND.SOLID;
  const n = { bump: 0, swing: 0, punch: 0, kick: 0, hurt: 0, down: 0, block: 0, fell: 0, again: 0, stomp: 0 }, events = fight.events, records = new Set();
  let deaths = 0, chases = 0, foes = new Set();
  const cars = [336, 720, 368, 720, 336, 690].map((y, i) => car(i * 250, y, 150, i % 2 ? BUS : SEDAN));
  let mostDown = 0;
  const step = () => {
    citizens.update(16, kino, area, NOWHERE);
    for (const c of cars) c.x = (c.x + c.speed * 0.016) % 1500;
    fight.update(16, kino, cars);
    for (let i = 0; i < fight.count; i++) { n[events[i].type]++; records.add(events[i]); }
    let angry = 0, down = 0;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (solid(p.x, p.y)) assert.fail(`${p.id} in a wall at ${p.x},${p.y}`);
      if (p.pose === DOWN) down++;
      if (p.pose === GUARD || p.pose === PUNCH) { angry++; if (p !== fight.foe) assert.fail("a second foe"); }
    }
    if (angry > 1) assert.fail("two foes");
    let after = 0;
    for (let i = 0; i < citizens.count; i++) if (citizens.at(i).after > 0) after++;
    if (after > (fight.foe ? 0 : 1)) assert.fail(`${after} after him`);
    chases += after;
    mostDown = Math.max(mostDown, down);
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
  assert.ok(mostDown > 1 && chases > 100, "never two down at once, or nobody after him");
  assert.ok(records.size <= 6 && fight.events === events && events.length === records.size, "records are not reused: " + records.size);
  // Left alone, they all go back to their walk.
  kino.x = kino.y = -5000; kino.vx = kino.vy = 0; cars.length = 0;
  for (let i = 0; i < 1000; i++) step();
  assert.equal(fight.foe, null);
  for (let i = 0; i < citizens.count; i++) assert.deepEqual([citizens.held(citizens.at(i)), citizens.at(i).pose], [false, NONE]);
});

// A stand-in for carhits.mjs: metal to the east of him, 20 away.
const sheet = () => { const m = { hits: [], there: true, near: (x, y, dir) => (m.there && dir === 2 ? { x: x + 20, y } : null), hit: (type) => m.hits.push(type) }; return m; };
test("nobody within reach: his blows go to the metal in front of him, as they land; people come first", () => {
  const metal = sheet(), w = world({ metal });
  w.put(200, 0);
  w.kino.dir = 2;
  w.fight.punch(); w.run(70);
  assert.deepEqual(metal.hits, [], "not before it lands");
  w.run(300);
  assert.deepEqual(metal.hits, ["punch"]);
  assert.deepEqual(w.types(), ["swing"], "the sound and the rest are the other module's");
  assert.equal(w.fight.foe, null);
  for (let k = 0; k < 2; k++) { w.fight.punch(); w.run(230); }
  assert.deepEqual(metal.hits.slice(-2), ["punch", "kick"], "three in a row as with anybody");
  w.run(1000);
  w.kino.dir = 6; w.walk(-60); w.run(10); w.walk(0); w.fight.punch(); w.run(300); // his back to it
  assert.equal(metal.hits.length, 3);
  w.kino.dir = 2; w.put(26, 0); w.run(1000);
  w.fight.punch(); w.run(300);
  assert.equal(metal.hits.length, 3, "somebody is in reach");
  assert.ok(w.p.energy < 100);
});

test("the metal: not hit when he is hit first, nor once switched off", () => {
  const metal = sheet(), w = world({ metal });
  w.put(200, 0); w.kino.dir = 2;
  w.fight.punch(); w.run(40); w.fight.reset(); w.run(300);
  assert.deepEqual(metal.hits, []);
});

test("provoked: who gets out of a car takes him on, unless he has a foe, they are spent, or too far", () => {
  const w = world({ max: 2, limit: STUBBORN }), [p, q] = w.people;
  w.put(120, 0); w.run(10);
  assert.equal(w.fight.provoke(p), false, "too far");
  w.put(50, 0); w.put(-50, 0, q);
  assert.equal(w.fight.provoke(p), true);
  assert.equal(w.fight.foe, p);
  assert.equal(p.pose, GUARD);
  assert.equal(w.fight.provoke(q), false, "one at a time");
  w.run(3000);
  assert.ok(w.hits.length > 0 && w.hits[0][0] >= 600, "on guard before they hit");
  const meek = world({ limit: MEEK });
  meek.put(30, 0); meek.run(10);
  assert.equal(meek.fight.provoke(meek.p), false);
  const off = world({ limit: STUBBORN });
  off.put(30, 0); off.kino.alive = false; off.run(10);
  assert.equal(off.fight.provoke(off.p), false);
});

// Kino's own car, over whoever is on open ground.
const own = (o = {}) => ({ on: true, placed: true, x: 0, y: 200, hx: 1, hy: 0, speed: 235, vehicle: { length: 28, width: 15, kind: "moto" }, ...o });
test("his own car over somebody, on the pavement too: thrown, down for a while, told as his; nobody is skipped at 60, 30 or 10 frames a second", () => {
  for (const dt of [1000 / 60, 1000 / 30, 100]) for (let from = 0; from < 30; from += 3) {
    const w = world(), wheel = own({ x: from }), { p } = w;
    w.citizens.hold(p); p.x = 200; p.y = 203;
    let over = 0;
    for (let t = 0; t < 1500; t += dt) { wheel.x += wheel.speed * dt / 1000; w.citizens.update(dt, w.kino, w.area, NOWHERE); w.fight.update(dt, { ...w.kino, alive: false }, [], wheel); for (let k = 0; k < w.fight.count; k++) if (w.fight.events[k].type === "over") over++; }
    assert.equal(over, 1, `${Math.round(dt)} ms from ${from}`);
    assert.ok(p.energy < 100 && p.pose === DOWN && Math.hypot(p.x - 200, p.y - 203) > 15, `${p.energy}: ${p.x},${p.y}`);
    assert.deepEqual(w.told, [["run_over", p.id, "kino"]]);
  }
});

test("his car at a crawl pushes them aside, unhurt; faster hurts more; over who lies there it does nothing", () => {
  const w = world({ max: 1 }), [p] = w.people, wheel = own({ vehicle: { length: 48, width: 26, kind: "car" }, x: 150, speed: 40 }), go = (ms) => { for (let t = 0; t < ms; t += 16) { wheel.x += wheel.speed * 0.016; w.fight.update(16, { ...w.kino, alive: false }, [], wheel); } };
  p.x = 200; p.y = 205; go(3000);
  assert.ok(p.energy === 100 && p.pose === 0 && Math.abs(p.y - 200) >= 17, `${p.y}`);
  const lost = [80, 150, 204].map((speed) => { const v = world({ max: 1 }), [q] = v.people; q.x = 200; q.y = 205; const c = own({ x: 190, speed, vehicle: wheel.vehicle }); v.fight.update(16, { ...v.kino, alive: false }, [], c); return 100 - q.energy; });
  assert.ok(lost[0] < lost[1] && lost[1] < lost[2] && lost[2] < 100, `${lost}`);
});

test("who leaps out of the way of his car and under another one: his doing", () => {
  for (const [leapt, by] of [[true, "kino"], [false, null]]) {
    const w = world({ rows: STREET }), { p } = w;
    w.citizens.hold(p); p.x = 200; p.y = 14.5 * 32; p.leapt = leapt;
    w.fight.update(16, w.kino, [car(200, 14.5 * 32, 150)]);
    assert.deepEqual(w.told, [["run_over", p.id, by]]);
  }
});

test("somebody who has just got up is pushed aside by his car, not hit again; the longest one hits once as it passes", () => {
  const w = world(), { p } = w, wheel = own({ x: 100, speed: 61, vehicle: { length: 90, width: 30, kind: "heavy" } });
  w.citizens.hold(p); p.x = 200; p.y = 203;
  let over = 0;
  const go = (ms, from = 0) => { for (let t = 0; t < ms; t += 16) { wheel.x += wheel.speed * 0.016; w.citizens.update(16, w.kino, w.area, NOWHERE); w.fight.update(16, { ...w.kino, alive: false }, [], wheel); for (let k = 0; k < w.fight.count; k++) if (w.fight.events[k].type === "over") over++; if (from && w.p.pose === 0) break; } };
  go(4500);
  assert.equal(over, 1);
  const v = world(), q = v.p, car = own({ x: 130, speed: 150, vehicle: SEDAN });
  v.citizens.hold(q); q.x = 200; q.y = 203;
  const step = () => { v.citizens.update(16, v.kino, v.area, NOWHERE); v.fight.update(16, { ...v.kino, alive: false }, [], car); };
  while (q.pose !== DOWN) { car.x += 2.4; step(); }
  car.x = -500; car.speed = 0;
  while (q.pose === DOWN) step();
  const { energy } = q;
  v.citizens.hold(q); car.x = q.x - 10; car.y = q.y - 3; car.speed = 150;
  step();
  assert.ok(q.energy === energy && q.pose !== DOWN && Math.abs(q.y - car.y) >= 17, `${q.y - car.y}`);
});

test("an officer who was hit does not come for him as an angry citizen", () => {
  const citizens = createCitizens({ cols: 24, rows: 24, kinds: new Uint8Array(576).fill(KIND.WALK), perSector: 0, seed: 1 });
  for (let id = 1; id <= 8; id++) {
    const fight = createFight({ citizens, hitKino: () => true, seed: id, angry: () => true, untouchable: () => true });
    const p = citizens.arrive(id, 200, 200);
    p.dir = 0;
    fight.update(20, { x: 200, y: 290, vx: 0, vy: 0, running: false, alive: true, dir: 4 });
    assert.ok(!(p.after > 0), "came for him");
    citizens.dismiss(p, 0);
  }
});

test("the blow an officer stops is heard as a block", () => {
  const citizens = createCitizens({ cols: 24, rows: 24, kinds: new Uint8Array(576).fill(KIND.WALK), perSector: 0, seed: 1 });
  const fight = createFight({ citizens, hitKino: () => true, untouchable: () => true }), p = citizens.arrive(1, 200, 200), heard = [];
  p.wait = 9000;
  fight.punch();
  for (let t = 0; t < 400; t += 20) { fight.update(20, { x: 200, y: 220, vx: 0, vy: 0, running: false, alive: true, dir: 4 }); for (let i = 0; i < fight.count; i++) heard.push(fight.events[i].type); }
  assert.deepEqual(heard, ["swing", "block"]);
});

// From 30 units in eight directions: each step of `dt` of one blow, until it lands.
function approach(dir, dt = 10, rows = PLAZA) {
  const w = world({ rows }), { p, citizens, kino, area } = w, fight = createFight({ citizens, seed: w.seed, hitKino: () => true }), a = dir * Math.PI / 4;
  w.put(30 * Math.sin(a), 30 * Math.cos(a));
  fight.punch();
  for (let t = 0; t < 1000; t += dt) {
    citizens.update(dt, kino, area, NOWHERE);
    fight.update(dt, kino);
    moveKino(kino, fight.step, dt, w.kinds, w.cols);
    if (fight.count && fight.events[fight.count - 1].type === "punch") return { w, fight, p, kino, ms: t };
  }
  assert.fail(`no blow from ${dir}`);
}

test("the drawing of a punch: fist back, half way, out as it lands, half way, guard", () => {
  const at = (ms) => blowColumn(PUNCH, ms);
  assert.deepEqual([0, 39, 40, 69, 70, 80, 149, 150, 194, 195, 220].map(at), [14, 14, 15, 15, 10, 10, 10, 15, 15, 9, 9]);
});

test("the drawing of a kick: knee up, out from before it lands and 120 ms after, knee up, guard", () => {
  const at = (ms) => blowColumn(KICK, ms);
  assert.deepEqual([0, 124, 125, 140, 259, 260, 304, 305, 320].map(at), [KNEE, KNEE, 11, 11, 11, KNEE, KNEE, 9, 9]);
});

test("sideways he goes into a kick's lean and out of it little by little: his head never jumps", () => {
  const w = world({ limit: STUBBORN, hitKino: () => false }), { p, fight } = w, HEAD = { 9: BODY, 11: -5.8 * BODY, [KNEE]: -5.8 * BODY }; // units ahead of him, drawn east
  let last = BODY, frames = 0;
  for (let i = 0; i < 3; i++) {
    p.pose = NONE; w.put(16 * BODY, 0); fight.punch(); w.run(5);
    for (; fight.busy; w.run(5)) if (fight.pose === KICK) {
      const head = HEAD[blowColumn(KICK, fight.blowMs)] + fight.jab;
      assert.ok(Math.abs(head - last) < 1.6, `${last} to ${head} at ${fight.blowMs} ms`);
      last = head; frames++;
    }
  }
  assert.ok(frames > 25 && Math.abs(last - BODY) < 1, `${frames}, ${last}`);
});

test("on guard, hurt and down he has one drawing each, whenever", () => {
  for (const ms of [0, 100, 500]) assert.deepEqual([GUARD, HURT, DOWN].map((pose) => blowColumn(pose, ms)), [9, 12, 13]);
});

test("the ms since his blow began: from 0, none while he steps in", () => {
  const w = world(), { fight } = w;
  w.put(0, -30);
  fight.punch();
  w.run(50);
  assert.deepEqual([fight.pose, fight.blowMs], [GUARD, 0]);
  while (fight.pose !== PUNCH) w.run(10);
  const from = fight.blowMs;
  w.run(60);
  assert.equal(fight.blowMs - from, 60);
  assert.ok(from <= 10, `${from}`);
  w.run(400);
  assert.equal(fight.blowMs, 0);
});

test("a blow from any side lands side by side, drawn east or west", () => {
  for (let dir = 0; dir < 8; dir++) {
    // At the contact: where they were before the push.
    const { fight, p, kino } = approach(dir), e = fight.events[fight.count - 1], dx = e.x - kino.x, dy = e.y - kino.y;
    assert.ok(placed(dx, dy), `${dir}: ${dx}, ${dy}`);
    assert.equal(fight.dir, dx > 0 ? 2 : 6, `from ${dir}`);
    assert.deepEqual([fight.pose, p.pose, fight.busy], [PUNCH, HURT, true]);
    assert.deepEqual([fight.jab, p.jab], [2 * BODY, 0]);
  }
});

test("the step is the same however long the frames", () => {
  for (let dir = 0; dir < 8; dir++) {
    const one = approach(dir, 1).kino, at = [one.x, one.y];
    for (const dt of [10, 33, 100, 300]) {
      const { kino } = approach(dir, dt);
      assert.ok(Math.hypot(kino.x - at[0], kino.y - at[1]) <= 1, `${dir}, ${dt} ms: ${kino.x}, ${kino.y} not ${at}`);
    }
  }
});

test("while he steps up he is on guard and facing them, and the swing is told at the press", () => {
  const w = world(), { p, fight, kino } = w;
  w.put(0, -30);
  fight.punch();
  w.run(10);
  assert.deepEqual([w.types(), fight.busy, fight.pose, fight.dir, fight.jab, p.jab], [["swing"], true, GUARD, 4, 0, 0]);
  assert.ok(Math.abs(Math.hypot(fight.step.vx, fight.step.vy) - 240) < 1e-6);
  w.run(400);
  assert.deepEqual([fight.busy, fight.step.vx, fight.step.vy], [false, 0, 0]);
  assert.ok(w.log[1].ms - w.log[0].ms <= 150 + 90, "landed " + (w.log[1].ms - w.log[0].ms));
  assert.equal(kino.y < 400, true);
});

test("against a wall or in a one-cell alley with them north of him: no jitter, the blow lands", () => {
  // At 14 u a one-cell alley still has a spot at its edge: side by side.
  const alley = Array(24).fill("#".repeat(12) + "w" + "#".repeat(11));
  const { w, p, kino } = approach(4, 10, alley);
  assert.ok(placed(p.x - kino.x, p.y - kino.y) && kino.x >= 384 && kino.x < 416, `at ${kino.x}, ${p.x}`);
  // Them in the street and him on the sidewalk, no side to take: straight on.
  const u = world({ rows: STREET });
  u.put(0, 28);
  u.fight.punch();
  u.run(400);
  assert.ok(Math.abs(u.kino.x - 400) < 1e-9 && Math.abs(u.p.x - 400) < 1e-9 && u.kino.y < 416, `at ${u.kino.x}, ${u.kino.y}`);
  assert.ok(Math.abs(u.dist() - (GAP + 4)) < 1e-6, `${u.dist()}`); // pushed 4, and within reach already they stay there
  // A wall east of him only: the other side, kept.
  const walled = PLAZA.map((row) => row.slice(0, 13) + "#" + row.slice(14));
  const v = world({ rows: walled }), xs = [];
  v.kino.x = 404; // 14 to the east is in the wall
  v.put(0, -30);
  v.fight.punch();
  v.run(400, () => xs.push(v.kino.x));
  assert.ok(placed(v.p.x - v.kino.x, v.p.y - v.kino.y) && v.p.x > v.kino.x, `${v.kino.x}, ${v.p.x}`);
  assert.ok(xs.every((x, i) => !i || x <= xs[i - 1]), "back and forth");
  for (const q of [p, u.p, v.p]) assert.equal(q.energy, 100 - PUNCH_DMG);
});

test("circling him on the sidewalk's edge, they never go into the street", () => {
  const rows = PLAZA.map((row, r) => (r > 12 ? ".".repeat(24) : row));
  const w = world({ rows, hitKino: () => false }), { p, citizens, kino } = w;
  kino.y = 412; // the last row of sidewalk ends at 416
  w.brawl();
  for (const [dx, dy] of [[0, -30], [-30, 0], [0, -30], [30, -10], [0, -40]]) {
    kino.x = p.x + dx; kino.y = Math.min(414, p.y + dy);
    w.run(800, () => assert.equal(citizens.inStreet(p), false, `${p.x}, ${p.y}`));
  }
});

test("walking off or being hurt ends the step and nothing stays held", () => {
  const w = world(), { fight, citizens, p } = w;
  w.put(0, -30);
  fight.punch();
  w.run(20);
  w.walk(0, 60);
  w.run(10);
  assert.deepEqual([fight.step.vx, fight.step.vy, fight.pose], [0, 0, PUNCH]);
  w.walk(0);
  w.run(1000);
  assert.equal(fight.busy, false);
  for (const how of ["hurt", "reset"]) {
    const v = world({ limit: STUBBORN });
    v.brawl();
    if (how === "hurt") { for (let i = 0; i < 300 && v.p.pose !== PUNCH; i++) v.run(10); v.run(100); }
    v.p.x = v.kino.x + 30; v.p.y = v.kino.y; // no longer side by side: he has to step up
    v.fight.punch();
    v.run(10);
    assert.notEqual(v.fight.step.vx, 0);
    if (how === "reset") v.fight.reset(); else v.run(10);
    v.run(10);
    assert.deepEqual([v.fight.step.vx, v.fight.step.vy], [0, 0], how);
    if (how === "hurt") assert.equal(v.fight.pose, HURT);
    v.run(400);
    assert.equal(v.fight.busy, false);
    if (how === "reset") assert.equal(v.citizens.held(v.p), false);
  }
  assert.equal(citizens.held(p), fight.foe === p);
});

test("they are north or south of him exactly: one side, kept", () => {
  for (const dir of [0, 4]) {
    const { p, kino } = approach(dir, 16);
    assert.ok(Math.abs(Math.abs(p.x - kino.x) - GAP - 4) <= 4.1, `${p.x - kino.x}`);
  }
  const w = world({ hitKino: () => false }), { p, kino } = w;
  w.brawl();
  w.put(0, -40);
  p.pose = GUARD;
  const xs = [];
  w.run(1500, () => xs.push(p.x - kino.x));
  assert.ok(xs.every((x, i) => !i || Math.abs(x) >= Math.abs(xs[i - 1]) - 1e-9) && Math.abs(p.x - kino.x) >= 10 * BODY, `${p.x - kino.x}`);
});

test("mashing at a foe beside him: the same rhythm, and he does not step", () => {
  const w = world({ limit: STUBBORN, hitKino: () => false }), { fight, p } = w, starts = [];
  w.brawl();
  for (let i = 0; i < 4; i++) { w.put(18, 0); p.pose = HURT; fight.punch(); w.run(10); starts.push([fight.pose, fight.step.vx, fight.step.vy]); while (fight.busy) w.run(10); }
  assert.deepEqual(starts.map((s) => s.slice(1)), Array(4).fill([0, 0]));
  assert.ok(starts.every(([pose]) => pose === PUNCH || pose === KICK));
});

test("whoever is hit has not moved at the contact, is 3 back 60 ms later and in place when it ends: they and Kino", () => {
  const w = world({ limit: STUBBORN }), { p, fight } = w, seen = (of) => { const at = [of()]; w.run(60); at.push(of()); return at; };
  w.put(16 * BODY, 0);
  fight.punch();
  while (p.pose !== HURT) w.run(10);
  assert.deepEqual(seen(() => p.jab), [0, -3 * BODY]);
  w.run(130);
  assert.ok(p.jab > -0.3 && p.jab <= 0, `${p.jab}`);
  while (fight.pose !== HURT) w.run(10); // theirs
  assert.deepEqual(seen(() => fight.jab), [0, -3 * BODY]);
  w.run(180);
  assert.ok(fight.jab > -0.3 && fight.jab <= 0, `${fight.jab}`);
});

test("a kick is seen to land: they are drawn within its reach at the contact, and then slide to where it sent them", () => {
  const w = world({ limit: STUBBORN, hitKino: () => false }), { p, fight } = w, seen = [];
  w.put(16 * BODY, 0);
  for (let i = 0; i < 3; i++) {
    p.pose = NONE; w.put(16 * BODY, 0); fight.punch(); w.run(10);
    let was = p.x;
    while (fight.pose === KICK && p.pose !== HURT) { was = p.x; w.run(10); }
    if (fight.pose === KICK) { assert.ok(Math.abs(p.x - was - 16) < 0.5 && Math.abs(p.jab - 12) < 0.5, `${p.x - was}, ${p.jab}`); w.run(130, () => seen.push(p.x - p.jab)); assert.ok(p.jab <= 0, `${p.jab}`); }
    while (fight.busy) w.run(10);
  }
  assert.ok(seen.length > 5 && seen.every((x, i) => !i || x >= seen[i - 1] - 0.5), `${seen}`);
});

// The most stubborn foe, on open ground, and Kino going `turn` rad off the straight way past them for 20 s.
test("going past the foe never traps him: walking or running he gets by and is rid of them", () => {
  const rows = Array(80).fill("w".repeat(80));
  for (const pace of [60, 120]) for (const turn of [0, 22, -22, 45, -45]) for (const side of [1, -1]) for (const seed of [1, 7, 31]) {
    const w = world({ rows, limit: STUBBORN, seed }), { fight, kino, p } = w, a = turn * Math.PI / 180, ux = side * Math.cos(a), uy = Math.sin(a), say = `${pace} u/s, ${turn} deg, side ${side}, seed ${seed}`;
    kino.x = kino.y = 1280;
    w.put(16 * side, 0);
    w.land();
    w.run(800);
    assert.equal(fight.foe, p);
    w.hits.length = 0;
    const { x, y } = kino;
    w.walk(pace * ux, pace * uy, pace > 60);
    w.run(pace > 60 ? 9000 : 20000, () => { if (fight.busy) return; kino.x += kino.vx * 0.01; kino.y += kino.vy * 0.01; });
    assert.ok((kino.x - x) * ux + (kino.y - y) * uy > pace * 7, `${say}: held back`);
    assert.equal(fight.foe, null, `${say}: still after him`);
    assert.ok(w.hits.length <= (pace > 60 ? 1 : 9), `${say}: hit ${w.hits.length} times`);
  }
});

test("them in the street and him on the sidewalk: he never leaves it, and the blow lands", () => {
  for (const dx of [0, 6, -6]) {
    const w = world({ rows: STREET }), { fight, p, citizens, kino } = w;
    w.put(dx, Math.sqrt(34 * 34 - dx * dx));
    assert.equal(citizens.inStreet(p), true);
    fight.punch();
    w.run(400, () => assert.equal(citizens.inStreet(kino), false, `at ${kino.x}, ${kino.y}`));
    assert.equal(p.energy, 100 - PUNCH_DMG, `${dx}: no blow`);
  }
});

test("what they shout: help from who runs, a dare from a new foe, then replies, and giving up", () => {
  const blow = (w) => { w.fight.punch(); w.run(90); return w.log.filter((e) => e.says !== "" || e.who).at(-1); };
  const runner = world({ limit: MEEK });
  runner.put(16 * BODY, 0);
  assert.deepEqual([blow(runner).says, blow(runner).who], ["help", runner.p]);
  assert.ok(runner.log.every((e) => e.type !== "swing" || (e.who === null && e.says === "")));

  const w = world(), { p } = w;
  w.put(16 * BODY, 0);
  assert.equal(blow(w).says, "dare");
  w.run(800);
  w.log.length = 0;
  p.pose = HURT; // caught off guard
  assert.equal(blow(w).says, "reply");
  w.run(800);
  p.pose = HURT; p.energy = 40;
  w.log.length = 0;
  assert.equal(blow(w).says, "give_up");
});

test("nothing is shouted by an officer, nor with the blow that knocks them out", () => {
  const citizens = createCitizens({ cols: 24, rows: 24, kinds: grid(PLAZA), max: 1 });
  citizens.fill({ x: 0, y: 0, w: 768, h: 768 });
  const officer = createFight({ citizens, hitKino: () => true, untouchable: () => true }), p = citizens.at(0), kino = { x: p.x - 16, y: p.y, vx: 0, vy: 0, running: false, alive: true };
  citizens.hold(p);
  officer.punch();
  for (let ms = 0; ms < 90; ms += 10) {
    officer.update(10, kino);
    for (let i = 0; i < officer.count; i++) if (officer.events[i].type === "block") assert.deepEqual([officer.events[i].who, officer.events[i].says], [p, ""]);
  }
  const w = world({ limit: STUBBORN });
  w.put(16 * BODY, 0);
  w.p.energy = 10;
  w.fight.punch();
  w.run(90);
  assert.deepEqual(w.log.filter((e) => e.who).map((e) => [e.type, e.says]), [["punch", ""], ["down", ""]]);
});

test("their third blow is a kick, the same damage, wait and moment of landing; drawn as his, from 20 ms in, until 300", () => {
  const throws = (kicks) => {
    const w = world({ kicks }), { p, fight } = w, out = [], began = [];
    w.brawl();
    for (let i = 0; i < 6; i++) {
      while (p.pose !== PUNCH && p.pose !== KICK) w.run(10);
      const pose = p.pose, from = w.ms, n = w.hits.length;
      let drawn = 0, most = 0;
      w.run(400, () => { if (p.pose === pose) { drawn = w.ms - from; most = Math.max(most, p.jab); assert.equal(p.blowMs, drawn + (pose === KICK ? 20 : 0)); } });
      assert.equal(fight.foe, p);
      began.push(from);
      out.push([pose, w.hits[n][0] - from, w.hits[n][1], drawn, +most.toFixed(2) >= +(2 * BODY).toFixed(2)]);
    }
    return { out, began };
  };
  const PUNCHED = [PUNCH, 120, FOE_DMG, 170, true], KICKED = [KICK, 120, FOE_DMG, 290, true], mine = throws();
  assert.deepEqual(mine.out, [PUNCHED, PUNCHED, KICKED, PUNCHED, PUNCHED, KICKED]);
  const none = throws(() => false); // an officer, a paramedic
  assert.deepEqual(none.out, Array(6).fill(PUNCHED));
  assert.deepEqual(mine.began, none.began, "the same rhythm");
});

// A stand-in for cops.mjs: `p`, held by the police, fights him; `says` is what his blow does to them.
function arrest({ says = "hurt", ...opts } = {}) {
  const calls = [], cops = {
    takes: (q) => q === w.p && !(q.out > 0),
    blow: (q, damage, rush) => { calls.push([damage, rush]); if (says !== "block") q.energy = says === "down" ? 0 : q.energy - damage; if (says === "down") w.citizens.knockOut(q); return says; },
    rival: () => w.p,
  };
  const w = world({ limit: STUBBORN, officers: cops, untouchable: () => true, ...opts });
  w.citizens.hold(w.p, "police");
  w.p.x = w.kino.x + 20 * BODY; w.p.y = w.kino.y;
  w.calls = calls;
  return w;
}

test("his blows on an officer who fights him: what officers.blow says is what is told and heard", () => {
  for (const [says, types, told] of [["block", ["block"], ["hit"]], ["hurt", ["punch"], ["hit"]], ["down", ["punch", "down"], ["hit", "lost_to_kino"]]]) {
    const w = arrest({ says }), { p, fight } = w, { x } = p;
    fight.punch();
    w.run(90);
    assert.deepEqual(w.calls, [[PUNCH_DMG, 0]], says);
    assert.deepEqual(w.types(), ["swing", ...types], says);
    assert.ok(w.log.slice(1).every((e) => e.who === p && e.says === ""), says);
    assert.deepEqual(w.told.map(([what]) => what), told, says);
    assert.ok(Math.abs(p.x - x - (says === "hurt" ? 4 : 0)) < 1e-9, `${says}: pushed ${p.x - x}`);
    assert.deepEqual([fight.foe, fight.bar, fight.energy], [null, p, p.energy / 100], says);
    assert.equal(p.by, says === "down" ? "out" : "police", says);
    w.run(1000);
    assert.equal(fight.foe, null, says);
  }
});

test("how fast he hits is given to officers.blow", () => {
  const w = arrest();
  w.fight.punch(); w.run(300); w.p.x = w.kino.x + 20 * BODY; w.fight.punch(); w.run(100);
  assert.deepEqual(w.calls.map(([, rush]) => rush), [0, 1]);
});

test("an officer on his beat still stops the blow", () => {
  const w = world({ officers: { takes: () => false, blow: () => assert.fail("not fighting him"), rival: () => null }, untouchable: () => true });
  w.put(20 * BODY, 0);
  w.fight.punch(); w.run(100);
  assert.deepEqual([w.types(), w.p.energy, w.fight.foe], [["swing", "block"], 100, null]);
});

test("an officer out cold can be stamped on, and one who only fell does not become his foe", () => {
  const w = arrest();
  w.citizens.knockOut(w.p);
  w.fight.punch(); w.run(320);
  assert.deepEqual([w.types(), w.calls, w.p.pose], [["swing", "stomp"], [], DOWN]);
  const v = world({ limit: STUBBORN, untouchable: () => true });
  v.put(-10, 0); v.citizens.release(v.p); v.walk(-120, 0, true); v.citizens.hold(v.p); v.p.pose = DOWN;
  v.walk(0); v.fight.punch(); v.run(320);
  assert.deepEqual([v.types(), v.fight.foe, v.p.energy], [["swing", "stomp"], null, 100 - STOMP_DMG]);
});

test("on guard facing the nearest officer who fights him, and he hits him first", () => {
  const w = arrest(), { p, fight } = w;
  w.run(10);
  assert.deepEqual([fight.pose, fight.dir, fight.foe], [GUARD, 2, null]);
  p.x = w.kino.x - 61;
  w.run(10);
  assert.equal(fight.pose, NONE, "too far");
  fight.punch(); w.run(10);
  assert.equal(fight.dir, 2, "nor does a blow in the air face him");
  p.x = w.kino.x - 50; w.run(400); fight.punch(); w.run(10);
  assert.equal(fight.dir, 6, "a blow that reaches nobody faces him");
  const v = arrest({ max: 2 }), [, q] = v.people;
  v.put(0, 15, q); v.p.x = v.kino.x + 30;
  v.fight.punch(); v.run(400);
  assert.deepEqual([v.calls.length, q.energy], [1, 100]);
});

test("he stays on the officer he is at, though another comes nearer; out of reach or out of the fight, he takes the nearest", () => {
  const hit = [], out = new Set(), cops = {
    takes: (q) => !out.has(q),
    blow: (q) => { hit.push(q); return "block"; },
    rival: () => w.people.filter((q) => !out.has(q)).sort((a, b) => w.dist(a) - w.dist(b))[0] ?? null,
  };
  const w = world({ max: 2, officers: cops, untouchable: () => true }), [p, q] = w.people;
  const blow = (dp, dq) => { w.put(dp, 0, p); w.put(dq, 0, q); w.fight.punch(); w.run(400); return hit.at(-1); };
  assert.equal(blow(20, -30), p);
  assert.equal(blow(30, -20), p, "another comes nearer");
  assert.equal(blow(40, -20), q, "out of reach");
  assert.equal(blow(20, -30), q);
  out.add(q);
  assert.equal(blow(30, -20), p, "out of the fight");
});

test("flinch: hurt 250 ms, his blow cancelled", () => {
  const w = world(), { fight } = w;
  w.put(20 * BODY, 0);
  fight.punch(); w.run(40);
  fight.flinch(-1, 0); // thrown west: it came from the east
  assert.deepEqual([fight.pose, fight.dir, fight.busy], [HURT, 2, true]);
  w.run(240);
  assert.deepEqual([fight.pose, fight.dir], [HURT, 2]);
  w.run(10);
  assert.deepEqual([fight.busy, w.types(), w.p.energy], [false, ["swing"], 100]);
});
