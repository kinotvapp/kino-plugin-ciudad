import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { createCops } from "../game/cops.mjs";
import { GAP } from "../game/stance.mjs";

const { NONE, GUARD, PUNCH, HURT, DOWN } = POSE;
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ ".": KIND.ROAD, w: KIND.WALK, "~": KIND.WATER })[ch]);
const PLAZA = Array(24).fill("w".repeat(24));
const NOWHERE = { x: -100, y: -100, w: 0, h: 0 };
// As in game/cops.mjs: their blow, the wait before the first, and the least between two of different officers.
const DAMAGE = 12, FIRST_MS = 500, APART_MS = 900;

// Real citizens held as police.mjs holds its officers, in steps of `dt` ms. The officers start in a row 40 to his right.
function world({ rows = PLAZA, officers = 1, seed = 1, dt = 10, hitKino = () => true, x = 400, y = 400 } = {}) {
  const cols = rows[0].length, kinds = grid(rows), area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  const citizens = createCitizens({ cols, rows: rows.length, kinds, max: 3 });
  citizens.fill(area);
  const kino = { x, y, vx: 0, vy: 0, alive: true };
  const crew = Array.from({ length: officers }, (_, i) => {
    const p = citizens.at(i);
    citizens.hold(p, "police");
    p.x = kino.x + 40; p.y = kino.y + (i - 1) * 4;
    return { id: p.id, p, fights: true };
  });
  const w = { citizens, kinds, cols, kino, crew, p: crew[0].p, ms: 0, hits: [], flinches: [], log: [] };
  w.cops = createCops({ citizens, seed, hitKino: (damage, p) => { w.hits.push([w.ms, damage, p]); return hitKino(w); }, flinch: (dx, dy) => w.flinches.push([dx, dy]) });
  w.run = (ms, each = () => {}) => {
    for (const end = w.ms + ms; w.ms < end;) {
      w.ms += dt;
      citizens.update(dt, kino, area, NOWHERE);
      for (const { p } of crew) { p.jab = 0; p.blowMs = -1; } // fight.update
      w.cops.update(dt, kino, crew);
      for (let i = 0; i < w.cops.count; i++) w.log.push({ ...w.cops.events[i], ms: w.ms });
      each();
    }
  };
  // Runs until it holds, at most `ms`.
  w.until = (what, ms = 10000) => { for (const end = w.ms + ms; !what() && w.ms < end;) w.run(dt); assert.ok(what()); };
  return w;
}

test("two at once stand one on each side of him, and the third in front", () => {
  const w = world({ officers: 3 }), { kino, crew } = w;
  w.run(1500);
  const [a, b, c] = crew.map((m) => m.p);
  assert.ok((a.x - kino.x) * (b.x - kino.x) < 0, `${a.x} ${b.x}`);
  for (const p of [a, b]) assert.ok(Math.abs(Math.abs(p.x - kino.x) - GAP) <= 1, `${p.x - kino.x}`);
  assert.ok(Math.abs(c.y - kino.y - GAP) <= 1 && Math.abs(c.x - kino.x) <= 1, `${c.x - kino.x} ${c.y - kino.y}`);
});

test("their blows land at 120 ms for their damage, and never two too close", () => {
  const one = world(), three = world({ officers: 3 });
  let began = -1;
  one.run(3000, () => { if (began < 0 && one.p.pose === PUNCH) began = one.ms; });
  assert.ok(began >= FIRST_MS);
  assert.equal(one.hits[0][0] - began, 120);
  assert.deepEqual(one.hits[0].slice(1), [DAMAGE, one.p]);
  const [e] = one.log, [[dx, dy]] = one.flinches;
  assert.deepEqual([e.type, e.x, e.y, e.who, e.says, e.dx, e.dy], ["hurt", 400, 400, null, "", dx, dy]);
  assert.ok(Math.abs(Math.hypot(dx, dy) - 1) < 1e-9 && dx < 0);
  one.run(17000);
  three.run(20000);
  for (let i = 1; i < three.hits.length; i++) assert.ok(three.hits[i][0] - three.hits[i - 1][0] >= APART_MS, `${three.hits[i - 1][0]} ${three.hits[i][0]}`);
  assert.ok(three.hits.length > one.hits.length, `${three.hits.length} ${one.hits.length}`);
});

