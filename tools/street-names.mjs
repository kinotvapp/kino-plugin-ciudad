// Names the streets of the finished map and hands out plates, doors and corner signs. No random stream: all derived from
// positions, so the pass changes no cell and no older object. Plan: docs/superpowers/plans/2026-12-22-nomenclatura.md
// North is the LEFT of the screen (the map's property `north`): calles run up-down on it, carreras left-right. Only names follow
// that; sides and faces ("n" = up) stay in screen terms, as cells do.

import { plateWidth } from "../game/city-art.mjs";
import { PLATE_H, POST_W, POST_DROP } from "../game/houses.mjs";
import { buildLanes } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { headCorner } from "../game/light-cull.mjs";
import { QUARTER } from "./candelaria.mjs";
import { CANVAS, CENTRO, CITY_AT, OLD } from "./layout.mjs";

const ASPHALT = 0, SIDEWALK = 1, GRASS = 2, CROSSWALK = 3, WATER = 4, PLAZA = 5, TREES = 6, LOT = 7;
const SIDES = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
// The whole numbering: calles grow to the left, from the city's first one on the right; carreras grow downwards, from its first one
// at the top. An avenue uses up the number of its place. ring: what the sides of the Circunvalar count as at a crossing.
// CHICO: the calle its ring's right side counts as; its own calles go on from there and the left side is the last. Its top and
// bottom count as the carreras just outside the joining ones.
const FIRST = { calle: 10, carrera: 10 }, RING = { w: 18, e: 9, n: 9 }, CHICO = 19;
// The neighbourhoods: together their rects [col, row, cols, rows] tile the map. One name may have several.
const [CX] = CITY_AT, column = (name, from, to, estrato, afueras) => ({ name, rect: [from, 0, to - from, CANVAS.H], estrato, afueras });
const [QX, , QW, QH] = QUARTER, below = (name, from, to, ...more) => ({ ...column(name, from, to, ...more), rect: [from, QH, to - from, CANVAS.H - QH] });
export const BARRIOS = [
  column("Chicó", 0, CX - 4, 6, true),
  column("Chapinero", CX - 4, QX, 4, false), below("Chapinero", QX, CENTRO, 4, false),
  { name: "La Candelaria", rect: QUARTER, estrato: 3, afueras: false },
  below("Centro", CENTRO, CX + 107, 3, false),
  below("Restrepo", CX + 107, QX + QW, 2, false), column("Restrepo", QX + QW, CX + OLD.HILL, 2, false),
  column("San Cristóbal", CX + OLD.HILL, CANVAS.W, 1, true),
];
const PARKS = ["del Lago", "de los Pinos", "del Guayacán", "de los Cauchos", "del Sauce", "de las Acacias", "del Cerezo", "de los Alisos",
  "del Roble", "de las Orquídeas", "de los Nogales", "del Arrayán", "de los Urapanes", "de las Magnolias", "del Sietecueros",
  "de la Quebrada", "del Puente"]; // the loop, the zone's footpaths, the two over the creek
const STAIRS = ["de la Virgen", "del Reloj", "de la Cruz", "del Tanque", "de las Flores", "del Mirlo", "de la Capilla", "del Cielo",
  "de la Loma", "del Sol", "de la Luna", "del Pozo", "de la Escuela", "del Aljibe", "de la Niebla", "del Farol", "de los Gatos",
  "del Molino", "de la Cometa", "del Panadero", "de la Abuela", "del Viento", "de la Cumbre", "del Colibrí"];
