// Who is in the streets near the camera, and what for (no DOM, no GL): those who are really about at that moment of their day
// (routines.mjs), and nobody else. citizens.mjs walks them from cell to cell; here is decided who comes, where, with what errand and
// when they leave.
//
// Each of those near has their own time, `at`: the moment of their day they are living. In the timetable everybody walks at 80 units a
// second, on screen at some 40, so that there it falls behind the clock; out of sight, and while they stay somewhere, it runs faster until it
// is level. Nobody is moved: a stage begins when own time gets there.
//
// They appear out of view, or out of a door; they leave out of view, or by a door. Whoever's day is not worked out yet walks about as a
// neighbour of the block (`fills`), and once it is they go off to where they should be.
import { DOORWAY, HABIT, KIND, hash, sectorOf } from "./citizens.mjs";
import { habitOf } from "./habits.mjs";
import { drain } from "./loading.mjs";
const { WALK, CROSS } = KIND;

const DAY = 1440000, UNIT_MS = 12.5; // of the timetable, for each unit of a way
const HURRY = 2, UNSEEN_HURRY = 4; // how much faster own time runs when it is behind: at a place on the street, out of sight
const LATE_MS = 15000, HASTE = 1.4; // behind by more than this they walk so much faster, as Kino walks; nobody runs for it: it looks like running from nothing. The timetable counts twice their pace
const TICK_MS = 100, ASK_MS = 250; // between two looks at who may come, and two questions of who is near
const AHEAD = 192; // units past the area for which their stage and their way are got ready
const STAGES = 2, STATES = 250; // stages looked up and cells searched in a frame, for those here
const FIRST_DAY = 400, OTHER_DAYS = 200, UNSEEN = 4000; // cells searched in a frame for the timetable; unseen: with nothing moving on the screen
const SHARE = 0.4; // of those whose day is not known and who are not asleep: as many as are out at any hour of the day
const REACH = 640; // units from their block to where they should be, for them to have walked there
const PASSING = 10, EXTRA = 4; // passers-by at most; how many more, and over the limit, for whoever comes first
const FOLLOWED = 200, FOLLOW_MS = 6000, KEPT_MS = 60000; // units: whom he has walked so near to for so long, he follows; remembered so long after
const NEARER = 96; // units nearer than the furthest out of view, to be given their place
const BUS_MS = 80000; // at a stop, while somebody looks and no bus comes; then they walk on
const STATION_MS = 60000, STEP_MS = 400, FIRST_OUT = 1200; // who is due out of a TransmiKino waits so long for one; from one who gets in or out to the next; who gets out goes first
const SHUNNED_MS = 90000; // a crosswalk that did not get safe
const AT_THE_DOOR = 3000, WAIT_OUT = 10000; // ms: just setting off, by a door in view, they wait inside for room in the street, so long at most
const BACK = 5; // stages looked back over, for a way that comes from out of view
const STEP = 40, NEXT = 12; // cells from the stop they got off at to one they may as well have, and from one where no bus comes to the next, at least
const FACE = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0] }, INSIDE = 30; // from a door inwards, so far that the roof hides them
const FAR_OUT = 14; // cells from where they stay that those go who have no post: strolls, circles, tours (citizens.mjs)
const OPEN = new Set(["park", "plaza", "court", "lake", "jetty", "gym", "playground"]);
// How far from their place they stay, in cells, and at rest after one step in so many.
const DOOR = [2, 1], SELLER = [0.5, 1], BUYER = [1, 1], ROUND = [4, 2], STROLL = [6, 8], BEAT = [7, 8];
const NO_DOOR = new Set(["stall", "gasolinera", "stop", "station", "away", "street"]);
const STROLLS = new Set(["dog", "running", "walk", "outing", "cycling", "stroll"]);

/** routines, ways, citizens, places: as made by their modules; stops: those of ways. ids: everybody. who(id): whoIs. gone(id): drowned.
 *  roofed(c, r): is there a building on that cell? bus(x, y): the door of one that stands there for them, { x, y, stand } (stand.gone: it was stolen), or null; coming(x, y): is one on its way to that stop? soon(x, y): and nearly there? riders: of riders.mjs, for the TransmiKino. kinds, cols: the walk grid. */
