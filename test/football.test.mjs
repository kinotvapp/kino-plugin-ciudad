import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createFootball, goalSolids, BUBBLES, HEAR, R, SHOT } from "../game/football.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { houseScene } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { solidGrid, withRects, moveBox, boxSolid } from "../game/collide.mjs";

const DT = 16, ALL = { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
const kino = (x, y, vx = 0, vy = 0, running = false) => ({ x, y, vx, vy, running, alive: true });
const AWAY = kino(-5000, -5000);
const nobody = { count: 0, at: () => null };
const crowd = (list) => ({ count: list.length, at: (i) => list[i] });
const person = (id, x, y, o = {}) => ({ id, x, y, sink: 0, ...o });

// A court of 9 x 6 cells in the middle of open ground, its goals as the map places them.
const COURT = { x: 320, y: 320, w: 288, h: 192 };
const MID = { x: 464, y: 416 };
const pitch = (o = {}) => {
  const f = createFootball({ courts: [COURT], balls: [{ x: 488, y: 424 }], goals: [{ x: 464, y: 340 }], backs: [{ x: 464, y: 492 }],
    grid: solidGrid(40, 40, 32, () => false, o.rects ?? []), ...o });
  return [f, f.list[0]];
};
const run = (f, ms, k = AWAY, dt = DT, people = nobody, each) => { for (let t = 0; t < ms; t += dt) { f.update(dt, k, people, ALL); each?.(); } };
// Kino walks or runs from `from` for ms, straight on.
function go(f, from, vx, vy, ms, running = false, dt = DT) {
  const k = kino(from.x, from.y, vx, vy, running);
  f.update(dt, k, nobody, ALL);
  for (let t = dt; t <= ms; t += dt) { k.x = from.x + vx * t / 1000; k.y = from.y + vy * t / 1000; f.update(dt, k, nobody, ALL); }
  return k;
}

test("each court's ball starts on the centre spot; one with no court is none", () => {
  const [f, b] = pitch();
  assert.deepEqual([b.x, b.y], [MID.x, MID.y]);
  assert.equal(f.list.length, 1);
  assert.equal(createFootball({ courts: [COURT], balls: [{ x: 10, y: 10 }], grid: solidGrid(40, 40, 32, () => false) }).list.length, 0);
});

test("walking into it sends it a little ahead, and he can dribble it", () => {
  const [f, b] = pitch(), k = go(f, { x: MID.x - 30, y: MID.y }, 60, 0, 500);
  assert.ok(b.x > MID.x + 5 && Math.abs(b.y - MID.y) < 2, `${b.x} ${b.y}`);
  let lead = 0;
  for (let t = 0; t < 2500; t += DT) {
    k.x += 60 * DT / 1000; f.update(DT, k, nobody, ALL);
    lead = Math.max(lead, b.x - k.x);
    assert.ok(b.x > k.x, "he overran it");
  }
  assert.ok(lead < 30, `it got ${lead} ahead`);
});

test("running is a shot: 5 to 7 cells, and it stops in a second or two", () => {
  const [f, b] = pitch();
  go(f, { x: MID.x - 20, y: MID.y }, 120, 0, 150, true);
  assert.ok(Math.hypot(b.vx, b.vy) > SHOT * 0.8);
  let t = 0;
  for (; (b.vx || b.vy) && t < 5000; t += DT) f.update(DT, AWAY, nobody, ALL);
  assert.ok(t > 1000 && t < 2000, `rolled for ${t} ms`);
  const d = b.x - MID.x;
  assert.ok(d > 5 * 32 && d < 7.5 * 32, `${d / 32} cells`);
  assert.equal(f.kick, 0);
});

test("the side he touches bends it", () => {
  for (const off of [-4, 4]) {
    const [f, b] = pitch();
    go(f, { x: MID.x - 20, y: MID.y - 4 - off }, 120, 0, 150, true); // 4: the middle of what he reaches across is under his centre
    assert.ok(Math.sign(b.vy) === Math.sign(off) && b.vx > Math.abs(b.vy), `${off}: ${b.vx} ${b.vy}`);
  }
});

test("about the same at 16 ms frames as at 50", () => {
  for (const [v, running] of [[60, false], [120, true]]) {
    const ends = [16, 50].map((dt) => {
      const [f, b] = pitch();
      go(f, { x: MID.x - 30, y: MID.y - 2 }, v, 0, 600, running, dt);
      run(f, 3000, AWAY, dt);
      return { x: b.x, y: b.y };
    });
    assert.ok(Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y) < 12, JSON.stringify(ends));
  }
});

