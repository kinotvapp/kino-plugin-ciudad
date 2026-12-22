// Chunked static city meshes for the top-down WebGL renderer (MIT, no dependencies).
// Vertex = 6 floats: x, y, z, u, v, shade. Every face winds counter-clockwise around its outward normal in world
// space; lookDown mirrors the axes, so on screen camera-facing faces are clockwise (the renderer culls with frontFace CW).

const ROOF = 1, SOUTH = 0.85, EAST_WEST = 0.7, NORTH = 0.55, PARAPET_IN = 0.6;
const TINT_MIN = 0.9, TINT_RANGE = 0.16;
// Roof details: [width, depth, height, props key]. The skylight may turn 90 degrees.
const DETAILS = [[6, 6, 4, "metal"], [8, 8, 7, "tank"], [10, 6, 1, "glass"], [1, 1, 14, "dark"]];
const EDGE_CLEAR = 4, INNER_CLEAR = 2;

// Integer hash of a cell and a seed (deterministic, no state).
function hash(c, r, seed) {
  let h = (Math.imul(c, 374761393) + Math.imul(r, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Bake the map into chunk x chunk tile meshes. Hidden faces are never emitted: no ground under buildings, no wall
 *  floors below a neighbour's roof. Walls get one quad per floor so each maps the whole one-floor atlas cell.
 *  Roofs: a parapet (`parapetH` high, `parapetW` thick, uv from `buildingAt(...).trim`, else the wall) runs along
 *  every roof edge whose neighbour has fewer floors; each building (same-floors 4-connected cells) gets one roof tint;
 *  with `props` ({ metal, tank, glass, dark } uv rects) about one roof cell in four gets a small box, placed by `seed`.
 *  `boxes` ({ x0, y0, x1, y1, z0, z1, top, side }, world units, top/side uv rects) are extra solids without a bottom. */
export function buildChunks({ cols, rows, tile, floorH, chunk, groundAt, buildingAt, parapetH = 3, parapetW = 2, seed = 7, props = null, boxes = [] }) {
  // Whole-map pass first, so parapets, tints and details agree across chunk borders.
  const cells = new Array(cols * rows), fl = new Int32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const b = buildingAt(c, r) ?? null; cells[r * cols + c] = b; fl[r * cols + c] = b ? b.floors : 0; }
  const floorsAt = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : fl[r * cols + c]);
  const tint = buildingTints(cols, rows, fl, seed);
  const W = parapetW, H = parapetH;

  // Each box goes to the chunk holding its centre (clamped: an overhang may stick out of the map).
  const span = chunk * tile, at = (p, n) => Math.min(Math.max(Math.floor(p / span), 0), Math.ceil(n / chunk) - 1);
  const perRow = Math.ceil(cols / chunk), baked = [];
  for (const b of boxes) (baked[at((b.y0 + b.y1) / 2, rows) * perRow + at((b.x0 + b.x1) / 2, cols)] ??= []).push(b);

  const chunks = [];
  for (let r0 = 0; r0 < rows; r0 += chunk) {
    for (let c0 = 0; c0 < cols; c0 += chunk) {
      const c1 = Math.min(c0 + chunk, cols), r1 = Math.min(r0 + chunk, rows);
      const v = [], idx = [];
      let maxZ = 0;
      const vert = (x, y, z, u, w, s) => { v.push(x, y, z, u, w, s); };
      const quad = () => { const n = v.length / 6 - 4; idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
      // Upward-facing rectangle.
      const flat = (x0, y0, x1, y1, z, uv, s = ROOF) => {
        vert(x0, y0, z, uv.u0, uv.v0, s); vert(x1, y0, z, uv.u1, uv.v0, s);
        vert(x1, y1, z, uv.u1, uv.v1, s); vert(x0, y1, z, uv.u0, uv.v1, s);
        quad();
      };
      // Vertical rectangle on edge A->B from za to zb; its outward normal is up x (B - A) (A on the outside viewer's
      // right). The uv cell top (v0) sits at zb.
      const side = (ax, ay, bx, by, za, zb, uv, s) => {
        vert(ax, ay, za, uv.u1, uv.v1, s); vert(ax, ay, zb, uv.u1, uv.v0, s);
        vert(bx, by, zb, uv.u0, uv.v0, s); vert(bx, by, za, uv.u0, uv.v1, s);
        quad();
      };
      // Floors `from`..floors-1, one quad per floor.
      const wall = (ax, ay, bx, by, from, floors, uv, s) => {
        for (let f = from; f < floors; f++) side(ax, ay, bx, by, f * floorH, f * floorH + floorH, uv, s);
      };
      // Top and four sides; the bottom is never seen.
      const block = (x0, y0, x1, y1, z0, z1, top, uv) => {
        flat(x0, y0, x1, y1, z1, top);
        side(x0, y1, x1, y1, z0, z1, uv, SOUTH);
        side(x1, y0, x0, y0, z0, z1, uv, NORTH);
        side(x1, y1, x1, y0, z0, z1, uv, EAST_WEST);
        side(x0, y0, x0, y1, z0, z1, uv, EAST_WEST);
        if (z1 > maxZ) maxZ = z1;
      };
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          const x0 = c * tile, y0 = r * tile, x1 = x0 + tile, y1 = y0 + tile, b = cells[r * cols + c];
          if (!b) {
            const g = groundAt(c, r);
            if (g) flat(x0, y0, x1, y1, 0, g);
            continue;
          }
          const n = b.floors, top = n * floorH, roofShade = ROOF * tint[r * cols + c];
          const fN = floorsAt(c, r - 1), fS = floorsAt(c, r + 1), fE = floorsAt(c + 1, r), fW = floorsAt(c - 1, r);
          if (top > maxZ) maxZ = top;
          flat(x0, y0, x1, y1, top, b.roof, roofShade);
          wall(x0, y1, x1, y1, fS, n, b.wall, SOUTH);
          wall(x1, y0, x0, y0, fN, n, b.wall, NORTH);
          wall(x1, y1, x1, y0, fE, n, b.wall, EAST_WEST);
          wall(x0, y0, x0, y1, fW, n, b.wall, EAST_WEST);
          if (H <= 0 || W <= 0) continue;

          // Parapet on the exterior edges (neighbour lower). North/south strips run the full cell width, east/west
          // strips stop short of them, so convex corners close without overlapping caps; inner faces stop at the
          // crossing strip's inner face. Collinear edges of one building inside this chunk merge into one run (the
          // trim is constant along its rows, so a stretched run looks the same and costs a third of the triangles).
          const zt = top + H, trim = b.trim ?? b.wall;
          const eN = fN < n, eS = fS < n, eE = fE < n, eW = fW < n;
          const ix0 = eW ? x0 + W : x0, iy0 = eN ? y0 + W : y0;
          const runs = (cc, rr, dc, dr) => { const k = rr * cols + cc; return fl[k] === n && (cells[k].trim ?? cells[k].wall) === trim && floorsAt(cc + dc, rr + dr) < n; };
          if (eN && !(c > c0 && runs(c - 1, r, 0, -1))) {
            let e = c; while (e + 1 < c1 && runs(e + 1, r, 0, -1)) e++;
            const xe = (e + 1) * tile, ixe = floorsAt(e + 1, r) < n ? xe - W : xe;
            side(xe, y0, x0, y0, top, zt, trim, NORTH); flat(x0, y0, xe, y0 + W, zt, trim, roofShade); side(ix0, y0 + W, ixe, y0 + W, top, zt, trim, PARAPET_IN);
          }
          if (eS && !(c > c0 && runs(c - 1, r, 0, 1))) {
            let e = c; while (e + 1 < c1 && runs(e + 1, r, 0, 1)) e++;
            const xe = (e + 1) * tile, ixe = floorsAt(e + 1, r) < n ? xe - W : xe;
            side(x0, y1, xe, y1, top, zt, trim, SOUTH); flat(x0, y1 - W, xe, y1, zt, trim, roofShade); side(ixe, y1 - W, ix0, y1 - W, top, zt, trim, PARAPET_IN);
          }
          if (eE && !(r > r0 && runs(c, r - 1, 1, 0))) {
            let e = r; while (e + 1 < r1 && runs(c, e + 1, 1, 0)) e++;
            const ye = (e + 1) * tile, iye = floorsAt(c, e + 1) < n ? ye - W : ye;
            side(x1, ye, x1, y0, top, zt, trim, EAST_WEST); flat(x1 - W, iy0, x1, iye, zt, trim, roofShade); side(x1 - W, iy0, x1 - W, iye, top, zt, trim, PARAPET_IN);
          }
          if (eW && !(r > r0 && runs(c, r - 1, -1, 0))) {
            let e = r; while (e + 1 < r1 && runs(c, e + 1, -1, 0)) e++;
            const ye = (e + 1) * tile, iye = floorsAt(c, e + 1) < n ? ye - W : ye;
            side(x0, y0, x0, ye, top, zt, trim, EAST_WEST); flat(x0, iy0, x0 + W, iye, zt, trim, roofShade); side(x0 + W, iye, x0 + W, iy0, top, zt, trim, PARAPET_IN);
          }
          // Concave corner: neither side here is exterior, the diagonal is lower, and a same-height neighbour's
          // parapet ends at this corner; a W x W post closes the run.
          const post = (fa, fb, fd) => fd < n && fa >= n && fb >= n && (fa === n || fb === n);
          const pNW = post(fN, fW, floorsAt(c - 1, r - 1)), pNE = post(fN, fE, floorsAt(c + 1, r - 1));
          const pSW = post(fS, fW, floorsAt(c - 1, r + 1)), pSE = post(fS, fE, floorsAt(c + 1, r + 1));
          if (pNW) { flat(x0, y0, x0 + W, y0 + W, zt, trim, roofShade); side(x0 + W, y0 + W, x0 + W, y0, top, zt, trim, PARAPET_IN); side(x0, y0 + W, x0 + W, y0 + W, top, zt, trim, PARAPET_IN); }
          if (pNE) { flat(x1 - W, y0, x1, y0 + W, zt, trim, roofShade); side(x1 - W, y0, x1 - W, y0 + W, top, zt, trim, PARAPET_IN); side(x1 - W, y0 + W, x1, y0 + W, top, zt, trim, PARAPET_IN); }
          if (pSW) { flat(x0, y1 - W, x0 + W, y1, zt, trim, roofShade); side(x0 + W, y1, x0 + W, y1 - W, top, zt, trim, PARAPET_IN); side(x0 + W, y1 - W, x0, y1 - W, top, zt, trim, PARAPET_IN); }
          if (pSE) { flat(x1 - W, y1 - W, x1, y1, zt, trim, roofShade); side(x1 - W, y1 - W, x1 - W, y1, top, zt, trim, PARAPET_IN); side(x1, y1 - W, x1 - W, y1 - W, top, zt, trim, PARAPET_IN); }
          if (zt > maxZ) maxZ = zt;

          // Roof detail: EDGE_CLEAR from exterior edges (so clear of the parapet), INNER_CLEAR from the other
          // edges and beyond any corner post.
          if (!props) continue;
          const h = hash(c, r, seed);
          if ((h & 3) !== 0) continue;
          const [dw0, dd0, dh, key] = DETAILS[(h >>> 2) & 3], turn = (h >>> 4) & 1, uv = props[key];
          if (!uv) continue;
          const dw = turn ? dd0 : dw0, dd = turn ? dw0 : dd0;
          const lx = x0 + (eW ? EDGE_CLEAR : INNER_CLEAR), hx = x1 - (eE ? EDGE_CLEAR : INNER_CLEAR);
          const ly = y0 + (eN ? EDGE_CLEAR : pNW || pNE ? W + INNER_CLEAR : INNER_CLEAR);
          const hy = y1 - (eS ? EDGE_CLEAR : pSW || pSE ? W + INNER_CLEAR : INNER_CLEAR);
          const sx = Math.floor(hx - lx - dw), sy = Math.floor(hy - ly - dd);
          if (sx < 0 || sy < 0) continue;
          const bx0 = lx + (((h >>> 5) & 1023) % (sx + 1)), by0 = ly + (((h >>> 15) & 1023) % (sy + 1));
          block(bx0, by0, bx0 + dw, by0 + dd, top, top + dh, uv, uv);
        }
      }
      // The chunk's rect grows with its boxes, or an overhang would vanish while still on screen.
      let bx0 = c0 * tile, by0 = r0 * tile, bx1 = c1 * tile, by1 = r1 * tile;
      for (const b of baked[(r0 / chunk) * perRow + c0 / chunk] ?? []) {
        block(b.x0, b.y0, b.x1, b.y1, b.z0, b.z1, b.top, b.side);
        bx0 = Math.min(bx0, b.x0); by0 = Math.min(by0, b.y0); bx1 = Math.max(bx1, b.x1); by1 = Math.max(by1, b.y1);
      }
      if (v.length / 6 > 65536) throw new Error(`td-mesh: chunk at ${c0},${r0} has more than 65536 vertices; use a smaller chunk`);
      chunks.push({
        x0: bx0, y0: by0, x1: bx1, y1: by1, maxZ,
        vertices: new Float32Array(v), indices: new Uint16Array(idx), tris: idx.length / 3,
      });
    }
  }
  return chunks;
}

