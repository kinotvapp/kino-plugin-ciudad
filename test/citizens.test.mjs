import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND, cityKinds, createCitizens, cellOf, mirrored } from "../game/citizens.mjs";
import { solidGrid, touchesSolid } from "../game/collide.mjs";
import { houseScene } from "../game/houses.mjs";
import { pumpCells } from "../game/shops.mjs";
import { PROPS } from "../game/props.mjs";
import { CITY_AT } from "../tools/layout.mjs";

const { SOLID, ROAD, WALK, CROSS } = KIND;
const url = new URL("../game/assets/city.tmj", import.meta.url);
const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const kinds = cityKinds(map);
const N = map.cols, SIZE = N * 32, [CX, CY] = CITY_AT;
const ALL = { x: 0, y: 0, w: SIZE, h: SIZE };
const NONE = { x: -100, y: -100, w: 0, h: 0 };
const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
const AWAY = { x: 9000, y: 9000, w: 100, h: 100 };

const city = (opts) => createCitizens({ cols: N, rows: map.rows, kinds, ...opts });
// The pool is private: order() is the public list of active people, plus Kino.
const people = (c) => c.order(FAR).filter((p) => p !== FAR);
const kindAt = (k, cols, x, y) => k[Math.floor(y / 32) * cols + Math.floor(x / 32)];
const snap = (c) => people(c).map((p) => [p.id, p.look, p.x, p.y]).sort((a, b) => a[0] - b[0]);

// 8x8 grid (one sector) from rows of "#" solid, "." road, "w" walk, "X" crosswalk.
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK, X: CROSS })[ch]);
// First seed whose single neighbour has a home accepted by `ok`.
function lone(rows, ok = () => true, mayCross = undefined) {
  const k = grid(rows), area = { x: 0, y: 0, w: 256, h: 256 };
  for (let seed = 1; seed < 500; seed++) {
    const c = createCitizens({ cols: 8, rows: 8, kinds: k, perSector: 1, seed, mayCross });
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

test("cells with pumps or thin solids are closed to people, never a sidewalk or a crosswalk", () => {
  // The grid Kino collides with, built as main.js does.
  const scene = houseScene(map.objects, { roof: [], houseWalls: [], houseRoofs: [], patios: {}, colonial: { ink: { base: [], wood: [] }, teja: {} }, civic: { signs: {} }, disc: {}, signs: {}, wall: [], covers: { cobble: {}, slab: {} }, signLine: () => ({ w: 40 }) }, PROPS, { tile: 32, floorH: 32 });
  const solids = [...scene.solids, ...(scene.water ?? [])]; // the lake's strips block Kino too
  const pumps = pumpCells(map.objects, 32), layers = map.layers.filter((L) => L.type === "tilelayer");
  const g = solidGrid(N, map.rows, 32, (c, r) => pumps.has(`${c},${r}`) || layers.some((L) => map.tileAt(L.name, c, r)?.properties.solid === true), solids);
  const closed = cityKinds(map, (c, r) => touchesSolid(g, c, r));
  for (const q of solids) assert.equal(kindAt(closed, N, q.x + q.w / 2, q.y + q.h / 2), SOLID, `solid at ${q.x},${q.y}`);
  for (const key of pumps) { const [c, r] = key.split(",").map(Number); assert.equal(closed[r * N + c], SOLID, `pump ${key}`); }
  let parkOpen = 0, parkClosed = 0;
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < N; c++) {
    const id = map.tileAt("ground", c, r)?.id, i = r * N + c;
    if (id === 1 || id === 3) assert.equal(closed[i], kinds[i], `${c},${r}`);
    if (id === 2 && c >= CX + 109) closed[i] === WALK ? parkOpen++ : parkClosed++; // the barrio starts at the city's column 109
  }
  assert.ok(parkClosed > 0 && parkOpen > parkClosed, `park grass: ${parkOpen} open, ${parkClosed} closed`);
});

test("people stand clear of the north edge of their cell, so the wall behind does not cut their heads", () => {
  const c = city({ max: 1000 });
  c.fill(ALL);
  const ys = people(c).map((p) => (p.y % 32) - 16);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [-3, 6]);
});

