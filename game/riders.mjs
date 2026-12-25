// Who goes by a line of the TransmiKino, from which stop to which, and how that meets the real buses (transit.mjs). Pure.
//
// createRiders({ transit })
//   commute(home, work)  { there, back } for who lives at `home` and works at `work`, { x, y } each, null: out of town, by a portal; or null when no
//                line serves them. Each is { line, leg, on, off (stops of transit), min (game minutes of the ride), out: they leave or come by the portal }
//   openFor(ride)  the bus that stands at ride.on with open doors and goes their way, or null
//   openAt(ride, bus)  does that bus stand at ride.off with open doors? opensAt(ride): any that does, or null; gone(ride, bus): is it no more on that
//                way (at the end of it, or begun anew)?
//   faces(ride, x, y)  where who waits there looks, 0 to 7 as in citizens.mjs: to the bus that comes, else to its lane
//   door(bus, stop, x, y, out)  the door of a bus at a stop nearest to a place on its platform, just inside, in `out`
//   spots(stop)  the middles of the cells where people wait there, the furthest from the way in first
// A ride is chosen by the line's average (`mean`); on the screen the buses are what they are.
import { PACE } from "./driving.mjs";
import { dirIndex } from "./walker.mjs";

const TILE = 32, MOST = 60, LEAST = 40, LONGEST = 100 / PACE, WALK = 80; // cells on foot at each end, at most; cells of a ride, at least, and minutes, at most; units a minute on foot, as in routines.mjs
const DOORS = [-70, 0, 70], INSIDE = 8, COMES = 400; // of a bus of 205, from its middle; units; from how far it is seen to come

export function createRiders({ transit }) {
  const far = (a, b) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / TILE, cellsOf = new Map();

  // The way of one leg from near `from` to near `to`, null: out by the portal at its end, or in by the one it begins at. The least time in all.
  function best(line, k, from, to) {
    const { halts } = line.legs[k], outs = !from || !to;
    let ride = null, least = Infinity;
    for (let i = 0; i < halts.length; i++) for (let j = i + 1; j < halts.length; j++) {
      const on = halts[i], off = halts[j], units = off.at - on.at;
      if ((!from && i > 0) || (!to && j < halts.length - 1) || units < LEAST * TILE) continue;
      const a = from ? far(from, on.stop) : 0, b = to ? far(off.stop, to) : 0;
      if (a > MOST || b > MOST || (a + b) * TILE >= units) continue;
      const min = units / line.mean, all = min + (a + b) * TILE / WALK;
      if (min <= LONGEST && all < least) { least = all; ride = { line, leg: k, on: on.stop, off: off.stop, min: Math.ceil(min), out: outs, all }; }
    }
    return ride;
  }
  function commute(home, work) {
    let found = null;
    for (const line of transit.lines) for (let k = 0; k < 2; k++) {
      const there = best(line, k, home, work), back = there && best(line, 1 - k, work, home);
      if (back && (!found || there.all + back.all < found.there.all + found.back.all)) found = { there, back };
    }
    return found;
  }

  const onLeg = (ride, bus) => bus.placed && bus.line === ride.line && bus.leg === ride.leg;
  function openFor(ride) {
    for (let i = 0; i < transit.buses.length; i++) { const b = transit.buses[i]; if (b.doors && b.next === ride.on && onLeg(ride, b) && b.next !== transit.terminal(b)) return b; }
    return null;
  }
  function door(bus, stop, x, y, out = { x: 0, y: 0 }) {
    const along = (x - bus.x) * bus.hx + (y - bus.y) * bus.hy, aside = (stop.y - bus.y) * bus.hx - (stop.x - bus.x) * bus.hy; // which side the platform is on
    const at = DOORS.reduce((a, b) => (Math.abs(along - b) < Math.abs(along - a) ? b : a)), side = Math.sign(aside) * (bus.vehicle.width / 2 - INSIDE);
    out.x = bus.x + bus.hx * at - bus.hy * side; out.y = bus.y + bus.hy * at + bus.hx * side;
    return out;
  }
  function spots(stop) {
    if (!cellsOf.has(stop)) {
      const { x, y, w, h } = stop.wait, list = [];
      for (let v = y + TILE / 2; v < y + h; v += TILE) for (let u = x + TILE / 2; u < x + w; u += TILE) list.push({ x: u, y: v });
      cellsOf.set(stop, list.sort((a, b) => Math.abs(b.x - stop.x) + Math.abs(b.y - stop.y) - Math.abs(a.x - stop.x) - Math.abs(a.y - stop.y)));
    }
    return cellsOf.get(stop);
  }
  const openAt = (ride, bus) => onLeg(ride, bus) && bus.doors && bus.next === ride.off;
  function faces(ride, x, y) {
    const { hx, hy, x0, y0 } = ride.line.legs[ride.leg], side = (y - y0) * hx - (x - x0) * hy; // how far to the right of the lane they stand
    for (let i = 0; i < transit.buses.length; i++) { const b = transit.buses[i], d = (x - b.x) * hx + (y - b.y) * hy; if (b.next === ride.on && onLeg(ride, b) && d > 60 && d < COMES) return dirIndex(b.x - x, b.y - y); }
    return dirIndex(hy * side, -hx * side);
  }
  return {
    commute, openFor, door, spots, openAt, faces,
    opensAt(ride) { for (let i = 0; i < transit.buses.length; i++) if (openAt(ride, transit.buses[i])) return transit.buses[i]; return null; },
    gone: (ride, bus) => !onLeg(ride, bus),
  };
}
