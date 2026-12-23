// The shadows the static city casts on the ground, built once in the same chunks as td-mesh.mjs's (MIT, no dependencies).
// Vertex = 6 floats: x, y, height, u, v, side. The renderer moves each by its height along the sun's shift and by its side across it;
// u under 0 is solid, the rest is a picture of the atlas, cut out. The shift always goes down the screen, so what faces north adds nothing.
const SOLID = -1;

/** Takes buildChunks's input. A solid that stands on the ground covers its own footprint, so its shadow is its south, east and west
 *  edges, each swept from the ground to its height: with the shift, that is the whole outline moved and all it has passed over.
 *  `casts`: [{ x, y, r, quad: 4 x [x, y, height, u, v, side] }], r = how far from (x, y) it reaches with no shift. */
export function buildShadows({ cols, rows, tile, floorH, chunk, buildingAt, parapetH = 3, boxes = [], gables = [], casts = [] }) {
  const perRow = Math.ceil(cols / chunk), span = chunk * tile, out = [];
  const at = (p, n) => Math.min(Math.max(Math.floor(p / span), 0), Math.ceil(n / chunk) - 1);
  const mine = (x, y) => (out[at(y, rows) * perRow + at(x, cols)] ??= { v: [], idx: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, high: 0 });
  const quad = (o, points, r = 0) => {
    const n = o.v.length / 6;
    for (const [x, y, h, u = SOLID, w = 0, side = 0] of points) {
      o.v.push(x, y, h, u, w, side);
      o.x0 = Math.min(o.x0, x - r); o.y0 = Math.min(o.y0, y - r); o.x1 = Math.max(o.x1, x + r); o.y1 = Math.max(o.y1, y + r); o.high = Math.max(o.high, h);
    }
    o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const sweep = (o, ax, ay, bx, by, h) => quad(o, [[ax, ay, 0], [bx, by, 0], [bx, by, h], [ax, ay, h]]);

  const cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push(buildingAt(c, r) ?? null);
  const cell = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? null : cells[r * cols + c]), floors = (c, r) => cell(c, r)?.floors ?? 0;
  const high = (c, r) => floors(c, r) * floorH + (cell(c, r)?.gable ? 0 : parapetH);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!floors(c, r)) continue;
    const h = high(c, r), o = mine(c * tile, r * tile), edge = (i, j, di, dj) => floors(i, j) > floors(i + di, j + dj) && high(i, j) === h;
    // Whole runs of an edge of one height, inside the chunk.
    if (edge(c, r, 0, 1) && !(c % chunk && edge(c - 1, r, 0, 1))) {
      let e = c + 1; while (e % chunk && edge(e, r, 0, 1)) e++;
      sweep(o, c * tile, (r + 1) * tile, e * tile, (r + 1) * tile, h);
    }
    for (const d of [-1, 1]) if (edge(c, r, d, 0) && !(r % chunk && edge(c, r - 1, d, 0))) {
      let e = r + 1; while (e % chunk && edge(c, e, d, 0)) e++;
      const x = (c + (d > 0)) * tile;
      sweep(o, x, r * tile, x, e * tile, h);
    }
  }
  for (const { x0, y0, x1, y1, z0, z1 } of boxes) {
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = Math.min(x1 - x0, y1 - y0);
    // Not what stands on a roof nor what is stuck to a wall: the building's own shadow has it.
    if (w < 2 || floors(Math.floor(x / tile), Math.floor(y / tile))) continue;
    const o = mine(x, y);
    // What hangs is thin: one quad, from its underside to its top.
    if (z0 > 0) quad(o, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]]);
    else { sweep(o, x0, y1, x1, y1, z1); sweep(o, x1, y0, x1, y1, z1); sweep(o, x0, y0, x0, y1, z1); }
  }
  // Roofs: their own slopes, which reach further than the walls under them.
  for (const g of gables) {
    const o = mine((g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2), { x0, y0, x1, y1, z, h } = g, x = (x0 + x1) / 2, y = (y0 + y1) / 2, top = z + h;
    if (g.quad) quad(o, g.quad.map(([px, py, pz]) => [px, py, pz]));
    else if (g.ridge === "y") { quad(o, [[x0, y0, z], [x, y0, top], [x, y1, top], [x0, y1, z]]); quad(o, [[x, y0, top], [x1, y0, z], [x1, y1, z], [x, y1, top]]); }
    else { quad(o, [[x0, y0, z], [x1, y0, z], [x1, y, top], [x0, y, top]]); quad(o, [[x0, y, top], [x1, y, top], [x1, y1, z], [x0, y1, z]]); }
  }
  for (const c of casts) quad(mine(c.x, c.y), c.quad, c.r);
  return out.filter(Boolean).map(({ v, idx, ...o }) => {
    if (v.length / 6 > 65536) throw new Error(`td-shadow: chunk at ${o.x0},${o.y0} has more than 65536 vertices; use a smaller chunk`);
    return { ...o, vertices: new Float32Array(v), indices: new Uint16Array(idx), tris: idx.length / 3 };
  });
}

/** Fills `out` with the chunks whose shadows reach `rect` with this shift, and returns how many. */
export function visibleShadows(chunks, rect, dx, dy, out) {
  let n = 0;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i], x = c.high * dx, y = c.high * dy;
    if (c.x0 + Math.min(0, x) < rect.x + rect.w && c.x1 + Math.max(0, x) > rect.x && c.y0 + Math.min(0, y) < rect.y + rect.h && c.y1 + Math.max(0, y) > rect.y) out[n++] = c;
  }
  return n;
}
