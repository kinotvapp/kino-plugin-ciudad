// The people of the city at run time (no DOM, no GL): who somebody is, their card, how they feel, what they remember of
// what happens in the street and who drowned. main.js only calls.
import { DAY, YEAR, yearDayOf } from "./calendar.mjs";
import { POSE, hash, sectorOf } from "./citizens.mjs";
import { describe, doingOf } from "./describe.mjs";
import { neighbours, whoIs } from "./identity.mjs";
import { wornBy } from "./clothes.mjs";
import { createMoney } from "./money.mjs";
import { moodOf } from "./moods.mjs";
import { priceOf } from "./prices.mjs";
import { hobbyOn } from "./needs.mjs";

const CACHE = 64, PER_FRAME = 2; // identities kept; moods looked at again each frame
const SEE = 150, WITNESSES = 6, AGAIN_MS = 60000; // one fight is seen once: a game hour
const SPOT = 160; // a landmark this close names where something happened
const SECTOR_PX = 8 * 32, GONE = "ciudad.gone", SAVE_MS = 5000;
// What changes a walk, made once: manner() is asked for everybody on screen every frame.
const SAD = { null: "sad", scared: "sad scared", angry: "sad angry" };
// What changes somebody's day, as routines.mjs calls it. It is read from their memory, which is kept: so it holds after a reload.
const CHANGES = { robbed: "robbed", lost_to_kino: "hurt", run_over: "hurt", stole_car: "robbed" };
const WARD_MIN = 180, WARD_MORE = 181, MINUTE = 1000; // in hospital: game minutes, by who and which day

