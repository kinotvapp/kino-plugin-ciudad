// The web page: its AI (game/web-ai.mjs against docs/web-api.md), and what the browser's `kino` does by itself (game/browser.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWebAI } from "../game/web-ai.mjs";
import { createBrowser } from "../game/browser.mjs";
import { sound } from "../game/kit/engine.mjs";

const ASK = { system: "a", prompt: "b", schema: "{\"picks\":[]}", language: "es", maxTokens: 50 };
const reply = (status, body, headers = {}) => async () => ({ status, headers: new Headers(headers), text: async () => body });
const said = (content) => reply(200, JSON.stringify({ content }));
const code = (want) => (e) => e instanceof Error && e.code === want;
const ask = (fetch, o) => createWebAI({ fetch, ...o }).call("claudia", "askJson", ASK);

test("the question: POST /api/ai with the contract's four fields, the shape at the end of the system, no model", async () => {
  const got = [];
  const ai = createWebAI({ fetch: async (url, o) => (got.push([url, o]), said('{"picks":[]}')()) });
  assert.deepEqual(await ai.call("claudia", "askJson", { ...ASK, model: "x", history: [], stream: true }), { json: { picks: [] } });
  await ai.call("claudia", "askJson", { ...ASK, language: "en" });
  const [url, o] = got[0];
  assert.deepEqual([url, o.method, o.credentials, o.headers["Content-Type"]], ["/api/ai", "POST", "same-origin", "application/json"]);
  assert.deepEqual(JSON.parse(o.body), { prompt: "b", system: 'a\nResponde solo con JSON de esta forma: {"picks":[]}', max_tokens: 50, response_format: { type: "json_object" } });
  assert.equal(JSON.parse(got[1][1].body).system, 'a\nAnswer only with JSON of this shape: {"picks":[]}');
});

test("the JSON in the answer: bare, fenced or with words around it", async () => {
  for (const content of ['{"a":{"b":"} \\" {"}}', '```json\n{"a":{"b":"} \\" {"}}\n```', 'Claro: {"a":{"b":"} \\" {"}} Espero que {sirva}.']) {
    assert.deepEqual(await ask(said(content)), { json: { a: { b: '} " {' } } }, content);
  }
  for (const content of ["", "no", "[1]", '{"a":', "{alert(1)}", 7, undefined]) await assert.rejects(ask(said(content)), code("provider_failed"), String(content));
});

test("every row of the contract's table", async () => {
  for (const [status, want] of [[404, "provider_missing"], [429, "rate_limited"], [400, "provider_failed"], [502, "provider_failed"], [204, "provider_failed"]]) await assert.rejects(ask(reply(status, "")), code(want), `${status}`);
  for (const body of ["<html>", "{}", "null", JSON.stringify({ content: `{"x":"${"x".repeat(16 * 1024)}"}` })]) await assert.rejects(ask(reply(200, body)), code("provider_failed"), body.slice(0, 20));
  await assert.rejects(ask(async () => { throw new TypeError("offline"); }), code("provider_failed"));
});

test("over the time: aborted", async () => {
  let signal;
  await assert.rejects(ask((url, o) => new Promise((_, no) => { signal = o.signal; signal.addEventListener("abort", () => no(new Error("aborted"))); }), { timeout: 5 }), code("timeout"));
  assert.equal(signal.aborted, true);
});

test("after a 429, not asked until Retry-After has gone by: 60 s if it does not say, an hour at most", async () => {
  for (const [headers, seconds] of [[{ "Retry-After": "7" }, 7], [{}, 60], [{ "Retry-After": "Wed, 21 Oct" }, 60], [{ "Retry-After": "" }, 60], [{ "Retry-After": "999999" }, 3600]]) {
    let t = 1000, asked = 0;
    const ai = createWebAI({ now: () => t, fetch: async () => (asked++, reply(429, "", headers)()) }), once = () => assert.rejects(ai.call("claudia", "askJson", ASK), code("rate_limited"));
    await once();
    t += seconds * 1000 - 1; await once();
    assert.equal(asked, 1, `${seconds} s`);
    t += 1; await once();
    assert.equal(asked, 2, `${seconds} s`);
  }
});

test("after a 404 the server is not asked again; other plugins and methods are never asked", async () => {
  let asked = 0;
  const ai = createWebAI({ fetch: async () => (asked++, reply(404, "")()) });
  for (const [plugin, method] of [["claudia", "discover"], ["imdb", "title"], ["imdb", "askJson"]]) await assert.rejects(ai.call(plugin, method, {}), code("provider_missing"));
  assert.equal(asked, 0);
  await assert.rejects(ai.call("claudia", "askJson", ASK), code("provider_missing"));
  await assert.rejects(ai.call("claudia", "askJson", ASK), code("provider_missing"));
  assert.equal(asked, 1);
  await assert.rejects(createWebAI({ fetch: said("{}") }).call("claudia", "askJson"), code("provider_failed"), "no argument: rejected, not thrown");
});

