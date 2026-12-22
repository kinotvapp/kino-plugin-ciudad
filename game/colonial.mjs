// La Candelaria: colonial houses, yard walls, the Plaza de Bolívar's buildings. Turned into the mesher's input. Pure.
const OH = 4, BEAMS = 5, RISE = 12, DOME_RISE = 6;
const WALL_H = 14, DOOR_W = 11, DOOR_H = 19, BASE_H = 8, BALCONY = 6, SIGN = 40;
// The mesher's slope shades: a roof side is lit by the way it faces.
const SHADE = { n: 0.75, s: 1, w: 0.72, e: 0.9 };

// A convex polygon of [along, depth] points cut to the side of `at` that `sign` points to.
const clip = (poly, at, sign) => poly.flatMap((a, i) => {
  const b = poly[(i + 1) % poly.length], da = (a[0] - at) * sign, db = (b[0] - at) * sign, out = da >= 0 ? [a] : [];
  if (da * db < 0) out.push([at, a[1] + (b[1] - a[1]) * da / (da - db)]);
  return out;
});

// court is "x,y,w,h" in map cells.
function patio(court, tile) {
  if (!court) return null;
  const [c, r, w, h] = court.split(",").map(Number);
  return { x0: c * tile, y0: r * tile, x1: (c + w) * tile, y1: (r + h) * tile };
}

