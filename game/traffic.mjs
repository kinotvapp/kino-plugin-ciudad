import { DIR } from "./lanes.mjs";

const CRUISE = { car: 150, moto: 170, heavy: 110 };
const ACCEL = 120, BRAKE = 400, GAP = 20, TURN_MS = 150, TRIES = 20, MAX_DT = 100, BREAK_MS = 3000, SLOW = 20, AHEAD = 3;

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTraffic({ lanes, tile = 32, vehicles, count = 20, seed = 1 }) {
  const rng = mulberry32(seed);
  const nodes = lanes.nodes;
  const half = tile / 2;
  const cars = [];
  let total = 0;
  for (const v of vehicles) total += v.weight ?? 1;
  for (let i = 0; i < count; i++) {
    let roll = rng() * total, vehicle = vehicles[vehicles.length - 1];
    for (const v of vehicles) { roll -= v.weight ?? 1; if (roll < 0) { vehicle = v; break; } }
    cars.push({
      x: -1e9, y: -1e9, angle: 0, speed: 0, vehicle, hx: 0, hy: -1,
      cruise: CRUISE[vehicle.kind] * (0.9 + 0.2 * rng()), placed: false, wait: 0,
      to: -1, ahead: new Int32Array(AHEAD), aheadCell: new Int32Array(AHEAD), nres: 0, cf: -1, ct: -1,
    });
  }

  const cx = (n) => nodes[n].c * tile + half;
  const cy = (n) => nodes[n].r * tile + half;

  // Reservation grid: 0 free, else car index + 1. Only junction-like cells (several nodes, or a node with several
  // links) are contested; a plain lane cell never needs one, which keeps queues on straight streets flowing.
  const cols = lanes.cols;
  const owner = new Int16Array(cols * lanes.rows);
  const contested = new Uint8Array(cols * lanes.rows);
  const seen = new Uint8Array(cols * lanes.rows);
  const cellOf = (n) => nodes[n].r * cols + nodes[n].c;
  for (let n = 0; n < nodes.length; n++) {
    const k = cellOf(n);
    if (seen[k] || nodes[n].next.length > 1 || nodes[n].prev.length > 1) contested[k] = 1;
    seen[k] = 1;
  }
  const claim = (i, k) => { if (!contested[k] || owner[k] === i + 1) return true; if (owner[k] !== 0) return false; owner[k] = i + 1; return true; };
  function holds(car, k) {
    if (k === car.cf || k === car.ct) return true;
    for (let q = 0; q < car.nres; q++) if (car.aheadCell[q] === k) return true;
    return false;
  }
  const drop = (car, i, k) => { if (k >= 0 && owner[k] === i + 1 && !holds(car, k)) owner[k] = 0; };
  function releaseAll(car, i) {
    const f = car.cf, t = car.ct;
    car.cf = car.ct = -1;
    if (f >= 0 && owner[f] === i + 1) owner[f] = 0;
    if (t >= 0 && owner[t] === i + 1) owner[t] = 0;
    for (let q = 0; q < car.nres; q++) if (owner[car.aheadCell[q]] === i + 1) owner[car.aheadCell[q]] = 0;
    car.nres = 0;
  }
  // Hold the cells of the next AHEAD nodes: braking from cruise speed with a long nose needs more than one cell of
  // notice. All missing cells are taken together or none (no hold-and-wait, so cars do not lock each other inside a
  // junction); a car that has waited too long takes them anyway (brief overlap accepted).
  function tryReserve(car, i) {
    if (car.nres >= AHEAD) return;
    if (car.wait <= BREAK_MS) {
      for (let q = car.nres; q < AHEAD; q++) {
        const k = cellOf(car.ahead[q]);
        if (contested[k] && owner[k] !== 0 && owner[k] !== i + 1) return;
      }
    }
    for (; car.nres < AHEAD; car.nres++) {
      const k = cellOf(car.ahead[car.nres]);
      claim(i, k);
      car.aheadCell[car.nres] = k;
    }
  }

  function pickNext(from) {
    const nx = nodes[from].next, dir = nodes[from].dir;
    if (nx.length === 1) return nx[0];
    let straight = -1;
    for (let k = 0; k < nx.length; k++) if (nodes[nx[k]].dir === dir) straight = nx[k];
    if (straight < 0) return nx[(rng() * nx.length) | 0];
    if (rng() < 0.5) return straight;
    let k = (rng() * (nx.length - 1)) | 0;
    if (nx[k] === straight) k = nx.length - 1; // straight is skipped; the others share the rest evenly
    return nx[k];
  }

  function aim(car) {
    const dx = cx(car.to) - car.x, dy = cy(car.to) - car.y, len = Math.hypot(dx, dy);
    if (len > 1e-6) { car.hx = dx / len; car.hy = dy / len; }
    else { const d = DIR[nodes[car.to].dir]; car.hx = d[0]; car.hy = d[1]; }
  }

  function start(car, i, n, to, after) {
    car.to = to; car.wait = 0; car.placed = true;
    car.ahead[0] = after;
    for (let q = 1; q < AHEAD; q++) car.ahead[q] = pickNext(car.ahead[q - 1]);
    car.cf = cellOf(n); car.ct = cellOf(to); car.nres = 0;
    claim(i, car.cf); claim(i, car.ct);
    tryReserve(car, i);
    car.speed = car.cruise;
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
        if (o !== car && o.placed && Math.hypot(o.x - x, o.y - y) < Math.max(car.vehicle.length, o.vehicle.length) + 16) { ok = false; break; }
      }
      if (!ok) continue;
      const to = pickNext(n);
      const k0 = cellOf(n), k1 = cellOf(to);
      if ((contested[k0] && owner[k0] !== 0) || (contested[k1] && owner[k1] !== 0)) continue;
      car.x = x; car.y = y;
      start(car, i, n, to, pickNext(to));
      if (car.nres === AHEAD) return;
      releaseAll(car, i); car.placed = false; car.x = car.y = -1e9; // would pop in with no room to stop: try another spot
    }
  }

  function update(dtMs, camX, camY, keepR, placeR) {
    const dt = Math.min(dtMs, MAX_DT) / 1000;
    const ease = 1 - Math.exp(-dt * 1000 / TURN_MS);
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
      // follow: nearest car ahead on our line sets the speed we can still stop from
      const len = car.vehicle.length, hx = car.hx, hy = car.hy;
      const look = len + GAP + (car.speed * car.speed) / (2 * BRAKE);
      let best = Infinity, room = 0;
      for (let j = 0; j < cars.length; j++) {
        const o = cars[j];
        if (j === i || !o.placed || o.hx * hx + o.hy * hy < 0.5) continue; // crossing cars are the reservations' job
        const dx = o.x - car.x, dy = o.y - car.y;
        const along = dx * hx + dy * hy;
        if (along <= 0 || along > look + o.vehicle.length / 2) continue;
        if (Math.abs(dx * -hy + dy * hx) > half) continue;
        if (along < best) { best = along; room = along - len / 2 - o.vehicle.length / 2 - GAP; }
      }
      let target = car.cruise;
      if (best < Infinity) target = Math.min(target, room > 0 ? Math.sqrt(2 * BRAKE * room) : 0);
      // reservations: stop with the nose short of the first cell we do not hold (never past the centre of `to` without ahead[0])
      if (car.nres < AHEAD) {
        tryReserve(car, i);
        if (car.nres < AHEAD) {
          const dTo = Math.hypot(cx(car.to) - car.x, cy(car.to) - car.y);
          let path = dTo, prev = car.to;
          for (let q = 0; q <= car.nres; q++) { const n = car.ahead[q]; path += Math.hypot(cx(n) - cx(prev), cy(n) - cy(prev)); prev = n; }
          let r = Math.max(0, path - len / 2 - half - 2);
          if (car.nres === 0 && r > dTo) r = dTo;
          target = Math.min(target, Math.sqrt(2 * BRAKE * r));
        }
      }
      if (car.speed < target) car.speed = Math.min(target, car.speed + ACCEL * dt);
      else car.speed = Math.max(target, car.speed - BRAKE * dt);

      let rem = car.speed * dt;
      for (let k = 0; k < 8; k++) {
        const tx = cx(car.to), ty = cy(car.to), dx = tx - car.x, dy = ty - car.y, d = Math.hypot(dx, dy);
        if (d > rem && d > 1e-6) { car.x += (dx / d) * rem; car.y += (dy / d) * rem; break; }
        if (car.nres === 0) { car.x = tx; car.y = ty; car.speed = 0; break; } // wait at the centre until the next cell is ours
        car.x = tx; car.y = ty; rem -= d;
        const old = car.cf;
        car.cf = car.ct; car.to = car.ahead[0]; car.ct = cellOf(car.to);
        claim(i, car.ct); // already ours unless the gridlock breaker pushed us through
        for (let q = 0; q < AHEAD - 1; q++) { car.ahead[q] = car.ahead[q + 1]; car.aheadCell[q] = car.aheadCell[q + 1]; }
        car.ahead[AHEAD - 1] = pickNext(car.ahead[AHEAD - 2]);
        car.nres--;
        drop(car, i, old);
        tryReserve(car, i);
      }
      // the breaker clock runs only while a reservation is what holds us back, not a queue ahead
      if (car.speed < SLOW && car.nres < AHEAD) car.wait += dt * 1000; else if (car.speed >= SLOW || car.nres === AHEAD) car.wait = 0;
      aim(car);
      const want = Math.atan2(car.hx, -car.hy);
      let diff = want - car.angle;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      car.angle += diff * ease;
    }
  }

  // snap car i to node n heading for `to`, then `after` (tests and scripted scenes)
  function put(i, x, y, n, to, after) {
    const car = cars[i];
    releaseAll(car, i);
    car.x = x; car.y = y;
    start(car, i, n, to, after);
  }

  return { cars, update, put };
}
