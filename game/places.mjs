// Where a point of the city is (neighbourhood, side, ground, street, landmarks) and where its people live. Built once from the map
// and homes.json; answers are computed when asked. Pure.
import { MOST_FLOORS } from "./camera.mjs";
import { KIND, cityKinds, hash, sectorOf } from "./citizens.mjs";
const CELL = 32, M = 3 / 32, BLOCK_M = 50, BLOCK = BLOCK_M / M; // 32 units = 3 m
const PARK_CELLS = 16; // smaller grass patches are not a park

const both = (es, en) => ({ es, en });
// What each neighbourhood is like. Its limits, and what the map says of its stratum and outskirts, come from the `barrios` layer;
// without the layer everything is the last one.
const zone = (key, name, stratum, tone, about, outskirts = false) => ({ key, name: both(name, name), stratum, tone, about, outskirts });
export const ZONES = [
  zone("sancristobal", "San Cristóbal", 1, both("de vecinos que se ayudan", "neighbours who help each other"),
    both("Casas en la loma, levantadas por su propia gente y con la ciudad a la vista.", "Hillside homes built by their own people, with the whole city in view."),
    true),
  // Not built yet: it comes with its `barrios` rect.
  zone("candelaria", "La Candelaria", 3, both("colonial y pausado", "colonial and unhurried"),
    both("Casas coloniales, calles empedradas, la iglesia y la Plaza de Bolívar.", "Colonial houses, cobbled streets, the church and the Plaza de Bolívar.")),
  // The west, by the airport: only when the map brings it.
  zone("fontibon", "Fontibón", 3, both("de viajeros y bodegas", "travellers and warehouses"),
    both("La avenida El Dorado, el aeropuerto, hoteles y bodegas.", "Avenida El Dorado, the airport, hotels and warehouses."), true),
  zone("chico", "Chicó", 6, both("tranquilo y muy verde", "quiet and very green"),
    both("Casas amplias, jardines y caminos junto al agua.", "Roomy houses, gardens and paths by the water."), true),
  zone("restrepo", "Restrepo", 2, both("barrio de puertas abiertas", "a barrio of open doors"),
    both("Casas pegadas, patios con ropa al sol y la cancha donde se junta todo el mundo.", "Houses side by side, washing in the yards and the court where everybody meets.")),
  zone("centro", "Centro", 3, both("movido y ruidoso", "busy and noisy"),
    both("La plaza de la estatua, los bancos, las ventas y gente de toda la ciudad.", "The statue plaza, the banks, the stalls and people from all over the city.")),
  zone("chapinero", "Chapinero", 4, both("moderno y de mucho café", "modern, full of cafés"),
    both("Cafés, tiendas y edificios de apartamentos.", "Cafés, shops and blocks of flats.")),
];
const inZone = (c, r) => (a) => c >= a.from[0] && r >= a.from[1] && c < a.to[0] && r < a.to[1];

// cell -> zone for this map. A `barrios` rect belongs to the zone of ZONES with its name; a name the table does not know is a neighbourhood of its own. `where`: the outskirts, said from the city's `heart`.
const plain = (name) => name.normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
function zonesOf(map, heart, north) {
  const found = new Map(), rects = new Map();
  const areas = map.objects.filter((o) => o.type === "barrio" && o.name).map((o) => {
    const known = ZONES.find((z) => plain(z.name.es) === plain(o.name));
    const own = known ?? zone(plain(o.name), o.name, 3, both("", ""), both("", ""));
    const p = o.properties, area = { key: own.key, from: [o.x / CELL, o.y / CELL], to: [(o.x + o.w) / CELL, (o.y + o.h) / CELL] };
    found.set(own.key, { ...own, stratum: p.estrato ?? own.stratum, outskirts: p.afueras ?? own.outskirts });
    (rects.get(own.key) ?? rects.set(own.key, []).get(own.key)).push(area);
    return area;
  });
  for (const z of ZONES) if (!found.has(z.key)) found.set(z.key, { ...z });
  for (const z of found.values()) {
    const list = rects.get(z.key);
    if (!z.outskirts || !list) { z.where = null; continue; }
    const mid = (i, size) => (Math.max(0, Math.min(...list.map((a) => a.from[i]))) + Math.min(size, Math.max(...list.map((a) => a.to[i])))) * CELL / 2;
    const dir = dirOf(mid(0, map.cols) - heart.x, mid(1, map.rows) - heart.y, north);
    z.where = both(`a las afueras, al ${ES_DIR[dir]} de la ciudad`, `on the ${dir}ern outskirts`);
  }
  // A cell no rect covers belongs to the nearest one.
  const off = (a, c, r) => Math.hypot(Math.max(a.from[0] - c, c - a.to[0], 0), Math.max(a.from[1] - r, r - a.to[1], 0));
  const nearest = (c, r) => areas.reduce((a, b) => off(b, c, r) < off(a, c, r) ? b : a);
  const at = (c, r) => found.get((areas.length ? areas.find(inZone(c, r)) ?? nearest(c, r) : ZONES.at(-1)).key);
  at.byKey = found;
  return at;
}

