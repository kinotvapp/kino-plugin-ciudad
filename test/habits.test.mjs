// habits.mjs: the rule of each habit with its numbers, and citizens.mjs taking people about it on small grounds.
import { BODY } from "../game/stance.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { HABIT, createHabits, habitOf, sightsOf } from "../game/habits.mjs";
import { dirIndex } from "../game/walker.mjs";

const { SOLID, ROAD, WALK, CROSS, WATER } = KIND, { TOUR, LAPS, WALKIES, WAIT, POST, BEAT, PORCH, DANCE, GAME } = HABIT;
const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, NONE = { x: -100, y: -100, w: 0, h: 0 };
const mid = (v) => v * 32 + 16, cellOf = (p) => [Math.floor(p.x / 32), Math.floor(p.y / 32)];
const sight = (kind, c, r) => ({ kind, x: mid(c), y: mid(r) });

// A ground of n x n cells, all sidewalk but for what `dig` changes; people are put in it by hand.
function ground(n, sights = [], dig = () => {}) {
  const kinds = new Uint8Array(n * n).fill(WALK);
  dig((c, r, k) => { kinds[r * n + c] = k; });
  const habits = createHabits({ kinds, cols: n, rows: n, sights }), citizens = createCitizens({ cols: n, rows: n, kinds, fills: () => false, habits }), all = { x: 0, y: 0, w: n * 32, h: n * 32 };
  const g = { n, kinds, habits, citizens, all, kino: FAR,
    put(id, habit, c, r, range, { at = [c, r], haste = 1 } = {}) { const p = citizens.come(id, mid(at[0]), mid(at[1])); assert.ok(p, "no room"); citizens.keep(p, mid(c), mid(r), range, 2, habit, haste); return p; },
    run(ms, each = () => {}, dt = 20) { for (let t = 0; t < ms; t += dt) { citizens.update(dt, g.kino, all, NONE); if (each(t) === true) return t; } return -1; } };
  return g;
}
// What somebody chooses, `n` times over, standing where each choice puts them.
function choices(g, p, n, now = 0) {
  const out = { c: 0, r: 0 }, list = [];
  for (let i = 0; i < n; i++) { g.habits.next(p, now, out); list.push({ ...out, now }); now += out.ms || 1; p.x = mid(out.c); p.y = mid(out.r); }
  return list;
}
// Where they stand for a second or more, one after the other: { c, r, ms }.
function stands(g, p, ms, dt = 20) {
  const out = [];
  let still = 0;
  g.run(ms, () => { if (p.move === 0) { still += dt; const [c, r] = cellOf(p); if (still >= 1000 && still - dt < 1000) out.push({ c, r, ms: 0 }); if (still >= 1000) out.at(-1).ms = still; } else still = 0; }, dt);
  return out;
}
const between = (list, from, to) => list.every((v) => v >= from && v <= to);

test("each stage has its habit", () => {
  const of = (what, key, kind = "home") => { const h = habitOf({ what, key, place: { kind } }); return [h.habit, h.range, h.haste]; };
  assert.deepEqual(of("goal", "walk", "park"), [TOUR, 14, 1]);
  assert.deepEqual(of("like", "running", "park"), [LAPS, 9, 1.7]);
  assert.deepEqual(of("like", "cycling", "lake"), [TOUR, 14, 1]); // there is no bicycle to draw
  assert.deepEqual([of("near", "dog"), of("near", "stroll")], [[WALKIES, 10, 1], [WALKIES, 10, 1]]);
  for (const [what, kind] of [["stop", "stop"], ["bus", "station"], ["queue", "banco"], ["goal", "stall"]]) assert.equal(of(what, undefined, kind)[0], WAIT, what);
  assert.equal(of("work", undefined, "stall")[0], POST);
  assert.equal(of("work", "front", "taller")[0], POST);
  for (const kind of ["street", "park", "gasolinera", "home"]) assert.equal(of("work", undefined, kind)[0], BEAT, kind);
  assert.equal(of("work", "kids", "park")[0], TOUR);
  for (const key of ["door", "sun", "radio", "read", "watch"]) assert.equal(of("near", key)[0], PORCH, key);
  assert.equal(of("break", undefined, "tienda")[0], PORCH);
  assert.equal(of("like", "dancing", "park")[0], DANCE);
  for (const key of ["chess", "tejo", "match"]) assert.equal(of("like", key, "park")[0], GAME, key);
  assert.equal(of("near", "game")[0], GAME);
});

