import { DIR } from "./lanes.mjs";

const CRUISE = { car: 150, moto: 170, heavy: 110 };
const ACCEL = 120, BRAKE = 400, GAP = 20, TURN_MS = 150, TURN_LEN = 8, TRIES = 20, MAX_DT = 100, BREAK_MS = 20000, SLOW = 20, AHEAD = 3;
// PLAN: route nodes known ahead (a stop line, its junction and the cells after it are held in one go);
// TAILS: cells behind the last node that a long body still covers
const PLAN = 24, TAILS = 4, QUEUE = 320;
// the 8 cells around a turn cell, as (a, b): a steps along the old heading, b along the new one
const AROUND = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, -1, 1, -1, -1, 1];

// Which of AROUND a turn sweeps (bit k = cell k) for a len x wid body on tile-sized cells. The body turns about its
// centre: it reaches the turn cell's centre heading along a, then leaves along b while the angle left decays at least
// as fast as exp(-moved / TURN_LEN) (time also turns it). Every angle between 0 and that bound is sampled; a cell
// counts if the body gets more than 1 u into it (a body there keeps 1 u inside its lane cell, the test allows 2).
function swingMask(len, wid, tile) {
  const h = tile / 2;
  let mask = 0;
  for (let s = 0; s <= 2 * tile; s++) for (let left = 0, top = 90 * Math.exp(-s / TURN_LEN); left <= top + 1e-9; left += 2) {
    const phi = (90 - Math.min(left, top)) * Math.PI / 180, hx = Math.sin(phi), hy = Math.cos(phi), qx = hy, qy = -hx;
    for (let k = 0; k < 8; k++) {
      if (mask & (1 << k)) continue;
      const dx = AROUND[k * 2 + 1] * tile - s, dy = AROUND[k * 2] * tile; // cell centre from the body centre (x along b, y along a)
      let apart = false;
      for (let ax = 0; ax < 4 && !apart; ax++) {
        const ux = ax === 0 ? 1 : ax === 1 ? 0 : ax === 2 ? hx : qx, uy = ax === 0 ? 0 : ax === 1 ? 1 : ax === 2 ? hy : qy;
        const body = len / 2 * Math.abs(hx * ux + hy * uy) + wid / 2 * Math.abs(qx * ux + qy * uy), cell = h * (Math.abs(ux) + Math.abs(uy));
        apart = Math.abs(dx * ux + dy * uy) > body + cell - 1;
      }
      if (!apart) mask |= 1 << k;
    }
  }
  return mask;
}

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// signals (optional, from signals.mjs): cars stop at red and keep junctions clear; without it there are no lights.
export { swingMask }; // for tests

