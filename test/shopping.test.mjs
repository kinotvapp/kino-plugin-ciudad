// Kino buys, trains and reads (game/shopping.mjs), with the city's own map, prices, wallet and body. Then main.js with it, on the smallest
// stand-ins. The presses are fingers on what draw() has painted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClock } from "../game/clock.mjs";
import { createHealth } from "../game/health.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createMoney } from "../game/money.mjs";
import { createBody } from "../game/needs.mjs";
import { entrancesOf } from "../game/entrances.mjs";
import { createPlaces } from "../game/places.mjs";
import { PRICES, isOpen, pesos, priceOf } from "../game/prices.mjs";
import { bankRows, createShopping } from "../game/shopping.mjs";
import { CATALOG, createWardrobe } from "../game/wardrobe.mjs";
import { setRound } from "../game/fight-hud.mjs";
import { SEEN } from "../game/hiding.mjs";
import { t } from "../game/kit/text.mjs";
import { walkKindsOf } from "../tools/settle_people.mjs";

const DT = 1000 / 60, W = 800, H = 360, CSS = 360 / 412, HOUR = 60000, DAY = 24 * HOUR, storage = { get: async () => null, set: async () => {} };
const map = await loadTiled("city.tmj", { loadJson: async (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url))), loadImage: async () => null });
const { objects } = map, places = createPlaces(map, { kinds: walkKindsOf(map) }), all = places.workplaces(), of = (kind, sells) => all.find((w) => w.kind === kind && w.sells === sells);
const WEARS = ["camiseta", "pantalon", "tinte"]; // they open the colours (wardrobe.test.mjs): nothing is bought from the list
const SELL = ["tienda", "panaderia", "drogueria", "corrientazo", "market", "hospital", "health-post", "gasolinera", "stall"];
const inBarrio = (kind, name) => all.find((w) => w.kind === kind && w.door && places.zoneAt(w.x, w.y).name.es === name);
const priced = (seen) => seen.filter((s) => /^\$\d/.test(s)).length - 1; // the cards', not what he has in the head
const cost = (n) => pesos(n).replace(" ", ""), near = (a, b) => Math.abs(a - b) < 0.01;

function play({ hour = 12, start = 100000, at = inBarrio("tienda", "Centro"), stops = [], seller = true, list = places, may } = {}) {
  const clock = createClock({ storage, start: hour * 60 }), money = createMoney({ storage, now: () => clock.ms, start }), { wallet } = money, health = createHealth(), body = createBody({ storage, now: () => clock.ms }), me = { x: 0, y: 0, w: 8, h: 8 };
  const people = [], citizens = { get count() { return people.length; }, at: (i) => people[i] }, bought = [], written = [], events = [];
  const wardrobe = createWardrobe({ storage }), shop = createShopping({ objects, places: list, citizens, transit: { stops }, wallet, body, clock, health, me, wardrobe, tailor: { preview() {} }, may });
  shop.onBuy = (place, thing) => bought.push([place.key, thing]);
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: 7 * s.length }), fillText: (s, x, y) => written.push({ s, x, y }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  let ready = true;
  const g = {
    clock, money, wallet, health, body, me, shop, people, bought, events, set ready(v) { ready = v; },
    step(ms = DT) { for (let q = 0; q < ms - 1e-6; q += DT) { clock.advance(DT); const e = shop.update(DT, ready); if (e) events.push(e); } },
    put(x, y) { me.x = x - 4; me.y = y - 4; g.step(); },
    painted() { written.length = 0; shop.draw(ctx, W, H, CSS); return written.map((q) => q.s); },
    tap(x, y) { g.painted(); const took = shop.down(x, y, 1); shop.up(1); return took; },
    press: () => g.tap(W - 46, H - 46 - 76),
    on(s) { g.painted(); const q = written.find((o) => o.s === s) ?? written.find((o) => o.s.startsWith(s)); assert.ok(q, `${s} is not there`); const took = g.tap(q.x, q.y); g.step(); return took; },
    open() { g.press(); g.step(); assert.ok(shop.busy, "no panel"); return g.painted(); },
    go(w) { if (w.seller) { people.length = 0; if (seller) people.push({ ...w.seller, sink: 0, out: 0 }); } const p = w.kind === "gasolinera" ? objects.find((o) => o.type === "pump" && Math.hypot(o.x - w.x, o.y - w.y) < 400) : null; g.put(p ? p.x + 16 : (w.buyers?.[0] ?? w).x, p ? p.y + 48 : (w.buyers?.[0] ?? w).y); },
  };
  g.go(at);
  return g;
}