test("a yard with no sidewalk is closed", () => {
  // 1 sidewalk, 2 grass, 3 crosswalk, x building: the yard on the right holds grass and crosswalk only.
  const rows = ["12x23", "33x2x", "xxxx2"];
  const fake = { cols: 5, rows: 3, tileAt: (l, c, r) => (l === "ground" ? { id: Number(rows[r][c]) || 0, properties: {} } : rows[r][c] === "x" ? {} : null) };
  assert.deepEqual([...cityKinds(fake)], [WALK, WALK, SOLID, SOLID, SOLID, CROSS, CROSS, SOLID, SOLID, SOLID, SOLID, SOLID, SOLID, SOLID, SOLID]);
});

test("every walkable cell of the city leads to a sidewalk", () => {
  const seen = new Uint8Array(kinds.length), todo = [];
  const go = (i) => { if ((kinds[i] === WALK || kinds[i] === CROSS) && !seen[i]) { seen[i] = 1; todo.push(i); } };
  for (let i = 0; i < kinds.length; i++) if (map.tileAt("ground", i % N, Math.floor(i / N))?.id === 1) go(i);
  while (todo.length) {
    const i = todo.pop(), c = i % N;
    if (c > 0) go(i - 1);
    if (c < N - 1) go(i + 1);
    if (i >= N) go(i - N);
    if (i + N < kinds.length) go(i + N);
  }
  kinds.forEach((k, i) => assert.ok((k !== WALK && k !== CROSS) || seen[i], `closed cell ${i % N},${Math.floor(i / N)}`));
  assert.equal(kinds[(9 + CY) * N + 45 + CX], SOLID, "the yard at the city's 45,9");
});

test("a person recycled in the middle of a walk starts idle and clean", () => {
  const { c, p, area } = lone(PLAZA, middle);
  for (let i = 0; i < 500 && p.move !== 1; i++) c.update(16, FAR, area, NONE);
  assert.ok(p.move === 1 && p.clock > 0, "never walked");
  c.update(16, FAR, NONE, NONE);
  assert.equal(c.count, 0);
  p.wait = 1234; p.curb = 5; // what a person waiting at a crosswalk leaves behind
  c.fill(area);
  assert.equal(people(c)[0], p, "the same object is reused");
  assert.deepEqual([p.move, p.wait, p.clock, p.curb, p.phase], [0, 0, 0, -1, 0]);
});

