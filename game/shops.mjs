// Businesses seen from above: an awning over the sidewalk on each shop face and an icon sign on the roof. Visual only,
// except that gas pumps block Kino. Objects are loadTiled's: { type, x, y, w, h, properties }.
const OUT = 7, AWN_Z0 = 20, AWN_Z1 = 23; // awning depth and height
const LOW_Z0 = 8, LOW_Z1 = 11; // on a south face it is behind whoever stands before the shop: under their heads (12 to 16)
const SIGN = 52, SIGN_MARGIN = 8, SIGN_H = 16; // the sign clears the tallest roof detail (14)
const PUMP_W = 10, PUMP_D = 16, PUMP_H = 14;

export function shopBoxes(objects, atlas, { tile, floorH }) {
  const boxes = [];
  const add = (x0, y0, x1, y1, z0, z1, top, side = top) => boxes.push({ x0, y0, x1, y1, z0, z1, top, side });
  // The cloth starts at the wall: turned over where the wall is at its other side.
  const over = ({ u0, v0, u1, v1 }, across) => (across ? { u0: u1, v0, u1: u0, v1 } : { u0, v0: v1, u1, v1: v0 });
  for (const { type, x, y, w, h, properties: p } of objects) {
    if (type === "pump") {
      const px = x + (w - PUMP_W) / 2, py = y + (h - PUMP_D) / 2;
      add(px, py, px + PUMP_W, py + PUMP_D, 0, PUMP_H, atlas.pump);
    }
    if (!atlas.signs[type] || type === "cine") continue; // cinema.mjs builds the cinemas
    const faces = p.faces ?? "", cloth = atlas.awnings[type], clothV = atlas.awningsV[type], edge = atlas.valances?.[type] ?? cloth;
    for (let i = 0; i < w; i += tile) {
      const a = x + i, b = Math.min(a + tile, x + w);
      if (faces.includes("n")) add(a, y - OUT, b, y, AWN_Z0, AWN_Z1, over(cloth, false), edge);
      if (faces.includes("s")) add(a, y + h, b, y + h + OUT, LOW_Z0, LOW_Z1, cloth, edge);
    }
    for (let i = 0; i < h; i += tile) {
      const a = y + i, b = Math.min(a + tile, y + h);
      if (faces.includes("w")) add(x - OUT, a, x, b, AWN_Z0, AWN_Z1, over(clothV, true), edge);
      if (faces.includes("e")) add(x + w, a, x + w + OUT, b, AWN_Z0, AWN_Z1, clothV, edge);
    }
    const size = Math.min(SIGN, w - SIGN_MARGIN, h - SIGN_MARGIN), sx = x + (w - size) / 2, sy = y + (h - size) / 2, roof = (p.floors ?? 1) * floorH;
    add(sx, sy, sx + size, sy + size, roof, roof + SIGN_H, atlas.signs[type], atlas.props.dark);
  }
  return boxes;
}

/** "col,row" of every pump cell. */
export const pumpCells = (objects, tile) => new Set(objects.filter((o) => o.type === "pump").map((o) => `${Math.floor((o.x + o.w / 2) / tile)},${Math.floor((o.y + o.h / 2) / tile)}`));
