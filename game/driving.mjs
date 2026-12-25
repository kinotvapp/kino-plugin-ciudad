// The vehicle Kino drives: where it is, where it points and how fast it goes, from the stick alone. Pure, and nothing is allocated per frame.
// The stick says where to go, not how to steer. The nose turns there on an arc, so never on the spot; held back it brakes, backs up turning and
// drives off the other way. Angles as in traffic.mjs (0 up, clockwise), units and u/s; `dt` in ms.
// On top of that it can be pushed: it slides and turns until that dies away.

import { GIVE, massOf, ranInto } from "./impact.mjs";

const DEG = Math.PI / 180, wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
export const PACE = 0.8; // the share of the speeds the city was first tuned with; the owner's
// top: full speed. accel: how it pulls away, less and less towards the top. brake: held back; let go it slows at ROLL of that.
// tight, wide: the radius it turns on, crawling and at full speed.
const FEEL = {
  car: { top: 204 * PACE, accel: 260 * PACE, brake: 330, tight: 34, wide: 58 },
  moto: { top: 235 * PACE, accel: 360 * PACE, brake: 380, tight: 24, wide: 50 },
  heavy: { top: 150 * PACE, accel: 130 * PACE, brake: 230, tight: 52, wide: 74 },
};
export const topOf = (kind) => FEEL[kind].top;
const ROLL = 0.45, PULL = 0.8, REVERSE = 80 * PACE; // PULL: how much of the accel is gone at the top. REVERSE: u/s backwards
const BEND = 0.5; // of its speed is left when the stick is at a right angle to the nose
const BACK = 120 * DEG, FRONT = 70 * DEG, GEAR_MS = 600; // into reverse with the stick further back than this, out of it below that; or stopped by something: at least so long
const FULL_LOCK = 20 * DEG, HANDS = 9; // the wheel is all the way round from here on; how fast it gets there, of the whole way a second
const AXIS = 12 * DEG;
const REBOUND = 0.25, DAZE_MS = 350; // of a crash head on it bounces back; and for so long it does not go
const HARD = 90; // u/s: braking from more than this is heard
const APART_MS = 400, REACH = 70; // apart from another vehicle for so long, the next touch is a new crash; those nearer than this are looked at
const TOUCH_MS = 120, BLOW = 30, SLIP = 30, STUCK = 12, STUCK_MS = 150; // how long a touch is remembered; less than BLOW u/s into a wall is no blow; how much faster than it gets on
// along a wall it may think it is going; slower than STUCK for so long it is stopped
const DRAG = 150, SPIN_DRAG = 6; // how fast a push dies away: u/s2, and rad/s2 of its turn
const EASE = 600; // u/s2: how fast it comes down to the pace of one that moves and is in its way

/** The heading a thumb means: within AXIS of up, right, down or left it is that one, as the streets run; then more and more its own, and at 45 degrees just that. */
export function straighten(a) {
  const near = Math.round(a / (Math.PI / 2)) * (Math.PI / 2), off = a - near, m = Math.abs(off);
  return wrap(near + (m <= AXIS ? 0 : Math.sign(off) * (m - AXIS) * 45 * DEG / (45 * DEG - AXIS)));
}

/** grids: what is solid for it, each a solidGrid (collide.mjs). cars: lists of the other vehicles, as traffic.mjs has them. After update(), hit is the blow
 *  against something solid (u/s, 0: none), and crashes[0..crashes.count) those with others: { car, blow, x, y, nx, ny }, blow by the speed of both, (nx, ny) from the other to this one.
 *  weigh(car): the mass of another that will move, Infinity for one that stays. least: from how much u/s on a touch is a crash.
 *  shove(vx, vy, spin): pushes it, on top of its driving; sliding: it still is.
 *  braking: hard, and from some speed. stopping: it brakes, whatever the stick says; dead: it only rolls out. uid: the vehicle's name. */