test("in reach: a door step, the buyers' cells, the pumps; not from further, not on a platform, not while he is busy", () => {
  const shop = inBarrio("tienda", "Centro"), g = play({ at: shop });
  assert.deepEqual(g.painted(), ["Corner shop"]);
  assert.equal(g.tap(W - 46, H - 46), false, "the fist's own finger");
  const alone = { ...places, workplaces: () => [shop] }, h = play({ at: shop, list: alone });
  h.put(shop.x + 47, shop.y); assert.deepEqual(h.painted(), ["Corner shop"]);
  h.put(shop.x + 49, shop.y); assert.deepEqual([h.painted(), h.press()], [[], false]);
  const stall = of("stall", "arepas"), s = play({ at: stall, list: { ...places, workplaces: () => [stall] } });
  for (const b of stall.buyers) { s.put(b.x + 14, b.y - 14); assert.deepEqual(s.painted(), ["Arepas"]); }
  s.put(stall.buyers[0].x, stall.buyers[0].y + 26); assert.deepEqual(s.painted(), []);
  const cart = all.find((w) => w.key === "stall 8184,3952"), c = play({ at: cart, list: { ...places, workplaces: () => [cart] } });
  for (const [dx, dy] of [[0, 32], [0, -32], [32, 0], [-32, 0]]) { c.put(8184 + dx, 3952 + dy); assert.deepEqual(c.painted(), ["Hot dogs"], `${dx},${dy}`); }
  assert.deepEqual(play({ at: of("gasolinera") }).painted(), ["Gas station"]);
  assert.deepEqual(play({ at: shop, stops: [{ wait: { x: shop.x - 16, y: shop.y - 16, w: 32, h: 32 } }] }).painted(), []);
  g.open();
  g.ready = false; g.step();
  assert.deepEqual([g.shop.busy, g.painted(), g.press()], [false, [], false]);
});

test("each place that sells is there with its things at the neighbourhood's prices, and nothing else is", () => {
  for (const kind of [...SELL, "gym", "library"]) assert.ok(all.some((w) => w.kind === kind), kind);
  const met = new Set();
  for (const w of all) {
    const g = play({ hour: 11.5, at: w, list: { ...places, workplaces: () => [w] } });
    if (w.kind === "gym" || w.kind === "library") { assert.equal(g.painted().length, 1); continue; }
    if (w.kind === "banco") { assert.deepEqual(g.painted(), ["$", "Banco Kino"]); continue; } // its own panel, below
    if (!SELL.includes(w.kind)) { assert.deepEqual(g.painted(), [], w.kind); continue; }
    const seen = g.open(), barrio = places.zoneAt(w.x, w.y).name.es, things = w.sells ? [w.sells] : Object.keys(PRICES[w.kind]).filter((k) => k !== "mercado");
    assert.equal(priced(seen), things.length);
    for (const thing of things) assert.ok(seen.includes(cost(priceOf(w.kind, thing, barrio))), `${w.key} ${thing}`);
    met.add(w.cart ? "cart" : w.sells ?? w.kind);
  }
  assert.deepEqual([...met].sort(), [...SELL.slice(0, -1), ...Object.keys(PRICES.stall).filter((k) => k !== "hot-dogs"), "cart"].sort()); // hot dogs are sold from the carts
  assert.ok(play({ at: inBarrio("corrientazo", "Centro") }).open().includes("$16.000") && play({ at: inBarrio("corrientazo", "Chapinero") }).open().includes("$20.800"));
  const cafe = { ...inBarrio("tienda", "Centro"), kind: "cafe" }; // the map has none yet
  assert.ok(play({ at: cafe, list: { ...places, workplaces: () => [cafe] } }).open().includes("Cake"));
});

