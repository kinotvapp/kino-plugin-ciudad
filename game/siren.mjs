// Sirens made with oscillators (no sample): a soft wave whose pitch a slow second oscillator sweeps, so the sweep costs
// nothing a frame. It knows nothing of who sounds it: ambulances today, patrol cars later.

// low, high: Hz the pitch goes between; ms: one rise and fall.
export const TONES = { wail: { low: 650, high: 1350, ms: 4000 }, yelp: { low: 650, high: 1350, ms: 350 } };
const MAX = 0.05; // at gain 1: under the engine and the voices, it sounds for long
const EDGE = 0.03, GLIDE = 0.05; // s: in and out without a click; a change of distance or side

// a straight line from where it is now: a new target never leaves the old one scheduled
const ramp = (p, v, t, secs) => { p.cancelScheduledValues?.(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(v, t + secs); };

/** set(id, { gain 0..1, pan -1..1, tone }) every frame; gain 0 or off() (muted, no focus) lets the nodes go. */
export function createSiren(audio, out = audio?.destination, off = () => false) {
  const on = new Map();
  let broken = !audio?.createOscillator || !audio.createBiquadFilter;
  const stop = (id) => {
    const s = on.get(id);
    if (!s) return;
    on.delete(id);
    const t = audio.currentTime;
    s.osc.onended = () => s.g.disconnect();
    try { ramp(s.g.gain, 0, t, EDGE); s.osc.stop(t + EDGE); s.lfo.stop(t + EDGE); } catch { /* already stopped */ }
  };
  const start = (tone) => {
    const { low, high, ms } = tone;
    const osc = audio.createOscillator(), lfo = audio.createOscillator(), depth = audio.createGain();
    const f = audio.createBiquadFilter(), g = audio.createGain(), pan = audio.createStereoPanner?.(); // old WebViews lack it
    osc.type = lfo.type = "triangle"; f.type = "lowpass"; f.frequency.value = 2500; g.gain.value = 0;
    osc.frequency.value = (low + high) / 2; depth.gain.value = (high - low) / 2; lfo.frequency.value = 1000 / ms;
    lfo.connect(depth); depth.connect(osc.frequency);
    osc.connect(f); f.connect(g);
    if (pan) { g.connect(pan); pan.connect(out); } else g.connect(out);
    osc.start(); lfo.start();
    return { osc, lfo, depth, g, pan, tone, gain: 0, side: null };
  };
  return {
    set(id, { gain = 0, pan = 0, tone } = {}) {
      if (broken || !(gain > 0) || off()) return stop(id);
      const want = TONES[tone] || TONES.wail, v = Math.min(1, gain) * MAX, side = Math.max(-1, Math.min(1, pan || 0));
      let s = on.get(id);
      const fresh = !s;
      if (fresh) {
        try { s = start(want); } catch { broken = true; return; } // nothing reached the speaker: the gain was still 0
        on.set(id, s);
      }
      const t = audio.currentTime;
      if (Math.abs(v - s.gain) > 0.0005) ramp(s.g.gain, s.gain = v, t, fresh ? EDGE : GLIDE);
      if (s.pan && (s.side === null || Math.abs(side - s.side) > 0.01)) {
        if (fresh) s.pan.pan.value = side; else ramp(s.pan.pan, side, t, GLIDE);
        s.side = side;
      }
      if (want !== s.tone) {
        s.tone = want;
        ramp(s.osc.frequency, (want.low + want.high) / 2, t, GLIDE); ramp(s.depth.gain, (want.high - want.low) / 2, t, GLIDE); ramp(s.lfo.frequency, 1000 / want.ms, t, GLIDE);
      }
    },
    stop,
    /** Once and by itself, secs long: from afar a little nearer and dying away. Only while the context runs; true when it sounds. */
    pass(id, { gain, pan, secs }) {
      if (broken || off() || audio.state !== "running") return false;
      stop(id);
      let s;
      try { s = start(TONES.wail); } catch { broken = true; return false; }
      on.set(id, s);
      const t = audio.currentTime, v = gain * MAX, p = s.g.gain;
      p.setValueAtTime(0, t); p.linearRampToValueAtTime(v / 2, t + secs * 0.25); p.linearRampToValueAtTime(v, t + secs * 0.6); p.linearRampToValueAtTime(0, t + secs);
      if (s.pan) s.pan.pan.value = pan;
      s.osc.onended = () => { s.g.disconnect(); if (on.get(id) === s) on.delete(id); };
      s.osc.stop(t + secs); s.lfo.stop(t + secs);
      return true;
    },
    stopAll() { for (const id of on.keys()) stop(id); },
  };
}
