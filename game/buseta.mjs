// The busetas stop for who waits at the kerb. Pure: they are cars of traffic.mjs, told to halt and to resume.
//
// fleetOf(vehicles)  those of vehicles.mjs with more busetas among them
// createBerths({ lanes, signals, isCross })  -> berths(x, y): where a buseta can stand for who waits at that point of the pavement, on its right: all
//   of it on plain lane, before the crosswalk or behind it, and one can be sent there; [{ x, y (its middle), dir, node (under its nose) }], the nearest door
//   first; [] when none can
// createBusetas({ traffic, lanes, berths, holds, fits })  holds(car): has somebody else stopped it, or got into it? fits(car): may it be put there?
//   update(dt, waiting, view)  after traffic.update; waiting: those who stand at a stop, { x, y, waited (ms) } each; view: where no car may appear
//   coming(x, y)  is one on its way to that stop?
//   soon(x, y)  is one there, or some SOON_MS away as it drives now? Not while it stands at a light
//   door(x, y)  into the one that stands there for who waits at that point: { x, y, stand }, once every BOARD_MS; else null. stand.gone: Kino has made off with it
import { DIR } from "./lanes.mjs";
import { VEHICLES } from "./vehicles.mjs";

const { length: LENGTH, width: WIDTH } = VEHICLES.find((v) => v.id === "buseta");
const SEARCH = 5, REACH = 3.5, ROWS = 2.7; // cells along the lane; cells from somebody to its door, at most, along it and to its side: two may stand one behind the other
const DOOR = 0.3 * LENGTH; // its front door, ahead of its middle
const STAND_MS = 2500, BOARD_MS = 500, LONG_MS = 8000; // it stands for so long, one gets in every so often; at most
const ROUND_MS = 10000, PATIENT_MS = 35000, AGAIN_MS = 1000, RETRY_MS = 300, PLACES = 3; // after so long one is sent for them; another, though one is on its way; the next after one was sent; tried again when it was no use, at so many places each time
const AWAY = 160, UP = 24, GAP = 20; // u: from the last stop on it may stop again; nodes up its way it is looked for a place (traffic.mjs knows 24 ahead); u between two cars that stand, as traffic.mjs
const SOON_MS = 6000;
const BRAKE = 400; // u/s2, as traffic.mjs
const PICTURE = [422, 217]; // u: half of what the camera shows round who waits, and a little: no car may appear in it

/** The vehicles for traffic.mjs, with busetas enough for people who wait at several corners at once: two or three in a fleet of twenty. */
export const fleetOf = (vehicles) => vehicles.map((v) => (v.id === "buseta" ? { ...v, weight: 3 } : v));

