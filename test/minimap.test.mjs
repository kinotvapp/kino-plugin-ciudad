// The minimap top right and its box (game/minimap.mjs), on a canvas that writes down what is asked of it.
import test from "node:test";
import assert from "node:assert/strict";
import { TURNED } from "../game/camera.mjs";
import { createMinimap, metres } from "../game/minimap.mjs";

function setup() {
  const calls = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: 6 * s.length }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (o, k) => (k in o ? o[k] : (...a) => { calls.push([k, ...a]); }), set: (o, k, v) => { o[k] = v; return true; } });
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
  assert.deepEqual([mini.hit(740, 60), mini.hit(740, 111), mini.hit(740, 140), mini.hit(600, 60)], [true, true, false, false]);
  mini.show(false);
  assert.deepEqual([canvas.style.display, mini.hit(740, 60)], ["none", false]);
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
  const { mini, of } = setup();
  const route = { points: [{ x: 3200, y: 3200, s: 0 }, { x: 3200, y: 3500, s: 300 }], length: 300 };
  mini.update(0, state({ guide: guide({ route, to: { x: 3200, y: 3500 } }), missions: [{ x: 3300, y: 3200, main: true }] }));
  assert.equal(of("drawImage").length, 0);
  assert.ok(of("fill").length > 3 && of("stroke").length > 3 && of("lineTo").length > 1);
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

test("metres", () => {
  assert.deepEqual([metres(1004), metres(40), metres(0)], [90, 10, 10]);
  for (const [units, words] of [[1004, "90 m"], [40, "10 m"], [0, "10 m"]]) {
    const { mini, texts } = setup();
    mini.update(0, state({ box: { lines: ["Droguería"], metres: metres(units), turn: null, carrying: null } }));
    assert.ok(texts().includes(words), `${texts()}`);
  }
});
