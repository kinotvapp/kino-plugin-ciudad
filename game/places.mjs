// Where a point of the city is (neighbourhood, side, ground, street, landmarks) and where its people live. Built once from the map; answers are computed when asked. Pure.
import { KIND, cityKinds, hash } from "./citizens.mjs";
const CELL = 32, M = 3 / 32, BLOCK_M = 50, BLOCK = BLOCK_M / M; // 32 units = 3 m
const PARK_CELLS = 16; // smaller grass patches are not a park

const both = (es, en) => ({ es, en });
// The map's `barrios` layer gives names, limits, stratum and outskirts. `from`..`to` (cells, `to` excluded, first match wins) are
// only the limits for a point no rect covers, and for a map without the layer. Where a neighbourhood lies is worked out from the map.
const zone = (key, name, stratum, tone, about, from = [-Infinity, -Infinity], to = [Infinity, Infinity], outskirts = false) => ({ key, name: both(name, name), stratum, tone, about, from, to, outskirts });
export const ZONES = [
  zone("sancristobal", "San Cristóbal", 1, both("de vecinos que se ayudan", "neighbours who help each other"),
    both("Casas en la loma, levantadas por su propia gente y con la ciudad a la vista.", "Hillside homes built by their own people, with the whole city in view."),
    [163, -Infinity], undefined, true),
  // Not built yet: it comes with new rows, or with its `barrios` rect.
  zone("candelaria", "La Candelaria", 3, both("colonial y pausado", "colonial and unhurried"),
    both("Casas coloniales, calles empedradas, la iglesia y la Plaza de Bolívar.", "Colonial houses, cobbled streets, the church and the Plaza de Bolívar."), [-Infinity, 168]),
  // The west, by the airport: only when the map brings it.
  zone("fontibon", "Fontibón", 3, both("de viajeros y bodegas", "travellers and warehouses"),
    both("La avenida El Dorado, el aeropuerto, hoteles y bodegas.", "Avenida El Dorado, the airport, hotels and warehouses."), [Infinity, Infinity], undefined, true),
  zone("chico", "Chicó", 6, both("tranquilo y muy verde", "quiet and very green"),
    both("Casas amplias, jardines y caminos junto al agua.", "Roomy houses, gardens and paths by the water."), [-Infinity, 107], undefined, true),
  zone("restrepo", "Restrepo", 2, both("barrio de puertas abiertas", "a barrio of open doors"),
    both("Casas pegadas, patios con ropa al sol y la cancha donde se junta todo el mundo.", "Houses side by side, washing in the yards and the court where everybody meets."), [109, -Infinity]),
  zone("centro", "Centro", 3, both("movido y ruidoso", "busy and noisy"),
    both("La plaza de la estatua, los bancos, las ventas y gente de toda la ciudad.", "The statue plaza, the banks, the stalls and people from all over the city."), [58, -Infinity]),
  zone("chapinero", "Chapinero", 4, both("moderno y de mucho café", "modern, full of cafés"),
    both("Cafés, tiendas y edificios de apartamentos, al otro lado de la Avenida Kino.", "Cafés, shops and blocks of flats, across Avenida Kino.")),
];
const inZone = (c, r) => (z) => c >= z.from[0] && r >= z.from[1] && c < z.to[0] && r < z.to[1];

// cell -> zone for this map. A `barrios` rect belongs to the zone of ZONES with its name; an unnamed one to the zone that holds its
// middle; a name the table does not know is a neighbourhood of its own. `where`: the outskirts, said from the city's `heart`.
function zonesOf(map, heart, north) {
  const found = new Map(), rects = new Map();
  const areas = map.objects.filter((o) => o.type === "barrio").map((o) => {
    const known = ZONES.find((z) => o.name ? z.name.es === o.name : inZone((o.x + o.w / 2) / CELL, (o.y + o.h / 2) / CELL)(z));
    const own = known ?? zone(o.name.normalize("NFD").toLowerCase().replace(/[^a-z]/g, ""), o.name, 3, both("", ""), both("", ""));
    const p = o.properties, area = { key: own.key, from: [o.x / CELL, o.y / CELL], to: [(o.x + o.w) / CELL, (o.y + o.h) / CELL] };
    found.set(own.key, { ...own, stratum: p.estrato ?? own.stratum, outskirts: p.afueras ?? own.outskirts });
    (rects.get(own.key) ?? rects.set(own.key, []).get(own.key)).push(area);
    return area;
  });
  for (const z of ZONES) if (!found.has(z.key)) found.set(z.key, { ...z });
  for (const z of found.values()) {
    const list = rects.get(z.key) ?? [z], mid = (i, size) => (Math.max(0, Math.min(...list.map((a) => a.from[i]))) + Math.min(size, Math.max(...list.map((a) => a.to[i])))) * CELL / 2;
    const dir = dirOf(mid(0, map.cols) - heart.x, mid(1, map.rows) - heart.y, north);
    z.where = z.outskirts && Number.isFinite(dir ? mid(0, map.cols) + mid(1, map.rows) : NaN) ? both(`a las afueras, al ${ES_DIR[dir]} de la ciudad`, `on the ${dir}ern outskirts`) : null;
  }
  const at = (c, r) => found.get((areas.find(inZone(c, r)) ?? ZONES.find(inZone(c, r))).key);
  at.byKey = found;
  return at;
}