test("the sights of the map: with ground to stand on near them, a facade by its front, and one in four cells of the shore", () => {
  const n = 40, kinds = new Uint8Array(n * n).fill(SOLID);
  for (let c = 0; c < n; c++) kinds[10 * n + c] = WALK;
  for (let c = 0; c < n; c++) kinds[11 * n + c] = WATER;
  const o = (type, c, r, more = {}) => ({ type, x: mid(c), y: mid(r), w: 0, h: 0, properties: {}, ...more });
  const list = sightsOf([o("bench", 5, 9), o("statue", 5, 30), o("sofa", 6, 9), { type: "church", x: 320, y: 0, w: 96, h: 256, properties: { front: "s" } }], kinds, n, n);
  assert.deepEqual(list.filter((s) => s.kind !== "shore"), [sight("bench", 5, 9), { kind: "church", x: 368, y: 256 }]);
  assert.equal(list.filter((s) => s.kind === "shore").length, n / 4);
});

test("tour: from sight to sight in reach, beside it and facing it, 5 to 15 s; never one of the last two again", () => {
  const sights = [sight("bench", 12, 12), sight("statue", 18, 12), sight("fountain", 12, 18), sight("swing", 18, 18), sight("easel", 28, 28)], g = ground(30, sights);
  const p = g.put(5, TOUR, 15, 15, 7), list = choices(g, p, 200), key = (o) => `${o.fx},${o.fy}`;
  assert.ok(between(list.map((o) => o.ms), 5000, 15000));
  assert.ok(new Set(list.map((o) => o.ms)).size > 50);
  assert.equal(new Set(list.map(key)).size, 4, "all those in reach, and no other");
  for (let i = 0; i < list.length; i++) {
    assert.ok(Math.max(Math.abs(list[i].fx - mid(list[i].c)), Math.abs(list[i].fy - mid(list[i].r))) === 32, "beside it");
    assert.ok(i < 2 || (key(list[i]) !== key(list[i - 1]) && key(list[i]) !== key(list[i - 2])), "one of the last two");
  }
});

test("tour with nothing to see: a few cells somewhere else, inside their ground", () => {
  const g = ground(30), p = g.put(5, TOUR, 15, 15, 7), list = choices(g, p, 100);
  for (const o of list) assert.ok(Math.hypot(o.c - 15, o.r - 15) <= 7);
  assert.ok(new Set(list.map((o) => `${o.c},${o.r}`)).size > 20);
});

test("tour on their feet: they walk straight there, look at it at once and stand as long as they said", () => {
  const sights = [sight("bench", 8, 15), sight("statue", 22, 15), sight("fountain", 15, 8), sight("swing", 15, 22)], g = ground(30, sights), p = g.put(9, TOUR, 15, 15, 8);
  let walked = null, seen = 0;
  g.run(180000, () => {
    if (p.move !== 0) { walked ??= [p.x, p.y]; return; }
    if (!walked) return;
    walked = null; seen++;
    assert.equal(p.dir, dirIndex(p.fx - p.x, p.fy - p.y), "not looking at it when they get there");
    assert.ok(sights.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 70), `stands at ${cellOf(p)}`);
  });
  assert.ok(seen >= 8, `${seen} in three minutes`);
  const list = stands(g, p, 120000).slice(1, -1);
  assert.ok(between(list.map((s) => s.ms), 4500, 17500), `${list.map((s) => s.ms)}`);
});

test("laps: 6 to 10 waypoints round the ground, at twice or three times their pace, and 5 to 10 s of rest every second lap", () => {
  for (const [id, haste] of [[3, 2], [4, 3], [5, 2]]) {
    const g = ground(30), p = g.put(id, LAPS, 15, 15, 9, { haste }), list = choices(g, p, 200), rests = list.map((o, i) => (o.ms ? i : -1)).filter((i) => i >= 0), n = (rests[1] - rests[0]) / 2;
    assert.ok(n >= 6 && n <= 10 && Number.isInteger(n), `${n}`);
    assert.ok(rests.every((v, i) => !i || v - rests[i - 1] === 2 * n));
    assert.ok(between(rests.map((i) => list[i].ms), 5000, 10000));
    assert.ok(list.every((o) => o.haste === haste && Math.hypot(o.c - 15, o.r - 15) > 6.5), "round it, not through it");
    const turns = list.slice(1).map((o, i) => Math.sin(Math.atan2(o.r - 15, o.c - 15) - Math.atan2(list[i].r - 15, list[i].c - 15)));
    assert.ok(turns.every((v) => Math.sign(v) === Math.sign(turns[0]) && v !== 0), "always the same way round");
  }
});

test("nobody breaks into a run: who goes for one, or is stopped on the way, sets off walking", () => {
  const g = ground(30), p = g.put(3, LAPS, 15, 15, 9, { haste: 3 });
  for (let k = 0; k < 2; k++) {
    let ran = -1, ms = 0;
    g.run(6000, () => { ms += 20; if (p.run && ran < 0) ran = ms; });
    assert.ok(ran > 700, `runs after ${ran} ms`);
    g.citizens.hold(p); g.run(400); g.citizens.release(p);
    assert.equal(p.run, false);
  }
});

