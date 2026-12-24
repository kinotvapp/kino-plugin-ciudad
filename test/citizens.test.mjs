import { BODY } from "../game/stance.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND, OUT_MS, POSE, PER_SECTOR, cityKinds, createCitizens, cellOf, mirrored, personId, sectorOf, stand, walked, walkStep, STILL_MS } from "../game/citizens.mjs";
import { dressAmong, outfitKey } from "../game/clothes.mjs";
import { solidGrid, touchesSolid, coverOf } from "../game/collide.mjs";
import { HABIT, createHabits } from "../game/habits.mjs";
import { houseScene } from "../game/houses.mjs";
import { pumpCells } from "../game/shops.mjs";
import { PROPS } from "../game/props.mjs";
import { dirIndex } from "../game/walker.mjs";
import { CITY_AT } from "../tools/layout.mjs";
import { standIn } from "../tools/settle_people.mjs";

const { SOLID, ROAD, WALK, CROSS, WATER } = KIND;
const url = new URL("../game/assets/city.tmj", import.meta.url);
const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const kinds = cityKinds(map);
const N = map.cols, SIZE = N * 32, [CX, CY] = CITY_AT;
const ALL = { x: 0, y: 0, w: SIZE, h: SIZE };
const NONE = { x: -100, y: -100, w: 0, h: 0 };
const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
const AWAY = { x: 90000, y: 90000, w: 100, h: 100 };
// Places found on the map, as cells: they move when it is rearranged.
const { spawnCol, spawnRow } = map.properties, spawnX = spawnCol * 32 + 16, spawnY = spawnRow * 32 + 16;
const objects = (type) => map.objects.filter((o) => o.type === type);
const middleOf = (o) => [Math.floor((o.x + o.w / 2) / 32), Math.floor((o.y + o.h / 2) / 32)];
// The rects main.js uses around a cell of a 20:9 screen: what is seen standing, that grown by 48, and the area people live in
// (what is seen running, grown by 128).
const rects = (c, r) => [[975, 439], [1071, 535], [1556, 841]].map(([w, h]) => ({ x: c * 32 + 16 - w / 2, y: r * 32 + 16 - h / 2, w, h }));

// How many people main.js allows.
const LIMIT = Number(readFileSync(new URL("../game/main.js", import.meta.url), "utf8").match(/MAX_CITIZENS = (\d+)/)[1]);
const city = (opts) => createCitizens({ cols: N, rows: map.rows, kinds, ...opts });
// The pool is private: order() is the public list of active people, plus Kino.
const people = (c) => c.order(FAR).filter((p) => p !== FAR);
const kindAt = (k, cols, x, y) => k[Math.floor(y / 32) * cols + Math.floor(x / 32)];
const snap = (c) => people(c).map((p) => [p.id, p.look, p.x, p.y]).sort((a, b) => a[0] - b[0]);

// 8x8 grid (one sector) from rows of "#" solid, "." road, "w" walk, "X" crosswalk.
const grid = (rows) => Uint8Array.from(rows.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK, X: CROSS, "~": WATER })[ch]);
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

// Kino placed just behind a person, heading at them, so dodges really happen when he runs.
function hunt(c, i, running = true) {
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
    const kino = hunt(c, Math.floor(i / 7));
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

test("water: whatever its tile says and whatever stands in it, unless it is a building; not part of a yard", () => {
  assert.equal(WATER, 4);
  // ground ids, x building, 4 water: solid, or closed by something thin in the third column.
  const rows = ["1442", "x4x2"];
  const fake = { cols: 4, rows: 2, tileAt: (l, c, r) => (l === "ground" ? { id: Number(rows[r][c]) || 4, properties: { solid: rows[r][c] === "4" } } : rows[r][c] === "x" ? {} : null) };
  // The grass beyond it is a yard: water leads nowhere.
  assert.deepEqual([...cityKinds(fake, (c) => c === 2)], [WALK, WATER, WATER, SOLID, SOLID, WATER, SOLID, SOLID]);
});

// The grid Kino collides with and the cells open to people, built as main.js does.
const { solids, water } = houseScene(map.objects, standIn, PROPS, { tile: 32, floorH: 32 });
const wet = solidGrid(N, map.rows, 32, () => false, water); // the lake's cells; Kino walks in, people do not
const pumps = pumpCells(map.objects, 32), layers = map.layers.filter((L) => L.type === "tilelayer");
const g = solidGrid(N, map.rows, 32, (c, r) => pumps.has(`${c},${r}`) || layers.some((L) => { const q = map.tileAt(L.name, c, r); return q?.properties.solid === true && q.id !== 4; }), solids);
const closed = cityKinds(map, (c, r) => touchesSolid(g, c, r), (c, r) => coverOf(wet, c, r));

test("cells with pumps or thin solids are closed to people, never a sidewalk or a crosswalk", () => {
  closed.forEach((k, i) => { if (coverOf(wet, i % N, Math.floor(i / N)) > 0.25) assert.ok(k === SOLID || k === KIND.WATER, `under water: ${i % N},${Math.floor(i / N)}`); });
  for (const q of solids) assert.equal(kindAt(closed, N, q.x + q.w / 2, q.y + q.h / 2), SOLID, `solid at ${q.x},${q.y}`);
  for (const key of pumps) { const [c, r] = key.split(",").map(Number); assert.equal(closed[r * N + c], SOLID, `pump ${key}`); }
  const stalls = new Set(map.objects.filter((o) => o.type === "stall").map((o) => Math.floor(o.y / 32) * N + Math.floor(o.x / 32))); // people get past them: stalls.test.mjs
  let parkOpen = 0, parkClosed = 0;
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < N; c++) {
    const id = map.tileAt("ground", c, r)?.id, i = r * N + c;
    if (id === 3 || (id === 1 && !stalls.has(i))) assert.equal(closed[i], kinds[i], `${c},${r}`);
    if (id === 2 && c >= CX + 109) closed[i] === WALK ? parkOpen++ : parkClosed++; // the barrio starts at the city's column 109
  }
  assert.ok(parkClosed > 0 && parkOpen > parkClosed, `park grass: ${parkOpen} open, ${parkClosed} closed`);
});

// The city's kinds as main.js builds them, and which cells the lake reaches (its tile, or one of its rects).
function lakeside() {
  const { solids, water } = houseScene(map.objects, standIn, PROPS, { tile: 32, floorH: 32 });
  const pumps = pumpCells(map.objects, 32), layers = map.layers.filter((L) => L.type === "tilelayer");
  const g = solidGrid(N, map.rows, 32, (c, r) => pumps.has(`${c},${r}`) || layers.some((L) => { const q = map.tileAt(L.name, c, r); return q?.properties.solid === true && q.id !== 4; }), solids);
  const wet = solidGrid(N, map.rows, 32, () => false, water);
  const shore = cityKinds(map, (c, r) => touchesSolid(g, c, r), (c, r) => coverOf(wet, c, r));
  return { shore, lake: (i) => map.tileAt("ground", i % N, Math.floor(i / N))?.id === 4 || touchesSolid(wet, i % N, Math.floor(i / N)) };
}

// Walkable ground more than a quarter under water stays closed (a wall to a push); other ground the lake reaches is water to
// them, or with a quarter or less under water, open.
test("a push goes through nine sides in ten where open ground meets the lake", () => {
  const { shore, lake } = lakeside();
  let sides = 0, through = 0;
  shore.forEach((k, i) => {
    if (k !== WALK && k !== CROSS) return;
    for (const j of [i - 1, i + 1, i - N, i + N]) {
      if (!lake(j) || shore[j] === WALK || shore[j] === CROSS) continue;
      sides++;
      if (shore[j] === KIND.WATER) through++;
      else assert.ok([1, 2, 5].includes(map.tileAt("ground", j % N, Math.floor(j / N))?.id), `a wall at ${j % N},${Math.floor(j / N)}`);
    }
  });
  assert.ok(sides > 20 && through >= 0.9 * sides, `${through} of ${sides} sides`);
});

test("nobody can stand on drawn water: the lake's circles clear every spot of an open cell", () => {
  const { shore } = lakeside(), circles = map.objects.filter((o) => o.type === "lake"), jetties = map.objects.filter((o) => o.type === "jetty");
  const planks = (x, y) => jetties.some((j) => x >= j.x && x <= j.x + j.w && y >= j.y && y <= j.y + j.h);
  assert.ok(circles.length > 0);
  shore.forEach((k, i) => {
    if (k !== WALK && k !== CROSS) return;
    const cx = (i % N) * 32 + 16, cy = Math.floor(i / N) * 32 + 16;
    // A person stands at the centre, -6..6 across and -3..6 down.
    for (let x = cx - 6; x <= cx + 6; x++) for (let y = cy - 3; y <= cy + 6; y++) {
      if (!planks(x, y)) for (const o of circles) assert.ok(Math.hypot(x - o.x - o.w / 2, y - o.y - o.w / 2) >= o.w / 2, `water under ${x},${y}`);
    }
  });
});

test("ten minutes around the lake, running at them or letting them be: nobody walks in", () => {
  const { shore } = lakeside(), jetty = map.objects.find((o) => o.type === "jetty");
  const c = createCitizens({ cols: N, rows: map.rows, kinds: shore }), area = { x: jetty.x - 500, y: jetty.y - 500, w: 1100, h: 1100 };
  c.fill(area);
  assert.ok(c.count > 4, c.count + " by the lake");
  for (let i = 0; i < 37500; i++) {
    c.update(16, i % 2000 < 1000 ? FAR : hunt(c, Math.floor(i / 7), true), area, NONE);
    for (const p of people(c)) if (kindAt(shore, N, p.x, p.y) === KIND.WATER) assert.fail(`${p.id} in the water at ${p.x},${p.y}, step ${i}`);
  }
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
  const yard = (k, i) => { const c = i % N, r = Math.floor(i / N), g = map.tileAt("ground", c, r); return k === SOLID && (g?.id === 2 || g?.id === 5) && g.properties.solid !== true && !map.tileAt("buildings", c, r); };
  assert.ok(kinds.some(yard), "no closed yard");
});

