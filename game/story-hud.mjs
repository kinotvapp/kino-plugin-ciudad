// The mission on the #ui canvas: the goal at the top right, the arrow or mark of its target, and a passing banner.
// createStoryHud({ lang }) -> { show(text, note), update(dt), key(state), draw(ctx, state, viewW, viewH) }.
//   state: { goal: {es,en}|null, carrying: {es,en}|null, target: {id,x,y,person}|null (world), cam: as toView takes it,
//            headY: view y of the top of the target's head, or null }. goal null with a target: only an offer, a "!" over whom makes it while they are in view.
//            platform: he stands on one, with ride.mjs's buttons up the right side. noArrow: another arrow is on the screen (a taxi's).
//   show: text and note are {es,en} or strings; note optional. key: changes when draw() would paint something else.
import { measure, t } from "./kit/text.mjs";
import { MARGIN as CORNER, toView } from "./fight-hud.mjs";
import { STEP as ROW } from "./ride.mjs";

const EDGE = 28, TOP = 56, FIST = 90, BUTTONS = 168; // the arrow: inset from the edges, under the meter, clear of the fist and of the button over it
const BOX_W = 200, METER_W = 190, MARGIN = 6, PAD = 6, LINE_H = 15, HEAD = 20;
const BANNER_MS = 3000, BANNER_PAD = 10, BANNER_Y = 0.22;
const ARROW_R = 14; // the arrow and its outline
const LABELS = 300, LABEL = 13 + ARROW_R; // how far left the labels of a platform's three buttons may go; half of one's height and the arrow's
const PANEL = "rgba(16,19,28,0.92)", YELLOW = "#f5c518", DARK = "rgba(0,0,0,0.85)";
const GOAL_FONT = "bold 12px sans-serif", SMALL_FONT = "11px sans-serif", BANNER_FONT = "bold 16px sans-serif";
const CARRY = { es: "Lleva: ", en: "Carrying: " };
const NONE = 0, ARROW = 1, GIVER = 2, STEP = 3;

/** out { x, y, angle, on }: the target's place in view, else where the arrow to it goes on the edge. */
export function arrowTo(target, cam, viewW, viewH, out) {
  toView(target.x, target.y, cam, viewW, viewH, out);
  const cx = viewW / 2, cy = viewH / 2, dx = out.x - cx, dy = out.y - cy;
  out.angle = Math.atan2(dy, dx);
  out.on = out.x >= 0 && out.x <= viewW && out.y >= 0 && out.y <= viewH;
  if (out.on) return out;
  const k = Math.min(dx ? ((dx > 0 ? viewW - EDGE : EDGE) - cx) / dx : Infinity, dy ? ((dy > 0 ? viewH - EDGE : TOP) - cy) / dy : Infinity);
  out.x = cx + k * dx; out.y = cy + k * dy;
  if (out.x > viewW - FIST && out.y > viewH - BUTTONS) out.y = viewH - BUTTONS;
  return out;
}

