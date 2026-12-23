// company.mjs: who stops to talk, who greets, who says what has happened, and what cuts each of them short; on small grounds, with citizens.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { KIND, createCitizens } from "../game/citizens.mjs";
import { PHRASES, createCompany } from "../game/company.mjs";
import { HABIT, createHabits } from "../game/habits.mjs";
import { dirIndex } from "../game/walker.mjs";

const { SOLID, ROAD, WALK } = KIND, { TOUR, WAIT, POST, BEAT, LAPS, DANCE } = HABIT;
const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, NONE = { x: -100, y: -100, w: 0, h: 0 }, N = 30;
const mid = (v) => v * 32 + 16, cellOf = (p) => [Math.floor(p.x / 32), Math.floor(p.y / 32)], sexOf = (id) => (id & 1 ? "m" : "f");
const WORDS = Object.fromEntries(Object.entries(PHRASES).map(([k, list]) => [k, list.map((p) => p.es)]));
const spanish = (...groups) => groups.flatMap((g) => WORDS[g]);

// People on a ground of N x N cells, all sidewalk but for what `dig` changes. A way is { to, step }: along the row, then up or down. g.log: what is said, [when, text, id, as].
function town({ seed = 1, dig = () => {}, dt = 20, hour = 10, voice = 700, off = false, ...more } = {}) {
  const kinds = new Uint8Array(N * N).fill(WALK);
  dig((c, r, k) => { kinds[r * N + c] = k; });
  const citizens = createCitizens({ cols: N, rows: N, kinds, fills: () => false, habits: createHabits({ kinds, cols: N, rows: N }), next: (w, i) => (i % N !== w.to % N ? i + w.step : i + N * Math.sign(Math.floor(w.to / N) - Math.floor(i / N))) }), all = { x: 0, y: 0, w: N * 32, h: N * 32 };
  const g = { citizens, all, t: 0, log: [], kino: off ? FAR : { ...FAR, x: mid(15), y: mid(15) }, ready: true, calm: true, hour, spare: new Map(), who: -1, till: 0 };
  if (off) more.visible = () => false; // nobody is on the screen
  g.company = createCompany({ citizens, words: WORDS, seed, hour: () => g.hour, sexOf, knows: () => true, spare: (id) => g.spare.get(id) ?? Infinity, speaking: (id) => id === g.who && g.t < g.till,
    say: (text, id, as) => { g.log.push([g.t, text, id, as]); g.who = id; g.till = g.t + voice; return true; }, hush: (id) => { if (id === g.who) g.till = 0; }, ...more });
  g.stay = (id, c, r, habit = TOUR, range = 6) => { const p = citizens.come(id, mid(c), mid(r)); assert.ok(p, "no room"); citizens.keep(p, mid(c), mid(r), range, 2, habit); return p; };
  g.walk = (id, c, r, step, to) => { const p = citizens.come(id, mid(c), mid(r)); assert.ok(p, "no room"); citizens.send(p, { to: to[1] * N + to[0], step }); return p; };
  g.run = (ms, each = () => {}) => { for (const end = g.t + ms; g.t < end;) { g.t += dt; citizens.update(dt, FAR, all, NONE); g.company.update(dt, g.kino, g.ready, g.calm); if (each() === true) return true; } return false; };
  g.chat = () => g.company.chats.find((c) => c.on && c.until >= 0) ?? null;
  return g;
}
// Two who stay near each other, already talking.
function talking(more, habits = [TOUR, TOUR]) {
  for (let seed = 1; seed < 40; seed++) {
    const g = town({ ...more, seed }), p = g.stay(5, 14, 15, habits[0]), q = g.stay(8, 16, 15, habits[1]);
    if (g.run(12000, () => !!g.chat())) { g.log.length = 0; return { g, p, q }; }
  }
  assert.fail("they never talk");
}
const bubbles = (g) => g.company.said.filter((s) => s.on);

