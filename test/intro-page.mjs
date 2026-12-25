// game/index.html's script (the intro and the title) run on a stand-in page: elements enough for it, and a clock of its own.
import { readFileSync } from "node:fs";

const noop = () => {};
export const SOURCE = /<script>\r?\n([\s\S]*?)<\/script>/.exec(readFileSync(new URL("../game/index.html", import.meta.url), "utf8"))[1];
// As in index.html: [tag, id, children].
const TREE = [
  ["div", "cover", [["div", "slides"], ["img", "town-pic"], ["h2", "name", [["small"], ["b"]]], ["div", "lines"], ["p", "wait"], ["button", "next", [["span", "next-name"]]], ["button", "skip"], ["div", "veil"]]],
  ["div", "enter", [["p", "goal"], ["div", "start", [["button", "go", [["span", "go-name"]]]]], ["p", "saved"], ["div", "icons", [["button", "sound"], ["button", "buzz"]]]]],
];

export const FOLDER = "https://game.test/v1/";
/** cache: "hit", "miss", "slow" or "unknown" (a browser that does not know only-if-cached). kino: false for a browser. store: what was kept. get: another way to read it. load: the pictures come at once. */
export function page({ kino = true, lang = "es", store = new Map(), get, search = "", still = false, load = true, source = SOURCE, cache = "hit", packs } = {}) {
  let now = 0, ids = 0;
  const timers = new Map(), fetched = [], on = {}, captured = {}, hear = (into) => (type, f) => (into[type] ??= []).push(f);
  const document = { activeElement: null, baseURI: FOLDER + "index.html" };
  const probes = [];
  const fetch = (url, options) => {
    probes.push([url, options]);
    if (cache === "slow") return new Promise(noop);
    return cache === "hit" ? Promise.resolve({ ok: true, body: { cancel: noop } }) : Promise.reject(new TypeError("Failed to fetch"));
  };
  class Request { constructor() { if (cache === "unknown") throw new TypeError("not a RequestCache"); } }
  // The window's capture listeners come first and may keep it from the rest.
  const fire = (el, type, e = {}) => {
    let stopped = false;
    const event = { target: el, preventDefault: noop, ...e, stopPropagation: () => { stopped = true; } };
    for (const f of captured[type] ?? []) f(event);
    if (!stopped) for (const f of el ? el.listeners[type] ?? [] : on[type] ?? []) f(event);
  };
  function element(tag, id = "") {
    const el = {
      tag, id, children: [], parent: null, attrs: {}, className: "", listeners: {}, style: { setProperty(k, v) { this[k] = v; } },
      addEventListener: (type, f) => hear(el.listeners)(type, f),
      setAttribute: (k, v) => { el.attrs[k] = v; },
      hasAttribute: (k) => k in el.attrs,
      removeAttribute: (k) => { delete el.attrs[k]; if (k === "src") el.url = undefined; },
      click: () => fire(el, "click"),
      focus: () => { document.activeElement = el; },
      appendChild(c) { c.remove(); c.parent = el; el.children.push(c); return c; },
      remove() { if (!el.parent) return; el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null; },
      get firstElementChild() { return el.children[0]; },
      get textContent() { return el.text ?? el.children.map((c) => c.textContent).join(""); },
      set textContent(v) { for (const c of [...el.children]) c.remove(); el.text = v || undefined; },
      get src() { return el.url; },
      set src(url) { el.url = url; if (tag === "script") return; fetched.push({ url, priority: el.fetchPriority, at: now, el }); if (load) setTimer(() => el.onload?.(), 0); },
    };
    return el;
  }
  const setTimer = (f, ms) => { timers.set(++ids, { f, at: now + ms }); return ids; };
  const root = element("html");
  const build = (into, [tag, id, children = []]) => { const el = into.appendChild(element(tag, id)); for (const c of children) build(el, c); };
  for (const t of TREE) build(root, t);
  const find = (el, id) => (el.id === id ? el : el.children.reduce((got, c) => got ?? find(c, id), null));
  find(root, "wait").textContent = "Armando la ciudad…"; // the page's own words
  const classes = new Set(), readies = [];
  Object.assign(document, { getElementById: (id) => find(root, id), createElement: (tag) => element(tag), body: root, documentElement: { classList: { add: (c) => classes.add(c) } } });
  const storage = { get: get ?? (async (k) => store.get(k) ?? null), set: async (k, v) => { store.set(k, v); } };
  const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const window = { addEventListener: (type, f, capture) => hear(capture ? captured : on)(type, f), matchMedia: () => ({ matches: still }),
    ...(kino && { kino: { device: { lang, reducedMotion: still }, app: { ready: () => readies.push(now) }, storage, packs } }) };
  new Function("window", "document", "navigator", "location", "localStorage", "setTimeout", "clearTimeout", "performance", "fetch", "Request", source)(
    window, document, { language: lang }, { search }, localStorage, setTimer, (id) => timers.delete(id), { now: () => now }, fetch, Request);
  const settle = async () => { for (let i = 0; i < 6; i++) await null; };
  const cover = find(root, "cover"), enter = find(root, "enter");
  return {
    window, document, cover, enter, store, fetched, classes, readies, probes,
    later: (ms) => { now += ms; }, // the clock alone: no timer is run
    get intro() { return window.intro; },
    el: (id) => find(root, id),
    get state() { return cover.attrs["data-state"]; },
    get said() { return find(root, "lines")?.textContent ?? ""; },
    get shown() { return find(root, "slides")?.children.filter((i) => i.className === "on").map((i) => i.url).slice(-1) ?? []; }, // the top one
    tap: () => fire(cover, "click"),
    skip: () => fire(find(root, "skip"), "click"),
    next: () => fire(find(root, "next"), "click"),
    keydown: (key, e) => fire(null, "keydown", { key, ...e }),
    click: () => fire(null, "click"), // anywhere on the page
    /** The scripts put on the page: [type, src]. */
    get ran() { return root.children.filter((c) => c.tag === "script").map((c) => [c.type, c.url]); },
    touch: () => { for (const f of on.pointerdown ?? []) f({}); },
    /** ms go by, each timer at its time. */
    async wait(ms) {
      await settle();
      const end = now + ms;
      for (;;) {
        const [id, next] = [...timers].sort((a, b) => a[1].at - b[1].at)[0] ?? [];
        if (!next || next.at > end) break;
        timers.delete(id); now = next.at; next.f(); await settle();
      }
      now = end;
    },
    draw: (done = 0.5, failed) => window.intro.frame(done, failed),
  };
}
export const open = async (o) => { const p = page(o); await p.wait(0); return p; };
