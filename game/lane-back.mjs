// The way back to its lane for a car that is off it (traffic.detach), for whoever moves it with a body of driving.mjs: patrol.mjs and shove.mjs. Pure.
// Times in ms, distances in units.
import { carDeep } from "./hit.mjs";

const GLIDE = 40, SWING = 1.5; // u/s and rad/s: how a car that cannot steer onto a lane eases onto it

/** The car is where its body is. */
export function carry(car, body) {
  car.x = car.tx = body.x; car.y = car.ty = body.y; car.hx = body.hx; car.hy = body.hy; car.angle = body.angle < 0 ? body.angle + 2 * Math.PI : body.angle; car.speed = Math.abs(body.speed);
}

/** Is any of its corners, or the middle of a side, in the water? */
export function soaked({ x, y, hx, hy, vehicle: v }, wet) {
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j += 2) {
    const a = i * v.length / 2, b = j * v.width / 2;
    if (wet(x + hx * a - hy * b, y + hy * a + hx * b)) return true;
  }
  return false;
}

/** traffic: traffic.mjs; blocked(body): is somebody or something just ahead of it? cars: the lists of vehicles, grids (solidGrid) and wet(x, y): what it
 *  is never eased into. */
export function createLaneBack({ traffic, blocked, tile = 32, cars = [], grids = [], wet = () => false }) {
  const beside = { x: 0, y: 0, hx: 0, hy: 0 };
  const at = { x: 0, y: 0, hx: 0, hy: 0, vehicle: null }, rect = { x: 0, y: 0, hx: 1, hy: 0, vehicle: { length: 0, width: 0 } };

  // Would it be deeper into that at `at` than it is now? Out of one it is in already it may go.
  const deeper = (body, o) => { const d = carDeep(at, o); return d > 0 && d > carDeep(body, o) + 1e-3; };
  function into(body, x, y, w, h) {
    rect.x = x + w / 2; rect.y = y + h / 2; rect.vehicle.length = w; rect.vehicle.width = h;
    return deeper(body, rect);
  }
  // Is there a vehicle at `at` that the body would go into?
  function taken(car, body) {
    const { length, width } = at.vehicle;
    for (let k = 0; k < cars.length; k++) for (let i = 0; i < cars[k].length; i++) {
      const o = cars[k][i];
      if (o === car || o === body || !o.placed) continue;
      const reach = (length + width + o.vehicle.length + o.vehicle.width) / 2;
      if (Math.abs(o.x - at.x) < reach && Math.abs(o.y - at.y) < reach && deeper(body, o)) return true;
    }
    return false;
  }
  // Does anything stand between the body and `at`: a vehicle, something solid (outside the grid is, as for driving.mjs), the water?
  function bars(car, body) {
    if (taken(car, body)) return true;
    const { length, width } = at.vehicle, r = Math.hypot(length, width) / 2;
    for (let k = 0; k < grids.length; k++) {
      const g = grids[k], s = g.size;
      for (let q = Math.floor((at.y - r) / s); q <= Math.floor((at.y + r) / s); q++) for (let c = Math.floor((at.x - r) / s); c <= Math.floor((at.x + r) / s); c++) {
        if (c < 0 || q < 0 || c >= g.cols || q >= g.rows || g.cells[q * g.cols + c]) { if (into(body, c * s, q * s, s, s)) return true; continue; }
        const list = g.buckets?.[q * g.cols + c];
        if (list) for (let i = 0; i < list.length; i++) if (into(body, list[i].x, list[i].y, list[i].w, list[i].h)) return true;
      }
    }
    return soaked(at, wet) && !soaked(body, wet);
  }
  function aim(body, x, y, angle) { at.x = x; at.y = y; at.hx = Math.sin(angle); at.hy = -Math.cos(angle); at.vehicle = body.vehicle; }
  // The body goes there, or not at all, and then it says so. through: whatever stands between.
  function ease(car, body, x, y, angle, through) {
    aim(body, x, y, angle);
    if (!through && bars(car, body)) return false;
    body.x = x; body.y = y; body.angle = angle; body.hx = at.hx; body.hy = at.hy;
    return true;
  }

  // Sideways and round onto the lane, little by little: never a jump.
  function glide(car, body, dt, patience) {
    const by = GLIDE * dt / 1000, most = SWING * dt / 1000;
    aim(body, beside.x, beside.y, Math.atan2(beside.hx, -beside.hy));
    const through = body.barred >= patience && !taken(car, body); // never onto one that stands there: the two would wait for each other
    let turn = Math.atan2(beside.hx, -beside.hy) - body.angle;
    turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    let held = !ease(car, body, body.x + Math.max(-by, Math.min(by, beside.x - body.x)), body.y + Math.max(-by, Math.min(by, beside.y - body.y)), body.angle + Math.max(-most, Math.min(most, turn)), through);
    body.speed = 0;
    // and on along it, out of a crossing where nobody may join, if nothing is there
    if (!blocked(body) && !ease(car, body, body.x + beside.hx * by, body.y + beside.hy * by, body.angle, through)) held = true;
    if (held) body.barred = (body.barred || 0) + dt; // how long it has been kept from easing, on this way back
    carry(car, body);
  }

  return {
    /** One more frame, ms after it set out: true once it is on its lane. attach(): tries to put it there; until then steer(x, y, strength) moves it, so
     *  hard towards a point on ahead, after `wait` ms it is eased over instead, and after twice that it is only let roll.
     *  patience: once it has been barred so long (body.barred, for the caller to set back), it is eased through what bars it, if its place on the lane is free. */
    step(car, body, dt, ms, { wait, attach, strength, steer, patience = Infinity }) {
      if (attach()) return true;
      if (ms > wait && traffic.lane(car, beside)) { glide(car, body, dt, patience); return false; }
      const hx = Math.abs(car.hx) > Math.abs(car.hy) ? Math.sign(car.hx) : 0, hy = hx ? 0 : Math.sign(car.hy) || 1;
      // the middle of the lane, on the grid: its own cell's, a few on
      steer(hx ? car.x + hx * 2 * tile : (Math.floor(car.x / tile) + 0.5) * tile, hy ? car.y + hy * 2 * tile : (Math.floor(car.y / tile) + 0.5) * tile, ms > 2 * wait ? 0 : strength);
      return false;
    },
  };
}