test("every phrase fits in 340 px, and only one sex has some of them", () => {
  for (const { es, en } of Object.values(PHRASES).flat()) assert.ok(es.length * 7 <= 340 && en.length * 7 <= 340, es);
  assert.equal(Object.values(PHRASES).flat().length, 10 + 14 + 5);
  assert.deepEqual([PHRASES.morning_m[0].es, PHRASES.morning_f[0].es, PHRASES.chat_m[0].es, PHRASES.chat_f[0].es], ["¡Buen día, vecino!", "¡Buen día, vecina!", "Hace rato no lo veía.", "Hace rato no la veía."]);
});

test("two at one place: one goes to the other, they stand face to face in neighbouring cells for 10 to 30 s, and then go on", () => {
  for (const dt of [16, 33, 100]) {
    const { g, p, q } = talking({ dt }), c = g.chat(), from = g.t, { x, y } = p, there = [q.x, q.y];
    const [a, b] = [cellOf(p), cellOf(q)];
    assert.equal(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])), 1);
    g.run(31000, () => {
      if (!c.on) return true;
      assert.deepEqual([p.x, p.y, q.x, q.y], [x, y, ...there], "they walk about");
      if (g.t > from + dt) assert.deepEqual([p.dir, q.dir], [dirIndex(q.x - p.x, q.y - p.y), dirIndex(p.x - q.x, p.y - q.y)]);
    });
    assert.ok(g.t - from >= 10000 - dt && g.t - from <= 30000 + 2 * dt, `${g.t - from}`);
    assert.deepEqual([p.chat, q.chat], [null, null]);
    const cells = [new Set(), new Set()];
    g.run(60000, () => { if (!p.chat && !q.chat) [p, q].forEach((o, i) => cells[i].add(`${cellOf(o)}`)); });
    assert.ok(cells.every((s) => s.size > 2), `${cells.map((s) => s.size)}: one of them stays there`);
  }
});

test("by turns, 4 to 9 syllables; one turn in three is a phrase of the hour, for whoever hears it, in a bubble; one new every 5 s", () => {
  for (const [hour, extra, never] of [[7, "early", "noon"], [12, "noon", "late"], [20, "late", "early"], [16, null, "noon"]]) {
    const all = [];
    for (let k = 0; k < 6; k++) {
      const { g, p, q } = talking({ hour });
      let last = -1, first = true;
      g.run(30000, () => { for (const [t, text, id, as] of g.log.splice(0)) {
        if (as === "greet") continue; // once it is over
        assert.notEqual(id, last); last = id;
        if (first) assert.equal(typeof text, "string", "a chat on the screen begins without words");
        first = false;
        if (typeof text === "number") { assert.ok(text >= 4 && text <= 9); all.push([t, 0]); continue; }
        assert.ok(bubbles(g).some((s) => s.text === text && s.id === id));
        assert.ok(spanish("chat", "known", `chat_${sexOf(id === p.id ? q.id : p.id)}`, ...(extra ? [extra] : [])).includes(text), text);
        assert.ok(!spanish(never).includes(text));
        all.push([t, 1]);
      } });
    }
    const said = all.filter(([, b]) => b).length;
    assert.ok(said > 6 && said < all.length / 2, `${said} of ${all.length}`);
    for (let i = 1, t = -1e9; i < all.length; i++) if (all[i][1]) { assert.ok(all[i][0] < t || all[i][0] - t >= 5000); t = all[i][0]; }
  }
});