export function colonialScene(o, atlas, { tile, floorH }, { cells, boxes, decals, gables, solids }) {
  const { type, x, y, w, h, properties: p } = o, art = atlas.colonial, ink = art?.ink;
  const civic = ["church", "congress", "city-hall", "museum", "library"].includes(type);
  const house = type === "house" && p.style === "colonial";
  if (!civic && !house && !(type === "wall" && p.style === "colonial") && type !== "statue-base" && type !== "flag") return false;

  const x1 = x + w, y1 = y + h;
  const box = (a, b, c, d, z0, z1, top, side = top) => boxes.push({ x0: a, y0: b, x1: c, y1: d, z0, z1, top, side });
  const flat = (a, b, c, d, z, uv) => decals.push({ x0: a, y0: b, x1: c, y1: d, z, uv });
  // one decal per tile along the longer side, so beams and tiles keep their size
  const strip = (a, b, c, d, z, uv) => {
    if (c - a >= d - b) for (let i = a; i < c; i += tile) flat(i, b, Math.min(i + tile, c), d, z, uv);
    else for (let j = b; j < d; j += tile) flat(a, j, c, Math.min(j + tile, d), z, uv);
  };
  // a thing on the front wall: from `a` to `b` along it, `from`..`to` out of it
  const onFront = (a, b, from, to, z0, z1, uv) => {
    const f = p.front ?? "s";
    if (f === "n") box(x + a, y - to, x + b, y - from, z0, z1, uv);
    else if (f === "s") box(x + a, y1 + from, x + b, y1 + to, z0, z1, uv);
    else if (f === "w") box(x - to, y + a, x - from, y + b, z0, z1, uv);
    else box(x1 + from, y + a, x1 + to, y + b, z0, z1, uv);
  };
  const sideways = p.front === "e" || p.front === "w", width = sideways ? h : w;

  if (type === "wall") {
    box(x, y, x1, y1, 0, WALL_H, ink.plaster);
    strip(x - 1.5, y - 1.5, x1 + 1.5, y1 + 1.5, WALL_H + 0.5, art.teja);
    if (p.flowers) for (let at = 12; at < Math.max(w, h); at += 36) {
      const cx = w >= h ? x + at : x + w / 2, cy = w >= h ? y + h / 2 : y + at;
      flat(cx - 12, cy - 10, cx + 12, cy + 10, WALL_H + 1.2, art.bloom);
    }
    solids.push({ x, y, w, h });
    return true;
  }
  if (type === "statue-base") {
    [2, 14, 26].forEach((in_, i) => box(x + in_, y + in_, x1 - in_, y1 - in_, i * 4, i * 4 + 4, ink[i % 2 ? "stoneDark" : "stone"], ink.stoneDark));
    solids.push({ x, y, w, h });
    return true;
  }
  if (type === "flag") {
    box(x - 1, y - 1, x + 1, y + 1, 20, 34, ink.iron);
    flat(x, y - 6, x + 16, y + 6, 34, atlas.civic.flag);
    return true;
  }

  const floors = p.floors ?? 0, top = floors * floorH, color = (p.color ?? 1) % 8, wood = ink.wood[color];
  const stone = type === "church" || type === "congress", wall = stone ? atlas.wall[0] : art.wall;
  if (p.part === "columns") {
    const tall = (floors || 3) * floorH, long = w >= h;
    for (let at = 8; at <= (long ? w : h) - 8; at += 24) {
      const cx = long ? x + at : x + w / 2, cy = long ? y + h / 2 : y + at;
      box(cx - 3, cy - 3, cx + 3, cy + 3, 0, tall - 6, ink.stone, ink.stoneDark);
      solids.push({ x: cx - 3, y: cy - 3, w: 6, h: 6 });
    }
    if (long) box(x, y + h / 2 - 5, x1, y + h / 2 + 5, tall - 6, tall, ink.stone, ink.stoneDark);
    else box(x + w / 2 - 5, y, x + w / 2 + 5, y1, tall - 6, tall, ink.stone, ink.stoneDark);
    return true;
  }
  if (!floors) return true;

  const court = patio(p.court, tile);
  for (let j = y; j < y1; j += tile) for (let i = x; i < x1; i += tile) {
    if (court && i >= court.x0 && i < court.x1 && j >= court.y0 && j < court.y1) continue;
    cells.set(`${i / tile},${j / tile}`, { wall, trim: wall, roof: art.teja, gable: true });
  }

  if (p.part === "tower") {
    flat(x, y, x1, y1, top + 0.3, ink.stone);
    box(x + 6, y + 6, x1 - 6, y1 - 6, top, top + DOME_RISE, ink.stone, ink.stoneDark);
    const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2 - 7;
    [[r, atlas.disc.path, 0.5], [r * 0.6, atlas.disc.sand, 2]].forEach(([s, uv, dz]) => flat(cx - s, cy - s, cx + s, cy + s, top + DOME_RISE + dz, uv));
    box(cx - 2, cy - 2, cx + 2, cy + 2, top + DOME_RISE, top + DOME_RISE + 12, ink.stoneDark);
    return true;
  }

  // Eaves stand out over the front and the back only: houses are wall to wall, side eaves would fight the neighbour's.
  const ex = sideways ? OH : 0, ey = sideways ? 0 : OH, z = top - 1.5;
  const beams = (a, b, c, d) => strip(a, b, c, d, top - 2.5, art.beams);
  if (type === "congress") { // stone block: flat roof with a cornice
    for (let j = y; j < y1; j += tile) for (let i = x; i < x1; i += tile) flat(i, j, i + tile, j + tile, top + 0.3, atlas.covers.cement);
    for (const [a, b, c, d] of [[x - 2, y - 2, x1 + 2, y + 4], [x - 2, y1 - 4, x1 + 2, y1 + 2], [x - 2, y + 4, x + 4, y1 - 4], [x1 - 4, y + 4, x1 + 2, y1 - 4]]) box(a, b, c, d, top, top + 4, ink.stone, ink.stoneDark);
  } else if (court) {
    const { u0, v0, u1, v1 } = art.teja;
    // One roof side between two parallel lines, each { at, from, to, z }: the ridge (depth 0) and an eave (depth 1). Cut
    // into tile lengths so the tiles keep their size; the texture follows the ground position, or the mitres would warp it.
    const side = (ridge, eave, upright, shade) => {
      const trapezoid = [[ridge.from, 0], [ridge.to, 0], [eave.to, 1], [eave.from, 1]];
      for (let p = Math.min(ridge.from, eave.from); p < Math.max(ridge.to, eave.to); p += tile) { // the ridge is the longer line on the patio side
        const piece = clip(clip(trapezoid, p, 1), p + tile, -1);
        for (let k = 1; k + 1 < piece.length; k += 2) {
          const corners = [piece[0], piece[k], piece[k + 1], piece[k + 2] ?? piece[k + 1]].map(([t, d]) => {
            const across = ridge.at + (eave.at - ridge.at) * d;
            return [upright ? across : t, upright ? t : across, ridge.z + (eave.z - ridge.z) * d, u0 + (u1 - u0) * (t - p) / tile, v0 + (v1 - v0) * d];
          });
          // wound like a flat quad, so it faces up
          if (corners.reduce((n, a, i) => { const b = corners[(i + 1) % 4]; return n + a[0] * b[1] - b[0] * a[1]; }, 0) < 0) corners.reverse();
          const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
          gables.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), quad: corners, shade });
        }
      }
    };
    // Four slopes to the street and four to the patio; outer, ridge and inner corners give the mitres.
    const ring = (a, b, c, d, rz) => ({ n: { at: b, from: a, to: c, z: rz }, e: { at: c, from: b, to: d, z: rz }, s: { at: d, from: a, to: c, z: rz }, w: { at: a, from: b, to: d, z: rz } });
    const outer = ring(x - ex, y - ey, x1 + ex, y1 + ey, z), inner = ring(court.x0 + 3, court.y0 + 3, court.x1 - 3, court.y1 - 3, z);
    const ridge = ring((x + court.x0) / 2, (y + court.y0) / 2, (x1 + court.x1) / 2, (y1 + court.y1) / 2, top + RISE);
    for (const [face, back] of [["n", "s"], ["e", "w"], ["s", "n"], ["w", "e"]]) {
      const upright = face === "e" || face === "w";
      side(ridge[face], outer[face], upright, SHADE[face]);
      side(ridge[face], inner[face], upright, SHADE[back]);
    }
    if (sideways) { beams(x - BEAMS, y, x - OH + 2, y1); beams(x1 + OH - 2, y, x1 + BEAMS, y1); }
    else { beams(x, y - BEAMS, x1, y - OH + 2); beams(x, y1 + OH - 2, x1, y1 + BEAMS); }
    beams(court.x0, court.y0 + 1, court.x1, court.y0 + 4.5); beams(court.x0, court.y1 - 4.5, court.x1, court.y1 - 1);
    beams(court.x0 + 1, court.y0 + 4.5, court.x0 + 4.5, court.y1 - 4.5); beams(court.x1 - 4.5, court.y0 + 4.5, court.x1 - 1, court.y1 - 4.5);
  } else {
    // the ridge runs along the front; a church's runs back from it
    const ridge = sideways !== (type === "church") ? "y" : "x";
    const rx = ridge === "y" ? OH : 0, ry = ridge === "x" ? OH : 0;
    gables.push({ x0: x - rx, y0: y - ry, x1: x1 + rx, y1: y1 + ry, z, h: RISE, ridge, roof: art.teja, wall });
    if (ridge === "x") { beams(x, y - BEAMS, x1, y - OH + 2); beams(x, y1 + OH - 2, x1, y1 + BEAMS); }
    else { beams(x - BEAMS, y, x - OH + 2, y1); beams(x1 + OH - 2, y, x1 + BEAMS, y1); }
    if (type === "church") { // a cross over the front end of the ridge
      const cx = p.front === "w" ? x + 10 : p.front === "e" ? x1 - 10 : x + w / 2, cy = p.front === "n" ? y + 10 : p.front === "s" ? y1 - 10 : y + h / 2;
      flat(cx - 1.5, cy - 8, cx + 1.5, cy + 8, top + RISE + 2, ink.iron); flat(cx - 6, cy - 4, cx + 6, cy - 1, top + RISE + 2.2, ink.iron);
    }
  }

  const big = type === "church" || type === "congress", dw = big ? 24 : DOOR_W, dh = big ? 30 : DOOR_H, at = Math.min(width - dw / 2 - 2, Math.max(dw / 2 + 2, width / 2));
  onFront(0, width, 0, 0.6, 0, BASE_H, stone ? ink.stoneDark : ink.base[color]);
  onFront(at - dw / 2, at + dw / 2, 0, 1, 0, dh, wood);
  if (p.balcony && floors > 1) for (let f = 1; f < (civic ? floors : 2); f++) {
    const half = civic ? width / 2 - 8 : Math.min(width / 2 - 4, 26), a = width / 2 - half, b = width / 2 + half, f0 = f * floorH + 1;
    onFront(a, b, 0, BALCONY, f0, f0 + 3, wood);
    onFront(a, b, BALCONY - 1.5, BALCONY, f0 + 10, f0 + 12, wood);
    for (const post of [a, b - 1.5]) onFront(post, post + 1.5, BALCONY - 1.5, BALCONY, f0 + 3, f0 + 10, wood);
  }
  if (type === "museum" || type === "library") { // on the front wing's roof
    const s = Math.min(SIGN, width - 8), wing = court ? (p.front === "n" ? (y + court.y0) / 2 : p.front === "w" ? (x + court.x0) / 2 : p.front === "e" ? (x1 + court.x1) / 2 : (y1 + court.y1) / 2) : sideways ? x + w / 2 : y + h / 2;
    const cx = sideways ? wing : x + w / 2, cy = sideways ? y + h / 2 : wing;
    box(cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2, top + RISE, top + RISE + 6, type === "library" ? atlas.civic.signs.school : atlas.signs.banco, ink.iron);
  }
  return true;
}
