// The owner's street stalls: the last pass, over the finished map, and it only adds. Own random stream.
// Plan: docs/superpowers/plans/2026-12-22-puestos-callejeros.md
import { KIND } from "../game/citizens.mjs";
import { createPlaces } from "../game/places.mjs";
import { walkKindsOf } from "./settle_people.mjs";
import { signArt } from "./street-names.mjs";

export const SELLS = ["ice-cream", "arepas", "wafers", "fruit", "coffee", "empanadas", "sweets", "flowers"]; // the sheet's order: the `variant`
const SIDEWALK = 1, GRASS = 2, PLAZA = 5, TREES = 6, OPEN = [SIDEWALK, GRASS, PLAZA, TREES];
const APART = 5, FROM_CART = 3, FROM_SPAWN = 4, JITTER = 3; // cells
const SELLER = { n: [0, -1], e: [1, 0], w: [-1, 0] }; // best first; the art is a front view, so people buy from below
const AROUND = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

// Where each stands: what it sells, the neighbourhood and what it is near; without the last, as far from the others as it can.
const WANTED = [
  ["ice-cream", "centro", "plaza"], ["flowers", "centro", "plaza"], ["wafers", "centro", "park"], ["fruit", "centro", "park"], ["sweets", "centro", "park"],
  ["coffee", "centro", "avenues"], ["empanadas", "centro", "avenues"], ["arepas", "centro", "avenues"],
  ["arepas", "centro"], ["fruit", "centro"], ["coffee", "centro"], ["sweets", "centro"], ["empanadas", "centro"], ["flowers", "centro"],
  ["flowers", "chapinero", "hospital"], ["fruit", "chapinero", "market"], ["arepas", "chapinero"], ["empanadas", "chapinero"], ["coffee", "chapinero"],
  ["ice-cream", "restrepo", "court"], ["fruit", "restrepo", "court"], ["arepas", "restrepo"], ["empanadas", "restrepo"], ["sweets", "restrepo"],
  ["coffee", "sancristobal", "health-post"], ["arepas", "sancristobal"], ["empanadas", "sancristobal"], ["fruit", "sancristobal"], ["sweets", "sancristobal"],
  ["ice-cream", "chico", "lake"], ["wafers", "chico", "lake"], ["sweets", "chico", "lake"], ["ice-cream", "chico"], ["flowers", "chico"],
];

// La Candelaria's: people work at them, so each keeps its cell, counted from the corner of the Plaza de Bolívar; the wafers are on the
// Plazuela del Chorro.
const KEPT = [["flowers", 13, 3], ["ice-cream", 13, 19], ["coffee", 23, 15], ["sweets", 21, 3], ["wafers", 8, -29], ["empanadas", 2, 14]];
const STREAM = -1775189916; // where the stream stood once La Candelaria, before it was redrawn, had taken its numbers: no other stall moves

// The map as game/kit/tiled.mjs loads it, as far as the game's own readers of it need.
export function loaded(tmj, tiles) {
  const props = (list = []) => Object.fromEntries(list.map((p) => [p.name, p.value])), W = tmj.width, H = tmj.height;
  const byId = new Map(tiles.map((t) => [t.id, props(t.properties)])), data = new Map(tmj.layers.filter((l) => l.data).map((l) => [l.name, l.data]));
  return {
    cols: W, rows: H, properties: props(tmj.properties), layers: tmj.layers,
    objects: tmj.layers.flatMap((l) => (l.objects ?? []).map((o) => ({ ...o, layer: l.name, w: o.width, h: o.height, properties: props(o.properties) }))),
    tileAt(name, c, r) {
      const gid = c < 0 || r < 0 || c >= W || r >= H ? 0 : data.get(name)[r * W + c] & 0xffff;
      return gid ? { id: gid - 1, properties: byId.get(gid - 1) ?? {} } : null;
    },
  };
}

// The cells a box touches.
export const cellsOf = (b) => { const list = []; for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) list.push([c, r]); return list; };
export const grow = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