test("a person recycled in the middle of a walk starts idle and clean", () => {
  const { c, p, area } = lone(PLAZA, middle);
  for (let i = 0; i < 500 && p.move !== 1; i++) c.update(16, FAR, area, NONE);
  assert.ok(p.move === 1 && p.clock > 0, "never walked");
  c.update(16, FAR, NONE, NONE);
  assert.equal(c.count, 0);
  p.wait = 1234; p.curb = 5; p.stuck = 900; p.pass = true; // what a person waiting at a crosswalk or behind somebody leaves behind
  c.fill(area);
  assert.equal(people(c)[0], p, "the same object is reused");
  assert.deepEqual([p.move, p.wait, p.clock, p.curb, p.phase, p.gait, p.stuck, p.pass], [0, 0, 0, -1, 0, -1, 0, false]);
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

test("a person's id says their sector, whatever the size of the map", () => {
  assert.ok(PER_SECTOR >= 1 && PER_SECTOR <= 4);
  assert.equal(personId(0, 0, 0), 0);
  assert.equal(personId(5, 3, 2), (3 * 64 + 5) * 4 + 2);
  const ids = new Set();
  for (let sy = 0; sy < 30; sy++) for (let sx = 0; sx < 64; sx++) for (let slot = 0; slot < 4; slot++) {
    const id = personId(sx, sy, slot);
    assert.deepEqual(sectorOf(id), { sx, sy, slot });
    ids.add(id);
  }
  assert.equal(ids.size, 30 * 64 * 4);
  const c = city({ max: 4000 });
  c.fill(ALL);
  assert.ok(c.count > 400);
  for (const p of people(c)) {
    const { sx, sy, slot } = sectorOf(p.id);
    assert.deepEqual([sx, sy], [Math.floor(p.x / 256), Math.floor(p.y / 256)]);
    assert.ok(slot < PER_SECTOR);
  }
});

test("a map too wide for the ids is refused", () => {
  const make = (cols) => createCitizens({ cols, rows: 8, kinds: new Uint8Array(cols * 8).fill(WALK), max: 4000 });
  const c = make(512), ids = new Set();
  c.fill({ x: 0, y: 0, w: 512 * 32, h: 256 });
  for (const p of people(c)) ids.add(p.id);
  assert.ok(c.count > 64 && ids.size === c.count);
  assert.throws(() => make(513), RangeError);
});

test("people keep who they are when the map grows to the east", () => {
  // 56 columns more, copied from the west of the city.
  const cols = N + 56, wide = Uint8Array.from({ length: cols * map.rows }, (_, i) => { const c = i % cols; return kinds[Math.floor(i / cols) * N + (c < N ? c : CX + c - N)]; });
  const who = (c) => new Map(people(c).map((p) => [p.id, [p.look, p.pace, p.x, p.y, p.dir]]));
  const whole = (opts) => { const c = city({ max: 4000, ...opts }); c.fill({ ...ALL, w: cols * 32 }); return who(c); };
  const before = whole({}), after = whole({ cols, kinds: wide });
  let same = 0;
  for (const [id, is] of before) if (after.has(id)) { same++; assert.deepEqual(after.get(id), is, "person " + id); }
  // Who is out depends a little on the order they come in: nobody appears too near two others.
  assert.ok(same > before.size * 0.8, `${same} of ${before.size} still there`);
  // The new streets are as busy as those they copy.
  const between = (who, from) => [...who.values()].filter(([, , x]) => x >= from * 32 && x < (from + 56) * 32).length;
  assert.ok(between(before, CX) > 100 && between(after, N) > between(before, CX) * 0.8, `${between(after, N)} in the new streets, ${between(before, CX)} in the old ones`);
  // Around the same spot, exactly the same people.
  const near = (opts) => { const c = city(opts); c.fill(NEAR); return who(c); };
  assert.deepEqual(near({ cols, kinds: wide }), near({}));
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

// Around the spawn.
const [, SEEN, NEAR] = rects(spawnCol, spawnRow);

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
  // One draw of 16 people tells little (4.6 to 10.6 on screen): six, all together no less than 90 % of them after 4 minutes.
  const kino = { x: spawnX, y: spawnY, vx: 0, vy: 0, running: false };
  let before = 0, after = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const c = city({ seed });
    const seen = () => people(c).filter((p) => p.x >= SEEN.x && p.x < SEEN.x + SEEN.w && p.y >= SEEN.y && p.y < SEEN.y + SEEN.h).length;
    c.limit = LIMIT;
    c.fill(NEAR);
    const n = c.count, first = seen();
    let sum = 0, times = 0;
    for (let ms = 0; ms < 300000; ms += 50) {
      c.update(50, kino, NEAR, SEEN);
      if (ms >= 240000) { sum += seen(); times++; }
    }
    assert.ok(n === LIMIT && c.count >= n, `seed ${seed}: ${n} at first, ${c.count} now`);
    assert.ok(sum / times >= first * 0.6, `seed ${seed}: ${(sum / times).toFixed(1)} on screen after 4 minutes, ${first} at first`);
    before += first; after += sum / times;
  }
  assert.ok(before / 6 > 5 && after >= before * 0.9, `${(after / 6).toFixed(1)} on screen after 4 minutes, ${(before / 6).toFixed(1)} at first`);
});

const PLAZA = Array(8).fill("wwwwwwww");
const middle = (p) => p.x > 64 && p.x < 192 && p.y > 64 && p.y < 192;

test("steps aside for a running Kino", () => {
  const { c, p, area } = lone(PLAZA, middle);
  const x0 = p.x, line = p.y, kino = { x: p.x - 70, y: line, vx: 160, vy: 0, running: true };
  let high = 12;
  // 32 units at 220 units/s are done within 160 ms.
  for (let i = 0; i < 10; i++) {
    c.update(16, kino, area, NONE);
    kino.x += 160 * 0.016;
    high = Math.max(high, p.z);
  }
  assert.ok(Math.abs(p.y - line) >= 20, "still " + Math.abs(p.y - line) + " from his line");
  assert.ok(Math.abs(p.x - x0) < 3, "moved along the line: that was walking, not dodging");
  assert.ok(high > 12 && high <= 20, "z " + high);
  assert.equal(p.z, 12);
});

test("nobody steps aside for a walking Kino", () => {
  const hops = (running) => {
    const c = city(); let n = 0;
    c.fill(ALL);
    for (let i = 0; i < 300; i++) { c.update(16, hunt(c, Math.floor(i / 7), running), ALL, NONE); for (let k = 0; k < c.count; k++) if (c.at(k).move === 2) n++; }
    return n;
  };
  assert.equal(hops(false), 0);
  assert.ok(hops() > 0, "control: running");
});

test("who is at ease stops for Kino when he walks up to them, looks at him, and goes on; not when he passes by, nor again soon", () => {
  // Kino comes at 80 u/s from 80 behind them, `off` to one side of their way.
  const come = (off, manner = () => null) => {
    const { c, p, area } = lone(PLAZA, middle, { manner });
    for (let i = 0; i < 400 && p.move !== 1; i++) c.update(16, FAR, area, NONE);
    const d = Math.hypot(p.tx - p.x, p.ty - p.y), ux = (p.tx - p.x) / d, uy = (p.ty - p.y) / d, kino = { x: p.x - 58 * ux - off * uy, y: p.y - 58 * uy + off * ux, vx: 80 * ux, vy: 80 * uy, running: false };
    c.update(16, kino, area, NONE);
    return { c, p, area, kino };
  };
  const { c, p, area, kino } = come(0), at = [p.x, p.y];
  assert.equal(p.dir, Math.round(Math.atan2(kino.x - p.x, kino.y - p.y) / (Math.PI / 4) + 8) % 8, "not looking at him");
  for (let ms = 0; ms < 2900; ms += 16) c.update(16, { ...kino, vx: 0, vy: 0 }, area, NONE);
  assert.deepEqual([p.x, p.y], at, "does not wait");
  let far = 0;
  for (let ms = 0; ms < 9000; ms += 16) { c.update(16, { ...kino, x: p.x + kino.x - at[0], y: p.y + kino.y - at[1] }, area, NONE); far = Math.max(far, Math.hypot(p.x - at[0], p.y - at[1])); }
  assert.ok(far > 20, "stops for him again and again");
  assert.equal(come(40).p.glare, 0, "he only passes by");
});

test("who has hopped off his line once does not hop again when he turns to them", () => {
  const { c, p, area } = lone(PLAZA, middle);
  let hops = 0, was = 0;
  for (let ms = 0; ms < 5000; ms += 16) { c.update(16, { x: p.x - 40, y: p.y, vx: 160, vy: 0, running: true }, area, NONE); if (p.move === 2 && was !== 2) hops++; was = p.move; }
  assert.equal(hops, 1);
});

test("returns from the road", () => {
  const rows = ["########", "########", "########", "wwwwwwww", "........", "########", "########", "########"];
  const { c, p, k, area } = lone(rows, (q) => q.x > 64 && q.x < 192);
  const kino = { x: p.x - 39, y: p.y, vx: 160, vy: 0, running: true };
  for (let i = 0; i < 10; i++) c.update(16, kino, area, NONE);
  assert.equal(kindAt(k, 8, p.x, p.y), ROAD);
  let ms = 0;
  while (kindAt(k, 8, p.x, p.y) !== WALK && ms < 5000) { c.update(16, FAR, area, NONE); ms += 16; }
  assert.equal(kindAt(k, 8, p.x, p.y), WALK);
});

// How far one 16 ms update takes a fresh plaza neighbour, with Kino placed relative to them.
// A dodge moves 220 * 0.016 = 3.52 units along one axis; walking moves at most 0.8.
function firstStep(dx, dy, vx, vy) {
  const { c, p, area } = lone(PLAZA, middle);
  const x = p.x, y = p.y;
  c.update(16, { x: x + dx, y: y + dy, vx, vy, running: true }, area, NONE);
  return [p.x - x, p.y - y].map((v) => Math.round(v * 100) / 100 + 0);
}

test("steps to the side already stood on", () => {
  assert.deepEqual(firstStep(-30, -8, 160, 0), [0, 3.52]); // east, person south of his line
  assert.deepEqual(firstStep(-30, 8, 160, 0), [0, -3.52]); // east, person north
  assert.deepEqual(firstStep(-8, 30, 0, -160), [3.52, 0]); // north, person east
  assert.deepEqual(firstStep(8, 30, 0, -160), [-3.52, 0]); // north, person west
});

test("no dodge when Kino is far, past or off line", () => {
  const moved = (...a) => Math.hypot(...firstStep(...a));
  assert.ok(moved(-71, 0, 160, 0) > 3.5, "control: in reach");
  assert.ok(moved(-73, 0, 160, 0) <= 0.81, "beyond 72 units");
  assert.ok(moved(30, 0, 160, 0) <= 0.81, "behind Kino");
  assert.ok(moved(-25, -22, 160, 0) <= 0.81, "more than 20 units off his line");
});

test("returns from two cells into the road", () => {
  const rows = ["########", "########", "########", "wwwwwwww", "........", "........", "########", "########"];
  const { c, p, k, area } = lone(rows, (q) => q.x > 64 && q.x < 192);
  const row = () => Math.floor(p.y / 32);
  // Kino stays on their heels, his line 9 units behind their back, until they are two rows off the sidewalk.
  for (let i = 0; i < 100 && row() !== 5; i++, p.hopped = 0) c.update(16, { x: p.x - 30, y: p.y - 9, vx: 160, vy: 0, running: true }, area, NONE);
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
  const kino = { x: p.x - 30, y: p.y - 9, vx: 120, vy: 0, running: true };
  for (let i = 0; i < 8; i++) c.update(16, kino, area, NONE);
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
    const kino = { x: p.x - east * 30, y, vx: east * 120, vy: 0, running: true };
    for (let i = 0; i < 10; i++) c.update(16, kino, area, NONE);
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
    for (let i = 0; i < 20; i++) c.update(16, { x: p.x - east * 30, y: y - side * 3, vx: east * 120, vy: 0, running: true }, area, NONE);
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
  const some = people(c)[0]; // around somebody, so that not everybody leaves
  c.update(16, FAR, { x: some.x - 250, y: some.y - 250, w: 500, h: 500 }, NONE);
  assert.ok(c.count > 0 && c.count < a.length - 1);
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
test("boxed in stays in their own cell", () => {
  const { c, p, area } = lone(ALLEY, (q) => q.x > 64 && q.x < 192);
  const x = p.x, side = p.y >= 112 ? 1 : -1;
  const kino = { x: 0, y: 112, vx: 120, vy: 0, running: true };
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
    const line = p.y + off, kino = { x: p.x - 39, y: line, vx: 120, vy: 0, running: true };
    let low = p.y, moved = false;
    for (let i = 0; i < 20; i++) {
      const y = p.y;
      c.update(16, kino, area, NONE);
      kino.x += 1.92;
      low = Math.max(low, p.y);
      moved ||= Math.abs(p.y - y) > 0.9;
    }
    return { crossed: low >= line, moved };
  };
  assert.deepEqual(at(7), { crossed: true, moved: true }, "control: 7 units aside may cross");
  for (const off of [8.5, 11.5]) assert.deepEqual(at(off), { crossed: false, moved: true }, off + " aside");
  for (const off of [14, 19]) assert.deepEqual(at(off), { crossed: false, moved: false }, off + " aside: he passes beside them");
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
  // The streets reach the west and the east edge of the map; north and south of them there are woods.
  for (const x of [-1000, SIZE - 4000]) {
    const c = city(), area = { x, y: CY * 32, w: 5000, h: 5000 };
    let gap = Infinity;
    c.fill(area);
    for (let i = 0; i < 600; i++) {
      c.update(16, FAR, area, NONE);
      for (const p of people(c)) {
        gap = Math.min(gap, p.x, SIZE - p.x);
        assert.ok(p.x >= 0 && p.y >= 0 && p.x < SIZE && p.y < map.rows * 32);
      }
    }
    assert.ok(gap < 160, `nobody nearer than ${gap} to the edge`);
  }
});

test("500 ms steps never enter a building", () => crowd(500, 120));
test("16 ms dodges never cross a building", () => crowd(16, 3750));

test("fight cells: five views and one lying down, after the walking ones", () => {
  assert.deepEqual(POSE, { NONE: 0, GUARD: 1, PUNCH: 2, HURT: 3, DOWN: 4, KICK: 5 });
  const at = (pose) => [0, 1, 2, 3, 4, 5, 6, 7].map((dir) => cellOf({ look: 2, dir, phase: 3, pose }) - (608 + 2 * 16));
  assert.deepEqual(at(POSE.GUARD), [0, 3, 6, 9, 12, 9, 6, 3]);
  assert.deepEqual(at(POSE.PUNCH), [1, 4, 7, 10, 13, 10, 7, 4]);
  assert.deepEqual(at(POSE.HURT), [2, 5, 8, 11, 14, 11, 8, 5]);
  assert.deepEqual(at(POSE.DOWN), Array(8).fill(15));
  assert.equal(cellOf({ look: 2, dir: 6, phase: 1, pose: POSE.NONE }), 25);
  // The third step mirrors the walk seen from the front or the back, never a fight pose.
  for (const pose of [POSE.GUARD, POSE.PUNCH, POSE.HURT, POSE.DOWN]) {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((dir) => mirrored({ dir, phase: 3, pose })), [false, false, false, false, false, true, true, true]);
  }
});

// A sidewalk one cell deep and 32 long, with whoever lives on it; `rows` may replace it.
function promenade(rows = ["#".repeat(32), "w".repeat(32), "#".repeat(32)], opts = {}) {
  const k = grid(rows), cols = rows[0].length, area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  for (let seed = 1; seed < 500; seed++) {
    const c = createCitizens({ cols, rows: rows.length, kinds: k, perSector: 1, seed, ...opts });
    c.fill(area);
    if (!c.count) continue;
    const p = people(c).sort((a, b) => a.x - b.x)[0];
    return { c, p, k, cols, area, tick: (ms, kino = FAR, dt = 16) => { for (let t = 0; t < ms; t += dt) c.update(dt, kino, area, NONE); } };
  }
  assert.fail("no seed gives a home");
}
// Holds a person and puts them at a point.
function put(c, p, x, y) { c.hold(p); p.x = x; p.y = y; }

test("nearest active person in reach", () => {
  const c = city(), x = spawnX, y = spawnY;
  c.fill(NEAR);
  const [[d0, p0], [d1, p1]] = people(c).map((p) => [Math.hypot(p.x - x, p.y - y), p]).sort((a, b) => a[0] - b[0]);
  assert.equal(c.nearest(x, y, d0 + 0.01), p0);
  assert.equal(c.nearest(x, y, d0 - 0.01), null);
  assert.equal(c.nearest(x, y, d1 + 0.01, p0), p1);
  assert.equal(c.nearest(x, y, d1 - 0.01, p0), null);
  c.hold(p0);
  assert.equal(c.nearest(x, y, d0 + 0.01), p0, "held people too");
  p0.pose = POSE.DOWN;
  assert.equal(c.nearest(x, y, d1 + 0.01), p1, "not somebody lying on the ground");
  c.update(16, FAR, AWAY, NONE);
  assert.equal(c.nearest(x, y, 1e6), null, "everybody left");
});

test("everybody active can be listed", () => {
  const c = city();
  c.fill(NEAR);
  assert.ok(c.count > 10);
  assert.deepEqual(new Set(Array.from({ length: c.count }, (_, i) => c.at(i))), new Set(people(c)));
});

test("who stands on a street cell: road or crosswalk", () => {
  const { c, p } = promenade(["########", "wwwwwwww", "XXXXXXXX", "........"]);
  for (const [y, street] of [[48, false], [80, true], [112, true]]) { put(c, p, p.x, y); assert.equal(c.inStreet(p), street, "at " + y); }
});

test("a held person stays put, whatever they were doing", () => {
  const still = (c, p, area, kino) => {
    c.hold(p);
    const at = [p.x, p.y, p.dir];
    assert.deepEqual([c.held(p), p.phase, p.z, p.pose], [true, 0, 12, POSE.NONE]);
    for (let i = 0; i < 400; i++) { c.update(16, kino(p), area, NONE); assert.deepEqual([p.x, p.y, p.dir, p.phase, p.z], [...at, 0, 12]); }
  };
  const chase = (p) => ({ x: p.x - 30, y: p.y - 3, vx: 120, vy: 0, running: true });
  // walking, with Kino running at them
  let { c, p, area } = lone(PLAZA, middle);
  for (let i = 0; i < 500 && p.phase === 0; i++) c.update(16, FAR, area, NONE);
  assert.ok(p.phase > 0, "never walked");
  still(c, p, area, chase);
  // in the middle of a jump
  ({ c, p, area } = lone(PLAZA, middle));
  for (let i = 0; i < 5; i++) c.update(16, chase(p), area, NONE);
  assert.ok(p.z > 14, "no jump");
  still(c, p, area, chase);
  // squeezed against a wall
  ({ c, p, area } = lone(ALLEY, (q) => q.x > 64 && q.x < 192));
  for (let i = 0; i < 40; i++) c.update(16, chase(p), area, NONE);
  still(c, p, area, chase);
  // about to cross as soon as it is safe
  let asks = 0, ok = false;
  ({ c, p, area } = lone(STREET, () => true, () => { asks++; return ok; }));
  for (let i = 0; i < 2000 && !asks; i++) c.update(16, FAR, area, NONE);
  assert.ok(asks > 0);
  ok = true;
  still(c, p, area, () => FAR);
});

test("let go, they walk on from where they stand with nothing left over", () => {
  let asked = 0;
  const { c, p, area } = lone(STREET, () => true, () => { asked++; return false; });
  for (let i = 0; i < 2000 && !asked; i++) c.update(16, FAR, area, NONE);
  for (let i = 0; i < 100; i++) c.update(16, FAR, area, NONE);
  assert.ok(asked > 3 && p.phase === 0, "not waiting at the crosswalk");
  c.hold(p);
  p.pose = POSE.HURT;
  const { x, y } = p;
  c.release(p);
  assert.deepEqual([c.held(p), p.pose, p.x, p.y, p.curb, p.wait], [false, POSE.NONE, x, y, -1, 0]);
  for (let i = 0; i < 1000 && p.x === x; i++) c.update(16, FAR, area, NONE);
  assert.ok(Math.abs(p.x - x) > 0 && Math.abs(p.x - x) < 1, "did not walk on from there");
  // Somebody nobody holds is not disturbed.
  for (let i = 0; i < 2000 && p.phase === 0; i++) c.update(16, FAR, area, NONE);
  const at = [p.move, p.tx, p.dir, p.phase];
  c.release(p);
  assert.deepEqual([p.move, p.tx, p.dir, p.phase], at);
});

test("pushed onto the road, whoever is let go or runs finds the way back", () => {
  const rows = ["#".repeat(16), "w".repeat(16), ".".repeat(16), ".".repeat(16), ".".repeat(16)];
  for (const go of ["release", "flee"]) for (const row of [2, 3, 4]) {
    const { c, p, k, cols, tick } = promenade(rows);
    put(c, p, p.x, row * 32 + 16);
    assert.equal(kindAt(k, cols, p.x, p.y), ROAD);
    const x = p.x;
    c[go](p, x, p.y - 20, 4000);
    let t = 0;
    for (; t < 5000 && kindAt(k, cols, p.x, p.y) !== WALK; t += 16) { tick(16); assert.ok(Math.abs(p.x - x) < 17, "wandered along the road"); }
    assert.equal(kindAt(k, cols, p.x, p.y), WALK, go);
    assert.ok(t <= (row - 1) * 32 / (go === "flee" ? 130 : p.pace) * 1000 * 1.1 + 100, `${go} from row ${row}: ${t} ms`);
  }
});

test("scared on the road, they take the nearest sidewalk that is not towards him, if there is one", () => {
  // There is one at the end of the street as well, further off.
  const lane = ".".repeat(15) + "w", rows = ["w".repeat(16), lane, lane, lane, "w".repeat(16)];
  // From the first lane, him on the sidewalk beside it; from the middle; from the first lane, him in the road.
  for (const [y, from, to] of [[48, 16, 4], [48, 30, 4], [80, 60, 4], [80, 100, 0], [48, 70, 0]]) {
    const { c, p, tick } = promenade(rows);
    put(c, p, 240, y);
    c.flee(p, 236, from, 4000);
    for (let t = 0, d = Math.abs(y - from); t < 2000 && p.y > 32 && p.y < 128; t += 16) { tick(16); assert.ok(Math.abs(p.y - from) >= d - 1e-9, "towards him"); d = Math.abs(p.y - from); }
    assert.equal(Math.floor(p.y / 32), to, `from ${y}, him at ${from}`);
  }
  // Nobody scares them any more: simply the nearest.
  const { c, p, tick } = promenade(rows);
  put(c, p, 240, 48);
  c.flee(p, 236, 16, 100);
  put(c, p, 240, 48);
  c.release(p);
  for (let t = 0; t < 2000 && p.y > 32; t += 16) tick(16);
  assert.equal(Math.floor(p.y / 32), 0);
});

test("the way back from the road goes round a wall", () => {
  const { c, p, k, cols, tick } = promenade(["....w....", ".#######.", "........."]);
  for (const [x, y] of [[16, 16], [16, 80], [144, 80]]) put(c, p, x, y); // round to the far side of it
  c.release(p);
  let t = 0;
  for (; t < 15000 && kindAt(k, cols, p.x, p.y) !== WALK; t += 16) tick(16);
  assert.equal(kindAt(k, cols, p.x, p.y), WALK);
});

test("on a crosswalk, whoever is let go or runs leaves it by one of its ends", () => {
  for (const dir of [0, 1, 2, 3, 4, 5, 6, 7]) for (const go of ["release", "flee"]) {
    const { c, p, k, cols, tick } = promenade(["####..####", "wwwwXXwwww", "wwwwXXwwww", "####..####"]);
    put(c, p, p.x, 70);
    put(c, p, 150, 70);
    p.dir = dir;
    c[go](p, 100, 60, 3000);
    for (let t = 0; t < 6000 && kindAt(k, cols, p.x, p.y) !== WALK; t += 16) { assert.equal(kindAt(k, cols, p.x, p.y), CROSS); tick(16); }
    assert.equal(kindAt(k, cols, p.x, p.y), WALK, `${go}, facing ${dir}`);
    if (go === "flee") assert.ok(p.x > 192, "ran back at him");
  }
});

test("a held person who leaves the area is gone, and whoever takes their place is not held", () => {
  const { c, p, area } = lone(PLAZA, middle), id = p.id;
  c.hold(p);
  p.pose = POSE.DOWN; p.energy = 5;
  c.update(16, FAR, AWAY, NONE);
  assert.equal(c.count, 0);
  assert.equal(c.held(p), false);
  assert.notEqual(p.id, id, "still answers to their name");
  c.hold(p);
  assert.equal(c.held(p), false, "held somebody who is not there");
  c.fill(area);
  assert.equal(people(c)[0], p);
  assert.deepEqual([p.id, p.pose, p.energy, c.held(p)], [id, POSE.NONE, 100, false]);
  // Nor does the next one go on running.
  c.flee(p, p.x - 20, p.y, 4000);
  c.update(16, FAR, AWAY, NONE);
  c.fill(area);
  const { x, y } = p;
  c.update(16, FAR, area, NONE);
  assert.ok(Math.hypot(p.x - x, p.y - y) < 1, "running");
});

test("who holds them is known until anybody else takes them, lets go of them or scares them", () => {
  const { c, p } = lone(PLAZA, middle);
  assert.equal(p.by, null);
  for (const next of [() => c.hold(p), () => c.release(p), () => c.flee(p, p.x - 9, p.y, 500)]) {
    c.hold(p, "me");
    assert.deepEqual([p.by, c.held(p)], ["me", true]);
    next();
    assert.equal(p.by, null);
  }
  const shore = promenade(["#".repeat(32), "w".repeat(32), "~".repeat(32)]);
  shore.c.hold(shore.p, "me");
  shore.c.move(shore.p, 0, 40);
  assert.deepEqual([shore.p.by, shore.c.held(shore.p)], [null, false], "in the water");
});

test("settled: walking or standing on open sidewalk, away from water, alone in their cell", () => {
  const rows = Array(12).fill("w".repeat(24)), at = (x, y, map = rows, before = () => {}) => {
    const { c, p } = promenade(map, { max: 1 }), other = { x: -99, y: -99 };
    put(c, p, x, y); c.release(p); before(c, p);
    return c.settled(p, other);
  };
  assert.equal(at(400, 200), true);
  assert.equal(at(400, 200, rows, (c, p) => c.hold(p)), false, "held");
  assert.equal(at(400, 200, rows, (c, p) => c.flee(p, 390, 200, 900)), false, "scared");
  assert.equal(at(400, 200, rows, (c, p) => { p.wary = 900; }), false, "walking away from Kino");
  assert.equal(at(400, 200, rows, (c, p) => { assert.ok(c.chase(p, 4000)); }), false, "after Kino");
  const band = (ch) => [...rows.slice(0, 6), ch.repeat(24), ...rows.slice(7)];
  assert.deepEqual([at(400, 208, band(".")), at(400, 208, band("X")), at(400, 176, band("."))], [false, false, true], "in the street, and beside it");
  const zebra = [...rows.slice(0, 6), ...Array(3).fill(".".repeat(12) + "X" + ".".repeat(11)), ...rows.slice(9)];
  assert.deepEqual([at(400, 176, zebra), at(368, 176, zebra), at(336, 176, zebra), at(400, 144, zebra)], [false, false, true, true], "at the mouth of a crosswalk, and beside it");
  const lane = (n) => ["#".repeat(24), ...Array(n).fill("w".repeat(24)), ".".repeat(24), ...rows.slice(0, 10 - n)];
  assert.deepEqual([at(400, 48, lane(1)), at(400, 48, lane(2))], [false, true], "a sidewalk one cell wide leaves no way round");
  // Water in the 7th row: two whole cells between are 64 u, one is only 32.
  assert.deepEqual([4, 3, 2].map((r) => at(400, r * 32 + 16, band("~"))), [false, true, true]);
  // A jetty, and the open shore it starts from.
  const jetty = Array.from({ length: 12 }, (_, r) => r < 4 ? "#".repeat(24) : r < 6 ? "w".repeat(24) : r < 8 ? "#".repeat(24) : "w".repeat(24));
  assert.deepEqual([at(400, 150, jetty), at(400, 300, jetty)], [false, true]);
  // Somebody else in their cell or on the way to it, unless it is the one they are asked with, who must be in another.
  const { c, p } = promenade(rows), q = people(c).find((o) => o !== p);
  put(c, p, 400, 208); c.release(p);
  put(c, q, 410, 200);
  assert.deepEqual([c.settled(p, { x: 0, y: 0 }), c.settled(p, q)], [false, false]);
  put(c, q, 440, 200);
  assert.deepEqual([c.settled(p, { x: 0, y: 0 }), c.settled(p, q)], [true, true]);
  c.release(q); q.move = 1; q.tx = 400; q.ty = 208; // walking into it
  assert.deepEqual([c.settled(p, { x: 0, y: 0 }), c.settled(p, q)], [false, true]);
});

test("look: whoever walks stops at the next cell and faces the place, then walks on", () => {
  const { c, p, k, cols, tick } = promenade(Array(12).fill("w".repeat(24)));
  put(c, p, 400, 200); c.release(p);
  tick(48);
  assert.notEqual(p.phase + p.clock, 0, "not walking");
  const cellOfTarget = [Math.floor(p.tx / 32), Math.floor(p.ty / 32)];
  let stood = 0;
  for (let t = 0; t < 6000; t += 240) {
    c.look(p, 400, 0, 500);
    const { x, y } = p;
    tick(240);
    if (p.x === x && p.y === y) { stood++; assert.deepEqual([p.dir, Math.floor(x / 32), Math.floor(y / 32)], [4, ...cellOfTarget]); }
  }
  assert.ok(stood > 18, `stood ${stood} of 25`);
  const { x, y } = p;
  tick(2000);
  assert.ok(p.x !== x || p.y !== y, "still there");
  assert.equal(kindAt(k, cols, p.x, p.y), WALK);
  // Neither held, scared nor waiting at a crosswalk.
  c.flee(p, p.x - 5, p.y, 3000);
  c.look(p, 0, 0, 500);
  assert.equal(p.wait, 0);
  c.hold(p);
  c.look(p, 0, 0, 500);
  assert.equal(p.wait, 0);
  c.release(p); p.wary = 500;
  c.look(p, 0, 0, 500);
  assert.equal(p.wait, 0);
  p.wary = 0; c.chase(p, 500);
  c.look(p, 0, 0, 500);
  assert.equal(p.wait, 0);
  c.hold(p); c.release(p); p.curb = 5;
  c.look(p, 0, 0, 500);
  assert.equal(p.wait, 0);
  // Nor anybody in the street, who would stay in it: let go there, or crossing.
  const zebra = promenade(["####..####", "wwwwXXwwww", "wwwwXXwwww", "####..####"]);
  for (const y of [16, 48]) {
    put(zebra.c, zebra.p, 150, y); zebra.c.release(zebra.p);
    for (let t = 0; t < 4000 && kindAt(zebra.k, zebra.cols, zebra.p.x, zebra.p.y) !== WALK; t += 16) { zebra.c.look(zebra.p, 300, 48, 1000); zebra.tick(16); }
    assert.equal(kindAt(zebra.k, zebra.cols, zebra.p.x, zebra.p.y), WALK, "stands in the street");
  }
});

test("knocked out: half a minute on the floor, a moment sitting, and off slowly the other way", () => {
  const { c, p, tick } = promenade(Array(12).fill("w".repeat(24)), { max: 1 });
  put(c, p, 400, 200);
  p.dir = 2;
  c.knockOut(p);
  assert.deepEqual([OUT_MS, p.energy, p.pose, c.held(p), p.by], [30000, 0, POSE.DOWN, true, "out"]);
  for (let t = 0; t < OUT_MS - 20; t += 16) { tick(16); assert.deepEqual([p.pose, p.x, p.y], [POSE.DOWN, 400, 200]); }
  tick(48);
  assert.deepEqual([p.pose, c.held(p)], [POSE.HURT, true], "sitting up");
  tick(600);
  assert.equal(p.pose, POSE.HURT);
  tick(300);
  assert.deepEqual([p.pose, c.held(p), p.by, p.scared, p.energy], [POSE.NONE, false, null, 0, 30], "with some energy again");
  assert.equal(c.chase(p, 5000), false, "after him, and hardly on their feet");
  tick(4000);
  const slow = 400 - p.x;
  assert.ok(slow > p.pace * 4 * 0.4 && slow < p.pace * 4 * 0.75, `${slow} u in 4 s at ${p.pace}`);
  // Whoever takes them has them, whole or not, and nobody gets up twice.
  c.knockOut(p);
  tick(1000);
  c.hold(p, "me");
  tick(OUT_MS + 5000);
  assert.deepEqual([c.held(p), p.by, p.pose], [true, "me", POSE.NONE]);
});

test("whoever is out and left behind is not seen again, on their feet or not, until the half minute is over", () => {
  const { c, p, area } = lone(PLAZA, middle), { id } = p, gone = (ms) => { for (let t = 0; t < ms; t += 100) c.update(100, FAR, AWAY, NONE); };
  c.knockOut(p);
  for (let t = 0; t < 10000; t += 100) c.update(100, FAR, area, NONE);
  gone(5000);
  c.fill(area);
  assert.equal(c.count, 0, "up already");
  gone(15000);
  c.fill(area);
  assert.equal(c.count, 0, "up already");
  gone(1200);
  c.fill(area);
  assert.deepEqual([c.count, people(c)[0]?.id, people(c)[0]?.energy], [1, id, 100]);
  // Anybody else comes back at once, and so do they the next time.
  gone(100);
  c.fill(area);
  assert.equal(c.count, 1);
});

test("nobody lies in the street nor where people cross: they slide to the kerb, clear of the crosswalk", () => {
  const rows = [...Array(3).fill("w".repeat(24)), "wwww" + "#".repeat(9) + "w".repeat(11), ...Array(5).fill(".".repeat(9) + "XXX" + ".".repeat(12)), "#".repeat(9) + "w".repeat(15), ...Array(2).fill("w".repeat(24))];
  for (const dt of [16, 100]) for (const [x, y] of [[50, 210], [300, 140], [304, 210], [336, 280], [600, 200], [310, 300], [700, 130], [330, 300], [368, 300], [330, 230]]) {
    const { c, p, k, cols, area } = promenade(rows, { max: 1 });
    put(c, p, x, y);
    c.knockOut(p);
    let slid = 0;
    for (let t = 0; t < 1600; t += dt) {
      const from = [p.x, p.y];
      c.update(dt, FAR, area, NONE);
      assert.notEqual(kindAt(k, cols, p.x, p.y), SOLID, `through a wall at ${p.x},${p.y}`);
      slid = Math.max(slid, Math.hypot(p.x - from[0], p.y - from[1]));
    }
    const cx = Math.floor(p.x / 32), cy = Math.floor(p.y / 32), beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => k[(cy + b) * cols + cx + a] === CROSS);
    assert.ok(k[cy * cols + cx] === WALK && !beside, `from ${x},${y} to ${p.x},${p.y}`);
    assert.ok(p.x % 32 >= 7.9 && p.x % 32 <= 24.1 && p.y % 32 >= 7.9 && p.y % 32 <= 24.1, "half off the kerb");
    assert.ok(slid <= Math.min(16, 0.16 * dt) * 1.5, `${slid} u in a step`);
  }
});

