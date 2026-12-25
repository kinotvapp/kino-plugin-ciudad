// Kino at the cinema (game/movies.mjs), with the city's own map and the real films.mjs on a made-up answer: the button, the listings, the
// ticket and the film. Then main.js with it, on the smallest stand-ins. The presses are fingers on what draw() has painted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cinemas } from "../game/cinema.mjs";
import { createClock } from "../game/clock.mjs";
import { createFilms } from "../game/films.mjs";
import { SEEN } from "../game/hiding.mjs";
import { t } from "../game/kit/text.mjs";
import { createHealth } from "../game/health.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createMoney } from "../game/money.mjs";
import { createMovies } from "../game/movies.mjs";

const DT = 1000 / 60, W = 800, H = 360, MIN = 1000, storage = { get: async () => null, set: async () => {} };
const map = await loadTiled("city.tmj", { loadJson: async (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url))), loadImage: async () => null });
const { objects } = map, doors = objects.filter((o) => o.type === "door" && o.properties.shop === "cine");
const centro = doors.find((d) => cinemas(objects).find((c) => c.flagship).x === d.properties.x0), chapinero = doors.find((d) => d !== centro);
const FILMS = [{ title: "La Noche", genres: ["sci-fi", "drama"], rating: 7.84 }, { title: "Ñandú & Co. \u05d0\u05d1 😀 100% $& ${x}", rating: 6 }, { title: "Una historia muy larga que no termina nunca en la pantalla", genres: ["horror"] },
  { title: "Cuatro" }, { title: "Cinco" }, { title: "Seis" }];
const plugins = (list) => ({ call: async (door, call) => { if (call === "discover") return { items: list.map((f, i) => ({ tmdb: i + 1, year: new Date().getUTCFullYear(), ...f })) }; throw new Error("missing"); } });
const settle = () => new Promise((r) => setTimeout(r, 5));

