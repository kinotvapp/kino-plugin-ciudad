// How the engine of what Kino drives sounds (pure): sfx.mjs plays it with oscillators, so it takes nothing of the budget for sounds in memory.

// low, high: Hz standing and at full revs; gears: at each change the revs drop.
const MOTOR = { car: { low: 62, high: 150, gears: 3 }, moto: { low: 95, high: 290, gears: 4 }, heavy: { low: 44, high: 98, gears: 3 } };
const DROP = 0.35; // of full revs, just after a change of gear

/** Into out: { hz, cut (Hz: what is above is muffled), gain }, for a vehicle of that kind at `speed` of at most `top` u/s. */
export function engineOf(kind, speed, top, out) {
  const { low, high, gears } = MOTOR[kind], v = Math.min(1, Math.abs(speed) / top) * gears, gear = Math.min(gears - 1, Math.floor(v));
  const revs = gear ? DROP + (1 - DROP) * (v - gear) : v;
  out.hz = low + (high - low) * revs; out.cut = 500 + 1100 * revs; out.gain = 0.05 + 0.06 * revs;
  return out;
}
