import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPigeons, createFlap, inView } from "../game/pigeons.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { houseScene } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { solidGrid, isSolidCell } from "../game/collide.mjs";
import { laneRoad } from "../game/lanes.mjs";
import { FOV, Z_WALK, Z_RUN } from "../game/camera.mjs";
import { clampCamera, groundRect } from "../game/kit/td-math.mjs";

const DT = 16, ASPECT = 2340 / 1080;
// What main.js passes: the ground seen at running height grown by 128 u, around the camera (clamped when there is a map).
function around(cam) {
  const a = groundRect({}, cam.x, cam.y, Z_RUN, FOV, ASPECT);
  a.x -= 128; a.y -= 128; a.w += 256; a.h += 256;
  return a;
}
const inside = (a, p) => p.x >= a.x && p.x < a.x + a.w && p.y >= a.y && p.y < a.y + a.h;
const tick = (p, dt, k, scares = null) => p.update(dt, k, scares, around(k));
const kino = (x, y, vx = 0, vy = 0, running = false) => ({ x, y, vx, vy, running });
const AWAY = kino(1650, 1000); // 650 u off: the flock is updated but not bothered
const FAR = kino(2400, 1000); // the spot is more than 300 u outside the area
const open = () => true;
const flock = (o = {}) => createPigeons({ spots: [{ x: 1000, y: 1000 }], isFree: open, ...o });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const birds = (p) => p.list.slice(0, p.count);
const run = (p, ms, k, each) => { for (let t = 0; t < ms; t += DT) { tick(p, DT, k); each?.(t + DT); } };
const born = (o) => { const p = flock(o); tick(p, DT, AWAY); return p; };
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
      tick(p, 1, kino(b.x - d, b.y, 60, 0, running));
      assert.equal(p.took, up, `${running ? "running" : "walking"} at ${d}`);
      assert.equal(b.flying, !!up);
    }
  }
});

test("a scare within 90 u puts it up", () => {
  for (const [d, up] of [[89, 1], [92, 0]]) {
    const [p, b] = lone();
    tick(p, 1, AWAY, [{ x: b.x + d, y: b.y }]);
    assert.equal(p.took, up, `${d}`);
  }
});

test("a scare may carry its own reach: a dog frightens only close up", () => {
  for (const [d, up] of [[29, 1], [31, 0]]) {
    const [p, b] = lone();
    tick(p, 1, AWAY, [{ x: b.x + d, y: b.y, r: 30 }]);
    assert.equal(p.took, up, `${d}`);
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
    tick(p, 10, AWAY, t ? null : [scare]);
    for (const b of birds(p)) if (b.flying && !at.has(b)) at.set(b, t);
  }
  for (const b of near) if (!heard.includes(b)) assert.ok(at.get(b) >= 50 && at.get(b) <= 270, `followed at ${at.get(b)}`);
});

test("in the air: z 90 after 700 ms, away from Kino at 110-150 u/s, wings at 8 beats a second, then a free place 120 u from him", () => {
  const spots = [{ x: 1000, y: 1000 }, { x: 1200, y: 1000 }];
  const p = born({ spots, perSpot: 1 }), b = birds(p).find((q) => q.x < 1100), k = kino(b.x - 20, b.y);
  tick(p, 1, k);
  assert.ok(b.flying);
  const from = { x: b.x, y: b.y }, cells = [];
  for (let t = 0; t < 690; t += 10) { tick(p, 10, k); cells.push(b.cell); }
  tick(p, 10, k);
  assert.ok(Math.abs(b.z - 90) < 0.5, `z ${b.z}`);
  const speed = dist(b, from) / 0.7;
  assert.ok(speed >= 109 && speed <= 151 && b.x > from.x, `speed ${speed}`);
  assert.deepEqual([...new Set(cells)].sort(), [3, 4, 5]);
  const beats = cells.filter((c, i) => c === 3 && cells[i - 1] !== 3).length / 0.69;
  assert.ok(beats > 6.5 && beats < 9.5, `${beats} beats`);
  let glided = 0;
  for (let t = 0; b.flying && t < 12000; t += 10) { tick(p, 10, k); if (b.z < 40 && b.cell === 4) glided++; }
  assert.ok(!b.flying && b.z === 0 && glided > 10);
  assert.ok(dist(b, k) >= 120, `landed ${dist(b, k)} from him`);
  assert.ok(spots.some((s) => dist(s, b) <= 60));
});

