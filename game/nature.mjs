// What a park is heard to have (sfx.ambienceLevel tells how much of one he is in): leaves made here and looped, a bird now and
// then by day (bird-1..3, tools/make_foley.py) and crickets by night. Nodes of its own: not among the voices a punch may drop.
const LEAVES_S = 7, LEAVES_RMS = 0.0065; // as in the sample the owner approved
const BIRDS = ["bird-1", "bird-2", "bird-3"], BIRD_GAIN = 1 / 20; // the files are twenty times as loud as heard
const CRICKET_GAIN = 0.011; // about 6 dB under the birds
const CRICKETS = [{ pan: -0.7, rate: 0.955, every: 1.1 }, { pan: 0.5, rate: 1.045, every: 1.45 }, { pan: 0.15, rate: 1, every: 2.3 }]; // 4.2, 4.6 and 4.4 kHz
export const DAWN = 330, DUSK = 1095, NIGHT = 1110, NIGHT_END = 300; // minutes of the city's day: 5:30, 18:15, 18:30, 5:00

// Noise through two band-passes round 2.6 kHz, swelling slowly. The filters run twice over the same noise and the second
// pass is kept, so the end runs into the start.
export function leavesInto(d, rate) {
  const n = d.length, w = 2 * Math.PI * 2600 / rate, alpha = Math.sin(w) / 1.8, a0 = 1 + alpha, b = alpha / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
  let seed = 21;
  const x = Float32Array.from({ length: n }, () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2147483648 - 1; });
  for (let pole = 0; pole < 2; pole++) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < 2 * n; i++) {
      const v = x[i % n], y = b * (v - x2) - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y;
      if (i >= n) d[i - n] = y;
    }
    x.set(d);
  }
  let sq = 0;
  for (const v of d) sq += v * v;
  const g = LEAVES_RMS / Math.sqrt(sq / n);
  for (let i = 0; i < n; i++) d[i] *= g * (0.55 + 0.45 * Math.sin(2 * Math.PI * i / n + 1) * Math.sin(4 * Math.PI * i / n));
}

// One trill: four short pulses of 4.4 kHz.
export function trillInto(d, rate) {
  for (let k = 0; k < 4; k++) for (let i = 0, at = Math.round(k * 0.03 * rate), len = Math.round(0.016 * rate); i < len; i++) d[at + i] = Math.sin(2 * Math.PI * 4400 * i / rate) * Math.sin(Math.PI * i / len) ** 2;
}

export function createNature(ac, out, buffers, rate, rnd = Math.random) {
  let leaves = null, trill = null, src = null, gain = null, birdAt = 0, last = -1;
  const cricketAt = [0, 0, 0];
  const made = (secs, into) => { const b = ac.createBuffer(1, Math.round(secs * rate), rate); into(b.getChannelData(0), rate); return b; };
  const one = (buffer, pan, level, pitch) => {
    const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner?.();
    s.buffer = buffer; s.playbackRate.value = pitch; g.gain.value = level;
    if (p) { p.pan.value = pan; s.connect(p); p.connect(g); } else s.connect(g);
    g.connect(out);
    s.onended = () => g.disconnect();
    s.start(0);
  };
  const stop = () => {
    if (!src) return;
    const g = gain;
    src.onended = () => g.disconnect();
    try { src.stop(); } catch { /* already stopped */ }
    src = gain = null;
  };
  const start = () => {
    leaves ??= made(LEAVES_S, leavesInto); trill ??= made(0.11, trillInto);
    src = ac.createBufferSource(); src.buffer = leaves; src.loop = true;
    gain = ac.createGain(); gain.gain.value = 0;
    src.connect(gain); gain.connect(out);
    src.start(0);
    const t = ac.currentTime;
    birdAt = t + 0.5 + rnd();
    for (let i = 0; i < CRICKETS.length; i++) cricketAt[i] = t + rnd() * CRICKETS[i].every;
  };
  return {
    stop,
    /** Every frame: park 0..1, minute of the city's day. */
    update(park, minute) {
      if (park <= 0.01) return stop();
      if (!src) start();
      if (Math.abs(park - gain.gain.value) > 0.01) gain.gain.value = park;
      const t = ac.currentTime;
      if (minute >= DAWN && minute < DUSK && t >= birdAt) { // more in the first two hours of light, fewer at noon
        birdAt = t + (1.5 + 2.5 * rnd()) * (minute < DAWN + 120 ? 0.6 : minute >= 660 && minute < 840 ? 1.8 : 1);
        last = last < 0 ? rnd() * BIRDS.length | 0 : (last + 1 + (rnd() * (BIRDS.length - 1) | 0)) % BIRDS.length;
        const b = buffers[BIRDS[last]];
        if (b) one(b, 2 * rnd() - 1, park * BIRD_GAIN * (0.5 + 0.5 * rnd()), 0.94 + 0.12 * rnd());
      }
      if (minute >= NIGHT || minute < NIGHT_END) for (let i = 0; i < CRICKETS.length; i++) if (t >= cricketAt[i]) {
        const c = CRICKETS[i];
        cricketAt[i] = t + c.every * (0.8 + 0.5 * rnd());
        one(trill, c.pan, park * CRICKET_GAIN, c.rate);
      }
    },
  };
}