test("laps on their feet: as fast as said, their legs by the ground they cover", () => {
  for (const haste of [1, 2, 3]) {
    const g = ground(30), p = g.put(3, LAPS, 15, 15, 9, { haste });
    g.run(5000); // up to speed
    let x = p.x, y = p.y, far = 0, ms = 0, clock = p.clock;
    g.run(12000, () => { const d = Math.hypot(p.x - x, p.y - y); if (p.move === 1 && d) { far += d; ms += 20; } x = p.x; y = p.y; });
    const v = far / ms * 1000, steps = (p.clock - clock) / ms * 1000;
    assert.ok(v > p.pace * haste * 0.93 && v < p.pace * haste * 1.01, `${v} for ${p.pace} x ${haste}`);
    const legs = (v > 70 ? Math.min(v * 4 / 50, 4 / 0.5) : Math.min(v * 4 / 31, 1.7 * 40 * 4 / 31)) / BODY; // who goes fast runs: a longer stride
    assert.ok(Math.abs(steps - legs) < 0.6, `${steps} steps at ${v}`);
    assert.equal(p.run, v > 70);
    assert.ok(ms > 11000, "stops at each waypoint");
  }
});

test("walkies: 2 to 4 s at a tree or a post, not the nearest ones, further than from the door", () => {
  const sights = [];
  for (let c = 6; c < 36; c += 4) sights.push(sight("tree", c, 19), sight("streetlamp", c + 2, 21));
  const g = ground(40, sights.concat(sight("statue", 20, 17))), p = g.put(5, WALKIES, 20, 20, 10);
  let x = p.x, y = p.y;
  const out = {}, cells = new Set();
  for (let i = 0; i < 100; i++) {
    g.habits.next(p, 0, out);
    assert.ok(out.ms >= 2000 && out.ms <= 4000);
    assert.ok(Math.hypot(out.fx - x, out.fy - y) >= 96, "one beside them");
    assert.notEqual(out.fy, mid(17), "a statue");
    p.x = x = mid(out.c); p.y = y = mid(out.r); cells.add(out.c);
  }
  assert.ok(Math.max(...cells) - Math.min(...cells) >= 14, `${[...cells]}`);
});

test("wait: in their own cell, 4 to 9 s looking where the bus comes from, now and then elsewhere, a step aside every 30 to 60 s", () => {
  const g = ground(30, [], (set) => { for (let c = 0; c < 30; c++) { set(c, 16, ROAD); set(c, 17, ROAD); } }), p = g.put(5, WAIT, 15, 15, 1), list = [];
  let now = 0, c = 15, r = 15, moved = 0;
  const gaps = [], out = {};
  for (let i = 0; i < 400; i++) {
    g.habits.next(p, now, out);
    list.push(dirIndex(out.fx - mid(out.c), out.fy - mid(out.r)));
    assert.ok(out.ms >= 4000 && out.ms <= 9000);
    if (out.c !== c || out.r !== r) { gaps.push(now - moved); moved = now; assert.ok(Math.abs(out.c - 15) + Math.abs(out.r - 15) <= 1 && g.kinds[out.r * 30 + out.c] === WALK); }
    c = out.c; r = out.r; p.x = mid(c); p.y = mid(r); now += out.ms;
  }
  assert.ok(between(gaps, 30000, 70000), `${gaps}`);
  const left = list.filter((d) => d === 1 || d === 2).length / list.length; // facing south, the street, the bus comes from the east
  assert.ok(left > 0.6 && left < 0.95, `${left}`);
  Object.assign(p, { due: 6, range: 0.5, hc: 15, hr: 15, x: mid(15), y: mid(15) });
  const told = choices(g, p, 100, now);
  assert.ok(told.every((o) => o.c === 15 && o.r === 15), "out of a cell of their own");
  assert.ok(told.filter((o) => o.fx < mid(15) && o.fy === mid(15)).length > 60, "not where they are told it comes from");
});

test("post: who sells stays in their cell, looking at what they sell; others stand by the wall facing the street", () => {
  const g = ground(30, [sight("stall", 15, 14)], (set) => { for (let c = 0; c < 30; c++) set(c, 18, ROAD); });
  g.citizens.post(mid(15), mid(15));
  const p = g.put(5, POST, 15, 15, 0.5), q = g.put(6, POST, 5, 16, 2);
  g.run(60000, (t) => {
    assert.deepEqual(cellOf(p), [15, 15]);
    if (t > 5000) assert.ok(q.move === 0 && Math.abs(q.x - mid(5)) < 48 && cellOf(q)[1] === 16, "leaves their post");
  });
  assert.equal(p.front, 4); assert.equal(q.front, 0);
});