test("what is food feeds him, the rest does not, and every purchase does something", () => {
  for (const w of [...SELL.slice(0, -1).map((k) => of(k)), ...Object.keys(PRICES.stall).map((s) => of("stall", s))]) {
    for (const thing of w.sells ? [w.sells] : Object.keys(PRICES[w.kind]).filter((k) => k !== "mercado" && !WEARS.includes(k))) {
      const g = play({ hour: 11.5, at: w, start: 1e6 }), eaten = [], { eat } = g.body;
      g.body.eat = (x) => { eaten.push(x); return eat(x); };
      g.health.hit(99); g.clock.advance(DAY); // when all of them are open
      g.step();
      const hungry = g.body.hunger, from = g.health.value;
      g.open(); g.on(cost(priceOf(w.kind, thing, places.zoneAt(w.x, w.y).name.es)));
      assert.deepEqual(g.bought, [[w.key, thing]]);
      const gift = thing === "flowers" || thing === "sweets", care = ["drogueria", "hospital", "health-post", "gasolinera"].includes(w.kind);
      assert.deepEqual(eaten, gift || care ? [] : [thing]);
      assert.equal(g.body.hunger < hungry, !gift && !care, thing);
      assert.equal(g.health.value - from >= (gift ? 0 : care ? 30 : 10) && (!gift || near(g.health.value, from)), true, thing);
      assert.equal(g.shop.gift, gift ? thing : null);
    }
  }
});

test("paid once a press, with thanks and how he is; a double tap buys once", () => {
  const g = play({ at: inBarrio("corrientazo", "Centro") });
  g.clock.advance(23 * HOUR + 30 * 1000); g.step(); // nothing since yesterday
  assert.ok(g.open().includes("Kino is hungry"));
  g.on("$16.000"); g.on("$16.000");
  assert.deepEqual([g.wallet.balance, g.bought.length, g.wallet.last.n], [84000, 1, -16000]);
  const seen = g.painted();
  assert.ok(seen.includes("Enjoy!") && seen.includes("Kino is full"), seen.join());
  g.step(2100);
  assert.ok(!g.painted().some((s) => s.startsWith("Hours")), "four hours to closing: they are not told");
  assert.equal((g.step(), g.shop.dirty), false, "painted anew for nothing");
  g.on("$7.000");
  assert.equal(g.wallet.balance, 77000);
  g.step(600); g.on("Soup"); assert.equal(g.wallet.balance, 70000, "the whole card is the button");
  g.clock.advance(3.5 * HOUR); g.step(2100);
  assert.ok(g.painted().includes("Hours: 11:00 am to 4:00 pm"), "within an hour of closing they are");
});

test("not enough: it says so for two seconds and nothing is bought", () => {
  const g = play({ at: inBarrio("corrientazo", "Centro"), start: 15999 });
  g.open(); g.on("$16.000");
  assert.ok(g.painted().includes("Not enough money: $16.000"));
  assert.deepEqual([g.wallet.balance, g.bought, g.body.hunger > 0], [15999, [], true]);
  g.step(2100);
  assert.ok(!g.painted().some((s) => s.startsWith("Not enough")));
});

test("care with a full battery is not sold; food is, as it is for his hunger", () => {
  const g = play({ at: inBarrio("drogueria", "Centro"), start: 1e6 }), price = cost(priceOf("drogueria", "remedio", "Centro"));
  g.open(); g.on(price);
  assert.ok(g.painted().includes("Kino does not need it: battery full") && g.painted().includes("Battery") && g.painted().includes("100 %"));
  assert.deepEqual([g.wallet.balance, g.bought], [1e6, []]);
  g.health.hit(50); g.step(600); g.on(price);
  assert.equal(g.bought.length, 1);
  const eats = play({ at: inBarrio("corrientazo", "Centro"), start: 1e6 });
  eats.open(); eats.on("$16.000");
  assert.equal(eats.bought.length, 1);
});

