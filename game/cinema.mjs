// Cine Kino (the shops of type `cine`): the flagship in the Centro and a smaller one elsewhere, turned into mesh input. Pure, all static.
// Nothing here is solid: the marquee and the poster cases hang over the pavement like the shops' awnings.
export const MARQUEE_Z = 48;
const MARQUEE_H = 6, RIM = 6, RIM_H = 5, PLATE_H = 10, CLAPPER_H = 16, CASE_Z0 = 22, CASE_Z1 = 25, CASE_OUT = 15; // CASE_OUT: a street lamp's foot stands 16 from the wall
const PLATE_PAD = 8, BULB_GAP = 9;
const middle = (r) => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];

/** Where the parts of each cinema go: { id, x, y, w, h, top, face, flagship, door, at, marquee, plate, clapper }. at(a0, a1, o0, o1) is the
 *  rect from a0 to a1 along the door's wall and o0 to o1 out from it; `door` is the door's place along that wall. */
export function cinemas(objects, floorH = 32) {
  const centro = objects.find((o) => o.type === "barrio" && o.name === "Centro");
  return objects.filter((o) => o.type === "cine").flatMap(({ id, x, y, w, h, properties: { floors } }) => {
    const entry = objects.find((o) => o.type === "door" && o.properties.shop === "cine" && o.properties.x0 === x && o.properties.y0 === y);
    if (!entry) return [];
    const { face } = entry.properties, flat = face === "n" || face === "s", door = flat ? entry.x - x : entry.y - y;
    const flagship = !!centro && x >= centro.x && x < centro.x + centro.w && y >= centro.y && y < centro.y + centro.h;
    const at = (a0, a1, o0, o1) => face === "n" ? { x0: x + a0, y0: y - o1, x1: x + a1, y1: y - o0 } : face === "s" ? { x0: x + a0, y0: y + h + o0, x1: x + a1, y1: y + h + o1 }
      : face === "e" ? { x0: x + w + o0, y0: y + a0, x1: x + w + o1, y1: y + a1 } : { x0: x - o1, y0: y + a0, x1: x - o0, y1: y + a1 };
    // the flagship's leaves the door's left to the street lamp there
    const marquee = flagship ? at(door - 15, Math.min(door + 68, flat ? w : h), 0, 24) : at(door - 36, door + 36, 0, 20);
    // the plate is by the door's wall, or past half way down the roof when that wall is at a side: on the screen of who stands at the door
    const pw = w - 2 * RIM - 4, ph = 12 * (pw - 2 * PLATE_PAD) / 64 + 2 * PLATE_PAD, py = face === "n" ? y + RIM + 2 : face === "s" ? y + h - RIM - 2 - ph : y + h * 0.58;
    const plate = { x0: x + (w - pw) / 2, y0: py, x1: x + (w + pw) / 2, y1: py + ph };
    const [c0, c1] = face === "n" ? [plate.y1, y + h - RIM] : [y + RIM, plate.y0], size = Math.min(flagship ? 96 : 64, c1 - c0 - 8), cy = (c0 + c1) / 2;
    const clapper = { x0: x + (w - size) / 2, y0: cy - size / 2, x1: x + (w + size) / 2, y1: cy + size / 2 };
    return [{ id, x, y, w, h, top: floors * floorH, face, flagship, door, at, marquee, plate, clapper }];
  });
}