export function createDriving({ grids, cars = [], weigh = () => Infinity, least = BLOW }) {
  let gear = 1, side = 1, gearMs = 0, stuckMs = 0, dazeMs = 0, wheel = 0, touchMs = 0, nx = 0, ny = 0; // side: which way it turns when held right back; (nx, ny): off the wall it touches
  let vx = 0, vy = 0, spin = 0; // the push it got
  let wall = false, soft = false, wx = 0, wy = 0, fresh = null; // of the last push(): it touched something that stays (its normal), one that moves, and a new crash with such a one
  const hit = { d: 0, nx: 0, ny: 0, car: null };
  const near = [], touched = new Map(), crashes = []; // those close by; whom it touches -> ms since
  crashes.count = 0;
  const body = {
    x: 0, y: 0, hx: 0, hy: -1, angle: 0, speed: 0, vehicle: null, placed: false, on: false, hit: 0, crashes, uid: 0, stopping: false, dead: false, braking: false,
    enter(vehicle, x, y, angle, uid = 0) {
      Object.assign(body, { vehicle, x, y, uid, speed: 0, placed: true, on: true, hit: 0, stopping: false, dead: false, braking: false });
      crashes.count = 0; touched.clear();
      vx = vy = spin = 0;
      face(angle);
      gear = 1; gearMs = stuckMs = dazeMs = wheel = touchMs = 0;
    },
    leave() { body.on = body.placed = false; body.speed = body.hit = crashes.count = vx = vy = spin = 0; },
    shove(x, y, turn) { vx += x; vy += y; spin += turn; },
    get sliding() { return !!(vx || vy || spin); },
    update, circles,
  };
  function face(a) { body.angle = wrap(a); body.hx = Math.sin(a); body.hy = -Math.cos(a); }

  // The body as walls feel it: circles as wide as it is, from nose to tail.
  const rows = () => Math.max(2, Math.ceil(body.vehicle.length / body.vehicle.width));
  const along = (k, n) => (k / (n - 1) - 0.5) * (body.vehicle.length - body.vehicle.width);
  function circles() { const n = rows(); return Array.from({ length: n }, (_, k) => [body.x + body.hx * along(k, n), body.y + body.hy * along(k, n), body.vehicle.width / 2]); }

  // The box x0..x1, y0..y1 against a circle: into `hit` if it is deeper than what is there. A tie is the car's: a parked one is in the grid too.
  function against(x, y, r, x0, y0, x1, y1) {
    const px = Math.max(x0, Math.min(x1, x)), py = Math.max(y0, Math.min(y1, y)), dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
    if (d >= r) return;
    if (d > 1e-6) { if (r - d > hit.d + 1e-6) { hit.d = r - d; hit.nx = dx / d; hit.ny = dy / d; hit.car = null; } return; }
    const l = x - x0, t = y - y0, m = Math.min(l, x1 - x, t, y1 - y); // its middle is inside: out by the nearest side
    if (r + m > hit.d + 1e-6) { hit.car = null; hit.d = r + m; hit.nx = m === l ? -1 : m === x1 - x ? 1 : 0; hit.ny = hit.nx ? 0 : m === t ? -1 : 1; }
  }
  // The same against the turned box of another vehicle.
  function againstCar(x, y, r, c) {
    const l = c.vehicle.length / 2, w = c.vehicle.width / 2, rx = x - c.x, ry = y - c.y, a = rx * c.hx + ry * c.hy, b = ry * c.hx - rx * c.hy;
    const da = a - Math.max(-l, Math.min(l, a)), db = b - Math.max(-w, Math.min(w, b)), d = Math.hypot(da, db);
    if (d >= r) return;
    let na = da / d, nb = db / d, deep = r - d;
    if (d < 1e-6) { const m = Math.min(l - Math.abs(a), w - Math.abs(b)); na = m === l - Math.abs(a) ? Math.sign(a) || 1 : 0; nb = na ? 0 : Math.sign(b) || 1; deep = r + m; }
    if (deep <= hit.d) return;
    hit.d = deep; hit.nx = na * c.hx - nb * c.hy; hit.ny = na * c.hy + nb * c.hx; hit.car = c;
  }
  function deepest(x, y, r) {
    hit.d = 0;
    for (let k = 0; k < near.length; k++) againstCar(x, y, r, near[k]); // first: a parked one is in the grid as well
    for (const g of grids) {
      const s = g.size, c1 = Math.floor((x + r) / s), r1 = Math.floor((y + r) / s);
      for (let q = Math.floor((y - r) / s); q <= r1; q++) for (let c = Math.floor((x - r) / s); c <= c1; c++) {
        const inside = c >= 0 && q >= 0 && c < g.cols && q < g.rows;
        if (!inside || g.cells[q * g.cols + c]) { against(x, y, r, c * s, q * s, (c + 1) * s, (q + 1) * s); continue; }
        const list = g.buckets?.[q * g.cols + c];
        if (list) for (let k = 0; k < list.length; k++) against(x, y, r, list[k].x, list[k].y, list[k].x + list[k].w, list[k].y + list[k].h);
      }
    }
    return hit.d > 0;
  }

  // Out of whatever it is in. A touch off its middle turns it too, as far as a body of its length would. Returns whether there was any.
  function push() {
    const n = rows(), r = body.vehicle.width / 2, inertia = (body.vehicle.length ** 2 + body.vehicle.width ** 2) / 12;
    let pushed = false;
    wall = soft = false; fresh = null;
    for (let pass = 0; pass < 4; pass++) {
      let any = false;
      for (let k = 0; k < n; k++) {
        const a = along(k, n);
        if (!deepest(body.x + body.hx * a, body.y + body.hy * a, r)) continue;
        const arm = a * (body.hx * hit.ny - body.hy * hit.nx), m = hit.d / (1 + arm * arm / inertia);
        body.x += hit.nx * m; body.y += hit.ny * m;
        if (arm) face(body.angle + arm * m / inertia);
        nx = hit.nx; ny = hit.ny; any = pushed = true;
        const moves = !!hit.car && weigh(hit.car) !== Infinity;
        if (moves) soft = true; else { wall = true; wx = nx; wy = ny; }
        if (hit.car) { const c = crash(hit.car, body.x + body.hx * a - nx * r, body.y + body.hy * a - ny * r); if (moves && c) fresh ??= c; }
      }
      if (!any) break;
    }
    return pushed;
  }
  // It touches that one at (x, y): a crash, unless it was touching it already. The new entry, if any.
  function crash(car, x, y) {
    const blow = -((body.hx * body.speed - car.hx * car.speed) * nx + (body.hy * body.speed - car.hy * car.speed) * ny);
    let c = null;
    if (!touched.has(car) && blow > least) { c = crashes[crashes.count++] ??= {}; c.car = car; c.blow = blow; c.x = x; c.y = y; c.nx = nx; c.ny = ny; }
    touched.set(car, 0);
    return c;
  }

  // A crash with one that moves. The striker keeps the speed the other did not take; the struck one is left to shove(). Is it the striker?
  function give(c, v0) {
    if (!ranInto(body, c.car, c.nx, c.ny)) return false;
    const its = weigh(c.car);
    body.speed = v0 - Math.sign(v0) * (1 + GIVE) * c.blow * its / (its + massOf(body)) * Math.abs(body.hx * c.nx + body.hy * c.ny);
    if (body.speed * v0 < 0) dazeMs = DAZE_MS;
    return true;
  }

  function update(dt, dx, dy, strength) {
    body.hit = crashes.count = 0;
    if (!body.on) return;
    dazeMs -= dt;
    if (body.stopping || body.dead || dazeMs > 0) strength = 0;
    for (const [c, ms] of touched) if (ms > APART_MS) touched.delete(c); else touched.set(c, ms + dt);
    near.length = 0;
    for (const list of cars) for (let k = 0; k < list.length; k++) { const c = list[k]; if (c !== body && c.placed && Math.abs(c.x - body.x) < REACH + c.vehicle.length / 2 && Math.abs(c.y - body.y) < REACH + c.vehicle.length / 2) near.push(c); }
    const s = Math.min(dt, 50) / 1000, feel = FEEL[body.vehicle.kind];
    touchMs -= dt; gearMs -= dt;
    let off = 0, free = 1; // from the nose to where the stick points; how much of that a wall it touches lets through
    if (strength > 0) {
      let want = straighten(Math.atan2(dx, -dy));
      if (touchMs > 0) { // along the wall, not into it
        const wx = Math.sin(want), wy = -Math.cos(want), into = wx * nx + wy * ny;
        if (into < 0) {
          free = Math.sqrt(Math.max(0, 1 - into * into));
          if (free > 0.3) want = Math.atan2(wx - into * nx, into * ny - wy);
        }
      }
      off = wrap(want - body.angle);
      if (gearMs <= 0) {
        const next = Math.abs(off) > (gear < 0 ? FRONT : BACK) ? -1 : 1;
        if (next < 0 && gear > 0) side = Math.abs(off) > 170 * DEG ? 1 : Math.sign(off); // right back: the tail goes into the road, not onto the pavement
        gear = next;
      }
      if (gear < 0 && Math.abs(off) > 150 * DEG) off = side * Math.abs(off); // it has chosen a side
    }
    const v = body.speed, fast = Math.min(1, Math.abs(v) / feel.top);
    const goal = strength <= 0 ? 0 : gear < 0 ? -REVERSE * strength : feel.top * strength * (1 - BEND * Math.min(1, Math.abs(off) / (90 * DEG))) * (free > 0.3 ? 1 : 0.3);
    body.braking = (goal * v < 0 || body.stopping) && Math.abs(v) > HARD;
    if (goal > v && v >= 0) body.speed = Math.min(goal, v + feel.accel * (1 - PULL * fast) * s);
    else if (goal < v && v <= 0) body.speed = Math.max(goal, v - feel.accel * s);
    else { // slower: hard when the stick points the other way, softly when it is let go or eased
      const by = feel.brake * (goal * v < 0 || body.stopping ? 1 : strength > 0 && gear > 0 ? 0.8 : ROLL) * s;
      body.speed = v > 0 ? Math.max(Math.max(goal, 0), v - by) : Math.min(Math.min(goal, 0), v + by);
    }

    const lock = strength > 0 ? Math.max(-1, Math.min(1, off / FULL_LOCK)) : 0;
    wheel += Math.max(-HANDS * s, Math.min(HANDS * s, lock - wheel));
    const way = Math.abs(body.speed) * s, radius = feel.tight + (feel.wide - feel.tight) * Math.min(1, Math.abs(body.speed) / feel.top);
    const turn = strength > 0 ? Math.sign(wheel) * Math.min(Math.abs(wheel) * way / radius, Math.abs(off)) : 0;
    const steps = Math.max(1, Math.ceil((way + Math.hypot(vx, vy) * s) / (body.vehicle.width / 4)));
    const { x, y } = body;
    let stopped = false;
    for (let k = 0; k < steps; k++) {
      face(body.angle + (turn + spin * s) / steps);
      const v0 = body.speed, d = v0 * s / steps;
      body.x += body.hx * d + vx * s / steps; body.y += body.hy * d + vy * s / steps;
      if (!push()) continue;
      const lost = Math.min(0, vx * nx + vy * ny); // of the push, what goes into what it touches
      vx -= lost * nx; vy -= lost * ny;
      if (fresh && give(fresh, v0) && !wall) break; // it moves out of the way of the one that struck it
      if (wall && soft) { nx = wx; ny = wy; } // what stays is what counts
      stopped = true;
      const into = Math.max(0, -(body.hx * nx + body.hy * ny) * Math.sign(body.speed)); // the part of its way that goes into the wall
      if (wall && touchMs <= 0) { // a blow: that part is gone; not against one that moves, which only holds it to what it gets on
        const blow = Math.abs(body.speed) * into;
        if (blow > BLOW && (soft || !hit.car) && !crashes.count) body.hit = Math.max(body.hit, blow);
        body.speed *= 1 - into * into;
      }
      touchMs = TOUCH_MS;
    }
    const got = Math.hypot(body.x - x, body.y - y) / s;
    if (stopped) {
      const cap = got < STUCK ? got : got + SLIP;
      body.speed = Math.sign(body.speed) * Math.min(Math.abs(body.speed), soft && !wall ? Math.max(cap, Math.abs(v) - EASE * s) : cap); // behind one that moves it never stops dead
    }
    const slid = Math.hypot(vx, vy), left = slid > DRAG * s ? 1 - DRAG * s / slid : 0;
    vx *= left; vy *= left;
    spin = Math.sign(spin) * Math.max(0, Math.abs(spin) - SPIN_DRAG * s);
    let k = 0; while (k < crashes.count && weigh(crashes[k].car) !== Infinity) k++;
    if (k < crashes.count) { const c = crashes[k], front = (c.x - body.x) * body.hx + (c.y - body.y) * body.hy; if (Math.abs(body.speed) < c.blow * REBOUND) { dazeMs = DAZE_MS; body.speed = -Math.sign(front) * Math.min(c.blow, 200) * REBOUND * Math.abs(body.hx * nx + body.hy * ny); } }
    // Stopped by it, or its tail against it, with somewhere else to go: the other gear.
    stuckMs = stopped && strength > 0 && (got < STUCK || gear < 0) && Math.abs(off) > FULL_LOCK ? stuckMs + dt : 0;
    if (stuckMs > STUCK_MS) { gear = -gear; gearMs = GEAR_MS; stuckMs = 0; side = Math.sign(off); }
  }
  return body;
}
