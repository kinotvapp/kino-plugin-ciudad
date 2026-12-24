// Is something built just south of Kino, over his legs? Then what hangs below his box is hidden behind it (topdown-gl.mjs hero).
// The eye looks nearly straight down, and a height is seen as no more than SEEN_HIGH (td-math.mjs): only what is close can reach him.
// Buildings north of him or beside him never count. Pure; only createBehind allocates.
import { SEEN_HIGH } from "./kit/td-math.mjs";
import { BODY } from "./stance.mjs";

const BOX = 4; // half of his 8x8 box, as in main.js: its south edge is where he is cut
const HALF = 8 * BODY, FEET = 16 * BODY; // of his picture: half as wide as his figure, and down to its lower edge
const REACH = 32, SIDE = 48; // how far south and aside a thing can stand and still be seen over him, at the map's edges

/** rects: what is not a tile: { x0, y0, x1, y1 } and its top, z1 (boxes) or z + h (gables). floorsAt(c, r): of the building tile there, or 0. */
export function createBehind(rects, floorsAt, { tile, floorH }) {
  const grid = new Map(); // by the row of its north edge and every column it spans
  for (const q of rects) {
    const r = Math.floor(q.y0 / tile);
    for (let c = Math.floor(q.x0 / tile); c <= Math.floor((q.x1 - 1) / tile); c++) {
      const key = r * 4096 + c;
      (grid.get(key) ?? grid.set(key, []).get(key)).push(q);
    }
  }
  let x = 0, y = 0, ex = 0, ey = 0, ez = 0, cut = Infinity;
  // The eye sees what stands z high further from below itself, by k.
  const meet = (x0, y0, x1, z) => {
    if (y0 < y + BOX - 1) return; // it does not start south of him
    const k = ez / (ez - Math.min(z, SEEN_HIGH)), top = ey + (y0 - ey) * k;
    if (top < y + FEET && ex + (x1 - ex) * k > x - HALF && ex + (x0 - ex) * k < x + HALF) cut = Math.min(cut, top);
  };
  /** The height on the ground where his picture at (px, py) goes behind, Infinity: nowhere. The eye is over (eyeX, eyeY), eyeZ high. */
  return function cutOf(px, py, eyeX, eyeY, eyeZ) {
    x = px; y = py; ex = eyeX; ey = eyeY; ez = eyeZ; cut = Infinity;
    for (let r = Math.floor((y + BOX - 1) / tile); r <= Math.floor((y + REACH) / tile); r++) {
      for (let c = Math.floor((x - SIDE) / tile); c <= Math.floor((x + SIDE) / tile); c++) {
        const floors = floorsAt(c, r);
        if (floors) meet(c * tile, r * tile, (c + 1) * tile, floors * floorH);
        const list = grid.get(r * 4096 + c);
        if (list) for (let i = 0; i < list.length; i++) { const q = list[i]; meet(q.x0, q.y0, q.x1, q.z1 ?? q.z + (q.h ?? 0)); }
      }
    }
    // Never lower than the foot of his box.
    return cut === Infinity ? cut : Math.min(y + BOX, cut);
  };
}
