// The full screen map (game/city-map.mjs). Its test is not city-map.test.mjs: that one is the city's own generator.
import test from "node:test";
import assert from "node:assert/strict";
import { createCityMap } from "../game/city-map.mjs";
import { fakeCtx } from "./fake-2d.mjs";

const COLS = 400, ROWS = 272, W = 800, H = 360;
const at = (c, r) => ({ x: c * 32, y: r * 32 }); // cells -> world
const ME = { ...at(200, 136), angle: 0, driving: false };
const ZONES = [{ key: "centro", name: { es: "Centro", en: "Centro" } }, { key: "restrepo", name: { es: "Restrepo", en: "Restrepo" } }];
const site = (id, kind, c, r, rank = 0) => ({ id, kind, name: { es: id, en: `${id} en` }, zone: "centro", ...at(c, r), box: null, rank });
const SITES = [site("Droguería", "drogueria", 210, 136), site("Tienda", "tienda", 230, 150, 1), site("Otra", "tienda", 236, 150, 1), site("Lejana", "tienda", 250, 120, 1)];
const SIGNS = new Map(["tienda", "drogueria", "corrientazo", "station", "park", "museum"].map((k) => [k, { sign: k }]));
const mission = (over) => ({ id: "m1", name: { es: "El mandado", en: "The errand" }, who: { es: "Don Carlos", en: "Don Carlos" }, ...at(190, 130), main: true, active: false, ...over });

function setup({ lang = "es", missions = [mission()], me = ME, keys = false, w = W, h = H, to = null, street = null } = {}) {
  const asked = [], said = [];
  const places = {
    homes: [{ x: 200 * 32, y: 136 * 32 }, { x: 204 * 32, y: 136 * 32 }, { x: 330 * 32, y: 90 * 32 }],
    zoneAt: (x) => ZONES[x > 300 * 32 ? 1 : 0],
    whereIs: (x) => ({ zone: ZONES[x > 300 * 32 ? 1 : 0], street }),
  };
  const paths = {
    snap: (x, y) => ({ x: Math.floor(x / 32) * 32 + 16, y: Math.floor(y / 32) * 32 + 16 }),
    ask: (from, dest, driving) => {
      let n = 0;
      const q = { route: null, from, dest, driving, runs: [], run(nodes) { q.runs.push(nodes); if (++n < 2) return false; q.route = { points: [{ x: from.x, y: from.y, s: 0 }, { x: dest.x, y: dest.y, s: 2240 }], length: 2240 }; return true; } };
      asked.push(q);
      return q;
    },
  };
  const guide = {
    to, route: null, at: 0,
    set(p) { said.push(["set", p]); guide.to = p; },
    drop() { said.push(["drop"]); guide.to = null; },
  };
  const map = createCityMap({ sites: SITES, signs: SIGNS, zones: ZONES, places, paths, guide, cols: COLS, rows: ROWS, lang });
  const picture = { picture: true };
  map.picture = picture;
  let ctx;
  const draw = (px = 1) => { ctx = fakeCtx(); map.dirty = true; map.draw(ctx, w, h, px); return ctx; };
  const texts = () => ctx.texts.map((t) => t.s);
  const text = (s) => ctx.texts.find((t) => t.s === s);
  // the view as the picture was last drawn: units a cell and the cell in the middle
  const view = () => { const [, x, y, pw] = ctx.images.find((a) => a[0] === picture), k = pw / COLS; return { k, cx: (w / 2 - x) / k, cy: (h / 2 - y) / k, left: x, top: y }; };
  const screen = (c, r) => { const v = view(); return [w / 2 + (c - v.cx) * v.k, h / 2 + (r - v.cy) * v.k]; };
  const tap = (x, y) => { map.down(x, y, 1); map.up(1); draw(); };
  const solve = () => { for (let i = 0; i < 12; i++) map.update(16, null); draw(); };
  const signsAt = (kind) => ctx.images.filter((a) => a[0] === SIGNS.get(kind) && a[2] > 50);
  map.open(me, missions, keys);
  draw();
  return { map, draw, view, screen, tap, solve, text, texts, signsAt, asked, said, guide, get ctx() { return ctx; } };
}
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("it opens on him, at 3 units a cell", () => {
  const s = setup(), v = s.view();
  assert.equal(s.map.on, true);
  near(v.k, 3); near(v.cx, 200); near(v.cy, 136);
});

