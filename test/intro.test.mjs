// The intro (game/index.html's script, run here on a stand-in page): what he says and its pictures, how it is left, the title; and
// main.js's title over it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { open, page, SOURCE, FOLDER } from "./intro-page.mjs";

const game = new URL("../game/", import.meta.url), noop = () => {};

// The same script with only his first picture named: a sentence with none keeps the one before.
const ONE = ["codigo", "maquina", "arriendo", "calle"].reduce((s, name) => {
  assert.equal(s.split(`, "${name}"],`).length, 2, name);
  return s.replace(`, "${name}"],`, "],");
}, SOURCE);

const ES = ["Hola, soy Kino.", "Ocho años escribiendo código.", "La IA me quitó el trabajo en once segundos.", "Debo tres meses de arriendo y tengo veinte mil pesos en el bolsillo.", "Pero esta ciudad es grande.\nAlgo sale."];
const EN = ["Hi, I'm Kino.", "Eight years writing code.", "The AI took my job in eleven seconds.", "I owe three months' rent and have twenty thousand pesos in my pocket.", "But this is a big city.\nSomething will turn up."];
const stays = (s) => 2200 + 45 * s.length;

test("the five sentences, each alone and for its length, in both languages; then black, then the title", async () => {
  for (const [lang, said, kino] of [["es", ES, true], ["en", EN, true], ["es-CO", ES, false], ["en-US", EN, false]]) {
    const p = await open({ lang, kino });
    p.draw();
    for (const s of said) {
      assert.equal(p.said, s);
      assert.equal(p.el("lines").children.length, 1);
      await p.wait(stays(s) - 1);
      assert.equal(p.said, s, "gone too soon");
      await p.wait(1);
    }
    assert.equal(p.state, "kino");
    assert.equal(p.el("veil").style.opacity, "1", "black comes over it");
    await p.wait(599);
    assert.equal(p.state, "kino");
    await p.wait(1);
    assert.deepEqual([p.state, p.intro.up, p.el("veil").style.opacity, p.store.get("ciudad.intro")], ["title", false, "0", FOLDER]);
    assert.ok(!p.intro.shown, "the picture and the title alone first");
    await p.wait(1999);
    assert.ok(!p.intro.shown);
    await p.wait(1);
    assert.ok(p.intro.shown);
    assert.equal(p.el("go").textContent, said === ES ? "SOBREVIVIR" : "SURVIVE");
    assert.equal(p.el("sound").attrs["aria-label"], said === ES ? "Sonido" : "Sound");
    assert.equal(p.el("skip").textContent, said === ES ? "Saltar ›" : "Skip ›");
    assert.equal(p.el("name").children[0].textContent, said === ES ? "BIENVENIDO A" : "WELCOME TO");
  }
});

test("a tap or a key: the next sentence; Saltar and Escape: to the title, the menu with it", async () => {
  const p = await open({ kino: false });
  p.draw();
  p.tap();
  assert.equal(p.said, ES[1]);
  await p.wait(100);
  p.keydown("a");
  assert.equal(p.said, ES[2]);
  await p.wait(stays(ES[2]) - 1); // the key's sentence has its whole time
  assert.equal(p.said, ES[2]);
  for (const key of ["Tab", "Shift", "F5"]) p.keydown(key);
  p.keydown("r", { ctrlKey: true });
  p.keydown("Enter", { target: p.el("skip") }); // its click says it
  assert.equal(p.said, ES[2]);
  p.skip();
  assert.equal(p.said, ES[4]);
  await p.wait(600);
  assert.equal(p.state, "title");
  await p.wait(1999);
  assert.ok(!p.intro.shown, "the title alone first");

  const esc = await open({ kino: false });
  esc.draw();
  esc.keydown("Escape");
  await esc.wait(600);
  assert.equal(esc.state, "title");

  const remote = await open({});
  remote.draw();
  remote.intro.key("ok");
  assert.equal(remote.said, ES[1]);
  remote.intro.key("b");
  await remote.wait(600);
  assert.equal(remote.state, "title");
  assert.deepEqual(remote.readies, [0], "Kino's own cover goes at once");

  const last = await open({});
  last.draw();
  for (let i = 0; i < 5; i++) last.tap(); // the last tap ends it
  await last.wait(600);
  assert.equal(last.state, "title");
});

