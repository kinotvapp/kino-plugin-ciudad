// 3/4 view: a roof's south edge is drawn T units north and the south front shows in the gap, every floor at its height; a
// building too tall for its lot goes out of it to the north (its north edge, L units). MIT, no dependencies. Pure.

/** The built cells as rectangles { y0, y1, n, base, T, L, off, S(z), N(z) } in world units. sameAt(c, r): the identity of the
 *  building there. ground, upper: how high a first floor and each one over it are drawn, or those of the building whose first
 *  cell is (c, r). most: how much of its depth a front takes before the building goes north of its lot; out: how far
 *  north of it at most, or it would hide the street there: what is too tall for that has its floors a little lower. */
export function createInset({ cols, rows, tile, floorH, floorsAt, sameAt, ground = 48, upper = 27, most = 0.8, out = tile }) {
  const cells = new Array(cols * rows).fill(null), comp = new Int32Array(cols * rows);
  const floors = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : floorsAt(c, r));
  for (let start = 0, id = 0; start < cols * rows; start++) {
    const n = floors(start % cols, (start / cols) | 0);
    if (!n || comp[start]) continue;
    const same = sameAt(start % cols, (start / cols) | 0), stack = [start];
    comp[start] = ++id;
    while (stack.length) {
      const i = stack.pop(), c = i % cols, r = (i / cols) | 0;
      for (const [x, y] of [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]]) {
        const k = y * cols + x;
        if (floors(x, y) === n && !comp[k] && sameAt(x, y) === same) { comp[k] = id; stack.push(k); }
      }
    }
  }
  // Greedy in row-major order: a component that is a rectangle comes out whole.
  const rects = [];
  for (let r0 = 0; r0 < rows; r0++) for (let c0 = 0; c0 < cols; c0++) {
    const id = comp[r0 * cols + c0];
    const free = (c, r) => c < cols && r < rows && comp[r * cols + c] === id && !cells[r * cols + c];
    if (!id || !free(c0, r0)) continue;
    let c1 = c0 + 1, r1 = r0 + 1;
    while (free(c1, r0)) c1++;
    const whole = (r) => { for (let c = c0; c < c1; c++) if (!free(c, r)) return false; return true; };
    while (whole(r1)) r1++;
    const rect = { y0: r0 * tile, y1: r1 * tile, n: floors(c0, r0), H: floorH };
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) cells[r * cols + c] = rect;
    rects.push({ rect, c0, c1, r0, r1 });
  }
  // South to north: what stands behind another of its height starts as high as that one ends, or their roofs would come apart. Its own
  // roof takes that in: were it handed on whole, a row of lots would end by covering the street north of it.
  for (const { rect, c0, c1, r0, r1 } of rects.sort((a, b) => b.r1 - a.r1)) {
    const n = rect.n, first = typeof ground === "function" ? ground(c0, r0) : ground, rise = typeof upper === "function" ? upper(c0, r0) : upper;
    let base = Infinity, off = 0;
    for (let c = c0; c < c1; c++) base = Math.min(base, floors(c, r1));
    if (base) for (let c = c0; c < c1; c++) if (floors(c, r1) === base) off = Math.max(off, cells[r1 * cols + c].L);
    const h = base >= n ? 0 : base === 0 ? first + rise * (n - 1) : rise * (n - base);
    const holds = most * (rect.y1 - rect.y0), k = h ? Math.min(1, Math.max(0, holds + out - off) / h) : 1, T = off + h * k, L = Math.max(0, T - holds);
    const S = (z) => {
      const at = Math.min(z / floorH, n); // in floors
      if (at <= base) return base ? (off * Math.max(0, at)) / base : 0;
      if (base > 0) return off + k * rise * (at - base);
      return k * (at <= 1 ? first * Math.max(0, at) : first + rise * (at - 1));
    };
    Object.assign(rect, { base, off, T, L, S, N: (z) => (T ? (L * S(z)) / T : 0) });
  }
  return {
    rectAt: (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? null : cells[r * cols + c]),
    /** Where a point of this building's (or hung on its south) is drawn: at its north edge and beyond by N, at its south by S. */
    y: (rect, y, z) => {
      const t = Math.min(1, Math.max(0, (y - rect.y0) / (rect.y1 - rect.y0))), north = rect.N(z);
      return y - north - (rect.S(z) - north) * t;
    },
  };
}

/** The height drawn `s` up the screen: S backwards, and past the top one to one over the roof. */
export function zAt({ n, H, S }, s) {
  for (let f = 0; f < n; f++) {
    const a = S(f * H), b = S((f + 1) * H);
    if (s <= b && b > a) return H * (f + (s - a) / (b - a));
  }
  return n * H + (s - S(n * H));
}
/** The map's objects as they are drawn, none with more than `most` floors; the map's own are left as they are. */
export const capped = (objects, most) => objects.map((o) => (o.properties?.floors > most ? { ...o, properties: { ...o.properties, floors: most } } : o));
export const roofDepth = (rect) => rect.y1 - rect.y0 - (rect.T - rect.L);
export const sameWarp = (a, b) => a.y0 === b.y0 && a.y1 === b.y1 && a.n === b.n && a.base === b.base && a.T === b.T && a.L === b.L && a.off === b.off;
