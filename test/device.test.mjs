// A browser's game: what is played with, the size of its UI, the turned page and the keys (game/device.mjs, game/browser.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createBrowser, UPRIGHT } from "../game/browser.mjs";
import { createKeys, firstKind, keyName, kindOf, layoutOf, pageXY } from "../game/device.mjs";
import { R, setRound } from "../game/fight-hud.mjs";
import { fitScreen } from "../game/kit/engine.mjs";

test("fingers or keys: what it looks to have, then what is used", () => {
  assert.equal(firstKind({ coarse: true, fine: false, touches: 5 }), "touch");
  assert.equal(firstKind({ coarse: false, fine: true, touches: 10 }), "keys", "a laptop with a touch screen");
  assert.equal(firstKind({ coarse: false, fine: false, touches: 1 }), "touch");
  assert.deepEqual(["touch", "pen", "mouse", "key"].map(kindOf), ["touch", "touch", "keys", "keys"]);
});

test("the UI's size: a phone as before, a tablet's and a computer's buttons in css px", () => {
  const across = (kind, w, h) => { const { u, round } = layoutOf(kind, w, h); return Math.round(2 * round * u); };
  assert.deepEqual(layoutOf("touch", 873, 393), { u: 0, round: 30 }); // fitScreen's own, as inside Kino
  assert.deepEqual(layoutOf("touch", 836, 393, 2.75), { u: 0, round: 30 });
  assert.equal(layoutOf("touch", 835, 243, 2.75).u, 243 / 360); // lying down under Chrome's bars: whole, all would be half as large
  assert.equal(across("touch", 1024, 768), 60); // 11.5 mm on an iPad
  assert.equal(across("keys", 1366, 768), 50);
  assert.equal(across("keys", 1920, 1080), 63);
  assert.equal(across("keys", 2560, 1440), 84);
  assert.equal(across("keys", 3840, 2160), 100);
  assert.equal(across("keys", 7680, 4320), 100);
  assert.ok(across("keys", 500, 300) < 50, "a small window: all of it shrinks to fit");
});

test("the UI's canvas has a pixel to each of the screen's, on any factor", () => {
  const win = fakeWindow({ w: 1920, h: 1080, dpr: 1 }), pc = createBrowser(win);
  const view = fitScreen({ style: {} }, pc.sizes, { kino: pc.ui }), set = [], canvas = { style: {}, getContext: () => ({ setTransform: (a) => set.push(a) }) };
  pc.bind(canvas, view);
  assert.equal(view.scale, 1080 / 860);
  assert.deepEqual([view.viewW, view.viewH, canvas.width, canvas.height, canvas.style.width, set.at(-1)], [1529, 860, 1920, 1080, "1920px", view.scale]);
  setRound(30);
});

test("a finger on a page laid on its side is where it is seen", () => {
  const W = 393, H = 873; // the screen, upright; the page is H x W, turned a quarter clockwise
  assert.deepEqual(pageXY(W, 0, true, W), [0, 0]); // the screen's top right is the page's top left
  assert.deepEqual(pageXY(W, H, true, W), [H, 0]);
  assert.deepEqual(pageXY(0, 0, true, W), [0, W]);
  assert.deepEqual(pageXY(0, H, true, W), [H, W]);
  assert.deepEqual(pageXY(46, H - 46, true, W), [H - 46, W - 46], "the fist, seen at the bottom left of the upright screen");
  assert.deepEqual(pageXY(10, 20, false, W), [10, 20]);
});

test("the keys held are a stick: diagonals as fast, Shift half, opposites nothing", () => {
  const k = createKeys();
  assert.equal(k.push(), null);
  k.down("KeyD"); assert.deepEqual({ ...k.push() }, { dx: 1, dy: 0, strength: 1 });
  k.down("ArrowUp");
  assert.ok(Math.abs(Math.hypot(k.push().dx, k.push().dy) - 1) < 1e-9 && k.push().dy < 0);
  k.down("ShiftLeft"); assert.equal(k.push().strength, 0.5);
  k.up("ShiftLeft"); k.down("KeyA"); assert.equal(k.push().dx, 0);
  k.clear(); assert.equal(k.push(), null);
  assert.equal(keyName("KeyM"), "map");
  assert.deepEqual(["Space", "KeyE", "Enter", "Escape", "Digit4", "Numpad9", "Digit0", "KeyQ"].map(keyName), ["punch", "act", "act", "back", 4, 9, null, null]);
});