const NAMES = {
  gasolinera: both("la bomba de gasolina", "the gas station"), cine: both("el cine", "the cinema"), drogueria: both("la droguería", "the drugstore"), super: both("el D1", "the D1"), iglesia: both("la iglesia pentecostal", "the Pentecostal church"),
  police: both("la estación de policía", "the police station"), "police-post": both("el CAI", "the police post"), church: both("la iglesia", "the church"),
  congress: both("el Capitolio", "the Capitol"), "city-hall": both("la Alcaldía", "the town hall"), airport: both("el aeropuerto El Dorado", "El Dorado airport"), hotel: both("el hotel", "the hotel"), museum: both("el museo", "the museum"), library: both("la biblioteca", "the library"),
  "health-post": both("el puesto de salud", "the health post"), school: both("el colegio", "the school"), market: both("la plaza de mercado", "the market"),
  panaderia: both("la panadería", "the bakery"), corrientazo: both("el corrientazo", "the set-lunch place"), tienda: both("la tienda", "the corner shop"),
  banco: both("el banco", "the bank"), taller: both("el taller", "the repair shop"), hospital: both("el hospital", "the hospital"),
  plaza: both("la plaza de la estatua", "the statue plaza"), park: both("el parque", "the park"), court: both("la cancha", "the court"),
  stall: both("el puesto", "the stall"), cafe: both("el café", "the café"),
  lake: both("el lago", "the lake"), stream: both("la quebrada", "the creek"), bridge: both("el puente", "the bridge"), jetty: both("el muelle", "the jetty"),
  playground: both("los juegos infantiles", "the playground"), gym: both("el gimnasio al aire libre", "the outdoor gym"),
};
const USES = { cinema: "el", hospital: "el", "health-post": "el", school: "el", market: "el", police: "la", "police-post": "el", church: "la", congress: "el", "city-hall": "la", museum: "el", library: "la", airport: "el", hotel: "el" }; // what a door's `use` may be, with its article
const GOODS = { "ice-cream": ["helados", "ice cream"], arepas: ["arepas", "arepa"], wafers: ["obleas", "wafer"], fruit: ["frutas", "fruit"], coffee: ["tintos", "coffee"], empanadas: ["empanadas", "empanada"], sweets: ["dulces", "sweet"], flowers: ["flores", "flower"], "hot-dogs": ["perros calientes", "hot dog"] };
const STALLS = Object.fromEntries(Object.entries(GOODS).map(([key, [es, en]]) => [key, both(`el puesto de ${es}`, `the ${en} stall`)]));
const SELLER_SIDE = { n: [0, -1], e: [1, 0], w: [-1, 0] }; // a stall's `seller`
const CART = both("el carrito de perros calientes", "the hot dog cart"); // not in NAMES: a cart is no landmark
const USE_KINDS = { cinema: "cine" }; // a `use` that is the same landmark as a shop's type
// A proper name, with the article of its kind: `el Cine Kino`, `the Cine Kino`.
const FEMININE = /^(plaza|casa|biblioteca|iglesia|catedral|estación|alcaldía)(\s|$)/i; // whatever the article of its kind
const named = (article, own) => both(/^(el|la) /i.test(own) ? own : `${FEMININE.test(own) ? "la" : article} ${own}`, /^the /i.test(own) ? own : `the ${own}`);
// Where two are on the same spot, the smaller or more special one is told: lower first.
const RANK = { bridge: 0, jetty: 0, hospital: 1, "health-post": 1, school: 1, market: 1, police: 1, "police-post": 1, church: 1, congress: 1, "city-hall": 1, museum: 1, library: 1, airport: 1, hotel: 1, court: 1, playground: 1, gym: 1, plaza: 3, stream: 4, park: 5, lake: 5 };
const PROP_KINDS = { slide: "playground", swing: "playground" };
const DIRS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];
const GROUND = { 0: "street", 1: "sidewalk", 3: "crosswalk", 5: "plaza", 7: "alley" }; // the rest is grass: "park" inside a park, else "grass"
const LAWN = new Set([2, 6]); // grass and closed lawn: a garden, when it is in front of a door
const GUEST_HOUSE = 5; // from this stratum on, a second home behind a house is a guest house, not a room

const HOUSE_HOMES = 2, FLAT_HOMES = 6; // at most, per house and per building door (two a floor)
const STRAIGHT = 5, ROUND = 6; // cells from a house's door to the walkable ground: straight ahead, else by a short way round
const FLAT_STEP = 3; // a flat door every few cells of a facade
const BESIDE = 64; // a street's sidewalk: this close to its road cells one is on that street
const FACES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
// By the houses' `color`, the index of city-art's wall textures: [es, en].
const COLOURS = [["amarilla", "yellow"], ["azul", "blue"], ["rosada", "pink"], ["verde", "green"], ["naranja", "orange"], ["aguamarina", "teal"],
  ["color crema", "cream"], ["roja", "red"], ["de ladrillo a la vista", "bare-brick"], ["en obra gris", "unplastered grey"]].map(([es, en]) => both(es, en));
// Said as drawn: no higher than MOST_FLOORS, though the map and the homes keep their own floors.
const STOREYS = [null, both("de un piso", "one-storey"), both("de dos pisos", "two-storey")];
const FLOORS = [null, both("primer", "ground"), both("segundo", "second")];
// What a person would point at to say where they live.
const REFERENCES = new Set(["gasolinera", "cine", "drogueria", "panaderia", "corrientazo", "tienda", "super", "iglesia", "banco", "taller", "hospital", "health-post", "school", "market", "police", "police-post", "church", "congress", "city-hall", "museum", "library", "airport", "hotel", "plaza", "park", "court", "playground"]);
// Where those who work out of the map's places do it, in a building.
const OFFICES = { office: both("una oficina", "an office"), salon: both("una peluquería", "a hairdresser's"), flowers: both("una floristería", "a flower shop"),
  bookshop: both("una librería", "a bookshop"), vet: both("una veterinaria", "a vet's"), class: both("un salón de clase", "a classroom") };
// "de el ..." contracts to "del ...".
const de = (name) => `de ${name}`.replace(/^de el /, "del ");

const NUMBERS = { es: ["", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"], en: ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"] };
const COMPASS = { north: "norte", south: "sur", east: "oriente", west: "occidente" };
const ES_DIR = { ...COMPASS, "north-east": "nororiente", "north-west": "noroccidente", "south-east": "suroriente", "south-west": "suroccidente" };