test("some of those who are near look at whoever is out for a few seconds, and then go; nobody steps on them", () => {
  // Steps of somebody near who stands facing them, of all the steps of somebody near: just after the fall, and later.
  const n = { soon: 0, soonNear: 0, late: 0, lateNear: 0 };
  for (let seed = 3; seed < 23; seed++) {
    const { c, p, tick } = promenade(Array(12).fill("w".repeat(24)), { perSector: 4, seed });
    c.knockOut(p);
    const cell = (q) => Math.floor(q.y / 32) * 24 + Math.floor(q.x / 32);
    for (let t = 0; t < OUT_MS - 1000; t += 250) {
      tick(250);
      const when = t < 5000 ? "soon" : t > 9000 ? "late" : null;
      for (const q of people(c)) {
        if (q === p || Math.hypot(q.x - p.x, q.y - p.y) >= 80) continue;
        assert.notEqual(cell(q), cell(p), "on top of them");
        if (!when) continue;
        n[when + "Near"]++;
        if (q.move === 0 && q.wait > 0 && q.dir === dirIndex(p.x - q.x, p.y - q.y)) n[when]++;
      }
    }
  }
  const soon = n.soon / n.soonNear, late = n.late / n.lateNear;
  assert.ok(soon > 0.3 && soon < 0.75 && late < 0.12, JSON.stringify(n));
});

