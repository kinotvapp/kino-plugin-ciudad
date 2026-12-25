import test from "node:test";
import assert from "node:assert/strict";
import { MARGIN, R } from "../game/fight-hud.mjs";
import { STEP } from "../game/ride.mjs";
import { arrowTo, createStoryHud } from "../game/story-hud.mjs";

const cam = { x: 1000, y: 1000, w: 640, h: 360 }, out = {};
test("in view: its place", () => { arrowTo({ x: 1100, y: 1000 }, cam, 640, 360, out); assert.deepEqual([out.on, out.x, out.y], [true, 420, 180]); });
test("to the east: on the right edge", () => { arrowTo({ x: 9000, y: 1000 }, cam, 640, 360, out); assert.deepEqual([out.on, out.x, out.y, out.angle], [false, 612, 180, 0]); });
test("never over the fist", () => {
  arrowTo({ x: 9000, y: 6000 }, cam, 640, 360, out);
  assert.ok(out.x <= 550 || out.y <= 192, "nor over the button above it, whose top is 151 from below");
  assert.ok(Math.abs(out.angle - Math.atan2(5000, 8000)) < 1e-9, "still pointing at it");
});
test("north: under the meter", () => { arrowTo({ x: 1000, y: -9000 }, cam, 640, 360, out); assert.equal(out.y, 56); });

// 6 units a character; records every text and every filled path with its colour, and the panels.
function fakeCtx() {
  const texts = [], fills = [], rects = [], moves = [];
  const ctx = { texts, fills, rects, moves, font: "", fillStyle: "" };
  for (const m of ["save", "restore", "beginPath", "closePath", "stroke", "strokeText", "rotate", "lineTo"]) ctx[m] = () => {};
  ctx.translate = ctx.moveTo = (x, y) => moves.push([x, y]);
  ctx.fill = () => fills.push(ctx.fillStyle);
  ctx.fillRect = (x, y, w, h) => rects.push({ x, y, w, h, style: ctx.fillStyle });
  ctx.measureText = (s) => ({ width: s.length * 6 });
  ctx.fillText = (s, x, y) => texts.push({ s, x, y, style: ctx.fillStyle });
  return ctx;
}
const GOAL = { es: "Lleva el mercado a la casa de doña Rosa", en: "Take the groceries to Rosa's house" };
const BAG = { es: "un mercado", en: "a bag of groceries" };
const at = (over) => ({ goal: GOAL, carrying: null, target: null, cam, headY: null, ...over });
function painted(state, lang = "es", w = 640, h = 360, hud = createStoryHud({ lang })) {
  const ctx = fakeCtx();
  hud.draw(ctx, state, w, h);
  return ctx;
}
const words = (ctx) => ctx.texts.map((t) => t.s);

test("the goal top right, clear of the meter in both orientations, with what he carries under it", () => {
  for (const [w, h, width] of [[640, 360, 200], [360, 640, 164]]) {
    const ctx = painted(at({ carrying: BAG }), "es", w, h);
    const [box] = ctx.rects;
    assert.deepEqual([box.x, box.w, box.style], [w - 6 - width, width, "rgba(16,19,28,0.92)"]);
    assert.ok(box.x >= 190);
    assert.equal(words(ctx).length, 3);
    assert.equal(words(ctx)[2], "Lleva: un mercado");
    assert.ok(ctx.texts[2].y > ctx.texts[1].y);
  }
  assert.equal(words(painted(at({ carrying: BAG }), "en")).at(-1), "Carrying: a bag of groceries");
});

test("a long goal takes two lines at most, cut with an ellipsis", () => {
  const long = "palabra ".repeat(20) + "x".repeat(80);
  for (const goal of [{ es: long }, { es: "y".repeat(90) }]) {
    const lines = words(painted(at({ goal })));
    assert.ok(lines.length <= 2 && lines.at(-1).endsWith("…"));
    assert.ok(lines.every((s) => s.length * 6 <= 188));
  }
});

test("an offer is only a mark over the giver, or the arrow to them out of view", () => {
  const giver = { id: 1, x: 1100, y: 1000, person: true };
  const ctx = painted(at({ goal: null, target: giver, headY: 150 }));
  assert.deepEqual(ctx.texts, [{ s: "!", x: 420, y: 148, style: "#f5c518" }]);
  const away = painted(at({ goal: null, target: { ...giver, x: 9000 } }));
  assert.deepEqual([away.texts, away.rects, away.fills, away.moves[0]], [[], [], ["#f5c518"], [612, 180]]);
});

test("a step: a down triangle over it in view, the arrow out of view", () => {
  for (const [person, headY, tip] of [[true, 150, 148], [true, null, 158], [false, 150, 158]]) {
    const ctx = painted(at({ target: { id: 1, x: 1100, y: 1000, person }, headY }));
    assert.deepEqual(ctx.fills, ["#f5c518"]);
    assert.deepEqual(ctx.moves, [[420, tip]]);
    assert.ok(!words(ctx).includes("!"));
  }
  const ctx = painted(at({ target: { id: 1, x: 9000, y: 1000, person: true } }));
  assert.deepEqual([ctx.fills, ctx.moves[0]], [["#f5c518"], [612, 180]]);
});

test("noArrow: no arrow out of view, the goal stays written; the mark in view is as ever", () => {
  const away = painted(at({ target: { id: 1, x: 9000, y: 1000, person: true }, noArrow: true }));
  assert.deepEqual([away.fills, away.moves], [[], []]);
  assert.ok(away.texts.length > 0);
  assert.equal(painted(at({ target: { id: 1, x: 1100, y: 1000, person: true }, headY: 150, noArrow: true })).fills.length, 1);
});

