// The pigeons: 24 birds shared among the map's `pigeons` spots. They stand, peck and step on the ground, fly from Kino and
// from loud things, and land somewhere else. Pure; nothing is allocated after createPigeons.
// `area` (update's) is all that may be on screen: a bird appears, starts flying in or vanishes only outside it.
const NEAR = 300; // a spot this close to the area has birds; with none, nothing on the ground moves
const EDGE = 10; // a fly-in starts this far outside the area
const SPOT_R = 60, APART = 8, STEP = 12;
const LONE_R = 160; // a spot with no neighbour: its birds may use this much when Kino stands in the middle
const WALK_UP = 30, RUN_UP = 80, SHY = 55, SCARE = 90, WAVE = 40;
const RISE_MS = 700, TOP = 90, AIR_MS = 12000, BEAT_MS = 125, LEAVE_SPEED = 150; // faster than Kino runs
const LAND_MIN = 120, FLOCK = 300; // u: a landing from Kino, another spot from the bird's own
const WINGS = [3, 4, 5, 4];
const OUT = 0, IDLE = 1, PECK = 2, WALK = 3, UP = 4, SEEK = 5, LAND = 6, LEAVE = 7;

/** (dtMs, took) => true when the wings are to be heard: `need` birds took off within windowMs, at most once per restMs. */
export function createFlap({ need = 3, windowMs = 300, restMs = 600 } = {}) {
  // The last take-offs' times, one slot per bird: enough to know whether the need-th newest is still recent.
  const at = new Float64Array(need).fill(-Infinity);
  let now = 0, next = 0, rest = 0;
  return (dtMs, took) => {
    now += dtMs;
    for (let i = 0; i < Math.min(took, need); i++) { at[next] = now; next = (next + 1) % need; }
    if (now < rest || now - at[next] >= windowMs) return false;
    rest = now + restMs;
    return true;
  };
}

/** Is the bird within `margin` of the ground the camera sees (cam: centre and size)? A high one only looks further out. */
export const inView = (b, cam, margin) => Math.abs(b.x - cam.x) <= cam.w / 2 + margin && Math.abs(b.y - cam.y) <= cam.h / 2 + margin;

