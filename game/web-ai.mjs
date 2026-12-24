// The AI of the web page (docs/web-api.md), in the shape of Kino's `kino.plugins`: of all of them, only ClaudIA's askJson is there,
// and it goes to the page's own server. Errors have a `code`, as Kino's. Nothing of what is asked or answered is logged.
const MOST = 16 * 1024;
const CODES = { 404: "provider_missing", 429: "rate_limited" };
const fail = (code) => Object.assign(new Error(code), { code });

export function createWebAI({ url = "/api/talk", fetch = globalThis.fetch, timeout = 10000 } = {}) {
  let missing = false; // a 404: there is no API, it is not asked again this visit
  async function ask(arg) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), timeout);
    try {
      const { system, prompt, schema, language, maxTokens } = arg; // these five and no more
      const got = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", signal: stop.signal, body: JSON.stringify({ system, prompt, schema, language, maxTokens }) });
      if (got.status === 404) missing = true;
      if (got.status !== 200) throw fail(CODES[got.status] ?? "provider_failed");
      const text = await got.text();
      if (new TextEncoder().encode(text).length > MOST) throw fail("provider_failed");
      const json = JSON.parse(text)?.json;
      if (json === undefined || json === null) throw fail("provider_failed");
      return { json };
    } catch (e) {
      throw stop.signal.aborted ? fail("timeout") : fail(e?.code ?? "provider_failed");
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    call: (plugin, method, arg) => (missing || plugin !== "claudia" || method !== "askJson" ? Promise.reject(fail("provider_missing")) : ask(arg)),
  };
}
