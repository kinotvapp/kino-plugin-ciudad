import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createPlaces } from "../game/places.mjs";
import { AGAIN_MS, FADE_MS, SETTLE_MS, SHOW_MS, createStreetPill } from "../game/street-pill.mjs";

const DT = 20;
// A pill over a city that is told: where() gives [the streets, nearest first, the neighbourhood].
function pillOver(where, places = { whereIs: () => { const [streets, zone] = where(); return { zone: { name: { es: zone, en: zone } }, street: streets.length ? { es: streets.join(" con "), en: streets.join(" and ") } : null }; } }) {
  const pill = createStreetPill({ places });
  let painted = [], alpha = 0, plateAt = null, repaints = 0, right = 0;
  const ctx = new Proxy({ measureText: (s) => ({ width: 7 * s.length }), fillText: (s) => { painted.push(s); alpha = ctx.globalAlpha; }, moveTo: (x, y) => { plateAt = y; }, arcTo: (x) => { right = Math.max(right, x); } }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  return {
    pill, seen: [],
    /** Goes on for ms; draws only when dirty, as main.js does. What came to be on screen is added to `seen`. */
    run(ms, { x = 0, y = 0, dx = 0, dy = 0, free = true, viewW = 800 } = {}) {
      for (let t = 0; t < ms; t += DT) {
        pill.update(DT, x + dx * t / 1000, y + dy * t / 1000, free);
        if (!pill.dirty) continue;
        const was = painted.join("|");
        painted = []; repaints++;
        pill.draw(ctx, viewW);
        if (painted.length && painted.join("|") !== was) this.seen.push(painted.join("|"));
      }
      return this;
    },
    get text() { return painted.join("|"); }, get alpha() { return alpha; }, get top() { return plateAt; }, get right() { return right; }, get repaints() { return repaints; },
  };
}

test("a street counts after a while in it, shows with its neighbourhood, fades and is gone", () => {
  const v = pillOver(() => [["Carrera 15"], "Chapinero"]);
  assert.equal(v.run(SETTLE_MS - 100).text, "");
  assert.equal(v.run(400).text, "Carrera 15|Chapinero");
  assert.equal(v.alpha, 1);
  const n = v.repaints;
  v.run(SHOW_MS - 500);
  assert.deepEqual([v.text, v.repaints], ["Carrera 15|Chapinero", n], "painted once while nothing changes");
  v.run(400);
  assert.ok(v.alpha < 1 && v.text, "fading");
  assert.equal(v.run(FADE_MS).text, "");
  assert.ok(v.repaints - n <= 9);
  const m = v.repaints;
  assert.equal(v.run(60000).repaints, m, "and never again while he stays");
});

test("another street alone; the neighbourhood only when it is new", () => {
  let at = [["Calle 13"], "Centro"];
  const v = pillOver(() => at);
  v.run(5000);
  at = [["Carrera 11"], "Centro"]; v.run(5000);
  at = [["Carrera 11"], "Chapinero"]; v.run(5000);
  assert.deepEqual(v.seen, ["Calle 13|Centro", "Carrera 11", "Chapinero"], "the street was just told");
  v.run(AGAIN_MS);
  at = [["Calle 16"], "Restrepo"]; v.run(5000);
  assert.equal(v.seen.at(-1), "Calle 16|Restrepo");
});

test("corners: he stays on the street he came by, however near the other is, and a brush with another is nothing", () => {
  let at = [["Calle 13"], "Centro"];
  const v = pillOver(() => at);
  v.run(5000);
  for (let i = 0; i < 10; i++) {
    at = [["Carrera 11", "Calle 13"], "Centro"]; v.run(1500);
    at = [["Calle 13", "Carrera 11"], "Centro"]; v.run(1500);
    at = [["Carrera 11"], "Centro"]; v.run(SETTLE_MS - 200);
    at = [[], "Centro"]; v.run(1500);
  }
  assert.deepEqual(v.seen, ["Calle 13|Centro"]);
});

test("the same street not again within 20 s", () => {
  let at = [["Calle 13"], "Centro"];
  const v = pillOver(() => at);
  v.run(4000);
  at = [["Carrera 11"], "Centro"]; v.run(4000);
  at = [["Calle 13"], "Centro"]; v.run(4000);
  assert.deepEqual(v.seen, ["Calle 13|Centro", "Carrera 11"]);
  v.run(AGAIN_MS);
  assert.equal(v.seen.length, 2, "nor later, while he stays");
  at = [["Carrera 11"], "Centro"]; v.run(4000);
  assert.deepEqual(v.seen.slice(2), ["Carrera 11"]);
});

test("while something else needs the place it is gone at once, and what is new by then is told after", () => {
  let at = [["Calle 13"], "Centro"];
  const v = pillOver(() => at);
  v.run(1500);
  assert.equal(v.run(DT, { free: false }).text, "");
  at = [["Carrera 11"], "Centro"];
  assert.equal(v.run(5000, { free: false }).text, "");
  assert.equal(v.run(DT).text, "Carrera 11");
});

test("between the purse and the minimap a long name is cut; on a narrow view it goes whole under them", () => {
  const long = () => pillOver(() => [["Callejón de los Arrieros del barrio San Cristóbal"], "Centro"]);
  for (const viewW of [640, 800]) {
    const v = long().run(1500, { viewW });
    assert.equal(v.top, 6);
    assert.ok(v.right <= viewW - 156 && viewW - v.right >= 156, `${v.right} of ${viewW}`);
  }
  assert.match(long().run(1500, { viewW: 640 }).text, /^Callejón.*…\|Centro$/);
  const narrow = pillOver(() => [["Calle 13"], "Centro"]).run(1500, { viewW: 360 });
  assert.deepEqual([narrow.top, narrow.text], [69, "Calle 13|Centro"]);
});

test("in the city: along a kerb past every corner one street, walking and driving; round the corner the other", async () => {
  const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const places = createPlaces(map), streets = map.objects.filter((o) => o.layer === "streets" && o.w && o.h);
  // the numbered street that crosses most others, from end to end along its kerb
  const crossed = (s) => streets.filter((o) => o.h > o.w && o.x > s.x && o.x < s.x + s.w && o.y < s.y && o.y + o.h > s.y + s.h);
  const main = streets.filter((o) => /^Carrera \d+$/.test(o.name) && o.w > o.h).sort((a, b) => crossed(b).length - crossed(a).length)[0];
  const ends = crossed(main).sort((a, b) => a.x - b.x);
  assert.ok(ends.length >= 3, `${main.name} crosses ${ends.length}`);
  for (const speed of [60, 200]) {
    const v = pillOver(null, places), x = ends[0].x + ends[0].w + 80, y = main.y + main.h + 16, far = ends.at(-1).x + ends.at(-1).w + 80;
    v.run((far - x) / speed * 1000, { x, y, dx: speed });
    const names = v.seen.map((s) => s.split("|")[0]).filter((s) => !/^[^\d]+$/.test(s));
    assert.deepEqual(names, [main.name], `at ${speed}: ${v.seen}`);
    const side = ends.at(-1);
    v.run(6000, { x: side.x + side.w / 2, y: main.y + main.h + 16, dy: 60 });
    assert.equal(v.seen.at(-1).split("|")[0], side.name);
  }
});