export function createPigeons({ spots, isFree, max = 24, perSpot = 4, seed = 1 }) {
  let s = seed >>> 0;
  const rand = () => { // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const all = Array.from({ length: Math.min(max, spots.length * perSpot) }, () => ({
    x: 0, y: 0, z: 0, mirror: false, cell: 0, flying: false,
    state: OUT, home: 0, t: 0, air: 0, alarm: 0, heading: 0, speed: 0, turn: 0, sx: 0, sy: 0, cx: 0, cy: 0, tx: 0, ty: 0, sz: 0, dur: 1,
  }));
  const lone = spots.map((a) => !spots.some((o) => o !== a && Math.hypot(o.x - a.x, o.y - a.y) <= FLOCK));
  const range = new Float64Array(spots.length), active = new Uint8Array(spots.length), housed = new Uint8Array(spots.length);
  const near = new Uint8Array(spots.length), list = all.slice(), at = { x: 0, y: 0 };
  const api = { list, count: 0, took: 0, update };
  let first = true, refill = 0;

  const grounded = (b) => b.state === IDLE || b.state === PECK || b.state === WALK;

  // True when (x, y) keeps APART from every bird on the ground and every place one is flying down to.
  function clear(x, y, self) {
    for (const b of all) {
      if (b === self) continue;
      if (grounded(b)) { if (Math.hypot(b.x - x, b.y - y) < APART) return false; }
      else if (b.state === LAND && Math.hypot(b.tx - x, b.ty - y) < APART) return false;
    }
    return true;
  }

  const inside = (a, x, y, grow = 0) => x >= a.x - grow && x < a.x + a.w + grow && y >= a.y - grow && y < a.y + a.h + grow;

  // A free place within `radius` of spot i, at least `min` from Kino, left in `at`.
  function place(i, kino, min, self, radius = SPOT_R) {
    for (let n = 0; n < 30; n++) {
      const a = rand() * 2 * Math.PI, r = radius * Math.sqrt(rand()), x = spots[i].x + r * Math.cos(a), y = spots[i].y + r * Math.sin(a);
      if (Math.hypot(x - kino.x, y - kino.y) < min || !isFree(x, y) || !clear(x, y, self)) continue;
      at.x = x; at.y = y;
      return true;
    }
    return false;
  }

  function sit(b) {
    b.state = IDLE; b.z = 0; b.flying = false; b.cell = 0; b.alarm = 0;
    b.t = 500 + rand() * 1500;
  }

  // Down to (tx, ty) from where it is, leaving along its heading: the wide turn.
  function land(b, i, tx, ty) {
    b.state = LAND; b.home = i; b.flying = true; b.t = 0;
    b.sx = b.x; b.sy = b.y; b.sz = b.z; b.tx = tx; b.ty = ty;
    b.cx = b.x + Math.cos(b.heading) * b.speed * 0.6; b.cy = b.y + Math.sin(b.heading) * b.speed * 0.6;
    const length = (Math.hypot(b.cx - b.sx, b.cy - b.sy) + Math.hypot(tx - b.cx, ty - b.cy) + Math.hypot(tx - b.sx, ty - b.sy)) / 2;
    b.dur = Math.max(900, length / b.speed * 1000);
  }

  // Brings a bird to spot i: set down there when that is out of the area, flying in from just outside it when it is not.
  function bring(b, i, kino, area) {
    if (!place(i, kino, first ? 0 : LAND_MIN, b)) return false;
    b.home = i;
    if (first || !inside(area, at.x, at.y)) {
      b.x = at.x; b.y = at.y; b.mirror = rand() < 0.5;
      sit(b);
      return true;
    }
    const left = at.x - area.x, right = area.x + area.w - at.x, top = at.y - area.y, bottom = area.y + area.h - at.y;
    const edge = Math.min(left, right, top, bottom); // from the nearest side
    b.x = edge === left ? area.x - EDGE : edge === right ? area.x + area.w + EDGE : at.x;
    b.y = b.x !== at.x ? at.y : edge === top ? area.y - EDGE : area.y + area.h + EDGE;
    b.z = TOP; b.air = 0; b.alarm = 0;
    b.heading = Math.atan2(at.y - b.y, at.x - b.x); b.speed = 110 + rand() * 40; b.turn = turn();
    land(b, i, at.x, at.y);
    b.mirror = Math.cos(b.heading) < 0; b.cell = 3;
    return true;
  }

  // The near spots closest to Kino get perSpot birds each: the spare ones, or those left behind outside the area.
  function share(kino, area) {
    const room = Math.floor(all.length / perSpot);
    housed.fill(0);
    for (let i = 0; i < spots.length; i++) {
      let closer = 0;
      for (let j = 0; j < spots.length; j++) if (near[j] && (range[j] < range[i] || (range[j] === range[i] && j < i))) closer++;
      active[i] = near[i] && closer < room ? 1 : 0;
    }
    for (const b of all) if (b.state !== OUT) housed[b.home]++;
    for (let i = 0; i < spots.length; i++) {
      if (!active[i]) continue;
      for (const b of all) {
        if (housed[i] >= perSpot) break;
        const spare = b.state === OUT || (!active[b.home] && !inside(area, b.x, b.y));
        if (!spare) continue;
        const from = b.state === OUT ? -1 : b.home;
        if (!bring(b, i, kino, area)) break;
        if (from >= 0) housed[from]--;
        housed[i]++;
      }
    }
  }

  const turn = () => (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.6); // rad/s

  function takeOff(b, kino) {
    b.state = UP; b.flying = true; b.t = 0; b.air = 0; b.alarm = 0;
    b.heading = Math.atan2(b.y - kino.y, b.x - kino.x) + (rand() - 0.5) * 1.4;
    b.speed = 110 + rand() * 40;
    b.turn = turn();
    api.took++;
    for (const o of all) if (grounded(o) && !o.alarm && Math.hypot(o.x - b.x, o.y - b.y) <= WAVE) o.alarm = 50 + rand() * 200;
  }

  const heard = (b, scare) => Math.hypot(b.x - scare.x, b.y - scare.y) <= SCARE;

  function scared(b, scares) {
    if (!scares) return false;
    if (!Array.isArray(scares)) return heard(b, scares);
    for (let i = 0; i < scares.length; i++) if (heard(b, scares[i])) return true;
    return false;
  }

  // One step on the ground; stays put when that would leave its spot, closed ground or its neighbours' room.
  function step(b, dt) {
    const x = b.x + Math.cos(b.heading) * STEP * dt / 1000, y = b.y + Math.sin(b.heading) * STEP * dt / 1000, h = spots[b.home];
    b.mirror = Math.cos(b.heading) < 0;
    const d = Math.hypot(x - h.x, y - h.y);
    if ((d > SPOT_R && d > Math.hypot(b.x - h.x, b.y - h.y)) || !isFree(x, y) || !clear(x, y, b)) return;
    b.x = x; b.y = y;
  }

  const reach = (kino) => (kino.running ? RUN_UP : WALK_UP);

  function onGround(b, dt, kino, scares) {
    const d = Math.hypot(b.x - kino.x, b.y - kino.y);
    if (d <= reach(kino) || scared(b, scares)) return takeOff(b, kino);
    if (b.alarm && (b.alarm -= dt) <= 0) return takeOff(b, kino);
    b.t -= dt;
    if (d <= SHY && !kino.running && (kino.vx || kino.vy)) {
      if (b.state !== WALK || b.t <= 0) b.t = 300; // counting down: the legs alternate
      b.state = WALK; b.heading = Math.atan2(b.y - kino.y, b.x - kino.x);
    } else if (b.t <= 0) {
      const r = rand();
      b.state = r < 0.4 ? IDLE : r < 0.75 ? PECK : WALK;
      b.t = 400 + rand() * (b.state === IDLE ? 1600 : 800);
      if (b.state === WALK) b.heading = rand() * 2 * Math.PI;
    }
    if (b.state === WALK) step(b, dt);
    b.cell = b.state === IDLE ? 0 : b.state === WALK ? (b.t % 300 < 150 ? 1 : 0) : b.t % 500 < 250 ? 2 : 0;
  }

  // Somewhere to come down: its own flock's spots, tried from a random one.
  function seek(b, kino) {
    const from = Math.floor(rand() * spots.length), home = spots[b.home];
    for (let n = 0; n < spots.length; n++) {
      const i = (from + n) % spots.length;
      if (!active[i] || Math.hypot(spots[i].x - home.x, spots[i].y - home.y) > FLOCK) continue;
      if (!place(i, kino, LAND_MIN, b) && !(lone[i] && place(i, kino, LAND_MIN, b, LONE_R))) continue;
      return land(b, i, at.x, at.y);
    }
  }

  function inAir(b, dt, kino, area) {
    const was = b.x;
    b.t += dt; b.air += dt;
    let glide = false;
    // Kino got to its landing place first: it stays up and looks for another.
    if (b.state === LAND && Math.hypot(b.tx - kino.x, b.ty - kino.y) <= reach(kino)) { b.state = SEEK; b.t = 0; }
    if (b.state === LAND) {
      const p = Math.min(1, b.t / b.dur), q = 1 - p;
      b.x = q * q * b.sx + 2 * q * p * b.cx + p * p * b.tx;
      b.y = q * q * b.sy + 2 * q * p * b.cy + p * p * b.ty;
      b.z = b.sz * q;
      glide = p > 0.35;
      if (p === 1) return sit(b);
    } else {
      if (b.state === LEAVE) b.heading = Math.atan2(b.y - kino.y, b.x - kino.x);
      else if (b.state === SEEK) b.heading += b.turn * dt / 1000;
      const v = (b.state === LEAVE ? LEAVE_SPEED : b.speed) * dt / 1000;
      b.x += Math.cos(b.heading) * v; b.y += Math.sin(b.heading) * v;
      if (b.state !== UP) b.z = Math.min(TOP, b.z + TOP * dt / RISE_MS); // low after an aborted landing: climbs, no jump
      if (b.state === UP) {
        b.z = TOP * Math.sin(Math.min(1, b.t / RISE_MS) * Math.PI / 2);
        if (b.t >= RISE_MS) { b.state = SEEK; b.t = 0; }
      } else if (b.state === SEEK) {
        if (b.air >= AIR_MS) b.state = LEAVE;
        else if (b.t >= 300) { b.t = 100; seek(b, kino); } // every 200 ms after the first turn
      } else if (!inside(area, b.x, b.y)) {
        b.state = OUT; b.flying = false;
        return;
      }
    }
    if (b.x !== was) b.mirror = b.x < was;
    b.cell = glide ? 4 : WINGS[Math.floor((b.air % BEAT_MS) / BEAT_MS * 4)];
  }

  // kino: { x, y, vx, vy, running }. scares: { x, y } or an array of them (punches, falls, splashes), or null.
  // area: { x, y, w, h }, the ground seen at running height grown by a margin, around the camera (main.js's people area).
  function update(dtMs, kino, scares, area) {
    api.took = 0;
    let any = false;
    for (let i = 0; i < spots.length; i++) {
      range[i] = Math.hypot(spots[i].x - kino.x, spots[i].y - kino.y);
      near[i] = inside(area, spots[i].x, spots[i].y, NEAR) ? 1 : 0;
      if (near[i]) any = true;
    }
    refill -= dtMs;
    if (refill <= 0 || first) { refill = 200; share(kino, area); first = false; }
    for (const b of all) {
      if (grounded(b)) { if (any) onGround(b, dtMs, kino, scares); }
      else if (b.state !== OUT) inAir(b, dtMs, kino, area);
    }
    let n = 0;
    for (const b of all) if (b.state !== OUT) list[n++] = b;
    api.count = n;
  }

  return api;
}