test("each thing that comes first ends a chat at once, its words too, and leaves both free", () => {
  const ends = {
    "a blow": (g, p) => g.citizens.hold(p), "a talk with Kino": (g, p) => g.citizens.hold(p, "talk"), "the story": (g, p) => g.citizens.hold(p, "story"), "the police": (g, p) => g.citizens.hold(p, "police"),
    fear: (g, p) => g.citizens.flee(p, p.x - 9, p.y, 2000), "a fall": (g, p) => g.citizens.knockOut(p), "a push": (g, p) => g.citizens.shove(p, 0, 3),
    "a fight near by": (g, p) => g.company.event("fight", p.x + 60, p.y), "a bus": (g, p) => g.spare.set(p.id, 0),
    "time to leave": (g, p) => g.citizens.send(p, { to: 15 * N + 29, step: 1 }), "a door": (g, p) => assert.ok(g.citizens.goIn(p, p.x, p.y - 30)), "gone from the streets": (g, p) => g.citizens.leave(p),
  };
  for (const [name, happens] of Object.entries(ends)) for (const who of [0, 1]) {
    const { g, p, q } = talking(), one = [p, q][who], other = [q, p][who], c = g.chat();
    g.run(20000, () => bubbles(g).length > 0 && g.t < g.till);
    if (!c.on) continue; // it was over before a word
    happens(g, one);
    g.run(name === "a bus" ? 260 : 20);
    assert.equal(c.on, false, name);
    assert.deepEqual([one.chat, other.chat], [null, null], name);
    assert.ok(!bubbles(g).some((s) => s.as === "chat") && g.t >= g.till, `${name}: they are still heard`);
    const at = [other.x, other.y];
    assert.ok(g.run(40000, () => other.x !== at[0] || other.y !== at[1]), `${name}: the other one stays for ever`);
  }
});

test("whoever is on their way to the other gives it up when that one goes, and is free", () => {
  let tried = 0;
  for (let seed = 1; seed < 120; seed++) {
    const g = town({ seed }), p = g.stay(5, 13, 15, WAIT, 1), q = g.stay(8, 16, 15, WAIT, 1), coming = () => g.company.chats.find((c) => c.on && c.came && c.until < 0);
    if (!g.run(12000, () => !!coming())) continue;
    tried++;
    const c = coming();
    g.citizens.flee(c.b, 0, 0, 1000);
    g.run(20);
    assert.deepEqual([c.on, p.chat, q.chat], [false, null, null]);
    assert.ok(g.run(70000, () => c.a.move === 1));
  }
  assert.ok(tried > 3);
});

// Two who walk towards each other along one row; whether they stop to talk, and the ms each took to get to the end.
function meeting(seed, { late = null, ...more } = {}) {
  const g = town({ seed, ...more }), p = g.walk(5, 8, 15, 1, [24, 15]), q = g.walk(8, 22, 15, -1, [5, 15]);
  if (late !== null) g.spare.set(8, late);
  let talked = 0, was = false;
  assert.ok(g.run(120000, () => { const on = !!g.chat(); if (on) talked += more.dt ?? 20; if (on && !was) { const [a, b] = [cellOf(p), cellOf(q)]; assert.equal(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])), 1); } was = on; return p.there && q.there; }), "one of them never gets there");
  return talked;
}
test("who know each other and meet on the way: one meeting in four they stop, on the screen one in two, there strangers too; and then get where they were going", () => {
  for (const [off, from, to] of [[true, 22, 55], [false, 60, 100]]) {
    const list = Array.from({ length: 160 }, (_, i) => meeting(i + 1, { dt: 40, off })), n = list.filter((ms) => ms > 0).length;
    assert.ok(n >= from && n <= to, `${n} of 160`);
    assert.ok(list.every((ms) => !ms || (ms >= 9900 && ms <= 30100)), `${list}`);
  }
  assert.ok(Array.from({ length: 40 }, (_, i) => meeting(i + 1, { dt: 40, knows: () => false })).filter((ms) => ms > 0).length > 10, "strangers on the screen");
  assert.equal(Array.from({ length: 40 }, (_, i) => meeting(i + 1, { dt: 40, off: true, knows: () => false })).filter((ms) => ms > 0).length, 0, "strangers");
});

test("nobody late stops, and nobody is made late: a chat is as long as they can spare", () => {
  let stopped = 0;
  for (let seed = 1; seed <= 60; seed++) {
    assert.equal(meeting(seed, { dt: 40, late: 9000 }), 0);
    const ms = meeting(seed, { dt: 40, late: 12000 });
    if (ms) stopped++;
    assert.ok(ms <= 12040, `${ms}`);
  }
  assert.ok(stopped > 5);
});

