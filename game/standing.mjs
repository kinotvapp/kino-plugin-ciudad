// The vehicles that stand in the streets with nobody in them: those of the map (parked.mjs) and those Kino leaves. Pure. Each is shaped like a car of
// traffic.mjs, so that whoever looks at those can look at these: { uid, x, y, w, h, angle, hx, hy, kind, vehicle, parked, empty: true, placed: true,
// halted: true, speed: 0 }. uid: its name as long as it exists, whoever drives it.
import { KIND } from "./citizens.mjs";
import { carOverlaps } from "./hit.mjs";

const MOST = 6; // left by Kino at once
const MID = 16; // u: people walk in the middle of their cells: it is shut when the vehicle reaches this far around that

/** parked: { list, solids, at } of the map; grid: what is solid for Kino (their solids are in it); kinds: where people walk (changed here);
 *  traffic: { take, giveBack, passable }; lists: arrays that are to hold those Kino leaves, as they come and go. */
export function createStanding({ parked, grid, kinds, traffic, lists = [], tile = 32 }) {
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
    for (let k = 0; k < cells.length; k += 2) {
      const other = list.find((o) => over(o, cells[k])); // it stays shut, and that one opens it
      if (other) under.get(other).push(cells[k], cells[k + 1]); else kinds[cells[k]] = cells[k + 1];
    }
    under.delete(t);
  }
  parked.list.forEach((p, i) => {
    const t = Object.assign(thingOf(p.vehicle, p.x, p.y, p.angle, `p${p.id}`), { parked: true });
    solids.set(t, parked.solids[i]);
    list.push(t); shut(t);
  });

  return {
    list,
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
      if (b) for (const cell of grid.buckets) { const k = cell ? cell.indexOf(b) : -1; if (k >= 0) cell.splice(k, 1); }
      solids.delete(t);
      for (const l of lists) { const k = l.indexOf(t); if (k >= 0) l.splice(k, 1); }
      traffic.take(t);
      return true;
    },
    /** Left there by Kino. */
    put(vehicle, x, y, angle, uid) {
      const t = thingOf(vehicle, x, y, angle, uid);
      list.push(t); shut(t);
      for (const l of lists) l.push(t);
      traffic.giveBack(t);
      return t;
    },
    /** Those he left, out of view (seen(thing)): away with one where the others cannot get past it, with the oldest of too many, and with one left on another day of
     *  the game than `day`: its owner has it back. */
    tidy(seen, day = 0) {
      const left = list.filter((t) => !t.parked);
      for (const t of left) t.day ??= day;
      const over = left.length - MOST;
      const t = left.find((t, i) => !seen(t) && (i < over || t.day !== day || !traffic.passable(t)));
      if (t) this.take(t);
      return t ?? null;
    },
  };
}
