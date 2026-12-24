// City atlas painted in code with plain 2D-canvas calls. 128 px cells: 120 px of art + a 4 px gutter of repeated
// edge pixels, so mipmaps do not bleed neighbours. v0 is the top of the cell (the atlas is uploaded without a Y flip).
const CELL = 128, GUT = 4, INNER = CELL - 2 * GUT, N = INNER;

const rect = (ctx, c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
// The photographed ground is a texture of its own (game/sprites/ground.png, tools/cut_ground.py; 2048x1024, whose u is told from the
// atlas's by being over 1): blocks of cells of 128 px, 112 of them art. Each surface: where it starts, in cells, and how many it has a
// side before it repeats. Its last block are the marks of ground.mjs.
const GROUND_W = 2048, GROUND_H = 1024, SHOT = 128, SHOT_GUT = 8;
const SURFACES = { asphalt: [0, 0, 4], sidewalk: [4, 0, 4], grass: [8, 0, 4], plaza: [12, 0, 4], cobble: [0, 4, 4], busLane: [4, 4, 4],
  court: [8, 4, 2], cement: [10, 4, 2], earth: [8, 6, 2], red: [10, 6, 1], yellow: [11, 6, 1], slab: [10, 7, 2] };
const PHOTOGRAPHED = ["asphalt", "sidewalk", "grass", "asphalt", "grass", "plaza", "grass", "earth"]; // by ground id; the crosswalks' stripes are marks
/** The uv of the surface in the cell (c, r) of the map, or undefined when it has no photograph there. The slabs' cells are whole flags each, and so are La Candelaria's two,
 *  so they lie in any order and nothing in them comes back in step. */
export function surfaceAt(name, c, r) {
  const at = SURFACES[name];
  if (!at) return undefined;
  const loose = name === "sidewalk" || name === "slab", any = loose ? Math.imul(Math.imul(c + 1, 374761393) ^ Math.imul(r + 1, 668265263), 1274126177) >>> 13 : 0;
  const i = loose ? any % at[2] : c % at[2], j = name === "slab" ? 0 : loose ? (any >>> 5) % at[2] : r % at[2];
  const x = (at[0] + i) * SHOT + SHOT_GUT, y = (at[1] + j) * SHOT + SHOT_GUT, art = SHOT - 2 * SHOT_GUT;
  return { u0: 1 + x / GROUND_W, v0: y / GROUND_H, u1: 1 + (x + art) / GROUND_W, v1: (y + art) / GROUND_H };
}

// Photographs that repeat every cell (game/sprites/roofs.png, tools/cut_ground.py): a piece a painted cell, copied over its
// flat colours, which stay for whoever has no picture. Left to right with these sides, the order of PIECES and then WALLS in the
// tool. The walls' glass is not opaque (alpha 204), so their cells are cleared first: nothing painted may show through.
const PHOTOS = Object.fromEntries(Object.entries({ red: 120, brown: 120, ochre: 120, cobble: 120, teja: 56, court: 56, cement: 120, slab: 120, white: 56, zinc: 120, metal: 120, gravel: 120, felt: 120,
  // the owner's photographs of things (PARTS in the tool)
  // canvasV is no longer drawn: it keeps its place in the sheet, or every photograph after it would move.
  door: 120, garage: 120, fenceBrick: 120, planks: 120, planksV: 120, stairs: 120, canvas: 120, canvasV: 120,
  beige: 120, brick: 120, offices: 120, flats: 120, house0: 120, house1: 120, house2: 120, house3: 120, house4: 120, house5: 120, house6: 120, house7: 120,
  clay: 120, rawCement: 120, curtain: 120, school: 120, whitewash: 56, police: 56, hospital: 56 })
  .reduce((list, [name, side], i, all) => [...list, [name, { x: list.reduce((x, [, p]) => x + p.side, 0), y: 0, side, high: side, glass: i >= all.findIndex(([n]) => n === "beige") }]], []));
// The ground floors and other windows (game/facades.mjs says where each goes), after those: the city's, one floor by one cell, then
// the barrio's six in each of the eight colours, HALF tall, two to a column.
export const CITY_FACADES = ["portalBeige", "portalCream", "shopBrick", "office", "shutterBeige", "shutterCream", "shutterGrey", "windowBeige", "windowCream", "windowBrick", "washingCream"];
export const HOUSE_FACADES = ["door", "wood", "garage", "shop", "balcony", "washing"];
const HALF = 56, AFTER = Object.values(PHOTOS).reduce((x, p) => Math.max(x, p.x + p.side), 0);
const CITY_PHOTOS = CITY_FACADES.map((_, i) => ({ x: AFTER + 120 * i, y: 0, side: 120, high: 120, glass: true }));
const HOUSE_PHOTOS = HOUSE_FACADES.map((_, m) => Array.from({ length: 8 }, (_, c) => {
  const i = 8 * m + c;
  return { x: AFTER + 120 * CITY_FACADES.length + 120 * (i >> 1), y: (i % 2) * HALF, side: 120, high: HALF, glass: true };
}));
// The signs the owner drew (tools/signs), after the facades.
const SIGN_PHOTOS = [0, 1].map((i) => ({ x: AFTER + 120 * (CITY_FACADES.length + 4 * HOUSE_FACADES.length + i), y: 0, side: 120, high: 120 }));
const photo = (flat, piece) => (r) => { flat(r); r(piece, 0, 0, N, N); };
// A facade with no photograph: its wall and a dark opening.
const opening = (wallColour) => (r) => { r(wallColour, 0, 0, N, N); r("#35485c", 34, 30, 52, N - 30); };
// What has no photograph yet gets a grain over its colours, so that it does not look flat beside one.
const grain = (draw) => (r) => {
  draw(r);
  for (let i = 0; i < 420; i++) {
    const h = Math.imul(i + 1, 2654435761) >>> 0;
    r(h & 1 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.09)", (h >>> 4) % (N - 4), (h >>> 17) % (N - 4), 3 + ((h >>> 1) & 1), 3 + ((h >>> 2) & 1));
  }
};

// Behind an open door (doors.mjs): a dark room with a hint of floor on the left half, on the right the same lit and warm, by night.
const INSIDE = (r) => {
  const room = (x, wall, shade, floor, seam) => { r(wall, x, 0, 60, 120); r(shade, x, 0, 60, 22); r(floor, x, 88, 60, 32); r(seam, x, 88, 60, 4); r(seam, x, 104, 60, 2); };
  room(0, "#242a33", "#181d25", "#4a4440", "#332f2d");
  room(60, "#d9a45a", "#b98543", "#8a5a34", "#6a4428");
  r("#fff0bd", 78, 4, 24, 10); // the lamp
};

// Each painter draws into a 120x120 box with origin (0,0) via the translate helper `r(color,x,y,w,h)`.
const GROUND = [
  (r) => { // plain asphalt with specks: no lane mark, since horizontal and vertical streets share this cell
    r("#3a3d42", 0, 0, N, N);
    for (let i = 0; i < 60; i += 3) r("#44474d", (i * 37) % N, (i * 53) % N, 2, 2);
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
  null, // 3, a crosswalk: asphalt, under stripes that are marks
  null, // 4, the water under the lake: painted as grass below, so no square corner shows past the round shore
  (r) => { // plaza: light paving stones
    r("#cfc7b4", 0, 0, N, N);
    for (let k = 0; k <= N; k += N / 4) { r("#b4ac98", 0, Math.min(k, N - 2), N, 2); r("#b4ac98", Math.min(k, N - 2), 0, 2, N); }
  },
  null, // 6, tree cells: painted as grass below, the canopies are props
  grain((r) => { // lot: packed earth and gravel
    r("#b39a74", 0, 0, N, N);
    for (let i = 0; i < 70; i++) r(i % 2 ? "#c4ad88" : "#9d8560", (i * 37) % N, (i * 53) % N, 3, 3);
  }),
];

GROUND[4] = GROUND[6] = GROUND[2];

// True when the street through (c, r) runs vertically: going left or right past the crosswalk (ground id 3), a
// sidewalk (id 1) comes first. Looking past it covers the middle lane of a three-lane street.
export const isVerticalStreet = (idAt, c, r) => [-1, 1].some((step) => {
  let x = c + step;
  while (idAt(x, r) === 3) x += step;
  return idAt(x, r) === 1;
});

// Roofs are seamless: every pattern repeats at half a cell (60 px) in both axes, with no frame and no centre mark,
// so the roof cells of one building join into one surface. The parapet and the roof details add the 3D edge.
const H2 = N / 2;
const tile4 = (draw) => { for (const oy of [0, H2]) for (const ox of [0, H2]) draw(ox, oy); };
// Clay tiles: 15 px rows, joints every 20 px, every other row offset by 10.
const clay = (base, light, joint) => (r) => {
  r(base, 0, 0, N, N);
  for (let y = 0, row = 0; y < N; y += 15, row++) {
    r(light, 0, y, N, 1); r(joint, 0, y + 13, N, 2);
    for (let x = row % 2 ? 10 : 0; x < N; x += 20) r(joint, x, y, 1, 13);
  }
};
const ROOFS = [
  photo((r) => { // gravel
    r("#8a8f96", 0, 0, N, N);
    tile4((ox, oy) => { for (let i = 0; i < 48; i++) r(["#7b8087", "#9ca1a8", "#6e737a"][i % 3], ox + ((i * 37) % 58), oy + ((i * 23 + (i >> 2)) % 58), 2, 2); });
  }, PHOTOS.gravel),
  photo((r) => { // tar paper: overlapping rolls every 20 px
    r("#5d5654", 0, 0, N, N);
    for (let y = 0; y < N; y += 20) { r("#48423f", 0, y, N, 2); r("#6b6461", 0, y + 2, N, 1); }
    tile4((ox, oy) => { for (let i = 0; i < 10; i++) r("#534c4a", ox + ((i * 29) % 54), oy + 5 + ((i * 7) % 12), 6, 1); });
  }, PHOTOS.felt),
  photo(clay("#c9553f", "#de7259", "#9f3e2d"), PHOTOS.red),
  photo((r) => { // metal sheet: ribs every 12 px, a lap joint every 60 px
    r("#7b8078", 0, 0, N, N);
    for (let x = 0; x < N; x += 12) { r("#9ba197", x, 0, 2, N); r("#5e635b", x + 2, 0, 1, N); }
    r("#666b63", 0, 0, N, 1); r("#666b63", 0, H2, N, 1);
  }, PHOTOS.metal),
];

// Walls: one floor per cell, symmetric left-right (a centred row of windows, symmetric trim).
const wall = (base, trim, glass, count) => (r) => {
  r(base, 0, 0, N, N);
  r(trim, 0, 0, N, 6); r(trim, 0, N - 6, N, 6);
  const w = 18, gap = 14, total = count * w + (count - 1) * gap, x0 = (N - total) / 2;
  for (let i = 0; i < count; i++) { const x = x0 + i * (w + gap); r(trim, x - 2, 30, w + 4, 62); r(glass, x, 32, w, 58); r(trim, x, 60, w, 2); }
};
const WALLS = [
  photo(wall("#c9b79c", "#9b8a70", "#4a6a85", 3), PHOTOS.beige), photo(wall("#a45a48", "#7d4234", "#37495c", 4), PHOTOS.brick),
  photo(wall("#b9bcbf", "#8a8e92", "#5b7f95", 3), PHOTOS.offices), photo(wall("#d6cdb8", "#a89f8a", "#3f5568", 2), PHOTOS.flats),
];
// The towers' curtain wall, and the school's: they take the two cells of grass nothing draws (see paintAtlas).
const CURTAIN = photo(wall("#1d3854", "#8a929b", "#1d3854", 3), PHOTOS.curtain);
const SCHOOL = photo(wall("#b25c44", "#e4e0d4", "#35485c", 3), PHOTOS.school);

// Parapet trim, one per wall style: horizontal bands only (a light coping on top, the wall trim colour below, a
// darker drip line at the foot), so it stretches along runs of any length and over the thin cap.
const trim = (coping, body, foot) => (r) => { r(body, 0, 0, N, N); r(coping, 0, 0, N, 28); r(foot, 0, 28, N, 4); r(foot, 0, N - 10, N, 10); };
const TRIMS = [trim("#d8c8b0", "#b4a38d", "#8f826f"), trim("#a8684e", "#8a513d", "#6e4031"), trim("#b4b3af", "#929190", "#747371"), trim("#e4d8c8", "#bfb4a5", "#999084")];

// Roof details; each atlas cell maps whole onto every face of a small box.
const PROPS = {
  metal: (r) => { // AC unit: grille slats and a dark fan
    r("#b6babe", 0, 0, N, N);
    for (let y = 12; y < N - 8; y += 12) r("#8e9397", 8, y, N - 16, 3);
    r("#4f5459", 36, 36, 48, 48); r("#6c7176", 44, 44, 32, 32); r("#3b3f43", 56, 56, 8, 8);
  },
  tank: (r) => { // water tank: hoops
    r("#c7bfa9", 0, 0, N, N);
    for (let y = 16; y < N; y += 30) r("#958d78", 0, y, N, 6);
    r("#a69f8a", 0, 0, N, 8);
  },
  glass: (r) => { // skylight: frame, two panes, a highlight
    r("#7a8087", 0, 0, N, N);
    r("#8cc0dc", 10, 10, N - 20, N - 20); r("#7a8087", N / 2 - 4, 10, 8, N - 20);
    r("#c6e4f3", 18, 18, 30, 14); r("#c6e4f3", N / 2 + 10, 18, 30, 14);
  },
  dark: (r) => { r("#2f3236", 0, 0, N, N); r("#4b4f54", 0, 0, N / 3, N); }, // antenna mast
};

// A filled circle out of 2 px rows.
const disc = (r, c, cx, cy, rad) => { for (let y = -rad; y < rad; y += 2) { const w = Math.round(Math.sqrt(rad * rad - (y + 1) * (y + 1))); r(c, cx - w, cy + y, 2 * w, 2); } };

// Footpath and sand, drawn as overlapping discs: flat colours, since a texture would fight itself where two overlap.
// These paint the whole cell, gutter included. What lies outside the shape keeps its colour at an alpha the shader
// discards: transparent pixels upload as black, which filtering would blend into a dark rim. The alpha survives the
// canvas's premultiplied 8 bits.
const FAINT = 0.1;
// Each pixel is written once, with its coverage as alpha, so the 0.5 cut follows a smooth circle however big the disc.
const dot = (rgb) => (r) => {
  for (let y = -GUT; y < N + GUT; y++) for (let x = -GUT, from = x, last; x <= N + GUT; x++) {
    const a = x < N + GUT ? +Math.max(FAINT, Math.min(1, H2 + 0.5 - Math.hypot(x + 0.5 - H2, y + 0.5 - H2))).toFixed(3) : -1;
    if (a === last) continue;
    if (x > from) r(`rgba(${rgb},${last})`, from, y, x - from, 1);
    last = a; from = x;
  }
};
const DISCS = { path: dot("205,180,138"), sand: dot("227,211,160") };
// Jetty boards across with darker gaps; the 20 px period joins one 32 unit tile to the next.
const PLANKS = (r) => { r("#9a6b3f", 0, 0, N, N); for (let y = 0; y < N; y += 20) { r("#b07f4d", 0, y, N, 3); r("#4a3020", 0, y + 16, N, 4); } };
// The same boards standing up, for a jetty that runs east-west.
const PLANKS_V = (r) => PLANKS((c, x, y, w, h) => r(c, y, x, h, w));
const JETTY = photo(PLANKS, PHOTOS.planks), JETTY_V = photo(PLANKS_V, PHOTOS.planksV); // the turned photograph is a piece of its own

// Roof signs, one per business: dark rim, coloured frame, a background of its own and a big icon (no text).
const sign = (frame, bg, icon) => (r) => { r("#14151a", 0, 0, N, N); r(frame, 3, 3, N - 6, N - 6); r(bg, 10, 10, N - 20, N - 20); icon(r, bg); };
const W = "#ffffff";
// A word in the plates' 5x7 font, `px` a font pixel, in the middle of the cell.
const word = (r, text, y, px, c) => [...text].forEach((ch, k) => {
  const g = glyph(ch), x = (N - (6 * text.length - 1) * px) / 2 + 6 * px * k;
  for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (parseInt(g[j], 32) & (16 >> i)) r(c, x + i * px, y + j * px, px, px);
});
const SIGNS = {
  tienda: sign(W, "#238636", (r, bg) => { // shopping basket
    r(W, 40, 24, 40, 9); r(W, 40, 24, 9, 30); r(W, 71, 24, 9, 30);
    r(W, 18, 50, 84, 13); r(W, 26, 63, 68, 35);
    for (const x of [39, 56, 73]) r(bg, x, 69, 8, 22);
  }),
  panaderia: sign(W, "#ee8a14", (r) => { // bread loaf with three scores
    r("#6b3409", 30, 30, 60, 14); r("#6b3409", 20, 38, 80, 14); r("#6b3409", 15, 48, 90, 48);
    r("#ffd98a", 34, 35, 52, 14); r("#ffd98a", 24, 43, 72, 14); r("#ffd98a", 20, 53, 80, 38);
    for (const x of [32, 54, 76]) for (let k = 0; k < 4; k++) r("#b5651d", x + 9 - 3 * k, 43 + 8 * k, 9, 9);
  }),
  drogueria: sign(W, "#0b7fab", (r) => { r(W, 45, 19, 30, 82); r(W, 19, 45, 82, 30); }),
  corrientazo: sign(W, "#c62828", (r) => { // plate between fork and knife
    disc(r, W, 61, 60, 30); disc(r, "#d7d7d7", 61, 60, 21); disc(r, "#f4b32a", 61, 60, 13);
    for (const x of [14, 20, 26]) r(W, x, 20, 4, 24);
    r(W, 14, 42, 16, 9); r(W, 19, 51, 6, 49);
    r(W, 97, 20, 10, 44); r(W, 99, 64, 6, 36);
  }),
  banco: sign("#e8b923", "#0f4a35", (r) => { // Banco Kino, the city's own
    word(r, "BANCO", 22, 3, "#ffffff");
    r("#e8b923", 16, 50, 88, 4);
    word(r, "KINO", 64, 4, "#f4c53a");
  }),
  cine: sign("#ffd21e", "#1b1b20", (r, bg) => { // clapperboard
    r("#ffd21e", 20, 26, 80, 20); r("#ffd21e", 20, 50, 80, 48);
    for (const x of [28, 52, 76]) for (let k = 0; k < 4; k++) r(bg, x + 12 - 4 * k, 26 + 5 * k, 11, 5);
    r(bg, 28, 62, 64, 7); r(bg, 28, 80, 64, 7);
  }),
  taller: sign("#f5871f", "#66625d", (r, bg) => { // open-ended wrench
    disc(r, W, 60, 40, 24); r(bg, 50, 14, 20, 26);
    r(W, 50, 58, 20, 36); disc(r, W, 60, 90, 15); disc(r, bg, 60, 90, 6);
  }),
  gasolinera: sign("#d32024", "#f4f4f0", (r, bg) => { // fuel pump with hose
    r("#d32024", 24, 22, 46, 74); r("#d32024", 18, 94, 58, 10); r(bg, 32, 30, 30, 24);
    r("#d32024", 70, 58, 16, 7); r("#d32024", 82, 62, 7, 28); r("#d32024", 82, 86, 18, 7); r("#d32024", 94, 38, 7, 52); r("#d32024", 82, 28, 14, 14);
  }),
};

// The museum's: the columned temple the banks had before.
const TEMPLE = sign("#e8b923", "#17245c", (r) => {
  for (let k = 0; k < 5; k++) r("#f4c53a", 52 - 9 * k, 18 + 5 * k, 16 + 18 * k, 5);
  r("#f4c53a", 16, 46, 88, 8);
  for (const x of [24, 44, 66, 86]) r("#f4c53a", x, 58, 10, 28);
  r("#f4c53a", 19, 88, 82, 7); r("#f4c53a", 14, 95, 92, 8);
});

// The supermarket's front and the Pentecostal church's, a floor by a cell as the other facades: the door, the windows beside it and the
// wall over them, where the sign hangs. The top 30 rows of the ground floor stay plain: the sign comes down to them.
const RED = "#d3222a", CREAM = "#efe7d4", PLINTH = "#c9bc9c", OAK = "#7a4a28";
const superWall = (r) => { r(RED, 0, 0, N, N); r("#a8171e", 0, 24, N, 3); r("#a8171e", 0, 111, N, 9); };
const churchWall = (r) => { r(CREAM, 0, 0, N, N); r("#d8cdb2", 0, 20, N, 5); r(PLINTH, 0, 108, N, 12); };
const SITE_FRONTS = {
  superWindow: (r) => { // a large pane onto the white light inside: the ceiling's lamps, low shelves and a poster
    superWall(r);
    r("#8d979f", 4, 30, 112, 81); r("#f7fbfc", 8, 34, 104, 73);
    for (const x of [18, 74]) r("#ffffff", x, 38, 28, 5);
    r("#dde6ea", 8, 46, 104, 2);
    for (const y of [86, 104]) { for (let x = 12, i = 0; x < 104; x += 11, i++) r(["#d9c08a", "#a9bfae", "#d3a79c", "#aab6cc"][(i + (y >> 3)) % 4], x, y - 10, 8, 10); r("#aeb9c0", 8, y, 104, 3); }
    r("#8d979f", 58, 34, 4, 73);
    r("#ffffff", 18, 52, 28, 22); r(RED, 21, 55, 22, 7); r("#f0c419", 25, 65, 14, 6);
  },
  superDoor: (r) => { // two glass leaves
    superWall(r);
    r("#8d979f", 26, 28, 68, 92); r("#e8f1f5", 30, 32, 60, 88);
    for (const x of [30, 62]) { r("#b9d4e2", x + 3, 36, 22, 80); r(RED, x, 72, 28, 8); }
    r("#6d777f", 58, 32, 4, 88);
  },
  superTop: (r) => { r("#e9ebee", 0, 0, N, N); r("#c6cbd0", 0, 58, N, 3); r("#a8171e", 0, 112, N, 8); },
  iglesiaWindow: (r) => { // a tall arched window, warm
    churchWall(r);
    disc(r, "#8a6b45", 60, 52, 22); r("#8a6b45", 38, 52, 44, 52);
    disc(r, "#f2c46a", 60, 52, 17); r("#f2c46a", 43, 52, 34, 47);
    r("#8a6b45", 58, 35, 4, 64); for (const y of [56, 76]) r("#8a6b45", 43, y, 34, 3);
    r("#d8cdb2", 34, 104, 52, 4);
  },
  iglesiaDoor: (r) => { // a double door of wood
    churchWall(r);
    r("#8a6b45", 29, 29, 62, 91); r(OAK, 34, 34, 52, 86);
    for (const x of [38, 64]) for (const y of [42, 78]) r("#63391d", x, y, 18, 30);
    r("#4a2a14", 59, 34, 2, 86); r("#e8c252", 53, 76, 4, 6); r("#e8c252", 63, 76, 4, 6);
  },
  iglesiaTop: (r) => { r(CREAM, 0, 0, N, N); r("#d8cdb2", 0, 0, N, 8); r(PLINTH, 0, 112, N, 8); },
};

// Awning cloth, over a south face: stripes run from the wall outward. A cell holds three pieces, each as
// long and as deep as it is drawn, or mipmaps blur the stripes: the awning (AWNING rows from the wall, which shades it, to the hem), its hanging
// edge and the cloth of a stall. The folds are the photographed canvas's, or soft bands along the stripes for whoever has no picture.
const CLOTH = {
  tienda: ["#238636", "#f2f2ec"], panaderia: ["#e67a0c", "#ffe7bd"], drogueria: ["#0b7fab", "#f2f2ec"], corrientazo: ["#c62828", "#ffd54a"],
  banco: ["#0f4a35", "#e8b923"], cine: ["#1b1b20", "#ffd21e"], taller: ["#f5871f", "#55524e"], gasolinera: ["#d32024", "#f2f2ec"],
};
const AWNING = 30, VALANCE = 14, FOLDS = [-0.2, -0.06, 0.1, 0.2, 0.12, 0, -0.1, -0.16]; // light (over 0) and shade across a fold of 15 px
const STRIPES = Object.fromEntries(Object.entries(CLOTH).map(([k, tones]) => [k, (r, photos) => {
  const tone = (a) => (a < 0 ? `rgba(0,0,0,${-a})` : `rgba(255,255,255,${a})`);
  for (let i = 0; i < 6; i++) r(tones[i % 2], i * 20, 0, 20, N);
  if (photos) r(PHOTOS.canvas, 0, 0, N, N);
  else for (let x = 0, i = 0; x < N; x += 2 - (i++ % 8 === 7)) r(tone(FOLDS[i % 8]), x, 0, 2 - (i % 8 === 7), N);
  for (const [y, h, a] of [[0, 3, -0.4], [3, 3, -0.24], [6, 4, -0.12], [16, 7, 0.08], [25, 1, -0.25], [26, 3, 0.12], [29, 1, -0.3], [30, 2, -0.2], [42, 2, -0.3]]) r(tone(a), 0, y, N, h);
  for (const [y, h, a] of [[44, 3, -0.3], [47, 5, -0.12], [70, 24, 0.08], [112, 4, -0.12], [116, 4, -0.3]]) r(tone(a), 0, y, N, h);
}]));

// Barrio houses: bright facades, two barred windows. The top 24 px stay plain: gable ends sample that band.
const facade = (base) => (r) => {
  r(base, 0, 0, N, N);
  r("#6d6a66", 0, N - 8, N, 8);
  for (const x of [16, 70]) {
    r("#f4f2ea", x, 34, 34, 52); r("#35485c", x + 4, 38, 26, 44);
    for (let k = 10; k < 30; k += 8) r("#f4f2ea", x + k, 38, 2, 44);
    r("#f4f2ea", x + 4, 59, 26, 2);
  }
};
const HOUSE_COLOURS = ["#f2c14e", "#4f9dd6", "#e8798f", "#7cbf6b", "#ee8b45", "#45b8ac", "#eee3c8", "#c9574a"];
const HOUSE_WALLS = HOUSE_COLOURS.map((colour, i) => photo(facade(colour), PHOTOS[`house${i}`]));
const HOUSE_ROOFS = [photo(clay("#c9553f", "#de7259", "#9f3e2d"), PHOTOS.red), photo(clay("#9a6440", "#b07a52", "#754a2e"), PHOTOS.brown), photo(clay("#cf9440", "#e3ac5a", "#a5722c"), PHOTOS.ochre)];
const HOUSE_BITS = {
  grass: (r) => { r("#62924c", 0, 0, N, N); for (let i = 0; i < 60; i++) r(i % 2 ? "#74a65c" : "#4f7d3e", (i * 41) % (N - 3), (i * 67) % (N - 3), 3, 3); },
  tile: grain((r) => { r("#c98f6b", 0, 0, N, N); for (let k = 0; k < N; k += 30) { r("#a8714f", 0, k, N, 2); r("#a8714f", k, 0, 2, N); } }),
  earth: grain((r) => { r("#a07c55", 0, 0, N, N); for (let i = 0; i < 60; i++) r(i % 2 ? "#b39068" : "#876644", (i * 37) % (N - 3), (i * 53) % (N - 3), 3, 3); }),
  court: photo((r) => { r("#3f8f6b", 0, 0, N, N); for (let i = 0; i < 40; i++) r("#48996f", (i * 43) % (N - 3), (i * 29) % (N - 3), 3, 3); }, PHOTOS.court),
  line: (r) => r("#f2f2ec", 0, 0, N, N),
  soil: grain((r) => { r("#6e4a30", 0, 0, N, N); for (let y = 6; y < N; y += 24) { r("#4a3020", 0, y, N, 10); r("#86603f", 0, y + 10, N, 3); } }), // furrows
};

// The front doors and gates, and the low walls of the yards: brick under a smooth concrete coping, its top COPING rows,
// which is also what the wall shows from above.
const COPING = 16;
const DOOR = photo((r) => { r("#f4f2ea", 0, 0, N, N); r("#7a4a28", 10, 8, N - 20, N - 8); for (const y of [20, 70]) r("#63391d", 24, y, N - 48, 36); r("#e8c252", 88, 62, 10, 10); }, PHOTOS.door);
const GARAGE = photo((r) => { r("#5c6066", 0, 0, N, N); for (let y = 8; y < N; y += 14) { r("#a7adb3", 6, y, N - 12, 11); r("#c3c8cd", 6, y, N - 12, 2); } }, PHOTOS.garage);
const FENCE = (r) => {
  r("#d9cbb8", 0, 0, N, N);
  r(PHOTOS.cement, 0, 0, N, N);
  for (let y = COPING, row = 0; y < N; y += 20, row++) for (let x = row % 2 ? -20 : 0; x < N; x += 40) r("#a8553c", Math.max(x, 0), y, Math.min(x + 37, N) - Math.max(x, 0), 17);
  r(PHOTOS.fenceBrick, 0, COPING, N, N - COPING);
};

// The hillside barrio. Brick and cement keep the top 24 px plain for the gable ends, like the other facades, with smaller
// windows and a crooked lintel.
const smallWindows = (r, frame) => { for (const [x, y] of [[18, 44], [72, 50]]) { r(frame, x, y, 30, 36); r("#35485c", x + 4, y + 4, 22, 28); r(frame, x + 13, y + 4, 3, 28); r("#4a3020", x - 3, y - 5, 36, 5); } };
const BRICK = (r) => {
  r("#c8682f", 0, 0, N, N);
  for (let y = 24, row = 0; y < N; y += 12, row++) {
    r("#e3c9a8", 0, y, N, 2);
    for (let x = row % 2 ? 12 : 0; x < N; x += 24) r("#e3c9a8", x, y + 2, 2, 10);
  }
  smallWindows(r, "#d9d4c8");
  r("#6d6a66", 0, N - 6, N, 6);
};
const CEMENT_WALL = (r) => {
  r("#a4a29c", 0, 0, N, N);
  for (const [x, y, w, h] of [[4, 30, 10, 14], [52, 90, 20, 12], [104, 28, 12, 16]]) r("#94928c", x, y, w, h);
  for (let y = 24; y < N; y += 24) r("#8b8983", 0, y, N, 2);
  smallWindows(r, "#e4e0d4");
  r("#6d6a66", 0, N - 8, N, 8);
};
// Corrugated sheets: the ribs run down the slope (the mesher keeps u along the ridge), with a lap joint and rust.
const ZINC = (r) => {
  r("#9aa4a9", 0, 0, N, N);
  for (let x = 0; x < N; x += 15) { r("#c3cbce", x, 0, 4, N); r("#6f797f", x + 9, 0, 3, N); }
  r("#626b70", 0, 58, N, 3);
  for (const [x, y, w, h] of [[20, 61, 7, 6], [21, 67, 3, 8], [83, 24, 5, 9]]) { r("#a5603a", x, y, w, h); r("#83472b", x + 1, y + 1, w - 2, h - 4); } // rust
};
// Covers tile per cell in any direction: nothing touches a border except the joints that are meant to run on.
// A ragged patch out of 3 px rows of uneven ends, wrapping over the cell's edges so the cell still tiles.
const blob = (r, c, cx, cy, rx, ry) => {
  for (let y = -ry; y < ry; y += 3) {
    const half = rx * Math.sqrt(1 - ((y + 1.5) / ry) ** 2), jag = (k) => ((cx * 7 + cy * 13 + (y + ry) * k) % 7) - 3;
    for (let x = Math.round(cx - half + jag(5)), end = Math.round(cx + half + jag(3)), w; x < end; x += w) {
      const at = (x + N) % N;
      w = Math.min(end - x, N - at);
      for (let j = cy + y; j < cy + y + 3; j++) r(c, at, (j + N) % N, w, 1);
    }
  }
};
const EARTH = (r) => {
  r("#a57a4f", 0, 0, N, N);
  for (const [x, y, rx, ry] of [[14, 20, 22, 12], [78, 8, 16, 9], [52, 52, 26, 15], [106, 74, 18, 14], [24, 92, 17, 10], [74, 108, 21, 9]]) blob(r, "#9f744a", x, y, rx, ry);
  for (const [x, y, rx, ry] of [[46, 24, 11, 6], [96, 40, 13, 9], [12, 58, 10, 9], [62, 86, 14, 7], [116, 112, 9, 6]]) blob(r, "#ab8055", x, y, rx, ry);
  for (const [x, y] of [[30, 40], [88, 96]]) for (let k = 0; k < 4; k++) { r("#946a42", x + 5 * k, y + 2 * k, 4, 2); r("#946a42", x + 5 * k - 4, y + 2 * k + 9, 4, 2); } // tyre marks
  for (const [x, y] of [[9, 11], [67, 33], [101, 17], [35, 71], [83, 63], [17, 113], [57, 101], [111, 93]]) { r("#b9966c", x, y, 3, 2); r("#8c633d", x, y + 2, 3, 1); } // pebbles
};
const STAIRS = photo((r) => { for (let y = 0; y < N; y += 30) { r("#cbc5b6", 0, y, N, 18); r("#e4dfd1", 0, y, N, 4); r("#8d887c", 0, y + 18, N, 12); r("#5f5b53", 0, y + 18, N, 3); } }, PHOTOS.stairs);
const CEMENT = (r) => {
  r("#b3b0a8", 0, 0, N, N);
  for (let i = 0; i < 50; i++) r(i % 2 ? "#c0bdb5" : "#a3a098", 4 + ((i * 41) % 112), 4 + ((i * 67) % 112), 3, 3);
  r(PHOTOS.cement, 0, 0, N, N);
  r("#918e86", 0, 0, N, 2); r("#918e86", 0, 0, 2, N); // the paving's joints
};
// The bare slab of an unfinished floor: darker than the alleys, with block dust and rebar ends.
const SLAB = (r) => {
  r("#8f8c85", 0, 0, N, N);
  for (let i = 0; i < 60; i++) r(i % 2 ? "#9a9790" : "#838079", (i * 43 + i * i * 7) % (N - 4), (i * 59 + i * i * 13) % (N - 4), 4, 4);
  r(PHOTOS.slab, 0, 0, N, N);
  r("#b5713f", 27, 34, 8, 5); r("#b5713f", 82, 91, 5, 3); r("#6f4a3a", 68, 47, 3, 3); // a broken brick, a crumb, a rebar end
};
const CHALK = (r) => r("#d9ccb0", 0, 0, N, N);

// Public buildings. Roof signs in the shops' style, and flat colours for their walls, roofs and the market's crates.
const poly = (r, c, pts) => {
  for (let y = 0; y < N; y += 2) {
    const at = y + 1, xs = [];
    pts.forEach(([ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]; if ((ay <= at) !== (by <= at)) xs.push(ax + ((at - ay) * (bx - ax)) / (by - ay)); });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) r(c, Math.round(xs[i]), y, Math.round(xs[i + 1]) - Math.round(xs[i]), 2);
  }
};
const STAR = [...Array(10)].map((_, i) => { const a = (i * Math.PI) / 5, d = i % 2 ? 19 : 48; return [60 + d * Math.sin(a), 64 - d * Math.cos(a)]; });
const cross = (c) => (r) => { r(c, 45, 19, 30, 82); r(c, 19, 45, 82, 30); };
const CIVIC_SIGNS = {
  police: sign(W, "#0f5c2e", (r) => poly(r, W, STAR)),
  hospital: sign("#1454aa", W, cross("#1454aa")), // blue: the red cross is an emblem protected by law
  health: sign("#238636", W, cross("#238636")),
  school: sign(W, "#1e56a8", (r, bg) => { // open book
    poly(r, W, [[14, 30], [58, 42], [58, 96], [14, 84]]); poly(r, W, [[106, 30], [62, 42], [62, 96], [106, 84]]);
    for (let y = 50; y <= 74; y += 12) { poly(r, bg, [[22, y - 6], [50, y + 2], [50, y + 6], [22, y - 2]]); poly(r, bg, [[98, y - 6], [70, y + 2], [70, y + 6], [98, y - 2]]); }
  }),
  market: sign(W, "#ee8a14", (r) => { // basket of fruit
    disc(r, "#c62828", 40, 52, 18); disc(r, "#238636", 80, 52, 18); disc(r, "#ffd21e", 60, 40, 19);
    poly(r, "#6b3409", [[16, 58], [104, 58], [90, 100], [30, 100]]);
    r("#ffd98a", 20, 66, 80, 6); r("#ffd98a", 26, 82, 68, 6);
  }),
};
const windows = (r) => { for (const x of [14, 50, 86]) { r("#8a8e92", x - 2, 44, 24, 52); r("#35485c", x, 46, 20, 48); r("#8a8e92", x, 68, 20, 3); } };
const crate = (tones) => (r) => {
  r("#6b4423", 0, 0, N, N);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) disc(r, tones[(i + j) % tones.length], 22 + 38 * i, 22 + 38 * j, 17);
};
const CIVIC_FLATS = {
  wallPolice: (r) => { r("#f4f5f2", 0, 0, N, N); windows(r); r(PHOTOS.police, 0, 0, N, N); r("#1e8a46", 0, 0, N, 30); r("#1e8a46", 0, N - 10, N, 10); },
  wallWhite: (r) => { r("#f4f5f2", 0, 0, N, N); windows(r); r(PHOTOS.hospital, 0, 0, N, N); r("#c9ccc8", 0, 0, N, 8); r("#9a9d99", 0, N - 10, N, 10); },
  roof: photo((r) => { r("#eef0ec", 0, 0, N, N); for (let i = 0; i < 24; i++) r("#e2e4df", (i * 37) % (N - 4), (i * 53) % (N - 4), 4, 4); }, PHOTOS.white),
  green: (r) => r("#1e8a46", 0, 0, N, N),
  red: (r) => r("#e3262b", 0, 0, N, N),
  blue: (r) => r("#1f5fe0", 0, 0, N, N),
  fruit: crate(["#e3262b", "#ffa81e", "#ffd21e"]),
  veg: crate(["#3f9b3a", "#8fc24a", "#e3262b"]),
  helipad: (r) => {
    r("#8a8d90", 0, 0, N, N); disc(r, W, 60, 60, 56); disc(r, "#8a8d90", 60, 60, 44);
    r(W, 36, 30, 14, 60); r(W, 70, 30, 14, 60); r(W, 50, 53, 20, 14);
  },
};

