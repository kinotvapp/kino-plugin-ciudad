// San Cristóbal's ring street: crosswalks over it, and the stops of the feeder bus to come (map layer `transit`, as tools/transit.mjs').
// Runs last, over the finished map: it only adds. No random numbers. Plan: docs/superpowers/plans/2026-12-22-buses-san-cristobal.md
import { KIND } from "../game/citizens.mjs";
import { createPlaces } from "../game/places.mjs";
import { walkKindsOf } from "./settle_people.mjs";
import { cellsOf, indexed, loaded, obstacles } from "./stalls.mjs";

const ASPHALT = 0, SIDEWALK = 1, CROSSWALK = 3, TREES = 6, LOT = 7, APRON = 0x80000000;
// By their cells with seed 7: by the bakery, by the court, by the lower alleys of the west side, by the corner shop. Another seed's nearest ones.
const CROSSINGS = [[362, 73], [390, 132], [362, 194], [388, 194]];
// The plan's stops, but for (361,191), across the street from (364,188), and (391,116), round the corner from (378,120): the same doors.
// (390,93) is here a little lower: round it there is only room before front doors, and further up it would be next to the first.
const STOPS = [[385, 68], [389, 95], [378, 120], [382, 179], [364, 188]];
const STRAIGHT = 4, FROM_PARKED = 3, ALLEY = 6, REACH = 12, WAIT = 2; // cells: of street on both sides of a crosswalk; from a parked car; what an alley at both ends is worth; how far a stop may move; where people wait
const BAR = { w: 8, every: 16, inset: 4 }; // px: the paint of a crosswalk, as in city-art.mjs
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function sancris(tmj, tiles, { heads }, { object, str, artBox, hit, propBox }) {
  const map = loaded(tmj, tiles), kinds = walkKindsOf(map), { cols: W, objects } = map, raw = tmj.layers.find((l) => l.name === "ground").data;
  const id = (c, r) => map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r), walk = (c, r) => kinds[r * W + c] === KIND.WALK;
  const within = (o, c, r) => c * 32 >= o.x && c * 32 < o.x + o.w && r * 32 >= o.y && r * 32 < o.y + o.h;
  const ring = objects.filter((o) => o.type === "transversal"), road = (c, r) => id(c, r) === ASPHALT && !(raw[r * W + c] & APRON) && !built(c, r);
  const x0 = Math.min(...ring.map((o) => o.x)) / 32, x1 = Math.max(...ring.map((o) => o.x + o.w)) / 32, y0 = Math.min(...ring.map((o) => o.y)) / 32, y1 = Math.max(...ring.map((o) => o.y + o.h)) / 32;
  const cross = new Map(), paved = new Set(), paint = [], stops = [], signs = [];

  // the crosswalks: 2 x 2 cells of a straight stretch that goes up and down, pavement at both ends
  const lamps = objects.filter((o) => o.type === "streetlamp").map((o) => [Math.floor((o.x + (o.properties.variant ? -1 : 1) * (propBox.streetlamp.w / 2 - 5.5)) / 32), Math.floor((o.y + 21) / 32)]);
  const parked = objects.filter((o) => o.type === "parked").map((o) => [Math.floor(o.x / 32), Math.floor(o.y / 32)]), over = [];
  for (let r = y0 + STRAIGHT; r < y1 - STRAIGHT - 1; r++) for (let c = x0; c < x1 - 1; c++) {
    const rows = [r, r + 1];
    if (!ring.some((o) => within(o, c, r)) || !Array.from({ length: 2 * STRAIGHT + 2 }, (_, k) => r - STRAIGHT + k).every((y) => road(c, y) && road(c + 1, y) && !road(c - 1, y) && !road(c + 2, y))) continue;
    if (!rows.every((y) => walk(c - 1, y) && id(c - 1, y) === SIDEWALK && walk(c + 2, y) && id(c + 2, y) === SIDEWALK)) continue;
    if (lamps.some(([x, y]) => x > c - 3 && x < c + 4 && y > r - 2 && y < r + 3) || parked.some(([x, y]) => x > c - 2 && x < c + 3 && y > r - FROM_PARKED - 1 && y < r + FROM_PARKED + 2)) continue;
    over.push({ c, r, alone: rows.some((y) => walk(c - 2, y)) && rows.some((y) => walk(c + 3, y)) ? 0 : ALLEY });
  }
  for (const [c, r] of CROSSINGS) {
    const far = (s) => Math.hypot(s.c - c, s.r - r) + s.alone, s = over.filter((q) => ![...cross.keys()].some((i) => Math.abs((i % W) - q.c) < 8 && Math.abs(Math.floor(i / W) - q.r) < 20)).reduce((a, b) => (far(b) < far(a) ? b : a));
    for (const [x, y] of [[s.c, s.r], [s.c + 1, s.r], [s.c, s.r + 1], [s.c + 1, s.r + 1]]) cross.set(y * W + x, CROSSWALK);
    // the street's earth lies over the ground's own stripes
    for (let k = 0; k < 64 / BAR.every; k++) object(paint, "stripe", s.c * 32 + BAR.inset + k * BAR.every, s.r * 32 + BAR.inset, BAR.w, 64 - 2 * BAR.inset);
  }

  // The stops. The pavement is one cell wide, so people wait on two cells of their own behind it, paved for that where nothing stands.
  const { art, doors, water } = obstacles(objects, heads, { artBox, propBox }), taken = indexed([...art, ...water], hit);
  // nor between a front door and the pavement: whoever lives there would step out onto it
  for (const h of createPlaces(map, { kinds }).homes) { const x = Math.min(h.x, h.door.x), y = Math.min(h.y, h.door.y); doors.push({ x, y, w: Math.abs(h.x - h.door.x) || 1, h: Math.abs(h.y - h.door.y) || 1 }); }
  const atDoor = indexed(doors, hit), cell = (c, r) => ({ x: c * 32, y: r * 32, w: 32, h: 32 }), soft = (c, r) => [TREES, LOT].includes(id(c, r)) && !built(c, r);
  const kerb = (c, r) => walk(c, r) && id(c, r) === SIDEWALK && SIDES.some(([x, y]) => road(c + x, r + y) && ring.some((o) => within(o, c + x, r + y)));
  const nearCross = (c, r) => [...cross.keys()].some((i) => Math.hypot((i % W) - c, Math.floor(i / W) - r) < 3);
  const names = objects.filter((o) => ["callejon", "escalera"].includes(o.type) && o.w);
  for (const [c0, r0] of STOPS) {
    let best = null;
    for (let r = r0 - REACH; r <= r0 + REACH; r++) for (let c = c0 - REACH; c <= c0 + REACH; c++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const bay = Array.from({ length: WAIT }, (_, k) => [c + k * dx, r + k * dy]);
      if (!bay.every(([x, y]) => soft(x, y) && !taken(cell(x, y)) && !atDoor(cell(x, y)) && !nearCross(x, y)) || !bay.some(([i, j]) => SIDES.some(([x, y]) => kerb(i + x, j + y)))) continue;
      const box = { x: c * 32, y: r * 32, w: dx ? 64 : 32, h: dx ? 32 : 64 }, clear = (b, ok) => !taken(b) && cellsOf(b).every(([x, y]) => ok(x, y));
      // a roof over them, or else a sign beside them
      const roof = [box.x + box.w / 2, box.y + box.h - propBox["shelter-wood"].h / 2], mine = (x, y) => soft(x, y) || bay.some(([i, j]) => i === x && j === y);
      const post = clear(artBox("shelter-wood", ...roof), mine) ? null : [[c - 1, r], [c + dx + 1, r + dy], [c, r - 1], [c + dx, r + dy + 1]].find(([x, y]) => soft(x, y) && !atDoor(cell(x, y)) && clear(artBox("stop-sign", x * 32 + 16, y * 32 + 16), soft));
      if (!post && !clear(artBox("shelter-wood", ...roof), mine)) continue;
      const cost = Math.hypot(c - c0, r - r0) + (post ? 3 : 0) + (dx ? 0 : 2) + bay.filter(([x, y]) => id(x, y) === LOT).length;
      if (!best || cost < best.cost) best = { c, r, dx, bay, box, roof, post, cost };
    }
    if (!best) throw new Error(`sancris: no room for a stop by ${c0},${r0}`);
    const { c, r, dx, bay, roof, post } = best, first = bay.find(([x, y]) => SIDES.some(([i, j]) => kerb(x + i, y + j)));
    const by = (o) => Math.hypot(Math.max(o.x / 32 - c, c - (o.x + o.w) / 32 + 1, 0), Math.max(o.y / 32 - r, r - (o.y + o.h) / 32 + 1, 0));
    const { name } = names.filter((o) => !stops.some((s) => s.name === o.name)).reduce((a, b) => (by(b) < by(a) ? b : a));
    for (const [x, y] of bay) { paved.add(y * W + x); object(signs, "patio", x * 32, y * 32, 32, 32, [str("surface", "sidewalk")]); } // over what earth lies on the yards
    object(stops, "stop", first[0] * 32 + 16, first[1] * 32 + 16, 0, 0, [str("name", name), str("lines", "Alimentador"), str("kind", "bus"), str("wait", [c, r, dx ? WAIT : 1, dx ? 1 : WAIT].join())], { name, point: true });
    if (post) object(signs, "stop-sign", post[0] * 32 + 16, post[1] * 32 + 16, 0, 0, [{ name: "variant", type: "int", value: 0 }], { point: true });
    else object(signs, "shelter-wood", ...roof, 0, 0, [], { point: true });
  }
  return { cells: new Map([...cross, ...[...paved].map((i) => [i, SIDEWALK])]), objects: [...paint, ...signs], stops };
}
