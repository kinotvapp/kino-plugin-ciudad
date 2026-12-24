// Is something built south of Kino, over his legs? Then what hangs below his box is drawn behind it (topdown-gl.mjs hero).
// What is built is drawn leaning north (td-math.mjs). Buildings north of him or beside him never count. Pure; only createBehind allocates.
import { LEAN_MOST, leanOf } from "./kit/td-math.mjs";
import { BODY } from "./stance.mjs";

const BOX = 4; // half of his 8x8 box, as in main.js: its south edge is where he is cut
const HALF = 8 * BODY, FEET = 16 * BODY; // of his picture: half as wide as his figure, and down to its lower edge
const REACH = 96, SIDE = 48; // how far south and aside a tall thing can stand and still lean over him, at the map's edges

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
    const k = ez / (ez - z), top = ey + (y0 - leanOf(z) - ey) * k;
    if (top < y + FEET && ex + (x1 - ex) * k > x - HALF && ex + (x0 - ex) * k < x + HALF) cut = Math.min(cut, top);
  };
  /** The height on the ground where his picture at (px, py) goes behind, Infinity: nowhere. The eye is over (eyeX, eyeY), eyeZ high. */
  return function cutOf(px, py, eyeX, eyeY, eyeZ) {
    x = px; y = py; ex = eyeX; ey = eyeY; ez = eyeZ; cut = Infinity;
    for (let r = Math.floor((y + BOX - 1) / tile); r <= Math.floor((y + REACH + LEAN_MOST) / tile); r++) {
      for (let c = Math.floor((x - SIDE) / tile); c <= Math.floor((x + SIDE) / tile); c++) {
        const floors = floorsAt(c, r);
        if (floors) meet(c * tile, r * tile, (c + 1) * tile, floors * floorH);
        const list = grid.get(r * 4096 + c);
        if (list) for (let i = 0; i < list.length; i++) { const q = list[i]; meet(q.x0, q.y0, q.x1, q.z1 ?? q.z + (q.h ?? 0)); }
      }
    }
    // Never further up him than a house at his feet reaches: a tower that leans far over him, at the map's edge, leaves his head.
    return cut === Infinity ? cut : Math.max(y - LEAN_MOST, Math.min(y + BOX, cut));
  };
}