// A bird that found nowhere to land, gave up and left: returns [flock, bird, open the ground again].
function givenUp() {
  let free = true;
  const [p, b] = lone({ isFree: () => free });
  free = false;
  const k = kino(b.x - 20, b.y);
  tick(p, 1, k);
  let t = 0, was = null;
  while (p.count && t < 40000) { was = { x: b.x, y: b.y }; tick(p, DT, k); t += DT; }
  assert.equal(p.count, 0);
  assert.ok(t >= 12000, `gone at ${t} ms`);
  assert.ok(!inside(around(k), was) || !inside(around(k), b), "vanished in sight");
  free = true;
  return [p, b];
}

test("with nowhere to land it leaves after 12 s, out of sight, and flies back in from outside the area", () => {
  const [p, b] = givenUp(), k = kino(1330, 1000);
  for (let t = 0; !p.count && t < 500; t += DT) tick(p, DT, k);
  assert.equal(p.count, 1);
  assert.ok(b.flying && !inside(around(k), b), `appeared at ${b.x},${b.y}`);
  assert.ok(b.air <= DT, `air ${b.air}`); // starts over
  assert.ok(Math.abs(b.turn) >= 0.6, `turn ${b.turn}`);
  run(p, 12000, k);
  assert.ok(!b.flying && dist(b, { x: 1000, y: 1000 }) <= 60 && dist(b, k) >= 120);
});

test("a bird whose landing Kino reaches climbs again, without jumping, and lands elsewhere", () => {
  const [p, b] = givenUp();
  tick(p, 300, kino(1330, 1000));
  while (b.z > 20) tick(p, DT, kino(1330, 1000));
  const k = kino(b.tx, b.ty);
  let z = b.z, top = 0;
  for (let t = 0; t < 8000; t += DT) {
    tick(p, DT, k);
    assert.ok(Math.abs(b.z - z) <= 12, `z ${z} -> ${b.z}`);
    z = b.z; top = Math.max(top, z);
  }
  assert.ok(top > 60, `only climbed to ${top}`);
  assert.equal(p.count, 1, "it did not give up at once");
  assert.ok(!b.flying && dist(b, k) >= 120);
});

test("walking away, its legs alternate", () => {
  const [p, b] = lone(), x = b.x - 45, cells = [];
  for (let i = 0; i < 40; i++) { tick(p, 33, kino(x, b.y, 60, 0)); cells.push(b.cell); }
  const changes = cells.filter((c, i) => i && c !== cells[i - 1]).length;
  assert.deepEqual([...new Set(cells)].sort(), [0, 1]);
  assert.ok(changes >= 6, cells.join(""));
});

test("a lone spot with Kino in the middle of it: they land on the free ground around, within 160 u", () => {
  const p = born(), spot = { x: 1000, y: 1000 }, k = kino(spot.x, spot.y);
  tick(p, 1, k, [spot]);
  assert.equal(p.took, 4);
  run(p, 9000, k);
  assert.equal(p.count, 4);
  for (const b of birds(p)) assert.ok(!b.flying && dist(b, k) >= 100 && dist(b, spot) <= 160, `${b.flying} ${dist(b, spot)}`); // landed 120 off, may have stepped back in
});

test("nothing on the ground moves while no spot is near the area; a bird in the air goes on", () => {
  const p = born();
  const before = JSON.stringify(birds(p));
  run(p, 5000, kino(2400, 1000, 120, 0, true), () => assert.equal(p.took, 0));
  assert.equal(JSON.stringify(birds(p)), before);
  const [q, b] = lone();
  tick(q, 1, kino(b.x - 20, b.y));
  const from = { x: b.x, y: b.y };
  run(q, 500, FAR);
  assert.ok(dist(b, from) > 40, "frozen in the air");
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
  for (const b of birds(a)) assert.ok(first.includes(b));
});

