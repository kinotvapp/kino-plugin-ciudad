import { KINO_SIZE } from "../game/camera.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createBubbles } from "../game/bubbles.mjs";
import { DOORWAY, POSE } from "../game/citizens.mjs";
import { PHRASES, createFightTalk } from "../game/fight-talk.mjs";

const words = Object.fromEntries(Object.entries(PHRASES).map(([k, list]) => [k, list.map((p) => p.es)]));
const person = (id, x = 100, y = 100) => ({ id, x, y, pose: POSE.NONE, out: 0, sink: 0, move: 0 });
const crowd = (...people) => ({ get count() { return people.length; }, at: (i) => people[i] });
const texts = (talk) => talk.said.filter((s) => s.on).map((s) => s.text);

test("every phrase is there in both languages and fits a narrow screen", () => {
  assert.deepEqual(Object.entries(PHRASES).map(([k, l]) => [k, l.length]), [["help", 12], ["dare", 12], ["reply", 10], ["give_up", 6]]);
  for (const { es, en } of Object.values(PHRASES).flat()) for (const s of [es, en]) assert.ok(s && s.length * 7 <= 340, `${s}`);
});

test("none twice until its group is used up, nor twice in a row across rounds", () => {
  for (let seed = 1; seed < 40; seed++) {
    const talk = createFightTalk({ words, seed }), p = person(1), all = [];
    for (let i = 0; i < 5 * words.give_up.length; i++) { talk.hear({ who: p, says: "give_up" }); all.push(texts(talk)[0]); }
    for (let i = 0; i < all.length; i += 6) assert.deepEqual(all.slice(i, i + 6).sort(), [...words.give_up].sort());
    for (let i = 1; i < all.length; i++) assert.notEqual(all[i], all[i - 1], `seed ${seed}`);
  }
});

test("a foe answers one blow in three at most, and never within 2500 ms of their last words", () => {
  for (const dt of [10, 300]) {
    const talk = createFightTalk({ words }), p = person(1), people = crowd(p), at = [];
    let ms = 0, last = "";
    const blow = (says) => {
      talk.hear({ who: p, says });
      const s = texts(talk)[0];
      if (s && s !== last) at.push([ms, says]);
      last = s ?? "";
    };
    const wait = (n) => { for (let t = 0; t < n; t += dt) { talk.update(dt, people); ms += dt; } };
    blow("dare");
    for (let i = 0; i < 2; i++) { wait(3000); blow("reply"); }
    assert.equal(at.length, 1, "before the third blow");
    wait(3000); blow("reply");
    assert.equal(at.length, 2);
    for (let i = 0; i < 6; i++) { wait(300); blow("reply"); } // 1800 ms: too soon
    assert.equal(at.length, 2);
    wait(900); blow("reply");
    assert.equal(at.length, 3, `${dt} ms steps`);
  }
});

test("one a person and two at most; they follow, last 1800 ms, and go with whoever is out of it", () => {
  const talk = createFightTalk({ words }), a = person(1), b = person(2), c = person(3);
  talk.hear({ who: a, says: "help" });
  talk.hear({ who: a, says: "help" });
  assert.equal(texts(talk).length, 1);
  talk.update(100, crowd(a, b, c));
  talk.hear({ who: b, says: "help" });
  talk.hear({ who: c, says: "help" });
  assert.deepEqual([talk.has(1), talk.has(2), talk.has(3)], [false, true, true], "the oldest makes room");
  b.x = 140; b.y = 90;
  talk.update(100, crowd(b, c));
  const s = talk.said.find((q) => q.id === 2);
  assert.deepEqual([s.x, s.y], [140, 90]);
  talk.update(1700, crowd(b, c));
  assert.equal(talk.showing, false);
  for (const gone of [{ pose: POSE.DOWN }, { out: 1 }, { sink: 1 }, { move: DOORWAY }, { id: 9 }, null]) {
    const p = person(4);
    talk.hear({ who: p, says: "dare" });
    Object.assign(p, gone);
    talk.update(16, gone ? crowd(p) : crowd());
    assert.equal(talk.showing, false, JSON.stringify(gone));
  }
  talk.hear({ who: a, says: "help" });
  talk.hear({ who: null, says: "" });
  talk.clear();
  assert.equal(talk.showing, false);
});

test("two bubbles never lie on one another nor leave a narrow screen, the one with a bar above it", () => {
  const talk = createFightTalk({ words });
  for (const [x, y] of [[100, 100], [2, 2], [358, 300]]) {
    talk.clear();
    talk.hear({ who: person(1, x, y), says: "help" });
    talk.hear({ who: person(2, x, y), says: "dare" });
    const boxes = [];
    let top = 0;
    const ctx = new Proxy({ measureText: (s) => ({ width: s.length * 7 }), moveTo: (bx, by) => { top = by; }, fillText: (s, cx) => boxes.push({ left: cx - (s.length * 7 + 14) / 2, right: cx + (s.length * 7 + 14) / 2, top }) },
      { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    talk.draw(ctx, { x: 180, y: 320, w: 360, h: 640 }, 360, 640, null);
    assert.equal(boxes.length, 2);
    for (const q of boxes) assert.ok(q.left >= 0 && q.right <= 360 && q.top >= 0, `${x}, ${y}: ${JSON.stringify(q)}`);
    const [a, b] = boxes;
    assert.ok(Math.abs(a.top - b.top) >= 19 || a.right <= b.left || b.right <= a.left, "one over another");
  }
  const tip = (foe) => {
    let y = 0;
    talk.clear();
    talk.hear({ who: person(1), says: "help" });
    const ctx = new Proxy({ measureText: () => ({ width: 60 }), lineTo: (lx, ly) => { y = Math.max(y, ly); } }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    talk.draw(ctx, { x: 180, y: 320, w: 360, h: 640 }, 360, 640, foe);
    return y;
  };
  assert.ok(tip(person(1)) <= 100 - KINO_SIZE / 2 - 6 && tip(person(1)) < tip(null), "not above the bar, whose top is 6 over their head");
});

test("hear() tells what came up, and update() who lost their bubble by falling, not by time", () => {
  const talk = createFightTalk({ words }), a = person(1), lost = [];
  const s = talk.hear({ who: a, says: "help" });
  assert.deepEqual([s.id, s.text], [1, texts(talk)[0]]);
  assert.equal(talk.hear({ who: a, says: "" }), null);
  talk.update(2000, crowd(a), (id) => lost.push(id));
  assert.deepEqual(lost, []);
  talk.hear({ who: a, says: "dare" });
  a.pose = POSE.DOWN;
  talk.update(16, crowd(a), (id) => lost.push(id));
  assert.deepEqual(lost, [1]);
});

test("two sets of shouts on one placer never lie on one another", () => {
  const placer = createBubbles(4), sets = [createFightTalk({ words, placer }), createFightTalk({ words, placer })], ys = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: s.length * 7 }), fillText: (s, x, y) => ys.push(y) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  placer.clear();
  sets.forEach((talk, i) => { talk.hear({ who: person(i + 1, 180, 180), says: "help" }); talk.draw(ctx, { x: 0, y: 0, w: 360, h: 360 }, 360, 360, null); });
  assert.ok(ys.length === 2 && Math.abs(ys[0] - ys[1]) >= 19, `${ys}`);
});
