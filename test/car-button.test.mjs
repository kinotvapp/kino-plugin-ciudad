import test from "node:test";
import assert from "node:assert/strict";
import { createCarButton } from "../game/car-button.mjs";
import { MARGIN, R } from "../game/fight-hud.mjs";
import { pointers } from "../game/kit/touch.mjs";

function setup() {
  const listeners = {}, target = { addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener() {} };
  const P = pointers({ target }), s = { presses: 0, shown: true, claimed: null };
  s.button = createCarButton({ pointers: P, onPress: () => s.presses++, visible: () => s.shown, label: () => "Robar" });
  P.onDown((q) => (s.claimed = q.claimed === true)); // who comes after it
  const fire = (type, x, y, id = 1) => { for (const f of listeners[type] ?? []) f({ pointerId: id, pointerType: "touch", clientX: x, clientY: y }); };
  s.down = (x, y, id) => fire("pointerdown", x, y, id);
  s.up = (x, y, id) => fire("pointerup", x, y, id);
  const texts = [];
  const ctx = new Proxy({ fillText: (t, x, y) => texts.push([t, x, y]) }, { get: (o, k) => (k in o ? o[k] : () => ({})), set: () => true });
  s.draw = () => { texts.length = 0; s.button.draw(ctx); return texts; };
  return s;
}

test("it is where it is put, whole, and off the corners", () => {
  const s = setup(), { at } = s.button, W = 915, H = 412;
  s.button.place(300, 200, W, H);
  assert.deepEqual([at.x, at.y], [300, 200]);
  assert.deepEqual(s.draw(), [["Robar", 300, 200]]);
  s.button.place(-50, -50, W, H);
  assert.deepEqual([at.x, at.y], [32, 62], "whole, and under the top 40");
  s.button.place(2000, 100, W, H);
  assert.equal(at.x, W - 32);
  for (const [x, y] of [[W, H], [W - 46, H - 46], [W - 46, H - 80], [W - 90, H]]) {
    s.button.place(x, y, W, H);
    const dx = Math.max(Math.abs(at.x - (W - MARGIN)) - 32, 0), dy = Math.max(Math.abs(at.y - (H - MARGIN)) - 22, 0);
    assert.ok(Math.hypot(dx, dy) >= R && at.y + 22 <= H, `on the fist from ${x},${y}: ${at.x},${at.y}`);
  }
});

test("a finger on it presses once and is claimed; beside it, not", () => {
  const s = setup();
  s.button.place(300, 200, 915, 412);
  s.down(300, 221); // 44 high, though the pill is 30
  assert.deepEqual([s.presses, s.claimed, s.button.held], [1, true, true]);
  s.down(300, 200, 2);
  assert.deepEqual([s.presses, s.claimed], [1, true], "a second finger on it is its too");
  s.up(300, 221, 2); s.up(300, 221);
  assert.equal(s.button.held, false);
  for (const [x, y] of [[333, 200], [300, 223]]) { s.down(x, y); s.up(x, y); assert.deepEqual([s.presses, s.claimed], [1, false]); }
  s.button.dispose();
  s.down(300, 200);
  assert.equal(s.presses, 1);
});

test("hidden it hears nothing", () => {
  const s = setup();
  s.button.place(300, 200, 915, 412);
  s.shown = false;
  s.down(300, 200);
  assert.deepEqual([s.presses, s.claimed, s.draw()], [0, false, []]);
});
