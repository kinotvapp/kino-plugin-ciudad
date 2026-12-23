// Walker logic: joystick -> velocity, 8-way facing (row of sheet.png), run after holding one direction.
export const DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"];

// Screen y down: (0,1) -> 0 "s", (1,0) -> 2 "e", (0,-1) -> 4 "n".
export const dirIndex = (dx, dy) => (Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8;

// Standing he breathes (kino.png: half a breath, a whole one, half, none) and his weight goes from one leg to the other, never
// twice the same: waves whose periods share no multiple. Into out: { frame: his cell, sway: how far aside his head is, of his
// height }. It begins softly.
const BREATH = [[0, 1100], [14, 350], [15, 900], [14, 350]], BREATH_MS = BREATH.reduce((n, [, ms]) => n + ms, 0);
export function restOf(still, out) {
  const t = still / 1000;
  out.sway = Math.min(1, still / 900) * (0.013 * Math.sin(t * 1.05) + 0.007 * Math.sin(t * 0.43 + 1));
  let left = still % BREATH_MS, k = 0;
  while (left >= BREATH[k][1]) left -= BREATH[k++][1];
  out.frame = BREATH[k][0];
  return out;
}

export function createWalker({ walkSpeed = 80, runSpeed = 160, runAfterMs = 2000, minStrength = 0.5 } = {}) {
  const state = { vx: 0, vy: 0, dir: 0, moving: false, running: false, frame: 0, still: 0 }; // still: ms since he stopped
  let heldMs = 0, clock = 0, sector = -1;
  return {
    // chased: a strong push runs at once, whatever the turns (main.js, while the police chase him).
    update(dx, dy, strength, dtMs, chased = false) {
      if (strength <= 0 || (dx === 0 && dy === 0)) {
        state.vx = state.vy = 0; state.moving = state.running = false; state.frame = 0; state.still += dtMs;
        heldMs = 0; clock = 0; sector = -1;
        return state;
      }
      const d = dirIndex(dx, dy), len = Math.hypot(dx, dy);
      if (d !== sector) { sector = d; heldMs = 0; }
      // Only a strong push (> minStrength) counts toward running; a weak one walks and resets the hold.
      if (strength > minStrength) heldMs += dtMs; else heldMs = 0;
      state.dir = d; state.moving = true; state.still = 0; state.running = heldMs >= runAfterMs || (chased && strength > minStrength);
      const speed = state.running ? runSpeed : walkSpeed;
      state.vx = (dx / len) * speed; state.vy = (dy / len) * speed;
      clock += dtMs * (state.running ? 28 : 16) / 1000;
      state.frame = 1 + (Math.floor(clock) % 8);
      return state;
    },
  };
}