export function cinemaScene(objects, atlas, { tile, floorH }) {
  const cells = new Map(), boxes = [], decals = [], { red, redDark, yellow, iron, plaster, pane, navy, blue, ivory, amber } = atlas.colonial.ink;
  const box = (r, z0, z1, top, side = top) => boxes.push({ ...r, z0, z1, top, side });
  const flat = (x0, y0, x1, y1, z, uv) => decals.push({ x0, y0, x1, y1, z, uv });
  const inset = (r, d) => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });
  const lay = (r, z, uv) => flat(r.x0, r.y0, r.x1, r.y1, z, uv);
  // four corners from the top left, clockwise; a triangle repeats one
  const poly = (z, pts, uv) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    decals.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), z, uv, quad: pts.map(([x, y]) => [x, y, z, uv.u0, uv.v0]), shade: 1 });
  };
  const round = (x, y, r, z, uv) => { // an octagon
    const k = r * 0.414;
    poly(z, [[x - k, y - r], [x + k, y - r], [x + r, y - k], [x - r, y - k]], uv);
    flat(x - r, y - k, x + r, y + k, z, uv);
    poly(z, [[x - r, y + k], [x + r, y + k], [x + k, y + r], [x - k, y + r]], uv);
  };
  const bulb = (x, y, z) => { round(x, y, 2.6, z, amber); round(x, y, 1.7, z + 0.4, ivory); };
  // a row of bulbs round `r`, evenly spaced from corner to corner
  const bulbs = (r, z) => {
    const nx = Math.round((r.x1 - r.x0) / BULB_GAP), ny = Math.round((r.y1 - r.y0) / BULB_GAP);
    for (let i = 0; i <= nx; i++) for (const y of [r.y0, r.y1]) bulb(r.x0 + (r.x1 - r.x0) * i / nx, y, z);
    for (let i = 1; i < ny; i++) for (const x of [r.x0, r.x1]) bulb(x, r.y0 + (r.y1 - r.y0) * i / ny, z);
  };
  const title = (r, k, z) => { const s = atlas.signLine("CINE KINO", undefined, "#c3201f"), [x, y] = middle(r); flat(x - k * s.w / 2, y - 6 * k, x + k * s.w / 2, y + 6 * k, z, s.uv); };
  // Generic posters, the right way up on the screen whichever wall they are on. u, v: 0 to 1 across the picture.
  const PICTURES = [
    [navy, (P, dot) => { // a rocket
      P([[0.36, 0.72], [0.64, 0.72], [0.5, 1], [0.5, 1]], yellow);
      P([[0.38, 0.5], [0.62, 0.5], [0.86, 0.82], [0.14, 0.82]], red);
      P([[0.36, 0.3], [0.64, 0.3], [0.64, 0.76], [0.36, 0.76]], plaster, 1);
      P([[0.5, 0.04], [0.5, 0.04], [0.64, 0.3], [0.36, 0.3]], red, 1);
      dot(0.5, 0.45, 0.09, blue, 2);
    }],
    [ivory, (P, dot) => { // a heart
      dot(0.31, 0.36, 0.23, red); dot(0.69, 0.36, 0.23, red);
      P([[0.11, 0.46], [0.89, 0.46], [0.5, 0.92], [0.5, 0.92]], red);
    }],
    [redDark, (P, dot) => { // a ghost
      dot(0.5, 0.38, 0.3, plaster);
      P([[0.2, 0.38], [0.8, 0.38], [0.8, 0.8], [0.2, 0.8]], plaster);
      for (const u of [0.2, 0.4, 0.6]) P([[u, 0.8], [u + 0.2, 0.8], [u + 0.1, 0.95], [u + 0.1, 0.95]], plaster);
      dot(0.39, 0.4, 0.07, iron, 1); dot(0.61, 0.4, 0.07, iron, 1);
    }],
  ];
  const poster = (r, [ground, draw]) => {
    box(r, CASE_Z0, CASE_Z1, yellow, iron);
    const q = inset(r, 1.2), w = q.x1 - q.x0, h = q.y1 - q.y0, z = (k) => CASE_Z1 + 0.8 + 0.4 * k;
    lay(q, CASE_Z1 + 0.4, ground);
    draw((pts, uv, k = 0) => poly(z(k), pts.map(([u, v]) => [q.x0 + u * w, q.y0 + v * h]), uv), (u, v, s, uv, k = 0) => round(q.x0 + u * w, q.y0 + v * h, s * w, z(k), uv));
  };

  for (const { x, y, w, h, top, flagship, door, at, marquee, plate, clapper } of cinemas(objects, floorH)) {
    // `gable`: walls only, so no roof clutter comes through the signs
    for (let j = y; j < y + h; j += tile) for (let i = x; i < x + w; i += tile) cells.set(`${i / tile},${j / tile}`, { wall: blue, trim: blue, roof: navy, gable: true });
    flat(x, y, x + w, y + h, top + 0.3, navy);
    for (const [x0, y0, x1, y1] of [[x, y, x + w, y + RIM], [x, y + h - RIM, x + w, y + h], [x, y + RIM, x + RIM, y + h - RIM], [x + w - RIM, y + RIM, x + w, y + h - RIM]]) box({ x0, y0, x1, y1 }, top, top + RIM_H, red);

    box(plate, top, top + PLATE_H, red, redDark);
    title(plate, (plate.x1 - plate.x0 - 2 * PLATE_PAD) / 64, top + PLATE_H + 0.5);
    bulbs(inset(plate, PLATE_PAD / 2), top + PLATE_H + 0.5);
    box(clapper, top, top + CLAPPER_H, atlas.signs.cine, iron);

    lay(at(door - 14, door + 14, 0, tile), 0.5, yellow);
    lay(at(door - 12, door + 12, 0, tile), 0.8, red);
    box(marquee, MARQUEE_Z - MARQUEE_H, MARQUEE_Z, red, redDark);
    lay(inset(marquee, 5), MARQUEE_Z + 0.4, navy);
    bulbs(inset(marquee, 2.8), MARQUEE_Z + 0.5);
    if (flagship) {
      title(marquee, 1.1, MARQUEE_Z + 0.8);
      PICTURES.forEach((p, i) => poster(at(door - 108 + 17 * i, door - 94 + 17 * i, 0, CASE_OUT), p));
      // where the films will be told
      const board = at(door - 54, door - 18, 0, CASE_OUT);
      box(board, CASE_Z0, CASE_Z1, yellow, iron);
      lay(inset(board, 1.5), CASE_Z1 + 0.4, iron);
    } else poster(at(door - 58, door - 42, 0, CASE_OUT), PICTURES[0]);
  }
  return { cells, boxes, decals };
}
