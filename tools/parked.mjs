// Vehicles parked in the streets: a pass over the finished map that only adds. Own random stream. Where one may stand so that the
// others get past it: setParked in game/traffic.mjs.
import { buildLanes, DIR, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { loaded } from "./stalls.mjs";

const MOST = 120, MOST_ELSEWHERE = 12, APART = 12, ROUND = 12, FROM_SPAWN = 8; // the last four in cells; ROUND: how near a junction counts as round it
const PAST_JUNCTION = 4, PAST_BEND = 6, BEFORE_LINE = 5, BEFORE_BEND = 8, FROM_CROSSWALK = 2;
const TRANSIT = ["Avenida Primera de Mayo", "Avenida Caracas", "Avenida Carrera 30", "Avenida El Dorado"], CROSSED = "Carrera 8"; // left free for it; so is this one, crossed by people every few cells: a queue there has no room to let anybody past
const KEEP_OFF = { police: 4, "police-post": 4, hospital: 4, "health-post": 4, gasolinera: 4, booth: 4 }; // cells round each; a booth is at a car park's way in
const FIRST = ["Chapinero", "Chicó", "Restrepo"]; // they get the most: they choose first, from the last one, and each of the others has a limit
const CARS = ["sedan-red", "sedan-blue", "sedan-silver", "suv-black", "taxi", "motorbike"], WEIGHTS = { "Chicó": [1, 6, 1, 6, 0, 0], "San Cristóbal": [2, 2, 2, 0, 1, 7] }, OTHERS = [5, 5, 5, 3, 2, 3];
const QUARTER = "La Candelaria"; // on a stream of its own, after all the others
// It used to share theirs. So that nothing outside it moves, theirs starts where it had taken its numbers for its lanes, and passes over the
// two it took for each vehicle there, once this many others were parked.
const STREAM = -447575368, PASSED = [56, 68, 70, 71, 71, 72];
// The sizes the map was laid out with, before the cars were made larger: the map is frozen, so they go on being placed by these. A larger one
// stands about the same point, 5 u further out at each end.
const LAID = { "sedan-red": { length: 48, width: 25.69 }, "sedan-blue": { length: 48, width: 25.76 }, "sedan-silver": { length: 48, width: 25.5 }, "suv-black": { length: 51.2, width: 28.84 },
  taxi: { length: 48, width: 25.88 }, "delivery-truck": { length: 74.67, width: 30 } };
const TRUCK = 0.3, SHOP_NEAR = 4; // one in so many of those near a shop is a delivery truck

// late: { x, y, w, h, most }: that many more in that rect of cells, among those the map has already, on a stream of their own.
export function parked(seed, tmj, tiles, { mulberry32, object, int, str }, late = null) {
  const map = loaded(tmj, tiles), { cols, rows, objects } = map, others = mulberry32(seed + (late ? 19001 : STREAM)), own = mulberry32(seed + 13011), out = [];
  // laneRoad asks for the flip, which `loaded` leaves out
  const raw = tmj.layers.find((l) => l.name === "ground").data, id = (c, r) => map.tileAt("ground", c, r)?.id, road = laneRoad({ tileAt: (name, c, r) => { const t = map.tileAt(name, c, r); return t && { ...t, flipH: raw[r * cols + c] >= 2 ** 31 }; } });
  const lanes = buildLanes(cols, rows, road), { nodes } = lanes, signals = buildSignals(lanes, cols, rows, (c, r) => id(c, r) === 3), inJ = new Uint8Array(cols * rows);
  for (const j of signals.junctions) for (const x of j.cells) inJ[x.r * cols + x.c] = 1;
  const cell = (i) => nodes[i].r * cols + nodes[i].c, inside = (i) => inJ[cell(i)] === 1;
  const plain = nodes.map((n, i) => !inside(i) && n.next.length === 1 && n.prev.length === 1 && nodes[n.next[0]].dir === n.dir && nodes[n.prev[0]].dir === n.dir);
  const gap = (a, b) => Math.hypot(Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0), Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0)) / 32;
  const body = ({ c, r, dir }, v) => { const [w, h] = dir % 2 ? [v.length, v.width] : [v.width, v.length]; return { x: c * 32 + 16 - w / 2, y: r * 32 + 16 - h / 2, w, h }; };
  const vehicle = (name) => ({ ...VEHICLES.find((v) => v.id === name), ...LAID[name] }), at = (type) => objects.filter((o) => o.type === type);
  const within = (o, n) => n.c * 32 >= o.x && n.c * 32 < o.x + o.w && n.r * 32 >= o.y && n.r * 32 < o.y + o.h;

  const streets = objects.filter((o) => o.layer === "streets"), barrios = at("barrio"), shops = objects.filter((o) => o.layer === "shops" && o.type !== "pump").concat(at("market"));
  const off = Object.entries(KEEP_OFF).flatMap(([type, cells]) => at(type).map((o) => [o, cells]));
  for (const { x, y, w, h, properties: p } of at("house")) if (p.garage) off.push([{ x: x + w * 0.68 - 24, y: p.front === "n" ? y - 160 : y + h, w: 48, h: 160 }, 1]); // the gate as houses.mjs draws it, and the way out
  const spawn = { x: map.properties.spawnCol * 32, y: map.properties.spawnRow * 32, w: 32, h: 32 };
  off.push([spawn, FROM_SPAWN]);
  // the cells from node i on along `links` that are the same plain street, up to a stop line; bend: it ends at one
  const run = (i, links) => { let n = 0, k = i; while (n < 20 && !(links === "next" && signals.stopOf[k] >= 0) && plain[nodes[k][links][0]]) { k = nodes[k][links][0]; n++; } const [end] = nodes[k][links]; return { n, bend: n < 20 && signals.stopOf[k] < 0 && !inside(end) }; };
  const enough = ({ n, bend }, straight, bent) => n >= (bend ? bent : straight);
  function fits(n, v) {
    const b = body(n, v);
    for (let r = n.r - 5; r <= n.r + 5; r++) for (let c = n.c - 5; c <= n.c + 5; c++) if (id(c, r) === 3 && gap(b, { x: c * 32, y: r * 32, w: 32, h: 32 }) < FROM_CROSSWALK) return false;
    return !off.some(([o, cells]) => gap(b, o) < cells);
  }
  const spots = [];
  nodes.forEach((n, i) => {
    const [dx, dy] = DIR[n.dir], [lx, ly] = DIR[(n.dir + 3) % 4], beside = lanes.at(n.c + lx, n.r + ly, (n.dir + 2) % 4), street = streets.find((o) => within(o, n));
    if (late && !within({ x: late.x * 32, y: late.y * 32, w: late.w * 32, h: late.h * 32 }, n)) return;
    if (!plain[i] || beside < 0 || !street || TRANSIT.includes(street.name) || street.name === CROSSED) return;
    for (let k = -PAST_JUNCTION; k <= BEFORE_LINE + 1; k++) if (!plain[lanes.at(n.c + lx + dx * k, n.r + ly + dy * k, (n.dir + 2) % 4)]) return;
    const behind = run(i, "prev"), ahead = run(i, "next");
    if (!enough(behind, PAST_JUNCTION, PAST_BEND) || !enough(ahead, BEFORE_LINE, BEFORE_BEND) || !fits(n, vehicle("suv-black"))) return;
    const barrio = barrios.find((o) => within(o, n)).name;
    spots.push({ c: n.c, r: n.r, dir: n.dir, i, street: street.name, barrio, rank: 100 * FIRST.indexOf(barrio) + Math.min(behind.n, ahead.n, 8) + (barrio === QUARTER ? own : others)() * 3 - (barrio === QUARTER ? 200 : 0) });
  });

  // Buses and trucks never get past one, so they are routed round that street (pickMove). Every other lane they use today must
  // still be reached from every other, and none of them may lead only into such a street.
  const links = nodes.map((n, i) => (inside(i) ? [] : n.next.flatMap((m) => (!inside(m) ? [m] : [0, 1].map((k) => signals.exitOf(m, k)).filter((x) => x >= 0)))));
  // one turn in a bend's cell, then on
  links.forEach((list, i) => { links[i] = list.map((m) => (cell(m) === cell(i) ? nodes[m].next.find((x) => nodes[x].dir === nodes[m].dir) ?? -1 : m)).filter((m) => m >= 0); });
  const back = nodes.map(() => []);
  links.forEach((list, i) => list.forEach((m) => back[m].push(i)));
  const reach = (from, list, shut) => { const got = new Uint8Array(nodes.length), todo = [from]; got[from] = 1; while (todo.length) for (const m of list[todo.pop()]) if (!got[m] && !shut[m]) { got[m] = 1; todo.push(m); } return got; };
  const core = nodes.findIndex((n, i) => !inside(i) && within(streets.find((o) => o.name === "Avenida Caracas"), n)), none = new Uint8Array(nodes.length);
  const today = [links, back].map((l) => reach(core, l, none)).reduce((a, b) => a.map((v, i) => v & b[i]));
  const closed = new Uint8Array(nodes.length), after = new Uint8Array(nodes.length); // up to a parked one, and past it
  function mark(i) {
    for (const [set, links] of [[closed, "prev"], [after, "next"]]) {
      const todo = [i], seen = new Set(todo);
      for (const k of todo) { set[k] = 1; for (const m of nodes[k][links]) if (!inside(m) && !seen.has(m)) { seen.add(m); todo.push(m); } }
    }
  }
  const never = new Uint8Array(nodes.length); // the rest of a street that cannot be closed to them
  const open = () => { const f = reach(core, links, closed), b = reach(core, back, closed); return (n) => closed[n] || (b[n] && (f[n] || after[n])); };
  function heavyOk(i) {
    if (never[i]) return false;
    const was = [closed.slice(), after.slice()];
    mark(i);
    const on = open();
    if (nodes.every((_, n) => !today[n] || on(n))) return true;
    nodes.forEach((_, n) => { if (closed[n] + after[n] > was[0][n] + was[1][n]) never[n] = 1; });
    closed.set(was[0]); after.set(was[1]);
    return false;
  }

  const boxes = signals.junctions.map(({ cells }) => { const c = cells.map((k) => k.c), r = cells.map((k) => k.r), x = Math.min(...c), y = Math.min(...r); return { x: x * 32, y: y * 32, w: (Math.max(...c) + 1 - x) * 32, h: (Math.max(...r) + 1 - y) * 32, n: 0 }; });
  const same = (a, b) => a.street === b.street || (a.dir % 2 === b.dir % 2 && Math.abs(a.dir % 2 ? a.r - b.r : a.c - b.c) < 3), placed = [];
  const round = (s) => boxes.filter((b) => gap(b, { x: s.c * 32, y: s.r * 32, w: 32, h: 32 }) < ROUND);
  if (late) for (const { x, y, properties: p } of at("parked")) {
    const n = { c: Math.floor(x / 32), r: Math.floor(y / 32) }, s = { ...n, dir: p.dir, street: streets.find((o) => within(o, n)).name, barrio: "" };
    for (const b of round(s)) b.n++;
    placed.push(s); mark(lanes.at(n.c, n.r, p.dir));
  }
  // a new street that ends at one closed to them is closed to them already: traffic.mjs keeps them out
  if (late) { const on = open(); nodes.forEach((_, n) => { if (!on(n)) today[n] = 0; }); }
  const most = late ? placed.length + late.most : MOST;
  for (const s of spots.sort((a, b) => b.rank - a.rank)) {
    if (placed.length === most) break;
    if (!FIRST.includes(s.barrio) && placed.filter((p) => p.barrio === s.barrio).length === MOST_ELSEWHERE) continue;
    const near = round(s);
    if (near.some((b) => b.n > 1) || placed.some((p) => same(s, p) && Math.hypot(s.c - p.c, s.r - p.r) < APART) || !heavyOk(s.i)) continue;
    for (const b of near) b.n++;
    if (!late) for (const n of PASSED) if (n === placed.length && s.barrio !== QUARTER) { others(); others(); }
    placed.push(s);
    const rnd = s.barrio === QUARTER ? own : others;
    const weights = WEIGHTS[s.barrio] ?? OTHERS, truck = rnd() < TRUCK && shops.some((o) => gap(body(s, vehicle("suv-black")), o) < SHOP_NEAR) && fits(s, vehicle("delivery-truck"));
    let roll = rnd() * weights.reduce((a, b) => a + b);
    const name = truck ? "delivery-truck" : CARS[weights.findIndex((w) => (roll -= w) < 0)];
    object(out, "parked", s.c * 32 + 16, s.r * 32 + 16, 0, 0, [str("vehicle", name), int("dir", s.dir)], { point: true }); // dir: as in game/lanes.mjs, a quarter turn each
  }
  return out;
}
