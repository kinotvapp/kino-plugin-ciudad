// The name of the street Kino comes into, and of the neighbourhood when that is new too: a small pill at the top centre of the #ui
// canvas, for a moment. Pure but for draw(). The names: places.mjs.
//
// createStreetPill({ places })
//   update(dt, x, y, free)  where he is; free: nothing else needs that place. While it is not, nothing shows; what is new by then is told after
//   dirty    something of draw() has changed
import { cut } from "./card.mjs";
import { MAP_CORNER } from "./health-hud.mjs";
import { t } from "./kit/text.mjs";
import { FONT, PURSE, text } from "./ride.mjs";
import { GOLD, capsule } from "./ui-look.mjs";

export const SETTLE_MS = 800, SHOW_MS = 2500, FADE_MS = 400, AGAIN_MS = 20000;
const LOOK_MS = 100, STEPS = 8; // STEPS: of the fade, each one a repaint
const GOAL = MAP_CORNER.w, UNDER = 69, LEAST = 120, PAD = 28; // GOAL: the width of what is top right, the minimap; UNDER: below it, where between it and the purse there is less than LEAST
const SMALL = "bold 11px sans-serif";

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
      const between = viewW - 2 * Math.max(PURSE, GOAL), fits = between >= LEAST, most = (fits ? between : viewW - 16) - PAD, y = fits ? 6 : UNDER;
      ctx.font = SMALL;
      const zoneName = lines[1] && cut(ctx, lines[1], most), under = zoneName ? ctx.measureText(zoneName).width : 0;
      ctx.font = FONT;
      const name = cut(ctx, lines[0], most), w = Math.max(ctx.measureText(name).width, under) + PAD;
      capsule(ctx, (viewW - w) / 2, y, w, zoneName ? 38 : 26);
      text(ctx, name, viewW / 2, y + 14, "#fff", "center");
      if (zoneName) { ctx.font = SMALL; text(ctx, zoneName, viewW / 2, y + 28, GOLD, "center"); }
      ctx.restore();
    },
  };
}