test("beat: from corner to corner, 3 to 6 s at each; who plays football runs and hardly stops", () => {
  const g = ground(30), p = g.put(5, BEAT, 15, 15, 7), list = choices(g, p, 40);
  assert.ok(between(list.map((o) => o.ms), 3000, 6000));
  assert.equal(new Set(list.map((o) => `${o.c},${o.r}`)).size, 4);
  assert.ok(list.every((o, i) => !i || Math.hypot(o.c - list[i - 1].c, o.r - list[i - 1].r) > 5));
  g.citizens.leave(p); g.run(20);
  const f = g.put(6, BEAT, 15, 15, 4, { haste: 2 });
  assert.ok(between(choices(g, f, 40).map((o) => o.ms), 500, 1500));
});

test("porch: by the wall beside the door, facing the street, 20 to 25 s; then a stroll of 6 to 12 cells along the pavement, and the next time to the kerb or the next door", () => {
  const g = ground(40, [], (set) => { for (let c = 0; c < 40; c++) { set(c, 14, SOLID); set(c, 18, ROAD); } });
  g.citizens.doorstep(mid(20), mid(15));
  const p = g.put(5, PORCH, 20, 15, 2, { at: [20, 16] }), list = choices(g, p, 80), of = (...k) => list.filter((_, i) => k.includes(i % 4)), home = of(0, 2), out = of(3), stroll = of(1);
  assert.ok(home.every((o) => Math.abs(o.c - 20) === 1 && o.r === 15 && o.fy > mid(o.r)), "not by the wall, or not facing the street");
  assert.ok(between(home.map((o) => o.ms), 20000, 25000) && between(out.map((o) => o.ms), 2000, 5000) && between(stroll.map((o) => o.ms), 1000, 3000));
  assert.ok(out.every((o) => (o.c === 20 && o.r === 17) || (Math.abs(o.c - 20) === 2 && o.r === 15)));
  assert.ok(between(stroll.map((o) => Math.abs(o.c - 20)), 6, 12) && stroll.every((o) => o.r === 15 && o.span === 12) && new Set(stroll.map((o) => o.c)).size > 6);
  assert.ok(stroll.some((o) => o.c < 20) && stroll.some((o) => o.c > 20), "always the same way");
});

test("porch on their feet: a stroll every 40 to 90 s, and back by their door between", () => {
  const g = ground(40, [], (set) => { for (let c = 0; c < 40; c++) { set(c, 14, SOLID); set(c, 18, ROAD); } });
  g.citizens.doorstep(mid(20), mid(15));
  const p = g.put(5, PORCH, 20, 15, 2, { at: [20, 16] }), far = [];
  let away = false;
  g.run(600000, (t) => { const d = Math.abs(cellOf(p)[0] - 20); if (d >= 5 && !away) { away = true; far.push(t); } else if (d <= 1) away = false; });
  assert.ok(far.length >= 7 && between(far.slice(1).map((t, i) => t - far[i]), 40000, 90000), `${far.map((t) => t / 1000 | 0)}`);
});

test("dance: steps in place and turns, all to one beat, round one middle", () => {
  const g = ground(30), list = [0, 1, 2, 3].map((i) => g.put(11 + i, DANCE, 15, 15, 3, { at: [12 + 2 * i, 18] }));
  g.run(12000);
  const here = list.map((p) => [p.x, p.y]), turns = new Set(), gaits = new Set();
  g.run(10000, () => {
    for (const p of list) { turns.add(p.dir); gaits.add(p.gait); assert.equal(p.gait, list[0].gait, "out of step"); assert.equal(p.sway, 0); }
  });
  assert.deepEqual(list.map((p) => [p.x, p.y]), here, "they leave their spot");
  assert.equal(turns.size, 8); assert.equal(gaits.size, 8); // the eight steps
  for (const p of list) assert.ok(Math.hypot(p.x - mid(15), p.y - mid(15)) < 110 && p.front === dirIndex(mid(15) - p.x, mid(15) - p.y), "not round the middle");
});

test("game: round one table, facing it, at times a step nearer", () => {
  const g = ground(30, [sight("bench", 17, 15)]), p = g.put(5, GAME, 15, 15, 3), far = [];
  g.run(20);
  assert.equal(p.mid, 15 * 30 + 17, "not at the table");
  for (let i = 0, was = 0; i < 40; i++) {
    assert.ok(g.run(60000, () => p.nth !== was && p.until > 0) >= 0);
    was = p.nth;
    const [c, r] = cellOf(p);
    far.push(Math.max(Math.abs(c - 17), Math.abs(r - 15)));
    assert.ok(p.ms >= 8000 && p.ms <= 20000 && p.front === dirIndex(mid(17) - p.x, mid(15) - p.y));
  }
  assert.ok(far.every((d) => d === 1 || d === 2) && far.filter((d) => d === 1).length >= 10 && far.filter((d) => d === 2).length >= 20, `${far}`);
});

