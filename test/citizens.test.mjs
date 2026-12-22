import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND, cityKinds, createCitizens, cellOf, mirrored } from "../game/citizens.mjs";

const { SOLID, ROAD, WALK, CROSS } = KIND;
const url = new URL("../game/assets/city.tmj", import.meta.url);
const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const kinds = cityKinds(map);
const N = map.cols, SIZE = N * 32;
const ALL = { x: 0, y: 0, w: SIZE, h: SIZE };
const NONE = { x: -100, y: -100, w: 0, h: 0 };
const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
const AWAY = { x: 9000, y: 9000, w: 100, h: 100 };

const city = (opts) => createCitizens({ cols: N, rows: map.rows, kinds, ...opts });
// The pool is private: order() is the public list of active people, plus Kino.
const people = (c) => c.order(FAR).filter((p) => p !== FAR);
const kindAt = (k, cols, x, y) => k[Math.floor(y / 32) * cols + Math.floor(x / 32)];
const snap = (c) => people(c).map((p) => [p.id, p.look, p.x, p.y]).sort((a, b) => a[0] - b[0]);

// 8x8 grid (one sector) from rows of "#" solid, "." road, "w" walk.
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK })[ch]);
// First seed whose single neighbour has a home accepted by `ok`.
function lone(rows, ok = () => true) {
  const k = grid(rows), area = { x: 0, y: 0, w: 256, h: 256 };
  for (let seed = 1; seed < 500; seed++) {
    const c = createCitizens({ cols: 8, rows: 8, kinds: k, perSector: 1, seed });
    c.fill(area);
    if (c.count === 1 && ok(people(c)[0])) return { c, p: people(c)[0], k, area };
  }
  assert.fail("no seed gives a home");
}

// Kino placed just behind a person, heading at them, so dodges really happen.
function hunt(c, i, running) {
  const list = people(c).sort((a, b) => a.id - b.id), p = list[i % list.length];
  const a = (i % 8) * Math.PI / 4, v = running ? 160 : 80, ux = Math.cos(a), uy = Math.sin(a);
  return { x: p.x - ux * 30, y: p.y - uy * 30, vx: ux * v, vy: uy * v, running };
}
// Runs `steps` updates and checks every straight move never touches a building.
function crowd(dt, steps) {
  const c = city(), before = new Map();
  c.fill(ALL);
  let dodges = 0;
  for (let i = 0; i < steps; i++) {
    before.clear();
    for (const p of people(c)) before.set(p.id, [p.x, p.y]);
    assert.ok(before.size > 0);
    const kino = hunt(c, Math.floor(i / 7), i % 2 === 0 || dt > 100);
    c.update(dt, kino, ALL, NONE);
    for (const p of people(c)) {
      const b = before.get(p.id);
      if (!b) continue;
      for (let s = 0; s <= 16; s++) {
        const x = b[0] + (p.x - b[0]) * s / 16, y = b[1] + (p.y - b[1]) * s / 16;
        assert.notEqual(kindAt(kinds, N, x, y), SOLID, `id ${p.id} step ${i} at ${x},${y}`);
      }
      if (kindAt(kinds, N, p.x, p.y) === ROAD) dodges++;
    }
  }
  assert.ok(dodges > 0, "nobody was ever pushed onto the road");
}

test("city kinds", () => {
  const tiles = { "0,0": { id: 1, properties: {} }, "1,0": { id: 2, properties: {} }, "2,0": { id: 5, properties: {} }, "3,0": { id: 3, properties: {} },
    "4,0": { id: 0, properties: {} }, "5,0": { id: 6, properties: { solid: true } }, "6,0": { id: 1, properties: {} } };
  const fake = { cols: 7, rows: 1, tileAt: (l, c, r) => l === "ground" ? tiles[c + "," + r] : c === 6 ? { id: 8, properties: {} } : null };
  assert.deepEqual([...cityKinds(fake)], [WALK, WALK, WALK, CROSS, ROAD, SOLID, SOLID]);
  for (const k of [SOLID, ROAD, WALK, CROSS]) assert.ok(kinds.includes(k), "city lacks kind " + k);
});

test("same seed, same neighbours", () => {
  const area = { x: 200, y: 200, w: 600, h: 600 };
  const a = city(), b = city();
  a.fill(area); b.fill(area);
  const first = snap(a);
  assert.ok(first.length > 5);
  assert.deepEqual(snap(b), first);
  a.update(16, FAR, AWAY, NONE);
  assert.equal(a.count, 0);
  a.fill(area);
  assert.deepEqual(snap(a), first);
  const other = city({ seed: 2 });
  other.fill(area);
  assert.notDeepEqual(snap(other), first);
});

test("stays off buildings and roads", () => {
  const c = city();
  c.fill(ALL);
  const n = c.count, start = snap(c);
  assert.ok(n > 30);
  for (let i = 0; i < 3750; i++) {
    c.update(16, FAR, ALL, NONE);
    for (const p of people(c)) {
      const k = kindAt(kinds, N, p.x, p.y);
      assert.ok(k === WALK || k === CROSS, `id ${p.id} on kind ${k} at step ${i}`);
    }
  }
  assert.equal(c.count, n);
  assert.notDeepEqual(snap(c), start, "nobody walked");
});

