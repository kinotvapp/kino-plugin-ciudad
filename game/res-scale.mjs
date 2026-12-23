// Render-resolution governor. `scale`: canvas pixels for each of the page's, a side. Frames are judged in 250 ms windows on their own
// frames only: a window is slow when more than half of its frames exceed 22 ms. Every 2 s of slow windows in a row takes one step
// down: the scale by 0.5 until it is the page's own (1); then something spared to the picture (`spare`, 0 to 4: what, says main.js);
// then the scale again, by 0.25, down to 0.5. 10 s of good windows in a row take the last step back. What was spared waits 20 s, and
// twice as long every time it came back too soon, so that nothing flickers. A gap over 500 ms is a load or a pause, not render load: ignored.
// hold() ignores the next 2 s (entering the scene, resuming). Pure, allocation-free.
export function createScaler({ windowMs = 250, slowMs = 22, dropAfterMs = 2000, recoverAfterMs = 10000, graceMs = 2000,
  gapMs = 500, min = 0.5, max = 1, spares = 4 } = {}) {
  let graceLeft = 0, winMs = 0, winFrames = 0, winSlow = 0, badMs = 0, goodMs = 0, waitMs = 2 * recoverAfterMs, cameBack = false;
  const out = {
    scale: max, spare: 0,
    /** Starts a fresh 2 s grace and forgets any half-built streak. */
    hold() { graceLeft = graceMs; winMs = winFrames = winSlow = badMs = goodMs = 0; },
    /** Feeds one frame time; returns true when the scale changed (`spare` is read every frame). */
    frame(ms) {
      if (ms > gapMs) return false;
      if (graceLeft > 0) { graceLeft -= ms; return false; }
      winMs += ms; winFrames++;
      if (ms > slowMs) winSlow++;
      if (winMs < windowMs) return false;
      const len = winMs, slow = winSlow * 2 > winFrames, was = out.scale;
      winMs = winFrames = winSlow = 0;
      if (slow) {
        goodMs = 0; badMs += len;
        if (badMs < dropAfterMs) return false;
        badMs = 0;
        if (was > 1) out.scale = Math.max(1, was - 0.5);
        else if (out.spare < spares) { out.spare++; if (cameBack) waitMs = Math.min(2 * waitMs, 32 * recoverAfterMs); cameBack = false; }
        else out.scale = Math.max(min, was - 0.25);
        return out.scale !== was;
      }
      badMs = 0; goodMs += len;
      const sparing = out.spare > 0 && was >= 1;
      if (goodMs < (sparing ? waitMs : recoverAfterMs)) return false;
      goodMs = 0;
      if (sparing) { out.spare--; cameBack = true; }
      else out.scale = was < 1 ? was + 0.25 : Math.min(max, was + 0.5);
      return out.scale !== was;
    },
  };
  return out;
}
