// Chunked static city meshes for the top-down WebGL renderer (MIT, no dependencies).
import { sameWarp } from "./inset.mjs";
// Vertex = 6 floats: x, y, z, u, v, shade + 8 * facing (0 flat; 1 to 4 a roof's slope to the north, east, south, west; 5 to 8 a wall):
// the renderer lights each facing by the hour, and the shade is what is the piece's own. Every face winds counter-clockwise around its outward normal in world
// space; lookDown mirrors the axes, so on screen camera-facing faces are clockwise (the renderer culls with frontFace CW).

export const FACING = 8;
// Facings of what is drawn flat in depth, so that people stand before it: a south wall, the sides of a box hung on it and its south face.
export const FRONT = 10, FRONT_SIDE = 11, FRONT_BOX = 12;
// The sides that show with the picture turned (13 is td-glsl.mjs's SIGN): an east side's ground floor, a west side from behind.
export const FRONT_EAST = 14, FRONT_WEST = 15;
// A vertex keeps its true place; how far up the screen it is drawn rides on its shade, UP for each quarter unit.
export const UP = 128;
/** The shade of a roof's slope that faces n, e, s or w. */
export const SLOPES = { n: 1 + FACING, e: 1 + 2 * FACING, s: 1 + 3 * FACING, w: 1 + 4 * FACING };
const NORTH = 1 + 5 * FACING, EAST = 1 + 6 * FACING, SOUTH = 1 + 7 * FACING, WEST = 1 + 8 * FACING;
const ROOF = 1, EAST_WEST = 0, PARAPET_IN = 0.6, GABLE_BAND = 0.2; // EAST_WEST: whichever of the two the side runs along
const across = (ay, by, s) => (s !== EAST_WEST ? s : ay > by ? EAST : WEST);
const TINT_MIN = 0.9, TINT_RANGE = 0.16;
// Roof details: [width, depth, height, props key, key of the sides]. Without sides, a flat cut-out that high over the roof.
// All but the tank are photographs, which turn 90 degrees with their footprint.
const DETAILS = [[9, 9, 4, "aircon", "plain"], [8, 8, 7, "tank", "tank"], [12, 8, 1, "skylight", "plain"], [17, 12, 3, "yagi"]];
const EDGE_CLEAR = 4, INNER_CLEAR = 2;
const HIGH = 20; // from this height up, eaves, beams and balconies are a building's even beyond its lot
const QUAD = [0, 1, 2, 0, 2, 3];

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
 *  `boxes` ({ x0, y0, x1, y1, z0, z1, top, side }, world units, top/side uv rects) are extra solids without a bottom; with
 *  `every`, the side's uv spans that many units and repeats along longer sides.
 *  A `gable: true` building has walls only; its roof comes from `gables` ({ x0, y0, x1, y1, z, h, ridge: "x" | "y",
 *  roof, wall }: two slopes and two triangular ends). `decals` ({ x0, y0, x1, y1, z, uv }) are upward quads; one with a `phase`
 *  is a chunk of its own, after the others, for the renderer to show in turn. Either
 *  list also takes a free `quad` (4 x [x, y, z, u, v], corners in the order of a flat quad) with its `shade`: the
 *  mitred corners of a court roof, turned cobbles. A `soft` one (such a quad, each corner with how much of it shows, 0 to 1, as a sixth number) is blended by the renderer: they
 *  go in chunks of their own (`soft`), after the others, where they are, row by row; those
 *  that are `wear` come first in each, up to index `wear`, so that a slow device can leave them out.
 *  wallAt(c, r, side, floor): the uv of one floor of one side ("n", "s", "e", "w") of a building's cell, where it is not its `wall`.
 *  inset (inset.mjs): draws each building with its south front showing, inside its lot or, too tall for it, out of it to the north
 *  (see UP); null draws everything where it is.
 *  narrow: with the picture turned (camera.mjs TURNED) its sine, the part of a wall's width that an east or west side shows: it
 *  takes that much of its plain wall's picture, at its own scale, and no windows or doors. 1: not turned, everything as is.
 *  groundShade(x, y): how bright the ground is there; it also takes the decals on it that are of the ground's own texture (u over 1). */
