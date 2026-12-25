// A vehicle of traffic.mjs with somewhere to go: it finds its way along the lanes, the lights turn green before it, and it stops near a point. Pure; it
// drives by the rules of all the others, and says nothing of who is in it.
//
// createEmergency({ traffic, lanes, signals, clear, isCross })  its cars: those of createTraffic's `extra`, several at once; clear(J): may the lights of
//   junction J be hurried now (createClear)?
//   call(car, x, y, view, { speed, calm })  puts it out of view ({ x, y, w, h }) on a way of at most 45 cells to a stop near that point; false: there is none, or no room
//     (calm: as one car more, neither the lights nor those before it hurried)
//     on it now (ask again in half a second: it takes 1 or 2 ms). One that is on the street already goes there from where it is. speed: u/s, as far as it can still brake for what it is let into
//   aim(car, x, y)  another point, as often as one likes: a new way is looked for when another bit of lane is the nearest to it, twice a second at most
//   leave(car)      drives off by any way, off the street once 160 out of view; cancel(car): as soon as it is out of view, and by the lights of all
//   state(car)      "off" | "coming" | "there" | "near" (it stands, but no lane comes nearer to the point than FAR) | "leaving"
//   stop(car)       { x, y, dir } where its middle will stand, or stands; null while it has no place to go to
//   update(dt, tMs, view)  after traffic.update, before the people
// createClear({ lanes, signals, isCross, people, buses })  people: { count, at(i) }, buses: those of transit.mjs -> clear(J)
import { DIR } from "./lanes.mjs";
import { PACE } from "./driving.mjs";

const SPEED = 160 * PACE, BRAKE = 400; // u/s; u/s2, as traffic.mjs
const LIMIT = 45, FURTHER = 90, NEAR = 12, WIDER = 30, BAND = 3, FAR = 160; // cells of driving at most: from out of view, and for one on its way; cells round the point where it may stop, and further than the nearest stop; u
const TURN = 4, LIGHT = 5, WALK = 4, SHARED = 12; // what these cost, in cells of driving: a turn, a light, a cell on foot from where it stops, the lane another one goes to
const TRIES = 40, BEFORE = 8, OUT = 160; // places it is tried to be put at; cells from which the lights and the cars before it hurry; u
const HURRY = 1.3, HURRIED = 180 * PACE, LOOK = 20; // how much faster those drive, u/s at most (or they could not stop in what they hold), cells they get to in 3 s
const TRIP_MS = 40000, STUCK_MS = 8000, QUEUE_MS = 1500, AGAIN_MS = 500, SLOW = 5;
const WALKING = 1; // a person's move, as in citizens.mjs

// By cell: the junction it is part of (at), and the one whose crosswalk it is on (cross); -1: none.
function junctionCells({ nodes, cols, rows }, signals, isCross) {
  const at = new Int16Array(cols * rows).fill(-1), cross = new Int16Array(cols * rows).fill(-1);
  signals.junctions.forEach((J, j) => { for (const { c, r } of J.cells) at[r * cols + c] = j; });
  for (const { c, r } of nodes) if (at[r * cols + c] >= 0) for (const [dx, dy] of DIR) {
    const todo = [[c + dx, r + dy]];
    while (todo.length) { // all of it, from kerb to kerb
      const [x, y] = todo.pop(), k = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows || cross[k] >= 0 || at[k] >= 0 || !isCross(x, y)) continue;
      cross[k] = at[r * cols + c];
      for (const [ex, ey] of DIR) todo.push([x + ex, y + ey]);
    }
  }
  return { at, cross };
}

export function createClear({ lanes, signals, isCross, people = null, buses = [], tile = 32 }) {
  const { at, cross } = junctionCells(lanes, signals, isCross), { cols, rows } = lanes;
  const on = (x, y, j) => { const c = Math.floor(x / tile), r = Math.floor(y / tile), k = r * cols + c; return c >= 0 && r >= 0 && c < cols && r < rows && (at[k] === j || cross[k] === j); };
  return (J) => {
    const j = at[J.cells[0].r * cols + J.cells[0].c];
    for (let i = 0; people && i < people.count; i++) { const p = people.at(i); if (on(p.x, p.y, j) || (p.move === WALKING && on(p.tx, p.ty, j))) return false; }
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      if (!b.placed) continue;
      const { gates } = b.line.legs[b.leg]; // those before b.gate it has been let through: it counts on the light it saw coming
      for (let g = 0; g < b.gate; g++) if (gates[g].J === J && b.s - b.vehicle.length < gates[g].end + tile) return false;
    }
    return true;
  };
}

