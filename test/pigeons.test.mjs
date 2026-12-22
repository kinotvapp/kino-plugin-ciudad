import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPigeons } from "../game/pigeons.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { houseScene } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { solidGrid, isSolidCell } from "../game/collide.mjs";
import { laneRoad } from "../game/lanes.mjs";

const DT = 33;
const kino = (x, y, vx = 0, vy = 0, running = false) => ({ x, y, vx, vy, running });
const AWAY = kino(1650, 1000); // 650 u off: the flock is updated but not bothered
const open = () => true;
const flock = (o = {}) => createPigeons({ spots: [{ x: 1000, y: 1000 }], isFree: open, ...o });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const birds = (p) => p.list.slice(0, p.count);
const run = (p, ms, k, each) => { for (let t = 0; t < ms; t += DT) { p.update(DT, k); each?.(t + DT); } };
const born = (o) => { const p = flock(o); p.update(DT, AWAY); return p; };
function apart(list, label = "") {
  const down = list.filter((b) => !b.flying);
  for (const [i, a] of down.entries()) for (const b of down.slice(i + 1)) assert.ok(dist(a, b) >= 8 - 1e-9, `${label} birds ${dist(a, b)} apart`);
}
// One bird, put somewhere known.
const lone = (o) => { const p = born({ perSpot: 1, ...o }); return [p, p.list[0]]; };

test("4 birds a spot, within 60 u, on free ground, 8 u apart; no more than max", () => {
  const isFree = (x) => x >= 1000;
  const p = born({ isFree });
  assert.equal(p.count, 4);
  for (const b of birds(p)) assert.ok(dist(b, { x: 1000, y: 1000 }) <= 60 && b.x >= 1000 && b.z === 0 && !b.flying && b.cell < 3);
  apart(birds(p));
  const spots = Array.from({ length: 9 }, (_, i) => ({ x: 900 + i * 25, y: 1000 }));
  assert.equal(born({ spots }).count, 24);
});

test("a flock left alone never flies; it stands, pecks and takes steps at 12 u/s", () => {
  const p = born(), seen = new Set();
  let was = birds(p).map((b) => ({ x: b.x, y: b.y }));
  run(p, 120000, AWAY, () => {
    assert.equal(p.took, 0);
    birds(p).forEach((b, i) => {
      assert.ok(!b.flying && b.z === 0 && dist(b, { x: 1000, y: 1000 }) <= 60);
      assert.ok(dist(b, was[i]) <= 12 * DT / 1000 + 1e-9);
      seen.add(b.cell);
      was[i] = { x: b.x, y: b.y };
    });
    apart(birds(p));
  });
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
});

test("Kino within 30 u walking or 80 u running puts a bird up, not from further", () => {
  for (const [running, near, far] of [[false, 29, 56], [true, 79, 82]]) {
    for (const [d, up] of [[near, 1], [far, 0]]) {
      const [p, b] = lone();
      p.update(1, kino(b.x - d, b.y, 60, 0, running));
      assert.equal(p.took, up, `${running ? "running" : "walking"} at ${d}`);
      assert.equal(b.flying, !!up);
    }
  }
});

test("a scare within 90 u puts it up; one or many", () => {
  for (const [d, up] of [[89, 1], [92, 0]]) {
    for (const wrap of [(s) => s, (s) => [s]]) {
      const [p, b] = lone();
      p.update(1, AWAY, wrap({ x: b.x + d, y: b.y }));
      assert.equal(p.took, up, `${d}`);
    }
  }
});

test("walking slowly past at 30-55 u it walks away instead", () => {
  const [p, b] = lone();
  const from = { x: b.x - 45, y: b.y };
  const before = dist(b, from);
  run(p, 500, kino(from.x, from.y, 60, 0));
  assert.ok(!b.flying && dist(b, from) > before + 4 && !b.mirror, `${before} -> ${dist(b, from)}`);
});

test("neighbours within 40 u follow after 50-250 ms", () => {
  const p = born();
  const [first, ...rest] = birds(p);
  const at = new Map();
  const near = rest.filter((b) => dist(b, first) <= 40);
  // a scare that only the first one is close enough to hear
  const away = { x: 0, y: 0 };
  for (const b of rest) { away.x += first.x - b.x; away.y += first.y - b.y; }
  const n = Math.hypot(away.x, away.y);
  const scare = { x: first.x + away.x / n * 89.9, y: first.y + away.y / n * 89.9 };
  const heard = birds(p).filter((b) => dist(b, scare) <= 90);
  assert.ok(near.length > 0 && heard.length < p.count, "setup");
  for (let t = 0; t <= 2000; t += 10) {
    p.update(10, AWAY, t ? null : scare);
    for (const b of birds(p)) if (b.flying && !at.has(b)) at.set(b, t);
  }
  for (const b of near) if (!heard.includes(b)) assert.ok(at.get(b) >= 50 && at.get(b) <= 270, `followed at ${at.get(b)}`);
});

