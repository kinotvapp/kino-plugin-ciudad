import { DIR } from "./lanes.mjs";

const CRUISE = { car: 150, moto: 170, heavy: 110 };
const ACCEL = 120, BRAKE = 400, GAP = 20, TURN_MS = 150, TRIES = 20, MAX_DT = 100;

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTraffic({ lanes, tile = 32, vehicles, count = 30, seed = 1 }) {
  const rng = mulberry32(seed);
  const nodes = lanes.nodes;
  const half = tile / 2;
  const cars = [];
  for (let i = 0; i < count; i++) {
    const vehicle = vehicles[(rng() * vehicles.length) | 0];
    cars.push({
      x: -1e9, y: -1e9, angle: 0, speed: 0, vehicle, hx: 0, hy: -1,
      cruise: CRUISE[vehicle.kind] * (0.9 + 0.2 * rng()), placed: false, to: -1, after: -1, wait: 0,
    });
  }

  const cx = (n) => nodes[n].c * tile + half;
  const cy = (n) => nodes[n].r * tile + half;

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

  function place(car, camX, camY, keepR, placeR) {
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
      car.x = x; car.y = y; car.to = pickNext(n); car.after = pickNext(car.to); car.wait = 0;
      car.speed = car.cruise; car.placed = true;
      aim(car);
      car.angle = Math.atan2(car.hx, -car.hy);
      return;
    }
  }

  function update(dtMs, camX, camY, keepR, placeR) {
    const dt = Math.min(dtMs, MAX_DT) / 1000;
    const ease = 1 - Math.exp(-dt * 1000 / TURN_MS);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.placed && Math.hypot(car.x - camX, car.y - camY) > keepR) {
        car.placed = false; car.x = car.y = -1e9;
      }
      if (!car.placed) place(car, camX, camY, keepR, placeR);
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
        if (j === i || !o.placed || o.hx * hx + o.hy * hy < 0.5) continue; // crossing and oncoming cars are the junction rule's job
        const dx = o.x - car.x, dy = o.y - car.y;
        const along = dx * hx + dy * hy;
        if (along <= 0 || along > look + o.vehicle.length / 2) continue;
        if (Math.abs(dx * -hy + dy * hx) > half) continue;
        if (along < best) { best = along; room = along - len / 2 - o.vehicle.length / 2 - GAP; }
      }
      let target = car.cruise;
      if (best < Infinity) target = Math.min(target, room > 0 ? Math.sqrt(2 * BRAKE * room) : 0);
      // junction rule: stop short of any crossing or merging car in the path ahead (follow-lane cars are the leader rule's job)
      const tx0 = cx(car.to), ty0 = cy(car.to), d1 = Math.hypot(tx0 - car.x, ty0 - car.y);
      const sp = (car.speed * car.speed) / (2 * BRAKE) + car.speed * 0.4 + 6; // 0.4 s look-ahead: the other car is moving too
      let px, py;
      if (sp <= d1) { px = car.x + hx * sp; py = car.y + hy * sp; }
      else {
        const a = nodes[car.after], t = nodes[car.to];
        let ex, ey;
        if (a.c === t.c && a.r === t.r) { ex = DIR[a.dir][0]; ey = DIR[a.dir][1]; }
        else { ex = cx(car.after) - tx0; ey = cy(car.after) - ty0; const l = Math.hypot(ex, ey); ex /= l; ey /= l; }
        px = tx0 + ex * (sp - d1); py = ty0 + ey * (sp - d1);
      }
      let blocked = false;
      const aw = car.vehicle.width, M = 2;
      for (let j = 0; j < cars.length && !blocked; j++) {
        const o = cars[j];
        if (j === i || !o.placed || o.hx * hx + o.hy * hy > 0.7) continue;
        const ol = o.vehicle.length, ow = o.vehicle.width;
        const ox = Math.abs(o.hx) * ol / 2 + Math.abs(o.hy) * ow / 2, oy = Math.abs(o.hy) * ol / 2 + Math.abs(o.hx) * ow / 2;
        // the car that has waited longest (then the lower index) goes first; a stopped car in our way blocks us whatever its rank
        if (!(o.wait > car.wait || (o.wait === car.wait && j < i)) && !(o.speed < 1 && car.speed >= 1)) continue;
        const lead = (o.speed * 0.4 + 12) / 2, sx = o.hx * lead, sy = o.hy * lead; // its nose a moment from now
        const ax = Math.abs(hx) * len / 2 + Math.abs(hy) * aw / 2 + M, ay = Math.abs(hy) * len / 2 + Math.abs(hx) * aw / 2 + M;
        if (Math.abs(px - o.x - sx) >= ax + ox + Math.abs(sx) || Math.abs(py - o.y - sy) >= ay + oy + Math.abs(sy)) continue;
        if (Math.abs(car.x - o.x) < ax - M + ox && Math.abs(car.y - o.y) < ay - M + oy) continue; // already overlapping: let it clear
        blocked = true;
      }
      if (blocked) target = 0;
      // time spent nearly stopped (the junction priority); it only resets once the car is really rolling
      if (car.speed < 5) car.wait += dt * 1000; else if (car.speed >= 20) car.wait = 0;
      if (car.speed < target) car.speed = Math.min(target, car.speed + ACCEL * dt);
      else car.speed = Math.max(target, car.speed - BRAKE * dt);

      let rem = car.speed * dt;
      for (let k = 0; k < 8 && rem > 0; k++) {
        const tx = cx(car.to), ty = cy(car.to), dx = tx - car.x, dy = ty - car.y, d = Math.hypot(dx, dy);
        if (d > rem) { car.x += (dx / d) * rem; car.y += (dy / d) * rem; rem = 0; break; }
        car.x = tx; car.y = ty; rem -= d;
        car.to = car.after; car.after = pickNext(car.to);
      }
      aim(car);
      const want = Math.atan2(car.hx, -car.hy);
      let diff = want - car.angle;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      car.angle += diff * ease;
    }
  }

  return { cars, update };
}