const NAMES = {
  gasolinera: both("la bomba de gasolina", "the gas station"), cine: both("el cine", "the cinema"), drogueria: both("la droguería", "the drugstore"),
  police: both("la estación de policía", "the police station"), "police-post": both("el CAI", "the police post"), church: both("la iglesia", "the church"),
  congress: both("el Capitolio", "the Capitol"), "city-hall": both("la Alcaldía", "the town hall"), airport: both("el aeropuerto El Dorado", "El Dorado airport"), hotel: both("el hotel", "the hotel"), museum: both("el museo", "the museum"), library: both("la biblioteca", "the library"),
  "health-post": both("el puesto de salud", "the health post"), school: both("el colegio", "the school"), market: both("la plaza de mercado", "the market"),
  panaderia: both("la panadería", "the bakery"), corrientazo: both("el corrientazo", "the set-lunch place"), tienda: both("la tienda", "the corner shop"),
  banco: both("el banco", "the bank"), taller: both("el taller", "the repair shop"), hospital: both("el hospital", "the hospital"),
  plaza: both("la plaza de la estatua", "the statue plaza"), park: both("el parque", "the park"), court: both("la cancha", "the court"),
  lake: both("el lago", "the lake"), stream: both("la quebrada", "the creek"), bridge: both("el puente", "the bridge"), jetty: both("el muelle", "the jetty"),
  playground: both("los juegos infantiles", "the playground"), gym: both("el gimnasio al aire libre", "the outdoor gym"),
};
const USES = { hospital: "el", "health-post": "el", school: "el", market: "la", police: "la", "police-post": "el", church: "la", congress: "el", "city-hall": "la", museum: "el", library: "la", airport: "el", hotel: "el" }; // what a door's `use` may be, with its article
// Where two are on the same spot, the smaller or more special one is told: lower first.
const RANK = { bridge: 0, jetty: 0, hospital: 1, "health-post": 1, school: 1, market: 1, police: 1, "police-post": 1, church: 1, congress: 1, "city-hall": 1, museum: 1, library: 1, airport: 1, hotel: 1, court: 1, playground: 1, gym: 1, plaza: 3, stream: 4, park: 5, lake: 5 };
const PROP_KINDS = { slide: "playground", swing: "playground" };
const DIRS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];
const GROUND = { 0: "street", 1: "sidewalk", 3: "crosswalk", 5: "plaza", 7: "alley" }; // the rest is grass: "park" inside a park, else "grass"
const LAWN = new Set([2, 6]); // grass and closed lawn: a garden, when it is in front of a door
const GUEST_HOUSE = 5; // from this stratum on, a second home behind a house is a guest house, not a room

const SECTOR = 8, HOME_REACH = 12, HOME_FAR = 20; // cells; SECTOR as in citizens.mjs. Homes are looked for near, then far
const HOUSE_HOMES = 2, FLAT_HOMES = 6; // at most, per house and per building door (two a floor)
// Whoever finds no home within HOME_FAR lives in one of these and is a visitor where seen. Today's zones and today's map only,
// so that what is built later changes none of it.
const AWAY = ["restrepo", "chapinero", "centro", "sancristobal"], TODAY = { cols: 224, rows: 168 };
const today = (c, r) => c < TODAY.cols && r < TODAY.rows;
const STRAIGHT = 5, ROUND = 6; // cells from a house's door to the walkable ground: straight ahead, else by a short way round
const FLAT_STEP = 3; // a flat door every few cells of a facade
const BESIDE = 64; // a street's sidewalk: this close to its road cells one is on that street
const FACES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
// By the houses' `color`, the index of city-art's wall textures: [es, en].
const COLOURS = [["amarilla", "yellow"], ["azul", "blue"], ["rosada", "pink"], ["verde", "green"], ["naranja", "orange"], ["aguamarina", "teal"],
  ["color crema", "cream"], ["roja", "red"], ["de ladrillo a la vista", "bare-brick"], ["en obra gris", "unplastered grey"]].map(([es, en]) => both(es, en));