test("no event nor flinch when he cannot be hurt, and no hit beyond 34", () => {
  const w = world({ hitKino: () => false });
  w.run(3000);
  assert.ok(w.hits.length > 0);
  assert.deepEqual([w.log, w.flinches], [[], []]);
  const n = w.hits.length;
  w.until(() => w.p.pose === PUNCH);
  w.kino.x -= 60;
  w.run(150);
  assert.equal(w.hits.length, n);
});

test("his blow hurts an officer, who may stop it, never three in a row; the last one knocks them out", () => {
  let most = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const w = world({ seed }), { p, cops } = w;
    w.run(400);
    assert.equal(p.energy, 100);
    assert.equal(cops.takes(p), true);
    let row = 0, result = "";
    while (result !== "down") {
      w.until(() => p.pose === GUARD);
      const energy = p.energy;
      result = cops.blow(p, 11, 1);
      row = result === "block" ? row + 1 : 0;
      most = Math.max(most, row);
      assert.equal(p.energy, result === "block" ? energy - 1 : result === "hurt" ? energy - 11 : 0);
      if (result === "down") assert.ok(energy <= 11);
      if (result === "block") assert.ok(energy > 11, `stopped the one that finishes them, at ${energy}`);
    }
    assert.ok(p.out > 0 && p.pose === DOWN);
    assert.equal(cops.takes(p), false);
    assert.equal(cops.rival(400, 400), null);
  }
  assert.equal(most, 2);
});

test("a stopped blow is answered; one that hurts cancels theirs", () => {
  const w = world(), { p, cops } = w;
  w.run(400);
  while (cops.blow(p, 1, 1) !== "block") w.run(1000);
  assert.deepEqual([p.pose, p.blowMs], [PUNCH, 0]);
  w.run(60);
  assert.ok(p.jab < 0, `rocked back into the answer: ${p.jab}`);
  const n = w.hits.length;
  assert.equal(cops.blow(p, 11, 0), "hurt"); // not on guard: nothing is stopped
  w.run(100);
  assert.deepEqual([p.pose, p.blowMs, w.hits.length], [HURT, -1, n]);
  assert.ok(p.jab < 0);
});

test("hurt, they stand up on guard after 200 ms, still held by the police", () => {
  const w = world(), { p, cops, citizens } = w;
  w.run(400);
  p.pose = NONE; // caught off it
  assert.equal(cops.blow(p, 11, 0), "hurt");
  const held = () => assert.ok(citizens.held(p) && p.by === "police");
  w.run(190, () => { held(); assert.equal(p.pose, HURT); });
  w.run(10, held);
  assert.equal(p.pose, GUARD);
  assert.equal(cops.rival(400, 400), p);
});

for (const [name, leave] of [
  ["off the fight", (w) => { w.crew[0].fights = false; }],
  ["gone from the crew", (w) => { w.crew.length = 0; }],
  ["recycled", (w) => { w.p.id += 1; }],
  ["with him on the ground", (w) => { w.kino.alive = false; }],
]) test(`${name}, nobody is left in a pose`, () => {
  const w = world(), { p, cops } = w;
  w.until(() => p.pose === PUNCH);
  leave(w);
  w.run(10);
  assert.deepEqual([p.pose, p.jab, p.blowMs, p.by], [NONE, 0, -1, "police"]);
  assert.equal(cops.rival(400, 400), null);
  const at = [p.x, p.y];
  p.pose = GUARD; // whoever poses them next keeps it
  w.run(1000);
  assert.deepEqual([p.pose, p.x, p.y], [GUARD, ...at]);
});

test("reset: everybody out of their pose, now", () => {
  const w = world({ officers: 2 });
  w.run(600);
  w.cops.reset();
  for (const { p } of w.crew) assert.deepEqual([p.pose, p.jab, p.blowMs], [NONE, 0, -1]);
  assert.equal(w.cops.takes(w.p), false);
});

