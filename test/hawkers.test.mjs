import test from "node:test";
import assert from "node:assert/strict";
import { DOORWAY, POSE } from "../game/citizens.mjs";
import { PHRASES, createHawkers } from "../game/hawkers.mjs";
import { pesos, priceOf } from "../game/prices.mjs";
import { dirIndex } from "../game/walker.mjs";
import { createVoices } from "../game/voice.mjs";

const PRODUCTS = ["arepas", "empanadas", "hot-dogs", "coffee", "fruit", "ice-cream", "wafers", "sweets", "flowers"];
const words = (lang) => Object.fromEntries(Object.entries(PHRASES).map(([k, list]) => [k, list.map((p) => p[lang])]));
const ES = words("es");

const stall = (sells, x, y) => ({ kind: "stall", sells, seller: { x, y }, x, y });
const person = (id, at) => ({ id, x: at.x, y: at.y, pose: POSE.NONE, out: 0, sink: 0, move: 0, scared: 0 });

// Kino at (0, 0) unless moved; one stall of arepas 100 u to the east with its seller, at noon in Chicó.
function street({ stalls = [stall("arepas", 100, 0)], seed = 1, minute = 720 } = {}) {
  const people = stalls.map((s, i) => person(i + 1, s.seller)), held = new Set(), said = [], hushed = [];
  const clock = { minuteOfDay: minute }, kino = { x: 0, y: 0, vx: 0, vy: 0 }, cam = { x: 0, y: 0, w: 1000, h: 1000 };
  const citizens = { get count() { return people.length; }, at: (i) => people[i], held: (p) => held.has(p) };
  const places = { workplaces: () => stalls, zoneAt: () => ({ name: { es: "Chicó" } }) };
  const hawkers = createHawkers({ places, citizens, clock, words: ES, seed, say: (b) => said.push({ id: b.id, text: b.text, ms: g.ms }), hush: (id) => hushed.push(id) });
  const g = {
    hawkers, stalls, people, held, said, hushed, clock, kino, cam, at: null, ready: true, busy: false, talking: -1, ms: 0,
    wait(ms, dt = 50) { for (let t = 0; t < ms; t += dt) { g.ms += dt; hawkers.update(dt, kino, cam, g.at, g.ready, g.busy, g.talking); } },
  };
  return g;
}
const cries = (s) => [...ES[s], ...ES.any];

test("every phrase is there in both languages and fits, the dearest price in it", () => {
  assert.deepEqual(Object.keys(PHRASES), [...PRODUCTS, "any", "offer", "thanks"]);
  assert.deepEqual(Object.values(PHRASES).map((l) => l.length), [5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 5, 4]);
  for (const { es, en } of Object.values(PHRASES).flat()) for (const s of [es, en]) assert.ok(s && s.replace("{price}", "$ 21.600").length * 7 <= 340, s);
  for (const p of PHRASES.offer) for (const s of [p.es, p.en]) assert.ok(s.includes("{price}"), s);
});

test("the first cry 300 ms after he comes near, the seller's own; then one in 7 to 12 s, then one in 15 to 25; the count begins again when he has been away", () => {
  for (let seed = 1; seed < 12; seed++) {
    const g = street({ seed });
    g.kino.x = -40; // 140 u: not near
    g.wait(2000);
    assert.equal(g.said.length, 0);
    g.kino.x = 0;
    const came = g.ms;
    g.wait(250);
    assert.equal(g.said.length, 0, "before 300 ms");
    g.wait(400);
    assert.equal(g.said.length, 1);
    assert.ok(g.said[0].ms - came >= 300 && g.said[0].id === 1 && cries("arepas").includes(g.said[0].text), JSON.stringify(g.said));
    g.wait(90000);
    const gaps = g.said.slice(1).map((s, i) => s.ms - g.said[i].ms);
    assert.ok(gaps[0] >= 7000 && gaps[0] <= 12100, `${gaps}`);
    assert.ok(gaps.length >= 3 && gaps.slice(1).every((n) => n >= 15000 && n <= 25100), `${gaps}`);
    // a little way off and back: the count goes on
    g.kino.x = -150; g.wait(8000); g.kino.x = 0; g.wait(30000);
    const n = g.said.length;
    g.kino.x = -150; g.wait(20000); g.kino.x = 0; g.wait(1000);
    assert.equal(g.said.length, n + 1);
    g.wait(13000);
    assert.equal(g.said.length, n + 2);
    // far: the first again, 300 ms after he is back
    g.kino.x = -150; g.wait(8000); // 250 u
    g.kino.x = 0;
    const back = g.ms, had = g.said.length;
    g.wait(700);
    assert.equal(g.said.length, had + 1);
    assert.ok(g.said.at(-1).ms - back >= 300);
  }
});

