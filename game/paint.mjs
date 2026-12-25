// Each car its own colour (pure). A `paint: true` drawing holds its paint as (s, s + w, s): w, how much paint shows there with its
// light; s, the white shine over it. The sprites' shader paints it (td-glsl.mjs); paintInto is the same on the CPU.

// As many of each as in Bogotá: white, greys, silver and black are two thirds. The yellow is a mustard, not the taxi's.
export const PAINTS = [
  ["white", 22, [0.9, 0.91, 0.92]], ["silver", 16, [0.66, 0.69, 0.73]], ["grey", 9, [0.46, 0.47, 0.49]], ["graphite", 9, [0.27, 0.28, 0.31]], ["black", 12, [0.12, 0.125, 0.14]],
  ["beige", 3, [0.74, 0.65, 0.49]], ["red", 6, [0.76, 0.1, 0.09]], ["wine", 3, [0.46, 0.07, 0.16]], ["blue", 5, [0.12, 0.3, 0.72]], ["navy", 4, [0.1, 0.15, 0.36]],
  ["light-blue", 2, [0.45, 0.67, 0.88]], ["green", 2, [0.11, 0.43, 0.25]], ["olive", 1.5, [0.42, 0.43, 0.2]], ["turquoise", 1, [0.07, 0.58, 0.58]], ["yellow", 1, [0.78, 0.6, 0.14]],
  ["orange", 1, [0.88, 0.4, 0.07]], ["brown", 2, [0.4, 0.24, 0.13]],
].map(([id, weight, rgb]) => ({ id, weight, rgb }));

const VIVID = new Set(["red", "blue", "light-blue", "green", "turquoise", "yellow", "orange"]);
const NEUTRAL = new Set(["white", "silver", "grey", "graphite", "black"]);
const SOBER = { white: 5, silver: 6, grey: 15, graphite: 20, black: 30, navy: 15, blue: 6, wine: 3 };
const BRIGHT = (p) => p.weight * (VIVID.has(p.id) ? 4 : NEUTRAL.has(p.id) ? 0.4 : 1);
const LEANS = {
  motorbike: BRIGHT, sport: BRIGHT, convertible: BRIGHT,
  "delivery-truck": (p) => (p.id === "white" ? 150 : p.weight),
  sedan: (p) => (p.id === "yellow" ? 0 : p.weight), // it would pass for a taxi
};

/** A number out of a car's name, its uid or its map id. A parked one that comes back is the same car with a ' more on its name. */
export function hashOf(name, salt = 0) {
  let h = (0x811c9dc5 ^ salt) | 0;
  if (typeof name === "number") h = Math.imul(h ^ name, 0x01000193);
  else {
    let n = name.length;
    while (name[n - 1] === "'") n--;
    for (let i = 0; i < n; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const tables = new Map(); // vehicle -> the running sum of its weights
function tableOf(vehicle) {
  let t = tables.get(vehicle);
  if (!t) {
    const weigh = vehicle.sober ? (p) => SOBER[p.id] ?? 0 : LEANS[vehicle.id] ?? ((p) => p.weight);
    let sum = 0;
    tables.set(vehicle, t = PAINTS.map((p) => (sum += weigh(p))));
  }
  return t;
}

/** The colour of that car: 1 + its place in PAINTS; 0: its drawing keeps its own. vehicle.sober: a dark or sober one. */
export function paintOf(vehicle, name) {
  if (!vehicle.paint) return 0;
  const t = tableOf(vehicle), roll = hashOf(name) / 4294967296 * t[t.length - 1];
  let i = 0;
  while (roll >= t[i]) i++;
  return i + 1;
}

/** RGBA bytes painted in place, as the shader does it. */
export function paintInto(data, rgb) {
  for (let i = 0; i < data.length; i += 4) {
    const w = data[i + 1] - Math.max(data[i], data[i + 2]);
    if (w <= 0) continue;
    data[i] += 1.7 * w * rgb[0];
    data[i + 1] += w * (1.7 * rgb[1] - 1);
    data[i + 2] += 1.7 * w * rgb[2];
  }
}
