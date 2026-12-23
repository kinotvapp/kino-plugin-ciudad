// Walker logic: joystick -> velocity, 8-way facing (row of sheet.png), run after holding one direction.
export const DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"];

// Screen y down: (0,1) -> 0 "s", (1,0) -> 2 "e", (0,-1) -> 4 "n".
export const dirIndex = (dx, dy) => (Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8;

export function createWalker({ walkSpeed = 80, runSpeed = 160, runAfterMs = 2000, minStrength = 0.5 } = {}) {
  const state = { vx: 0, vy: 0, dir: 0, moving: false, running: false, frame: 0 };
  let heldMs = 0, clock = 0, sector = -1;
  return {
    // chased: a strong push runs at once, whatever the turns (main.js, while the police chase him).
    update(dx, dy, strength, dtMs, chased = false) {
      if (strength <= 0 || (dx === 0 && dy === 0)) {
        state.vx = state.vy = 0; state.moving = state.running = false; state.frame = 0;
        heldMs = 0; clock = 0; sector = -1;
        return state;
      }
      const d = dirIndex(dx, dy), len = Math.hypot(dx, dy);
      if (d !== sector) { sector = d; heldMs = 0; }
      // Only a strong push (> minStrength) counts toward running; a weak one walks and resets the hold.
      if (strength > minStrength) heldMs += dtMs; else heldMs = 0;
      state.dir = d; state.moving = true; state.running = heldMs >= runAfterMs || (chased && strength > minStrength);
      const speed = state.running ? runSpeed : walkSpeed;
      state.vx = (dx / len) * speed; state.vy = (dy / len) * speed;
      clock += dtMs * (state.running ? 28 : 16) / 1000;
      state.frame = 1 + (Math.floor(clock) % 8);
      return state;
    },
  };
}
