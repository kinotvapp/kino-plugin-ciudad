// The arithmetic of a crash: what one vehicle's blow does to another, by their weights and where it lands. Pure; angles clockwise, y down, as in driving.mjs.

export const MASS = { moto: 0.35, car: 1, heavy: 4 };
export const GIVE = 0.25; // how much they spring apart, of the blow
const SPIN = 5; // rad/s at the most

/** What nothing moves: the ones that keep to a line of their own. */
export const massOf = (car) => (car.line ? Infinity : MASS[car.vehicle.kind]);

/** The push `car` gets, into out: { vx, vy, spin }. c: { x, y, nx, ny, blow }, (nx, ny) the unit normal from `car` to whoever struck it; by: the striker's mass. */
export function impulse(car, c, by, out) {
  const m = massOf(car);
  out.vx = out.vy = out.spin = 0;
  if (m === Infinity) return out;
  const k = (car.vehicle.length ** 2 + car.vehicle.width ** 2) / 12, arm = -((c.x - car.x) * c.ny - (c.y - car.y) * c.nx);
  const e = m / (1 + arm * arm / k), v = (1 + GIVE) * c.blow / (1 + e / by) * e / m; // 1 / (1 + e / by): by / (by + e), that a striker of Infinity does not break
  out.vx = -c.nx * v; out.vy = -c.ny * v; out.spin = Math.max(-SPIN, Math.min(SPIN, arm * v / k));
  return out;
}

/** Did a drive into b rather than b into a? (nx, ny): from b to a. */
export const ranInto = (a, b, nx, ny) => -(a.hx * nx + a.hy * ny) * a.speed >= (b.hx * nx + b.hy * ny) * b.speed;