test("the bubble lasts 2200 ms", () => {
  const g = street();
  g.wait(600);
  assert.equal(g.hawkers.showing, true);
  assert.equal(g.hawkers.has(1), true);
  g.wait(g.said[0].ms + 2150 - g.ms);
  assert.equal(g.hawkers.showing, true);
  g.wait(100);
  assert.equal(g.hawkers.showing, false);
  assert.deepEqual(g.hushed, [], "said to the end");
});

test("two stalls side by side take turns, never two bubbles; two apart are on their own", () => {
  const g = street({ stalls: [stall("arepas", 60, 0), stall("fruit", 92, 0)] });
  g.wait(80000);
  assert.deepEqual(g.said.slice(0, 5).map((s) => s.id), [1, 2, 1, 2, 1]);
  for (let i = 1; i < g.said.length; i++) assert.ok(g.said[i].ms - g.said[i - 1].ms >= 7000, `${g.said[i].ms - g.said[i - 1].ms}`);
  const far = street({ stalls: [stall("arepas", 60, 0), stall("fruit", -100, 0)] });
  far.wait(5000);
  assert.deepEqual(far.said.map((s) => s.id), [1], "only the nearest");
});

test("an offer where one buys and he stands, once a visit, at the neighbourhood's price; thanks at once, also over the buying panel", () => {
  for (const sells of ["flowers", "coffee"]) {
    const g = street({ stalls: [stall(sells, 30, 0)], minute: 600 }), price = pesos(priceOf("stall", sells, "Chicó"));
    const offers = ES.offer.map((s) => s.replace("{price}", price));
    g.at = g.stalls[0];
    g.kino.vx = 80;
    g.wait(1000);
    assert.ok(cries(sells).includes(g.said[0].text), "walking past: a cry");
    g.kino.vx = 0;
    g.wait(60000);
    assert.equal(g.said.filter((s) => offers.includes(s.text)).length, 1, JSON.stringify(g.said));
    g.busy = true;
    g.wait(100);
    const n = g.said.length;
    g.hawkers.thank(g.stalls[0]);
    assert.equal(g.said.length, n + 1, "at once");
    assert.ok(ES.thanks.includes(g.said[n].text));
    g.wait(2000);
    assert.equal(g.hawkers.showing, true, "the panel does not silence the thanks");
    g.wait(60000);
    assert.equal(g.said.length, n + 1, "no cry over the panel");
    g.busy = false; g.kino.x = -300; g.wait(8000); g.kino.x = 0; g.wait(3000);
    assert.equal(g.said.filter((s) => offers.includes(s.text)).length, 2, "another visit");
  }
  const g = street();
  g.hawkers.thank({ kind: "tienda" });
  assert.deepEqual(g.said, []);
});

test("none twice until the list of that product is used up, nor the same twice in a row", () => {
  const g = street(), all = cries("arepas");
  for (let i = 0; i < 4 * all.length; i++) g.wait(25200);
  const texts = g.said.map((s) => s.text);
  for (let i = 0; i + all.length <= texts.length; i += all.length) assert.deepEqual(texts.slice(i, i + all.length).sort(), [...all].sort());
  for (let i = 1; i < texts.length; i++) assert.notEqual(texts[i], texts[i - 1]);
  assert.ok(texts.length > 2 * all.length);
});