test("whoever stands sways, each at their own pace, and is still for the drawing while they walk", () => {
  const g = ground(30), list = [21, 22, 23].map((id, i) => g.put(id, BEAT, 15, 15, 7, { at: [12 + 3 * i, 15] })), most = [0, 0, 0];
  g.run(20000, () => list.forEach((p, i) => { assert.ok(p.sway >= 0 && p.sway < 1); if (p.move !== 0) assert.equal(p.sway, 0); most[i] = Math.max(most[i], p.sway); }));
  assert.ok(most.every((v) => v > 0.6), `${most}`);
});

test("whoever stands turns to Kino for a moment, more than to others, and back; and goes on when it was time", () => {
  const g = ground(30, [sight("statue", 15, 14)], (set) => { for (let c = 0; c < 30; c++) set(c, 20, ROAD); }), p = g.put(5, POST, 15, 16, 2);
  g.run(6000);
  g.kino = { ...FAR, x: p.x - 40, y: p.y };
  let at = 0, back = 0, looks = 0, was = false;
  g.run(60000, () => { const now = p.dir === 6; if (now) at++; else if (p.dir === p.front) back++; if (now && !was) looks++; was = now; });
  assert.ok(looks > 8 && at > 500 && back > 500, `${looks} looks, ${at} ${back}`);
  g.citizens.keep(p, mid(15), mid(16), 5, 2, TOUR);
  const list = stands(g, p, 120000);
  assert.ok(list.length > 6 && Math.max(...list.map((s) => s.ms)) < 18000, `${list.map((s) => s.ms)}`);
});

test("talk, fear and a fall come first, and then they go on from where they are", () => {
  for (const habit of [TOUR, LAPS, BEAT, WALKIES]) {
    const g = ground(30, [sight("bench", 12, 12), sight("statue", 18, 12), sight("tree", 12, 18), sight("tree", 18, 19)]), { citizens } = g, p = g.put(5, habit, 15, 15, 7);
    g.run(3000);
    citizens.hold(p, "talk");
    const { x, y } = p;
    g.run(8000, () => assert.ok(p.x === x && p.y === y && p.sway === 0));
    citizens.release(p);
    assert.ok(g.run(20000, () => p.move === 1) >= 0, "stays after a talk");
    citizens.flee(p, p.x - 10, p.y, 3000);
    g.run(3000, () => assert.ok(p.scared > 0 || p.move <= 1));
    g.run(12000);
    citizens.knockOut(p);
    g.run(20000, () => assert.equal(p.pose, POSE.DOWN));
    assert.equal(p.habit, habit);
    g.run(12000);
    const cells = new Set();
    g.run(60000, () => { cells.add(`${cellOf(p)}`); });
    assert.ok(cells.size > 5 && Math.hypot(p.x - mid(15), p.y - mid(15)) < 8 * 32, `habit ${habit}: ${cells.size} cells`);
  }
});

// Two rooms of 7 x 7 joined by a lane from column 9 to 24, `pockets` beside it.
const joined = (sights = [], pockets = []) => ground(34, sights, (set) => {
  for (let r = 0; r < 34; r++) for (let c = 0; c < 34; c++) if (!(r === 15 && c > 8 && c < 25) && !(r > 11 && r < 19 && ((c > 1 && c < 9) || (c > 24 && c < 32))) && !pockets.some(([x, y]) => x === c && y === r)) set(c, r, SOLID);
});
const ENDS = [sight("tree", 4, 14), sight("tree", 29, 14), sight("tree", 4, 17), sight("tree", 29, 17)];

test("two in each other's way in a lane: both get where they go", () => {
  const g = joined(ENDS), p = g.put(5, WALKIES, 17, 15, 14, { at: [8, 15] }), q = g.put(6, WALKIES, 17, 15, 14, { at: [25, 15] }), seen = [new Set(), new Set()];
  g.run(180000, () => { [p, q].forEach((o, i) => seen[i].add(cellOf(o)[0])); });
  for (const s of seen) assert.ok(Math.min(...s) <= 8 && Math.max(...s) >= 25, `${[...s]}`);
});

test("a lane: nobody with a habit stands in it but at their own door, post or stop; they go through", () => {
  const g = joined(ENDS), list = [WALKIES, TOUR, LAPS, BEAT, GAME, DANCE].map((habit, i) => g.put(20 + i, habit, 17, 15, 9, { at: [3 + i, 16] })), post = g.put(30, POST, 20, 15, 2, { at: [19, 15] }), wait = g.put(31, WAIT, 12, 15, 1), still = new Map(), through = new Set();
  g.run(300000, () => { for (const p of list) {
    const [c, r] = cellOf(p), lane = g.citizens.lane(p.x, p.y);
    assert.equal(lane, r === 15 && c > 9 && c < 24 || lane && (c === 9 || c === 24));
    if (lane) through.add(p.id);
    still.set(p.id, p.move === 0 && lane && !p.late ? (still.get(p.id) ?? 0) + 20 : 0);
    assert.ok(still.get(p.id) < 1000, `habit ${p.habit} stands in the lane at ${c}`);
  } });
  assert.ok(through.size > 0, "nobody goes through");
  for (const p of [post, wait]) assert.ok(Math.hypot(p.x - mid(p.hc), p.y - mid(p.hr)) < 6 * 32, "driven from what is theirs");
});