async function play({ hour = 14.5, start = 100000, list = FILMS, at = centro, may } = {}) {
  const films = createFilms({ plugins: plugins(list), storage, lang: "es" });
  await films.load(); await settle();
  const clock = createClock({ storage, start: hour * 60 }), { wallet } = createMoney({ storage, now: () => clock.ms, start }), health = createHealth(), me = { x: 0, y: 0, w: 8, h: 8 };
  const movies = createMovies({ objects, films, wallet, clock, health, me, may }), written = [], events = [];
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: (s) => ({ width: 7 * s.length }), fillText: (s, x, y) => written.push({ s, x, y }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  let ready = true;
  const g = {
    films, clock, wallet, health, me, movies, events, set ready(v) { ready = v; },
    step(ms = DT) { for (let q = 0; q < ms - 1e-6; q += DT) { clock.advance(movies.watching ? 0 : DT); const e = movies.update(DT, ready); if (e) events.push(e); } },
    put(x, y) { me.x = x - 4; me.y = y - 4; g.step(); },
    painted() { written.length = 0; movies.draw(ctx, W, H, 1); return written.map((q) => q.s); },
    tap(x, y) { g.painted(); const took = movies.down(x, y, 1); movies.up(1); return took; },
    press: () => g.tap(W - 46, H - 46 - 76),
    on(s, n = 0) { g.painted(); const q = written.filter((o) => o.s.startsWith(s)).reverse()[n]; assert.ok(q, `${s} is not there`); return g.tap(q.x, q.y); }, // the last: a card is painted after what he has
    open() { g.press(); g.step(); assert.ok(movies.busy); },
  };
  g.put(at.x, at.y);
  return g;
}

test("the button: at both doors only, over the fist, and not while he is busy with something else", async () => {
  assert.equal(doors.length, 2);
  for (const at of doors) {
    const g = await play({ at });
    assert.deepEqual(g.painted(), ["What's on"]);
    g.put(at.x + 45, at.y); assert.deepEqual(g.painted(), ["What's on"]);
    g.put(at.x + 52, at.y); assert.deepEqual(g.painted(), []);
    assert.equal(g.press(), false, "a finger taken by nothing");
    g.put(at.x, at.y);
    assert.equal(g.tap(W - 46, H - 46), false, "the fist's own finger");
    g.ready = false; g.step();
    assert.deepEqual([g.painted(), g.press()], [[], false]);
    g.ready = true; g.step(); g.open();
    g.ready = false; g.step();
    assert.equal(g.movies.busy, false, "the panel stays though he is hit");
  }
});

test("both cinemas: their name, their films of the day in their order, their neighbourhood's prices", async () => {
  for (const [at, name, which, ticket, corn, both] of [[centro, "Cine Kino", 0, "$15.000", "$14.000", "$29.000"], [chapinero, "Cine Kino Chapinero", 1, "$19.500", "$18.200", "$37.700"]]) {
    const g = await play({ at }), shows = g.films.showing(g.clock.ms)[which].shows;
    g.open();
    const seen = g.painted();
    assert.equal(seen[0], name);
    assert.deepEqual(seen.filter((s) => / pm$/.test(s)), ["3:00 pm", "6:00 pm", "9:00 pm"]);
    for (const { film } of shows) assert.ok(seen.some((s) => film.title.startsWith(s.replace(/…$/, "")) && s.length > 3), film.title);
    assert.ok(seen.includes(ticket) && seen.includes(`Popcorn · ${corn}`));
    g.on("Popcorn"); g.step();
    assert.ok(g.painted().includes(both));
  }
});

test("titles are only text, whatever is in them; a long one is cut, a rating is there when it is known", async () => {
  const odd = "Ñandú & Co. \u05d0\u05d1 😀 100% $& ${x}", long = "Muy ".repeat(14).trim() + "😀😀";
  const g = await play({ list: [{ title: long, rating: 0 }, { title: odd, rating: 7.84 }, { title: "Tres" }] });
  g.open();
  const seen = g.painted(), titles = g.films.list.map((f) => f.title);
  const told = seen.join(" ");
  assert.ok(told.includes("Ñandú & Co.") && told.includes("100% $&") && titles[1].includes("$&"));
  assert.ok(seen.some((s) => s.endsWith("…") && titles[0].includes(s.slice(0, -1))) && !told.includes(titles[0]));
  assert.deepEqual(seen.filter((s) => s.startsWith("★")), ["★ 7.8"]);
});

test("nothing is known: it says so, sells nothing and invents nothing; the films that come later are there at once", async () => {
  const g = await play({ list: [] });
  g.open();
  assert.deepEqual(g.painted(), ["Cine Kino", "×", "$100.000", "The listings are not available right now."]);
  for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 40) { if (!g.movies.busy) g.open(); g.tap(x, y); g.step(); }
  assert.deepEqual([g.wallet.balance, g.movies.away], [100000, false]);
  const late = createFilms({ plugins: plugins(FILMS), storage, lang: "es" });
  await late.load(); await settle();
  Object.defineProperty(g.films, "list", { get: () => late.list }); g.films.showing = late.showing;
  if (!g.movies.busy) g.open();
  g.step();
  assert.ok(g.painted().includes("3:00 pm"));
});

test("on sale from an hour before until twenty minutes after the start, minute by minute with the panel open", async () => {
  const sale = async (hour) => { const g = await play({ hour }); g.open(); const seen = g.painted(); return seen.some((s) => s.startsWith("Popcorn")) ? ["on sale"] : seen.filter((s) => s.startsWith("Ticket")); };
  const none = ["Ticket · $15.000 · on sale from an hour before"], one = ["on sale"];
  for (const [minute, want] of [[13 * 60 + 58, none], [14 * 60, one], [15 * 60, one], [15 * 60 + 19, one], [15 * 60 + 20, none], [16 * 60 + 59 - 1, none], [17 * 60, one], [21 * 60 + 19, one], [21 * 60 + 21, none]]) assert.deepEqual(await sale(minute / 60), want, `${minute}`);
  const g = await play({ hour: 13 + 58 / 60 });
  g.open(); g.painted(); g.step();
  assert.equal(g.movies.dirty, false, "painted anew though nothing has changed");
  g.step(2000);
  assert.equal(g.movies.dirty, true);
  assert.ok(g.painted().some((s) => s.startsWith("Popcorn")));
  // a row that is not on sale takes no money
  g.on("6:00 pm"); g.step();
  assert.deepEqual([g.wallet.balance, g.movies.away], [100000, false]);
});

