// TransmiKino on Avenida Carrera 30: its stations on the median and a portal at each end; and Avenida Caracas, whose kerb lanes
// are the buses' and whose cars all go the same way (`busway`, dir: that way, as in game/lanes.mjs). The last pass over the finished map: it
// only adds, takes no random numbers and changes no ground but the median's cells people stand on.
// Plan: docs/superpowers/plans/2026-12-22-transmikino.md. What it looks like: game/stations.mjs; the buses: game/transit.mjs.
import { cellsOf, loaded } from "./stalls.mjs";

const SIDEWALK = 1, LINE = "K", PLATFORM = 7, HALL = 8, CROSSING = 2; // cells: of a platform, of a portal's hall, which hides a bus of 6.4, of a crosswalk

export function transit(tmj, tiles, { trunk, down, mayo, dorado }, { object, int, str, propBox }) {
  const map = loaded(tmj, tiles), { objects } = map, mid = trunk.y + 2, out = [], cells = [];
  const over = (o, c, r) => c * 32 >= o.x && c * 32 < o.x + o.w && r * 32 >= o.y && r * 32 < o.y + o.h;
  const police = objects.find((o) => o.type === "police"), barrio = (c) => objects.find((o) => o.type === "barrio" && over(o, c, mid)).name;
  const street = (c) => objects.find((o) => o.layer === "streets" && over(o, c, trunk.y - 1)).name.replace("Avenida ", "");
  const solid = new Set(objects.filter((o) => o.point && propBox[o.type]?.solid && o.properties.z === undefined).flatMap((o) => { const [x, y, w, h] = propBox[o.type].solid; return cellsOf({ x: o.x + x, y: o.y + y, w, h }).map(String); }));
  const take = (from, n) => { for (let c = from; c < from + n; c++) { if (solid.has(`${c},${mid}`)) throw new Error(`transit: something stands on ${c},${mid}`); cells.push(mid * map.cols + c); } };
  // gate: the side of the crosswalk, where people come in. They wait on the stop's cell and on beyond it, `wait` (x, y, w, h in
  // cells): never on the refuge or by the turnstiles, where the others walk. One cell wide, so the far end fills first.
  const add = (type, name, gate, b, from, n) => {
    const line = [str("name", name), str("lines", LINE)];
    object(out, type, b.x * 32, b.y * 32, b.w * 32, b.h * 32, [...line, str("gate", gate)], { name });
    const wait = [str("kind", "transmikino"), str("wait", [gate === "w" ? from : from - n + 1, mid, n, 1].join())];
    object(out, "stop", from * 32 + 16, mid * 32 + 16, 0, 0, [...line, ...wait], { name, point: true });
  };

  // The portals: the cell by the crosswalk is open to the sky, the hall goes over both busways.
  const west = trunk.x + down.find((s) => s.x === trunk.x).w + CROSSING, east = mayo.x - CROSSING - 1;
  take(west, HALL + 1); take(east - HALL, HALL + 1);
  add("portal", `Portal ${barrio(west)}`, "w", { x: west + 1, y: mid - 1, w: HALL, h: 3 }, west + 1, HALL);
  // One station at every other crossing, on the side that leaves more room to the others. El Dorado's goes first: it is the police's.
  const used = [west + HALL / 2, east - HALL / 2], sites = [];
  for (const s of down.filter((q) => q.x !== trunk.x).sort((a, b) => (b.x === dorado) - (a.x === dorado) || a.x - b.x)) {
    const sides = [[s.x + s.w + CROSSING, "w"], [s.x - CROSSING - PLATFORM, "e"]], room = ([x]) => Math.min(...used.map((u) => Math.abs(u - x - PLATFORM / 2)));
    const [x, gate] = s.x === dorado ? sides[police && police.x / 32 < dorado ? 1 : 0] : sides.reduce((a, b) => (room(b) > room(a) ? b : a));
    used.push(x + PLATFORM / 2);
    sites.push([s.x === dorado && police ? "Policía Central" : street(s.x), gate, x]);
  }
  for (const [name, gate, x] of sites.sort((a, b) => a[2] - b[2])) {
    take(x, PLATFORM);
    add("station", name, gate, { x, y: mid, w: PLATFORM, h: 1 }, gate === "w" ? x + 1 : x + PLATFORM - 2, PLATFORM - 1);
  }
  add("portal", `Portal ${street(mayo.x)}`, "e", { x: east - HALL, y: mid - 1, w: HALL, h: 3 }, east - 1, HALL);
  // West: the cars on it are on the move for more of the time than going east (measured), and the rest of the city does not mind.
  const caracas = objects.find((o) => o.layer === "streets" && o.name === "Avenida Caracas");
  object(out, "busway", caracas.x, caracas.y, caracas.w, caracas.h, [int("dir", 3)], { name: caracas.name });
  return { objects: out, cells, id: SIDEWALK };
}
