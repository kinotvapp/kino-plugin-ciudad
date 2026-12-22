// La Candelaria and the Plaza de Bolívar, on the free land above the city: runs after compose() and changes only this site. Own
// random stream. Plan: docs/superpowers/plans/2026-12-22-edificios-y-candelaria.md. Sides are the screen's ("n" = up).
const ASPHALT = 0, SIDEWALK = 1, CROSSWALK = 3, PLAZA = 5, TREES = 6, LOT = 7;

export const SITE = { x: 199, y: 0, w: 103, h: 59 }; // nothing outside it changes
export const QUARTER = [200, 0, 101, 58]; // the neighbourhood's rect
// Columns below are those of seed 7, whose Calle 16 and Calle 12 start here; another seed's move with them.
const CALLE_16 = 214, CALLE_12 = 283, RING = 59; // RING: the first row of the city's top street
// The only street for cars, corner by corner (the top left cell of each 2x2): one course from the city and back, so no junction inside.
const DRIVE = [[214, 60], [214, 20], [251, 20], [251, 12], [267, 12], [267, 33], [283, 33], [283, 60]];
const CARRERAS = { 12: 7, 20: 8, 33: 9 }; // by row
const CROSSINGS = [[214, 28], [214, 41], [221, 20], [231, 20], [245, 20], [258, 12], [267, 16], [267, 25], [275, 33], [283, 45]]; // two cells of crosswalk from here on
// Lanes for people: [width, corner, corner, ...]
const LANES = [
  [1, [207, 10], [207, 24], [204, 24], [204, 27]], [2, [204, 28], [204, 36], [208, 36], [208, 46], [205, 46], [205, 55]],
  [2, [206, 28], [211, 28]], [1, [208, 41], [212, 41]], [1, [205, 51], [212, 51]], [1, [207, 16], [212, 16]],
  [1, [226, 9], [219, 9], [219, 12], [212, 12], [212, 10], [207, 10]],
  [1, [219, 9], [219, 6], [228, 6]],
  [1, [221, 18], [221, 15], [223, 15], [223, 10]],
  [1, [229, 13], [229, 15], [231, 15], [231, 18]],
  [2, [233, 9], [240, 9], [240, 13], [245, 13], [245, 18]],
  [1, [240, 8], [240, 6], [250, 6], [250, 7], [258, 7], [258, 10]],
  [1, [258, 7], [266, 7], [266, 6], [275, 6], [275, 15]],
  [2, [270, 16], [279, 16]], [2, [285, 16], [292, 16]],
  [2, [282, 13], [282, 8], [290, 8], [290, 11], [295, 11], [295, 18]], [1, [296, 19], [296, 26], [287, 26]],
  [1, [292, 18], [292, 21], [287, 21], [287, 30]],
  [1, [278, 18], [278, 25], [270, 25]], [1, [275, 26], [275, 31]],
  [1, [291, 27], [291, 38], [294, 38], [294, 50], [289, 50], [289, 56]], [2, [286, 45], [293, 45]],
  [1, [228, 23], [228, 35]], [1, [242, 23], [242, 35]], [1, [229, 23], [241, 23]], [1, [243, 23], [251, 23]], [1, [217, 30], [227, 30]],
  [2, [217, 36], [220, 36]], [1, [217, 52], [220, 52]],
  [1, [252, 23], [252, 35], [254, 35]], [2, [254, 36], [254, 56]], [1, [248, 36], [253, 36]], [1, [248, 53], [253, 53]],
  [1, [253, 26], [259, 26], [259, 22], [265, 22]],
  [2, [256, 45], [262, 45]], [2, [272, 45], [280, 45]], [1, [267, 41], [267, 36]], [2, [266, 50], [266, 53], [269, 53], [269, 55]],
];
// The squares: the frame is sidewalk, the inside open paving.
const BOLIVAR = { x: 221, y: 36, w: 27, h: 21 }, FAROLES = { x: 263, y: 42, w: 9, h: 8 }, CHORRO = [229.5, 9.5, 3.7], OLIVO = { x: 280, y: 14, w: 5, h: 5 };
const BASE = { x: 233, y: 45, w: 3, h: 3 }; // of the statue
const CIVIC = [
  { use: "church", name: "Catedral Primada", front: "s", parts: [["main", 231, 24, 7, 12, 3], ["tower", 229, 34, 2, 2, 5], ["tower", 238, 34, 2, 2, 5]] },
  { use: "congress", name: "Capitolio Nacional", front: "w", parts: [["main", 249, 37, 5, 16, 3], ["columns", 248, 37, 1, 16, 0]] },
  { use: "city-hall", name: "Alcaldía Mayor", front: "e", balcony: true, parts: [["main", 217, 38, 4, 14, 3]] },
  { use: "museum", name: "Museo de la Colonia", front: "n", parts: [["main", 243, 24, 9, 7, 2]], court: [246, 26, 3, 3] },
  { use: "library", name: "Biblioteca del Virrey", front: "s", parts: [["main", 219, 23, 9, 7, 2]], court: [222, 25, 3, 3] },
];
const YARDS = [[229, 24, 2, 10], [238, 24, 4, 10]]; // of the cathedral
const FLAGS = [[1.5, 3.5], [1.5, 12], [25.3, 3.5], [25.3, 16.8]]; // cells from the plaza's corner
const SHOPS = ["corrientazo", "panaderia", "tienda", "drogueria", "tienda", "panaderia", "taller"]; // the first two are the cafés
const DEEP = 6, NICHES = 34, COURTS = 17, GARDENS = 0.14, TOP = 3, THICK = 6; // GARDENS: the share of lots with a tree behind a wall; TOP: the first row that may be built; THICK: a yard wall's
const SIDES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
const within = (b, c, r) => c >= b.x && c < b.x + b.w && r >= b.y && r < b.y + b.h, courtText = ({ x, y, w, h }) => `${x},${y},${w},${h}`;