test("onlookers: about half of those within 80 u, and nobody further", () => {
  let near = 0, asked = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { c, p } = promenade(Array(12).fill("w".repeat(24)), { perSector: 4, seed });
    c.onlookers(p.x, p.y);
    for (const q of people(c)) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d >= 80) assert.equal(q.wait, 0, `${d} u away`); else { near++; if (q.wait > 0) asked++; }
    }
  }
  assert.ok(near > 60 && asked > near * 0.35 && asked < near * 0.65, `${asked} of ${near}`);
});

test("after Kino: nearer cell by cell at 55, never but on people's ground, and no longer than asked", () => {
  const { c, p, k, cols, area } = promenade(Array(12).fill("w".repeat(24)), { max: 1 }), kino = { x: 600, y: 300, vx: 0, vy: 0, running: false };
  put(c, p, 100, 100); c.release(p);
  assert.equal(c.chase(p, 8000), true);
  const d = () => Math.hypot(kino.x - p.x, kino.y - p.y), from = d();
  let t = 0;
  for (; t < 5000; t += 20) c.update(20, kino, area, NONE);
  assert.ok(from - d() > 55 * 5 * 0.8 && from - d() <= 55 * 5, `${from - d()} u nearer in 5 s`);
  // He goes round them: they turn too.
  kino.x = 40; kino.y = 40;
  const back = d();
  for (; t < 7900; t += 20) c.update(20, kino, area, NONE);
  assert.ok(back - d() > 100, "keep walking to where he was");
  assert.ok(p.after > 0);
  for (; t < 8100; t += 20) c.update(20, kino, area, NONE);
  assert.ok(!(p.after > 0));
  // Not by who is held, scared or afraid of him.
  c.hold(p); assert.equal(c.chase(p, 500), false);
  c.flee(p, 0, 0, 500); assert.equal(c.chase(p, 500), false);
  c.hold(p); c.release(p); p.wary = 100; assert.equal(c.chase(p, 500), false);
  c.hold(p); c.release(p); p.energy = 29; assert.equal(c.chase(p, 500), false);
  p.energy = 30; assert.equal(c.chase(p, 500), true);
  // Kino runs over their line: they do not step aside.
  c.hold(p); c.release(p); c.chase(p, 5000);
  Object.assign(kino, { x: p.x - 60, y: p.y, vx: 120, running: true });
  c.update(20, kino, area, NONE);
  assert.ok(p.move !== 2 && p.move !== 3);
  assert.equal(kindAt(k, cols, p.x, p.y), WALK);
});