// La Candelaria's lanes, in the manner of the old street names
const LANES = `del Embudo|de las Culebras|de la Fatiga|del Silencio|de la Cara de Perro|del Agua Vieja|del Cajoncito|de la Pajarera|de las Brujas|del Coliseo|de la Rosa|del Arco
de la Toma|de los Chorritos|de la Peña|del Divorcio|del Camarín|de la Moneda|de los Plateros|de las Beatas|del Duende|de la Carbonera|del Violín|de los Suspiros|de la Sal|del Farolero
del Trueno|de la Tinaja|de las Tejas|del Estudiante|de la Chicha|del Boticario|de la Botica Vieja|del Campanario|de los Balcones|del Sombrerero|de la Herradura|del Virrey|de los Poetas|de la Ventana
del Rosal|de la Guitarra|del Relámpago|de las Velas|del Tejedor|de la Alcancía|del Caracol|de los Tres Pesos|del Chocolate|de las Almojábanas|del Bargueño|del Tintero|de la Celosía|del Alférez
de la Clavellina|del Portón|de la Mantilla|del Sereno|de los Arrieros|de la Ruana Vieja|del Candil|de la Tertulia|del Zapatero|de la Alacena|del Ajedrez|de las Totumas
del Agua Nueva|de la Mula Herrada|del Escribano|de las Hierbas|del Cedazo|de la Cometa Azul|del Florero|de los Santiguados|del Cerrojo|de la Espina|del Maestro|de las Paces`.split(/[|\n]/);
const NAMES = `La Esperanza|El Mirador|La Alegría|El Progreso|La Unión|El Porvenir|La Paz|El Paraíso|La Aurora|El Recreo|La Fe|El Refugio
La Gloria|El Descanso|La Perla|El Triunfo|La Ilusión|El Encanto|La Fortuna|El Edén|La Dicha|El Cariño|La Amistad|El Consuelo
La Bondad|El Amparo|La Victoria|El Rocío|La Libertad|El Diamante|La Armonía|El Lucero|La Pradera|El Nogal|La Colina|El Arrayán
La Cascada|El Manantial|La Floresta|El Jazmín|La Violeta|El Clavel|La Azucena|El Girasol|La Margarita|El Lirio|La Hortensia|El Romero
La Begonia|El Geranio|La Camelia|El Tulipán|La Dalia|El Nardo|La Menta|El Laurel|La Palma|El Sauce|La Ceiba|El Guadual
La Mora|El Curubo|La Feijoa|El Lulo|La Uchuva|El Mango|La Guayaba|El Limonar|La Naranja|El Durazno|La Breva|El Tomillo
La Mirla|El Turpial|La Paloma|El Canario|La Alondra|El Azulejo|La Tórtola|El Copetón|La Garza|El Jilguero|La Golondrina|El Búho
La Estrella|El Arcoíris|La Brisa|El Alba|La Neblina|El Amanecer|La Llovizna|El Ocaso|La Luz|El Lindero|La Cima|El Balcón
La Terraza|El Solar|La Huerta|El Jardín|La Plazuela|El Zaguán|La Fonda|El Trapiche|La Cabaña|El Molino|La Acequia|El Pesebre
La Vega|El Vergel|La Sabana|El Páramo|La Arboleda|El Bosque|La Rivera|El Remanso|La Ladera|El Peñón|La Roca|El Cerrito
La Montaña|El Valle|La Cañada|El Llano|La Meseta|El Sendero|La Vereda|El Atajo|La Travesía|El Rincón|La Esquina|El Portal
La Ronda|El Carmen|La Encarnación|El Rosario|La Milagrosa|El Socorro|La Merced|El Sagrario|La Trinidad|El Belén|La Cruz|El Calvario
La Serena|El Sosiego|La Ternura|El Abrazo|La Sonrisa|El Saludo|La Minga|El Convite|La Verbena|El Bambuco|La Cumbia|El Porro
La Guabina|El Tiple|La Chirimía|El Currulao|La Múcura|El Sombrero|La Ruana|El Fogón|La Arepa|El Tinto|La Panela|El Cacao
La Cosecha|El Semillero|La Siembra|El Retoño|La Espiga|El Maizal|La Orquídea|El Frailejón|La Bromelia|El Helecho|La Guadua|El Aliso
La Acacia|El Roble|La Magnolia|El Cedro|La Araucaria|El Caucho|La Yarumera|El Yarumo|La Nutria|El Venado|La Ardilla|El Conejo
La Cigarra|El Grillo|La Luciérnaga|El Colibrí|La Mariposa|El Cucarrón|La Libélula|El Sapito|La Rana|El Gallito|La Lechuza|El Gavilán`.split(/[|\n]/);

// The boxes a sign draws: its plates stack up from half a plate under the point, the post runs down from it.
export const signArt = (x, y, lines) => {
  const w = Math.max(...lines.map(plateWidth)), h = lines.length * PLATE_H;
  return { plate: { x: x - w / 2, y: y + PLATE_H / 2 - h, w, h }, post: { x: x - POST_W / 2, y, w: POST_W, h: POST_DROP } };
};
const grow = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const touches = (a, b, gap = 0) => a.x - gap < b.x + b.w && b.x < a.x + a.w + gap && a.y - gap < b.y + b.h && b.y < a.y + a.h + gap;