test("Continuar: the next sentence, the last one's to the title; a key on it is its click; gone while only the city is awaited", async () => {
  for (const [lang, word] of [["es", "Continuar"], ["en", "Continue"]]) assert.equal((await open({ lang })).el("next").textContent, word);
  const p = await open({ kino: false });
  p.draw();
  for (const s of ES.slice(1)) { p.keydown("Enter", { target: p.el("next") }); p.next(); assert.equal(p.said, s); }
  assert.ok(!p.cover.hasAttribute("data-over"));
  p.next();
  assert.ok(p.cover.hasAttribute("data-over"));
  await p.wait(600);
  assert.equal(p.state, "title");

  const late = await open({}); // main.js not there yet
  for (let i = 0; i < 5; i++) late.next();
  assert.ok(late.cover.hasAttribute("data-over") && late.said === ES[4] && late.state === "kino", "the bar alone says what is awaited");
});

test("seen once, then straight to the title's picture, its buttons in less than a second or at the first tap", async () => {
  for (const kino of [true, false]) {
    const store = new Map(), first = await open({ kino, store });
    first.draw(); first.skip();
    await first.wait(600);
    const p = await open({ kino, store });
    assert.deepEqual([p.state, p.said], ["title", ""]);
    assert.deepEqual(p.fetched.map((f) => [f.url, f.priority]), [["intro/bogota.webp", "high"]]);
    await p.wait(699);
    assert.ok(!p.intro.shown);
    await p.wait(1);
    assert.ok(p.intro.shown);
    const touched = await open({ kino, store });
    touched.touch(); // before main.js is there
    assert.ok(touched.intro.shown);
    assert.ok(touched.intro.touched);
  }
});

test("a storage that is slow, refuses or has nothing: the presentation, within 400 ms in Kino", async () => {
  const slow = page({ get: () => new Promise(noop) });
  await slow.wait(399);
  assert.equal(slow.state, "wait");
  await slow.wait(1);
  assert.deepEqual([slow.state, slow.said], ["kino", ES[0]]);
  for (const get of [async () => { throw new Error("no"); }, () => { throw new Error("no"); }, async () => null, async () => ""]) assert.equal((await open({ get })).state, "kino");
  const blocked = await open({ kino: false, store: { get: () => { throw new Error("SecurityError"); }, set() { throw new Error("full"); } } });
  assert.equal(blocked.state, "kino");
  blocked.draw(); blocked.skip();
  await blocked.wait(600);
  assert.equal(blocked.state, "title");
});

test("in a browser, seen before: heard again only if the game has to be downloaded; in Kino only the first time", async () => {
  const seen = () => new Map([["ciudad.intro", FOLDER]]);
  const hit = await open({ kino: false, store: seen() });
  assert.equal(hit.state, "title");
  assert.deepEqual(hit.probes, [["sprites/people.webp", { cache: "only-if-cached", mode: "same-origin" }]]);
  const miss = await open({ kino: false, store: seen(), cache: "miss" });
  assert.deepEqual([miss.state, miss.said], ["kino", ES[0]]);
  miss.skip(); miss.draw(1);
  await miss.wait(600);
  assert.equal(miss.state, "title");
  assert.equal((await open({ kino: false })).state, "kino", "never seen");
  assert.equal((await open({ kino: false, cache: "miss" })).probes.length, 0, "never seen: nothing to ask");

  const same = await open({ kino: false, store: seen(), cache: "unknown" }), older = await open({ kino: false, store: new Map([["ciudad.intro", "https://game.test/v0/"]]), cache: "unknown" });
  assert.deepEqual([same.state, older.state, same.probes.length + older.probes.length], ["title", "kino", 0]);

  const slow = await open({ kino: false, store: seen(), cache: "slow" });
  await slow.wait(149);
  assert.equal(slow.state, "wait");
  await slow.wait(1);
  assert.equal(slow.state, "title");

  const kino = await open({ store: seen(), cache: "miss" });
  assert.deepEqual([kino.state, kino.probes.length], ["title", 0]);
});

