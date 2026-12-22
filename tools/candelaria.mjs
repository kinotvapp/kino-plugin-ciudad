// La Candelaria and the Plaza de Bolívar, on the free land above the city: runs after compose() and changes only this site. Own
// random stream. Plan: docs/superpowers/plans/2026-12-22-edificios-y-candelaria.md. Sides are the screen's ("n" = up).
const ASPHALT = 0, SIDEWALK = 1, CROSSWALK = 3, PLAZA = 5, TREES = 6, LOT = 7;

export const SITE = { x: 199, y: 0, w: 103, h: 59 }; // nothing outside it changes
export const QUARTER = [200, 0, 101, 58]; // the neighbourhood's rect
// Columns below are those of seed 7, whose Calle 16 and Calle 12 start here; another seed's move with them.
const CALLE_16 = 214, CALLE_12 = 283, RING = 59; // RING: the first row of the city's top street
// The only street for cars, corner by corner (the top left cell of each 2x2): one course from the city and back, so no junction inside.
const DRIVE = [[214, 60], [214, 20], [283, 20], [283, 60]], CARRERA = 8;
const CROSSINGS = [[214, 32], [214, 45], [228, 20], [240, 20], [247, 20], [254, 20], [269, 20], [283, 32], [283, 45]]; // two cells of crosswalk from here on, where the streets below meet it
// Streets for people: [name, x, y, w, h, along]: straight, one name from end to end; along: the cells of it before this stretch.
const LANES = [
  ["Calle de la Fatiga", 206, 10, 91, 3],
  ["Calle de la Sal", 206, 10, 3, 47], ["Calle de los Balcones", 228, 10, 3, 9], ["Calle de los Balcones", 228, 23, 3, 11, 13], ["Calle del Sombrerero", 240, 10, 3, 9], ["Calle del Sombrerero", 240, 23, 3, 13, 13],
  ["Calle de la Alcancía", 254, 10, 3, 9], ["Calle de la Alcancía", 254, 23, 3, 34, 13], ["Calle del Agua Vieja", 269, 10, 3, 9], ["Calle del Agua Vieja", 269, 23, 3, 34, 13], ["Calle de la Moneda", 291, 10, 3, 47],
  ["Calle de las Velas", 206, 32, 7, 3], ["Calle de las Velas", 254, 32, 28, 3, 48], ["Calle de las Velas", 286, 32, 8, 3, 80],
  ["Calle de la Clavellina", 206, 45, 7, 3], ["Calle de la Clavellina", 254, 45, 28, 3, 48], ["Calle de la Clavellina", 286, 45, 8, 3, 80],
  ["Calle del Tejedor", 217, 30, 11, 3], ["Calle del Campanario", 228, 23, 26, 1], // the library's and the museum's, on the paving round the plaza
  ["Callejón del Embudo", 247, 13, 2, 6], ["Callejón de los Arrieros", 276, 48, 2, 9],
];
const PRECINCT = { x: 217, y: 22, w: 37, h: 35 }; // paved from wall to wall round the plaza and the public buildings
const BEDS = [[238, 25, 2, 8], [218, 34, 9, 2], [244, 33, 9, 2], [217, 54, 3, 2], [249, 54, 4, 2]]; // of it, where trees and benches may stand
// The squares lie beside a street, so that nothing on them stands in its way.
const BOLIVAR = { x: 221, y: 36, w: 27, h: 21 }, FAROLES = { x: 260, y: 38, w: 9, h: 7 }, CHORRO = { x: 224, y: 6, w: 9, h: 4 }, OLIVO = { x: 288, y: 6, w: 9, h: 4 };
const BASE = { x: 233, y: 45, w: 3, h: 3 }; // of the statue
const CIVIC = [
  { use: "church", name: "Catedral Primada", front: "s", parts: [["main", 231, 24, 7, 12, 3], ["tower", 229, 34, 2, 2, 5], ["tower", 238, 34, 2, 2, 5]] },
  { use: "congress", name: "Capitolio Nacional", front: "w", parts: [["main", 249, 37, 5, 16, 3], ["columns", 248, 37, 1, 16, 0]] },
  { use: "city-hall", name: "Alcaldía Mayor", front: "e", balcony: true, parts: [["main", 217, 38, 4, 14, 3]] },
  { use: "museum", name: "Museo de la Colonia", front: "n", parts: [["main", 243, 24, 9, 7, 2]], court: [246, 26, 3, 3] },
  { use: "library", name: "Biblioteca del Virrey", front: "s", parts: [["main", 219, 23, 9, 7, 2]], court: [222, 25, 3, 3] },
];
// Rows of houses, wall to wall: [the sides their fronts may be on, first column and row, the column and row past the end].
const ROWS = [
  ["s", 211, 4, 224, 10], ["s", 224, 3, 233, 6], ["s", 233, 4, 288, 10], ["s", 288, 3, 297, 6], ["w", 297, 6, 300, 10], ["w", 297, 10, 300, 13], ["e", 201, 10, 206, 13],
  ["n", 209, 13, 212, 16], ["w", 209, 16, 212, 24], ["n", 212, 13, 218, 18], ["n", 218, 13, 228, 16], ["s", 218, 16, 228, 19], ["n", 231, 13, 240, 16], ["s", 231, 16, 240, 19], ["n", 243, 13, 247, 16], ["s", 243, 16, 247, 19],
  ["n", 249, 13, 254, 16], ["s", 249, 16, 254, 19], ["n", 257, 13, 269, 16], ["s", 257, 16, 269, 19], ["n", 272, 13, 281, 16], ["s", 272, 16, 281, 19], ["n", 281, 13, 287, 18], ["n", 287, 13, 291, 16], ["e", 287, 16, 291, 24],
  ["e", 201, 13, 206, 57], ["we", 209, 24, 213, 32], ["w", 209, 35, 213, 45], ["we", 209, 48, 213, 57],
  ["we", 286, 24, 291, 32], ["we", 286, 35, 291, 45], ["we", 286, 48, 291, 57], ["w", 294, 13, 300, 57],
  ["n", 257, 35, 269, 38], ["we", 272, 48, 276, 57], ["we", 278, 48, 282, 57],
];
const BLOCKS = [[257, 23, 269, 32], [272, 23, 282, 32], [272, 35, 282, 45], [257, 48, 269, 57]]; // houses on their four sides, round a yard
const FLAGS = [[1.5, 3.5], [1.5, 12], [25.3, 3.5], [25.3, 16.8]]; // cells from the plaza's corner
const SHOPS = ["corrientazo", "panaderia", "tienda", "drogueria", "tienda", "panaderia", "taller"]; // the first two are the cafés
const PLAZA_STREAM = 1894461554; // where the pass's stream stood when it furnished the plaza, before the streets were redrawn: nothing on it moves
const CLEARED = [[199.5625, 45.8125], [301.09375, 38.25], [199.875, 27.09375], [301.09375, 48.21875]].map(String); // trees just outside that made room for the first plan
const SIDES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
const within = (b, c, r) => c >= b.x && c < b.x + b.w && r >= b.y && r < b.y + b.h, courtText = ({ x, y, w, h }) => `${x},${y},${w},${h}`;

