// The box of a catch: what it offers, that a tap answers it, and the night at the station.
import test from "node:test";
import assert from "node:assert/strict";
import { createPoliceHud } from "../game/police-hud.mjs";
import { fakeCtx } from "./fake-2d.mjs";
import { GOLD } from "../game/ui-look.mjs";

const ctx = fakeCtx(7);
const recorder = (said) => Object.assign(fakeCtx(1), { fillText: (s) => said.push(s) });
const cam = { x: 0, y: 0, w: 640, h: 360 };
function hud(offer, onSay) {
  const police = { state: "caught", offer, say: null, crew: [] }, chosen = [];
  let down;
  const h = createPoliceHud({ police, pointers: { onDown: (f) => (down = f) }, choose: (c) => chosen.push(c), onSay });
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
    w.h.draw(recorder(said), 0, 0, cam, 640, 360);
    delete globalThis.kino;
    return said;
  };
  for (const [lang, line] of [["es", "Le hicieron devolver la plata robada hoy: $ 25.000."], ["en", "He had to give back today's stolen money: $ 25.000."]]) {
    assert.equal(screen(lang, []).length, 1, "nothing given back");
    assert.deepEqual(screen(lang, [{ id: 1, amount: 20000 }, { id: 2, amount: 5000 }]).slice(1), [line]);
  }
});

test("what is said at a catch: the officer's line once, Kino's answer before it is taken, the offended officer at night", () => {
  for (const [crooked, mood] of [[false, "angry"], [true, "calm"]]) {
    const heard = [], w = hud({ officer: 9, crooked, price: 20000, canPay: true }, (...a) => heard.push(a));
    w.h.update(16); w.h.update(16);
    const line = [];
    w.h.draw(recorder(line), 0, 0, cam, 640, 360);
    const said = heard[0][0];
    assert.ok(line.includes(said), "the officer's line, as written");
    assert.deepEqual(heard.splice(0), [[said, 9, mood]]);
    const b = w.h.buttons.at(-1);
    w.tap(b);
    assert.deepEqual(heard.splice(0), [[b.text, "kino", "calm"]]);
  }
  const heard = [], w = hud({ officer: 9, crooked: false, price: 0, canPay: false }, (...a) => heard.push(a));
  w.h.update(16);
  w.police.state = "calm"; w.police.offer = null; // answered: the officer's id was kept
  heard.length = 0;
  w.h.jail(true);
  const screen = [];
  w.h.draw(recorder(screen), 0, 0, cam, 640, 360);
  assert.deepEqual(heard.splice(0), [[screen[0], 9, "angry"]]);
  w.h.jail(false);
  for (let t = 0; t < 4000; t += 100) w.h.update(100);
  assert.deepEqual(heard, [], "the rest of that screen is narration");
});

test("for the keys: a number takes that option of the box", () => {
  const w = hud({ crooked: false, price: 0, canPay: false });
  w.h.key(5);
  w.h.key(1);
  assert.deepEqual(w.chosen, ["offer"]);
});

// What is on the box: officer 9's, with three stars and $ 40.000.
function box(offer, lang = "es", options = {}) {
  globalThis.kino = { device: { lang } };
  const police = { state: "caught", offer: { officer: 9, ...offer }, say: null, crew: [], heat: 3 }, asked = [], said = [];
  const h = createPoliceHud({ police, pointers: { onDown() {} }, choose() {}, face: (id) => (asked.push(id), "face"), cash: () => "$ 40.000", ...options });
  const ctx = recorder(said), images = [], fills = [];
  ctx.drawImage = (img) => images.push(img);
  ctx.fill = () => fills.push(ctx.fillStyle);
  h.draw(ctx, 0, 0, cam, 767, 361);
  delete globalThis.kino;
  return { h, police, said, asked, images, fills, ctx };
}

test("the officer's face, their title, his stars and his money", () => {
  const b = box({ crooked: false, price: 0, canPay: false });
  assert.deepEqual([b.asked, b.images], [[9], ["face"]]);
  assert.equal(b.said[0], "AGENTE DE POLICÍA");
  assert.ok(b.said.includes("Su plata: $ 40.000"));
  assert.equal(b.fills.filter((f) => f === GOLD).length, 3, "three stars of five");
  assert.ok(box({ crooked: false, price: 0, canPay: false }, "en").said.includes("Your money: $ 40.000"));
});

test("each answer says in small what comes of it, in the four cases and both languages", () => {
  const cases = [
    [{ crooked: false, price: 0, canPay: false }, { es: ["Vamos a la estación", "Pasa la noche allá", "Ofrecerle plata", "Puede ofenderse"], en: ["Take me to the station", "You spend the night there", "Offer money", "He may take offence"] }],
    [{ crooked: true, price: 30000, canPay: true }, { es: ["Pagar $ 30.000", "Y queda libre", "Vamos a la estación", "Pasa la noche allá"], en: ["Pay $ 30.000", "And you go free", "Take me to the station", "You spend the night there"] }],
    [{ crooked: true, price: 30000, canPay: false }, { es: ["No me alcanza. Vamos", "Pasa la noche allá"], en: ["I can't pay. Let's go", "You spend the night there"] }],
    [{ fine: true, kind: "red", price: 15000, canPay: true }, { es: ["Pagar la multa", "$ 15.000", "Arrancar", "Lo van a perseguir"], en: ["Pay the fine", "$ 15.000", "Drive off", "They will chase you"] }],
    [{ fine: true, kind: "red", price: 15000, canPay: false }, { es: ["No vuelve a pasar", "Arrancar", "Lo van a perseguir"], en: ["It won't happen again", "Drive off", "They will chase you"] }],
  ];
  for (const [offer, words] of cases) for (const lang of ["es", "en"]) {
    const b = box(offer, lang);
    assert.deepEqual(b.said.slice(-words[lang].length), words[lang]);
    for (const o of b.h.buttons) assert.ok(o.h >= 44 && o.x >= 0 && o.x + o.w <= 767 && o.y + o.h <= 361);
  }
});

test("repainted when the box comes up and when the ring changes sides, twice a second; not at all with reduced motion", () => {
  for (const [still, changes] of [[false, 4], [true, 0]]) {
    const b = box({ crooked: false, price: 0, canPay: false }, "es", { still: () => still });
    b.h.update(16); b.h.draw(b.ctx, 0, 0, cam, 767, 361);
    assert.ok(!b.h.dirty && !b.h.moving);
    let n = 0;
    for (let ms = 0; ms < 2000; ms += 50) { b.h.update(50); if (b.h.dirty) { n++; b.h.draw(b.ctx, 0, 0, cam, 767, 361); } }
    assert.equal(n, changes);
    b.police.state = "calm"; b.h.update(16);
    assert.ok(b.h.dirty, "it has to be cleared");
  }
});
