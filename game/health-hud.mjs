// Kino's health meter for the #ui canvas: his face, then a TV-battery bar with a nub on the right. Pure drawing.
export const COLOURS = ['#4caf50', '#f5c518', '#e53935', '#ffffff'];
const W = 60, H = 16, PAD = 2;

export const colourIndex = (frac, blink) => (blink ? 3 : frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2);

/** Face 20x20 at (x, y), battery 60x16 beside it, filled left to right with value / max. */
export function drawHealthMeter(ctx, x, y, value, max, face, blink) {
  const frac = Math.min(1, Math.max(0, value / max)), bx = x + 24, by = y + 2;
  ctx.drawImage(face, x, y, 20, 20);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(bx, by, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(bx + W, by + 4, 3, 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, W - 1, H - 1);
  if (frac > 0) { ctx.fillStyle = COLOURS[colourIndex(frac, blink)]; ctx.fillRect(bx + PAD, by + PAD, (W - 2 * PAD) * frac, H - 2 * PAD); }
  ctx.restore();
}

// Keys are cached per (percentage, colour) so the per-frame check allocates nothing after warm-up.
const keys = [];
export function meterKey(value, max, blink) {
  const frac = Math.min(1, Math.max(0, value / max)), pct = Math.round(frac * 100), ci = colourIndex(frac, blink);
  const i = pct * 4 + ci;
  return (keys[i] ??= `${pct}:${COLOURS[ci]}`);
}
