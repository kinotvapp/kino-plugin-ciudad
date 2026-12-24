// The card of the person the player taps, on the #ui canvas: their lines above their head, and how they feel.
import { MOODS } from "./vehicles.mjs";

const TAP_MS = 300, TAP_MOVE = 10, OPEN_MS = 6000;
const MIN_W = 150, MAX_W = 270, PORTRAIT_W = 300, PAD = 8, NAME_H = 17, LINE_H = 14, RADIUS = 8, MARGIN = 6, BEAK = 6;
const BUTTON_H = 44, SIDE = 20; // thumb high; SIDE: clear of the person beside them
const SIGN_W = 12, SIGN_H = SIGN_W * 38 / 32, SIGN_ROOM = SIGN_W + 3;
// The corners where the thumb walks and where the fist button is (fight-hud.mjs).
const THUMB = 130, FIST = 76;
const HUD_W = 172, HUD_H = 28; // the meter and the money, top left (main.js)
const PANEL = "rgba(16,19,28,0.92)", BORDER = "rgba(255,255,255,0.2)";
const MOOD_COLOURS = { sad: "#7ab8ff", angry: "#ff6b6b", scared: "#ffe58a", happy: "#d6ee6b" };
const fontOf = (i) => (i ? "11px sans-serif" : "bold 13px sans-serif");

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function cut(ctx, s, max) {
  if (ctx.measureText(s).width <= max) return s;
  const chars = Array.from(s);
  while (chars.length && ctx.measureText(`${chars.join("").trimEnd()}…`).width > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

// "Name Surname Surname, 50 años": the second surname goes before any letter does, and the age never goes.
function cutName(ctx, s, max) {
  if (ctx.measureText(s).width <= max) return s;
  const at = s.lastIndexOf(", ");
  if (at < 0) return cut(ctx, s, max);
  const words = s.slice(0, at).split(" "), age = s.slice(at);
  if (words.length > 2) words.pop();
  return cut(ctx, words.join(" "), max - ctx.measureText(age).width) + age;
}

// A line too wide goes on in a second one, from a space; what still does not fit is cut.
function wrap(ctx, s, max) {
  const words = s.split(" ");
  let n = words.length;
  while (n > 1 && ctx.measureText(words.slice(0, n).join(" ")).width > max) n--;
  const rest = words.slice(n).join(" ");
  return rest ? [cut(ctx, words.slice(0, n).join(" "), max), cut(ctx, rest, max)] : [cut(ctx, s, max)];
}

/**
 * personAt(viewX, viewY) -> id or -1; lines(id) -> { card: [name, ...], mood: kind or null }, the mood's line being the second.
 * A tap is a finger that no control registered before this one has claimed. image: sprites/sheet.png, for the mood's sign.
 * action: { label, can(id), run(id) }: a button under the lines while can; its finger is claimed, and the card closes.
 */
export function createCard({ pointers, visible = () => true, personAt, lines, onOpen, image, action }) {
  const taps = new Map(); // finger id -> { x, y, at }
  const box = { x: 0, y: 0, w: 0, h: 0 };
  let id = -1, text = null, shown = null, mood = null, cutAt = 0, placed = false, dirty = false;
  let clock = 0, openFor = 0, px = 0, py = 0, head = 0, kx = -999, ky = -999, able = false;

  const close = () => {
    if (id === -1) return;
    able = false; id = -1; text = shown = null; placed = false; dirty = true; box.w = box.h = 0;
  };
  const open = (who) => {
    const got = lines(who);
    if (!got?.card?.length) return close();
    id = who; able = !!action?.can(who); text = got.card.slice(); shown = []; mood = got.mood ?? null; cutAt = 0; placed = false; dirty = true; openFor = 0; box.w = box.h = 0;
    onOpen?.(who);
  };
  const tapped = (x, y) => {
    // On the card itself: whoever stands behind it is not seen.
    if (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) return close();
    const who = personAt(x, y);
    if (who === -1 || who === id) close(); else open(who);
  };

  const run = () => { const who = id; close(); action.run(who); };
  // It only watches: claiming nothing, the stick and the buttons get their fingers as before.
  const onButton = (q) => able && placed && q.x >= box.x && q.x < box.x + box.w && q.y >= box.y + box.h - PAD - BUTTON_H && q.y < box.y + box.h;
  const offs = [
    pointers.onDown((q) => {
      if (q.claimed || !visible() || !onButton(q)) return;
      q.claimed = true;
      run();
    }),
    pointers.onDown((q) => { if (!q.claimed && visible()) taps.set(q.id, { x: q.x, y: q.y, at: clock }); }),
    pointers.onMove((q) => {
      const t = taps.get(q.id);
      if (t && Math.hypot(q.x - t.x, q.y - t.y) > TAP_MOVE) taps.delete(q.id);
    }),
    pointers.onUp((q) => {
      const t = taps.get(q.id);
      if (!t) return;
      taps.delete(q.id);
      if (!q.cancelled && visible() && clock - t.at <= TAP_MS && Math.hypot(q.x - t.x, q.y - t.y) <= TAP_MOVE) tapped(t.x, t.y);
    }),
  ];

  function measure(ctx, max) {
    let widest = 0;
    shown.length = 0; // [row, which line of text]
    for (let i = 0; i < text.length; i++) {
      const sign = i === 1 && mood ? SIGN_ROOM : 0, room = max - 2 * PAD - sign;
      ctx.font = fontOf(i);
      for (const row of i ? wrap(ctx, text[i], room) : [cutName(ctx, text[i], room)]) {
        shown.push([row, i]);
        widest = Math.max(widest, ctx.measureText(row).width + sign);
      }
    }
    box.w = clamp(Math.ceil(widest) + 2 * PAD, MIN_W, max);
    box.h = 2 * PAD + NAME_H + (shown.length - 1) * LINE_H + (able ? BUTTON_H + PAD : 0);
    cutAt = max;
  }

  function layout(viewW, viewH) {
    const { w, h } = box, maxX = viewW - MARGIN - w, maxY = viewH - MARGIN - h;
    let x = clamp(px - w / 2, MARGIN, maxX), y = head - BEAK - h;
    if (y < MARGIN) y = 2 * py - head + BEAK; // below their feet
    // No room above or below, or Kino is there: beside them, from the top, on the side he is not on.
    const hides = (x2, y2) => kx + SIDE > x2 && kx - SIDE < x2 + w && ky + SIDE > y2 && ky - SIDE < y2 + h, from = (x2) => (x2 < HUD_W ? HUD_H : MARGIN);
    if ((y > maxY && head - BEAK - h < MARGIN) || hides(x, y)) {
      const sides = [px + SIDE, px - SIDE - w, kx + SIDE, kx - SIDE - w].filter((x2) => x2 >= MARGIN && x2 <= maxX && (x2 >= px + SIDE || x2 + w <= px - SIDE));
      x = sides.find((x2) => !hides(x2, from(x2))) ?? sides[0] ?? x; y = from(x);
    }
    y = clamp(y, MARGIN, maxY);
    const above = y + h <= py;
    if (x < THUMB && y + h > viewH - THUMB) { if (above) y = viewH - THUMB - h - BEAK; else x = THUMB; }
    if (x + w > viewW - FIST && y + h > viewH - FIST) { if (above) y = viewH - FIST - h - BEAK; else x = viewW - FIST - w; }
    box.x = Math.round(clamp(x, MARGIN, maxX)); box.y = Math.round(clamp(y, MARGIN, maxY));
  }

  // One outline for the panel and its beak, so the border goes round both.
  function outline(ctx) {
    const { x, y, w, h } = box, r = x + w, b = y + h;
    const tip = clamp(px, x + RADIUS + BEAK, r - RADIUS - BEAK), beside = px < x - SIDE / 2 || px > r + SIDE / 2;
    ctx.beginPath();
    ctx.moveTo(x + RADIUS, y);
    if (y >= py && !beside) { ctx.lineTo(tip - BEAK, y); ctx.lineTo(tip, y - BEAK); ctx.lineTo(tip + BEAK, y); }
    ctx.arcTo(r, y, r, b, RADIUS);
    ctx.arcTo(r, b, x, b, RADIUS);
    if (b <= py && !beside) { ctx.lineTo(tip + BEAK, b); ctx.lineTo(tip, b + BEAK); ctx.lineTo(tip - BEAK, b); }
    ctx.arcTo(x, b, x, y, RADIUS);
    ctx.arcTo(x, y, r, y, RADIUS);
    ctx.closePath();
  }

  return {
    get id() { return id; },
    get dirty() { return dirty; },
    update(dt) {
      clock += dt;
      if (id !== -1 && ((openFor += dt) >= OPEN_MS || !visible())) close();
      if (id !== -1 && action && action.can(id) !== able) {
        able = !able; cutAt = 0; dirty = true;
        if (able) onOpen?.(id); // whoever was crossing stops as soon as they can be talked to
      }
    },
    /** Where the person is on the screen: their centre and the top of their head; and Kino's centre. */
    place(viewX, viewY, headY, kinoX = kx, kinoY = ky) {
      if (id === -1) return;
      if (placed && Math.abs(viewX - px) < 1 && Math.abs(viewY - py) < 1 && Math.abs(headY - head) < 1 && Math.abs(kinoX - kx) < 1 && Math.abs(kinoY - ky) < 1) return;
      px = viewX; py = viewY; head = headY; kx = kinoX; ky = kinoY; placed = true; dirty = true;
    },
    hide: close,
    /** For the keys: the button under the lines, or null. */
    get act() { return able && placed && visible() ? { x: box.x, y: box.y, go: run } : null; },
    draw(ctx, viewW, viewH) {
      dirty = false;
      if (id === -1 || !placed || !visible()) return;
      ctx.save();
      const max = Math.min(viewH > viewW ? PORTRAIT_W : MAX_W, viewW - 2 * MARGIN);
      if (max !== cutAt) measure(ctx, max);
      layout(viewW, viewH);
      outline(ctx);
      ctx.fillStyle = PANEL; ctx.fill();
      ctx.strokeStyle = BORDER; ctx.lineWidth = 1; ctx.stroke();
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      let y = box.y + PAD;
      for (let k = 0; k < shown.length; k++) {
        const [row, i] = shown[k], lh = i ? LINE_H : NAME_H, felt = i === 1 && mood;
        let x = box.x + PAD;
        if (felt && k === 1 && image && MOODS[mood]) {
          const s = MOODS[mood];
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(image, s.x, s.y, s.w, s.h, x, y + (lh - SIGN_H) / 2, SIGN_W, SIGN_H);
        }
        if (felt) x += SIGN_ROOM;
        ctx.font = fontOf(i);
        ctx.fillStyle = felt ? MOOD_COLOURS[mood] ?? "#ffffff" : i ? "#d5d9e4" : "#ffffff";
        ctx.fillText(row, x, y + lh / 2);
        y += lh;
      }
      if (able) {
        const top = box.y + box.h - PAD - BUTTON_H;
        ctx.fillStyle = "#2f7de1"; ctx.fillRect(box.x + PAD, top, box.w - 2 * PAD, BUTTON_H);
        ctx.font = fontOf(0); ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
        ctx.fillText(action.label, box.x + box.w / 2, top + BUTTON_H / 2);
      }
      ctx.restore();
    },
    dispose() { offs.forEach((f) => f()); taps.clear(); },
  };
}
