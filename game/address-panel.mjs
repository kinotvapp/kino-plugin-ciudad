// The address a street names' post (the map's `sign`) gives: a panel hung by the post while Kino is near, on the #ui canvas.
// Pure but for place() and draw(), which measure and paint. The names: the map's `streets`; what is around: places.mjs.
//
// createAddressPanel({ map, places })
//   update(dt, x, y, free)  where he is; free: nothing else is going on. While it is not, nothing shows
//   place(ctx, cam, viewW, viewH, x, y, size)  every frame, before drawing: by the post, clear of him (his picture: x, y, size)
//                                              and of the buttons
//   on       it shows
//   dirty    something of draw() has changed
import { cut } from "./card.mjs";
import { toView } from "./fight-hud.mjs";
import { MAP_CORNER } from "./health-hud.mjs";
import { TURNED } from "./camera.mjs";
import { postFoot } from "./houses.mjs";
import { t } from "./kit/text.mjs";
import { text } from "./ride.mjs";
import { BRIGHT, GOLD, SOFT, round } from "./ui-look.mjs";

export const NEAR = 64, LEAVE = 80, FADE_MS = 300; // NEAR, LEAVE: from the post's foot, world units
export const REACH = 12 * 32;
const STEPS = 8, MOST = 3, M = 3 / 32; // STEPS: of the fade; MOST: places told; 32 units = 3 m
const WIDE = 270, PAD = 10, ROW = 18, TITLE = "bold 15px sans-serif", LINE = "13px sans-serif";
const TOP = 64, EDGE = 8, BUTTONS = MAP_CORNER.w, GAP = 6; // kept clear: the health and money above; on the right the minimap with its box (minimap.mjs) and the round buttons
const UP = 36, SIDE = 6; // of the post's art from its foot: up to its head, half its width
const TOLD = new Set(["panaderia", "tienda", "drogueria", "corrientazo", "banco", "taller", "market", "park", "hospital", "health-post", "gasolinera", "super", "iglesia"]);
const ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"]; // on the screen, from east, clockwise
const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const bare = (name) => { const s = name.replace(/^(el|la|los|las|the) /i, ""); return s[0].toUpperCase() + s.slice(1); };

