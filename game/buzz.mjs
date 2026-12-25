// What he feels: the phone's vibration (kino.haptics; in a browser, browser.mjs's). Pure: haptics, storage and clock are given.
import { PACE } from "./driving.mjs";

const KEY = "ciudad.buzz";
const WITHIN = 120, MOST = 8; // ms in which only a stronger one is given; calls in any second (Kino takes 10)
export const NEAR_GAP = 20, NEAR_SPEED = 80 * PACE; // u between a passing car's body and him; u/s
const SAME_MS = 3000, BETWEEN_MS = 700, HIS_HALF = 4, OUT_OF_REACH = 40;
const clamp = (v) => Math.max(0, Math.min(1, v));
const FEELS = {
  punch: () => [20, 0.4], block: () => [15, 0.35], hurt: () => [45, 0.9], down: () => [[80, 60, 80], 1],
  crash: (f) => [Math.round(35 + 225 * f), 0.3 + 0.7 * f],
  pass: (f) => [Math.round(20 + 40 * f), 0.25 + 0.25 * f],
};

export function createBuzz({ haptics, storage, now }) {
  let on = true, chosen = false, can = false, last = -Infinity, weight = 0, next = 0, clock = 0, frame = 0, quiet = 0;
  const calls = new Array(MOST).fill(-Infinity), seen = new WeakMap(), noop = () => {};
  try { can = !!haptics?.available?.device; } catch { /* an old Kino */ }
  // Not waited for: the start does not hang on it.
  try { storage.get(KEY).then((v) => { if (!chosen) on = v !== "0"; }, noop); } catch { /* nothing kept */ }

  function feel(name, force = 1) {
    if (!on || !can) return;
    const [pattern, strength] = FEELS[name](clamp(force));
    const w = strength * (Array.isArray(pattern) ? pattern[0] + pattern[2] : pattern), t = now();
    if (t - last < WITHIN && w <= weight || t - calls[next] < 1000) return;
    last = t; weight = w; calls[next] = t; next = (next + 1) % MOST;
    try { haptics.vibrate(pattern, { strength })?.then?.(undefined, noop); } catch { /* one that is not felt */ }
  }

  // A car is felt once, as its middle goes by him: its distance stops shrinking.
  function near(dt, x, y, cars) {
    clock += dt; frame++;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car.placed) continue;
      const dx = x - car.x, dy = y - car.y, d2 = dx * dx + dy * dy, reach = (car.vehicle.length + car.vehicle.width) / 2 + OUT_OF_REACH;
      if (d2 > reach * reach) continue;
      let s = seen.get(car);
      if (!s) seen.set(car, s = { frame: -1, d2: 0, closing: false, mute: 0 });
      const known = s.frame === frame - 1, was = s.d2;
      s.frame = frame; s.d2 = d2;
      if (!known) s.closing = false;
      const along = Math.max(0, Math.abs(dx * car.hx + dy * car.hy) - car.vehicle.length / 2), side = Math.max(0, Math.abs(dy * car.hx - dx * car.hy) - car.vehicle.width / 2);
      const gap = Math.sqrt(along * along + side * side) - HIS_HALF;
      if (gap <= 0) { s.mute = clock + SAME_MS; s.closing = false; continue; } // it has hit him: that is felt as a crash
      if (!known || d2 === was) continue;
      const passing = s.closing && d2 > was;
      s.closing = d2 < was;
      if (!passing || gap >= NEAR_GAP || car.speed <= NEAR_SPEED || clock < s.mute || clock < quiet) continue;
      s.mute = clock + SAME_MS; quiet = clock + BETWEEN_MS;
      const f = 0.6 * clamp((car.speed - NEAR_SPEED) / (90 * PACE)) + 0.4 * clamp(1 - gap / NEAR_GAP), kind = car.vehicle.kind;
      feel("pass", kind === "heavy" ? f + 0.35 : kind === "moto" ? f * 0.6 : f);
    }
  }

  return {
    feel, near,
    get can() { return can; },
    get on() { return on; },
    set(value) {
      on = !!value; chosen = true;
      try { storage.set(KEY, on ? "1" : "0")?.then?.(undefined, noop); } catch { /* not kept */ }
    },
  };
}
