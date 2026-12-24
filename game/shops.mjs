// Businesses: an awning over the sidewalk on the south front, and an icon sign on that front, or on the roof where another house
// stands against it. Visual only, except that gas pumps block Kino (the pump itself is a prop: houses.mjs). Objects are loadTiled's: { type, x, y, w, h, properties }.
import { zAt } from "./kit/inset.mjs";
import { SIGN as BOARD } from "./kit/td-glsl.mjs";
import { FACING } from "./kit/td-mesh.mjs";
const OUT = 7; // how far an awning comes out. Only over a south face: seen from there, one on a side or behind is a stripe that nobody reads (owner)
const LOW_Z0 = 24, LOW_Z1 = 27, AWN_SOUTH = 28; // on a south face, over the door of its front; AWN_SOUTH: just above it
const SIGN = 52, SIGN_MARGIN = 8, SIGN_H = 16; // the sign clears the tallest roof detail (14)
const FRONT_SIGN_MOST = 48, FRAME = 1.5;

/** facade(o, uv, shop): where that building's south front is free to the ground, stands its sign on it (into facade.decals),
 *  square on screen and as large as a person, and says so. Under it a shop's awning, or a civic building's first floor.
 *  facade.hung: the objects that got theirs there. */
export function frontSigns(atlas, { tile, floorH, inset, person = 28 }) {
  const facade = (o, uv, shop = false) => {
    const mid = o.properties?.mid ?? o.x + o.w / 2; // a site's sign is over its door (entrances.mjs)
    const rect = inset.rectAt(Math.floor(mid / tile), Math.floor((o.y + o.h - 1) / tile));
    if (!rect?.T || rect.base) return false;
    const side = shop ? person : Math.min(FRONT_SIGN_MOST, Math.max(person, 0.5 * rect.T)), foot = rect.S(shop ? AWN_SOUTH : floorH);
    const RISES = 0.7, z0 = zAt(rect, foot); // it hangs as from the first floor's wall, however squeezed the floors behind it are; the shader puts it before them
    const board = (grow, z, face) => {
      const x0 = mid - side / 2 - grow, x1 = x0 + side + 2 * grow;
      const at = (x, s, u, v) => [x, rect.y1 + 0.5, z0 + (s - foot) * RISES + z, u, v], high = foot + side + grow, low = foot - grow;
      const quad = [at(x0, high, face.u0, face.v0), at(x1, high, face.u1, face.v0), at(x1, low, face.u1, face.v1), at(x0, low, face.u0, face.v1)];
      facade.decals.push({ x0, y0: rect.y1 + 0.5 - high, x1, y1: rect.y1 + 0.5, z: quad[0][2], quad, shade: 1 + BOARD * FACING, up: [high, high, low, low], placed: true });
    };
    board(FRAME, 1, atlas.props.dark);
    board(0, 1.5, uv);
    facade.hung.add(o);
    return true;
  };
  facade.decals = [];
  facade.hung = new Set();
  return facade;
}

export function shopBoxes(objects, atlas, { tile, floorH, roofDepthAt = () => Infinity, facade = () => false }) {
  const boxes = [];
  const add = (x0, y0, x1, y1, z0, z1, top, side = top) => boxes.push({ x0, y0, x1, y1, z0, z1, top, side });
  for (const o of objects) {
    const { type, x, y, w, h, properties: p } = o;
    if (!atlas.signs[type] || type === "cine") continue; // cinema.mjs builds the cinemas
    const faces = p.faces ?? "", cloth = atlas.awnings[type], edge = atlas.valances?.[type] ?? cloth;
    const fronted = facade(o, atlas.signs[type], true); // then the sign is on the south front, under an awning
    for (let i = 0; i < w; i += tile) {
      const a = x + i, b = Math.min(a + tile, x + w);
      if (cloth && (faces.includes("s") || fronted)) add(a, y + h, b, y + h + OUT, LOW_Z0, LOW_Z1, cloth, edge);
    }
    if (fronted) continue;
    const size = Math.min(SIGN, w - SIGN_MARGIN, h - SIGN_MARGIN, Math.max(16, roofDepthAt(x + w / 2, y + h / 2) - 6)), sx = x + (w - size) / 2, sy = y + (h - size) / 2, roof = (p.floors ?? 1) * floorH;
    add(sx, sy, sx + size, sy + size, roof, roof + SIGN_H, atlas.signs[type], atlas.props.dark);
    boxes.at(-1).rigid = true;
  }
  return boxes;
}

/** "col,row" of every pump cell. */
export const pumpCells = (objects, tile) => new Set(objects.filter((o) => o.type === "pump").map((o) => `${Math.floor((o.x + o.w / 2) / tile)},${Math.floor((o.y + o.h / 2) / tile)}`));