test("room for who gathers: from a lane to the nearest roomy spot, always the same; a stroll if there is none, and never over the street", () => {
  const at = {}, g = joined();
  for (const habit of [TOUR, DANCE, GAME, LAPS, BEAT]) {
    const p = g.put(40 + habit, habit, 13, 15, 3, { at: [6, 13 + habit % 5] });
    assert.ok(p.hc < 9 && p.hc > 2 && g.citizens.room(mid(p.hc), mid(p.hr), p), `${p.hc},${p.hr}`);
    at[habit] = [p.hc, p.hr];
    g.citizens.groundAt(mid(13), mid(15), habit, at);
    assert.deepEqual([at.x, at.y, at.moved], [mid(p.hc), mid(p.hr), true], "presence.mjs is told somewhere else");
    assert.deepEqual(at[habit], at[TOUR], "not the same for all");
    g.citizens.leave(p); g.run(20);
  }
  const open = ground(30), o = open.put(5, TOUR, 15, 15, 7);
  assert.deepEqual([o.hc, o.hr], [15, 15], "moved from where there is room");
  // A lane between two streets, and a wide pavement across one of them.
  const none = ground(40, [], (set) => { for (let r = 0; r < 40; r++) for (let c = 0; c < 40; c++) if (r !== 15 && r < 19) set(c, r, ROAD); }), q = none.put(5, DANCE, 20, 15, 3);
  assert.equal(q.habit, WALKIES);
  const cells = new Set();
  none.run(60000, () => { cells.add(cellOf(q)[0]); assert.equal(cellOf(q)[1], 15); });
  assert.ok(cells.size > 6);
  none.citizens.keep(q, mid(20), mid(15), 3, 2, DANCE); // said again: goes on as they were
  assert.deepEqual([q.habit, q.nth > 1], [WALKIES, true]);
});

test("no crowding: one standing to three roomy cells, four to a circle, a free cell between neighbours", () => {
  const g = ground(30), list = Array.from({ length: 10 }, (_, i) => g.put(50 + i, DANCE, 15, 15, 4, { at: [5 + 2 * i, 25] }));
  g.run(30000);
  const circles = new Map();
  for (const p of list) if (p.mid >= 0) { assert.equal(p.habit, DANCE); circles.set(p.mid, [...(circles.get(p.mid) ?? []), p]); }
  assert.ok(circles.size >= 2);
  g.run(60000, () => {
    for (const [, c] of circles) {
      assert.ok(c.filter((p) => p.mid === c[0].mid).length <= 4, `${c.length} in one`);
      for (const p of c) for (const q of c) if (p !== q && p.mid === q.mid && p.goal >= 0 && q.goal >= 0) assert.ok(Math.max(Math.abs(p.goal % 30 - q.goal % 30), Math.abs(Math.floor(p.goal / 30) - Math.floor(q.goal / 30))) > 1, "elbow to elbow");
    }
  });
  // A room of 36 cells, and no other ground: twelve at most.
  const room = ground(20, [], (set) => { for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) if (r < 4 || r > 9 || c < 4 || c > 9) set(c, r, SOLID); }), many = Array.from({ length: 18 }, (_, i) => room.put(80 + i, BEAT, 6, 6, 9, { at: [4 + i % 6, 4 + 2 * Math.floor(i / 6)] }));
  let most = 0;
  room.run(120000, (t) => { if (t > 5000) most = Math.max(most, many.filter((p) => p.until > 0 && p.k === p.n && p.move === 0 && p.ms > 0 && !p.late).length); });
  assert.ok(most >= 6 && most <= 12, `${most} stand in 36 cells`);
});

test("a tour goes to what is at least 4 cells away when there is such a thing", () => {
  const sights = [], g = ground(40, (() => { for (let c = 8; c < 34; c += 5) for (let r = 8; r < 34; r += 5) sights.push(sight("statue", c, r)); return sights; })()), p = g.put(5, TOUR, 20, 20, 14);
  let x = p.x, y = p.y;
  for (const o of choices(g, p, 100)) { assert.ok(Math.hypot(o.fx - x, o.fy - y) >= 128, "beside them"); x = mid(o.c); y = mid(o.r); }
  const bare = ground(40), q = bare.put(5, TOUR, 20, 20, 14);
  x = q.x; y = q.y;
  for (const o of choices(bare, q, 100)) { assert.ok(Math.max(Math.abs(mid(o.c) - x), Math.abs(mid(o.r) - y)) >= 128 && Math.hypot(o.c - 20, o.r - 20) <= 14); x = mid(o.c); y = mid(o.r); }
});