function page({ localStorage, navigator = {} } = {}) {
  const on = {}, hear = (type, f) => (on[type] ??= []).push(f);
  const document = { body: null, documentElement: {}, visibilityState: "visible", addEventListener: hear };
  const win = { innerWidth: 915, innerHeight: 412, devicePixelRatio: 2, navigator, document, matchMedia: (q) => ({ matches: q.includes("reduced-motion") }), addEventListener: hear,
    fire(type, e = {}) { for (const f of on[type] ?? []) f(e); },
    hide(hidden) { document.visibilityState = hidden ? "hidden" : "visible"; win.fire("visibilitychange"); } };
  Object.defineProperty(win, "localStorage", { get: localStorage ?? (() => ({ getItem: () => null, setItem() {} })) });
  return win;
}

test("leaving the page is a pause, coming back a resume: by either event, once a change", () => {
  const win = page(), { kino } = createBrowser(win), heard = [];
  kino.app.onPause(() => { throw new Error("one that breaks"); });
  const off = kino.app.onPause(() => heard.push("pause"));
  kino.app.onResume(() => heard.push("resume"));
  const error = console.error;
  console.error = () => {};
  try {
    win.fire("pageshow"); // the page's own first one
    win.hide(true); win.fire("pagehide"); win.hide(true);
    win.fire("pageshow"); win.hide(false);
    win.fire("pagehide"); win.hide(true);
    win.hide(false); win.fire("pageshow");
    assert.deepEqual(heard, ["pause", "resume", "pause", "resume"]);
    off(); win.hide(true);
    assert.equal(heard.length, 4);
  } finally { console.error = error; }
});

test("the sound goes quiet with the page", () => {
  const win = page(), { kino } = createBrowser(win), did = [];
  sound({}, { kino, audio: { suspend: () => did.push("suspend"), resume: () => did.push("resume") } });
  win.hide(true); win.hide(false);
  assert.deepEqual(did, ["suspend", "resume"]);
});

test("localStorage that is blocked or full: nothing kept, nothing broken", async () => {
  const blocked = createBrowser(page({ localStorage: () => { throw new Error("SecurityError"); } })).kino;
  assert.equal(await blocked.storage.get("k"), null);
  await assert.rejects(blocked.storage.set("k", "v"));
  const full = createBrowser(page({ localStorage: () => ({ getItem: () => "kept", setItem() { throw new Error("QuotaExceededError"); } }) })).kino;
  assert.equal(await full.storage.get("k"), "kept");
  await assert.rejects(full.storage.set("k", "v"), "who saves knows, and tries again");
  full.storage.set("kit.muted", "1"); // nobody waits for this one: no unhandled rejection, which would fail the test
  const bank = sound({}, { kino: blocked, audio: {} });
  await bank.ready;
  bank.setMuted(true);
  await new Promise((r) => setImmediate(r));
});

test("when he sets off the browser is asked, once, to keep the game", async () => {
  let asked = 0;
  const pc = createBrowser(page({ navigator: { storage: { persist: async () => { asked++; throw new Error("no"); } } } }));
  pc.walk(); pc.walk();
  await new Promise((r) => setImmediate(r));
  assert.equal(asked, 1);
  assert.doesNotThrow(() => createBrowser(page()).walk());
});

test("the browser brings the plugins and says whether less should move", () => {
  const { kino } = createBrowser(page());
  assert.equal(typeof kino.plugins.call, "function");
  assert.equal(kino.device.reducedMotion, true);
});

test("the page's name, icon and manifest, all by paths that hold in any folder", () => {
  const file = (name) => readFileSync(new URL(`../game/${name}`, import.meta.url)), html = file("index.html").toString();
  assert.match(html, /<title>Kino Ciudad<\/title>/);
  for (const has of ['name="description"', 'name="theme-color"', 'property="og:title"', 'property="og:description"', 'property="og:type"', 'rel="icon"', 'href="manifest.json"']) assert.ok(html.includes(has), has);
  assert.doesNotMatch(html, /(href|src)="(\/|https?:)/);
  const m = JSON.parse(file("manifest.json"));
  assert.deepEqual([m.name, m.display, m.orientation, m.start_url], ["Kino Ciudad", "fullscreen", "landscape", "./index.html"]);
  for (const icon of m.icons) assert.equal(`${file(icon.src).readUInt32BE(16)}x${file(icon.src).readUInt32BE(20)}`, icon.sizes); // of the PNG's header
});
