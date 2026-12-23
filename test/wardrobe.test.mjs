// Kino's clothes (game/wardrobe.mjs) and buying them (game/shopping.mjs), on the city's own map. The presses are fingers on what draw() has painted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClock } from "../game/clock.mjs";
import { createHealth } from "../game/health.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createMoney } from "../game/money.mjs";
import { createBody } from "../game/needs.mjs";
import { createPlaces } from "../game/places.mjs";
import { pesos, priceOf } from "../game/prices.mjs";
import { createShopping } from "../game/shopping.mjs";
import { promptOf } from "../game/talk.mjs";
import { CATALOG, ORIGINALS, createWardrobe } from "../game/wardrobe.mjs";
import { walkKindsOf } from "../tools/settle_people.mjs";

const DT = 1000 / 60, storage = { get: async () => null, set: async () => {} }, KEY = "ciudad.wardrobe";
const map = await loadTiled("city.tmj", { loadJson: async (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url))), loadImage: async () => null });
const { objects } = map, places = createPlaces(map, { kinds: walkKindsOf(map) }), all = places.workplaces();
const market = all.find((w) => w.kind === "market"), drug = all.find((w) => w.kind === "drogueria" && places.zoneAt(w.x, w.y).name.es === "Centro"), stalls = objects.filter((o) => o.type === "crafts");
const cost = (n) => pesos(n).replace(" ", ""), price = (w, thing) => cost(priceOf(w.kind, thing, places.zoneAt(w.x, w.y).name.es));
const kept = (map = new Map()) => ({ map, get: async (k) => map.get(k) ?? null, set: async (k, v) => { map.set(k, v); } });
const NONE = { hair: null, top: null, legs: null }, rgb = (part, key) => CATALOG[part].find((c) => c.key === key).rgb;
const settle = () => new Promise((r) => setImmediate(r));