// From (x, y) to a street of the map: a rect, or a line.
function away(o, x, y) {
  if (!o.polyline) return Math.hypot(Math.max(o.x - x, 0, x - o.x - o.w), Math.max(o.y - y, 0, y - o.y - o.h));
  let best = Infinity;
  for (let i = 1; i < o.polyline.length; i++) {
    const a = o.polyline[i - 1], b = o.polyline[i], dx = b.x - a.x, dy = b.y - a.y;
    const k = Math.max(0, Math.min(1, ((x - o.x - a.x) * dx + (y - o.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(o.x + a.x + k * dx - x, o.y + a.y + k * dy - y));
  }
  return best;
}

export function createAddressPanel({ map, places }) {
  const posts = map.objects.filter((o) => o.type === "sign").map((o) => ({ ...postFoot(o), lines: o.properties.lines })), streets = map.objects.filter((o) => o.layer === "streets");
  const stations = map.objects.filter((o) => o.type === "station" || o.type === "portal");
  const seen = { x: 0, y: 0 }, foot = { x: 0, y: 0 }; // for toView
  let post = null, told = null, info = null, rows = null, ms = 0, step = 0, drawn = 0, moved = false; // told: the post `info` is of
  let w = 0, h = 0, px = 0, py = 0, side = 0;

  // The name in full of a post's line ("KR 12", "DEL LAGO"): the nearest street that is called so.
  function street(line, x, y) {
    let best = null, d = Infinity;
    for (const s of streets) if (s.properties.short === line || plain(s.name).endsWith(line)) { const k = away(s, x, y); if (k < d) { d = k; best = s; } }
    return best?.name ?? line;
  }
  function around(x, y) {
    const list = places.near(x, y, Infinity, REACH).filter((l) => TOLD.has(l.kind)).map((l) => ({ name: bare(t(l.name)), x: l.x, y: l.y, d: l.metres / M }));
    for (const o of stations) {
      const sx = o.x + o.w / 2, sy = o.y + o.h / 2, d = away(o, x, y);
      if (d <= REACH) list.push({ name: o.type === "portal" ? o.name : t({ es: `Estación ${o.name}`, en: `${o.name} station` }), x: sx, y: sy, d, station: true });
    }
    // one station only, the nearest
    list.sort((a, b) => a.d - b.d);
    const first = list.findIndex((l) => l.station);
    return list.filter((l, i) => !l.station || i === first).slice(0, MOST).map((l) => {
      const arrow = ARROWS[Math.round((Math.atan2(l.y - y, l.x - x) + TURNED) / (Math.PI / 4)) & 7];
      return `${arrow} ${l.name}, ${Math.max(5, 5 * Math.round(l.d * M / 5))} m`;
    });
  }
  function tell(p) {
    const names = p.lines.split("|").map((line) => street(line, p.x, p.y));
    return { names, joined: t({ es: "con ", en: "and " }), zone: t(places.zoneAt(p.x, p.y).name), near: around(p.x, p.y) };
  }
  // Measured once an approach: a long corner's name takes two lines.
  function layout(ctx) {
    const { names, joined, zone, near } = info, most = WIDE - 2 * PAD, one = names.join(` ${joined}`);
    ctx.font = TITLE;
    const titles = names.length > 1 && ctx.measureText(one).width > most ? [names[0], joined + names[1]] : [one];
    rows = [...titles.map((s) => [s, TITLE, GOLD]), [zone, LINE, SOFT], ...near.map((s) => [s, LINE, BRIGHT])];
    w = 0;
    for (const row of rows) {
      ctx.font = row[1];
      row[0] = cut(ctx, row[0], most);
      w = Math.max(w, ctx.measureText(row[0]).width);
    }
    w = Math.ceil(w) + 2 * PAD; h = rows.length * ROW + PAD;
  }
  const far = (p, x, y) => (p.x - x) ** 2 + (p.y - y) ** 2;

  return {
    get on() { return ms > 0; },
    get dirty() { return moved || step !== drawn; },
    get post() { return post; },
    update(dt, x, y, free) {
      let best = null, d = NEAR * NEAR;
      for (let i = 0; i < posts.length; i++) { const k = far(posts[i], x, y); if (k <= d) { d = k; best = posts[i]; } }
      if (best && best !== post && (!post || far(post, x, y) > d)) { post = best; ms = 0; }
      const near = post !== null && far(post, x, y) <= LEAVE * LEAVE;
      if (near && free && told !== post) { told = post; info = tell(post); rows = null; }
      ms = free ? Math.max(0, Math.min(FADE_MS, ms + (near ? dt : -dt))) : 0;
      if (!near && !ms) { post = told = null; }
      step = Math.ceil(ms / FADE_MS * STEPS);
    },
    place(ctx, cam, viewW, viewH, x, y, size) {
      if (!step) return;
      if (!rows) { layout(ctx); side = 0; moved = true; }
      toView(post.x, post.y, cam, viewW, viewH, foot);
      toView(x, y, cam, viewW, viewH, seen);
      const k = viewW / (cam.vw ?? cam.w), half = size / 2 * k; // k: view units a world unit takes
      const kx0 = seen.x - half, ky0 = seen.y - half, kx1 = seen.x + half, ky1 = seen.y + half;
      const right = Math.max(EDGE, viewW - BUTTONS - w), bottom = Math.max(TOP, viewH - EDGE - h);
      // 0 above the post, 1 below, 2 to its right, 3 to its left; the one it has is kept while it is clear of him
      for (let n = 0; n < 5; n++) {
        const at = n ? n - 1 : side;
        let nx = at < 2 ? foot.x - w / 2 : at === 2 ? Math.max(foot.x + SIDE * k, kx1) + GAP : Math.min(foot.x - SIDE * k, kx0) - GAP - w;
        let ny = at === 0 ? Math.min(foot.y - UP * k, ky0) - GAP - h : at === 1 ? Math.max(foot.y, ky1) + GAP : foot.y - UP * k / 2 - h / 2;
        nx = Math.round(Math.max(EDGE, Math.min(right, nx))); ny = Math.round(Math.max(TOP, Math.min(bottom, ny)));
        // nor over the post itself, when there is room elsewhere
        const covers = nx < foot.x + SIDE * k && foot.x - SIDE * k < nx + w && ny < foot.y && foot.y - UP * k < ny + h;
        if (n < 4 && (covers || nx < kx1 && kx0 < nx + w && ny < ky1 && ky0 < ny + h)) continue;
        if (nx !== px || ny !== py) { px = nx; py = ny; moved = true; }
        side = at;
        break;
      }
    },
    draw(ctx) {
      drawn = step; moved = false;
      if (!step) return;
      ctx.save();
      ctx.globalAlpha = step / STEPS;
      ctx.textBaseline = "middle";
      round(ctx, px, py, w, h, 10); ctx.fillStyle = "rgba(14,19,32,0.95)"; ctx.fill(); // the dark glass of the other boxes
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        ctx.font = row[1];
        text(ctx, row[0], px + PAD, py + PAD / 2 + ROW * i + ROW / 2, row[2]);
      }
      ctx.restore();
    },
  };
}
