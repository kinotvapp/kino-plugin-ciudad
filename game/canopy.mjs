// What stands over Kino while he is behind it (houses.mjs): drawn again over his picture, the crowns of trees and the
// posts see-through, the rest whole. Pure; only createCanopy allocates.
import { STANDING_Z } from "./kit/topdown-gl.mjs";
const CELL = 128, MOST = 10; // MOST: what the renderer draws
const SEEN = 0.6, BEHIND = 12, SIDE = 12; // BEHIND, SIDE: how far behind the foot and how far under a crown he is for all of it
const BODY = 4; // half of his 8x8 box, as in main.js
const PAD = 4; // around his picture: the eye's perspective between its height and his
const LIFT = 0.25; // over its own drawing in the city, for the depth test
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** How much of q is drawn over a picture of side `size` centred on (x, y): 0 once his feet are at its foot's line or
 *  south of it. A sheer one comes in smoothly behind it and from the sides. */
export function veilOf(q, x, y, size) {
  const h = size / 2, feet = y + size * 0.44; // as in main.js
  // His feet hang 10 under his box: straight behind a footprint that low, the line is that much south of it.
  const line = q.back !== undefined && x + BODY > q.sx0 && x - BODY < q.sx1 ? Math.max(q.y1, q.back + 11) : q.y1;
  const wide = Math.min(x + h, q.x1) - Math.max(x - h, q.x0), high = Math.min(y + h, q.y1) - Math.max(y - h, q.y0);
  if (feet >= line || wide <= 0 || high <= 0) return 0;
  return q.sheer ? SEEN * smooth((q.y1 - feet) / BEHIND) * smooth(wide / SIDE) * smooth(high / SIDE) : 1;
}

export function createCanopy(veils) {
  const grid = new Map(), found = [];
  let wide = 0, tall = 0;
  for (const q of veils) { // by the cell of its foot
    const key = Math.floor(q.y1 / CELL) * 4096 + Math.floor((q.x0 + q.x1) / 2 / CELL);
    (grid.get(key) ?? grid.set(key, []).get(key)).push(q);
    wide = Math.max(wide, (q.x1 - q.x0) / 2); tall = Math.max(tall, q.y1 - q.y0);
  }
  /** Queues on the renderer what covers the picture of side `size` at (x, y). phase: which drawing of the fountains. */
  function draw(gl, x, y, size, phase) {
    const h = size / 2, c1 = Math.floor((x + h + wide) / CELL), r1 = Math.floor((y + h + tall) / CELL);
    found.length = 0;
    for (let r = Math.floor((y - h) / CELL); r <= r1; r++) for (let c = Math.floor((x - h - wide) / CELL); c <= c1; c++) {
      const cell = grid.get(r * 4096 + c);
      if (cell) for (let i = 0; i < cell.length; i++) {
        const q = cell[i];
        if ((q.phase !== undefined && q.phase !== phase) || (q.live && !q.live.k) || veilOf(q, x, y, size) <= 0) continue;
        let j = found.length;
        for (; j > 0 && found[j - 1].y1 > q.y1; j--) found[j] = found[j - 1]; // far to near: the nearer covers
        found[j] = q;
      }
    }
    // Only the part over him: whatever else stands before it beside him is left alone.
    for (let i = Math.max(0, found.length - MOST); i < found.length; i++) {
      const q = found[i], { u0, v0, u1, v1 } = q.uv, top = q.quad ? q.quad[0][2] : q.z, foot = q.quad ? q.quad[2][2] : q.z;
      const x0 = Math.max(q.x0, x - h - PAD), x1 = Math.min(q.x1, x + h + PAD), y0 = Math.max(q.y0, y - h - PAD), y1 = Math.min(q.y1, y + h + PAD);
      const s0 = (x0 - q.x0) / (q.x1 - q.x0), s1 = (x1 - q.x0) / (q.x1 - q.x0), t0 = (y0 - q.y0) / (q.y1 - q.y0), t1 = (y1 - q.y0) / (q.y1 - q.y0);
      gl.ghost(x0, y0, x1, y1, top + (foot - top) * t0 + LIFT, top + (foot - top) * t1 + LIFT,
        u0 + (u1 - u0) * s0, v0 + (v1 - v0) * t0, u0 + (u1 - u0) * s1, v0 + (v1 - v0) * t1, veilOf(q, x, y, size) * (q.live?.k ?? 1), Math.min(top, foot) < STANDING_Z && Math.max(top, foot) > STANDING_Z ? q.y1 : undefined);
    }
  }
  return { draw };
}
