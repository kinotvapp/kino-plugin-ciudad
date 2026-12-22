import test from "node:test";
import assert from "node:assert/strict";
import { arrowTo, createStoryHud } from "../game/story-hud.mjs";

const cam = { x: 1000, y: 1000, w: 640, h: 360 }, out = {};
test("in view: its place", () => { arrowTo({ x: 1100, y: 1000 }, cam, 640, 360, out); assert.deepEqual([out.on, out.x, out.y], [true, 420, 180]); });
test("to the east: on the right edge", () => { arrowTo({ x: 9000, y: 1000 }, cam, 640, 360, out); assert.deepEqual([out.on, out.x, out.y, out.angle], [false, 612, 180, 0]); });
test("never over the fist", () => {
  arrowTo({ x: 9000, y: 6000 }, cam, 640, 360, out);
  assert.ok(out.x <= 550 || out.y <= 270);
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

test("an offer is only the mark, and only while the giver is in view", () => {
  const giver = { id: 1, x: 1100, y: 1000, person: true };
  const ctx = painted(at({ goal: null, target: giver, headY: 150 }));
  assert.deepEqual(ctx.texts, [{ s: "!", x: 420, y: 148, style: "#f5c518" }]);
  const away = painted(at({ goal: null, target: { ...giver, x: 9000 } }));
  assert.deepEqual([away.texts, away.fills, away.rects, away.moves], [[], [], [], []]);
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