export function candelaria({ ground, bld, flipped, props: woods }, seed, { width: W, height: H, calles, mulberry32, object, int, str, placer, artBox, hit, propBox, gidOf }) {
  const rnd = mulberry32(seed + 8000), int_ = (n) => Math.floor(rnd() * n), jit = (n) => (rnd() * 2 - 1) * n;
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const bool = (name, value) => ({ name, type: "bool", value });
  const at = (c, r) => r * W + c, range = (a, n) => Array.from({ length: n }, (_, i) => a + i);
  const cellsIn = ({ x, y, w, h }) => range(y, h).flatMap((r) => range(x, w).map((c) => [c, r]));
  const cellsOf = (b) => { const x = Math.floor(b.x / 32), y = Math.floor(b.y / 32); return cellsIn({ x, y, w: Math.ceil((b.x + b.w) / 32) - x, h: Math.ceil((b.y + b.h) / 32) - y }); };
  const px = (b) => ({ x: b.x * 32, y: b.y * 32, w: b.w * 32, h: b.h * 32 });
  const [west, east] = [CALLE_16, CALLE_12].map((x) => calles.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)));
  const X = (c) => c + (c < 256 ? west - CALLE_16 : c > 274 ? east - CALLE_12 : 0), moved = (b) => ({ ...b, x: X(b.x) });
  const before = ground.slice(), free = (c, r) => c > SITE.x && c < SITE.x + SITE.w - 1 && r > 0 && r < RING - 2 && ground[at(c, r)] === TREES && !bld[at(c, r)];
  const walk = (c, r) => ground[at(c, r)] === SIDEWALK && !bld[at(c, r)];
  const near = (c, r, test) => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => test(c + dc, r + dr)));
  const cover = new Map(), props = [], { rect, put } = placer(rnd, props);

  // The drive. Its first and last stretch run through the city's top street, whose Ts become 4-ways: no left turns, so no apron opposite.
  const drive = DRIVE.map(([c, r]) => [X(c), r]), road = new Set(), streets = [];
  for (let i = 1; i < drive.length; i++) {
    const [[a, b], [c, d]] = [drive[i - 1], drive[i]], s = { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a) + 2, h: Math.abs(d - b) + 2 };
    if (s.y + s.h > RING) s.h = RING + 2 - s.y;
    streets.push({ ...s, carrera: b === d ? CARRERAS[b] : undefined });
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

  // squares, then lanes up to them
  const squares = [], square = (name, short, cells) => {
    const mine = new Set(cells.map(([c, r]) => at(c, r))), frame = new Set(cells.filter(([c, r]) => near(c, r, (i, j) => !mine.has(at(i, j)))).map(([c, r]) => at(c, r)));
    for (const i of mine) { ground[i] = frame.has(i) ? SIDEWALK : PLAZA; cover.set(i, "cobble"); }
    squares.push({ name, short, cells: [...frame] });
  };
  const bolivar = moved(BOLIVAR), base = moved(BASE), faroles = moved(FAROLES), olivo = moved(OLIVO), [ox, oy, or] = [X(CHORRO[0]), CHORRO[1], CHORRO[2]];
  square("Plaza de Bolívar", "PZ BOLIVAR", cellsIn(bolivar));
  square("Plazoleta de los Faroles", "LOS FAROLES", cellsIn(faroles));
  square("Plazuela del Olivo", "DEL OLIVO", cellsIn(olivo));
  square("Plazuela del Chorro", "EL CHORRO", cellsIn({ x: Math.floor(ox) - 4, y: Math.floor(oy) - 4, w: 9, h: 9 }).filter(([c, r]) => Math.hypot(c + 0.5 - ox, r + 0.5 - oy) < or));
  // slab: the plaza's frame, a ring round the statue and the four ways to it
  for (const [c, r] of cellsIn(bolivar)) {
    const dx = Math.abs(c - base.x - 1), dy = Math.abs(r - base.y - 1);
    if (ground[at(c, r)] === SIDEWALK || dx === 0 || dy === 0 || Math.max(dx, dy) === 2) cover.set(at(c, r), "slab");
  }
  const lanes = new Set(), narrow = new Set();
  for (const [w, ...pts] of LANES) for (let i = 1; i < pts.length; i++) {
    const [[a, b], [c, d]] = [pts[i - 1], pts[i]].map(([x, y]) => [X(x), y]);
    for (const [x, y] of cellsIn({ x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a) + w, h: Math.abs(d - b) + w })) if (free(x, y)) {
      ground[at(x, y)] = SIDEWALK; cover.set(at(x, y), "cobble"); lanes.add(at(x, y)); if (w === 1) narrow.add(at(x, y));
    }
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
  const yard = new Set();
  for (const [c, y, w, h] of YARDS) for (const [i, j] of cellsIn({ x: X(c), y, w, h })) { ground[at(i, j)] = LOT; yard.add(at(i, j)); }

  // Houses stand up to DEEP cells from a lane, a sidewalk or a square; beyond are the woods.
  const depth = new Map(), todo = [];
  for (const [c, r] of cellsIn(SITE)) if (walk(c, r) && r < RING - 1) { depth.set(at(c, r), 0); todo.push([c, r]); }
  for (const [c, r] of todo) for (const [dx, dy] of Object.values(SIDES)) {
    const i = at(c + dx, r + dy);
    if (free(c + dx, r + dy) && !depth.has(i) && depth.get(at(c, r)) < DEEP) { depth.set(i, depth.get(at(c, r)) + 1); todo.push([c + dx, r + dy]); }
  }
  const room = (c, r) => r >= TOP && free(c, r) && depth.has(at(c, r)), roomy = (b) => cellsIn(b).every(([c, r]) => room(c, r));
  const side = (b, f) => (SIDES[f][0] ? range(b.y, b.h).map((r) => [f === "w" ? b.x - 1 : b.x + b.w, r]) : range(b.x, b.w).map((c) => [c, f === "n" ? b.y - 1 : b.y + b.h]));
  const fronted = (b, f) => side(b, f).every(([c, r]) => walk(c, r));
  // little recesses in the rows of houses, for a lantern: people keep to the lane beside them
  const niches = [];
  for (const [c, r] of shuffle(cellsIn(SITE))) {
    if (niches.length === NICHES) break;
    if (!room(c, r) || !Object.values(SIDES).some(([dx, dy]) => walk(c + dx, r + dy) && !walk(c + dx + dy, r + dy + dx)) && !Object.values(SIDES).some(([dx, dy]) => walk(c + dx, r + dy))) continue;
    if (niches.some(([x, y]) => Math.hypot(c - x, r - y) < 7.5)) continue;
    niches.push([c, r]); ground[at(c, r)] = LOT; cover.set(at(c, r), "cobble");
  }
  const houses = [], build = (b, front) => { houses.push(Object.assign(b, { front })); for (const [c, r] of cellsIn(b)) { bld[at(c, r)] = 1; ground[at(c, r)] = SIDEWALK; } };
  // big houses round a patio first: they need the room
  let grand = 0;
  for (const [c, r] of shuffle(cellsIn(SITE))) {
    if (grand === COURTS) break;
    for (const [w, h] of shuffle([[6, 6], [7, 6], [7, 7], [8, 6], [8, 7], [6, 7]])) {
      const b = { x: c, y: r, w, h }, front = ["s", "n", "e", "w"].find((f) => roomy(b) && fronted(b, f));
      if (!front || houses.some((o) => Math.hypot(o.x - c, o.y - r) < 11)) continue;
      build(b, front); grand++;
      b.court = { x: c + 2, y: r + 2, w: Math.min(4, w - 4), h: h - 4 };
      break;
    }
  }
  // then rows, wall to wall: along the lanes left-right, then along the others
  for (const f of ["s", "n", "e", "w"]) for (const least of [3, 2]) {
    const [dx, dy] = SIDES[f], lines = cellsIn(SITE).sort((a, b) => (dx ? a[0] - b[0] || a[1] - b[1] : a[1] - b[1] || a[0] - b[0]));
    for (const [c, r] of lines) {
      if (!room(c, r) || !walk(c + dx, r + dy)) continue;
      const cell = (k, d) => (dx ? [c - dx * d, r + k] : [c + k, r - dy * d]);
      let run = 0; while (run < 12 && room(...cell(run, 0)) && walk(cell(run, 0)[0] + dx, cell(run, 0)[1] + dy)) run++;
      let deep = 0; const wide = [4, 4, 5, 5, 6].filter((n) => n <= run && run - n !== 1 && run - n !== 2), len = run >= 3 && wide.length ? wide[int_(wide.length)] : Math.min(run, 5);
      if (len < least) continue;
      while (deep < 9 && range(0, len).every((k) => room(...cell(k, deep)))) deep++;
      if (deep < 2) continue;
      // back to back with the row on the next lane, or a yard behind
      const d = deep <= 5 ? deep : Math.min(deep - 3, 3 + int_(3)), [x0, y0] = cell(0, 0), [x1, y1] = cell(len - 1, d - 1);
      if (Math.min(len, d) < least) continue;
      const b = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 };
      if (rnd() < GARDENS) for (const [i, j] of cellsIn(b)) { ground[at(i, j)] = LOT; yard.add(at(i, j)); } else build(b, f);
    }
  }
  // a gap one cell wide goes to a neighbour
  for (const o of shuffle([...houses])) if (!o.court) for (const f of shuffle(["n", "s", "w", "e"])) {
    const [dx, dy] = SIDES[f], strip = side(o, f);
    if ((dx ? o.w : o.h) > 5 || !strip.every(([c, r]) => room(c, r)) || strip.some(([c, r]) => room(c + dx, r + dy))) continue;
    if (dx < 0) o.x--; if (dy < 0) o.y--;
    if (dx) o.w++; else o.h++;
    for (const [c, r] of strip) { bld[at(c, r)] = 1; ground[at(c, r)] = SIDEWALK; }
  }
  // what is left close behind the houses is their yards, closed by white walls; the rest stays woods
  const behind = cellsIn(SITE).filter(([c, r]) => room(c, r) && Object.values(SIDES).some(([dx, dy]) => [1, 2, 3].some((k) => bld[at(c + dx * k, r + dy * k)])));
  for (const [c, r] of behind) { ground[at(c, r)] = LOT; yard.add(at(c, r)); }
  const walls = [];
  for (const [f, [dx, dy]] of Object.entries(SIDES)) for (const [c, r] of cellsIn(SITE).sort((a, b) => (dx ? a[0] - b[0] || a[1] - b[1] : a[1] - b[1] || a[0] - b[0]))) {
    if (!yard.has(at(c, r)) || yard.has(at(c + dx, r + dy)) || bld[at(c + dx, r + dy)]) continue;
    const w = { x: c * 32 + (dx > 0 ? 32 - THICK : 0), y: r * 32 + (dy > 0 ? 32 - THICK : 0), w: dx ? THICK : 32, h: dx ? 32 : THICK }, last = walls.at(-1);
    if (last?.f === f && (dx ? last.x === w.x && last.y + last.h === w.y : last.y === w.y && last.x + last.w === w.x)) { if (dx) last.h += 32; else last.w += 32; } else walls.push({ ...w, f });
  }
  // corners: the walls left-right have them
  for (const w of walls) if (SIDES[w.f][0]) for (const q of walls) if (!SIDES[q.f][0] && hit(w, q)) {
    if (q.y <= w.y) { w.h -= q.y + THICK - w.y; w.y = q.y + THICK; } else w.h = q.y - w.y;
  }
  for (const w of walls) rect("wall", w, [str("style", "colonial"), bool("flowers", rnd() < 0.6)]);

  // looks: one floor beside a lane one cell wide, where a taller wall would hide people
  const beside = (b, test) => Object.keys(SIDES).some((f) => side(b, f).some(([c, r]) => test(c, r)));
  for (const [i, o] of houses.entries()) {
    const tight = beside(o, (c, r) => narrow.has(at(c, r)));
    o.floors = tight || rnd() < 0.12 ? 1 : 2; o.color = int_(8);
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
  // most yards are green, in rects of a few cells
  const bare = new Set(yard);
  for (const i of yard) {
    if (!bare.has(i)) continue;
    let w = 1, h = 1;
    while (w < 4 && bare.has(i + w)) w++;
    while (h < 4 && range(i + h * W, w).every((j) => bare.has(j))) h++;
    for (const [c, r] of cellsIn({ x: i % W, y: Math.floor(i / W), w, h })) bare.delete(at(c, r));
    if (rnd() < 0.8) rect("patio", px({ x: i % W, y: Math.floor(i / W), w, h }), [str("surface", "grass")]);
  }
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

  // Things: art clear of each other, walls, houses and the streets; solid parts never where people walk but on the squares.
  const art = [...walls], doorways = [...houses.map((o) => ({ b: o, face: o.front })), ...doors].map(({ b, face }) => {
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
  const B = px(bolivar), mx = B.x + B.w / 2, my = B.y + B.h / 2, open = [PLAZA];
  put("statue", mx, my - 14, [], 0); art.push(px(base), ...FLAGS.map(([u, v]) => ({ x: B.x + u * 32 - 2, y: B.y + v * 32 - 7, w: 19, h: 14 })));
  for (const u of [1.5, 5.5, 9.5, 17.5, 21.5, 25.5]) for (const v of [1.4, 19.6]) add("lantern", B.x + u * 32, B.y + v * 32, open);
  for (const v of [5.5, 9.5, 14.5]) for (const u of [1.5, 25.5]) add("lantern", B.x + u * 32, B.y + v * 32, open);
  for (const [type, u, v] of [["crafts", 3.4, 2.2], ["crafts", 7.4, 2.2], ["crafts", 20, 2.2], ["crafts", 23.6, 2.2], ["cart", 2.6, 7.4], ["cart", 24.4, 12.4], ["cart", 4.4, 18.4], ["easel", 3, 12.2], ["easel", 24, 7.4], ["easel", 22.5, 18.6],
    ["bench", 7.5, 19.4], ["bench", 11.5, 19.4], ["bench", 15.5, 19.4], ["bench", 19.5, 19.4], ["bench", 11.5, 1.6], ["bench", 15.5, 1.6], ["bin", 9, 19.4], ["bin", 18, 1.6]]) near_(type, B.x + u * 32, B.y + v * 32, open);
  for (let n = 0, k = 0; n < 26 && k < 400; k++) { const a = rnd() * 6.283, d = 70 + rnd() * 170; if (add("pigeons", mx + Math.cos(a) * d * 1.3, my + Math.sin(a) * d, [PLAZA, SIDEWALK])) n++; }
  for (const [u, v] of FLAGS) object(props, "flag", B.x + u * 32, B.y + v * 32, 0, 0, [], { point: true });
  // the café square, the well where the lanes meet, the olive tree
  const F = px(faroles), paving = [PLAZA, SIDEWALK];
  near_("fountain-stone", F.x + F.w / 2, F.y + F.h / 2, open, 4);
  for (const [type, u, v] of [["cafe-table", 1.7, 1.7], ["cafe-table", 1.7, 3], ["cafe-table", 1.7, 5], ["cafe-table", 1.7, 6.3], ["cafe-table", 7.3, 1.7], ["cafe-table", 7.3, 3], ["crafts", 7.2, 5.3], ["crafts", 4.5, 6.4], ["lantern", 3.2, 1.6], ["lantern", 5.8, 1.6], ["lantern", 7.6, 6.6], ["lantern", 2.8, 6.6]]) near_(type, F.x + u * 32, F.y + v * 32, open, 16);
  near_("well", ox * 32, oy * 32 - 4, open, 4);
  for (const [dx, dy] of [[-54, -30], [52, 34]]) near_("easel", ox * 32 + dx, oy * 32 + dy, open, 18);
  for (const [dx, dy] of [[-40, 40], [44, -40]]) near_("lantern", ox * 32 + dx, oy * 32 + dy, open, 18);
  near_("pigeons", ox * 32 - 20, oy * 32 + 50, paving, 30);
  const O = px(olivo);
  near_("tree", O.x + 80, O.y + 66, paving, 6);
  for (const [type, u, v] of [["bench", 1.6, 3.6], ["lantern", 3.7, 3.6], ["pigeons", 3.6, 1.5]]) near_(type, O.x + u * 32, O.y + v * 32, open, 14);
  near_("bell", X(240) * 32, 31.5 * 32, [LOT], 20);
  // the recesses: a lantern each, some with flowers under it
  for (const [c, r] of niches) { add("lantern", c * 32 + 16, r * 32 + 14, [LOT]); }
  // patios and yards
  for (const [i, o] of shuffle([...courts]).entries()) {
    const q = px(o), any = (type) => { for (let k = 0; k < 30; k++) if (add(type, q.x + rnd() * q.w, q.y + rnd() * q.h, [LOT])) return true; return false; };
    any(i % 3 === 0 ? "well" : "tree-small");
    for (let k = 2 + int_(3); k; k--) any("geraniums");
    if (i % 3 === 1) any("bench"); else any("bush");
  }
  const plots = shuffle([...yard]);
  const sow = (type, n, list, on, apart = 0) => { const mine = []; for (const i of list) { if (mine.length >= n) break; const c = i % W, r = Math.floor(i / W); if (mine.some(([x, y]) => Math.hypot(c - x, r - y) < apart)) continue; for (let k = 0; k < 8; k++) if (add(type, c * 32 + rnd() * 32, r * 32 + rnd() * 32, on)) { mine.push([c, r]); break; } } };
  for (const [type, n, apart] of [["tree", 14, 5], ["tree-small", 40, 2], ["clothesline", 10, 6], ["well", 3, 14], ["table", 6, 8], ["geraniums", 30, 2], ["bush", 40, 1], ["dog", 5, 9], ["cat", 7, 9], ["hen", 5, 9]]) sow(type, n, plots, [LOT], apart);
  // flower pots along the façades, on both sides of a door or at a corner; a bicycle now and then
  for (const o of shuffle([...houses])) {
    const [dx, dy] = SIDES[o.front], q = px(o), len = dx ? q.h : q.w;
    const by = (type, t) => { const { w, h } = propBox[type]; return dx ? add(type, dx < 0 ? q.x - w / 2 : q.x + q.w + w / 2, q.y + t, paving) : add(type, q.x + t, dy < 0 ? q.y - h / 2 : q.y + q.h + h / 2, paving); };
    if (rnd() < 0.45) by("geraniums", len / 2 - 21);
    if (rnd() < 0.3) by("geraniums", len / 2 + 21);
    if (rnd() < 0.1) by("bike", len - 12);
  }
  // the hills: what stands where the quarter is now goes, and the lawn round it fills with trees, thicker towards the top edge
  const gone = new Set(woods.filter((o) => o.point && cellsOf(artBox(o.type, o.x, o.y)).some(([c, r]) => within(SITE, c, r) && (ground[at(c, r)] !== before[at(c, r)] || bld[at(c, r)] || cover.has(at(c, r))))));
  for (const o of woods) if (o.point && !gone.has(o)) { const b = artBox(o.type, o.x, o.y); if (cellsOf(b).some(([c, r]) => within({ x: SITE.x - 2, y: 0, w: SITE.w + 4, h: SITE.h }, c, r))) { b.solid = !!propBox[o.type].solid; art.push(b); } }
  const hills = shuffle(cellsIn({ x: SITE.x, y: 1, w: SITE.w, h: RING - 6 }).filter(([c, r]) => free(c, r)));
  for (const [c, r] of hills) if (rnd() < (r < 8 ? 0.8 : 0.3)) add(["pine", "tree", "tree-small", "tree-small", "bush", "rock"][int_(6)], c * 32 + rnd() * 32, r * 32 + rnd() * 32, [TREES]);

  return { gone, houses: houseObjects, shops, props, civic, doors, streets, lanes, squares, signs: 2 };
}