const STOREYS = [null, both("de un piso", "one-storey"), both("de dos pisos", "two-storey"), both("de tres pisos", "three-storey")];
const FLOORS = [null, both("primer", "ground"), both("segundo", "second"), both("tercer", "third"), both("cuarto", "fourth"), both("quinto", "fifth")];
// What a person would point at to say where they live.
const REFERENCES = new Set(["gasolinera", "cine", "drogueria", "panaderia", "corrientazo", "tienda", "banco", "taller", "hospital", "health-post", "school", "market", "police", "police-post", "church", "congress", "city-hall", "museum", "library", "airport", "hotel", "plaza", "park", "court", "playground"]);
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
function patches(map, id, starts) {
  const { cols, rows } = map, seen = new Set(), out = [];
  const is = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !seen.has(r * cols + c) && map.tileAt("ground", c, r)?.id === id;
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
function spotOf(map, walk, col, row, ahead) {
  const { cols, rows } = map;
  const open = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !map.tileAt("buildings", c, r) && map.tileAt("ground", c, r)?.id !== 4;
  const walkable = (c, r) => walk[r * cols + c] === KIND.WALK;
  for (let r = row, k = 0; k < STRAIGHT && open(col, r); k++, r += ahead) if (walkable(col, r)) return [col, r];
  const seen = new Set([row * cols + col]);
  for (let ring = open(col, row) ? [[col, row]] : [], step = 1; ring.length && step <= ROUND; step++) {
    const next = [];
    for (const [c, r] of ring) {
      if (walkable(c, r)) return [c, r];
      for (const [x, y] of [[c, r + ahead], [c - 1, r], [c + 1, r], [c, r - ahead]]) if (open(x, y) && !seen.has(y * cols + x)) { seen.add(y * cols + x); next.push([x, y]); }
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
    const { front, floors, color, garage, plate } = o.properties, ahead = front === "n" ? -1 : 1;
    const door = { x: o.x + (garage ? o.w / 4 : o.w / 2), y: front === "n" ? o.y : o.y + o.h };
    const col = Math.floor(door.x / CELL), row = door.y / CELL - (front === "n" ? 1 : 0);
    const spot = spotOf(map, walk, col, row, ahead);
    if (!spot) continue;
    const [c, r] = spot;
    const pool = pools.some((p) => p.x > o.x - 3 * CELL && p.x < o.x + o.w + 3 * CELL && p.y > o.y - 3 * CELL && p.y < o.y + o.h + 3 * CELL);
    add(c, r, c === col ? door.x : c * CELL + CELL / 2, door, zoneOf(o.x / CELL, o.y / CELL), "house", floors, COLOURS[color] ?? null, front, plate, { garden: Array.from({ length: Math.abs(r - row) }, (_, i) => ground(col, row + i * ahead)).some((g) => LAWN.has(g)), pool });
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

// shortcut: the ids' formula; replace with `personId` of citizens.mjs when it exports it.
const personId = (sx, sy, slot) => (sy * 64 + sx) * 4 + slot;
const doorKey = (h) => h.door.y * 16384 + h.door.x; // by place, never by index or map width: a map that grows keeps its homes
const PAIRS = [[[0, 1], [0, 2], [0, 3]], [[2, 3], [1, 2], [1, 3]]]; // two tries at a couple per sector, each with its stand-ins

// Who lives where and with whom. A home is a house, its second floor or back room, or a flat, with one or two people in it.
// Everybody within HOME_FAR of a door is housed first, those of their own neighbourhood before the rest, then those sent away.
// Sectors go column by column from the west, today's before later ones: a map that grows moves nobody housed out of the new doors'
// reach. What can change: someone near the new part (within HOME_FAR), and who was sent to a door those took.
function settler(map, walk, zoneOf, doors, perSector, couple) {
  const { cols, rows } = map;
  let table = null;
  const off = (s, h) => Math.hypot(Math.max(s.sx * SECTOR - h.c, h.c - (s.sx + 1) * SECTOR + 1, 0), Math.max(s.sy * SECTOR - h.r, h.r - (s.sy + 1) * SECTOR + 1, 0));
  const walkable = (sx, sy) => {
    for (let r = sy * SECTOR; r < Math.min(rows, (sy + 1) * SECTOR); r++) for (let c = sx * SECTOR; c < Math.min(cols, (sx + 1) * SECTOR); c++) if (walk[r * cols + c] === KIND.WALK) return true;
    return false;
  };
  // About half the people live as two, when `couple` allows the pair.
  function pairUp(sx, sy) {
    const free = new Set(Array.from({ length: perSector }, (_, i) => i)), out = [];
    PAIRS.forEach((tries, n) => {
      if (hash(4, personId(sx, sy, n), 0) & 1) return;
      const pair = tries.find(([a, b]) => free.has(a) && free.has(b) && couple(personId(sx, sy, a), personId(sx, sy, b)));
      if (!pair) return;
      pair.forEach((slot) => free.delete(slot));
      out.push(pair);
    });
    return [...out, ...[...free].map((slot) => [slot])].sort((a, b) => a[0] - b[0]);
  }
  function settle() {
    const out = new Map(), taken = new Map(), sectors = [], later = [];
    for (let sx = 0; sx * SECTOR < cols; sx++) for (let sy = 0; sy * SECTOR < rows; sy++) {
      if (!walkable(sx, sy)) continue;
      const s = { sx, sy, zone: zoneOf(sx * SECTOR, sy * SECTOR).key, at: { x: (sx + 0.5) * SECTOR, y: (sy + 0.5) * SECTOR }, waiting: pairUp(sx, sy) }; // a sector's zone: its corner's
      s.near = doors.map((h) => ({ h, d: off(s, h) })).filter((n) => n.d <= HOME_FAR);
      (today(sx * SECTOR, sy * SECTOR) ? sectors : later).push(s);
    }
    sectors.push(...later);
    const free = (h) => (taken.get(h) ?? 0) < (h.kind === "house" ? HOUSE_HOMES : Math.min(FLAT_HOMES, 2 * h.floors));
    // Near before far, an empty house before a second home in one, then by the sector's first door: neighbours share a street.
    const pick = (s, list) => {
      let best = null, score = Infinity;
      for (const { h, d } of list) {
        if (!free(h)) continue;
        const v = (d > HOME_REACH ? 1e6 : 0) + (taken.get(h) ?? 0) * 1e4 + Math.hypot(h.c - s.at.x, h.r - s.at.y);
        if (v < score || (v === score && doorKey(h) < doorKey(best))) { best = h; score = v; }
      }
      return best;
    };
    const move = (s, slots, door) => {
      const unit = taken.get(door) ?? 0, mix = hash(1, doorKey(door), 0);
      taken.set(door, unit + 1);
      const back = door.kind === "house" && unit > 0 && door.floors < 2;
      const floor = door.floors < 2 ? 1 : door.kind === "flat" ? 2 + (mix + unit) % (door.floors - 1) : 1 + unit;
      const home = { ...door, floor, flat: unit + 1, unit, back, visitor: door.zone !== s.zone, residents: slots.map((slot) => personId(s.sx, s.sy, slot)) };
      for (const id of home.residents) out.set(id, home);
      s.at = { x: door.c, y: door.r };
    };
    // Their own neighbourhood first, everybody; only then whoever found no room there goes to another.
    for (const own of [true, false]) for (const s of sectors) {
      const list = own ? s.near.filter(({ h }) => h.zone === s.zone) : s.near;
      s.waiting = s.waiting.filter((slots) => {
        const door = pick(s, list);
        if (door) move(s, slots, door);
        return !door;
      });
    }
    // Sent away: a third to each of the other neighbourhoods, the door by a draw of their own.
    for (const s of sectors) for (const slots of s.waiting) {
      const id = personId(s.sx, s.sy, slots[0]), zones = AWAY.filter((z) => z !== s.zone), first = hash(5, id, 0) % zones.length;
      const open = doors.filter(free), draw = (list) => list.reduce((a, h) => !a || hash(6, id, doorKey(h)) < hash(6, id, doorKey(a)) ? h : a, null);
      const of = (zone) => open.filter((h) => h.zone === zone && today(h.c, h.r));
      const door = draw(zones.map((_, i) => of(zones[(first + i) % zones.length])).find((list) => list.length) ?? open);
      if (door) move(s, slots, door);
    }
    return out;
  }
  return (id) => (table ??= settle()).get(id) ?? null;
}

const inRect = (x, y) => (o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h;
const toSegment = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * k, y - ay - dy * k);
};

// `kinds`: main.js's cityKinds grid (without it, the ground alone: props do not block). `perSector`: how many people a sector has (citizens.mjs); `couple(idA, idB)`: whether those two may share a home.
export function createPlaces(map, { kinds: walk = cityKinds(map), perSector = 3, couple = () => true } = {}) {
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
    if (o.layer === "streets") streets.push({ name: o.name, x, y, w, h, pts: o.polyline?.map((p) => [x + p.x, y + p.y]) });
    else if (type === "door") {
      const { use, x0, y0, w: bw, h: bh } = o.properties, own = o.properties.name || o.name;
      if (Object.hasOwn(USES, use)) add(use, x0, y0, x0 + bw, y0 + bh, 0, own ? both(/^(el|la) /i.test(own) ? own : `${USES[use]} ${own}`, own) : NAMES[use]);
    } else if (type === "path") paths.push({ half: o.properties.width / 2, pts: o.polyline.map((p) => [x + p.x, y + p.y]) });
    else if (type === "stream") for (const p of o.polyline) add("stream", x + p.x, y + p.y, x + p.x, y + p.y, o.properties.width / 2);
    else if (type === "lake") add("lake", x + w / 2, y + h / 2, x + w / 2, y + h / 2, w / 2);
    else if (type === "statue") for (const b of patches(map, 5, [[Math.floor(x / CELL), Math.floor(y / CELL)]])) patch("plaza", b);
    else {
      if (type === "bridge") bridges.push(o);
      if (type === "jetty") jetties.push(o);
      const kind = PROP_KINDS[type] ?? type;
      if (Object.hasOwn(NAMES, kind)) add(kind, x, y, x + w, y + h);
    }
  }
  // Parks: the grass patches above the green suburb, which is grass all over.
  const green = [];
  for (let r = 0; r < Math.min(map.rows, ZONES.find((z) => z.key === "chico").from[1]); r++) for (let c = 0; c < map.cols; c++) green.push([c, r]);
  const parks = [];
  for (const b of patches(map, 2, green)) if (b.n >= PARK_CELLS) {
    patch("park", b);
    parks.push({ x: b.c0 * CELL, y: b.r0 * CELL, w: (b.c1 - b.c0 + 1) * CELL, h: (b.r1 - b.r0 + 1) * CELL });
  }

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

  const homes = frontDoors(map, walk, zoneOf), homeOf = settler(map, walk, zoneOf, homes, perSector, couple);
  const residents = (home) => home?.residents ?? [];
  // How people say where a home is, and its plate when the map carries one. What is not known is left out.
  function address(home) {
    const nth = (lang) => FLOORS[home.floor]?.[lang] ?? (lang === "es" ? `${home.floor}.º` : `${home.floor}th`);
    let what;
    if (home.kind === "flat") what = both(`un apartamento en el ${nth("es")} piso`, `a flat on the ${nth("en")} floor`);
    else {
      const storeys = STOREYS[home.floors] ?? (home.floors ? both(`de ${home.floors} pisos`, `${home.floors}-storey`) : null);
      const extra = home.pool ? both(" con piscina", " with a pool") : home.garden ? both(" con antejardín", " with a front garden") : both("", "");
      what = both(["la casa", home.colour?.es, storeys?.es].filter(Boolean).join(" ") + extra.es, ["the", home.colour?.en, storeys?.en, "house"].filter(Boolean).join(" ") + extra.en);
      if (home.back && (zonesByKey(home.zone)?.stratum ?? 0) >= GUEST_HOUSE) what = both(`la casita de huéspedes de ${what.es}`, `the guest house of ${what.en}`);
      else if (home.back) what = both(`una pieza al fondo de ${what.es}`, `a room at the back of ${what.en}`);
      else if (home.floor > 1) what = both(`el ${nth("es")} piso de ${what.es}`, `the ${nth("en")} floor of ${what.en}`);
    }
    const done = (where) => ({ text: both(`${what.es}, ${where.es}`, `${what.en}, ${where.en}`), plate: home.plate ?? null });
    if (home.shop && NAMES[home.shop]) return done(both(`encima ${de(NAMES[home.shop].es)}`, `above ${NAMES[home.shop].en}`));
    const hit = scan(home.x, home.y, Infinity).find((h) => REFERENCES.has(h.s.kind));
    if (!hit) return { text: what, plate: home.plate ?? null };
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

  return { zoneAt, whereIs, near, find, kinds, wayTo: (from, to) => wayTo(from, to, north), homes, homeOf, residents, address };
}