test("a kick sounds, a shot louder, and not more than 5 times a second", () => {
  const loud = [false, true].map((running) => {
    const [f] = pitch(), k = kino(MID.x - 20, MID.y, running ? 120 : 60, 0, running);
    let heard = 0;
    for (let t = 0; t < 600; t += DT) { k.x += k.vx * DT / 1000; f.update(DT, k, nobody, ALL); heard ||= f.kick; }
    return heard;
  });
  assert.ok(loud[0] > 0 && loud[1] > loud[0], `${loud}`);
  const [f, b] = pitch();
  let n = 0;
  for (let t = 0; t < 1000; t += DT) { // pinned against him again and again
    b.x = MID.x; b.y = MID.y; b.vx = b.vy = 0;
    f.update(DT, kino(MID.x - 6, MID.y, 60, 0), nobody, ALL);
    if (f.kick) n++;
  }
  assert.ok(n > 1 && n <= 5, `${n} a second`);
});

test("never inside something solid, however fast, and never stuck in it", () => {
  const rects = [{ x: 400, y: 400, w: 1, h: 40 }, { x: 500, y: 380, w: 12, h: 12 }, { x: 440, y: 450, w: 60, h: 2 }];
  const [f, b] = pitch({ rects }), grid = solidGrid(40, 40, 32, () => false, rects);
  for (let i = 0; i < 200; i++) {
    const a = i * 2.399963, v = 100 + (i % 9) * 100, dt = [8, 16, 33, 50, 100][i % 5];
    Object.assign(b, { x: MID.x, y: MID.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, phase: 0, idle: 0 });
    for (let t = 0; t < 3000 && (b.vx || b.vy); t += dt) {
      f.update(dt, AWAY, nobody, ALL);
      assert.ok(!boxSolid(grid, { x: b.x - R, y: b.y - R, w: 2 * R, h: 2 * R }), `inside at ${b.x},${b.y} (shot ${i})`);
    }
  }
  // Against a wall, pushed by him: it comes away when he leaves.
  Object.assign(b, { x: 404.6, y: MID.y, vx: 0, vy: 0, phase: 0 });
  go(f, { x: 420, y: MID.y }, -60, 0, 400);
  Object.assign(b, { vx: 200, vy: 0 });
  run(f, 200);
  assert.ok(b.x > 410, `${b.x}`);
});

test("neighbours who walk into it nudge it weakly", () => {
  const [f, b] = pitch(), p = person(1, MID.x - 6, MID.y);
  f.update(DT, AWAY, crowd([p]), ALL);
  assert.ok(b.vx > 0 && b.vx <= 40);
  p.x = -100;
  run(f, 1500);
  assert.ok(b.x > MID.x && b.x < MID.x + 12, `${b.x - MID.x}`);
});

test("out of the court and left alone for 8 s it goes back, shrinking and growing again in view", () => {
  const [f, b] = pitch();
  b.x = 300; b.y = 416;
  run(f, 7900);
  assert.equal(b.x, 300);
  let least = 1;
  run(f, 800, AWAY, DT, nobody, () => { least = Math.min(least, b.size); if (b.x !== 300) assert.equal(b.x, MID.x); });
  assert.deepEqual([b.x, b.y, b.size], [MID.x, MID.y, 1]);
  assert.ok(least < 0.1);
  // On the court it stays where it is left.
  b.x = 350;
  run(f, 20000);
  assert.equal(b.x, 350);
});

