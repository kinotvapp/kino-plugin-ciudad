// The web page: its AI (game/web-ai.mjs against docs/web-api.md), and what the browser's `kino` does by itself (game/browser.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWebAI } from "../game/web-ai.mjs";
import { createBrowser } from "../game/browser.mjs";
import { sound } from "../game/kit/engine.mjs";

const ASK = { system: "a", prompt: "b", schema: "{}", language: "es", maxTokens: 50 };
const reply = (status, body) => async () => ({ status, text: async () => body });
const code = (want) => (e) => e instanceof Error && e.code === want;
const ask = (fetch, o) => createWebAI({ fetch, ...o }).call("claudia", "askJson", ASK);

test("the question: a POST of its five fields and nothing else, to the page's own server", async () => {
  const got = [];
  const ai = createWebAI({ fetch: async (url, o) => (got.push([url, o]), { status: 200, text: async () => '{"json":{"picks":[]}}' }) });
  assert.deepEqual(await ai.call("claudia", "askJson", { ...ASK, model: "x", key: "y" }), { json: { picks: [] } });
  const [url, o] = got[0];
  assert.deepEqual([url, o.method, o.credentials, o.headers["Content-Type"], JSON.parse(o.body)], ["/api/talk", "POST", "same-origin", "application/json", ASK]);
});

test("every row of the contract's table", async () => {
  assert.deepEqual(await ask(reply(200, '{"json":"{\\"picks\\":[]}"}')), { json: '{"picks":[]}' }, "text as the server sent it");
  for (const [status, want] of [[404, "provider_missing"], [429, "rate_limited"], [500, "provider_failed"], [204, "provider_failed"]]) await assert.rejects(ask(reply(status, "")), code(want), `${status}`);
  for (const body of ["<html>", "{}", "null", '{"json":null}', JSON.stringify({ json: "x".repeat(16 * 1024) })]) await assert.rejects(ask(reply(200, body)), code("provider_failed"), body.slice(0, 20));
  await assert.rejects(ask(async () => { throw new TypeError("offline"); }), code("provider_failed"));
});

test("over the time: aborted", async () => {
  let signal;
  await assert.rejects(ask((url, o) => new Promise((_, no) => { signal = o.signal; signal.addEventListener("abort", () => no(new Error("aborted"))); }), { timeout: 5 }), code("timeout"));
  assert.equal(signal.aborted, true);
});

test("after a 404 the server is not asked again; other plugins and methods are never asked", async () => {
  let asked = 0;
  const ai = createWebAI({ fetch: async () => (asked++, { status: 404, text: async () => "" }) });
  for (const [plugin, method] of [["claudia", "discover"], ["imdb", "title"], ["imdb", "askJson"]]) await assert.rejects(ai.call(plugin, method, {}), code("provider_missing"));
  assert.equal(asked, 0);
  await assert.rejects(ai.call("claudia", "askJson", ASK), code("provider_missing"));
  await assert.rejects(ai.call("claudia", "askJson", ASK), code("provider_missing"));
  assert.equal(asked, 1);
  await assert.rejects(ai.call("claudia", "askJson"), code("provider_missing"));
  await assert.rejects(createWebAI({ fetch: reply(200, "") }).call("claudia", "askJson"), code("provider_failed"), "no argument: rejected, not thrown");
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
