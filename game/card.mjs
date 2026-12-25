// The card of the person the player taps, on the #ui canvas: their face, name, a line under it, how well Kino knows them,
// what is up with them today, and the button to talk. It floats above their head.
import { BRIGHT, CHIP, font, goldButton, gradient, GREY_RING, hearts, INK, MOOD_COLOURS, PANEL_END, portrait, round, SOFT, TEXT } from "./ui-look.mjs";

export const GREET = { es: "Saludar", en: "Say hello" }, TALK = { es: "Hablar", en: "Talk" };
const TAP_MS = 300, TAP_MOVE = 10, OPEN_MS = 6000;
const MIN_W = 200, MAX_W = 290, PAD = 10, RADIUS = 12, MARGIN = 6, BEAK = 7;
const BUTTON_H = 44, SIDE = 20; // thumb high; SIDE: clear of the person beside them
const FACE_R = 26, HEAD_H = 56, GAP = 10, HEART = 9, DAY_H = 15, DAY_PAD = 6, DOT = 20; // DOT: of the chip, before its text
const NAME = font(15, true), UNDER = font(12), DAY = font(12), BUTTON = font(14, true);
// The corners where the thumb walks and where the fist button is (fight-hud.mjs).
const THUMB = 130, FIST = 76;
const HUD_W = 172, HUD_H = 28; // the meter and the money, top left (main.js)

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function cut(ctx, s, max) {
  if (ctx.measureText(s).width <= max) return s;
  const chars = Array.from(s);
  while (chars.length && ctx.measureText(`${chars.join("").trimEnd()}…`).width > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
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
 * personAt(viewX, viewY) -> id or -1; lines(id) -> { card: { name, under, day, hearts }, mood: kind or null }, as people.mjs's card().
 * A tap is a finger that no control registered before this one has claimed. face(id): their picture, or null for a silhouette.
 * action: { label(card), can(id), run(id) }: a button under the lines while can; its finger is claimed, and the card closes.
 */
export function createCard({ pointers, visible = () => true, personAt, lines, onOpen, face = () => null, action }) {
  const taps = new Map(); // finger id -> { x, y, at }
  const box = { x: 0, y: 0, w: 0, h: 0 };
  let id = -1, info = null, shown = null, mood = null, cutAt = 0, placed = false, dirty = false;
  let clock = 0, openFor = 0, px = 0, py = 0, head = 0, kx = -999, ky = -999, able = false;

  const close = () => {
    if (id === -1) return;
    able = false; id = -1; info = shown = null; placed = false; dirty = true; box.w = box.h = 0;
  };
  const open = (who) => {
    const got = lines(who);
    if (!got?.card) return close();
    id = who; able = !!action?.can(who); info = got.card; shown = {}; mood = got.mood ?? null; cutAt = 0; placed = false; dirty = true; openFor = 0; box.w = box.h = 0;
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
    const wide = (f, t) => { ctx.font = f; return ctx.measureText(t).width; };
    const headX = 2 * FACE_R + 4 + GAP, room = max - 2 * PAD - headX;
    ctx.font = NAME; shown.name = cut(ctx, info.name, room);
    ctx.font = UNDER; shown.under = info.under ? cut(ctx, info.under, room) : "";
    ctx.font = DAY; shown.day = info.day ? wrap(ctx, info.day, max - 2 * PAD - DOT - 8) : [];
    shown.label = able ? action.label(info) : "";
    const widest = Math.max(headX + Math.max(wide(NAME, shown.name), wide(UNDER, shown.under), 3 * (HEART + 3)),
      ...shown.day.map((row) => DOT + 8 + wide(DAY, row)), able ? wide(BUTTON, shown.label) + 32 : 0);
    box.w = clamp(Math.ceil(widest) + 2 * PAD, Math.min(MIN_W, max), max);
    box.h = 2 * PAD + HEAD_H + (shown.day.length ? 8 + 2 * DAY_PAD + shown.day.length * DAY_H : 0) + (able ? 8 + BUTTON_H : 0);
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
    /** Is (x, y) on the card as it shows? What is over it gets the tap. */
    covers: (x, y) => id !== -1 && placed && visible() && x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h,
    /** For the keys: the button under the lines, or null. */
    get act() { return able && placed && visible() ? { x: box.x, y: box.y, go: run } : null; },
    draw(ctx, viewW, viewH) {
      dirty = false;
      if (id === -1 || !placed || !visible()) return;
      ctx.save();
      const max = Math.min(MAX_W, viewW - 2 * MARGIN);
      if (max !== cutAt) measure(ctx, max);
      layout(viewW, viewH);
      const { x, y, w, h } = box;
      ctx.translate(0, 3); outline(ctx); ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fill(); // its shadow, without a blur
      ctx.translate(0, -3); outline(ctx); ctx.fillStyle = gradient(ctx, y, y + h, 0, "rgba(20,26,43,0.95)", 1, PANEL_END); ctx.fill();
      portrait(ctx, x + PAD + FACE_R + 2, y + PAD + FACE_R + 2, FACE_R, MOOD_COLOURS[mood] ?? GREY_RING, face(id));
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      const left = x + PAD + 2 * FACE_R + 4 + GAP, top = y + PAD + (shown.under ? 0 : 7);
      ctx.font = NAME; ctx.fillStyle = TEXT; ctx.fillText(shown.name, left, top + 11);
      if (shown.under) { ctx.font = UNDER; ctx.fillStyle = SOFT; ctx.fillText(shown.under, left, top + 29); }
      hearts(ctx, left, top + (shown.under ? 42 : 25), HEART, info.hearts);
      if (shown.day.length) {
        const cy = y + PAD + HEAD_H + 8, ch = 2 * DAY_PAD + shown.day.length * DAY_H;
        round(ctx, x + PAD, cy, w - 2 * PAD, ch, 7); ctx.fillStyle = CHIP; ctx.fill();
        ctx.beginPath(); ctx.arc(x + PAD + 10, cy + DAY_PAD + DAY_H / 2, 3, 0, 2 * Math.PI); ctx.fillStyle = MOOD_COLOURS[mood] ?? GREY_RING; ctx.fill();
        ctx.font = DAY; ctx.fillStyle = BRIGHT;
        for (let k = 0; k < shown.day.length; k++) ctx.fillText(shown.day[k], x + PAD + DOT, cy + DAY_PAD + (k + 0.5) * DAY_H);
      }
      if (able) {
        const by = y + h - PAD - BUTTON_H;
        goldButton(ctx, x + PAD, by, w - 2 * PAD, BUTTON_H);
        ctx.font = BUTTON; ctx.textAlign = "center"; ctx.fillStyle = INK;
        ctx.fillText(shown.label, x + w / 2, by + BUTTON_H / 2);
      }
      ctx.restore();
    },
    dispose() { offs.forEach((f) => f()); taps.clear(); },
  };
}