// A screen vector (y down) as [east, north]. The map property `north` says which way on screen is north: "up" or "left".
const turn = (dx, dy, north) => north === "left" ? [-dy, -dx] : [dx, -dy];
function dirOf(dx, dy, north) { const [e, n] = turn(dx, dy, north); return DIRS[(Math.round(Math.atan2(n, e) / (Math.PI / 4)) + 8) % 8]; }
const HERE = both("aquí mismo", "right here");

// From a point {x, y} to a landmark of near() or find(), or to any point. `north` as in turn(); places.wayTo knows the map's.
export function wayTo(from, to, north = "up") {
  const dx = to.x - from.x, dy = to.y - from.y, [e, n] = turn(dx, dy, north);
  if (!Number.isFinite(dx + dy)) return null;
  if (to.metres === 0 || Math.hypot(dx, dy) * M < 1) return HERE;
  const legs = [[Math.round(Math.abs(n) / BLOCK), n > 0 ? "north" : "south"], [Math.round(Math.abs(e) / BLOCK), e < 0 ? "west" : "east"]].filter(([k]) => k);
  if (!legs.length) { const dir = to.dir ?? dirOf(dx, dy, north); return both(`aquí no más, hacia el ${ES_DIR[dir]}`, `just here, to the ${dir}`); }
  return both(
    legs.map(([n, d], i) => `${NUMBERS.es[n] || n}${i ? "" : n === 1 ? " cuadra" : " cuadras"} al ${COMPASS[d]}`).join(" y "),
    legs.map(([n, d], i) => `${NUMBERS.en[n] || n}${i ? "" : n === 1 ? " block" : " blocks"} ${d}`).join(" and "),
  );
}

// "cerca de" + "el ..." must contract to "cerca del ...".
export const nearPhrase = ({ name, metres }) => metres === 0 ? HERE : both(`cerca ${de(name.es)}`, `near ${name.en}`);

// Bounding boxes in cells of the connected ground cells with `id`, from each of `starts` not yet visited.
function patches(map, id, starts, allowed = () => true) {
  const { cols, rows } = map, seen = new Set(), out = [];
  const is = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !seen.has(r * cols + c) && map.tileAt("ground", c, r)?.id === id && allowed(c, r);
  for (const [sc, sr] of starts) {
    if (!is(sc, sr)) continue;
    const todo = [[sc, sr]], box = { c0: sc, r0: sr, c1: sc, r1: sr, n: 0 };
    seen.add(sr * cols + sc);
    while (todo.length) {
      const [c, r] = todo.pop();
      box.n++;
      box.c0 = Math.min(box.c0, c); box.c1 = Math.max(box.c1, c); box.r0 = Math.min(box.r0, r); box.r1 = Math.max(box.r1, r);
      for (const [x, y] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) if (is(x, y)) { seen.add(y * cols + x); todo.push([x, y]); }
    }
    out.push(box);
  }
  return out;
}

// The walkable cell people use from a house's door: straight ahead over its front garden, else the nearest by a short way that
// crosses no building nor water. null when there is none.
export function spotOf(map, walk, col, row, [dx, dy]) {
  const { cols, rows } = map;
  const open = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !map.tileAt("buildings", c, r) && map.tileAt("ground", c, r)?.id !== 4;
  const walkable = (c, r) => walk[r * cols + c] === KIND.WALK;
  for (let c = col, r = row, k = 0; k < STRAIGHT && open(c, r); k++, c += dx, r += dy) if (walkable(c, r)) return [c, r];
  const seen = new Set([row * cols + col]);
  for (let ring = open(col, row) ? [[col, row]] : [], step = 1; ring.length && step <= ROUND; step++) {
    const next = [];
    for (const [c, r] of ring) {
      if (walkable(c, r)) return [c, r];
      for (const [x, y] of [[c + dx, r + dy], [c - Math.abs(dy), r - Math.abs(dx)], [c + Math.abs(dy), r + Math.abs(dx)], [c - dx, r - dy]]) if (open(x, y) && !seen.has(y * cols + x)) { seen.add(y * cols + x); next.push([x, y]); }
    }
    ring = next;
  }
  return null;
}

