// How badly Kino is wanted, as stars in a capsule under his money (#ui canvas): as many lit as the police's heat, of five. They
// blink while nobody is after him, for then they go out one by one. The capsule slides in and out. Pure drawing.
import { GOLD, capsule } from "./ui-look.mjs";

export const STARS = 5;
export const SLIDE_MS = 200;
const X = 56, Y = 31, W = 74, H = 19, STEP = 13.5, R = 6, BLINK_MS = 450, STEPS = 4; // under the money (purse.mjs)
const OFF = "rgba(255,255,255,0.2)", SOFT = "rgba(255,179,0,0.3)";

let wanted = 0, on = false, out = 0, since = -Infinity, from = 0; // out: how far the capsule has come, 0 to STEPS; wanted: the heat it shows
/** What is shown, to tell when to paint again: how far the capsule is out, the heat, and whether this is the dark half of a blink. */
export function starsKey(heat, state, ms) {
  if (heat > 0 !== on) { on = heat > 0; since = ms; from = out; }
  if (heat > 0) wanted = heat;
  const gone = Math.floor(Math.abs(ms - since) / (SLIDE_MS / STEPS));
  out = on ? Math.min(STEPS, from + gone + 1) : Math.max(0, from - gone - 1);
  if (!out) return (wanted = 0);
  if (!on) return out * 16 + wanted * 2;
  return out * 16 + wanted * 2 + (state === "calm" && Math.floor(ms / BLINK_MS) % 2);
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = k * Math.PI / 5, d = k % 2 ? r * 0.47 : r;
    ctx[k ? "lineTo" : "moveTo"](x + d * Math.sin(a), y - d * Math.cos(a));
  }
  ctx.closePath();
}

/** key: starsKey's. Nothing while he is not wanted. */
export function drawStars(ctx, key) {
  if (!key) return;
  const step = key >> 4, heat = (key >> 1) & 7, dim = key & 1, x = X - (STEPS - step) * 5, cy = Y + H / 2;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.globalAlpha = step / STEPS;
  capsule(ctx, x, Y, W, H);
  for (let i = 0; i < STARS; i++) {
    const lit = i < heat, cx = x + 10 + i * STEP;
    ctx.globalAlpha = step / STEPS * (lit && dim ? 0.4 : 1);
    star(ctx, cx, cy, R);
    if (lit) { ctx.lineWidth = 3; ctx.strokeStyle = SOFT; ctx.stroke(); } // its glow, without a blur
    ctx.fillStyle = lit ? GOLD : OFF; ctx.fill();
  }
  ctx.restore();
}
