// Chunked static city meshes for the top-down WebGL renderer (MIT, no dependencies).
// Vertex = 6 floats: x, y, z, u, v, shade. Every face winds counter-clockwise around its outward normal in world
// space; lookDown mirrors the axes, so on screen camera-facing faces are clockwise (the renderer culls with frontFace CW).

const ROOF = 1, SOUTH = 0.85, EAST_WEST = 0.7, NORTH = 0.55;

/** Bake the map into chunk x chunk tile meshes. Hidden faces are never emitted: no ground under buildings, no wall
 *  floors below a neighbour's roof. Walls get one quad per floor so each maps the whole one-floor atlas cell. */
export function buildChunks({ cols, rows, tile, floorH, chunk, groundAt, buildingAt }) {
  const floorsAt = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : buildingAt(c, r)?.floors ?? 0);
  const chunks = [];
  for (let r0 = 0; r0 < rows; r0 += chunk) {
    for (let c0 = 0; c0 < cols; c0 += chunk) {
      const c1 = Math.min(c0 + chunk, cols), r1 = Math.min(r0 + chunk, rows);
      const v = [], idx = [];
      let maxZ = 0;
      const vert = (x, y, z, u, w, s) => { v.push(x, y, z, u, w, s); };
      const quad = () => { const n = v.length / 6 - 4; idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
      const flat = (x0, y0, x1, y1, z, uv) => {
        vert(x0, y0, z, uv.u0, uv.v0, ROOF); vert(x1, y0, z, uv.u1, uv.v0, ROOF);
        vert(x1, y1, z, uv.u1, uv.v1, ROOF); vert(x0, y1, z, uv.u0, uv.v1, ROOF);
        quad();
      };
      // Edge A->B with A on the outside viewer's right; floors `from`..floors-1, cell top (v0) at each floor's top.
      const wall = (ax, ay, bx, by, from, floors, uv, s) => {
        for (let f = from; f < floors; f++) {
          const za = f * floorH, zb = za + floorH;
          vert(ax, ay, za, uv.u1, uv.v1, s); vert(ax, ay, zb, uv.u1, uv.v0, s);
          vert(bx, by, zb, uv.u0, uv.v0, s); vert(bx, by, za, uv.u0, uv.v1, s);
          quad();
        }
      };
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          const x0 = c * tile, y0 = r * tile, x1 = x0 + tile, y1 = y0 + tile, b = buildingAt(c, r);
          if (!b) {
            const g = groundAt(c, r);
            if (g) flat(x0, y0, x1, y1, 0, g);
            continue;
          }
          const n = b.floors, top = n * floorH;
          if (top > maxZ) maxZ = top;
          flat(x0, y0, x1, y1, top, b.roof);
          wall(x0, y1, x1, y1, floorsAt(c, r + 1), n, b.wall, SOUTH);
          wall(x1, y0, x0, y0, floorsAt(c, r - 1), n, b.wall, NORTH);
          wall(x1, y1, x1, y0, floorsAt(c + 1, r), n, b.wall, EAST_WEST);
          wall(x0, y0, x0, y1, floorsAt(c - 1, r), n, b.wall, EAST_WEST);
        }
      }
      if (v.length / 6 > 65536) throw new Error(`td-mesh: chunk at ${c0},${r0} has more than 65536 vertices; use a smaller chunk`);
      chunks.push({
        x0: c0 * tile, y0: r0 * tile, x1: c1 * tile, y1: r1 * tile, maxZ,
        vertices: new Float32Array(v), indices: new Uint16Array(idx), tris: idx.length / 3,
      });
    }
  }
  return chunks;
}

/** Fill `out` with the chunks overlapping `rect` ({ x, y, w, h }, the camera's ground rectangle) and return how many.
 *  The ground rect is enough: anything above the ground projects further from the screen centre, never into view. */
export function visibleChunks(chunks, rect, out) {
  const rx1 = rect.x + rect.w, ry1 = rect.y + rect.h;
  let n = 0;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (c.x0 < rx1 && c.x1 > rect.x && c.y0 < ry1 && c.y1 > rect.y) out[n++] = c;
  }
  return n;
}
