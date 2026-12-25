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

// The panels where something is chosen (shopping.mjs, movies.mjs): a dimmed street, a box of dark glass, its head and its cards.
export const BAD = "#ff8a8a", UP = "#7dff9b", OFF_TEXT = "#8c97b3";

export function glass(ctx, x, y, w, h, r = 15) {
  fillRound(ctx, x, y + 3, w, h, r, "rgba(0,0,0,0.3)"); // its shadow, without a blur
  fillRound(ctx, x, y, w, h, r, gradient(ctx, y, y + h, 0, "rgba(20,26,43,0.96)", 1, PANEL_END));
  ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(x + r, y + 1, w - 2 * r, 1);
}
export function dimmed(ctx, viewW, viewH) { ctx.fillStyle = "rgba(5,8,15,0.55)"; ctx.fillRect(0, 0, viewW, viewH); }

/** A round button of radius r with a sign in it (close, back): what a finger hits is the caller's. */
export function roundButton(ctx, cx, cy, sign, r = 16) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fillStyle = "rgba(255,255,255,0.11)"; ctx.fill();
  ctx.font = font(22); ctx.fillStyle = TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(sign, cx, cy + 1);
}

/** A pill with words, its right end at `right`; returns its left end. */
export function pill(ctx, right, cy, words, colour = GOLD) {
  ctx.font = font(14, true);
  const w = Math.ceil(ctx.measureText(words).width) + 24;
  fillRound(ctx, right - w, cy - 14, w, 28, 14, "rgba(255,255,255,0.09)");
  ctx.fillStyle = colour; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(words, right - w / 2, cy + 1);
  return right - w;
}

export function itemCard(ctx, x, y, w, h) {
  fillRound(ctx, x, y, w, h, 11, "rgba(255,255,255,0.07)");
  ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1; ctx.stroke();
}

/** A picture of side s from (x, y), in its soft light; faint when off. picture: a canvas, or null. */
export function shownPicture(ctx, picture, x, y, s, off = false) {
  if (!picture) return;
  const g = ctx.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * 0.8);
  g.addColorStop(0, "rgba(255,255,255,0.13)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(x - s * 0.3, y, s * 1.6, s);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (off) ctx.globalAlpha *= 0.45;
  ctx.drawImage(picture, x, y, s, s);
  ctx.restore();
}

/** The button with a price in a card: gold, or grey when it cannot be had now. */
export function priceButton(ctx, x, y, w, h, words, on = true) {
  if (on) goldButton(ctx, x, y, w, h, 8); else fillRound(ctx, x, y, w, h, 8, "rgba(255,255,255,0.09)");
  ctx.font = font(14, true); ctx.fillStyle = on ? INK : OFF_TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(words, x + w / 2, y + h / 2 + 1);
}

// What is always on the screen: the corner's capsules, the street's sign, the round buttons and their labels, the thumb's circle.
export const GLASS = "rgba(10,14,25,0.82)";

export function capsule(ctx, x, y, w, h) {
  fillRound(ctx, x, y + 2, w, h, h / 2, "rgba(0,0,0,0.25)");
  fillRound(ctx, x, y, w, h, h / 2, GLASS);
  ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 1; ctx.stroke();
}

const circle = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); };

/** The disc of a round button of radius r; lit: the one of the moment, ringed in gold. */
export function orb(ctx, x, y, r, lit = false) {
  circle(ctx, x, y + 2, r - 1); ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fill();
  if (lit) { circle(ctx, x, y, r + 1.5); ctx.strokeStyle = "rgba(255,179,0,0.35)"; ctx.lineWidth = 3; ctx.stroke(); }
  circle(ctx, x, y, r - 1); ctx.fillStyle = "rgba(10,14,25,0.74)"; ctx.fill();
  ctx.strokeStyle = lit ? GOLD : "rgba(255,255,255,0.4)"; ctx.lineWidth = lit ? 2 : 1.5; ctx.stroke();
}

/** The words of a round button, their right end at `right`. */
export function label(ctx, right, cy, words, colour = TEXT) {
  ctx.font = font(12, true);
  const w = ctx.measureText(words).width + 20;
  capsule(ctx, right - w, cy - 12, w, 24);
  ctx.fillStyle = colour; ctx.textAlign = "right"; ctx.textBaseline = "middle";
  ctx.fillText(words, right - 10, cy + 1);
}

/** kit/touch.mjs's floating joystick, in the same glass. */
export function thumb(ctx, s) {
  if (!s.visible || !s.active) return;
  ctx.save();
  circle(ctx, s.x, s.y, s.radius); ctx.fillStyle = "rgba(10,14,25,0.3)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; ctx.stroke();
  circle(ctx, s.x + s.dx * s.radius, s.y + s.dy * s.radius, s.radius * 0.4); ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.fill();
  ctx.restore();
}
