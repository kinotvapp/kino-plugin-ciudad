// The vehicles that stand in the streets with nobody in them: those of the map (parked.mjs) and those Kino leaves. Pure. Each is shaped like a car of
// traffic.mjs, so that whoever looks at those can look at these: { uid, x, y, w, h, angle, hx, hy, kind, vehicle, parked, empty: true, placed: true,
// halted: true, speed: 0 }. uid: its name as long as it exists, whoever drives it.
import { KIND } from "./citizens.mjs";
import { carOverlaps, gapTo } from "./hit.mjs";

const MOST = 6; // left by Kino at once
// shortcut: it dissolves; its owner, or a tow, could come for it once there is one
const JAM_MS = 40000, SEEN_MS = 80000, FADE_MS = 1000, BY = 112; // BY: the car stands so near to it, with the depth of a crosswalk between them that it keeps clear // a car has stood right by it for so long: away with it, also while Kino looks
/** For how long some car of the traffic has stood right by that vehicle, or waited for it further off, dt later; was: until now. Where nobody can get past it the
 *  clock runs on once it has begun: at a red light, or with another way drawn, who waited for it seems to wait for something else. */
export const jam = (was, t, traffic, dt) => (traffic.waitsFor?.(t) || traffic.cars?.some((c) => c !== t && c.placed && !c.halted && c.speed < 5 && Math.abs(c.x - t.x) < 200 && Math.abs(c.y - t.y) < 200 && gapTo(t, c.x, c.y) < c.vehicle.length / 2 + BY)
  || (was > 0 && !traffic.passable(t)) ? was + dt : 0);
/** seen: he looks. Where nobody can get past it it goes as soon as when he does not. */
export const tooLong = (ms, seen) => ms > (seen ? SEEN_MS : JAM_MS);
/** One more frame of a vehicle that dissolves in view (t.fade, 0 to 1). True when nothing is left of it. */
export const fades = (t, dt) => (t.fade = (t.fade ?? 0) + dt / FADE_MS) >= 1;
const MID = 16; // u: people walk in the middle of their cells: it is shut when the vehicle reaches this far around that

/** parked: { list, solids, at } of the map; grid: what is solid for Kino (their solids are in it); also: grids made from it, withRects(); kinds: where people walk (changed here);
 *  traffic: { cars, take, giveBack, passable, waitsFor }; onWay(thing): is it where the buses go? driven(): the uid of what Kino drives. lists: arrays that are to hold those Kino leaves, as they come and go. */