// what no stall may touch: other art, rects with a use of their own, doors with the cells round their step (its people neither)
export function obstacles(objects, heads, { artBox, propBox }) {
  const art = [...heads], doors = [], trails = [], water = []; // the last two are circles, as the squares round them
  for (const o of objects) {
    const { type, x, y, w, h, properties: p } = o, line = (o.polyline ?? []).map((q) => [x + q.x, y + q.y]);
    if (type === "sign") { const { plate, post } = signArt(x, y, p.lines.split("|")); art.push(plate, post); }
    else if (type === "flag") art.push({ x: x - 2, y: y - 7, w: 19, h: 14 });
    else if (type === "door") doors.push(grow({ x: x - 16, y: y - 16, w: 32, h: 32 }, 32));
    else if (o.point) { if (propBox[type] && p.z === undefined) art.push(artBox(type, x, y)); }
    else if (o.layer === "civic" || ["wall", "booth", "pump", "stripe", "court", "bridge", "jetty", "statue-base"].includes(type) || (type === "patio" && p.surface !== "sidewalk")) art.push({ x, y, w, h });
    else if (type === "lake") water.push({ x, y, w, h });
    else if (o.layer === "props" && line.length) for (let i = 1; i < line.length; i++) for (let k = 0; k <= 8; k++) {
      const [cx, cy] = [0, 1].map((j) => line[i - 1][j] + (line[i][j] - line[i - 1][j]) * k / 8);
      (type === "stream" ? water : trails).push(grow({ x: cx, y: cy, w: 0, h: 0 }, p.width / 2));
    }
  }
  return { art, doors, trails, water };
}

// -> does anything of the list meet this box? By cell, as the lists are long.
export const indexed = (list, test) => {
  const at = new Map();
  for (const q of list) for (const [c, r] of cellsOf(q)) (at.get(r * 4096 + c) ?? at.set(r * 4096 + c, []).get(r * 4096 + c)).push(q);
  return (b) => cellsOf(b).some(([c, r]) => at.get(r * 4096 + c)?.some((q) => test(q, b)));
};