export function createEmergency({ traffic, lanes, signals, clear = () => true, isCross, tile = 32 }) {
  const { nodes, cols, rows } = lanes, { at: jAt, cross } = junctionCells(lanes, signals, isCross), cell = (n) => nodes[n].r * cols + nodes[n].c;
  const X = (n) => (nodes[n].c + 0.5) * tile, Y = (n) => (nodes[n].r + 0.5) * tile, cellsTo = (a, b) => Math.abs(nodes[a].c - nodes[b].c) + Math.abs(nodes[a].r - nodes[b].r);
  const straight = (n) => nodes[n].next.find((m) => nodes[m].dir === nodes[n].dir) ?? -1;
  // where it may stand: one way in and one out, off the junctions and the crosswalks
  const plain = nodes.map(({ c, r, dir, next, prev }, n) => next.length === 1 && prev.length === 1 && nodes[next[0]].dir === dir && nodes[prev[0]].dir === dir && jAt[cell(n)] < 0 && !isCross(c, r));
  const runs = [], hurried = new Map(); // hurried: car -> { cruise (its own), frame }
  let frame = 0, routed = -1; // routed: the last frame a way was looked for

  // Node -> [a node before it, where the move is asked for, which, cells, what else it costs], by the rules of traffic.mjs: a long one turns neither left at a
  // light nor right off or onto a street with a busway in it.
  const graphs = [null, null];
  function graphOf(heavy) {
    const before = nodes.map(() => []);
    nodes.forEach((a, n) => {
      if (jAt[cell(n)] >= 0) return;
      for (const m of a.next) {
        const turn = (nodes[m].dir - a.dir + 4) % 4;
        if (jAt[cell(m)] >= 0) for (const k of heavy ? [0, 1] : [0, 1, 3]) {
          const x = signals.exitOf(m, k);
          if (x >= 0 && !(heavy && k && (nodes[m].wide || nodes[x].wide))) before[x].push([n, m, k, cellsTo(n, x), LIGHT + (k ? TURN : 0)]);
        } else if (cell(m) === cell(n)) { const x = straight(m); if (x >= 0) before[x].push([n, n, turn, cellsTo(n, x), TURN]); } // one turn a cell
        else before[m].push([n, n, nodes[m].turns ? 1 : turn, cellsTo(n, m), 0]);
      }
    });
    return before;
  }

  for (const c of traffic.cars) if (c.reserved) graphs[+(c.vehicle.kind === "heavy")] ??= graphOf(c.vehicle.kind === "heavy"); // while the city is made: the first call would stop a frame for it

  const long = (car) => car.vehicle.length, cost = new Int32Array(nodes.length), cells = new Int32Array(nodes.length);
  // With its nose in that node's cell, all of it on plain lane, and a cell more at each end? A bend there would swing the others over it.
  function room(car, n) {
    if (!plain[n] || !plain[nodes[n].next[0]]) return false;
    for (let k = Math.ceil((long(car) + 4) / tile); k > 0; k--) if (!plain[n = nodes[n].prev[0]]) return false;
    return true;
  }
  const stopAt = (car, n) => { const [hx, hy] = DIR[nodes[n].dir], s = tile / 2 - 2 - long(car) / 2; return { x: X(n) + hx * s, y: Y(n) + hy * s, dir: nodes[n].dir }; };
  // Fills in the way to the point from every node near it: move, the turn to take there; goal, the node where it would stop, -1 where no way is known.
  // band: 0 to the stops nearest to the point, 1 to all within NEAR, 2 to the nearest within WIDER: the next one is for when no way leads to those.
  function field(run, limit, band) {
    const { car, x, y, move, goal } = run, heavy = car.vehicle.kind === "heavy", before = graphs[+heavy] ??= graphOf(heavy), buckets = [], put = (n, c) => (buckets[c] ??= []).push(n);
    const under = (n) => Math.abs(X(n) - x) < tile / 2 + 8 && Math.abs(Y(n) - y) < tile / 2 + 8; // it does not drive over who lies there
    const wide = band < 2 ? NEAR : WIDER, stops = [];
    cost.fill(1e9); goal.fill(-1); move.fill(-1);
    const c0 = Math.floor(x / tile), r0 = Math.floor(y / tile);
    for (let r = r0 - wide; r <= r0 + wide; r++) for (let c = c0 - wide; c <= c0 + wide; c++) for (let d = 0; d < 4; d++) {
      const n = lanes.at(c, r, d);
      if (n < 0 || !room(car, n) || !traffic.open(car, n) || under(n)) continue;
      const s = stopAt(car, n), away = Math.hypot(s.x - x, s.y - y), [hx, hy] = DIR[d];
      if (away > wide * tile || (Math.abs((x - s.x) * hx + (y - s.y) * hy) < long(car) / 2 + 12 && Math.abs((x - s.x) * hy - (y - s.y) * hx) < tile / 2 + 8)) continue;
      // another one goes to that lane: not on top of it nor past it, and to another lane if there is one
      let extra = 0;
      for (const o of runs) if (o !== run && o.stop?.dir === d && o.state !== "leaving" && Math.abs((o.stop.x - s.x) * hy - (o.stop.y - s.y) * hx) < tile / 2) {
        const ahead = (o.stop.x - s.x) * hx + (o.stop.y - s.y) * hy;
        if (Math.abs(ahead) < NEAR * tile) extra = ahead < (long(car) + long(o.car)) / 2 + 24 ? -1 : SHARED;
        if (extra < 0) break;
      }
      if (extra < 0) continue;
      stops.push({ n, away, extra });
    }
    const most = band === 1 ? Infinity : Math.min(...stops.map((s) => s.away)) + BAND * tile;
    for (const { n, away, extra } of stops) if (away <= most) { cost[n] = Math.round(away / tile * WALK) + extra; cells[n] = 0; goal[n] = n; put(n, cost[n]); }
    for (let c = 0; c < buckets.length; c++) for (const n of buckets[c] ?? []) if (cost[n] === c) for (const [m, asked, k, far, more] of before[n]) {
      const all = c + far + more;
      if (cells[n] + far > limit || all >= cost[m] || under(m) || !traffic.open(car, m)) continue;
      cost[m] = all; cells[m] = cells[n] + far; goal[m] = goal[n]; move[asked] = k; put(m, all);
    }
  }

  const inside = (v, car, x, y, by) => { const d = long(car) / 2 + by; return x > v.x - d && x < v.x + v.w + d && y > v.y - d && y < v.y + v.h + d; };
  // Onto the street where the way is the shortest, out of view.
  function enter(run, view) {
    const { car, goal } = run;
    routed = frame;
    const places = [];
    for (let band = 0; band < 3 && !places.length; band++) {
      field(run, LIMIT, band);
      for (let n = 0; n < nodes.length; n++) if (goal[n] >= 0 && goal[n] !== n && plain[n] && !inside(view, car, X(n), Y(n), 16)) places.push(n);
    }
    places.sort((a, b) => cost[a] - cost[b]);
    car.cruise = run.speed; car.steer = run.steer;
    for (let k = 0; k < places.length && k < TRIES; k++) if (traffic.enter(car, places[k])) { run.stop = stopAt(car, goal[places[k]]); return true; }
    car.steer = null;
    return false;
  }

  // The lane cell nearest to a point, -1 if none is within WIDER.
  const isLane = new Uint8Array(cols * rows);
  for (let n = 0; n < nodes.length; n++) if (jAt[cell(n)] < 0) isLane[cell(n)] = 1;
  function laneBy(x, y) {
    const c0 = Math.floor(x / tile), r0 = Math.floor(y / tile);
    let best = -1, far = Infinity;
    for (let k = 0; k <= WIDER && (k - 1) * tile < far; k++) for (let r = Math.max(0, r0 - k); r <= Math.min(rows - 1, r0 + k); r++) for (let c = c0 - k; c <= c0 + k; c += r === r0 - k || r === r0 + k ? 1 : 2 * k) {
      if (c < 0 || c >= cols || !isLane[r * cols + c]) continue;
      const d = Math.hypot((c + 0.5) * tile - x, (r + 0.5) * tile - y);
      if (d < far) { far = d; best = r * cols + c; }
    }
    return best;
  }

  const find = (car) => { for (let i = 0; i < runs.length; i++) if (runs[i].car === car) return runs[i]; return null; };
  const inFront = (car, q) => (q < 0 ? car.to : car.ahead[q]);
  function letGo(run) { if (run.J) signals.release(run.J); run.J = null; }
  function off(run) { letGo(run); run.car.steer = null; runs.splice(runs.indexOf(run), 1); }
  function drive(run, state) { // on, from where it stands or drives
    if (run.told) { run.told = false; traffic.resume(run.car); }
    run.state = state; run.ms = run.still = 0;
  }
  function route(run) {
    run.due = false; run.since = 0;
    const { car, goal } = run;
    run.lost = true; car.steer = run.steer;
    for (let band = 0; band < 3 && run.lost; band++) {
      field(run, FURTHER, band); traffic.reroute(car);
      for (let q = -1; q < car.ahead.length && run.lost; q++) if (goal[inFront(car, q)] >= 0) { run.lost = false; run.stop = stopAt(car, goal[inFront(car, q)]); }
    }
    if (run.lost) run.stop = null;
  }

  // Those before it in its lane drive faster while it is behind them: not if somebody is on a crosswalk they get to, who counted on their being slower.
  function hurry(car) {
    let x = car.tx, y = car.ty, s = 0;
    for (let q = -1; q < car.ahead.length && s < BEFORE * tile; q++) {
      const n = inFront(car, q);
      s += Math.abs(X(n) - x) + Math.abs(Y(n) - y); x = X(n); y = Y(n);
      for (let i = 0; i < traffic.cars.length; i++) {
        const o = traffic.cars[i], [hx, hy] = DIR[nodes[n].dir];
        if (o === car || !o.placed || o.reserved || o.halted || o.halting || Math.abs(o.tx - x) > tile / 2 || Math.abs(o.ty - y) > tile / 2 || o.hx * hx + o.hy * hy < 0.5 || (o.tx - car.tx) * car.hx + (o.ty - car.ty) * car.hy <= 0) continue;
        const h = hurried.get(o);
        if (h) { h.frame = frame; continue; }
        const cruise = Math.max(o.cruise, Math.min(HURRIED, o.cruise * HURRY));
        if (cruise === o.cruise || !freeWay(o)) continue;
        hurried.set(o, { cruise: o.cruise, frame }); o.cruise = cruise;
      }
    }
  }
  function freeWay(o) {
    for (let q = -1, last = -1; q < LOOK; q++) { const j = cross[cell(inFront(o, q))]; if (j >= 0 && j !== last && !clear(signals.junctions[j])) return false; last = j; }
    return true;
  }
  function calm(o, { cruise }) { // at its own speed again; one that stands has it put by (traffic.mjs)
    if (o.halted) o.pace = cruise;
    if (o.cruise) o.cruise = cruise;
    hurried.delete(o);
  }

  // Does it turn left at the junction after the stop node at `q` of its plan, or is it in the lane that turns off an avenue: does it wait for the arrow?
  function byArrow(car, q) {
    const s = inFront(car, q), j = signals.stopOf[s] >> 2;
    if (nodes[s].turns) return true;
    for (let p = q + 1, been = false; p < car.ahead.length; p++) {
      const m = car.ahead[p], here = jAt[cell(m)] === j;
      if (been && !here) return false;
      been = here;
      if ((nodes[m].dir - nodes[s].dir + 4) % 4 === 3) return true;
    }
    return false;
  }
  // The first in line at that stop node, which may wait for another lamp than the last: which one?
  function firstByArrow(car, q) {
    const s = inFront(car, q), [hx, hy] = DIR[nodes[s].dir];
    let first = car, at = q, far = (X(s) - car.tx) * hx + (Y(s) - car.ty) * hy;
    for (let i = 0; i < traffic.cars.length; i++) {
      const o = traffic.cars[i], d = (X(s) - o.tx) * hx + (Y(s) - o.ty) * hy;
      if (!o.placed || o.halted || d >= far || d < -tile || Math.abs((X(s) - o.tx) * hy - (Y(s) - o.ty) * hx) > tile / 2 || o.hx * hx + o.hy * hy < 0.5) continue;
      for (let p = -1; p < BEFORE; p++) if (inFront(o, p) === s) { first = o; at = p; far = d; break; }
    }
    return byArrow(first, at);
  }
  // Its next light, up to where it stops: the junction, or null.
  let light = -1, left = false;
  function nextLight(run) {
    const { car, goal } = run;
    light = -1; left = false;
    let x = car.tx, y = car.ty, s = 0;
    for (let q = -1; q < car.ahead.length && s <= BEFORE * tile; q++) {
      const n = inFront(car, q);
      s += Math.abs(X(n) - x) + Math.abs(Y(n) - y); x = X(n); y = Y(n);
      if (run.state === "coming" && goal[n] === n) return null;
      if (signals.stopOf[n] < 0 || s + tile / 2 < long(car) / 2) continue;
      if (s > BEFORE * tile) return null;
      light = n;
      left = firstByArrow(car, q);
      return signals.junctions[signals.stopOf[n] >> 2];
    }
    return null;
  }
  function lights(run, tMs, dt) {
    let J = nextLight(run);
    for (let i = 0; i < runs.length && J; i++) if (runs[i] !== run && runs[i].J === J) J = null; // another one has it first
    if (run.J !== J) letGo(run);
    run.J = J;
    if (J) signals.favour(J, nodes[light].dir, tMs, dt, run.clear, left);
  }

  // On its way: does it stop now?
  function arrive(run, dt) {
    const { car, goal } = run;
    let g = -1, known = false;
    for (let q = -1; q < car.ahead.length && g < 0; q++) { const n = inFront(car, q); if (goal[n] >= 0) known = true; if (goal[n] === n) g = n; }
    if (!known && !run.due) run.lost = run.due = true;
    if (g < 0) return;
    if (g !== run.at || !run.stop) { run.at = g; run.stop = stopAt(car, g); }
    // by its line, not its body: that may still be easing onto the lane (traffic.attach)
    const [hx, hy] = DIR[run.stop.dir], dx = run.stop.x - car.tx, dy = run.stop.y - car.ty, d = dx * hx + dy * hy;
    if (car.ux * hx + car.uy * hy < 0.999 || Math.abs(dx * hy - dy * hx) > 2 || d < -tile / 2) return;
    // there, or in a queue just short of it
    const queue = run.still > QUEUE_MS && d < 3 * tile && room(car, lanes.at(Math.floor((car.tx + hx * long(car) / 2) / tile), Math.floor((car.ty + hy * long(car) / 2) / tile), run.stop.dir));
    if (queue || d <= car.speed * (car.speed / (2 * BRAKE) + dt / 1000) + 1) run.told = traffic.halt(car);
  }

  function step(run, dt, tMs, view) {
    const { car } = run;
    if (!car.placed) {
      if (!run.again || !run.out) { off(run); return; } // somebody has taken it
      if ((run.since += dt) < AGAIN_MS || routed === frame) return;
      run.since = 0; run.ms += AGAIN_MS; run.out = !enter(run, view);
      if (run.out && run.ms > TRIP_MS) off(run);
      return;
    }
    const out = !inside(view, car, car.x, car.y, 0);
    if (run.state === "leaving") {
      if (out && (run.quiet || !inside(view, car, car.x, car.y, OUT - long(car) / 2))) { off(run); traffic.remove(car); return; }
      if (!run.quiet && !run.calm && !car.halted) { lights(run, tMs, dt); hurry(car); }
      return;
    }
    run.since += dt;
    if (run.told) {
      if (run.due && run.since >= AGAIN_MS && car.halted) drive(run, "coming"); // its way is looked for once it is off: while it stands the lane behind it is shut
      else { if (car.halted && run.state === "coming") { run.state = "there"; run.stop = { x: car.x, y: car.y, dir: run.stop.dir }; letGo(run); } else if (!car.halted && !car.halting) traffic.halt(car); return; }
    }
    if (car.halted || car.halting) return; // somebody else has stopped it, or it is about to drive on
    if (run.due && run.since >= AGAIN_MS && routed !== frame) { routed = frame; route(run); } // one a frame: several at once would stop it
    if (!run.calm) { lights(run, tMs, dt); hurry(car); }
    run.ms += dt; run.still = car.speed < SLOW ? run.still + dt : 0;
    arrive(run, dt);
    if (run.told || (run.ms < TRIP_MS && (run.J || run.still < (run.calm ? TRIP_MS : STUCK_MS)))) return; // calm, it sits out a red light
    // Lost or stuck: once from another side, if nobody sees it go; else by another way from where it is.
    if (out && !run.again) { run.again = true; run.ms = run.still = 0; letGo(run); traffic.remove(car); run.out = !enter(run, view); } else if (run.ms > 2 * TRIP_MS) leave(car); else if (run.still >= STUCK_MS) { run.still = 0; run.due = true; }
  }

  function call(car, x, y, view, { speed = SPEED, calm = false } = {}) {
    speed = Math.min(speed, PACE * Math.sqrt(2 * BRAKE * (2.25 * tile - long(car) / 2))); // three cells ahead are held for it
    let run = find(car);
    if (run && car.placed) {
      if (run.calm && !calm) { run.ms = run.still = 0; run.again = false; } // what it waited calm is no time lost
      run.speed = speed; run.quiet = false; run.calm = calm;
      if (calm) letGo(run);
      if (car.halted) car.pace = speed; else car.cruise = speed;
      if (run.state === "there" && Math.hypot(car.x - x, car.y - y) <= FAR) { run.x = x; run.y = y; run.lane = laneBy(x, y); return true; } // it stands by it already
      const { lane, state } = run;
      aim(car, x, y);
      // another place: nobody is to read the old stop, nor "there", while the way is looked for
      if (run.lane !== lane) { run.stop = null; if (state === "there") { drive(run, "coming"); run.since = AGAIN_MS; } }
      return true;
    }
    if (run) off(run); // it waits for room to be put on the street again
    if (!car.reserved || car.placed || routed === frame) return false; // a way was worked out this frame: ask again
    run = { car, x, y, speed, calm, lane: laneBy(x, y), move: new Int8Array(nodes.length), goal: new Int32Array(nodes.length), state: "coming", stop: null, at: -1, J: null, ms: 0, still: 0, since: 0, due: false, lost: false, told: false, again: false, out: false, quiet: false, steer: null, clear: null };
    run.steer = (n) => run.move[n]; run.clear = () => clear(run.J);
    if (!enter(run, view)) return false;
    runs.push(run);
    return true;
  }
  function aim(car, x, y) {
    const run = find(car);
    if (!run) return;
    const lane = laneBy(x, y), was = run.state;
    run.x = x; run.y = y;
    if (was === "leaving") drive(run, "coming");
    if (lane === run.lane && was !== "leaving") return;
    run.lane = lane; run.due = true; run.ms = 0; run.again = false;
  }
  function leave(car) {
    const run = find(car);
    if (!run) return;
    drive(run, "leaving"); run.due = false; run.stop = car.steer = null;
  }
  /** The car leaves its lane, for whoever drives it by hand: no way is kept for it until attach(). */
  function detach(car) {
    const run = find(car);
    if (run) off(run);
    return traffic.detach(car);
  }
  /** No way is kept for it any more; it stays where it is, in its lane, as one car more. */
  function drop(car) {
    const run = find(car);
    if (run) off(run);
  }
  /** One that is in a lane, or loose and back onto the lane it is on (traffic.attach): on its way to the point as after call();
   *  false: not yet. */
  function attach(car, x, y, { speed = SPEED } = {}) {
    if (car.loose ? !traffic.attach(car) : !car.placed) return false;
    drop(car);
    speed = Math.min(speed, PACE * Math.sqrt(2 * BRAKE * (2.25 * tile - long(car) / 2)));
    const run = { car, x, y, speed, lane: laneBy(x, y), move: new Int8Array(nodes.length), goal: new Int32Array(nodes.length).fill(-1), state: "coming", stop: null, at: -1, J: null, ms: 0, still: 0, since: AGAIN_MS, due: true, lost: false, told: false, again: false, out: false, quiet: false, steer: null, clear: null };
    run.move.fill(-1);
    run.steer = (n) => run.move[n]; run.clear = () => clear(run.J);
    car.cruise = speed; car.steer = run.steer;
    runs.push(run);
    return true;
  }
  return {
    call, aim, leave, detach, attach, drop,
    cancel(car) { const run = find(car); if (!run) return; leave(car); run.quiet = true; letGo(run); },
    state(car) { const run = find(car); return !run ? "off" : run.state === "there" && Math.hypot(car.x - run.x, car.y - run.y) > FAR ? "near" : run.state; },
    stop(car) { return find(car)?.stop ?? null; },
    update(dt, tMs, view) {
      frame++;
      for (let i = runs.length - 1; i >= 0; i--) step(runs[i], dt, tMs, view);
      for (const [o, h] of hurried) if (h.frame !== frame || !o.placed) calm(o, h);
    },
  };
}