export function candelaria({ ground, bld, flipped, props: woods }, seed, { width: W, height: H, calles, mulberry32, object, int, str, placer, artBox, hit, propBox, gidOf }) {
  let rnd = mulberry32(seed + 8000); const int_ = (n) => Math.floor(rnd() * n), jit = (n) => (rnd() * 2 - 1) * n;
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const bool = (name, value) => ({ name, type: "bool", value });
  const at = (c, r) => r * W + c, range = (a, n) => Array.from({ length: n }, (_, i) => a + i);
  const cellsIn = ({ x, y, w, h }) => range(y, h).flatMap((r) => range(x, w).map((c) => [c, r]));
  const cellsOf = (b) => { const x = Math.floor(b.x / 32), y = Math.floor(b.y / 32); return cellsIn({ x, y, w: Math.ceil((b.x + b.w) / 32) - x, h: Math.ceil((b.y + b.h) / 32) - y }); };
  const px = (b) => ({ x: b.x * 32, y: b.y * 32, w: b.w * 32, h: b.h * 32 });
  const [west, east] = [CALLE_16, CALLE_12].map((x) => calles.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)));
  // between them the café square and one block take up the difference
  const X = (c) => c + (c < 262 ? west - CALLE_16 : c > 274 ? east - CALLE_12 : 0), moved = (b) => ({ ...b, x: X(b.x) }), box = (x0, y0, x1, y1) => ({ x: X(x0), y: y0, w: X(x1) - X(x0), h: y1 - y0 });
  const before = ground.slice(), free = (c, r) => c > SITE.x && c < SITE.x + SITE.w - 1 && r > 0 && r < RING - 2 && ground[at(c, r)] === TREES && !bld[at(c, r)];
  const walk = (c, r) => ground[at(c, r)] === SIDEWALK && !bld[at(c, r)];
  const near = (c, r, test) => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => test(c + dc, r + dr)));
  const cover = new Map(), props = [], { rect, put } = placer(() => rnd(), props);

  // The drive. Its first and last stretch run through the city's top street, whose Ts become 4-ways: no left turns, so no apron opposite.
  const drive = DRIVE.map(([c, r]) => [X(c), r]), road = new Set(), streets = [];
  for (let i = 1; i < drive.length; i++) {
    const [[a, b], [c, d]] = [drive[i - 1], drive[i]], s = { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a) + 2, h: Math.abs(d - b) + 2 };
    if (s.y + s.h > RING) s.h = RING + 2 - s.y;
    streets.push({ ...s, carrera: b === d ? CARRERA : undefined });
    for (const [x, y] of cellsIn(s)) if (y < RING) { road.add(at(x, y)); ground[at(x, y)] = ASPHALT; }
  }
  for (const x of [west, east]) for (let k = -1; k <= 2; k++) for (const y of [RING - 2, RING - 1]) {
    flipped.delete(at(x + k, y)); ground[at(x + k, y)] = k < 0 || k > 1 ? SIDEWALK : CROSSWALK;
  }
  for (let i = 1; i < drive.length - 1; i++) {
    const [x, y] = drive[i], out = (j) => Math.sign(drive[i][j] - drive[i - 1][j]) - Math.sign(drive[i + 1][j] - drive[i][j]), sx = out(0), sy = out(1);
    for (let k = -1; k <= 2; k++) for (const [c, r] of [[sx < 0 ? x - 1 : x + 2, y + k], [x + k, sy < 0 ? y - 1 : y + 2]]) if (!road.has(at(c, r))) { ground[at(c, r)] = ASPHALT; flipped.add(at(c, r)); }
  }
  for (const [c, r] of CROSSINGS) {
    const x = X(c), flat = road.has(at(x - 1, r)) && road.has(at(x + 1, r));
    for (const [i, j] of cellsIn({ x, y: r, w: 2, h: 2 })) { if (!road.has(at(i, j))) throw new Error(`candelaria: crossing off the street at ${c},${r}`); ground[at(i, j)] = CROSSWALK; }
    if (!flat && !road.has(at(x, r - 1))) throw new Error(`candelaria: crossing at a bend ${c},${r}`);
  }
  const paved = (c, r) => road.has(at(c, r)) || (r < RING - 2 && flipped.has(at(c, r)));
  const walks = [];
  for (const [c, r] of cellsIn(SITE)) if (free(c, r) && near(c, r, paved)) walks.push([c, r]);
  for (const [c, r] of cellsIn(SITE)) if (r < RING - 2 && paved(c, r) && ground[at(c, r)] === ASPHALT) cover.set(at(c, r), "cobble");
  for (const [c, r] of walks) { ground[at(c, r)] = SIDEWALK; cover.set(at(c, r), "slab"); }

  // streets for people, then the squares beside them: these have a frame of sidewalk where there is no street, open paving inside
  const lanes = LANES.map(([name, x, y, w, h, along = 0]) => ({ name, x: X(x), y, w: w > h ? X(x + w - 1) - X(x) + 1 : w, h, along })), broad = new Set();
  const squares = [], square = (name, short, b) => {
    const cells = cellsIn(b), frame = cells.filter(([c, r]) => near(c, r, (i, j) => !within(b, i, j) && !broad.has(at(i, j)))).map(([c, r]) => at(c, r)), rim = new Set(frame);
    for (const [c, r] of cells) { ground[at(c, r)] = rim.has(at(c, r)) ? SIDEWALK : PLAZA; cover.set(at(c, r), "cobble"); }
    squares.push({ name, short, cells: frame });
  };
  const bolivar = moved(BOLIVAR), base = moved(BASE), faroles = box(FAROLES.x, FAROLES.y, FAROLES.x + FAROLES.w, FAROLES.y + FAROLES.h), olivo = moved(OLIVO), chorro = moved(CHORRO);
  square("Plaza de Bolívar", "PZ BOLIVAR", bolivar);
  for (const b of lanes) for (const [c, r] of cellsIn(b)) if (free(c, r)) { ground[at(c, r)] = SIDEWALK; cover.set(at(c, r), "cobble"); if (Math.min(b.w, b.h) > 2) broad.add(at(c, r)); }
  square("Plazoleta de los Faroles", "LOS FAROLES", faroles);
  square("Plazuela del Olivo", "DEL OLIVO", olivo);
  square("Plazuela del Chorro", "EL CHORRO", chorro);
  // slab: the plaza's frame, a ring round the statue and the four ways to it
  for (const [c, r] of cellsIn(bolivar)) {
    const dx = Math.abs(c - base.x - 1), dy = Math.abs(r - base.y - 1);
    if (ground[at(c, r)] === SIDEWALK || dx === 0 || dy === 0 || Math.max(dx, dy) === 2) cover.set(at(c, r), "slab");
  }

  // public buildings
  const civic = [], doors = [], courts = [];
  for (const { use, name, front, parts, court, balcony } of CIVIC) for (const [part, c, y, w, h, floors] of parts) {
    const b = { x: X(c), y, w, h }, open = court && moved({ x: court[0], y: court[1], w: court[2], h: court[3] });
    if (open) courts.push(open);
    for (const [i, j] of cellsIn(b)) {
      if (!free(i, j)) throw new Error(`candelaria: ${name} has no room at ${i},${j}`);
      if (open && within(open, i, j)) ground[at(i, j)] = LOT;
      else if (floors) { ground[at(i, j)] = SIDEWALK; bld[at(i, j)] = gidOf(floors, 2); } else { ground[at(i, j)] = PLAZA; cover.set(at(i, j), "slab"); }
    }
    object(civic, use, b.x * 32, y * 32, w * 32, h * 32, [int("floors", floors), str("front", front), str("part", part), ...(balcony ? [bool("balcony", true)] : []), ...(open ? [str("court", courtText(open))] : [])], { name });
    if (part !== "main") continue;
    const [dx, dy] = SIDES[front], porch = parts.some((p) => p[0] === "columns") ? 1 : 0;
    doors.push({ b, face: front, use, name, cell: [dx ? (dx < 0 ? b.x - 1 - porch : b.x + w) : b.x + (w >> 1), dy ? (dy < 0 ? y - 1 : y + h) : y + (h >> 1)] });
  }
  for (const [c, r] of cellsIn(moved(PRECINCT))) if (free(c, r)) { ground[at(c, r)] = SIDEWALK; cover.set(at(c, r), "slab"); }
  const beds = BEDS.map(([x, y, w, h]) => moved({ x, y, w, h }));
  for (const [c, r] of beds.flatMap(cellsIn)) { ground[at(c, r)] = PLAZA; cover.set(at(c, r), "cobble"); }

  // houses
  const side = (b, f) => (SIDES[f][0] ? range(b.y, b.h).map((r) => [f === "w" ? b.x - 1 : b.x + b.w, r]) : range(b.x, b.w).map((c) => [c, f === "n" ? b.y - 1 : b.y + b.h]));
  const fronted = (b, f) => side(b, f).every(([c, r]) => walk(c, r)), houses = [], yards = [];
  const build = (b, front) => {
    for (const [c, r] of cellsIn(b)) { if (!free(c, r)) throw new Error(`candelaria(${seed}): no room for a house at ${c},${r}`); bld[at(c, r)] = 1; ground[at(c, r)] = SIDEWALK; }
    houses.push(Object.assign(b, { front }));
  };
  // Fronts of 3 to 5 cells; where a row is deep, now and then a wide house round a patio.
  const row = (b, fronts, even = false) => {
    const flat = !SIDES[fronts[0]][0], deep = flat ? b.h : b.w;
    for (let t = 0, left = flat ? b.w : b.h; left > 0;) {
      const grand = deep > 5 && (left === 6 || left > 8) && rnd() < 0.3, n = even ? 3 : grand ? 6 : left > 7 ? 3 + int_(5) % 3 : left > 5 ? 3 + int_(left - 5) : left, back = b.y < 5 && deep > 5 && !grand ? int_(3) : 0; // towards the woods not all are as deep
      const o = flat ? { x: b.x + t, y: b.y + back, w: n, h: b.h - back } : { x: b.x, y: b.y + t, w: b.w, h: n };
      build(o, fronts[int_(fronts.length)]);
      if (grand) o.court = { x: o.x + 2, y: o.y + 2, w: o.w - 4, h: o.h - 4 };
      t += n; left -= n;
    }
  };
  build(box(203, 3, 211, 10), "s"); // it closes the view up the Calle de la Sal
  houses[0].court = { x: houses[0].x + 2, y: 5, w: 4, h: 3 };
  build(box(257, 38, 260, 45), "w"); // a long one by the café square: a door farther down would be a long way round the congress
  for (const [fronts, ...b] of ROWS) row(box(...b), fronts);
  for (const b of BLOCKS) {
    const { x, y, w, h } = box(...b), d = w > 10 ? 4 : 3;
    row({ x, y, w, h: 3 }, "n"); row({ x, y: y + h - 3, w, h: 3 }, "s", y + h === RING - 2 && w % 3 === 0); // on the city's top street the doors keep clear of its lamps
    row({ x, y: y + 3, w: d, h: h - 6 }, "w"); row({ x: x + w - d, y: y + 3, w: d, h: h - 6 }, "e");
    const yard = { x: x + d, y: y + 3, w: w - 2 * d, h: h - 6 };
    for (const [c, r] of cellsIn(yard)) ground[at(c, r)] = LOT;
    yards.push(yard);
  }

  // Looks. A house leans away from who looks at it: over the street behind it when seen from below, so the ones south of a
  // street have one floor; so do those by an alley.
  for (const [i, o] of houses.entries()) {
    const alley = ["w", "e"].some((f) => side(o, f).some(([c, r]) => lanes.some((l) => l.w === 2 && within(l, c, r))));
    o.floors = alley || side(o, "n").some(([c, r]) => walk(c, r)) || rnd() < 0.08 ? 1 : 2; o.color = int_(8);
    if (houses.slice(0, i).some((q) => q.color === o.color && Math.hypot(q.x - o.x, q.y - o.y) < 6)) o.color = (o.color + 1 + int_(6)) % 8;
    o.balcony = o.floors === 2 && rnd() < 0.8;
    if (o.court) courts.push(o.court);
  }
  // shops far from each other, but for the cafés: one on each side of their square
  const faces = (o) => [..."nsew"].filter((f) => fronted(o, f)).join(""), shops = [], gap = (a, b) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
  const fit = houses.filter((o) => !o.court && Math.min(o.w, o.h) >= 3 && faces(o)), frame = new Set(squares[1].cells);
  const picked = [fit.filter((o) => [...faces(o)].some((f) => side(o, f).every(([c, r]) => frame.has(at(c, r))))).sort((a, b) => a.x - b.x)].flatMap((l) => [l[0], l.at(-1)]);
  if (picked[0] === picked[1]) throw new Error(`candelaria(${seed}): no two cafés`);
  while (picked.length < SHOPS.length) picked.push(fit.reduce((a, b) => (Math.min(...picked.map((p) => gap(p, b))) > Math.min(...picked.map((p) => gap(p, a))) ? b : a)));
  for (const [i, o] of picked.entries()) { o.shop = true; o.balcony = false; object(shops, SHOPS[i], o.x * 32, o.y * 32, o.w * 32, o.h * 32, [str("faces", faces(o)), int("floors", o.floors)]); }
  const houseObjects = [];
  for (const o of houses) {
    const open = o.court;
    for (const [c, r] of cellsIn(o)) { const inCourt = open && within(open, c, r); bld[at(c, r)] = inCourt ? 0 : gidOf(o.floors, o.color % 4); if (inCourt) ground[at(c, r)] = LOT; }
    object(houseObjects, "house", o.x * 32, o.y * 32, o.w * 32, o.h * 32, [int("floors", o.floors), int("color", o.color), str("roof", open ? "court" : "gable"), int("tiles", int_(3)), str("ridge", SIDES[o.front][0] ? "y" : "x"), str("front", o.front), bool("garage", false), str("style", "colonial"), bool("balcony", o.balcony), ...(open ? [str("court", courtText(open))] : [])]);
  }
  for (const o of courts) rect("patio", px(o), [str("surface", rnd() < 0.7 ? "grass" : "tile")]);
  for (const o of yards) rect("patio", px(o), [str("surface", "grass")]);
  rect("statue-base", px(base), []);

  // equal cells run into rects, row by row
  const last_ = new Map();
  for (let r = 0; r < RING; r++) for (let c = SITE.x; c < SITE.x + SITE.w;) {
    const s = cover.get(at(c, r));
    if (!s) { c++; continue; }
    let e = c + 1; while (cover.get(at(e, r)) === s) e++;
    const key = `${c},${e},${s}`, last = last_.get(key);
    if (last && last.y + last.height === r * 32) last.height += 32;
    else { rect("cover", px({ x: c, y: r, w: e - c, h: 1 }), [str("surface", s)]); last_.set(key, props.at(-1)); }
    c = e;
  }

  // Things: art clear of each other, houses and the streets; solid parts never where people walk but on the squares.
  const art = [], doorways = [...houses.map((o) => ({ b: o, face: o.front })), ...doors].map(({ b, face }) => {
    const [dx, dy] = SIDES[face], q = px(b), x = dx < 0 ? q.x : dx > 0 ? q.x + q.w : q.x + q.w / 2, y = dy < 0 ? q.y : dy > 0 ? q.y + q.h : q.y + q.h / 2;
    return dx ? { x: x - (dx < 0 ? 32 : 0), y: y - 10, w: 32, h: 20 } : { x: x - 10, y: y - (dy < 0 ? 32 : 0), w: 20, h: 32 };
  });
  const add = (type, x, y, on) => { // on: the ground ids it may stand on
    x = Math.round(x); y = Math.round(y);
    const b = artBox(type, x, y), s = propBox[type].solid, g = s ? 9 : 0, wide = { x: b.x - g, y: b.y - g, w: b.w + 2 * g, h: b.h + 2 * g };
    if (type === "tree-small") b.h += 1; // its trunk reaches half a unit past its art
    if (art.some((q) => hit(q, q.solid && s ? wide : b)) || doorways.some((q) => hit(q, b))) return false;
    if (cellsOf(b).some(([c, r]) => bld[at(c, r)] || !on.includes(ground[at(c, r)]) || !within(SITE, c, r) || r >= RING - 2)) return false;
    if (s && cellsOf({ x: x + s[0], y: y + s[1], w: s[2], h: s[3] }).some(([c, r]) => walk(c, r))) return false;
    b.solid = !!s; art.push(b); put(type, x, y); return true;
  };
  const near_ = (type, x, y, on, reach = 30, tries = 40) => { for (let k = 0; k < tries; k++) if (add(type, x + (k && jit(reach)), y + (k && jit(reach)), on)) return true; return false; };
  // the plaza: everything near its edges but the statue and the pigeons
  const own = rnd; rnd = mulberry32(seed + PLAZA_STREAM);
  const B = px(bolivar), mx = B.x + B.w / 2, my = B.y + B.h / 2, open = [PLAZA];
  put("statue", mx, my - 14, [], 0); art.push(px(base), ...FLAGS.map(([u, v]) => ({ x: B.x + u * 32 - 2, y: B.y + v * 32 - 7, w: 19, h: 14 })));
  for (const u of [1.5, 5.5, 9.5, 17.5, 21.5, 25.5]) for (const v of [1.4, 19.6]) add("lantern", B.x + u * 32, B.y + v * 32, open);
  for (const v of [5.5, 9.5, 14.5]) for (const u of [1.5, 25.5]) add("lantern", B.x + u * 32, B.y + v * 32, open);
  for (const [type, u, v] of [["crafts", 3.4, 2.2], ["crafts", 7.4, 2.2], ["crafts", 20, 2.2], ["crafts", 23.6, 2.2], ["cart", 2.6, 7.4], ["cart", 24.4, 12.4], ["cart", 4.4, 18.4], ["easel", 3, 12.2], ["easel", 24, 7.4], ["easel", 22.5, 18.6],
    ["bench", 7.5, 19.4], ["bench", 11.5, 19.4], ["bench", 15.5, 19.4], ["bench", 19.5, 19.4], ["bench", 11.5, 1.6], ["bench", 15.5, 1.6], ["bin", 9, 19.4], ["bin", 18, 1.6]]) near_(type, B.x + u * 32, B.y + v * 32, open);
  for (let n = 0, k = 0; n < 26 && k < 400; k++) { const a = rnd() * 6.283, d = 70 + rnd() * 170; if (add("pigeons", mx + Math.cos(a) * d * 1.3, my + Math.sin(a) * d, [PLAZA, SIDEWALK])) n++; }
  for (const [u, v] of FLAGS) object(props, "flag", B.x + u * 32, B.y + v * 32, 0, 0, [], { point: true });
  rnd = own;
  // the café square, the well, the olive tree
  const F = px(faroles), paving = [PLAZA, SIDEWALK], onto = (b, list) => { for (const [type, u, v] of list) near_(type, b.x * 32 + u * 32, b.y * 32 + v * 32, open, 16); };
  near_("fountain-stone", F.x + F.w / 2 + 16, F.y + F.h / 2 + 16, open, 4);
  onto(faroles, [["cafe-table", 1.7, 1.7], ["cafe-table", 1.7, 3], ["cafe-table", 1.7, 5.2], ["cafe-table", 3.2, 1.7], ["cafe-table", 5.8, 1.7], ["cafe-table", 7.3, 1.7], ["crafts", 7.9, 5.9], ["crafts", 2.9, 6.1], ["lantern", 8.4, 3.2], ["lantern", 1.5, 6.5]]);
  onto(chorro, [["well", 2.6, 2], ["easel", 7.6, 2.2], ["easel", 1.2, 2.2], ["lantern", 1.4, 3.4], ["lantern", 7.6, 3.5], ["pigeons", 6.4, 3.4]]);
  onto(olivo, [["tree", 4.5, 2.4], ["bench", 2.4, 2.4], ["lantern", 6.5, 2.4], ["pigeons", 7.4, 3.3]]);
  // round the public buildings
  onto(beds[0], [["bell", 1, 6.4], ["bench", 1, 3.6], ["tree-small", 1, 1.6]]);
  onto(beds[1], [["tree", 1.5, 1], ["bench", 3.4, 1.3], ["tree", 5.2, 1], ["lantern", 6.7, 1.2], ["tree", 8, 1]]);
  onto(beds[2], [["tree", 1.2, 1], ["bench", 3, 1.3], ["lantern", 4.5, 1.2], ["bench", 6, 1.3], ["tree", 7.8, 1]]);
  for (const b of beds.slice(3)) onto(b, [["tree", b.w / 2, 1]]);
  // patios and yards
  for (const [i, o] of shuffle([...courts, ...yards]).entries()) {
    const q = px(o), any = (type) => { for (let k = 0; k < 30; k++) if (add(type, q.x + rnd() * q.w, q.y + rnd() * q.h, [LOT])) return true; return false; };
    any(i % 3 === 0 ? "well" : "tree-small");
    if (yards.includes(o)) { any("clothesline"); any(["cat", "hen", "dog", "cat"][i % 4]); }
    for (let k = 2 + int_(3); k; k--) any("geraniums");
    if (i % 3 === 1) any("bench"); else any("bush");
  }
  // flower pots along the façades of the wide streets, on both sides of a door; a bicycle now and then
  for (const o of shuffle([...houses])) {
    const [dx, dy] = SIDES[o.front], q = px(o), len = dx ? q.h : q.w;
    if (!side(o, o.front).every(([c, r]) => broad.has(at(c, r)))) continue;
    const by = (type, t) => { const { w, h } = propBox[type]; return dx ? add(type, dx < 0 ? q.x - w / 2 : q.x + q.w + w / 2, q.y + t, paving) : add(type, q.x + t, dy < 0 ? q.y - h / 2 : q.y + q.h + h / 2, paving); };
    if (rnd() < 0.7) by("geraniums", len / 2 - 21);
    if (rnd() < 0.5) by("geraniums", len / 2 + 21);
    if (rnd() < 0.1) by("bike", len - 12);
  }
  // the hills: what stands where the quarter is now goes, and the lawn round it fills with trees, thicker towards the top edge
  const gone = new Set(woods.filter((o) => o.point && cellsOf(artBox(o.type, o.x, o.y)).some(([c, r]) => within(SITE, c, r) && (ground[at(c, r)] !== before[at(c, r)] || bld[at(c, r)] || cover.has(at(c, r)))) || CLEARED.includes(`${o.x / 32},${o.y / 32}`)));
  for (const o of woods) if (o.point && !gone.has(o)) { const b = artBox(o.type, o.x, o.y); if (cellsOf(b).some(([c, r]) => within({ x: SITE.x - 2, y: 0, w: SITE.w + 4, h: SITE.h }, c, r))) { b.solid = !!propBox[o.type].solid; art.push(b); } }
  const hills = shuffle(cellsIn({ x: SITE.x, y: 1, w: SITE.w, h: RING - 6 }).filter(([c, r]) => free(c, r)));
  for (const [c, r] of hills) if (rnd() < (r < 8 ? 0.8 : 0.3)) add(["pine", "tree", "tree-small", "tree-small", "bush", "rock"][int_(6)], c * 32 + int_(32), r * 32 + int_(32), [TREES]);

  return { gone, houses: houseObjects, shops, props, civic, doors, streets, lanes, squares, signs: 4 };
}