const closed = (seen) => seen.includes("Closed · opens at 6:00 am") && seen.includes("Hours: 6:00 am to 10:00 pm");

test("closed: the hours, and nothing is sold, minute by minute with the panel open; what never closes is not told", () => {
  const w = inBarrio("tienda", "Centro"), g = play({ at: w, hour: 5 + 58 / 60 });
  assert.ok(closed(g.open()));
  g.on("$3.500");
  assert.deepEqual([g.wallet.balance, g.bought], [100000, []]);
  g.step(); g.painted(); g.step(2100);
  assert.ok(g.shop.dirty && !closed(g.painted()));
  g.on("$3.500");
  assert.equal(g.bought.length, 1);
  const late = play({ at: w, hour: 21 + 59 / 60 });
  late.open(); late.step(1100);
  assert.ok(closed(late.painted()));
  assert.ok(!play({ at: of("hospital"), hour: 3 }).open().some((s) => s.startsWith("Hours") || s.startsWith("Open")));
});

test("a stall: nobody serves while nobody stands in the seller's cell", () => {
  const w = of("stall", "arepas"), g = play({ at: w, seller: false }), price = cost(priceOf("stall", "arepas", places.zoneAt(w.x, w.y).name.es));
  assert.ok(g.open().includes("Nobody is serving"));
  g.on(price);
  assert.equal(g.bought.length, 0);
  g.people.push({ ...w.seller, sink: 0, out: 0 }); g.step(2100);
  assert.ok(!g.painted().includes("Nobody is serving"));
  g.people[0].out = 5000; g.step();
  g.on(price);
  assert.equal(g.bought.length, 0, "sold by who lies unconscious");
  assert.ok(play({ at: w, hour: 22 }).open().includes("Closed · opens at 11:00 am"));
});

test("a gift: one in hand, not the same twice; whoever takes it frees the hand", () => {
  const flowers = of("stall", "flowers"), sweets = of("stall", "sweets"), g = play({ at: flowers }), price = (w) => cost(priceOf("stall", w.sells, places.zoneAt(w.x, w.y).name.es));
  g.open(); g.on(price(flowers));
  const left = g.wallet.balance;
  assert.ok(left < 100000 && g.shop.gift === "flowers");
  g.step(600); g.on(price(flowers));
  assert.deepEqual([g.wallet.balance, g.painted().includes("You already have it in hand"), g.painted().includes("to give away")], [left, true, true]);
  g.go(sweets); g.open(); g.step(600); g.on(price(sweets));
  assert.equal(g.shop.gift, "sweets");
  g.painted(); g.shop.gift = null; g.step();
  assert.ok(g.shop.dirty && g.shop.gift === null);
});

test("the gym once a day and the library in its hours: a short dark, half an hour later; a blow stops it", () => {
  const g = play({ at: of("gym"), hour: 10 });
  const train = () => { g.press(); const from = g.clock.ms; g.step(300); return g.clock.ms - from > 30000; };
  assert.deepEqual(g.painted(), ["Work out"]);
  g.press(); assert.ok(g.shop.busy); g.step(100); assert.ok(g.shop.dark > 0.3); g.ready = false; g.step();
  assert.deepEqual([g.shop.busy, g.shop.dark, g.body.strength], [false, 0, 1]);
  g.ready = true; g.step();
  assert.ok(train());
  assert.deepEqual([g.events, g.body.strength, g.shop.busy, g.shop.dark], [["moved"], 1.1, false, 0]);
  assert.equal(train(), false);
  assert.deepEqual(g.painted(), ["Already worked out today"]);
  g.clock.advance(DAY - 4 * HOUR); g.step(2100);
  assert.ok(train());
  assert.equal(g.events.length, 2);
  const l = play({ at: of("library"), hour: 7 });
  l.press(); l.step(300);
  assert.deepEqual([l.painted(), l.body.cheer], [["Closed · opens at 8:00 am"], null]);
  l.clock.advance(2 * HOUR); l.step(2100); l.press(); l.step(300);
  assert.deepEqual([l.events, l.body.cheer.key, l.wallet.balance], [["moved"], "library", 100000]);
});