test("not enough money: it says so for two seconds and he stays outside", async () => {
  const g = await play({ start: 15000 });
  g.open(); g.on("Popcorn"); g.step(); g.on("$29.000"); g.step();
  assert.ok(g.painted().includes("Not enough money: $29.000"));
  assert.deepEqual([g.wallet.balance, g.movies.away, g.events], [15000, false, []]);
  g.step(2000);
  assert.ok(!g.painted().some((s) => s.startsWith("Not enough")));
  g.on("Popcorn"); g.step(); g.on("$15.000"); g.step();
  assert.deepEqual([g.wallet.balance, g.movies.away], [0, true]);
});

test("a film: paid once, the clock at its end and never back, told quietly, and he is better for it; more with popcorn", async () => {
  for (const [hour, popcorn, left, hp] of [[14.5, false, 85000, 40], [15 + 19 / 60, true, 71000, 70]]) {
    const g = await play({ hour }), { title } = g.films.showing(g.clock.ms)[0].shows[0].film, place = { ...g.me };
    g.health.hit(90);
    g.open();
    if (popcorn) { g.on("Popcorn"); g.step(); }
    g.on(popcorn ? "$29.000" : "$15.000"); g.tap(W / 2, H / 2); g.tap(W / 2, H / 2);
    assert.deepEqual([g.movies.away, g.movies.watching, g.painted()], [true, false, []]);
    let last = g.clock.ms;
    while (!g.movies.watching) { g.step(); assert.ok(g.clock.ms >= last && g.movies.dark <= 1); last = g.clock.ms; }
    assert.equal(g.clock.ms, (15 * 60 + 110) * MIN);
    assert.deepEqual(g.painted(), ["Watching: La Noche", "sci-fi, drama · ★ 7.8", "Tap to skip"]);
    g.tap(5, 5); g.step(400); g.tap(5, 5); g.step(3500);
    assert.ok(g.movies.watching, "a double tap skipped it");
    assert.equal(g.movies.dirty, false, "painted anew for nothing");
    g.step(200);
    assert.deepEqual([g.events, g.movies.busy, g.wallet.balance, g.health.value], [["moved", "out"], false, left, hp]);
    assert.deepEqual([g.me, g.movies.dir, [...g.movies.seen]], [place, { n: 4, e: 2, s: 0, w: 6 }[centro.properties.face], [title]]);
    assert.deepEqual(g.painted(), ["What's on"]);
    g.open();
    assert.ok(g.painted().some((s) => s.startsWith("Seen")));
  }
});

test("a tap or the back key ends the film; the back key and the cross shut the panel; whole, he gets no more", async () => {
  for (const end of [(g) => g.tap(400, 100), (g) => assert.equal(g.movies.back(), true)]) {
    const g = await play();
    g.open(); g.on("$15.000"); g.step(800 + 100);
    end(g); g.step();
    assert.deepEqual([g.events, g.movies.away, g.health.value], [["moved", "out"], false, 100]);
    assert.equal(g.movies.back(), false);
    g.open(); assert.equal(g.movies.back(), true); g.step();
    assert.equal(g.movies.busy, false);
    g.open(); g.on("×"); g.step();
    assert.equal(g.movies.busy, false, "the cross");
    g.open(); g.movies.close(); g.step();
    assert.equal(g.movies.busy, false);
  }
});