export function createStanding({ parked, grid, also = [], kinds, traffic, onWay = () => false, driven = () => null, lists = [], tile = 32 }) {
  let fading = null;
  const away = []; // the map's parked ones that he has driven off in: { t, b (its rect in the grid), day }
  const list = [], under = new Map(), solids = new Map(); // thing -> the cells it shuts, [cell, kind, ...]; and its rect in the grid
  const thingOf = (vehicle, x, y, angle, uid) => ({ uid, x, y, w: vehicle.length, h: vehicle.width, angle, hx: Math.sin(angle), hy: -Math.cos(angle), kind: vehicle.kind, vehicle, parked: false, empty: true, placed: true, halted: true, speed: 0 });
  const over = (t, i) => carOverlaps(t, { x: i % grid.cols * tile + MID / 2, y: Math.floor(i / grid.cols) * tile + MID / 2, w: MID, h: MID });
  function shut(t) {
    const cells = [], c0 = Math.floor((t.x - t.w) / tile), c1 = Math.floor((t.x + t.w) / tile), r1 = Math.floor((t.y + t.w) / tile);
    for (let r = Math.floor((t.y - t.w) / tile); r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * grid.cols + c;
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows || kinds[i] === KIND.SOLID || !over(t, i)) continue;
      cells.push(i, kinds[i]);
      kinds[i] = KIND.SOLID;
    }
    under.set(t, cells);
  }
  function open(t) {
    const cells = under.get(t);
    if (!cells) return; // lifted: it shuts none
    under.delete(t);
    for (let k = 0; k < cells.length; k += 2) {
      const other = list.find((o) => under.has(o) && over(o, cells[k])); // it stays shut, and that one opens it
      if (other) under.get(other).push(cells[k], cells[k + 1]); else kinds[cells[k]] = cells[k + 1];
    }
  }
  const unsolid = (b) => { for (const g of [grid, ...also]) for (const cell of g.buckets) { const k = cell ? cell.indexOf(b) : -1; if (k >= 0) cell.splice(k, 1); } };
  parked.list.forEach((p, i) => {
    const t = Object.assign(thingOf(p.vehicle, p.x, p.y, p.angle, `p${p.id}`), { parked: true });
    solids.set(t, parked.solids[i]);
    list.push(t); shut(t);
  });

  // Back where the map has it, whole (another name, so that nobody knows what it has been through), if it is nowhere else and nothing is in its place.
  function comeBack(seen, day) {
    for (const a of away) a.day ??= day;
    const k = away.findIndex(({ t, b, day: left }) => !list.some((o) => carOverlaps(o, b)) && left !== day && !seen(t) && t.uid !== driven() && ![...list, ...(traffic.cars ?? [])].some((o) => o.placed && o.uid === t.uid) && !(traffic.cars ?? []).some((o) => o.placed && Math.abs(o.x - t.x) < 90 && Math.abs(o.y - t.y) < 90));
    if (k < 0) return;
    const [{ t, b }] = away.splice(k, 1), s = grid.size;
    t.uid += "'"; t.placed = true; t.fade = 0;
    solids.set(t, b); list.push(t); shut(t);
    for (let r = Math.floor(b.y / s); r * s < b.y + b.h; r++) for (let c = Math.floor(b.x / s); c * s < b.x + b.w; c++) for (const g of [grid, ...also]) { const cell = g.buckets[r * grid.cols + c] ??= []; if (!cell.includes(b)) cell.push(b); }
    traffic.giveBack(t);
  }

  return {
    list,
    /** Once a frame: the one that dissolves. */
    update(dt) { if (fading && (!list.includes(fading) || fades(fading, dt))) { this.take(fading); fading = null; } },
    /** The parked one under that point, or null. Those Kino has left may stand askew: they are looked for as cars are. */
    at(x, y) {
      for (const [t, b] of solids) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return t;
      return null;
    },
    /** It is driven away: nothing of it is left there. */
    take(t) {
      const i = list.indexOf(t);
      if (i < 0) return false;
      list.splice(i, 1);
      open(t);
      const b = solids.get(t);
      if (b) {
        unsolid(b);
        away.push({ t, b, day: null });
      }
      solids.delete(t);
      for (const l of lists) { const k = l.indexOf(t); if (k >= 0) l.splice(k, 1); }
      t.placed = false;
      traffic.take(t);
      return true;
    },
    /** It is being pushed (shove.mjs): off the grids, the ground and the traffic, still in the list and in Kino's lists. The map's is put by, as it
     *  was, to come back another day. */
    lift(t) {
      if (t.lifted || !list.includes(t)) return;
      const b = solids.get(t);
      if (b) { unsolid(b); away.push({ t: { ...t }, b, day: null }); solids.delete(t); }
      open(t);
      traffic.take(t);
      for (const l of lists) if (!l.includes(t)) l.push(t);
      t.lifted = true;
    },
    /** It stands where it is now, as one Kino has left; a parked one stays locked. */
    drop(t) {
      if (!t.lifted) return;
      t.lifted = false;
      if (t.parked) { t.parked = false; t.locked = true; }
      shut(t);
      traffic.giveBack(t);
    },
    /** Left there by Kino. */
    put(vehicle, x, y, angle, uid) {
      const t = thingOf(vehicle, x, y, angle, uid);
      list.push(t); shut(t);
      for (const l of lists) l.push(t);
      traffic.giveBack(t);
      return t;
    },
    /** Those he left, out of view (seen(thing)): away with one where the others cannot get past it, with the oldest of too many, with one left on another day of
     *  the game than `day`: its owner has it back; and with one that holds the traffic up: before his eyes, if he looks, it dissolves. And the parked
     *  ones he drove off in are back on another day. dt: ms since the last time. */
    tidy(seen, day = 0, dt = 0) {
      if (away.length) comeBack(seen, day);
      const left = list.filter((t) => !t.parked), over = left.length - MOST;
      for (const t of left) { t.day ??= day; t.jam = jam(t.jam ?? 0, t, traffic, dt); }
      const t = left.find((t, i) => { const s = seen(t); return tooLong(t.jam, s && traffic.passable(t)) || (!s && (i < over || t.day !== day || !traffic.passable(t) || onWay(t))); });
      if (t && !seen(t)) this.take(t); else if (t) fading ??= t;
      return t ?? null;
    },
  };
}