// One roof tint per building: 4-connected cells with the same floors share the tint of the component's first cell in
// row-major order, a deterministic value in TINT_MIN..TINT_MIN + TINT_RANGE.
function buildingTints(cols, rows, fl, seed) {
  const size = cols * rows, tint = new Float32Array(size), seen = new Uint8Array(size), stack = new Int32Array(size);
  for (let start = 0; start < size; start++) {
    if (seen[start] || !fl[start]) continue;
    const n = fl[start], t = TINT_MIN + (TINT_RANGE * (hash(start % cols, (start / cols) | 0, seed + 1) % 1024)) / 1023;
    let sp = 0;
    stack[sp++] = start; seen[start] = 1;
    while (sp) {
      const i = stack[--sp], c = i % cols, r = (i / cols) | 0;
      tint[i] = t;
      if (c > 0 && !seen[i - 1] && fl[i - 1] === n) { seen[i - 1] = 1; stack[sp++] = i - 1; }
      if (c < cols - 1 && !seen[i + 1] && fl[i + 1] === n) { seen[i + 1] = 1; stack[sp++] = i + 1; }
      if (r > 0 && !seen[i - cols] && fl[i - cols] === n) { seen[i - cols] = 1; stack[sp++] = i - cols; }
      if (r < rows - 1 && !seen[i + cols] && fl[i + cols] === n) { seen[i + cols] = 1; stack[sp++] = i + cols; }
    }
  }
  return tint;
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