test("from the whole city to 9 units a cell, and never past the city's edge", () => {
  const s = setup();
  for (let i = 0; i < 40; i++) s.map.wheel(-100, 400, 180);
  s.draw(); near(s.view().k, 9);
  for (let i = 0; i < 40; i++) s.map.wheel(100, 400, 180);
  s.draw(); near(s.view().k, Math.min(W / COLS, H / ROWS)); near(s.view().cx, 200); near(s.view().cy, 136);
  for (let i = 0; i < 40; i++) s.map.wheel(-100, 400, 180);
  s.draw();
  for (let i = 0; i < 12; i++) { s.map.down(300, 150, 1); s.map.move(700, 340, 1); s.map.up(1); }
  s.draw(); near(s.view().left, 0); near(s.view().top, 0);
  for (let i = 0; i < 20; i++) { s.map.down(700, 340, 1); s.map.move(250, 100, 1); s.map.up(1); }
  s.draw();
  near(s.view().left + COLS * 9, W); near(s.view().top + ROWS * 9, H);
});

test("two fingers bring it nearer about the point between them; the wheel about the mouse; + and − about the middle", () => {
  const s = setup();
  const under = (x, y) => { const v = s.view(); return [v.cx + (x - W / 2) / v.k, v.cy + (y - H / 2) / v.k]; };
  let was = under(450, 200);
  s.map.down(400, 200, 1); s.map.down(500, 200, 2);
  s.map.move(350, 200, 1); s.map.move(550, 200, 2);
  s.map.up(1); s.map.up(2); s.draw();
  near(s.view().k, 6); near(under(450, 200)[0], was[0]); near(under(450, 200)[1], was[1]);
  assert.equal(s.asked.length, 1, "a pinch chooses nothing: only the mission's way was asked");
  was = under(600, 100);
  s.map.wheel(-100, 600, 100); s.draw();
  assert.ok(s.view().k > 6); near(under(600, 100)[0], was[0]); near(under(600, 100)[1], was[1]);
  for (const [sign, dir] of [["+", 1], ["−", -1]]) {
    const k = s.view().k, mid = under(400, 180);
    s.tap(s.text(sign).x, s.text(sign).y);
    assert.ok((s.view().k - k) * dir > 0, sign); near(under(400, 180)[0], mid[0]); near(under(400, 180)[1], mid[1]);
  }
});

test("held keys move it 300 units a second", () => {
  const s = setup();
  s.map.update(500, { dx: 1, dy: 0, strength: 1 }); s.draw();
  near(s.view().cx, 250); near(s.view().cy, 136);
});

test("a tap chooses, a drag does not", () => {
  const s = setup({ missions: [] });
  s.map.down(500, 200, 1); s.map.move(520, 200, 1); s.map.move(500, 200, 1); s.map.up(1); s.draw();
  assert.equal(s.asked.length, 0);
  assert.ok(!s.texts().includes("Llévame"));
  s.tap(...s.screen(210, 138)); // 6 units off the drugstore's sign
  assert.ok(s.texts().includes("Droguería") && s.texts().includes("Llévame"));
  s.tap(...s.screen(180, 160)); // nothing there: the point itself
  assert.deepEqual([s.asked.at(-1).dest.x, s.asked.at(-1).dest.y], [180 * 32 + 16, 160 * 32 + 16]);
  assert.ok(s.texts().includes("Centro"), "its neighbourhood, without a street");
});

test("a point is named by its street", () => {
  const s = setup({ missions: [], street: { es: "Calle 13 con Carrera 7", en: "Calle 13 and Carrera 7" } });
  s.tap(...s.screen(180, 160));
  assert.ok(s.texts().includes("Calle 13 con Carrera 7"));
});