test("after Kino over a street: by the crosswalk and when it is safe; where no way is nearer, they stand facing him", () => {
  const rows = [...Array(4).fill("w".repeat(24)), ...Array(3).fill(".".repeat(11) + "XX" + ".".repeat(11)), ...Array(4).fill("w".repeat(24))];
  for (const safe of [true, false]) {
    let asked = 0;
    const { c, p, k, cols, area } = promenade(rows, { max: 1, mayCross: () => { asked++; return safe; } }), kino = { x: 368, y: 300, vx: 0, vy: 0, running: false };
    put(c, p, 368, 60); c.release(p); c.chase(p, 8000);
    for (let t = 0; t < 7000; t += 20) { c.update(20, kino, area, NONE); assert.notEqual(kindAt(k, cols, p.x, p.y), ROAD); if (!safe) assert.notEqual(kindAt(k, cols, p.x, p.y), CROSS); }
    assert.ok(asked > 0);
    assert.equal(p.y > 224, safe);
  }
  const { c, p, k, cols, area } = promenade(rows, { max: 1 }), kino = { x: 700, y: 300, vx: 0, vy: 0, running: false };
  put(c, p, 560, 112); c.release(p); c.chase(p, 8000);
  for (let t = 0; t < 7000; t += 20) c.update(20, kino, area, NONE);
  assert.deepEqual([kindAt(k, cols, p.x, p.y), Math.floor(p.y / 32), p.dir, p.move], [WALK, 3, 0, 0], "across the street from him");
});

test("after Kino from a curb: they forget the crossing; those already on their way over finish it first", () => {
  const rows = [...Array(4).fill("w".repeat(24)), ...Array(3).fill(".".repeat(11) + "XX" + ".".repeat(11)), ...Array(4).fill("w".repeat(24))], kino = { x: 368, y: 20, vx: 0, vy: 0, running: false };
  const { c, p, area } = promenade(rows, { max: 1, mayCross: () => false });
  put(c, p, 368, 112); c.release(p);
  p.curb = 4 * 24 + 11; p.dir = 0; p.wait = 300; p.curbMs = 0;
  assert.equal(c.chase(p, 8000), true);
  for (let t = 0; t < 1000; t += 20) c.update(20, kino, area, NONE);
  assert.ok(p.y < 85, `still at the curb: ${p.y}`);
  const over = promenade(rows, { max: 1 }), q = over.p;
  put(over.c, q, 368, 112); over.c.release(q);
  q.move = 1; q.tx = 368; q.ty = 144; q.dir = 0; // the first step onto it
  assert.equal(over.c.chase(q, 8000), false);
  q.tx = 368; q.ty = 80; q.pass = true;
  assert.equal(over.c.chase(q, 8000), false, "in the middle of stepping past somebody");
});

test("sees: ahead or beside, or very near, and through no wall", () => {
  const { c, p } = promenade([...Array(4).fill("w".repeat(24)), "#".repeat(12) + "w".repeat(12), ...Array(5).fill("w".repeat(24))], { max: 1 });
  put(c, p, 200, 80); p.dir = 2;
  assert.deepEqual([c.sees(p, 330, 80), c.sees(p, 200, 20), c.sees(p, 100, 80), c.sees(p, 170, 80), c.sees(p, 220, 200)], [true, true, false, true, false]);
  put(c, p, 500, 80); p.dir = 0;
  assert.equal(c.sees(p, 500, 220), true);
});

test("everybody appears with full energy and no pose", () => {
  const c = city();
  c.fill(ALL);
  assert.equal(c.count, 64);
  for (const p of people(c)) assert.deepEqual([p.energy, p.pose], [100, POSE.NONE]);
});

test("runs away at 130 for the time asked, then walks on", () => {
  for (const side of [-1, 1]) {
    const { c, p, k, cols, tick } = promenade();
    put(c, p, 512, 48);
    p.pose = POSE.HURT; p.dir = side < 0 ? 6 : 2; // facing him
    c.flee(p, 512 + side * 20, 48, 2000);
    assert.deepEqual([c.held(p), p.pose], [false, POSE.NONE]);
    for (let t = 0; t < 2000; t += 16) {
      const x = p.x;
      tick(16);
      assert.ok((p.x - x) * -side > 0, `stopped or turned at ${t} ms`);
      assert.equal(kindAt(k, cols, p.x, p.y), WALK);
    }
    const ran = Math.abs(p.x - 512), x = p.x;
    assert.ok(ran > 235 && ran <= 262, "ran " + ran);
    tick(1000);
    assert.ok(Math.abs(p.x - x) <= 51, "still running");
    tick(6000);
    assert.notEqual(p.x, x, "never walked on");
  }
});

test("runs the way that leads further, whatever way they face, and does not step aside meanwhile", () => {
  const { c, p, tick } = promenade(Array(16).fill("w".repeat(16)));
  for (let dir = 0; dir < 8; dir++) {
    put(c, p, 200, 250);
    p.dir = dir;
    c.flee(p, 170, 250, 1500);
    for (let t = 0, last = 30; t < 1500; t += 100) {
      for (let i = 0; i < 10; i++) tick(10, { x: p.x - 25, y: p.y, vx: 120, vy: 0, running: true }, 10);
      const d = Math.hypot(p.x - 170, p.y - 250);
      assert.ok(d >= last + 5, `facing ${dir}: ${last} to ${d} at ${t} ms`);
      assert.equal(p.z, 12);
      last = d;
    }
  }
});

test("cornered, whoever runs stands there instead of going to and fro", () => {
  const { c, p, tick } = promenade();
  put(c, p, 80, 48);
  c.flee(p, 200, 48, 3000);
  tick(1000);
  const x = p.x;
  assert.ok(x < 32, "not at the end");
  for (let t = 0; t < 1900; t += 16) { tick(16); assert.deepEqual([p.x, p.phase], [x, 0]); }
  tick(9000);
  assert.notEqual(p.x, x, "never walked on");
});

test("runs across a crosswalk only when it is safe", () => {
  for (const safe of [false, true]) {
    const asked = [];
    const { c, p, k, cols, tick } = promenade(["##########", "wwwwXXwwww", "##########"], { max: 1, mayCross: (col, r) => { asked.push([col, r]); return safe; } });
    put(c, p, 60, 48);
    asked.length = 0;
    c.flee(p, 40, 48, 3000);
    let crossed = false;
    for (let t = 0; t < 2900; t += 16) { tick(16); crossed ||= kindAt(k, cols, p.x, p.y) === CROSS; }
    assert.ok(asked.length > 0, "never asked");
    assert.ok(asked.length < 15, asked.length + " asks in 3 s");
    assert.ok(asked.every(([col, r]) => col === 4 && r === 1));
    assert.equal(crossed, safe);
    if (safe) assert.ok(p.x > 256, "did not get across");
  }
});

test("a push moves only held people, one axis at a time, never into a building", () => {
  const { c, p } = promenade(["####", "#ww#", "#w##", "####"]);
  const { x, y } = p;
  assert.equal(c.move(p, 1, 0), false, "not held");
  assert.deepEqual([p.x, p.y], [x, y]);
  put(c, p, 60, 48);
  assert.equal(c.move(p, 2, 4), true);
  assert.deepEqual([p.x, p.y], [62, 52]);
  assert.equal(c.move(p, -31, 5), true, "slides along the wall");
  assert.deepEqual([p.x, p.y], [62, 57]);
  assert.equal(c.move(p, -31, -30), false);
  assert.deepEqual([p.x, p.y], [62, 57]);
  assert.equal(c.move(p, 0, 0), false);
});

test("a long push does not jump over a building", () => {
  const a = promenade(["#########", "ww#wwwwww", "#########"]);
  put(a.c, a.p, a.p.x < 64 ? 40 : 110, 48);
  a.c.move(a.p, a.p.x < 64 ? 100 : -100, 0);
  assert.ok(a.p.x < 64 || a.p.x >= 96, "at " + a.p.x);
  assert.equal(a.p.x < 64, a.p.x < 80);
  const b = promenade(["wwwwwwww", "########", "wwwwwwww"]), y = b.p.y;
  b.c.hold(b.p);
  b.c.move(b.p, 0, y < 32 ? 70 : -70);
  assert.equal(b.p.y < 32, y < 32, `from ${y} to ${b.p.y}`);
});

// A lake with a sidewalk round it, two cells wide in the south.
const LAKE = ["wwwwwwwwwwww", ...Array(5).fill("w~~~~~~~~~~w"), "wwwwwwwwwwww", "wwwwwwwwwwww"];

test("only a push takes somebody into the water", () => {
  const { c, p } = promenade(LAKE);
  put(c, p, 100, 200);
  assert.equal(c.move(p, 0, -20, true), false, "a step of their own stops at the shore");
  assert.deepEqual([p.y, c.held(p)], [200, true]);
  c.move(p, 10, -20, true);
  assert.deepEqual([p.x, p.y], [110, 200]);
  assert.equal(c.move(p, 0, -20), true);
  assert.deepEqual([p.y, c.held(p)], [180, false]);
});

test("in the water they sink in 900 ms, out of everybody's reach, and never come back", () => {
  for (const leaves of [false, true]) {
    const { c, p, area, tick } = promenade(LAKE, { perSector: 3 }), { id } = p, before = c.count;
    assert.ok(before > 3);
    put(c, p, 100, 200);
    p.pose = POSE.HURT;
    // A long push stops where it gets wet.
    c.move(p, 0, -100);
    const { x, y } = p;
    assert.ok(y < 192 && y > 150, "at " + y);
    assert.equal(p.sink, 0);
    for (let ms = 10; ms <= 890; ms += 10) {
      tick(10, FAR, 10);
      assert.ok(Math.abs(p.sink - ms / 900) < 1e-9);
      c.hold(p); c.release(p); c.flee(p, x, y + 20, 1000); c.move(p, 5, 5);
      assert.deepEqual([p.x, p.y, p.pose, c.held(p), c.nearest(x, y, 1)], [x, y, POSE.HURT, false, null]);
      if (leaves && ms === 500) break;
    }
    assert.equal(c.count, before);
    if (leaves) { c.update(10, FAR, AWAY, NONE); assert.equal(c.count, 0); c.fill(area); } else tick(20, FAR, 10);
    assert.equal(c.count, before - 1);
    // Their place is not taken by the same person again, however often the streets fill up.
    for (let i = 0; i < 20; i++) {
      c.update(300, FAR, AWAY, NONE);
      assert.equal(c.count, 0);
      c.fill(area);
      c.update(300, FAR, area, NONE);
      assert.equal(c.count, before - 1);
      assert.ok(people(c).every((q) => q.id !== id && q.sink === 0), "back from the dead");
      assert.equal(new Set(people(c)).size, c.count);
    }
  }
});