function cut(ctx, s, max) {
  if (ctx.measureText(s).width <= max) return s;
  const chars = Array.from(s);
  while (chars.length && ctx.measureText(`${chars.join("").trimEnd()}…`).width > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

// At most `rows` lines of `text` within `max`, wrapped again only when the text or the width changes.
function block(rows) {
  const b = { text: null, max: 0, lines: [], width: 0 };
  return (ctx, font, text, max) => {
    ctx.font = font;
    if (text === b.text && max === b.max) return b;
    b.text = text; b.max = max; b.width = 0;
    b.lines = text ? measure(font, text, { maxWidth: max, ctx }).lines : [];
    if (b.lines.length > rows) b.lines.splice(rows - 1, Infinity, b.lines.slice(rows - 1).join(" "));
    for (let i = 0; i < b.lines.length; i++) {
      b.lines[i] = cut(ctx, b.lines[i], max);
      b.width = Math.max(b.width, ctx.measureText(b.lines[i]).width);
    }
    return b;
  };
}

export function createStoryHud({ lang } = {}) {
  const say = (v) => (typeof v === "string" ? v : v ? t(v, lang) : "");
  const goalText = block(2), carryText = block(1), titleText = block(2), noteText = block(2);
  const mark = { kind: NONE, x: 0, y: 0, angle: 0, on: false };
  const seen = { kind: NONE, x: 0, y: 0, es: undefined, en: undefined, ces: undefined, cen: undefined, banner: 0 };
  let title = "", note = "", left = 0, banner = 0, shows = 0, version = 0, w = 640, h = 360;
  let carried = null, carriedLine = "", bottom = 0; // of the goal box as last drawn

  function locate({ goal, target, cam, headY, platform, noArrow }) {
    mark.kind = NONE;
    if (target) arrowTo(target, cam, w, h, mark);
    if (!target) { mark.x = mark.y = 0; return; } // nothing painted: nothing for key() to follow
    if (!mark.on) {
      // Only a mission he has taken on points the way (owner); and not while somebody else's arrow is up: two alike would not be told apart.
      if (!goal || noArrow) { mark.x = mark.y = 0; return; }
      mark.kind = ARROW;
      const boxLeft = w - MARGIN - boxWidth();
      if (mark.x + ARROW_R > boxLeft && mark.y < bottom + ARROW_R) mark.y = bottom + ARROW_R;
      if (platform && mark.x > w - LABELS) { // between two labels, left of the buttons
        mark.x = Math.min(mark.x, w - FIST);
        for (let k = 1; k <= 3; k++) { const row = h - CORNER - k * ROW; if (Math.abs(mark.y - row) < LABEL) { mark.y = row + ROW / 2; break; } }
      }
      return;
    }
    mark.kind = goal ? STEP : GIVER;
    mark.y = target.person && headY !== null ? headY : mark.y - HEAD;
  }

  const boxWidth = () => Math.min(BOX_W, w - METER_W - MARGIN);

  // What is painted now, as key() compares it.
  function remember({ goal, carrying }) {
    seen.kind = mark.kind; seen.x = mark.x; seen.y = mark.y; seen.banner = banner;
    seen.es = goal?.es; seen.en = goal?.en; seen.ces = carrying?.es; seen.cen = carrying?.en;
  }

  function lines(ctx, b, x, y, lh) {
    for (let i = 0; i < b.lines.length; i++) ctx.fillText(b.lines[i], x, y + lh * (i + 0.5));
    return y + lh * b.lines.length;
  }

  function drawGoal(ctx, goal, carrying) {
    const boxW = boxWidth(), max = boxW - 2 * PAD, x = w - MARGIN - boxW;
    const text = say(goal);
    let extra = "";
    if (carrying) {
      const what = say(carrying);
      if (what !== carried) { carried = what; carriedLine = say(CARRY) + what; }
      extra = carriedLine;
    }
    const g = goalText(ctx, GOAL_FONT, text, max), c = carryText(ctx, SMALL_FONT, extra, max);
    const boxH = 2 * PAD + LINE_H * (g.lines.length + c.lines.length);
    bottom = MARGIN + boxH;
    ctx.fillStyle = PANEL; ctx.fillRect(x, MARGIN, boxW, boxH);
    ctx.font = GOAL_FONT; ctx.fillStyle = "#ffffff";
    const y = lines(ctx, g, x + PAD, MARGIN + PAD, LINE_H);
    ctx.font = SMALL_FONT; ctx.fillStyle = "#d5d9e4";
    lines(ctx, c, x + PAD, y, LINE_H);
  }

  function drawMark(ctx) {
    const { kind, x, y } = mark;
    ctx.fillStyle = YELLOW; ctx.strokeStyle = DARK; ctx.lineWidth = 3;
    if (kind === GIVER) {
      ctx.font = "bold 24px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      ctx.strokeText("!", x, y - 2); ctx.fillText("!", x, y - 2);
      return;
    }
    ctx.beginPath();
    if (kind === ARROW) {
      ctx.translate(x, y); ctx.rotate(mark.angle);
      ctx.moveTo(14, 0); ctx.lineTo(-10, -9); ctx.lineTo(-5, 0); ctx.lineTo(-10, 9);
    } else { ctx.moveTo(x, y - 2); ctx.lineTo(x - 7, y - 13); ctx.lineTo(x + 7, y - 13); }
    ctx.closePath(); ctx.stroke(); ctx.fill();
  }

  function drawBanner(ctx) {
    const max = w - 4 * BANNER_PAD;
    const a = titleText(ctx, BANNER_FONT, title, max), b = noteText(ctx, SMALL_FONT, note, max);
    const boxW = Math.ceil(Math.max(a.width, b.width)) + 2 * BANNER_PAD, y = Math.round(h * BANNER_Y);
    ctx.fillStyle = PANEL; ctx.fillRect((w - boxW) / 2, y, boxW, 2 * BANNER_PAD + 20 * a.lines.length + LINE_H * b.lines.length);
    ctx.textAlign = "center";
    ctx.font = BANNER_FONT; ctx.fillStyle = YELLOW;
    const under = lines(ctx, a, w / 2, y + BANNER_PAD, 20);
    ctx.font = SMALL_FONT; ctx.fillStyle = "#ffffff";
    lines(ctx, b, w / 2, under, LINE_H);
  }

  return {
    show(text, extra) {
      title = say(text); note = say(extra);
      left = BANNER_MS; banner = ++shows;
    },
    update(dt) {
      if (left > 0 && (left -= dt) <= 0) banner = 0;
    },
    /** Positions are those of the last draw()'s view size. */
    key(state) {
      locate(state);
      const { goal, carrying } = state;
      if (mark.kind !== seen.kind || Math.abs(mark.x - seen.x) >= 2 || Math.abs(mark.y - seen.y) >= 2 || banner !== seen.banner
        || goal?.es !== seen.es || goal?.en !== seen.en || carrying?.es !== seen.ces || carrying?.en !== seen.cen) {
        remember(state);
        version++;
      }
      return version;
    },
    draw(ctx, state, viewW, viewH) {
      w = viewW; h = viewH;
      ctx.save();
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      if (state.goal) drawGoal(ctx, state.goal, state.carrying);
      locate(state); // after the box: the arrow goes under it
      remember(state);
      if (banner) drawBanner(ctx);
      if (mark.kind !== NONE) drawMark(ctx); // last: the arrow rotates the canvas, and it must show over the panels
      ctx.restore();
    },
  };
}