test("the missions come first", () => {
  const s = setup({ missions: [mission(at(211, 136))] });
  s.tap(...s.screen(210, 136));
  s.tap(s.text("Llévame").x, s.text("Llévame").y);
  assert.equal(s.said[0][1].name.es, "El mandado");
});

test("the box below: name, neighbourhood and the metres once the way is known, asked a little each update", () => {
  const s = setup({ missions: [] });
  s.tap(...s.screen(210, 136));
  assert.ok(s.texts().includes("Centro · … a pie"));
  assert.equal(s.asked[0].runs.length, 0);
  s.map.update(16, null);
  assert.equal(s.asked[0].runs.length, 1);
  s.solve();
  assert.ok(s.texts().includes("Centro · 210 m a pie"), s.texts().join("|"));
  assert.ok(s.asked[0].runs.every((n) => n <= 2000));
  const car = setup({ missions: [], me: { ...ME, driving: true } });
  car.tap(...car.screen(210, 136)); car.solve();
  assert.ok(car.texts().includes("Centro · 210 m en carro"));
});

test("Llévame fixes it and closes; on the destination it says Quitar and drops it", () => {
  const s = setup({ missions: [] });
  s.tap(...s.screen(210, 136));
  s.tap(s.text("Llévame").x, s.text("Llévame").y);
  assert.equal(s.map.on, false);
  assert.deepEqual(s.said, [["set", { x: 210 * 32, y: 136 * 32, name: SITES[0].name, box: undefined, mission: false }]]);
  s.map.open(ME, [], false); s.draw();
  s.tap(...s.screen(210, 136));
  assert.ok(!s.texts().includes("Llévame"));
  s.tap(s.text("Quitar").x, s.text("Quitar").y);
  assert.deepEqual(s.said.at(-1), ["drop"]);
  const en = setup({ lang: "en", missions: [] });
  en.tap(...en.screen(210, 136));
  assert.ok(en.texts().includes("Take me there"));
  en.tap(en.text("Take me there").x, en.text("Take me there").y);
  en.map.open(ME, [], false); en.draw(); en.tap(...en.screen(210, 136));
  assert.ok(en.texts().includes("Remove"));
});

test("the mission's own mark is set as the mission's; one only offered, as a place", () => {
  for (const active of [true, false]) {
    const s = setup({ missions: [mission({ active })] });
    s.tap(s.text("El mandado").x, s.text("El mandado").y);
    s.tap(s.text("Llévame").x, s.text("Llévame").y);
    assert.equal(s.said[0][1].mission, active);
  }
  const s = setup({ missions: [mission({ active: true })], to: { x: 1, y: 2, mission: true } });
  s.tap(s.text("El mandado").x, s.text("El mandado").y);
  assert.ok(s.texts().includes("Quitar"));
});

test("one filter at a time: all of its places and no others; again, a bit of all", () => {
  const s = setup();
  const counts = () => [s.signsAt("tienda").length, s.signsAt("drogueria").length];
  assert.deepEqual(counts(), [2, 1], "gap 26: of two shops 18 units apart, one");
  s.tap(s.text("Tiendas").x, s.text("Tiendas").y);
  assert.deepEqual(counts(), [3, 0], "gap 18: all the shops");
  s.map.key(3); s.draw();
  assert.deepEqual(counts(), [0, 1]);
  s.map.key(3); s.draw();
  assert.deepEqual(counts(), [2, 1]);
});

test("names from 6 units a cell on", () => {
  const s = setup({ missions: [] });
  assert.ok(!s.texts().includes("Droguería"));
  s.map.wheel(-500, ...s.screen(210, 136)); s.draw();
  assert.ok(s.view().k >= 6 && s.texts().includes("Droguería"));
});

