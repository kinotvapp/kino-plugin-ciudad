// Where the street names' posts stand: where the map's plates had their post, unless an awning or a roof would hide it there; then
// the nearest clear place of the same corner. Pure. The map is frozen: the place is noted on the object (`foot`), which the drawing,
// Kino's grid and the address panel read (houses.mjs: postFoot).
import { leanZ, postFoot } from "./houses.mjs";
import { PROPS } from "./props.mjs";
import { drain } from "./loading.mjs";

const T = 32, REACH = 80, STEP = 2; // REACH: how far along the pavement it may go
const RAMP = 10; // from a crosswalk's side of the pavement, where the kerb ramps down
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], OUT = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] };

/** What may hide a post, of the city's geometry: the boxes (awnings, roofs, walls), the roofs of the buildings' cells, the
 *  gables, and what is laid high over the ground but is not a thing standing there (veils); each where it truly is, not where
 *  inset.mjs lifts it. floorsAt(c, r): of the building. */
export function coversOf({ cols, rows, floorH, floorsAt, boxes, gables, decals, veils }) {
  const out = [...boxes, ...gables.map((g) => ({ x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, z1: g.z + g.h }))], standing = new Set(veils);
  for (const d of decals) {
    const z1 = d.quad ? Math.max(...d.quad.map((p) => p[2])) : d.z;
    if (z1 >= 8 && !standing.has(d)) out.push({ x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1, z1 });
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const n = floorsAt(c, r);
    if (n > 0) out.push({ x0: c * T, y0: r * T, x1: c * T + T, y1: r * T + T, z1: n * floorH });
  }
  return out;
}

// Every step of STEP within REACH, the nearest first: made once, as this runs while the city loads.
const NEARBY = [];
for (let dy = -REACH; dy <= REACH; dy += STEP) for (let dx = -REACH; dx <= REACH; dx += STEP) NEARBY.push([dx, dy]);
NEARBY.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2 || a[1] - b[1] || a[0] - b[0]);

const artOf = ({ x, y }) => ({ x0: x - PROPS.sign.w / 2, y0: y - PROPS.sign.h, x1: x + PROPS.sign.w / 2, y1: y });
const overlaps = (a, b, by = 0) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > by && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > by;
/** Would any of `covers` ({ x0, y0, x1, y1, z1 }) be drawn over the post whose foot is `at`: over its art, and higher than it is there. */
export function hidden(at, covers) {
  const art = artOf(at);
  for (let i = 0; i < covers.length; i++) if (overlaps(art, covers[i], 1) && covers[i].z1 > leanZ(at.y - Math.min(covers[i].y1, at.y))) return true;
  return false;
}

/** Notes `foot` on the posts that have to move; returns { hidden, moved }. idAt(c, r): the ground's; builtAt(c, r); others: the
 *  rects of whatever else stands there, and of walls, which the post keeps off. */
export const settlePosts = (input) => drain(postSteps(input));
// settlePosts in steps, for the loading (loading.mjs).
export function* postSteps({ objects, idAt, builtAt, covers, others }) {
  const doors = new Set();
  for (const { type, x, y, w, h, properties: p = {}, exit } of objects) {
    if ((type === "door" || type === "entrance") && OUT[p.face]) doors.add(`${Math.floor((x + OUT[p.face][0] * 4) / T)},${Math.floor((y + OUT[p.face][1] * 4) / T)}`);
    if (type === "house") doors.add(`${Math.floor((exit?.moved ? exit.x : x + (p.garage ? w / 4 : w / 2)) / T)},${Math.floor((p.front === "n" ? y - 4 : y + h + 4) / T)}`);
  }
  let covered = 0, moved = 0;
  const settle = (o) => { // (a plain function: V8 runs a generator's own loops several times slower)
    delete o.foot;
    const from = postFoot(o), reach = { x0: from.x - REACH - T, y0: from.y - REACH - 2 * T, x1: from.x + REACH + T, y1: from.y + REACH + T };
    const near = covers.filter((q) => overlaps(reach, q)), in_ = others.filter((q) => overlaps(reach, q));
    if (!hidden(from, near)) return;
    covered++;
    const c0 = Math.floor(o.x / T), r0 = Math.floor(o.y / T), own = idAt(c0, r0);
    // never the road or a crosswalk: the pavement, the plaza, or what its own cell is in an alley's yard
    const paved = (c, r) => !builtAt(c, r) && !doors.has(`${c},${r}`) && [1, 5, own].includes(idAt(c, r)) && ![0, 3, 4].includes(idAt(c, r));
    // the cells one walks to from its own without leaving the pavement
    const same = new Set([`${c0},${r0}`]), next = [[c0, r0]];
    while (next.length) {
      const [c, r] = next.pop();
      for (const [dc, dr] of SIDES) {
        const k = `${c + dc},${r + dr}`;
        if (!same.has(k) && Math.abs(c + dc - c0) <= 2 && Math.abs(r + dr - r0) <= 2 && paved(c + dc, r + dr)) { same.add(k); next.push([c + dc, r + dr]); }
      }
    }
    const fits = (at) => {
      const base = { x0: at.x - 6, y0: at.y - 6, x1: at.x + 6, y1: at.y };
      for (let r = Math.floor(base.y0 / T); r * T < base.y1; r++) for (let c = Math.floor(base.x0 / T); c * T < base.x1; c++) {
        if (!same.has(`${c},${r}`) || !paved(c, r)) return false;
        for (const [dc, dr] of SIDES) {
          if (idAt(c + dc, r + dr) !== 3) continue;
          const gap = dc ? (dc > 0 ? (c + 1) * T - base.x1 : base.x0 - c * T) : dr > 0 ? (r + 1) * T - base.y1 : base.y0 - r * T;
          if (gap < RAMP) return false;
        }
      }
      return !hidden(at, near) && !in_.some((q) => overlaps(base, q));
    };
    for (const [dx, dy] of NEARBY) {
      const to = { x: from.x + dx, y: from.y + dy };
      if (!fits(to)) continue;
      o.foot = to; moved++;
      break;
    }
  };
  for (const o of objects) {
    if (o.type !== "sign") continue;
    yield;
    settle(o);
  }
  return { hidden: covered, moved };
}
