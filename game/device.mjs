// What the game is being played with, in a browser: fingers, or a keyboard and a mouse; how large its UI is for each; where a
// finger lands on a page laid on its side; what the keys mean. Pure: browser.mjs wires it. Inside Kino none of it is used.

const TABLET = 600; // css px of the short side: from here a finger's screen is not a phone's
export const ROUND = 30, PC_ROUND = 25; // radius of the round buttons, in UI units: a finger's, and a mouse's (50 css px across)

/** What it looks to be played with before anything is touched. coarse, fine: the pointer media queries. */
export const firstKind = ({ coarse, fine, touches }) => (coarse || (!fine && touches > 0) ? "touch" : "keys");
/** And once something is used: "touch", "pen", "mouse" or "key". */
export const kindOf = (by) => (by === "touch" || by === "pen" ? "touch" : "keys");

/**
 * The UI of a page of w x h css px: { u, round }. u: the css px of one of its units, drawn on the screen's own pixels; 0 on a
 * phone, which is fitScreen's 640 x 360 as inside Kino.
 */
export function layoutOf(kind, w, h, dpr = 1) {
  const round = kind === "keys" ? PC_ROUND : ROUND;
  if (kind === "touch" && Math.min(w, h) < TABLET) {
    // Whole scales, but where that loses much: a phone lying down with the browser's bars has the height of 1.8 of them.
    const u = Math.min(w / 640, h / 360);
    return { u: Math.floor(u * dpr) < 0.85 * u * dpr ? u : 0, round };
  }
  // A tablet: 1, a button of some 11 mm. A computer: with the window's height, never under 1 nor over twice.
  return { u: Math.min(kind === "touch" ? 1 : Math.max(1, Math.min(2, h / 860)), w / 640, h / 360), round };
}

/** A clientX, clientY on the page: turned a quarter clockwise when upright (index.html), pageH being its height, the screen's width. */
export const pageXY = (x, y, turned, pageH) => (turned ? [y, pageH - x] : [x, y]);

const KEYS = {
  KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  Space: "punch", KeyM: "map", KeyE: "act", Enter: "act", NumpadEnter: "act", Escape: "back",
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [[`Digit${n}`, n], [`Numpad${n}`, n]])),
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