test("in the air: z 90 after 700 ms, away from Kino at 110-150 u/s, wings at 8 beats a second, then a free place 120 u from him", () => {
  const spots = [{ x: 1000, y: 1000 }, { x: 1200, y: 1000 }];
  const p = born({ spots, perSpot: 1 }), b = birds(p).find((q) => q.x < 1100), k = kino(b.x - 20, b.y);
  p.update(1, k);
  assert.ok(b.flying);
  const from = { x: b.x, y: b.y }, cells = [];
  for (let t = 0; t < 690; t += 10) { p.update(10, k); cells.push(b.cell); }
  p.update(10, k);
  assert.ok(Math.abs(b.z - 90) < 0.5, `z ${b.z}`);
  const speed = dist(b, from) / 0.7;
  assert.ok(speed >= 109 && speed <= 151 && b.x > from.x, `speed ${speed}`);
  assert.deepEqual([...new Set(cells)].sort(), [3, 4, 5]);
  const beats = cells.filter((c, i) => c === 3 && cells[i - 1] !== 3).length / 0.69;
  assert.ok(beats > 6.5 && beats < 9.5, `${beats} beats`);
  let glided = 0;
  for (let t = 0; b.flying && t < 12000; t += 10) { p.update(10, k); if (b.z < 40 && b.cell === 4) glided++; }
  assert.ok(!b.flying && b.z === 0 && glided > 10);
  assert.ok(dist(b, k) >= 120, `landed ${dist(b, k)} from him`);
  assert.ok(spots.some((s) => dist(s, b) <= 60));
});

test("with nowhere to land it circles, leaves after 12 s, and comes back without appearing within 500 u", () => {
  let free = true;
  const [p, b] = lone({ isFree: () => free });
  const spot = { x: 1000, y: 1000 };
  free = false;
  const k = kino(b.x - 20, b.y);
  p.update(1, k);
  let t = 0, gone = 0;
  while (p.count && t < 30000) { p.update(DT, k); t += DT; gone = dist(b, k); }
  assert.equal(p.count, 0);
  assert.ok(t >= 12000 && gone >= 495, `gone at ${t} ms, ${gone} u`);
  free = true;
  run(p, 2000, kino(1100, 1000)); // too close to the spot (250 u)
  assert.equal(p.count, 0);
  const near = kino(1330, 1000);
  run(p, 300, near, () => { if (p.count) assert.ok(dist(p.list[0], near) >= 500 - 150 * 0.3); });
  assert.equal(p.count, 1, "flies back");
  run(p, 9000, near);
  assert.ok(!b.flying && dist(b, spot) <= 60 && dist(b, near) >= 250);
});

test("nothing moves while every spot is more than 700 u away", () => {
  const p = born();
  const before = JSON.stringify(birds(p));
  run(p, 5000, kino(1800, 1000, 120, 0, true), () => assert.equal(p.took, 0));
  assert.equal(JSON.stringify(birds(p)), before);
});

test("the same seed gives the same flock; the list and its birds are reused", () => {
  const story = (p) => {
    run(p, 3000, AWAY);
    run(p, 3000, kino(1000, 1000, 60, 0));
    return JSON.stringify(birds(p));
  };
  const a = flock({ seed: 5 }), list = a.list, first = [...list];
  assert.equal(story(a), story(flock({ seed: 5 })));
  assert.equal(a.list, list);
  for (const b of birds(a)) assert.ok(first.length === 0 || a.list.includes(b));
});

// ---- on the real map ----
const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const anyUv = new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) });
const barrio = houseScene(map.objects, anyUv, PROPS, { tile: 32, floorH: 32 });
const layers = map.layers.filter((L) => L.type === "tilelayer");
const grid = solidGrid(map.cols, map.rows, 32, (c, r) => layers.some((L) => { const g = map.tileAt(L.name, c, r); return g?.properties.solid === true && g.id !== 4; }));
const rects = [...barrio.solids, ...barrio.water];
const road = laneRoad(map);
const isFree = (x, y) => {
  const c = Math.floor(x / 32), r = Math.floor(y / 32);
  return !isSolidCell(grid, c, r) && map.tileAt("ground", c, r)?.id !== 4 && !road(c, r) && !rects.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
};
const spots = map.objects.filter((o) => o.type === "pigeons").map((o) => ({ x: o.x, y: o.y }));
const plaza = spots.filter((s) => s.x < 3000 && s.y < 3000);
const middle = { x: plaza.reduce((n, s) => n + s.x, 0) / plaza.length, y: plaza.reduce((n, s) => n + s.y, 0) / plaza.length };