test("never in a lane, a doorway, a crosswalk's mouth, a seller's place or the street, nor who runs or dances", () => {
  const alone = (dig, set = () => {}, habits = [TOUR, TOUR], at = [14, 15]) => {
    for (let seed = 1; seed < 25; seed++) {
      const g = town({ seed, dig }); set(g);
      const list = [g.stay(5, at[0], at[1], habits[0]), g.stay(8, at[0] + 1, at[1], habits[1])];
      g.run(20000, () => { if (g.chat()) for (const p of list) { const [c, r] = cellOf(p); assert.equal(g.citizens.lane(p.x, p.y), false, `in a lane at ${c},${r}`); assert.ok(!(r === 15 && g.shut), "in a doorway"); assert.equal(g.citizens.kindAt(p.x, p.y), WALK); } });
      if (habits[0] !== TOUR) assert.equal(g.chat(), null);
    }
  };
  alone((set) => { for (let r = 0; r < N; r++) for (let c = 9; c < 21; c++) if (r !== 15) set(c, r, SOLID); });
  alone(undefined, (g) => { g.shut = true; for (let c = 0; c < N; c++) g.citizens.doorstep(mid(c), mid(15)); });
  alone((set) => { for (let c = 0; c < N; c++) { set(c, 16, ROAD); set(c, 17, ROAD); } });
  alone(undefined, undefined, [LAPS, DANCE]);
});

test("one chat is heard at once: the nearest to Kino, but for the first words of another; nobody off the screen", () => {
  const g = town({ seed: 3, visible: (p) => p.x > mid(7) }), first = new Set(), people = [[5, 4, 4], [6, 5, 4], [7, 15, 15], [8, 16, 15], [9, 19, 15], [10, 20, 15]].map(([id, c, r]) => g.stay(id, c, r, WAIT, 1));
  let both = 0;
  g.run(240000, () => {
    const on = g.company.chats.filter((c) => c.on && c.until >= 0), far = (c) => Math.min(...[c.a, c.b].map((p) => Math.hypot(p.x - g.kino.x, p.y - g.kino.y)));
    if (on.length > 1) both++;
    for (const [, text, id, as] of g.log.splice(0)) {
      if (as === "greet") continue;
      const c = on.find((o) => o.ida === id || o.idb === id);
      assert.ok(c.a.x > mid(7) && c.b.x > mid(7), "off the screen");
      if (first.has(c.until)) assert.ok(on.every((o) => !first.has(o.until) || far(o) >= far(c)), `${far(c)}`); else assert.equal(typeof text, "string");
      first.add(c.until);
    }
  });
  assert.ok(both > 100 && people.length === 6, `${both}`);
});

test("a couple walking together murmur by turns near him, with a rest now and then, and stop for nobody", () => {
  const g = town(), p = g.walk(5, 3, 14, 1, [28, 14]), q = g.walk(8, 3, 15, 1, [28, 15]);
  g.citizens.pair(q, p);
  g.kino = p;
  g.run(20000, () => { assert.deepEqual([p.chat, q.chat], [null, null]); });
  assert.ok(g.log.length >= 4 && g.log.every(([, n, , as]) => n >= 4 && n <= 9 && as === "chat"), JSON.stringify(g.log));
  for (let i = 1; i < g.log.length; i++) { assert.notEqual(g.log[i][2], g.log[i - 1][2]); assert.ok(g.log[i][0] - g.log[i - 1][0] >= 1700); }
  g.kino = { ...FAR }; g.log.length = 0;
  g.run(10000);
  assert.deepEqual(g.log, []);
});

