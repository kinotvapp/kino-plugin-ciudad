// The vehicles parked in the streets: the map's `parked` points (tools/parked.mjs), which never move; and the `car` and `moto` points of the lots between
// buildings, which the map was laid out with as props. Pure.
import { PROPS } from "./props.mjs";

// Which vehicle each variant's drawing shows. All bikes are the one there is.
const DRAWN = { car: ["sedan-red", "sedan-blue", "sedan-silver", "taxi", "suv-black"], moto: ["motorbike", "motorbike", "motorbike"] };
const T = 32, REACH = 420, STEP = 16; // REACH: how far round a lot the street is looked for

const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const some = (b, f) => { for (let r = Math.floor(b.y / T); r * T < b.y + b.h; r++) for (let c = Math.floor(b.x / T); c * T < b.x + b.w; c++) if (f(c, r)) return true; return false; };

// Those of the lots that can stand at their vehicle's own size: { id, vehicle, x, y, was (the prop's rect), box }. One is moved from the back of its asphalt
// as much as it has grown at that end, or else as little as takes it clear. Where it would be on something, or has no way out to a road, it stays a prop.
function fromLots(objects, VEHICLES, others, { solid, road }) {
  const rectOf = ({ type, x, y }) => { const s = PROPS[type].solid; return { x: x + s.dx, y: y + s.dy, w: s.w, h: s.h }; };
  const fixed = others.concat(objects.filter((o) => o.type === "wall" || o.type === "booth" || (o.point && !DRAWN[o.type] && o.properties?.z === undefined && PROPS[o.type]?.solid)).map((o) => (o.point ? rectOf(o) : o)));
  const yards = objects.filter((o) => o.type === "patio" && o.properties?.surface === "asphalt");
  const all = objects.filter((o) => DRAWN[o.type]), stands = new Map(all.map((o) => [o, rectOf(o)])), out = [];
  for (const o of all) {
    const vehicle = VEHICLES.find((v) => v.id === DRAWN[o.type][o.properties?.variant ?? 0]), { length: h, width: w } = vehicle, grown = (h - PROPS[o.type].h) / 2;
    const near = fixed.concat(all.filter((q) => q !== o).map((q) => stands.get(q))).filter((q) => q.x < o.x + REACH + h && q.x + q.w > o.x - REACH - h && q.y < o.y + REACH + h && q.y + q.h > o.y - REACH - h);
    const hit = (b) => some(b, solid) || near.some((q) => meet(q, b)), boxAt = (y) => ({ x: o.x - w / 2, y: y - h / 2, w, h });
    const yard = yards.find((p) => o.x >= p.x && o.x < p.x + p.w && o.y >= p.y && o.y < p.y + p.h), off = yard ? [o.y + (o.y - yard.y < yard.y + yard.h - o.y ? grown : -grown)] : [];
    const y = off.concat([0, 1, -1, 2, -2].map((k) => o.y + k * grown)).find((y) => !hit(boxAt(y)) && !some(boxAt(y), road));
    if (y === undefined) continue;
    // Can it get from there to a road? By places it has room to turn in, a square as wide as it is.
    const leaves = () => {
      const todo = [[0, 0]], seen = new Set(["0,0"]);
      for (const [i, j] of todo) for (const [u, v] of [[i, j - 1], [i, j + 1], [i - 1, j], [i + 1, j]]) {
        const px = o.x + u * STEP, py = y + v * STEP;
        if (seen.has(`${u},${v}`) || Math.abs(px - o.x) > REACH || Math.abs(py - y) > REACH || hit({ x: px - w / 2, y: py - w / 2, w, h: w })) continue;
        if (road(Math.floor(px / T), Math.floor(py / T))) return true;
        seen.add(`${u},${v}`); todo.push([u, v]);
      }
      return false;
    };
    if (!leaves()) continue;
    stands.set(o, boxAt(y));
    out.push({ id: o.id, vehicle, x: o.x, y, was: rectOf(o), box: boxAt(y) });
  }
  return out;
}

/** list: { id (the map object's), x, y, w (length), h (width), angle (as in traffic.mjs), kind, vehicle (its entry of VEHICLES) },
 * which is what setParked takes. solids: their boxes along the axes. at(x, y): the one under that point, or null.
 * ground: { solid(c, r), road(c, r) }, by which those of the lots are taken in as well, noses up, last in list and solids; lots: of each of them
 * { id, was (its rect as a prop), box }, for who draws the props and for the grid people walk on. */
export function createParked(objects, VEHICLES, ground = null) {
  const list = objects.filter((o) => o.type === "parked").map(({ id, x, y, properties: p }) => {
    const vehicle = VEHICLES.find((v) => v.id === p.vehicle);
    return { id, x, y, w: vehicle.length, h: vehicle.width, angle: p.dir * Math.PI / 2, kind: vehicle.kind, vehicle };
  });
  const solids = list.map(({ x, y, w, h, angle }) => {
    const across = Math.abs(Math.round(Math.sin(angle))), sx = across ? w : h, sy = across ? h : w; // always a quarter turn
    return { x: x - sx / 2, y: y - sy / 2, w: sx, h: sy };
  });
  const lots = ground ? fromLots(objects, VEHICLES, solids, ground) : [];
  for (const { id, x, y, vehicle, box } of lots) { list.push({ id, x, y, w: vehicle.length, h: vehicle.width, angle: 0, kind: vehicle.kind, vehicle }); solids.push(box); }
  function at(x, y) {
    for (let i = 0; i < solids.length; i++) { const b = solids[i]; if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return list[i]; }
    return null;
  }
  return { list, solids, at, lots };
}
