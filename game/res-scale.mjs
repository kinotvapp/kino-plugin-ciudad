// Render-resolution governor. Frames are judged in 250 ms windows on their own frames only: a window is slow when more
// than half of its frames exceed 22 ms. 2 s of slow windows in a row lowers the scale by 0.25 (down to 0.5); 10 s of
// good windows in a row raises it by 0.25 (up to 1). A gap over 500 ms is a load or a pause, not render load: ignored.
// hold() ignores the next 2 s (entering the scene, resuming). Pure, allocation-free.
export function createScaler({ windowMs = 250, slowMs = 22, dropAfterMs = 2000, recoverAfterMs = 10000, graceMs = 2000,
  gapMs = 500, step = 0.25, min = 0.5, max = 1 } = {}) {
  let graceLeft = 0, winMs = 0, winFrames = 0, winSlow = 0, badMs = 0, goodMs = 0;
  const out = {
    scale: max,
    /** Starts a fresh 2 s grace and forgets any half-built streak. */
    hold() { graceLeft = graceMs; winMs = winFrames = winSlow = badMs = goodMs = 0; },
    /** Feeds one frame time; returns true when the scale changed. */
    frame(ms) {
      if (ms > gapMs) return false;
      if (graceLeft > 0) { graceLeft -= ms; return false; }
      winMs += ms; winFrames++;
      if (ms > slowMs) winSlow++;
      if (winMs < windowMs) return false;
      const len = winMs, slow = winSlow * 2 > winFrames;
      winMs = winFrames = winSlow = 0;
      if (slow) {
        goodMs = 0; badMs += len;
        if (badMs < dropAfterMs || out.scale <= min) return false;
        badMs = 0; out.scale = Math.max(min, out.scale - step);
        return true;
      }
      badMs = 0; goodMs += len;
      if (goodMs < recoverAfterMs || out.scale >= max) return false;
      goodMs = 0; out.scale = Math.min(max, out.scale + step);
      return true;
    },
  };
  return out;
}
