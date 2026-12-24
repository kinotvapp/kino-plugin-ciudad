// Where fighters stand so that the drawn fist reaches the body (no DOM, no GL): side by side, one left, one right. Distances in units.
import { KINO_SIZE } from "./camera.mjs";

// How large people are drawn, of the 32 units a lot was first measured at: what belongs to a body goes by it.
export const BODY = KINO_SIZE / 32;
export const GAP = 14 * BODY, DEPTH = 2 * BODY; // side by side: apart left to right, and at most this much nearer the camera
const HOLD_MS = 50; // the contact is held this long
const BACK_MS = 60; // from the contact until whoever is hit is farthest back

/** (dx, dy) from one to the other: are they side by side? */
export function placed(dx, dy) { const a = Math.abs(dx); return a >= 10 * BODY && a <= 20 * BODY && Math.abs(dy) <= 3 * BODY; }
/** -1 or 1: the side dx is on; about straight above or below, `last`, or 1. */
export const sideOf = (dx, last = 0) => (Math.abs(dx) < 6 * BODY ? last || 1 : Math.sign(dx));
/** The spot on that side of (x, y) for whoever is dy below it, written to `out`. */
export function spotBeside(x, y, dy, side, out) {
  out.x = x + side * GAP;
  out.y = y + Math.max(-DEPTH, Math.min(DEPTH, dy));
  return out;
}
/** 0 to 1: how far into a blow of `total` ms that connects at `lands` the fighter is thrown forward. */
export function thrust(ms, lands, total) {
  if (ms <= 0 || ms >= total) return 0;
  return ms < lands ? ms / lands : ms <= lands + HOLD_MS ? 1 : (total - ms) / (total - lands - HOLD_MS);
}
/** 0 to 1: how far back whoever was hit is, `ms` after the contact, in place again at `total`. */
export function recoil(ms, total) {
  if (ms <= 0 || ms >= total) return 0;
  return ms < BACK_MS ? ms / BACK_MS : (total - ms) / (total - BACK_MS);
}
