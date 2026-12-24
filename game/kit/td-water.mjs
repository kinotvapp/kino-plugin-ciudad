// The water's ripples (MIT, no dependencies): the slopes of a height made of many waves, as a picture that tiles. Pure.
const WAVES = 28, FEW = 2, MANY = 11; // waves, and their turns a side
const frac = (x) => x - Math.floor(x);

/** size x size RGBA: the slope along x in R and along y in G, 128 flat, the steepest 127 from it. */
export function ripples(size = 128) {
  const waves = [], seen = new Set();
  // Fixed pseudo-random numbers; directions by golden angle, so that none is left out nor crowded.
  for (let i = 1; waves.length < WAVES; i++) {
    const long = FEW + (MANY - FEW) * frac(i * 0.7548776662), turn = Math.PI * frac(i * 0.6180339887);
    const kx = Math.round(long * Math.cos(turn)), ky = Math.round(long * Math.sin(turn)), k = Math.hypot(kx, ky);
    if (k < FEW || k > MANY || seen.has(`${kx},${ky}`)) continue;
    seen.add(`${kx},${ky}`);
    waves.push([kx, ky, 2 * Math.PI * frac(i * 0.5698402909 * 7), k ** -1.2]);
  }
  const slope = new Float64Array(size * size * 2);
  let most = 0;
  for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 2) {
    for (const [kx, ky, phase, high] of waves) {
      const s = -high * Math.sin(2 * Math.PI * (kx * x + ky * y) / size + phase);
      slope[o] += s * kx; slope[o + 1] += s * ky;
    }
    most = Math.max(most, Math.hypot(slope[o], slope[o + 1]));
  }
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    out[4 * i] = Math.round(128 + 127 * slope[2 * i] / most);
    out[4 * i + 1] = Math.round(128 + 127 * slope[2 * i + 1] / most);
    out[4 * i + 3] = 255;
  }
  return out;
}
