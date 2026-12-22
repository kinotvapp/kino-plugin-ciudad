// The name of the street Kino comes into, and of the neighbourhood when that is new too: a small pill at the top centre of the #ui
// canvas, for a moment. Pure but for draw(). The names: places.mjs.
//
// createStreetPill({ places })
//   update(dt, x, y, free)  where he is; free: nothing else needs that place. While it is not, nothing shows; what is new by then is told after
//   dirty    something of draw() has changed
import { t } from "./kit/text.mjs";
import { FONT, PANEL, PURSE, YELLOW, plate, text } from "./ride.mjs";

export const SETTLE_MS = 800, SHOW_MS = 2500, FADE_MS = 400, AGAIN_MS = 20000;
const LOOK_MS = 100, STEPS = 8; // STEPS: of the fade, each one a repaint
const SMALL = "11px sans-serif";

export function createStreetPill({ places }) {
  const told = new Map(); // name -> when it was last shown
  const street = { is: null, next: null, ms: 0, told: null }, zone = { is: null, next: null, ms: 0, told: null };
  let now = 0, look = 0, lines = [], left = 0, step = 0, drawn = 0, dirty = false;

  // Somewhere else only after a while there: `name` is what is nearest, `still` whether he is also where he was.
  function settle(s, name, still, dt) {
    if (still || name === null) { s.next = null; return; }
    if (s.next !== name) { s.next = name; s.ms = 0; }
    else if ((s.ms += dt) >= SETTLE_MS) { s.is = name; s.next = null; }
  }
  // The name when it is news, else null.
  function news(s) {
    if (s.is === s.told) return null;
    s.told = s.is;
    if (now - (told.get(s.is) ?? -Infinity) < AGAIN_MS) return null;
    told.set(s.is, now);
    return s.is;
  }

  return {
    get dirty() { return dirty; },
    update(dt, x, y, free) {
      now += dt; look += dt; left -= dt;
      if (look >= LOOK_MS) {
        const at = places.whereIs(x, y), near = at?.street?.es.split(" con ") ?? []; // at a corner both: he stays on the one he came by
        settle(street, near[0] ?? null, near.includes(street.is), look);
        const name = at ? t(at.zone.name) : null;
        settle(zone, name, name === zone.is, look);
        look = 0;
      }
      if (!free) left = 0;
      else if (street.is !== street.told || zone.is !== zone.told) {
        const fresh = [news(street), news(zone)].filter(Boolean);
        if (fresh.length) { lines = fresh; left = SHOW_MS + FADE_MS; dirty = true; }
      }
      step = Math.ceil(Math.min(1, Math.max(0, left / FADE_MS)) * STEPS);
      if (step !== drawn) dirty = true;
    },
    draw(ctx, viewW) {
      dirty = false; drawn = step;
      if (!step) return;
      ctx.save();
      ctx.globalAlpha = step / STEPS;
      ctx.textBaseline = "middle";
      ctx.font = SMALL;
      const under = lines[1] ? ctx.measureText(lines[1]).width : 0;
      ctx.font = FONT;
      const w = Math.max(ctx.measureText(lines[0]).width, under) + 28, h = lines[1] ? 38 : 26, x = (viewW - w) / 2, y = x < PURSE ? 34 : 6; // as the ride's
      plate(ctx, x, y, w, h, 13, PANEL);
      text(ctx, lines[0], viewW / 2, y + 14, "#fff", "center");
      if (lines[1]) { ctx.font = SMALL; text(ctx, lines[1], viewW / 2, y + 28, YELLOW, "center"); }
      ctx.restore();
    },
  };
}