test("a spared one who sank can come back", () => {
  for (const [spared, out] of [[true, false], [true, true], [false, false]]) {
    const { c, p, tick } = promenade(LAKE), { id } = p;
    put(c, p, 100, 200);
    if (out) { c.knockOut(p); p.x = 100; p.y = 200; }
    c.move(p, 0, -100);
    if (spared) c.spare(id);
    assert.equal(c.come(id, 100, 200), null, "a second one while they sink");
    tick(500);
    c.update(500, FAR, AWAY, NONE); // out of the streets, and nobody new where nobody looks
    assert.equal(c.count, 0);
    assert.equal(c.back(id), null);
    assert.equal(c.come(id, 100, 200)?.id ?? null, spared ? id : null);
  }
});

test("ten minutes by a lake, walking, running away or jumping aside: nobody gets wet", () => {
  // The street by it has a crosswalk that ends in the water.
  const rows = [...LAKE.map((row) => row + "..ww"), "XX..XX....XX..ww"], k = grid(rows), cols = 16, area = { x: 0, y: 0, w: 512, h: 288 };
  const c = createCitizens({ cols, rows: 9, kinds: k, seed: 3, perSector: 4 }), at = new Map();
  c.fill(area);
  assert.ok(c.count > 4);
  let shore = 0;
  for (let i = 0; i < 37500; i++) {
    at.clear();
    for (const p of people(c)) at.set(p, [p.x, p.y]);
    const kino = i % 2000 < 1000 ? FAR : hunt(c, Math.floor(i / 7));
    if (i % 500 === 0) { const p = c.at(i / 500 % c.count); c.flee(p, p.x + 20 * Math.cos(i), p.y + 20 * Math.sin(i), 4000); }
    c.update(16, kino, area, NONE);
    for (const p of people(c)) {
      if (!at.has(p)) continue; // just come
      const [x, y] = at.get(p);
      for (let s = 1; s <= 4; s++) if (kindAt(k, cols, x + (p.x - x) * s / 4, y + (p.y - y) * s / 4) === WATER) assert.fail(`${p.id} in the water at ${p.x},${p.y}, step ${i}`);
      if (p.x > 32 && p.x < 352 && p.y < 224) shore++;
    }
  }
  assert.ok(shore > 10000, "hardly anybody by the water: " + shore);
});

// --- One to a cell, and no crowds ---
const cellOn = (cols, x, y) => Math.floor(y / 32) * cols + Math.floor(x / 32);
const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const shares = (p, i, cols) => p.move === 1 ? cellOn(cols, p.tx, p.ty) === i : p.move !== 5 && cellOn(cols, p.x, p.y) === i;
const within = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

// Three minutes of people around a cell with nobody bothering them; returns how many are on screen on average.
function watchStreets(c0, r0, seed) {
  const c = city({ kinds: closed, seed }), [screen, seen, area] = rects(c0, r0), was = new Map(), still = new Map();
  let on = 0, times = 0, close = 0, many = 0, set = 0;
  c.limit = LIMIT;
  c.fill(area);
  for (let ms = 0; ms < 180000; ms += 33) {
    c.update(33, FAR, area, seen);
    const all = people(c);
    for (const p of all) {
      const old = was.get(p.id), to = p.move === 1 ? cellOn(N, p.tx, p.ty) : -1;
      if (old && to !== old.to && to >= 0 && old.kind === WALK) {
        set++;
        const q = all.find((o) => o !== p && shares(o, to, N));
        assert.ok(!q, `seed ${seed}: ${p.id} into the cell of ${q?.id} at ${p.x},${p.y}, ${ms} ms`);
      }
      // Off screen somebody may be shut in for a while between another and the edge of the area.
      still.set(p.id, old && old.x === p.x && old.y === p.y && p.curb < 0 ? still.get(p.id) + 33 : 0);
      assert.ok(still.get(p.id) <= 5000 || !within(seen, p), `seed ${seed}: ${p.id} stands there for no reason`);
      was.set(p.id, { x: p.x, y: p.y, to, kind: kindAt(closed, N, p.x, p.y) });
    }
    if (ms % 495) continue;
    const list = all.filter((p) => within(screen, p));
    times++;
    for (const p of list) {
      const near = list.filter((q) => q !== p && apart(p, q) < 64);
      on++;
      if (near.some((q) => apart(p, q) < 20)) close++;
      if (near.length > 2) many++;
      assert.ok(near.length < 4 || [p, ...near].some((q) => q.curb >= 0), `seed ${seed}: a crowd of ${near.length + 1} at ${p.x},${p.y}`);
    }
  }
  assert.ok(set > 1000 && close / on <= 0.02 && many / on <= 0.03, `seed ${seed}: ${close} within 20 and ${many} with more than two near, of ${on}`);
  return on / times;
}

// The barrio at the street corner where its numbers were agreed. The first seed of each place gathers five in one spot if people
// look only at who is near them, not near those they join.
// Only those who fill the streets while nobody's day is known, of 16 in all: who is there otherwise, presence.mjs decides.
for (const [place, [c0, r0], seeds, least, most] of [
  ["centre", [spawnCol, spawnRow], [1, 11, 24], 4, 8], ["barrio", [CX + 126, CY + 53], [16, 1, 2], 4.5, 9], ["green zone", middleOf(objects("bridge")[0]), [6, 11, 20], 4.5, 9],
  ["the barrio's park", middleOf(objects("court")[0]), [2, 3, 4], 5, 10],
]) test("believable streets: " + place, () => {
  const on = seeds.map((seed) => watchStreets(c0, r0, seed)), mean = on.reduce((a, b) => a + b) / on.length;
  assert.ok(mean >= least && mean <= most, `${mean.toFixed(1)} on screen`);
});

test("new people come one to a cell, with no more than one other near", () => {
  const c = city({ perSector: 4, max: 400 });
  c.fill({ x: spawnX - 800, y: spawnY - 800, w: 1600, h: 1600 });
  assert.ok(c.count > 60, "only " + c.count);
  for (let i = 0; i < c.count; i++) {
    let near = 0;
    for (let k = 0; k < i; k++) { if (apart(c.at(i), c.at(k)) < 64) near++; assert.ok(!shares(c.at(k), cellOn(N, c.at(i).x, c.at(i).y), N), "two in a cell"); }
    assert.ok(near < 2, near + " already near");
  }
});

test("two at most on a jetty and on a bridge", () => {
  const places = [...objects("jetty"), ...objects("bridge")];
  assert.ok(objects("jetty").length && objects("bridge").length);
  for (const o of places) {
    // Its cells; of a jetty only those with nothing to walk on beside it: the first may be level with the path on the beach.
    const c0 = o.x / 32, r0 = o.y / 32, w = o.w / 32, h = o.h / 32, along = w > h, boards = new Set();
    const beside = (c, r) => (along ? [[c, r0 - 1], [c, r0 + h]] : [[c0 - 1, r], [c0 + w, r]]).some(([x, y]) => closed[y * N + x] === WALK);
    for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) if (o.type === "bridge" || !beside(c, r)) boards.add(r * N + c);
    assert.ok(boards.size >= 4, `${o.type} at ${c0},${r0}: ${boards.size} cells`);
    const area = { x: o.x - 320, y: o.y - 320, w: 740, h: 740 };
    const c = city({ kinds: closed, perSector: 4, seed: 4 }), on = () => people(c).filter((p) => boards.has(cellOn(N, p.x, p.y))).length;
    let two = 0;
    c.fill(area);
    assert.ok(on() <= 2);
    for (let i = 0; i < 6000; i++) {
      c.update(33, FAR, area, NONE);
      assert.ok(on() <= 2, `${on()} on the ${o.type} at ${c0},${r0}`);
      if (on() === 2) two++;
    }
    assert.ok(two > 50, `${o.type} at ${c0},${r0}: hardly ever two`);
  }
});

test("nobody changes places with somebody in a closed-in strip: for a moment there would be three", () => {
  // A sidewalk by a street and, off it, an alley between walls; its mouth, on the sidewalk, counts as alley.
  const rows = Array(8).fill("..w#####"), k = grid(rows.with(3, "..wwwwww")), area = { x: 0, y: 0, w: 256, h: 256 };
  let c, seed = 0;
  do { c = createCitizens({ cols: 8, rows: 8, kinds: k, perSector: 4, seed: ++seed }); c.fill(area); } while (c.count < 3 && seed < 500);
  const [p, q, inner] = [0, 1, 2].map((i) => c.at(i));
  for (let i = 3; i < c.count; i++) put(c, c.at(i), 80, 240);
  put(c, p, 80, 80); put(c, q, 80, 112); put(c, inner, 176, 112);
  c.release(p); c.release(q);
  p.dir = 0; p.pace = 50; // heading for the mouth, where q rests
  q.dir = 4; q.pace = 30; q.wait = 5000;
  let waited = false;
  for (let i = 0; i < 120; i++) {
    c.update(16, FAR, area, area);
    waited ||= p.stuck > 0;
    assert.ok(!p.pass && !q.pass, "changed places");
    assert.ok(people(c).filter((o) => cellOn(8, o.x, o.y) >= 26 && cellOn(8, o.x, o.y) < 32).length <= 2, "three in the alley");
  }
  assert.ok(waited, "never came to the mouth");
});

// Two people on a sidewalk one cell wide between walls, whoever `ok` accepts.
function pair(rows, ok, mayCross = undefined) {
  const k = grid(rows), area = { x: 0, y: 0, w: 256, h: 256 };
  for (let seed = 1; seed < 3000; seed++) {
    const c = createCitizens({ cols: 8, rows: 8, kinds: k, seed, mayCross });
    c.fill(area);
    if (c.count === 2 && ok(c.at(0), c.at(1))) return { c, p: c.at(0), q: c.at(1), k, area };
  }
  assert.fail("no seed gives such a pair");
}

for (const [way, rows, along, gap] of [["east and west", ALLEY, "x", 12], ["north and south", Array(8).fill("###w####"), "y", 18]]) test("two who meet in a narrow passage pass each other: " + way, () => {
  // Each at one end and facing the other.
  const { c, p, q, area } = pair(rows, (a, b) => a[along] < 64 && b[along] > 192 && a.dir === (along === "x" ? 2 : 0) && b.dir === (along === "x" ? 6 : 4));
  let closest = Infinity, north = Infinity, ms = 0;
  const ways = [p.dir, q.dir];
  for (; p[along] <= q[along] + 32 && ms < 20000; ms += 16) { c.update(16, FAR, area, NONE); assert.deepEqual([p.dir, q.dir], ways, "turned aside"); closest = Math.min(closest, apart(p, q)); north = Math.min(north, p.y, q.y); }
  assert.ok(ms < 20000, "they never got past each other");
  assert.ok(closest >= gap, "brushed past at " + closest);
  if (along === "x") assert.ok(north >= 112 - 3 - 1e-9, "a head behind the wall: " + north);
});

test("behind somebody who stays they wait a little and turn back; once that one is gone the way is free", () => {
  const { c, p, q, k, area } = pair(ALLEY, (a, b) => a.x < 64 && b.x > 96 && b.x < 160 && a.dir === 2);
  c.hold(q);
  const taken = cellOn(8, q.x, q.y);
  let stood = 0, most = 0, backs = 0, least = Infinity; // least: the shortest they stood before turning back
  for (let i = 0, dir = p.dir; i < 400000; i++) { // long enough for them to have rested right behind that one
    const { x } = p;
    c.update(16, FAR, area, NONE);
    assert.notEqual(cellOn(8, p.x, p.y), taken);
    if (dir === 2 && p.dir === 6) { backs++; least = Math.min(least, stood); }
    stood = p.x === x ? stood + 16 : 0;
    most = Math.max(most, stood);
    dir = p.dir;
  }
  assert.ok(backs > 100 && least >= 1000 && most < 5000, `${backs} times back, after ${least} to ${most} ms`);
  q.x = -500; // out of the area: recycled, and with everything on screen nobody new
  for (let i = 0; i < 1500 && cellOn(8, p.x, p.y) !== taken; i++) c.update(16, FAR, area, area);
  assert.equal(c.count, 1);
  assert.equal(cellOn(8, p.x, p.y), taken);
  assert.equal(k[taken], WALK);
});

