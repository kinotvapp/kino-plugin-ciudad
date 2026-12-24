// How badly Kino is wanted, as stars under his health and his money (#ui canvas): as many lit as the police's heat, of five. They
// blink while nobody is after him, for then they go out one by one. Pure drawing.
export const STARS = 5;
const X = 16, Y = 37, STEP = 17, R = 7.5, BLINK_MS = 450; // under the meter (health-hud.mjs) and the money (purse.mjs)
const LIT = "#f5c518", RIM = "#1b1b20", OFF = "rgba(0,0,0,0.45)";

/** What is shown, to tell when to paint again: heat, and whether this is the dark half of a blink. */
export const starsKey = (heat, state, ms) => (heat > 0 ? heat * 2 + (state === "calm" && Math.floor(ms / BLINK_MS) % 2) : 0);

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = k * Math.PI / 5, d = k % 2 ? r * 0.45 : r;
    ctx[k ? "lineTo" : "moveTo"](x + d * Math.sin(a), y - d * Math.cos(a));
  }
  ctx.closePath();
}

/** key: starsKey's. Nothing while he is not wanted. */
export function drawStars(ctx, key) {
  if (!key) return;
  const heat = key >> 1, dim = key & 1;
  ctx.save();
  ctx.lineJoin = "round";
  for (let i = 0; i < STARS; i++) {
    const lit = i < heat;
    star(ctx, X + i * STEP, Y, R);
    ctx.globalAlpha = lit && dim ? 0.4 : 1;
    ctx.lineWidth = 2.5; ctx.strokeStyle = lit ? RIM : OFF; ctx.stroke();
    ctx.fillStyle = lit ? LIT : OFF; ctx.fill();
  }
  ctx.restore();
}
