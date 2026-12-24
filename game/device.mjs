// What the game is being played with, in a browser: fingers, or a keyboard and a mouse; how large its UI is for each; where a
// finger lands on a page laid on its side; what the keys mean. Pure: browser.mjs wires it. Inside Kino none of it is used.

const TABLET = 600; // css px of the short side: from here a finger's screen is not a phone's
export const ROUND = 30, PC_ROUND = 25; // radius of the round buttons, in UI units: a finger's, and a mouse's (50 css px across)

/** What it looks to be played with before anything is touched. coarse, fine: the pointer media queries. */
export const firstKind = ({ coarse, fine, touches }) => (coarse || (!fine && touches > 0) ? "touch" : "keys");
/** And once something is used: "touch", "pen", "mouse" or "key". */
export const kindOf = (by) => (by === "touch" || by === "pen" ? "touch" : "keys");

/**
 * What to ask fitScreen for, for a page of w x h css px: { w, h, dpr, round }. dpr is the UI canvas's own: a phone keeps the real
 * one (and today's 640 x 360); elsewhere a unit of the UI is u css px, drawn on a whole number of pixels, at least the screen's.
 */
export function layoutOf(kind, w, h, dpr) {
  const round = kind === "keys" ? PC_ROUND : ROUND;
  if (kind === "touch" && Math.min(w, h) < TABLET) return { w: 640, h: 360, dpr, round };
  // A tablet: 1, a button of some 11 mm. A computer: 1 up to 1080 rows, then with the height, no more than half as much again.
  const u = Math.min(kind === "touch" ? 1 : Math.max(1, Math.min(1.5, h / 1080)), w / 640, h / 360);
  const s = Math.max(1, Math.ceil(u * dpr - 1e-6));
  return { w: Math.floor(w / u), h: Math.floor(h / u), dpr: s / u, round };
}

/** A clientX, clientY on the page: turned a quarter clockwise when upright (index.html), pageH being its height, the screen's width. */
export const pageXY = (x, y, turned, pageH) => (turned ? [y, pageH - x] : [x, y]);

const KEYS = {
  KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  Space: "punch", KeyE: "act", Enter: "act", NumpadEnter: "act", Escape: "back",
  Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4,
};
export const keyName = (code) => KEYS[code] ?? null;

/** The keys held. push(): them as the stick { dx, dy, strength }, or null. Shift: half a push, so he does not break into a run. */
export function createKeys() {
  const held = new Set(), pad = { dx: 0, dy: 0, strength: 0 };
  const any = (name) => { for (const code of held) if (KEYS[code] === name) return 1; return 0; };
  return {
    down: (code) => held.add(code),
    up: (code) => held.delete(code),
    clear: () => held.clear(),
    push() {
      if (!held.size) return null;
      const x = any("right") - any("left"), y = any("down") - any("up"), d = Math.hypot(x, y);
      if (!d) return null;
      pad.dx = x / d; pad.dy = y / d; pad.strength = held.has("ShiftLeft") || held.has("ShiftRight") ? 0.5 : 1;
      return pad;
    },
  };
}