test("two waiting on opposite sides set off together, pass and never stop on the crosswalk", () => {
  let oks = 0;
  const { c, p, q, k, area } = pair(STREET, (a, b) => a.x < 96 && b.x > 160, () => oks-- > 0);
  let ms = 0;
  for (; !(p.curb >= 0 && q.curb >= 0) && ms < 60000; ms += 16) c.update(16, FAR, area, NONE);
  assert.ok(ms < 60000, "never waited both");
  oks = 1; // safe for whoever asks first, and not any more after that
  let both = 0;
  for (let i = 0; i < 300; i++) {
    const before = [p.x, q.x];
    c.update(16, FAR, area, NONE);
    [p, q].forEach((o, n) => assert.ok(!onCross(k, o) || o.x !== before[n], "stopped on the crosswalk"));
    if (onCross(k, p) && onCross(k, q)) both++;
  }
  assert.ok(both > 10 && p.x > 160 && q.x < 96, `${both} together, now at ${p.x} and ${q.x}`);
});

test("nobody sets off across to a sidewalk that is taken", () => {
  const { c, p, q, k, area } = pair(STREET, (a, b) => a.x < 96 && b.x > 160 && b.x < 192);
  c.hold(q);
  for (let i = 0; i < 2000; i++) { c.update(16, FAR, area, NONE); assert.ok(!onCross(k, p)); }
  c.release(q);
  for (let i = 0; i < 4000 && !onCross(k, p); i++) c.update(16, FAR, area, NONE);
  assert.ok(onCross(k, p), "control: never crosses");
});

test("whoever is let go on a crosswalk gets off it even if somebody waits at both ends", () => {
  const k = grid(STREET.map((row, r) => (r === 4 ? "........" : row))), area = { x: 0, y: 0, w: 256, h: 256 }; // no wall south
  let c, seed = 0;
  do { c = createCitizens({ cols: 8, rows: 8, kinds: k, perSector: 3, seed: ++seed, mayCross: () => false }); c.fill(area); } while (c.count < 3 && seed < 500);
  const three = [0, 1, 2].map((i) => c.at(i)), [p] = three;
  three.forEach((o, i) => {
    c.hold(o); c.release(o);
    o.x = [112, 80, 176][i]; o.y = 112; o.dir = [0, 2, 6][i]; // the first along the street
    if (i) o.curb = [0, 27, 28][i];
  });
  for (let i = 0; i < 200 && onCross(k, p); i++) { const { x } = p; c.update(16, FAR, area, area); assert.ok(p.x !== x || i === 0, "stopped on the crosswalk"); }
  assert.ok(!onCross(k, p));
});

test("four left in a huddle on a sidewalk two cells wide walk out of it, others around or not", () => {
  const k = Uint8Array.from({ length: 16 * 8 }, (_, i) => [SOLID, SOLID, SOLID, WALK, WALK, ROAD, ROAD, ROAD][i >> 4]), area = { x: 0, y: 0, w: 512, h: 256 };
  let huddles = 0;
  for (let seed = 1; seed < 200; seed++) {
    const c = createCitizens({ cols: 16, rows: 8, kinds: k, perSector: 4, seed });
    c.fill(area);
    if (c.count < 4) continue;
    huddles++;
    const four = [0, 1, 2, 3].map((i) => c.at(i));
    four.forEach((p, i) => { c.hold(p); c.release(p); p.x = 208 + 32 * (i & 1); p.y = 112 + 32 * (i >> 1); });
    let ms = 0;
    for (; four.some((p) => four.every((q) => apart(p, q) < 64)) && ms < 20000; ms += 16) c.update(16, FAR, area, area);
    assert.ok(ms <= 5000, `seed ${seed}: together for ${ms} ms`);
  }
  assert.ok(huddles > 100, "only " + huddles);
});

test("a third goes another way when two already wait at a crosswalk", () => {
  const c = city({ mayCross: () => false, perSector: 4 }), [, seen, area] = rects(spawnCol, spawnRow);
  let twos = 0;
  c.fill(area);
  for (let i = 0; i < 4000; i++) {
    c.update(33, FAR, area, seen);
    const curbs = people(c).filter((p) => p.curb >= 0);
    for (const p of curbs) {
      // Everybody at the same crosswalk: joined to theirs through cells of crosswalk.
      const cells = [p.curb];
      for (let n = 0; n < cells.length; n++) for (const j of [cells[n] - 1, cells[n] + 1, cells[n] - N, cells[n] + N]) if (kinds[j] === CROSS && !cells.includes(j)) cells.push(j);
      const n = curbs.filter((q) => cells.includes(q.curb)).length;
      assert.ok(n <= 2, n + " waiting at one crosswalk");
      if (n === 2) twos++;
    }
  }
  assert.ok(twos > 100, "hardly ever two");
});

test("put in the streets, taken off them and kept away: the same person, never twice", () => {
  const cols = 24, rows = 24, area = { x: 0, y: 0, w: 768, h: 768 }, far = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, none = { x: -9000, y: -9000, w: 0, h: 0 };
  const citizens = createCitizens({ cols, rows, kinds: new Uint8Array(cols * rows).fill(KIND.WALK) });
  citizens.fill(area);
  const p = citizens.at(0), { id, look } = p, others = citizens.count - 1, here = () => { let n = 0; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) n++; return n; };
  assert.equal(citizens.arrive(id, 100, 100), null, "they are there already");
  citizens.dismiss(p, Infinity);
  assert.deepEqual([here(), citizens.count], [0, others]);
  for (let t = 0; t < 20000; t += 100) citizens.update(100, far, area, none);
  assert.equal(here(), 0, "their block does not bring them back");
  assert.equal(citizens.arrive(id, 100, 100), null);
  citizens.absent(id, false);
  const again = citizens.arrive(id, 100, 100);
  assert.deepEqual([again.id, again.look, again.x, again.y, here()], [id, look, 100, 100, 1]);
  citizens.dismiss(again, 0); citizens.absent(id, true);
  assert.equal(citizens.arrive(id, 100, 100), null);
  citizens.drown(id); citizens.absent(id, false);
  assert.equal(citizens.arrive(id, 100, 100), null, "the drowned never");
});

// Kino's car down a long pavement four cells wide, the road on one side and a wall on the other; people stand in its way.
function drivenAt({ speed, dt, kind = { length: 48, width: 26, kind: "car" }, rows = 6, x = 40, y = 3.5 * 32 }) {
  const cols = 400, kinds = Uint8Array.from({ length: cols * rows }, (_, i) => (i < cols ? KIND.SOLID : i >= cols * (rows - 1) ? KIND.ROAD : KIND.WALK)), area = { x: 0, y: 0, w: cols * 32, h: rows * 32 };
  const citizens = createCitizens({ cols, rows, kinds, perSector: 4, max: 64 }), far = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, car = { x, y, hx: 1, hy: 0, speed, vehicle: kind, on: true };
  citizens.limit = 64; citizens.fill(area);
  const people = Array.from({ length: citizens.count }, (_, i) => citizens.at(i));
  return { citizens, car, people, step() { car.x += car.speed * dt / 1000; citizens.update(dt, far, area, area); citizens.beware(car, dt); } };
}
test("his car comes at them: at full speed about half jump aside in time, slowly nearly all; at any rate of frames", () => {
  for (const [speed, least, most] of [[204, 0.4, 0.72], [235, 0.35, 0.7], [100, 0.78, 1], [60, 0.78, 1]]) for (const dt of [1000 / 60, 1000 / 30, 100]) {
    const w = drivenAt({ speed, dt }), met = new Set(), under = new Set();
    for (const p of w.people) { w.citizens.hold(p); p.x = 12700; p.y = 40; } // out of the way until it is their turn
    // They are put in its way as it comes, one every ten cells, standing or walking.
    let next = 500, k = 0;
    while (w.car.x < 390 * 32) {
      if (w.car.x + 260 > next && k < w.people.length) { const p = w.people[k++]; w.citizens.release(p); p.x = next; p.y = w.car.y + (k % 5 - 2) * 5; p.move = 0; p.wait = k % 2 ? 3000 : 0; next += 180; met.add(p); }
      w.step();
      for (const p of met) if (p.x > w.car.x - 24 && p.x < w.car.x + 24 && Math.abs(p.y - w.car.y) < 17) under.add(p);
    }
    const free = 1 - under.size / met.size;
    assert.ok(met.size > 40 && free >= least && free <= most, `${speed} u/s, ${Math.round(dt)} ms: ${free.toFixed(2)} of ${met.size} got away`);
  }
});

test("who jumps lands clear of it, never in a wall; those near run from it for a while, once; a crawling car scares nobody", () => {
  const w = drivenAt({ speed: 80, dt: 16, y: 1.5 * 32 }), [p, near, held] = w.people; // close by the wall
  for (const q of w.people) { w.citizens.hold(q); q.x = 12000; q.y = 100; }
  for (const [q, x, y] of [[p, 400, 1.5 * 32 - 3], [near, 420, 3.3 * 32], [held, 440, 1.5 * 32]]) { w.citizens.release(q); q.x = x; q.y = y; q.wait = 9000; }
  w.citizens.hold(held);
  let jumped = false, ran = 0;
  while (w.car.x < 700) { w.step(); jumped ||= p.move === 2 && p.z > 12; if (near.scared > 0) ran++; assert.ok(p.y >= 32, "in the wall"); if (Math.abs(p.x - w.car.x) < 24) assert.ok(Math.abs(p.y - w.car.y) >= 17, `${p.y - w.car.y}`); }
  assert.ok(jumped && ran > 20);
  assert.deepEqual([held.x, held.y], [440, 1.5 * 32], "who is held stays");
  const slow = drivenAt({ speed: 40, dt: 16 }), [q] = slow.people; q.x = 200; q.y = slow.car.y; q.wait = 9000; q.move = 0;
  for (let k = 0; k < 200; k++) { slow.step(); assert.equal(q.scared, 0); assert.notEqual(q.move, 2); }
});

test("shove: out of its way on their feet, not into a wall or the water", () => {
  const w = drivenAt({ speed: 0, dt: 16 }), [p] = w.people;
  p.x = 1000; p.y = 40; p.move = 0;
  assert.equal(w.citizens.shove(p, 0, -20), false);
  assert.ok(w.citizens.shove(p, 0, 20) && p.y === 60 && p.pose === 0);
});

test("standable: where a fighter may step; never a wall, water or off the map, and the street only when asked", () => {
  const c = createCitizens({ cols: 8, rows: 8, kinds: grid(["#.wX~www", ...Array(7).fill("wwwwwwww")]) }), at = (col, street) => c.standable(col * 32 + 16, 16, street);
  assert.deepEqual([0, 1, 2, 3, 4].map((col) => at(col, false)), [false, false, true, false, false]);
  assert.deepEqual([0, 1, 2, 3, 4].map((col) => at(col, true)), [false, true, true, true, false]);
  assert.equal(c.standable(-1, 16, true), false);
});

test("the walk in eight steps to the four of phase, a cycle every 31 units of a man of 32, and standing is no step", () => {
  const p = { clock: 0 };
  assert.equal(walkStep(p), -1, "never walked");
  const steps = [];
  for (let i = 0; i < 10; i++) { walked(p, i ? 31 * BODY / 8 + 1e-9 : 1e-9, 1000); steps.push([walkStep(p), p.phase]); }
  assert.deepEqual(steps, [[0, 0], [1, 0], [2, 1], [3, 1], [4, 2], [5, 2], [6, 3], [7, 3], [0, 0], [1, 0]]);
  stand(p);
  assert.deepEqual([walkStep(p), p.phase], [-1, 0]);
});

// Clock moved on a second by somebody who covers `speed` units in it, at 60 frames.
const cadence = (speed) => { const p = { clock: 0 }; for (let i = 0; i < 60; i++) walked(p, speed / 60, 1000 / 60); return p.clock; };

test("the legs go as fast as the ground they cover, up to 1.7 times a walk at 40", () => {
  for (const speed of [20, 30, 40, 50]) assert.ok(Math.abs(cadence(speed) - speed * 4 / (31 * BODY)) < 1e-9, `at ${speed}`);
});