export function createPresence({ routines, ways, citizens, places, stops = [], ids, who, gone = () => false, roofed = () => false, bus = () => null, coming = () => false, soon = coming, riders = null, kinds, cols, tile = 32 }) {
  const table = routines.timetable(ids), all = new Set(ids), lives = new Map(), records = [], verdicts = new Map(), found = [], spot = { x: 0, y: 0, dir: 0 };
  let now = 0, sinceTick = TICK_MS, sinceAsk = ASK_MS, stages = 0, states = 0, round = 0, eager = false, over = 0, seenNow = { x: 0, y: 0, w: 0, h: 0 }, streets = null, followed = -1, keptUntil = 0, midX = 0, midY = 0;

  // ---- Places
  const cellOf = (x, y) => Math.floor(y / tile) * cols + Math.floor(x / tile), middle = (v) => (Math.floor(v / tile) + 0.5) * tile;
  const walkable = (x, y) => kinds[cellOf(x, y)] === WALK, inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  const doors = new Map(), sizes = new Map(), posts = new Set(), keyOf = (p) => p.y * 65536 + p.x;
  // By the pavement before it, and by where it is in the wall: two homes may share their bit of pavement.
  function addDoor(p) {
    const own = p.door && keyOf(p.door);
    if (doors.has(own ?? keyOf(p))) return;
    let { door } = p, [dx, dy] = FACE[p.face] ?? [0, 0];
    if (door && !p.face) { const x = door.x - middle(p.x), y = door.y - middle(p.y); if (Math.abs(x) > Math.abs(y)) dx = Math.sign(x); else dy = Math.sign(y); }
    // A shop the map gives no door: the building beside it.
    if (!door) for (const [ex, ey] of Object.values(FACE)) if (roofed(Math.floor(p.x / tile) + ex, Math.floor(p.y / tile) + ey)) { dx = ex; dy = ey; door = { x: middle(p.x) + ex * tile / 2, y: middle(p.y) + ey * tile / 2 }; break; }
    if (!door) return;
    const inner = { x: door.x + dx * INSIDE, y: door.y + dy * INSIDE };
    if (own) doors.set(own, inner);
    if (!doors.has(keyOf(p))) doors.set(keyOf(p), inner);
    citizens.doorstep(p.x, p.y);
  }
  places.homes.forEach(addDoor);
  for (const w of places.workplaces()) if (OPEN.has(w.kind)) sizes.set(keyOf(w), w.cells); else if (!NO_DOOR.has(w.kind)) addDoor(w); else if (w.seller) {
    posts.add(cellOf(w.seller.x, w.seller.y));
    citizens.post(w.seller.x, w.seller.y);
  }
  const doorOf = (place) => OPEN.has(place.kind) || NO_DOOR.has(place.kind) ? null : doors.get(keyOf(place.door ?? place.own ?? place)) ?? doors.get(keyOf(place)) ?? null;

  // The way in to where a stage is spent; null for a stop, whether they wait for the bus or for a job out of town.
  const wayIn = (s) => s.what === "bus" ? null : doorOf(s.place);

  function about(s) {
    if (s.key !== undefined && STROLLS.has(s.key) && s.what === "near") return STROLL;
    if (s.what === "stop") return [1, 2];
    if (OPEN.has(s.place.kind)) return [Math.max(3, Math.min(9, Math.round(Math.sqrt(sizes.get(keyOf(s.place)) ?? 9) / 2))), (s.what === "work" && s.key !== "kids") || STROLLS.has(s.key) ? 8 : 3];
    if (s.place.kind === "stall" && s.what !== "work") return BUYER;
    if (s.what !== "work" || s.key === "front") return DOOR;
    return posts.has(cellOf(s.place.x, s.place.y)) ? SELLER : s.place.kind === "home" || s.place.kind === "gasolinera" ? ROUND : BEAT; // from house to house, or the police
  }

  // ---- What they are doing
  const walks = (s) => s.what === "way", left = (r) => (r.s.to - r.at) / UNIT_MS; // the units they have still to go
  const isDog = (s) => (s.start ? s.for.key : s.key) === "dog";
  const whoOf = (r) => r.who ??= who(r.id);
  // The stage of the moment `at`; r.s is null while their day is not worked out.
  function live(r, at) {
    const s = routines.stageAt(whoOf(r), at), waits = r.s?.what === "stop" && s.what === "bus" ? r.stop : null, { waited } = r;
    r.s = s.simple ? null : s;
    r.way = r.ask = r.back = null; r.at = at; r.tries = 0; r.waited = 0; r.ahead = 0; r.due = 0; r.stop = waits; if (waits) r.waited = waited; // the same place at the stop
    if (!r.s) return;
    r.since = 0;
    [r.range, r.rest] = about(s);
    r.does = habitOf(s); r.reach = Math.max(r.range, r.does.range);
    r.leash = r.does.habit === HABIT.POST || r.does.habit === HABIT.WAIT ? r.reach : Math.max(r.reach, FAR_OUT);
    // On the way to a park with no room at its gate: where they will be about.
    const to = walks(s) ? OPEN.has(s.place.kind) && s.for ? habitOf({ ...s.for, place: s.place }).habit : 0 : r.does.habit;
    citizens.groundAt(s.place.x, s.place.y, to, r.spot);
    r.dog = isDog(s) || (!!s.start && isDog(routines.stageAt(whoOf(r), s.from - 1))); // home again with it, too
    if (walks(s)) r.ask = routines.askWay(whoOf(r), s);
  }
  // Goes on with the search for a way; true when it is there (or there is none).
  function search(r) {
    while (r.ask && states > 0) {
      const n = Math.min(50, states);
      states -= n;
      if (!r.ask.run(n)) continue;
      r.way = r.ask.way ?? r.ask.trip?.first ?? null;
      r.ask = null;
    }
    return !r.ask;
  }
  // On foot from where they stand to where their stage ends, by other streets each time they have to ask.
  // Where they wait for the bus, or for a job out of town to take them.
  const stopOf = (r) => r.stop ?? r.s.start ?? r.s.place, atStop = (s) => s.what === "stop" || (s.inside && !wayIn(s));
  function askAgain(r, to = atStop(r.s) ? stopOf(r) : r.s.place) {
    const { p, s } = r, who = Math.min(r.id, s.with ?? r.id) + r.tries * 65536;
    r.tries++; r.way = null;
    if (p.refused >= 0) { shun(p.refused); p.refused = -1; }
    r.ask = ways.ask({ x: p.x, y: p.y }, to, who, true, isSlow);
  }
  // A crosswalk somebody waited at in vain: for a while whoever asks for a way is led to another one.
  const slow = new Map(), isSlow = (i) => slow.get(i) > now;
  function shun(i) {
    slow.set(i, now + SHUNNED_MS);
    for (const j of [i - 1, i + 1, i - cols, i + cols]) if (kinds[j] === CROSS && !(slow.get(j) >= now + SHUNNED_MS)) shun(j);
  }

  // ---- On the street
  const calm = (p) => p.id !== -1 && p.move !== DOORWAY && !citizens.held(p) && p.sink === 0 && !(p.scared > 0) && !(p.wary > 0) && !(p.after > 0) && !(p.roam > 0);
  const nextTo = (p, place, n) => Math.max(Math.abs(Math.floor(p.x / tile) - Math.floor(place.x / tile)), Math.abs(Math.floor(p.y / tile) - Math.floor(place.y / tile))) <= n;
  const mateOf = (r) => { const m = r.s?.with != null ? lives.get(r.s.with) : null; return m?.p && m.s && m.s.what === r.s.what && m.s.from === r.s.from && m.s.with === r.id ? m : null; };

  function settle(r) {
    const { p, s, reach, rest, does: { habit, haste } } = r, m = mateOf(r);
    if (m && m.id < r.id && !m.s.start && m.p.range && habit !== HABIT.DANCE && habit !== HABIT.GAME) citizens.keep(p, m.p.x, m.p.y, 1, 2, habit, haste); // beside whom they are with
    else citizens.keep(p, s.place.x, s.place.y, reach, rest, habit, haste);
  }
  // Begins the stage r.s on the street, from wherever they stand.
  function begin(r) {
    const { p, s } = r;
    if (!s || p.move === DOORWAY) return;
    if (s.what === "bus" || (!walks(s) && (nextTo(p, s.place, s.inside ? 0 : r.range) || (!s.inside && nextTo(p, r.spot, r.range))))) return arrived(r);
    citizens.halt(p); // until the way is there
  }
  function advance(r) { live(r, Math.max(r.at, r.s.to) + r.ahead); begin(r); }

  // Standing where their way ends, or at the place of their stage.
  function arrived(r) {
    const { p, s } = r;
    if (r.stray) { r.stray = false; live(r, now); return begin(r); } // from here on their day is their own again
    if (walks(s)) return advance(r);
    if (atStop(s)) return waitHere(r); // or until nobody looks
    if (!s.inside) return settle(r);
    if (!walkable(s.place.x, s.place.y)) { citizens.halt(p); p.lost = false; r.stray = true; return; } // a car across the door: about until nobody looks
    const door = wayIn(s);
    if (!nextTo(p, s.place, 0) || !citizens.goIn(p, door.x, door.y)) citizens.halt(p);
  }
  // At the stop of a buseta they stay by it; at a station each has a place, the furthest in that is free.
  function waitHere(r) {
    const { p, s } = r;
    if (!r.stop) {
      const { x, y } = (s.ride && placeAt(r)) ?? stopOf(r);
      r.stop = { x, y, waited: 0 };
      if (s.ride && !nextTo(p, r.stop, 0)) { citizens.halt(p); return askAgain(r); }
    }
    citizens.keep(p, r.stop.x, r.stop.y, s.ride ? 0.5 : 1, 2, HABIT.WAIT); // under 1: in that cell
    if (s.ride) p.due = riders.faces(s.ride, p.x, p.y);
  }
  const taken = (r, q) => records.some((o) => o !== r && o.p && o.s?.ride && o.stop?.x === q.x && o.stop.y === q.y);
  const placeAt = (r) => riders.spots(r.s.ride.on).find((q) => !taken(r, q) && (citizens.room(q.x, q.y) || (r.p && nextTo(r.p, q, 0))));

  // One at a time through the doors of a bus, from `after` ms on since they opened: its gate when it is somebody's turn, who then calls `through`.
  // By a clock of its own (ms): the city's stands while Kino talks.
  const gates = new Map();
  let ticks = 0;
  function gate(b, after) {
    let g = gates.get(b);
    if (!g) gates.set(b, g = { since: ticks, next: 0 });
    return ticks - g.since < after || ticks < g.next ? null : g;
  }
  const through = (g) => { g.next = ticks + STEP_MS; };
  // At a station: into the bus that stands there for them, else they look out for it.
  function getIn(r, tick) {
    const { p, s: { ride } } = r, b = riders.openFor(ride);
    if (p.move !== 0) return;
    if (!b) { if (tick) { p.due = riders.faces(ride, p.x, p.y); if (!p.habit) p.dir = p.due; } return; }
    const g = gate(b, FIRST_OUT);
    if (!g) return;
    const { x, y } = riders.door(b, ride.on, p.x, p.y, spot);
    if (!citizens.goIn(p, x, y)) return;
    through(g);
    const { stop } = r;
    if (r.s.what === "stop") live(r, r.s.to); // what comes next may not be known yet
    r.stop = stop; r.on = b;
  }
  // On the bus until it opens where they go; at the end of its way, or when it began anew, the timetable knows.
  function riding(r) {
    const { s, on } = r, there = s?.ride && !s.ride.out && riders.openAt(s.ride, on);
    if (!there && s?.ride && !riders.gone(s.ride, on)) return;
    r.on = null;
    if (s) live(r, Math.max(r.at, s.to));
  }
  // Where somebody can step out: on the platform, by the way out first, else on the pavement along it.
  function landing(stop) {
    for (const side of [0, -tile, tile]) { const q = riders.spots(stop).findLast((o) => citizens.room(o.x, o.y + side)); if (q) return { x: q.x, y: q.y + side }; }
    return null;
  }
  function getOut(r, area, view) {
    const { off: ride, to } = r.s, b = riders.opensAt(ride), g = b && gate(b, 0), cell = g && landing(ride.off);
    if (!cell || !place(r, cell.x, cell.y, area, view, riders.door(b, ride.off, cell.x, cell.y))) return; // who cannot come, with the police or in hospital, keeps nobody else in
    through(g);
    r.at = to - r.way.length * UNIT_MS; // the bus may have been early: they keep what it has gained them
    citizens.send(r.p, r.way);
  }

  // To the next stop: nothing comes for them while they are looked at.
  function walkOn(r) {
    const { p } = r, far = (q) => (Math.abs(q.x - p.x) + Math.abs(q.y - p.y)) / tile;
    let best = null;
    for (const q of stops) if (far(q) >= NEXT && walkable(q.x, q.y) && (!best || far(q) < far(best))) best = q;
    r.waited = 0;
    if (!best) return;
    citizens.halt(p);
    r.stop = { x: best.x, y: best.y, waited: 0 };
    askAgain(r);
  }

  function onStreet(r, dt, view, tick) {
    const { p } = r;
    if (p.id !== r.id) { r.p = r.into = null; r.summoned = false; if (r.stray) forget(r); return; } // in by a door, out of view, or recycled
    r.x = p.x; r.y = p.y; r.lies = p.out > 0 ? now + p.out : 0;
    if (p.move === DOORWAY) {
      if (r.on && p.leaving && !r.on.doors) { r.on = null; citizens.turn(p, r.stop.x, r.stop.y); } // it shut its doors
      if (r.into?.gone && p.leaving && r.stop) { r.into = null; citizens.turn(p, r.stop.x, r.stop.y); } // Kino made off with the buseta
      return;
    }
    if (r.summoned && !citizens.held(p)) { r.summoned = r.stray = false; live(r, now); return begin(r); } // let go: from here on their day is their own again
    if (!r.s) {
      renew(r);
      if (r.s && !citizens.held(p)) begin(r);
      return;
    }
    const { s } = r;
    if (!calm(p)) return;
    if ((r.stray || (s.inside && !wayIn(s))) && !inside(view, p.x, p.y)) { r.at = Math.max(r.at, s.from); return citizens.leave(p); }
    if (r.ask) {
      if (!search(r)) return;
      if (!r.way) { r.stray = true; p.lost = false; return; } // no way from here: about until nobody looks
      if (p.move === 0 && ways.nextCell(r.way, cellOf(p.x, p.y)) >= 0) citizens.send(p, r.way);
      return;
    }
    if (p.lost) { if (p.move === 0 && walkable(p.x, p.y)) { if (r.way && !p.way && ways.nextCell(r.way, cellOf(p.x, p.y)) >= 0) citizens.send(p, r.way); else askAgain(r); } return; }
    if (p.way) {
      if (tick && walks(s) && !r.stray) {
        const done = ways.distanceAt(p.way, cellOf(p.x, p.y));
        if (done >= 0) r.at = s.to - (p.way.length - done) * UNIT_MS;
        const late = now - r.at - r.ahead;
        p.haste = late > LATE_MS ? HASTE : 1;
      }
      if (tick && walks(s) && !r.stray && r.spot.moved && walkable(p.x, p.y) && nextTo(p, r.spot, 3)) return arrived(r); // there: not first into the lane
      // At a door they go in; elsewhere, where others stand already, near enough will do.
      if (p.there || (p.stuck > 0 && p.move === 0 && !s.inside && (!walks(s) || s.for.what === "queue" || !doorOf(s.place)) && nextTo(p, s.place, 2) && walkable(p.x, p.y) && !posts.has(cellOf(p.x, p.y)))) arrived(r);
      return;
    }
    if (r.stray) return;
    if (atStop(s)) {
      if (s.what === "stop") { if (r.at < now) r.at = Math.min(now, r.at + dt * HURRY); if (r.at >= s.to) return advance(r); }
      if (s.ride) return r.stop && !nextTo(p, r.stop, 4) ? citizens.halt(p) : getIn(r, tick); // driven off: back again by a proper way, not in from there
      const door = p.move === 0 && bus(p.x, p.y);
      if (door && citizens.goIn(p, door.x, door.y)) { r.into = door.stand; if (s.what === "stop") live(r, s.to); r.at = Math.max(r.at, r.s.from); } else if ((r.waited += dt) > BUS_MS && !(r.waited < 2 * BUS_MS && coming(r.stop.x, r.stop.y))) walkOn(r);
      return;
    }
    if (r.at < now) r.at = Math.min(now, r.at + dt * HURRY); // never ahead of the clock, which stands while Kino talks
    if (r.at >= s.to) return advance(r);
    if (!nextTo(p, r.spot, r.leash + 4)) citizens.halt(p); // driven off: back again
    else if (tick && p.range === 1) settle(r); // keeps up with whom they are with
  }

  // ---- Out of sight
  function drift(r, dt) {
    if (r.ask) return; // while their way is looked for: else a short one would be over before it is found
    if (r.held) r.held = false; else if (r.lies) { if (now > r.lies) r.lies = 0; } else if (r.s && !r.ahead && r.at < now) r.at = Math.min(now, r.at + dt * UNSEEN_HURRY);
  }
  // The stage they are at, when it is over or not known.
  function renew(r) {
    if (r.lies || stages <= 0) return;
    if (!r.s) { if (now >= r.look) { stages--; r.look = now + ASK_MS; live(r, r.since || now); } return; }
    if (r.ahead) { stages--; return live(r, r.s.to + r.ahead); } // not seen to get there: they are
    while (r.s && r.at >= r.s.to && stages > 0) { stages--; live(r, r.at); }
  }

  // Puts them at (x, y) if it is free sidewalk; with `door`, coming out of it.
  function place(r, x, y, area, view, door = null) {
    if (!inside(area, x, y) || (!door && !eager && inside(view, x, y)) || !citizens.room(x, y)) return false;
    const p = citizens.come(r.id, x, y, door, over);
    if (!p) return false;
    r.p = p; r.x = p.x; r.y = p.y;
    return true;
  }
  // As far as the picture is wide: whoever is out of it above or below is further off than those at its sides.
  const fromMiddle = (view, x, y) => Math.sqrt((x - view.x - view.w / 2) ** 2 + ((y - view.y - view.h / 2) * view.w / view.h) ** 2);
  // Somebody out of view and clearly further off gives up their place, from the next update on; whoever is only there to fill the streets, first.
  // Not those on their way in to where they should have been already, nor whom Kino follows or talks with. Whether there was one. passing: only of the passers-by.
  function makeRoom(r, view, passing) {
    let last = null, most = r.far + NEARER;
    for (let i = 0; i < citizens.count; i++) {
      const q = citizens.at(i), far = q.real ? fromMiddle(view, q.x, q.y) : Infinity;
      if (far > most && q.id !== followed && !citizens.talks(q) && !citizens.held(q) && (!passing || passes(lives.get(q.id))) && !q.gone && !(q.out > 0) && !inside(view, q.x, q.y) && !(lives.get(q.id)?.ahead > 0)) { most = far; last = q; }
    }
    if (last) citizens.leave(last);
    return !!last;
  }
  // On their way, by a door or at a shop; not at a park, a court or a plaza, in a queue or at a stall. Nor whoever lies there.
  const passes = (r) => !r || (!r.lies && (!r.s || walks(r.s) || !(OPEN.has(r.s.place.kind) || r.s.place.kind === "stall" || r.s.what === "queue" || r.s.ride)));
  const NOBODY = { far: 0 }, passing = () => { let n = 0; for (let i = 0; i < citizens.count; i++) if (!citizens.at(i).yard && passes(lives.get(citizens.at(i).id))) n++; return n; };
  // Out of a door in view, or followed by Kino: before the limit and before the passers-by.
  const isFirst = (r) => r.held || r.id === followed;
  // Both walk, side by side or one behind the other; whoever stands at a door is only passed by.
  function follow(view, dt) {
    const x = view.x + view.w / 2, y = view.y + view.h / 2, walking = Math.hypot(x - midX, y - midY) > dt / 100;
    midX = x; midY = y;
    let most = FOLLOW_MS;
    for (let i = 0; i < records.length; i++) {
      const r = records[i], near = r.p && Math.hypot(r.p.x - x, r.p.y - y) < FOLLOWED;
      if (!near) r.beside = 0; else if (walking && r.p.way) r.beside += dt;
      if (near && r.id === followed) keptUntil = now + KEPT_MS;
      if (r.beside >= most) { most = r.beside; followed = r.id; keptUntil = now + KEPT_MS; }
    }
    if (now > keptUntil) followed = -1;
  }
  // Those who are due in the area and not there: who comes first, then the nearest to the middle of the view.
  const due = [], nearest = (a, b) => isFirst(b) - isFirst(a) || a.far - b.far;
  function comeAll(area, view) {
    due.length = 0;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (r.p || r.on || (!r.lies && (!r.s || r.s.inside || (walks(r.s) && !r.way)))) continue;
      let at = r;
      if (!r.lies) at = walks(r.s) ? ways.alongWay(r.way, r.way.length - left(r), spot) : r.spot;
      if (!inside(area, at.x, at.y)) continue;
      r.far = fromMiddle(view, at.x, at.y);
      r.held = !r.lies && walks(r.s) && r.at - r.s.from < AT_THE_DOOR && inside(view, r.s.start.x, r.s.start.y) && (r.s.off ? now - (r.due ||= now) < STATION_MS : now - r.at < WAIT_OUT && !!doorOf(r.s.start));
      due.push(r);
    }
    due.sort(nearest);
    let passers = passing();
    for (let i = 0; i < due.length; i++) {
      const r = due[i], full = citizens.count - citizens.extras >= citizens.limit, many = passers >= PASSING && passes(r), first = isFirst(r);
      over = first ? EXTRA : 0;
      if (!r.p && ((!full && !many) || (first && (r.id === followed || passers < PASSING + EXTRA)))) { enter(r, area, view); if (r.p && passes(r)) passers++; }
      if ((full || many) && now >= r.asked) { // once: there may be no room for them all the same
        if (makeRoom(r, view, many)) r.asked = now + 2000; else if (full && !many && !first) break;
      }
    }
    over = 0;
    if (passers > PASSING) makeRoom(NOBODY, view, true); // they came out of doors, or out of a park
  }

  // Along the way of a stage: where own time has them, or as near as there is room. In view already: back to where they were last out of
  // it, or out of the door they set off from. null when all of it is in view and began at no door.
  function comeAlong(r, s, way, area, view) {
    const { length } = way, d0 = Math.min(length, Math.max(0, length - Math.max(0, s.to - r.at) / UNIT_MS));
    const came = (d) => {
      if (d < 0 || d > length) return false;
      ways.alongWay(way, d, spot);
      const { dir } = spot;
      if (!place(r, spot.x, spot.y, area, view)) return false;
      r.at = s.to - (length - d) * UNIT_MS; r.p.dir = dir;
      return true;
    };
    ways.alongWay(way, d0, spot);
    if (eager || !inside(view, spot.x, spot.y)) for (let k = 0; k < 7; k++) if (came(d0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * tile)) return true;
    if (eager) return false;
    let hidden = false;
    for (let d = d0 - tile; d >= 0; d -= tile) {
      ways.alongWay(way, d, spot);
      if (!inside(area, spot.x, spot.y)) return false;
      if (inside(view, spot.x, spot.y)) continue;
      hidden = true;
      if (came(d)) return true;
    }
    const door = doorOf(s.start);
    if (hidden || !door) return hidden ? false : null;
    if (!place(r, s.start.x, s.start.y, area, view, door)) return false;
    r.at = s.to - length * UNIT_MS;
    return true;
  }

  // Where they are is in view: they come walking, by the way they took to get there, or by one before it; a bit late.
  const stageBefore = (r, s, n) => { stages--; const q = routines.stageAt(whoOf(r), s.from - 1); return { s: q, ask: walks(q) ? routines.askWay(whoOf(r), q) : null, way: null, other: false, n }; };
  function comeWalking(r, area, view) {
    const { s, at } = r;
    if (!r.back && stages <= 0) return;
    const b = r.back ??= walks(s) ? { s, ask: null, way: r.way, other: false, n: 0 } : stageBefore(r, s, 1);
    if (b.s.simple) return;
    if (!search(b)) return;
    if (b.way) {
      if (b.s !== s) r.at = b.s.to;
      const came = comeAlong(r, b.s, b.way, area, view);
      if (came) {
        if (b.s !== s) { r.s = b.s; r.ahead = at - b.s.to; } // and then straight on to where they are now
        r.way = b.way; r.ask = r.back = null;
        return citizens.send(r.p, r.way);
      }
      r.at = at;
      if (came === false) return; // no room just now
      if ((b.s.start.kind === "stop" || b.s.off) && !b.other) { b.other = true; b.way = null; b.ask = askFrom(r, b.s); if (b.ask) return; } // as if they had got off at another
    }
    if (b.n < BACK && stages > 0) r.back = stageBefore(r, b.s, b.n + 1);
  }

  function enter(r, area, view) {
    const { s } = r;
    if (r.lies) { if (!inside(view, r.x, r.y)) r.p = citizens.back(r.id); return; }
    if (walks(s)) {
      if (!r.way) return;
      if (r.held && s.off) return getOut(r, area, view);
      if (comeAlong(r, s, r.way, area, view) === null) return comeWalking(r, area, view);
      if (r.p) citizens.send(r.p, r.way);
      return;
    }
    if (s.ride) { // at the station
      if (!eager && inside(view, s.place.x, s.place.y)) return comeWalking(r, area, view);
      const q = placeAt(r);
      if (q && place(r, q.x, q.y, area, view)) waitHere(r);
      return;
    }
    const door = doorOf(s.place), { range, spot: at } = r;
    if (eager || !inside(view, at.x, at.y)) {
      const c = Math.floor(at.x / tile), row = Math.floor(at.y / tile), reach = Math.floor(range), n = 2 * reach + 1, first = hash(1, r.id, 60) % (n * n);
      for (let k = 0; k < n * n; k++) {
        const j = (first + k * 8) % (n * n), dc = j % n - reach, dr = Math.floor(j / n) - reach;
        if (range >= 1 && posts.has((row + dr) * cols + c + dc)) continue; // the seller's
        if (at.moved && citizens.lane((c + dc + 0.5) * tile, (row + dr + 0.5) * tile)) continue; // there is room where they are about
        if (dc * dc + dr * dr <= range * range && place(r, (c + dc + 0.5) * tile, (row + dr + 0.5) * tile, area, view)) return atStop(s) ? waitHere(r) : settle(r);
      }
      return;
    }
    if (s.to - r.at < 5000) return;
    if (door) { if (place(r, s.place.x, s.place.y, area, view, door)) settle(r); return; }
    comeWalking(r, area, view);
  }
  // On foot from the stop nearest to the one they got off at that is some way off.
  function askFrom(r, s) {
    const far = (q) => (Math.abs(q.x - s.start.x) + Math.abs(q.y - s.start.y)) / tile;
    let best = null;
    for (const q of stops) if (far(q) >= STEP && walkable(q.x, q.y) && (!best || far(q) < far(best))) best = q;
    return best && ways.ask(best, s.place, r.id, true);
  }

  // ---- Who is near
  function record(id) { const r = { id, who: null, p: null, s: null, at: now, since: 0, look: 0, way: null, ask: null, back: null, x: 0, y: 0, lies: 0, held: false, far: 0, asked: 0, mark: 0, tries: 0, waited: 0, ahead: 0, beside: 0, range: 0, rest: 0, reach: 0, leash: 0, spot: { x: 0, y: 0, moved: false }, does: null, stray: false, dog: false, stop: null, on: null, due: 0, summoned: false }; lives.set(id, r); records.push(r); return r; }
  // From the end of the list to its beginning while going through it: the last one takes the place of whoever goes.
  function forget(r) { lives.delete(r.id); records[records.indexOf(r)] = records.at(-1); records.pop(); }
  // The timetable is asked with squares as high as the area, side by side.
  function gather(area) {
    const wide = area.w >= area.h, r = Math.min(area.w, area.h) / 2 + AHEAD, long = Math.max(area.w, area.h) / 2 + AHEAD, cx = area.x + area.w / 2, cy = area.y + area.h / 2, n = Math.ceil(long / r);
    round++;
    for (let k = 0; k < n; k++) {
      const off = (2 * k + 1 - n) * (long - r) / Math.max(1, n - 1);
      for (let i = 0, count = table.near(cx + (wide ? off : 0), cy + (wide ? 0 : off), r, now, found); i < count; i++) if (!gone(found[i])) (lives.get(found[i]) ?? record(found[i])).mark = round;
    }
    for (let i = records.length - 1; i >= 0; i--) { const r = records[i]; if (r.mark !== round && !r.p && !r.on && !r.lies && r.at <= now && now - r.at < 2 * ASK_MS) forget(r); } // not who is ahead of the timetable, out of a bus that was early
  }
  // Whoever only fills the streets, once it is known where they should be: off they go.
  function adopt(p) {
    if (p.real || citizens.held(p) || stages <= 0 || gone(p.id)) return;
    const v = verdicts.get(p.id);
    if (v && v.look > now) return;
    stages--;
    if (routines.stageAt(who(p.id), now).simple) { verdicts.set(p.id, { ok: true, until: Infinity, look: now + 1000 }); return; }
    const r = lives.get(p.id) ?? record(p.id); // gather() may have seen them first
    r.p = p; r.stray = true;
    live(r, now);
    begin(r);
  }

  function* filling(area, view) {
    eager = true;
    stages = states = Infinity;
    gather(area);
    for (const r of records) {
      if (!r.p && !r.on) { r.look = 0; renew(r); search(r); }
      yield;
    }
    comeAll(area, view);
    eager = false;
  }

  // Two who are together live one time: whoever is in the streets has the other come, too, where they are.
  function bring(r, area, view) {
    const id = r.s.with;
    let m = lives.get(id);
    if (gone(id) || m?.p || m?.lies) return;
    if (!m) { // the timetable may not have got to them yet: asked with whoIs, once in a while
      if (stages <= 0 || now < r.look) return;
      stages--; r.look = now + 1000;
      if (routines.stageAt(who(id), r.s.from).simple) return;
      m = record(id);
    }
    if (!m.s || m.s.from !== r.s.from || m.s.what !== r.s.what) { if (stages <= 0) return; stages--; live(m, r.s.from); }
    if (m.s?.from !== r.s.from || m.s.with !== r.id) return; // it is not together, whatever it says of them (a guest and their host)
    m.at = r.at;
    if (walks(m.s) && r.way && !r.tries) { m.way = r.way; m.ask = null; }
    m.far = r.far;
    if (citizens.count - citizens.extras < citizens.limit && (m.way || !walks(m.s))) enter(m, area, view);
  }
  function pairUp(r) {
    const m = mateOf(r), { p } = r, linked = p.mate && p.mate.id === p.mateId;
    if (m && !linked && r.id > m.id && (m.p.x - p.x) ** 2 + (m.p.y - p.y) ** 2 < 200 * 200) citizens.pair(p, m.p);
    else if (linked && r.id > p.mateId && !m) citizens.pair(p, null);
  }

  // The moment of their day they are living, or null while nobody knows it. On the street nobody is indoors yet, at work or on the bus: they are
  // still on the way there.
  function time(id) {
    const r = lives.get(id);
    if (!r?.s || r.stray) return null;
    if (!r.p || !r.s.inside) return Math.max(r.s.from, Math.min(r.at, r.s.to - 1));
    for (let k = 0, s = r.s; k < BACK; k++) { const at = s.from - 1; s = routines.stageAt(whoOf(r), at); if (!s.inside) return at; }
    return null;
  }

  const find = (id) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i); return null; };

  return {
    time,
    /** Those who wait at a stop for a bus, into `out`: { x, y (the stop's), waited (ms) } each. */
    waiting(out) {
      out.length = 0;
      for (const r of records) if (r.p && r.p.id === r.id && r.s && !r.s.ride && r.stop && atStop(r.s) && !r.p.way && !r.p.lost && !r.ask && !r.stray && calm(r.p)) { r.stop.waited = r.waited; out.push(r.stop); }
      return out;
    },
    /** Do they stand at a station, waiting for a TransmiKino? */
    atStation(id) { const r = lives.get(id); return !!r?.s?.ride && r.s.what !== "way" && !!r.p && !r.p.way && !r.stray; },
    /** How many ms they may still stand and talk: on their way, before they have to hurry; at a place, until they leave; at a stop, until a bus comes. */
    spare(id) {
      const r = lives.get(id);
      if (!r?.p || !r.s || r.stray) return Infinity;
      if (r.p.way) return LATE_MS - (now - r.at - r.ahead);
      if (r.p.lost || r.ask) return 0;
      if (atStop(r.s)) return r.s.ride ? (riders.openFor(r.s.ride) ? 0 : Infinity) : r.stop && soon(r.stop.x, r.stop.y) ? 0 : Infinity;
      return Math.max(r.s.to - now, (r.s.to - r.at) / HURRY); // their own time is behind the clock at times, and then runs faster
    },
    /** Somebody is wanted at (x, y), by the police or by the story, whatever their day says: held under `by`. Somebody already in the street is held
     *  where they are, whatever (x, y). False if that cannot be: drowned, on a bus, on the floor, in somebody else's hands; or (x, y) in a wall or the
     *  road, beyond where the streets reach, or in view (not asked while the screen is black: unseen). citizens.release lets
     *  them go on with their day from there. */
    summon(id, x, y, by, unseen = false) {
      if (gone(id)) return false;
      let p = find(id);
      if (p ? citizens.held(p) || p.out > 0 || p.sink > 0 : lives.get(id)?.lies || lives.get(id)?.on || (!unseen && inside(seenNow, x, y)) || !walkable(x, y) || (streets && !inside(streets, x, y)) || !(p = citizens.arrive(id, x, y))) return false;
      citizens.hold(p, by);
      if (!citizens.held(p)) return false;
      const r = lives.get(id) ?? record(id);
      r.p = p; r.x = p.x; r.y = p.y; r.summoned = true; r.stray = false;
      return true;
    },
    /** Do they stand at a stop, waiting for a bus? */
    atStop(id) { const r = lives.get(id); return !!r?.s && !r.s.ride && (r.s.what === "stop" || r.s.what === "bus") && !!r.p && !r.p.way && !r.stray; },
    /** Every frame, after citizens.update. ms: the clock's; area: where people live; view: what the camera shows and a margin; unseen: the
     *  screen is black. */
    update(dt, ms, area, view, unseen = false) {
      if (Math.abs(ms - now) > 60000) for (let i = records.length - 1; i >= 0; i--) if (records[i].p) records[i].stray = true; else forget(records[i]); // the clock was set
      now = ms; seenNow = view; streets = area;
      stages = STAGES; states = STATES;
      table.step(ms, unseen ? UNSEEN : table.ready(Math.floor(ms / DAY)) ? OTHER_DAYS : FIRST_DAY, area.x + area.w / 2, area.y + area.h / 2);
      sinceTick += dt; sinceAsk += dt; ticks += dt;
      const tick = sinceTick >= TICK_MS, passed = sinceTick;
      if (tick) sinceTick = 0;
      if (sinceAsk >= ASK_MS) { sinceAsk = 0; gather(area); }
      for (let i = records.length - 1; i >= 0; i--) {
        const r = records[i];
        if (r.p) onStreet(r, dt, view, tick);
        else if (r.on) riding(r);
        else { if (tick) drift(r, passed); renew(r); search(r); if (r.back) search(r.back); }
      }
      if (!tick) return;
      for (const b of gates.keys()) if (!b.doors) gates.delete(b);
      follow(view, passed);
      comeAll(area, view);
      for (let i = 0; i < records.length; i++) { const r = records[i]; if (r.p?.id === r.id && r.s && !r.stray) { if (r.s.with != null && !r.s.inside) bring(r, area, view); pairUp(r); } }
      for (let i = 0; i < citizens.count; i++) adopt(citizens.at(i));
    },
    /** Kino is elsewhere all at once, or the clock jumped, and the screen is black: whoever is up and about goes, for `fill` to find them where
     *  they should be. Before citizens.update. (x, y): where he is now; n: states to work out if the day is not known yet. */
    clear(ms, x, y, n = 0) {
      now = ms;
      for (let i = citizens.count - 1; i >= 0; i--) { const p = citizens.at(i); if (!(p.out > 0) && !citizens.lifted(p)) citizens.leave(p); } // nor whoever is being carried
      for (let i = records.length - 1; i >= 0; i--) if (!(records[i].p?.out > 0) && !(records[i].p && citizens.lifted(records[i].p)) && !(records[i].lies > now)) forget(records[i]);
      if (!table.ready(Math.floor(ms / DAY))) table.step(ms, n, x, y);
    },
    /** Everybody who is about in the area, at once and in view too: the camera has not been there. */
    fill(area, view) { drain(filling(area, view)); },
    /** fill in steps, for the loading (loading.mjs): nothing else may ask anything of this until it is done. */
    filling,
    /** May this neighbour of a block walk about? Only while nobody knows where they should be, and not all of them. */
    fills(id) {
      if (table.ready(Math.floor(now / DAY)) || !all.has(id) || lives.has(id) || hash(1, id, 61) % 100 >= SHARE * 100 || passing() >= PASSING) return false;
      let v = verdicts.get(id);
      if (!v || v.until <= now) {
        const s = routines.stageAt(who(id), now), { sx, sy } = sectorOf(id), near = Math.abs(s.place.x - (sx * 8 + 4) * tile) + Math.abs(s.place.y - (sy * 8 + 4) * tile) < REACH;
        verdicts.set(id, v = { ok: !!s.simple && s.what !== "sleep" && near, until: now + 30000, look: 0 });
      }
      return v.ok;
    },
    /** Works out the days of those nearest to (x, y) while nothing moves on the screen: before the streets are first filled, on the title. */
    warm(ms, x, y, n = UNSEEN) { now = ms; table.step(ms, n, x, y); },
    /** warm in steps, for the loading. */
    warming(ms, x, y, n) { now = ms; return table.stepping(ms, n, x, y); },
    /** Something happened to them that changes their day (`changes` of routines.mjs says what): asked again as soon as it is worked out. */
    changed(id, at = now) {
      table.again(id);
      const r = lives.get(id);
      if (r && gone(id)) return forget(r); // the drowned have no day
      if (r) { r.s = null; r.since = at; r.look = 0; r.ask = r.way = null; r.stray = false; if (r.p) citizens.halt(r.p); }
    },
    /** Where somebody is, the one answer: { x, y, inside, stage }, in the streets or not; null for the drowned. */
    where(id) {
      if (gone(id)) return null;
      const r = lives.get(id), s = r?.s ?? routines.stageAt(who(id), r?.at ?? now);
      if (r?.p) return { x: r.p.x, y: r.p.y, inside: false, stage: s };
      if (r?.on) return { x: r.on.x, y: r.on.y, inside: true, stage: s };
      if (r?.way && walks(s)) { ways.alongWay(r.way, r.way.length - left(r), spot); return { x: spot.x, y: spot.y, inside: s.inside, stage: s }; }
      const k = s.start ? Math.max(0, Math.min(1, (now - s.from) / (s.to - s.from))) : 1, from = s.start ?? s.place;
      return { x: from.x + (s.place.x - from.x) * k, y: from.y + (s.place.y - from.y) * k, inside: s.inside, stage: s };
    },
    /** What they are at, in words, { es, en }; null while nobody knows. */
    says(id) {
      const at = time(id);
      return at === null ? null : routines.sayStage(whoOf(lives.get(id)), at);
    },
    /** The like they do on a day, { key, from, to }, or false for none; undefined while nobody knows. */
    liked(id, day) {
      if (gone(id) || Math.abs(day - Math.floor(now / DAY)) > 1) return undefined; // other days are not worked out
      const list = routines.dayOf(who(id), day);
      return list[0].simple ? undefined : list.find((s) => s.what === "like") ?? false;
    },
    /** Are they out with the dog? undefined while nobody knows. */
    withDog: (id) => { const r = lives.get(id); return r?.s && !r.stray ? r.dog : undefined; },
    lives, table,
  };
}
