import { DIR } from "./lanes.mjs";

const CRUISE = { car: 150, moto: 170, heavy: 110 };
const ACCEL = 120, BRAKE = 400, GAP = 20, TURN_MS = 150, TURN_LEN = 8, TRIES = 20, MAX_DT = 100, BREAK_MS = 20000, SLOW = 20, AHEAD = 3;
// PLAN: route nodes known ahead (a stop line, its junction and the cells after it are held in one go);
// TAILS: cells behind the last node that a long body still covers
const PLAN = 24, TAILS = 4;

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// signals (optional, from signals.mjs): cars stop at red and keep junctions clear; without it there are no lights.
export function createTraffic({ lanes, tile = 32, vehicles, count = 20, seed = 1, signals = null }) {
  const rng = mulberry32(seed);
  const nodes = lanes.nodes;
  const half = tile / 2;
  const cars = [];
  const stats = { breakerFires: 0, redEntries: 0 };
  let now = 0;
  let total = 0;
  for (const v of vehicles) total += v.weight ?? 1;
  for (let i = 0; i < count; i++) {
    let roll = rng() * total, vehicle = vehicles[vehicles.length - 1];
    for (const v of vehicles) { roll -= v.weight ?? 1; if (roll < 0) { vehicle = v; break; } }
    cars.push({
      x: -1e9, y: -1e9, angle: 0, speed: 0, vehicle, hx: 0, hy: -1,
      cruise: CRUISE[vehicle.kind] * (0.9 + 0.2 * rng()), placed: false, wait: 0,
      from: -1, to: -1, ahead: new Int32Array(PLAN), nres: 0, cf: -1, ct: -1,
      tailK: new Int32Array(TAILS), tailD: new Float64Array(TAILS), ntail: 0,
      boxS: -1, boxQ: 0, jHold: -1, lineS: -1, lineF: 0, held: false, blk: -1,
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
  const inJ = new Uint8Array(size), noSpawn = new Uint8Array(size), jOf = new Int32Array(size).fill(-1);
  const jCells = signals ? signals.junctions.map((j) => j.cells.map((x) => x.r * cols + x.c)) : [];
  const stopOf = signals ? signals.stopOf : null;
  const straightNext = (n) => { for (const m of nodes[n].next) if (nodes[m].dir === nodes[n].dir) return m; return -1; };
  // cells after a junction a box holds: stopping GAP behind whatever is beyond them keeps the centre out of the junction
  const exitCells = (v) => Math.ceil((v.length / 2 + GAP) / tile);
  if (signals) {
    let most = 1;
    for (const v of vehicles) most = Math.max(most, exitCells(v));
    signals.junctions.forEach((j, ji) => { for (const x of j.cells) { const k = x.r * cols + x.c; inJ[k] = noSpawn[k] = contested[k] = 1; jOf[k] = ji; } });
    for (let n = 0; n < nodes.length; n++) {
      if (stopOf[n] >= 0) for (let m = straightNext(n), g = 0; m >= 0 && g < 8 && !inJ[cellOf(m)]; m = straightNext(m), g++) noSpawn[cellOf(m)] = contested[cellOf(m)] = 1;
      if (inJ[cellOf(n)]) for (const m0 of nodes[n].next) for (let m = m0, g = 0; m >= 0 && g < most && !inJ[cellOf(m)]; m = straightNext(m), g++) contested[cellOf(m)] = 1;
    }
  }

  const claim = (i, k) => { if (!contested[k] || owner[k] === i + 1) return true; if (owner[k] !== 0) return false; owner[k] = i + 1; return true; };
  function holds(car, k) {
    if (k === car.cf || k === car.ct || (car.jHold >= 0 && jOf[k] === car.jHold)) return true;
    for (let q = 0; q < car.nres; q++) if (cellOf(car.ahead[q]) === k) return true;
    for (let q = 0; q < car.ntail; q++) if (car.tailK[q] === k) return true;
    return false;
  }
  const drop = (car, i, k) => { if (k >= 0 && owner[k] === i + 1 && !holds(car, k)) owner[k] = 0; };
  const free = (i, k) => { if (k >= 0 && owner[k] === i + 1) owner[k] = 0; };
  function releaseAll(car, i) {
    free(i, car.cf); free(i, car.ct);
    for (let q = 0; q < car.nres; q++) free(i, cellOf(car.ahead[q]));
    for (let q = 0; q < car.ntail; q++) free(i, car.tailK[q]);
    if (car.jHold >= 0) { const js = jCells[car.jHold]; for (let q = 0; q < js.length; q++) free(i, js[q]); }
    car.cf = car.ct = -1; car.nres = car.ntail = 0; car.boxS = car.lineS = car.jHold = -1;
  }
  // whole-junction hold of a turning car: let go once nothing it holds on its own is a junction cell
  function releaseJunction(car, i) {
    if (inJ[car.cf] || inJ[car.ct]) return;
    for (let q = 0; q < car.nres; q++) if (inJ[cellOf(car.ahead[q])]) return;
    for (let q = 0; q < car.ntail; q++) if (inJ[car.tailK[q]]) return;
    const js = jCells[car.jHold];
    car.jHold = -1;
    for (let q = 0; q < js.length; q++) drop(car, i, js[q]);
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
    if (e > car.nres) {
      const c = conflict(car, i, car.nres, e);
      if (c >= 0) { car.blk = c; if (car.wait <= BREAK_MS) return; stats.breakerFires++; }
      for (; car.nres < e; car.nres++) claim(i, cellOf(car.ahead[car.nres]));
    }
    if (car.nres < AHEAD) openBox(car, i, car.nres);
  }
  // Box rule: leaving stop node S (plan q - 1) needs every cell up to the junction, through it and enough after it for
  // the whole body, all at once; on red, or yellow with room to stop, the car waits at the line instead.
  function openBox(car, i, q) {
    const s = q === 0 ? car.to : car.ahead[q - 1], line = pathTo(car, q - 1) + half;
    if (mustStop(car, s, line - car.vehicle.length / 2)) { car.held = true; return; }
    if (queued(car, i, line)) return; // the box is for the first car in line, not one stuck behind it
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
    // A turn swings the body (a bus by most of a cell) into the cells around the turn cell: the turner takes the whole
    // junction and needs those cells clear of other bodies.
    let c = conflict(car, i, q, p), jt = -1;
    for (let r = q + 1; r < p && c < 0; r++) {
      const n = car.ahead[r], k = cellOf(n);
      if (!inJ[k] || nodes[n].dir === nodes[car.ahead[r - 1]].dir) continue;
      jt = jOf[k];
      const js = jCells[jt];
      for (let x = 0; x < js.length; x++) { const o = owner[js[x]]; if (o !== 0 && o !== i + 1) { c = o - 1; break; } }
      for (let dr = -1; dr <= 1 && c < 0; dr++) for (let dc = -1; dc <= 1; dc++) {
        const o = owner[k + dr * cols + dc] | 0; // | 0: off the grid reads as free
        if (o !== 0 && o !== i + 1) { c = o - 1; break; }
      }
    }
    if (c >= 0) { car.blk = c; if (car.wait <= BREAK_MS) return; stats.breakerFires++; }
    for (let r = q; r < p; r++) claim(i, cellOf(car.ahead[r]));
    if (jt >= 0) { const js = jCells[jt]; car.jHold = jt; for (let x = 0; x < js.length; x++) claim(i, js[x]); }
    car.nres = p; car.boxS = s; car.boxQ = q;
  }

  // follow: the nearest car ahead on our route (this lane and the ones it turns into within `look`) gives the room left
  // to stop behind it with GAP to spare; crossing cars are the reservations' job
  function leadRoom(car, i, look) {
    const len = car.vehicle.length;
    let best = Infinity;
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
    if (straight < 0) return nx[(rng() * nx.length) | 0];
    if (straightOnly || rng() < 0.5) return straight;
    let k = (rng() * (nx.length - 1)) | 0;
    if (nx[k] === straight) k = nx.length - 1; // straight is skipped; the others share the rest evenly
    return nx[k];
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
      if (car.nres >= AHEAD && car.boxS < 0) return; // no popping in already committed to a light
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
          if (car.jHold >= 0) releaseJunction(car, i);
        }
      }
      // reservations: stop with the nose short of the first cell we do not hold (never past the centre of `to` without ahead[0])
      if (car.nres < AHEAD) {
        tryReserve(car, i);
        if (car.nres < AHEAD) {
          const dTo = Math.hypot(cx(car.to) - car.x, cy(car.to) - car.y);
          // one frame of anticipation: braking starts before the stop point is within reach, never after
          let r = Math.max(0, pathTo(car, car.nres) - len / 2 - half - 2 - car.speed * dt);
          if (car.nres === 0 && r > dTo) r = dTo;
          target = Math.min(target, Math.sqrt(2 * BRAKE * r));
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
      if (car.jHold >= 0) releaseJunction(car, i);
      if (signals) countRedEntry(car, len);
      aim(car);
      const want = Math.atan2(car.hx, -car.hy);
      let diff = want - car.angle;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      // the body straightens with distance as well as time: a long one is square to its lane before it passes the next car
      car.angle += diff * (1 - Math.exp(-dt * 1000 / TURN_MS - moved / TURN_LEN));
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