// ---- on the real map ----
const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const anyUv = new Proxy({}, { get: (_, k) => (k === "signLine" ? () => ({ w: 40 }) : k === "groundAt" || k === "surfaceAt" ? () => ({}) : k === "colonial" ? { ink: { base: [], wood: [] }, teja: {} } : new Proxy({}, { get: () => ({}) })) });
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
const statue = map.objects.find((o) => o.type === "statue"); // in the middle of the plaza
const plaza = spots.filter((s) => dist(s, statue) < 640);
const middle = { x: plaza.reduce((n, s) => n + s.x, 0) / plaza.length, y: plaza.reduce((n, s) => n + s.y, 0) / plaza.length };

const W = map.cols * 32, H = map.rows * 32;
const view = (k) => around(clampCamera({}, k.x, k.y, k.running ? Z_RUN : Z_WALK, FOV, ASPECT, W, H));

// Updates as the game does and checks: no bird twice or lost in the list, none stuck, none jumping in height, and none
// appearing, vanishing or jumping inside the area.
function watch(p) {
  const last = new Map(), air = new Map(), known = new Set();
  let started = false;
  return (k, scares = null) => {
    const area = view(k);
    p.update(DT, k, scares, area);
    const now = birds(p);
    assert.equal(new Set(now).size, now.length);
    for (const b of now) known.add(b);
    assert.ok(known.size <= 24, "more birds than there are");
    for (const b of now) {
      assert.ok(Number.isFinite(b.x + b.y + b.z), "NaN");
      const was = last.get(b);
      if (started && (!was || dist(b, was) > 12)) {
        assert.ok(!inside(area, b), `appeared in sight at ${b.x},${b.y}, Kino ${k.x},${k.y}`);
        if (was) assert.ok(!inside(area, was), `vanished in sight from ${was.x},${was.y}`);
      } else if (was) assert.ok(Math.abs(b.z - was.z) <= 12, `z ${was.z} -> ${b.z}`);
      if (!b.flying) { assert.ok(isFree(b.x, b.y), `on closed ground ${b.x},${b.y}`); air.delete(b); }
      else air.set(b, (air.get(b) ?? 0) + DT);
      assert.ok((air.get(b) ?? 0) < 40000, "stuck in the air");
    }
    for (const [b, was] of last) if (!now.includes(b)) assert.ok(!inside(area, was), `vanished in sight from ${was.x},${was.y}`);
    apart(now);
    last.clear();
    for (const b of now) last.set(b, { x: b.x, y: b.y, z: b.z });
    started = true;
  };
}

// Kino in a straight line (his own collisions do not matter to the birds).
function go(check, from, to, speed, each) {
  const d = dist(from, to), n = Math.max(1, Math.ceil(d / (speed * DT / 1000)));
  const k = kino(from.x, from.y, d ? (to.x - from.x) / d * speed : 0, d ? (to.y - from.y) / d * speed : 0, speed > 60);
  for (let i = 1; i <= n; i++) {
    k.x = from.x + (to.x - from.x) * i / n; k.y = from.y + (to.y - from.y) * i / n;
    check(k);
    each?.(k);
  }
}

test("real map: 6 spots in the plaza and more in every later neighbourhood", () => {
  assert.ok(spots.length >= 19, String(spots.length)); // grows with the map
  assert.equal(plaza.length, 6);
});

test("real map: walking or running through the plaza scatters them every time", () => {
  for (const speed of [60, 120]) {
    const p = createPigeons({ spots, isFree }), check = watch(p);
    const start = { x: middle.x - 650, y: middle.y };
    check(kino(start.x, start.y));
    assert.equal(p.count, 24);
    const passed = new Set(), reached = new Set(), flew = new Set();
    go(check, start, { x: middle.x + 400, y: middle.y }, speed, (k) => {
      for (const b of birds(p)) {
        if (b.flying) flew.add(b);
        if (dist(b, k) > (speed > 60 ? 79 : 29)) continue;
        reached.add(b);
        if (!b.flying) passed.add(b);
      }
    });
    assert.equal(passed.size, 0, `${speed}: a bird let him come close`);
    assert.ok(reached.size > 0);
    for (const b of reached) assert.ok(flew.has(b), `${speed}: one within reach never flew`);
  }
});