test("the banner lasts 3000 ms, a second show replaces the first", () => {
  const hud = createStoryHud({ lang: "en" }), state = at({ goal: null });
  const now = () => words(painted(state, "en", 640, 360, hud));
  hud.show("first", "gone");
  hud.update(1000);
  const before = hud.key(state);
  hud.show({ es: "Misión cumplida", en: "Mission done" }, { es: "+$ 5.000", en: "+$ 5,000" });
  assert.notEqual(hud.key(state), before);
  assert.deepEqual(now(), ["Mission done", "+$ 5,000"]);
  hud.update(2999);
  const shown = hud.key(state);
  assert.equal(now().length, 2);
  hud.update(1);
  assert.notEqual(hud.key(state), shown);
  assert.deepEqual(now(), []);
  hud.show("alone");
  assert.deepEqual(now(), ["alone"]);
});

test("the key holds for a 1 px move and changes for 4 px, or when something painted changes", () => {
  const hud = createStoryHud({ lang: "es" }), target = { id: 1, x: 1100, y: 1000, person: true };
  const state = at({ target, headY: 150 });
  const first = hud.key(state);
  target.x = 1101; state.headY = 151;
  assert.equal(hud.key(state), first);
  target.x = 1104;
  const moved = hud.key(state);
  assert.notEqual(moved, first);
  state.headY = 155;
  const head = hud.key(state);
  assert.notEqual(head, moved);
  state.carrying = BAG;
  const carrying = hud.key(state);
  assert.notEqual(carrying, head);
  state.goal = null;
  assert.notEqual(hud.key(state), carrying);
});

test("the arrow of an offer keeps no room for the last mission's goal box, which is gone", () => {
  const hud = createStoryHud({ lang: "es" }), target = { id: 1, x: 1000 + 10 * 292, y: 1000 - 10 * 124, person: true };
  const [[, under]] = painted(at({ target, carrying: BAG }), "es", 640, 360, hud).moves;
  assert.ok(under > 56);
  assert.deepEqual(painted(at({ goal: null, target }), "es", 640, 360, hud).moves[0], [612, 56]);
});

test("the arrow to the north east goes under the goal box, and key() agrees with draw()", () => {
  for (const [w, h] of [[640, 360], [360, 640]]) {
    for (const goal of [{ es: "Ve" }, GOAL]) {
      for (const carrying of [null, BAG]) {
        const view = { x: 1000, y: 1000, w, h };
        // view points on the top and right insets, round the box's corner
        const aims = [[w - 120, 56], [w - 60, 56], [w - 28, 56], [w - 28, 64], [w - 28, 75]];
        for (const [vx, vy] of aims) {
          const target = { id: 1, x: 1000 + 10 * (vx - w / 2), y: 1000 + 10 * (vy - h / 2), person: true };
          const state = at({ goal, carrying, target, cam: view }), hud = createStoryHud({ lang: "es" });
          const before = hud.key(state), ctx = painted(state, "es", w, h, hud);
          assert.equal(hud.key(state), before, "drawing moved nothing for the key");
          const [box] = ctx.rects, [[x, y]] = ctx.moves, bottom = box.y + box.h;
          const dx = x - Math.max(box.x, Math.min(x, box.x + box.w)), dy = y - Math.max(box.y, Math.min(y, bottom));
          assert.ok(Math.hypot(dx, dy) > 12.1, `${w}x${h} at ${x},${y}, box down to ${bottom}`);
          assert.ok(y <= Math.max(vy, bottom + 14) + 1e-9, "no lower than just under the box");
        }
      }
    }
  }
});

test("after the goal or what he carries changes, the key settles once drawn", () => {
  const hud = createStoryHud({ lang: "es" }), state = at({ goal: { es: "Ve" }, target: { id: 1, x: 9000, y: -3000, person: true } });
  let ctx = painted(state, "es", 640, 360, hud);
  const [[, high]] = ctx.moves, first = hud.key(state);
  Object.assign(state, { goal: GOAL, carrying: BAG });
  const changed = hud.key(state);
  assert.notEqual(changed, first);
  ctx = painted(state, "es", 640, 360, hud);
  assert.ok(ctx.moves[0][1] > high, "lower under the taller box");
  assert.equal(hud.key(state), changed);
});

test("on a platform the arrow is clear of the three round buttons and of their labels", () => {
  for (const [w, h] of [[640, 360], [360, 640]]) {
    for (let a = 0; a < 360; a += 5) {
      const target = { id: -1, x: 1000 + 9000 * Math.cos(a * Math.PI / 180), y: 1000 + 9000 * Math.sin(a * Math.PI / 180), person: false };
      const [[x, y]] = painted(at({ target, carrying: BAG, platform: true, cam: { x: 1000, y: 1000, w, h } }), "es", w, h).moves;
      for (let k = 0; k < 4; k++) {
        const by = h - MARGIN - k * STEP;
        assert.ok(Math.hypot(x - (w - MARGIN), y - by) >= R + 12, `${w}x${h}, ${a} degrees: on button ${k}`);
        if (k && x > w - 300) assert.ok(Math.abs(y - by) >= 13 + 12, `${w}x${h}, ${a} degrees: on label ${k}`);
      }
    }
  }
});
