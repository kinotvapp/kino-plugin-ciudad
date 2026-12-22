// Where a point of the city is: its neighbourhood, side, ground and the landmarks around. Built once from the map; answers are computed when asked. Pure.
const CELL = 32, M = 3 / 32, BLOCK_M = 50, BLOCK = BLOCK_M / M; // 32 units = 3 m
const PARK_CELLS = 16; // smaller grass patches are not a park

const both = (es, en) => ({ es, en });
// In cells, first match wins: { from: [col, row], to: [col, row] (excluded) }. The borders of the old city run along streets.
const zone = (key, name, stratum, tone, about, from = [-Infinity, -Infinity], to = [Infinity, Infinity]) => ({ key, name, stratum, tone, about, from, to });
export const ZONES = [
  zone("ladera", both("La Ladera", "La Ladera"), 1, both("de vecinos que se ayudan", "neighbours who help each other"),
    both("Casas en la loma, levantadas por su propia gente y con la ciudad a la vista.", "Hillside homes built by their own people, with the whole city in view."), [163, -Infinity]),
  zone("lago", both("El Lago", "El Lago"), 6, both("tranquilo y muy verde", "quiet and very green"),
    both("Casas amplias, jardines y caminos junto al agua.", "Roomy houses, gardens and paths by the water."), [-Infinity, 107]),
  zone("cancha", both("La Cancha", "La Cancha"), 2, both("barrio de puertas abiertas", "a barrio of open doors"),
    both("Casas pegadas, patios con ropa al sol y la cancha donde se junta todo el mundo.", "Houses side by side, washing in the yards and the court where everybody meets."), [109, -Infinity]),
  zone("norte", both("El Norte", "El Norte"), 5, both("ordenado y sin afán", "tidy and unhurried"),
    both("Edificios cuidados, cafés y gente paseando el perro.", "Well-kept buildings, cafés and people walking their dogs."), undefined, [Infinity, 43]),
  zone("occidente", both("Occidente", "Occidente"), 3, both("trabajador y madrugador", "hard-working, early to rise"),
    both("Talleres, panaderías y familias de toda la vida.", "Workshops, bakeries and families who have always been there."), [-Infinity, 43], [39, 83]),
  zone("sur", both("El Sur", "El Sur"), 2, both("alegre y de mucho vecino", "cheerful and neighbourly"),
    both("Tiendas en cada cuadra, música y vecinos en la puerta.", "A shop on every block, music and neighbours at the door."), [-Infinity, 83]),
  zone("centro", both("El Centro", "El Centro"), 3, both("movido y ruidoso", "busy and noisy"),
    both("La plaza, los bancos, las ventas y gente de toda la ciudad.", "The plaza, the banks, the stalls and people from all over town.")),
];

const NAMES = {
  gasolinera: both("la bomba de gasolina", "the gas station"), cine: both("el cine", "the cinema"), drogueria: both("la droguería", "the drugstore"),
  panaderia: both("la panadería", "the bakery"), corrientazo: both("el corrientazo", "the set-lunch place"), tienda: both("la tienda", "the corner shop"),
  banco: both("el banco", "the bank"), taller: both("el taller", "the repair shop"), hospital: both("el hospital", "the hospital"),
  plaza: both("la plaza de la estatua", "the statue plaza"), park: both("el parque", "the park"), court: both("la cancha", "the court"),
  lake: both("el lago", "the lake"), stream: both("la quebrada", "the stream"), bridge: both("el puente", "the bridge"), jetty: both("el muelle", "the jetty"),
  playground: both("los juegos infantiles", "the playground"), gym: both("el gimnasio al aire libre", "the outdoor gym"),
};
const PROP_KINDS = { slide: "playground", swing: "playground" };
const DIRS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];
const GROUND = { 0: "street", 1: "sidewalk", 3: "crosswalk", 5: "plaza", 7: "alley" }; // grass, closed lawn and the rest: "park"

const zoneOfCell = (c, r) => ZONES.find((z) => c >= z.from[0] && r >= z.from[1] && c < z.to[0] && r < z.to[1]);

const NUMBERS = { es: ["", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"], en: ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"] };
const COMPASS = { north: "norte", south: "sur", east: "oriente", west: "occidente" };
const ES_DIR = { ...COMPASS, "north-east": "nororiente", "north-west": "noroccidente", "south-east": "suroriente", "south-west": "suroccidente" };