test("real map: from the plaza to the lake and back, the 24 birds go with him, out of sight", () => {
  const water = barrio.water[0];
  const lake = spots.filter((s) => !plaza.includes(s)).sort((a, b) => dist(a, water) - dist(b, water))[0];
  for (const speed of [60, 120]) {
    const p = createPigeons({ spots, isFree }), check = watch(p);
    const home = { x: middle.x - 600, y: middle.y }, there = { x: lake.x - 600, y: lake.y };
    check(kino(home.x, home.y));
    go(check, home, there, speed);
    for (let i = 0; i < 600; i++) check(kino(there.x, there.y));
    const at = (list) => birds(p).filter((b) => list.some((s) => dist(b, s) <= 61)).length;
    assert.ok(at([lake]) >= 4, "birds at the lake");
    go(check, there, lake, speed);
    go(check, lake, home, speed);
    for (let i = 0; i < 1800; i++) check(kino(home.x, home.y));
    assert.equal(p.count, 24);
    assert.equal(at(plaza), 24, "all back in the plaza");
  }
});

test("real map: with the camera clamped at the map's edges and corners nothing pops in or out of sight either", () => {
  // Every corner, then the edge beside the flock nearest to it, then that flock.
  const stops = [[60, 60], [60, H - 60], [W - 60, H - 60], [W - 60, 60]].flatMap(([x, y]) => {
    const spot = [...spots].sort((a, b) => dist(a, { x, y }) - dist(b, { x, y }))[0];
    return [{ x, y }, { x, y: spot.y }, spot];
  });
  for (const speed of [60, 120]) {
    const p = createPigeons({ spots, isFree, seed: 4 }), check = watch(p);
    const sides = new Set(); // the edges at which the camera stood still with birds in sight
    check(kino(stops[0].x, stops[0].y));
    for (let i = 1; i < stops.length; i++) go(check, stops[i - 1], stops[i], speed, (k) => {
      const area = view(k), side = k.x < 300 ? "west" : k.x > W - 300 ? "east" : null;
      if (side && Math.abs(area.x + area.w / 2 - k.x) > 50 && birds(p).some((b) => inside(area, b))) sides.add(side);
    });
    assert.deepEqual([...sides].sort(), ["east", "west"]);
  }
});

test("real map: 10 minutes of Kino running about the plaza, then they all settle", () => {
  const p = createPigeons({ spots, isFree, seed: 3 }), check = watch(p);
  let seed = 9;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let at = { x: middle.x, y: middle.y }, t = 0, took = 0;
  check(kino(at.x, at.y));
  while (t < 600000) {
    const to = { x: middle.x + (rand() - 0.5) * 500, y: middle.y + (rand() - 0.5) * 400 };
    go(check, at, to, rand() < 0.5 ? 60 : 120, () => { took += p.took; t += DT; });
    at = to;
  }
  assert.ok(took > 200, `${took} take-offs`);
  const off = { x: middle.x + 640, y: middle.y };
  for (let i = 0; i < 3600; i++) check(kino(off.x, off.y));
  assert.equal(p.count, 24);
  assert.ok(birds(p).every((b) => !b.flying), "somebody is still up");
});

test("wings are heard when 3 birds take off within 300 ms, then not again for 600 ms", () => {
  const flap = createFlap();
  assert.equal(flap(16, 2), false);
  assert.equal(flap(16, 0), false);
  assert.equal(flap(267, 1), true, "3 birds, 283 ms apart");
  assert.equal(flap(16, 9), false, "resting");
  assert.equal(flap(583, 9), false, "599 ms after");
  assert.equal(flap(1, 3), true, "600 ms after");

  const slow = createFlap();
  assert.equal(slow(16, 2), false);
  assert.equal(slow(300, 1), false, "the first two are 300 ms old");
});

test("a wave of one bird every frame is heard", () => {
  const flap = createFlap();
  assert.deepEqual([flap(16, 1), flap(16, 1), flap(16, 1)], [false, false, true]);
});

test("only birds in the camera's ground rect and 16 u around it are on screen", () => {
  const cam = { x: 100, y: 200, w: 300, h: 100 };
  assert.ok(inView({ x: 266, y: 134 }, cam, 16));
  for (const b of [{ x: 266.1, y: 200 }, { x: -66.1, y: 200 }, { x: 100, y: 266.1 }, { x: 100, y: 133.9 }]) assert.ok(!inView(b, cam, 16), `${b.x},${b.y}`);
});