export function createBerths({ lanes, signals, isCross, tile = 32 }) {
  const { nodes } = lanes, inJ = new Set(signals.junctions.flatMap((j) => j.cells.map((k) => k.r * lanes.cols + k.c))), known = new Map();
  const plain = (c, r, d) => { const n = lanes.at(c, r, d); return n >= 0 && !isCross(c, r) && !inJ.has(r * lanes.cols + c) && nodes[n].next.length === 1 && nodes[n].prev.length === 1 && nodes[nodes[n].next[0]].dir === d ? n : -1; };
  const cells = Math.ceil((LENGTH + 4) / tile); // under it, its nose at the edge of the first
  // Node -> [a node before it, how far] for a bus: at the lights straight on or to the right, but not right onto or off a street with a busway (traffic.mjs).
  const before = nodes.map(() => []), at = (n) => nodes[n].r * lanes.cols + nodes[n].c;
  nodes.forEach(({ next, c, r }, n) => { if (!inJ.has(at(n))) for (const m of next) for (const x of inJ.has(at(m)) ? [0, 1].map((k) => (k && (nodes[m].wide || nodes[signals.exitOf(m, 1)]?.wide) ? -1 : signals.exitOf(m, k))) : [m]) if (x >= 0) before[x].push([n, Math.abs(nodes[x].c - c) + Math.abs(nodes[x].r - r)]); });
  // Can one be sent there for who waits at that cell? Only from out of the picture, and no further off than traffic.mjs knows its way.
  function served(node, c, r) {
    const far = new Map([[node, 0]]);
    for (const [n, k] of far) {
      if (Math.abs(nodes[n].c - c) * tile > PICTURE[0] + LENGTH / 2 || Math.abs(nodes[n].r - r) * tile > PICTURE[1] + LENGTH / 2) return true;
      for (const [m, d] of before[n]) if (k + d <= UP && !far.has(m)) far.set(m, k + d);
    }
    return false;
  }
  function find(c, r) {
    const out = [];
    for (let d = 0; d < 4; d++) {
      const [hx, hy] = DIR[d], c0 = c + hy, r0 = r - hx; // the lane on their left as they look along it
      if (lanes.at(c0, r0, d) < 0) continue;
      let best = null, far = REACH * tile;
      for (let k = -SEARCH; k <= SEARCH; k++) {
        const node = plain(c0 + hx * k, r0 + hy * k, d);
        let ok = node >= 0;
        for (let q = 1; q < cells && ok; q++) ok = plain(c0 + hx * (k - q), r0 + hy * (k - q), d) >= 0;
        const s = (k + 0.5) * tile - 2 - LENGTH / 2, apart = Math.hypot(s + DOOR, tile); // of its middle from theirs, along
        if (ok && apart < far) { far = apart; best = { x: (c0 + 0.5) * tile + hx * s, y: (r0 + 0.5) * tile + hy * s, dir: d, node, apart }; }
      }
      if (best && served(best.node, c, r)) out.push(best);
    }
    return out.sort((a, b) => a.apart - b.apart);
  }
  return (x, y) => { const c = Math.floor(x / tile), r = Math.floor(y / tile), key = r * lanes.cols + c; return known.get(key) ?? known.set(key, find(c, r)).get(key); };
}