// Every front door: the houses', then the old city's flats, from the map's `doors` or, without them, along the building fronts.
// A home's `x, y` is the spot on walkable ground; `door` is at the wall, the last bit one walks going home.
function frontDoors(map, walk, zoneOf) {
  const { cols, rows } = map, out = [], taken = new Set(), housed = new Set(), pumps = new Set();
  const ground = (c, r) => map.tileAt("ground", c, r)?.id;
  const floorsAt = (c, r) => map.tileAt("buildings", c, r)?.properties.floors;
  const add = (c, r, x, door, zone, kind, floors, colour, face, plate, extra) => {
    taken.add(r * cols + c);
    out.push({ index: out.length, zone: zone.key, x, y: r * CELL + CELL / 2, c, r, door, kind, floors, colour, face, plate: plate ?? null, ...extra });
  };
  const flat = (c, r, x, door, floors, face, plate, shop) => add(c, r, x, door, zoneOf(c, r), "flat", floors, null, face, plate, { shop: shop ?? null });
  const cover = (set, { x, y, w, h }) => {
    for (let r = Math.floor(y / CELL); r * CELL < y + h; r++) for (let c = Math.floor(x / CELL); c * CELL < x + w; c++) set.add(r * cols + c);
  };
  for (const o of map.objects) if (o.type === "gasolinera") cover(pumps, o);
  const pools = map.objects.filter((o) => o.type === "pool");
  const shops = map.objects.filter((o) => o.layer === "shops" && o.type !== "pump" && o.type !== "gasolinera");
  for (const o of map.objects) {
    if (o.type !== "house") continue;
    cover(housed, o);
    const { front, floors, color, garage, plate, style, homes, lobby, court } = o.properties, colonial = style === "colonial", tower = style === "tower" && homes > 0;
    const face = FACES[front] ? front : "s", [dx, dy] = FACES[face], along = garage ? 4 : 2;
    const door = dx ? { x: dx < 0 ? o.x : o.x + o.w, y: o.y + o.h / along } : { x: o.x + o.w / along, y: dy < 0 ? o.y : o.y + o.h };
    // the cell just outside the door
    const col = Math.floor(door.x / CELL) - (dx < 0 ? 1 : 0), row = Math.floor(door.y / CELL) - (dy < 0 ? 1 : 0);
    const spot = spotOf(map, walk, col, row, [dx, dy]);
    if (!spot) continue;
    const [c, r] = spot;
    const pool = pools.some((p) => p.x > o.x - 3 * CELL && p.x < o.x + o.w + 3 * CELL && p.y > o.y - 3 * CELL && p.y < o.y + o.h + 3 * CELL);
    add(c, r, !dx && c === col ? door.x : c * CELL + CELL / 2, door, zoneOf(o.x / CELL, o.y / CELL), tower ? "tower" : "house", tower ? floors || Math.ceil(homes / 4) : floors, colonial ? null : COLOURS[color] ?? null, face, plate, { garden: Array.from({ length: Math.abs(dx ? c - col : r - row) }, (_, i) => ground(col + i * dx, row + i * dy)).some((g) => LAWN.has(g)), pool, ...(colonial && { style, court: Boolean(court) }), ...(tower && { homes, lobby: lobby === true, name: o.name || null }), ...(o.exit && { exit: o.exit }) });
  }
  // The green zone lives in houses only: no flats there.
  const green = (c, r) => zoneOf(c, r).key === "chico";
  const doors = map.objects.filter((o) => o.type === "door");
  for (const { x, y, properties: p } of doors) {
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL), bc = p.x0 / CELL, br = p.y0 / CELL, floors = floorsAt(bc, br) ?? 1;
    if (p.use || (p.shop && floors < 2) || walk[r * cols + c] !== KIND.WALK || pumps.has(br * cols + bc) || green(c, r)) continue;
    flat(c, r, x, { x: p.face === "w" ? p.x0 : p.face === "e" ? p.x0 + p.w : x, y: p.face === "n" ? p.y0 : p.face === "s" ? p.y0 + p.h : y }, floors, p.face, p.plate, p.shop);
  }
  if (doors.length) return out;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const floors = floorsAt(c, r), i = r * cols + c;
    if (!floors || housed.has(i) || pumps.has(i)) continue;
    for (const [face, [dx, dy]] of Object.entries(FACES)) {
      const x = c + dx, y = r + dy;
      if ((dx ? r : c) % FLAT_STEP || x < 0 || y < 0 || x >= cols || y >= rows || walk[y * cols + x] !== KIND.WALK || ground(x, y) !== 1 || taken.has(y * cols + x) || green(x, y)) continue;
      flat(x, y, x * CELL + CELL / 2, { x: (x - dx / 2) * CELL + CELL / 2, y: (y - dy / 2) * CELL + CELL / 2 }, floors, face, null, shops.find((s) => inRect((c + 0.5) * CELL, (r + 0.5) * CELL)(s))?.type);
    }
  }
  return out;
}

// A tower's flats by floor and place ("502"), filled from the ground up; a lobby takes the first floor. Never more than 99 a floor,
// so that no two flats share a number.
export function flatOf({ homes, floors, lobby }, unit) {
  const first = lobby ? 2 : 1, each = Math.ceil(homes / Math.max(floors - first + 1, Math.ceil(homes / 99)));
  return (first + Math.floor(unit / each)) * 100 + unit % each + 1;
}

// homes.json: { version, people: { id: [point, unit, spouse or null, plate?, flat? (towers: kept for good)] } }. A door is known by where it stands on the wall and,
// when the map has them, by its plate.
export const HOMES_VERSION = 2;
export const pointOf = (h) => `${h.door.x},${h.door.y}`;
// entry -> its door among `doors`, or null. When most entries still find a door at their point the city was not rearranged and the
// point rules (a renumbering moves nobody); else the plate does (moving everything moves nobody).
export function doorFinder(doors, people) {
  const byPoint = new Map(), byPlate = new Map(doors.filter((h) => h.plate).map((h) => [h.plate, h]));
  for (const h of doors) (byPoint.get(pointOf(h)) ?? byPoint.set(pointOf(h), []).get(pointOf(h))).push(h); // two doors may share a point
  const entries = Object.values(people), byPlateFirst = entries.filter(([point]) => byPoint.has(point)).length * 2 < entries.length;
  return ([point, , , plate]) => {
    const here = byPoint.get(point) ?? [], same = here.find((h) => !plate || h.plate === plate), named = plate ? byPlate.get(plate) : undefined;
    if (same) return same;
    // shortcut: a renumbering at a shared point cannot tell its doors apart and takes the first; a second wall point per door would
    const at = here[0];
    return (byPlateFirst ? named ?? at : at ?? named) ?? null;
  };
}
export const roomOf = (h) => h.kind === "tower" ? h.homes : h.kind === "house" ? HOUSE_HOMES : Math.min(FLAT_HOMES, 2 * (h.floors ?? 1));

const inRect = (x, y) => (o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h;
const toSegment = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * k, y - ay - dy * k);
};

