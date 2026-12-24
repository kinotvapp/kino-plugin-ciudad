// Walker logic: joystick -> velocity, 8-way facing (row of sheet.png), run after holding one direction.
export const DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"];

// Screen y down: (0,1) -> 0 "s", (1,0) -> 2 "e", (0,-1) -> 4 "n".
import { BODY } from "./stance.mjs";

export const dirIndex = (dx, dy) => (Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8;

// Standing he breathes and his weight goes from one leg to the other, never twice the same: waves whose periods share no
// multiple. Into out: { chest: how full his chest is, 0 to 1 (main.js draws him that much taller), sway: how far aside his head
// is, of his height }. It begins softly.
const BREATH_MS = 2700, IN_AT = 900, FULL_AT = 1600, OUT_AT = 2100; // empty, in, full, out
const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
export function restOf(still, out) {
  const t = still / 1000;
  out.sway = Math.min(1, still / 900) * (0.006 * Math.sin(t * 1.05) + 0.003 * Math.sin(t * 0.43 + 1));
  const at = still % BREATH_MS;
  out.chest = smooth((at - IN_AT) / (FULL_AT - IN_AT)) - smooth((at - OUT_AT) / (BREATH_MS - OUT_AT));
  return out;
}

// His cell of kino.png (tools/cut_kino.py) for direction dir, column (standing, steps 1-8, the fight's, or KNEE) and whether
// he runs. Rows 0-4: s, se, e, ne, n; the three of the west are those of the east mirrored. From row RUN_ROW on, the run cells,
// eight a view one after the other; only a step has one. After them, the knee up of his kick, one a view: column KNEE. Into out: { col, row, mirror }.
export const KNEE = 16;
const RUN_ROW = 5, COLS = 16, RUN_CELLS = 40;
export function kinoCell(dir, column, running, out) {
  const view = dir > 4 ? 8 - dir : dir;
  out.mirror = dir > 4;
  const step = running && column >= 1 && column <= 8;
  if (step || column === KNEE) {
    const n = step ? view * 8 + column - 1 : RUN_CELLS + view;
    out.col = n % COLS; out.row = RUN_ROW + Math.floor(n / COLS);
  } else { out.col = column; out.row = view; }
  return out;
}

// Between walking and running the speed changes over this, not at once.
export const RAMP_MS = 220;

export function createWalker({ walkSpeed = 80, runSpeed = 160, runAfterMs = 2000, minStrength = 0.5 } = {}) {
  // running: he is told to run; strides: he is past the middle of the change, and shows it. still: ms since he stopped.
  const state = { vx: 0, vy: 0, dir: 0, moving: false, running: false, strides: false, frame: 0, still: 0 };
  let heldMs = 0, clock = 0, sector = -1, pace = 0;
  return {
    // chased: a strong push runs at once, whatever the turns (main.js, while the police or his foe go after him).
    update(dx, dy, strength, dtMs, chased = false) {
      if (strength <= 0 || (dx === 0 && dy === 0)) {
        state.vx = state.vy = 0; state.moving = state.running = state.strides = false; state.frame = 0; state.still += dtMs;
        heldMs = 0; clock = 0; sector = -1; pace = 0;
        return state;
      }
      const d = dirIndex(dx, dy), len = Math.hypot(dx, dy);
      if (d !== sector) { sector = d; heldMs = 0; }
      // Only a strong push (> minStrength) counts toward running; a weak one walks and resets the hold.
      if (strength > minStrength) heldMs += dtMs; else heldMs = 0;
      state.dir = d; state.moving = true; state.still = 0; state.running = heldMs >= runAfterMs || (chased && strength > minStrength);
      // He sets off walking at once; from then on the speed goes to the other one over RAMP_MS.
      const to = state.running ? runSpeed : walkSpeed, step = (runSpeed - walkSpeed) * dtMs / RAMP_MS;
      pace = !pace ? walkSpeed : to > pace ? Math.min(to, pace + step) : Math.max(to, pace - step);
      const fast = runSpeed > walkSpeed ? (pace - walkSpeed) / (runSpeed - walkSpeed) : 0; // 0 walking, 1 running
      state.strides = fast >= 0.5;
      state.vx = (dx / len) * pace; state.vy = (dy / len) * pace;
      clock += dtMs * (14 + 2 * fast) / BODY / 1000; // drawings a second, quicker as the steps are shorter: faster, a swinging fist is seen in two places at once
      state.frame = 1 + (Math.floor(clock) % 8);
      return state;
    },
  };
}