test("an officer run over in the middle of it (citizens.knockOut from outside) is dropped and the others go on", () => {
  const w = world({ officers: 3 }), { p, cops, citizens } = w;
  w.run(1500);
  citizens.knockOut(p);
  assert.equal(cops.takes(p), false);
  const n = w.hits.length;
  w.run(5000, () => assert.equal(p.pose, DOWN));
  assert.ok(w.hits.length > n && w.hits.slice(n).every(([, , who]) => who !== p));
});

test("they never step off the pavement after him, nor into the water", () => {
  for (const edge of [".", "~"]) {
    // Pavement is columns 0 to 12, x below 416; a pond or a street from there, and a corner of it to walk round.
    const rows = Array.from({ length: 24 }, (_, r) => (r === 13 ? "w".repeat(10) + edge.repeat(14) : "w".repeat(13) + edge.repeat(11)));
    const w = world({ rows, officers: 3, x: 408, y: 400 }), { kino, kinds, cols, citizens } = w;
    for (const { p } of w.crew) p.x = 380;
    const dry = () => { for (const { p } of w.crew) assert.ok(citizens.held(p) && kinds[Math.floor(p.y / 32) * cols + Math.floor(p.x / 32)] === KIND.WALK, `${edge} ${p.x} ${p.y}`); };
    w.run(2000, dry);
    for (const [x, y] of [[414, 414], [300, 440], [414, 470], [314, 400]]) { kino.x = x; kino.y = y; w.run(2000, dry); }
  }
});

test("into the street after him when he is in it", () => {
  const w = world({ rows: Array(24).fill("w".repeat(12) + ".".repeat(12)), officers: 2, x: 420 });
  for (const { p } of w.crew) p.x = 370;
  w.run(1500);
  assert.ok(w.crew.every(({ p }) => p.x > 384), w.crew.map(({ p }) => p.x).join(" "));
});

test("the same at 60 and 25 frames a second", () => {
  const [fast, slow] = [1000 / 60, 40].map((dt) => { const w = world({ officers: 3, dt }); w.run(60000); return w.hits.length; });
  assert.ok(Math.abs(fast - slow) < 0.1 * Math.max(fast, slow), `${fast} ${slow}`);
});

test("hit in turn while they cover up, two different officers never land too close, answers included", () => {
  let stopped = 0, turns = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const w = world({ officers: 3, seed }), { crew, cops, hits } = w;
    let n = 0;
    w.run(20000, () => {
      if (w.ms % 300) return;
      const { p } = crew[n++ % 3];
      assert.equal(cops.takes(p), true);
      if (cops.blow(p, 11, 1) === "block") stopped++;
      p.energy = 100;
    });
    for (let i = 1; i < hits.length; i++) {
      if (hits[i][2] === hits[i - 1][2]) continue;
      turns++;
      assert.ok(hits[i][0] - hits[i - 1][0] >= APART_MS, `seed ${seed}: ${hits[i - 1][0]} ${hits[i][0]}`);
    }
  }
  assert.ok(stopped > 0 && turns > 0, `${stopped} ${turns}`);
});

test("one pushed into the water and one taken by somebody else leave the fight, and the third goes on", () => {
  // Water from column 15, x 480.
  const w = world({ rows: Array(24).fill("w".repeat(15) + "~".repeat(9)), officers: 3 }), { crew, cops, citizens, hits } = w;
  const [sunk, taken, left] = crew.map((m) => m.p);
  w.until(() => sunk.pose === PUNCH);
  citizens.move(sunk, 100, 0); // as a push of fight.mjs
  citizens.hold(taken); // as who is run over
  for (const p of [sunk, taken]) {
    assert.equal(citizens.held(p) && p.by === "police", false);
    assert.equal(cops.takes(p), false);
  }
  const n = hits.length;
  w.run(5000, () => {
    assert.equal(taken.pose, NONE);
    assert.equal(cops.takes(sunk) || cops.takes(taken), false);
    assert.equal(cops.rival(w.kino.x, w.kino.y), left);
  });
  assert.ok(hits.length > n && hits.slice(n).every(([, , p]) => p === left));
});
