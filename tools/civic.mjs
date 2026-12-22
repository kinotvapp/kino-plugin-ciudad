// The public buildings: police, hospital, schools, market, health post. Runs after the avenues, takes no random numbers.
// Plan: docs/superpowers/plans/2026-12-22-edificios-y-candelaria.md, part A. What the parts look like: game/civic.mjs, which
// paints the door in the middle of the main block's front, and only on a front "n" or "s".
import { CITY_AT, OLD } from "./layout.mjs";

const SIDEWALK = 1, GRASS = 2, PLAZA = 5, TREES = 6, LOT = 7;
const [CX, CY] = CITY_AT, STYLE = 2;

export function civic({ ground, bld, pieces, uses, down, trunk, dorado, joinsHill }, { width: W, object, int, str, rect, put, artBox, hit, gidOf, gone }) {
  const at = (c, r) => r * W + c, cells = ({ x, y, w, h }) => Array.from({ length: w * h }, (_, i) => [x + i % w, y + Math.floor(i / w)]);
  const out = [], doors = [];
  const walk = (c, r) => ground[at(c, r)] === SIDEWALK && !bld[at(c, r)], is = (b, ...ids) => cells(b).every(([c, r]) => ids.includes(ground[at(c, r)]) && !bld[at(c, r)]);
  const fill = (b, id) => { for (const [c, r] of cells(b)) ground[at(c, r)] = id; };
  // parts: [part, x, y, w, h, floors]; the main block first
  const build = (use, name, front, parts) => {
    for (const [part, x, y, w, h, floors] of parts) {
      const b = { x, y, w, h };
      if (floors) for (const [c, r] of cells(b)) { ground[at(c, r)] = SIDEWALK; bld[at(c, r)] = gidOf(floors, STYLE); }
      else fill(b, part === "hall" ? PLAZA : LOT);
      object(out, use, x * 32, y * 32, w * 32, h * 32, [str("part", part), int("floors", floors), str("front", front)], { name });
    }
    const [, x, y, w, h] = parts[0];
    doors.push({ b: { x, y, w, h }, face: front, use, name, cell: [x + (w >> 1), front === "n" ? y - 1 : y + h] });
  };
  // the place nearest to `want` that passes `fit`, null if there is none within 40 cells
  const nearest = ([c0, r0], fit) => {
    let best = null;
    for (let r = r0 - 40; r <= r0 + 40; r++) for (let c = c0 - 40; c <= c0 + 40; c++) {
      const d = Math.hypot(c - c0, r - r0);
      if ((!best || d < best.d) && c > 1 && r > 1 && fit(c, r)) best = { c, r, d };
    }
    return best;
  };
  const cover = (b, surface) => rect("cover", { x: b.x * 32, y: b.y * 32, w: b.w * 32, h: b.h * 32 }, [str("surface", surface)]);

  // On the corner of El Dorado and Carrera 30, seen from both: the tower on that corner. A path two cells wide leads to the door.
  {
    const x = dorado + 6, y = trunk.y - 11, yard = { x, y: y + 5, w: 12, h: 3 }, path = { x: x + 5, y: y + 5, w: 2, h: 3 };
    build("police", "Estación Central de Policía", "s", [["main", x, y, 12, 5, 4], ["tower", x, y + 3, 2, 2, 6], ["forecourt", yard.x, yard.y, yard.w, yard.h, 0]]);
    fill(path, SIDEWALK);
    const top = yard.y * 32, bay = (k, type) => put(type, (x + k) * 32 + 16, top + (type === "patrol" ? 30 : 18));
    for (const b of [{ x, y: yard.y, w: 5, h: 3 }, { x: x + 7, y: yard.y, w: 5, h: 3 }]) cover(b, "asphalt");
    for (const k of [2, 3, 4, 7, 8, 9, 10, 11]) rect("stripe", { x: (x + k) * 32 - (k === 7 ? 0 : 1), y: top + 2, w: 2, h: 54 }, []);
    bay(1, "patrol-moto"); for (const k of [2, 4, 7, 8, 10]) bay(k, "patrol"); bay(11, "patrol-moto"); // the flag pole has the first cell
    for (const k of [0, 11]) put("lamp", (x + k) * 32 + 16, top + 72);
  }
  // Below Chapinero, on Carrera 17
  {
    const x = down[0].x - 18, y = CY + OLD.SOUTH + 4;
    fill({ x, y: y - 1, w: 16, h: 1 }, SIDEWALK);
    build("hospital", "Hospital Kino", "n", [["main", x, y, 8, 4, 4], ["wing", x + 8, y, 4, 4, 3], ["helipad", x + 12, y, 4, 4, 2]]);
  }

  // Lots of the old centre: what stood there goes, but for what still fits beside the building.
  const take = (use, sides) => {
    const i = uses.findIndex((u) => u.use === use && u.lot.w >= 5 && u.lot.h >= 5 && sides(u.lot.faces));
    if (i < 0) return null; // shortcut: another seed may have no such lot and goes without; only the committed map needs them all
    const [{ lot }] = uses.splice(i, 1), inside = (o) => o.x >= lot.x * 32 && o.x < (lot.x + lot.w) * 32 && o.y >= lot.y * 32 && o.y < (lot.y + lot.h) * 32;
    return { ...lot, front: lot.faces.includes("n") && use === "site" ? "n" : lot.faces.includes("s") ? "s" : "n", stuff: pieces.city.props.filter(inside) };
  };
  const aside = (f) => /[ew]/.test(f) && /[ns]/.test(f);
  const site = take("site", aside), food = take("food", aside);
  if (site) {
    for (const o of site.stuff) gone.add(o);
    const n = site.front === "n", { x, y, w, h } = site;
    build("school", "Colegio del Centro", site.front, [["main", x, n ? y : y + h - 3, w, 3, 3], ["yard", x, n ? y + 3 : y, w, h - 3, 0]]);
  }
  if (food) {
    const { x, y, w, h, front } = food, s = front === "s", left = food.faces.includes("e"), row = s ? y + 3 : y;
    for (const o of food.stuff) if (o.type !== "patio") gone.add(o);
    build("market", "Plaza de Mercado", front, [["main", left ? x : x + w - 2, row, 2, h - 3, 2], ["hall", x, s ? y : y + h - 3, w, 3, 0]]);
    const rest = { x: (left ? x + 2 : x) * 32, y: row * 32, w: (w - 2) * 32, h: (h - 3) * 32 }, taken = [];
    for (const o of food.stuff.filter((q) => q.point)) {
      const b = artBox(o.type, 0, 0);
      spot: for (let py = rest.y; py + b.h <= rest.y + rest.h; py += 4) for (let px = rest.x; px + b.w <= rest.x + rest.w; px += 4) {
        const q = { x: px, y: py, w: b.w, h: b.h };
        if (taken.some((t) => hit(t, q))) continue;
        taken.push(q); put(o.type, px + b.w / 2, py + b.h / 2, [], o.properties[0]?.value);
        break spot;
      }
    }
  }

  // The corner of Restrepo's park, by the crossing: from the pitch to the park's right edge, then up.
  {
    const court = pieces.city.props.find((o) => o.type === "court"), row = court.y / 32 + 2;
    let c = (court.x + court.width) / 32 + 1, r = row;
    while (ground[at(c + 1, row)] === GRASS) c++;
    while (ground[at(c, r - 1)] === GRASS) r--;
    build("police-post", "CAI Restrepo", "n", [["main", c - 1, r, 2, 2, 1]]);
    put("patrol-moto", (c - 1) * 32 - 12, r * 32 + 18);
  }

  // San Cristóbal: clearings, so that no house moves. Each search starts at the place of the committed map.
  const lawn = (b) => is(b, TREES, LOT), street = (c, r) => walk(c, r) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => [0, 3].includes(ground[at(c + dx, r + dy)]));
  const hill = CX + OLD.HILL, [upper, lower] = joinsHill;
  const school = nearest([hill + 7, lower + 4], (c, r) => c > hill + 6 && r === lower + 4 && is({ x: c, y: r, w: 7, h: 7 }, TREES) && lawn({ x: c, y: r - 1, w: 7, h: 1 }) && cells({ x: c, y: r - 2, w: 7, h: 1 }).every(([i, j]) => walk(i, j)));
  if (school) {
    const { c: x, r: y } = school;
    fill({ x, y: y - 1, w: 7, h: 1 }, SIDEWALK);
    build("school", "Colegio San Cristóbal", "n", [["main", x, y, 7, 3, 2], ["wing", x + 5, y + 3, 2, 4, 2], ["yard", x, y + 3, 5, 4, 0]]);
  }
  const post = nearest([CX + 208, CY + 23], (c, r) => c > hill + 12 && lawn({ x: c, y: r, w: 3, h: 3 }) && (street(c + 3, r + 2) || street(c - 1, r + 2)));
  if (post) {
    fill({ x: post.c, y: post.r + 2, w: 3, h: 1 }, SIDEWALK);
    build("health-post", "Puesto de Salud San Cristóbal", "s", [["main", post.c, post.r, 3, 2, 1]]);
  }
  const cai = nearest([hill + 12, upper - 3], (c, r) => c > hill + 6 && lawn({ x: c - 1, y: r, w: 3, h: 2 }) && street(c, r + 2) && street(c + 1, r + 2));
  if (cai) {
    build("police-post", "CAI San Cristóbal", "s", [["main", cai.c, cai.r, 2, 2, 1]]);
    put("patrol-moto", cai.c * 32 - 14, (cai.r + 1) * 32 + 14);
  }
  return { objects: out, doors };
}