export function createPeople({ places, memory, clock, citizens, fight = null, brawls = null, storage, seen = null, seed = 1, lang, tenure, days = null, spared = () => false, uniformed = () => false }) {
  // days: presence.mjs, { changed(id, at), says(id), liked(id, day) }. spared(id): the story needs them, they never drown. uniformed(id): at work in an ambulance.
  const known = new Map(), felt = new Map(), manners = new Map(), witnessed = new Map(), gone = new Set(), mates = new Map(), works = new Map();
  // unread: the saved drowned are not read yet, and nothing may be written over them. owed: some are not written yet.
  let turn = 0, unread = true, owed = false, reading = false, writing = false, triedAt = -Infinity;

  const money = createMoney({ storage, now: () => clock.ms, tenure, person: who, homeOf: places.homeOf, drowned: (id) => gone.has(id), did, rides: (id) => !!days?.rides?.(id) });
  // The like they really did on a day; what they meant to do while their day is not worked out. For cheer() and strength() of needs.mjs, too.
  function did(p, day) { const real = days?.liked(p.id, day); return real === undefined ? hobbyOn(p, day) : real || null; }
  const lookOf = (id) => ({ id, look: citizens.lookOf(id) });
  // Whom they are married to, or null: kept, for homeOf() makes a new object each time.
  function mateOf(id) {
    let mate = mates.get(id);
    if (mate === undefined) mates.set(id, mate = places.homeOf(id)?.residents.find((other) => other !== id) ?? null);
    return mate;
  }
  // Where they work, in a word, or null: kept, as their mate.
  function workOf(id) {
    let work = works.get(id);
    if (work === undefined) { const post = places.postOf?.(id); works.set(id, work = post ? `${post.x} ${post.y} ${post.name.en}` : null); }
    return work;
  }
  const find = (id) => {
    for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i);
    return null;
  };

  function tellOf(id) {
    const house = places.homeOf(id), { sx, sy } = sectorOf(id), sighted = places.zoneAt(sx * SECTOR_PX, sy * SECTOR_PX), mate = mateOf(id);
    return whoIs({ ...lookOf(id), home: house ? places.zoneAt(house.x, house.y) : sighted, seen: sighted, house,
      address: house && places.address(house), mate: mate === null ? null : lookOf(mate), officer: places.officerOf(id) !== null, crew: places.crewOf?.(id), seed });
  }
  function who(id) {
    let p = known.get(id);
    if (p) return p;
    known.set(id, p = tellOf(id));
    if (known.size > CACHE) known.delete(known.keys().next().value);
    return p;
  }

  const moodsOf = (p) => moodOf(p.id, { memory, spouse: p.spouse, flees: p.nerve === "shy", ms: clock.ms });

  const born = (id) => id !== null && yearDayOf(id) === Math.floor(clock.ms / DAY) % YEAR; // today is their birthday

  function look(id) {
    const mate = mateOf(id);
    let kind = null, manner = null;
    // Nothing remembered by either and nobody's birthday: calm, and nobody is looked up.
    if (born(id) || born(mate) || memory.records(id).length || (mate !== null && memory.records(mate).length)) {
      const moods = moodsOf(who(id));
      let sad = false, towards = null; // of Kino
      kind = moods[0]?.kind ?? null;
      for (let i = 0; i < moods.length; i++) {
        const m = moods[i];
        if (m.kind === "sad") sad = true;
        else if (m.by === "kino" && (m.kind === "scared" || (m.kind === "angry" && !towards))) towards = m.kind;
      }
      manner = sad ? SAD[towards] : towards;
    }
    felt.set(id, kind); manners.set(id, manner);
  }

  const upset = (id) => { if (days) days.changed(id, clock.ms); };

  // Where something happened, by name: a landmark close by, else the street, else the neighbourhood.
  const spot = (x, y) => places.near(x, y, 1, SPOT)[0]?.name ?? places.whereIs(x, y)?.street ?? places.zoneAt(x, y)?.name;

  function note(id, what, by = "kino", x, y, wheel = false) {
    const p = x === undefined ? find(id) : null;
    memory.note(id, what, spot(p?.x ?? x, p?.y ?? y), by, null, wheel);
  }

  function saw(what, x, y, by = "kino", exceptId = -1) {
    const key = `${what} ${exceptId}`, last = witnessed.get(key);
    if (last !== undefined && clock.ms - last < AGAIN_MS) return;
    witnessed.set(key, clock.ms);
    const where = spot(x, y); // where it happened, not where each one stood
    for (let i = 0, n = 0; i < citizens.count && n < WITNESSES; i++) {
      const p = citizens.at(i);
      if (p.id === exceptId || p.id === by || p.sink > 0 || (p.pose === POSE.DOWN && p.energy === 0) || Math.hypot(p.x - x, p.y - y) > SEE) continue;
      if (seen && (p.x < seen.x || p.x > seen.x + seen.w || p.y < seen.y || p.y > seen.y + seen.h)) continue;
      memory.note(p.id, what, where, by);
      n++;
    }
  }

  function drowned(p) {
    if (spared(p.id)) return citizens.spare(p.id);
    if (gone.has(p.id)) return;
    gone.add(p.id);
    citizens.drown(p.id);
    owed = true;
    save(true);
    const missed = new Set(neighbours(p.id)), mate = mateOf(p.id);
    if (mate !== null) missed.add(mate);
    for (const id of missed) if (!gone.has(id)) note(id, "neighbour_drowned", p.id, p.x, p.y);
    upset(p.id);
    if (mate !== null) upset(mate);
  }

  async function load() {
    if (!unread || reading) return;
    reading = true;
    try {
      const text = await storage.get(GONE);
      unread = false;
      try {
        for (const id of JSON.parse(text) ?? []) {
          if (!Number.isInteger(id)) continue;
          // Who is spared now comes back from an old save: not mourned either, and the list is owed again.
          if (spared(id)) { memory.forget("neighbour_drowned", id); owed = true; } else { gone.add(id); citizens.drown(id); }
        }
      } catch { /* broken: started over */ }
    } catch { /* tried again at the next save */ }
    reading = false;
  }

  async function write() {
    if (unread) await load();
    if (!unread && owed) {
      owed = false;
      try { await storage.set(GONE, JSON.stringify([...gone])); } catch { owed = true; }
    }
    writing = false;
  }

  function save(leaving = false) {
    if ((!owed && !unread) || writing || (!leaving && Math.abs(clock.ms - triedAt) < SAVE_MS)) return;
    triedAt = clock.ms;
    writing = true;
    return write();
  }

  // describe()'s card and facts of p, who is in the streets.
  function told(p, language) {
    const id = p.id, me = who(id), where = places.whereIs(p.x, p.y), others = new Set(neighbours(id)), rival = brawls?.against(id) ?? -1;
    if (me.spouse !== null) others.add(me.spouse);
    for (const e of memory.records(id)) if (Number.isInteger(e.by)) others.add(e.by);
    if (rival >= 0) others.add(rival);
    return describe(p, { broke: !!money.robbed(id), who: me, look: wornBy(p.look, p.variant ?? 0, uniformed(id)), where, doing: doingOf(p, fight, where?.on), stage: days?.says(id), rival, memory, people: [...others].map(who), now: clock, dead: me.spouse !== null && gone.has(me.spouse) }, language);
  }

  return {
    who, note, saw, find, money, did,
    here: (p) => places.whereIs(p.x, p.y),
    home: places.homeOf,
    /** What an AI may know of them, or "" when they are not there. */
    facts(id, language) { const p = find(id); return p ? told(p, language).facts : ""; },
    /** The drowned of earlier days, before the streets are first filled, and the money. A read that fails writes nothing over them. */
    load: () => Promise.all([load(), money.load()]),
    /** Writes the drowned that are owed (reading first if it could not: at most once every 5 s) and the money, `leaving` now. A promise only when it tries. */
    save(leaving = false) {
      const paid = money.save(leaving);
      return save(leaving) ?? paid;
    },
    /** Was it Kino who last left them down, by his blows or the car he drove? By what they remember. */
    felledByKino: (id) => memory.records(id).find((e) => e.what === "lost_to_kino" || e.what === "run_over")?.by === "kino",
    /** Kino takes all p carries: the pesos, 0 if nothing. his: he left them there, so it is a robbery, and they and those who see it remember. */
    rob(p, his = true) {
      const amount = money.rob(who(p.id));
      if (amount && his) {
        note(p.id, "robbed", "kino", p.x, p.y);
        saw("saw_robbery", p.x, p.y, p.id, p.id);
        upset(p.id);
      }
      return amount;
    },
    /** who(id) of somebody asked about only once: not kept, so nobody in the streets is pushed out. */
    glance: (id) => known.get(id) ?? tellOf(id),
    /** Their car has to go to the workshop, out of their pocket. */
    repair(id) { const p = who(id); money.bill(p, priceOf("taller", "reparacion", p.lives.name.es)); },
    /** What happened to p in the street: "bumped", "hit", "lost_to_kino", "ran_away", "beat_kino", "run_over", "drowned"; "car": he
     *  dented the car they drive, { id, x, y }; "stole_car": he drove off in it. by: "kino", the id of
     *  who they fought, or null. wheel: "run_over" by the car Kino drives. */
    tell(what, p, by = "kino", wheel = false) {
      if (!p) return;
      if (what === "drowned") return drowned(p);
      note(p.id, what, by, p.x, p.y, wheel);
      if (CHANGES[what]) upset(p.id);
      if (what === "hit") saw("saw_fight", p.x, p.y, by, p.id);
      else if (what === "run_over") saw("saw_run_over", p.x, p.y, by, p.id);
    },
    /** Drowned? */
    gone: (id) => gone.has(id),
    /** The last thing that changed their day, { what, at } or, in hospital, { what: "ward", since, at }, as `changes` of routines.mjs wants it, or null. */
    change(id) {
      let last = null, ward = null;
      for (const e of memory.records(id)) if (e.what === "hospital") ward = e; else if (CHANGES[e.what] && (!last || e.at > last.at)) last = e;
      if (ward) {
        const since = Math.floor(ward.at / MINUTE) * MINUTE, at = since + (WARD_MIN + hash(seed, id, 7000 + Math.floor(since / DAY)) % WARD_MORE) * MINUTE; // as saved: the same after a reload
        // Over whatever came before they were out of it.
        if (!last || last.at <= at || clock.ms < at) return Math.abs(clock.ms - since) < 2 * DAY ? { what: "ward", since, at } : null;
      }
      return last && Math.abs(clock.ms - last.at) < 2 * DAY ? { what: CHANGES[last.what], at: last.at } : null;
    },
    /** An ambulance takes p away: they remember it, and are not seen in the streets until they are out of hospital. */
    admit(p) {
      if (!p || p.id < 0) return;
      const id = p.id;
      memory.note(id, "hospital", places.workplaces().find((w) => w.kind === "hospital")?.name, null);
      upset(id); // before they go: it halts whoever has their place
      // shortcut: the streets count their own ms, so a clock that skips leaves them off a few real minutes more.
      citizens.dismiss(p, this.change(id).at - clock.ms);
    },
    /** A few people's moods a frame: everybody on screen within half a second. */
    update() {
      for (let k = Math.min(PER_FRAME, citizens.count); k > 0; k--) look(citizens.at(turn = (turn + 1) % citizens.count).id);
    },
    /** The mood that shows, "sad"|"angry"|"scared"|"happy", or null. */
    mood: (id) => felt.get(id) ?? null,
    /** What changes the way they walk: "sad", "scared" (of Kino), "angry" (with Kino), or null. */
    manner: (id) => manners.get(id) ?? null,
    /** Are they married to each other? */
    kin: (a, b) => mateOf(a) === b,
    /** Do they know each other: neighbours, married or workmates? */
    knows: (a, b) => neighbours(a).includes(b) || mateOf(a) === b || (workOf(a) !== null && workOf(a) === workOf(b)),
    /** Would they fight now? Kino, if they are angry with him; else anybody, if anger is what shows. */
    angry: (id, by) => (by === "kino" ? !!manners.get(id)?.endsWith("angry") : felt.get(id) === "angry"),
    /** { card, mood } for card.mjs, or null when they are not there. */
    card(id) {
      const p = find(id);
      if (!p) return null;
      const me = who(id), { card } = told(p, lang);
      look(id);
      // The colour of the card's second line: their own birthday or their mourning stand there when they have them.
      const widowed = me.spouse !== null && memory.records(id).some((e) => e.what === "neighbour_drowned" && e.by === me.spouse);
      return { card, mood: born(id) ? "happy" : widowed && felt.get(id) ? "sad" : felt.get(id) };
    },
  };
}