test("the neighbourhoods' names in gold capitals, where there is something built", () => {
  const s = setup({ missions: [] });
  for (let i = 0; i < 20; i++) s.map.wheel(100, 400, 180);
  s.draw();
  const inside = (name, c0, r0, c1, r1) => {
    const t = s.text(name), [x0, y0] = s.screen(c0, r0), [x1, y1] = s.screen(c1, r1);
    assert.ok(t.x >= x0 - 32 && t.x <= x1 + 32 && t.y >= y0 - 32 && t.y <= y1 + 32, `${name} at ${t.x},${t.y}`); // a step aside from the marks
  };
  inside("CENTRO", 200, 120, 250, 156); // among its places, not in the middle of nowhere
  inside("RESTREPO", 324, 84, 336, 96);
});

test("the missions' box: PRINCIPAL with its person and metres; SECUNDARIAS only if there is one", () => {
  const s = setup();
  assert.ok(s.texts().includes("PRINCIPAL") && !s.texts().includes("SECUNDARIAS"));
  assert.ok(s.texts().includes("Don Carlos · …"));
  s.solve();
  assert.ok(s.texts().includes("Don Carlos · 210 m"), s.texts().join("|"));
  const marks = s.ctx.fills.filter((f) => f === "#19b5ad").length;
  const two = setup({ missions: [mission(), mission({ id: "m2", main: false, name: { es: "Vender tinto", en: "Sell coffee" }, ...at(220, 140) })] });
  assert.ok(two.texts().includes("SECUNDARIAS") && two.texts().includes("Vender tinto"));
  assert.ok(two.ctx.fills.filter((f) => f === "#19b5ad").length >= marks + 2, "turquoise, on the map and in the box");
});

test("closing by the X, back or M changes no destination", () => {
  for (const close of [(s) => s.tap(s.text("×").x, s.text("×").y), (s) => s.map.key("back"), (s) => s.map.key("map"), (s) => s.map.close()]) {
    const s = setup();
    s.tap(...s.screen(210, 136));
    close(s);
    assert.equal(s.map.on, false);
    assert.deepEqual(s.said, []);
  }
});

test("act is the golden button", () => {
  const s = setup({ missions: [] });
  s.map.key("act");
  assert.equal(s.map.on, true);
  s.tap(...s.screen(210, 136));
  s.map.key("act");
  assert.equal(s.said[0][0], "set");
});

test("at 640 wide the filters are signs alone but for the one on, and every target is 44 css px", () => {
  const s = setup({ w: 640 });
  const names = () => ["Tiendas", "Comida", "Salud", "Transporte", "Parques", "Más"].filter((n) => s.texts().includes(n));
  assert.deepEqual(names(), []);
  s.map.key(4); s.draw();
  assert.deepEqual(names(), ["Transporte"]);
  const k = s.view().k, plus = s.text("+"), close = s.text("×");
  s.tap(plus.x - 21, plus.y - 21);
  assert.ok(s.view().k > k);
  const sign = s.ctx.images.find((a) => a[0] === SIGNS.get("tienda") && a[2] < 40);
  s.tap(sign[1] + sign[3] / 2, sign[2] + sign[4] / 2 + 21);
  assert.deepEqual(names(), ["Tiendas"]);
  s.tap(close.x + 21, close.y + 21);
  assert.equal(s.map.on, false);
});

test("with a keyboard each button shows its key", () => {
  const s = setup({ keys: true });
  s.tap(...s.screen(210, 136));
  for (const key of ["1", "6", "E", "Esc"]) assert.ok(s.texts().includes(key), key);
  const touch = setup();
  for (const key of ["1", "E", "Esc"]) assert.ok(!touch.texts().includes(key), key);
});

test("it paints only when dirty, opaque, and without its picture too", () => {
  const s = setup();
  const ctx = fakeCtx();
  s.map.draw(ctx, W, H, 1);
  assert.equal(ctx.fills.length + ctx.texts.length + ctx.images.length, 0);
  s.map.picture = null;
  assert.equal(s.map.dirty, true);
  assert.ok(s.draw().texts.length);
});

test("what is closed takes nothing", () => {
  const s = setup();
  s.map.close();
  assert.equal(s.map.down(1, 1, 1), false);
  assert.equal(s.map.wheel(-100, 1, 1), false);
  assert.equal(s.map.key(1), false);
});