// La Candelaria. Cobbles: rounded river stones, a Voronoi of hand-placed centres. The border is a function of the
// position along it alone, the same on all four sides and both ways, so a cell meets itself turned any way. No stone
// sits on a corner, where four cells would draw a knot.
const EDGE_STONES = [[11, 0], [35, 3], [60, 1], [85, 3], [109, 0]]; // position along a side, tone
const STONES = [[19, 17, 1], [43, 22, 0], [66, 14, 2], [92, 23, 4], [14, 42, 3], [36, 46, 4], [58, 38, 1], [81, 45, 0], [105, 41, 2],
  [23, 68, 0], [49, 63, 2], [71, 66, 3], [95, 61, 1], [108, 79, 0], [16, 91, 2], [38, 84, 1], [60, 89, 0], [84, 85, 4],
  [27, 106, 4], [52, 108, 3], [76, 104, 1], [99, 101, 2]];
const COBBLES = ["#b9ac95", "#ada99f", "#b7a298", "#beb39f", "#aca392"], JOINT = "#8c8273", MOSS = "#87865f";
const SEEDS = [...STONES, ...EDGE_STONES.flatMap(([t, k]) => [[t, 0, k], [t, N, k], [0, t, k], [N, t, k]])];
// The two nearest of `seeds`: the stone's tone, or the joint between them.
const stone = (seeds, x, y, moss) => {
  let a = 1e9, b = 1e9, tone = 0;
  for (const [sx, sy, k] of seeds) {
    const d = Math.hypot(x - sx, y - sy);
    if (d < a) { b = a; a = d; tone = k; } else if (d < b) b = d;
  }
  return b - a < 2.6 ? (moss ? MOSS : JOINT) : COBBLES[tone];
};
const EDGE_1D = EDGE_STONES.map(([t, k]) => [t, 0, k]);
const COBBLE = (r) => {
  for (let y = 0; y < N; y++) {
    let from = 0, last = null;
    for (let x = 0; x <= N; x++) {
      const ex = Math.min(x, N - 1 - x), ey = Math.min(y, N - 1 - y);
      const c = x === N ? null : Math.min(ex, ey) < 1 ? stone(EDGE_1D, (ex < ey ? y : x) + 0.5, 0, false)
        : stone(SEEDS, x + 0.5, y + 0.5, ((x >> 4) * 5 + (y >> 4) * 3) % 11 === 4);
      if (c === last) continue;
      if (last) r(last, from, y, x - from, 1);
      from = x; last = c;
    }
  }
};
// Reddish sidewalk flags in three uneven courses.
const FLAGS = (r) => {
  r("#8a5f4f", 0, 0, N, N);
  [[0, [0, 52, 120]], [40, [0, 28, 84, 120]], [80, [0, 66, 120]]].forEach(([y, xs], row) => {
    for (let i = 0; i + 1 < xs.length; i++) r(["#b17a65", "#a8705c", "#b9836b"][(i + row) % 3], xs[i] + 1, y + 1, xs[i + 1] - xs[i] - 3, 37);
  });
};
// Clay tiles: the ribs run down the slope, the rows overlap.
const TEJA = (r) => {
  for (let x = 0; x < N; x += 15) for (let y = 0; y < N; y += 30) {
    r(["#b4613f", "#a9573a", "#bd6e47", "#9d5b42"][((x / 15) * 3 + y / 30) % 4], x, y, 15, 30);
    r("#d28a60", x + 3, y, 5, 30); r("#72392a", x + 12, y, 3, 30); r("#7e4130", x, y + 26, 15, 4);
  }
};
// Whitewash with a dark wooden window; the top stays plain for the gable ends.
const PLASTER = "#f1ede2";
const WHITEWASH = (r) => {
  r(PLASTER, 0, 0, N, N);
  r("#d8d2c4", 0, N - 6, N, 6);
  r("#4a2f1e", 36, 36, 48, 58); r("#2c3138", 43, 43, 34, 44); r("#6b4630", 58, 43, 4, 44); r("#6b4630", 43, 60, 34, 4); r("#4a2f1e", 32, 92, 56, 7);
};
// Bougainvillea over a yard wall: leaves and pink bunches, nothing round them.
const BLOOM = (r) => {
  r(`rgba(70,110,60,${FAINT})`, -GUT / 2, -GUT / 2, N + GUT, N + GUT);
  for (const [x, y, s] of [[34, 50, 24], [72, 40, 26], [90, 70, 20], [52, 80, 24]]) disc(r, "#4f7a3a", x, y, s);
  for (const [x, y, s] of [[26, 40, 10], [50, 34, 9], [78, 30, 11], [66, 58, 12], [96, 66, 9], [40, 70, 11], [58, 92, 9], [88, 88, 7]]) { disc(r, "#c43d7c", x, y, s); disc(r, "#e57aa8", x - 2, y - 2, s - 5); }
};
// Flat colours, 8 x 8 swatches sampled at one point (mip level 0, so nothing bleeds); the last row is the beam ends.
const BASES = ["#b88a4a", "#9a6a3c", "#8d8a80", "#c08f3e", "#a4553a", "#7d8a6a", "#6d7f94", "#a58f6d"]; // colour 0-7: stone base
const WOODS = ["#4a2f1e", "#5a3a24", "#2f5238", "#2d4f73", "#6e2c22", "#3d2a20", "#1f5a5a", "#53351f"]; // and woodwork
const INKS = { plaster: PLASTER, stone: "#cdbf9f", stoneDark: "#a2957a", iron: "#26211d", red: "#c3201f", redDark: "#8e1717", yellow: "#f4c21c", pane: "#a9cdd6", navy: "#17245c", blue: "#2c46a6", ivory: "#fff6d2", amber: "#f5a623", busway: "#96302c" }; // red to pane: TransmiKino's stations; from red on: Cine Kino
const SWATCHES = [...BASES, ...WOODS, ...Object.values(INKS)];
const PALETTE = (r) => {
  r("#000000", 0, 0, N, N);
  SWATCHES.forEach((c, i) => r(c, (i % 8) * 15, Math.floor(i / 8) * 15, 15, 15));
  for (let x = 0; x < N; x += 15) { r("#2a1a10", x, 105, 8, 15); r("#6d5240", x + 8, 105, 7, 15); }
};