test("a city that is ready cuts nothing and enters nowhere: only a press on the button does, once it has been in 400 ms", async () => {
  const p = await open({});
  let walked = 0;
  p.intro.wire({ walk: () => walked++, sound() {}, buzz: null, saved: "" });
  p.draw(1); // the city is ready before the second sentence
  for (const s of ES) {
    assert.equal(p.said, s);
    p.el("go").click();
    await p.wait(stays(s) - 1);
    assert.equal(p.said, s, "cut short");
    p.draw(1);
    await p.wait(1);
  }
  await p.wait(600);
  assert.equal(p.state, "title");
  p.intro.key("ok"); p.el("go").click(); // the button is not there yet
  await p.wait(2000);
  p.el("go").click();
  await p.wait(399);
  p.intro.key("ok");
  assert.equal(walked, 0);
  await p.wait(60000);
  assert.equal(walked, 0, "it entered by itself");
  p.el("go").click();
  assert.equal(walked, 1);

  const tapped = await open({});
  let n = 0;
  tapped.intro.wire({ walk: () => n++, sound() {}, buzz: null, saved: "" });
  tapped.draw(1);
  for (let i = 0; i < 4; i++) tapped.tap();
  assert.equal(tapped.said, ES[4], "a tap is the next sentence");
  tapped.tap(); // the one that ends the last sentence
  tapped.el("go").click();
  tapped.skip();
  await tapped.wait(600);
  tapped.intro.reveal(); // a tap brings the button early, and is not a press of it
  tapped.el("go").click();
  assert.deepEqual([tapped.state, n], ["title", 0]);
});

test("main.js late: the last sentence stays with the bar till it comes; early: nothing changes", async () => {
  const late = await open({});
  await late.wait(120000);
  assert.deepEqual([late.state, late.said, late.el("veil").style.opacity], ["kino", ES[4], undefined]);
  late.draw();
  await late.wait(600);
  assert.equal(late.state, "title");

  const skipped = await open({});
  skipped.skip();
  await skipped.wait(5000);
  assert.deepEqual([skipped.state, skipped.said], ["kino", ES[4]]);
  skipped.draw();
  await skipped.wait(150); // asked for long ago: it does not take the whole fade
  assert.equal(skipped.state, "title");

  const early = await open({});
  early.draw(0.25);
  assert.equal(early.cover.style["--done"], 0.25);
  await early.wait(stays(ES[0]) - 1);
  assert.equal(early.said, ES[0]);
  early.draw(1);
  assert.equal(early.cover.attrs["data-built"], "", "the city is made: no bar saying it is being");
  early.draw(0.75, "no city");
  assert.deepEqual([early.cover.style["--done"], early.cover.attrs["data-failed"], early.state], [0.75, "no city", "kino"]);
});

test("a preview has none of it", async () => {
  for (const search of ["?autostart", "?at=3,4", "?hud", "?t=5", "?light=20&x=1", "?x=1&hour=21", "?day=3", "?police=2", "?drive=taxi"]) {
    const p = await open({ search });
    assert.deepEqual([p.state, p.fetched.length, p.readies.length, p.enter.attrs["data-on"]], [undefined, 0, 0, undefined], search);
    p.draw();
    assert.equal(p.cover.parent, null, "the plain cover goes with the first picture");
  }
  assert.equal((await open({ search: "?fbclid=abc&utm_source=x" })).state, "kino", "a link with its own query is not a preview");
});

test("a sentence with no picture keeps the one before", async () => {
  const p = await open({ source: ONE, kino: false });
  assert.deepEqual(p.fetched.map((f) => [f.url, f.priority]), [["intro/kino.webp", "high"]]);
  await p.wait(1000);
  assert.equal(p.fetched.length, 1, "nothing before main.js's own files");
  p.draw();
  for (let i = 0; i < 4; i++) p.tap();
  assert.deepEqual(p.shown, ["intro/kino.webp"]);
  assert.deepEqual(p.fetched.map((f) => [f.url, f.priority]), [["intro/kino.webp", "high"], ["intro/bogota.webp", "low"]]);
});

test("a picture a sentence: one after another behind the first, a fade from one to the next, none kept", async () => {
  const p = await open({ load: false });
  const came = async (i) => { p.fetched[i].el.onload(); await p.wait(0); };
  p.draw();
  assert.deepEqual([p.fetched.length, p.shown], [1, []], "the blue till it is there");
  await came(0);
  assert.deepEqual(p.shown, ["intro/kino.webp"]);
  assert.deepEqual([p.fetched[1].url, p.fetched[1].priority, p.fetched.length], ["intro/codigo.webp", "low", 2]);
  p.tap();
  assert.deepEqual(p.shown, ["intro/kino.webp"], "not come: the one before stays");
  await came(1);
  assert.deepEqual(p.shown, ["intro/codigo.webp"]);
  assert.equal(p.el("slides").children.length, 2, "over the one that goes");
  await p.wait(500);
  assert.equal(p.el("slides").children.length, 1);
  p.tap();
  p.fetched[2].el.onerror(); // one that never comes
  p.tap(); // the next is asked for all the same
  await came(3);
  assert.deepEqual([p.said, p.shown], [ES[3], ["intro/arriendo.webp"]]);
  await came(4);
  assert.deepEqual(p.fetched.map((f) => f.url.slice(6, -5)), ["kino", "codigo", "maquina", "arriendo", "calle", "bogota"]);
  assert.ok(p.fetched.slice(1).every((f) => f.priority === "low"));
  p.skip();
  await p.wait(600);
  assert.equal(p.el("slides"), null);
  const town = p.el("town-pic");
  p.intro.leave();
  assert.deepEqual([p.cover.parent, p.enter.parent, town.url], [null, null, undefined], "nothing of it stays");
  p.intro.enter(); // back from the city
  assert.deepEqual([p.cover.parent !== null, p.enter.parent !== null, town.url, p.state, p.intro.shown], [true, true, "intro/bogota.webp", "title", false]);
  await p.wait(250);
  assert.ok(p.intro.shown);
});