const TAU = Math.PI * 2;
export function createTraffic({ lanes, tile = 32, vehicles, count = 20, seed = 1, signals = null }) {
  const rng = mulberry32(seed);
  const nodes = lanes.nodes;
  const half = tile / 2;
  const cars = [];
  const stats = { breakerFires: 0, redEntries: 0 };
  let now = 0;
  let total = 0;
  for (const v of vehicles) total += v.weight ?? 1;
  const swings = new Map(signals ? vehicles.map((v) => [v, swingMask(v.length, v.width, tile)]) : []);
  for (let i = 0; i < count; i++) {
    let roll = rng() * total, vehicle = vehicles[vehicles.length - 1];
    for (const v of vehicles) { roll -= v.weight ?? 1; if (roll < 0) { vehicle = v; break; } }
    cars.push({
      x: -1e9, y: -1e9, angle: 0, speed: 0, vehicle, hx: 0, hy: -1,
      cruise: CRUISE[vehicle.kind] * (0.9 + 0.2 * rng()), placed: false, wait: 0,
      from: -1, to: -1, ahead: new Int32Array(PLAN), nres: 0, cf: -1, ct: -1,
      tailK: new Int32Array(TAILS), tailD: new Float64Array(TAILS), ntail: 0,
      boxS: -1, boxQ: 0, swC: -1, swK: new Int32Array(8), nsw: 0, swing: swings.get(vehicle) ?? 0, lineS: -1, lineF: 0, held: false, blk: -1,
    });
  }

  const cx = (n) => nodes[n].c * tile + half;
  const cy = (n) => nodes[n].r * tile + half;
  const seg = (a, b) => Math.hypot(cx(b) - cx(a), cy(b) - cy(a));

  // Reservation grid: 0 free, else car index + 1. Only junction-like cells (several nodes, or a node with several
  // links) are contested; a plain lane cell never needs one, which keeps queues on straight streets flowing.
  const cols = lanes.cols, size = cols * lanes.rows;
  const owner = new Int16Array(size);
  const contested = new Uint8Array(size);
  const seen = new Uint8Array(size);
  const cellOf = (n) => nodes[n].r * cols + nodes[n].c;
  for (let n = 0; n < nodes.length; n++) {
    const k = cellOf(n);
    if (seen[k] || nodes[n].next.length > 1 || nodes[n].prev.length > 1) contested[k] = 1;
    seen[k] = 1;
  }
  // With signals the junction cells, the crosswalk run before them and the cells after them (as many as the longest
  // body needs) are contested too. A car enters past a stop node only with that whole box held; nobody spawns in it.
  const inJ = new Uint8Array(size), noSpawn = new Uint8Array(size);
  const stopOf = signals ? signals.stopOf : null;
  const straightNext = (n) => { for (const m of nodes[n].next) if (nodes[m].dir === nodes[n].dir) return m; return -1; };
  // cells after a junction a box holds: a follower stops GAP behind whatever is beyond them, so the whole body (L + GAP) must fit
  const exitCells = (v) => Math.ceil((v.length + GAP) / tile);
  if (signals) {
    let most = 1;
    for (const v of vehicles) most = Math.max(most, exitCells(v));
    signals.junctions.forEach((j) => { for (const x of j.cells) { const k = x.r * cols + x.c; inJ[k] = noSpawn[k] = contested[k] = 1; } });
    // a turn swings into the lane cells around a junction cell (swingMask): a body there must be visible as an owner,
    // even where a stop node touches the junction (no crosswalk between)
    for (const j of signals.junctions) for (const x of j.cells) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const c = x.c + dc, r = x.r + dr;
      if (c >= 0 && r >= 0 && c < cols && r < lanes.rows && seen[r * cols + c]) contested[r * cols + c] = 1;
    }
    for (let n = 0; n < nodes.length; n++) {
      if (stopOf[n] >= 0) for (let m = straightNext(n), g = 0; m >= 0 && g < 8 && !inJ[cellOf(m)]; m = straightNext(m), g++) noSpawn[cellOf(m)] = contested[cellOf(m)] = 1;
      if (inJ[cellOf(n)]) for (const m0 of nodes[n].next) for (let m = m0, g = 0; m >= 0 && g < most && !inJ[cellOf(m)]; m = straightNext(m), g++) contested[cellOf(m)] = 1;
    }
  }

  const claim = (i, k) => { if (!contested[k] || owner[k] === i + 1) return true; if (owner[k] !== 0) return false; owner[k] = i + 1; return true; };
  function holds(car, k) {
    if (k === car.cf || k === car.ct) return true;
    for (let q = 0; q < car.nres; q++) if (cellOf(car.ahead[q]) === k) return true;
    for (let q = 0; q < car.ntail; q++) if (car.tailK[q] === k) return true;
    for (let q = 0; q < car.nsw; q++) if (car.swK[q] === k) return true;
    return false;
  }
  const drop = (car, i, k) => { if (k >= 0 && owner[k] === i + 1 && !holds(car, k)) owner[k] = 0; };
  const free = (i, k) => { if (k >= 0 && owner[k] === i + 1) owner[k] = 0; };
  function releaseAll(car, i) {
    free(i, car.cf); free(i, car.ct);
    for (let q = 0; q < car.nres; q++) free(i, cellOf(car.ahead[q]));
    for (let q = 0; q < car.ntail; q++) free(i, car.tailK[q]);
    for (let q = 0; q < car.nsw; q++) free(i, car.swK[q]);
    car.cf = car.ct = -1; car.nres = car.ntail = car.nsw = 0; car.boxS = car.lineS = car.swC = -1;
  }
  // the cells a turn swings the body through go once the turn cell is behind us (only the tail may still be on it)
  function releaseSwing(car, i, force) {
    if (!force) {
      if (car.cf === car.swC || car.ct === car.swC) return;
      for (let q = 0; q < car.nres; q++) if (cellOf(car.ahead[q]) === car.swC) return;
    }
    const n = car.nsw;
    car.nsw = 0; car.swC = -1;
    for (let q = 0; q < n; q++) drop(car, i, car.swK[q]);
  }
  // a contested cell behind the car stays held until the tail has left it
  function addTail(car, i, k, d) {
    if (car.ntail === TAILS) removeTail(car, i, 0);
    car.tailK[car.ntail] = k; car.tailD[car.ntail++] = d;
  }
  function removeTail(car, i, q) {
    const k = car.tailK[q];
    car.tailK.copyWithin(q, q + 1, car.ntail); car.tailD.copyWithin(q, q + 1, car.ntail); car.ntail--;
    drop(car, i, k);
  }

  // index of a car holding one of plan nodes [a, b)'s contested cells, -1 if none
  function conflict(car, i, a, b) {
    for (let q = a; q < b; q++) { const k = cellOf(car.ahead[q]); if (contested[k] && owner[k] !== 0 && owner[k] !== i + 1) return owner[k] - 1; }
    return -1;
  }
  // path distance from the car to plan node q (q = -1: `to`)
  function pathTo(car, q) {
    let d = Math.hypot(cx(car.to) - car.x, cy(car.to) - car.y), prev = car.to;
    for (let p = 0; p <= q; p++) { d += seg(prev, car.ahead[p]); prev = car.ahead[p]; }
    return d;
  }
  // red, or yellow while the nose can still stop by the line `room` ahead, says stop
  function mustStop(car, s, room) {
    const st = signals.stateOf(s, now);
    return st > 0 && (car.speed * car.speed) / (2 * BRAKE) <= room;
  }
  const stopBefore = (car, q) => signals !== null && stopOf[q === 0 ? car.to : car.ahead[q - 1]] >= 0;

  // Hold the cells of the next AHEAD nodes: braking from cruise speed with a long nose needs more than one cell of
  // notice. All missing cells are taken together or none (no hold-and-wait, so cars do not lock each other inside a
  // junction); a car that has waited too long takes them anyway (brief overlap accepted). Past a stop node only the
  // whole box goes (openBox).
  function tryReserve(car, i) {
    if (car.nres >= AHEAD) return;
    let e = car.nres;
    while (e < AHEAD && !stopBefore(car, e)) e++;
    if (signals && e > car.nres) {
      // never past the car ahead on our route: a follower holding the cell its leader needs next would lock them both
      leadRoom(car, i, pathTo(car, e - 1) + half);
      while (e > car.nres && pathTo(car, e - 1) + half > leadAt) e--;
      if (e < AHEAD && !stopBefore(car, e)) car.blk = leadCar;
    }
    if (e > car.nres) {
      const c = conflict(car, i, car.nres, e);
      if (c >= 0) { car.blk = c; if (car.wait <= BREAK_MS) return; stats.breakerFires++; }
      for (; car.nres < e; car.nres++) claim(i, cellOf(car.ahead[car.nres]));
    }
    if (car.nres < AHEAD && stopBefore(car, car.nres)) openBox(car, i, car.nres);
  }
  // Box rule: leaving stop node S (plan q - 1) needs every cell up to the junction, through it and enough after it for
  // the whole body, all at once; on red, or yellow with room to stop, the car waits at the line instead.
  function openBox(car, i, q) {
    const s = q === 0 ? car.to : car.ahead[q - 1], line = pathTo(car, q - 1) + half;
    if (mustStop(car, s, line - car.vehicle.length / 2)) { car.held = true; return; }
    if (queued(car, i, line)) return; // the box is for the first car in line, not one stuck behind it
    if (car.nsw) return; // the last turn still holds its swept cells (short block): wait at the line until it lets go
    const need = exitCells(car.vehicle);
    let p = q, out = 0, last = -1;
    while (p < PLAN && !inJ[cellOf(car.ahead[p])] && p - q < 8) p++;
    while (p < PLAN && inJ[cellOf(car.ahead[p])]) p++;
    for (; p < PLAN && out < need; p++) {
      const k = cellOf(car.ahead[p]);
      if (k !== last) { out++; last = k; }
      if (stopOf[car.ahead[p]] >= 0) { out = need; p++; break; } // the next junction's line: its own box takes over
    }
    if (out < need) return; // shortcut: a box longer than the plan never opens; PLAN covers 3x3 junctions with one turn
    // A turn rotates the body about its centre on the turn cell, so its corners (a bus's by up to ~30 u) sweep some of
    // the cells around it (swingMask). A turner holds those too.
    let c = conflict(car, i, q, p), tc = -1, nsw = 0;
    for (let r = q + 1; r < p && c < 0 && tc < 0; r++) {
      const n = car.ahead[r], b = car.ahead[r - 1];
      if (!inJ[cellOf(n)] || nodes[n].dir === nodes[b].dir) continue;
      tc = cellOf(n);
      const da = DIR[nodes[b].dir], db = DIR[nodes[n].dir];
      for (let s2 = 0; s2 < 8; s2++) {
        if (!(car.swing & (1 << s2))) continue;
        const sa = AROUND[s2 * 2], sb = AROUND[s2 * 2 + 1], cc = nodes[n].c + sa * da[0] + sb * db[0], rr = nodes[n].r + sa * da[1] + sb * db[1];
        if (cc < 0 || rr < 0 || cc >= cols || rr >= lanes.rows) continue;
        const k = rr * cols + cc, o = owner[k];
        if (o !== 0 && o !== i + 1) { c = o - 1; break; }
        if (contested[k]) car.swK[nsw++] = k;
      }
    }
    if (c >= 0) {
      car.blk = c;
      // the route past the line is not held yet: draw it again, so a blocked turn or exit can give way to the other one
      if (car.wait <= BREAK_MS) { for (let r = q; r < PLAN; r++) extend(car, r); return; }
      stats.breakerFires++;
    }
    for (let r = q; r < p; r++) claim(i, cellOf(car.ahead[r]));
    for (let r = 0; r < nsw; r++) claim(i, car.swK[r]);
    car.nsw = nsw; car.swC = tc;
    car.nres = p; car.boxS = s; car.boxQ = q;
  }

  // follow: the nearest car ahead on our route (this lane and the ones it turns into within `look`) gives the room left
  // to stop behind it with GAP to spare; crossing cars are the reservations' job
  let leadAt = Infinity, leadCar = -1; // set by leadRoom: route distance to the nearest car centre ahead, and its index
  function leadRoom(car, i, look) {
    const len = car.vehicle.length;
    let best = Infinity;
    leadAt = Infinity; leadCar = -1;
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j];
      if (j === i || !o.placed) continue;
      const reach = look + o.vehicle.length / 2;
      if (Math.abs(o.x - car.x) > reach + half || Math.abs(o.y - car.y) > reach + half) continue;
      let x0 = car.x, y0 = car.y, s0 = 0, px = 0, py = 0, bend = 0;
      for (let q = -1; q < PLAN && s0 <= reach; q++) {
        const n = q < 0 ? car.to : car.ahead[q], x1 = cx(n), y1 = cy(n), L = Math.hypot(x1 - x0, y1 - y0);
        if (L > 1e-6) {
          const ux = (x1 - x0) / L, uy = (y1 - y0) / L, dx = o.x - x0, dy = o.y - y0, a = dx * ux + dy * uy;
          if ((px || py) && ux * px + uy * py < 0.99) bend = half; // past a corner the other body's side faces us
          if ((q < 0 ? a > 0 : a >= 0) && a <= L && s0 + a <= reach && Math.abs(dx * -uy + dy * ux) <= half && o.hx * ux + o.hy * uy >= 0.5) {
            best = Math.min(best, s0 + a - len / 2 - o.vehicle.length / 2 - GAP - bend);
            if (s0 + a < leadAt) { leadAt = s0 + a; leadCar = j; }
            break;
          }
          s0 += L; px = ux; py = uy;
        }
        x0 = x1; y0 = y1;
      }
    }
    return best;
  }

  // a car ahead in our lane whose tail has not passed the line `line` ahead of us
  function queued(car, i, line) {
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j];
      if (j === i || !o.placed || o.hx * car.hx + o.hy * car.hy < 0.5) continue;
      const dx = o.x - car.x, dy = o.y - car.y, along = dx * car.hx + dy * car.hy;
      if (along > 0 && along <= line + o.vehicle.length / 2 && Math.abs(dx * -car.hy + dy * car.hx) <= half) return true;
    }
    return false;
  }

  function pickNext(from, straightOnly) {
    const nx = nodes[from].next, dir = nodes[from].dir;
    if (nx.length === 1) return nx[0];
    let straight = -1;
    for (let k = 0; k < nx.length; k++) if (nodes[nx[k]].dir === dir) straight = nx[k];
    if (signals && inJ[cellOf(from)]) return pickAtLight(nx, dir, straight, straightOnly);
    if (straight < 0) return nx[(rng() * nx.length) | 0];
    if (straightOnly || rng() < 0.5) return straight;
    let k = (rng() * (nx.length - 1)) | 0;
    if (nx[k] === straight) k = nx.length - 1; // straight is skipped; the others share the rest evenly
    return nx[k];
  }
  // At a signal: straight on or right only. A phase lets both directions of an axis go, so a left turn (or a U-turn
  // link) would cross the oncoming lane; straight lines and right turns never cross. Half go straight when both exist.
  function pickAtLight(nx, dir, straight, straightOnly) {
    const right = (dir + 1) % 4;
    let rights = 0;
    for (let k = 0; k < nx.length; k++) if (nodes[nx[k]].dir === right) rights++;
    if (straight >= 0 && (straightOnly || rights === 0 || rng() < 0.5)) return straight;
    if (rights === 0) return nx[(rng() * nx.length) | 0]; // shortcut: a lane with only a left or U way on keeps it; none in our maps
    let m = (rng() * rights) | 0;
    for (let k = 0; k < nx.length; k++) if (nodes[nx[k]].dir === right && m-- === 0) return nx[k];
    return straight;
  }
  // one turn per junction crossing: no loops inside a box, so its route always fits the plan
  function turned(car, q) {
    for (let p = q; p >= 0; p--) {
      const a = car.ahead[p], b = p > 0 ? car.ahead[p - 1] : car.to;
      if (!inJ[cellOf(a)]) return false;
      if (nodes[a].dir !== nodes[b].dir) return true;
    }
    return false;
  }
  const extend = (car, q) => { car.ahead[q] = pickNext(q === 0 ? car.to : car.ahead[q - 1], signals !== null && turned(car, q - 1)); };

  function aim(car) {
    const dx = cx(car.to) - car.x, dy = cy(car.to) - car.y, len = Math.hypot(dx, dy);
    if (len > 1e-6) { car.hx = dx / len; car.hy = dy / len; }
    else { const d = DIR[nodes[car.to].dir]; car.hx = d[0]; car.hy = d[1]; }
  }

  function start(car, i, n, to, after) {
    car.from = n; car.to = to; car.wait = 0; car.placed = true;
    car.ahead[0] = after;
    for (let q = 1; q < PLAN; q++) extend(car, q);
    car.cf = cellOf(n); car.ct = cellOf(to); car.nres = car.ntail = 0; car.boxS = car.lineS = -1;
    claim(i, car.cf); claim(i, car.ct);
    car.speed = car.cruise;
    tryReserve(car, i);
    aim(car);
    car.angle = Math.atan2(car.hx, -car.hy);
    if (car.angle < 0) car.angle += TAU;
  }

  function place(car, i, camX, camY, keepR, placeR) {
    for (let t = 0; t < TRIES; t++) {
      const n = (rng() * nodes.length) | 0;
      const x = cx(n), y = cy(n), d = Math.hypot(x - camX, y - camY);
      if (d < placeR || d > keepR) continue;
      let ok = true;
      for (let j = 0; j < cars.length; j++) {
        const o = cars[j];
        if (o === car || !o.placed) continue;
        // room for either car to stop behind the other from its speed
        const v = Math.max(car.cruise, o.speed), need = (car.vehicle.length + o.vehicle.length) / 2 + GAP + (v * v) / (2 * BRAKE) + 2;
        if (Math.hypot(o.x - x, o.y - y) < need) { ok = false; break; }
      }
      if (!ok) continue;
      const to = pickNext(n, false);
      const k0 = cellOf(n), k1 = cellOf(to);
      if (noSpawn[k0] || noSpawn[k1] || (contested[k0] && owner[k0] !== 0) || (contested[k1] && owner[k1] !== 0)) continue;
      car.x = x; car.y = y;
      start(car, i, n, to, pickNext(to, false));
      // no popping in already committed to a light, nor at the back of a queue (a car within QUEUE ahead on the route)
      if (car.nres >= AHEAD && car.boxS < 0 && !(signals && leadRoom(car, i, QUEUE) < QUEUE)) return;
      releaseAll(car, i); car.placed = false; car.x = car.y = -1e9; // would pop in with no room to stop: try another spot
    }
  }

  function update(dtMs, camX, camY, keepR, placeR, tMs = 0) {
    const dt = Math.min(dtMs, MAX_DT) / 1000;
    now = tMs;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.placed && Math.hypot(car.x - camX, car.y - camY) > keepR) {
        releaseAll(car, i); car.placed = false; car.x = car.y = -1e9;
      }
      if (!car.placed) place(car, i, camX, camY, keepR, placeR);
    }
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car.placed) continue;
      car.held = false; car.blk = -1;
      const len = car.vehicle.length, hx = car.hx, hy = car.hy;
      const room = leadRoom(car, i, len + GAP + (car.speed * car.speed) / (2 * BRAKE));
      let target = car.cruise;
      if (room < Infinity) target = Math.min(target, room > 0 ? Math.sqrt(2 * BRAKE * room) : 0);
      // a box taken before the line goes back if the light now says stop and we still can
      if (car.boxS >= 0) {
        const r = pathTo(car, car.boxQ - 1) + half - len / 2;
        if (r < 0) car.boxS = -1;
        else if (mustStop(car, car.boxS, r)) {
          const a = car.boxQ, b = car.nres;
          car.nres = a; car.boxS = -1;
          for (let q = a; q < b; q++) drop(car, i, cellOf(car.ahead[q]));
          if (car.nsw) releaseSwing(car, i, true);
        }
      }
      // reservations: stop with the nose short of the first cell we do not hold (never past the centre of `to` without ahead[0])
      if (car.nres < AHEAD) {
        tryReserve(car, i);
        if (car.nres < AHEAD) {
          const dTo = Math.hypot(cx(car.to) - car.x, cy(car.to) - car.y);
          // one frame of anticipation: braking starts before the stop point is within reach, never after
          let r = Math.max(0, pathTo(car, car.nres) - len / 2 - half - 2 - car.speed * dt);
          if (car.nres === 0) r = Math.max(0, Math.min(r, dTo - car.speed * dt));
          target = Math.min(target, Math.sqrt(1.0 * BRAKE * r)); // half the brake: the stop point can move up to a cell nearer when nres drops
        }
      }
      if (car.speed < target) car.speed = Math.min(target, car.speed + ACCEL * dt);
      else car.speed = Math.max(target, car.speed - BRAKE * dt);

      let rem = car.speed * dt, moved = 0;
      for (let k = 0; k < 8; k++) {
        const tx = cx(car.to), ty = cy(car.to), dx = tx - car.x, dy = ty - car.y, d = Math.hypot(dx, dy);
        if (d > rem && d > 1e-6) { car.x += (dx / d) * rem; car.y += (dy / d) * rem; moved += rem; break; }
        if (car.nres === 0) { car.x = tx; car.y = ty; moved += d; car.speed = 0; break; } // wait at the centre until the next cell is ours
        car.x = tx; car.y = ty; rem -= d; moved += d;
        const old = car.cf, back = seg(car.from, car.to);
        car.from = car.to; car.cf = car.ct; car.to = car.ahead[0]; car.ct = cellOf(car.to);
        claim(i, car.ct); // already ours unless the gridlock breaker pushed us through
        car.ahead.copyWithin(0, 1); extend(car, PLAN - 1);
        car.nres--;
        if (car.boxS >= 0 && --car.boxQ < 0) car.boxS = -1;
        if (signals && old !== car.cf && contested[old]) addTail(car, i, old, back - moved); // tailD gets this frame's `moved` below
        else drop(car, i, old);
        tryReserve(car, i);
      }
      for (let q = 0; q < car.ntail;) {
        car.tailD[q] += moved;
        if (car.tailD[q] - half > len / 2 + 2) removeTail(car, i, q); else q++;
      }
      // the breaker clock runs only while a crossing car's reservation holds us back, not a light or a queue ahead
      const b = car.blk >= 0 ? cars[car.blk] : null;
      car.wait = car.speed < SLOW && car.nres < AHEAD && !car.held && !(signals && b && b.hx * hx + b.hy * hy >= 0.5) ? car.wait + dt * 1000 : 0;
      if (car.nsw) releaseSwing(car, i, false);
      if (signals) countRedEntry(car, len);
      aim(car);
      const want = Math.atan2(car.hx, -car.hy);
      let diff = want - car.angle;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      // the body straightens with distance as well as time: a long one is square to its lane before it passes the next car
      car.angle += diff * (1 - Math.exp(-dt * 1000 / TURN_MS - moved / TURN_LEN));
      if (car.angle < 0) car.angle += TAU; else if (car.angle >= TAU) car.angle -= TAU;
    }
  }

  // a red entry: the nose crosses a stop node's line (its cell edge toward the junction) while that light is red
  function countRedEntry(car, len) {
    const dTo = Math.hypot(cx(car.to) - car.x, cy(car.to) - car.y);
    let s = -1, dist = 0;
    if (stopOf[car.from] >= 0) { s = car.from; dist = dTo - seg(car.from, car.to); }
    else if (stopOf[car.to] >= 0) { s = car.to; dist = dTo; }
    if (s < 0) return;
    const f = len / 2 - dist - half;
    if (s === car.lineS && car.lineF <= 0 && f > 0 && signals.stateOf(s, now) === 2) stats.redEntries++;
    car.lineS = s; car.lineF = f;
  }

  // snap car i to node n heading for `to`, then `after` (tests and scripted scenes)
  function put(i, x, y, n, to, after) {
    const car = cars[i];
    releaseAll(car, i);
    car.x = x; car.y = y;
    start(car, i, n, to, after);
  }

  return { cars, update, put, stats };
}
