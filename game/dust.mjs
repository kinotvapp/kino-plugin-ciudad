// The dust that wheels throw up as a vehicle pulls away (pure): puffs from the back wheels while it gets off a standstill, which
// spread, drift back and thin out. A fixed pool: nothing is made per frame.
const REST = 3, GOING = 42; // u/s: under the one it stands; up to the other it is pulling away
const EVERY_MS = 70, LIFE_MS = 1100, MOST = 7; // between two pairs of puffs; how long each lasts; pairs a start
const KICK = 1.6; // how much more Kino's own car throws up

/** max: puffs at once. list: { on, x, y, k (size, of the sprite's), t (0 new to 1 gone) }. */
export function createDust({ max = 36 } = {}) {
  const list = Array.from({ length: max }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, size: 1, k: 0, t: 0, age: 0 }));
  const cars = new WeakMap(); // vehicle -> { rested, left, wait }
  let next = 0, turn = 0;
  function puff(x, y, vx, vy, size) {
    const p = list[next]; next = (next + 1) % max;
    p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.size = size; p.age = p.t = 0; p.k = 0;
  }
  return {
    list,
    /** Every frame, for each vehicle in view: speed in u/s, back or forth. own: Kino drives it. */
    wheels(car, dt, own = false) {
      const v = Math.abs(car.speed), { hx, hy } = car, { length, width, kind } = car.vehicle;
      let s = cars.get(car);
      if (!s) cars.set(car, s = { rested: v < REST, left: 0, wait: 0 });
      if (v < REST) { s.rested = true; s.left = 0; return; }
      if (s.rested) { s.rested = false; s.left = kind === "heavy" ? MOST + 2 : MOST; s.wait = 0; }
      if (s.left <= 0 || v > GOING * (own ? KICK : 1)) return;
      if ((s.wait -= dt) > 0) return;
      s.wait = EVERY_MS; s.left--;
      const back = -Math.sign(car.speed), at = back * length * 0.46, size = (kind === "moto" ? 0.6 : kind === "heavy" ? 1.3 : 1) * (own ? KICK : 1);
      for (const side of kind === "moto" ? [0] : [-1, 1]) {
        const w = side * width * 0.36, wild = ((turn = (turn + 5) % 13) - 6) / 6; // -1 to 1, never twice the same in a row
        puff(car.x + hx * at - hy * w, car.y + hy * at + hx * w, hx * back * (30 + 10 * wild) - hy * (side * 9 + 6 * wild), hy * back * (30 + 10 * wild) + hx * (side * 9 + 6 * wild), size * (1 + 0.2 * wild));
      }
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        const p = list[i];
        if (!p.on) continue;
        if ((p.age += dt) >= LIFE_MS) { p.on = false; continue; }
        p.t = p.age / LIFE_MS;
        const slow = Math.exp(-dt / 500);
        p.vx *= slow; p.vy *= slow;
        p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000;
        p.k = p.size * (0.45 + 0.9 * Math.sqrt(p.t));
      }
    },
  };
}