// city: what makeCity knows besides the map: { heads: the traffic lights' boxes, park, plaza, uses, bolivar, avenues: where El Dorado meets Carrera 30 }, in cells but for the heads.
export function stalls(seed, tmj, tiles, { heads, park, plaza, uses, bolivar, avenues }, { mulberry32, str, placer, artBox, hit, nearRect, propBox }) {
  const map = loaded(tmj, tiles), kinds = walkKindsOf(map), places = createPlaces(map, { kinds }), { cols: W, rows: H, objects } = map;
  const rnd = mulberry32(seed + STREAM), out = [], { put } = placer(rnd, out);
  const ground = (c, r) => map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r), walk = (c, r) => kinds[r * W + c] === KIND.WALK;
  const px = (b) => ({ x: b.x * 32, y: b.y * 32, w: b.w * 32, h: b.h * 32 }), inside = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

  const { art, doors, trails, water } = obstacles(objects, heads, { artBox, propBox });
  for (const h of places.homes) doors.push(grow({ x: h.c * 32, y: h.r * 32, w: 32, h: 32 }, 16), grow({ x: h.door.x, y: h.door.y, w: 0, h: 0 }, 32));
  const round = (q, b) => nearRect(q.x + q.w / 2, q.y + q.h / 2, b) < q.w / 2, onArt = indexed(art, hit), atDoor = indexed(doors, hit), onTrail = indexed(trails, round), wet = indexed(water.map((q) => grow(q, 6)), round);
  const middle = px({ x: bolivar.x + 5, y: bolivar.y + 4, w: bolivar.w - 10, h: bolivar.h - 8 }), areas = [park, plaza, ...uses.map((u) => u.lot)].map(px), gardens = uses.filter((u) => u.use === "garden").map((u) => px(u.lot));

  // everywhere people get to from the spawn
  const spawn = map.properties, reached = new Set([spawn.spawnRow * W + spawn.spawnCol]);
  for (const i of reached) for (const j of [i - 1, i + 1, i - W, i + W]) if (kinds[j] === KIND.WALK || kinds[j] === KIND.CROSS) reached.add(j);
  const free = (c, r) => walk(c, r) && reached.has(r * W + c);
  // a cell that can be taken without cutting off its neighbours: those people walk on hold together round it
  const spare = (c, r) => {
    if (!walk(c, r)) return true;
    const ring = AROUND.map(([x, y]) => walk(c + x, r + y)), gaps = ring.filter((on, i) => !on && ring[(i + 1) % 8]).length;
    return gaps <= 1;
  };
  // on a pavement, room to pass beside it: two cells across and three along
  const passable = (c, r) => ground(c, r) !== SIDEWALK || [[0, -1], [0, 1], [1, 0], [-1, 0]].some(([x, y]) =>
    [1, 2].every((d) => [-1, 0, 1].every((k) => walk(c + x * d + y * k, r + y * d + x * k) && [SIDEWALK, PLAZA].includes(ground(c + x * d + y * k, r + y * d + x * k)))));

  const spots = [], solid = propBox.stall.solid, carts = objects.filter((o) => o.type === "cart");
  // may its art and its people be here?
  const fits = (x, y, zone, work) => {
    const b = artBox("stall", x, y), foot = { x: x + solid[0], y: y + solid[1], w: solid[2], h: solid[3] };
    if (cellsOf(b).some(([i, j]) => !OPEN.includes(ground(i, j)) || (zone === "chico" && ground(i, j) === SIDEWALK)) || cellsOf(grow(b, 6)).some(([i, j]) => built(i, j))) return false;
    if (onArt(b) || work.some(atDoor) || hit(b, middle) || wet(b) || onTrail(foot)) return false;
    if (areas.some((a) => inside(a, x, y) && !(b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h)) || gardens.some((a) => inside(a, x, y))) return false;
    return !carts.some((o) => Math.hypot(o.x - x, o.y - y) < FROM_CART * 32);
  };
  for (let r = 2; r < H - 2; r++) for (let c = 2; c < W - 2; c++) {
    if (built(c, r) || !OPEN.includes(ground(c, r)) || !free(c, r + 1) || Math.hypot(c - spawn.spawnCol, r - spawn.spawnRow) < FROM_SPAWN || !passable(c, r) || !spare(c, r)) continue;
    const seller = Object.keys(SELLER).find((f) => free(c + SELLER[f][0], r + SELLER[f][1]));
    if (!seller) continue;
    const x = c * 32 + 16, zone = places.zoneAt(x, r * 32).key;
    if (zone === "candelaria") continue;
    const work = [[c, r], [c + SELLER[seller][0], r + SELLER[seller][1]], [c, r + 1]].map(([i, j]) => px({ x: i, y: j, w: 1, h: 1 }));
    const y = [10, 5, 0].map((dy) => r * 32 + dy).find((v) => fits(x, v, zone, work)); // its cart and its own point stay in the cell
    if (y === undefined) continue;
    spots.push({ c, r, x, y, zone, seller, cost: (seller === "n" ? 0 : 3) + (free(c - 1, r + 1) || free(c + 1, r + 1) ? 0 : 3) + rnd() * JITTER });
  }

  const middleOf = (b) => [b.x + b.w / 2, b.y + b.h / 2], one = (type) => objects.find((o) => o.type === type), cell = (o) => o && [o.x / 32, o.y / 32], public_ = (use) => cell(objects.find((o) => o.type === "door" && o.properties.use === use));
  const lake = water.reduce((a, b) => (b.w > a.w ? b : a));
  const near = { plaza: middleOf(plaza), park: middleOf(park), avenues, lake: middleOf(lake).map((v) => v / 32), court: cell(one("court")) };
  const gap = (a, b) => Math.hypot(a.c - b.c, a.r - b.r), placed = [];
  for (const [sells, dc, dr] of KEPT) {
    const c = bolivar.x + dc, r = bolivar.y + dr;
    placed.push({ c, r });
    put("stall", c * 32 + 16, r * 32 + 10, [str("sells", sells), str("seller", "n")], SELLS.indexOf(sells));
  }
  for (const [sells, zone, by] of WANTED) {
    const at = near[by] ?? (by && public_(by)); // another seed may have no such building
    const rank = (s) => s.cost + (at ? Math.hypot(s.c - at[0], s.r - at[1]) : -Math.min(40, ...placed.map((q) => gap(s, q))));
    const left = spots.filter((s) => s.zone === zone && placed.every((q) => gap(s, q) >= APART));
    if (!left.length) continue; // another seed may have less room there
    const s = left.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    placed.push(s);
    put("stall", s.x, s.y, [str("sells", sells), str("seller", s.seller)], SELLS.indexOf(sells));
  }
  return out;
}
