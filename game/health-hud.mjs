// The corner of the #ui canvas: Kino's face with his health as a ring round it. Pure drawing.
/** What the corner takes from the top left, his money and his stars included (purse.mjs, stars-hud.mjs): keep clear of it. */
export const CORNER = { w: 150, h: 56 };
/** What the minimap and its box take, top right (minimap.mjs). */
export const MAP_CORNER = { w: 156, h: 192 };
export const COLOURS = ['#4caf50', '#f5c518', '#e53935', '#ffffff']; // of a foe's bar (fight-hud.mjs)
export const colourIndex = (frac, blink) => (blink ? 3 : frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2);

const D = 48, RING = 4.5, FLASH_MS = 250, BEAT_MS = 1000, TICK = 100;
const BEAT = [1, 2, 3, 2, 1], FLASH = 4; // glow: 0 none, 1 to 3 the beat's, FLASH a blow's

// Green, amber from half down, red from a quarter down, each running into the next; one string a percent.
const STOPS = [[0, 255, 82, 82], [0.25, 255, 82, 82], [0.31, 255, 184, 46], [0.5, 255, 184, 46], [0.6, 107, 229, 133], [1, 107, 229, 133]];
export const RING_COLOURS = Array.from({ length: 101 }, (_, p) => {
  const f = p / 100, i = STOPS.findIndex((s) => s[0] >= f), [a0, ...a] = STOPS[Math.max(0, i - 1)], [b0, ...b] = STOPS[i];
  const k = b0 > a0 ? (f - a0) / (b0 - a0) : 0;
  return `#${a.map((v, c) => Math.round(v + (b[c] - v) * k).toString(16).padStart(2, '0')).join('')}`;
});

// Keys are cached so the per-frame check allocates nothing after warm-up.
const keys = [];
let glow = 0, last = Infinity, flashAt = -Infinity, blinkAt = -Infinity;
/** What is shown, to tell when to paint again; every frame. ms: a clock, for the blow's flash and the beat of little health. */
export function meterKey(value, max, blink, ms = 0) {
  const frac = Math.min(1, Math.max(0, value / max)), pct = Math.round(frac * 100);
  if (value <= last - 1) flashAt = ms;
  last = value;
  if (blink) blinkAt = ms;
  // No beat while he blinks: the two together would repaint too often.
  glow = ms - flashAt < FLASH_MS ? FLASH : frac > 0 && frac < 0.25 && ms - blinkAt > 2 * TICK ? BEAT[Math.floor(ms % BEAT_MS / TICK)] ?? 0 : 0;
  return (keys[(pct * 5 + glow) * 2 + (blink ? 1 : 0)] ??= `${pct}:${glow}:${blink ? 1 : 0}`);
}

function circle(ctx, x, y, r, from = 0, to = 2 * Math.PI) { ctx.beginPath(); ctx.arc(x, y, r, from, to); }

/** The face in its ring, D across with its corner at (x, y). The ring holds value / max, clockwise from the top. */
export function drawHealthMeter(ctx, x, y, value, max, face, blink) {
  const frac = Math.min(1, Math.max(0, value / max)), r = D / 2, cx = x + r, cy = y + r, mid = r - RING / 2;
  ctx.save();
  circle(ctx, cx, cy + 2, r); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
  if (glow) {
    circle(ctx, cx, cy, r + 1);
    ctx.strokeStyle = glow === FLASH ? 'rgba(255,255,255,0.75)' : `rgba(255,82,82,${0.25 * glow})`; ctx.lineWidth = glow === FLASH ? 4 : 1 + glow; ctx.stroke();
  }
  circle(ctx, cx, cy, r); ctx.fillStyle = 'rgba(10,14,25,0.92)'; ctx.fill();
  ctx.lineWidth = RING;
  circle(ctx, cx, cy, mid); ctx.strokeStyle = 'rgba(255,255,255,0.17)'; ctx.stroke();
  if (frac > 0) {
    circle(ctx, cx, cy, mid, -Math.PI / 2, (2 * frac - 0.5) * Math.PI);
    ctx.strokeStyle = blink ? '#ffffff' : RING_COLOURS[Math.round(frac * 100)]; ctx.stroke();
  }
  const inner = r - RING - 1.8;
  circle(ctx, cx, cy, inner); ctx.fillStyle = '#2f7de1'; ctx.fill();
  if (face) {
    ctx.clip();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(face, cx - inner, cy - inner, 2 * inner, 2 * inner);
  }
  ctx.restore();
}

const HAIR = [58, 42, 34], SHIRT = [92, 96, 106]; // as drawn in his sheet (make_web_icons.py)
const share = (mark) => Math.min(1, Math.max(0, 3 * mark / 40));
function paint(d, i, k, light, colour) { for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - k) + Math.min(255, light * colour[c]) * k; }

const FACE = { x: 576, y: 0, s: 144 }; // in sprites/rob.png (tools/cut_fist.py)

/** His face of the sheet onto canvas, its green shirt and red hair in what he wears. colours: outfit.mjs's, or null. */
export function paintFace(canvas, sheet, colours) {
  const g = canvas.getContext('2d', { willReadFrequently: true }), { width: w, height: h } = canvas;
  g.clearRect(0, 0, w, h);
  g.drawImage(sheet, FACE.x, FACE.y, FACE.s, FACE.s, 0, 0, w, h);
  const all = g.getImageData?.(0, 0, w, h);
  if (!all) return;
  const d = all.data, hair = colours?.hair ?? HAIR, top = colours?.top ?? SHIRT;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], green = d[i + 1], b = d[i + 2], shirt = share(green - Math.max(r, b)), red = share(0.55 * r - Math.max(green, b)); // skin has twice the green of such a red
    if (shirt) paint(d, i, shirt, green / 190, top);
    if (red) paint(d, i, red, r / 235, hair);
  }
  g.putImageData(all, 0, 0);
}
