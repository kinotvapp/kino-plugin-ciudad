// Who works where and who the officers are, settled once by tools/settle_people.mjs. Pure.
import { hash } from "../game/citizens.mjs";

// Posts a place, by kind; a building door has one a floor, up to six.
export const CAPACITY = { corrientazo: 6, panaderia: 6, cafe: 6, cine: 20, tienda: 3, drogueria: 3, taller: 3, banco: 3, gasolinera: 3, stall: 2, hospital: 30, "health-post": 6,
  school: 20, market: 30, police: 40, "police-post": 8, church: 3, congress: 6, "city-hall": 8, museum: 4, library: 4, airport: 40, hotel: 8, park: 4, plaza: 20, court: 2, lake: 2 };
const OFFICE_ZONES = ["chapinero", "centro"];
const room = (p) => p.kind === "building" ? Math.min(6, Math.max(1, p.floors)) : CAPACITY[p.kind] ?? 0;

// workers: [{ id, x, y, kind, what?, ground?, job?, zones? }] with kind the sort of place they work at, "building" for an office.
// places: places.workplaces(). previous: { id: [key] or [key, what, floor] } -> the same: whoever keeps a place keeps it, the rest take
// the nearest with a post free. Who finds none is left out, and gets one the day the map brings a place.
export function assignPosts(workers, places, previous = {}) {
  const byKey = new Map(places.map((p) => [p.key, p])), used = new Map(), upstairs = new Map(), out = {};
  const fits = (w, p) => p.kind === w.kind && (!p.sells || p.sells === w.job) && (p.kind !== "building" || OFFICE_ZONES.includes(p.zone)) && (!w.zones || w.zones.includes(p.zone));
  const count = (map, p) => map.get(p) ?? 0;
  const take = (w, p, floor) => {
    used.set(p, count(used, p) + 1);
    if (floor > 1) upstairs.set(p, count(upstairs, p) + 1);
    out[w.id] = p.kind === "building" ? [p.key, w.what, floor] : [p.key];
  };
  for (const w of workers) {
    const [key, what, floor] = previous[w.id] ?? [], p = byKey.get(key);
    if (p && fits(w, p) && what === w.what && count(used, p) < room(p)) take(w, p, floor);
  }
  const offers = [];
  for (const w of workers) if (!out[w.id]) for (const p of places) if (fits(w, p)) offers.push({ w, p, d: Math.hypot(p.x - w.x, p.y - w.y) });
  offers.sort((a, b) => a.d - b.d || a.w.id - b.w.id || (a.p.key < b.p.key ? -1 : 1));
  for (const { w, p } of offers) {
    if (out[w.id] || count(used, p) >= room(p)) continue;
    take(w, p, w.ground || !(p.floors > 1) ? 1 : 2 + count(upstairs, p) % (p.floors - 1));
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => a[0] - b[0]));
}

const BEATS = [["central", 4], ["centro", 4], ["restrepo", 1], ["sancristobal", 1], ["chico", 2]]; // pairs a shift

// folk: id -> { spouse, age, working, shift: the one whoIs gives them as police }. previous and the result: { id: [shift, beat, partner] }.
export function chooseOfficers(folk, previous = {}, seed = 1) {
  const out = {}, free = (id) => !out[id] && !out[folk.get(id).spouse];
  for (const [key, [shift, beat, partner]] of Object.entries(previous)) if (folk.get(+key)?.shift === shift && free(+key)) out[key] = [shift, beat, partner];
  const drawn = [...folk].filter(([, p]) => p.working && p.age >= 21 && p.age <= 55).map(([id]) => id).sort((a, b) => hash(seed, a, 34) - hash(seed, b, 34) || a - b);
  for (const shift of ["day", "night"]) for (const [beat, pairs] of BEATS) {
    const here = () => Object.keys(out).filter((id) => out[id][0] === shift && out[id][1] === beat).map(Number);
    for (const id of drawn) {
      if (here().length >= pairs * 2) break;
      if (folk.get(id).shift === shift && free(id)) out[id] = [shift, beat, null];
    }
    const single = here().filter((id) => out[out[id][2]]?.[2] !== id);
    for (let i = 0; i < single.length; i += 2) for (const [a, b] of [[single[i], single[i + 1]], [single[i + 1], single[i]]]) if (a !== undefined) out[a] = [shift, beat, b ?? null];
  }
  return out;
}