test("appears only off screen, never over the limit", () => {
  const c = city(), view = { x: 0, y: 300, w: 400, h: 300 }, area = { x: 0, y: 0, w: 800, h: 700 };
  const place = () => { area.x = view.x - 200; area.y = view.y - 200; };
  place();
  c.fill(area);
  let ids = new Set(people(c).map((p) => p.id)), dir = 1, appeared = 0;
  for (let i = 0; i < 1875; i++) {
    view.x += dir * 160 * 0.016;
    if (view.x > SIZE - view.w || view.x < 0) { dir = -dir; view.y += 250; }
    place();
    c.update(16, FAR, area, view);
    assert.ok(c.count <= 64);
    const now = new Set();
    for (const p of people(c)) {
      now.add(p.id);
      if (ids.has(p.id)) continue;
      appeared++;
      assert.ok(p.x < view.x || p.x >= view.x + view.w || p.y < view.y || p.y >= view.y + view.h, `id ${p.id} popped in on screen`);
    }
    ids = now;
  }
  assert.ok(appeared > 20, "only " + appeared + " appeared");
});

test("lowering the limit removes nobody at once", () => {
  const c = city();
  c.fill(ALL);
  assert.equal(c.count, 64);
  c.limit = 16;
  assert.equal(c.limit, 16);
  c.update(300, FAR, ALL, NONE);
  assert.equal(c.count, 64);
  c.update(300, FAR, AWAY, NONE);
  c.update(300, FAR, ALL, NONE);
  assert.ok(c.count > 0 && c.count <= 16);
  c.limit = 1;
  assert.equal(c.limit, 16);
  c.limit = 999;
  assert.equal(c.limit, 64);
  const none = city({ max: 0 });
  none.fill(ALL);
  none.update(300, FAR, ALL, NONE);
  assert.equal(none.limit, 0);
  assert.equal(none.count, 0);
});

const PLAZA = Array(8).fill("wwwwwwww");
const middle = (p) => p.x > 64 && p.x < 192 && p.y > 64 && p.y < 192;

for (const running of [false, true]) test("steps aside" + (running ? " running" : ""), () => {
  const { c, p, area } = lone(PLAZA, middle);
  const x0 = p.x, line = p.y, v = running ? 160 : 80;
  const kino = { x: p.x - (running ? 70 : 39), y: line, vx: v, vy: 0, running };
  let high = 12;
  // 32 units at 90 or 220 units/s are done within 368 or 160 ms.
  for (let i = 0; i < (running ? 10 : 23); i++) {
    c.update(16, kino, area, NONE);
    kino.x += v * 0.016;
    high = Math.max(high, p.z);
  }
  assert.ok(Math.abs(p.y - line) >= 20, "still " + Math.abs(p.y - line) + " from his line");
  assert.ok(Math.abs(p.x - x0) < 3, "moved along the line: that was walking, not dodging");
  if (running) assert.ok(high > 12 && high <= 20, "z " + high);
  else assert.equal(high, 12);
  assert.equal(p.z, 12);
});

test("returns from the road", () => {
  const rows = ["########", "########", "########", "wwwwwwww", "........", "########", "########", "########"];
  const { c, p, k, area } = lone(rows, (q) => q.x > 64 && q.x < 192);
  const kino = { x: p.x - 39, y: p.y, vx: 80, vy: 0, running: false };
  for (let i = 0; i < 25; i++) c.update(16, kino, area, NONE);
  assert.equal(kindAt(k, 8, p.x, p.y), ROAD);
  let ms = 0;
  while (kindAt(k, 8, p.x, p.y) !== WALK && ms < 5000) { c.update(16, FAR, area, NONE); ms += 16; }
  assert.equal(kindAt(k, 8, p.x, p.y), WALK);
});

// How far one 16 ms update takes a fresh plaza neighbour, with Kino placed relative to them.
// A walking dodge moves 90 * 0.016 = 1.44 units along one axis; walking moves at most 0.8.
function firstStep(dx, dy, vx, vy) {
  const { c, p, area } = lone(PLAZA, middle);
  const x = p.x, y = p.y;
  c.update(16, { x: x + dx, y: y + dy, vx, vy, running: false }, area, NONE);
  return [p.x - x, p.y - y].map((v) => Math.round(v * 100) / 100 + 0);
}

test("steps to the side already stood on", () => {
  assert.deepEqual(firstStep(-30, -8, 80, 0), [0, 1.44]); // east, person south of his line
  assert.deepEqual(firstStep(-30, 8, 80, 0), [0, -1.44]); // east, person north
  assert.deepEqual(firstStep(-8, 30, 0, -80), [1.44, 0]); // north, person east
  assert.deepEqual(firstStep(8, 30, 0, -80), [-1.44, 0]); // north, person west
});

