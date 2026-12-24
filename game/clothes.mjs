// So that no two in the streets are dressed alike: each look has its own clothes (variant 0) and three more changes of shirt
// and trousers, borrowed from other looks: a colour's bytes are the same whoever wears it. All worked out once.
import { DYES, LOOKS } from "./looks.mjs";

export const VARIANTS = 4;
const OWN = DYES.length / 16; // rows of looks and uniforms: the variants go behind them
// The looks of the ambulances' crews (homes.json; test/crews.test.mjs holds them to it): only theirs, for all 60 do not fit.
const CREW_LOOKS = [1, 8, 30, 32, 42, 48, 51, 57];
const ROWS = OWN + LOOKS.length * (VARIANTS - 1), table = new Uint8Array((ROWS + CREW_LOOKS.length) * 16);
table.set(DYES);
const CREW = []; // look -> { row, worn }
export const dyeOf = (look, variant, crew = false) => (crew && CREW[look]?.row) || (variant ? OWN + look * (VARIANTS - 1) + variant - 1 : look);

const WORN = LOOKS.map((l, look) => {
  const worn = [l];
  // In sevens, which goes through them all: a shirt of a colour not worn yet, so the four differ even in a dress.
  for (let k = 1; worn.length < VARIANTS && k < LOOKS.length; k++) {
    const other = (look + 7 * k) % LOOKS.length, { top, bottom } = LOOKS[other];
    if (worn.some((w) => w.top === top)) continue;
    const at = dyeOf(look, worn.length) * 16;
    table.set(DYES.subarray(look * 16, look * 16 + 8), at);
    table.set(DYES.subarray(other * 16 + 8, other * 16 + 16), at + 8);
    worn.push({ ...l, top, bottom });
  }
  return worn;
});
// The crews' uniform, a white shirt and navy trousers: a row that already has those bytes is used again, else one goes behind.
let used = ROWS;
const shirt = LOOKS.findIndex((l) => l.top === "white") * 16 + 8, trousers = LOOKS.findIndex((l) => l.bottom === "navy") * 16 + 12;
for (const look of CREW_LOOKS) {
  const bytes = [...DYES.subarray(look * 16, look * 16 + 8), ...DYES.subarray(shirt, shirt + 4), ...DYES.subarray(trousers, trousers + 4)];
  let row = 0;
  while (row < used && !bytes.every((b, i) => table[row * 16 + i] === b)) row++;
  if (row === used) table.set(bytes, used++ * 16);
  CREW[look] = { row, worn: { ...LOOKS[look], top: "white", bottom: "navy" } };
}
/** Every row the renderer dyes by: 256 at most. */
export const COLOURS = table.subarray(0, used * 16);
/** What LOOKS says of the look, in the clothes of that variant, or in the crews' uniform. */
export const wornBy = (look, variant, crew = false) => (crew && CREW[look]?.worn) || WORN[look][variant];

// What is seen of somebody: neither hair nor skin count, and a dress is all of the colour `top`.
const KEYS = WORN.map((worn) => worn.map((l) => `${l.sex} ${l.outfit} ${l.cap ?? ""} ${l.top} ${l.outfit === "dress" ? "" : l.bottom}`));
export const outfitKey = (look, variant) => KEYS[look][variant];

/** The first variant nobody wears, by taken(key): how many do; else the least worn. */
export function pickVariant(look, taken) {
  let best = 0, least = Infinity;
  for (let v = 0; v < VARIANTS; v++) {
    const n = +taken(KEYS[look][v]);
    if (!n) return v;
    if (n < least) { least = n; best = v; }
  }
  return best;
}

// createCitizens' dress: among the others of the first n of the pool. One function for all calls: nothing is made anew.
let self = null, among = null, total = 0;
function wearers(key) {
  let n = 0;
  for (let k = 0; k < total; k++) if (among[k] !== self && KEYS[among[k].look][among[k].variant] === key) n++;
  return n;
}
export function dressAmong(p, pool, n) {
  self = p; among = pool; total = n;
  return pickVariant(p.look, wearers);
}