test("in a lane they step back for who comes the other way, into a pocket within two cells, instead of changing places", () => {
  const g = joined([], [[17, 14], [18, 14]]), { citizens } = g, p = g.put(5, PORCH, 15, 15, 1, { at: [16, 15] }), q = g.put(6, WALKIES, 17, 15, 14, { at: [9, 15] });
  Object.assign(q, { goal: 15 * 34 + 26, k: 0, n: 17, until: -1, ms: 3000, fx: mid(29), fy: mid(15), nth: 1 });
  for (let i = 0; i < 17; i++) q.trail[i] = 15 * 34 + 10 + i;
  g.run(1000);
  let turned = false, pocket = false;
  assert.ok(g.run(30000, () => { const [c, r] = cellOf(p); pocket ||= r !== 15; turned ||= q.pass; return cellOf(q)[0] > 20; }) > 0, "does not get through");
  assert.deepEqual([pocket || cellOf(p)[1] !== 15, turned], [true, false], "they change places");
  assert.ok(citizens.count === 2);
});

test("at 16, 33 and 100 ms a frame the same places, one after the other", () => {
  const sights = [sight("bench", 8, 15), sight("statue", 22, 15), sight("fountain", 15, 8), sight("swing", 15, 22), sight("tree", 11, 11), sight("tree", 19, 20)];
  for (const habit of [TOUR, WALKIES, BEAT, PORCH, GAME]) {
    const runs = [16, 33, 100].map((dt) => { const g = ground(30, sights), p = g.put(9, habit, 15, 15, 8), list = []; g.run(200000, () => { if (p.goal >= 0 && p.goal !== list.at(-1)) list.push(p.goal); }, dt); return list; }), n = Math.min(...runs.map((l) => l.length));
    assert.ok(n >= 4, `habit ${habit}: ${n}`);
    for (const l of runs) assert.deepEqual(l.slice(0, n), runs[0].slice(0, n), `habit ${habit}`);
  }
});

// A park with a lake, a wall, streets on two sides, doors, a seller and two crosswalks.
const SIGHTS = [sight("bench", 9, 9), sight("bench", 20, 9), sight("statue", 15, 8), sight("fountain", 9, 20), sight("swing", 21, 21), sight("stall", 24, 12), sight("tree", 7, 14), sight("tree", 24, 18), sight("streetlamp", 16, 25), sight("streetlamp", 5, 24)];
const park = () => {
  const g = ground(32, SIGHTS, (set) => {
    for (let i = 0; i < 32; i++) { set(i, 0, SOLID); set(0, i, SOLID); for (const k of [28, 29]) { set(i, k, ROAD); set(k, i, ROAD); } }
    for (let r = 13; r < 18; r++) for (let c = 13; c < 18; c++) set(c, r, WATER);
    for (let c = 5; c < 12; c++) set(c, 4, SOLID);
    for (const r of [28, 29]) { set(10, r, CROSS); set(11, r, CROSS); }
  });
  for (let c = 4; c < 28; c += 4) g.citizens.doorstep(mid(c), mid(1));
  g.citizens.post(mid(24), mid(13));
  return g;
};

test("ten minutes of a crowded park: nobody stuck, to and fro, in a doorway, a post, a crosswalk's mouth or the street; one to a cell; 400 cells a choice at most", () => {
  const g = park(), list = [], habits = [TOUR, TOUR, LAPS, WALKIES, BEAT, TOUR, GAME, DANCE, TOUR, LAPS, PORCH, WALKIES];
  for (let i = 0; i < 22; i++) {
    const habit = habits[i % 12], porch = habit === PORCH, c = porch ? 8 : 15, r = porch ? 1 : 20;
    list.push(g.put(40 + i, habit, c, r, { [TOUR]: 7, [LAPS]: 9, [WALKIES]: 10, [BEAT]: 6 }[habit] ?? (porch ? 2 : 3), { at: porch ? [8 + (i > 12), 2] : [4 + i % 11 * 2, 19 + 4 * (i / 11 | 0)], haste: habit === LAPS ? 2 : 1 }));
  }
  const log = list.map(() => []), still = list.map(() => 0), last = list.map(() => 0), bad = new Set();
  g.run(600000, (t) => {
    const taken = new Map();
    list.forEach((p, i) => {
      const [c, r] = cellOf(p), k = r * 32 + c;
      if (g.kinds[k] !== WALK) bad.add(`${p.id} on ${g.kinds[k]} at ${c},${r}`);
      if (c === 24 && r === 13) bad.add(`${p.id} in the seller's cell`);
      if (log[i].at(-1)?.k !== k) { log[i].push({ k, t }); last[i] = t; }
      if (t - last[i] > 90000) bad.add(`${p.id}, habit ${p.habit}, stays ${c},${r}`);
      still[i] = p.move === 0 ? still[i] + 50 : 0;
      if (still[i] > 2500 && ((r === 1 && c % 4 === 0) || (r === 27 && (c === 10 || c === 11)))) bad.add(`${p.id} stands at ${c},${r}`);
      if (p.move === 0) { if (taken.has(k)) bad.add(`${p.id} and ${taken.get(k)} both stand at ${c},${r}`); taken.set(k, p.id); }
    });
  }, 50);
  assert.deepEqual([...bad], []);
  log.forEach((l, i) => {
    let run = 0, most = 0;
    for (let k = 2; k < l.length; k++) { run = l[k].k === l[k - 2].k && l[k].t - l[k - 2].t < 6000 ? run + 1 : 0; most = Math.max(most, run); }
    assert.ok(most < 5, `${list[i].id}, habit ${list[i].habit}: to and fro ${most} times`);
    if ([TOUR, LAPS, WALKIES, BEAT].includes(list[i].habit)) assert.ok(new Set(l.map((q) => q.k)).size > 25, `${list[i].id}, habit ${list[i].habit}: only ${new Set(l.map((q) => q.k)).size} cells`);
  });
  assert.ok(g.citizens.looked > 100 && g.citizens.looked <= 400, `${g.citizens.looked} cells`);
});