test("no dodge when Kino is far, past or off line", () => {
  const moved = (...a) => Math.hypot(...firstStep(...a));
  assert.ok(moved(-39, 0, 80, 0) > 1.4, "control: in reach");
  assert.ok(moved(-41, 0, 80, 0) <= 0.81, "beyond 40 units");
  assert.ok(moved(30, 0, 80, 0) <= 0.81, "behind Kino");
  assert.ok(moved(-25, -22, 80, 0) <= 0.81, "more than 20 units off his line");
});

test("returns from two cells into the road", () => {
  const rows = ["########", "########", "########", "wwwwwwww", "........", "........", "########", "########"];
  const { c, p, k, area } = lone(rows, (q) => q.x > 64 && q.x < 192);
  const row = () => Math.floor(p.y / 32);
  // Kino stays on their heels until they have been pushed two rows off the sidewalk.
  for (let i = 0; i < 100 && row() !== 5; i++) c.update(16, { x: p.x - 39, y: p.y, vx: 80, vy: 0, running: false }, area, NONE);
  assert.equal(row(), 5);
  for (let ms = 0; kindAt(k, 8, p.x, p.y) !== WALK && ms < 5000; ms += 16) c.update(16, FAR, area, NONE);
  assert.equal(kindAt(k, 8, p.x, p.y), WALK);
});

test("poses", () => {
  assert.equal(cellOf({ look: 2, dir: 6, phase: 1 }), 40 + 20 + 4 + 1);
  assert.equal(cellOf({ look: 0, dir: 4, phase: 2 }), 48);
  assert.equal(mirrored({ dir: 6, phase: 1 }), true);
  assert.equal(mirrored({ dir: 0, phase: 3 }), true);
  assert.equal(mirrored({ dir: 4, phase: 3 }), true);
  assert.equal(mirrored({ dir: 0, phase: 1 }), false);
  assert.equal(mirrored({ dir: 1, phase: 3 }), false);
});

test("walking animates at 6 steps a second", () => {
  const { c, p, area } = lone(PLAZA, middle);
  assert.equal(p.phase, 0);
  const seen = [];
  for (let i = 0; i < 40; i++) { c.update(16, FAR, area, NONE); if (p.phase !== seen.at(-1)) seen.push(p.phase); }
  assert.deepEqual(seen.slice(0, 4), [0, 1, 2, 3]);
});

test("order", () => {
  const c = city(), kino = { x: 500, y: 500 };
  c.fill(ALL);
  const a = c.order(kino);
  assert.equal(a.length, c.count + 1);
  assert.ok(a.includes(kino));
  for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].y >= a[i].y);
  c.update(16, FAR, { x: 0, y: 0, w: 500, h: 500 }, NONE);
  const b = c.order(kino);
  assert.equal(b, a);
  assert.equal(b.length, c.count + 1);
});

test("Kino standing still changes nothing", () => {
  const a = city(), b = city();
  a.fill(ALL); b.fill(ALL);
  assert.ok(a.count > 30);
  const p = people(a)[0];
  const still = { x: p.x, y: p.y, vx: 0, vy: 0, running: false };
  for (let i = 0; i < 300; i++) { a.update(16, still, ALL, NONE); b.update(16, FAR, ALL, NONE); }
  assert.deepEqual(snap(a), snap(b));
  for (const q of people(a)) assert.ok([q.x, q.y, q.z, q.dir, q.phase].every(Number.isFinite));
});

test("boxed in stays put", () => {
  const rows = ["########", "########", "########", "wwwwwwww", "########", "########", "########", "########"];
  const { c, p, k, area } = lone(rows);
  const y = p.y, kino = { x: 0, y, vx: 160, vy: 0, running: true };
  for (let i = 0; i < 600; i++) {
    kino.x = p.x - 40;
    c.update(16, kino, area, NONE);
    assert.equal(kindAt(k, 8, p.x, p.y), WALK);
    assert.equal(p.y, y);
    assert.equal(p.z, 12);
  }
});

test("single-cell home", () => {
  const rows = Array(8).fill("########");
  rows[3] = "###w####";
  const { c, p, area } = lone(rows);
  const { x, y } = p;
  for (let i = 0; i < 625; i++) { c.update(16, FAR, area, NONE); assert.deepEqual([p.x, p.y, p.phase], [x, y, 0]); }
});

test("area beyond the map edge", () => {
  const c = city(), area = { x: -1000, y: -1000, w: 5000, h: 5000 };
  c.fill(area);
  for (let i = 0; i < 600; i++) c.update(16, FAR, area, NONE);
  assert.ok(c.count > 0);
  for (const p of people(c)) assert.ok(p.x >= 0 && p.y >= 0 && p.x < SIZE && p.y < SIZE);
});

test("500 ms steps never enter a building", () => crowd(500, 120));
test("16 ms dodges never cross a building", () => crowd(16, 3750));