function fakeWindow({ w = 1366, h = 768, dpr = 1, coarse = false, upright = false } = {}) {
  const on = {}, win = {
    innerWidth: w, innerHeight: h, devicePixelRatio: dpr, navigator: { maxTouchPoints: coarse ? 5 : 0 }, localStorage: { getItem: () => null, setItem() {} },
    document: { body: null, documentElement: {}, addEventListener() {} },
    matchMedia: (q) => ({ get matches() { return q === UPRIGHT ? upright : q.includes("coarse") ? coarse : !coarse; } }),
    addEventListener: (type, f) => (on[type] ??= []).push(f),
    fire(type, e = {}) { for (const f of on[type] ?? []) f({ preventDefault() {}, ...e }); },
    turn(nw, nh, up) { upright = up; win.innerWidth = nw; win.innerHeight = nh; win.fire("resize"); },
  };
  return win;
}

test("the browser: keys and mouse or fingers, at once, and the city does not hear of it", () => {
  const win = fakeWindow(), pc = createBrowser(win), got = [];
  let city = 0, ui = 0;
  pc.kino.device.onChange(() => city++); pc.onRelay(() => ui++); pc.onKey((n) => got.push(n));
  assert.deepEqual([pc.kind, R], ["keys", 25]);
  win.fire("pointerdown", { pointerType: "touch" });
  assert.deepEqual([pc.kind, R, ui, city], ["touch", 30, 1, 0]);
  win.fire("keydown", { code: "Space" });
  assert.deepEqual([pc.kind, R, ui, city, got], ["keys", 25, 2, 0, ["punch"]]);
  win.fire("keydown", { code: "Space", repeat: true });
  win.fire("keydown", { code: "ArrowDown", repeat: true }); // a menu goes on down
  assert.deepEqual(got, ["punch", "down"]);
  win.fire("keyup", { code: "ArrowDown" }); win.fire("keyup", { code: "Space" });
  win.fire("keydown", { code: "KeyD" }); assert.equal(pc.push().dx, 1);
  win.fire("blur"); assert.equal(pc.push(), null, "let go with the window");
  for (const target of [{ tagName: "INPUT" }, { tagName: "TEXTAREA" }, { isContentEditable: true }]) win.fire("keydown", { code: "KeyW", target });
  win.fire("keydown", { code: "KeyW", ctrlKey: true });
  assert.deepEqual([pc.push(), got.length], [null, 3], "written in a field, or the browser's own");
  win.turn(1920, 1080, false);
  assert.equal(city, 1);
  setRound(30);
});

test("a phone held upright: landscape sizes, fingers turned back, plain once it lies down; full screen where there is one", () => {
  const win = fakeWindow({ w: 393, h: 873, dpr: 2.75, coarse: true, upright: true });
  win.document.body = { get clientWidth() { return win.innerWidth < win.innerHeight ? win.innerHeight : win.innerWidth; }, get clientHeight() { return Math.min(win.innerWidth, win.innerHeight); } };
  const pc = createBrowser(win);
  assert.deepEqual([pc.kind, pc.kino.device.width, pc.kino.device.height, pc.kino.device.orientation], ["touch", 873, 393, "landscape"]);
  assert.deepEqual(pc.page(393, 0), [0, 0]);
  win.turn(873, 393, false);
  assert.deepEqual([pc.kino.device.width, pc.page(393, 0)], [873, [393, 0]]);
  assert.doesNotThrow(() => pc.walk()); // an iPhone: no full screen, no lock
  let locked = null;
  win.document.documentElement.requestFullscreen = async () => {};
  win.screen = { orientation: { lock: async (o) => { locked = o; throw new Error("refused"); } } };
  pc.walk();
  return new Promise((done) => setTimeout(() => { assert.equal(locked, "landscape"); setRound(30); done(); }, 0));
});

test("the wheel: its turn and where on the page; the page does not scroll only if it was taken", () => {
  const win = fakeWindow({ w: 393, h: 873, coarse: true, upright: true }), pc = createBrowser(win), got = [];
  let take = false, kept = 0;
  pc.onWheel((...a) => { got.push(a); return take; });
  const roll = () => win.fire("wheel", { deltaY: -100, clientX: 393, clientY: 0, preventDefault: () => kept++ });
  roll(); assert.equal(kept, 0);
  take = true; roll(); assert.equal(kept, 1);
  assert.deepEqual(got[0], [-100, 0, 480]);
  setRound(30);
});

test("the line of keys: on a computer, some seconds, once", () => {
  const pc = createBrowser(fakeWindow());
  assert.equal(pc.telling(16), true);
  assert.equal(pc.telling(9000), false);
  assert.equal(pc.telling(16), false);
  setRound(30);
});

test("in a browser he is spoken to in his language, as index.html's cover does: English to whom has it, else Spanish", () => {
  for (const [language, lang] of [["es-US", "es"], ["es-CO", "es"], ["en-GB", "en"], ["fr", "es"]]) {
    const win = fakeWindow();
    win.navigator.language = language;
    assert.equal(createBrowser(win).kino.device.lang, lang);
  }
});
