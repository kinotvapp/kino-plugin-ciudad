// The sun and the sky of the hour: which way it throws a shadow, the light it leaves on flat ground, what the sky gives and looks
// like (the moon's by night), and the windows lit after it has gone. It goes from the right of the screen to the left by its upper
// side, so shadows always fall downwards. Pure; the output is reused.
const UP = 5.9, FULL = 7.2, FADES = 17.3, DOWN = 18.5; // it is out from UP to DOWN, as lights.mjs turns the day's colour and the lamps
const NOON = (UP + DOWN) / 2, SHORT = 0.45, LONG = 2.2, HIGH = 0.6, LOW = Math.PI / 9; // HIGH: what is left of a shadow at noon, or a tower's covers the street; all of it again by 9:00 and 15:30. LOW: how far below the horizontal the longest fall
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap = (hour) => ((hour % 24) + 24) % 24;

const MOON_X = -Math.sqrt((1 - 0.8 * 0.8) / 2); // up and to the left, 0.8 high
const MOON = [0.07, 0.09, 0.15];
// Hour, then r, g, b on flat ground. None at UP and DOWN: there `to` swaps between sun and moon, and must not show.
const SUN = [
  [0, ...MOON], [5.2, ...MOON], [UP, 0, 0, 0], [6.2, 0.3, 0.17, 0.12], [7.5, 0.62, 0.5, 0.36], [10, 0.66, 0.62, 0.54], [14.5, 0.66, 0.62, 0.54],
  [16.5, 0.74, 0.58, 0.36], [17.6, 0.8, 0.42, 0.16], [18.2, 0.4, 0.16, 0.07], [DOWN, 0, 0, 0], [19.3, ...MOON], [24, ...MOON],
];
const NIGHT = [0.13, 0.155, 0.26, 0.02, 0.035, 0.09, 0.1, 0.11, 0.18], DAY = [0.4, 0.45, 0.54, 0.33, 0.54, 0.88, 0.8, 0.88, 0.95];
// Hour, then sky, zenith and horizon.
const SKY = [
  [0, ...NIGHT], [5.2, ...NIGHT], [6.2, 0.4, 0.38, 0.5, 0.3, 0.34, 0.55, 0.95, 0.6, 0.5], [7.5, 0.44, 0.47, 0.56, 0.36, 0.52, 0.82, 0.95, 0.84, 0.72],
  [10, ...DAY], [14.5, ...DAY], [16.5, 0.38, 0.41, 0.5, 0.36, 0.48, 0.78, 1, 0.8, 0.55], [17.6, 0.38, 0.35, 0.45, 0.36, 0.34, 0.6, 1, 0.52, 0.22],
  [18.2, 0.36, 0.29, 0.43, 0.26, 0.22, 0.46, 0.95, 0.36, 0.22], [18.7, 0.25, 0.23, 0.38, 0.12, 0.12, 0.3, 0.5, 0.24, 0.3], [19.3, ...NIGHT], [24, ...NIGHT],
];
/** The row of a table at hour h (0 to 24), eased between its keys, into the threes of `a`, `b` and `c`. */
function keyed(table, h, a, b, c) {
  let i = 1;
  while (table[i][0] < h) i++;
  const from = table[i - 1], to = table[i], k = smooth((h - from[0]) / (to[0] - from[0]));
  for (let n = 1; n < from.length; n++) (n < 4 ? a : n < 7 ? b : c)[(n - 1) % 3] = from[n] + (to[n] - from[n]) * k;
}

export const createSun = () => ({ dx: 0, dy: SHORT, strength: 0, to: [MOON_X, MOON_X, 0.8], sun: [...MOON], sky: NIGHT.slice(0, 3), zenith: NIGHT.slice(3, 6), horizon: NIGHT.slice(6) });

/** dx, dy: how far a shadow goes over the ground per unit of height. strength 0 to 1: 0 = no sun. to: the unit vector to the sun,
 *  to the moon with no sun. sun: its light on flat ground, strength in it. sky: what the whole sky gives. zenith, horizon: its colours. */
export function sunAt(hour, out = createSun()) {
  const at = wrap(hour), h = Math.min(Math.max(at, UP), DOWN), t = (h - NOON) / (DOWN - NOON); // -1 at dawn, 1 at dusk
  const turn = Math.PI / 2 - t * (Math.PI / 2 - LOW), long = (SHORT + (LONG - SHORT) * Math.abs(t) ** 2.4) * (HIGH + (1 - HIGH) * smooth(Math.abs(h - NOON) / 3.25));
  out.dx = Math.cos(turn) * long; out.dy = Math.sin(turn) * long;
  out.strength = smooth((h - UP) / (FULL - UP)) * smooth((DOWN - h) / (DOWN - FADES));
  const far = Math.hypot(long, 1), up = out.strength > 0;
  out.to[0] = up ? -out.dx / far : MOON_X; out.to[1] = up ? -out.dy / far : MOON_X; out.to[2] = up ? 1 / far : 0.8;
  keyed(SUN, at, out.sun);
  keyed(SKY, at, out.sky, out.zenith, out.horizon);
  return out;
}

const LIT = [[5, 0.06], [6.3, 0], [17.5, 0], [19.5, 0.45], [22.5, 0.45], [24, 0.2], [26.5, 0.06]]; // hour (over 24: after midnight), part
/** The part of the windows with a light on. Each has a number of its own from 0 to 1 and is lit while that is under this one: so each has
 *  its moment, and those that stay till dawn are always the same. */
export function windowsLit(hour) {
  const w = wrap(hour), h = w < 5 ? w + 24 : w;
  if (h >= 26.5) return LIT[0][1];
  let i = 1;
  while (LIT[i][0] < h) i++;
  const [a, from] = LIT[i - 1], [b, to] = LIT[i];
  return from + (to - from) * smooth((h - a) / (b - a));
}
