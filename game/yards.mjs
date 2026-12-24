// Who is out in their patio (no DOM, no GL). A home with a door to one (entrances.mjs `exit.yard`) has moments spent there
// (routines.mjs inPatio): out of that door, some steps between the free places of the yard, and in again
// by it. The walk grid says SOLID there, so they never walk by citizens.mjs's decisions: held "by" yard, moved here.
import { DOORWAY, hash, stand, walked } from "./citizens.mjs";
import { dirIndex } from "./walker.mjs";

const PACE = 20, MOST = 2; // u a second, an easy one; of a yard at a time
const HERE = 8; // of all the yards about, at a time; beyond the limit of the street, whose room they never take
const BEHIND = 30; // u behind the wall from where they come out and are gone, as presence.mjs's doors
const LOOK_MS = 2000, A_FRAME = 2, TURN_MS = 2500; // a stage is asked again so often, of so many a frame
const LEAST_MS = 8000; // of an outing left, to come out at all

/** routines, citizens, places: as made by their modules; who(id), gone(id), ids: as presence.mjs's. */
export function createYards({ citizens, routines, places, who, gone = () => false, ids, tile = 32 }) {
  const list = [];
  for (const id of ids) {
    const home = places.homeOf(id), exit = home?.exit;
    if (exit?.yard) list.push({ id, spots: exit.yard, x: exit.x, y: exit.r * tile, who: null, s: null, look: 0, p: null, at: 0, to: -1, path: [], wait: 0, turn: 0, o: null, from: -1, done: -1, n: 0 });
  }
  let next = 0, now = 0;
  const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  const whoOf = (d) => d.who ??= who(d.id);
  const roll = (d) => hash(77, d.id + d.from % 1000003, d.n++);
  const ask = (d) => { d.s = routines.stageAt(whoOf(d), now); d.look = now + LOOK_MS; };
  const mine = (d) => d.p && d.p.id === d.id && !d.p.gone;
  // Is that place of their yard somebody's: theirs now, or the one they are walking to?
  const taken = (d, spot) => list.some((o) => o !== d && mine(o) && [o.at, o.to].some((i) => i >= 0 && o.spots[i] && Math.abs(o.spots[i].x - spot.x) < 16 && Math.abs(o.spots[i].y - spot.y) < 16));
  // The places to pass to get from the one they are at to `to`, by the shortest way.
  function way(spots, from, to) {
    const back = new Map([[from, -1]]), queue = [from];
    for (let k = 0; k < queue.length && !back.has(to); k++) for (const j of spots[queue[k]].next) if (!back.has(j)) { back.set(j, queue[k]); queue.push(j); }
    const out = [];
    for (let i = to; back.has(i) && i !== from; i = back.get(i)) out.unshift(i);
    return out;
  }

  // Out into the yard: by the door if anybody may see it, else found where they would be.
  function come(d, hidden) {
    if (citizens.extras >= HERE || list.filter((o) => o !== d && o.x === d.x && o.y === d.y && mine(o)).length >= MOST) return;
    d.from = d.o.from; d.n = 0;
    const free = d.spots.map((_, i) => i).filter((i) => !taken(d, d.spots[i]));
    if (!free.length) return;
    const i = hidden ? free[roll(d) % free.length] : 0, spot = d.spots[i];
    if (!hidden && taken(d, spot)) return; // somebody stands before the door: in a moment
    const p = hidden ? citizens.arrive(d.id, spot.x, spot.y) : citizens.arrive(d.id, d.x, d.y - BEHIND);
    if (!p) return;
    p.real = p.yard = true;
    d.p = p; d.at = i; d.to = -1; d.path.length = 0; d.wait = 1000 + roll(d) % 4000; d.turn = 0;
    if (hidden) { citizens.hold(p, "yard"); p.dir = roll(d) % 8; } else citizens.through(p, spot.x, spot.y, false);
  }

  function live(d, dt) {
    const { p, spots } = d;
    if (p.move === DOORWAY) return;
    if (p.move === 0) citizens.hold(p, "yard"); // just out of the door
    if (p.by !== "yard") return; // Kino talks with them
    if (d.path.length) {
      const q = spots[d.path[0]], dx = q.x - p.x, dy = q.y - p.y, far = Math.hypot(dx, dy), step = Math.min(far, PACE * dt / 1000);
      if (far) { p.x += dx / far * step; p.y += dy / far * step; p.dir = dirIndex(dx, dy); walked(p, step, dt); }
      if (step >= far) {
        d.at = d.path.shift();
        if (!d.path.length) { d.to = -1; stand(p); d.wait = 3000 + roll(d) % 6000; d.turn = TURN_MS; }
      }
      return;
    }
    // In again by the time the outing ends: as long as the way back takes, going round no more than by the two sides.
    const back = (Math.abs(spots[d.at].c - spots[0].c) + Math.abs(spots[d.at].r - spots[0].r)) * tile;
    if (!d.o || d.o.to - now < back * 1000 / PACE + 1500) {
      if (d.at) { d.to = 0; d.path = way(spots, d.at, 0); return; }
      d.done = d.from;
      citizens.through(p, d.x, d.y - BEHIND, true);
      return;
    }
    if ((d.turn -= dt) <= 0) { d.turn = TURN_MS; p.dir = (p.dir + 7 + roll(d) % 3) % 8; }
    if ((d.wait -= dt) > 0) return;
    d.wait = 2000;
    const j = roll(d) % spots.length;
    if (j === d.at || taken(d, spots[j])) return;
    d.path = way(spots, d.at, j); d.to = d.path.length ? j : -1;
  }

  function update(dt, ms, area, view, unseen = false, eager = false) {
    now = ms;
    let asks = eager ? Infinity : A_FRAME;
    for (let k = 0, i = next; k < list.length; k++, i = (i + 1) % list.length) {
      const d = list[i];
      if (d.p && !mine(d)) d.p = null;
      if (!d.p && !inside(area, d.x, d.y)) continue;
      if (asks > 0 && (!d.s || now >= d.look || now >= d.s.to || now < d.s.from)) { asks--; ask(d); if (!asks) next = (i + 1) % list.length; }
      d.o = d.s && routines.inPatio(whoOf(d), now, d.s);
      if (d.p) live(d, dt);
      else if (d.o && d.o.from !== d.done && d.o.from <= now && d.o.to - now > LEAST_MS && !gone(d.id)) come(d, eager || unseen || !inside(view, d.x, d.y));
    }
  }

  return {
    /** Every frame, after citizens.update: ms, area, view, unseen as presence.update's. */
    update,
    /** Everybody whose time it is, at once and in view too: the camera has not been there. */
    fill(ms, area, view) { for (const d of list) { d.look = 0; d.done = -1; } update(0, ms, area, view, true, true); },
    /** The moment they are living while they are in the yard, the clock's; else null. */
    time(id) {
      const d = list.find((o) => o.id === id);
      return d && mine(d) ? now : null;
    },
    /** What they say they are doing while they are in the yard, { es, en }; else null. */
    says(id) {
      const d = list.find((o) => o.id === id);
      return d && mine(d) ? routines.sayStage(whoOf(d), now) : null;
    },
    list,
  };
}