// Somebody who goes at `speed` for `ms`, at 60 frames; then what is asked of them.
const go = (p, speed, ms) => { for (let t = 0; t < ms; t += 1000 / 60) walked(p, speed / 60, 1000 / 60); return p; };

test("who goes faster than 75 runs, and goes on running down to 65; nobody who walks or stands does", () => {
  for (const speed of [30, 40, 50, 70]) assert.ok(!go({ clock: 0 }, speed, 2000).run, `at ${speed}`);
  for (const speed of [80, 105, 130, 220]) assert.ok(go({ clock: 0 }, speed, 1000).run, `at ${speed}`);
  const p = go({ clock: 0 }, 100, 1000);
  assert.ok(go(p, 70, 2000).run, "between the two, as they were");
  assert.ok(!go(p, 60, 2000).run);
  assert.ok(!go(p, 70, 2000).run);
  go(p, 130, 1000);
  stand(p);
  assert.ok(!p.run && !go(p, 70, 2000).run, "standing forgets");
});

test("one frame of a long stride is no run: the speed is smoothed", () => {
  const p = go({ clock: 0 }, 40, 1000);
  walked(p, 200 / 60, 1000 / 60);
  assert.ok(!p.run);
});

test("running, a cycle every 45 units, none shorter than 0.45 s", () => {
  const second = (speed) => { const p = go({ clock: 0 }, speed, 1000), { clock } = p; for (let i = 0; i < 60; i++) walked(p, speed / 60, 1000 / 60); return p.clock - clock; };
  for (const speed of [80, 90, 100]) assert.ok(Math.abs(second(speed) - speed * 4 / (50 * BODY)) < 1e-9, `at ${speed}`);
  for (const speed of [105, 130, 220]) assert.ok(Math.abs(second(speed) - 4 / (0.5 * BODY)) < 1e-9, `at ${speed}`);
});

// A lone walker, on their way.
function walking() {
  const at = lone(PLAZA, middle), { c, p, area } = at;
  for (let i = 0; i < 500 && !(p.move === 1 && walkStep(p) >= 0); i++) c.update(16, FAR, area, NONE);
  assert.ok(p.move === 1, "never walked");
  return at;
}

test("who walks goes through all eight steps by the ground covered; standing, after a short moment, none", () => {
  const { c, p, area } = lone(PLAZA, middle), seen = new Set();
  let idle = 0;
  for (let i = 0; i < 600; i++) {
    const { x, y, clock } = p;
    c.update(16, FAR, area, NONE);
    const ground = Math.hypot(p.x - x, p.y - y);
    assert.ok(Math.abs(p.clock - clock - ground * 4 / (31 * BODY)) < 1e-9, "no more and no less than they walked");
    idle = ground > 0 ? 0 : idle + 16;
    if (ground > 0) { seen.add(walkStep(p)); assert.ok(walkStep(p) >= 0 && walkStep(p) >> 1 === p.phase); }
    else if (idle > STILL_MS) assert.deepEqual([walkStep(p), p.phase], [-1, 0]);
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test("blocked, they keep their step for a moment, then stand, and resume where they were in the cycle", () => {
  const { c, p, area } = walking(), { clock } = p, step = walkStep(p);
  p.pace = 0; // on their way, and getting nowhere
  c.update(100, FAR, area, NONE);
  assert.equal(walkStep(p), step, "no flicker");
  c.update(100, FAR, area, NONE);
  assert.deepEqual([walkStep(p), p.clock], [-1, clock]);
  p.pace = 40;
  c.update(1, FAR, area, NONE);
  assert.deepEqual([walkStep(p), p.clock > clock && p.clock < clock + 0.01], [step, true]);
});

test("pushed or thrown about, they do not step", () => {
  const { c, p, area } = walking(), { clock, x, y } = p;
  c.hold(p, "test");
  for (let i = 0; i < 20; i++) { c.move(p, i < 10 ? 1 : -1, 0); c.update(16, FAR, area, NONE); }
  c.shove(p, 1, 0);
  assert.ok(p.x !== x || p.y !== y);
  assert.deepEqual([p.clock, walkStep(p), p.phase], [clock, -1, 0]);
});

test("without a habit whoever stays does as before: a step, and a rest", () => {
  const k = new Uint8Array(400).fill(WALK), c = createCitizens({ cols: 20, rows: 20, kinds: k, fills: () => false }), p = c.come(7, 336, 336), all = { x: 0, y: 0, w: 640, h: 640 };
  c.keep(p, 336, 336, 3, 3, 1, 2); // no habits in this city: asked for one or not
  let steps = 0, rests = 0, was = 0;
  for (let t = 0; t < 60000; t += 20) { c.update(20, FAR, all, NONE); if (p.move !== was) { if (p.move) steps++; else rests++; was = p.move; } assert.ok(Math.hypot(p.x - 336, p.y - 336) < 4 * 32); }
  assert.deepEqual([p.habit, p.haste], [0, 1]);
  assert.ok(steps > 3 && rests > 3, `${steps} ${rests}`);
});

// Two rooms joined by a lane from cell 6 to 17, along x or along y; ways are { to }: along the lane's row, then across it.
const L = 24, laneTown = (along) => {
  const at = (a, b) => (along === "x" ? b * L + a : a * L + b), k = new Uint8Array(L * L).fill(SOLID), on = (i) => (along === "x" ? [i % L, Math.floor(i / L)] : [Math.floor(i / L), i % L]);
  for (let a = 1; a < L - 1; a++) for (let b = 8; b < 16; b++) if (b === 12 || a < 6 || a > 17) k[at(a, b)] = WALK;
  const next = ({ to }, i) => {
    const [a, b] = on(i), [ta, tb] = on(to), inLane = a > 4 && a < 19;
    if (i === to) return i;
    return Math.sign(ta - a) && (b === 12 || Math.abs(ta - a) < 5) ? at(a + Math.sign(ta - a), b) : at(a, b + Math.sign((inLane || Math.abs(ta - a) >= 5 ? 12 : tb) - b));
  };
  const c = createCitizens({ cols: L, rows: L, kinds: k, fills: () => false, next, habits: createHabits({ kinds: k, cols: L, rows: L }) });
  return { c, k, at, on, put: (id, a, b) => { const p = c.come(id, on(at(a, b))[along === "x" ? 0 : 1] * 32 + 16, on(at(a, b))[along === "x" ? 1 : 0] * 32 + 16); assert.ok(p, "no room"); return p; } };
};
for (const along of ["x", "y"]) for (const [name, habit, range] of [["who sells", HABIT.POST, 0.5], ["a guard", HABIT.POST, 2], ["who waits", HABIT.WAIT, 0.5]]) test(`in a lane along ${along} ten people, from both ends, go past ${name}, who does not move by a unit; nobody is stuck`, () => {
  for (const dt of [16, 100]) {
    const { c, at, put } = laneTown(along), all = { x: 0, y: 0, w: L * 32, h: L * 32 }, keeper = put(1, 12, 12), here = (p) => Math.floor(p.y / 32) * L + Math.floor(p.x / 32);
    if (range < 1 && habit === HABIT.POST) c.post(keeper.x, keeper.y);
    c.keep(keeper, keeper.x, keeper.y, range, 1, habit);
    for (let t = 0; t < 1000; t += dt) c.update(dt, FAR, all, NONE);
    if (range > 1) { // wherever by the wall they stand
      for (let t = 0; t < 8000 && keeper.move; t += dt) c.update(dt, FAR, all, NONE);
      Object.assign(keeper, { until: 1e9 });
    } else assert.equal(here(keeper), at(12, 12));
    const { x, y } = keeper, spot = here(keeper), list = [];
    for (let i = 0; i < 10; i++) { const west = i % 2 === 0, p = put(10 + i, west ? 1 + (i >> 1) % 3 : 22 - (i >> 1) % 3, 9 + (i >> 1)); c.send(p, { to: at(west ? 22 - (i >> 1) % 3 : 1 + (i >> 1) % 3, 9 + (i >> 1)) }); list.push(p); }
    let together = 0, near = Infinity, t = 0;
    const been = new Set();
    for (; t < 240000 && !list.every((p) => p.there); t += dt) {
      c.update(dt, FAR, all, NONE);
      assert.deepEqual([keeper.x, keeper.y], [x, y], "moved");
      const beside = list.filter((p) => here(p) === spot);
      for (const p of beside) { been.add(p.id); near = Math.min(near, Math.hypot(p.x - x, p.y - y)); }
      together = beside.length > 1 ? together + dt : 0;
      assert.ok(together <= 1000, "more than one at a time");
    }
    assert.ok(list.every((p) => p.there), `${list.filter((p) => !p.there).length} held up`);
    assert.equal(been.size, 10);
    assert.ok(near >= 6, `through them: ${near}`); // with a wall to the north they pass south of them, where some stand already
  }
});

test("past whoever is at their post only where there is no way round, and nobody else shares a cell", () => {
  const n = 20, k = new Uint8Array(n * n).fill(WALK), c = createCitizens({ cols: n, rows: n, kinds: k, fills: () => false, next: (w, i) => (i % n === w.to % n ? i : i + 1), habits: createHabits({ kinds: k, cols: n, rows: n }) }), all = { x: 0, y: 0, w: 640, h: 640 };
  const keeper = c.come(1, 336, 336), p = c.come(2, 176, 336);
  c.keep(keeper, 336, 336, 0.5, 1, HABIT.POST); c.send(p, { to: 10 * n + 16 });
  for (let t = 0; t < 20000 && !p.there; t += 16) { c.update(16, FAR, all, NONE); assert.ok(Math.floor(p.x / 32) !== 10 || Math.floor(p.y / 32) !== 10, "through their cell"); }
  assert.ok(p.there);
});

test("no two in the streets are dressed alike, as people come and go", () => {
  let asked = 0, changed = 0;
  const c = city({ max: LIMIT, perSector: 3, dress: (p, pool, n) => { asked++; const v = dressAmong(p, pool, n); if (v) changed++; return v; } });
  let first = 0;
  for (let step = 0; step < 60; step++) {
    const x = 400 + (step % 12) * (SIZE - 800) / 11, y = 400 + Math.floor(step / 12) * (SIZE - 800) / 4;
    for (let i = 0; i < 5; i++) c.update(100, FAR, { x: x - 500, y: y - 300, w: 1000, h: 600 }, NONE);
    first ||= asked;
    const keys = people(c).map((p) => outfitKey(p.look, p.variant));
    assert.equal(new Set(keys).size, keys.length, `step ${step}`);
  }
  assert.ok(asked > first * 3 && changed, `people came and went, and some had to change: ${asked} came, ${changed} changed`);
});

test("fetched: who is out stays out while waited for, is lifted lying, moved, and dropped out cold again", () => {
  const { c, p, area, tick } = promenade(Array(12).fill("w".repeat(24)), { max: 1 });
  put(c, p, 400, 200);
  assert.equal(c.lift(p, "crew"), false, "not out");
  c.knockOut(p);
  for (let t = 0; t < OUT_MS + 5000; t += 100) { tick(100); c.await(p); assert.ok(p.out >= 5000); }
  assert.deepEqual([p.pose, c.held(p)], [POSE.DOWN, true]);
  assert.deepEqual([c.lift(p, "crew"), p.pose, p.out, p.energy, p.by, c.lifted(p)], [true, POSE.DOWN, 0, 0, "crew", true]);
  tick(OUT_MS * 2);
  assert.deepEqual([p.pose, c.held(p), c.lifted(p)], [POSE.DOWN, true, true], "gets up by themselves");
  assert.equal(c.move(p, 20, 0), true);
  c.drop(p);
  assert.ok(p.out > 0 && p.by === "out" && !c.lifted(p));
  tick(OUT_MS + 2000);
  assert.deepEqual([c.held(p), p.pose], [false, POSE.NONE]);
  // Left behind while carried: out, where they were, not up and healthy.
  c.knockOut(p); c.lift(p, "crew");
  const { id } = p;
  c.update(16, FAR, AWAY, NONE);
  assert.equal(c.count, 0);
  assert.equal(c.back(id)?.pose, POSE.DOWN);
});
