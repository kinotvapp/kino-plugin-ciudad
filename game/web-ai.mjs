// The AI of the web page (docs/web-api.md), in the shape of Kino's `kino.plugins`: of all of them, only ClaudIA's askJson is there,
// and it goes to the page's own server. Errors have a `code`, as Kino's. Nothing of what is asked or answered is logged.
const MOST = 16 * 1024, WAIT = 60, LONGEST = 3600; // s to wait after a 429 that does not say, and at most
const SHAPE = { es: "Responde solo con JSON de esta forma: ", en: "Answer only with JSON of this shape: " };
const fail = (code) => Object.assign(new Error(code), { code });

/** One API of the page's server: async (url, options) -> the text of a 200. After a 404 it is not asked again this visit, and
 *  after a 429 not until the server's Retry-After has gone by. */
export function createAsk({ fetch = globalThis.fetch, timeout = 10000, now = Date.now } = {}) {
  let missing = false, until = 0;
  return async (url, options) => {
    if (missing) throw fail("provider_missing");
    if (now() < until) throw fail("rate_limited");
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), timeout);
    try {
      const got = await fetch(url, { ...options, credentials: "same-origin", signal: stop.signal });
      if (got.status === 404) { missing = true; throw fail("provider_missing"); }
      if (got.status === 429) {
        const said = got.headers?.get("Retry-After"), s = said?.trim() ? Number(said) : NaN;
        until = now() + 1000 * (s >= 0 ? Math.min(s, LONGEST) : WAIT);
        throw fail("rate_limited");
      }
      if (got.status !== 200) throw fail("provider_failed");
      return await got.text();
    } catch (e) {
      throw stop.signal.aborted ? fail("timeout") : fail(e?.code ?? "provider_failed");
    } finally {
      clearTimeout(timer);
    }
  };
}

// The first balanced {...} of the text, read as JSON: the answer may come fenced or with words around it.
function objectIn(text) {
  const from = text.indexOf("{");
  for (let i = from, depth = 0, quoted = false; from >= 0 && i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(text.slice(from, i + 1));
  }
  throw fail("provider_failed");
}

export function createWebAI({ url = "/api/ai", ...o } = {}) {
  const ask = createAsk(o);
  async function askJson(arg) {
    try {
      const { system, prompt, schema, maxTokens, language } = arg; // no model: the server's choice
      const shape = (SHAPE[language] ?? SHAPE.es) + schema;
      const text = await ask(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, system: system ? `${system}\n${shape}` : shape, max_tokens: maxTokens, response_format: { type: "json_object" } }) });
      if (new TextEncoder().encode(text).length > MOST) throw fail("provider_failed");
      return { json: objectIn(JSON.parse(text).content) };
    } catch (e) {
      throw fail(e?.code ?? "provider_failed");
    }
  }
  return {
    call: (plugin, method, arg) => (plugin === "claudia" && method === "askJson" ? askJson(arg) : Promise.reject(fail("provider_missing"))),
  };
}
