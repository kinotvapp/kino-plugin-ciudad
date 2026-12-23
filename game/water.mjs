// Kino in the water: says when he falls in, how far he has sunk and where he goes back to. Pure; nothing is allocated
// after createDip.
const SAFE = 14; // u from the water: he does not come back on the very edge and fall in again

export function createDip({ rects, damage = 30, sinkMs = 700 }) {
  const spot = { x: 0, y: 0 };
  let t = 0, sink = 0, sinking = false, known = false, latched = false;

  // Squared distance from (x, y) to the nearest rect, 0 inside one. No Math.hypot: it allocates, over hundreds of rects.
  function gap(x, y) {
    let best = Infinity;
    for (let i = 0; i < rects.length; i++) {
      const q = rects[i], dx = Math.max(q.x - x, 0, x - q.x - q.w), dy = Math.max(q.y - y, 0, y - q.y - q.h), d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return best;
  }

  return {
    damage, spot,
    get sink() { return sink; }, // 0..1; stays 1 after "back" until the next update
    get sinking() { return sinking; },
    // The stick still held towards the lake would drown him again: after "back" it counts for nothing until let go once.
    steer(strength) {
      if (strength === 0) latched = false;
      return latched ? 0 : strength;
    },
    wet: (x, y) => gap(x, y) === 0,
    /** (x, y): Kino's centre. "splash" as he enters the water, "back" once he has sunk, else null. */
    update(dtMs, x, y) {
      if (sinking) {
        t += dtMs;
        sink = Math.min(1, t / sinkMs);
        if (sink < 1) return null;
        sinking = false;
        latched = true;
        return "back";
      }
      sink = 0;
      const d = gap(x, y);
      if (d === 0) { sinking = true; t = 0; return "splash"; }
      // Until he has been well clear of the water, the first dry spot serves.
      if (d >= SAFE * SAFE || !known) { spot.x = x; spot.y = y; known = true; }
      return null;
    },
  };
}
