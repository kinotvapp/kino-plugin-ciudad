// Which sounds start this frame, from the play state: car pass-bys, horns, hard brakes, Kino's footsteps, and the city
// ambience level. Pure (no Web Audio): update() fills preallocated event records and allocates nothing per frame.
// Cars are traffic.cars entries ({ x, y, hx, hy, speed, wait, blockedByKino, kinoMs, placed, vehicle.kind }), indexed by
// their slot.

// PASS_LOOK: a moto at its top cruise (187 u/s) covers ~9 tiles in PASS_LEAD, so the approach is checked out to 10 tiles
const PASS_NEAR = 3, PASS_LOOK = 10, PASS_REARM = 11, PASS_LEAD = 1.5, PASS_MIN_SPEED = 30, PAN_SPAN = 3; // tiles; s (clip peak); u/s; tiles
const HORN_GAP_MS = 2000, HORN_WAIT_MS = 8000, HORN_NEAR = 8, TOUCH_REARM_MS = 3000, KINO_HORN_MS = 700, KINO_REPEAT_MS = 3000;
const BRAKE_HARD = 350, BRAKE_CALM = 100, BRAKE_MIN_SPEED = 60, BRAKE_NEAR = 4, BRAKE_GAP_MS = 3000; // u/s^2, u/s, tiles
const AMB_NEAR = 8, AMB_FULL = 5, AMB_MIN = 0.18, AMB_MAX = 0.45; // tiles; cars for full level; level with no car near, and with them all: under his steps and the voices (owner)
const PASS = { heavy: "passby-bus", moto: "passby-car", car: "passby-car" }, HIGHER = 1.45; // the bike is the car, played higher
// His footsteps by what is under his feet (ground.mjs footingOf): the two sounds and how loud he walks; running, RUN_SOFT of
// that. STEP_RATE: a little higher or lower from one step to the next.
const STEPS = { road: [["step-1", "step-2"], 0.1], tile: [["step-tile-1", "step-tile-2"], 0.105], grass: [["step-grass-1", "step-grass-2"], 0.125], earth: [["step-earth-1", "step-earth-2"], 0.115] };
const RUN_SOFT = 0.76, STEP_RATE = [1, 0.95, 1.04, 0.98], PARK_S = 0.5; // s; the park is nearly all there in three of these
export const HORN = { heavy: "horn-bus", moto: "horn-moto", car: "horn-car" };
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createSoundEvents({ tile = 32, pool = 16 } = {}) {
  const events = Array.from({ length: pool }, () => ({ name: "", pan0: 0, pan1: 0, gain: 1, rate0: 1, rate1: 1 }));
  let cap = 0, armed, prevSpeed, wasPlaced, braking, waitHonked, touchHonked, touching, touchedAgo, kinoNext;
  let hornCool = 0, brakeCool = 0, prevStride = 0, stepN = 0;
  const grow = (n) => { // per-car state, sized once for the car count
    cap = n; armed = new Uint8Array(n).fill(1); prevSpeed = new Float32Array(n); wasPlaced = new Uint8Array(n);
    braking = new Uint8Array(n); waitHonked = new Uint8Array(n); touchHonked = new Uint8Array(n); touching = new Uint8Array(n); touchedAgo = new Float32Array(n).fill(Infinity);
    kinoNext = new Float32Array(n).fill(KINO_HORN_MS);
  };
  grow(64);
  const api = { events, count: 0, level: AMB_MIN, park: 0 };
  let quiet = false;
  const emit = (name, pan0, pan1, gain, rate0, rate1) => {
    if (quiet || api.count >= pool) return;
    const e = events[api.count++];
    e.name = name; e.pan0 = pan0; e.pan1 = pan1; e.gain = gain; e.rate0 = rate0; e.rate1 = rate1;
  };
  /** Marks car slot i as touching Kino without hurting him this frame (call before update). */
  api.touch = (i) => { if (i < cap) touching[i] = 1; };
  /** dt ms; kx, ky: Kino's centre; walk: walker state { moving, running, frame };
   *  ground: what is under his feet; park: how much of a park is round him, 0..1, eased into api.park. */
  api.update = (dt, muted, alive, kx, ky, cars, walk, ground = "road", park = 0) => {
    if (cars.length > cap) grow(cars.length);
    api.count = 0; quiet = muted || !alive;
    hornCool -= dt; brakeCool -= dt;
    const s = dt / 1000, span = PAN_SPAN * tile;
    let near = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], kind = c.vehicle.kind;
      const touched = touching[i] === 1; touching[i] = 0;
      if (!c.placed) { armed[i] = 1; wasPlaced[i] = 0; waitHonked[i] = 0; touchHonked[i] = 0; touchedAgo[i] = Infinity; kinoNext[i] = KINO_HORN_MS; continue; }
      const dx = c.x - kx, dy = c.y - ky, dist = Math.hypot(dx, dy), v = c.speed, vx = c.hx * v, vy = c.hy * v;
      if (dist <= AMB_NEAR * tile) near++;
      // pass-by: fire when the predicted closest approach is near and about PASS_LEAD s away (the clip peaks mid-way)
      if (dist > PASS_REARM * tile) armed[i] = 1;
      else if (armed[i] && v >= PASS_MIN_SPEED && dist <= PASS_LOOK * tile) {
        const tc = -(dx * vx + dy * vy) / (v * v);
        const mx = dx + vx * tc, miss = Math.hypot(mx, dy + vy * tc);
        const up = kind === "moto" ? HIGHER : 1, lead = PASS_LEAD / up; // played faster, the clip peaks sooner
        if (tc >= 0 && tc <= lead && miss <= PASS_NEAR * tile) {
          armed[i] = 0;
          emit(PASS[kind] || PASS.car, clamp(dx / span, -1, 1), clamp((dx + vx * 2 * lead) / span, -1, 1), 0.4 * (1 - 0.5 * miss / (PASS_NEAR * tile)), 1.05 * up, 0.95 * up);
        }
      }
      // horns: a car pushing against Kino (once per contact spell), or one stuck waiting nearby (once per wait)
      if (touched) touchedAgo[i] = 0;
      else if ((touchedAgo[i] += dt) > TOUCH_REARM_MS) touchHonked[i] = 0;
      if (touched && !touchHonked[i] && hornCool <= 0) {
        touchHonked[i] = 1; hornCool = HORN_GAP_MS;
        emit(HORN[kind] || HORN.car, clamp(dx / span, -1, 1), clamp(dx / span, -1, 1), 0.8, 1, 1);
      }
      // a car stopped by Kino honks after a moment, then again every few seconds while he stays in its way
      if (!c.blockedByKino) kinoNext[i] = KINO_HORN_MS;
      else if (c.kinoMs >= kinoNext[i] && hornCool <= 0) {
        kinoNext[i] = c.kinoMs + KINO_REPEAT_MS; hornCool = HORN_GAP_MS;
        emit(HORN[kind] || HORN.car, clamp(dx / span, -1, 1), clamp(dx / span, -1, 1), 0.8, 1, 1);
      }
      if (c.wait < HORN_WAIT_MS) waitHonked[i] = 0;
      else if (!waitHonked[i] && dist <= HORN_NEAR * tile && hornCool <= 0) {
        waitHonked[i] = 1; hornCool = HORN_GAP_MS;
        emit(HORN[kind] || HORN.car, clamp(dx / span, -1, 1), clamp(dx / span, -1, 1), 1 - 0.5 * dist / (HORN_NEAR * tile), 1, 1);
      }
      // hard brake: a full-brake drop (traffic brakes at most 400 u/s^2; a stop line asks 200) close to Kino
      if (wasPlaced[i] && s > 0) {
        const decel = (prevSpeed[i] - v) / s;
        if (decel < BRAKE_CALM) braking[i] = 0;
        else if (decel >= BRAKE_HARD && prevSpeed[i] >= BRAKE_MIN_SPEED && !braking[i] && dist <= BRAKE_NEAR * tile && brakeCool <= 0) {
          braking[i] = 1; brakeCool = BRAKE_GAP_MS;
          emit("brake", clamp(dx / span, -1, 1), clamp(dx / span, -1, 1), 0.5 - 0.25 * dist / (BRAKE_NEAR * tile), 1, 1);
        }
      }
      prevSpeed[i] = v; wasPlaced[i] = 1;
    }
    // footsteps: a foot lands on walk frames 1 and 5; running is faster and quieter. By half of the cycle, so a slow
    // frame that jumps over one still sounds.
    const stride = walk.moving ? Math.ceil(walk.frame / 4) : 0;
    if (stride && stride !== prevStride) {
      const [names, gain] = STEPS[ground], rate = (walk.running ? 1.2 : 1) * STEP_RATE[stepN % 4];
      emit(names[stepN++ % 2], 0, 0, walk.running ? gain * RUN_SOFT : gain, rate, rate);
    }
    prevStride = stride;
    // ambience follows how many cars are near, eased over about a second
    const target = AMB_MIN + (AMB_MAX - AMB_MIN) * Math.min(1, near / AMB_FULL);
    api.level += (target - api.level) * Math.min(1, s);
    api.park += (park - api.park) * Math.min(1, s / PARK_S);
    return api;
  };
  return api;
}
