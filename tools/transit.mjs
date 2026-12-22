// TransmiKino on Avenida Carrera 30 (line K): its stations on the median and a portal at each end; and on Avenida Caracas (line B), whose
// kerb lanes are the buses' and whose cars all go the same way (`busway`, dir: that way, as in game/lanes.mjs): a stop on the pavement for
// each direction and a portal over each end. The last pass over the finished map: it only adds, takes no random numbers and changes no
// ground but the median's cells people stand on.
// Plans: docs/superpowers/plans/2026-12-22-transmikino.md and -caracas.md. What it looks like: game/stations.mjs; the buses: game/transit.mjs.
import { cellsOf, loaded, obstacles } from "./stalls.mjs";

const SIDEWALK = 1, LINE = "K", KERB_LINE = "B", SHELTER = 6, PLATFORM = 7, HALL = 8, CROSSING = 2; // cells: of a stop on the pavement, of a platform, of a portal's hall, which hides a bus of 6.4, of a crosswalk

export function transit(tmj, tiles, { trunk, down, mayo, dorado, heads }, { object, int, str, artBox, hit, propBox }) {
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

  // Line B. Its blocks: the stretches of the avenue between two crosswalks, as [first cell, last], where the pavements are two cells wide, so
  // that people walk past a stop. By the park in the north they are one: the line ends a block before it.
  const top = caracas.y / 32, ground = (c, r) => map.tileAt("ground", c, r)?.id, blocks = [], { art } = obstacles(objects, heads, { artBox, propBox });
  for (let c = caracas.x / 32; c < (caracas.x + caracas.w) / 32; c++) if (ground(c, top) === 0 && [-2, -1, 3, 4].every((k) => ground(c, top + k) === SIDEWALK)) { if (blocks.at(-1)?.[1] === c - 1) blocks.at(-1)[1] = c; else blocks.push([c, c]); }
  // sign: a street's plate as on the corners, for the roof: the sign atlas has no room for new ones.
  // On the kerb, a cell clear of the crosswalks, between what stands there: as near the middle as it goes, sooner not before a door.
  const kerb = (name, sign, [a, b], middle, side) => {
    const r = side === "s" ? top - 1 : top + 3, wall = side === "s" ? r - 1 : r + 1, free = [];
    for (let x = a + 1; x + SHELTER <= b; x++) if (!art.some((q) => hit(q, { x: x * 32, y: r * 32, w: SHELTER * 32, h: 32 }))) free.push([x, Math.abs(x + SHELTER / 2 - middle) + 2 * objects.filter((o) => o.type === "door" && Math.floor(o.y / 32) === wall && o.x > x * 32 && o.x < (x + SHELTER) * 32).length]);
    if (!free.length) throw new Error(`transit: no room for ${name}`);
    const [x] = free.reduce((p, q) => (q[1] < p[1] ? q : p)), line = [str("name", name), str("lines", KERB_LINE)];
    object(out, "station", x * 32, r * 32, SHELTER * 32, 32, [...line, str("road", side), str("sign", sign)], { name });
    // the point: by the kerb, which is where they look
    object(out, "stop", (x + SHELTER / 2) * 32, r * 32 + (side === "s" ? 28 : 4), 0, 0, [...line, str("kind", "transmikino"), str("wait", [x, r, SHELTER, 1].join())], { name, point: true });
  };
  // At an end only one stop, where the buses leave from: who arrives gets off there, once the bus has turned. The hall goes over the
  // whole avenue, a cell from the inner crosswalk; the cars drive through under it.
  const portal = (name, block, x, side) => {
    object(out, "portal", x * 32, top * 32, HALL * 32, 3 * 32, [str("name", name), str("lines", KERB_LINE), str("sign", caracas.properties.short)], { name });
    kerb(name, caracas.properties.short, block, x + HALL / 2, side);
  };
  const last = blocks.length - 1;
  portal("Portal Norte", blocks[0], blocks[0][1] - HALL, "n");
  // Two or three blocks apart, each named after the calle beside it that goes on down to line K.
  for (const i of [2, 5]) {
    const [a, b] = blocks[i], calle = down.find((s) => (s.x < a && s.x + s.w + CROSSING === a) || s.x === b + 1 + CROSSING), by = objects.find((o) => o.layer === "streets" && over(o, calle ? calle.x : a - CROSSING - 1, top - 1));
    for (const side of ["s", "n"]) kerb(`Caracas - ${by.name.replace("Avenida ", "")}`, by.properties.short, blocks[i], (a + b + 1) / 2, side);
  }
  portal("Portal Sur", blocks[last], blocks[last][0] + 1, "s");
  return { objects: out, cells, id: SIDEWALK };
}