test("same seed, same neighbours", () => {
  const area = { x: 200 + CX * 32, y: 200 + CY * 32, w: 600, h: 600 };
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
  const c = city(), west = CX * 32, east = west + 224 * 32, view = { x: west, y: 300 + CY * 32, w: 400, h: 300 }, area = { x: 0, y: 0, w: 800, h: 700 };
  const place = () => { area.x = view.x - 200; area.y = view.y - 200; };
  place();
  c.fill(area);
  let ids = new Set(people(c).map((p) => p.id)), dir = 1, appeared = 0;
  for (let i = 0; i < 1875; i++) {
    view.x += dir * 160 * 0.016;
    if (view.x > east - view.w || view.x < west) { dir = -dir; view.y += 250; }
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

test("over the limit, only people off screen leave, and at once", () => {
  const c = city(), view = { x: 0, y: 0, w: SIZE, h: CY * 32 + 1000 };
  c.fill(ALL);
  assert.equal(c.count, 64);
  const seen = () => people(c).filter((p) => p.y < CY * 32 + 990).map((p) => p.id); // 10 inside, so one step cannot take them out
  const before = seen();
  assert.ok(before.length > 4 && before.length < 30, before.length + " on screen");
  c.limit = 32;
  c.update(16, FAR, ALL, view);
  assert.equal(c.count, 32);
  for (const id of before) assert.ok(people(c).some((p) => p.id === id), `id ${id} vanished on screen`);
  c.limit = 16;
  c.update(16, FAR, ALL, ALL);
  assert.equal(c.count, 32, "everybody is on screen");
  c.update(300, FAR, ALL, NONE);
  assert.equal(c.count, 16);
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

// What main.js passes with Kino at the spawn (the city's cell 54,53) of a 20:9 screen: the camera's rect while running,
// grown by 128, and while he stands, grown by 48.
const NEAR = { x: 966 + CX * 32, y: 1292 + CY * 32, w: 1556, h: 841 }, SEEN = { x: 1208 + CX * 32, y: 1445 + CY * 32, w: 1071, h: 535 };

test("the streets fill evenly at any limit", () => {
  // Share of the people in each quarter of the area, top to bottom.
  const quarters = (max) => {
    const c = city({ max }), q = [0, 0, 0, 0];
    c.fill(NEAR);
    for (const p of people(c)) q[Math.floor((p.y - NEAR.y) / NEAR.h * 4)] += 1 / c.count;
    return q;
  };
  const all = quarters(1000);
  for (const max of [16, 32, 48]) quarters(max).forEach((v, i) => assert.ok(Math.abs(v - all[i]) < 0.12, `limit ${max}, quarter ${i}: ${v.toFixed(2)}, ${all[i].toFixed(2)} without one`));
});

test("while Kino stands still the streets stay as lively as at first", () => {
  const c = city();
  const kino = { x: 1744 + CX * 32, y: 1712 + CY * 32, vx: 0, vy: 0, running: false };
  const seen = () => people(c).filter((p) => p.x >= SEEN.x && p.x < SEEN.x + SEEN.w && p.y >= SEEN.y && p.y < SEEN.y + SEEN.h).length;
  c.fill(NEAR);
  const n = c.count, first = seen();
  assert.ok(first > 15 && n > 50);
  let sum = 0, times = 0;
  for (let ms = 0; ms < 300000; ms += 50) {
    c.update(50, kino, NEAR, SEEN);
    if (ms >= 240000) { sum += seen(); times++; }
  }
  assert.equal(c.count, n);
  assert.ok(sum / times >= first * 0.7, `${(sum / times).toFixed(1)} on screen after 4 minutes, ${first} at first`);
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
  // Kino stays on their heels, his line 9 units behind their back, until they are two rows off the sidewalk.
  for (let i = 0; i < 100 && row() !== 5; i++) c.update(16, { x: p.x - 30, y: p.y - 9, vx: 80, vy: 0, running: false }, area, NONE);
  assert.equal(row(), 5);
  for (let ms = 0; kindAt(k, 8, p.x, p.y) !== WALK && ms < 5000; ms += 16) c.update(16, FAR, area, NONE);
  assert.equal(kindAt(k, 8, p.x, p.y), WALK);
});

test("poses", () => {
  assert.equal(cellOf({ look: 2, dir: 6, phase: 1 }), 20 + 4 + 1);
  assert.equal(cellOf({ look: 0, dir: 4, phase: 2 }), 8);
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

// One row of sidewalk with a crosswalk two cells wide in the middle.
const STREET = ["########", "########", "########", "wwwXXwww", "########", "########", "########", "########"];
const onCross = (k, p) => kindAt(k, 8, p.x, p.y) === CROSS;

test("waits facing the crosswalk, asks every 300 ms, gives up after 4 s", () => {
  const asks = [];
  let ms = 0;
  const { c, p, k, area } = lone(STREET, () => true, (col, r) => { asks.push([ms, col, r]); return false; });
  const tick = () => { c.update(20, FAR, area, NONE); ms += 20; assert.ok(!onCross(k, p), "stepped on without asking"); };
  while (!asks.length && ms < 20000) tick();
  assert.ok(asks.length, "never came to the crosswalk");
  const [t0, col, r] = asks[0], east = col === 3, x = p.x;
  assert.equal(r, 3);
  assert.equal(p.dir, east ? 2 : 6);
  while (ms < t0 + 3900) { tick(); assert.deepEqual([p.x, p.phase, p.dir], [x, 0, east ? 2 : 6]); }
  const first = asks.length;
  assert.ok(first >= 11 && first <= 14, first + " asks in 3.9 s");
  for (let i = 1; i < first; i++) assert.ok(asks[i][0] - asks[i - 1][0] >= 300, "asked after " + (asks[i][0] - asks[i - 1][0]));
  while (ms < t0 + 4300) tick();
  assert.ok(east ? p.x < x : p.x > x, "still waiting");
});

test("crosses as soon as it is safe", () => {
  let ok = false, asks = 0;
  const { c, p, k, area } = lone(STREET, () => true, () => { asks++; return ok; });
  for (let i = 0; i < 2000 && !asks; i++) c.update(16, FAR, area, NONE);
  for (let i = 0; i < 60; i++) c.update(16, FAR, area, NONE);
  assert.ok(asks > 1 && !onCross(k, p));
  ok = true;
  for (let i = 0; i < 70 && !onCross(k, p); i++) c.update(16, FAR, area, NONE);
  assert.ok(onCross(k, p));
});

test("no turning on a crosswalk", () => {
  // Three cells deep, so there is room to turn or to go diagonally.
  const rows = ["wwwXXwww", "wwwXXwww", "wwwXXwww", "########", "########", "########", "########", "########"];
  let crossings = 0;
  for (let seed = 1; seed < 40; seed++) {
    const k = grid(rows), c = createCitizens({ cols: 8, rows: 8, kinds: k, seed }), area = { x: 0, y: 0, w: 256, h: 256 };
    c.fill(area);
    const from = new Map();
    for (let i = 0; i < 3000; i++) {
      c.update(16, FAR, area, NONE);
      for (const p of people(c)) {
        const on = onCross(k, p), at = from.get(p.id);
        if (on && !at) from.set(p.id, { y: p.y, west: p.x < 128 });
        else if (on) assert.ok(Math.abs(p.y - at.y) < 1e-9, "turned on the crosswalk");
        else if (at) { assert.equal(p.x > 128, at.west, "turned back"); from.delete(p.id); crossings++; }
      }
    }
  }
  assert.ok(crossings > 100, "only " + crossings);
});

test("nobody steps onto a crosswalk with no sidewalk at its far end", () => {
  const { c, p, k, area } = lone(["########", "########", "########", "#wwwXX.#", "########", "########", "########", "########"]);
  const xs = new Set();
  for (let i = 0; i < 3000; i++) { c.update(16, FAR, area, NONE); assert.ok(!onCross(k, p)); xs.add(Math.floor(p.x / 32)); }
  assert.deepEqual([...xs].sort(), [1, 2, 3]);
});

test("a dodge does not ask", () => {
  let asks = 0;
  const rows = ["########", "########", "########", "wwwwwwww", "XXXXXXXX", "XXXXXXXX", "########", "########"];
  const { c, p, k, area } = lone(rows, (q) => q.x > 64 && q.x < 192, () => { asks++; return false; });
  const kino = { x: p.x - 30, y: p.y - 9, vx: 60, vy: 0, running: false };
  for (let i = 0; i < 18; i++) c.update(16, kino, area, NONE);
  assert.ok(onCross(k, p));
  assert.equal(asks, 0);
});

test("pushed away from the curb, they start over from where they land", () => {
  const rows = ["wwwXXwww", "wwwXXwww", "wwwXXwww", "wwwXXwww", "wwwXXwww", "########", "########", "########"];
  let pushed = 0;
  for (let n = 0; n < 40; n++) {
    let asked = false, ok = false, skip = n;
    const { c, p, k, area } = lone(rows, () => skip-- <= 0, () => { asked = true; return ok; });
    for (let i = 0; i < 1500 && !(asked && p.move === 0 && p.y > 64 && p.y < 96); i++) { asked = false; c.update(16, FAR, area, NONE); }
    if (!asked) continue; // never waited in the middle row
    const y = p.y, east = p.dir === 2 ? 1 : -1;
    const kino = { x: p.x - east * 30, y, vx: east * 60, vy: 0, running: false };
    for (let i = 0; i < 30; i++) c.update(16, kino, area, NONE);
    assert.ok(Math.abs(p.y - y) > 20, "not pushed");
    pushed++;
    for (let i = 0; i < 40; i++) c.update(16, FAR, area, NONE);
    ok = true;
    for (let i = 0; i < 1000 && !onCross(k, p); i++) {
      const before = p.y;
      c.update(16, FAR, area, NONE);
      if (onCross(k, p)) assert.ok(Math.abs(before - p.y) < 1e-9, "went onto the crosswalk at an angle");
    }
  }
  assert.ok(pushed > 10, "only " + pushed);
});

test("squeezed against a wall by the crosswalk, they still cross it straight", () => {
  // Walls both sides of the sidewalk, a crosswalk three cells deep: room to turn on it.
  const rows = ["########", "########", "###XX###", "wwwXXwww", "###XX###", "########", "########", "########"];
  let slanted = 0;
  for (let n = 0; n < 40; n++) {
    let asked = false, ok = false, skip = n;
    const { c, p, k, area } = lone(rows, () => skip-- <= 0, () => { asked = true; return ok; });
    for (let i = 0; i < 1500 && !asked; i++) c.update(16, FAR, area, NONE);
    if (!asked) continue;
    const y = p.y, east = p.dir === 2 ? 1 : -1, side = n & 1 ? 1 : -1;
    // His line 3 units to one side of them: they tuck against the wall on the other.
    for (let i = 0; i < 20; i++) c.update(16, { x: p.x - east * 30, y: y - side * 3, vx: east * 60, vy: 0, running: false }, area, NONE);
    assert.ok(Math.abs(p.y - 112) >= 11 - 1e-9, "not tucked");
    if (Math.abs(p.y - y) > 14) slanted++; // over 22.5 degrees on the next step
    ok = true;
    for (let i = 0, was = null; i < 1000; i++) {
      c.update(16, FAR, area, NONE);
      if (onCross(k, p)) { was ??= p.dir; assert.deepEqual([p.dir, Math.floor(p.y / 32)], [was & 1 ? -1 : was, 3], "turned on the crosswalk"); } else if (was !== null) break;
    }
  }
  assert.ok(slanted > 3, "only " + slanted);
});

test("at the edge of the area they turn round, on a square or before a crosswalk that leads out", () => {
  let turned = 0;
  for (const rows of [PLAZA, STREET]) for (let n = 0; n < 20; n++) {
    let skip = n;
    const { c, p } = lone(rows, (q) => q.x < 96 && skip-- <= 0), area = { x: 0, y: 0, w: 140, h: 256 };
    let last = -1;
    for (let i = 0; i < 2000; i++) {
      c.update(16, FAR, area, AWAY);
      assert.equal(c.count, 1, `walked out at ${p.x},${p.y}`);
      if (last === 2 && p.dir === 6) turned++;
      last = p.dir;
    }
  }
  assert.ok(turned > 20, "only " + turned);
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

const ALLEY = ["########", "########", "########", "wwwwwwww", "########", "########", "########", "########"];
for (const running of [false, true]) test("boxed in stays in their own cell" + (running ? " running" : ""), () => {
  const { c, p, area } = lone(ALLEY, (q) => q.x > 64 && q.x < 192);
  const v = running ? 120 : 60, x = p.x, side = p.y >= 112 ? 1 : -1;
  const kino = { x: 0, y: 112, vx: v, vy: 0, running };
  for (let i = 0; i < 100; i++) {
    kino.x = p.x - 30;
    c.update(16, kino, area, NONE);
    assert.equal(Math.floor(p.y / 32), 3);
    assert.equal(p.z, 12);
  }
  // 11 units from the centre of the cell, on their own side, standing there.
  assert.deepEqual([p.x, p.y, p.phase], [x, 112 + side * 11, 0]);
  // Once he is past, they walk on.
  kino.x = p.x + 30;
  for (let i = 0; i < 30; i++) c.update(16, kino, area, NONE);
  assert.ok(p.x !== x && p.phase !== 0, "still tucked");
});

test("never cuts across Kino when a wall is on their side", () => {
  // Two cells wide, wall north: only the south cell is open.
  const rows = ["########", "########", "########", "wwwwwwww", "wwwwwwww", "########", "########", "########"];
  const at = (off) => {
    const { c, p, area } = lone(rows, (q) => q.x > 64 && q.x < 192 && q.y < 128);
    const line = p.y + off, kino = { x: p.x - 39, y: line, vx: 60, vy: 0, running: false };
    let low = p.y, moved = false;
    for (let i = 0; i < 40; i++) {
      const y = p.y;
      c.update(16, kino, area, NONE);
      kino.x += 0.96;
      low = Math.max(low, p.y);
      moved ||= Math.abs(p.y - y) > 0.9;
    }
    return { crossed: low >= line, moved };
  };
  assert.deepEqual(at(7), { crossed: true, moved: true }, "control: 7 units aside may cross");
  for (const off of [8.5, 12, 16, 19]) assert.deepEqual(at(off), { crossed: false, moved: true }, off + " aside");
});

test("more than 8 aside never crosses his line, whatever his heading", () => {
  const c = city();
  c.fill(ALL);
  const checked = new Set();
  for (let i = 0; i < 6000; i++) {
    const list = people(c), p = list[i % list.length], a = i * 0.7, ux = Math.cos(a), uy = Math.sin(a);
    const off = (i % 2 ? 1 : -1) * (8.1 + i % 11);
    if (p.move === 2 || p.move === 3) { c.update(16, FAR, ALL, NONE); continue; }
    const kino = { x: p.x - ux * 30 + uy * off, y: p.y - uy * 30 - ux * off, vx: ux * 120, vy: uy * 120, running: true };
    const side = () => ux * (p.y - kino.y) - uy * (p.x - kino.x);
    assert.ok(Math.abs(side() - off) < 1e-6);
    c.update(16, kino, ALL, NONE);
    if (p.move !== 2 && p.move !== 3) continue;
    checked.add(i);
    for (let k = 0; k < 25 && p.move === 2; k++) {
      assert.ok(side() * off > 0, `step ${i}: ${off} aside, now ${side()}`);
      c.update(16, FAR, ALL, NONE);
    }
  }
  assert.ok(checked.size > 1000, "only " + checked.size + " dodges");
});

test("no dodging to and fro between two walls", () => {
  const rows = Array(8).fill("###ww###"), k = grid(rows), area = { x: 0, y: 0, w: 256, h: 256 };
  let dodgers = 0;
  for (let seed = 1; seed < 200; seed++) {
    const c = createCitizens({ cols: 8, rows: 8, kinds: k, seed });
    c.fill(area);
    const starts = new Map(people(c).map((p) => [p.id, []])), last = new Map(people(c).map((p) => [p.id, [p.x, p.y, false]]));
    const kino = { x: 128, y: 300, vx: 0, vy: -120, running: true };
    for (let ms = 0; ms < 3000; ms += 16) {
      c.update(16, kino, area, NONE);
      kino.y -= 1.92;
      for (const p of people(c)) {
        const b = last.get(p.id);
        if (!b) continue;
        const fast = Math.hypot(p.x - b[0], p.y - b[1]) > 0.81; // faster than any walk (50 * 0.016)
        if (fast && !b[2]) starts.get(p.id).push(ms);
        last.set(p.id, [p.x, p.y, fast]);
      }
    }
    for (const at of starts.values()) {
      if (at.length) dodgers++;
      for (let i = 2; i < at.length; i++) assert.ok(at[i] - at[i - 2] >= 1000, `seed ${seed}: dodges at ${at}`);
    }
  }
  assert.ok(dodgers > 50, "only " + dodgers + " dodged");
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
