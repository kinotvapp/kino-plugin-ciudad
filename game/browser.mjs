// The game in a browser, where there is no `kino`: the stand-in for it, and what the app does by itself: the size of the UI for a
// phone or a computer, a phone held upright (index.html lays the page on its side), the keyboard, and the keys written on screen.
import { createKeys, firstKind, keyName, kindOf, layoutOf, pageXY } from "./device.mjs";
import { setRound, R } from "./fight-hud.mjs";
import { t } from "./kit/text.mjs";
import { capsule } from "./ui-look.mjs";
import { createWebAI } from "./web-ai.mjs";
import { createWebFilms } from "./web-films.mjs";

export const UPRIGHT = "(orientation: portrait) and (pointer: coarse)"; // as in index.html
const HINT_MS = 8000;
const SPACE = { es: "Espacio", en: "Space" };
const HINT = { es: "WASD o flechas: caminar · Shift: despacio · Espacio: golpear · E: acción · 1 a 9: opciones · Esc: volver", en: "WASD or arrows: walk · Shift: slowly · Space: punch · E: action · 1 to 9: options · Esc: back" };

export function createBrowser(win) {
  const doc = win.document, upright = win.matchMedia(UPRIGHT), coarse = win.matchMedia("(pointer: coarse)").matches;
  let kind = firstKind({ coarse, fine: win.matchMedia("(pointer: fine)").matches, touches: win.navigator.maxTouchPoints });
  const width = () => doc.body?.clientWidth || win.innerWidth, height = () => doc.body?.clientHeight || win.innerHeight;
  const changed = [], fits = [], relaid = [], keys = createKeys();
  let canvas = null, view = null, was = "", onKey = () => {}, hint = null; // hint: ms left of the line of keys; null until a computer plays
  // Leaving the page is Kino's pause: said by two events each way, heard once.
  const pauses = new Set(), resumes = new Set(), still = win.matchMedia("(prefers-reduced-motion: reduce)");
  let away = false, asked = false; // asked: the browser, to keep what is saved
  const heard = (set) => (f) => { set.add(f); return () => set.delete(f); };
  function leave(gone) {
    if (gone === away) return;
    away = gone;
    for (const f of gone ? pauses : resumes) try { f(); } catch (e) { console.error(gone ? "pause:" : "resume:", e?.stack ?? e); } // one does not keep the rest from saving
  }
  const device = (list) => ({ get width() { return width(); }, get height() { return height(); }, dpr: win.devicePixelRatio, orientation: "landscape", get reducedMotion() { return still.matches; }, lang: /^en/i.test(win.navigator.language) ? "en" : "es", onChange: (f) => list.push(f) });
  const kino = {
    device: device(changed),
    app: { exit() {}, onPause: heard(pauses), onResume: heard(resumes), ready() {} },
    input: { on(cb) { win.addEventListener("click", (e) => cb({ type: "tap", x: e.clientX, y: e.clientY })); } },
    // Even reading `localStorage` may throw (blocked): then nothing was kept. A write that fails rejects, for who saves to try again.
    storage: {
      get: async (k) => { try { return win.localStorage.getItem(k); } catch { return null; } },
      set: (k, v) => { const done = (async () => win.localStorage.setItem(k, v))(); done.catch(() => {}); return done; }, // the write is made before this returns
    },
    plugins: createWebAI({ fetch: win.fetch?.bind(win) }),
    haptics: {
      // A computer's Chrome has the function and no motor.
      available: { device: coarse && typeof win.navigator.vibrate === "function", gamepad: false },
      // navigator.vibrate takes no strength: a softer pulse is a shorter one, half at 0. The pauses stay.
      vibrate: async (pattern, { strength = 1 } = {}) => {
        const k = 0.5 + 0.5 * Math.max(0, Math.min(1, strength));
        win.navigator.vibrate?.([].concat(pattern).map((ms, i) => (i % 2 ? ms : Math.round(ms * k))));
      },
    },
  };
  const ui = { device: device(fits) }, size = { w: 640, h: 360 }, sizes = { landscape: size, portrait: size, mode: "fill" };

  // The UI alone is laid out again: the city does not hear of it.
  function relayout() {
    const at = layoutOf(kind, width(), height(), win.devicePixelRatio);
    ui.device.dpr = win.devicePixelRatio;
    setRound(at.round);
    for (const f of fits) f(ui.device);
    if (at.u && canvas) exact(at.u);
    for (const f of relaid) f();
  }
  // fitScreen's scale is whole; u is not. Its layout is made over, one pixel of the canvas to one of the screen: sharp text.
  function exact(u) {
    const dpr = ui.device.dpr, scale = u * dpr, viewW = Math.ceil(width() / u), viewH = Math.ceil(height() / u);
    Object.assign(view, { scale, viewW, viewH, offsetX: 0, offsetY: 0 });
    canvas.width = Math.round(viewW * scale); canvas.height = Math.round(viewH * scale);
    Object.assign(canvas.style, { width: canvas.width / dpr + "px", height: canvas.height / dpr + "px", left: "0px", top: "0px" });
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.imageSmoothingEnabled = false;
  }
  function resized() {
    const now = `${width()} ${height()} ${win.devicePixelRatio}`;
    if (now === was) return;
    was = now;
    kino.device.dpr = win.devicePixelRatio;
    relayout();
    for (const f of changed) f(kino.device);
  }
  function use(by) {
    const next = kindOf(by);
    if (next === kind) return;
    kind = next;
    relayout();
  }
  const writing = (el) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);

  relayout();
  was = `${width()} ${height()} ${win.devicePixelRatio}`;
  doc.addEventListener("visibilitychange", () => leave(doc.visibilityState === "hidden"));
  win.addEventListener("pagehide", () => leave(true));
  win.addEventListener("pageshow", () => leave(false));
  win.addEventListener("resize", resized);
  win.visualViewport?.addEventListener("resize", resized); // the browser's bars that come and go
  win.addEventListener("pointerdown", (e) => use(e.pointerType || "mouse"), true); // before the game hears of the finger
  win.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") use("mouse"); }, true);
  win.addEventListener("keydown", (e) => {
    if (writing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const name = keyName(e.code);
    if (name === null) { if (e.code.startsWith("Shift")) keys.down(e.code); return; }
    e.preventDefault?.();
    use("key");
    keys.down(e.code);
    if (!e.repeat || name === "up" || name === "down" || name === "left" || name === "right") onKey(name);
  });
  win.addEventListener("keyup", (e) => keys.up(e.code));
  win.addEventListener("blur", () => keys.clear()); // their keyup goes elsewhere

  return {
    kino, ui, sizes,
    films: createWebFilms({ fetch: win.fetch?.bind(win) }), // the source of films.mjs: there are no plugins for it
    get kind() { return kind; },
    /** The UI canvas and its layout, once fitScreen has them. */
    bind(el, laid) { canvas = el; view = laid; relayout(); },
    /** f: the UI has another size. */
    onRelay(f) { relaid.push(f); },
    onKey(f) { onKey = f; },
    /** f(deltaY, x, y), x and y as page() gives them; true when it took the wheel: then the page does not scroll. */
    onWheel(f) {
      win.addEventListener("wheel", (e) => { if (f(e.deltaY, ...pageXY(e.clientX, e.clientY, upright.matches, height()))) e.preventDefault(); }, { passive: false });
    },
    push: () => keys.push(),
    /** A clientX, clientY where it is on the page. */
    page: (x, y) => pageXY(x, y, upright.matches, height()),
    /** He sets off: the browser is asked to keep the game; on a phone, the whole screen and lying down, where the browser lets; else the turned page is all. */
    walk() {
      if (!asked) {
        asked = true;
        try { win.navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* refused: it is kept as long as the browser likes */ }
      }
      if (!coarse) return;
      try {
        Promise.resolve(doc.documentElement.requestFullscreen?.()).then(() => win.screen.orientation?.lock?.("landscape")).catch(() => {});
      } catch { /* an old browser that throws instead */ }
    },
    /** Every frame he plays: is the line of keys up? Once a session. */
    telling(ms) {
      if (hint === null) { if (kind !== "keys") return false; hint = HINT_MS; }
      else if (hint > 0) hint -= ms;
      return hint > 0 && kind === "keys";
    },
    drawHint(ctx, viewW, viewH) { pill(ctx, t(HINT), viewW / 2, viewH - 16, "bold 12px sans-serif", viewW - 16); },
    /** Under the round button at (x, y), the key that presses it. */
    tag(ctx, x, y, key) { if (kind === "keys") pill(ctx, key === "Space" ? t(SPACE) : key, x, y + R + 9, "bold 11px sans-serif"); },
  };
}

function pill(ctx, s, x, y, font, most = 1e4) {
  ctx.save();
  ctx.font = font; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const w = Math.min(most, ctx.measureText(s).width + 12);
  capsule(ctx, x - w / 2, y - 8, w, 16);
  ctx.fillStyle = "#fff"; ctx.fillText(s, x, y + 1, w - 6);
  ctx.restore();
}