export function createBusetas({ traffic, lanes, berths, holds = () => false, fits = () => true, tile = 32 }) {
  const { nodes } = lanes, mine = traffic.cars.filter((c) => c.vehicle.id === "buseta"), stands = new Map(), at = { x: 0, y: 0, stand: null }; // stands: car -> { ms, next, left, gone (Kino has it) }
  let sinceSent = AGAIN_MS, tried = 0;
  const inside = (v, x, y) => x > v.x - LENGTH / 2 && x < v.x + v.w + LENGTH / 2 && y > v.y - LENGTH / 2 && y < v.y + v.h + LENGTH / 2;
  const near = (c, { x, y }) => { const s = (y - c.y) * c.hx - (x - c.x) * c.hy; return s > tile / 2 && s < ROWS * tile && Math.abs((x - c.x) * c.hx + (y - c.y) * c.hy - DOOR) < REACH * tile; };
  // How far it has yet to go to that berth, along its lane; Infinity when it is not on its way there.
  const ahead = (c, b) => { const [hx, hy] = DIR[b.dir]; return c.hx === hx && c.hy === hy && Math.abs((b.y - c.y) * hx - (b.x - c.x) * hy) < 2 ? (b.x - c.x) * hx + (b.y - c.y) * hy : Infinity; };

  const comes = (c, w) => c.placed && berths(w.x, w.y).some((b) => (ahead(c, b) > 0 && ahead(c, b) < Infinity) || c.ahead.includes(b.node));

  // Before the berth on some way to it, out of the picture, on a plain piece with nobody about; and only if its way leads by.
  // Whether one is on its way; none is taken off the street before there is a place for it.
  function send(w, waiting, view) {
    const car = mine.find((c) => !stands.has(c) && !waiting.some((q) => comes(c, q)) && !holds(c) && !c.halted && !c.halting && !c.loose && !(c.placed && inside(view, c.x, c.y)));
    if (!car) return false;
    const i = traffic.cars.indexOf(car), places = [];
    for (const b of berths(w.x, w.y)) {
      const todo = [b.node], seen = new Set(todo); // the nearest first, round corners too
      for (let k = 0, left = 1; k < UP && todo.length; left--) {
        if (!left) { k++; left = todo.length; }
        const n = todo.shift(), [to] = nodes[n].next, x = (nodes[n].c + 0.5) * tile, y = (nodes[n].r + 0.5) * tile;
        for (const m of nodes[n].prev) if (!seen.has(m)) { seen.add(m); todo.push(m); }
        if (n === b.node || inside(view, x, y) || nodes[n].next.length > 1 || nodes[n].prev.length > 1 || nodes[to].next.length > 1 || nodes[to].dir !== nodes[n].dir) continue;
        // Room for either to stop behind the other from its speed, as when traffic.mjs puts one there: more, and in a full street there is none.
        if (!traffic.cars.some((c) => c !== car && c.placed && Math.hypot(c.x - x, c.y - y) < (LENGTH + c.vehicle.length) / 2 + GAP + Math.max(car.cruise, c.speed) ** 2 / (2 * BRAKE) + 2)) places.push([b, n, to, x, y]);
      }
    }
    // A few at a time, as each costs a tenth of a frame: the next ones when it is tried again.
    for (let k = 0; k < Math.min(PLACES, places.length); k++) { const [b, n, to, x, y] = places[tried++ % places.length]; for (let turn = 0; turn < 4; turn++) {
      traffic.put(i, x, y, n, to, nodes[to].next[0]);
      if (car.ahead.includes(b.node) && car.nres >= 3 && car.boxS < 0 && fits(car)) return true; // not so near a light that it could not stop, as when traffic.mjs puts one there
    } }
    if (places.length) traffic.remove(car);
    return false;
  }

  return {
    update(dt, waiting, view) {
      for (const c of mine) {
        const s = stands.get(c);
        if (!s) {
          if (!c.placed || c.halted || c.halting || c.loose || holds(c)) continue;
          for (const w of waiting) for (const b of berths(w.x, w.y)) {
            const d = ahead(c, b);
            if (d > -tile / 2 && d <= c.speed * (c.speed / (2 * BRAKE) + dt / 1000) + 1 && !stands.has(c) && traffic.halt(c)) stands.set(c, { ms: 0, next: 0, left: false, x: 0, y: 0 });
          }
          continue;
        }
        if (!c.placed || c.loose || holds(c)) { s.gone = true; stands.delete(c); continue; }
        if (s.left) { if (!c.halted && Math.hypot(c.x - s.x, c.y - s.y) > AWAY) stands.delete(c); continue; }
        if (!c.halted) continue; // braking, or rolling on to where it can stand
        s.ms += dt; s.next -= dt;
        if (s.ms >= LONG_MS || (s.ms >= STAND_MS && !waiting.some((w) => near(c, w)))) { s.left = true; s.x = c.x; s.y = c.y; traffic.resume(c); }
      }
      if ((sinceSent += dt) < AGAIN_MS) return;
      // The one who has waited longest, unless one is on its way to them: it may have long red lights before it.
      let w = null;
      for (const q of waiting) if (q.waited > ROUND_MS && (!w || q.waited > w.waited)) w = q;
      if (!w || (w.waited < PATIENT_MS && mine.some((c) => comes(c, w)))) return;
      sinceSent = send(w, waiting, view) ? 0 : AGAIN_MS - RETRY_MS;
    },
    /** Is one on its way to who waits at that stop, or standing there? */
    coming(x, y) { const w = { x, y }; return mine.some((c) => comes(c, w) || (stands.has(c) && !stands.get(c).left && near(c, w))); },
    soon(x, y) {
      const w = { x, y };
      return mine.some((c) => (stands.has(c) ? !stands.get(c).left && near(c, w) : c.placed && berths(x, y).some((b) => (c.ahead.includes(b.node) || (ahead(c, b) > 0 && ahead(c, b) < Infinity)) && Math.abs(b.x - c.x) + Math.abs(b.y - c.y) <= c.speed * SOON_MS / 1000)));
    },
    door(x, y) {
      for (const [c, s] of stands) {
        if (s.left || !c.halted || s.next > 0 || !near(c, { x, y })) continue;
        s.next = BOARD_MS; at.stand = s;
        at.x = c.x + c.hx * DOOR - c.hy * (WIDTH / 2 - 6); at.y = c.y + c.hy * DOOR + c.hx * (WIDTH / 2 - 6);
        return at;
      }
      return null;
    },
  };
}
