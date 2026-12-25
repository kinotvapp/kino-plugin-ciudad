// What Kino runs into is pushed (no DOM, no GL): a car of the traffic leaves its lane, one that stands leaves its place, and a body of driving.mjs
// moves it until it is at rest. Then the car goes back to its lane (lane-back.mjs) and the standing one stays where it is (standing.mjs). It hurts
// nobody: its speed is 0 to everybody, and who is under it is moved aside. Times in ms, distances in units.
import { createDriving } from "./driving.mjs";
import { carOverlaps } from "./hit.mjs";
import { impulse, massOf } from "./impact.mjs";
import { carry, createLaneBack, soaked } from "./lane-back.mjs";
import { fades } from "./standing.mjs";

const MOST = 6; // pushed at once: an empty one may be held for long
const REST_MS = 700, LOST_MS = 20000; // at rest so long, a car sets out for its lane; not on it so long after it stopped, it is off the street
const WAIT_MS = 2500, STRENGTH = 0.35; // lane-back.mjs: after so long it is eased over; how hard it steers
const PATIENCE_MS = 3000; // barred so long by a wall's corner or a car beside it, it is eased through: or it would end dissolving
const FAST = 400, SLACK = 4; // u/s and u: no more than this a frame moves it as it slides, or one deep in something would be seen to jump
const CREEP = 72, ROUND = 3; // u/s and rad/s: not sliding, it gets out of what it is in little by little
const BY = 6; // u: how far from its side somebody is moved

/** traffic, standing, citizens: theirs; grids: solid for them, as for his car; others: the lists of vehicles they may run into. Of carhits.mjs:
 *  holds(car): has it stopped it, or is its driver out? empty(car): is nobody at the wheel to drive it off? coming(car): is somebody on their way
 *  back to it? wet(x, y): water is a wall to them. */