test("a greeting: who passes turns for half a second without stopping, with the words of the hour and of whom they greet", () => {
  for (const [hour, group, sexed] of [[8, "morning", true], [15, "afternoon", false], [21, "night", false]]) {
    const heard = [new Set(), new Set()];
    for (let seed = 1; seed <= 60; seed++) {
      const g = town({ seed, hour, spare: () => 0 }), p = g.walk(5, 10, 15, 1, [24, 15]), q = g.walk(8, 20, 14, -1, [5, 14]);
      let turned = 0, x = 0;
      g.run(20000, () => { if (p.nod > 0) { turned += 20; assert.equal(p.dir, dirIndex(q.x - p.x, q.y - p.y)); assert.ok(p.x > x, "stops for it"); } x = p.x; return p.there && q.there; });
      assert.ok(g.log.length >= 1 && g.log.length <= 2, JSON.stringify(g.log));
      if (g.log.some(([, , id]) => id === 5)) assert.ok(turned >= 440 && turned <= 560, `${turned}`);
      for (const [, text, id, as] of g.log) { assert.equal(as, "greet"); heard[id === 5 ? 0 : 1].add(text); } // 5, a man, speaks to 8, a woman
      if (g.log.length === 2) { assert.notEqual(g.log[0][2], g.log[1][2]); assert.ok(g.log[1][0] - g.log[0][0] >= 600 && g.log[1][0] - g.log[0][0] < 700); }
    }
    assert.deepEqual([...heard[0]].sort(), spanish(group, ...(sexed ? ["morning_f"] : [])).sort());
    assert.deepEqual([...heard[1]].sort(), spanish(group, ...(sexed ? ["morning_m"] : [])).sort());
  }
});

test("greetings: on the screen, those they know rather than strangers, and one every 40 s in all", () => {
  const pass = (more) => { let n = 0; for (let seed = 1; seed <= 40; seed++) { const g = town({ seed, spare: () => 0, ...more }); g.walk(5, 10, 15, 1, [24, 15]); g.walk(8, 20, 14, -1, [5, 14]); g.run(8000); if (g.log.length) n++; } return n; };
  const known = pass({}), strangers = pass({ knows: () => false });
  assert.ok(strangers > 0 && strangers * 1.5 < known, `${strangers} strangers, ${known} they know`);
  assert.deepEqual([pass({ visible: () => false }), pass({ fit: () => false })], [0, 0]);
  const g = town({ spare: () => 0 }), first = [];
  for (let k = 0; k < 10; k++) {
    for (let j = 0; j < 2; j++) { g.walk(100 + 10 * k + 2 * j, 6 + 2 * j, 15, 1, [28, 15]); g.walk(101 + 10 * k + 2 * j, 23 - 2 * j, 14, -1, [1, 14]); }
    g.run(20000, () => { for (const [t, , , as] of g.log.splice(0)) if (as === "greet" && (!first.length || t - first.at(-1) > 1500)) first.push(t); });
    for (let i = 0; i < g.citizens.count; i++) g.citizens.leave(g.citizens.at(i));
  }
  assert.ok(first.length >= 3 && first.every((t, i) => !i || t - first[i - 1] >= 40000), `${first}`);
});

test("where people go about their business nobody greets in passing, nor stops for a stranger; who knows whom may still stop", () => {
  const stops = (more) => { let greets = 0, chats = 0; for (let seed = 1; seed <= 40; seed++) { const g = town({ seed, homely: () => false, ...more }); g.walk(5, 10, 15, 1, [24, 15]); g.walk(8, 20, 14, -1, [5, 14]); if (g.run(8000, () => !!g.chat())) chats++; greets += g.log.filter(([, , , as]) => as === "greet").length; } return [greets, chats]; };
  assert.deepEqual(stops({ knows: () => false }), [0, 0]);
  const [greets, chats] = stops({});
  assert.equal(greets, 0);
  assert.ok(chats > 0);
});

