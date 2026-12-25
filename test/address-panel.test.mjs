import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createPlaces } from "../game/places.mjs";
import { FADE_MS, LEAVE, NEAR, REACH, createAddressPanel } from "../game/address-panel.mjs";
import { postFoot } from "../game/houses.mjs";

const DT = 20, W = 640, H = 360;
globalThis.kino = { device: { lang: "es" } };
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const places = createPlaces(map), posts = map.objects.filter((o) => o.type === "sign");
const post = (lines) => postFoot(posts.find((p) => p.properties.lines === lines));

// The panel over the city; its camera shows 400 x 225 world units round Kino. run() draws only when dirty, as main.js does.
function panelOver(city = places) {
  const panel = createAddressPanel({ map, places: city });
  let said = [], alpha = 0, box = null, repaints = 0;
  const corners = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: 7 * s.length }), fillText: (s) => { said.push(s); alpha = ctx.globalAlpha; }, moveTo: (x, y) => corners.push([x, y]), arcTo: (...a) => corners.push([a[0], a[1]]) }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  return {
    panel,
    run(ms, x, y, { free = true } = {}) {
      for (let t = 0; t < ms; t += DT) {
        panel.update(DT, x, y, free);
        panel.place(ctx, { x, y, w: 400, h: 225 }, W, H, x, y, 32);
        if (!panel.dirty) continue;
        said = []; corners.length = 0; repaints++;
        panel.draw(ctx);
        const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
        box = corners.length ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } : null;
      }
      return this;
    },
    get said() { return said; }, get alpha() { return alpha; }, get box() { return box; }, get repaints() { return repaints; },
  };
}

test("by a post: the streets in full, the neighbourhood and up to three places; it fades in and out and is painted once", () => {
  const p = post("AV CARACAS|CL 12"), foot = p.y;
  const v = panelOver().run(DT, p.x + NEAR, foot);
  assert.ok(v.panel.on && v.alpha < 1);
  v.run(FADE_MS, p.x + NEAR, foot);
  assert.equal(v.alpha, 1);
  assert.equal(v.said.slice(0, -4).join(" "), "Avenida Caracas con Calle 12");
  assert.equal(v.said.at(-4), "Centro");
  assert.equal(v.said.slice(-3).length, 3);
  for (const s of v.said.slice(-3)) assert.match(s, /^[→↘↓↙←↖↑↗] \S.*, \d*[05] m$/);
  assert.match(v.said.at(-3), /Estación /);
  const n = v.repaints;
  v.run(2000, p.x + NEAR, foot);
  assert.equal(v.repaints, n, "nothing moves, nothing painted");
  v.run(FADE_MS / 2, p.x + LEAVE + 1, foot);
  assert.ok(v.alpha < 1 && v.said.length, "fading");
  v.run(FADE_MS, p.x + LEAVE + 1, foot);
  assert.deepEqual([v.panel.on, v.said], [false, []]);
});

test("nothing far from every post, and coming back to one takes being near again", () => {
  const p = post("KR 12|AV 1 DE MAYO"), foot = p.y;
  const v = panelOver().run(1000, p.x + NEAR + 1, foot);
  assert.deepEqual([v.panel.on, v.repaints], [false, 0]);
  v.run(1000, p.x + NEAR, foot);
  assert.ok(v.panel.on);
  assert.ok(v.run(1000, p.x + LEAVE, foot).panel.on, "a step back keeps it");
});

test("while something else is on it is gone at once; the places are looked up once an approach", () => {
  let looks = 0;
  const p = post("KR 12|AV 1 DE MAYO"), foot = p.y;
  const v = panelOver({ ...places, near: (...a) => { looks++; return places.near(...a); } });
  v.run(1000, p.x, foot, { free: false });
  assert.deepEqual([v.panel.on, looks], [false, 0]);
  v.run(1000, p.x, foot);
  v.run(DT, p.x, foot, { free: false });
  assert.deepEqual([v.panel.on, v.said], [false, []]);
  v.run(1000, p.x, foot);
  assert.ok(v.panel.on);
  assert.equal(looks, 1);
});

test("every post says full names, only of what is within reach, clear of Kino, of the buttons and of the minimap's box", () => {
  const v = panelOver();
  for (const o of posts) {
    const p = postFoot(o), lines = o.properties.lines;
    v.run(DT, -1000, -1000, { free: false });
    for (const [dx, dy] of [[0, 20], [0, -12], [-30, 0], [30, 0]]) {
      const x = p.x + dx, y = p.y + dy;
      v.run(FADE_MS + DT, x, y);
      const said = v.said.join(" "), k = W / 400, kino = { x0: W / 2 - 16 * k, y0: H / 2 - 16 * k, x1: W / 2 + 16 * k, y1: H / 2 + 16 * k }, b = v.box;
      assert.ok(!/\b(KR|CL|AV|DG|TV)\b/.test(said), said);
      assert.ok(!(b.x0 < kino.x1 && kino.x0 < b.x1 && b.y0 < kino.y1 && kino.y0 < b.y1), `over Kino by ${lines} ${dx},${dy}`);
      assert.ok(b.x0 >= 0 && b.x1 <= W - 156 && b.y0 >= 60 && b.y1 <= H, `${lines} ${JSON.stringify(b)}`);
      for (const m of said.matchAll(/, (\d+) m/g)) assert.ok(Number(m[1]) <= Math.ceil(REACH * 3 / 32 / 5) * 5, said);
    }
  }
});

test("in English the same", async () => {
  globalThis.kino = { device: { lang: "en" } };
  try {
    const p = post("KR 12|AV 1 DE MAYO"), v = panelOver().run(1000, p.x, p.y);
    assert.equal(v.said.slice(0, -1).join(" "), "Carrera 12 and Avenida Primera de Mayo");
  } finally { globalThis.kino = { device: { lang: "es" } }; }
});
