// Kino's collision: one axis-aligned box swept against a grid of solid cells, x first, then y. Each axis stops at the
// first solid cell it would enter, so a push into a wall keeps its full speed along the wall (no seam snags, no
// tunnelling at any step size). Outside the grid counts as solid. Pure and allocation-free per move.
// Thin things (walls, trunks) are free rects, swept the same way after the cells.
const EPS = 1e-6;

/** Samples isSolid(col, row) once into { cols, rows, size, cells }; rects ([{ x, y, w, h }]) are bucketed per cell. */
export function solidGrid(cols, rows, size, isSolid, rects = []) {
  const cells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells[r * cols + c] = isSolid(c, r) ? 1 : 0;
  const buckets = rects.length ? new Array(cols * rows) : null;
  for (const q of rects) {
    for (let r = Math.max(0, Math.floor(q.y / size)); r < Math.min(rows, Math.ceil((q.y + q.h) / size)); r++) {
      for (let c = Math.max(0, Math.floor(q.x / size)); c < Math.min(cols, Math.ceil((q.x + q.w) / size)); c++) (buckets[r * cols + c] ??= []).push(q);
    }
  }
  return { cols, rows, size, cells, buckets };
}

/** g with more rects, and without those that `but` finds; the grid itself left as it is: for one who is stopped by other things than the rest. A cell left without any has no list (touchesSolid). */
export function withRects(g, rects, but = null) {
  const buckets = g.buckets ? (but ? Array.from(g.buckets, (list) => { if (!list?.some(but)) return list; const left = list.filter((q) => !but(q)); return left.length ? left : undefined; }) : g.buckets.slice()) : new Array(g.cols * g.rows), s = g.size;
  for (const q of rects) {
    for (let r = Math.max(0, Math.floor(q.y / s)); r < Math.min(g.rows, Math.ceil((q.y + q.h) / s)); r++) {
      for (let c = Math.max(0, Math.floor(q.x / s)); c < Math.min(g.cols, Math.ceil((q.x + q.w) / s)); c++) buckets[r * g.cols + c] = [...(buckets[r * g.cols + c] ?? []), q];
    }
  }
  return { ...g, buckets };
}

export function isSolidCell(g, c, r) {
  return c < 0 || r < 0 || c >= g.cols || r >= g.rows || g.cells[r * g.cols + c] === 1;
}

/** True when the cell is solid or any rect reaches into it. */
export const touchesSolid = (g, c, r) => isSolidCell(g, c, r) || !!g.buckets?.[r * g.cols + c];

/** Is any of the box { x, y, w, h } in something solid? */
export function boxSolid(g, b) {
  for (let r = Math.floor(b.y / g.size); r * g.size < b.y + b.h; r++) for (let c = Math.floor(b.x / g.size); c * g.size < b.x + b.w; c++) {
    if (isSolidCell(g, c, r)) return true;
    const list = g.buckets?.[r * g.cols + c];
    if (list) for (let k = 0; k < list.length; k++) { const q = list[k]; if (q.x < b.x + b.w && q.x + q.w > b.x && q.y < b.y + b.h && q.y + q.h > b.y) return true; }
  }
  return false;
}

/** The share of the cell under the grid's rects, 0..1; rects that do not overlap one another. */
export function coverOf(g, c, r) {
  const list = g.buckets?.[r * g.cols + c], s = g.size;
  let area = 0;
  for (let i = 0; list && i < list.length; i++) {
    const q = list[i];
    area += (Math.min(q.x + q.w, (c + 1) * s) - Math.max(q.x, c * s)) * (Math.min(q.y + q.h, (r + 1) * s) - Math.max(q.y, r * s));
  }
  return area / (s * s);
}

// True when any cell of column c between rows r0..r1 (or of row r between columns, with byRow) is solid.
const lineSolid = (g, fixed, a0, a1, byRow) => {
  for (let i = a0; i <= a1; i++) if (byRow ? isSolidCell(g, i, fixed) : isSolidCell(g, fixed, i)) return true;
  return false;
};

// Where b's x (or y, without alongX) may get to on its way to `to`: flush against the first rect ahead. A rect the box
// already overlaps is not ahead, so it can always be left.
const clipRects = (g, b, to, alongX) => {
  const s = g.size, from = alongX ? b.x : b.y, len = alongX ? b.w : b.h, fwd = to > from;
  const side = alongX ? b.y : b.x, sideLen = alongX ? b.h : b.w;
  const a0 = Math.max(0, Math.floor(Math.min(from, to) / s)), a1 = Math.min((alongX ? g.cols : g.rows) - 1, Math.floor((Math.max(from, to) + len) / s));
  const s0 = Math.floor((side + EPS) / s), s1 = Math.ceil((side + sideLen - EPS) / s) - 1;
  for (let i = a0; i <= a1; i++) for (let j = s0; j <= s1; j++) {
    const list = g.buckets[alongX ? j * g.cols + i : i * g.cols + j];
    if (!list) continue;
    for (let k = 0; k < list.length; k++) {
      const q = list[k], lo = alongX ? q.x : q.y, hi = lo + (alongX ? q.w : q.h), sLo = alongX ? q.y : q.x, sHi = sLo + (alongX ? q.h : q.w);
      if (sLo >= side + sideLen - EPS || sHi <= side + EPS) continue;
      if (fwd) { if (lo >= from + len - EPS && lo < to + len) to = lo - len; }
      else if (hi <= from + EPS && hi > to) to = hi;
    }
  }
  return to;
};

/** Moves b = { x, y, w, h } by dx, then dy, stopping each axis flush against the first solid cell or rect. Returns b. */
export function moveBox(b, dx, dy, g) {
  const s = g.size;
  if (dx !== 0) {
    const r0 = Math.floor((b.y + EPS) / s), r1 = Math.ceil((b.y + b.h - EPS) / s) - 1;
    let x = b.x + dx;
    if (dx > 0) {
      const e0 = b.x + b.w, e1 = e0 + dx;
      for (let c = Math.floor(e0 / s); c * s < e1; c++) {
        if (c * s < e0 - EPS) continue; // the column the box already stands in
        if (lineSolid(g, c, r0, r1, false)) { x = c * s - b.w; break; }
      }
    } else {
      const e0 = b.x, e1 = e0 + dx;
      for (let c = Math.ceil(e0 / s) - 1; (c + 1) * s > e1; c--) {
        if ((c + 1) * s > e0 + EPS) continue;
        if (lineSolid(g, c, r0, r1, false)) { x = (c + 1) * s; break; }
      }
    }
    b.x = g.buckets ? clipRects(g, b, x, true) : x;
  }
  if (dy !== 0) {
    const c0 = Math.floor((b.x + EPS) / s), c1 = Math.ceil((b.x + b.w - EPS) / s) - 1;
    let y = b.y + dy;
    if (dy > 0) {
      const e0 = b.y + b.h, e1 = e0 + dy;
      for (let r = Math.floor(e0 / s); r * s < e1; r++) {
        if (r * s < e0 - EPS) continue;
        if (lineSolid(g, r, c0, c1, true)) { y = r * s - b.h; break; }
      }
    } else {
      const e0 = b.y, e1 = e0 + dy;
      for (let r = Math.ceil(e0 / s) - 1; (r + 1) * s > e1; r--) {
        if ((r + 1) * s > e0 + EPS) continue;
        if (lineSolid(g, r, c0, c1, true)) { y = (r + 1) * s; break; }
      }
    }
    b.y = g.buckets ? clipRects(g, b, y, false) : y;
  }
  return b;
}
