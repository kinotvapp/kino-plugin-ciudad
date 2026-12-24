// When a crosswalk is safe to step onto. Pure; safe() allocates nothing.
import { DIR } from "./lanes.mjs";
import { carOverlaps } from "./hit.mjs";

// For a street two cells wide. LIGHT_MS: the lights must stay red this long. ACROSS_S: the time the slowest people (PACE)
// need, in which a car may also speed up (ACCEL, as in traffic.mjs). Every further cell adds what it takes them to walk it.
// Kino this near to its end is at the kerb, and counts while he faces the street or has just come; if he only stands there, for so long. On it: for so long.
const EDGE = 24, JUST_MS = 1500, STANDS_MS = 6000, IN_WAY_MS = 4000;
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [1, 1, 0, -1, -1, -1, 0, 1]; // by dirIndex
const LIGHT_MS = 2500, ACROSS_S = 3, PACE = 30, ACCEL = 120;

const WALKING = 1; // a person's move, as in citizens.mjs
export const WAITS = 1, ON = 2;

/** isCross(c, r): a crosswalk cell. safe(c, r, cars, clock): can somebody step onto that cell now? */
export function createCrossing({ lanes, signals, cols, rows, isCross, tile = 32 }) {
  const { nodes } = lanes, inJ = new Uint8Array(cols * rows);
  for (const j of signals.junctions) for (const x of j.cells) inJ[x.r * cols + x.c] = 1;
  const cross = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && isCross(c, r);
  const cell = (i) => nodes[i].r * cols + nodes[i].c;
  const onward = (i, links) => nodes[i][links].find((m) => nodes[m].dir === nodes[i].dir);

  // A strip is the run of crosswalk cells across the street.
  const stripOf = new Int32Array(cols * rows).fill(-1), strips = [];
  nodes.forEach((n, i) => {
    if (!cross(n.c, n.r) || stripOf[cell(i)] >= 0) return;
    const [dr, dc] = DIR[n.dir].map(Math.abs); // across the lane
    let c0 = n.c, r0 = n.r, len = 1;
    while (cross(c0 - dc, r0 - dr)) { c0 -= dc; r0 -= dr; }
    while (cross(c0 + dc * len, r0 + dr * len)) len++;
    for (let k = 0; k < len; k++) stripOf[(r0 + dr * k) * cols + c0 + dc * k] = strips.length;
    // stops: the stop nodes whose lane runs through it; turns: those a turn leads through it from
    const more = Math.max(0, len - 2) * tile / PACE;
    strips.push({ lightMs: LIGHT_MS + more * 1000, acrossS: ACROSS_S + more, stops: [], turns: [], box: { x: c0 * tile, y: r0 * tile, w: (dc * (len - 1) + 1) * tile, h: (dr * (len - 1) + 1) * tile } });
  });
  nodes.forEach((n, i) => {
    // back along the lane to its stop line, over the crosswalk and, for a lane that leaves a junction, through it
    if (stripOf[cell(i)] >= 0) for (let at = i; at !== undefined; at = onward(at, "prev")) {
      if (signals.stopOf[at] >= 0) { strips[stripOf[cell(i)]].stops.push(at); break; }
      if (stripOf[cell(at)] < 0 && !inJ[cell(at)]) break;
    }
    if (signals.stopOf[i] < 0) return;
    let e = i;
    while (e !== undefined && !inJ[cell(e)]) e = onward(e, "next");
    if (e === undefined) return;
    for (const [k, lamp] of [[1, signals.stateOf], [3, signals.leftStateOf]]) {
      let x = signals.exitOf(e, k);
      for (; x >= 0 && stripOf[cell(x)] >= 0; x = onward(x, "next") ?? -1) {
        strips[stripOf[cell(x)]].turns.push({ stop: i, lamp, dist: (Math.abs(nodes[x].c - n.c) + Math.abs(nodes[x].r - n.r)) * tile });
      }
    }
  });

  // Where there are no lights the cars give way (traffic.mjs). zone: the crosswalk a strip is part of, all the rows of it, -1 where there are lights.
  const zone = new Int32Array(strips.length).fill(-1), zones = [];
  const unlit = (s) => s >= 0 && !strips[s].stops.length && !strips[s].turns.length;
  nodes.forEach((n, i) => {
    const s = stripOf[cell(i)];
    if (!unlit(s) || zone[s] >= 0) return;
    const todo = [i], z = zones.push({ strips: [], wanted: 0 }) - 1;
    while (todo.length) {
      const m = todo.pop(), t = m === undefined ? -1 : stripOf[cell(m)];
      if (!unlit(t) || zone[t] === z) continue;
      zone[t] = z; zones[z].strips.push(t);
      for (let k = 0; k < nodes.length; k++) if (stripOf[cell(k)] === t) todo.push(onward(k, "next"), onward(k, "prev"));
    }
  });
  const zoneOf = (k) => (stripOf[k] >= 0 ? zone[stripOf[k]] : -1);
  const zoneAt = (x, y) => { const c = Math.floor(x / tile), r = Math.floor(y / tile); return cross(c, r) ? zoneOf(r * cols + c) : -1; };
  // Is any of them within d of that point, each way?
  for (const z of zones) { const bs = z.strips.map((s) => strips[s].box); z.x0 = Math.min(...bs.map((b) => b.x)); z.y0 = Math.min(...bs.map((b) => b.y)); z.x1 = Math.max(...bs.map((b) => b.x + b.w)); z.y1 = Math.max(...bs.map((b) => b.y + b.h)); }
  function near(x, y, d) {
    for (let k = 0; k < zones.length; k++) { const z = zones[k]; if (x > z.x0 - d && x < z.x1 + d && y > z.y0 - d && y < z.y1 + d) return true; }
    return false;
  }
  let kinoZone = -1, stillMs = 0, thereMs = 0; // where he is, on it or at its kerb; how long he has stood still there, and been there
  /** Once a frame, before the cars move: who wants to cross where there are no lights. people: { count, at(i) }; kino: { x, y, vx, vy, dir }, null when he is not
   *  on foot. */
  function watch(people, kino, dtMs) {
    for (const z of zones) z.wanted = 0;
    const want = (z, how) => { if (z >= 0 && zones[z].wanted < how) zones[z].wanted = how; };
    for (let i = 0; i < people.count; i++) {
      const p = people.at(i);
      if (p.move === WALKING) { want(zoneAt(p.x, p.y), ON); want(zoneAt(p.tx, p.ty), ON); }
      if (p.curb >= 0) want(zoneOf(p.curb), WAITS);
    }
    const on = kino ? zoneAt(kino.x, kino.y) : -1;
    let at = -1, faces = false;
    if (kino && on < 0) for (let z = 0; z < zones.length && at < 0; z++) for (const s of zones[z].strips) {
      const b = strips[s].box, wide = b.w > b.h ? EDGE : 0, deep = b.h > b.w ? EDGE : 0;
      if (kino.x > b.x - wide && kino.x < b.x + b.w + wide && kino.y > b.y - deep && kino.y < b.y + b.h + deep) { at = z; faces = b.w > b.h ? DX[kino.dir] * (b.x + b.w / 2 - kino.x) > 0 : DY[kino.dir] * (b.y + b.h / 2 - kino.y) > 0; }
    }
    const here = on < 0 ? at : on;
    thereMs = here === kinoZone ? thereMs + dtMs : 0;
    stillMs = here !== kinoZone || kino?.vx || kino?.vy ? 0 : stillMs + dtMs;
    kinoZone = here;
    if (stillMs < IN_WAY_MS) want(on, ON); // then they drive on past him, or stop and honk as they do anywhere
    if (stillMs < STANDS_MS && (faces || thereMs < JUST_MS)) want(at, WAITS);
  }

  const red = (lamp, i, clock, ms) => lamp(i, clock) === 2 && lamp(i, clock + ms) === 2;

  // Can the car get to the strip meanwhile?
  function coming(car, strip, clock) {
    const v = car.speed, half = car.vehicle.length / 2, { turns, lightMs, acrossS, box } = strips[strip];
    if (car.loose) return v > 5 && Math.hypot(box.x + box.w / 2 - car.x, box.y + box.h / 2 - car.y) < 8 * tile; // off its lane (a patrol car): it may go anywhere
    const near = v < 5 ? 0 : v * lightMs / 1000 + half + tile;
    let look = Math.min(v * acrossS + ACCEL * acrossS * acrossS / 2, Math.max(v, car.cruise) * acrossS) + half + tile;
    let x = car.tx, y = car.ty, d = 0;
    for (let q = -1; q < car.ahead.length; q++) {
      const i = q < 0 ? car.to : car.ahead[q], nx = (nodes[i].c + 0.5) * tile, ny = (nodes[i].r + 0.5) * tile;
      d += Math.hypot(nx - x, ny - y);
      if (d > look || (car.yieldTo >= 0 && zoneOf(cell(i)) === car.yieldTo)) return false; // it gives way there, or before it
      if (stripOf[cell(i)] === strip) return true;
      if (signals.stopOf[i] >= 0 && d + tile / 2 >= half) { // its nose is still behind the line
        // At the line traffic may draw the route again: any turn it could get counts.
        for (let k = 0; k < turns.length; k++) if (turns[k].stop === i && d + turns[k].dist <= look && !red(turns[k].lamp, i, clock, lightMs)) return true;
        if (red(signals.stateOf, i, clock, lightMs) && red(signals.leftStateOf, i, clock, lightMs)) look = near; // it will not speed up
      }
      x = nx; y = ny;
    }
    return false;
  }

  function safe(c, r, cars, clock) {
    const s = c >= 0 && r >= 0 && c < cols && r < rows ? stripOf[r * cols + c] : -1;
    if (s < 0) return true; // no lane there
    const { stops, box, lightMs } = strips[s];
    for (let k = 0; k < stops.length; k++) if (!red(signals.stateOf, stops[k], clock, lightMs) || !red(signals.leftStateOf, stops[k], clock, lightMs)) return false;
    for (let i = 0; i < cars.length; i++) if (cars[i].placed && (carOverlaps(cars[i], box) || coming(cars[i], s, clock))) return false;
    return true;
  }

  /** Would the car, about to be put on the street, touch or get to a crosswalk that somebody is on or stepping onto? people: { count, at(i) }. */
  function endangers(car, people, clock) {
    for (let i = 0; i < people.count; i++) {
      const p = people.at(i);
      for (let k = p.move === WALKING ? 0 : 1; k < 2; k++) {
        const c = Math.floor((k ? p.x : p.tx) / tile), r = Math.floor((k ? p.y : p.ty) / tile), s = cross(c, r) ? stripOf[r * cols + c] : -1;
        if (s >= 0 && (carOverlaps(car, strips[s].box) || coming(car, s, clock))) return true;
      }
    }
    return false;
  }
  // zoneOf(cell): the crosswalk without lights that a cell is part of, or -1; wanted(zone): 0 nobody, WAITS, or ON: somebody is on it.
  return { safe, endangers, watch, zoneOf, wanted: (z) => zones[z].wanted, isCross: (k) => stripOf[k] >= 0, zones: zones.length, near };
}