// Checks after every update: no bird twice or lost in the list, none stuck, and none appears, vanishes or jumps in sight.
function watch(p) {
  const last = new Map(), air = new Map(), known = new Set();
  let started = false;
  return (k) => {
    const now = birds(p);
    assert.equal(new Set(now).size, now.length);
    for (const b of now) known.add(b);
    assert.ok(known.size <= 24, "more birds than there are");
    for (const b of now) {
      assert.ok(Number.isFinite(b.x + b.y + b.z), "NaN");
      const was = last.get(b);
      if (started && (!was || dist(b, was) > 12)) {
        assert.ok(dist(b, k) >= 495, `appeared ${dist(b, k)} from Kino`);
        if (was) assert.ok(dist(was, k) >= 495, `vanished ${dist(was, k)} from Kino`);
      }
      if (!b.flying) { assert.ok(isFree(b.x, b.y), `on closed ground ${b.x},${b.y}`); air.delete(b); }
      else air.set(b, (air.get(b) ?? 0) + DT);
      assert.ok((air.get(b) ?? 0) < 40000, "stuck in the air");
    }
    for (const [b, was] of last) if (!now.includes(b)) assert.ok(dist(was, k) >= 495, `vanished ${dist(was, k)} from Kino`);
    apart(now);
    last.clear();
    for (const b of now) last.set(b, { x: b.x, y: b.y });
    started = true;
  };
}

// Kino in a straight line (his own collisions do not matter to the birds).
function go(p, check, from, to, speed, each) {
  const d = dist(from, to), n = Math.max(1, Math.ceil(d / (speed * DT / 1000)));
  const k = kino(from.x, from.y, (to.x - from.x) / d * speed, (to.y - from.y) / d * speed, speed > 60);
  for (let i = 1; i <= n; i++) {
    k.x = from.x + (to.x - from.x) * i / n; k.y = from.y + (to.y - from.y) * i / n;
    p.update(DT, k);
    check(k);
    each?.(k);
  }
}

test("real map: 14 spots, 6 of them in the plaza", () => {
  assert.equal(spots.length, 14);
  assert.equal(plaza.length, 6);
});

test("real map: walking or running through the plaza scatters them every time", () => {
  for (const speed of [60, 120]) {
    const p = createPigeons({ spots, isFree }), check = watch(p);
    const start = { x: middle.x - 650, y: middle.y };
    p.update(DT, kino(start.x, start.y));
    check(start);
    assert.equal(p.count, 24);
    const passed = new Set(), flew = new Set();
    go(p, check, start, { x: middle.x + 400, y: middle.y }, speed, (k) => {
      for (const b of birds(p)) { if (b.flying) flew.add(b); else if (dist(b, k) <= (speed > 60 ? 79 : 29)) passed.add(b); }
    });
    assert.equal(passed.size, 0, `${speed}: a bird let him come close`);
    assert.ok(flew.size >= 4, `${speed}: ${flew.size} flew`);
  }
});

test("real map: from the plaza to the lake and back, the 24 birds go with him, out of sight", () => {
  const water = barrio.water[0];
  const lake = spots.filter((s) => !plaza.includes(s)).sort((a, b) => dist(a, water) - dist(b, water))[0];
  const p = createPigeons({ spots, isFree }), check = watch(p);
  const home = { x: middle.x - 600, y: middle.y }, there = { x: lake.x - 600, y: lake.y };
  p.update(DT, kino(home.x, home.y));
  check(home);
  go(p, check, home, there, 120);
  go(p, check, there, there, 1);
  const inRange = spots.filter((s) => dist(s, there) <= 700);
  const at = (list) => birds(p).filter((b) => list.some((s) => dist(b, s) <= 61)).length;
  assert.ok(inRange.includes(lake));
  assert.equal(at(inRange), Math.min(24, inRange.length * 4), "birds at the lake");
  go(p, check, there, lake, 120);
  go(p, check, lake, home, 120);
  for (let i = 0; i < 600; i++) { p.update(DT, kino(home.x, home.y)); check(home); }
  assert.equal(p.count, 24);
  assert.equal(at(plaza), 24, "all back in the plaza");
});

test("real map: 10 minutes of Kino running about the plaza, then they all settle", () => {
  const p = createPigeons({ spots, isFree, seed: 3 }), check = watch(p);
  let seed = 9;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let at = { x: middle.x, y: middle.y }, t = 0, took = 0;
  p.update(DT, kino(at.x, at.y));
  check(at);
  while (t < 600000) {
    const to = { x: middle.x + (rand() - 0.5) * 500, y: middle.y + (rand() - 0.5) * 400 };
    const speed = rand() < 0.5 ? 60 : 120;
    go(p, check, at, to, speed, () => { took += p.took; t += DT; });
    at = to;
  }
  assert.ok(took > 200, `${took} take-offs`);
  const off = { x: middle.x + 640, y: middle.y };
  for (let i = 0; i < 1800; i++) { p.update(DT, kino(off.x, off.y)); check(off); }
  assert.equal(p.count, 24);
  assert.ok(birds(p).every((b) => !b.flying), "somebody is still up");
});
