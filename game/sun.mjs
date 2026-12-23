// The sun of the hour: which way and how far it throws a shadow, how bright it leaves each facing, and the windows lit after it has
// gone. It goes from the right of the screen to the left by its upper side, so shadows always fall downwards. Pure; the output is reused.
const UP = 5.9, FULL = 7.2, FADES = 17.3, DOWN = 18.5; // it is out from UP to DOWN, as lights.mjs turns the day's colour and the lamps
const NOON = (UP + DOWN) / 2, SHORT = 0.45, LONG = 2.2, HIGH = 0.6, LOW = Math.PI / 9; // HIGH: what is left of a shadow at noon, or a tower's covers the street; all of it again by 9:00 and 15:30. LOW: how far below the horizontal the longest fall
const NIGHT = [1, 0.75, 0.9, 1, 0.72, 0.55, 0.7, 0.85, 0.7]; // flat, then slopes and walls n, e, s, w: with no sun
const FACES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const SLOPE = 0.27, WALL = 0.86, WALL_SUN = 0.2;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap = (hour) => ((hour % 24) + 24) % 24;

export const createSun = () => ({ dx: 0, dy: SHORT, strength: 0, color: [1, 1, 1], faces: new Float32Array(27) });

/** dx, dy: how far a shadow goes over the ground per unit of height. strength 0 to 1: 0 = no sun. color: of what faces it.
 *  faces: rgb of each facing in td-mesh.mjs's order, over what flat ground has. */
export function sunAt(hour, out = createSun()) {
  const h = Math.min(Math.max(wrap(hour), UP), DOWN), t = (h - NOON) / (DOWN - NOON); // -1 at dawn, 1 at dusk
  const turn = Math.PI / 2 - t * (Math.PI / 2 - LOW), long = (SHORT + (LONG - SHORT) * Math.abs(t) ** 2.4) * (HIGH + (1 - HIGH) * smooth(Math.abs(h - NOON) / 3.25));
  const x = Math.cos(turn), y = Math.sin(turn);
  out.dx = x * long; out.dy = y * long;
  out.strength = smooth((h - UP) / (FULL - UP)) * smooth((DOWN - h) / (DOWN - FADES));
  const warm = smooth((h - 15) / 2.5), pink = smooth((8.5 - h) / 2);
  out.color[0] = 1 + 0.05 * warm + 0.03 * pink; out.color[1] = 1 - 0.03 * warm - 0.04 * pink; out.color[2] = 1 - 0.16 * warm - 0.02 * pink;
  const flat = long / Math.hypot(1, long); // how level its light comes
  for (let i = 0; i < 9; i++) {
    const n = FACES[(i - 1) & 3], to = i ? -(n[0] * x + n[1] * y) * flat : 0; // over 0: it faces the sun
    const day = i === 0 ? 1 : i < 5 ? 1 + SLOPE * to : WALL + WALL_SUN * to, k = Math.max(0, to);
    for (let c = 0; c < 3; c++) out.faces[3 * i + c] = NIGHT[i] + (day * (1 + (out.color[c] - 1) * k) - NIGHT[i]) * out.strength;
  }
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