// The city with the sites on it (entrances.mjs).
const entered = entrancesOf(map, walkKindsOf(map)), sited = createPlaces({ ...map, objects: entered.objects }, { kinds: walkKindsOf(map), entrances: entered.at });
const site = (kind) => sited.workplaces().find((w) => w.kind === kind);
const at = (kind, more) => play({ at: site(kind), list: { ...sited, workplaces: () => [site(kind)] }, ...more });

test("the D1: eight things, cheaper, from 7 to 21", () => {
  const g = at("super"), seen = g.open(), barrio = sited.zoneAt(site("super").x, site("super").y).name.es;
  assert.equal(priced(seen), 8);
  g.on(cost(priceOf("super", "gaseosa", barrio)));
  assert.deepEqual(g.bought, [[site("super").key, "gaseosa"]]);
  assert.ok(at("super", { hour: 6 }).open().some((s) => s.startsWith("Closed · opens at 7:00")));
});

test("the church: a rest of half an hour and 40 of battery, free, once a day, in its hours, kept across a reload", async () => {
  const early = at("iglesia", { hour: 12 });
  early.press(); early.step(1000);
  assert.deepEqual([early.events, early.body.rested], [[], false]);
  const g = at("iglesia", { hour: 19 });
  g.health.hit(60);
  const hp = g.health.value, from = g.clock.ms;
  assert.deepEqual(g.painted(), ["Rest"]);
  g.press(); g.step(600);
  assert.deepEqual([g.events, g.health.value - hp, g.wallet.balance, g.body.rested], [["moved"], 40, 100000, true]);
  assert.ok(g.clock.ms - from >= 30000);
  g.press(); g.step(600);
  assert.equal(g.events.length, 1);
  assert.ok(g.painted().includes("Already rested today"));
  const disk = {}, keep = { get: async (k) => disk[k] ?? null, set: async (k, v) => { disk[k] = v; } };
  const body = createBody({ storage: keep, now: () => 19 * HOUR });
  await body.load(); body.rest(); await body.save(true);
  const again = createBody({ storage: keep, now: () => 20 * HOUR }), next = createBody({ storage: keep, now: () => DAY + 19 * HOUR });
  await again.load(); await next.load();
  assert.deepEqual([again.rested, next.rested], [true, false]);
});

test("the bank's rows: whole thousands, and why a row cannot be done", () => {
  const amounts = (b, s) => bankRows(b, s).map((r) => r.amount);
  assert.deepEqual(amounts(25700, 0), [25000, 12000, 0, 0]);
  assert.deepEqual(amounts(1999, 3000), [1000, 0, 3000, 1000]);
  assert.deepEqual(bankRows(999, 0).map((r) => r.why.es), ["Menos de $ 1.000", "Menos de $ 1.000", "No tienes ahorros", "No tienes ahorros"]);
  assert.deepEqual(bankRows(5000, 5000, false).map((r) => r.amount), [0, 0, 0, 0]);
});

test("at the bank: a panel with the savings on top, which saves and takes out", async () => {
  const b = play({ at: inBarrio("banco", "Centro"), start: 25700 });
  assert.ok(b.open().includes("The bank is not answering"), "not before the saved money is read");
  await b.money.load();
  b.shop.back(); b.step();
  assert.ok(b.open().includes("Savings: $0"));
  b.step(600); b.on("$25.000");
  assert.deepEqual([b.wallet.balance, b.wallet.savings], [700, 25000]);
  assert.ok(b.painted().includes("Savings: $25.000"));
  b.step(2100); b.on("Save all");
  assert.ok(b.painted().includes("Under $ 1.000"), "the card that cannot be had says why");
  b.step(600); b.on("$12.000");
  assert.deepEqual([b.wallet.balance, b.wallet.savings], [12700, 13000]);
  assert.equal(b.shop.inside?.kind, "banco", "a bank is an inside as any shop");
  const night = play({ at: inBarrio("banco", "Centro"), hour: 17 });
  assert.ok(night.open().includes("Closed · opens at 8:00 am"));
});

