// The look the card and the talk share (and the panels may take later): colours, panel, gold and glass buttons, hearts, the
// ring of a face. Plain functions over a 2D context; each leaves it as it found it where it matters (clip, smoothing).
export const GOLD = "#ffd34d", INK = "#1a1203", TEXT = "#ffffff", SOFT = "#aeb9d2", BRIGHT = "#e9eefb", GREY_RING = "#7f8aa5";
export const HEART = "#ff5a72", EMPTY = "rgba(255,255,255,0.19)", CHIP = "rgba(255,255,255,0.07)";
export const MOOD_COLOURS = { sad: "#7ab8ff", angry: "#ff6b6b", scared: "#ffe58a", happy: "#d6ee6b" };
export const PANEL_END = "#0a0e19";
export const font = (px, bold = false) => `${bold ? "bold " : ""}${px}px sans-serif`;

/** The path of a box with round corners. */
export function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function gradient(ctx, y0, y1, ...stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
  return g;
}

const fillRound = (ctx, x, y, w, h, r, fill) => { round(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); };

export function goldButton(ctx, x, y, w, h, r = 8, down = false) {
  fillRound(ctx, x, y + 2, w, h, r, "rgba(255,179,0,0.28)"); // its glow, without a blur
  fillRound(ctx, x, y, w, h, r, down ? "#e09a00" : gradient(ctx, y, y + h, 0, "#ffe27a", 0.55, "#ffc21f", 1, "#f0a500"));
  ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fillRect(x + r, y + 1, w - 2 * r, 1);
}

export function glassButton(ctx, x, y, w, h, r = 8, down = false) {
  fillRound(ctx, x, y, w, h, r, down ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.11)");
  ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1; ctx.stroke();
}

function heart(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x + s / 2, y + s * 0.92);
  ctx.bezierCurveTo(x - s * 0.3, y + s * 0.42, x + s * 0.1, y - s * 0.12, x + s / 2, y + s * 0.24);
  ctx.bezierCurveTo(x + s * 0.9, y - s * 0.12, x + s * 1.3, y + s * 0.42, x + s / 2, y + s * 0.92);
  ctx.fill();
}

export const HEARTS = 3;
/** Three hearts from (x, y), `full` of them red. The one of index `beat` is drawn `scale` times as large. */
export function hearts(ctx, x, y, size, full, beat = -1, scale = 1) {
  for (let i = 0; i < HEARTS; i++) {
    const s = i === beat ? size * scale : size;
    ctx.fillStyle = i < full ? HEART : EMPTY;
    heart(ctx, x + i * (size + 3) - (s - size) / 2, y - (s - size) / 2, s);
  }
}

/** A face in its ring, a circle of radius r at (cx, cy). face: a picture, or null for a plain silhouette. colour: one, or
 *  [top, bottom] for a ring of two halves. */
export function portrait(ctx, cx, cy, r, colour, face, ring = 2) {
  const d = 2 * r;
  const disc = (radius, fill, from = 0, to = 2 * Math.PI) => { ctx.beginPath(); ctx.arc(cx, cy, radius, from, to); ctx.fillStyle = fill; ctx.fill(); };
  if (Array.isArray(colour)) { disc(r + ring, colour[0], Math.PI, 2 * Math.PI); disc(r + ring, colour[1], 0, Math.PI); }
  else disc(r + ring, colour);
  ctx.save();
  disc(r, gradient(ctx, cy - r, cy + r, 0, "#5b6b8c", 1, "#1c2438"));
  ctx.clip();
  if (face) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(face, cx - r - d * 0.06, cy - r + d * 0.04, d * 1.12, d * 1.12);
  } else {
    disc(r * 0.4, "#8e9ab5"); // head, then shoulders
    ctx.beginPath(); ctx.arc(cx, cy + r * 1.15, r * 0.72, 0, 2 * Math.PI); ctx.fill();
  }
  ctx.restore();
}

// The band a talk is in, over the whole width: its measures, shared by the neighbours' and the police's.
export const NARROW = 520, BAND_MAX = 800, BOTTOM = 10, SHADE = 48; // NARROW: under it, a smaller face and letters; SHADE: how far over the box the dark begins
export function bandOf(viewW) {
  const narrow = viewW < NARROW, margin = narrow ? 10 : 26, faceD = narrow ? 60 : 84;
  const w = Math.min(BAND_MAX, viewW - 2 * margin), x = (viewW - w) / 2;
  return { narrow, x, w, faceD, textX: x + faceD + 16, textW: w - faceD - 16, line: font(narrow ? 15 : 17), lineH: narrow ? 19 : 22 };
}
/** The dark that rises from the bottom edge under what starts at `top`. */
export function shade(ctx, viewW, viewH, top) {
  const y = Math.max(0, top - SHADE), stop = Math.min(0.9, (top - y + 12) / (viewH - y));
  ctx.fillStyle = gradient(ctx, y, viewH, 0, "rgba(7,11,22,0)", stop, "rgba(7,11,22,0.82)", 1, "rgba(7,11,22,0.96)");
  ctx.fillRect(0, y, viewW, viewH - y);
}
export const NAME = font(13, true);
/** A name in gold capitals, centred on y; NAME is the font to measure it with. */
export function title(ctx, text, x, y) {
  ctx.font = NAME; ctx.fillStyle = GOLD; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), x, y);
}

export const STARS = 5;
/** Five stars from (x, y), their top left, `lit` of them gold. */
export function stars(ctx, x, y, size, lit) {
  for (let i = 0; i < STARS; i++) {
    const cx = x + size / 2 + i * (size + 2), cy = y + size / 2;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = k * Math.PI / 5, d = size / 2 * (k % 2 ? 0.45 : 1);
      ctx[k ? "lineTo" : "moveTo"](cx + d * Math.sin(a), cy - d * Math.cos(a));
    }
    ctx.closePath();
    ctx.fillStyle = i < lit ? GOLD : EMPTY; ctx.fill();
  }
}

/** The door of who leaves, its middle at (cx, cy), size across. */
export function door(ctx, cx, cy, size) {
  const k = size / 16, x = cx - 12 * k, y = cy - 12 * k, to = (a, b) => ctx.lineTo(x + a * k, y + b * k), at = (a, b) => ctx.moveTo(x + a * k, y + b * k);
  ctx.strokeStyle = TEXT; ctx.lineWidth = 1.5;
  ctx.beginPath();
  at(14, 4); to(20, 4); to(20, 20); to(14, 20);
  at(9, 8); to(5, 12); to(9, 16);
  at(5, 12); to(16, 12);
  ctx.stroke();
}