export function nameCity({ width: W, height: H, ground, bld, flipped, shops, houses, props, lots, way, winding, alleyCells, chico, joins, quarter, avenues, publics, propBox }) {
  const at = (c, r) => r * W + c, inMap = (c, r) => c >= 0 && r >= 0 && c < W && r < H;
  const road = (c, r) => inMap(c, r) && !flipped.has(at(c, r)) && !bld[at(c, r)] && (ground[at(c, r)] === ASPHALT || ground[at(c, r)] === CROSSWALK);
  const walk = (c, r) => inMap(c, r) && !bld[at(c, r)] && ground[at(c, r)] === SIDEWALK;
  const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
  // runs of consecutive numbers as [first, length]
  const bands = (list) => list.reduce((out, v) => { const l = out.at(-1); if (l && v === l[0] + l[1]) l[1]++; else out.push([v, 1]); return out; }, []);

  // Streets: the full-length bands of the city; the outer ones are the ring, but for the south street, which has a number, and the right side, which is Primera de Mayo.
  const [cx, cy] = CITY_AT, [zx, zy] = chico, { trunk, down, mayo, foot } = avenues;
  const [west, ...ns] = bands(range(cx, mayo.x).filter((c) => range(cy + 5, cy + OLD.SOUTH).every((r) => road(c, r))));
  const [north, ...ew] = bands(range(cy, cy + OLD.SOUTH + 2).filter((r) => range(cx + 5, cx + OLD.CITY_W - 5).every((c) => road(c, r)))), south = ew.at(-1);
  const ringX0 = west[0], ringX1 = mayo.x + mayo.w, ringY0 = north[0], ringY1 = south[0] + south[1];
  const streets = []; // {name, type, short, number?, cross?, x, y, w, h, flat} in cells
  const street = (name, type, short, x, y, w, h, more = {}) => streets.push({ name, type, short, x, y, w, h, flat: w >= h, ...more });
  const ring = (side, x, y, w, h) => street("Avenida Circunvalar", "avenida", "CIRCUNVALAR", x, y, w, h, { cross: RING[side] });
  ring("w", ringX0, ringY0, west[1], ringY1 - ringY0);
  // Primera de Mayo took the ring's right side and made it wider: metres on the streets it meets still count from the old cells (at)
  const end = trunk.y + trunk.h, at_ = { x: mayo.x, w: 2 };
  const reach = (x, y0) => ([foot.edge, foot.back, trunk.x].includes(x) ? foot.low + 2 : down.some((s) => s.x === x) ? end : y0); // the calles that go on down
  const primera = (x, y, w, h, late) => street("Avenida Primera de Mayo", "avenida", "AV 1 DE MAYO", x, y, w, h, { cross: RING.e, at: at_, late });
  primera(ringX1 - 2, ringY0, 2, mayo.y - ringY0); primera(mayo.x, mayo.y, mayo.w, mayo.h, true);
  ring("n", ringX0, ringY0, ringX1 - ringX0, north[1]);
  ns.reverse().forEach(([x, w], i) => {
    const number = FIRST.calle + i, s = w > 2 ? ["Avenida El Dorado", "avenida", "AV EL DORADO"] : [`Calle ${number}`, "calle", `CL ${number}`];
    street(...s, x, ringY0, w, reach(x, ringY1) - ringY0, { number, cross: number });
  });
  const dirt = way[1][0]; // where the two connectors of the hillside meet its dirt street
  const zoneX0 = zx + 3, zoneX1 = zx + OLD.CITY_W - 3, zoneY0 = zy + OLD.SOUTH, zoneY1 = zoneY0 + OLD.CHICO_H, joined = [];
  ew.forEach(([y, h], i) => {
    const number = FIRST.carrera + i, over = range(ringX1, dirt).every((c) => road(c, y)), on = joins.some((j) => j.y === y), x = on ? zoneX1 - 2 : ringX0;
    if (on) joined.push(number);
    const s = h > 2 ? ["Avenida Caracas", "avenida", "AV CARACAS"] : [`Carrera ${number}`, "carrera", `KR ${number}`];
    street(...s, x, y, (over ? dirt + 2 : ringX1) - x, h, { number, cross: number });
  });
  const inner = bands(range(zoneX0 + 2, zoneX1 - 2).filter((c) => range(zoneY0 + 2, zoneY1 - 2).every((r) => road(c, r)))).reverse();
  const avenue = (cross, x, y, w, h) => street("Avenida Chicó", "avenida", "AV CHICO", x, y, w, h, { cross });
  avenue(CHICO, zoneX1 - 2, zoneY0, 2, zoneY1 - zoneY0); avenue(CHICO + inner.length + 1, zoneX0, zoneY0, 2, zoneY1 - zoneY0);
  avenue(joined[0] - 1, zoneX0, zoneY0, zoneX1 - zoneX0, 2); avenue(joined.at(-1) + 1, zoneX0, zoneY1 - 2, zoneX1 - zoneX0, 2);
  inner.forEach(([x, w], i) => {
    const number = CHICO + 1 + i;
    street(`Calle ${number}`, "calle", `CL ${number}`, x, zoneY0, w, reach(x, zoneY1) - zoneY0, { number, cross: number });
  });
  street("Avenida Carrera 30", "avenida", "AV KR 30", trunk.x, trunk.y, trunk.w, trunk.h, { number: 30, cross: 30, late: true });
  street("Carrera 31", "carrera", "KR 31", foot.edge, foot.low, ringX1 - foot.edge, 2, { number: 31, cross: 31, late: true });
  street("Carrera 31", "carrera", "KR 31", trunk.x, foot.low, foot.back + 2 - trunk.x, 2, { number: 31, cross: 31, late: true });
  street("Calle 9", "calle", "CL 9", ringX1 - 2, end, 2, foot.low + 2 - end, { number: 9, cross: 9, late: true });

  // Straight pieces of a 2-wide way, each with the distance along the street where it starts.
  const course = (name, type, short, pts) => {
    let gone = 0;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], flat = y0 === y1;
      street(name, type, short, Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 2, Math.abs(y1 - y0) + 2, { along: gone, back: flat ? x1 < x0 : y1 < y0, flat });
      gone += Math.abs(x1 - x0) + Math.abs(y1 - y0);
    }
  };
  // the winding street's corners, run into the ring at both ends
  const turns = winding.slice(1, -1).map(([x, y, w, h], i) => (h > w ? [[x, winding[i][1]], [x, winding[i + 2][1]]] : [[winding[i][0], y], [winding[i + 2][0], y]]));
  course("Diagonal del Lago", "diagonal", "DG LAGO", [[zoneX0, winding[0][1]], ...turns.flat(), [zoneX1 - 2, winding.at(-1)[1]]]
    .filter((p, i, a) => !i || String(p) !== String(a[i - 1])));
  course("Transversal de la Loma", "transversal", "TV LOMA", way.slice(1, -1));
  // La Candelaria's: its up-down stretches bear the name of the calle they run on from, or the nearest one's
  for (const { carrera, ...b } of quarter.streets) {
    if (carrera) { street(`Carrera ${carrera}`, "carrera", `KR ${carrera}`, b.x, b.y, b.w, b.h, { number: carrera, cross: carrera, late: true }); continue; }
    const { name, type, short, number } = streets.filter((s) => s.type === "calle").reduce((p, q) => (Math.abs(q.x - b.x) < Math.abs(p.x - b.x) ? q : p));
    street(name, type, short, b.x, b.y, b.w, b.h, { number, cross: number, late: true });
  }
  const roads = [...streets];

  // Alleys: straight runs of 3 or more, longest first; a run next to a parallel one already named adds nothing.
  const alley = new Set([...alleyCells].filter((i) => walk(i % W, Math.floor(i / W))));
  const stairs = new Set(props.filter((o) => o.type === "cover" && o.properties.some((p) => p.value === "stairs"))
    .flatMap((o) => range(o.y / 32, (o.y + o.height) / 32).flatMap((r) => range(o.x / 32, (o.x + o.width) / 32).map((c) => at(c, r)))));
  const owner = new Map(), runs = [];
  const take = (cells, flat) => {
    const run = { cells, flat, x: cells[0] % W, y: Math.floor(cells[0] / W), w: flat ? cells.length : 1, h: flat ? 1 : cells.length };
    runs.push(run);
    for (const i of cells) if (!owner.has(i)) owner.set(i, run);
  };
  // shorter bits take the name of the run they touch; one that touches none is a run of its own
  const spread = (cells) => { const todo = [...owner.keys()].filter((i) => cells.has(i)); for (const i of todo) for (const j of [i - 1, i + 1, i - W, i + W]) if (cells.has(j) && !owner.has(j)) { owner.set(j, owner.get(i)); todo.push(j); } };
  const divide = (cells) => {
    const lines = [], first = runs.length;
    for (const flat of [true, false]) {
      const step = flat ? 1 : W;
      for (const i of [...cells].sort((a, b) => a - b)) {
        if (cells.has(i - step)) continue;
        const line = [];
        for (let j = i; cells.has(j); j += step) line.push(j);
        if (line.length >= 3) lines.push({ line, flat });
      }
    }
    lines.sort((a, b) => b.line.length - a.line.length || a.line[0] - b.line[0]);
    for (const { line, flat } of lines) {
      const across = flat ? W : 1;
      if (line.filter((i) => !owner.has(i) && ![i - across, i + across].some((j) => owner.get(j)?.flat === flat)).length >= 3) take(line, flat);
    }
    spread(cells);
    for (const i of cells) if (!owner.has(i)) { take([i], true); spread(cells); }
    return runs.splice(first).sort((a, b) => a.y - b.y || a.x - b.x);
  };
  const pick = (list, k) => { if (!list[k]) throw new Error("street-names: out of alley names"); return list[k]; };
  const label = (run, name, type, short, more = {}) => { Object.assign(run, { run: true, name, type, short, along: 0 }, more); runs.push(run); streets.push(run); };
  let nextStair = 0, nextName = 0;
  for (const run of divide(alley)) {
    const up = run.cells.filter((i) => stairs.has(i)).length * 2 > run.cells.length;
    const base = up && nextStair < STAIRS.length ? STAIRS[nextStair++] : pick(NAMES, nextName++);
    label(run, `${up ? "Escaleras" : "Callejón"} ${base}`, up ? "escalera" : "callejon", plain(base));
  }
  // La Candelaria's squares go by their frame, its top side first
  for (const { name, short, cells } of quarter.squares) {
    const top = Math.min(...cells.map((i) => Math.floor(i / W)));
    take(cells.filter((i) => Math.floor(i / W) === top).sort((a, b) => a - b), true);
    spread(new Set(cells));
    for (const i of cells) alley.add(i);
    label(runs.pop(), name, "callejon", short, { late: true });
  }
  divide(quarter.lanes).forEach((run, k) => label(run, `Calle ${pick(LANES, k)}`, "callejon", plain(LANES[k]), { late: true }));
  for (const i of quarter.lanes) alley.add(i);
  // the bits, merged row by row
  const bits = [...owner].filter(([i, run]) => !run.cells.includes(i)).sort((a, b) => a[0] - b[0]);
  for (let k = 0; k < bits.length; k++) {
    const [i, run] = bits[k];
    let n = 1;
    while (bits[k + 1]?.[0] === i + n && bits[k + 1][1] === run && (i + n) % W) { n++; k++; }
    streets.push({ name: run.name, type: run.type, short: run.short, late: run.late, x: i % W, y: Math.floor(i / W), w: n, h: 1 });
  }

  // Plates. A building is a rect in cells; its street is what lies past its door.
  const under = (c, r) => roads.filter((s) => c >= s.x && c < s.x + s.w && r >= s.y && r < s.y + s.h);
  const onStreet = (c, r, face) => {
    if (alley.has(at(c, r))) return runs.find((q) => q.flat === (face === "n" || face === "s") && q.cells.includes(at(c, r))) ?? owner.get(at(c, r));
    const [dx, dy] = SIDES[face];
    for (let k = 0; k <= 8; k++) {
      const x = c + dx * k, y = r + dy * k;
      if (!road(x, y)) continue;
      const here = under(x, y);
      return here.find((s) => s.flat === !dx) ?? here[0];
    }
    return null;
  };
  const nearest = (c, r) => {
    for (let d = 1; d < 12; d++) for (let y = r - d; y <= r + d; y++) for (let x = c - d; x <= c + d; x++) {
      if (alley.has(at(x, y))) return owner.get(at(x, y));
      if (road(x, y) && under(x, y)[0]) return under(x, y)[0];
    }
    throw new Error(`street-names: no street near ${c},${r}`);
  };
  // the cells just outside side `f` of a building
  const beside = (b, f) => SIDES[f][0] ? range(b.y, b.y + b.h).map((r) => [f === "w" ? b.x - 1 : b.x + b.w, r]) : range(b.x, b.x + b.w).map((c) => [c, f === "n" ? b.y - 1 : b.y + b.h]);
  // Where one stands before a house's painted door: the walkway straight ahead over the front garden, or by a short way round.
  const doorstep = (b, front, garage) => {
    const [dx, dy] = SIDES[front], open = (c, r) => inMap(c, r) && !bld[at(c, r)] && ground[at(c, r)] !== WATER, tread = (c, r) => open(c, r) && [SIDEWALK, GRASS, PLAZA].includes(ground[at(c, r)]);
    const col = dx ? (dx > 0 ? b.x + b.w : b.x - 1) : Math.floor(b.x + b.w / (garage ? 4 : 2)), row = dx ? Math.floor(b.y + b.h / 2) : dy > 0 ? b.y + b.h : b.y - 1;
    for (let k = 0; k < 5 && open(col + k * dx, row + k * dy); k++) if (tread(col + k * dx, row + k * dy)) return [col + k * dx, row + k * dy];
    if (!open(col, row)) return null;
    const ways = [[col, row, 0]], seen = new Set([at(col, row)]);
    for (const [c, r, far] of ways) {
      if (tread(c, r)) return [c, r];
      if (far < 5) for (const [x, y] of [[c + dx, r + dy], dx ? [c, r - 1] : [c - 1, r], dx ? [c, r + 1] : [c + 1, r], [c - dx, r - dy]]) if (open(x, y) && !seen.has(at(x, y))) { seen.add(at(x, y)); ways.push([x, y, far + 1]); }
    }
    return null;
  };
  // the streets whose cells lie nearest to that spot, by name: the alley it is in, else those whose sidewalk it is
  const nearStreets = (c, r) => {
    const found = new Map();
    for (let d = 0; d < 8 && !found.size; d++) for (let y = r - d; y <= r + d; y++) for (let x = c - d; x <= c + d; x++) {
      const i = at(x, y), list = alley.has(i) ? [...runs.filter((q) => q.cells.includes(i)), owner.get(i)] : road(x, y) ? under(x, y) : [];
      for (const s of list) if (!found.has(s.name)) found.set(s.name, s);
    }
    return found;
  };
  const jobs = []; // one per plate: {late, raw metres, even side, head, set}
  const address = (b, s, [x, y], set, late = 0) => { // [x, y]: the door in cells; late: later ones never take a number from an older plate: 1 the corrected ones, 2 the towers, 3 La Candelaria, 4 the public buildings
    const even = s.flat ? b.y + b.h / 2 > s.y + s.h / 2 : b.x + b.w / 2 < s.x + s.w / 2; // below a flat one (west), left of the others (north)
    if (s.along !== undefined) { // numbered along the street from its start
      const t = s.flat ? x - s.x : y - s.y, len = s.flat ? s.w : s.h; // along a course the corners are the centres of their 2x2
      const gone = s.run ? Math.max(0, Math.min(len, t)) : s.along + Math.max(-1, Math.min(len - 1, s.back ? len - 1 - t : t - 1));
      jobs.push({ set, late, even, raw: Math.max(0, gone) * 3, head: `${s.name} # `, pad: 1 });
      return;
    }
    const crossings = roads.filter((q) => q.cross !== undefined && q.flat !== s.flat && touches(q, s)).map((q) => {
      const after = s.flat ? q.x > x : q.y > y, { x: x0, w } = q.at ?? q;
      return { n: q.cross, after, d: s.flat ? (after ? x0 - x : x - x0 - w) : (after ? q.y - y : y - q.y - q.h) };
    });
    // the nearest corner on each side of the door, then the lower number of the two
    const corner = [true, false].map((side) => crossings.filter((q) => q.after === side).sort((a, b) => a.d - b.d)[0]).filter(Boolean).sort((a, b) => a.n - b.n)[0];
    jobs.push({ set, late, even, raw: Math.max(0, corner.d) * 3, head: `${s.name} # ${corner.n}-`, pad: 2 });
  };

  const str = (name, value) => ({ name, type: "string", value });
  const int = (name, value) => ({ name, type: "int", value });
  const prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
  const cellRect = (o) => ({ x: o.x / 32, y: o.y / 32, w: o.width / 32, h: o.height / 32 });
  const housePlate = (o, late) => {
    const b = cellRect(o), front = prop(o, "front");
    // the front, unless only another side has a walkway (hillside houses)
    const face = [front, ..."nswe"].find((f) => beside(b, f).every(([c, r]) => walk(c, r))) ?? front;
    const cells = beside(b, face), [c, r] = cells[cells.length >> 1], [dx, dy] = SIDES[face];
    let k = 0; // a suburb or barrio front may look over a yard: go on to the walkway
    while (k < 6 && !walk(c + dx * k, r + dy * k)) k++;
    const s = (k < 6 && onStreet(c + dx * k, r + dy * k, face)) || nearest(c, r), set = (plate) => o.properties.push(str("plate", plate));
    // A side that touches another street's sidewalk is not where the door is: the painted one, on the front, decides.
    const spot = doorstep(b, front, prop(o, "garage")), here = spot && nearStreets(...spot);
    if (!here || here.has(s.name)) { address(b, s, dx ? [dx > 0 ? b.x + b.w : b.x, b.y + b.h / 2] : [b.x + b.w / 2, dy > 0 ? b.y + b.h : b.y], set, late); return; }
    const own = onStreet(...spot, front);
    address(b, own && here.has(own.name) ? own : here.values().next().value, /[ew]/.test(front) ? [front === "e" ? b.x + b.w : b.x, b.y + b.h / 2] : [b.x + b.w / 2, front === "s" ? b.y + b.h : b.y], set, late || 1);
  };
  for (const o of houses) housePlate(o, prop(o, "style") === "tower" ? 2 : 0);

  // Doors: every lot and shop of the old city that touches a sidewalk.
  const buildings = new Map(lots.map((l) => [`${l.x},${l.y},${l.w},${l.h}`, { x: l.x, y: l.y, w: l.w, h: l.h }]));
  for (const o of shops.filter((s) => s.type !== "pump" && s.x < (cx + OLD.HILL) * 32)) { // the hillside's two are houses already
    const b = cellRect(o);
    buildings.set(`${b.x},${b.y},${b.w},${b.h}`, { ...b, shop: o.type, faces: prop(o, "faces") });
  }
  const doors = [], used = new Set();
  for (const b of buildings.values()) {
    const open = Object.fromEntries([..."nsew"].map((f) => [f, beside(b, f).filter(([c, r]) => walk(c, r) && !used.has(at(c, r)))]));
    const walkable = [..."nsew"].filter((f) => open[f].length);
    if (!walkable.length) continue;
    const awning = walkable.filter((f) => b.faces?.includes(f)), len = (f) => (SIDES[f][0] ? b.h : b.w);
    const face = (awning.length ? awning : walkable).sort((p, q) => len(q) - len(p) || open[q].length - open[p].length)[0];
    const [c, r] = open[face][open[face].length >> 1];
    used.add(at(c, r));
    const door = { x: c * 32 + 16, y: r * 32 + 16, b, face };
    doors.push(door);
    address(b, onStreet(c, r, face) ?? nearest(c, r), [c + 0.5, r + 0.5], (plate) => { door.plate = plate; });
  }

  for (const o of quarter.houses) housePlate(o, 3);
  for (const [late, list] of [[3, quarter.doors], [4, publics]]) for (const { b, face, use, name, cell: [c, r] } of list) {
    const door = { x: c * 32 + 16, y: r * 32 + 16, b, face, use, name, late };
    doors.push(door);
    address(b, onStreet(c, r, face) ?? nearest(c, r), [c + 0.5, r + 0.5], (plate) => { door.plate = plate; }, late);
  }

  // Unique over the whole map: the parity of its side first, then the next free number of it.
  const taken = new Set();
  let moved = 0;
  for (const j of [...jobs].sort((a, b) => a.late - b.late || a.raw - b.raw)) {
    let n = Math.round(j.raw);
    if ((n % 2 === 0) !== j.even) n += j.raw < n && n > 0 ? -1 : 1;
    const plate = () => j.head + String(n).padStart(j.pad, "0");
    if (taken.has(plate())) moved++;
    while (taken.has(plate())) n += 2;
    taken.add(plate());
    j.set(plate());
  }

  // Signs: one per junction of differently named streets, then the starts of the long ways and of a few alleys.
  const boxes = []; // art and solids already standing
  for (const o of props) {
    const p = propBox[o.type];
    if (o.point && p && prop(o, "z") === undefined) boxes.push({ x: o.x - p.w / 2, y: o.y - p.h / 2, w: p.w, h: p.h });
    else if (o.type === "wall" || o.type === "booth") boxes.push({ x: o.x, y: o.y, w: o.width, h: o.height });
  }
  for (const o of shops) if (o.type === "pump") boxes.push({ x: o.x, y: o.y, w: o.width, h: o.height });
  const cellsUnder = (b) => range(Math.floor(b.y / 32), Math.ceil((b.y + b.h) / 32)).flatMap((r) => range(Math.floor(b.x / 32), Math.ceil((b.x + b.w) / 32)).map((c) => [c, r]));
  // walls lean outward on screen, the taller the more
  const nearWall = (plate) => cellsUnder(grow(plate, 6)).some(([c, r]) => bld[at(c, r)] && hit(grow(plate, 6), { x: c * 32, y: r * 32, w: 32, h: 32 }));
  // The traffic lights' heads (20 u, their shadow 4 more south-east), where main.js puts them.
  const heads = buildSignals(buildLanes(W, H, road), W, H, (c, r) => ground[at(c, r)] === CROSSWALK).junctions.flatMap((J) => {
    const cs = J.cells.map((k) => k.c), rs = J.cells.map((k) => k.r);
    return J.approaches.map((a) => {
      const h = headCorner(Math.min(...cs) * 32, Math.min(...rs) * 32, (Math.max(...cs) + 1) * 32, (Math.max(...rs) + 1) * 32, a.dir, 24, 32, walk);
      return { x: h.x - 10, y: h.y - 10, w: 24, h: 24 };
    });
  });
  const signs = [], STEPS = [0, -8, 8, -14, 14, 2, 6, 10, -16, 15]; // where in its cell a sign may stand
  const stand = (cells, text, late, ok = walk) => {
    for (const [c, r] of cells) {
      if (!ok(c, r)) continue;
      for (const dy of STEPS) for (const dx of STEPS) {
        const x = c * 32 + 16 + dx, y = r * 32 + 16 + dy, { plate, post } = signArt(x, y, text);
        // stop bars are drawn over everything, so a plate never hangs over the road
        if (nearWall(plate) || cellsUnder(plate).some(([i, j]) => road(i, j)) || cellsUnder(post).some(([i, j]) => bld[at(i, j)])) continue;
        // the long lists last: the search is long where nothing fits
        if (heads.some((q) => hit(grow(q, 4), plate)) || boxes.some((q) => hit(q, plate) || hit(q, post))) continue;
        boxes.push(plate, post);
        signs.push({ x, y, lines: text.join("|"), late });
        return true;
      }
    }
    return false;
  };
  const junctions = [];
  for (const [i, a] of roads.entries()) for (const b of roads.slice(i + 1)) {
    if (a.name === b.name || !touches(a, b)) continue;
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), box = { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y };
    let j = junctions.find((q) => touches(q, box, 1));
    if (!j) junctions.push(j = { ...box, on: [] });
    else {
      const x0 = Math.min(j.x, x), y0 = Math.min(j.y, y);
      Object.assign(j, { w: Math.max(j.x + j.w, x + box.w) - x0, h: Math.max(j.y + j.h, y + box.h) - y0, x: x0, y: y0 });
    }
    j.on.push(a, b);
  }
  const older = new Set(roads.filter((s) => !s.late).map((s) => s.name));
  for (const j of junctions) {
    // one street each way where three names meet
    const flat = j.on.find((s) => s.flat), up = j.on.find((s) => !s.flat && s.name !== flat?.name);
    const text = flat && up ? [flat.short, up.short] : [...new Set(j.on.map((s) => s.short))].slice(0, 2);
    const cells = [];
    // every sidewalk cell round the four corners, the near ones first; the heads rule keeps the lights clear
    for (let dy = 0; dy <= 6; dy++) for (let dx = 0; dx <= 6; dx++) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      cells.push([sx < 0 ? j.x - 1 - dx : j.x + j.w + dx, sy < 0 ? j.y - 1 - dy : j.y + j.h + dy, dx + dy]);
    }
    cells.sort((a, b) => a[2] - b[2]);
    stand(cells, text, j.on.some((s) => !older.has(s.name))); // where nothing fits, the junction goes without
  }
  const roadside = (s) => range(6, 30).flatMap((k) => {
    const t = (s.flat ? s.x : s.y) + (s.back ? (s.flat ? s.w : s.h) - 1 - k : k);
    return s.flat ? [[t, s.y - 1], [t, s.y + s.h]] : [[s.x - 1, t], [s.x + s.w, t]];
  });
  for (const [type, text] of [["diagonal", "DEL LAGO"], ["transversal", "DE LA LOMA"]]) {
    stand(roadside(roads.find((s) => s.type === type)), [text]);
  }
  // few: the sign atlas has eleven rows, of six short lines or three long ones; the city's 39 lines take nine
  for (const [mine, most] of [[runs.filter((run) => !run.late), 6], [runs.filter((run) => run.late), quarter.signs]]) {
    let alleys = 0;
    for (const run of mine.sort((a, b) => b.cells.length - a.cells.length)) {
      if (alleys === most) break;
      // on the alley, or on the yard or lawn beside it
      const cells = run.cells.map((i) => [i % W, Math.floor(i / W)]);
      const around = cells.flatMap(([c, r]) => [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]]);
      const yard = (c, r) => walk(c, r) || (!bld[at(c, r)] && (ground[at(c, r)] === TREES || ground[at(c, r)] === LOT));
      if (run.short.length <= 12 && stand([...cells, ...around], [run.short], run.late, yard)) alleys++;
    }
  }

  // Objects in map form, ids still to be given.
  const newer = new Set(); // La Candelaria's, the avenues' and the public buildings': numbered after all the older objects
  const object = (type, x, y, w, h, properties, extra = {}, late = false) => { const o = { id: 0, name: "", type, x, y, width: w, height: h, rotation: 0, visible: true, ...extra, properties }; if (late) newer.add(o); return o; };
  const paths = props.filter((o) => o.type === "path");
  return {
    moved, late: newer, heads,
    barrios: BARRIOS.map(({ name, rect: [c, r, w, h], estrato, afueras }) => object("barrio", c * 32, r * 32, w * 32, h * 32, [int("estrato", estrato), { name: "afueras", type: "bool", value: afueras }], { name })),
    signs: signs.map((s) => object("sign", s.x, s.y, 0, 0, [str("lines", s.lines)], { point: true }, s.late)),
    doors: doors.map(({ x, y, b, face, plate, use, name, late }) => object("door", x, y, 0, 0, [str("plate", plate), int("x0", b.x * 32), int("y0", b.y * 32), int("w", b.w * 32), int("h", b.h * 32), str("face", face), ...(b.shop ? [str("shop", b.shop)] : []), ...(use ? [str("use", use), str("name", name)] : [])], { point: true }, late)),
    streets: [
      ...streets.map((s) => object(s.type, s.x * 32, s.y * 32, s.w * 32, s.h * 32, [...(s.number ? [int("number", s.number)] : []), str("short", s.short)], { name: s.name }, s.late)),
      ...paths.map((p, i) => object("paseo", p.x, p.y, 0, 0, [str("short", plain(PARKS[i]))], { name: `Paseo ${PARKS[i]}`, polyline: p.polyline })),
    ],
  };
}
