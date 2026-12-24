// The web page: its AI (game/web-ai.mjs against docs/web-api.md).
import test from "node:test";
import assert from "node:assert/strict";
import { createWebAI } from "../game/web-ai.mjs";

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
