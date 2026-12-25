// The minimap top right and its box (game/minimap.mjs), on a canvas that writes down what is asked of it.
import test from "node:test";
import assert from "node:assert/strict";
import { TURNED } from "../game/camera.mjs";
import { createBoxWords, createMinimap } from "../game/minimap.mjs";
import { MAP_CORNER } from "../game/health-hud.mjs";
import { metres } from "../game/map-marks.mjs";
import { GOLD } from "../game/ui-look.mjs";

function setup() {
  const calls = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: 6 * s.length }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (o, k) => (k in o ? o[k] : (...a) => { calls.push([k, ...a]); }), set: (o, k, v) => { o[k] = v; calls.push(["set", k, v]); return true; } });
  const canvas = { style: {}, getContext: () => ctx };
  const mini = createMinimap({ canvas, lang: "es" });
  mini.layout({ scale: 2, viewW: 800, viewH: 360, offsetX: 0, offsetY: 0 }, 2);
  mini.show(true);
  const of = (name) => calls.filter((c) => c[0] === name).map((c) => c.slice(1));
  return { mini, canvas, calls, of, circles: () => of("clearRect").filter((a) => a[1] === 0).length, texts: () => of("fillText").map((a) => a[0]) };
}
const guide = (over) => ({ to: null, route: null, at: 0, left: 0, turn: null, version: 0, ...over });
const state = (over) => ({ x: 3200, y: 3200, angle: 0, driving: false, guide: guide(), sites: [], signs: new Map(), missions: [], box: null, key: null, ...over });

test("it stands top right", () => {
  const { mini, canvas, of } = setup();
  assert.deepEqual([canvas.width, canvas.height, canvas.style.left, canvas.style.top, canvas.style.display], [296, 384, "652px", "0px", "block"]);
  mini.update(0, state({ box: { lines: ["Entréguele el mercado a doña Esperanza"], metres: 90, turn: 0, carrying: "un mercado" } }));
  assert.ok(of("arc").some(([x, y, r]) => x === 740 && y === 60 && r === 52), "104 across, 8 from the top and the right");
  const corners = of("arcTo").filter(([, y]) => y >= 110);
  assert.deepEqual([Math.min(...corners.map((a) => a[0])), Math.max(...corners.map((a) => a[0])), Math.min(...corners.map((a) => a[1]))], [652, 792, 118]);
  assert.ok(Math.max(...corners.map((a) => a[3]), ...of("fillText").map((a) => a[2])) <= 192);
  assert.ok(of("fillText").some((a) => a[0] === "Lleva: un mercado"));
  assert.deepEqual([mini.hit(740, 60), mini.hit(740, 111), mini.hit(600, 60)], [true, true, false]);
  assert.deepEqual([mini.hit(740, 140), mini.hit(656, 125), mini.hit(640, 140), mini.hit(740, 190)], [true, true, false, false], "the box under it too, as high as it is");
  mini.update(100, state());
  assert.equal(mini.hit(740, 140), false, "no box, nothing to tap");
  mini.update(200, state({ box: { lines: ["Casa"], metres: 90, turn: 0, carrying: null } }));
  mini.show(false);
  assert.deepEqual([canvas.style.display, mini.hit(740, 60)], ["none", false]);
});

test("circle and box fit in what the others keep clear of, at its tallest too", () => {
  assert.deepEqual(MAP_CORNER, { w: 156, h: 192 });
  const { mini, of } = setup();
  mini.update(0, state({ box: createBoxWords({ lang: "es" })(led({ to: { mission: true, name: place }, afoot: true }), { goal, carrying: thing }, false) }));
  const [x, y, r] = of("arc").find((a) => a[2] === 52), xs = of("arcTo").map((a) => a[0]), ys = of("arcTo").map((a) => a[3]);
  assert.ok(x - r >= 800 - MAP_CORNER.w && y + r <= MAP_CORNER.h, "the circle");
  assert.ok(Math.min(...xs) >= 800 - MAP_CORNER.w && Math.max(...ys) <= MAP_CORNER.h + 3, "the box, its shadow 3 under it");
});

test("it paints only when something moved", () => {
  const { mini, circles } = setup(), s = state(), px = 32 / 2.6 / 2; // world units a device px
  mini.update(0, s);
  mini.update(100, s);
  assert.equal(circles(), 1);
  s.x += 1.1 * px;
  mini.update(200, s);
  assert.equal(circles(), 2);
  s.x += 1.1 * px;
  mini.update(220, s);
  assert.equal(circles(), 2, "two within 50 ms");
  mini.update(260, s);
  assert.equal(circles(), 3);
});

test("without its picture", () => {
  const { mini, of, calls } = setup();
  const route = { points: [{ x: 3200, y: 3200, s: 0 }, { x: 3200, y: 3500, s: 300 }], length: 300 };
  mini.update(0, state({ guide: guide({ route, to: { x: 3200, y: 3500 } }), missions: [{ x: 3300, y: 3200, main: true }] }));
  assert.equal(of("drawImage").length, 0);
  let colour, width, gold = 0;
  for (const [name, k, v] of calls) {
    if (name === "set" && k === "strokeStyle") colour = v;
    if (name === "set" && k === "lineWidth") width = v;
    if (name === "stroke" && colour === GOLD && width === 3.4) gold++;
  }
  assert.equal(gold, 1, "the way's gold line");
  const east = 100 * 2.6 / 32;
  assert.ok(of("translate").some(([x, y]) => Math.abs(x - 740 - east * Math.cos(TURNED)) < 0.01 && Math.abs(y - 60 - east * Math.sin(TURNED)) < 0.01), "the mission's mark in its place");
});

