// Fontibón, on the free land above Carrera 30, between Calle 20 and Avenida El Dorado: one street for cars (Carrera 23), streets for people,
// the plaza, warehouses, a hotel, shops and rows of houses. Runs over the finished map and changes only this site and the cells where
// Carrera 23 meets the three streets that were there. Own random stream. Sides are the screen's ("n" = up).
// Plan: docs/superpowers/plans/2026-12-22-fontibon-y-aeropuerto.md
import { cellsOf, indexed, loaded, obstacles } from "./stalls.mjs";
import { headsOf, signArt } from "./street-names.mjs";

const ASPHALT = 0, SIDEWALK = 1, CROSSWALK = 3, PLAZA = 5, TREES = 6, LOT = 7, APRON = 0x80000000;
export const NAME = "Fontibón", SITE = { x: 129, y: 166, w: 101, h: 54 }; // cells
const ROAD = { y: 191, number: 23 }, NORTH = 189, SOUTH = 195; // Carrera 23's first row, and the first rows of its pavement and of the houses below it
const LANES = [150, 171, 192], WIDE = 3; // the streets for people that go down, by their first column
const [TOP, MIDDLE, ACROSS, FRONT] = [166, 178, 207, 218]; // the first rows of those that go across
const PLAZA_AT = { x: 153, y: 169, w: 18, h: 20 };
// Who is seen where is told by the corner of each 8 x 8 sector: the rects leave out the row and the columns with corners of sectors people were
// already seen in, so that nobody's neighbourhood changes.
const HELD = [208, 224], HELD_ROW = 216, HOSPITAL = [195, 171]; // HOSPITAL: from this column on, only from this row down: Chapinero's hospital lies above
// What stands on the people's streets' cells: rows of houses, wall to wall. [first row, depth, front, floors to draw from]. Seen from
// below a house leans over the street behind it, so those south of a street are low.
const ROWS = [[SOUTH, 4, "n", [1, 2, 2]], [ACROSS - 4, 4, "s", [2, 2, 3]], [ACROSS + WIDE, 3, "n", [1, 1, 2]], [FRONT - 3, 3, "s", [2, 3, 3]]];
const YARDS = [[SOUTH + 4, 4], [ACROSS + WIDE + 3, 2]]; // [first row, rows] between two of them
// in place of a house, by row and block: apartments, and the corner shops
const FLATS = { "1,0": 1, "1,3": 1, "3,1": 1, "3,2": 1, "3,4": 0 }, CORNERS = { "0,1": ["tienda", 0], "1,2": ["panaderia", 0], "0,3": ["tienda", -1] };
const FLAT_FLOORS = 4, SIDES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
const SELLS = { "ice-cream": 0, arepas: 1, coffee: 4, empanadas: 5 }; // as in tools/stalls.mjs