test("the back key, the cross and leaving shut the panel, and so does walking away", () => {
  const g = play({ at: of("hospital") });
  g.open(); assert.equal(g.shop.back(), true); g.step(); assert.equal(g.shop.busy, false); assert.equal(g.shop.back(), false);
  g.open(); g.on("×"); assert.equal(g.shop.busy, false, "the cross");
  g.open(); g.shop.close(); g.step(); assert.equal(g.shop.busy, false);
  g.open(); g.put(0, 0); assert.equal(g.shop.busy, false);
});

test("main.js with it: at the panel he stands still, a lunch is paid and eaten and kept, and the gym moves the clock", async () => {
  const game = new URL("../game/", import.meta.url), noop = () => {}, written = [], listeners = {}, store = new Map(), settle = () => new Promise((r) => setTimeout(r, 5)), place = entrancesOf(map, walkKindsOf(map)).at.get(inBarrio("corrientazo", "Centro").key) ?? inBarrio("corrientazo", "Centro"), gym = of("gym"); // where the city has its door now
  const two = () => new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: (s) => ({ width: 7 * String(s).length }), fillText: (s, x, y) => written.push({ s, x, y }) },
    { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
  const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null }, { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });
  const element = () => { const c = two(); return { width: 300, height: 150, style: {}, addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener: noop, getContext: (type) => (type === "2d" ? c : gl) }; };
  const els = { ui: element(), city: element(), mini: element() };
  let frame = null, now = 0, back = null;
  store.set("ciudad.clock", JSON.stringify({ v: 1, ms: 12 * HOUR })); store.set("ciudad.body", JSON.stringify({ v: 1, h: 0.5, at: 11 * HOUR, gym: [], trained: null, studied: null }));
  Object.assign(globalThis, {
    document: { getElementById: (id) => els[id], createElement: element },
    Image: class { set src(url) { this.url = String(url); this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
    fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
    location: { search: `?autostart&at=${Math.floor(place.x / 32)},${Math.floor(place.y / 32)}` }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
    requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: () => { frame = null; },
    kino: {
      device: { width: 915, height: 412, dpr: 2, lang: "es", orientation: "landscape", onChange: noop },
      app: { exit: noop, onPause: noop, onResume: noop, ready: noop }, input: { on: (f) => (back = f) },
      storage: { get: async (k) => { if (k === "ciudad.clock") await settle(); return store.get(k) ?? null; }, set: async (k, v) => { store.set(k, v); } }, // the clock comes last
    },
  });
  performance.now = () => now;
  const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60 + 1e-6; const f = frame; frame = null; f?.(now); } };
  const anchor = "  return {\n    enter() {", source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
  assert.equal(source.split(anchor).length, 2, "the play scene moved: fix the anchor");
  await import("data:text/javascript," + encodeURIComponent(source.replace(anchor, "  globalThis.__s = { get city() { return city; }, get problem() { return problem; }, health, stick, view, clock };\n" + anchor)));
  for (const t0 = Date.now(); Date.now() - t0 < 50000 && !__s.city && !__s.problem;) { step(); await settle(); }
  assert.ifError(__s.problem);
  const { city, clock, stick, view } = __s, { shopping, body, me } = city, { wallet } = city.people.money;
  const tap = (x, y) => { const e = { pointerId: 7, pointerType: "touch", clientX: (x * view.scale + view.offsetX) / 2, clientY: (y * view.scale + view.offsetY) / 2, preventDefault: noop }; for (const type of ["pointerdown", "pointerup"]) for (const f of listeners[type]) f(e); };
  const said = (s) => { const q = written.findLast((o) => String(o.s).startsWith(s)); assert.ok(q, `${s} is not painted`); return q; }, button = () => { tap(view.viewW - 46, view.viewH - 46 - 76); step(2); };
  step(5); await settle(); step(2);
  assert.ok(body.hunger > 0.6 && body.hunger < 0.8, `${body.hunger}: read before the clock`);
  said("Corrientazo"); wallet.earn(50000);
  const had = wallet.balance, x = me.x, bought = [];
  shopping.onBuy = (p, thing) => bought.push(p.kind, thing);
  button();
  stick.dx = 1; stick.strength = 1; step(5); stick.strength = 0;
  assert.ok(shopping.busy && me.x === x && said("Comida"), "he walks at the panel");
  back({ type: "down", key: "b" }); step(2);
  assert.ok(!shopping.busy, "the back key"); button();
  const lunch = said("$16.000"); tap(lunch.x, lunch.y); step(2);
  assert.deepEqual([wallet.balance, bought, body.hunger < 0.01], [had - 16000, ["corrientazo", "almuerzo"], true]);
  said("¡Que aproveche!"); said("Kino está lleno");
  back({ type: "down", key: "b" }); step(2);
  me.x = gym.x - 4; me.y = gym.y - 4; step(3); said("Entrenar");
  const { fill } = city.presence, from = clock.ms; let fills = 0;
  city.presence.fill = (...a) => { fills++; fill(...a); };
  button(); step(30);
  assert.ok(clock.ms - from > 30000 && clock.ms - from < 31500 && fills === 1 && body.strength === 1.1, `${clock.ms - from} ${fills} ${body.strength}`);
  back({ type: "down", key: "b" }); step(60); await settle(); // to the title: all is kept
  assert.equal(JSON.parse(store.get("ciudad.body")).gym.length, 1);
  frame = null;
});