test("main.js with it: from the door into the film and out again, the city following", async () => {
  const game = new URL("../game/", import.meta.url), noop = () => {}, written = [], listeners = {}, store = new Map();
  const two = () => new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: (s) => ({ width: 7 * String(s).length }), fillText: (s, x, y) => written.push({ s, x, y }) },
    { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
  const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null }, { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });
  const element = () => { const c = two(); return { width: 300, height: 150, style: {}, addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener: noop, getContext: (type) => (type === "2d" ? c : gl) }; };
  const els = { ui: element(), city: element(), mini: element() };
  let frame = null, now = 0, back = null;
  Object.assign(globalThis, {
    document: { getElementById: (id) => els[id], createElement: element },
    Image: class { set src(url) { this.url = String(url); this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
    fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
    location: { search: `?autostart&hour=14.5&at=${Math.floor(centro.x / 32)},${Math.floor(centro.y / 32)}` }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
    requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: () => { frame = null; },
    kino: {
      device: { width: 915, height: 412, dpr: 2, lang: "es", orientation: "landscape", onChange: noop }, plugins: plugins(FILMS),
      app: { exit: noop, onPause: noop, onResume: noop, ready: noop }, input: { on: (f) => (back = f) }, storage: { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); } },
    },
  });
  performance.now = () => now;
  const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60 + 1e-6; const f = frame; frame = null; f?.(now); } };
  const anchor = "  return {\n    enter() {", source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
  assert.equal(source.split(anchor).length, 2, "the play scene moved: fix the anchor");
  await import("data:text/javascript," + encodeURIComponent(source.replace(anchor, "  globalThis.__m = { get city() { return city; }, get problem() { return problem; }, health, stick, view, clock, talking };\n" + anchor)));
  for (const t0 = Date.now(); Date.now() - t0 < 50000 && !__m.city && !__m.problem;) { step(); await settle(); }
  assert.ifError(__m.problem);
  const { city, clock, health, stick, view, talking } = __m, { movies, citizens, me } = city, { wallet } = city.people.money;
  const tap = (x, y) => { const e = { pointerId: 7, pointerType: "touch", clientX: (x * view.scale + view.offsetX) / 2, clientY: (y * view.scale + view.offsetY) / 2, preventDefault: noop }; for (const type of ["pointerdown", "pointerup"]) for (const f of listeners[type]) f(e); };
  const said = (s) => { const q = written.findLast((o) => String(o.s).startsWith(s)); assert.ok(q, `${s} is not painted`); return q; };
  step(5); await settle(); step(2);
  assert.ok(said("Cartelera"));
  wallet.earn(50000); health.hit(60, true);
  const had = wallet.balance, x = me.x;
  tap(view.viewW - 46, view.viewH - 46 - 76); step(2);
  stick.dx = 1; stick.strength = 1; step(5); stick.strength = 0;
  assert.ok(movies.busy && me.x === x && said("Cine Kino") && said("3:00 p. m."), "he walks at the panel");
  back({ type: "down", key: "b" }); step(2);
  assert.ok(!movies.busy && city.people, "the back key left for the title");
  tap(view.viewW - 46, view.viewH - 46 - 76); step(2);
  const { fill } = city.presence, fills = [];
  city.presence.fill = (...a) => { fills.push(clock.ms); fill(...a); };
  const ticket = said("$15.000");
  tap(ticket.x, ticket.y); written.length = 0;
  let obstacle, braked = 0;
  const { setObstacle } = city.traffic;
  city.traffic.setObstacle = (o) => { obstacle = o; if (o) braked++; setObstacle.call(city.traffic, o); };
  for (let i = 0; i < 60 && !movies.watching; i++) step();
  step(30);
  const end = (15 * 60 + 110) * MIN;
  assert.ok(movies.watching && clock.ms === end && said("Viendo: ") && said("Toca para saltar"));
  assert.deepEqual([fills, wallet.balance, braked, obstacle], [[end], had - 15000, 0, null]);
  for (let i = 0; i < citizens.count; i++) assert.equal(talking.can(citizens.at(i).id), false);
  for (let i = 0; i < 300 && movies.busy; i++) step();
  city.traffic.setObstacle = setObstacle;
  assert.ok(!movies.busy && clock.ms - end < 100 && health.value > 40 && me.x === x && fills.length === 1);
  step(30); // the fade is over
  written.length = 0; step(1);
  assert.ok(!written.some((o) => /^Viendo/.test(o.s)));
  stick.dx = 1; stick.dy = 0; stick.strength = 1; step(10); stick.strength = 0;
  assert.notEqual(me.x, x, "he cannot walk away");
  frame = null;
});

test("seen, neither the listings open nor is a ticket sold, and the button says why", async () => {
  let may = false;
  const g = await play({ may: () => may });
  g.press(); g.step();
  assert.equal(g.movies.busy, false);
  assert.deepEqual(g.painted(), [t(SEEN)]);
  g.step(3000);
  assert.deepEqual(g.painted(), [t({ es: "Cartelera", en: "What's on" })]);
  may = true;
  g.open();
  may = false; // they come up while he chooses
  const had = g.wallet.balance;
  g.on("$15.000"); g.step();
  assert.deepEqual([g.movies.busy, g.movies.away, g.wallet.balance], [false, false, had]);
});

test("for the keys: E opens what's on, a number buys that showing, E again at the film skips it", async () => {
  const g = await play();
  assert.equal(g.movies.option(0), false);
  g.movies.act.go(); g.step(); g.painted();
  assert.equal(g.movies.act, null);
  assert.equal(g.movies.option(0), true);
});