// Street-name plates. 5x7 pixel font, a row per base-32 digit; an accent takes the top two rows and the letter squeezes into five.
const FONT = Object.fromEntries(("A:ehhvhhh B:uhhuhhu C:ehggghe D:uhhhhhu E:vgguggv F:vgguggg G:ehgnhhf H:hhhvhhh I:e44444e J:72222ic K:hikokih L:ggggggv M:hrllhhh " +
  "N:hhpljhh O:ehhhhhe P:uhhuggg Q:ehhhlid R:uhhukih S:fgge11u T:v444444 U:hhhhhhe V:hhhhha4 W:hhhllla X:hha4ahh Y:hhha444 Z:v1248gv " +
  "0:ehjlphe 1:4c4444e 2:eh1248v 3:v2421he 4:26aiv22 5:vgu11he 6:68guhhe 7:v124888 8:ehhehhe 9:ehhf12c").split(" ").map((g) => g.split(":")));
const MARKS = { "\u0301": "24", "\u0303": "dm" };
export const glyph = (ch) => {
  const [base, mark] = ch.normalize("NFD"), rows = FONT[base];
  return rows && (MARKS[mark] ? MARKS[mark] + rows[0] + rows.slice(2, 5) + rows[6] : rows);
};
// Plate sizes in texels, 4 per world unit; FONT_PX is a font pixel, narrowed when a long name hits PLATE_MAX.
const TEXELS = 4, PLATE_MIN = 40, PLATE_MAX = 64, PLATE_PX = 12 * TEXELS, FONT_PX = 5, PAD = 8, BORDER = 3;
// The columns of font pixels a line takes, and from them the plate's width in world units.
const columns = (line) => [...line.toUpperCase().normalize("NFC")].reduce((n, ch) => n + (glyph(ch) ? 6 : 4), -1);
export const plateWidth = (line) => Math.min(PLATE_MAX, Math.max(PLATE_MIN, Math.ceil((columns(line) * FONT_PX + 2 * PAD) / TEXELS)));
const SIGNS_Y = 2 * CELL; // the extension's first two rows hold the discs, planks and ladera cells
const CIVIC_ROW = 7; // the public buildings take the extension's last row
// The barrio's facades are over it, two to a cell, a colour a column, so the plates stop above them. The city's are a row under props.png
// (main.js draws it at y 1024 and its last 128 px are empty); the cells left there take the garages, so that the plates have a shelf more.
const FACADE_ROW = 4.5, CITY_ROW = 15, UNDER = "garage";

