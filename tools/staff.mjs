// Who works where and who the officers are, settled once by tools/settle_people.mjs. Pure.
import { hash } from "../game/citizens.mjs";

// Posts a place, by kind; a building door has one a floor, up to six.
export const CAPACITY = { corrientazo: 6, panaderia: 6, cafe: 6, cine: 20, tienda: 3, drogueria: 3, taller: 3, banco: 3, gasolinera: 3, stall: 2, hospital: 60, "health-post": 14,
  school: 50, market: 30, police: 60, "police-post": 8, church: 8, congress: 6, "city-hall": 18, museum: 14, library: 12, airport: 40, hotel: 8, park: 4, plaza: 20, court: 2, lake: 2 };
const OFFICE_ZONES = ["chapinero", "centro"];
const room = (p) => p.kind === "building" ? 2 * Math.max(1, p.floors) : CAPACITY[p.kind] ?? 0; // offices: two posts a floor

// workers: [{ id, x, y, kind, what?, ground?, job?, zones? }] with kind the sort of place they work at, "building" for an office.
// places: places.workplaces(). previous: { id: [key], [key, null, 1, plate] or [key, what, floor, plate?] } -> the same: whoever keeps a
// place keeps it; who lost theirs takes the nearest of its kind to where it was; then the rest, the nearest to home with a post free.
// Who finds none is left out, and gets one the day the map brings a place.
export function assignPosts(workers, places, previous = {}) {
  const byKey = new Map(places.map((p) => [p.key, p])), byPlate = new Map(places.filter((p) => p.plate).map((p) => [`${p.kind} ${p.plate}`, p]));
  const used = new Map(), upstairs = new Map(), out = {}, entries = Object.values(previous);
  // as with homes: when most keys are gone the city was rearranged and the plate rules, else where the door is
  const byPlateFirst = entries.filter(([key]) => byKey.has(key)).length * 2 < entries.length;
  const fits = (w, p) => p.kind === w.kind && !p.cart && (!p.sells || p.sells === w.job) && (p.kind !== "building" || OFFICE_ZONES.includes(p.zone)) && (!w.zones || w.zones.includes(p.zone));
  const count = (map, p) => map.get(p) ?? 0;
  const free = (w, p) => !out[w.id] && fits(w, p) && count(used, p) < room(p);
  const take = (w, p, kept) => {
    const floor = kept >= 1 && kept <= p.floors ? kept : w.ground || !(p.floors > 1) ? 1 : 2 + count(upstairs, p) % (p.floors - 1);
    used.set(p, count(used, p) + 1);
    if (floor > 1) upstairs.set(p, count(upstairs, p) + 1);
    const plate = p.plate ? [p.plate] : [];
    out[w.id] = p.kind === "building" ? [p.key, w.what, floor, ...plate] : p.plate ? [p.key, null, 1, p.plate] : [p.key];
  };
  const lost = [];
  for (const w of workers) {
    const [key, what = null, floor, plate] = previous[w.id] ?? [];
    if (key === undefined || what !== (w.what ?? null)) continue;
    const here = byKey.get(key), named = plate ? byPlate.get(`${w.kind} ${plate}`) : undefined;
    const p = here && (!plate || here.plate === plate) ? here : byPlateFirst ? named ?? here : here ?? named;
    if (p && free(w, p)) take(w, p, floor);
    else if (key.startsWith(`${w.kind} `)) lost.push({ w, at: key.slice(w.kind.length + 1).split(",").map(Number) });
  }
  const nearest = (who) => {
    const offers = [];
    for (const { w, x, y, floor } of who) for (const p of places) if (fits(w, p)) offers.push({ w, p, floor, d: Math.hypot(p.x - x, p.y - y) });
    offers.sort((a, b) => a.d - b.d || a.w.id - b.w.id || (a.p.key < b.p.key ? -1 : 1));
    for (const { w, p } of offers) if (p.sells && !count(used, p) && free(w, p)) take(w, p); // no stall stays empty while another has two
    for (const { w, p } of offers) if (free(w, p)) take(w, p);
  };
  nearest(lost.map(({ w, at: [x, y] }) => ({ w, x, y })));
  nearest(workers.filter((w) => !out[w.id]).map((w) => ({ w, x: w.x, y: w.y })));
  return Object.fromEntries(Object.entries(out).sort((a, b) => a[0] - b[0]));
}

const BEATS = [["central", 4], ["centro", 4], ["restrepo", 1], ["sancristobal", 1], ["chico", 2]]; // pairs a shift
const NEW_BEATS = [["candelaria", 2], ["fontibon", 2]]; // a neighbourhood that comes brings its own (owner)

// folk: id -> { spouse, age, working, shift: the one whoIs gives them as police }. previous and the result: { id: [shift, beat, partner] }.
// settled: who was in the register already: nobody among them changes job, so only the others are drawn.
export function chooseOfficers(folk, previous = {}, seed = 1, zones = [], settled = new Set()) {
  const beats = [...BEATS, ...NEW_BEATS.filter(([zone]) => zones.includes(zone))];
  const out = {}, free = (id) => !out[id] && !out[folk.get(id).spouse];
  for (const [key, [shift, beat, partner]] of Object.entries(previous)) if (folk.get(+key)?.shift === shift && free(+key)) out[key] = [shift, beat, partner];
  const drawn = [...folk].filter(([id, p]) => !settled.has(id) && p.working && p.age >= 21 && p.age <= 55).map(([id]) => id).sort((a, b) => hash(seed, a, 34) - hash(seed, b, 34) || a - b);
  for (const shift of ["day", "night"]) for (const [beat, pairs] of beats) {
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
