// The way back to its lane for a car that is off it (traffic.detach), for whoever moves it with a body of driving.mjs: patrol.mjs and shove.mjs. Pure.
// Times in ms, distances in units.
const GLIDE = 40, SWING = 1.5; // u/s and rad/s: how a car that cannot steer onto a lane eases onto it

/** The car is where its body is. */
export function carry(car, body) {
  car.x = car.tx = body.x; car.y = car.ty = body.y; car.hx = body.hx; car.hy = body.hy; car.angle = body.angle < 0 ? body.angle + 2 * Math.PI : body.angle; car.speed = Math.abs(body.speed);
}

/** traffic: traffic.mjs; blocked(body): is somebody or something just ahead of it? */
export function createLaneBack({ traffic, blocked, tile = 32 }) {
  const beside = { x: 0, y: 0, hx: 0, hy: 0 };

  // Sideways and round onto the lane, little by little: never a jump.
  function glide(car, body, dt) {
    const by = GLIDE * dt / 1000, most = SWING * dt / 1000;
    let turn = Math.atan2(beside.hx, -beside.hy) - body.angle;
    turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    body.angle += Math.max(-most, Math.min(most, turn)); body.hx = Math.sin(body.angle); body.hy = -Math.cos(body.angle);
    body.x += Math.max(-by, Math.min(by, beside.x - body.x)); body.y += Math.max(-by, Math.min(by, beside.y - body.y));
    body.speed = 0;
    // and on along it, out of a crossing where nobody may join, if nothing is there
    if (!blocked(body)) { body.x += beside.hx * by; body.y += beside.hy * by; }
    carry(car, body);
  }

  return {
    /** One more frame, ms after it set out: true once it is on its lane. attach(): tries to put it there; until then steer(x, y, strength) moves it, so
     *  hard towards a point on ahead, after `wait` ms it is eased over instead, and after twice that it is only let roll. */
    step(car, body, dt, ms, { wait, attach, strength, steer }) {
      if (attach()) return true;
      if (ms > wait && traffic.lane(car, beside)) { glide(car, body, dt); return false; }
      const hx = Math.abs(car.hx) > Math.abs(car.hy) ? Math.sign(car.hx) : 0, hy = hx ? 0 : Math.sign(car.hy) || 1;
      // the middle of the lane, on the grid: its own cell's, a few on
      steer(hx ? car.x + hx * 2 * tile : (Math.floor(car.x / tile) + 0.5) * tile, hy ? car.y + hy * 2 * tile : (Math.floor(car.y / tile) + 0.5) * tile, ms > 2 * wait ? 0 : strength);
      return false;
    },
  };
}