test("in the open a choice and its way look at 400 cells at most, 700 for a tour or a stroll, one of them an update for the whole city", () => {
  const g = ground(40, [sight("statue", 39, 20)]);
  let asked = 0;
  const { next } = g.habits;
  g.habits.next = (...a) => { asked++; const o = next(...a); assert.ok(o.looked <= 80, `${o.looked}`); return o; };
  for (let i = 0; i < 12; i++) g.put(60 + i, [TOUR, LAPS, WALKIES, BEAT, DANCE, GAME][i % 6], 20, 20, 10, { at: [14 + i, 20] });
  for (let t = 0; t < 120000; t += 20) { asked = 0; g.citizens.update(20, FAR, g.all, NONE); assert.ok(asked <= 1, `${asked} in one update`); }
  assert.ok(g.citizens.looked <= 700, `${g.citizens.looked}`);
  const near = ground(40);
  for (let i = 0; i < 8; i++) near.put(60 + i, [LAPS, WALKIES, BEAT, DANCE][i % 4], 20, 20, 10, { at: [14 + i, 20] });
  near.run(120000);
  assert.ok(near.citizens.looked <= 400, `${near.citizens.looked}`);
  const wide = ground(40);
  wide.put(60, TOUR, 20, 20, 14, { at: [18, 20] });
  for (let r = 0; r < 40; r++) for (let c = 0; c < 40; c++) wide.citizens.doorstep(mid(c), mid(r)); // nowhere to stand: all of it is looked over
  wide.run(120000);
  assert.ok(wide.citizens.looked > 400 && wide.citizens.looked <= 700, `${wide.citizens.looked}`);
});

test("two who are together: the second goes where the first goes and looks at the same", () => {
  const g = ground(30, [sight("bench", 9, 9), sight("statue", 21, 9), sight("fountain", 9, 21), sight("swing", 21, 21)]), a = g.put(5, TOUR, 15, 15, 8), b = g.put(6, TOUR, 15, 15, 1, { at: [16, 15] });
  g.citizens.pair(b, a);
  let both = 0, near = 0;
  g.run(180000, () => {
    g.citizens.keep(b, a.x, a.y, 1, 2, TOUR); // as presence.mjs does
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 200, "left behind");
    if (a.move === 0 && b.move === 0 && a.goal >= 0) { both++; if (Math.hypot(a.x - b.x, a.y - b.y) < 80 && a.fx === b.fx && a.fy === b.fy) near++; }
  });
  assert.ok(both > 3000 && near / both > 0.9, `${near} of ${both}`);
});

test("whoever only passes by goes to see something near, and walks on; with nothing near they walk as ever", () => {
  for (const [sights, stops] of [[[sight("statue", 15, 15), sight("bench", 8, 8), sight("swing", 22, 20)], true], [[], false]]) {
    const n = 32, kinds = new Uint8Array(n * n).fill(WALK), c = createCitizens({ cols: n, rows: n, kinds, perSector: 1, habits: createHabits({ kinds, cols: n, rows: n, sights }) }), all = { x: 0, y: 0, w: n * 32, h: n * 32 };
    c.fill(all);
    assert.ok(c.count > 5);
    let seen = 0;
    for (let t = 0; t < 60000; t += 20) { c.update(20, FAR, all, all); for (let i = 0; i < c.count; i++) { const p = c.at(i); if (p.habit && p.move === 0 && sights.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 80)) seen++; if (!sights.length && p.habit) assert.notEqual(p.move, 1); } }
    assert.equal(seen > 500, stops, `${seen}`);
  }
});
