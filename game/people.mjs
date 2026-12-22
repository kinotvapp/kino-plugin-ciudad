// The people of the city at run time (no DOM, no GL): who somebody is, their card, how they feel, what they remember of
// what happens in the street and who drowned. main.js only calls.
import { DAY, YEAR, yearDayOf } from "./calendar.mjs";
import { sectorOf } from "./citizens.mjs";
import { describe, doingOf } from "./describe.mjs";
import { neighbours, whoIs } from "./identity.mjs";
import { LOOKS } from "./looks.mjs";
import { moodOf } from "./moods.mjs";

const CACHE = 64, PER_FRAME = 2; // identities kept; moods looked at again each frame
const SEE = 150, WITNESSES = 6, AGAIN_MS = 60000; // one fight is seen once: a game hour
const SPOT = 160; // a landmark this close names where something happened
const SECTOR_PX = 8 * 32, GONE = "ciudad.gone";

export function createPeople({ places, memory, clock, citizens, fight = null, storage, seen = null, seed = 1, lang }) {
  const known = new Map(), felt = new Map(), manners = new Map(), witnessed = new Map(), gone = new Set();
  let turn = 0, unread = true;

  const lookOf = (id) => ({ id, look: citizens.lookOf(id) });
  const mateOf = (id) => places.homeOf(id)?.residents.find((other) => other !== id);
  const find = (id) => {
    for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i);
    return null;
  };

  function who(id) {
    let p = known.get(id);
    if (p) return p;
    const house = places.homeOf(id), { sx, sy } = sectorOf(id), sighted = places.zoneAt(sx * SECTOR_PX, sy * SECTOR_PX), mate = mateOf(id);
    p = whoIs({ ...lookOf(id), home: house ? places.zoneAt(house.x, house.y) : sighted, seen: sighted, house,
      address: house && places.address(house), mate: mate === undefined ? null : lookOf(mate), seed });
    known.set(id, p);
    if (known.size > CACHE) known.delete(known.keys().next().value);
    return p;
  }

  const moodsOf = (p) => moodOf(p.id, { memory, spouse: p.spouse, flees: p.nerve === "shy", ms: clock.ms });

  const born = (id) => id !== null && yearDayOf(id) === Math.floor(clock.ms / DAY) % YEAR; // today is their birthday

  function look(id) {
    const p = who(id);
    let kind = null, manner = null;
    // Nothing remembered by either and nobody's birthday: calm, and nothing is made.
    if (born(id) || born(p.spouse) || memory.records(id).length || (p.spouse !== null && memory.records(p.spouse).length)) {
      const moods = moodsOf(p);
      kind = moods[0]?.kind ?? null;
      for (let i = 0; i < moods.length; i++) {
        const m = moods[i];
        if (m.kind === "sad") manner ??= "sad";
        else if (m.by === "kino" && (m.kind === "scared" || manner !== "scared")) manner = m.kind;
      }
    }
    felt.set(id, kind); manners.set(id, manner);
  }

  // Where something happened, by name: a landmark close by, else the street, else the neighbourhood.
  const spot = (x, y) => places.near(x, y, 1, SPOT)[0]?.name ?? places.whereIs(x, y)?.street ?? places.zoneAt(x, y)?.name;

  function note(id, what, by = "kino", x, y) {
    const p = x === undefined ? find(id) : null;
    memory.note(id, what, spot(p?.x ?? x, p?.y ?? y), by);
  }

  function saw(what, x, y, by = "kino", exceptId = -1) {
    const key = `${what} ${exceptId}`, last = witnessed.get(key);
    if (last !== undefined && clock.ms - last < AGAIN_MS) return;
    witnessed.set(key, clock.ms);
    for (let i = 0, n = 0; i < citizens.count && n < WITNESSES; i++) {
      const p = citizens.at(i);
      if (p.id === exceptId || p.sink > 0 || Math.hypot(p.x - x, p.y - y) > SEE) continue;
      if (seen && (p.x < seen.x || p.x > seen.x + seen.w || p.y < seen.y || p.y > seen.y + seen.h)) continue;
      note(p.id, what, by, p.x, p.y);
      n++;
    }
  }

  function drowned(p) {
    if (gone.has(p.id)) return;
    gone.add(p.id);
    citizens.drown(p.id);
    if (!unread) Promise.resolve(storage.set(GONE, JSON.stringify([...gone]))).catch(() => {});
    const missed = new Set(neighbours(p.id)), mate = mateOf(p.id);
    if (mate !== undefined) missed.add(mate);
    for (const id of missed) if (!gone.has(id)) note(id, "neighbour_drowned", p.id, p.x, p.y);
  }

  return {
    who, note, saw, find,
    /** What happened to p in the street: "bumped", "hit", "lost_to_kino", "ran_away", "beat_kino", "run_over", "drowned". */
    tell(what, p) {
      if (!p) return;
      if (what === "drowned") return drowned(p);
      note(p.id, what, "kino", p.x, p.y);
      if (what === "hit") saw("saw_fight", p.x, p.y, "kino", p.id);
      else if (what === "run_over") saw("saw_run_over", p.x, p.y, "kino", p.id);
    },
    /** The drowned of earlier days, before the streets are first filled. A read that fails writes nothing over them. */
    async load() {
      let text;
      try { text = await storage.get(GONE); } catch { return; }
      unread = false;
      try { for (const id of JSON.parse(text) ?? []) if (Number.isInteger(id)) { gone.add(id); citizens.drown(id); } } catch { /* broken: started over */ }
    },
    /** A few people's moods a frame: everybody on screen within half a second. */
    update() {
      for (let k = Math.min(PER_FRAME, citizens.count); k > 0; k--) look(citizens.at(turn = (turn + 1) % citizens.count).id);
    },
    /** The mood that shows, "sad"|"angry"|"scared"|"happy", or null. */
    mood: (id) => felt.get(id) ?? null,
    /** What changes the way they walk: "sad", "scared" (of Kino), "angry" (with Kino), or null. */
    manner: (id) => manners.get(id) ?? null,
    /** { card, mood } for card.mjs, or null when they are not there. */
    card(id) {
      const p = find(id);
      if (!p) return null;
      const me = who(id), where = places.whereIs(p.x, p.y), others = new Set(neighbours(id));
      if (me.spouse !== null) others.add(me.spouse);
      for (const e of memory.records(id)) if (e.by !== "kino") others.add(e.by);
      const { card } = describe(p, { who: me, look: LOOKS[p.look], where, doing: doingOf(p, fight, where?.on), memory, people: [...others].map(who), now: clock }, lang);
      look(id);
      // The colour of the card's second line: their own birthday or their mourning stand there when they have them.
      const widowed = me.spouse !== null && memory.records(id).some((e) => e.what === "neighbour_drowned" && e.by === me.spouse);
      return { card, mood: born(id) ? "happy" : widowed && felt.get(id) ? "sad" : felt.get(id) };
    },
  };
}
