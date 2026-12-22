// Kino's collision: one axis-aligned box swept against a grid of solid cells, x first, then y. Each axis stops at the
// first solid cell it would enter, so a push into a wall keeps its full speed along the wall (no seam snags, no
// tunnelling at any step size). Outside the grid counts as solid. Pure and allocation-free per move.
const EPS = 1e-6;

/** Samples isSolid(col, row) once into { cols, rows, size, cells }. */
export function solidGrid(cols, rows, size, isSolid) {
  const cells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells[r * cols + c] = isSolid(c, r) ? 1 : 0;
  return { cols, rows, size, cells };
}

export function isSolidCell(g, c, r) {
  return c < 0 || r < 0 || c >= g.cols || r >= g.rows || g.cells[r * g.cols + c] === 1;
}

// True when any cell of column c between rows r0..r1 (or of row r between columns, with byRow) is solid.
const lineSolid = (g, fixed, a0, a1, byRow) => {
  for (let i = a0; i <= a1; i++) if (byRow ? isSolidCell(g, i, fixed) : isSolidCell(g, fixed, i)) return true;
  return false;
};

/** Moves b = { x, y, w, h } by dx, then dy, stopping each axis flush against the first solid cell. Returns b. */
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
    b.x = x;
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
    b.y = y;
  }
  return b;
}