// `kinds`: main.js's cityKinds grid (without it, the ground alone: props do not block). `settled`: homes.json (tools/settle_people.mjs).
export function createPlaces(map, { kinds: walk = cityKinds(map), settled = null, entrances = null } = {}) {
  // A spot is a rect grown by radius `rad`.
  const north = map.properties?.north ?? "up";
  // The city's centre: the statue of the plaza, else a place called Plaza de Bolívar, else the middle of the map.
  const heart = map.objects.find((o) => o.type === "statue") ?? map.objects.find((o) => (o.name || o.properties?.name) === "Plaza de Bolívar")
    ?? { x: map.cols * CELL / 2, y: map.rows * CELL / 2 };
  const zoneOf = zonesOf(map, heart, north), zonesByKey = (key) => zoneOf.byKey.get(key);
  const spots = [], paths = [], bridges = [], jetties = [], streets = [];
  const add = (kind, x0, y0, x1 = x0, y1 = y0, rad = 0, name = NAMES[kind]) => spots.push({ kind, x0, y0, x1, y1, rad, name });
  const patch = (kind, b) => add(kind, b.c0 * CELL, b.r0 * CELL, (b.c1 + 1) * CELL, (b.r1 + 1) * CELL);

  for (const o of map.objects) {
    const { type, x, y, w = 0, h = 0 } = o;
    if (o.layer === "streets") {
      streets.push({ name: o.name, x, y, w, h, pts: o.polyline?.map((p) => [x + p.x, y + p.y]) });
      if (/^Plaza /.test(o.name)) add("plaza", x, y, x + w, y + h, 0, named("la", o.name)); // a square the streets name
    } else if (type === "door") {
      const { use, x0, y0, w: bw, h: bh } = o.properties, own = o.properties.name || o.name;
      if (Object.hasOwn(USES, use)) { const kind = USE_KINDS[use] ?? use; add(kind, x0, y0, x0 + bw, y0 + bh, 0, own ? named(USES[use], own) : NAMES[kind]); }
    } else if (type === "path") paths.push({ half: o.properties.width / 2, pts: o.polyline.map((p) => [x + p.x, y + p.y]) });
    else if (type === "stream") for (const p of o.polyline) add("stream", x + p.x, y + p.y, x + p.x, y + p.y, o.properties.width / 2);
    else if (type === "lake") add("lake", x + w / 2, y + h / 2, x + w / 2, y + h / 2, w / 2);
    else if (type === "statue") for (const b of patches(map, 5, [[Math.floor(x / CELL), Math.floor(y / CELL)]])) patch("plaza", b);
    else {
      if (type === "bridge") bridges.push(o);
      if (type === "jetty") jetties.push(o);
      const kind = PROP_KINDS[type] ?? type;
      if (!Object.hasOwn(NAMES, kind)) continue;
      const own = o.properties?.name || o.name;
      add(kind, x, y, x + w, y + h, 0, own ? named(NAMES[kind].es.split(" ")[0], own) : NAMES[kind]);
      if (o.moved) spots.at(-1).moved = true; // a shop on its new front (entrances.mjs): it has its door
    }
  }
  // Parks: the grass patches outside Chicó, which is gardens and lawns all over.
  const green = [];
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) green.push([c, r]);
  const parks = [];
  for (const b of patches(map, 2, green, (c, r) => zoneOf(c, r).key !== "chico")) if (b.n >= PARK_CELLS) {
    patch("park", b);
    parks.push({ x: b.c0 * CELL, y: b.r0 * CELL, w: (b.c1 - b.c0 + 1) * CELL, h: (b.r1 - b.r0 + 1) * CELL });
  }

  // A shop's awning and its door are one place: what is nameless within two cells of a named one of its kind takes the name.
  const gap = (a, b) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.y0 - b.y1, b.y0 - a.y1, 0));
  for (const own of spots.filter((s) => s.name !== NAMES[s.kind])) for (const s of spots) if (s.kind === own.kind && s.name === NAMES[s.kind] && gap(s, own) <= 2 * CELL) s.name = own.name;
  const kinds = [...new Set(spots.map((s) => s.kind))];

  // The closest spot of each kind (or of `only`), nearest first. shortcut: a scan of every spot (a few hundred); a coarse grid if the map grows a lot.
  function scan(x, y, max, only) {
    if (!Number.isFinite(x + y)) return [];
    const best = new Map();
    for (const s of spots) {
      if (only && s.kind !== only) continue;
      const px = x < s.x0 ? s.x0 : x > s.x1 ? s.x1 : x, py = y < s.y0 ? s.y0 : y > s.y1 ? s.y1 : y;
      const d = Math.max(0, Math.hypot(px - x, py - y) - s.rad);
      if (d > max) continue;
      const b = best.get(s.kind);
      if (!b || d < b.d) best.set(s.kind, { s, d, px, py });
    }
    const at = (h) => Math.round(h.d * M) ? h.d : 0, rank = (h) => RANK[h.s.kind] ?? 2;
    return [...best.values()].sort((a, b) => at(a) - at(b) || rank(a) - rank(b));
  }
  function landmark(x, y, { s, d, px, py }) {
    let dx = px - x, dy = py - y;
    if (!d) { dx = (s.x0 + s.x1) / 2 - x; dy = (s.y0 + s.y1) / 2 - y; } // inside it: towards its middle
    else if (s.rad) { const k = d / (d + s.rad); px = x + dx * k; py = y + dy * k; } // the shore, not the centre
    return {
      kind: s.kind, name: s.name, x: px, y: py, metres: Math.round(d * M),
      blocks: d ? Math.round(Math.abs(px - x) / BLOCK) + Math.round(Math.abs(py - y) / BLOCK) : 0,
      dir: dirOf(dx, dy, north), zone: zoneOf(Math.floor(px / CELL), Math.floor(py / CELL)).key,
    };
  }
  // Of what one is standing in (0 m), only the first is told.
  const near = (x, y, n = 3, max = 480) => scan(x, y, max).filter((h, i) => !i || Math.round(h.d * M)).slice(0, n).map((h) => landmark(x, y, h));
  const find = (kind, x, y) => { const [h] = scan(x, y, Infinity, kind); return h ? landmark(x, y, h) : null; };

  const homes = frontDoors(map, walk, zoneOf), people = settled?.version === HOMES_VERSION ? settled.people ?? {} : {};
  const doorOf = doorFinder(homes, people);
  // A house with its new door on a pavement or grass is entered from there (entrances.mjs): only now, so that the register was
  // matched by the old one and everybody lives where they lived.
  for (const h of homes) if (h.exit?.kind === "street") {
    const { x, c, r } = h.exit;
    Object.assign(h, { x, y: r * CELL + CELL / 2, c, r, door: { x, y: r * CELL }, face: "s" });
  }
  // Where somebody lives, as settled once: a house, its second floor or back room, or a flat. null for nobody.
  function homeOf(id) {
    const entry = people[id], door = entry && doorOf(entry);
    if (!door) return null;
    const unit = Number.isInteger(entry[1]) ? entry[1] : 0, spouse = entry[2] ?? null, { sx, sy } = sectorOf(id), house = door.kind === "house", floors = door.floors ?? 1;
    const number = door.kind === "tower" ? entry[4] ?? flatOf(door, unit) : 0;
    const floor = number ? Math.floor(number / 100) : floors < 2 ? 1 : house ? 1 + unit : 2 + (hash(1, door.door.x, door.door.y) + unit) % (floors - 1);
    return { ...door, floor, flat: number || unit + 1, unit, back: house && unit > 0 && floors < 2,
      visitor: door.zone !== zoneOf(sx * 8, sy * 8).key, residents: spouse !== null ? [id, spouse].sort((a, b) => a - b) : [id] };
  }
  const residents = (home) => home?.residents ?? [];
  // How people say where a home is, and its plate when the map carries one. What is not known is left out.
  function address(home) {
    const word = FLOORS[Math.min(home.floor, MOST_FLOORS)], level = both(`el ${word?.es} piso`, `the ${word?.en} floor`);
    const tower = home.kind === "tower", plate = home.plate && tower ? `${home.plate}, apto ${home.flat}` : home.plate ?? null;
    let what;
    if (tower) {
      const name = home.name?.replace(/^torre /i, ""), es = name ?? home.colour?.es, en = name ? `${name} tower` : [home.colour?.en, "tower"].filter(Boolean).join(" ");
      // Higher than what is drawn, the flat keeps its number and no floor is said: "604, on the second floor" would be two stories.
      const low = home.floor <= MOST_FLOORS;
      what = both(`el apartamento ${home.flat}${low ? `, en ${level.es}` : ""} de la ${["torre", es].filter(Boolean).join(" ")}`, `apartment ${home.flat}${low ? `, on ${level.en}` : ""} of the ${en}`);
    } else if (home.kind === "flat") what = both(`un apartamento en ${level.es}`, `a flat on ${level.en}`);
    else {
      const storeys = STOREYS[Math.min(home.floors ?? 0, MOST_FLOORS)];
      const colonial = home.style === "colonial";
      const extra = home.court ? both(" con patio", " with a courtyard") : home.pool ? both(" con piscina", " with a pool") : home.garden ? both(" con antejardín", " with a front garden") : both("", "");
      what = both(["la casa", colonial && "colonial", home.colour?.es, storeys?.es].filter(Boolean).join(" ") + extra.es, ["the", home.colour?.en, storeys?.en, colonial && "colonial", "house"].filter(Boolean).join(" ") + extra.en);
      if (home.back && (zonesByKey(home.zone)?.stratum ?? 0) >= GUEST_HOUSE) what = both(`la casita de huéspedes de ${what.es}`, `the guest house of ${what.en}`);
      else if (home.back) what = both(`una pieza al fondo de ${what.es}`, `a room at the back of ${what.en}`);
      else if (home.floor > 1) what = both(`${level.es} de ${what.es}`, `${level.en} of ${what.en}`);
    }
    const done = (where) => ({ text: both(`${what.es}, ${where.es}`, `${what.en}, ${where.en}`), plate });
    if (home.shop && NAMES[home.shop]) return done(both(`encima ${de(NAMES[home.shop].es)}`, `above ${NAMES[home.shop].en}`));
    const hit = scan(home.x, home.y, Infinity).find((h) => REFERENCES.has(h.s.kind) || (tower && h.s.kind === "lake"));
    if (!hit) return { text: what, plate };
    const name = hit.s.name, metres = hit.d * M, [fx, fy] = FACES[home.face] ?? [0, 0];
    const blocks = Math.max(1, Math.round(metres / BLOCK_M)), n = (lang) => NUMBERS[lang][blocks] || blocks;
    const ahead = (hit.px - home.x) * fx + (hit.py - home.y) * fy > 0;
    return done(metres <= 15 ? (ahead ? both(`frente ${`a ${name.es}`.replace(/^a el /, "al ")}`, `opposite ${name.en}`) : both(`al lado ${de(name.es)}`, `next to ${name.en}`))
      : metres < 30 ? nearPhrase({ name })
        : both(`a ${n("es")} ${blocks === 1 ? "cuadra" : "cuadras"} ${de(name.es)}`, `${n("en")} ${blocks === 1 ? "block" : "blocks"} from ${name.en}`));
  }

  // The street one stands on or beside, or the corner; null without the map's `streets`.
  function streetAt(x, y) {
    const close = [];
    for (const s of streets) {
      let d = Infinity;
      if (s.pts) for (let i = 1; i < s.pts.length; i++) d = Math.min(d, toSegment(x, y, s.pts[i - 1], s.pts[i]));
      else d = Math.hypot(Math.max(s.x - x, x - s.x - s.w, 0), Math.max(s.y - y, y - s.y - s.h, 0));
      if (d <= BESIDE) close.push({ name: s.name, d });
    }
    if (!close.length) return null;
    close.sort((a, b) => a.d - b.d);
    const first = close[0].name, cross = close.find((s) => s.name !== first)?.name;
    return cross ? both(`${first} con ${cross}`, `${first} and ${cross}`) : both(first, first);
  }

  // null for no point at all (NaN).
  const zoneAt = (x, y) => Number.isFinite(x + y) ? zoneOf(Math.floor(x / CELL), Math.floor(y / CELL)) : null;
  // As people say it: within an eighth of the map of the city's centre is "centre", further is a point of the compass.
  const step = (d, size) => Math.abs(d) > size * CELL / 8 ? Math.sign(d) : 0;
  function sideAt(x, y) {
    const [e, n] = turn(step(x - heart.x, map.cols), step(y - heart.y, map.rows), north);
    return [n > 0 ? "north" : n < 0 ? "south" : "", e > 0 ? "east" : e < 0 ? "west" : ""].filter(Boolean).join("-") || "centre";
  }

  function onAt(x, y) {
    if (bridges.some(inRect(x, y))) return "bridge";
    if (jetties.some(inRect(x, y))) return "jetty";
    const id = map.tileAt("ground", Math.floor(x / CELL), Math.floor(y / CELL))?.id;
    if (id === 2 && paths.some((p) => p.pts.some((a, i) => i && toSegment(x, y, p.pts[i - 1], a) <= p.half))) return "path";
    return GROUND[id] ?? (parks.some(inRect(x, y)) ? "park" : "grass");
  }
  const whereIs = (x, y) => { const zone = zoneAt(x, y); return zone && { zone, outskirts: zone.where, side: sideAt(x, y), on: onAt(x, y), street: streetAt(x, y), near: near(x, y) }; };

  // Where people work, built the first time it is asked: doors with a shop or a `use`, the other doors of buildings (offices), and
  // the landmarks without a door (parks, the court, the pumps...), these with the `cells` people have there and their `box`. x, y: walkable ground before it.
  let places = null;
  function workplaces() {
    if (places) return places.list;
    const list = [], walkable = (c, r) => c >= 0 && r >= 0 && c < map.cols && r < map.rows && walk[r * map.cols + c] === KIND.WALK;
    const nearest = (x, y) => {
      const c0 = Math.floor(x / CELL), r0 = Math.floor(y / CELL);
      for (let k = 0; k < 40; k++) for (let r = r0 - k; r <= r0 + k; r++) for (let c = c0 - k; c <= c0 + k; c++) if (Math.max(Math.abs(r - r0), Math.abs(c - c0)) === k && walkable(c, r)) return { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 };
      return null;
    };
    for (const o of map.objects) if (o.type === "door") {
      const p = o.properties, kind = p.use ? USE_KINDS[p.use] ?? p.use : p.shop || "building", own = p.name || o.name;
      if (!walkable(Math.floor(o.x / CELL), Math.floor(o.y / CELL))) continue;
      const door = { x: p.face === "w" ? p.x0 : p.face === "e" ? p.x0 + p.w : o.x, y: p.face === "n" ? p.y0 : p.face === "s" ? p.y0 + p.h : o.y };
      const floors = map.tileAt("buildings", p.x0 / CELL, p.y0 / CELL)?.properties.floors ?? 1;
      list.push({ key: `${kind} ${o.x},${o.y}`, kind, name: kind === "building" ? null : own ? named(USES[p.use] ?? NAMES[kind]?.es.split(" ")[0] ?? "el", own) : NAMES[kind], x: o.x, y: o.y, door, floors, plate: p.plate ?? null, zone: zoneOf(Math.floor(o.x / CELL), Math.floor(o.y / CELL)).key });
    }
    // the sites of entrances.mjs: they have no `door` of the map's, or they would be somebody's home too
    for (const o of map.objects) if (o.type === "entrance" && o.properties.site) {
      const p = o.properties, floors = map.tileAt("buildings", Math.floor(o.x / CELL), p.y0 / CELL)?.properties.floors ?? 1;
      list.push({ key: p.key, kind: p.shop, name: NAMES[p.shop], x: o.x, y: o.y, door: null, floors, plate: null, zone: zoneOf(Math.floor(o.x / CELL), Math.floor(o.y / CELL)).key });
    }
    const doors = [...list];
    // People's ground on a landmark, in cells; but for a court and a plaza, with the three round it, where one walks and sits.
    const cellsOf = (s) => {
      const pad = s.rad + (s.kind === "court" || s.kind === "plaza" ? 0 : 3 * CELL);
      let n = 0;
      for (let r = Math.floor((s.y0 - pad) / CELL); r * CELL < s.y1 + pad; r++) for (let c = Math.floor((s.x0 - pad) / CELL); c * CELL < s.x1 + pad; c++) n += walkable(c, r);
      return n;
    };
    for (const s of spots) {
      // a door close by is the same place, and so is one anywhere with its proper name
      const same = (d) => (s.name !== NAMES[s.kind] && d.name?.es === s.name.es) || Math.hypot(Math.max(s.x0 - d.x, d.x - s.x1, 0), Math.max(s.y0 - d.y, d.y - s.y1, 0)) <= 4 * CELL;
      if (s.moved || s.kind === "stream" || s.kind === "bridge" || s.kind === "stall" || doors.some((d) => d.kind === s.kind && same(d))) continue;
      const x = (s.x0 + s.x1) / 2, y = (s.y0 + s.y1) / 2, at = nearest(x, y);
      if (at) list.push({ key: `${s.kind} ${Math.round(x)},${Math.round(y)}`, kind: s.kind, name: s.name, ...at, door: null, floors: 1, plate: null, cells: cellsOf(s), box: { x0: s.x0 - s.rad, y0: s.y0 - s.rad, x1: s.x1 + s.rad, y1: s.y1 + s.rad }, zone: zoneOf(Math.floor(at.x / CELL), Math.floor(at.y / CELL)).key });
    }
    for (const o of map.objects) if (o.type === "stall" || o.type === "cart") list.push(stallAt(o, walkable));
    // Where a shop is entered now, under the same key; only here, so that what is a place of its own was told by where the doors are.
    for (const w of list) {
      const e = entrances?.get(w.key);
      if (!e) continue;
      Object.assign(w, { x: e.x, y: e.y, door: e.door });
      const on = e.moved && w.plate && streetAt(e.x, e.y)?.es;
      if (on && !on.split(" con ").includes(w.plate.split(" # ")[0])) w.plate = null; // another street: found by where it is
    }
    places = { list, byKey: new Map(list.map((w) => [w.key, w])) };
    return list;
  }
  // A stall or a cart as a workplace: who sells stands at `seller` (also its x, y), who buys at one of `buyers`.
  function stallAt(o, walkable) {
    const c = Math.floor(o.x / CELL), r = Math.floor(o.y / CELL), middle = ([i, j]) => ({ x: i * CELL + CELL / 2, y: j * CELL + CELL / 2 });
    let seller, buyers;
    if (o.type === "stall") {
      const [dx, dy] = SELLER_SIDE[o.properties.seller];
      seller = middle([c + dx, r + dy]);
      buyers = [[c, r + 1], [c - 1, r + 1], [c + 1, r + 1]].filter(([i, j]) => walkable(i, j)).map(middle);
    } else { // a cart says no side: the free cells nearest to it
      const free = [];
      for (let k = 0; k < 40 && free.length < 3; k++) for (let j = r - k; j <= r + k; j++) for (let i = c - k; i <= c + k; i++) if (Math.max(Math.abs(i - c), Math.abs(j - r)) === k && walkable(i, j)) free.push(middle([i, j]));
      free.sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y));
      [seller, ...buyers] = free.slice(0, 3);
    }
    // a cart is a stall of hot dogs with no post in the register (tools/staff.mjs): routines.mjs lends it
    const cart = o.type === "cart";
    return { key: `stall ${Math.round(o.x)},${Math.round(o.y)}`, kind: "stall", ...(cart && { cart }), name: cart ? CART : STALLS[o.properties.sells] ?? NAMES.stall, sells: cart ? "hot-dogs" : o.properties.sells, seller, buyers, ...seller, door: null, floors: 1, plate: null, zone: zoneOf(c, r).key };
  }
  const register = settled?.version === HOMES_VERSION ? settled : {};
  // The ids with a post at a stall, the lowest first: they take turns (routines.mjs).
  let stallTurns = null;
  function turnsOf(key) {
    if (!stallTurns) {
      stallTurns = new Map();
      for (const [id, [at]] of Object.entries(register.posts ?? {})) if (at.startsWith("stall ")) (stallTurns.get(at) ?? stallTurns.set(at, []).get(at)).push(Number(id));
      for (const list of stallTurns.values()) list.sort((a, b) => a - b);
    }
    return stallTurns.get(key) ?? [];
  }
  // Where somebody works, as settled once: { kind, name, address, x, y, door, plate, floor }; null for whoever has no place.
  function postOf(id) {
    const entry = register.posts?.[id];
    if (!Array.isArray(entry) || typeof entry[0] !== "string") return null;
    const [key, what = null, floor = 1] = entry, w = (workplaces(), places.byKey.get(key));
    if (!w || !(what ? OFFICES[what] : w.name)) return null;
    const name = what ? OFFICES[what] : w.name, street = w.door ? w.plate?.split(" # ")[0] ?? streetAt(w.x, w.y)?.es.split(" con ")[0] : null;
    const up = what && floor > 1 && FLOORS[Math.min(floor, MOST_FLOORS)];
    const the = street && (/^(Callejón|Paseo)/.test(street) ? `del ${street}` : `de la ${street}`);
    const turn = w.kind === "stall" ? { sells: w.sells, turn: [turnsOf(key).indexOf(Number(id)), turnsOf(key)] } : null;
    return { ...turn, kind: what ?? w.kind, name, x: w.x, y: w.y, door: w.door, plate: w.plate, floor, address: both(
      [`en ${name.es}`, up && `del ${up.es} piso`, the].filter(Boolean).join(" "),
      `${what ? "in" : "at"} ${name.en}${up ? ` on the ${up.en} floor` : ""}${street ? `${up ? "," : ""} on ${street}` : ""}`) };
  }
  // { shift: "day" | "night", beat, partner } for the police; null for everybody else.
  function officerOf(id) {
    const o = register.officers?.[id];
    return o ? { shift: o[0], beat: o[1], partner: o[2] } : null;
  }

  // ["driver" | "medic", 1..4] for who works in an ambulance, teams 1 and 2 by day; null for everybody else.
  const crewOf = (id) => register.crews?.[id] ?? null;
  const crews = () => Object.keys(register.crews ?? {}).map(Number);

  // The ids of the police; and roughly where everybody lives and works: [{ id, home, post or null }], points, without looking up each one.
  const officers = () => Object.keys(register.officers ?? {}).map(Number);
  const living = () => Object.entries(people).map(([id, [point]]) => {
    const at = (text) => { const [x, y] = text.split(",").map(Number); return Number.isFinite(x + y) ? { x, y } : null; }, post = register.posts?.[id]?.[0];
    return { id: Number(id), home: at(point), post: typeof post === "string" ? at(post.slice(post.lastIndexOf(" ") + 1)) : null };
  });

  return { zoneAt, whereIs, near, find, kinds, wayTo: (from, to) => wayTo(from, to, north), homes, homeOf, residents, address, workplaces, postOf, officerOf, officers, crewOf, crews, living };
}