test("talk of the town: one of those looking says so within 2 s, once a fight; nobody who is far, behind a wall or taken", () => {
  for (const [kind, dt] of [["fight", 16], ["crash", 100]]) {
    const g = town({ dt }), p = g.stay(5, 14, 15, WAIT, 0.5), q = g.stay(8, 25, 25, BEAT);
    g.run(2000);
    const from = g.t, x = p.x + 30, y = p.y;
    g.run(12000, () => { g.company.event(kind, x, y); });
    assert.equal(g.log.length, 1, JSON.stringify(g.log));
    const [t, text, id, as] = g.log[0];
    assert.ok(t - from <= 2000 && WORDS[kind].includes(text) && id === p.id && as === "event", `${t - from} ${text}`);
    assert.ok(q.id === 8);
    g.run(16000); g.log.length = 0;
    g.company.event(kind, p.x + 30, p.y); g.run(2000);
    assert.equal(g.log.length, 1, "nothing of the next one");
  }
  const held = town(), p = held.stay(5, 14, 15, BEAT);
  held.citizens.hold(p); held.company.event("fight", p.x + 30, p.y); held.run(3000);
  assert.deepEqual(held.log, []);
  const wall = town({ dig: (set) => { for (let r = 0; r < N; r++) set(15, r, SOLID); } }), w = wall.stay(5, 14, 15, POST, 0.5);
  wall.run(1000); wall.company.event("fight", w.x + 60, w.y); wall.run(3000);
  assert.deepEqual(wall.log, []);
});

test("bubbles: two at most; none while Kino talks, and none of a chat or a greeting while others shout", () => {
  for (const [key, left] of [["ready", 0], ["calm", 1]]) {
    const { g, p } = talking();
    g.run(25000, () => bubbles(g).length > 0);
    assert.equal(bubbles(g).length, 1);
    g.company.event("fight", p.x + 40, p.y);
    assert.ok(g.run(2000, () => bubbles(g).some((s) => s.as === "event")));
    g[key] = false;
    g.run(20);
    assert.equal(bubbles(g).length, left, key);
    g.log.length = 0;
    g.run(40000, () => assert.ok(bubbles(g).length <= left));
    assert.deepEqual(g.log, [], key);
  }
  const g = town({ seed: 5 });
  for (let i = 0; i < 12; i++) g.stay(20 + i, 11 + i % 4 * 2, 12 + (i / 4 | 0) * 2);
  let most = 0;
  g.run(120000, () => { if (g.t % 5000 === 0) g.company.event(g.t % 10000 ? "fight" : "crash", mid(15), mid(15)); most = Math.max(most, bubbles(g).length); });
  assert.ok(most >= 1 && most <= 2, `${most}`);
});

test("the same city, the same talk", () => {
  const run = () => { const g = town({ seed: 9 }); for (let i = 0; i < 8; i++) g.stay(20 + i, 11 + i % 4 * 2, 12 + (i / 4 | 0) * 2, i % 3 ? TOUR : WAIT, 4); g.run(60000); return g.log; };
  const log = run();
  assert.ok(log.length > 5);
  assert.deepEqual(run(), log);
});

test("whoever comes by goes round two who talk, or ends it where there is no way round", () => {
  for (const wide of [true, false]) {
    let tried = 0;
    for (let seed = 1; seed < 60 && tried < 4; seed++) {
      const g = town({ seed, dig: wide ? undefined : (set) => { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (r < 15 || r > 16) set(c, r, SOLID); } });
      const p = g.stay(5, 15, 15, WAIT, 0.5), q = g.stay(8, 15, 16, WAIT, 0.5);
      if (!g.run(12000, () => !!g.chat())) continue;
      tried++;
      const o = g.walk(3, 11, 15, 1, [20, 15]);
      g.spare.set(3, 0);
      assert.ok(g.run(20000, () => o.there), "held up for good");
      assert.ok(cellOf(p)[0] === 15 && cellOf(q)[0] === 15, "moved out of the way");
    }
    assert.ok(tried > 1);
  }
});

test("strangers say nothing of the family nor of when they last met", () => {
  for (const known of [true, false]) {
    const said = new Set();
    for (let k = 0; k < 8; k++) { const { g } = talking({ knows: () => known }); g.run(60000); for (const [, text, , as] of g.log) if (as === "chat" && typeof text === "string") said.add(text); }
    assert.equal(spanish("known", "chat_m", "chat_f").some((text) => said.has(text)), known, [...said].join());
    assert.ok(said.size >= 4);
  }
});