export function createShove({ traffic, standing, citizens, grids, others = [], holds = () => false, empty = () => false, coming = () => false, wet = () => false, tile = 32 }) {
  // lane: a car of the traffic; rest: since it came to rest; idle: at rest with nobody in it; lost: of that, with nobody coming either; fading: it dissolves
  const held = Array.from({ length: MOST }, () => ({ car: null, uid: 0, lane: false, rest: 0, idle: 0, lost: 0, fading: false, body: createDriving({ grids, cars: others }) }));
  const promised = []; // told a weight this frame: there is room for them
  const push = { vx: 0, vy: 0, spin: 0 }, spot = { x: 0, y: 0, w: 2, h: 2 }, ahead = { x: 0, y: 0, w: 0, h: 0 };
  let at = null, atDt = 0, him = null; // whoever lane-back.mjs is moving now, and Kino if he is on foot

  const mine = (car) => { for (let i = 0; i < MOST; i++) if (held[i].car === car && held[i].uid === car.uid) return held[i]; return null; };
  function count() { let n = 0; for (let i = 0; i < MOST; i++) if (held[i].car) n++; return n; }

  function weigh(car) {
    if (car.fade) return Infinity;
    if (mine(car)) return massOf(car);
    if (car.line || car.reserved || !car.placed || car.loose || (!traffic.cars.includes(car) && !standing.list.includes(car))) return Infinity;
    if (!promised.includes(car)) {
      if (count() + promised.length >= MOST) return Infinity;
      promised.push(car);
    }
    return massOf(car);
  }

  function free(r) { r.car = null; r.fading = false; r.body.leave(); }

  // It is where its body is. A standing one keeps only its place and heading.
  function place(r) {
    const { car, body } = r;
    if (r.lane) { carry(car, body); car.speed = 0; return; }
    car.x = body.x; car.y = body.y; car.hx = body.hx; car.hy = body.hy; car.angle = body.angle;
  }
  function move(r, dt, dx, dy, strength) {
    const { car, body } = r, x = body.x, y = body.y, angle = body.angle, slid = body.sliding;
    car.placed = false; // or it would run into itself
    body.update(dt, dx, dy, strength);
    car.placed = true;
    const moved = Math.hypot(body.x - x, body.y - y), most = slid ? FAST * dt / 1000 + SLACK : CREEP * dt / 1000;
    if (moved > most) { body.x = x + (body.x - x) * most / moved; body.y = y + (body.y - y) * most / moved; }
    const turn = Math.atan2(Math.sin(body.angle - angle), Math.cos(body.angle - angle)), round = ROUND * dt / 1000;
    if (!slid && Math.abs(turn) > round) { body.angle = angle + Math.sign(turn) * round; body.hx = Math.sin(body.angle); body.hy = -Math.cos(body.angle); }
    if (soaked(body, wet)) body.enter(car.vehicle, x, y, angle, car.uid); // back where it was, and still
    place(r);
  }

  // Who is under it goes out by the nearest side, else by the other one, else off an end.
  function aside(car) {
    const { hx, hy, x, y } = car, w = car.vehicle.width / 2 + BY, l = car.vehicle.length / 2 + BY;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      spot.x = p.x - 1; spot.y = p.y - 1;
      if (!carOverlaps(car, spot)) continue;
      const a = (p.x - x) * hx + (p.y - y) * hy, b = (p.y - y) * hx - (p.x - x) * hy, side = b < 0 ? -1 : 1, end = a < 0 ? -1 : 1;
      const out = w - Math.abs(b), over = w + Math.abs(b), along = l - Math.abs(a);
      if (!citizens.shove(p, -hy * side * out, hx * side * out) && !citizens.shove(p, hy * side * over, -hx * side * over)) citizens.shove(p, hx * end * along, hy * end * along);
    }
  }

  // Who is in a cell the one just dropped has shut goes to the nearest open one, the pavement rather than the road.
  function unstick(car) {
    const reach = car.vehicle.length / 2 + tile;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (citizens.standable(p.x, p.y, true) || Math.abs(p.x - car.x) > reach || Math.abs(p.y - car.y) > reach) continue;
      const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile);
      let best = Infinity, bx = p.x, by = p.y;
      for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
        const x = Math.max((c + k) * tile + 1, Math.min((c + k + 1) * tile - 1, p.x)), y = Math.max((r + j) * tile + 1, Math.min((r + j + 1) * tile - 1, p.y));
        spot.x = x - 1; spot.y = y - 1;
        if (!citizens.standable(x, y, true) || carOverlaps(car, spot)) continue;
        const d = Math.hypot(x - p.x, y - p.y) + (citizens.standable(x, y, false) ? 0 : tile);
        if (d < best) { best = d; bx = x; by = y; }
      }
      citizens.shove(p, bx - p.x, by - p.y);
    }
  }

  // Is somebody or something just ahead of the one that steers?
  function blocked(body) {
    const { hx, hy, vehicle: v } = body;
    ahead.w = ahead.h = v.width - 4;
    for (let s = v.length / 2 + ahead.w / 2 + 1; s <= v.length / 2 + ahead.w / 2 + 17; s += 8) {
      const x = body.x + hx * s, y = body.y + hy * s;
      if (wet(x, y)) return true;
      ahead.x = x - ahead.w / 2; ahead.y = y - ahead.h / 2;
      if (him && Math.abs(him.x - x) < ahead.w / 2 + 4 && Math.abs(him.y - y) < ahead.h / 2 + 4) return true;
      for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.abs(p.x - x) < ahead.w / 2 && Math.abs(p.y - y) < ahead.h / 2) return true; }
      for (let k = 0; k < others.length; k++) for (let i = 0; i < others[k].length; i++) { const c = others[k][i]; if (c !== at.car && c.placed && carOverlaps(c, ahead)) return true; }
    }
    return false;
  }

  const laneBack = createLaneBack({ traffic, blocked, tile, cars: others, grids, wet });
  const way = {
    wait: WAIT_MS, strength: STRENGTH, patience: PATIENCE_MS,
    attach: () => traffic.attach(at.car),
    steer(x, y, strength) {
      const { body } = at, dx = x - body.x, dy = y - body.y, d = Math.hypot(dx, dy) || 1;
      body.stopping = blocked(body);
      move(at, atDt, dx / d, dy / d, body.stopping && Math.abs(body.speed) < 5 ? 0 : strength);
    },
  };

  const inView = (q, v) => q.x > v.x - 64 && q.x < v.x + v.w + 64 && q.y > v.y - 64 && q.y < v.y + v.h + 64;
  function remove(r) { r.car.fade = 0; traffic.remove(r.car); free(r); }
  // It cannot stay: away with it, out of view at once, else dissolving.
  function lose(r, view) { if (!inView(r.car, view)) remove(r); else r.fading = true; }

  function step(r, dt, view) {
    const { car, body } = r;
    // taken, removed or made another one meanwhile: it is not this one's any more
    if (car.uid !== r.uid || !car.placed || (r.lane ? !car.loose : !standing.list.includes(car))) return free(r);
    if (r.fading) { if (fades(car, dt)) remove(r); return; }
    if (car.fade) { if (!r.lane) standing.drop(car); return free(r); } // somebody else is dissolving it
    if (body.sliding) { r.rest = r.idle = r.lost = 0; move(r, dt, 0, 0, 0); return aside(car); }
    if (!r.lane) { aside(car); standing.drop(car); unstick(car); return free(r); }
    // Nobody in it: it stays as the push left it. Where that is on a lane it is the traffic's again, halted.
    if (empty(car)) {
      r.rest = 0; r.idle += dt;
      r.lost = coming(car) ? 0 : r.lost + dt;
      if (r.idle >= REST_MS && traffic.attach(car, true)) return free(r);
      if (r.lost >= LOST_MS) lose(r, view);
      return aside(car);
    }
    r.idle = r.lost = 0;
    r.rest += dt;
    if (r.rest < REST_MS) move(r, dt, 0, 0, 0);
    else if (r.rest >= LOST_MS) return lose(r, view);
    else {
      at = r; atDt = dt;
      if (laneBack.step(car, body, dt, r.rest - REST_MS, way)) {
        if (holds(car)) traffic.halt(car); // its driver was called out
        return free(r);
      }
    }
    aside(car);
  }

  return {
    weigh,
    has: (car) => !!mine(car),
    /** Is it one of these, and no longer sliding? Then its driver can get into it. */
    still(car) { const r = mine(car); return !!r && !r.body.sliding; },
    /** car takes the blow of c ({ x, y, nx, ny, blow }, as driving.mjs tells it) from one of the mass `by`. Does it move? */
    hit(car, c, by) {
      if (weigh(car) === Infinity) return false;
      let r = mine(car);
      if (!r) {
        r = held.find((q) => !q.car);
        if (!r) return false; // only for one that was never weighed
        const k = promised.indexOf(car);
        if (k >= 0) promised.splice(k, 1);
        r.car = car; r.uid = car.uid; r.lane = traffic.cars.includes(car);
        r.body.enter(car.vehicle, car.x, car.y, car.angle, car.uid);
        if (r.lane) { traffic.detach(car); car.speed = 0; } else standing.lift(car);
      }
      impulse(car, c, by, push);
      r.body.shove(push.vx, push.vy, push.spin);
      r.rest = r.idle = r.lost = r.body.barred = 0;
      return true;
    },
    /** Once a frame, after traffic.update. kino: { x, y, alive (on foot) }; view: what the camera shows, { x, y, w, h }. */
    update(dt, kino, view) {
      promised.length = 0;
      him = kino.alive ? kino : null;
      for (let i = 0; i < MOST; i++) if (held[i].car) step(held[i], dt, view);
    },
  };
}