export function buildChunks(input) {
  const steps = chunkSteps(input);
  let s;
  do s = steps.next(); while (!s.done);
  return s.value;
}
/** buildChunks as a generator, which yields after each chunk, so that a slow device can let a frame through. */
export function* chunkSteps({ cols, rows, tile, floorH, chunk, groundAt, buildingAt, parapetH = 3, parapetW = 2, seed = 7, props = null, boxes = [], gables = [], decals = [], groundShade = () => ROOF, wallAt = null, inset = null, narrow = 1 }) {
  const PIER = 0.1; // the walls' pictures are plain this far in from their left edge: brick's window frames begin past it
  const slice = (uv) => ({ u0: uv.u0, v0: uv.v0, u1: uv.u0 + (uv.u1 - uv.u0) * Math.min(narrow, PIER), v1: uv.v1 });
  // Whole-map pass first, so parapets, tints and details agree across chunk borders.
  const cells = new Array(cols * rows), fl = new Int32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const b = buildingAt(c, r) ?? null; cells[r * cols + c] = b; fl[r * cols + c] = b ? b.floors : 0; }
  const floorsAt = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : fl[r * cols + c]);
  const gableAt = (c, r) => floorsAt(c, r) > 0 && !!cells[r * cols + c].gable;
  const bright = new Float32Array((cols + 1) * (rows + 1)); // the ground's brightness at each corner of the grid
  for (let r = 0, i = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) bright[i++] = groundShade(c * tile, r * tile);
  const shadeAt = (x, y) => { const c = x / tile, r = y / tile; return Number.isInteger(c) && Number.isInteger(r) && c >= 0 && r >= 0 && c <= cols && r <= rows ? bright[r * (cols + 1) + c] : groundShade(x, y); };
  yield;
  const tint = buildingTints(cols, rows, fl, seed);
  const W = parapetW, H = parapetH;

  // Each extra goes to the chunk holding its centre (clamped: an overhang may stick out of the map).
  const span = chunk * tile, at = (p, n) => Math.min(Math.max(Math.floor(p / span), 0), Math.ceil(n / chunk) - 1);
  const perRow = Math.ceil(cols / chunk);
  const bucket = (list) => {
    const out = [];
    for (const b of list) (out[at((b.y0 + b.y1) / 2, rows) * perRow + at((b.x0 + b.x1) / 2, cols)] ??= []).push(b);
    return out;
  };
  const boxesBy = bucket(boxes), gablesBy = bucket(gables), decalsBy = bucket(decals.filter((d) => d.phase === undefined && !d.live && !d.soft));

  const chunks = [];
  const bake = (r0, c0) => { // (a plain function: V8 runs a generator's own loops several times slower)
      const c1 = Math.min(c0 + chunk, cols), r1 = Math.min(r0 + chunk, rows);
      const v = [], idx = [], upper = [];
      let maxZ = 0;
      // Whose warp the vertices take (null: none); `shift` moves a rigid piece instead; `lip` a parapet, `ridge` a gable.
      let own = null, shift = 0, lip = false, ridge = null, hung = false, seen = Infinity; // seen: the furthest north a lifted vertex is drawn
      const drawn = (y, z) => {
        const top = own.n * floorH;
        let at = inset.y(own, y, z);
        if (lip && z > top) at -= (z - top) * 0.6 * Math.min(1, Math.max(0, (y - own.y0) / (own.y1 - own.y0)));
        if (ridge && own.T) at = Math.max(at - 0.5 * Math.max(0, z - ridge.z), Math.min(at, own.y0 - own.N(top)));
        return at;
      };
      const vert = (x, y, z, u, w, s) => {
        const up = Math.round(4 * (own ? Math.max(0, y - drawn(y, z)) : -shift)) / 4;
        if (up) seen = Math.min(seen, y - up);
        v.push(x, y, z, u, w, (hung ? (s % FACING) + FACING * (s === SOUTH ? FRONT_BOX : FRONT_SIDE) : s) + UP * 4 * up);
      };
      // What stands on a roof is not squashed: it goes as far north as its middle does, and stays on the shortened roof.
      const rigid = (rect, x0, y0, x1, y1, emit) => {
        if (rect?.T) {
          const top = rect.n * floorH, cy = (y0 + y1) / 2, by = inset.y(rect, cy, top) - cy;
          shift = Math.min(0, Math.max(rect.y0 - rect.N(top) + 2 - y0, Math.min(by, rect.y1 - rect.S(top) - 2 - y1)));
        }
        emit();
        shift = 0;
      };
      const rectOf = (x, y) => inset.rectAt(Math.floor(x / tile), Math.floor(y / tile));
      // What is outside every lot hangs on the building it touches to its north, else west or east, within `reach`; [rect, on its south].
      const hungOn = (b, reach) => {
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, north = rectOf(cx, b.y0 - reach);
        if (north && Math.abs(b.y0 - north.y1) <= reach) return [north, true];
        return [rectOf(b.x0 - reach, cy) ?? rectOf(b.x1 + reach, cy), false];
      };
      const quad = () => { const n = v.length / 6 - 4; idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
      // Upward-facing rectangle; `turned` a quarter, its picture goes with it.
      const flat = (x0, y0, x1, y1, z, uv, s = ROOF, turned = false) => {
        const c = [[uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1]], k = turned ? 3 : 0;
        vert(x0, y0, z, ...c[k], s); vert(x1, y0, z, ...c[(k + 1) % 4], s);
        vert(x1, y1, z, ...c[(k + 2) % 4], s); vert(x0, y1, z, ...c[(k + 3) % 4], s);
        quad();
      };
      // Vertical rectangle on edge A->B from za to zb; its outward normal is up x (B - A) (A on the outside viewer's
      // right). The uv cell top (v0) sits at zb.
      const side = (ax, ay, bx, by, za, zb, uv, to) => {
        const s = across(ay, by, to);
        vert(ax, ay, za, uv.u1, uv.v1, s); vert(ax, ay, zb, uv.u1, uv.v0, s);
        vert(bx, by, zb, uv.u0, uv.v0, s); vert(bx, by, za, uv.u0, uv.v1, s);
        quad();
      };
      // Floors `from`..floors-1, one quad per floor.
      const wall = (ax, ay, bx, by, from, floors, uv, s, c, r, face) => {
        const aside = narrow < 1 && (face === "e" || face === "w"), plain = aside && slice(uv);
        for (let f = from; f < floors; f++) {
          const to = !inset ? s : aside && face === "w" ? 1 + FRONT_WEST * FACING : f ? s : face === "s" ? 1 + FRONT * FACING : aside ? 1 + FRONT_EAST * FACING : s;
          side(ax, ay, bx, by, f * floorH, f * floorH + floorH, plain || (wallAt?.(c, r, face, f) ?? uv), to);
          if (f) upper.push(...idx.slice(-6));
        }
      };
      // The same on the ground, each corner as bright as its place is.
      const ground = (x0, y0, x1, y1, z, uv) => {
        vert(x0, y0, z, uv.u0, uv.v0, shadeAt(x0, y0)); vert(x1, y0, z, uv.u1, uv.v0, shadeAt(x1, y0));
        vert(x1, y1, z, uv.u1, uv.v1, shadeAt(x1, y1)); vert(x0, y1, z, uv.u0, uv.v1, shadeAt(x0, y1));
        quad();
      };
      const free = ({ quad: q, shade, up }) => { // up: of each corner of one already placed (frontSigns)
        q.forEach(([x, y, z, u, w], i) => { if (up) shift = -up[i]; vert(x, y, z, u, w, shade); if (z > maxZ) maxZ = z; });
        if (up) shift = 0;
        quad();
      };
      // A side that repeats its uv every `every` units along the ground, counted from the map's origin, so that neighbours join.
      const run = (ax, ay, bx, by, z0, z1, uv, s, every) => {
        const alongX = ay === by, a = alongX ? ax : ay, b = alongX ? bx : by, hi = Math.max(a, b);
        if (!alongX && narrow < 1) uv = slice(uv);
        for (let p = Math.min(a, b), q; p < hi; p = q) {
          const from = Math.floor(p / every) * every;
          q = Math.min(hi, from + every);
          const u = (t) => uv.u0 + ((uv.u1 - uv.u0) * (t - from)) / every, [s0, s1] = a < b ? [p, q] : [q, p];
          side(alongX ? s0 : ax, alongX ? ay : s0, alongX ? s1 : bx, alongX ? by : s1, z0, z1, { u0: u(Math.min(s0, s1)), v0: uv.v0, u1: u(Math.max(s0, s1)), v1: uv.v1 }, s);
        }
      };
      // Top and four sides; the bottom is never seen.
      const block = (x0, y0, x1, y1, z0, z1, top, uv, every, turned) => {
        flat(x0, y0, x1, y1, z1, top, ROOF, turned);
        const face = every ? (ax, ay, bx, by, s) => run(ax, ay, bx, by, z0, z1, uv, s, every) : (ax, ay, bx, by, s) => side(ax, ay, bx, by, z0, z1, uv, s);
        face(x0, y1, x1, y1, SOUTH);
        face(x1, y0, x0, y0, NORTH);
        face(x1, y1, x1, y0, EAST_WEST);
        face(x0, y0, x0, y1, EAST_WEST);
        if (z1 > maxZ) maxZ = z1;
      };
      // Sloped roof quad, corners in flat()'s order; `turn` lays u along y for a ridge that runs along y.
      const slope = (x0, y0, x1, y1, za, zb, uv, s, turn) => {
        const u = uv.u0 + ((uv.u1 - uv.u0) * (turn ? y1 - y0 : x1 - x0)) / tile;
        const w = uv.v0 + ((uv.v1 - uv.v0) * (turn ? x1 - x0 : y1 - y0)) / tile;
        vert(x0, y0, za, uv.u0, uv.v0, s);
        vert(x1, y0, turn ? zb : za, turn ? uv.u0 : u, turn ? w : uv.v0, s);
        vert(x1, y1, zb, u, w, s);
        vert(x0, y1, turn ? za : zb, turn ? u : uv.u0, turn ? uv.v0 : w, s);
        quad();
      };
      // Triangular end as a quad with the apex twice (side()'s order). It samples only the wall cell's top band,
      // which is plain paint above the windows.
      const end = (ax, ay, bx, by, z, h, uv, to) => {
        const s = across(ay, by, to);
        const mx = (ax + bx) / 2, my = (ay + by) / 2, um = (uv.u0 + uv.u1) / 2, vb = uv.v0 + (uv.v1 - uv.v0) * GABLE_BAND;
        vert(ax, ay, z, uv.u1, vb, s); vert(mx, my, z + h, um, uv.v0, s);
        vert(mx, my, z + h, um, uv.v0, s); vert(bx, by, z, uv.u0, vb, s);
        quad();
      };
      const gable = ({ x0, y0, x1, y1, z, h, ridge, roof, wall: uv }) => {
        const turn = ridge === "y", a0 = turn ? y0 : x0, a1 = turn ? y1 : x1, b0 = turn ? x0 : y0, b1 = turn ? x1 : y1;
        const mid = (b0 + b1) / 2;
        for (let p = a0; p < a1; p += tile) {
          const q = Math.min(p + tile, a1);
          for (const [from, to, rising, s] of [[b0, mid, true, turn ? SLOPES.w : SLOPES.n], [mid, b1, false, turn ? SLOPES.e : SLOPES.s]]) {
            const zAt = (t) => z + h * (rising ? (t - from) / (to - from) : (to - t) / (to - from));
            for (let t = from; t < to; t += tile) {
              const e = Math.min(t + tile, to);
              if (turn) slope(t, p, e, q, zAt(t), zAt(e), roof, s, true);
              else slope(p, t, q, e, zAt(t), zAt(e), roof, s, false);
            }
          }
        }
        if (turn) { end(x0, y1, x1, y1, z, h, uv, SOUTH); end(x1, y0, x0, y0, z, h, uv, NORTH); }
        else { end(x1, y1, x1, y0, z, h, uv, EAST_WEST); end(x0, y0, x0, y1, z, h, uv, EAST_WEST); }
        if (z + h > maxZ) maxZ = z + h;
      };
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          const x0 = c * tile, y0 = r * tile, x1 = x0 + tile, y1 = y0 + tile, b = cells[r * cols + c];
          if (!b) {
            const g = groundAt(c, r);
            if (g) ground(x0, y0, x1, y1, 0, g);
            continue;
          }
          const n = b.floors, top = n * floorH, roofShade = ROOF * tint[r * cols + c];
          const fN = floorsAt(c, r - 1), fS = floorsAt(c, r + 1), fE = floorsAt(c + 1, r), fW = floorsAt(c - 1, r);
          if (top > maxZ) maxZ = top;
          const rect = inset ? inset.rectAt(c, r) : null;
          // Where the neighbour is drawn otherwise, the walls go down to where no gap is left.
          let [wS, wN, wE, wW] = [fS, fN, fE, fW];
          if (rect) {
            const other = (k, q) => { const o = inset.rectAt(k, q); return o && !sameWarp(rect, o); };
            const north = inset.rectAt(c, r - 1);
            if (rect.T && y1 === rect.y1) wS = 0;
            if (north && north !== rect && north.T) wN = 0;
            if (other(c + 1, r)) wE = 0;
            if (other(c - 1, r)) wW = 0;
          }
          own = rect;
          if (!b.gable) flat(x0, y0, x1, y1, top, b.roof, roofShade);
          wall(x0, y1, x1, y1, wS, n, b.wall, SOUTH, c, r, "s");
          wall(x1, y0, x0, y0, wN, n, b.wall, NORTH, c, r, "n");
          wall(x1, y1, x1, y0, wE, n, b.wall, EAST_WEST, c, r, "e");
          wall(x0, y0, x0, y1, wW, n, b.wall, EAST_WEST, c, r, "w");
          if (b.gable || H <= 0 || W <= 0) continue;

          // Parapet on the exterior edges (neighbour lower). North/south strips run the full cell width, east/west
          // strips stop short of them, so convex corners close without overlapping caps; inner faces stop at the
          // crossing strip's inner face. Collinear edges of one building inside this chunk merge into one run (the
          // trim is constant along its rows, so a stretched run looks the same and costs a third of the triangles).
          const zt = top + H, trim = b.trim ?? b.wall;
          lip = true;
          const eN = fN < n, eS = fS < n, eE = fE < n, eW = fW < n;
          const ix0 = eW ? x0 + W : x0, iy0 = eN ? y0 + W : y0;
          const runs = (cc, rr, dc, dr) => { const k = rr * cols + cc; return fl[k] === n && (!inset || inset.rectAt(cc, rr) === rect) && !cells[k].gable && (cells[k].trim ?? cells[k].wall) === trim && floorsAt(cc + dc, rr + dr) < n; };
          const open = (cc, rr) => floorsAt(cc, rr) === n && gableAt(cc, rr);
          const cap = (ax, ay, bx, by, s) => side(ax, ay, bx, by, top, zt, trim, s);
          if (eN && !(c > c0 && runs(c - 1, r, 0, -1))) {
            let e = c; while (e + 1 < c1 && runs(e + 1, r, 0, -1)) e++;
            const xe = (e + 1) * tile, ixe = floorsAt(e + 1, r) < n ? xe - W : xe;
            side(xe, y0, x0, y0, top, zt, trim, NORTH); flat(x0, y0, xe, y0 + W, zt, trim, roofShade); side(ix0, y0 + W, ixe, y0 + W, top, zt, trim, PARAPET_IN);
            if (open(e + 1, r)) cap(xe, y0 + W, xe, y0, EAST_WEST);
            if (open(c - 1, r)) cap(x0, y0, x0, y0 + W, EAST_WEST);
          }
          if (eS && !(c > c0 && runs(c - 1, r, 0, 1))) {
            let e = c; while (e + 1 < c1 && runs(e + 1, r, 0, 1)) e++;
            const xe = (e + 1) * tile, ixe = floorsAt(e + 1, r) < n ? xe - W : xe;
            side(x0, y1, xe, y1, top, zt, trim, SOUTH); flat(x0, y1 - W, xe, y1, zt, trim, roofShade); side(ixe, y1 - W, ix0, y1 - W, top, zt, trim, PARAPET_IN);
            if (open(e + 1, r)) cap(xe, y1, xe, y1 - W, EAST_WEST);
            if (open(c - 1, r)) cap(x0, y1 - W, x0, y1, EAST_WEST);
          }
          if (eE && !(r > r0 && runs(c, r - 1, 1, 0))) {
            let e = r; while (e + 1 < r1 && runs(c, e + 1, 1, 0)) e++;
            const ye = (e + 1) * tile, iye = floorsAt(c, e + 1) < n ? ye - W : ye;
            side(x1, ye, x1, y0, top, zt, trim, EAST_WEST); flat(x1 - W, iy0, x1, iye, zt, trim, roofShade); side(x1 - W, iy0, x1 - W, iye, top, zt, trim, PARAPET_IN);
            if (open(c, e + 1)) cap(x1 - W, ye, x1, ye, SOUTH);
            if (open(c, r - 1)) cap(x1, y0, x1 - W, y0, NORTH);
          }
          if (eW && !(r > r0 && runs(c, r - 1, -1, 0))) {
            let e = r; while (e + 1 < r1 && runs(c, e + 1, -1, 0)) e++;
            const ye = (e + 1) * tile, iye = floorsAt(c, e + 1) < n ? ye - W : ye;
            side(x0, y0, x0, ye, top, zt, trim, EAST_WEST); flat(x0, iy0, x0 + W, iye, zt, trim, roofShade); side(x0 + W, iye, x0 + W, iy0, top, zt, trim, PARAPET_IN);
            if (open(c, e + 1)) cap(x0, ye, x0 + W, ye, SOUTH);
            if (open(c, r - 1)) cap(x0 + W, y0, x0, y0, NORTH);
          }
          // Concave corner: neither side here is exterior, the diagonal is lower, and a same-height neighbour's
          // parapet ends at this corner; a W x W post closes the run.
          const post = (dx, dy) => {
            const fa = floorsAt(c, r + dy), fb = floorsAt(c + dx, r);
            return floorsAt(c + dx, r + dy) < n && fa >= n && fb >= n && ((fa === n && !gableAt(c, r + dy)) || (fb === n && !gableAt(c + dx, r)));
          };
          const pNW = post(-1, -1), pNE = post(1, -1), pSW = post(-1, 1), pSE = post(1, 1);
          if (pNW) { if (open(c, r - 1)) cap(x0 + W, y0, x0, y0, NORTH); if (open(c - 1, r)) cap(x0, y0, x0, y0 + W, EAST_WEST); }
          if (pNE) { if (open(c, r - 1)) cap(x1, y0, x1 - W, y0, NORTH); if (open(c + 1, r)) cap(x1, y0 + W, x1, y0, EAST_WEST); }
          if (pSW) { if (open(c, r + 1)) cap(x0, y1, x0 + W, y1, SOUTH); if (open(c - 1, r)) cap(x0, y1 - W, x0, y1, EAST_WEST); }
          if (pSE) { if (open(c, r + 1)) cap(x1 - W, y1, x1, y1, SOUTH); if (open(c + 1, r)) cap(x1, y1, x1, y1 - W, EAST_WEST); }
          if (pNW) { flat(x0, y0, x0 + W, y0 + W, zt, trim, roofShade); side(x0 + W, y0 + W, x0 + W, y0, top, zt, trim, PARAPET_IN); side(x0, y0 + W, x0 + W, y0 + W, top, zt, trim, PARAPET_IN); }
          if (pNE) { flat(x1 - W, y0, x1, y0 + W, zt, trim, roofShade); side(x1 - W, y0, x1 - W, y0 + W, top, zt, trim, PARAPET_IN); side(x1 - W, y0 + W, x1, y0 + W, top, zt, trim, PARAPET_IN); }
          if (pSW) { flat(x0, y1 - W, x0 + W, y1, zt, trim, roofShade); side(x0 + W, y1, x0 + W, y1 - W, top, zt, trim, PARAPET_IN); side(x0 + W, y1 - W, x0, y1 - W, top, zt, trim, PARAPET_IN); }
          if (pSE) { flat(x1 - W, y1 - W, x1, y1, zt, trim, roofShade); side(x1 - W, y1 - W, x1 - W, y1, top, zt, trim, PARAPET_IN); side(x1, y1 - W, x1 - W, y1 - W, top, zt, trim, PARAPET_IN); }
          if (zt > maxZ) maxZ = zt;

          lip = false;

          // Roof detail: EDGE_CLEAR from exterior edges (so clear of the parapet), INNER_CLEAR from the other
          // edges and beyond any corner post.
          if (!props) continue;
          const h = hash(c, r, seed);
          if ((h & 3) !== 0) continue;
          const [dw0, dd0, dh, key, sides] = DETAILS[(h >>> 2) & 3], turn = (h >>> 4) & 1, uv = props[key];
          if (!uv) continue;
          const dw = turn ? dd0 : dw0, dd = turn ? dw0 : dd0;
          const lx = x0 + (eW ? EDGE_CLEAR : INNER_CLEAR), hx = x1 - (eE ? EDGE_CLEAR : INNER_CLEAR);
          const ly = y0 + (eN ? EDGE_CLEAR : pNW || pNE ? W + INNER_CLEAR : INNER_CLEAR);
          const hy = y1 - (eS ? EDGE_CLEAR : pSW || pSE ? W + INNER_CLEAR : INNER_CLEAR);
          const sx = Math.floor(hx - lx - dw), sy = Math.floor(hy - ly - dd);
          if (sx < 0 || sy < 0) continue;
          const bx0 = lx + (((h >>> 5) & 1023) % (sx + 1)), by0 = ly + (((h >>> 15) & 1023) % (sy + 1));
          const turned = turn === 1 && key !== "tank";
          own = null;
          rigid(rect, bx0, by0, bx0 + dw, by0 + dd, () => {
            if (sides) block(bx0, by0, bx0 + dw, by0 + dd, top, top + dh, uv, props[sides] ?? uv, 0, turned);
            else { flat(bx0, by0, bx0 + dw, by0 + dd, top + dh, uv, ROOF, turned); maxZ = Math.max(maxZ, top + dh); }
          });
        }
      }
      own = null; lip = false; // a cell may have left them set
      // The chunk's rect grows with its extras, or an overhang would vanish while still on screen.
      let bx0 = c0 * tile, by0 = r0 * tile, bx1 = c1 * tile, by1 = r1 * tile;
      const grow = (b) => { bx0 = Math.min(bx0, b.x0); by0 = Math.min(by0, b.y0); bx1 = Math.max(bx1, b.x1); by1 = Math.max(by1, b.y1); };
      const key = (r0 / chunk) * perRow + c0 / chunk;
      for (const b of boxesBy[key] ?? []) {
        const emit = () => block(b.x0, b.y0, b.x1, b.y1, b.z0, b.z1, b.top, b.side, b.every);
        let rect = null, south = false;
        if (inset) {
          const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
          rect = rectOf(cx, cy);
          // a brick wall (every) stands on the ground, whatever it touches
          if (!rect && !b.every) [rect, south] = hungOn(b, b.z0 >= HIGH ? 8 : 1.5);
        }
        if (b.rigid) rigid(rect, b.x0, b.y0, b.x1, b.y1, emit);
        else { own = rect; hung = south && b.z1 <= floorH; emit(); own = null; hung = false; }
        grow(b);
      }
      for (const g of gablesBy[key] ?? []) {
        let rect = inset && rectOf((g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2);
        if (inset && !rect && g.quad && Math.min(...g.quad.map((p) => p[2])) >= HIGH) [rect] = hungOn(g, 8);
        own = rect;
        if (g.quad) free(g); else { ridge = g; gable(g); }
        own = ridge = null;
        grow(g);
      }
      for (const d of decalsBy[key] ?? []) {
        const emit = () => { if (d.quad) free(d); else (d.z < 1 && d.uv.u0 > 1 ? ground : flat)(d.x0, d.y0, d.x1, d.y1, d.z, d.uv); };
        // Only what is up on a building moves: patios, trees, posts and whatever stands on the ground do not.
        const z = d.quad ? Math.min(...d.quad.map((p) => p[2])) : d.z, moves = inset && !d.placed; // placed: already where it is drawn
        let rect = moves && z > 8 ? rectOf((d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2) : null;
        if (moves && !rect && z >= HIGH) [rect] = hungOn(d, 8);
        if (rect && z >= rect.n * floorH + 10) rigid(rect, d.x0, d.y0, d.x1, d.y1, emit);
        else { own = rect; emit(); own = null; }
        if (d.z > maxZ) maxZ = d.z;
        grow(d);
      }
      by0 = Math.min(by0, seen); // or a tall front would vanish while its foot is off screen
      if (v.length / 6 > 65536) throw new Error(`td-mesh: chunk at ${c0},${r0} has more than 65536 vertices; use a smaller chunk`);
      chunks.push({
        x0: bx0, y0: by0, x1: bx1, y1: by1, maxZ,
        vertices: new Float32Array(v), indices: topFirst(idx, v), tris: idx.length / 3,
        upper: new Uint16Array(upper), // the walls over the ground floor, whose windows light up
      });
  };
  for (let r0 = 0; r0 < rows; r0 += chunk) {
    for (let c0 = 0; c0 < cols; c0 += chunk) {
      bake(r0, c0);
      yield;
    }
  }
  const softBy = new Map();
  yield;
  for (const d of decals) if (d.soft) { const k = at((d.y0 + d.y1) / 2, rows) * perRow + at((d.x0 + d.x1) / 2, cols); (softBy.get(k) ?? softBy.set(k, []).get(k)).push(d); }
  for (const k of [...softBy.keys()].sort((a, b) => a - b)) {
    const all = softBy.get(k), worn = all.filter((d) => d.wear), list = worn.concat(all.filter((d) => !d.wear));
    if (list.length > 16384) throw new Error("td-mesh: a soft chunk has more than 65536 vertices");
    const c = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, maxZ: 0, soft: true, wear: worn.length * 6, tris: list.length * 2,
      vertices: new Float32Array(list.length * 24), indices: new Uint16Array(list.length * 6) };
    for (let i = 0, o = 0; i < list.length; i++) {
      for (const p of list[i].quad) { c.vertices.set(p, o); o += 6; }
      for (let k = 0; k < 6; k++) c.indices[6 * i + k] = 4 * i + QUAD[k];
    }
    for (const d of list) { c.x0 = Math.min(c.x0, d.x0); c.y0 = Math.min(c.y0, d.y0); c.x1 = Math.max(c.x1, d.x1); c.y1 = Math.max(c.y1, d.y1); c.maxZ = Math.max(c.maxZ, d.z); }
    chunks.push(c);
  }
  // A decal of a moving picture, flat or standing (`quad`), is a chunk of its own, drawn only in its `phase`; so is one that is
  // `live`, drawn only while it is live.whole.
  for (const { x0, y0, x1, y1, z, uv, phase, live, quad: q } of decals) if (phase !== undefined || live) {
    const corners = q ?? [[x0, y0, z, uv.u0, uv.v0], [x1, y0, z, uv.u1, uv.v0], [x1, y1, z, uv.u1, uv.v1], [x0, y1, z, uv.u0, uv.v1]];
    chunks.push({ x0, y0, x1, y1, maxZ: Math.max(...corners.map((c) => c[2])), phase, ...(live && { live }), tris: 2, indices: new Uint16Array(QUAD),
      vertices: new Float32Array(corners.flatMap((c) => [...c, ROOF])) });
  }
  return chunks;
}

// The quads by their lowest corner, the highest first, those of one height as they came: what they hide (the paving under the cobbles,
// a wall behind a roof) then fails the depth test before its light is worked out, which is what most of a phone's frame goes in.
function topFirst(idx, v) {
  const low = (q) => Math.min(...[0, 1, 2, 5].map((k) => v[idx[6 * q + k] * 6 + 2]));
  const quads = Array.from({ length: idx.length / 6 }, (_, q) => ({ q, z: low(q) })).sort((a, b) => b.z - a.z);
  return Uint16Array.from(quads.flatMap(({ q }) => idx.slice(6 * q, 6 * q + 6)));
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