// The chats of ms, [from, until, a, b], of whoever is on that ground.
function chatsOf(g, ms) {
  const list = [], on = new Map();
  g.run(ms, () => { for (const c of g.company.chats) { const key = c.on && c.until >= 0 ? c.until : 0; if (key && on.get(c)?.[4] !== key) { on.set(c, [g.t, 0, c.ida, c.idb, key]); list.push(on.get(c)); } else if (!key && on.has(c)) { on.get(c)[1] = g.t; on.delete(c); } } });
  return list;
}
test("on the screen any two at one place talk, soon again but not for ever: two in a row with the same one, three in all, and a minute of rest", () => {
  for (const n of [2, 5]) {
    const g = town({ seed: 4 });
    for (let i = 0; i < n; i++) g.stay(20 + i, 14 + 2 * (i % 3), 14 + 2 * (i / 3 | 0), WAIT, 1);
    const list = chatsOf(g, 600000);
    assert.ok(list.length >= (n === 2 ? 8 : 15), `${list.length}`);
    for (let id = 20; id < 20 + n; id++) {
      const mine = list.filter((c) => c[1] && (c[2] === id || c[3] === id)), rests = mine.slice(1).map((c, i) => c[0] - mine[i][1]);
      assert.ok(rests.every((ms) => ms >= 7900), `${rests}`);
      for (let i = 3; i < mine.length; i++) assert.ok(Math.max(...rests.slice(i - 3, i)) >= 59900, `four on end: ${rests}`);
      for (let i = 2; i < mine.length; i++) if (new Set(mine.slice(i - 2, i + 1).map((c) => c[2] + c[3])).size === 1) assert.ok(Math.max(...rests.slice(i - 2, i)) >= 59900, `three on end with the same one: ${rests}`);
    }
  }
});

test("when it has been still for 12 s one of two who are within 6 cells walks up to the other", () => {
  let came = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const g = town({ seed }), p = g.stay(5, 12, 15, BEAT, 1), q = g.stay(8, 17, 15, WAIT, 0.5), from = [p.x, p.y];
    assert.ok(g.run(24000, () => !!g.chat()), "nobody moves");
    assert.deepEqual(cellOf(q), [17, 15]);
    if (Math.hypot(p.x - from[0], p.y - from[1]) > 90) came++;
  }
  assert.ok(came > 5, `${came}`);
  const far = town(); far.stay(5, 5, 15, BEAT, 1); far.stay(8, 17, 15, WAIT, 0.5);
  assert.equal(far.run(40000, () => !!far.chat()), false, "from too far");
  const off = town({ off: true }); off.stay(5, 12, 15, BEAT, 1); off.stay(8, 17, 15, WAIT, 0.5);
  assert.equal(off.run(40000, () => !!off.chat()), false, "where nobody sees it");
});

test("one alone who is passed is greeted when it has been still", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const g = town({ seed, spare: () => 0 });
    g.stay(5, 15, 15, WAIT, 0.5);
    g.run(12500);
    g.walk(8, 10, 14, 1, [24, 14]);
    g.run(12000);
    assert.ok(g.log.length >= 1 && g.log[0][3] === "greet", `seed ${seed}`);
  }
});

test("chats off the screen never take the places of those on it", () => {
  const g = town({ seed: 2, visible: (p) => p.x > mid(12) });
  g.kino = FAR;
  for (let i = 0; i < 6; i++) { g.stay(20 + 2 * i, 2 + 3 * (i % 3), 4 + 8 * (i / 3 | 0), WAIT, 1); g.stay(21 + 2 * i, 3 + 3 * (i % 3), 4 + 8 * (i / 3 | 0), WAIT, 1); }
  let most = 0;
  g.run(120000, () => { most = Math.max(most, g.company.chats.filter((c) => c.on).length); });
  assert.ok(most >= 1 && most <= 3, `${most}`);
  g.stay(5, 15, 15, WAIT, 1); g.stay(8, 16, 15, WAIT, 1);
  assert.ok(g.run(3000, () => !!g.company.chats.find((c) => c.on && c.seen)));
});