test("a shop with a door is an inside while its panel is open and it is; a stall, a cart, the pumps and the gym never", () => {
  const g = play();
  assert.equal(g.shop.inside, null);
  g.open();
  assert.equal(g.shop.inside?.kind, "tienda");
  g.shop.close();
  assert.equal(g.shop.inside, null);
  for (const at of [of("stall", "arepas"), all.find((w) => w.cart), of("gasolinera")]) {
    const s = play({ at, list: { ...places, workplaces: () => [at] } });
    s.open();
    assert.equal(s.shop.inside, null, at.key);
  }
  // closing time puts him out
  const late = play();
  late.open();
  for (let h = 0; h < 24 && late.shop.inside; h++) { late.clock.advance(HOUR); late.step(); }
  assert.deepEqual([late.shop.inside, late.shop.busy], [null, true]);
});

test("seen, he does not get into a shop with a door, and it says why; a stall serves him all the same", () => {
  const g = play({ may: () => false });
  g.press(); g.step();
  assert.deepEqual([g.shop.busy, g.shop.inside], [false, null]);
  assert.ok(g.painted().includes(t(SEEN)), g.painted().join());
  const stall = of("stall", "arepas"), s = play({ at: stall, list: { ...places, workplaces: () => [stall] }, may: () => false });
  s.open();
});

test("for the keys: E opens the shop, a number buys that row", () => {
  const g = play();
  g.painted();
  assert.equal(g.shop.option(0), false);
  g.shop.act.go(); g.step(); g.painted();
  assert.equal(g.shop.act, null);
  g.health.hit(50);
  assert.equal(g.shop.option(0), true);
  assert.equal(g.bought.length, 1);
});

