// The box of a catch: what it offers, that a tap answers it, and the night at the station.
import test from "node:test";
import assert from "node:assert/strict";
import { createPoliceHud } from "../game/police-hud.mjs";

const ctx = new Proxy({ measureText: (s) => ({ width: s.length * 7 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
const cam = { x: 0, y: 0, w: 640, h: 360 };
function hud(offer) {
  const police = { state: "caught", offer, say: null, crew: [] }, chosen = [];
  let down;
  const h = createPoliceHud({ police, pointers: { onDown: (f) => (down = f) }, choose: (c) => chosen.push(c) });
  h.draw(ctx, 0, 0, cam, 640, 360);
  const tap = (b) => { const q = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; down(q); return q; };
  return { h, police, chosen, tap };
}

test("there is always an answer: pay or go with the crooked one, go or offer with the honest one", () => {
  for (const [offer, keys] of [[{ crooked: true, price: 20000, canPay: true }, ["pay", "go"]], [{ crooked: true, price: 20000, canPay: false }, ["go"]], [{ crooked: false, price: 20000, canPay: false }, ["go", "offer"]]]) {
    const w = hud(offer);
    assert.deepEqual(w.h.buttons.map((b) => b.key), keys);
    for (const b of w.h.buttons) assert.ok(w.tap(b).claimed && b.h >= 44);
    assert.deepEqual(w.chosen, keys);
  }
});

test("no box unless caught; a tap elsewhere chooses nothing", () => {
  const w = hud({ crooked: false, price: 0, canPay: false });
  w.tap({ x: 0, y: 0, w: 2, h: 2 });
  w.police.state = "chase";
  w.tap(w.h.buttons[0]);
  w.h.draw(ctx, 0, 0, cam, 640, 360);
  assert.deepEqual([w.chosen, w.h.buttons], [[], []]);
});

test("the night at the station: the screen goes black, then he is there, once", () => {
  const w = hud({ crooked: false, price: 0, canPay: false });
  w.police.state = "calm";
  w.h.jail(true);
  assert.ok(w.h.jailing);
  let there = 0, dark = 0;
  for (let t = 0; t < 4000; t += 100) { if (w.h.update(100) === "there") there++; dark = Math.max(dark, w.h.dark); }
  assert.deepEqual([there, dark, w.h.jailing, w.h.dark], [1, 1, false, 0]);
});

test("the station screen says what was given back, only when something was, in both languages", () => {
  const screen = (lang, returned) => {
    globalThis.kino = { device: { lang } };
    const w = hud({ crooked: false, price: 0, canPay: false }), said = [];
    w.police.state = "calm";
    w.h.jail(false, returned);
    w.h.draw(new Proxy({ fillText: (s) => said.push(s) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true }), 0, 0, cam, 640, 360);
    delete globalThis.kino;
    return said;
  };
  for (const [lang, line] of [["es", "Le hicieron devolver la plata robada hoy: $ 25.000."], ["en", "He had to give back today's stolen money: $ 25.000."]]) {
    assert.equal(screen(lang, []).length, 1, "nothing given back");
    assert.deepEqual(screen(lang, [{ id: 1, amount: 20000 }, { id: 2, amount: 5000 }]).slice(1), [line]);
  }
});