test("12 cells off, in the water or under a car: back at once; out of view without the shrinking", () => {
  let wet = false;
  const [f, b] = pitch({ gone: (x) => wet && x < 350 });
  b.x = MID.x + 12 * 32 + 1;
  f.update(DT, AWAY, nobody, ALL, { x: 0, y: 0, w: 1, h: 1 });
  assert.deepEqual([b.x, b.y, b.size], [MID.x, MID.y, 1]);
  wet = true;
  b.x = 340;
  f.update(DT, AWAY, nobody, ALL, { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(b.x, MID.x);
});

test("far away nothing moves, and the balls are the same objects for ever", () => {
  const [f, b] = pitch(), list = f.list, shouts = [...f.shouts];
  b.vx = 200;
  for (let i = 0; i < 100; i++) f.update(DT, AWAY, nobody, { x: 5000, y: 5000, w: 100, h: 100 });
  assert.deepEqual([b.x, b.y, b.vx], [MID.x, MID.y, 200]);
  run(f, 100);
  assert.equal(f.list, list);
  assert.equal(f.list[0], b);
  for (const s of f.shouts) assert.ok(shouts.includes(s));
});

// Shoots north into the north goal from the middle.
function score(f, b, people = nobody, busy) {
  Object.assign(b, { x: MID.x, y: 390, vx: 0, vy: -SHOT, phase: 0 });
  for (let t = 0; t < 400; t += DT) f.update(DT, AWAY, people, ALL, ALL, busy);
}

test("a goal is shouted by those about, 8 at most, the nearest first; not by the busy nor the far", () => {
  const words = { big: "¡GOOOL!", said: ["a", "b", "c", "d"] };
  const [f, b] = pitch({ words });
  const near = Array.from({ length: 12 }, (_, i) => person(i, 464 + 20 + (11 - i) * 15, 336));
  const far = person(50, 464 + HEAR + 5, 336), fighting = person(51, 470, 336, { busy: true });
  score(f, b, crowd([far, fighting, ...near]), (p) => !!p.busy);
  const on = f.shouts.filter((s) => s.on);
  assert.equal(on.length, BUBBLES);
  assert.deepEqual(on.map((s) => s.id), [11, 10, 9, 8, 7, 6, 5, 4]);
  assert.ok(new Set(on.map((s) => s.text)).size > 1 && on.every((s) => words.said.includes(s.text)));
  assert.ok(new Set(on.map((s) => s.t)).size > 1, "all at the same moment");
  assert.ok(f.showing);
  near[11].x += 7;
  f.update(DT, AWAY, crowd(near), ALL);
  assert.equal(on[0].x, near[11].x);
  run(f, 3000, AWAY, DT, crowd(near));
  assert.ok(!f.showing && f.shouts.every((s) => !s.on));
});

test("with nobody about only the big one shows, and it goes", () => {
  const [f, b] = pitch();
  score(f, b);
  assert.ok(f.showing && f.shouts.every((s) => !s.on));
  run(f, 2000);
  assert.ok(!f.showing);
});

test("its bubbles never lie on one another", () => {
  const [f, b] = pitch(), people = Array.from({ length: 8 }, (_, i) => person(i, 470 + i, 345));
  score(f, b, crowd(people));
  run(f, 500, AWAY, DT, crowd(people));
  const boxes = [];
  let top = null;
  const ctx = new Proxy({ measureText: () => ({ width: 60 }), moveTo: (x, y) => { top = { x, y }; }, fillText: (s, x) => { if (top) boxes.push({ x, y: top.y }); top = null; } }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  f.draw(ctx, { x: 464, y: 350, w: 640, h: 360 }, 640, 360);
  assert.equal(boxes.length, 8);
  for (const [i, a] of boxes.entries()) for (const q of boxes.slice(i + 1)) assert.ok(Math.abs(a.y - q.y) >= 15 || Math.abs(a.x - q.x) >= 74, "one over another"); // 4 u: the hop
});

// ---- on the real map ----
const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const anyUv = new Proxy({}, { get: (_, k) => (k === "signLine" ? () => ({ w: 40 }) : k === "groundAt" || k === "surfaceAt" ? () => ({}) : k === "colonial" ? { ink: { base: [], wood: [] }, teja: {} } : new Proxy({}, { get: () => ({}) })) });
const barrio = houseScene(map.objects, anyUv, PROPS, { tile: 32, floorH: 32 });
const layers = map.layers.filter((L) => L.type === "tilelayer");
const grid = solidGrid(map.cols, map.rows, 32, (c, r) => layers.some((L) => { const g = map.tileAt(L.name, c, r); return g?.properties.solid === true && g.id !== 4; }), barrio.solids);
const of = (type) => map.objects.filter((o) => o.type === type);
const real = () => createFootball({ courts: of("court"), balls: of("ball"), goals: of("goal"), backs: of("goal-back"), grid });

// From (x, y) towards (tx, ty) as a shot; returns how many goals were counted.
function shot(f, b, x, y, tx, ty, speed = SHOT) {
  const d = Math.hypot(tx - x, ty - y);
  Object.assign(b, { x, y, vx: (tx - x) / d * speed, vy: (ty - y) / d * speed, phase: 0, idle: 0, t: 0 });
  f.cheer.t = 1e9;
  let goals = 0, was = f.cheer.t;
  for (let t = 0; t < 4000; t += DT) {
    f.update(DT, AWAY, nobody, ALL);
    if (f.cheer.t < was) goals++;
    was = f.cheer.t;
  }
  return goals;
}

test("real map: three balls; a goal at each end of each court, once, and back to the spot", () => {
  const f = real();
  assert.equal(f.list.length, 3);
  for (const b of f.list) {
    const spot = { x: b.homeX, y: b.homeY }, c = b.court;
    assert.ok(!boxSolid(grid, { x: spot.x - R, y: spot.y - R, w: 2 * R, h: 2 * R }), "something on the spot");
    for (const type of ["goal", "goal-back"]) {
      const g = of(type).find((o) => o.x === c.x + c.w / 2 && o.y > c.y && o.y < c.y + c.h);
      for (const aim of [-18, 0, 18]) {
        const line = g.y + (type === "goal" ? 16 : 3), from = line + (type === "goal" ? 60 : -60);
        assert.equal(shot(f, b, g.x + aim, from, g.x + aim, line), 1, `${type} of the court at ${c.x},${c.y}, ${aim}`);
        assert.deepEqual([b.x, b.y], [spot.x, spot.y]);
      }
    }
  }
});

test("real map: no goal from behind nor from the side of a net", () => {
  const f = real();
  for (const b of f.list) for (const type of ["goal", "goal-back"]) {
    const c = b.court, g = of(type).find((o) => o.x === c.x + c.w / 2 && o.y > c.y && o.y < c.y + c.h);
    const north = type === "goal", line = g.y + (north ? 16 : 3), back = g.y + (north ? 4 : 16), mid = (line + back) / 2, behind = back + (north ? -20 : 20);
    for (const x of [-20, 0, 20]) assert.equal(shot(f, b, g.x + x, behind, g.x + x, mid), 0, `${type}: from behind, ${x}`);
    for (const x of [-50, 50]) for (const speed of [80, SHOT]) assert.equal(shot(f, b, g.x + x, mid, g.x, mid, speed), 0, `${type}: from ${x}`);
  }
});

test("real map: the goals are solid for who walks on footGrid, from every side, and the ball does not see them", () => {
  const before = grid.buckets?.slice(), foot = withRects(grid, goalSolids(of("goal"), of("goal-back")));
  assert.deepEqual(grid.buckets, before, "the grid the ball and the people use is left alone");
  assert.equal(of("goal").length + of("goal-back").length, 6);
  for (const g of [...of("goal"), ...of("goal-back")]) {
    const north = g.type === "goal", line = g.y + (north ? 16 : 3), back = g.y + (north ? 4 : 16);
    const top = Math.min(line, back) - 1.2, bottom = Math.max(line, back) + 1.2, left = g.x - 28, right = g.x + 28; // post to post, their width included
    const walk = (x, y, dx, dy) => moveBox({ x: x - 4, y: y - 4, w: 8, h: 8 }, dx, dy, foot);
    for (const x of [left - 3, g.x, right + 3]) {
      assert.ok(Math.abs(walk(x, top - 20, 0, 60).y + 8 - top) < 1e-9, `${g.type} from the north at ${x - g.x}`);
      assert.ok(Math.abs(walk(x, bottom + 20, 0, -60).y - bottom) < 1e-9, `${g.type} from the south at ${x - g.x}`);
    }
    const mid = (top + bottom) / 2;
    assert.ok(Math.abs(walk(left - 30, mid, 50, 0).x + 8 - left) < 1e-9 && Math.abs(walk(right + 30, mid, -50, 0).x - right) < 1e-9, `${g.type} from the sides`);
    assert.ok(walk(g.x, mid, 0, 40).y > bottom && walk(g.x, mid, 0, -40).y + 8 < top, "put inside, he walks out");
    assert.ok(!boxSolid(grid, { x: g.x - 4, y: mid - 4, w: 8, h: 8 }) && boxSolid(foot, { x: g.x - 4, y: mid - 4, w: 8, h: 8 }));
    // stopped at the mouth, his body still reaches the ball on the line
    const stop = north ? walk(g.x, line + 30, 0, -60).y + 4 : walk(g.x, line - 30, 0, 60).y + 4;
    assert.ok(stop - 6 - 4.5 - R < line && stop + 14 + 4.5 + R > line, `${g.type}: he stands ${stop - line} off the line`);
  }
});