test("for the keys: every row of the D1 and of Banco Kino by its digit, and Rest by E", async () => {
  const d1 = at("super");
  d1.shop.act.go(); d1.step(); d1.painted();
  for (let i = 0; i < 6; i++) { d1.step(600); d1.health.hit(12, true); d1.painted(); assert.equal(d1.shop.option(i), true); d1.step(); }
  assert.equal(d1.bought.length, 6);
  for (const i of [6, 7]) { // the two kinds of clothes: their colours
    d1.step(600); d1.painted(); d1.shop.option(i); d1.step();
    assert.ok(d1.painted().includes(t(i === 6 ? { es: "Camiseta", en: "T-shirt" } : { es: "Pantalón", en: "Trousers" })));
    assert.equal(d1.shop.back(), true);
  }

  const bank = at("banco", { hour: 10 });
  await bank.money.load();
  bank.shop.act.go(); bank.step(); bank.painted();
  const had = bank.wallet.balance;
  bank.shop.option(0); bank.step(600);
  assert.deepEqual([bank.wallet.balance < 1000, bank.wallet.savings + bank.wallet.balance], [true, had]);
  bank.painted(); bank.shop.option(3); // take out half
  assert.ok(bank.wallet.balance > 1000);

  const church = at("iglesia", { hour: 19 });
  church.shop.act.go(); church.step(600);
  assert.deepEqual(church.events, ["moved"]);
});

test("for the keys: a digit looks at a colour, E wears or buys it; the digits are written on a computer only", () => {
  const shop = all.find((w) => w.door && PRICES[w.kind]?.camiseta && isOpen(w.kind, w.sells, 12 * 60, 0)), g = play({ at: shop, list: { ...places, workplaces: () => [shop] } });
  g.open();
  g.shop.option(Object.keys(PRICES[shop.kind]).filter((k) => k !== "mercado").indexOf("camiseta")); g.step();
  const digits = () => g.painted().filter((s) => /^[1-9]$/.test(s)).length;
  assert.equal(digits(), 0, "a finger's screen");
  setRound(25);
  assert.equal(digits(), Math.min(9, CATALOG.top.length));
  setRound(30);
  const had = g.wallet.balance;
  g.step(600); g.shop.option(1); g.step(); g.painted();
  g.shop.act.go();
  assert.ok(g.wallet.balance < had);
});

test("eight things fit a narrow screen with cards a finger high; the seller's offer goes under the name; colours too dear are dimmed but open", () => {
  const boxes = [], written = [], w = site("super"), stall = of("stall", "arepas");
  const panel = (at, width, css, says) => {
    const clock = createClock({ storage, start: 12 * 60 }), { wallet } = createMoney({ storage, now: () => clock.ms, start: 20000 }), me = { x: 0, y: 0, w: 8, h: 8 };
    const shop = createShopping({ objects, places: { ...sited, workplaces: () => [at] }, citizens: { count: at.seller ? 1 : 0, at: () => ({ ...at.seller, id: 3, sink: 0, out: 0 }) }, transit: { stops: [] }, wallet, body: createBody({ storage, now: () => clock.ms }), clock, health: createHealth(), me, wardrobe: createWardrobe({ storage }), tailor: { preview() {} }, says });
    const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: 7 * s.length }), fillText: (s, x, y) => written.push({ s, x, y }), arcTo: (x1, y1, x2, y2) => boxes.push([x1, y1], [x2, y2]) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
    const b = at.buyers?.[0] ?? at;
    me.x = b.x - 4; me.y = b.y - 4; shop.update(DT, true); shop.act.go(); shop.update(DT, true);
    boxes.length = written.length = 0; shop.draw(ctx, width, H, css);
    return shop;
  };
  for (const [width, css] of [[640, 1], [480, CSS], [800, 1.2]]) {
    const shop = panel(w, width, css);
    for (const [x, y] of boxes) assert.ok(x >= 0 && x <= width && y >= 0 && y <= H, `a box at ${x},${y} of ${width}`);
    const prices = written.filter((o) => /^\$\d/.test(o.s)).slice(0, -1);
    assert.equal(prices.length, 8);
    const rows = [...new Set(prices.map((o) => o.y))];
    assert.ok(rows.length >= 2 && rows[1] - rows[0] >= 44 * css, `${width}: rows ${rows}`);
    shop.option(7); shop.update(DT, true); written.length = 0; shop.draw(boxesCtx(), width, H, css);
  }
  panel(stall, W, CSS, () => "Fancy one?");
  assert.ok(written.some((o) => o.s === "«Fancy one?»"));
});
const boxesCtx = () => new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: 7 * s.length }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
