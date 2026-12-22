// City atlas painted in code with plain 2D-canvas calls. 128 px cells: 120 px of art + a 4 px gutter of repeated
// edge pixels, so mipmaps do not bleed neighbours. v0 is the top of the cell (the atlas is uploaded without a Y flip).
const CELL = 128, GUT = 4, INNER = CELL - 2 * GUT, N = INNER;

const rect = (ctx, c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

// Each painter draws into a 120x120 box with origin (0,0) via the translate helper `r(color,x,y,w,h)`.
const GROUND = [
  (r) => { // asphalt with a centred dashed lane mark; the cell edges stay plain so neighbours tile
    r("#3a3d42", 0, 0, N, N);
    for (let i = 0; i < 60; i += 3) r("#44474d", (i * 37) % N, (i * 53) % N, 2, 2);
    r("#d8c768", N / 2 - 2, 10, 4, 40); r("#d8c768", N / 2 - 2, 70, 4, 40);
  },
  (r) => { // sidewalk: 2x2 slabs, joints sit on the cell border and the middle so tiles join seamlessly
    r("#a9a7a0", 0, 0, N, N);
    r("#8e8c86", 0, 0, N, 2); r("#8e8c86", 0, N / 2 - 1, N, 2); r("#8e8c86", 0, N - 2, N, 2);
    r("#8e8c86", 0, 0, 2, N); r("#8e8c86", N / 2 - 1, 0, 2, N); r("#8e8c86", N - 2, 0, 2, N);
  },
  (r) => {
    r("#4f7d43", 0, 0, N, N);
    for (let i = 0; i < 90; i++) r(i % 2 ? "#5d8f4f" : "#3f6a37", (i * 41) % N, (i * 67) % N, 3, 3);
  },
  (r) => { // crosswalk: stripes run across the cell
    r("#3a3d42", 0, 0, N, N);
    for (let y = 8; y < N; y += 24) r("#e6e6e0", 4, y, N - 8, 12);
  },
];

// The same crosswalk with vertical stripes, for vertical streets. Kept out of GROUND: ground index 4 is reserved for water.
const CROSS_V = (r) => {
  r("#3a3d42", 0, 0, N, N);
  for (let x = 8; x < N; x += 24) r("#e6e6e0", x, 4, 12, N - 8);
};

// True when the street through (c, r) runs vertically: a sidewalk (ground id 1) sits directly left or right.
export const isVerticalStreet = (idAt, c, r) => idAt(c - 1, r) === 1 || idAt(c + 1, r) === 1;

const ROOFS = [
  (r) => { r("#8a8f96", 0, 0, N, N); r("#6f747b", 0, 0, N, 6); r("#6f747b", 0, N - 6, N, 6); r("#6f747b", 0, 0, 6, N); r("#6f747b", N - 6, 0, 6, N); r("#555a60", 40, 40, 40, 40); },
  (r) => { r("#b0533f", 0, 0, N, N); r("#8f3f2f", 0, 0, N, 5); r("#8f3f2f", 0, N - 5, N, 5); r("#8f3f2f", 0, 0, 5, N); r("#8f3f2f", N - 5, 0, 5, N); for (let y = 15; y < N; y += 15) r("#9c4635", 5, y, N - 10, 2); },
  (r) => { r("#E53935", 0, 0, N, N); r("#b02b28", 0, 0, N, 5); r("#b02b28", 0, N - 5, N, 5); r("#b02b28", 0, 0, 5, N); r("#b02b28", N - 5, 0, 5, N); r("#f2f2f2", 52, 52, 16, 16); },
  (r) => { r("#6b6f66", 0, 0, N, N); r("#53574f", 0, 0, N, 5); r("#53574f", 0, N - 5, N, 5); r("#53574f", 0, 0, 5, N); r("#53574f", N - 5, 0, 5, N); for (let i = 0; i < 3; i++) { r("#3d403a", 20 + i * 32, 20, 20, 20); r("#3d403a", 20 + i * 32, 80, 20, 20); } },
];

// Walls: one floor per cell, symmetric left-right (a centred row of windows, symmetric trim).
const wall = (base, trim, glass, count) => (r) => {
  r(base, 0, 0, N, N);
  r(trim, 0, 0, N, 6); r(trim, 0, N - 6, N, 6);
  const w = 18, gap = 14, total = count * w + (count - 1) * gap, x0 = (N - total) / 2;
  for (let i = 0; i < count; i++) { const x = x0 + i * (w + gap); r(trim, x - 2, 30, w + 4, 62); r(glass, x, 32, w, 58); r(trim, x, 60, w, 2); }
};
const WALLS = [wall("#c9b79c", "#9b8a70", "#4a6a85", 3), wall("#a45a48", "#7d4234", "#37495c", 4), wall("#b9bcbf", "#8a8e92", "#5b7f95", 3), wall("#d6cdb8", "#a89f8a", "#3f5568", 2)];

export function paintAtlas(ctx, size = 1024) {
  const per = size / CELL;
  let n = 0;
  const cell = (painters, id) => {
    const x0 = (n % per) * CELL + GUT, y0 = Math.floor(n / per) * CELL + GUT;
    n++;
    painters[id]((c, x, y, w, h) => rect(ctx, c, x0 + x, y0 + y, w, h));
    const cv = ctx.canvas;
    // Gutter: stretch the 1 px edge strips outward (sides first, then full rows so the corners fill too).
    ctx.drawImage(cv, x0, y0, 1, INNER, x0 - GUT, y0, GUT, INNER);
    ctx.drawImage(cv, x0 + INNER - 1, y0, 1, INNER, x0 + INNER, y0, GUT, INNER);
    ctx.drawImage(cv, x0 - GUT, y0, CELL, 1, x0 - GUT, y0 - GUT, CELL, GUT);
    ctx.drawImage(cv, x0 - GUT, y0 + INNER - 1, CELL, 1, x0 - GUT, y0 + INNER, CELL, GUT);
    return { u0: x0 / size, v0: y0 / size, u1: (x0 + INNER) / size, v1: (y0 + INNER) / size };
  };
  const all = (painters) => painters.map((_, i) => cell(painters, i));
  return { ground: all(GROUND), roof: all(ROOFS), wall: all(WALLS), crossV: cell([CROSS_V], 0) };
}