test("silence when nobody serves, and in each situation where it would be out of place", () => {
  const quiet = (spoil, why) => {
    const g = street();
    spoil(g, g.people[0]);
    g.wait(3000);
    assert.equal(g.said.length, 0, why);
  };
  quiet((g) => (g.people.length = 0), "nobody there");
  quiet((g, p) => (p.x += 40), "away from the counter");
  quiet((g) => (g.clock.minuteOfDay = 600), "closed: arepas from 11:00");
  quiet((g) => (g.clock.minuteOfDay = 1200), "closed at 20:00");
  quiet((g, p) => g.held.add(p), "held");
  quiet((g, p) => (p.pose = POSE.GUARD), "posed");
  quiet((g, p) => (p.scared = 500), "scared");
  quiet((g, p) => (p.out = 1), "out");
  quiet((g, p) => (p.sink = 0.5), "drowning");
  quiet((g, p) => (p.move = DOORWAY), "going in");
  quiet((g) => (g.talking = 1), "talking");
  quiet((g) => (g.ready = false), "a talk, a fight, a chase, the wheel, a bus, a film");
  quiet((g) => (g.busy = true), "the buying panel");
  quiet((g) => (g.cam.x = 2000), "off screen");
  quiet((g) => (g.kino.x = -31), "further than 130 u");
});

test("a bubble goes, and is hushed, when the seller can no longer say it or the moment is another", () => {
  for (const spoil of [(g, p) => (p.pose = POSE.HURT), (g, p) => (p.out = 1), (g) => (g.people.length = 0), (g) => (g.ready = false), (g) => (g.busy = true)]) {
    const g = street();
    g.wait(700);
    assert.equal(g.hawkers.showing, true);
    spoil(g, g.people[0]);
    g.wait(50);
    assert.deepEqual([g.hawkers.showing, g.hushed], [false, [1]]);
  }
  const g = street();
  g.wait(700);
  g.hawkers.clear();
  assert.equal(g.hawkers.showing, false);
});

test("whoever cries or thanks turns to him while the bubble is up, without a step", () => {
  const g = street(), p = g.people[0];
  p.dir = 2; // their back to him
  g.wait(700);
  assert.equal(p.dir, dirIndex(-100, 0));
  g.kino.x = 100; g.kino.y = 60; // he walks round
  g.wait(100);
  assert.deepEqual([p.dir, p.x, p.y], [dirIndex(0, 60), 100, 0]);
  p.move = 1; p.dir = 2; // whoever is walking looks where they go
  g.wait(100);
  assert.equal(p.dir, 2);
  p.move = 0;
  g.wait(3000);
  p.dir = 2;
  g.wait(100);
  assert.equal(p.dir, 2, "after the bubble they are their own");
  g.busy = true;
  g.hawkers.thank(g.stalls[0]);
  g.wait(100);
  assert.equal(p.dir, dirIndex(0, 60), "the thanks too");
});

test("no murmur starts over a cry", () => {
  const voices = createVoices({ play: () => null });
  assert.equal(voices.say(ES.arepas[0], { id: 1, sex: "f", age: 40 }, "happy", null, { as: "call" }), true);
  assert.equal(voices.say(5, { id: 2, sex: "m", age: 30 }, "calm"), false);
});

test("it is painted over the seller's head, on the screen only", () => {
  const g = street(), at = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: s.length * 7 }), fillText: (s, x, y) => at.push([s, x, y]) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  g.wait(700);
  g.hawkers.draw(ctx, { x: 0, y: 0, w: 360, h: 640 }, 360, 640);
  assert.equal(at[0][0], g.said[0].text);
  assert.ok(at[0][2] < 320);
  g.hawkers.draw(ctx, { x: 900, y: 0, w: 360, h: 640 }, 360, 640);
  assert.equal(at.length, 1);
});