// From a point {x, y} to a landmark of near() or find().
export function wayTo(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const legs = [[Math.round(Math.abs(dy) / BLOCK), dy < 0 ? "north" : "south"], [Math.round(Math.abs(dx) / BLOCK), dx < 0 ? "west" : "east"]].filter(([n]) => n);
  if (!legs.length) return both(`aquí no más, hacia el ${ES_DIR[to.dir]}`, `just here, to the ${to.dir}`);
  return both(
    legs.map(([n, d], i) => `${NUMBERS.es[n] || n}${i ? "" : n === 1 ? " cuadra" : " cuadras"} al ${COMPASS[d]}`).join(" y "),
    legs.map(([n, d], i) => `${NUMBERS.en[n] || n}${i ? "" : n === 1 ? " block" : " blocks"} ${d}`).join(" and "),
  );
}

// "cerca de" + "el ..." must contract to "cerca del ...".
export const nearPhrase = ({ name }) => both(`cerca de ${name.es}`.replace(/^cerca de el /, "cerca del "), `near ${name.en}`);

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

export function createPlaces(map) {
  // A spot is a rect grown by radius `rad`.
  const spots = [], paths = [], bridges = [], jetties = [];
  const add = (kind, x0, y0, x1 = x0, y1 = y0, rad = 0) => spots.push({ kind, x0, y0, x1, y1, rad });
  const patch = (kind, b) => add(kind, b.c0 * CELL, b.r0 * CELL, (b.c1 + 1) * CELL, (b.r1 + 1) * CELL);

  for (const o of map.objects) {
    const { type, x, y, w = 0, h = 0 } = o;
    if (type === "path") paths.push({ half: o.properties.width / 2, pts: o.polyline.map((p) => [x + p.x, y + p.y]) });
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
  for (let r = 0; r < Math.min(map.rows, ZONES[1].from[1]); r++) for (let c = 0; c < map.cols; c++) green.push([c, r]);
  for (const b of patches(map, 2, green)) if (b.n >= PARK_CELLS) patch("park", b);

  const kinds = [...new Set(spots.map((s) => s.kind))];

  // The closest spot of each kind (or of `only`), nearest first. shortcut: a scan of every spot (a few hundred); a coarse grid if the map grows a lot.
  function scan(x, y, max, only) {
    const best = new Map();
    for (const s of spots) {
      if (only && s.kind !== only) continue;
      const px = x < s.x0 ? s.x0 : x > s.x1 ? s.x1 : x, py = y < s.y0 ? s.y0 : y > s.y1 ? s.y1 : y;
      const d = Math.max(0, Math.hypot(px - x, py - y) - s.rad);
      if (d > max) continue;
      const b = best.get(s.kind);
      if (!b || d < b.d) best.set(s.kind, { s, d, px, py });
    }
    return [...best.values()].sort((a, b) => a.d - b.d);
  }
  function landmark(x, y, { s, d, px, py }) {
    let dx = px - x, dy = py - y;
    if (!d) { dx = (s.x0 + s.x1) / 2 - x; dy = (s.y0 + s.y1) / 2 - y; } // inside it: towards its middle
    else if (s.rad) { const k = d / (d + s.rad); px = x + dx * k; py = y + dy * k; } // the shore, not the centre
    return {
      kind: s.kind, name: NAMES[s.kind], x: px, y: py, metres: Math.round(d * M),
      blocks: d ? Math.round(Math.abs(px - x) / BLOCK) + Math.round(Math.abs(py - y) / BLOCK) : 0,
      dir: DIRS[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8], zone: zoneOfCell(Math.floor(px / CELL), Math.floor(py / CELL)).key,
    };
  }
  const near = (x, y, n = 3, max = 480) => scan(x, y, max).slice(0, n).map((h) => landmark(x, y, h));
  const find = (kind, x, y) => { const [h] = scan(x, y, Infinity, kind); return h ? landmark(x, y, h) : null; };

  const zoneAt = (x, y) => zoneOfCell(Math.floor(x / CELL), Math.floor(y / CELL));
  const third = (v, size, low, high) => v < size / 3 ? low : v >= size * 2 / 3 ? high : "";
  const sideAt = (x, y) => [third(y, map.rows * CELL, "north", "south"), third(x, map.cols * CELL, "west", "east")].filter(Boolean).join("-") || "centre";

  const inRect = (x, y) => (o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h;
  const onSegment = (x, y, [ax, ay], [bx, by], half) => {
    const dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - dx * k, y - ay - dy * k) <= half;
  };
  function onAt(x, y) {
    if (bridges.some(inRect(x, y))) return "bridge";
    if (jetties.some(inRect(x, y))) return "jetty";
    const id = map.tileAt("ground", Math.floor(x / CELL), Math.floor(y / CELL))?.id;
    if (id === 2 && paths.some((p) => p.pts.some((a, i) => i && onSegment(x, y, p.pts[i - 1], a, p.half)))) return "path";
    return GROUND[id] ?? "park";
  }
  const whereIs = (x, y) => ({ zone: zoneAt(x, y), side: sideAt(x, y), on: onAt(x, y), near: near(x, y) });

  return { zoneAt, whereIs, near, find, kinds, wayTo };
}