export function fontibon(seed, tmj, tiles, { roads }, { mulberry32, object, int, str, placer, artBox, hit, propBox, gidOf }) {
  const map = loaded(tmj, tiles), { cols: W, rows: H, objects } = map, rnd = mulberry32(seed + 17000), int_ = (n) => Math.floor(rnd() * n), pick = (list) => list[int_(list.length)];
  const raw = tmj.layers.find((l) => l.name === "ground").data, now = new Map(), built = new Map(), at = (c, r) => r * W + c; // the new cells, as the layers have them
  const id = (c, r) => ((now.get(at(c, r)) ?? raw[at(c, r)]) & 0xffff) - 1, floors = (c, r) => built.get(at(c, r)) ?? (map.tileAt("buildings", c, r) ? 1 : 0);
  const range = (a, n) => Array.from({ length: n }, (_, i) => a + i), cells = ({ x, y, w, h }) => range(y, h).flatMap((r) => range(x, w).map((c) => [c, r])), px = (b) => ({ x: b.x * 32, y: b.y * 32, w: b.w * 32, h: b.h * 32 });
  const set = (c, r, v, flip = 0) => now.set(at(c, r), v + 1 + flip), fill = (b, v) => { for (const [c, r] of cells(b)) set(c, r, v); };
  const walk = (c, r) => id(c, r) === SIDEWALK && !floors(c, r);
  const out = { houses: [], doors: [], shops: [], civic: [], streets: [], barrios: [], things: [] }, { rect, put } = placer(rnd, out.things);

  // Carrera 23: a T with Calle 20, over Calle 16 without left turns, a T with El Dorado, whose median opens
  const calle20 = roads.down.find((s) => s.x > 100 && s.x < 140).x, calle16 = roads.down[0].x, dorado = roads.dorado, y = ROAD.y, end = dorado + 3;
  const road = { x: calle20 + 2, y, w: dorado - calle20 - 2, h: 2 };
  for (const r of [NORTH, NORTH + 1, y + 2, y + 3]) for (let c = calle20 + 2; c < dorado; c++) if (c !== calle16 && c !== calle16 + 1) set(c, r, SIDEWALK);
  fill(road, ASPHALT);
  const over = LANES.map((x) => x + 1); // crosswalks without lights, where the people's streets go on
  for (const c of [calle20 + 2, calle16 - 2, calle16 + 2, dorado - 2, ...over]) fill({ x: c, y, w: 2, h: 2 }, CROSSWALK);
  for (const [x, w] of [[calle20, 2], [calle16, 2], [dorado, 3]]) for (const r of [y - 2, y + 2]) fill({ x, y: r, w, h: 2 }, CROSSWALK);
  fill({ x: dorado, y, w: 3, h: 2 }, ASPHALT);
  for (const [c, dir] of [[calle20 - 1, -1], [end, 1]]) for (let r = y - 2; r <= y + 3; r++) { if (r > y - 2 && r < y + 3) set(c, r, ASPHALT, APRON); if (id(c + dir, r) === TREES) set(c + dir, r, SIDEWALK); }

  // streets for people, each a straight strip with one name, and the plaza
  const west = calle20 + 3, mid = calle16 - 1, east = calle16 + 3, last = dorado - 2, lanes = []; // the pavements beside the calles: west - 1, mid, east - 1, last
  const lane = (name, x, y, w, h, along = 0) => { const b = { name, x, y, w, h, along }; lanes.push(b); fill(b, SIDEWALK); };
  for (const [i, name] of ["Calle de los Viajeros", "Calle de la Estación", "Calle de las Maletas"].entries()) { lane(name, LANES[i], TOP, WIDE, NORTH - TOP); lane(name, LANES[i], SOUTH, WIDE, SITE.y + SITE.h - SOUTH, SOUTH - TOP); }
  const lower = [["Calle de los Trigales", TOP, west, LANES[2] + WIDE], ["Calle de la Carrilera", MIDDLE, LANES[1], mid], ["Calle de los Talleres", ACROSS, west, mid], ["Calle de los Guayacanes", FRONT, west, mid, 1],
    ["Calle del Equipaje", MIDDLE, east, last], ["Calle de los Hangares", ACROSS, east, last], ["Calle de las Palmas", FRONT, east, last, 1]];
  for (const [name, r, a, b, h = WIDE] of lower) lane(name, a, r, b - a, h);
  for (let c = LANES[2] + WIDE; !walk(c, TOP); c++) set(c, TOP, SIDEWALK); // on to the hospital's pavement
  // from the front rows' pavement to Carrera 30's, where no lamp stands between
  const lamps = objects.filter((o) => o.type === "lamp").map((o) => artBox(o.type, o.x, o.y));
  for (let c = west; c < last; c += 6) if ((c < mid || c >= east) && !lamps.some((q) => hit(q, px({ x: c, y: FRONT + 1, w: 1, h: 1 })))) set(c, FRONT + 1, SIDEWALK);
  const frame = [[PLAZA_AT.x, PLAZA_AT.y, PLAZA_AT.w, 1], [PLAZA_AT.x, PLAZA_AT.y + PLAZA_AT.h - 1, PLAZA_AT.w, 1], [PLAZA_AT.x, PLAZA_AT.y + 1, 1, PLAZA_AT.h - 2], [PLAZA_AT.x + PLAZA_AT.w - 1, PLAZA_AT.y + 1, 1, PLAZA_AT.h - 2]].map(([x, y, w, h]) => ({ x, y, w, h }));
  fill(PLAZA_AT, PLAZA); for (const b of frame) fill(b, SIDEWALK);

  // slabs, but for a thread of the plain pavement round them: a street for people looks like one
  for (const b of lanes.filter((q) => q.h > 1)) rect("cover", px(b), [str("surface", "slab")]);

  // Buildings
  const claim = (b, n, style) => { for (const [c, r] of cells(b)) { if (id(c, r) !== TREES || floors(c, r)) throw new Error(`fontibon(${seed}): ${c},${r} is not free`); set(c, r, SIDEWALK); built.set(at(c, r), gidOf(n, style)); } };
  const outside = (b, f) => { const [dx, dy] = SIDES[f]; return dx ? range(b.y, b.h).map((r) => [dx < 0 ? b.x - 1 : b.x + b.w, r]) : range(b.x, b.w).map((c) => [c, dy < 0 ? b.y - 1 : b.y + b.h]); };
  const taken = new Set(objects.flatMap((o) => (o.properties.plate ? [o.properties.plate] : [])));
  const crossings = [{ n: 20, x: calle20, w: 2 }, { n: 16, x: calle16, w: 2 }, { n: 15, x: dorado, w: 3 }];
  // as tools/street-names.mjs counts them: on Carrera 23 from the lower of the two corners beside the door, on the others from their start
  const plateOf = (b, [c, r]) => { // a yard may lie between the door and a street for people
    const own = [r, r - 1].flatMap((k) => lanes.filter((s) => c >= s.x && c < s.x + s.w && k >= s.y && k < s.y + s.h && s.w > s.h))[0], s = own ?? { ...road, name: `Carrera ${ROAD.number}` }, even = b.y + b.h / 2 > s.y + s.h / 2, x = b.x + b.w / 2;
    const near = [crossings.filter((q) => q.x < x).at(-1), crossings.find((q) => q.x > x)].reduce((p, q) => (q.n < p.n ? q : p)), metres = 3 * (own ? x - s.x : near.x > x ? near.x - x : x - near.x - near.w);
    let n = Math.round(metres); if ((n % 2 === 0) !== even) n += metres < n && n > 0 ? -1 : 1;
    const text = () => (own ? `${s.name} # ${n}` : `${s.name} # ${near.n}-${String(n).padStart(2, "0")}`);
    while (taken.has(text())) n += 2;
    taken.add(text()); return text();
  };
  const doorsteps = [], corner = (c) => HELD.includes(c); // no house starts there and no door opens
  const step = (b, front) => { const c = b.x + (b.w >> 1), cell = [corner(c) ? c - 1 : c, front === "n" ? b.y - 1 : b.y + b.h]; doorsteps.push(cell); return cell; };
  const door = (b, front, more) => { const cell = step(b, front); object(out.doors, "door", cell[0] * 32 + 16, cell[1] * 32 + 16, 0, 0, [str("plate", plateOf(b, cell)), int("x0", b.x * 32), int("y0", b.y * 32), int("w", b.w * 32), int("h", b.h * 32), str("face", front), ...more], { point: true }); };
  const later = []; // the shops' open sides are known when all is built
  const block = (b, front, n, shop) => { claim(b, n, shop ? 1 : pick([0, 2, 3])); door(b, front, shop ? [str("shop", shop)] : []); if (shop) later.push([b, n, shop]); };
  const house = (b, front, n, color) => {
    claim(b, n, color % 4); const cell = step(b, front), flat = rnd() < 0.45, o = [int("floors", n), int("color", color), str("roof", flat ? "flat" : "gable"), int("tiles", int_(3)), str("ridge", "x"), str("front", front), { name: "garage", type: "bool", value: false }];
    object(out.houses, "house", b.x * 32, b.y * 32, b.w * 32, b.h * 32, [...o, str("plate", plateOf(b, cell))]);
    const q = px(b), z = [int("z", n * 32)], wall = front === "n" ? q.y : q.y + q.h, dy = front === "n" ? -1 : 1;
    if (flat && rnd() < 0.75) put("tank", q.x + 14 + int_(q.w / 2 - 28), q.y + 18 + int_(q.h - 36), z);
    if (flat && rnd() < 0.6) put("dish", q.x + q.w / 2 + 10 + int_(q.w / 2 - 20), q.y + 14 + int_(q.h - 28), z);
    if (rnd() < 0.3) put("bike", q.x + 10, wall + dy * 10); else if (rnd() < 0.6) for (const x of [q.x + 9, q.x + q.w - 9].slice(0, 1 + int_(2))) put("pot", x, wall + dy * 8);
  };
  const civic = (type, name, b, n, more = []) => { claim(b, n, 2); object(out.civic, type, b.x * 32, b.y * 32, b.w * 32, b.h * 32, [str("part", "main"), int("floors", n), str("front", b.front), ...more], { name }); door(b, b.front, [str("use", type), str("name", name)]); };
  const edge = SITE.x + SITE.w - 1 - (232 - dorado), blocks = [[west, LANES[0]], [LANES[0] + WIDE, LANES[1]], [LANES[1] + WIDE, LANES[2]], [LANES[2] + WIDE, mid - 1], [east, edge]]; // edge: El Dorado's lamps stand there
  // widths of 5 or 6 for a row, the last what is left
  const widths = (a, b) => { for (let k = 0; ; k++) { const list = []; let left = b - a; while (left > 7) { const w = k < 40 ? 5 + int_(2) : 4 + int_(3); if (left - w > 2) { list.push(w); left -= w; } } list.push(left); let c = a; if (list.every((w) => { const ok = !corner(c) && !corner(c + (w >> 1)); c += w; return ok; })) return list; } };
  let color = int_(8);
  for (const [i, [r, deep, front, heights]] of ROWS.entries()) for (const [j, [a, b]] of blocks.entries()) {
    const list = widths(a, b), flats = FLATS[`${i},${j}`], [shop, place] = CORNERS[`${i},${j}`] ?? [];
    let c = a;
    for (const [k, w] of list.entries()) {
      const q = { x: c, y: r, w, h: deep };
      c += w; color = (color + 1 + int_(6)) % 8;
      if (k === flats) block(q, front, FLAT_FLOORS); else if (shop && k === (place + list.length) % list.length) block(q, front, 2, shop); else house(q, front, pick(heights), color);
    }
  }
  // the yards behind: one a house or so, a wall between, shut at both ends
  for (const [r, h] of YARDS) for (const [a, b] of blocks) {
    const walls = [px({ x: a, y: r, w: 0, h }), px({ x: b, y: r, w: 0, h })];
    fill({ x: a, y: r, w: b - a, h }, LOT);
    for (let c = a; c < b;) { const w = b - c < 8 ? b - c : 4 + int_(2); rect("patio", px({ x: c, y: r, w, h }), [str("surface", pick(["grass", "grass", "earth", "tile"]))]); if (c > a) walls.push(px({ x: c, y: r, w: 0, h })); c += w; }
    for (const q of walls) rect("wall", { x: q.x - (q.x === b * 32 ? 4 : q.x === a * 32 ? 0 : 2), y: q.y, w: 4, h: q.h }, []);
  }
  // above Carrera 23, from left to right
  const bodega = (name, x, y, w, h, front) => { civic("warehouse", name, { x, y, w, h, front }, 2, [str("ridge", w > h ? "x" : "y")]); const yard = { x, y: front === "s" ? y + h : y - 1, w, h: front === "s" ? NORTH - y - h : y - TOP - WIDE }; if (front === "n") yard.y -= yard.h - 1; fill(yard, SIDEWALK); rect("cover", px(yard), [str("surface", "cement")]); };
  bodega("Depósito El Trigal", west, 172, 9, 14, "s"); bodega("Depósito La Carrilera", west + 10, 172, 9, 14, "s");
  const shops = LANES[1] + WIDE; bodega("Depósito El Riel", shops, 170, 8, 7, "n"); bodega("Depósito La Sabana", shops + 10, 170, 8, 7, "n");
  const hotel = LANES[2] + WIDE; civic("hotel", "Hotel Fontibón", { x: hotel, y: 182, w: 8, h: 7, front: "s" }, 4);
  for (const [x, w, n, shop] of [[shops, 6, 2, "corrientazo"], [shops + 6, 6, 3, "panaderia"], [shops + 12, 6, 2, "drogueria"], [hotel + 9, mid - 1 - hotel - 9, 3, "corrientazo"], [east, 5, 3, "tienda"], [east + 5, edge - east - 5, 3, "corrientazo"]]) block({ x, y: 184, w, h: 5 }, "s", n, shop);
  for (const [x, w] of [[hotel + 1, 7], [hotel + 9, mid - 1 - hotel - 9], [east, edge - east]]) block({ x, y: 172, w, h: 6 }, "s", w > 9 ? 5 : FLAT_FLOORS);
  for (const [b, n, shop] of later) object(out.shops, shop, b.x * 32, b.y * 32, b.w * 32, b.h * 32, [str("faces", [..."nsew"].filter((f) => outside(b, f).every(([c, r]) => walk(c, r))).join("")), int("floors", n)]);

  // names: the map's `streets` and the neighbourhood's rects
  const street = (type, name, short, b, more = []) => object(out.streets, type, b.x * 32, b.y * 32, b.w * 32, b.h * 32, [...more, str("short", short)], { name }), plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  street("carrera", `Carrera ${ROAD.number}`, `KR ${ROAD.number}`, road, [int("number", ROAD.number)]);
  for (const b of lanes) street("callejon", b.name, plain(b.name.replace(/^\S+ /, "")), b);
  for (const b of frame) street("callejon", `Plaza de ${NAME}`, "DE FONTIBON", b);
  const spans = [[west, HOSPITAL[0], TOP], ...[[HOSPITAL[0], HELD[0]], [HELD[0] + 1, mid], [east, HELD[1]], [HELD[1] + 1, last]].map((s) => [...s, HOSPITAL[1]])];
  for (const [x0, x1, top] of spans) for (const [y0, y1] of [[top, HELD_ROW], [HELD_ROW + 1, SITE.y + SITE.h]]) object(out.barrios, "barrio", x0 * 32, y0 * 32, (x1 - x0) * 32, (y1 - y0) * 32, [int("estrato", 3), { name: "afueras", type: "bool", value: true }], { name: NAME });

  // What grew or stood where it is something else now. The plants go; so do the lamps and parked cars that Carrera 23's junctions leave no room for.
  const gone = new Set(), box = (o) => artBox(o.type, o.x, o.y), changed = (b) => cellsOf(b).some(([c, r]) => now.has(at(c, r)));
  const laneRoad = (c, r) => (id(c, r) === ASPHALT || id(c, r) === CROSSWALK) && !((now.get(at(c, r)) ?? raw[at(c, r)]) & APRON) && !floors(c, r);
  const plants = objects.filter((o) => o.layer === "props" && ["tree", "tree-small", "pine", "palm", "bush", "rock"].includes(o.type) && o.x > 124 * 32 && o.x < (end + 1) * 32 && o.y > (TOP - 2) * 32 && o.y < 221 * 32);
  for (const o of plants) if (changed(box(o))) gone.add(o.id);
  for (const o of objects) {
    const c = Math.floor((o.x + (o.type === "streetlamp" ? (o.properties.variant ? -8.5 : 8.5) : 0)) / 32), r = Math.floor((o.y + (o.type === "streetlamp" ? 21 : 0)) / 32);
    if (o.type === "streetlamp" && Math.abs(r - y) < 6 && c > calle20 - 3 && c < end + 2 && [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => id(c + i, r + j) === CROSSWALK || laneRoad(c, r)))) gone.add(o.id);
    // 5 cells from the line, 4 past the junction, 2 from a crosswalk: tools/parked.mjs
    if (o.type === "parked" && [calle20, calle20 + 1, calle16, calle16 + 1].includes(c)) { const up = o.properties.dir === 0; if (up ? r > y - 6 && r < y + 9 : r < y + 7 && r > y - 8) gone.add(o.id); }
  }
  const heads = headsOf(W, H, laneRoad, (c, r) => id(c, r) === CROSSWALK, walk);
  const { art, doors: steps } = obstacles(objects.filter((o) => !gone.has(o.id)), heads, { artBox, propBox }), old = indexed([...art, ...steps], hit), fresh = [...obstacles(out.things.map((o) => ({ ...o, w: o.width, h: o.height, layer: "props", properties: Object.fromEntries(o.properties.map((p) => [p.name, p.value])) })), [], { artBox, propBox }).art.filter((q) => q.w < 60 && q.w !== 32)];
  const atDoor = doorsteps.map(([c, r]) => px({ x: c, y: r, w: 1, h: 1 }));
  const add = (type, x, y, on, variant, more = []) => { // on: the ground its art may be over; what is solid never stands on a street's cells
    const b = artBox(type, x, y), s = propBox[type].solid;
    if (old(b) || fresh.some((q) => hit(q, b)) || atDoor.some((q) => hit(q, b)) || !cellsOf(b).every(([c, r]) => on.includes(id(c, r)) && !floors(c, r))) return false;
    if (s && type !== "stall" && cellsOf({ x: x + s[0], y: y + s[1], w: s[2], h: s[3] }).some(([c, r]) => id(c, r) === SIDEWALK)) return false;
    fresh.push(b); put(type, Math.round(x), Math.round(y), more, variant); return true;
  };
  const cell = (type, c, r, ...more) => add(type, c * 32 + 16, r * 32 + 16, ...more), must = (type, c, r, ...more) => { if (!cell(type, c, r, ...more)) throw new Error(`fontibon(${seed}): no room for a ${type} at ${c},${r}`); };

  // The plaza: a fountain in the middle, a kiosk above it, beds with trees at the corners, stalls below.
  const P = PLAZA_AT, open = [PLAZA, SIDEWALK, TREES], beds = [[2, 2, 4, 4], [12, 2, 4, 4], [2, 12, 4, 4], [12, 12, 4, 4]].map(([x, y, w, h]) => ({ x: P.x + x, y: P.y + y, w, h }));
  for (const b of beds) fill(b, TREES);
  must("fountain", P.x + 8.5, P.y + 9, open);
  const kiosk = px({ x: P.x + 8, y: P.y + 4, w: 2, h: 2 }); for (const type of ["booth", "kiosk"]) rect(type, { x: kiosk.x + 6, y: kiosk.y + 6, w: 52, h: 52 }, []); fresh.push(kiosk);
  object(out.things, "board", (P.x + 9) * 32, (P.y + 2.4) * 32, 0, 0, [int("z", 17), str("ink", "green"), int("posts", 138)], { name: `PLAZA DE ${NAME.toUpperCase()}`, point: true }); fresh.push({ x: (P.x + 9) * 32 - 150, y: (P.y + 2.4) * 32 - 18, w: 300, h: 34 });
  for (const b of beds) { cell("tree", b.x + 0.7, b.y + 0.7, open); cell("tree", b.x + 2.7, b.y + 1.9, open); for (let n = 0; n < 12; n++) add("bush", (b.x + 0.5 + rnd() * 3) * 32, (b.y + 0.5 + rnd() * 3) * 32, [TREES]); }
  for (const [c, r] of [[7, 7], [10, 7], [7, 11], [10, 11], [3, 7], [3, 10], [14, 7], [14, 10], [7, 14], [10, 14]]) cell("bench", P.x + c, P.y + r, open);
  for (const [c, r] of [[1, 1], [16, 1], [6, 7], [11, 7], [6, 11], [11, 11], [1, 17], [16, 17], [1, 9], [16, 9]]) cell("lamp", P.x + c, P.y + r, open);
  for (const [type, c, r] of [["bin", 6, 9], ["bin", 11, 14], ["pigeons", 8, 12], ["pigeons", 9, 12], ["pigeons", 5, 9], ["dog", 12, 10], ["parasol", 6, 4], ["parasol", 11, 4]]) cell(type, P.x + c, P.y + r, open);
  // by the paint of the pavement of Carrera 23 or on the plaza: a cell for who sells above, three for who buys below
  for (const [sells, c, r] of [["arepas", 3, 17], ["ice-cream", 8, 17], ["coffee", 13, 17]]) if (!add("stall", (P.x + c) * 32 + 16, (P.y + r) * 32 + 10, open, SELLS[sells], [str("sells", sells), str("seller", "n")])) throw new Error(`fontibon(${seed}): no room for ${sells}`);

  for (const c of [west + 9, west + 19]) must("lamp", c, NORTH - 3, [TREES]); // by the warehouses' yards
  for (const [c, r] of [[west + 7, TOP + 4], [west + 16, TOP + 4], [shops + 4, 182], [shops + 12, 182], [hotel + 11, 182], [east + 6, 182]]) cell("lamp", c, r, [TREES]); // over the streets behind
  // names on the roofs, by the front, in flat letters: the sign atlas has hardly any room left
  for (const o of out.civic) { const hotel_ = o.type === "hotel", n = hotel_ ? 4 : 2; object(out.things, "board", o.x + o.width / 2, o.properties[2].value === "s" ? o.y + o.height - 40 : o.y + 40, 0, 0, [int("z", n * 32 + (hotel_ ? 1 : 7)), str("ink", hotel_ ? "red" : "blue")], { name: hotel_ ? "HOTEL" : o.name.replace(/^Depósito (El|La) /, "").toUpperCase(), point: true }); }
  // yards, then the lawns: big trees first
  const yard = (b, type) => { for (let k = 0; k < 20; k++) if (add(type, b.x + rnd() * b.width, b.y + rnd() * b.height, [LOT])) return; };
  for (const b of out.things.filter((o) => o.type === "patio")) { for (const type of ["clothesline", pick(["tree-small", "table", "doghouse", "basin"]), pick(["bush", "hen", "dog", "cat"]), "bush"]) if (rnd() < 0.8) yard(b, type); }
  for (const o of plants) if (!gone.has(o.id)) fresh.push(box(o));
  const lawn = cells({ ...SITE, x: SITE.x, w: dorado - 2 - SITE.x }).filter(([c, r]) => id(c, r) === TREES && !floors(c, r));
  for (const [types, share] of [[["tree", "tree", "pine"], 0.3], [["tree-small", "tree-small", "palm"], 0.4], [["bush"], 0.35]]) for (const [c, r] of lawn) if (rnd() < share) add(pick(types), c * 32 + 12 + int_(9), r * 32 + 12 + int_(9), [TREES]);

  // the corners' signs, on the pavement nearest to each junction
  const signs = [], text = [`KR ${ROAD.number}`];
  for (const [x, w, short] of [[calle20, 2, "CL 20"], [calle16, 2, "CL 16"], [dorado, 3, "AV EL DORADO"]]) {
    const spots = range(-6, 14 + w).flatMap((i) => range(-6, 14).flatMap((j) => [0, -8, 8, -14, 14].flatMap((dx) => [0, -8, 8, 14].map((dy) => [x + i, y + j, dx, dy])))).filter(([c, r]) => walk(c, r)).sort((a, b) => Math.hypot(a[0] - x - w / 2, a[1] - y - 1) - Math.hypot(b[0] - x - w / 2, b[1] - y - 1));
    const hold = spots.find(([c, r, dx, dy]) => { const { plate, post } = signArt(c * 32 + 16 + dx, r * 32 + 16 + dy, [...text, short]); return [plate, post].every((b) => !old(b) && !fresh.some((q) => hit(q, b)) && cellsOf({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 }).every(([i, j]) => !floors(i, j)) && cellsOf(b).every(([i, j]) => !laneRoad(i, j))); });
    if (hold) { const [c, r, dx, dy] = hold; object(signs, "sign", c * 32 + 16 + dx, r * 32 + 16 + dy, 0, 0, [str("lines", [...text, short].join("|"))], { point: true }); }
  }
  out.things.push(...signs);

  // El Dorado's green median stops at the junction: the strip that was there keeps its number, another goes on below
  const strip = objects.find((o) => o.type === "cover" && o.properties.surface === "grass" && o.x / 32 === dorado + 1 && o.y < y * 32), foot = strip.y + strip.h, cut = { id: strip.id, height: (y - 2) * 32 - strip.y, was: strip.h };
  rect("cover", { x: strip.x, y: (y + 4) * 32, w: 32, h: foot - (y + 4) * 32 }, [str("surface", "grass")]);
  return { cells: now, built, gone, cut, out, heads, area: { x: calle20 - 1, y: TOP, w: end + 1 - calle20, h: SITE.h }, junction: { calle20, calle16, dorado, row: y } };
}