test("less motion: no fades", async () => {
  for (const kino of [true, false]) {
    const p = await open({ kino, still: true });
    p.draw(); p.skip();
    await p.wait(0);
    assert.equal(p.state, "title");
    await p.wait(2001);
    assert.ok(p.intro.shown);
    assert.match(p.el("veil").style.transition, / 0ms/);
  }
});

// ---- main.js, on stand-ins (as loading.test.mjs's), with the intro above as index.html leaves it
const ctx2d = () => new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 10 }) },
  { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
const gl = new Proxy({ getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null }, { get: (o, k) => (k in o ? o[k] : k === k.toUpperCase?.() ? 1 : () => ({})) });

let booted = 0;
async function boot({ browser = false, motor = false, lang = "es" }) {
  const keys = {}, on = {}, vibrated = [], exits = [], intro = await open({ kino: !browser, lang });
  const element = () => { const two = ctx2d(); return { width: 300, height: 150, style: {}, addEventListener: noop, removeEventListener: noop, getContext: (type) => (type === "2d" ? two : gl) }; };
  const els = { ui: element(), city: element(), mini: element(), cover: intro.cover }, hear = (type, f) => (on[type] ??= []).push(f);
  let frame = null, now = 0;
  Object.assign(globalThis, {
    document: { getElementById: (id) => els[id], createElement: element, body: null, documentElement: {}, visibilityState: "visible", addEventListener: hear },
    Image: class { set src(url) { this.url = String(url); this.width = this.height = 64; queueMicrotask(() => this.onload()); } },
    fetch: async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(String(url).replace(/^.*?assets\//, "assets/"), game))) }),
    location: { search: "" }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
    requestAnimationFrame: (f) => { frame = f; return 1; }, cancelAnimationFrame: noop,
    intro: intro.intro,
  });
  const vibrate = async (p) => { vibrated.push(p); };
  if (browser) {
    delete globalThis.kino;
    globalThis.window = { document, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2, navigator: { language: lang, maxTouchPoints: 0 }, matchMedia: () => ({ matches: false }), addEventListener: hear,
      localStorage: { getItem: () => null, setItem: noop } };
  } else {
    globalThis.kino = { device: { width: 915, height: 412, dpr: 2, lang, orientation: "landscape", onChange: noop }, app: { exit: () => exits.push(1), onPause: noop, onResume: noop, ready: noop },
      input: { on: (f) => { keys.input = f; } }, storage: { get: async () => null, set: async () => {} }, ...(motor && { haptics: { available: { device: true }, vibrate } }) };
  }
  const source = readFileSync(new URL("main.js", game), "utf8").replaceAll('from "./', `from "${game.href}`);
  await import("data:text/javascript," + encodeURIComponent(`${source}\n// ${booted++}`));
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { const f = frame; frame = null; f?.(now += 17); await intro.wait(17); } };
  const press = (key) => (browser ? on.keydown.forEach((f) => f({ code: { ok: "Enter", b: "Escape", right: "ArrowRight" }[key], preventDefault: noop })) : keys.input({ type: "down", key }));
  return { intro, step, press, vibrated, exits };
}

test("the title's buttons: with and without a motor, in Kino and in a browser; the remote presses them; gone in the city and back after it", async () => {
  for (const o of [{ motor: true }, {}, { browser: true }, { lang: "en" }]) {
    const { intro, step, press, exits } = await boot(o), what = JSON.stringify(o);
    await step(2);
    press("ok"); // a key while he speaks: the next sentence, not a button under it
    if (o.browser) intro.keydown("Enter");
    assert.equal(intro.said, (o.lang === "en" ? EN : ES)[1], what);
    intro.skip();
    await intro.wait(600);
    await step(2);
    assert.ok(!intro.intro.shown, what);
    press("ok"); // the first one only brings them
    await step(2);
    assert.ok(intro.intro.shown && intro.enter.parent, `${what}: it entered`);
    assert.equal(intro.el("saved").textContent !== "", !!o.browser, what);
    assert.equal(!!intro.el("buzz"), !!o.motor, what);
    assert.equal(intro.el("sound").attrs["aria-pressed"], "true", what);
    press("right"); press("ok");
    await step(2);
    assert.equal(intro.el("sound").attrs["aria-pressed"], "false", `${what}: sound`);
    if (o.motor) {
      press("right"); press("ok");
      await step(2);
      assert.equal(intro.el("buzz").attrs["aria-pressed"], "false");
      press("right"); // round to the one that enters
      press("b");
      assert.equal(exits.length, 1);
    } else if (!o.browser) press("right");
    else { press("b"); press("right"); }
    await intro.wait(400);
    intro.el("go").click(); intro.el("go")?.click(); // twice: once
    assert.equal(intro.enter.attrs["data-going"], "", what);
    await step(40);
    assert.deepEqual([intro.cover.parent, intro.enter.parent], [null, null], `${what}: something of the title stays`);
    await step(2);
    press("b");
    await step(40);
    assert.ok(intro.enter.parent && intro.intro.shown, `${what}: the title again`);
  }
});

test("Sobrevivir vibrates", async () => {
  const { intro, step, vibrated } = await boot({ motor: true });
  await step(2);
  intro.skip();
  await intro.wait(2700);
  await step(2);
  await intro.wait(400);
  intro.el("go").click();
  await step(2);
  assert.equal(vibrated.length, 1);
});

// ---- inside Kino the city is two packs, asked for while he speaks
/** kino.packs: [juego, arte] as given; heard what is asked, told what the test says. */
function packsOf(juego = {}, arte = {}) {
  const all = [{ id: "juego", bytes: 100, state: "absent", progress: 0, ...juego }, { id: "arte", bytes: 300, state: "absent", progress: 0, ...arte }], asked = [];
  let cb = null, refuse = false;
  return {
    all, asked, refuse: (v = true) => { refuse = v; },
    list: async () => all.map((p) => ({ ...p })),
    on: (f) => { cb = f; asked.push("on"); return () => { cb = null; asked.push("off"); }; },
    download: async (id, o) => { assert.deepEqual(o, { background: false }); asked.push(`download ${id}`); if (refuse) throw new Error("no"); },
    cancel: async (id) => { asked.push(`cancel ${id}`); throw new Error("nothing to cancel"); },
    say(id, state, progress) { const p = all.find((x) => x.id === id); Object.assign(p, { state, progress }); cb?.({ id, state, progress }); },
  };
}
const MAIN = [["module", "main.js"]], PACKED = [["module", "/packs/juego/main.js"]];
const seenBefore = () => new Map([["ciudad.intro", FOLDER]]);
const ready = { state: "ready", progress: 1 };

test("main.js: at once in a browser; in Kino beside the page unless both packs are declared", async () => {
  for (const search of ["", "?autostart"]) assert.deepEqual(page({ kino: false, search }).ran, MAIN, "before anything");
  const lists = [undefined, { list: async () => { throw new Error("old"); } }, { list: async () => [] }, { list: async () => [{ id: "arte", state: "absent" }] }];
  for (const packs of lists) {
    for (const search of ["", "?autostart"]) assert.deepEqual((await open({ packs, search })).ran, MAIN);
    assert.equal((await open({ packs, store: seenBefore() })).state, "title", "seen: the title, as before");
  }
});

test("both packs at hand: the art's folder is said and the pack's main.js runs, nothing asked", async () => {
  const packs = packsOf(ready, ready), p = await open({ packs, store: seenBefore() });
  assert.deepEqual([p.ran, p.window.ciudadArt, p.state, packs.asked], [PACKED, "/packs/arte/", "title", []]);
});

test("downloading: by bytes over both, never back, then main.js once", async () => {
  const packs = packsOf({ state: "queued" }), p = await open({ packs }), done = () => [p.cover.style["--done"], p.enter.style["--done"]];
  assert.deepEqual(packs.asked, ["on", "download juego", "download arte"], "queued ones too; listening first");
  assert.deepEqual([p.ran, p.window.ciudadArt, p.el("wait").textContent], [[], undefined, "Descargando la ciudad…"]);
  packs.say("arte", "downloading", 0.5);
  assert.deepEqual(done(), [0.375, 0.375]);
  packs.say("arte", "downloading", 0.25);
  assert.deepEqual(done(), [0.375, 0.375], "it went back");
  packs.say("juego", "ready", 1);
  assert.deepEqual(done(), [0.4375, 0.4375]);
  assert.deepEqual(p.ran, []);
  packs.say("arte", "ready", 1);
  packs.say("arte", "ready", 1);
  assert.deepEqual([p.ran, p.window.ciudadArt, p.el("wait").textContent, done()], [PACKED, "/packs/arte/", "Armando la ciudad…", [0, 0]]);
  assert.equal(packs.asked.at(-1), "off");
  p.draw(0.2);
  assert.deepEqual(done(), [0.2, 0.2]);
});

test("nothing moving for 5 s: waiting for the internet, till something does", async () => {
  const packs = packsOf(), p = await open({ packs, lang: "en" }), said = () => p.el("wait").textContent;
  await p.wait(4999);
  assert.equal(said(), "Downloading the city…");
  await p.wait(1);
  assert.equal(said(), "Waiting for the internet…");
  packs.asked.length = 0;
  await p.wait(9999);
  assert.deepEqual(packs.asked, []);
  await p.wait(1);
  assert.deepEqual([...packs.asked].sort(), ["cancel arte", "cancel juego", "download arte", "download juego"], "asked again by itself: Kino's next try may be minutes away");
  packs.say("arte", "absent", 0); // what a cancel says
  assert.equal(said(), "Waiting for the internet…", "the line does not come and go");
  await p.wait(10000);
  assert.equal(packs.asked.length, 8, "and again");
  packs.say("juego", "downloading", 0.1);
  assert.equal(said(), "Downloading the city…");
  await p.wait(60000);
  assert.equal(said(), "Downloading the city…");
});

test("failed: said, and a tap or a key only asks again for what is missing", async () => {
  for (const [how, act] of [["tap", (p) => p.tap()], ["key", (p) => p.keydown("Enter")], ["skip", (p) => p.skip()]]) {
    const packs = packsOf(ready), p = await open({ packs });
    packs.say("arte", "failed", 0);
    assert.match(p.cover.attrs["data-failed"], /^No se pudo descargar la ciudad\./);
    packs.asked.length = 0;
    act(p);
    await p.wait(0);
    assert.deepEqual([p.said, p.state, p.cover.attrs["data-failed"], packs.asked], [ES[0], "kino", undefined, ["cancel arte", "download arte"]], how);
    p.tap(); // with nothing failed it is his
    assert.equal(p.said, ES[1]);
  }
  const packs = packsOf(), p = page({ packs, store: seenBefore(), lang: "en" });
  packs.refuse();
  await p.wait(0);
  assert.match(p.cover.attrs["data-failed"], /^The city could not be downloaded\./);
  packs.refuse(false);
  p.click(); // on the title the cover takes no pointer: anywhere
  await p.wait(0);
  assert.equal(p.cover.attrs["data-failed"], undefined);
  packs.say("juego", "ready", 1); packs.say("arte", "ready", 1);
  assert.deepEqual(p.ran, PACKED);
});

test("in Kino: the story the first time or with the art still to come; only the code missing, the title", async () => {
  const at = async (juego, arte, store) => (await open({ packs: packsOf(juego, arte), store })).state;
  assert.equal(await at(ready, ready, new Map()), "kino");
  assert.equal(await at(ready, ready, seenBefore()), "title");
  assert.equal(await at(ready, {}, seenBefore()), "kino");
  assert.equal(await at({}, ready, seenBefore()), "title");
});

test("in Kino the pictures come one after another without main.js", async () => {
  const p = await open({ packs: packsOf() });
  await p.wait(100);
  assert.deepEqual(p.fetched.map((f) => f.url.slice(6, -5)), ["kino", "codigo", "maquina", "arriendo", "calle", "bogota"]);
});

test("art(): what the modules ask for is beside the page, or in the art's pack", async () => {
  const url = async (q) => (await import(`../game/goods.mjs?${q}`)).URL_OF_SHEET;
  assert.equal(await url("beside"), "sprites/goods.webp");
  globalThis.ciudadArt = "/packs/arte/";
  try { assert.equal(await url("packed"), "/packs/arte/sprites/goods.webp"); } finally { delete globalThis.ciudadArt; }
});