/** The atlas's normal maps (tools/normals.py): paintAtlas's cells with `photos` = roofs-normal.png and no painted colour, flat
 *  (128, 128, 0) wherever there is no photograph. later: an array the cells are left in, to be run in order (with
 *  imageSmoothingEnabled off) a few a frame. */
export function paintNormals(ctx, size = 1024, height = size, width = size, photos = null, later = null) {
  rect(ctx, "rgb(128,128,0)", 0, 0, width, height);
  layAtlas(ctx, size, height, width, photos, true, later);
}

/** Paints the atlas into the top `size` x `size` px of the canvas, and the discs, planks and barrio cells into those right of it;
 *  `height` and `width` are the full canvas size (u and v are relative to it), `photos` is roofs.png. later: as paintNormals's. */
export function paintAtlas(ctx, size = 1024, height = size, width = size, photos = null, desk = null, later = null) {
  return layAtlas(ctx, size, height, width, photos, false, later, desk);
}

function layAtlas(ctx, size, height, width, photos, flat, later = null, desk = null) {
  const per = size / CELL, smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false; // the gutter self-copies must repeat edge pixels exactly, not blend them
  if (desk) desk.imageSmoothingEnabled = false;
  let n = 0;
  // The gutter of the normals, pixel by pixel: a canvas drawn onto itself is copied whole each time, seconds of it for 2048 px.
  const byPixels = flat && !!ctx.getImageData;
  const repeat = (x, y, w, h, toX, toY, dx, dy) => { const edge = ctx.getImageData(x, y, w, h); for (let k = 0; k < GUT; k++) ctx.putImageData(edge, toX + k * dx, toY + k * dy); };
  // Paints one cell of `side` px (gutter included) at (x0, y0), scaling the painter's 120 px box into its art.
  const paint = (draw, x0, y0, side, bleed = true, high = side) => {
    const art = side - 2 * GUT, tall = high - 2 * GUT, uv = { u0: x0 / width, v0: y0 / height, u1: (x0 + art) / width, v1: (y0 + tall) / height };
    const cellNow = () => {
      const at = (v) => Math.round((v * art) / N), down = (v) => Math.round((v * tall) / N), on = desk ?? ctx, left = desk ? GUT : x0, top = desk ? GUT : y0;
      if (desk) desk.clearRect(0, 0, side, high);
      draw((c, x, y, w, h) => {
        const box = [left + at(x), top + down(y), at(x + w) - at(x), down(y + h) - down(y)];
        if (typeof c === "object") {
          if (!photos) return;
          if (c.glass) on.clearRect(...box);
          on.drawImage(photos, c.x, c.y, c.side, c.high, ...box);
        }
        else if (!flat) rect(on, c, ...box);
      }, !!photos);
      if (bleed) gutter(on, left, top);
      if (desk) { ctx.clearRect(x0 - GUT, y0 - GUT, side, high); ctx.drawImage(desk.canvas, 0, 0, side, high, x0 - GUT, y0 - GUT, side, high); }
    };
    const gutter = (on, x0, y0) => { // (else the painter filled its own)
      const cv = on.canvas;
      if (byPixels) {
        repeat(x0, y0, 1, tall, x0 - GUT, y0, 1, 0); repeat(x0 + art - 1, y0, 1, tall, x0 + art, y0, 1, 0);
        repeat(x0 - GUT, y0, side, 1, x0 - GUT, y0 - GUT, 0, 1); repeat(x0 - GUT, y0 + tall - 1, side, 1, x0 - GUT, y0 + tall, 0, 1);
        return;
      }
      // Gutter: stretch the 1 px edge strips outward (sides first, then full rows so the corners fill too).
      on.drawImage(cv, x0, y0, 1, tall, x0 - GUT, y0, GUT, tall);
      on.drawImage(cv, x0 + art - 1, y0, 1, tall, x0 + art, y0, GUT, tall);
      on.drawImage(cv, x0 - GUT, y0, side, 1, x0 - GUT, y0 - GUT, side, GUT);
      on.drawImage(cv, x0 - GUT, y0 + tall - 1, side, 1, x0 - GUT, y0 + tall, side, GUT);
    };
    if (later) later.push(cellNow); else cellNow();
    return uv;
  };
  const slot = () => { const s = n++; if (s >= per * per) throw new Error("city-art: the painted atlas is full"); return [(s % per) * CELL, Math.floor(s / per) * CELL]; };
  const cell = (painters, id) => { const [x, y] = slot(); return paint(painters[id], x + GUT, y + GUT, CELL); };
  // The upper half of the atlas is nearly full: flat low-detail cells share a slot, four 64 px quarters each.
  const quarters = (painters) => {
    let x, y;
    return Object.fromEntries(Object.entries(painters).map(([k, draw], i) => {
      if (i % 4 === 0) [x, y] = slot();
      return [k, paint(draw, x + (i % 2) * (CELL / 2) + GUT, y + ((i >> 1) % 2) * (CELL / 2) + GUT, CELL / 2)];
    }));
  };
  const all = (painters) => painters.map((_, i) => cell(painters, i));
  // Cells 4 and 6 of the ground are the grass again, which only cell 2 has to hold: the curtain and the school walls go there.
  const ground = all(Object.assign([...GROUND], { 3: GROUND[0], 4: CURTAIN, 6: SCHOOL })), roof = all(ROOFS), wall = all(WALLS), trim = all(TRIMS);
  const [curtain, school] = [ground[4], ground[6]];
  ground[3] = ground[0]; ground[4] = ground[6] = ground[2];
  const props = {};
  for (const k of Object.keys(PROPS)) props[k] = cell(PROPS, k);
  const free = [n++]; // a free cell, as ground 3's: new ones go after the old ones, so none moves
  const named = (painters) => Object.fromEntries(Object.keys(painters).map((k) => [k, cell(painters, k)]));
  const signs = named(SIGNS), cloth = named(STRIPES);
  for (let k = 0; k <= Object.keys(STRIPES).length; k++) free.push(n++); // the side awnings' old cells and the pump's
  // The square is full: what came after takes those free cells.
  const spare = (draw) => { const s = free.shift(); return paint(draw, (s % per) * CELL + GUT, Math.floor(s / per) * CELL + GUT, CELL); };
  const temple = spare(TEMPLE);
  signs.super = spare(photo((r) => r(RED, 0, 0, N, N), SIGN_PHOTOS[0]));
  signs.iglesia = spare(photo((r) => r(W, 0, 0, N, N), SIGN_PHOTOS[1]));
  const site = Object.fromEntries(Object.entries(SITE_FRONTS).map(([name, draw]) => [name, spare(draw)]));
  const painted = all(HOUSE_WALLS), houseRoofs = all(HOUSE_ROOFS);
  const door = cell([DOOR], 0);
  const { grass, tile, earth, court, line, soil } = quarters(HOUSE_BITS);
  // The old square is nearly full: these start its right-hand neighbour, row after row.
  const right = (draw, i, bleed) => paint(draw, size + (i % per) * CELL + GUT, Math.floor(i / per) * CELL + GUT, CELL, bleed);
  const disc = Object.fromEntries(Object.entries(DISCS).map(([k, draw], i) => [k, right(draw, i, false)]));
  const fence = right(FENCE, 2), garage = right(GARAGE, 3), planks = right(JETTY, 4), planksV = right(JETTY_V, 5);
  const [brick, cementWall, zinc, earthCover, stairs, cement, slab, chalk] = [photo(BRICK, PHOTOS.clay), photo(CEMENT_WALL, PHOTOS.rawCement), photo(ZINC, PHOTOS.zinc), grain(EARTH), STAIRS, CEMENT, SLAB, CHALK].map((draw, i) => right(draw, 6 + i));
  const houseWalls = [...painted, brick, cementWall];
  // The extension's last free cells: one for the cobbles, one in quarters for the rest of La Candelaria.
  const cobble = right(photo(COBBLE, PHOTOS.cobble), 14);
  const quarter = (draw, slotNo, i) => paint(draw, size + (slotNo % per) * CELL + (i % 2) * (CELL / 2) + GUT, Math.floor(slotNo / per) * CELL + (i >> 1) * (CELL / 2) + GUT, CELL / 2);
  const [flags, teja, whitewash, palette] = [grain(FLAGS), photo(TEJA, PHOTOS.teja), photo(WHITEWASH, PHOTOS.whitewash), PALETTE].map((draw, i) => quarter(draw, 15, i));
  let k = CIVIC_ROW * per;
  const civicSigns = Object.fromEntries(Object.entries(CIVIC_SIGNS).map(([key, draw]) => [key, right(draw, k++)]));
  const civicFlats = Object.fromEntries(Object.entries(CIVIC_FLATS).map(([key, draw], i) =>
    [key, paint(draw, size + ((k + (i >> 2)) % per) * CELL + (i % 2) * (CELL / 2) + GUT, CIVIC_ROW * CELL + ((i >> 1) % 2) * (CELL / 2) + GUT, CELL / 2)]));
  const bloom = quarter(BLOOM, 63, 2);
  const cityWalls = ["#c9b79c", "#d6cdb8", "#a45a48", "#b9bcbf", "#c9b79c", "#d6cdb8", "#b9bcbf", "#c9b79c", "#d6cdb8", "#a45a48", "#d6cdb8"];
  const facade = {
    city: Object.fromEntries(CITY_FACADES.map((name, i) => [name, paint(photo(opening(cityWalls[i]), CITY_PHOTOS[i]), i * CELL + GUT, CITY_ROW * CELL + GUT, CELL)])),
    house: Object.fromEntries(HOUSE_FACADES.map((name, m) => [name, HOUSE_PHOTOS[m].map((piece, c) => {
      const row = HOUSE_FACADES.filter((n) => n !== UNDER).indexOf(name);
      const [x, y] = name === UNDER ? [(CITY_FACADES.length + (c >> 1)) * CELL, CITY_ROW * CELL + (c % 2) * (CELL / 2)] : [size + c * CELL, FACADE_ROW * CELL + row * (CELL / 2)];
      return paint(photo(opening(HOUSE_COLOURS[c]), piece), x + GUT, y + GUT, CELL, true, CELL / 2);
    })])),
  };
  facade.site = site;
  facade.inside = quarter(INSIDE, 63, 3);
  /** The uv of the ground with this id in the cell (c, r). */
  const groundAt = (id, c, r) => surfaceAt(PHOTOGRAPHED[id], c, r) ?? ground[id];
  // The rows y to y1 of each cloth's cell.
  const rows = (cells, y, y1) => Object.fromEntries(Object.entries(cells).map(([k, q]) => {
    const v = (q.v1 - q.v0) / N;
    return [k, { ...q, v0: q.v0 + y * v, v1: q.v0 + y1 * v }];
  }));
  const awnings = rows(cloth, 0, AWNING), valances = rows(cloth, AWNING, AWNING + VALANCE);
  // What a thin box shows from above: the top rows of its own cell (a door's lintel, a gate's frame, a wall's coping).
  const top = (q, y) => ({ ...q, v1: q.v0 + (q.v1 - q.v0) * y / N });
  const doorTop = top(door, 3), garageTop = top(garage, 3), coping = top(fence, COPING - 2);
  // uv inside the palette, in its painter's 120 px box
  const inPalette = (x, y) => [palette.u0 + (palette.u1 - palette.u0) * x / N, palette.v0 + (palette.v1 - palette.v0) * y / N];
  const points = SWATCHES.map((_, i) => { const [u, v] = inPalette((i % 8) * 15 + 7.5, Math.floor(i / 8) * 15 + 7.5); return { u0: u, v0: v, u1: u, v1: v }; });
  const [bu0, bv0] = inPalette(0, 108), [bu1, bv1] = inPalette(N, 117);
  const ink = { base: points.slice(0, 8), wood: points.slice(8, 16), ...Object.fromEntries(Object.keys(INKS).map((k, i) => [k, points[16 + i]])) };
  const colonial = { wall: whitewash, teja, bloom, beams: { u0: bu0, v0: bv0, u1: bu1, v1: bv1 }, ink };
  // Sign plates are painted when the map asks for them, in shelves below the extension's cells; call before uploading.
  const shelves = [], SHELF = PLATE_PX + 2 * GUT; // how far each is taken; a plate goes on the first with room
  const shelf = (w, h) => {
    let i = shelves.findIndex((x) => x + w + 2 * GUT <= size);
    if (i < 0) i = shelves.push(0) - 1;
    if (SIGNS_Y + (i + 1) * SHELF > FACADE_ROW * CELL) throw new Error("city-art: no room for more sign plates");
    const x = size + shelves[i] + GUT, y = SIGNS_Y + i * SHELF + GUT;
    shelves[i] += w + 2 * GUT;
    return [x, y, { u0: x / width, v0: y / height, u1: (x + w) / width, v1: (y + h) / height }];
  };
  const plates = new Map();
  /** { uv, w: world width } of the plate with this line, green unless told; its height is 12 world units. */
  const signLine = (text, most = PLATE_MAX, ground = "#0b6b3a") => {
    const line = text.toUpperCase(), key = line + ground;
    if (plates.has(key)) return plates.get(key);
    const glyphs = [...line.normalize("NFC")].map(glyph); // a space, or anything the font lacks, is a 3 column gap
    const cols = columns(line), w = Math.min(most, plateWidth(line)), pw = w * TEXELS;
    const [x, y, uv] = shelf(pw, PLATE_PX), fx = Math.min(FONT_PX, (pw - 2 * PAD) / cols);
    rect(ctx, "#f4f4ee", x - GUT, y - GUT, pw + 2 * GUT, PLATE_PX + 2 * GUT); // the border runs into the gutter
    rect(ctx, ground, x + BORDER, y + BORDER, pw - 2 * BORDER, PLATE_PX - 2 * BORDER);
    const at = (col) => Math.round(x + (pw - cols * fx) / 2 + col * fx), top = y + (PLATE_PX - 7 * FONT_PX + 1) / 2;
    let col = 0;
    for (const g of glyphs) {
      if (g) for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++)
        if (parseInt(g[j], 32) & (16 >> i)) rect(ctx, "#f4f4ee", at(col + i), Math.floor(top) + j * FONT_PX, at(col + i + 1) - at(col + i), FONT_PX);
      col += g ? 6 : 4;
    }
    const plate = { uv, w };
    plates.set(key, plate);
    return plate;
  };
  const covers = { earth: earthCover, stairs, cement, cobble, slab: flags, asphalt: ground[0], sidewalk: ground[1], grass: ground[2] };
  ctx.imageSmoothingEnabled = smooth;
  return { ground, groundAt, surfaceAt, curtain, school, roof, wall, trim, props, signs, awnings, valances, cloths: rows(cloth, AWNING + VALANCE, N), houseWalls, houseRoofs, temple, door, doorTop, garage, garageTop, fence, coping, patios: { grass, tile, earth, soil, asphalt: ground[0], sidewalk: ground[1] }, court, line, disc, planks, planksV, zinc, slab, chalk, covers, civic: { signs: civicSigns, ...civicFlats }, colonial, signLine, facade };
}
