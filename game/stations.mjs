// TransmiKino's stations, portals and red bus lanes (map layer `transit`, tools/transit.mjs) turned into mesh input. Pure, all static.
import { glyph } from "./city-art.mjs";
import { mark, paintLine } from "./ground.mjs";
import { leanOf } from "./kit/td-math.mjs";

const ROOF_Z = 44, ROOF_H = 4, HALL_Z = 46, HALL_H = 6, OPEN = 64, PANE_H = 20, POST = 2, SHADE = 14, WALL = 2, EDGE = 3, EAVE = 7; // OPEN: of a platform without a roof, by the turnstiles; SHADE: how deep the roof of a stop at the kerb is
const DOT = 3, DASH = 16, DASH_W = 3, FLOOR_Z = 0.5, LINE_Z = 0.75, BAY = 32;
const KIOSK_Z = 24; // as high as a booth
const BOARD = 90, BOARD_Z = 17, BOARD_DOT = 1.8; // of a park's name: from its middle to its posts, how high it hangs, and the size of its letters

/** ground(c, r): the id of the ground there: a bus lane is painted where there is no crosswalk or junction. solids: only for Kino; the glass stands on the busway's side of the edge, so the platform's own cells stay open to the people. */
export function stationScene(objects, atlas, { tile, ground = () => 0 }) {
  const boxes = [], decals = [], solids = [], roofs = [], built = [], { red, redDark, yellow, pane, iron, stone, busway, ivory, wood, navy } = atlas.colonial.ink;
  const box = (x0, y0, x1, y1, z0, z1, top, side = top) => boxes.push({ x0, y0, x1, y1, z0, z1, top, side });
  const flat = (x0, y0, x1, y1, z, uv) => decals.push({ x0, y0, x1, y1, z, uv });
  // Paint and photographs where the atlas has them, the flat colours where not.
  const real = !!atlas.surfaceAt, shot = (name, u, v, painted) => atlas.surfaceAt?.(name, Math.floor(u / tile), Math.floor(v / tile)) ?? painted;
  const edge = (x0, y0, x1, y1) => { if (real) decals.push(...paintLine("edge", x0, y0, x1, y1)); else flat(x0, y0, x1, y1, LINE_Z, yellow); };
  // A painted sheet over the rect, folds across it; it starts at the rect's corner.
  const sheet = (name, x0, y0, x1, y1, z) => {
    for (let v = y0; v < y1; v += tile) for (let u = x0; u < x1; u += tile) {
      const q = atlas.surfaceAt(name, 0, 0), p = Math.min(u + tile, x1), w = Math.min(v + tile, y1);
      flat(u, v, p, w, z, { ...q, u1: q.u0 + (q.u1 - q.u0) * (p - u) / tile, v1: q.v0 + (q.v1 - q.v0) * (w - v) / tile });
    }
  };
  const wall = (x0, y0, x1, y1, z1, top, side) => { box(x0, y0, x1, y1, 0, z1, top, side); solids.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); };
  // 56: a short name then goes where the green plates leave a gap, as the atlas has hardly any room left
  // A name as wide as the hall, letter by letter out of flat strips: the sign atlas has no room for it.
  const letters = (name, cx, cy, z, dot = DOT, ground = redDark) => {
    // An accent stands above its letter, which keeps its size: the small plates' font squeezes both into seven rows.
    const all = [...name.toUpperCase().normalize("NFC")].map((ch) => { const [base, mark] = ch.normalize("NFD"), g = glyph(base); return g && (mark ? glyph(ch).slice(0, 2) + "0" + g : "000" + g); });
    const W = all.reduce((n, g) => n + (g ? 6 : 4), -1) * dot, y = cy - 3.5 * dot, up = all.some((g) => g && !g.startsWith("000")) ? 3 * dot : 0;
    flat(cx - W / 2 - 8, y - up - 7, cx + W / 2 + 8, y + 7 * dot + 7, z, ivory);
    flat(cx - W / 2 - 6, y - up - 5, cx + W / 2 + 6, y + 7 * dot + 5, z + 0.3, ground);
    let x = cx - W / 2;
    for (const g of all) {
      if (g) for (let j = 0; j < 10; j++) for (let i = 0, from = -1, bits = parseInt(g[j], 32); i <= 5; i++) {
        if (i < 5 && bits & (16 >> i)) { if (from < 0) from = i; } else if (from >= 0) { flat(x + from * dot, y + (j - 3) * dot, x + i * dot, y + (j - 2) * dot, z + 0.6, ivory); from = -1; }
      }
      x += (g ? 6 : 4) * dot;
    }
  };
  const plate = (s, x, y, z, k) => flat(x - k * s.w / 2, y - 6 * k, x + k * s.w / 2, y + 6 * k, z, s.uv);
  const sign = (name, x, y, z, k = 1) => plate(atlas.signLine(name, name.length > 9 ? undefined : 56, "#8e1717"), x, y, z, k);

  // The ground a station's or a kiosk's boxes stand on and are drawn over, leaning north.
  const bounds = (from) => {
    const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let i = from; i < boxes.length; i++) { const b = boxes[i]; r.x0 = Math.min(r.x0, b.x0); r.y0 = Math.min(r.y0, b.y0 - leanOf(b.z1)); r.x1 = Math.max(r.x1, b.x1); r.y1 = Math.max(r.y1, b.y1); }
    built.push(r);
  };
  for (const { type, name, x, y, w, h, properties: p } of objects) {
    const first = boxes.length;
    if (type === "busway") {
      for (const [top, kerb, line] of [[y, y - tile, y + tile - DASH_W], [y + h - tile, y + h, y + h - tile]]) for (let u = x; u < x + w; u += tile) {
        if (ground(u / tile, top / tile) !== 0 || [0, 3].includes(ground(u / tile, kerb / tile))) continue;
        flat(u, top, u + tile, top + tile, FLOOR_Z, shot("busLane", u, top, busway));
        if (real) decals.push(mark(`dash${u / tile & 1}`, u + tile / 2, line + DASH_W / 2, DASH, DASH_W + 0.2, { flip: (u / tile & 2) > 0 }));
        else flat(u + (tile - DASH) / 2, line, u + (tile + DASH) / 2, line + DASH_W, LINE_Z, yellow);
      }
    }
    if (type === "park" && p.board) { // the park's name by its gate, green as the streets', on two posts
      const [cx, cy] = p.board.split(",").map((n) => n * tile);
      for (const u of [cx - BOARD, cx + BOARD]) box(u - 1, cy + 12, u + 1, cy + 14, 0, BOARD_Z, iron);
      letters(name || p.name, cx, cy, BOARD_Z, BOARD_DOT, wood[2]);
    }
    if (type === "board") { // a name in the open, on two posts, or on a roof
      if (p.posts) for (const u of [x - p.posts, x + p.posts]) box(u - 1, y + 12, u + 1, y + 14, 0, p.z, iron);
      letters(name, x, y, p.z, p.posts ? BOARD_DOT : DOT, { green: wood[2], red: redDark, blue: navy }[p.ink]);
    }
    // the roof of a park's kiosk, in steps, over a `booth`, which is what stops people
    if (type === "kiosk") {
      [[-9, red], [3, ivory], [6, red], [18, yellow]].forEach(([in_, ink], i) => box(x + in_, y + in_, x + w - in_, y + h - in_, KIOSK_Z + i * 3, KIOSK_Z + i * 3 + 3, ink, redDark));
      bounds(first);
    }
    if (type !== "station" && type !== "portal") continue;
    const east = p.gate === "e", x1 = x + w, y1 = y + h;
    // spans along the platform, measured from the turnstiles
    const from = (a, b) => (east ? [x1 - b, x1 - a] : [x + a, x + b]);
    const floor = (a, b, top) => {
      for (let u = a; u < b; u += tile) { const [c, d] = from(u, u + tile); flat(c, top, d, top + tile, FLOOR_Z, shot("cement", c, top, atlas.covers.cement)); }
      const [c, d] = from(a, b);
      edge(c, top, d, top + EDGE); edge(c, top + tile - EDGE, d, top + tile);
    };
    const gates = (a, top) => { for (const dy of [1, 9.5, 18, 26.5]) { const [c, d] = from(a, a + 10); box(c, top + dy, d, top + dy + 4, 0, 11, yellow, red); } };
    // red, a yellow stripe along it and a dark seam at every bay: folded sheets, bolted, with dust along the edges
    const roof = (a, b, y0, y2, z, thick, stripes) => {
      const [c, d] = from(a, b), top = z + thick;
      roofs.push({ x0: c, y0: y0 - leanOf(top), x1: d, y1: y2 - leanOf(top) }); // where it is seen
      box(c, y0, d, y2, z, top, red, redDark);
      if (real) {
        const long = d - c, n = Math.ceil(long / (3 * tile)), rim = Math.min(9, (y2 - y0) / 2), z = top + 0.6;
        sheet("red", c, y0, d, y2, top + 0.2);
        for (const [v, high, uv] of stripes) if (uv === yellow) sheet("yellow", c + 1, y0 + v, d - 1, y0 + v + high, top + 0.4); else flat(c + 2, y0 + v, d - 2, y0 + v + high, top + 0.4, uv);
        for (let u = c + BAY; u < d; u += BAY) for (let v = y0; v < y2; v += tile) { const q = Math.min(tile, y2 - v); decals.push(mark("seam", u, v + q / 2, q, 3, { turn: 1, z, to: q / tile })); }
        for (let i = 0; i < n; i++) for (const [v, turn, alpha] of [[y0 + rim / 2, 0, 0.55], [y2 - rim / 2, 2, 0.8]]) decals.push(mark("foot", c + (i + 0.5) * long / n, v, long / n, rim, { turn, z, alpha }));
        return;
      }
      for (let u = c + BAY; u < d; u += BAY) flat(u - 0.5, y0 + 1, u + 0.5, y2 - 1, top + 0.4, redDark);
      for (const [v, high, uv] of stripes) flat(c + 2, y0 + v, d - 2, y0 + v + high, top + 0.8, uv);
    };
    // Line B's, on the pavement and over a whole avenue: no solids, as people walk there and cars drive through.
    if (p.sign && type === "station") {
      const inner = p.road === "s" ? y1 - EDGE : y, back = y1 - SHADE; // the roof over the lower part: heads show above it
      for (let u = x; u < x1; u += tile) flat(u, y, u + tile, y1, FLOOR_Z, shot("cement", u, y, atlas.covers.cement));
      edge(x, inner, x1, inner + EDGE);
      for (let u = x + 1; u < x1; u += (w - 2 - POST) / 3) box(u, back + 1, u + POST, back + 1 + POST, 0, ROOF_Z, iron);
      roof(0, w, back, y1, ROOF_Z, ROOF_H, [[1, 2, yellow], [SHADE - 3, 2, yellow]]);
      plate(atlas.signLine(p.sign), x + w / 2, back + SHADE / 2, ROOF_Z + ROOF_H + 1.2, 0.6);
    } else if (p.sign) {
      for (const v of [y - 3, y1]) for (let u = 0; u <= w; u += w / 4) { const c = Math.min(x + u, x1 - 4); box(c, v, c + 4, v + 3, 0, HALL_Z, stone); }
      roof(0, w, y - 3, y1 + 3, HALL_Z, HALL_H, [[6, 5, yellow], [91, 5, yellow], [22, 9, pane], [71, 9, pane]]);
      letters(name, x + w / 2, y + h / 2, HALL_Z + HALL_H + 1.2);
    } else if (type === "station") {
      floor(0, w, y); gates(4, y);
      for (const v of [y - WALL, y1]) {
        const [c, d] = from(tile / 2, w);
        wall(c, v, d, v + WALL, PANE_H, iron, pane);
      }
      const [c, d] = from(w, w + WALL);
      wall(c, y, d, y1, PANE_H, iron, pane);
      // narrower than the platform: whoever waits under it still shows on both sides
      for (const v of [y + EAVE, y1 - EAVE - POST]) for (let u = OPEN; u <= w; u += BAY) { const [i, j] = from(u - POST, u); box(i, v, j, v + POST, 0, ROOF_Z, iron); }
      roof(OPEN, w, y + EAVE, y1 - EAVE, ROOF_Z, ROOF_H, [[1, 2, yellow], [15, 2, yellow]]);
      const [i, j] = from(OPEN, w);
      sign(name, (i + j) / 2, y + h / 2, ROOF_Z + ROOF_H + 1.2);
    } else {
      const mid = y + tile; // the median: its first cell, before the hall, is open
      floor(-tile, w, mid); gates(-tile + 4, mid);
      for (const v of [y, y1 - WALL]) { wall(x, v, x1, v + WALL, HALL_Z, redDark, pane); }
      const [c, d] = from(0, WALL);
      for (const v of [y, mid + tile]) wall(c, v, d, v + tile, HALL_Z, redDark, red);
      for (const v of [mid - 1, mid + tile - 1]) for (let u = 2 * BAY; u <= w; u += 2 * BAY) { const [i, j] = from(u - 4, u); box(i, v, j, v + 2, 0, HALL_Z, stone); }
      roof(-4, w, y, y1, HALL_Z, HALL_H, [[6, 5, yellow], [85, 5, yellow], [22, 9, pane], [65, 9, pane]]);
      sign(name, x + w / 2, y + h / 2, HALL_Z + HALL_H + 1.2, 2);
    }
    bounds(first);
  }
  // Would a station's roof hide whoever stands at (x, y)? Below it their head is the first to go, so more is asked there than above it.
  const hides = (x, y) => roofs.some((r) => x > r.x0 - 8 && x < r.x1 + 8 && y > r.y0 - 8 && y < r.y1 + 14);
  // Can a picture of side `size` centred on (x, y) reach under a roof or behind a wall of theirs? 4: the eye's perspective.
  const under = (x, y, size) => {
    const k = size / 2 + 4;
    for (let i = 0; i < built.length; i++) { const r = built[i]; if (x + k > r.x0 && x - k < r.x1 && y + k > r.y0 && y - k < r.y1) return true; }
    return false;
  };
  return { boxes, decals, solids, hides, under };
}