function play({ at = market, hour = 12, start = 100000, W = 640, H = 360, css = 360 / 412, seller = true, store = kept() } = {}) {
  const clock = createClock({ storage, start: hour * 60 }), { wallet } = createMoney({ storage, now: () => clock.ms, start }), health = createHealth(), body = createBody({ storage, now: () => clock.ms }), me = { x: 0, y: 0, w: 8, h: 8 };
  const people = [], citizens = { get count() { return people.length; }, at: (i) => people[i] }, bought = [], worn = [], shown = [], written = [], boxes = [];
  const wardrobe = createWardrobe({ storage: store, now: () => clock.ms, onChange: (look) => worn.push(look) });
  const shop = createShopping({ objects, places, citizens, transit: { stops: [] }, wallet, body, clock, health, me, wardrobe, tailor: { preview: (ctx, x, y, h, look) => shown.push({ x, y, h, look }) } });
  shop.onBuy = (place, thing) => bought.push([place.key, thing]);
  const ctx = new Proxy({ measureText: (s) => ({ width: 7 * s.length }), fillText: (s, x, y) => written.push({ s, x, y }), arcTo: (x1, y1, x2, y2) => boxes.push([x1, y1], [x2, y2]) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  const g = {
    clock, wallet, body, health, shop, wardrobe, bought, worn, shown, written, boxes, store, W, H,
    step(ms = DT) { for (let q = 0; q < ms - 1e-6; q += DT) { clock.advance(DT); shop.update(DT, true); } },
    painted() { written.length = boxes.length = 0; shop.draw(ctx, W, H, css); return written.map((q) => q.s); },
    tap(x, y) { g.painted(); const took = shop.down(x, y, 1); shop.up(1); g.step(); return took; },
    at(s) { g.painted(); const q = written.find((o) => o.s === s); assert.ok(q, `${s} is not there: ${written.map((o) => o.s).join(" | ")}`); return q; },
    on(s) { const q = g.at(s); return g.tap(q.x, q.y); },
    open() { g.tap(W - 46, H - 46 - 76); assert.ok(shop.busy, "no panel"); return g.painted(); },
    // the i-th swatch of the part on screen, found as the finger would: by where the preview and the grid are painted
    swatch(part, key) {
      g.painted();
      const i = CATALOG[part].findIndex((c) => c.key === key), cell = Math.max(44 * css, 50), w = Math.min(580, W - 16), column = Math.min(176, Math.floor(w * 0.32)), cols = Math.floor((w - column - 24) / cell);
      const row = Math.max(44 * css, 36), tall = Math.max(Math.ceil(CATALOG[part].length / cols) * cell, Math.min(column, H - 16 - 2 * row));
      const gx = (W - w) / 2 + column + 16, gy = (H - 2 * row - tall - 8) / 2 + row + 4 + (tall - Math.ceil(CATALOG[part].length / cols) * cell) / 2;
      return g.tap(gx + (i % cols + 0.5) * cell, gy + (Math.floor(i / cols) + 0.5) * cell);
    },
    go(x, y) { me.x = x - 4; me.y = y - 4; g.step(); },
  };
  if (at.seller && seller) people.push({ ...at.seller, sink: 0, out: 0 });
  g.go((at.buyers?.[0] ?? at).x, (at.buyers?.[0] ?? at).y + (at.type === "crafts" ? 24 : 0));
  return g;
}

test("the catalogue: the original first and free, one price for each part, its own keys and colours", () => {
  assert.deepEqual(Object.keys(CATALOG), ["top", "legs", "hair"]);
  assert.deepEqual(Object.values(CATALOG).map((l) => l.length), [11, 8, 8]);
  for (const [part, list] of Object.entries(CATALOG)) {
    assert.deepEqual([list[0].key, list[0].rgb, list[0].price], ["original", null, 0], part);
    assert.equal(new Set(list.map((c) => c.key)).size, list.length);
    for (const c of list.slice(1)) assert.ok(c.rgb.length === 3 && c.price === { top: 18000, legs: 45000, hair: 15000 }[part] && c.name.es && c.name.en, c.key);
  }
});

test("the market sells shirts and trousers beside its food, the drugstore dye; looking buys nothing", () => {
  const g = play(), seen = g.open();
  for (const s of ["Fruit", "Juice", "T-shirt", "Trousers", price(market, "camiseta"), price(market, "pantalon")]) assert.ok(seen.includes(s), `${s}: ${seen}`);
  assert.equal(seen.filter((s) => s === "Colours ›").length, 2);
  g.on("T-shirt");
  assert.ok(g.painted().includes("Wearing") && g.painted().includes("Grey (original)"));
  assert.deepEqual(g.shown.at(-1).look, NONE);
  g.swatch("top", "red");
  assert.ok(g.painted().includes("Red") && g.painted().includes(price(market, "camiseta")));
  assert.deepEqual([g.shown.at(-1).look, g.wardrobe.look(), g.wallet.balance, g.bought, g.worn], [{ ...NONE, top: rgb("top", "red") }, NONE, 100000, [], []]);
  const d = play({ at: drug }), list = d.open();
  assert.ok(list.includes("Hair dye") && !list.includes("T-shirt"));
  d.on("Hair dye"); d.swatch("hair", "blond"); d.painted();
  assert.deepEqual(d.shown.at(-1).look, { ...NONE, hair: rgb("hair", "blond") });
});

test("bought once: paid, put on at once, his for ever; a double tap pays once; what is his is free, the original too", async () => {
  const g = play();
  g.health.hit(50);
  const hp = g.health.value, hunger = g.body.hunger, cost_ = price(market, "camiseta"), paid = priceOf("market", "camiseta", places.zoneAt(market.x, market.y).name.es);
  g.open(); g.on("T-shirt"); g.swatch("top", "red");
  g.on(cost_); const at = g.at("Wearing"); g.tap(at.x, at.y);
  assert.deepEqual([g.wallet.balance, g.bought, g.wallet.last.n], [100000 - paid, [[market.key, "camiseta"]], -paid]);
  assert.deepEqual([g.worn, g.health.value >= hp && g.health.value - hp < 1, g.body.hunger >= hunger], [[{ ...NONE, top: rgb("top", "red") }], true, true]);
  assert.ok(g.painted().includes("Looks great on you!") && g.painted().includes("Wearing"));
  g.step(600); g.swatch("top", "original"); g.on("Wear");
  assert.deepEqual([g.wardrobe.look(), g.wallet.balance], [NONE, 100000 - paid]);
  g.step(600); g.swatch("top", "red"); g.on("Wear");
  assert.deepEqual([g.wardrobe.look().top, g.wallet.balance, g.bought.length], [rgb("top", "red"), 100000 - paid, 1]);
  await settle();
  assert.deepEqual(JSON.parse(g.store.map.get(KEY)), { v: 1, wearing: { top: "red", legs: "original", hair: "original" }, owned: { top: ["red"], legs: [], hair: [] } });
});

test("not enough: the same words as anything else, and nothing changes", () => {
  const g = play({ start: 1000 });
  g.open(); g.on("Trousers"); g.swatch("legs", "beige"); g.on(price(market, "pantalon"));
  assert.ok(g.painted().includes(`Not enough money: ${price(market, "pantalon")}`));
  assert.deepEqual([g.wallet.balance, g.bought, g.wardrobe.look(), g.wardrobe.owns("legs", "beige")], [1000, [], NONE, false]);
  g.step(2100);
  assert.ok(g.painted().includes("Beige"));
});

test("back goes one screen, the arrow too, the cross shuts it, and closing time sends him to the list", () => {
  const g = play();
  g.open(); g.on("T-shirt");
  assert.equal(g.shop.back(), true); g.step(); assert.ok(g.painted().includes("Juice") && g.shop.busy);
  assert.equal(g.shop.back(), true); g.step(); assert.equal(g.shop.busy, false);
  assert.equal(g.shop.back(), false);
  const row = 44 * 360 / 412, top = () => Math.min(...g.boxes.map((b) => b[1])) + row / 2;
  g.open(); g.on("T-shirt"); g.painted(); g.tap((g.W - 580) / 2 + 20, top()); assert.ok(g.painted().includes("Juice"), "the arrow");
  g.on("T-shirt"); g.painted(); g.tap((g.W + 580) / 2 - 20, top()); assert.equal(g.shop.busy, false, "the cross");
  g.open(); g.on("T-shirt"); g.shop.close(); g.step(); assert.equal(g.shop.busy, false);
  const late = play({ hour: 16 + 59 / 60 });
  late.open(); late.on("T-shirt"); late.step(1100);
  assert.ok(late.painted().some((s) => s.startsWith("Closed")) && !late.painted().includes("Wearing"));
});

test("a double tap on the row only opens the colours: the button is not there to be bought", () => {
  const g = play();
  g.open(); const q = g.at(price(market, "pantalon"));
  g.shop.down(q.x, q.y, 1); g.shop.down(q.x, q.y, 1); g.step();
  assert.deepEqual([g.wallet.balance, g.bought, g.shop.busy], [100000, [], true]);
});

test("the craft stalls of La Candelaria: shirts and trousers from 9 to 6, at their prices, with nobody to serve", () => {
  assert.equal(stalls.length, 6);
  for (const s of stalls) {
    const g = play({ at: s });
    assert.deepEqual(g.painted(), ["Crafts"], `${s.x},${s.y}`);
    const seen = g.open(), barrio = places.zoneAt(s.x, s.y).name.es;
    assert.equal(barrio, "La Candelaria");
    assert.ok(seen.includes(cost(priceOf("crafts", "camiseta", barrio))) && seen.includes(cost(priceOf("crafts", "pantalon", barrio))) && seen.includes("Hours: 9:00 am to 6:00 pm"), seen.join());
  }
  for (const hour of [8, 18]) assert.deepEqual(play({ at: stalls[0], hour }).open(), ["Crafts", "Closed · opens at 9:00 am", "Hours: 9:00 am to 6:00 pm"]);
  const g = play({ at: stalls[0] });
  g.open(); g.on("T-shirt"); g.swatch("top", "sky"); g.on(cost(priceOf("crafts", "camiseta", "La Candelaria")));
  assert.deepEqual([g.wallet.balance, g.bought[0][1]], [100000 - 20700, "camiseta"]);
});

test("the price goes with the neighbourhood, and the money he starts with buys a shirt almost anywhere", () => {
  assert.deepEqual(["Chicó", "Chapinero", "La Candelaria", "Centro", "Fontibón", "Restrepo", "San Cristóbal"].map((b) => priceOf("market", "camiseta", b)), [32400, 23400, 20700, 18000, 17100, 15300, 12600]);
  assert.equal(priceOf("drogueria", "tinte", "Centro"), 15000);
});

test("every screen fits, in both languages, with every colour a finger wide", () => {
  for (const [W, H, css] of [[640, 360, 360 / 412], [640, 360, 1], [916, 508, 1], [916, 508, 1.23], [916, 412, 1]]) {
    for (const [at, thing] of [[market, "T-shirt"], [market, "Trousers"], [drug, "Hair dye"]]) {
      const g = play({ at, W, H, css, start: 0 });
      g.open(); g.on(thing);
      const fits = () => {
        g.painted();
        for (const { s, x, y } of g.written) assert.ok(x >= 0 && x <= W && y >= 0 && y <= H, `${s} at ${x},${y} of ${W}x${H}`);
        for (const [x, y] of g.boxes) assert.ok(x >= 0 && x <= W && y >= 0 && y <= H, `a box at ${x},${y} of ${W}x${H}`);
        const p = g.shown.at(-1);
        assert.ok(p.h >= 100 && p.x >= 0 && p.y >= 0 && p.x + p.h <= W && p.y + p.h <= H, `Kino ${JSON.stringify(p)} of ${W}x${H}`);
      };
      fits();
      const part = { "T-shirt": "top", Trousers: "legs", "Hair dye": "hair" }[thing];
      g.swatch(part, CATALOG[part].at(-1).key);
      assert.ok(g.painted().includes(CATALOG[part].at(-1).name.en), "the last swatch");
      g.on(price(at, { top: "camiseta", legs: "pantalon", hair: "tinte" }[part]));
      fits();
    }
  }
});

test("kept: read before anything is written, broken or unknown things go back to the original", async () => {
  const run = async (value) => {
    const store = kept(new Map(value === undefined ? [] : [[KEY, value]])), looks = [], w = createWardrobe({ storage: store, onChange: (l) => looks.push(l) });
    await w.load();
    await w.save(true);
    return { w, store, looks };
  };
  for (const bad of ["{", "null", "7", '{"v":2,"wearing":{"top":"red"},"owned":{"top":["red"]}}', '{"v":1}', '{"v":1,"wearing":{"top":"red","legs":"gold","hat":"x"},"owned":{"top":"red","legs":["gold"],"hat":["x"]}}']) {
    const { w, store } = await run(bad);
    assert.deepEqual([w.look(), store.map.get(KEY)], [NONE, bad], bad);
  }
  const good = JSON.stringify({ v: 1, wearing: { top: "red", legs: "original", hair: "blond" }, owned: { top: ["red", "gold"], legs: ["beige"], hair: ["blond"] } });
  const { w, looks } = await run(good);
  assert.deepEqual([w.look(), looks.at(-1)], [{ top: rgb("top", "red"), legs: null, hair: rgb("hair", "blond") }, w.look()]);
  assert.ok(w.owns("legs", "beige") && !w.owns("top", "gold") && !w.wear("top", "blue") && !w.buy("top", "gold"));
  const down = { get: async () => { throw new Error("no"); }, set: async () => assert.fail("written without reading") };
  const u = createWardrobe({ storage: down });
  await u.load(); u.buy("top", "red"); await settle(); await u.save(true);
  // bought while it was still being read: it stands, and what was kept too
  let give;
  const slow = kept(), s = createWardrobe({ storage: { get: () => new Promise((r) => { give = r; }), set: slow.set } });
  const loading = s.load();
  s.buy("top", "blue");
  give(good); await loading; await s.save(true);
  assert.deepEqual([s.worn("top"), s.worn("hair"), JSON.parse(slow.map.get(KEY)).owned.top], ["blue", "blond", ["blue", "red"]]);
});

test("the people are told what he really wears", async () => {
  const who = { first: "Ana", last: "Ruiz", speech: { form: "usted" } }, system = (wears, lang) => promptOf({ who, turns: [], said: "", lang, wears }).system;
  assert.ok(system(undefined, "es").includes("de camiseta gris y tenis blancos") && system(undefined, "en").includes("in a grey T-shirt and white trainers"));
  const w = createWardrobe({ storage });
  w.buy("top", "orange"); w.buy("legs", "light-jean"); w.buy("hair", "red");
  assert.ok(system(w.said(), "es").includes("de camiseta naranja y tenis blancos") && system(w.said(), "en").includes("in an orange T-shirt and white trainers"));
  assert.deepEqual(w.said().legs, { es: "bluyines claros", en: "light jeans" });
  assert.equal(ORIGINALS.hair.es, "pelo oscuro");
});