test("what is beyond the edge", () => {
  const { mini, of } = setup(), near = { near: 1 }, far = { far: 1 };
  const sites = [{ kind: "tienda", x: 3300, y: 3200, rank: 1 }, { kind: "banco", x: 9000, y: 3200, rank: 0 }];
  mini.update(0, state({ sites, signs: new Map([["tienda", near], ["banco", far]]), guide: guide({ to: { x: 9000, y: 3200 } }), missions: [{ x: 3200, y: 9000, main: true }] }));
  assert.deepEqual(of("drawImage").map((a) => a[0]), [near]);
  const on = (angle) => of("translate").some(([x, y]) => Math.abs(x - 740 - 48 * Math.cos(angle)) < 0.01 && Math.abs(y - 60 - 48 * Math.sin(angle)) < 6);
  assert.ok(on(TURNED), "the destination, on the rim to the east");
  assert.ok(on(Math.PI / 2 + TURNED), "the mission, on the rim to the south");
});

test("the box says the distance as the map does", () => {
  for (const [units, words] of [[1004, "90 m"], [40, "10 m"], [0, "10 m"], [12800, "1,2 km"]]) {
    const { mini, texts } = setup();
    mini.update(0, state({ box: { lines: ["Droguería"], metres: metres(units), turn: null, carrying: null } }));
    assert.ok(texts().includes(words), `${texts()}`);
  }
});

const goal = { es: "Lleve el mercado a la casa de doña Rosa, la de la puerta verde, antes de que se le haga de noche", en: "Take the groceries to Rosa's house, the one with the green door, before it gets dark on you" };
const thing = { es: "un mercado", en: "a bag of groceries" }, place = { es: "Droguería", en: "Drugstore" };
const led = (over) => guide({ to: { x: 0, y: 0, name: place }, left: 1004, turn: 1, ...over });

test("what the box says: the goal or the name, the metres, the turn, what he carries, that he is there", () => {
  const words = createBoxWords({ lang: "es" }), story = { goal, carrying: thing };
  assert.equal(words(guide(), { goal: null, carrying: null }, false), null);
  // a mission under way whose way was taken off (Quitar): the goal and what he carries, no metres, no arrow
  assert.deepEqual(words(guide(), story, false), { lines: [goal.es], metres: null, turn: null, afoot: null, carrying: "un mercado" });
  assert.deepEqual(words(led(), story, false), { lines: ["Droguería"], metres: 90, turn: 1, afoot: null, carrying: null });
  assert.deepEqual(words(led({ to: { mission: true, name: place } }), story, false), { lines: [goal.es], metres: 90, turn: 1, afoot: null, carrying: "un mercado" });
  assert.deepEqual(words(led({ to: { mission: true, name: place } }), { goal: null, carrying: null }, false), { lines: ["Droguería"], metres: 90, turn: 1, afoot: null, carrying: null }, "done, and the guide has not heard yet");
  assert.equal(words(led({ afoot: true }), story, false).afoot, "Siga a pie");
  assert.equal(createBoxWords({ lang: "en" })(led({ afoot: true }), story, false).afoot, "Go on on foot");
  assert.deepEqual(words(guide(), story, true), { lines: ["Llegó"], metres: null, turn: null, afoot: null, carrying: null });
  assert.deepEqual(createBoxWords({ lang: "en" })(guide(), story, true).lines, ["You have arrived"]);
});

test("the same destination is translated once, and the box is one object", () => {
  let asked = 0;
  const words = createBoxWords({ lang: { toString: () => { asked++; return "es"; } } }), story = { goal, carrying: thing }, to = led({ to: { mission: true, name: place } });
  const first = words(to, story, false), once = asked;
  assert.ok(once > 0);
  for (let i = 0; i < 100; i++) assert.equal(words(to, story, false), first);
  assert.equal(asked, once);
});

test("\"Siga a pie\" on a line of its own, before what he carries, in the box and inside the canvas", () => {
  for (const [lang, walk] of [["es", "Siga a pie"], ["en", "Go on on foot"]]) {
    const { mini, of, texts } = setup(), s = state({ box: createBoxWords({ lang })(led({ to: { mission: true, name: place } }), { goal, carrying: thing }, false) });
    mini.update(0, s);
    const short = texts().length;
    mini.update(100, state({ box: createBoxWords({ lang })(led({ to: { mission: true, name: place }, afoot: true }), { goal, carrying: thing }, false) }));
    const said = of("fillText").slice(short).filter(([, , y]) => y > 110);
    assert.equal(said.at(-2)[0], walk);
    assert.ok(said.at(-1)[0].startsWith("Lleva: "), said.at(-1)[0]); // this canvas is in Spanish
    assert.equal(said.length, 5);
    assert.ok(said.every(([, , y]) => y + 6 <= 192), "inside the canvas");
    assert.ok(Math.max(...of("arcTo").map((a) => a[3])) <= 192 + 3, "the glass too; its shadow is 3 under it");
  }
});

test("a goal too long for two lines is cut, in both languages, inside the box", () => {
  for (const lang of ["es", "en"]) {
    const { mini, of } = setup();
    mini.update(0, state({ box: createBoxWords({ lang })(led({ to: { mission: true, name: place } }), { goal, carrying: thing }, false) }));
    const said = of("fillText").filter(([, , y]) => y > 110);
    assert.equal(said.length, 4, `${said.map((a) => a[0])}`); // two lines, the metres, what he carries
    assert.ok(said[1][0].endsWith("…") && goal[lang].startsWith(said[0][0]), said[1][0]);
    for (const [words, x, y] of said) assert.ok(x >= 652 && x + 6 * words.length <= 792 && y <= 192, words);
  }
});
